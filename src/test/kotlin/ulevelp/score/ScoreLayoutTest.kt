package ulevelp.score

import kotlinx.serialization.json.*
import ulevelp.api.ApiException
import ulevelp.service.ScoreLayout
import kotlin.test.*

/** SC-2 §3 순수 함수 단위: 검사·마디 ID 이동 */
class ScoreLayoutTest {

    /** 쪽 1개, 단마다 마디 ID 목록을 균등 분할 */
    private fun layout(vararg systems: List<String>): JsonObject = Json.parseToJsonElement(
        buildString {
            append("""{"v":1,"pages":[{"page":1,"excluded":false,"systems":[""")
            systems.forEachIndexed { i, ms ->
                if (i > 0) append(',')
                append("""{"id":"s${i + 1}","box":[0.05,0.1,0.95,0.2],"measures":[""")
                ms.forEachIndexed { j, m ->
                    if (j > 0) append(',')
                    append("""{"id":"$m","x0":${0.05 + j * 0.1},"x1":${0.05 + (j + 1) * 0.1}}""")
                }
                append("]}")
            }
            append("]}]}")
        }
    ).jsonObject

    private fun info(vararg systems: List<String>) = ScoreLayout.validateLayout(layout(*systems))

    private fun anchors(vararg pairs: Pair<String, Double>): JsonArray =
        JsonArray(pairs.map { buildJsonObject { put("measureId", it.first); put("videoSec", it.second) } })

    private fun changes(vararg items: JsonObject): JsonObject =
        buildJsonObject { put("base", buildJsonObject { put("bpm", 120); put("num", 4); put("den", 4) }); put("changes", JsonArray(items.toList())) }

    private fun change(m: String, bpm: Int) = buildJsonObject { put("measureId", m); put("bpm", bpm) }

    private fun assertBad(code: String, block: () -> Unit) {
        val e = assertFailsWith<ApiException> { block() }
        assertEquals(400, e.status.value); assertEquals(code, e.code)
    }

    @Test
    fun `skip 마디는 연습 순서와 맞춤점 대상에서 빠지고 skip은 true·false만 허용한다`() {
        val raw = """{"v":1,"pages":[{"page":1,"excluded":false,"systems":[{"id":"s1","box":[0.05,0.1,0.95,0.2],"measures":[
            {"id":"m1","x0":0.05,"x1":0.2},{"id":"m2","x0":0.2,"x1":0.4,"skip":true},{"id":"m3","x0":0.4,"x1":0.6}]}]}]}"""
        val ok = ScoreLayout.validateLayout(Json.parseToJsonElement(raw))
        assertEquals(listOf("m1", "m3"), ok.measureOrder)
        assertBad("SCORE_ANCHORS_INVALID") { ScoreLayout.parseAnchors(anchors("m2" to 1.0), ok) }
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.validateLayout(Json.parseToJsonElement(raw.replace("\"skip\":true", "\"skip\":\"yes\""))) }
    }

    @Test
    fun `정상 layout은 마디 순서와 쪽 수를 돌려준다`() {
        val i = info(listOf("m1", "m2"), listOf("m3"))
        assertEquals(1, i.pageCount)
        assertEquals(listOf("m1", "m2", "m3"), i.measureOrder)
        assertEquals(setOf("s1", "s2"), i.systemIds)
    }

    @Test
    fun `layout 모양·좌표·ID 위반은 400`() {
        val ok = layout(listOf("m1", "m2")).toString()
        fun bad(replace: Pair<String, String>) = assertBad("SCORE_LAYOUT_INVALID") {
            ScoreLayout.validateLayout(Json.parseToJsonElement(ok.replace(replace.first, replace.second)))
        }
        bad("\"v\":1" to "\"v\":2")
        bad("\"box\":[0.05,0.1,0.95,0.2]" to "\"box\":[0.05,0.1,1.5,0.2]")
        bad("\"box\":[0.05,0.1,0.95,0.2]" to "\"box\":[0.9,0.1,0.5,0.2]")
        bad("\"id\":\"m2\"" to "\"id\":\"m1\"")
        bad("\"id\":\"m2\"" to "\"id\":\"X-2\"")
        bad("\"page\":1" to "\"page\":2")
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.validateLayout(JsonPrimitive("x")) }
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.validateLayout(Json.parseToJsonElement("""{"v":1,"pages":[]}""")) }
    }

    @Test
    fun `마디 x0는 x1보다 작아야 한다`() {
        val src = layout(listOf("m1")).toString().replace("\"x0\":0.05,\"x1\":0.15", "\"x0\":0.5,\"x1\":0.4")
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.validateLayout(Json.parseToJsonElement(src)) }
    }

    @Test
    fun `review는 없는 단·마디를 가리키면 400`() {
        val base = layout(listOf("m1", "m2")).toMutableMap()
        base["review"] = Json.parseToJsonElement("""[{"systemId":"s1","measureId":"m2","why":"user","src":"user"}]""")
        ScoreLayout.validateLayout(JsonObject(base))
        base["review"] = Json.parseToJsonElement("""[{"systemId":"s9","why":"x","src":"auto"}]""")
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.validateLayout(JsonObject(base)) }
        base["review"] = Json.parseToJsonElement("""[{"systemId":"s1","why":"x","src":"robot"}]""")
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.validateLayout(JsonObject(base)) }
    }

    @Test
    fun `tempo 범위 검사`() {
        val i = info(listOf("m1", "m2"))
        fun tempo(bpm: String = "120", den: Int = 4, ch: String = "[]") =
            Json.parseToJsonElement("""{"base":{"bpm":$bpm,"num":4,"den":$den},"changes":$ch}""")
        ScoreLayout.validateTempo(tempo("92.5"), i.measureIds)
        ScoreLayout.validateTempo(tempo(), null)
        for (bad in listOf(tempo("19"), tempo("401"), tempo(den = 3), tempo("100.25"))) {
            assertBad("SCORE_TEMPO_INVALID") { ScoreLayout.validateTempo(bad, i.measureIds) }
        }
        assertBad("SCORE_TEMPO_INVALID") { ScoreLayout.validateTempo(tempo(ch = """[{"measureId":"m9","bpm":90}]"""), i.measureIds) }
        assertBad("SCORE_TEMPO_INVALID") { ScoreLayout.validateTempo(tempo(ch = """[{"measureId":"m1","bpm":90}]"""), null) }
        assertBad("SCORE_TEMPO_INVALID") { ScoreLayout.validateTempo(tempo(ch = """[{"measureId":"m1"}]"""), i.measureIds) }
        assertBad("SCORE_TEMPO_INVALID") {
            ScoreLayout.validateTempo(tempo(ch = """[{"measureId":"m1","bpm":90},{"measureId":"m1","bpm":91}]"""), i.measureIds)
        }
    }

    @Test
    fun `anchors는 마디 순서대로 시각이 늘어야 한다`() {
        val i = info(listOf("m1", "m2", "m3"))
        val ok = ScoreLayout.parseAnchors(anchors("m3" to 30.0, "m1" to 10.0), i)
        assertEquals(listOf("m1", "m3"), ok.map { it.measureId })
        assertBad("SCORE_ANCHORS_INVALID") { ScoreLayout.parseAnchors(anchors("m1" to 10.0, "m2" to 5.0), i) }
        assertBad("SCORE_ANCHORS_INVALID") { ScoreLayout.parseAnchors(anchors("m9" to 1.0), i) }
        assertBad("SCORE_ANCHORS_INVALID") { ScoreLayout.parseAnchors(anchors("m1" to 1.0, "m1" to 2.0), i) }
        assertBad("SCORE_ANCHORS_INVALID") { ScoreLayout.parseAnchors(anchors("m1" to 86401.0), i) }
        assertBad("SCORE_ANCHORS_INVALID") { ScoreLayout.parseAnchors(anchors("m1" to 1.0005), i) }
    }

    @Test
    fun `moved 검사 - from은 사라지고 to는 남아 있어야 한다`() {
        val i = info(listOf("m1", "m2"))
        ScoreLayout.checkMoved(mapOf("m3" to "m2"), i)
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.checkMoved(mapOf("m2" to "m1"), i) }
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.checkMoved(mapOf("m3" to "m9"), i) }
        assertEquals(mapOf("a" to "b"), ScoreLayout.parseMoved(Json.parseToJsonElement("""[{"from":"a","to":"b"}]""")))
        assertBad("SCORE_LAYOUT_INVALID") { ScoreLayout.parseMoved(Json.parseToJsonElement("""[{"from":"a","to":"b"},{"from":"a","to":"c"}]""")) }
    }

    @Test
    fun `맞춤점 이동 - 옮김·충돌은 이른 시각·고아 삭제·순서 위반 삭제`() {
        val i = info(listOf("m1", "m2", "m3"))
        // m4 → m3 합치기 + m5는 어디로도 안 옮겨져 고아
        val r = ScoreLayout.relocateAnchors(anchors("m1" to 1.0, "m4" to 40.0, "m5" to 50.0), mapOf("m4" to "m3"), i)
        assertEquals(listOf("m1", "m3"), r.value.map { it.measureId })
        assertEquals(1, r.moved); assertEquals(1, r.dropped)
        // 충돌: m3도 있고 m4→m3도 있으면 이른 시각만 남는다
        val c = ScoreLayout.relocateAnchors(anchors("m3" to 30.0, "m4" to 40.0), mapOf("m4" to "m3"), i)
        assertEquals(listOf(30.0), c.value.map { it.videoSec }); assertEquals(0, c.moved); assertEquals(1, c.dropped)
        // 순서 위반: m1이 100초인데 m2가 20초
        val o = ScoreLayout.relocateAnchors(anchors("m1" to 100.0, "m2" to 20.0), emptyMap(), i)
        assertEquals(listOf("m1"), o.value.map { it.measureId }); assertEquals(1, o.dropped)
    }

    @Test
    fun `템포 변경점 이동 - 충돌이면 원래 값을 남긴다`() {
        val i = info(listOf("m1", "m2", "m3"))
        val t = ScoreLayout.relocateTempo(changes(change("m3", 90), change("m4", 70), change("m9", 60)), mapOf("m4" to "m3"), i)
        val list = t.value["changes"]!!.jsonArray
        assertEquals(1, list.size)
        assertEquals("m3", list[0].jsonObject["measureId"]!!.jsonPrimitive.content)
        assertEquals(90, list[0].jsonObject["bpm"]!!.jsonPrimitive.int)
        assertEquals(0, t.moved); assertEquals(2, t.dropped)
        val m = ScoreLayout.relocateTempo(changes(change("m4", 70)), mapOf("m4" to "m2"), i)
        assertEquals("m2", m.value["changes"]!!.jsonArray[0].jsonObject["measureId"]!!.jsonPrimitive.content)
        assertEquals(1, m.moved)
    }

    @Test
    fun `DC-S section boundaries normalized ids and indexed errors`() {
        fun section(i: Int, name: String = "가") = buildJsonObject {
            put("id", "ABCDEF00-0000-0000-0000-" + i.toString().padStart(12, '0'))
            put("name", name)
            put("startMeasureId", "m1")
            put("endMeasureId", "m2")
        }
        val hundred = List(100) { section(it) }
        val parsed = ScoreLayout.parseSections(JsonArray(hundred))
        assertEquals(100, parsed.size)
        assertEquals("abcdef00-0000-0000-0000-000000000000", parsed.first().id)
        assertEquals("가".repeat(50), ScoreLayout.parseSections(JsonArray(listOf(section(1, " " + "가".repeat(50) + " "))))[0].name)
        fun invalid(items: List<JsonElement>, field: String) {
            val error = assertFailsWith<ApiException> { ScoreLayout.parseSections(JsonArray(items)) }
            assertEquals("SCORE_SECTIONS_INVALID", error.code)
            assertTrue(field in error.message)
        }
        invalid(hundred + listOf(section(100)), "sections")
        for (name in listOf("", "   ", "가".repeat(51), "😀".repeat(26), "a\u0000b", "a\nb", "a\u007fb")) {
            invalid(listOf(section(0), section(1, name)), "sections[1].name")
        }
        val first = section(0)
        for ((key, value) in listOf("id" to JsonPrimitive("1-1-1-1-1"), "name" to JsonNull,
            "startMeasureId" to JsonPrimitive(1), "endMeasureId" to JsonNull, "extra" to JsonNull)) {
            invalid(listOf(JsonObject(first + (key to value))), "sections[0].$key")
        }
        invalid(listOf(first, JsonObject(first + ("id" to JsonPrimitive(parsed.first().id)))), "sections[1].id")
        val raw = layout(listOf("m1", "m2")).toString()
        for (filteredLayout in listOf(
            raw.replace("\"excluded\":false", "\"excluded\":true"),
            raw.replace("\"x0\"", "\"skip\":true,\"x0\"")
        )) {
            val filtered = ScoreLayout.validateLayout(Json.parseToJsonElement(filteredLayout))
            assertEquals("SCORE_SECTIONS_INVALID", assertFailsWith<ApiException> {
                ScoreLayout.checkSections(parsed, filtered)
            }.code)
        }
    }
}
