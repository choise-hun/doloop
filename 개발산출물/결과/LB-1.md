# LB-1 결과 — 개인 보관함 고도화 백엔드·DB 계약 구현

> 입력: [명세/LB_구현명세.md](../명세/LB_구현명세.md) (§1.1~§1.5) · [진행_LB_개인보관함.md](../진행_LB_개인보관함.md) (§3)
> 기준: `main` `0b78db6` | 작업 브랜치: `step/LB-1` (`4fb7512` 시니어 구현, `fe1cb6b` 인계 기록)
> 담당: 시니어 직접 구현(2026-12-01, Claude) → 주니어 4단계 전체 회귀·문서·PR/CI(2026-12-01, Gemini)

## 1. 구현 요약 (시니어 `4fb7512`, 주니어 제품·테스트 코드 무수정)

- **DB 마이그레이션 및 테이블 (`ALL_TABLES` 36 → 37):**
  - `src/main/resources/db/migration/V18__user_pinned_folders.sql` *(신규)*: `user_pinned_folders` 테이블(PK `(user_id, folder_id)`, `users(id)` FK만 부여하고 `folder_id` FK는 제외해 원본 삭제 후에도 참조 행 유지) 및 `user_pinned_folders_user_order_idx` 인덱스 생성.
  - `src/main/kotlin/ulevelp/db/Tables.kt`: `UserPinnedFoldersTable`(`MAX_TITLE_SNAPSHOT = 100`) 및 `ALL_TABLES` 추가.
- **티어 한도·프로필 사용량:**
  - `src/main/kotlin/ulevelp/service/TierService.kt`: `TierLimits.pinnedFolders`(무료 10 / Pro 50 / Pro+ 50 / owner `null`), `TierLimitsDto`·`TierUsageDto` 확장, `pinnedFolderCount`, `requirePinnedFolderSlot`(403 `PINNED_FOLDER_LIMIT_EXCEEDED`).
  - `src/main/kotlin/ulevelp/service/ProfileService.kt`: `/api/v1/me` `usage.pinnedFolders` 반영.
- **Smart Paste 일괄 등록 API:**
  - `src/main/kotlin/ulevelp/routes/SongRoutes.kt`, `src/main/kotlin/ulevelp/service/SongService.kt`: `POST /api/v1/songs/batch` (`MAX_BATCH_VIDEO_IDS = 50`, `SongBatchTarget`, `SongBatchResponse`, `batchCreate`, 생성자 선택 인자 `youtubeChannelClient`).
- **커뮤니티 폴더 참조(핀) API 및 배선:**
  - `src/main/kotlin/ulevelp/routes/PinnedFolderRoutes.kt`, `src/main/kotlin/ulevelp/service/PinnedFolderService.kt` *(신규)*: `/api/v1/pinned-folders` `GET` · `GET /{folderId}` · `PUT /{folderId}` · `DELETE /{folderId}` 구현 및 가용성 판정(`deleted` · `hidden` · `owner_downgraded` · `private`).
  - `src/main/kotlin/ulevelp/service/CommunityService.kt`: `PublicFolderSummaryDto.pinnedByMe`, `paidOwners`·`requireVisibleFolder`·`publicSummaries`·`publicItems`를 `internal`로 공개해 재사용.
  - `src/main/kotlin/ulevelp/Main.kt`: `SongService`에 `youtubeChannelClient` 주입, `PinnedFolderService`·라우트 등록.
- **테스트:**
  - `src/test/kotlin/ulevelp/song/SongBatchApiTest.kt` *(신규)*: T1-2~T1-6 (+T1-4b, T1-6b).
  - `src/test/kotlin/ulevelp/community/PinnedFolderApiTest.kt` *(신규)*: T1-1, T1-7~T1-12.
  - `src/test/kotlin/ulevelp/db/DatabaseMigrationAndIntegrityTest.kt`: 37개 테이블·스키마 버전 18·마이그레이션 2건(V17+V18) 검증.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-01, `4fb7512`, 로컬 Docker Postgres)
- `./gradlew test --tests 'ulevelp.song.SongBatchApiTest' --tests 'ulevelp.community.PinnedFolderApiTest' --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest'`: **25 tests PASSED** (LB-1 신규 15 + 마이그레이션 10).
- `./gradlew test --tests 'ulevelp.community.CommunityApiTest' --tests 'ulevelp.integration.IntegrationApiTest' --tests 'ulevelp.song.PlaylistImportApiTest' --tests 'ulevelp.song.SongApiTest'`: **BUILD SUCCESSFUL**.

### 주니어 4단계 전체 회귀 검증 (2026-12-01 macOS, `fe1cb6b`, 제품·테스트 코드 무수정)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `./gradlew test` | **BUILD SUCCESSFUL** (47s) — **52 suites, 481 tests, 0 failures, 0 errors, 0 skipped** | 격리 PostgreSQL 16.16 기반 전체 백엔드/DB 회귀 통과 |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 579 tests, 579 pass, 0 fail, 0 skipped** (4.27s) | 프론트 단위·보안·계약 테스트 전체 통과 |
| `git diff --check origin/main..HEAD` | **통과** (출력 없음) | 공백·줄바꿈·인코딩 이상 없음 |

```text
# ./gradlew test XML 집계 (build/test-results/test/TEST-*.xml)
suites=52 tests=481 failures=0 errors=0 skipped=0

# npm test 끝부분
ℹ tests 579
ℹ suites 58
ℹ pass 579
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

## 3. 명세 해석·차이 및 미실행 범위

- **진행 파일 §3.2의 명세 해석 4건(+스냅숏 갱신 1건) 대조 확인:**
  1. 불가 사유 우선순위: `deleted` → `hidden` → `owner_downgraded` → `private`(소유자 강등 시 `downgradeCleanup`이 `is_public=false`로 바꾸므로 강등을 먼저 판정 — `PinnedFolderService.kt:156-167`, T1-10 일치).
  2. 경로 `folderId` 형식 오류: `PUT`/`GET`/`DELETE` 모두 `400 INVALID_INPUT`으로 일관(`PinnedFolderRoutes.kt:18-25`).
  3. `POST /songs/batch` 응답 `songs`: 새로 만든 곡 + 분류 지정 시 해당 분류에 연결된 기존 곡(요청 순서). 분류 미지정 시 기존 곡 제외.
  4. 메타 조회 순서: 사전 트랜잭션(분류 검증) → `videos.list` 1회 → 누락/비공개만 oEmbed(`Semaphore(8)`) → 잠금 트랜잭션 재검증·삽입. 둘 다 실패 시 `(제목 없음)`·`""` 등록.
  5. 핀 목록·상세 조회 시 원본 제목과 `title_snapshot`이 다르면 최신 제목으로 스냅숏 갱신.
- **미실행 범위:** 로컬 검증은 가짜 YouTube/루프백 HTTP 및 격리 PostgreSQL 컨테이너 기반이며, 운영 YouTube Data API 실연동, 프론트엔드 UI 연동(LB-2/LB-3), 운영 배포 및 PR 머지는 미실행.

## 4. PR 및 CI · 리뷰 상태

- **PR:** [#93](https://github.com/choise-hun/doloop/pull/93) (`step/LB-1` → `main`)
- **코드·결과 반영 HEAD `950bb26` CI ([run 46628565400](https://github.com/choise-hun/doloop/actions/runs/46628565400)):**
  - `Detect code changes`: **pass** (10s)
  - `Test (Node 22)`: **pass** (51s)
  - `E2E XSS & CSP (Playwright, spa) (1)`: **pass** (1m 35s)
  - `Kotlin test (JDK 21)`: **pass** (2m 30s)
  - `Docker build & smoke test`: **pass** (2m 14s)
  - `CI ok`: **pass** (3s)
- **리뷰 확인 (`chatgpt-codex-connector[bot]` — `950bb26` 기준):** Code Review 완료 (`has_any_findings: false`, 리뷰 코멘트 0건).
- **문서 최종 기록 반영 후 최신 head CI:** 반영 후 `gh pr checks 93 --watch`로 재확인 예정.
