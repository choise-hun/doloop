# NT-2b 결과 — 자료 뷰어 · 주석 · rev 합치기 · 기기 캐시 · CSP

> 입력: [명세/NT-2 §5·§6·§7.2·§8.2·§9·§10](../명세/NT-2_구현명세.md) · [진행_NT_학습노트.md](../완료/진행_NT_학습노트.md)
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

## 3. 결함 인계 (제품 코드 무수정 규칙에 따라 시니어 3-P 인계)

1. **`AnnotationLayer.tsx` 인라인 `style={{` 금지 위반 (`R0-T4`, `R1-S7 & R1-S8`, `RZ2-4`):**
   - 위치: `frontend/src/components/notes/AnnotationLayer.tsx:138` (핀 버튼 `style={{ left: ..., top: ... }}`), `:142` (메모 폼 `style={{ top: ... }}`).
   - 영향: 로컬 `npm test` 및 CI `Test (Node 22)`에서 정적 보안/스타일 검사 3건이 실패함(555 pass / 3 fail).
2. **`useDocAnnotations.ts` 언마운트 시 미저장 주석 유실 위험 (PR #75 Codex P1 리뷰):**
   - 위치: `frontend/src/components/notes/useDocAnnotations.ts:51-61` (특히 `:55-59`).
   - 내용: 1.2초 저장 디바운스 만료 전이나 저장 진행 중 뷰어 언마운트(같은 문서/SPA 라우팅 이동 포함) 시 `controller.abort()`와 `files.current.clear()`가 실행되어 `flushPage()`로 저장될 기회 없이 미저장 주석이 버려짐(`visibilitychange`는 같은 탭 라우팅 이동에서 발동하지 않음). 코드 대조 결과 **타당**.
3. **로컬 Windows 환경 차이 (Linux CI에서는 통과):**
   - 로컬 Windows의 `CH-2c-1-1`, `CH-2c-3-2`, `LA-1`(CRLF 차이) 및 `NA-4`(E2E)는 Linux CI(`Test (Node 22)` 555/558, `E2E XSS & CSP` pass)에서 모두 통과함.

## 4. 미실행 범위 · 출시 전 관문

- **iPad 실기기 U5 · NT2B-M1 (출시 전 관문 이월):** 현재 iPad 실기기 테스트 불가 환경이므로 아래 2건을 출시 전 관문으로 남깁니다.
  - **U5:** iPad Safari·WKWebView에서 `touch-action: pan-x pan-y` 레이어 위 Apple Pencil 입력 시 스크롤 발생 여부(`touchType === 'stylus'` 방어 실측) 및 iOS 15.x WKWebView `pdfjs-dist@6.5.438` legacy 워커 런타임 호환성.
  - **NT2B-M1:** iPad에서 30쪽 PDF 끝까지 넘김 및 파일 3개 왕복 후 Safari 메모리 경고 없음 확인.
- **배포 환경 U4:** Ktor 운영/배포 이미지의 `/pdf/` 정적 서빙 및 앱 번들(`dist-app/`) 실기기 동작은 배포 후 확인.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#75](https://github.com/choise-hun/doloop/pull/75) (`feat/NT-2b-doc-viewer` → `main`)
- **이전 HEAD CI (`362393f`):** `Detect code changes` **pass** (5s) · `Kotlin test (JDK 21)` **pass** (2m 11s) · `E2E XSS & CSP (Playwright, spa)` **pass** (11m 48s) · `Test (Node 22)` **fail** (48s, 555 pass / 3 fail — `AnnotationLayer.tsx` `style={{` 3건) · `Docker build & smoke test` **skipping** · `CI ok` **fail** (4s)
- **최신 HEAD CI (`0383663`, [run 46365375701](https://github.com/choise-hun/doloop/actions/runs/46365375701)):**
  - `Detect code changes`: **pass** (5s)
  - `Kotlin test (JDK 21)`: **pass** (2m 4s)
  - `Test (Node 22)`: **pass** (47s)
  - `Docker build & smoke test`: **pass** (2m 7s)
  - `E2E XSS & CSP (Playwright, spa)`: **pass** (13m 44s)
  - `CI ok`: **pass** (3s)
- **리뷰 확인 (`chatgpt-codex-connector[bot]`):**
  - **P1** [`useDocAnnotations.ts:59`](https://github.com/choise-hun/doloop/pull/75) (커밋 `362393f` 기준): 뷰어 언마운트 시 `controller.abort()`·타이머 해제·`files.current.clear()`로 인해 1.2초 디바운스 대기 중이거나 진행 중인 주석 저장이 유실될 수 있음.
  - **판정 및 처리:** **해소됨** — 시니어 3-P 수정(`0383663`)에서 `DocViewer.tsx`의 노트북 복귀 동일 문서 라우팅 연결 및 `useDocAnnotations.ts`의 언마운트 후 동일 로그인 세션 내 디바운스 대기 저장·진행 중 PUT 후속 편집 순차 처리, `NT2B-R1` 회귀 테스트로 해결됨(봇 코멘트 스레드의 미해결 표시는 수동 resolve 전 상태).
  - **새 리뷰/코멘트:** `0383663` 이후 추가 리뷰·코멘트 없음.

## 6. 시니어 3-P 수정 및 검증

- `AnnotationLayer.tsx`의 핀·메모 위치와 표적 검사에서 추가로 발견한 `DocCanvas.tsx`의 문서 치수·확대 값을 CSSOM으로 설정했다. `NT2B-Z1`에서 핀 위치와 메모 위치 상한을 확인했고 CSP 위반은 0건이다.
- P1 대응으로 `DocViewer.tsx`의 노트북 복귀를 동일 문서 라우팅으로 연결했다. `useDocAnnotations.ts`는 언마운트 후에도 같은 로그인 세션에서 디바운스 대기 중인 저장과 진행 중인 PUT 뒤의 편집을 처리한다. 후속 저장은 직전 응답의 `rev`를 사용하며, 세션이 바뀌면 남은 처리를 중단한다.
- `NT2B-R1`은 노트북 복귀 전 시계를 멈추고 두 저장 경로를 검증한다. 동일 문서 조건에서 이전 저장 훅은 2건 모두 실패했고 수정 후 2건 모두 통과했다. 재진입한 뷰어에서 서버에 저장된 획을 확인했다.
- `npm run build` 통과. `node --test test/r0_core.test.js test/r1_settings_notes.test.js test/rz2_deploy.test.js test/nt2b_annotations.test.js` **21/21**. `R0-T4`와 `R1-S7 & R1-S8`는 각각 `r0_core.test.js`와 `r1_settings_notes.test.js`에 있다.
- `LAYOUT_SHOTS=1 npx playwright test test/e2e/note-viewer.spec.js test/e2e/layout/note-viewer.spec.js test/e2e/notes-workspace.spec.js` **25/25**. 4개 폭 및 1280px 다크 레이아웃 검사를 포함한다.
- 전체 회귀 및 최신 HEAD CI 최종 판정은 PR #75에서 확인한다. 브라우저 탭 강제 종료, 네트워크 장애, iPad 실기기는 이번 검증 범위 밖이다.
