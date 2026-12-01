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
| **AU-1 (인증·연동 코어 + 백엔드 검증)** | 시니어 직접 구현 → 주니어 4단계 | **PR #87 main 머지 완료** | `feat/AU-1-email-auth-core` / [PR #87](https://github.com/choise-hun/doloop/pull/87) | [결과/AU-1.md](결과/AU-1.md) | 2026-12-01 15:31 KST 머지. 머지 커밋 `bfd169bd`가 AU-2 시작점 `1012867`의 조상임을 확인. |
| **AU-2 (공용 UI + 다국어 + E2E + 4폭)** | 시니어 직접 구현 → 주니어 4단계 | **PR #91 CI 통과 · 머지 대기** | `feat/AU-2-email-auth-ui` / [PR #91](https://github.com/choise-hun/doloop/pull/91) | [결과/AU-2.md](결과/AU-2.md) | 2026-12-01 주니어 4단계 마무리(`c82fd83` `full-e2e` 16/16 포함 CI 통과, P2 리뷰 반영, 4폭+다크 Q1~Q9 `○`). 실기기·실연동은 출시 전 확인 이월. |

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
- **구현 및 Git 승인 범위.** 2026-12-01 사용자 지시로 AU-2 구현·표적 검증·작업 브랜치 커밋 및 push까지 승인받았다. 시작 시 미커밋 변경이 없었고, `main`에서 `git pull --ff-only origin main`으로 `1012867`까지 동기화한 뒤 작업 브랜치를 생성했다. 시니어는 작업 브랜치 게시에서 종료한다.
- **공용 인증 폼.** `frontend/src/components/account/AuthPanel.tsx`의 로그인·가입·재발송·복구·비밀번호 등록을 `AuthDialog.tsx`와 `SettingsPage.tsx`에서 공유한다. `#btnLogin`, `#authDialogGoogleBtn`, 임베디드용 `#btnLoginBlank`를 연결했다.
- **로그인 방식 관리.** `SettingsPage.tsx`의 `#authMethodsPanel`에 이메일/Google 연결 상태와 연동·비밀번호 변경 동작을 배치했다. `settingsRegistry.mts`에 계정 하위 해시를 등록했다. `i18n.mts`가 로드하는 `i18n/{ko,en,ja}.mts`에 인증 문구를 추가했다.
- **PR #87 P1 화면 연결.** 앱에서 이메일을 URL에 포함하지 않고 재설정 요청을 기본 브라우저로 인계한다. 웹 설정은 `passwordResetRequestMode`에서 요청 폼을 열고, `email_sent` 응답에 발송 안내를 표시한다. 요청과 메일 링크에 같은 기기·브라우저를 쓰도록 안내한다. 브라우저 복귀와 비밀번호 변경은 모의 Supabase 및 Capacitor로 검증했다.
- **표적 검증 결과**
  - `npm run build` 통과. `tsc --noEmit` 및 Vite 빌드 성공(`6.22s`).
  - `node --test test/design_rules.test.js test/settings_registry.test.js test/auth_email.test.js` 19/19 통과. DR-1~DR-9 포함.
  - `npx playwright test test/e2e/auth-email.spec.js test/e2e/native-auth.spec.js test/e2e/layout/settings.spec.js --fully-parallel --workers=4 --timeout=60000` 111/111 통과(`36.7s`). 초기 실행의 390px 설정 페이지 로드 타임아웃은 재실행에서 재현되지 않았다. 네이티브 인계 테스트의 탐색 중 프레임 조회 대기는 테스트 스텁에서 제거했다.
  - 구현 전 모달 테스트의 실패를 확인한 뒤, 로컬 빌드의 390px 가입 화면을 직접 조작하고 Playwright 캡처를 검토했다. 390px 일본어 다크 가입 폼의 입력·버튼·넘침도 표적으로 확인했다.
- **남은 검증.** 전체 단위·Kotlin·E2E, 4폭+다크 Q1~Q9 시각 검수, 실제 네이티브 기기와 Supabase 이메일·Google OAuth는 주니어 4단계 및 실연동 확인으로 넘긴다. 최신 PR CI와 리뷰는 PR 생성 후 확인한다.
- **주니어 4단계 종료 조건:** 전체 회귀(`npm test`, `./gradlew test`, `full-e2e`), `LAYOUT_SHOTS=1` 4폭+다크 Q1~Q9 검토, PR·CI 통과, `결과/AU-2.md` 작성 및 이 진행 파일을 `완료/`로 이동.

---

## 3. 다음 세션 시작 지시 — 주니어 4단계

```text
# 주니어 (Gemini) - AU-2 마무리
AGENTS.md, .team_docs/프롬프트_템플릿_4단계.md §4, 개발산출물/명세/AU-1_구현명세.md, 개발산출물/명세/AU_시안.html, 개발산출물/진행_AU_이메일로그인.md를 읽고 AU-2 마무리를 진행한다.
- 선행 조건: git fetch origin 후 origin/feat/AU-2-email-auth-ui의 HEAD, git status, staged/unstaged diff와 origin/main 대비 diff를 확인하고 사용자 변경을 보존한다.
- 이번 세션 범위: npm test, ./gradlew test, 전체 E2E 및 LAYOUT_SHOTS=1 390·768·1150·1280px+다크 Q1~Q9를 검증한다. 실제 기기·검증 계정이 준비되면 앱→기본 브라우저→같은 브라우저에서 메일 링크 열기→비밀번호 변경도 검증한다. 결과/AU-2.md, 진행 파일과 인수인계 메모를 갱신한다.
- Git 처리: 승인된 변경을 작업 브랜치에 커밋·push하고 main 대상 PR을 생성한다. full-e2e 및 최신 HEAD CI 종료·리뷰 처리를 확인한다.
- 금지 범위: main 직접 push, PR 머지, 배포, 승인 밖 계약 변경.
- 완료 조건: 최신 HEAD의 회귀·CI·리뷰 및 Q1~Q9 근거와 실기기 검증 상태를 기록한다. 단계 종료 조건 충족 시 진행 파일을 완료/로 이동하고 PR 링크와 머지 안내를 남긴다.
```
