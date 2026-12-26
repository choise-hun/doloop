package ulevelp.service

import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull
import org.jetbrains.exposed.sql.statements.StatementType
import ulevelp.db.SongsTable
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.slf4j.LoggerFactory
import ulevelp.api.ApiException
import ulevelp.api.ConflictException
import ulevelp.api.InvalidInputException
import ulevelp.api.NotFoundException
import ulevelp.db.AdminAuditTable
import ulevelp.db.DatabaseFactory
import ulevelp.db.ProfilesTable
import ulevelp.db.VerifiedChannelsTable
import ulevelp.db.VideoTitlesTable
import ulevelp.service.YoutubeDataPlaylistClient.Companion.youtubeApiError
import java.net.URI
import java.net.URISyntaxException
import java.text.Normalizer
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

@Serializable
data class VerifiedChannelDto(
    val id: String,
    val channelId: String,
    val uploadsPlaylistId: String,
    val title: String,
    val channelUrl: String,
    val handle: String?,
    val createdAt: String
)

@Serializable
data class VerifiedChannelListResponse(val channels: List<VerifiedChannelDto>)

@Serializable
data class ChannelCandidateResponse(
    val candidates: List<ChannelCandidateItemDto>,
    val channelStats: List<ChannelScanStatDto>,
    val selectedCount: Int,
    val duplicateSongCount: Int
)

@Serializable
data class ChannelCandidateItemDto(
    val videoId: String,
    val title: String,
    val channelId: String,
    val channelTitle: String,
    val priorityRank: Int,
    val songKey: String,
    val sourceLabel: String,
    val isUploadFallback: Boolean,
    val isDuplicateSong: Boolean,
    val winnerChannelId: String?,
    val winnerChannelTitle: String?
)

@Serializable
data class ChannelScanStatDto(
    val channelId: String,
    val channelTitle: String,
    val matchedPlaylists: Int,
    val scannedUploadPages: Int,
    val uploadsTruncated: Boolean
)

@Serializable
data class ResolvedYoutubeItem(val videoId: String, val title: String, val artist: String)

@Serializable
data class ResolvedYoutubeLinks(val items: List<ResolvedYoutubeItem>)

@Serializable
data class VideoTitlesRefreshResponse(val scanned: Int, val updated: Int, val markedUnavailable: Int, val failedBatches: Int)

class VerifiedChannelService(
    private val db: Database?,
    private val admin: AdminService,
    private val youtube: YoutubeChannelClient,
    private val playlists: PlaylistClient
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    private fun requireDb(): Database =
        db ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "DB_UNAVAILABLE", "데이터베이스가 설정되어 있지 않습니다.")

    suspend fun list(): VerifiedChannelListResponse = DatabaseFactory.dbQuery(requireDb()) {
        VerifiedChannelListResponse(VerifiedChannelsTable.selectAll()
            .orderBy(VerifiedChannelsTable.createdAt to SortOrder.ASC, VerifiedChannelsTable.id to SortOrder.ASC)
            .map(::toDto))
    }

    suspend fun create(actorId: UUID, url: String, label: String?, rawReason: String): VerifiedChannelDto {
        val reason = admin.validateReason(rawReason)
        val lookup = parseChannelUrl(url)
        val database = requireDb()
        val metadata = youtube.resolveChannel(lookup) ?: throw channelNotFound()
        if (!channelIdPattern.matches(metadata.id)) throw youtubeApiError()
        val title = label ?: metadata.title.trim().take(200)
        if (title.isBlank()) throw youtubeApiError()
        val uploadsId = metadata.uploadsId?.takeIf(uploadsIdPattern::matches) ?: "UU" + metadata.id.drop(2)
        val handle = metadata.customUrl?.takeIf(handlePattern::matches)
            ?: lookup.value.takeIf { lookup.parameter == "forHandle" }
        val channelUrl = if (handle == null) "https://www.youtube.com/channel/" + metadata.id else "https://www.youtube.com/$handle"

        return DatabaseFactory.dbQuery(database) {
            requireLockedOwner(actorId)
            val id = UUID.randomUUID()
            val count = VerifiedChannelsTable.insertIgnore {
                it[VerifiedChannelsTable.id] = id
                it[channelId] = metadata.id
                it[uploadsPlaylistId] = uploadsId
                it[VerifiedChannelsTable.title] = title
                it[VerifiedChannelsTable.channelUrl] = channelUrl
                it[VerifiedChannelsTable.handle] = handle
            }.insertedCount
            if (count == 0) throw ConflictException("이미 등록된 검증 채널이에요.", code = "CHANNEL_ALREADY_EXISTS")
            val channel = toDto(VerifiedChannelsTable.selectAll().where { VerifiedChannelsTable.id eq id }.single())
            audit(actorId, "verified_channel_create", channel, reason, deleting = false)
            channel
        }
    }

    suspend fun delete(actorId: UUID, id: UUID, rawReason: String): AdminDeletedResponse {
        val reason = admin.validateReason(rawReason)
        return DatabaseFactory.dbQuery(requireDb()) {
            requireLockedOwner(actorId)
            val row = VerifiedChannelsTable.selectAll().where { VerifiedChannelsTable.id eq id }
                .forUpdate().singleOrNull() ?: throw NotFoundException()
            VerifiedChannelsTable.deleteWhere { VerifiedChannelsTable.id eq id }
            audit(actorId, "verified_channel_delete", toDto(row), reason, deleting = true)
            AdminDeletedResponse(id.toString(), true)
        }
    }

    suspend fun candidates(channelIds: List<String>, keywords: List<String>, uploadsMaxPages: Int): ChannelCandidateResponse {
        val words = keywords.map(String::trim)
        if (channelIds.size !in 1..10 || channelIds.toSet().size != channelIds.size || channelIds.any { !channelIdPattern.matches(it) }) {
            throw InvalidInputException("channelIds에는 서로 다른 채널 ID를 1~10개 입력해 주세요.")
        }
        if (words.size !in 1..10 || words.any { it.length !in 1..80 } || uploadsMaxPages !in 1..20) {
            throw InvalidInputException("keywords는 1~10개(각 1~80자), uploadsMaxPages는 1~20이어야 합니다.")
        }
        val channels = DatabaseFactory.dbQuery(requireDb()) {
            val byId = VerifiedChannelsTable.selectAll()
                .where { VerifiedChannelsTable.channelId inList channelIds }
                .map(::toDto).associateBy { it.channelId }
            channelIds.map { byId[it] ?: throw channelNotFound() }
        }
        val scans = coroutineScope {
            val semaphore = Semaphore(3)
            channels.map { channel ->
                async {
                    semaphore.withPermit {
                        youtube.scanChannelOnDemand(channel.channelId, channel.uploadsPlaylistId, words, uploadsMaxPages)
                    }
                }
            }.awaitAll()
        }

        val seenVideos = mutableSetOf<String>()
        val winners = mutableMapOf<String, VerifiedChannelDto>()
        val candidates = channels.zip(scans).flatMapIndexed { index, (channel, scan) ->
            scan.items.filter { seenVideos.add(it.videoId) }.map { candidate ->
                val key = normalizeCandidateSongKey(candidate.title, channel.title, words, candidate.videoId)
                val winner = winners.putIfAbsent(key, channel)
                ChannelCandidateItemDto(
                    candidate.videoId, candidate.title, channel.channelId, channel.title, index + 1, key,
                    candidate.sourceLabel, candidate.isUploadFallback, winner != null, winner?.channelId, winner?.title
                )
            }
        }
        val stats = channels.zip(scans).map { (channel, scan) ->
            ChannelScanStatDto(channel.channelId, channel.title, scan.matchedPlaylists, scan.scannedUploadPages, scan.uploadsTruncated)
        }
        return ChannelCandidateResponse(candidates, stats, winners.size, candidates.size - winners.size)
    }

    suspend fun resolveLinks(urls: List<String>): ResolvedYoutubeLinks {
        if (urls.size !in 1..20) throw InvalidInputException("urls에는 유튜브 주소를 1~20개 입력해 주세요.")
        val links = urls.mapIndexed { index, raw -> parseLink(raw.trim(), index + 1) }
        val items = linkedMapOf<String, ResolvedYoutubeItem>()
        for (link in links.distinct()) {
            if (items.size == 50) break
            when (link) {
                is Link.Video -> items.putIfAbsent(link.id, ResolvedYoutubeItem(link.id, "", ""))
                is Link.Playlist -> {
                    for (item in playlists.fetch(link.id, maxItems = 50).items) {
                        if (item.available) items[item.videoId] = ResolvedYoutubeItem(item.videoId, item.title, item.channel)
                        if (items.size == 50) break
                    }
                }
            }
        }
        return ResolvedYoutubeLinks(items.values.toList())
    }

    private data class DueVideo(val id: String, val checked: OffsetDateTime?)

    suspend fun refreshVideoTitles(now: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC)): VideoTitlesRefreshResponse {
        val database = requireDb()
        var scanned = 0
        var updated = 0
        var unavailable = 0
        var failedBatches = 0
        val completed = withTimeoutOrNull(60_000L) {
            val due = DatabaseFactory.dbQuery(database) {
                val missing = songsWithChannel().select(SongsTable.videoId).withDistinct()
                    .where { SongsTable.videoId.isNotNull() and VideoTitlesTable.videoId.isNull() }
                    .orderBy(SongsTable.videoId).limit(2000)
                    .map { DueVideo(requireNotNull(it[SongsTable.videoId]), null) }
                missing + VideoTitlesTable.select(VideoTitlesTable.videoId, VideoTitlesTable.checkedAt)
                    .where { VideoTitlesTable.checkedAt lessEq now.minusDays(21) }
                    .orderBy(VideoTitlesTable.checkedAt to SortOrder.ASC, VideoTitlesTable.videoId to SortOrder.ASC)
                    .limit(2000 - missing.size)
                    .map { DueVideo(it[VideoTitlesTable.videoId], it[VideoTitlesTable.checkedAt]) }
            }
            scanned = due.size
            for (batch in due.chunked(50)) {
                val videos = try {
                    youtube.fetchVideos(batch.map { it.id })
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    logger.warn("영상 제목 갱신 중단 ({})", (e as? ApiException)?.code ?: e.javaClass.simpleName)
                    failedBatches++
                    break
                }
                val counts = DatabaseFactory.dbQuery(database) { applyBatch(batch, videos, now) }
                updated += counts.first
                unavailable += counts.second
            }
            true
        }
        if (completed == null) {
            logger.warn("영상 제목 갱신 시간 초과")
            failedBatches++
        }
        // 조회 실패·시간 초과 때도 만료 처리는 실행한다. DELETE가 실제 지운 영상만 정리한다.
        DatabaseFactory.dbQuery(database) {
            exec(
                """
                WITH expired AS (DELETE FROM video_titles WHERE checked_at <= ? RETURNING video_id)
                UPDATE songs s SET title = ? FROM expired e
                WHERE s.video_id = e.video_id AND s.title_source = 'youtube'
                """.trimIndent(),
                listOf(VideoTitlesTable.checkedAt.columnType to now.minusDays(28), TextColumnType() to SongService.UNTITLED),
                explicitStatementType = StatementType.UPDATE
            )
        }
        return VideoTitlesRefreshResponse(scanned, updated, unavailable, failedBatches)
    }

    // 한 묶음에 한 문장. 갱신 전에 본 시각과 일치하는 행 또는 새로 삽입한 행만 곡에 전파한다.
    private fun Transaction.applyBatch(
        batch: List<DueVideo>, videos: Map<String, YoutubeVideoMetadata>, now: OffsetDateTime
    ): Pair<Int, Int> {
        val args = batch.flatMap { due ->
            val video = videos[due.id]?.takeIf { it.isAvailable }
            listOf(
                TextColumnType() to due.id,
                VideoTitlesTable.checkedAt.columnType to due.checked,
                TextColumnType() to (video?.title?.trim()?.ifEmpty { due.id }?.take(300) ?: "(비공개 또는 삭제된 영상)"),
                TextColumnType() to video?.channelTitle?.trim()?.take(200).orEmpty(),
                BooleanColumnType() to (video != null),
                VideoTitlesTable.checkedAt.columnType to now
            )
        }
        val rows = batch.joinToString { "(?::text, ?::timestamptz, ?::text, ?::text, ?::boolean, ?::timestamptz)" }
        return checkNotNull(exec(
            """
            WITH incoming(id, checked, title, author, available, stamp) AS (VALUES $rows),
            saved AS (
                INSERT INTO video_titles AS v (video_id, title, author, is_available, fetched_at, checked_at)
                SELECT id, title, author, available, stamp, stamp FROM incoming i
                WHERE checked IS NULL OR EXISTS (
                    SELECT 1 FROM video_titles t WHERE t.video_id = i.id AND t.checked_at = i.checked
                )
                ON CONFLICT (video_id) DO UPDATE SET title = excluded.title, author = excluded.author,
                    is_available = excluded.is_available, fetched_at = excluded.fetched_at, checked_at = excluded.checked_at
                WHERE v.checked_at = (SELECT checked FROM incoming WHERE id = v.video_id)
                RETURNING *
            ), matched AS (
                SELECT v.*, old.title AS old_title, old.author AS old_author
                FROM saved v LEFT JOIN video_titles old ON old.video_id = v.video_id AND old.is_available
            ), synced AS (
                UPDATE songs s SET
                    title = CASE WHEN s.title_source = 'youtube' OR
                        (s.title_source IS NULL AND v.is_available AND s.title IN (v.title, v.old_title))
                        THEN v.title ELSE s.title END,
                    title_source = COALESCE(s.title_source, CASE WHEN v.is_available AND
                        s.title IN (v.title, v.old_title) THEN 'youtube' ELSE 'user' END),
                    artist = CASE WHEN NOT s.artist_confirmed AND v.is_available AND
                        btrim(s.artist) IN (btrim(v.author), btrim(v.old_author)) THEN '' ELSE s.artist END,
                    artist_confirmed = true
                FROM matched v WHERE s.video_id = v.video_id AND
                    (s.title_source IS NULL OR (s.title_source = 'youtube' AND s.title <> v.title) OR NOT s.artist_confirmed)
            )
            SELECT count(*) FILTER (WHERE is_available), count(*) FILTER (WHERE NOT is_available) FROM saved
            """.trimIndent(), args, explicitStatementType = StatementType.SELECT
        ) { result ->
            check(result.next())
            result.getInt(1) to result.getInt(2)
        })
    }


    private fun Transaction.requireLockedOwner(actorId: UUID) {
        val role = ProfilesTable.select(ProfilesTable.role).where { ProfilesTable.id eq actorId }
            .forUpdate().singleOrNull()?.get(ProfilesTable.role)
        if (role != "owner") throw ApiException(HttpStatusCode.Forbidden, "FORBIDDEN", "관리자 권한이 필요합니다.")
    }

    private fun Transaction.audit(actorId: UUID, action: String, channel: VerifiedChannelDto, reason: String, deleting: Boolean) {
        val state = buildJsonObject {
            put("id", channel.id)
            put("channelId", channel.channelId)
            put("uploadsPlaylistId", channel.uploadsPlaylistId)
            put("title", channel.title)
            put("channelUrl", channel.channelUrl)
            put("handle", channel.handle)
        }
        AdminAuditTable.insert {
            it[AdminAuditTable.actorId] = actorId
            it[AdminAuditTable.action] = action
            it[targetId] = channel.id
            it[before] = state.takeIf { deleting }
            it[after] = state.takeUnless { deleting }
            it[AdminAuditTable.reason] = reason
        }
    }

    private fun toDto(row: ResultRow) = with(VerifiedChannelsTable) {
        VerifiedChannelDto(
            row[id].toString(), row[channelId], row[uploadsPlaylistId], row[title], row[channelUrl], row[handle],
            DateTimeFormatter.ISO_INSTANT.format(row[createdAt].toInstant())
        )
    }

    private fun parseChannelUrl(url: String): YoutubeChannelLookup {
        if (channelIdPattern.matches(url)) return YoutubeChannelLookup("id", url)
        if (handlePattern.matches(url)) return YoutubeChannelLookup("forHandle", url)
        val uri = parseUri(url)
        if (uri != null && uri.scheme.equals("https", true) && uri.host?.lowercase(Locale.ROOT) in youtubeHosts) {
            val parts = uri.path.orEmpty().split('/')
            val first = parts.getOrNull(1).orEmpty()
            val second = parts.getOrNull(2).orEmpty()
            if (handlePattern.matches(first)) return YoutubeChannelLookup("forHandle", first)
            if (first == "channel" && channelIdPattern.matches(second) && parts.drop(3).all(String::isEmpty)) {
                return YoutubeChannelLookup("id", second)
            }
            if (first == "user" && usernamePattern.matches(second)) return YoutubeChannelLookup("forUsername", second)
        }
        throw ApiException(HttpStatusCode.BadRequest, "INVALID_CHANNEL_URL", "유튜브 채널 핸들(@...) 또는 /channel/UC... 주소를 입력해 주세요.")
    }

    private sealed interface Link {
        data class Video(val id: String) : Link
        data class Playlist(val id: String) : Link
    }

    private fun parseLink(raw: String, line: Int): Link {
        val uri = parseUri(raw)
        if (uri != null && (uri.scheme.equals("https", true) || uri.scheme.equals("http", true))) {
            val host = uri.host?.lowercase(Locale.ROOT)
            val path = uri.path.orEmpty()
            if (host in youtubeHosts && path == "/playlist") return Link.Playlist(PlaylistImportService.parsePlaylistId(raw))
            val id = when {
                host in youtubeHosts && path == "/watch" -> uri.rawQuery.orEmpty().split('&')
                    .firstOrNull { it.startsWith("v=") }?.substring(2)
                host == "youtu.be" -> path.removePrefix("/")
                else -> null
            }
            if (id != null && SongService.VIDEO_ID_REGEX.matches(id)) return Link.Video(id)
        }
        throw InvalidInputException(line.toString() + "번째 줄에 올바른 유튜브 영상 또는 재생목록 주소를 입력해 주세요.")
    }

    private fun parseUri(raw: String): URI? = try {
        URI(raw).takeIf { it.rawUserInfo == null && it.port == -1 }
    } catch (_: URISyntaxException) {
        null
    }

    private fun channelNotFound() = ApiException(HttpStatusCode.NotFound, "CHANNEL_NOT_FOUND", "유튜브에서 해당 채널을 찾을 수 없어요.")

    companion object {
        private val channelIdPattern = Regex("UC[A-Za-z0-9_-]{22}")
        private val uploadsIdPattern = Regex("UU[A-Za-z0-9_-]{22}")
        private val handlePattern = Regex("@[A-Za-z0-9_.-]{1,99}")
        private val usernamePattern = Regex("[A-Za-z0-9_.-]{1,100}")
        private val youtubeHosts = setOf("youtube.com", "www.youtube.com", "m.youtube.com")
    }
}

private val candidateNoise = listOf(
    "how to play", "main riff", "backing track", "guitar", "bass", "piano", "acoustic", "electric",
    "tab", "tabs", "lesson", "lessons", "tutorial", "tutorials", "cover", "full", "riff", "solo",
    "chords", "strumming", "with", "official", "video", "hd", "4k"
)
private val candidateApostrophes = Regex("['’‘" + 96.toChar() + "]")
private val candidateSeparators = Regex("[^\\p{L}\\p{N}]+")

internal fun normalizeCandidateSongKey(title: String, channelTitle: String, keywords: List<String>, videoId: String): String {
    fun normalized(value: String) = Normalizer.normalize(value, Normalizer.Form.NFKC)
        .lowercase(Locale.ROOT).replace(candidateApostrophes, "").trim()

    var key = normalized(title)
    val artistPrefixes = (keywords + channelTitle).map(::normalized).filter(String::isNotBlank)
    val prefix = artistPrefixes.firstOrNull { key.startsWith("$it - ") }
    if (prefix != null) key = key.removePrefix("$prefix - ")
    val channelTokens = normalized(channelTitle).split(candidateSeparators).filter(String::isNotBlank)
    val noise = (candidateNoise + channelTokens).distinct().joinToString("|", transform = Regex::escape)
    key = key.replace(Regex("(?<![\\p{L}\\p{N}])(?:$noise)(?![\\p{L}\\p{N}])"), " ")
        .replace(candidateSeparators, " ").trim()
    return key.takeIf { it.codePointCount(0, it.length) >= 2 } ?: "vid:$videoId"
}
