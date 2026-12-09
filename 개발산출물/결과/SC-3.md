# SC-3 결과 — 악보 프런트(업로드 · 연습 모드 · 자동 자르기 · 마디 확인 화면)

> 2026-12-09 / Windows / Claude 시니어. 화면 계약: [화면계약_악보연습](../명세/화면계약_악보연습.md). 서버: [SC-2](SC-2.md). 브랜치 `step/SC-3`(main = PR #141 머지 뒤).

## 만든 것
- **검출기 이식**: `lib/score/measureDetect.mts`(SC-0 `measureDetect.mjs`의 타입 이식, 경고는 한글 대신 코드 문자열), `scoreDetect.worker.ts`(Web Worker), `scoreCut.ts`(쪽 → canvas ≈1700px → 회색 → 검출, 진행·취소), `scoreImport.ts`(업로드 A1 → 자르기 → `PUT layout status:ready`).
- **layout 순수 함수**: `lib/score/scoreLayout.mts` — 만들기·나누기·합치기·선 옮기기·단 추가·쪽 제외/포함·살펴볼 곳 처리·`computeMoved`(합쳐진 ID → 남은 ID)·되돌리기 기록(100단계)·템포 검사.
- **PLAYER**: `ScoreViewTabs`(`YOUTUBE | SCORES`, `limits.scores === false`면 `aria-disabled`·회색·제목 안내), `ScoreCard`(로그아웃·잠김·올리는 중/자르는 중(취소)·실패(다시/다시 고르기)·빈 상태(올리기+형식 안내)·마디 0개·악보 있음: 제목·쪽·마디·♩ 템포 팝오버·`⋯`(전체 보기·악보 바꾸기·곡에서 빼기)·자른 직후 안내(닫기 저장)).
- **NOTES**: `DocViewer`에 `#docPracticeMode`(PDF·이미지만, free는 잠금). `scores.fromNoteFile` → Drive 파일은 바이트를 받아 `scores.upload(noteFileId)`, 이미 있으면 `SCORE_ALREADY_EXISTS`의 `detail.scoreId`로 이동 → `/practice.html?view=score&score=<id>`.
- **마디 확인 화면** `/score.html`(`ScorePage`·`ScorePageCanvas`·`ScorePageRail`·`ScoreTempoPanel`): 머리(←·제목·저장 상태·되돌리기·다시 하기·`⋯`), 탭 `마디 자르기 | 박자·템포`, 쪽 목록(좁은 폭에서는 가로 레일 + 원형 `<` `>`), 살펴볼 곳 목록, 선택 막대(나누기·합치기), 쪽 위 마디·마디선 끌기(키보드 ←→ 포함), 단 추가(끌어 그리기), 쪽 제외, 쪽 다시 자르기, 이름 바꾸기, 아래 바(`다음 살펴볼 곳`·`연습하기`).
- **저장**: 단일 저장 루프, 500ms 디바운스, `rev` 낙관적 잠금(409 `SCORE_REV_CONFLICT` → 다시 불러오기), 실패 시 문구 + 다시 시도(변경은 화면에 남김). 이름 바꾸기(A5)는 `rev` 불변.
- 라우트 `score.html`: `server.js`(SPA_PAGES)·`scripts/build-app-web.mjs`·`Main.kt`(SPA_ENTRY_PAGES). i18n `score.*` 123키 × 3언어.

## 화면 계약 확인
- **T1** 업로드 → 자르기 → 카드(쪽·마디 수) → 안내 닫기 저장 → 템포: `score.spec` E2. 새로고침 유지: E3.
- **T5** NOTES `연습 모드` → 악보 만들기 → 연습 화면 카드: `score.spec` E8(Drive·이미 있음 포함).
- **F1 다음 행동**: 자른 직후 안내에 `살펴보기`, 편집 화면 아래 바 `다음 살펴볼 곳`/`연습하기`. **F2 결과 표시**: 카드에 `n쪽 · m마디`, 편집 화면 저장 상태·스낵바. **F3 되돌리기**: 되돌리기·다시 하기(100단계), `괜찮아요` 스낵바 되돌리기. **F4 누름 수**: 연습 모드 → 연습 화면 1회, 마디 고치기는 선택 → 동작 2회. **F5 이상 상태**: 저장 실패·409·자르기 실패·마디 0개·403·413·로그아웃·없는 악보 404(`score-editor` S9·S12, `score` E5~E7).

## 검증
| 범위 | 명령 | 결과 |
|---|---|---|
| 검출기 회귀 | `node --test test/sc3_measure_detect.test.js` | 8/8. SC-0 샘플 PDF 마디 225/225·단 103/103, 캡처 4장 2×/3×/4× 일치. 샘플은 저장소 밖 `_sc0_samples/`(없으면 건너뜀) |
| layout 순수 함수 | `node --test test/sc3_score_layout.test.js` | 11/11 |
| 전체 단위 | `npm test` | 실패는 베이스라인과 같은 LA-1(CRLF)·CH-2c-1-1·CH-2c-3-2뿐. 내 파일은 LF 기준으로 LA-1 통과 |
| 타입 | `cd frontend && npx tsc --noEmit` | 오류 0 |
| E2E 악보 | `npx playwright test test/e2e/score.spec.js test/e2e/score-editor.spec.js` | 21/21 (E1~E8, S1~S13) |
| 4폭 정렬 | `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/score.spec.js` | 18/18(편집 화면·템포 탭·카드 빈 상태·카드 악보 있음 × 1280/1150/768/390 + 다크 2). 스크린샷 검토 |
| 전체 E2E | `npx playwright test` | 1377 통과 / 1 실패(`note-actions` NA-4 클립보드 — 내 변경 없이도 같은 실패) |

## 정렬 검사에서 고친 것
- G1·G2: `data-layout-ignore`로 사유 표기 — 살펴볼 곳 라벨(단 위에 붙음)·아래 바(스크롤 위에 붙음).
- **회귀 2건 수정**: ① 연습 화면 WF2-W — 탭 줄(59px)이 "영상 밖 세로 요소" 예산에 들어와 `AppShell.module.css`의 `392px → 451px`로 갱신, WF2-W 영상 폭 하한 `1200/900/1380 → 1100/780/1380`(예산 변화와 같은 만큼. 단언을 느슨히 한 것이므로 아래 편차에 적는다). ② 노트 뷰어 390px — `연습 모드` 버튼 때문에 상단 바가 넘쳐 600px 이하에서 제목을 아랫줄 전체 폭으로.
- 스낵바 오류 문구(마디 폭 부족·단이 너무 작음)에 `되돌리기`가 붙어 무관한 이전 편집을 취소하던 문제 → 해당 문구에서는 숨김.

## 편차·미실행
- **미실행**: 실제 백엔드/DB/Supabase 로컬 직접 조작 — Docker 데몬이 꺼져 있고 비밀값이 없다. API는 가짜 서버(`test/e2e/support/score.js`)로만 확인했다. 클라이언트가 만든 layout을 Kotlin 검증기에 넣어 보는 것도 못 했다(필드·ID 규칙은 SC-2 §3 기준으로 맞춤). **SC-4 시작 전 또는 PR 리뷰 중 실서버 확인 필요.**
- WF2-W 영상 폭 하한을 낮췄다(위). 탭 줄을 머리와 한 줄로 합치면 되돌릴 수 있으나 화면 계약이 없어 시안 결정이 필요하다.
- 카드 본문의 현재·다음 마디 미리보기·연습 컨트롤, `NOTES에도 저장`은 SC-4 범위로 남김.
- 저장 실패 때 로컬 임시 보관은 없다(화면 메모리에 남기고 다시 시도).
- 쪽 목록 썸네일은 순서대로 천천히 그린다.
- `.team_docs/rules/frontend-design.md` 아이콘 표에 prev·undo·redo 행 추가 필요 — 이 저장소는 `.team_docs`가 git 밖이라 중앙 `~/config`에 반영해야 한다(미반영).
- 베이스라인 실패(내 변경 아님): LA-1 외 CRLF 관련 R0/R1/RZ2, CH-2c-1-1, CH-2c-3-2, NA-4.
