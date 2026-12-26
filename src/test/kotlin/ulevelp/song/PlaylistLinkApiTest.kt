package ulevelp.song

import com.zaxxer.hikari.HikariDataSource
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.Database
import org.jetbrains.exposed.sql.deleteAll
import org.jetbrains.exposed.sql.insert
import org.jetbrains.exposed.sql.selectAll
import kotlinx.coroutines.*
import java.time.OffsetDateTime
import ulevelp.service.CategoryService.Companion.insertCategory
import ulevelp.service.PlaylistLinkService
import org.jetbrains.exposed.sql.transactions.transaction
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import ulevelp.db.*
import ulevelp.service.PlaylistItem
import ulevelp.service.YoutubeDataPlaylistClient
import ulevelp.service.YoutubePlaylist
import ulevelp.support.*
import java.util.UUID
import kotlin.test.*

class PlaylistLinkApiTest {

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
                try {
                    dataSource.connection.use { conn ->
                        conn.createStatement().use { stmt ->
                            stmt.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
                        }
                        conn.commit()
                    }
                } finally {
                    dataSource.close()
                }
            }
        }

        private const val PL = "PLtest_0123456789"
    }

    @BeforeEach
    fun clean() {
        transaction(db) {
            StorageTrashTable.deleteAll()
            UsersTable.deleteAll()
        }
    }

    private fun json(res: String): JsonObject = Json.parseToJsonElement(res).jsonObject
    private fun vid(i: Int) = "vid" + i.toString().padStart(8, '0')
    private fun item(i: Int, available: Boolean = true) =
        PlaylistItem(vid(i), if (available) "Song $i" else "Private video", if (available) "Ch $i" else "", available)

    private val fake = FakePlaylistClient()
    private val user = UUID.randomUUID()
    private val token = TestJwt.token(user, email = "u$user@example.com")
    private var time = OffsetDateTime.parse("2026-12-26T00:00:00Z")
    private val path = "/songs/playlist-links"
    private lateinit var http: io.ktor.client.HttpClient

    private fun scenario(block: suspend () -> Unit) = testApplication {
        configureApiTestApp(dbConfig, playlistClient = fake, playlistNow = { time })
        http = client
        api("/me")
        block()
    }

    private suspend fun api(
        route: String, body: String? = null, method: HttpMethod = if (body == null) HttpMethod.Get else HttpMethod.Post,
        status: Int = 200, code: String? = null, auth: String = token
    ): JsonObject {
        val res = http.request("/api/v1$route") {
            this.method = method
            header(HttpHeaders.Authorization, "Bearer $auth")
            if (body != null) {
                contentType(ContentType.Application.Json)
                setBody(body)
            }
        }
        val text = res.bodyAsText()
        assertEquals(status, res.status.value, text)
        if (code != null) assertStandardError(text, status, code)
        if (status < 300 && (route.startsWith(path) || route == "/songs/import-playlist")) {
            assertEquals("no-store", res.headers[HttpHeaders.CacheControl])
        }
        return if (status == 204) buildJsonObject {} else json(text)
    }

    private fun JsonObject.value(key: String) = getValue(key).jsonPrimitive.content
    private fun JsonObject.links() = getValue("links").jsonArray.map { it.jsonObject }
    private fun JsonObject.state() = links().single().value("status")
    private fun set(vararg entries: PlaylistItem, id: String = PL, size: Int = entries.size, complete: Boolean = true) {
        fake.playlists[id] = YoutubePlaylist(id, id, size, entries.toList(), complete)
    }

    private suspend fun connect(id: String = PL, category: String? = null, status: Int = 200, code: String? = null): JsonObject {
        val target = if (category == null) """"newCategory":true""" else """"categoryId":"$category""""
        val result = api("/songs/import-playlist",
            """{"url":"https://youtube.com/playlist?list=$id","keepLinked":true,$target}""", status = status, code = code)
        return if (status == 200) result.getValue("link").jsonObject else result
    }

    private suspend fun sync(force: Boolean = false) = api("$path/sync", """{"force":$force}""")
    private suspend fun walk(vararg expected: Int): JsonObject {
        time = time.plusSeconds(30)
        val before = fake.walks.size
        val result = sync(true)
        assertEquals(before + 1, fake.walks.size)
        assertEquals(expected.map(::vid), fake.responses.last())
        return result
    }

    private fun songs() = transaction(db) {
        SongsTable.selectAll().associate { it[SongsTable.videoId] to it[SongsTable.id] }
    }
    private fun records() = transaction(db) {
        PlaylistLinkItemsTable.selectAll().associate { it[PlaylistLinkItemsTable.videoId] to it[PlaylistLinkItemsTable.lastSeenAt] }
    }
    private fun categories(i: Int): List<String> {
        val id = songs().getValue(vid(i))
        return transaction(db) {
            SongCategoriesTable.selectAll().filter { it[SongCategoriesTable.songId] == id }
                .map { it[SongCategoriesTable.categoryId].toString() }
        }
    }
    private suspend fun remove(i: Int) {
        api("/songs/${songs().getValue(vid(i))}", method = HttpMethod.Delete)
    }
    private fun seed(range: IntRange) = transaction(db) {
        for (i in range) SongsTable.insert {
            it[userId] = user
            it[title] = "Mine $i"
            it[videoId] = vid(i)
        }
    }

    @Test
    fun `T1 T2 T3 T4 T6 T7 T17 중복·이동·삭제·예약 공개와 장기 누락`() = scenario {
        transaction(db) {
            NotionSyncTable.insert {
                it[userId] = user
                it[enabled] = true
            }
        }
        set(item(1), item(2, false))
        val link = connect()
        val cat = link.value("categoryId")
        assertEquals(listOf(link), api(path).links())
        assertEquals(setOf(vid(1)), records().keys)
        assertEquals("0", walk(1, 2).value("imported"))
        set(item(1), item(2))
        assertEquals("1", walk(1, 2).value("imported"))
        assertEquals(listOf(cat), categories(2))
        set(item(1), item(2), item(3), item(3))
        time = time.plusMinutes(2)
        assertEquals("1", sync().value("imported"))
        assertEquals(listOf(cat), categories(3))
        val queued = transaction(db) {
            SyncOutboxTable.selectAll().filter { it[SyncOutboxTable.entity] == "song" && it[SyncOutboxTable.op] == "upsert" }
                .map { it[SyncOutboxTable.entityId] }
        }
        assertEquals(3, queued.size)
        assertEquals(songs().values.toSet(), queued.toSet())
        val other = api("/categories", """{"name":"other"}""", status = 201).getValue("category").jsonObject.value("id")
        api("/songs/${songs()[vid(1)]}", """{"categoryIds":["$other"]}""", HttpMethod.Patch)
        remove(2)
        assertEquals("0", walk(1, 2, 3, 3).value("imported"))
        assertEquals(listOf(other), categories(1))
        assertFalse(vid(2) in songs())
        for (days in listOf(0L, 35L)) {
            set(item(1))
            time = time.plusDays(days)
            walk(1)
            assertEquals(3, records().size)
            assertTrue(vid(3) in songs())
            set(item(1), item(2), item(3))
            assertEquals("0", walk(1, 2, 3).value("imported"))
            assertFalse(vid(2) in songs())
            assertEquals(time, records()[vid(2)])
        }
    }

    @Test
    fun `T5 T19 T21 T24 곡 칸 0이어도 기존 곡 연결 및 한도 재시도`() = scenario {
        seed(1..100)
        set(item(1))
        val cat = connect().value("categoryId")
        set(item(1), item(2))
        time = time.plusMinutes(2)
        val existing = sync()
        assertEquals("0", existing.value("imported"))
        assertEquals("1", existing.value("linked"))
        assertEquals(listOf(cat), categories(2))
        set(item(1), item(2), item(3), item(101))
        time = time.plusMinutes(2)
        val limit = sync()
        assertEquals("limit", limit.state())
        assertEquals("1", limit.links().single().value("pendingCount"))
        assertEquals(listOf(cat), categories(3))
        assertFalse(vid(101) in records())
        time = time.plusMinutes(2)
        sync()
        assertEquals(2, fake.walks.size)
        remove(100)
        time = time.plusMinutes(2)
        assertEquals("ok", sync().state())
        assertEquals(3, fake.walks.size)
        assertEquals(listOf(cat), categories(101))
    }

    private suspend fun concurrentSync() = coroutineScope {
        val before = fake.probes.size
        List(2) { async { sync() } }.awaitAll()
        assertEquals(before + 1, fake.probes.size)
    }

    @Test
    fun `T14 T25 인증과 한도 초기 상태 및 분류 삭제 연쇄`() = scenario {
        assertEquals(HttpStatusCode.Unauthorized, http.get("/api/v1$path").status)
        assertEquals(HttpStatusCode.Unauthorized, http.post("/api/v1$path/sync").status)
        assertEquals(HttpStatusCode.Unauthorized, http.delete("/api/v1$path/${UUID.randomUUID()}").status)
        api("$path/sync", """{"linkId":"invalid"}""", status = 400, code = "INVALID_INPUT")
        api("$path/sync", """{"force":"true"}""", status = 400, code = "INVALID_INPUT")
        seed(1..100)
        set(item(1), item(101), item(102, false))
        val link = connect()
        assertEquals("limit", link.value("status"))
        assertEquals("1", link.value("pendingCount"))
        assertEquals(setOf(vid(1)), records().keys)
        val before = songs()
        api("/categories/${link.value("categoryId")}", method = HttpMethod.Delete)
        assertTrue(api(path).links().isEmpty())
        assertTrue(records().isEmpty())
        assertEquals(before, songs())
    }

    @Test
    fun `T10 T12 자동·강제 간격 및 동시 요청과 24시간 경계`() = scenario {
        set(item(1))
        connect()
        time = time.plusSeconds(29)
        sync(true)
        time = time.plusSeconds(90)
        sync()
        assertTrue(fake.probes.isEmpty())
        time = time.plusSeconds(1)
        concurrentSync()
        assertTrue(fake.walks.isEmpty())
        time = time.plusHours(24).minusMinutes(2)
        sync()
        assertEquals(listOf(PL), fake.walks)
    }

    @Test
    fun `T8 T9 공개 중 차단·재개 경합·공개 전 조회 폐기`() = scenario {
        TestTier.set(db, user, "pro")
        api("/me", """{"shareAutosync":true}""", HttpMethod.Patch)
        api("/community/me/public-name", """{"publicName":"u${user.toString().take(8)}"}""", HttpMethod.Put)
        set(item(1))
        val cat = connect().value("categoryId")
        suspend fun share(on: Boolean) {
            api("/categories/$cat/share", """{"isPublic":$on,"autoSync":$on}""", HttpMethod.Put)
        }
        fun published() = transaction(db) { SharedFolderItemsTable.selectAll().map { it[SharedFolderItemsTable.videoId] } }
        share(true)
        set(item(2), id = "PLnew")
        connect("PLnew", cat, 409, "CATEGORY_AUTO_SHARED")
        set(item(1), item(2))
        time = time.plusMinutes(2)
        assertEquals("shared", sync().state())
        assertTrue(fake.probes.isEmpty() && fake.walks.isEmpty())
        assertEquals(setOf(vid(1)), songs().keys)
        seed(4..4)
        api("/songs/${songs()[vid(4)]}", """{"title":"edited"}""", HttpMethod.Patch)
        assertEquals(listOf(vid(1)), published())
        share(false)
        concurrentSync()
        assertEquals(listOf(cat), categories(2))
        set(item(1), item(2), item(3))
        time = time.plusMinutes(2)
        fake.beforeReturn = {
            share(true)
            assertEquals("shared", sync().state())
            share(false)
        }
        assertEquals("0", sync().value("imported"))
        assertFalse(vid(3) in songs() || vid(3) in records())
        fake.beforeReturn = {}
        assertEquals("1", sync().value("imported"))
        assertEquals(3, fake.walks.size)
        set(item(4))
        time = time.plusMinutes(2)
        fake.beforeReturn = { share(true) }
        assertEquals("shared", sync().state())
        assertTrue(categories(4).isEmpty())
        assertFalse(vid(4) in records())
    }

    @Test
    fun `T11 T18 조회 중 해제와 재연결은 늦은 결과를 폐기`() = scenario {
        set(item(1))
        var link = connect()
        for (reconnect in listOf(true, false)) {
            val old = link
            time = time.plusMinutes(2)
            set(item(1), item(2))
            fake.beforeReturn = {
                api("$path/${old.value("id")}", method = HttpMethod.Delete, status = 204)
                assertTrue(records().isEmpty())
                if (reconnect) {
                    val category = api("/categories", """{"name":"new"}""", status = 201)
                        .getValue("category").jsonObject.value("id")
                    set(item(1))
                    link = connect(category = category)
                    assertNotEquals(old.value("id"), link.value("id"))
                }
            }
            assertEquals("0", sync().value("imported"))
            assertEquals(listOf(vid(1), vid(2)), fake.responses.last())
            assertEquals(setOf(vid(1)), songs().keys)
            assertEquals(2, categories(1).size)
        }
        assertTrue(api(path).links().isEmpty())
    }

    @Test
    fun `T13 T20 오류 격리와 실패 후 같은 개수 복구`() = scenario {
        for (id in listOf("PL1", "PL2")) {
            set(item(1), id = id)
            connect(id)
            time = time.plusSeconds(1)
        }
        val before = api(path).links().map { it.value("lastCheckedAt") }
        val history = records()
        time = time.plusMinutes(2)
        fake.error = YoutubeDataPlaylistClient.youtubeApiError()
        val failed = sync().links()
        assertEquals(listOf("error", "error"), failed.map { it.value("status") })
        assertEquals(before, failed.map { it.value("lastCheckedAt") })
        assertEquals(history, records())
        assertEquals(listOf("PL1","PL2"), fake.probes.single())
        assertTrue(fake.walks.isEmpty())
        fake.error = null
        set(item(2), id = "PL2")
        fake.beforeReturn = { if (it == "PL1") throw YoutubeDataPlaylistClient.youtubeApiError() }
        time = time.plusMinutes(2)
        val result = sync()
        assertEquals("1", result.value("imported"))
        assertEquals(listOf("error", "ok"), result.links().map { it.value("status") })
        assertEquals(2, fake.walks.size)
        fake.beforeReturn = { throw YoutubeDataPlaylistClient.playlistNotFound() }
        time = time.plusMinutes(2)
        assertEquals("not_found", sync().links().first().value("status"))
        assertEquals(3, fake.walks.size)
        fake.playlists.remove("PL1")
        set(id = "PL2", size = 2001)
        time = time.plusMinutes(2)
        assertEquals(listOf("not_found", "too_large"), sync().links().map { it.value("status") })
        assertEquals(3, fake.walks.size)
        fake.beforeReturn = {}
        set(item(3), id = "PL2", complete = false)
        time = time.plusMinutes(2)
        assertEquals("error", sync().links().last().value("status"))
        assertEquals(4, fake.walks.size)
        assertFalse(vid(3) in songs())
    }

    @Test
    fun `T14 T25 소유권·오류 표·원자성·연결 초기값`() = scenario {
        TestTier.setRole(db, user, "owner")
        set(item(1), complete = false)
        connect(status = 400, code = "PLAYLIST_TOO_LARGE")
        set(item(1), size = 2001)
        connect(status = 400, code = "PLAYLIST_TOO_LARGE")
        assertTrue(songs().isEmpty() && records().isEmpty())
        assertTrue(transaction(db) { CategoriesTable.selectAll().empty() })
        set(item(1))
        val link = connect()
        val id = link.value("id")
        val cat = link.value("categoryId")
        assertEquals("ok", link.value("status"))
        assertEquals("0", link.value("pendingCount"))
        assertEquals(time.toInstant().toString(), link.value("lastCheckedAt"))
        transaction(db) {
            val row = PlaylistLinksTable.selectAll().single()
            assertEquals(time, row[PlaylistLinksTable.lastProbedAt])
            assertEquals(time, row[PlaylistLinksTable.lastWalkedAt])
            assertEquals(1, row[PlaylistLinksTable.lastItemCount])
            assertFalse(row[PlaylistLinksTable.needsWalk])
            assertNull(row[PlaylistLinksTable.claimId])
            assertNull(row[PlaylistLinksTable.lastStartedAt])
        }
        val other = UUID.randomUUID()
        val b = TestJwt.token(other, email = "u$other@example.com")
        assertTrue(api(path, auth = b).links().isEmpty())
        for ((who, target) in listOf(b to id, token to UUID.randomUUID().toString())) {
            api("$path/sync", """{"linkId":"$target"}""", status = 404, code = "NOT_FOUND", auth = who)
            api("$path/$target", method = HttpMethod.Delete, status = 404, code = "NOT_FOUND", auth = who)
        }
        assertTrue(fake.probes.isEmpty())
        set(item(2))
        connect(status = 409, code = "PLAYLIST_ALREADY_LINKED")
        connect(category = cat, status = 409, code = "PLAYLIST_ALREADY_LINKED")
        set(item(2), id = "PL2")
        connect("PL2", cat, 409, "CATEGORY_ALREADY_LINKED")
        assertEquals(setOf(vid(1)), songs().keys)
        for (i in 2..10) {
            set(item(1), id = "PL$i")
            connect("PL$i")
        }
        set(item(2), id = "PL11")
        connect("PL11", status = 403, code = "PLAYLIST_LINK_LIMIT_EXCEEDED")
        assertEquals(10, api(path).links().size)
        assertEquals(10L, transaction(db) { CategoriesTable.selectAll().count() })
        fake.error = YoutubeDataPlaylistClient.youtubeUnavailable()
        connect("PL11", status = 503, code = "YOUTUBE_UNAVAILABLE")
        time = time.plusMinutes(2)
        val states = api("$path/sync", """{"linkId":"$id"}""").links()
        assertEquals(1, states.count { it.value("status") == "error" })
        assertEquals(listOf(PL), fake.probes.single())
        assertEquals(setOf(vid(1)), songs().keys)
    }

    @Test
    fun `T22 시간 초과와 미착수 순서 보장`() = scenario {
        val ids = listOf("PL1","PL2","PL3")
        for (id in ids) {
            set(item(1), id = id)
            connect(id)
            set(item(2), id = id)
        }
        val service = PlaylistLinkService(db, fake, { time }, budgetMs = 750)
        fake.beforeReturn = { if (it != "PL1") awaitCancellation() }
        time = time.plusMinutes(2)
        val result = service.sync(user, null, true)
        assertEquals(1, result.imported)
        assertEquals(listOf("ok", "error", "ok"), result.links.map { it.status })
        assertEquals(ids.take(2), fake.walks)
        assertTrue(vid(2) in songs())
        assertNull(transaction(db) { PlaylistLinksTable.selectAll().single {
            it[PlaylistLinksTable.playlistId] == "PL3"
        }[PlaylistLinksTable.lastProbedAt] })
        fake.beforeReturn = { awaitCancellation() }
        fake.walks.clear()
        repeat(3) {
            time = time.plusMinutes(2)
            service.sync(user, null, true)
        }
        assertEquals("PL3", fake.walks.first())
        assertEquals(3, fake.walks.size)
        assertEquals(ids.toSet(), fake.walks.toSet())
    }

    @Test
    fun `T23 요청 취소는 오류 상태로 바꾸지 않는다`() = scenario {
        set(item(1))
        connect()
        time = time.plusMinutes(2)
        val entered = CompletableDeferred<Unit>()
        fake.beforeReturn = {
            entered.complete(Unit)
            awaitCancellation()
        }
        coroutineScope {
            val job = async { PlaylistLinkService(db, fake, { time }).sync(user, null, true) }
            withTimeout(5000) { entered.await() }
            job.cancel()
            assertFailsWith<CancellationException> { job.await() }
        }
        assertEquals("ok", api(path).state())
        assertEquals(1, fake.walks.size)
        time = time.plusMinutes(2)
        fake.beforeReturn = { throw CancellationException("cancelled upstream") }
        assertFailsWith<CancellationException> { PlaylistLinkService(db, fake, { time }).sync(user, null, true) }
        assertEquals("ok", api(path).state())
        assertEquals(2, fake.walks.size)
    }

    private val expiry get() = PlaylistLinkService(db, fake, { time })
    private fun misses() = transaction(db) {
        PlaylistLinkItemsTable.selectAll().single()[PlaylistLinkItemsTable.misses].toInt()
    }

    private suspend fun day() {
        time = time.plusDays(1)
        expiry.refreshExpiring()
        expiry.expireStale()
    }

    @Test
    fun `E1 마지막 관측 후 28일에 누락 기록만 삭제`() = scenario {
        set(item(1), item(2))
        connect()
        val before = songs()
        time = time.plusDays(20)
        walk(1, 2)
        set(item(2, false))
        repeat(27) { day() }
        assertTrue(vid(1) in records())
        day()
        assertEquals(9, fake.walks.size)
        assertEquals(mapOf(vid(2) to time), records())
        assertEquals(before, songs())
        assertEquals("ok", api(path).state())
    }

    @Test
    fun `E2 일시 누락 후 돌아와도 지운 곡은 복원하지 않는다`() = scenario {
        set(item(1))
        connect()
        remove(1)
        set()
        repeat(21) { day() }
        assertEquals(1, misses())
        set(item(1))
        day()
        assertEquals(2, fake.walks.size)
        assertEquals(0, misses())
        assertEquals(time, records()[vid(1)])
        walk(1)
        assertTrue(songs().isEmpty())
    }

    @Test
    fun `E3 27일째부터 두 번 누락되면 연결 전체 만료`() = scenario {
        set(item(1), item(2))
        connect()
        set(item(2), complete = false)
        repeat(26) { day() }
        set(item(2))
        day()
        assertEquals(7, fake.walks.size)
        assertEquals(2, records().size)
        day()
        assertEquals("true", api(path).links().single().value("expired"))
        assertTrue(records().isEmpty())
    }

    @Test
    fun `E4 28일 실패하면 곡과 분류만 유지`() = scenario {
        set(item(1))
        val cat = connect().value("categoryId")
        val before = songs()
        fake.playlists.clear()
        repeat(27) { day() }
        assertEquals("ok", api(path).state())
        day()
        assertEquals(8, fake.probes.size)
        assertEquals("not_found", api(path).state())
        assertTrue(records().isEmpty())
        assertEquals(before, songs())
        assertEquals(listOf(cat), categories(1))
        transaction(db) {
            val row = PlaylistLinksTable.selectAll().single()
            assertEquals(time, row[PlaylistLinksTable.expiredAt])
            assertEquals(0, row[PlaylistLinksTable.lastItemCount])
            assertEquals(0, row[PlaylistLinksTable.pendingCount])
            assertFalse(row[PlaylistLinksTable.needsWalk])
            assertNull(row[PlaylistLinksTable.lastProbedAt])
            assertNull(row[PlaylistLinksTable.claimId])
        }
    }

    @Test
    fun `E5 40일 공개 중에도 연결 기록만 갱신`() = scenario {
        TestTier.set(db, user, "pro")
        api("/me", """{"shareAutosync":true}""", HttpMethod.Patch)
        api("/community/me/public-name", """{"publicName":"u${user.toString().take(8)}"}""", HttpMethod.Put)
        set(item(1))
        val cat = connect().value("categoryId")
        api("/categories/$cat/share", """{"isPublic":true,"autoSync":true}""", HttpMethod.Put)
        assertEquals("shared", sync().state())
        val start = time
        set(item(1), item(2))
        repeat(40) { day() }
        assertEquals(listOf(PL), fake.walks)
        assertEquals(mapOf(vid(1) to start.plusDays(21)), records())
        assertEquals("shared", api(path).state())
        assertEquals(setOf(vid(1)), songs().keys)
        assertEquals(listOf(vid(1)), transaction(db) {
            SharedFolderItemsTable.selectAll().map { it[SharedFolderItemsTable.videoId] }
        })
    }

    @Test
    fun `E6 동시 실행 및 같은 날 재실행에서 누락 한 번만 반영`() = scenario {
        set(item(1))
        connect()
        set()
        time = time.plusDays(21)
        coroutineScope { List(2) { async { expiry.refreshExpiring() } }.awaitAll() }
        assertEquals(0, expiry.refreshExpiring().due)
        assertEquals(1, misses())
        assertEquals(1, fake.walks.size)
    }

    @Test
    fun `E7 새 영상은 다음 앱 확인에서만 추가`() = scenario {
        set(item(1))
        connect()
        set(item(1), item(2))
        repeat(21) { day() }
        assertEquals(listOf(PL), fake.walks)
        assertEquals(setOf(vid(1)), songs().keys)
        assertEquals(2, transaction(db) { PlaylistLinksTable.selectAll().single()[PlaylistLinksTable.lastItemCount] })
        assertEquals("1", sync().value("imported"))
        assertEquals(setOf(vid(1), vid(2)), songs().keys)
    }

    @Test
    fun `E8 읽는 중 앱에서 관측한 영상은 누락 제외`() = scenario {
        set(item(1))
        connect()
        set()
        time = time.plusDays(21)
        fake.beforeReturn = {
            fake.beforeReturn = {}
            set(item(1))
            walk(1)
        }
        assertEquals(1, expiry.refreshExpiring().refreshed)
        assertEquals(2, fake.walks.size)
        assertEquals(0, misses())
        assertEquals(time, records()[vid(1)])
    }

    @Test
    fun `E9 앱 조회 중 만료되면 결과 폐기`() = scenario {
        set(item(1))
        connect()
        time = time.plusDays(28)
        set(item(2))
        fake.beforeReturn = { assertEquals(1, expiry.expireStale().expired) }
        assertEquals("0", sync().value("imported"))
        assertEquals(setOf(vid(1)), songs().keys)
        assertTrue(records().isEmpty())
    }

    @Test
    fun `E10 키 없음과 502 및 시간 초과 모두 삭제 실행`() = scenario {
        TestTier.setRole(db, user, "owner")
        for (i in 1..3) {
            val id = "PL$i"
            set(item(i), id = id)
            connect(id)
            time = time.plusDays(28)
            val service = if (i == 1) PlaylistLinkService(db, YoutubeDataPlaylistClient(apiKey = null), { time }) else expiry
            if (i == 2) fake.error = YoutubeDataPlaylistClient.youtubeApiError()
            if (i == 3) fake.beforeReturn = { awaitCancellation() }
            assertEquals(1, service.refreshExpiring(if (i == 3) 1000 else 80000).failed)
            fake.error = null
            assertEquals(1, service.expireStale().expired)
            assertTrue(records().isEmpty())
        }
        assertEquals(listOf("PL3"), fake.walks)
    }

    @Test
    fun `E11 100개 상한 뒤 미시도 연결 우선`() = scenario {
        transaction(db) {
            for (i in 1..101) {
                val category = insertCategory(user, "c$i")
                PlaylistLinksTable.insert {
                    it[userId] = user
                    it[playlistId] = "PL$i"
                    it[categoryId] = category
                    it[lastWalkedAt] = time.minusDays(21).plusSeconds(i.toLong() - 101)
                    it[lastItemCount] = 1
                }
            }
        }
        val result = expiry.refreshExpiring()
        assertEquals(101, result.due)
        assertEquals(100, result.failed)
        assertEquals(listOf(50, 50), fake.probes.map { it.size })
        assertFalse("PL101" in fake.probes.flatten())
        day()
        assertEquals("PL101", fake.probes[2].first())
    }

    @Test
    fun `E11 예산으로 시작하지 못한 연결은 다음 날 먼저 읽는다`() = scenario {
        val ids = listOf("PL1", "PL2", "PL3")
        for (id in ids) {
            set(item(1), id = id)
            connect(id)
            time = time.plusMinutes(1)
        }
        time = time.plusDays(21)
        fake.beforeReturn = { awaitCancellation() }
        val results = List(3) {
            expiry.refreshExpiring(1000).also { time = time.plusDays(1) }
        }
        assertEquals(ids, fake.walks)
        assertEquals(listOf(3, 3, 3), results.map { it.due })
        assertEquals(listOf(1, 1, 1), results.map { it.failed })
        // 개수 확인이 실패하면 배치 전체를 시도한 것으로 남겨 앞자리를 독점하지 않는다.
        fake.error = YoutubeDataPlaylistClient.youtubeApiError()
        assertEquals(3, expiry.refreshExpiring().failed)
        assertEquals(0, expiry.refreshExpiring().due)
        assertEquals(ids, fake.walks)
    }

    @Test
    fun `E12 만료 안내와 제한 및 다시 연결 롤백`() = scenario {
        TestTier.setRole(db, user, "owner")
        set(item(1))
        val old = connect()
        val id = old.value("id")
        time = time.plusDays(28)
        expiry.expireStale()
        assertEquals("not_found", sync().state())
        assertEquals("not_found", api("$path/sync", """{"linkId":"$id"}""").state())
        assertTrue(fake.probes.isEmpty() && fake.walks.isEmpty())
        connect(status = 409, code = "CONFLICT")
        assertEquals(id, api(path).links().single().value("id"))
        for (i in 2..11) {
            set(item(1), id = "PL$i")
            connect("PL$i")
        }
        assertEquals(11, api(path).links().size)
        api("$path/" + api(path).links().first { it.value("playlistId") == "PL2" }.value("id"),
            method = HttpMethod.Delete, status = 204)
        remove(1)
        val linked = connect(category = old.value("categoryId"))
        assertNotEquals(id, linked.value("id"))
        assertEquals("false", linked.value("expired"))
        assertEquals(10, api(path).links().size)
        assertEquals(setOf(vid(1)), songs().keys)
        time = time.plusDays(28)
        expiry.expireStale()
        api("$path/" + linked.value("id"), method = HttpMethod.Delete, status = 204)
        assertEquals(9, api(path).links().size)
    }

    @Test
    fun `E13 외부 취소 전파`() = scenario {
        set(item(1))
        connect()
        time = time.plusDays(21)
        fake.beforeReturn = { throw CancellationException("cancelled upstream") }
        assertFailsWith<CancellationException> { expiry.refreshExpiring() }
        assertEquals(1, fake.walks.size)
        assertEquals(time.minusDays(21), records()[vid(1)])
    }

    @Test
    fun `E14 매일 앱이 확인하면 다시 읽지 않음`() = scenario {
        set(item(1))
        connect()
        repeat(30) {
            time = time.plusDays(1)
            sync()
            assertEquals(0, expiry.refreshExpiring().due)
            assertEquals(0, expiry.expireStale().expired)
        }
        assertEquals(30, fake.walks.size)
        assertEquals(time, records()[vid(1)])
    }
}
