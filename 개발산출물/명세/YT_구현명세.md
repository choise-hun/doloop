# YT 유튜브 재생목록 연결 — 제안 검토 판정과 구현 명세

> 2026-12-25 / Mac / Claude 시니어 1단계(검토·명세만). 기준 `main`=`ad4d7f78`. **구현 미승인 — §1 결정 대기.** 제품 코드·테스트는 바꾸지 않았다.
> 입력: 사용자가 준 "YouTube 연동 및 등록 편의성 개선 제안"(이하 **원안**).
> 이 문서가 확정하는 것은 `YT-1`(서버)의 계약이다. `YT-2`는 화면 시안 확정 뒤, `YT-3`은 `YT-1` 결과를 본 뒤 세부를 쓴다(`문서_운영.md` §4).

## 0. 결론

- 방향(유튜브 = 찾고 담는 곳, 앱 = 연습·관리)은 채택한다. 첫 작업도 원안대로 **재생목록 연결**이다.
- 동기화 방식은 원안에서 바꾼다: 서버 정기 조회 대신 **앱을 열 때 묶음 확인 → 바뀐 목록만 전체 조회**, 라이브러리 비교 대신 **연결별 "처리한 영상" 기록**.
- 원안이 신규로 적은 항목 중 크롬 확장과 여러 URL 붙여넣기는 **이미 구현돼 있다**. 모바일 공유는 기존 계획 `M3-2`에 있다. 새 ID로 다시 만들지 않는다.
- 어떤 방식으로도 만들 수 없는 항목 6개는 폐기한다(§2.3).

## 1. 사용자 결정 (승인 필요)

| ID | 결정 | 추천 | 대안과 차이 |
| --- | --- | --- | --- |
| Q1 | 새 영상을 확인하는 때 | **앱을 열 때 + 직접 새로고침** | 원안(서버가 하루 1~2회): 앱을 안 여는 사용자에게도 할당량을 쓰고, 방금 저장한 곡이 최대 12시간 뒤에 보인다 |
| Q2 | API 계약 추가 | `POST /songs/import-playlist`에 `keepLinked`, `/songs/playlist-links` 경로 3개, 표 2개(V26) | 추가만 있다. 기존 요청·응답 필드는 그대로다 |
| Q3 | 자동 연동으로 공개 중인 분류 | **연결을 막고, 나중에 공개하면 가져오기를 멈춘다** | 동의를 받고 자동 게시(원안): 유튜브 저장 한 번이 공개 게시가 된다. 되돌리기 전에 남이 볼 수 있다 |
| Q4 | 연결 수 | 모든 티어 **10개** | 티어별 차등: 곡 수 한도(100/1000/2000)가 이미 있어 이중 제한이 된다 |
| Q5 | 유튜브에서 뺀 곡 | **앱 곡·연습 기록 유지** | 같이 삭제: 연습 기록·녹음까지 사라진다 |

## 2. 원안 판정

### 2.1 원안을 깨뜨린 사실

| # | 원안의 전제 | 확인한 사실 | 영향 |
| --- | --- | --- | --- |
| R1 | 크롬 확장은 신규 개발(YT-3) | `extension/`에 로그인·곡 추가·연습 패널·저장이 있다(EX-1~EX-4, `완료/진행_크롬확장.md`). 남은 것은 스토어 등록과 메뉴 개선(`계획/상용_서비스_계획.md:110`) | 개발 항목에서 뺀다 |
| R2 | 여러 URL 일괄 등록은 신규(YT-2) | `POST /songs/batch`(`SongService.kt:616`)와 `SmartPasteModal.tsx`가 있다(한 번에 50개) | 뺀다 |
| R3 | "저장 버튼 하나로 등록" | 비공개 목록은 API 키로 읽을 수 없고, "나중에 볼 동영상"은 API가 **빈 목록**을 준다(공식 문서 + 실측). 사용자가 일부 공개 또는 공개 재생목록을 따로 골라 저장해야 한다 | 연결 화면에서 이 조건을 먼저 알린다 |
| R4 | 공유 노출은 동기화 때 막으면 된다 | 곡 수정·삭제도 자동 연동 공개본 **전부**를 다시 맞춘다(`SongService.kt` `update`·`delete` → `SharedFolderSync.resyncCategories(…, null)`). 동기화에서 재동기화 호출만 빼면 다음 곡 수정 때 공개된다 | 공개 분류에는 곡을 **넣지 않아야** 한다(Q3) |
| R5 | 가져오기 이력과 제외 의사를 따로 관리 | 처리한 영상 기록 하나면 삭제한 곡의 부활, 분류를 옮긴 곡의 복귀, 한도 초과분 재시도가 함께 풀린다 | §3.2 |
| R6 | 제목은 이미 정리 가능 | 제목은 고칠 수 있지만 **아티스트는 수정 API가 없다**(`UpdateSongInput`, `SongService.kt:138`). 채널명이 아티스트로 들어가고 "아티스트별 폴더"도 채널 기준이 된다 | `YT-3` |
| R7 | 30일 갱신은 일부 구현 | 갱신 대상은 `video_titles`뿐이다(`VerifiedChannelService.kt:212`). `songs.title`·`songs.artist`에 복사한 유튜브 값은 갱신되지 않는다. 동기화와 무관한 **현재의 공백**이다 | `YT-3` |
| R8 | 500개 상한만 문제 | Pro 한도는 1000곡, Pro+는 2000곡인데(`TierService.kt`) 수동 가져오기도 500개에서 멈추고, 못 읽은 곡을 "한도로 건너뜀"이라고 알린다(`PlaylistImportService.kt:143`) | `YT-1`에서 고친다 |

### 2.2 항목별 판정

| 원안 항목 | 판정 | 이유 · 대신 할 것 |
| --- | --- | --- |
| 재생목록 자동 동기화 | **수정 채택** `YT-1`·`YT-2` | §3 방식으로 |
| 서버 정기 조회 | 대체 | 앱을 열 때 확인. 28일 넘게 안 연 연결만 정기 작업이 갱신(`YT-3`) |
| 연결 관리 화면 | 축소 | 별도 화면 없이 분류의 `⋯` 메뉴와 상태 한 줄 |
| 모바일 공유 메뉴 | 기존 계획 `M3-2` | 명세 초안 `MS-1`이 있다. 순서를 앞당길지만 정하면 된다 |
| 크롬 확장 | 이미 있음 | 남은 일은 스토어 등록(사람) |
| 복수 URL 붙여넣기 | 이미 있음 | — |
| 유튜브 검색 바로가기 | 채택(작게) `YT-2` | 검색 주소를 새 탭으로 연다. 자리는 시안에서 정한다 |
| 곡명·아티스트·채널 분리 | 채택 `YT-3` | 아티스트 수정, 채널명을 아티스트로 넣지 않기 |
| 표 형태 일괄 편집 | 보류 | 제목 일괄 정리가 있다. 아티스트 수정이 생긴 뒤 부족하면 다시 본다 |
| 정렬 확장·연습 상황 분류 | 채택(작게) `YT-4` | `SongDto`의 `lastDate`·`totalSeconds`로 서버 변경 없이 된다: 최근 연습순, 오래 안 한 순, 아직 안 한 곡. 분류별 정렬 기억 포함 |
| 난이도순·무작위·유튜브 순서 | 보류 | 난이도 데이터가 없다. 나머지는 요구가 확인되면 |
| 같은 곡의 여러 영상 묶기 | 보류 | 세션·녹음·악보·프리셋이 모두 `songs.id`에 붙어 있다. 곡과 영상을 나누면 전면 이전이다. 아티스트 정리 뒤 화면 묶음부터 검토 |
| 구글 계정 연결·비공개 목록 | 보류 | 만들 수 있다. 토큰 보관·철회 삭제(7일)·OAuth 검증 부담이 크다. 일부 공개 전환을 못 하겠다는 사용자가 확인되면 연다 |
| 앱 안 유튜브 검색 | 보류 | 기본 할당량이 **서비스 전체 하루 100회**다. 바로가기로 대신한다 |
| 운영자 연습 컬렉션 | 이미 있음(일부) | 큐레이션 폴더와 곡별 운영자 설명이 있다. 난이도·튜닝 칸은 필요할 때 |
| MusicBrainz 후보 | 보류 | 약관·호출 한도 미확인. 아티스트 수정이 먼저다 |
| 로컬 LLM 정리·추천 | 보류 | 운영 서버(Cloud Run)에 모델 실행 환경이 없다. 원안의 예시는 규칙과 사용자 확인으로 먼저 푼다 |

### 2.3 폐기 — 어떤 방식으로도 안 됨

| 항목 | 막는 것 |
| --- | --- |
| "나중에 볼 동영상"·시청 기록 가져오기(원안 §3-1 예시 화면) | API가 빈 목록을 준다. OAuth로도 같다. 화면 긁기는 금지(정책 III.E.6) |
| 재생목록 변경 실시간 알림 | 유튜브 푸시는 채널 업로드와 영상 제목·설명 변경만 알린다 |
| 검색 결과를 쌓아 자체 검색 DB 만들기 | 비인증 데이터 보관은 30일까지이고, API 데이터로 파생 데이터를 만들 수 없다(III.E.4) |
| API로 받은 제목·설명을 LLM으로 분석해 음악 DB 만들기 | 위와 같다. 로컬 모델이어도 같다 |
| 검색 결과 제목을 자체 제목으로 바꿔 보여주기 | 검색 결과의 글·그림 변경 금지(III.C.5) |
| 영상·음원을 내려받아 분석 | 정책 위반(다운로드·음원 분리 금지) |

정책 해석은 개발 판단이며 법률 자문이 아니다. 사용자가 **직접** 고친 개인 제목은 폐기 대상이 아니다.

## 3. 동기화 설계

### 3.1 대안 비교

| 기준 | 원안: 정기 조회 + 라이브러리 비교 | 추가 시각 기준(커서) | **채택: 앱을 열 때 확인 + 처리한 영상 기록** |
| --- | --- | --- | --- |
| 삭제한 곡의 부활 | 제외 목록이 따로 필요 | 막음 | 막음 |
| 분류를 옮긴 곡 | 원래 분류로 되돌아감 | 막음 | 막음 |
| 예약 공개 영상 | 잡음 | **놓침**(아래 실측) | 잡음 |
| 한도 초과분 | 별도 대기 처리 | 순서가 꼬임 | 기록하지 않으면 자동 재시도 |
| 저장 뒤 보이기까지 | 최대 12시간 | — | 앱을 열면, 최소 간격 10분 |
| 안 쓰는 사용자의 비용 | 계속 든다 | — | 28일에 한 번 |
| 저장 데이터 | 이력 + 제외 | 시각 하나 | 연결당 영상 ID 최대 2000개 |

**실측(2026-12-25, 공개 재생목록 `PLFCrVXrNh7iJIFzjSqrNUqkf2Oc6Z8CRL`, 88개):**
- 82개가 영상 공개 **전에** 재생목록에 들어갔다(공개까지 중앙값 92시간). 추가 시각만 보면 이런 영상을 영영 놓친다.
- 목록 순서는 추가 시각의 오름차순도 내림차순도 아니다. 첫 페이지만 읽고 멈출 수 없다.
- `playlists.list` 한 번에 여러 ID를 물을 수 있고, 없는 ID는 응답에서 빠진다.

### 3.2 처리한 영상 기록

`playlist_link_items`에 행이 있으면 "이 연결은 이 영상을 이미 처리했다"는 뜻이다. 있는 영상은 다시 건드리지 않는다.

| 상황 | 기록 | 결과 |
| --- | --- | --- |
| 새 영상, 곡 칸 있음 | 추가 | 곡 등록 + 분류에 넣기 |
| 새 영상, 이미 내 곡 | 추가 | 분류에만 넣기(처음 한 번) |
| 새 영상, 곡 칸 없음 | **안 함** | `pendingCount`에 센다. 칸이 생기면 다음 확인 때 등록 |
| 비공개·삭제·공개 전 | **안 함** | 공개되면 새 영상으로 처리 |
| 앱에서 곡 삭제·분류 이동 | 그대로 | 다시 넣지 않음 |
| 유튜브에서 뺌 | 28일 뒤 삭제 | 앱 곡은 유지. 28일 지나 다시 담으면 새 영상으로 처리 |

28일 유예를 두는 이유: 응답이 일부 빠졌을 때 기록이 지워져 삭제한 곡이 되살아나는 것을 막는다.

### 3.3 할당량

확인 1회 = 1 unit(연결 수와 무관). 전체 조회 = 50개당 1 unit. 기본 하루 10,000 units를 다른 유튜브 기능과 나눠 쓴다.

가정: 한 사람이 100개짜리 목록 1개를 연결, 하루 4번 확인, 전체 조회 2번(변경 1 + 하루 한 번) → 4 + 2×2 = **8 units**. 약 1,250명/일에서 기본 할당량이 찬다. 연결 3개면 4 + 3×2×2 = 16 units, 약 625명/일이다. 이 규모에 가까워지면 할당량 증설을 신청한다. 확인 간격은 상수로 두어 늘릴 수 있게 한다.

## 4. Step

| Step | 담당 | 내용 | 완료 기준 |
| --- | --- | --- | --- |
| **YT-1** | 시니어 구현 → 주니어 4단계 | 서버: V26, 연결·확인 API, 가져오기 상한 수정 (§5) | T1~T16 통과 |
| **YT-2** | 시니어(기존 모달·플레이어 목록 공유) | 화면: 가져오기 모달의 연결 선택, 분류 상태·메뉴, 열 때 확인, 검색 바로가기 (§6) | 시안 확정 → layout·E2E·로컬 확인 |
| **YT-3** | 시니어 | 아티스트 수정, 유튜브 값/사용자 값 구분과 30일 갱신, 28일 넘은 연결 갱신 (§7) | 별도 명세 |
| **YT-4** | 주니어 가능 | 정렬·연습 상황 필터, 분류별 정렬 기억 | 별도 명세 |

**`YT-3`의 28일 갱신은 `YT-1` 운영 배포 뒤 28일 안에 배포해야 한다.** 늦으면 안 쓰는 연결의 영상 ID가 갱신 없이 30일을 넘긴다.

선행: 활성 작업 `DP-1b` 머지. `YT-2`는 `PracticePage.tsx`를 바꾸므로 같은 파일을 만지는 작업과 겹치지 않게 한다.

## 5. YT-1 구현 명세 (서버)

### 5.1 파일

| 파일 | 구분 | 할 일 |
| --- | --- | --- |
| `src/main/resources/db/migration/V26__playlist_links.sql` | 신규 | §5.2 |
| `src/main/kotlin/ulevelp/db/Tables.kt` | 수정 | 표 2개, `ALL_TABLES`에 추가 |
| `src/main/kotlin/ulevelp/service/YoutubePlaylistClient.kt` | 수정 | `probe` 추가 |
| `src/main/kotlin/ulevelp/service/PlaylistImportService.kt` | 수정 | 상한 2000, `keepLinked` |
| `src/main/kotlin/ulevelp/service/PlaylistLinkService.kt` | 신규 | 목록·확인·해제 |
| `src/main/kotlin/ulevelp/routes/SongRoutes.kt` | 수정 | §5.4 |
| `src/main/kotlin/ulevelp/Main.kt` | 수정 | 서비스 연결 |
| 테스트: `song/PlaylistLinkApiTest.kt`(신규), `song/YoutubeDataPlaylistClientTest.kt`, `song/PlaylistImportApiTest.kt`, `support/ApiTestSupport.kt` | 신규·수정 | §5.6 |

### 5.2 스키마

```sql
CREATE TABLE playlist_links (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  playlist_id     TEXT NOT NULL CHECK (playlist_id ~ '^[A-Za-z0-9_-]{2,64}$'),
  category_id     UUID NOT NULL,
  status          TEXT NOT NULL DEFAULT 'ok'
                    CHECK (status IN ('ok', 'limit', 'shared', 'not_found', 'too_large', 'error')),
  pending_count   INTEGER NOT NULL DEFAULT 0 CHECK (pending_count >= 0),
  last_item_count INTEGER,          -- 마지막 전체 조회 직전 확인한 항목 수
  last_probed_at  TIMESTAMPTZ,      -- 확인을 잡은 시각 = 작업 표식
  last_walked_at  TIMESTAMPTZ,      -- 전체 조회를 반영한 시각
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, playlist_id),
  FOREIGN KEY (user_id, category_id) REFERENCES categories (user_id, id) ON DELETE CASCADE
);
CREATE INDEX playlist_links_category_idx ON playlist_links (category_id);
CREATE INDEX playlist_links_walked_idx ON playlist_links (last_walked_at);

CREATE TABLE playlist_link_items (
  link_id      UUID NOT NULL REFERENCES playlist_links(id) ON DELETE CASCADE,
  video_id     TEXT NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (link_id, video_id)
);
```

- `updated_at` 트리거, 두 표의 RLS 켜기, `PUBLIC`·`anon`·`authenticated` 권한 회수는 `V24__scores.sql` 끝부분과 같은 방식으로 쓴다(V21의 일괄 처리는 새 표에 적용되지 않는다).
- 재생목록 **제목은 저장하지 않는다.** 화면은 사용자가 정한 분류 이름을 쓴다(30일 갱신 대상을 늘리지 않는다).
- 분류를 지우면 연결도 지워지고 곡은 남는다.

### 5.3 처리 순서

상수: `PROBE_INTERVAL` 10분, `FORCE_INTERVAL` 30초, `WALK_INTERVAL` 24시간, `SEEN_GRACE` 28일, `MAX_LINKS` 10, `MAX_ITEMS` 2000, `SYNC_TIMEOUT` 25초.

```kotlin
interface PlaylistClient {
    suspend fun fetch(playlistId: String, maxItems: Int): YoutubePlaylist
    /** playlists.list 1회(최대 50개). 응답에 없는 ID = 없음·비공개 */
    suspend fun probe(playlistIds: List<String>): Map<String, Int>
}
```

**확인 `sync(userId, linkId?, force)`**

1. 트랜잭션 A: 대상 연결 중 `last_probed_at`이 없거나 간격(`force`면 30초, 아니면 10분)이 지난 것만 `UPDATE … SET last_probed_at = now`로 잡는다. 잡은 시각을 `claim`으로 든다. 잡은 것이 없으면 유튜브를 부르지 않고 현재 상태로 답한다.
2. 트랜잭션 밖: `probe` 1회. 응답에 없으면 `not_found`, 2000개를 넘으면 `too_large`.
3. 전체 조회 대상: `force` / 항목 수가 `last_item_count`와 다름 / 24시간 지남 / `status`가 `ok`가 아님 중 하나.
4. 트랜잭션 밖: 대상마다 `fetch(playlistId, 2000)`. 한 연결의 실패는 그 연결만 `error`로 두고 나머지를 계속한다. `CancellationException`은 다시 던진다.
5. 연결마다 트랜잭션 B:
   1. `tierContext(userId, lock = true)`로 프로필을 잠근다(공유 켜기 `CommunityService.share`도 같은 잠금을 쓴다).
   2. 연결 행을 `FOR UPDATE`로 다시 읽는다. 없거나 `last_probed_at != claim`이면 결과를 버린다(해제됐거나 더 새 확인이 있다).
   3. 분류가 `is_public AND auto_sync`인 공개본의 원본이면 `status='shared'`만 쓰고 끝낸다. 곡도 기록도 쓰지 않는다.
   4. 응답에 있는 영상의 `last_seen_at`을 갱신한다. `last_seen_at < now - 28일`인 행은 지운다.
   5. 볼 수 있고 기록에 없는 영상을 목록 순서대로 §3.2 표에 따라 처리한다.
   6. `last_walked_at`, `last_item_count`, `pending_count`, `status`(`pending_count > 0`이면 `limit`, 아니면 `ok`)를 쓴다.
6. 전체가 25초를 넘으면 남은 연결은 `error`로 두고 응답한다.

**가져오기 + 연결 `import(…, keepLinked)`** — 기존 트랜잭션 안에서 곡 등록과 함께 처리한다.
- 분류가 자동 연동 공개 중이면 409, 항목이 2000개를 넘으면 400, 연결이 10개면 403. 모두 아무것도 등록하지 않는다.
- 연결을 만들고 `imported`·`alreadyInLibrary`로 센 영상만 기록한다. 한도로 건너뛴 영상은 기록하지 않는다.
- 같은 재생목록이 이미 연결돼 있으면 새로 만들지 않고 분류를 바꾼다(연결 수에 세지 않는다).
- 곡 삽입·분류 연결·노션 대기열·`video_titles` 저장은 기존 `import`의 코드를 함수로 빼서 확인과 **같이** 쓴다.

**상한 수정(R8):** `MAX_FETCH_ITEMS` 500 → 2000. 2000개 초과분을 `skippedLimit`에 더하는 동작은 그대로 둔다.

### 5.4 API

모두 로그인 필요, `Cache-Control: no-store`.

| 경로 | 입력 | 응답 |
| --- | --- | --- |
| `POST /api/v1/songs/import-playlist` | 기존 + `keepLinked?: boolean`(기본 `false`) | 200 기존 필드 + `link: PlaylistLinkDto \| null` |
| `GET /api/v1/songs/playlist-links` | — | 200 `{ links: PlaylistLinkDto[] }` |
| `POST /api/v1/songs/playlist-links/sync` | `{ linkId?: uuid, force?: boolean }` | 200 `{ imported: number, links: PlaylistLinkDto[] }` |
| `DELETE /api/v1/songs/playlist-links/{linkId}` | — | 204. 곡·분류는 그대로 |

`PlaylistLinkDto` = `{ id, playlistId, categoryId, status, pendingCount, lastCheckedAt: string | null }` (`lastCheckedAt` = `last_walked_at`).

| 조건 | 응답 |
| --- | --- |
| 남의·없는 `linkId` | 404 `NOT_FOUND` |
| 자동 연동 공개 중인 분류에 연결 | 409 `CATEGORY_AUTO_SHARED` |
| 연결 11개째 | 403 `PLAYLIST_LINK_LIMIT_EXCEEDED` |
| 2000개 초과 재생목록 연결 | 400 `PLAYLIST_TOO_LARGE` |
| 확인 중 유튜브 오류 | 200. 해당 연결의 `status`로 알린다 |
| API 키 없음 | 503 `YOUTUBE_UNAVAILABLE` |

### 5.5 하지 말 것

- 이미 기록된 영상의 분류를 다시 연결하지 않는다.
- 확인 결과로 곡을 지우거나 제목·구간·메모를 바꾸지 않는다.
- 유튜브 호출을 트랜잭션 안에서 하지 않는다.
- 항목 수가 같다고 하루 한 번의 전체 조회를 생략하지 않는다(삭제와 추가가 같이 일어나면 수가 같다).

### 5.6 테스트

| ID | 확인 | 잡는 버그 |
| --- | --- | --- |
| T1 | `keepLinked` 가져오기 → 연결 1개, 다음 확인 `imported 0` | 중복 등록 |
| T2 | 새 영상 추가 후 확인 → 1곡 등록, 연결된 분류에 있음 | 기본 동작 |
| T3 | 곡 삭제 후 `force` 확인 → 되살아나지 않음 | 부활 |
| T4 | 곡을 다른 분류로 옮긴 뒤 `force` 확인 → 원래 분류로 안 돌아감 | 분류 복귀 |
| T5 | 한도에서 확인 → `limit`·`pendingCount`, 칸을 비우면 등록 | 대기분 유실 |
| T6 | 볼 수 없던 영상이 공개로 바뀜 → 등록 | 예약 공개 누락 |
| T7 | 응답에서 영상이 한 번 빠졌다 돌아옴 + 그 곡은 앱에서 삭제됨 → 부활 안 함 | 일시 누락 |
| T8 | 공개 자동 연동을 켠 뒤 확인 → `shared`, 곡·공개본 변화 없음. 이어서 다른 곡을 수정해도 공개본에 새 영상 없음 | 공개 노출(R4) |
| T9 | 자동 연동 공개 분류에 `keepLinked` → 409, 곡 0개 | 연결 시점 노출 |
| T10 | 10분 안 두 번째 확인 → `probe` 0회. 동시 요청 2개 → `probe` 1회 | 할당량 낭비 |
| T11 | 전체 조회 중 연결 해제 → 곡 등록 안 됨 | 늦은 응답 |
| T12 | 항목 수가 같고 24시간 안 → `fetch` 0회, 24시간 뒤 → 1회 | 과다·과소 조회 |
| T13 | 연결 2개 중 하나 502 → 하나는 등록, 하나는 `error` | 실패 전파 |
| T14 | 남의 `linkId` 확인·해제 404, 오류 표 전부 | 소유권 |
| T15 | 1200개 재생목록 + Pro → 1000곡 등록, 200 건너뜀 | R8 |
| T16 | `probe`: 여러 ID 한 번 호출, 없는 ID 제외, 오류 변환 | 클라이언트 |

실행: `./gradlew test --tests "ulevelp.song.Playlist*" --tests "ulevelp.song.YoutubeDataPlaylistClientTest"` 후 `./gradlew test --tests "ulevelp.community.*"`.

## 6. YT-2 경계 (화면)

구현 전에 HTML 시안과 `화면계약`을 먼저 확정한다. 시안이 지킬 것만 적는다.

- **연결:** 기존 `PlaylistImportModal`에 `앞으로 추가되는 영상도 자동으로 가져오기` 하나를 더한다. 새 모달을 만들지 않는다.
- **안내:** 비공개 재생목록이면 `PLAYLIST_NOT_FOUND`가 온다. 유튜브에서 "일부 공개"로 바꾸는 방법을 알리고, 일부 공개는 **링크를 아는 사람이 볼 수 있다**는 점도 적는다. "나중에 볼 동영상"은 안 된다고 적는다.
- **확인:** 플레이어 곡 목록을 처음 읽은 뒤 한 번 `sync`를 부른다. 목록 표시를 막지 않는다. `imported > 0`이면 목록을 조용히 다시 읽고 `재생목록에서 N곡을 가져왔어요`로 알린다. 계정이 바뀐 뒤 온 응답은 버린다.
- **관리:** 연결된 분류의 `⋯`에 `지금 확인`·`유튜브에서 열기`·`연결 해제`. 상태가 `ok`가 아닐 때만 분류 머리에 이유 한 줄을 보인다.
- **공유:** 연결된 분류에서 자동 연동 공개를 켜면 자동 가져오기가 멈춘다고 켜기 전에 알린다.

## 7. YT-3 경계 (유튜브 값과 사용자 값)

- `PATCH /songs/{songId}`에 `artist`를 더한다.
- 새로 가져온 곡은 채널명을 아티스트로 넣지 않는다. 채널명은 출처로 따로 보인다. 기존 곡의 채널명 처리, 노션 동기화·내보내기 영향은 이 Step 명세에서 정한다.
- 곡마다 제목이 유튜브 값인지 사용자가 고친 값인지 구분하고, 유튜브 값만 30일 안에 갱신한다.
- 기존 `video-titles-refresh` 정기 작업에서 28일 지난 연결을 하루 상한을 두고 같은 확인 함수로 갱신한다. 새 스케줄러를 만들지 않는다.

## 8. 확인하지 못한 것

- 재생목록 변경이 `itemCount`에 반영되기까지의 지연. 늦으면 직접 새로고침이나 24시간 전체 조회로 잡힌다. `YT-1` 착수 때 실제 계정으로 확인한다.
- 유튜브 저장 창에서 재생목록을 고르는 실제 누름 수와 새 재생목록의 기본 공개 범위(앱·웹).
- 운영 프로젝트에 실제로 적용된 할당량(Google Cloud Console).
- `videos.list`가 아닌 oEmbed로 받은 제목에도 30일 규칙이 적용되는지.
