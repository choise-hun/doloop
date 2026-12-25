# DC-S · 마디 구간 목록과 프리셋별 대기 저장

2026-12-25 · 기준 main `28665fd4` · **상세 계약 승인 (2026-12-25)**
[DC §5.2](DC_구현명세.md#52-시안에는-있지만-데이터가-없는-것) Q4에서 서버 저장은 확정됐다. 아래 저장 단위·제한·삭제·경합 처리는 사용자가 승인했다. DC-3 화면, 임시 마디 A·B, 영상 초 단위 A·B의 기존 의미, 자동 저장, 공개·공유 계약은 변경하지 않는다.

## 1. 결정과 근거

| 전제 | 확인한 동작과 근거 | 제안 |
|---|---|---|
| P1 | 시안은 이름과 양 끝 마디를 포함한 순서를 보인다. 새 구간 버튼은 예시 동작이다. `개발산출물/명세/DC_시안.html:658,798,1163` | 곡과 악보의 연결별로 저장한다. 같은 악보를 연결한 다른 곡과 공유하지 않는다. 순서는 저장 배열 그대로다. |
| P2 | 곡당 연결 하나에 맞춤점과 버전이 있다. 교체하면 맞춤점을 비우고 해제 후 재연결해도 버전을 재사용하지 않는다. `src/main/resources/db/migration/V24__scores.sql:23-40`, `service/ScoreService.kt:408-453` | 연결에 목록을 추가하고 맞춤점과 버전을 공유한다. **악보 교체·연결 해제 시 그 연결의 목록도 삭제**한다. |
| P3 | 마디 순서와 ID 이동표가 있고 레이아웃 저장은 여러 연결을 잠근다. `service/ScoreLayout.kt:24-30,195-216`, `service/ScoreService.kt:334-378` | 표시 번호 대신 양 끝 ID를 저장한다. 이동이 불가능한 구간은 제거하고 건수를 반환한다. |
| P4 | 대기는 0/3초다. 저장과 덮어쓰기에서 대기를 보내지 않고 선택 때 A·B와 속도를 복원한다. `frontend/src/pages/PracticePage.tsx:1198-1204,1232-1260,2966-2970`, `service/SongService.kt:63-88` | 초 단위 정수 `waitSec`를 추가한다. 기존 행은 0초, 갱신 시 생략은 보존이다. |
| P5 | 프리셋은 곡·이름으로 병합하며 테이크 완료 처리도 같은 행을 갱신한다. `routes/SongRoutes.kt:330-388`, `service/SongService.kt:799-893`, `service/TakeService.kt:640-641` | 대기는 명시한 값으로 교체한다. 테이크 완료 상태 변경으로 대기가 바뀌지 않는다. |

Kotlin 상대 경로는 `src/main/kotlin/ulevelp/` 기준이다. §2.1과 §3의 상대 경로는 `/api/v1/songs/{songId}` 아래에서 기존 Bearer 인증을 거친다(`Main.kt:377-382`, `routes/SongRoutes.kt:33-40`). 경로 ID는 UUID다. JSON 요청·응답, 성공과 오류 모두 `Cache-Control: no-store`다. 아래에서 선택·nullable로 표시한 경우 외에는 필수이고 null을 허용하지 않는다.

## 2. 마디 구간

### 2.1 읽기와 쓰기

기존 `GET /score`로 읽고 **신규 `PUT /score/sections`** 한 번으로 목록 전체를 교체한다. 항목별 추가·수정·삭제·정렬을 한 버전으로 처리한다. 기존 연결 생성·교체 요청에 목록을 섞지 않는다.

| 경로 | 요청 | 200 응답 |
|---|---|---|
| GET /score | 본문 없음 | `{link,score}`. 본인 곡이 미연결이면 둘 다 null. 연결됐지만 저장 전이면 `link.sections=[]` |
| PUT /score | 기존 `{scoreId:UUID}` | `{link,score}`. 최초·다른 악보는 빈 목록, 동일 악보 재연결은 목록과 버전 유지 |
| PUT /score/sections | `{scoreId:UUID,scoreRev:Int,rev:Int,sections:Section[]}` | `{link}`에 변경 후 전체 연결. 빈 배열은 전체 삭제. 누락은 오류 |
| PUT /score/anchors | 기존 `{rev:Int,anchors:Anchor[]}` | `{link}`에 저장된 목록도 포함. 맞춤점만 수정 |
| DELETE /score | 본문 없음 | 기존 `{ok:true}`. 연결 행과 함께 목록 삭제 |

- `ScoreLinkDto`는 `scoreId:UUID, anchors:Anchor[], rev:Int, updatedAt:ISO-8601 UTC 문자열, sections:Section[]`이다. `Anchor`는 `measureId:String, videoSec:Number`다. 모든 연결 반환 경로가 같은 변환을 쓴다. 근거는 `routes/ScoreRoutes.kt:155-190`, `service/ScoreService.kt:51-57,113-118,399-406,454-475`다.
- 기존 `ScoreDto`는 `id:UUID, title:String, mime:String, sizeBytes:Long, pageCount:Int?, status:cutting|ready, layout:object?, tempo:object, noteFileId:UUID?, rev:Int, createdAt:String, updatedAt:String` 그대로다(`service/ScoreService.kt:23-36`). `scoreRev`는 읽은 `score.rev`, `rev`는 `link.rev`다. 모두 1 이상 2147483647 이하 JSON 정수다. 목록만 저장하면 `score.rev`는 유지한다.
- 신규 PUT 본문은 UTF-8 128 KiB 이하로 제한한다. `receiveJsonObjectLimited`로 실제 바이트까지 확인한다(`api/JsonInput.kt:37-46`). 최상위와 항목의 미정의 키는 거절한다. 기존 경로의 파싱 규칙은 유지한다.

예를 들어 마디 순서가 m1, m2, m3이고 m2 한 마디만 저장할 때의 요청이다.

```json
{
  "scoreId": "9a718952-c906-4c8d-a7bd-c753708fa759",
  "scoreRev": 7,
  "rev": 4,
  "sections": [
    {"id":"a2a7ba2a-7ef2-4217-b858-d61a1bcdbed6","name":"솔로","startMeasureId":"m2","endMeasureId":"m2"}
  ]
}
```

### 2.2 Section 검증과 순서

| 필드 | 저장 규칙 |
|---|---|
| `id` | 클라이언트가 새 항목에 발급하는 UUID 문자열. 소문자 표준형으로 비교·반환한다. 목록 내 중복 금지. 이름 변경·정렬·마디 이동 때 유지한다. 권한 키로 사용하지 않는다. |
| `name` | 문자열 양 끝을 Kotlin trim 후 1~50 UTF-16 코드 단위. NUL·제어 문자 금지. 내부 공백과 대소문자를 보존하며 동일 이름 허용 |
| `startMeasureId`, `endMeasureId` | 현재 악보의 `ScoreLayout.Info.measureOrder`에 있는 문자열과 정확히 일치해야 한다. 제외·건너뛴 마디는 끝점으로 쓸 수 없다(`service/ScoreLayout.kt:96`). 시작 인덱스 ≤ 끝 인덱스. 양 끝 포함, 한 마디·겹침·같은 범위 허용 |

0~100개를 저장한다. 하나라도 잘못되면 전체 거절한다. 순환 기준은 배열 순서다. 현재 선택 ID는 저장하지 않는다. `곡 전체`·`지금 구간`은 클라이언트의 임시 선택지이며 서버가 자동 삽입하지 않는다. 시안 예시나 기존 A·B에서 초기 목록을 만들지 않는다. `cutting`에서도 기존 목록은 읽을 수 있다. 비어 있지 않은 목록 저장에는 `ready`와 layout이 모두 필요하다. 빈 배열 삭제는 버전 확인 후 상태와 무관하게 허용한다.

### 2.3 일관성과 악보 편집

1. `DatabaseFactory.dbQuery` 하나에서 인증 사용자 소유 곡 → 악보 → 연결 순으로 잠근다. 쓰기는 곡 FOR UPDATE, 현재 연결에서 확인한 악보 FOR SHARE, 연결 FOR UPDATE다. 조회도 일관된 한 시점의 연결·악보를 읽는다(동일 순서 공유 잠금). 연결 사전 조회에는 잠금을 걸지 않는다. 요청자가 보낸 악보 ID로 타인 악보를 조회하지 않는다.
2. 잠금 후 소유자·곡·연결을 다시 확인하고 현재 연결의 scoreId와 rev, 이어서 score.rev를 대조한다. 다음으로 상태와 범위를 검사한다. 목록 저장은 소유자·곡·악보·기대 rev 조건으로 sections만 바꾸고 링크 rev를 1 올린다(동일 본문도 동일 규칙). updatedAt은 기존 트리거가 갱신한다. 영향 행 수 1을 확인하고 같은 트랜잭션에서 응답을 만든다. 맞춤점과 목록의 동시 저장은 한쪽만 성공한다.
3. 기존 `PUT /api/v1/scores/{scoreId}/layout` 요청(`rev,layout`, 선택 `moved:[{from,to}],status`)은 그대로 둔다. 악보 잠금 후 songId 오름차순으로 연결을 잠그는 기존 흐름 안에서 모든 해당 연결을 처리한다. 각 끝점은 새 layout에 남으면 유지하고 사라졌으면 검증된 moved의 목적지로 옮긴다. 한쪽이라도 목적지가 없거나 순서가 역전되면 **그 항목 전체를 제거**한다. 같은 마디로 합쳐지면 한 마디로 유지한다. 중간 마디만 바뀌면 새 순서의 양 끝 사이를 사용한다.
4. 기존 200 `{score,relocated}`의 `relocated`는 정수 `anchorsMoved,anchorsDropped,tempoMoved,tempoDropped`에 `sectionsMoved,sectionsDropped`를 추가한다. 모든 연결 합계로, 이동 후 남은 항목과 제거된 항목을 각각 한 번만 센다. 변경 없으면 0이다. 맞춤점·목록 중 하나 이상 달라진 연결만 rev를 한 번 올린다. 기존 layout 오류·응답의 나머지 필드는 유지한다(`routes/ScoreRoutes.kt:109-124`, `service/ScoreService.kt:42-45`).
5. 연결 해제 후 같은 악보를 다시 연결해도 빈 목록과 이전보다 큰 rev로 시작한다. 삭제한 목록은 자동 복원하지 않는다. 곡·악보·사용자 삭제는 기존 FK cascade를 따른다. 단순 템포·제목 변경으로 목록을 지우지 않는다.

## 3. 프리셋별 대기

기존 `PUT /presets`를 확장한다. 대기는 반복 사이에 기다리는 초다. 녹음 예비 박이나 재생 속도와 독립이다.

| 입력 | 계약 |
|---|---|
| `name` | 필수 문자열. trim 후 1~50자. 기존 곡 내 같은 이름을 갱신 |
| `a`, `b` | 필수 JSON 숫자(초). a는 −10~86400, b는 0~86400. HALF_UP 소수 첫째 자리 반올림 후 a < b |
| `rate` | 선택 숫자 0.25~2.00. 생략·null은 1.00. HALF_UP 소수 둘째 자리 |
| `completed`, `merge` | 선택 boolean. 생략·null 기본값은 각각 false, true |
| **`waitSec`** | 선택 JSON 정수 0 또는 3. 명시적 null, 문자열, 실수 표기, boolean, 다른 정수는 거절. 내부 `UpsertPresetInput.waitSec:Int? = null`은 생략만 뜻한다. |

| 저장 상황 | a, b, completed | waitSec 생략 | waitSec 명시 |
|---|---|---|---|
| 신규 | 입력값 | 0 | 입력값 |
| 동일 이름, merge=true | min(a), max(b), 기존 OR 입력 | 기존값 | 입력값 |
| 동일 이름, merge=false | 입력값 | 기존값 | 입력값 |

rate는 항상 이번 요청의 해석값이다. 기존 ID·createdAt을 유지하고 갱신 시 updatedAt을 갱신한다. 예를 들어 3초가 저장된 행에 구버전이 merge=false로 저장해도 3초가 유지된다. 새 요청이 0을 보내면 merge=true여도 대기를 끈다.

- `SongPresetDto` 전 필드는 `id:UUID, songId:UUID, name:String, a:Number, b:Number, rate:Number, completed:Boolean, waitSec:Int, createdAt:String, updatedAt:String`이다. 시각은 ISO_INSTANT다. 0도 반드시 응답한다.
- 200 응답은 PUT /presets의 `{ok:true,preset}`, GET /presets의 `{presets:SongPresetDto[]}`(createdAt 오름차순), GET /api/v1/songs/{songId}의 `{song:SongDto,sessions:SongSessionDto[],takes:TakeDto[],presets:SongPresetDto[]}`에 동일하게 반영한다. GET 본문은 없다. 다른 DTO는 불변이다(`service/SongService.kt:107-112,317-366,882-893`). DELETE /presets/{presetId}는 본문 없이 행과 대기를 함께 지우고 200 `{ok:true}`를 반환한다.
- 같은 곡의 PUT은 소유 곡 행 FOR UPDATE 후 같은 이름의 기존 행을 잠그고 판정한다. 갱신·재조회·삭제는 소유자와 곡, 대상 ID를 함께 제한한다. 동일 이름의 소유자 불일치 행은 404로 중단한다. 삭제도 곡 잠금 순서를 따른다. 버전 없는 기존 upsert이므로 직렬화 순서에서 마지막 명시값이 남는다. 삭제 후 새 PUT은 새 ID를 만들 수 있다.
- 소비자 계약은 신규·병합·덮어쓰기 때 현재 0/3을 보내고 선택·순환 때 응답값으로 대기 상태와 재생 참조를 함께 교체하는 것이다. 이전 카운트다운은 취소한다. 구버전 서버에서 필드가 빠진 응답을 저장 성공의 증거로 삼지 않는다. 프런트 연동·표시 변경은 이번 서버 구현 범위 밖이다.

## 4. 오류·접근·재시도

기존 오류 형식은 `{ok:false,source:"server",status:Int,code:String,message:String,retryAfter:null}`이며 버전 충돌에는 `detail:{rev:Int}`를 추가한다. status는 HTTP 상태와 같다. 메시지는 설명용이고 판정은 code를 사용한다(`api/ApiError.kt:16-50,57-78`, `Main.kt:320-354`). 신규 PUT은 인증 → 경로 → 크기·JSON·필드 형식 → 소유권·연결 → 버전 → 상태·마디 순으로 검사한다.

| HTTP / code | 조건과 처리 |
|---|---|
| 401 UNAUTHORIZED | 토큰 누락·무효·만료. 인증 갱신 전 쓰기 중단 |
| 404 NOT_FOUND | 경로 UUID 형식 오류(`api/JsonInput.kt:229-237`), 타인·없는 곡의 GET 상세 또는 PUT 프리셋, 삭제할 프리셋 없음·곡 불일치. 기존 GET /presets는 유효 UUID의 타인·없는 곡에도 200 빈 배열 유지 |
| 400 INVALID_INPUT | 빈 본문·잘못된 JSON·객체 아님, 신규 PUT의 필수 키 누락·null·잘못된 scoreId/버전·미정의 최상위 키, 기존 프리셋 입력 오류와 잘못된 waitSec |
| 400 SCORE_ANCHORS_INVALID · SCORE_LAYOUT_INVALID / 413 REQUEST_TOO_LARGE · SCORE_LAYOUT_TOO_LARGE | 기존 맞춤점·layout 검증 오류와 크기 제한 유지. 연결 PUT 4096바이트, 맞춤점 PUT 65536바이트, layout 자체 512 KiB 한도 |
| 413 SCORE_SECTIONS_TOO_LARGE | 신규 PUT 본문 131072바이트 초과 |
| 400 SCORE_SECTIONS_INVALID | sections가 배열이 아님, 100개 초과, 항목 구조·키·이름·항목 UUID·중복·끝점·순서 위반. 항목 오류는 message에 배열 인덱스와 필드명을 제시 |
| 404 SONG_NOT_FOUND / SCORE_LINK_NOT_FOUND / SCORE_NOT_FOUND | 악보 경로에서 차례로 소유 곡 없음, 목록 PUT에 본인 연결 없음, 본인 악보 없음. 타인과 부재를 구별하지 않는다 |
| 409 SCORE_LINK_REV_CONFLICT | 현재 연결과 scoreId 또는 rev 불일치. detail.rev는 현재 연결 버전 |
| 409 SCORE_REV_CONFLICT | scoreRev 불일치. detail.rev는 현재 악보 버전 |
| 409 SCORE_NOT_READY | 비어 있지 않은 목록을 cutting 또는 layout 없는 악보에 저장. detail 없음 |
| 503 AUTH_UNAVAILABLE / DB_UNAVAILABLE | 인증 설정 또는 DB 미구성. 쓰기 성공으로 처리하지 않는다 |
| 500 INTERNAL_ERROR | 예상 밖 서버 오류. 내부 SQL·토큰·타인 정보 노출 금지 |

- 본인 전용이다. 사용자 ID는 인증 컨텍스트에서만 얻는다. 다른 앱·레거시 경로로 우회하거나 공유·공개·내보내기 응답에 신규 필드를 전파하지 않는다. 기존 인증·앱 경계와 DB 권한을 유지한다.
- 한 요청의 도메인 변경은 단일 트랜잭션이다. 외부 I/O를 넣지 않고 취소를 재전파한다. 커밋 전 오류·취소는 전부 롤백한다. 응답 유실 시 저장 여부가 불명확하므로 GET으로 재확인한다.
- 조회 중·빈 목록·성공·실패를 구분한다. 실패를 빈 목록으로 저장하지 않는다. 충돌 시 초안을 보존하고 연결과 악보를 다시 읽어 사용자가 재적용할 때만 저장한다. 곡·사용자·연결·요청 세대가 바뀌면 이전 성공과 실패를 모두 폐기한다. 목록 저장 뒤에는 반환된 link.rev를 다음 맞춤점 저장에도 사용한다.

## 5. DB 변경과 전환

Flyway 파일은 `src/main/resources/db/migration/V25__score_sections_and_preset_wait.sql`이다. 구현 직전 V24가 마지막 버전임을 확인했다. 기존 V9·V24를 수정하지 않는다.

| 기존 테이블 | 추가 열과 제약 | 기존 행 |
|---|---|---|
| `score_links` | `sections JSONB NOT NULL DEFAULT '[]'::jsonb`. CHECK로 배열이며 길이 0~100임을 보장한다. 비배열에는 CASE로 false를 반환한다. 항목과 타 행 layout 대조는 서비스가 담당한다. | 빈 배열. anchors·rev·updated_at 그대로 |
| `song_presets` | `wait_sec INTEGER NOT NULL DEFAULT 0 CHECK (wait_sec IN (0,3))` | 0. 이름·A/B·속도·완료·시각 그대로 |

`db/Tables.kt:161-175,287-302`의 두 매핑에 각각 정수와 기존 anchors 방식 JSONB를 반영한다. 기존 PK·FK·인덱스·트리거·RLS·REVOKE는 유지한다. 신규 테이블·인덱스·예시 데이터·일괄 UPDATE는 없다. 근거는 `V9__presets_and_practice_parts.sql:8-23`, `V24__scores.sql:23-55`다.

1. 격리 PostgreSQL에서 신규 설치와 V24 데이터 업그레이드를 확인한다. 운영 적용 전 복구 가능한 백업, 행 수와 기존 필드 비교 기준, ALTER 잠금 영향을 확인한다. 두 열과 제약은 한 마이그레이션에서 적용한다.
2. DB → 서버 전체 → 소비자 순서다. **구서버는 악보 교체·편집 때 sections를 정리하지 못한다.** 혼합 버전 동안 신규 목록 쓰기를 열지 않는다. 구클라이언트의 waitSec 생략은 신서버가 처리한다.
3. 마이그레이션 실패 시 트랜잭션 롤백과 Flyway 이력을 확인하고 배포를 중단한다. 신규 데이터 저장 후 장애가 나면 관련 쓰기(연결·layout 포함)를 중지하고 열과 데이터를 보존한 채 호환 서버로 수정 배포한다. 구서버로 즉시 쓰기를 재개하거나 열을 삭제하지 않는다. 복구 후 연결별 끝점과 대기 값 대조 뒤 쓰기를 재개한다.

## 6. 승인 후 구현 파일과 검증 기준

서버 변경 대상은 `routes/ScoreRoutes.kt`, `service/ScoreService.kt`, `service/ScoreLayout.kt`(검증·이동), `routes/SongRoutes.kt`, `service/SongService.kt`, `db/Tables.kt`와 §5 신규 SQL이다. 아래는 **검증 기준**이다. 경로는 `src/test/kotlin/ulevelp/` 기준이다.

| 대상 | 통과 조건 |
|---|---|
| `score/ScoreApiTest.kt` | 미연결 null → 연결 [] → 한 마디·겹침·동명 저장 → 재조회·정렬·수정·부분 제거 → [] 삭제. 모든 link 응답에서 순서·ID·양 끝·버전·no-store를 단언한다. 동일 악보 재연결은 보존, 교체·해제 후 재연결은 초기화하며 오래된 PUT은 실패한다. |
| `score/ScoreLayoutTest.kt`, ScoreApiTest | 100/101개, 이름 0/1/50/51, UUID 대소문자 중복, 없는 마디·역순·null·잘못된 키, 본문 131072/131073바이트(Content-Length 유무), cutting 상태를 검사한다. §4 오류와 DB 무변경을 함께 확인한다. |
| 같은 악보를 두 곡에 연결 | 한 곡에 저장해도 다른 목록은 불변이다. 나누기·합치기·삭제·순서 역전에서 ID 유지, 이동표 적용, 한 마디 축소, 제거 합계와 순서를 검증한다. 맞춤점도 바뀌면 링크당 rev +1, 미변경은 +0이다. 템포와 맞춤점의 기존 이동 결과도 확인한다. |
| 별도 DB 연결에서 경합·취소 | 같은 rev의 두 PUT 또는 목록과 맞춤점은 200 하나와 409 하나다. layout 선행 시 링크가 그대로여도 옛 scoreRev는 409다. 교체·해제와 경합해도 다른 악보로 목록이 넘어가지 않는다. 중간 실패·커밋 전 취소 시 전체 연결과 악보가 원상태다. |
| `song/SongPresetAndPartApiTest.kt` | 신규·merge 양쪽 × 생략/0/3 조합, 서로 다른 두 프리셋, 목록·상세·저장 응답 일치, 명시적 0 복원, 테이크 완료 후 보존, 삭제·재생성, 동일 이름 동시 저장 시 한 행을 확인한다. null·"3"·3.0·true·−1·1·4는 400이며 기존 행은 불변이다. |
| 양쪽 API 권한 | 무인증 401, A↔B 곡·악보·프리셋 ID 교차 및 같은 사용자 다른 곡 ID 혼용을 확인한다. §4의 404/빈 배열 계약과 소유자 재조회 불변, 공유 응답 미노출을 단언한다. |
| `db/DatabaseMigrationAndIntegrityTest.kt:125,151,183-185`, `practicesettings/InstrumentPracticeSettingsTest.kt:70` | V25 기준 기존 구간별 실행 수 9·4·3과 최종 버전 25, V24→25 한 건, 재실행 0건. 기존 열·시각·권한 보존, 기본값, 직접 SQL로 null·비배열·101개·대기 2 거절, 부모 삭제 cascade를 확인한다. |
| 후속 소비자 연동 시 | 3초와 0초를 번갈아 선택·순환하고 재접속해도 저장값이 복원된다. 이전 카운트다운·지연 응답이 새 선택을 바꾸지 않는다. 저장 실패·충돌 후 초안과 서버 상태를 구분한다. |

서버 단계의 완료 증거는 앞 일곱 행의 타깃 검증과 표준 빌드 결과다. 마지막 행은 실제 소비자 연동 시 별도로 확인한다. 실행 결과는 [진행 파일](../진행_DC_녹음콘솔이식.md)에 기록한다.
