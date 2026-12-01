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
- **리뷰 (Codex, 커밋 `12d793d`) — 미처리, 시니어 판정 필요 (제품 코드 수정 금지 범위):**
  - **P1** `frontend/src/lib/auth.ts:486` — 네이티브 앱에서 비밀번호 재설정 메일 콜백이 HTTPS 웹 URL이라 WebView의 PKCE verifier로 교환 불가(앱 사용자 복구 불가). D4-A(웹 콜백 통일)와 충돌하는 설계 쟁점.
  - **P2** `frontend/src/lib/auth.ts:473` — 로그아웃 중 대기 중이던 이메일 로그인이 SDK `SIGNED_IN` 이벤트로 사용자를 되살릴 수 있음(세대 검사가 이벤트 이후에 실행). 레이스 테스트 mock이 SDK 영속화·알림을 재현하지 못함.
