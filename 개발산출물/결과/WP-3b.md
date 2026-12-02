# WP-3b 결과 — 운영 화면 후속 (신고 처리 · 운영 폴더 곡 순서 ▲▼)

> 입력: [명세/WP_구현명세.md](../명세/WP_구현명세.md) (§1·§4·§5·§6) · [진행_웹완성3단계_WP_CV4.md](../진행_웹완성3단계_WP_CV4.md) · [결과/WP-3a.md](WP-3a.md)
> 기준: `main` `a8c5310` (PR #101 머지) | 작업 브랜치: `step/WP-3b` (시니어 구현 `89b5ac1` → `origin/main` 병합 `bf6d2c4`)
> 담당: 시니어 직접 구현(2026-12-02, Claude) → 주니어 4단계 전체 회귀·4폭+다크 Q1~Q9·PR/CI·문서 정리(2026-12-02, Gemini)

## 1. 구현 요약 (시니어 `89b5ac1`, 주니어 제품·테스트 코드 무수정)

- **프론트 API (`frontend/src/lib/apiClient.ts`):**
  - `admin.listReports`, `admin.resolveReport` 및 타입 `AdminReportDto`, `AdminReportStatus` 추가.
  - `AdminFolderPatch`에 `hidden`, `hiddenReason` 추가.
- **신고 처리 (`frontend/src/components/ops/OpsReports.tsx`, `OpsPanel.tsx`, `Ops.module.css`):**
  - 세그먼트 탭 `#opsReportTab-{open|resolved|dismissed}`(`role="tab"`, 대기 탭 건수 표시), 행 `.opsReportRow`(폴더 제목, 숨김 태그 `.tagBad`, `by 공개 이름 · MM-DD`, 사유 — 상세).
  - 대기 행 버튼 `.opsReportHide`(숨김/해제), `.opsReportResolve`, `.opsReportDismiss`와 공용 사유 입력 `#opsReportReason`.
  - 펼친 뒤(`open`) 최초 조회 및 탭 전환 시 캐시 조회, `seq` ref로 늦은 응답 폐기. 성공 시 현재 탭만 재조회하고 타 탭 캐시는 비움. `409` 응답 시 안내 표시 후 목록 재조회.
- **운영 폴더 곡 순서 (`frontend/src/components/ops/OpsFolders.tsx`):**
  - 곡 행 제목 칸 아래에 `▲`·`▼`(`aria-label` 위로/아래로, 첫 행 ▲·끝 행 ▼ `disabled`) 추가. 로컬 `rows` 순서만 변경하고 기존 `[곡 저장]`(PUT items)으로 반영.
- **E2E 테스트 (`test/e2e/ops.spec.js`):**
  - `WP3-E4`(건수, 숨김 본문 `{hidden, hiddenReason, reason}`, 처리 후 재조회, 409 재조회, 처리됨 탭 버튼/사유 칸 미표시, 요청 순서), `WP3-E6`(처음/끝 disabled, 저장 전 요청 0건, PUT 순서) 추가.

## 2. 검증 결과

### 주니어 4단계 전체 회귀 검증 (2026-12-02 Windows, `step/WP-3b`, `bf6d2c4`)

- 선행 확인: `gh pr view 101` `MERGED`(`a8c5310`, 2026-12-02T01:55:03Z) 확인 → `main` fast-forward → `step/WP-3b`에 `git merge origin/main`(`bf6d2c4`).
- 사전 포트 확인: `Get-NetTCPConnection -LocalPort 3000 -State Listen` → 점유 프로세스 없음(정상).

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npm run build` (`tsc --noEmit && vite build`) | **통과** (266 modules transformed, 오류 0) | 프로덕션 번들 빌드 성공 |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 585 tests, 582 pass, 3 fail** (6.47s) | 기존 Windows 줄바꿈 환경 3건(`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`) 외 실패 0 |
| `npm run test:e2e` (`playwright test`) | **1145 passed, 7 failed** (4.0m) | `WP3-E4`·`WP3-E6` 포함 `ops.spec.js` 전체 통과. 실패 7건 상세 아래 참고 |
| `npx playwright test --last-failed` | **6 passed, 1 failed** (5.4s) | `page.goto` 30초 시간 초과 6건 재실행 모두 통과, `NA-4` 1건만 재현 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/settings.spec.js` | **96 passed, 0 failed** (2.7m) | 4폭+다크 캡처 및 설정·운영 레이아웃 전체 통과 |

- **E2E 실패 7건 분류:**
  1. `page.goto` 30초 시간 초과 6건 (`FT chords-scale guest 1150px`, `FT community-guest guest 390px`, `UXN-Z 1280`, `PF1-02 route/reload`, `FT settings user 768px`, `DS3-N1 user 360px`): `--last-failed` 재실행에서 6건 모두 통과(Windows 8워커 로컬 서버 지연).
  2. **`NA-4 복사 성공: 마크다운 복사 및 성공 문구 표시 후 사라짐`** (`test/e2e/note-actions.spec.js:104`, WP-3b 무관 파일): `expect(copied.startsWith('# 테스트 화성 노트\n')).toBe(true)` → `Received: false` (`--last-failed` 재실행 동일 실패). [WP-3a 결과 §6](WP-3a.md#6-pr-101-시니어-3-p-핀포인트-검증)에서 시니어가 Windows Chromium 클립보드의 CRLF 반환으로 원인 판정한 기존 별건.

<details>
<summary>실행 출력 끝 발췌</summary>

```text
# npm run build
✓ 266 modules transformed.
✓ built in 6.01s

# npm test
ℹ tests 585
ℹ suites 58
ℹ pass 582
ℹ fail 3
ℹ skipped 0
ℹ duration_ms 6468.1528

# npm run test:e2e
  7 failed
    [chromium] › test\e2e\support\layout-check.js:464:7 › FT chords-scale guest 1150px
    [chromium] › test\e2e\support\layout-check.js:464:7 › FT community-guest guest 390px
    [chromium] › test\e2e\layout\practice.spec.js:1168:3 › UXN-Z 1280: both video URL inputs use 16px without crowding the open button
    [chromium] › test\e2e\layout\profile.spec.js:116:3 › PF1: 프로필 진입과 인증 동선 › PF1-02 route/reload: guest/user 각각 /profile.html 직접 진입, 새로고침, 뒤로/앞으로
    [chromium] › test\e2e\layout\settings.spec.js:931:5 › FT settings user 768px 버튼·필 글자 한 줄(고급 설정 펼침 포함)
    [chromium] › test\e2e\layout\shell.spec.js:142:5 › DS3-N1 user 360px 위 메뉴 한 줄
    [chromium] › test\e2e\note-actions.spec.js:92:1 › NA-4 복사 성공: 마크다운 복사 및 성공 문구 표시 후 사라짐
  1145 passed (4.0m)

# npx playwright test --last-failed
  1 failed
    [chromium] › test\e2e\note-actions.spec.js:92:1 › NA-4 복사 성공: 마크다운 복사 및 성공 문구 표시 후 사라짐
  6 passed (5.4s)

# LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/settings.spec.js
  96 passed (2.7m)
```

</details>

## 3. 4폭 + 다크 스크린샷 Q1~Q9 검토

검토 대상 (`test-results/layout-shots/`): `settings-userOwnerData-{390,768,1150,1280}.png`, `settings-userOwnerChannels-1280-dark.png`.

| 질문 | 390 | 768 | 1150 | 1280 | 1280 다크 (`Channels`) | 비고 |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 첫눈에 주 대상·강한 채움 버튼 1개 | ○ | ○ | ○ | ○ | ○ | `신고 처리` 탭·`[곡 저장]` 주 행동 강조 명확 |
| Q2 같은 위계 칸 여백 균형 | ○ | ○ | ○ | ○ | ○ | 신고 카드·곡 행 간격 및 패딩 균일 |
| Q3 기준선 어긋남 | ○ | ○ | ○ | ○ | ○ | `대기 0`·`처리됨`·`기각` 3탭 및 곡 `▲▼` 정렬 일치 |
| Q4 크기·굵기·계기판·명도 위계 | ○ | ○ | ○ | ○ | ○ | 섹션 제목 → 탭/라벨 → 빈 상태/곡 메타 위계 명확 |
| Q5 빈 상태 안내 | ○ | ○ | ○ | ○ | ○ | 신고 빈 상태 `신고가 없어요.` 정상 표시 |
| Q6 390 한 칼럼·768 열 구성 | ○ | ○ | ○ | ○ | ○ | 390에서도 신고 탭 3개 한 줄 유지, 넘침 없음 |
| Q7 무채색 구조·포인트 색 절제 | ○ | ○ | ○ | ○ | ○ | 기존 디자인 토큰(`.tagBad` 등)만 사용 |
| Q8 곡률(`3px`/필)·1px 줄눈·12px 스파인 | ○ | ○ | ○ | ○ | ○ | 탭·`▲▼` 버튼 `--radius-block`(3px)·1px 줄눈 유지 |
| Q9 다크 모드 경계·대비 | — | — | — | — | ○ | 다크 모드 경계선·비활성 `▲▼`·텍스트 대비 충분 |

## 4. 미실행 범위

- **실서버 owner 계정 로컬 확인 (신고 목록·숨김/처리/기각·곡 순서 실제 응답):** 실계정 Google OAuth / Supabase owner 로그인이 필요해 에이전트 단독 실행이 불가하다. 사용자 실계정 수동 확인이 필요하다.
- **Kotlin 백엔드 테스트 (`./gradlew test`):** 이번 Step은 프론트엔드·E2E만 변경하므로 로컬 미실행(CI에서 변경 감지 기준 처리).
- **PR 머지:** 사용자 수동 진행.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#102](https://github.com/choise-hun/doloop/pull/102) (`step/WP-3b` → `main`)
- **CI (`9802df9` 기준, [run 46792329907](https://github.com/choise-hun/doloop/actions/runs/46792329907), 5 pass · 1 skipped):**
  - `Detect code changes`: **pass** (4s)
  - `Test (Node 22)`: **pass** (50s) — Linux CI에서 `npm test` 전체 통과
  - `E2E XSS & CSP (Playwright, spa) (1)`: **pass** (1m 33s)
  - `Kotlin test (JDK 21)`: **skipped** (Kotlin 무변경)
  - `Docker build & smoke test`: **pass** (2m 14s, 1차 실행의 외부 Gradle Plugin Portal `kotlin-gradle-plugins-bom:2.2.21` 일시 오류로 실패 후 재실행 통과)
  - `CI ok`: **pass** (4s)
- **리뷰 (`chatgpt-codex-connector`, `9802df9` PR opened 기준):** ✅ Completed (`has_any_findings: true`, 인라인 코멘트 1건).
  - **P2 (`frontend/src/components/ops/OpsReports.tsx:78`, [#4763769248](https://github.com/choise-hun/doloop/pull/102#discussion_r4763769248)):** "신고 처리(`act`) 응답 대기 중 사용자가 아직 불러오지 않은 다른 상태 탭(`처리됨`/`기각`)으로 전환하면, 새 탭의 `load`가 시작된 뒤 `act`의 후속 `load(tab)`이 기존 `tab`(`open`)을 클로저로 읽어 공용 `seq`를 증가시키므로 대상 탭의 응답이 폐기되고 `lists[destination]`이 `undefined`로 남아 `불러오는 중…`에 갇힌다(`409` 경로도 동일)."
  - **판단 (타당):** `OpsReports.tsx:117-128` 탭 버튼에 `disabled={busy}`가 없고 `seq`가 탭별로 분리되어 있지 않아 재현 가능한 경합이다. 4단계 가드레일(제품 코드 임의 수정 금지)에 따라 주니어가 직접 수정하지 않고 **시니어 3-P 핀포인트 검증**으로 인계한다.

## 6. PR #102 시니어 3-P 핀포인트 수정 (2026-12-02)

- 착수 시 로컬 `step/WP-3b`와 열린 PR #102의 head가 `9b2cfb7`로 일치했고 작업 트리는 깨끗했다. §5의 CI 통과 기준은 이전 코드 커밋 `9802df9`다.
- **P2 반영.** 처리 중 미조회 탭으로 이동하면 선택한 탭의 GET 뒤에 성공·409 공통으로 대기 탭 GET이 시작된다. 후자가 공용 `seq`를 올려 먼저 시작한 GET의 응답을 버린다. `frontend/src/components/ops/OpsReports.tsx:58`의 자동 조회 effect는 이제 `busy`가 해제된 뒤 선택한 미조회 탭을 읽는다. 처리 중에도 탭을 전환할 수 있으며, 성공·409 재조회와 다른 탭 캐시 무효화를 마친 뒤 그 시점에 선택된 탭을 조회한다.
- **회귀.** `test/e2e/ops.spec.js:972`의 200·409 케이스에서 PATCH를 보류한 채 처리됨 탭을 선택한다. 대기 건수와 결과 문구가 갱신된 뒤 처리됨 응답을 내려 신고 행 표시와 로딩 종료를 단언한다. 로컬 SPA를 띄운 Chromium에서 모의 owner와 API로 실행했다.

| 단계 | 명령 | 실제 결과 |
| --- | --- | --- |
| 수정 전 빌드 | `npm.cmd run build` | 통과 |
| Red | `npx.cmd playwright test test/e2e/ops.spec.js -g 'WP3-E4 신고 처리 중' --workers=1` | 2건 모두 처리됨 탭의 신고 행이 나타나지 않아 5초 단언 시간 초과 |
| 수정 후 빌드 | `npm.cmd run build -- --logLevel warn` | 통과 |
| Green | `npx.cmd playwright test test/e2e/ops.spec.js -g 'WP3-E4' --workers=1` | 신규 200·409 및 기존 신고 흐름 3건 통과 |

- 이번 3-P의 검증 범위는 신고 처리 경합과 기존 신고 흐름이다. 전체 PR·기타 운영 흐름·실계정 연동과 수정 후 head의 CI·신규 리뷰는 이번 검증 범위 밖이다. 주니어 4단계 인계는 [진행 기록](../진행_웹완성3단계_WP_CV4.md#wp-3b-pr-102-시니어-3-p-인계-2026-12-02)을 따른다.

## 7. 3-P 수정 후 주니어 4단계 회귀·PR #102 갱신 (2026-12-02)

- **시니어 3-P 수정 검토:** `OpsReports.tsx:58` effect가 `!busy` 조건을 추가해 처리 중 탭 전환 후에도 대기 목록 재조회 완료 뒤 선택한 미조회 탭을 조회함을 확인. `ops.spec.js:972`의 200·409 경합 회귀 2건이 해당 동작을 검증함.
- **수정 후 로컬 회귀 (Windows, `step/WP-3b`, 미커밋 4파일 포함 상태):**
  - `npm run build` (`tsc --noEmit && vite build`): **통과** (`266 modules transformed`, 오류 0)
  - `npm test`: **58 suites, 585 tests, 582 pass, 3 fail** (`6.73s` — 기존 Windows 줄바꿈 3건 `CH-2c-1-1`, `CH-2c-3-2`, `LA-1` 외 실패 0)
  - `npx playwright test test/e2e/ops.spec.js test/e2e/layout/settings.spec.js`: **123 passed, 0 failed** (`1.9m`)
- **PR #102 최신 코드 head CI (`9aa1469`, [run 46796501312](https://github.com/choise-hun/doloop/actions/runs/46796501312), 5 pass · 1 skipped):**
  - `Detect code changes`: **pass** (4s)
  - `Test (Node 22)`: **pass** (46s)
  - `E2E XSS & CSP (Playwright, spa) (1)`: **pass** (1m 43s)
  - `Kotlin test (JDK 21)`: **skipped** (Kotlin 무변경)
  - `Docker build & smoke test`: **pass** (1m 58s)
  - `CI ok`: **pass** (4s)
- **리뷰 확인 (`9aa1469` push 후):** 신규 리뷰 없음(기존 `9802df9` PR opened 기준 `chatgpt-codex-connector` P2 1건 [#4763769248](https://github.com/choise-hun/doloop/pull/102#discussion_r4763769248)만 존재하며 3-P 수정으로 해소).
- **미실행 범위 (3-P 후):** 전체 `npm run test:e2e`(1152건)는 PR #102 이전 커밋(`bf6d2c4`)에서 실행했고 이번 3-P 후에는 수정 영향 범위(`ops.spec.js`·`layout/settings.spec.js` 123건)와 PR CI로 대체. `./gradlew test`·실계정 owner 로컬 확인·PR 머지는 기존 §4와 동일.
