package ulevelp.service

import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.SqlExpressionBuilder.plus
import org.jetbrains.exposed.sql.vendors.ForUpdateOption
import org.slf4j.LoggerFactory
import ulevelp.api.ApiException
import ulevelp.api.InvalidInputException
import ulevelp.api.NotFoundException
import ulevelp.db.*
import ulevelp.storage.StorageClient
import ulevelp.storage.StorageException
import java.util.UUID

@Serializable
data class ScoreDto(
    val id: String,
    val title: String,
    val mime: String,
    val sizeBytes: Long,
    val pageCount: Int?,
    val status: String,
    val layout: JsonElement?,
    val tempo: JsonElement,
    val noteFileId: String?,
    val rev: Int,
    val createdAt: String,
    val updatedAt: String
)

@Serializable
data class ScoreEnvelope(val score: ScoreDto)

@Serializable
data class RelocatedDto(val anchorsMoved: Int, val anchorsDropped: Int, val tempoMoved: Int, val tempoDropped: Int,
                        val sectionsMoved: Int, val sectionsDropped: Int)

@Serializable
data class ScoreLayoutResponse(val score: ScoreDto, val relocated: RelocatedDto)

@Serializable
data class ScoreUrlResponse(val url: String, val expiresIn: Int, val mime: String, val sizeBytes: Long)

@Serializable
data class ScoreLinkDto(val scoreId: String, val anchors: JsonElement, val sections: JsonElement, val rev: Int, val updatedAt: String)

@Serializable
data class ScoreLinkEnvelope(val link: ScoreLinkDto)

@Serializable
data class SongScoreResponse(val link: ScoreLinkDto?, val score: ScoreDto? = null)

@Serializable
data class ScoreCopyToNotesResponse(val docId: String, val fileId: String)

/** from-note-file 결과: 새로 만들었으면 created = true(201), 이미 있던 악보면 false(200) */
class ScoreCreateResult(val score: ScoreDto, val created: Boolean)

/**
 * SC-2 악보(명세 `개발산출물/명세/SC-2_구현명세.md` §4·§5). 업로드는 NT-1과 같은 3단계(backend-kotlin §6):
 * 트랜잭션 A 사전 검사 → 트랜잭션 밖 업로드 → 트랜잭션 B(프로필 `FOR UPDATE` 잠금 재검사 + INSERT), 실패하면 보상 정리.
 * 수정은 항상 `scores` 행 → `score_links` 행(곡 id 오름차순) 순서로 잠근다.
 */
class ScoreService(
    private val db: Database?,
    private val storageClient: StorageClient?,
    private val noteDocService: NoteDocService,
    private val noteFileService: NoteFileService
) {
    private val log = LoggerFactory.getLogger(ScoreService::class.java)

    val isStorageConfigured: Boolean get() = storageClient != null

    private fun requireDb(): Database =
        db ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "DB_UNAVAILABLE", "데이터베이스가 연결되어 있지 않습니다.")

    private fun requireStorage(): StorageClient =
        storageClient ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "STORAGE_UNAVAILABLE", "파일 저장소가 설정되어 있지 않습니다.")

    private fun scoreNotFound() = ApiException(HttpStatusCode.NotFound, "SCORE_NOT_FOUND", "악보를 찾을 수 없습니다.")
    private fun songNotFound() = ApiException(HttpStatusCode.NotFound, "SONG_NOT_FOUND", "곡을 찾을 수 없습니다.")
    private fun linkNotFound() = ApiException(HttpStatusCode.NotFound, "SCORE_LINK_NOT_FOUND", "이 곡에 연결된 악보가 없습니다.")

    private fun revConflict(code: String, current: Int) = ApiException(
        HttpStatusCode.Conflict, code,
        "다른 기기에서 먼저 저장했습니다. 새로 불러온 뒤 다시 저장해 주세요.",
        detail = buildJsonObject { put("rev", current) }
    )

    // ---------------------------------------------------------------- 변환

    private fun toDto(row: ResultRow) = ScoreDto(
        id = row[ScoresTable.id].toString(),
        title = row[ScoresTable.title],
        mime = row[ScoresTable.mime],
        sizeBytes = row[ScoresTable.sizeBytes],
        pageCount = row[ScoresTable.pageCount],
        status = row[ScoresTable.status],
        layout = row[ScoresTable.layout],
        tempo = row[ScoresTable.tempo],
        noteFileId = row[ScoresTable.noteFileId]?.toString(),
        rev = row[ScoresTable.rev],
        createdAt = iso(row[ScoresTable.createdAt]),
        updatedAt = iso(row[ScoresTable.updatedAt])
    )

    private fun toLinkDto(row: ResultRow) = ScoreLinkDto(
        scoreId = row[ScoreLinksTable.scoreId].toString(),
        anchors = row[ScoreLinksTable.anchors],
        sections = row[ScoreLinksTable.sections],
        rev = row[ScoreLinksTable.rev],
        updatedAt = iso(row[ScoreLinksTable.updatedAt])
    )

    private fun Transaction.ownedScoreRow(userId: UUID, scoreId: UUID, lock: ForUpdateOption? = null): ResultRow {
        val query = ScoresTable.selectAll().where { (ScoresTable.id eq scoreId) and (ScoresTable.userId eq userId) }
        if (lock != null) query.forUpdate(lock)
        return query.singleOrNull() ?: throw scoreNotFound()
    }

    private fun Transaction.requireOwnedSong(userId: UUID, songId: UUID, lock: ForUpdateOption) {
        val query = SongsTable.select(SongsTable.id).where { (SongsTable.id eq songId) and (SongsTable.userId eq userId) }
        query.forUpdate(lock)
        if (query.limit(1).none()) throw songNotFound()
    }

    private fun layoutInfoOf(row: ResultRow): ScoreLayout.Info? =
        row[ScoresTable.layout]?.let { ScoreLayout.validateLayout(it) }

    // ---------------------------------------------------------------- 업로드 (A1·A2)

    /** A1: 파일 올리기. [noteFileId]는 Drive에 둔 NOTES 파일을 브라우저가 받아 올릴 때 */
    suspend fun upload(userId: UUID, title: String?, fileName: String, type: NoteFileType, bytes: ByteArray, noteFileId: UUID?): ScoreDto {
        val scoreTitle = (title?.takeIf { it.isNotBlank() } ?: fileName.substringBeforeLast('.', fileName)).take(MAX_TITLE)
        val database = requireDb()
        if (noteFileId != null) {
            DatabaseFactory.dbQuery(database) {
                val note = ownedNoteFile(userId, noteFileId)
                if (note[NoteFilesTable.storage] != NoteFileService.STORAGE_DRIVE) {
                    throw InvalidInputException("noteFileId는 Drive에 둔 파일이어야 합니다. 서버에 둔 NOTES 파일은 from-note-file을 쓰세요.", "SCORE_SOURCE_NOT_DRIVE")
                }
            }
        }
        val result = store(userId, scoreTitle, type, bytes.size.toLong(), noteFileId, copyMode = false) { bytes }
        return result.score
    }

    /** A2: 서버에 둔 NOTES 파일을 새 키로 복사해 악보로 만든다. 이미 있으면 그 악보(멱등) */
    suspend fun fromNoteFile(userId: UUID, noteFileId: UUID): ScoreCreateResult {
        val database = requireDb()
        requireStorage()
        class Source(val title: String, val type: NoteFileType, val size: Long)
        val (existing, source) = DatabaseFactory.dbQuery(database) {
            val note = ownedNoteFile(userId, noteFileId)
            if (note[NoteFilesTable.storage] != NoteFileService.STORAGE_SUPABASE) {
                throw ApiException(HttpStatusCode.UnprocessableEntity, "SCORE_SOURCE_DRIVE", "Drive에 둔 파일은 브라우저가 받아 올려 주세요.")
            }
            val type = NoteFileType.byMime(note[NoteFilesTable.mime])
            if (type == null || type !in SCORE_TYPES) {
                throw InvalidInputException("PDF·이미지 파일만 악보로 만들 수 있습니다.", "SCORE_SOURCE_UNSUPPORTED")
            }
            val found = findByNoteFile(userId, noteFileId)?.let { toDto(it) }
            found to Source(
                note[NoteFilesTable.fileName].substringBeforeLast('.', note[NoteFilesTable.fileName]).take(MAX_TITLE),
                type, note[NoteFilesTable.sizeBytes]
            )
        }
        if (existing != null) return ScoreCreateResult(existing, created = false)
        return store(userId, source.title, source.type, source.size, noteFileId, copyMode = true) {
            noteFileService.download(userId, noteFileId).bytes
        }
    }

    private fun Transaction.ownedNoteFile(userId: UUID, fileId: UUID): ResultRow =
        NoteFilesTable.selectAll().where { (NoteFilesTable.id eq fileId) and (NoteFilesTable.userId eq userId) }
            .singleOrNull() ?: throw NotFoundException("파일을 찾을 수 없습니다.")

    private fun Transaction.findByNoteFile(userId: UUID, noteFileId: UUID): ResultRow? =
        ScoresTable.selectAll().where { (ScoresTable.userId eq userId) and (ScoresTable.noteFileId eq noteFileId) }.singleOrNull()

    private fun alreadyExists(existing: ScoreDto) = ApiException(
        HttpStatusCode.Conflict, "SCORE_ALREADY_EXISTS", "이 NOTES 파일로 만든 악보가 이미 있습니다.",
        detail = buildJsonObject { put("scoreId", existing.id) }
    )

    private sealed interface Stored {
        class New(val dto: ScoreDto) : Stored
        class Existing(val dto: ScoreDto) : Stored
    }

    private suspend fun store(
        userId: UUID, title: String, type: NoteFileType, size: Long, noteFileId: UUID?, copyMode: Boolean,
        loadBytes: suspend () -> ByteArray
    ): ScoreCreateResult {
        val database = requireDb()
        val client = requireStorage()
        if (size <= 0L || size > NoteFileValidator.MAX_FILE_BYTES) {
            throw ApiException(HttpStatusCode.PayloadTooLarge, "SCORE_FILE_TOO_LARGE", "악보 파일은 20MB 이하만 올릴 수 있습니다.")
        }

        // 1. 트랜잭션 A: 같은 원본의 동시 등록과 직렬화해 중복·한도를 사전 확인한다.
        val early = DatabaseFactory.dbQuery(database) {
            val ctx = tierContext(userId, lock = noteFileId != null)
            requireScores(ctx)
            val existing = noteFileId?.let { findByNoteFile(userId, it) }
            if (existing != null) return@dbQuery toDto(existing)
            requireFileBytes(ctx, size)
            null
        }
        if (early != null) {
            if (copyMode) return ScoreCreateResult(early, created = false)
            throw alreadyExists(early)
        }

        val bytes = loadBytes()
        if (bytes.size.toLong() != size) {
            throw ApiException(HttpStatusCode.BadGateway, "STORAGE_ERROR", "파일을 읽지 못했습니다.")
        }

        // 2. 트랜잭션 밖: 스토리지 업로드(응답을 받기 전에 실패·취소돼도 객체는 이미 저장됐을 수 있다)
        val scoreId = UUID.randomUUID()
        val key = "scores/$userId/$scoreId.${type.ext}"
        try {
            client.upload(key, bytes, NoteFileService.CONTENT_TYPE)
        } catch (t: Throwable) {
            cleanupUploaded(client, database, key)
            if (t is StorageException) {
                throw ApiException(HttpStatusCode.BadGateway, "STORAGE_ERROR", "파일을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.")
            }
            throw t
        }

        // 3. 트랜잭션 B: 프로필 잠금 뒤 재검사 + INSERT
        val stored = try {
            DatabaseFactory.dbQuery(database) {
                val ctx = tierContext(userId, lock = true)
                requireScores(ctx)
                if (noteFileId != null) {
                    ownedNoteFile(userId, noteFileId)
                    val existing = findByNoteFile(userId, noteFileId)
                    if (existing != null) return@dbQuery Stored.Existing(toDto(existing))
                }
                requireFileBytes(ctx, size)
                ScoresTable.insert {
                    it[ScoresTable.id] = scoreId
                    it[ScoresTable.userId] = userId
                    it[ScoresTable.title] = title
                    it[ScoresTable.storageKey] = key
                    it[ScoresTable.mime] = type.mime
                    it[ScoresTable.sizeBytes] = size
                    it[ScoresTable.tempo] = DEFAULT_TEMPO
                    it[ScoresTable.noteFileId] = noteFileId
                }
                Stored.New(toDto(ScoresTable.selectAll().where { ScoresTable.id eq scoreId }.single()))
            }
        } catch (t: Throwable) {
            cleanupUploaded(client, database, key)
            throw t
        }

        return when (stored) {
            is Stored.New -> ScoreCreateResult(stored.dto, created = true)
            is Stored.Existing -> {
                // 같은 NOTES 파일로 동시에 두 번 → 진 쪽은 올린 객체를 정리하고 이긴 악보를 돌려준다
                cleanupUploaded(client, database, key)
                if (copyMode) ScoreCreateResult(stored.dto, created = false) else throw alreadyExists(stored.dto)
            }
        }
    }

    /**
     * 보상 정리(backend-kotlin §3, TB-1과 같은 3갈래). 커밋 여부 확인 자체가 실패하면
     * 커밋됐을 수도 있으므로 지우지도 휴지통에 넣지도 않는다
     */
    private suspend fun cleanupUploaded(client: StorageClient, database: Database, key: String) {
        withContext(NonCancellable) {
            val committed = try {
                DatabaseFactory.dbQuery(database) {
                    ScoresTable.select(ScoresTable.id).where { ScoresTable.storageKey eq key }.limit(1).any()
                }
            } catch (e: Throwable) {
                log.warn("악보 보상 정리: 커밋 여부를 확인하지 못해 파일($key)을 보존합니다.", e)
                return@withContext
            }
            if (committed) {
                log.info("트랜잭션이 이미 커밋되었으므로 악보($key)를 보존합니다.")
                return@withContext
            }
            try {
                client.delete(key)
            } catch (delEx: Throwable) {
                log.warn("악보 업로드 실패 후 파일($key) 삭제 실패, storage_trash에 등록합니다.", delEx)
                try {
                    DatabaseFactory.dbQuery(database) { StorageTrashTable.insert { it[storageKey] = key } }
                } catch (trashEx: Throwable) {
                    log.warn("storage_trash 등록 실패: key=$key", trashEx)
                }
            }
        }
    }

    // ---------------------------------------------------------------- 조회·이름 (A3~A5)

    suspend fun get(userId: UUID, scoreId: UUID): ScoreDto =
        DatabaseFactory.dbQuery(requireDb()) { toDto(ownedScoreRow(userId, scoreId)) }

    suspend fun url(userId: UUID, scoreId: UUID): ScoreUrlResponse {
        val row = DatabaseFactory.dbQuery(requireDb()) { ownedScoreRow(userId, scoreId) }
        val client = requireStorage()
        val url = try {
            client.createSignedUrl(row[ScoresTable.storageKey], NoteFileService.SIGNED_URL_TTL_SEC)
        } catch (e: CancellationException) {
            throw e
        } catch (e: StorageException) {
            throw ApiException(HttpStatusCode.BadGateway, "STORAGE_ERROR", "악보 주소를 만들지 못했습니다.")
        }
        return ScoreUrlResponse(url, NoteFileService.SIGNED_URL_TTL_SEC, row[ScoresTable.mime], row[ScoresTable.sizeBytes])
    }

    suspend fun rename(userId: UUID, scoreId: UUID, title: String): ScoreDto =
        DatabaseFactory.dbQuery(requireDb()) {
            ownedScoreRow(userId, scoreId, ForUpdateOption.ForUpdate)
            ScoresTable.update({ (ScoresTable.id eq scoreId) and (ScoresTable.userId eq userId) }) { it[ScoresTable.title] = title }
            toDto(ScoresTable.selectAll().where { ScoresTable.id eq scoreId }.single())
        }

    // ---------------------------------------------------------------- layout·tempo (A6·A7)

    suspend fun putLayout(userId: UUID, scoreId: UUID, rev: Int, layout: JsonElement, moved: Map<String, String>, status: String?): ScoreLayoutResponse {
        val info = ScoreLayout.validateLayout(layout)
        ScoreLayout.checkMoved(moved, info)
        if (status != null && status != ScoresTable.STATUS_CUTTING && status != ScoresTable.STATUS_READY) {
            throw ScoreLayout.layoutInvalid("status는 cutting 또는 ready여야 합니다.")
        }
        return DatabaseFactory.dbQuery(requireDb()) {
            val row = ownedScoreRow(userId, scoreId, ForUpdateOption.ForUpdate)
            if (row[ScoresTable.rev] != rev) throw revConflict("SCORE_REV_CONFLICT", row[ScoresTable.rev])

            var anchorsMoved = 0
            var anchorsDropped = 0
            var sectionsMoved = 0
            var sectionsDropped = 0
            val links = ScoreLinksTable.selectAll().where { (ScoreLinksTable.scoreId eq scoreId) and (ScoreLinksTable.userId eq userId) }
                .orderBy(ScoreLinksTable.songId to SortOrder.ASC)
                .forUpdate(ForUpdateOption.ForUpdate)
                .toList()
            for (link in links) {
                val r = ScoreLayout.relocateAnchors(link[ScoreLinksTable.anchors], moved, info)
                anchorsMoved += r.moved
                anchorsDropped += r.dropped
                val next = ScoreLayout.anchorsToJson(r.value)
                val sections = ScoreLayout.relocateSections(link[ScoreLinksTable.sections], moved, info)
                sectionsMoved += sections.moved
                sectionsDropped += sections.dropped
                if (next != link[ScoreLinksTable.anchors] || sections.value != link[ScoreLinksTable.sections]) {
                    ScoreLinksTable.update({ ScoreLinksTable.songId eq link[ScoreLinksTable.songId] }) {
                        it[ScoreLinksTable.sections] = sections.value
                        it[ScoreLinksTable.anchors] = next
                        it[ScoreLinksTable.rev] = ScoreLinksTable.rev + 1
                    }
                }
            }
            val tempoObj = row[ScoresTable.tempo] as? JsonObject ?: JsonObject(emptyMap())
            val t = ScoreLayout.relocateTempo(tempoObj, moved, info)

            val updated = ScoresTable.update({
                (ScoresTable.id eq scoreId) and (ScoresTable.userId eq userId) and (ScoresTable.rev eq rev)
            }) {
                it[ScoresTable.layout] = layout
                it[ScoresTable.tempo] = t.value
                it[ScoresTable.pageCount] = info.pageCount
                if (status != null) it[ScoresTable.status] = status
                it[ScoresTable.rev] = ScoresTable.rev + 1
            }
            if (updated == 0) throw revConflict("SCORE_REV_CONFLICT", row[ScoresTable.rev])
            ScoreLayoutResponse(
                toDto(ScoresTable.selectAll().where { ScoresTable.id eq scoreId }.single()),
                RelocatedDto(anchorsMoved, anchorsDropped, t.moved, t.dropped, sectionsMoved, sectionsDropped)
            )
        }
    }

    suspend fun putTempo(userId: UUID, scoreId: UUID, rev: Int, tempo: JsonElement): ScoreDto =
        DatabaseFactory.dbQuery(requireDb()) {
            val row = ownedScoreRow(userId, scoreId, ForUpdateOption.ForUpdate)
            if (row[ScoresTable.rev] != rev) throw revConflict("SCORE_REV_CONFLICT", row[ScoresTable.rev])
            val checked = ScoreLayout.validateTempo(tempo, layoutInfoOf(row)?.measureIds)
            val updated = ScoresTable.update({
                (ScoresTable.id eq scoreId) and (ScoresTable.userId eq userId) and (ScoresTable.rev eq rev)
            }) {
                it[ScoresTable.tempo] = checked
                it[ScoresTable.rev] = ScoresTable.rev + 1
            }
            if (updated == 0) throw revConflict("SCORE_REV_CONFLICT", row[ScoresTable.rev])
            toDto(ScoresTable.selectAll().where { ScoresTable.id eq scoreId }.single())
        }

    // ---------------------------------------------------------------- 곡 연결 (A9~A12)

    private fun Transaction.lockSongScore(userId: UUID, songId: UUID, lock: ForUpdateOption): Pair<ResultRow, ResultRow>? {
        requireOwnedSong(userId, songId, lock)
        val key = (ScoreLinksTable.songId eq songId) and (ScoreLinksTable.userId eq userId)
        // 연결에서 ID만 먼저 읽고, 악보 공유 잠금 뒤 연결을 다시 확인한다.
        val id = ScoreLinksTable.select(ScoreLinksTable.scoreId).where { key }
            .singleOrNull()?.get(ScoreLinksTable.scoreId) ?: return null
        val score = ownedScoreRow(userId, id, ForUpdateOption.PostgreSQL.ForShare)
        val link = ScoreLinksTable.selectAll().where { key and (ScoreLinksTable.scoreId eq id) }
            .forUpdate(lock).singleOrNull() ?: return null
        return score to link
    }

    suspend fun songScore(userId: UUID, songId: UUID): SongScoreResponse =
        DatabaseFactory.dbQuery(requireDb()) {
            val (score, link) = lockSongScore(userId, songId, ForUpdateOption.PostgreSQL.ForShare)
                ?: return@dbQuery SongScoreResponse(link = null)
            SongScoreResponse(toLinkDto(link), toDto(score))
        }

    suspend fun linkSong(userId: UUID, songId: UUID, scoreId: UUID): SongScoreResponse =
        DatabaseFactory.dbQuery(requireDb()) {
            // 잠금 순서: 곡 → 악보 → 링크. 같은 곡의 동시 연결은 곡 행 잠금으로 줄을 세운다
            requireOwnedSong(userId, songId, ForUpdateOption.ForUpdate)
            val score = ownedScoreRow(userId, scoreId, ForUpdateOption.PostgreSQL.ForShare)
            val existing = ScoreLinksTable.selectAll().where { (ScoreLinksTable.songId eq songId) and (ScoreLinksTable.userId eq userId) }
                .forUpdate(ForUpdateOption.ForUpdate).singleOrNull()
            when {
                existing == null -> {
                    val lastRev = ScoreLinkRevisionsTable.select(ScoreLinkRevisionsTable.lastRev)
                        .where { ScoreLinkRevisionsTable.songId eq songId }.singleOrNull()?.get(ScoreLinkRevisionsTable.lastRev)
                    ScoreLinksTable.insert {
                        it[ScoreLinksTable.songId] = songId
                        it[ScoreLinksTable.userId] = userId
                        it[ScoreLinksTable.scoreId] = scoreId
                        it[ScoreLinksTable.anchors] = JsonArray(emptyList())
                        it[ScoreLinksTable.sections] = JsonArray(emptyList())
                        it[ScoreLinksTable.rev] = (lastRev ?: 0) + 1
                    }
                    if (lastRev != null) ScoreLinkRevisionsTable.deleteWhere { ScoreLinkRevisionsTable.songId eq songId }
                }
                existing[ScoreLinksTable.scoreId] != scoreId ->
                    ScoreLinksTable.update({ ScoreLinksTable.songId eq songId }) {
                        it[ScoreLinksTable.scoreId] = scoreId
                        it[ScoreLinksTable.anchors] = JsonArray(emptyList())
                        it[ScoreLinksTable.sections] = JsonArray(emptyList())
                        it[ScoreLinksTable.rev] = ScoreLinksTable.rev + 1
                    }
                else -> Unit
            }
            val link = ScoreLinksTable.selectAll().where { ScoreLinksTable.songId eq songId }.single()
            SongScoreResponse(toLinkDto(link), toDto(score))
        }

    suspend fun unlinkSong(userId: UUID, songId: UUID) {
        DatabaseFactory.dbQuery(requireDb()) {
            requireOwnedSong(userId, songId, ForUpdateOption.ForUpdate)
            val link = ScoreLinksTable.select(ScoreLinksTable.rev)
                .where { (ScoreLinksTable.songId eq songId) and (ScoreLinksTable.userId eq userId) }
                .forUpdate(ForUpdateOption.ForUpdate).singleOrNull() ?: return@dbQuery
            ScoreLinkRevisionsTable.insert {
                it[ScoreLinkRevisionsTable.songId] = songId
                it[lastRev] = link[ScoreLinksTable.rev]
            }
            ScoreLinksTable.deleteWhere { (ScoreLinksTable.songId eq songId) and (ScoreLinksTable.userId eq userId) }
        }
    }

    suspend fun putSections(
        userId: UUID, songId: UUID, scoreId: UUID, scoreRev: Int, rev: Int, sections: List<ScoreLayout.Section>
    ): ScoreLinkDto = updateLink(userId, songId, rev, scoreId) { score, update ->
        if (score[ScoresTable.rev] != scoreRev) throw revConflict("SCORE_REV_CONFLICT", score[ScoresTable.rev])
        if (sections.isNotEmpty()) {
            val info = layoutInfoOf(score)
            if (score[ScoresTable.status] != ScoresTable.STATUS_READY || info == null) {
                throw ApiException(HttpStatusCode.Conflict, "SCORE_NOT_READY", "마디 자르기를 완료한 뒤 구간을 저장해 주세요.")
            }
            ScoreLayout.checkSections(sections, info)
        }
        update[ScoreLinksTable.sections] = Json.encodeToJsonElement(sections)
    }

    suspend fun putAnchors(userId: UUID, songId: UUID, rev: Int, anchors: JsonElement): ScoreLinkDto =
        updateLink(userId, songId, rev, null) { score, update ->
            val info = layoutInfoOf(score) ?: ScoreLayout.Info(0, emptySet(), emptyList())
            update[ScoreLinksTable.anchors] = ScoreLayout.anchorsToJson(ScoreLayout.parseAnchors(anchors, info))
        }

    private suspend fun updateLink(
        userId: UUID, songId: UUID, rev: Int, expectedScoreId: UUID?,
        change: (ResultRow, org.jetbrains.exposed.sql.statements.UpdateStatement) -> Unit
    ): ScoreLinkDto = DatabaseFactory.dbQuery(requireDb()) {
        val (score, link) = lockSongScore(userId, songId, ForUpdateOption.ForUpdate) ?: throw linkNotFound()
        val id = link[ScoreLinksTable.scoreId]
        if (link[ScoreLinksTable.rev] != rev || (expectedScoreId != null && id != expectedScoreId)) {
            throw revConflict("SCORE_LINK_REV_CONFLICT", link[ScoreLinksTable.rev])
        }
        val key = (ScoreLinksTable.songId eq songId) and (ScoreLinksTable.userId eq userId) and (ScoreLinksTable.scoreId eq id)
        val updated = ScoreLinksTable.update({ key and (ScoreLinksTable.rev eq rev) }) {
            change(score, it)
            it[ScoreLinksTable.rev] = ScoreLinksTable.rev + 1
        }
        check(updated == 1)
        toLinkDto(ScoreLinksTable.selectAll().where { key }.single())
    }

    // ---------------------------------------------------------------- NOTES에 넣기 (A8)

    suspend fun copyToNotes(userId: UUID, scoreId: UUID, folderId: UUID?, title: String?): ScoreCopyToNotesResponse {
        val database = requireDb()
        val client = requireStorage()
        val row = DatabaseFactory.dbQuery(database) {
            val ctx = tierContext(userId)
            val score = ownedScoreRow(userId, scoreId)
            requireNoteFiles(ctx)
            score
        }
        val type = NoteFileType.byMime(row[ScoresTable.mime]) ?: throw StorageException("Stored score has an unknown mime")
        val size = row[ScoresTable.sizeBytes]
        val bytes = try {
            if (size !in 1..NoteFileValidator.MAX_FILE_BYTES) throw StorageException("Invalid stored score size")
            client.download(row[ScoresTable.storageKey], size.toInt()).also {
                if (it.size.toLong() != size) throw StorageException("Stored score size changed")
            }
        } catch (e: StorageException) {
            throw ApiException(HttpStatusCode.BadGateway, "STORAGE_ERROR", "악보 파일을 읽지 못했습니다.")
        }

        val noteTitle = (title?.takeIf { it.isNotBlank() } ?: row[ScoresTable.title]).take(MAX_TITLE)
        val doc = noteDocService.create(userId, NoteDocsTable.KIND_DOCUMENT, noteTitle, folderId, null)
        val docId = UUID.fromString(doc.id)
        val file = try {
            val fileName = NoteFileValidator.sanitizeFileName("${noteTitle.take(150)}.${type.ext}")
            noteFileService.upload(userId, docId, fileName, type, bytes)
        } catch (t: Throwable) {
            // 파일이 안 붙은 빈 노트를 남기지 않는다
            withContext(NonCancellable) {
                try {
                    noteDocService.delete(userId, docId)
                } catch (e: Throwable) {
                    log.warn("악보 NOTES 복사 실패 후 노트($docId) 삭제 실패", e)
                }
            }
            throw t
        }
        // 연결이 비어 있으면 새 파일로 채운다(NOTES에서 열기용). 이미 연결돼 있으면 그대로 둔다
        DatabaseFactory.dbQuery(database) {
            ScoresTable.update({
                (ScoresTable.id eq scoreId) and (ScoresTable.userId eq userId) and ScoresTable.noteFileId.isNull()
            }) { it[ScoresTable.noteFileId] = UUID.fromString(file.id) }
        }
        return ScoreCopyToNotesResponse(docId = doc.id, fileId = file.id)
    }

    companion object {
        const val MAX_TITLE = 200
        val SCORE_TYPES = setOf(NoteFileType.PDF, NoteFileType.PNG, NoteFileType.JPEG, NoteFileType.WEBP)
        private val DEFAULT_TEMPO: JsonElement = Json.parseToJsonElement("""{"base":{"bpm":120,"num":4,"den":4},"changes":[]}""")
    }
}
