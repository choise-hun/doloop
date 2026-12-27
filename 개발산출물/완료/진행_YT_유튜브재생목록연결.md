# YT 유튜브 재생목록 연결 진행

> **완료 2026-12-27** — 마지막 구현 PR [#190](https://github.com/choise-hun/doloop/pull/190). 첫 정기 cron 200·`links` 확인([결과/YT-4](../결과/YT-4.md)). 남은 확인은 [계획 §4](../../계획/상용_서비스_계획.md#4-유지보수외부-확인-대기-목록).

2026-12-26 · Mac · Codex 시니어 · `step/YT-1` · 기준 `main` `e53b65d6` · 4단계 전체 회귀 통과([결과](../결과/YT-1.md))

## YT-1 입력과 결정

- [명세](../명세/YT_구현명세.md) §0~§5, §9 및 [DCR-4b 결과](../결과/DCR-4b.md)를 대조했다. 사용자 요청에 따라 미추적 원본은 그대로 보존했다(SHA-1 `5d09ddefc35d347776afcc7b78a5a70ff90beafa`). 원본의 미승인 표기와 V26 예정 번호는 아래 결정으로 대체한다.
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
- 문서는 이 진행 파일과 [인수인계 메모](../인수인계_메모.md)만 변경했다.

## 타깃 검증

- Mac JDK 21, 프로젝트 Gradle, Docker 격리 PostgreSQL 16, Ktor testApplication, 가짜 YouTube 및 로컬 HTTP 응답. RemoteBuild의 backend는 전체 테스트를 실행하므로 이번 타깃 제한에 맞춰 로컬 Gradle 필터를 사용했다.
- 구현 전 P1 상한 단언 실패 확인(`/tmp/yt1-red.log`, 기대 2000·실제 500). 초기 컴파일에서 Exposed orderBy 인자 오류를 수정했다. 첫 실행 T15는 행별 DB 호출로 60초 초과(`/tmp/yt1-first.log`). 새 곡 묶음 처리 뒤 동일 T15가 2.005초에 통과했다(`/tmp/yt1-batch.log`). 시간 제한·기대 등록 수는 그대로다.
- 빌드 산출물 `build/libs/ulevelp-server-0.1.0.jar` SHA-256 `548dc71d2b8da3d08bfdd54891f03f59decd938b70d04d4c8f21ecbea8465732`. JAR 무결성·PlaylistLinkService.class·V28 원본 일치, build/distributions의 ZIP·TAR 내부 JAR 바이트 일치 확인.
- 최종 실행 명령은 아래와 같다. `/tmp/yt1-final.log` 및 `build/test-results/test/TEST-*.xml` 기준 종료 0, BUILD SUCCESSFUL 5분 7초, **163 통과·실패 0·오류 0·건너뜀 0**. PlaylistImportApiTest 7, PlaylistLinkApiTest 10, YoutubeDataPlaylistClientTest 4, community 126, DatabaseMigrationAndIntegrityTest 13, InstrumentPracticeSettingsTest 3. XML에 §5.6 T1~T25 모두 포함, T15 최종 1.833초. T22는 750ms로 예산을 주입해 검증했다. `git diff --check` 통과.

```sh
export JAVA_HOME=$(/usr/libexec/java_home -v 21); ./gradlew -Pkotlin.incremental=false cleanTest assemble test --tests 'ulevelp.song.Playlist*' --tests 'ulevelp.song.YoutubeDataPlaylistClientTest' --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest' --tests 'ulevelp.practicesettings.InstrumentPracticeSettingsTest' --tests 'ulevelp.community.*'
```

## YT-1 종료 시점

- 2026-12-26 Mac Claude 주니어 4단계: 검토(수정 없음), 전체 회귀 Node 677·Kotlin 534·E2E 1,813 통과. 상세는 [결과](../결과/YT-1.md). [PR #185](https://github.com/choise-hun/doloop/pull/185) CI 6개 통과·리뷰 지적 0건. 명세 원본은 내용 변경 없이 커밋.
- PR #185 머지 확인은 아래 YT-2 기록 참조.
- 실제 YouTube 계정의 항목 수 반영 지연·운영 할당량·실제 노션 전송·운영 DB 미검증. YT-2 화면과 YT-3 값 구분·만료 작업은 미구현이다. 확인 사이에 자동 공개를 켰다 꺼서 서버가 관찰하지 못한 경우에는 §5.3대로 비공개 상태에서 반영될 수 있다.
- YT-1 운영 배포일 미정. 배포 시 여기에 일자를 기록하고 **배포 후 21일 이내 YT-3 만료 처리 배포**를 확인한다. 기한을 못 지키면 명세 §4의 연결 중지·기록 정리 조건을 적용해야 한다. 이번 세션에는 실행하지 않았다.

## YT-2 시안 검토 · 2026-12-26 Mac 시니어

- 사용자 지정 선행 절차 완료. 작업 전 `step/YT-1` 깨끗함. `gh api user` choise-hun, `gh pr view 185 --json state,mergedAt,baseRefName,mergeCommit` main MERGED(03:20:32 UTC). `git switch main` → `git pull --ff-only`(e53b65d6 → 78758615) → `git merge-base --is-ancestor 78758615525a7160e32a2ea01b6fd516bb7d9d36 HEAD` → `git switch -c step/YT-2` 성공. 게시 없음.
- 인수인계 §2와 루트 진행 파일 3건 대조. CD에는 PracticePage 언급이 없고 DC의 수정 기록은 완료한 DC-3a·3b 등 과거 작업이다. 열린 PR 없음. 문서상 동시 수정 없음. 구현 전 다시 확인한다.
- [YouTube 공식 도움말 Android](https://support.google.com/youtube/answer/3127309?co=GENIE.Platform%3DAndroid&hl=ko)와 [iOS](https://support.google.com/youtube/answer/3127309?co=GENIE.Platform%3DiOS&hl=ko) 확인. 소유자가 프로필 사진 → 재생목록 → 모두 보기 → 대상 → 수정 → 공개 범위 → 일부 공개 → 저장. PC의 Studio 경로와 링크 소지자의 열람·재공유 가능성도 반영했다. 실제 계정 설정 변경 없음.
- [HTML 시안](../명세/YT-2_시안.html) 01 기존 가져오기 선택·안내·오류, 02 분류 상태 6종·메뉴·해제, 03 공개 전 안내, 04 한도와 미조회 수 분리, 05 검색 위치 A/B. 새 탭 동작은 시안에서 모의 처리한다. 근거는 명세 §1·§2.2·§3.4·§5.4·§6, frontend/src 기준 components/community/PlaylistImportModal.tsx:189–356, pages/HomePage.tsx:919, pages/PracticePage.tsx:3314–3392,3872, components/community/MySharesPanel.tsx:105–122,196–227, components/layout/GlobalSearch.tsx:223–245.
- 사용자 답변 “확정”으로 01~04 배치·문구와 05 추천 A안 확정. 기본 해제, 찾지 못하면 안내 펼침, 폴더 머리 ⋯ 및 비정상 상태만 표시, 공개·자동 연동 켜기와 해제 전 확인, 한도·미조회 분리. 검색어가 있으면 앱 결과와 무관하게 입력 아래 외부 링크를 둔다. B는 비교용이다.
- [화면계약](../명세/화면계약_유튜브재생목록연결.md) §1~6 작성. 승인된 HTML은 원형 유지. 서버 응답상 간격 내 200은 전체 확인 증거가 아니며 linked만 늘면 새 곡 알림 없이 갱신한다. 문서 상대 링크·근거 ID·UTF-8/LF·공백 및 git 범위 확인. 제품·테스트·서버 변경, 빌드·회귀·배포, YT-3·4 미실행.

## 다음 행동 — YT-2 시니어 구현

- 같은 Mac `step/YT-2`의 미커밋 시안·계약·진행 기록을 보존한다. #185 머지와 main 동기화는 완료했다. 현 브랜치·변경과 활성 진행 파일의 PracticePage.tsx 충돌을 재확인한다.
- 화면계약 §6에 따라 배치 spec 실패 확인 → 승인 화면 및 YT-1 호출 구현 → 타깃 테스트·웹 빌드 산출물·로컬 조작과 캡처 검토 → 진행 기록·주니어 4단계 인계. 전체 회귀·커밋·push·PR·CI·결과 파일은 주니어 범위다. 서버 계약 변경·배포·YT-3·4 제외.

## YT-2 시니어 구현 · 2026-12-26 Mac

- 사용자 지시로 위 다음 행동을 실행했다. 시작과 종료 모두 `step/YT-2`, HEAD `78758615525a7160e32a2ea01b6fd516bb7d9d36`. 기존 진행 기록에 이어 썼고 미추적 시안·화면계약은 그대로다. 인수인계의 YT-1 머지 대기 표시는 위 머지 확인 기록으로 대체한다. 활성 CD·DC·YT 기록, `git worktree list`, `gh pr list --state open`(0건), `lsof` 및 편집 직전 PracticePage.tsx SHA-1 `420fed8b2b86c9ecb73e5095502e4074a94f0895` 재확인. 동시 변경 징후 없음.
- 입력은 [구현명세 §5.4·6](../명세/YT_구현명세.md), [시안 01~04·05 A](../명세/YT-2_시안.html), [화면계약 §1~6](../명세/화면계약_유튜브재생목록연결.md). 서버 SongRoutes.kt:134–181, PlaylistLinkService.kt:22–30,192–198과 대조. 소스는 아래 frontend/src 기준 15개, 테스트는 4개다. 서버·DB·의존성 변경 없음.

### 파일별 변경과 문자열

- `lib/apiClient.ts` PlaylistLinkDto 및 결과 link·notRead, 기존 분류/새 분류 두 요청에 keepLinked 전달. 로그인 GET playlist-links, POST sync(자동 {}, 직접 linkId·force:true), DELETE ID와 200/204·AbortSignal 처리. links 배열이 아닌 응답은 Invalid playlist links / Invalid playlist sync 오류로 처리한다. `lib/community.mts` CATEGORY_AUTO_SHARED, PLAYLIST_ALREADY_LINKED, CATEGORY_ALREADY_LINKED, PLAYLIST_LINK_LIMIT_EXCEEDED, PLAYLIST_TOO_LARGE 개별 매핑.
- `components/community/PlaylistImportModal.tsx` URL마다 체크 해제, 단일 곡의 분류 변경 여부와 체크 분리, 미제출 변경 폐기 확인, 계정 변경·닫기·재개방 뒤 응답 및 busy 해제 차단, 입력·오류·완료 초점. 자동 가져오기·한도와 일부 공개 방법 독립 펼침, Free 문구 이동, 404 자동 펼침. 결과 본문 전환, 연결 성공만 표기, 0곡 포함, skippedLimit에서 notRead 제외 후 양수일 때만 미조회 행. 단일 곡·취소·제출 순서, 완료 시 닫기만 표시. HOME 기존 분류 갱신 유지.
- `components/community/usePlaylistDismiss.ts` 신규. 같은 URL의 뒤로가기와 Esc를 현재 확인·메뉴·창에서 처리하고 분류 선택기 Esc는 그대로 둔다. 닫힘 이력 정리 후 단일 곡을 연다. `components/community/MySharesPanel.tsx` 기존 권한·이름 검사 후 공개/자동 연동을 켤 때만 선조회. 실패·취소 시 쓰기 0, 제목과 스위치 보존, 연결되면 행 아래 두 결과를 알리고 확정 후 해당 요청만 수행한다. 취소 시 스위치, 이름 요구 시 기존 입력으로 복귀. 한글 받침에 따라 을/를을 선택한다. `components/community/Community.module.css` 행 정렬, 경고, 체크·안내 44px, 짧은 창 스크롤, 버튼 곡률·강조·포커스, 결과 수치 오른쪽 정렬.
- `pages/PracticePage.tsx`, `pages/PracticePage.module.css` 소유 분류만 매칭, EDIT 옆 관리와 선택기 아래 상태 배치, 가져온 뒤 조용한 갱신 및 연결 재조회. 목록 응답에 세션 세대 검사, 조용한 조회 실패 시 기존 곡·참조 목록 유지. `components/practice/usePlaylistLinks.tsx`, `components/practice/PlaylistLinks.module.css` 신규. 첫 성공 뒤 GET·sync와 visible 복귀 확인, sync 전체 links 우선, 변경분이 있으면 목록 재조회, 새 곡만 알림. 6개 상태, 직접 확인과 중복 차단, 키보드 메뉴·짧은 창 위쪽 배치, 해제 확인·취소·204, 404 재조회, 요청 중단·세션·연결·선택 분류 검사. `components/layout/GlobalSearch.tsx`, `components/layout/NavPopover.module.css` 공백 제거한 입력이 있을 때 앱 결과 위에 44px 링크. 두 외부 링크 모두 값만 encodeURIComponent, 새 탭·noopener noreferrer, 클릭 전 전송 없음.
- `lib/i18n/ko.mts`, `lib/i18n/en.mts`, `lib/i18n/ja.mts` 동일 키 3개 언어. 기존 단문 playlist.done 제거, notFound 주소·공개 범위 안내 변경. **문자열 전수 범위**는 각 사전 playlist.keep부터 playlist.auto까지다. keep/limits/timing/conditions(앱 종료 중 미확인 포함), help/mobile/desktop/privacy/later, err.notFound/autoShared/duplicate/occupied/max/large, total/connected/existing/unavailable/skipped/unread, manage/check/checking/checked/external/search/removing/unlink/ask/consequence/removed/missing/failed/added, limit/shared/notFound/tooLarge/error, publishAsk/publishAskVowel/autoAsk/warning/publish/auto. 기본 문구는 화면계약 §4와 시안, 처리 중·요청 종료·실패·해제 후 안내 포함. 기존 취소·닫기·폐기 문구 재사용.
- `test/e2e/layout/playlist-links.spec.js` 신규 19건. `test/e2e/community.spec.js` CM-6 요청 false와 0 미조회 시 결과 세 행·순서 검증. `test/e2e/support/community-fixtures.js` 결과 필드, `test/e2e/support/mock-app.js` 미연결 GET·sync 기본 응답 추가.

### 실행 결과와 화면 검토

- 배치 먼저 `npx playwright test layout/playlist-links -g 390` 종료 1, 기존 미리보기 표시 후 #playlistKeepLinked 없음 확인(`/tmp/yt2-red.log`). 첫 구현 G9a 곡률 혼용·CM-8 단일 곡 이동, 공유 초점과 409 복구, 다국어 키/변수·동적 참조, DR-6 불필요한 20px 선언을 수정했다. 검증 기준 변경·skip 없음.
- RemoteBuild verify는 Node 전체를 포함하므로 이번 제한에 따라 Mac 로컬 표준 웹 빌드와 명시 필터만 사용했다. 아래 최종 3개 명령 종료 0. 각각 `/tmp/yt2-build-final.log`, `/tmp/yt2-node-final.log`, `/tmp/yt2-e2e-final.log`. Node **34/34**, Chromium **42/42**, 실패·건너뜀 0. Vite CJS·config.js·500kB 초과 청크 경고. dist/index.html 참조와 실파일, 번들 내 신규 UI 식별자 확인. index-CWuBLb5q.js SHA-256 `145903466071fe9bcc05e53aa8374258be970deb74f3cdcfe47b6801f769b1a6`, index-ilUbW-1K.css `ecfe2a1e746e0bf2364ce23a80a8d5e39869e202f85008a5f7b218ab3d413e37`.

```sh
npm run build >/tmp/yt2-build-final.log 2>&1
node --test test/i18n.test.js test/m223_community.test.js test/design_rules.test.js >/tmp/yt2-node-final.log 2>&1
LAYOUT_SHOTS=1 npx playwright test layout/playlist-links layout/profile.spec.js community.spec.js global-nav.spec.js home-states.spec.js -g 'YT-2|PF3-| CM-(6|7|8|11)\b|WF-1|UR2S-|CMR2-15|G04 가져오기' --fully-parallel --workers=4 >/tmp/yt2-e2e-final.log 2>&1
```

- 로컬 server.js가 제공한 dist를 Playwright Chromium에서 실제 클릭·키 입력으로 확인했다. 앱 API·계정·외부 이동은 모의 응답이다. 390·768·1150·1280px 공통 검사와 01~05, 390×420 다크·404, 768×360 메뉴, 한도 20−12=8, 0곡·중복 제출·늦은 응답, 취소·뒤로가기·하위 Esc, linked만 증가·실패 보존, 6종 상태·간격 내 200·404, A→B 및 해제 후 응답, 공유 취소·실패와 두 확정, 검색 공백·한글·특수문자·결과 있음/없음/부분 실패·새 탭 검사. 별도 `node /tmp/yt2-local.cjs` 종료 0(`/tmp/yt2-local.log`). 390px Pro PLAYER에서 기존 재즈 선택·체크·제출·닫기·폴더 선택·목록 외부 열기 조작. Free 안내와 영상 없는 단일 곡 버튼 없음, cat-1·keepLinked:true 1회, 클릭한 뒤 PL1 외부 요청 1회, pageerror 0.
- [시안·로컬 같은 폭 대조판](../../test-results/layout-shots/yt2-review.html)과 `test-results/layout-shots/yt2-{폭}-{01,02,02-confirm,03,04,05}[-ref].png` 및 404·dark·short·pro는 Mac 로컬 증거이며 Git 제외다. `node /tmp/yt2-review.cjs`로 시안 캡처와 비교판 생성, 이미지 52개 누락 0. 구현자 육안 검토에서 폴더 EDIT 옆 ⋯와 메뉴, 선택기 아래 사유·해제, 공개 행 아래 두 문장, 결과 숫자 열, 검색 입력 바로 아래 링크 확인. 시안은 검토용 모음, 제품은 기존 창·분류 기본값과 실제 화면 맥락을 유지하고 테스트 데이터가 다르다. 짧은 창의 긴 안내는 본문 스크롤로 제출까지 도달한다. 미리보기 후 연결 3회, 폴더 확인 2회·해제 3회, 공개 확정 2회. Q1~Q13·F1~F5 사용자 판정 대기, 자체 채점하지 않았다.
- 미실행 범위는 실계정 YouTube·실서버·실기기·전체 회귀·Git 게시·CI·배포·YT-3·4. YT-1 서버 선행 필요. 서버 확인 사이 공개 경합과 운영 기한은 위 YT-1 제한을 따른다.

## 다음 행동 — YT-2 주니어 4단계 (중간 step 끝)

- 현재 브랜치의 기존 시안·화면계약·진행 파일 및 위 변경 19개, 총 22개를 보존·검토한다. 기존 시안 재승인은 필요 없다. 화면 비교판을 사용자 판정에 제공하고 결과에 기록한다. 전체 회귀는 이 단계에서 1회, 결과 파일과 진행·인수인계 갱신, 해당 작업만 커밋·push·main PR 후 `bash ~/config/bin/pr-wait.sh <PR 번호>`로 최신 CI와 리뷰 판정까지 수행한다. 머지·배포·서버 계약 변경·YT-3·4는 제외한다.

## YT-2 주니어 4단계 · 2026-12-26 Mac

- 03 공개 경고의 줄바꿈·글자색·단어 끊김 3건만 수정(ko·en·ja 문자열, `Community.module.css`). 전체 회귀 Node 677·Kotlin 성공·E2E 1,832 통과, 수정 뒤 영향 E2E 294 통과. 상세·PR·CI는 [결과](../결과/YT-2.md).
- 다음: PR 머지 → YT-3 명세(시니어). YT-1 운영 배포 전후 21일 기한을 확인한다. Q1~Q13·F1~F5 사용자 판정 대기.

## YT-2 3-P · 2026-12-26 Mac 시니어(Claude)

- PR #186 Codex P2 타당, 수정 완료(미커밋, 기준 head `f9c1a963`). 변경: `frontend/src/components/practice/usePlaylistLinks.tsx`, `test/e2e/layout/playlist-links.spec.js`(6건 추가, 해제·계정 전환 시험의 단언 보강). 내용·검증은 [결과 §결함](../결과/YT-2.md).

### 다음 행동 — YT-2 주니어 4단계 (재게시)

- 위 2개와 문서 3개(결과·진행·인수인계)를 한 커밋으로 `step/YT-2`에 push해 PR #186을 갱신한다. 제품 코드가 바뀌었으므로 전체 회귀를 다시 1회 실행한다(서버 무변경이라 Kotlin 제외).
- `bash ~/config/bin/pr-wait.sh 186` → [Codex 스레드](https://github.com/choise-hun/doloop/pull/186#discussion_r5058711284)에 판정·커밋·시험을 답글로 달고 resolve. 머지는 사용자.
- 그 뒤 YT-3 명세(시니어). YT-1 운영 배포 후 21일 기한 확인.

## YT-2 주니어 4단계 (재게시) · 2026-12-26 Mac

- 3-P 수정 검토(추가 수정 없음). 전체 회귀 Node 677·E2E 1,838 통과(Kotlin 제외). PR #186 갱신, CI·리뷰 결과는 [결과](../결과/YT-2.md).
- 다음: PR #186 머지·main 동기화 → YT-3 명세(시니어). YT-1 운영 배포 후 21일 기한 확인.

## 배포 기한 (YT-3a 연결 만료)

| 항목 | 날짜 | 상태 |
| --- | --- | --- |
| D: YT-1·YT-2 운영 배포 | **2026-12-26 13:43 KST** | 확인. `f2df67b7`, `ulevelp-00076-lnh` 트래픽 100%, [배포 run](https://github.com/choise-hun/doloop/actions/runs/51898007173) 성공, `/api/health` 정상 |
| 배포 가능 여부 판단 (D+18) | 2027-01-13 | 기한 전 배포 완료 |
| **YT-3a 배포 기한 (D+21)** | **2027-01-16** | PR #187 머지·운영 배포 완료(2026-12-26 14:59 KST, V29) |

PR #185의 main CI는 E2E 샤드 16번 실패로 배포가 건너뛰어졌고, #186 머지 때 V28 서버와 화면이 함께 나갔다. main CI가 성공하면 자동 배포되므로 머지가 곧 배포다.

## YT-3 명세 · 2026-12-26 Mac 시니어(Claude)

- `gh pr view 186` MERGED(`f2df67b7`) 확인 → `git switch main` → `git pull --ff-only` → `git switch -c step/YT-3`. gh 계정 choise-hun.
- [구현 명세](../명세/YT-3_구현명세.md), [화면계약](../명세/화면계약_곡정보_연결만료.md), [시안](../명세/YT-3_시안.html) 작성. 상위 명세 §7에 연결 한 줄 추가. **명세 작성 당시 모두 승인 대기·미커밋이었다.** 제품 코드·테스트·운영 데이터는 바꾸지 않았다.
- 공식 문서로 30일 규정을 확인했다(명세 §2.1). 재생목록의 영상 수도 대상이라 `last_item_count`를 함께 다룬다. 다음 마이그레이션은 V29(3a), V30(3b)이다.
- 상위 명세 §7과 다르게 제안한 것: 지우는 기준 29일 → 28일, 읽기 시도 시각 추가, 만료된 연결을 지우지 않고 안내로 남김(명세 D2·D3).
- 시안은 Chromium 1150·390px·다크에서 열어 입력·취소·비우기·A/B 전환·다시 연결을 조작했다. 가로 넘침·스크립트 오류 없음. 제품 화면 검증이 아니다.

| Step | 입력 | 결과 | 완료 기준 | 권장 effort | 상태 |
| --- | --- | --- | --- | --- | --- |
| YT-3a 연결 만료 | 명세 §3·§5, 화면계약 §4 | 결과/YT-3a.md | E1~E15, **2027-01-16까지 운영 배포** | high | PR #187 머지·운영 배포 완료 |
| YT-3b 값 구분(서버) | 명세 §4, 결과/YT-3a.md | 결과/YT-3b.md | V1~V15 | high | PR #188 머지·운영 배포 완료([결과](../결과/YT-3b.md)) |
| YT-3c 화면 | 화면계약·시안, 결과/YT-3b.md | 결과/YT-3c.md | layout·E2E·로컬 조작, 전체 회귀 1회 | medium | 4단계 전체 회귀 통과·게시([결과](../결과/YT-3c.md)) |

## YT-3a 연결 만료 · 2026-12-26 Mac 시니어(Codex)

- 사용자 지시로 D1~D9 추천안 전부 승인. [구현 명세 §1](../명세/YT-3_구현명세.md)과 [화면계약 §5](../명세/화면계약_곡정보_연결만료.md)에 먼저 반영했다. 범위는 §3과 끊긴 연결 화면뿐이다. 목표는 21일 재조회, 28일 기록 정리, 안내 유지와 재연결이다.
- 착수 시 `step/YT-3` HEAD `f2df67b7`, gh 활성 계정 `choise-hun`, 미커밋 문서 6개. V28이 마지막임을 실제 경로에서 확인했다. `gcloud scheduler jobs describe ulevelp-video-titles-refresh --project ulevelp --location asia-northeast3 --format='value(attemptDeadline,state)'` 결과 `180s ENABLED`. 운영 변경 없음.
- 기존 6개 중 위 두 문서와 이 진행 파일만 갱신했다. `명세/YT-3_시안.html`, `명세/YT_구현명세.md`, `인수인계_메모.md`의 기존 변경은 그대로다. 이전 승인 대기 표기는 명세 작성 시점 기록이다.

### 변경 파일과 동작 (제품 13개, 시험 5개)

- `src/main/resources/db/migration/V29__playlist_link_expiry.sql`, `src/main/kotlin/ulevelp/db/Tables.kt` — nullable TIMESTAMPTZ `last_refresh_at`, `expired_at` 추가. 상태 CHECK와 기존 행 유지.
- `src/main/kotlin/ulevelp/service/PlaylistLinkService.kt` — 만료 DTO는 `expired=true`, `status=not_found`. 만료된 자기 연결에 대한 sync는 유튜브 호출 없이 200, 타인·없는 ID는 기존 404. 만료 행을 10개 제한·중복 판정에서 제외한다. keepLinked 가져오기 트랜잭션에서 같은 사용자의 재생목록 또는 분류가 겹치는 만료 행을 지우고 실패하면 롤백한다. 기존 DELETE 204 유지.
- 같은 서비스에서 마지막 전체 조회나 개별 관측이 21일 지난 대상을 시도 시각(NULL 우선)·가장 오래된 시각·ID 순으로 100개까지 읽는다. 20시간 간격과 대상 조건을 UPDATE 때 재확인한다. 50개씩 probe 직전 시도를 기록하고 트랜잭션 밖에서 남은 80초 예산으로 조회한다. 2,000개 초과·불완전·오류·시간 초과는 반영하지 않고 취소는 전파한다. 완료 응답은 잠금 후 재확인해 기존 기록만 갱신한다. 비공개 포함 관측 시 misses=0, 읽기 시작보다 이전 관측만 누락 가산. 개수·전체 조회 시각·needs_walk=true 반영, 공유 상태·대기 수·앱 확인 토큰·곡은 유지한다.
- 같은 서비스에서 외부 조회 없이 28일 조건을 잠금 후 재판정한다. 전체 조회가 오래됐거나 28일 지난 기록 중 누락 3회 미만이 있으면 모든 연결 항목 삭제, 만료 시각 기록, 수치·needs_walk·last_probed_at·claim_id 초기화. 나머지는 28일 지난 항목만 삭제한다. 곡·분류·연습 기록 삭제 없음.
- `src/main/kotlin/ulevelp/Main.kt`, `routes/NotionSyncRoutes.kt` — 기존 OIDC cron에 서비스 주입. 재조회 → 정리 → 제목 갱신을 분리해 예외 시 뒤 작업까지 실행 후 500 INTERNAL_ERROR ‘정기 작업에 실패했습니다.’, 취소는 전파. 기존 응답에 links(due, refreshed, failed, expired, removedItems) 추가. INFO 결과·밀린 수, WARN 만료 수, ERROR 단계명·예외 종류만 기록하고 사용자·재생목록 ID는 남기지 않는다.
- `frontend/src/lib/apiClient.ts`, `components/practice/usePlaylistLinks.tsx` — expired 우선 표시, 기존 ⋯에서 지금 확인·연결 해제를 다시 연결·안내 지우기로 교체하고 유튜브에서 열기는 유지한다. 메뉴 이력이 닫힌 뒤 계정·분류 재확인. 안내 삭제는 확인 없이 중복 차단, 성공 시 폴더에 초점, 실패 시 기존 실패 문구와 안내 유지.
- `frontend/src/pages/PracticePage.tsx`, `components/community/PlaylistImportModal.tsx` — 기존 창에 주소·분류·자동 가져오기 체크와 경고를 채운다. 기존 분류를 불러오지 못하면 다른 분류에 저장하지 않고 기존 확인 실패 표시. 닫을 때 초기화하고 계정 세대가 다른 저장 결과는 폐기한다.
- `frontend/src/lib/i18n/{ko,en,ja}.mts` — 각 언어에 playlist.expired / reconnect / dismiss / reconnectWarning 추가.
  - ko ‘오래 확인하지 못해 연결이 끊겼어요. 곡은 그대로 있어요.’ / ‘다시 연결’ / ‘안내 지우기’ / ‘지웠던 곡도 다시 들어올 수 있어요.’
  - en ‘The connection expired after a long time without a check. Your songs are still here.’ / ‘Reconnect’ / ‘Dismiss notice’ / ‘Songs you deleted may be imported again.’
  - ja ‘長期間確認できなかったため、接続が切れました。曲はそのまま残っています。’ / ‘再接続’ / ‘お知らせを消す’ / ‘削除した曲も再び取り込まれることがあります。’
- `src/test/kotlin/ulevelp/` 아래 `db/DatabaseMigrationAndIntegrityTest.kt`, `practicesettings/InstrumentPracticeSettingsTest.kt` — 목표 V29와 V16·21·24·22 이후 적용 수 13·8·5·7. `song/PlaylistLinkApiTest.kt` E1~E14, `community/CommunityRevivalApiTest.kt` cron 응답과 E13 실패 격리. `test/e2e/layout/playlist-links.spec.js` 계정 전환 헬퍼 공용화와 E15 추가.

### 검증 결과

- RemoteBuild verify/backend는 전체 테스트를 포함하므로 시니어 타깃 범위에 맞춰 Mac에서 실행했다. JDK 21, Docker 격리 PostgreSQL 16, Ktor testApplication, 가짜 YouTube 사용. 초기 Exposed import 컴파일 오류 수정, Gradle 시험 출력 디렉터리 삭제 오류는 재실행으로 해소했다.
- `export JAVA_HOME=$(/usr/libexec/java_home -v 21); ./gradlew -Pkotlin.incremental=false cleanTest assemble test --tests 'ulevelp.song.Playlist*' --tests 'ulevelp.community.*' --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest' --tests 'ulevelp.practicesettings.InstrumentPracticeSettingsTest'` 종료 0, 5분 28초. `/tmp/yt3-target.log`, `build/test-results/test` XML 20개, 174 통과·실패/오류/건너뜀 0. `build/libs/ulevelp-server-0.1.0.jar` V29 원문·클래스 확인, 배포 ZIP·TAR 안의 JAR 바이트 일치.
- `npm run build` 종료 0, tsc·Vite 2530 modules, `/tmp/yt3-build2.log`. Vite CJS·config.js·큰 청크 경고. dist/index.html에 연결된 index-CoNG95ng.js에 3개 언어 12문구 확인.
- 구현 전 390px 기존 not_found 문구로 E15 실패 확인(`/tmp/yt3-red.log`). 초기 계정 전환 시험의 보류 중인 요청 때문에 networkidle 시간 초과가 나서 B 계정 sync 응답으로 대기 조건을 바로잡았다. E15 단독 7/7 후 `LAYOUT_SHOTS=1 npx playwright test layout/playlist-links` 종료 0, 32/32 통과(42.3초, `/tmp/yt3-playwright-final.log`).
- 로컬 server.js + Chromium, 모의 API로 제품 화면 직접 조작. `test-results/layout-shots/yt2-{390,768,1150,1280}-{notice,expired,reconnect}.png`와 `yt2-390-{expired,reconnect}-dark.png` 검토. 기존 상태 줄과 ⋯ 위치 유지, 390px에서 안내 두 줄, 나머지 한 줄. 메뉴와 창에서 잘림·가로 넘침 없음. 기존 분류 블루스, 체크 상태, 경고 확인. Q1~Q13·F1~F5 사용자 판정은 대신하지 않았다.

| 시험 | 결과 |
| --- | --- |
| E1 | 통과. 20일째 관측 후 28일에 빠진 항목만 제거, 비공개로 남은 영상 관측 갱신·곡 유지 |
| E2 | 통과. 누락 1→0, 지운 곡 미복원 |
| E3 | 통과. 21~26일 불완전 조회, 27~28일 누락 2회면 연결 전체 만료 |
| E4 | 통과. 28일째 기록 0, 토큰·수치 초기화, 곡·분류 유지 |
| E5 | 통과. 40일 shared 중 실제 재조회 1회, 공개본·곡·상태 유지 |
| E6 | 통과. 동시 2회와 당일 재실행에도 누락 1회 |
| E7 | 통과. 새 영상은 정기 작업에서 추가 0, 다음 앱 확인 1 |
| E8 | 통과. 재조회 중 앱이 본 영상 누락 0 |
| E9 | 통과. 앱 조회 도중 만료 시 늦은 결과 추가 0 |
| E10 | 통과. 키 없음·probe 502·조회 시간 초과 각 실패 1, 정리 실행 시 만료 1 |
| E11 | 통과. 101개 중 첫날 50+50 실패, 다음 날 101번째 우선 |
| E12 | 통과. sync 전체·지정 호출 200과 외부 조회 0, 10개 제한 제외, 중복 분류명 실패 롤백, 같은 목록·분류 재연결 및 지운 곡 복원, 안내 DELETE 204 |
| E13 | 통과. 격리 DB에서 갱신만 실패시켜 정리 1건·제목 조회 1건 뒤 500 확인, 외부 취소 전파 별도 통과 |
| E14 | 통과. 30일 앱 조회 30회, 정기 재조회 대상 0 |
| E15 | 통과. 4폭 새로고침 유지, 메뉴·경고·취소·포커스·안내 삭제, 재연결 요청과 성공, 전환 뒤 늦은 응답 폐기, 삭제 실패·중복 방지 |

### 2026-12-26 사용자 후속 요청 — 주황 버튼 글자색

- `frontend/src/components/community/Community.module.css`에서 일반·재연결 가져오기 창의 주황 버튼 글자만 `--now-ink`에서 `--media-ink`(#F1F4F7, DR-3 순백 금지)로 변경. 배경·공유 경고창·크기·문구 유지.
- `test/e2e/layout/playlist-links.spec.js` E15에 4폭 라이트·390px 다크 글자색 단언 추가. 변경 전 rgb(17, 18, 20) 실패 확인 후 `npm run build` 성공, dist/assets/index-C32WSTVO.css 확인. `node --test test/design_rules.test.js` 12/12, `LAYOUT_SHOTS=1 npx playwright test layout/playlist-links -g 'E15|01·04'` 11/11 통과. 390px 라이트·다크 캡처 직접 확인. 로그 `/tmp/yt3-color-{red,build,design,pw}.log`. 앞의 32건은 색상 변경 전 결과다.

### 다음 행동 — 주니어 4단계

- 사용자 지정 Git 담당은 주니어다. 같은 Mac의 `step/YT-3`에서 원래 문서 6개와 위 18개(총 24개) 및 staged/unstaged 상태를 대조한다. 시니어 검증 이후 바뀐 부분과 빠진 타깃만 보완한다. 기존 상위 명세와 인수인계의 승인 대기 표기를 최신화하고 `개발산출물/결과/YT-3a.md` 작성, 진행·인수인계 갱신. `choise-hun`으로 해당 범위만 커밋·push·main PR 생성/갱신, 화면 변경 full-e2e 라벨, `bash ~/config/bin/pr-wait.sh <PR 번호>`로 최신 CI와 리뷰를 확인하고 개별 판정한다. 단순 결함은 직접 수정·재검증, 계약 변경·넓은 수정·경합/트랜잭션/보안 설계는 시니어 3-P로 인계한다.
- 미실행은 전체 회귀(YT-3c 끝 1회), 실제 YouTube·할당량·실기기·운영 DB/cron 실행·배포, Git 게시·CI·결과 파일이다. 범위 밖 공유 설정 화면은 기존대로 분류에 연결 행이 있으면 만료 여부와 관계없이 공개 전 확인을 띄울 수 있다. YT-3b·3c·YT-4는 진행하지 않았다.
- 사용자 머지 후 main CI 성공 시 자동 배포되므로 실제 배포 상태를 확인한다. 2027-01-13 판단, **2027-01-16까지 운영 배포**. 불가 시 명세 §5, 운영 데이터 삭제 직전 별도 사용자 승인 필요.

## YT-3a 주니어 4단계 · 2026-12-26 Mac 주니어(Claude)

- 문서 6개와 시니어 변경 18개(총 24개), staged 없음을 확인했다. 백엔드 소스·시험은 Kotlin 174건 결과보다 뒤에 바뀌지 않았다.
- 버튼 글자색 변경 뒤 `layout/playlist-links` 전체를 다시 실행해 32/32, `design_rules` 12/12, `npm run build` 성공. 제품·시험 수정 없음. 전체 회귀 미실행(YT-3c 끝).
- [결과](../결과/YT-3a.md). PR #187 head `ab91245` CI 성공. Codex P2 1건 타당·미반영(스레드에 답글, 미해결).
- 다음: **시니어 3-P** — `PlaylistLinkService.refreshExpiring`·`claimRefresh`에서 시작 못 한 연결이 다음 실행에 우선되도록 수정. 회귀 시험: 같은 배치의 첫 연결이 예산을 다 써도 다음 날 나머지가 먼저 읽힌다. E6(중복 실행 시 misses 1회)·E11(probe 실패 연결이 앞자리 독점 금지) 유지. 그 뒤 주니어 4단계 재게시.

## YT-3a 3-P · 2026-12-26 Mac 시니어(Claude)

대상: PR #187 head `ab91245`, [Codex P2](https://github.com/choise-hun/doloop/pull/187#discussion_r5058939596). 판정 **타당·반영**.

- 원인: `claimRefresh`가 배치 50개의 `last_refresh_at`을 한꺼번에 같은 값으로 바꿨다. 예산이 끝나 시작하지 못한 연결도 시도한 것으로 남아, 다음 날 순서가 그대로 반복됐다.
- 수정(`PlaylistLinkService.kt`): `probe`를 먼저 부르고, 각 연결은 `fetchItems` 직전에 하나씩 잡는다(명세 §3.3-2). 예산이 끝나면 남은 연결은 잡지 않는다. `probe`가 실패하면 배치 전체를 잡는다(E11).
- 따라 바뀐 것: 시작하지 못한 연결은 cron 응답의 `links.failed`가 아니라 로그의 `deferred`로 센다. 응답 필드는 그대로다. 정기 작업이 겹치면 `probe`는 중복될 수 있으나 `fetchItems`와 `misses`는 연결마다 한 번이다(E6).
- 회귀 시험(`PlaylistLinkApiTest.kt`): `E11 예산으로 시작하지 못한 연결은 다음 날 먼저 읽는다`. 3일 동안 매번 첫 연결이 예산을 다 쓰는 상황과 `probe` 실패 시 배치 전체 선점을 확인한다.

| 실행 | 결과 |
| --- | --- |
| Red: 기존 서비스 코드 + 새 시험 | 실패. 기대 `[PL1, PL2, PL3]`, 실제 `[PL1, PL1, PL1]` |
| Green: `./gradlew test --tests 'ulevelp.song.Playlist*' --tests ulevelp.song.YoutubeDataPlaylistClientTest --tests ulevelp.community.CommunityRevivalApiTest` | 52 통과, 실패·건너뜀 0(Link 25·Import 7·Client 4·Community 16) |
| 위 실행 뒤 새 시험의 단언 순서만 정리하고 `PlaylistLinkApiTest.E*` 재실행 | 15 통과 |

- 실행 환경: 격리 복제본, JDK 21, Docker PostgreSQL 16. 원래 폴더의 `build/`는 다른 컴파일과 겹쳐 `compileTestKotlin`이 한 번 실패해 쓰지 않았다.
- 미실행: 전체 회귀(YT-3c 끝), 화면 시험(화면 변경 없음), 실제 YouTube 호출. 위 함수·호출부·관련 시험 밖은 읽지 않았으므로 미검증이다.
- 남은 위험: 예산이 조금 남은 상태에서 시작했다가 잘린 연결은 시도한 것으로 센다. 앞 연결이 날마다 예산 대부분을 쓰고 실패하면 바로 뒤 연결이 계속 잘릴 수 있다. 이번 지적 범위 밖이라 고치지 않았다.

### YT-3a 주니어 4단계 (재게시) · 2026-12-26 Mac

- 3-P diff를 명세 §3.3과 대조, 추가 수정 없음. 코드·시험이 시니어 실행 뒤 바뀌지 않아 타깃은 다시 돌리지 않았다. 전체 회귀 미실행(YT-3c 끝).
- 한 커밋으로 PR #187 갱신. CI·리뷰 결과와 커밋 해시는 PR 스레드 답글에 남긴다.
- 다음: 사용자 머지 → 운영 배포 확인 → main 동기화 → YT-3b 시니어 구현(V30).

## YT-3b 유튜브 값·사용자 값 구분(서버) · 2026-12-26 Mac 시니어(Codex)

### 착수 근거와 범위

- 사용자 지시 및 [명세 §4.1~§4.6](../명세/YT-3_구현명세.md)·[YT-3a 결과](../결과/YT-3a.md). 최초 `step/YT-3` clean, `gh api user` choise-hun. [PR #187](https://github.com/choise-hun/doloop/pull/187) MERGED, main CI 51905353349·[배포 51905908048](https://github.com/choise-hun/doloop/actions/runs/51905908048) 성공. Cloud Run 서비스 조회로 `ulevelp-00077-z8x` 트래픽 100%, 해당 리비전 로그로 Flyway V29 성공 확인. 다음 정기 cron 200·links는 아직 미확인. `git switch main` → `git pull --ff-only` → `git switch -c step/YT-3b` 기준 `410efaef`.
- 착수 전 [YouTube 정책 III.E.4.c~f](https://developers.google.com/youtube/terms/developer-policies)에서 해당 메타데이터의 보관 한도 30일·갱신 또는 삭제, [공식 비용표](https://developers.google.com/youtube/v3/determine_quota_cost)에서 videos.list 1회 1 unit 확인. oEmbed 적용 여부는 미확인, 같은 경로로 관리. 일일 2,000개 / 50개 = 최대 40 units(제목 작업만).
- 운영 DB 읽기 전용 JDBC 트랜잭션 `SELECT count(DISTINCT video_id) FROM songs` 결과 **191**. 3b 배포 전 기준으로 곡 영상 전체가 대상이면 4회·4 units·1일 분량. 실제 대상은 캐시 누락·경과 시점, 곡 밖 캐시, 조회 실패·시간 제한에 따라 다르다. 운영 변경 없음.

### 변경 파일과 동작

- `src/main/resources/db/migration/V30__song_value_source.sql` 신규, `src/main/kotlin/ulevelp/db/Tables.kt` — songs에 nullable title_source(youtube/user), artist_confirmed(default false), DB에 songs_video_idx 추가. 사용 가능한 영상 제목이 일치할 때만 youtube로 이관. 공백 제거 후 비어 있지 않은 채널명과 같은 아티스트만 비우고 확정.
- 이하 `src/main/kotlin/ulevelp/`. `service/SongService.kt` — SongDto.channel 신규, 단건·상세·목록·일괄 응답은 video_titles LEFT JOIN, 채널 없으면 빈 문자열. POST는 기존 곡 우선, 캐시 누락 시 트랜잭션 밖 oEmbed 최대 3초. 서버 응답만 충돌 무시로 캐시하고 저장 제목 → 요청 제목 → `(제목 없음)` 순. 로컬 이관도 캐시 저장. 단건·로컬·일괄 등록은 youtube·빈 아티스트·확정. 단건과 일괄 PATCH는 잠금 후 제목이 달라진 경우만 user로 저장, 동일 제목만으로는 outbox 적재 안 함. 아티스트 명시값은 공백 제거·빈 값 포함 확정하고 동기화 대상에 포함.
- `routes/SongRoutes.kt` — PATCH artist 문자열 200자, null 무시, 비우기 허용. 기존 optString의 형식·길이 400 INVALID_INPUT 재사용. 빈 수정 요청 문구는 `수정할 값(status, memo, title, artist, categoryIds)이 없습니다.`. POST artist는 검증만 한다.
- `service/PlaylistImportService.kt`, `service/CommunityService.kt` — 재생목록·폴더 복제·곡 담기 신규 행에 youtube·빈 아티스트·확정. 담기 신규·기존 응답에 채널 포함. 공개 폴더는 계속 유튜브 값만 조회.
- `service/ExportImportService.kt`, `notion/NotionSyncService.kt` — CSV 병합·외부 초기/증분 저장에서 기존 행 잠금, SongService.kt의 externalSongValues로 필드별 변경만 비교. 캐시가 없으면 미판정, 있으면 공개 가능 여부와 일치 여부로 즉시 분류. 세션·CSV 형식과 열 순서 유지.
- `service/VerifiedChannelService.kt` — 누락 영상 우선, 이후 21일 이상 된 캐시부터 50건씩 최대 2,000건·60초. 실패·시간 초과 시 더 읽지 않고 failedBatches 증가, 상위 취소는 전파. 묶음별 매개변수화 SQL로 checked_at 경합 방지, 이전/새 값 비교 및 캐시·곡 동시 반영. 사용자 제목과 확정 아티스트 보호, 비공개·삭제는 `(비공개 또는 삭제된 영상)`. 조회 실패 때도 28일 경과 행 삭제와 youtube 제목 `(제목 없음)` 처리를 한 문장으로 실행. 다음 성공에서 복구. outbox·공개본 재동기화 호출 없음.
- `docs/03-api-spec.md`, `docs/04-db-design.md` — 곡 응답·POST·PATCH·세션·CSV·공개 값 규칙, V30 열·인덱스·정기 처리 조건 반영.

### 시험 변경과 확인 항목

`src/test/kotlin/ulevelp/` 기준. 타깃은 실제 PostgreSQL 16 격리 컨테이너, Ktor testApplication 및 가짜 YouTube·외부 클라이언트로 검증한다.

| ID | 파일과 단언 |
| --- | --- |
| V1 | `db/DatabaseMigrationAndIntegrityTest.kt` V29→V30 일치·불일치·누락·비공개와 채널명 정리, 최종 버전 30. V16·21·24 이후 14·9·6개, `practicesettings/InstrumentPracticeSettingsTest.kt` V22 이후 8개 |
| V2~V5 | `community/CommunityRevivalApiTest.kt:534` 같은 영상 5명, 옛·새 제목과 채널 비교, 불일치 보존, 비공개·복구, 메모·세션 및 미판정 값 보호 |
| V6~V8 | 같은 파일 :601~. 조회 도중 실제 PATCH, 20/21일 경계와 28일 만료·복구, 2,000건 40묶음 우선 처리와 다음 날 잔여 1건. 조회 진입 후 가상 시계 59,999ms 대기와 60,000ms 취소·정리 검증. 기존 2번째 묶음 실패 시 보존 시험은 28일 삭제 전인 24일로 분리 |
| V9 | `song/SongApiTest.kt` 단건·로컬, `song/SongBatchApiTest.kt` 일괄·서버 캐시, `song/PlaylistImportApiTest.kt` 재생목록, `community/CommunityRevivalApiTest.kt` 복제·담기와 중복 담기 채널. `notion/NotionPullAndEnableApiTest.kt` 초기 미판정과 증분 캐시 비교, outbox 0 |
| V10~V12 | `song/SongApiTest.kt` S1·S2·S13, V10~12. 서버 응답 우선, 실패 시 요청 제목 사용과 캐시 오염 방지, 19개 응답 키, 공백·지우기·null·형식·201자·타인 404, 단건과 일괄 동일 제목 유지·변경 시 user. V6에서 채널과 같은 직접 입력 유지 |
| V13 | `nx/ExportImportApiTest.kt` NX3 동일 계정 ZIP 왕복 시 사용자 표시 보존, 타 계정 캐시 누락 시 미판정, NX5 캐시 일치 즉시 분류 |
| V14 | `community/CommunityApiTest.kt` G1 실제 사용자 제목·아티스트 PATCH 후 공개 응답의 유튜브 제목·채널과 비공개 값 미노출 |
| V15 | `song/SongApiTest.kt` Exposed SqlLogger로 1,000곡 목록의 video_titles SQL 1회·LEFT JOIN, 채널 있음 1곡·없음 999곡 |

### 검증 결과와 재현

- RemoteBuild backend는 전체 회귀가 포함되어 이번 범위에서 제외. Mac JDK 21·Gradle·격리 PostgreSQL 16 사용. 초기 시험 import 누락 수정. 같은 프로젝트에서 빌드 중 클래스 디렉터리가 사라지면서 NoClassDefFoundError 및 일부 500이 발생해 출력 경로만 분리한 실행도 폐기했다. 소스와 Gradle 입력을 별도 임시 경로에 복사해 검증했다. 상세 S13의 옛 18개 필드 단언 실패는 19개와 channel·artist 값 단언으로 고쳐 재통과했다.
- **최종** `/tmp/yt3b-target.U37gVL`에서 아래 명령 종료 0(4분 44초). `/tmp/yt3b-target.log`, `build/test-results/test` XML 11개, **139 통과·실패/오류/건너뜀 0**, V1~V15 충족. 작업 트리의 src·gradle 전체와 gradlew·settings.gradle.kts·build.gradle.kts를 diff/cmp로 대조했다. `build/libs/ulevelp-server-0.1.0.jar` SHA-256 `c080f1e04bb59a78508faa7e7f36c2a67c7e81e5fdb236dc204b3b51781bf6d7`. V30 원문·SongService·SongDto·VerifiedChannelService 클래스, distZip·distTar 내부 JAR 바이트 일치 확인. 기존 Ktor deprecated 경고. `git diff --check` 통과.

```sh
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
./gradlew -Pkotlin.incremental=false cleanTest assemble test --tests 'ulevelp.song.SongApiTest' --tests 'ulevelp.song.SongBatchApiTest' --tests 'ulevelp.song.Playlist*' --tests 'ulevelp.community.CommunityApiTest' --tests 'ulevelp.community.CommunityRevivalApiTest' --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest' --tests 'ulevelp.practicesettings.InstrumentPracticeSettingsTest' --tests 'ulevelp.nx.ExportImportApiTest' --tests 'ulevelp.notion.NotionPullAndEnableApiTest' --tests 'ulevelp.session.SessionApiTest.L3*'
```

- 추가 `./gradlew -Pkotlin.incremental=false cleanTest test --tests 'ulevelp.song.SongPresetAndPartApiTest'` 종료 0, 4/4 통과(`/tmp/yt3b-preset.log`).
- S13 수정 전 사본 `/tmp/yt3b-mac.ZsLUZo`에서 위 최종 명령 중 community 두 필터를 `--tests 'ulevelp.community.*'`로 바꾸고 SessionApiTest.L3 필터를 제외한 실행은 종료 1. `/tmp/yt3b-final.log` XML 24개 239건 중 **S13 옛 필드 수만 실패**. 최종 사본과 비교해 S13 단언 외 소스 차이가 없고 JAR SHA-256도 동일하다. 최종 139건에 없는 추가 101건은 모두 통과했다. XML 클래스·시험명으로 대조한 세 실행의 중복 제외 통과 근거는 244건(139+101+4). 한 번의 실행에서 244건이 통과한 것은 아니다.
- 미실행은 YT-3c 화면, verified_channels.title 갱신, 실제 외부 API·할당량, 운영 cron 수동 실행·V30 배포, 전체 회귀, 커밋·push·PR·CI·머지·결과 파일. 옛 유튜브 제목이 캐시와 달라 사용자 값으로 남을 수 있는 §8 위험은 유지된다.

### 다음 행동 — YT-3b 주니어 4단계(최소 step)

- `step/YT-3b` 기준 `410efaef`, 변경 21개(서버 8·신규 SQL 1·시험 9·계약 문서 2·이 진행 파일 1) 미커밋. 신규 V30 포함 여부와 다른 변경·충돌 확인. 검증 후 바뀐 부분과 누락 타깃만 보완한다. `개발산출물/결과/YT-3b.md` 작성, 인수인계·진행 파일 갱신. YT-3a의 운영 V29 및 #187 머지 상태도 인수인계에 반영한다.
- 사용자 지정 시니어는 브랜치 생성까지만 수행했다. 주니어 4단계에서 choise-hun으로 해당 범위만 커밋·push·main PR 생성/갱신, `bash ~/config/bin/pr-wait.sh <PR 번호>` 최신 CI·리뷰 대기 및 지적별 판정. 단순 결함은 직접 수정·타깃 검증·재게시하고 계약 변경·넓은 수정·경합·트랜잭션·보안 판단은 시니어 3-P에 인계한다. 전체 회귀는 YT-3c 끝 1회. 사용자 머지 뒤 자동 배포와 V30·트래픽·정기 cron 확인, main 안전 동기화 후 YT-3c로 넘긴다.

### 4단계 — 2026-12-26 Mac 주니어(Claude)

- 시니어 시험 사본 `/tmp/yt3b-target.U37gVL`의 `src`·Gradle 입력이 작업 트리와 같고(`diff -rq`) XML 11개 139 통과·실패 0이라 다시 실행하지 않았다. `git diff --check` 통과. 제품 diff를 명세 §4와 대조했고 고친 코드는 없다.
- [결과/YT-3b.md](../결과/YT-3b.md) 작성, 인수인계 갱신(#187 머지·V29 반영). PR·CI·리뷰는 결과 파일에 적는다.
- [PR #188](https://github.com/choise-hun/doloop/pull/188) head `6d44f14`: CI 6/6 통과, Codex 지적 0건. 다음: 사용자 머지 → 배포·V30·트래픽·정기 cron 확인 → `main` 동기화 → YT-3c.

## YT-3c — 2026-12-26 Mac 시니어(Codex) 곡 정보 화면

- #188 MERGED, choise-hun 확인. git switch main → git pull --ff-only → git switch -c step/YT-3c (ad6a02eb). main CI 51910404070 CMR2-14 community.spec.js:1079 요청 1/2로 실패, 배포 51910975131 skipped. 사용자 별도 승인으로 gh run rerun 51910404070 --failed, attempt 2 성공, 자동 배포 51911397587 SHA 일치·성공. gcloud run services describe 및 logging read 결과 ulevelp-00078-vd5 100%, 06:51:43 UTC public v30 적용 성공. scheduler jobs describe ulevelp-video-titles-refresh 마지막 12/26 00:15 KST는 구 리비전 00070 HTTP 200. 다음 12/27 00:15 KST, 배포 후 200·links 미확인, 수동 실행 없음.
- YT-3_구현명세 §1 D5~7·§4.5·§6, 화면계약_곡정보_연결만료 §2~6 및 YT-3_시안 A 승인 확인. 서버 SongService.kt:39-40,459,941-942, 기존 PracticePage.tsx:1884,2383,3142,4078,4238 기준.

| 상태 | 390·768·1150·1280 폭별 열 구성 | 맞춤 그룹 |
| --- | --- | --- |
| 로그인, 사용자 값·채널·빈 값, 수정·저장·실패 | PLAYER 제목 아래 한 열, 곡 수정 제목→아티스트→채널 한 열, 기존 폴더 선택 유지 | songEditFields:left,right (제목·아티스트 입력), PLAYER 기존 제목 글자 왼쪽선 |

### 변경 범위와 자체 검토

- frontend/src/pages/PracticePage.tsx — 제목 편집기를 EditableSongField로 공용화. 제목의 빈 값 취소 유지. PLAYER 제목 아래 사용자 값 우선·없으면 채널·둘 다 없으면 숨김. 줄 또는 ⋯ → 아티스트 수정. 사용자 값만 200자 입력, trim, Enter·바깥 저장, 조합 Enter 무시, Esc 취소, 저장 중 읽기 전용·중복 방지, 실패 입력 유지, 초점 복귀(줄이 사라지면 ⋯). 곡 수정 창 제목 아래 입력과 읽기 전용 채널, 양쪽 선 정렬. 저장 버튼만 시안 3px 토큰·대표 행동 표시(G9a). 변경분만 1회 PATCH, 빈 문자열 삭제. 목록·현재 곡 반영, uid·세션 세대·선택 확인, 위치 저장 지연 시 최신 곡 유지. 채널 가상 폴더 인식, 사라진 묶음 전체 복귀 및 선택 부활 방지.
- frontend/src/lib/smartPaste.mts — ArtistGroupSong.channel, 공통 songCredit, CHANNEL_FOLDER_PREFIX 추가. 사용자 아티스트 → 채널 → 미지정, 동명 출처 분리. 기존 대소문자 병합·정렬 유지.
- frontend/src/components/layout/GlobalSearch.tsx — 제목·아티스트와 함께 채널 검색, songCredit 보조 표시. frontend/src/pages/LogPage.tsx — TRAILS 펼친 곡·상세도 같은 표시. 서버 제목 그대로.
- frontend/src/lib/apiClient.ts — 이미 배포된 SongDto.channel 및 PATCH artist 타입·전송(빈 문자열 포함). POST·세션 계약 유지.
- frontend/src/lib/i18n/{ko,en,ja}.mts — practice.artistLabel / artistEdit / channelLabel / channelGroup 순으로 ko 아티스트 / 아티스트 수정 / 채널 · {name} / {name} · 채널, en Artist / Edit artist / Channel · {name} / {name} · Channel, ja アーティスト / アーティストを編集 / チャンネル · {name} / {name} · チャンネル.
- test/lb2_smart_paste.test.js 동명·미지정·대소문자 1건, test/e2e/layout/yt3c.spec.js 신규 11건(배치 4폭, 묶음·IME, 빈 값·재시도, 검색·TRAILS, 낮은 창·403, 늦은 계정 응답 2건, 위치 저장 경합). 문서 변경은 이 진행 파일뿐.

### 명령과 실제 결과

- Red: node --test test/lb2_smart_paste.test.js 미지정 3곡으로 합쳐짐. npm run build 후 npx playwright test test/e2e/layout/yt3c.spec.js -g '저장 390'에서 #songArtist 없음. 구현 중 1차 4/10 통과, G9a 혼용 4건은 위 버튼 수정, 계정 전환 대기 2건은 모의 GET이 PATCH를 덮지 않도록 요청 구분. 10/10 통과 후 추가 -g '연습 위치'에서 새 연주자 대신 채널로 돌아감 재현, 최신 곡에 위치만 병합해 복구.
- npm run build 종료 0 (tsc --noEmit && vite build), dist/index.html 및 dist/assets/index-BDZULYxE.js 안 songArtistInput 확인. Vite CJS·config.js·큰 청크 경고. 타입 선언 위치 정리 후 재빌드도 동일 JS 파일명. /tmp/yt3c-build-reviewed.log
- node --test test/lb2_smart_paste.test.js test/i18n.test.js 종료 0, 19/19, skip 0. /tmp/yt3c-node-reviewed.log
- LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/yt3c.spec.js test/e2e/layout/practice.spec.js test/e2e/layout/practice-lb2.spec.js test/e2e/global-nav.spec.js test/e2e/trails-songs.spec.js -g 'YT-3c|SL1-0[12]|PX1-T1|아티스트|UR2S-0[345789]|DP2-(S1|S7|L1)' --workers=4 종료 0, 25/25 (신규 11·기존 14), /tmp/yt3c-finalpw.log. 13상태 합산 배치 실패 0, 중복 포함 경고 247 (G5b 다크 시간·반복 수 색 2, G7b 기존 작은 컨트롤·푸터 등 권장 높이 44, G8 간격 201). 새 예외·known 없음.
- PORT=3127 node server.js + node /tmp/yt3c-local.cjs 종료 0. 로컬 Chromium·모의 인증/API, 실제 제품 조작. 메뉴→입력→Enter, EDIT→곡→비움→저장, 요청 {artist:'Jimi Hendrix'}와 {artist:''}, 채널 복귀 확인. 서버 종료. node /tmp/yt3c-review.cjs로 [4폭 시안 대조판](../../test-results/layout-shots/yt3c-review.html) 생성. test-results/layout-shots/yt3c-{390,768,1150,1280}-{player,dialog,groups}[-ref].png, yt3c-390-dialog-dark.png, yt3c-local-{menu,input,saved,dialog}.png는 로컬 Git 제외. 좁은 폭 채널 묶음 두 줄, 제목 아래 줄·입력 양끝·수정 창 채널·푸터 확인. 선택 목록은 전체 페이지 촬영 시 닫혀 뷰포트로 촬영.
- F1 줄과 ⋯ 메뉴, EDIT에서 곡 선택 확인. F2 읽기 전용→성공 갱신·실패 문구와 입력 보존. F3 Esc 요청 없음, 비우면 채널 복귀. F4 직접 줄→Enter 2회, ⋯→수정→Enter 3회, EDIT→곡→저장 3회(입력 제외). F5 채널·아티스트 없음, 지연·중복, 500 재시도, 403 입력 유지, 768×600 저장 노출, A→B 지연 성공·실패 무시, 위치 저장 경합 확인. Q1~Q13·F1~F5 최종 사용자 판정은 대기.
- git diff --check 통과. step/YT-3c 기준 ad6a02eb, 제품 8·시험 2·진행 1 전부 미커밋, 신규 spec 미추적, staged 없음. 서버·DB·API 변경, YT-4·일괄 변경·제목 되돌리기 없음. 실기기·실서비스 조작·전체 회귀·YT-3c 커밋·push·PR·머지·배포 미실행. RemoteBuild project doloop verify는 Node 전체를 포함하여 이번 타깃 전용 범위에서 제외.

### 다음 행동 — YT-3c 주니어 4단계 (중간 step 끝)

- 위 11개 파일 충돌·누락과 신규 spec 확인, 통과한 타깃 중복 없이 중간 step 마감 전체 회귀 1회. 결과/YT-3c.md·인수인계·진행 기록에 Q/F 증거와 정기 cron 200·links 확인 가능 여부 반영. 사용자 주니어 4단계 지시 후 choise-hun으로 해당 범위 커밋·push·main PR, bash ~/config/bin/pr-wait.sh <PR 번호> 최신 CI·리뷰 대기와 지적별 판정. 단순 결함 수정·검증·재게시, 계약·광범위·경합·보안 판단은 시니어 3-P. 사용자 머지, 직접 배포 금지.

### 4단계 — 2026-12-26 Mac 주니어(Claude)

- 첫 전체 회귀에서 Node 4건(인라인 `style={{`)·E2E 3건(1920 폭 첫 화면 넘침)이 실패해 `PracticePage.tsx`·`PracticePage.module.css`를 고쳤다(계약·문구 변경 없음).
- 최종: Node 678 통과·5 건너뜀·실패 0, Kotlin 558 통과, E2E 1,856 통과. 상세와 PR·CI·리뷰는 [결과/YT-3c.md](../결과/YT-3c.md).
- 다음: 사용자 머지 → 배포·트래픽·정기 cron(12/27 00:15 KST) 확인 → YT-4 별도 명세(시니어).

## YT-4 명세 — 2026-12-26 Mac 시니어(Claude), D1~D6 승인

- `gh pr view 189` MERGED(16:28 KST, `98108e4d`), gh 활성 계정 choise-hun. `git switch main` → `git pull --ff-only` → `git switch -c step/YT-4`. 열린 PR 0건.
- #189 main CI [51915596851](https://github.com/choise-hun/doloop/actions/runs/51915596851)·[자동 배포 51916338276](https://github.com/choise-hun/doloop/actions/runs/51916338276) 성공(SHA 일치), `ulevelp-00079-zc6` 트래픽 100%. 정기 cron은 12/27 00:15 KST라 아직 시각 전.
- 산출물: [구현 명세](../명세/YT-4_구현명세.md) · [화면계약](../명세/화면계약_곡목록정렬.md) · [시안](../명세/YT-4_시안.html). 모두 미커밋.
- 판정: `SongDto.lastDate`·`totalSeconds`로 서버·DB·API 변경 없이 된다. 단 `lastDate`는 곡 추가만 해도(0초 저장) 오늘로 바뀌므로 "아직 안 한 곡"은 `totalSeconds` 0으로 가린다(명세 §2.2).
- 시안 확인: Chromium 390·1150px 라이트, 390px 다크에서 정렬·거르기·폴더별 기억·빈 상태·A/B 전환 조작, 가로 넘침·스크립트 오류 0. 제품 코드·시험·빌드·커밋·push·PR 없음.

### 다음 행동 — YT-4

- 2026-12-26 사용자가 D1~D6 추천안을 전부 승인했다. 명세 §1·화면계약 §5에 반영함.
- 같은 Mac의 `step/YT-4`에서 미커밋 문서를 보존하고, 명세 §3 구현 → §4 타깃 시험 → 로컬 조작 확인 → 주니어 4단계 인계(하위 분할이 없어 그 4단계에서 전체 회귀 1회).
- 12/27 00:15 KST 이후 `video-titles-refresh`의 200과 `links` 응답을 확인해 여기에 적는다.

## YT-4 구현 — 2026-12-26 Mac Codex 시니어

- 착수 확인: step/YT-4 HEAD·origin/main·git ls-remote 모두 98108e4d, gh choise-hun 유지. 열린 PR·PracticePage.tsx 변경·열린 파일 없음, 기존 문서 5개 보존. 12/27 00:15 KST 전으로 정기 cron 미확인.
- 배치 약속(A안): 폴더·정렬 상자 중심선 일치, 기존 치수·글자 유지. 카드와 서랍의 기존 4항목 아래 최근·오래·아직 순, 3개 언어 잘림 없이 768×600에서도 끝 항목 도달. 걸러서 빈 카드의 안내 아래에만 글자 버튼, 서랍에는 안내만. E7에서 390·768·1150·1280 및 다크 확인.

| 상태 | 폭별 열 구성 | 맞춤 그룹 |
| --- | --- | --- |
| 로그인·곡 있음, 원래 빈 분류, 거른 결과 0곡, EDIT, 서랍·다크 | 390·768 한 열 아래 카드, 1150·1280 두 열 오른쪽 카드. 선택기 한 줄, 서랍 한 열 | `folderSelectors:center-y` (두 상자), 기존 126×44px·13px 카드 정렬 유지 |

### 인계 파일과 자체 diff 검토 (마감 종류: 중간 step 끝)

기준 98108e4d, 같은 Mac의 step/YT-4, staged 없음. 인계는 아래 14개만. 제품 6개·시험 3개·기존 미커밋 문서 5개다.

- `frontend/src/lib/songOrder.mts` — SongSortMode recent·stale 및 sortSongs의 선택적 lastDate, 복사본 날짜 정렬(양쪽 모두 무날짜 뒤, 동률 안정), isUnpracticed는 !(totalSeconds > 0). 기존 네 순서 유지.
- `frontend/src/lib/songSortMemory.mts` 신규 — readSongSort·writeSongSort. ulp:song-sort:<uid> 형식 검사, 재독 후 대상 폴더만 변경, custom 삭제, 목록 성공 시 사라진 분류 정리, 읽기·쓰기 불가 시 화면 기억 유지.
- `frontend/src/pages/PracticePage.tsx` — uid 대조 후 첫 렌더부터 계정별 모드·단일 임시 필터 사용. 분류·전체·미분류 저장, 아티스트·채널은 메모리에만 유지. 서랍은 __all 공유. 폴더 선택기로 전환하면 해제, 서랍의 곡 선택은 유지. 선택기 7개, 정렬·빈 상태 복귀 시 드러나는 순서와 포커스, 참조 선택기 비활성 유지. 아래 §3.4·3.5 대조 포함.
- `frontend/src/lib/i18n/ko.mts`, `frontend/src/lib/i18n/en.mts`, `frontend/src/lib/i18n/ja.mts` — 화면계약 §4.2의 세 언어 원문 그대로 practice.sortRecent, sortStale, unpracticed, emptyUnpracticedFolder, emptyUnpracticedAll, showAllSongs 각 6개 추가.
- `test/sl2_song_order.test.js` U1·U2, 신규 `test/yt4_sort_memory.test.js` U3, 신규 `test/e2e/layout/yt4.spec.js` E1~E7 및 저장소 실패·가상 폴더·지연 조회. 기존 시험 단언 변경 없음.
- `개발산출물/명세/YT-4_구현명세.md`, `개발산출물/명세/화면계약_곡목록정렬.md`, `개발산출물/명세/YT-4_시안.html`은 이전 세션 원본 그대로. `개발산출물/진행_YT_유튜브재생목록연결.md`에 이 절 추가, `개발산출물/인수인계_메모.md` 최상단 상태 갱신.

### 구현 명세 대조

- §3.4 PracticePage.tsx:322~337, 650~694, 960, 1803~1873, 2262, 2507, 3470, 3599. 보낸 날짜를 캡처하고 uid·세대 일치 성공만 대기열에 넣는다. 기존 날짜와 최댓값, keep이면 0초, 아니면 보낸 초를 합산한다. 재생 중 카드 목록은 고정하고 곡 전환 저장 완료·정렬/거르기·폴더 선택·서랍 열기 때 반영한다. GET 시작 당시의 저장 번호까지는 성공 응답으로 대체하고 그 뒤 반영분만 새 목록에도 적용한다. 계정 전환은 대기·요청 상태 폐기, 서랍 목록도 uid 대조. 추가 GET 없음. E5에서 keep 양쪽, 지연 GET 중 저장·정렬과 후속 조회, E6에서 동일 곡 ID로 계정 교체 확인.
- §3.5 ① :2596 currentNotInFolder는 원본 소속으로 판정. ② :2589~2592 카드·서랍 각각 custom·미필터이고 기존 편집 조건일 때만 곡 핸들. ③ :2420~2436, 2553, 3499 폴더 선택 목록은 원래 수, 상자·서랍은 거른 수. ④ :3595~3607, 3747~3761 원래 빈 상태와 거른 빈 상태 구분, 전체 전용 안내, 카드만 복귀 버튼. ⑤ EDIT 수정 진입·삭제 버튼·폴더 끌기 유지. ⑥ 미분류 포함 서랍 폴더 구성 후 필터, 0곡 줄 유지. E2~E4와 기존 practice·lb3-pinned 대조.

### 실행과 실제 결과

- Red: `npx playwright test yt4.spec.js -g '390 ko'` 1 실패(기대 7, 실제 4, /tmp/yt4-red.log). 중간 편집 스크립트 중단으로 카드 반영 전 재실행도 실패. 겹쳐 실행된 앞 검사의 서버 종료로 E7 9건 접속 실패, 이후 분리. E5·E6 초기 모의 재생과 저장 키 포커스 문제로 3건 시간 초과, 재생 API 대역·곡별 조회·재생 버튼과 단축키 포커스 수정 후 통과.
- `npm run build` exit 0 (tsc --noEmit + vite build, /tmp/yt4-final-build.log). dist/index.html → dist/assets/index-DVMJbTjM.js 및 저장 키 확인. Vite CJS·config.js·큰 청크 경고. RemoteBuild verify는 Node 전체를 포함하므로 이번 타깃 한정에서는 제외.
- `node --test test/sl2_song_order.test.js test/yt4_sort_memory.test.js` exit 0, 7/7, skip 0 (/tmp/yt4-unit.log).
- `npx playwright test 'layout/yt4.spec.js' 'layout/practice.spec.js' 'lb3-pinned.spec.js' --fully-parallel --workers=5` exit 0, Chromium 158/158 (YT4 21, practice 126, lb3-pinned 11), 34.1초 (/tmp/yt4-target.log).
- `bash /tmp/yt4check.sh` (PORT=3194 node server.js, LAYOUT_SHOTS=1 node /tmp/yt4-check.cjs) 로컬 빌드·모의 API 직접 조작. `test-results/layout-shots/yt4-{390,768,1150,1280}-{menu,empty,drawer,dark}.png` 16장 육안 대조. A안의 기존 상자·7항목과 마지막 항목 노출, 카드 안내 아래 글자 버튼, 서랍의 0곡 줄·일반 빈 상태와 거른 안내 구분, 다크 확인. 768×600에서 목록 끝이 하단 탭 위에 겹쳐 열리며 마지막 항목 클릭 가능. 빈 상태 checkLayout 실패 0, 폭 순서대로 경고 19·19·15·15 (G7b 14, G8 54, /tmp/yt4-check.log). 기존 컨트롤 높이·간격 외 새 글자 버튼도 390·768에서 기존 uBtn 32px로 권장 44px 미달. 승인 범위대로 CSS 변경 없음.
- `git diff --check` 통과. 초기 문서 5개 외 지정 제품·시험만 추가/수정. 커밋·push·PR·CI 대기·결과 파일·전체 회귀·배포, 실기기·실계정·운영 저장·서버 시험 미실행.

### 흐름 점검 (구현자 관찰, Q1~Q13·F1~F5 최종 사용자 판정 대기)

- F1 기존 폴더 옆 정렬과 서랍의 정렬에서 마지막 항목 확인. 걸러서 비었을 때 카드의 모든 곡 보기 노출.
- F2 Jazz 3곡 → 2곡, Blue 선택 시 해당 영상 URL로 전환. Pop 0곡, Empty와 다른 안내. 저장 중 목록 고정 확인.
- F3 End → Esc 취소, 모든 곡 보기 → 오래 안 한 순 복원 및 folderSortSelect 포커스(4폭). 순서를 다시 선택해 필터 해제.
- F4 분류 지정 후 아직 안 한 곡 열기 5회(폴더 2 + 거르기 2 + 곡 1), 오래 안 한 순 2회 후 곡 1회, 기억 후 곡 1회. 전체 복귀 2회, 빈 카드 버튼 1회.
- F5 원래 빈 분류·필터 0곡·저장소 쓰기 실패·지연 응답·계정 전환·참조 제한·768×600 끝 항목 확인. 삭제 버튼 노출과 수정 진입은 E4, 실제 운영 데이터 삭제 없음.

### 다음 행동 — 주니어 4단계

같은 브랜치에서 위 인계 파일만 검토하고 하위 분할 없는 중간 step 끝으로 전체 회귀 1회. 시니어 세션의 게시 실행은 금지됐으며 다음 주니어 4단계에서 공통 완료 규칙과 사용자 지시를 따른다. main PR·CI·리뷰·결과 기록 후 사용자 머지 대기. 12/27 00:15 KST 이후 video-titles-refresh 200과 links 응답 확인, 만료 기한과 함께 진행 파일 완료 이동 판단.

## YT-4 4단계 — 2026-12-26 Mac 주니어(Claude)

- 시작 확인: 인계 14개·HEAD·origin/main `98108e4d`·gh choise-hun 일치, 열린 PR 0건. 승인 D1~D6과 §3.4·§3.5를 코드·시험과 대조했고 제품 수정은 없다.
- 전체 회귀 1회: Node 682 통과·5 건너뜀·실패 0, Kotlin 558 통과, E2E 1,877 통과. 로컬 390·1280px 조작 확인. 상세와 PR·CI·리뷰는 [결과/YT-4.md](../결과/YT-4.md). [PR #190](https://github.com/choise-hun/doloop/pull/190) 제품 head `13a61277` CI 통과, Codex 지적 0건.
- **완료 이동 보류:** 구현 Step은 모두 끝났지만 첫 정기 cron(12/27 00:15 KST)의 200·`links`를 아직 볼 수 없다. 만료 처리(YT-3a)가 운영에서 도는 증거이므로 확인 전에는 이 파일을 `완료/`로 옮기지 않는다.

### 다음 행동 — YT 마감 확인

1. 사용자 PR 머지 → main CI·자동 배포 성공, 새 리비전 트래픽 100% 확인.
2. 12/27 00:15 KST 이후 `video-titles-refresh` 200과 `links` 응답을 확인해 여기에 적는다.
3. 둘 다 정상이면 `git mv`로 이 파일을 `완료/`로 옮기고 완료 줄과 인수인계 메모를 맞춘다. cron이 실패하면 원인 판정을 시니어에게 인계한다.

## YT 마감 확인 — 2026-12-27 Mac 주니어(Claude)

- PR #190 머지(`f1dd114d`)와 배포 `ulevelp-00080-wj4` 뒤, PR #191(AK-3) 머지(`32b98dd9`)로 다시 자동 배포되어 cron은 `ulevelp-00081-588`(트래픽 100%, YT-4 포함)에서 돌았다.
- 12/27 00:15:02 KST `video-titles-refresh` 200, `links=LinkRefresh(due=0, refreshed=0, failed=0)`. `failed:`·ERROR·5xx 로그 0건. 상세는 [결과/YT-4.md](../결과/YT-4.md)의 "정기 cron 확인".
- 기준 충족으로 이 파일을 `완료/`로 옮겼다. 갱신 대상이 있는 실행은 아직 없어 계획 §4에 남겼다. 다음 행동 없음.
