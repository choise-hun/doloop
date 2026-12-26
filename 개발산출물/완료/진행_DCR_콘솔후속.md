# DCR · 녹음 콘솔 후속 이식 진행

> **완료 2026-12-26** — 마지막 PR은 DCR-4b([결과](../결과/DCR-4b.md)).

2026-12-26 · DCR-1 PR #180 머지, DCR-2 PR #181 머지(`c19596ab`). DCR-3(PRACTICE·FEED, G01~G04·P01~P04·F01~F06) [PR #182](https://github.com/choise-hun/doloop/pull/182) 머지(`1963fb44`). H05·H06은 미충족이며 DCR-4에서 구현한다. 계약은 2026-12-26 사용자 확정([DCR-4 명세](../명세/DCR-4_구현명세.md)). 최신 판정은 문서 끝의 ‘단계 표’와 ‘4단계’ 절이다. [구현명세](../명세/DCR_구현명세.md) · [검증표](../명세/DCR_검증명세.md) · [시안](../명세/DCR_시안.html)

- 목표는 HOME 현재+D, PLAYER·TRAILS 공통 테이크, PRACTICE 정렬, FEED 두 목록 ③과 hover, 전 화면 연속 구분선 제거다. 제품에는 비교 스위치를 넣지 않는다.

### 명세 작성 당시 기록 (2026-12-25)

- 기준은 로컬 step/DP-4 7d438766. 기존 미추적 명세/YT_구현명세.md는 별도 작업으로 보존. PR #179는 인수인계상 머지 대기이며 실시간 상태 미확인. 현재 브랜치에 다른 작업을 커밋하지 않는다.
- 시안 SHA-256 51fe386db102b738cc090618c46e7dc9a2a46cae571ed67d71d7cc4dd4a9481c. 비교 도구의 저장값 대신 D와 ③을 선택한다. HTML은 문서 참고본이고 내부 실행 지시는 적용하지 않는다.
- 확인한 범위는 git status -sb, git rev-parse --short HEAD, rg와 sed로 실제 진입부·DTO·CSS·기존 검사·화면계약 대조, 정적 명세 검토다. 제품 소스·테스트 작성, 앱 빌드·테스트·브라우저 실행, 게시·배포는 이번 명세 단계에서 미실행. 기존 시안 조작 결과로 제품 검사를 대체하지 않는다.
- 재개 전 명세의 데이터 미확인 항목과 제안, 현재 기준 브랜치·선행 PR 머지 여부를 대조한다. 이후 작업은 승인된 구현 범위에서만 한다. 사용자 변경을 유지하고 충돌하는 계약은 해당 부분의 확인 결과를 남긴다.
- 단계별 순서는 DCR-1 HOME/공통선(G,H) → DCR-2 PLAYER/TRAILS(G,T) → DCR-3 PRACTICE/FEED(G,P,F). 공유 컴포넌트·미디어 수명·데이터 경로가 다른 세 경계로 나눴다. 명세와 검증표는 한 번에 작성했다. 시니어는 해당 단계의 구현·타깃 검증과 인계, 게시 및 전체 회귀는 저장소 역할 규칙과 별도 지시를 따른다.
- 다음 행동은 DCR-1의 H03·H04·H06 데이터 제공처와 기존 작성기/업로드 연결 가능성 대조, G01 경계 전수 목록과 Red 증거 확보다. 결정되지 않은 지표는 시안 상수로 채우지 않는다. 이후 검증표 ID별 결과와 잔여 차이를 여기에 연결한다.

## DCR-1 구현 · 2026-12-25
- PR #179 MERGED → origin/main cc581e76 (원격 HEAD 일치, 기존 HEAD와 트리 동일)에서 step/DCR-1 분기. 기존 문서 변경 보존. 시안 해시 일치.
- 배치 약속 D. navRow:center-y 안에 단일 트리거, LOAD 닫힘 0행/열림 전체 폭. 1000 이상 24px 간격 12열 기준 homeSummary:top,bottom@1000 7+5, homeChannels:top@1000 3×4, homeTools:top@1000 4×3, OUT 전체. 미만 동일 순서 한 열. 반복 행 사이 다음 행 윗선만, 마지막 아래 없음.

### 2026-12-26 · 시니어 검증 및 재개

**부분 완료.** 사용자 요청은 DCR-1 구현과 G01~G04·H01~H06 타깃 검증까지다. 제품과 검사는 로컬 step/DCR-1, HEAD cc581e76, 스테이징·게시 없음. DCR-2·3, 서버·DB·권한·API 변경, 실서비스 쓰기 없음. 기존 DCR 명세·시안, YT 명세, 계획 변경을 보존했다. 인수인계 메모는 기존 DCR 행 상태만 갱신했다.

- 증거는 [시안/제품 90장 대조](../../test-results/dcr-1/index.html)와 [코드·검사 30파일 전체 diff](../../test-results/dcr-1/changes.patch)에 있다. 아래 로그 이름 기준은 `test-results/dcr-1/`이다. Git 무시 경로의 로컬 증거라 다른 PC로 자동 이전되지 않는다.
- Red는 변경 전 빌드 `base`, `red`(닫힘 input 1개, homeSummary 0개), `lines-red`(Sunny 양쪽·PLAYER 1px, FEED 2px), `chords-red`(CORE에 실제 진입해 1px), `prog-red`(검색 아래 1px), `tab-red`(LOGS 1px, TRAILS 11px 어긋남), `close-red`(숨길 HOME 제목이 static)이다. 초기 PRACTICE 셀렉터 미발견은 선 검출 증거에서 제외했다.
- `npm run build` 종료 0 (`build-final`, tsc 및 Vite 3.91s). config.js 비모듈, Vite CJS·청크 크기 경고. `artifacts`에 dist/index.html 및 참조 JS·CSS의 크기·SHA-256·서빙 바이트 일치 3건. `node server.js`로 SPA dist 사용. `node --test test/r1_home.test.js test/rz2_deploy.test.js` 종료 0, 13/13 (`nodefinal`). `node --check 개발산출물/자료/csp_check.js` 및 `git diff --check` 통과. CSP 스크립트 전체 실행은 안 했다.
- Chromium ko-KR·Asia/Seoul, 모의 API. `npx playwright test test/e2e/home-{category,recent-take}.spec.js test/e2e/layout/{home,shell,notes,progressions,practice,dcr-home,dcr-lines,log}.spec.js test/e2e/notes-workspace.spec.js --workers=9` 종료 0, **451/451** (`verified`). `npx playwright test test/e2e/community.spec.js -g 'DCR H|CM-6 |CM-7 |CM-1 홈|CM-2 홈|홈 보존'` 종료 0, **7/7** (`commfinal`). 두 결과에 skip·재시도 없음. 중간 `target` 408/410의 썸네일 0 높이 2건은 고정 영역·이미지 실패 표시 후 `f3log` 및 최종 통과. 전체 Node 회귀를 포함한 RemoteBuild verify, 전체 회귀, 모바일 네이티브 빌드·배포·PR·CI·외부 리뷰 미실행.
- 실제 로컬 게스트는 `local.cjs` → `localfinal`. 1280×800, 390×844, 768·1150·320·821×900, 500 미만 hasTouch 탭, 나머지 마우스. 열기→한글 입력→Esc→재개→영상 미리보기→닫기→분석·합산·랜덤→TODAY→TRAILS→뒤로. 여섯 폭 scrollWidth 일치, 최종 console error·pageerror 0. 초기 존재하지 않는 테스트 영상의 썸네일 404는 유효 영상 ID로 재검사. 실제 영상 재생·실계정 쓰기는 하지 않았다.
- 모의 로그인 화면과 시안은 `mock.cjs`·`mockfinal`, 공통 화면은 `lines.cjs`·`lineShots`, 진행 검색은 게스트 시드 `prog.cjs`·`progShots`. 재현 시 저장소 루트에서 서버 실행 후 해당 스크립트의 /tmp/dcr1 출력 폴더를 준비한다. 4폭×2테마와 시안 D·③의 HOME 열림/닫힘 대조. 390 적층·1280 섹션 순서, 상단 + 위치, 독립 재생 줄, 초점 테두리를 확인했다. 시안의 가상 데이터·기기틀·스위치는 제외했다. 긴 제목은 말줄임과 원문 title, 기존 썸네일과 모드 상세·큐레이션은 유지했다. 실파형은 재생 후 디코딩 성공 때만 보이고 초기에는 진행선이다. 시안과 동일 계정/수치 또는 픽셀 일치 판정과 독립 검수는 남아 있다.

### ID별 진입점·동작·실패 복구

F는 frontend/src, E는 test/e2e, DH·DL은 E/layout/dcr-home.spec.js·dcr-lines.spec.js. 상태는 행의 전체 조건 기준이다. 통과한 일부 케이스는 잔여 조건과 구분한다.

| ID | 제품 경로 및 이전 → 현재 | 검사·실측·잔여 |
|---|---|---|
| G01 | F/pages/HomePage.module.css:1,91, F/components/practice/PlayerConsole.module.css:180, chords/PracticeConsole.module.css:139, songRecord/PracticeSessionCard.module.css:398, community/Community.module.css:1511, community/EpisodeLogFeed.module.css:18, notes/NotesHeader.module.css:19, F/pages/{LogPage:38,105,CommunityPage:163,NotesPage:499,ProgressionsPage:236}.module.css. 행 외곽→다음 행 윗선, 조작부 밑선·시트 공용 메모 외곽·두 패널 외곽·선반 선 제거, 검색 포커스와 선택선 유지 | DL:5,52,64,78,118. Sunny 12.10 무녹음·12.25 녹음, 빈칸·입력·포커스·PATCH 대기→500→재시도 저장 후 밑선 0. CORE·PLAYER 밑선 0, FEED 첫 선반 0, 진행 검색 0·통계와 목록 각 2px. LOGS·TRAILS 1px 기준선과 활성 하단 차 0. 밝고 어두운 HOME 반복 행 22px 범위 5개 x 표본 1px, 가짜 shadow 검출·복구. **미실행** 모든 경계의 전폭 픽셀/가상요소 탐색과 별도 PLAYER 시트 메모 전 상태. |
| G02 | F/pages/HomePage.tsx:585,610,672,726 및 AppShell.tsx:176. 기존 navRow 유지, 1000 이상 7+5·4채널·3도구, 미만 동일 DOM 적층 | DH:22,86, E/layout/{home,shell,log}. 320·374·390·767·768·820·821·999·1000·1150·1280, ko/en/ja·라이트/다크 긴 글. 가로 넘침 0·중첩 0·24px 간격·상하단 오차 ≤1px. 모의 4폭 CDP 배율 2 확인. **미실행** 전 화면 모든 조합의 키보드 순회·회전·200% 글자 재배치. |
| G03 | HomePage.tsx:354,382,902 및 HomeLoad.tsx:14. 인증 복원 후 uid·세대별 재마운트, 읽기별 응답 폐기·재시도, 쓰기 취소·오디오 및 blob 정리 | DH:57, E/home-recent-take WP2-E4, notes-workspace 계정/권한 검사. A→B에서 초안·첨부 및 늦은 A 녹음 없음, OFF 숨김, 게스트·일반·PRO 및 NOTES owner 모의. **미실행** HOME 전 구역 역순 성공·실패 및 실계정 A/B 소유권. |
| G04 | HomePage.tsx:902, HomeLoad.tsx:68. 독립 읽기 재시도와 단일 제출, 생성 응답 불명 시 NOTES 확인 | DH:71,109 및 notes-workspace:1070,1122. 뒤로·재진입·빈값·달력 503 후 해당 조회만 재시도, 이중 클릭 POST 1, 응답 유실 동일 본문 재전송 차단. **미실행** 모든 직접 링크 및 중복 재생/모달 조합. |
| H01 | AppShell.tsx:40,176 및 AppShell.module.css:55, HomeLoad.tsx:14,107. 상시 입력 → 검색 앞 HOME 전용 토글, 계정·탭 유지 | DH:8,57,86,148. **통과** 닫힘 input 0, 열림 포커스, aria, Esc/닫기와 위치 복구, 초안·검색·계정 변경·비로그인. |
| H02 | HomeLoad.tsx:55,68,107. URL 전용 → 파일 우선·공백 PLAYER·영상 연습/영상 노트·목록 가져오기·본문. native input 재연결 및 조합 Enter 제외 | DH:8,42,71,86, E/community CM-6/7, notes-workspace:1070. **통과(Chromium 모의)** 일반·짧은·혼합 URL 인코딩, 목록 분리, 붙여넣기 허용/거절, 파일 제거 후 원문, 조합 이벤트 0·확정 1. 실물 IME 미검증. |
| H03 | HomeLoad.tsx:68,143 및 F/components/notes/NoteUploadDialog.tsx:41,348. 글/링크는 encodeBody paragraph→createNoteDoc→note.html?doc, 파일은 initialFile로 기존 검증·업로드·부분 재시도 유지, 확인된 첨부 후 닫을 때 문서 이동 | E/notes-workspace:1070,1092,1122. 모의 한글·URL 본문 각 POST 1·재열기, 선택창 cancel 버블링·취소 후 파일 1개 문서와 첨부 POST 각 1. **차단** NoteWorkspaceRoutes.kt:149–155에서 document+body 거절, NoteDocService.kt의 body 수정도 block 전용. 동시 입력은 두 값 유지하고 안내, 무단 별도 문서 생성 없음. 실DB·Drive·권한·용량의 HOME 전체 통합 미실행. |
| H04 | HomePage.tsx:361,508,585. 날짜 합치기 → 현지 월~일 calendar.totalSeconds 일별 초, 오늘 분 내림, 양수 날짜 수/7, 작심삼일. 로컬은 날짜만 표시 | E/layout/home:212, DH:109. **통과(조회 가능 기간)** 0/1/1199/1200/2399/2400초→0/1/1/2/2/3, 미래 0, 오늘 마지막만 주황, 월말·월요일 자정 및 중복 세션. SessionService.DEFAULT_CALENDAR_DAYS 84일 첫날까지 연결되면 정확한 연속 일수·주기 미확정으로 —. |
| H05 | HomePage.tsx:408,558,585,610,672. 제목·썸네일·이동 → 단일 요약 링크, 보조 재생은 형제. 최신 세션 loops, 곡 lastDate, takes.length·recordedAt 최신, 재생 시 loadPeaks | DH:126, E/layout/home UXN, E/home-recent-take. 좌표·Enter별 한 번, v/t/a/b/r 유지, ±5 양끝 0/45, Drive·서버 오류 후 재발급. **차단** SongSessionDto에 연습 시각이 없어 날짜만 표시. 녹음 시각으로 대체하지 않음. 실제 만료 URL은 미실행. |
| H06 | HomePage.tsx:46,569,672,726,847,922. BETTER/VAULT→PLAYER·PRACTICE·NOTES·FEED. 곡/모드 3개와 보관함·나머지 모드, AI·문서 통합 최신 3개, 공개 기록 3개. CUE 실제 코드 피치·합산/레퍼런스/분석·다시 뽑기·연주, BANK 설정·분류 수, ON AIR 첫 첨부 cardAudio. OUT 기존 NOTION 대표·연습·노트, 미설정은 settings.html#links | DH:22,71, E/home-category C4a, E/community:2725, CM-1/2/6/7, CMR3-3, CV4-E6. 링크·관리·큐레이션·재생 요청 대상 확인. **차단** 채널별 주간 분·분모·신규 공유 수 없음. 20칸 미점등·—, 곡/노트는 현재 전체 목록 수. 별도 세 번째 저장 키 없음, 기존 대표 링크 산출 유지. 채널별 0/1/3 전 조합과 실제 소리 미검증. |

### 변경 대응과 다음 행동

- E/layout/home.spec.js는 상시 폼·두 카드 16px·사방선·5곡·별도 이동·RECENT 고정 높이·취향 좌우를 D 토글·24px·윗선·3곡과 보관함·한 링크·형제 재생 줄·CUE 적층 검사로 교체했다. E/layout/log.spec.js는 패널 1px 외곽 대신 0과 20px 간격을 단언한다. E/home-category.spec.js는 + 대신 설정 접근명과 분류 이름·곡 수를 분리한다. E/community.spec.js는 입력 전 열기, E/home-recent-take.spec.js는 ±5, E/notes-workspace.spec.js는 생성·취소·재열기·응답 유실, DH·DL은 신규 직접 검사다. test/r1_home.test.js는 동적 NOTES ID, test/rz2_deploy.test.js는 native input 소유 파일, 개발산출물/자료/csp_check.js는 D 열기·영상 노트 URL·미설정 링크를 따라간다.
- F/lib/i18n/{ko,en,ja}.mts는 새로 시작·닫기·입력·붙여넣기·파일 첨부/제거·연습·영상 노트·저장/업로드·동시 저장 불가·거절·저장 확인·집계 단위·재시도·분류 생성·빈 곡 안내를 갱신했다. 각 언어 원문·DOM ID·CSS 선택자와 행별 변경은 changes.patch 참조.
- 재개는 시니어 DCR-1 잔여 검증부터 한다. 동시 저장 방식 및 미제공 집계·시각에 대한 사용자 결정 전 기존 계약과 보류 표기를 유지한다. 격리 API/DB에서 소유권과 실패 복구, 선 전수 및 접근성 잔여 증거를 보완한다. 미확인 조건을 전체 통과로 올리지 않는다. 승인 없이 DCR-2·3·게시나 전체 회귀로 넘어가지 않는다.

### 2026-12-26 · 시니어 마무리 판정

**DCR-1 인수 보류.** 앞의 재개 지시 중 사용자 결정 대기는 [구현명세 §4.1](../명세/DCR_구현명세.md)과 [검증명세 추가 인수 조건](../명세/DCR_검증명세.md)으로 대체한다. 이번 세션은 결정 기록·잔여 검증만 승인됐다. step/DCR-1 cc581e76에서 기존 미커밋 제품·테스트·계획·시안·YT를 보존했다. 갱신한 문서는 위 두 명세와 이 진행 파일, 인수인계 메모의 활성 행이다.

#### 재현과 증거

아래 D는 [test-results/dcr-1/closeout](../../test-results/dcr-1/closeout/)이다. 로컬 무시 경로라 PC 간 자동 이전되지 않는다. 저장소 루트에서 `D=test-results/dcr-1/closeout`, `node server.js` (127.0.0.1:3000, 기존 SPA dist), Chromium ko-KR·Asia/Seoul·모의 API. 기존 artifacts의 HTML·JS·CSS SHA-256 3건을 서빙 응답과 재대조해 일치했다. 시안 SHA-256도 동일하다.

- `npx playwright test test/e2e/layout/dcr-{home,lines}.spec.js test/e2e/home-recent-take.spec.js --workers=4 --output="$D/rerun"` 27/27, target.log. `npx playwright test -c "$D/pw.cjs"` 9/9, final.log. 이 중 4개는 H04 현행 동작 관찰이며 신규 요구 통과가 아니다. `npx playwright test -c "$D/red.cjs"` 종료 1, streak-red.log 두 경계 모두 from/to 요청 미발생.
- JDK 21, 로컬 Gradle과 remote-docker 임시 PostgreSQL 16.16. D/docker는 테스트 컨테이너의 루프백 포트만 SSH로 전달했다. `PATH="$PWD/$D:$PATH" JAVA_HOME=$(/usr/libexec/java_home -v 21) ./gradlew --no-daemon test --tests ulevelp.note.NoteWorkspaceApiTest --tests ulevelp.note.NoteFileApiTest --tests ulevelp.session.SessionApiTest --tests ulevelp.song.SongApiTest` 종료 0, backend.log와 TEST-*.xml 9+12+13+25=59건, 실패·오류·skip 0. 테스트 JWT·FakeStorageClient 사용. 브라우저와 DB를 하나로 연결한 실계정 통합이나 실제 Drive 증거는 아니다.

#### 공통 검증

- **G01 실패.** `node "$D/screens.cjs"`의 logs390light/dark.png 및 같은 이름 JSON. community.html#logs 390×844에서 x=74,100에 탭 기준선 y=335와 첫 카드 윗선 y=350이 각각 1px, 사이 14px은 빈 배경이다. 두 테마 모두 확인했다. 활성 탭 선택선 밖이다. F/components/community/EpisodeLogFeed.module.css:13 및 EpisodeLogCard.module.css:11. 기존 선택선 정렬 검사만으로는 잡히지 않는다. `python3 "$D/pixels.py"`는 128장 전폭에서 RGB 차이 4 초과·연속 60px 이상·두께 1~3px·간격 21px 이내 후보를 추출했다(pixels.json). 106장에 후보가 있고 컨트롤·포커스도 포함하므로 결함 수로 세지 않는다. 화면 밖·짧은 선·먼 경계까지의 전수 판정은 남아 있다.
- **G01 메모 부분 통과.** memo.spec.js, player/day 및 10/25로 시작하는 PNG 48장. Sunny 12.10 녹음 0·12.25 1건, PLAYER와 TRAILS의 실제 세션 카드에서 빈값·포커스·입력·PATCH 대기·500·재시도 성공 × 두 테마. 카드와 textarea 밑선 0, 실패 시 리프 보존, 각 2회 요청. F/components/songRecord/SongRecordParts.tsx:494 및 PracticeSessionCard.tsx:426. PlayerSheets.tsx:159의 녹음 시트에는 별도 메모 입력이 없어 시트 메모 자체는 미확인이다.
- **G02 실패.** screens.cjs → screens2.log, *-tabs.json. HOME·TRAILS·PLAYER·PRACTICE CORE·FEED·LOGS·NOTES·진행 모음. 390×844 → 844×390 → 390×844, 768·1150×900, 1280×800. 일반 40조합 페이지 넘침·버튼/링크 중첩 0. 390에서 Tab으로 BODY 복귀까지 277개 정지점에 focus-visible, 양수 크기와 outline 또는 shadow 관측. 시각 순서·가림 전체 판정은 남았다. 각 HTML 요소의 계산 글자 크기를 2배로 설정한 모의 재배치에서 390폭 PLAYER 422px(+32), PRACTICE 557px(+167). player390zoom.png·practice390zoom.png에서 하단 탭 글자 충돌 확인. OS 글자 확대·실기기 회전과 구별한다. 최초 screens.log의 style 태그 CSP 거절은 제품 실패에서 제외했다.
- **G03 부분 통과.** `node "$D/home.cjs"` → home3.log. 계정 B의 세션과 /me ID를 함께 바꿨다. 곡·세션·AI 노트·문서·진행·공개 기록·분류·큐레이션 8요청을 보류해 B 조회 후 역순으로 해제하고 곡 상세는 별도로 보류했다. A의 200/503 각각 B의 주요 영역 텍스트 불변, A 표식·반복 수 잔류 0. 최초 /me를 A로 둔 fixture는 B 큐레이션 재조회가 없어 제외했다. API 소유권은 NT1-D1·NF1-V2·L8 등으로 별도 확인했다. 실제 인증 전환·모든 미디어 조합은 미확인이다.
- **G04 부분 통과.** screens2.log 8경로 직접 진입·새로고침 후 대상 확인(CORE는 버튼 선택). home3.log에서 가져오기 연속 클릭 후 모달 1개, Esc 뒤 1개 유지, #playlistClose 후 0. PlaylistImportModal.tsx:222,355. Esc 닫힘은 통과로 세지 않았다. double.spec.js는 최근 녹음 최초 더블클릭에 URL 1회·play 1회, 이후 단일 정지/재생은 URL 재발급 0. 초기 memo.log는 후속 정지까지 두 번 눌러 한 번 정지 기대가 실패했다. 최초 더블클릭은 유지하고 후속 단일 조작과 play 횟수를 검증했다. 전체 딥링크 동등성·실제 음원 중복 재생은 미확인이다.

#### 데이터 판정 및 다음 행동

- **H03 미충족.** HomeLoad.tsx:77은 동시 입력을 차단한다. 기존 document 생성·수정의 body 제약은 유효하지만 NoteFileService.kt:63–90 및 NoteFileApiTest.kt:197에서 block PNG 첨부 201을 확인했다. BlockEditor.tsx:732–736,1285는 파일 ID를 본문 이미지에 연결한다. NT1-U3 용량, NT1-V1 Drive 참조, UX1-3b 초기 본문 검사는 통과했다. 한 block의 본문·첨부 재열기와 이미지 외 지원 형식, 부분 실패 복구는 구현·검증 전이다.
- **H04 미충족.** HomePage.tsx:382–387,513–514. 오늘 포함 83일 및 오늘 제외 82일은 일수 표시, 각각 84·83일에는 일수와 주기 모두 —, today 요청 1회뿐이다. apiClient.ts:1275, SessionRoutes.kt:58–74, SessionService.kt:135–145,262–263의 기존 기간 조회로 보완한다.
- **H05·H06 미충족.** SongService.kt:94–106,327–355와 SessionService.kt:38–58은 연습 날짜만 제공한다. 정렬용 updatedAt과 녹음 recordedAt을 사용하지 않는다. SessionSummaryDto·CalendarDayDto와 EpisodeContract.kt:24의 posts/next에 채널별 주간 분·분모·신규 공유 집계가 없다. home3.log의 PLAYER·NOTES·FEED 각각 0/1/3건 목록 수는 맞았다. PRACTICE는 HomePage.tsx:569,691–701의 고정 모드 3개라 활동 0/1/3 검증과 구분한다. 별도 계약 확정 전 두 항목 인수 불가.
- **재개** 시니어 DCR-1 보완 세션에서 기존 변경과 로컬 증거를 보존하고 G01·G02 재현을 회귀 검사로 고정한다. H03·H04는 §4.1 범위에서 구현과 타깃 검증, G03·G04 잔여 조건 대조. H05·H06은 별도 계약 결정이 필요하다. 이번에는 앱 코드 변경·새 웹 빌드·전체 회귀 포함 RemoteBuild·실서비스·DCR-2·3·Git 게시·주니어 결과 파일 작업을 하지 않았다.

### 2026-12-26 · 시니어 구현 보완

**G01·G02·H03·H04 타깃 통과, G03·G04 모의 환경 통과. H05·H06은 계약 미정이라 DCR-1 전체는 인수 불가.** step/DCR-1, HEAD cc581e76, 스테이징·게시 없음. 기존 미커밋 변경을 보존했다. 서버 제품 코드·API·DB 변경 없음. 증거는 `test-results/dcr-1/fix/`(git 무시 경로, PC 간 이전 안 됨).

| ID | 실패 반례 | 수정 | 수정 후 |
|---|---|---|---|
| G01 | `lines-red` 17/17 실패(8화면, LOGS 기준선+카드 윗선 14px 포함), 1차 수정 `lines-green` 3건 잔여 | EpisodeLogFeed 기준선, PLAYER 외곽·프리셋 밑선, HOME 큐레이션 외곽선, NOTES 마지막 목록 밑선, 푸터 윗선 제거. 픽셀 탐지기 `test/e2e/support/line-scan.js` | `dcr-double-lines` 8화면×390/1280×2테마 + 반례 통과 |
| G02 | `text200-red` 7/7 실패(390폭 PLAYER 422, PRACTICE 557, 하단 탭 겹침) | 하단 탭 줄바꿈, 연습 계기판·제목 줄 줄바꿈 | `dcr-text200` 7/7 |
| H03 | 이전 검사는 동시 입력 차단을 단언했다. 새 검사의 수정 전 실행은 하지 않았다 | `linkedNote.ts`: 노트 생성(본문 포함)→업로드→본문 연결. 모호한 실패는 서버를 다시 읽어 확인하고, 확인 못 하면 완료로 표시하지 않는다. `file` 블록·노트 안 열람 추가 | `h03-final` 51/51: 21개 형식 재열기·편집 후 유지, ZIP, Drive 3종, 거절·유실·중단·409·취소·닫기·이중 클릭·무료·계정 전환. 중복 노트·첨부 0 |
| H04 | `streak-red` 9/11 실패 | HomePage `olderPracticeRun`: 366일씩 역산 | `home-streak` 11/11: 82·83·84일, 구간 경계 공백, 여러 구간, 실패→재시도, 자정, 계정 A→B |
| G03 | 새 결함 없음 | 없음 | `home-states`: 목록 8종·곡 상세 × 200/503 역순, 재생 중 계정 전환·이동·로그아웃 시 정지 |
| G04 | 새 결함 없음 | 없음 | `home-states`: 이중 클릭 재생 1회, 최근 녹음↔ON AIR 동시 재생 0, HOME 내부 링크의 앱 내 이동·직접 주소·새로고침 결과 동일, 가져오기 모달 1개 |

- 추가로 발견해 고친 것: 다크 모드 ‘올리기’ 버튼이 흰 바탕에 흰 글자(HEAD부터 있던 결함, `--accent-ink`로 교체). 기존 DCR-1 HOME 변경이 어긴 디자인 규칙 DR-6(글자 크기 축약)·DR-10(아이콘 직접 import). 통계 숫자 최대 크기는 `clamp(36px, 7vw, 56px)`로 바뀌었다.
- 계약이 바뀌어 고친 기존 단언: 확정 명세의 OUT 미설정→설정(`r1_settings_notes` CH-7b, `xss` E1), FEED 선반 선 0(`layout/community` 2건), 동시 메모 차단→한 노트(`notes-workspace`), 소형 글자 허용 표 2→0(`design_rules`).
- 실행: `npm run build` 통과(`build-final.log`). Playwright `final-a` 133, `final-b` 271, `final-c`(community 전체) 97 통과. 이후 버튼 색만 바꿔 다시 빌드하고 `final-z` 243, `h03-final` 51 통과. 묶음 사이 중복 파일이 있어 합산하지 않는다. 직접 관련 Node 6파일 70/70(`node.log`). `git diff --check` 통과.
- 백엔드: `NoteFileApiTest`에 block+21개 형식 첨부·`file` 본문 왕복 시험을 추가, 원격 도커 임시 PostgreSQL에서 13/13(`backend.log`, 저장소는 FakeStorageClient).
- 로컬 조작: `fix/local.cjs`로 390·1280 × 라이트·다크에서 HOME→입력·PDF 첨부→저장→노트→파일 열람→뒤로, LOGS·FEED·PLAYER·PRACTICE·NOTES 확인(`fix/local/*.png`). 콘솔 오류 0. API는 모의다.
- 흐름 점검: F1 저장 뒤 해당 노트로 이동, F2 파일별 상태와 미확인 안내, F3 닫으면 미완성 노트를 지우고 입력 유지, F4 열기·입력·첨부·업로드·올리기, F5 위 실패 시험.
- **미실행**: 전체 회귀, RemoteBuild, 실계정·실제 Supabase 저장소·실제 Drive, 실물 IME·실기기·OS 글자 확대, 실제 소리, CI. Drive 등록 응답이 끊기고 서버에도 등록되지 않은 경우 Drive에 쓰지 않는 파일이 남을 수 있다.
- **게시 때 할 일**: `~/config`의 frontend-design.md 아이콘 대응표에 `attach`(Paperclip)·`paste`(ClipboardPaste)·`photoOff`(ImageOff) 추가. 이번에는 게시 금지라 바꾸지 않았다.

#### H05·H06 계약 결정 필요사항

> 2026-12-26 확정됨: [DCR-4 명세 §2](../명세/DCR-4_구현명세.md). 아래 표는 결정 전 기록이다. ‘전체 일별 총 초’는 PLAYER 시간이라 분할이 필요 없다고 정정한다.

| 항목 | 지금 제공되는 것 | 정해야 할 것 |
|---|---|---|
| H05 최근 연습 시각 | 연습 날짜, 녹음 시각, 정렬용 updatedAt | 기준 사건(연습 시작/마지막 저장/종료), 과거 기록의 표시, 시간대, 응답 필드 |
| H06 채널별 주간량 | 전체 일별 총 초 | PLAYER·PRACTICE 시간을 나눌 기록 방법, NOTES·FEED의 단위(건수/시간), 주 시작과 시간대, 과거 기록 처리 |
| H06 미터 분모 | 없음 | 고정 목표/개인 목표/최근 최고치 중 선택, 0일 때 표시 |
| H06 새 공유 수 | 공개 기록 목록 | ‘새’의 기준(마지막 방문 이후/최근 7일), 대상(전체/팔로잉), 본인 글 포함 여부, 방문 시각 저장 위치 |

- **재개:** H05·H06을 서버 계약으로 확정하거나, 두 항목을 DCR-1에서 분리하는 사용자 결정이 먼저다. 분리하면 나머지는 주니어 4단계로 넘길 수 있다. DCR-2·3은 시작하지 않았다.

### 2026-12-26 · H05·H06 분리(사용자 승인)와 DCR-1 4단계

사용자가 H05·H06을 DCR-1에서 빼는 것을 승인했다. **통과 처리도 대체 데이터 투입도 아니다.** 앞 절의 “DCR-1 전체는 인수 불가”는 이 분리로 범위가 바뀌었다. DCR-1의 인수 범위는 G01~G04·H01~H04다(G03·G04는 모의 환경).

| step | 범위 | 상태 | 입력 → 결과 | 완료 기준 |
| --- | --- | --- | --- | --- |
| DCR-1 | HOME D·공통선 G01~G04·H01~H04 | 머지([#180](https://github.com/choise-hun/doloop/pull/180)) | 구현명세 §4.1, 검증명세 → [결과](../결과/DCR-1.md) | 결과 파일의 판정표 |
| DCR-2 | PLAYER·TRAILS(G, T01~T06) | 머지 `c19596ab`([#181](https://github.com/choise-hun/doloop/pull/181), CI `51865718094` 통과) | 구현명세 §5, 검증명세 → [결과](../결과/DCR-2.md) | T01~T06·공통 G |
| DCR-3 | PRACTICE·FEED(G, P01~P04, F01~F06) | 머지 `1963fb44`([#182](https://github.com/choise-hun/doloop/pull/182), CI `51871442772` 통과) | 구현명세 §6, 검증명세 → [결과](../결과/DCR-3.md) | P·F·공통 G |
| DCR-4a | H05 최근 연습 시각, H06 PLAYER·NOTES·FEED 지표 | 머지 완료 — [PR #183](https://github.com/choise-hun/doloop/pull/183), CI `51876475067` 6/6 통과·리뷰 지적 0건, main 8b5dd140 | [DCR-4 명세](../명세/DCR-4_구현명세.md) §3.1 → [결과](../결과/DCR-4a.md) | 명세 §4 H05-1~3, H06-1~3 |
| DCR-4b | H06 PRACTICE 시간 기록과 4채널 마감 | 구현·전체 회귀 완료, PR 머지 대기 | DCR-4 명세 §3.2 → [결과](../결과/DCR-4b.md) | 명세 §4 H06-4·5, 검증명세 H05·H06 전체 |

- DCR-4로 옮긴 잔여: H05 최근 연습 시각(지금은 날짜만 표시), H06 채널별 주간 활동량·미터 분모·새 공유 수(지금은 미점등과 —). H05·H06 행의 링크·재생·관리 진입점은 DCR-1에 구현돼 있으나 ID 전체 판정은 DCR-4에서 한다. H06의 채널별 0/1/3건 전 조합과 실제 소리 확인도 DCR-4에 포함한다.
- 선행: 결정 4항목은 2026-12-26 모두 추천안으로 확정됐다. DCR-4a → 머지 → DCR-4b 순서다.

## DCR-2 구현 · 2026-12-26 (Claude 시니어)

**T01~T06 타깃 통과, G01~G04 PLAYER·TRAILS 범위 통과(모의 API).** 브랜치 `step/DCR-2`(기준 `main` `1b60d10f`), 미커밋. 서버·DB·API 변경 없음. 화면 동작은 [TRAILS 계약 §6](../명세/화면계약_TRAILS기록.md), [PLAYER 계약 끝 절](../명세/화면계약_내비_PLAYER.md)에 적었다.

사용자 결정: ① TRAILS 날짜 화면과 곡 상세의 `⋯`에 세션 삭제를 넣는다. ② 곡 상세의 녹음은 세션 카드에 한 번, 아래 목록은 연결되지 않은 녹음만, 비교는 세션 카드에서도 고른다. 함께 처리: 날짜 화면의 구간 완료를 목록 상태에 반영, 영상 없는 세션의 연습 링크 숨김.

### 구조

`songRecord/` 아래에 모았다. 테이크 행·재생·비교 고르기는 `SongRecordParts`(`TakeItemRow`·`TakePlayer`·`useTakePicks`·`CompareArea`), 세션의 메모·공유·삭제는 `useSessionActions`, PLAYER 목록은 `SongRecordPanel`과 `PlayerSessionSheet`, TRAILS 카드는 `PracticeSessionCard`. A/B 재생은 기존 `TakeCompare`를 그대로 쓰고 `LogPage`의 별도 A/B 패널(`abPanel`, `sortAbTakes`)은 지웠다. 공통 `MoreMenu`에 막힌 이유(`hint`)와 위험 항목(`danger`)을 더했다. 쓰지 않게 된 문구 27개를 세 사전에서 지웠다.

### ID별 결과

시험은 따로 적지 않으면 `test/e2e/dcr-takes.spec.js`다.

| ID | 확인한 것 | 결과 |
| --- | --- | --- |
| T01 | 연결·미연결 녹음 한 번씩, 녹음 없는 세션 한 줄, 다른 곡과 섞이지 않음, 불러오는 중·실패에 0을 적지 않음, 다시 시도 | 통과 |
| T02 | PLAYER·날짜·곡 상세에서 한 건만 펼침, 재생·±5 양끝·완료·접기, 소리 하나, 날짜 이동 뒤 완료 유지, 삭제 취소·실패·성공, 재생 실패 뒤 새 주소, SCORES로 바꾸면 정지 | 통과 |
| T03 | 두 개까지 고르기, 셋째, 교대 듣기, 해제, 고른 녹음의 세션을 지우면 그 자리만 비움(`practice-record` UXR1-3), 날짜 화면으로 넘어가지 않음 | 통과 |
| T04 | 머리 배치, 0%·미공유 생략, 768·1150·1280에서 두 열 상·하단 차 1px 이하, 외곽 상자 없음 | 통과 |
| T05 | 2000자 제한, 저장 중 비활성, 이중 클릭에 PATCH 1회, 실패 뒤 글 유지, 저장 전·저장 중 날짜 이동, 시트 닫았다 열기 | 통과 |
| T06 | 구간·배속 링크, 빈 값·기본 속도 생략, 영상 없는 세션, 세션 삭제 취소·실패·성공, 공유 창 왕복, 무료 회원의 막힌 이유 | 통과 |
| G01 | 펼친 테이크를 포함해 빈 두 줄 0(`dcr-double-lines`), Sunny 12.10·12.25 메모의 빈값·입력·초점·저장 중·오류·저장 후(`dcr-lines`) | 통과 |
| G02 | 펼친 상태에서 글자 200%·390px 넘침 0(`dcr-text200`), Enter·Space·Tab 순서, 중첩 단추 0, 터치 44px | 통과 |
| G03 | 재생 주소 대기 중 계정 A→B에서 이전 소리·펼침·메모 초안 0, 공유 기능 끔, 무료·Pro, 늦은 공유 응답(`cm-ui` SR-16) | 통과(모의) |
| G04 | 재생·⋯·삭제 이중 누름에 요청·소리·창 하나, 직접 주소, 실패 뒤 재시도 | 통과(모의) |

수정 전 코드에서는 당시 25건 중 24건이 실패했다(`dcr2-red.log`). 메모 제한·저장 시험 1건은 기존에도 지켜지던 동작이라 통과했다. G03·G04 시험 4건은 구현 뒤에 추가해 수정 전 실행이 없다.

검증하다 찾아 고친 것: 비교를 끝내면 예전 펼침이 되살아남, 세션 삭제 뒤 초점 유실, 막힌 이유가 메뉴 항목 이름에 섞임, 숨은 메모 라벨의 터치 대상 충돌, 삭제 확인 창이 두 번 뜸, 시트의 공유 상태 아래 120px 빈칸과 보이지 않는 메모 칸.

### 실행

- `npm run build` 통과. 최종 코드로 Playwright `dcr-takes`·`practice-record`·`trails-record`·`xss`·`cm-ui` 125, `share-dialog`·`dcr-lines`·`dcr-double-lines`·`dcr-text200`·`layout/log`·`layout/profile` 127, `layout/practice` 126, `community` 97 — 모두 통과, 실패·재시도 0.
- `node --test test/*.test.js` 675/675. `git diff --check` 통과.
- 화면 검토: `node server.js`의 빌드본을 Chromium으로 조작해 390·768·1150·1280 × 라이트·다크 48장을 찍었고, 그중 15장을 눈으로 봤다(`test-results/dcr-2/look/`, git 무시 경로). 1150px과 나머지 다크 조합은 자동 검사만 했다. API는 모의다.
- 흐름 점검: F1 행을 누르면 바로 아래에 재생이 나온다. F2 완료·저장·삭제·실패가 그 자리에 보인다. F3 녹음과 세션 삭제는 확인 뒤 실행하고 되돌릴 수 없음을 알린다. F4 재생까지 2번, 메모까지 PLAYER 2번(펼침→`⋯`)·TRAILS 0번. F5 불러오는 중·빈 목록·실패·막힘 확인.

### 기존 시험의 전후 대응

| 이전 | 지금 |
| --- | --- |
| 행마다 A/B 선택 상자(`.ab-select`, UXR1-1~8, RECFIX1-1, T4, xss E5) | `비교`를 켜고 행을 눌러 고르기. 고른 순서·늦은 응답 폐기·재렌더 유지 단언은 그대로 |
| 비교 중 녹음 삭제 뒤 슬롯(UXR1-3) | 비교 중에는 행이 펼쳐지지 않아 곡 상세의 세션 삭제로 같은 조건을 만든다 |
| 카드의 공유 단추(`data-share-action`) | 세션 `⋯`의 `data-menu-item`. 막힌 이유는 툴팁 대신 보이는 글(CUI-08) |
| 곡 상세에 같은 녹음 두 줄(SR-13) | 한 줄. 완료·삭제가 접힌 행에 반영되는지 확인 |
| PLAYER 세션 카드의 ✕(SL2-07·08), 커버리지 막대(T3) | 세션 시트의 삭제와 `커버리지 75%` 글자 |
| 달력·날짜 패널의 바탕·여백(TR-L1~L3), 곡 기록 카드 상자(DC-2a) | 바탕·여백·상자 없음. 간격과 상·하단 맞춤 단언은 그대로 |
| `LogPage` 소스의 A/B 문자열 검사(R3-P1·P8·P11) | R3-P1은 새 id, R3-P8은 T03으로 이동, R3-P11은 `TakeCompare`·`TakePlayer`의 늦은 응답 방어 |

### 시안과 다른 점

- 비교 화면은 시안의 새 부품 대신 곡 탭에서 이미 쓰는 두 줄 비교를 다시 썼다.
- TRAILS 날짜 화면의 테이크 번호는 그 세션 안의 순서다. 같은 녹음의 번호가 곡 상세와 다를 수 있다.

### 미실행

전체 회귀, RemoteBuild, CI, 외부 리뷰, 실계정·실제 Supabase·실제 Drive 녹음, 실기기(iOS·Android), 실제 소리, 영어·일본어 화면의 눈 확인(사전 키 일치만 검사).

- **4단계 전체 회귀 및 PR 검증(2026-12-26, Gemini 주니어):** `npm run build` 성공(2.52s), `npm test` 675 통과·5 건너뜀·0 실패(총 680건), `npm run test:e2e` **1,775 통과·0 실패**(2.9m, `test-results/dcr-2/e2e-full.log`), `git diff --check` 오류 0. [PR #181](https://github.com/choise-hun/doloop/pull/181)(`58010d86`)에서 `UXR3-PL08` 경합 및 Codex P2 2건 반영·resolve 완료, 타깃 45/45 통과, CI [run 51865718094](https://github.com/choise-hun/doloop/actions/runs/51865718094) 21/21 통과. 결과 파일: [결과/DCR-2.md](../결과/DCR-2.md).
- **재개:** PR #181 머지 뒤 DCR-3을 시작한다.

## DCR-3 구현 · 2026-12-26 (GPT 시니어)

사용자 지시 범위는 [구현명세 §6·7](../명세/DCR_구현명세.md)과 [검증명세](../명세/DCR_검증명세.md)의 G01~G04·P01~P04·F01~F06이다. `gh pr view 181 --json state,mergedAt,mergeCommit,baseRefName,headRefName`에서 step/DCR-2 → main, MERGED, 2026-12-26T00:05:29Z 확인. `git switch main`, `git pull --ff-only`(1b60d10f → c19596ab), `git merge-base --is-ancestor c19596ab HEAD`, `git switch -c step/DCR-3` 순으로 실행했다. 로컬 변경은 전부 unstaged·미커밋이다. 미추적 `개발산출물/명세/YT_구현명세.md`는 작업 전후 SHA-1 `5d09ddefc35d347776afcc7b78a5a70ff90beafa`로 같으며 게시에서 제외한다.

### 파일별 변경과 이전 동작 대응

아래 경로의 F는 `frontend/src`, C는 `F/components/chords`, E는 `F/components/community`, T는 `test/e2e`다. 제품 문자열 사전·도메인 라벨·프롬프트 변경은 없다.

- C/GuidedPractice.tsx:322,352,361, C/AllParts.tsx:33,126 — 하단 항목 칩을 헤더 아래 탭으로 옮겼다. AllTabs에 기존 번역 키 외에 표시 이름과 공용 패널 ID를 받을 수 있게 했다. 설정의 지원 항목·순서, 현재 근음과 재생 위치를 사용한다. 다른 탭만 재시작한다. 활성 탭 자동 노출과 키 이동은 ALL과 공유한다. 선택 줄은 data-choice-row로 구분한다.
- C/PracticeConsole.tsx:33, C/PracticeConsole.module.css:4,33,75,160 — 공통 원형 ± 대신 BPM 전용 무테 44px과 bpmControls 중앙 정렬. 숫자 입력·오류·step 동작 유지. 계기판 밑선·재생부 윗선 제거, 12칸의 윗선 외 변과 곡률 0 명시. PLAYER 공통 CSS는 건드리지 않았다.
- C/AllParts.module.css:2,34,77, F/pages/ChordsPage.tsx:1272,1497, F/pages/ChordsPage.module.css:10,50,203 — 탭 기준선과 선택선 겹침. 전위는 윗선 명암, 코드 줄은 글자색, 5도권 코드 선택은 면, ALL 선택 줄은 44px·윗선으로 표시한다. 악기·진행 선택은 외곽 없이 점과 굵기로 구분한다. 기존 지판·운지·건반·설정 창 보존.
- F/pages/CommunityPage.tsx:331, F/pages/CommunityPage.module.css:72,153 — 모두·LOGS 필을 44px 밑줄 탭으로 교체했다. 검색 구역 구분선을 없애고 최근 공유 머리에 화살표 자리를 확보했다. 검색으로 목록을 숨기면 공개 녹음을 정지한다.
- E/CommunityParts.tsx:107, E/Community.module.css:1567 — FEED 곡 + 아이콘 21px·원 36px·적중 44px. 정밀 포인터에서 카드와 레일별 hover·키보드 포커스를 벗어나면 투명하고 클릭을 받지 않는다. 방향별 hidden 유지, 표지 양끝과 최근 공유 제목 오른쪽 배치. 터치에서는 화살표를 숨기고 곡 + 및 폴더 길게 누르기를 유지한다. HOME·다른 +는 그대로다.
- E/EpisodeLogFeed.tsx:31,68,102,137,182, E/EpisodeLogFeed.module.css:81 — JS로 열마다 카드를 재생성하던 방식을 같은 DOM 순서의 CSS 그리드로 교체했다. 820 이하 1열, 821 이상 2열, 다음 행만 1px. 가로 줄은 260~300px, 1280에서 4개다. 첫 성공에서 첫 첨부 글만 열고 postId로 0~1개를 유지한다. 페이지 중복 ID는 좋아요와 순서를 유지하며 첨부를 갱신한다. 잘못된 커서는 기존 안내 문구를 사용해 첫 페이지를 다시 읽는다. 사라진 글은 제외하고 재조회 뒤 남은 조작으로 포커스를 돌린다. 범위·계정·문서 숨김에 재생을 정리한다.
- E/EpisodeLogCard.tsx:17,100,196,218,247, E/EpisodeLogCard.module.css:1,37,90 — expanded·onToggle을 받아 두 보기의 행을 통일했다. 아바타를 빼고 제목·이름·날짜·구간·배속 옆에 길이·꺾쇠를 둔다. 행 전체 포커스 표시 한 개, aria-expanded/controls, 44px 재생·32px 파형, LOGS만 코멘트. 첨부가 없으면 재생부와 토글을 만들지 않는다. 접기·교체 시 기존 재생과 대기 요청 정리. 좋아요 개수를 표시하고 ⋯의 상세·구간 재생·담기·신고·본인 분기를 유지한다. 메뉴를 위로도 열고 짧은 화면에서는 내부 스크롤과 키보드 진입을 지원한다. 담기 404도 사라진 글로 처리한다.
- T/instrument-practice.spec.js, T/layout/instrument-practice.spec.js, T/layout/chords.spec.js — 하단 버튼 → 헤더 탭, 32px 테두리 선택 칩 → 44px 무테 선택 줄. 근음 순회·자동 전환, 설정 역순·단일·재선택, BPM·경계·외곽 단언 추가.
- T/community.spec.js, T/cm-ui.spec.js, T/layout/community.spec.js — 두 번째 재생 전에 해당 글 펼침, 재마운트·응답 폐기 → 동일 카드·요청 유지, 3열 분배 → 1/2열 실제 위치와 순서, 필 → 밑줄, 고정 300px → 4개 기준 너비, 화살표 클릭 전 해당 레일 진입. 계정·범위 역순, 재생·첨부·검색, 커서, 포인터·터치·포커스 검사를 추가했다.
- T/layout/dcr-double-lines.spec.js — 첫 글 외곽 제거에 맞춰 시험에서만 기준선을 복원하고 가짜 두 번째 선 4종을 삽입·제거한다. CSP 설정 변경 없이 CSSOM을 쓴다.
- 개발산출물/명세/화면계약_악기연습실.md §6, 개발산출물/명세/화면계약_FEED.md §8에 승인한 위치·치수·상태·누름 수를 반영했다. 이 진행 파일은 선행 상태·실행·인계 기록이다.

### 실행과 판정

저장소 루트, Mac의 Chromium·모의 API 기준이다. 아래 로그와 PNG는 로컬 `test-results/dcr3/`에 보관한다(커밋 제외). 변경 전 `npm run build` 후 `npx playwright test test/e2e/{community,instrument-practice}.spec.js -g 'DCR |5도권 12루트'`에서 탭·펼침 없음 및 필 곡률 등 5건 실패(`base`, `red`). 필터에 기존 HOME H06 한 건도 포함돼 실행됐으나 DCR-4 판정에는 사용하지 않았다. 이후 H05·H06 제외. 추가 실패 증거는 `p04red`(선택 칩), `p04morelog`(악기 외곽), `red3`(계기판 밑선·화면 밖 신고), `ring-red`(이중 포커스)다. 중간 `f2log`의 3건은 공유 서버 종료로 ECONNREFUSED가 발생해 별도 서버에서 재검사했다. 초기 근음 고정 기대는 전환 직전 근음 비교로 수정했다. CSP가 막은 시험용 inline style 태그는 시험 문서의 CSSStyleSheet로 대체했다.

```sh
npm run build
node --test test/{dp1_guided_music,m223_community,cm_ui,card_audio,design_rules}.test.js
npx playwright test test/e2e/{cm-ui,community,av2-community,instrument-practice,layout/community,layout/instrument-practice,layout/chords,layout/chords_instruments,layout/dcr-lines,layout/dcr-double-lines,layout/dcr-text200}.spec.js --grep-invert 'H06|H05' --workers=12 --output=test-results/dcr3/green --fully-parallel
node test-results/dcr3/look.cjs
node test-results/dcr3/verify.cjs
git diff --check
```

- 최종 빌드 종료 0(`build-final`, Vite 2.94s). `dist/index.html`과 `dist/assets/index-Cm3ry3Et.js` 생성·로컬 SPA 로드 확인. Vite CJS API·config.js·500kB 초과 청크 경고가 남는다.
- Node 45/45(`node-check`), Playwright 526/526(59.8s, `green-log`), 실패·건너뜀·재시도 0, 종료 0. 중간 실행과 중복 합산하지 않았다. `git diff --check` 통과.
- `node server.js` 빌드본을 조작했다. `look.cjs`는 최종 포커스 보정 전 CORE·모두·LOGS 10개 크기 × 라이트·다크 전체와 부분, 시안 D/③ 390·1280을 저장했다(`screens/`, `detail-*`, `ref-*`, `look-final.log`). 최종 빌드는 `verify.cjs`로 390·768·1150·1280 × ko/en/ja × 매트릭스·2-5-1·LOGS 36장, 가로 넘침·콘솔/페이지 오류 0(`check-*`, `verify-final.log`). 이 중 390 CORE와 LOGS, 768 영어 2-5-1, 1150 매트릭스, 1280 최근 공유와 일본어 LOGS 등을 눈으로 검토했다. 캡처 전체를 육안 비교하지는 않았다. 근음·BPM·곡·길이는 시안 상수 대신 제품 기본값 및 fixture 값이라 다르다.

| ID | 구현 근거와 검사 이름 | 확인 결과 |
| --- | --- | --- |
| G01 | C/PracticeConsole.module.css:4,75,160, E/EpisodeLogFeed.module.css:89 · layout/dcr-lines, dcr-double-lines | Sunny 양일과 공통 화면, PRACTICE·FEED·LOGS 이중선 0, 가짜 선 4종 탐지 통과 |
| G02 | C/AllParts.tsx:33, E/EpisodeLogCard.module.css:39 · dcr-text200, DP1-L1, DP1B-L1, DCR F03 F04 | 200% 넘침, 탭 이동·포커스 한 겹, 키보드·터치 별도 검사 통과 |
| G03 | E/EpisodeLogFeed.tsx:46,137 · CMR1-11, CMR4-E4c, DCR G03, CMR2, DP3-S5 | A→B와 범위 역순 200/503, 권한·이름·운영 진입, 재생 정리 통과 |
| G04 | F/pages/CommunityPage.tsx:128, E/EpisodeLogFeed.tsx:86 · CMR1-8, CUI-04, CMR4-E1, DCR G04 | 해시·재방문·빈값·재시도·더블 클릭과 단일 요청 통과 |
| P01 | C/GuidedPractice.tsx:117,352 · DCR P01, 5도권 12루트, 비로그인 설정 | 설정 역순·한 항목·미지원, 근음 유지와 재선택·자동 전환 통과 |
| P02 | C/PracticeConsole.tsx:33 · DCR P01 P02, DP1-E2, DP1B-S3 | 30·72·100·220 중앙 차 ≤1px, 44×44, 72→76→72, 범위·오류·재생 지속/정지 통과 |
| P03 | C/PracticeConsole.module.css:75 · 5도권 12루트, verify.cjs | 0~11개 완료 시마다 12칸 윗선 2px, 나머지 0, 같은 높이. 한 칸 좌측 선 주입 전/중/복원 true→false→true |
| P04 | F/pages/ChordsPage.module.css:10,50,203 · DCR P04, DP1B-L1, UXR2 | 8모드·악기별 지원 조합·999/1000 배치, 선택 줄·전위 외곽 제거와 도형 유지 통과 |
| F01 | F/pages/CommunityPage.module.css:72 · CUI-01, UR2F-01, CV3/4, DP3-S5 | 밑줄 위치 일치, 선반 선 0, 검색·순위·해시·owner·공유 진입 통과 |
| F02 | E/Community.module.css:1567 · DCR F01 F02 F03, CMR3, DP3-S6 | 두 번째 곡만 hover, 원 36·아이콘 21·적중 44, 키보드·길게 누르기와 취소 통과 |
| F03 | E/Community.module.css:1580 · CV4-L1, UX2-1, DCR F03 터치 | 이동 방향·해당 줄만 이동, 화살표 위 유지, Chromium 터치 스와이프 통과 |
| F04 | E/EpisodeLogCard.tsx:247 · DCR F04, CMR1-9/10 | 무첨부·18초·32초, 첫 가능 글만 열림, 자동 재생 0, 0~1개 펼침·코멘트·페이지 추가 통과 |
| F05 | E/EpisodeLogCard.tsx:218, E/EpisodeLogFeed.tsx:102 · S3b4, DCR F05, card_audio | ID 일치, 첨부 교체·폭 변경·숨김·범위 전환·404·오류 후 새 주소, 포커스 복구 통과 |
| F06 | E/EpisodeLogCard.tsx:283, E/EpisodeLogFeed.tsx:122 · CMR4, CUI-11/12, SR-14, DCR F06, cm_ui 순수 함수 6 | 좋아요/취소와 개수, 메뉴·담기·신고, 만료 cursor 1회 복구 통과. 401/403/409 오류 분류는 Node fixture 기준 |

흐름 점검 F1~F5 — 연습 탭 전환 즉시 현재 위치 갱신, 녹음은 열린 글 1회·닫힌 글 2회, 좋아요는 서버 확정 뒤 개수 변경, 담기 시트 취소·복귀와 오류 후 재시도 확인. 공유 취소는 기존 TRAILS 경로를 유지한다.

**미실행·인계** — 실계정·실서버/격리 DB 통합, 실제 저장소·실제 소리·실기기, 전체 회귀를 포함하는 RemoteBuild verify, 전체 회귀, 결과 파일, 커밋·push·PR·CI/리뷰·머지·배포 미실행. 서버·DB·API 및 DCR-4 구현 변경 없음. 다음은 주니어 4단계(중간 step 끝)에서 25개 변경 파일과 사용자 변경을 구분하고 전체 회귀 1회 및 게시·리뷰를 진행한다. H05·H06은 별도 계약 대기다.

- **4단계 전체 회귀 및 PR 검증(2026-12-26, Gemini 주니어):** 시니어 변경 25개 검토 완료(체크리스트·명세 §6·§7 대조 이상 없음, 미추적 `YT_구현명세.md` 커밋 제외). `npm run build` 성공(2525 modules), `npm test` 675 통과·5 건너뜀·0 실패(총 680건, 4.74s), `npm run test:e2e` **1,791 통과·0 실패**(3.3m, `test-results/dcr3/e2e-full.log`), `git diff --check` 오류 0. [PR #182](https://github.com/choise-hun/doloop/pull/182)(`53c41b4a`)에서 `UX2-1` 레일 smooth scroll 경합 보강(로컬 10/10 통과), [CI run 51871442772](https://github.com/choise-hun/doloop/actions/runs/51871442772) 21/21 통과, Codex 자동 리뷰 지적 0건. 결과 파일: [결과/DCR-3.md](../결과/DCR-3.md).
- PR #182 머지(`1963fb44`).

## DCR-4 계약 확정 · 2026-12-26 (Claude 시니어)

- 사용자 확정: D1 연습 시간·반복이 더해진 저장의 서버 수신 시각, D2 PRACTICE 반복 재생 시간 새로 기록, D3 고정 분모(10분 1칸·1건 1칸), D4 이번 주 월요일 0시 이후 전체 공개 기록에서 본인 글 제외. 근거·필드·인수 기준은 [DCR-4 명세](../명세/DCR-4_구현명세.md)가 원본이다.
- 승인된 계약 변경은 명세 §3의 DB 열 1개·응답 필드 1개(4a), 테이블 1개·API 2개(4b)까지다.
- 이번 세션은 정적 대조와 문서 작성만 했다. 소스·DB·테스트 변경, 빌드·테스트 실행, 커밋·push 없음. 문서 변경은 `main` 작업 트리에 미커밋이며 `step/DCR-4a`로 가져가 4단계에서 함께 커밋한다. 별도 작업인 `YT_구현명세.md`는 제외한다.
- 주의: `YT_구현명세.md`도 V26을 예정한다. 먼저 착수하는 쪽이 V26을 쓰고 다른 문서를 고친다.
- **재개:** `step/DCR-4a`를 만들고 명세 §3.1을 구현한다.

## DCR-4a 구현 · 2026-12-26 (GPT 시니어)

- 입력과 범위는 [DCR-4 명세](../명세/DCR-4_구현명세.md) §1~§3.1·§4 H05-1~3/H06-1~3. main=origin/main=1963fb44(PR #182)에서 `git switch -c step/DCR-4a`. 착수 전 HomePage.tsx:386,654,685–686 및 PracticeService.kt:100–203 대조 일치. V25 다음 V26을 사용했다. YT 명세도 V26 예정이므로 **YT 착수 때 번호 재확인**, 이번에 편집·커밋하지 않는다.
- 기존 미커밋 DCR 문서 4개(명세/DCR_구현명세.md, 명세/DCR-4_구현명세.md, 인수인계_메모.md, 이 진행 파일)를 보존하고 이 절만 추가했다. 사용자 지시로 이번 세션은 미커밋, 시니어 구현·타깃 검증까지다.

### 파일별 변경과 근거

K=src/main/kotlin/ulevelp, F=frontend/src, T=src/test/kotlin/ulevelp.

- src/main/resources/db/migration/V26__session_last_practiced_at.sql:1, K/db/Tables.kt:122 — sessions에 nullable TIMESTAMPTZ last_practiced_at 한 열. 기본값·기존 행 채움 없음.
- K/service/PracticeService.kt:54–103,109,163,199,213 — saveProgress 진입 시 UTC 한 번 캡처. 입력은 PracticeRoutes.kt:50–51에서 음수 거부. 0/0 조기 반환·첫 60초 미만 keep 유지. 세션 INSERT와 UPDATE(충돌 재시도 포함)에 같은 시각 전달, 행 잠금 뒤 이전보다 늦을 때만 갱신. 메모·녹음·가져오기 쓰기 경로 유지.
- K/service/SongService.kt:107,353, F/lib/apiClient.ts:92,125 — 곡 상세 SongSessionDto.lastPracticedAt만 UTC ISO 또는 null. 구버전 누락 허용, SessionWithSongDto는 Omit으로 제외. 공개 DTO·경로·상태 코드 유지.
- F/pages/HomePage.tsx:365–402,418–424,584–602,678,701–710,948–959 — 계정/세대별 Dashboard, 현지 날짜·시간대별 상세/달력/노트/문서/피드 요청 키로 늦은 결과 배제. 자정·포커스·가시성 및 60초 시간대 확인(같으면 재조회 없음). 재조회 동안 같은 곡의 테이크 유지. 첫 곡과 기존 정렬 유지, 초 또는 반복이 양수인 첫 행으로 반복·시각 표시. 오늘/어제/MM.DD HH:mm, NULL·구버전은 행 날짜, 연습 없음·오류는 —. lastDate와 녹음 시각 미사용.
- F/lib/homeMetrics.mts, F/pages/HomePage.tsx, F/pages/HomePage.module.css:93 — 현지 월요일 0시 이상 다음 월요일 0시 미만. PLAYER summary.thisWeekSeconds 600초당 1칸(양수 최소 1), NOTES 양쪽 성공 시 createdAt 합산, FEED 전체 첫 페이지 publishedAt 본인 제외 및 마지막 글이 이번 주이고 next가 있을 때만 +. 건당 1칸, 최대 20칸, --ink 점등 및 aria-hidden 유지. FEED 큰 값도 새 공유 수로 변경. OFF 숨김·기존 링크·최근 목록 유지. 0과 미확정(—) 구분, PRACTICE는 — 유지.
- F/lib/i18n/ko.mts, en.mts, ja.mts — home.dcr 아래 다음 5개 키 추가.

| 키 | ko | en | ja |
|---|---|---|---|
| yesterday | 어제 | Yesterday | 昨日 |
| weekMinutes | 이번 주 {count}분 | This week · {count} min | 今週 {count}分 |
| weekUnderMinute | 이번 주 1분 미만 | This week · <1 min | 今週 1分未満 |
| weekNotes | 이번 주 노트 {count}개 | Notes this week · {count} | 今週のノート {count}件 |
| weekShares | 이번 주 새 공유 {count}개 | New shares this week · {count} | 今週の新規共有 {count}件 |

- T/db/DatabaseMigrationAndIntegrityTest.kt, T/practicesettings/InstrumentPracticeSettingsTest.kt — V26 버전·업그레이드 개수, 기존 세션 NULL. 설정 제품 코드 변경 없음.
- T/song/PracticeSaveApiTest.kt, T/song/SongApiTest.kt — H05-1·3 저장/0/0/반복/메모/역순/A→B 404, S13 12→13필드 및 UTC·NULL. T/take/TakeApiTest.kt T1·T2 녹음 시 NULL·기존 시각 유지. T/nx/ExportImportApiTest.kt NX5 첫 가져오기 NULL·재가져오기 보존.
- test/r1_home.test.js — H06-1 8개 경계와 H06-3 주 경계·본인·next. test/e2e/layout/home.spec.js — H05-2·3과 H06-1~3 네 폭·자정·서울→UTC·3개 언어·실패 재시도·링크. test/e2e/home-states.spec.js — A의 지연 응답에 시각 추가, 자정 주간 갱신 중 재생 유지.

### 실행과 판정

- 수정 전 1280px RESUME 기대 오늘 14:32에 실제 2026-11-03으로 실패. 구현 중 일→월 재조회 시 재생 중 버튼이 ▶로 돌아가는 실패 재현 후 같은 곡 테이크 유지로 수정. 시간대 테스트는 기본 Playwright 설정과 CDP 중복 오류를 시험 전용 설정으로 해소. 단언 완화 없음.
- 전체 테스트를 묶어 실행하는 RemoteBuild verify/backend 대신 Mac 루트에서 타깃만 실행. JDK 21, 프로젝트 Docker 임시 PostgreSQL 16, 아래 최종 명령 모두 종료 0.

```sh
JAVA_HOME=$(/usr/libexec/java_home -v 21) ./gradlew cleanTest test --tests 'ulevelp.practicesettings.InstrumentPracticeSettingsTest.upgrade*' --tests ulevelp.song.PracticeSaveApiTest --tests ulevelp.song.SongApiTest --tests 'ulevelp.nx.ExportImportApiTest.NX5*' --tests 'ulevelp.take.TakeApiTest.T1 *' --tests 'ulevelp.take.TakeApiTest.T2 *' --tests ulevelp.db.DatabaseMigrationAndIntegrityTest installDist -Pkotlin.incremental=false -Dorg.gradle.jvmargs=-Xmx3g -Pkotlin.daemon.jvmargs=-Xmx3g --no-daemon
npm run build
node --test test/r1_home.test.js
LAYOUT_SHOTS=1 npx playwright test layout/home.spec.js home-states.spec.js home-recent-take.spec.js -g 'DCR-4a|G03 A의|G04 최근 녹음|FT home (guest |userData |curation )|home-recent-take' --workers=4 --output=test-results/dcr4a
```

- Kotlin XML 53/53(13+1+1+11+25+2), Node 8/8, Chromium 38/38. 실패·건너뜀 0. installDist JAR=build/libs, 4개 클래스 및 V26 SQL 일치. tsc·Vite 2526 modules, dist/index.html의 JS·CSS 및 JS 필드·세 언어 확인. Vite 기존 CJS·config.js·청크 크기 경고.
- 로컬 server.js + Chromium 모의 인증/API. 녹음 15:10과 다른 오늘 14:32, 7개 중 이번 주 노트 2개, 본인 포함 첫 20건 중 19+, 문서 503→재시도 0개, NOTES 클릭 이동 확인. 별도 34196 포트에서 모의 Range 응답 440Hz WAV를 실제 HTMLAudio로 재생, Web Audio PCM peak 0.238, 일시정지 0.367초→+5 후 5.367초, RESUME 1회 클릭 practice.html?v=abcdefghij1&t=30&a=12&b=48&r=0.75. 스피커 청취·실계정·운영 저장소는 미검증.
- 캡처 test-results/dcr4a/*/home-{390,768,1150,1280,dark}.png 직접 검토. DCR_시안.html의 기존 TODAY/RESUME·CHANNELS 구조 유지. Q1~4·6~8 공통으로 기준선·간격·명도·줄눈 유지, Q5 PRACTICE 미확정 —, Q9 다크 점등 구별. Q10~13 새 조작·상자 없음, RESUME/NOTES 각각 1회 클릭. 모의 썸네일은 빈 이미지다.

| 폭 | 배치·시각 | 미터·캡션 |
|---|---|---|
| 390 | 한 열, RESUME 아래 CHANNELS | 세 지표와 — 순서 유지, 잘림 없음 |
| 768 | 한 열, 긴 제목 생략 | 20칸과 설명 줄 구별 |
| 1150 | 상단 7+5, 채널 4열 | 1/0/2/19칸, 설명 기준선 일치 |
| 1280 라이트·다크 | 상단 7+5, 채널 4열 | 명암 반전, 시각·캡션 겹침 없음 |

- H05-1~3·H06-1~3 타깃 통과. 충돌 재UPDATE는 동일 함수 호출 대조, insertIgnore 충돌 강제 주입 미실행. 전체 회귀·실기기·배포·커밋·push·PR·CI·결과 파일 미실행. H05·H06 전체 판정 및 PRACTICE 기록은 4b에서 진행.
- 다음은 주니어 4단계(최소 step). 위 제품·시험 20개와 DCR 문서 4개만 인계, YT 제외. 사용자 4단계 지시 후 main 대상 PR과 최신 CI·리뷰 확인. 전체 회귀는 DCR-4b 끝 한 번. 머지는 사용자, 배포 순서는 DB·서버 후 웹.
- **4단계 검증 및 PR 게시(2026-12-26, Gemini 주니어, 최소 step):** 시니어 변경 20개 + 기존 DCR 문서 4개 검토 및 주니어 체크리스트(공통·Kotlin·React) 대조 완료(제품 코드 무수정, `YT_구현명세.md` 커밋 제외). 누락 타깃 Node 검사 `node --test test/r1_home.test.js test/design_rules.test.js test/security.test.js test/i18n*.test.js` **60/60 통과**(0.52s), `git diff --check` 및 UTF-8/LF 검증 통과. 전체 회귀 미실행 — DCR-4b 끝에서 일괄 실행. [PR #183](https://github.com/choise-hun/doloop/pull/183)(제품·테스트 head `202b7a0b`) [CI run 51876475067](https://github.com/choise-hun/doloop/actions/runs/51876475067) **6/6 통과**(Node·Kotlin·E2E 스모크·Docker·`CI ok`), `bash ~/config/bin/pr-wait.sh 183` 종료 0, Codex 자동 리뷰 지적 0건. 결과 파일: [결과/DCR-4a.md](../결과/DCR-4a.md).
- **재개:** 사용자 PR #183 머지 확인 및 `main` 안전 동기화 뒤 DCR-4b 시니어 구현 시작.

## DCR-4b 구현 · 2026-12-26 (GPT 시니어)

- 입력은 DCR-4_구현명세 §1~2·§3.2·§4, DCR_검증명세 H05·H06. 사용자 머지 후 `gh pr view 183 --json state,mergedAt,baseRefName,mergeCommit`에서 MERGED, main, 2026-12-26T01:29:53Z. `git switch main && git pull --ff-only && git merge-base --is-ancestor 8b5dd140 HEAD && git switch -c step/DCR-4b` 성공. main 1963fb44 → 8b5dd140c478ca5d70016f2f2a4c132054e6ff3e.
- 사용자 승인 범위는 시니어 구현·타깃·빌드·진행 기록까지. Mac 미커밋, staged 없음. 미추적 개발산출물/명세/YT_구현명세.md는 SHA1 5d09ddefc35d347776afcc7b78a5a70ff90beafa 그대로, 인계·커밋 제외.

### 변경 파일과 동작 (18개, K=src/main/kotlin/ulevelp, T=src/test/kotlin/ulevelp, F=frontend/src, E=test/e2e)

- src/main/resources/db/migration/V27__instrument_practice_runs.sql 신규, K/db/Tables.kt — user_id CASCADE, app_id='ulevelp', id UUID 복합 PK, date, seconds 0~86400, 사용자·앱·날짜 인덱스, V23과 같은 RLS·REVOKE, Exposed 정의와 ALL_TABLES 등록. 백업·기존 세션·TODAY·연속 및 주간 일수에 합산하지 않음.
- K/Main.kt, K/routes/InstrumentPracticeRunRoutes.kt 신규 라우트, K/routes/SessionRoutes.kt — 기존 parseQueryDate를 internal로 공유. 인증 후 PUT /api/v1/me/instrument-practice-runs/{runId} {date,seconds} → {ok:true}, GET /api/v1/me/instrument-practice-runs/summary?today=YYYY-MM-DD → {thisWeekSeconds}. 200 no-store, 미인증 401, 형식 400, 날짜 충돌 409. 신규 오류 문구는 “runId가 필요합니다.”, “runId 형식이 올바르지 않습니다.”, “UUID와 JSON 본문을 확인해 주세요.”, “date와 seconds만 보내 주세요.” 및 기존 공통 검증 메시지.
- K/service/InstrumentPracticeRunService.kt 신규 — 인증 사용자와 ulevelp 고정, PostgreSQL ON CONFLICT·greatest·동일 date 조건으로 동시·역순·재전송 처리. 월요일 포함 다음 월요일 제외, 빈 합 0. “연습 기록의 날짜가 일치하지 않습니다.”, 기존 DB_UNAVAILABLE 문구 재사용.
- F/lib/apiClient.ts — instrumentPractice.summary와 save 추가. 이탈 시 현재 인증 토큰으로 즉시 keepalive PUT. F/components/chords/usePracticeRun.ts 신규 — 화면·계정 세대·현지 날짜별 UUID, performance.now 차이 틱당 2초 상한, 자정 분할, 정지·30초·숨김·pagehide·언마운트 전송, 실패 누적분은 화면 내 다음 전송에서 재시도. 비로그인·이전 계정 전송 차단.
- F/components/chords/GuidedPractice.tsx, F/pages/ChordsPage.tsx — CORE·PRO 및 ALL 반복 재생만 연결. 한 번 듣기, 진행 반복 해제, 정지·대기 제외.
- F/pages/HomePage.tsx — 기존 일자·계정별 조회와 지연 폐기 적용. PRACTICE 미터와 캡션을 — 고정에서 PLAYER와 같은 10분/칸·최대 20칸, 1분 미만·0·조회 불가 구분으로 전환. 기존 번역 키 재사용. 모드와 목록·링크·스타일 유지.
- T/db/DatabaseMigrationAndIntegrityTest.kt, T/practicesettings/InstrumentPracticeSettingsTest.kt — V27 버전·테이블·업그레이드 수 갱신. T/practicesettings/InstrumentPracticeRunTest.kt 신규 — 실DB·테스트 JWT로 인증·입력 오류 무기록·동시 쓰기·역순·409·주 경계·A↔B·RLS 활성·CASCADE 확인.
- E/instrument-practice.spec.js — 4가지 재생·계정·실패·이탈 시나리오. E/home-states.spec.js — 지연 목록 8→9종, 월요일 재조회 중 재생 유지. E/layout/home.spec.js — 기존 4폭 PRACTICE 기대값 —→30분·3칸, 0/1/3 및 실패, 펼침 전후 배치와 FEED 분리. 개발산출물/진행_DCR_콘솔후속.md — 선행 상태 및 이 절.

### 실행 근거

- 구현 전 1280px에서 30분 기대에 —로 실패. 진행 반복 해제 시험은 2초 기대에 11초가 저장되어 progSettings.loop 조건 추가 후 통과. Kotlin 최초 getValue 컴파일 오류 수정, 클래스 파일 조회 오류 뒤 단일 프로세스·재컴파일 적용. 첫 실행에서 ALL_TABLES 누락과 신규 테스트 NoClassDefFoundError 확인, 테이블 등록·테스트 메서드명 단축 후 재실행. 테스트 단언 완화 없음.
- 전체 회귀가 포함된 RemoteBuild verify/backend는 제외하고 Mac JDK 21, Docker 격리 PostgreSQL 16.16, Chromium으로 실행. 아래 Playwright 첫 명령은 마지막 펼침 검사 추가 전이며 두 번째는 추가한 검사만 실행했다.

```sh
JAVA_HOME=$(/usr/libexec/java_home -v 21) ./gradlew cleanTest test --tests ulevelp.practicesettings.InstrumentPracticeRunTest --tests 'ulevelp.practicesettings.InstrumentPracticeSettingsTest.upgrade*' --tests ulevelp.song.PracticeSaveApiTest --tests ulevelp.song.SongApiTest --tests 'ulevelp.nx.ExportImportApiTest.NX5*' --tests 'ulevelp.take.TakeApiTest.T1 *' --tests 'ulevelp.take.TakeApiTest.T2 *' --tests ulevelp.db.DatabaseMigrationAndIntegrityTest installDist -Pkotlin.incremental=false -Dorg.gradle.jvmargs=-Xmx3g -Pkotlin.daemon.jvmargs=-Xmx3g --no-daemon --rerun-tasks -Pkotlin.compiler.execution.strategy=in-process
npm run build
node --test test/r1_home.test.js test/design_rules.test.js test/security.test.js test/i18n*.test.js
LAYOUT_SHOTS=1 npx playwright test layout/home.spec.js layout/dcr-home.spec.js home-states.spec.js home-recent-take.spec.js home-category.spec.js community.spec.js progressions.spec.js instrument-practice.spec.js -g 'H05|H06|DCR-4|G03 A의|G04 최근 녹음|G04 HOME의 모든|G03 재생 중|FT home (guest |userData |curation )|home-recent-take|C4a-|CM-1 홈|CM-2 홈|P1[12] 홈|DCR 4채널|UXN recent|UXN empty|DS22-8 다크' --workers=4 --output=test-results/dcr4b-final
npx playwright test layout/home.spec.js -g 'H06-4 모드' --output=test-results/dcr4b-expand
```

- 최종 명령 종료 0. /tmp/dcr4b/final-k.log 2분 35초, build/test-results/test/TEST-*.xml 7개에서 Kotlin 54/54(13 DB, 1 설정 upgrade, 1 run, 11 저장, 25 곡, 2 녹음, 1 가져오기), 오류·실패·skip 0. installDist 실행 파일과 build/libs 동일 JAR, 등록 클래스 3개·V27 SQL 원본 일치 확인. /tmp/dcr4b/final-web 빌드 성공, dist/index.html → dist/assets/index-DFpnBSFK.js(1,662,179 bytes)에 신규 API 확인. 기존 Kotlin deprecated API 및 Vite 500kB 초과 경고. /tmp/dcr4b/final-n Node 60/60. /tmp/dcr4b/final-e.log 및 /tmp/dcr4b/expand Playwright 71+1=72/72.
- H05-1~3 및 H05 원 조건 타깃 통과. 저장 시각·0/0·짧은 저장·메모·녹음·가져오기·미제공·시간대·자정·계정, 좌표·Enter·링크 직접 이동과 구간, 보조 재생·±5·곡/녹음 없음·Drive 실패 복구. H06-1~5 및 H06 원 조건 타깃 통과. 시간 경계와 노트·공유 주 경계, 4채널 0/1/3칸·목록(모드는 3개 유지)·실패, CUE·BANK·ON AIR·OUT·큐레이션, 재생 중 자정·계정 전환과 지연 응답, 서버 누적과 격리. FEED 전용 제목·탭 미노출 확인. 별도 CSS 변경 없음.
- test-results/dcr4b-final/*/home-*.png는 직접 검토한 dcr4b PNG 5개와 바이트 일치. 펼침 전후 좌표 검사 병행.

| 폭 | 배치와 관찰 |
|---|---|
| 390 | 요약·채널·도구 한 열, 긴 제목 생략, 가로 넘침 없음 |
| 768 | 같은 순서로 적층, 20칸과 설명 구별 |
| 1150 | 상단 7+5, 채널 4열, 도구 3열, 24px 간격 |
| 1280 라이트·다크 | 1/3/2/19칸과 10분/30분/2개/19+개, 기준선·명암·잘림 확인 |

- 브라우저는 모의 응답, 서버는 격리 DB로 별도 검증. 실계정 브라우저↔DB 통합·실제 Drive/저장소·실제 소리·OS 잠자기·실기기·전체 회귀·결과 파일·커밋·push·PR·CI·머지·배포 미실행. 실패분은 화면을 벗어나면 복원하지 않으며 첫 주는 출시 후분만 표시.
- 다음은 사용자 지시에 따라 Gemini 주니어 4단계, 마감 종류 중간 step 끝. 위 18개만 인계, YT 제외. 전체 회귀 1회 후 결과·진행·인수인계 정리, main 대상 PR 및 최신 CI·리뷰 확인. 머지는 사용자. 배포 순서는 DB·서버 후 웹.
- **4단계 검증(2026-12-26, Claude 주니어, 중간 step 끝):** 명세 대조 불일치·제품 수정 없음. 전체 회귀 1회 — Node 677 통과·5 건너뜀, Kotlin 522 통과·1 건너뜀, E2E 1,812 통과·1 실패(`G04 HOME의 모든 내부 링크` 병렬 시간 초과, 단독 5/5 통과, 변경 전 main도 1.1~1.3분/제한 90초). H05·H06은 모의·격리 DB 기준 통과. DCR 전 step 종료, 남은 확인은 [계획 §4](../../계획/상용_서비스_계획.md). [결과](../결과/DCR-4b.md).
