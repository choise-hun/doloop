# SC-4 결과 — PLAYER 악보 연습

> 2026-12-09 / `step/SC-4` / 시니어(Claude) 원스톱 구현. 명세: [SC-4 구현 명세](../명세/SC-4_구현명세.md), 시안: [SC-4 시안](../명세/SC-4_시안.html).

## 만든 것
- PLAYER 상단 2줄: 탭 줄 오른쪽에 YouTube 주소 알약(Enter·붙여넣기로 열기, 열기 버튼 없음), 평면 제목, `분류·N` 글자 버튼, 목록 아이콘.
- FEED 검색창을 머리 줄로 이동(≤600px는 `#communitySearchToggle`로 펼침).
- SCORES 카드 본문: 지금·다음 2마디 크롭, Web Audio 메트로놈(25ms 타이머·0.1s lookahead), 예비 박, 속도 5% 단위(50~150), 박 점, 이전/다음.
- 영상 맞춤 모드: 맞춤점 찍기·±0.05초 보정·구간 선형 보간·영상 따라가기(영상이 멈추면 직접 이동 유지), 맞춤점 목록, 서버 `rev` 낙관적 잠금과 저장 실패 시 localStorage 백업.
- 바로 고치기 창(`<dialog>`, ≤768px 바텀시트): 마디 나누기·합치기·나중에 고치기·되돌리기·자동 저장, 저장 실패 시 `완료` 차단.
- `NOTES에도 저장` 메뉴(폴더 선택).
- 서버·DB·API 변경 없음.

## 검증
| 항목 | 명령 | 결과 |
|---|---|---|
| 단위 | `node --test test/*.test.js` | 625 통과 · 0 실패 · 4 건너뜀 |
| 타입 | `npx tsc --noEmit` | 오류 없음 |
| E2E | `score-practice`(E1~E18)·`score`·`score-editor`·`player-category`·`community` | 통과 |
| 레이아웃 | `test/e2e/layout` 전체 + 신규 `score-practice`(메트로놈·맞춤·메뉴)·`score-fix`·`player-head` 4폭+다크 | 1015+ 통과 |
| 스크린샷 | 1280·390 메트로놈/맞춤/바로 고치기 검토(Q1~Q13) | 겹침·잘림 없음 |

실행 방식: 포트 3000에 낡은 서버가 남아 있으면 `/score.html`이 404라 E2E가 거짓 실패한다. 임시 playwright 설정(포트 3100)과 루트에서 `npx vite build`(frontend/ 아님) 후 실행한다.

## 흐름 점검 F1~F5
- F1 다음 행동: 시작 버튼 하나, 끝 마디에서 다음 버튼 비활성·"마지막 마디예요".
- F2 결과 표시: 맞춤점 찍으면 상태 줄 "맞춤점 N개 · 자동 저장됨", 고치기 후 알림에 마디 번호.
- F3 되돌리기: 맞춤 "되돌리기", 고치기 창 Ctrl+Z·되돌리기 아이콘.
- F4 누름 수: 연습 시작 1회, 맞춤 찍기 1회, 고치기 진입 1회.
- F5 이상 상태: 저장 실패(재시도·`완료` 차단·백업), 409 충돌(새로고침), 맞춤점 충돌 시 새것 우선 알림.

## 편차·남은 일
- **실서버(운영 Supabase) 브라우저 확인은 이번 세션에서 하지 않았다.** 계정·Storage·DB 정리를 사람 없이 운영 DB에 돌리는 위험 때문이며, 가짜 API 기반 E2E만 통과했다. 머지 전 로컬 Docker 앱에서 직접 실조작 확인이 필요하다.
- 실기기·실제 연주 악보 PDF·실제 YouTube 재생(스텁 사용)은 미실행.
- 오른쪽 열을 380→400px로 넓히고 악보 보기에서 녹음/반복 버튼 글자를 12px로 줄였다(G3 잘림 방지). 악보 보기에서는 `practice-top` 정렬 약속을 적용하지 않는다(영상이 오른쪽 열이라 의미 없음).
- 아이콘 표(`.team_docs/rules/frontend-design.md`)에 `play·pause·minus·volumeOn·volumeOff·search`를 추가했다 → 중앙 `~/config` 저장소에 동기화 필요.
- `practice.categoryCount`가 "분류·{count}"로 바뀌었다(기존 테스트 갱신).
- 비속·주의: 메트로놈은 사용자 제스처 안에서 `start()`해야 AudioContext가 열린다.

## PR #143 리뷰 후속

`4bcfb4e`에 달린 지적 6건을 수정했다. 아래 회귀 테스트는 수정 전 코드에서 각 결함을 재현했다.

| 리뷰 | 반영 내용 | 회귀 |
|---|---|---|
| [P1 악보 되돌리기](https://github.com/choise-hun/doloop/pull/143#discussion_r4857875985) | 편집 시작 때의 계정·곡·악보를 저장하고 되돌리기 전과 저장 응답 처리 전에 대조한다. 범위가 바뀌면 이전 알림을 지운다. | SC4-R3 |
| [P2 맞춤점 복구](https://github.com/choise-hun/doloop/pull/143#discussion_r4857875952) | 악보가 렌더된 뒤 기기 백업을 자동 재전송한다. 성공 시 백업을 지우고, 범위가 바뀌면 이전 요청을 취소한다. | SC4-R1 |
| [P2 마지막 메트로놈 클릭](https://github.com/choise-hun/doloop/pull/143#discussion_r4857875966) | 예약이 끝나도 오디오 시계가 마지막 마디와 클릭 끝을 지날 때까지 유지한다. | SC4-R6 |
| [P2 영상 맞춤 클릭](https://github.com/choise-hun/doloop/pull/143#discussion_r4857875974) | 기존 토글로 오디오를 열고 25ms 영상 시각 표본에서 재생 중 박 경계를 감지해 클릭을 낸다. 정지·되감기·큰 탐색 이동에서는 소리를 내지 않는다. | SC4-R5 |
| [P2 노트북 계정 격리](https://github.com/choise-hun/doloop/pull/143#discussion_r4857876001) | UID가 바뀌면 목록 캐시를 비운다. B에서 B의 노트북을 불러오고 해당 ID로 저장하는 경로를 확인했다. | SC4-R4 |
| [P2 마지막 마디 편집](https://github.com/choise-hun/doloop/pull/143#discussion_r4857876014) | 편집 시작 마디를 고정해 합친 뒤에도 편집 창과 최초 스냅샷이 유지되도록 했다. | SC4-R2 |

- `npm run build` 통과. `dist/index.html`과 새 JS 번들 확인.
- `npm test` 626건 통과, 기존 4건 건너뜀.
- Playwright `score-practice`, `score`, `score-editor`, `player-category`, `layout/score` 99건 통과. 기존 3000번 서버는 `/score.html`에서 404를 반환해 새 서버를 3109번에 띄워 재검증했다. 390px 편집 창과 1280px 영상 맞춤 스크린샷을 확인했다.
- 운영 Supabase, 실제 YouTube 재생과 실기기는 미검증이다.
