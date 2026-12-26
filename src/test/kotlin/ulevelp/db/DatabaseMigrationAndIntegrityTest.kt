package ulevelp.db

import com.zaxxer.hikari.HikariDataSource
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.flywaydb.core.Flyway
import org.jetbrains.exposed.exceptions.ExposedSQLException
import org.jetbrains.exposed.sql.Database
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.deleteAll
import org.jetbrains.exposed.sql.deleteWhere
import org.jetbrains.exposed.sql.insert
import org.jetbrains.exposed.sql.selectAll
import org.jetbrains.exposed.sql.transactions.transaction
import org.jetbrains.exposed.sql.update
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import ulevelp.security.CryptoService
import java.math.BigDecimal
import java.sql.DriverManager
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID
import javax.crypto.AEADBadTagException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlin.test.assertNull

class DatabaseMigrationAndIntegrityTest {

    companion object {
        private lateinit var dataSource: HikariDataSource
        private lateinit var db: Database
        private var migrationsExecutedCount: Int = 0
        private var targetSchemaVersion: String? = null

        val EXPECTED_TABLES = listOf(
            "users",
            "instrument_practice_settings",
            "instrument_practice_runs",
            "playlist_links",
            "playlist_link_items",
            "scores",
            "score_links",
            "score_link_revisions",
            "deleted_users",
            "profiles",
            "songs",
            "sessions",
            "takes",
            "notes",
            "note_folders",
            "note_docs",
            "note_files",
            "note_annotations",
            "analysis_jobs",
            "integrations",
            "notion_sync",
            "notion_links",
            "sync_outbox",
            "storage_trash",
            "categories",
            "song_categories",
            "progressions",
            "credit_ledger",
            "admin_audit",
            "video_titles",
            "verified_channels",
            "community_song_pick_logs",
            "shared_folders",
            "shared_folder_items",
            "follows",
            "folder_likes",
            "folder_reports",
            "user_pinned_folders",
            "song_presets",
            "shared_practice_cards",
            "shared_practice_card_reports",
            "shared_practice_card_likes",
            "community_share_consents",
            "shared_card_attachments",
            "shared_attachment_copy_log"
        )

        @JvmStatic
        @BeforeAll
        fun setUpDatabase() {
            val config = isolatedMigrationTestConfig()
            dataSource = DatabaseFactory.createDataSource(config)
            val migrateResult = DatabaseFactory.migrate(dataSource)
            migrationsExecutedCount = migrateResult.migrationsExecuted
            targetSchemaVersion = migrateResult.targetSchemaVersion
            println(
                "[Flyway] success=${migrateResult.success}, " +
                    "migrationsExecuted=${migrateResult.migrationsExecuted}, " +
                    "targetSchemaVersion=${migrateResult.targetSchemaVersion}"
            )
            db = DatabaseFactory.connect(dataSource)
        }

        @JvmStatic
        @AfterAll
        fun tearDownDatabase() {
            if (::dataSource.isInitialized) {
                dataSource.close()
            }
        }
    }

    @Test
    fun `V1 V30 classifies only matching available metadata`() {
        DatabaseFactory.createDataSource(isolatedMigrationTestConfig()).use { source ->
            Flyway.configure().dataSource(source).target("29").load().migrate()
            val uid = UUID.randomUUID()
            source.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("INSERT INTO users(id,email) VALUES ('$uid','v30@example.test')")
                    st.execute("""
                        INSERT INTO video_titles(video_id,title,author,is_available) VALUES
                        ('v3000000001','A','Channel',true), ('v3000000002','B','Channel',true),
                        ('v3000000004','D','Channel',false)
                    """)
                    st.execute("""
                        INSERT INTO songs(user_id,video_id,title,artist) VALUES
                        ('$uid','v3000000001','A',' Channel '), ('$uid','v3000000002','Mine','Other'),
                        ('$uid','v3000000003','C','Channel'), ('$uid','v3000000004','D','Channel')
                    """)
                }
                conn.commit()
            }
            assertEquals(1, DatabaseFactory.migrate(source).migrationsExecuted)
            transaction(DatabaseFactory.connect(source)) {
                val rows = SongsTable.selectAll().orderBy(SongsTable.videoId).toList()
                assertEquals(listOf("youtube", null, null, null), rows.map { it[SongsTable.titleSource] })
                assertEquals(listOf("", "Other", "Channel", "Channel"), rows.map { it[SongsTable.artist] })
                assertEquals(listOf(true, false, false, false), rows.map { it[SongsTable.artistConfirmed] })
            }
        }
    }

    @Test
    fun videoTitlesUpgradeUsesOriginalFetchTime() {
        DatabaseFactory.createDataSource(isolatedMigrationTestConfig()).use { source ->
            Flyway.configure().dataSource(source).target("16").load().migrate()
            val old = OffsetDateTime.parse("2026-01-01T00:00:00Z")
            source.connection.use { conn ->
                conn.prepareStatement("INSERT INTO video_titles (video_id, title, fetched_at) VALUES (?, ?, ?)").use {
                    it.setString(1, "cv1_upgrade")
                    it.setString(2, "Existing video")
                    it.setObject(3, old)
                    it.executeUpdate()
                }
                conn.commit()
            }
            assertEquals(14, DatabaseFactory.migrate(source).migrationsExecuted) // V17 through V30
            transaction(DatabaseFactory.connect(source)) {
                val video = VideoTitlesTable.selectAll().single()
                assertTrue(video[VideoTitlesTable.isAvailable])
                assertEquals("Existing video", video[VideoTitlesTable.title])
                assertEquals(old.toInstant(), video[VideoTitlesTable.checkedAt].toInstant())
            }
        }
    }

    @Test
    fun `NF1-V2 V22 keeps V21 attachment rows and expands only the MIME constraint`() {
        DatabaseFactory.createDataSource(isolatedMigrationTestConfig()).use { source ->
            Flyway.configure().dataSource(source).target("21").load().migrate()
            val uid = UUID.randomUUID()
            val doc = UUID.randomUUID()
            val existing = UUID.randomUUID()
            source.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("INSERT INTO users (id, email) VALUES ('$uid', 'nf1-fixture@example.test')")
                    st.execute("INSERT INTO note_docs (id, user_id, kind, title) VALUES ('$doc', '$uid', 'document', 'Old PDF')")
                    st.execute("""INSERT INTO note_files (id, user_id, doc_id, storage, storage_key, file_name, mime, size_bytes)
                        VALUES ('$existing', '$uid', '$doc', 'supabase', 'notes/old.pdf', 'old.pdf', 'application/pdf', 15)""")
                }
                conn.commit()
            }
            assertEquals(9, DatabaseFactory.migrate(source).migrationsExecuted) // V22 through V30
            source.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.executeQuery("SELECT mime, storage_key, user_id FROM note_files WHERE id = '$existing'").use { rs ->
                        assertTrue(rs.next())
                        assertEquals("application/pdf", rs.getString("mime"))
                        assertEquals("notes/old.pdf", rs.getString("storage_key"))
                        assertEquals(uid, rs.getObject("user_id", UUID::class.java))
                    }
                    st.executeQuery("SELECT relrowsecurity FROM pg_class WHERE oid = 'note_files'::regclass").use { rs ->
                        assertTrue(rs.next() && rs.getBoolean(1))
                    }
                    st.execute("UPDATE note_files SET mime = 'text/markdown' WHERE id = '$existing'")
                    val error = assertFailsWith<java.sql.SQLException> {
                        st.execute("UPDATE note_files SET mime = 'image/svg+xml' WHERE id = '$existing'")
                    }
                    assertEquals("23514", error.sqlState)
                }
                conn.rollback()
            }
        }
    }

    @BeforeEach
    fun cleanTables() {
        transaction(db) {
            StorageTrashTable.deleteAll()
            UsersTable.deleteAll()
        }
    }

    @Test
    fun `Flyway V1__init to V30__song_value_source migrations apply cleanly and create all domain tables`() {
        assertEquals("30", targetSchemaVersion)
        assertTrue(migrationsExecutedCount >= 30, "V1__init.sql ~ V30__song_value_source.sql migrations must have executed")
        assertEquals(EXPECTED_TABLES.sorted(), ALL_TABLES.map { it.tableName }.sorted())

        val actualTables = mutableListOf<String>()
        dataSource.connection.use { conn ->
            conn.prepareStatement(
                """
                SELECT table_name
                  FROM information_schema.tables
                 WHERE table_schema = 'public'
                   AND table_type = 'BASE TABLE'
                   AND table_name <> 'flyway_schema_history'
                 ORDER BY table_name
                """.trimIndent()
            ).use { ps ->
                ps.executeQuery().use { rs ->
                    while (rs.next()) {
                        actualTables.add(rs.getString("table_name"))
                    }
                }
            }
        }

        println("[Flyway] Created tables (${actualTables.size}): ${actualTables.joinToString(", ")}")
        assertEquals(EXPECTED_TABLES.sorted(), actualTables, "All domain tables must exist in PostgreSQL")

        // SEC-1(V21): 도메인 표는 모두 RLS가 켜져 있어야 한다(Supabase Data API 차단)
        val noRls = mutableListOf<String>()
        dataSource.connection.use { conn ->
            conn.prepareStatement(
                "SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity AND relname <> 'flyway_schema_history'"
            ).use { ps -> ps.executeQuery().use { rs -> while (rs.next()) noRls.add(rs.getString(1)) } }
        }
        assertEquals(emptyList<String>(), noRls, "RLS must be enabled on every domain table")

        // Verify Exposed table definitions query cleanly against migrated schema
        transaction(db) {
            for (table in ALL_TABLES) {
                assertEquals(0L, table.selectAll().count(), "Table ${table.tableName} should be empty initially")
            }
            VideoTitlesTable.insert {
                it[videoId] = "cv1_default"
                it[title] = "Migration default check"
            }
            val video = VideoTitlesTable.selectAll().single()
            assertTrue(video[VideoTitlesTable.isAvailable])
            assertEquals(video[VideoTitlesTable.fetchedAt].toInstant(), video[VideoTitlesTable.checkedAt].toInstant())
            VideoTitlesTable.deleteAll()
        }
    }

    @Test
    fun `composite foreign keys block sessions and takes from referencing another user's song or mismatched song`() {
        val userA = UUID.randomUUID()
        val userB = UUID.randomUUID()
        val songA1 = UUID.randomUUID()
        val songA2 = UUID.randomUUID()
        val songB1 = UUID.randomUUID()
        val sessionA1 = UUID.randomUUID()
        val today = LocalDate.of(2026, 10, 30)
        val now = OffsetDateTime.now(ZoneOffset.UTC)

        transaction(db) {
            UsersTable.insert {
                it[id] = userA
                it[email] = "userA@example.com"
            }
            UsersTable.insert {
                it[id] = userB
                it[email] = "userB@example.com"
            }

            SongsTable.insert {
                it[id] = songA1
                it[userId] = userA
                it[title] = "User A Song 1"
                it[videoId] = "dQw4w9WgXcQ"
            }
            SongsTable.insert {
                it[id] = songA2
                it[userId] = userA
                it[title] = "User A Song 2"
                it[videoId] = "3JZ_D3ELwOQ"
            }
            SongsTable.insert {
                it[id] = songB1
                it[userId] = userB
                it[title] = "User B Song 1"
                it[videoId] = "9bZkp7q19f0"
            }

            // 1. 정상 케이스: 사용자 A가 자신의 곡(songA1)에 대해 세션 및 녹음 생성
            SessionsTable.insert {
                it[id] = sessionA1
                it[userId] = userA
                it[songId] = songA1
                it[date] = today
                it[seconds] = 180
                it[loops] = 5
            }

            TakesTable.insert {
                it[userId] = userA
                it[sessionId] = sessionA1
                it[songId] = songA1
                it[recordedAt] = now
                it[durationSec] = 30
                it[mime] = "audio/webm"
                it[sizeBytes] = 120_000L
                it[storage] = "supabase"
                it[storageKey] = "$userA/take-valid.webm"
            }
        }

        // 2. 교차 사용자 세션 거부: 사용자 B가 사용자 A의 곡(songA1)을 가리키는 세션 INSERT 시도 -> 복합 FK (user_id, song_id) 위반 (23503)
        val crossUserSessionEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                SessionsTable.insert {
                    it[userId] = userB
                    it[songId] = songA1
                    it[date] = today
                    it[seconds] = 120
                }
            }
        }
        assertEquals("23503", crossUserSessionEx.sqlState, "Cross-user session INSERT must fail with FK violation 23503")

        // 3. 교차 사용자 녹음 거부: 사용자 B가 사용자 A의 세션/곡을 가리키는 녹음 INSERT 시도 -> 복합 FK (user_id, session_id, song_id) 위반 (23503)
        val crossUserTakeEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                TakesTable.insert {
                    it[userId] = userB
                    it[sessionId] = sessionA1
                    it[songId] = songA1
                    it[recordedAt] = now
                    it[durationSec] = 15
                    it[mime] = "audio/webm"
                    it[sizeBytes] = 50_000L
                    it[storage] = "supabase"
                    it[storageKey] = "$userB/take-cross-user.webm"
                }
            }
        }
        assertEquals("23503", crossUserTakeEx.sqlState, "Cross-user take INSERT must fail with FK violation 23503")

        // 4. 같은 사용자 내 다른 곡 불일치 녹음 거부: 사용자 A의 세션(songA1 소속)에 다른 곡(songA2)을 지정해 녹음 INSERT 시도 -> 복합 FK 위반 (23503)
        val mismatchedSongTakeEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                TakesTable.insert {
                    it[userId] = userA
                    it[sessionId] = sessionA1
                    it[songId] = songA2
                    it[recordedAt] = now
                    it[durationSec] = 15
                    it[mime] = "audio/webm"
                    it[sizeBytes] = 50_000L
                    it[storage] = "supabase"
                    it[storageKey] = "$userA/take-mismatched-song.webm"
                }
            }
        }
        assertEquals("23503", mismatchedSongTakeEx.sqlState, "Take with mismatched (session_id, song_id) must fail with FK violation 23503")
    }

    @Test
    fun `integrations table stores AES-256-GCM encrypted payload via Exposed and enforces 12-byte IV constraint`() {
        val masterKey = Base64.getEncoder().encodeToString(ByteArray(32) { (it + 7).toByte() })
        val crypto = CryptoService.fromBase64Key(masterKey)
        val userId = UUID.randomUUID()
        val otherUserId = UUID.randomUUID()
        val rawNotionToken = "ntn_9876543210abcdefghijABCDEFGHIJ1234"
        val payload = crypto.encryptProviderKey(userId, "notion", rawNotionToken, appId = "ulevelp")

        transaction(db) {
            UsersTable.insert {
                it[id] = userId
                it[email] = "crypto@example.com"
            }

            IntegrationsTable.insert {
                it[IntegrationsTable.userId] = userId
                it[appId] = "ulevelp"
                it[provider] = "notion"
                it[encryptedSecret] = payload.encryptedSecret
                it[iv] = payload.iv
                it[keyVersion] = payload.keyVersion
                it[hint] = payload.hint
                it[config] = buildJsonObject {
                    put("songsDbId", "a1b2c3d4e5f60718293a4b5c6d7e8f90")
                }
            }

            val row = IntegrationsTable.selectAll()
                .where { IntegrationsTable.userId eq userId }
                .single()

            val decrypted = crypto.decryptProviderKey(
                userId = row[IntegrationsTable.userId],
                provider = row[IntegrationsTable.provider],
                encryptedSecret = row[IntegrationsTable.encryptedSecret],
                iv = row[IntegrationsTable.iv],
                appId = row[IntegrationsTable.appId]
            )
            assertEquals(rawNotionToken, decrypted)
            assertEquals("1234", row[IntegrationsTable.hint])

            // 다른 사용자의 userId로 복호화 시도 시 AAD 불일치로 거부됨
            assertFailsWith<AEADBadTagException> {
                crypto.decryptProviderKey(
                    userId = otherUserId,
                    provider = row[IntegrationsTable.provider],
                    encryptedSecret = row[IntegrationsTable.encryptedSecret],
                    iv = row[IntegrationsTable.iv],
                    appId = row[IntegrationsTable.appId]
                )
            }
        }

        // 12바이트가 아닌 IV 저장 시 DB CHECK (octet_length(iv) = 12) 제약조건에 의해 거부됨 (23514)
        val badIvEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                IntegrationsTable.insert {
                    it[IntegrationsTable.userId] = userId
                    it[appId] = "guitar-practice"
                    it[provider] = "notion"
                    it[encryptedSecret] = payload.encryptedSecret
                    it[iv] = ByteArray(8)
                    it[keyVersion] = 1
                    it[hint] = "abcd"
                    it[config] = buildJsonObject {}
                }
            }
        }
        assertEquals("23514", badIvEx.sqlState, "IV length != 12 must fail with CHECK constraint violation 23514")

        // V6(M1-3b): BYOK 제거 — provider는 notion만(gemini 23514)
        val geminiEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                IntegrationsTable.insert {
                    it[IntegrationsTable.userId] = userId
                    it[appId] = "guitar-practice"
                    it[provider] = "gemini"
                    it[encryptedSecret] = payload.encryptedSecret
                    it[iv] = payload.iv
                    it[keyVersion] = 1
                    it[hint] = "abcd"
                    it[config] = buildJsonObject {}
                }
            }
        }
        assertEquals("23514", geminiEx.sqlState, "provider gemini must fail with CHECK constraint violation 23514 (V6)")
    }

    @Test
    fun `V7 credit cycle - 주기 두 열은 함께 채우거나 함께 비우고, 원장 period는 주기 키, topup은 period 필수`() {
        val userId = UUID.randomUUID()
        transaction(db) {
            UsersTable.insert {
                it[id] = userId
                it[email] = "cycle@example.com"
            }
            ProfilesTable.insert { it[id] = userId }
        }
        val next = OffsetDateTime.of(2026, 12, 6, 5, 3, 0, 0, ZoneOffset.UTC)
        // 한쪽만 채운 행은 거부(진행 파일 §6 — "A = B" CHECK는 한쪽만 채워 시험)
        for ((n, t) in listOf(next to null, null to "pro")) {
            val ex = assertFailsWith<ExposedSQLException>("next=$n tier=$t") {
                transaction(db) {
                    ProfilesTable.update({ ProfilesTable.id eq userId }) {
                        it[creditCycleNextAt] = n
                        it[creditCycleTier] = t
                    }
                }
            }
            assertEquals("23514", ex.sqlState)
        }
        val badTier = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                ProfilesTable.update({ ProfilesTable.id eq userId }) {
                    it[creditCycleNextAt] = next
                    it[creditCycleTier] = "free"
                }
            }
        }
        assertEquals("23514", badTier.sqlState, "주기 티어는 유료만")
        transaction(db) {
            ProfilesTable.update({ ProfilesTable.id eq userId }) {
                it[creditCycleNextAt] = next
                it[creditCycleTier] = "pro_plus"
            }
        }

        fun ledger(reason: String, period: String?) = transaction(db) {
            CreditLedgerTable.insert {
                it[CreditLedgerTable.userId] = userId
                it[bucket] = "monthly"
                it[delta] = 10
                it[balanceAfter] = 10
                it[CreditLedgerTable.reason] = reason
                it[CreditLedgerTable.period] = period
            }
        }
        ledger("monthly_grant", "2026-11-06T14:03")
        ledger("monthly_topup", "2026-11-06T14:03")
        ledger("monthly_expire", "2026-11") // 옛 달 키도 받는다(M1-3b, 운영 배포 전)
        for ((reason, period) in listOf(
            "monthly_topup" to null,
            "monthly_grant" to "2026-11-06",
            "monthly_grant" to "2026-11-06T24:00",
            "monthly_grant" to "2026-11-06 14:03",
            "admin_adjust" to "2026-11-06T14:03",
            "monthly_bonus" to "2026-11-06T14:03"
        )) {
            val ex = assertFailsWith<ExposedSQLException>("$reason $period") { ledger(reason, period) }
            assertEquals("23514", ex.sqlState, "$reason $period")
        }
        val dup = assertFailsWith<ExposedSQLException> { ledger("monthly_grant", "2026-11-06T14:03") }
        assertEquals("23505", dup.sqlState, "같은 주기 키 지급은 한 번(credit_ledger_period_uq)")
        transaction(db) { UsersTable.deleteWhere { id eq userId } }
    }

    @Test
    fun `check constraints on songs and cascade delete vs storage_trash retention work as designed`() {
        val userId = UUID.randomUUID()

        transaction(db) {
            UsersTable.insert {
                it[id] = userId
                it[email] = "cascade@example.com"
            }
            ProfilesTable.insert {
                it[id] = userId
                it[displayName] = "Cascade Tester"
            }
            StorageTrashTable.insert {
                it[storageKey] = "$userId/orphan-take.webm"
            }
        }

        // a >= b 구간 역전 시 CHECK (a IS NULL OR b IS NULL OR a < b) 거부 (23514)
        val invalidLoopRangeEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                SongsTable.insert {
                    it[SongsTable.userId] = userId
                    it[title] = "Invalid A/B Loop"
                    it[videoId] = "dQw4w9WgXcQ"
                    it[a] = BigDecimal("30.0")
                    it[b] = BigDecimal("15.0")
                }
            }
        }
        assertEquals("23514", invalidLoopRangeEx.sqlState)

        // 사용자 삭제 시 profiles는 CASCADE 삭제되지만 storage_trash는 유지되어야 함
        transaction(db) {
            UsersTable.deleteWhere { id eq userId }
            assertEquals(0L, ProfilesTable.selectAll().where { ProfilesTable.id eq userId }.count())
            assertEquals(1L, StorageTrashTable.selectAll().count())
        }
    }

    @Test
    fun `categories block duplicate names and song_categories block cross-user links`() {
        val userA = UUID.randomUUID()
        val userB = UUID.randomUUID()
        val songA = UUID.randomUUID()
        val categoryA = UUID.randomUUID()
        val categoryB = UUID.randomUUID()

        transaction(db) {
            UsersTable.insert { it[id] = userA; it[email] = "catA@example.com" }
            UsersTable.insert { it[id] = userB; it[email] = "catB@example.com" }
            SongsTable.insert {
                it[id] = songA
                it[userId] = userA
                it[title] = "User A Song"
                it[videoId] = "dQw4w9WgXcQ"
            }
            CategoriesTable.insert { it[id] = categoryA; it[userId] = userA; it[name] = "Jazz" }
            CategoriesTable.insert { it[id] = categoryB; it[userId] = userB; it[name] = "Jazz" }
            // 정상: 내 곡 + 내 분류
            SongCategoriesTable.insert {
                it[userId] = userA
                it[songId] = songA
                it[categoryId] = categoryA
            }
        }

        // 같은 사용자 안에서 대소문자만 다른 이름은 고유 인덱스 위반 (23505)
        val dupNameEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                CategoriesTable.insert { it[userId] = userA; it[name] = "JAZZ" }
            }
        }
        assertEquals("23505", dupNameEx.sqlState)

        // 공백뿐인 이름은 CHECK 위반 (23514)
        val blankNameEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                CategoriesTable.insert { it[userId] = userA; it[name] = "   " }
            }
        }
        assertEquals("23514", blankNameEx.sqlState)

        // 내 곡에 남의 분류 연결은 복합 FK (user_id, category_id) 위반 (23503)
        val crossUserEx = assertFailsWith<ExposedSQLException> {
            transaction(db) {
                SongCategoriesTable.insert {
                    it[userId] = userA
                    it[songId] = songA
                    it[categoryId] = categoryB
                }
            }
        }
        assertEquals("23503", crossUserEx.sqlState)

        // 분류 삭제 시 연결만 CASCADE로 지워지고 곡은 남는다
        transaction(db) {
            CategoriesTable.deleteWhere { id eq categoryA }
            assertEquals(0L, SongCategoriesTable.selectAll().count())
            assertEquals(1L, SongsTable.selectAll().where { SongsTable.id eq songA }.count())
        }
    }

    @Test
    fun `progressions checks, note SET NULL, unique note index and no progression entity in outbox`() {
        val userId = UUID.randomUUID()
        val noteId = UUID.randomUUID()
        val chords = kotlinx.serialization.json.Json.parseToJsonElement("""[{"symbol":"C"}]""")

        transaction(db) {
            UsersTable.insert { it[id] = userId; it[email] = "prog@example.com" }
            NotesTable.insert {
                it[id] = noteId
                it[NotesTable.userId] = userId
                it[videoId] = "dQw4w9WgXcQ"
                it[title] = "노트"
                it[tags] = listOf("화성")
                it[analysis] = buildJsonObject {}
            }
            ProgressionsTable.insert {
                it[ProgressionsTable.userId] = userId
                it[kind] = "analysis"
                it[origin] = "ai"
                it[route] = "note"
                it[evidence] = "화면"
                it[title] = "노트 진행"
                it[ProgressionsTable.chords] = chords
                it[ProgressionsTable.noteId] = noteId
                it[noteProgIndex] = 0
            }
            // 새 칼럼 기본값
            assertEquals(false, NotesTable.selectAll().where { NotesTable.id eq noteId }.single()[NotesTable.collectProgressions])
        }

        fun insertBad(block: org.jetbrains.exposed.sql.statements.InsertStatement<Number>.() -> Unit): String =
            assertFailsWith<ExposedSQLException> {
                transaction(db) {
                    ProgressionsTable.insert {
                        it[ProgressionsTable.userId] = userId
                        it[kind] = "reference"
                        it[origin] = "manual"
                        it[route] = "manual"
                        it[title] = "t"
                        it[ProgressionsTable.chords] = chords
                        it.block()
                    }
                }
            }.sqlState

        // 레퍼런스는 직접 입력만, 근거는 AI 행만, 키 형식, 빈 코드 배열, 구간 역전 → CHECK (23514)
        assertEquals("23514", insertBad { this[ProgressionsTable.route] = "note" })
        assertEquals("23514", insertBad { this[ProgressionsTable.evidence] = "화면" })
        assertEquals("23514", insertBad { this[ProgressionsTable.key] = "F major" })
        assertEquals("23514", insertBad { this[ProgressionsTable.chords] = kotlinx.serialization.json.JsonArray(emptyList()) })
        assertEquals("23514", insertBad { this[ProgressionsTable.startSec] = 30; this[ProgressionsTable.endSec] = 10 })
        assertEquals("23514", insertBad { this[ProgressionsTable.title] = "  " })
        // 같은 노트 같은 순번 두 번 → 23505
        assertEquals("23505", insertBad {
            this[ProgressionsTable.kind] = "analysis"
            this[ProgressionsTable.route] = "note"
            this[ProgressionsTable.noteId] = noteId
            this[ProgressionsTable.noteProgIndex] = 0
        })

        transaction(db) {
            // analysis_jobs.kind 기본 note
            AnalysisJobsTable.insert {
                it[AnalysisJobsTable.userId] = userId
                it[url] = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
                it[tags] = listOf("화성")
            }
            assertEquals("note", AnalysisJobsTable.selectAll().single()[AnalysisJobsTable.kind])

            // 노트 삭제 → 진행은 남고 note_id만 NULL
            NotesTable.deleteWhere { id eq noteId }
            val row = ProgressionsTable.selectAll().single()
            assertEquals(null, row[ProgressionsTable.noteId])
        }
        // 노션 연동은 동결(계획/앱_명세.md §5) — 코드 진행은 노션 대상이 아니다
        for (bad in listOf("progression", "chord")) {
            val badEntity = assertFailsWith<ExposedSQLException> {
                transaction(db) {
                    SyncOutboxTable.insert {
                        it[SyncOutboxTable.userId] = userId
                        it[entity] = bad
                        it[entityId] = UUID.randomUUID()
                        it[op] = "upsert"
                    }
                }
            }
            assertEquals("23514", badEntity.sqlState)
        }

        // 사용자 삭제 → CASCADE
        transaction(db) {
            UsersTable.deleteWhere { id eq userId }
            assertEquals(0L, ProgressionsTable.selectAll().count())
        }
    }

    @Test
    fun `V12 share attachment CHECK and partial UNIQUE constraints enforce key format and status invariants`() {
        val userId = UUID.randomUUID()
        val songId = UUID.randomUUID()
        val sessionId = UUID.randomUUID()
        val takeId = UUID.randomUUID()
        val now = OffsetDateTime.now(ZoneOffset.UTC)

        transaction(db) {
            UsersTable.insert { it[id] = userId; it[email] = "v12@example.com" }
            SongsTable.insert { it[id] = songId; it[SongsTable.userId] = userId; it[title] = "S"; it[videoId] = "dQw4w9WgXcQ" }
            SessionsTable.insert { it[id] = sessionId; it[SessionsTable.userId] = userId; it[SessionsTable.songId] = songId; it[date] = LocalDate.now(); it[seconds] = 60 }
            TakesTable.insert {
                it[id] = takeId; it[TakesTable.userId] = userId; it[TakesTable.sessionId] = sessionId; it[TakesTable.songId] = songId
                it[recordedAt] = now; it[durationSec] = 30; it[mime] = "audio/webm"; it[sizeBytes] = 100L
                it[storage] = "supabase"; it[storageKey] = "$userId/take.weba"
            }
        }

        // 1. shared/{uuid}.weba 허용, .webm 거부 (23514)
        val readyId = UUID.randomUUID()
        transaction(db) {
            SharedCardAttachmentsTable.insert {
                it[id] = readyId; it[SharedCardAttachmentsTable.sessionId] = sessionId; it[SharedCardAttachmentsTable.userId] = userId
                it[kind] = "audio_copy"; it[sourceTakeId] = takeId; it[storageKey] = "shared/$readyId.weba"
                it[mime] = "audio/webm"; it[sizeBytes] = 100L; it[durationSec] = 30
                it[status] = "ready"; it[originalConfirmedAt] = now; it[readyAt] = now
            }
        }

        fun insertBadAttachment(block: org.jetbrains.exposed.sql.statements.InsertStatement<Number>.() -> Unit): String =
            assertFailsWith<ExposedSQLException> {
                val id = UUID.randomUUID()
                transaction(db) {
                    SharedCardAttachmentsTable.insert {
                        it[SharedCardAttachmentsTable.id] = id
                        it[SharedCardAttachmentsTable.sessionId] = sessionId
                        it[SharedCardAttachmentsTable.userId] = userId
                        it[kind] = "audio_copy"
                        it[sourceTakeId] = takeId
                        it[storageKey] = "shared/$id.weba"
                        it[mime] = "audio/webm"
                        it[sizeBytes] = 100L
                        it[durationSec] = 30
                        it[status] = "copying"
                        it[originalConfirmedAt] = now
                        it.block()
                    }
                }
            }.sqlState

        val badKeyId = UUID.randomUUID()
        assertEquals("23514", insertBadAttachment { this[SharedCardAttachmentsTable.id] = badKeyId; this[SharedCardAttachmentsTable.storageKey] = "shared/$badKeyId.webm" })
        assertEquals("23514", insertBadAttachment { this[SharedCardAttachmentsTable.sizeBytes] = 0L })
        assertEquals("23514", insertBadAttachment { this[SharedCardAttachmentsTable.sizeBytes] = 10_485_761L })
        assertEquals("23514", insertBadAttachment { this[SharedCardAttachmentsTable.durationSec] = -1 })
        assertEquals("23514", insertBadAttachment { this[SharedCardAttachmentsTable.durationSec] = 301 })
        assertEquals("23514", insertBadAttachment { this[SharedCardAttachmentsTable.status] = "ready"; this[SharedCardAttachmentsTable.readyAt] = null })
        assertEquals("23514", insertBadAttachment { this[SharedCardAttachmentsTable.status] = "copying"; this[SharedCardAttachmentsTable.readyAt] = now })

        // 2. 부분 UNIQUE 위반: 같은 session에 두 번째 ready (23505)
        assertEquals("23505", insertBadAttachment { this[SharedCardAttachmentsTable.status] = "ready"; this[SharedCardAttachmentsTable.readyAt] = now })

        // 3. 부분 UNIQUE 위반: 같은 user에 두 번째 copying (23505)
        val copyingId = UUID.randomUUID()
        transaction(db) {
            SharedCardAttachmentsTable.insert {
                it[id] = copyingId; it[SharedCardAttachmentsTable.sessionId] = sessionId; it[SharedCardAttachmentsTable.userId] = userId
                it[kind] = "audio_copy"; it[sourceTakeId] = takeId; it[storageKey] = "shared/$copyingId.weba"
                it[mime] = "audio/webm"; it[sizeBytes] = 100L; it[durationSec] = 30
                it[status] = "copying"; it[originalConfirmedAt] = now
            }
        }
        assertEquals("23505", insertBadAttachment { this[SharedCardAttachmentsTable.status] = "copying" })

        // 4. community_share_consents action CHECK (23514)
        assertEquals("23514", assertFailsWith<ExposedSQLException> {
            transaction(db) {
                CommunityShareConsentsTable.insert {
                    it[CommunityShareConsentsTable.userId] = userId
                    it[action] = "invalid"
                    it[noticeVersion] = 1
                }
            }
        }.sqlState)
    }

    @Test
    fun `SL2-K11 V14 마이그레이션은 기존 순서를 보존하고 updated_at 불변이며 트리거 기본값과 다른 사용자 격리를 지킨다`() {
        val schema = "v14_check_schema"
        val userA = UUID.randomUUID()
        val userB = UUID.randomUUID()
        val sDone = UUID.randomUUID()
        val sPracticing = UUID.randomUUID()
        val sPaused = UUID.randomUUID()
        val sB = UUID.randomUUID()

        dataSource.connection.use { conn ->
            conn.createStatement().use { st ->
                st.execute("DROP SCHEMA IF EXISTS $schema CASCADE")
                st.execute("CREATE SCHEMA $schema")
            }
            if (!conn.autoCommit) conn.commit()
        }

        try {
            Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .locations("classpath:db/migration")
                .target("13")
                .load()
                .migrate()

            val tDone = java.sql.Timestamp.from(java.time.Instant.parse("2026-11-10T01:00:00Z"))
            val tPracticing = java.sql.Timestamp.from(java.time.Instant.parse("2026-11-08T01:00:00Z"))
            val tPaused = java.sql.Timestamp.from(java.time.Instant.parse("2026-11-09T01:00:00Z"))
            val tB = java.sql.Timestamp.from(java.time.Instant.parse("2026-11-07T01:00:00Z"))

            dataSource.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("SET search_path TO $schema")
                    st.execute("INSERT INTO users (id, email) VALUES ('$userA', 'k11a@example.com'), ('$userB', 'k11b@example.com')")
                    st.execute(
                        """
                        INSERT INTO songs (id, user_id, title, video_id, status, last_date, updated_at) VALUES
                        ('$sDone', '$userA', 'Done', 'aaaaaaaaaaa', 'done', '2026-11-10', '$tDone'),
                        ('$sPracticing', '$userA', 'Practicing', 'bbbbbbbbbbb', 'practicing', '2026-11-08', '$tPracticing'),
                        ('$sPaused', '$userA', 'Paused', 'ccccccccccc', 'paused', '2026-11-09', '$tPaused'),
                        ('$sB', '$userB', 'UserB', 'ddddddddddd', 'practicing', '2026-11-07', '$tB')
                        """.trimIndent()
                    )
                }
                if (!conn.autoCommit) conn.commit()
            }

            Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .locations("classpath:db/migration")
                .target("14")
                .load()
                .migrate()

            val rows = mutableMapOf<UUID, Pair<Int, Long>>()
            dataSource.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("SET search_path TO $schema")
                    st.executeQuery("SELECT id, sort_order, updated_at FROM songs").use { rs ->
                        while (rs.next()) {
                            rows[rs.getObject("id", UUID::class.java)] =
                                rs.getInt("sort_order") to rs.getTimestamp("updated_at").toInstant().toEpochMilli()
                        }
                    }
                }
            }

            // (a) 옛 LIST_ORDER(practicing -> paused -> done) 그대로 0, 1, 2 보존 및 updated_at 불변
            assertEquals(0 to tPracticing.time, rows[sPracticing])
            assertEquals(1 to tPaused.time, rows[sPaused])
            assertEquals(2 to tDone.time, rows[sDone])
            assertEquals(0 to tB.time, rows[sB])

            // (b) 값 없이 넣은 새 곡 = 그 사용자 최솟값 - 1 (-1), (c) 다른 사용자 곡 무영향
            val newA = UUID.randomUUID()
            dataSource.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("SET search_path TO $schema")
                    st.execute("INSERT INTO songs (id, user_id, title, video_id) VALUES ('$newA', '$userA', 'NewA', 'eeeeeeeeeee')")
                    st.executeQuery("SELECT sort_order FROM songs WHERE id = '$newA'").use { rs ->
                        assertTrue(rs.next())
                        assertEquals(-1, rs.getInt("sort_order"))
                    }
                    st.executeQuery("SELECT sort_order FROM songs WHERE id = '$sB'").use { rs ->
                        assertTrue(rs.next())
                        assertEquals(0, rs.getInt("sort_order"))
                    }
                }
                if (!conn.autoCommit) conn.commit()
            }
        } finally {
            dataSource.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("SET search_path TO public")
                    st.execute("DROP SCHEMA IF EXISTS $schema CASCADE")
                }
                if (!conn.autoCommit) conn.commit()
            }
        }
    }

    @Test
    fun `TB1-M1~M3 V15는 기존 곡을 youtube로 보존하고 칸 모양과 부분 유니크를 강제한다`() {
        val schema = "v15_check_schema"
        val user = UUID.randomUUID()
        val song = UUID.randomUUID()
        fun exec(sql: String) = dataSource.connection.use { conn ->
            conn.createStatement().use { st ->
                st.execute("SET search_path TO $schema")
                st.execute(sql)
            }
            if (!conn.autoCommit) conn.commit()
        }
        fun sqlState(sql: String): String? = assertFailsWith<java.sql.SQLException> { exec(sql) }.sqlState
        fun migrateTo(v: String) = Flyway.configure().dataSource(dataSource).schemas(schema)
            .locations("classpath:db/migration").target(v).load().migrate()

        dataSource.connection.use { conn ->
            conn.createStatement().use { st ->
                st.execute("DROP SCHEMA IF EXISTS $schema CASCADE")
                st.execute("CREATE SCHEMA $schema")
            }
            if (!conn.autoCommit) conn.commit()
        }
        try {
            migrateTo("14")
            val t0 = java.sql.Timestamp.from(java.time.Instant.parse("2026-11-20T01:00:00Z"))
            exec("INSERT INTO users (id, email) VALUES ('$user', 'tb1m@example.com')")
            exec("INSERT INTO songs (id, user_id, title, video_id, updated_at) VALUES ('$song', '$user', 'Old', 'aaaaaaaaaaa', '$t0')")
            migrateTo("15")

            // M1: 기존 곡은 youtube, tab_* 비어 있음, updated_at 불변
            dataSource.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("SET search_path TO $schema")
                    st.executeQuery("SELECT media_type, tab_storage_key, updated_at FROM songs WHERE id = '$song'").use { rs ->
                        assertTrue(rs.next())
                        assertEquals("youtube", rs.getString("media_type"))
                        assertEquals(null, rs.getString("tab_storage_key"))
                        assertEquals(t0.time, rs.getTimestamp("updated_at").time)
                    }
                }
            }

            // M2: 칸 모양 CHECK (23514 check_violation)
            assertEquals("23514", sqlState("INSERT INTO songs (user_id, title, video_id) VALUES ('$user', 'NoVideo', NULL)"))
            assertEquals("23514", sqlState(
                "INSERT INTO songs (user_id, title, media_type) VALUES ('$user', 'TabNoKey', 'tab')"))
            assertEquals("23514", sqlState(
                "INSERT INTO songs (user_id, title, media_type, video_id, tab_storage_key, tab_file_name, tab_file_size, tab_format) " +
                    "VALUES ('$user', 'TabWithVideo', 'tab', 'bbbbbbbbbbb', 'tabs/x/1.gp', 'a.gp', 10, 'gp')"))
            assertEquals("23514", sqlState(
                "INSERT INTO songs (user_id, title, media_type, tab_storage_key, tab_file_name, tab_file_size, tab_format) " +
                    "VALUES ('$user', 'BadFormat', 'tab', 'tabs/x/2.gp5', 'a.gp5', 10, 'gp5')"))
            assertEquals("23514", sqlState(
                "INSERT INTO songs (user_id, title, video_id, tab_file_name) VALUES ('$user', 'YtWithTab', 'ccccccccccc', 'a.gp')"))

            // M3: 같은 video_id 두 번은 거부(23505), video_id 없는 TAB 곡 둘은 허용, 같은 저장소 키는 거부
            assertEquals("23505", sqlState("INSERT INTO songs (user_id, title, video_id) VALUES ('$user', 'Dup', 'aaaaaaaaaaa')"))
            exec("INSERT INTO songs (user_id, title, media_type, tab_storage_key, tab_file_name, tab_file_size, tab_format) " +
                "VALUES ('$user', 'Tab1', 'tab', 'tabs/x/3.gp', 'a.gp', 10, 'gp'), ('$user', 'Tab2', 'tab', 'tabs/x/4.xml', 'b.xml', 20, 'xml')")
            assertEquals("23505", sqlState(
                "INSERT INTO songs (user_id, title, media_type, tab_storage_key, tab_file_name, tab_file_size, tab_format) " +
                    "VALUES ('$user', 'Tab3', 'tab', 'tabs/x/3.gp', 'c.gp', 10, 'gp')"))

            // M4(TX-2, V20): TAB 행은 지워지고 유튜브 곡은 남으며, tab_* 칸·media_type이 사라지고 video_id는 다시 NOT NULL
            val v20 = Flyway.configure().dataSource(dataSource).schemas(schema)
                .locations("classpath:db/migration").target("20").load().migrate()
            assertTrue(v20.migrationsExecuted >= 1)
            dataSource.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("SET search_path TO $schema")
                    st.executeQuery("SELECT count(*) FROM songs").use { rs -> assertTrue(rs.next()); assertEquals(1, rs.getInt(1)) }
                    st.executeQuery("SELECT count(*) FROM information_schema.columns WHERE table_schema = '$schema' AND table_name = 'songs' " +
                        "AND column_name IN ('media_type','tab_storage_key','tab_file_name','tab_file_size','tab_format')").use { rs ->
                        assertTrue(rs.next()); assertEquals(0, rs.getInt(1))
                    }
                }
            }
            assertEquals("23502", sqlState("INSERT INTO songs (user_id, title, video_id) VALUES ('$user', 'NoVideo', NULL)"))
            assertEquals("23505", sqlState("INSERT INTO songs (user_id, title, video_id) VALUES ('$user', 'Dup', 'aaaaaaaaaaa')"))
        } finally {
            dataSource.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("SET search_path TO public")
                    st.execute("DROP SCHEMA IF EXISTS $schema CASCADE")
                }
                if (!conn.autoCommit) conn.commit()
            }
        }
    }

    @Test
    fun `DC-S V24 upgrade preserves rows and privileges and enforces defaults checks and cascade`() {
        DatabaseFactory.createDataSource(isolatedMigrationTestConfig()).use { source ->
            Flyway.configure().dataSource(source).target("24").load().migrate()
            val user = UUID.randomUUID()
            val song = UUID.randomUUID()
            val score = UUID.randomUUID()
            fun snapshot() = source.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.executeQuery("""
                        SELECT to_jsonb(l) - 'sections', to_jsonb(p) - 'wait_sec',
                               (SELECT jsonb_agg(jsonb_build_array(relname,relrowsecurity,relacl) ORDER BY relname)
                                FROM pg_class WHERE oid IN ('score_links'::regclass,'song_presets'::regclass))
                        FROM score_links l CROSS JOIN song_presets p
                    """).use { rs ->
                        assertTrue(rs.next())
                        List(3) { rs.getString(it + 1) }.also { assertTrue(!rs.next()) }
                    }
                }
            }
            source.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.execute("INSERT INTO users(id,email) VALUES ('$user','dc@example.test')")
                    st.execute("INSERT INTO songs(id,user_id,title,video_id) VALUES ('$song','$user','곡','12345678901')")
                    st.execute("INSERT INTO sessions(id,user_id,song_id,date,seconds) VALUES (gen_random_uuid(),'$user','$song',CURRENT_DATE,60)")
                    st.execute("INSERT INTO scores(id,user_id,title,storage_key,mime,size_bytes) VALUES ('$score','$user','악보','dc.pdf','application/pdf',10)")
                    st.execute("""INSERT INTO score_links(song_id,user_id,score_id,anchors,rev)
                        VALUES ('$song','$user','$score','[{"measureId":"m1","videoSec":1}]',7)""")
                    st.execute("INSERT INTO song_presets(song_id,user_id,name,a,b,rate,completed) VALUES ('$song','$user','A',1,3,0.75,true)")
                }
                conn.commit()
            }
            val before = snapshot()
            assertEquals(6, DatabaseFactory.migrate(source).migrationsExecuted)
            assertEquals(0, DatabaseFactory.migrate(source).migrationsExecuted)
            assertEquals(before, snapshot())
            source.connection.use { conn ->
                conn.createStatement().use { st ->
                    st.executeQuery("SELECT last_practiced_at FROM sessions WHERE song_id='$song'").use {
                        assertTrue(it.next())
                        assertNull(it.getObject(1))
                    }
                }
                conn.createStatement().use { st ->
                    st.executeQuery("SELECT sections,wait_sec FROM score_links CROSS JOIN song_presets").use {
                        assertTrue(it.next())
                        assertEquals("[]", it.getString(1))
                        assertEquals(0, it.getInt(2))
                    }
                    for ((sql, state) in listOf(
                        "score_links SET sections=NULL" to "23502",
                        "score_links SET sections='{}'" to "23514",
                        "score_links SET sections=(SELECT jsonb_agg(i) FROM generate_series(1,101) i)" to "23514",
                        "song_presets SET wait_sec=NULL" to "23502",
                        "song_presets SET wait_sec=2" to "23514"
                    )) {
                        assertEquals(state, assertFailsWith<java.sql.SQLException> { st.execute("UPDATE $sql") }.sqlState)
                        conn.rollback()
                    }
                    for (parent in listOf("scores", "songs", "users")) {
                        assertEquals(1, st.executeUpdate("DELETE FROM $parent"))
                        st.executeQuery("SELECT (SELECT count(*) FROM score_links), (SELECT count(*) FROM song_presets)").use {
                            assertTrue(it.next())
                            assertEquals(0, it.getInt(1))
                            assertEquals(if (parent == "scores") 1 else 0, it.getInt(2))
                        }
                        conn.rollback()
                    }
                }
            }
        }
    }
}


// Test classes may run in either order while sharing the container.
internal fun isolatedMigrationTestConfig(): DatabaseConfig {
    val base = PostgresTestContainer.getConfig()
    val name = "ulevelp_cv1_" + UUID.randomUUID().toString().replace("-", "")
    DriverManager.getConnection(base.jdbcUrl, base.username, base.password).use { connection ->
        connection.createStatement().use { it.executeUpdate("CREATE DATABASE $name") }
    }
    return base.copy(jdbcUrl = base.jdbcUrl.substringBeforeLast('/') + "/" + name)
}
