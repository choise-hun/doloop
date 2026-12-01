package ulevelp

import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.*
import ulevelp.chord.ChordTheory as CT
import ulevelp.chord.VoicingEngine as GE
import kotlin.test.*

class ChordEngineTest {
    @Test
    fun `Cmaj7 Drop 2 기본형은 1-2-3-4번줄에서 x x 10 12 12 12`() {
        val st = CT.dropStructure("d2").getValue(0)
        val p = CT.placeOn(st, listOf(2, 3, 4, 5), 0, "maj7").first { it.ok }
        assertEquals(listOf(10, 12, 12, 12), p.frets)
    }

    @Test
    fun `같은 자리에서 maj7 에서 7 은 7도 줄만 1프렛 내려간다`() {
        val st = CT.dropStructure("d2").getValue(0)
        val m = CT.mutation("maj7", "7", st, listOf(2, 3, 4, 5))
        assertEquals(1, m.size)
        assertEquals(-1, m[0].delta)
        assertEquals("b7", m[0].to)
    }

    @Test
    fun `2-note-per-string 은 줄마다 정확히 두 음`() {
        val ns = CT.arpeggio2nps(0, 0, 3)
        assertEquals(12, ns.size)
        for (s in 0 until 6) {
            assertEquals(2, ns.count { it.s == s })
        }
        for (i in 1 until ns.size) {
            assertTrue(ns[i].pitch > ns[i - 1].pitch)
        }
    }

    @Test
    fun `F# A C# G# 배열은 Dmaj7(#11), Ebm7(b5), Ab7sus4(b9) 로 해석된다`() {
        val notes = listOf(2 to 4, 3 to 2, 4 to 2, 5 to 4).map { (s, f) ->
            CT.NoteInput(s, f, CT.OPEN[s] + f)
        }
        val names = CT.interpret(notes).map { it.name }
        assertTrue(names.contains("Dmaj7(#11)"))
        assertTrue(names.any { it.startsWith("Ebm7(b5") })
        assertTrue(names.contains("Ab7sus4(b9)"))
    }

    @Test
    fun `5도권 F9 탑 G 는 Bb13, Eb7(3도) 로 이어지고 Ab 칸은 불가`() {
        val st = CT.circleSteps(5, 2)
        assertEquals(listOf("9", "13", "3"), st.take(3).map { it.deg })
        assertNull(st[3].q)
    }

    @Test
    fun `도미넌트 텐션 코드는 그 텐션이 실제로 들어간 폼만 나온다`() {
        val vs = GE.genVoicings(0, "7b9", GE.VoicingOpts(lo = 1, hi = 12))
        assertTrue(vs.isNotEmpty())
        assertTrue(vs.all { v -> v.notes.any { it.deg == "b9" } })
    }

    @Test
    fun `스케일 음이름 도수마다 글자를 하나씩 쓴다`() {
        fun names(r: Int, s: String) = CT.scaleInfo(r, s).notes.joinToString(" ") { it.name }
        assertEquals("C D E G A", names(0, "pentMaj"))
        assertEquals("D E F G A Bb C#", names(2, "harmMinor"))
        assertEquals("Gb Ab Bb Cb Db Eb F", names(6, "major"))
        assertEquals("B C# D# E# F# G# A#", names(11, "lydian"))
    }

    @Test
    fun `5도권 순환 메이저 스케일은 키마다 한 음만 바뀐다`() {
        val ks = CT.scaleCircle(0, "major", 1)
        assertEquals(listOf("C", "G", "D", "A"), ks.take(4).map { it.rootName })
        assertEquals(listOf("F"), ks[1].removed)
        assertEquals(listOf("F#"), ks[1].added)
        ks.forEach { assertEquals(1, it.added.size) }
        assertEquals(listOf("C", "F", "Bb"), CT.scaleCircle(0, "major", -1).take(3).map { it.rootName })
    }

    @Test
    fun `지판 위 스케일 6현 0~12프렛 C 메이저 펜타는 줄마다 5~6개`() {
        val ns = CT.scaleOnBoard(0, "pentMaj", CT.TUNING_BY.getValue("g6").open, 0, 12)
        for (s in 0 until 6) {
            val c = ns.count { it.s == s }
            assertTrue(c in 5..6)
        }
        assertTrue(ns.filter { it.isRoot }.all { CT.pc(it.pitch) == 0 })
    }

    @Test
    fun `CAGED 5블럭 C Major 1번 A Shape 시퀀스 및 관계장조 기준 줄당 최대 3음 검증`() {
        val b6 = CT.TUNING_BY.getValue("b6")
        assertEquals(listOf(23, 28, 33, 38, 43, 48), b6.open)
        assertEquals(20, b6.frets)

        val blocks = CT.scaleBlocks(0, "major", CT.TUNING_BY.getValue("g6").open, 22)
        assertEquals(5, blocks.size)
        val b1 = blocks[0]
        assertEquals(1, b1.blockId)
        assertEquals("A", b1.shape)
        assertEquals(2, b1.lo)
        assertEquals(6, b1.hi)
        assertEquals(16, b1.notes.size)

        val lowestRoot = b1.notes.first { it.isLowestRoot }
        assertEquals(1, lowestRoot.s)
        assertEquals(3, lowestRoot.f)
        assertEquals(48, lowestRoot.pitch)
        assertEquals("C", lowestRoot.name)

        val seq = CT.scaleBlockSeq(b1.notes)
        assertEquals(31, seq.size)
        assertEquals(Triple(1, 3, "C"), Triple(seq[0].s, seq[0].f, seq[0].name))
        assertEquals(Triple(5, 5, "A"), Triple(seq[12].s, seq[12].f, seq[12].name))
        assertEquals(Triple(0, 3, "G"), Triple(seq[27].s, seq[27].f, seq[27].name))
        assertEquals(Triple(1, 3, "C"), Triple(seq[30].s, seq[30].f, seq[30].name))

        // 12종 스케일(harmMinor, melMinor 제외) × 12키 × 5종 튜닝 × 5블럭 전수: 모든 줄 2~3음(최대 3음)
        val cagedScales = CT.SCALES.filter { it.id != "harmMinor" && it.id != "melMinor" }
        assertEquals(12, cagedScales.size)
        for (sc in cagedScales) {
            for (rootPc in 0 until 12) {
                for (tuning in CT.TUNINGS) {
                    val blks = CT.scaleBlocks(rootPc, sc.id, tuning.open, tuning.frets)
                    assertEquals(5, blks.size)
                    for (blk in blks) {
                        for (s in tuning.open.indices) {
                            val count = blk.notes.count { it.s == s }
                            assertTrue(
                                count in 2..3,
                                "${sc.id} root=$rootPc tuning=${tuning.id} block=#${blk.blockId} s=$s count=$count"
                            )
                        }
                        for (i in 1 until blk.notes.size) {
                            assertTrue(blk.notes[i].pitch > blk.notes[i - 1].pitch)
                        }
                    }
                }
            }
        }

        // A 마이너 펜타토닉 #3 (E Shape): 7~10프렛, 12음
        val aPentMin3 = CT.scaleBlocks(9, "pentMin", CT.TUNING_BY.getValue("g6").open, 22)[2]
        assertEquals(7, aPentMin3.lo)
        assertEquals(10, aPentMin3.hi)
        assertEquals(12, aPentMin3.notes.size)

        // A 블루스 #2 (G Shape): 5번줄 5f(4)·6f(b5)·7f(5)
        val aBlues2 = CT.scaleBlocks(9, "blues", CT.TUNING_BY.getValue("g6").open, 22)[1]
        val str5 = aBlues2.notes.filter { it.s == 1 }.map { it.f to it.deg }
        assertEquals(listOf(5 to "4", 6 to "b5", 7 to "5"), str5)
    }

    @Test
    fun `더블 스탑 3도 6도 4도 계산 검증`() {
        val thirds = CT.doubleStops(CT.DoubleStopOpts(rootPc = 0, scaleId = "major", interval = "3rd", pair = listOf(3, 4)))
        assertTrue(thirds.size >= 10)
        val cE = thirds.first { it.notes[0].f == 5 && it.notes[1].f == 5 }
        assertEquals("C+E", cE.label)
        assertTrue(cE.isRootPair)

        val sixths = CT.doubleStops(CT.DoubleStopOpts(rootPc = 0, scaleId = "major", interval = "6th", pair = listOf(2, 4)))
        assertTrue(sixths.size >= 10)
        assertTrue(sixths.all { it.span <= 3 })

        val fourths = CT.doubleStops(CT.DoubleStopOpts(rootPc = 0, scaleId = "pentMin", interval = "4th", pair = listOf(3, 4)))
        assertTrue(fourths.size >= 5)
    }

    @Test
    fun `Ktor API 엔드포인트 및 정적 파일 서빙 검증`() = testApplication {
        application {
            module(publicDir = spaPublicDir(), dbConfig = null, authConfig = null)
        }

        // 1. /api/health
        val healthRes = client.get("/api/health")
        assertEquals(HttpStatusCode.OK, healthRes.status)
        assertEquals("nosniff", healthRes.headers["X-Content-Type-Options"])
        val healthJson = Json.parseToJsonElement(healthRes.bodyAsText()).jsonObject
        assertEquals(true, healthJson["ok"]?.jsonPrimitive?.boolean)

        // 2. /api/voicings
        val voicingsRes = client.get("/api/voicings?root=G&quality=13")
        assertEquals(HttpStatusCode.OK, voicingsRes.status)
        val voicingsJson = Json.parseToJsonElement(voicingsRes.bodyAsText()).jsonObject
        assertEquals("G13", voicingsJson["chord"]?.jsonPrimitive?.content)

        // 3. /api/matrix & /api/circle
        val matrixRes = client.get("/api/matrix?root=C&drop=d2&inv=0")
        assertEquals(HttpStatusCode.OK, matrixRes.status)
        val matrixJson = Json.parseToJsonElement(matrixRes.bodyAsText()).jsonArray
        assertEquals(9, matrixJson[0].jsonObject["qualities"]?.jsonArray?.size)

        val circleRes = client.get("/api/circle?root=F&top=2")
        assertEquals(HttpStatusCode.OK, circleRes.status)
        val circleJson = Json.parseToJsonElement(circleRes.bodyAsText()).jsonArray
        assertEquals(12, circleJson.size)

        // 4. /api/two-five-one & /api/top-note
        val tfoRes = client.get("/api/two-five-one?key=C&lo=5&hi=8&pent=A&pentType=min&outside=2")
        assertEquals(HttpStatusCode.OK, tfoRes.status)
        val tfoJson = Json.parseToJsonElement(tfoRes.bodyAsText()).jsonArray
        assertEquals(1, tfoJson.size)
        assertEquals("C", tfoJson[0].jsonObject["key"]?.jsonPrimitive?.content)

        val topRes = client.get("/api/top-note?string=1&fret=8&span=3&notes=4")
        assertEquals(HttpStatusCode.OK, topRes.status)
        val topJson = Json.parseToJsonElement(topRes.bodyAsText()).jsonObject
        assertEquals("C", topJson["top"]?.jsonPrimitive?.content)

        // 5. /api/scale (기본, 5도권, CAGED block, 화성·가락단음계 block=400 차단)
        val scaleRes = client.get("/api/scale?root=A&type=pentMin&tuning=b4&lo=5&hi=8")
        assertEquals(HttpStatusCode.OK, scaleRes.status)
        val scaleJson = Json.parseToJsonElement(scaleRes.bodyAsText()).jsonObject
        assertEquals("A Pentatonic Minor", scaleJson["name"]?.jsonPrimitive?.content)
        val positions = scaleJson["positions"]!!.jsonArray
        assertTrue(positions.all {
            val obj = it.jsonObject
            val fret = obj["fret"]!!.jsonPrimitive.int
            val str = obj["string"]!!.jsonPrimitive.int
            fret in 5..8 && str in 1..4
        })

        val scaleBlockRes = client.get("/api/scale?root=C&type=major&tuning=g6&block=1")
        assertEquals(HttpStatusCode.OK, scaleBlockRes.status)
        val scaleBlockJson = Json.parseToJsonElement(scaleBlockRes.bodyAsText()).jsonObject
        assertEquals("A", scaleBlockJson["block"]?.jsonObject?.get("shape")?.jsonPrimitive?.content)
        assertEquals(16, scaleBlockJson["positions"]?.jsonArray?.size)
        assertEquals(31, scaleBlockJson["sequence"]?.jsonArray?.size)

        assertEquals(HttpStatusCode.OK, client.get("/api/scale?root=A&type=harmMinor").status)
        assertEquals(HttpStatusCode.BadRequest, client.get("/api/scale?root=C&type=harmMinor&block=1").status)
        assertEquals(HttpStatusCode.BadRequest, client.get("/api/scale?root=A&type=melMinor&block=2").status)
        assertEquals(HttpStatusCode.BadRequest, client.get("/api/scale?root=C&type=major&block=6").status)

        val scaleCircleRes = client.get("/api/scale?root=C&circle=5")
        assertEquals(HttpStatusCode.OK, scaleCircleRes.status)
        assertEquals(12, Json.parseToJsonElement(scaleCircleRes.bodyAsText()).jsonArray.size)

        val badScaleRes = client.get("/api/scale?type=nope")
        assertEquals(HttpStatusCode.BadRequest, badScaleRes.status)
        assertTrue(Json.parseToJsonElement(badScaleRes.bodyAsText()).jsonObject["error"]?.jsonPrimitive?.content?.isNotBlank() == true)

        // 5-2. /api/double-stops
        val dsRes = client.get("/api/double-stops?root=C&type=major&interval=3rd&pair=2-3")
        assertEquals(HttpStatusCode.OK, dsRes.status)
        val dsJson = Json.parseToJsonElement(dsRes.bodyAsText()).jsonObject
        assertEquals("C Major (Ionian)", dsJson["name"]?.jsonPrimitive?.content)
        assertEquals("2-3", dsJson["strings"]?.jsonPrimitive?.content)
        assertTrue((dsJson["count"]?.jsonPrimitive?.int ?: 0) >= 10)
        assertEquals(HttpStatusCode.BadRequest, client.get("/api/double-stops?interval=2nd").status)

        // 6. /api/interpret
        assertEquals(HttpStatusCode.BadRequest, client.get("/api/interpret?frets=1,2").status)
        val interpRes = client.get("/api/interpret?frets=x,x,4,2,2,4")
        assertEquals(HttpStatusCode.OK, interpRes.status)
        assertTrue(Json.parseToJsonElement(interpRes.bodyAsText()).jsonArray.size >= 4)

        // 7. Unknown /api route -> 404
        val notFoundRes = client.get("/api/not-found")
        assertEquals(HttpStatusCode.NotFound, notFoundRes.status)
        val notFoundJson = Json.parseToJsonElement(notFoundRes.bodyAsText()).jsonObject
        assertEquals("없는 API입니다", notFoundJson["error"]?.jsonPrimitive?.content)
        assertEquals(9, notFoundJson["apis"]?.jsonArray?.size)

        // 8. Static file serving (GET /)
        val indexRes = client.get("/")
        assertEquals(HttpStatusCode.OK, indexRes.status)
        assertTrue(indexRes.bodyAsText().contains("<!doctype html>", ignoreCase = true))
    }

    @Test
    fun `Z1 API 응답 X-Frame-Options DENY 헤더 검증`() = testApplication {
        application {
            module(dbConfig = null, authConfig = null)
        }
        val res = client.get("/api/health")
        assertEquals(HttpStatusCode.OK, res.status)
        assertEquals("DENY", res.headers["X-Frame-Options"])
        assertNull(res.headers["Content-Security-Policy"])
    }

    @Test
    fun `Z2 정적 HTML 서빙 시 Clickjacking 방지 헤더 검증`() = testApplication {
        application {
            module(publicDir = spaPublicDir(), dbConfig = null, authConfig = null)
        }
        for (path in listOf("/", "/index.html")) {
            val res = client.get(path)
            assertEquals(HttpStatusCode.OK, res.status)
            assertEquals("frame-ancestors 'none'", res.headers["Content-Security-Policy"])
            assertEquals("DENY", res.headers["X-Frame-Options"])
            assertEquals("no-cache", res.headers["Cache-Control"])
        }
    }

    @Test
    fun `Z3 정적 HTML HEAD 응답 Content-Length 단일 헤더 검증`() = testApplication {
        application {
            module(publicDir = spaPublicDir(), dbConfig = null, authConfig = null)
        }
        val getRes = client.get("/")
        val headRes = client.head("/")
        assertEquals(HttpStatusCode.OK, headRes.status)
        assertEquals(listOf(getRes.bodyAsBytes().size.toString()), headRes.headers.getAll(HttpHeaders.ContentLength))
        assertEquals("frame-ancestors 'none'", headRes.headers["Content-Security-Policy"])
        assertTrue(headRes.bodyAsBytes().isEmpty())
    }

    private fun playerEmbedPublicDir(): java.io.File {
        val dir = spaPublicDir()
        java.io.File(dir, "player-embed.html").writeText("<!doctype html><html><body><div id=\"player\"></div></body></html>")
        java.io.File(dir, "player-embed.js").writeText("'use strict';")
        return dir
    }

    @Test
    fun `M1A2-Z4 player-embed_html만 앱 출처 iframe 허용 CSP와 Referrer-Policy, X-Frame-Options 없음`() = testApplication {
        application { module(publicDir = playerEmbedPublicDir(), dbConfig = null, authConfig = null) }
        for (res in listOf(client.get("/player-embed.html"), client.head("/player-embed.html"))) {
            assertEquals(HttpStatusCode.OK, res.status)
            assertNull(res.headers["X-Frame-Options"])
            assertEquals(PLAYER_EMBED_CSP, res.headers["Content-Security-Policy"])
            assertEquals(listOf(PLAYER_EMBED_CSP), res.headers.getAll("Content-Security-Policy"))
            assertTrue(PLAYER_EMBED_CSP.contains("frame-ancestors capacitor://localhost https://localhost;"))
            assertEquals("strict-origin-when-cross-origin", res.headers["Referrer-Policy"])
            assertEquals("nosniff", res.headers["X-Content-Type-Options"])
            assertEquals("no-cache", res.headers["Cache-Control"])
        }
    }

    @Test
    fun `M1A2-Z5 player-embed 외 경로는 X-Frame-Options DENY와 frame-ancestors none 유지`() = testApplication {
        application { module(publicDir = playerEmbedPublicDir(), dbConfig = null, authConfig = null) }
        for (path in listOf("/", "/index.html", "/practice.html")) {
            val res = client.get(path)
            assertEquals(HttpStatusCode.OK, res.status, path)
            assertEquals("DENY", res.headers["X-Frame-Options"], path)
            assertEquals("frame-ancestors 'none'", res.headers["Content-Security-Policy"], path)
            assertNull(res.headers["Referrer-Policy"], path)
        }
        val js = client.get("/player-embed.js")
        assertEquals(HttpStatusCode.OK, js.status)
        assertEquals("DENY", js.headers["X-Frame-Options"])
        assertNull(js.headers["Content-Security-Policy"])
        val health = client.get("/api/health")
        assertEquals("DENY", health.headers["X-Frame-Options"])
        assertNull(health.headers["Content-Security-Policy"])
        // 경로 변형은 예외에 들어가지 않는다
        val variant = client.get("/player-embed.html/")
        assertEquals("DENY", variant.headers["X-Frame-Options"])
    }

    private fun spaPublicDir(withSpa: Boolean = true): java.io.File {
        val dir = kotlin.io.path.createTempDirectory("ulp-public").toFile()
        java.io.File(dir, "config.js").writeText("window.ULEVELP_CONFIG = {};")
        if (withSpa) java.io.File(dir, "spa.html").writeText("<!doctype html><html><body><div id=\"root\"></div></body></html>")
        return dir
    }

    @Test
    fun `Z4 spa_html이 있으면 HTML 진입 경로에 spa_html을 서빙한다`() = testApplication {
        application { module(publicDir = spaPublicDir(true), dbConfig = null, authConfig = null) }
        for (path in listOf("/", "/index.html", "/practice.html", "/notes.html", "/note.html?id=x", "/progressions.html")) {
            val res = client.get(path)
            assertEquals(HttpStatusCode.OK, res.status, path)
            assertTrue(res.bodyAsText().contains("id=\"root\""), path)
            assertEquals("frame-ancestors 'none'", res.headers["Content-Security-Policy"], path)
            assertEquals("no-cache", res.headers["Cache-Control"], path)
        }
        val head = client.head("/practice.html")
        assertEquals(listOf("<!doctype html><html><body><div id=\"root\"></div></body></html>".length.toString()), head.headers.getAll(HttpHeaders.ContentLength))
        assertEquals("window.ULEVELP_CONFIG = {};", client.get("/config.js").bodyAsText())
        assertEquals(HttpStatusCode.NotFound, client.get("/unknown.html").status)
    }

    @Test
    fun `Z6 spa_html이 없으면 진입 경로 요청에 404 NotFound를 반환한다`() = testApplication {
        application { module(publicDir = spaPublicDir(false), dbConfig = null, authConfig = null) }
        assertEquals(HttpStatusCode.NotFound, client.get("/").status)
        assertEquals(HttpStatusCode.NotFound, client.get("/practice.html").status)
        assertEquals(HttpStatusCode.NotFound, client.get("/notes.html").status)
    }

    // ---------- 3NPS 7포지션 (명세 E2-1_R2-2_3NPS_구현명세.md §4·§8, test/engine.test.js와 같은 골든) ----------
    private val nps3Golden = mapOf(
        "harmMinor" to listOf(
            "8 9 10 11 12 ^13 ^14 ^15 ^16 ^17 x6:3.2 x7:3",
            "10 11 12 ^13 ^14 ^15 ^16 ^17 x6:5.1 x7:5 8 9",
            "11 12 ^13 ^14 ^15 ^16 ^17 x6:6.5.3 x7:6.5 8 9 10",
            "^13 ^14 ^15 ^16 x5:4.3.1 x6:4.3 x7:4.3 8 9 10 11 12",
            "^15 ^16 ^17 x6:6.2.1 x7:6 8 9 10 11 12 ^13 ^14",
            "^16 x5:6.4 x6:6.4 x7:6 8 9 10 11 12 ^13 ^14 ^15",
            "x7:5.4 x8:5.4 9 10 11 12 13 ^14 ^15 ^16 ^17 x6:5.4.2",
        ),
        "melMinor" to listOf(
            "8 9 10 11 12 ^13 ^14 ^15 ^16 ^17 x6:5.3 x7:5.3",
            "10 11 12 ^13 ^14 ^15 ^16 ^17 x6:5.3.1 x7:5.3 8 9",
            "11 12 ^13 ^14 ^15 ^16 x5:6.3.1 x6:6.3 x7:6 8 9 10",
            "^13 ^14 ^15 ^16 x5:6.4.1 x6:6.4 x7:6.4 8 9 10 11 12",
            "^15 ^16 ^17 x6:6.4.2 x7:6.4 8 9 10 11 12 ^13 ^14",
            "^17 x6:4.2 x7:4 8 9 10 11 12 ^13 ^14 ^15 ^16",
            "x7:5 x8:5 9 10 11 12 13 ^14 ^15 ^16 ^17 x6:5.2",
        ),
    )

    private fun nps3Fails(frets: List<Int>): List<Int> = (0 until 6).filter { s ->
        val first = frets[s * 3]
        val span = frets[s * 3 + 2] - first
        !(span <= 3 || (span == 4 && first >= 8))
    }

    @Test
    fun `3NPS 엔진 g6 두 단음계 168폼이 판정표 불변식 합계 70 64 34 와 대표 사례에 맞다`() {
        val tally = mutableMapOf("low" to 0, "high" to 0, "wide" to 0)
        for ((scaleId, rows) in nps3Golden) {
            val scPcs = CT.scaleInfo(0, scaleId).notes.map { it.pc }.toSet()
            rows.forEachIndexed { pi, row ->
                val cells = row.split(" ")
                assertEquals(12, cells.size)
                cells.forEachIndexed { rootPc, cell ->
                    val where = "${CT.NAMES[rootPc]} $scaleId P${pi + 1}"
                    val form = assertNotNull(CT.scaleNps3(rootPc, scaleId, "g6", pi + 1), where)
                    val n = form.notes
                    val isWide = cell.startsWith("x")
                    val octave = if (cell.startsWith("^")) "high" else "low"
                    val fret = cell.removePrefix("^").removePrefix("x").substringBefore(":").toInt()
                    val wideS = if (isWide) cell.substringAfter(":").split(".").map { 6 - it.toInt() }.sorted() else emptyList()
                    assertEquals(octave, form.octave, where)
                    assertEquals(isWide, form.wide, where)
                    assertEquals(fret, n[0].f, where)
                    assertEquals(wideS, form.wideStrings, where)
                    tally[if (isWide) "wide" else octave] = tally.getValue(if (isWide) "wide" else octave) + 1
                    assertEquals(18, n.size, where)
                    for (s in 0 until 6) assertEquals(listOf(s, s, s), n.subList(s * 3, s * 3 + 3).map { it.s }, where)
                    val expected = (n.first().pitch..n.last().pitch).filter { CT.pc(it - rootPc) in scPcs }
                    assertEquals(expected, n.map { it.pitch }, where)
                    assertTrue(n.all { it.f in 1..22 && it.pitch == CT.TUNING_BY.getValue("g6").open[it.s] + it.f }, where)
                    assertEquals(1, n.count { it.isLowestRoot }, where)
                    assertEquals(n.indexOfFirst { it.isRoot }, n.indexOfFirst { it.isLowestRoot }, where)
                    assertEquals(n.minOf { it.f } to n.maxOf { it.f }, form.lo to form.hi, where)
                    assertEquals(n[0].deg, form.startDegree, where)
                    assertEquals(if (isWide) form.wideStrings else emptyList(), nps3Fails(n.map { it.f }), where)
                }
            }
        }
        assertEquals(mapOf("low" to 70, "high" to 64, "wide" to 34), tally)

        fun frets(f: CT.Nps3Form) = f.notes.joinToString(" ") { it.f.toString() }
        val c4 = CT.scaleNps3(0, "harmMinor", "g6", 4)!!
        assertEquals("13 15 16 14 15 17 13 15 17 13 16 17 15 16 18 15 16 19", frets(c4))
        val gb7 = CT.scaleNps3(6, "harmMinor", "g6", 7)!!
        assertEquals("13 14 16 12 14 16 12 15 16 13 14 16 14 15 18 14 16 17", frets(gb7))
        assertEquals("low", gb7.octave)
        val b1 = CT.scaleNps3(11, "harmMinor", "g6", 1)!!
        assertEquals("7 9 10 7 9 10 8 9 11 7 9 11 8 11 12 9 10 12", frets(b1))
        assertEquals(listOf(3), b1.wideStrings)

        // 재생 순서 D3-B: 최저 근음 시작·끝, 35음
        val c1 = CT.scaleNps3(0, "harmMinor", "g6", 1)!!
        val s1 = CT.scaleNps3Seq(c1.notes)
        assertEquals(35, s1.size)
        assertEquals(listOf(c1.notes[0], c1.notes[17], c1.notes[0]), listOf(s1[0], s1[17], s1[34]))
        val s4 = CT.scaleNps3Seq(c4.notes)
        assertEquals(listOf(c4.notes[4], c4.notes[4]), listOf(s4[0], s4[34]))

        assertFalse(CT.nps3Supported("major", "g6"))
        assertFalse(CT.nps3Supported("harmMinor", "b6"))
        assertNull(CT.scaleNps3(0, "major", "g6", 1))
        assertFailsWith<IllegalArgumentException> { CT.scaleNps3(0, "harmMinor", "g6", 0) }
        assertFailsWith<IllegalArgumentException> { CT.scaleNps3(0, "harmMinor", "g6", 8) }
    }

    @Test
    fun `3NPS API scale position 200 응답과 400 조합`() = testApplication {
        application { module(dbConfig = null, authConfig = null) }
        val res = client.get("/api/scale?root=B&type=harmMinor&tuning=g6&position=1")
        assertEquals(HttpStatusCode.OK, res.status)
        val json = Json.parseToJsonElement(res.bodyAsText()).jsonObject
        assertEquals("B Harmonic Minor", json["name"]!!.jsonPrimitive.content)
        val nps = json["nps"]!!.jsonObject
        assertEquals(1, nps["position"]!!.jsonPrimitive.int)
        assertEquals("1", nps["startDegree"]!!.jsonPrimitive.content)
        assertEquals("low", nps["octave"]!!.jsonPrimitive.content)
        assertEquals(true, nps["wide"]!!.jsonPrimitive.boolean)
        assertEquals(listOf(3), nps["wideStrings"]!!.jsonArray.map { it.jsonPrimitive.int })
        assertEquals(7 to 12, nps["lo"]!!.jsonPrimitive.int to nps["hi"]!!.jsonPrimitive.int)
        assertEquals(
            Json.parseToJsonElement("""{"string":6,"fret":7,"pitch":47,"note":"B","degree":"1","isRoot":true,"isLowestRoot":true}"""),
            nps["notes"]!!.jsonArray[0],
        )
        assertEquals(nps["notes"], json["positions"])
        assertEquals(18, json["positions"]!!.jsonArray.size)
        assertEquals(35, json["sequence"]!!.jsonArray.size)

        val bb1 = Json.parseToJsonElement(client.get("/api/scale?root=Bb&type=harmMinor&position=1").bodyAsText()).jsonObject
        assertEquals(listOf(2, 3), bb1["nps"]!!.jsonObject["wideStrings"]!!.jsonArray.map { it.jsonPrimitive.int })

        val bad = mapOf(
            "type=harmMinor&position=0" to "position 는 1~7 사이 정수여야 합니다",
            "type=harmMinor&position=8" to "position 는 1~7 사이 정수여야 합니다",
            "type=harmMinor&position=x" to "position 는 1~7 사이 정수여야 합니다",
            "type=major&position=1" to "3NPS 포지션(position)은 harmMinor, melMinor 만 지원합니다",
            "type=harmMinor&tuning=b6&position=1" to "3NPS 포지션(position)은 기타 6현(g6)만 지원합니다",
            "type=major&block=1&position=1" to "block 과 position 은 함께 쓸 수 없습니다",
        )
        for ((qs, msg) in bad) {
            val r = client.get("/api/scale?$qs")
            assertEquals(HttpStatusCode.BadRequest, r.status, qs)
            assertEquals(msg, Json.parseToJsonElement(r.bodyAsText()).jsonObject["error"]!!.jsonPrimitive.content, qs)
        }
        assertEquals(12, Json.parseToJsonElement(client.get("/api/scale?root=C&circle=5&position=1").bodyAsText()).jsonArray.size)
        val plain = Json.parseToJsonElement(client.get("/api/scale?root=C&type=harmMinor&position=").bodyAsText()).jsonObject
        assertNull(plain["nps"])
    }
}
