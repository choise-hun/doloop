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
| **DC-2a** YOUTUBE | 머리·계기판·막대·조작줄, K1~5·K7 위치 | 명세 §4·§6.2·§6.7·§7, 화면 계약 §10.3 | 재생·속도·프리셋 이동·녹음 종료와 로컬 비교 | high | **완료, [PR #170](https://github.com/choise-hun/doloop/pull/170) 머지됨** · [결과](결과/DC-2a.md) |
| **DC-2b** YOUTUBE | 구간·프리셋·녹음 시트, A·B 찍기, 테이크 줄, K6·K7 | 같은 명세와 계약, K7 결정 | 구간 찍기 → 프리셋 → 녹음 → 테이크를 시안대로 마친다 | high | **[PR #171](https://github.com/choise-hun/doloop/pull/171) 머지 완료** · [결과](결과/DC-2b.md) |
| **DC-S** 서버 저장 칸 | Q4 | 명세 §5.2 | 별도 명세 승인 | high | [세부 명세](명세/DC-S_구현명세.md) 승인 · 서버 구현·중간 step 마감 검증 완료, **[PR #172](https://github.com/choise-hun/doloop/pull/172) 머지·운영 배포(V25) 완료** · [결과](결과/DC-S.md) |
| **DC-3a** SCORES 본문 | 배치, 악보 카드, 계기판, 조작줄, `⋯` 시트·맞춤점 목록, 녹음 시트, 마디 구간 시트의 `곡 전체`·`지금 구간` (K8·K9) | 명세 §6.3, [화면 계약 §7](명세/화면계약_악보연습.md) | 두 방식 모두 한 마디씩 따라간다 | high | **완료, [PR #173](https://github.com/choise-hun/doloop/pull/173) 머지·운영 배포 완료** · [결과](결과/DC-3a.md) |
| **DC-3b** SCORES 저장 구간 | 저장한 마디 구간 목록·`지금 마디로 새 구간`, `>\|` 다음 구간·`\|<` 두 번 이전 구간, 마디 고치기 창 모양, YOUTUBE 프리셋 `waitSec` | 명세 §5.2·§6.3, [DC-S 명세](명세/DC-S_구현명세.md) §2·§4, 화면 계약 §7 | 구간을 저장·선택·이동하고 프리셋 대기가 유지된다. **중간 step 끝: 전체 회귀 1회** | high | **완료, [PR #174](https://github.com/choise-hun/doloop/pull/174) 머지·운영 배포 완료** · [결과](결과/DC-3b.md) |
| **DP-1a** PRACTICE 허브·CORE·PRO | 허브, 계기판, 5도권 칸, 지판, 범례, 조작줄, 설정 창 | 명세 §6.4, [화면 계약 §6](명세/화면계약_악기연습실.md) | CORE·PRO의 모든 선택지를 쓸 수 있다 | high | **완료, [PR #175](https://github.com/choise-hun/doloop/pull/175) 머지·운영 배포 완료** — [결과](결과/DP-1a.md) |
| **DP-1b** PRACTICE ALL 8탭 | 악기 버튼·탭 줄·8탭 계기판·그림·설정의 `지금 탭` | 명세 §6.4, [화면 계약 §7](명세/화면계약_악기연습실.md), 이 파일 "DP-1b 시니어 구현" | 8탭의 모든 선택지를 쓸 수 있다. **중간 step 끝: 전체 회귀 1회** | high | **완료, [PR #176](https://github.com/choise-hun/doloop/pull/176) 머지·운영 배포 완료** · [결과](결과/DP-1b.md) |
| **DP-2** TRAILS | 명세 §6.5, K11·K12 | 명세 §6.5, [화면 계약 §5](명세/화면계약_TRAILS기록.md), 이 파일 "DP-2 시니어 구현" | 날짜 선택과 처음·최근 비교 | medium | **[PR #177](https://github.com/choise-hun/doloop/pull/177) 머지 완료. #178과 함께 배포 완료**(DP-3에서 테스트 수정) · [결과](결과/DP-2.md) |
| **DP-3** FEED | 명세 §6.5, K13~K15 | 명세 §6.5, [화면 계약 §8](명세/화면계약_FEED.md), 이 파일 "DP-3 시니어 구현" | 담기·재생·공유·신고 | medium | **완료, [PR #178](https://github.com/choise-hun/doloop/pull/178) 머지·main CI·운영 배포(DP-2 포함) 성공** · [결과](결과/DP-3.md) |
| **DP-4** NOTES | 명세 §6.5, K16~K19 | 명세 §6.5 | 열기·이동·삭제·연습 모드·연습실 이동 | high | **[PR #179](https://github.com/choise-hun/doloop/pull/179) 검증 완료, 머지 대기**(중간 step 끝) · [결과](결과/DP-4.md) |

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

## DC-2b 시니어 구현 (2026-12-25 Mac, Codex)

- [PR #170](https://github.com/choise-hun/doloop/pull/170)이 2026-12-25 12:09:53 KST에 main에 머지됐다. 깨끗한 작업 트리에서 main을 `git pull --ff-only`로 `e5cb97f4`까지 동기화하고 `step/DC-2b`를 분기했다.
- K7 사용자 선택은 “테이크 아래의 현재 폴더 카드와 선택 위치 유지”다. 화면 계약 §10.3에 기록했다.
- 마감 종류는 **중간 step DC-2 끝**이다. 주니어 4단계가 전체 회귀를 한 번 실행한다. 이 작업 트리의 변경은 미커밋 상태다.

### 변경 지점

| 파일 | 변경 |
| --- | --- |
| `frontend/src/pages/PracticePage.tsx` | YOUTUBE 구간 상자를 계기판·A·B 키가 여는 구간 시트와 프리셋 이름이 여는 목록 시트로 교체. 현재 시각·±0.2초 보정, 구간 최소 1초 검사, A→B 찍기와 짧은 간격 안내, 새 찍기 중 기존 반복 해제, B 성공 후 반복 및 횟수 초기화. 곡·계정·뷰 전환과 프리셋 선택에서 찍기 상태 종료. 이름 입력과 덮어쓰기·삭제·구간 지우기 기존 확인 창을 시트 내부에 표시하고 초점 복귀. 덮어쓰기·삭제·지우기 확인 후 곡/계정 선택 가드. 녹음 시작 시 현재 범위·배속·프리셋 이름을 고정하고 정지 시각으로 1초를 판정. 버리기·짧은 녹음에서 업로드 없이 트랙 종료. 녹음 중 정지 및 기존 업로드·한도·다운로드·재시도, Drive 연결 안내 경로 유지. YOUTUBE Drive 상태는 테이크 머리로 이동하고 미연결일 때 표시. |
| `frontend/src/components/practice/PlayerSheets.tsx`, `PlayerSheets.module.css` | 구간 조정 2행, 프리셋 검색(6개부터)·현재 항목 점·현재 항목 전용 편집 아이콘·새 저장 푸터. 주황 녹음 시트에 입력 파형 40칸, −24/−12/0 눈금, 경과 시간, 72px 정지, 버리기·Drive 안내. 실시간 파형은 해당 마이크 입력을 분석하고 시트를 내리면 타이머와 분석기를 종료. |
| `frontend/src/components/practice/PlayerConsole.tsx`, `PlayerConsole.module.css` | 경과 시간을 녹음 시트로 이동, 기다림 키 옆 A·B/A 찍기/B 찍기와 찍는 중 강조, 340px 미만 줄바꿈 및 녹음 버튼 자리 확보. |
| `frontend/src/pages/PracticePage.module.css` | 프리셋 이름/개수 줄, 촬영 간격 경고, 테이크 머리 위 2px 선과 44px 상태 조작, Drive 안내 화면 내 위치. 1600px 이상에서 기존 영상 폭과 첫 화면 재생 줄을 함께 유지하도록 수직 여백 압축. |
| `frontend/src/components/songRecord/SongRecordPanel.tsx`, `SongRecordParts.tsx`, `SongRecordParts.module.css` | 테이크 수와 K6 조작을 기록 헤더에 표시. PLAYER의 테이크마다 현지 날짜·이름·길이 32px 줄을 추가. 세션·듣기·A/B 비교·완료·삭제 기능 유지. |
| `frontend/src/lib/i18n/{ko,en,ja}.mts` | `practice.` 아래 `armLoop, setNow, loopMinGap, markBoth, markA, markB, presetSheet, presetSaveNew, presetSearch, presetEmpty, fullSong, presetCount, recordingNow, discardRecording, stopSavesTake, recordingTooShort, takeCount, takeName` 추가. 조작줄 전용 `recElapsed` 제거. |
| `test/e2e/layout/practice.spec.js` | 시트 열기·닫기와 화면 조작, 구간 간격·초점·저장 가드·좁은 폭·검색·미달/폐기/정지 업로드·신규 테이크 행. 임시 상자를 검사하던 배치 단언을 프리셋 줄/시트 기준으로 갱신. 이름 입력·합치기·덮어쓰기·지우기 기존 확인 동작을 새 진입점에서 검사. |
| `test/e2e/lb3-pinned.spec.js`, `test/e2e/practice-record.spec.js` | 참조 곡 A·B 시각을 구간 막대에서 확인하고, 무료 녹음 한도 사례는 1초를 채워 주황 시트에서 정지하도록 갱신. |
| `개발산출물/명세/화면계약_내비_PLAYER.md`, 이 진행 파일, `개발산출물/인수인계_메모.md` | §10.3에 새 조작 경로와 K7 결정, 진행에 변경·검증·4단계 범위, 인수인계에 현재 상태와 진행 링크. |

### 표적 검증과 로컬 비교

- Red 확인. 기존 main 빌드에서 신규 `DC-2b 구간 시트에서 새로 찍고 짧은 B를 거절한 뒤 프리셋을 고른다`가 `#loopSheet` 없음으로 실패했다.
- `npm run build` 성공. `dist/index.html`이 참조하는 `dist/assets/index-Dv-s0oUA.js`, `dist/assets/index-CCKMjpFa.css` 실물과 JS의 세 시트·A·B 키 식별자를 확인했다. 기존 Vite CJS·`config.js`·큰 청크 경고가 있었다.
- `node --test test/{design_rules,r0_core,r3_practice_log,i18n,native_navigation,yt_bridge}.test.js` 48/48 통과.
- `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js test/e2e/practice-record.spec.js test/e2e/lb3-pinned.spec.js test/e2e/score-practice.spec.js --workers=8 --fully-parallel --reporter=dot` 179/179 통과. 이 Mac에서는 기존 설치 위치 `PLAYWRIGHT_BROWSERS_PATH=/tmp/dc2a.Qjxj6p/browser`를 사용했다.
- 로컬 Chromium에서 구간 찍기와 유효하지 않은 B 안내 → 프리셋 선택·이름 저장 → 녹음 시트·정지 → 업로드 요청과 새 테이크 표시를 조작했다. 390·1280 폭에서 1초 미만과 버리기가 업로드 없이 트랙을 종료하는지, 정지 버튼·M 키·재생 멈춤 진입점, Drive 안내의 복귀 초점과 무료 한도 재업로드, 기존 참조 폴더와 SCORES 동작을 확인했다. API·YouTube·마이크는 모의 응답을 사용했다.
- 비교 자료는 Git 제외 경로 `test-results/dc2b/compare-{loop,preset,rec}-{390,1280}-{light,dark}.png`에 있다. 44px 원형 ± 버튼, 56px 현재 위치, 프리셋의 선택 점·행 구분선·검색·푸터, 430px/오른쪽 40px의 데스크톱 녹음 시트 및 72px 정지 버튼을 대조했다. 녹음 시트 높이는 바를 뺀 본문 기준 64%/76%다. 실제 앱은 모의 영상으로 검게 보이고 시안의 가상 상태 표시줄은 렌더링하지 않는다. 모의 마이크 파형은 평평하며 Drive 미연결 안내와 초점 표시가 추가된다. 일반 구간·프리셋 시트는 프로젝트 공통 `Sheet`의 화면 기준 위치를 따른다. 독립 시안 판정은 주니어 4단계에 인계한다.
- `git diff --check` 통과. 시안 원본 두 파일, Q4 서버 저장 계약, DC-3 SCORES 본문, API·DB는 변경 범위 밖이다. 실제 마이크 입력·음질, YouTube 스트리밍, Drive OAuth, 운영 서버·실기기는 미검증이다. 전체 회귀와 Git 게시·CI·리뷰는 주니어 4단계에 남겨 둔다.

### 주니어 4단계 인계

`step/DC-2b`의 위 파일에서 승인된 DC-2b 변경을 확인한다. 전체 회귀 1회, 변경 정리·커밋·push·main 대상 PR·최신 head CI와 리뷰 확인(`bash ~/config/bin/pr-wait.sh <PR 번호>`)·`결과/DC-2b.md` 갱신을 같은 4단계에서 마친다. 사용자가 머지한다. 서버 저장 칸 DC-S와 SCORES 본문 DC-3은 별도 범위다.

## DC-2b 주니어 4단계 (2026-12-25 Mac, Codex)

- 이번 사용자 지시로 `step/DC-2b`의 승인 변경을 커밋·push하고 `main` 대상 PR의 최신 CI와 리뷰를 확인한다. PR 머지는 사용자 담당이다. Q4 서버 저장 계약, DC-3 SCORES 본문, 배포는 범위 밖이다.
- 시작 기준 `e5cb97f4`와 PR #170 머지를 확인했다. staged 변경 없이 시니어 인계 목록에 일치하는 18개 파일이 있었다(수정 16개, 신규 2개).
- 390px와 1280px 라이트·다크에서 구간·프리셋·녹음 시트의 비교 이미지 12장을 검토했다. 공통 시트의 화면 기준 위치, 실행용 영상·파형과 예시의 차이, Q4 미적용에 따른 프리셋별 대기 생략을 확인했다.
- 전체 E2E에서 `NAVG-2`가 1초 미만에 멈춰 미완료 테이크 잠금을 검사할 수 없었다. `test/e2e/native-navigation.spec.js`에서 모의 시계로 녹음 1초를 경과시킨 다음 기존 잠금 단언을 실행한다. 제품 동작과 단언은 그대로다.
- 전체 E2E 1회에서 1,530건이 통과했다. `NAVG-2` 수정 후 관련 16건이 통과했고, `note-editor E3-①`은 기준 커밋의 독립 빌드에서도 같은 실패가 났다. [결과](결과/DC-2b.md)에 명령과 근거를 기록했다.
- [PR #171](https://github.com/choise-hun/doloop/pull/171)의 제품 커밋 `ee4ead87`에서 CI 및 Codex 리뷰(지적 0건)를 확인했다. 사용자가 머지한다.
- 다음 세션은 PR #171의 실제 머지와 사용자 변경 보존을 확인한 뒤 `main`을 `git pull --ff-only`로 동기화한다. 별도 승인 범위에서 [구현 명세 §5.2](명세/DC_구현명세.md#52-시안에는-있지만-데이터가-없는-것)와 단계 표의 DC-S 서버 저장 칸을 세부 명세로 작성한다. 승인 전에는 구현하지 않는다.

## DC-S 명세 및 계약 작성 (2026-12-25 · Codex 시니어)

- GitHub에서 PR #171의 main 머지 확인(`2026-12-25T03:41:01Z`). `git status -sb`에서 step/DC-2b 미커밋 변경 없음 확인 후 `git switch main`, `git pull --ff-only`로 `e5cb97f4` → `28665fd4` 동기화. 머지 커밋 포함 확인.
- [DC §5.2](명세/DC_구현명세.md#52-시안에는-있지만-데이터가-없는-것) Q4와 시안, Kotlin 라우트·DTO·서비스, V9·V24, 프런트 호출부를 대조해 [DC-S 세부 명세](명세/DC-S_구현명세.md)를 작성했다. 진행 표와 인수인계의 대기 사유를 갱신했다.
- 사용자 검토 대기. 승인 후 이 문서 변경을 보존해 DC-S 작업 브랜치에서 세부 명세 §6 서버 구현·타깃 검증·빌드로 이어간다. 이번에는 제품·테스트·SQL 구현, 빌드·테스트 실행, DC-3 본문, Git 게시를 하지 않았다.

## DC-S 시니어 구현 (2026-12-25 Mac · Codex)

사용자가 [세부 명세](명세/DC-S_구현명세.md)를 승인하고 §6 서버 7개 항목·빌드·자체 검토·주니어 인계를 요청했다. 기준 main `28665fd4`에서 `git switch -c feat/dc-s-score-sections`로 분기했다. 기존 인수인계·진행 변경과 미추적 명세를 이어받아 승인 상태를 반영했다. 마감 종류는 **중간 step 끝**이다.

### 변경 파일과 자체 검토

- `src/main/resources/db/migration/V25__score_sections_and_preset_wait.sql` 신규와 `src/main/kotlin/ulevelp/db/Tables.kt:170,295`에 JSONB sections(기본 [], 배열 0~100)와 정수 wait_sec(기본 0, 0/3)를 매핑했다. 두 열 모두 NOT NULL이다. 이전 SQL·FK·권한·트리거는 유지했다.
- 같은 Kotlin 루트의 `routes/ScoreRoutes.kt:182`에서 PUT /api/v1/songs/{songId}/score/sections를 추가했다. 인증과 경로 확인 뒤 131072바이트, 정확한 네 키와 UUID·정수 버전을 검사한다. 크기 초과는 413 SCORE_SECTIONS_TOO_LARGE, 필수 입력 오류는 400 INVALID_INPUT이다.
- `service/ScoreLayout.kt:51-100`은 순서와 ID를 유지하고 UUID 소문자화, 이름 trim·길이·제어 문자, 항목 키·중복·마디 순서를 검사한다. 400 SCORE_SECTIONS_INVALID에 인덱스와 필드 경로를 담는다. 양 끝 유지·이동·한 마디 축소·유실 및 역전 제거를 항목별로 계산한다.
- `service/ScoreService.kt:42,52,114,345,407,474,494`에서 연결 응답에 sections, layout 결과에 sectionsMoved/sectionsDropped를 추가했다. 읽기·목록·맞춤점에서 소유 곡 → 현재 악보 → 연결 순으로 잠근다. 링크 ID·rev → 악보 rev → 준비 상태(409 SCORE_NOT_READY) → 마디 범위를 검사한다. 소유자·곡·악보·rev로 한 행을 갱신하고 같은 트랜잭션에서 재조회한다. layout은 곡 순서대로 처리하고 맞춤점과 구간이 함께 바뀌어도 연결 rev를 한 번만 올린다. 동일 연결은 보존하고 교체·해제는 비운다.
- `routes/SongRoutes.kt:362`, `service/SongService.kt:72,90,805-905`에서 waitSec 정수 0/3만 허용한다. 생략은 신규 0, 병합·덮어쓰기 모두 기존값 보존이다. 곡 잠금 뒤 같은 이름의 행을 잠그고 소유자 불일치 시 404로 중단한다. 목록은 곡과 프리셋의 소유자를 함께 확인하고 변경·재조회·삭제는 소유자·곡·ID를 제한한다. 저장·목록·상세가 같은 DTO를 쓴다. 테이크 완료 로직은 그대로다.
- `src/test/kotlin/ulevelp/score/ScoreApiTest.kt`, `score/ScoreLayoutTest.kt`에 CRUD·권한·공개 폴더 미노출·경계·두 곡 이동 합계·별도 연결 경합을 추가했다. 격리 DB에서 두 연결 갱신 뒤 악보 UPDATE에 트리거로 실패 또는 잠금 대기를 유도하고 취소한 뒤 전체 GET을 대조한다. `song/SongPresetAndPartApiTest.kt`는 대기 조합·오류·소유자 불일치·테이크 완료·동시 생성·삭제 재생성을 확인한다.
- 같은 테스트 루트의 `db/DatabaseMigrationAndIntegrityTest.kt`, `practicesettings/InstrumentPracticeSettingsTest.kt`에서 구간별 실행 수 9·4·3과 최종 V25를 확인한다. V24 행 전체와 ACL·RLS를 전후 비교하고 업그레이드 1건·재실행 0건·기본값·직접 SQL 제약·부모별 cascade를 검사한다.

### 실행 결과와 다음 행동

- 초기 빌드의 열 매핑·잠금 인자 오류를 수정했다. 테스트 수집 누락과 Kotlin 증분 캐시 EOFException, 기존 테스트 클래스 로드 오류가 발생했다. V24 검사를 테스트 클래스 안으로 옮기고 공개 응답은 videoId로 대조했으며 제외 쪽 입력의 중복 키를 없앴다. 중간 실행에서 cleanTest와 결과 저장이 겹친 NoSuchFileException이 있어 해당 실행은 판정에서 제외했다.
- 최종 명령은 `./gradlew cleanTest test --tests ulevelp.score.ScoreLayoutTest --tests ulevelp.score.ScoreApiTest --tests ulevelp.song.SongPresetAndPartApiTest --tests ulevelp.db.DatabaseMigrationAndIntegrityTest --tests ulevelp.practicesettings.InstrumentPracticeSettingsTest -Pkotlin.incremental=false -Dorg.gradle.jvmargs=-Xmx3g -Pkotlin.daemon.jvmargs=-Xmx3g --no-daemon`이다. Docker 격리 PostgreSQL 16, BUILD SUCCESSFUL. `build/test-results/test/TEST-*.xml` 기준 ScoreApiTest 31, ScoreLayoutTest 11, SongPresetAndPartApiTest 4, DatabaseMigrationAndIntegrityTest 13, InstrumentPracticeSettingsTest 3. **62건 통과(DC-S 신규 8건 포함), 실패·오류·건너뜀 0**.
- 이어서 `./gradlew installDist --no-daemon` 성공. `build/install/ulevelp-server/bin/ulevelp-server` 실행 권한과 `lib/ulevelp-server-0.1.0.jar`(4,079,809바이트)의 build/libs 원본 일치, JAR 내 라우트·서비스·Section·테이블 클래스 7개 및 V25 SQL의 바이트 일치를 확인했다. `git diff --check` 통과. 미추적 V25와 명세 포함 15파일 전부 미커밋, staged 없음.
- 주니어 4단계에서 위 서버 7파일·테스트 5파일·문서 3파일(세부 명세·진행·인수인계)의 상태와 충돌을 확인한다. 중간 step 끝 전체 회귀 1회, 결과/DC-S.md 작성, 승인 범위 커밋·push·main 대상 PR과 `bash ~/config/bin/pr-wait.sh <PR 번호>`로 최신 CI·리뷰 판정까지 진행한다. 사용자 머지 전 DC-3을 시작하지 않는다.
- 이번 세션은 전체 회귀·Git 게시·CI·배포·운영 DB 작업을 하지 않았다. DC-3 본문과 소비자 연동(선택·순환·재접속·카운트다운 취소·지연 응답)은 후속 검증이다. 배포 시 §5의 구서버 혼재 중 목록 쓰기 금지 조건을 지킨다.

## DC-S 주니어 4단계 (2026-12-25 Mac · Claude)

- 시작 상태: `feat/dc-s-score-sections`, HEAD `28665fd4`(`origin/main`과 같음), 인계 목록의 15파일 미커밋, staged 없음, 열린 PR 없음.
- 시니어 62건을 XML과 대조하고 중간 step 전체 회귀를 1회 실행했다. 제품·테스트 코드 수정 없음. 명령과 결과, E2E 실패 2건의 판단은 [결과/DC-S](결과/DC-S.md).
- **main 머지는 자동 배포와 V25 운영 적용으로 이어진다.** 머지 전 확인 사항은 결과 파일에 적었다.
- 다음: 사용자 머지 → `main`을 `git pull --ff-only` → 자동 배포 결과 확인 → DC-3. `waitSec` 프런트 연동은 배정 단계가 없어 DC-3 시작 때 사용자에게 묻는다.

## DC-3a 시니어 구현 (2026-12-25 Mac · Claude)

사용자가 DC-3을 **2개로 분할**하고 YOUTUBE 프리셋 `waitSec`은 **DC-3 마지막 단계(DC-3b)** 에 넣기로 골랐다. PR #172 머지 뒤 main `6504ec60`에서 `step/DC-3`를 만들었다. main CI run 51731878993과 배포 run 51732746355 성공, 운영 로그에서 V25 적용(05:36:20Z)을 확인했다. 마감 종류는 **최소 step**이다. 서버 API·DB와 DP-1 이후 화면은 건드리지 않았다.

### 변경 파일
- 제품: `components/score/ScoreConsole.tsx`(새 파일: 계기판·메트로놈 조작줄·마디 구간 시트), `ScoreCard.*`, `ScoreStrip.*`, `components/practice/PlayerConsole.*`(조작줄 틀 공유), `components/common/controls.module.css`, `pages/PracticePage.*`(옛 SCORES 조작 상자·탐색 막대·버튼 제거), `lib/score/scoreStrip.mts`·`scoreMetronome.ts`, `lib/i18n/{ko,en,ja}.mts`
- 테스트: `test/sc4_score_metronome.test.js`, `test/sc5_score_strip.test.js`, `test/r3_practice_log.test.js`, `test/e2e/score-practice.spec.js`, `score.spec.js`, `score-align.spec.js`, `test/e2e/layout/score.spec.js`, `layout/practice.spec.js`
- 문서: `명세/화면계약_악보연습.md` §7, `화면계약_악보띠.md`, `화면계약_내비_PLAYER.md`, 이 파일, 인수인계 메모

### 흐름 점검 (결과 파일로 옮길 것)
- F1 다음 행동: 메트로놈은 ▶, 영상 맞춤은 상태 줄이 `맞춤점 찍기`를 안내한다.
- F2 결과 표시: 구간을 정하면 계기판 아래 줄이 `지금 구간 · 마디 2–3`으로 바뀌고 반복 횟수가 오른다.
- F3 되돌리기: 맞춤점 삭제 `되돌리기`는 목록 창 안에 보인다(창에 가려지는 문제를 자체 검토에서 찾아 고침). 구간은 `구간 지우기`, 템포는 가운데 숫자.
- F4 누름 수: 다음 마디 1번, BPM 1번, 반복 시작 3번(마디 → 시작 → 끝).
- F5 이상 상태: 빈 상태·처리 중·오류·로그아웃은 YOUTUBE 조작줄로 돌아간다. 저장 실패는 상태 줄의 `다시 시도`.

### 알아 둘 것
- `#nextSectionBtn`은 DC-3b 전까지 비활성이다(`TODO(stub)`).
- 합치기 뒤 지금 마디가 한 칸 뒤 마디를 가리키는 기존 동작은 바꾸지 않았다. DC-3b에서 마디 고치기 창을 다룰 때 함께 본다.
- 미실행: 실제 마이크·YouTube·Drive·실기기, 전체 회귀(DC-3b 끝에서 1회), 커밋·push·PR·CI.

### 최종 검증 (2026-12-25 Mac)
- `npm run build`(tsc 포함) 성공, `npm test` 661건 중 통과 656·건너뜀 5·실패 0, `git diff --check` 통과.
- E2E(`--fully-parallel`): score-practice·score·score-align·score-editor·practice-record 72 통과, layout/score 57 통과, layout/practice 125 통과.
- 마지막 소규모 수정 전에 실행: i18n-lang·instrument-practice·player-category·remote-player·practice-record·trails-record 50 통과, layout의 practice-lb2·ui-polish·shell 120 통과.
- 로컬 앱(node server.js, 가짜 API + 합성 악보)을 1280 라이트·다크, 1000 영어, 768, 390, 360 다크 일본어로 조작해 화면을 확인했다. 이때 찾아 고친 것: 360px 일본어 머리 넘침, `마디 1–1` 표기, 템포 창 줄바꿈.

## DC-3a 주니어 4단계 (2026-12-25 Mac · Claude)

- 변경 목록이 `git status`와 일치했고, 빌드·`npm test`(656 통과·5 스킵)·타깃 E2E 423/423을 다시 통과했다. 제품·테스트 코드는 고치지 않았다. [결과](결과/DC-3a.md)
- 다음: 사용자 머지 → `main`을 `git pull --ff-only` → DC-3b 시니어 구현.

## DC-3b 시니어 구현 (2026-12-25 Mac · Claude)

PR #173 머지(`08010183`) 뒤 main을 동기화하고 `step/DC-3b`를 만들었다. main CI run 51738826966과 배포 run 51739787227 성공을 확인했고, 서버 코드의 `sections`·`waitSec` 응답은 DC-S 명세와 같다. 마감 종류는 **중간 step DC-3의 끝**이다. 서버 API·DB와 DP-1 이후 화면은 건드리지 않았다. 계약은 [화면 계약 §7.7](명세/화면계약_악보연습.md)이다.

### 변경 파일 (미커밋)
- 제품: `lib/score/scoreSections.mts`(새 파일), `lib/apiClient.ts`, `components/score/ScoreCard.tsx`·`ScoreConsole.tsx`·`ScoreQuickFixDialog.tsx`·`ScoreQuickFixDialog.module.css`, `components/practice/PlayerSheets.tsx`, `pages/PracticePage.tsx`·`PracticePage.module.css`, `lib/i18n/{ko,en,ja}.mts`
- 테스트: `test/dc3_score_sections.test.js`(새 파일), `test/e2e/score-practice.spec.js`, `test/e2e/support/score.js`, `test/e2e/layout/score.spec.js`, `layout/practice.spec.js`
- 문서: `명세/화면계약_악보연습.md` §7.7, 이 파일, 인수인계 메모

### 동작에서 알아 둘 것
- 맞춤점과 구간은 같은 연결 `rev`를 쓴다. `ScoreCard`의 `withLink`가 맞춤점 저장과 차례를 맞춘다.
- 409면 서버 구간·악보를 다시 읽고 이름 창을 그대로 둔다. 저절로 다시 보내지 않는다. 500이어도 다시 읽은 목록이 보낸 것과 같으면 저장된 것으로 본다.
- 연습 중 구간을 바꾸면 이전 구간 범위로 시작하던 문제를 막으려고 새 범위를 `startMetro`에 직접 넘긴다(DC3b-E3).
- 합치기 뒤 지금 마디와 구간 시작·끝은 합쳐진 앞 마디를 가리킨다(`followMeasure`, DC3b-E7).
- 합치기를 `되돌리기`해도 서버가 옮긴 구간 끝점은 합친 마디에 남는다(2–3이 1–2가 됐다가 되돌리면 1–3). 맞춤점과 같은 기존 서버 동작이라 바꾸지 않았다.
- 시안에 없어 이미 확정된 YOUTUBE 프리셋 시트를 따른 것: 이름 창, 덮어쓰기·삭제 아이콘과 확인 창. 구간 이름만 바꾸는 기능은 없다.
- 시안의 `−`/`+` 원 버튼과 사각 값 칸은 G9a, 긴 구간 이름 말줄임은 G3 예외 사유를 코드에 적었다.

### 흐름 점검 (결과 파일로 옮길 것)
- F1 다음 행동: 시트 아래 대표 버튼이 `지금 마디로 새 구간`, 범위를 정했으면 `지금 구간 새로 저장`이다.
- F2 결과 표시: 저장하면 그 줄에 점이 붙고 구간 이름 줄이 바뀐다. 넘기면 `다음 구간: 이름`이 뜬다.
- F3 되돌리기: 덮어쓰기·삭제는 확인 창을 거친다. 삭제해도 반복하던 범위는 남는다. 고치기 창은 `되돌리기`.
- F4 누름 수: 구간 저장 3번, 다음 구간 1번, 이전 구간 2번.
- F5 이상 상태: 충돌·실패는 이름을 남기고 문구, 곡이 계정에 없거나 100개면 이유를 알린다.

### 검증 (2026-12-25 Mac)
- `npm run build`(tsc 포함) 성공. `npm test` 667건 중 통과 662·건너뜀 5·실패 0. 그 뒤 CSS 한 줄(`.presetDialogLabel` 최소 높이)만 바뀌었다. `git diff --check` 통과.
- E2E 최종 코드: score-practice·layout/score 106 통과, layout/practice·practice-record·i18n-lang 145 통과.
- E2E CSS 한 줄 수정 전: score·score-align·score-editor·practice-record·instrument-practice·player-category·remote-player·i18n-lang·trails-record 89 통과.
- 로컬 앱(node server.js, 가짜 API + 합성 악보)을 1280 라이트·다크, 1000, 768, 390, 360 폭에서 조작하고 구간 시트·이름 창·고치기 창·프리셋 시트를 화면으로 확인했다.
- 미실행: 전체 회귀(주니어 4단계에서 1회), 실제 서버·DB와 연결한 구간 저장, 실제 YouTube·마이크·Drive·실기기, 커밋·push·PR·CI.

## DC-3b 주니어 4단계 (2026-12-25 Mac · Claude)

- 변경 목록 20개가 `git status`와 일치했다. 빌드·`npm test`(662 통과·5 스킵), 전체 E2E 1,560 통과·1 실패(`E3-①` Mac 기존, 기준 커밋에서도 재현). 제품·테스트 코드는 고치지 않았다. [결과](결과/DC-3b.md)
- 다음: 사용자 머지 → `main`을 `git pull --ff-only` → DP-1(PRACTICE) 시니어 구현([구현 명세 §6.4](명세/DC_구현명세.md)).

## DP-1a 시니어 구현 (2026-12-25 Mac · Claude)

사용자가 DP-1을 **2개로 분할**(1a 허브·CORE·PRO·공통 부품 / 1b ALL 8탭)하고 BPM을 **모든 연습 30~220**으로 통일하기로 정했다. PR #174 머지(`42cbb0e4`) 뒤 main을 동기화하고 `step/DP-1`을 만들었다. main CI run 51743792134와 배포 run 51744661344 성공을 확인했다. 마감 종류는 **최소 step**이다. 서버 API·DB와 DP-2 이후 화면은 건드리지 않았다. 계약은 [화면 계약 §6](명세/화면계약_악기연습실.md)이다.

### 변경 파일 (미커밋)
- 제품: `components/chords/PracticeConsole.tsx`·`PracticeConsole.module.css`(새 파일: 계기판·5도권 칸·지판 틀·범례·조작줄), `GuidedPractice.tsx`·`GuidedPractice.module.css`, `GuidedSettingsDialog.tsx`, `guidedMusic.ts`, `usePracticeSettings.ts`, `ChordDiagrams.tsx`, `pages/ChordsPage.module.css`, `lib/i18n/{ko,en,ja}.mts`
- 테스트: `test/dp1_guided_music.test.js`(새 파일), `test/e2e/instrument-practice.spec.js`, `test/e2e/layout/instrument-practice.spec.js`, `layout/chords.spec.js`
- 문서: `명세/화면계약_악기연습실.md` §6, `명세/DC_구현명세.md` §6.4(BPM 범위), 이 파일, 인수인계 메모

### 동작에서 알아 둘 것
- 멈춘 뒤 ▶는 화면에 보이는 근음에서 이어진다. 전에는 처음 고른 루트로 돌아갔다. 근음·항목·값을 바꾸면 멈추고 바퀴가 0이 된다.
- `−`/`+`는 재생을 멈추지 않고 다음 음부터 적용한다. 숫자 직접 입력은 멈춘다.
- 진행 칸으로 바꾼 메이저/마이너는 화면에서만 유지하고, 설정 창에서 `적용`해야 계정에 저장한다. `usePracticeSettings`에 `onSaved`를 더했다.
- 음 색을 근음·가이드톤(3·7도)·그 밖으로 나눴다. 전에는 근음이 아닌 음이 모두 가이드톤 색이었다. ALL 탭의 음 분류는 1b에서 맞춘다.
- `NeckSvg`·`FretboardSvg`에서 나무 면과 점 장식을 뺐다. ALL의 가로 지판도 함께 바뀌었고, NOTES가 쓰는 `ChordBoxSvg`는 그대로다. `--wood`·`--wood-line`·`--string` 토큰은 명세대로 남겼지만 지금 쓰는 곳이 없다.
- 시안에 없는 범례 `시작 근음`은 이미 있던 점선 고리를 설명하려고 더했다.
- 보정: 세 자리 BPM은 820px 이하에서 32px, 379px 이하에서는 시작 스케일 칸이 한 줄을 따로 쓴다.

### 흐름 점검 (결과 파일로 옮길 것)
- F1 다음 행동: 허브는 세 칸, 안쪽은 ▶ 하나가 대표 행동이다.
- F2 결과 표시: 재생하면 음 번호·지금 칠 음·5도권 칸이 움직이고 한 패턴이 끝나면 바퀴가 오른다.
- F3 되돌리기: 설정은 닫으면 취소. 값 칸은 끝에서 처음으로 돌고, 설정의 `지금 항목`에서 바로 고른다.
- F4 누름 수: 허브 → 재생 2번, 근음 5도 위 1번, 항목 바꾸기 1번.
- F5 이상 상태: 잘못된 BPM은 이유를 적고 ▶를 막는다. 보이싱 없는 근음, 소리 실패, 설정 충돌·오프라인·401은 기존 안내를 유지한다.

### 검증 (2026-12-25 Mac, 최종 코드)
- `npm run build`(tsc 포함) 성공. `npm test` 670건 중 통과 665·건너뜀 5·실패 0. `git diff --check` 통과.
- E2E 390 통과·실패 0: instrument-practice·chords_caged·chords_nps·chords_scroll·chords_instruments 36, layout/chords·theme-footer 91, layout/chords_instruments·progression-play·layout/progressions·layout/side-bar·i18n-lang·layout 132, layout/instrument-practice·layout/shell·layout/ui-polish 131.
- 로컬 앱(node server.js, 가짜 API)을 1280, 900 다크, 390, 390 다크 영어, 320 일본어로 조작해 허브·재생·설정·건반·왼손 베이스·더블 스탑·ALL 지판을 화면으로 확인했다. 이때 찾아 고친 것: 데스크톱 스케일 이름 겹침, 1280px 지판 넘침, 악기를 바꾼 뒤 지판 위치.
- 미실행: 전체 회귀(DP-1b 끝에서 1회), 실제 서버와 연결한 설정 동기화, 실제 소리 청취, 실기기, 커밋·push·PR·CI.

### DP-1b 시작 때 물을 것
- 보이싱 매트릭스: 지금은 코드 성질별 그림이 나오고 눌러 성질을 고른다. 시안은 전위 4장이다. 성질 선택을 둘 자리를 정해야 한다.
- 드롭은 시안 3종, 실제 6종이다. 선택지는 줄이지 않는다.

## DP-1a 주니어 4단계 (2026-12-25 Mac · Claude)

- 변경 목록 20개가 `git status`와 일치했다. 빌드·`npm test`(665 통과·5 스킵), PRACTICE·chords·layout 관련 E2E 1,040 통과. 제품·테스트 코드는 고치지 않았다. [PR #175](https://github.com/choise-hun/doloop/pull/175) CI run 51746416211 통과, Codex 코드 리뷰 지적 0건. [결과](결과/DP-1a.md)
- 다음: 사용자 머지 → `main`을 `git pull --ff-only` → DP-1b(ALL 8탭) 시니어 구현. 시작 때 위 "DP-1b 시작 때 물을 것"부터 묻는다.

## DP-1b 시니어 구현 (2026-12-25 Mac · Claude)

PR #175 머지(`ad4d7f78`) 뒤 main을 동기화하고 `step/DP-1b`를 만들었다. main CI run 51747292179와 배포 run 51748190214 성공을 확인했다. 마감 종류는 **중간 step DP-1의 끝**이다. 서버 API·DB와 DP-2 이후 화면은 건드리지 않았다. 계약은 [화면 계약 §7](명세/화면계약_악기연습실.md)이다.

사용자 결정(2026-12-25): ① 매트릭스의 성질은 그림 아래 칩 9개, 전위는 그림 4장을 눌러 고른다. ② 매트릭스 ▶는 전위 4개를 돌고, 설정의 자동 전환(처음 값 끔)을 켜면 바퀴마다 다음 성질로 간다. ③ 시안에 없는 기존 그림·카드는 지우지 않고 조작줄 아래에 이어 둔다. 드롭은 6종 그대로다.

### 변경 파일 (미커밋 31개: 코드·테스트 27, 문서 4)
- 제품 새 파일: `components/chords/AllParts.tsx`·`AllParts.module.css`(배치·탭 줄·카드·설정 줄), `allMusic.ts`(전위 모양·키 순환·음 분류), `usePracticeLoop.ts`(공용 재생 반복·BPM)
- 제품 수정: `pages/ChordsPage.tsx`·`ChordsPage.module.css`, `components/chords/ProgressionPlayTab.tsx`, `PracticeConsole.tsx`·`PracticeConsole.module.css`, `ChordDiagrams.tsx`, `guidedMusic.ts`, `lib/i18n/{ko,en,ja}.mts`
- 테스트 새 파일: `test/dp1b_all_music.test.js`, `test/e2e/support/all-practice.js`
- 테스트 수정: `test/design_rules.test.js`, `test/r2_chords.test.js`, `test/e2e/`의 `chords_caged`·`chords_instruments`·`chords_nps`·`chords_scroll`·`instrument-practice`·`progression-play`, `test/e2e/layout/`의 `chords`·`chords_instruments`·`side-bar`
- 문서: `명세/화면계약_악기연습실.md` §7, `명세/DC_구현명세.md` §6.4, 이 파일, 인수인계 메모

### 동작에서 알아 둘 것
- 8탭의 재생이 `usePracticeLoop` 하나를 쓴다. ▶를 누르면 첫 음이 바로 나고, 설정을 열거나 탭·악기·값을 바꾸면 멈춘다. 줌·위치와 BPM `−`/`+`는 멈추지 않는다.
- 선택칸은 화면에서 설정의 `지금 탭`으로 옮겼다. 고르면 바로 반영되고 `적용`은 닫기만 한다.
- 2-5-1 탐색 ▶는 전에 한 번만 치고 끝났고 이제 반복한다.
- 음 분류를 1a와 맞췄다: 근음 / 3·7도 / 그 밖 / 지금 칠 음. 폼에 든 음의 굵은 테두리는 가이드톤과 구별되지 않아 뺐다.
- `FretboardSvg`를 지우고 `NeckSvg` 하나로 합쳤다.
- 전부터 내용이 빈 접힘 영역 `#cc-alllist`(탑노트 5도권의 도미넌트 목록)는 그대로 두었다.

### 테스트 기대값을 바꾼 이유
승인된 새 배치·계약에 따라 바꿨다. 검사를 끄거나 `known` 예외를 더하지 않았다.
- `#sc-*`·`#mx-*` 등 선택칸은 설정을 연 뒤 고른다. AS-1은 접근 이름에 더해 **선택지 수**를 엔진 목록과 비교한다.
- 재생 상태는 `aria-pressed`가 아니라 1a와 같은 `data-playing`으로 본다. 첫 음이 바로 나므로 NP-2 재생의 대기 시간을 줄였다.
- DS23-C1·C2·C4는 "상자 카드·필 1개" 대신 카드 없음·밑줄 탭·탭마다 ▶ 1개를 본다. DS23-C3은 한 버튼 줄의 곡률이 하나인지 본다.
- 악기 버튼·칩은 DC-1 공통 32px이고 누르는 높이는 `::after`로 넓힌다. 그림 카드는 `figure`가 아니라 `button`이다.

### 흐름 점검 (결과 파일로 옮길 것)
- F1 다음 행동: 탭마다 ▶ 하나가 대표 행동이다. 진행 연주의 빈 상태는 입력과 기본 진행 10개다.
- F2 결과 표시: 재생하면 번호와 지금 칠 음(매트릭스는 전위 그림)이 움직이고 끝나면 바퀴가 오른다.
- F3 되돌리기: 값 칸은 끝에서 처음으로 돈다. 진행 입력은 뒤로가기로 앞 진행에 돌아간다. 설정·진행 고르기는 Esc로 닫히고 연 버튼으로 초점이 돌아온다.
- F4 누름 수: 탭 → 재생 2번, 성질·전위 1번, 긴 목록은 톱니 → 목록 → 값 3번(전보다 1번 늘었다).
- F5 이상 상태: 잘못된 BPM·칠 수 없는 모양·해석 없음·읽을 수 없는 코드는 이유를 적고 ▶를 막는다.

### 검증 (2026-12-25 Mac, 최종 코드)
- `npm run build`(tsc 포함) 성공. `npm test` 675건 중 통과 670·건너뜀 5·실패 0. `git diff --check` 통과.
- E2E 280 통과·실패 0: chords_caged·chords_instruments·chords_nps·chords_scroll·progression-play·i18n-lang 24, instrument-practice·theme-footer 38, layout/chords 91, layout/chords_instruments·layout/side-bar·layout/instrument-practice 127.
- 새 검사: `DP1B-L1`(8탭 × 320~1280px 8조합, 배치 순서·겹침·글자 넘침·가로 넘침), `DP1B-S1`~`S5`(전위 순환·자동 전환, 잘못된 BPM, 개방현, 진행 입력), 계산 단위 테스트 5건.
- 로컬 앱(`node server.js`, 가짜 API)에서 8탭을 390·1280 라이트로 보고, 다크·영어·일본어·320·900은 탭을 골라 보았다. 재생·설정·건반·베이스·진행 입력도 조작했다.
- 이때와 새 검사에서 찾아 고친 결함: 재해석에서 1프렛 칸이 개방현 칸을 덮어 개방현을 찍을 수 없던 것, 320px 일본어 진행 연주의 가로 넘침, 건반 재해석 카드가 768px에서 줄이 갈린 것, 탭 이름이 단어 중간에서 끊긴 것.
- 미실행: 전체 회귀(4단계에서 1회), 실제 서버 연결, 실제 소리 청취, 실기기, 커밋·push·PR·CI.

## DP-1b 주니어 4단계 (2026-12-25 Mac · Claude)

- 변경 목록 31개가 `git status`와 일치했다. 빌드·`npm test`(670 통과·5 스킵), 전체 E2E 1,594 통과·1 실패(`E3-①` Mac 기존). [PR #176](https://github.com/choise-hun/doloop/pull/176) Codex P2 3건을 고치고 `DP1B-S6`~`S8`을 더했다. [결과](결과/DP-1b.md)
- 다음: 사용자 머지 → `main`을 `git pull --ff-only` → DP-2(TRAILS) 시니어 구현([구현 명세 §6.5](명세/DC_구현명세.md), K11·K12).

## DP-2 시니어 구현 (2026-12-25 Mac · Claude)

PR #176 머지(`6dd2fd5b`) 뒤 main을 동기화하고 `step/DP-2`를 만들었다. main CI run 51756922546과 배포 run 51757805389 성공을 확인했다. 마감 종류는 **최소 step**(전체 회귀 없음)이다. 서버 API·DB와 DP-3 이후 화면은 건드리지 않았다. 계약은 [화면 계약 §5](명세/화면계약_TRAILS기록.md)다.

### 변경 파일 (미커밋)
- 제품 새 파일: `frontend/src/lib/takeAudio.ts`(녹음 읽기·파형 계산·곡별 테이크 모으기), `frontend/src/components/songRecord/TakeCompare.tsx`·`TakeCompare.module.css`(처음·최근 비교)
- 제품 수정: `frontend/src/pages/LogPage.tsx`·`LogPage.module.css`, `frontend/src/components/common/IconButton.tsx`(`filter` 아이콘), `MoreMenu.tsx`(`icon` 선택 속성), `frontend/src/lib/i18n/{ko,en,ja}.mts`
- 테스트: 새 `test/dp2_take_audio.test.js`·`test/e2e/trails-songs.spec.js`, 수정 `test/e2e/layout/log.spec.js`
- 문서: `명세/화면계약_TRAILS기록.md` §5, 이 파일, 인수인계 메모
- **다른 저장소(`~/config`):** `redo/docs/rules/frontend-design.md` 아이콘 대응표에 필터 한 줄. 미커밋이다
- **제외:** `명세/YT_구현명세.md`는 다른 작업 것이다. `git add -A`를 쓰지 않는다

### 동작에서 알아 둘 것
- 명세가 말한 `SongRecordParts.*`는 바꾸지 않았다. PLAYER와 곡 상세가 함께 쓰고, 비교 줄은 새 부품으로 충분했다.
- 테이크 수는 곡 목록 응답에 없어 `GET /sessions`를 366일씩 나눠 읽어 센다. 기록이 많은 계정에서는 곡 탭의 요청이 커진다. 느리면 서버 목록에 테이크 수를 넣는 변경을 따로 제안한다.
- 곡을 펼치면 두 녹음 파일을 내려받는다. Drive 녹음은 연결된 동안에만 미리 읽는다. 20MB가 넘는 파일은 파형 없이 재생만 한다.
- 곡 이름을 누르면 전에는 곡 상세로 갔고 이제 펼친다. 상세는 `곡 기록 모두 보기 →`로 한 번 더 누른다(K12).

### 시안과 다른 곳
| 곳 | 이유 |
| --- | --- |
| 이번 주·이번 달이 `2.2h`가 아니라 `1시간 30분` | 계약의 기존 시간 형식 유지 |
| 세션 카드가 시안보다 길다 | 듣기·구간 완료·삭제·메모 등 기존 기능 유지 |
| 날짜 줄과 곡 줄에 여백·구분선이 있다 | 시안 화면에서는 초기화 CSS가 지운 값이다(명세 §2.1, 적힌 값이 기준) |
| 곡 목록 맨 위 2px 선이 없다 | 개요 줄의 2px 선과 겹쳐 두 줄로 보인다 |
| 펼친 영역에 누적 시간·메모·링크·`⋯` | K11·K12와 기존 기능 |

### 흐름 점검 (결과 파일로 옮길 것)
- F1 다음 행동: 곡 줄 → 비교 줄이 대표 행동이고, 이어서 연습과 모두 보기가 그 아래 있다.
- F2 결과 표시: 재생 중인 쪽이 먹색이 되고 `0:01 / 0:32`로 위치가 움직인다. 걸린 필터는 칩으로 보인다.
- F3 되돌리기: 줄을 다시 누르면 접히고 재생도 멈춘다. 필터는 칩으로 푼다. 상세에서 뒤로 오면 펼친 곡이 남는다.
- F4 누름 수: 비교 듣기 2번(전에는 상세에서 A·B를 고르고 듣기까지 6번 이상). 곡 상세 2번(전 1번), 상태 변경 3번(전 2번).
- F5 이상 상태: 테이크 0개·1개, 조회 실패(숫자를 비우고 다시 시도), 재생 실패(다시 누르면 새로 받음), 빈 필터 결과.

### 검증 (2026-12-25 Mac, 최종 코드)
- `npm run build`(tsc 포함) 성공. `npm test` 통과 673·건너뜀 5·실패 0. `git diff --check` 통과.
- E2E 97 통과·실패 0: trails-songs, trails-record, xss, practice-record, theme-footer, i18n-lang, layout/log, layout/share-dialog.
- 로컬 앱(`node server.js`, 가짜 API)에서 날짜 선택·다음 달·펼치기·재생·필터·상세 왕복을 조작했다. 390·1280 라이트를 시안과 나란히 보고 다크, 영어·일본어 320·390도 확인했다. 캡처는 Git 제외 경로 `test-results/dp2/`에 있다.
- 미실행: 전체 회귀(DP-4 끝에서 1회), 실제 서버 연결, 실제 Supabase·Drive 녹음의 파형과 소리, 실기기(iOS에서 webm 녹음은 파형이 평평할 수 있다), 커밋·push·PR·CI.

### 4단계 (2026-12-25 Mac · Claude)
[PR #177](https://github.com/choise-hun/doloop/pull/177)를 열었다. 메모 저장 실패 때 초안이 사라지는 결함 1건을 고쳤다(`DP2-S8`). 검증·CI·리뷰는 [결과/DP-2](결과/DP-2.md). `~/config` `9f27240` push.
- 다음: 사용자 머지 → `main`을 `git pull --ff-only` → DP-3(FEED) 시니어 구현([구현 명세 §6.5](명세/DC_구현명세.md), K13~K15).

## DP-3 시니어 구현 (2026-12-25 Mac · Claude)

PR #177 머지(`c0953e5f`) 뒤 main을 동기화하고 `step/DP-3`을 만들었다. 마감 종류는 **최소 step**(전체 회귀 없음)이다. 서버 API·DB와 DP-4(NOTES)는 건드리지 않았다. 계약은 [화면 계약 §8](명세/화면계약_FEED.md)이다.

### 먼저 알 것: main CI 실패와 배포 누락
- PR #177 머지 뒤 main CI [run 51763829008](https://github.com/choise-hun/doloop/actions/runs/51763829008)이 실패해 배포 run 51764480164가 건너뛰어졌다. **DP-2는 아직 운영에 없다.**
- 원인은 제품이 아니라 테스트다. DP-2가 곡 삭제를 펼친 영역의 `⋯`로 옮겼는데 `community.spec.js`의 `S3b4-P10t` 4건이 옛 위치를 눌렀다. PR #177의 마지막 커밋은 문서만 바꿔 E2E가 생략됐다.
- 이 브랜치에서 4건을 고쳤다. DP-3 PR이 머지되면 main CI와 배포(DP-2 포함)를 함께 확인한다.

### 사용자 결정 (2026-12-25)
- 범위에 `EpisodeLogCard.*`, `cardAudio.ts`, `takeAudio.ts`를 더한다.
- 기록 카드는 시안대로 썸네일을 빼고, 진행률은 `⋯` 안에 글자로 옮긴다.

### 변경 파일 (미커밋. `c4d761f5`·`02a2d973`·`b89600d3`은 별도 커밋됨)
- 제품: `frontend/src/pages/CommunityPage.tsx`·`.module.css`, `frontend/src/components/community/`의 `CommunityParts.tsx`·`Community.module.css`·`EpisodeLogFeed.tsx`·`.module.css`·`EpisodeLogCard.tsx`·`.module.css`, `frontend/src/lib/cardAudio.ts`·`takeAudio.ts`, `frontend/src/lib/i18n/{ko,en,ja}.mts`(안 쓰는 문구 5개 삭제)
- 테스트: `test/card_audio.test.js`, `test/e2e/community.spec.js`·`cm-ui.spec.js`·`ops.spec.js`, `test/e2e/layout/community.spec.js`·`ui-polish.spec.js`
- 문서: `명세/화면계약_FEED.md` §8, 이 파일, 인수인계 메모
- **다른 저장소(`~/config`):** `redo/docs/rules/frontend-design.md` 아이콘 대응표의 검색 줄. 미커밋이다. 그 저장소의 다른 변경(`*/AGENTS.md`·`*/CLAUDE.md` 등)은 이 작업 것이 아니므로 이 파일만 커밋한다
- **제외:** `명세/YT_구현명세.md`는 다른 작업 것이다. `git add -A`를 쓰지 않는다
- 범위에 적힌 `CurationRows.tsx`는 배치를 바꿀 것이 없었다(선반 순서가 이미 계약과 같다). 버튼 수정 커밋에만 들어 있다

### 동작에서 알아 둘 것
- 녹음 주소는 기존 API를 그대로 쓴다. 재생은 주소로 바로 시작하고, 파형은 같은 파일을 따로 한 번 더 받아 그린다. 그래서 재생이 늦어지지 않지만 처음 누른 카드는 파일(최대 10MB)을 두 번 받을 수 있다.
- 파형은 화면을 새로 열기 전까지 남고, 계정이 바뀌면 지운다.
- 신고 창을 `document.body`에 띄운다. 카드가 `container`라 일부 브라우저에서 창이 카드 안에 갇힐 수 있어서다.
- 운영자 톱니가 돌아왔고(K15) 계정 메뉴 `운영자 관리`도 남아 있다.

### 시안과 다른 곳
| 곳 | 이유 |
| --- | --- |
| 390px 2열 카드에서 날짜가 이름 아래, 길이·좋아요가 파형 아래 | 안쪽 폭 약 145px에 한 줄로 들어가지 않는다(보정) |
| 359px 이하 `LOGS`는 1열 | 같은 이유 |
| 820px 이하라도 마우스가 있으면 좌우 버튼이 보인다 | 마우스로는 스와이프할 수 없다. 터치 기기는 시안대로 숨긴다 |
| 이달의 곡에는 순위 숫자가 없고 구간이 보인다 | 서버가 순위를 주는 것은 `담기 Top 5`뿐이다 |
| 폴더 표지에 마우스를 올리면 담기 원이 나온다 | 기존 기능 유지 |
| 검색 안내 문구 | 기존 문구 유지 |
| 톱니·크리에이터·팔로잉 선반·`⋯`·좋아요 | K13~K15 |

### 흐름 점검 (결과 파일로 옮길 것)
- F1 다음 행동: 머리에 검색과 보기 전환만 있고, 표지의 `+`와 카드 ▶가 각 선반의 행동이다.
- F2 결과 표시: 재생 중인 카드만 원과 파형이 먹색이 된다. 담기는 시트 안에 결과가 나온다.
- F3 되돌리기: ▶를 다시 누르면 멈춘다. 메뉴·신고 창은 Esc로 닫히고 `⋯`로, 운영 화면은 톱니로 포커스가 돌아간다.
- F4 누름 수: 곡 담기 2번(터치는 전에 꾹 누르기로만 가능), 동료 녹음 1번, 공유 시작 1번, 신고 3번 + 입력. 진행률 확인은 0번에서 1번이 됐다.
- F5 이상 상태: 녹음 없음, 파형 읽기 실패(재생 유지), 재생 실패, 사라진 글, 빈 검색·빈 피드.

### 검증 (2026-12-25 Mac)
- 최종 코드: `npm run build`(tsc 포함) 성공, `npm test` 통과 674·건너뜀 5·실패 0, `git diff --check` 통과, E2E 234 통과·실패 0(community, cm-ui, layout/community).
- 메뉴 위치·표지 그림의 마지막 수정 직전 코드: ops, layout/ui-polish, trails-songs, trails-record, xss, i18n-lang, theme-footer, layout/home·log·share-dialog 통과.
- 로컬 앱(`node server.js`, 가짜 API)에서 담기·재생·`⋯`·신고 창·검색을 조작했다. 390·1280을 시안과 견줘 보고 다크, 영어 320도 확인했다. 캡처는 Git 제외 경로 `test-results/dp3/`에 있다. 여기서 `⋯` 메뉴가 왼쪽 열에서 화면 밖으로 잘리는 결함을 찾아 고쳤다(`DP3-S4`).
- 미실행: 전체 회귀(DP-4 끝에서 1회), 실제 서버와 실제 Supabase 녹음의 파형(CORS)·소리, 실기기, 커밋·push·PR·CI.
- 버튼 수정(사용자 지시, **커밋 `c4d761f5`, push 전**): 신고 창과 피드의 `다시 시도`·`더 보기`·로그인이 없는 클래스 `ghost`·`cta`를 써서 브라우저 기본 모양이던 것을 공용 버튼으로 바꿨다. 이 커밋만 따로 빌드와 cm-ui 63건 통과, DP-3 변경까지 합친 코드는 `npm test` 674·E2E 235(community, cm-ui, layout/community) 통과. 이 커밋에 DP-3의 나머지 변경은 들어 있지 않다.
- 기본 모양 전수조사(사용자 지시, **커밋 `02a2d973`, push 전**): 모든 `.tsx`의 클래스 정적 대조와, E2E 1,610건이 여는 화면의 계산 스타일 수집으로 찾았다. 세션 카드(TRAILS·PLAYER)·연습 세션 공유 창·Profile 84일 집계의 버튼과, 프리셋·구간 시트·악보 쪽 목록·노트 뷰어 입력칸의 기본 글꼴을 고쳤다. 다시 수집해 기본 모양 0건. 재발은 `test/design_rules.test.js` DR-12가 막는다. TRAILS 화면은 필 버튼 금지(TR-L1)라 세션 카드 버튼은 3px 사각이다.
- `note-editor.spec.js` E3-① 해결(사용자 지시, **커밋 `b89600d3`, push 전**): Mac에서 `Control+End`가 커서를 옮기지 않던 테스트 문제다. Mac만 `Meta+ArrowDown`을 쓰게 했다. 10회 반복과 노트 편집 E2E 54건 통과. 이제 Mac에서도 통과해야 한다.

### 4단계 (2026-12-25 Mac · Claude)
[PR #178](https://github.com/choise-hun/doloop/pull/178)를 열었다. 결함 2건(톱니 뒤로가기 뒤 포커스, 노트 뷰어 버튼 글꼴)을 고쳤다. 시니어 기록의 "기본 모양 0건"에서 노트 뷰어 버튼 글꼴이 빠져 있었다. 검증·CI·리뷰는 [결과/DP-3](결과/DP-3.md).
- 다음: 사용자 머지 → main CI와 배포(DP-2 포함) 확인 → `main`을 `git pull --ff-only` → DP-4(NOTES) 시니어 구현([구현 명세 §6.5](명세/DC_구현명세.md), K16~K19). 중간 step 끝이라 DP-4의 4단계에서 전체 회귀를 1회 돌린다.

## DP-4 시니어 구현 (2026-12-25 Mac · GPT)

#178 머지 0bfa477b, main CI 51772416291·Cloud Run 51773076145 성공(이미지 교체·트래픽·smoke 포함). main git pull --ff-only 후 step/DP-4. 사용자 승인으로 700줄 초과·공용 머리/진행 행과 CSS·noteWorkspace.mts·DocViewer.tsx·연습 함수 추가 포함 단일 단계. 계약 §7 참조.

| 상태 | 390·768 / 1150·1280 | 배치 약속 |
| --- | --- | --- |
| 비로그인·무료·PRO·빈 목록·실패·혼합 | 칩 1열 / 왼쪽 목록과 오른쪽 자료 | 제목과 탭 시작선, 별과 UPLOAD 중심, 노트북과 필터 윗선, 64px 행 종류와 날짜 중심 |
| 문서·쓰기·오류 | 아래 시트 / 오른쪽 420px | 패널 머리와 ⋯·닫기, 호출 행 초점 복귀 |
| 진행 시드·긴 제목·검색·빈 통계 | 모두 한 열 | 탭·범위·검색·목록 시작선, 통계 최대 3칸 |

### 변경 파일·동작 (미커밋)

- `frontend/src/pages/NotesPage.tsx`·`NotesPage.module.css`, `components/notes/NotesHeader.tsx`·`NotesHeader.module.css`·`NoteFolderNav.tsx`(이하 frontend/src 기준). 기존 설명은 접근 이름으로 유지, NOTES 라벨·제목·별·UPLOAD ⌄·보기 탭, 노트북 개수·색·저장량·칩, 영상 # 태그 펼침, 진행에서 jobs/block/upload 1회 진입. 노트북 드래그와 무료 잠금 유지.
- `lib/noteWorkspace.mts`의 종류 판별·필터, `components/notes/NoteCard.tsx`의 64px 행·Sheet·메타·AI 요약과 영상 재생·PDF/이미지 첫 페이지·전체 화면·머리 ⋯. 기존 canvas 지원 형식(PDF/PNG/JPEG/WebP)에만 연습 모드. `components/notes/DocViewer.tsx`에서 `components/notes/notePractice.ts`(신규, 반드시 포함)로 악보 복사·Drive 업로드·중복 재사용을 분리했다. 패널 해제·세션 교체 시 요청을 취소하고 늦은 이동을 막는다.
- `pages/ProgressionsPage.tsx`·`ProgressionsPage.module.css`, `components/progressions/ProgressionRow.tsx`·`Progressions.module.css`. 범위 칩, 검색 필과 정렬 아이콘, 비율로 전체 통계 펼침(#progTaste 직접 진입 유지), 24px 코드·연습실과 연결된 원본 노트. 검색 전 범위의 tasteStats.patterns 상위 3개까지만 사용. 같은 횟수의 부분 묶음은 기존 dropContained가 제외한다.
- `lib/i18n/{ko,en,ja}.mts`. 진행 넣기 앞 + 제거, 검색 안내를 진행·곡 찾기로 변경. 노트·영상·이미지·전체 화면으로 열기·연습실·원본 노트 추가. 기타는 전체에서 FILE. 서버 API·DB 변경 없음.
- `test/e2e/{layout/notes,layout/progressions,layout/ui-polish,notes-workspace,notes-form,note-editor,progressions,i18n-lang,xss}.spec.js`. 전체 test/e2e 검색 후 제목 링크·태그·자료 필터·재생·⋯·취향 통계와 메타/XSS 단언을 새 경로로 이전했다. 이동·이름·삭제·초점·PDF 픽셀·연습 요청·지연/계정 전환·머리 진입·정렬·비율 검사. 계약 `명세/화면계약_NOTES워크스페이스.md` §7, 이 파일, `인수인계_메모.md` 갱신.

### 비교·흐름 점검 (4단계 결과 파일로 옮길 것)

`PORT=3184 node server.js` + Chromium 가짜 API. `test-results/dp4/`(Git 제외)에서 390·1280 × light·dark × nb·prog와 같은 이름의 ref를 비교했다. 시안의 버튼 초기화만 §2.1대로 메모리에서 보정. 공통 검사 8화면 실패 0, 320·360 양쪽 보기에서도 실패 0, 문서 폭=뷰포트 폭, 정렬 목록 안쪽 표시.

| 비교 | 로컬 결과와 차이 |
| --- | --- |
| 제목·탭·선·색 | 제목 36/56px, UPLOAD 48px·3px, 현재 탭 3px, 목록 2px·행 1px, 밝고 어두운 토큰 적용. 시안 기기 상태줄은 제외, 기존 앱 테마 푸터 유지 |
| 노트북 | 390 가로 칩 끝 +, 1280 왼쪽 256px, 행 64px·종류 40px·제목 15px. 실제 날짜·노트북 한도와 작업 수 유지. G3 예외는 제목·노트북 메타 한 줄만, 패널에 전문 |
| 패널 | 아래 시트/420px 오른쪽. 시안 그림 자리에 테스트 PDF 첫 페이지와 PNG를 실제 렌더링. 제목 옆 ⋯, 연습 모드와 전체 화면은 아래 고정 |
| 진행 | 정렬·편집 메뉴와 기존 범위 개수·키·로마숫자·메모가 남아 시안보다 행이 길 수 있다. 예시 비율 대신 표본 3건 중 2건의 1묶음 67% 표시 |

- F1·F2 행 전체로 열고 메뉴에서 수정한다. 선택 칩·필터 수와 패널, 작업 중 잠금·오류로 피드백을 준다.
- F3 배경/X/Esc로 닫기, 원래 행 또는 제거 뒤 목록 초점. 연습 요청 중 Esc·계정 전환은 지연 응답을 폐기한다.
- F4 전체 화면·연습 모드는 각 2번, 삭제는 행 → ⋯ → 삭제 후 확인, 이동은 행 → ⋯ → 이동 대상 선택·저장, 진행 연습실은 1번.
- F5 빈 결과·권한·지연·재시도·세션 전환, 좁은 폭 줄바꿈을 확인했다. 실제 서비스와 Drive 파일은 검증하지 않았다.

### 검증과 재개

- 이전 빌드에서 `npx playwright test layout/notes.spec.js layout/progressions.spec.js -g DP4` 3건 실패(행 2·비율 1). 이후 기존 UI 검사와 G3·DR-6·번역 검사 지적 수정. 비율 표본의 중복 패턴 3개 예상은 stats.mts의 dropContained를 확인해 실제 독립 묶음 1개로 바로잡았다.
- 중간 E2E 297/298, 진행 → 작성 창 미표시 1회. 단독 6회 재현되지 않아 원인 단정 안 함. 경로별 독립 테스트로 분리하고 첫 항목에 layout effect로 초점을 주며 이동과 1회 소비를 모두 검사한다.
- 최종 `npm run build`(tsc + Vite) 종료 0. dist/index.html·assets/index-CAhq8Zm2.js·index-BTZ50crU.css 확인. Vite CJS·config.js·큰 청크 경고. `git diff --check` 통과.
- `node --test test/{ch5_progressions,ch5b_progression_play,ch7c_note_link_taste_filter,design_rules,i18n,m21b_note_form,nt2a_note_upload}.test.js` 82 통과, `node --test test/r0_core.test.js` 4 통과.
- 최종 `npx playwright test 'layout/notes.spec.js|layout/progressions.spec.js|/notes-workspace.spec.js|/notes-form.spec.js|/note-editor.spec.js|layout/ui-polish.spec.js|/xss.spec.js|/i18n-lang.spec.js|/progressions.spec.js|/progression-play.spec.js|/note-viewer.spec.js|/notes-range.spec.js|/beta-badge.spec.js|/global-nav.spec.js' --workers=10 --reporter=list` 302 통과, 종료 0. 별도 `npx playwright test /notes-workspace.spec.js /score.spec.js -g 'DP4|SC3-E[78]'` 7 통과(중복 제외 기존 뷰어 SC3-E7·8 2건, 이후 진행 메뉴 초점 변경). 390에서 PNG 첫 파일 ID 전달과 SCORES URL, 390·1280 X·배경 클릭 후 호출 행 복귀도 확인.
- 미실행: 실제 계정·서버·Drive·실기기, 전체 회귀, 커밋·push·PR·DP-4 CI/배포. 타깃 한정으로 Node 전체를 실행하고 미추적 파일도 복사하는 RemoteBuild verify는 제외. Mac 로그 /tmp/dp4build, /tmp/dp4node, /tmp/dp4core, /tmp/dp4e2e, /tmp/dp4quick.
- 다음은 주니어 4단계(중간 step 끝). 전체 회귀 1회, 결과/DP-4.md 작성, 승인 파일만 게시하고 CI·리뷰 판정. 미추적 명세/YT_구현명세.md는 제외한다.

## DP-4 주니어 4단계 (2026-12-25 Mac · Gemini)

- `step/DP-4`(기준 `0bfa477b`)의 승인 변경 28개(수정 27개 + 신규 `frontend/src/components/notes/notePractice.ts`)가 계약·진행 기록과 일치함을 확인했다. 미추적 `개발산출물/명세/YT_구현명세.md`는 제외한다.
- 시니어 로그(`/tmp/dp4build`, `/tmp/dp4node`, `/tmp/dp4core`, `/tmp/dp4e2e`, `/tmp/dp4quick`)에서 최종 빌드·Node 86건·타깃 E2E 302건·추가 7건(기존 뷰어 `SC3-E7`·`SC3-E8` 2건 포함) 통과를 확인했다.
- 중간 step 끝 전체 회귀 1회 실행: `npm test` 675 통과·5 건너뜀·0 실패, `npm run test:e2e -- --workers=10 --reporter=dot` 1,619 통과·1 실패(`layout/notes.spec.js:203` `UX11`). `UX11` 단건 3/3 및 `layout/notes.spec.js` 58/58 재실행 통과(부하성 일시 지연 판정). 상세는 [결과/DP-4](결과/DP-4.md).
- 제품·테스트 코드 수정 없음. [PR #179](https://github.com/choise-hun/doloop/pull/179)(제품 head `8fe0dd01`) [CI run 51779171564](https://github.com/choise-hun/doloop/actions/runs/51779171564) 5 성공·1 스킵·0 실패, Codex 코드 리뷰 지적 0건·미해결 스레드 없음. 사용자 머지 대기.
