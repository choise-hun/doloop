package ulevelp.practicesettings

import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.coroutines.*
import ulevelp.db.DatabaseFactory
import ulevelp.db.isolatedMigrationTestConfig
import ulevelp.support.TestJwt
import ulevelp.support.configureApiTestApp
import java.util.UUID
import kotlin.test.*

class InstrumentPracticeRunTest {
    @Test
    fun h06RunIsolation() = testApplication {
        val config = isolatedMigrationTestConfig()
        DatabaseFactory.init(config).first.use { source ->
            configureApiTestApp(config)
            val path = "/api/v1/me/instrument-practice-runs"
            val a = UUID.randomUUID()
            val b = UUID.randomUUID()
            val run = UUID.randomUUID().toString()
            fun token(user: UUID) = TestJwt.token(user, "$user@example.test")
            suspend fun save(seconds: String, date: String = "2025-01-06", id: String = run, user: UUID = a) =
                client.put("$path/$id") {
                    bearerAuth(token(user))
                    contentType(ContentType.Application.Json)
                    setBody("""{"date":"$date","seconds":$seconds}""")
                }
            suspend fun total(expected: Long, user: UUID = a, day: String = "2025-01-12") {
                val result = client.get("$path/summary?today=$day") { bearerAuth(token(user)) }
                assertEquals(HttpStatusCode.OK, result.status)
                assertEquals("no-store", result.headers[HttpHeaders.CacheControl])
                assertEquals("""{"thisWeekSeconds":$expected}""", result.bodyAsText())
            }
            assertEquals(401, client.get("$path/summary").status.value)
            assertEquals(401, client.put("$path/$run").status.value)
            total(0)
            for (bad in listOf("-1", "86401", "1.5", "\"2\"", "null", "2147483648")) {
                assertEquals(400, save(bad).status.value)
            }
            assertEquals(400, save("1", id = "1-1-1-1-1").status.value)
            assertEquals(400, save("1", "2025-02-30").status.value)
            assertEquals(400, client.get("$path/summary?today=1999-12-31") { bearerAuth(token(a)) }.status.value)
            source.connection.use { con ->
                con.createStatement().use { st ->
                    st.executeQuery("SELECT relrowsecurity FROM pg_class WHERE oid='instrument_practice_runs'::regclass").use {
                        assertTrue(it.next() && it.getBoolean(1))
                    }
                    st.executeQuery("SELECT count(*) FROM instrument_practice_runs").use {
                        assertTrue(it.next())
                        assertEquals(0, it.getInt(1))
                    }
                }
            }
            coroutineScope {
                listOf("30", "90", "60").map { async { save(it) } }.awaitAll().forEach {
                    assertEquals(200, it.status.value)
                    assertEquals("no-store", it.headers[HttpHeaders.CacheControl])
                    assertEquals("""{"ok":true}""", it.bodyAsText())
                }
            }
            for (n in listOf("90", "30", "0")) {
                assertEquals(200, save(n).status.value)
                total(90)
            }
            assertEquals(409, save("120", "2025-01-07").status.value)
            total(90)
            total(0, b)
            assertEquals(200, save("3", "2025-01-07", user = b).status.value)
            for (day in listOf("2025-01-05", "2025-01-12", "2025-01-13")) {
                assertEquals(200, save("86400", day, UUID.randomUUID().toString()).status.value)
            }
            total(86490, day = "2025-01-06")
            total(86490)
            total(3, b)
            total(86400, day = "2025-01-13")
            source.connection.use { con ->
                con.prepareStatement("DELETE FROM users WHERE id = ?").use {
                    it.setObject(1, a)
                    assertEquals(1, it.executeUpdate())
                }
                con.createStatement().use { st ->
                    st.executeQuery("SELECT user_id FROM instrument_practice_runs").use {
                        assertTrue(it.next())
                        assertEquals(b, it.getObject(1))
                        assertFalse(it.next())
                    }
                }
                con.rollback()
            }
        }
    }
}
