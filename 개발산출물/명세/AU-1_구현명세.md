# AU-1·AU-2 구현 명세서 — 일반 Email 기반 로그인·회원가입 (웹·앱 공용)

- **작성일:** 2026-12-01 (시니어 Gemini 임시 운용)
- **상위 계획:** [웹 완성 계획 §1](../../계획/웹_완성_계획.md#1단계-au-일반-email-기반-로그인회원가입-웹앱-공용) · [상용 서비스 계획 §1 `11-1`](../../계획/상용_서비스_계획.md#1-현재-작업-순서)
- **HTML 시안:** [AU_시안.html](AU_시안.html) (사용자 확정 반영본)
- **진행 파일:** [진행_AU_이메일로그인.md](../진행_AU_이메일로그인.md)
- **상태:** **사용자 결정(D1~D5) 확정 완료 — AU-1 구현 착수 가능** (소스/테스트 미변경)

---

## 0. 설계 Pre-flight 5대 관문 점검 (직접 열람 증거)

### ① 격리·호환
- **사용자 신원 및 DB 스키마:** `src/main/resources/db/migration/V1__init.sql:13-29` 확인 — `users(id UUID PRIMARY KEY, email TEXT NOT NULL)`은 `email`에 `UNIQUE` 제약이 없고 Supabase Auth의 `sub`(UUID)가 신원이다. `profiles(id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, display_name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user')`.
- **JWT 검증·초기 프로필 생성 일관성:**
  - `src/main/kotlin/ulevelp/auth/SupabaseJwtVerifier.kt:359-369`: `email`과 `user_metadata.full_name` → `user_metadata.name` → `email.substringBefore('@')` 순서로 `displayNameHint`를 추출한다. Email 가입자도 Supabase JWT 구조(`iss`, `aud="authenticated"`, `sub`, `email`, `user_metadata`)가 Google OAuth와 동일하므로 별도 인증 경로가 필요 없다.
  - 단, `ProfileService.kt:171`의 `patchMe`는 `displayName` 100자 상한을 검사하나 `SupabaseJwtVerifier.kt:363`의 `displayNameHint`는 길이 자르기가 없다 → `.take(100)` 보강으로 계약을 일치시킨다.
  - `src/main/kotlin/ulevelp/service/ProfileService.kt:104-144`: `ensureUserAndProfile`은 `deletedUserIds` 체크(`401 UNAUTHORIZED`) → 단일 `SELECT` → 미존재 시 `insertIgnore` 순서로 동작한다. Email 사용자도 `DELETE /api/v1/me` 탈퇴 후 잔여 토큰 재요청이 동일하게 401 차단된다.
- **앱 격리 및 레거시 호환:** 신규 DB 마이그레이션 및 신규 서버 API 엔드포인트 없음. `IntegrationsTable`의 `app_id = 'ulevelp'` 조건(`ProfileService.kt:442`) 및 레거시 `/api/*` 응답 포맷 무변경.
- **SPA 진입 페이지 계약:** `scripts/build-app-web.mjs:9-13`, `src/main/kotlin/ulevelp/Main.kt:132-135`, `server.js:15`, `frontend/src/App.tsx:41-56`, `test/app_web_bundle.test.js:38-48`의 11개 `.html` 페이지 목록을 변경하지 않는다(별도 `login.html` 신설 없음).

### ② 동시성·트랜잭션
- **프론트엔드 인증 세대 격리:** `frontend/src/lib/auth.ts:126-128, 217-228, 451-484` 확인 — `authGeneration`, `profileSeq`, `profilePatchQueue`, `signingOut`으로 계정 전환·지연 응답을 폐기한다. Email 로그인/회원가입/비밀번호 재설정/계정 연동 시에도 `signingOut = false`, `acceptSession`, `fetchMe()` 경계를 동일하게 사용한다.
- **네이티브 OAuth 충돌 방어:** `frontend/src/lib/auth.ts:244-255, 451-452` 및 `frontend/src/lib/nativeAuth.ts:246` 확인 — 네이티브 OAuth 진행 중에는 `nativeAuth.blocksSession()`이 `true`이다. Email 로그인/회원가입/연동은 네이티브 OAuth가 진행 중(`opening`/`waiting`/`exchanging`)일 때 버튼을 비활성화하고 실행을 거부한다.
- **이메일 인증·복구·연동 콜백 처리:** `frontend/src/lib/auth.ts:111-118` — 웹은 `detectSessionInUrl: true`(PKCE), 네이티브는 `detectSessionInUrl: false`다. URL 쿼리 `auth_mode=recovery`(비밀번호 재설정 복귀) 및 `auth_mode=link_password`(Google 본인 확인 후 이메일 비밀번호 등록 복귀)를 `auth.ts`에서 감지해 상태(`recoveryMode`, `linkPasswordMode`)로 노출한다.
- **백엔드 트랜잭션:** `ProfileService.kt`의 `DatabaseFactory.dbQuery` 내부에 외부 I/O 추가 없음.

### ③ 전제 실재성 (`file:line` 증거)
- `frontend/index.html:16`: `@supabase/supabase-js@2.118.0/dist/umd/supabase.js` (SRI 해시 적용) — 공식 v2 UMD 번들이므로 `auth.signUp`, `auth.signInWithPassword`, `auth.resetPasswordForEmail`, `auth.resend`, `auth.updateUser`, `auth.linkIdentity` 모두 지원.
- `frontend/src/vite-env.d.ts:50-79`: `SupabaseUserLike`, `SupabaseSessionLike`, `SupabaseClientLike` 정의 위치.
- `frontend/src/lib/auth.ts:102-521`: `createAuthModule()`, `AuthState`, `signIn`, `signOut`, `useAuth`.
- `frontend/src/components/layout/AppShell.tsx:86-97, 170-183`: `#navAuth` 링크 및 `handleAuthClick`.
- `frontend/src/pages/SettingsPage.tsx:449-477`: `#accGuest`, `#btnLogin`, `#btnLoginBlank`, `#accUser`.
- `frontend/src/lib/settingsRegistry.mts:18-19`: `account` 항목 `aliases`에 `accGuest`, `btnLogin`, `btnLoginBlank`, `accUser` 등록.
- `frontend/src/pages/ProfilePage.tsx:118-129`: 비로그인 시 `#profileLoginLink` → `settings.html#account`.
- `frontend/src/styles/tokens.css:9-206, 255-353`: DS2 토큰, `.pillBtn`, `.ghostBtn`, `.inpField`, `.msg`.
- `test/e2e/support/mock-app.js:85-108`: `supabaseStub(sessionUser)`.
- `test/e2e/native-auth.spec.js:41-79`: 네이티브 `#btnLogin`(설정) 및 `#navAuth`(홈) E2E 테스트.

### ④ 작업 줄 충돌
- 활성 진행 파일: 없음 (이 작업으로 `개발산출물/진행_AU_이메일로그인.md` 신규 생성).
- 열린 GitHub PR: **0건** (PR #86 `docs/web-completion-plan` `main` 머지 확인 `58b12bc`).

### ⑤ 메뉴얼 게이트 (승인 완료 변경 목록)
| 대상 | 변경 내용 | 이유 | 검증 방법 |
| --- | --- | --- | --- |
| `frontend/src/vite-env.d.ts` | `SupabaseClientLike.auth`에 `signUp`, `signInWithPassword`, `resetPasswordForEmail`, `resend`, `updateUser`, `linkIdentity` 타입 및 `SupabaseUserLike.identities` 추가 | Email 인증 및 소셜 연동 SDK 타입 안전성 확보 | `npm run build` (`tsc --noEmit`) |
| `frontend/src/lib/auth.ts` | `AuthState`에 `recoveryMode`, `linkPasswordMode`, `linkedProviders` 추가 및 `signUpWithEmail`, `signInWithEmail`, `requestPasswordReset`, `resendSignupEmail`, `updatePassword`, `linkGoogleIdentity`, `beginGoogleLinkPassword`, `clearAuthMode` export 추가 | 웹·앱 공용 Email 인증 및 Google↔Email 연동 코어 | `test/auth_email.test.js` + `npm test` |
| `frontend/src/lib/authErrors.mts` | 신규 순수 모듈 — 이메일·비밀번호 검증(8~72자 + 영문·숫자 필수), 안전도 3단계(`weak`/`fair`/`strong`), 허용 기호 상수, 오류 매핑, 리다이렉트 URL 계산, `linkedProviders` 판별 | 로직 격리 및 100% 단위 테스트 | `test/auth_email.test.js` |
| `frontend/src/components/auth/AuthPanel.tsx` (+ `.module.css`) | 신규 공용 인증 카드 (로그인·회원가입+안전도·인증대기·중복 연동 안내·이메일 비밀번호 등록·비번재설정·새비번설정 + Google) | D1-A: 모달 및 `settings.html#account` 공용 | `auth-email.spec.js` + `design_rules.test.js` |
| `frontend/src/components/auth/AuthDialog.tsx` | `#navAuth` 클릭용 모달 래퍼 + 포커스 복원/ESC 닫기 | D1-A: 페이지 이탈 없이 로그인 | `auth-email.spec.js` + `layout/shell.spec.js` |
| `frontend/src/components/layout/AppShell.tsx` | `#navAuth` 클릭 시 `AuthDialog` 오픈 + `recoveryMode` / `linkPasswordMode` 자동 표시 | D1-A 진입 및 복구/연동 콜백 처리 | `native-auth.spec.js`, `shell.spec.js`, `auth-email.spec.js` |
| `frontend/src/pages/SettingsPage.tsx` & `settingsRegistry.mts` | `#accGuest`를 `AuthPanel` 인라인으로 교체(`#btnLogin`, `#btnLoginBlank` ID 유지) + `#accUser`에 **[로그인 방식 관리]** 패널(이메일 비밀번호 등록 / Google 연동) 추가 + alias 동기화 | D1-A·D3 확정 반영 및 기존 설정 Registry 계약 유지 | `test/settings_registry.test.js`, `layout/settings.spec.js`, `native-auth.spec.js` |
| `src/main/kotlin/ulevelp/auth/SupabaseJwtVerifier.kt` | `displayNameHint`에 `.take(100)` 상한 방어 추가 | `patchMe` 100자 계약과 초기 프로필 일치 | `./gradlew test` (`AuthProfileTest`) |

---

## 1. 사용자 확정 결정 (D1~D5, 2026-12-01 확정)

| ID | 확정 내용 | 구현 핵심 규칙 |
| --- | --- | --- |
| **D1** | **안 A 확정:** 공용 `AuthPanel` = `#navAuth` 모달(`AuthDialog`) + `settings.html#account` 인라인 공용 | `settings.html#account` 인라인은 `googleButtonId="btnLogin"`으로 기존 ID 유지. 모달은 `authDialogGoogleBtn` 사용. |
| **D2** | **8~72자 + 영문·숫자 조합 필수, 기호 권장(허용 기호 명시) + 실시간 안전도 3단계(`위험`/`적절`/`안전`)** | 허용 기호 안내: `! @ # $ % ^ & * ( ) _ + - = [ ] { } ; : , . ? / ~`. **테두리·배경 박스 없는 흐린 회색 텍스트(`12px`, `--muted`)**로 표기해 입력창과 혼동되지 않게 한다. 3칸 세그먼트 바 + `✓`/`○` 규칙 체크리스트로 색맹·접근성 준수. |
| **D3** | **중복 이메일 계정 연동 UX (양방향 + 설정 내 로그인 방식 관리):**<br>① **Google 가입자 → 동일 이메일로 일반 가입 시도:** `identities.length === 0` 또는 `user_already_exists` 감지 → **"이미 가입된 이메일입니다"** + **[이메일 로그인 등록으로 이동]** 버튼 → 이메일 칸이 채워진 비밀번호 등록 폼(비로그인 진입 시 Google 본인 확인 1회 후 복귀하여 `updateUser({ password })` 저장; 로그인 상태 설정 화면에서는 즉시 저장).<br>② **Email 가입자 → 동일 이메일로 Google 로그인 시도 / 설정에서 연동:** 설정 `#account`의 **[로그인 방식 관리]**에서 `Google 계정 연동` 확인("연동하시겠습니까?") 후 `linkIdentity({ provider: 'google' })` 실행. 또한 비로그인 Google 로그인 시 Supabase Automatic Linking이 자동 연동한 경우에도 설정 화면에 `Google 연동됨` / `이메일·비밀번호 연동됨` 상태를 정확히 표시한다. | `user.identities`의 `provider`(`'email'`, `'google'`)를 읽어 연결 상태를 판별. Google 본인 확인 복귀 URL: `<webOrigin>/settings.html?auth_mode=link_password#account`. |
| **D4** | **안 A 확정:** 웹·Capacitor 앱 모두 **웹 콜백 URL** 통일 | `signup` → `<webOrigin>/settings.html#account`<br>`recovery` → `<webOrigin>/settings.html?auth_mode=recovery#account`<br>`link_password` → `<webOrigin>/settings.html?auth_mode=link_password#account`<br>앱의 복구 요청은 기본 브라우저의 `<webOrigin>/settings.html?auth_mode=reset_request#account`에서 시작한다(PR #87 P1 사용자 결정). 메일 링크도 요청에 사용한 같은 브라우저와 기기에서 연다.<br>(추후 `M0-3`에서 Universal Links 확장) |
| **D5** | **안 A 확정 (2 Step) + 일본어(`ja`) 모던 가나 중심 표기** | `AU-1`(코어+백엔드) → `AU-2`(UI+다국어+E2E), 둘 다 `[시니어 직접 구현 → 주니어 4단계]`. 일본어는 모던 일본 웹 표준(가타카나/히라가나 적극 활용, 불필요한 한자 최소화) 적용. 향후 기존 일본어 전체 개편은 [상용 서비스 계획 §4](../../계획/상용_서비스_계획.md#4-유지보수외부-확인-대기-목록) 이월 후보로 기록. |

---

## 2. 인증 코어 계약 (`authErrors.mts`, `vite-env.d.ts`, `auth.ts`)

### 2.1 `frontend/src/vite-env.d.ts` 확장
```ts
export interface SupabaseAuthErrorLike {
  message?: string;
  status?: number;
  code?: string;
}

export interface SupabaseIdentityLike {
  id?: string;
  provider?: string;
}

export interface SupabaseUserLike {
  id: string;
  email?: string;
  identities?: SupabaseIdentityLike[];
  user_metadata?: {
    full_name?: string;
    name?: string;
  };
}

export interface SupabaseClientLike {
  auth: {
    getSession: () => Promise<{ data?: { session: SupabaseSessionLike | null } }>;
    onAuthStateChange: (
      cb: (event: string, session: SupabaseSessionLike | null) => void
    ) => { data?: { subscription?: { unsubscribe: () => void } } };
    signInWithOAuth: (params: {
      provider: 'google';
      options: { redirectTo: string; skipBrowserRedirect?: boolean };
    }) => Promise<{ data?: { provider: 'google'; url: string | null; flowId: string | null }; error?: SupabaseAuthErrorLike | null }>;
    linkIdentity?: (params: {
      provider: 'google';
      options?: { redirectTo?: string };
    }) => Promise<{ data?: { provider: 'google'; url: string | null }; error?: SupabaseAuthErrorLike | null }>;
    signUp: (params: {
      email: string;
      password: string;
      options?: { emailRedirectTo?: string; data?: { full_name?: string } };
    }) => Promise<{
      data?: { user: SupabaseUserLike | null; session: SupabaseSessionLike | null };
      error?: SupabaseAuthErrorLike | null;
    }>;
    signInWithPassword: (params: {
      email: string;
      password: string;
    }) => Promise<{
      data?: { user: SupabaseUserLike | null; session: SupabaseSessionLike | null };
      error?: SupabaseAuthErrorLike | null;
    }>;
    resetPasswordForEmail: (
      email: string,
      options?: { redirectTo?: string }
    ) => Promise<{ data?: unknown; error?: SupabaseAuthErrorLike | null }>;
    resend: (params: {
      type: 'signup';
      email: string;
      options?: { emailRedirectTo?: string };
    }) => Promise<{ data?: unknown; error?: SupabaseAuthErrorLike | null }>;
    updateUser: (params: {
      password: string;
    }) => Promise<{
      data?: { user: SupabaseUserLike | null };
      error?: SupabaseAuthErrorLike | null;
    }>;
    exchangeCodeForSession: (code: string, options?: { flowId?: string }) => Promise<{
      data?: { session: SupabaseSessionLike | null; user: SupabaseUserLike | null };
      error?: SupabaseAuthErrorLike | null;
    }>;
    signOut: (opts: { scope: 'local' }) => Promise<{ error?: SupabaseAuthErrorLike | null }>;
  };
}
```

### 2.2 `frontend/src/lib/authErrors.mts` (순수 함수 모듈)
- **상수:**
  - `ALLOWED_PASSWORD_SYMBOLS = '! @ # $ % ^ & * ( ) _ + - = [ ] { } ; : , . ? / ~'`
  - `DEFAULT_WEB_ORIGIN = 'https://ulevelp-d5ympfsmfq-du.a.run.app'`
- **함수 시그니처 및 규칙:**

| 함수 시그니처 | 동작 규칙 |
| --- | --- |
| `normalizeEmail(raw: string): string` | `raw.trim().toLowerCase()` |
| `validateEmail(raw: string): AuthValidationError \| null` | 빈 문자열 → `'EMAIL_REQUIRED'`, 공백 포함·`@` 누락·도메인 점 누락 또는 길이 > 254 → `'EMAIL_INVALID'`, 정상 → `null` |
| `evaluatePasswordStrength(raw: string): PasswordStrengthResult` | `{ level: 'empty' \| 'weak' \| 'fair' \| 'strong', hasLength: boolean, hasLetterAndNumber: boolean, hasSymbol: boolean, hasMixedCase: boolean }`.<br>- `hasLength`: `8 <= raw.length <= 72`<br>- `hasLetterAndNumber`: `/[A-Za-z]/.test(raw) && /[0-9]/.test(raw)`<br>- `hasSymbol`: `/[!@#$%^&*()_+\-=\[\]{};:,.?/~]/.test(raw)`<br>- `level`: 빈 문자열 `'empty'`; `!hasLength \|\| !hasLetterAndNumber` → `'weak'`; `(raw.length >= 10 && hasSymbol) \|\| (raw.length >= 12 && hasMixedCase)` → `'strong'`; 그 외 `'fair'` |
| `validatePassword(raw: string, mode: 'signin' \| 'signup'): AuthValidationError \| null` | `signin`: 빈 문자열 → `'PASSWORD_REQUIRED'`.<br>`signup`(및 새 비밀번호/비밀번호 등록): `raw.length < 8` → `'PASSWORD_TOO_SHORT'`, `raw.length > 72` → `'PASSWORD_TOO_LONG'`, 영문+숫자 미충족 → `'PASSWORD_NEED_ALNUM'`, 정상 → `null` |
| `validatePasswordConfirm(pw: string, confirm: string): AuthValidationError \| null` | `pw !== confirm` → `'PASSWORD_MISMATCH'`, 정상 → `null` |
| `getLinkedProviders(user: SupabaseUserLike \| null \| undefined): { email: boolean; google: boolean }` | `user?.identities` 배열의 `provider`를 순회해 `email`/`google` 연결 여부 반환 |
| `resolveEmailRedirectUrl(kind: 'signup' \| 'recovery' \| 'link_password' \| 'link_google', opts: { isNative: boolean; locationOrigin: string; apiBaseUrl?: string }): string` | 웹(`!isNative`): `locationOrigin`, 네이티브(`isNative`): `apiBaseUrl` 또는 `DEFAULT_WEB_ORIGIN`.<br>- `signup` / `link_google` → `${origin}/settings.html#account`<br>- `recovery` → `${origin}/settings.html?auth_mode=recovery#account`<br>- `link_password` → `${origin}/settings.html?auth_mode=link_password#account` |
| `mapSupabaseAuthError(error: SupabaseAuthErrorLike \| null \| undefined): MappedAuthError` | §2.3 표에 따라 `{ code, i18nKey, canResend, suggestLink }` 반환 |

### 2.3 Supabase Auth 오류 매핑 표 (100% 전수)
| Supabase `error.code` / `message` / `status` | 내부 `code` | `i18nKey` | `canResend` | `suggestLink` |
| --- | --- | --- | --- | --- |
| `email_not_confirmed` 또는 `/email not confirmed/i` | `EMAIL_NOT_CONFIRMED` | `auth.errEmailNotConfirmed` | `true` | `false` |
| `user_already_exists` / `email_exists` / `identity_already_exists` | `EMAIL_ALREADY_REGISTERED` | `auth.errAlreadyRegistered` | `false` | `true` |
| `invalid_credentials` 또는 `/invalid login credentials/i` | `INVALID_CREDENTIALS` | `auth.errInvalidCredentials` | `false` | `false` |
| `over_email_send_rate_limit` / `over_request_rate_limit` / `status === 429` 또는 `/rate limit/i` | `RATE_LIMITED` | `auth.errRateLimited` | `false` | `false` |
| `weak_password` 또는 `/password.*(short\|weak\|at least)/i` | `WEAK_PASSWORD` | `auth.errWeakPassword` | `false` | `false` |
| `same_password` 또는 `/different from the old password/i` | `SAME_PASSWORD` | `auth.errSamePassword` | `false` | `false` |
| `email_address_invalid` / `validation_failed` | `INVALID_EMAIL` | `auth.errEmailInvalid` | `false` | `false` |
| `signup_disabled` / `email_provider_disabled` | `EMAIL_AUTH_DISABLED` | `auth.errProviderDisabled` | `false` | `false` |
| `otp_expired` / `flow_state_expired` / `flow_state_not_found` | `LINK_EXPIRED` | `auth.errLinkExpired` | `false` | `false` |
| `manual_linking_disabled` | `LINKING_DISABLED` | `auth.errLinkingDisabled` | `false` | `false` |
| 그 외 모든 네트워크/미상 오류 | `UNKNOWN` | `auth.errGeneric` | `false` | `false` |

### 2.4 `frontend/src/lib/auth.ts` 추가 상태 및 메서드
- `AuthState` 확장:
  ```ts
  export interface AuthState {
    login?: NativeLoginState;
    configured: boolean;
    session: SupabaseSessionLike | null;
    user: SupabaseUserLike | null;
    me: MeProfile | null;
    recoveryMode: boolean;
    linkPasswordMode: boolean;
    linkedProviders: { email: boolean; google: boolean };
  }
  ```
- 추가 export 메서드 8개:
  1. `signUpWithEmail(input: { email: string; password: string; displayName?: string }): Promise<{ status: 'signed_in' | 'verify_sent' | 'already_registered' }>`
     - `nativeAuth?.blocksSession()`이면 `NATIVE_AUTH_BUSY` throw.
     - `client.auth.signUp(...)` 호출.
     - `error`가 `user_already_exists`/`email_exists`이거나, `error == null && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0`이면 `{ status: 'already_registered' }` 반환(D3 확정: 중복 이메일 연동 안내 + 이메일 로그인 등록 이동 버튼 표시).
     - `data.session`이 있으면 `acceptSession`, `notify`, `await fetchMe()`, `{ status: 'signed_in' }`.
     - 그 외 정상 발송이면 `{ status: 'verify_sent' }`.
  2. `signInWithEmail(input: { email: string; password: string }): Promise<void>`
     - `nativeAuth?.blocksSession()`이면 `NATIVE_AUTH_BUSY` throw.
     - `client.auth.signInWithPassword({ email: normalizeEmail(email), password })` → 성공 시 `signingOut = false`, `acceptSession`, `notify`, `await fetchMe()`.
  3. `requestPasswordReset(email: string): Promise<{ status: 'browser_handoff' | 'email_sent' }>`
     - 앱은 Capacitor 외부 탐색으로 HTTPS `auth_mode=reset_request` 페이지를 기본 브라우저에 넘기고 `browser_handoff`를 반환한다. WebView SDK는 호출하지 않으며 URL에 이메일을 넣지 않는다.
     - 웹에서는 `reset_request` 진입을 `AuthState.passwordResetRequestMode`로 노출한다. AU-2의 설정 화면은 이를 보고 공용 재설정 요청 폼을 표시한다. 사용자가 이메일을 입력하고 제출하면 `client.auth.resetPasswordForEmail(normalizeEmail(email), { redirectTo: resolveEmailRedirectUrl('recovery', ...) })`를 호출한다. 성공한 웹 요청(`email_sent`)에만 메일 발송 안내를 표시한다.
     - 웹 폼에서 요청에 사용한 같은 브라우저와 기기로 메일 링크를 열도록 안내한다. AU-2 E2E는 앱의 브라우저 인계, 웹 요청 폼 진입, 메일 발송 안내 및 `recovery` 복귀를 확인한다.
  4. `resendSignupEmail(email: string): Promise<void>`
     - `client.auth.resend({ type: 'signup', email: normalizeEmail(email), options: { emailRedirectTo: resolveEmailRedirectUrl('signup', ...) } })`.
  5. `updatePassword(newPassword: string): Promise<void>`
     - `client.auth.updateUser({ password: newPassword })` → 성공 시 `recoveryMode = false`, `linkPasswordMode = false`, URL에서 `auth_mode` 쿼리 제거(`history.replaceState`), `getAccessToken()`으로 최신 `user.identities` 동기화, `notify()`.
  6. `beginGoogleLinkPassword(): Promise<void>`
     - 비로그인 상태에서 Google 계정에 이메일 비밀번호를 등록하려는 경우 본인 확인용 Google OAuth(`redirectTo: resolveEmailRedirectUrl('link_password', ...)`) 실행. 복귀 시 `auth_mode=link_password` 쿼리를 감지해 `linkPasswordMode = true`로 이메일이 미리 채워진 비밀번호 등록 폼 자동 오픈.
  7. `linkGoogleIdentity(): Promise<void>`
     - 로그인된 Email 사용자가 설정 화면(또는 연동 확인 모달)에서 Google 계정을 연동할 때 `client.auth.linkIdentity({ provider: 'google', options: { redirectTo: resolveEmailRedirectUrl('link_google', ...) } })` 호출.
  8. `clearAuthMode(): void`
     - `recoveryMode = false`, `linkPasswordMode = false`, URL `auth_mode` 쿼리 제거, `notify()`.

---

## 3. UI 구조 · 배치 약속 · 다국어 키 (전수 열거)

### 3.1 컴포넌트 및 DOM ID 계약
- **`AuthPanel.tsx`** (`initialMode?: 'signin' | 'signup' | 'forgot' | 'recovery' | 'link_password'`, `initialEmail?: string`, `variant: 'modal' | 'inline'`, `onClose?: () => void`, `onSuccess?: () => void`, `googleButtonId?: string`):
  - `settings.html#account` 인라인은 `googleButtonId="btnLogin"` 유지.
  - `AuthDialog.tsx` 모달은 `googleButtonId="authDialogGoogleBtn"` 사용.
  - **임베디드(iframe):** `auth.isEmbedded()`이면 기존 `#btnLoginBlank`만 표시.
  - **곡률 통일:** 모든 버튼·입력창·안전도 바·배지 `--radius-block (3px)` 통일(필/사각 혼용 0건).
- **`SettingsPage.tsx` `#accUser` 내 `[로그인 방식 관리]` 패널 (`#authMethodsPanel`):**
  - `Google 로그인`: `linkedProviders.google`이면 `연동됨` 배지, 미연동이면 `[Google 연동]` 버튼(클릭 시 연동 확인 안내 → `auth.linkGoogleIdentity()`).
  - `이메일 · 비밀번호 로그인`: `linkedProviders.email`이면 `연동됨` 배지 + `[비밀번호 변경]` 토글(인라인 새 비밀번호 설정), 미연동이면 `[비밀번호 등록]` 버튼 → 이메일이 채워진(readonly) 비밀번호 등록 폼 표시 → `auth.updatePassword(...)`로 Google 연동 이메일 로그인 완료.

### 3.2 배치 약속 (`data-align-group`)
| 대상 | `data-align-group` | 폭별 규칙 |
| --- | --- | --- |
| `AuthPanel` 탭 2개 (`signin`, `signup`) | `authTabs:top,bottom,height` | 390·768·1150·1280 전 폭 동일 높이 1행 2열 (`1fr 1fr`) |
| `AuthPanel` 입력·주 버튼·Google 버튼 | `authFormCol:left,right` | 390~1280 카드 패딩 안 좌우 끝 정렬 (`width: 100%`, `min-width: 0`) |
| `AuthDialog` 헤더(제목·닫기) | `authDlgHead:top` | 390~1280 상단 정렬, 닫기 버튼 `44×44px` 이상 |
| `SettingsPage` 로그인 방식 행 | `authMethodRow:center-y@481` | 481px 이상 좌우 중앙 정렬, 390px 줄바꿈 허용 |

### 3.3 다국어(`frontend/src/lib/i18n.mts`) 신규 키 전수 표 (모던 일본어 가나 중심 적용)

> **일본어(`ja`) 표기 원칙 (D5 확정):** note.com · Mercari · Notion JP 등 모던 일본 웹 서비스 기준으로 외래어는 가타카나(`ログイン`, `アカウント`, `メール`, `パスワード`, `リンク`), 동사·부사·일상어는 히라가나(`つくる`, `わすれた`, `もういちど`, `ください`, `すでに`, `ためす`, `もどる`, `つづける`, `とじる`)를 최대한 사용하여 한자 부담을 최소화한다.

| 키 | `ko` | `en` | `ja` (가나 중심 모던 표기) |
| --- | --- | --- | --- |
| `auth.kickerAccount` | `RE:DO ACCOUNT` | `RE:DO ACCOUNT` | `RE:DO ACCOUNT` |
| `auth.kickerVerify` | `EMAIL VERIFICATION` | `EMAIL VERIFICATION` | `EMAIL VERIFICATION` |
| `auth.kickerRecovery` | `PASSWORD RECOVERY` | `PASSWORD RECOVERY` | `PASSWORD RECOVERY` |
| `auth.kickerNewPassword` | `SET NEW PASSWORD` | `SET NEW PASSWORD` | `SET NEW PASSWORD` |
| `auth.kickerLink` | `ACCOUNT LINKING` | `ACCOUNT LINKING` | `ACCOUNT LINKING` |
| `auth.tabSignin` | `로그인` | `Sign in` | `ログイン` |
| `auth.tabSignup` | `회원가입` | `Sign up` | `アカウント作成` |
| `auth.tabListAria` | `인증 방식 전환` | `Switch authentication mode` | `ログイン・とうろくのきりかえ` |
| `auth.titleSignin` | `로그인` | `Sign in` | `ログイン` |
| `auth.titleSignup` | `회원가입` | `Create account` | `アカウントをつくる` |
| `auth.titleVerify` | `이메일을 확인해 주세요` | `Check your email` | `メールをかくにんしてください` |
| `auth.titleForgot` | `비밀번호 재설정` | `Reset password` | `パスワードをやりなおす` |
| `auth.titleRecovery` | `새 비밀번호 설정` | `Set new password` | `あたらしいパスワードをきめる` |
| `auth.titleLinkPw` | `이메일 로그인 등록` | `Add email password` | `メールログインをとうろく` |
| `auth.titleLinkGoogle` | `Google 계정 연동` | `Link Google account` | `Googleとれんけいする` |
| `auth.emailLabel` | `이메일` | `Email` | `メールアドレス` |
| `auth.emailLinkLabel` | `연동할 이메일` | `Email to link` | `れんけいするメール` |
| `auth.emailPlaceholder` | `you@example.com` | `you@example.com` | `you@example.com` |
| `auth.passwordLabel` | `비밀번호` | `Password` | `パスワード` |
| `auth.passwordPlaceholder` | `비밀번호 입력` | `Enter password` | `パスワードをいれてください` |
| `auth.passwordNewPlaceholder` | `영문·숫자 포함 8자 이상` | `8+ chars with letters & numbers` | `えいじ・すうじをふくむ8もじいじょう` |
| `auth.passwordConfirmLabel` | `비밀번호 확인` | `Confirm password` | `パスワード（もういちど）` |
| `auth.passwordConfirmPlaceholder` | `비밀번호 다시 입력` | `Re-enter password` | `パスワードをもういちどいれてください` |
| `auth.newPasswordLabel` | `새 비밀번호` | `New password` | `あたらしいパスワード` |
| `auth.newPasswordConfirmLabel` | `새 비밀번호 확인` | `Confirm new password` | `あたらしいパスワード（もういちど）` |
| `auth.displayNameLabel` | `표시 이름` | `Display name` | `なまえ` |
| `auth.displayNameOpt` | `선택 · 미입력 시 이메일 앞부분 사용` | `Optional · defaults to email prefix` | `にんい・いれないときはメールのまえはん` |
| `auth.displayNamePlaceholder` | `예: 홍길동` | `e.g. Alex` | `れい: やまだ` |
| `auth.pwShow` | `표시` | `Show` | `みせる` |
| `auth.pwHide` | `숨김` | `Hide` | `かくす` |
| `auth.strengthTitle` | `비밀번호 안전도` | `Password strength` | `パスワードのあんぜんど` |
| `auth.strengthEmpty` | `입력 대기` | `Waiting` | `にゅうりょくまち` |
| `auth.strengthWeak` | `위험` | `Weak` | `きけん` |
| `auth.strengthFair` | `적절` | `Fair` | `ふつう` |
| `auth.strengthStrong` | `안전` | `Strong` | `あんぜん` |
| `auth.ruleLen` | `8자 이상 (필수)` | `8+ characters (required)` | `8もじいじょう（ひっす）` |
| `auth.ruleAlnum` | `영문·숫자 조합 (필수)` | `Letters & numbers (required)` | `えいじ・すうじをまぜる（ひっす）` |
| `auth.ruleSym` | `기호 포함 (권장)` | `Include symbol (recommended)` | `きごうをいれる（おすすめ）` |
| `auth.allowedSymbols` | `사용 가능한 기호: {symbols}` | `Allowed symbols: {symbols}` | `つかえるきごう: {symbols}` |
| `auth.submitSignin` | `로그인` | `Sign in` | `ログイン` |
| `auth.submitSignup` | `가입하기` | `Sign up` | `アカウントをつくる` |
| `auth.submitForgot` | `재설정 메일 보내기` | `Send reset link` | `メールをおくる` |
| `auth.submitRecovery` | `비밀번호 변경` | `Update password` | `パスワードをかえる` |
| `auth.submitLinkPw` | `비밀번호 설정하고 연동 완료` | `Save password & link` | `パスワードをきめてれんけい` |
| `auth.submitLinkGoogle` | `Google 연동하기` | `Link Google` | `Googleとれんけいする` |
| `auth.cancelBtn` | `취소` | `Cancel` | `キャンセル` |
| `auth.forgotLink` | `비밀번호를 잊으셨나요?` | `Forgot password?` | `パスワードをわすれたときは` |
| `auth.backToSignin` | `← 로그인으로 돌아가기` | `← Back to sign in` | `← ログインにもどる` |
| `auth.orDivider` | `또는` | `OR` | `または` |
| `auth.continueGoogle` | `Google로 계속하기` | `Continue with Google` | `Googleでつづける` |
| `auth.resendBtn` | `인증 메일 다시 보내기` | `Resend verification email` | `メールをもういちどおくる` |
| `auth.resendCooldown` | `인증 메일 다시 보내기 ({sec}초 후 가능)` | `Resend available in {sec}s` | `もういちどおくる（あと{sec}びょう）` |
| `auth.resendDone` | `인증 메일을 다시 보냈습니다. 받은편지함을 확인해 주세요.` | `Verification email resent. Please check your inbox.` | `メールをもういちどおくりました。じゅしんボックスをみてください。` |
| `auth.verifySent` | `{email} 주소로 확인 메일을 보냈습니다. 받은편지함의 링크를 열면 가입이 완료됩니다.` | `We sent a confirmation link to {email}. Open the link in your inbox to finish signing up.` | `{email} にメールをおくりました。メールのリンクをひらくととうろくがおわります。` |
| `auth.verifySpamHint` | `메일이 보이지 않으면 스팸함을 확인해 주세요.` | `If you do not see it, check your spam folder.` | `メールがとどかないときは、めいわくメールもみてください。` |
| `auth.dupTitle` | `이미 가입된 이메일입니다.` | `This email is already registered.` | `すでにとうろくされているメールです。` |
| `auth.dupDesc` | `{email} 주소로 이미 계정이 있습니다. Google로 가입하셨다면 비밀번호를 등록해 이메일 로그인을 함께 사용할 수 있습니다.` | `An account already exists for {email}. If you signed up with Google, you can add a password to use email sign-in too.` | `{email} はすでにアカウントがあります。Googleでつくったばあいは、パスワードをとうろくするとメールでもログインできます。` |
| `auth.dupGoLinkPw` | `이메일 로그인 등록으로 이동 →` | `Go to add email login →` | `メールログインのとうろくへ →` |
| `auth.dupGoSignin` | `로그인 화면으로 이동` | `Go to sign in` | `ログインがめんへ` |
| `auth.linkPwDesc` | `아래 이메일에 비밀번호를 설정하면 기존 Google 계정과 연동되어 이메일·Google 모두로 로그인할 수 있습니다.` | `Set a password for this email to link with your Google account and sign in either way.` | `このメールにパスワードをきめると、Googleアカウントとれんけいして、どちらでもログインできます。` |
| `auth.linkPwVerifyFirst` | `본인 확인을 위해 Google 로그인 후 비밀번호를 등록합니다.` | `Verify with Google first to save your password.` | `ごほんにんかくにんのため、Googleでログインしてからパスワードをとうろくします。` |
| `auth.linkPwVerifyGoogleBtn` | `Google로 본인 확인 후 비밀번호 설정` | `Verify with Google & set password` | `Googleでかくにんしてパスワードをきめる` |
| `auth.linkPwDone` | `이메일 로그인이 등록되어 Google 계정과 연동되었습니다.` | `Email sign-in added and linked with your Google account.` | `メールログインをとうろくし、Googleアカウントとれんけいしました。` |
| `auth.linkGoogleConfirm` | `{email} 이메일 계정에 Google 로그인을 연동하시겠습니까? 기존 기록을 유지한 채 Google로도 로그인할 수 있습니다.` | `Link Google sign-in to {email}? Your existing data stays intact and you can sign in with Google too.` | `{email} のアカウントにGoogleログインをれんけいしますか？きろくはそのままで、Googleでもログインできるようになります。` |
| `auth.methodsTitle` | `로그인 방식 관리` | `Sign-in methods` | `ログインほうほう` |
| `auth.methodGoogle` | `Google 로그인` | `Google sign-in` | `Googleログイン` |
| `auth.methodEmail` | `이메일 · 비밀번호 로그인` | `Email & password` | `メール・パスワード` |
| `auth.methodLinked` | `연동됨` | `Linked` | `れんけいずみ` |
| `auth.methodAddPw` | `비밀번호 등록` | `Add password` | `パスワードをとうろく` |
| `auth.methodChangePw` | `비밀번호 변경` | `Change password` | `パスワードをかえる` |
| `auth.methodLinkGoogle` | `Google 연동` | `Link Google` | `Googleとれんけい` |
| `auth.forgotDesc` | `가입하신 이메일 주소를 입력하면 새 비밀번호를 설정할 수 있는 링크를 보내드립니다.` | `Enter your email and we will send you a link to set a new password.` | `とうろくしたメールをいれると、あたらしいパスワードをきめるリンクをおくります。` |
| `auth.forgotSent` | `입력하신 이메일로 재설정 링크를 보냈습니다. 몇 분 안에 메일이 도착합니다.` | `We sent a password reset link to your email. It should arrive within a few minutes.` | `メールにリンクをおくりました。すうふんほどでとどきます。` |
| `auth.recoveryDesc` | `복구 링크 확인이 완료되었습니다. 새 비밀번호를 입력해 주세요.` | `Recovery link verified. Enter your new password below.` | `リンクのかくにんがおわりました。あたらしいパスワードをいれてください。` |
| `auth.recoveryDone` | `비밀번호가 변경되었습니다.` | `Your password has been updated.` | `パスワードをかえました。` |
| `auth.closeDialog` | `로그인 창 닫기` | `Close sign-in dialog` | `ログインがめんをとじる` |
| `auth.errEmailRequired` | `이메일을 입력해 주세요.` | `Please enter your email.` | `メールアドレスをいれてください。` |
| `auth.errEmailInvalid` | `올바른 이메일 형식이 아닙니다.` | `Please enter a valid email address.` | `メールアドレスのかたちがただしくありません。` |
| `auth.errPasswordRequired` | `비밀번호를 입력해 주세요.` | `Please enter your password.` | `パスワードをいれてください。` |
| `auth.errPasswordTooShort` | `비밀번호는 8자 이상이어야 합니다.` | `Password must be at least 8 characters.` | `パスワードは8もじいじょうにしてください。` |
| `auth.errPasswordTooLong` | `비밀번호는 72자 이하로 입력해 주세요.` | `Password must be 72 characters or fewer.` | `パスワードは72もじいないにしてください。` |
| `auth.errPasswordNeedAlnum` | `비밀번호에는 영문과 숫자를 모두 포함해야 합니다.` | `Password must include both letters and numbers.` | `パスワードにはえいじとすうじを両方いれてください。` |
| `auth.errPasswordMismatch` | `비밀번호 확인이 일치하지 않습니다.` | `Passwords do not match.` | `パスワードがいっちしません。` |
| `auth.errEmailNotConfirmed` | `이메일 인증이 완료되지 않았습니다. 받은편지함의 확인 링크를 눌러 주세요.` | `Your email is not verified yet. Please open the confirmation link in your inbox.` | `メールのかくにんがまだおわっていません。メールのリンクをひらいてください。` |
| `auth.errAlreadyRegistered` | `이미 가입된 이메일입니다.` | `This email is already registered.` | `すでにとうろくされているメールです。` |
| `auth.errInvalidCredentials` | `이메일 또는 비밀번호가 올바르지 않습니다. Google로 가입한 계정이라면 Google로 계속하기를 이용해 주세요.` | `Incorrect email or password. If you signed up with Google, use Continue with Google.` | `メールかパスワードがちがいます。GoogleでつくったばあいはGoogleでつづけてください。` |
| `auth.errRateLimited` | `요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.` | `Too many requests. Please wait a moment and try again.` | `すこしじかんをあけて、もういちどおためしください。` |
| `auth.errWeakPassword` | `영문·숫자를 포함한 8자 이상의 안전한 비밀번호를 사용해 주세요.` | `Please choose a stronger password (8+ chars with letters and numbers).` | `えいじ・すうじをふくむ8もじいじょうのパスワードにしてください。` |
| `auth.errSamePassword` | `기존과 다른 새 비밀번호를 입력해 주세요.` | `Please enter a different password from your current one.` | `いままでとちがうパスワードにしてください。` |
| `auth.errProviderDisabled` | `현재 이메일 로그인이 비활성화되어 있습니다.` | `Email sign-in is currently disabled.` | `いまはメールログインをつかえません。` |
| `auth.errLinkingDisabled` | `계정 연동 기능이 아직 활성화되지 않았습니다.` | `Account linking is not enabled yet.` | `アカウントのれんけいきのうがまだつかえません。` |
| `auth.errLinkExpired` | `인증 또는 재설정 링크가 만료되었습니다. 메일을 다시 요청해 주세요.` | `This link has expired. Please request a new email.` | `リンクのきげんがきれています。メールをもういちどおくってください。` |
| `auth.errGeneric` | `요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.` | `Something went wrong. Please try again shortly.` | `うまくいきませんでした。すこしまってからもういちどおためしください。` |
| `auth.errNativeBusy` | `진행 중인 Google 로그인을 먼저 완료하거나 취소해 주세요.` | `Please finish or cancel the in-progress Google sign-in first.` | `すすんでいるGoogleログインをおわらせるか、キャンセルしてください。` |

---

## 4. Step 분할 및 담당 배정 (D5 확정: 2 Step)

| Step | 담당 | 범위 | 주요 파일 | 완료 기준 |
| --- | --- | --- | --- | --- |
| **`AU-1`** | **시니어 직접 구현** → **주니어 4단계** | Email 인증·연동 코어(`vite-env.d.ts`, `authErrors.mts`, `auth.ts`) + 백엔드 `displayNameHint.take(100)` 및 Email JWT/탈퇴/A↔B Kotlin 테스트 + 단위 테스트 | `vite-env.d.ts`, `authErrors.mts`, `auth.ts`, `SupabaseJwtVerifier.kt`, `test/auth_email.test.js`, `src/test/kotlin/.../AuthProfileTest.kt` | 표적 단위·Kotlin 테스트 통과 → 주니어 4단계 전체 회귀·PR·CI 통과 후 `main` 머지 |
| **`AU-2`** | **시니어 직접 구현** → **주니어 4단계** | 공용 `AuthPanel`(안전도 미터·중복 연동·비번 등록 포함)·`AuthDialog` + `AppShell`·`SettingsPage`(#authMethodsPanel 포함)·`settingsRegistry.mts` + `ko/en/ja`(가나 중심) i18n + `mock-app.js` 스텁 + E2E & 4폭+다크 Q1~Q9 | `AuthPanel.tsx/.module.css`, `AuthDialog.tsx`, `AppShell.tsx`, `SettingsPage.tsx`, `settingsRegistry.mts`, `i18n.mts`, `mock-app.js`, `auth-email.spec.js`, `native-auth.spec.js` | `npm test`(DR-1~DR-9), `full-e2e` CI 통과, 4폭+다크 Q1~Q9 전부 `○` |

---

## 5. 테스트 표 (잡아야 할 버그 1:1 연결)

| ID | 대상 | 잡아야 할 버그 | 검증 단언 |
| --- | --- | --- | --- |
| `AU1-U1` | `authErrors.mts` | 영문만/숫자만 8자 비밀번호 통과, 7자 이하·73자 이상 통과, 안전도 3단계(`weak`/`fair`/`strong`) 오판정 | `validateEmail`, `validatePassword`, `evaluatePasswordStrength`, `validatePasswordConfirm` 전 경계값 단언 |
| `AU1-U2` | `authErrors.mts` | `user_already_exists` 연동 플래그(`suggestLink`) 누락, `email_not_confirmed` 재발송 플래그(`canResend`) 누락, 429 오분류 | `mapSupabaseAuthError` 11개 분기 및 `getLinkedProviders` 단언 |
| `AU1-U3` | `authErrors.mts` | 네이티브 앱에서 `capacitor://localhost`가 콜백 URL로 나감 | `resolveEmailRedirectUrl('signup'/'recovery'/'link_password'/'link_google')` 웹/네이티브 모두 `https://` 반환 단언 |
| `AU1-U4` | `auth.ts` | `signUpWithEmail` 시 `identities: []` 중복 가입을 `already_registered`로 분기하지 못함, `linkGoogleIdentity`/`updatePassword`/`PASSWORD_RECOVERY`/`linkPasswordMode` 상태 미전환 | 모의 `supabase` 클라이언트로 8개 메서드 및 `authGeneration` 경합 단언 |
| `AU1-K1` | `SupabaseJwtVerifier` + `ProfileService` | `user_metadata` 없는 Email JWT의 `displayNameHint` 100자 초과, `DELETE /me` 탈퇴 후 잔여 Email 토큰 재요청으로 빈 프로필 부활, Email 사용자 A↔B 교차 접근 | Kotlin 테스트: ① `user_metadata` 없는 Email JWT → `email` 앞부분(100자 절삭) 프로필 생성 ② `DELETE /me` 후 동일 토큰 `GET /me` 401 ③ 사용자 A 곡을 Email 사용자 B 토큰으로 조회 404 |
| `AU2-E1` | `auth-email.spec.js` | 실시간 안전도 바(`위험`/`적절`/`안전`) 및 허용 기호 안내 미표시, 영문·숫자 미충족 제출 허용, 미인증 재발송 60초 쿨다운 누락 | Playwright 웹(데스크톱/모바일): 회원가입 안전도 전환, 로그인·미인증 재발송, 비밀번호 재설정 흐름 단언 |
| `AU2-E2` | `auth-email.spec.js` | Google 중복 이메일 가입 시 "이미 가입된 이메일입니다" + 이동 버튼 미노출, 이동 후 이메일 칸 비어있거나 비밀번호 등록 실패, 설정 `#authMethodsPanel` Google 연동 확인·실행 누락 | 중복 가입 → 이동 버튼 → 이메일 채워진 비밀번호 등록 폼 → 저장 완료 + 설정 `#authMethodsPanel` 연동 상태 전환 단언 |
| `AU2-E3` | `auth-email.spec.js` + `native-auth.spec.js` | 네이티브 OAuth 진행 중 Email 폼 중복 제출 허용, 또는 `#btnLogin` ID 유실 회귀 | `native-auth.spec.js` 통과 + OAuth `waiting` 중 이메일 폼 비활성 단언 |
| `AU2-L1` | `layout/settings.spec.js` + `design_rules.test.js` | 필/사각 혼용, 16px 미만 입력창, 44px 미만 터치 영역, 390px 가로 넘침, `ko/en/ja` 줄바꿈 깨짐 | `DR-1~DR-9` 통과 + 4폭(390/768/1150/1280) + 다크 `checkLayout` 0건 + Q1~Q9 전부 `○` |

---

## 6. 운영 설정 체크리스트 (사람 확인 — 배포/실연동 시)

1. **Supabase Auth → Providers → Email:** `Enable Email provider` = ON, `Confirm email` = ON.
2. **Supabase Auth → Settings:** `Manual Linking` = ON 확인 (`linkIdentity` 사용 시 필수).
3. **Supabase Auth → URL Configuration (Redirect URLs):** `https://ulevelp-d5ympfsmfq-du.a.run.app/settings.html` (로컬 검증 시 `http://localhost:3000/settings.html`) 등록 확인.
4. **SMTP 한도:** 기본 SMTP는 시간당 발송 제한이 낮으므로 상용 오픈 전 커스텀 SMTP 연동 권장.
5. **후속 이월 메모:** 기존 일본어(`ja`) 전체 문구의 가나 중심 모던 개편은 별도 후속 작업으로 진행한다.
