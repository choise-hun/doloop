# UX-1 대분류 통합 마감 결과 (`UX1-1` ~ `UX1-3b` + `TRAILS 기록`)

2026-12-08 · 브랜치 `step/UX1-closeout` · 기준 `main` `9a4468b` (PR #118, #119, #120, #121, #122 머지)

## 1. 통합 대상 및 선행 머지 확인

| Step | 핵심 내용 | 머지된 PR | 결과 문서 |
| --- | --- | --- | --- |
| **UX1-1** | 전역 내비 4개 통합(`PLAYER·TRAILS·FEED·NOTES`), 하단 탭 1줄 정렬, PLAYER 프리셋·저장 한 줄(`.ppLoopRow`) 정리 | [PR #118](https://github.com/choise-hun/doloop/pull/118) | [결과/UX1-1](UX1-1.md) |
| **UX1-2** | 악기 연습실(`LEARN` → `PLAYER` 안 진입), 기본기/중급 2진입, 설정 모달·계정 설정 동기화(V23) | [PR #119](https://github.com/choise-hun/doloop/pull/119) | [결과/UX1-2](UX1-2.md) |
| **UX1-3a** | NOTES 워크스페이스 개편(`UPLOAD` 단일 필·AI 작업 모달·코드 진행 사이드바), 업로드 안내 접힘(GR-1)·`cancel` 버블링 차단(GR-2) | [PR #120](https://github.com/choise-hun/doloop/pull/120) | [결과/UX1-3a](UX1-3a.md) |
| **UX1-3b** | 노트 편집기 재설계(iOS 메모 앱 레퍼런스, 마크다운 연속 입력·인라인 필기·사진 첨부, 2.5초 자동 저장), `.md`/`.txt` 자동 변환, 헤더 아이콘화(GR-3) | [PR #121](https://github.com/choise-hun/doloop/pull/121) | [결과/UX1-3b](UX1-3b.md) |
| **TRAILS 기록** | 월별 연습 달력 + 현지 오늘 기준 5일 목록, `summary`·`calendar`·`sessions` 단일 스냅샷, 양방향 선택·포커스 복원 | [PR #122](https://github.com/choise-hun/doloop/pull/122) | [결과/TRAILS_기록_구현결과](TRAILS_기록_구현결과.md) |

- 기존 체크아웃(`step/UX1-3b`)에 남아 있던 사용자 미커밋 변경(NOTES 작업 16개 파일 및 진행 초안)은 stash 이름 `preserve-user-notes-and-trails-drafts`로 별도 보존하고, `main`을 `origin/main`(`9a4468b`)으로 fast-forward 동기화한 뒤 `step/UX1-closeout`에서 통합 검증을 수행했다.
- **통합 마감 PR 및 CI:** [PR #123](https://github.com/choise-hun/doloop/pull/123)(`step/UX1-closeout` → `main`, 커밋 `dc237f5`, `full-e2e` 라벨) — [CI run 47997741026](https://github.com/choise-hun/doloop/actions/runs/47997741026)에서 `Detect code changes`, `Test (Node 22)`, `E2E XSS & CSP (Playwright, spa)` 16/16 샤드, `Docker build & smoke test`, `CI ok` 모두 통과(`Kotlin test`는 백엔드 무변경으로 skipped). 인라인 리뷰 코멘트 0건(`chatgpt-codex-connector`는 사용량 한도 초과로 미수행).

## 2. 4단계 단순 결함 수정·재검증

| 대상 | 원인 | 수정 및 재검증 |
| --- | --- | --- |
| `test/e2e/layout/profile.spec.js` (`PF3-09`) | PR #122에서 TRAILS 기록이 `summary` 필드 필수 및 현지 오늘 날짜 기본 선택 계약으로 변경되었으나, `PF3-09` 내부 `/api/v1/sessions` 모의 응답이 `summary` 누락 및 과거 날짜(`2026-11-09`)를 사용해 `/log.html`에서 세션 카드가 열리지 않고 `[data-share-action=menu]` 타임아웃이 발생 | `session` 날짜를 실행 시점의 현지 오늘(`today`)로 동적 생성하고 `summary: { thisWeekSeconds: 600, thisMonthSeconds: 600 }`을 포함하도록 수정 → 단독 재실행 `npx playwright test test/e2e/layout/profile.spec.js -g "PF3-09"` **1 passed (1.6s)** |

## 3. 전체 회귀 검증 결과

| 구분 | 실행 명령 | 결과 및 비고 |
| --- | --- | --- |
| 빌드 | `npm run build` (`tsc --noEmit && vite build`) | **통과** (`2463 modules transformed`, exit 0) |
| 단위·규칙 | `npm test` (`node --test test/*.test.js`) | **591/594 통과**, 3건 실패(`CH-2c-1-1`, `CH-2c-3-2`, `LA-1` — Windows Node v26.8.1 및 CRLF 체크아웃 환경에서 기준 커밋 `9a4468b` 동일 현상, UX-1 신규 회귀 없음; Linux Node 22 CI에서 재확인) |
| 전체 E2E | `npm run test:e2e` | **1257/1259 통과 (3.3m)** — 실패 2건 중 `PF3-09`는 위 §2 수정 후 통과, `NA-4`는 Windows 클립보드 개행(`\r\n` vs `\n`) 기존 환경 차이 |
| 레이아웃 + 다크 + 4폭 | `$env:LAYOUT_SHOTS='1'; npx playwright test test/e2e/layout/` | **759/759 통과 (2.8m)** — 전 화면 G0~G9 자동 검사 실패 0건 (`PF3-09` 수정 반영 포함) |

## 4. 4폭(1280/1150/768/390px) + 다크 스크린샷 Q1~Q13 검토

`test-results/layout-shots/`에 생성된 UX-1 핵심 화면(`practice-userData-*`, `log-userData-*`, `notes-ws-*`, `note-editor-editor-*`)을 1280px(라이트/다크)·390px 기준으로 직접 열람해 시각 검토했다.

| 화면 | 1280px 라이트/다크 & 390px 검토 결과 | 판정 |
| --- | --- | --- |
| **전역 내비 + PLAYER** (`practice-userData-*`) | 상단 로고·4개 메뉴(`▶ PLAYER · TRAILS · FEED · NOTES BETA`)·톱니·계정 칩 및 390px 하단 4칸 탭 바 1줄 정렬 확인. `.ppLoopRow` 프리셋·아이콘·대기·X 한 줄 및 `악기 연습실 →` 링크 확인. 다크 대비 양호 | `○` |
| **TRAILS 기록** (`log-userData-*`) | 개요 줄(밑줄 탭 + 이번 주/이번 달 합계), 1280px 2열 패널 상하단 일치, 원형 날짜·주황 선택·5일 목록 반전, 390px 1열 전환 및 다크 대비 확인 | `○` |
| **NOTES 워크스페이스** (`notes-ws-*`) | `노트북 · 코드 진행` 밑줄 탭, 우상단 AI 작업 배지 + 단일 `UPLOAD` 필, 1280px 216px 사이드바(`노트북 3 / 15 +`)와 390px 가로 칩 줄 + `+` 아이콘, 다크 대비 확인 | `○` |
| **노트 편집기** (`note-editor-editor-*`) | 좌상단 `← 기본 노트북 ···`, 우상단 `저장됨 [저장 아이콘]`, 1280px 오른쪽 65px 도구 열 및 390px 하단 도구 줄, 연속 메모장 레이아웃·다크 대비 확인 | `○` |

## 5. 미실행·이월 범위

- **백엔드 전체 Gradle 테스트**: 이번 통합 마감 세션에서는 프런트·문서 위주 변경만 수행해 `./gradlew test`는 재실행하지 않았다(V23·노트 API는 각각 PR #119·#121 시점에 통과, CI에서 최종 확인).
- **실기기·운영 확인**: 실기기(iOS/Android) 가상 키보드·IME, 실제 Google Drive/Supabase Storage 업로드, 실계정(owner/일반) 운영 배포 스모크는 출시 전 운영 확인 범위로 남긴다.
- **후속 대분류**: `UX-2`(`UX2-1` FEED 확정 시안 복원 + Spotify 셸, `UX2-2` 운영자 큐레이션 모달 전환)는 본 PR 머지 및 `main` 동기화 후 착수한다.
