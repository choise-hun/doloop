# WP-2 결과 — 홈 RECENT 최신 녹음 ▶ 재생·진행선

> 입력: [명세/WP_구현명세.md](../명세/WP_구현명세.md) (§1·§3·§5·§6) · [진행_웹완성3단계_WP_CV4.md](../진행_웹완성3단계_WP_CV4.md)
> 기준: `main` `4418acc` (PR #99 머지) | 작업 브랜치: `step/WP-2` (시니어 구현 `404a96c` · 3-P 수정 `6f04995`)
> 담당: 시니어 직접 구현(2026-12-02, Claude) → 주니어 4단계 전체 회귀·4폭+다크 Q1~Q9·PR/CI·문서 정리(2026-12-02, Gemini) → 시니어 3-P P2 수정(2026-12-02)

## 1. 구현 요약 (시니어 `404a96c`, 주니어 제품·테스트 코드 무수정)

- **최신 녹음 조회 및 경합 방어 (`frontend/src/pages/HomePage.tsx`):**
  - 로그인 사용자의 곡 목록(`songs.list`) 성공 뒤 `apiClient.songs.get(first.id)`를 1회 호출해 `recordedAt` 최신 녹음(`latestTake()`, 동률 시 앞쪽)을 선택하고 `recentTake`에 저장한다. `recentSongCache`에는 녹음을 저장하지 않는다.
  - `reqSeqRef`와 `auth.getUser()?.id` 비교로 지연 응답을 폐기하며, uid 변경 시 `recentTake`를 `null`로 초기화한다. 조회 실패는 조용히 `null` 처리한다.
- **오디오 재생·진행선·리소스 정리 (`frontend/src/pages/HomePage.tsx`, `HomePage.module.css`):**
  - 숨은 `<audio preload="none">` 1개를 두고 첫 클릭 시 `drive`는 `drive.fetchMediaObjectUrl`, 그 외는 `apiClient.takes.getUrl`로 URL을 받아 `safeAudioUrl` 검증 후 재생한다.
  - `[activeUid, recentTake.id]` 변경·언마운트 시 `pause()`·`removeAttribute('src')`·`load()` 및 Drive `blob:` URL `revokeObjectURL`을 수행한다.
  - 상태별 UI: 대기(`▶` + `m:ss`), 로딩(`disabled` + `aria-busy="true"`), 재생/일시정지(`❚❚` + `#recentTakeProgress` 2px 진행선 + `현재 / 전체`), 실패(`#recentTakeMsg`, `msg err`, `role="status"`).
  - `.recentBodyTake`는 `recentTake`가 있을 때만 `96px minmax(0,1fr) auto` 3열로 전환하며 원형 40px 버튼(`--paper` 배경, `--ink` 1px 테두리)을 사용한다.
- **다국어 (`frontend/src/lib/i18n/{ko,en,ja}.mts`):**
  - `home.recentTakePlay` / `home.recentTakePause` 키 2종 추가.
- **E2E 테스트 (`test/e2e/home-recent-take.spec.js`, `test/e2e/layout/home.spec.js`):**
  - `WP2-E1~E5` 6건(supabase 재생, `takes: []`·500 무표시, Drive 경로, 지연 응답 경합, 비로그인 미호출) 및 `layout/home.spec.js` `recentTake` 상태 4폭 + `WP2-L1` 4폭 추가.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-02, `404a96c`)

- `npm run build` 성공 (`tsc --noEmit` 포함)
- `npx playwright test test/e2e/home-recent-take.spec.js` → **6 passed**
- `npx playwright test test/e2e/layout/home.spec.js` → **56 passed**
- `npm test` → **585 pass / 0 fail**
- 1280·390·1280 다크 재생 중 RECENT 카드 스크린샷 육안 확인, 포트 3000 비어 있음 확인.

### 주니어 4단계 전체 회귀 검증 (2026-12-02 macOS, `step/WP-2`, `404a96c`)

- 사전 포트 확인: `lsof -nP -iTCP:3000 -sTCP:LISTEN` → 점유 프로세스 없음(정상).

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npm run build` (`tsc --noEmit && vite build`) | **통과** (264 modules transformed, 오류 0) | 프로덕션 번들 빌드 성공 |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 585 tests, 585 pass, 0 fail, 0 skipped** (4.21s) | 단위·보안·i18n·디자인 규칙 전체 통과 |
| `npm run test:e2e` (`playwright test`) | **1144 passed, 0 failed** (2.2m) | `WP2-E1~E5` 6건 및 `layout/home.spec.js` 56건 포함 전체 통과 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/home.spec.js` | **56 passed, 0 failed** (48.5s) | `WP2-L1` 4건 및 4폭+다크 캡처 통과 |

<details>
<summary>실행 출력 끝 발췌</summary>

```text
# npm run build
✓ 264 modules transformed.

# npm test
ℹ tests 585
ℹ suites 58
ℹ pass 585
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4211.975958

# npm run test:e2e
  1144 passed (2.2m)

# LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/home.spec.js
  56 passed (48.5s)
```

</details>

### 시니어 3-P 수정 및 표적 회귀 (2026-12-02, `6f04995`)

- `frontend/src/pages/HomePage.tsx:523` 공통 정리에서 재생 시퀀스 무효화·소스 제거·Drive blob 해제를 수행하고, 첫 재생/재개 실패 및 `<audio onError>`(`:892`)가 이 정리를 사용하도록 수정했다.
- `npm run build` 통과, `npx playwright test test/e2e/home-recent-take.spec.js test/e2e/layout/home.spec.js` → **63 passed**(`WP2-R1`·`WP2-E3` 포함), `npm test` → **585 pass / 0 fail**.

## 3. 4폭 + 다크 스크린샷 Q1~Q9 검토

검토 대상 (`test-results/layout-shots/`): `home-recentTake-{390,768,1150,1280}.png`, `home-curation-1280-dark.png` (다크 모드의 `recentTake` 재생 중 화면은 시니어 구현 단계에서 1280 다크 별도 확인 완료).

| 질문 | 390 | 768 | 1150 | 1280 | 1280 다크 (`curation`) | 비고 |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 첫눈에 주 대상·강한 채움 버튼 1개 | ○ | ○ | ○ | ○ | ○ | 로고·입력창·대시보드 시선 유지, `▶`는 `--paper`+`--ink` 테두리로 `--fill1` 미사용 |
| Q2 같은 위계 칸 여백 균형 | ○ | ○ | ○ | ○ | ○ | `WEEKLY`와 `RECENT` 2열 카드 높이·간격 균형 유지(`WP2-L1` 통과) |
| Q3 기준선 어긋남 | ○ | ○ | ○ | ○ | ○ | `WEEKLY`·`RECENT` 윗선/아랫선 일치, `▶`·`0:45` 우측 열 정렬 단정 |
| Q4 크기·굵기·계기판·명도 위계 | ○ | ○ | ○ | ○ | ○ | 곡 제목 → 구간·속도 → 메모 → mono 12px 시간(`0:45`) 위계 명확 |
| Q5 빈 상태 안내 | ○ | ○ | ○ | ○ | ○ | 비로그인·녹음 없음(`takes: []`/500)에서 버튼 숨김 및 기존 2열 유지 |
| Q6 390 한 칼럼·768 열 구성 | ○ | ○ | ○ | ○ | ○ | 390/768 1열, 1150/1280 2열 정상. 390 두 줄 접힘은 아래 별도 판단 참고 |
| Q7 무채색 구조·포인트 색 절제 | ○ | ○ | ○ | ○ | ○ | 새 색상/토큰 추가 없음 |
| Q8 곡률(`3px`/필)·1px 줄눈·12px 스파인 | ○ | ○ | ○ | ○ | ○ | 원형 40px 버튼(50%), 기존 카드 3px·줄눈·스파인 규격 유지 |
| Q9 다크 모드 경계·대비 | — | — | — | — | ○ | 다크 모드 경계·대비 충분 |

- **390px 재생 중 구간(`#recentSongSegment`) 두 줄 접힘 판단:** `home-recentTake-390.png`에서 390px 폭은 96px 썸네일과 우측 `▶`/`0:45` 열을 함께 배치하므로 대기 상태(`0:45`)에서도 `00:12 ~ 00:48 구간 연습 중 · 0.75x`가 두 줄로 줄바꿈되며, 재생 중(`0:00 / 0:45`)에도 동일하게 두 줄로 유지된다. `WP2-L1`에서 ▶ 있음/없음 카드 높이 차이(±1px)와 `G1`(넘침)·`G3`(잘림) 검사를 모두 통과하므로 **정상적인 반응형 줄바꿈(결함 아님)**으로 판단한다.

## 4. 미실행 범위

- **로컬 앱(`node server.js`) 실계정 supabase·Drive 녹음 각 1회 재생 및 Drive 인증 팝업 확인:** 로컬 서버(`http://localhost:3000`) 기동은 확인했으나, Chrome 원격 디버깅(`DevToolsActivePort`) 미연결 및 실계정 로그인·Google Drive OAuth 인증이 필요해 에이전트 단독 실행이 불가하다. 사용자 실계정 수동 확인이 필요하다(명세 §7 Drive 팝업 차단 여부 포함).
- **Kotlin 백엔드 테스트 (`./gradlew test`):** 이번 Step은 프론트엔드(`HomePage`, i18n, E2E)만 변경하므로 로컬 미실행(CI에서 변경 감지 기준 처리).
- **PR 머지:** 사용자 수동 진행.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#100](https://github.com/choise-hun/doloop/pull/100) (`step/WP-2` → `main`)
- **CI (`6f04995` 기준, 5 pass · 1 skipped):**
  - `CI/Detect code changes`: **pass** (7s)
  - `CI/Test (Node 22)`: **pass** (41s)
  - `CI/E2E XSS & CSP (Playwright)`: **pass** (1m 49s)
  - `CI/Kotlin test (JDK 21)`: **skipped** (Kotlin 무변경)
  - `CI/Docker build & smoke test`: **pass** (2m 16s)
  - `CI/CI ok`: **pass** (4s)
- **리뷰 (`chatgpt-codex-connector`, `5bdb0a7` PR opened 기준):** ✅ Completed (`has_any_findings: true`, 인라인 코멘트 1건).
  - **P2 (`frontend/src/pages/HomePage.tsx:558-561`, [#4758567966](https://github.com/choise-hun/doloop/pull/100#discussion_r4758567966)):** "미디어 재생 실패 후 캐시된 소스(`takeSrcRef.current`)를 초기화하지 않아 재클릭 시 새 URL을 다시 받아오지 못하며, `<audio>` `error` 이벤트 핸들러도 없음."
  - **처리 (해결 완료, `6f04995`):** 타당한 지적으로 판정하여 `HomePage.tsx` 공통 정리 및 `<audio onError>` 처리, `WP2-R1`·`WP2-E3` 회귀 테스트를 반영하고 `6f04995` 기준 CI 통과를 확인했다.
