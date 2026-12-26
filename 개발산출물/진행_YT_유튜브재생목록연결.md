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

## YT-1 종료 시점

- 2026-12-26 Mac Claude 주니어 4단계: 검토(수정 없음), 전체 회귀 Node 677·Kotlin 534·E2E 1,813 통과. 상세는 [결과](결과/YT-1.md). [PR #185](https://github.com/choise-hun/doloop/pull/185) CI 6개 통과·리뷰 지적 0건. 명세 원본은 내용 변경 없이 커밋.
- PR #185 머지 확인은 아래 YT-2 기록 참조.
- 실제 YouTube 계정의 항목 수 반영 지연·운영 할당량·실제 노션 전송·운영 DB 미검증. YT-2 화면과 YT-3 값 구분·만료 작업은 미구현이다. 확인 사이에 자동 공개를 켰다 꺼서 서버가 관찰하지 못한 경우에는 §5.3대로 비공개 상태에서 반영될 수 있다.
- YT-1 운영 배포일 미정. 배포 시 여기에 일자를 기록하고 **배포 후 21일 이내 YT-3 만료 처리 배포**를 확인한다. 기한을 못 지키면 명세 §4의 연결 중지·기록 정리 조건을 적용해야 한다. 이번 세션에는 실행하지 않았다.

## YT-2 시안 검토 · 2026-12-26 Mac 시니어

- 사용자 지정 선행 절차 완료. 작업 전 `step/YT-1` 깨끗함. `gh api user` choise-hun, `gh pr view 185 --json state,mergedAt,baseRefName,mergeCommit` main MERGED(03:20:32 UTC). `git switch main` → `git pull --ff-only`(e53b65d6 → 78758615) → `git merge-base --is-ancestor 78758615525a7160e32a2ea01b6fd516bb7d9d36 HEAD` → `git switch -c step/YT-2` 성공. 게시 없음.
- 인수인계 §2와 루트 진행 파일 3건 대조. CD에는 PracticePage 언급이 없고 DC의 수정 기록은 완료한 DC-3a·3b 등 과거 작업이다. 열린 PR 없음. 문서상 동시 수정 없음. 구현 전 다시 확인한다.
- [YouTube 공식 도움말 Android](https://support.google.com/youtube/answer/3127309?co=GENIE.Platform%3DAndroid&hl=ko)와 [iOS](https://support.google.com/youtube/answer/3127309?co=GENIE.Platform%3DiOS&hl=ko) 확인. 소유자가 프로필 사진 → 재생목록 → 모두 보기 → 대상 → 수정 → 공개 범위 → 일부 공개 → 저장. PC의 Studio 경로와 링크 소지자의 열람·재공유 가능성도 반영했다. 실제 계정 설정 변경 없음.
- [HTML 시안](명세/YT-2_시안.html) 01 기존 가져오기 선택·안내·오류, 02 분류 상태 6종·메뉴·해제, 03 공개 전 안내, 04 한도와 미조회 수 분리, 05 검색 위치 A/B. 새 탭 동작은 시안에서 모의 처리한다. 근거는 명세 §1·§2.2·§3.4·§5.4·§6, frontend/src 기준 components/community/PlaylistImportModal.tsx:189–356, pages/HomePage.tsx:919, pages/PracticePage.tsx:3314–3392,3872, components/community/MySharesPanel.tsx:105–122,196–227, components/layout/GlobalSearch.tsx:223–245.
- 사용자 답변 “확정”으로 01~04 배치·문구와 05 추천 A안 확정. 기본 해제, 찾지 못하면 안내 펼침, 폴더 머리 ⋯ 및 비정상 상태만 표시, 공개·자동 연동 켜기와 해제 전 확인, 한도·미조회 분리. 검색어가 있으면 앱 결과와 무관하게 입력 아래 외부 링크를 둔다. B는 비교용이다.
- [화면계약](명세/화면계약_유튜브재생목록연결.md) §1~6 작성. 승인된 HTML은 원형 유지. 서버 응답상 간격 내 200은 전체 확인 증거가 아니며 linked만 늘면 새 곡 알림 없이 갱신한다. 문서 상대 링크·근거 ID·UTF-8/LF·공백 및 git 범위 확인. 제품·테스트·서버 변경, 빌드·회귀·배포, YT-3·4 미실행.

## 다음 행동 — YT-2 시니어 구현

- 같은 Mac `step/YT-2`의 미커밋 시안·계약·진행 기록을 보존한다. #185 머지와 main 동기화는 완료했다. 현 브랜치·변경과 활성 진행 파일의 PracticePage.tsx 충돌을 재확인한다.
- 화면계약 §6에 따라 배치 spec 실패 확인 → 승인 화면 및 YT-1 호출 구현 → 타깃 테스트·웹 빌드 산출물·로컬 조작과 캡처 검토 → 진행 기록·주니어 4단계 인계. 전체 회귀·커밋·push·PR·CI·결과 파일은 주니어 범위다. 서버 계약 변경·배포·YT-3·4 제외.

## YT-2 시니어 구현 · 2026-12-26 Mac

- 사용자 지시로 위 다음 행동을 실행했다. 시작과 종료 모두 `step/YT-2`, HEAD `78758615525a7160e32a2ea01b6fd516bb7d9d36`. 기존 진행 기록에 이어 썼고 미추적 시안·화면계약은 그대로다. 인수인계의 YT-1 머지 대기 표시는 위 머지 확인 기록으로 대체한다. 활성 CD·DC·YT 기록, `git worktree list`, `gh pr list --state open`(0건), `lsof` 및 편집 직전 PracticePage.tsx SHA-1 `420fed8b2b86c9ecb73e5095502e4074a94f0895` 재확인. 동시 변경 징후 없음.
- 입력은 [구현명세 §5.4·6](명세/YT_구현명세.md), [시안 01~04·05 A](명세/YT-2_시안.html), [화면계약 §1~6](명세/화면계약_유튜브재생목록연결.md). 서버 SongRoutes.kt:134–181, PlaylistLinkService.kt:22–30,192–198과 대조. 소스는 아래 frontend/src 기준 15개, 테스트는 4개다. 서버·DB·의존성 변경 없음.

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
- [시안·로컬 같은 폭 대조판](../test-results/layout-shots/yt2-review.html)과 `test-results/layout-shots/yt2-{폭}-{01,02,02-confirm,03,04,05}[-ref].png` 및 404·dark·short·pro는 Mac 로컬 증거이며 Git 제외다. `node /tmp/yt2-review.cjs`로 시안 캡처와 비교판 생성, 이미지 52개 누락 0. 구현자 육안 검토에서 폴더 EDIT 옆 ⋯와 메뉴, 선택기 아래 사유·해제, 공개 행 아래 두 문장, 결과 숫자 열, 검색 입력 바로 아래 링크 확인. 시안은 검토용 모음, 제품은 기존 창·분류 기본값과 실제 화면 맥락을 유지하고 테스트 데이터가 다르다. 짧은 창의 긴 안내는 본문 스크롤로 제출까지 도달한다. 미리보기 후 연결 3회, 폴더 확인 2회·해제 3회, 공개 확정 2회. Q1~Q13·F1~F5 사용자 판정 대기, 자체 채점하지 않았다.
- 미실행 범위는 실계정 YouTube·실서버·실기기·전체 회귀·Git 게시·CI·배포·YT-3·4. YT-1 서버 선행 필요. 서버 확인 사이 공개 경합과 운영 기한은 위 YT-1 제한을 따른다.

## 다음 행동 — YT-2 주니어 4단계 (중간 step 끝)

- 현재 브랜치의 기존 시안·화면계약·진행 파일 및 위 변경 19개, 총 22개를 보존·검토한다. 기존 시안 재승인은 필요 없다. 화면 비교판을 사용자 판정에 제공하고 결과에 기록한다. 전체 회귀는 이 단계에서 1회, 결과 파일과 진행·인수인계 갱신, 해당 작업만 커밋·push·main PR 후 `bash ~/config/bin/pr-wait.sh <PR 번호>`로 최신 CI와 리뷰 판정까지 수행한다. 머지·배포·서버 계약 변경·YT-3·4는 제외한다.

## YT-2 주니어 4단계 · 2026-12-26 Mac

- 03 공개 경고의 줄바꿈·글자색·단어 끊김 3건만 수정(ko·en·ja 문자열, `Community.module.css`). 전체 회귀 Node 677·Kotlin 성공·E2E 1,832 통과, 수정 뒤 영향 E2E 294 통과. 상세·PR·CI는 [결과](결과/YT-2.md).
- 다음: PR 머지 → YT-3 명세(시니어). YT-1 운영 배포 전후 21일 기한을 확인한다. Q1~Q13·F1~F5 사용자 판정 대기.

## YT-2 3-P · 2026-12-26 Mac 시니어(Claude)

- PR #186 Codex P2 타당, 수정 완료(미커밋, 기준 head `f9c1a963`). 변경: `frontend/src/components/practice/usePlaylistLinks.tsx`, `test/e2e/layout/playlist-links.spec.js`(6건 추가, 해제·계정 전환 시험의 단언 보강). 내용·검증은 [결과 §결함](결과/YT-2.md).

### 다음 행동 — YT-2 주니어 4단계 (재게시)

- 위 2개와 문서 3개(결과·진행·인수인계)를 한 커밋으로 `step/YT-2`에 push해 PR #186을 갱신한다. 제품 코드가 바뀌었으므로 전체 회귀를 다시 1회 실행한다(서버 무변경이라 Kotlin 제외).
- `bash ~/config/bin/pr-wait.sh 186` → [Codex 스레드](https://github.com/choise-hun/doloop/pull/186#discussion_r5058711284)에 판정·커밋·시험을 답글로 달고 resolve. 머지는 사용자.
- 그 뒤 YT-3 명세(시니어). YT-1 운영 배포 후 21일 기한 확인.

## YT-2 주니어 4단계 (재게시) · 2026-12-26 Mac

- 3-P 수정 검토(추가 수정 없음). 전체 회귀 Node 677·E2E 1,838 통과(Kotlin 제외). PR #186 갱신, CI·리뷰 결과는 [결과](결과/YT-2.md).
- 다음: PR #186 머지·main 동기화 → YT-3 명세(시니어). YT-1 운영 배포 후 21일 기한 확인.
