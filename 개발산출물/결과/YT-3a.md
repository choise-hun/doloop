# YT-3a 결과 — 유튜브 재생목록 연결 만료 처리

2026-12-26 · Mac · 시니어(Codex) 구현, 주니어(Claude) 4단계 검증·게시 · `step/YT-3` → `main` · 기준 `f2df67b7`(PR #186 머지) · **최소 step**(전체 회귀는 YT-3c 끝 1회).

## 인수 판정

기준은 [구현 명세](../명세/YT-3_구현명세.md) §1~§3·§5(D1~D9 승인)와 [화면계약](../명세/화면계약_곡정보_연결만료.md) §4다.

| 항목 | 판정 |
| --- | --- |
| V29 `last_refresh_at`·`expired_at` | 마이그레이션 시험 통과 |
| 21일 재조회·28일 정리·cron 연결 | E1~E14 통과 |
| 만료 안내·`다시 연결`·`안내 지우기` | E15 통과 |
| API | `PlaylistLinkDto.expired`, cron 응답 `links` 추가만 |

변경 파일·동작·E1~E15 상세는 [진행 파일](../진행_YT_유튜브재생목록연결.md) "YT-3a 연결 만료"에 있다.

## 확인 명령

| 명령 | 결과 |
| --- | --- |
| `./gradlew … cleanTest assemble test --tests …`(시니어, 전체 명령은 진행 파일) | 174 통과, 실패·건너뜀 0. 주니어는 결과 XML이 소스·시험 수정보다 뒤인 것만 확인하고 다시 돌리지 않음 |
| `npm run build`(주니어) | 종료 0 |
| `LAYOUT_SHOTS=1 npx playwright test layout/playlist-links`(주니어) | 32 passed (43.8s). 시니어의 32건은 버튼 글자색 변경 전 결과라 다시 실행 |
| `node --test test/design_rules.test.js`(주니어) | 12/12 |

## PR·CI·리뷰

[PR #187](https://github.com/choise-hun/doloop/pull/187), head `ab91245`, `full-e2e`. [run 51900766310](https://github.com/choise-hun/doloop/actions/runs/51900766310) 성공(Node·Kotlin·Docker·E2E 16샤드). run 51900765335의 실패·취소 표시는 라벨 이벤트의 concurrency 취소다.

| 리뷰 지적 | 판정 |
| --- | --- |
| [Codex P2](https://github.com/choise-hun/doloop/pull/187#discussion_r5058939596) 80초 예산으로 시작 못 한 연결의 재시도 순서가 밀리지 않음(`PlaylistLinkService.refreshExpiring`) | **타당·반영(시니어 3-P).** 배치 단위 선점을 명세 §3.3-2대로 `fetchItems` 직전 연결별 선점으로 바꿈(`probe` 실패 때만 배치 전체). 회귀 시험 `E11 예산으로 시작하지 못한 연결은 다음 날 먼저 읽는다`: 수정 전 실패, 수정 후 Kotlin 타깃 52 통과(뒤에 단언 순서만 정리하고 `E*` 15 통과). 커밋·재게시 CI는 PR 스레드 답글에 기록 |

남은 위험: 남은 예산이 적을 때 시작했다가 잘린 연결은 시도한 것으로 센다(이번 지적 범위 밖).

배포 판단일 **2027-01-13**, 배포 기한 **2027-01-16**. 머지가 곧 배포다.

## 화면

로컬 `server.js`가 낸 `dist/` + 모의 API로 시니어가 직접 조작하고 4폭·390px 다크 캡처를 검토했다(`test-results/layout-shots/`, Git 제외). 주니어는 캡처를 다시 판정하지 않았다. 사용자 후속 요청으로 가져오기 창의 주황 버튼 글자색을 `--media-ink`로 바꿨다. Q1~Q13·F1~F5의 사용자 판정은 대기다.

## 명세와 달라진 점

- 가져오기 창 주황 버튼 글자색 변경(명세 밖, 사용자 요청).
- 범위 밖 공유 설정 화면은 만료 여부와 관계없이 연결 행이 있으면 공개 전 확인을 띄울 수 있다(그대로 둠).

## 미실행 범위

전체 회귀, 실제 YouTube·할당량, 실기기, 운영 DB·cron 실행, 배포.

## 다음 step에 넘길 것

- **2027-01-13 배포 여부 판단, 2027-01-16까지 운영 배포.** main CI가 성공하면 자동 배포된다. 못 지키면 명세 §5(운영 데이터 삭제 직전 사용자 승인).
- 배포 뒤 확인: 새 리비전 트래픽 100%, Flyway V29, 다음 `video-titles-refresh` 실행의 200 응답과 `links` 필드.
- YT-3b의 마이그레이션은 V30. `POST /internal/cron/video-titles-refresh`는 이제 연결 작업(최대 80초) 뒤에 제목 갱신을 돈다.
