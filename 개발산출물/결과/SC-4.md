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

## 통합 마감 — 운영 Supabase 실서버 확인 (2026-12-10, 사용자 승인)

- PR #143 머지 확인(2026-12-09 14:28Z, CI 전부 SUCCESS, Kotlin은 변경 없음으로 SKIPPED). 로컬 `main`은 `origin/main`(1034f0e)과 같다.
- 환경: 로컬 Docker(`docker build`·`--env-file .env`, 포트 3200) → 운영 Supabase(Auth·Postgres·Storage). 이메일 계정(`test-sc4-<epoch>@example.com`, Auth 관리 API로 확인 완료 상태 생성)에 UI 로그인(`/me` 200). 악보는 유료 전용이라 이 계정의 `profiles.tier_override`만 `pro`로 올렸다.
- 악보: 사용자가 첨부한 실제 연주 악보 PDF(「ツユメドレー」 18쪽, 9.2MB, 저장소에 넣지 않음). 헤드리스 Chromium(1280px), 실제 YouTube 영상(`jNQXAC9IVRw`) 로드.

| 확인 | 결과 |
|---|---|
| 업로드 → Web Worker 자르기 | `POST /scores 201` → `PUT /layout 200`, 약 5.8초, `18 pages · 227 measures`, 살펴볼 곳 3(권장) |
| 새로고침 복원 | 같은 URL(`?view=score&score=`)에서 카드·마디 그대로 |
| 메트로놈 | 시작 → 5초 뒤 2마디까지 진행, 정지 가능 |
| 템포 팝오버 | 130 적용 → `PUT /tempo 200`, `♩ = 130 · 4/4` |
| 바로 고치기 | 마디 나누기·되돌리기·완료 각각 `PUT /layout 200`, `Saved automatically` |
| 영상 맞춤 | 곡을 계정에 저장(`POST /songs 201`, `PUT /songs/{id}/score 200`) 뒤 맞춤점 `PUT /score/anchors 200`, 새로고침 뒤에도 `1 sync points` |
| NOTES에도 저장 | `POST /scores/{id}/copy-to-notes 201`, `Saved to NOTES` |

- 발견 1: 곡이 계정에 저장되지 않은 상태(`Not saved in account`)에서는 영상 맞춤이 `Open a song to save sync points`로 막힌다. 의도된 동작이나, 처음 쓰는 사람이 이유를 알기 어렵다 → 개선 제안(결함 아님).
- 발견 2 → **수정 완료(2026-12-10)**: 사용자 확인 결과 SC-0과 같은 파일이다. 아래 "마디 검출 수정" 참고.
- 정리: 테스트 데이터 정리 중 Storage 파일 2개(`scores/`, `notes/`)는 삭제했다. **DB 행 삭제 쿼리는 실행이 거부되어 하지 않았다** → 아래 남은 정리.
- 남은 정리(운영 DB·Auth): 계정 `8464517e-1801-4814-8930-221a80cf95e0` — `scores`·`score_links`·`songs`·`note_files`·`profiles`·`users` 행과 Auth 계정. 사용자가 확인한 뒤 지운다.
- 남은 제한: 실기기·모바일 직접 조작, 실제 YouTube 재생 중 영상 따라가기(영상은 정지 상태에서만 확인), 소리(메트로놈 클릭 청취), 앱(Capacitor) 경로, 로컬 Docker 외 배포 환경.

## 마디 검출 수정 — 브라우저 렌더에서 227마디 (2026-12-10)

**문제:** 같은 PDF가 테스트(SC3-D5)에서는 225/225, 앱에서는 227마디로 나왔다.

**원인:** 테스트는 PDF에 들어 있는 원본 이미지(1718px)를 그대로 검출하지만, 앱은 쪽을 pdf.js로 1700px 캔버스에 다시 그린 뒤 검출한다(`scoreCut.ts` `TARGET_WIDTH`). Mac에는 샘플이 없어 D5가 건너뛰어졌고, 이 차이도 시험하지 않았다. 헤드리스 Chromium에서 pdf.js 1700px 렌더를 그대로 재현하니 앱과 같은 227(4쪽 6단 3→4, 17쪽 4단 2→3)이 나왔다.

| 원인 | 원본 이미지 | 1700px 렌더 | 진짜 마디선 |
|---|---|---|---|
| ① TAB 6줄에 쌓인 코드 숫자 열(55마디 G, 215마디 G#)의 TAB 높이 덮음 | 최대 0.84 | 0.87~0.88 | 1.00 |
| 같은 열의 끊김(흰 구간) 수 | 6 | 6 | 0 |

- 마디선 기준이 "TAB 높이 85% 이상 덮음"뿐이라 원본에서도 0.01 차이로 겨우 빠졌다. 렌더로 숫자 가장자리가 번지면 기준을 넘는다.
- ② 다른 폭(1400·1500·2000px)에서는 16쪽 201마디 끝 반복 마디선(`:||`)을 놓쳤다(수정 전부터 있던 문제). 가는 선과 굵은 선 사이 빈 열이 1열로 줄면 "빈 열 1개까지 이어 붙이기" 때문에 한 덩어리(약 16px)가 되어 "TAB 간격×0.8보다 두꺼우면 글자" 규칙에 버려졌다.

**수정** (`frontend/src/lib/score/measureDetect.mts`)
- ①: 후보 기둥에서 가장 덜 끊긴 열의 끊김이 3 이하일 때만 마디선으로 본다(`MAX_BAR_BREAKS`). 6줄 코드 숫자는 숫자 사이마다 끊겨 5 이상이다. 옅은 캡처의 작은 끊김은 3까지 허용한다.
- ②: 바로 붙은 열만 한 기둥으로 묶는다. 가는 선과 굵은 선은 따로 후보가 되고, 뒤의 겹줄 합치기(TAB 간격×1.2)가 다시 합친다.

**검증**

| 항목 | 수정 전 | 수정 후 |
|---|---|---|
| Chromium pdf.js 1700px 실제 렌더 18쪽 | 227, 16/18쪽 | **225, 18/18쪽** |
| 다시 표본화 1400~2400px(7가지 폭) | 1500px 4쪽 오답, 2000px 2쪽 오답 | 전부 225/225 |
| SC3-D5 원본 이미지 | 225/225 | 225/225 |
| 신규 SC3-D5b(1500·1700·2000px, 샘플 있을 때만) | 실패 | 통과 |
| 신규 SC3-D7 합성 6줄 코드 열(CI에서도 실행) | 실패(`마디선 [61,601,850,1101]`) | 통과 |

- 함께 돌린 검증: `npm test` 627 통과·0 실패·5 건너뜀, `npx tsc --noEmit` 통과, Playwright `score`·`score-editor`·`score-practice`·`layout/score` 92 통과(포트 3109 임시 설정, 루트 `npx vite build` 뒤).
- 남은 제한
  - SC3-D6(다른 출판사 캡처 4장)은 샘플이 Windows PC에만 있어 Mac에서 돌리지 못했다. Windows에서 `SC_SAMPLES` 지정 후 실행해야 한다.
  - 1200px 이하로 줄이면 10쪽 하나가 다시 늘어난다. 앱은 기기 배율과 관계없이 1700px로 그리므로 범위 밖이다.
  - 운영 DB에 이미 저장된 테스트 악보(227마디)는 다시 자르지 않았다.
