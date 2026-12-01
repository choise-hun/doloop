# WP-1 결과 — 플레이어 ‘크게 보기’ 전환 (961px+)

> 입력: [명세/WP_구현명세.md](../명세/WP_구현명세.md) (§1·§2·§5·§6) · [진행_웹완성3단계_WP_CV4.md](../진행_웹완성3단계_WP_CV4.md)
> 기준: `main` `c0c8214` (PR #98 머지) | 작업 브랜치: `step/WP-1` (시니어 구현 `6c1d736`)
> 담당: 시니어 직접 구현(2026-12-02, Claude) → 주니어 4단계 전체 회귀·4폭+다크 Q1~Q9·로컬 조작·PR/CI·문서 정리(2026-12-02, Gemini)

## 1. 구현 요약 (시니어 `6c1d736`, 주니어 제품·테스트 코드 무수정)

- **플레이어 ‘크게 보기’ 상태 및 버튼 (`frontend/src/pages/PracticePage.tsx`):**
  - `ulp:playerWide` 지연 초기화 읽기·쓰기(`try/catch`, 실패 시 끔) 추가.
  - `.ppHeadActions` 첫 자식으로 `#playerWideBtn`(`aria-pressed={wide}`, `⤢ 크게 보기` ↔ `⤡ 기본 보기`) 배치 (`D1` 순서 `[크게 보기][분류][곡 목록]`).
  - `.ppMain`에 `data-wide={wide}` 추가, 켬 상태에서 `#ppCtl`·`#ppFolderPanel`의 `data-align-group`을 `practice-wide:top@961`로 전환(`#videoBox`는 `practice-top`에서 제외해 1구성원 A1 경고 방지).
  - 헤더 버튼 3개(`#playerWideBtn`, `#songCatBtn`, `#libBtn`)에 `ppHeadBtns:top,bottom@961` 적용.
- **반응형 그리드 및 스타일 (`frontend/src/pages/PracticePage.module.css`):**
  - `@media (max-width: 960px)`에서 `.ppWideBtn { display: none; }` (DOM 유지).
  - `@media (min-width: 961px)`에서 `[data-wide='true']`는 1열 grid, `.ppSide`는 `minmax(0, 1fr) minmax(0, 1fr)` 2열(`align-items: start`).
  - `contain: size` 높이 맞춤은 끔 상태 전용, 켬 상태에서는 곡 목록 상한 320px 복귀 및 TAB 곡 `grid-row` 규칙 덮어쓰기 적용.
- **다국어 (`frontend/src/lib/i18n/{ko,en,ja}.mts`):**
  - `practice.wideOn` / `practice.wideOff` 키 2종 추가.
- **레이아웃 E2E (`test/e2e/layout/practice.spec.js`):**
  - `WP1-L1` ~ `WP1-L3` 추가(1280 켬 2열·16:9·G0~G8, 새로고침 유지·끔 복귀, 960 버튼 숨김·960↔961 `#player` 노드 유지).

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-02, `6c1d736`)

- `npm run build` 성공
- `npx playwright test test/e2e/layout/practice.spec.js -g "WP1"` → **3 passed**
- `practice.spec.js` 전체 → **89 passed**
- `npm test` → **585 pass / 0 fail**
- 1280 켬 상태 스크린샷 육안 확인, 포트 3000 비어 있음 확인.

### 주니어 4단계 전체 회귀 검증 (2026-12-02 macOS, `step/WP-1`, `6c1d736`)

- 사전 포트 확인: `lsof -nP -iTCP:3000 -sTCP:LISTEN` → 점유 프로세스 없음(정상).

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npm run build` (`tsc --noEmit && vite build`) | **통과** (264 modules transformed, 오류 0) | 프로덕션 번들 빌드 성공 |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 585 tests, 585 pass, 0 fail, 0 skipped** (4.21s) | 단위·보안·i18n·디자인 규칙 전체 통과 |
| `npm run test:e2e` (`playwright test`) | **1129 passed, 1 failed** (2.2m) → 실패 1건 단독 재실행 **1 passed** (1.2s) | 실패 1건은 WP-1 무관 기존 노트 에디터 `test/e2e/note-editor.spec.js:156:3 (E3-①)` 워커 부하/타이밍 이슈. `WP1-L1~L3` 및 `layout/practice.spec.js` 전부 통과 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js` | **89 passed, 0 failed** (1.2m) | `WP1-L1~L3` 3건 및 4폭+다크 캡처 통과 |
| `node server.js` 로컬 앱 실제 조작 확인 | **통과** | `#playerWideBtn` 클릭(`false`→`true`, `ulp:playerWide='1'`), 새로고침 유지(`true`), 960 숨김·961 표시, TAB 곡(`data-tab="true"`) 크게 보기 켬 확인 |

<details>
<summary>실행 출력 끝 발췌</summary>

```text
# npm test
ℹ tests 585
ℹ suites 58
ℹ pass 585
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4214.304667

# LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js
  ✓  87 … 폭 = 본문 폭, 구간 설정·곡 목록은 영상 아래 좌우 2열 윗선 일치, G0~G8 (739ms)
  ✓  88 …보기 유지(ulp:playerWide), 다시 누르면 기존 2열·practice-side 정렬 복귀 (1.2s)
  ✓  89 …960에서 버튼 숨김·켜진 상태여도 1열, 960↔961 전환 시 플레이어 노드 유지 (740ms)
  89 passed (1.2m)

# npx playwright test test/e2e/note-editor.spec.js -g "E3-①"
  ✓  1 … 이어 친 글은 200(rev 3) 뒤에도 초안에 남고 다음 저장은 rev 3으로 보낸다 (736ms)
  1 passed (1.2s)
```

</details>

## 3. 4폭 + 다크 스크린샷 Q1~Q9 검토

검토 대상:
- 기본 상태(`test-results/layout-shots/`): `practice-userData-{390,768,1150,1280}.png`, `practice-userData-1280-dark.png`
- 크게 보기 켬 · TAB 곡 켬 상태(로컬 `node server.js` 캡처, 커밋 제외): `1280`, `1280-dark`, `1920`, `TAB 1280`

| 질문 | 390 | 768 | 1150 | 1280 (기본/켬/TAB) | 1920 (켬) | 1280 다크 (기본/켬) | 비고 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Q1 첫눈에 주 대상·강한 채움 버튼 1개 | ○ | ○ | ○ | ○ | ○ | ○ | 영상/악보 스테이지가 최우선 시선이고 활성 채움 버튼이 단정함 |
| Q2 같은 위계 칸 여백 균형 | ○ | ○ | ○ | ○ | ○ | ○ | 켬 상태에서 `#ppCtl`·`#ppFolderPanel` 2열 간격(16px) 및 여백 균일 |
| Q3 기준선 어긋남 | ○ | ○ | ○ | ○ | ○ | ○ | 헤더 3버튼(`ppHeadBtns`), 켬 상태 하단 2열 윗선(`practice-wide:top@961`) 일치 |
| Q4 크기·굵기·계기판·명도 위계 | ○ | ○ | ○ | ○ | ○ | ○ | 곡 제목·컨트롤·라벨(`T4`) 위계 명확 |
| Q5 빈 상태 안내 | ○ | ○ | ○ | ○ | ○ | ○ | 비로그인·빈 상태에서도 `#playerWideBtn` 정상 노출 및 안내 명확 |
| Q6 390 한 칼럼·768 열 구성 | ○ | ○ | ○ | ○ | ○ | ○ | 960 이하(390·768)에서 `#playerWideBtn` 숨김 및 1열 세로 흐름 유지 |
| Q7 무채색 구조·포인트 색 절제 | ○ | ○ | ○ | ○ | ○ | ○ | 새 색상/토큰 추가 없음 |
| Q8 곡률(`3px`/필)·1px 줄눈·12px 스파인 | ○ | ○ | ○ | ○ | ○ | ○ | `#playerWideBtn` 3px 사각 `.ghostBtn`, 스파인·줄눈 일관 |
| Q9 다크 모드 경계·대비 | — | — | — | — | — | ○ | 다크 모드(기본·크게 보기 켬) 경계·대비 충분 |

## 4. 미실행 범위

- **실제 YouTube 영상 재생 및 실계정 로그인 환경의 수동 조작**: 로컬 `node server.js`에서 비로그인(`?v=jNQXAC9IVRw`) 및 TAB 곡 mock(`?song=...`)으로 조작·스크린샷 확인을 완료했으며, 실제 로그인 계정·외부 YouTube iframe 스트리밍 상태에서의 수동 조작은 미실행.
- **Kotlin 백엔드 테스트 (`./gradlew test`)**: 이번 Step은 프론트엔드(`PracticePage`, i18n, layout E2E)만 변경하므로 로컬 미실행(CI에서 변경 감지 기준 처리).
- **PR 머지**: 사용자 수동 진행.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#99](https://github.com/choise-hun/doloop/pull/99) (`step/WP-1` → `main`)
- **CI (`31529d1` 기준, 5 pass · 1 skipped):**
  - `CI/Detect code changes`: **pass** (11s)
  - `CI/Test (Node 22)`: **pass** (50s)
  - `CI/E2E XSS & CSP (Playwright)`: **pass** (1m 57s)
  - `CI/Kotlin test (JDK 21)`: **skipped** (Kotlin 무변경)
  - `CI/Docker build & smoke test`: **pass** (2m 17s)
  - `CI/CI ok`: **pass** (7s)
- **리뷰 (`chatgpt-codex-connector`, `31529d1` PR opened 기준):** ✅ Completed (`has_any_findings: false`, 인라인 리뷰 코멘트 0건). 이후 문서 최종 기록 커밋은 PR 번호·CI·리뷰 결과 반영만 포함.
