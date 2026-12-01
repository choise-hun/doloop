# 구현 명세 — LB: 개인 보관함 고도화 (LB-1 · LB-2 · LB-3 통합 계약)

- **작성일:** 2026-12-01 (시니어 Gemini 임시 운용)
- **근거 문서:** [진행_LB_개인보관함.md](../진행_LB_개인보관함.md) · [LB_시안.html](LB_시안.html) · [웹_완성_계획.md §2](../../계획/웹_완성_계획.md)
- **엄격 제약 (사용자 지시):** **반드시 3 Step(`LB-1`, `LB-2`, `LB-3`)으로 유지**하며 4 Step 이상으로 추가 분할하지 않는다.
- **확정 결정 요약:**
  - `D1-A`: 아티스트별 뷰(내 보관함 `songs.artist` 기반 가상 그룹, DB 저장 0) + 커뮤니티 폴더 참조(`user_pinned_folders` DB 저장, `categories` 쿼터 미차감). 원본 비공개·숨김·삭제·소유자 무료 강등 시 참조 행은 유지하되 플레이어에서 안내 + `[참조 해제]`만 노출(곡 자동 복사 금지).
  - `D2-A`: 참조 폴더 곡은 읽기 전용 재생(내 `songs` 미등록, `shared_folder_items`의 `videoId · a · b · rate` 로드). 이미 내 `songs`에 있는 `videoId`는 내 곡과 자동 매칭. 미등록 곡에서 구간 저장·프리셋·녹음·메모 시 기존 `btnAddSong` 흐름으로 1곡 추가(`requireSongSlots` 적용).
  - `D3-A` + `D3-1a`: 커뮤니티 `FolderSheet`·`QuickAddSheet`에 `[내 목록에 참조]`(주 행동, 무료 포함 전 티어, 핀 상한 무료 10 / 유료 50 / owner 무제한) + `[내 폴더로 복제]`(보조 행동, 유료 전용 `requireCommunityWrite`) 병치. 플레이어 참조 폴더 헤더에도 `[내 폴더로 복제]`·`[참조 해제]` 배치(`EDIT`·드래그 비활성화). 같은 액션 그룹 내 버튼은 모두 `--radius-block`(3px) 통일, 대표 주 행동 1개만 강한 채움.
  - `D4-A`: `tokens.css` 3개 블록에 `--ref-ink` 추가(라이트 `#38586B`, 다크 `#8CB4C9`). 일반 폴더명 `--ink`, 참조 폴더명 `--ref-ink` + 우측 `12px` 모노 라벨(`참조`/`REF`, `--radius-block` 1px 테두리).
  - `D5`: 플레이어 URL 입력창(`#urlInput1`, `#urlInput2`)에 다중 YouTube URL 붙여넣기·제출 시 자동 감지해 일괄 추가 확인 모달 오픈.

---

## 0. 설계 Pre-flight 5대 관문 (`file:line` 증거)

1. **① 격리·호환:**
   - 사용자 소유 테이블(`songs`, `categories`, `song_categories`, 신규 `user_pinned_folders`)은 모두 `user_id`로 격리한다(`V2__categories.sql:16-23`). 해당 테이블에는 `app_id` 컬럼이 없으므로 조건을 지어내지 않으며, 타인 데이터 교차 접근을 DB 복합 FK·쿼리 `userId eq user.id`로 차단한다.
   - 신규 API는 모두 `/api/v1` 아래 등록(`Main.kt:369-397`)하며 `{ ok, source, status, code, message }` 에러 계약을 따른다. 레거시 `/api/*`(`Main.kt:399-410`)의 `{ error, apis }` 계약은 건드리지 않는다.
2. **② 동시성·트랜잭션:**
   - 백엔드: `POST /api/v1/songs/batch`의 YouTube `videos.list` 및 oEmbed 호출은 **반드시 `DatabaseFactory.dbQuery` 밖**에서 수행한다(`.team_docs/rules/backend-kotlin.md` §1·§5). `try/catch`에서는 `CancellationException`을 반드시 재던진다(§2). DB 쓰기는 `tierContext(userId, lock = true)`(`FOR UPDATE`)로 프로필 잠금 후 한도 검사·삽입·`OutboxRepository.enqueueIfSyncEnabled`·`SharedFolderSync.resyncCategories`를 원자적으로 수행한다(`PlaylistImportService.kt:79-156` 패턴 재사용).
   - 백엔드: `PUT /api/v1/pinned-folders/{folderId}`는 `tierContext(userId, lock = true)` 잠금 후 핀 상한 검사 + `requireVisibleFolder(folderId)` + `insertIgnore`로 동시 요청 시 핀 상한 초과를 차단한다.
   - 프론트엔드: 일괄 추가 모달(`batchSeq` + `busyRef`), 참조 폴더 상세 조회(`pinnedDetailSeqRef` + `activeUid` 검사), 참조 추가/해제/복제(`busy` Set + `isCurrent()` 가드 — `FolderSheet.tsx:38-40, 89-98` 패턴)로 지연 응답 폐기 및 계정 전환 경합을 차단한다.
3. **③ 전제 실재성 (`file:line` 직접 열람 확인):**
   - `V17__community_revival.sql:1-41` (최신 마이그레이션 → 다음은 `V18`)
   - `V8__community.sql:32-76` (`shared_folders`, `shared_folder_items`), `V2__categories.sql:2-24` (`categories`, `song_categories`)
   - `TierService.kt:23-64, 441-451, 481-485` (`TierLimits`, `downgradeCleanup`, `requireCommunityWrite`)
   - `YoutubeVerifiedChannelClient.kt:91-105` (`fetchVideos` 최대 50개 `videos.list`), `VideoMetaClient.kt:21-68` (`YoutubeOEmbedClient`)
   - `CommunityService.kt:451-480, 492-541, 832-896` (`paidOwners`, `requireVisibleFolder`, `publicSummaries`, `clone`)
   - `SongService.kt:598-613` (`replaceCategories`), `PlaylistImportService.kt:73-175` (`import`, `linkCategory`)
   - `PracticePage.tsx:1642-1693` (`loadSongList`), `2221` (`btnAddSong` 미등록 곡), `2245-2314` (`folderOptions`, `editingList`), `2472-2570` (`renderSongItem`), `2579-2596` (`handleUrlSubmit`), `3255-3350` (`#ppFolderPanel`, `#folderSelect`, `#folderList`), `3409-3431` (`#urlForm2`, `#urlInput2`)
   - `FolderSheet.tsx:119-147, 302-378`, `QuickAddSheet.tsx:203-280`, `AppSelect.tsx:8-33`, `tokens.css:9-206`, `test/design_rules.test.js:172-200`
4. **④ 작업 줄 충돌:**
   - `git status -sb` 및 `gh pr list --state open` 확인 완료(열린 PR 없음 `[]`, 충돌하는 활성 진행 파일 없음).
5. **⑤ 메뉴얼 게이트 (계약·스키마·토큰 변경 목록 — 사용자 확정 대상):**

| 변경 항목 | 변경 내용 | 이유 | 검증 방법 |
| --- | --- | --- | --- |
| DB 스키마 | `V18__user_pinned_folders.sql` 신규 테이블 `user_pinned_folders` 추가 | 커뮤니티 폴더 참조 기기 간 동기화 (`D1-A`) | Flyway 마이그레이션 + 격리 Postgres 통합 테스트 |
| `TierLimits` / `TierLimitsDto` / `TierUsageDto` | `pinnedFolders: Int?` (무료 10 / Pro 50 / Pro+ 50 / owner `null`), 사용량 `pinnedFolders: Long` 추가 | 참조 폴더 핀 상한 적용 (`D3-1a`) | 백엔드 단위·통합 테스트 (`GET /api/v1/me`) |
| API 경로 (신규 5개) | `POST /api/v1/songs/batch`, `GET /api/v1/pinned-folders`, `PUT /api/v1/pinned-folders/{folderId}`, `DELETE /api/v1/pinned-folders/{folderId}`, `GET /api/v1/pinned-folders/{folderId}` | Smart Paste 일괄 등록 + 참조 폴더 CRUD (`D1-A`, `D5`) | Ktor 통합 테스트 + A↔B 교차 접근 테스트 |
| API DTO 확장 | `PublicFolderSummaryDto.pinnedByMe: Boolean = false` 추가 | 커뮤니티 시트에서 현재 참조 여부 표시 (`D3-A`) | 기존 커뮤니티 테스트 호환 + 신규 단언 |
| CSS 토큰 | `frontend/src/styles/tokens.css` 3블록에 `--ref-ink` 추가(`#38586B` / `#8CB4C9`) + `test/design_rules.test.js` `DS2_COLOR_TOKENS` 추가 | 참조 폴더 시각 구분 (`D4-A`) | `node --test test/design_rules.test.js` (`DR-7`, `DR-8`) |
| 공용 컴포넌트 | `AppSelectOption`에 선택 필드 `group?: string`, `tone?: 'default' \| 'ref'`, `badge?: string` 추가 | 플레이어 폴더 드롭다운 그룹·참조 시각 구분 | 기존 `AppSelect` 호출부 하위 호환 + E2E |

---

## 1. Step LB-1: 백엔드·DB 구현 명세 (시니어 직접 구현 → 주니어 4단계)

### 1.1 DB 마이그레이션: `src/main/resources/db/migration/V18__user_pinned_folders.sql`

> **핵심 설계:** `folder_id`에는 `shared_folders(id)` FK를 걸지 않는다. `shared_folders`가 원본 분류 삭제(`ON DELETE CASCADE`) 등으로 삭제되어도 `user_pinned_folders` 행을 보존해 플레이어에서 `"원본이 비공개/삭제됨"` 안내 + `[참조 해제]`를 표시하기 위함이다(`D1-A`). `title_snapshot`에 핀 시점(또는 마지막 정상 조회 시점)의 제목을 보관해 원본 삭제 후에도 어떤 폴더였는지 식별한다.

```sql
-- V18__user_pinned_folders.sql
-- LB-1 (D1-A): 사용자 커뮤니티 폴더 참조(핀) 테이블. categories 쿼터를 차감하지 않는다.
-- folder_id는 원본 삭제 후에도 참조 행을 유지해 안내 + [참조 해제]를 보여주기 위해 FK를 두지 않는다.
CREATE TABLE user_pinned_folders (
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id      UUID NOT NULL,
  title_snapshot TEXT NOT NULL DEFAULT '' CHECK (char_length(title_snapshot) <= 100),
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, folder_id)
);

CREATE INDEX user_pinned_folders_user_order_idx
  ON user_pinned_folders (user_id, sort_order ASC, created_at DESC);
```

### 1.2 Exposed ORM 매핑: `src/main/kotlin/ulevelp/db/Tables.kt`

| SQL 컬럼 (`user_pinned_folders`) | SQL 타입·제약 | Exposed 정의 (`object UserPinnedFoldersTable : Table("user_pinned_folders")`) |
| --- | --- | --- |
| `user_id` | `UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE` | `val userId = uuid("user_id").references(UsersTable.id, onDelete = ReferenceOption.CASCADE)` |
| `folder_id` | `UUID NOT NULL` | `val folderId = uuid("folder_id")` |
| `title_snapshot` | `TEXT NOT NULL DEFAULT ''` | `val titleSnapshot = text("title_snapshot").default("")` |
| `sort_order` | `INTEGER NOT NULL DEFAULT 0` | `val sortOrder = integer("sort_order").default(0)` |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | `val createdAt = timestampWithTimeZone("created_at").defaultExpression(CurrentTimestampWithTimeZone)` |
| `PRIMARY KEY` | `(user_id, folder_id)` | `override val primaryKey = PrimaryKey(userId, folderId)` |

### 1.3 티어 한도 확장: `src/main/kotlin/ulevelp/service/TierService.kt`

- `TierLimits`에 `val pinnedFolders: Int? = 10` 추가:
  - `FREE`: `pinnedFolders = 10`
  - `PRO`: `pinnedFolders = 50`
  - `PRO_PLUS`: `pinnedFolders = 50`
  - `ownerLimits`: `pinnedFolders = null` (무제한)
- `TierLimitsDto`에 `val pinnedFolders: Int? = null`, `TierUsageDto`에 `val pinnedFolders: Long = 0` 추가.
- `pinnedFolderCount(userId: UUID): Long` 및 `requirePinnedFolderSlot(ctx: TierContext)` 추가:
  - 초과 시 HTTP `403`, code `PINNED_FOLDER_LIMIT_EXCEEDED`, `detail = { feature: "pinned_folders", tier: ctx.tier, limit, nextTier }` (`tierLimitExceeded` 패턴 재사용).

### 1.4 API 계약 전수 명세 (공통: `/api/v1`, 인증 `SupabaseAuthPlugin`, 응답 헤더 `Cache-Control: no-store`)

#### A. `POST /api/v1/songs/batch` (Smart Paste 일괄 등록 — `SongRoutes.kt`, `SongService.kt`)

- **권한:** 로그인 사용자 전 티어(무료 포함).
- **요청 JSON:**
  ```json
  {
    "videoIds": ["dQw4w9WgXcQ", "9bZkp7q19f0"],
    "categoryId": "uuid-or-null",
    "newCategory": false,
    "categoryName": "optional-string-1..20"
  }
  ```
  - 검증 규칙:
    - `videoIds`: 필수 배열, 길이 `1..50` (0개 또는 51개 이상 → `400 INVALID_INPUT`). 각 원소는 `SongService.VIDEO_ID_REGEX` (`^[A-Za-z0-9_-]{11}$`) 일치해야 함(형식 불일치 시 `400 INVALID_INPUT`). 요청 내 중복 `videoId`는 순서 유지하며 1회로 dedup.
    - 분류 지정(선택):
      - `categoryId == null && !newCategory`: 분류 지정 안 함(`categoryId = null` 반환).
      - `categoryId != null && !newCategory`: 기존 내 분류 UUID(`categoryName` 동시 전달 시 `400 INVALID_INPUT`). 타인/미존재 분류는 `404 NOT_FOUND`.
      - `categoryId == null && newCategory == true`: 새 분류 생성(`categoryName` 필수, trim 후 `1..20`자, 빈 값/초과 시 `400 INVALID_INPUT`, 이름 중복 시 `409 CONFLICT`, 분류 칸 초과 시 `403 CATEGORY_LIMIT_EXCEEDED` — 아무 곡도 등록하지 않고 즉시 중단).
      - `categoryId != null && newCategory == true`: `400 INVALID_INPUT`.
- **메타데이터 조회 (트랜잭션 밖 실행 — `backend-kotlin.md` §1·§5):**
  1. `VideoTitlesTable`에 이미 캐시된 `videoId` 조회.
  2. 캐시 미스 목록에 대해:
     - `YoutubeChannelClient`(즉 `YOUTUBE_API_KEY` 주입 시 `fetchVideos(chunk)` — 50개 일괄 1회 호출) 우선 시도. 예외(`CancellationException` 제외) 시 로그 경고 후 oEmbed fallback.
     - API 키 미설정 또는 누락 항목은 `VideoMetaClient.fetch(videoId)`(oEmbed) 병렬 조회(`Semaphore(8)`).
  3. 조회 성공 항목은 `VideoTitlesTable.batchInsert(..., ignore = true)`로 캐시. 둘 다 실패한 항목도 곡 등록은 허용(`title = SongService.UNTITLED`, `artist = ""`).
- **DB 트랜잭션 (`DatabaseFactory.dbQuery` + `tierContext(userId, lock = true)`):**
  - 분류 검증/생성 수행.
  - 기존 내 `songs`에 있는 `videoId`는 곡 한도를 차감하지 않고, 분류 지정 시 `SongCategoriesTable.insertIgnore`로 연결(`alreadyInLibrary++`).
  - 신규 `videoId`는 `remainingSongSlots(ctx)`가 0이면 `skippedLimit++`로 건너뛰고(부분 등록), 여유가 있으면 `SongsTable.insert` + `OutboxRepository.enqueueIfSyncEnabled` + 분류 연결(`imported++`).
  - 분류가 있으면 `SharedFolderSync.resyncCategories(this, userId, listOf(targetCategoryId))` 호출.
- **응답 (`200 OK`):**
  ```json
  {
    "categoryId": "uuid-or-null",
    "categoryCreated": false,
    "imported": 3,
    "alreadyInLibrary": 1,
    "skippedLimit": 1,
    "songs": [ /* 이번에 신규 생성되거나 분류 연결된 SongDto 목록 */ ]
  }
  ```
- **에러 표:** `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `403 CATEGORY_LIMIT_EXCEEDED`, `404 NOT_FOUND`, `409 CONFLICT`, `503 DB_UNAVAILABLE`.

#### B. `GET /api/v1/pinned-folders` (내 참조 폴더 목록 — `PinnedFolderRoutes.kt`, `PinnedFolderService.kt`)

- **권한:** 로그인 사용자 전 티어.
- **동작:** `user_pinned_folders`에서 `user_id = user.id`를 `sort_order ASC, created_at DESC`로 조회하고 `shared_folders`를 `LEFT JOIN`.
- **가용성 판정 (`available` & `unavailableReason`):**
  - `shared_folders` 행이 없음 → `available = false, unavailableReason = "deleted"`
  - `hidden_at != null` → `available = false, unavailableReason = "hidden"`
  - `is_public == false` → `available = false, unavailableReason = "private"`
  - `kind == "user"`이고 `owner_id`가 `paidOwners`에 없음 → `available = false, unavailableReason = "owner_downgraded"`
  - `kind == "monthly_pick"`이고 `month > thisMonth(KST)` → `available = false, unavailableReason = "private"`
  - 그 외 → `available = true, unavailableReason = null` (정상 공개 시 `title_snapshot`이 원본 `title`과 다르면 최신 제목으로 표시).
- **응답 (`200 OK`):**
  ```json
  {
    "folders": [
      {
        "folderId": "uuid",
        "available": true,
        "unavailableReason": null,
        "title": "네오소울 필수 리프 10선",
        "titleI18n": {},
        "kind": "user",
        "owner": { "id": "uuid", "publicName": "GuitarLab", "isCreator": true, "creatorBadge": "PRO" },
        "itemCount": 10,
        "coverVideoId": "dQw4w9WgXcQ",
        "autoSync": true,
        "sortOrder": 0,
        "pinnedAt": "2026-12-01T07:00:00Z"
      }
    ]
  }
  ```
  - `available == false`일 때: `title = title_snapshot` (비어 있으면 `""`), `titleI18n = {}`, `kind = null`, `owner = null`, `itemCount = 0`, `coverVideoId = null`, `autoSync = false`.

#### C. `PUT /api/v1/pinned-folders/{folderId}` (참조 추가 — 멱등)

- **권한:** 로그인 사용자 전 티어.
- **검증·동작 (`DatabaseFactory.dbQuery` + `tierContext(userId, lock = true)`):**
  1. `folderId` UUID 파싱 실패 → `400 INVALID_INPUT`.
  2. 이미 `(userId, folderId)`가 존재하면 핀 상한을 추가 차감하지 않고, 현재 `folder`가 공개 중이면 `title_snapshot` 갱신 후 `200 OK` 반환(멱등).
  3. 미존재 시:
     - `requireVisibleFolder(folderId)` (비공개·숨김·삭제·무료 소유자 → `404 NOT_FOUND`).
     - `row[SharedFoldersTable.ownerId] == userId` → `400 INVALID_INPUT` (`"내 폴더는 참조할 수 없습니다."` — `setLike`/`clone`과 동일 정책).
     - `requirePinnedFolderSlot(ctx)` (초과 시 `403 PINNED_FOLDER_LIMIT_EXCEEDED`).
     - `UserPinnedFoldersTable.insertIgnore` (`titleSnapshot = row[SharedFoldersTable.title].take(100)`).
- **응답 (`200 OK`):** `{ "pinned": true, "folderId": "uuid", "pinnedCount": 3 }`

#### D. `DELETE /api/v1/pinned-folders/{folderId}` (참조 해제 — 멱등)

- **권한:** 로그인 사용자 전 티어.
- **동작:** `UserPinnedFoldersTable.deleteWhere { (userId eq user.id) and (folderId eq folderId) }` — 원본 `shared_folders`가 이미 삭제·비공개여도 항상 정상 삭제. 이미 없어도 멱등 `200 OK`.
- **응답 (`200 OK`):** `{ "pinned": false, "folderId": "uuid", "pinnedCount": 2 }`

#### E. `GET /api/v1/pinned-folders/{folderId}` (참조 폴더 상세 + 곡 목록)

- **권한:** 로그인 사용자 전 티어. 본인 `user_pinned_folders`에 등록된 `folderId`만 조회 가능(미등록 시 `404 NOT_FOUND` — 타인 참조 행 접근 차단).
- **동작:**
  - 참조 행이 존재하고 원본이 가용하면 `fillTitlesForFolder(folderId)`(트랜잭션 밖) 후 `PublicFolderItemDto` 목록 반환.
  - 참조 행이 존재하지만 원본이 비공개·숨김·삭제·소유자 무료 강등이면 `200 OK`로 `{ "folder": { ..., "available": false, "unavailableReason": "..." }, "items": [] }` 반환(플레이어가 에러가 아닌 정상 "원본 비공개/삭제됨" 상태 UI를 렌더링).

#### F. 기존 `PublicFolderSummaryDto` 확장 (`CommunityService.kt:81-98`)

- `val pinnedByMe: Boolean = false` 필드 추가. `publicSummaries(rows, viewerId)`에서 `UserPinnedFoldersTable`을 `folderIds`로 1회 조회해 세팅한다.

### 1.5 LB-1 테스트 표 (100% 전수)

| ID | 테스트 대상 | 시나리오 | 기대 결과 | 잡아야 할 버그·가드 |
| --- | --- | --- | --- | --- |
| T1-1 | `V18` 마이그레이션 | 스키마 초기화 후 Flyway 적용 | `user_pinned_folders` 테이블·인덱스 생성 성공 | DDL 문법·제약 오타 |
| T1-2 | `POST /songs/batch` | 신규 3곡 + 기존 1곡 + 분류 지정 | `200`, `imported=3, alreadyInLibrary=1, skippedLimit=0`, 기존 곡도 분류 연결, 곡 한도 3만 차감 | 기존 곡 중복 한도 차감·분류 누락 |
| T1-3 | `POST /songs/batch` | 남은 곡 한도 2칸일 때 신규 4곡 요청 | `200`, `imported=2, skippedLimit=2` (부분 등록) | 한도 초과 시 전체 실패 또는 한도 돌파 |
| T1-4 | `POST /songs/batch` | `newCategory=true`인데 분류 한도 0 | `403 CATEGORY_LIMIT_EXCEEDED`, 곡 0건 삽입 | 분류 실패 후 곡만 고아 삽입 |
| T1-5 | `POST /songs/batch` | 51개 요청 / 잘못된 `videoId` / `categoryId`+`newCategory` 동시 | `400 INVALID_INPUT` | 입력 검증 누락 |
| T1-6 | `POST /songs/batch` | `videos.list` 실패 시 oEmbed fallback | oEmbed로 제목·아티스트 채워 등록 성공 | 외부 API 실패 시 500 전파 |
| T1-7 | `PUT /pinned-folders/{id}` | 무료 유저 공개 폴더 참조 + 재호출(멱등) | `200`, `pinned=true`, `categories` 쿼터 0 변화, 재호출 시 상한 미초과 | 무료 유저 차단 또는 멱등 위반 |
| T1-8 | `PUT /pinned-folders/{id}` | 무료 유저 11번째 참조 시도 | `403 PINNED_FOLDER_LIMIT_EXCEEDED` | 핀 상한 미적용 |
| T1-9 | `PUT /pinned-folders/{id}` | 자기 폴더 / 비공개 / 숨김 / 무료 소유자 폴더 참조 | 자기 폴더 `400`, 나머지 `404` | 비공개 폴더 유출 |
| T1-10 | `GET /pinned-folders` & `/{id}` | 참조 후 원본 비공개·삭제·소유자 무료 강등 | 참조 행 유지, `available=false`, `unavailableReason` 정확(`private`/`deleted`/`owner_downgraded`), `items=[]` | 원본 삭제 시 CASCADE 소실 또는 곡 노출 |
| T1-11 | `DELETE /pinned-folders/{id}` | 원본 삭제된 참조 폴더 해제 + 재호출 | `200`, `pinned=false`, 멱등 | 원본 부재 시 삭제 실패 |
| T1-12 | 교차 사용자 격리 | 사용자 A가 핀한 폴더를 사용자 B가 `GET /pinned-folders/{id}` 호출 | `404 NOT_FOUND`, B의 `GET /pinned-folders`에 A 행 미노출 | A↔B 데이터 누출 |

---

## 2. Step LB-2: 프론트 1 구현 명세 — Smart Paste · N:M 뱃지 · 아티스트별 뷰

### 2.1 순수 함수 모듈: `frontend/src/lib/smartPaste.mts`

- `export interface SmartPasteParseResult { videoIds: string[]; duplicateInInput: number; invalidTokens: number; truncatedCount: number; }`
- `export const MAX_BATCH_VIDEO_IDS = 50;`
- `export function parseMultipleYoutubeUrls(raw: string): SmartPasteParseResult`:
  - 입력 문자열을 공백·개행·탭·쉼표·세미콜론(`[\s,;]+`)으로 분리.
  - 각 토큰에 기존 `videoIdFrom(token)`(`frontend/src/lib/security.ts:103-108`) 적용.
  - 유효 `videoId`가 중복되면 `duplicateInInput++`, 추출 실패 토큰은 `invalidTokens++`.
  - 고유 `videoId`가 `50`개 초과면 앞 50개만 유지하고 나머지는 `truncatedCount`에 합산.
- `export function isMultiYoutubeInput(raw: string): boolean`:
  - 단일 재생목록 URL(`playlistUrlFrom(raw) !== null`이면서 공백/개행이 없는 단일 토큰)은 `false` (기존 `PlaylistImportModal` 우선).
  - 그 외 `parseMultipleYoutubeUrls(raw).videoIds.length >= 2`이면 `true`.
- `export interface ArtistGroup { key: string; name: string; songs: SongDto[]; }`
- `export const ARTIST_FOLDER_PREFIX = '__artist:';`
- `export const UNKNOWN_ARTIST_KEY = '__artist:';`
- `export function buildArtistGroups(songs: SongDto[], unknownLabel: string): ArtistGroup[]`:
  - `songs`의 `artist.trim()`을 대소문자 무시 키(`toLowerCase()`)로 그룹핑(표시명은 첫 등장 원문 `trim()`, 빈 문자열은 `UNKNOWN_ARTIST_KEY` + `unknownLabel`).
  - 정렬: 곡 수 내림차순 → 이름 오름차순(`localeCompare`), `아티스트 미지정`은 항상 맨 아래.

### 2.2 `PracticePage.tsx` URL 입력창 & `SmartPasteModal.tsx`

- **URL 입력창 변경 (`PracticePage.tsx:2732-2736, 3409-3425`):**
  - `#urlInput1`, `#urlInput2`의 `type="url"` → `type="text" inputMode="url"`로 변경(여러 줄·공백 구분 URL 제출 시 네이티브 URL validation 차단 방지).
  - 두 입력창 모두 `onPaste` 핸들러 추가: `const pasted = e.clipboardData.getData('text');`가 `isMultiYoutubeInput(pasted)`이면 `e.preventDefault()`, `closeDrawer()`, `setSmartPasteRaw(pasted)`로 즉시 모달 오픈.
  - `handleUrlSubmit`에서도 `playlistUrlFrom` → `isMultiYoutubeInput` → 단일 `videoIdFrom` 순으로 판정.
- **`frontend/src/components/practice/SmartPasteModal.tsx`:**
  - `PlayerDialog` 패턴(포커스 트랩·Esc 닫기·바깥 클릭 닫기·`data-pp-dialog=""`) 준수.
  - 비로그인 상태에서 열리면 로그인 안내 문구 + `[닫기]`만 표시(API 호출 0).
  - 로그인 상태: `songsList`에서 이미 있는 `videoId` 세트와 `me?.limits.songs` 남은 칸 계산해 미리보기 칩(`감지됨 N곡`, `신규 등록 M곡`, `이미 보관함 K곡`, `한도 초과 건너뜀 L곡`) 표시.
  - 분류 선택 라디오 3종: `기존 분류에 추가`(기본, 분류 1개 이상일 때) / `새 분류 만들기`(남은 분류 칸 0이면 비활성 + 안내) / `분류 지정 안 함`.
  - 경합 가드: `busyRef` + `seqRef` + `activeUid` 대조. 제출 성공 시 `onImported(result)` 콜백으로 `loadSongList({ silent: true })` 호출 및 결과 토스트/메시지 표시.
  - 모달 푸터 버튼: `[취소]`(텍스트 버튼 `--radius-block`) + `[N곡 일괄 추가]`(대표 주 행동 `--fill1` 채움 `--radius-block`, `data-primary-cta="true"`).

### 2.3 N:M `categoryIds` 병합 전수 점검 & 곡 카드 소속 폴더 뱃지

- **`categoryIds` 병합 점검 지점 (`PracticePage.tsx`):**
  - `toggleSongCategory`(L1715-1736), `saveSongEdit`(L1759-1770), 분류 삭제 시 로컬 정리(L1865), `SmartPasteModal` 완료 후 목록 재조회(`loadSongList`) 모두 서버 응답 `categoryIds` 배열 전체로 동기화(단일 덮어쓰기 없음 확인).
- **곡 카드 소속 폴더 뱃지 (`PracticePage.tsx:2472-2557` `renderSongItem`):**
  - 시안 선택지 A(추천, 확정 시 반영; B 선택 시 단일 카운트 뱃지로 조정):
    - `s.categoryIds` 중 `knownCategoryIds`에 존재하는 분류 이름 배열 추출.
    - 1개 이상일 때 메타 줄 아래 `<div className={styles.songCatBadges}>` 렌더링: 최대 2개 칩(`12px`, `--radius-block`, `1px solid var(--line)`, `--cream` 배경, `--muted` 글자) + 초과분 `+{rest}` 칩(`--surface2` 배경, `--ink` 글자).
    - `flex-wrap: wrap`으로 `390px` 모바일에서도 가로 잘림(G3) 방지.

### 2.4 아티스트별 뷰 (`PracticePage.tsx`)

- `folderOptions`에 `MY LIBRARY` 그룹(`전체 곡`, 사용자 분류들, `미분류`) 아래 `BY ARTIST` 그룹(`buildArtistGroups(allSongs, t('practice.artistUnknown'))`) 추가.
- `folderId.startsWith(ARTIST_FOLDER_PREFIX)`일 때:
  - 해당 아티스트 그룹의 곡만 필터링해 표시.
  - 가상 그룹이므로 `editingList`의 순서 드래그 핸들(`showDragHandles`)은 비활성화(`!isVirtualFolder`).

### 2.5 LB-2 테스트 표 (100% 전수)

| ID | 위치 | 시나리오 | 기대 결과 | 잡아야 할 버그·가드 |
| --- | --- | --- | --- | --- |
| T2-1 | `test/smart_paste.test.mjs` | 줄바꿈·공백·쉼표·shorts·youtu.be 혼합 5건 파싱 | 고유 `videoIds` 5건 추출 | 구분자·URL 형식 누락 |
| T2-2 | `test/smart_paste.test.mjs` | 중복 2건 + 무효 토큰 2건 + 55건 입력 | `videoIds.length=50, duplicateInInput=2, invalidTokens=2, truncatedCount=5` | 50개 상한·중복 제거 누락 |
| T2-3 | `test/smart_paste.test.mjs` | 단일 재생목록 URL vs 단일 영상 URL | 둘 다 `isMultiYoutubeInput === false` | 기존 단일/재생목록 흐름 가로채기 |
| T2-4 | `test/smart_paste.test.mjs` | `buildArtistGroups` 대소문자 혼합·공백·빈 artist | 동일 아티스트 병합, 곡 수 내림차순, 빈 artist 맨 아래 | 아티스트 중복 분리·정렬 오류 |
| T2-5 | E2E `practice` | `#urlInput1`에 3개 URL 붙여넣기 → 모달 오픈 → 일괄 추가 | `POST /api/v1/songs/batch` 호출, 목록 갱신, 뱃지 표시 | `type="url"` 개행 손실 또는 제출 차단 |
| T2-6 | E2E `practice` | 3개 분류 소속 곡 카드 렌더링 (`390px`, `1280px`) | 칩 2개 + `+1` 표시, G1~G4·G3 잘림 없음 | 뱃지 넘침·잘림 |
| T2-7 | E2E `practice` | 폴더 선택기에서 아티스트 그룹 선택 | 해당 아티스트 곡만 표시, 드래그 핸들 미노출 | 가상 폴더에서 순서 저장 오작동 |

---

## 3. Step LB-3: 프론트 2 구현 명세 — 참조·복제 폴더 통합 UI + 커뮤니티 연동

### 3.1 디자인 토큰 (`frontend/src/styles/tokens.css` & `test/design_rules.test.js`)

- `tokens.css` 3개 블록 모두에 `--ref-ink` 추가:
  - `:root` (라이트): `--ref-ink: #38586B;` (대비 ~6.7:1 on `--surface` `#F1F4F7`)
  - `@media (prefers-color-scheme: dark)` `:root:not([data-theme="light"])`: `--ref-ink: #8CB4C9;` (대비 ~7.4:1 on `--surface` `#20201E`)
  - `:root[data-theme="dark"]`: `--ref-ink: #8CB4C9;`
- `test/design_rules.test.js` `DS2_COLOR_TOKENS` 배열에 `'--ref-ink'` 추가(`DR-8` 자동 검증).

### 3.2 공용 `AppSelect.tsx` 확장

- `AppSelectOption` 확장(하위 호환 100% 유지):
  ```ts
  export interface AppSelectOption {
    value: string;
    label: string;
    meta?: string;
    group?: string;            // 이전 항목과 다르면 상단에 그룹 헤더(12px mono --muted) 렌더링
    tone?: 'default' | 'ref';  // 'ref'면 라벨 색상 var(--ref-ink), 굵기 700
    badge?: string;            // 우측 12px 모노 테두리 라벨 (예: "참조" / "REF")
  }
  ```
  - 키보드 탐색(↑↓)은 그룹 헤더를 건너뛰고 `options` 인덱스 기준으로만 이동.
  - 우측 `meta`(곡 수)는 `min-width: 44px; text-align: right; font-variant-numeric: tabular-nums;`로 고정해 `badge`(`참조`/`REF`)의 세로 정렬 라인이 자릿수(`5곡` vs `10곡`)와 무관하게 일직선으로 맞도록 유지한다.

### 3.3 플레이어 참조 폴더 UI (`PracticePage.tsx`, `apiClient.ts`)

- **API 클라이언트 (`frontend/src/lib/apiClient.ts`):**
  - `apiClient.songs.batchCreate(input)` → `POST /api/v1/songs/batch`
  - `apiClient.pinnedFolders.list()` → `GET /api/v1/pinned-folders`
  - `apiClient.pinnedFolders.get(folderId)` → `GET /api/v1/pinned-folders/{folderId}`
  - `apiClient.pinnedFolders.pin(folderId)` → `PUT /api/v1/pinned-folders/{folderId}`
  - `apiClient.pinnedFolders.unpin(folderId)` → `DELETE /api/v1/pinned-folders/{folderId}`
- **폴더 목록 통합 (`PracticePage.tsx`):**
  - `loadSongList`에서 `apiClient.pinnedFolders.list().catch(() => [])`를 병렬 로드(실패 시 기존 내 목록은 유지하고 참조만 빈 배열로 격리).
  - 참조 폴더 ID 접두사: `PINNED_FOLDER_PREFIX = '__pinned:'`.
  - 드롭다운 순서: `MY LIBRARY` → `PINNED` (참조 폴더가 1개 이상일 때, `tone: 'ref'` — 이미 `PINNED` 그룹으로 별도 분류되므로 드롭다운 행 우측의 `[참조]` 박스는 생략하고 `--ref-ink` 폴더명 + 곡 수만 표시) → `BY ARTIST`.
  - 참조 폴더 선택 시:
    - `EDIT` 버튼(`#folderEditBtn`) 및 드래그 핸들 숨김(읽기 전용).
    - 헤더에 참조 폴더명(`--ref-ink`) + `참조` 라벨 + 액션 그룹(`[내 폴더로 복제]` `--radius-block` 아웃라인 + `[참조 해제]` `--radius-block` 위험 텍스트) 배치.
    - `GET /api/v1/pinned-folders/{folderId}` 호출(`pinnedDetailSeqRef` + `activeUid` 경합 가드).
    - `available === false`: `"원본 폴더가 비공개되었거나 삭제되어 곡 목록을 불러올 수 없습니다."` 안내 + `[참조 해제]` 단독 노출(복제 버튼 숨김).
    - `available === true`:
      - 각 항목에 대해 `allSongs.find((s) => s.mediaType === 'youtube' && s.videoId === item.videoId)`로 내 보관함 매칭 검사.
      - 매칭됨: `[내 보관함]` 칩 표시, 클릭 시 기존 `switchToSong(matched)` 호출.
      - 미등록: `[읽기 전용]` 라벨 표시, 클릭 시 `openSongById(item.videoId, { params: { a: item.a, b: item.b, r: item.rate }, song: null })` 호출 → 내 `songs` 미등록 상태로 즉시 재생·A-B 반복, 저장 버튼(`#btnSave` = `btnAddSong`) 클릭 시 기존 1곡 추가 흐름(`requireSongSlots`) 작동.
    - `[내 폴더로 복제]` 클릭: 무료 유저면 요청 전 `t('community.err.upgrade')` 안내(요청 0), 유료 유저면 `apiClient.community.clone(folderId)` → 성공 시 `loadSongList({ silent: true })` + 결과 안내.
    - `[참조 해제]` 클릭: `apiClient.pinnedFolders.unpin(folderId)` → 성공 시 `pinnedFolders` 상태에서 제거 후 `ALL_FOLDER`로 이동.

### 3.4 커뮤니티 `FolderSheet.tsx` & `QuickAddSheet.tsx` 통합 (D3-A · D3-1a · 확정 시안 `LB_FolderSheet_전체시안.html`)

- **`FolderSheet.tsx` (우측 상단 아이콘 액션 + 핵심 툴바 2개 + 곡 목록 헤더 분리):**
  - **히어로 제목 줄 우측 상단(박스·테두리 없는 아이콘 버튼 2개 나란히):**
    1. `#folderLike` (좋아요): 글자·개수 제거, **하트 SVG 아이콘만** 표시(`role="switch"`, `aria-checked={f.likedByMe}`, `aria-label={t('folder.like')}`). 미클릭은 `fill: none; stroke: var(--ink)`, 클릭(활성)은 `fill: var(--fill1); stroke: var(--fill1)`(오렌지 채움 — SVG 속성이라 `DR-5` 글자색 금지 규칙 위반 없음).
    2. `#folderMoreBtn` (`⋯` 더보기): 하트 바로 옆에 테두리/박스 없이 배치. 클릭 시 팝오버 메뉴로 `#folderShare`(링크 공유)·`#folderReportBtn`(폴더 신고, `canReport`일 때만) 노출.
  - **히어로 작성자 줄:** 작성자 이름·크리에이터 뱃지 옆에 `#folderFollow`(`[팔로우]`/`[팔로잉]`, 작은 아웃라인 `--radius-block`) 배치.
  - **상단 컨트롤 툴바 (`#folderSheetControls`, 핵심 2개만 유지):**
    1. `#folderPin` (`[내 목록에 참조]` / `[참조 중 ✓]`): 대표 주 행동(1개, `--radius-block`, `--fill1` 강한 채움, `data-primary-cta="true"`).
    2. `#folderClone` (`[내 폴더로 복제]`): 보조 아웃라인 버튼(`--radius-block`, `styles.switchBtn`, 유료 전용 `requireCommunityWrite`).
  - **곡 목록 헤더 (`TRACKS · N`):** 우측 끝에 `#folderSelectMode`(`[곡 선택해 담기]` / `[선택 취소]`, 작은 아웃라인 `--radius-block`) 배치.
  - `togglePin(f)`: `busy.current.has('pin:' + f.id)` 잠금 + `isCurrent()` 가드 + `apiClient.pinnedFolders.pin/unpin` 호출 후 `patchFolder(f.id, { pinnedByMe: next })`. 핀 상한 403(`PINNED_FOLDER_LIMIT_EXCEEDED`) 시 `t('folder.err.pinLimit')` 표시.
- **`QuickAddSheet.tsx` (`#quickAddSheet`, L239-280):**
  - `target.kind === 'folder'`일 때:
    1. `#quickAddPin`: `[내 목록에 참조]` / `[참조 해제]` (주 행동 `--radius-block`, `--fill1` 채움)
    2. `#quickAddClone`: `[내 폴더로 복제]` (보조 `--radius-block` 아웃라인, 유료 전용)
    3. `#quickAddOpen`: `[폴더 자세히 보기]` (보조 `--radius-block` 아웃라인)
    4. `#quickAddCancel`: `[취소]` (텍스트/보조 `--radius-block`)
  - 모든 버튼 `--radius-block`(3px) 통일.

### 3.5 배치 약속 (`data-align-group`) & 4폭 스크린샷 검사

| 화면 / 영역 | `data-align-group` 약속 | 4폭(390 · 768 · 1150 · 1280) 확인 포인트 |
| --- | --- | --- |
| Smart Paste 모달 푸터 | `smartPasteFoot:center-y` | 390px에서 버튼 2개 겹침(G2)·터치 미달(G7a) 없음, `--radius-block` 통일 |
| 플레이어 참조 폴더 헤더 | `refHeader:center-y@768` | 390px 줄바꿈 자연스러움, `--ref-ink` 라이트/다크 대비 확인(Q9) |
| `FolderSheet` 툴바 | `detailControls:center-y` (기존 유지) | `#folderPin`(주) + `#folderClone`(보조) 동일 곡률 3px·주 행동 1개만 채움(Q1) |
| `QuickAddSheet` 액션 열 | `quickAddActions:left,right` | 전 폭 가로 100% 정렬, 터치 높이 ≥ 44px(G7a/G7b) |

### 3.6 다국어 신규 키 100% 전수 표 (`ko.mts` · `en.mts` · `ja.mts`)

| 키 | `ko.mts` | `en.mts` | `ja.mts` |
| --- | --- | --- | --- |
| `practice.smartPasteTitle` | `여러 곡 일괄 추가` | `Add multiple songs` | `複数曲を一括追加` |
| `practice.smartPasteDetected` | `감지됨 {n}곡` | `{n} detected` | `{n}曲検出` |
| `practice.smartPasteNew` | `신규 등록 {n}곡` | `{n} new` | `新規登録 {n}曲` |
| `practice.smartPasteDup` | `이미 보관함 {n}곡` | `{n} already in library` | `登録済み {n}曲` |
| `practice.smartPasteSkipLimit` | `한도 초과 건너뜀 {n}곡 (남은 칸 {left})` | `{n} skipped by limit ({left} left)` | `上限超過スキップ {n}曲 (残り{left}枠)` |
| `practice.smartPasteTruncated` | `최대 50곡까지 한 번에 추가할 수 있어 {n}곡은 제외되었어요.` | `Up to 50 songs at once; {n} omitted.` | `一度に追加できるのは最大50曲のため、{n}曲は除外されました。` |
| `practice.smartPasteExistingCat` | `기존 분류에 추가` | `Add to existing folder` | `既存フォルダに追加` |
| `practice.smartPasteNewCat` | `새 분류 만들기` | `Create new folder` | `新しいフォルダを作成` |
| `practice.smartPasteNoCat` | `분류 지정 안 함` | `No folder` | `フォルダを指定しない` |
| `practice.smartPasteSubmit` | `{n}곡 일괄 추가` | `Add {n} songs` | `{n}曲を一括追加` |
| `practice.smartPasteDone` | `{imported}곡 추가됨 (기존 {have}곡, 한도 건너뜀 {skip}곡)` | `Added {imported} ({have} existing, {skip} skipped)` | `{imported}曲追加（既存{have}曲・上限スキップ{skip}曲）` |
| `practice.smartPasteLoginReq` | `여러 곡을 일괄 추가하려면 로그인해 주세요.` | `Sign in to add multiple songs.` | `複数曲を一括追加するにはログインしてください。` |
| `practice.smartPasteItemNew` | `신규 등록` | `New` | `新規` |
| `practice.smartPasteItemDup` | `이미 보관함` | `In library` | `登録済み` |
| `practice.smartPasteItemSkip` | `한도 초과` | `Over limit` | `上限超過` |
| `practice.folderGroupMy` | `내 보관함` | `My Library` | `マイライブラリ` |
| `practice.folderGroupPinned` | `참조 폴더` | `Pinned Folders` | `参照フォルダ` |
| `practice.folderGroupArtist` | `아티스트별` | `By Artist` | `アーティスト別` |
| `practice.artistUnknown` | `아티스트 미지정` | `Unknown Artist` | `アーティスト未設定` |
| `practice.refBadge` | `참조` | `REF` | `参照` |
| `practice.refReadOnlyChip` | `읽기 전용` | `Read-only` | `読み取り専用` |
| `practice.refInLibraryChip` | `내 보관함` | `In library` | `登録済み` |
| `practice.refReadOnlyHint` | `읽기 전용 참조 목록 · 곡을 눌러 바로 재생하고, 저장 시 내 보관함에 추가됩니다.` | `Read-only pinned list · Play any track now; saving adds it to your library.` | `読み取り専用の参照リスト・すぐに再生でき、保存時にマイライブラリへ追加されます。` |
| `practice.refCloneBtn` | `내 폴더로 복제` | `Clone to my folder` | `マイフォルダへ複製` |
| `practice.refUnpinBtn` | `참조 해제` | `Unpin` | `参照解除` |
| `practice.refUnavailable` | `원본 폴더가 비공개되었거나 삭제되어 곡 목록을 불러올 수 없습니다.` | `This source folder is private or deleted and can no longer be loaded.` | `元のフォルダが非公開または削除されたため、曲リストを読み込めません。` |
| `folder.pin` | `내 목록에 참조` | `Pin to my list` | `マイリストに参照` |
| `folder.pinned` | `참조 중 ✓` | `Pinned ✓` | `参照中 ✓` |
| `folder.unpin` | `참조 해제` | `Unpin` | `参照解除` |
| `folder.pinDone` | `내 플레이어 목록에 참조했어요.` | `Pinned to your player list.` | `プレイヤーリストに参照しました。` |
| `folder.unpinDone` | `참조를 해제했어요.` | `Removed from pinned folders.` | `参照を解除しました。` |
| `folder.err.pinLimit` | `참조 폴더 한도에 도달했어요. 기존 참조를 해제하거나 플랜을 업그레이드해 주세요.` | `Pinned folder limit reached. Unpin one or upgrade your plan.` | `参照フォルダの上限に達しました。既存の参照を解除するかプランをアップグレードしてください。` |

### 3.7 LB-3 테스트 표 (100% 전수)

| ID | 위치 | 시나리오 | 기대 결과 | 잡아야 할 버그·가드 |
| --- | --- | --- | --- | --- |
| T3-1 | `test/design_rules.test.js` | `DR-2`·`DR-4`·`DR-6`·`DR-7`·`DR-8` 전수 실행 | `--ref-ink` 3블록 일치, 곡률·글자 크기·색 규칙 0건 위반 | 다크 블록 누락·임의 곡률/색 |
| T3-2 | E2E `community` | 무료 유저가 `FolderSheet`에서 `[내 목록에 참조]` 클릭 | `PUT /pinned-folders/{id}` 성공, 버튼 `[참조 중 ✓]` 전환 | 무료 유저 참조 차단 |
| T3-3 | E2E `community` | 무료 유저가 `FolderSheet`에서 `[내 폴더로 복제]` 클릭 | 요청 0건, 업그레이드 안내 표시 | 무료 유저 복제 호출 |
| T3-4 | E2E `practice` | 참조 폴더 선택 → 미등록 곡 클릭 | 읽기 전용 재생(`videoId`+`a·b·rate` 반영), `EDIT`·드래그 미노출, `btnAddSong` 라벨 노출 | 참조 곡 클릭 시 자동 `POST /songs` |
| T3-5 | E2E `practice` | 참조 폴더 선택 → 원본 비공개/삭제 응답 | 안내 문구 + `[참조 해제]`만 노출, 해제 시 목록에서 제거 | 빈 목록/에러 화면으로 깨짐 |
| T3-6 | E2E `layout` | 4폭(390·768·1150·1280) 라이트·다크 캡처 | G0~G8 위반 0, Q1~Q9 통과, 액션 그룹 `--radius-block` 통일 | 390px 겹침·다크 대비 저하 |
