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
