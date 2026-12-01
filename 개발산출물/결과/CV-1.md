# CV-1 결과 — 커뮤니티 부활 백엔드·DB 계약 구현

> 입력: [명세/커뮤니티_부활_구현명세.md](../명세/커뮤니티_부활_구현명세.md) (§2·§3·§6.1·§6.3) · [진행_커뮤니티_부활.md](../진행_커뮤니티_부활.md)
> 기준: `main` `5ee453a` (명세 분기 `origin/docs/CV-spec` `865d779`) | 작업 브랜치: `feat/CV-1-community-backend` (`836a7c0` 시니어 구현)
> 담당: 시니어 직접 구현(2026-12-01) → 주니어 4단계 전체 회귀·문서·PR/CI(2026-12-01 Windows Gemini)

## 1. 구현 요약 (시니어 `836a7c0`, 주니어 제품·테스트 코드 무수정)

- **DB 마이그레이션 및 테이블 (`ALL_TABLES` 34 → 36):**
  - `src/main/resources/db/migration/V17__community_revival.sql` *(신규)*: `video_titles`에 `is_available`, `checked_at` 컬럼·인덱스 추가(`fetched_at` 이관), `verified_channels` 테이블·인덱스·트리거 생성, `community_song_pick_logs` 테이블·인덱스 생성.
  - `src/main/kotlin/ulevelp/db/Tables.kt`: `VideoTitlesTable` 확장, `VerifiedChannelsTable`·`CommunitySongPickLogsTable` 추가.
- **YouTube 정책 준수 클라이언트·서비스:**
  - `src/main/kotlin/ulevelp/service/YoutubeVerifiedChannelClient.kt` *(신규)*: `channels.list`, 온디맨드 `playlists.list` + `playlistItems.list`(기본 `uploads` 최대 10페이지), 50곡 묶음 `videos.list` (트랜잭션 밖 비동기 `HttpClient.sendAsync(...).await()`, `CancellationException` 재전파).
  - `src/main/kotlin/ulevelp/service/VerifiedChannelService.kt` *(신규)*: 검증 채널 CRUD(`admin_audit` 동시 커밋), 다중 채널 온디맨드 후보 병합·중복 판정, 수동 링크 해석, 28일 경과 메타 50곡 묶음 일괄 갱신(최대 500곡/회).
- **커뮤니티·관리·크론 라우트 및 배선:**
  - `src/main/kotlin/ulevelp/service/CommunityService.kt`, `src/main/kotlin/ulevelp/routes/CommunityRoutes.kt`: `GET /api/v1/community/folders/search`, `POST /api/v1/community/songs/pick`, `clone` 담기 이력 연동, 공개 조회 `is_available = true` 필터.
  - `src/main/kotlin/ulevelp/routes/AdminRoutes.kt`: `/api/v1/admin/verified-channels` CRUD, `.../candidates`, `/api/v1/admin/youtube/resolve-links`.
  - `src/main/kotlin/ulevelp/routes/NotionSyncRoutes.kt`: `POST /internal/cron/video-titles-refresh` (OIDC 인증).
  - `src/main/kotlin/ulevelp/Main.kt`, `scripts/deploy-cloudrun.sh`: 서비스 배선 및 Cloud Scheduler 잡 등록.
  - `frontend/src/lib/features.ts`: `COMMUNITY_DEFAULT = false` 유지 확인.
- **테스트:**
  - `src/test/kotlin/ulevelp/db/DatabaseMigrationAndIntegrityTest.kt`: V17 및 36개 테이블 검증.
  - `src/test/kotlin/ulevelp/community/CommunityRevivalApiTest.kt` *(신규)*: `CV1-T2`~`T11`, V16 이관, 공개 게시물 담기·철회, 링크 해석, 배치 일부 실패 검증.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-01, `836a7c0`)
- `gradlew.bat test --tests ulevelp.db.DatabaseMigrationAndIntegrityTest --tests ulevelp.community.CommunityRevivalApiTest`: 임시 빌드 경로·캐시로 격리 PostgreSQL 16.16에서 **24개 통과**(마이그레이션 11개, API 13개), 실패·건너뜀 0개.
- `bash -n scripts/deploy-cloudrun.sh`: 통과.
- `git diff --check`: 통과.

### 주니어 4단계 전체 회귀 검증 (2026-12-01 Windows, `836a7c0`, 제품·테스트 코드 무수정)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `.\gradlew.bat test --no-daemon` | **BUILD SUCCESSFUL** (1m 45s) — **50 suites, 464 tests, 0 failures, 0 errors, 0 skipped** | 격리 PostgreSQL 16 기반 전체 백엔드/DB 회귀 통과 |
| `npm test` (`node --test test/*.test.js`) | **564 pass / 3 fail** (58 suites) | 실패 3건은 Windows CRLF 환경 차이(`test/ch2c1_chord_forms.test.js:28`, `test/ch2c3_form_review.test.js:62`, `test/i18n.test.js:149` `LA-1`). Linux CI(`Test (Node 22)`)에서 검증 |

## 3. 명세 대비 차이 및 미실행 범위

- **명세 T6 무료 곡 한도:** 명세 예시의 10곡 대신 현행 `requireSongSlots` 정책(`free=100`, `pro=1000`)을 적용하여 현행 한도까지 채운 뒤 무료 403(`SONG_LIMIT_EXCEEDED`) 및 유료 복제(`imported`/`alreadyInLibrary`/`skippedLimit`) 분기를 검증함.
- **미실행 범위:** 시니어·주니어 검증 모두 로컬 가짜 YouTube/루프백 HTTP 및 격리 PostgreSQL 컨테이너를 사용했으며, 운영 YouTube Data API·Cloud Scheduler 실연동, 운영 배포, PR 머지는 미실행.

## 4. PR 및 CI · 리뷰 상태

- **PR:** [#83](https://github.com/choise-hun/doloop/pull/83) (`feat/CV-1-community-backend` → `main`)
- **HEAD `6d3b16e` CI ([run 46548107820](https://github.com/choise-hun/doloop/actions/runs/46548107820)):**
  - `Detect code changes`: **pass** (5s)
  - `Test (Node 22)`: **pass** (47s)
  - `E2E XSS & CSP (Playwright, spa)`: **pass** (1m 48s)
  - `Kotlin test (JDK 21)`: **pass** (2m 10s)
  - `Docker build & smoke test`: **pass** (1m 29s)
  - `CI ok`: **pass** (3s)
- **리뷰 확인 (`chatgpt-codex-connector[bot]` — `6d3b16e`):** P2 코멘트 2건 (모두 실제 코드 대조 결과 타당함 — 시니어 3-P 반영 또는 머지 결정 필요)
  1. `CommunityService.kt:956-958` ([r4747676310](https://github.com/choise-hun/doloop/pull/83#discussion_r4747676310)): `requirePickSource`의 `episode` 분기에서 `video_titles.is_available`을 검사하지 않아 비공개/삭제 전환된 영상이 게시물 출처 `pick` 시 `UNTITLED`로 등록·이력 기록됨(폴더 분기는 `availablePublicVideo()`로 차단 중).
  2. `CommunityService.kt:500-501` ([r4747676315](https://github.com/choise-hun/doloop/pull/83#discussion_r4747676315)): `publicSummaries` `heads` 조회가 `availablePublicVideo()`와 `position < max(COVER_COUNT, ARTIST_SCAN)`을 동시에 걸어 앞 10곡이 모두 비공개 전환되면 뒤쪽 가용 곡이 있어도 `coverIds`·아티스트가 비어 반환됨.
- **다음 단계:** PR #83 Codex P2 2건 시니어 3-P 검토/수정 또는 사용자 머지 결정 대기 (`gh pr merge`는 사용자 수행).
