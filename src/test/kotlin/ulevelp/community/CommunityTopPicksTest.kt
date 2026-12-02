package ulevelp.community

import com.zaxxer.hikari.HikariDataSource
import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.transactions.transaction
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import ulevelp.auth.CronOidcVerifier
import ulevelp.db.*
import ulevelp.db.DatabaseConfig
import ulevelp.module
import ulevelp.service.CommunityService
import ulevelp.service.CategoryService.Companion.insertCategory
import ulevelp.service.TopPickDto
import ulevelp.support.*
import java.math.BigDecimal
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlin.test.*

/** CV-4 '담기 Top 5' 집계 (개발산출물/명세/CV-4_구현명세.md §2.3·§4.1, CV4-T1~T9) */
class CommunityTopPicksTest {
    companion object {
        private const val HOME = "/api/v1/curation/home"
        private const val PICK = "/api/v1/community/songs/pick"
        private val KST: ZoneId = ZoneId.of("Asia/Seoul")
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

    /** DB가 마이크로초까지만 저장하므로 경계 비교가 흔들리지 않게 초 단위로 자른 기준 시각 */
    private val now: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.SECONDS)
    private val service = CommunityService(db, FakeVideoMetaClient())

    @BeforeEach
    fun clean() {
        transaction(db) {
            CommunitySongPickLogsTable.deleteAll()
            SharedFoldersTable.deleteAll()
            VideoTitlesTable.deleteAll()
            UsersTable.deleteAll()
        }
    }

    @Test
    fun cv4T1_ordersByCountThenLatestThenVideoId() {
        val videos = (1..5).map(::videoId)
        folder("curated", videos = videos)
        repeat(3) { log(videos[0], now.minusDays(1)) }
        log(videos[1], now.minusDays(2)); log(videos[1], now.minusHours(1))
        log(videos[2], now.minusDays(2)); log(videos[2], now.minusHours(2))
        log(videos[4], now.minusHours(3))
        log(videos[3], now.minusHours(3))

        val top = topPicks()
        assertEquals(videos, top.map { it.item.videoId })
        assertEquals(listOf(1, 2, 3, 4, 5), top.map { it.rank })
        assertEquals(listOf(3, 2, 2, 1, 1), top.map { it.pickCount })
    }

    @Test
    fun cv4T2_thirtyDayBoundaryIsInclusive() {
        val inside = videoId(1)
        val outside = videoId(2)
        folder("curated", videos = listOf(inside, outside))
        log(inside, now.minusDays(30))
        repeat(3) { log(outside, now.minusDays(30).minusSeconds(1)) }

        assertEquals(listOf(inside), topPicks().map { it.item.videoId })
    }

    @Test
    fun cv4T3_unavailableVideoIsSkippedAndSixthRisesToFillFive() {
        val videos = (1..6).map(::videoId)
        folder("curated", videos = videos)
        seedVideo(videos[0], available = false)
        videos.forEachIndexed { index, video -> repeat(6 - index) { log(video, now.minusHours(1)) } }

        val top = topPicks()
        assertEquals(videos.drop(1), top.map { it.item.videoId })
        assertEquals(listOf(5, 4, 3, 2, 1), top.map { it.pickCount })
    }

    @Test
    fun cv4T4_onlyVideosInVisibleFoldersQualify() = testApplication {
        configureApp()
        val paid = client.user("pro")
        val free = client.user()
        val (hiddenVideo, privateVideo, freeVideo, futureVideo, orphanVideo, paidVideo) = (1..6).map(::videoId)
        folder("curated", hidden = true, videos = listOf(hiddenVideo))
        folder("curated", visible = false, videos = listOf(privateVideo))
        folder("user", owner = free.id, videos = listOf(freeVideo))
        folder("monthly_pick", month = thisMonth().plusMonths(1), videos = listOf(futureVideo))
        folder("user", owner = paid.id, videos = listOf(paidVideo))
        listOf(hiddenVideo, privateVideo, freeVideo, futureVideo, orphanVideo).forEach { video ->
            repeat(3) { log(video, now.minusHours(1)) }
        }
        log(paidVideo, now.minusHours(1))

        val top = topPicks()
        assertEquals(listOf(paidVideo), top.map { it.item.videoId })
        assertEquals("user_folder", top.single().sourceKind)
    }

    @Test
    fun cv4T5_representativeSourcePrefersMonthlyThenCuratedThenUser() = testApplication {
        configureApp()
        val paid = client.user("pro")
        val (everywhere, curatedAndUser, userOnly) = (1..3).map(::videoId)
        val monthly = folder("monthly_pick", month = thisMonth(), videos = listOf(everywhere), a = 10.0)
        val curatedLater = folder("curated", sortOrder = 1, videos = listOf(everywhere, curatedAndUser), a = 20.0)
        val curatedFirst = folder("curated", sortOrder = 0, videos = listOf(curatedAndUser), a = 30.0)
        folder("user", owner = paid.id, likeCount = 1, videos = listOf(everywhere, curatedAndUser, userOnly), a = 40.0)
        val popularUser = folder("user", owner = paid.id, likeCount = 5, videos = listOf(userOnly), a = 50.0, rate = 0.75)
        repeat(3) { log(everywhere, now.minusHours(1)) }
        repeat(2) { log(curatedAndUser, now.minusHours(1)) }
        log(userOnly, now.minusHours(1))

        val top = topPicks().associateBy { it.item.videoId }
        assertSource(top.getValue(everywhere), "monthly_pick", monthly, 10.0)
        assertSource(top.getValue(curatedAndUser), "curated", curatedFirst, 30.0)
        assertSource(top.getValue(userOnly), "user_folder", popularUser, 50.0)
        assertEquals(0.75, top.getValue(userOnly).item.rate)
        assertNotEquals(curatedLater.toString(), top.getValue(curatedAndUser).folderId)
    }

    @Test
    fun cv4T6_cacheHoldsForTenMinutes() = kotlinx.coroutines.runBlocking {
        val (first, second) = (1..2).map(::videoId)
        folder("curated", videos = listOf(first, second))
        log(first, now.minusMinutes(5))
        assertEquals(listOf(first), service.topPicks(now).map { it.item.videoId })

        repeat(2) { log(second, now.minusMinutes(1)) }
        assertEquals(listOf(first), service.topPicks(now.plusMinutes(9).plusSeconds(59)).map { it.item.videoId })
        assertEquals(listOf(second, first), service.topPicks(now.plusMinutes(10).plusSeconds(1)).map { it.item.videoId })
    }

    @Test
    fun cv4T7_emptyTopPicksKeepsExistingHomeFieldsAndV19Index() = testApplication {
        configureApp()
        val viewer = client.user()
        val video = videoId(1)
        seedVideo(video)
        val curated = folder("curated", videos = listOf(video))
        val monthly = folder("monthly_pick", month = thisMonth(), videos = listOf(video))

        val home = client.call(HttpMethod.Get, HOME, viewer.token).expect(HttpStatusCode.OK)
        assertEquals(listOf("curated", "monthlyPick", "showcase", "following", "topPicks"), home.keys.toList())
        assertEquals(JsonArray(emptyList()), home["topPicks"])
        assertEquals(listOf(curated.toString()), home["curated"]!!.jsonArray.map { it.jsonObject["id"]!!.jsonPrimitive.content })
        val pick = home["monthlyPick"]!!.jsonObject
        assertEquals(monthly.toString(), pick["folder"]!!.jsonObject["id"]!!.jsonPrimitive.content)
        assertEquals(listOf(video), pick["items"]!!.jsonArray.map { it.jsonObject["videoId"]!!.jsonPrimitive.content })
        assertEquals(JsonArray(emptyList()), home["showcase"])
        assertEquals(JsonArray(emptyList()), home["following"])

        val indexes = transaction(db) {
            exec("SELECT indexname FROM pg_indexes WHERE tablename = 'community_song_pick_logs'") { rs ->
                buildList { while (rs.next()) add(rs.getString(1)) }
            }.orEmpty()
        }
        assertTrue("community_song_pick_logs_created_idx" in indexes, indexes.toString())
    }

    @Test
    fun cv4T8_topPickSourcePassesPickValidation() = testApplication {
        configureApp()
        val author = client.user("pro")
        val buyer = client.user()
        val (curatedVideo, userVideo) = (1..2).map(::videoId)
        seedVideo(curatedVideo); seedVideo(userVideo)
        folder("curated", videos = listOf(curatedVideo), a = 12.5)
        folder("user", owner = author.id, videos = listOf(userVideo))
        repeat(2) { log(curatedVideo, OffsetDateTime.now(ZoneOffset.UTC).minusMinutes(1)) }
        log(userVideo, OffsetDateTime.now(ZoneOffset.UTC).minusMinutes(1))

        val top = client.call(HttpMethod.Get, HOME, buyer.token).expect(HttpStatusCode.OK)["topPicks"]!!.jsonArray
            .map { it.jsonObject }
        assertEquals(listOf("curated", "user_folder"), top.map { it["sourceKind"]!!.jsonPrimitive.content })
        top.forEach { pick ->
            val item = pick["item"]!!.jsonObject
            val body = buildJsonObject {
                put("videoId", item["videoId"]!!)
                put("sourceKind", pick["sourceKind"]!!)
                put("folderId", pick["folderId"]!!)
                put("a", item["a"]!!)
                put("b", item["b"]!!)
                put("rate", item["rate"]!!)
            }
            // 새로 담기면 201(이미 보유면 200) — 출처 검증(requirePickSource)을 통과했다는 뜻
            val song = client.call(HttpMethod.Post, PICK, buyer.token, body.toString())
                .expect(HttpStatusCode.Created)["song"]!!.jsonObject
            assertEquals(item["videoId"]!!.jsonPrimitive.content, song["videoId"]!!.jsonPrimitive.content)
        }
    }

    @Test
    fun cv4T9_ineligibleHighCountsAreFilteredBeforeLimit() {
        val dead = (1..30).map(::videoId)
        val hiddenOnly = (31..60).map(::videoId)
        val eligible = (61..63).map(::videoId)
        folder("curated", videos = dead + eligible)
        folder("curated", hidden = true, videos = hiddenOnly)
        dead.forEach { seedVideo(it, available = false) }
        val heavy = List(2) { picker() }
        transaction(db) {
            CommunitySongPickLogsTable.batchInsert(heavy.flatMap { user -> (dead + hiddenOnly).map { user to it } }) { (user, video) ->
                this[CommunitySongPickLogsTable.userId] = user
                this[CommunitySongPickLogsTable.videoId] = video
                this[CommunitySongPickLogsTable.sourceKind] = "curated"
                this[CommunitySongPickLogsTable.createdAt] = now.minusHours(1)
            }
        }
        eligible.forEach { log(it, now.minusHours(2)) }

        val top = topPicks()
        assertEquals(eligible, top.map { it.item.videoId })
        assertEquals(listOf(1, 1, 1), top.map { it.pickCount })
        assertEquals(listOf(1, 2, 3), top.map { it.rank })
    }

    // ---------------- helpers ----------------

    private fun topPicks(): List<TopPickDto> = kotlinx.coroutines.runBlocking {
        service.clearTopPicksCache()
        service.topPicks(now)
    }

    private fun assertSource(pick: TopPickDto, kind: String, folderId: UUID, a: Double) {
        assertEquals(kind, pick.sourceKind)
        assertEquals(folderId.toString(), pick.folderId)
        assertEquals(a, pick.item.a)
    }

    private fun thisMonth(): LocalDate = now.atZoneSameInstant(KST).toLocalDate().withDayOfMonth(1)

    private fun ApplicationTestBuilder.configureApp() {
        application {
            module(
                dbConfig = config.copy(runMigrations = false),
                authConfig = TestJwt.authConfig,
                allowedOrigins = emptyList(),
                videoMetaClient = FakeVideoMetaClient(),
                playlistClient = FakePlaylistClient(),
                storageClient = null,
                cryptoService = TestCrypto.service,
                cronOidcVerifier = CronOidcVerifier(TestCronJwt.cronConfig)
            )
        }
    }

    private data class User(val id: UUID, val token: String)

    private suspend fun HttpClient.user(tier: String? = null): User {
        val id = UUID.randomUUID()
        val token = TestJwt.token(id, email = "$id@example.test")
        assertEquals(HttpStatusCode.OK, call(HttpMethod.Get, "/api/v1/me", token).status)
        if (tier != null) TestTier.set(db, id, tier)
        return User(id, token)
    }

    private suspend fun HttpClient.call(method: HttpMethod, path: String, token: String, payload: String? = null): HttpResponse =
        request(path) {
            this.method = method
            bearerAuth(token)
            if (payload != null) {
                contentType(ContentType.Application.Json)
                setBody(payload)
            }
        }

    private suspend fun HttpResponse.expect(status: HttpStatusCode): JsonObject {
        val body = bodyAsText()
        assertEquals(status, this.status, body)
        return Json.parseToJsonElement(body).jsonObject
    }

    /** 담은 사람 1명(users 행만 — 기록 FK용) */
    private fun picker(): UUID = transaction(db) {
        val id = UUID.randomUUID()
        UsersTable.insert {
            it[UsersTable.id] = id
            it[email] = "$id@picker.test"
        }
        id
    }

    /** 새 사용자가 [video]를 [at]에 담은 기록 1행 */
    private fun log(video: String, at: OffsetDateTime) {
        val user = picker()
        transaction(db) {
            CommunitySongPickLogsTable.insert {
                it[userId] = user
                it[videoId] = video
                it[sourceKind] = "curated"
                it[createdAt] = at
            }
        }
    }

    private fun folder(
        kind: String,
        owner: UUID? = null,
        month: LocalDate? = null,
        visible: Boolean = true,
        hidden: Boolean = false,
        sortOrder: Int = 0,
        likeCount: Int = 0,
        videos: List<String> = emptyList(),
        a: Double? = null,
        rate: Double = 1.0
    ): UUID = transaction(db) {
        val categoryId = owner?.let { insertCategory(it, UUID.randomUUID().toString().take(20)) }
        val folder = SharedFoldersTable.insert {
            it[SharedFoldersTable.kind] = kind
            it[title] = "Folder"
            it[ownerId] = owner
            it[sourceCategoryId] = categoryId
            it[SharedFoldersTable.month] = month
            it[isPublic] = visible
            it[SharedFoldersTable.sortOrder] = sortOrder
            it[SharedFoldersTable.likeCount] = likeCount
            if (hidden) it[hiddenAt] = OffsetDateTime.now(ZoneOffset.UTC)
        } get SharedFoldersTable.id
        videos.forEachIndexed { index, video ->
            SharedFolderItemsTable.insert {
                it[folderId] = folder
                it[videoId] = video
                it[position] = index
                if (a != null) {
                    it[SharedFolderItemsTable.a] = BigDecimal.valueOf(a)
                    it[SharedFolderItemsTable.b] = BigDecimal.valueOf(a + 5)
                }
                it[SharedFolderItemsTable.rate] = BigDecimal.valueOf(rate)
            }
        }
        folder
    }

    private fun seedVideo(id: String, available: Boolean = true) = transaction(db) {
        VideoTitlesTable.insert {
            it[videoId] = id
            it[title] = "Title $id"
            it[author] = "Artist"
            it[isAvailable] = available
        }
    }

    private fun videoId(number: Int) = "cv4" + number.toString().padStart(8, '0')

    private operator fun <T> List<T>.component6(): T = this[5]
}
