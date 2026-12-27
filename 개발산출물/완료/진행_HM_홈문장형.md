# HM 홈 문장형 진행

2026-12-27 · HM-1 PR #194 main 머지 확인 · HM-2 PR #195 main 머지 확인([HM-2 결과](../결과/HM-2.md)) · HM-3 PR #196 CI/리뷰 통과 및 HM 전체 마감([HM-3 결과](../결과/HM-3.md)). [원안](../명세/HM_구현명세.md) · [시안](../명세/HM_시안.html) · [HM-1 계약](../명세/HM-1_구현명세.md) · [HM-1 결과](../결과/HM-1.md) · [HM-2 계약](../명세/HM-2_구현명세.md) · [HM-3 계약](../명세/HM-3_구현명세.md)

목표는 HOME 진입 즉시 링크·파일·글을 입력할 수 있게 하면서 기존 분류·저장·계정 격리를 유지하는 것이다. HM-1·HM-2·HM-3 전 단계 구현·검증·PR 검증을 마쳤으며, 본 파일은 `완료/`로 이동했다. 다음은 사용자의 PR #196 머지 및 Q1~Q13·F1~F5 UX 판정(별도 대기)이다.

## HM-1 당시 기준과 재개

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

## 2026-12-27 시니어 HM-2 명세 및 계약 작성

- 현재 재개 기준은 [HM-2 세부 명세](명세/HM-2_구현명세.md)다. 위 HM-1 머지 대기와 인수인계 메모의 같은 표기는 당시 기록이다. `gh pr view 194 --json state,baseRefName,mergeCommit,mergedAt,url`에서 [#194](https://github.com/choise-hun/doloop/pull/194) MERGED, main, 2026-12-27T10:54:35Z, `528a1a74606746cd22cf1642a0b77186790ca09d` 확인.
- 최초 `git status -sb -uall`은 step/HM-1 c3aaaf73에 HOME_입력중심_* 미추적 3개만 있었다. `git fetch origin main`, `git merge-base --is-ancestor 528a1a74 origin/main`, `git merge-base --is-ancestor main origin/main`, `git switch main`, `git pull --ff-only` 성공. main 252012b6 → 528a1a74, 단일 worktree. 별도 스테이징·게시 없음.
- AGENTS.md, 협업·문서 운영, 인수인계, 상위 §3.2와 HM-1 §2, 시안 소스, 계획 119·124·127행, 인증·캐시·세션·상세·FEED·CSS·테스트를 정적 대조했다. 신규 명세에 대상 파일·계약·상태·배치·실패·B01–B11을 작성하고 이 파일의 상태·재개 순서를 갱신했다. 계획 문구는 변경안만 명세 §5에 남겼다.
- Q1/P6 주간 PRACTICE 수치 접근 소실, Q2/P6 FEED 모두 탭의 로그인·권한·기능 이전 확인 전 제거 보류, Q3/P5 84일 내 보유 곡의 날짜·수정순 근사, Q4/P7 WEEKLY 숫자만 96px 예외. 설정 저장은 제외. P8 HOME 한정 notes/docs 배열 검증 선택 인자 및 P9 빈 회원 분류 숨김·게스트 전체형은 승인할 보정안이다. 정확한 연주 시각 순서가 필수면 Q3 변경만 보류한다.
- 이번에는 명세와 진행 파일만 작성했다. 소스·테스트·계획·인수인계·결과 파일 수정, 빌드·테스트·앱 조작·캡처·FEED 실증·게시·배포·HM-3은 미실행이다. 기존 UX 판정 대기 유지.

### HM-2 구현 재개 순서 (승인 후, 시니어)

1. 명세 §1 보정과 구현 승인 범위 확인. main과 작업 트리 재확인 후 기존 두 문서를 보존하여 step/HM-2로 분기한다. 미추적 시안 3개는 혼입하지 않는다. main이 달라졌으면 앵커와 계약 차이를 먼저 대조한다.
2. §6 배치 약속 기록 → §5 FEED 기존 경로 직접 확인 → §7 타깃 spec Red → 승인 범위 구현 → 빌드·산출물·타깃 Green → 로컬 직접 조작과 4폭 캡처 검토. 3000 포트와 dist 출처 확인. FEED 이전 증거가 없으면 추천 경로와 계획 두 행 제거·수정 보류.
3. 다음 명령은 **구현용이며 아직 실행하지 않았다**. 전체 Node를 포함하는 RemoteBuild verify와 전체 회귀는 시니어 범위 밖이다.

~~~sh
npm run build
node --test test/{r0_core,r1_home,r1_settings_notes,design_rules,i18n,rz2_deploy}.test.js
npm run test:e2e -- test/e2e/{home-streak,home-states,home-recent-take,home-category,home-linked-note,progressions,i18n-lang,community,cm-ui,av2-community,lb3-pinned,notes-workspace}.spec.js test/e2e/layout/{home,dcr-home,dcr-lines,dcr-double-lines,dcr-text200,ui-polish,playlist-links}.spec.js
LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/home.spec.js
~~~

4. 파일별 의미·로직·문구 차이, Red·Green·종료 코드·증거·시안 대조·미실행·사용자 판정 여부를 기록하고 자체 diff 검토 후 주니어 4단계 시작 멘트로 끝낸다. 다음 단계 게시 권한은 별도다.

## 2026-12-27 시니어 HM-2 구현

- Q1–Q4, P5–P9 승인. main·원격 528a1a74 동일, 단일 worktree, step/HM-2 생성. 기존 명세·진행 내용과 HOME_입력중심_* 3개 보존.
- 배치 약속(구현 전) — HM-1 homeActions:center-y, homeEntry:center-y@1000 유지. 전체형 입력 → RECENT → WEEKLY → 곡·분류 → 코드 → 노트 → 활성 FEED. 390·768 등 999 이하 1열 44px, 1150·1280 등 1000 이상 상하 1:1 간격 64px, homeSummary:top,bottom@1000 오차 1px 이하, 하단 시작선 일치. 중간 1px 선 위/아래 40/36 또는 48/44, FEED 양끝 일치. homeChannels·homeTools 제거. 세 목록 성공 0건 회원만 입력 → 전폭 큰 코드 → 활성 FEED. 꺼지면 박스와 간격 없음.

### 실행 순서와 수정 근거

- 포트 3000에 기존 리스너 없음. 변경 전 소스에서 `npx vite build` 후 Playwright의 로컬 node server.js + mockApp 합성 데이터로 FEED부터 검사했다. 로그는 `/tmp/hm2/`, 최종 증거는 `test-results/hm2-528a1a74/`(Git 제외)다.
- B08 관문 — `bash /tmp/hm2/gate.sh`. 첫 실행 17 통과·2 실패. FEED에는 monthly와 showcase 사이에 posts가 있다. 이 줄을 포함한 순서·following 공백과 추천 실패 후 재시도·로그 탭 왕복까지 수정 후 20 통과(0, gate2). 네 추천, 카드 닫기·포커스, 무료 복제 0·PRO 1, 단곡 a/b/r, 참조, A→B 지연을 확인한 뒤 HOME 호출과 계획 문구 변경.
- Red — `npm run test:e2e -- test/e2e/layout/home.spec.js test/e2e/home-states.spec.js test/e2e/home-recent-take.spec.js -g HM2 --timeout=8500` 종료 1, 8 실패(red2). 처음의 복수 retry 선택 오류는 근거에서 빼고 구역별로 다시 검사. 기존 홈은 세 목록 성공 후에도 전체형, 배열 누락 시 노트 복구 없음, 달력 전 첫 곡·3행 선노출, TODAY가 먼저 나옴. 새 계약 8건 모두 구현 후 통과.
- 중간 수정 — DR-12가 찾아낸 HomeLoad.preview 공유 스타일 복원. 기존 ±5·ON AIR·범위 대기를 시간 이벤트·재생·FEED·코드 검사로 이전. 첫 19파일 실행은 532 통과·5 실패(all2). RECENT 링크와 재생 줄 48px 겹침은 표지 높이만 확장해 해소. 공용 main의 16px gap 중복, 200% 요일 넘침은 본문 묶음과 줄바꿈으로 해소. 잘못된 프로필 mock에 uid 복구, Drive는 GSI 스크립트 대역 사용, CSP에서 평가 문자열 대신 expect.poll 사용. 중간 594 통과 후 시안 대조로 WEEKLY 이름 위치 추가 Red 1건(labelred), 숫자 옆 이름과 단위로 정정 후 표준 빌드부터 재검사.
- 빌드 — 위 `npm run build`(tsc --noEmit + Vite) 종료 0. dist/index.html 1902 B, assets/index-C-5_ZIaZ.js 1683364 B, assets/index-DDpTwPAg.css 249008 B. 두 파일 모두 weeklyNumber 포함, 3147 로컬 응답과 바이트 일치. 해시는 artifacts.log. Vite CJS deprecation, config.js 비모듈, 500kB 초과 경고. 전체 Node를 포함하는 RemoteBuild verify는 시니어 범위에서 제외.
- B11 — 위 Node 6개 파일 50 통과·0 실패·0 skip(0, nodefinal). 사전 대칭·빈 번역·미사용, CSS 참조·토큰, 앱 진입 및 제거 대상, DR-6 반례 포함.

### 변경 파일과 계약 차이

기준은 `528a1a74`. F는 frontend/src, E는 test/e2e. 신규 명세는 착수 전부터 있던 `개발산출물/명세/HM-2_구현명세.md` 원문이며 본문은 수정하지 않았다. 이 진행 파일에 승인 및 증거·인계를 추가했다.

| 파일 | 변경한 의미·로직·문구 |
|---|---|
| F/pages/HomePage.tsx | B01–B07. HM-1 폼·대화상자·분류·가져오기 유지. 세 목록 성공 0건 회원만 전폭 코드와 활성 배너. 게스트 로컬 첫 곡·로그인 안내. 목록과 달력의 최근 84일 유효 보유 곡 첫 행, 없거나 최초 달력 실패 시 첫 곡, 재조회 중 기존 보유 선택 유지. 제목·표지·쿼리·메모·목록 제외·캐시 일원화. 상세 id와 배열 검증, 첫 유효 세션 ×반복·시각과 곡 전체 최신 녹음. uid·세대 캐시 보호, 키 왕복 버전 갱신, 날짜별 달력 배열 검사. Transport를 곡·take별 분리, 이탈 시 정지·abort·blob 해제, 클릭 전 무요청·선만, 진행률·종료·실패 복구. RECENT hq720 → mqdefault → photoOff. WEEKLY 오늘 분과 연속일, 7요일·aria·연습량·오늘 밑줄, older 날짜 키, 구역별 retry. 선택 제외 4곡과 분류, 전체 범위 진행 한 개·미리 듣기·랜덤·연주, AI/문서 최신 한 개, 배너 전체 링크. TODAY·RESUME·도전·/7·±5·CHANNELS·7모드·취향/범위·BANK·ON AIR·OUT·홈 추천과 전용 통계·조회·구독 제거. PRACTICE 주간 수치 노출 종료, 기록 수집 유지 |
| F/pages/HomePage.module.css | 1:1·단일 열, 중간 선, 제목·표지·재생·숫자·요일·행·분류 한 줄과 줄바꿈·패드·FEED·키보드 초점. 기존 입력·모달 유지. 목록·노트만 흑백과 hover 복원 |
| F/lib/apiClient.ts | notes.list 두 번째, noteWorkspace.listNoteDocs 세 번째 선택 인자 strict. HOME만 true로 누락·비배열 거부, 기존 호출 기본 동작 그대로 |
| F/lib/homeMetrics.mts | HOME 전용 주간 날짜·미터·공유 계산 삭제 |
| F/styles/tokens.css | --feed-block 기본 #1D1D1F, 자동·명시 다크 #202226 |
| F/components/community/CurationRows.tsx, Community.module.css | variant community로 한정, home 전용 반환·경고·discover 스타일 제거. FEED·모달 링크 스타일과 기존 curation/home API 유지 |
| F/lib/i18n/{ko,en,ja}.mts | 세부 명세 §6 번역 그대로 home.songsTitle, progTitle, noteTitle, linkResume, linkLog, linkAll, dayUnit, dayUnitOne, weekAria, noPracticeDays, invalidList 각 11개 추가. 아래 미사용 30개씩 제거 |
| 계획/앱_명세.md | 119행 홈·플레이어 탐색의 → FEED 모두 탭·플레이어 탐색의, 124행 이번 달 것이 아직 없으면 홈은 → 이번 달 것이 아직 없으면 FEED 모두 탭은. 월 대체 정책 유지 |
| test/design_rules.test.js, test/r1_home.test.js, test/r1_settings_notes.test.js | 단독 .weeklyNumber 한 곳·파일·값·목록 반례와 기존 .phrase, H3/H6·OUT 제거·설정 보존. 사라진 지표 단위 검사만 제거 |
| E/support/mock-app.js | 노트 목록을 쓰는 정상 상태 docs 배열과 요청 ID별 상세. 명시 routes 우선 |
| E/home-states.spec.js, home-recent-take.spec.js, home-streak.spec.js | B01–B06 지연/누락/500/재시도, 경계·목록 제외, 계정 전환·저장 거부·상세 불일치/404, URL·Drive·play·peaks 역순 성공/실패와 해제, 자정 동일·신규·다른 곡·빈 take, 표지 오류/120/121, 초 경계·미래 제외·older. B07 노트 혼합·부분 실패 |
| E/home-category.spec.js, progressions.spec.js, i18n-lang.spec.js | 0곡 노트 회원 C4a, P11/P12 전체 시드·랜덤과 서버 1개, 첫 화면 축약 확정 대기 |
| E/community.spec.js, cm-ui.spec.js, av2-community.spec.js, lb3-pinned.spec.js | B08 HOME 전용 모양 검사 교체, 배너·게스트·잘못된 프로필·복구·추천·폴더·빠른 담기·고정·시트 경합을 FEED에서 검사 |
| E/layout/home.spec.js, dcr-home.spec.js, ui-polish.spec.js | B09 전체·축약·구역 순서·정렬·간격·표지·테마·Enter와 포커스, 제거 영역·요청 0, 입력 회귀·스위치 |
| E/layout/dcr-lines.spec.js, dcr-double-lines.spec.js, dcr-text200.spec.js | B10 실제 곡 행과 선, 320·374·375·390·768·820·999·1000·1150·1280 × ko/en/ja × light/dark × 100/200%, 999+1과 1000+1의 자릿수 경계·요일·44px·넘침 |

제거 키는 discover.title과 home 아래 scopeReference, scopeAnalysis, scopeAll, tasteFrequentPattern, tasteMostMove, dcr.songs, dcr.notes, dcr.weekMinutes, dcr.weekUnderMinute, dcr.weekNotes, dcr.weekShares, dcr.week, dcr.takes, titleChordModes, tagContinue, titleTasteProgressions, ariaProgScope, emptyScopeProg, btnGoAddProg, badgeTaste, progCount, noOverlapProg, tasteSummaryCount, tasteSummaryEmpty, topKeyPrefix, btnViewTasteStats, footerPractice, footerNotes, communityLink이다. 공용 mode·streakChallenge·dcr.together 유지.

- 로컬 예외 — .team_docs/rules/frontend-design.md는 ~/config/redo/docs/rules/frontend-design.md 링크다. HM-1 등 기존 편집을 보존하고 HM-2 예외 한 행만 삽입했다. 해당 행을 제외한 바이트가 /tmp/hm2/design.before와 동일하다. 전역 FONT_STEPS 무변경, config와 로컬 규칙 강제 추가·게시 금지.

### 로컬 직접 조작과 시안 대조

`HOST=127.0.0.1 PORT=3147 node server.js`에서 같은 dist로 `node test-results/hm2-528a1a74/direct.cjs`, `probe.cjs`, `compare.cjs` 각각 종료 0. 합성 계정과 로컬 API 대역이며 외부 썸네일은 빈 응답이다. 실사용자 데이터 변경 없음. 네 폭에서 Chromium 오디오 요소로 합성 무음 WAV 재생 시간 증가와 일시정지, 분류 열기·Esc, 랜덤과 패드 클릭 확인. 1280에서 각 링크 클릭과 뒤로가기, FEED 배너 Enter → 폴더 열기·닫기 → 이달의 곡 빠른 담기 → 성공과 복귀. 추가로 회원·게스트 FEED off 링크·요청 0과 직접 경로 복귀, 영문 복수, Tab 순서와 접근 이름, 로그아웃 후 같은 uid 재로그인 시 이전 목록 성공·실패 폐기 확인.

| 요소 | 시안 | 구현에서 관찰한 내용 | 차이·근거 |
|---|---|---|---|
| 입력과 2단 | 문장과 4px 밑선, 넓은 폭 반반 | 390·768 한 열, 1150·1280 상하 1:1과 64px 간격, 중간 선과 FEED 양끝 일치 | HM-1 입력 동작과 §6 경계 유지 |
| RECENT | 컬러 일러스트·예시 파형 | 120×90 / 264×최소 165, 한 번 눌러 선택 곡 practice.html?v=abcdefghij2&t=30&a=12&b=48&r=0.75 이동, 재생 버튼 분리 | §3에 따라 사진 실패 아이콘, 재생 전 선만 노출. 120/121과 실패 단계는 별도 합성 이미지 검증 |
| WEEKLY | 두 숫자 옆 이름·단위, 요일 밑줄 | 25분·3일, 금토일 진하게, 일요일 주황 밑줄. 한 번 눌러 log.html 이동 | 합성 날짜·연습량 사용, 좁은 화면 고정 탭 뒤는 weekly-390/768.png 추가 확인 |
| 곡·분류 | 나머지 4행 아래 분류 | 5곡 중 2번째 제외, 1·3·4·5번째 순서, 분류와 설정 가로 배치 | 합성 분류 1개, 실제 설정 아이콘 유지 |
| 코드·노트 | 코드 버튼·랜덤·연주와 노트 하나 | key·제목·출처·코드 문자열 링크와 패드, chords.html#prog 이동, 노트 한 번 눌러 note.html?id=… 이동 | §4의 두 연주 링크와 §6의 모두 보기 → 적용. HTML 예시는 전체 노트 → |
| FEED | 마지막 검정 박스 | 전체 링크 1개. Enter 뒤 빠른 담기와 곡 추가 각 1회, POST 1건 a=38 b=55 rate=0.75 | 추천은 FEED 모두 탭에 유지 |

같은 폭 쌍은 `test-results/hm2-528a1a74/compare.html`과 같은 폴더의 design-{390,768,1150,1280}.png / direct-{390,768,1150,1280}.png. 원본 시안 파일 무수정. Q1–Q13·F1–F5 UX 판정은 사용자 대기이며 명세 보정 승인과 구별한다.

### 최종 검증과 주니어 4단계 인계

- B01–B11 타깃 통과. 위 19개 파일 명령에 PW_WORKERS=10을 지정한 최종 E2E 594 통과·실패 및 건너뜀 0(종료 0, 2.3분, targets.log). LAYOUT_SHOTS=1 캡처 재실행 51 통과(종료 0, 41.9초, shots.log). 중복이므로 합산하지 않는다.
- 표준 HOME 캡처 25장을 같은 증거 폴더에 복사하고 기존 layout-shots의 HOME 캡처를 복원했다. review.png에서 390 긴 곡명 말줄임과 녹음 재생 줄 분리, 768 한 열의 곡·분류와 코드 순서, 1150 양 열의 시작선과 구분선, 1280 다크의 FEED 폭과 대비를 확인했다. 3147 검증 서버 종료.
- layout.log의 userData 검사 실패는 네 폭 모두 0. 390·768·1150·1280 순으로 경고 18·19·15·15건. G7b 하단 테마 버튼 높이 27px, G8 글자 크기·자간 등은 남아 있다. 실행 환경 NO_COLOR/FORCE_COLOR 경고도 있었다.
- 자체 diff 검토 및 git diff --check 통과. 추적 변경 32개(프론트 10·테스트 20·계획과 진행 각 1), 스테이징 없음. 주니어는 위 목록과 미추적 HM-2 세부 명세 원문을 대조한다. HOME_입력중심_* 3개·기타 사용자 변경·외부 config·로컬 증거는 제외한다.
- 실계정·실기기, 전체 회귀, 결과 파일, 커밋·push·PR·CI·리뷰·배포, HM-3 미실행. 서버·DB 변경 없음. 사용자 지시로 주니어 4단계를 시작할 때 중간 step 전체 회귀 1회와 문서 마감, 승인 범위의 게시 및 pr-wait.sh로 최신 CI·리뷰 판정까지 진행한다. 사용자 UX 판정은 별도로 남긴다.

## 2026-12-27 주니어 4단계 마무리 — HM-2 (중간 step 끝)

- 선행 조건 확인: `step/HM-2` HEAD `528a1a74`(PR #194 머지), 시니어 인계 추적 파일 32개 + 미추적 `HM-2_구현명세.md` 원문 대조 완료, `git diff --check` 0. 기존 `HOME_입력중심_*` 3개 미수정·미스테이징.
- 전체 회귀(제품 코드 무수정): `npm test` 681 pass · 5 skipped · 0 fail(686건). `npx playwright test --reporter=list` 1,917 passed · 5 failed → HM-2 구조 변경에 따른 `test/e2e/xss.spec.js` E1 기대값 갱신 후 `npm run test:e2e:smoke` 103/103 통과, 무관한 병렬 부하성 4건(`chords_nps.spec.js:127`, `instrument-practice.spec.js:102·686`, `score-practice.spec.js:875`) 개별 재실행 모두 통과. Kotlin은 서버 무변경으로 미실행.
- Git·PR·CI·리뷰: `step/HM-2` 커밋 `f487672d` push → [PR #195](https://github.com/choise-hun/doloop/pull/195)(`full-e2e` 라벨). [CI run 52102609851](https://github.com/choise-hun/doloop/actions/runs/52102609851) 20/20 통과(Kotlin 1건 skipped, 라벨 부여로 자동 취소된 run `52102609761` 제외 실패 0). `chatgpt-codex-connector[bot]` 코드 리뷰 지적 0건, 미해결 스레드 0건.
- 문서 정리: [결과/HM-2.md](결과/HM-2.md) 작성, 이 파일 및 `인수인계_메모.md` 갱신.
- 다음 단계: 사용자 PR #195 머지 확인 및 `main` 안전 동기화(`git pull --ff-only`) 후 **HM-3(설정 "이번 주 기록"·막대그래프) 명세 및 계약 작성**([HM_구현명세.md](명세/HM_구현명세.md) §3.3). 사용자 Q1~Q13·F1~F5 UX 판정 별도 대기.

## 2026-12-27 시니어 HM-3 명세 및 계약 작성

- `gh pr view 195 --json state,mergedAt,mergeCommit,baseRefName,url` → [#195](https://github.com/choise-hun/doloop/pull/195) MERGED, main, 2026-12-27T11:56:17Z, `1cdc7e202ec76a9b0d9f3da6c978e0e71a6beaef`. 인수인계의 머지 대기는 당시 기록이다.
- 최초 `git status -sb`은 step/HM-2 176f0eb8, 미추적 HOME_입력중심_* 3개만 있었다. `git switch main` → `git pull --ff-only` 성공(528a1a74 → 1cdc7e20), `git merge-base --is-ancestor 1cdc7e20 HEAD` 성공. 단일 worktree. 사용자 파일은 수정·스테이징 대상에서 제외한다.
- [HM-3 계약](명세/HM-3_구현명세.md)에 상위 §3.3·시안·HM-1:35·HM-2와 실제 저장소·설정·HOME·서버 DTO·사전·검사의 대조, P10–P15, 배치·상호작용·문구·W01–W07을 작성했다. 이 파일은 현황·과거 기록 구분·재개 순서만 갱신했다.
- 승인 시 확인할 보완은 P10의 저장 결과 확인과 실패 문구, 기존 DOM과 테스트 변경에 따른 시니어 구현 배정이다. 기존 디자인과 HM-2 승인 사항은 유지한다. Q1–Q13·F1–F5 사용자 UX 판정은 별도 대기다.
- 문서 작업만 수행했다. 소스·테스트 편집, 빌드·검사 실행, 앱·계산 스타일·캡처, 결과·인수인계 갱신, 커밋·push·PR·머지·배포는 하지 않았다.

### HM-3 구현 재개 순서 (승인 후, 시니어)

1. AGENTS.md와 최신 계약·프론트 규칙을 읽고 승인 범위, 브랜치·worktree·diff·미추적 파일을 확인한다. #195와 동기화는 위에서 확인했다. 기준이 달라졌으면 차이를 대조한다. 두 문서를 그대로 보존해 step/HM-3로 분기하고 HOME_입력중심_* 3개를 건드리지 않는다.
2. 명세 §5 배치 표를 이곳에 구현 전 기록한다. 3000 포트 소유와 dist 출처 확인 후 W01–W07 대상 spec부터 작성한다. 기존 제품으로 필요한 경우 `npx vite build` 후 아래 타깃에서 신규 단언 실패와 기존 통과를 구분한다. 해시·저장·그래프별 Red 근거를 남긴 뒤 §2–5만 구현한다.
3. 아래는 **다음 구현 세션용 명령**이다. 변경 후 표준 빌드와 dist/index.html 및 연결 JS·CSS의 새 키·규칙을 확인한다. 타깃 Green과 기존 동작을 확인한다. 전체 Node가 포함된 RemoteBuild verify와 전체 E2E는 시니어 범위에서 제외한다.

~~~sh
npm run build
node --test test/{settings_registry,r0_core,r1_home,r1_settings_notes,security,i18n,design_rules,rz2_deploy}.test.js
npm run test:e2e -- test/e2e/{home-streak,home-states,i18n-lang,theme-footer}.spec.js test/e2e/layout/{settings,home,dcr-text200,ui-polish}.spec.js
LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/{settings,home}.spec.js -g HM3
~~~

4. 새 캡처 대상에 HM3 이름을 붙인다. 로컬 앱·합성 데이터로 설정 펼침 → 막대 선택 → HOME → 새로고침 → 뒤로 가기 → 글자 복원과 실패 재시도를 직접 조작한다. 390·768·1150·1280px 설정과 HOME 양 모드를 캡처하고 같은 폭 시안과 비교한다. 실제 복원·합성 이벤트·미확인 구분, 증거 경로·명령·종료 코드·변경 파일별 의미/로직/문구·미실행·사용자 판정 상태를 기록한다.
5. 자체 diff·git status·diff --check 검토와 범위 내 수정·재검증 후 주니어 4단계 시작 멘트로 끝낸다. HM 마지막 중간 step의 전체 회귀 1회·결과 파일·인수인계·진행 마감·게시·CI/리뷰는 승인된 주니어 4단계에서만 한다. 머지는 사용자 몫이다.

## 2026-12-27 시니어 HM-3 구현

P10·시니어 직접 구현 승인. main=origin/main=원격 1cdc7e20, 단일 worktree에서 step/HM-3 생성. 기존 진행 변경과 미추적 명세·HOME_입력중심_* 보존. 3000 리스너 없음.

### 구현 전 배치 약속 (§5)

| 상태 | 두 모드 공통 계약 | bars |
|---|---|---|
| 회원 달력 성공 | 오늘 분은 초/60 내림, 정확한 연속일만 수치. 미래 날짜 제외 | 미연습 0 → 4%, 연습 1–1199초 1 → 34%, 1200–2399초 2 → 67%, 2400초 이상 3 → 100% |
| 게스트 | 기기 곡 날짜로 연습 여부와 연속일을 계산하고 오늘 분은 — | 날짜만 있으면 기존 count 1, 없으면 0. 초를 추정하거나 회원 조회하지 않는다 |
| 달력 대기·실패 | 숫자 둘 다 —, 요일·오늘 속성 유지, practiced/count 속성 생략. 실패 시 calendar.retry | 그래프 자리와 요일만 유지, 채움 없음. 4%나 오늘 주황 막대로 미확정을 0으로 표현하지 않는다 |
| older만 대기·실패 | 오늘 분·요일 유지, 연속일 —, 실패 시 older.retry | 확정한 일별 막대 유지 |
| 곡·노트·문서 모두 성공 0건 회원 | 기존 compact에서 WEEKLY 전체 없음. 일부 실패·노트만·게스트는 전체형 | 숨김 중 선호값 보존 |

| 화면 | 390·768 등 ≤999px | 1150·1280 등 ≥1000px | 정렬·검사 |
|---|---|---|---|
| 설정 | 설명 다음 선택 쌍, 공간 부족 시 쌍 전체 다음 줄 | 같은 기존 행, 가용폭 기준 줄바꿈 허용 | appearanceDisclosure:left,right 및 col·secs 유지. 두 버튼 상하단 차 ≤1px, 각 높이 ≥44px |
| HOME 전체형 | RECENT 다음 WEEKLY, 한 열 간격 44px. 그래프 112px | 1:1 간격 64px, 그래프 96px | homeSummary:top,bottom@1000 차 ≤1px. 숫자 줄 아래 32px. 기존 구분선·하단·입력 그룹 유지 |
| HOME 축약형 | 입력 → 큰 코드 → 활성 FEED | 같은 순서, 전폭 | 숨은 그래프 여백·정렬 구성원 없음 |

### Red

기존 HM-2 dist(index-C-5_ZIaZ.js, index-DDpTwPAg.css)에서 node --test test/settings_registry.test.js 종료 1(기존 2 통과, W01 순서 weekView 누락), npx playwright test test/e2e/{home-streak,i18n-lang,layout/settings,layout/dcr-text200}.spec.js -g 'ST1-02|HM3 W02|HM3 W03 exact|HM3 W04|B05 연습 초와 요일 1200|HM3 W05|HM3 W06 localized appearance and weekly ko|HM3 W07 ko light|H04 연속일 경계 오늘 포함 83일' 종료 1. H04 통과, ST1 누락·#weekView 초점·pressed 0개(저장 초기화/읽기 거부)·bars 속성 없음·small 0개·제목 없음·버튼 0개로 8 실패. /tmp/hm3/red-node, red.

### 파일별 변경과 자체 검토

- frontend/src/lib/security.ts — ULPStorageKey에 ulp:week-view 한 개 추가. raw·인증·이관 그대로.
- frontend/src/lib/weekView.ts (신규) — WeekView, getWeekView, setWeekView export. 원문 bars 외에는 letters로 읽고 저장소를 정리하지 않는다. bars 쓰기 또는 빈 값으로 삭제 요청 후 원문 bars/null 일치만 true. 예외·불일치 false. uid·연습 정보 저장 없음.
- frontend/src/lib/settingsRegistry.mts — appearanceLanguage의 screen → weekView → language, 고정/항상 노출, 제목 settings.secWeekView, 별칭 hWeekView. 기존 요약·해시 처리 재사용.
- frontend/src/pages/SettingsPage.tsx — 같은 순서의 section·h2·설명·그룹·두 버튼. 단일 pressed, 재클릭 유지, 확인 성공 후 선택·오류 해제. 실패 시 직전 선택과 초점을 유지하고 role=status로 안내한다. 확인 불가 시 실제 쓰기는 됐을 수도 있어 자동 원복하지 않는다. 오류 중 재선택은 다시 확인한다. 첫 렌더와 persisted 복원에서 읽고 복원 시 오류 해제·리스너 정리.
- frontend/src/pages/SettingsPage.module.css — 320px 200% 영문 선택 쌍 307px/가용 288px, 요약 20px 고정 행간 초과를 실측했다. 새 버튼만 최소폭·줄바꿈 허용, 화면·언어 요약 자식에만 상대 행간과 20px 하한 적용.
- frontend/src/pages/HomePage.tsx — Dashboard 최초·persisted 복원 읽기와 정리. streakDays에 모드, bars만 장식 i와 small 추가. 기존 날짜·오늘·연습 여부·단계·시간 계산, 접근 이름, 링크, 재시도, compact 조건 유지.
- frontend/src/pages/HomePage.module.css — 막대 전용 7열·간격 10/8px, 위 32px, 높이 112/96px. count별 4/34/67/100%, 미확정 0px, 확정 오늘 orange-vivid 우선·연습 ink·나머지 surface3. 14px/1.2 요일 muted 또는 ink 700. subgrid로 확대 영문 행 높이 공유, 미지원 환경은 열별 grid. 1000px 200% 숫자와 단위의 글자 영역 2px 겹침 및 영문 연속일 겹침에 양 모드 숫자 내부 줄 간격 max(10px, .4em) 적용(기본 10px). 숫자 축소·글자 모드 밑줄 유지.
- 사전별 추가 문구는 아래 순서대로 settings.secWeekView, weekViewDesc, weekViewLetters, weekViewBars, weekViewUnconfirmed(모두 settings 하위)다. 기존 HOME 번역 유지.
  - frontend/src/lib/i18n/ko.mts — 이번 주 기록 / 홈의 WEEKLY에 보이는 모양이에요. / 요일 글자 / 막대그래프 / 설정이 저장됐는지 확인할 수 없어요. 다시 선택해 주세요.
  - frontend/src/lib/i18n/en.mts — This week / How WEEKLY looks on Home. / Day letters / Bar chart / Couldn’t confirm the setting was saved. Please select it again.
  - frontend/src/lib/i18n/ja.mts — 今週の記録 / ホームのWEEKLYの表示です。 / 曜日 / 棒グラフ / 設定の保存を確認できませんでした。もう一度選んでください。
- test/settings_registry.test.js — W01 필드 전체·순서·두 해시.
- test/e2e/layout/settings.spec.js — W01–04·07 ST1 음성 검사·세 역할 DOM·해시 이력·키보드·변경 요청·오류/재시도·저장소 예외/무시·빈 문자열 삭제 오판·복원·캡처. 그룹 수 유지.
- test/e2e/home-streak.spec.js — W03·05 같은 context 저장 왕복, 타 계정/게스트 공유·context 분리, pageshow, B05 초 경계 8개 양 모드 비교·미래/loops·미확정/재시도·older·자정·A→B 달력 및 이전 기간 지연.
- test/e2e/home-states.spec.js — W05 게스트 날짜·축약 중 저장 유지·노트만/부분 실패에 막대 단언 추가.
- test/e2e/i18n-lang.spec.js — W06 세 언어 원문·요약 순서·언어 전환·양 모드 요일/접근 이름.
- test/e2e/layout/dcr-text200.spec.js — W07 9폭 × 3언어 × 2테마 × 2배율, 설정·HOME 각각 108조건. 버튼·열 표시, 터치/초점, 간격·선·실높이·색·긴 숫자·넘침·겹침. test/e2e/layout/home.spec.js — W07 4폭 양 모드·기록 링크·캡처.
- 개발산출물/진행_HM_홈문장형.md — 현재 단계·배치 약속·검증·인계. 기존 미추적 개발산출물/명세/HM-3_구현명세.md는 원본 유지, 승인 근거는 이번 요청. HOME_입력중심_* 3개 작업 전후 shasum 일치, 인계에서 제외.
- 자체 diff에서 저장 후 원문 비교·단일 선택·이벤트 정리·미확정 0 구별·권한/데이터 경계 및 CSS 범위를 확인했다. API·DB·전역 토큰·공통 검사·기존 글자 단언 변경 없음.

### Green 및 검증 이력

로그는 /tmp/hm3/ 아래. 위 재개 순서 3의 명령 사용(E2E --reporter=list).
- npm run build 종료 0. 최종 build4의 dist/index.html 1902 B, 연결 assets/index-BHPBp6gw.js 1686061 B, assets/index-SEL36YfW.css 250238 B. bash /tmp/hm3/check로 키·오류·data-week-view·weekBars 검사 및 3000 서버 3개 응답 cmp 일치(artifacts4). Vite CJS deprecation, config.js 비모듈, 500kB 초과 경고.
- Node 8파일 첫 실행 77/79(종료 1). 사전 생성 때 해시 설명까지 키로 들어간 오류를 I0-3·I0-6에서 발견해 삭제, 동일 명령 79/79(종료 0, node2). 최종 CSS 후 node --test test/{design_rules,rz2_deploy,r1_home}.test.js 26/26(0, node4).
- E2E 8파일 첫 실행 271/278(1, e2e). W02 브라우저 자체 즉시 초점과 앱 예약 초점을 분리하도록 경합 입력만 replaceState+hashchange로 조정, 실제 해시·이력 검사는 유지. W02 및 추가 W05 지연 달력 2/2(0, focus). W07 6건은 요약/버튼 보정 후 숫자 line-height 1에서 visible인 글꼴 여백까지 잘림으로 잡는 문제 확인(num.png). 가로 넘침과 실제 클리핑·텍스트 Range 교차를 검사한다. 기존 공통 가드는 그대로다. size·size3·size4(각 1)에서 영문 요일 높이와 숫자 줄 간격 보정까지 진행.
- 최종 npx playwright test test/e2e/layout/{settings,home,dcr-text200}.spec.js test/e2e/{home-streak,i18n-lang}.spec.js -g 'HM3|B09|B05|HM2 B10|ST2-08|ST1-01|E2E-L1' --fully-parallel --workers=6 --reporter=list 49/49(0, green). 최초 실패 7건 모두 포함. W04에 빈 문자열 잔존 단언 추가 후 npx playwright test test/e2e/layout/settings.spec.js -g 'HM3 W04' --reporter=list 1/1(0, null). 8파일 전체를 최종본에서 일괄 재실행하지 않았다.
- LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/{settings,home}.spec.js -g HM3 --reporter=list 11/11(0, shots). node server.js + node test-results/hm3/direct.cjs(0, direct.log). 처음 시안 캡처 두 번은 다중 요소 선택 오류로 중지, WEEKLY와 wkl을 포함하는 행으로 한정 후 전폭 통과. 로컬 Chromium·mockApp 합성 계정/API로 4폭 모두 설정 펼침 → 막대 탭 → 로고로 HOME → 새로고침 → 뒤로 → 글자 복원 → 저장 차단 안내 → 재시도 → 글자 → HOME → WEEKLY 탭 log.html. 실제 이력 이동 pageshow.persisted=false, true 분기는 합성 이벤트로 양 화면 확인. 실제 BFCache 적중 미확인. 검증 서버 종료.

### 4폭 대조와 주니어 인계

test-results/hm3/ (ignored) 아래 settings-폭, home-폭-letters/bars, error-폭, ref-폭-모드, review-폭 PNG. 시안 원본 수정 없이 브라우저에서 fr 폭만 맞춰 대조했다. 시안은 일요일·3일, 합성 앱은 토요일·4일, 앱의 제목과 행 라벨 반복은 §3 계약이다. 390은 선택 쌍이 설명 아래, 768은 오른쪽이며 두 폭 모두 RECENT 아래 WEEKLY와 112px 그래프. 1150·1280은 양 열 윗선·아랫선과 96px 그래프, 1280 다크에서 연습 막대는 밝고 오늘은 주황이다. 실패 문구와 직전 선택 유지 확인. 모바일 전체 페이지 캡처 중간에 고정 탭이 찍혀 있어 직접 스크롤·조작과 구분한다. 사용자 Q1–Q13·F1–F5 판정 별도 대기.

마감 종류 **중간 step 끝(HM 마지막)**. step/HM-3, HEAD 1cdc7e20, 미커밋·스테이징 없음. 위 제품 10개·테스트 7개·진행 파일 및 기존 HM-3 명세만 인계한다. 전체 Node를 포함하는 RemoteBuild verify, 전체 회귀, 실계정/실기기·Kotlin·DB, 결과 파일·인수인계 마감·커밋·push·PR·CI·리뷰·머지·배포 미실행. 주니어 4단계 시작 지시 후 전체 회귀 1회·문서 마감·승인된 게시와 최신 CI/리뷰 판정. 단순 결함은 수정·재검증, 계약 변경·광범위 수정·경합/트랜잭션/보안 판단은 시니어 3/3-P. 머지는 사용자 담당.

## 2026-12-27 주니어 4단계 마무리 — HM-3 (중간 step 끝, HM 마지막)

- 선행 조건 확인: `step/HM-3` HEAD `1cdc7e20`(PR #195 머지), 시니어 인계 제품 10개·테스트 7개·문서 2개 대조 완료, `git diff --check` 0. 기존 미추적 `HOME_입력중심_*` 3개 미수정·미스테이징 보존.
- 전체 회귀(제품·테스트 코드 무수정): `npm test` **682 pass · 5 skipped · 0 fail**(687건), `npx playwright test --reporter=list` **1,945 passed (3.7m), 0 failed, 0 skipped**. Kotlin은 서버·DB 무변경으로 미실행.
- Git·PR·CI·리뷰: `step/HM-3` 커밋 `c73d0fef` push → [PR #196](https://github.com/choise-hun/doloop/pull/196)(`full-e2e` 라벨). [CI run 52108561555](https://github.com/choise-hun/doloop/actions/runs/52108561555) 20/20 통과(Kotlin 1건 skipped, 라벨 부여로 자동 취소된 run `52108560346` 제외 실패 0). `chatgpt-codex-connector[bot]` 코드 리뷰 지적 0건, 미해결 스레드 0건.
- 문서 정리: [결과/HM-3.md](../결과/HM-3.md) 작성, 이 파일을 `개발산출물/완료/진행_HM_홈문장형.md`로 이동, `인수인계_메모.md` 현행화.
- 다음 단계: HM 대기능 전 Step 완료(다음 구현 작업 없음). 사용자 PR #196 머지 및 Q1~Q13·F1~F5 UX 판정(별도 대기).
