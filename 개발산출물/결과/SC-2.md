# SC-2 결과 — 악보 서버(DB V24 · API · Storage · 권한 · 테스트)

> 2026-12-09 / Windows / Claude 시니어. 명세: [SC-2_구현명세](../명세/SC-2_구현명세.md)(사용자 승인 2026-12-09). 브랜치 `step/SC-0`(PR #141 미머지라 이어서 사용).

## 사용자 결정 반영
- **S1 = free 차단**(명세의 대안). 악보 올리기(A1·A2)는 유료만: free는 403 `TIER_UPGRADE_REQUIRED`, `detail.feature = "scores"`. 이를 위해 `TierLimits.scores`(free `false`, 나머지 `true`)와 `/me` `limits.scores`를 추가했다(필드 추가뿐, 기존 필드 불변). **프런트(SC-3·SC-4)는 `limits.scores === false`일 때 PLAYER `SCORES` 탭을 클릭 불가·회색 처리**한다(사용자 답).
- 파일 총량은 NOTES 첨부 + 악보 합산(`fileBytesUsed`), `/me` `usage.fileBytes`에도 반영.
- 게이트는 만들 때(A1·A2, A8은 기존 `noteFiles` 검사)만 건다. 다운그레이드 뒤 이미 있는 악보의 조회·수정은 막지 않는다(기존 Q8 관례 "추가하려는 순간에만").

## 구현
- `V24__scores.sql`: `scores`·`score_links`, RLS·권한 회수, `set_updated_at` 트리거. Flyway 24개 적용 확인.
- `ScoreLayout.kt`(검사·마디 ID 이동 순수 함수), `ScoreService.kt`(업로드 3단계·보상 정리·잠금 순서 scores→links·A6 이동 한 트랜잭션), `ScoreRoutes.kt`(A1~A8 + `registerSongScoreRoutes` A9~A12, `SongRoutes.kt`의 기존 `route("/songs")` 안에서 호출).
- `NoteWorkspaceRoutes.kt`: multipart 읽기를 `receiveUploadMultipart`로 공용화(동작 동일, NOTES 첨부 테스트 통과).
- `ProfileService.deleteMe`: 악보 키를 `storage_trash`로. `TierService`: `scoreBytesUsed`·`requireScores`.

## 시작 전 확인한 것
- Exposed jsonb: `jsonb<JsonElement>("body", Json)`(`NoteDocsTable.body`)와 같은 방식으로 `layout`·`tempo`·`anchors` 정의, 저장·조회 테스트 통과.
- `FakeStorageClient`: 불리언 플래그(`failUpload`·`failDelete`·`failSign`·`failDownload`)와 훅(`onUploadStart`·`onUploadSuccess`)·`uploadDelayMs`로 실패를 주입한다. T6은 `onUploadSuccess`에서 총량을 채워 트랜잭션 B 실패를 만들었다.
- Ktor 3.5.2는 같은 파이프라인에 같은 플러그인을 두 번 설치하면 `DuplicatePluginException`을 던지므로(jar 확인), A9~A12를 기존 `/songs` 블록 안에서 등록했다. T24가 A9~A12 비로그인 401을 확인한다.

## 검증
- 명령: `./gradlew -Pkotlin.daemon.jvmargs=-Xmx3g -Pkotlin.incremental=false test`
- 끝부분: `BUILD SUCCESSFUL in 3m 57s` — 507 tests, PASSED 507, FAILED 0.
- 새 테스트: `ScoreApiTest`(T1~T25, 시나리오 묶음 포함 26건), `ScoreLayoutTest` 9건. T4는 S1 결정에 맞춰 "free 403 / 유료 NOTES+악보 합산 413"으로 바꿨다. T25는 `limits.scores` 확인 포함.
- 기존 테스트 수정(마이그레이션 개수 기대값만): `DatabaseMigrationAndIntegrityTest`(명세 §6.2), **`InstrumentPracticeSettingsTest` 70행 `1 → 2`**(명세 §7 목록 밖, V24 추가로 깨진 한 줄이라 고침).
- `ArchitectureGuardrailTest`: 수정 없이 통과.
- 미실행: 실제 Supabase 버킷 업로드·서명 주소 확인(Fake 저장소만 사용, SC-4 로컬 실조작 때), 운영 DB 마이그레이션·배포(머지 뒤 자동 CD).

## 환경 메모 (Windows)
- 기본 설정에서 `compileTestKotlin`이 Kotlin 데몬 메모리 부족·증분 캐시 손상으로 **조용히 실패하고 테스트가 "No tests found"로 나왔다**. `-Pkotlin.daemon.jvmargs=-Xmx3g -Pkotlin.incremental=false`로 돌리고, 캐시가 꼬이면 `./gradlew --stop` 후 `build/classes`·`build/kotlin` 삭제.

## PR #141 리뷰 후속 검증

- 연결 해제·재연결 뒤 이전 맞춤점 저장은 409 `SCORE_LINK_REV_CONFLICT`를 반환한다. `V24__scores.sql`에서 연결이 해제된 동안 곡별 마지막 `rev`를 보존한다. 회귀 테스트는 같은 `m1`을 가진 다른 악보와 원래 악보를 차례로 재연결하고, 실패한 저장이 링크를 바꾸지 않는지 확인한다.
- 제외한 쪽의 단·마디 좌표와 검토 표시는 보존하고, 연습 순서에서는 제외한다. 회귀 테스트는 제외 전 저장한 맞춤점·템포 변경점이 정리되고 이후 같은 마디에 대한 입력도 거절되는지 확인한다.
- 파일 총량을 채우는 NOTES 동시 복사에서 프로필 잠금 아래 기존 악보를 먼저 조회한다. T8은 두 업로드의 진행 순서를 제어해 첫 요청 201, 두 번째 요청 200, 같은 악보 ID 및 남는 객체 1개를 확인한다.
- 수정 전 `26c4b78`에서 `ScoreApiTest`를 실행해 위 세 결함을 재현했다. 결과는 각각 이전 요청이 저장됨, 제외 마디의 맞춤점이 제거되지 않음, 동시 복사 두 번째 요청 413이었다.
- 수정 후 격리된 작업트리의 PostgreSQL 16 테스트 환경에서 `./gradlew.bat -Pkotlin.daemon.jvmargs=-Xmx3g -Pkotlin.incremental=false test`를 실행해 509건 모두 통과했다. V24 적용, RLS 및 사용자 간 접근 분리도 포함한다. 실제 저장소 연동과 운영 배포는 미실행이다.

## 다음 단계로 넘기는 사실 (SC-3)
- 에러 코드: `SCORE_REV_CONFLICT`·`SCORE_LINK_REV_CONFLICT`(409, `detail.rev`), `SCORE_LAYOUT_INVALID`·`SCORE_TEMPO_INVALID`·`SCORE_ANCHORS_INVALID`(400), `SCORE_LAYOUT_TOO_LARGE`·`SCORE_FILE_TOO_LARGE`(413), `SCORE_ALREADY_EXISTS`(409, `detail.scoreId`), `SCORE_SOURCE_DRIVE`(422)·`SCORE_SOURCE_UNSUPPORTED`·`SCORE_SOURCE_NOT_DRIVE`(400), `INVALID_SCORE_FILE`(400), `SCORE_NOT_FOUND`·`SONG_NOT_FOUND`·`SCORE_LINK_NOT_FOUND`(404).
- ID 형식은 명세 그대로 `^[sm][0-9a-z]{1,15}$`(단·마디 공용 패턴). `review`·`nextId`·`hintDismissed` 외 알 수 없는 layout 필드는 그대로 저장된다.
- A6는 `moved`가 없어도 링크의 맞춤점·템포 변경점을 새 layout에 맞춰 정리한다(사라진 마디 항목 삭제·순서 위반 삭제).
