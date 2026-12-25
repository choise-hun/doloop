# DC 녹음 콘솔 디자인 이식 — 진행 파일

> **목표:** 첨부 시안의 디자인을 `PLAYER · PRACTICE · TRAILS · FEED · NOTES`에 옮긴다. 기존 기능은 지우지 않는다.
> **기준 문서:** [구현 명세](명세/DC_구현명세.md) · [시안 HTML](명세/DC_시안.html) · [첨부 이식 명세](명세/DC_이식명세_원본.md). 시안 두 파일은 고치지 않는다.
> **우선순위:** 사용자 지시와 아래 결정 → 첨부 시안 → 구현 명세 → 화면 계약 → 규칙 문서·테스트. 규칙이나 테스트에 맞추려고 시안을 바꾸지 않는다(명세 §1).

## 승인 기록 (2026-12-25, 사용자: "추천안 전부로 확정하고 토대 구현 시작해줘")

| 번호 | 확정 |
| --- | --- |
| Q1 | 시안은 클래스에 **적힌 값**이 기준이다(브라우저에서 지워져 보이는 모습이 아님) |
| Q2 | ▶가 첫 화면 아래에 걸려도 시안 배치 그대로 둔다 |
| Q3 | 첨부 표에 없는 다크 토큰 7개도 차가운 회색으로 바꾼다 |
| Q4 | 마디 구간 목록·프리셋별 대기를 서버에 저장한다. **API·DB 변경이라 별도 명세·별도 승인, DC-3 전에** |
| Q5 | 녹음 파형은 브라우저가 파일을 읽어 그린다. FEED는 재생을 누른 카드만 |
| Q6 | 시안에 없는 기존 기능은 명세 §7(K1~K20)의 자리로 옮긴다 |

2026-12-25 DC-2 시니어 지시와 후속 선택 `2a·2b로 분할`에 따라 이번 범위는 **DC-2a**다. DC-1 PR #169 머지 및 main 동기화 뒤 계약 §10.3을 먼저 작성했다. 시니어는 구현·타깃 검증·진행 기록까지만 한다.

## 단계 표

| 단계 | 범위 | 입력 | 끝난 것으로 보는 기준 | effort | 상태 |
| --- | --- | --- | --- | --- | --- |
| **DC-1** 토대 | 토큰, 공통 요소, 전역 틀 | 명세 §3·§4·§6.1 | 전 화면이 라이트·다크에서 깨지지 않고 구간 막대·건반·빗금이 보인다 | high | **완료, [PR #169](https://github.com/choise-hun/doloop/pull/169) 머지됨** — [결과](결과/DC-1.md) |
| **DC-2a** YOUTUBE | 머리·계기판·막대·조작줄, K1~5·K7 위치 | 명세 §4·§6.2·§6.7·§7, 화면 계약 §10.3 | 재생·속도·프리셋 이동·녹음 종료와 로컬 비교 | high | 4단계 완료, [PR #170](https://github.com/choise-hun/doloop/pull/170) 머지 대기 · [결과](결과/DC-2a.md) |
| **DC-2b** YOUTUBE | 구간·프리셋·녹음 시트, A·B 찍기, 테이크 줄, K6·K7 | 같은 명세와 계약, K7 결정 | 구간 찍기 → 프리셋 → 녹음 → 테이크를 시안대로 마친다 | high | 2a 머지 뒤 |
| **DC-S** 서버 저장 칸 | Q4 | 명세 §5.2 | 별도 명세 승인 | high | 명세 없음 |
| **DC-3** SCORES | 명세 §6.3, K8·K9 | 명세 §6.3, DC-S 결과 | 두 방식 모두 한 마디씩 따라간다 | high | 대기 |
| **DP-1** PRACTICE | 명세 §6.4 | 명세 §6.4 | 8탭과 CORE·PRO의 모든 선택지를 쓸 수 있다 | high | 대기 |
| **DP-2** TRAILS | 명세 §6.5, K11·K12 | 명세 §6.5 | 날짜 선택과 처음·최근 비교 | medium | 대기 |
| **DP-3** FEED | 명세 §6.5, K13~K15 | 명세 §6.5 | 담기·재생·공유·신고 | medium | 대기 |
| **DP-4** NOTES | 명세 §6.5, K16~K19 | 명세 §6.5 | 열기·이동·삭제·연습 모드 | high | 대기 |

## DC-1 구현 결과 (2026-12-25, Claude 시니어)

브랜치 `step/DC-1`(`main` `6a4c7887`에서 분기), [PR #169](https://github.com/choise-hun/doloop/pull/169). 서버·API·DB 변경 없음. 마감 검증·리뷰는 [결과/DC-1](결과/DC-1.md).

### 바꾼 것

| 묶음 | 파일 | 내용 |
| --- | --- | --- |
| 토큰 | `frontend/src/styles/tokens.css` | 명세 §3.1~3.3의 값, 새 `--media-ink` `--page-side` `--topbar-real-height`. `--container-max` 1120 → 1200, `--header-height` 48 → 64(≤820px 56). `body`의 여백은 AppShell로 옮겼다 |
| 토큰에 딸린 색 | `PracticePage` `SongRecordParts` `ChordsPage`의 `.module.css` | 명세 §3.4. 구간 막대는 재생된 부분과 구별되게 `--ink` 35%(기존 65%) |
| 전역 틀 | `AppShell.tsx/.module.css` `NavPopover.module.css` `NavProfileMenu.tsx` `GlobalSearch.tsx` `navPopover.ts`(`NavUploadMenu.tsx`에서 이름 변경) | 명세 §4.2·§6.1. 상단 바는 화면 폭 전체이고 스크롤해도 고정된다. 업로드 두 항목은 계정 메뉴 맨 위(K10) |
| 공통 요소 | `Sheet.tsx/.module.css` `controls.module.css`(새 파일), `IconButton.*` `PageHeader.module.css` | 명세 §4.3·4.4. 메뉴·계정·검색 아이콘은 시안의 그림 그대로 |
| 고정된 상단 바에 맞춘 곳 | `AppSelect.tsx` `ScorePage.module.css` `DocViewer.module.css` | 선택 목록을 열 때 박스가 바 밑으로 들어가지 않게, 붙는 도구 막대가 바 아래에 붙게 |
| 문구 | `i18n/ko·en·ja` | `nav.searchPill`(곡·노트 검색) 추가, 쓰지 않는 `nav.upload` `nav.search` 삭제 |

### 알아 둘 것

- **시트의 첫 사용처는 PRACTICE 설정 창이다.** 부품을 실제 화면에서 검증하려고 창의 틀과 푸터 버튼만 바꿨다. 안의 설정 항목은 그대로다.
- `controls.module.css`에서 지금 쓰는 것은 `primary`와 `ghost`뿐이다. 칩·키·세그먼트·원 버튼·탭·알림은 DC-2부터 쓰며 **화면에서 확인하지 않았다.**
- 큰 제목(36~56px)은 `PageHeader`를 쓰는 최상위 화면(NOTES, PRACTICE)에만 적용했다. PLAYER·TRAILS·FEED는 각 단계에서, `‹`가 있는 하위 화면과 시안에 없는 화면은 기존 크기를 유지한다.
- PLAYER 본문은 DC-2 전까지 기존 배치다. 위 여백은 시안의 28px 대신 **26px**이다. 1920×1080에서 "영상 1000px 이상, 재생 줄까지 한 화면"(WF-2)을 지키는 임시값이며 DC-2에서 다시 정한다.
- FEED 기록 카드의 아이콘 간격을 4 → 2px로 줄였다. 1150px에서 본문이 1118 → 1070px로 좁아져 날짜가 3px 잘렸다.
- 정렬 검사(`layout-check.js`)는 재는 동안만 상단 바를 문서 안의 원래 자리로 되돌린다. 스크롤된 본문 위에 바가 겹치는 것을 결함으로 잡지 않기 위해서이고, 원래 자리에서의 겹침은 그대로 잡는다.

### 시안과의 비교 (390·1280 × 라이트·다크)

| 항목 | 결과 |
| --- | --- |
| 상단 바 높이·2px 선·로고·메뉴·현재 표시·검색 필·계정 | 같음. 검색 필의 테두리는 Q1에 따라 적힌 값으로 그렸다 |
| 탭 바 60px·2px 선·아이콘 5개·현재 탭 | 같음 |
| 바탕·글자·선 색(라이트·다크) | 같음 |
| 화면 본문(제목 위 라벨, 탭 이름, 큰 숫자, 2px 구획선 등) | 다름. DC-2~DP-4 범위 |

### 흐름 점검

| 항목 | 결과 |
| --- | --- |
| F1 다음 행동 | 메뉴 5개, 검색, 계정이 모든 폭에서 보인다 |
| F2 결과 표시 | 현재 메뉴는 색과 3px 선, 현재 탭은 색과 굵기로 보인다 |
| F3 되돌리기 | 검색·계정·시트는 Esc, X, 바깥 누르기로 닫히고 연 버튼으로 포커스가 돌아온다 |
| F4 누름 수 | 곡 추가와 노트북 업로드 시작은 각각 계정 → 항목, 전과 같은 2회다 |
| F5 이상 상태 | 비로그인(톱니·LOGIN), 로그아웃 뒤 포커스, 설정 조회 실패를 확인했다 |

### 검증

| 명령 | 결과 |
| --- | --- |
| `npm run build` | 성공 |
| `npm test` | 666건 중 661 통과, 5 건너뜀, 실패 0 |
| E2E `layout` 전체, `global-nav` `instrument-practice` `theme-footer` `cm-ui` `i18n-lang` `native-auth` `native-navigation` | 1,043건 통과, 실패 0 (최종 코드) |
| E2E `xss` `score` `score-practice` `score-align` `notes-workspace` `native-deeplink` `community` `progressions` `ops` 등 | 293건 통과, 실패 0 (`cm-ui`는 위와 겹침) |
| 영어·일본어 상단 바 (320~1000px, 로그인·비로그인) | 가로 넘침 없음 |

새로 넣은 테스트: `DC1-01`~`DC1-03`(`shell.spec.js`, 상단 바 고정·여백·탭 바·검색 필), `DC1-S1`~`DC1-S3`(`instrument-practice.spec.js`, 시트 모양·닫기·포커스 복귀).

**확인하지 않은 것:** iOS·Android 실기기의 안전 영역, 실제 계정과 운영 서버. 화면은 로컬 서버에 가짜 API 응답을 넣어 봤다.

## 실행 명령

```bash
npm run build                       # E2E는 frontend/dist를 쓰므로 먼저 빌드한다
npm test
npx playwright test test/e2e/layout test/e2e/global-nav.spec.js test/e2e/instrument-practice.spec.js
```

## 겪은 문제

- 없어진 선택자를 기다리는 테스트가 30초씩 멈춰 전체 실행이 10분을 넘었다. 선택자를 먼저 고친 뒤 돌린다.
- `progressions.spec.js`의 `P5d`는 정상일 때도 14초쯤 걸린다. `--timeout`을 12초로 줄이면 실패한다.

## DC-2a 시니어 인계 (2026-12-25 Mac, Claude → Codex)

`step/DC-2`의 기준은 main `35711739`(PR #169 머지). 최초 요청에 따라 600~700줄 초과 예상 시 분할을 물었고 사용자가 2a·2b를 선택했다. 2a만 해도 코드·테스트 +1,940/−1,248줄이다(새 파일 2개 포함, JSX 이동 포함). 시안 원본 2개, 서버·API·DB, Q4와 DC-3 구현은 건드리지 않았다. 현재 27개 파일은 미커밋이다.

### 변경 파일과 동작

- `frontend/src/pages/PracticePage.tsx`, `PracticePage.module.css` — 제목을 h1으로, 탭·곡 목록·메뉴를 위에 배치. URL 입력 두 곳을 서랍 한 곳으로 통합(`urlForm`, `urlInput`). 잘못된 주소는 입력을 보존하고 그 옆에 기존 오류를 표시. 미등록 곡 추가·제목 수정·분류·크게 보기·반복·단축키를 메뉴로 이동하고 제목 직접 수정도 유지. 저장 실패만 부제에 표시하고 곡 추가·삭제·일괄 추가·프리셋 이동은 2.2초 알림. 크게 보기는 1000px부터, 영상 노드 보존. 기존 구간 상자는 임시 유지. 테이크 아래 폴더 목록을 유지한 이유는 계약 §10.3 K7 참고.
- 같은 파일의 YOUTUBE 재생 처리 — 구간 밖 재생은 반복 중 A로, 프리셋 선택은 시작점·배속 적용, 반복 켜기·횟수 초기화, 대기 해제·재생 상태 유지. 다음과 이전 순환, 곡 전환 시 이전 프리셋 요청과 연속 누름 무효화. 멈춤은 녹음 종료·기존 업로드 경로 호출. 뒤늦은 마이크 응답은 트랙 해제. SCORES는 공통 머리를 공유하며 원래 탐색 막대·조작·영상 맞춤의 멈춤 동작 유지.
- 신규 `frontend/src/components/practice/PlayerConsole.tsx`, `PlayerConsole.module.css` — 계기판 3칸, 지원 배속만 순환, 대기 카운트다운, A/B 손잡이 끌기·방향키와 1초 간격, 재생 위치·시각, 시작·±5초·재생·다음·녹음. 1초 이내 두 번 누르면 이전, 프리셋 0~1개면 이동 비활성. 녹음 경과 줄바꿈, 375·374·339px 경계 보정.
- `frontend/src/components/common/IconButton.tsx` 목록 아이콘, `MoreMenu.tsx`·`MoreMenu.module.css` 선택 상태·체크 표시·44px·열기 콜백·선택 시 초점 복귀. `frontend/src/components/layout/AppShell.module.css` PLAYER 위 여백과 폭 계산, `frontend/src/components/score/ScoreViewTabs.module.css` 공통 탭 44px·간격 22px·밑줄 3px.
- `frontend/src/lib/i18n/{ko,en,ja}.mts`의 `practice.` 아래 추가 17개는 `cellLoop, cellLoopAria, cellRateAria, waitKey, handleA, handleB, startOrPrev, nextPreset, presetNextToast, presetPrevToast, presetPos, recElapsed, loopBox, moreMenu, wideMenu, loopMenu, shortcutsMenu`. 기존 `wideOn, wideOff, pageSub` 제거. 플레이어 메뉴와 악보 더 보기의 접근성 이름 구분.
- `test/r3_practice_log.test.js`는 두 컴포넌트와 barHead 검사. `test/e2e/layout/{practice,practice-lb2,score,ui-polish}.spec.js`는 배치·대기·프리셋·녹음·손잡이·키보드·메뉴·URL과 정렬, `test/e2e/{community,lb3-pinned,native-deeplink,player-category,practice-record,remote-player,score-practice}.spec.js`는 서랍·분류·참조 곡·배속·재생 상태·기록 위치·악보 전환 검사.
- 문서는 `개발산출물/명세/화면계약_내비_PLAYER.md` §10.3, 이 진행 파일, `개발산출물/인수인계_메모.md`의 현재 단계와 활성 표.

### 로컬 앱과 시안 비교

로컬 `node server.js`에서 빌드한 SPA를 Chromium으로 직접 조작했다. 시안과 같은 제목·부제, API·YouTube·마이크는 모의 응답. 시안의 기타 그림 대신 앱은 검은 영상 영역이다. 비교 이미지는 로컬 `test-results/dc2/compare-{mobile,light,dark,menu}.png`(Git 제외).

| 폭·테마 | 확인한 크기·선·간격·색 | 차이 |
| --- | --- | --- |
| 390×844 라이트·다크 | 양쪽 20, 위 8, 제목 36, 영상 350×197, 계기판 48·구획선 2, 재생 64·녹음 44. 밝은 면에 검정, 어두운 면에 흰색, 녹음 점 주황 | 시안의 가상 상태 표시줄 제외. 영상 → 계기판 → 막대 → 조작줄. 시안의 프리셋 이름 줄·A·B 키·주황 녹음 시트는 2b. 기존 하단 탭과 Drive 상태 표시 유지 |
| 1280×800 라이트·다크 | 양쪽 40, 위 28, 제목 56, 영상 691×389와 오른쪽 계기판 96의 윗선 y=272, 세로선 2, 재생 76·녹음 56. 양 테마 배경·글자·주황 점 확인 | 시안과 같은 좌우 순서. 오른쪽 테이크는 기존 기록 카드. 조작줄 y=759~903으로 스크롤 필요(Q2) |
| 그 외 | 1920×1080 한 줄 제목은 영상 폭 1003, 조작줄 아래 y=1078. 긴 제목 두 줄은 y≈1135. 320·340·360·375·390·768·900·999·1000·1150·1280 버튼 겹침과 가로 넘침 검사 | 320 녹음 중 대기 버튼 6.4px 침범 재현 후 경과 시간 줄바꿈으로 해결. 긴 숫자 32px, 긴 제목 두 줄. 390에서 ko/en/ja 메뉴·분류·단축키·빈 화면 확인 |

| 과업 | F1 경로 | F2 결과 | F3 복귀 | F4 누름 | F5 예외 |
| --- | --- | --- | --- | --- | --- |
| 영상 열기 | 곡 목록 → URL 입력 → Enter | 영상과 제목 | 서랍 닫기 | 입력 제외 2 | 잘못된 주소를 보존하고 오류 표시 |
| 구간 연습 | 구간 → A·B 조절, 속도 또는 다음 | 시각·눈금·알림 | 반대 방향키·이전 프리셋 | 속도·다음 각 1, 이전 2 | 미지원 배속 건너뜀, 0~1개 이동 차단 |
| 분류·단축키 | ⋯ → 항목 | 분류 창·시트 | Esc | 각 2 | 저장 실패 복원, 메뉴 초점 확인 |
| 재생·녹음 | 재생 → 녹음 → 멈춤 | 경과 표시·업로드 요청 | 정지 | 3 | 권한 거부·지연 승인·무료 한도 검사 |

### 최종 검증

- `npm run build` 성공. `dist/index.html`이 참조하는 `index-DxbA4CnC.js`와 `index-BGEH2J_l.css` 실물 및 JS의 playerTransport 확인. 기존 Vite CJS·config.js·큰 청크 경고.
- `node --test test/{design_rules,r0_core,r3_practice_log,i18n,native_deeplink,native_navigation,yt_bridge}.test.js` 60/60.
- `npx playwright test test/e2e/{community,i18n-lang,lb3-pinned,native-deeplink,native-navigation,player-category,practice-record,remote-player,score-align,score-practice,score,xss,global-nav,progressions,instrument-practice,note-actions,note-viewer,notes-workspace,layout/{practice,practice-lb2,score,side-bar,ui-polish,shell,log,notes,progressions}}.spec.js --fully-parallel --reporter=dot --workers=10` 27개 파일 742/742. 기본 Playwright 캐시가 실행 도중 비어 같은 버전의 Chromium Headless Shell 1161을 임시 경로에 풀었다. 이 Mac에서 재실행 시 `PLAYWRIGHT_BROWSERS_PATH=/tmp/dc2a.Qjxj6p/browser` 사용 가능(임시 경로가 남아 있을 때).
- `npx playwright test -c test-results/dc2/pw.config.js --fully-parallel --workers=3` 15/15. 시안 원본 수정 없음. `git diff --check` 확인.
- 실제 YouTube 스트리밍·실기기 터치·실제 마이크·운영 서버 저장·음질은 미검증. 전체 회귀·커밋·push·PR·CI·결과 파일은 이번 범위 밖.

## DC-2a 주니어 4단계 (2026-12-25 Mac, Codex)

- 이번 사용자 지시로 `step/DC-2`의 DC-2a 범위만 커밋·push하고 `main` 대상 PR의 CI와 리뷰를 확인한다. 머지·배포는 범위 밖이다.
- 기준 `35711739` 및 PR #169의 머지를 확인했다. 시작 시 staged 변경은 없었고 `test-results/dc2/DC-2a.diff`의 사후 Git 객체 해시와 현재 27개 파일이 모두 일치했다.
- 화면 계약 §10.3의 분류 창 바깥 클릭에서 초점 복귀 누락을 재현했다. `PracticePage.tsx`에서 클릭 기본 초점 처리 뒤 분류 창을 닫고 메뉴 버튼에 초점을 돌려준다. Esc 경로도 같은 함수를 사용한다. `test/e2e/player-category.spec.js`의 `P4b-5`에 바깥 클릭과 초점 복귀 단언을 추가했다.
- 수정 후 `npm run build`와 `dist/index.html`의 JS·CSS 참조 실물 검사 성공. `PLAYWRIGHT_BROWSERS_PATH=/tmp/dc2a.Qjxj6p/browser npx playwright test test/e2e/player-category.spec.js --workers=4 --output=/tmp/doloop-dc2a-category` 7/7 통과. 모바일·데스크톱 비교 이미지와 시니어 검증 기록도 확인했다.
- 별도 모의 YouTube 스펙 2/2로 구간 막대 클릭·방향키·모바일 터치 에뮬레이션 탐색을 확인했다.
- [PR #170](https://github.com/choise-hun/doloop/pull/170)은 제품 커밋 `ce9a31c5`의 CI 통과와 Codex 리뷰 지적 0건을 확인했다. [결과](결과/DC-2a.md)에 근거를 기록했다.
- 전체 회귀 미실행 — DC-2b 마지막 4단계에서 일괄.

## 다음 세션 시작 지시

1. DC-2a PR #170이 실제 머지됐는지 확인한다. 작업 트리의 사용자 변경을 보존하고 `main`을 `git pull --ff-only`로 안전하게 동기화한 뒤 DC-2b를 시작한다.
2. K7은 곡 목록 패널에 폴더 선택을 먼저 제공한 다음 폴더 진입 때만 카드를 표시할지 사용자 결정을 받는다. 2a의 기존 진입점은 그 전까지 보존한다. Q4 저장 칸과 SCORES는 별도 범위다.
3. DC-2 전체 회귀는 DC-2b 마지막 4단계에서 한 번 실행한다.
