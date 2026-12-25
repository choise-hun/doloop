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

이번 승인 범위는 **DC-1**이다. DC-2부터는 앞 PR이 머지된 뒤 시작한다.

## 단계 표

| 단계 | 범위 | 입력 | 끝난 것으로 보는 기준 | effort | 상태 |
| --- | --- | --- | --- | --- | --- |
| **DC-1** 토대 | 토큰, 공통 요소, 전역 틀 | 명세 §3·§4·§6.1 | 전 화면이 라이트·다크에서 깨지지 않고 구간 막대·건반·빗금이 보인다 | high | **완료, [PR #169](https://github.com/choise-hun/doloop/pull/169) 머지 대기** — [결과](결과/DC-1.md) |
| **DC-2** YOUTUBE | 명세 §6.2, K1~K7 | 이 파일, 명세 §4·§6.2·§6.7·§7 | 재생 → 구간 찍기 → 프리셋 → 녹음 → 테이크를 새 배치에서 끝낸다 | high | 대기(DC-1 머지 뒤) |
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

## 다음 세션 시작 지시

1. DC-1 4단계는 끝났다(2026-12-25). 사용자가 PR #169를 머지한다.
2. PR #169가 머지되면 시니어가 `main`을 받아 `step/DC-2`를 만들고 이 파일, 명세 §4·§6.2·§6.7·§7을 읽고 시작한다. 코드보다 먼저 계약 §10에 PLAYER 개정을 적는다.
