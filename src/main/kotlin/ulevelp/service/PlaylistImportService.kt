package ulevelp.service

import io.ktor.http.*
import kotlinx.serialization.Serializable
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.SqlExpressionBuilder.inList
import ulevelp.api.ApiException
import ulevelp.api.InvalidInputException
import ulevelp.api.NotFoundException
import ulevelp.db.*
import ulevelp.service.CategoryService.Companion.insertCategory
import java.net.URI
import java.time.OffsetDateTime
import java.util.UUID

@Serializable
data class PlaylistPreviewResponse(
    val playlistId: String,
    val title: String,
    val itemCount: Int,
    val remainingSongSlots: Long?,
    val remainingCategorySlots: Long?
)

@Serializable
data class PlaylistImportResponse(
    val categoryId: String,
    val categoryCreated: Boolean,
    val playlistTitle: String,
    val imported: Int,
    val alreadyInLibrary: Int,
    val skippedLimit: Int,
    val skippedUnavailable: Int,
    val link: PlaylistLinkDto?,
    val notRead: Int
)

/** 어느 분류에 넣을지(Q9): 기존 분류 또는 새 분류(이름 null = 재생목록 제목 앞 20자) */
sealed interface PlaylistTarget {
    data class Existing(val categoryId: UUID) : PlaylistTarget
    data class NewCategory(val name: String?) : PlaylistTarget
}

/**
 * 재생목록 가져오기 (개발산출물/결과/M1-1_스키마설계.md §5-3, M1-2b).
 * 모든 티어. 재생목록 순서대로 남은 곡 칸까지 등록하고 나머지는 건너뛴다(A3). 이미 있는 곡은 칸을 쓰지 않고 분류에만 넣는다
 */
class PlaylistImportService(
    private val db: Database?,
    private val playlistClient: PlaylistClient,
    private val now: () -> OffsetDateTime = { OffsetDateTime.now() }
) {
    private fun requireDb(): Database =
        db ?: throw ApiException(
            status = HttpStatusCode.ServiceUnavailable,
            code = "DB_UNAVAILABLE",
            message = "데이터베이스가 연결되어 있지 않습니다."
        )

    suspend fun preview(userId: UUID, url: String): PlaylistPreviewResponse {
        val database = requireDb()
        val playlistId = parsePlaylistId(url)
        val playlist = playlistClient.fetch(playlistId, maxItems = 0)
        return DatabaseFactory.dbQuery(database) {
            val ctx = tierContext(userId)
            PlaylistPreviewResponse(
                playlistId = playlist.id,
                title = playlist.title,
                itemCount = playlist.itemCount,
                remainingSongSlots = remainingSongSlots(ctx),
                remainingCategorySlots = ctx.limits.categories?.let { (it - categoryCount(userId)).coerceAtLeast(0) }
            )
        }
    }

    suspend fun import(userId: UUID, url: String, target: PlaylistTarget, keepLinked: Boolean = false): PlaylistImportResponse {
        val database = requireDb()
        val playlistId = parsePlaylistId(url)
        // 트랜잭션 밖에서 YouTube 호출. 연결은 전체 조회가 필요하다
        val playlist = playlistClient.fetch(playlistId, maxItems = MAX_FETCH_ITEMS)
        if (keepLinked && (playlist.itemCount > MAX_FETCH_ITEMS || !playlist.complete)) {
            throw ApiException(HttpStatusCode.BadRequest, "PLAYLIST_TOO_LARGE", "끝까지 읽은 2000개 이하의 재생목록만 연결할 수 있습니다.")
        }

        return DatabaseFactory.dbQuery(database) {
            // 프로필 잠금: 동시 가져오기·곡 추가가 한도를 넘지 않는다
            val ctx = tierContext(userId, lock = true)

            val (categoryId, created) = when (target) {
                is PlaylistTarget.Existing -> {
                    val own = CategoriesTable.selectAll()
                        .where { (CategoriesTable.userId eq userId) and (CategoriesTable.id eq target.categoryId) }
                        .count() > 0L
                    if (!own) throw NotFoundException("분류를 찾을 수 없습니다.")
                    if (keepLinked) validateLink(userId, playlistId, target.categoryId)
                    target.categoryId to false
                }
                is PlaylistTarget.NewCategory -> {
                    // 칸이 없으면 403 CATEGORY_LIMIT_EXCEEDED, 아무것도 등록 안 함(A4)
                    if (keepLinked) validateLink(userId, playlistId, null)
                    requireCategorySlot(ctx)
                    val name = target.name ?: defaultCategoryName(playlist.title)
                    insertCategory(userId, name) to true
                }
            }

            val result = applyPlaylist(ctx, categoryId, playlist.items)
            val notRead = (playlist.itemCount - playlist.items.size).coerceAtLeast(0)
            val link = if (keepLinked) createLink(userId, playlistId, categoryId, playlist.itemCount, result, now()) else null
            // 자동 연동(M1-4a, 설계 §4)
            SharedFolderSync.resyncCategories(this, userId, listOf(categoryId))

            PlaylistImportResponse(
                categoryId = categoryId.toString(),
                categoryCreated = created,
                playlistTitle = playlist.title,
                imported = result.imported,
                alreadyInLibrary = result.already,
                skippedLimit = result.skippedLimit + notRead,
                skippedUnavailable = result.skippedUnavailable,
                link = link,
                notRead = notRead
            )
        }
    }

    companion object {
        const val MAX_FETCH_ITEMS = 2000
        const val MAX_URL_LENGTH = 2000
        private val PLAYLIST_ID_REGEX = Regex("^[A-Za-z0-9_-]{2,64}$")
        private val YOUTUBE_HOST_REGEX = Regex("^(?:[a-z0-9-]+\\.)*(?:youtube\\.com|youtu\\.be)$")

        /** YouTube URL의 `list` 값. youtube.com·youtu.be(하위 도메인 포함)만, 없거나 형식이 틀리면 400 */
        fun parsePlaylistId(url: String): String {
            val invalid = { InvalidInputException("재생목록 주소(list=…가 있는 YouTube URL)가 필요합니다.") }
            val uri = runCatching { URI(url.trim()) }.getOrNull() ?: throw invalid()
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase()
            if ((scheme != "https" && scheme != "http") || host == null || !YOUTUBE_HOST_REGEX.matches(host)) throw invalid()
            val list = uri.rawQuery.orEmpty().split('&')
                .map { it.split('=', limit = 2) }
                .firstOrNull { it.size == 2 && it[0] == "list" }
                ?.get(1)
            if (list == null || !PLAYLIST_ID_REGEX.matches(list)) throw invalid()
            return list
        }

        fun defaultCategoryName(playlistTitle: String): String =
            playlistTitle.trim().take(CategoryService.MAX_NAME_LENGTH).trim().ifEmpty { "재생목록" }
    }
}

internal data class PlaylistResult(
    val imported: Int, val already: Int, val linked: Int, val skippedLimit: Int,
    val skippedUnavailable: Int, val processed: List<String>
)

internal fun Transaction.applyPlaylist(ctx: TierContext, categoryId: UUID, items: List<PlaylistItem>): PlaylistResult {
    val userId = ctx.userId
    // 재생목록 안 같은 영상은 처음 것만
    val seen = mutableSetOf<String>()
    val entries = items.filter { !it.available || seen.add(it.videoId) }
    val availableIds = entries.filter { it.available }.map { it.videoId }
    val existing: Map<String, UUID> = if (availableIds.isEmpty()) emptyMap() else
        SongsTable.select(SongsTable.videoId, SongsTable.id)
            .where { (SongsTable.userId eq userId) and (SongsTable.videoId inList availableIds) }
            .associate { it[SongsTable.videoId]!! to it[SongsTable.id] } // inList 조건이라 null 없음

    var remaining = remainingSongSlots(ctx) // null = 제한 없음
    val additions = linkedMapOf<UUID, PlaylistItem>()
    var linked = 0
    val processed = mutableListOf<String>()
    var already = 0
    var skippedLimit = 0
    var skippedUnavailable = 0

    for (item in entries) {
        if (!item.available) {
            skippedUnavailable++
            continue
        }
        val existingId = existing[item.videoId]
        if (existingId != null) {
            if (linkCategory(userId, existingId, categoryId)) linked++
            processed.add(item.videoId)
            already++
            continue
        }
        if (remaining != null && remaining <= 0L) {
            skippedLimit++
            continue
        }
        additions[UUID.randomUUID()] = item
        processed.add(item.videoId)
        if (remaining != null) remaining--
    }
    // 새 UUID에는 기존 분류 연결이나 대기 중인 upsert가 없다. 곡마다 DB를 왕복하지 않는다.
    if (additions.isNotEmpty()) {
        SongsTable.batchInsert(additions.entries, shouldReturnGeneratedValues = false) { (newId, item) ->
            this[SongsTable.id] = newId
            this[SongsTable.userId] = userId
            this[SongsTable.title] = item.title.ifBlank { SongService.UNTITLED }
            this[SongsTable.artist] = ""
            this[SongsTable.titleSource] = "youtube"
            this[SongsTable.artistConfirmed] = true
            this[SongsTable.videoId] = item.videoId
        }
        if (NotionSyncTable.selectAll().where {
                (NotionSyncTable.userId eq userId) and (NotionSyncTable.enabled eq true)
            }.any()) {
            SyncOutboxTable.batchInsert(additions.keys, shouldReturnGeneratedValues = false) { newId ->
                this[SyncOutboxTable.userId] = userId
                this[SyncOutboxTable.entity] = "song"
                this[SyncOutboxTable.entityId] = newId
                this[SyncOutboxTable.op] = "upsert"
            }
        }
        SongCategoriesTable.batchInsert(additions.keys, shouldReturnGeneratedValues = false) { newId ->
            this[SongCategoriesTable.userId] = userId
            this[SongCategoriesTable.songId] = newId
            this[SongCategoriesTable.categoryId] = categoryId
        }
    }
    // YouTube가 준 제목·채널명을 공개본 제목 캐시에(N3 — 사용자 입력이 아니다)
    val titled = entries.filter { it.available && it.title.isNotBlank() }
    if (titled.isNotEmpty()) {
        VideoTitlesTable.batchInsert(titled, ignore = true, shouldReturnGeneratedValues = false) { item ->
            this[VideoTitlesTable.videoId] = item.videoId
            this[VideoTitlesTable.title] = item.title.take(300)
            this[VideoTitlesTable.author] = item.channel.take(200)
        }
    }
    return PlaylistResult(additions.size, already, linked, skippedLimit, skippedUnavailable, processed)
}

private fun Transaction.linkCategory(userId: UUID, songId: UUID, categoryId: UUID): Boolean {
    return SongCategoriesTable.insertIgnore {
        it[SongCategoriesTable.userId] = userId
        it[SongCategoriesTable.songId] = songId
        it[SongCategoriesTable.categoryId] = categoryId
    }.insertedCount > 0
}
