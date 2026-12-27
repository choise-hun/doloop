# HM-1 결과 — 문장형 HOME 입력 상시 노출

2026-12-27 · Mac · 시니어(Codex) 구현, 주니어(Gemini) 4단계 검증·게시 · `step/HM-1` → `main` · 기준 `252012b6`(PR #193 머지) · **중간 step 끝**(전체 회귀 1회).

## 완료 판정 (문서 운영 §3)

| 구분 | 판정과 근거 |
| --- | --- |
| 구현 | 완료(머지 대기) — [PR #194](https://github.com/choise-hun/doloop/pull/194), 제품·테스트 커밋 `86f9a7fa`, CI [run 52096880140](https://github.com/choise-hun/doloop/actions/runs/52096880140) 20/20 통과(Kotlin 1건 skipped), Codex 리뷰 지적 0건 |
| 화면 연결 | 로컬 확인 — `node server.js`(`dist/`) + 모의 인증·API로 HOME 진입 즉시 `#go`·`#goUrl` 상시 노출, 영상/목록/글/파일 분기 및 390·768·1150·1280 4폭 캡처 확인(시니어) |
| 통합 검증 | 미실행 — 실제 서버·격리 DB·실제 계정·OS 실기기 IME 미검증(가짜 API E2E로만 검증) |
| 운영 확인 | 운영 미확인 — PR 머지·배포 전 |

## 명세 대조

기준은 [상위 명세](../명세/HM_구현명세.md), [시안](../명세/HM_시안.html), [HM-1 구현 명세](../명세/HM-1_구현명세.md)(P1–P4 보완안 승인)다. 4단계에서 제품 코드를 수정하지 않았다.

- **상시 단일 입력 폼**: `AppShell.tsx`의 `homeAction`과 `HomeLoad.tsx`의 `open`·`trigger`·`toggle`·`action`을 제거하고 본문 첫 요소에 `#go`·`#goUrl`을 상시 노출. 자동 초점 없음.
- **문구 결정(P1)**: `HomePage.tsx`에서 게스트(`localSongs`·오늘 날짜), 회원(`songList.pending`·`length === 0`·`calendar.pending`·`calendar.error`·`totals.get(today) > 0`)을 구분해 `What’s the story?` / `Let it happen` / `Do you have the time?` 선택. 재조회 중에는 같은 `Dashboard`의 마지막 확정 문자열(`lastPhrase`)만 유지하고 uid·세대 변경 시 폐기.
- **입력·경합 가드(P2)**: `HomeLoad.tsx`에서 `sameOwner()`(uid·sessionGeneration) 공통화, Esc·직접 입력·첨부 변경·제출·목록 열기·언마운트 시 `pasteSeq` 무효화, IME 조합 중 Enter/Esc 방어, 5xx·미확정 시 원복 재저장 차단 및 확인 링크 우선 안내 유지.
- **반응형·스타일·사전(P3·P4)**: `HomePage.module.css`에 `clamp(48px, 7vw, 82px)` / 999px 이하 48px(DR-6 예외는 해당 미디어 쿼리 `.phrase`에만 한정), 5px `--orange-vivid` 막대 및 `prefers-reduced-motion` 정지, 44px 이상 클릭 영역, 96px 버튼 제한 제거 반영. `IconButton.tsx`에 `go: ArrowRight` 등록. `i18n/{ko,en,ja}.mts`에 `home.hint.*` 5키와 `home.emptyRecentSong` 갱신, `home.dcr.start`/`close` 삭제.
- **명세와 달라진 점**: 없음(승인된 P1–P4 보완 계약 범위 일치).

## 변경 파일 (제품·테스트·명세 20개)

- 제품(8): `frontend/src/pages/HomePage.tsx`, `frontend/src/pages/HomeLoad.tsx`, `frontend/src/pages/HomePage.module.css`, `frontend/src/components/layout/AppShell.tsx`, `frontend/src/components/common/IconButton.tsx`, `frontend/src/lib/i18n/{ko,en,ja}.mts`
- 테스트(9): `test/design_rules.test.js`, `test/e2e/layout/{dcr-home,home,playlist-links,ui-polish}.spec.js`, `test/e2e/{community,home-linked-note,home-states,notes-workspace}.spec.js`
- 문서(3): `개발산출물/명세/DCR_구현명세.md`, `개발산출물/명세/HM-1_구현명세.md`, `개발산출물/진행_HM_홈문장형.md` (본 문서 커밋에 `결과/HM-1.md`·`진행_HM_홈문장형.md`·`인수인계_메모.md` 추가)
- 제외 보존: 기존 미추적 `개발산출물/명세/HOME_입력중심_*` 3개 및 로컬 ignored `.team_docs/rules/frontend-design.md`, `test-results/hm1-252012b6/`

## 전체 회귀 (중간 step 끝 1회)

| 명령 | 종료 코드 | 실제 결과 |
| --- | --- | --- |
| `npm run build` (시니어 최종) | 0 | `tsc --noEmit` + `vite build` 통과, `dist/assets/index-CCqDc8CT.js`·`index-BhJaS41F.css` 생성 확인 |
| `git diff --check` | 0 | 공백·줄끝 오류 0건 |
| `npm test` | 0 | 전체 687건 중 **682 pass, 5 skipped, 0 fail** (`duration_ms 4412.29`) |
| `npx playwright test --reporter=list` | 0 | **1,891 passed (3.2m), 0 failed, 0 skipped** |

실행 출력 끝 줄:
```text
ℹ tests 687 / suites 58 / pass 682 / fail 0 / skipped 5 / duration_ms 4412.291833
1891 passed (3.2m)
```

시니어 타깃 기록(Node 41/41, Playwright 8파일 363/363, 로컬 직접 조작 `direct.cjs` 및 4폭 캡처 `test-results/hm1-252012b6/`)은 전체 회귀에 포함되어 중복 실행하지 않았다.

## 흐름 점검 (확인한 사실)

| 항목 | 내용 |
| --- | --- |
| F1 다음 행동 | HOME 진입 즉시 상시 입력칸(`#goUrl`)에 링크·글 입력 또는 첨부/붙여넣기 후 실행 버튼 |
| F2 결과 표시 | 입력 내용에 따라 `home.hint.*`·영상 미리보기(`#goPick`)·미확정 확인 링크·`#goMsg` 우선순위로 표시 |
| F3 되돌리기 | 첨부 제거 시 글 유지, Esc 시 값 유지·초점 해제·대기 중 붙여넣기 취소 |
| F4 누름 수 | 기존 `+ 새로 시작` 토글 1회 제거(진입 즉시 입력 가능) |
| F5 이상 상태 | 목록/달력 pending·오류·자정 전환, IME 조합 중 Enter/Esc, 붙여넣기 지연·계정 전환 A→B→A, 5xx 원복 재저장 차단 |

시안 대조 관찰은 [진행 파일](../진행_HM_홈문장형.md#시안과-로컬-화면-대조)에 기록했으며, Q1~Q13·F1~F5의 **사용자 UX 판정은 대기**다.

## 미실행

- Kotlin 백엔드 전체 회귀(서버·DB·API 무변경, CI에서도 Kotlin job 건너뜀)
- 실제 계정·서버·DB 통합 검증
- OS 실기기 IME(Chromium 합성 이벤트로만 검증)
- 운영 배포 및 운영 확인
- HM-2(본문)·HM-3(설정)

## PR · CI · 리뷰

- **PR**: [PR #194](https://github.com/choise-hun/doloop/pull/194) (`step/HM-1` → `main`, `full-e2e` 라벨)
- **제품·테스트 커밋**: `86f9a7fa`
- **CI**: [run 52096880140](https://github.com/choise-hun/doloop/actions/runs/52096880140) 성공 — 20 successful(Node 22, E2E 16조각, Docker build & smoke, Detect code changes, CI ok), 1 skipped(Kotlin), 0 failing. 같은 커밋의 cancelled 표시([run 52096878678](https://github.com/choise-hun/doloop/actions/runs/52096878678))는 `full-e2e` 라벨 부여로 자동 취소된 run이다.
- **리뷰**: `chatgpt-codex-connector[bot]` 코드 리뷰 지적 0건([코멘트](https://github.com/choise-hun/doloop/pull/194#issuecomment-8118386759)), 미해결 스레드 0건.
- 이 문서 커밋 push 뒤의 `pr-wait.sh` 결과는 최종 보고에 기록한다.
