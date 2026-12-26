# YT 유튜브 재생목록 연결 진행

2026-12-26 · Mac · Codex 시니어 · `step/YT-1` · 기준 `main` `e53b65d6` · 4단계 전체 회귀 통과([결과](결과/YT-1.md))

## YT-1 입력과 결정

- [명세](명세/YT_구현명세.md) §0~§5, §9 및 [DCR-4b 결과](결과/DCR-4b.md)를 대조했다. 사용자 요청에 따라 미추적 원본은 그대로 보존했다(SHA-1 `5d09ddefc35d347776afcc7b78a5a70ff90beafa`). 원본의 미승인 표기와 V26 예정 번호는 아래 결정으로 대체한다.
- 2026-12-26 사용자 답변으로 Q1 실행·복귀 때 최소 2분 간격과 직접 확인, Q2 §5 서버 계약과 **V28**, Q3 자동 연동 공개 분류 연결 차단 및 동기화 중단, Q4 분류당 1개·사용자당 10개, Q5 원본에서 빠져도 앱 곡·기록 유지 확정. 앱 호출부는 YT-2에 남긴다.
- `gh api user`에서 choise-hun 확인. `gh pr view 184 --json state,baseRefName,mergeCommit,mergedAt`에서 [#184](https://github.com/choise-hun/doloop/pull/184) main 머지 확인 후 `git switch main`, `git pull --ff-only`, `git merge-base --is-ancestor e53b65d6 HEAD`, `git switch -c step/YT-1` 성공. 그 외 Git 게시 권한은 이번 세션에 없다.
- `git diff ad4d7f78 HEAD -- src` 기준 #176~184에서 V26 세션 최근 연습 시각, V27 악기 연습 기록·라우트와 관련 테스트가 추가됐다. SongService의 세션 DTO·시각 매핑 변경은 가져오기에 영향이 없고 기존 PlaylistImportService·YoutubePlaylistClient는 동일했다. 공개 시 프로필 잠금은 CommunityService.kt:298, 분류 소유권 복합 키는 V2__categories.sql에 있다.
- 공식 문서 재확인. [playlists.list](https://developers.google.com/youtube/data/reference/rest/v3/playlists/list)는 ID 50개까지 묶어 조회하고 읽을 수 없는 ID는 생략한다. [playlistItems.list](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list)는 공개·일부 공개 목록을 OAuth 없이 페이지당 50개까지 읽는다. 비공개는 인증 필요, 나중에 보기·시청 기록은 빈 목록이다. [할당량](https://developers.google.com/youtube/data/determine_quota_cost)은 두 호출 모두 페이지당 1 unit, 일반 API 기본 일 10,000 units다. [개발자 정책 III.E.4](https://developers.google.com/youtube/terms/developer-policies)는 비인증 데이터의 제한적 보관 및 30일 내 갱신·삭제를 요구한다. 실제 프로젝트 할당량과 개별 필드 해석은 미확인이다.

## 변경 파일과 동작

제품 Kotlin은 `src/main/kotlin/ulevelp/`, 테스트는 `src/test/kotlin/ulevelp/` 기준이다.

- `src/main/resources/db/migration/V28__playlist_links.sql` 신규. §5.2 두 표, 연결별 영상 PK, 사용자별 목록·분류 유일성, 소유자 복합 FK와 삭제 연쇄, 상태·ID·대기 수 CHECK, 조회·관찰 시각 인덱스, 갱신 트리거, RLS 및 PUBLIC·anon·authenticated 권한 회수.
- `db/Tables.kt`에 PlaylistLinksTable·PlaylistLinkItemsTable 및 ALL_TABLES 등록.
- `Main.kt`에 두 서비스·공통 시계 주입. `routes/SongRoutes.kt:134–181`에서 기존 import-playlist에 keepLinked(기본 false)를 추가하고 GET playlist-links, POST playlist-links/sync(linkId 선택, force 기본 false), DELETE playlist-links/{linkId}를 로그인·no-store 경로로 연결. 조회·확인 200, 해제 204.
- `service/YoutubePlaylistClient.kt`에 probe(메타데이터 1회), fetchItems(항목만 페이지 조회), PlaylistItems와 YoutubePlaylist.complete 추가. 미리보기는 항목을 요청하지 않고, 마지막 페이지를 다 읽기 전에 멈추면 false다.
- `service/PlaylistImportService.kt:77,159`에서 상한 500→2000. skippedLimit에 미조회분을 계속 포함하고 notRead와 link를 추가했다. 연결할 때 불완전·초과 목록을 거부하고 분류·연결·곡·처리 기록을 한 트랜잭션으로 저장한다. 수동 가져오기의 기존 공개본 갱신은 유지한다. 공통 applyPlaylist는 목록 안 중복과 사용자 보유 곡을 구분하고 한도·사용 가능 여부를 적용한다. 기존 곡은 실제 추가된 분류 연결만 linked로 센다. 새 UUID의 곡·분류·활성 노션 song/upsert는 묶어서 삽입하고 video_titles는 사용자 입력 없이 기존 값 보존 방식으로 저장한다.
- `service/PlaylistLinkService.kt:48,72,125,160,192` 신규. DTO와 조회·해제, 최초 상태 및 소유자 확인, 프로필 잠금과 claim_id 재검사, 공개 시 shared·요청 무효화, 해제 후 즉시 한 번 재확인, 자동 120초·강제 30초 간격, 항목 수 변경·24시간·재시도·한도 회복 시 전체 조회. YouTube I/O는 트랜잭션 밖이다. 마지막 시작이 오래된 순서로 처리하고 25초 예산에서 미착수분을 풀며 자체 시간 초과와 외부 취소를 구분한다. 성공별로 즉시 반영하고 실패 시 이전 기록·대기 수·완료 시각을 보존한다. 누락 ID는 not_found, 초과는 too_large, 기타 실패는 error다. 기존 기록은 last_seen_at·misses만 갱신하고 누락돼도 지우지 않는다. 한도 초과분과 볼 수 없는 새 영상은 미기록이다. 연결 해제는 곡·분류를 유지한다.
- 새 오류 문자열은 400 PLAYLIST_TOO_LARGE ‘끝까지 읽은 2000개 이하의 재생목록만 연결할 수 있습니다.’, 409 CATEGORY_AUTO_SHARED ‘자동 연동으로 공개 중인 분류에는 연결할 수 없습니다.’, PLAYLIST_ALREADY_LINKED ‘이미 연결된 재생목록입니다.’, CATEGORY_ALREADY_LINKED ‘이미 재생목록이 연결된 분류입니다.’, 403 PLAYLIST_LINK_LIMIT_EXCEEDED ‘재생목록은 최대 10개까지 연결할 수 있습니다.’, 404 NOT_FOUND ‘재생목록 연결을 찾을 수 없습니다.’다. API 키가 없으면 가져오기는 기존 503, 동기화는 200과 error다.
- `support/ApiTestSupport.kt`에 시계·모의 응답 기록·호출 중 개입 지점 추가. `song/PlaylistLinkApiTest.kt` 신규로 T1~14·T17~25와 인증·삭제 연쇄·노션 대기열을 검사한다. T1·3·4·17은 강제 조회 횟수와 응답 영상 ID까지 검사한다. `song/PlaylistImportApiTest.kt`에 P1 상한·P6 notRead 및 T15, `song/YoutubeDataPlaylistClientTest.kt`에 T16·완료 여부를 추가했다.
- `db/DatabaseMigrationAndIntegrityTest.kt`에서 기대 표·버전과 V16/21/24 이후 실행 수 12/7/4, `practicesettings/InstrumentPracticeSettingsTest.kt`에서 V22 이후 실행 수 6으로 조정했다. V28을 추가하면 이전 고정값이 실패하기 때문이다.
- 문서는 이 진행 파일과 [인수인계 메모](인수인계_메모.md)만 변경했다.

## 타깃 검증

- Mac JDK 21, 프로젝트 Gradle, Docker 격리 PostgreSQL 16, Ktor testApplication, 가짜 YouTube 및 로컬 HTTP 응답. RemoteBuild의 backend는 전체 테스트를 실행하므로 이번 타깃 제한에 맞춰 로컬 Gradle 필터를 사용했다.
- 구현 전 P1 상한 단언 실패 확인(`/tmp/yt1-red.log`, 기대 2000·실제 500). 초기 컴파일에서 Exposed orderBy 인자 오류를 수정했다. 첫 실행 T15는 행별 DB 호출로 60초 초과(`/tmp/yt1-first.log`). 새 곡 묶음 처리 뒤 동일 T15가 2.005초에 통과했다(`/tmp/yt1-batch.log`). 시간 제한·기대 등록 수는 그대로다.
- 빌드 산출물 `build/libs/ulevelp-server-0.1.0.jar` SHA-256 `548dc71d2b8da3d08bfdd54891f03f59decd938b70d04d4c8f21ecbea8465732`. JAR 무결성·PlaylistLinkService.class·V28 원본 일치, build/distributions의 ZIP·TAR 내부 JAR 바이트 일치 확인.
- 최종 실행 명령은 아래와 같다. `/tmp/yt1-final.log` 및 `build/test-results/test/TEST-*.xml` 기준 종료 0, BUILD SUCCESSFUL 5분 7초, **163 통과·실패 0·오류 0·건너뜀 0**. PlaylistImportApiTest 7, PlaylistLinkApiTest 10, YoutubeDataPlaylistClientTest 4, community 126, DatabaseMigrationAndIntegrityTest 13, InstrumentPracticeSettingsTest 3. XML에 §5.6 T1~T25 모두 포함, T15 최종 1.833초. T22는 750ms로 예산을 주입해 검증했다. `git diff --check` 통과.

```sh
export JAVA_HOME=$(/usr/libexec/java_home -v 21); ./gradlew -Pkotlin.incremental=false cleanTest assemble test --tests 'ulevelp.song.Playlist*' --tests 'ulevelp.song.YoutubeDataPlaylistClientTest' --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest' --tests 'ulevelp.practicesettings.InstrumentPracticeSettingsTest' --tests 'ulevelp.community.*'
```

## 다음 행동

- 2026-12-26 Mac Claude 주니어 4단계: 검토(수정 없음), 전체 회귀 Node 677·Kotlin 534·E2E 1,813 통과. 상세는 [결과](결과/YT-1.md). [PR #185](https://github.com/choise-hun/doloop/pull/185) CI 6개 통과·리뷰 지적 0건. 명세 원본은 내용 변경 없이 커밋.
- 다음: 사용자 PR 머지 → `YT-2` 화면 시안·화면계약 확정(명세 §6) 뒤 구현. 머지는 사용자 담당이다.
- 실제 YouTube 계정의 항목 수 반영 지연·운영 할당량·실제 노션 전송·운영 DB 미검증. YT-2 화면과 YT-3 값 구분·만료 작업은 미구현이다. 확인 사이에 자동 공개를 켰다 꺼서 서버가 관찰하지 못한 경우에는 §5.3대로 비공개 상태에서 반영될 수 있다.
- YT-1 운영 배포일 미정. 배포 시 여기에 일자를 기록하고 **배포 후 21일 이내 YT-3 만료 처리 배포**를 확인한다. 기한을 못 지키면 명세 §4의 연결 중지·기록 정리 조건을 적용해야 한다. 이번 세션에는 실행하지 않았다.
