package ulevelp.routes

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import ulevelp.api.*
import ulevelp.auth.SupabaseAuthPlugin
import ulevelp.auth.SupabaseJwtVerifier
import ulevelp.auth.requireAuthUser
import ulevelp.service.*
import java.util.UUID

private fun ApplicationCall.noStore() = response.headers.append(HttpHeaders.CacheControl, "no-store")

private const val SCORE_JSON_MARGIN = 8_192L
private const val SCORE_SMALL_JSON = 4_096L
private const val SCORE_MEDIUM_JSON = 65_536L

private fun scoreFileInvalid(message: String) = ApiException(HttpStatusCode.BadRequest, "INVALID_SCORE_FILE", message)

/** 악보로 받는 형식만 통과시킨다(PDF·PNG·JPEG·WEBP). 확장자·매직 바이트 검사는 NOTES 첨부와 같다 */
private fun detectScoreType(fileName: String, bytes: ByteArray): NoteFileType {
    val type = try {
        NoteFileValidator.detect(fileName, bytes)
    } catch (e: ApiException) {
        throw scoreFileInvalid(e.message)
    }
    if (type !in ScoreService.SCORE_TYPES) throw scoreFileInvalid("악보는 PDF·PNG·JPG·WEBP만 올릴 수 있습니다.")
    return type
}

/** SC-2 악보 API A1~A8 (명세 §4). 모두 로그인 필요, 남의 것·없는 것은 404 */
fun Route.registerScoreRoutes(
    jwtVerifier: SupabaseJwtVerifier?,
    profileService: ProfileService,
    scoreService: ScoreService
) {
    route("/scores") {
        install(SupabaseAuthPlugin) {
            this.jwtVerifier = jwtVerifier
            this.profileService = profileService
        }

        post {
            val user = call.requireAuthUser()
            if (!scoreService.isStorageConfigured) {
                throw ApiException(HttpStatusCode.ServiceUnavailable, "STORAGE_UNAVAILABLE", "파일 저장소가 설정되어 있지 않습니다.")
            }
            val tooLarge = ApiException(HttpStatusCode.PayloadTooLarge, "SCORE_FILE_TOO_LARGE", "악보 파일은 20MB 이하만 올릴 수 있습니다.")
            val received = receiveUploadMultipart(call, tooLarge, setOf("title", "noteFileId"))
            val bytes = received.bytes ?: throw InvalidInputException("file 파트가 필요합니다.")
            if (bytes.size > NoteFileValidator.MAX_FILE_BYTES) throw tooLarge
            if (bytes.isEmpty()) throw InvalidInputException("파일이 비어 있습니다.")
            val cleanName = NoteFileValidator.sanitizeFileName(received.fileName)
            val type = detectScoreType(cleanName, bytes)
            val title = received.fields["title"]?.trim()?.takeIf { it.isNotEmpty() }
            if (title != null && title.length > ScoreService.MAX_TITLE) {
                throw InvalidInputException("title은 ${ScoreService.MAX_TITLE}자 이하여야 합니다.")
            }
            val noteFileId = received.fields["noteFileId"]?.trim()?.takeIf { it.isNotEmpty() }?.let {
                try { UUID.fromString(it) } catch (_: IllegalArgumentException) { throw InvalidInputException("noteFileId 형식이 올바르지 않습니다.") }
            }
            val score = scoreService.upload(user.id, title, cleanName, type, bytes, noteFileId)
            call.noStore()
            call.respond(HttpStatusCode.Created, ScoreEnvelope(score))
        }

        post("/from-note-file") {
            val user = call.requireAuthUser()
            val body = call.receiveJsonObjectLimited(SCORE_SMALL_JSON, "REQUEST_TOO_LARGE", "요청 본문이 너무 큽니다.")
            val noteFileId = body.requireUuid("noteFileId")
            val result = scoreService.fromNoteFile(user.id, noteFileId)
            call.noStore()
            call.respond(if (result.created) HttpStatusCode.Created else HttpStatusCode.OK, ScoreEnvelope(result.score))
        }

        get("/{scoreId}") {
            val user = call.requireAuthUser()
            val scoreId = parsePathUuid(call.parameters["scoreId"])
            call.noStore()
            call.respond(HttpStatusCode.OK, ScoreEnvelope(scoreService.get(user.id, scoreId)))
        }

        get("/{scoreId}/url") {
            val user = call.requireAuthUser()
            val scoreId = parsePathUuid(call.parameters["scoreId"])
            val url = scoreService.url(user.id, scoreId)
            call.noStore()
            call.respond(HttpStatusCode.OK, url)
        }

        patch("/{scoreId}") {
            val user = call.requireAuthUser()
            val scoreId = parsePathUuid(call.parameters["scoreId"])
            val body = call.receiveJsonObjectLimited(SCORE_SMALL_JSON, "REQUEST_TOO_LARGE", "요청 본문이 너무 큽니다.")
            val title = body.requireString("title", ScoreService.MAX_TITLE)
            if (title.isEmpty()) throw InvalidInputException("title은 빈 문자열일 수 없습니다.")
            val score = scoreService.rename(user.id, scoreId, title)
            call.noStore()
            call.respond(HttpStatusCode.OK, ScoreEnvelope(score))
        }

        put("/{scoreId}/layout") {
            val user = call.requireAuthUser()
            val scoreId = parsePathUuid(call.parameters["scoreId"])
            val body = call.receiveJsonObjectLimited(
                ScoreLayout.MAX_LAYOUT_BYTES + SCORE_JSON_MARGIN, "SCORE_LAYOUT_TOO_LARGE", "악보 자르기 결과는 512KB까지 저장할 수 있습니다."
            )
            val rev = body.requireInt("rev", 1, Int.MAX_VALUE)
            val layout = body["layout"]?.takeIf { it !is JsonNull } ?: throw InvalidInputException("layout 값이 필요합니다.")
            if (layout.toString().toByteArray(Charsets.UTF_8).size > ScoreLayout.MAX_LAYOUT_BYTES) {
                throw ApiException(HttpStatusCode.PayloadTooLarge, "SCORE_LAYOUT_TOO_LARGE", "악보 자르기 결과는 512KB까지 저장할 수 있습니다.")
            }
            val moved = ScoreLayout.parseMoved(body["moved"])
            val status = body.optString("status", 20)
            val result = scoreService.putLayout(user.id, scoreId, rev, layout, moved, status)
            call.noStore()
            call.respond(HttpStatusCode.OK, result)
        }

        put("/{scoreId}/tempo") {
            val user = call.requireAuthUser()
            val scoreId = parsePathUuid(call.parameters["scoreId"])
            val body = call.receiveJsonObjectLimited(SCORE_MEDIUM_JSON, "REQUEST_TOO_LARGE", "요청 본문이 너무 큽니다.")
            val rev = body.requireInt("rev", 1, Int.MAX_VALUE)
            val tempo = body["tempo"]?.takeIf { it !is JsonNull } ?: throw InvalidInputException("tempo 값이 필요합니다.")
            val score = scoreService.putTempo(user.id, scoreId, rev, tempo)
            call.noStore()
            call.respond(HttpStatusCode.OK, ScoreEnvelope(score))
        }

        post("/{scoreId}/copy-to-notes") {
            val user = call.requireAuthUser()
            val scoreId = parsePathUuid(call.parameters["scoreId"])
            val body = call.receiveJsonObjectLimited(SCORE_SMALL_JSON, "REQUEST_TOO_LARGE", "요청 본문이 너무 큽니다.")
            val folderId = if (body["folderId"] == null || body["folderId"] is JsonNull) null else body.requireUuid("folderId")
            val title = body.optString("title", NoteDocService.MAX_TITLE)
            val result = scoreService.copyToNotes(user.id, scoreId, folderId, title)
            call.noStore()
            call.respond(HttpStatusCode.Created, result)
        }
    }
}

/**
 * SC-2 곡 연결 API A9~A12. 곡 경로에는 이미 인증 플러그인이 설치돼 있으므로(같은 경로에 두 번 설치 금지)
 * `SongRoutes.kt`의 기존 `route("/songs")` 블록 안에서 호출한다
 */
fun Route.registerSongScoreRoutes(scoreService: ScoreService) {
    get("/{songId}/score") {
        val user = call.requireAuthUser()
        val songId = parsePathUuid(call.parameters["songId"])
        val result = scoreService.songScore(user.id, songId)
        call.noStore()
        call.respond(HttpStatusCode.OK, result)
    }

    put("/{songId}/score") {
        val user = call.requireAuthUser()
        val songId = parsePathUuid(call.parameters["songId"])
        val body = call.receiveJsonObjectLimited(SCORE_SMALL_JSON, "REQUEST_TOO_LARGE", "요청 본문이 너무 큽니다.")
        val scoreId = body.requireUuid("scoreId")
        val result = scoreService.linkSong(user.id, songId, scoreId)
        call.noStore()
        call.respond(HttpStatusCode.OK, result)
    }

    delete("/{songId}/score") {
        val user = call.requireAuthUser()
        val songId = parsePathUuid(call.parameters["songId"])
        scoreService.unlinkSong(user.id, songId)
        call.noStore()
        call.respond(HttpStatusCode.OK, buildJsonObject { put("ok", true) })
    }

    put("/{songId}/score/sections") {
        val user = call.requireAuthUser()
        val songId = parsePathUuid(call.parameters["songId"])
        val body = call.receiveJsonObjectLimited(131_072L, "SCORE_SECTIONS_TOO_LARGE", "구간 요청은 128 KiB 이하여야 합니다.")
        if (body.keys != setOf("scoreId", "scoreRev", "rev", "sections") || body["sections"] is JsonNull) {
            throw InvalidInputException("scoreId, scoreRev, rev, sections만 빠짐없이 보내 주세요.")
        }
        val scoreId = body.requireUuid("scoreId")
        val scoreRev = body.requireInt("scoreRev", 1, Int.MAX_VALUE)
        val rev = body.requireInt("rev", 1, Int.MAX_VALUE)
        val sections = ScoreLayout.parseSections(body.getValue("sections"))
        val link = scoreService.putSections(user.id, songId, scoreId, scoreRev, rev, sections)
        call.noStore()
        call.respond(HttpStatusCode.OK, ScoreLinkEnvelope(link))
    }

    put("/{songId}/score/anchors") {
        val user = call.requireAuthUser()
        val songId = parsePathUuid(call.parameters["songId"])
        val body = call.receiveJsonObjectLimited(SCORE_MEDIUM_JSON, "REQUEST_TOO_LARGE", "요청 본문이 너무 큽니다.")
        val rev = body.requireInt("rev", 1, Int.MAX_VALUE)
        val anchors = body["anchors"]?.takeIf { it !is JsonNull } ?: throw InvalidInputException("anchors 값이 필요합니다.")
        val link = scoreService.putAnchors(user.id, songId, rev, anchors)
        call.noStore()
        call.respond(HttpStatusCode.OK, ScoreLinkEnvelope(link))
    }
}
