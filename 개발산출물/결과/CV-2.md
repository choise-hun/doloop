# CV-2 결과 — 운영자 검증 채널(`SETTING`) · 다중 채널 큐레이션 등록 · `owner` 진입 UI

> 입력: [명세/커뮤니티_부활_구현명세.md](../명세/커뮤니티_부활_구현명세.md) (§4.1~§4.2·§5·§6.2·§6.3) · [진행_커뮤니티_부활.md](../진행_커뮤니티_부활.md)
> 기준: `main` `e05a9df` (PR #83 머지) | 작업 브랜치: `feat/CV-2-ops-verified-channels` (`b453f47` 시니어 구현)
> 담당: 시니어 직접 구현(2026-12-01) → 주니어 4단계 전체 회귀·문서·PR/CI(2026-12-01 Windows Gemini)

## 1. 구현 요약 (시니어 `b453f47`, 주니어 제품·테스트 코드 무수정)

- **클라이언트 API · 순수 함수 · 설정 레지스트리:**
  - `frontend/src/lib/apiClient.ts`: `community.searchFolders`, `community.pickSong`, `admin.listVerifiedChannels`, `admin.createVerifiedChannel`, `admin.deleteVerifiedChannel`, `admin.fetchChannelCandidates` 시그니처·타입 추가.
  - `frontend/src/lib/opsForm.mts`: `normalizeCandidateSongKey`, `rankCandidatesByPriority`, `parseManualLinks`, `defaultChannelReason` 순수 함수 추가.
  - `frontend/src/lib/settingsRegistry.mts`: `opsHost.aliases`에 `'opsVerifiedChannels'`, `'opsFolders'` 추가.
- **운영자 검증 채널 및 다중 채널 큐레이션 UI:**
  - `frontend/src/components/ops/OpsVerifiedChannels.tsx` *(신규)*: `SETTING` 내 검증 채널 추가/삭제, 감사 사유 기본값 생성, `#opsToCommunityOps` 링크(`community.html#ops`) 구현.
  - `frontend/src/components/ops/OpsPanel.tsx`: `#opsDetails` 펼침 후(`open === true`) 검증 채널 목록 지연 로드(`ST3-01`·`ST3-05` 준수) 및 `<OpsVerifiedChannels />` 배치.
  - `frontend/src/components/ops/OpsFolders.tsx`, `frontend/src/components/ops/Ops.module.css`: 다중 검증 채널 선택 칩, 드래그앤드랍 및 `◀`/`▶` 우선순위 재정렬(재호출 0건), 키워드·별칭 후보 조회(이전 요청 취소), 다중 수동 링크 일괄 파싱/해석 추가.
- **커뮤니티 `owner` 진입:**
  - `frontend/src/pages/CommunityPage.tsx`, `frontend/src/pages/CommunityPage.module.css`: `readyMe?.role === 'owner'`일 때만 `#communityOwnerEntry` 렌더 및 `#ops` 뷰(`<OpsFolders open={true} />`) 연결. `COMMUNITY_DEFAULT = false` 유지 확인.
- **테스트:**
  - `test/ops_form.test.js`: `CV2-U1`, `CV2-U2` 단위 테스트 추가.
  - `test/e2e/ops.spec.js`: `CV2-E1`, `CV2-E2`, 이전 후보 요청 취소, 403 처리 E2E 추가.
  - `test/e2e/layout/settings.spec.js`: `ST1_RENDERED` `opsHost.descendantIds` 동기화 및 `userOwnerChannels` 상태·4폭 레이아웃 검사 추가.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-01, `b453f47`)
- `npm run build`: TypeScript 검사 및 Vite 빌드 통과.
- `node --test test/ops_form.test.js test/design_rules.test.js test/security.test.js test/r1_settings_notes.test.js test/i18n.test.js` (LF 추출 소스 + `dist` 포함): **66개 통과**, 실패·건너뜀 0개.
- `npx playwright test test/e2e/ops.spec.js test/e2e/layout/settings.spec.js --workers=2`: Chromium **114개 통과**, 실패·건너뜀 0개.
- `LAYOUT_SHOTS=1 npx playwright test test/e2e/ops.spec.js test/e2e/layout/settings.spec.js -g 'CV2-|userOwnerChannels|ST3-01|userOwner.*운영 섹션 간격'`: **16개 통과**, 실패·건너뜀 0개. 390·768·1150·1280px 및 1280px 다크 스크린샷 Q1~Q9 검토 완료.

### 주니어 4단계 전체 회귀 검증 (2026-12-01 Windows, `b453f47`, 제품·테스트 코드 무수정)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npm run build` | **통과** (`tsc --noEmit && vite build`, 256 modules) | 기존 번들 크기 경고만 출력 |
| `npm test` (Windows CRLF 작업 트리) | **566 pass / 3 fail** (58 suites, 569 tests) | Windows CRLF 기존 차이 3건 (`ch2c1`, `ch2c3`, `LA-1`) |
| `npm test` (LF 체크아웃 클론 + `dist` 링크) | **569 pass / 0 fail** (58 suites, 569 tests) | `core.autocrlf=false -c core.eol=lf` 환경에서 `CV2-U1~U2` 포함 전수 통과 |
| `.\gradlew.bat test --no-daemon --rerun-tasks` | **BUILD SUCCESSFUL** (3m 41s) — **50 suites, 466 tests, 0 failures, 0 errors, 0 skipped** | 격리 PostgreSQL 16 기반 전체 백엔드/DB 회귀 통과 |
| `npm run test:e2e` (`PLAYWRIGHT_BROWSERS_PATH=$env:LOCALAPPDATA\ms-playwright`) | **1,050 passed / 6 failed** (총 1,056 tests, 22.1m) | Gradle 병렬 실행 CPU 경합 타임아웃 5건 + `NA-4` 1건 |
| `npx playwright test --last-failed` (단독 재실행) | **5 passed / 1 failed** (6 tests, 7.6s) | 타임아웃 5건(`SR-06`, `CM-14`, `FT notes userData/retry 768px`, `PF1-13`) 모두 통과. `NA-4`(`test/e2e/note-actions.spec.js:104`, `copied.startsWith('# 테스트 화성 노트\n')`)는 Windows 클립보드 개행 환경 차이로 CV-2 변경과 무관 |

## 3. 명세 대비 차이 및 미실행 범위

- **명세 대비 차이:** 없음 (`COMMUNITY_DEFAULT = false` 유지 확인).
- **미실행 범위:** 로컬 모킹 기반 검증만 수행했으며, 운영 YouTube Data API·운영 배포·`CV-3` 구현·PR 머지는 미실행. Linux 전체 E2E는 PR CI(`full-e2e` 라벨) 결과로 최종 확인한다.

## 4. PR 및 CI · 리뷰 상태

- **PR:** [#84](https://github.com/choise-hun/doloop/pull/84) (`feat/CV-2-ops-verified-channels` → `main`, `full-e2e` 라벨)
- **코드·결과 반영 HEAD `e1e6f70` CI ([run 46560133549](https://github.com/choise-hun/doloop/actions/runs/46560133549)):**
  - `Detect code changes`: **pass** (5s)
  - `Test (Node 22)`: **pass** (44s)
  - `E2E XSS & CSP (Playwright, spa)` (`full_e2e=true`): **pass** (12m 16s)
  - `Kotlin test (JDK 21)`: **skipped** (백엔드 변경 없음; 로컬 `.\gradlew.bat test --no-daemon --rerun-tasks` 50 suites / 466 tests 통과)
  - `Docker build & smoke test`: **pass** (2m 4s)
  - `CI ok`: **pass** (3s)
- **리뷰 확인 (`chatgpt-codex-connector[bot]` — `e1e6f70`):** **완료 (`has_any_findings: false`)** — 지적 사항 0건.
