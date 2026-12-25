package ulevelp.service

import io.ktor.http.HttpStatusCode
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import ulevelp.api.InvalidInputException
import ulevelp.api.requireUuid
import ulevelp.api.ApiException
import kotlin.math.abs
import kotlin.math.round

/**
 * SC-2 악보 JSON 검사·마디 ID 이동(명세 §3). I/O 없는 순수 함수.
 * 서버는 모양·범위·참조 무결성만 본다. 좌표가 악보 그림과 맞는지는 보지 않는다(브라우저가 자른 결과를 그대로 저장).
 */
object ScoreLayout {
    const val MAX_LAYOUT_BYTES = 512 * 1024
    const val MAX_PAGES = 500
    const val MAX_SYSTEMS = 3000
    const val MAX_MEASURES = 10000
    const val MAX_REVIEW = 2000
    const val MAX_TEMPO_CHANGES = 500
    const val MAX_ANCHORS = 500
    const val MAX_MOVED = 10000
    const val MAX_VIDEO_SEC = 86400.0

    private val ID_REGEX = Regex("^[sm][0-9a-z]{1,15}$")
    private val DENOMINATORS = setOf(1, 2, 4, 8, 16)

    /** 검사를 통과한 layout의 마디·단 정보. [measureOrder]는 인쇄 순서(쪽 → 단 → 마디 배열 순서) */
    class Info(val pageCount: Int, val systemIds: Set<String>, val measureOrder: List<String>) {
        val measureIds: Set<String> = measureOrder.toSet()
        val measureIndex: Map<String, Int> = measureOrder.withIndex().associate { it.value to it.index }
    }

    class Relocated<T>(val value: T, val moved: Int, val dropped: Int)

    fun layoutInvalid(message: String) = ApiException(HttpStatusCode.BadRequest, "SCORE_LAYOUT_INVALID", message)
    fun tempoInvalid(message: String) = ApiException(HttpStatusCode.BadRequest, "SCORE_TEMPO_INVALID", message)
    fun anchorsInvalid(message: String) = ApiException(HttpStatusCode.BadRequest, "SCORE_ANCHORS_INVALID", message)

    private fun JsonElement?.number(): Double? =
        (this as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull?.takeIf { it.isFinite() }

    private fun JsonElement?.integer(): Int? =
        (this as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull

    private fun JsonElement?.text(): String? =
        (this as? JsonPrimitive)?.takeIf { it.isString }?.content

    @Serializable
    data class Section(val id: String, val name: String, val startMeasureId: String, val endMeasureId: String)

    private val sectionFields = setOf("id", "name", "startMeasureId", "endMeasureId")

    private fun invalidSection(field: String): Nothing =
        throw ApiException(HttpStatusCode.BadRequest, "SCORE_SECTIONS_INVALID", "$field 값이 올바르지 않습니다.")

    fun parseSections(raw: JsonElement): List<Section> {
        if (raw !is JsonArray || raw.size > 100) invalidSection("sections")
        val ids = mutableSetOf<String>()
        return raw.mapIndexed { i, item ->
            val path = "sections[$i]"
            if (item !is JsonObject) invalidSection(path)
            item.keys.firstOrNull { it !in sectionFields }?.let { invalidSection("$path.$it") }
            val id = try {
                item.requireUuid("id").toString()
            } catch (_: InvalidInputException) {
                invalidSection("$path.id")
            }
            if (!ids.add(id)) invalidSection("$path.id")
            val name = item["name"].text() ?: invalidSection("$path.name")
            if (name.any { it.isISOControl() } || name.trim().length !in 1..50) invalidSection("$path.name")
            fun endpoint(key: String) = item[key].text()?.takeIf { ID_REGEX.matches(it) }
                ?: invalidSection("$path.$key")
            Section(id, name.trim(), endpoint("startMeasureId"), endpoint("endMeasureId"))
        }
    }

    fun checkSections(sections: List<Section>, info: Info) {
        sections.forEachIndexed { i, section ->
            val start = info.measureIndex[section.startMeasureId] ?: invalidSection("sections[$i].startMeasureId")
            val end = info.measureIndex[section.endMeasureId] ?: invalidSection("sections[$i].endMeasureId")
            if (start > end) invalidSection("sections[$i].endMeasureId")
        }
    }

    fun relocateSections(raw: JsonElement, moved: Map<String, String>, info: Info): Relocated<JsonArray> {
        fun target(id: String) = if (id in info.measureIds) id else moved[id]
        var count = 0
        val sections = Json.decodeFromJsonElement<List<Section>>(raw)
        val kept = sections.mapNotNull { section ->
            val start = target(section.startMeasureId) ?: return@mapNotNull null
            val end = target(section.endMeasureId) ?: return@mapNotNull null
            if (info.measureIndex.getValue(start) > info.measureIndex.getValue(end)) return@mapNotNull null
            if (start != section.startMeasureId || end != section.endMeasureId) count++
            section.copy(startMeasureId = start, endMeasureId = end)
        }
        return Relocated(Json.encodeToJsonElement(kept).jsonArray, count, sections.size - kept.size)
    }

    private fun roundedTo(value: Double, decimals: Int): Boolean {
        val scale = Math.pow(10.0, decimals.toDouble())
        return abs(value * scale - round(value * scale)) < 1e-6
    }

    // ------------------------------------------------------------------ layout (§3.1)

    fun validateLayout(layout: JsonElement): Info {
        val root = layout as? JsonObject ?: throw layoutInvalid("layout은 객체여야 합니다.")
        if (root["v"].integer() != 1) throw layoutInvalid("layout.v는 1이어야 합니다.")
        val pages = root["pages"] as? JsonArray ?: throw layoutInvalid("layout.pages가 필요합니다.")
        if (pages.size !in 1..MAX_PAGES) throw layoutInvalid("쪽은 1~${MAX_PAGES}개여야 합니다.")

        val systemIds = LinkedHashSet<String>()
        val measureOrder = ArrayList<String>()
        val measureSeen = HashSet<String>()
        pages.forEachIndexed { index, pageEl ->
            val page = pageEl as? JsonObject ?: throw layoutInvalid("pages[$index]는 객체여야 합니다.")
            if (page["page"].integer() != index + 1) throw layoutInvalid("page는 1부터 빠짐없이 오름차순이어야 합니다.")
            page["excluded"]?.let {
                if (it !is JsonPrimitive || it.isString || it.booleanOrNull == null) throw layoutInvalid("excluded는 true/false여야 합니다.")
            }
            val excluded = (page["excluded"] as? JsonPrimitive)?.booleanOrNull == true
            val systems = page["systems"] as? JsonArray ?: throw layoutInvalid("pages[$index].systems가 필요합니다.")
            for (sysEl in systems) {
                val sys = sysEl as? JsonObject ?: throw layoutInvalid("systems 항목은 객체여야 합니다.")
                val sid = sys["id"].text()
                if (sid == null || !ID_REGEX.matches(sid)) throw layoutInvalid("단 id 형식이 올바르지 않습니다.")
                if (!systemIds.add(sid)) throw layoutInvalid("단 id가 중복됩니다: $sid")
                if (systemIds.size > MAX_SYSTEMS) throw layoutInvalid("단은 ${MAX_SYSTEMS}개까지입니다.")
                val box = sys["box"] as? JsonArray
                val b = box?.takeIf { it.size == 4 }?.map { it.number() }
                if (b == null || b.any { it == null || it < 0.0 || it > 1.0 }) throw layoutInvalid("box는 0~1 숫자 4개여야 합니다.")
                if (!(b[0]!! < b[2]!! && b[1]!! < b[3]!!)) throw layoutInvalid("box 좌표 순서가 올바르지 않습니다.")
                val measures = sys["measures"] as? JsonArray ?: throw layoutInvalid("단 $sid 의 measures가 필요합니다.")
                for (mEl in measures) {
                    val m = mEl as? JsonObject ?: throw layoutInvalid("measures 항목은 객체여야 합니다.")
                    val mid = m["id"].text()
                    if (mid == null || !ID_REGEX.matches(mid)) throw layoutInvalid("마디 id 형식이 올바르지 않습니다.")
                    if (!measureSeen.add(mid)) throw layoutInvalid("마디 id가 중복됩니다: $mid")
                    if (measureSeen.size > MAX_MEASURES) throw layoutInvalid("마디는 ${MAX_MEASURES}개까지입니다.")
                    val x0 = m["x0"].number()
                    val x1 = m["x1"].number()
                    if (x0 == null || x1 == null || x0 < 0.0 || x1 > 1.0 || x0 >= x1) throw layoutInvalid("마디 $mid 의 x0·x1이 올바르지 않습니다.")
                    m["skip"]?.let {
                        if (it !is JsonPrimitive || it.isString || it.booleanOrNull == null) throw layoutInvalid("마디 $mid 의 skip은 true/false여야 합니다.")
                    }
                    val skipped = (m["skip"] as? JsonPrimitive)?.booleanOrNull == true
                    if (!excluded && !skipped) measureOrder.add(mid)
                }
            }
        }
        val info = Info(pages.size, systemIds, measureOrder)

        root["nextId"]?.let { if (it.integer()?.let { n -> n >= 0 } != true) throw layoutInvalid("nextId는 0 이상의 정수여야 합니다.") }
        root["hintDismissed"]?.let {
            if (it !is JsonPrimitive || it.isString || it.booleanOrNull == null) throw layoutInvalid("hintDismissed는 true/false여야 합니다.")
        }
        root["review"]?.let { reviewEl ->
            val review = reviewEl as? JsonArray ?: throw layoutInvalid("review는 배열이어야 합니다.")
            if (review.size > MAX_REVIEW) throw layoutInvalid("살펴볼 곳은 ${MAX_REVIEW}개까지입니다.")
            for (itemEl in review) {
                val item = itemEl as? JsonObject ?: throw layoutInvalid("review 항목은 객체여야 합니다.")
                val sid = item["systemId"].text()
                if (sid == null || sid !in info.systemIds) throw layoutInvalid("review.systemId가 layout에 없습니다.")
                item["measureId"]?.let {
                    val mid = it.text()
                    if (mid == null || mid !in measureSeen) throw layoutInvalid("review.measureId가 layout에 없습니다.")
                }
                if (item["src"].text() !in setOf("auto", "user")) throw layoutInvalid("review.src는 auto 또는 user여야 합니다.")
                val why = item["why"].text()
                if (why == null || why.length !in 1..40) throw layoutInvalid("review.why는 1~40자여야 합니다.")
            }
        }
        return info
    }

    // ------------------------------------------------------------------ tempo (§3.2)

    /** [measureIds] = 지금 layout의 마디 ID. layout이 아직 없으면 null(changes는 빈 배열만) */
    fun validateTempo(tempo: JsonElement, measureIds: Set<String>?): JsonObject {
        val root = tempo as? JsonObject ?: throw tempoInvalid("tempo는 객체여야 합니다.")
        val base = root["base"] as? JsonObject ?: throw tempoInvalid("tempo.base가 필요합니다.")
        checkBpm(base["bpm"])
        checkMeter(base["num"], base["den"], required = true)
        val changes = root["changes"] as? JsonArray ?: throw tempoInvalid("tempo.changes가 필요합니다.")
        if (changes.size > MAX_TEMPO_CHANGES) throw tempoInvalid("템포 변경점은 ${MAX_TEMPO_CHANGES}개까지입니다.")
        if (changes.isNotEmpty() && measureIds == null) throw tempoInvalid("마디 자르기 전에는 템포 변경점을 둘 수 없습니다.")
        val seen = HashSet<String>()
        for (chEl in changes) {
            val ch = chEl as? JsonObject ?: throw tempoInvalid("changes 항목은 객체여야 합니다.")
            val mid = ch["measureId"].text()
            if (mid == null || measureIds == null || mid !in measureIds) throw tempoInvalid("changes.measureId가 layout에 없습니다.")
            if (!seen.add(mid)) throw tempoInvalid("같은 마디에 변경점이 둘입니다: $mid")
            val hasBpm = ch["bpm"] != null
            val hasMeter = ch["num"] != null || ch["den"] != null
            if (!hasBpm && !hasMeter) throw tempoInvalid("변경점에는 bpm 또는 박자가 필요합니다.")
            if (hasBpm) checkBpm(ch["bpm"])
            if (hasMeter) checkMeter(ch["num"], ch["den"], required = true)
        }
        return root
    }

    private fun checkBpm(el: JsonElement?) {
        val bpm = el.number()
        if (bpm == null || bpm < 20.0 || bpm > 400.0 || !roundedTo(bpm, 1)) throw tempoInvalid("bpm은 20~400, 소수 1자리까지입니다.")
    }

    private fun checkMeter(num: JsonElement?, den: JsonElement?, required: Boolean) {
        val n = num.integer()
        val d = den.integer()
        if (required && (n == null || d == null)) throw tempoInvalid("박자는 num·den이 함께 필요합니다.")
        if (n == null || n !in 1..32) throw tempoInvalid("num은 1~32 정수여야 합니다.")
        if (d == null || d !in DENOMINATORS) throw tempoInvalid("den은 1·2·4·8·16 중 하나여야 합니다.")
    }

    // ------------------------------------------------------------------ anchors (§3.3)

    class Anchor(val measureId: String, val videoSec: Double)

    fun parseAnchors(anchors: JsonElement, info: Info): List<Anchor> {
        val arr = anchors as? JsonArray ?: throw anchorsInvalid("anchors는 배열이어야 합니다.")
        if (arr.size > MAX_ANCHORS) throw anchorsInvalid("맞춤점은 ${MAX_ANCHORS}개까지입니다.")
        val seen = HashSet<String>()
        val list = arr.map { el ->
            val obj = el as? JsonObject ?: throw anchorsInvalid("anchors 항목은 객체여야 합니다.")
            val mid = obj["measureId"].text()
            if (mid == null || mid !in info.measureIds) throw anchorsInvalid("anchors.measureId가 layout에 없습니다.")
            if (!seen.add(mid)) throw anchorsInvalid("같은 마디에 맞춤점이 둘입니다: $mid")
            val sec = obj["videoSec"].number()
            if (sec == null || sec < 0.0 || sec > MAX_VIDEO_SEC || !roundedTo(sec, 3)) {
                throw anchorsInvalid("videoSec는 0~${MAX_VIDEO_SEC.toInt()}, 소수 3자리까지입니다.")
            }
            Anchor(mid, sec)
        }.sortedBy { info.measureIndex.getValue(it.measureId) }
        for (i in 1 until list.size) {
            if (list[i].videoSec < list[i - 1].videoSec) throw anchorsInvalid("뒤 마디의 맞춤점이 앞 마디보다 이른 시각입니다.")
        }
        return list
    }

    fun anchorsToJson(list: List<Anchor>): JsonArray = buildJsonArray {
        for (a in list) add(buildJsonObject { put("measureId", a.measureId); put("videoSec", a.videoSec) })
    }

    // ------------------------------------------------------------------ 마디 ID 이동 (§3.4)

    /** `moved` 본문 → from→to. 형식·중복·길이만 본다(layout 대조는 [checkMoved]) */
    fun parseMoved(raw: JsonElement?): Map<String, String> {
        if (raw == null || raw is JsonNull) return emptyMap()
        val arr = raw as? JsonArray ?: throw layoutInvalid("moved는 배열이어야 합니다.")
        if (arr.size > MAX_MOVED) throw layoutInvalid("moved는 ${MAX_MOVED}개까지입니다.")
        val map = LinkedHashMap<String, String>()
        for (el in arr) {
            val obj = el as? JsonObject ?: throw layoutInvalid("moved 항목은 객체여야 합니다.")
            val from = obj["from"].text()
            val to = obj["to"].text()
            if (from == null || to == null) throw layoutInvalid("moved 항목에는 from·to가 필요합니다.")
            if (map.put(from, to) != null) throw layoutInvalid("moved.from이 중복됩니다: $from")
        }
        return map
    }

    /** `from`은 새 layout에 없고 `to`는 있어야 한다 */
    fun checkMoved(moved: Map<String, String>, info: Info) {
        for ((from, to) in moved) {
            if (from in info.measureIds) throw layoutInvalid("moved.from이 새 layout에 남아 있습니다: $from")
            if (to !in info.measureIds) throw layoutInvalid("moved.to가 새 layout에 없습니다: $to")
        }
    }

    /**
     * 템포 변경점 이동. `moved`로 옮기고, 새 layout에서 사라진 마디(이동 목록에도 없음)는 지운다.
     * 옮긴 뒤 같은 마디에 둘이면 원래 값을 남긴다
     */
    fun relocateTempo(tempo: JsonObject, moved: Map<String, String>, info: Info): Relocated<JsonObject> {
        val changes = tempo["changes"] as? JsonArray ?: JsonArray(emptyList())
        var movedCount = 0
        var dropped = 0
        val original = LinkedHashMap<String, JsonObject>()
        val arrivals = LinkedHashMap<String, JsonObject>()
        for (el in changes) {
            val obj = el as? JsonObject ?: continue
            val mid = obj["measureId"].text() ?: continue
            val target = when {
                mid in info.measureIds -> mid
                moved.containsKey(mid) -> moved.getValue(mid)
                else -> null
            }
            if (target == null) { dropped++; continue }
            if (target == mid) {
                original[mid] = obj
            } else {
                val next = JsonObject(obj + ("measureId" to JsonPrimitive(target)))
                if (arrivals.putIfAbsent(target, next) != null) dropped++
            }
        }
        val result = LinkedHashMap<String, JsonObject>(original)
        for ((target, obj) in arrivals) {
            if (result.containsKey(target)) dropped++ else { result[target] = obj; movedCount++ }
        }
        val ordered = result.values.sortedBy { info.measureIndex[it["measureId"].text()] ?: Int.MAX_VALUE }
        return Relocated(JsonObject(tempo + ("changes" to JsonArray(ordered))), movedCount, dropped)
    }

    /**
     * 맞춤점 이동. 규칙은 [relocateTempo]와 같고 충돌이면 이른 `videoSec`만 남긴다.
     * 새 layout의 마디 순서로 다시 놓았을 때 시각이 거꾸로 가는 항목은 지운다
     */
    fun relocateAnchors(anchors: JsonElement, moved: Map<String, String>, info: Info): Relocated<List<Anchor>> {
        var movedCount = 0
        var dropped = 0
        class Cand(val anchor: Anchor, val wasMoved: Boolean)
        val byMeasure = LinkedHashMap<String, Cand>()
        for (el in (anchors as? JsonArray).orEmpty()) {
            val obj = el as? JsonObject ?: continue
            val mid = obj["measureId"].text() ?: continue
            val sec = obj["videoSec"].number() ?: continue
            val target = when {
                mid in info.measureIds -> mid
                moved.containsKey(mid) -> moved.getValue(mid)
                else -> null
            }
            if (target == null) { dropped++; continue }
            val cand = Cand(Anchor(target, sec), target != mid)
            val prev = byMeasure[target]
            if (prev == null) {
                byMeasure[target] = cand
            } else {
                dropped++
                if (cand.anchor.videoSec < prev.anchor.videoSec) byMeasure[target] = cand
            }
        }
        val sorted = byMeasure.values.sortedBy { info.measureIndex.getValue(it.anchor.measureId) }
        val kept = ArrayList<Cand>()
        for (c in sorted) {
            if (kept.isNotEmpty() && c.anchor.videoSec < kept.last().anchor.videoSec) dropped++ else kept.add(c)
        }
        movedCount = kept.count { it.wasMoved }
        return Relocated(kept.map { it.anchor }, movedCount, dropped)
    }
}
