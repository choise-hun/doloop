# HM 홈 문장형 진행

2026-12-27 · HM-1 구현·전체 회귀·PR #194 검증 완료(머지 대기). [원안](명세/HM_구현명세.md) · [시안](명세/HM_시안.html) · [판정과 HM-1 계약](명세/HM-1_구현명세.md) · [HM-1 결과](결과/HM-1.md)

목표는 HOME 진입 즉시 링크·파일·글을 입력할 수 있게 하면서 기존 분류·저장·계정 격리를 유지하는 것이다. 이번 요청은 자료 확보·검토·세부 명세·인계까지다. 구현·게시 승인은 포함하지 않는다.

## 기준과 재개

- GitHub PR #193 열림. git ls-remote로 main 37216523, refs/pull/193/head 99fb211d 확인. docs/yt-close 99612472와 main의 tree 동일. git show로 명세·시안 복사, git hash-object와 git rev-parse로 두 원본 일치 확인. 제품·테스트 변경, 앱 실행, 빌드, CI, 화면 실측은 하지 않았다.
- 기존 미추적 HOME_입력중심_* 세 파일은 별개다. 수정·스테이징 금지. HM_구현명세.md와 HM_시안.html은 #193 원본 사본, HM-1_구현명세.md와 이 진행 파일은 로컬 신규 문서다.
- 사용자 머지 후 실제 PR 상태·최종 diff 확인, git fetch origin, git status -sb와 worktree 확인. 미추적 사본이 전환을 막으면 두 사본의 해시를 재확인하고 별도 임시 경로에 보존한다. 수정본은 덮어쓰지 않는다. main을 fast-forward only로 동기화하고 step/HM-1에서 시작한다. 최종본이 바뀌었으면 차이를 먼저 대조한다. 원본 사본을 다시 커밋하지 않는다.
- HM-1 시니어의 담당 파일은 세부 명세 §3·4와 아래 타깃이다. HM-2 본문, HM-3 설정은 미착수. 각 단계 머지 후 다음 상세 계약을 확정한다.

## HM-1 배치 약속과 실행 순서

| 상태 | 390·768 | 1150·1280 | 그룹 |
|---|---|---|---|
| 게스트·회원, 초기/빈/성공/오류, 영상·목록·글·파일 | 입력 전폭, 아래 버튼 행 | 입력과 버튼 한 행 | homeActions:center-y 및 homeEntry:center-y@1000 |
| 오류·안내·미리보기 | 밑줄 아래 | 밑줄 아래 | 기존 본문 그룹 유지 |

1. 프론트 규칙과 세부 명세 확인 후 H1–H4 spec 먼저 작성. 기존 앱에서 대상 실패의 단언·원인을 남긴 뒤 구현한다. 환경 오류는 Red로 세지 않는다.
2. 빌드와 타깃만 실행한다. 전체 Node를 포함하는 verify는 시니어 범위 밖이다. npm run build 후 산출물 확인, 아래 명령으로 변경 경로 검증. 최초 Red에도 해당 Playwright 대상을 쓴다.

~~~sh
node --test test/rz2_deploy.test.js test/design_rules.test.js test/i18n.test.js test/r1_home.test.js
npm run test:e2e -- test/e2e/layout/{dcr-home,home,playlist-links,ui-polish}.spec.js test/e2e/{community,notes-workspace,home-linked-note,home-states}.spec.js
~~~

3. 로컬 앱 직접 조작, 4폭 캡처 검토. 파일별 의미·문자열 변경, 명령·종료 코드·실패/복구·증거 경로·미실행·UX 판정 여부, git status와 diff를 여기에 기록한다. 통과 후 주니어 4단계 멘트로 종료한다.
4. 상위 §7의 전체 E2E 시점과 공통 규칙이 다르다. HM-1/2/3은 각각 중간 step이므로 전체 회귀는 각 중간 step 마지막 주니어 4단계에서 한 번씩 수행한다. 커밋·push·PR·CI·리뷰·결과 파일은 별도 승인된 주니어 범위다.

## 2026-12-27 시니어 구현
사용자가 HM-1 P1~P4 보완 계약 승인. 위 배치 표 확정. ≤999 입력 124 이상·실행 52 이상, ≥1000 입력 92 이상·실행 64 이상, 버튼 중심 오차 1px 이내. 안내는 4px 밑줄 아래. 본문 배치 유지.

### 기준과 변경 목록

- `gh pr view 193 --json state,mergedAt,mergeCommit,baseRefName` → MERGED, main, 2026-12-27T10:27:37Z, 252012b6eb3b51f60a8c1aa3025c1ef516426dcf. `git fetch origin main`, merge-base와 PR 최종 diff(원안·시안 두 파일) 확인. 최초 main fast-forward는 미추적 사본 2개로 거부됨. `git show origin/main:<경로> | cmp - <경로>` 일치 후 /tmp/hm1.wp0rir/에 사본 보존, main과 처음 생성된 step/HM-1 양쪽을 --ff-only로 252012b6까지 동기화. 단일 worktree, 기존 HOME_입력중심_* 3개 미변경. 새 세부 명세와 진행 파일은 계속 미추적 상태.
- frontend/src/pages/HomePage.tsx — uid·세대 Dashboard key 유지. 목록/달력 pending·오류·빈값, 회원 오늘 초, 게스트 기기 날짜에 따라 What’s the story? / Let it happen / Do you have the time? 선택. 재조회 동안 마지막 확정 문자열만 유지. totals 아래에서 useHomeLoad 세 번째 인자로 전달. 헤더 action 전달 삭제. 기존 본문 계산·순서 유지.
- frontend/src/pages/HomeLoad.tsx — open/trigger/toggle/action 제거, 항상 #go와 #goUrl 하나. native input 등록/해제는 마운트 기준, 자동 초점 제거. 파일 시 Add a line, 공백 포함 입력 시 문구 숨김. aria-hidden·describedby, 첨부/붙여넣기 title·aria-label, 연습에만 장식 화살표. 입력 안내보다 미확정 확인 링크·오류 우선. 조합 Enter/Esc 기본 처리 방지, 폼 Esc는 초점과 대기 중 붙여넣기만 취소. 선택·해제·직접 입력·새 붙여넣기·제출·별도 목록 열기·언마운트 시 이전 응답 무효화. uid와 세대 검사 공통화. 기존 링크 파서·노트 생성·fileCount 확인·중복 차단·abort 유지.
- frontend/src/pages/HomePage.module.css — 입력 한정 grid·문구 겹침·자동 높이·반응형 크기와 4px 밑줄, 5px 막대 및 reduced motion, 포커스/파일 흐림과 막대 숨김, 안내·미리보기 줄바꿈, 44px 이상 터치 영역 및 96px 제한 제거. transport·pads·본문 규격 유지. G2 예외는 #goPhrase 한 곳만(실제 입력 위 포인터를 받지 않는 장식). H4에서 입력 내부 경계와 버튼 간격을 직접 검사.
- frontend/src/components/layout/AppShell.tsx — homeAction prop·구조 분해·렌더 분기 제거. frontend/src/components/common/IconButton.tsx — go → ArrowRight. .team_docs/rules/frontend-design.md — 아이콘 대응표·HM-1 문구 크기 반영(로컬 ignored, 강제 추가 금지).
- frontend/src/lib/i18n/{ko,en,ja}.mts — 각 home.hint.empty/video/list/note/file은 상위 §6 표 5행 그대로, home.dcr.start/close 삭제, home.emptyRecentSong은 세부 명세 §3 세 언어 원문 그대로. 다른 키·분류·본문 문구 변경 없음.
- test/design_rules.test.js — DR-6 고정 48px은 HomePage.module.css의 max-width: 999px 내 .phrase에만 허용. 전역 FONT_STEPS 유지.
- test/e2e/layout/dcr-home.spec.js — 상시 폼·초점·계정 제거·검색/헤더·자정·IME·지연 붙여넣기·설명·8폭×3언어×2테마·글자 2배·긴 첨부·키보드 검사. test/e2e/home-states.spec.js — 응답 순서 양방향·0/1초·게스트 날짜·목록 실패와 재시도·A→B→A. test/e2e/notes-workspace.spec.js — 503 후 원복 재저장 방지. test/e2e/layout/home.spec.js — 입력 16px을 24/32px로 교체. 위 4개와 test/e2e/{community,home-linked-note,layout/playlist-links,layout/ui-polish}.spec.js에서 토글 클릭 제거.
- 개발산출물/명세/DCR_구현명세.md — LOAD D 열기·닫기만 HM-1로 연결. 개발산출물/명세/HM-1_구현명세.md — 사용자 승인 상태 반영. 개발산출물/진행_HM_홈문장형.md — 이 기록.

### 검증 내역

로컬 로그와 사본은 /tmp/hm1.wp0rir/ 아래. E2E는 node server.js가 dist를 읽으므로 제품 변경 후 테스트용으로 npx vite build(0) 후 검사, 최종 빌드는 타깃 통과 후 npm run build. RemoteBuild verify는 전체 Node가 포함되어 제외했다.

- Red — `npm run test:e2e -- test/e2e/{layout/dcr-home,home-states,notes-workspace}.spec.js -g 'HM-1|H01 H02' --timeout=8500` 종료 1, 14건 실패(red). 기존 닫힌 화면 폼·문구 1개 기대에 실제 0개, #goUrl 대기 실패. 실제 H3 동작은 폼이 없어 이때 도달하지 못함.
- 위 Node 명령 0, 41/41(node, node2). Playwright 위 8개 파일 최초 종료 1, 337 통과·25 실패(e2e). 공통 G2가 명세상 의도한 문구와 입력 중첩 50~101px을 검출. 장식에 한해 사유 명시, H4로 경계 별도 확인. 안내·보조 동작 같은 행, 시안 위 여백·파일 흐림 반영. A→B→A·접근 설명과 긴 파일명 확대 단언 보강.
- Green — 위 Playwright 8파일 명령에 `--fully-parallel --workers=8 --reporter=list,json` 추가, 종료 0. 363 통과, 실패·skip·flaky 0(green, green.json). H1 폼·헤더·초점, H2 순서/실패/자정/계정, H3 입력/저장/모달/지연, H4 320·390·768·820·999·1000·1150·1280 ko/en/ja × light/dark, 글자 100/200%, 목록·긴 파일·키보드 통과. 정렬 경고 576건(반복 포함). G8 466건 중 div.entry 37건은 아이콘 4px와 실행 16px 간격 및 좁은 폭 실행 우측 정렬에 따른 가변 간격. 나머지 G8은 다른 간격, G7b 100건은 기존 본문·테마 등 작은 조작, A1 10건은 railCards-following/showcase 단일 구성원. 새 입력 그룹 A1 실패 없음. known 추가 없음.
- `npm run build` 종료 0(tsc --noEmit, vite build), dist/index.html과 참조 assets/index-CCqDc8CT.js(1693860 bytes), index-BhJaS41F.css(248431 bytes) 및 goPhrase·homeActions·clamp 포함 확인. 500kB 초과 번들 경고 유지.
- 증거는 `test-results/hm1-252012b6/` (ignored, 커밋 제외). node server.js + Chromium, mockApp 합성 계정/API. `node test-results/hm1-252012b6/direct.cjs` 종료 0(direct.log). 4폭마다 문구 우하단 클릭→한글 입력→Esc→값 보존→첨부 버튼으로 파일 선택→제거→글 유지→영상+목록 양쪽 동작 표시. 마지막 Enter로 practice.html?v=abcdefghij1 확인. reduced motion 정지 확인. userData의 FEED 오류 화면에 이어 communityRoutes로 정상 화면도 검토. `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/home.spec.js -g 'FT home (userData|curation 1280px 다크)'` 종료 0, 5 통과(shots.log, home-*.png). 기존 동명 사진은 별도 보존 후 복구.

### 시안과 로컬 화면 대조

같은 폭 시안 ref-<폭>.png와 구현 entry-<폭>.png는 입력 영역만 잘라 비교. 전체는 app-<폭>.png, 첫 화면은 light-<폭>.png와 dark-<폭>.png. HTML의 390·1280 외 두 폭은 원본 #fr 표시 폭만 조절. 아래는 관찰 기록이며 사용자 Q1~Q13·F1~F5 UX 판정은 대기한다.

| 요소 | 시안 | 구현 관찰 | 근거 |
|---|---|---|---|
| 390 | 두 줄, 아래 버튼 | 48px 두 줄·아래 실행 52px | 입력 전폭, 안내 밑줄 아래 |
| 768 | 한 줄, 아래 버튼 | 48px 한 줄·아래 실행 52px | 본문 단일 열 유지 |
| 1150 | 한 줄·오른쪽 버튼 | 80.5px 한 줄·실행 64px | 고정 82px 대신 승인된 clamp |
| 1280 | 한 줄·오른쪽 버튼 | 82px 한 줄·실행 64px | 버튼 겹침·화면 잘림 없음 |
| 포커스·조작 | 문구와 주황 막대, 클립·붙여넣기·연습 | 5px 막대, 클릭 영역 44px 이상, 글자/아이콘 간격 차이 | 세부 계약의 lucide·44px 및 공용 검색 유지 |
| 본문 | 상위 시안에 HM-2 포함 | TODAY, RESUME, CHANNELS 등 기존 순서·구분선 유지 | HM-1 범위 |

### 인계

- 자체 diff에서 유일 호출부·사전·이벤트 해제·취소/업로드 소유권·미확정 차단·본문 보존과 변경된 단언을 대조했다. `git diff --check` 0. step/HM-1, tracked 18개 수정·신규 로컬 명세와 진행 2개, staged 없음. 별개 HOME_입력중심_* 3개와 ignored 문서/증거 제외.
- 미실행은 전체 회귀, 실제 계정/서버·DB, OS 실기기 IME(Chromium 합성 이벤트로만 검증), 배포, 커밋·push·PR·CI·리뷰 대기·결과 파일 작성, HM-2/3. 시니어 범위 종료.
- 다음은 사용자 지시를 받은 주니어 4단계(중간 step 끝). 위 인계 파일만 검토하고 전체 회귀 한 번, 결과·진행·인수인계 정리, 해당 단계에서 게시 승인 시 커밋·push·main PR과 pr-wait.sh로 최신 CI·리뷰 판정까지. 단순 결함은 수정·재검증, 계약 변경·광범위 수정·경합·트랜잭션·보안 판단은 시니어 3/3-P로 인계. 사용자 머지 전 HM-2 착수 금지.

## 2026-12-27 주니어 4단계 마무리 (중간 step 끝)

- 선행 조건 확인: PR #193 MERGED(`252012b6`), `step/HM-1` 시니어 변경 18개 + 신규 문서 2개 대조 완료, `git diff --check` 0. 기존 `HOME_입력중심_*` 3개 미수정·미스테이징.
- 전체 회귀(제품 코드 무수정): `npm test` 682 pass · 5 skipped · 0 fail(687건), `npx playwright test --reporter=list` **1,891 passed (3.2m), 0 failed, 0 skipped**. Kotlin은 서버 무변경으로 미실행.
- Git·PR·CI·리뷰: `step/HM-1` 커밋 `86f9a7fa` push → [PR #194](https://github.com/choise-hun/doloop/pull/194)(`full-e2e` 라벨). [CI run 52096880140](https://github.com/choise-hun/doloop/actions/runs/52096880140) 20/20 통과(Kotlin 1건 skipped, 라벨 부여로 자동 취소된 run `52096878678` 제외 실패 0). `chatgpt-codex-connector[bot]` 코드 리뷰 지적 0건, 미해결 스레드 0건.
- 문서 정리: [결과/HM-1.md](결과/HM-1.md) 작성, 이 파일 및 `인수인계_메모.md` 갱신.
- 다음 단계: 사용자 PR #194 머지 확인 및 `main` 안전 동기화(`git pull --ff-only`) 후 **HM-2(본문: RECENT·WEEKLY·내 연습 곡·코드 진행·최근 노트·FEED 박스) 세부 명세(Q1~Q4 및 P5~P7 확인) 작성**([HM_구현명세.md](명세/HM_구현명세.md) §3.2·[HM-1_구현명세.md](명세/HM-1_구현명세.md) §2). 사용자 Q1~Q13·F1~F5 UX 판정 대기.
