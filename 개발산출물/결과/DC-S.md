# DC-S 결과 — 마디 구간 목록과 프리셋별 대기 저장

2026-12-25 · Mac · 시니어 구현(Codex), 주니어 4단계(Claude). `feat/dc-s-score-sections` → `main` · 기준 `28665fd4` · 중간 step 마감 · [명세](../명세/DC-S_구현명세.md) · [진행](../진행_DC_녹음콘솔이식.md)

## 머지 전에 확인

- **머지하면 운영에 바로 반영된다.** `deploy-cloudrun.yml`이 main CI 성공 뒤 이미지를 교체하고(`GCP_PROJECT_ID` 등록됨), 새 서버가 뜰 때 Flyway V25를 운영 DB에 적용한다.
- V25는 `score_links.sections`(기본 `[]`)와 `song_presets.wait_sec`(기본 0) 열 추가다. 기존 열과 행 값은 바꾸지 않는다.
- [명세 §5](../명세/DC-S_구현명세.md#5-db-변경과-전환)의 운영 적용 전 항목(복구 가능한 백업, 행 수·기존 필드 비교 기준, ALTER 잠금 영향)은 **확인하지 않았다.**
- 구서버는 악보 교체·편집 때 `sections`를 정리하지 못한다. 현재 `sections`를 쓰는 프런트가 없어 혼합 버전 구간에 목록이 새로 저장될 경로는 API 직접 호출뿐이다.
- 신규 목록이 저장된 뒤에는 구서버로 되돌려 쓰기를 재개하지 않는다(명세 §5-3).

## 변경

서버 7파일(V25 SQL, `Tables.kt`, `ScoreRoutes.kt`, `SongRoutes.kt`, `ScoreService.kt`, `ScoreLayout.kt`, `SongService.kt`), 테스트 5파일, 문서. 파일별 내용은 [진행 파일의 DC-S 시니어 구현](../진행_DC_녹음콘솔이식.md#dc-s-시니어-구현-2026-12-25-mac--codex)에 있다. 주니어 4단계에서 제품·테스트 코드는 고치지 않았다.

## 검증

| 구분 | 실제 결과 |
| --- | --- |
| 시니어 타깃 62건 | 전체 회귀 전에 남아 있던 XML과 대조했다. 31 + 11 + 4 + 13 + 3 = 62, DC-S 신규 8건, 실패·오류·건너뜀 0. 대상 소스의 마지막 수정(14:00:47)이 결과(14:02:55)보다 앞서 타깃은 따로 재실행하지 않았다 |
| `npm run build` | 성공 |
| `npm test` | 666건 중 661 통과, 5 건너뜀, 실패 0 (Node 24.16.0) |
| `./gradlew cleanTest test installDist` (JDK 21) | BUILD SUCCESSFUL, 56 suites 519/519, 실패·건너뜀 0 (Docker PostgreSQL 16) |
| `npm run test:e2e -- --workers=10 --fully-parallel` | 1,530 통과, 2 실패(아래) |

- **`note-editor E3-①`**: 인수인계 메모에 있는 Mac 기존 실패다(`Control+End`).
- **`ops.spec.js:325 CV2-E2`**: 끌어서 순서를 바꾼 직후 단언이 실패했다. 같은 테스트만 `--repeat-each=10`으로 돌려 9회 통과, 1회 실패했다. 이 브랜치는 `frontend/`와 해당 스펙을 바꾸지 않았으므로 간헐 실패로 기록하고 고치지 않았다.

## 확인하지 않은 것

- 운영 DB 적용, 배포 결과, 실제 계정 호출.
- 프런트 연동(선택·순환·재접속 복원, 카운트다운 취소, 지연 응답). 명세 §6 마지막 행이며 이번 범위 밖이다.
- `waitSec` 프런트 연동(YOUTUBE 프리셋)은 아직 어느 단계에도 배정되지 않았다.

## CI와 리뷰

- [PR #172](https://github.com/choise-hun/doloop/pull/172), 제품 커밋 `e3f0987c`의 [CI run 51730942588](https://github.com/choise-hun/doloop/actions/runs/51730942588): 변경 감지, Node 22, Kotlin(JDK 21), Playwright 스모크, Docker 빌드·스모크, `CI ok` 6개 통과.
- `bash ~/config/bin/pr-wait.sh 172` 종료 코드 0. [Codex 코드 리뷰](https://github.com/choise-hun/doloop/pull/172#issuecomment-8056968358)는 `e3f0987c`에서 지적 0건, 미해결 스레드 없음. 판정할 항목이 없다. 보안 리뷰는 실행되지 않았다.
- 머지는 사용자 담당이다.
