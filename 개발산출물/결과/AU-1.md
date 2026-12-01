# AU-1 결과 — 인증·연동 코어 + 백엔드 검증 (주니어 4단계)

- **브랜치:** `feat/AU-1-email-auth-core` (시니어 구현 커밋 `525cebb`, base `main` `58b12bc`)
- **PR:** 생성 후 아래 "PR·CI" 절에 기록
- **제품 코드:** 이번 4단계에서 무수정

## 1. 전체 회귀 (로컬 Windows, 2026-12-01)

| 명령 | 결과 | 비고 |
| --- | --- | --- |
| `npm run build` | **통과** | `✓ built in 5.78s` (청크 500kB 경고는 기존과 동일) |
| `npm test` | **565 pass / 3 fail** | 실패 3건은 `main`(`58b12bc`)에서도 동일하게 재현(아래 §2) |
| `./gradlew test` | **통과** | `BUILD SUCCESSFUL in 2m 10s` |
| `npm run test:e2e` | **로컬 미검증** | Playwright chromium 미설치(§3). 실행 가능한 2건만 통과, 나머지는 브라우저 실행 실패 |

## 2. `npm test` 실패 3건 — AU-1 무관(기준선 동일)

`main` 상태를 별도 worktree(`58b12bc`)에서 같은 명령으로 실행한 결과 동일한 3건이 실패했다(`pass 565 / fail 3`).

- `고정 원본(chords-db) → 변환 결과 = 저장된 JSON` (CH-2c-1-1)
- `검토 목록 CSV = ... chordFormReview.json` (CH-2c-3-2)
- `LA-1 한글 잔존 0 (D6 제외, i18n-keep 줄 제외)`

AU-1 변경 파일(`auth.ts`, `authErrors.mts`, `vite-env.d.ts`, 테스트 등)은 위 대상 파일과 겹치지 않는다. 원인은 이 PC의 `core.autocrlf=true` 등 로컬 환경 차이로 추정(미확정). 최종 판정은 Linux CI 결과를 기준으로 한다.

## 3. E2E 로컬 미실행 사유

`npx playwright test` → `browserType.launch: Executable doesn't exist at D:\ms-playwright\chromium_headless_shell-1161\...`. `npx playwright install chromium`을 시도했으나 다운로드가 진행되지 않아(약 5분, 파일 6개 258KB) 중단했다. AU-1은 UI 변경이 없고 E2E는 AU-2 범위라 PR에 `full-e2e` 라벨을 붙여 CI에서 전체 E2E를 실행한다. 로컬 통과로 주장하지 않는다.

## 4. 명세와 달라진 점

없음(제품 코드 무수정).

## 5. PR·CI

- **PR:** [#87](https://github.com/choise-hun/doloop/pull/87) (`full-e2e` 라벨). 최신 run `46581547305`(2026-12-01 14:35 KST 기준): Kotlin test·Test (Node 22)·Docker build **통과**, `E2E XSS & CSP` 큐 대기(미종료). `CI ok` fail은 라벨 추가로 취소된 이전 run(`46581541689`, concurrency cancel)이며 최신 run이 아니다. Node 22 CI 통과로 로컬 `npm test` 3건 실패는 로컬 환경 문제임이 뒷받침된다.
- **리뷰 (Codex, 커밋 `12d793d`) 당시 지적** (후속 수정은 §6)
  - **P1** `frontend/src/lib/auth.ts:486` — 네이티브 앱에서 비밀번호 재설정 메일 콜백이 HTTPS 웹 URL이라 WebView의 PKCE verifier로 교환 불가(앱 사용자 복구 불가). D4-A(웹 콜백 통일)와 충돌하는 설계 쟁점.
  - **P2** `frontend/src/lib/auth.ts:473` — 로그아웃 중 대기 중이던 이메일 로그인이 SDK `SIGNED_IN` 이벤트로 사용자를 되살릴 수 있음(세대 검사가 이벤트 이후에 실행). 레이스 테스트 mock이 SDK 영속화·알림을 재현하지 못함.

## 6. PR #87 시니어 리뷰 수정 (2026-12-01)

- **[P1](https://github.com/choise-hun/doloop/pull/87#discussion_r4749628083) — 결함 확인, AU-1 코어 수정.** WebView가 만든 PKCE verifier는 외부 브라우저에서 읽을 수 없다. 사용자 결정은 D4-A HTTPS 콜백 유지 및 기본 브라우저에서 요청 시작이다. `frontend/src/lib/auth.ts:502`에서 앱은 이메일을 URL에 넣지 않고 브라우저에 재설정 요청 페이지를 넘긴다. 브라우저 폼 제출이 같은 HTTPS origin을 콜백으로 갖는 요청을 보낸다. 브라우저 폼·안내 연결과 실기기에서 메일 링크를 열어 비밀번호를 바꾸는 검증은 AU-2에 남아 있다. [Supabase PKCE 제약](https://supabase.com/docs/guides/auth/sessions/pkce-flow#limitations)
- **[P2](https://github.com/choise-hun/doloop/pull/87#discussion_r4749628094) — 결함 확인, 수정.** `frontend/src/lib/auth.ts:437`에서 세션을 생성할 수 있는 이메일 로그인·가입 SDK 작업을 추적한다. 같은 모듈에서 로그아웃을 시작하면 두 작업의 SDK 이벤트와 토큰 노출을 막고, 작업이 정착한 뒤 저장 세션을 정리한다. 새 로그인은 정리 후 시작한다(`auth.ts:582`, `auth.ts:687`).
- **실패 재현:** 수정 전 P1 회귀는 앱 SDK가 복구 메일을 요청하는 단언에서 실패했다. P2 웹 회귀 2건은 SDK가 세션을 저장하고 `SIGNED_IN`을 보낸 직후 이전 사용자가 다시 노출되는 단언에서 실패했다. 수정 후 웹 로그인·가입과 네이티브 로그인에서 이전 사용자·토큰·프로필 호출 격리, 세션 저장소 정리, 새 세션 유지를 확인했다(`test/auth_email.test.js:503`, `:531`).
- **표적 검증:** `node --test test/auth_email.test.js test/auth-races.test.js test/native_auth.test.js` 58개 통과, `npm run build` 통과. 전체 회귀·최신 HEAD GitHub CI(`full-e2e` 포함)·추가 리뷰 확인은 주니어 4단계에서 이어간다.

## 7. `2c5d1a7` 최신 HEAD 검증 및 리뷰 최종 확인 (주니어 4단계, 2026-12-01)

- **표적 재검증 (로컬 `2c5d1a7`):** `node --test test/auth_email.test.js test/auth-races.test.js test/native_auth.test.js` **58/58 통과** (`AU1 P1` 1건·`AU1 P2` 3건 포함), `npm run build` **통과**(`✓ built in 6.04s`). 제품 코드 무수정.
- **최신 HEAD CI ([run 46587221807](https://github.com/choise-hun/doloop/actions/runs/46587221807)):** **6/6 전체 통과**
  - `Detect code changes`: pass (5s)
  - `Test (Node 22)`: pass (49s)
  - `Kotlin test (JDK 21)`: pass (2m34s)
  - `Docker build & smoke test`: pass (2m0s)
  - `E2E XSS & CSP (Playwright, spa)` (`full_e2e=true`): **pass (23m26s)**
  - `CI ok`: **pass (3s)**
- **리뷰 최종 확인:** `12d793d`에 달린 Codex 리뷰 1건(코멘트 2건: P1·P2) 외 `2c5d1a7` 이후 추가 리뷰·코멘트 없음. P1(앱 비밀번호 재설정 기본 브라우저 인계)·P2(이메일 로그인/가입 SDK 세션 격리) 모두 `2c5d1a7`에서 해소 및 테스트·CI 통과 확인 완료.
