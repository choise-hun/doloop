package ulevelp.routes

import io.ktor.http.*
import io.ktor.http.content.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.utils.io.readRemaining
import kotlinx.coroutines.CancellationException
import kotlinx.io.readByteArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import ulevelp.api.*
import ulevelp.auth.SupabaseAuthPlugin
import ulevelp.auth.SupabaseJwtVerifier
import ulevelp.auth.requireAuthUser
import ulevelp.service.*
import java.math.BigDecimal
import java.math.RoundingMode
import java.util.UUID

fun Route.registerSongRoutes(
    jwtVerifier: SupabaseJwtVerifier?,
    profileService: ProfileService,
    songService: SongService,
    storageTrashService: StorageTrashService,
    playlistImportService: PlaylistImportService,
    playlistLinkService: PlaylistLinkService,
    scoreService: ScoreService
) {
    route("/songs") {
        install(SupabaseAuthPlugin) {
            this.jwtVerifier = jwtVerifier
            this.profileService = profileService
        }

        // SC-2: 곡 × 악보 연결 A9~A12 (같은 경로에 인증 플러그인을 두 번 설치하지 않으려고 이 블록 안에서 등록)
        registerSongScoreRoutes(scoreService)

        get {
            val user = call.requireAuthUser()
            val rawStatus = call.request.queryParameters["status"]
            val statusCode = if (!rawStatus.isNullOrEmpty()) {
                SongService.normalizeStatus(rawStatus)
                    ?: throw InvalidInputException("status 값이 올바르지 않습니다.")
            } else null

            val list = songService.list(user.id, statusCode)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, SongListResponse(songs = list))
        }

        post {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObject()

            val rawVideoId = body["videoId"] ?: throw InvalidInputException("videoId 값이 필요합니다.")
            if (rawVideoId is JsonNull) {
                throw InvalidInputException("videoId 값이 필요합니다.")
            }
            if (rawVideoId !is JsonPrimitive || !rawVideoId.isString || !SongService.VIDEO_ID_REGEX.matches(rawVideoId.content)) {
                throw InvalidInputException("videoId 형식이 올바르지 않습니다.")
            }
            val videoId = rawVideoId.content

            val title = body.optString("title", 300) ?: ""
            val artist = body.optString("artist", 200) ?: ""
            val rateDbl = body.optDouble("rate", 0.25, 2.0) ?: 1.00
            val rate = BigDecimal.valueOf(rateDbl).setScale(2, RoundingMode.HALF_UP)
            // 선택 입력 a·b(M1-1 A6 — 공개 폴더 곡 1개 담기). 새 곡일 때만 쓰인다
            val a = body.optDouble("a", 0.0, 86400.0)?.let { BigDecimal.valueOf(it).setScale(1, RoundingMode.HALF_UP) }
            val b = body.optDouble("b", 0.0, 86400.0)?.let { BigDecimal.valueOf(it).setScale(1, RoundingMode.HALF_UP) }
            if (a != null && b != null && a >= b) {
                throw InvalidInputException("a는 b보다 작아야 합니다.")
            }

            val result = songService.create(user.id, CreateSongInput(videoId, title, artist, rate, a, b))
            val status = if (result.created) HttpStatusCode.Created else HttpStatusCode.OK

            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(status, SongEnvelope(song = result.song))
        }

        get("/by-video/{videoId}") {
            val user = call.requireAuthUser()
            val videoId = call.parameters["videoId"]
            if (videoId == null || !SongService.VIDEO_ID_REGEX.matches(videoId)) {
                throw InvalidInputException("videoId 형식이 올바르지 않습니다.")
            }

            val song = songService.findByVideo(user.id, videoId)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, SongEnvelope(song = song))
        }

        post("/migrate-local") {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObject()

            val itemsArray = body.requireArray("items", 100)
            val markMigrated = body.optBoolean("markMigrated", false)

            val items = mutableListOf<LocalSongItem>()
            var invalidCount = 0
            for (element in itemsArray) {
                val parsed = SongService.parseLocalItem(element)
                if (parsed != null) {
                    items.add(parsed)
                } else {
                    invalidCount++
                }
            }

            val response = songService.migrateLocal(user.id, items, invalidCount, markMigrated)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, response)
        }

        // 재생목록 가져오기 (M1-1 §5-3, M1-2b)
        get("/import-playlist/preview") {
            val user = call.requireAuthUser()
            val url = call.request.queryParameters["url"]?.trim()
            if (url.isNullOrEmpty() || url.length > PlaylistImportService.MAX_URL_LENGTH) {
                throw InvalidInputException("url 값이 필요합니다.")
            }
            val preview = playlistImportService.preview(user.id, url)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, preview)
        }

        post("/import-playlist") {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObject()
            val url = body.requireString("url", PlaylistImportService.MAX_URL_LENGTH)
            if (url.isEmpty()) throw InvalidInputException("url 값이 필요합니다.")

            // categoryId 또는 newCategory:true 중 하나만 (둘 다/없음 400)
            val hasCategoryId = body.containsKey("categoryId") && body["categoryId"] !is JsonNull
            val newCategory = body.optBoolean("newCategory", false)
            val categoryName = body.optString("categoryName", CategoryService.MAX_NAME_LENGTH)
            if (hasCategoryId == newCategory) {
                throw InvalidInputException("categoryId 또는 newCategory:true 중 하나만 보내야 합니다.")
            }
            if (categoryName != null && !newCategory) {
                throw InvalidInputException("categoryName은 newCategory:true와 함께만 쓸 수 있습니다.")
            }
            if (categoryName != null && categoryName.isEmpty()) {
                throw InvalidInputException("categoryName은 비워 둘 수 없습니다.")
            }
            val target = if (newCategory) PlaylistTarget.NewCategory(categoryName)
            else PlaylistTarget.Existing(body.requireUuid("categoryId"))

            val result = playlistImportService.import(user.id, url, target, body.optBoolean("keepLinked", false))
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, result)
        }

        get("/playlist-links") {
            val user = call.requireAuthUser()
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(playlistLinkService.list(user.id))
        }

        post("/playlist-links/sync") {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObject()
            val linkId = if ("linkId" in body) body.requireUuid("linkId") else null
            val result = playlistLinkService.sync(user.id, linkId, body.optBoolean("force", false))
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(result)
        }

        delete("/playlist-links/{linkId}") {
            val user = call.requireAuthUser()
            playlistLinkService.unlink(user.id, parsePathUuid(call.parameters["linkId"]))
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.NoContent)
        }

        // LB-1 Smart Paste 일괄 등록(LB_구현명세 §1.4 A). 리터럴 경로라 /{songId} 계열과 겹치지 않는다
        post("/batch") {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObject()
            val arr = body.requireArray("videoIds", SongService.MAX_BATCH_VIDEO_IDS)
            if (arr.isEmpty()) throw InvalidInputException("videoIds는 1개 이상이어야 합니다.")
            val videoIds = arr.map { elem ->
                if (elem !is JsonPrimitive || !elem.isString || !SongService.VIDEO_ID_REGEX.matches(elem.content)) {
                    throw InvalidInputException("videoIds 형식이 올바르지 않습니다.")
                }
                elem.content
            }.distinct() // 순서 유지 dedup

            val hasCategoryId = body.containsKey("categoryId") && body["categoryId"] !is JsonNull
            val newCategory = body.optBoolean("newCategory", false)
            val categoryName = body.optString("categoryName", CategoryService.MAX_NAME_LENGTH)
            if (hasCategoryId && newCategory) {
                throw InvalidInputException("categoryId와 newCategory:true는 함께 보낼 수 없습니다.")
            }
            if (categoryName != null && !newCategory) {
                throw InvalidInputException("categoryName은 newCategory:true와 함께만 쓸 수 있습니다.")
            }
            val target = when {
                newCategory -> {
                    if (categoryName.isNullOrEmpty()) throw InvalidInputException("categoryName은 비워 둘 수 없습니다.")
                    SongBatchTarget.NewCategory(categoryName)
                }
                hasCategoryId -> SongBatchTarget.Existing(body.requireUuid("categoryId"))
                else -> SongBatchTarget.None
            }

            val result = songService.batchCreate(user.id, videoIds, target)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, result)
        }

        // SL-2 ⑥: 보이는 폴더의 곡 순서 저장(명세 §5). 리터럴 경로라 /{songId} 계열과 겹치지 않는다
        put("/order") {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObject()
            val arr = body.requireArray("ids", SongService.MAX_ORDER_IDS)
            if (arr.isEmpty()) {
                throw InvalidInputException("ids 형식이 올바르지 않습니다.")
            }
            val ids = arr.map { elem ->
                if (elem !is JsonPrimitive || !elem.isString) {
                    throw InvalidInputException("ids 형식이 올바르지 않습니다.")
                }
                // 소문자 표준 표기만 받는다(fromString은 "1-1-1-1-1"·대문자도 받으므로 원문과 같은지 본다)
                runCatching { UUID.fromString(elem.content) }.getOrNull()
                    ?.takeIf { it.toString() == elem.content }
                    ?: throw InvalidInputException("ids 형식이 올바르지 않습니다.")
            }
            if (ids.toSet().size != ids.size) {
                throw InvalidInputException("ids에 같은 곡이 두 번 있습니다.")
            }

            val list = songService.reorder(user.id, ids)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, SongListResponse(songs = list))
        }

        // UXP: 곡 제목 일괄 변경. 리터럴 경로라 /{songId}와 겹치지 않는다
        patch("/titles") {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObject()
            val arr = body.requireArray("items", SongService.MAX_BATCH_TITLES)
            if (arr.isEmpty()) {
                throw InvalidInputException("items가 비어 있습니다.")
            }
            val seen = HashSet<UUID>(arr.size)
            val items = arr.map { elem ->
                val obj = elem as? kotlinx.serialization.json.JsonObject
                    ?: throw InvalidInputException("items 항목 형식이 올바르지 않습니다.")
                val id = obj.requireUuid("id")
                if (!seen.add(id)) {
                    throw InvalidInputException("items에 같은 곡이 두 번 있습니다.")
                }
                val rawTitle = obj.requireString("title", 300)
                if (rawTitle.isBlank()) {
                    throw InvalidInputException("title은 비워 둘 수 없습니다.")
                }
                id to rawTitle
            }
            val list = songService.batchUpdateTitles(user.id, items)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, SongListResponse(songs = list))
        }

        get("/{songId}") {
            val user = call.requireAuthUser()
            val songId = parsePathUuid(call.parameters["songId"])
            val detail = songService.getDetail(user.id, songId)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, detail)
        }

        patch("/{songId}") {
            val user = call.requireAuthUser()
            val songId = parsePathUuid(call.parameters["songId"])
            val body = call.receiveJsonObject()

            val hasStatus = body.containsKey("status") && body["status"] !is JsonNull
            val hasMemo = body.containsKey("memo") && body["memo"] !is JsonNull
            val artist = body.optString("artist", 200)
            val hasTitle = body.containsKey("title") && body["title"] !is JsonNull
            val hasCategoryIds = body.containsKey("categoryIds") && body["categoryIds"] !is JsonNull

            if (!hasStatus && !hasMemo && !hasTitle && artist == null && !hasCategoryIds) {
                throw InvalidInputException("수정할 값(status, memo, title, artist, categoryIds)이 없습니다.")
            }

            val statusCode = if (hasStatus) {
                val elem = body["status"]
                if (elem !is JsonPrimitive || !elem.isString) {
                    throw InvalidInputException("status 값이 올바르지 않습니다.")
                }
                SongService.normalizeStatus(elem.content)
                    ?: throw InvalidInputException("status 값이 올바르지 않습니다.")
            } else null

            val memo = if (hasMemo) {
                body.optString("memo", 2000)
            } else null

            val title = if (hasTitle) {
                val t = body.optString("title", 300)
                if (t.isNullOrBlank()) {
                    throw InvalidInputException("title은 비워 둘 수 없습니다.")
                }
                t
            } else null

            val categoryIds = if (hasCategoryIds) {
                val arr = body.requireArray("categoryIds", CategoryService.MAX_PER_SONG)
                arr.map { elem ->
                    if (elem !is JsonPrimitive || !elem.isString) {
                        throw InvalidInputException("categoryIds 형식이 올바르지 않습니다.")
                    }
                    // fromString은 "1-1-1-1-1"도 받으므로 표준 표기와 같은지 한 번 더 본다
                    runCatching { UUID.fromString(elem.content) }.getOrNull()
                        ?.takeIf { it.toString() == elem.content.lowercase() }
                        ?: throw InvalidInputException("categoryIds 형식이 올바르지 않습니다.")
                }.distinct()
            } else null

            val updated = songService.update(
                user.id,
                songId,
                UpdateSongInput(statusCode, memo, title, categoryIds = categoryIds, artist = artist)
            )
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, SongEnvelope(song = updated))
        }

        delete("/{songId}") {
            val user = call.requireAuthUser()
            val songId = parsePathUuid(call.parameters["songId"])

            val ids = songService.delete(user.id, songId)
            storageTrashService.purge(ids)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(
                HttpStatusCode.OK,
                buildJsonObject { put("ok", true) }
            )
        }

        // ============================================================
        // 구간 프리셋 CRUD (V9)
        // ============================================================
        get("/{songId}/presets") {
            val user = call.requireAuthUser()
            val songId = parsePathUuid(call.parameters["songId"])
            val presets = songService.listPresets(user.id, songId)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, PresetListResponse(presets = presets))
        }

        put("/{songId}/presets") {
            val user = call.requireAuthUser()
            val songId = parsePathUuid(call.parameters["songId"])
            val body = call.receiveJsonObject()

            val rawName = body.requireString("name", 50).trim()
            if (rawName.isEmpty()) {
                throw InvalidInputException("프리셋 이름(name)은 비워 둘 수 없습니다.")
            }

            val aDbl = body.requireDouble("a", -10.0, 86400.0)
            val a = BigDecimal.valueOf(aDbl).setScale(1, RoundingMode.HALF_UP)

            val bDbl = body.requireDouble("b", 0.0, 86400.0)
            val b = BigDecimal.valueOf(bDbl).setScale(1, RoundingMode.HALF_UP)

            if (a >= b) {
                throw InvalidInputException("시작 시간(a)은 끝 시간(b)보다 작아야 합니다.")
            }

            val rateDbl = body.optDouble("rate", 0.25, 2.0) ?: 1.00
            val rate = BigDecimal.valueOf(rateDbl).setScale(2, RoundingMode.HALF_UP)
            val completed = body.optBoolean("completed", false)
            val merge = body.optBoolean("merge", true)
            val waitSec = if ("waitSec" in body) {
                val seconds = body.requireInt("waitSec", 0, 3)
                if (seconds != 0 && seconds != 3) throw InvalidInputException("waitSec은 0 또는 3이어야 합니다.")
                seconds
            } else null

            val preset = songService.upsertPreset(
                userId = user.id,
                songId = songId,
                input = UpsertPresetInput(
                    name = rawName,
                    a = a,
                    b = b,
                    rate = rate,
                    completed = completed,
                    merge = merge,
                    waitSec = waitSec
                )
            )
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, PresetEnvelope(ok = true, preset = preset))
        }

        delete("/{songId}/presets/{presetId}") {
            val user = call.requireAuthUser()
            val songId = parsePathUuid(call.parameters["songId"])
            val presetId = parsePathUuid(call.parameters["presetId"])
            val deleted = songService.deletePreset(user.id, songId, presetId)
            if (!deleted) {
                throw NotFoundException("프리셋을 찾을 수 없습니다.")
            }
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, buildJsonObject { put("ok", true) })
        }
    }
}
