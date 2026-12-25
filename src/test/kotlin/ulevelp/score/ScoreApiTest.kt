package ulevelp.score

import com.zaxxer.hikari.HikariDataSource
import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.request.forms.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.Database
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.deleteAll
import org.jetbrains.exposed.sql.deleteWhere
import org.jetbrains.exposed.sql.insert
import org.jetbrains.exposed.sql.selectAll
import org.jetbrains.exposed.sql.transactions.transaction
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import ulevelp.db.*
import ulevelp.support.*
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.*

/** SC-2 명세 §6.1 T1~T25 (악보 업로드·검증·총량·보상·layout·템포·곡 연결·권한·정리) */
class ScoreApiTest {

    companion object {
        private lateinit var dataSource: HikariDataSource
        private lateinit var db: Database
        private lateinit var dbConfig: DatabaseConfig

        @JvmStatic
        @BeforeAll
        fun setUp() {
            dbConfig = PostgresTestContainer.getConfig()
            dataSource = DatabaseFactory.createDataSource(dbConfig)
            DatabaseFactory.migrate(dataSource)
            db = DatabaseFactory.connect(dataSource)
        }

        @JvmStatic
        @AfterAll
        fun tearDown() {
            if (::dataSource.isInitialized) {
                runCatching {
                    dataSource.connection.use { conn ->
                        conn.createStatement().use { it.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;") }
                        conn.commit()
                    }
                }
                dataSource.close()
            }
        }

        val PDF = "%PDF-1.7\n%test\n".toByteArray()
        val PNG = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0)
        const val MB = 1_048_576L
    }

    private lateinit var fake: FakeStorageClient

    @BeforeEach
    fun clean() {
        fake = FakeStorageClient()
        transaction(db) {
            StorageTrashTable.deleteAll()
            UsersTable.deleteAll()
        }
    }

    // ---------------------------------------------------------------- 도우미

    private suspend fun HttpClient.newUser(tier: String? = "pro"): Pair<UUID, String> {
        val id = UUID.randomUUID()
        val token = TestJwt.token(id)
        assertEquals(HttpStatusCode.OK, get("/api/v1/me") { header(HttpHeaders.Authorization, "Bearer $token") }.status)
        if (tier != null) TestTier.set(db, id, tier)
        return id to token
    }

    private suspend fun HttpResponse.json(status: HttpStatusCode): JsonObject {
        val text = bodyAsText()
        assertEquals(status, this.status, text)
        assertEquals("no-store", headers[HttpHeaders.CacheControl])
        return Json.parseToJsonElement(text).jsonObject
    }

    private fun JsonObject.str(k: String) = this[k]!!.jsonPrimitive.content
    private fun JsonObject.int(k: String) = this[k]!!.jsonPrimitive.int
    private fun JsonObject.obj(k: String) = this[k]!!.jsonObject

    private suspend fun HttpClient.upload(
        token: String, fileName: String?, bytes: ByteArray, title: String? = null, noteFileId: String? = null
    ): HttpResponse = post("/api/v1/scores") {
        bearerAuth(token)
        setBody(MultiPartFormDataContent(formData {
            append("file", bytes, Headers.build {
                append(HttpHeaders.ContentType, "application/octet-stream")
                if (fileName != null) append(HttpHeaders.ContentDisposition, "filename=\"$fileName\"")
            })
            if (title != null) append("title", title)
            if (noteFileId != null) append("noteFileId", noteFileId)
        }))
    }

    private suspend fun HttpClient.send(method: HttpMethod, token: String?, path: String, body: String? = null): HttpResponse =
        request(path) {
            this.method = method
            if (token != null) bearerAuth(token)
            if (body != null) { contentType(ContentType.Application.Json); setBody(body) }
        }

    private suspend fun HttpClient.newScore(token: String, name: String = "샘플 악보.pdf"): JsonObject =
        upload(token, name, PDF).json(HttpStatusCode.Created).obj("score")

    private suspend fun HttpClient.fromNote(token: String, noteFileId: UUID) =
        send(HttpMethod.Post, token, "/api/v1/scores/from-note-file", """{"noteFileId":"$noteFileId"}""")

    private fun layoutJson(vararg systems: List<String>): String = buildString {
        append("""{"v":1,"pages":[{"page":1,"excluded":false,"systems":[""")
        systems.forEachIndexed { i, ms ->
            if (i > 0) append(',')
            append("""{"id":"s${i + 1}","box":[0.05,0.1,0.95,0.2],"measures":[""")
            ms.forEachIndexed { j, m ->
                if (j > 0) append(',')
                // 마디 수가 많아도 0~1 안에 들어가도록 균등 분할
                val w = 0.9 / ms.size
                append("""{"id":"$m","x0":${0.05 + j * w},"x1":${0.05 + (j + 1) * w}}""")
            }
            append("]}")
        }
        append("]}],\"nextId\":100,\"hintDismissed\":false}")
    }

    private suspend fun HttpClient.putLayout(token: String, scoreId: String, rev: Int, layout: String, moved: String = "[]", status: String? = "ready") =
        send(HttpMethod.Put, token, "/api/v1/scores/$scoreId/layout",
            """{"rev":$rev,"layout":$layout,"moved":$moved${if (status != null) ",\"status\":\"$status\"" else ""}}""")

    private suspend fun HttpClient.link(token: String, songId: UUID, scoreId: String) =
        send(HttpMethod.Put, token, "/api/v1/songs/$songId/score", """{"scoreId":"$scoreId"}""")

    private suspend fun HttpClient.putAnchors(token: String, songId: UUID, rev: Int, anchors: String) =
        send(HttpMethod.Put, token, "/api/v1/songs/$songId/score/anchors", """{"rev":$rev,"anchors":$anchors}""")

    private fun anchorJson(vararg a: Pair<String, Double>) =
        a.joinToString(",", "[", "]") { """{"measureId":"${it.first}","videoSec":${it.second}}""" }

    private fun seedSong(userId: UUID): UUID = transaction(db) {
        val songId = UUID.randomUUID()
        SongsTable.insert {
            it[id] = songId; it[SongsTable.userId] = userId; it[title] = "곡"
            it[videoId] = UUID.randomUUID().toString().replace("-", "").take(11)
        }
        songId
    }

    private fun seedNoteFile(userId: UUID, storage: String = "supabase", mime: String = "application/pdf", size: Long = PDF.size.toLong(), name: String = "교재.pdf"): UUID =
        transaction(db) {
            val docId = UUID.randomUUID()
            NoteDocsTable.insert { it[id] = docId; it[NoteDocsTable.userId] = userId; it[kind] = "document"; it[title] = "교재" }
            val fileId = UUID.randomUUID()
            val key = if (storage == "supabase") "notes/$userId/$docId/$fileId.pdf" else "1AbC_d-EfGh"
            NoteFilesTable.insert {
                it[id] = fileId; it[NoteFilesTable.userId] = userId; it[NoteFilesTable.docId] = docId; it[NoteFilesTable.storage] = storage
                it[storageKey] = key; it[fileName] = name; it[NoteFilesTable.mime] = mime; it[sizeBytes] = size
            }
            if (storage == "supabase") fake.objects[key] = PDF
            fileId
        }

    /** 크기만 세는 악보 행(총량 검사용) */
    private fun seedScore(userId: UUID, size: Long): UUID = transaction(db) {
        val scoreId = UUID.randomUUID()
        ScoresTable.insert {
            it[id] = scoreId; it[ScoresTable.userId] = userId; it[title] = "시드"
            it[storageKey] = "scores/$userId/$scoreId.pdf"; it[mime] = "application/pdf"; it[sizeBytes] = size
            it[tempo] = Json.parseToJsonElement("""{"base":{"bpm":120,"num":4,"den":4},"changes":[]}""")
        }
        scoreId
    }

    private fun scoreRows(userId: UUID) = transaction(db) { ScoresTable.selectAll().where { ScoresTable.userId eq userId }.toList() }
    private fun trashKeys() = transaction(db) { StorageTrashTable.selectAll().map { it[StorageTrashTable.storageKey] } }

    // ---------------------------------------------------------------- T1~T6 업로드

    @Test
    fun `T1 PDF 업로드 201 - 키·바이트·Content-Type·상태, 서명 주소와 이름 바꾸기`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val score = client.upload(token, "샘플 악보.pdf", PDF).json(HttpStatusCode.Created).obj("score")
        assertEquals("샘플 악보", score.str("title"))
        assertEquals("application/pdf", score.str("mime"))
        assertEquals("cutting", score.str("status"))
        assertEquals(1, score.int("rev"))
        assertTrue(score["layout"] is JsonNull); assertTrue(score["pageCount"] is JsonNull); assertTrue(score["noteFileId"] is JsonNull)
        assertEquals(120, score.obj("tempo").obj("base").int("bpm"))
        val key = "scores/$uid/${score.str("id")}.pdf"
        assertContentEquals(PDF, fake.objects[key])
        assertEquals("application/octet-stream", fake.contentTypes[key])
        assertFalse(score.toString().contains("scores/"))

        val titled = client.upload(token, "b.png", PNG, title = "  내 악보  ").json(HttpStatusCode.Created).obj("score")
        assertEquals("내 악보", titled.str("title")); assertEquals("image/png", titled.str("mime"))

        val url = client.get("/api/v1/scores/${score.str("id")}/url") { bearerAuth(token) }.json(HttpStatusCode.OK)
        assertEquals(300, url.int("expiresIn")); assertTrue(url.str("url").contains(key)); assertEquals("application/pdf", url.str("mime"))
        fake.failSign = true
        assertStandardError(client.get("/api/v1/scores/${score.str("id")}/url") { bearerAuth(token) }.bodyAsText(), 502, "STORAGE_ERROR")

        val renamed = client.send(HttpMethod.Patch, token, "/api/v1/scores/${score.str("id")}", """{"title":"  새 이름 "}""").json(HttpStatusCode.OK)
        assertEquals("새 이름", renamed.obj("score").str("title"))
        assertStandardError(client.send(HttpMethod.Patch, token, "/api/v1/scores/${score.str("id")}", """{"title":"  "}""").bodyAsText(), 400, "INVALID_INPUT")
        assertEquals("새 이름", client.get("/api/v1/scores/${score.str("id")}") { bearerAuth(token) }.json(HttpStatusCode.OK).obj("score").str("title"))
    }

    @Test
    fun `T2 형식 위반 - 확장자와 내용 불일치·빈 파일·GIF·파일 파트 없음은 400`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        assertStandardError(client.upload(token, "a.pdf", PNG).bodyAsText(), 400, "INVALID_SCORE_FILE")
        assertStandardError(client.upload(token, "a.pdf", ByteArray(0)).bodyAsText(), 400, "INVALID_INPUT")
        val gif = "GIF89a".toByteArray() + byteArrayOf(1, 0, 1, 0, 0, 0, 0)
        assertStandardError(client.upload(token, "a.gif", gif).bodyAsText(), 400, "INVALID_SCORE_FILE")
        assertStandardError(client.upload(token, "a.md", "# x".toByteArray()).bodyAsText(), 400, "INVALID_SCORE_FILE")
        assertStandardError(client.upload(token, null, PDF).bodyAsText(), 400, "INVALID_INPUT")
        assertStandardError(client.upload(token, "a.pdf", PDF, noteFileId = "not-a-uuid").bodyAsText(), 400, "INVALID_INPUT")
        assertTrue(fake.objects.isEmpty()); assertTrue(scoreRows(uid).isEmpty())
    }

    @Test
    fun `T3 20MB 초과는 413 SCORE_FILE_TOO_LARGE - 저장소·행 0`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val over = ByteArray((20 * MB + 1).toInt()).also { PDF.copyInto(it) }
        assertStandardError(client.upload(token, "big.pdf", over).bodyAsText(), 413, "SCORE_FILE_TOO_LARGE")
        assertTrue(fake.objects.isEmpty()); assertTrue(scoreRows(uid).isEmpty())
    }

    @Test
    fun `T4 무료는 403 TIER_UPGRADE_REQUIRED(scores), 유료는 NOTES와 합산한 총량으로 413`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (freeId, free) = client.newUser(null)
        val e = assertStandardError(client.upload(free, "a.pdf", PDF).bodyAsText(), 403, "TIER_UPGRADE_REQUIRED")
        assertEquals("scores", e["detail"]!!.jsonObject.str("feature"))
        assertTrue(fake.objects.isEmpty()); assertTrue(scoreRows(freeId).isEmpty())

        val (uid, token) = client.newUser("pro")
        seedNoteFile(uid, size = 300 * MB)
        val seeded = seedScore(uid, 200 * MB - 4)
        val q = assertStandardError(client.upload(token, "a.pdf", PDF).bodyAsText(), 413, "FILE_QUOTA_EXCEEDED")
        assertEquals(500 * MB, q["detail"]!!.jsonObject["limitBytes"]!!.jsonPrimitive.long)
        assertEquals(500 * MB - 4, q["detail"]!!.jsonObject["usedBytes"]!!.jsonPrimitive.long)
        assertTrue(fake.objects.keys.none { it.startsWith("scores/") })
        // 여유가 있으면 들어간다
        transaction(db) { ScoresTable.deleteWhere { ScoresTable.id eq seeded } }
        seedScore(uid, 200 * MB - 100)
        client.upload(token, "a.pdf", PDF).json(HttpStatusCode.Created)
    }

    @Test
    fun `T5 저장소 업로드 실패는 502 - 행 없음`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        fake.failUpload = true
        assertStandardError(client.upload(token, "a.pdf", PDF).bodyAsText(), 502, "STORAGE_ERROR")
        assertTrue(scoreRows(uid).isEmpty()); assertTrue(fake.objects.isEmpty())
    }

    @Test
    fun `T5b 저장소가 없으면 503 STORAGE_UNAVAILABLE`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = null)
        val (_, token) = client.newUser()
        assertStandardError(client.upload(token, "a.pdf", PDF).bodyAsText(), 503, "STORAGE_UNAVAILABLE")
    }

    @Test
    fun `T6 트랜잭션 B에서 한도가 차면 413 - 올린 객체 삭제, 삭제도 실패하면 storage_trash`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser("pro")
        // 업로드가 끝난 직후 다른 곳에서 총량을 채운다(사전 검사는 이미 통과한 뒤)
        fake.onUploadSuccess = { key -> if (key.startsWith("scores/")) seedScore(uid, 500 * MB) }
        assertStandardError(client.upload(token, "a.pdf", PDF).bodyAsText(), 413, "FILE_QUOTA_EXCEEDED")
        assertEquals(1, fake.deleted.size); assertTrue(fake.deleted.single().startsWith("scores/$uid/"))
        assertTrue(fake.objects.isEmpty()); assertTrue(trashKeys().isEmpty())

        transaction(db) { ScoresTable.deleteAll() }
        fake.deleted.clear(); fake.failDelete = true
        assertStandardError(client.upload(token, "a.pdf", PDF).bodyAsText(), 413, "FILE_QUOTA_EXCEEDED")
        assertEquals(1, trashKeys().size); assertTrue(trashKeys().single().startsWith("scores/$uid/"))
    }

    // ---------------------------------------------------------------- T7~T9 NOTES 파일에서 만들기

    @Test
    fun `T7 from-note-file - 새 키로 같은 바이트를 복사해 201, 두 번째는 200 같은 id`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val noteFile = seedNoteFile(uid)
        val first = client.fromNote(token, noteFile).json(HttpStatusCode.Created).obj("score")
        assertEquals(noteFile.toString(), first.str("noteFileId")); assertEquals("교재", first.str("title"))
        val key = "scores/$uid/${first.str("id")}.pdf"
        assertContentEquals(PDF, fake.objects[key])
        val second = client.fromNote(token, noteFile).json(HttpStatusCode.OK).obj("score")
        assertEquals(first.str("id"), second.str("id"))
        assertEquals(1, scoreRows(uid).size)
        assertEquals(1, fake.objects.keys.count { it.startsWith("scores/") })
        // 원본 NOTES 파일은 그대로
        assertEquals(1, transaction(db) { NoteFilesTable.selectAll().count() }.toInt())
    }

    @Test
    fun `T8 from-note-file 동시 2회 - 악보 1개, 둘 다 같은 id, 고아 객체 없음`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val noteFile = seedNoteFile(uid)
        seedScore(uid, 500 * MB - 2 * PDF.size)
        val firstUpload = CompletableDeferred<Unit>()
        val secondUpload = CompletableDeferred<Unit>()
        val releaseSecond = CompletableDeferred<Unit>()
        val uploadCount = AtomicInteger()
        fake.onUploadStart = {
            if (uploadCount.incrementAndGet() == 1) {
                firstUpload.complete(Unit)
                secondUpload.await()
            } else {
                secondUpload.complete(Unit)
                releaseSecond.await()
            }
        }
        val responses = withTimeout(10_000) {
            coroutineScope {
                val first = async { client.fromNote(token, noteFile) }
                firstUpload.await()
                val second = async { client.fromNote(token, noteFile) }
                val created = first.await()
                releaseSecond.complete(Unit)
                listOf(created, second.await())
            }
        }
        val id = responses[0].json(HttpStatusCode.Created).obj("score").str("id")
        assertEquals(id, responses[1].json(HttpStatusCode.OK).obj("score").str("id"))
        assertEquals(id, client.fromNote(token, noteFile).json(HttpStatusCode.OK).obj("score").str("id"))
        assertEquals(2, scoreRows(uid).size) // 총량을 채운 악보와 새로 복사한 악보
        assertEquals(setOf("scores/$uid/$id.pdf"), fake.objects.keys.filter { it.startsWith("scores/") }.toSet())
        assertEquals(2, uploadCount.get())
    }

    @Test
    fun `T9 Drive 파일 - from-note-file은 422, 업로드+noteFileId는 201, 남의 파일 404, 중복 409`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val (otherId, other) = client.newUser()
        val drive = seedNoteFile(uid, storage = "drive")
        assertStandardError(client.fromNote(token, drive).bodyAsText(), 422, "SCORE_SOURCE_DRIVE")
        val made = client.upload(token, "d.pdf", PDF, noteFileId = drive.toString()).json(HttpStatusCode.Created).obj("score")
        assertEquals(drive.toString(), made.str("noteFileId"))
        val dup = assertStandardError(client.upload(token, "d.pdf", PDF, noteFileId = drive.toString()).bodyAsText(), 409, "SCORE_ALREADY_EXISTS")
        assertEquals(made.str("id"), dup["detail"]!!.jsonObject.str("scoreId"))
        assertEquals(1, fake.objects.keys.count { it.startsWith("scores/") })
        // 남의 파일
        assertStandardError(client.fromNote(other, drive).bodyAsText(), 404, "NOT_FOUND")
        assertStandardError(client.upload(other, "d.pdf", PDF, noteFileId = drive.toString()).bodyAsText(), 404, "NOT_FOUND")
        assertTrue(scoreRows(otherId).isEmpty())
        // 서버에 둔 파일을 업로드 경로에 noteFileId로 넘기면 400, 지원하지 않는 형식의 NOTES 파일은 400
        val sup = seedNoteFile(uid)
        assertStandardError(client.upload(token, "a.pdf", PDF, noteFileId = sup.toString()).bodyAsText(), 400, "SCORE_SOURCE_NOT_DRIVE")
        val txt = seedNoteFile(uid, mime = "text/plain", name = "a.txt")
        assertStandardError(client.fromNote(token, txt).bodyAsText(), 400, "SCORE_SOURCE_UNSUPPORTED")
    }

    // ---------------------------------------------------------------- T10 남의 악보

    @Test
    fun `T10 남의 악보·곡은 전부 404(403 아님)`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val (otherId, other) = client.newUser()
        val score = client.newScore(token).str("id")
        val otherSong = seedSong(otherId)
        val mySong = seedSong(uid)
        val calls = listOf(
            Triple(HttpMethod.Get, "/api/v1/scores/$score", null),
            Triple(HttpMethod.Get, "/api/v1/scores/$score/url", null),
            Triple(HttpMethod.Patch, "/api/v1/scores/$score", """{"title":"x"}"""),
            Triple(HttpMethod.Put, "/api/v1/scores/$score/layout", """{"rev":1,"layout":${layoutJson(listOf("m1"))}}"""),
            Triple(HttpMethod.Put, "/api/v1/scores/$score/tempo", """{"rev":1,"tempo":{"base":{"bpm":100,"num":4,"den":4},"changes":[]}}"""),
            Triple(HttpMethod.Post, "/api/v1/scores/$score/copy-to-notes", "{}"),
            Triple(HttpMethod.Put, "/api/v1/songs/${seedSong(otherId)}/score", """{"scoreId":"$score"}"""), // 내 곡 + 남의 악보
        )
        for ((m, path, body) in calls) {
            val r = client.send(m, other, path, body)
            assertEquals(HttpStatusCode.NotFound, r.status, "$m $path ${r.bodyAsText()}")
        }
        // 남의 곡(내 악보로 연결 시도 포함)
        assertEquals(HttpStatusCode.NotFound, client.send(HttpMethod.Get, token, "/api/v1/songs/$otherSong/score").status)
        assertEquals(HttpStatusCode.NotFound, client.link(token, otherSong, score).status)
        assertEquals(HttpStatusCode.NotFound, client.send(HttpMethod.Delete, token, "/api/v1/songs/$otherSong/score").status)
        assertEquals(HttpStatusCode.NotFound, client.putAnchors(token, otherSong, 1, "[]").status)
        assertEquals(HttpStatusCode.NotFound, client.send(HttpMethod.Get, token, "/api/v1/scores/${UUID.randomUUID()}").status)
        assertEquals(HttpStatusCode.NotFound, client.send(HttpMethod.Get, token, "/api/v1/scores/not-a-uuid").status)
        // 내 곡 + 남의 악보
        val otherScore = client.newScore(other, "o.pdf").str("id")
        assertEquals(HttpStatusCode.NotFound, client.link(token, mySong, otherScore).status)
    }

    // ---------------------------------------------------------------- T11~T13 layout

    @Test
    fun `T11 layout 검사 - 모양 위반 400, 512KB 초과 413`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (_, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val ok = layoutJson(listOf("m1", "m2"))
        val bads = listOf(
            ok.replace("\"v\":1", "\"v\":2"),
            ok.replace("\"box\":[0.05,0.1,0.95,0.2]", "\"box\":[0.05,0.1,1.5,0.2]"),
            ok.replace("\"x0\":0.5,\"x1\":0.95", "\"x0\":0.95,\"x1\":0.5"),
            ok.replace("\"id\":\"m2\"", "\"id\":\"m1\""),
            ok.replace("\"hintDismissed\":false", "\"review\":[{\"systemId\":\"s9\",\"why\":\"x\",\"src\":\"auto\"}]"),
        )
        for ((i, bad) in bads.withIndex()) {
            assertNotEquals(ok, bad, "case $i did not change the layout")
            assertStandardError(client.putLayout(token, id, 1, bad).bodyAsText(), 400, "SCORE_LAYOUT_INVALID")
        }
        // layout만 512KB를 넘는 경우(본문은 허용 여유 안)와 본문 자체가 큰 경우
        assertStandardError(client.putLayout(token, id, 1, ok.replace("\"nextId\":100", "\"pad\":\"${"x".repeat(525_000)}\",\"nextId\":100")).bodyAsText(), 413, "SCORE_LAYOUT_TOO_LARGE")
        assertStandardError(client.putLayout(token, id, 1, ok.replace("\"nextId\":100", "\"pad\":\"${"x".repeat(600_000)}\",\"nextId\":100")).bodyAsText(), 413, "SCORE_LAYOUT_TOO_LARGE")
        assertEquals(1, client.get("/api/v1/scores/$id") { bearerAuth(token) }.json(HttpStatusCode.OK).obj("score").int("rev"))
    }

    @Test
    fun `T12·T13 layout 저장 - pageCount·rev+1·ready, 같은 rev 재사용은 409`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (_, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val saved = client.putLayout(token, id, 1, layoutJson(listOf("m1", "m2"), listOf("m3"))).json(HttpStatusCode.OK)
        val score = saved.obj("score")
        assertEquals(1, score.int("pageCount")); assertEquals(2, score.int("rev")); assertEquals("ready", score.str("status"))
        assertEquals(0, saved.obj("relocated").int("anchorsMoved"))
        assertEquals(2, score.obj("layout")["pages"]!!.jsonArray[0].jsonObject["systems"]!!.jsonArray.size)
        val e = assertStandardError(client.putLayout(token, id, 1, layoutJson(listOf("m1"))).bodyAsText(), 409, "SCORE_REV_CONFLICT")
        assertEquals(2, e["detail"]!!.jsonObject.int("rev"))
        // status를 안 보내면 그대로
        val again = client.putLayout(token, id, 2, layoutJson(listOf("m1", "m2")), status = null).json(HttpStatusCode.OK).obj("score")
        assertEquals("ready", again.str("status")); assertEquals(3, again.int("rev"))
        assertStandardError(client.putLayout(token, id, 3, layoutJson(listOf("m1")), status = "done").bodyAsText(), 400, "SCORE_LAYOUT_INVALID")
    }

    // ---------------------------------------------------------------- T14~T17 마디 ID 이동

    @Test
    fun `T14 합치기 - 악보 하나를 곡 2개에 연결, 두 링크 모두 m41에서 m40으로`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val rev = client.putLayout(token, id, 1, layoutJson(listOf("m40", "m41", "m42"))).json(HttpStatusCode.OK).obj("score").int("rev")
        val songs = listOf(seedSong(uid), seedSong(uid))
        val linkRevs = songs.map { s ->
            val l = client.link(token, s, id).json(HttpStatusCode.OK).obj("link")
            client.putAnchors(token, s, l.int("rev"), anchorJson("m41" to 41.5, "m42" to 50.0)).json(HttpStatusCode.OK).obj("link").int("rev")
        }
        val r = client.putLayout(token, id, rev, layoutJson(listOf("m40", "m42")), moved = """[{"from":"m41","to":"m40"}]""").json(HttpStatusCode.OK)
        assertEquals(2, r.obj("relocated").int("anchorsMoved")); assertEquals(0, r.obj("relocated").int("anchorsDropped"))
        songs.forEachIndexed { i, s ->
            val got = client.send(HttpMethod.Get, token, "/api/v1/songs/$s/score").json(HttpStatusCode.OK)
            val link = got.obj("link")
            assertEquals(listOf("m40", "m42"), link["anchors"]!!.jsonArray.map { it.jsonObject.str("measureId") })
            assertEquals(linkRevs[i] + 1, link.int("rev"))
            assertEquals(r.obj("score").int("rev"), got.obj("score").int("rev"))
        }
    }

    @Test
    fun `T15·T16 이동 충돌은 이른 시각·원래 템포 유지, moved 없이 사라진 마디는 삭제`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        var rev = client.putLayout(token, id, 1, layoutJson(listOf("m38", "m39", "m40", "m41"))).json(HttpStatusCode.OK).obj("score").int("rev")
        val tempo = """{"base":{"bpm":120,"num":4,"den":4},"changes":[{"measureId":"m40","bpm":90},{"measureId":"m41","bpm":70},{"measureId":"m39","bpm":100}]}"""
        rev = client.send(HttpMethod.Put, token, "/api/v1/scores/$id/tempo", """{"rev":$rev,"tempo":$tempo}""").json(HttpStatusCode.OK).obj("score").int("rev")
        val song = seedSong(uid)
        val l = client.link(token, song, id).json(HttpStatusCode.OK).obj("link")
        client.putAnchors(token, song, l.int("rev"), anchorJson("m38" to 10.0, "m39" to 20.0, "m40" to 30.0, "m41" to 31.0)).json(HttpStatusCode.OK)

        // m41 → m40 합치기, m39는 moved에 없이 사라짐
        val r = client.putLayout(token, id, rev, layoutJson(listOf("m38", "m40")), moved = """[{"from":"m41","to":"m40"}]""").json(HttpStatusCode.OK)
        val rel = r.obj("relocated")
        assertEquals(0, rel.int("anchorsMoved")); assertEquals(2, rel.int("anchorsDropped")) // m41(충돌) + m39(고아)
        assertEquals(0, rel.int("tempoMoved")); assertEquals(2, rel.int("tempoDropped"))
        val anchors = client.send(HttpMethod.Get, token, "/api/v1/songs/$song/score").json(HttpStatusCode.OK).obj("link")["anchors"]!!.jsonArray
        assertEquals(listOf("m38" to 10.0, "m40" to 30.0), anchors.map { it.jsonObject.str("measureId") to it.jsonObject["videoSec"]!!.jsonPrimitive.double })
        val changes = r.obj("score").obj("tempo")["changes"]!!.jsonArray
        assertEquals(1, changes.size)
        assertEquals("m40", changes[0].jsonObject.str("measureId")); assertEquals(90, changes[0].jsonObject.int("bpm"))
    }

    @Test
    fun `T17 moved 검증 - from이 남아 있거나 to가 없으면 400`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (_, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val layout = layoutJson(listOf("m1", "m2"))
        for (moved in listOf("""[{"from":"m2","to":"m1"}]""", """[{"from":"m9","to":"m7"}]""", """[{"from":"m8"}]""", """{"from":"m8","to":"m1"}""")) {
            assertStandardError(client.putLayout(token, id, 1, layout, moved = moved).bodyAsText(), 400, "SCORE_LAYOUT_INVALID")
        }
        assertEquals(1, client.get("/api/v1/scores/$id") { bearerAuth(token) }.json(HttpStatusCode.OK).obj("score").int("rev"))
    }

    // ---------------------------------------------------------------- T18 tempo

    @Test
    fun `T18 템포 검사 - 범위·박자·없는 마디·layout 없는 변경점은 400, 정상은 200`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (_, token) = client.newUser()
        val id = client.newScore(token).str("id")
        fun body(rev: Int, bpm: String = "100", den: Int = 4, ch: String = "[]") =
            """{"rev":$rev,"tempo":{"base":{"bpm":$bpm,"num":4,"den":$den},"changes":$ch}}"""
        suspend fun put(b: String) = client.send(HttpMethod.Put, token, "/api/v1/scores/$id/tempo", b)
        assertStandardError(put(body(1, ch = """[{"measureId":"m1","bpm":90}]""")).bodyAsText(), 400, "SCORE_TEMPO_INVALID") // layout 없음
        val rev = client.putLayout(token, id, 1, layoutJson(listOf("m1", "m2"))).json(HttpStatusCode.OK).obj("score").int("rev")
        assertStandardError(put(body(rev, bpm = "19")).bodyAsText(), 400, "SCORE_TEMPO_INVALID")
        assertStandardError(put(body(rev, bpm = "401")).bodyAsText(), 400, "SCORE_TEMPO_INVALID")
        assertStandardError(put(body(rev, den = 3)).bodyAsText(), 400, "SCORE_TEMPO_INVALID")
        assertStandardError(put(body(rev, ch = """[{"measureId":"m9","bpm":90}]""")).bodyAsText(), 400, "SCORE_TEMPO_INVALID")
        val ok = put(body(rev, bpm = "92.5", ch = """[{"measureId":"m2","bpm":80},{"measureId":"m1","num":3,"den":4}]""")).json(HttpStatusCode.OK).obj("score")
        assertEquals(rev + 1, ok.int("rev")); assertEquals(92.5, ok.obj("tempo").obj("base")["bpm"]!!.jsonPrimitive.double)
        val e = assertStandardError(put(body(rev)).bodyAsText(), 409, "SCORE_REV_CONFLICT")
        assertEquals(rev + 1, e["detail"]!!.jsonObject.int("rev"))
    }

    // ---------------------------------------------------------------- T19~T20 곡 연결

    @Test
    fun `T19 곡 연결 - 같은 악보 재연결은 맞춤점 유지, 다른 악보로 바꾸면 비움, 해제는 멱등`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val (_, other) = client.newUser()
        val song = seedSong(uid)
        assertTrue(client.send(HttpMethod.Get, token, "/api/v1/songs/$song/score").json(HttpStatusCode.OK)["link"] is JsonNull)
        val a = client.newScore(token).str("id"); val b = client.newScore(token, "b.pdf").str("id")
        val otherScore = client.newScore(other, "c.pdf").str("id")
        assertEquals(HttpStatusCode.NotFound, client.link(token, song, otherScore).status)
        client.putLayout(token, a, 1, layoutJson(listOf("m1", "m2"))).json(HttpStatusCode.OK)
        val l1 = client.link(token, song, a).json(HttpStatusCode.OK)
        assertEquals(a, l1.obj("link").str("scoreId")); assertEquals(1, l1.obj("link").int("rev"))
        client.putAnchors(token, song, 1, anchorJson("m1" to 1.0, "m2" to 2.0)).json(HttpStatusCode.OK)
        val same = client.link(token, song, a).json(HttpStatusCode.OK).obj("link")
        assertEquals(2, same["anchors"]!!.jsonArray.size); assertEquals(2, same.int("rev"))
        val swapped = client.link(token, song, b).json(HttpStatusCode.OK).obj("link")
        assertEquals(b, swapped.str("scoreId")); assertEquals(0, swapped["anchors"]!!.jsonArray.size); assertEquals(3, swapped.int("rev"))
        assertEquals(HttpStatusCode.OK, client.send(HttpMethod.Delete, token, "/api/v1/songs/$song/score").status)
        assertEquals(HttpStatusCode.OK, client.send(HttpMethod.Delete, token, "/api/v1/songs/$song/score").status)
        assertTrue(client.send(HttpMethod.Get, token, "/api/v1/songs/$song/score").json(HttpStatusCode.OK)["link"] is JsonNull)
        assertEquals(2, scoreRows(uid).size) // 연결을 끊어도 악보는 남는다
        assertStandardError(client.putAnchors(token, song, 1, "[]").bodyAsText(), 404, "SCORE_LINK_NOT_FOUND")
    }

    @Test
    fun `T20 맞춤점 검사 - 없는 마디·순서 역전·501개는 400, 오래된 rev는 409`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val song = seedSong(uid)
        // layout이 없으면 맞춤점은 빈 배열만
        client.link(token, song, id).json(HttpStatusCode.OK)
        assertStandardError(client.putAnchors(token, song, 1, anchorJson("m1" to 1.0)).bodyAsText(), 400, "SCORE_ANCHORS_INVALID")
        val ms = (1..501).map { "m$it" }
        client.putLayout(token, id, 1, layoutJson(ms)).json(HttpStatusCode.OK)
        assertStandardError(client.putAnchors(token, song, 1, anchorJson("m999" to 1.0)).bodyAsText(), 400, "SCORE_ANCHORS_INVALID")
        assertStandardError(client.putAnchors(token, song, 1, anchorJson("m1" to 10.0, "m2" to 5.0)).bodyAsText(), 400, "SCORE_ANCHORS_INVALID")
        assertStandardError(client.putAnchors(token, song, 1, anchorJson(*ms.mapIndexed { i, m -> m to i.toDouble() }.toTypedArray())).bodyAsText(), 400, "SCORE_ANCHORS_INVALID")
        val ok = client.putAnchors(token, song, 1, anchorJson("m2" to 5.0, "m1" to 1.0)).json(HttpStatusCode.OK).obj("link")
        assertEquals(2, ok.int("rev")); assertEquals("m1", ok["anchors"]!!.jsonArray[0].jsonObject.str("measureId"))
        val e = assertStandardError(client.putAnchors(token, song, 1, "[]").bodyAsText(), 409, "SCORE_LINK_REV_CONFLICT")
        assertEquals(2, e["detail"]!!.jsonObject.int("rev"))
    }

    @Test
    fun `연결 해제 뒤 새 링크에는 이전 맞춤점 저장 요청을 적용하지 않는다`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val song = seedSong(uid)
        val a = client.newScore(token).str("id")
        val b = client.newScore(token, "b.pdf").str("id")
        client.putLayout(token, a, 1, layoutJson(listOf("m1"))).json(HttpStatusCode.OK)
        client.putLayout(token, b, 1, layoutJson(listOf("m1"))).json(HttpStatusCode.OK)
        val path = "/api/v1/songs/$song/score"
        val staleRev = client.link(token, song, a).json(HttpStatusCode.OK).obj("link").int("rev")
        for (replacement in listOf(b, a)) {
            repeat(2) { assertEquals(HttpStatusCode.OK, client.send(HttpMethod.Delete, token, path).status) }
            val link = client.link(token, song, replacement).json(HttpStatusCode.OK).obj("link")
            val stale = client.putAnchors(token, song, staleRev, anchorJson("m1" to 5.0))
            val conflict = assertStandardError(stale.bodyAsText(), 409, "SCORE_LINK_REV_CONFLICT")
            assertEquals(link.int("rev"), conflict.obj("detail").int("rev"))
            assertEquals(link, client.send(HttpMethod.Get, token, path).json(HttpStatusCode.OK).obj("link"))
        }
    }

    @Test
    fun `제외한 쪽의 템포와 맞춤점을 제거하고 새 입력도 거절한다`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val song = seedSong(uid)
        val score = client.newScore(token).str("id")
        val layout = layoutJson(listOf("m1"))
        val initial = client.putLayout(token, score, 1, layout).json(HttpStatusCode.OK).obj("score")
        val tempo = """{"base":{"bpm":120,"num":4,"den":4},"changes":[{"measureId":"m1","bpm":100}]}"""
        val tempoPath = "/api/v1/scores/$score/tempo"
        val withTempo = client.send(HttpMethod.Put, token, tempoPath, """{"rev":${initial.int("rev")},"tempo":$tempo}""")
            .json(HttpStatusCode.OK).obj("score")
        val link = client.link(token, song, score).json(HttpStatusCode.OK).obj("link")
        val anchors = anchorJson("m1" to 5.0)
        client.putAnchors(token, song, link.int("rev"), anchors).json(HttpStatusCode.OK)
        val excluded = layout.replace("\"excluded\":false", "\"excluded\":true").replace(
            "\"hintDismissed\":false",
            """"hintDismissed":false,"review":[{"systemId":"s1","measureId":"m1","why":"user","src":"user"}]"""
        )
        val saved = client.putLayout(token, score, withTempo.int("rev"), excluded).json(HttpStatusCode.OK)
        assertEquals(1, saved.obj("relocated").int("anchorsDropped"))
        assertEquals(1, saved.obj("relocated").int("tempoDropped"))
        assertEquals(Json.parseToJsonElement(excluded), saved.obj("score")["layout"])
        assertTrue(saved.obj("score").obj("tempo")["changes"]!!.jsonArray.isEmpty())
        val current = client.send(HttpMethod.Get, token, "/api/v1/songs/$song/score").json(HttpStatusCode.OK).obj("link")
        assertTrue(current["anchors"]!!.jsonArray.isEmpty())
        assertStandardError(client.putAnchors(token, song, current.int("rev"), anchors).bodyAsText(), 400, "SCORE_ANCHORS_INVALID")
        val tempoRetry = client.send(HttpMethod.Put, token, tempoPath, """{"rev":${saved.obj("score").int("rev")},"tempo":$tempo}""")
        assertStandardError(tempoRetry.bodyAsText(), 400, "SCORE_TEMPO_INVALID")
    }

    // ---------------------------------------------------------------- T21 동시성

    @Test
    fun `T21 layout 저장과 맞춤점 저장이 동시에 와도 교착 없이 끝나고 맞춤점은 새 layout 마디만 가리킨다`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val rev = client.putLayout(token, id, 1, layoutJson(listOf("m1", "m2", "m3", "m4"))).json(HttpStatusCode.OK).obj("score").int("rev")
        val song = seedSong(uid)
        client.link(token, song, id).json(HttpStatusCode.OK)
        val linkRev = client.putAnchors(token, song, 1, anchorJson("m1" to 1.0, "m4" to 4.0)).json(HttpStatusCode.OK).obj("link").int("rev")
        val gate = CompletableDeferred<Unit>()
        val results = withTimeout(30_000) {
            coroutineScope {
                val jobs = listOf(
                    async { gate.await(); client.putLayout(token, id, rev, layoutJson(listOf("m1", "m2", "m3")), moved = """[{"from":"m4","to":"m3"}]""").status },
                    async { gate.await(); client.putAnchors(token, song, linkRev, anchorJson("m1" to 1.5, "m4" to 4.5)).status },
                )
                gate.complete(Unit)
                jobs.awaitAll()
            }
        }
        assertEquals(HttpStatusCode.OK, results[0])
        assertTrue(results[1] in setOf(HttpStatusCode.OK, HttpStatusCode.BadRequest, HttpStatusCode.Conflict), results.toString())
        val anchors = client.send(HttpMethod.Get, token, "/api/v1/songs/$song/score").json(HttpStatusCode.OK).obj("link")["anchors"]!!.jsonArray
        assertTrue(anchors.map { it.jsonObject.str("measureId") }.all { it in setOf("m1", "m2", "m3") }, anchors.toString())
    }

    // ---------------------------------------------------------------- T22 NOTES에 넣기

    @Test
    fun `T22 NOTES에 넣기 - 무료 403, 유료 201(노트·파일 생성, noteFileId 채움), 업로드 실패 시 만든 노트도 없음`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (freeId, free) = client.newUser(null)
        val freeScore = seedScore(freeId, PDF.size.toLong())
        assertStandardError(client.send(HttpMethod.Post, free, "/api/v1/scores/$freeScore/copy-to-notes", "{}").bodyAsText(), 403, "TIER_UPGRADE_REQUIRED")

        val (uid, token) = client.newUser("pro")
        val score = client.newScore(token).str("id")
        val r = client.send(HttpMethod.Post, token, "/api/v1/scores/$score/copy-to-notes", """{"folderId":null,"title":"복사본"}""").json(HttpStatusCode.Created)
        val file = transaction(db) { NoteFilesTable.selectAll().where { NoteFilesTable.id eq UUID.fromString(r.str("fileId")) }.single() }
        assertEquals(r.str("docId"), file[NoteFilesTable.docId].toString()); assertEquals("복사본.pdf", file[NoteFilesTable.fileName])
        assertContentEquals(PDF, fake.objects[file[NoteFilesTable.storageKey]])
        val after = client.get("/api/v1/scores/$score") { bearerAuth(token) }.json(HttpStatusCode.OK).obj("score")
        assertEquals(r.str("fileId"), after.str("noteFileId"))
        // 이미 연결돼 있으면 그대로 둔다
        val r2 = client.send(HttpMethod.Post, token, "/api/v1/scores/$score/copy-to-notes", "{}").json(HttpStatusCode.Created)
        assertNotEquals(r2.str("fileId"), r.str("fileId"))
        assertEquals(r.str("fileId"), client.get("/api/v1/scores/$score") { bearerAuth(token) }.json(HttpStatusCode.OK).obj("score").str("noteFileId"))

        // 업로드 실패 → 노트가 남지 않는다
        val docsBefore = transaction(db) { NoteDocsTable.selectAll().where { NoteDocsTable.userId eq uid }.count() }
        fake.failUpload = true
        assertStandardError(client.send(HttpMethod.Post, token, "/api/v1/scores/$score/copy-to-notes", "{}").bodyAsText(), 502, "STORAGE_ERROR")
        assertEquals(docsBefore, transaction(db) { NoteDocsTable.selectAll().where { NoteDocsTable.userId eq uid }.count() })
        fake.failUpload = false
        // 남의 노트북
        val (otherId, _) = client.newUser("pro")
        val folderId = transaction(db) {
            val fid = UUID.randomUUID()
            NoteFoldersTable.insert { it[id] = fid; it[NoteFoldersTable.userId] = otherId; it[name] = "남의 노트북" }
            fid
        }
        assertEquals(HttpStatusCode.NotFound, client.send(HttpMethod.Post, token, "/api/v1/scores/$score/copy-to-notes", """{"folderId":"$folderId"}""").status)
    }

    // ---------------------------------------------------------------- T23 삭제 정리

    @Test
    fun `T23 곡 삭제는 링크만 지우고 악보는 남는다, 계정 삭제는 악보 키를 storage_trash로`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val song = seedSong(uid)
        client.link(token, song, id).json(HttpStatusCode.OK)
        assertEquals(HttpStatusCode.OK, client.send(HttpMethod.Delete, token, "/api/v1/songs/$song").status)
        assertEquals(0, transaction(db) { ScoreLinksTable.selectAll().count() }.toInt())
        assertEquals(1, scoreRows(uid).size)
        val key = scoreRows(uid).single()[ScoresTable.storageKey]
        val del = client.send(HttpMethod.Delete, token, "/api/v1/me", """{"confirmText":"삭제합니다"}""")
        assertEquals(HttpStatusCode.OK, del.status, del.bodyAsText())
        assertTrue(key in trashKeys(), trashKeys().toString())
        assertTrue(scoreRows(uid).isEmpty())
    }

    // ---------------------------------------------------------------- T24·T25

    @Test
    fun `T24 비로그인은 A1~A12 전부 401`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val id = UUID.randomUUID()
        val calls = listOf(
            HttpMethod.Post to "/api/v1/scores", HttpMethod.Post to "/api/v1/scores/from-note-file",
            HttpMethod.Get to "/api/v1/scores/$id", HttpMethod.Get to "/api/v1/scores/$id/url",
            HttpMethod.Patch to "/api/v1/scores/$id", HttpMethod.Put to "/api/v1/scores/$id/layout",
            HttpMethod.Put to "/api/v1/scores/$id/tempo", HttpMethod.Post to "/api/v1/scores/$id/copy-to-notes",
            HttpMethod.Get to "/api/v1/songs/$id/score", HttpMethod.Put to "/api/v1/songs/$id/score",
            HttpMethod.Delete to "/api/v1/songs/$id/score", HttpMethod.Put to "/api/v1/songs/$id/score/anchors",
        )
        for ((m, p) in calls) {
            val r = client.send(m, null, p, if (m == HttpMethod.Get || m == HttpMethod.Delete) null else "{}")
            assertStandardError(r.bodyAsText(), 401, "UNAUTHORIZED")
        }
    }

    @Test
    fun `T25 me 사용량 fileBytes는 NOTES 첨부와 악보 합, limits scores 플래그`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser("pro")
        seedNoteFile(uid, size = 1000)
        seedScore(uid, 234)
        val me = client.get("/api/v1/me") { bearerAuth(token) }.json(HttpStatusCode.OK)
        assertEquals(1234L, me.obj("usage")["fileBytes"]!!.jsonPrimitive.long)
        assertEquals(true, me.obj("limits")["scores"]!!.jsonPrimitive.boolean)
        val (_, free) = client.newUser(null)
        assertEquals(false, client.get("/api/v1/me") { bearerAuth(free) }.json(HttpStatusCode.OK).obj("limits")["scores"]!!.jsonPrimitive.boolean)
    }

    private fun section(start: String, end: String = start, name: String = "솔로", id: String = UUID.randomUUID().toString()) =
        buildJsonObject {
            put("id", id)
            put("name", name)
            put("startMeasureId", start)
            put("endMeasureId", end)
        }

    private fun sectionsBody(id: String, scoreRev: Int, rev: Int, items: List<JsonObject>) =
        """{"scoreId":"$id","scoreRev":$scoreRev,"rev":$rev,"sections":${JsonArray(items)}}"""

    private suspend fun HttpClient.saveSections(token: String?, song: UUID, body: String) =
        send(HttpMethod.Put, token, "/api/v1/songs/$song/score/sections", body)

    private suspend fun HttpClient.readScore(token: String, song: UUID) =
        send(HttpMethod.Get, token, "/api/v1/songs/$song/score").json(HttpStatusCode.OK)

    private suspend fun HttpResponse.error(status: Int, code: String, rev: Int? = null) {
        val body = json(HttpStatusCode.fromValue(status))
        assertEquals(code, body.str("code"))
        assertEquals(status, body.int("status"))
        if (rev != null) assertEquals(rev, body.obj("detail").int("rev"))
        else assertTrue(body["detail"] == null || body["detail"] == JsonNull)
    }

    private fun JsonObject.checkLink(id: String, rev: Int, vararg items: JsonObject): JsonObject {
        val link = obj("link")
        assertEquals(id, link.str("scoreId"))
        assertEquals(rev, link.int("rev"))
        assertEquals(JsonArray(items.toList()), link["sections"])
        return link
    }

    @Test
    fun `DC-S sections lifecycle isolation stale edits and public folder`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val (other, foreign) = client.newUser()
        val song = seedSong(uid)
        val second = seedSong(uid)
        val theirs = seedSong(other)
        val id = client.newScore(token).str("id")
        val foreignId = client.newScore(foreign).str("id")
        val path = "/api/v1/songs/$song"
        assertEquals(Json.parseToJsonElement("""{"link":null,"score":null}"""), client.readScore(token, song))
        val one = section("m2")
        val two = section("m1", "m3")
        val body = sectionsBody(id, 2, 1, listOf(one, two))
        client.saveSections(token, song, body).error(404, "SCORE_LINK_NOT_FOUND")
        client.putLayout(token, id, 1, layoutJson(listOf("m1","m2","m3"))).json(HttpStatusCode.OK)
        client.link(token, song, id).json(HttpStatusCode.OK).checkLink(id, 1)
        client.link(token, second, id).json(HttpStatusCode.OK).checkLink(id, 1)
        client.saveSections(token, song, body).json(HttpStatusCode.OK).checkLink(id, 2, one, two)
        client.readScore(token, second).checkLink(id, 1)
        client.link(token, song, id).json(HttpStatusCode.OK).checkLink(id, 2, one, two)
        val before = client.readScore(token, song)
        before.checkLink(id, 2, one, two)
        assertEquals(2, before.obj("score").int("rev"))
        client.saveSections(null, song, body).error(401, "UNAUTHORIZED")
        client.saveSections(foreign, song, body).error(404, "SONG_NOT_FOUND")
        client.saveSections(token, theirs, body).error(404, "SONG_NOT_FOUND")
        client.link(token, song, foreignId).error(404, "SCORE_NOT_FOUND")
        client.saveSections(token, song, sectionsBody(foreignId, 1, 2, emptyList())).error(409, "SCORE_LINK_REV_CONFLICT", 2)
        assertEquals(before, client.readScore(token, song))

        client.send(HttpMethod.Put, token, "$path/presets", """{"name":"private","a":1,"b":2,"waitSec":3}""").json(HttpStatusCode.OK)
        client.send(HttpMethod.Put, token, "/api/v1/community/me/public-name", """{"publicName":"구간테스트"}""").json(HttpStatusCode.OK)
        val cat = client.send(HttpMethod.Post, token, "/api/v1/categories", """{"name":"공개"}""").json(HttpStatusCode.Created).obj("category").str("id")
        client.send(HttpMethod.Patch, token, path, """{"categoryIds":["$cat"]}""").json(HttpStatusCode.OK)
        val folder = client.send(HttpMethod.Put, token, "/api/v1/categories/$cat/share", """{"isPublic":true}""").json(HttpStatusCode.OK).obj("share").str("folderId")
        val public = client.send(HttpMethod.Get, foreign, "/api/v1/community/folders/$folder").json(HttpStatusCode.OK)
        val video = transaction(db) { SongsTable.selectAll().where { SongsTable.id eq song }.single()[SongsTable.videoId] }
        assertEquals(video, public.getValue("items").jsonArray.single().jsonObject.str("videoId"))
        for (secret in listOf("sections", "waitSec", one.str("id"), "솔로")) assertFalse(secret in public.toString())

        val edited = section("m1", "m2", "앞  부분", two.str("id"))
        val reordered = sectionsBody(id, 2, 2, listOf(edited, one))
        client.saveSections(token, song, reordered).json(HttpStatusCode.OK).checkLink(id, 3, edited, one)
        client.saveSections(token, song, sectionsBody(id, 2, 3, listOf(one))).json(HttpStatusCode.OK).checkLink(id, 4, one)
        client.saveSections(token, song, sectionsBody(id, 2, 4, emptyList())).json(HttpStatusCode.OK).checkLink(id, 5)
        client.saveSections(token, song, sectionsBody(id, 2, 5, listOf(one))).json(HttpStatusCode.OK).checkLink(id, 6, one)
        client.send(HttpMethod.Delete, token, "$path/score").json(HttpStatusCode.OK)
        client.link(token, song, id).json(HttpStatusCode.OK).checkLink(id, 7)
        client.saveSections(token, song, sectionsBody(id, 2, 6, listOf(one))).error(409, "SCORE_LINK_REV_CONFLICT", 7)
        client.saveSections(token, song, sectionsBody(id, 2, 7, listOf(one))).json(HttpStatusCode.OK).checkLink(id, 8, one)
        val replacement = client.newScore(token).str("id")
        client.link(token, song, replacement).json(HttpStatusCode.OK).checkLink(replacement, 9)
        client.saveSections(token, song, body).error(409, "SCORE_LINK_REV_CONFLICT", 9)
        client.readScore(token, song).checkLink(replacement, 9)
    }

    @Test
    fun `DC-S sections reject invalid payloads and bound actual bytes with and without length`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val song = seedSong(uid)
        val id = client.newScore(token).str("id")
        client.link(token, song, id).json(HttpStatusCode.OK)
        val item = section("m1")
        client.saveSections(token, song, sectionsBody(id, 1, 1, listOf(item))).error(409, "SCORE_NOT_READY")
        client.saveSections(token, song, sectionsBody(id, 1, 1, emptyList())).json(HttpStatusCode.OK).checkLink(id, 2)
        client.putLayout(token, id, 1, layoutJson(listOf("m1","m2"))).json(HttpStatusCode.OK)
        val before = client.readScore(token, song)
        val body = sectionsBody(id, 2, 2, emptyList())
        for (bad in listOf("", "{", "[]", "{}", body.replace(id, "x"), body.replace("[]","null"),
            body.replace(":2",":2.0"), body.replace(":2",":0"), body.replace(":2",":2147483648"),
            body.replace(":2",":\"2\""), body.dropLast(1) + ""","other":1}""")) {
            client.saveSections(token, song, bad).error(400, "INVALID_INPUT")
        }
        for (bad in listOf("{}", "[null]", "[$item,$item]", "[${section("m2","m1")}]", "[${section("m3")}]",
            "[${section("m1", name = " ")}]", "[${section("m1", name = "x".repeat(51))}]",
            JsonArray(List(101) { section("m1") }).toString())) {
            client.saveSections(token, song, body.replace("[]", bad)).error(400, "SCORE_SECTIONS_INVALID")
        }
        assertEquals(before, client.readScore(token, song))
        for ((i, length) in listOf(true, false).withIndex()) {
            val items = List(100) { section("m1") }
            val bytes = sectionsBody(id, 2, 2 + i, items).encodeToByteArray()
            suspend fun sendSize(size: Int) = client.put("/api/v1/songs/$song/score/sections") {
                bearerAuth(token)
                setBody(object : io.ktor.http.content.OutgoingContent.ReadChannelContent() {
                    override val contentType = ContentType.Application.Json
                    override val contentLength = if (length) size.toLong() else null
                    override fun readFrom() = io.ktor.utils.io.ByteReadChannel(bytes + ByteArray(size - bytes.size) { 32 })
                })
            }
            val snapshot = client.readScore(token, song)
            sendSize(131073).error(413, "SCORE_SECTIONS_TOO_LARGE")
            assertEquals(snapshot, client.readScore(token, song))
            sendSize(131072).json(HttpStatusCode.OK).checkLink(id, 3 + i, *items.toTypedArray())
        }
        client.putLayout(token, id, 2, layoutJson(listOf("m1","m2")), status = "cutting").json(HttpStatusCode.OK)
        val cutting = client.readScore(token, song)
        assertEquals(100, cutting.obj("link").getValue("sections").jsonArray.size)
        client.saveSections(token, song, sectionsBody(id, 3, 4, listOf(item))).error(409, "SCORE_NOT_READY")
        assertEquals(cutting, client.readScore(token, song))
        client.saveSections(token, song, sectionsBody(id, 3, 4, emptyList())).json(HttpStatusCode.OK).checkLink(id, 5)
    }

    @Test
    fun `DC-S layout moves drops and counts across two songs once per section`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val songs = listOf(seedSong(uid), seedSong(uid))
        val items = listOf(section("m1","m2"), section("m3","m4"), section("m5"), section("m2","m3"))
        client.putLayout(token, id, 1, layoutJson(listOf("m1","m2","m3","m4","m5"))).json(HttpStatusCode.OK)
        for (song in songs) {
            client.link(token, song, id).json(HttpStatusCode.OK).checkLink(id, 1)
            client.saveSections(token, song, sectionsBody(id, 2, 1, items)).json(HttpStatusCode.OK).checkLink(id, 2, *items.toTypedArray())
            client.putAnchors(token, song, 2, anchorJson("m2" to 1.0)).json(HttpStatusCode.OK).checkLink(id, 3, *items.toTypedArray())
        }
        val split = client.putLayout(token, id, 2, layoutJson(listOf("m1","m6","m2","m3","m4","m5"))).json(HttpStatusCode.OK)
        assertEquals(0, split.obj("relocated").int("sectionsMoved"))
        assertEquals(0, split.obj("relocated").int("sectionsDropped"))
        songs.forEach { client.readScore(token, it).checkLink(id, 3, *items.toTypedArray()) }
        client.saveSections(token, songs.first(), sectionsBody(id, 2, 3, items)).error(409, "SCORE_REV_CONFLICT", 3)
        val result = client.putLayout(token, id, 3, layoutJson(listOf("m6","m4","m3")),
            """[{"from":"m1","to":"m6"},{"from":"m2","to":"m6"}]""").json(HttpStatusCode.OK).obj("relocated")
        assertEquals(4, result.int("sectionsMoved"))
        assertEquals(4, result.int("sectionsDropped"))
        assertEquals(2, result.int("anchorsMoved"))
        for (song in songs) {
            val link = client.readScore(token, song).checkLink(id, 4,
                section("m6", id = items[0].str("id")), section("m6","m3", id = items[3].str("id")))
            assertEquals("m6", link.getValue("anchors").jsonArray.single().jsonObject.str("measureId"))
        }
    }

    private suspend fun awaitBlocked(pattern: String, count: Int) = withTimeout(10_000) {
        dataSource.connection.use { conn ->
            while (true) {
                val blocked = conn.prepareStatement("""
                    SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()
                    AND query ILIKE ? AND cardinality(pg_blocking_pids(pid)) > 0
                """).use { st ->
                    st.setString(1, pattern)
                    st.executeQuery().use { rs -> rs.next(); rs.getInt(1) }
                }
                conn.rollback()
                if (blocked >= count) break
                kotlinx.coroutines.delay(10)
            }
        }
    }

    @Test
    fun `DC-S competing writers serialize on separate connections`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val next = client.newScore(token).str("id")
        client.putLayout(token, id, 1, layoutJson(listOf("m1"))).json(HttpStatusCode.OK)
        val item = section("m1")
        for (op in listOf("sections", "anchors", "replace", "unlink")) {
            val song = seedSong(uid)
            client.link(token, song, id).json(HttpStatusCode.OK)
            val body = sectionsBody(id, 2, 1, listOf(item))
            coroutineScope {
                dataSource.connection.use { lock ->
                    lock.createStatement().use { it.execute("SELECT id FROM songs WHERE id='$song' FOR UPDATE") }
                    val first = async {
                        when (op) {
                            "anchors" -> client.putAnchors(token, song, 1, anchorJson("m1" to 1.0))
                            "replace" -> client.link(token, song, next)
                            "unlink" -> client.send(HttpMethod.Delete, token, "/api/v1/songs/$song/score")
                            else -> client.saveSections(token, song, body)
                        }
                    }
                    awaitBlocked("%songs%FOR UPDATE%", 1)
                    val second = async { client.saveSections(token, song, body) }
                    awaitBlocked("%songs%FOR UPDATE%", 2)
                    lock.commit()
                    first.await().json(HttpStatusCode.OK)
                    if (op == "unlink") second.await().error(404, "SCORE_LINK_NOT_FOUND")
                    else second.await().error(409, "SCORE_LINK_REV_CONFLICT", 2)
                }
            }
            val result = client.readScore(token, song)
            when (op) {
                "unlink" -> assertEquals(JsonNull, result["link"])
                "replace" -> result.checkLink(next, 2)
                "anchors" -> result.checkLink(id, 2)
                else -> result.checkLink(id, 2, item)
            }
        }
    }

    @Test
    fun `DC-S layout failure and cancellation after link writes roll back both links and score`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = fake)
        val (uid, token) = client.newUser()
        val id = client.newScore(token).str("id")
        val songs = listOf(seedSong(uid), seedSong(uid))
        client.putLayout(token, id, 1, layoutJson(listOf("m1","m2"))).json(HttpStatusCode.OK)
        for (song in songs) {
            client.link(token, song, id).json(HttpStatusCode.OK)
            client.saveSections(token, song, sectionsBody(id, 2, 1, listOf(section("m2")))).json(HttpStatusCode.OK)
            client.putAnchors(token, song, 2, anchorJson("m2" to 2.0)).json(HttpStatusCode.OK)
        }
        val before = songs.map { client.readScore(token, it) }
        val layout = layoutJson(listOf("m1"))
        fun ddl(sql: String) = dataSource.connection.use { conn ->
            conn.createStatement().use { it.execute(sql) }
            conn.commit()
        }
        // 마지막 scores UPDATE에만 가드를 두어 두 링크가 바뀐 뒤의 실패와 취소를 관찰한다.
        ddl("""CREATE FUNCTION dc_guard() RETURNS trigger LANGUAGE plpgsql AS '
            BEGIN
                IF NOT pg_try_advisory_xact_lock(2501) THEN
                    PERFORM pg_advisory_xact_lock(2501);
                    RETURN NEW;
                END IF;
                RAISE EXCEPTION ''dc rollback'';
            END';
            CREATE TRIGGER dc_guard BEFORE UPDATE ON scores FOR EACH ROW EXECUTE FUNCTION dc_guard()""")
        try {
            client.putLayout(token, id, 2, layout).error(500, "INTERNAL_ERROR")
            assertEquals(before, songs.map { client.readScore(token, it) })
            val service = ulevelp.service.ScoreService(db, fake, ulevelp.service.NoteDocService(db), ulevelp.service.NoteFileService(db, fake))
            coroutineScope {
                dataSource.connection.use { lock ->
                    lock.createStatement().use { it.execute("SELECT pg_advisory_xact_lock(2501)") }
                    val job = async {
                        service.putLayout(uid, UUID.fromString(id), 2, Json.parseToJsonElement(layout), emptyMap(), "ready")
                    }
                    awaitBlocked("%UPDATE%scores%", 1)
                    job.cancel()
                    lock.commit()
                    job.join()
                    assertTrue(job.isCancelled)
                }
            }
            assertEquals(before, songs.map { client.readScore(token, it) })
        } finally {
            ddl("DROP TRIGGER dc_guard ON scores; DROP FUNCTION dc_guard()")
        }
    }
}
