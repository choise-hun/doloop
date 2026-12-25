# DP-4 결과 — NOTES

2026-12-25 · Mac · GPT 시니어 구현, Gemini 주니어 4단계 · `step/DP-4` → `main` · 기준 `0bfa477b` · **중간 step 끝**(전체 회귀 1회).

## 변경

계약은 [화면 계약 §7](../명세/화면계약_NOTES워크스페이스.md), 배치는 [DC 구현 명세](../명세/DC_구현명세.md) §2.1·§4·§6.5·§7(K16~K19)다. 서버 API·DB는 바꾸지 않았다. 미추적 `개발산출물/명세/YT_구현명세.md`는 다른 작업이라 제외했다.

- `NotesHeader.tsx`·`NotesHeader.module.css`·`NotesPage.tsx`·`NotesPage.module.css`·`NoteFolderNav.tsx`: `NOTES` 라벨·제목, 별과 `UPLOAD ⌄`, 밑줄 탭. 코드 진행 화면에서도 별·`UPLOAD` 메뉴로 노트북의 작업/작성/업로드(`action=jobs/block/upload`)에 한 번씩 진입한다. 노트북 961px+ 왼쪽 목록·저장량 / 이하 가로 칩·끝 `+`.
- `lib/noteWorkspace.mts`: `documentFormat`으로 종류 판별(`NOTE`·`PDF`·`VID`·`IMG`·전체에서 `FILE`), K18 영상 태그 필터.
- `NoteCard.tsx`·`DocViewer.tsx`·신규 `notePractice.ts`: 64px 한 줄 목록, 공통 `Sheet`(820px 이하 아래 / 이상 420px 오른쪽)와 머리 `⋯`(K16 이동·이름·삭제 확인), `전체 화면으로 열기`(K17), PDF·이미지 첫 페이지 렌더링과 연습 모드(기존 `DocViewer` 복사·Drive 업로드·`SCORE_ALREADY_EXISTS` 재사용 로직 분리, 대기 중 중복 금지·취소·계정 교체 시 늦은 이동 차단).
- `ProgressionsPage.tsx`·`ProgressionsPage.module.css`·`ProgressionRow.tsx`·`Progressions.module.css`: K19 범위 칩·`진행 넣기`·검색 오른쪽 정렬, 검색 전 범위 `tasteStats.patterns` 상위 최대 3칸 비율(누르면 `#progTaste` 전체 통계), 24px 코드·`연습실 →`·`원본 노트`.
- `lib/i18n/{ko,en,ja}.mts`: `notes.dc.*` 6개 추가, `prog.btnAddProg` 앞 `+` 제거, `prog.searchPlaceholder` 문구 조정.
- 테스트: `test/e2e/{layout/notes,layout/progressions,layout/ui-polish,notes-workspace,notes-form,note-editor,progressions,i18n-lang,xss}.spec.js`.
- 문서: `명세/화면계약_NOTES워크스페이스.md` §7, `진행_DC_녹음콘솔이식.md`, `인수인계_메모.md`, 이 결과 파일.

## 시니어 구현 대조 및 검증 (4단계)

제품·테스트 코드는 4단계에서 수정하지 않았다.

| 구분 | 명령 / 근거 | 결과 |
| --- | --- | --- |
| diff / 공백 | `git diff --stat`, `git diff --check` | 27개 수정 + 신규 `notePractice.ts` 1개, 오류 0 |
| 시니어 최종 빌드 | `/tmp/dp4build` (`npm run build`) | 성공 (`3.28s`, `index-CAhq8Zm2.js`, `index-BTZ50crU.css`) |
| 시니어 Node 타깃 | `/tmp/dp4node` (82) + `/tmp/dp4core` (4) | 86/86 통과 |
| 시니어 E2E 타깃 | `/tmp/dp4e2e` (302) + `/tmp/dp4quick` (7, 기존 뷰어 `SC3-E7`·`SC3-E8` 2건 포함) | 302 통과 · 7 통과 |
| 4단계 `npm test` | `npm test` | 680건 중 **675 통과 · 5 건너뜀 · 0 실패** (`4.58s`) |
| 4단계 전체 E2E 회귀 | `npm run test:e2e -- --workers=10 --reporter=dot` (`/tmp/dp4_full_e2e.log`) | **1,619 통과 · 1 실패** (`4.0m`) — 아래 참조 |
| 실패 단건·파일 재실행 | `npx playwright test test/e2e/layout/notes.spec.js -g "UX11" --repeat-each=3` / `test/e2e/layout/notes.spec.js --workers=4` | **3/3 통과** (`1.8s`) / **58/58 통과** (`57.7s`) |

### 전체 회귀 중 1건 실패 판정

- `test/e2e/layout/notes.spec.js:203` `UX11 비로그인 NOTES에서도 코드 진행으로 이동`: `workers=10` 병렬 부하에서 `/progressions.html` 이동 직후 `[data-tabbar] [aria-current="page"]`가 5초 내 나타나지 않아 실패했다.
- 동일 빌드에서 단건 3회 반복(3/3) 및 `layout/notes.spec.js` 전체(58/58) 재실행 모두 통과해 DP-4 제품 결함이 아닌 부하성 일시 지연으로 판정했다. 제품·테스트 코드는 변경하지 않았다.

## 화면 비교 및 흐름 점검 (시니어 로컬 검증 기반)

- 로컬 `PORT=3184 node server.js` + Chromium 가짜 API(`test-results/dp4/`, Git 제외)에서 390·1280 × 라이트·다크 × `nb`·`prog` 및 320·360 양쪽 보기 확인, 공통 검사 실패 0.
- F1·F2: 행 전체로 열고 메뉴에서 수정한다. 선택 칩·필터 수와 패널, 작업 중 잠금·오류로 피드백을 준다.
- F3: 배경/X/Esc로 닫기, 원래 행 또는 제거 뒤 목록 초점. 연습 요청 중 Esc·계정 전환은 지연 응답을 폐기한다.
- F4: 전체 화면·연습 모드는 각 2번, 삭제는 행 → `⋯` → 삭제 후 확인, 이동은 행 → `⋯` → 이동 대상 선택·저장, 진행 연습실은 1번.
- F5: 빈 결과·권한·지연·재시도·세션 전환, 좁은 폭 줄바꿈 확인.

## 미실행 범위

- 실제 계정·운영 서버·Drive 파일·실기기 검증.
- Kotlin 테스트(백엔드·DB 변경 없음).
- PR 머지 및 운영 배포(사용자 담당).

## CI와 리뷰

[PR #179](https://github.com/choise-hun/doloop/pull/179). 제품 코드 head `8fe0dd01`: [CI run 51779171564](https://github.com/choise-hun/doloop/actions/runs/51779171564) Test(Node 22)·E2E XSS & CSP(Playwright)·Docker build & smoke·Detect code changes·`CI ok` 통과(5 성공·1 스킵·0 실패, Kotlin test 스킵). Codex 코드 리뷰(`chatgpt-codex-connector[bot]`, [comment](https://github.com/choise-hun/doloop/pull/179#issuecomment-8064909250)) 지적 0건(`has_any_findings: false`, `status: completed`), 미해결 리뷰 스레드 없음. 보안 리뷰는 실행되지 않았다. 머지는 사용자가 한다.
