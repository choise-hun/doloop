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
| 클라이언트 layout → Kotlin 검증기 | `./gradlew test --tests 'ulevelp.score.*'` (Docker Postgres, `FakeStorageClient`) | `ScoreApiTest` 26/26·`ScoreLayoutTest` 9/9·신규 `ClientLayoutCrossCheckTest` 1/1(2026-12-09). 프런트 함수로 만든 저장 요청 9건(자르기·템포·나누기·합치기+`moved`·선 끌기·단 추가·쪽 제외·되돌리기·쪽 다시 자르기)이 모두 200·rev +1, 서버 저장 layout = 클라이언트 layout(`pageCount=3`, `ready`). 합치기·다시 자르기에서 템포 변경점 정리(`tempoDropped` 1·1) 확인. 요청은 `node test/support/gen_score_client_steps.mjs` → `src/test/resources/score/client_layout_steps.json` |
| 전체 E2E | `npx playwright test` | 1377 통과 / 1 실패(`note-actions` NA-4 클립보드 — 내 변경 없이도 같은 실패) |

## 정렬 검사에서 고친 것
- G1·G2: `data-layout-ignore`로 사유 표기 — 살펴볼 곳 라벨(단 위에 붙음)·아래 바(스크롤 위에 붙음).
- **회귀 2건 수정**: ① 연습 화면 WF2-W — 탭 줄(59px)이 "영상 밖 세로 요소" 예산에 들어와 `AppShell.module.css`의 `392px → 451px`로 갱신, WF2-W 영상 폭 하한 `1200/900/1380 → 1100/780/1380`(예산 변화와 같은 만큼. 단언을 느슨히 한 것이므로 아래 편차에 적는다). ② 노트 뷰어 390px — `연습 모드` 버튼 때문에 상단 바가 넘쳐 600px 이하에서 제목을 아랫줄 전체 폭으로.
- 스낵바 오류 문구(마디 폭 부족·단이 너무 작음)에 `되돌리기`가 붙어 무관한 이전 편집을 취소하던 문제 → 해당 문구에서는 숨김.

## 편차·미실행
- **실서버 직접 확인(2026-12-09, 사용자 승인)**: 로컬 Docker(`docker build`·`--env-file .env`, 마이그레이션 없음 — 운영 DB 이미 V24)로 Ktor 서버를 띄워 **운영 Supabase(Auth·Postgres·Storage)** 에 붙여 확인했다. 테스트 전용 계정(`example.com`)을 Auth 관리 API로 만들어 실제 비밀번호 로그인 JWT를 썼다.
  - free 계정 `POST /scores` → `403 TIER_UPGRADE_REQUIRED`(D10). 이 계정만 `tier_override='pro'`로 올린 뒤 진행.
  - 브라우저(Playwright, 1280px, `SCORES` 탭): 합성 PDF 업로드 `POST /scores 201` → 브라우저가 Web Worker로 자르기 → `PUT /layout 200` → 카드 `2 pages · 16 measures`. 새로고침 뒤에도 서버에서 복원.
  - 편집 화면(`score.html`): 실제 서명 URL로 PDF 렌더, 1쪽 마디 8 → 나누기 9 → 합치기 8 → 되돌리기 9, 매번 `Saved automatically`. DB 확인: `rev 5`, 마디 17(=16+나누기 1), `status ready`. 새 브라우저로 다시 열어도 `2 pages · 17 measures`.
  - 서명 URL로 Storage 내려받기 200, 1973B, `%PDF-1.4`(응답 Content-Type은 `application/octet-stream`).
  - 정리: Storage 파일 4개·`scores`/`profiles`/`users` 행·Auth 계정을 모두 지웠고 `auth.users` 4명으로 복귀, 컨테이너·이미지 삭제.
  - 발견(결함 아님, 사실 기록): 악보 삭제·목록 API는 없다(SC-2 범위 밖). Auth 계정만 지우면 `public.users/profiles/scores` 행은 남으므로(FK 없음) 정리는 DB·Storage를 직접 해야 한다. 앱의 탈퇴 경로가 악보 행·파일을 정리하는지는 이번에 확인하지 않았다.
- **아직 미실행**: 실제 연주 악보 PDF(SC-0 샘플은 저장소에 없음, 합성 PDF만 사용), Google OAuth 로그인, 실기기·모바일 폭 직접 조작, 앱(Capacitor) 경로.
- **실행함(2026-12-09)**: 클라이언트가 만든 layout을 Kotlin 검증기·Postgres에 넣어 보는 확인(위 표). Gradle이 `compileTestKotlin` 산출물을 잃고 `:test NO-SOURCE`로 끝나면 `./gradlew compileTestKotlin --rerun-tasks` 뒤 다시 돌린다.
- WF2-W 영상 폭 하한을 낮췄다(위). 탭 줄을 머리와 한 줄로 합치면 되돌릴 수 있으나 화면 계약이 없어 시안 결정이 필요하다.
- 카드 본문의 현재·다음 마디 미리보기·연습 컨트롤, `NOTES에도 저장`은 SC-4 범위로 남김.
- 저장 실패 때 로컬 임시 보관은 없다(화면 메모리에 남기고 다시 시도).
- 쪽 목록 썸네일은 순서대로 천천히 그린다.
- `.team_docs/rules/frontend-design.md` 아이콘 표에 prev·undo·redo 행 추가 필요 — 이 저장소는 `.team_docs`가 git 밖이라 중앙 `~/config`에 반영해야 한다(미반영).
- 베이스라인 실패(내 변경 아님): LA-1 외 CRLF 관련 R0/R1/RZ2, CH-2c-1-1, CH-2c-3-2, NA-4.

## PR #142 리뷰 후속

`a6c90343fe`를 검토한 P2 지적 4건을 반영했다.

| 지적 | 원인과 수정 | 회귀 단언 |
|---|---|---|
| [단독 업로드 후 악보 유실](https://github.com/choise-hun/doloop/pull/142#discussion_r4853737206) | `PracticePage`가 첫 URL의 악보 ID를 유지했다. SCORES로 전환할 때 현재 URL의 ID를 읽는다. | YOUTUBE를 거쳐 SCORES로 돌아와도 업로드한 악보와 ID가 유지된다. |
| [저장 전 브라우저 종료](https://github.com/choise-hun/doloop/pull/142#discussion_r4853737223) | `ScorePage`의 종료 핸들러가 실패 상태만 감지했다. 변경 플래그와 진행 중인 저장 Promise로 종료 확인을 요청한다. | 변경 전에는 허용하고, 디바운스 대기·요청 중·실패·409 충돌에는 `beforeunload`를 취소한다. |
| [저장 중 화면 이동](https://github.com/choise-hun/doloop/pull/142#discussion_r4853737227) | 저장 실행 중 `flush`가 즉시 반환했다. 호출자가 같은 저장 Promise를 기다리며 남은 변경은 저장 루프가 처리한다. | 요청을 보류한 상태에서 연습하기를 누르고 저장을 실패시키면 확인창이 뜬다. 이동을 취소하면 편집과 다시 시도가 남는다. |
| [다시 자르기 중 편집 유실](https://github.com/choise-hun/doloop/pull/142#discussion_r4853737234) | 검출 시작 시점의 레이아웃에 결과를 적용했다. 시작한 쪽 번호를 유지하고 완료 시 최신 편집 기록의 해당 쪽만 교체한다. | 검출을 보류한 상태에서 다른 쪽을 나눈 뒤 두 수정이 최종 저장 요청에 함께 들어간다. |

- 기존 커밋 빌드에서 네 회귀 시나리오가 해당 결함으로 실패했다.
- `npm run build` 성공. `dist/index.html`과 악보 검출 Worker 산출물을 확인했다.
- `node --test test/sc3_score_layout.test.js test/sc3_measure_detect.test.js` 15개 통과, 샘플 PDF·캡처가 필요한 기존 4개는 파일 부재로 건너뛰었다.
- `LAYOUT_SHOTS=1 npx playwright test -c /tmp/doloop-sc3-playwright.cjs test/e2e/score.spec.js test/e2e/score-editor.spec.js test/e2e/layout/score.spec.js --workers=4` 42/42 통과(기능 24, 정렬 18). 편집 화면의 390·768·1150·1280px 스크린샷을 확인했다.
- Playwright는 3000번 포트의 기존 서버를 유지하고 별도 포트(31242)에서 새 서버와 가짜 API를 사용했다. 실제 백엔드·저장소와 전체 회귀는 이번 후속에서 실행하지 않았다.
