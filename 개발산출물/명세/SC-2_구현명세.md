# SC-2 구현 명세 — 악보 서버(DB V24 · `/api/v1/scores` · 곡 연결·맞춤점 · Storage · 권한 · 테스트)

> 상태: **초안, 사용자 승인 대기**(2026-12-09 / Windows / Claude 시니어). 승인 전에는 제품 코드를 쓰지 않는다.
> 입력: [진행_SC_악보마디연습.md](../진행_SC_악보마디연습.md) "SC-2 데이터 계약 초안"(2026-12-09 승인) · [화면계약_악보연습.md](화면계약_악보연습.md)(확정) §3·§4·§4.1 · [결과/SC-0](../결과/SC-0_스파이크.md)
> 규칙: `.team_docs/rules/backend-kotlin.md`(트랜잭션·취소 전파·보상), `.team_docs/rules/testing-security.md`
> 담당: 시니어 원스톱(구현·검증·PR). 결과 파일: `개발산출물/결과/SC-2.md`

## 0. 코드에서 확인한 전제 (2026-12-09, `step/SC-0` = main `22f897d` 기준)

| ID | 확인한 사실 | 위치 |
| --- | --- | --- |
| P1 | API는 모두 `route("/api/v1")` 아래 `registerXxxRoutes(...)`로 등록. 없는 경로는 404 `NOT_FOUND` | `Main.kt` 375~400 |
| P2 | Flyway 최신 = **`V23__instrument_practice_settings.sql`** → 새 파일은 **`V24__scores.sql`** | `src/main/resources/db/migration/` |
| P3 | 새 표 관례: RLS 켬 + `REVOKE ALL FROM PUBLIC` + Supabase 역할(`anon`·`authenticated`)이 있으면 회수, 정책 없음(앱 서버는 소유자 역할로 RLS 우회) | V21 §2·§4, V23 |
| P4 | Storage는 **버킷 하나(`takes`)** + 키 접두어로 나눈다. NOTES 첨부 키 = `notes/<userId>/<docId>/<fileId>.<ext>`. 올릴 때 content-type은 모두 `application/octet-stream`(브라우저가 Supabase 출처에서 열지 않게) | `SupabaseStorageClient.kt` 25, `NoteFileService.kt` 104·276 |
| P5 | 업로드 3단계: 트랜잭션 A 사전 검사 → 트랜잭션 밖 업로드 → 트랜잭션 B(프로필 `FOR UPDATE` 잠금 재검사 + INSERT), 실패 시 보상 정리(커밋 확인 → 삭제 → 실패하면 `storage_trash`) | `NoteFileService.upload`·`cleanupUploadedFile` |
| P6 | 파일 형식 판정 `NoteFileValidator.detect(이름, 바이트)`(확장자 + 매직 바이트), 파일당 20MB `MAX_FILE_BYTES`, 요청 21MB `MAX_REQUEST_BYTES`, multipart 수신 코드 `receiveNoteFileUpload` | `NoteFileValidator.kt`, `NoteWorkspaceRoutes.kt` 296~ |
| P7 | 파일 총량 한도 `requireFileBytes(ctx, adding)` → 413 `FILE_QUOTA_EXCEEDED`. 총량 = `fileBytesUsed(userId)` = 지금은 NOTES Supabase 첨부 합계만. 티어별 `fileBytes`: free 20MB / 중간 500MB / 상위 1GB. NOTES 첨부 자체는 `noteFiles` 플래그(free = false) | `TierService.kt` 41~57·193·333 |
| P8 | 낙관적 잠금 관례 = 정수 `rev` 비교, 충돌 409 + `detail.rev`(예 `NOTE_REV_CONFLICT`) | `NoteDocService.kt` 108 |
| P9 | 남의 자원·없는 자원은 모두 **404**(존재 노출 안 함). 경로 UUID 파싱 `parsePathUuid`, JSON 크기 제한 `receiveJsonObjectLimited` | `NoteFileService.ownedFile`, `api/JsonInput.kt` |
| P10 | 서명 주소 TTL 300초(`SIGNED_URL_TTL_SEC`) | `NoteFileService.kt` 273 |
| P11 | 계정 삭제는 CASCADE 전에 같은 트랜잭션에서 Supabase 키를 `storage_trash`에 넣는다(takes·note_files) | `ProfileService.deleteMe` 333~ |
| P12 | `songs.id` UUID, `songs.user_id` → users CASCADE. 곡 경로는 `SongRoutes.kt`의 `route("/songs")` 하나에 인증 플러그인이 설치됨 | `Tables.kt` 76, `SongRoutes.kt` 32 |
| P13 | 마이그레이션 테스트가 마지막 버전·표 목록을 센다(`V17 through V23` = 7, `>= 23`) | `DatabaseMigrationAndIntegrityTest.kt` 43·122·180 |

## 1. 사용자 승인 초안에서 달라지는 점과 결정 요청

초안의 표·API 묶음은 그대로 두고, 코드 관례에 맞춰 아래만 바꾼다. **S1만 새 결정**이고 S2~S6은 관례 맞춤이다.

| ID | 초안 | 이 명세 | 이유 |
| --- | --- | --- | --- |
| **S1 (결정 요청)** | 정하지 않음 | **악보 올리기는 모든 티어 허용, 파일 총량(`fileBytes`)에 합산**. free는 20MB 안에서 악보 1~2개 | free는 NOTES 첨부(`noteFiles`)가 막혀 있다. 악보까지 막으면 무료 사용자는 기능을 못 써 본다. 총량은 기존 한도가 지킨다. 대안: free 차단(`TIER_UPGRADE_REQUIRED`) |
| S2 | 낙관적 잠금 = `updated_at` 비교 | 정수 `rev` 비교, 409 `SCORE_REV_CONFLICT` + `detail.rev` | P8 관례. 시각 비교는 같은 밀리초 충돌을 못 거른다 |
| S3 | `source_note_file_id` | `note_file_id`(NOTES 파일과의 연결 하나, 양방향 공용, `ON DELETE SET NULL`) | NOTES에서 만든 경우와 "NOTES에도 저장"한 경우 모두 메뉴 `NOTES에서 열기`에 쓴다(화면 계약 §4 `⋯ > NOTES에도 저장` 행) |
| S4 | `PUT /songs/{songId}/score`로 연결·해제 | 연결 = `PUT`, 해제 = `DELETE` | 본문 없는 해제를 PUT에 섞지 않는다 |
| S5 | `page_count` 저장 | 서버가 `layout.pages` 길이로 채운다(클라이언트 값 안 받음) | 업로드 때는 서버가 PDF를 열지 않아 쪽 수를 모른다 |
| S6 | 마디 ID 이동 규칙만 적음 | `PUT layout`에 `moved`(지운 마디 → 남은 마디) 목록을 받아 **서버가 한 트랜잭션에서** 템포 변경점과 그 악보를 쓰는 **모든 곡의 맞춤점**을 옮긴다 | 악보 하나가 여러 곡에 연결될 수 있어(§4.1) 클라이언트가 곡마다 고치면 중간 실패에 깨진다 |

범위 밖(D8·화면 계약 §3): 악보 완전 삭제·목록 API, 반복 기호 진행, 내보내기/가져오기(`ExportImportService`)에 악보 포함. 악보는 연결을 끊어도 남는다(계정 삭제 때만 지워짐).

## 2. DB — `src/main/resources/db/migration/V24__scores.sql`

```sql
-- SC-2: 악보(원본 파일 + 마디 자르기 결과 + 템포)와 곡 연결(맞춤점)
CREATE TABLE scores (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  storage_key  TEXT NOT NULL UNIQUE CHECK (char_length(storage_key) BETWEEN 5 AND 300),
  mime         TEXT NOT NULL CHECK (mime IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes   BIGINT NOT NULL CHECK (size_bytes > 0),
  page_count   INTEGER CHECK (page_count BETWEEN 1 AND 500),
  layout       JSONB CHECK (layout IS NULL OR jsonb_typeof(layout) = 'object'),
  tempo        JSONB NOT NULL DEFAULT '{"base":{"bpm":120,"num":4,"den":4},"changes":[]}'::jsonb
                 CHECK (jsonb_typeof(tempo) = 'object'),
  status       TEXT NOT NULL DEFAULT 'cutting' CHECK (status IN ('cutting', 'ready')),
  note_file_id UUID REFERENCES note_files(id) ON DELETE SET NULL,
  rev          INTEGER NOT NULL DEFAULT 1 CHECK (rev >= 1),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX scores_user_idx ON scores (user_id, updated_at DESC);
-- NOTES 파일 하나에서 만든 악보는 사용자당 하나(연습 모드 재진입 = 같은 악보)
CREATE UNIQUE INDEX scores_user_note_file_uq ON scores (user_id, note_file_id) WHERE note_file_id IS NOT NULL;

CREATE TABLE score_links (
  song_id    UUID PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,   -- 곡당 악보 0~1개
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score_id   UUID NOT NULL REFERENCES scores(id) ON DELETE CASCADE,
  anchors    JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(anchors) = 'array'),
  rev        INTEGER NOT NULL DEFAULT 1 CHECK (rev >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX score_links_score_idx ON score_links (score_id);

CREATE TABLE score_link_revisions (
  song_id  UUID PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
  last_rev INTEGER NOT NULL CHECK (last_rev >= 1)
);

CREATE TRIGGER scores_updated BEFORE UPDATE ON scores FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER score_links_updated BEFORE UPDATE ON score_links FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE score_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE score_link_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON scores, score_links, score_link_revisions FROM PUBLIC;
DO $$ ... V23과 같은 anon·authenticated 회수 루프(표 3개) ... $$;
```

- `set_updated_at()` 트리거 함수는 V10·V16에서 쓰고 있고 V21 §3에서 search_path를 고정했다(확인함). 트리거 이름은 V16 관례 `<표>_updated`로 맞춘다.
- `Tables.kt`: `ScoresTable`, `ScoreLinksTable`, `ScoreLinkRevisionsTable` 추가(jsonb는 `NoteDocsTable.body`와 같은 `jsonb<JsonElement>`).
- 연결 해제 중 마지막 revision은 V24의 내부 표 `score_link_revisions(song_id, last_rev)`에 보존한다. `song_id`는 곡 삭제 시 CASCADE로 정리하고 RLS와 권한 회수를 같은 방식으로 적용한다.
- 사용자 경계는 표 값으로 둔다: `score_links.user_id`는 곡 주인 = 악보 주인일 때만 INSERT(서비스가 둘 다 같은 `userId`로 확인).

## 3. JSON 모양 (서버 검증 범위)

서버는 **모양·범위·참조 무결성**만 본다. 좌표가 악보 그림과 맞는지는 보지 않는다(브라우저가 자른 결과를 그대로 저장, 초안 승인 사항).

### 3.1 `layout` (v1, 최대 512KB)

```json
{
  "v": 1,
  "pages": [
    { "page": 1, "excluded": false,
      "systems": [
        { "id": "s1", "box": [0.06, 0.12, 0.95, 0.21],
          "measures": [ { "id": "m1", "x0": 0.06, "x1": 0.27 }, { "id": "m2", "x0": 0.27, "x1": 0.49 } ] }
      ] }
  ],
  "review": [ { "systemId": "s7", "why": "narrow-merged", "src": "auto" },
              { "systemId": "s12", "measureId": "m40", "why": "user", "src": "user" } ],
  "nextId": 241,
  "hintDismissed": false
}
```

| 검사 | 규칙 | 실패 |
| --- | --- | --- |
| 버전 | `v == 1` | 400 `SCORE_LAYOUT_INVALID` |
| 쪽 | `pages` 1~500개, `page`는 1부터 빠짐없이 오름차순 | 400 |
| 좌표 | `box`·`x0`·`x1` 모두 0~1 실수, `x0 < x1`, `box[0]<box[2]`, `box[1]<box[3]` | 400 |
| ID | `systems[].id`·`measures[].id` 각각 악보 전체에서 유일, 형식 `^[sm][0-9a-z]{1,15}$` | 400 |
| 수 | 단 합계 ≤ 3000, 마디 합계 ≤ 10000 | 400 |
| `review` | ≤ 2000개, `systemId`(필요하면 `measureId`)가 layout에 있음, `src ∈ {auto,user}`, `why` 1~40자 | 400 |
| 크기 | 본문 512KB 초과 | 413 `SCORE_LAYOUT_TOO_LARGE` |

`hintDismissed` = 막 자른 뒤 안내의 `X`(화면 계약 §4 "이 악보에서 다시 안 보임")를 서버에 남겨 다른 기기에서도 안 보이게 한다. 마디 순서(연습 진행 순서) = `excluded`가 아닌 쪽 → 단 → 마디의 배열 순서(D8: 인쇄 순서).
제외한 쪽의 단·마디 좌표와 `review` 참조도 검증하고 그대로 저장한다. 맞춤점·템포 변경점과 `moved.to`는 연습 순서에 있는 마디만 받는다.

### 3.2 `tempo`

```json
{ "base": { "bpm": 120, "num": 4, "den": 4 },
  "changes": [ { "measureId": "m97", "bpm": 92 }, { "measureId": "m120", "num": 3, "den": 4 } ] }
```

- `bpm` 20~400 실수(소수 1자리까지), `num` 1~32 정수, `den ∈ {1,2,4,8,16}`. `changes` ≤ 500개, 항목마다 `bpm`·(`num`+`den`) 중 하나 이상, `measureId`는 layout에 있고 중복 없음. layout이 아직 없으면 `changes`는 빈 배열만 허용. 위반 400 `SCORE_TEMPO_INVALID`.

### 3.3 `anchors` (곡 × 악보)

```json
[ { "measureId": "m1", "videoSec": 12.35 }, { "measureId": "m97", "videoSec": 201.8 } ]
```

- ≤ 500개, `videoSec` 0~86400 실수(소수 3자리), `measureId`는 지금 layout에 있고 중복 없음, 마디 순서와 `videoSec`가 함께 증가(뒤 마디가 더 이른 시각이면 400). 위반 400 `SCORE_ANCHORS_INVALID`.

### 3.4 마디 ID 이동 (`moved`, S6)

`PUT layout` 본문의 `moved: [{ "from": "m41", "to": "m40" }]`(합치기로 사라진 마디 → 남은 마디). 서버는 새 layout 검사 뒤 같은 트랜잭션에서:

1. `from`은 새 layout에 **없고** `to`는 **있어야** 한다(아니면 400).
2. `tempo.changes`와 이 악보의 **모든** `score_links.anchors`에서 `measureId == from`을 `to`로 바꾼다.
3. 바꾼 뒤 같은 마디에 항목이 둘이면 맞춤점은 **이른 `videoSec`**, 템포 변경점은 **옮겨 온 쪽이 아닌 원래 값**을 남긴다.
4. `moved`에 없는데 새 layout에서 사라진 마디를 가리키는 항목은 **지운다**(나누기·다시 자르기로 생긴 고아).
5. 순서 규칙(§3.3 마지막)이 깨진 맞춤점은 지운다.
6. 바뀐 링크마다 `rev + 1`. 응답 `relocated: { "anchorsMoved": n, "anchorsDropped": n, "tempoMoved": n, "tempoDropped": n }` → 화면 상태 줄 `마디가 1개 줄어 맞춤점 1개를 옮겼어요`(화면 계약 §4)의 근거.

## 4. API — `src/main/kotlin/ulevelp/routes/ScoreRoutes.kt`

모두 로그인 필요(`SupabaseAuthPlugin`), 응답 `Cache-Control: no-store`, 남의 것·없는 것은 404 `SCORE_NOT_FOUND`/`SONG_NOT_FOUND`. 공통 응답 객체:

```json
{ "score": { "id": "…", "title": "샘플 악보", "mime": "application/pdf", "sizeBytes": 1834221,
             "pageCount": 18, "status": "ready", "layout": { … } , "tempo": { … },
             "noteFileId": null, "rev": 7, "createdAt": "…", "updatedAt": "…" } }
```

| # | 메서드·경로 | 본문 | 성공 | 실패 |
| --- | --- | --- | --- | --- |
| A1 | `POST /api/v1/scores` | multipart: `file`(필수), `title`(선택, 없으면 파일 이름에서 확장자 뺀 것), `noteFileId`(선택, Drive에 둔 NOTES 파일을 브라우저가 받아 올릴 때) | 201 `{score}`(status `cutting`, layout null) | 400 형식·빈 파일·`noteFileId`가 Drive 파일이 아님, 413 `SCORE_FILE_TOO_LARGE`(20MB)·`FILE_QUOTA_EXCEEDED`, 404 남의 `noteFileId`, 409 `SCORE_ALREADY_EXISTS`(+`detail.scoreId`, 같은 `noteFileId` 악보 있음), 502 `STORAGE_ERROR`, 503 `STORAGE_UNAVAILABLE` |
| A2 | `POST /api/v1/scores/from-note-file` | `{ "noteFileId": "…" }` | 이미 있으면 **200** `{score}`(멱등, 연습 모드 재진입), 새로 만들면 201 | 404 남의·없는 파일, 422 `SCORE_SOURCE_DRIVE`(Drive 파일 → 브라우저가 A1로), 400 PDF·이미지가 아닌 NOTES 파일(`SCORE_SOURCE_UNSUPPORTED`), 413·502·503은 A1과 같음 |
| A3 | `GET /api/v1/scores/{scoreId}` | — | 200 `{score}` | 404 |
| A4 | `GET /api/v1/scores/{scoreId}/url` | — | 200 `{ url, expiresIn: 300, mime, sizeBytes }` | 404, 502, 503 |
| A5 | `PATCH /api/v1/scores/{scoreId}` | `{ "title": "…" }`(1~200자, 앞뒤 공백 제거) | 200 `{score}` | 400, 404 |
| A6 | `PUT /api/v1/scores/{scoreId}/layout` | `{ "rev": 6, "layout": {…}, "moved": [ … ], "status": "ready" }`(`status` 선택) | 200 `{ score, relocated }` | 400 `SCORE_LAYOUT_INVALID`, 413 `SCORE_LAYOUT_TOO_LARGE`, 409 `SCORE_REV_CONFLICT`, 404 |
| A7 | `PUT /api/v1/scores/{scoreId}/tempo` | `{ "rev": 7, "tempo": {…} }` | 200 `{score}` | 400 `SCORE_TEMPO_INVALID`, 409, 404 |
| A8 | `POST /api/v1/scores/{scoreId}/copy-to-notes` | `{ "folderId": "…" \| null, "title": "…"(선택) }` | 201 `{ docId, fileId }`, 악보 `note_file_id`가 비어 있으면 새 파일로 채움 | 403 `TIER_UPGRADE_REQUIRED`(free, NOTES 첨부 불가)·`NOTE_DOC_LIMIT_EXCEEDED`, 413 `FILE_QUOTA_EXCEEDED`, 404 남의 노트북·악보, 502, 503 |
| A9 | `GET /api/v1/songs/{songId}/score` | — | 200 `{ link: null }` 또는 `{ link: { scoreId, anchors, rev, updatedAt }, score: {…} }` | 404 남의·없는 곡 |
| A10 | `PUT /api/v1/songs/{songId}/score` | `{ "scoreId": "…" }` | 200 `{ link, score }`. 같은 악보면 그대로(맞춤점 유지), **다른 악보로 바꾸면 맞춤점 비움** | 404 곡·악보 |
| A11 | `DELETE /api/v1/songs/{songId}/score` | — | 200 `{ ok: true }`(없어도 200) | 404 곡 |
| A12 | `PUT /api/v1/songs/{songId}/score/anchors` | `{ "rev": 3, "anchors": [ … ] }` | 200 `{ link }` | 400 `SCORE_ANCHORS_INVALID`, 409 `SCORE_LINK_REV_CONFLICT`, 404 곡·연결 없음 |

라우트 배치: A1~A8은 `ScoreRoutes.kt`의 `registerScoreRoutes(jwtVerifier, profileService, scoreService)`(새 `route("/scores")` + 인증 플러그인). A9~A12는 같은 파일의 `fun Route.registerSongScoreRoutes(scoreService)`를 **`SongRoutes.kt`의 기존 `route("/songs")` 블록 안에서** 호출한다(같은 경로에 인증 플러그인을 두 번 설치하지 않기 위해, P12). `Main.kt`는 `registerScoreRoutes` 한 줄 + `ScoreService` 생성만 추가.

JSON 크기 상한: A6 = 512KB + 8KB(`receiveJsonObjectLimited`), A7 = 64KB, A12 = 64KB, 그 밖 4KB.

## 5. 서비스 — `src/main/kotlin/ulevelp/service/ScoreService.kt`

### 5.1 업로드(A1·A2) — P5 3단계 그대로

1. 트랜잭션 A: `tierContext`로 악보 추가 권한을 검사한다(S1: `requireNoteFiles`는 부르지 않음). `noteFileId`가 있는 경우 원본 소유·유형 확인 후 프로필 잠금 아래 중복 악보를 조회한다. 신규 등록일 때만 `requireFileBytes(ctx, size)`를 호출한다.
2. 트랜잭션 밖: 키 **`scores/<userId>/<scoreId>.<ext>`**, `application/octet-stream`으로 `takes` 버킷에 올림(P4). A2는 먼저 `client.download(noteKey, size)`로 NOTES 원본을 받아(크기 일치 확인, `NoteFileService.download`와 같은 검사) 같은 바이트를 새 키로 올린다 — 사용자 결정 Q3 "복사".
3. 트랜잭션 B: 프로필 `FOR UPDATE` 잠금 → 원본 소유·중복 재검사 → 신규 등록만 한도 검사 → INSERT. 실패·취소면 `cleanupUploadedFile`과 같은 보상(커밋 확인 → 삭제 → 실패 시 `storage_trash`), 삭제는 `NonCancellable`.
- A2 경합: 같은 `noteFileId`로 동시 두 번 → 부분 유일 인덱스로 하나만 INSERT, 진 쪽은 보상 정리 후 이긴 악보를 200으로 돌려준다.

### 5.2 파일 총량 합산 (S1)

- `TierService.kt`: `scoreBytesUsed(userId)` 추가, `fileBytesUsed = noteFileBytesUsed + scoreBytesUsed`. `/me` 사용량의 `fileBytes`도 자동으로 합산된다(`ProfileService` 475는 `fileBytesUsed`를 그대로 씀).
- A8 복사는 NOTES 첨부를 하나 더 만드는 것이라 `NoteFileService.upload`를 그대로 불러 한도·`noteFiles`·노트 칸 검사를 재사용한다(새 노트 = `NoteDocService.create(kind = document, title, folderId)` → 업로드 실패 시 만든 노트를 지우는 보상).

### 5.3 수정(A5~A7, A10~A12) — 잠금 순서

- 순서는 항상 **`scores` 행 → `score_links` 행(곡 id 오름차순)**. A6은 악보 행 `FOR UPDATE` → `rev` 비교 → 검사 → 그 악보의 링크 전부 `FOR UPDATE` → §3.4 이동 → 저장(`rev + 1`, `page_count = pages.size`). A12는 악보 행 `FOR SHARE`(layout을 읽어 `measureId` 검사) → 링크 `FOR UPDATE` → `rev` 비교 → 저장. 이 순서로 A6과 A12가 맞물려도 교착이 없다.
- 연결·해제(A10·A11)는 먼저 곡 행을 잠근다. 해제할 때 마지막 링크 `rev`를 보존하고, 재연결할 때 그 값에 1을 더해 시작한다. 기존 연결이 없으면 해제는 계속 성공한다.
- `rev` 비교는 `UPDATE … WHERE id = ? AND rev = ?`의 갱신 행 수로 판정(0이면 409, `NoteDocService`와 같음).

### 5.4 계정 삭제 (P11)

- `ProfileService.deleteMe`: `scores.storage_key`도 같은 트랜잭션에서 `storage_trash`에 넣는다. 곡 삭제는 연결과 해제 중 보존한 revision을 CASCADE로 지우고 악보 파일은 남긴다(악보 삭제는 범위 밖, D8).

## 6. 테스트 (전부 새로 쓰거나 고친다)

### 6.1 `src/test/kotlin/ulevelp/score/ScoreApiTest.kt` (FakeStorageClient·테스트 DB, 기존 `ApiTestSupport` 사용)

| # | 시나리오 | 기대 |
| --- | --- | --- |
| T1 | PDF 업로드 | 201, 키 `scores/<user>/<id>.pdf`, Fake 저장소에 바이트·`octet-stream`, status `cutting` |
| T2 | 확장자는 pdf인데 PNG 바이트 / 빈 파일 / GIF | 400 |
| T3 | 20MB + 1바이트 | 413 `SCORE_FILE_TOO_LARGE`, 저장소에 남는 객체 없음 |
| T4 | free 사용자, NOTES 15MB + 악보 6MB | 413 `FILE_QUOTA_EXCEEDED`(S1 합산) / 악보 4MB는 201 |
| T5 | 저장소 업로드 실패 | 502, `scores` 행 없음 |
| T6 | 트랜잭션 B 실패(한도가 그 사이 찼음) | 413, 올린 객체 삭제(삭제 실패 Fake면 `storage_trash` 1행) |
| T7 | A2 Supabase NOTES 파일 | 201, 새 키로 같은 바이트 복사, `noteFileId` 연결 / 두 번째 호출 200 같은 id |
| T8 | A2 동시 2회 | 악보 1개, 둘 다 같은 id, 남는 고아 객체 없음 |
| T9 | A2 Drive 파일 → 422 `SCORE_SOURCE_DRIVE` / A1 + `noteFileId`(Drive) → 201 / 남의 `noteFileId` → 404 |
| T10 | 남의 악보 A3~A8 전부 | 404(403 아님, 존재 노출 안 함) |
| T11 | A6 layout 검사: v≠1, 좌표 밖, `x0≥x1`, ID 중복, review가 없는 단을 가리킴, 512KB 초과 | 400 ×5, 413 |
| T12 | A6 정상 → `pageCount`·`rev+1`·status `ready` | 200 |
| T13 | A6 같은 `rev`로 연속 두 번 | 두 번째 409 `SCORE_REV_CONFLICT` + `detail.rev` |
| T14 | A6 `moved` — 악보 하나를 곡 2개에 연결, 각 곡 맞춤점이 `m41`을 가리킴, `m41→m40` 합치기 | 두 링크 모두 `m40`, 링크 `rev+1`, `relocated.anchorsMoved = 2` |
| T15 | A6 `moved` 충돌 — `m40`·`m41` 둘 다 맞춤점 → 이른 `videoSec`만 남음 / 템포 변경점 `m41`→`m40`(원래 `m40` 변경점 있음) → 원래 값 유지 |
| T16 | A6 `moved` 없이 사라진 마디의 맞춤점·변경점 | 지워짐, `anchorsDropped`·`tempoDropped` |
| T17 | A6 `moved.from`이 새 layout에 남아 있음 / `to`가 없음 | 400 |
| T18 | A7 템포: bpm 19·401, den 3, 없는 measureId, layout 없는데 changes 있음 | 400 ×4 / 정상 200 |
| T19 | A10 남의 곡 / 남의 악보 | 404 / 같은 악보 재연결은 맞춤점 유지, 다른 악보로 바꾸면 비움 |
| T20 | A12 맞춤점: 없는 measureId, 순서 역전, 501개 | 400 / `rev` 충돌 409 `SCORE_LINK_REV_CONFLICT` |
| T21 | A6과 A12 동시 실행(코루틴 2개, 시작 신호로 맞춤) | 교착 없이 둘 다 끝남, 최종 맞춤점이 새 layout에 있는 마디만 가리킴 |
| T22 | A8 free → 403 `TIER_UPGRADE_REQUIRED` / 유료 → 201, NOTES 노트·파일 생김, 악보 `noteFileId` 채워짐 / 업로드 실패 시 만든 노트도 없음 |
| T23 | 곡 삭제 → 링크만 사라지고 악보 남음 / 계정 삭제 → `storage_trash`에 악보 키 |
| T24 | 비로그인 A1~A12 | 401 |
| T25 | `/me` 사용량 `fileBytes` = NOTES + 악보 합 |

### 6.2 고칠 기존 테스트

- `DatabaseMigrationAndIntegrityTest.kt`: 표 목록에 `scores`·`score_links`, `V17 through V24` = 8, `>= 24`, RLS 켜짐 확인(기존 방식대로).
- `ArchitectureGuardrailTest.kt`: 새 라우트·서비스가 기존 규칙(트랜잭션 안 네트워크 호출 금지 등)에 걸리지 않는지 그대로 통과해야 한다(테스트 수정 없이).

### 6.3 완료 기준

- `./gradlew test` 전체 통과(명령·끝부분 출력 결과 파일에 기록), 위 T1~T25 전부 있음.
- 로컬 실제 Supabase 연결 확인은 하지 않는다(Fake 저장소). 실제 버킷 업로드 확인은 SC-4 로컬 실조작 때 함께 한다 — 결과 파일에 "미실행"으로 적는다.

## 7. 바꿀 파일 (이 목록 밖은 건드리지 않음)

| 파일 | 변경 |
| --- | --- |
| `src/main/resources/db/migration/V24__scores.sql` | 새 파일(§2) |
| `src/main/kotlin/ulevelp/db/Tables.kt` | `ScoresTable`, `ScoreLinksTable` |
| `src/main/kotlin/ulevelp/service/ScoreService.kt` | 새 파일(§5) |
| `src/main/kotlin/ulevelp/service/ScoreLayout.kt` | 새 파일: §3 검사·§3.4 이동(순수 함수, 단위 테스트 대상) |
| `src/main/kotlin/ulevelp/routes/ScoreRoutes.kt` | 새 파일(§4) |
| `src/main/kotlin/ulevelp/routes/SongRoutes.kt` | `route("/songs")` 안에 `registerSongScoreRoutes(scoreService)` 한 줄 + 인자 |
| `src/main/kotlin/ulevelp/routes/NoteWorkspaceRoutes.kt` | `receiveNoteFileUpload`의 multipart 읽기 부분만 공용 함수로 꺼냄(동작 같음, A1이 재사용) |
| `src/main/kotlin/ulevelp/service/TierService.kt` | `scoreBytesUsed`, `fileBytesUsed` 합산 |
| `src/main/kotlin/ulevelp/service/ProfileService.kt` | `deleteMe`에 악보 키 휴지통 |
| `src/main/kotlin/ulevelp/Main.kt` | `ScoreService` 생성·`registerScoreRoutes` 등록, `registerSongRoutes` 인자 |
| `src/test/kotlin/ulevelp/score/ScoreApiTest.kt`, `ScoreLayoutTest.kt` | 새 파일(§6.1, 순수 함수 단위) |
| `src/test/kotlin/ulevelp/db/DatabaseMigrationAndIntegrityTest.kt` | §6.2 |
| `개발산출물/결과/SC-2.md`, 진행 파일, 인수인계 메모 | 기록 |

파일 수가 3개를 넘고 스키마·API를 바꾸므로 이 명세 승인이 곧 "바꿀 파일 + 이유 + 검증 방법" 승인이다. 구현 중 목록 밖 파일이 필요하면 먼저 묻는다.

## 8. 하지 않는 것

- 프런트(`frontend/`)·`apiClient.ts` — SC-3·SC-4.
- 서버에서 PDF 열기·자르기(초안: 자르기는 브라우저 Web Worker).
- 악보 삭제·목록, 반복 기호, 내보내기 포함, 공유·커뮤니티 노출.
- 운영 DB 마이그레이션 적용·배포 — 머지 뒤 자동 CD(인수인계 메모 2026-12-09 자동 CD 줄)가 맡고, 배포 확인은 별도로 적는다.
