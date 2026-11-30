# 진행: 프론트엔드 라우터 Data Router(`createBrowserRouter`) 전환 및 `popstate` 미저장 이탈 보호

- **상태:** 대기 (`NT-3` PR 머지 후 착수)
- **작성일:** 2026-11-30
- **완료 처리:** 작업 및 PR/CI 검증이 끝나면 이 파일을 `개발산출물/완료/진행_라우터_DataRouter전환.md`로 이동한다.

---

## 1. 배경 및 목표

- **배경:** [NT-3 구현명세](명세/NT-3_구현명세.md) §6.2-3의 브라우저 뒤로 가기(`popstate`) 미저장 경고는 [App.tsx](../frontend/src/App.tsx#L54-L69)가 `<BrowserRouter>`를 사용하고 있어 `useBlocker`를 쓸 수 없었다. `<BrowserRouter>`에서 `popstate`를 막으려면 가짜 `history.pushState` 항목을 넣어야 하고, 저장 후 뒤로 가기가 한 번 헛도는 부작용이 생긴다.
- **결정(2026-11-30):** `NT-3`에서는 가짜 history 꼼수를 쓰지 않고(링크 클릭·`beforeunload`·iOS 스와이프 방어만 유지) 먼저 마감한 뒤, 본 작업에서 라우터를 `createBrowserRouter`로 전환해 `useBlocker` 기반 `popstate` 방어를 부작용 없이 완성한다.
- **목표:**
  1. `frontend/src/App.tsx`의 `<BrowserRouter>` + `<Routes>`를 `createBrowserRouter` + `<RouterProvider>`(React Router Data Router)로 전환한다.
  2. `frontend/src/components/notes/BlockEditor.tsx`에 `useBlocker`를 연결해 `hasUnsaved` 상태에서 브라우저 뒤로 가기(`popstate`) 및 React Router 내부 이동(`Link`/`navigate`) 시 미저장 경고를 띄운다.
  3. 기존 `<a href>` 기반 이동(`AppShell.tsx` 등)은 `useBlocker`가 잡지 못하므로 `BlockEditor.tsx`의 기존 `click` 캡처·`beforeunload`·`useNativeNavigationBlock`은 유지한다.

---

## 2. 선행 조건 및 참조 파일

- **선행 조건:** `NT-3` PR(`feat/NT-3-block-editor`)이 `main`에 머지되고 로컬 `main`이 최신으로 동기화된 상태.
- **참조 문서:**
  - [NT-3 구현명세](명세/NT-3_구현명세.md) (P11, §6.2-3)
  - [진행_NT_학습노트.md](진행_NT_학습노트.md) (`NT-3 시니어 구현 기록` — 미저장 이탈 보호 결정)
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
| 1 | `main` 동기화 및 `feat/router-data-router` 브랜치 생성, 기존 라우트·테스트 구조 확인 | 대기 |
| 2 | `App.tsx`를 `createBrowserRouter` + `RouterProvider`로 전환 (12개 라우트 + `communityEnabled()` 분기 유지) | 대기 |
| 3 | `BlockEditor.tsx`에 `useBlocker` 연동 (`hasUnsaved && !leaveConfirmedRef.current` 조건, `window.confirm(t('notes.block.confirmLeaveDirty'))` 확인 시 `blocker.proceed()`, 취소 시 `blocker.reset()`) | 대기 |
| 4 | `BlockEditor` 단위/E2E 테스트에 Data Router 컨텍스트 반영 및 `popstate`(브라우저 뒤로 가기) 미저장 차단·저장 후 정상 뒤로 가기 검증 | 대기 |
| 5 | 전체 회귀(`npx tsc --noEmit`, `vite build`, `npm test`, 관련 E2E), 결과 기록, 이 파일을 `개발산출물/완료/`로 이동, 커밋·push·PR·CI 확인 | 대기 |

### 주의 사항 (함정)
- `App.tsx`의 `<Route path="/community.html" element={communityEnabled() ? <CommunityPage /> : <Navigate to="/" replace />} />` 등 12개 경로와 fallback/리다이렉트 동작이 기존과 100% 동일해야 한다.
- `useBlocker`는 Data Router 컨텍스트 밖(`MemoryRouter` 등)에서 호출하면 런타임 에러가 나므로, 단위 테스트가 `MemoryRouter`를 쓴다면 `createMemoryRouter` + `RouterProvider`로 맞춰야 한다.
- `leaveConfirmedRef.current` 등 기존 `click` 캡처/확인 로직과 중복 confirm 창이 두 번 뜨지 않도록 경계(예: React Router `<Link>`/`navigate` 클릭 vs 일반 `<a href>` 클릭)를 확인한다.

---

## 4. 검증 명령

```bash
cd frontend
npx tsc --noEmit
npm run build
npm test
npx playwright test test/e2e/note-editor.spec.js test/e2e/note-viewer.spec.js test/e2e/notes-workspace.spec.js
```

---

## 5. 다음 세션 시작 지시

`NT-3` PR이 `main`에 머지된 뒤, 아래 멘트를 새 세션에 그대로 붙여 넣어 시작한다. (권장 Effort: `중간`)

```text
# 라우터 Data Router(createBrowserRouter) 전환 및 popstate 미저장 이탈 보호 구현
AGENTS.md, GEMINI.md, 개발산출물/진행_라우터_DataRouter전환.md를 읽고 작업을 진행한다.

- 선행 조건: NT-3 PR이 main에 머지되었는지 확인하고, 미커밋 변경이 없으면 main으로 전환해 git pull --ff-only로 동기화한 뒤 새 브랜치(feat/router-data-router)에서 시작한다.
- 이번 세션 범위:
  1. frontend/src/App.tsx의 <BrowserRouter>를 createBrowserRouter + <RouterProvider>로 전환한다(기존 12개 라우트 및 communityEnabled() 분기 유지).
  2. frontend/src/components/notes/BlockEditor.tsx에 useBlocker를 연결해 미저장 상태(hasUnsaved)에서 브라우저 뒤로 가기(popstate) 경고를 구현하고, 저장 후 뒤로 가기가 헛돌지 않으며 기존 링크(<a href>/Link) 클릭과 중복 confirm이 뜨지 않는지 확인한다.
  3. 브라우저 뒤로 가기 차단 및 저장 후 정상 이동 테스트를 추가하고, tsc / build / 단위 테스트 / 관련 E2E를 통과시킨다.
  4. 검증 완료 후 진행_라우터_DataRouter전환.md를 갱신해 개발산출물/완료/로 이동하고 커밋·push·PR 생성 및 CI 통과까지 확인한다.
- 금지 범위: NT-3에 이미 구현된 블록 에디터 기능/UI/명세 계약 임의 변경 금지, force push·직접 머지 금지.
```
