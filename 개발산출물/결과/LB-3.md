# LB-3 결과 — 개인 보관함 고도화 프론트 2 (참조·복제 폴더 통합 UI + 커뮤니티 연동)

> 입력: [명세/LB_구현명세.md](../명세/LB_구현명세.md) (§3.1~§3.7) · [진행_LB_개인보관함.md](../완료/진행_LB_개인보관함.md) (§6)
> 기준: `main` `cb7e898` | 작업 브랜치: `step/LB-3` (`5454d9b` 시니어 구현, `b8e612c` 인계 기록)
> 담당: 시니어 직접 구현(2026-12-01, Claude) → 주니어 4단계 전체 회귀·4폭 스크린샷·문서·PR/CI(2026-12-01, Gemini)

## 1. 구현 요약 (시니어 `5454d9b`, 주니어 제품·테스트 코드 무수정)

- **디자인 토큰 & 공통 선택기:**
  - `frontend/src/styles/tokens.css`: `--ref-ink` 3블록(`:root` `#38586B`, `prefers-color-scheme: dark` 및 `:root[data-theme="dark"]` `#8CB4C9`) 추가.
  - `frontend/src/components/common/AppSelect.tsx`, `AppSelect.module.css`: `AppSelectOption.tone?: 'default'|'ref'`(`data-tone="ref"` → `--ref-ink`·700), `badge?`(12px 모노 테두리 라벨), `optMeta` `min-width: 44px`·오른쪽 정렬·`tabular-nums`.
- **API 클라이언트 & 타입:**
  - `frontend/src/lib/apiClient.ts`, `auth.ts`: `PinnedFolderDto`·`PinnedFolderToggleDto`, `apiClient.pinnedFolders.{list,get,pin,unpin}`, `PublicFolderDto.pinnedByMe?`, `/me` `usage/limits.pinnedFolders?`.
- **플레이어 참조 폴더 UI & 읽기 전용 재생:**
  - `frontend/src/pages/PracticePage.tsx`, `PracticePage.module.css`: `PINNED_FOLDER_PREFIX='__pinned:'`, `loadSongList` 참조 목록 병렬 로드(실패 시 `[]` 격리), 선택기 `내 보관함 → 참조 폴더 → 아티스트별`, 선택 박스 `--ref-ink` 이름 + `[참조]` 라벨(`#folderRefBadge`), `#refHeader`(`refHeader:center-y@768`, `#refCloneBtn` + `#refUnpinBtn`), 상세 `GET /pinned-folders/{id}`(`pinnedDetailSeqRef` + uid 대조), `#refSongList`(내 보관함 매칭 / 미등록 읽기 전용 재생), 원본 불가 `#refUnavailable` + 해제 버튼만 노출, 계정 전환 시 상태 초기화.
- **커뮤니티 `FolderSheet` · `QuickAddSheet` 통합:**
  - `frontend/src/components/community/FolderSheet.tsx`, `Community.module.css`: 제목 줄 우측 박스 없는 하트 `#folderLike` + `#folderMoreBtn` ⋯ 팝오버(`#folderShare`·`#folderReportBtn`), 툴바 `#folderPin`(주 행동 `--fill1` + `--accent-ink`) + `#folderClone`(아웃라인), `TRACKS · N` + `#folderSelectMode`, `togglePin` 잠금·경합 방어·403 `PINNED_FOLDER_LIMIT_EXCEEDED` 처리.
  - `frontend/src/components/community/QuickAddSheet.tsx`: 폴더 대상 `#quickAddPin` → `#quickAddClone` → `#quickAddOpen` → `#quickAddCancel`(`quickAddActions:left,right`), `pinErrorKey` export.
- **다국어 & 테스트:**
  - `frontend/src/lib/i18n/{ko,en,ja}.mts`: LB-3 키 14개 + `folder.more`·`folder.tracksHead` 추가, `folder.clone`·`folder.selectMode` 문구 갱신.
  - `test/design_rules.test.js`: `DS2_COLOR_TOKENS`에 `--ref-ink` 추가(T3-1).
  - `test/e2e/lb3-pinned.spec.js` *(신규)*: T3-2~T3-5(무료 참조/한도/복제 차단, QuickAddSheet 순서·토글, ⋯ 팝오버, 읽기 전용 재생, 원본 불가 안내·해제, 실패 격리).
  - `test/e2e/community.spec.js`, `av2-community.spec.js`, `layout/community.spec.js`: 확정 시안 계약에 맞춰 기존 단언 갱신.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-01, `5454d9b`, Node 24 · `npm run build` 후)
- `npx tsc --noEmit -p .`: 오류 0.
- `node --test test/design_rules.test.js`: 9/9.
- `npm test`: 583/583.
- `npx playwright test test/e2e/lb3-pinned.spec.js`: 9/9.
- `npx playwright test test/e2e/community.spec.js test/e2e/av2-community.spec.js test/e2e/layout/community.spec.js --workers=4`: 187/187.
- `npx playwright test test/e2e/layout/practice-lb2.spec.js test/e2e/layout/practice.spec.js test/e2e/player-category.spec.js test/e2e/cm-ui.spec.js --workers=4`: 164/164.
- 마지막 수정 뒤 `lb3-pinned + practice-lb2 + layout/practice + community`: 190/190, `git diff --check` 통과.

### 주니어 4단계 최종 회귀 검증 (2026-12-01 macOS, `step/LB-3`)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npx tsc --noEmit -p .` | **통과** (오류 0) | 타입 검사 이상 없음 |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 583 tests, 583 pass, 0 fail, 0 skipped** (4.08s) | T3-1(`design_rules.test.js` 9/9) 포함 |
| `npm run build` (`tsc --noEmit && vite build`) | **성공** (1.88s) | `dist/` 최신 빌드 반영 |
| `npm run test:e2e -- --workers=4` | **1108 passed, 0 failed** (4.9m) | 전체 E2E(LB-3 `lb3-pinned.spec.js` 포함) 일괄 통과 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/community.spec.js test/e2e/layout/practice.spec.js --workers=1` | **149 passed, 0 failed** (2.2m) | 4폭 + 다크 G0~G8 통과 |
| LB-3 대상 상태별 4폭×라이트·다크 `checkLayout` (34조합) | **34/34 통과** (`failures=0 warnings=0`) | `FolderSheet`(⋯ 열림·선택 모드), `QuickAddSheet`, 플레이어 참조 폴더(정상·원본 불가·선택기 열림) |
| `./gradlew test --rerun-tasks` | **52 suites, 481 tests, 0 fails, 0 skipped** (`BUILD SUCCESSFUL`, 1m 4s) | 로컬 Docker Testcontainers Postgres 실행 |
| `git diff --check origin/main..HEAD` | **통과** (출력 없음) | 기존 `진행_LB_개인보관함.md:203` 끝 빈 줄 정리 후 재확인 |

## 3. 4폭(390·768·1150·1280) + 다크 스크린샷 Q1~Q9 및 배치 약속 검토

> 대상: `FolderSheet`(⋯ 열림·닫힘, 선택 모드), `QuickAddSheet`(폴더), 플레이어 참조 폴더(정상·원본 불가), 선택기 목록.
> 배치 약속 대조: `detailControls:center-y`, `quickAddActions:left,right`, `refHeader:center-y@768` 모두 `failures=0` 확인.

| 질문 | 390px | 768px | 1150px | 1280px | 다크 (390·1280) |
| --- | --- | --- | --- | --- | --- |
| Q1 (시선·강한 채움 버튼 1개 위계) | ○ / △(선택 모드) | ○ / △(선택 모드) | ○ / △(선택 모드) | ○ / △(선택 모드) | ○ / △(선택 모드) |
| Q2 (같은 위계 칸 사이 여백 균등) | ○ | ○ | ○ | ○ | ○ |
| Q3 (기준선 어긋남 없음) | ○ | ○ | ○ | ○ | ○ |
| Q4 (크기·굵기·모노 계기판 위계) | ○ | ○ | ○ | ○ | ○ |
| Q5 (빈 상태 다음 행동 안내) | ○ (`#refUnavailable`) | ○ (`#refUnavailable`) | ○ (`#refUnavailable`) | ○ (`#refUnavailable`) | ○ (`#refUnavailable`) |
| Q6 (390 1칼럼 순서·768 빈 칸 없음) | ○ | ○ | ○ | ○ | ○ |
| Q7 (무채색 구조·포인트 색 절제) | ○ | ○ | ○ | ○ | ○ |
| Q8 (곡률 `--radius-block`/`--radius-card` 일관) | ○ | ○ | ○ | ○ | ○ |
| Q9 (다크 모드 경계·글자 대비) | — | — | — | — | ○ |

- **§6.4 특기 관찰 기록 (진행 파일 결정 유지, 제품 코드 무수정):**
  1. **Q1 (FolderSheet 선택 모드):** 기본 상태에서는 `#folderPin` 1개만 `--fill1` 강한 채움이나, `[곡 선택해 담기]`로 선택 모드를 켜면 `#folderPin`(주황 채움)과 `#folderAddSelected`(`--ink` 채움/비활성 회색)가 한 시트에 동시에 노출된다.
  2. **Q9 (`--ref-ink` · `--accent-ink` 대비):** 라이트 `#38586B` 및 다크 `#8CB4C9` 참조 폴더명·`[REF]` 라벨·선택기 목록 항목 모두 배경 대비가 선명하고, 다크 모드 `#folderPin`·`#quickAddPin`의 `--accent-ink` (`#171716`) 위 주황 배경 대비도 명확하다. (참고: LB-2 `.smartPastePrimary`의 `--ink-strong` 대비는 범위 밖 기존 상태로 유지.)
  3. **G7b (28px 작은 버튼):** `#folderLike`·`#folderMoreBtn`은 44×44로 G7b 경고 없음; `#folderFollow`·`#folderSelectMode`는 확정 시안대로 28px 아웃라인으로 유지되었다.

## 4. 명세 해석·차이 및 미실행 범위

- **진행 파일 §6.2 명세 해석 8건 대조 확인 (무수정 유지):**
  1. `apiClient.songs.batch` 재사용(LB-2 기추가분).
  2. `#folderPin`·`#quickAddPin` 글자색 `--accent-ink` 사용.
  3. `#folderLike`·`#folderMoreBtn` 44×44 터치 영역, `#folderFollow`·`#folderSelectMode` 28px 아웃라인 유지.
  4. 자기 폴더(`isMine`)는 툴바 미노출, ⋯ 메뉴 공유만 노출.
  5. 참조 폴더 선택 박스 좁은 폭에서 곡 수 → 이름 순 축소, `[참조]`/`[REF]` 라벨 상시 노출, 원본 불가 시 곡 수 숨김.
  6. 참조 해제 성공 시 `전체 곡` 이동 + `folder.unpinDone` 안내.
  7. 미등록 곡 재생은 `openSongById(..., song:null)`로 `GET /songs/by-video/{id}`만 조회하며 `btnAddSong` 흐름 유지.
  8. 서랍(`#lib`) 및 제목 일괄 정리 범위 선택기에는 참조 폴더 미포함.
- **미실행 범위:** 로컬 E2E는 가짜 API(`mock-app.js`) 기반이며, 실제 Docker/백엔드 연동 수동 조작 및 실기기 확인, PR 머지·운영 배포는 미실행.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#95](https://github.com/choise-hun/doloop/pull/95) (`step/LB-3` → `main`)
- **HEAD `95f4ac5` CI ([run 46652251542](https://github.com/choise-hun/doloop/actions/runs/46652251542)):**
  - `Detect code changes`: **pass** (8s)
  - `Test (Node 22)`: **pass** (36s)
  - `E2E XSS & CSP (Playwright, spa) (1)`: **pass** (1m 45s)
  - `Kotlin test (JDK 21)`: **skipped** (백엔드 소스 무변경 — 로컬 `./gradlew test --rerun-tasks` 52 suites / 481 tests 통과)
  - `Docker build & smoke test`: **pass** (1m 52s)
  - `CI ok`: **pass** (4s)
- **리뷰 (`95f4ac5` 기준 `chatgpt-codex-connector` P2 2건 — 시니어 3-P 인계):**
  1. **타당 (`PracticePage.tsx:2320`):** 초기 목록에서 `pinnedFolder.available === false`일 때 상세 응답(`refDetail.folder.available === true`)이 와도 `!pinnedFolder.available` 조건으로 `refUnavailable`이 유지되는 문제. [리뷰](https://github.com/choise-hun/doloop/pull/95#discussion_r4754517870)
  2. **타당 (`PracticePage.tsx:2480,2494`):** 미등록 참조 곡 `isCurrent`가 `videoId`만 비교해, 다른 `a`/`b`/`rate`를 가진 참조 항목 클릭 시 `if (isCurrent || switchingSong) return;`으로 조기 반환되는 문제. [리뷰](https://github.com/choise-hun/doloop/pull/95#discussion_r4754517878)
