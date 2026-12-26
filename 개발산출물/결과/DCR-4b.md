# DCR-4b 결과 — PRACTICE 시간 기록과 4채널 마감 (H05·H06 전체 판정)

2026-12-26 · Mac · 시니어(GPT) 구현, 주니어(Claude) 4단계 검증·게시 · `step/DCR-4b` → `main` · 기준 `8b5dd140`(PR #183 머지) · **중간 step 끝**(전체 회귀 1회).

## 인수 판정

근거와 상세는 [진행 파일](../완료/진행_DCR_콘솔후속.md)의 ‘DCR-4b 구현’ 절, 기준은 [DCR-4 명세 §3.2·§4](../명세/DCR-4_구현명세.md)와 [검증명세](../명세/DCR_검증명세.md) H05·H06이다. 판정 환경은 **모의 브라우저 응답 + 격리 PostgreSQL**이며 실계정 통합·실기기는 아니다.

| ID | 확인 내용 | 판정 |
| --- | --- | --- |
| H06-4 | 4채널 0/1/3칸·목록·캡션, 조회 실패 `—`, 모드 펼침 전후 정렬, FEED 전용 화면 미노출 | 통과(모의) |
| H06-5 | 같은 run 재전송·역순·동시 도착에 누적 최댓값 유지, 날짜 충돌 409, 한 번 듣기·정지·진행 반복 해제 제외, 자정·계정 전환 새 run, A↔B 격리 | 통과(모의·격리 DB) |
| H05 전체 | H05-1~3(4a) 및 좌표·키보드 이동, 곡·녹음 없음, Drive 실패 복귀 | 통과(모의·격리 DB) |
| H06 전체 | H06-1~5와 검증명세 원 조건 | 통과(모의·격리 DB) |

## 변경 파일 (제품·시험 17개)

- DB·백엔드(6): `V27__instrument_practice_runs.sql`(신규), `db/Tables.kt`, `Main.kt`, `routes/InstrumentPracticeRunRoutes.kt`(신규), `routes/SessionRoutes.kt`, `service/InstrumentPracticeRunService.kt`(신규)
- 프런트(5): `components/chords/usePracticeRun.ts`(신규), `components/chords/GuidedPractice.tsx`, `lib/apiClient.ts`, `pages/ChordsPage.tsx`, `pages/HomePage.tsx`
- 테스트(6): `DatabaseMigrationAndIntegrityTest.kt`, `InstrumentPracticeSettingsTest.kt`, `InstrumentPracticeRunTest.kt`(신규), `home-states.spec.js`, `instrument-practice.spec.js`, `layout/home.spec.js`
- 미추적 `개발산출물/명세/YT_구현명세.md`는 수정·커밋에서 제외했다.

## 전체 회귀 (주니어, 게시 전 작업 트리)

| 명령 | 결과 |
| --- | --- |
| `~/Documents/RemoteBuild/project doloop verify` | 종료 0 — 682개 중 677 통과, 5 건너뜀, 실패 0 |
| `~/Documents/RemoteBuild/project doloop backend` | 종료 0 — `BUILD SUCCESSFUL`, Kotlin 522 통과, 1 건너뜀, 실패 0 |
| `npm run build` 후 `LAYOUT_SHOTS=1 npx playwright test --output=test-results/dcr4b-full` | 1,812 통과, **1 실패**(아래) |
| `npx playwright test home-states.spec.js -g 'G04 HOME의 모든' --repeat-each=5 --workers=1` | 5/5 통과(회당 1.1~1.4분) |

- `backend` 첫 시도는 `verify`와 동시에 실행해 원격 잠금(`BlockingIOError`)으로 시작 전에 종료 1이었다. `verify` 종료 뒤 다시 실행했다.
- **실패 1건 판정:** `G04 HOME의 모든 내부 링크`가 병렬 실행에서 90초 시간 초과. 변경 전 `main`(`git archive` 임시 복제본)에서도 같은 조건 3회가 1.1~1.3분으로 통과해, 이번 변경에 따른 지연이 아니라 시험의 시간 여유 부족으로 판정했다. 제한 시간·단언은 바꾸지 않았다.

## 시니어 수정 검토 (주니어)

- 승인 명세 §3.2와 대조: 테이블·PK·CHECK·인덱스·CASCADE·RLS/REVOKE, `PUT`/`GET` 계약(200/400/401/409, `no-store`), 틱 2초 상한, 정지·30초·숨김·이탈 전송, 비로그인 미기록 — 불일치 없음. 제품 코드 수정 없음.
- 저장 요청은 `apiFetch` 대신 현재 토큰으로 직접 `keepalive` 전송한다. 토큰은 SDK `autoRefreshToken`과 `onAuthStateChange`가 갱신하며, 기존 진행 저장의 keepalive 경로와 같은 방식이다.
- 화면: 이번 캡처 390·768·1150·1280 다크를 직접 확인. PRACTICE 3칸·‘이번 주 30분’, 잘림·가로 넘침 없음. 새 조작 요소·화면 이동이 없어 F1~F5 중 확인 대상은 F2(값 표시)·F5(0·실패 `—`)이며 H06-4 시험으로 통과.

## 알려진 한계

- 전송에 실패한 누적분은 화면을 벗어나면 복원하지 않는다. 첫 주는 출시 뒤 시간만 나온다.
- 연습 화면에서 HOME으로 바로 이동하면 마지막 저장과 HOME 조회가 동시에 나가, 직전 구간이 다음 조회(포커스·날짜 변경·재진입)까지 빠져 보일 수 있다(코드 판독, 재현하지 않음).

## 미실행 범위

실계정 브라우저↔서버↔DB 통합, 실제 Drive·저장소, 실제 소리, OS 잠자기, 실기기(iOS·Android), 운영 배포.

## 배포 순서

DB 마이그레이션(V26·V27)·서버 먼저, 웹 나중. `YT_구현명세.md`의 V26 예정 번호는 YT 착수 때 V28 이후로 조정한다.

## PR · CI · 리뷰

- PR: [#184](https://github.com/choise-hun/doloop/pull/184) (`step/DCR-4b` → `main`, 제품·시험 커밋 `1058730a`).
- CI(`1058730a`): [run 51880980358](https://github.com/choise-hun/doloop/actions/runs/51880980358) 6/6 통과(Node·Kotlin·E2E 스모크·Docker·`CI ok`). PR CI의 E2E는 스모크이며 전체 E2E는 위 로컬 결과가 근거다.
- 리뷰: `bash ~/config/bin/pr-wait.sh 184` 종료 0, `chatgpt-codex-connector` 코드 리뷰 완료·지적 0건, 미해결 스레드 없음.
