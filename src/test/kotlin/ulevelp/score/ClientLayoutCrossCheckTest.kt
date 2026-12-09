package ulevelp.score

import com.zaxxer.hikari.HikariDataSource
import io.ktor.client.request.*
import io.ktor.client.request.forms.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.Database
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import ulevelp.db.*
import ulevelp.support.*
import java.util.UUID
import kotlin.test.*

/**
 * SC-3 교차 확인: 프런트(scoreLayout.mts)가 만든 저장 요청 순서를 서버 검증기·Postgres에 그대로 넣는다.
 * 요청은 `node test/support/gen_score_client_steps.mjs`가 `client_layout_steps.json`으로 만든다.
 */
class ClientLayoutCrossCheckTest {
    companion object {
        private lateinit var dataSource: HikariDataSource
        private lateinit var db: Database
        private lateinit var dbConfig: DatabaseConfig

        @JvmStatic @BeforeAll fun setUp() {
            dbConfig = PostgresTestContainer.getConfig()
            dataSource = DatabaseFactory.createDataSource(dbConfig)
            DatabaseFactory.migrate(dataSource)
            db = DatabaseFactory.connect(dataSource)
        }

        @JvmStatic @AfterAll fun tearDown() {
            if (::dataSource.isInitialized) {
                runCatching {
                    dataSource.connection.use { c ->
                        c.createStatement().use { it.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;") }
                        c.commit()
                    }
                }
                dataSource.close()
            }
        }
    }

    @Test
    fun `클라이언트 저장 순서 전체가 200이고 저장 layout이 같으며 합치기·다시 자르기 때 템포가 정리된다`() = testApplication {
        configureApiTestApp(dbConfig, storageClient = FakeStorageClient())
        val text = checkNotNull(javaClass.getResource("/score/client_layout_steps.json")) { "fixture 없음" }.readText()
        val steps = Json.parseToJsonElement(text).jsonArray
        assertTrue(steps.size >= 9)

        val uid = UUID.randomUUID(); val token = TestJwt.token(uid)
        assertEquals(HttpStatusCode.OK, client.get("/api/v1/me") { bearerAuth(token) }.status)
        TestTier.set(db, uid, "pro")
        val up = client.post("/api/v1/scores") {
            bearerAuth(token)
            setBody(MultiPartFormDataContent(formData {
                append("file", "%PDF-1.7\n%test\n".toByteArray(), Headers.build {
                    append(HttpHeaders.ContentType, "application/octet-stream")
                    append(HttpHeaders.ContentDisposition, "filename=\"a.pdf\"")
                })
            }))
        }
        assertEquals(HttpStatusCode.Created, up.status, up.bodyAsText())
        val id = Json.parseToJsonElement(up.bodyAsText()).jsonObject["score"]!!.jsonObject["id"]!!.jsonPrimitive.content

        val tempoDropped = mutableMapOf<String, Int>()
        for (s in steps) {
            val o = s.jsonObject
            val name = o["name"]!!.jsonPrimitive.content
            val rev = o["rev"]!!.jsonPrimitive.int
            val isLayout = o["kind"]!!.jsonPrimitive.content == "layout"
            val body = if (isLayout) buildJsonObject {
                put("rev", rev); put("layout", o["layout"]!!); put("moved", o["moved"]!!)
                o["status"]?.takeIf { it !is JsonNull }?.let { put("status", it) }
            } else buildJsonObject { put("rev", rev); put("tempo", o["tempo"]!!) }
            val r = client.put("/api/v1/scores/$id/" + if (isLayout) "layout" else "tempo") {
                bearerAuth(token); contentType(ContentType.Application.Json); setBody(body.toString())
            }
            val res = r.bodyAsText()
            assertEquals(HttpStatusCode.OK, r.status, "[$name] $res")
            val json = Json.parseToJsonElement(res).jsonObject
            assertEquals(rev + 1, json["score"]!!.jsonObject["rev"]!!.jsonPrimitive.int, name)
            if (isLayout) tempoDropped[name] = json["relocated"]!!.jsonObject["tempoDropped"]!!.jsonPrimitive.int
        }
        // 두 마디 모두 변경점이 있던 합치기와 옛 마디가 사라진 다시 자르기는 변경점을 버린다
        assertEquals(1, tempoDropped["마디 합치기"])
        assertEquals(1, tempoDropped["1쪽 다시 자르기"])

        val got = client.get("/api/v1/scores/$id") { bearerAuth(token) }
        val score = Json.parseToJsonElement(got.bodyAsText()).jsonObject["score"]!!.jsonObject
        val lastLayout = steps.last { it.jsonObject["kind"]!!.jsonPrimitive.content == "layout" }.jsonObject["layout"]!!
        assertEquals(lastLayout, score["layout"], "서버 저장 layout이 클라이언트와 다름")
        assertEquals(3, score["pageCount"]!!.jsonPrimitive.int)
        assertEquals("ready", score["status"]!!.jsonPrimitive.content)
        assertEquals(JsonArray(emptyList()), score["tempo"]!!.jsonObject["changes"])
    }
}
