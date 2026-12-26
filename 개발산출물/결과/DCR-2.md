# DCR-2 결과 — PLAYER · TRAILS 공통 테이크

2026-12-26 · Mac · 시니어 구현, 주니어 4단계 검증·게시 · `step/DCR-2` → `main` · 기준 `1b60d10f`(PR #180 머지) · **중간 step 끝**(전체 회귀 1회).

## 인수 판정

근거와 상세는 [진행 파일](../진행_DCR_콘솔후속.md)의 ‘DCR-2 구현’ 절, 기준은 [구현명세 §5·§7](../명세/DCR_구현명세.md)·[검증명세](../명세/DCR_검증명세.md)·[TRAILS 계약 §6](../명세/화면계약_TRAILS기록.md#6-dcr-2-개정--테이크-행과-세션-카드-2026-12-26)·[PLAYER 계약 끝 절](../명세/화면계약_내비_PLAYER.md#dcr-2-개정--player-테이크-목록-2026-12-26)이다.

| ID | 확인 내용 | 판정 |
| --- | --- | --- |
| T01 | 연결·미연결 녹음 1회씩, 녹음 없는 세션 한 줄, 타 곡 섞임 없음, 로딩·실패 시 0 미표시, 다시 시도 | 통과 |
| T02 | PLAYER·날짜·곡 상세에서 1건만 펼침, 재생·±5 양끝·완료·접기, 소리 하나, 날짜 이동 뒤 완료 유지, 삭제 취소·실패·성공, 재생 실패 뒤 새 주소, SCORES 전환 시 정지 | 통과 |
| T03 | 두 개까지 고르기, 셋째 선택 시 선입 제거, 교대 듣기, 해제, 고른 녹음의 세션 삭제 시 해당 슬롯만 비움(`practice-record` UXR1-3), 날짜 화면 비이동 | 통과 |
| T04 | 머리 배치, 0%·미공유 생략, 768·1150·1280에서 두 열 상·하단 차 1px 이하, 외곽 상자 없음 | 통과 |
| T05 | 2000자 제한, 저장 중 비활성, 이중 클릭에 PATCH 1회, 실패 뒤 글 유지, 저장 전·저장 중 날짜 이동, 시트 닫았다 열기 | 통과 |
| T06 | 구간·배속 링크, 빈 값·기본 속도 생략, 영상 없는 세션 연습 링크 숨김, 세션 삭제 취소·실패·성공, 공유 창 왕복, 무료 회원 막힌 이유 표시 | 통과 |
| G01 | 펼친 테이크 포함 빈 두 줄 0(`dcr-double-lines`), Sunny 12.10·12.25 메모 빈값·입력·초점·저장 중·오류·저장 후(`dcr-lines`) | 통과 |
| G02 | 펼친 상태 글자 200%·390px 넘침 0(`dcr-text200`), Enter·Space·Tab 순서, 중첩 단추 0, 터치 44px | 통과 |
| G03 | 재생 주소 대기 중 계정 A→B에서 이전 소리·펼침·메모 초안 0, 공유 기능 끔, 무료·Pro, 늦은 공유 응답(`cm-ui` SR-16) | **모의 환경** 통과 |
| G04 | 재생·`⋯`·삭제 이중 누름에 요청·소리·창 하나, 직접 주소, 실패 뒤 재시도 | **모의 환경** 통과 |

## 변경

서버 제품 코드·DB·API 변경 없음.

- `songRecord/`: `SongRecordParts.tsx`·CSS(`TakeItemRow`·`TakePlayer`·`useTakePicks`·`CompareArea`), `useSessionActions.tsx`(신규, 메모·공유·삭제), `PlayerSessionSheet.tsx`(신규), `SongRecordPanel.tsx`, `PracticeSessionCard.tsx`·CSS, `TakeCompare.tsx`·CSS.
- 공통/페이지: `MoreMenu.tsx`·CSS(`hint`·`danger`), `LogPage.tsx`·CSS(별도 `abPanel`·`sortAbTakes` 제거), `PracticePage.tsx`.
- 다국어: `ko/en/ja.mts` 쓰지 않게 된 문구 27개 삭제 및 신규 문구 반영.
- 테스트: `test/e2e/dcr-takes.spec.js`(신규), `test/e2e/support/take-audio.js`(신규), `test/r3_practice_log.test.js`, `test/e2e/{cm-ui,community,practice-record,trails-record,xss}.spec.js`, `test/e2e/layout/{dcr-double-lines,dcr-text200,log,practice,profile,share-dialog}.spec.js`.
- 문서: `화면계약_TRAILS기록.md` §6, `화면계약_내비_PLAYER.md` 끝 절, `진행_DCR_콘솔후속.md`, `인수인계_메모.md`, `결과/DCR-2.md`.
- 미추적 `개발산출물/명세/YT_구현명세.md`는 별도 작업이라 커밋에서 제외하고 보존한다.

## 기존 시험의 전후 대응

| 이전 | 지금 |
| --- | --- |
| 행마다 A/B 선택 상자(`.ab-select`, UXR1-1~8, RECFIX1-1, T4, xss E5) | `비교`를 켜고 행을 눌러 고르기. 고른 순서·늦은 응답 폐기·재렌더 유지 단언은 그대로 |
| 비교 중 녹음 삭제 뒤 슬롯(UXR1-3) | 비교 중에는 행이 펼쳐지지 않아 곡 상세의 세션 삭제로 같은 조건을 만든다 |
| 카드의 공유 단추(`data-share-action`) | 세션 `⋯`의 `data-menu-item`. 막힌 이유는 툴팁 대신 보이는 글(CUI-08) |
| 곡 상세에 같은 녹음 두 줄(SR-13) | 한 줄. 완료·삭제가 접힌 행에 반영되는지 확인 |
| PLAYER 세션 카드의 ✕(SL2-07·08), 커버리지 막대(T3) | 세션 시트의 삭제와 `커버리지 75%` 글자 |
| 달력·날짜 패널의 바탕·여백(TR-L1~L3), 곡 기록 카드 상자(DC-2a) | 바탕·여백·상자 없음. 간격과 상·하단 맞춤 단언은 그대로 |
| `LogPage` 소스의 A/B 문자열 검사(R3-P1·P8·P11) | R3-P1은 새 id, R3-P8은 T03으로 이동, R3-P11은 `TakeCompare`·`TakePlayer`의 늦은 응답 방어 |

## 시안과 다른 점

- 비교 화면은 시안의 새 부품 대신 곡 탭에서 이미 쓰는 두 줄 비교(`TakeCompare`)를 다시 썼다.
- TRAILS 날짜 화면의 테이크 번호는 그 세션 안의 순서다(날짜 응답에는 곡 전체 녹음이 없다). 같은 녹음의 번호가 곡 상세와 다를 수 있다.

## 흐름 점검 (F1~F5)

- **F1(위치·즉시 반응):** 테이크 행을 누르면 바로 아래에 재생기가 펼쳐진다.
- **F2(상태 피드백):** 완료·저장·삭제·실패가 그 자리에 표시된다.
- **F3(되돌리기·안전):** 녹음과 세션 삭제는 확인 뒤 실행하고 되돌릴 수 없음을 알린다.
- **F4(접근 단계):** 재생까지 2번, 메모까지 PLAYER 2번(펼침→`⋯`)·TRAILS 0번.
- **F5(경계·오류 상태):** 불러오는 중·빈 목록·실패·권한/조건 막힘 확인.

## 검증 (최종 코드 · 중간 step 끝 전체 회귀 1회)

| 명령 | 결과 |
| --- | --- |
| `npm run build` | 성공 (`tsc --noEmit && vite build`, 2.52s) |
| `npm test` | **675 통과 · 5 건너뜀 · 0 실패** (총 680건, 58 suites, 4.22s) |
| `npm run test:e2e` | **1,775 통과 · 0 실패** (2.9m) |
| `git diff --check` | 오류 0 |

로그는 `test-results/dcr-2/e2e-full.log`(git 무시 경로, 이 PC에만 있다). 로컬 빌드본 화면 검토(390·768·1150·1280 × 라이트·다크 48장 촬영, 15장 육안 확인, API 모의)는 시니어 단계 기록(`test-results/dcr-2/look/`)이며, 4단계에서 제품 코드 변경이 없어 재촬영하지 않았다.

## 미실행 범위

RemoteBuild, 실계정·실제 Supabase 저장소·실제 Drive 녹음, 실기기(iOS·Android), 실제 소리, 영어·일본어 화면의 육안 확인(사전 키 일치만 검사).

## PR · CI · 리뷰

PR [#181](https://github.com/choise-hun/doloop/pull/181), `full-e2e` 라벨.

- 첫 head `40b3d417`: CI run 51864950713에서 `UXR3-PL08`(`test/e2e/layout/practice.spec.js:1091`) 1건 실패(즉시 500 모의 응답으로 체크박스 상태가 복원돼 Playwright `uncheck()` 단언과 경합). 자동 리뷰(Codex) P2 2건.
- 수정 head `58010d86`:
  - `UXR3-PL08`: `.uncheck()` → `.click()` + PATCH 요청 증가 확인 후 되돌림 단언으로 보강.
  - Codex P2 반영 2건(각 스레드 답글·resolve 완료):
    1. `useSessionActions.tsx:65`: 저장 중(`saving.current`) 원래 `saved`와 같은 값으로 되돌려도 명시적 초안을 지우지 않도록 수정 + 회귀 테스트(`test/e2e/dcr-takes.spec.js`: T05 저장 중 메모 되돌림).
    2. `LogPage.tsx:614`: `activeSongIdRef`로 이전 곡에서 시작한 삭제 응답이 다른 곡 상세를 갱신하거나 초점을 뺏지 않도록 진입·응답 검증 추가.
- 타깃 재검증(`58010d86`): `npm run build` 성공, `dcr-takes.spec.js`·`practice-record.spec.js` 44/44, `UXR3-PL08` 1/1 통과.
- 최신 CI(`58010d86`): [run 51865718094](https://github.com/choise-hun/doloop/actions/runs/51865718094) **21개 체크 전부 통과**(대기 0 · 실패 0, Node · Kotlin · E2E 16분할 · Docker · `CI ok`).
