# HM-3 이번 주 기록 표시 방식 구현 명세 및 화면 계약

2026-12-27 · main `1cdc7e20` · 명세 작성 완료, 구현 승인 대기 · [상위 §3.3·4·6·7](HM_구현명세.md) · [확정 시안](HM_시안.html) · [HM-1 §2](HM-1_구현명세.md) · [HM-2](HM-2_구현명세.md) · [진행](../진행_HM_홈문장형.md)

설정 → 화면·언어 → 이번 주 기록에서 요일 글자(기본)와 막대그래프 중 하나를 고른다. 같은 기기에서 HOME을 다시 열거나 새로고침해도 선택이 유지된다. 구현 담당은 **[시니어]**로 제안한다. HM-1:35의 주니어 예비 배정을 재검토했다. 기존 두 화면의 DOM·클래스와 ST1 테스트 계약이 함께 바뀌므로 협업 설명서 §1.2:76–79를 적용한다. HM-3 한 중간 step으로 유지한다. 게시·전체 회귀는 별도 4단계다.

F = frontend/src, H = F/pages/HomePage.tsx, S = F/pages/SettingsPage.tsx, K = src/main/kotlin/ulevelp, E = test/e2e. 줄 번호는 위 커밋 기준이다. 아래는 정적 대조와 수용 기준이다. 실행 결과·계산 스타일·실기기·사용자 UX 판정은 미확인이다.

## 1. 전제와 결정

| ID | 실제 근거와 실패 조건 | 계약 |
|---|---|---|
| P10 | F/lib/security.ts:3–40,85–92. raw.set은 빈 문자열이면 삭제하고 예외를 삼키며 void다. raw.get은 미존재와 읽기 예외 모두 빈 문자열이다. 삭제와 재조회가 함께 차단돼도 letters로 보일 수 있다. | HM-1:35의 실패 오표시 방지를 위해 §2의 **저장 결과 확인과 오류 문구**를 제안한다. 공용 raw 시그니처는 유지한다. |
| P11 | F/lib/settingsRegistry.mts:29–31,49–80,90–97, S:233–307,419–431,809–854. 요약은 등록 순서로 만들고 본문은 직접 렌더한다. 별칭도 실제 자손이어야 한다. | 양쪽에 같은 순서로 한 번 추가한다. 해시 대상은 요청한 요소 그대로다. 새 그룹이나 별도 탐색 로직은 없다. |
| P12 | H:350–382,442–463,484–493,527–551,653–654. 인증 세대에 따라 재마운트하며 날짜 타이머·비동기 응답으로 다시 그린다. totals와 labels는 렌더마다 생성된다. S:226–231의 테마는 별도 이벤트를 쓴다. | 최초 마운트와 뒤로 가기 캐시 복원에서만 표시 설정을 읽는다. 설정 조작 후 확인은 별도다. 날짜·재생·언어 변경으로 저장하지 않는다. |
| P13 | K/routes/SessionRoutes.kt:56–75에서 인증 사용자와 from/to/today로 조회하고 200, no-store로 응답한다. K/service/SessionService.kt:30–35,59–64,135–150,270–275의 calendar 목록은 date와 totalSeconds(Long, 비널)를 담는다. 서버 level은 900/1800/3600초 기준이다. | H:541–546의 1200/2400초와 practiced를 그대로 쓴다. 세션 재합산·서버 level·악기 연습 합산 금지. 새 요청·경로·필드·상태 코드·DB·권한 변경 없음. |
| P14 | HM_시안.html:130–133,191–195,262–268은 컨테이너 820px과 인라인 높이를 쓴다. F/pages/HomePage.module.css:437–450,478–494의 요일에는 flex·밑줄·영어 크기가 있다. F/styles/tokens.css:39–41,81,128–145,190–207,242–250에 색·전역 box-sizing·820px 여백 규칙이 있다. | 상위 §4 우선으로 뷰포트 999/1000px에서 높이를 바꾼다. 막대 전용 클래스와 속성 선택자를 쓴다. 820px은 그래프 분기점이 아니다. |
| P15 | F/pages/SettingsPage.module.css:57–68,125–134,385–426,505–531. 행은 줄바꿈 가능하지만 버튼은 nowrap, 그룹은 overflow:hidden이다. | 확대 시 잘림 가능성은 미확인이다. W07에서 실측하고 필요할 때만 새 구역 안에서 줄바꿈·최소폭을 조정한다. |

## 2. 기기 저장과 복원

- F/lib/security.ts의 ULPStorageKey에 `'ulp:week-view'`만 추가한다. 레거시 이관·인증·테마·언어·백업 변경 없음. 동일 origin의 같은 브라우저 프로필에서 게스트와 계정 A/B가 공유하는 표시 선호다. 계정별 기록이나 uid를 저장하지 않는다.
- 신규 F/lib/weekView.ts에서 `WeekView = 'letters' | 'bars'`, `getWeekView(): WeekView`, `setWeekView(v: WeekView): boolean`을 export한다. 읽기는 raw.get의 정확한 문자열 `bars`만 bars다. 미존재·빈 값·letters·대소문자 차이·공백·JSON·읽기 거부는 letters다. 읽으면서 정리하거나 덮어쓰지 않는다.
- **P10 승인안** — 상위 §3.3의 void 예시를 새 함수에서만 boolean으로 보완한다. raw.set('ulp:week-view', v === 'bars' ? 'bars' : '') 직후 이 함수 안에서만 localStorage.getItem('ulp:week-view')로 원문을 확인한다. bars는 정확히 'bars', letters는 null일 때만 true다. 접근 예외·불일치는 false다. 빈 문자열 저장이나 정규화된 값 비교로 삭제 성공을 판정하지 않는다. 직접 읽는 이유는 raw.get이 null과 예외를 구분하지 못하기 때문이다.
- 설정은 현재 선택 재클릭 시 해제하지 않는다. 다른 선택은 동기 저장 후 성공하면 해당 선택 하나만 활성화하고 오류를 지운다. 실패하면 마지막 확인 선택을 유지하고 행 안에 §4 오류를 role=status로 표시한다. 포커스를 유지하고 다시 선택할 수 있다. 쓰기 후 읽기만 막히면 실제 저장 여부는 불명이다. 성공 안내·자동 원복 쓰기 금지. 재진입 시 다시 읽는다.
- S와 H의 Dashboard 각각 useState 지연 초기화로 첫 렌더부터 반영한다. 뒤로/앞으로 이동으로 기존 문서가 복원될 때 pageshow의 persisted=true에서 재조회하고 설정의 이전 오류도 해제한다. 마운트당 리스너 하나, 정리 시 해제, 의존성에 파생 배열·Map을 넣지 않는다. 일반 재진입은 초기화로 충분하다. 실시간 탭 동기화·전용 변경 이벤트·폴링은 추가하지 않는다.

## 3. 설정 화면과 상호작용

F/lib/settingsRegistry.mts의 appearanceLanguage.items를 screen → weekView → language로 둔다. 추가 항목은 다음과 같다.

~~~ts
{ id: 'weekView', titleKey: 'settings.secWeekView', renderKey: 'weekView',
  targetId: 'weekView', aliases: ['hWeekView'], availability: 'always', kind: 'fixed' }
~~~

S에서 #screen과 #langSec 사이에 section#weekView.set-sec + styles.groupItem을 둔다. data-setting-render-key="weekView", aria-labelledby="hWeekView", h2#hWeekView 한 개. 기존 settingRow 안에 settingRowInfo(라벨과 설명 한 문장), seg-pill + segPill(role=group, aria-labelledby="hWeekView")을 둔다. 설명에 별도 해시 id를 만들지 않는다. segBtn 두 개는 type=button, data-week-view="letters" 또는 "bars", aria-pressed 불리언으로 구분한다. data-theme를 쓰지 않는다.

| 기능·트리거 | 위치·이동·취소 | 상태·포커스 | 근거 |
|---|---|---|---|
| 설정 진입·요약 펼치기 | 게스트·회원·owner 모두 기존 화면·언어 details 안. 기본 접힘, 요약 하위 문구만 등록 순서로 자동 추가. 다시 접어도 저장 유지 | 기존 summary 키보드 동작과 마운트 유지 | L0 시안 191–195, L1 상위 §3.3, L2 S-11 |
| settings.html#weekView 또는 #hWeekView | 직접 진입·hashchange·이력 이동 모두 기존 탐색으로 조상 펼침 | 각각 section 또는 h2로 스크롤·초점. 새 해시·세대 변경 시 이전 예약 폐기 | L1 S:233–307 |
| 클릭·탭·Enter·Space | 현재 행에서 즉시 적용, URL·이력 유지. 반대 선택으로 되돌림 | Tab 순서 글자 → 막대, 누른 버튼 초점 유지, §2 실패 처리 | L1 상위 §3.3, L2 S-12·S-14·S-15 |
| HOME 진입·WEEKLY 누르기 | 자동 표시, 기존 카드 전체가 log.html 링크. HOME 전환 버튼 없음 | 막대는 탭 정지점이 아니다. 재시도는 링크 밖 | L1 HM-2 §4, H:527–551 |

## 4. 문구

F/lib/i18n/{ko,en,ja}.mts의 settings.secScreen 인근(ko:457, en·ja:447)에 같은 키를 추가한다. 앞 네 행은 상위 §6 원문이며 마지막 행만 P10 제안이다. 키는 모두 정적 t 호출 또는 기존 사전 검사에서 추적 가능한 형태로 참조한다.

| 키 | ko | en | ja |
|---|---|---|---|
| settings.secWeekView | 이번 주 기록 | This week | 今週の記録 |
| settings.weekViewDesc | 홈의 WEEKLY에 보이는 모양이에요. | How WEEKLY looks on Home. | ホームのWEEKLYの表示です。 |
| settings.weekViewLetters | 요일 글자 | Day letters | 曜日 |
| settings.weekViewBars | 막대그래프 | Bar chart | 棒グラフ |
| settings.weekViewUnconfirmed | 설정이 저장됐는지 확인할 수 없어요. 다시 선택해 주세요. | Couldn’t confirm the setting was saved. Please select it again. | 設定の保存を確認できませんでした。もう一度選んでください。 |

HOME은 ko:1242–1243, en·ja:1228–1229의 home.weekAria({days})·home.noPracticeDays를 유지한다. 월 화 수 목 금 토 일 / Mo Tu We Th Fr Sa Su / 月 火 水 木 金 土 日 순서와 숫자 단수·복수, WEEKLY, 기록 보기 링크 문구를 바꾸지 않는다.

## 5. HOME 상태와 배치 약속

H:527–551의 #weeklyStreakCard, #streakChallengeBar, #streakDays[role=img] 각각 하나를 유지한다. #streakDays에 data-week-view를 두고 기존 7개 직계 span의 key·data-date·오늘만 data-today=1·확정 시 data-practiced와 data-count·data-en을 보존한다. aria-label의 days는 연습한 요일만 쉼표와 공백으로 연결한다. 확정 0일은 기존 없음 번역, 미확정은 —다.

| 상태 | 두 모드 공통 계약 | bars |
|---|---|---|
| 회원 달력 성공 | 오늘 분은 초/60 내림, 정확한 연속일만 수치. 미래 날짜 제외 | 미연습 0 → 4%, 연습 1–1199초 1 → 34%, 1200–2399초 2 → 67%, 2400초 이상 3 → 100% |
| 게스트 | 기기 곡 날짜로 연습 여부와 연속일을 계산하고 오늘 분은 — | 날짜만 있으면 기존 count 1, 없으면 0. 초를 추정하거나 회원 조회하지 않는다 |
| 달력 대기·실패 | 숫자 둘 다 —, 요일·오늘 속성 유지, practiced/count 속성 생략. 실패 시 calendar.retry | 그래프 자리와 요일만 유지, 채움 없음. 4%나 오늘 주황 막대로 미확정을 0으로 표현하지 않는다 |
| older만 대기·실패 | 오늘 분·요일 유지, 연속일 —, 실패 시 older.retry | 확정한 일별 막대 유지 |
| 곡·노트·문서 모두 성공 0건 회원 | 기존 compact에서 WEEKLY 전체 없음. 일부 실패·노트만·게스트는 전체형 | 숨김 중 선호값 보존 |

| 화면 | 390·768 등 ≤999px | 1150·1280 등 ≥1000px | 정렬·검사 |
|---|---|---|---|
| 설정 | 설명 다음 선택 쌍, 공간 부족 시 쌍 전체 다음 줄 | 같은 기존 행, 가용폭 기준 줄바꿈 허용 | appearanceDisclosure:left,right 및 col·secs 유지. 두 버튼 상하단 차 ≤1px, 각 높이 ≥44px |
| HOME 전체형 | RECENT 다음 WEEKLY, 한 열 간격 44px. 그래프 112px | 1:1 간격 64px, 그래프 96px | homeSummary:top,bottom@1000 차 ≤1px. 숫자 줄 아래 32px. 기존 구분선·하단·입력 그룹 유지 |
| HOME 축약형 | 입력 → 큰 코드 → 활성 FEED | 같은 순서, 전폭 | 숨은 그래프 여백·정렬 구성원 없음 |

- letters는 기존 .week 규칙과 오늘 4px 밑줄까지 보존한다. bars는 F/pages/HomePage.module.css에 별도 클래스, 7등분 grid, 열 간격 10px. 각 span 안에 장식 막대(aria-hidden)와 small 요일, 행 간격 8px, 중앙 정렬. 전체 높이에는 요일을 포함한다. 요일 행과 간격을 뺀 영역을 100%로 보고 하단을 맞춘다. 영어 확대 시 한 글자씩 줄바꿈을 허용하고 열의 라벨 영역 높이를 맞춘다.
- 막대는 data-count별 CSS 높이, 배경은 오늘 --orange-vivid 우선(확정 0도 포함), 나머지 연습 --ink, 미연습 --surface3. 요일 14px/1.2, 기본 --muted, 연습 --ink/700. 주황 글자·오늘 밑줄 중복·인라인 style·전역 토큰/글자 단계 변경 금지. HM-2 숫자와 374px·합계 5자리 축소 기준 유지.

## 6. 검증 명세

먼저 대상 spec을 작성해 변경 전 실패 단언을 기록한다. 환경 오류나 기존 동작 통과를 Red로 세지 않는다. E/support/mock-app.js:193–198의 local은 매 문서마다 재주입되므로 저장 왕복 시험에서 week-view를 계속 심지 않는다. 같은 context의 실제 클릭과 원문 조회로 검증한다.

| ID · 대상 | 입력과 필수 단언 |
|---|---|
| W01 test/settings_registry.test.js:5–10, E/layout/settings.spec.js:1028–1085 | 항목 전 필드·순서·두 해시의 groupId/renderKey/targetId 일치. ST1_RENDERED에 descendantIds=['hWeekView'] 추가. 누락·중복·오타·번역 누락 음성 검사와 기존 오류 순서 보존 |
| W02 E/layout/settings.spec.js:213–271,1090–1159 | 세 역할 keys에 weekView 추가, 그룹 targets 개수 그대로. 요약·본문 순서, 초기 접힘, 두 해시 직접 진입·변경·뒤로/앞으로·연속 해시·계정 전환 중 낡은 초점 차단. 키보드·단일 pressed·테마/언어 불변·추가 서버 변경 요청 0 |
| W03 E/layout/settings.spec.js, E/home-streak.spec.js | 미설정·빈 값·BARS·공백·JSON → letters, 읽기 부작용 없음. 실제 설정 bars → 원문 bars → HOME → reload → 설정 letters → 키 null → HOME 재확인. A/B·게스트 공유와 다른 context 기본값 분리. 뒤로 가기 양방향 및 persisted 복원 확인. 합성 pageshow와 실제 캐시 적중을 구분 |
| W04 E/layout/settings.spec.js | 해당 키만 getItem/setItem/removeItem 예외, 무시된 쓰기, 삭제+재조회 동시 거부, 쓰기 성공 후 조회 거부를 분리. 초기 읽기 거부 시 기본, 확인 실패 시 이전 선택·오류·초점 유지, 차단 해제 후 재시도·재진입. 다른 저장소·설정 영향 없음 |
| W05 E/home-streak.spec.js:118–137, E/home-states.spec.js:304–306 | B05 글자 밑줄 단언 유지. bars에서 0/1/59/60/1199/1200/2399/2400초, 미래·loops만·게스트·확정 0일·미확정·실패/재시도·older·축약/부분 실패·자정·A→B 지연을 검사. 두 모드 숫자·요일·aria·링크 동일, 이전 계정 막대 노출 0 |
| W06 E/i18n-lang.spec.js:147–163,229–231, test/i18n.test.js | ko/en/ja의 요약·제목·설명·두 선택·오류 원문, 언어 전환 후 선호 유지, 양 모드 7요일·접근 이름, 키 누락·미사용 0 |
| W07 E/layout/{home,settings,dcr-text200}.spec.js | 320·374·390·768·820·999·1000·1150·1280 × ko/en/ja × light/dark, 100/200%. 실제 표시된 7열·버튼 존재부터 단언. §5 높이·간격·막대 실높이와 바닥선 ≤1px 오차, 오늘 0/양수와 다른 날 계산색, 터치·초점·긴 숫자·요약 잘림/겹침/가로 넘침 검사. 공통 가드 완화 금지 |

완료 증거는 [진행 파일](../진행_HM_홈문장형.md)의 재개 순서를 따른다. 실패 시 해당 변경만 분리해 원인을 기록한다. 저장 데이터 이관은 없다. 이전 버전은 새 키를 사용하지 않으므로 사용자 저장소를 초기화하지 않는다. 사용자 Q1–Q13·F1–F5 판정은 자동 검사와 구분한다.
