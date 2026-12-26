package ulevelp.service

import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.SqlExpressionBuilder.inList
import ulevelp.api.ApiException
import ulevelp.api.NotFoundException
import ulevelp.db.DatabaseFactory.dbQuery
import ulevelp.db.PlaylistLinksTable as Links
import ulevelp.db.PlaylistLinkItemsTable as Items
import ulevelp.db.SharedFoldersTable as Folders
import java.time.OffsetDateTime
import java.util.UUID
import kotlin.time.TimeSource

@Serializable
data class PlaylistLinkDto(
    val id: String, val playlistId: String, val categoryId: String,
    val status: String, val pendingCount: Int, val lastCheckedAt: String?
)

@Serializable
data class PlaylistLinksResponse(val links: List<PlaylistLinkDto>)

@Serializable
data class PlaylistSyncResponse(val imported: Int, val linked: Int, val links: List<PlaylistLinkDto>)

private const val MAX_LINKS = 10
private const val PROBE_INTERVAL = 120L
private const val FORCE_INTERVAL = 30L
private const val WALK_INTERVAL = 24L
private const val SYNC_BUDGET_MS = 25_000L

private fun ResultRow.dto() = PlaylistLinkDto(
    this[Links.id].toString(), this[Links.playlistId], this[Links.categoryId].toString(),
    this[Links.status], this[Links.pendingCount], this[Links.lastWalkedAt].toInstant().toString()
)

private fun autoShared(user: UUID, category: UUID) = Folders.selectAll().where {
    (Folders.ownerId eq user) and (Folders.sourceCategoryId eq category) and
        (Folders.isPublic eq true) and (Folders.autoSync eq true)
}.any()

internal fun Transaction.validateLink(user: UUID, playlist: String, category: UUID?) {
    val own = Links.selectAll().where { Links.userId eq user }.forUpdate().toList()
    when {
        category != null && autoShared(user, category) -> throw ApiException(HttpStatusCode.Conflict,
            "CATEGORY_AUTO_SHARED", "자동 연동으로 공개 중인 분류에는 연결할 수 없습니다.")
        own.any { it[Links.playlistId] == playlist } -> throw ApiException(HttpStatusCode.Conflict,
            "PLAYLIST_ALREADY_LINKED", "이미 연결된 재생목록입니다.")
        own.any { it[Links.categoryId] == category } -> throw ApiException(HttpStatusCode.Conflict,
            "CATEGORY_ALREADY_LINKED", "이미 재생목록이 연결된 분류입니다.")
        own.size >= MAX_LINKS -> throw ApiException(HttpStatusCode.Forbidden,
            "PLAYLIST_LINK_LIMIT_EXCEEDED", "재생목록은 최대 10개까지 연결할 수 있습니다.")
    }
}

private fun record(id: UUID, result: PlaylistResult, time: OffsetDateTime) {
    Items.batchInsert(result.processed, shouldReturnGeneratedValues = false) { video ->
        this[Items.linkId] = id
        this[Items.videoId] = video
        this[Items.lastSeenAt] = time
    }
}

private val PlaylistResult.status get() = if (skippedLimit > 0) "limit" else "ok"

internal fun Transaction.createLink(
    user: UUID, playlist: String, category: UUID, count: Int, result: PlaylistResult, time: OffsetDateTime
): PlaylistLinkDto {
    val id = Links.insert {
        it[userId] = user
        it[playlistId] = playlist
        it[categoryId] = category
        it[status] = result.status
        it[pendingCount] = result.skippedLimit
        it[lastItemCount] = count
        it[lastProbedAt] = time
        it[lastWalkedAt] = time
    }[Links.id]
    record(id, result, time)
    return Links.selectAll().where { Links.id eq id }.single().dto()
}

class PlaylistLinkService(
    private val db: Database?,
    private val client: PlaylistClient,
    private val now: () -> OffsetDateTime = { OffsetDateTime.now() },
    private val budgetMs: Long = SYNC_BUDGET_MS
) {
    private fun database() = db ?: throw ApiException(
        HttpStatusCode.ServiceUnavailable, "DB_UNAVAILABLE", "데이터베이스가 연결되어 있지 않습니다."
    )

    suspend fun list(user: UUID) = dbQuery(database()) {
        PlaylistLinksResponse(Links.selectAll().where { Links.userId eq user }
            .orderBy(Links.createdAt to SortOrder.ASC, Links.id to SortOrder.ASC).map { it.dto() })
    }

    suspend fun unlink(user: UUID, link: UUID) = dbQuery(database()) {
        if (Links.deleteWhere { (userId eq user) and (id eq link) } == 0) throw missing()
    }

    private fun missing() = NotFoundException("재생목록 연결을 찾을 수 없습니다.")

    private data class Claim(val row: ResultRow, val token: UUID) {
        val id = row[Links.id]
        val playlist = row[Links.playlistId]
        fun matches() = (Links.id eq id) and (Links.claimId eq token)
    }

    private fun pause(link: UUID) {
        Links.update({ Links.id eq link }) {
            it[status] = "shared"
            it[needsWalk] = true
            it[lastProbedAt] = null
            it[claimId] = null
        }
    }

    private suspend fun claim(user: UUID, target: UUID?, force: Boolean) = dbQuery(database()) {
        val ctx = tierContext(user, lock = true)
        val time = now()
        val cutoff = time.minusSeconds(if (force) FORCE_INTERVAL else PROBE_INTERVAL)
        val rows = Links.selectAll().where { Links.userId eq user }
        if (target != null) rows.andWhere { Links.id eq target }
        val ordered = rows.forUpdate().toList().sortedWith(compareBy(
            { it[Links.lastStartedAt] }, { it[Links.createdAt] }, { it[Links.id] }))
        if (target != null && ordered.isEmpty()) throw missing()
        val claims = ordered.mapNotNull { row ->
            val link = row[Links.id]
            if (autoShared(user, row[Links.categoryId])) {
                pause(link)
                return@mapNotNull null
            }
            if (row[Links.lastProbedAt]?.isAfter(cutoff) == true) return@mapNotNull null
            val token = UUID.randomUUID()
            Links.update({ Links.id eq link }) {
                it[lastProbedAt] = time
                it[claimId] = token
                if (row[Links.status] == "shared") it[status] = "ok"
            }
            Claim(row, token)
        }
        claims to (remainingSongSlots(ctx) ?: Long.MAX_VALUE)
    }

    // 실패와 미착수 모두 이전 조회의 곡 수·기록·반영 시각을 유지한다.
    private suspend fun retry(c: Claim, state: String?) = dbQuery(database()) {
        Links.update({ c.matches() }) {
            it[needsWalk] = true
            if (state == null) it[lastProbedAt] = null else it[status] = state
        }
    }

    private suspend fun apply(user: UUID, c: Claim, count: Int, page: PlaylistItems) = dbQuery(database()) {
        val ctx = tierContext(user, lock = true)
        val row = Links.selectAll().where { c.matches() and (Links.userId eq user) }
            .forUpdate().singleOrNull() ?: return@dbQuery null
        val category = row[Links.categoryId]
        if (autoShared(user, category)) {
            pause(c.id)
            return@dbQuery null
        }
        val time = now()
        val videos = page.items.map { it.videoId }.distinct()
        val seen = Items.select(Items.videoId).where {
            (Items.linkId eq c.id) and (Items.videoId inList videos)
        }.map { it[Items.videoId] }.toSet()
        if (seen.isNotEmpty()) {
            Items.update({ (Items.linkId eq c.id) and (Items.videoId inList seen) }) {
                it[lastSeenAt] = time
                it[misses] = 0
            }
        }
        val result = applyPlaylist(ctx, category, page.items.filter { it.available && it.videoId !in seen })
        record(c.id, result, time)
        Links.update({ c.matches() }) {
            it[lastWalkedAt] = time
            it[lastItemCount] = count
            it[needsWalk] = false
            it[pendingCount] = result.skippedLimit
            it[status] = result.status
        }
        result
    }

    suspend fun sync(user: UUID, linkId: UUID?, force: Boolean): PlaylistSyncResponse {
        val start = TimeSource.Monotonic.markNow()
        fun remaining() = budgetMs - start.elapsedNow().inWholeMilliseconds
        val (claims, slots) = claim(user, linkId, force)
        var imported = 0
        var linked = 0
        suspend fun response() = PlaylistSyncResponse(imported, linked, list(user).links)
        if (claims.isEmpty()) return response()
        val counts = try {
            withTimeoutOrNull(remaining()) { client.probe(claims.map { it.playlist }) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }
        if (counts == null) {
            claims.forEach { retry(it, "error") }
            return response()
        }
        for (c in claims) {
            val count = counts[c.playlist]
            val row = c.row
            when {
                count == null -> retry(c, "not_found")
                count > PlaylistImportService.MAX_FETCH_ITEMS -> retry(c, "too_large")
                force || row[Links.needsWalk] || !row[Links.lastWalkedAt].plusHours(WALK_INTERVAL).isAfter(now()) ||
                    count != row[Links.lastItemCount] || (row[Links.status] == "limit" && slots > imported) -> {
                    if (remaining() <= 0) {
                        retry(c, null)
                        continue
                    }
                    val started = dbQuery(database()) {
                        Links.update({ c.matches() }) { it[lastStartedAt] = now() }
                    }
                    if (started == 0) continue
                    val page = try {
                        withTimeoutOrNull(remaining()) {
                            client.fetchItems(c.playlist, PlaylistImportService.MAX_FETCH_ITEMS)
                        }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        retry(c, if (e is ApiException && e.status == HttpStatusCode.NotFound) "not_found" else "error")
                        continue
                    }
                    if (page == null || !page.complete) {
                        retry(c, "error")
                        continue
                    }
                    val result = apply(user, c, count, page) ?: continue
                    imported += result.imported
                    linked += result.linked
                }
            }
        }
        return response()
    }
}
