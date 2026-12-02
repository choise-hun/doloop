# WP-3a 결과 — 운영 화면 후속 (사용자 관리 확장 · 감사 기록)

> 입력: [명세/WP_구현명세.md](../명세/WP_구현명세.md) (§1·§4·§5·§6) · [진행_웹완성3단계_WP_CV4.md](../진행_웹완성3단계_WP_CV4.md)
> 기준: `main` `99a8834` (PR #100 머지) | 작업 브랜치: `step/WP-3a` (시니어 구현 `d70492d`)
> 담당: 시니어 직접 구현(2026-12-02, Claude) → 주니어 4단계 전체 회귀·4폭+다크 Q1~Q9·PR/CI·문서 정리(2026-12-02, Gemini)

## 1. 구현 요약 (시니어 `d70492d`, 주니어 제품·테스트 코드 무수정)

- **프론트 API (`frontend/src/lib/apiClient.ts`):**
  - `admin.setTierOverride`, `admin.adjustCredits`, `admin.resetPublicName`, `admin.listAudit` 및 타입 `AdminTier`, `AdminTierOverrideInput`, `AdminCreditInput`, `AdminAuditDto` 추가.
- **사용자 관리 확장 (`frontend/src/components/ops/OpsPanel.tsx`):**
  - `#opsCreator` 제목을 ‘사용자 관리’로 변경하고, 요약 줄(`tier (billing · override ~KST 날짜)`), 크레딧(`#opsUserCredits`), 티어 override(`#opsTierForm`, `#opsTierSel`, `#opsTierUntil`), 크레딧 조정(`#opsCreditForm`, 0·소수 차단 `#opsCreditHint`), 공개 이름 초기화(`#opsPublicNameReset`, `confirm()` 확인), 공용 사유(`#opsReason`)를 추가.
  - 크리에이터 기본 사유가 남아 있을 때 티어·크레딧 입력 변경 시 사유를 자동으로 비워 오기록 방지.
- **감사 기록 (`frontend/src/components/ops/OpsAudit.tsx`, `Ops.module.css`):**
  - 펼친 동안 조회하고 `seq` ref로 늦은 응답을 폐기. `MM-DD HH:mm`(KST) · `action` · 대상 · 사유 및 `<details>` before/after JSON 표시.
  - `#opsAuditMore`(50행 이상 시 limit 200 재조회), `#opsAuditOnlyUser`(검색된 사용자 `targetUserId` 필터) 추가.
- **E2E 테스트 (`test/e2e/ops.spec.js`):**
  - `WP3-E1`(티어 override 저장·해제 본문, 기본 사유 비움), `WP3-E2`(크레딧 delta 0·소수 차단, 음수 차감), `WP3-E3`(공개 이름 초기화 confirm 취소/확인), `WP3-E5`(감사 기록 50→200, 사용자 필터, 펼침 JSON) 추가.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-02 Windows, `d70492d`)

- `npm run build` 성공
- `ops.spec.js` + `layout/settings.spec.js` → 118 passed
- `npm test` → 582 pass / 3 fail (`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`, Windows 줄바꿈 환경 기존 실패)

### 주니어 4단계 전체 회귀 검증 (2026-12-02 Windows, `step/WP-3a`, `d70492d`)

- 사전 포트 확인: `Get-NetTCPConnection -LocalPort 3000 -State Listen` → 점유 프로세스 없음(정상).

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npm run build` (`tsc --noEmit && vite build`) | **통과** (265 modules transformed, 오류 0) | 프로덕션 번들 빌드 성공 |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 585 tests, 582 pass, 3 fail** (7.05s) | 기존 Windows 환경 3건(`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`) 외 실패 0 |
| `npm run test:e2e` (`playwright test`) | **1146 passed, 3 failed** (3.8m) | `WP3-E1·E2·E3·E5` 포함 `ops.spec.js` 22건 전체 통과. 실패 3건 상세 아래 참고 |
| `npx playwright test --last-failed` | **2 passed, 1 failed** (2.8s) | `page.goto` 시간 초과 2건(`FT community-quick-add`, `W1-1`) 재실행 통과, `NA-4` 1건 단언 실패 재현 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/settings.spec.js` | **96 passed, 0 failed** (2.4m) | 4폭+다크 캡처 및 설정·운영 레이아웃 전체 통과 |

- **E2E 실패 3건 분류:**
  1. `FT community-quick-add communityPro 1280px 다크`: `page.goto('/community.html')` 30초 시간 초과 → `--last-failed` 재실행 943ms 통과(Windows 로컬 서버 지연).
  2. `W1-1 768px 탭 바: 6칸·순서·화면 바닥 고정`: `page.goto('/privacy.html')` 30초 시간 초과 → `--last-failed` 재실행 917ms 통과(Windows 로컬 서버 지연).
  3. **`NA-4 복사 성공: 마크다운 복사 및 성공 문구 표시 후 사라짐`** (`test/e2e/note-actions.spec.js:104`, WP-3a 무관 파일): `expect(copied.startsWith('# 테스트 화성 노트\n')).toBe(true)` → `Received: false` (`--last-failed` 재실행에서도 동일 실패). `page.goto` 시간 초과가 아닌 단언 실패이므로 시니어에게 별도 보고한다.

<details>
<summary>실행 출력 끝 발췌</summary>

```text
# npm run build
✓ 265 modules transformed.
✓ built in 7.26s

# npm test
ℹ tests 585
ℹ suites 58
ℹ pass 582
ℹ fail 3
ℹ skipped 0
ℹ duration_ms 7054.9496

# npm run test:e2e
  3 failed
    [chromium] › test\e2e\support\layout-check.js:473:5 › FT community-quick-add communityPro 1280px 다크
    [chromium] › test\e2e\layout\shell.spec.js:20:3 › W1-1 768px 탭 바: 6칸·순서·화면 바닥 고정
    [chromium] › test\e2e\note-actions.spec.js:92:1 › NA-4 복사 성공: 마크다운 복사 및 성공 문구 표시 후 사라짐
  1146 passed (3.8m)

# npx playwright test --last-failed
  1 failed
    [chromium] › test\e2e\note-actions.spec.js:92:1 › NA-4 복사 성공: 마크다운 복사 및 성공 문구 표시 후 사라짐
  2 passed (2.8s)

# LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/settings.spec.js
  96 passed (2.4m)
```

</details>

## 3. 4폭 + 다크 스크린샷 Q1~Q9 검토

검토 대상 (`test-results/layout-shots/`): `settings-userOwnerData-{390,768,1150,1280}.png`, `settings-userOwnerChannels-1280-dark.png`.

| 질문 | 390 | 768 | 1150 | 1280 | 1280 다크 (`Channels`) | 비고 |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 첫눈에 주 대상·강한 채움 버튼 1개 | ○ | ○ | ○ | ○ | ○ | `사용자 관리`·`감사 기록` 카드 위계 명확 |
| Q2 같은 위계 칸 여백 균형 | ○ | ○ | ○ | ○ | ○ | 운영 섹션 내 카드 간격·패딩 균일 |
| Q3 기준선 어긋남 | ○ | ○ | ○ | ○ | ○ | 이메일 입력칸·`찾기` 버튼 윗선·높이 일치 |
| Q4 크기·굵기·계기판·명도 위계 | ○ | ○ | ○ | ○ | ○ | 섹션 제목 → 라벨 → 입력/빈 상태 안내 위계 명확 |
| Q5 빈 상태 안내 | ○ | ○ | ○ | ○ | ○ | 감사 기록 빈 상태 `기록이 없어요.` 정상 표시 |
| Q6 390 한 칼럼·768 열 구성 | ○ | ○ | ○ | ○ | ○ | 전 폭 1열 패널 내 넘침·잘림 없음 |
| Q7 무채색 구조·포인트 색 절제 | ○ | ○ | ○ | ○ | ○ | 기존 디자인 토큰만 사용 |
| Q8 곡률(`3px`/필)·1px 줄눈·12px 스파인 | ○ | ○ | ○ | ○ | ○ | `--radius-block`(3px)·1px 줄눈 규격 유지 |
| Q9 다크 모드 경계·대비 | — | — | — | — | ○ | 다크 모드 테두리·텍스트 대비 충분 |

## 4. 미실행 범위

- **실서버 owner 계정 로컬 확인 (티어 override·크레딧·공개 이름·감사 기록 실제 응답):** 실계정 Google OAuth / Supabase owner 로그인이 필요해 에이전트 단독 실행이 불가하다. 사용자 실계정 수동 확인이 필요하다.
- **Kotlin 백엔드 테스트 (`./gradlew test`):** 이번 Step은 프론트엔드·E2E만 변경하므로 로컬 미실행(CI에서 변경 감지 기준 처리).
- **PR 머지:** 사용자 수동 진행.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#101](https://github.com/choise-hun/doloop/pull/101) (`step/WP-3a` → `main`)
- **CI (`dc4bb8c` 기준, 5 pass · 1 skipped):**
  - `Detect code changes`: **pass** (5s)
  - `Test (Node 22)`: **pass** (57s) — Linux CI에서 `npm test` 전체 통과
  - `E2E XSS & CSP (Playwright, spa) (1)`: **pass** (1m 31s)
  - `Kotlin test (JDK 21)`: **skipped** (Kotlin 무변경)
  - `Docker build & smoke test`: **pass** (1m 37s)
  - `CI ok`: **pass** (3s)
- **리뷰 (`chatgpt-codex-connector`, `011604d` PR opened 기준):** ✅ Completed (`has_any_findings: true`, 인라인 코멘트 1건).
  - **P2 (`frontend/src/components/ops/OpsPanel.tsx:139-140`, [#4763499123](https://github.com/choise-hun/doloop/pull/101#discussion_r4763499123)):** "`saveTier` 응답이 돌아오기 전에 다른 사용자(B)를 검색해 `pickUser(B)`가 실행되면 `setTarget(updated); syncTier(updated);`가 B의 폼 상태 위에 A의 target을 덮어쓴다."
  - **판단 (타당):** `OpsPanel.tsx:149`(`saveCredits`)는 `prev && prev.id === who.id`로 대상 변경을 방어하지만 `saveTier`(`:139-140`)에는 해당 가드가 없고 `search`(`:165`)도 `saving` 중 차단이 없다. 주니어 4단계에서 임의 제품 코드 수정을 하지 않고 **시니어 3-P**로 인계한다(로컬 `NA-4` 단언 실패 보고 포함).

## 6. PR #101 시니어 3-P 핀포인트 검증

- 착수 기준은 `step/WP-3a` / `3ca64ec`이다. [코드 CI](https://github.com/choise-hun/doloop/actions/runs/46787723495)는 `dc4bb8c`에서 성공했고, [문서 CI](https://github.com/choise-hun/doloop/actions/runs/46788246650)는 `3ca64ec`에서 성공했다. 문서 CI의 코드 검증 작업은 건너뛰었다.
- **P2 반영.** `OpsPanel.tsx`의 `pickUser`에서 선택 ID를 갱신하고, `saveTier` 응답을 받을 때 저장 대상 ID와 일치하는 경우에만 대상과 티어·만료일을 함께 갱신한다. A의 PUT 응답을 보류한 동안 B를 검색한 뒤 응답을 풀어도 B의 요약·티어·만료일·소개가 유지되는지 검증한다. [리뷰 코멘트](https://github.com/choise-hun/doloop/pull/101#discussion_r4763499123)
- **Red.** `npm run build` 후 `npx playwright test test/e2e/ops.spec.js -g 'WP3-E1.*지연' --workers=1`은 1건 실패했다. 응답을 풀기 전 B가 보였고, A의 저장 완료 뒤 B의 이메일 대신 `creator@example.com`이 표시됐다.
- **Green.** 수정 후 `npm run build`가 성공했고 `npx playwright test test/e2e/ops.spec.js -g 'WP3-E1' --workers=1`에서 신규 경합과 기존 저장·해제 테스트가 모두 통과했다(2건). 두 실행 모두 Windows Chromium, `PLAYWRIGHT_BROWSERS_PATH=$env:LOCALAPPDATA/ms-playwright`를 사용했다.
- **NA-4 별건 원인 판정.** `NoteDetailPage.tsx:91-97`에서 생성한 문자열을 전달하는 `writeText` 호출과 실제 `readText()` 결과를 임시 Playwright 사본에서 관찰했다. 전달값은 `"# 테스트 화성 노트\n"`, 읽은 값은 `"# 테스트 화성 노트\r\n"`으로 시작했다. CRLF를 LF로 바꾼 읽기값은 전달값 전체와 일치했고 타임스탬프 링크도 포함됐다. 기존 LF 고정 단언은 1건 실패했다. PR 기준 `99a8834`부터 `3ca64ec`까지 복사 구현·마크다운 생성·NA-4 파일의 diff는 비어 있다. 임시 테스트 사본은 삭제했다.
- **미검증 및 인계.** 읽지 않은 PR 범위, 전체 회귀, 실계정 검증, 수정 후 원격 CI·리뷰는 미검증이다. 주니어 4단계가 지정 회귀와 커밋·push, 기존 PR 갱신, 새 head의 CI·리뷰 확인을 맡는다.

## 7. 3-P 수정 후 주니어 4단계 지정 회귀 및 PR #101 갱신 (2026-12-02)

- **시니어 3-P 수정 확인:**
  - `frontend/src/components/ops/OpsPanel.tsx`: `selectedUserIdRef`로 현재 선택된 사용자 ID를 추적해 `saveTier` 응답 복귀 시 `selectedUserIdRef.current === who.id`인 경우에만 `setTarget`·`syncTier`를 호출하도록 방어.
  - `test/e2e/ops.spec.js`: `WP3-E1 티어 저장 지연 응답이 새로 찾은 사용자의 대상과 티어를 덮지 않는다` 추가.
- **지정 회귀 실행 결과 (Windows, 포트 3000 비점유 확인):**
  - `npm run build` (`tsc --noEmit && vite build`): **통과** (265 modules transformed, 오류 0).
  - `npm test`: **58 suites, 585 tests, 582 pass, 3 fail** (12.14s, 기존 Windows 줄바꿈 환경 3건 `CH-2c-1-1`, `CH-2c-3-2`, `LA-1`).
  - `npx playwright test test/e2e/ops.spec.js test/e2e/layout/settings.spec.js`: **119 passed, 0 failed** (2.2m, 신규 `WP3-E1` 경합 포함 `ops.spec.js` 23건 + `layout/settings.spec.js` 96건 전체 통과).
- **미실행 범위 (3-P 수정 후):**
  - 전체 `npm run test:e2e` 재실행(이전 `d70492d`에서 1146 passed / 3 failed 확인 완료, 이번 3-P는 `OpsPanel.tsx` 국소 수정으로 지정 회귀만 실행), `LAYOUT_SHOTS=1` 재캡처(레이아웃·CSS 무변경), 실서버 owner 계정 수동 확인, `./gradlew test`(Kotlin 무변경).
- **PR #101 갱신 및 최신 CI·리뷰 (`e1e15da`):**
  - `e1e15da` push 후 CI([run 46790383753](https://github.com/choise-hun/doloop/actions/runs/46790383753)) **5 pass · 1 skipped** 통과 (`Detect code changes` 5s, `Test (Node 22)` 41s, `E2E XSS & CSP` 1m 44s, `Docker build & smoke test` 1m 55s, `CI ok` 5s, `Kotlin test (JDK 21)` skipped).
  - 새 리뷰 코멘트 없음 확인(기존 `chatgpt-codex-connector` P2 [#4763499123](https://github.com/choise-hun/doloop/pull/101#discussion_r4763499123)는 `e1e15da`에서 해소).
