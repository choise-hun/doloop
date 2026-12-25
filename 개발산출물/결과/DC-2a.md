# DC-2a 결과 — PLAYER YOUTUBE 녹음 콘솔 배치

2026-12-25 · Mac · Claude 시니어 구현, Codex 주니어 4단계. [PR #170](https://github.com/choise-hun/doloop/pull/170) · `step/DC-2` → `main` · 기준 `35711739`.

## 적용 범위

- 모바일 한 열, 1000px 이상 3구역 배치. 공통 머리와 YOUTUBE 계기판·구간 막대·조작줄을 적용하고 URL 입력을 곡 목록 서랍에 배치했다.
- 구간 밖 재생 시 A로 이동, 배속 순환, A·B 손잡이, 다음·이전 프리셋 순환, 멈춤 시 테이크 저장을 검토했다. 명세 §7의 K1~K5와 K7 위치를 화면 계약 §10.3과 대조했다.
- 시작 시 27개 파일은 시니어 인계 스냅샷과 같은 Git 객체 해시였다. 커밋의 경로 목록과 세부 로직·문자열 변경은 [진행 파일의 시니어 인계 기록](../진행_DC_녹음콘솔이식.md)과 [PR diff](https://github.com/choise-hun/doloop/pull/170/files)에 있다.
- 주니어 수정은 `frontend/src/pages/PracticePage.tsx`의 분류 창 닫기와 `test/e2e/player-category.spec.js`의 `P4b-5`다. 기존 Esc 외에 바깥 클릭에서도 메뉴 버튼으로 초점을 되돌린다. 테스트 이름에 바깥 클릭 후 복귀를 추가하고 실제 초점까지 단언한다.
- K7 참조 폴더는 고정 폴더·아티스트 보기의 기존 진입을 위해 테이크 아래에서 계속 표시한다. 표시 조건과 진입점 이전은 DC-2b 착수 전 사용자 결정이 필요하다.

## 검증

| 구분 | 근거 |
| --- | --- |
| 시니어 타깃 검증 | 단위 60/60, Playwright 27개 파일 742/742, 시안 비교·추가 점검 15/15. [진행 파일](../진행_DC_녹음콘솔이식.md)에 명령과 시안 차이 기록 |
| 초점 회귀 재현 | 수정 전 `P4b-5`의 바깥 클릭 후 `#playerMoreBtn`이 `inactive`로 실패 |
| 주니어 타깃 검증 | `npx playwright test test/e2e/player-category.spec.js --workers=4` 7/7. 시니어와 같은 Chromium Headless Shell 1161 사용 |
| 구간 막대 보완 검증 | 임시 Playwright 스펙 2/2. 모의 YouTube에서 중앙 클릭으로 50초 탐색, 방향키로 추가 이동, 모바일 터치 에뮬레이션으로 중앙 탭 확인 |
| 새 빌드 | `npm run build` 성공. `dist/index.html`이 참조하는 `index-Tj80ljX6.js`·`index-BGEH2J_l.css` 실물과 JS의 `playerTransport` 확인 |
| 범위 확인 | `git diff --check` 통과. 서버·API·DB와 시안 원본 변경 없음 |

전체 회귀 미실행 — DC-2b 마지막 4단계에서 일괄. 실제 YouTube 스트리밍, 마이크, 모바일 실기기, 운영 저장 및 음질은 미확인이다.

## CI와 리뷰

- 제품 코드 커밋 `ce9a31c5`의 [CI run 51713896609](https://github.com/choise-hun/doloop/actions/runs/51713896609) 성공. Node 22 빌드 및 테스트 661 통과·5 스킵·실패 0, Playwright 스모크, Docker 빌드·스모크, `CI ok` 통과. Kotlin은 백엔드 변경이 없어 스킵됐다.
- `bash ~/config/bin/pr-wait.sh 170` 종료 코드 0. [Codex 코드 리뷰](https://github.com/choise-hun/doloop/pull/170#issuecomment-8054153977) 완료, 지적과 미해결 스레드 없음.
- 머지는 사용자 담당. 머지 확인 뒤 DC-2b에 착수한다.
