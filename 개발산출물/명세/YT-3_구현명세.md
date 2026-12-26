# YT-3 구현 명세 — 유튜브 값·사용자 값 구분과 만료 처리

> 2026-12-26 / Mac / Claude 시니어(명세만). 기준 `main` = `f2df67b7`(PR #186 머지), 브랜치 `step/YT-3`.
> **2026-12-26 사용자 D1~D9 추천안 전부 승인.** 이번 구현은 YT-3a만 진행한다.
> 상위 문서: [YT 구현명세](YT_구현명세.md) §2.1(R6·R7)·§3·§4·§7·§8. 이 문서가 그 §7을 구체화하며, 다르게 정한 곳은 §1 D3에 적었다.
> 화면: [시안](YT-3_시안.html) · [화면계약](화면계약_곡정보_연결만료.md)(추천안 확정).

## 0. 결론

- 최소 step 3개로 나눈다. **기한이 걸린 연결 만료(YT-3a)를 먼저 따로 배포한다.** 값 구분은 기한과 무관하고 바꾸는 파일이 많아, 묶으면 기한을 위협한다.
- 유튜브 값의 기준은 이미 있는 `video_titles` 하나다. `songs.title`은 그 사본이라는 표시(`title_source`)를 달아 갱신 때 함께 고친다. `songs.artist`에는 사용자가 정한 값만 남긴다.
- 출처를 모르는 기존 제목은 **사용자 값으로 보고 지키는 쪽**을 택한다. 대신 이름이 바뀐 유튜브 제목 일부가 사용자 값으로 남을 수 있다.

## 1. 사용자 승인 결정 (D1~D9 모두 추천 열 채택)

| ID | 결정 | 추천 | 대안과 차이 |
| --- | --- | --- | --- |
| D1 | 나누는 방법과 순서 | **3a 연결 만료 → 3b 값 구분(서버) → 3c 화면**, 각각 PR | 한 번에: PR은 하나지만 값 구분이 늦어지면 만료 처리도 기한을 넘긴다 |
| D2 | 만료된 연결 | **기록은 지우고 "끊겼어요" 안내와 `다시 연결`을 남긴다** | 조용히 삭제(§7 원문): 표에 열이 하나 덜 들지만, 자동 가져오기가 멈춘 것을 사용자가 모른다 |
| D3 | 만료 규칙 보정 | **지우는 기준 29일 → 28일**, 연결마다 읽기 시도 시각 `last_refresh_at` 추가 | 29일 유지: 정기 작업이 하루만 빠져도 30일을 넘긴다(§3.4) |
| D4 | 기존 곡 제목의 출처 | **유튜브 제목과 같으면 유튜브 값, 다르면 사용자 값** | 전부 유튜브 값으로 보기: 사용자가 고친 제목을 덮어써 되돌릴 수 없다 |
| D5 | 아티스트 칸의 채널명 | **비우고 `채널 · 이름`으로 따로 표시.** "아티스트별" 보기에서 아티스트가 없는 곡은 채널로 묶는다 | 비우고 전부 "아티스트 미지정"으로: 단순하지만 지금 쓰는 묶음이 사라진다 |
| D6 | 비공개·삭제된 영상의 유튜브 제목 | **`(비공개 또는 삭제된 영상)`으로 바꾼다.** 사용자가 고친 제목·메모·기록은 그대로 | 마지막 제목 유지: 알아보기 쉽지만 갱신할 수 없는 값을 30일 넘게 보관하게 된다 |
| D7 | 아티스트를 고치는 자리 | **A: `곡 수정` 창 + PLAYER 제목 아래 줄**(제목과 같은 방식, `⋯`에 `아티스트 수정`) | B: `곡 수정` 창만. 요소가 덜 늘지만 연습 중에 고치려면 목록 → EDIT → 곡 → 입력으로 돌아간다 |
| D8 | DB·API 계약 | **§3.2·§3.6·§4.2·§4.5대로.** V29·V30, 필드는 추가만. `POST /songs`의 `artist`는 받되 저장하지 않는다 | 거부(400): 설치된 앱이 계속 보내므로 곡 추가가 깨진다 |
| D9 | 기한을 못 지킬 때 | **§5 절차.** 배포 후 18일째 판단, 21일째까지 연결 기능을 끄고 기록 삭제 | — (상위 명세 §4에서 정한 방침의 실행 절차) |

## 2. 확인한 사실

### 2.1 공식 문서 (2026-12-26 원문 확인)

[YouTube 개발자 정책](https://developers.google.com/youtube/terms/developer-policies) III.E.4, 페이지 표기 최종 수정 2026-11-06. 해석은 개발 판단이며 법률 자문이 아니다.

| 원문 요지 | 설계에 준 영향 |
| --- | --- |
| 비인증 데이터(API 키로 읽은 것)는 필요한 만큼만, **30일을 넘지 않게** 보관한다. 30일 뒤에는 **삭제하거나 갱신**한다 | §3·§4 전체 |
| 비인증으로 받은 통계는 30일을 넘겨 보관할 수 없다. 통계의 예로 **재생목록의 영상 수**를 든다 | `playlist_links.last_item_count`도 대상이다. 다시 읽을 때 같이 갱신하고 만료 때 0으로 지운다 |
| 저장한 값은 현재 값과 맞도록 합리적으로 노력하고, 화면에는 가장 최신 값을 보인다 | 제목이 바뀌면 곡 사본도 같이 고친다 |
| 유튜브 값이 아닌 정보를 나란히 보일 때는 유튜브에서 온 것이 아님을 분명히 한다 | 채널명에 `채널` 표시를 붙여 사용자 아티스트와 구분 |

[videos.list](https://developers.google.com/youtube/v3/docs/videos/list)는 ID 50개씩 묶어 읽는다. [Cloud Scheduler](https://cloud.google.com/scheduler/docs/reference/rest/v1/projects.locations.jobs) HTTP 작업의 응답 제한은 **기본 3분**이다. `ulevelp-video-titles-refresh`는 이 값을 지정하지 않고 만들었으므로(`결과/W4-1_운영배포.md` §2) 3분으로 보고 설계한다. Cloud Run 요청 제한은 300초다(`scripts/deploy-cloudrun.sh:118`).

### 2.2 코드 (`f2df67b7`)

경로는 `src/main/kotlin/ulevelp/` 기준이다.

| # | 사실 | 근거 |
| --- | --- | --- |
| P1 | 마지막 마이그레이션은 V28. **다음 번호는 V29** | `src/main/resources/db/migration/` |
| P2 | 갱신 작업은 `checked_at`이 28일 지난 `video_titles` 500개까지. `songs`는 건드리지 않는다 | `service/VerifiedChannelService.kt:212` |
| P3 | 곡을 만드는 8곳 중 6곳이 유튜브 제목과 채널명을 `songs`에 복사한다: `create`·`migrateLocal`·`batchCreate`, 재생목록, 폴더 담기, 곡 담기. 나머지 2종(CSV·기존 외부 동기화)은 바깥에서 온 값이다 | `service/SongService.kt:407,569,691`, `PlaylistImportService.kt:200`, `CommunityService.kt:996,1038`, `ExportImportService.kt:853` |
| P4 | `create`·`migrateLocal`은 `video_titles`에 행을 남기지 않는다. 그래서 갱신 대상에도 들지 않는다 | `SongService.kt:375–427,530–600` |
| P5 | 웹은 곡을 만들 때 플레이어가 준 제목·채널명을 `title`·`artist`로 보낸다. 사용자가 입력한 값이 아니다. 확장은 보내지 않는다 | `frontend/src/pages/PracticePage.tsx:569–574`, `extension/background.js:187–193` |
| P6 | 아티스트 수정 경로가 없다. `PATCH`는 `status`·`memo`·`title`·`categoryIds`만 받는다 | `routes/SongRoutes.kt` `patch("/{songId}")`, `SongService.kt` `UpdateSongInput` |
| P7 | 공개 폴더의 제목·아티스트는 `video_titles`에서 온다. 사용자가 고친 값은 공개되지 않는다 | `CommunityService.kt` `publicFolderItems` |
| P8 | `misses`·`last_seen_at`은 있지만 `misses`를 올리거나 기록을 지우는 코드는 없다 | `service/PlaylistLinkService.kt` |
| P9 | 지금 화면은 모르는 연결 상태가 오면 글자 `undefined`를 보인다. 그래서 상태 값을 새로 늘리지 않는다 | `usePlaylistLinks.tsx` `reasonKeys`, `lib/i18n.mts:82` |
| P10 | main CI가 성공하면 **자동으로 운영에 배포된다** | `.github/workflows/deploy-cloudrun.yml` |

## 3. YT-3a — 연결 만료 처리

### 3.1 파일

| 파일 | 할 일 |
| --- | --- |
| `db/migration/V29__playlist_link_expiry.sql` (신규) | §3.2 |
| `db/Tables.kt` | 열 2개 |
| `service/PlaylistLinkService.kt` | `refreshExpiring`, 만료 연결 제외, DTO `expired` |
| `routes/NotionSyncRoutes.kt`, `Main.kt` | 기존 `/internal/cron/video-titles-refresh`에 연결 |
| 웹: `lib/apiClient.ts`, `components/practice/usePlaylistLinks.tsx`, `components/community/PlaylistImportModal.tsx`, `pages/PracticePage.tsx`, `lib/i18n/{ko,en,ja}.mts` | 만료 안내와 `다시 연결`(화면계약 §4.1) |
| 시험: `song/PlaylistLinkApiTest.kt`, `community/CommunityRevivalApiTest.kt`, `db/DatabaseMigrationAndIntegrityTest.kt`, `practicesettings/InstrumentPracticeSettingsTest.kt`, `layout/playlist-links.spec.js` | §3.7. 마이그레이션 수를 고정한 단언은 V29만큼 늘린다 |

### 3.2 스키마

```sql
ALTER TABLE playlist_links
  ADD COLUMN last_refresh_at TIMESTAMPTZ,  -- 만료 작업이 다시 읽기를 시도한 시각(성공·실패 모두)
  ADD COLUMN expired_at      TIMESTAMPTZ;  -- NULL이 아니면 만료: 기록 없음, 확인하지 않음
```

기존 `status` 값과 CHECK는 그대로 둔다. 새 표가 없으므로 RLS·권한 작업도 없다.

### 3.3 다시 읽기

상수: `REFRESH_AFTER` 21일, `EXPIRE_AFTER` 28일, `MIN_MISSES` 3, `REFRESH_LIMIT` 100개, `REFRESH_GAP` 20시간, `LINK_BUDGET` 80초.

1. **고르기.** `expired_at IS NULL`이고, `last_walked_at` 또는 기록의 `last_seen_at`이 21일 지난 연결. `last_refresh_at`이 20시간 안이면 뺀다. 순서는 `last_refresh_at`(NULL 먼저) → 가장 오래된 시각 → `id`, 100개까지. 계속 실패하는 연결이 앞자리를 독차지하지 못한다.
2. **잡기.** 연결을 처리하기 직전에 `last_refresh_at=now`를 1번 조건과 함께 `UPDATE`한다. 0행이면 건너뛴다. 정기 작업이 겹치거나 하루 두 번 불려도 `misses`가 두 번 오르지 않는다.
3. **읽기(트랜잭션 밖).** `probe`를 50개씩 부르고, 응답에 있으며 2000개 이하인 것만 `fetchItems`. `complete=false`·오류·시간 초과는 실패다. 실패하면 2번 외에 아무것도 바꾸지 않는다. 한 연결의 실패로 나머지를 멈추지 않되, `CancellationException`은 다시 던진다. 각 연결은 80초 중 남은 시간으로 `withTimeoutOrNull`을 걸고, 다 쓰면 새 연결을 시작하지 않는다.
4. **반영(연결마다 트랜잭션).** 연결을 `FOR UPDATE`로 다시 읽어 없거나 만료됐으면 버린다.
   - 응답에 있는 영상(볼 수 없는 영상 포함, 확인 요청과 같은 기준): `last_seen_at=now`, `misses=0`.
   - 응답에 없고 `last_seen_at`이 **읽기 시작 시각보다 이른** 영상: `misses+1`. 읽는 동안 앱의 확인 요청이 본 영상은 세지 않는다.
   - 연결: `last_walked_at=now`, `last_item_count`=이번 `probe` 값, **`needs_walk=true`**. 이 표시가 없으면 다음에 앱을 열 때 24시간 안에 읽은 것으로 보고 새 영상을 건너뛴다.
   - `status`·`pending_count`·`claim_id`는 바꾸지 않고 곡도 넣지 않는다. `shared` 연결도 똑같이 처리한다.

### 3.4 지우기

읽기의 성공·시간 초과·API 키 유무와 무관하게 **항상** 실행한다. 유튜브를 부르지 않는다. 연결을 `FOR UPDATE`로 잡고 조건을 다시 본다.

| 조건 | 처리 |
| --- | --- |
| `last_walked_at`이 28일 지남, 또는 28일 지난 기록 중 `misses < 3`인 것이 있음 | **만료:** 기록 전부 삭제, `expired_at=now`, `last_item_count=0`, `pending_count=0`, `needs_walk=false`, `last_probed_at=NULL`, `claim_id=NULL` |
| 그 밖에 28일 지난 기록(`misses ≥ 3`) | 그 기록만 삭제 |

- `claim_id`를 비우므로 진행 중이던 확인 요청의 늦은 결과는 버려진다. 곡·분류·연습 기록은 그대로다.
- **28일인 이유:** 작업은 하루 한 번이다. 기준이 29일이면 직전 실행에서 28일 23시간이던 기록은 다음 실행에서 거의 30일이 되고, 그 한 번이 빠지면 30일을 넘긴다. 28일이면 한 번 빠져도 넘지 않는다. 다시 읽을 기회는 21~27일째 7번이라 `misses` 3번을 채우기에 충분하다.
- 연속 이틀 넘게 작업이 돌지 않으면 30일을 넘길 수 있다. 자동으로 막지 못하므로 §3.6의 로그로 확인한다.

### 3.5 만료된 연결

- `sync`는 만료된 연결을 잡지 않는다. `linkId`로 지정해도 404가 아니라 현재 목록을 200으로 준다.
- 연결 10개 제한과 중복 검사에서 뺀다. `keepLinked` 가져오기를 하면 같은 재생목록 또는 같은 분류의 만료 행을 **먼저 지우고** 새로 만든다. 가져오기가 실패하면 함께 되돌린다.
- `DELETE`는 지금처럼 204다(안내 지우기).
- 다시 연결하면 수동 가져오기와 같으므로 지웠던 곡도 다시 들어온다(상위 명세 §3.2).

### 3.6 API와 정기 작업

| 대상 | 바뀌는 것 |
| --- | --- |
| `PlaylistLinkDto` | `expired: boolean` 추가. 만료면 `status`는 `not_found`로 준다. 옛 앱은 "목록을 찾지 못했어요"를 보이고 깨지지 않는다(P9) |
| `POST /internal/cron/video-titles-refresh` | 응답에 `links: { due, refreshed, failed, expired, removedItems }` 추가. 기존 필드는 그대로 |

순서는 연결 다시 읽기 → 연결 지우기 → 영상 제목 갱신. 앞 작업의 예외가 뒤 작업을 막지 않는다. 셋 중 하나라도 예외면 모두 끝낸 뒤 500으로 답해 Scheduler에 실패로 남긴다. 결과 수와 상한 때문에 밀린 수를 `INFO`로, 28일을 넘겨 만료시킨 연결이 있으면 `WARN`으로 남긴다. 재생목록 ID·사용자 ID는 로그에 넣지 않는다.

### 3.7 시험

`now`를 옮겨 가며 작업을 하루 한 번씩 부른다. "유지된다"는 시험은 읽기가 실제로 불렸음을 함께 단언한다.

| ID | 확인 | 잡는 버그 |
| --- | --- | --- |
| E1 | 20일째까지 보이다 빠진 영상 → 마지막 관측 28일 뒤 그 기록만 삭제, 연결·곡 유지 | 영구 보관 |
| E2 | 21일째 한 번 빠졌다 돌아옴 → `misses=0`, 기록 유지. 앱에서 지운 곡이 되살아나지 않음 | 일시 누락 |
| E3 | 21~26일째 실패, 27일째 성공했으나 한 영상만 빠짐 → 28일째 연결째 만료 | 부활 |
| E4 | 28일 내내 실패 → 만료, 기록 0개, 곡·분류 유지 | 30일 초과 |
| E5 | `shared`가 40일 이어짐 → 기록 갱신, 곡·공개본 변화 없음, 상태 `shared` 유지 | 공개 노출 |
| E6 | 같은 날 작업 2회, 동시 2회 → `misses`는 1만 오름 | 하루에 3번 채움 |
| E7 | 다시 읽기에 새 영상이 있음 → 곡 0개 추가, 다음 앱 확인에서 등록 | `needs_walk` 누락 |
| E8 | 읽는 동안 앱의 확인 요청이 그 영상을 봄 → `misses` 0 유지 | 경합 |
| E9 | 확인 요청의 전체 조회 중 만료 → 늦은 결과 버림, 곡 0개 | 늦은 응답 |
| E10 | API 키 없음·`probe` 502 → 읽기 실패, 지우기는 실행 | 지우기 누락 |
| E11 | 대상 101개 중 앞 100개가 계속 실패 → 다음 날 101번째가 먼저 | 밀림 |
| E12 | 만료 뒤: `sync` 유튜브 호출 0회, 연결 수 제한에서 제외, 같은 재생목록·같은 분류로 다시 연결 200, 가져오기 실패 시 만료 행 유지 | 다시 연결 막힘 |
| E13 | 연결 작업이 예외 → 제목 갱신은 실행, 응답 500. 취소는 전파 | 실패 전파 |
| E14 | 앱을 매일 여는 사용자의 연결 → 다시 읽기 대상 아님 | 할당량 낭비 |
| E15 | 화면: 만료 안내·`다시 연결`·`안내 지우기`, 새로고침 뒤에도 유지, 계정 전환 뒤 늦은 응답 폐기 | 조용한 중단 |

실행: `./gradlew test --tests 'ulevelp.song.Playlist*' --tests 'ulevelp.community.*' --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest' --tests 'ulevelp.practicesettings.InstrumentPracticeSettingsTest'`, `npm run build`, `npx playwright test layout/playlist-links`.

할당량: 연결 100개를 모두 읽어도 `probe` 2 + 목록당 쪽수(100곡이면 2) ≈ 하루 200 units다. 매일 앱을 여는 사용자의 연결은 대상이 아니다.

## 4. YT-3b — 유튜브 값·사용자 값 (서버)

### 4.1 파일

`db/migration/V30__song_value_source.sql`(신규), `db/Tables.kt`, `service/SongService.kt`, `PlaylistImportService.kt`, `CommunityService.kt`, `ExportImportService.kt`, `VerifiedChannelService.kt`, `routes/SongRoutes.kt`, 기존 외부 동기화의 곡 저장부(§4.4 규칙만 적용), 문서 `docs/03-api-spec.md`·`docs/04-db-design.md`. 시험은 `song/SongApiTest.kt`·`SongBatchApiTest.kt`·`PlaylistImportApiTest.kt`, `community/*`, 내보내기·가져오기 시험, 마이그레이션 시험.

### 4.2 스키마

```sql
ALTER TABLE songs
  ADD COLUMN title_source     TEXT CHECK (title_source IN ('youtube', 'user')), -- NULL = 아직 모름
  ADD COLUMN artist_confirmed BOOLEAN NOT NULL DEFAULT false;                   -- true = artist는 사용자 값(빈 값 포함)
CREATE INDEX songs_video_idx ON songs (video_id);

-- 1) 유튜브 제목과 같으면 유튜브 값
UPDATE songs s SET title_source = 'youtube'
  FROM video_titles v WHERE v.video_id = s.video_id AND v.is_available AND s.title = v.title;
-- 2) 아티스트가 채널명과 같으면 비운다
UPDATE songs s SET artist = '', artist_confirmed = true
  FROM video_titles v WHERE v.video_id = s.video_id AND v.is_available
   AND btrim(v.author) <> '' AND btrim(s.artist) = btrim(v.author);
```

- 나머지(제목이 다름, `video_titles`에 행이 없음)는 **모름**으로 두고 §4.3의 첫 갱신이 정한다.
- 비운 채널명은 `video_titles.author`에 그대로 있어 복구할 수 있다.
- 공식 채널처럼 채널명이 실제 아티스트인 곡도 비워진다. 사용자가 다시 입력하면 `artist_confirmed=true`라 다시 지워지지 않는다.

### 4.3 갱신 작업

`refreshVideoTitles`를 넓힌다. 상수: 시작 28일 → **21일**, 하루 500개 → **2000개**(최대 40 units), 시간 60초. `LINK_BUDGET`과 합쳐 140초라 3분 제한 안이다.

1. **대상:** `songs.video_id`에는 있지만 `video_titles`에 없는 영상 먼저, 다음으로 `checked_at`이 21일 지난 행을 오래된 순으로. 첫 배포 뒤 곡이 많으면 며칠에 나눠 처리된다.
2. **조회:** 기존처럼 50개씩 `videos.list`. 실패하면 그날은 멈추고 다음 날 다시 한다. 21일부터 시작하므로 여유가 7일 있다.
3. **반영(묶음마다 트랜잭션).** `video_titles`를 넣거나 고친 **같은 트랜잭션에서** 그 영상의 곡을 맞춘다. 갱신 전 값 = 옛 값, 받은 값 = 새 값이다.

   | 곡의 상태 | 처리 |
   | --- | --- |
   | `title_source = 'youtube'` | 제목을 새 값으로. 볼 수 없는 영상이면 `(비공개 또는 삭제된 영상)`(D6) |
   | `title_source` 모름 | 볼 수 있는 영상이고 제목이 옛 값이나 새 값과 같으면 `youtube`(새 값으로), 아니면 `user` |
   | `title_source = 'user'` | 건드리지 않음 |
   | `artist_confirmed = false` | 볼 수 있는 영상이고 아티스트가 옛·새 채널명과 같으면 비움. 그다음 `true` |

   `UPDATE`의 조건에 `title_source`를 넣어, 사용자가 동시에 제목을 고쳐도 덮어쓰지 않는다.
4. **지우기:** 2번이 끝난 뒤에도 `checked_at`이 28일 지난 행은 지우고, 그 영상의 `youtube` 제목은 `(제목 없음)`으로 바꾼다. 행이 없어졌으므로 다음 날 1번 대상이 되어 복구된다. 유튜브 조회가 7일 이상 계속 실패했을 때만 생긴다.
5. 다시 볼 수 있게 된 영상의 제목은 다음 갱신에서 돌아온다.
6. 이 작업은 바깥으로 내보내는 대기열에 넣지 않고, 공개본 재동기화도 부르지 않는다(공개본은 `video_titles`를 직접 읽는다, P7).

### 4.4 값을 쓰는 규칙

| 경로 | 제목 | 아티스트 |
| --- | --- | --- |
| 재생목록·일괄 등록·폴더 담기·곡 담기·로컬 이관 | 유튜브 제목, `youtube` | 빈 값, `artist_confirmed=true` |
| `POST /songs` | `video_titles`에 행이 없으면 서버가 oEmbed로 받아 저장(최대 3초, 실패해도 계속). 제목은 저장된 값 → 요청의 `title` → `(제목 없음)` 순, `youtube` | 요청 값은 검증만 하고 버린다(P5). 빈 값, `true` |
| `PATCH /songs/{id}`의 `title`, `PATCH /songs/titles` | 지금 값과 다르면 저장하고 `user`. 같으면 출처를 그대로 둔다 | — |
| `PATCH /songs/{id}`의 `artist` | — | 앞뒤 공백을 빼고 저장, `true` |
| CSV 가져오기·기존 외부 동기화 | 새 곡이거나 값이 달라지면 저장하고 **모름**. 같으면 그대로 | 새 곡이거나 값이 달라지면 저장하고 `false`. 같으면 그대로 |

- 바깥에서 들어온 값은 예전에 내보낸 유튜브 제목일 수 있어 바로 `user`로 확정하지 않는다. 다음 갱신이 비교해 정한다. 이때 `checked_at`이 최근이면 21일까지 기다리게 되므로, **`video_titles`에 행이 있으면 저장할 때 바로 비교**한다. 행이 없을 때만 모름으로 남긴다.
- 클라이언트가 보낸 제목은 `video_titles`에 **넣지 않는다**. 이 표는 모든 사용자의 공개 폴더에 쓰인다.
- 로컬 이관도 받은 제목·채널명을 `video_titles`에 저장한다(P4).

### 4.5 API

| 대상 | 바뀌는 것 |
| --- | --- |
| `SongDto` | `channel: string` 추가(`video_titles.author`, 없으면 `''`). `artist`는 이름·형식 그대로, 뜻이 "사용자가 정한 아티스트"로 좁아진다 |
| `PATCH /songs/{songId}` | `artist?: string`(200자 이하) 추가. 빈 문자열은 지우기, `null`은 무시. 길이·형식 오류 400 `INVALID_INPUT`. 아무 값도 없을 때의 문구에 `artist`를 더한다 |
| `POST /songs` | 요청 형식 그대로. `artist`는 저장하지 않는다(D8) |
| `GET /sessions` 등 세션 응답의 `songArtist` | 형식 그대로. 사용자 아티스트만 온다 |

CSV의 열 이름과 순서는 그대로다. 아티스트 열에는 사용자 값만 나간다. 출처(`title_source`)는 화면에서 쓰지 않으므로 응답에 넣지 않는다.

목록 조회는 `video_titles`를 한 번에 `LEFT JOIN`한다(곡마다 조회 금지). `rowToDto`를 직접 부르는 `CommunityService.kt:1056,1100`도 채널을 채운다.

### 4.6 시험

| ID | 확인 |
| --- | --- |
| V1 | V30: 제목 같음→`youtube`, 다름→모름, 행 없음→모름. 채널명과 같은 아티스트만 비움. 볼 수 없는 영상의 행은 비교에 쓰지 않음 |
| V2 | 갱신에서 유튜브 제목이 바뀜 → `youtube` 곡만 바뀌고 `user` 곡은 그대로. 여러 사용자가 같은 영상을 가진 경우 포함 |
| V3 | 모름 곡: 옛 값과 같음→새 값, 새 값과 같음→`youtube`, 둘 다 다름→`user`이고 제목 보존 |
| V4 | 비공개로 바뀜 → `youtube` 제목은 안내 문구, `user` 제목·메모·기록 보존. 다시 공개 → 제목 복구 |
| V5 | 모름 곡의 영상이 볼 수 없음 → `user`, 제목·아티스트 보존 |
| V6 | 조회와 반영 사이에 사용자가 제목을 고침 → 사용자 값 유지 |
| V7 | 20일 → 조회 안 함, 21일 → 조회. 7일 연속 실패 뒤 28일 → 제목 `(제목 없음)`, 다음 성공에서 복구 |
| V8 | 행이 없는 영상이 먼저 처리됨, 2000개·60초 상한, 나머지는 다음 날 |
| V9 | §4.4 표의 경로마다 제목·아티스트·두 표시 값. 새 곡의 아티스트는 모두 빈 값 |
| V10 | `POST /songs`에 `title`·`artist`를 보냄 → 아티스트 빈 값, 보낸 제목이 `video_titles`에 들어가지 않음. oEmbed 실패 시 보낸 제목으로 생성 |
| V11 | `PATCH artist`: 저장·지우기·200자 초과 400·남의 곡 404. 채널명과 같은 값을 직접 입력해도 다음 갱신에서 남음 |
| V12 | 같은 제목으로 `PATCH`·일괄 변경 → 출처 유지. 다른 제목 → `user` |
| V13 | 내보낸 CSV를 다시 가져옴 → 출처·아티스트 변화 없음 |
| V14 | 사용자 아티스트·제목을 바꿔도 공개 폴더 응답은 유튜브 값 그대로 |
| V15 | 곡 1000개 목록에서 `video_titles` 조회가 1번 |

## 5. 배포 기한과 못 지킬 때

기준일 D = **2026-12-26**. main CI 성공 뒤 자동 배포로 YT-1·YT-2가 함께 나갔다([배포 run 51898007173](https://github.com/choise-hun/doloop/actions/runs/51898007173), 13:43 KST). 진행 상태는 [진행 파일](../진행_YT_유튜브재생목록연결.md) "배포 기한"에 적는다.

| 시점 | 할 일 |
| --- | --- |
| D+18 · 2027-01-13 | YT-3a가 배포됐는지 확인한다. 아니면 D+21까지 가능한지 판단하고, 어려우면 바로 끄기를 준비한다 |
| **D+21 · 2027-01-16** | YT-3a 배포 기한. 못 했으면 이날까지 아래 끄기를 끝낸다 |
| D+28 · 2027-01-23 | 어떤 경우에도 넘기지 않는다. 배포 당일 만든 연결의 기록은 이틀 뒤(01-25) 30일이 된다 |

**끄기 절차** (운영 데이터 삭제가 있으므로 실행 직전에 사용자 승인을 받는다)

1. 끄기 PR: 서버는 `keepLinked=true`를 503 `PLAYLIST_LINKS_DISABLED`로 거부하고(곡도 등록하지 않음), `GET`은 빈 목록, `sync`는 0건을 준다. 웹은 자동 가져오기 선택을 숨긴다. 한 번 가져오기는 그대로 된다.
2. 새 리비전이 트래픽 100%인 것을 확인한다. 그 전에 지우면 옛 리비전이 새 연결을 만들 수 있다. 같은 이유로 **삭제를 마이그레이션에 넣지 않는다**(배포 중에는 옛 리비전이 아직 요청을 받는다).
3. `DELETE FROM playlist_links;`를 실행한다. 기록은 함께 지워지고 곡·분류·연습 기록은 남는다. 두 표가 0행인지 확인하고 진행 파일에 적는다.
4. YT-3a가 준비되면 되돌린다. 사용자는 다시 연결해야 하고, 그때 앱에서 지운 곡이 다시 들어올 수 있음을 알린다.

## 6. YT-3c — 화면

[화면계약](화면계약_곡정보_연결만료.md)과 [시안](YT-3_시안.html) 확정 뒤 구현한다. 대상: `pages/PracticePage.tsx`(제목 아래 줄, `곡 수정`), `lib/smartPaste.mts`(아티스트별 묶음), `components/layout/GlobalSearch.tsx`, `pages/LogPage.tsx`, `lib/apiClient.ts`, `lib/i18n/{ko,en,ja}.mts`. 만료 안내는 YT-3a에 포함한다.

담당은 세 step 모두 시니어 구현 → 주니어 4단계를 추천한다. 3a·3b는 경합과 데이터 이전이 있고, 3c는 `PracticePage.tsx`를 바꾼다. 전체 회귀는 중간 step 끝인 3c에서 한 번 돈다.

## 7. 하지 않는 것

- YT-4(정렬·필터), 표 형태 일괄 편집, 아티스트 일괄 변경, "유튜브 제목으로 되돌리기".
- 만료 작업에서 곡을 추가하거나 삭제하기. 새 스케줄러 만들기.

## 8. 확인하지 못한 것과 남는 위험

- 운영 DB의 곡 수·출처 분포. 첫 갱신이 며칠 걸릴지는 3b 배포 전에 `count(DISTINCT video_id)`로 확인한다.
- 이전에 이름이 바뀐 유튜브 제목은 `video_titles`에 옛 값이 없으면 사용자 값으로 분류된다(D4). 해당 제목은 갱신되지 않는다.
- oEmbed로 받은 제목에도 같은 규정이 적용되는지는 문서에서 확인하지 못했다. 적용된다고 보고 같은 표로 관리한다.
- 재생목록 제목에서 온 분류 이름은 사용자가 확인하고 저장한 값으로 보고 갱신하지 않는다. 정책상 확정된 해석은 아니다.
- **이번 범위 밖에서 찾은 공백:** 운영자가 등록하는 `verified_channels.title`도 유튜브에서 받아 저장하고 갱신하지 않는다(`VerifiedChannelService.kt:113`). 별도 작업으로 다룬다.
- 실제 유튜브 계정과 운영 할당량은 확인하지 않았다. 운영 Scheduler는 2026-12-26 조회 결과 ENABLED, attemptDeadline 180s다.
