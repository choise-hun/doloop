package ulevelp.routes

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import ulevelp.api.InvalidInputException
import ulevelp.api.receiveJsonObjectLimited
import ulevelp.auth.SupabaseAuthPlugin
import ulevelp.auth.SupabaseJwtVerifier
import ulevelp.auth.requireAuthUser
import ulevelp.service.InstrumentPracticeSettingsService
import ulevelp.service.ProfileService
import ulevelp.service.parsePracticeSettings

fun Route.registerInstrumentPracticeSettingsRoutes(
    verifier: SupabaseJwtVerifier?,
    profiles: ProfileService,
    settings: InstrumentPracticeSettingsService
) {
    route("/me/instrument-practice-settings") {
        install(SupabaseAuthPlugin) {
            jwtVerifier = verifier
            profileService = profiles
        }
        get {
            val user = call.requireAuthUser()
            val request = call.request
            if (!request.queryParameters.isEmpty() ||
                request.header(HttpHeaders.TransferEncoding) != null ||
                (request.header(HttpHeaders.ContentLength)?.toLongOrNull() ?: 0L) > 0L
            ) throw InvalidInputException("조회에는 본문이나 쿼리를 보낼 수 없습니다.")
            val result = settings.access(user.id)
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(result)
        }
        put {
            val user = call.requireAuthUser()
            if (!call.request.queryParameters.isEmpty() ||
                !call.request.isSettingsJson()
            ) throw InvalidInputException("쿼리 없이 JSON 본문을 보내 주세요.")
            val body = call.receiveJsonObjectLimited(4096, "PAYLOAD_TOO_LARGE", "설정은 4,096바이트까지 보낼 수 있습니다.")
            val result = settings.access(user.id, parsePracticeSettings(body))
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(result)
        }
    }
}

private fun ApplicationRequest.isSettingsJson(): Boolean {
    val raw = header(HttpHeaders.ContentType) ?: return false
    return try {
        ContentType.parse(raw).match(ContentType.Application.Json)
    } catch (_: BadContentTypeFormatException) {
        false
    }
}
