package ulevelp.song

import com.zaxxer.hikari.HikariDataSource
import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.transactions.transaction
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import ulevelp.auth.CronOidcVerifier
import ulevelp.db.*
import ulevelp.db.isolatedMigrationTestConfig
import ulevelp.db.DatabaseConfig
import ulevelp.module
import ulevelp.service.*
import ulevelp.service.CategoryService.Companion.insertCategory
import ulevelp.support.*
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * LB-1 `POST /api/v1/songs/batch` (LB_구현명세 §1.4 A, 테스트 T1-2~T1-6). YouTube는 가짜 클라이언트
 */
class SongBatchApiTest {
    companion object {
        private const val BATCH = "/api/v1/songs/batch"
        private lateinit var dataSource: HikariDataSource
        private lateinit var db: Database
        private lateinit var config: DatabaseConfig

        @JvmStatic
        @BeforeAll
        fun setUp() {
            config = isolatedMigrationTestConfig()
            dataSource = DatabaseFactory.createDataSource(config)
            DatabaseFactory.migrate(dataSource)
            db = DatabaseFactory.connect(dataSource)
        }

        @JvmStatic
        @AfterAll
        fun tearDown() {
            if (::dataSource.isInitialized) dataSource.close()
        }
    }

    @BeforeEach
    fun clean() {
        transaction(db) {
            VideoTitlesTable.deleteAll()
            StorageTrashTable.deleteAll()
            UsersTable.deleteAll()
        }
    }

    /** 가짜 `videos.list`. [fail]이면 YouTube 오류, 아니면 [meta]에 있는 것만 돌려준다 */
    private class FakeChannelClient(
        @Volatile var fail: Boolean = false,
        var meta: Map<String, YoutubeVideoMetadata> = emptyMap()
    ) : YoutubeChannelClient {
        val batches = CopyOnWriteArrayList<List<String>>()
        override suspend fun resolveChannel(lookup: YoutubeChannelLookup): YoutubeChannelMetadata? = null
        override suspend fun scanChannelOnDemand(channelId: String, uploadsPlaylistId: String, keywords: List<String>, uploadsMaxPages: Int) =
            YoutubeChannelScan(emptyList(), 0, 0, false)
        override suspend fun fetchVideos(videoIds: List<String>): Map<String, YoutubeVideoMetadata> {
            batches += videoIds
            if (fail) throw YoutubeDataPlaylistClient.youtubeApiError()
            return meta.filterKeys { it in videoIds }
        }
    }

    private fun ApplicationTestBuilder.app(youtube: YoutubeChannelClient = FakeChannelClient(fail = true), meta: FakeVideoMetaClient = FakeVideoMetaClient()) {
        application {
            module(
                dbConfig = config.copy(runMigrations = false),
                authConfig = TestJwt.authConfig,
                allowedOrigins = emptyList(),
                videoMetaClient = meta,
                playlistClient = FakePlaylistClient(),
                storageClient = null,
                cryptoService = TestCrypto.service,
                cronOidcVerifier = CronOidcVerifier(TestCronJwt.cronConfig),
                youtubeChannelClient = youtube
            )
        }
    }

    private data class User(val id: UUID, val token: String)

    private suspend fun HttpClient.user(tier: String? = null): User {
        val id = UUID.randomUUID()
        val token = TestJwt.token(id, email = "$id@example.test")
        assertEquals(HttpStatusCode.OK, get("/api/v1/me") { bearerAuth(token) }.status)
        if (tier != null) TestTier.set(db, id, tier)
        return User(id, token)
    }

    private suspend fun HttpClient.batch(user: User, payload: String): HttpResponse =
        post(BATCH) {
            bearerAuth(user.token)
            contentType(ContentType.Application.Json)
            setBody(payload)
        }

    private suspend fun HttpResponse.ok(): JsonObject {
        val body = bodyAsText()
        assertEquals(HttpStatusCode.OK, status, body)
        return Json.parseToJsonElement(body).jsonObject
    }

    private fun vid(i: Int) = "lb1" + i.toString().padStart(8, '0')
    private fun ids(vararg n: Int) = n.joinToString(",", "[", "]") { "\"${vid(it)}\"" }
    private fun JsonObject.int(key: String) = getValue(key).jsonPrimitive.int

    private fun songRows(userId: UUID) = transaction(db) {
        SongsTable.selectAll().where { SongsTable.userId eq userId }.associate { it[SongsTable.videoId]!! to it }
    }

    private fun linkedVideos(userId: UUID, categoryId: UUID): Set<String> = transaction(db) {
        SongCategoriesTable.join(SongsTable, JoinType.INNER, SongCategoriesTable.songId, SongsTable.id)
            .select(SongsTable.videoId)
            .where { (SongCategoriesTable.userId eq userId) and (SongCategoriesTable.categoryId eq categoryId) }
            .mapNotNull { it[SongsTable.videoId] }
            .toSet()
    }

    private fun seedSongs(userId: UUID, range: IntRange) = transaction(db) {
        SongsTable.batchInsert(range) { i ->
            this[SongsTable.userId] = userId
            this[SongsTable.videoId] = vid(i)
            this[SongsTable.title] = "Seed $i"
        }
    }

    @Test
    fun `T1-2 신규 3곡과 기존 1곡을 분류에 넣으면 곡 칸은 3만 쓰고 기존 곡도 분류에 연결된다`() = testApplication {
        app()
        val u = client.user()
        seedSongs(u.id, 1..1)
        val categoryId = transaction(db) { insertCategory(u.id, "Smart") }

        val res = client.batch(u, """{"videoIds":${ids(1, 2, 3, 4, 2)},"categoryId":"$categoryId"}""").ok()

        assertEquals(categoryId.toString(), res.getValue("categoryId").jsonPrimitive.content)
        assertEquals(false, res.getValue("categoryCreated").jsonPrimitive.boolean)
        assertEquals(3, res.int("imported"))
        assertEquals(1, res.int("alreadyInLibrary"))
        assertEquals(0, res.int("skippedLimit"))
        val songs = res.getValue("songs").jsonArray.map { it.jsonObject }
        assertEquals(listOf(vid(1), vid(2), vid(3), vid(4)), songs.map { it.getValue("videoId").jsonPrimitive.content })
        assertTrue(songs.all { s -> s.getValue("categoryIds").jsonArray.any { it.jsonPrimitive.content == categoryId.toString() } })

        assertEquals(4, songRows(u.id).size)
        assertEquals(setOf(vid(1), vid(2), vid(3), vid(4)), linkedVideos(u.id, categoryId))
        assertEquals("Seed 1", songRows(u.id).getValue(vid(1))[SongsTable.title], "기존 곡 제목은 바뀌지 않는다")
        val me = Json.parseToJsonElement(client.get("/api/v1/me") { bearerAuth(u.token) }.bodyAsText()).jsonObject
        assertEquals(4, me.getValue("usage").jsonObject.int("songs"))
    }

    @Test
    fun `T1-3 남은 곡 칸이 2일 때 신규 4곡은 2곡만 등록하고 2곡은 건너뛴다`() = testApplication {
        app()
        val u = client.user()
        seedSongs(u.id, 1..98) // 무료 100곡 중 98
        val res = client.batch(u, """{"videoIds":${ids(201, 202, 203, 204)}}""").ok()

        assertEquals(JsonNull, res.getValue("categoryId"))
        assertEquals(2, res.int("imported"))
        assertEquals(0, res.int("alreadyInLibrary"))
        assertEquals(2, res.int("skippedLimit"))
        val rows = songRows(u.id)
        assertEquals(100, rows.size)
        assertTrue(vid(201) in rows && vid(202) in rows, "요청 순서대로 앞 곡부터 등록")
    }

    @Test
    fun `T1-4 새 분류 칸이 없으면 403 CATEGORY_LIMIT_EXCEEDED이고 곡은 하나도 등록하지 않는다`() = testApplication {
        val meta = FakeVideoMetaClient()
        app(meta = meta)
        val u = client.user()
        transaction(db) { repeat(5) { insertCategory(u.id, "Cat $it") } } // 무료 5개 가득

        val res = client.batch(u, """{"videoIds":${ids(1, 2)},"newCategory":true,"categoryName":"New"}""")
        assertEquals(HttpStatusCode.Forbidden, res.status)
        assertStandardError(res.bodyAsText(), 403, "CATEGORY_LIMIT_EXCEEDED")
        assertTrue(songRows(u.id).isEmpty())
        assertTrue(meta.calls.isEmpty(), "분류 칸이 없으면 외부 메타 조회도 하지 않는다")
    }

    @Test
    fun `T1-4b 새 분류 생성 후 일괄 등록, 이름 중복은 409`() = testApplication {
        app()
        val u = client.user()
        val res = client.batch(u, """{"videoIds":${ids(1)},"newCategory":true,"categoryName":"  Paste  "}""").ok()
        assertEquals(true, res.getValue("categoryCreated").jsonPrimitive.boolean)
        val categoryId = UUID.fromString(res.getValue("categoryId").jsonPrimitive.content)
        assertEquals("Paste", transaction(db) { CategoriesTable.selectAll().where { CategoriesTable.id eq categoryId }.single()[CategoriesTable.name] })
        assertEquals(setOf(vid(1)), linkedVideos(u.id, categoryId))

        val dup = client.batch(u, """{"videoIds":${ids(2)},"newCategory":true,"categoryName":"paste"}""")
        assertStandardError(dup.bodyAsText(), 409, "CONFLICT")
        assertNull(songRows(u.id)[vid(2)])
    }

    @Test
    fun `T1-5 입력 검증 - 0개·51개·잘못된 id·분류 동시 지정·이름 없음·남의 분류`() = testApplication {
        app()
        val u = client.user()
        val other = client.user()
        val otherCategory = transaction(db) { insertCategory(other.id, "Theirs") }
        val fiftyOne = (1..51).joinToString(",", "[", "]") { "\"${vid(it)}\"" }
        val bad = listOf(
            """{"videoIds":[]}""",
            """{"videoIds":$fiftyOne}""",
            """{"videoIds":["short"]}""",
            """{"videoIds":[123]}""",
            """{}""",
            """{"videoIds":${ids(1)},"categoryId":"${UUID.randomUUID()}","newCategory":true,"categoryName":"X"}""",
            """{"videoIds":${ids(1)},"newCategory":true}""",
            """{"videoIds":${ids(1)},"newCategory":true,"categoryName":"   "}""",
            """{"videoIds":${ids(1)},"newCategory":true,"categoryName":"${"가".repeat(21)}"}""",
            """{"videoIds":${ids(1)},"categoryId":"${UUID.randomUUID()}","categoryName":"X"}""",
            """{"videoIds":${ids(1)},"categoryId":"not-a-uuid"}"""
        )
        for (payload in bad) {
            val res = client.batch(u, payload)
            assertStandardError(res.bodyAsText(), 400, "INVALID_INPUT")
        }
        val foreign = client.batch(u, """{"videoIds":${ids(1)},"categoryId":"$otherCategory"}""")
        assertStandardError(foreign.bodyAsText(), 404, "NOT_FOUND")
        assertTrue(songRows(u.id).isEmpty())

        val anon = client.post(BATCH) { contentType(ContentType.Application.Json); setBody("""{"videoIds":${ids(1)}}""") }
        assertStandardError(anon.bodyAsText(), 401, "UNAUTHORIZED")
    }

    @Test
    fun `T1-6 videos list 실패 시 oEmbed로 제목·채널을 채워 등록한다`() = testApplication {
        val youtube = FakeChannelClient(fail = true)
        val meta = FakeVideoMetaClient(VideoMeta("oEmbed Title", "oEmbed Channel"))
        app(youtube, meta)
        val u = client.user()
        val res = client.batch(u, """{"videoIds":${ids(1, 2)}}""").ok()
        assertEquals(2, res.int("imported"))
        assertEquals(1, youtube.batches.size, "50개 이하는 videos.list 한 번")
        assertEquals(setOf(vid(1), vid(2)), meta.calls.toSet())
        val rows = songRows(u.id)
        assertEquals("oEmbed Title", rows.getValue(vid(1))[SongsTable.title])
        assertEquals("", rows.getValue(vid(1))[SongsTable.artist])
        assertEquals("youtube", rows.getValue(vid(1))[SongsTable.titleSource])
        assertEquals(true, rows.getValue(vid(1))[SongsTable.artistConfirmed])
        val cached = transaction(db) { VideoTitlesTable.selectAll().where { VideoTitlesTable.videoId eq vid(1) }.single() }
        assertEquals("oEmbed Title", cached[VideoTitlesTable.title])
        assertEquals("oEmbed Channel", cached[VideoTitlesTable.author])
    }

    @Test
    fun `T1-6b videos list 성공 항목은 oEmbed를 부르지 않고, 누락·둘 다 실패는 제목 없음으로 등록한다`() = testApplication {
        val youtube = FakeChannelClient(meta = mapOf(vid(1) to YoutubeVideoMetadata("Data Title", "Data Channel", true)))
        val meta = FakeVideoMetaClient(null)
        app(youtube, meta)
        val u = client.user()
        val res = client.batch(u, """{"videoIds":${ids(1, 2)}}""").ok()
        assertEquals(2, res.int("imported"))
        assertEquals(listOf(vid(2)), meta.calls.toList())
        val rows = songRows(u.id)
        assertEquals("Data Title", rows.getValue(vid(1))[SongsTable.title])
        assertEquals("", rows.getValue(vid(1))[SongsTable.artist])
        val channel = transaction(db) {
            VideoTitlesTable.selectAll().where { VideoTitlesTable.videoId eq vid(1) }.single()[VideoTitlesTable.author]
        }
        assertEquals("Data Channel", channel)
        assertEquals(SongService.UNTITLED, rows.getValue(vid(2))[SongsTable.title])
        assertEquals("", rows.getValue(vid(2))[SongsTable.artist])
    }
}
