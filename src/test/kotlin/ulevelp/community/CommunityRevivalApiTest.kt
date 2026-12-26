package ulevelp.community

import com.sun.net.httpserver.HttpServer
import com.zaxxer.hikari.HikariDataSource
import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.coroutines.*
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
import ulevelp.db.DatabaseConfig
import ulevelp.module
import ulevelp.service.*
import ulevelp.service.CategoryService.Companion.insertCategory
import ulevelp.support.*
import java.net.InetSocketAddress
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.*

class CommunityRevivalApiTest {
    companion object {
        private const val SEARCH = "/api/v1/community/folders/search"
        private const val PICK = "/api/v1/community/songs/pick"
        private const val CHANNELS = "/api/v1/admin/verified-channels"
        private const val LINKS = "/api/v1/admin/youtube/resolve-links"
        private const val CRON = "/internal/cron/video-titles-refresh"
        private val CH1 = "UC" + "A".repeat(22)
        private val CH2 = "UC" + "B".repeat(22)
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
            CommunitySongPickLogsTable.deleteAll()
            AdminAuditTable.deleteAll()
            SharedFoldersTable.deleteAll()
            VerifiedChannelsTable.deleteAll()
            VideoTitlesTable.deleteAll()
            UsersTable.deleteAll()
        }
    }

    @Test
    fun cv1T2_searchFiltersVisibilityBeforePagingAndRanksMatches() = testApplication {
        configureRevivalApp()
        val paid = client.user("pro")
        val free = client.user()
        val snow = videoId(1)
        seedVideo(snow, "Red Hot Chili Peppers - Snow (Hey Oh)", "RHCP")
        val curated = folder("curated", videos = listOf(snow))
        val shared = folder("user", owner = paid.id, videos = listOf(snow))
        folder("curated", visible = false, videos = listOf(snow))
        folder("curated", hidden = true, videos = listOf(snow))
        folder("user", owner = free.id, videos = listOf(snow))
        val future = LocalDate.now(ZoneId.of("Asia/Seoul")).withDayOfMonth(1).plusMonths(1)
        folder("monthly_pick", month = future, videos = listOf(snow))

        suspend fun search(q: String) = client.call(HttpMethod.Get, SEARCH + "?q=" + q.encodeURLQueryComponent(), free.token)
            .expect(HttpStatusCode.OK)["results"]!!.jsonArray.map { it.jsonObject }

        val results = search("sNoW")
        assertEquals(listOf(curated, shared).map(UUID::toString), results.map { it["folder"]!!.jsonObject.string("id") })
        results.forEach {
            assertEquals(1, it["matchedTrackCount"]!!.jsonPrimitive.int)
            assertEquals("Red Hot Chili Peppers - Snow (Hey Oh)", it.string("firstMatchedTrackTitle"))
        }
        assertTrue(search("RHCP").all { it["matchedTrackCount"]!!.jsonPrimitive.int == 0 })
        val localized = folder("curated", title = "설명", english = "Snow translations")
        assertEquals(localized.toString(), search("Snow").first()["folder"]!!.jsonObject.string("id"))

        repeat(20) { folder("curated", title = "Snow " + it, likeCount = 1) }
        val first = client.call(HttpMethod.Get, SEARCH + "?q=Snow", free.token).expect(HttpStatusCode.OK)
        assertEquals(20, first["results"]!!.jsonArray.size)
        assertEquals("20", first.string("next"))
        val second = client.call(HttpMethod.Get, SEARCH + "?q=Snow&cursor=20", free.token).expect(HttpStatusCode.OK)
        assertEquals(3, second["results"]!!.jsonArray.size)
        assertEquals(JsonNull, second["next"])
    }

    @Test
    fun cv1T3_wildcardsAreLiteral() = testApplication {
        configureRevivalApp()
        val user = client.user()
        val id = videoId(3)
        seedVideo(id, "A track", "An artist")
        folder("curated", title = "Any folder", videos = listOf(id))
        for (query in listOf("%25", "_", "%5C")) {
            val result = client.call(HttpMethod.Get, SEARCH + "?q=" + query, user.token).expect(HttpStatusCode.OK)
            assertEquals(emptyList(), result["results"]!!.jsonArray)
        }
        val literal = folder("curated", title = "100% literal")
        val match = client.call(HttpMethod.Get, SEARCH + "?q=%25", user.token).expect(HttpStatusCode.OK)
        assertEquals(literal.toString(), match["results"]!!.jsonArray.single().jsonObject["folder"]!!.jsonObject.string("id"))
        client.call(HttpMethod.Get, SEARCH + "?q=_&cursor=9999999999999", user.token).error(400, "INVALID_INPUT")
        client.call(HttpMethod.Get, SEARCH + "?q=%20", user.token).error(400, "INVALID_INPUT")
    }

    @Test
    fun cv1T4_unavailableVideoHiddenPubliclyAndRetainedForOwner() = testApplication {
        val meta = FakeVideoMetaClient()
        configureRevivalApp(meta = meta)
        val user = client.user()
        val owner = client.user(role = "owner")
        val dead = videoId(4)
        val live = videoId(5)
        seedVideo(dead, "Gone track", "Old channel", available = false)
        seedVideo(live, "Live track", "Current channel")
        val folder = folder("monthly_pick", title = "Featured", month = LocalDate.now(ZoneId.of("Asia/Seoul")).withDayOfMonth(1),
            videos = listOf(dead, live))

        val detail = client.call(HttpMethod.Get, "/api/v1/community/folders/$folder", user.token).expect(HttpStatusCode.OK)
        assertEquals(listOf(live), detail["items"]!!.jsonArray.map { it.jsonObject.string("videoId") })
        val home = client.call(HttpMethod.Get, "/api/v1/curation/home", user.token).expect(HttpStatusCode.OK)
        val monthly = home["monthlyPick"]!!.jsonObject
        assertEquals(listOf(live), monthly["items"]!!.jsonArray.map { it.jsonObject.string("videoId") })
        assertEquals(1, monthly["folder"]!!.jsonObject["itemCount"]!!.jsonPrimitive.int)
        assertEquals(emptyList(), client.call(HttpMethod.Get, "$SEARCH?q=Gone", user.token)
            .expect(HttpStatusCode.OK)["results"]!!.jsonArray)
        val admin = client.call(HttpMethod.Get, "/api/v1/admin/shared-folders", owner.token).expect(HttpStatusCode.OK)
        val unavailable = admin["folders"]!!.jsonArray.single().jsonObject["items"]!!.jsonArray.first().jsonObject
        assertEquals(dead, unavailable.string("videoId"))
        assertFalse(unavailable["isAvailable"]!!.jsonPrimitive.boolean)
        assertTrue(meta.calls.isEmpty())
        client.pick(user, dead, "monthly_pick", folder).error(404, "NOT_FOUND")
    }

    @Test
    fun cv1T5_pickIsIdempotentAcrossConcurrentCallsAndRecaptureExcludesOwner() = testApplication {
        configureRevivalApp()
        val author = client.user("pro")
        val buyer = client.user()
        val video = videoId(6)
        seedVideo(video, "Original title", "Official channel")
        val shared = folder("user", owner = author.id, videos = listOf(video))
        client.pick(buyer, videoId(7), "user_folder", shared).error(404, "NOT_FOUND")
        client.pick(buyer, video, "curated", shared).error(404, "NOT_FOUND")
        assertEquals(0L, logs(buyer.id))

        val responses = coroutineScope {
            List(2) { async { client.pick(buyer, video, "user_folder", shared) } }.awaitAll()
        }
        val first = responses.single { it.status == HttpStatusCode.Created }.expect(HttpStatusCode.Created)["song"]!!.jsonObject
        val second = responses.single { it.status == HttpStatusCode.OK }.expect(HttpStatusCode.OK)["song"]!!.jsonObject
        assertEquals(first.string("id"), second.string("id"))
        assertEquals("Original title", first.string("title"))
        for (song in listOf(first, second)) {
            assertEquals("", song.string("artist"))
            assertEquals("Official channel", song.string("channel"))
        }
        transaction(db) {
            val picked = SongsTable.selectAll().single()
            assertEquals("youtube", picked[SongsTable.titleSource])
            assertTrue(picked[SongsTable.artistConfirmed])
        }
        assertEquals(1L, logs(buyer.id))
        val songId = first.string("id")
        assertEquals(HttpStatusCode.OK, client.call(HttpMethod.Delete, "/api/v1/songs/$songId", buyer.token).status)
        client.pick(buyer, video, "user_folder", shared).expect(HttpStatusCode.Created)
        assertEquals(1L, logs(buyer.id))
        client.pick(author, video, "user_folder", shared).expect(HttpStatusCode.Created)
        assertEquals(0L, logs(author.id))
    }

    @Test
    fun cv1T6_quotaFailureDoesNotRecordAndCloneRecordsOnlyImports() = testApplication {
        configureRevivalApp()
        val free = client.user()
        val paid = client.user("pro")
        val existing = videoId(40)
        val newVideo = videoId(41)
        val skipped = videoId(42)
        val curated = folder("curated", videos = listOf(existing, newVideo, skipped))
        val freeLimit = requireNotNull(TierLimits.of(TierLimits.FREE).songs)
        seedSongs(free.id, freeLimit, start = 50)
        client.pick(free, newVideo, "curated", curated).error(403, "SONG_LIMIT_EXCEEDED")
        assertEquals(0L, logs(free.id))
        transaction(db) {
            assertEquals(freeLimit.toLong(), SongsTable.selectAll().where { SongsTable.userId eq free.id }.count())
        }

        client.addSong(paid, existing)
        seedSongs(paid.id, requireNotNull(TierLimits.of(TierLimits.PRO).songs) - 2, start = 1000)
        val result = client.call(HttpMethod.Post, "/api/v1/community/folders/$curated/clone", paid.token).expect(HttpStatusCode.OK)
        assertEquals(1, result["imported"]!!.jsonPrimitive.int)
        assertEquals(1, result["alreadyInLibrary"]!!.jsonPrimitive.int)
        assertEquals(1, result["skippedLimit"]!!.jsonPrimitive.int)
        transaction(db) {
            val clone = SongsTable.selectAll().where { SongsTable.videoId eq newVideo }.single()
            assertEquals("", clone[SongsTable.artist])
            assertEquals("youtube", clone[SongsTable.titleSource])
            assertTrue(clone[SongsTable.artistConfirmed])
            val row = CommunitySongPickLogsTable.selectAll().where { CommunitySongPickLogsTable.userId eq paid.id }.single()
            assertEquals(newVideo, row[CommunitySongPickLogsTable.videoId])
            assertEquals(curated, row[CommunitySongPickLogsTable.sourceFolderId])
            assertEquals("curated", row[CommunitySongPickLogsTable.sourceKind])
        }
    }

    @Test
    fun cv1T7_ownerOnlyChannelWritesAreAudited() = testApplication {
        val source = FakeChannelClient()
        configureRevivalApp(source)
        val normal = client.user()
        val owner = client.user(role = "owner")
        val body = """{"url":"@GuitarZero2Hero","reason":"register"}"""
        client.call(HttpMethod.Post, CHANNELS, normal.token, body).error(403, "FORBIDDEN")
        client.call(HttpMethod.Post, CHANNELS, owner.token, """{"url":"https://www.youtube.com/watch?v=anything","reason":"register"}""")
            .error(400, "INVALID_CHANNEL_URL")
        client.call(HttpMethod.Post, CHANNELS, owner.token, """{"url":"@GuitarZero2Hero","reason":" "}""")
            .error(400, "INVALID_INPUT")
        assertTrue(source.lookups.isEmpty())

        val channel = client.call(HttpMethod.Post, CHANNELS, owner.token, body).expect(HttpStatusCode.Created)
        assertEquals(listOf(YoutubeChannelLookup("forHandle", "@GuitarZero2Hero")), source.lookups)
        assertEquals(CH1, channel.string("channelId"))
        assertEquals("UU" + CH1.drop(2), channel.string("uploadsPlaylistId"))
        assertEquals("https://www.youtube.com/@GuitarZero2Hero", channel.string("channelUrl"))
        val id = channel.string("id")
        val list = client.call(HttpMethod.Get, CHANNELS, owner.token).expect(HttpStatusCode.OK)["channels"]!!.jsonArray
        assertEquals(id, list.single().jsonObject.string("id"))
        client.call(HttpMethod.Post, CHANNELS, owner.token, body).error(409, "CHANNEL_ALREADY_EXISTS")
        assertEquals(listOf(0L, 0L), storedItems())

        client.call(HttpMethod.Delete, "$CHANNELS/bad-id", owner.token, """{"reason":"remove"}""").error(400, "INVALID_INPUT")
        val deleted = client.call(HttpMethod.Delete, "$CHANNELS/$id", owner.token, """{"reason":"remove"}""")
            .expect(HttpStatusCode.OK)
        assertTrue(deleted["deleted"]!!.jsonPrimitive.boolean)
        transaction(db) {
            assertEquals(0L, VerifiedChannelsTable.selectAll().count())
            val audit = AdminAuditTable.selectAll().where { AdminAuditTable.targetId eq id }.orderBy(AdminAuditTable.id).toList()
            assertEquals(listOf("verified_channel_create", "verified_channel_delete"), audit.map { it[AdminAuditTable.action] })
            assertEquals(listOf("register", "remove"), audit.map { it[AdminAuditTable.reason] })
            assertTrue(audit.all { it[AdminAuditTable.actorId] == owner.id })
            assertNotNull(audit[0][AdminAuditTable.after])
            assertNotNull(audit[1][AdminAuditTable.before])
        }
    }

    @Test
    fun cv1T8_prioritySelectsRepresentativeWithoutStoringCandidates() = testApplication {
        val source = FakeChannelClient()
        source.scans[CH1] = YoutubeChannelScan(listOf(
            YoutubeChannelCandidate(videoId(10), "RHCP - Can't Stop Tab", "uploads 누락 보완", true)
        ), 0, 1, false)
        source.scans[CH2] = YoutubeChannelScan(listOf(
            YoutubeChannelCandidate(videoId(11), "Red Hot Chili Peppers - Can't Stop Lesson", "재생목록: RHCP", false)
        ), 1, 1, false)
        configureRevivalApp(source)
        val owner = client.user(role = "owner")
        seedChannel(CH1, "CH1")
        seedChannel(CH2, "CH2")
        for ((first, second) in listOf(CH1 to CH2, CH2 to CH1)) {
            val result = client.candidates(owner, first, second)
            val candidates = result["candidates"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf(first, second), candidates.map { it.string("channelId") })
            assertEquals(listOf("cant stop", "cant stop"), candidates.map { it.string("songKey") })
            assertFalse(candidates[0]["isDuplicateSong"]!!.jsonPrimitive.boolean)
            assertTrue(candidates[1]["isDuplicateSong"]!!.jsonPrimitive.boolean)
            assertEquals(first, candidates[1].string("winnerChannelId"))
            assertEquals(candidates[0].string("channelTitle"), candidates[1].string("winnerChannelTitle"))
            assertEquals(1, result["selectedCount"]!!.jsonPrimitive.int)
            assertEquals(1, result["duplicateSongCount"]!!.jsonPrimitive.int)
        }
        assertEquals(listOf(0L, 0L), storedItems())
    }

    @Test
    fun cv1T9_actualClientStopsAfterTenUploadPagesByDefault() {
        val requested = CopyOnWriteArrayList<String>()
        withYoutubeServer { server ->
            server.createContext("/playlists") { exchange -> exchange.json("""{"items":[]}""") }
            server.createContext("/playlistItems") { exchange ->
                requested += exchange.requestURI.rawQuery
                val page = requested.size
                exchange.json("""{"items":[],"nextPageToken":"p$page"}""")
            }
            testApplication {
                configureRevivalApp(YoutubeVerifiedChannelClient("test-key", server.endpoint()))
                val owner = client.user(role = "owner")
                seedChannel(CH1, "CH1")
                val result = client.candidates(owner, CH1)
                val stats = result["channelStats"]!!.jsonArray.single().jsonObject
                assertEquals(10, requested.size)
                assertEquals(10, stats["scannedUploadPages"]!!.jsonPrimitive.int)
                assertTrue(stats["uploadsTruncated"]!!.jsonPrimitive.boolean)
                assertTrue(requested.last().contains("pageToken=p9"))
            }
        }
    }

    @Test
    fun cv1T10_actualScanPropagatesCancellationWhileAwaitingYouTube() = runBlocking {
        withYoutubeServer { server ->
            val reached = CompletableDeferred<Unit>()
            val release = CountDownLatch(1)
            server.createContext("/playlists") { exchange ->
                reached.complete(Unit)
                try {
                    release.await(15, TimeUnit.SECONDS)
                } finally {
                    exchange.close()
                }
            }
            val youtube = YoutubeVerifiedChannelClient("test-key", server.endpoint())
            val scan = async { youtube.scanChannelOnDemand(CH1, "UU" + CH1.drop(2), listOf("RHCP"), 10) }
            try {
                withTimeout(5000) { reached.await() }
                scan.cancel(CancellationException("test-cancel"))
                val error = assertFailsWith<CancellationException> { withTimeout(5000) { scan.await() } }
                assertEquals("test-cancel", error.message)
                assertTrue(scan.isCancelled)
            } finally {
                release.countDown()
            }
        }
    }

    @Test
    fun cv1T11_oidcRefreshUpdatesDueMetadataAndDiscardsUnavailableTitle() = testApplication {
        val source = FakeChannelClient()
        configureRevivalApp(source)
        val ok = videoId(21)
        val privateVideo = videoId(22)
        val fresh = videoId(23)
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        seedVideo(ok, "Old title", "Old artist", checked = now.minusDays(29))
        seedVideo(privateVideo, "Private title", "Old artist", checked = now.minusDays(29))
        seedVideo(fresh, "Fresh title", "Fresh artist", checked = now.minusDays(5))
        source.videoMetadata = mapOf(ok to YoutubeVideoMetadata(" New title ", " New artist ", true))
        client.call(HttpMethod.Post, CRON, TestCronJwt.token(aud = "wrong")).error(401, "UNAUTHORIZED")
        assertTrue(source.batches.isEmpty())

        val result = client.call(HttpMethod.Post, CRON, TestCronJwt.token()).expect(HttpStatusCode.OK)
        assertEquals(listOf(listOf(ok, privateVideo)), source.batches)
        assertEquals(mapOf("due" to 0, "refreshed" to 0, "failed" to 0, "expired" to 0, "removedItems" to 0),
            result.getValue("links").jsonObject.mapValues { it.value.jsonPrimitive.int })
        assertEquals(2, result["scanned"]!!.jsonPrimitive.int)
        assertEquals(1, result["updated"]!!.jsonPrimitive.int)
        assertEquals(1, result["markedUnavailable"]!!.jsonPrimitive.int)
        assertEquals(0, result["failedBatches"]!!.jsonPrimitive.int)
        transaction(db) {
            val videos = VideoTitlesTable.selectAll().associateBy { it[VideoTitlesTable.videoId] }
            val updated = videos.getValue(ok)
            val unavailable = videos.getValue(privateVideo)
            assertEquals("New title", updated[VideoTitlesTable.title])
            assertEquals("New artist", updated[VideoTitlesTable.author])
            assertTrue(updated[VideoTitlesTable.isAvailable])
            assertEquals("(비공개 또는 삭제된 영상)", unavailable[VideoTitlesTable.title])
            assertEquals("", unavailable[VideoTitlesTable.author])
            assertFalse(unavailable[VideoTitlesTable.isAvailable])
            assertTrue(unavailable[VideoTitlesTable.checkedAt].isAfter(now.minusDays(1)))
            assertEquals("Fresh title", videos.getValue(fresh)[VideoTitlesTable.title])
        }
    }

    @Test
    fun episodePickUsesPublicSnapshotAndRejectsWithdrawnPost() = testApplication {
        configureRevivalApp()
        val author = client.user("pro")
        val buyer = client.user()
        val lateBuyer = client.user()
        val video = videoId(27)
        val songId = UUID.fromString(client.addSong(author, video)["song"]!!.jsonObject.string("id"))
        val session = transaction(db) {
            CommunityShareConsentsTable.insert {
                it[userId] = author.id
                it[action] = "agree"
                it[noticeVersion] = ShareNotice.CURRENT_VERSION
            }
            SessionsTable.insert {
                it[userId] = author.id
                it[SessionsTable.songId] = songId
                it[date] = LocalDate.now()
                it[seconds] = 90
            } get SessionsTable.id
        }
        client.call(HttpMethod.Put, "/api/v1/community/me/public-name", author.token, """{"publicName":"Author"}""")
            .expect(HttpStatusCode.OK)
        val sharePath = "/api/v1/sessions/$session/share"
        val post = client.call(HttpMethod.Post, sharePath, author.token, "{}").expect(HttpStatusCode.Created)
            .getValue("post").jsonObject.string("postId")
        val input = """{"videoId":"$video","sourceKind":"episode","postId":"$post","a":1.2,"b":9.4,"rate":0.8}"""
        val song = client.call(HttpMethod.Post, PICK, buyer.token, input).expect(HttpStatusCode.Created).getValue("song").jsonObject
        assertEquals(0.8, song["rate"]!!.jsonPrimitive.double)
        transaction(db) {
            val log = CommunitySongPickLogsTable.selectAll().single()
            assertEquals(UUID.fromString(post), log[CommunitySongPickLogsTable.sourceCardId])
            assertNull(log[CommunitySongPickLogsTable.sourceFolderId])
        }
        client.call(HttpMethod.Delete, sharePath, author.token).expect(HttpStatusCode.OK)
        client.call(HttpMethod.Post, PICK, lateBuyer.token, input).error(404, "NOT_FOUND")
        assertEquals(0L, logs(lateBuyer.id))
    }

    @Test
    fun episodePickRejectsUnavailableVideo() = testApplication {
        val meta = FakeVideoMetaClient()
        configureRevivalApp(meta = meta)
        val author = client.user("pro")
        val buyer = client.user()
        val video = videoId(28)
        seedVideo(video, "(비공개 또는 삭제된 영상)", "", available = false)
        val songId = UUID.fromString(client.addSong(author, video)["song"]!!.jsonObject.string("id"))
        val session = transaction(db) {
            CommunityShareConsentsTable.insert {
                it[userId] = author.id
                it[action] = "agree"
                it[noticeVersion] = ShareNotice.CURRENT_VERSION
            }
            SessionsTable.insert {
                it[userId] = author.id
                it[SessionsTable.songId] = songId
                it[date] = LocalDate.now()
                it[seconds] = 90
            } get SessionsTable.id
        }
        client.call(HttpMethod.Put, "/api/v1/community/me/public-name", author.token, """{"publicName":"AuthorUnavailable"}""")
            .expect(HttpStatusCode.OK)
        val post = client.call(HttpMethod.Post, "/api/v1/sessions/$session/share", author.token, "{}")
            .expect(HttpStatusCode.Created)
            .getValue("post").jsonObject.string("postId")

        val input = """{"videoId":"$video","sourceKind":"episode","postId":"$post"}"""
        client.call(HttpMethod.Post, PICK, buyer.token, input).error(404, "NOT_FOUND")
        assertEquals(0L, logs(buyer.id))
        assertTrue(meta.calls.isEmpty())
        transaction(db) {
            assertEquals(0L, SongsTable.selectAll().where { SongsTable.userId eq buyer.id }.count())
        }
    }

    @Test
    fun publicSummaryUsesLaterAvailableTracksWhenFirstTenAreUnavailable() = testApplication {
        configureRevivalApp()
        val viewer = client.user()
        val unavailableIds = (200 until 210).map { idx ->
            videoId(idx).also { seedVideo(it, "(비공개 또는 삭제된 영상)", "", available = false) }
        }
        val liveFirst = videoId(210).also { seedVideo(it, "Live Track 11", "Live Artist 1") }
        val liveSecond = videoId(211).also { seedVideo(it, "Live Track 12", "Live Artist 2") }
        val folderId = folder("curated", title = "After Ten Unavailable", videos = unavailableIds + listOf(liveFirst, liveSecond))

        val home = client.call(HttpMethod.Get, "/api/v1/curation/home", viewer.token).expect(HttpStatusCode.OK)
        val curated = home["curated"]!!.jsonArray.single { it.jsonObject.string("id") == folderId.toString() }.jsonObject
        assertEquals(2, curated["itemCount"]!!.jsonPrimitive.int)
        assertEquals(liveFirst, curated.string("coverVideoId"))
        assertEquals(listOf(liveFirst, liveSecond), curated["coverVideoIds"]!!.jsonArray.map { it.jsonPrimitive.content })
        assertEquals(listOf("Live Artist 1", "Live Artist 2"), curated["artists"]!!.jsonArray.map { it.jsonPrimitive.content })
    }

    @Test
    fun aFailedRefreshBatchKeepsEarlierChangesAndLeavesFailedRowsDue() = testApplication {
        val youtube = FakeChannelClient()
        youtube.failBatch = 2
        configureRevivalApp(youtube)
        val due = OffsetDateTime.now(ZoneOffset.UTC).minusDays(24)
        val ids = (100..150).map(::videoId)
        ids.forEach { seedVideo(it, "Old title", "Old artist", checked = due) }
        youtube.videoMetadata = ids.take(50).associateWith { YoutubeVideoMetadata("New title", "New artist", true) }
        val result = client.call(HttpMethod.Post, CRON, TestCronJwt.token()).expect(HttpStatusCode.OK)
        assertEquals(ids.chunked(50), youtube.batches)
        assertEquals(50, result["updated"]!!.jsonPrimitive.int)
        assertEquals(1, result["failedBatches"]!!.jsonPrimitive.int)
        transaction(db) {
            assertEquals(50L, VideoTitlesTable.selectAll().where { VideoTitlesTable.title eq "New title" }.count())
            val stillDue = VideoTitlesTable.selectAll().where { VideoTitlesTable.videoId eq ids.last() }.single()
            assertEquals("Old title", stillDue[VideoTitlesTable.title])
            assertTrue(stillDue[VideoTitlesTable.checkedAt].isBefore(OffsetDateTime.now(ZoneOffset.UTC).minusDays(21)))
        }
    }

    @Test
    fun manualLinksAreValidatedBeforeExpansionAndDeduplicated() = testApplication {
        val video = videoId(31)
        val playlistVideo = videoId(32)
        val playlists = FakePlaylistClient(mutableMapOf("PLtest" to YoutubePlaylist("PLtest", "Songs", 3, listOf(
            PlaylistItem(video, "From playlist", "Channel", true),
            PlaylistItem(playlistVideo, "Another", "Channel", true),
            PlaylistItem(videoId(33), "Private", "Channel", false)
        ))))
        configureRevivalApp(playlists = playlists)
        val owner = client.user(role = "owner")
        val url = "https://www.youtube.com/playlist?list=PLtest"
        client.call(HttpMethod.Post, LINKS, owner.token, """{"urls":["$url","https://example.org/watch?v=$video"]}""")
            .error(400, "INVALID_INPUT")
        assertTrue(playlists.calls.isEmpty())
        val result = client.call(HttpMethod.Post, LINKS, owner.token,
            """{"urls":["https://youtu.be/$video","$url","https://www.youtube.com/watch?v=$video"]}""")
            .expect(HttpStatusCode.OK)
        assertEquals(listOf(video, playlistVideo), result["items"]!!.jsonArray.map { it.jsonObject.string("videoId") })
        assertEquals(listOf("PLtest" to 50), playlists.calls)
        assertEquals(listOf(0L, 0L), storedItems())
    }

    private fun refresher(youtube: YoutubeChannelClient) =
        VerifiedChannelService(db, AdminService(db), youtube, FakePlaylistClient())

    @Test
    fun `V2 V3 V4 V5 multiple owners old and new matches private and restored video`() = testApplication {
        configureRevivalApp()
        val start = OffsetDateTime.parse("2026-01-01T00:00:00Z")
        val video = videoId(1)
        val hidden = videoId(2)
        seedVideo(video, "Old", "Old channel", checked = start)
        val owners = List(5) { client.user().id }
        transaction(db) {
            owners.forEachIndexed { i, owner ->
                SongsTable.insert {
                    it[userId] = owner
                    it[videoId] = video
                    it[title] = listOf("Old", "Old", "Old", "New", "Mine")[i]
                    it[titleSource] = listOf("youtube", "user", null, null, null)[i]
                    it[artist] = listOf("", "Old channel", " Old channel ", "New channel", "Other")[i]
                    it[artistConfirmed] = i < 2
                    it[memo] = "Keep"
                }
            }
            val id = SongsTable.selectAll().where { SongsTable.userId eq owners[1] }.single()[SongsTable.id]
            SessionsTable.insert {
                it[userId] = owners[1]
                it[songId] = id
                it[date] = start.toLocalDate()
                it[seconds] = 37
            }
            SongsTable.insert {
                it[userId] = owners.first()
                it[videoId] = hidden
                it[title] = "Uncertain"
                it[artist] = "Keep"
            }
        }
        val source = FakeChannelClient()
        val service = refresher(source)
        source.videoMetadata = mapOf(video to YoutubeVideoMetadata("New", "New channel", true))
        fun rows() = transaction(db) {
            val songs = SongsTable.selectAll().where { SongsTable.videoId eq video }.associateBy { it[SongsTable.userId] }
            owners.map { songs.getValue(it) }
        }
        service.refreshVideoTitles(start.plusDays(21))
        val fresh = rows()
        assertEquals(listOf("New", "Old", "New", "New", "Mine"), fresh.map { it[SongsTable.title] })
        assertEquals(listOf("youtube", "user", "youtube", "youtube", "user"), fresh.map { it[SongsTable.titleSource] })
        assertEquals(listOf("", "Old channel", "", "", "Other"), fresh.map { it[SongsTable.artist] })
        assertTrue(fresh.all { it[SongsTable.artistConfirmed] })
        transaction(db) {
            val unknown = SongsTable.selectAll().where { SongsTable.videoId eq hidden }.single()
            assertEquals("user", unknown[SongsTable.titleSource])
            assertEquals("Uncertain", unknown[SongsTable.title])
            assertEquals("Keep", unknown[SongsTable.artist])
            assertTrue(unknown[SongsTable.artistConfirmed])
        }
        source.videoMetadata = emptyMap()
        service.refreshVideoTitles(start.plusDays(42))
        val privateRows = rows()
        assertEquals("(비공개 또는 삭제된 영상)", privateRows[0][SongsTable.title])
        assertEquals("Old", privateRows[1][SongsTable.title])
        assertTrue(privateRows.all { it[SongsTable.memo] == "Keep" })
        transaction(db) { assertEquals(37, SessionsTable.selectAll().single()[SessionsTable.seconds]) }
        source.videoMetadata = mapOf(video to YoutubeVideoMetadata("Restored", "Channel", true))
        service.refreshVideoTitles(start.plusDays(63))
        assertEquals("Restored", rows()[0][SongsTable.title])
        assertEquals("Old", rows()[1][SongsTable.title])
    }

    @Test
    fun `V6 V11 user edits while fetch is in flight survive refresh`() = testApplication {
        configureRevivalApp()
        val owner = client.user()
        val video = videoId(1)
        val song = client.addSong(owner, video)["song"]!!.jsonObject
        val source = FakeChannelClient()
        source.videoMetadata = mapOf(video to YoutubeVideoMetadata("Changed", "Fake Channel", true))
        source.onFetch = {
            client.call(HttpMethod.Patch, "/api/v1/songs/" + song.string("id"), owner.token,
                """{"title":"Mine","artist":" Fake Channel "}""").expect(HttpStatusCode.OK)
        }
        assertEquals(1, refresher(source).refreshVideoTitles(OffsetDateTime.now().plusDays(22)).updated)
        transaction(db) {
            val row = SongsTable.selectAll().single()
            assertEquals("Mine", row[SongsTable.title])
            assertEquals("user", row[SongsTable.titleSource])
            assertEquals("Fake Channel", row[SongsTable.artist])
            assertTrue(row[SongsTable.artistConfirmed])
        }
    }

    @Test
    fun `V7 exact cutoffs expire after repeated failure and recover missing row`() = testApplication {
        configureRevivalApp()
        val owner = client.user()
        val start = OffsetDateTime.parse("2026-01-01T00:00:00Z")
        val video = videoId(1)
        seedVideo(video, "Cached", "Channel", checked = start)
        client.addSong(owner, video)
        val source = FakeChannelClient()
        val service = refresher(source)
        assertEquals(0, service.refreshVideoTitles(start.plusDays(20)).scanned)
        assertTrue(source.batches.isEmpty())
        for (day in 21L..28L) {
            source.failBatch = source.batches.size + 1
            assertEquals(1, service.refreshVideoTitles(start.plusDays(day)).failedBatches)
            transaction(db) {
                assertEquals(day == 28L, VideoTitlesTable.selectAll().empty())
                assertEquals(if (day < 28) "Cached" else "(제목 없음)", SongsTable.selectAll().single()[SongsTable.title])
            }
        }
        source.videoMetadata = mapOf(video to YoutubeVideoMetadata("Back", "Channel", true))
        assertEquals(1, service.refreshVideoTitles(start.plusDays(29)).updated)
        transaction(db) { assertEquals("Back", SongsTable.selectAll().single()[SongsTable.title]) }
    }

    @Test
    fun `V8 missing before stale 40 batches and next day remainder`() = testApplication {
        configureRevivalApp()
        val owner = client.user()
        val start = OffsetDateTime.parse("2026-01-01T00:00:00Z")
        seedSongs(owner.id, 2000, 1)
        seedVideo(videoId(0), "Stale", "Channel", checked = start)
        val source = FakeChannelClient()
        val service = refresher(source)
        assertEquals(2000, service.refreshVideoTitles(start.plusDays(21)).markedUnavailable)
        assertEquals((1..2000).map(::videoId).chunked(50), source.batches)
        assertEquals(1, service.refreshVideoTitles(start.plusDays(22)).scanned)
        assertEquals(listOf(videoId(0)), source.batches.last())
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun `V8 timeout after 60 seconds still expires old rows`() = runBlocking {
        val start = OffsetDateTime.parse("2026-01-01T00:00:00Z")
        seedVideo(videoId(0), "Expired", "Channel", checked = start)
        val source = FakeChannelClient()
        val dispatcher = kotlinx.coroutines.test.UnconfinedTestDispatcher()
        val scheduler = dispatcher.scheduler
        val started = CompletableDeferred<Unit>()
        source.onFetch = {
            started.complete(Unit)
            awaitCancellation()
        }
        // 실제 DB 조회 중에 가상 시계가 먼저 만료되지 않도록 fetchVideos 진입을 기다린다.
        val refresh = async(dispatcher) { refresher(source).refreshVideoTitles(start.plusDays(28)) }
        withTimeout(10_000L) { started.await() }
        scheduler.advanceTimeBy(59_999L)
        scheduler.runCurrent()
        assertFalse(refresh.isCompleted)
        scheduler.advanceTimeBy(1L)
        scheduler.runCurrent()
        assertEquals(1, withTimeout(10_000L) { refresh.await() }.failedBatches)
        transaction(db) { assertTrue(VideoTitlesTable.selectAll().empty()) }
    }

    private class FakeChannelClient : YoutubeChannelClient {
        val lookups = mutableListOf<YoutubeChannelLookup>()
        val scans = mutableMapOf<String, YoutubeChannelScan>()
        val batches = mutableListOf<List<String>>()
        var videoMetadata = emptyMap<String, YoutubeVideoMetadata>()
        var onFetch: suspend () -> Unit = {}
        var failBatch: Int? = null

        override suspend fun resolveChannel(lookup: YoutubeChannelLookup): YoutubeChannelMetadata {
            lookups += lookup
            return YoutubeChannelMetadata(CH1, null, "GuitarZero2Hero", "@GuitarZero2Hero")
        }

        override suspend fun scanChannelOnDemand(channelId: String, uploadsPlaylistId: String, keywords: List<String>, uploadsMaxPages: Int) =
            scans.getValue(channelId)

        override suspend fun fetchVideos(videoIds: List<String>): Map<String, YoutubeVideoMetadata> {
            batches += videoIds
            onFetch()
            if (batches.size == failBatch) throw YoutubeDataPlaylistClient.youtubeApiError()
            return videoMetadata
        }
    }

    @Test
    fun `E13 연결 갱신 DB 예외에도 정리와 제목 갱신 후 500`() = testApplication {
        val source = FakeChannelClient()
        configureRevivalApp(source)
        val owner = client.user()
        val old = OffsetDateTime.now().minusDays(29)
        seedVideo(videoId(21), "Old title", "Old artist", checked = old)
        transaction(db) {
            val category = insertCategory(owner.id, "expiry")
            PlaylistLinksTable.insert {
                it[userId] = owner.id
                it[playlistId] = "PLtest"
                it[categoryId] = category
                it[lastWalkedAt] = old
                it[lastItemCount] = 1
            }
            exec("ALTER TABLE playlist_links ADD CONSTRAINT fail_refresh CHECK (last_refresh_at IS NULL)")
        }
        try {
            client.call(HttpMethod.Post, CRON, TestCronJwt.token()).error(500, "INTERNAL_ERROR")
            assertEquals(listOf(listOf(videoId(21))), source.batches)
            assertNotNull(transaction(db) { PlaylistLinksTable.selectAll().single()[PlaylistLinksTable.expiredAt] })
        } finally {
            transaction(db) { exec("ALTER TABLE playlist_links DROP CONSTRAINT fail_refresh") }
        }
    }

    private fun ApplicationTestBuilder.configureRevivalApp(
        youtube: YoutubeChannelClient = FakeChannelClient(),
        meta: FakeVideoMetaClient = FakeVideoMetaClient(),
        playlists: PlaylistClient = FakePlaylistClient()
    ) {
        application {
            module(
                dbConfig = config.copy(runMigrations = false),
                authConfig = TestJwt.authConfig,
                allowedOrigins = emptyList(),
                videoMetaClient = meta,
                playlistClient = playlists,
                storageClient = null,
                cryptoService = TestCrypto.service,
                cronOidcVerifier = CronOidcVerifier(TestCronJwt.cronConfig),
                youtubeChannelClient = youtube
            )
        }
    }

    private data class User(val id: UUID, val token: String)

    private suspend fun HttpClient.user(tier: String? = null, role: String = "user"): User {
        val id = UUID.randomUUID()
        val token = TestJwt.token(id, email = "$id@example.test")
        assertEquals(HttpStatusCode.OK, call(HttpMethod.Get, "/api/v1/me", token).status)
        if (tier != null) TestTier.set(db, id, tier)
        if (role != "user") TestTier.setRole(db, id, role)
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

    private suspend fun HttpClient.pick(user: User, video: String, kind: String, folderId: UUID) =
        call(HttpMethod.Post, PICK, user.token, """{"videoId":"$video","sourceKind":"$kind","folderId":"$folderId"}""")

    private suspend fun HttpClient.addSong(user: User, video: String) =
        call(HttpMethod.Post, "/api/v1/songs", user.token, """{"videoId":"$video","title":"Existing song"}""")
            .expect(HttpStatusCode.Created)

    private suspend fun HttpClient.candidates(owner: User, vararg channels: String): JsonObject {
        val payload = buildJsonObject {
            putJsonArray("channelIds") { channels.forEach { add(it) } }
            putJsonArray("keywords") { add("RHCP"); add("Red Hot Chili Peppers") }
        }
        return call(HttpMethod.Post, "$CHANNELS/candidates", owner.token, payload.toString()).expect(HttpStatusCode.OK)
    }

    private suspend fun HttpResponse.error(status: Int, code: String) {
        val body = bodyAsText()
        assertEquals(status, this.status.value, body)
        assertStandardError(body, status, code)
    }

    private suspend fun HttpResponse.expect(status: HttpStatusCode): JsonObject {
        val body = bodyAsText()
        assertEquals(status, this.status, body)
        return Json.parseToJsonElement(body).jsonObject
    }

    private fun folder(
        kind: String,
        title: String = "Folder",
        owner: UUID? = null,
        month: LocalDate? = null,
        visible: Boolean = true,
        hidden: Boolean = false,
        english: String? = null,
        likeCount: Int = 0,
        videos: List<String> = emptyList()
    ): UUID = transaction(db) {
        val categoryId = owner?.let { insertCategory(it, UUID.randomUUID().toString().take(20)) }
        val folder = SharedFoldersTable.insert {
            it[SharedFoldersTable.kind] = kind
            it[SharedFoldersTable.title] = title
            if (english != null) it[titleI18n] = buildJsonObject { put("en", english) }
            it[ownerId] = owner
            it[sourceCategoryId] = categoryId
            it[SharedFoldersTable.month] = month
            it[isPublic] = visible
            it[SharedFoldersTable.likeCount] = likeCount
            if (hidden) it[hiddenAt] = OffsetDateTime.now(ZoneOffset.UTC)
        } get SharedFoldersTable.id
        videos.forEachIndexed { index, video ->
            SharedFolderItemsTable.insert {
                it[folderId] = folder
                it[videoId] = video
                it[position] = index
            }
        }
        folder
    }

    private fun seedVideo(
        id: String, title: String, author: String, available: Boolean = true,
        checked: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC)
    ) = transaction(db) {
        VideoTitlesTable.insert {
            it[videoId] = id
            it[VideoTitlesTable.title] = title
            it[VideoTitlesTable.author] = author
            it[isAvailable] = available
            it[checkedAt] = checked
        }
    }

    private fun seedSongs(userId: UUID, count: Int, start: Int) = transaction(db) {
        SongsTable.batchInsert(start until start + count) { index ->
            this[SongsTable.userId] = userId
            this[SongsTable.videoId] = videoId(index)
            this[SongsTable.title] = "Seed song"
        }
    }

    private fun seedChannel(id: String, title: String) = transaction(db) {
        VerifiedChannelsTable.insert {
            it[channelId] = id
            it[uploadsPlaylistId] = "UU" + id.drop(2)
            it[VerifiedChannelsTable.title] = title
            it[channelUrl] = "https://www.youtube.com/channel/$id"
        }
    }

    private fun logs(user: UUID) = transaction(db) {
        CommunitySongPickLogsTable.selectAll().where { CommunitySongPickLogsTable.userId eq user }.count()
    }

    private fun storedItems() = transaction(db) {
        listOf(SharedFolderItemsTable.selectAll().count(), VideoTitlesTable.selectAll().count())
    }

    private fun videoId(number: Int) = "cv1" + number.toString().padStart(8, '0')
    private fun JsonObject.string(key: String) = getValue(key).jsonPrimitive.content

    private fun HttpServer.endpoint() = "http://127.0.0.1:" + address.port
    private fun com.sun.net.httpserver.HttpExchange.json(text: String) {
        val bytes = text.toByteArray(Charsets.UTF_8)
        sendResponseHeaders(200, bytes.size.toLong())
        responseBody.use { it.write(bytes) }
    }

    private inline fun withYoutubeServer(block: (HttpServer) -> Unit) {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.start()
        try {
            block(server)
        } finally {
            server.stop(0)
        }
    }
}
