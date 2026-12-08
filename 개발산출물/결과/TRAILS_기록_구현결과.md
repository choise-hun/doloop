# TRAILS 기록 화면 구현·검증 결과

2026-12-08 · 브랜치 `feat/trails-record` · [구현 명세](../명세/TRAILS_기록_구현명세.md) · [화면 계약](../명세/화면계약_TRAILS기록.md) · [진행 기록](../진행_TRAILS_기록.md)

## 1. 구현 요약 및 변경 파일

- `frontend/src/pages/LogPage.tsx`:
  - 브라우저 현지 날짜(`YYYY-MM-DD`) 기반 월별 달력(`buildTrailsCalendarModel`) 및 5일 목록(`getAgendaSlice`) 구현.
  - 월말 마지막 7일(`todayDay >= daysInMonth - 6`) 다음 달 첫 주 일요일까지 부착(`data-next-month="true"`), 연말·윤년·DST 안전 정오 연산 적용.
  - `apiClient.sessions.list({ today, from: monthStartKey, to: today })` 단일 스냅샷 호출 및 `summary`/`calendar`/`sessions` 필수 응답 검증(`isValidSessionListResponse`).
  - `loading` / `success` / `error` 상태 분리(대기·실패 시 합계 `—`, 빈 기록 판정 미노출, `#logMsg` 단일 상태 알림).
  - 요청 순번(`logReqSeqRef`)·인증 세대(`authGenRef`)·뷰 세대(`viewSeqRef`)·날짜 키(`todayKeyRef`)·마운트 여부 동시성 가드 및 `onMemoSaved`/`onTakeRemoved` 지연 반영 가드.
  - 현지 자정 타이머 + `window.focus` + `visibilitychange` 날짜 교체 감지(같은 달 명시적 선택 유지, 월 변경 시 초기화).
  - 달력·목록 양방향 선택 동기화 및 선택 후 조작 버튼 포커스 복원(`pendingFocusRef`), 선택 행 바로 아래 `PracticeSessionCard` 상세 1곳 펼침.
  - `곡` 탭(`#pane-songs`), 곡 상세(`#pane-song-detail`), 비로그인(`#logGuest`) 및 기존 export(`fmtDuration`, `fmtTakeMeta`, `getLogTodayStr`, `build84Days`, `sortAbTakes`) 유지.
- `frontend/src/pages/LogPage.module.css`:
  - 개요 줄(밑줄 탭 + 이번 주·이번 달 합계), 데스크톱 2열(`minmax(264px, 0.9fr) minmax(0, 1.25fr)`, gap 20px, 상·하단 일치 `data-align-group="recordPanels:top,bottom@768"`), 모바일 1열(`≤ 767px`, gap 12px, 달력 패딩 12px·간격 4px).
  - 테두리형 패널(`1px solid var(--seam-hairline)`, `var(--radius-block)`, `var(--paper)`), 원형 날짜(`50%`, 최대 44px), 다음 달 점선(`border-style: dashed`), 연습 채움(`--ink`), 선택 채움(`--fill1`, 글자 `--now-ink`), 주황 점(`7px`).
- `frontend/src/lib/i18n/{ko,en,ja}.mts`:
  - `log.pageSub`, `log.titleWeekTotal`, `log.titleMonthTotal`, `log.titleCalendar`, `log.emptyDateSessions` 갱신 및 신규 행·범례·요일 키 3개 언어 대칭 추가.
- `test/design_rules.test.js`:
  - `FONT_STEPS`에 확정 시안·화면 계약 §1 선택 일자 `DD` 크기 `clamp(48px, 7vw, 82px)` 추가.
- 테스트:
  - `test/e2e/layout/log.spec.js`: `TR-L1`(1280/1150/768 2열·상하단 일치·원형 날짜·밑줄 탭), `TR-L2`(767/390 모바일 1열·간격·패딩·넘침 0), `TR-L3`(다크 테마)로 갱신. `layoutSuite`, `UI-1`, `DS23-L2`, `AS-3` 유지.
  - `test/e2e/trails-record.spec.js`: T1~T7 기능 E2E 신규 작성.
  - `test/e2e/support/mock-app.js`, `test/e2e/cm-ui.spec.js`, `test/e2e/layout/share-dialog.spec.js`: 실제 서버 계약(`summary` 필수, 초기 선택 = 현지 오늘)에 맞게 모의 세션 응답 정렬.

## 2. 시안·구현 대조 및 Q1~Q13 검토

`LAYOUT_SHOTS=1`로 생성된 1280px(라이트/다크), 1150px, 768px, 390px 스크린샷을 확인했다.

| 폭 / 테마 | 시안 기준 | 구현 확인 결과 |
| --- | --- | --- |
| 1280px 라이트 | 개요 줄(밑줄 탭 + 합계), 2열 패널 상·하단 일치, 원형 날짜·주황 선택, 5일 목록·선택 반전 | 일치 (`recordPanels:top,bottom@768` 차이 ≤ 1px, 필 0개) |
| 1280px 다크 | 표면 `#242422`, 선택 날짜 `#FF6B2B`, 선택 행 `#ECECE4` 반전 | 일치 (`TR-L3` 및 `log-userData-1280-dark.png` 확인) |
| 1150px / 768px | 2열 유지, 7열 달력, 가로 넘침 0 | 일치 (`FT log`, `TR-L1`, `log-userData-768.png` 확인) |
| 767px / 390px | 1열 세로 쌓기(달력 → 기록), 간격 12px, 달력 패딩 12px·칸 간격 4px, 가로 넘침 0 | 일치 (`TR-L2`, `log-userData-390.png` 확인) |

- G0~G9 자동 검사(넘침·겹침·잘림·가로 스크롤·토큰 색·처짐·터치 대상·간격·대화상자·접근 이름): `log` 및 `log-songs` 전 폭 통과(실패 0건).
- Q1~Q13 시각 검토: 헤더·개요 줄·두 패널 기준선·원형 날짜·범례·선택 행 반전·상세 영역 모두 겹침/잘림/가로 스크롤 없음.
- 흐름 점검 F1~F5: 로그인 기록 진입(오늘 선택) → 달력/목록 양방향 선택·포커스 유지 → 월말/다음 달 선택(`#calendarMonth` 노출, 추가 조회 없음) → 0초 녹음/세션·마지막 테이크 삭제 전환 → 지연·오류·계정 전환 레이스 방어 모두 E2E로 검증 완료.

## 3. 검증 범위 및 결과

| 구분 | 실행 명령 / 대상 | 결과 |
| --- | --- | --- |
| 빌드 | `npm run build` (`tsc --noEmit && vite build`) | 통과 |
| 단위/규칙 | `node --test test/r3_practice_log.test.js test/design_rules.test.js test/guardrail_checklist.test.js test/i18n.test.js` | 31/32 통과 (`LA-1`은 Windows 워크트리 CRLF 체크아웃으로 기존 파일 주석 정규식 미매칭; `LogPage.tsx` 개별 LF 검사 `LA1_BAD: []` 0건 확인) |
| 레이아웃·기능 E2E | `LAYOUT_SHOTS=1 npx playwright test test/e2e/trails-record.spec.js test/e2e/layout/log.spec.js` | 33/33 통과 (T1~T8, FT G0~G9, TR-L1~L3, DS23-L2, AS-3) |
| 관련 회귀 E2E | `npx playwright test test/e2e/xss.spec.js test/e2e/layout/share-dialog.spec.js test/e2e/cm-ui.spec.js test/e2e/practice-record.spec.js` | 103/103 통과 (수정 후 4건 재실행 4/4 통과 포함) |
| 격리 실서버 소유권 | 백엔드 무변경 · 기존 검증 기준 `src/test/kotlin/ulevelp/session/SessionApiTest.kt:480-483` 확인 | 기존 테스트 유지 (실서버 재실행은 백엔드 무변경으로 생략) |
| 운영 확인 | 미실행 | PR 머지·배포 후 확인 범위 |

## 4. 명세와 달라진 점

- 확정 시안과 화면 계약 §1의 선택 일자 `DD` 글자 크기 `clamp(48px, 7vw, 82px)`를 그대로 적용하기 위해 `test/design_rules.test.js`의 `FONT_STEPS`에 해당 값을 추가했다.
- `sessions` 응답에 `summary` 필드가 필수인 계약(명세 §3)과 초기 선택일=현지 오늘 계약에 맞춰 기존 E2E 공용 fixture(`mock-app.js`, `cm-ui.spec.js`, `share-dialog.spec.js`)의 모의 응답을 실제 서버 형식에 맞게 정렬했다.
