package ulevelp.routes

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import ulevelp.api.requireDate
import ulevelp.api.requireInt
import ulevelp.api.InvalidInputException
import ulevelp.api.receiveJsonObject
import ulevelp.auth.SupabaseAuthPlugin
import ulevelp.auth.SupabaseJwtVerifier
import ulevelp.auth.requireAuthUser
import ulevelp.service.InstrumentPracticeRunService
import ulevelp.service.ProfileService
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

internal fun Route.registerInstrumentPracticeRunRoutes(
    verifier: SupabaseJwtVerifier?, profiles: ProfileService, runs: InstrumentPracticeRunService
) {
    route("/me/instrument-practice-runs") {
        install(SupabaseAuthPlugin) {
            jwtVerifier = verifier
            profileService = profiles
        }
        get("/summary") {
            val user = call.requireAuthUser()
            call.response.header(HttpHeaders.CacheControl, "no-store")
            val today = parseQueryDate("today", call.request.queryParameters["today"]) ?: LocalDate.now(ZoneOffset.UTC)
            call.respond(mapOf("thisWeekSeconds" to runs.summary(user.id, today)))
        }
        put("/{runId}") {
            val user = call.requireAuthUser()
            call.response.header(HttpHeaders.CacheControl, "no-store")
            val raw = call.parameters["runId"] ?: throw InvalidInputException("runId가 필요합니다.")
            val id = try {
                UUID.fromString(raw)
            } catch (_: IllegalArgumentException) {
                throw InvalidInputException("runId 형식이 올바르지 않습니다.")
            }
            if (!id.toString().equals(raw, ignoreCase = true) || !call.request.contentType().match(ContentType.Application.Json)) {
                throw InvalidInputException("UUID와 JSON 본문을 확인해 주세요.")
            }
            val body = call.receiveJsonObject()
            val date = body.requireDate("date")
            val seconds = body.requireInt("seconds", 0, 86400)
            if (body.size != 2) throw InvalidInputException("date와 seconds만 보내 주세요.")
            runs.save(user.id, id, date, seconds)
            call.respond(mapOf("ok" to true))
        }
    }
}
