package ulevelp.service

import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.SqlExpressionBuilder.inList
import org.jetbrains.exposed.sql.SqlExpressionBuilder.isNull
import org.jetbrains.exposed.sql.SqlExpressionBuilder.isNotNull
import org.jetbrains.exposed.sql.SqlExpressionBuilder.plus
import org.jetbrains.exposed.sql.SqlExpressionBuilder.lessEq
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
    val status: String, val pendingCount: Int, val lastCheckedAt: String?, val expired: Boolean
)

@Serializable
data class PlaylistLinksResponse(val links: List<PlaylistLinkDto>)

@Serializable
data class PlaylistSyncResponse(val imported: Int, val linked: Int, val links: List<PlaylistLinkDto>)

internal data class LinkRefresh(val due: Int, val refreshed: Int, val failed: Int)
internal data class LinkCleanup(val expired: Int, val removedItems: Int)

private const val REFRESH_AFTER = 21L
private const val EXPIRE_AFTER = 28L
private const val MIN_MISSES: Short = 3
private const val REFRESH_LIMIT = 100
private const val REFRESH_GAP = 20L
private const val LINK_BUDGET = 80_000L
private const val MAX_LINKS = 10
private const val PROBE_INTERVAL = 120L
private const val FORCE_INTERVAL = 30L
private const val WALK_INTERVAL = 24L
private const val SYNC_BUDGET_MS = 25_000L

private fun ResultRow.dto() = PlaylistLinkDto(
    this[Links.id].toString(), this[Links.playlistId], this[Links.categoryId].toString(),
    if (this[Links.expiredAt] != null) "not_found" else this[Links.status],
    this[Links.pendingCount], this[Links.lastWalkedAt].toInstant().toString(), this[Links.expiredAt] != null
)

private fun autoShared(user: UUID, category: UUID) = Folders.selectAll().where {
    (Folders.ownerId eq user) and (Folders.sourceCategoryId eq category) and
        (Folders.isPublic eq true) and (Folders.autoSync eq true)
}.any()

internal fun Transaction.validateLink(user: UUID, playlist: String, category: UUID?) {
    val own = Links.selectAll().where { Links.userId eq user }.forUpdate().filter { it[Links.expiredAt] == null }
    // 가져오기 트랜잭션 안에서만 이전 안내를 치운다. 이후 실패하면 함께 롤백된다.
    Links.deleteWhere {
        (userId eq user) and expiredAt.isNotNull() and
            ((playlistId eq playlist) or (if (category == null) Op.FALSE else categoryId eq category))
    }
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
            if (row[Links.expiredAt] != null) return@mapNotNull null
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

    // 한 번에 100개만 전달하되 전체 대기 수는 같은 스냅샷에서 집계한다.
    private data class Due(val id: UUID, val playlist: String, val total: Int)

    private suspend fun due(time: OffsetDateTime) = dbQuery(database()) {
        exec("""
            SELECT l.id, l.playlist_id, count(*) OVER () AS total
            FROM playlist_links l
            LEFT JOIN (SELECT link_id, min(last_seen_at) AS oldest FROM playlist_link_items GROUP BY link_id) i
              ON i.link_id = l.id
            WHERE l.expired_at IS NULL AND (l.last_refresh_at IS NULL OR l.last_refresh_at <= ?)
              AND least(l.last_walked_at, i.oldest) <= ?
            ORDER BY l.last_refresh_at NULLS FIRST, least(l.last_walked_at, i.oldest), l.id
            LIMIT $REFRESH_LIMIT
        """.trimIndent(), listOf(
            Links.lastWalkedAt.columnType to time.minusHours(REFRESH_GAP),
            Links.lastWalkedAt.columnType to time.minusDays(REFRESH_AFTER)
        )) { rs ->
            buildList {
                while (rs.next()) add(Due(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getInt(3)))
            }
        }.orEmpty()
    }

    private fun stale(cutoff: OffsetDateTime) = (Links.lastWalkedAt lessEq cutoff) or exists(
        Items.select(Items.linkId).where { (Items.linkId eq Links.id) and (Items.lastSeenAt lessEq cutoff) }
    )

    private suspend fun claimRefresh(link: UUID, time: OffsetDateTime) = dbQuery(database()) {
        Links.update({
            (Links.id eq link) and Links.expiredAt.isNull() and
                (Links.lastRefreshAt.isNull() or (Links.lastRefreshAt lessEq time.minusHours(REFRESH_GAP))) and
                stale(time.minusDays(REFRESH_AFTER))
        }) { it[lastRefreshAt] = time } == 1
    }

    private suspend fun applyRefresh(id: UUID, started: OffsetDateTime, count: Int, page: PlaylistItems) =
        dbQuery(database()) {
            Links.selectAll().where { (Links.id eq id) and Links.expiredAt.isNull() }
                .forUpdate().singleOrNull() ?: return@dbQuery false
            val time = now()
            val videos = page.items.map { it.videoId }.distinct()
            Items.update({ (Items.linkId eq id) and (Items.videoId inList videos) }) {
                it[lastSeenAt] = time
                it[misses] = 0
            }
            Items.update({
                (Items.linkId eq id) and (Items.videoId notInList videos) and (Items.lastSeenAt less started)
            }) { it[misses] = misses + 1.toShort() }
            Links.update({ Links.id eq id }) {
                it[lastWalkedAt] = time
                it[lastItemCount] = count
                it[needsWalk] = true
            }
            true
        }

    internal suspend fun refreshExpiring(budget: Long = LINK_BUDGET): LinkRefresh {
        val start = TimeSource.Monotonic.markNow()
        fun remaining() = budget - start.elapsedNow().inWholeMilliseconds
        suspend fun <T> read(block: suspend () -> T): T? = try {
            withTimeoutOrNull(remaining()) { block() }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null // 외부 조회 실패는 failed로 집계한다. DB 예외는 cron까지 전파한다.
        }

        val candidates = due(now())
        var attempted = 0
        var refreshed = 0
        for (batch in candidates.chunked(50)) {
            if (remaining() <= 0) break
            val counts = read { client.probe(batch.map { it.playlist }.distinct()) }
            for (candidate in batch) {
                // 예산이 끝나 시작하지 못한 연결은 잡지 않아야 다음 실행에서 먼저 읽힌다.
                // probe 실패는 배치 전체의 시도이므로 예산과 무관하게 모두 잡는다.
                if (counts != null && remaining() <= 0) break
                if (!claimRefresh(candidate.id, now())) continue
                attempted++
                val count = counts?.get(candidate.playlist) ?: continue
                if (count > PlaylistImportService.MAX_FETCH_ITEMS) continue
                val started = now()
                val page = read { client.fetchItems(candidate.playlist, PlaylistImportService.MAX_FETCH_ITEMS) }
                if (page?.complete == true && applyRefresh(candidate.id, started, count, page)) refreshed++
            }
        }
        return LinkRefresh(candidates.firstOrNull()?.total ?: 0, refreshed, attempted - refreshed)
    }

    internal suspend fun expireStale(): LinkCleanup {
        val time = now()
        val cutoff = time.minusDays(EXPIRE_AFTER)
        val ids = dbQuery(database()) {
            Links.select(Links.id).where { Links.expiredAt.isNull() and stale(cutoff) }.map { it[Links.id] }
        }
        var expired = 0
        var removed = 0
        for (id in ids) {
            val result = dbQuery(database()) {
                val row = Links.selectAll().where { (Links.id eq id) and Links.expiredAt.isNull() }
                    .forUpdate().singleOrNull() ?: return@dbQuery LinkCleanup(0, 0)
                val old = (Items.linkId eq id) and (Items.lastSeenAt lessEq cutoff)
                val expire = !row[Links.lastWalkedAt].isAfter(cutoff) ||
                    Items.select(Items.linkId).where { old and (Items.misses less MIN_MISSES) }.any()
                if (expire) {
                    Links.update({ Links.id eq id }) {
                        it[expiredAt] = time
                        it[lastItemCount] = 0
                        it[pendingCount] = 0
                        it[needsWalk] = false
                        it[lastProbedAt] = null
                        it[claimId] = null
                    }
                }
                val deleted = Items.deleteWhere { if (expire) Items.linkId eq id else old }
                LinkCleanup(if (expire) 1 else 0, deleted)
            }
            expired += result.expired
            removed += result.removedItems
        }
        return LinkCleanup(expired, removed)
    }
}
