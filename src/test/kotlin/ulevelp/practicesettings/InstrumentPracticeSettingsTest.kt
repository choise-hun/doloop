package ulevelp.practicesettings

import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.http.content.OutgoingContent
import io.ktor.server.testing.*
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import org.flywaydb.core.Flyway
import org.jetbrains.exposed.sql.selectAll
import org.jetbrains.exposed.sql.transactions.transaction
import ulevelp.db.DatabaseFactory
import ulevelp.db.InstrumentPracticeSettingsTable as Settings
import ulevelp.db.isolatedMigrationTestConfig
import ulevelp.service.InstrumentPracticeSettingsService
import ulevelp.service.PracticeSettingsUpdate
import ulevelp.support.TestJwt
import ulevelp.support.assertStandardError
import ulevelp.support.configureApiTestApp
import java.sql.Connection
import java.sql.SQLException
import java.util.UUID
import kotlin.test.*

class InstrumentPracticeSettingsTest {
    private val path = "/api/v1/me/instrument-practice-settings"
    private val a = UUID.randomUUID()
    private val b = UUID.randomUUID()
    private fun token(id: UUID) = TestJwt.token(id, "$id@example.test")

    private suspend fun HttpResponse.read(): JsonObject {
        assertEquals(HttpStatusCode.OK, status)
        assertEquals("no-store", headers[HttpHeaders.CacheControl])
        return Json.parseToJsonElement(bodyAsText()).jsonObject
    }

    private suspend fun HttpResponse.error(status: Int, code: String): JsonObject {
        assertEquals(status, this.status.value)
        assertEquals("no-store", headers[HttpHeaders.CacheControl])
        return assertStandardError(bodyAsText(), status, code)
    }

    private fun putBody(revision: Int, preferences: JsonObject) = buildJsonObject {
        put("expectedRevision", revision)
        put("preferences", preferences)
    }

    private fun JsonObject.with(key: String, value: JsonElement) = JsonObject(this + (key to value))

    @Test
    fun `upgrade preserves profiles and checks settings table privileges`() {
        val config = isolatedMigrationTestConfig()
        DatabaseFactory.createDataSource(config).use { source ->
            Flyway.configure().dataSource(source).target("22").load().migrate()
            source.connection.use { con ->
                con.createStatement().use { st ->
                    st.execute("INSERT INTO users (id,email) VALUES ('$a','existing@example.test')")
                    st.execute("INSERT INTO profiles (id,display_name) VALUES ('$a','Existing')")
                    st.execute("""
                        DO $$ BEGIN
                        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
                        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
                        END $$;
                    """.trimIndent())
                    st.execute("ALTER DEFAULT PRIVILEGES GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO PUBLIC, anon, authenticated")
                }
                con.commit()
            }
            assertEquals(8, DatabaseFactory.migrate(source).migrationsExecuted) // V23 through V30
            source.connection.use { con ->
                con.createStatement().use { st ->
                    st.executeQuery("SELECT display_name FROM profiles WHERE id='$a'").use {
                        assertTrue(it.next())
                        assertEquals("Existing", it.getString(1))
                    }
                    st.executeQuery("SELECT count(*) FROM instrument_practice_settings").use {
                        assertTrue(it.next())
                        assertEquals(0, it.getInt(1))
                    }
                    st.executeQuery("SELECT relrowsecurity FROM pg_class WHERE oid='instrument_practice_settings'::regclass").use {
                        assertTrue(it.next() && it.getBoolean(1))
                    }
                    for (role in listOf("anon", "authenticated")) {
                        for (privilege in listOf("SELECT", "INSERT", "UPDATE", "DELETE")) {
                            st.executeQuery("SELECT has_table_privilege('$role', 'instrument_practice_settings', '$privilege')").use {
                                assertTrue(it.next())
                                assertFalse(it.getBoolean(1), "$role $privilege")
                            }
                        }
                    }
                }
            }
            for (role in listOf("anon", "authenticated")) {
                source.connection.use { con ->
                    con.createStatement().use { st ->
                        st.execute("SET LOCAL ROLE $role")
                        val denied = assertFailsWith<SQLException> {
                            st.executeQuery("SELECT * FROM instrument_practice_settings")
                        }
                        assertEquals("42501", denied.sqlState)
                    }
                    con.rollback()
                }
            }
        }
    }

    @Test
    fun `protected API validates, isolates and serializes first and later writes`() = testApplication {
        val config = isolatedMigrationTestConfig()
        val (source, db) = DatabaseFactory.init(config)
        source.use {
            configureApiTestApp(config)
            suspend fun get(id: UUID, query: String = "") = client.get(path + query) { bearerAuth(token(id)) }
            suspend fun put(id: UUID, body: String, query: String = "") = client.put(path + query) {
                bearerAuth(token(id))
                contentType(ContentType.Application.Json)
                setBody(body)
            }

            client.get(path).error(401, "UNAUTHORIZED")
            client.put(path) { setBody("invalid") }.error(401, "UNAUTHORIZED")
            client.get(path) {
                bearerAuth(TestJwt.token(a, exp = TestJwt.FIXED_NOW.epochSecond - 120))
            }.error(401, "UNAUTHORIZED")
            val initial = get(a).read()
            val defaults = initial.getValue("preferences").jsonObject
            assertEquals(0, initial.getValue("revision").jsonPrimitive.int)
            assertEquals(initial, get(b).read())
            assertEquals(0L, transaction(db) { Settings.selectAll().count() })

            val groups = defaults.getValue("groups").jsonObject
            val advanced = groups.getValue("advanced").jsonArray
            val scale = defaults.getValue("scale").jsonObject
            val ds = defaults.getValue("doubleStop").jsonObject
            val invalid = listOf(
                "preferences.user_id" to defaults.with("user_id", JsonPrimitive(b.toString())),
                "preferences.tf" to JsonObject(defaults - "tf"),
                "preferences.scale.label" to defaults.with("scale", scale.with("label", JsonPrimitive("Deg"))),
                "preferences.scale.rootOnly" to defaults.with("scale", scale.with("rootOnly", JsonPrimitive("false"))),
                "preferences.groups.advanced" to defaults.with("groups", groups.with("advanced", JsonArray(listOf(advanced.first(), advanced.first())))),
                "preferences.groups.advanced[0].id" to defaults.with("groups", groups.with("advanced", groups.getValue("basics"))),
                "preferences.groups.advanced" to defaults.with("instrument", JsonPrimitive("keyboard")).with("groups",
                    groups.with("advanced", JsonArray(listOf(advanced.first().jsonObject.with("enabled", JsonPrimitive(false)), advanced.last())))),
                "preferences.doubleStop.stringPair" to defaults.with("doubleStop", ds.with("stringPair", JsonArray(listOf(JsonPrimitive(0), JsonPrimitive(3)))))
            )
            for ((field, preferences) in invalid) {
                val response = put(a, putBody(0, preferences).toString()).error(400, "INVALID_INPUT")
                assertEquals(field, response["detail"]?.jsonObject?.get("field")?.jsonPrimitive?.content)
            }
            for (value in listOf("0.0", "0e0", "\"0\"", "null", "true", "-1", "2147483648")) {
                val response = put(a, """{"expectedRevision":$value,"preferences":$defaults}""").error(400, "INVALID_INPUT")
                assertEquals(JsonPrimitive("expectedRevision"), response["detail"]?.jsonObject?.get("field"))
            }
            put(a, "{").error(400, "INVALID_INPUT")
            client.put(path) {
                bearerAuth(token(a))
                val body = putBody(0, defaults).toString().encodeToByteArray()
                setBody(object : OutgoingContent.ByteArrayContent() {
                    override val headers = headersOf(HttpHeaders.ContentType, "invalid")
                    override fun bytes(): ByteArray = body
                })
            }.error(400, "INVALID_INPUT")
            put(a, " ".repeat(4097)).error(413, "PAYLOAD_TOO_LARGE")
            get(a, "?app_id=guitar-practice").error(400, "INVALID_INPUT")
            put(a, putBody(0, defaults).toString(), "?user_id=$b").error(400, "INVALID_INPUT")
            assertEquals(0L, transaction(db) { Settings.selectAll().count() })

            val prefs = defaults.with("instrument", JsonPrimitive("bass")).with("groups",
                groups.with("advanced", JsonArray(advanced.reversed())))
            for (revision in 0..1) {
                val body = putBody(revision, prefs).toString()
                val responses = coroutineScope { List(2) { async { put(a, body) } }.awaitAll() }
                val winner = responses.single { it.status == HttpStatusCode.OK }.read()
                val loser = responses.single { it.status == HttpStatusCode.Conflict }.error(409, "PRACTICE_SETTINGS_CONFLICT")
                assertEquals(revision + 1, winner["revision"]?.jsonPrimitive?.int)
                assertEquals(prefs, winner["preferences"])
                assertEquals(winner, loser["detail"])
                assertEquals(winner, get(a).read())
                transaction(db) {
                    val row = Settings.selectAll().single()
                    assertEquals(revision + 1, row[Settings.revision])
                    assertEquals("ulevelp", row[Settings.appId])
                    assertEquals(a, row[Settings.userId])
                }
            }
            assertEquals(initial, get(b).read())
            assertEquals(1, put(b, putBody(0, defaults).toString()).read()["revision"]?.jsonPrimitive?.int)
            assertEquals(prefs, get(a).read()["preferences"])
            source.connection.use { con ->
                con.createStatement().use { it.executeUpdate("UPDATE instrument_practice_settings SET revision=2147483647 WHERE user_id='$a'") }
                con.commit()
            }
            put(a, putBody(Int.MAX_VALUE, defaults).toString()).error(409, "PRACTICE_SETTINGS_REVISION_EXHAUSTED")
            assertEquals(prefs, get(a).read()["preferences"])
        }
    }

    @Test
    fun `deletion and cancellation preserve ownership under profile lock contention`() = testApplication {
        val config = isolatedMigrationTestConfig()
        val (source, db) = DatabaseFactory.init(config)
        source.use {
            configureApiTestApp(config)
            suspend fun initial(id: UUID) = client.get(path) { bearerAuth(token(id)) }.read()["preferences"]!!.jsonObject
            val defaults = initial(a)
            initial(b)
            val survivor = UUID.randomUUID()
            initial(survivor)
            val body = putBody(0, defaults).toString()
            suspend fun put(id: UUID) = client.put(path) {
                bearerAuth(token(id))
                contentType(ContentType.Application.Json)
                setBody(body)
            }
            suspend fun delete(id: UUID) = client.delete("/api/v1/me") {
                bearerAuth(token(id))
                contentType(ContentType.Application.Json)
                setBody("""{"confirmText":"삭제합니다"}""")
            }
            put(survivor).read()

            source.connection.use { lock ->
                coroutineScope {
                    for ((id, putFirst) in listOf(a to true, b to false)) {
                        lockProfile(lock, id)
                        val first = async { if (putFirst) put(id) else delete(id) }
                        withTimeout(5000) { awaitBlockedProfileQueries(source.connection, 1) }
                        val second = async { if (putFirst) delete(id) else put(id) }
                        withTimeout(5000) { awaitBlockedProfileQueries(source.connection, 2) }
                        lock.commit()

                        assertEquals(HttpStatusCode.OK, first.await().status)
                        if (putFirst) assertEquals(HttpStatusCode.OK, second.await().status)
                        else second.await().error(401, "UNAUTHORIZED")
                        client.get(path) { bearerAuth(token(id)) }.error(401, "UNAUTHORIZED")
                        put(id).error(401, "UNAUTHORIZED")
                        assertEquals(survivor, transaction(db) { Settings.selectAll().single()[Settings.userId] })
                    }

                    val cancelled = UUID.randomUUID()
                    initial(cancelled)
                    lockProfile(lock, cancelled)
                    val service = InstrumentPracticeSettingsService(db)
                    val job = launch { service.access(cancelled, PracticeSettingsUpdate(0, defaults)) }
                    withTimeout(5000) { awaitBlockedProfileQueries(source.connection, 1) }
                    job.cancel()
                    lock.commit()
                    job.join()
                    assertTrue(job.isCancelled)
                    assertEquals(survivor, transaction(db) { Settings.selectAll().single()[Settings.userId] })
                }
            }
        }
    }

    private fun lockProfile(connection: Connection, id: UUID) {
        connection.createStatement().use { it.executeQuery("SELECT id FROM profiles WHERE id='$id' FOR UPDATE").close() }
    }

    private suspend fun awaitBlockedProfileQueries(connection: Connection, count: Int) {
        connection.use { observer ->
            while (true) {
                val blocked = observer.createStatement().use { st ->
                    st.executeQuery("""
                        SELECT count(*) FROM pg_stat_activity
                        WHERE datname = current_database()
                        AND query LIKE '%profiles%FOR UPDATE%' AND cardinality(pg_blocking_pids(pid)) > 0
                    """.trimIndent()).use { rs -> rs.next(); rs.getInt(1) }
                }
                observer.rollback()
                if (blocked == count) return
                delay(10)
            }
        }
    }
}
