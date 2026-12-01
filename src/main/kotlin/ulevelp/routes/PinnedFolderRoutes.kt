package ulevelp.routes

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import ulevelp.api.InvalidInputException
import ulevelp.auth.SupabaseAuthPlugin
import ulevelp.auth.SupabaseJwtVerifier
import ulevelp.auth.requireAuthUser
import ulevelp.service.PinnedFolderService
import ulevelp.service.ProfileService
import java.util.UUID

private val PINNED_UUID_REGEX = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

/** 경로의 folderId. 형식이 틀리면 400 INVALID_INPUT(LB_구현명세 §1.4 C-1) */
private fun parseFolderId(raw: String?): UUID {
    if (raw == null || !PINNED_UUID_REGEX.matches(raw)) throw InvalidInputException("folderId 형식이 올바르지 않습니다.")
    return try {
        UUID.fromString(raw)
    } catch (_: IllegalArgumentException) {
        throw InvalidInputException("folderId 형식이 올바르지 않습니다.")
    }
}

/** LB-1 커뮤니티 폴더 참조(핀) — `/api/v1/pinned-folders` (LB_구현명세 §1.4 B~E). 무료 포함 전 티어 */
fun Route.registerPinnedFolderRoutes(
    jwtVerifier: SupabaseJwtVerifier?,
    profileService: ProfileService,
    pinnedFolderService: PinnedFolderService
) {
    route("/pinned-folders") {
        install(SupabaseAuthPlugin) {
            this.jwtVerifier = jwtVerifier
            this.profileService = profileService
        }

        get {
            val user = call.requireAuthUser()
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, pinnedFolderService.list(user.id))
        }

        get("/{folderId}") {
            val user = call.requireAuthUser()
            val folderId = parseFolderId(call.parameters["folderId"])
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, pinnedFolderService.detail(user.id, folderId))
        }

        put("/{folderId}") {
            val user = call.requireAuthUser()
            val folderId = parseFolderId(call.parameters["folderId"])
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, pinnedFolderService.pin(user.id, folderId))
        }

        delete("/{folderId}") {
            val user = call.requireAuthUser()
            val folderId = parseFolderId(call.parameters["folderId"])
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(HttpStatusCode.OK, pinnedFolderService.unpin(user.id, folderId))
        }
    }
}
