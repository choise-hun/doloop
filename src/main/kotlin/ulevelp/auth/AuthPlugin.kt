package ulevelp.auth

import authkit.AuthenticatedUser
import authkit.InvalidTokenException
import authkit.SupabaseJwtVerifier
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.util.*
import ulevelp.api.ApiException
import ulevelp.api.UnauthorizedException
import ulevelp.service.Locales
import ulevelp.service.ProfileService

val AuthenticatedUserKey = AttributeKey<AuthenticatedUser>("AuthenticatedUser")

class SupabaseAuthPluginConfig {
    var jwtVerifier: SupabaseJwtVerifier? = null
    var profileService: ProfileService? = null
}

/**
 * `/api/v1` 라우트 스코프에 장착되는 Supabase Access Token 검증 및 첫 요청 프로필 자동 생성 플러그인.
 */
val SupabaseAuthPlugin = createRouteScopedPlugin(
    name = "SupabaseAuthPlugin",
    createConfiguration = ::SupabaseAuthPluginConfig
) {
    val verifier = pluginConfig.jwtVerifier
    val profileService = pluginConfig.profileService

    onCall { call ->
        if (call.request.httpMethod == HttpMethod.Options) {
            return@onCall
        }

        // SEC-1: 설정 오류를 로그인 실패(401)와 구분한다. 운영(Cloud Run)에서는 기동 단계에서 막힌다(Main)
        val activeVerifier = verifier
            ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "AUTH_UNAVAILABLE", "서버 인증 설정이 구성되어 있지 않습니다.")

        val authHeader = call.request.headers[HttpHeaders.Authorization]
        val user = try {
            activeVerifier.verifyBearerHeader(authHeader)
        } catch (e: InvalidTokenException) {
            throw UnauthorizedException(e.message ?: "유효한 인증 토큰이 필요합니다.")
        }

        // 첫 가입 때만 쓰인다(L1-1). 이미 있는 프로필의 locale은 바꾸지 않는다
        profileService?.ensureUserAndProfile(
            user,
            initialLocale = Locales.parseAcceptLanguage(call.request.headers[HttpHeaders.AcceptLanguage])
        )
        call.attributes.put(AuthenticatedUserKey, user)
    }
}

fun ApplicationCall.requireAuthUser(): AuthenticatedUser =
    attributes.getOrNull(AuthenticatedUserKey)
        ?: throw UnauthorizedException("인증된 사용자 컨텍스트가 없습니다.")

