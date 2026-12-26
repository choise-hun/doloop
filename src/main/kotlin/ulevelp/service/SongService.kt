package ulevelp.service

import io.ktor.http.*
import kotlinx.coroutines.async
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.statements.UpdateBuilder
import org.jetbrains.exposed.sql.vendors.ForUpdateOption
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.SqlExpressionBuilder.inList
import ulevelp.api.ApiException
import ulevelp.api.InvalidInputException
import ulevelp.api.NotFoundException
import ulevelp.db.*
import org.slf4j.LoggerFactory
import ulevelp.service.CategoryService.Companion.categoryIdsBySong
import ulevelp.service.CategoryService.Companion.insertCategory
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID

@Serializable
data class SongDto(
    val id: String,
    val title: String,
    val artist: String,
    val channel: String,
    val status: String,
    val statusCode: String,
    val videoId: String?,
    val pos: Double?,
    val a: Double?,
    val b: Double?,
    val rate: Double,
    val lastDate: String?,
    val memo: String,
    val categoryIds: List<String>,
    val totalSeconds: Long,
    val resumeUrl: String,
    val durationSec: Int = 0,
    val createdAt: String = "",
    /** 항상 "youtube". TAB 폐기(TX-2) 뒤에도 옛 클라이언트 호환을 위해 필드만 남긴다 */
    val mediaType: String = SongsTable.MEDIA_YOUTUBE
)

@Serializable
data class SongEnvelope(val song: SongDto?)

@Serializable
data class SongListResponse(val songs: List<SongDto>)

@Serializable
data class SongPresetDto(
    val id: String,
    val songId: String,
    val name: String,
    val a: Double,
    val b: Double,
    val rate: Double,
    val completed: Boolean,
    val waitSec: Int,
    val createdAt: String,
    val updatedAt: String
)

@Serializable
data class PresetListResponse(val presets: List<SongPresetDto>)

@Serializable
data class PresetEnvelope(val ok: Boolean = true, val preset: SongPresetDto)

data class UpsertPresetInput(
    val name: String,
    val a: BigDecimal,
    val b: BigDecimal,
    val rate: BigDecimal = BigDecimal("1.00"),
    val completed: Boolean = false,
    val merge: Boolean = true,
    val waitSec: Int? = null
)

@Serializable
data class SongSessionDto(
    val id: String,
    val date: String,
    val seconds: Int,
    val minutes: Double,
    val loops: Int,
    val a: Double?,
    val b: Double?,
    val segment: String,
    val rate: Double?,
    val memo: String,
    val partStats: kotlinx.serialization.json.JsonElement? = null,
    val coveragePct: Int = 0,
    val lastPracticedAt: String? = null
)

@Serializable
data class SongDetailResponse(
    val song: SongDto,
    val sessions: List<SongSessionDto>,
    val takes: List<TakeDto>,
    val presets: List<SongPresetDto> = emptyList()
)

@Serializable
data class MigrateLocalResponse(
    val created: Int,
    val skipped: Int,
    val migratedLocalAt: String?
)

data class CreateSongInput(
    val videoId: String,
    val title: String,
    val artist: String,
    val rate: BigDecimal,
    val a: BigDecimal? = null,
    val b: BigDecimal? = null
)

data class CreateSongResult(
    val song: SongDto,
    val created: Boolean
)

data class UpdateSongInput(
    val statusCode: String?,
    val memo: String?,
    val title: String?,
    // null이면 그대로, 값이 있으면 통째로 교체(빈 목록 = 전부 해제)
    val categoryIds: List<UUID>? = null,
    val artist: String? = null
)

data class LocalSongItem(
    val videoId: String,
    val pos: BigDecimal?,
    val a: BigDecimal?,
    val b: BigDecimal?,
    val rate: BigDecimal,
    val date: LocalDate?
)

private val DATE_REGEX = Regex("^\\d{4}-\\d{2}-\\d{2}$")
private val MIN_DATE = LocalDate.of(2000, 1, 1)

/** LB-1 `POST /songs/batch` 분류 지정: 없음 · 기존 내 분류 · 새 분류(이름은 라우트가 trim·1..20 검증) */
sealed interface SongBatchTarget {
    data object None : SongBatchTarget
    data class Existing(val categoryId: UUID) : SongBatchTarget
    data class NewCategory(val name: String) : SongBatchTarget
}

@Serializable
data class SongBatchResponse(
    val categoryId: String?,
    val categoryCreated: Boolean,
    val imported: Int,
    val alreadyInLibrary: Int,
    val skippedLimit: Int,
    /** 이번에 새로 만든 곡 + 분류에 연결된 기존 곡(요청 순서) */
    val songs: List<SongDto>
)

class SongService(
    private val db: Database?,
    private val videoMetaClient: VideoMetaClient,
    private val publicAppUrl: String,
    /** LB-1: `videos.list` 50개 일괄 조회. null이거나 실패하면 oEmbed로 대신한다 */
    private val youtubeChannelClient: YoutubeChannelClient? = null
) {
    private val log = LoggerFactory.getLogger(SongService::class.java)

    private fun requireDb(): Database =
        db ?: throw ApiException(
            status = HttpStatusCode.ServiceUnavailable,
            code = "DB_UNAVAILABLE",
            message = "데이터베이스가 연결되어 있지 않습니다."
        )

    private fun formatTimestamp(dt: OffsetDateTime): String =
        DateTimeFormatter.ISO_INSTANT.format(dt.toInstant())

    private fun Transaction.loadSongDto(userId: UUID, songId: UUID? = null, videoId: String? = null): SongDto? {
        val query = songsWithChannel().selectAll().where { SongsTable.userId eq userId }
        if (songId != null) {
            query.andWhere { SongsTable.id eq songId }
        }
        if (videoId != null) {
            query.andWhere { SongsTable.videoId eq videoId }
        }
        val row = query.singleOrNull() ?: return null

        val actualSongId = row[SongsTable.id]
        val sumExpr = SessionsTable.seconds.sum()
        val totalSec = SessionsTable
            .select(sumExpr)
            .where { (SessionsTable.userId eq userId) and (SessionsTable.songId eq actualSongId) }
            .singleOrNull()
            ?.get(sumExpr)?.toLong() ?: 0L

        val categoryIds = categoryIdsBySong(userId, listOf(actualSongId))[actualSongId].orEmpty()
        return rowToDto(row, totalSec, categoryIds)
    }

    suspend fun list(userId: UUID, statusCode: String?): List<SongDto> {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            loadList(userId, statusCode)
        }
    }

    private fun Transaction.loadList(userId: UUID, statusCode: String?): List<SongDto> {
        val query = songsWithChannel().selectAll().where { SongsTable.userId eq userId }
        if (statusCode != null) {
            query.andWhere { SongsTable.status eq statusCode }
        }
        val songRows = query.toList()

        val sumExpr = SessionsTable.seconds.sum()
        val totalSecondsMap = SessionsTable
            .select(SessionsTable.songId, sumExpr)
            .where { SessionsTable.userId eq userId }
            .groupBy(SessionsTable.songId)
            .associate { it[SessionsTable.songId] to (it[sumExpr]?.toLong() ?: 0L) }

        val categoryIdsMap = categoryIdsBySong(userId)

        return songRows.sortedWith(LIST_ORDER).map { row ->
            val songId = row[SongsTable.id]
            val totalSec = totalSecondsMap[songId] ?: 0L
            rowToDto(row, totalSec, categoryIdsMap[songId].orEmpty())
        }
    }

    /**
     * SL-2 곡 순서 저장(명세 §5.2). [ids] = 화면에 보이는 폴더의 곡을 새 순서대로(중복 없음은 라우트가 검사).
     * 전체 순서에서 [ids] 곡들이 차지한 자리에 [ids] 순서대로 다시 넣고 나머지는 제자리, 전체를 0..n-1로 다시 매긴다.
     * 하나라도 내 곡이 아니면(없음·다른 사용자) 404, DB 무변경. 반환 = `GET /songs`와 같은 전체 목록
     */
    suspend fun reorder(userId: UUID, ids: List<UUID>): List<SongDto> {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            tierContext(userId, lock = true) // 곡 생성·삭제·다른 순서 저장과 직렬화(새 곡 트리거의 MIN 계산 경합 방지)
            val rows = SongsTable.select(SongsTable.id, SongsTable.sortOrder, SongsTable.createdAt)
                .where { SongsTable.userId eq userId }
                .forUpdate()
                .toList()
                .sortedWith(LIST_ORDER)
            val current = rows.map { it[SongsTable.id] }
            val own = current.toHashSet()
            if (ids.any { it !in own }) {
                throw NotFoundException("곡을 찾을 수 없습니다.")
            }
            val oldOrder = rows.associate { it[SongsTable.id] to it[SongsTable.sortOrder] }
            applySubsetOrder(current, ids).forEachIndexed { index, songId ->
                if (oldOrder[songId] != index) { // 바뀐 행만 UPDATE(updated_at 트리거를 불필요하게 돌리지 않는다)
                    SongsTable.update({ (SongsTable.id eq songId) and (SongsTable.userId eq userId) }) {
                        it[sortOrder] = index
                    }
                }
            }
            SharedFolderSync.resyncCategories(this, userId, null) // 공개본 순서도 sort_order를 따른다(E1)

            loadList(userId, null)
        }
    }

    /**
     * 곡 제목 일괄 변경(UXP): 단일 트랜잭션에서 소유권 검증 후 바뀐 곡만 UPDATE.
     * 하나라도 내 곡이 아니면 404, DB 무변경. 반환 = `GET /songs`와 같은 전체 목록
     */
    suspend fun batchUpdateTitles(userId: UUID, items: List<Pair<UUID, String>>): List<SongDto> {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            tierContext(userId, lock = true)
            val ids = items.map { it.first }
            val existing = SongsTable.select(SongsTable.id, SongsTable.title)
                .where { (SongsTable.userId eq userId) and (SongsTable.id inList ids) }
                .forUpdate()
                .associate { it[SongsTable.id] to it[SongsTable.title] }
            if (existing.size != ids.size) {
                throw NotFoundException("곡을 찾을 수 없습니다.")
            }
            var changed = false
            for ((songId, rawTitle) in items) {
                val trimmed = rawTitle.trim()
                if (existing[songId] != trimmed) {
                    SongsTable.update({ (SongsTable.id eq songId) and (SongsTable.userId eq userId) }) {
                        it[title] = trimmed
                        it[titleSource] = "user"
                    }
                    changed = true
                }
            }
            if (changed) {
                SharedFolderSync.resyncCategories(this, userId, null)
            }
            loadList(userId, null)
        }
    }

    suspend fun findByVideo(userId: UUID, videoId: String): SongDto? {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            loadSongDto(userId = userId, videoId = videoId)
        }
    }

    suspend fun getDetail(userId: UUID, songId: UUID): SongDetailResponse {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            val songRow = songsWithChannel().selectAll()
                .where { (SongsTable.id eq songId) and (SongsTable.userId eq userId) }
                .singleOrNull() ?: throw NotFoundException("곡을 찾을 수 없습니다.")

            val sessionRows = SessionsTable.selectAll()
                .where { (SessionsTable.userId eq userId) and (SessionsTable.songId eq songId) }
                .orderBy(SessionsTable.date to SortOrder.DESC, SessionsTable.updatedAt to SortOrder.DESC)
                .toList()

            val totalSec = sessionRows.sumOf { it[SessionsTable.seconds].toLong() }
            val songDto = rowToDto(songRow, totalSec, categoryIdsBySong(userId, listOf(songId))[songId].orEmpty())

            val sessions = sessionRows.map { row ->
                val sec = row[SessionsTable.seconds]
                val aVal = row[SessionsTable.a]
                val bVal = row[SessionsTable.b]
                SongSessionDto(
                    id = row[SessionsTable.id].toString(),
                    date = row[SessionsTable.date].toString(),
                    seconds = sec,
                    minutes = SessionService.toMinutes(sec),
                    loops = row[SessionsTable.loops],
                    a = aVal?.toDouble(),
                    b = bVal?.toDouble(),
                    segment = SessionService.formatSegment(aVal, bVal),
                    rate = row[SessionsTable.rate]?.toDouble(),
                    memo = row[SessionsTable.memo],
                    partStats = row[SessionsTable.partStats],
                    coveragePct = row[SessionsTable.coveragePct],
                    lastPracticedAt = row[SessionsTable.lastPracticedAt]?.let(::formatTimestamp)
                )
            }

            val takes = TakesTable.selectAll()
                .where { (TakesTable.userId eq userId) and (TakesTable.songId eq songId) }
                .orderBy(TakesTable.recordedAt to SortOrder.DESC)
                .map { SessionService.rowToTakeDto(it) }

            val presets = SongPresetsTable.selectAll()
                .where { (SongPresetsTable.songId eq songId) and (SongPresetsTable.userId eq userId) }
                .orderBy(SongPresetsTable.createdAt to SortOrder.ASC)
                .map { rowToPresetDto(it) }

            SongDetailResponse(
                song = songDto,
                sessions = sessions,
                takes = takes,
                presets = presets
            )
        }
    }

    private fun cacheTitle(id: String, meta: VideoMeta?): String? {
        if (meta != null) VideoTitlesTable.insertIgnore {
            it[videoId] = id
            it[title] = meta.title.take(300)
            it[author] = meta.author.take(200)
        }
        return VideoTitlesTable.select(VideoTitlesTable.title).where { VideoTitlesTable.videoId eq id }
            .singleOrNull()?.get(VideoTitlesTable.title)
    }

    suspend fun create(userId: UUID, input: CreateSongInput): CreateSongResult {
        val database = requireDb()

        // 1. 트랜잭션 A: 이미 존재하는 곡 확인 (있으면 oEmbed 호출하지 않고 바로 반환)
        val existing = DatabaseFactory.dbQuery(database) {
            loadSongDto(userId = userId, videoId = input.videoId)
        }
        if (existing != null) {
            return CreateSongResult(song = existing, created = false)
        }

        val cached = DatabaseFactory.dbQuery(database) {
            VideoTitlesTable.select(VideoTitlesTable.videoId).where { VideoTitlesTable.videoId eq input.videoId }.any()
        }
        val meta = if (cached) null else kotlinx.coroutines.withTimeoutOrNull(3_000L) {
            videoMetaClient.fetch(input.videoId)
        }

        // 3. 트랜잭션 B: 곡 한도(티어) 확인 후 insertIgnore. 프로필 잠금으로 동시 등록도 한도를 넘지 않는다
        return DatabaseFactory.dbQuery(database) {
            val ctx = tierContext(userId, lock = true)
            loadSongDto(userId = userId, videoId = input.videoId)?.let {
                return@dbQuery CreateSongResult(song = it, created = false) // 그 사이 등록됨: 새 곡이 아니라 한도를 쓰지 않는다
            }
            requireSongSlots(ctx, 1)
            val finalTitle = cacheTitle(input.videoId, meta) ?: input.title.ifBlank { UNTITLED }
            val newId = UUID.randomUUID()
            val insertedCount = SongsTable.insertIgnore {
                it[id] = newId
                it[SongsTable.userId] = userId
                it[title] = finalTitle
                it[artist] = ""
                it[titleSource] = "youtube"
                it[artistConfirmed] = true
                it[videoId] = input.videoId
                it[rate] = input.rate
                it[a] = input.a
                it[b] = input.b
            }.insertedCount

            if (insertedCount == 1) {
                OutboxRepository.enqueueIfSyncEnabled(userId, "song", newId, "upsert")
                val row = songsWithChannel().selectAll().where { SongsTable.id eq newId }.single()
                CreateSongResult(song = rowToDto(row, 0L, emptyList()), created = true)
            } else {
                val song = loadSongDto(userId = userId, videoId = input.videoId)
                    ?: error("Failed to load existing song after insertIgnore collision")
                CreateSongResult(song = song, created = false)
            }
        }
    }

    suspend fun update(userId: UUID, songId: UUID, input: UpdateSongInput): SongDto {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            val current = SongsTable.select(SongsTable.title)
                .where { (SongsTable.id eq songId) and (SongsTable.userId eq userId) }
                .forUpdate().singleOrNull() ?: throw NotFoundException("곡을 찾을 수 없습니다.")
            val changedTitle = input.title?.takeIf { it != current[SongsTable.title] }
            val songFieldsChanged = input.statusCode != null || input.memo != null || changedTitle != null || input.artist != null
            if (songFieldsChanged) {
                SongsTable.update({ (SongsTable.id eq songId) and (SongsTable.userId eq userId) }) {
                    if (input.statusCode != null) it[status] = input.statusCode
                    if (input.memo != null) it[memo] = input.memo
                    if (changedTitle != null) {
                        it[title] = changedTitle
                        it[titleSource] = "user"
                    }
                    if (input.artist != null) {
                        it[artist] = input.artist.trim()
                        it[artistConfirmed] = true
                    }
                }
            }

            if (input.categoryIds != null) {
                replaceCategories(userId, songId, input.categoryIds)
            }

            // 분류는 노션으로 보내지 않으므로 분류만 바뀐 경우엔 적재하지 않는다
            if (songFieldsChanged) {
                OutboxRepository.enqueueIfSyncEnabled(userId, "song", songId, "upsert")
            }
            // 자동 연동(M1-4a): 분류 소속·상태(순서)가 바뀌었을 수 있다
            SharedFolderSync.resyncCategories(this, userId, null)

            loadSongDto(userId = userId, songId = songId)
                ?: throw NotFoundException("곡을 찾을 수 없습니다.")
        }
    }

    suspend fun delete(userId: UUID, songId: UUID): List<Long> {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            tierContext(userId, lock = true)
            val exists = SongsTable.selectAll()
                .where { (SongsTable.id eq songId) and (SongsTable.userId eq userId) }
                .count() > 0L
            if (!exists) {
                throw NotFoundException("곡을 찾을 수 없습니다.")
            }

            val supabaseStorageKeys = TakesTable
                .select(TakesTable.storageKey)
                .where { (TakesTable.userId eq userId) and (TakesTable.songId eq songId) and (TakesTable.storage eq "supabase") }
                .map { it[TakesTable.storageKey] }

            val trashIds = mutableListOf<Long>()
            for (storageKey in supabaseStorageKeys) {
                val trashId = StorageTrashTable.insert {
                    it[StorageTrashTable.storageKey] = storageKey
                } get StorageTrashTable.id
                trashIds.add(trashId)
            }

            val sessionIds = SessionsTable
                .select(SessionsTable.id)
                .where { (SessionsTable.userId eq userId) and (SessionsTable.songId eq songId) }
                .map { it[SessionsTable.id] }

            OutboxRepository.enqueueIfSyncEnabled(userId, "song", songId, "delete")
            for (sessionId in sessionIds) {
                OutboxRepository.enqueueIfSyncEnabled(userId, "session", sessionId, "delete")
            }

            // CASCADE also deletes cards; lock them before attachments, as the retention cron does.
            ulevelp.db.SharedPracticeCardsTable.selectAll().where { ulevelp.db.SharedPracticeCardsTable.sessionId inList sessionIds }
                .orderBy(ulevelp.db.SharedPracticeCardsTable.id)
                .forUpdate(org.jetbrains.exposed.sql.vendors.ForUpdateOption.ForUpdate).toList()
            trashIds.addAll(with(ShareAttachmentService(database, null, StorageTrashService(database, null))) {
                removeShareAttachments { ulevelp.db.SharedCardAttachmentsTable.sessionId inList sessionIds }
            })
            SongsTable.deleteWhere { (SongsTable.id eq songId) and (SongsTable.userId eq userId) }
            SharedFolderSync.resyncCategories(this, userId, null) // 자동 연동(M1-4a): 지운 곡을 공개본에서도 뺀다

            trashIds
        }
    }

    suspend fun migrateLocal(
        userId: UUID,
        items: List<LocalSongItem>,
        invalidCount: Int,
        markMigrated: Boolean
    ): MigrateLocalResponse {
        val database = requireDb()

        // 1. items에서 같은 videoId는 처음 것만 남긴다
        val seenVideoIds = mutableSetOf<String>()
        val deduplicatedItems = mutableListOf<LocalSongItem>()
        var dupCount = 0
        for (item in items) {
            if (seenVideoIds.add(item.videoId)) {
                deduplicatedItems.add(item)
            } else {
                dupCount++
            }
        }

        // 2. 트랜잭션 A: 이미 등록된 곡 제외
        val candidateVideoIds = deduplicatedItems.map { it.videoId }
        val existingVideoIds = DatabaseFactory.dbQuery(database) {
            if (candidateVideoIds.isEmpty()) emptySet()
            else {
                SongsTable.select(SongsTable.videoId)
                    .where { (SongsTable.userId eq userId) and (SongsTable.videoId inList candidateVideoIds) }
                    .map { it[SongsTable.videoId] }
                    .toSet()
            }
        }
        val toFetch = deduplicatedItems.filter { it.videoId !in existingVideoIds }
        val existingCount = deduplicatedItems.size - toFetch.size

        // 3. 트랜잭션 밖: 남은 항목마다 videoMetaClient.fetch (Semaphore(8))
        val fetchedList = coroutineScope {
            val sem = Semaphore(8)
            toFetch.map { item ->
                async {
                    sem.withPermit {
                        val meta = videoMetaClient.fetch(item.videoId)
                        item to meta
                    }
                }
            }.awaitAll()
        }

        // 4. 트랜잭션 B: insertIgnore + profiles.migrated_local_at 갱신
        // 곡 한도를 넘는 새 곡이 있으면 통째 403(부분 등록 없음, M1-1 A3) — 트랜잭션이 전부 되돌린다
        return DatabaseFactory.dbQuery(database) {
            val ctx = tierContext(userId, lock = true)
            var created = 0
            var conflictCount = 0

            for ((item, meta) in fetchedList) {
                val newId = UUID.randomUUID()
                val insCount = SongsTable.insertIgnore {
                    it[id] = newId
                    it[SongsTable.userId] = userId
                    it[title] = cacheTitle(item.videoId, meta) ?: UNTITLED
                    it[artist] = ""
                    it[titleSource] = "youtube"
                    it[artistConfirmed] = true
                    it[videoId] = item.videoId
                    it[pos] = item.pos
                    it[a] = item.a
                    it[b] = item.b
                    it[rate] = item.rate
                    it[lastDate] = item.date
                }.insertedCount

                if (insCount == 1) {
                    requireSongSlots(ctx, 0)
                    created++
                    OutboxRepository.enqueueIfSyncEnabled(userId, "song", newId, "upsert")
                } else {
                    conflictCount++
                }
            }

            if (markMigrated) {
                ProfilesTable.update({ ProfilesTable.id eq userId }) {
                    it[migratedLocalAt] = OffsetDateTime.now(ZoneOffset.UTC)
                }
            }

            val currentMigratedAt = ProfilesTable
                .select(ProfilesTable.migratedLocalAt)
                .where { ProfilesTable.id eq userId }
                .singleOrNull()
                ?.get(ProfilesTable.migratedLocalAt)
                ?.let { formatTimestamp(it) }

            val skipped = invalidCount + dupCount + existingCount + conflictCount
            MigrateLocalResponse(
                created = created,
                skipped = skipped,
                migratedLocalAt = currentMigratedAt
            )
        }
    }

    /**
     * LB-1 Smart Paste 일괄 등록(`POST /songs/batch`, LB_구현명세 §1.4 A). [videoIds]는 라우트가 형식·1..50·중복 제거를 마친 목록.
     * 메타 조회(YouTube `videos.list` → oEmbed)는 트랜잭션 밖. 쓰기는 프로필 잠금 아래에서 한도 검사·삽입·분류 연결을 원자적으로 한다.
     * 이미 내 보관함에 있는 곡은 곡 칸을 쓰지 않고 분류에만, 새 곡은 남은 칸까지(나머지 skippedLimit)
     */
    suspend fun batchCreate(userId: UUID, videoIds: List<String>, target: SongBatchTarget): SongBatchResponse {
        val database = requireDb()

        // 1. 사전 확인(잠금 없음): 분류 검증으로 외부 호출 낭비를 줄이고, 메타가 필요한 새 곡만 고른다
        val needMeta = DatabaseFactory.dbQuery(database) {
            val ctx = tierContext(userId)
            checkBatchTarget(ctx, target)
            val inLibrary = SongsTable.select(SongsTable.videoId)
                .where { (SongsTable.userId eq userId) and (SongsTable.videoId inList videoIds) }
                .mapNotNull { it[SongsTable.videoId] }
                .toSet()
            val cached = VideoTitlesTable.select(VideoTitlesTable.videoId)
                .where { VideoTitlesTable.videoId inList videoIds }
                .map { it[VideoTitlesTable.videoId] }
                .toSet()
            videoIds.filter { it !in inLibrary && it !in cached }
        }

        // 2. 트랜잭션 밖 메타 조회(backend-kotlin §1·§5)
        val fetched = fetchBatchMeta(needMeta)

        // 3. 잠금 트랜잭션
        return DatabaseFactory.dbQuery(database) {
            val ctx = tierContext(userId, lock = true)
            val (categoryId, created) = when (target) {
                SongBatchTarget.None -> null to false
                is SongBatchTarget.Existing -> {
                    checkBatchTarget(ctx, target)
                    target.categoryId to false
                }
                is SongBatchTarget.NewCategory -> {
                    // 칸이 없으면 403 CATEGORY_LIMIT_EXCEEDED, 이름 중복 409 — 아무 곡도 등록하지 않는다
                    requireCategorySlot(ctx)
                    insertCategory(userId, target.name) to true
                }
            }

            if (fetched.isNotEmpty()) {
                VideoTitlesTable.batchInsert(fetched.entries, ignore = true) { (videoId, meta) ->
                    this[VideoTitlesTable.videoId] = videoId
                    this[VideoTitlesTable.title] = meta.title.take(300)
                    this[VideoTitlesTable.author] = meta.author.take(200)
                }
            }
            val titles: Map<String, VideoMeta> = VideoTitlesTable.selectAll()
                .where { VideoTitlesTable.videoId inList videoIds }
                .associate { it[VideoTitlesTable.videoId] to VideoMeta(it[VideoTitlesTable.title], it[VideoTitlesTable.author]) }

            val existing: Map<String, UUID> = SongsTable.select(SongsTable.videoId, SongsTable.id)
                .where { (SongsTable.userId eq userId) and (SongsTable.videoId inList videoIds) }
                .associate { it[SongsTable.videoId]!! to it[SongsTable.id] } // inList 조건이라 null 없음

            var remaining = remainingSongSlots(ctx) // null = 제한 없음
            var imported = 0
            var already = 0
            var skippedLimit = 0
            val affected = mutableListOf<UUID>()
            for (videoId in videoIds) {
                val existingId = existing[videoId]
                if (existingId != null) {
                    if (categoryId != null) {
                        linkCategory(userId, existingId, categoryId)
                        affected += existingId
                    }
                    already++
                    continue
                }
                if (remaining != null && remaining <= 0L) {
                    skippedLimit++
                    continue
                }
                val meta = titles[videoId]
                val newId = UUID.randomUUID()
                SongsTable.insert {
                    it[id] = newId
                    it[SongsTable.userId] = userId
                    it[title] = meta?.title?.takeIf { t -> t.isNotBlank() } ?: UNTITLED
                    it[artist] = ""
                    it[titleSource] = "youtube"
                    it[artistConfirmed] = true
                    it[SongsTable.videoId] = videoId
                }
                OutboxRepository.enqueueIfSyncEnabled(userId, "song", newId, "upsert")
                if (categoryId != null) linkCategory(userId, newId, categoryId)
                affected += newId
                imported++
                if (remaining != null) remaining--
            }
            if (categoryId != null) {
                SharedFolderSync.resyncCategories(this, userId, listOf(categoryId)) // 자동 연동(M1-4a)
            }

            SongBatchResponse(
                categoryId = categoryId?.toString(),
                categoryCreated = created,
                imported = imported,
                alreadyInLibrary = already,
                skippedLimit = skippedLimit,
                songs = loadSongsByIds(userId, affected)
            )
        }
    }

    /** 기존 분류는 내 것이어야 하고(아니면 404), 새 분류는 칸이 있어야 한다(아니면 403) */
    private fun Transaction.checkBatchTarget(ctx: TierContext, target: SongBatchTarget) {
        when (target) {
            SongBatchTarget.None -> Unit
            is SongBatchTarget.Existing -> {
                val own = CategoriesTable.selectAll()
                    .where { (CategoriesTable.userId eq ctx.userId) and (CategoriesTable.id eq target.categoryId) }
                    .count() > 0L
                if (!own) throw NotFoundException("분류를 찾을 수 없습니다.")
            }
            is SongBatchTarget.NewCategory -> requireCategorySlot(ctx)
        }
    }

    /**
     * 메타 일괄 조회: `videos.list`(최대 50개 1회) 우선, 실패·누락·빈 제목은 oEmbed 병렬(8개씩).
     * 둘 다 실패한 영상은 결과에서 빠진다(곡은 "(제목 없음)"으로 등록)
     */
    private suspend fun fetchBatchMeta(videoIds: List<String>): Map<String, VideoMeta> {
        if (videoIds.isEmpty()) return emptyMap()
        val found = linkedMapOf<String, VideoMeta>()
        val client = youtubeChannelClient
        if (client != null) {
            for (chunk in videoIds.chunked(MAX_BATCH_VIDEO_IDS)) {
                try {
                    client.fetchVideos(chunk).forEach { (id, v) ->
                        if (v.isAvailable && v.title.isNotBlank()) found[id] = VideoMeta(v.title.trim(), v.channelTitle.trim())
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    log.warn("videos.list 일괄 조회 실패, oEmbed로 대신합니다: {}", e.message)
                }
            }
        }
        val rest = videoIds.filter { it !in found }
        if (rest.isNotEmpty()) {
            val sem = Semaphore(8)
            coroutineScope {
                rest.map { id -> async { sem.withPermit { id to videoMetaClient.fetch(id) } } }.awaitAll()
            }.forEach { (id, meta) -> if (meta != null) found[id] = meta }
        }
        return found
    }

    private fun Transaction.linkCategory(userId: UUID, songId: UUID, categoryId: UUID) {
        SongCategoriesTable.insertIgnore {
            it[SongCategoriesTable.userId] = userId
            it[SongCategoriesTable.songId] = songId
            it[SongCategoriesTable.categoryId] = categoryId
        }
    }

    /** [ids] 순서대로 곡 DTO(연습 시간·분류 포함) */
    private fun Transaction.loadSongsByIds(userId: UUID, ids: List<UUID>): List<SongDto> {
        if (ids.isEmpty()) return emptyList()
        val rows = songsWithChannel().selectAll()
            .where { (SongsTable.userId eq userId) and (SongsTable.id inList ids) }
            .associateBy { it[SongsTable.id] }
        val sumExpr = SessionsTable.seconds.sum()
        val totals = SessionsTable.select(SessionsTable.songId, sumExpr)
            .where { (SessionsTable.userId eq userId) and (SessionsTable.songId inList ids) }
            .groupBy(SessionsTable.songId)
            .associate { it[SessionsTable.songId] to (it[sumExpr]?.toLong() ?: 0L) }
        val cats = categoryIdsBySong(userId, ids)
        return ids.distinct().mapNotNull { id -> rows[id]?.let { rowToDto(it, totals[id] ?: 0L, cats[id].orEmpty()) } }
    }

    private fun Transaction.replaceCategories(userId: UUID, songId: UUID, categoryIds: List<UUID>) {
        if (categoryIds.isNotEmpty()) {
            val ownCount = CategoriesTable.selectAll()
                .where { (CategoriesTable.userId eq userId) and (CategoriesTable.id inList categoryIds) }
                .count()
            if (ownCount != categoryIds.size.toLong()) {
                throw InvalidInputException("categoryIds에 내 분류가 아닌 id가 있습니다.")
            }
        }
        SongCategoriesTable.deleteWhere { (SongCategoriesTable.userId eq userId) and (SongCategoriesTable.songId eq songId) }
        SongCategoriesTable.batchInsert(categoryIds) { categoryId ->
            this[SongCategoriesTable.userId] = userId
            this[SongCategoriesTable.songId] = songId
            this[SongCategoriesTable.categoryId] = categoryId
        }
    }

    suspend fun listPresets(userId: UUID, songId: UUID): List<SongPresetDto> {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            SongPresetsTable.innerJoin(SongsTable).select(SongPresetsTable.columns)
                .where {
                    (SongPresetsTable.songId eq songId) and (SongPresetsTable.userId eq userId) and
                        (SongsTable.userId eq userId)
                }
                .orderBy(SongPresetsTable.createdAt to SortOrder.ASC)
                .map { rowToPresetDto(it) }
        }
    }

    private fun lockPresetSong(userId: UUID, songId: UUID) {
        SongsTable.select(SongsTable.id)
            .where { (SongsTable.id eq songId) and (SongsTable.userId eq userId) }
            .forUpdate(ForUpdateOption.ForUpdate).singleOrNull() ?: throw NotFoundException("곡을 찾을 수 없습니다.")
    }

    private fun presetKey(userId: UUID, songId: UUID, id: UUID) =
        (SongPresetsTable.userId eq userId) and (SongPresetsTable.songId eq songId) and (SongPresetsTable.id eq id)

    suspend fun upsertPreset(userId: UUID, songId: UUID, input: UpsertPresetInput): SongPresetDto {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            // 같은 이름의 첫 INSERT도 직렬화한다.
            lockPresetSong(userId, songId)
            val existing = SongPresetsTable.selectAll()
                .where { (SongPresetsTable.songId eq songId) and (SongPresetsTable.name eq input.name) }
                .forUpdate(ForUpdateOption.ForUpdate).singleOrNull()

            if (existing != null) {
                if (existing[SongPresetsTable.userId] != userId) throw NotFoundException("프리셋을 찾을 수 없습니다.")
                val key = presetKey(userId, songId, existing[SongPresetsTable.id])
                val finalA = if (input.merge) {
                    val exA = existing[SongPresetsTable.a]
                    if (input.a < exA) input.a else exA
                } else input.a

                val finalB = if (input.merge) {
                    val exB = existing[SongPresetsTable.b]
                    if (input.b > exB) input.b else exB
                } else input.b

                val finalCompleted = if (input.merge) {
                    input.completed || existing[SongPresetsTable.completed]
                } else input.completed

                SongPresetsTable.update({ key }) {
                    it[a] = finalA
                    it[b] = finalB
                    it[rate] = input.rate
                    it[completed] = finalCompleted
                    if (input.waitSec != null) it[waitSec] = input.waitSec
                    it[updatedAt] = java.time.OffsetDateTime.now(ZoneOffset.UTC)
                }

                val updatedRow = SongPresetsTable.selectAll()
                    .where { key }
                    .single()
                rowToPresetDto(updatedRow)
            } else {
                val newId = UUID.randomUUID()
                SongPresetsTable.insert {
                    it[id] = newId
                    it[SongPresetsTable.songId] = songId
                    it[SongPresetsTable.userId] = userId
                    it[name] = input.name
                    it[a] = input.a
                    it[b] = input.b
                    it[rate] = input.rate
                    it[completed] = input.completed
                    it[waitSec] = input.waitSec ?: 0
                }

                val insertedRow = SongPresetsTable.selectAll()
                    .where { presetKey(userId, songId, newId) }
                    .single()
                rowToPresetDto(insertedRow)
            }
        }
    }

    suspend fun deletePreset(userId: UUID, songId: UUID, presetId: UUID): Boolean {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            lockPresetSong(userId, songId)
            SongPresetsTable.deleteWhere { presetKey(userId, songId, presetId) } > 0
        }
    }

    private fun rowToPresetDto(row: ResultRow): SongPresetDto =
        SongPresetDto(
            id = row[SongPresetsTable.id].toString(),
            songId = row[SongPresetsTable.songId].toString(),
            name = row[SongPresetsTable.name],
            a = row[SongPresetsTable.a].toDouble(),
            b = row[SongPresetsTable.b].toDouble(),
            rate = row[SongPresetsTable.rate].toDouble(),
            completed = row[SongPresetsTable.completed],
            waitSec = row[SongPresetsTable.waitSec],
            createdAt = DateTimeFormatter.ISO_INSTANT.format(row[SongPresetsTable.createdAt].toInstant()),
            updatedAt = DateTimeFormatter.ISO_INSTANT.format(row[SongPresetsTable.updatedAt].toInstant())
        )

    internal fun rowToDto(row: ResultRow, totalSeconds: Long, categoryIds: List<String>): SongDto {
        val statusCode = row[SongsTable.status]
        val statusLabel = STATUS_LABELS[statusCode] ?: statusCode
        val pos = row[SongsTable.pos]
        val a = row[SongsTable.a]
        val b = row[SongsTable.b]
        val rate = row[SongsTable.rate]
        val videoId = row[SongsTable.videoId]

        return SongDto(
            id = row[SongsTable.id].toString(),
            title = row[SongsTable.title],
            artist = row[SongsTable.artist],
            channel = row.getOrNull(VideoTitlesTable.author).orEmpty(),
            status = statusLabel,
            statusCode = statusCode,
            videoId = videoId,
            pos = pos?.toDouble(),
            a = a?.toDouble(),
            b = b?.toDouble(),
            rate = rate.toDouble(),
            lastDate = row[SongsTable.lastDate]?.toString(),
            memo = row[SongsTable.memo],
            categoryIds = categoryIds,
            totalSeconds = totalSeconds,
            resumeUrl = resumeUrl(publicAppUrl, videoId, row[SongsTable.id], pos, a, b, rate),
            durationSec = row[SongsTable.durationSec],
            createdAt = formatTimestamp(row[SongsTable.createdAt]),
            mediaType = SongsTable.MEDIA_YOUTUBE
        )
    }

    companion object {
        const val UNTITLED = "(제목 없음)"

        /** 순서 저장 한 번에 보낼 수 있는 곡 수(티어 곡 한도보다 넉넉하게 — 다운그레이드·가져오기·owner 대비) */
        const val MAX_ORDER_IDS = 5000

        /** 이름 일괄 변경 한 번에 보낼 수 있는 곡 수 */
        const val MAX_BATCH_TITLES = 500

        /**
         * 곡 목록 순서(SL-2 E1): `sort_order` 작은 값 → 만든 시각 최근 → id(동시 삽입 동점 대비).
         * `GET /songs`·순서 저장 응답·공개본 항목 순서가 모두 이것. 행에 `sort_order`·`created_at`·`id`가 있어야 한다
         */
        val LIST_ORDER: Comparator<ResultRow> =
            compareBy<ResultRow> { it[SongsTable.sortOrder] }
                .thenByDescending { it[SongsTable.createdAt] }
                .thenBy { it[SongsTable.id].toString() }

        /**
         * 부분집합 자리 유지(명세 §5.2-4): [current]에서 [ids]가 차지한 자리(오름차순)에 [ids] 순서대로 넣는다.
         * [ids]는 중복 없이 [current] 안에 있어야 한다(부르는 쪽이 검사). 프런트 `songOrder.mts`의 `applySubsetOrder`와 같은 규칙
         */
        fun applySubsetOrder(current: List<UUID>, ids: List<UUID>): List<UUID> {
            val moving = ids.toHashSet()
            val slots = current.indices.filter { current[it] in moving }
            val result = current.toMutableList()
            slots.forEachIndexed { i, slot -> result[slot] = ids[i] }
            return result
        }
        val VIDEO_ID_REGEX = Regex("^[A-Za-z0-9_-]{11}$")

        /** LB-1 `POST /songs/batch` 한 번에 보낼 수 있는 영상 수(= `videos.list` 한 번) */
        const val MAX_BATCH_VIDEO_IDS = 50
        val STATUS_LABELS: Map<String, String> = mapOf(
            "practicing" to "연습 중",
            "paused" to "보류",
            "done" to "완료"
        )

        fun normalizeStatus(raw: String): String? {
            return when (raw.trim()) {
                "practicing", "연습 중", "연습중" -> "practicing"
                "paused", "보류" -> "paused"
                "done", "완료" -> "done"
                else -> null
            }
        }

        /** 유튜브 곡은 `?v=<videoId>`. videoId가 없으면(레거시) `?song=<songId>`. 뒤의 t·a·b·r은 같다 */
        fun resumeUrl(
            publicAppUrl: String,
            videoId: String?,
            songId: UUID,
            pos: BigDecimal?,
            a: BigDecimal?,
            b: BigDecimal?,
            rate: BigDecimal
        ): String {
            val base = if (publicAppUrl.endsWith("/")) publicAppUrl else "$publicAppUrl/"
            val tVal = pos ?: a
            val tParam = if (tVal != null && tVal.compareTo(BigDecimal.ZERO) != 0) {
                "t=${tVal.setScale(0, RoundingMode.FLOOR).toPlainString()}"
            } else null

            fun formatPlain(v: BigDecimal): String =
                if (v.compareTo(BigDecimal.ZERO) == 0) "0" else v.stripTrailingZeros().toPlainString()

            val aParam = a?.let { "a=${formatPlain(it)}" }
            val bParam = b?.let { "b=${formatPlain(it)}" }
            val rParam = if (rate.compareTo(BigDecimal.ONE) != 0) "r=${formatPlain(rate)}" else null

            val head = if (videoId != null) "v=$videoId" else "song=$songId"
            val params = listOfNotNull(head, tParam, aParam, bParam, rParam)
            return "${base}practice.html?${params.joinToString("&")}"
        }

        fun parseLocalItem(
            element: JsonElement,
            today: LocalDate = LocalDate.now(ZoneOffset.UTC)
        ): LocalSongItem? {
            val obj = element as? JsonObject ?: return null
            val videoIdElem = obj["videoId"] as? JsonPrimitive ?: return null
            if (!videoIdElem.isString) return null
            val videoId = videoIdElem.content
            if (!VIDEO_ID_REGEX.matches(videoId)) return null

            fun parseDecimal(key: String, min: Double, max: Double, scale: Int): BigDecimal? {
                val prim = obj[key] as? JsonPrimitive ?: return null
                if (prim.isString) return null
                val d = prim.doubleOrNull ?: return null
                if (d < min || d > max) return null
                return BigDecimal.valueOf(d).setScale(scale, RoundingMode.HALF_UP)
            }

            val pos = parseDecimal("pos", 0.0, 86400.0, 1)
            var a = parseDecimal("a", 0.0, 86400.0, 1)
            var b = parseDecimal("b", 0.0, 86400.0, 1)
            if (a != null && b != null && a >= b) {
                a = null
                b = null
            }

            val rate = parseDecimal("rate", 0.25, 2.0, 2) ?: BigDecimal("1.00")

            val date = (obj["date"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { dateStr ->
                if (DATE_REGEX.matches(dateStr)) {
                    runCatching {
                        val d = LocalDate.parse(dateStr)
                        if (d >= MIN_DATE && d <= today.plusDays(1)) d else null
                    }.getOrNull()
                } else null
            }

            return LocalSongItem(
                videoId = videoId,
                pos = pos,
                a = a,
                b = b,
                rate = rate,
                date = date
            )
        }
    }
}

internal fun songsWithChannel() = SongsTable.leftJoin(VideoTitlesTable,
    { SongsTable.videoId }, { VideoTitlesTable.videoId })

// CSV·외부 동기화에서 바뀐 필드만 다시 판정한다. 같은 값의 사용자 확인은 보존한다.
internal fun UpdateBuilder<*>.externalSongValues(old: ResultRow?, videoId: String?, title: String, artist: String) {
    val titleChanged = old?.get(SongsTable.title) != title
    val artistChanged = old?.get(SongsTable.artist) != artist
    if (!titleChanged && !artistChanged) return
    val video = videoId?.let { id ->
        VideoTitlesTable.selectAll().where { VideoTitlesTable.videoId eq id }.singleOrNull()
    }
    val available = video?.takeIf { it[VideoTitlesTable.isAvailable] }
    if (titleChanged) {
        this[SongsTable.title] = title
        this[SongsTable.titleSource] = when {
            video == null -> null
            available?.get(VideoTitlesTable.title) == title -> "youtube"
            else -> "user"
        }
    }
    if (artistChanged) {
        val channel = available?.get(VideoTitlesTable.author)?.trim().orEmpty()
        this[SongsTable.artist] = if (channel.isNotEmpty() && channel == artist.trim()) "" else artist
        this[SongsTable.artistConfirmed] = video != null
    }
}
