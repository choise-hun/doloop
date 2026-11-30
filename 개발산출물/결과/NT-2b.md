# NT-2b 결과 — 자료 뷰어 · 주석 · rev 합치기 · 기기 캐시 · CSP

> 입력: [명세/NT-2 §5·§6·§7.2·§8.2·§9·§10](../명세/NT-2_구현명세.md) · [진행_NT_학습노트.md](../진행_NT_학습노트.md)
> 기준: `main` `0165977`(PR #74 머지) | 작업 브랜치: `feat/NT-2b-doc-viewer` (`a46cc09` 시니어 구현)
> 담당: 시니어 직접 구현(2026-11-30 Windows Codex) → 주니어 4단계 검증·문서·PR/CI(2026-11-30 Windows Gemini)

## 1. 구현 요약 (시니어 `a46cc09`, 주니어 제품 코드 무수정)

- **화면·컴포넌트:** `frontend/src/pages/NoteDetailPage.tsx` (`?doc=` 분기), 신규 `frontend/src/components/notes/DocViewer.tsx` · `DocCanvas.tsx` · `AnnotationLayer.tsx` · `useDocAnnotations.ts` · `DocViewer.module.css`, `NoteUploadDialog.tsx` (열린 문서 대상 파일 추가 배선).
- **라이브러리·자산·CSP:** `package.json` · `package-lock.json` (`pdfjs-dist@6.5.438`, Apache-2.0, `useWasm: false`, `disableFontFace: true`), `vite.config.ts` (`pdfAssets()`), `server.js` · `Dockerfile` (`/pdf/` 서빙), `frontend/src/lib/pdfDoc.ts` · `annotations.mts` · `noteFiles.ts` (IndexedDB `ulp-note-files`, 20개·150MB LRU), `frontend/src/App.tsx` (`clearOtherNoteAccounts`), `frontend/src/styles/tokens.css` (V6 토큰 6개 × 3블록), `ko.mts` · `en.mts` · `ja.mts` (`notes.viewer.*`).
- **테스트:** `test/nt2b_annotations.test.js`, `test/e2e/note-viewer.spec.js`, `test/e2e/layout/note-viewer.spec.js`, `test/e2e/support/note-viewer.js`.

## 2. 검증 결과

### 시니어 표적 검증 (2026-11-30 Windows, `a46cc09`)
- `npm run build` 통과
- `node --test test/nt2b_annotations.test.js test/design_rules.test.js test/security.test.js test/nt2a_note_upload.test.js`: **42/42**
- `test/i18n.test.js` (LF 임시 사본): **14/14**
- `test/e2e/note-viewer.spec.js` (10) · `layout/note-viewer.spec.js` L1 2폭 (2) · `notes-workspace.spec.js` NT2A-U1 (2): **14/14**

### 주니어 4단계 전체 회귀 검증 (2026-11-30 Windows, `a46cc09`, 제품 코드 무수정)

| 명령 | 결과 | 비고 |
| --- | --- | --- |
| `npm ci` | **통과** | 178 packages |
| `npm run build` (`tsc --noEmit && vite build`) | **통과** | 오류 0, 215 modules transformed, `dist/pdf/*` 생성 |
| `npm test` (`node --test test/*.test.js`) | **552 pass / 6 fail** (58 suites) | **실제 결함 3건** (`R0-T4`, `R1-S7 & R1-S8`, `RZ2-4` — `AnnotationLayer.tsx:138, 142` 인라인 `style={{` 사용), Windows CRLF 3건 (`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`) |
| `.\gradlew.bat test` | **BUILD SUCCESSFUL** (2m 54s) | 서버/DB 무변경, 기존 테스트 전체 통과 |
| `npm run test:e2e` (`playwright test`) | **1000 passed / 7 failed** (19.4m) | 7건 중 6건(`page.goto` 30s 타임아웃)은 `--last-failed` 재실행 **6/6 통과**. **`NA-4 복사 성공`** (`test/e2e/note-actions.spec.js:92`, 클립보드 시작 문자열 불일치) 1건 재실행 실패 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/note-viewer.spec.js` | **5 passed** (3.7s) | 1280·1150·768·390·1280 다크 |

> **참고 (Windows Playwright 환경):** `D:\ms-playwright`에 `chromium_headless_shell-1161`이 없고 `npx playwright install`이 압축 해제 단계에서 멈춰, 다운로드된 캐시 zip을 `$env:LOCALAPPDATA\ms-playwright`에 해제해 `PLAYWRIGHT_BROWSERS_PATH` 지정 후 실행했습니다.

### 4폭 + 다크 스크린샷 검토 (Q1~Q9)

- 대상: `note-viewer-viewer-{1280,1150,768,390}.png`, `note-viewer-viewer-1280-dark.png` (5장)

| # | 질문 | 1280 | 1150 | 768 | 390 | 다크(1280) |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 | 시선 중심이 문서 무대에 집중되고 불필요한 강조 필 버튼이 없음 | ○ | ○ | ○ | ○ | ○ |
| Q2 | 상단 막대·파일 칩 줄·도구 막대·무대·쪽 이동 줄 사이 여백 균형 | ○ | ○ | ○ | ○ | ○ |
| Q3 | 기준선 정렬 (`docBar:center-y`, `docTools:center-y`, `docPager:center-y`) | ○ | ○ | ○ | ○ | ○ |
| Q4 | 제목 > 버튼/칩/도구 > 쪽 번호·확대 메타 위계 | ○ | ○ | ○ | ○ | ○ |
| Q5 | 390px에서 PDF 쪽 가로 잘림 없이 무대 안 표시 · 줄바꿈 자연스러움 | ○ | ○ | ○ | ○ | ○ |
| Q6 | 폭별 배치 전환 자연스러움 (`docTools@601`, 390px 쪽 이동 2줄 정리) | ○ | ○ | ○ | ○ | ○ |
| Q7 | UI 무채색 구조 유지 (`--anno-*` 외 포인트 색 남용 없음) | ○ | ○ | ○ | ○ | ○ |
| Q8 | 곡률(`--radius-block` 3px)·`1px` 줄눈 일관성 | ○ | ○ | ○ | ○ | ○ |
| Q9 | 다크 모드 막대·글자·테두리 대비 및 종이(`--page-paper`) 밝음 유지 | - | - | - | - | ○ |

## 3. 결함 인계 (제품 코드 무수정 규칙에 따라 시니어 인계)

1. **`AnnotationLayer.tsx` 인라인 `style={{` 금지 위반 (`R0-T4`, `R1-S7 & R1-S8`, `RZ2-4`):**
   - 위치: `frontend/src/components/notes/AnnotationLayer.tsx:138` (핀 버튼 `style={{ left: ..., top: ... }}`), `:142` (메모 폼 `style={{ top: ... }}`).
   - 영향: `npm test` 및 CI `Test (Node 22)`에서 정적 보안/스타일 검사 3건이 실패함.
2. **`NA-4 복사 성공` 재실행 실패 (`test/e2e/note-actions.spec.js:92`):**
   - NT-2b에서 `NoteDetailPage.tsx`는 `?doc=` 분기 8줄만 추가되었으나, Windows Chromium Headless 환경에서 `NA-4` 클립보드 `startsWith('# 테스트 화성 노트\n')`가 재현 실패함(Linux CI 통과 여부 확인 필요).

## 4. 미실행 범위 · 출시 전 관문

- **iPad 실기기 U5 · NT2B-M1 (출시 전 관문 이월):** 현재 iPad 실기기 테스트 불가 환경이므로 아래 2건을 출시 전 관문으로 남깁니다.
  - **U5:** iPad Safari·WKWebView에서 `touch-action: pan-x pan-y` 레이어 위 Apple Pencil 입력 시 스크롤 발생 여부(`touchType === 'stylus'` 방어 실측) 및 iOS 15.x WKWebView `pdfjs-dist@6.5.438` legacy 워커 런타임 호환성.
  - **NT2B-M1:** iPad에서 30쪽 PDF 끝까지 넘김 및 파일 3개 왕복 후 Safari 메모리 경고 없음 확인.
- **배포 환경 U4:** Ktor 운영/배포 이미지의 `/pdf/` 정적 서빙 및 앱 번들(`dist-app/`) 실기기 동작은 배포 후 확인.

## 5. PR 및 CI · 리뷰 상태

- (PR 생성 및 CI 대기 후 아래에 갱신 예정)
