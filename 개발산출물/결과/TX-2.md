# 결과 — TX-2 TAB 서버·DB·저장소 정리

- **브랜치 / 기준:** `step/TX-2` (base `main` `beb1388`)
- **시니어 구현 커밋:** `991b303` (`refactor(tx-2): TAB 서버 API·티어 한도·DB 칸 제거, V20 마이그레이션, 테스트 정리`)
- **제품 코드 변경(주니어):** 없음 (전체 `./gradlew test` 재실행, 도커 로컬 앱·기존 Postgres V20 마이그레이션 확인, PR·CI·리뷰 정리 및 결과·진행·인수인계 문서 갱신만 수행)

## 1. 제거·호환 기준 대조표

| 완료 기준 | 확인 방법 | 실제 결과 |
| --- | --- | --- |
| `POST /songs/tab`·`GET /songs/{id}/tab-file` 제거 | 도커 로컬 앱 HTTP 요청 + `SongApiTest` (`TX2-C1`) | `POST /api/v1/songs/tab` → `404`, `GET /api/v1/songs/{id}/tab-file` → `404` |
| `?include=tab` 무시 및 `SongDto`/`/me` 정리 | 도커 로컬 `/api/v1/songs?include=tab`·`/sessions?include=tab`·`/me` | `200` 정상 응답, `mediaType: "youtube"` 유지, `tabFileName`·`tabFormat`·`tabFileSize` 및 `/me` `tabSongs`·`tabBytes` 제거 |
| V20 마이그레이션 (`V20__drop_tab_songs.sql`) | `DatabaseMigrationAndIntegrityTest` (`M4`) + 도커 Postgres 16(`V1..V19` 시드 → `V20` 자동 적용) | `flyway_schema_history` `20\|t`, `media_type`·`tab_*` 5칸 제거, `video_id` `NOT NULL` 복구, TAB 시드 행만 삭제되고 YouTube 곡·세션 보존 |
| `./gradlew test` 전체 통과 | `.\gradlew.bat test --rerun-tasks` | **464 tests, 0 failures, 0 errors, 0 skipped** (52 test suites, `BUILD SUCCESSFUL`) |

## 2. 백엔드 전체 회귀 검증 (`991b303` 기준)

| 명령 | 결과 | 비고 |
| --- | --- | --- |
| `.\gradlew.bat test --rerun-tasks` | **통과 (464/464)** | 52개 테스트 스위트 전체 실행, `failures=0, errors=0, skipped=0` (`2m 40s`) |

## 3. 도커 로컬 앱 및 V20 마이그레이션 검증

- **이미지 빌드:** `docker build -t ulevelp-tx2-app .` 성공 (`Stage 1~3` 빌드 통과)
- **V19 → V20 업그레이드 시드 검증 (`postgres:16-alpine`):**
  - `flyway/flyway:10-alpine -target=19`로 V1~V19 스키마 생성 후 YouTube 곡 1건 + TAB 곡 1건 + 각 세션 1건 시드
  - `ulevelp-tx2-app` 기동 시 Flyway가 `V20__drop_tab_songs.sql` 자동 적용 (`flyway_schema_history`: `20|t`)
  - `songs` 컬럼 확인: `video_id|NO`, `media_type`·`tab_*` 5개 컬럼 미존재
  - 잔여 행 확인: TAB 곡 삭제, YouTube 곡 1건(`22222222-2222-4222-8222-222222222222`) 유지
- **도커 로컬 API 동작 확인 (`127.0.0.1:3102`, mock JWKS/Storage 연동):**
  - `GET /api/health` → `200 {"ok":true}`
  - `POST /api/v1/songs/tab` → `404`, `GET /api/v1/songs/{id}/tab-file` → `404`
  - `GET /api/v1/me` → `200` (`limits`·`usage`에 `tabSongs`·`tabBytes` 없음)
  - `GET /api/v1/songs?include=tab` → `200` (YouTube 곡 1건, `mediaType: "youtube"`)
  - `GET /api/v1/sessions?include=tab` → `200` (YouTube 세션 1건, `mediaType: "youtube"`)
  - `GET /api/v1/export/zip` → `200` (`application/zip`, `1400` bytes)
  - `POST /api/v1/note-docs` (`201`) → `POST /api/v1/note-docs/{id}/files` (`201`, `test.png` `image/png` `68` bytes 업로드)
  - `DELETE /api/v1/me` (`{"confirmText":"삭제합니다"}`) → `200 {"ok":true}`, Postgres `users` 잔여 `0`건
- 확인 완료 후 테스트 컨테이너(`tx2-app`, `tx2-pg`), 네트워크(`tx2-net`), 임시 이미지(`ulevelp-tx2-app`) 정리 완료.

## 4. 남은 운영 작업 · 미실행 범위

- **운영 작업 (사용자 확인 필요):**
  1. 배포 시 앱 기동과 함께 Flyway가 V20을 운영 DB에 자동 적용함.
  2. Supabase Storage `takes` 버킷에 업로드 보상 실패로 남은 `tabs/` 접두어 고아 객체가 있는지 확인하고, 있으면 스토리지 콘솔/API로 삭제(SQL 직접 삭제 금지).
- **미실행:** 프런트엔드 E2E 전체(`TX-1` PR #110 머지 기준이며 `TX-2`는 백엔드·DB 전용 변경), 운영 Cloud Run 배포.
- **PR · CI · 리뷰 상태:**
  - **PR:** [#112](https://github.com/choise-hun/doloop/pull/112) (`step/TX-2` → `main`)
  - **CI (`e61d937`):** [run 47016225242](https://github.com/choise-hun/doloop/actions/runs/47016225242) 전체 통과 (`Detect code changes`, `Test (Node 22)`, `E2E XSS & CSP (Playwright, spa)`, `Kotlin test (JDK 21)`, `Docker build & smoke test`, `CI ok`)
  - **리뷰:** 인라인 리뷰 코멘트 0건 (`chatgpt-codex-connector`는 사용량 한도 초과로 자동 리뷰 미수행)
