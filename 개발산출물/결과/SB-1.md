# SB-1 앱 전체 좌측 색 띠 제거 결과

2026-12-08 · `step/SB-1` · 기준 `main` `b345df2` · [PR #127](https://github.com/choise-hun/doloop/pull/127)

앱 24곳과 크롬 확장 1곳의 왼쪽 색 띠를 없앴다. 카드는 네 변이 같은 옅은 1px 선이고, 띠가 맡던 선택·편집 중 표시는 옅은 면, 점선, 글자, 원형 견본으로 바꿨다. PLAYER 현재 곡의 2px 검정 테두리도 옅은 면과 1px 선으로 낮췄다. DB·API·i18n 문구는 바꾸지 않았다.

[확정 시안](../명세/SB-1_시안.html), [화면 계약](../명세/화면계약_좌측색띠제거.md), [구현 명세](../명세/SB-1_구현명세.md)의 승인 SHA-256이 모두 일치했다. **Q1~Q13은 사용자가 판정을 완료했다(2026-12-08). §3의 `✕` 위치와 영어 서랍 머리줄은 사용자 지적에 따라 고쳤다.**

## 1. 수락 기준

| ID | 결과 |
| --- | --- |
| AC1 | 충족. `DR-11` 통과, layout 검사에서 `G10` 실패 0건, 명세 §1의 25행을 diff와 대조(§2) |
| AC2 | 충족. 홈 `이어서`, 선택 목록(참조 폴더 포함), 노트북 색을 4폭과 다크에서 단언 |
| AC3 | 충족. 폴더 카드와 서랍의 `수정 중` 글자·점선·현재 곡 실선, 완료 후 원복을 단언하고 직접 조작 |
| AC4 | 충족. 저장 오류·충돌·강조 메모·넓은 운지를 각각 띄워 4폭과 다크에서 검사 |
| AC5 | 충족. 검색 결과에 띠를 요구하거나 허용하는 현행 규정 0건(§5) |
| AC6 | 자동 검사에서 넘침·정렬 실패 0건. Q1~Q13 사용자 판정 완료 |
| AC7 | 이번 변경으로 생긴 기능 실패 없음. 전체 E2E의 실패 1건은 기준 빌드에서도 같다(§4) |
| AC8 | 충족. 대상의 테두리 1px과 `--select-bg`·`--select-line` 계산값을 단언 |

## 2. 변경 내용

| 명세 §1 | 처리 |
| --- | --- |
| 1, 2, 4~6, 9, 10, 12~19, 22 | 왼쪽 테두리 선언을 지워 네 변 `1px --seam-hairline`. 18번은 중복된 1px 선언도 삭제 |
| 3 홈 `이어서` | 안쪽 그림자 삭제, `--select-bg` 면, 좌우 여백 12px |
| 7, 8 PLAYER 편집 중 | 현재 곡을 뺀 곡 카드에 1px 점선. 서랍 제목에도 기존 문구 `수정 중` 표시 |
| 11, 20, 21 안내·강조 메모 | 네 변 `1px --seam-hairline`과 3px 곡률. 강조 메모 여백 `8px 10px` |
| 23 노트북 색 | 글자 앞 14px 원. 선택 항목은 옅은 면과 1px 선 |
| 24 선택 목록 | 안쪽 그림자 삭제, 면을 `--select-bg`로 변경 |
| 25 크롬 확장 | `저장 안 됨` 앞 7px 주황 점 |

- 노트북 색 선택지는 `fieldset`의 굵기 700을 물려받아 선택 항목과 글자 굵기가 같았다. 새 검사에서 발견해 기본 굵기를 400으로 고쳤다.
- `--spine-width`·`--section-spine`을 삭제하고 `--select-bg`(라이트 12%, 다크 7%)와 `--select-line`을 추가했다.

`--select-bg` 면 위의 글자 대비는 모두 4.5:1 이상이다.

| 바탕 | `--ink` | `--muted` | `--ref-ink` |
| --- | --- | --- | --- |
| 라이트 `--paper` | 13.70 | 4.77 | 6.16 |
| 라이트 `--bg` | 13.05 | 4.54 | 5.87 |
| 다크 `--paper` | 10.82 | 4.56 | 5.81 |
| 다크 `--bg` | 12.78 | 5.38 | 6.85 |

## 3. 시안 대조와 Q1~Q13

| 요소 | 시안 | 구현 | 같음/다름·사유 |
| --- | --- | --- | --- |
| 일반 카드 | 네 변 옅은 1px | 같은 값 | 같음 |
| 홈 `이어서` | 옅은 면, 좌우 12px | 같은 값 | 같음 |
| PLAYER 현재 곡 | 옅은 면, 옅은 1px 실선 | 같은 값 | 같음 |
| 편집 중 곡 카드 | 옅은 1px 점선, 제목 옆 `수정 중` | 같은 값 | 같음 |
| 서랍 곡 삭제 `✕` | 카드 안 오른쪽 | 카드 안 오른쪽 | 같음. 처음에는 카드 바깥에 있었다. 카드 버튼이 글자 길이만큼만 넓어지는 기존 결함이었고, 사용자 요청으로 카드가 칸 너비를 채우게 고쳤다(§3-1) |
| 노트북 색 | 14px 원, 선택은 옅은 면과 굵은 글자 | 같은 값 | 같음 |
| 선택 목록 | 옅은 면과 굵은 글자 | 같은 값 | 같음 |
| 안내·강조 메모·넓은 운지 | 네 변 옅은 1px 상자 | 같은 값 | 같음 |
| 크롬 확장 | 글자 앞 주황 점 | 같은 값 | 같음 |

### 같은 폭 캡처

이 Mac의 `test-results/`에만 있고 git에는 없다. 화면별 전체 캡처는 `test-results/layout-shots/`에 있다.

| 상태 | 1280 | 1150 | 768 | 390 | 1280 다크 |
| --- | --- | --- | --- | --- | --- |
| 홈 `이어서`·카드 | [시안](../../test-results/sb1/design-s1-1280.png) · [구현](../../test-results/sb1/app-home-1280.png) | [시안](../../test-results/sb1/design-s1-1150.png) · [구현](../../test-results/sb1/app-home-1150.png) | [시안](../../test-results/sb1/design-s1-768.png) · [구현](../../test-results/sb1/app-home-768.png) | [시안](../../test-results/sb1/design-s1-390.png) · [구현](../../test-results/sb1/app-home-390.png) | [시안](../../test-results/sb1/design-s1-1280-dark.png) · [구현](../../test-results/sb1/app-home-1280-dark.png) |
| 일반 카드 | [시안](../../test-results/sb1/design-s2-1280.png) · [구현](../../test-results/sb1/app-s2-1280.png) | [시안](../../test-results/sb1/design-s2-1150.png) · [구현](../../test-results/sb1/app-s2-1150.png) | [시안](../../test-results/sb1/design-s2-768.png) · [구현](../../test-results/sb1/app-s2-768.png) | [시안](../../test-results/sb1/design-s2-390.png) · [구현](../../test-results/sb1/app-s2-390.png) | [시안](../../test-results/sb1/design-s2-1280-dark.png) · [구현](../../test-results/sb1/app-s2-1280-dark.png) |
| PLAYER 편집 중 | [시안](../../test-results/sb1/design-s3-1280.png) · [평소](../../test-results/sb1/app-s3-idle-1280.png) · [폴더](../../test-results/sb1/app-s3-folder-1280.png) · [서랍](../../test-results/sb1/app-s3-drawer-1280.png) | [시안](../../test-results/sb1/design-s3-1150.png) · [평소](../../test-results/sb1/app-s3-idle-1150.png) · [폴더](../../test-results/sb1/app-s3-folder-1150.png) · [서랍](../../test-results/sb1/app-s3-drawer-1150.png) | [시안](../../test-results/sb1/design-s3-768.png) · [평소](../../test-results/sb1/app-s3-idle-768.png) · [폴더](../../test-results/sb1/app-s3-folder-768.png) · [서랍](../../test-results/sb1/app-s3-drawer-768.png) | [시안](../../test-results/sb1/design-s3-390.png) · [평소](../../test-results/sb1/app-s3-idle-390.png) · [폴더](../../test-results/sb1/app-s3-folder-390.png) · [서랍](../../test-results/sb1/app-s3-drawer-390.png) | [시안](../../test-results/sb1/design-s3-1280-dark.png) · [평소](../../test-results/sb1/app-s3-idle-1280-dark.png) · [폴더](../../test-results/sb1/app-s3-folder-1280-dark.png) · [서랍](../../test-results/sb1/app-s3-drawer-1280-dark.png) |
| 노트북 색 | [시안](../../test-results/sb1/design-s4-1280.png) · [구현](../../test-results/layout-shots/sb1-open-notebook-color-1280.png) | [시안](../../test-results/sb1/design-s4-1150.png) · [구현](../../test-results/layout-shots/sb1-open-notebook-color-1150.png) | [시안](../../test-results/sb1/design-s4-768.png) · [구현](../../test-results/layout-shots/sb1-open-notebook-color-768.png) | [시안](../../test-results/sb1/design-s4-390.png) · [구현](../../test-results/layout-shots/sb1-open-notebook-color-390.png) | [시안](../../test-results/sb1/design-s4-1280-dark.png) · [구현](../../test-results/layout-shots/sb1-open-notebook-color-1280-dark.png) |
| 선택 목록 | [시안](../../test-results/sb1/design-s5-1280.png) · [구현](../../test-results/sb1/app-s5-1280.png) · [참조 폴더](../../test-results/layout-shots/sb1-open-select-list-ref-1280.png) | [시안](../../test-results/sb1/design-s5-1150.png) · [구현](../../test-results/sb1/app-s5-1150.png) · [참조 폴더](../../test-results/layout-shots/sb1-open-select-list-ref-1150.png) | [시안](../../test-results/sb1/design-s5-768.png) · [구현](../../test-results/sb1/app-s5-768.png) · [참조 폴더](../../test-results/layout-shots/sb1-open-select-list-ref-768.png) | [시안](../../test-results/sb1/design-s5-390.png) · [구현](../../test-results/sb1/app-s5-390.png) · [참조 폴더](../../test-results/layout-shots/sb1-open-select-list-ref-390.png) | [시안](../../test-results/sb1/design-s5-1280-dark.png) · [구현](../../test-results/sb1/app-s5-1280-dark.png) · [참조 폴더](../../test-results/layout-shots/sb1-open-select-list-ref-1280-dark.png) |
| 노트·연습 안내 | [시안](../../test-results/sb1/design-s6-1280.png) · [저장 오류](../../test-results/sb1/app-s6-1280.png) · [충돌](../../test-results/layout-shots/sb1-open-conflict-1280.png) · [강조 메모](../../test-results/layout-shots/sb1-open-callout-1280.png) · [넓은 운지](../../test-results/layout-shots/sb1-nps-wide-1280.png) | [시안](../../test-results/sb1/design-s6-1150.png) · [저장 오류](../../test-results/sb1/app-s6-1150.png) · [충돌](../../test-results/layout-shots/sb1-open-conflict-1150.png) · [강조 메모](../../test-results/layout-shots/sb1-open-callout-1150.png) · [넓은 운지](../../test-results/layout-shots/sb1-nps-wide-1150.png) | [시안](../../test-results/sb1/design-s6-768.png) · [저장 오류](../../test-results/sb1/app-s6-768.png) · [충돌](../../test-results/layout-shots/sb1-open-conflict-768.png) · [강조 메모](../../test-results/layout-shots/sb1-open-callout-768.png) · [넓은 운지](../../test-results/layout-shots/sb1-nps-wide-768.png) | [시안](../../test-results/sb1/design-s6-390.png) · [저장 오류](../../test-results/sb1/app-s6-390.png) · [충돌](../../test-results/layout-shots/sb1-open-conflict-390.png) · [강조 메모](../../test-results/layout-shots/sb1-open-callout-390.png) · [넓은 운지](../../test-results/layout-shots/sb1-nps-wide-390.png) | [시안](../../test-results/sb1/design-s6-1280-dark.png) · [저장 오류](../../test-results/sb1/app-s6-1280-dark.png) · [충돌](../../test-results/layout-shots/sb1-open-conflict-1280-dark.png) · [강조 메모](../../test-results/layout-shots/sb1-open-callout-1280-dark.png) · [넓은 운지](../../test-results/layout-shots/sb1-nps-wide-1280-dark.png) |
| 크롬 확장 | [시안](../../test-results/sb1/design-s7-1280.png) · [구현](../../test-results/sb1/app-s7-1280.png) | [시안](../../test-results/sb1/design-s7-1150.png) · [구현](../../test-results/sb1/app-s7-1150.png) | [시안](../../test-results/sb1/design-s7-768.png) · [구현](../../test-results/sb1/app-s7-768.png) | [시안](../../test-results/sb1/design-s7-390.png) · [구현](../../test-results/sb1/app-s7-390.png) | [시안](../../test-results/sb1/design-s7-1280-dark.png) · [구현](../../test-results/sb1/app-s7-1280-dark.png) |

### Q1~Q13 관찰

구현자가 시니어이므로 [정렬 규격 §6-1](../../.team_docs/프론트_정렬규격.md)에 따라 판정은 사용자가 한다. 아래는 4폭과 다크 캡처에서 본 내용이다.

| 질문 | 관찰 | 판정 |
| --- | --- | --- |
| Q1 대표 행동 | 채움 버튼의 수와 위치는 바꾸지 않았다 | 사용자 판정 완료(2026-12-08) |
| Q2 여백 | 왼쪽 테두리가 3px에서 1px로 줄어 카드 안쪽 좌우가 같아졌다 | 사용자 판정 완료(2026-12-08) |
| Q3 기준선 | 배치 약속 검사 실패 0건. 강조 메모는 본문보다 안쪽에서 글자가 시작한다(시안과 같음) | 사용자 판정 완료(2026-12-08) |
| Q4 위계 | 글자 크기는 그대로다. 선택 항목은 옅은 면과 굵기 또는 `이어서` 글자로 구별된다 | 사용자 판정 완료(2026-12-08) |
| Q5 빈 상태 | 문구와 배치를 바꾸지 않았다 | 사용자 판정 완료(2026-12-08) |
| Q6 좁은 폭 | 쌓이는 순서는 그대로다. 390px 노트북 색은 시안처럼 `세이지`가 둘째 줄로 내려간다 | 사용자 판정 완료(2026-12-08) |
| Q7 색 | 카드에서 유채색이 빠지고 색 견본, 옅은 선택 면, 상태 점에 남았다 | 사용자 판정 완료(2026-12-08) |
| Q8 곡률·테두리 | 캡처에서 왼쪽 띠가 보이지 않았다. 의사 요소로 채운 띠도 없다 | 사용자 판정 완료(2026-12-08) |
| Q9 다크 | 글자 대비는 §2와 같다. 선택 면은 시안대로 옅다 | 사용자 판정 완료(2026-12-08) |
| Q10 시안 일치 | `✕` 위치 외에는 다른 점을 찾지 못했다 | 사용자 판정 완료(2026-12-08) |
| Q11 추가 요소 | 시안에 있는 서랍 `수정 중` 글자만 추가했다 | 사용자 판정 완료(2026-12-08) |
| Q12 첫 행동 | 홈 `이어서`에서 연습 화면까지 누름 1회다 | 사용자 판정 완료(2026-12-08) |
| Q13 아이콘 버튼 | 버튼을 추가하거나 바꾸지 않았다 | 사용자 판정 완료(2026-12-08) |

### 3-1. 사용자 지적 후속 수정 (2026-12-08)

- **`✕` 위치:** 서랍 카드는 `.songRow .ppSongBtn`의 `width: auto` 때문에 글자 길이만큼만 넓었다. `✕`는 감싼 칸의 오른쪽 끝에 붙어 카드 밖에 보였다. 카드가 칸 너비를 채우게 해 `✕`를 카드 안 오른쪽 위로 옮겼다.
- **영어 서랍 머리줄:** `· 수정 중`을 붙이자 영어 390px에서 제목이 3줄로 꺾였다. 편집 중에만 쓰는 `이름 정리` 버튼을 머리줄에서 정렬 선택 줄로 옮겼다. 머리줄에는 제목, `완료`, 닫기만 남아 모든 언어와 폭에서 한 줄이다.
- **검사:** `side-bar.spec.js`의 `drawer-editing` 4폭·다크와 `SB1-D1 en·ja` 390px에서 `✕`가 카드 안에 있는지, 제목이 한 줄인지 단언한다. 수정 전 코드에서는 3건 실패, 수정 후 통과했다.
- 캡처: [영어 390](../../test-results/layout-shots/sb1-drawer-editing-en-390.png) · [일본어 390](../../test-results/layout-shots/sb1-drawer-editing-ja-390.png) · [한국어 390](../../test-results/layout-shots/sb1-drawer-editing-390.png)
- 재검증: `npm run build:app`(2464 modules), `npm test` 595/595, PLAYER 관련 E2E(`practice*`, `practice-lb2`, `side-bar`) 168/168 통과.

## 4. 검증

| 명령 | 결과 |
| --- | --- |
| 구현 전 실패 확인: 기준 빌드 + 새 layout 검사 | 815건 중 279건 실패. 화면 검사의 실패는 `G10`뿐이고 나머지는 바뀐 단언과 새 상태 검사다. `DR-11`도 실패 |
| `npm run build:app` | 통과(2464 modules) |
| `npm test` | 595/595 통과 |
| `npm run build` | 통과 |
| 전체 E2E `npx playwright test` | 1320 통과, 1 실패(`E3-①`) |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/` | 814 통과, 1 실패(`SL2-03b`), 캡처 461장 |

남은 실패 2건은 이번 변경이 만든 것이 아니어서 고치지 않았다.

- **`note-editor.spec.js` `E3-①`:** 이 Mac에서는 기준 빌드와 새 빌드 모두 worker 1개와 12개에서 각각 20/20 실패한다. 테스트가 누르는 `Control+End`가 macOS에서 커서를 끝으로 옮기지 않아 선택된 단어를 덮어쓴다. `main`의 최신 CI(run 48048227171, Linux)는 성공했다.
- **`practice.spec.js` `SL2-03b`:** 간헐 실패다. 전체 E2E에서는 통과했고, `SL2-03` 반복 실행은 새 빌드 80/80, 기준 빌드 79/80이었다. 요청 대기가 모의 응답의 기록보다 먼저 끝나는 테스트 경합으로 추정한다.

### 직접 조작 F1~F5

`node server.js`로 띄운 로컬 앱을 headless Chromium으로 조작했다. API는 고정 응답을 썼다. 1280·1150·768·390과 1280 다크의 결과가 같았다.

| 항목 | 확인 |
| --- | --- |
| F1 다음 행동 | 홈 `5 · 코드 재해석 이어서`를 누르면 `/chords.html#reint`가 열린다 |
| F2 결과 표시 | 폴더 카드는 `폴더 선택 · 수정 중`과 `완료`, 서랍은 `연습 곡 · 수정 중`이 보인다 |
| F3 되돌리기 | `완료`를 누르면 두 곳 모두 원래 표시로 돌아온다. 브라우저 뒤로가기로 홈에 복귀하고, 선택 목록은 Esc 뒤 포커스가 돌아온다 |
| F4 누름 수 | 홈 이어서 1회, 폴더 편집 1회, 서랍 편집 2회. 늘어난 누름 없음 |
| F5 이상 상태 | 빈 목록은 `저장한 곡이 없습니다`. 저장 오류는 `저장되지 않았습니다. 다시 저장을 눌러 주세요.`가 보이고 다시 저장하면 `저장됨`으로 바뀐다 |

### 확인하지 않은 것

실제 계정·DB, 실제 유튜브 위의 확장 패널, 네이티브 기기, 운영 환경은 확인하지 않았다. 운영 배포와 크롬 스토어 배포도 하지 않았다.

## 5. 문서와 AC5 검색 분류

- 규칙 원본은 `~/config` 커밋 `321c64f`로 push하고 `setup.sh`로 `.team_docs/`에 반영했다. 루트 `DESIGN.md`는 git에 없어 이 Mac에만 적용됐다.
- `기능확장.md`, `계획/상용_서비스_계획.md`, 화면 계약 5개를 개정하고 과거 명세 10개에 최신 기준 안내를 한 줄 넣었다.

검색어는 `스파인|색 띠|section-spine|spine-width|왼쪽 강조선`이다.

| 분류 | 위치 |
| --- | --- |
| 금지 규칙과 검사 | `frontend-design.md` §2, `프론트_정렬규격.md` v2.2, `design_rules.test.js` `DR-11`, `side-bar.spec.js` |
| 제거를 정한 계약·명세 | SB-1 문서 3개, `화면계약_FEED`, `화면계약_TRAILS기록`, `화면계약_노트편집기`, `UX2-1_구현명세`, `TRAILS_기록_구현명세` |
| 안내를 붙인 과거 명세 | `DS-1`, `DS-2`, `DS2-1`~`DS2-4`, `CV-4`, `NT-2`, `NT-3`, `커뮤니티_부활` |
| 이력 | 정렬 규격의 v1.8 기록, 상용 서비스 계획의 완료 항목, 인수인계 메모의 과거 갱신, 완료된 진행 파일, 결과 문서, 과거 시안 HTML |

`frontend/src`와 `extension`에서는 0건이다.
