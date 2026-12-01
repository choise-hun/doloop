package ulevelp.community

import com.zaxxer.hikari.HikariDataSource
import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.statements.UpdateStatement
import org.jetbrains.exposed.sql.transactions.transaction
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import ulevelp.auth.CronOidcVerifier
import ulevelp.db.*
import ulevelp.db.DatabaseConfig
import ulevelp.module
import ulevelp.service.CategoryService.Companion.insertCategory
import ulevelp.service.SharedFolderSync
import ulevelp.support.*
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import kotlin.test.*

/**
 * LB-1 커뮤니티 폴더 참조(핀) — `/api/v1/pinned-folders` + `PublicFolderSummaryDto.pinnedByMe`
 * (LB_구현명세 §1.4 B~F, 테스트 T1-1·T1-7~T1-12)
 */
class PinnedFolderApiTest {
    companion object {
        private const val PINS = "/api/v1/pinned-folders"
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
            SharedFoldersTable.deleteAll()
            VideoTitlesTable.deleteAll()
            StorageTrashTable.deleteAll()
            UsersTable.deleteAll()
        }
    }

    private fun ApplicationTestBuilder.app() {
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

    private suspend fun HttpClient.user(tier: String? = null, role: String = "user"): User {
        val id = UUID.randomUUID()
        val token = TestJwt.token(id, email = "$id@example.test")
        assertEquals(HttpStatusCode.OK, get("/api/v1/me") { bearerAuth(token) }.status)
        if (tier != null) TestTier.set(db, id, tier)
        if (role != "user") TestTier.setRole(db, id, role)
        return User(id, token)
    }

    private suspend fun HttpClient.call(method: HttpMethod, path: String, user: User): HttpResponse =
        request(path) {
            this.method = method
            bearerAuth(user.token)
        }

    private suspend fun HttpResponse.ok(): JsonObject {
        val body = bodyAsText()
        assertEquals(HttpStatusCode.OK, status, body)
        return Json.parseToJsonElement(body).jsonObject
    }

    private suspend fun HttpClient.pin(user: User, folderId: UUID) = call(HttpMethod.Put, "$PINS/$folderId", user)
    private suspend fun HttpClient.unpin(user: User, folderId: UUID) = call(HttpMethod.Delete, "$PINS/$folderId", user)
    private suspend fun HttpClient.pins(user: User) =
        call(HttpMethod.Get, PINS, user).ok().getValue("folders").jsonArray.map { it.jsonObject }

    private fun JsonObject.str(key: String) = getValue(key).jsonPrimitive.content

    private fun folder(owner: UUID?, title: String = "Neo Soul", kind: String = SharedFolderSync.KIND_USER, videos: List<String> = listOf("lb1v0000001", "lb1v0000002")): UUID =
        transaction(db) {
            val categoryId = owner?.let { insertCategory(it, UUID.randomUUID().toString().take(20)) }
            val id = SharedFoldersTable.insert {
                it[SharedFoldersTable.kind] = kind
                it[SharedFoldersTable.title] = title
                it[ownerId] = owner
                it[sourceCategoryId] = categoryId
                it[isPublic] = true
                it[autoSync] = kind == SharedFolderSync.KIND_USER
            } get SharedFoldersTable.id
            videos.forEachIndexed { index, video ->
                SharedFolderItemsTable.insert {
                    it[folderId] = id
                    it[videoId] = video
                    it[position] = index
                    it[a] = java.math.BigDecimal("12.5")
                }
            }
            id
        }

    private fun setFolder(id: UUID, block: (UpdateStatement) -> Unit) = transaction(db) {
        SharedFoldersTable.update({ SharedFoldersTable.id eq id }) { block(it) }
    }

    private fun categoryCount(userId: UUID) = transaction(db) {
        CategoriesTable.selectAll().where { CategoriesTable.userId eq userId }.count()
    }

    @Test
    fun `T1-1 V18 user_pinned_folders 테이블과 정렬 인덱스가 생성된다`() {
        dataSource.connection.use { conn ->
            conn.prepareStatement("SELECT indexname FROM pg_indexes WHERE tablename = 'user_pinned_folders'").use { ps ->
                val names = ps.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.getString(1)) } }
                assertTrue("user_pinned_folders_user_order_idx" in names, names.toString())
                assertTrue("user_pinned_folders_pkey" in names, names.toString())
            }
        }
    }

    @Test
    fun `T1-7 무료 사용자도 공개 폴더를 참조하고 재호출은 멱등, 분류 쿼터는 그대로`() = testApplication {
        app()
        val owner = client.user("pro")
        val free = client.user()
        val f = folder(owner.id)
        val before = categoryCount(free.id)

        val first = client.pin(free, f).ok()
        assertEquals(true, first.getValue("pinned").jsonPrimitive.boolean)
        assertEquals(f.toString(), first.str("folderId"))
        assertEquals(1, first.getValue("pinnedCount").jsonPrimitive.int)
        val again = client.pin(free, f).ok()
        assertEquals(1, again.getValue("pinnedCount").jsonPrimitive.int)
        assertEquals(before, categoryCount(free.id))

        val me = client.call(HttpMethod.Get, "/api/v1/me", free).ok()
        assertEquals(10, me.getValue("limits").jsonObject.getValue("pinnedFolders").jsonPrimitive.int)
        assertEquals(1, me.getValue("usage").jsonObject.getValue("pinnedFolders").jsonPrimitive.int)

        val list = client.pins(free)
        assertEquals(1, list.size)
        val row = list.single()
        assertEquals(true, row.getValue("available").jsonPrimitive.boolean)
        assertEquals(JsonNull, row.getValue("unavailableReason"))
        assertEquals("Neo Soul", row.str("title"))
        assertEquals("user", row.str("kind"))
        assertEquals(owner.id.toString(), row.getValue("owner").jsonObject.str("id"))
        assertEquals(2, row.getValue("itemCount").jsonPrimitive.int)
        assertEquals("lb1v0000001", row.str("coverVideoId"))
        assertTrue(row.str("pinnedAt").endsWith("Z"))

        val detail = client.call(HttpMethod.Get, "/api/v1/community/folders/$f", free).ok()
        assertEquals(true, detail.getValue("folder").jsonObject.getValue("pinnedByMe").jsonPrimitive.boolean)
        val ownerView = client.call(HttpMethod.Get, "/api/v1/community/folders/$f", owner).ok()
        assertEquals(false, ownerView.getValue("folder").jsonObject.getValue("pinnedByMe").jsonPrimitive.boolean)

        val pinnedDetail = client.call(HttpMethod.Get, "$PINS/$f", free).ok()
        val items = pinnedDetail.getValue("items").jsonArray.map { it.jsonObject }
        assertEquals(listOf("lb1v0000001", "lb1v0000002"), items.map { it.str("videoId") })
        assertEquals(12.5, items.first().getValue("a").jsonPrimitive.double)

        // 원본 제목이 바뀌면 목록은 최신 제목, 스냅숏도 따라간다
        setFolder(f) { it[SharedFoldersTable.title] = "Neo Soul v2" }
        assertEquals("Neo Soul v2", client.pins(free).single().str("title"))
        assertEquals("Neo Soul v2", transaction(db) { UserPinnedFoldersTable.selectAll().single()[UserPinnedFoldersTable.titleSnapshot] })
    }

    @Test
    fun `T1-8 무료 11번째·유료 51번째 참조는 403, owner는 무제한`() = testApplication {
        app()
        val owner = client.user("pro")
        val free = client.user()
        val pro = client.user("pro")
        val admin = client.user(role = "owner")
        transaction(db) {
            for ((user, n) in listOf(free.id to 10, pro.id to 50, admin.id to 60)) {
                UserPinnedFoldersTable.batchInsert(1..n) { _ ->
                    this[UserPinnedFoldersTable.userId] = user
                    this[UserPinnedFoldersTable.folderId] = UUID.randomUUID()
                    this[UserPinnedFoldersTable.titleSnapshot] = "Old"
                }
            }
        }
        val f = folder(owner.id)

        val freeRes = client.pin(free, f)
        val err = assertStandardError(freeRes.bodyAsText(), 403, "PINNED_FOLDER_LIMIT_EXCEEDED")
        val detail = err.getValue("detail").jsonObject
        assertEquals("pinned_folders", detail.str("feature"))
        assertEquals(10, detail.getValue("limit").jsonPrimitive.int)
        assertEquals("free", detail.str("tier"))
        assertEquals("pro", detail.str("nextTier"))
        assertStandardError(client.pin(pro, f).bodyAsText(), 403, "PINNED_FOLDER_LIMIT_EXCEEDED")
        assertEquals(61, client.pin(admin, f).ok().getValue("pinnedCount").jsonPrimitive.int)

        // 하나 풀면 다시 참조할 수 있다(원본이 없는 행도 칸을 차지하고, 해제하면 빈다)
        val stale = transaction(db) {
            UserPinnedFoldersTable.selectAll().where { UserPinnedFoldersTable.userId eq free.id }.first()[UserPinnedFoldersTable.folderId]
        }
        assertEquals(9, client.unpin(free, stale).ok().getValue("pinnedCount").jsonPrimitive.int)
        assertEquals(10, client.pin(free, f).ok().getValue("pinnedCount").jsonPrimitive.int)
    }

    @Test
    fun `T1-9 내 폴더는 400, 비공개·숨김·무료 소유자·없는 폴더는 404, 형식 오류는 400`() = testApplication {
        app()
        val owner = client.user("pro")
        val freeOwner = client.user()
        val viewer = client.user()
        val mine = folder(owner.id)
        val priv = folder(owner.id).also { id -> setFolder(id) { it[SharedFoldersTable.isPublic] = false; it[SharedFoldersTable.autoSync] = false } }
        val hidden = folder(owner.id).also { id -> setFolder(id) { it[SharedFoldersTable.hiddenAt] = OffsetDateTime.now(ZoneOffset.UTC) } }
        val freeFolder = folder(freeOwner.id)

        assertStandardError(client.pin(owner, mine).bodyAsText(), 400, "INVALID_INPUT")
        for (id in listOf(priv, hidden, freeFolder, UUID.randomUUID())) {
            assertStandardError(client.pin(viewer, id).bodyAsText(), 404, "NOT_FOUND")
        }
        assertStandardError(client.call(HttpMethod.Put, "$PINS/not-a-uuid", viewer).bodyAsText(), 400, "INVALID_INPUT")
        assertTrue(client.pins(viewer).isEmpty())
        assertTrue(client.pins(owner).isEmpty())
    }

    @Test
    fun `T1-10 참조 후 원본 비공개·삭제·소유자 강등·숨김이면 행은 남고 available=false와 이유, 곡은 비운다`() = testApplication {
        app()
        val owner = client.user("pro")
        val downgraded = client.user("pro")
        val viewer = client.user()
        val priv = folder(owner.id, "Private later")
        val gone = folder(owner.id, "Deleted later")
        val demoted = folder(downgraded.id, "Demoted later")
        val hidden = folder(owner.id, "Hidden later")
        val curated = folder(null, "Curated", kind = SharedFolderSync.KIND_CURATED)
        for (id in listOf(priv, gone, demoted, hidden, curated)) client.pin(viewer, id).ok()

        setFolder(priv) { it[SharedFoldersTable.isPublic] = false; it[SharedFoldersTable.autoSync] = false }
        transaction(db) { SharedFoldersTable.deleteWhere { SharedFoldersTable.id eq gone } }
        TestTier.set(db, downgraded.id, "free")
        setFolder(hidden) { it[SharedFoldersTable.hiddenAt] = OffsetDateTime.now(ZoneOffset.UTC) }

        val byId = client.pins(viewer).associateBy { it.str("folderId") }
        assertEquals(5, byId.size, "참조 행은 하나도 사라지지 않는다")
        val expected = mapOf(priv to "private", gone to "deleted", demoted to "owner_downgraded", hidden to "hidden")
        for ((id, reason) in expected) {
            val row = byId.getValue(id.toString())
            assertEquals(false, row.getValue("available").jsonPrimitive.boolean, reason)
            assertEquals(reason, row.str("unavailableReason"))
            assertEquals(JsonNull, row.getValue("kind"))
            assertEquals(JsonNull, row.getValue("owner"))
            assertEquals(0, row.getValue("itemCount").jsonPrimitive.int)
            assertEquals(JsonNull, row.getValue("coverVideoId"))
            assertEquals(false, row.getValue("autoSync").jsonPrimitive.boolean)

            val detail = client.call(HttpMethod.Get, "$PINS/$id", viewer).ok()
            assertEquals(reason, detail.getValue("folder").jsonObject.str("unavailableReason"))
            assertTrue(detail.getValue("items").jsonArray.isEmpty(), "볼 수 없는 원본의 곡은 내보내지 않는다")
        }
        assertEquals("Deleted later", byId.getValue(gone.toString()).str("title"), "삭제된 원본은 핀 때 제목 스냅숏")
        val ok = byId.getValue(curated.toString())
        assertEquals(true, ok.getValue("available").jsonPrimitive.boolean)
        assertEquals("curated", ok.str("kind"))
        assertEquals(JsonNull, ok.getValue("owner"))
    }

    @Test
    fun `T1-11 원본이 삭제된 참조도 해제되고 재호출은 멱등`() = testApplication {
        app()
        val owner = client.user("pro")
        val viewer = client.user()
        val f = folder(owner.id)
        client.pin(viewer, f).ok()
        transaction(db) { SharedFoldersTable.deleteWhere { SharedFoldersTable.id eq f } }

        val first = client.unpin(viewer, f).ok()
        assertEquals(false, first.getValue("pinned").jsonPrimitive.boolean)
        assertEquals(0, first.getValue("pinnedCount").jsonPrimitive.int)
        val again = client.unpin(viewer, f).ok()
        assertEquals(false, again.getValue("pinned").jsonPrimitive.boolean)
        assertTrue(client.pins(viewer).isEmpty())
        assertStandardError(client.call(HttpMethod.Get, "$PINS/$f", viewer).bodyAsText(), 404, "NOT_FOUND")
    }

    @Test
    fun `T1-12 다른 사용자의 참조 행은 보이지 않고 상세는 404, 해제도 남의 행을 지우지 않는다`() = testApplication {
        app()
        val owner = client.user("pro")
        val a = client.user()
        val b = client.user()
        val f = folder(owner.id)
        client.pin(a, f).ok()

        assertStandardError(client.call(HttpMethod.Get, "$PINS/$f", b).bodyAsText(), 404, "NOT_FOUND")
        assertTrue(client.pins(b).isEmpty())
        assertEquals(0, client.unpin(b, f).ok().getValue("pinnedCount").jsonPrimitive.int)
        assertEquals(1, client.pins(a).size, "B의 해제는 A의 참조에 영향이 없다")
        val bView = client.call(HttpMethod.Get, "/api/v1/community/folders/$f", b).ok()
        assertEquals(false, bView.getValue("folder").jsonObject.getValue("pinnedByMe").jsonPrimitive.boolean)

        val anon = client.get(PINS)
        assertStandardError(anon.bodyAsText(), 401, "UNAUTHORIZED")
    }
}
