# HM-3 결과 — 이번 주 기록 설정 및 막대그래프 표시 모드 (HM 최종)

2026-12-27 · Mac · 시니어(Codex) 구현, 주니어(Gemini) 4단계 검증·게시 · `step/HM-3` → `main` · 기준 `1cdc7e20`(PR #195 머지) · **중간 step 끝(HM 마지막, 전체 회귀 1회)**.

## 완료 판정 (문서 운영 §3)

| 구분 | 판정과 근거 |
| --- | --- |
| 구현 | 완료(머지 대기) — [PR #196](https://github.com/choise-hun/doloop/pull/196), 제품·테스트 커밋 `c73d0fef`, CI [run 52108561555](https://github.com/choise-hun/doloop/actions/runs/52108561555) 20/20 통과(Kotlin 1건 skipped), Codex 리뷰 지적 0건 |
| 화면 연결 | 로컬 확인 — `node server.js`(`dist/`) + 모의 인증·API로 390·768·1150·1280 4폭 직접 조작(설정 펼침 → 막대 선택 → HOME → 새로고침 → 뒤로 → 글자 복원 → 저장 차단 안내·재시도 → WEEKLY `log.html`) 및 시안 대조 확인(시니어) |
| 통합 검증 | 미실행 — 실제 서버·격리 DB·실제 계정·실기기·실제 BFCache 적중 미검증(가짜 API E2E 및 합성 `pageshow` 이벤트로 검증) |
| 운영 확인 | 운영 미확인 — PR 머지·배포 전 |

## 명세 대조

기준은 [상위 명세](../명세/HM_구현명세.md), [시안](../명세/HM_시안.html), [HM-3 구현 명세](../명세/HM-3_구현명세.md)(P10 승인 및 시니어 직접 구현)다. 4단계에서 제품·테스트 코드를 수정하지 않았고, 전체 회귀가 무수정으로 모두 통과했다.

- **기기 저장·복원·P10 확인 가드**: `security.ts` `ULPStorageKey`에 `'ulp:week-view'` 추가, 신규 `weekView.ts`(`WeekView`, `getWeekView`, `setWeekView`) 구현. 원문 `'bars'`만 `bars`로 읽고 저장소를 정리하지 않으며, 쓰기/삭제 직후 `localStorage.getItem` 원문(`'bars'` 또는 `null`) 일치만 `true`로 반환. 실패 시 직전 선택·초점을 유지하고 `role="status"` 오류 문구 표시·재시도 허용. `SettingsPage`·`HomePage` 모두 `useState` 지연 초기화와 `pageshow` `persisted=true` 복원·리스너 정리 적용.
- **설정 화면·레지스트리·해시 탐색**: `settingsRegistry.mts` `appearanceLanguage`에 `screen → weekView → language` 순으로 고정 항목(`#weekView`, 별칭 `#hWeekView`) 등록. `SettingsPage.tsx`에 동일 순서 `section#weekView`와 `seg-pill`(단일 `aria-pressed`) 배치. 320px 200% 확대 대응을 위해 새 버튼 최소폭/줄바꿈과 `appearanceLanguage` 요약 행간 보정(`SettingsPage.module.css`).
- **HOME 막대그래프·레이아웃**: `#streakDays`에 `data-week-view` 추가, `bars` 모드에서 7열 CSS grid(999px 이하 112px / 1000px 이상 96px, 숫자 줄 아래 32px), `data-count` 0/1/2/3별 높이 4/34/67/100%, 미확정 0px(4%·주황 오표시 방지), 확정 오늘 `--orange-vivid` 우선·연습 `--ink`·미연습 `--surface3`, 요일 14px/1.2 및 200% 확대 줄 간격 보정. `letters` 모드 기존 동작·밑줄·축약형 조건·달력/older 재시도 보존.
- **다국어(ko/en/ja)**: `settings.secWeekView`, `weekViewDesc`, `weekViewLetters`, `weekViewBars`, `weekViewUnconfirmed` 5키를 3개 사전에 동일 추가.
- **명세와 달라진 점**: 없음(승인된 P10·HM-3 계약 범위 일치).

## 변경 파일 (제품·테스트·문서 21개)

- 제품(10): `frontend/src/lib/security.ts`, `frontend/src/lib/weekView.ts`(신규), `frontend/src/lib/settingsRegistry.mts`, `frontend/src/pages/SettingsPage.tsx`, `frontend/src/pages/SettingsPage.module.css`, `frontend/src/pages/HomePage.tsx`, `frontend/src/pages/HomePage.module.css`, `frontend/src/lib/i18n/{ko,en,ja}.mts`
- 테스트(7): `test/settings_registry.test.js`, `test/e2e/{home-states,home-streak,i18n-lang}.spec.js`, `test/e2e/layout/{dcr-text200,home,settings}.spec.js`
- 문서(4): `개발산출물/명세/HM-3_구현명세.md`(신규 원문), `개발산출물/완료/진행_HM_홈문장형.md`(`완료/` 이동), `개발산출물/결과/HM-3.md`(본 파일), `개발산출물/인수인계_메모.md`
- 제외 보존: 기존 미추적 `개발산출물/명세/HOME_입력중심_*` 3개 및 로컬 ignored `test-results/hm3/`

## 전체 회귀 (중간 step 끝 1회)

| 명령 | 종료 코드 | 실제 결과 |
| --- | --- | --- |
| `npm run build` (시니어 최종) | 0 | `tsc --noEmit` + `vite build` 통과, `dist/assets/index-BHPBp6gw.js`·`index-SEL36YfW.css` 생성 확인 |
| `git diff --check` | 0 | 공백·줄끝 오류 0건 |
| `npm test` | 0 | 전체 687건(58 suites) 중 **682 pass, 5 skipped, 0 fail** (`duration_ms 4528.60`) |
| `npx playwright test --reporter=list` | 0 | 전체 **1,945 passed (3.7m), 0 failed, 0 skipped** |

실행 출력 끝 줄:
```text
ℹ tests 687 / suites 58 / pass 682 / fail 0 / skipped 5 / duration_ms 4528.596667
  1945 passed (3.7m)
```

시니어 타깃 기록(Node 8파일 79/79, 최종 CSS 후 26/26, Playwright 타깃 49/49 + W04 1/1, `LAYOUT_SHOTS=1` 11/11, 로컬 직접 조작·4폭 캡처 `test-results/hm3/`)은 전체 회귀 및 CI `full-e2e` 16조각에 포함되어 중복 실행하지 않았다.

## 흐름 점검 (확인한 사실)

| 항목 | 내용 |
| --- | --- |
| F1 다음 행동 | 설정 → 화면·언어 → 이번 주 기록에서 `요일 글자`/`막대그래프` 선택 후 HOME 진입 시 즉시 반영 |
| F2 결과 표시 | 단일 `aria-pressed` 선택 표시, HOME WEEKLY에서 선택 모드(요일 글자/막대그래프) 및 4단계 막대 높이·오늘 주황 강조 표시 |
| F3 되돌리기 | 같은 행에서 반대 버튼 1클릭으로 즉시 전환·복원(`letters` 선택 시 저장 키 삭제), 저장 확인 실패 시 직전 선택·초점 유지 및 재시도 가능 |
| F4 누름 수 | 설정 화면·언어 펼침 1회 → 표시 방식 선택 1회(HOME 전환 버튼 없음, WEEKLY 카드 전체 1클릭 `log.html` 유지) |
| F5 이상 상태 | 미설정·손상/오타 값·읽기 거부 시 `letters` 안전 폴백(저장소 자동 덮어쓰기 없음), 쓰기/삭제 확인 실패 시 `role="status"` 오류 안내, 달력 대기/실패 시 미확정 0px 유지, A/B·게스트 기기 공유 및 축약형 숨김 중 선호 보존 |

시안 대조 관찰은 [진행 파일](../완료/진행_HM_홈문장형.md#4폭-대조와-주니어-인계)에 기록했으며, Q1~Q13·F1~F5의 **사용자 UX 판정은 별도 대기**다.

## 미실행

- Kotlin 백엔드 전체 회귀(서버·DB·API 무변경, CI에서도 Kotlin job 건너뜀)
- 실제 계정·서버·DB 통합 검증
- 실기기 검증 및 실제 BFCache 적중(`pageshow.persisted=true`는 합성 이벤트로 검증)
- 운영 배포 및 운영 확인
- 사용자 Q1~Q13·F1~F5 UX 판정(별도 대기)

## PR · CI · 리뷰

- **PR**: [PR #196](https://github.com/choise-hun/doloop/pull/196) (`step/HM-3` → `main`, `full-e2e` 라벨)
- **제품·테스트 커밋**: `c73d0fef`
- **CI**: [run 52108561555](https://github.com/choise-hun/doloop/actions/runs/52108561555) 성공 — 20 successful(Node 22, E2E 16조각, Docker build & smoke, Detect code changes, CI ok), 1 skipped(Kotlin), 0 failing. 같은 커밋의 cancelled 표시([run 52108560346](https://github.com/choise-hun/doloop/actions/runs/52108560346))는 `full-e2e` 라벨 부여로 자동 취소된 run이다.
- **리뷰**: `chatgpt-codex-connector[bot]` 코드 리뷰 지적 0건([코멘트](https://github.com/choise-hun/doloop/pull/196#issuecomment-8120319668)), 미해결 스레드 0건.
- 이 문서 커밋 push 뒤의 `pr-wait.sh` 결과는 최종 보고에 기록한다.
