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

### 5.1 시니어 3-P 로컬 수정 (2026-12-01, Codex)

- 시작 시 `step/LB-3` 작업 트리는 깨끗했고 로컬과 PR #95 head가 `82c97fe`로 일치했다. 리뷰 기준 `95f4ac5` 이후에는 문서 3개만 바뀌었다. `82c97fe`에서 `Detect code changes`와 `CI ok`가 통과했고 테스트·빌드 잡은 건너뛰었다. [시작 head CI](https://github.com/choise-hun/doloop/actions/runs/46652995127)

| 리뷰 | 판정과 변경 근거 | 수정 전 → 수정 후 |
| --- | --- | --- |
| 공개 전환 후 참조 목록 | 반영. `frontend/src/pages/PracticePage.tsx:2325`에서 같은 uid·폴더의 상세 `available`을 먼저 적용하고 상세가 없을 때 목록 값을 쓴다. | 상세 HTTP 200 이후 곡 2개 기대 시 0개 → 곡 2개, 곡 수, 복제 버튼 표시 및 비공개 안내 제거 (`test/e2e/lb3-pinned.spec.js:374`). |
| 같은 미등록 영상의 재생 설정 전환 | 반영. `frontend/src/pages/PracticePage.tsx:2485`에서 미등록 YouTube 곡에 영상 ID·A·B·배속을 비교한다. 배속 판정과 로드는 기존 기본값 처리를 공유하며 등록 곡은 곡 ID로 비교한다. | 참조 전환 뒤 A가 `0:38.0`에 머묾 → A만 `0:42.0`, B만 `0:59.0`, 배속만 `0.5`로 차례로 전환, `aria-current`·`곡 추가` 확인 및 `POST /songs` 0건 (`test/e2e/lb3-pinned.spec.js:328`). |

- 수정 전 `npm run build` 성공 후 `HOST=127.0.0.1 npm run test:e2e -- test/e2e/lb3-pinned.spec.js --grep '3-P ' --workers=2`에서 신규 회귀 2건이 각각 위 단언으로 실패했다.
- 수정 후 `npm run build` 성공(번들 크기 경고), `npx tsc --noEmit -p .` 오류 0, `npm test` 583/583, `git diff --check` 통과. `HOST=127.0.0.1 npm run test:e2e -- test/e2e/lb3-pinned.spec.js --workers=2` 최종 11/11 통과(신규 2건 포함). 첫 수정 후 실행에서는 곡 목록과 비공개 안내 단언은 통과했으나 곡 수 단언이 기존 구분점 `·`을 빠뜨려 10/11이었다. 곡 수의 정확한 전체 문구를 `· 2곡`으로 확인하도록 고쳤다.
- 표적 E2E는 로컬 SPA를 Chromium으로 조작하고 API를 모의했다. 수정 후 전체 E2E, 4폭 스크린샷, 실제 백엔드·DB·YouTube 연동, 신규 head CI는 미실행이다. 읽지 않은 PR 범위는 미검증이다.
- 3-P 변경은 `step/LB-3`의 로컬 미커밋 상태다. [4단계 재개 지시](../완료/진행_LB_개인보관함.md#65-lb-3-pr-95-핀포인트-수정-및-4단계-인계-2026-12-01-codex)

### 5.2 주니어 4단계 3-P 검증 및 PR 반영 (2026-12-02, Gemini)

- **시니어 3-P 수정 대조 확인:**
  - `frontend/src/pages/PracticePage.tsx:68-71, 868, 2485-2488`: `normalizePlaybackRate` 헬퍼 추출·재사용 및 미등록 참조 곡 `isCurrent` 비교에 `pointA === it.a && pointB === it.b && rate === normalizePlaybackRate(it.rate)` 반영 확인.
  - `frontend/src/pages/PracticePage.tsx:2325`: `refUnavailable`에서 `refDetail?.folder.available ?? pinnedFolder?.available`로 상세 응답 가용성 우선 적용 확인.
  - `test/e2e/lb3-pinned.spec.js:328-393`: 3-P 회귀 테스트 2건(A·B·배속 개별 전환, 목록 조회 후 공개 전환 복구) 확인.
- **최종 회귀 검증 (`step/LB-3`, 2026-12-02 macOS):**
  - `npx tsc --noEmit -p .`: **통과** (오류 0)
  - `npm test`: **58 suites, 583 tests, 583 pass, 0 fail, 0 skipped** (4.05s)
  - `npm run build`: **성공** (1.97s)
  - `HOST=127.0.0.1 npm run test:e2e -- --workers=4`: **1109 passed, 1 failed** (4.8m — `test/e2e/note-editor.spec.js:156:3` `E3-①` 병렬 실행 중 타이핑 타임아웃 `"첫 메모  둘"`) → `HOST=127.0.0.1 npx playwright test test/e2e/note-editor.spec.js --workers=1` 단독 재실행 **23 passed** (14.7s) 통과 확인
  - `./gradlew test`: **통과** (`UP-TO-DATE`, `BUILD SUCCESSFUL`, 456ms — 백엔드 소스 무변경)
  - `git diff --check`: **통과** (출력 없음)
- **미실행 범위:** 3-P 수정이 CSS/DOM 레이아웃 변경 없는 로직·상태 비교 수정이므로 `LAYOUT_SHOTS=1` 4폭 스크린샷 재촬영은 미실행(`95f4ac5` 기존 34조합 `failures=0` 유지). 실제 백엔드·DB·YouTube 연동 수동 조작 및 PR 머지·배포는 미실행.
- **HEAD `6d73411` CI ([run 46676022138](https://github.com/choise-hun/doloop/actions/runs/46676022138)):**
  - `Detect code changes`: **pass** (8s)
  - `Test (Node 22)`: **pass** (54s)
  - `E2E XSS & CSP (Playwright, spa) (1)`: **pass** (1m 36s)
  - `Kotlin test (JDK 21)`: **skipped** (백엔드 소스 무변경 — 로컬 `./gradlew test` `UP-TO-DATE` 통과)
  - `Docker build & smoke test`: **pass** (2m 17s)
  - `CI ok`: **pass** (3s)
- **리뷰 확인:** `95f4ac5` 기준 `chatgpt-codex-connector` P2 2건(`4754517870`, `4754517878`) 반영 완료 후 `6d73411` 기준 새 리뷰 코멘트 없음.
