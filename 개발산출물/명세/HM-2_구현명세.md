# HM-2 HOME 본문 구현 명세 및 화면 계약

2026-12-27 · main `528a1a74` · **명세 작성 완료, 구현 승인 대기** · [상위 §3.2·4–7](HM_구현명세.md) · [시안](HM_시안.html) · [HM-1 §2](HM-1_구현명세.md) · [진행](../진행_HM_홈문장형.md)

웹 데스크톱·모바일 및 같은 화면을 쓰는 앱에서 입력 직후 자기 연습을 이어가도록 한다. 대표 행동은 HM-1 입력·실행이다. 시니어 직접 구현을 권한다. 계정·날짜·곡·녹음 변경이 경합하고 HOME과 FEED의 DOM 계약이 함께 바뀐다. 본 문서는 코드·HTML 정적 대조 결과다. 동작, 계산 스타일, 실기, 사용자 UX 판정은 미확인이다.

경로 약칭은 F = frontend/src, H = F/pages/HomePage.tsx, K = src/main/kotlin/ulevelp, E = test/e2e. 행 번호는 위 main 기준이다. L0 확정 시안과 상위 §4 우선, §1은 무응답 시 추천안 적용 조건이다. 세부 보정안은 아래와 같다.

## 1. 전제와 판정

| ID | 관찰한 근거와 반례 | HM-2 판정 |
|---|---|---|
| Q1 / P6 | H:398,600–619의 PLAYER는 calendar.summary, PRACTICE는 instrumentPractice.summary(today)의 thisWeekSeconds다. 둘은 다른 수치다. | 추천대로 PRACTICE 주간 합계와 HOME 전용 조회 제거. **이 수치의 화면 접근이 사라진다.** 별도 대체 화면 미확인. 기록 수집은 유지하며 WEEKLY 오늘 분에 합산하지 않는다. |
| Q2 / P6 | H:909–932는 배너와 추천을 같은 스위치로 감싼다. F/components/community/CurationRows.tsx:64–91,143–206은 me.id·조회 성공·비지 않은 줄이 필요하다. F/pages/CommunityPage.tsx:32–44,79–96,176–224는 계정 일치와 모두 탭까지 요구한다. | §5 도달 조건과 기능 이전을 먼저 검증하고 HOME 추천을 제거한다. 같은 컴포넌트여도 바로 열리는 화면과 조작 수는 다르다. 실패 시 해당 제거 및 계획 변경 보류. |
| Q3 / P5 | K/service/SessionService.kt:37–64,104–117,153–176,262와 SongService.kt:96–118,328–364. 같은 날 A를 나중에 쳐도 B를 나중에 수정하면 B가 앞설 수 있다. 목록에 lastPracticedAt이 없고 상세 조회는 선택 뒤다. | **최근 84일의 날짜·수정 시각 내림차순에서 처음 만나는 유효한 보유 곡**으로 한정한다. 동일 정렬값은 서버 응답 순서. 실제 최종 연주 시각 기준이라고 표시하지 않는다. 정확한 시각 순서가 필수면 Q3 변경만 보류하고 별도 서버 계약으로 돌린다. |
| Q4 / P7 | test/design_rules.test.js:97–101,122–139에 96px 고정값이 없고 48px은 HM-1 한정이다. .team_docs/rules/frontend-design.md:110–123은 제목 300과 제한된 크기를 규정한다. | 전역 FONT_STEPS 유지. §6의 숫자 전용 예외만 허용한다. 구역 제목 24px/800은 시안 한정으로 일반 300 규칙과 차이를 기록한다. P7의 설정 저장·거부·복원은 HM-2 범위 밖이다. |
| P8 | F/lib/apiClient.ts:978–985,1783–1789,1880–1885에서 songs는 잘못된 응답을 거부하지만 notes/docs는 배열 누락도 []로 반환한다. H:400–403에서 items만 보면 부분 실패도 0건으로 보인다. | HOME에 한해 응답 배열을 엄격히 확인하는 선택 인자를 제안한다. 전역 반환 동작을 바꾸지 않는다. 승인 없이 공용 계약을 확장하지 않는다. |
| P9 | E/home-category.spec.js:99–115,122–154는 비로그인·0곡에서 #categoryRow를 기다린다. 시안 HM_시안.html:277–282의 첫 화면에는 분류가 없다. | 성공한 빈 회원은 축약하고, 게스트는 회원 조회 성공이 없으므로 기본 전체형으로 둔다. 기존 분류 관리 검사는 노트만 있는 회원으로 옮겨 0곡을 유지한다. 축약 중 분류 관리 진입 소실은 아래 결정 대상이다. |

### 사용자 결정과 기본 적용의 구분

- **구현 승인 시 결정할 보정**은 P8의 HOME 한정 엄격 조회와 P9의 빈 회원 분류 숨김이다. 추천은 둘 다 적용이다. 전자는 다른 화면의 기존 호출을 보존하고 후자는 첫 화면 시안을 지킨다. 분류 선생성이 필요하면 첫 화면에도 분류를 남기는 시안 변경을 먼저 확정한다. 게스트 0곡도 축약하려면 로그인 안내 소실을 함께 결정한다.
- Q1 수치 유지나 Q3 실제 연주 순서가 필수인 경우만 추천안에서 이탈한다. Q2는 증거로 판정한다. Q4의 국소 예외와 전용 색 토큰은 확정 디자인을 구현하기 위한 규칙 차이다. 전역 허용 확대는 승인 대상에 포함하지 않는다.
- HM-1의 사용자 Q1–Q13·F1–F5 UX 판정은 별도 대기다. 여기의 Q1–Q4와 섞지 않는다.

## 2. 구현 파일과 경계

아래는 **다음 구현 단계**의 허용 목록이다. 이 세션은 본 문서 신규 및 진행 파일 수정뿐이다.

| 경로 | 작업 |
|---|---|
| F/pages/HomePage.tsx | 수정. H:357–628 조회·선택·캐시·재생, 629–932 본문 교체, 963–1053 날짜·재시도·표지. H:47–330 분류와 934–951 가져오기 보존 |
| F/pages/HomePage.module.css | 수정. 1–51,121,164–203의 7:5·기존 패널·세 칸·막대 제거, §6 배치. 입력·분류·모달과 공유 선택자 분리 |
| F/lib/apiClient.ts | P8 승인 시만 수정. notes.list와 noteWorkspace.listNoteDocs에 아래 선택 인자 추가 |
| F/styles/tokens.css | 수정. 10–54,140,168–201 세 테마에 --feed-block 한 개 추가. test/r0_core.test.js:39–58은 필수 토큰과 순백 검사. 협업 설명서 §5의 토큰 추가 금지와 다른 상위 §4.2 지정 사항 |
| F/lib/i18n/{ko,en,ja}.mts | 수정. §6 키 동시 반영, 참조가 사라진 키만 제거 |
| F/lib/homeMetrics.mts | 삭제. H:7,600–619와 test/r1_home.test.js:201 이하의 전용 참조를 함께 정리 |
| F/components/community/CurationRows.tsx, Community.module.css(같은 폴더) | 수정. §5 통과 후 home 분기·전용 경고·.discoverSection 및 .discoverTitle 제거. CSS:9–31의 공유 링크 선택자는 유지 |
| 계획/앱_명세.md | 수정 예정. §5 통과 후 119·124행만 함께 정합화 |
| test/{r1_home,r1_settings_notes,design_rules}.test.js | 수정. §7 정적 계약 교체와 예외 경계 검사 |
| E/{home-streak,home-states,home-recent-take,home-category,progressions,i18n-lang,community,cm-ui,av2-community,lb3-pinned}.spec.js | 수정. §7 기능·데이터·대기 조건 및 FEED 이전 |
| E/layout/{home,dcr-home,dcr-lines,dcr-double-lines,dcr-text200,ui-polish}.spec.js | 수정. 배치·제거 대상·테마·확대·초점 검사 |
| E/support/mock-app.js | 수정. 74–75,235–245,266–277의 HOME용 정상 응답에 docs 배열 제공, 상세는 요청 ID와 일치시킨다. 명시적 오류·지연 routes 우선순위 유지 |
| 개발산출물/진행_HM_홈문장형.md | 배치·Red·변경·검증·증거·미실행 기록. 로컬 .team_docs/rules/frontend-design.md의 HM-2 예외도 구현 때 명시하고 강제 추가 금지 |

### 시그니처와 보호 범위

- H:357–367,1002–1022의 export 및 default HomePage(): React.ReactElement, 내부 Dashboard({authState}: {authState: ReturnType<typeof useAuth>}), useResource<T>(key: string | false | null | undefined, read: (live: () => boolean) => Promise<T>) 유지. 반환 pending/data/error/retry 경계를 구역별로 유지한다.
- 내부 선택 결과 resumeId는 string 또는 null(성공 0곡) 또는 undefined(미확정), resumeSong은 SongDto 또는 undefined. H:333–348 latestTake(takes: unknown): TakeDto | null 유지. Cover({videoId,id,recent}: {videoId:string, id?:string, recent?:boolean}): React.ReactElement로 내부 선택 prop만 추가한다.
- P8은 listNotes(tag?: string, strict?: boolean): Promise<NoteSummaryDto[]>와 listNoteDocs(folder?: string, signal?: AbortSignal, strict?: boolean): Promise<NoteDocSummaryDto[]>로 제안한다. HOME만 true, 누락·null·비배열은 home.invalidList 오류로 기존 retry 경로에 전달한다. 기본 동작과 NotesPage.tsx:335,370, GlobalSearch.tsx:124 호출 유지.
- CurationRowsProps.variant는 'community'로 좁히고 export CurationRows(props: CurationRowsProps)의 나머지 me, postsSlot, postsEmpty, emptyExtra, emptyShare, deferDeepLink는 타입·선택성 유지(CurationRows.tsx:28–51). CommunityPage 호출과 CommunityParts.tsx:90–128,325–352 공용 appearance 계약은 변경하지 않는다.
- API 경로·서버 DTO·DB·권한·저장 형식·공용 player·설정·의존성 변경 금지. HomeLoad와 AppShell, F/lib/{progressions.ts,recentSongCache.mts,cardAudio.ts,security.ts}, FEED 본체는 보존한다. HM-3 설정·막대·저장 키는 추가하지 않는다.

## 3. 데이터와 처리 순서

### 기존 읽기 계약

| 요청과 원문 | 사용 필드·권한·오류 |
|---|---|
| GET /api/v1/songs, K/routes/SongRoutes.kt:34–53, K/service/SongService.kt:36–63,228–247,974–977 | 200 songs 배열. userId 한정, sortOrder 오름차순·createdAt 내림차순·id 오름차순. id, title, status, memo, rate, videoId?, a?, b?, pos?, lastDate? 사용. F/lib/apiClient.ts:954–985가 미디어 파싱한 목록만 사용 |
| GET /api/v1/sessions?today=YYYY-MM-DD, K/routes/SessionRoutes.kt:48–74, K/service/SessionService.kt:32–75,104–150 | 인증 사용자, 200 no-store. summary, calendar[{date,totalSeconds,level}], sessions[{id,songId,date,seconds,loops,…}]. 오늘−83일부터 오늘까지 양끝 포함. 역전·366일 초과 400 INVALID_INPUT, DB 미연결 503 DB_UNAVAILABLE. calendar는 양수 초 날짜만 제공 |
| GET /api/v1/songs/{songId}, K/routes/SongRoutes.kt:272–277, K/service/SongService.kt:96–118,327–375, TakeService.kt:34–49 | 200 song, sessions, takes, presets. 곡·세션·녹음 모두 사용자와 곡으로 제한. 미소유·삭제는 404 NOT_FOUND. 상세 세션은 id,date,seconds,loops,lastPracticedAt? 사용. take는 id,sessionId,recordedAt,durationSec,storage,storageKey 사용. take에 songId 필드 없음 |
| GET /api/v1/notes 및 /api/v1/note-docs, F/lib/apiClient.ts:1783–1789,1880–1885 | 로그인, notes와 docs 각각 성공 배열 필요. F/lib/noteWorkspace.mts:265–285의 all/all, AI createdAt과 문서 updatedAt 내림차순. AI id,videoId,title,headline,channel 및 문서 id,title 사용. 상세 선조회 없음 |

기존 소비 필드만 표시했다. 전체 DTO는 위 원문 그대로다. K/api/ApiError.kt:42–50, F/lib/auth.ts:303–317의 status, code, data, message를 유지한다. 무응답·거절·파싱 실패를 0건으로 바꾸지 않는다. 신규 쓰기 요청은 없다.

### RECENT 소유권과 캐시

1. H:357–384의 인증 복원 전 로딩, Dashboard 키 [uid, getSessionGeneration()] 유지. 복원 후 입력을 먼저 열고 목록과 날짜별 조회를 병행한다. 자정·시간대·focus·visibilitychange와 60초 확인을 유지한다. 같은 uid 재로그인도 새 세대다.
2. 회원 목록 성공 0곡이면 즉시 null로 확정한다. 그 외 목록 대기 중에는 상세를 시작하지 않는다. 목록 확정·달력 최초 대기 중에도 임의의 첫 곡을 재생하지 않는다. 달력 성공 시 기본 응답만 앞에서부터 훑어 오늘−83일 이상 오늘 이하, seconds > 0 또는 loops > 0, **현재 목록 id 일치**를 모두 만족하는 첫 행을 고른다. 삭제·타인·무효 행은 건너뛰고 다음 행을 본다. 없을 때만 목록 첫 곡이다. older 응답은 연속일 전용이다.
3. 최초 달력 실패 시 성공 목록 첫 곡으로 임시 표시하고 재시도를 둔다. 재조회 대기·실패에는 같은 세대가 확정한 id가 여전히 목록에 있을 때만 유지한다. 재시도 성공은 다시 선택한다. 목록 제거·오류는 이전 선택보다 우선한다. 목록·달력 응답 순서와 무관하게 현재 렌더에서 정규화하고 effect 전 한 프레임도 이전 곡과 새 상세를 섞지 않는다.
4. H:395–416,422–428,546–569,585,598,621의 first·songs[0] 의존을 선택 결과로 일원화한다. 상세 키는 uid+dayKey+resumeId, 세대는 부모 key로 분리한다. 제목·표지·구간·배속·메모·링크·목록 제외·캐시는 같은 목록 객체를 사용한다. buildPracticeResumeHref(F/lib/progressions.ts:278–305)의 검증된 v, 양의 정수화 t, 유효 a/b, 1 이외 r 유지. 잘못된 영상은 practice.html만 쓴다.
5. 상세 song.id가 요청 id와 일치해야 한다. 불일치·비정상 상세는 조회 실패로 처리한다. 같은 곡 상세의 첫 유효 세션으로 ×loops와 practiceTime(H:971–979, 시각 누락·불량이면 date)을 표시한다. 세션 없음은 반복 수 생략·시각 —. 녹음은 **그 곡 전체** takes의 recordedAt 최신 한 개, 동률은 배열 앞이다. 선택 세션과 녹음 sessionId 일치를 강제하지 않는다. 상세 세션에 songId를 가정하지 않는다.
6. F/lib/recentSongCache.mts:6–17,42–84의 단일 ulp:recentSong = {uid,song} 유지. song에는 videoId,title,a,b,pos,rate,trim한 memo만 쓴다. 복원 후 uid 일치 캐시는 최초 미확정 중 표시 전용이다. songId가 없으므로 상세·녹음·목록 제외의 근거로 쓰지 않는다. 목록 성공 뒤 보유 videoId와 맞지 않으면 즉시 가린다. 확정 시 교체, 성공 0곡이면 삭제, 오류 시 이전 캐시를 다시 노출하거나 빈 결과로 저장하지 않는다.
7. 쓰기·삭제 직전 현재 인증 uid와 세대를 재확인한다. A→B→A, 로그아웃, 언마운트 시 메모리 캐시·선택·이전 take·지연 응답 폐기. B의 저장값을 A 정리에서 지우지 않는다. F/lib/auth.ts:602 로그아웃 삭제 유지. 저장 거부 시 현재 데이터로 동작하며 영속 삭제 성공을 가정하지 않는다. 기존 저장본은 uid만 구별하므로 같은 uid의 과거 저장본에 세대 보증은 없다.
8. H:1002–1019의 key/version/live 검사를 유지한다. 매 렌더 새로 생기는 songs 대체 배열, totals Map, dates, recentTake 래퍼, 재생 시간은 재조회·재생 초기화 effect 의존성에서 제외한다. 확정 id와 안정된 응답 참조를 쓴다. 날짜가 왕복해도 이전 요청이 최신 결과를 덮지 않아야 한다.

### 녹음과 표지

- H:436–521,673–715의 재생 소유자는 uid·세대·songId·take.id다. 날짜 재조회 중 같은 곡의 이전 take만 유지한다. 상세 실패·0건·다른 곡·다른 take·이탈 시 즉시 버튼과 파형을 분리하고 seq 증가, peakRequest.abort, pause, src 제거, load, blob URL 해제, 시간·메시지·상태 초기화. 늦은 Drive URL도 즉시 해제한다.
- 클릭 이전 URL·파형 요청 0회, 얇은 선만 표시. 클릭 시 cardAudio.stop(), Drive 또는 takes.getUrl, safeAudioUrl, loadPeaks(url,48,signal), play 순서 유지. 각 await·파형·audio 이벤트에서 현재 소유자와 요청 확인. loading 연타 차단, pause/resume, 종료 후 0, 실패 시 record.urlIssueFailed 또는 기존 오류/record.playFailed와 재시도. 파형만 실패하면 선과 재생 유지.
- H:1049–1053, F/lib/security.ts:108–111의 검증된 thumb 경로에서 RECENT만 hq720.jpg 우선. error 또는 load 시 naturalWidth ≤120이면 mqdefault.jpg 한 번, 다시 실패하면 photoOff. 목록·노트는 mqdefault부터. 영상별 key로 상태 초기화, 잘못된 ID로 외부 요청 금지.

## 4. 화면 상태와 기능 배치

H:625–628의 AppShell, srOnly HOME h1, #go 및 대화상자는 유지한다. 본문 상태를 바꿔도 입력값·선택·초점·미확정 저장 방지를 초기화하지 않는다. 상위 §0·§3.2와 HM_시안.html:267,277–282가 배치 근거다. 이동은 SafeLink, 제자리 행동은 button, 자동 선택은 추가 확인 없이 처리한다(.team_docs/rules/ux-standards.md S-05·S-12).

| 상태 / 실패 조건 | 보여 줄 결과와 복구 |
|---|---|
| 회원 songs, notes, docs 모두 현재 키로 성공하고 전부 0건 | 입력 → 큰 코드 진행 → 활성 FEED만. 요약·구분선·곡·분류·최근 노트 없음. 진행 실패도 큰 영역에서 재시도. 달력 오류는 숨은 요약 수치로 대체하지 않는다 |
| 0곡 + AI 또는 문서 ≥1 | 전체형. What’s the story?, RECENT home.emptyRecentSong, #songs home.emptySongs, 분류 유지 |
| 1곡 이상 | 전체형. HM-1 문구 유지. 오늘 0초면 0분과 흐린 오늘 밑줄, 양수면 진한 밑줄. 1–59초도 분은 내림하여 0 |
| 게스트 | apiClient.ts:1257–1288의 기기 날짜순 첫 곡, 없으면 빈 안내. 오늘 분 —, 연속일·요일은 기기 날짜로 계산. 내 곡·분류 로그인 안내와 settings.html#account 유지. 노트는 notes.html 진입만, 회원 전용 조회·상세·녹음 없음 |
| 목록·notes·docs 하나라도 대기/오류 | 전체형 유지. 해당 구역 home.loading 또는 role=status 오류와 home.dcr.retry. 성공한 노트 한쪽만 있으면 그 항목을 보여 주되 다른 쪽 대기·오류를 함께 표시. 양쪽 성공 0건에서만 home.emptyRecentNote. 목록 실패는 RECENT —, #songs에서 재시도 |
| 달력 미확정·실패(전체형) | 두 숫자 —, 요일은 날짜만 보이고 연습 여부 미확정, 실패 시 calendar.retry. HM-1 문구는 H:528–538 유지. older만 실패하면 오늘 분·요일 유지, 연속일 —와 older.retry |
| 상세 오류·404·ID 불일치 | 선택한 목록 정보만 유지, 세션·녹음 초기화, detail.retry. 다른 곡 상세나 캐시로 대체 금지. 목록에서 사라지면 §3 재선택 |
| 진행 대기·실패 | 로딩 또는 해당 오류·retry. 게스트와 성공 0건만 기본 시드다. 분류 저장 오류는 기존 #categoryError 유지 |

### DOM과 동작

| 순서 / 배치 | 계약 |
|---|---|
| 1. 자동 선택과 이어서 연습 | section#recentSongCard.panel, h2 RECENT, a#recentSongGo.resume 한 개에 home.linkResume과 #recentSongBody.song, #recentSongThumbLink 안 img#recentSongThumb(빈 alt), strong#recentSongTitle.clip, #recentSongSegment, 선택 #recentSongMemo, 반복 수·시각. 빈 상태 #recentSongEmpty. 링크와 형제인 .transport에 button#recentTakePlay, .timeline의 장식 svg, progress#recentTakeProgress(시작 후), #recentTakeTime. aria-label home.recentTakePlay/Pause, aria-busy, #recentTakeMsg role=status, hidden audio preload=none 유지. ±5·seek 제거 |
| 2. 자동 집계와 기록 이동 | a#weeklyStreakCard.panel → log.html, h2 WEEKLY와 home.linkLog, .stats의 strong.weeklyNumber 두 개(오늘 분, 연속일 순서), 두 번째에 id=streakChallengeBar. 점·도전 문장·주간 일수 /7 제거. div#streakDays.week role=img, aria-label과 7개 span. retry는 링크 밖 |
| 3. 곡 이동·분류 | h2 home.songsTitle, home.linkSongLibrary → log.html#songs. ul#songs.rows에 확정 선택 id 제외 후 원래 순서 앞 4곡 li > a. 표지·제목·상태·배속·날짜, 각 곡 resume URL 유지. 미선택 대기 중에는 중복을 막기 위해 로딩. 유일한 곡이 RECENT면 추가 행 0개, 0곡 문구 금지. 바로 아래 CategoryShortcuts({uid})와 #categoryRow·#categorySettingsBtn·#categorySettings 유지 |
| 4. 코드 미리 듣기·랜덤·연주 | section#progressionPickerSection, h2 home.progTitle, home.linkAll → progressions.html. #progRefBox 하나, #progRefKey·#progRefTitle(제목·출처), a#progRefChords, .pads 버튼, button#btnRandRef, a#progRefPlay. H:39–44,408–409,828–865,1022–1047의 전체 시드·서버 목록 중 선택 id 또는 첫 항목. pickRandom(전체,현재 id), 2개 미만 disabled, 두 링크 playHref 동일. Pads는 id 변경 시 교체·AudioContext 종료, 파싱 실패 버튼 비활성 |
| 5. 노트 이동 | h2 home.noteTitle, home.linkAll → notes.html. ul#recentNoteBody.rows에 items[0]만. a#recentNoteLink와 #recentNoteTitle. doc은 note.html?doc=인코딩한ID 및 제목만, AI는 note.html?id=인코딩한ID·#recentNoteThumbLink·#recentNoteHeadline(headline → channel → home.defaultNoteHeadline). 제목 없음 home.noTitle. 빈 상태 #recentNoteEmpty |
| 6. FEED 이동 | 마지막 a#homeCommunityBanner.communityBanner → community.html. h2#homeCommunityTitle과 설명, 우측 FEED와 aria-hidden 화살표. 별도 #homeCommunityLink·중첩 앵커·버튼 없음. 포커스 외곽선과 Enter 이동 보장 |

- H:524–545,630–647,963–1000을 유지한다. calendar의 totalSeconds만 날짜별로 사용한다. 오늘 분은 floor(초/60), 연속일은 exact일 때만 streak.streakDays. 오늘 양수 84일 또는 오늘 미실시 83일 경계에서 앞 구간을 최대 366일씩 끊길 때까지 조회한다. 미래 제외, 자정과 시간대 갱신 시 날짜 키가 다른 결과 폐기. older 키에도 dayKey를 반영한다.
- F/lib/progressions.ts:134,184–213,235–236의 DOW_LABELS·도전 문구 계산은 공용 그대로 둔다. HOME 영어는 Mo Tu We Th Fr Sa Su, ko·ja는 F/pages/LogPage.tsx:149–157과 같은 log.weekdayMon~Sun 순서로 월 화 수 목 금 토 일 / 月 火 水 木 金 土 日. 각 data-date, 오늘만 data-today=1, 확정 data-practiced=1/0, data-count=미연습 0·연습 1·1200초 이상 2·2400초 이상 3. 미확정은 data-practiced와 count 생략, aria의 days는 —. 확정 0일은 home.noPracticeDays, 그 외 연습 요일만 쉼표로 연결.
- H:722–785,885–931의 #betterFrame·채널/20칸·#modes·#progScope·#progArchBox·#progTasteLink·#vaultFrame·ON AIR·#notionLinks·#discover와 전용 상태·통계·feed/instrument 요청·구독 제거. 공용 cardAudio와 최근 녹음 시작 시 stop 유지. 설정의 주소 저장(F/pages/SettingsPage.tsx:1107–1132)은 보존한다. PlaylistImportModal, onOnlyThis의 v/a/b/r/t, onImported → catRefreshKey 갱신을 유지한다.

## 5. FEED 이전 관문과 계획 변경안

F/lib/features.ts:5–16의 ulp-feature-community는 0이면 꺼짐, 1이면 켜짐, 미설정·저장 접근 실패는 기본 켜짐이다. F/App.tsx:32와 F/components/layout/AppShell.tsx:90의 경로·메뉴 조건을 우회하지 않는다.

| 조건 | 현재와 이식 후 도달 기준 |
|---|---|
| 꺼짐 × 회원·게스트 | 기존 HOME의 추천·박스 모두 숨김. 변경 후에도 둘 다 0개, 메뉴 없음, 직접 community.html 진입은 /로 교체, HOME 추천 요청 0회 |
| 켜짐 × 게스트 | 기존 추천 없음. 첫 진입부터 박스는 노출, 클릭 → #communityGuest → settings.html#account. 추천·담기 권한을 부여하지 않는다 |
| 켜짐 × 회원, me 대기/실패/타 계정 | 박스 이동 가능. 일치하는 readyMe 전까지 #communityLoading 또는 #communityError와 재시도. 이전 사용자 폴더·담기 노출 금지 |
| 켜짐 × 회원, me 일치 | 해시 없는 링크 → 기본 all. 이름 모달은 저장·건너뛰기 후 진행, #folder 딥링크는 기존 deferDeepLink 보존. logs 탭에서는 추천 없음. all 복귀 후 curated·monthly·showcase·following의 비어 있지 않은 줄과 폴더 열기·담기 확인 |
| 일부 빈 줄·전체 빈 결과·오류 | CurationRows.tsx:208–293의 monthly와 Top 5 단독/탭, postsSlot, postsEmpty·emptyExtra·emptyShare, 오류 alert·재시도 유지. HOME 제거로 FEED API 호출까지 삭제하지 않는다 |

1. 제거 전 합성 데이터로 FEED의 네 줄을 각각 채워 확인한다. 빈 줄이 숨는 사례도 별도 확인한다. 카드 → 폴더 열기·닫기·포커스 복귀, 이달의 곡 a/b와 단곡 담기, 무료 폴더 복제 0회와 안내, PRO 복제 1회, 계정 전환·오류 재시도를 단언한다. E/community.spec.js:21–47,87–165,1213–1220,1304–1356의 HOME 전용 모양 검사와 기능 검사를 구분한다.
2. 통과 후 HOME 호출과 전용 분기 제거, 배너부터 같은 기능까지 다시 검증한다. 실패 시 기존 탐색 진입을 유지하고 원인·실패 계정·미도달 동작을 기록한다. 추천 제거가 막히면 HM-2 전체 완료로 보고하지 않는다.
3. 통과한 구현에서만 계획/앱_명세.md:119의 “홈·플레이어 탐색의”를 “FEED 모두 탭·플레이어 탐색의”로, :124의 “이번 달 것이 아직 없으면 홈은 가장 최근 지난 달 것을 보인다”를 “이번 달 것이 아직 없으면 FEED 모두 탭은 가장 최근 지난 달 것을 보인다”로 교체한다. 플레이어 문구·노출 정책·월별 대체 규칙 보존. :127의 GET /api/v1/curation/home은 FEED도 호출하는 기존 API다(CurationRows.tsx:81). 경로를 개명하지 않는다.

## 6. 배치 약속과 문자열

| 상태 | 390·768 및 ≤999px | 1150·1280 및 ≥1000px | 맞춤 |
|---|---|---|---|
| 회원 전체·게스트·노트만·대기·부분 실패 | 입력 → RECENT → WEEKLY → 곡·분류 → 코드 → 노트 → FEED, 한 열 간격 44px | 상단 RECENT / WEEKLY, 하단 곡·분류 / 코드·노트, 각각 1:1 간격 64px | 두 요약 패널에 homeSummary:top,bottom@1000, 1px 이내. 하단 시작선 일치 |
| 성공한 첫 화면 | 입력 → 큰 코드 → FEED | 같은 순서 전폭 | 요약 그룹·단 구분선 없음 |
| FEED 꺼짐 | 마지막 박스와 전용 간격 없음 | 동일 | 공백 열 없음 |
| 전 상태 | HM-1 입력 보존 | HM-1 입력 보존 | homeActions:center-y, homeEntry:center-y@1000 유지. homeChannels·homeTools 삭제 |

- 상하단 사이만 본문 폭 1px --line, 위/아래 여백 넓은 폭 48/44px, 좁은 폭 40/36px로 일반 간격을 대체한다. FEED와 양끝 일치. 패널 2px 윗선 제거, 입력 4px 유지. h2 24px/800, 조작 높이 ≥44px, 긴 번역은 줄바꿈, 키보드 초점 유지. 전역 F/styles/tokens.css:282의 hidden 규칙 포함 계산 스타일을 실측한다.
- RECENT 표지는 넓은 폭 264px·최소 높이 165px, 우측 제목 32px/800 및 정보, 그 아래 ▶·파형·시간 한 줄. 좁은 폭 120px 4:3, 제목 24px/800, 재생 줄 전폭. 제목·메모 한 줄 말줄임에만 기존 G3 사유와 전체 텍스트 제공. 목록 이름 16px·보조 13px. 목록·노트 표지만 흑백, hover 시 컬러.
- WEEKLY 숫자 96px/700, 이름 13px·단위 24px, 넓은 폭 1:1·좁은 폭 간격 28px. ≤374px 또는 두 정수 자릿수 합 ≥5이면 clamp(48px, 7vw, 82px). —는 자릿수 0으로 센다. 숫자와 요일 줄 사이 고정 32px. 긴 숫자·200%에서는 단위와 두 지표가 줄을 바꿀 수 있도록 하고 가림·잘림·가로 스크롤 금지.
- DR-6은 **HomePage.module.css의 단독 .weeklyNumber 규칙 한 곳**에서만 고정 96px 허용. 파일·정확한 선택자·값 모두 대조한다. 복합 목록 선택자나 다른 파일·다른 값 허용 금지. HM-1 .phrase 예외 보존. 요일 ko·ja clamp(24px, 5vw, 38px)/32px, 영어 --font-display 32/24px, 굵기 800. 미연습 color-mix(in srgb, var(--muted) 45%, transparent). --orange-vivid는 오늘 밑줄·재생 위치와 HM-1 표시 전용.
- 코드 칸 높이/글자 64/16px, 첫 화면만 넓은 폭 168/32px·좁은 폭 112/24px. FEED 3px 곡률, 안쪽 세로·가로 26·28px / 22·20px, 제목 32/24px 800, 설명 15/14px. --feed-block 기본 #1D1D1F, 자동 다크·명시 다크 #202226, 문자 --media-ink. 밝은 테마 강제 선택도 검사한다.

| 새 home.* 키 | ko | en | ja |
|---|---|---|---|
| songsTitle | 내 연습 곡 | My songs | 練習曲 |
| progTitle | 코드 진행 | Progressions | コード進行 |
| noteTitle | 최근 노트 | Latest note | 最近のノート |
| linkResume | 이어서 연습 → | Resume → | 続きから練習 → |
| linkLog | 기록 보기 → | View log → | 記録を見る → |
| linkAll | 모두 보기 → | View all → | すべて見る → |
| dayUnit / dayUnitOne | 일 / 일 | days / day | 日 / 日 |
| weekAria | 이번 주 연습한 날: {days} | Days practiced this week: {days} | 今週練習した日: {days} |
| noPracticeDays (보완안) | 없음 | None | なし |
| invalidList (P8 보완안) | 노트 목록을 불러오지 못했어요. | Could not load the note list. | ノート一覧を読み込めませんでした。 |

연속일이 정확히 1일 때만 dayUnitOne. home.dcr.today/streak/minutes, home.communityTitle/Description, home.btnPickRandom/btnPlayProg와 HM-1 키 유지. home.communityLink 제거. home.dcr.week 계열·songs·notes·takes, home.footerPractice/Notes, 범위·취향 전용 키와 discover.title은 전체 사용처 검색 후 미사용분만 세 사전 동시 제거. 공용 home.mode*·streakChallenge*와 NoteUploadDialog의 home.dcr.together 보존. 영·일 번역은 상위 초안 기준이다.

## 7. 타깃 검증 계약

모두 다음 구현 세션의 미실행 항목이다. E 아래 파일은 .spec.js를 생략했다. HM-1 입력·IME·붙여넣기·계정·저장 단언을 보존한다. 결과가 달라져야 할 검사와 현행 동작을 계속 지키는 검사를 구별한다.

| ID / 파일 | 준비 → 실행 | 기대 결과 / 잡아야 할 버그 |
|---|---|---|
| B01 home-states, layout/home | 회원 3목록 응답 순서 교차, 각각 지연·500·누락 배열·성공 0·재시도, AI만·문서만·게스트 두 상태 | 최종 3성공 0건에서만 축약. 대기 중 축약 깜빡임·빈값 오판·입력 재마운트 없음. P8 기본 호출자 회귀 없음 |
| B02 home-recent-take, home-states | 목록 A,B,C, 미소유 X → 무효 A → loops만 있는 B → 양수 C, 오늘−83/−84일, 동날 수정순 반례, 없음·초기 달력 실패·복구 | X 건너뛰고 B 선택, 상세 요청 경로·제목·v/t/a/b/r·표지·메모·캐시·take URL 모두 B. 경계 밖 제외, 무후보 A. 달력보다 목록이 빨라도 A 상세 선요청 0 |
| B03 같은 파일 | A→B→A·같은 uid 세대 변경·로그아웃 도중 목록/상세/Drive/URL/play/peaks 지연 성공·실패, 손상·타 uid 캐시와 저장 거부 | 이전 제목·링크·메시지·소리·파형·저장 덮기 없음. blob 해제와 abort 확인. 0곡 확정 후 캐시 재노출 없음. 상세 id 불일치·404·500은 재생 불가와 재시도 |
| B04 home-recent-take | 자정 재조회 중 같은 곡·다른 곡·같은 곡의 새 take·0개, 연타·일시정지·재개·종료, hq 오류/120/121·mq 오류 | 같은 재생만 유지. 최신 recordedAt·동률·시간·실패 복구·cardAudio 정지 보존. ±5 없음. 파형 최초 무요청. 표지 대체 횟수·무한 재시도 방지 |
| B05 home-streak, home-states | 0·1·59·60·1199·1200·2399·2400초, loops만, 월·일 경계, 자정·시간대·오래된 응답, older 실패→재시도 | strong 2개, count 0/1/2/3, 오늘 밑줄·7일 순서·aria·day/days. loops만으로 오늘 분·연속일 증가 금지. E/home-streak.spec.js:28–57의 83/84·366일 범위와 미확정 — 유지 |
| B06 home-category, home-states, layout/playlist-links | 곡 0/1/5/6개, RECENT 목록 중간, 노트만 있는 0곡 계정으로 C4a 실행, 목록 가져오기 | 제외 후 최대 4곡 순서와 URL. 로그인 안내·생성·중복·이름·순서·삭제·Esc·서랍 전달·가져오기 후 갱신 유지. 3성공 빈 회원의 분류 숨김은 별도 검사 |
| B07 progressions, home-states, home-linked-note | E/progressions.spec.js:578–605 P11·P12와 AI/문서 시각 역전·한쪽 실패 | all 범위 랜덤·1개 비활성·키·출처·미리 듣기·연주 URL 유지. HOME 취향/범위 0개, 진행 전용 화면 검사 유지. 최신 1개 링크·문서 표지 없음, 노트 상세 선조회 0회 |
| B08 community, cm-ui, av2-community, lb3-pinned | §5 계정·스위치·이름·탭·오류 표 → 배너 키보드 진입과 각 폴더·담기·고정·닫기 | 기존 #discover 기능 단언을 FEED의 data-row와 data-folder-id로 이전. 로그인·무료·PRO 요청 수, a/b, 포커스, 경합 유지. HOME에서 instrument·episodeLogs·curation/home 요청 0회 |
| B09 layout/home, layout/dcr-home, layout/ui-polish | §6 상태별 폭, 밝음·어두움·자동 다크, 긴 제목·메모·수치, FEED on/off | E/layout/home.spec.js:310–366,705–714의 DS2 배경·링크·초점·정렬을 새 구조로 검증. 배너 전체 링크 하나, 최하단과 구분선 양끝, 패널 오차 ≤1px. 제거 구역·2px 선·빈 공간 0 |
| B10 layout/dcr-lines, layout/dcr-double-lines, layout/dcr-text200, i18n-lang | #modes·#discover를 실재하는 곡 행·본문 경계로 교체. E/i18n-lang.spec.js:213–220의 빈 회원 대기는 축약 확정으로 변경. 320·374·375·390·768·820·999·1000·1150·1280 × ko/en/ja × light/dark, 100/200% | 숫자 합 4/5 경계, 장문·요일·단위·44px·접근 이름·탭 순서, 중복 선·겹침·잘림·가로 넘침 없음. 사라진 요소 0개만으로 레이아웃 통과 금지 |
| B11 Node | test/r1_home.test.js:141–149,174–206 H3·H6 및 H06-1/3, test/r1_settings_notes.test.js:156–161 OUT 단언 교체. DR-6 검출기에 정상·다른 파일·다른 선택자·선택자 목록 입력 | pickRandom·playHref·상세 미조회·앱 진입 유지. 삭제된 지표 단위 검사만 제거. OUT 부재와 설정 보존. 숫자 규칙만 96px 통과, 전역 허용 시 실패. 사전 누락·미사용 0 |

### 구현 완료 체크리스트

- [ ] `git status -sb -uall` 및 `git worktree list`로 기준과 충돌을 확인한다. 기존 HOME_입력중심_* 3개·다른 변경은 그대로 둔다.
- [ ] 진행 파일에 §6 배치를 먼저 기록한다. B08 기존 FEED 경로 확인 후 spec을 먼저 쓰고 `npm run test:e2e -- test/e2e/layout/home.spec.js test/e2e/home-states.spec.js test/e2e/home-recent-take.spec.js`로 기존 화면의 순서·선택·개수 실패를 기록한다. 환경 실패는 Red가 아니다.
- [ ] 구현 후 `npm run build` 종료 0 및 dist/index.html과 참조 JS·CSS 실파일 확인. 진행 파일 타깃 명령 모두 종료 0, B01–B11 단언·실행 수·경고·미실행 구분. skip·known 추가, 빈 catch, 전역 검사 완화 금지.
- [ ] `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/home.spec.js` 성공과 390·768·1150·1280 캡처 직접 검토. 같은 빌드의 로컬 앱에서 RECENT 이동·재생, 기록, 분류, 코드, 노트, FEED 담기·뒤로가기 직접 조작. 시안 대조표·증거 경로·합성/실계정 구분, 사용자 UX 판정 별도.
- [ ] `git diff --check` 출력 없음, `git status -sb -uall`과 diff로 §2 범위·문구·로직 확인. 실패 시 관련 변경만 한 단위로 복구하고 데이터 변환은 하지 않는다. 시니어는 진행 기록과 주니어 4단계 멘트까지다. 전체 회귀는 중간 step 마지막 주니어 4단계에서 한 번, 게시·결과 파일은 그 단계 권한을 따른다.
