# TRAILS 기록 화면 구현 명세

2026-12-08 · 사용자 검토본 · 구현 단위 `TRAILS 기록`

[화면 계약](화면계약_TRAILS기록.md) · [사용자 확정 시안](TRAILS_기록_시안.html) · [진행 기록](../진행_TRAILS_기록.md)

## 1. 코드 전제와 변경 범위

| ID | 현재 코드에서 확인한 사실 | 이 단계의 구현 경계 |
| --- | --- | --- |
| P1 | `/log.html`은 `LogPage`를 렌더한다. 지금은 최근 28일 잔디 달력과 별도의 선택일 세션 목록을 표시한다. 초기 선택은 첫 응답 세션 날짜, 세션이 없으면 오늘이다. `frontend/src/App.tsx:46`, `frontend/src/pages/LogPage.tsx:268–294,374–383,453–565` | `기록`의 초기 선택을 현지 오늘로 변경하고 월별 달력과 기록 목록을 한 패널 쌍으로 묶는다. |
| P2 | 기록 합계는 현재 요약 카드에 있고 달력 CSS는 7열·최대 48px의 3px 사각 및 `lv0`~`lv4`를 사용한다. 앱 셸이 컨테이너 폭을 맡고 전역 `[hidden]`은 `display: none !important`를 강제한다. `frontend/src/pages/LogPage.module.css:30–77,105–192`, `frontend/src/components/layout/AppShell.module.css:1–8`, `frontend/src/styles/tokens.css:249–256` | 기록 화면에 한정해 배치·스타일을 적용하고 공통 CSS와 셸을 유지한다. CSS 계산값과 테마 대비는 구현 검증 항목이다. |
| P3 | 로더는 인증 계정과 요청 순번을 검사한다. 계정 키로 `OwnedLogPage`를 분리하고, 기존 뷰 세대는 탭·상세 변경 또는 언마운트에 연동된다. `frontend/src/pages/LogPage.tsx:193–222,235–294,337–362` | 기록 요청에는 현지 날짜·인증 세대·뷰 생존 검사도 적용한다. 날짜 선택은 네트워크 재조회 없이 같은 응답에서 파생한다. |
| P4 | 성공 응답은 서버 DTO `summary`, `calendar`, `sessions`를 사용한다. 날짜 범위는 인증 유저의 `sessions.date`로 제한되고 집계와 녹음 조회에도 사용자 필터가 적용된다. `src/main/kotlin/ulevelp/routes/SessionRoutes.kt:56–75`, `src/main/kotlin/ulevelp/service/SessionService.kt:24–64,75–151` | 기존 API를 그대로 소비하고 서버·DB·공개 집계 계약을 유지한다. |
| P5 | `calendar`는 양의 합계만 돌려준다. 녹음 저장 시 0초 세션이 생성될 수 있고, 세션 DTO에는 해당 날짜와 녹음 배열을 실을 수 있다. `src/main/kotlin/ulevelp/service/SessionService.kt:135–178`, `src/main/kotlin/ulevelp/service/TakeService.kt:114–146,322,478` | 양의 시간 표시는 `calendar`, 실제 상세·빈 상태는 `sessions`로 각각 판정한다. |

변경 대상은 `frontend/src/pages/LogPage.tsx`, `LogPage.module.css`, 날짜·요일 및 `log.*` 문구의 `frontend/src/lib/i18n/{ko,en,ja}.mts`, 관련 기록 E2E다. 날짜 계산은 기록 화면에 귀속시키고, 기존 공유 컴포넌트, API 클라이언트의 공개 시그니처, 백엔드, FEED의 84일 집계와 곡 보관함·상세를 유지한다. `log.pageSub`, `log.titleCalendar`, `log.titleWeekTotal`, `log.titleMonthTotal`, `log.emptyDateSessions`와 신규 행·범례 이름을 세 언어에서 맞춘다. 기존 키를 바꾸기 전 소비처를 확인한다. 명세 검토 후 단일 시니어 구현을 제안한다. 날짜·로드 상태와 인증 전환이 같은 화면의 선택 및 세션 조작에 연결된다.

## 2. 날짜와 요청 계약

1. **기준 날짜.** `getLogTodayStr()`와 같은 브라우저 현지 날짜를 `YYYY-MM-DD`로 만든다. PLAYER 저장도 현지 `getTodayStr()`에서 날짜를 만들며, 서버는 입력을 날짜로 저장한다. `SessionsTable.date`는 날짜 컬럼이며 타임스탬프는 별도 필드다. `frontend/src/pages/LogPage.tsx:32–38`, `frontend/src/pages/PracticePage.tsx:70–73,564,1432`, `src/main/kotlin/ulevelp/routes/PracticeRoutes.kt:49–50`, `src/main/kotlin/ulevelp/service/PracticeService.kt:184–191`, `src/main/kotlin/ulevelp/db/Tables.kt:109–123`.
2. **변환.** 표시 날짜·조회 범위·세션 조인은 동일한 날짜 키를 사용한다. 키의 연·월·일을 숫자 성분으로 파싱하고 달력 일 단위 연산을 사용한다. 현지 날짜 키를 UTC 타임스탬프처럼 읽는 `new Date('YYYY-MM-DD')`, 날짜 키 생성에 `toISOString().slice(0, 10)`, 날짜 증가에 고정 24시간 밀리초를 쓰는 방식은 피한다. 브라우저의 현재 날짜를 먼저 확정한 뒤 달력 요일·월 계산을 한다. API의 `date`를 `takes[].recordedAt`, `createdAt`, `updatedAt`이나 사용자 언어로 재분류하지 않는다. `Intl.DateTimeFormat` 등에서 실제 날짜 성분과 현재 앱 언어(`ko`·`en`·`ja`)를 사용한다.
3. **월 범위.** `monthStart`는 현지 오늘이 속한 월의 1일이다. 달력에는 `mondayOffset = (weekday + 6) % 7` 개의 선행 빈 칸과 1일부터 말일까지 날짜를 놓는다. `todayDay >= daysInMonth - 6`이면 다음 달 쪽에 `7 - mondayOffset(nextMonthStart)` 개의 날짜를 붙인다. 범위는 연말·윤년을 포함해 달력 날짜 연산으로 계산한다. 선택일은 범위와 요청의 입력이 아니다. 기록 목록의 시작 인덱스는 `clamp(selectedIndex - 2, 0, days.length - 5)`이고 선행 빈 칸은 인덱스 계산에서 제외한다.
4. **목록 요청.** 기록 탭 진입 및 기준 날짜 갱신 시 `apiClient.sessions.list({ today: todayKey, from: monthStartKey, to: todayKey })`를 호출한다. 세 값은 같은 현지 날짜 스냅샷에서 구한다. 해당 월의 오늘까지가 양끝 포함 조회 범위다. 이번 달의 미래 날짜 및 붙인 다음 달 날짜는 표시·선택할 수 있으며, 현재 조회 범위의 기록 상세는 비어 있다. 이 날짜를 눌러도 추가 요청이나 월 이동은 일어나지 않는다. API가 허용하는 최대 일자보다 먼 미래 날짜를 조회할 필요도 없다. 기록 탭 재진입은 기존과 같이 재조회한다.
5. **현지 날짜 교체.** 기록 화면이 활성인 동안 다음 현지 자정에 한 번 갱신하고, 절전 등으로 놓친 날짜는 창 포커스 또는 문서 가시성 복귀 시 다시 계산한다. 날짜 키가 그대로면 추가 재조회 없이 유지한다. 같은 달이면 유효한 명시적 선택을 유지하고, 기본 선택은 새 오늘을 따라간다. 월·계정이 바뀌면 명시적 선택을 초기화해 오늘로 시작한다. 취소 가능한 타이머와 리스너는 탭 이탈·언마운트 시 정리한다.

`GET /api/v1/sessions`는 `Authorization`을 요구한다. `today` 생략 시 UTC 오늘, `to` 생략 시 `today`, `from` 생략 시 `to - 83일`이다. 명시한 날짜는 `2000-01-01`~서버 UTC 내일, 범위의 양끝은 포함하며 `from <= to`, 최대 366일이다. `200 OK` 응답은 `Cache-Control: no-store`를 사용한다. 입력 오류는 `400 INVALID_INPUT`, 인증 실패는 `401 UNAUTHORIZED`, DB 미연결은 `503 DB_UNAVAILABLE`이다. 클라이언트는 기존 오류 경로로 처리한다. `frontend/src/lib/apiClient.ts:1269–1279`, `src/main/kotlin/ulevelp/Main.kt:375–387`, `src/main/kotlin/ulevelp/routes/SessionRoutes.kt:21–38,48–75`, `src/main/kotlin/ulevelp/service/SessionService.kt:68–75,262–263`, `src/main/kotlin/ulevelp/api/ApiError.kt:37–45,57–76`.

## 3. 응답과 렌더링 규칙

| 응답 | 사용 계약 |
| --- | --- |
| `summary.thisWeekSeconds`, `summary.thisMonthSeconds` | 둘 다 필수 숫자(서버 `Long`). 서버의 이번 주 월요일~일요일과 기준 월 전체 합계다. `today`가 월초면 `thisWeekSeconds`에 지난달 날짜가 포함될 수 있다. 집계는 `from`·`to`와 독립적이고 저장된 미래 날짜가 집계 기간 안에 있으면 서버 합계에 포함될 수 있다. 시안의 표본 `weekStart`·`slice` 계산은 제품 집계에 사용하지 않는다. 선택일·표시 범위와 무관하게 서버 값을 `fmtDuration`으로 표시한다. `SessionService.kt:78–102,181–187`, `TRAILS_기록_시안.html:192–194`. |
| `calendar[]` | `date`(문자열), `totalSeconds`(숫자), `level`(정수). 소유 세션의 날짜별 초 합계가 양수인 날만 있다. `date`로 조회하고 누락은 성공 응답에서 양의 시간이 없는 날이다. `totalSeconds > 0`이면 달력 먹색 채움, 오른쪽 행의 점 및 `fmtDuration(totalSeconds)`를 제공한다. `level`은 기존 서버 호환 필드다. 날짜 선택·점 판정은 원본 초 단위를 쓰므로 60초 미만도 기록이 된다. `SessionService.kt:30–35,135–151`, `frontend/src/components/songRecord/SongRecordParts.tsx:15–22`. |
| `sessions[]` | `id`, `songId`, `songTitle`, `songArtist`, `date`, `segment`, `memo`는 문자열, `seconds`, `minutes`, `loops`는 숫자, `videoId`, `a`, `b`, `rate`는 nullable이다. `partStats`는 nullable JSON(기본 null), `coveragePct`는 정수(기본 0), `takes`는 배열, `mediaType`은 기본 `youtube`다. 선택된 `date`의 항목만 기존 순서로 렌더한다. 정렬은 날짜 내림차순, 날짜 안에서 업데이트 내림차순이며 녹음은 녹음 시각 오름차순이다. `SessionService.kt:37–64,104–133,153–178`. |

렌더링에는 세션 ID 기반의 `PracticeSessionCard`와 `fromSessionWithSong`을 재사용한다. 기존 `surface="day"`, 세션 메모 성공 후 갱신, 테이크 삭제 성공 후 목록 동기화, 곡 링크·녹음·공유 동작을 보존한다. 연습 합계가 0이고 테이크가 있으면 행에 `녹음`, 테이크 없는 0초 세션이면 `기록 있음`이다. 한 날짜의 `sessions[]`가 비어 있을 때 선택 상세에 빈 문구를 표시한다. 테이크를 제거해도 서버의 세션이 남아 있으면 `녹음` 표시는 `기록 있음`으로 바뀐다. 상세는 선택 버튼의 다음 형제 영역으로 배치하여 카드 컨트롤의 클릭과 키보드 조작이 날짜 버튼과 겹치지 않게 한다. `frontend/src/pages/LogPage.tsx:522–563`, `frontend/src/lib/episode.mts:209–226`, `frontend/src/components/songRecord/PracticeSessionCard.tsx:182,316–350,497`.

기록 화면을 `loading`, `success`, `error`로 구분한다. 달력 구조 및 선택은 모두에서 유지한다. 대기·실패 상태에서는 합계에 자리표시 `—`를 쓰고 행에 빈 데이터 판정을 내리지 않으며 상태 알림은 한 곳에서 읽을 수 있게 한다. 성공에서만 합계·점·상세와 빈 상태를 표시한다. 비로그인은 로그인 패널만 제공하며 기록 조회를 시작하지 않는다. 실패한 화면의 기록 재진입으로 재조회한다. `sessions`·집계가 없는 응답을 성공한 빈 배열·0으로 변환하면 안 된다.

요청마다 인증 UID·인증 세대·기록 뷰·날짜 키·순번을 캡처한다. 날짜 키 전환·새 요청·탭/곡 상세 전환·언마운트·로그아웃에서 이전 결과를 무효화한다. 성공·실패 적용에 같은 검사 조건을 사용하고 새 화면에서는 이전 키의 데이터가 첫 렌더에도 보이지 않게 한다. 선택은 사용자 이벤트로 처리하고 응답으로 덮어쓰지 않는다. 요청 effect는 UID, 날짜 키, 뷰처럼 값이 안정적인 입력에 의존한다. 기존 `sessions.list`는 취소 신호를 받지 않으므로 이 단계에서는 늦게 끝난 요청의 UI 쓰기를 막는다. 메모·테이크의 지연 완료도 해당 뷰·조회 키·세션에 맞을 때만 화면 데이터에 반영한다. `frontend/src/pages/LogPage.tsx:235–294,337–362`, `frontend/src/lib/auth.ts:286–319,756`, `frontend/src/lib/apiClient.ts:1269–1279`, [프런트 상태 규칙](../../.team_docs/rules/frontend-state.md).

## 4. 구현 수락 기준

| ID | 조건 | 관찰할 결과 |
| --- | --- | --- |
| T1 | 브라우저 현지 `2026-12-08`, 1일 화요일 | 선행 빈 칸 1개와 날짜 버튼 31개, 오늘 선택. 초기 목록은 6~10일. 응답 첫 항목이 7일이어도 8일 선택 유지. |
| T2 | `2026-12-24` → `12-25`, `2021-02-22`, `2024-02-23`, `2026-02-22` | 12월은 24일에 다음 달 버튼 0개, 25일부터 1월 1~3일. 2021년 2월 22일에는 2월 28일까지와 3월 1~7일, 2024년 2월 23일에는 2월 29일까지와 3월 1~3일, 2026년 2월 22일에는 2월 28일까지와 3월 1일을 표시한다. 점선은 다음 달 날짜에만 있다. |
| T3 | `2026-12-29`, 달력 31일 → 목록 1월 1일 → 달력 1월 3일 | 입력마다 양쪽 `aria-pressed`와 큰 날짜가 동일 키로 변경되고 상세가 선택 행 아래 하나만 열린다. 마지막 목록은 12월 30일~1월 3일. 조작한 버튼 쪽 포커스 유지, 추가 세션 요청 없음. |
| T4 | 고정 시각 `2026-12-08T01:00:00Z`를 `Asia/Seoul`·`America/Los_Angeles`에서 비교, DST 경계와 연말 자정 포함 | 지역별 오늘이 각각 8일·7일이고 요청 범위와 선택이 해당 날짜를 사용한다. DTO `date`와 테이크 UTC 시각이 달라도 표시 날짜는 DTO 기준이다. DST 전후 날짜 누락·중복이 없고 월이 넘어가면 선택·요청 키가 새 월로 바뀐다. |
| T5 | 현지 `2026-05-01`, 4월 30일 20초·5월 1일 40초 | 목록 요청은 `from=2026-05-01&to=2026-05-01&today=2026-05-01`의 세 값을 사용한다. 실제 서버 합계는 주 60초·월 40초이고 목록에는 5월 1일만 등장한다. UI 선택을 바꿔도 `fmtDuration(60)`·`fmtDuration(40)`은 그대로다. 일 집계가 1초인 날에도 주황색 점이 있다. |
| T6 | 세션 없음, 0초 녹음 전용, 0초 세션, 같은 날 여러 곡, 마지막 테이크 제거 | 선택일 상세의 빈 상태와 세션 카드 수가 응답과 일치한다. 녹음 전용은 점 없이 접근 가능하고 마지막 테이크 삭제 후에도 남은 세션을 표시한다. 버튼에 선택을 알리는 이름과 상태가 있고 롤링 28일 조회 가정에 의존하지 않는다. |
| T7 | 초기 지연, 오류, 기록 재진입, 기록→곡 전환, 현지 날짜 변경, A→B·로그아웃·언마운트 후 이전 요청 성공/실패 | 대기·실패 때 0과 빈 기록이 먼저 나타나지 않는다. 유효한 요청만 완료되고, A의 제목·세션·녹음·합계·오류가 B 또는 다른 화면에 나타나지 않는다. 새 요청을 올린 뒤 이전 요청을 풀어 결과와 오류 모두 검사한다. 별도로 격리 API 검증에서 B가 A의 날짜·합계·녹음을 얻지 못하는지 확인한다. |
| T8 | 라이트·다크, 390·767·768·1150·1280px, 빈 목록/여러 세션/길고 줄 바뀌는 제목 | 화면 계약의 두 패널 기준선, 모바일 순서·간격, 7열, 일자 원형·점선·주황 점, 접근 가능한 포커스, 가로 스크롤·잘림·겹침 유무를 확인한다. `곡` 탭·곡 상세·기존 세션 카드의 조작과 게스트 로그인 동선을 회귀 확인한다. |

먼저 `test/e2e/layout/log.spec.js:83–137,159` 일대에서 새 범위의 배치 약속(`data-align-group`)과 월별 기대를 검사한다. 기존 28일·스파인·사각 날짜 단언은 바뀐 계약으로 대체하고 곡 화면의 독립 단언은 유지한다. 기록 요청·날짜 선택·소유권 회귀를 기능 E2E에 둔다. 화면 변경 Red → 구현 → 표적 검증(`npm run test:e2e -- test/e2e/layout/log.spec.js`) → `LAYOUT_SHOTS=1`의 390·768·1150·1280px 증거와 767px 경계 단언을 남긴다. 사용자 검수용으로 같은 폭 시안/구현 대조표와 Q1~Q13 검토 자료를 기록한다. 로컬 실행 앱에서 날짜 두 방향 조작, 월말 선택, 세션·녹음 접근을 직접 확인한다. 기존 격리 서버 소유권 검증은 `src/test/kotlin/ulevelp/session/SessionApiTest.kt:480–483`을 기준으로 확인한다. 모의 API E2E, 격리 실서버 통합, 운영 확인의 결과는 각각 기록한다. 검증은 구현 단계의 수락 조건이다.
