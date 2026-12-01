# 진행 파일 — AU: 일반 Email 기반 로그인·회원가입 (웹·앱 공용)

- **생성일:** 2026-12-01 (시니어 Gemini 임시 운용)
- **근거 문서:** [웹 완성 계획 §1](../계획/웹_완성_계획.md#1단계-au-일반-email-기반-로그인회원가입-웹앱-공용) · [상용 서비스 계획 §1 `11-1`](../계획/상용_서비스_계획.md#1-현재-작업-순서)
- **확정 시안:** [AU_시안.html](명세/AU_시안.html)
- **구현 명세:** [AU-1_구현명세.md](명세/AU-1_구현명세.md)
- **사용자 확정 결정 (2026-12-01):**
  - `D1-A`: 공용 `AuthPanel` (`#navAuth` 모달 `AuthDialog` + `settings.html#account` 인라인 공용)
  - `D2`: 8~72자 + 영문·숫자 조합 필수, 기호 권장 + 허용 기호 표기 + 실시간 안전도 3단계(`위험`/`적절`/`안전`)
  - `D3`: 중복 이메일 양방향 연동 UX (`이미 가입된 이메일입니다` + 이동 버튼 → 이메일 채워진 비밀번호 등록 폼 + `settings.html#account` 내 로그인 방식 관리/Google 연동)
  - `D4-A`: 웹·Capacitor 앱 모두 웹 콜백 URL 통일. 앱 비밀번호 재설정은 기본 브라우저에서 요청을 시작한다(PR #87 P1 사용자 결정). `M0-3`에서 Universal Links 확장.
  - `D5-A`: 2 Step 분할(`AU-1` → `AU-2`), 둘 다 `[시니어 직접 구현 → 주니어 4단계]`, 일본어(`ja`) 모던 가나 중심 표기 적용

---

## 1. 단계 표

| Step | 담당 | 상태 | 브랜치 / PR | 결과 파일 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **AU-0 (시안·명세)** | 시니어 (Gemini 임시 운용) | **완료** (사용자 확정) | 로컬 문서 확정 | [AU-1_구현명세.md](명세/AU-1_구현명세.md) · [AU_시안.html](명세/AU_시안.html) | D1~D5 확정 완료 |
| **AU-1 (인증·연동 코어 + 백엔드 검증)** | 시니어 직접 구현 → 주니어 4단계 | **P1·P2 코어 수정 및 표적 검증 완료 · 주니어 4단계 최신 HEAD 검증 대기** | `feat/AU-1-email-auth-core` / [PR #87](https://github.com/choise-hun/doloop/pull/87) | [결과/AU-1.md](결과/AU-1.md) | P1 브라우저 인계, P2 이메일 SDK 경합 격리. 표적 테스트 58/58 통과. |
| **AU-2 (공용 UI + 다국어 + E2E + 4폭)** | 시니어 직접 구현 → 주니어 4단계 | 대기 (`AU-1` 머지 후) | `feat/AU-2-email-auth-ui` | `개발산출물/결과/AU-2.md` (예정) | `AuthPanel`, `AuthDialog`, `AppShell`, `SettingsPage`, `settingsRegistry.mts`, `i18n.mts`, `AU2-E1~L1` |

---

## 2. 단계별 실행 명령 및 완료 기준

### `AU-1` (시니어 직접 구현)
- **범위:** `frontend/src/vite-env.d.ts`, `frontend/src/lib/authErrors.mts`, `frontend/src/lib/auth.ts`, `src/main/kotlin/ulevelp/auth/SupabaseJwtVerifier.kt`, `test/auth_email.test.js`, `src/test/kotlin/ulevelp/AuthProfileTest.kt`
- **표적 검증 명령:**
  - `npm run build` (`tsc --noEmit && vite build`) — **통과** (`✓ built in 6.63s`)
  - `node --test test/auth_email.test.js test/auth-races.test.js test/native_auth.test.js` — **통과** (`54/54 pass, 0 fail`)
  - `./gradlew test --tests "ulevelp.auth.AuthAndProfileApiTest"` — **통과** (`8/8 pass, BUILD SUCCESSFUL`)
- **시니어 종료 조건:** 표적 테스트 통과 + `feat/AU-1-email-auth-core` 커밋·push(PR 미생성, 주니어 4단계 인계). — **완료**
- **주니어 4단계 종료 조건:** 전체 `npm test` · `./gradlew test` · `npm run test:e2e` 통과, `main` 대상 PR 생성·CI 통과·리뷰 처리, `결과/AU-1.md` 작성 및 머지 안내.

### `AU-2` (시니어 직접 구현)
- **선행 조건:** `AU-1` PR `main` 머지 및 로컬 `main` 동기화.
- **범위:** `AuthPanel.tsx/.module.css`, `AuthDialog.tsx`, `AppShell.tsx`, `SettingsPage.tsx`, `settingsRegistry.mts`, `i18n.mts`(일본어 가나 중심 표기), `test/e2e/support/mock-app.js`, `test/e2e/auth-email.spec.js`, `test/e2e/native-auth.spec.js`
- **PR #87 P1 화면 연결:** 앱의 비밀번호 재설정 동작은 기본 브라우저로 넘기고, 웹의 `passwordResetRequestMode`로 공용 요청 폼을 연다. `email_sent` 응답에 메일 발송 안내를 표시한다. 요청과 메일 링크 열기에 같은 브라우저와 기기를 쓰도록 안내하고, 네이티브 기기에서 브라우저 인계부터 비밀번호 변경까지 확인한다.
- **표적 검증 명령:**
  - `npm run build`
  - `node --test test/design_rules.test.js test/settings_registry.test.js test/auth_email.test.js`
  - `npx playwright test test/e2e/auth-email.spec.js test/e2e/native-auth.spec.js test/e2e/layout/settings.spec.js`
- **주니어 4단계 종료 조건:** 전체 회귀(`npm test`, `./gradlew test`, `full-e2e`), `LAYOUT_SHOTS=1` 4폭+다크 Q1~Q9 검토, PR·CI 통과, `결과/AU-2.md` 작성 및 이 진행 파일을 `완료/`로 이동.

---

## 3. 다음 세션 시작 지시 (권장 Effort: 중간 — 주니어 4단계 재개)

```text
# 주니어 (4단계 마무리) - AU-1 PR #87 최신 HEAD 검증
AGENTS.md, GEMINI.md, .team_docs/협업_시니어주니어.md, 개발산출물/결과/AU-1.md §5~6, 개발산출물/진행_AU_이메일로그인.md를 읽고 AU-1 4단계 마무리를 재개한다.
- 선행 조건: git status와 현재 브랜치를 확인하고 기존 변경을 보존한다. feat/AU-1-email-auth-core를 원격과 fast-forward로 맞춘 뒤 PR #87의 최신 head SHA를 확인한다.
- 이번 세션 범위: P1·P2 시니어 diff와 표적 결과 확인, 기존 PR #87에서 full-e2e 포함 최신 HEAD CI 및 리뷰 확인, 결과·진행·인수인계 기록. 승인 범위의 기록을 커밋·push하면 변경된 최신 HEAD도 다시 확인한다.
- 금지 범위: 새 PR 생성, 제품 코드 임의 수정, AU-2 선구현, 직접 머지.
- 완료 조건: PR #87의 최신 HEAD full-e2e 포함 CI 통과와 추가 리뷰 판정 근거를 기록하고, 사용자에게 머지 및 머지 후 AU-2 구현 세션 시작을 안내한다.
```
