# HM-2 결과 — HOME 본문 개편 및 불필요 구역 제거

2026-12-27 · Mac · 시니어(Codex) 구현, 주니어(Gemini) 4단계 검증·게시 · `step/HM-2` → `main` · 기준 `528a1a74`(PR #194 머지) · **중간 step 끝**(전체 회귀 1회).

## 완료 판정 (문서 운영 §3)

| 구분 | 판정과 근거 |
| --- | --- |
| 구현 | 완료(머지 대기) — [PR #195](https://github.com/choise-hun/doloop/pull/195), 제품·테스트 커밋 `f487672d`, CI [run 52102609851](https://github.com/choise-hun/doloop/actions/runs/52102609851) 20/20 통과(Kotlin 1건 skipped), Codex 리뷰 지적 0건 |
| 화면 연결 | 로컬 확인 — `HOST=127.0.0.1 PORT=3147 node server.js`(`dist/`) + 모의 인증·API로 390·768·1150·1280 4폭 직접 조작(RECENT 이동·녹음 재생, WEEKLY 기록, 곡·분류, 코드 랜덤·패드, 노트, FEED 배너·빠른 담기·뒤로가기) 및 시안 대조 확인(시니어) |
| 통합 검증 | 미실행 — 실제 서버·격리 DB·실제 계정·실기기 미검증(가짜 API E2E로만 검증) |
| 운영 확인 | 운영 미확인 — PR 머지·배포 전 |

## 명세 대조

기준은 [상위 명세](../명세/HM_구현명세.md), [시안](../명세/HM_시안.html), [HM-2 구현 명세](../명세/HM-2_구현명세.md)(Q1–Q4·P5–P9 승인)다. 4단계에서 제품 코드를 수정하지 않았고, 전체 회귀에서 발견한 `test/e2e/xss.spec.js` E1 기대값만 HM-2 구조(`#recentSongTitle`·`#songs` 분리 및 `#nlPractice` 제거)에 맞춰 갱신했다.

- **RECENT·소유권·캐시·표지(Q3·P5)**: 최근 84일 내 유효 보유 곡 첫 행 선택(없거나 최초 달력 실패 시 목록 첫 곡, 재조회 중 기존 선택 유지). 제목·표지·링크·메모·목록 제외·캐시 일원화. 상세 `song.id` 일치 검증, 곡 전체 최신 `recordedAt` 녹음 1개, Transport 곡·take별 분리 및 이탈 시 정지·abort·blob 해제. `hq720.jpg` → `mqdefault.jpg` → `photoOff` 폴백, ±5 제거.
- **WEEKLY·DR-6 국소 예외(Q4·P7)**: 오늘 분(`floor(초/60)`), 연속일(`exact`일 때만, 1일 `dayUnitOne`), 7요일 글자(ko·ja·en)와 `role="img"`·`aria-label`·오늘 주황 밑줄·`older` 날짜 키 반영. `HomePage.module.css` 단독 `.weeklyNumber` 한 곳만 96px 허용(전역 `FONT_STEPS` 유지).
- **내 연습 곡·코드 진행·최근 노트·FEED 박스**: 선택 곡 제외 4곡 + `CategoryShortcuts`, 전체 범위(`all`) 코드 진행 1개(패드·랜덤·연주), AI/문서 통합 최신 노트 1건(문서 표지 없음), 마지막 전체 링크 `#homeCommunityBanner`(`--feed-block` 라이트 `#1D1D1F` / 다크 `#202226`).
- **제거·이관(Q1·Q2·P6)**: CHANNELS·20칸 막대·7모드·취향/범위·ON AIR·홈 추천 줄(`CurationRows` `home` 분기)·OUT·작심삼일 점·`homeMetrics.mts` 및 미사용 i18n 30키 제거. B08 관문(FEED 모두 탭 4줄·폴더·빠른 담기·권한·경합) 통과 후 `계획/앱_명세.md` 119·124행을 FEED 모두 탭 기준으로 정합화.
- **엄격 배열 검증·첫 화면 축약(P8·P9)**: `apiClient.ts`의 `listNotes`·`listNoteDocs`에 선택 인자 `strict` 추가(HOME만 `true`, 기본 호출 보존). 회원 3목록(`songs`·`notes`·`docs`) 모두 성공 0건일 때만 입력 → 전폭 큰 코드 진행 → 활성 FEED 축약, 게스트는 전체형 유지.
- **명세와 달라진 점**: 없음(승인된 Q1–Q4·P5–P9 범위 일치).

## 변경 파일 (제품·테스트·문서 34개)

- 제품(10): `frontend/src/pages/HomePage.tsx`, `frontend/src/pages/HomePage.module.css`, `frontend/src/lib/apiClient.ts`, `frontend/src/lib/homeMetrics.mts`(삭제), `frontend/src/styles/tokens.css`, `frontend/src/components/community/CurationRows.tsx`, `frontend/src/components/community/Community.module.css`, `frontend/src/lib/i18n/{ko,en,ja}.mts`
- 테스트(21): `test/design_rules.test.js`, `test/r1_home.test.js`, `test/r1_settings_notes.test.js`, `test/e2e/support/mock-app.js`, `test/e2e/{av2-community,cm-ui,community,home-category,home-recent-take,home-states,home-streak,i18n-lang,lb3-pinned,progressions,xss}.spec.js`, `test/e2e/layout/{dcr-double-lines,dcr-home,dcr-lines,dcr-text200,home,ui-polish}.spec.js`
- 문서(3): `계획/앱_명세.md`, `개발산출물/명세/HM-2_구현명세.md`(신규 원문), `개발산출물/진행_HM_홈문장형.md` (본 문서 커밋에 `결과/HM-2.md`·`진행_HM_홈문장형.md`·`인수인계_메모.md` 추가)
- 제외 보존: 기존 미추적 `개발산출물/명세/HOME_입력중심_*` 3개 및 로컬 ignored `.team_docs/rules/frontend-design.md`, `test-results/hm2-528a1a74/`

## 전체 회귀 (중간 step 끝 1회)

| 명령 | 종료 코드 | 실제 결과 |
| --- | --- | --- |
| `npm run build` (시니어 최종) | 0 | `tsc --noEmit` + `vite build` 통과, `dist/assets/index-C-5_ZIaZ.js`·`index-DDpTwPAg.css` 생성 확인 |
| `git diff --check` | 0 | 공백·줄끝 오류 0건 |
| `npm test` | 0 | 전체 686건 중 **681 pass, 5 skipped, 0 fail** (`duration_ms 5649.31`) |
| `npx playwright test --reporter=list` | 1 → 재검증 0 | 1,922건 중 **1,917 passed, 5 failed** (4.5m). ① `test/e2e/xss.spec.js` E1은 HM-2 구조 변경(`#recentSongTitle`/`#songs` 분리, `#nlPractice` 제거) 미반영 → 기대값 갱신 후 `npm run test:e2e:smoke` **103/103 passed (1.2m)**. ② 무관한 병렬 부하성 4건(`chords_nps.spec.js:127`, `instrument-practice.spec.js:102·686`, `score-practice.spec.js:875`) 개별 재실행 모두 통과(3/3 + `SC4-R5` `--workers=1` 1/1) |

실행 출력 끝 줄:
```text
ℹ tests 686 / suites 58 / pass 681 / fail 0 / skipped 5 / duration_ms 5649.314209
1917 passed, 5 failed (4.5m) → xss.spec.js E1 수정 후 smoke 103 passed (1.2m), 부하성 4건 재실행 통과
```

시니어 타깃 기록(Node 6파일 50/50, Playwright 19파일 594/594, `LAYOUT_SHOTS=1` 51/51, 로컬 직접 조작·4폭 캡처 `test-results/hm2-528a1a74/`)은 전체 회귀 및 CI `full-e2e` 16조각에 포함되어 중복 실행하지 않았다.

## 흐름 점검 (확인한 사실)

| 항목 | 내용 |
| --- | --- |
| F1 다음 행동 | 입력칸 아래 RECENT(최근 84일 보유 곡) → WEEKLY → 나머지 4곡·분류 → 코드 진행 → 최근 노트 → FEED 박스 순으로 즉시 진입 |
| F2 결과 표시 | 오늘 분·연속일·7요일 연습량·오늘 밑줄, RECENT 녹음 재생 진행률/시간, 구역별 로딩·오류·재시도 표시 |
| F3 되돌리기 | 녹음 일시정지·이탈 시 즉시 정지/해제, 분류 설정 Esc 닫기, 상세·FEED 진입 후 뒤로가기 복귀 |
| F4 누름 수 | RECENT·WEEKLY·코드 진행·노트·FEED 각 1클릭 이동(홈 추천 줄은 FEED 모두 탭으로 이관) |
| F5 이상 상태 | 3목록 지연/500/배열 누락 시 축약 오판 차단, 달력·older·상세 부분 실패별 retry, A→B→A·재로그인 지연 응답 폐기, FEED off 요청 0회 |

시안 대조 관찰은 [진행 파일](../진행_HM_홈문장형.md#로컬-직접-조작과-시안-대조)에 기록했으며, Q1~Q13·F1~F5의 **사용자 UX 판정은 별도 대기**다.

## 미실행

- Kotlin 백엔드 전체 회귀(서버·DB·API 무변경, CI에서도 Kotlin job 건너뜀)
- 실제 계정·서버·DB 통합 검증
- 실기기 검증
- 운영 배포 및 운영 확인
- HM-3(설정 "이번 주 기록"·막대그래프)

## PR · CI · 리뷰

- **PR**: [PR #195](https://github.com/choise-hun/doloop/pull/195) (`step/HM-2` → `main`, `full-e2e` 라벨)
- **제품·테스트 커밋**: `f487672d`
- **CI**: [run 52102609851](https://github.com/choise-hun/doloop/actions/runs/52102609851) 성공 — 20 successful(Node 22, E2E 16조각, Docker build & smoke, Detect code changes, CI ok), 1 skipped(Kotlin), 0 failing. 같은 커밋의 cancelled 표시([run 52102609761](https://github.com/choise-hun/doloop/actions/runs/52102609761))는 `full-e2e` 라벨 부여로 자동 취소된 run이다.
- **리뷰**: `chatgpt-codex-connector[bot]` 코드 리뷰 지적 0건([코멘트](https://github.com/choise-hun/doloop/pull/195#issuecomment-8119363584)), 미해결 스레드 0건.
- 이 문서 커밋 push 뒤의 `pr-wait.sh` 결과는 최종 보고에 기록한다.
