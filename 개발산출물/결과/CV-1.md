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

### 주니어 4단계 1차 전체 회귀 검증 (2026-12-01 Windows, `836a7c0`, 제품·테스트 코드 무수정)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `.\gradlew.bat test --no-daemon` | **BUILD SUCCESSFUL** (1m 45s) — **50 suites, 464 tests, 0 failures, 0 errors, 0 skipped** | 격리 PostgreSQL 16 기반 전체 백엔드/DB 회귀 통과 |
| `npm test` (`node --test test/*.test.js`) | **564 pass / 3 fail** (58 suites) | 실패 3건은 Windows CRLF 환경 차이(`test/ch2c1_chord_forms.test.js:28`, `test/ch2c3_form_review.test.js:62`, `test/i18n.test.js:149` `LA-1`). Linux CI(`Test (Node 22)`)에서 검증 |

### 주니어 4단계 최종 전체 회귀 검증 (2026-12-01 Windows, 시니어 3-P 수정 반영 후)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `.\gradlew.bat test --no-daemon` | **BUILD SUCCESSFUL** (1m 47s) — **50 suites, 466 tests, 0 failures, 0 errors, 0 skipped** | 시니어 3-P 회귀 테스트 2건 포함 전체 백엔드/DB 회귀 통과 |
| `npm test` (`node --test test/*.test.js`) | **564 pass / 3 fail** (58 suites) | Windows CRLF 기존 차이 3건 동일. Linux CI(`Test (Node 22)`)에서 최종 검증 |

## 3. 명세 대비 차이 및 미실행 범위

- **명세 T6 무료 곡 한도:** 명세 예시의 10곡 대신 현행 `requireSongSlots` 정책(`free=100`, `pro=1000`)을 적용하여 현행 한도까지 채운 뒤 무료 403(`SONG_LIMIT_EXCEEDED`) 및 유료 복제(`imported`/`alreadyInLibrary`/`skippedLimit`) 분기를 검증함.
- **미실행 범위:** 시니어·주니어 검증 모두 로컬 가짜 YouTube/루프백 HTTP 및 격리 PostgreSQL 컨테이너를 사용했으며, 운영 YouTube Data API·Cloud Scheduler 실연동, 운영 배포, PR 머지는 미실행.

## 4. PR 및 CI · 리뷰 상태

- **PR:** [#83](https://github.com/choise-hun/doloop/pull/83) (`feat/CV-1-community-backend` → `main`)
- **최종 코드 반영 HEAD `4e86c05` (코드 커밋 `fbdfd1f`) CI ([run 46552124013](https://github.com/choise-hun/doloop/actions/runs/46552124013)):**
  - `Detect code changes`: **pass** (13s)
  - `Test (Node 22)`: **pass** (36s)
  - `E2E XSS & CSP (Playwright, spa)`: **pass** (1m 25s)
  - `Kotlin test (JDK 21)`: **pass** (2m 26s)
  - `Docker build & smoke test`: **pass** (2m 14s)
  - `CI ok`: **pass** (3s)
- **이전 HEAD `6d3b16e` CI ([run 46548107820](https://github.com/choise-hun/doloop/actions/runs/46548107820)):** 6/6 pass.
- **리뷰 확인 (`chatgpt-codex-connector[bot]` — `6d3b16e`, `4e86c05` 기준 새 리뷰 코멘트 0건):** P2 코멘트 2건 (시니어 3-P 판정 및 로컬 수정 완료 — 2026-12-01, 코드 커밋 `fbdfd1f` 반영)
  1. `CommunityService.kt:956-964` ([r4747676310](https://github.com/choise-hun/doloop/pull/83#discussion_r4747676310)) — **반영 완료:** `requirePickSource`의 `episode` 분기에 `VideoTitlesTable.isAvailable != false` 검사 추가(미캐시 `null`은 허용, 명시적 `is_available = false`는 `404 NOT_FOUND`로 차단).
     - Red(`episodePickRejectsUnavailableVideo`): `expected: <404> but was: <201>` (`"title":"(제목 없음)"`, `"artist":""`로 등록).
     - Green: `404 NOT_FOUND` 반환, `SongsTable`·`CommunitySongPickLogsTable` 0건, `FakeVideoMetaClient` 호출 0건 통과.
  2. `CommunityService.kt:496-507` ([r4747676315](https://github.com/choise-hun/doloop/pull/83#discussion_r4747676315)) — **반영 완료:** `publicSummaries` `heads` 조회에서 `position < maxOf(COVER_COUNT, ARTIST_SCAN)` 선필터를 제거하고 `(folderId inList folderIds) and availablePublicVideo()`를 `(folderId ASC, position ASC)`로 조회해 폴더별 가용 상위 `headLimit`(10곡)을 수집하도록 수정.
     - Red(`publicSummaryUsesLaterAvailableTracksWhenFirstTenAreUnavailable`): 앞 10곡 `is_available = false`, 11~12번째 곡 가용 시 `coverVideoId` `expected: <cv100000210> but was: <null>`.
     - Green: `itemCount = 2`, `coverVideoId = cv100000210`, `coverVideoIds = [cv100000210, cv100000211]`, `artists = ["Live Artist 1", "Live Artist 2"]` 통과.

## 5. 시니어 3-P 검증 및 주니어 4단계 최종 정리 (2026-12-01)

- **시니어 3-P 수정 검토 (주니어 4단계 대조):**
  - `src/main/kotlin/ulevelp/service/CommunityService.kt` (`+16/-10`): `requirePickSource`의 `episode` 분기(`isAvailable != false` 검사)와 `publicSummaries` `heads` 조회(`availablePublicVideo()` + `(folderId ASC, position ASC)` 후 폴더별 `headLimit` 수집) 모두 승인 명세 §0.1·§3.2 및 기존 계약과 일치함을 확인.
  - `src/test/kotlin/ulevelp/community/CommunityRevivalApiTest.kt` (`+56/-0`): `episodePickRejectsUnavailableVideo`, `publicSummaryUsesLaterAvailableTracksWhenFirstTenAreUnavailable` 2건 추가 확인.
- **표적 검증 (시니어 실행):**
  - Red 확인: `.\gradlew.bat test --no-daemon --tests "ulevelp.community.CommunityRevivalApiTest.episodePickRejectsUnavailableVideo" --tests "ulevelp.community.CommunityRevivalApiTest.publicSummaryUsesLaterAvailableTracksWhenFirstTenAreUnavailable"` → **2 tests completed, 2 failed** (예상 결함 재현 확인).
  - Green 확인: `.\gradlew.bat test --no-daemon --tests "ulevelp.community.CommunityRevivalApiTest"` → **BUILD SUCCESSFUL (35s), 15 tests, 0 failures, 0 errors, 0 skipped**.
  - 공백 검사: `git diff --check` 통과.
- **최종 전체 회귀 (주니어 4단계 실행):** `.\gradlew.bat test --no-daemon` **50 suites, 466 tests, 0 failures, 0 errors, 0 skipped** 통과, `npm test` **564 pass / 3 fail** (Windows CRLF 기존 차이 3건).
