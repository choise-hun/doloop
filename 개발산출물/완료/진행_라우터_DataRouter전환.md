# 진행: 프론트엔드 라우터 Data Router(`createBrowserRouter`) 전환 및 `popstate` 미저장 이탈 보호

- **상태:** 구현·로컬 검증·PR CI·리뷰 완료, PR #79 머지 대기
- **작성일:** 2026-11-30

---

## 1. 배경 및 목표

- **배경:** [NT-3 구현명세](../명세/NT-3_구현명세.md) §6.2-3의 브라우저 뒤로 가기(`popstate`) 미저장 경고는 [App.tsx](../../frontend/src/App.tsx#L54-L69)가 `<BrowserRouter>`를 사용하고 있어 `useBlocker`를 쓸 수 없었다. `<BrowserRouter>`에서 `popstate`를 막으려면 가짜 `history.pushState` 항목을 넣어야 하고, 저장 후 뒤로 가기가 한 번 헛도는 부작용이 생긴다.
- **결정(2026-11-30):** `NT-3`에서는 가짜 history 꼼수를 쓰지 않고(링크 클릭·`beforeunload`·iOS 스와이프 방어만 유지) 먼저 마감한 뒤, 본 작업에서 라우터를 `createBrowserRouter`로 전환해 `useBlocker` 기반 `popstate` 방어를 부작용 없이 완성한다.
- **목표:**
  1. `frontend/src/App.tsx`의 `<BrowserRouter>` + `<Routes>`를 `createBrowserRouter` + `<RouterProvider>`(React Router Data Router)로 전환한다.
  2. `frontend/src/components/notes/BlockEditor.tsx`에 `useBlocker`를 연결해 `hasUnsaved` 상태에서 브라우저 뒤로 가기(`popstate`) 및 React Router 내부 이동(`Link`/`navigate`) 시 미저장 경고를 띄운다.
  3. 기존 `<a href>` 기반 이동(`AppShell.tsx` 등)은 `useBlocker`가 잡지 못하므로 `BlockEditor.tsx`의 기존 `click` 캡처·`beforeunload`·`useNativeNavigationBlock`은 유지한다.

---

## 2. 선행 조건 및 참조 파일

- **선행 조건:** `NT-3` PR(`feat/NT-3-block-editor`)이 `main`에 머지되고 로컬 `main`이 최신으로 동기화된 상태.
- **참조 문서:**
  - [NT-3 구현명세](../명세/NT-3_구현명세.md) (P11, §6.2-3)
  - [진행_NT_학습노트.md](../진행_NT_학습노트.md) (`NT-3 시니어 구현 기록` — 미저장 이탈 보호 결정)
- **`react-router-dom` 사용 파일 (5개):**
  - `frontend/src/App.tsx` (`BrowserRouter`, `Routes`, `Route`, `Navigate`)
  - `frontend/src/components/notes/BlockEditor.tsx` (`Link`, `useNavigate` → `useBlocker` 추가)
  - `frontend/src/components/notes/DocViewer.tsx` (`Link`, `useNavigate`, `useSearchParams`)
  - `frontend/src/pages/NoteDetailPage.tsx` (`useSearchParams`)
  - `frontend/src/pages/NotesPage.tsx` (`useNavigate`)

---

## 3. 단계 및 완료 기준

| 단계 | 작업 내용 | 상태 |
|---|---|---|
| 1 | `main` 동기화 및 `feat/router-data-router` 브랜치 생성, 기존 라우트·테스트 구조 확인 | 완료 |
| 2 | `App.tsx`를 `createBrowserRouter` + `RouterProvider`로 전환 (12개 라우트 + `communityEnabled()` 분기 유지) | 완료 |
| 3 | `BlockEditor.tsx`에 `useBlocker` 연동 (`hasUnsaved && !leaveConfirmedRef.current` 조건, `window.confirm(t('notes.block.confirmLeaveDirty'))` 확인 시 `blocker.proceed()`, 취소 시 `blocker.reset()`) | 완료 |
| 4 | `BlockEditor` 단위/E2E 테스트에 Data Router 컨텍스트 반영 및 `popstate`(브라우저 뒤로 가기) 미저장 차단·저장 후 정상 뒤로 가기 검증 | 완료 |
| 5 | 전체 회귀(`npx tsc --noEmit`, `vite build`, `npm test`, 관련 E2E), 결과 기록, 이 파일을 `개발산출물/완료/`로 이동, 커밋·push·PR·CI 확인 | 완료 |

### 주의 사항 (함정)
- `App.tsx`의 `<Route path="/community.html" element={communityEnabled() ? <CommunityPage /> : <Navigate to="/" replace />} />` 등 12개 경로와 fallback/리다이렉트 동작이 기존과 100% 동일해야 한다.
- `useBlocker`는 Data Router 컨텍스트 밖(`MemoryRouter` 등)에서 호출하면 런타임 에러가 나므로, 단위 테스트가 `MemoryRouter`를 쓴다면 `createMemoryRouter` + `RouterProvider`로 맞춰야 한다.
- `leaveConfirmedRef.current` 등 기존 `click` 캡처/확인 로직과 중복 confirm 창이 두 번 뜨지 않도록 경계(예: React Router `<Link>`/`navigate` 클릭 vs 일반 `<a href>` 클릭)를 확인한다.

---

## 4. 구현·검증 기록

- [PR #78](https://github.com/choise-hun/doloop/pull/78)의 실제 머지 커밋 `f9708ca`가 `main`에 있는 것을 확인했다. `git switch main && git pull --ff-only` 후 `feat/router-data-router`를 생성했다.
- 사용자가 이번 세션에서 구현, 전체 회귀, 문서 이동, 커밋·push·`main` PR·CI 확인을 승인했다. PR 머지와 배포는 작업 범위에서 제외했다.
- [App.tsx](../../frontend/src/App.tsx#L31-L61)에 12개 경로, 커뮤니티 비활성 시 홈으로 replace, 미등록 SPA 경로의 빈 렌더를 유지했다. 정적 라우트에서도 언어 변경 시 현재 화면을 다시 렌더한다.
- [BlockEditor.tsx](../../frontend/src/components/notes/BlockEditor.tsx#L438-L476)의 Data Router 이탈은 `useBlocker`에서 확인·재개·취소한다. 일반 링크의 캡처, 문서 간 이동의 `beforeunload`, iOS 스와이프 잠금을 유지하고 에디터의 복귀 `Link`는 캡처 단계 확인에서 제외했다.
- [NotesPage.tsx](../../frontend/src/pages/NotesPage.tsx#L193-L203)의 초기 `?url=` 정리와 [노트북 선택](../../frontend/src/pages/NotesPage.tsx#L430-L438)을 Data Router로 처리한다. 노트북 URL이 뒤로 가기 대상일 때도 라우터가 해당 히스토리 인덱스를 추적한다.
- [커뮤니티 라우트 단위 테스트](../../test/cm_ui.test.js#L15-L26)는 라우트 등록과 스위치·replace 분기 단언을 갱신했다. 블록 본문 단위 테스트는 UI 렌더러 없이 동작하며, 에디터는 Playwright에서 실제 `RouterProvider`를 통해 렌더한다.

| 검증 | 실제 결과 |
|---|---|
| `npx tsc --noEmit`, `npm run build` | 통과. Vite 번들 크기 경고 유지 |
| `npm test` | 567건 통과 |
| `CI=1 npx playwright test test/e2e/note-editor.spec.js test/e2e/note-viewer.spec.js test/e2e/notes-workspace.spec.js` | 최종 코드로 43건 통과 |
| `CI=1 npx playwright test test/e2e/note-editor.spec.js test/e2e/note-viewer.spec.js test/e2e/notes-workspace.spec.js test/e2e/layout/note-editor.spec.js test/e2e/i18n-lang.spec.js test/e2e/layout/ui-polish.spec.js` | 77건 통과. 문서 간 뒤로 가기 검증 추가 전 실행 |
| `npx playwright test test/e2e/note-editor.spec.js -g 'E6.*(미저장 상태\|브라우저 뒤로 가기\|문서 간 뒤로 가기)'` | 최종 이탈 보호 표적 4건 통과. 전환 전 격리 워크트리에서 동일 문서 POP 2건은 확인창 미발생으로 실패 |
| 로컬 Chromium에서 매칭되지 않는 URL에 SPA 진입 HTML 응답 | `#root` 빈 상태, URL 유지, 브라우저 오류 없음 |

Playwright는 로컬 Node 서버와 가짜 노트 API를 사용했다. 스와이프 잠금 상태는 Chromium에서 확인했다. iOS 실기기, 실제 API·DB 및 운영 배포 검증은 미실행이다.

## 5. PR·CI·리뷰

- [PR #79](https://github.com/choise-hun/doloop/pull/79)의 코드 커밋 `cc76573`을 `full-e2e` 라벨로 검증했다. [CI 실행](https://github.com/choise-hun/doloop/actions/runs/46417294707)에서 변경 감지·Node 22·Playwright 전체 1,045건·Docker build/smoke·`CI ok`가 통과했다. Kotlin은 백엔드 변경이 없어 워크플로 조건에 따라 건너뛰었다.
- CI 실행 중과 종료 후에 리뷰 본문·라인 코멘트·일반 코멘트를 확인했다. [Codex 리뷰](https://github.com/choise-hun/doloop/pull/79#issuecomment-7278242528)는 코드 커밋에 지적 사항 없이 종료됐다.
- 검증 기록과 기존 참조 링크를 문서 전용 커밋으로 정리했다. 코드 검증 결과는 위 실행에 연결한다. PR 머지 대기. 다음 작업 없음.
