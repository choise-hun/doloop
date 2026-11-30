# NT-3 결과 — Notion형 블록 노트 에디터 (Tiptap · 음악/이미지 블록 · rev 충돌 처리)

> 입력: [명세/NT-3](../명세/NT-3_구현명세.md) · [시안](../명세/NT-3_시안.html) · [진행_NT_학습노트.md](../진행_NT_학습노트.md)
> 기준: `main` `b127566`(PR #77 머지) | 작업 브랜치: `feat/NT-3-block-editor` (`64da801` 시니어 구현, `4a9b874` 시니어 기록, `e23d178` 시니어 3-P 수정)
> 담당: 시니어 직접 구현(2026-11-30 Windows Claude) → 주니어 4단계 전체 회귀·4폭 스크린샷·문서·PR/CI(2026-11-30 Windows Gemini) → 시니어 3-P 수정(`e23d178`) → 주니어 4단계 최종 정리(2026-11-30 Mac Gemini)

## 1. 구현 요약 (시니어 `64da801`, 주니어 제품·테스트 코드 무수정)

- **의존성·청크:** `package.json` · `package-lock.json` (`@tiptap/core`, `@tiptap/react`, `@tiptap/pm`, `@tiptap/extension-document`, `-paragraph`, `-text` 모두 `3.35.1` MIT 고정, `injectCSS: false`). `React.lazy` 지연 청크 `BlockEditor-*.js` `357.42 kB` (gzip `111.14 kB`), `BlockEditor-*.css` `11.48 kB` (gzip `2.57 kB`).
- **프론트엔드:**
  - 신규: `frontend/src/lib/blockNoteBody.mts` (블록 v1 타입·`decodeBody`·`encodeBody`·UTF-8 1MB 검사·타임스탬프/프렛 검증), `frontend/src/components/notes/BlockEditor.tsx`, `frontend/src/components/notes/BlockEditor.module.css`
  - 수정: `frontend/src/components/notes/DocViewer.tsx` (`kind === 'block'`/`'document'` 분기 격리), `frontend/src/components/notes/NoteUploadDialog.tsx` (`imageOnly?: boolean`), `frontend/src/lib/noteWorkspace.mts` (`NoteKindFilter` `'block'` 추가·`NOTE_IMAGE_ACCEPT`), `frontend/src/pages/NotesPage.tsx` · `NotesPage.module.css` (`#noteBlockAddBtn`, `#noteUploadBtn` 3px 채움 안 1 통일, `블록` 필터), `frontend/src/lib/i18n/{ko,en,ja}.mts` (`notes.block.*` 102키·`notes.ws.freeNote` 갱신)
- **테스트:** `test/nt3_block_body.test.js`, `test/e2e/note-editor.spec.js`, `test/e2e/layout/note-editor.spec.js`, `test/e2e/support/note-editor.js`, `test/e2e/layout/notes.spec.js` · `ui-polish.spec.js` (안 1 CTA 단언 갱신).
- **명세 대비 변경:** `DocViewer.tsx` 조회 5xx/네트워크 시 재시도 버튼 추가, `popstate` 이탈 확인 제외(아래 §4), 자동 정리 대상 전송 시점 첨부 ∩ 양쪽 미참조로 축소(Undo 보호).

## 2. 검증 결과

### 시니어 표적 검증 (2026-11-30 Windows, `64da801`)
- `npx tsc --noEmit` 0 오류 · `vite build` 성공
- `node --test test/nt3_block_body.test.js test/design_rules.test.js test/security.test.js test/r1_settings_notes.test.js`: **51/51**
- `test/i18n.test.js` (LF 임시 사본): **14/14**
- `test/e2e/note-editor.spec.js` (`E1~E7`): **20/20** (`E3|E4` **9/9** 포함), `layout/note-editor.spec.js`: **13/13**
- 영향 회귀: `note-viewer` · `layout/note-viewer` · `notes-workspace` **25/25**, `layout/notes` · `ui-polish` · `FT notes` **37/37**

### 주니어 4단계 전체 회귀 검증 (2026-11-30 Windows, `4a9b874`, 제품·테스트 코드 무수정)

| 명령 | 결과 | 비고 |
| --- | --- | --- |
| `npm run build` (`tsc --noEmit && vite build`) | **통과** | 255 modules transformed, 7.66s (`BlockEditor-*.js` 357.42 kB / gzip 111.14 kB) |
| `npm test` (`node --test test/*.test.js`) | **563 pass / 4 fail** (58 suites) | **실제 결함 1건** (`guardrail_checklist.test.js:42` — `test/e2e/note-editor.spec.js` `waitForTimeout` 5건), Windows CRLF 3건 (`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`) |
| `node --test test/i18n.test.js` (LF 임시 사본) | **14 pass / 0 fail** | `I0-1~6`, `LA-1~3`, `LB-1~5` 전부 통과 |
| `.\gradlew.bat test` | **BUILD SUCCESSFUL** (4s) | 서버/DB 무변경, 기존 테스트 전체 통과 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/{note-editor,notes,note-viewer}.spec.js` | **54 pass / 1 fail** → `--last-failed` **1 pass** | 1회차 `FT notes userData 1150px` `page.goto` 30s 타임아웃 → 재실행 통과(969ms) |
| `npm run test:e2e` (`playwright test`) | **1035 pass / 7 fail** (21.1m) → `--last-failed` **5 pass / 2 fail** | 타임아웃 5건 재실행 통과. **실제 회귀 1건** (`notes-form.spec.js:42` `N1 390 첫 화면` `833.03 > 787`), Windows 클립보드 1건 (`note-actions.spec.js:92` `NA-4`) |

> **참고 (Windows Playwright 환경):** `PLAYWRIGHT_BROWSERS_PATH=$env:LOCALAPPDATA\ms-playwright` 지정 후 실행했습니다.

### 시니어 3-P 수정(`e23d178`) 이후 주니어 4단계 최종 확인 (2026-11-30 Mac)

- **시니어 3-P 수정 내역(`e23d178`):**
  - `test/e2e/note-editor.spec.js`: `waitForTimeout` 5건(`:203`, `:315`, `:347`, `:414`, `:574`)을 `waitSettled`/`waitForResponse`/`nextFrames`/`expect` 상태·응답 대기로 교체.
  - `frontend/src/pages/NotesPage.module.css`: 390px 이하 `.headActions` `gap: 6px`, `.headBtn` `font-size: 13px; padding: 0 10px`, `.noteForm` `gap: 14px` 조정으로 `#aiNoteBox` 펼침 시 `#submit` 하단이 하단 탭 바(`787px`) 위로 들어오도록 수정.
- **Mac 표적·단위 재검증(`e23d178`):**
  - `npm test` (`node --test test/*.test.js`): **567 pass / 0 fail** (58 suites, `guardrail_checklist.test.js` 포함)
  - `npx playwright test test/e2e/notes-form.spec.js test/e2e/note-editor.spec.js`: **29 pass / 0 fail** (25.7s, `N1 390 첫 화면` 및 `E1~E7` 전체 통과)

### 4폭 + 다크 스크린샷 검토 (Q1~Q9)

- 대상: `note-editor-editor-{1280,1150,768,390,1280-dark}.png` (5장), `note-editor-conflict-{1280,1150,768,390}.png` (4장), `notes-ws-{1280,1150,768,390,1280-dark}.png` (5장), `note-viewer-viewer-{1280,1150,768,390,1280-dark}.png` (5장)

| # | 질문 | 1280 | 1150 | 768 | 390 | 다크(1280) |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 | 시선 중심이 본문·도구에 있고 대표 채움 주 행동(`저장`, 충돌 시 대체 저장)이 화면당 1개임 | ○ | ○ | ○ | ○ | ○ |
| Q2 | 상단 막대·왼쪽 도구 열(≥768px)·블록 카드 사이 여백 균형 | ○ | ○ | ○ | ○ | ○ |
| Q3 | 기준선 정렬 (`editorHeaderLeft:center-y`, `editorHeaderRight:center-y`, `editorWorkspace:top@768`, `conflictCols:top@961`) | ○ | ○ | ○ | ○ | ○ |
| Q4 | 문서 제목(24px Light) > 블록 제목/패널(18px) > 본문(16px) > 메타/라벨(12~14px) 위계 | ○ | ○ | ○ | ○ | ○ |
| Q5 | 빈 상태·로딩·읽기 전용 안내 자연스러움 (단, `notes-form` N1 390 첫 화면 높이는 §3 결함 참조) | ○ | ○ | ○ | △ | ○ |
| Q6 | 폭별 배치 전환 자연스러움 (`≤767px` 위 펼침 A / `≥768px` 왼쪽 208px sticky B, 표 `.tableWrap` 내부 스크롤) | ○ | ○ | ○ | ○ | ○ |
| Q7 | 무채색 구조 유지, 포인트 색(`--fill1`)은 대표 채움 버튼·스파인에만 사용 | ○ | ○ | ○ | ○ | ○ |
| Q8 | 안 1 곡률(`--radius-block` 3px 통일, 필/사각 혼용 0건)·`1px` 줄눈 일관성 | ○ | ○ | ○ | ○ | ○ |
| Q9 | 다크 모드 블록 경계·입력칸·코드 다이어그램·글자 대비 충분 | - | - | - | - | ○ |

- Q5 390px `△` 사유: `note-editor` 자체는 정상이나, `notes.html` 390px에서 `#noteBlockAddBtn` 추가로 헤더 버튼이 2줄이 되어 `#aiNoteBox` 펼침 시 `#submit` 하단이 하단 탭 바(`787px`) 아래(`833px`)로 내려가는 `N1` 실패 발생(§3 결함 2번).

## 3. 결함 인계 및 해결 내역 (시니어 3-P `e23d178` 해결 완료)

1. **`test/e2e/note-editor.spec.js` `waitForTimeout` 사용 금지 위반 (`guardrail_checklist.test.js:42`) — 해결(`e23d178`):**
   - 위치: `test/e2e/note-editor.spec.js:203`, `:315`, `:347`, `:414`, `:574`.
   - 처리: `waitSettled`, `page.waitForResponse`, `nextFrames`, `expect` 대기로 교체해 `npm test` 및 CI `Test (Node 22)` 통과.
2. **`test/e2e/notes-form.spec.js:42` (`N1 390 첫 화면`) 회귀 실패 — 해결(`e23d178`):**
   - 위치: `frontend/src/pages/NotesPage.module.css` (`.headActions`, `.headBtn`, `.noteForm` 모바일 간격·버튼 크기 조정).
   - 처리: 390px 첫 화면에서 `#submit` 하단이 탭 바(`787px`) 안으로 들어와 로컬(`29/29`) 및 `full-e2e` CI 통과.
3. **로컬 Windows 환경 차이 (Linux CI에서는 통과):**
   - `CH-2c-1-1`, `CH-2c-3-2`, `LA-1`(CRLF 차이, LF 사본 14/14 통과) 및 `NA-4`(`note-actions.spec.js:92` 클립보드 개행/접근)는 기존 Windows 환경 차이로 Linux CI에서 통과함.

## 4. 미구현 · 미실행 범위

- **`popstate` 미저장 이탈 확인 (명세 §6.2-3): 미구현** — 현행 `BrowserRouter` 구조상 가짜 history 꼼수 없이 처리 불가하므로 NT-3에서는 제외 확정(2026-11-30). 후속 작업([진행_라우터_DataRouter전환.md](../진행_라우터_DataRouter전환.md))에서 `createBrowserRouter` + `useBlocker`로 구현 예정.
- **E8 iOS WKWebView 실기기 한글 IME·키보드 검증: 미실행** — Windows 환경 실기기 미확보. Mac 실기기(최저 iOS 15.x·최신 iPhone/iPad)에서 출시 전 관문(NT2B-M1 동일 수준)으로 확인 필요.
- **실서버(`/api/v1`)·실계정 통합 저장/첨부 삭제 확인: 미실행** — 가짜 API(`note-editor.js`) 기반 E2E만 실행.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#78](https://github.com/choise-hun/doloop/pull/78) (`feat/NT-3-block-editor` → `main`, `full-e2e` 라벨)
- **HEAD `e23d178` 최신 CI ([run 46406182172](https://github.com/choise-hun/doloop/actions/runs/46406182172)):**
  - `Detect code changes`: **pass** (6s)
  - `Test (Node 22)`: **pass** (54s)
  - `Docker build & smoke test`: **pass** (2m3s)
  - `E2E XSS & CSP (Playwright, spa)` (`full_e2e=true`): **pass** (12m11s)
  - `Kotlin test (JDK 21)`: **skipped** (Kotlin/백엔드 변경 없음)
  - `CI ok`: **pass** (4s)
- **이전 실패 이력 (`0ebd29f`, [run 46385799661](https://github.com/choise-hun/doloop/actions/runs/46385799661)):** `Test (Node 22)` · `E2E XSS & CSP` 실패 → `e23d178`에서 2건 모두 해결.
- **리뷰 확인 (`chatgpt-codex-connector[bot]`):**
  - `0ebd29f` 시점에 사용 한도 초과로 자동 코드 리뷰 미완료 (`We couldn’t complete this review` — `You have reached your Codex usage limits for code reviews`). 그 외 인라인 리뷰 코멘트 0건.
- **다음 단계:** PR #78 사용자 머지 대기 (`gh pr merge`는 사용자 수행). 문서 갱신 커밋 push 후 최종 커밋 CI 재확인.
