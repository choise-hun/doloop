# YT-3b 결과 — 유튜브 값·사용자 값 구분(서버)

2026-12-26 · Mac · 시니어(Codex) 구현, 주니어(Claude) 4단계 검증·게시 · `step/YT-3b` → `main` · 기준 `410efaef`(PR #187 머지) · **최소 step**(전체 회귀는 YT-3c 끝 1회).

## 인수 판정

기준은 [구현 명세](../명세/YT-3_구현명세.md) §4(D1·D4~D8 승인)다.

| 항목 | 판정 |
| --- | --- |
| V30 `songs.title_source`·`artist_confirmed`·`songs_video_idx` | V1 통과 |
| 제목 갱신: 21일·2,000개·60초, 곡 동시 반영, 28일 정리 | V2~V8 통과 |
| 곡을 만들고 고치는 경로의 값 규칙 | V9~V13 통과 |
| 공개 폴더 유튜브 값 유지·목록 조회 1회 | V14·V15 통과 |
| API | `SongDto.channel` 추가, `PATCH /songs/{id}`에 `artist` 추가. `POST /songs`의 `artist`는 저장하지 않음(D8) |

변경 파일·동작·V1~V15 상세는 [진행 파일](../진행_YT_유튜브재생목록연결.md) "YT-3b"에 있다.

## 확인

| 확인 | 결과 |
| --- | --- |
| `./gradlew … cleanTest assemble test --tests …`(시니어, 전체 명령은 진행 파일) | XML 11개 **139 통과**, 실패·오류·건너뜀 0 |
| 시험 사본과 작업 트리의 `src`·`gradle`·`gradlew`·`*.gradle.kts` 대조(주니어, `diff -rq`) | 차이 없음. 그래서 다시 실행하지 않음 |
| `git diff --check` | 통과 |

시니어의 다른 실행까지 중복을 빼면 244건(139+101+4)이 통과했다. 한 번에 244건을 돌린 것은 아니다. 101건을 돌린 사본은 S13 단언 한 곳만 다르다.

## PR·CI·리뷰

[PR #188](https://github.com/choise-hun/doloop/pull/188), head `6d44f14`(제품 코드). [run 51909009197](https://github.com/choise-hun/doloop/actions/runs/51909009197) 6/6 통과(Node·Kotlin·Docker·E2E 스모크). 화면 변경이 없어 `full-e2e`는 붙이지 않았다. Codex 코드 리뷰 지적 0건. 이 문서 커밋 뒤의 CI는 PR에서 확인한다.

## 미실행

전체 회귀(YT-3c 끝), 화면(YT-3c), 로컬 앱 조작(화면 변경 없음), 실제 YouTube 호출·할당량, 운영 V30 적용·cron 실행.

## 남은 위험

- 이전에 이름이 바뀐 유튜브 제목은 캐시에 옛 값이 없으면 사용자 값으로 남는다(명세 §8).
- 운영 DB의 서로 다른 곡 영상은 191개(2026-12-26 읽기 전용 조회)라 첫 갱신은 하루 분량(4 units)으로 예상한다.
- `verified_channels.title`은 갱신하지 않는다(범위 밖).

## 머지 뒤 할 일

머지가 곧 배포다. 배포 run 성공, 새 리비전 트래픽 100%, Flyway V30 성공, 다음 정기 cron 200(YT-3a의 `links` 응답 포함)을 확인하고 `main`을 `git pull --ff-only`한 뒤 YT-3c를 시작한다.
