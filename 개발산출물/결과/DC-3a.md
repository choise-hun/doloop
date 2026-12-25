# DC-3a 결과 — PLAYER · SCORES 본문

2026-12-25 · Mac · Claude 시니어 구현, Claude 주니어 4단계 · `step/DC-3` → `main` · 기준 `6504ec60` · 최소 step(전체 회귀는 DC-3b 끝에서 1회).

## 변경

계약은 [화면 계약 §7](../명세/화면계약_악보연습.md), 근거는 [구현 명세 §6.3](../명세/DC_구현명세.md)이다. 서버 API·DB는 바꾸지 않았다.

- 배치: <1000px는 머리 → 영상 → 악보 카드 → 계기판 → 조작줄, ≥1000px는 악보 카드 | 영상 → 조작줄 → 계기판.
- 악보 카드: 지금·다음 두 마디, 박자 점, 진행선.
- 계기판(`마디`·`BPM`·`반복`)과 메트로놈 조작줄, 영상 맞춤은 YOUTUBE 조작줄 + `맞춤점 찍기`. 새 파일 `components/score/ScoreConsole.tsx`.
- `⋯` 시트와 맞춤점 목록 창, 녹음 시트, 마디 구간 시트의 `곡 전체`·`지금 구간`.
- 옛 SCORES 조작 상자·탐색 막대·버튼 제거, ko·en·ja 문구 갱신.

파일별 목록은 [진행 파일 "DC-3a 시니어 구현"](../진행_DC_녹음콘솔이식.md)에 있다. 4단계에서 제품·테스트 코드는 고치지 않았다.

## 검증 (4단계 재실행, Node 24.16.0)

| 명령 | 결과 |
| --- | --- |
| `npm run build` (tsc 포함) | 성공. 큰 청크 경고 |
| `npm test` | 661건 중 656 통과·5 스킵·실패 0 |
| `npx playwright test score-practice score.spec score-align score-editor practice-record layout/score.spec layout/practice.spec i18n-lang instrument-practice player-category remote-player trails-record layout/practice-lb2 layout/ui-polish layout/shell --fully-parallel --workers=10` | 423/423 통과 |
| `git diff --check` | 통과 |

화면 확인은 시니어가 로컬 앱(`node server.js`, 가짜 API + 합성 악보)을 1280 라이트·다크, 1000 영어, 768, 390, 360 다크 일본어로 조작해 했다. 이때 360px 일본어 머리 넘침, `마디 1–1` 표기, 템포 창 줄바꿈을 고쳤다. 그 뒤 제품 코드가 바뀌지 않아 4단계에서 수동 조작은 반복하지 않았다.

## 흐름 점검

| 항목 | 결과 |
| --- | --- |
| F1 다음 행동 | 메트로놈은 ▶, 영상 맞춤은 상태 줄이 `맞춤점 찍기`를 안내한다 |
| F2 결과 표시 | 구간을 정하면 계기판 아래 줄이 `지금 구간 · 마디 2–3`으로 바뀌고 반복 횟수가 오른다 |
| F3 되돌리기 | 맞춤점 삭제 `되돌리기`는 목록 창 안에 보인다. 구간은 `구간 지우기`, 템포는 가운데 숫자 |
| F4 누름 수 | 다음 마디 1번, BPM 1번, 반복 시작 3번(마디 → 시작 → 끝) |
| F5 이상 상태 | 빈 상태·처리 중·오류·로그아웃은 YOUTUBE 조작줄로 돌아간다. 저장 실패는 상태 줄의 `다시 시도` |

## 알아 둘 것

- `#nextSectionBtn`(다음 구간)은 DC-3b 전까지 비활성이다(`TODO(stub)`).
- 마디를 합친 뒤 지금 마디가 한 칸 뒤를 가리키는 기존 동작은 그대로다. DC-3b의 마디 고치기 창에서 함께 본다.

## 미실행

실제 마이크·YouTube 스트리밍·Drive·모바일 실기기, 전체 회귀(DC-3b 끝).

## CI와 리뷰

[PR #173](https://github.com/choise-hun/doloop/pull/173), 제품 커밋 `6c384eb5`.

- [CI run 51736730952](https://github.com/choise-hun/doloop/actions/runs/51736730952): Test(Node 22), Playwright 스모크, Docker 빌드·스모크, `CI ok` 통과. Kotlin 테스트는 백엔드 변경이 없어 스킵.
- [Codex 코드 리뷰](https://github.com/choise-hun/doloop/pull/173#issuecomment-8057937985): 지적 0건, 미해결 스레드 없음. 보안 리뷰는 실행되지 않았다.
- 머지는 사용자가 한다.
