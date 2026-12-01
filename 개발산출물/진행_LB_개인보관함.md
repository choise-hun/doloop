# 진행 파일 — LB: 개인 보관함 고도화 (Smart Paste · N:M 뱃지 · 아티스트별 뷰 / 참조·복제 폴더 모델)

- **생성일:** 2026-12-01 (시니어 Gemini 임시 운용)
- **근거 문서:** [웹 완성 계획 §2](../계획/웹_완성_계획.md#2단계-lb-개인-보관함-고도화--다중-링크--nm-뱃지--아티스트별-뷰--참조-폴더-모델) · [상용 서비스 계획 §1 `11-2`](../계획/상용_서비스_계획.md#1-현재-작업-순서)
- **선행 완료:** `AU-2` [PR #91](https://github.com/choise-hun/doloop/pull/91) `main` 머지 확인 및 로컬 `main` fast-forward 동기화(`efeb852`).
- **확정 시안 / 구현 명세:** [LB_시안.html](명세/LB_시안.html) · [LB_FolderSheet_전체시안.html](명세/LB_FolderSheet_전체시안.html) · [LB_구현명세.md](명세/LB_구현명세.md) (2026-12-01 피드백 반영 완료).
- **사용자 확정 결정 (2026-12-01, `LB-0` 사전 기획):**
  - **`D1-A` (참조 폴더 범위·저장 방식):** 둘 다 지원 — ① **아티스트별 뷰**는 내 보관함 `songs.artist` 메타 기반 자동 가상 그룹(DB 저장·쿼터 0), ② **커뮤니티 폴더 참조(핀)**는 신규 DB 테이블 `user_pinned_folders(user_id, folder_id, sort_order, created_at)`에 저장해 기기 간 동기화(`categories` 쿼터 미차감). 원본 수정·자동 연동은 자동 반영, 원본 비공개·숨김·삭제·소유자 무료 강등 시 참조 행은 유지하되 플레이어에서 “원본이 비공개/삭제됨” 안내 + `[참조 해제]`만 표시(곡 자동 복사 금지).
  - **`D2-A` (곡 보유 한도 `songs` 경계):** 참조 폴더 곡은 읽기 전용 재생(내 `songs` 미등록·곡 한도 미차감, `shared_folder_items`의 `videoId · a · b · rate` 로드). 이미 내 `songs`에 있는 `videoId`는 내 곡과 자동 매칭. 미등록 곡에서 구간 저장·프리셋·녹음·메모 시 기존 `btnAddSong` 흐름대로 1곡 추가(`requireSongSlots` 적용).
  - **`D3-A` + `D3-1a` (커뮤니티 `clone` 통합 UX 및 티어 권한):** 커뮤니티 `FolderSheet`·`QuickAddSheet`에 `[내 목록에 참조]`(주 행동, 무료 포함 전 티어, 핀 상한 예: 무료 10 / 유료 50) + `[내 폴더로 복제]`(보조 행동, 기존 정책대로 유료 전용 `requireCommunityWrite`) 병치. 플레이어 참조 폴더 헤더에도 `[내 폴더로 복제]`·`[참조 해제]` 배치(참조 폴더에서 `EDIT`·드래그 비활성화). 같은 액션 그룹 내 버튼은 모두 `--radius-block`(3px) 통일·주 행동 1개만 강한 채움(DS2 규칙).
  - **`D4-A` (시각 구분 규격):** `tokens.css` 3개 블록(`:root`, `prefers-color-scheme: dark`, `:root[data-theme="dark"]`)에 신규 시맨틱 토큰 `--ref-ink` 추가(라이트 `#38586B` 대비 ~6.7:1, 다크 `#8CB4C9` 대비 ~7.4:1). 일반 폴더 이름은 `--ink`, 참조 폴더 이름은 `--ref-ink` + 우측 `12px` 모노 라벨(`참조`/`REF`, `--radius-block` 1px 테두리)로 구분.
  - **`D5` (Smart Paste 진입 & 3 Step 고정):** 플레이어 URL 입력창(`#urlInput1`, `#urlInput2`)에 여러 줄/공백 구분 YouTube URL 붙여넣기·제출 시 자동 감지해 일괄 추가 확인 모달(분류 선택 + 중복/한도 초과 안내) 오픈.
  - **엄격 제약 (사용자 지시):** **3 Step 분할(`LB-1`, `LB-2`, `LB-3`)을 절대 4 Step 이상으로 늘리지 않는다.** 명세 작성·구현 과정에서 범위가 예상보다 커져도 추가 분할 없이 3 Step 안에서 완결한다.

---

## 0. 코드 대조 전제 (`file:line` 증거)

- **실제 티어 한도 (`TierService.kt:53-63, 480-485`):** 분류(`categories`) 무료 5 / Pro 15 / Pro+ 30, 곡(`songs`) 무료 100 / Pro 1000 / Pro+ 2000, `communityWrite` 무료 `false` / 유료 `true`.
- **N:M 분류 기반 (`V2__categories.sql:16-23`, `SongService.kt:598-613`, `PlaylistImportService.kt:169-175`, `CommunityService.kt:994-1000`):** DB·서버 N:M 완비. 프론트 곡 카드(`PracticePage.tsx:2472-2557`)에 소속 폴더 수/뱃지 추가 및 `categoryIds` 병합 전수 점검 필요.
- **Smart Paste 파서·메타 클라이언트:** `frontend/src/lib/security.ts:103-108`(`videoIdFrom`), `frontend/src/lib/community.mts`(`playlistUrlFrom`), 서버 `YoutubeVerifiedChannelClient.kt:91-105`(`videos.list` 50개 일괄 조회), `VideoMetaClient.kt:26-68`(oEmbed fallback).
- **미등록 곡 읽기 전용 재생 기반:** `PracticePage.tsx:2221`(`videoId != null && song == null` 상태 재생·A-B 반복 지원, 저장 시 `btnAddSong`으로 등록).

---

## 1. 단계 표 (3 Step 고정 — 추가 분할 엄금)

| Step | 담당 | 상태 | 브랜치 / PR | 결과 파일 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **LB-0 (사전 기획)** | 시니어 (Gemini 임시 운용) | **완료** (2026-12-01 사용자 확정) | 로컬 문서 (`main` `efeb852`) | 이 진행 파일 | `D1-A`, `D2-A`, `D3-A`(`D3-1a`), `D4-A`, `D5` 확정 · 3 Step 고정 |
| **LB-0b (시안·상세 명세)** | 시니어 (Gemini 임시 운용) | **검토 대기** (2026-12-01 초안 완료) | 로컬 문서 (`main` `efeb852`) | [LB_시안.html](명세/LB_시안.html) · [LB_구현명세.md](명세/LB_구현명세.md) | HTML 시안·선택지 + 3 Step(`LB-1`~`LB-3`) 전수 계약·테스트 명세 작성 완료 |
| **LB-1 (백엔드·DB)** | 시니어 직접 구현 (Claude) → 주니어 4단계 | **완료** (2026-12-01 PR #93 `main` 머지 `01d379e`) | `step/LB-1` · [PR #93](https://github.com/choise-hun/doloop/pull/93) | [결과/LB-1.md](결과/LB-1.md) | `V18__user_pinned_folders.sql`, 참조 폴더 API, `POST /api/v1/songs/batch`, `pinnedByMe`. 전체 회귀(`./gradlew test` 52 suites / 481 tests, `npm test` 58 suites / 579 tests) · PR #93 CI 6/6 통과 · Codex 리뷰 무결함 확인 |
| **LB-2 (프론트 1: Smart Paste · N:M 뱃지 · 아티스트 뷰)** | 시니어 직접 구현 (Claude) → 주니어 4단계 → 시니어 3-P | **PR #94 CI 통과 · 리뷰 3건(P2) 3-P 대기** (2026-12-01) | `step/LB-2` · [PR #94](https://github.com/choise-hun/doloop/pull/94) | [결과/LB-2.md](결과/LB-2.md) | 4단계 전체 회귀(`npm test` 583/583, `test:e2e` 1094/1096 + 플레이키 2건 순차 6/6 통과)·4폭 Q1~Q9·PR #94 CI 통과. Codex P2 리뷰 3건 시니어 3-P 핀포인트 수정 대기 |
| **LB-3 (프론트 2: 참조·복제 폴더 통합 UI + 커뮤니티 연동)** | 시니어 직접 구현 → 주니어 4단계 | 대기 | - | `결과/LB-3.md` | `--ref-ink` 토큰 3블록, 플레이어 참조 폴더·읽기 전용 재생·복제/해제, 커뮤니티 `FolderSheet`/`QuickAddSheet` 참조·복제 통합, E2E·4폭 스크린샷 |

---

## 2. 다음 세션 시작 지시 — LB-2 시니어 3-P 핀포인트 결함 수정

```text
# Claude (시니어) — LB-2 PR #94 핀포인트 결함 수정
.team_docs/프롬프트_템플릿_4단계.md §3-P(핀포인트 검증)를 따른다.
목표: PR #94의 Codex P2 리뷰 결함 3건만 확인하고 수정한다. 전체 PR 재검증은 하지 않는다.
입력: PR #94, head 24e098b, 최신 CI 결과 https://github.com/choise-hun/doloop/actions/runs/46637951192
결함 목록:
1. frontend/src/pages/PracticePage.tsx:2310 — 아티스트 폴더 선택 시 BulkTitleDialog의 __artist: 키 미처리 (https://github.com/choise-hun/doloop/pull/94#discussion_r4753507253)
2. frontend/src/components/practice/SmartPasteModal.tsx:193 — tabbable 미리보기 목록이 DIALOG_FOCUSABLE에 없어 Shift+Tab 시 배경으로 포커스 이탈 (https://github.com/choise-hun/doloop/pull/94#discussion_r4753507263)
3. frontend/src/pages/PracticePage.tsx:3744 — Smart Paste 완료 후 현재 로드된 song/stRef.current.song의 categoryIds 미동기화 (https://github.com/choise-hun/doloop/pull/94#discussion_r4753507277)
읽기 범위: 위 파일의 해당 함수, 직접 호출부·피호출부, 관련 테스트만.
Git 처리: step/LB-2 브랜치의 로컬 수정·표적 회귀 테스트·인계 기록(또는 커밋·push)까지. 전체 회귀·CI 대기는 주니어 4단계가 맡는다. 머지·배포는 하지 않는다.
```

---

## 3. LB-1 시니어 구현 기록 (2026-12-01, Claude · `step/LB-1`)

### 3.1 변경 파일

| 파일 | 내용 |
| --- | --- |
| `src/main/resources/db/migration/V18__user_pinned_folders.sql` | 명세 §1.1 그대로(FK는 `users`만, `folder_id` FK 없음) |
| `src/main/kotlin/ulevelp/db/Tables.kt` | `UserPinnedFoldersTable`(+`MAX_TITLE_SNAPSHOT=100`), `ALL_TABLES` 추가 |
| `src/main/kotlin/ulevelp/service/TierService.kt` | `TierLimits.pinnedFolders`(무료 10 / Pro 50 / Pro+ 50 / owner `null`), DTO 2종 필드, `pinnedFolderCount`, `requirePinnedFolderSlot`(403 `PINNED_FOLDER_LIMIT_EXCEEDED`, detail `feature·limit·used·tier·nextTier·nextLimit`) |
| `src/main/kotlin/ulevelp/service/ProfileService.kt` | `/me` `usage.pinnedFolders` |
| `src/main/kotlin/ulevelp/service/SongService.kt` | `SongBatchTarget`·`SongBatchResponse`·`batchCreate`, 생성자 선택 인자 `youtubeChannelClient`, `MAX_BATCH_VIDEO_IDS=50` |
| `src/main/kotlin/ulevelp/routes/SongRoutes.kt` | `POST /songs/batch` 입력 검증 |
| `src/main/kotlin/ulevelp/service/PinnedFolderService.kt` (신규) | 목록·핀·해제·상세, 가용성 판정 |
| `src/main/kotlin/ulevelp/routes/PinnedFolderRoutes.kt` (신규) | `/api/v1/pinned-folders` GET·GET/{id}·PUT/{id}·DELETE/{id} |
| `src/main/kotlin/ulevelp/service/CommunityService.kt` | `PublicFolderSummaryDto.pinnedByMe`, `paidOwners`·`requireVisibleFolder`·`publicSummaries`·`publicItems`를 `private`→`internal`(공개 규칙 재사용) |
| `src/main/kotlin/ulevelp/Main.kt` | `SongService`에 `youtubeChannelClient` 주입, `PinnedFolderService`·라우트 등록 |
| `src/test/kotlin/ulevelp/song/SongBatchApiTest.kt` (신규) | T1-2~T1-6 (+T1-4b 새 분류·409, T1-6b `videos.list` 성공·둘 다 실패) |
| `src/test/kotlin/ulevelp/community/PinnedFolderApiTest.kt` (신규) | T1-1, T1-7~T1-12 |
| `src/test/kotlin/ulevelp/db/DatabaseMigrationAndIntegrityTest.kt` | 37개 테이블·스키마 18, `videoTitlesUpgradeUsesOriginalFetchTime` 실행 마이그레이션 수 1→2(V17+V18) |

### 3.2 명세 해석·결정 (주니어는 바꾸지 않는다 — 이견은 결과 파일에 기록)

1. **불가 사유 우선순위:** `deleted` → `hidden` → `owner_downgraded` → `private`(+미래 `monthly_pick`). 명세 §1.4 B는 `private`를 먼저 나열했지만, 실제 강등은 `downgradeCleanup`이 `is_public=false`로 만들어 `private`로만 보이게 되므로 소유자 무료 강등을 먼저 판정한다(T1-10 기대값과 일치).
2. **경로 `folderId` 형식 오류:** 명세 §1.4 C-1대로 `400 INVALID_INPUT`. GET 상세·DELETE도 같은 파서를 써서 일관(기존 커뮤니티 경로의 `parsePathUuid` 404와 다름).
3. **`songs/batch` 응답 `songs`:** 새로 만든 곡 + 분류에 연결된 기존 곡(요청 순서). 분류 미지정이면 기존 곡은 넣지 않는다. 이미 연결돼 있던 기존 곡도 포함.
4. **메타 조회 순서:** 사전 트랜잭션(잠금 없음)에서 분류 검증(남의 분류 404·분류 칸 403을 외부 호출 전에) → 보관함·`video_titles` 캐시에 없는 영상만 `videos.list` 1회(키 없음·실패 시 경고 로그) → 누락·빈 제목·비공개만 oEmbed(`Semaphore(8)`) → 잠금 트랜잭션에서 재검증·캐시 저장·삽입. 둘 다 실패하면 `(제목 없음)`·아티스트 `""`로 등록.
5. 핀 목록·상세 조회 때 원본 제목이 스냅숏과 다르면 `title_snapshot`을 최신 제목으로 갱신한다(원본 삭제 뒤 마지막 정상 제목 표시).

### 3.3 시니어 표적 검증 (로컬 Docker Postgres)

```text
./gradlew test --tests 'ulevelp.song.SongBatchApiTest' --tests 'ulevelp.community.PinnedFolderApiTest' --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest'
→ 25 tests (LB-1 신규 15 + 마이그레이션 10) 모두 PASSED
./gradlew test --tests 'ulevelp.community.CommunityApiTest' --tests 'ulevelp.integration.IntegrationApiTest' --tests 'ulevelp.song.PlaylistImportApiTest' --tests 'ulevelp.song.SongApiTest'
→ BUILD SUCCESSFUL (응답 모양이 바뀐 /me·공개 폴더 요약 인접 회귀)
```

- **미실행(주니어 4단계):** `./gradlew test` 전체, `npm test`(프론트 소스 무변경이지만 CI 동일 실행), PR 생성·CI, `결과/LB-1.md`.
- 프론트(`frontend/`) 소스는 건드리지 않았다. `apiClient`의 새 API·`pinnedByMe` 타입은 LB-3에서 추가한다.

---

## 4. LB-2 시니어 구현 기록 (2026-12-01, Claude · `step/LB-2`)

- **선행 확인:** PR #93(LB-1) `main` 머지 확인(`01d379e`, 2026-12-01T10:59Z) → `main` fast-forward → `step/LB-2` 생성. 구현 커밋 `c1aa582`.

### 4.1 변경 파일

| 파일 | 내용 |
| --- | --- |
| `frontend/src/lib/smartPaste.mts` (신규) | 명세 §2.1 그대로: `MAX_BATCH_VIDEO_IDS=50`, `parseMultipleYoutubeUrls`(`[\s,;]+`, 순서 유지 dedup, 잘림 수), `isMultiYoutubeInput`, `ARTIST_FOLDER_PREFIX`·`UNKNOWN_ARTIST_KEY`(`'__artist:'`), `buildArtistGroups`(제네릭 — `SongDto` 외 객체도 가능) |
| `frontend/src/lib/youtubeId.mts` (신규) | `videoIdFrom` 본체(`parseYoutubeVideoId`). `security.ts`의 `export function videoIdFrom`은 위임만 — export 이름·동작 불변(R0-T5 소스 검사 유지) |
| `frontend/src/components/practice/SmartPasteModal.tsx` (신규) | 미리보기 칩(감지·신규·이미 보관함·한도 초과)·항목 목록(최대 148px 스크롤)·50개 초과 안내, 분류 라디오 3종(기존 분류 기본 / 새 분류: 남은 칸 0이면 비활성 + 안내 / 지정 안 함), 비로그인은 안내 + `[취소]`만(API 0건). `busyRef`·`seqRef`(언마운트 시 증가)·제출 시 uid 대조 |
| `frontend/src/components/practice/PlayerDialog.tsx` (신규) | `PracticePage.tsx` 안의 `PlayerDialog`를 그대로 옮김(동작 동일) + 선택 인자 `footAlignGroup`. `DIALOG_FOCUSABLE` export |
| `frontend/src/pages/PracticePage.tsx` | `#urlInput`·`#urlInput2` `type="text"` + `onPaste` 감지, `handleUrlSubmit` 판정 순서, 계정 전환 시 모달 닫기, 일괄 추가 완료 → `#syncState` 문구 + 분류 폴더 열기 + `loadSongList({silent})`, 곡 카드 소속 폴더 칩, 아티스트별 가상 폴더(렌더 시점 정규화·드래그 핸들 비활성) |
| `frontend/src/components/common/AppSelect.tsx` · `.module.css` | `AppSelectOption.group?`(앞 항목과 다르면 머리글 `li[role=presentation][data-group-head]`, 12px 모노 `--muted`). 키보드 ↑↓는 항목 인덱스만, 활성 항목 스크롤은 id로 찾음, 목록 높이 계산에 머리글 포함 |
| `frontend/src/lib/apiClient.ts` | `SongBatchResultDto`·`SongBatchBody`, `apiClient.songs.batch` (`POST /api/v1/songs/batch`) |
| `frontend/src/lib/i18n/{ko,en,ja}.mts` | 명세 §3.6 중 LB-2 키 18개(`practice.smartPaste*` 15 · `folderGroupMy` · `folderGroupArtist` · `artistUnknown`). `folderGroupPinned`·`ref*`·`folder.*`는 LB-3 |
| `frontend/src/pages/PracticePage.module.css` | `smartPaste*`(칩·목록·라디오 44px·주 행동 `--fill1` 채움 `--radius-block`), `songCatBadges`·`songCatBadge`(12px·`--radius-block`·`--line` 테두리·`--cream`/`--muted`)·`songCatBadgeMore`(`--surface2`/`--ink`) |
| `test/lb2_smart_paste.test.js` (신규) | T2-1~T2-4 |
| `test/e2e/layout/practice-lb2.spec.js` (신규) | T2-5(붙여넣기·일괄 추가·분류 폴더 열림·칩 / 공백 구분 제출·새 분류 이름 필수·390px 푸터 / 한도 초과 미리보기·Esc 요청 0 / 비로그인 API 0 / 단일 URL 미가로채기), T2-6(390·1280), T2-7 |
| `test/e2e/layout/practice.spec.js` | SL1-01의 폴더 선택지 전체 열거 단언에 아티스트 그룹 항목(`Artist 3곡`)·머리글 2개 추가 — 명세 §2.4로 바뀐 계약 반영(단언 완화 아님) |

### 4.2 명세 해석·결정 (주니어는 바꾸지 않는다 — 이견은 결과 파일에 기록)

1. **곡 카드 뱃지 = 선택지 A**(명세 §2.3 "추천"). 분류 정렬 순서로 앞 2개 + `+N`, 지워진 분류 ID는 세지 않음, 미분류 곡은 칩 줄 없음. 인라인 목록·서랍 카드 모두 표시.
2. **`AppSelectOption.group`을 LB-2에서 먼저 추가:** §2.4의 `MY LIBRARY`/`BY ARTIST` 그룹 표시에 필요해서다. §3.2의 `tone`·`badge`·`meta` 고정 폭은 LB-3에 그대로 남는다.
3. **테스트 파일명:** 명세의 `test/smart_paste.test.mjs` 대신 `test/lb2_smart_paste.test.js` — `npm test`가 `test/*.test.js`만 돌기 때문(CI 포함 보장).
4. **입력 id:** 실제 id는 `#urlInput`(상태 변수 `urlInput1`)·`#urlInput2`. 명세의 `#urlInput1`은 상태 변수 이름이다.
5. **재생목록 판정:** `handleUrlSubmit`은 명세 순서(`playlistUrlFrom` → `isMultiYoutubeInput` → `videoIdFrom`)를 지키되, 입력에 구분자(`[\s,;]`)가 있으면 재생목록 판정을 건너뛴다(URL 파서가 개행을 지워 여러 URL을 재생목록 하나로 오인하는 경우 방지). 단일 토큰 재생목록은 기존 `PlaylistImportModal` 그대로.
6. **완료 후 동작:** 모달을 닫고 `#syncState`에 `practice.smartPasteDone`, 응답 `categoryId`가 있으면 기존 `pendingCategoryRef` 흐름으로 그 분류 폴더를 연다. 미리보기 남은 칸은 `limits.songs − 현재 목록 곡 수`(목록 없으면 `/me usage.songs`) 추정이고 실제 결과는 서버가 정한다. 신규 0곡이어도 기존 곡을 분류에 담는 경우는 제출 가능.
7. **`categoryIds` 병합 전수 점검(§2.3):** `toggleSongCategory`(낙관 반영 후 서버 `categoryIds` 배열 전체로 교체·실패 시 원래 배열), `saveSongEdit`(서버 배열 전체), 분류 삭제 정리(해당 ID만 제거), `PlaylistImportModal` "이 곡만 열기"(`[...ids, catId]` 병합), Smart Paste(목록 재조회) — 단일 값 덮어쓰기 0건. 수정 불필요.

### 4.3 시니어 표적 검증 (로컬, Node 24 · `npm run build` 후)

```text
npx tsc --noEmit -p .                                   → 오류 0
npm test                                                → 583 tests, pass 583, fail 0 (기존 579 + T2-1~T2-4)
npx playwright test test/e2e/layout/practice-lb2.spec.js --repeat-each=3 (×3회) → 24 passed ×3
npx playwright test test/e2e/layout/practice.spec.js test/e2e/player-category.spec.js test/e2e/home-category.spec.js test/e2e/practice-record.spec.js
  → 111 passed, 1 failed(SL1-01: 아티스트 그룹 추가로 선택지 열거 단언 변경) → 단언 갱신 후 SL1-01 passed
```

- 임시 스크린샷(390·1280 × 라이트·다크: 폴더 패널·선택기·모달)으로 칩 잘림·푸터 겹침·다크 대비를 눈으로 확인(파일은 세션 임시 폴더, 커밋 안 함). T2-7은 병렬 실행에서 마우스 hover가 활성 항목을 바꾸는 테스트 경합이 있어 마우스를 치운 뒤 키보드로 여는 방식으로 고쳤다.
- **미실행(주니어 4단계):** `npm run test:e2e` 전체, `./gradlew test`(백엔드 무변경이지만 CI 동일 실행), `LAYOUT_SHOTS` 4폭(768·1150 포함)+다크 Q1~Q9 정식 검토, PR 생성·CI, `결과/LB-2.md`.
- 실제 백엔드(로컬 Docker) 연결 상태의 Smart Paste 수동 조작은 하지 않았다(E2E는 가짜 API). LB-1 `POST /api/v1/songs/batch` 계약과 요청 모양은 E2E 단언으로 맞췄다.
