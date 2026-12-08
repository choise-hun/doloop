# NT-3 구현 명세 — Notion형 블록 노트 에디터 (에디터 선정 · 블록/음악/이미지 · rev 충돌 처리)

> 최신 기준: 이 문서의 왼쪽 색 띠(스파인)는 SB-1에서 폐지됐다. `SB-1_구현명세.md` §2.1을 따른다.

> 작업: NT-3 (1단계 시니어 세부 명세) | 진행 파일: [진행_NT_학습노트.md](../완료/진행_NT_학습노트.md) Step 표 NT-3 행
> 입력: [기능확장.md](../../기능확장.md) §3.1~3.3·§4.1~4.4·§6 D4·D6·D7·D8 · [상용 서비스 계획](../../계획/상용_서비스_계획.md) §4 · [NT-1 명세](NT-1_구현명세.md) §5·§6·§8 · [NT-2 명세](NT-2_구현명세.md) · [결과/NT-2a](../결과/NT-2a.md) · [결과/NT-2b](../결과/NT-2b.md) · [시안](NT-3_시안.html)
> 기준: `main` `d233e1a` (PR #75 NT-2b `9d1775c` 및 PR #76 CI 분리 `d233e1a` 머지 확인, `git pull --ff-only` 완료, 열린 PR 0건) | 작성: 2026-11-30 시니어
> 상태: **확정(2026-11-30)** — 사용자가 §2 **D1=A · D2=A · D3=반응형(모바일 ≤767px A 본문 위 펼침 / 태블릿·데스크톱 ≥768px B 왼쪽 208px sticky 고정 도구 열) + 안 1(액션 그룹 3px 통일 채움, 필/사각 혼용 금지) · D4=A(①+②+③+저장 시 미사용 첨부 자동 삭제)**를 모두 확정했다. 이번 명세 단계에서는 제품 코드·의존성·테스트 수정 및 빌드·테스트 실행을 하지 않는다.

## 0. 설계 Pre-flight 5대 관문 및 전제 표 (코드 원문 확인)

### 0.1 Pre-flight 5대 관문 점검

| 관문 | 확인 결과 및 근거 (`file:line`) |
| --- | --- |
| ① 격리·호환 | `note_docs`·`note_files`는 `app_id` 컬럼이 없는 사용자 소유 테이블이며 모든 조회·쓰기에서 `user_id = user.id` 소유권 경계와 타인/미존재 404를 적용한다(`src/main/kotlin/ulevelp/service/NoteDocService.kt:131,174,217,291`). 모든 호출은 `/api/v1` 에러 계약(`{ code, message, detail }`, `frontend/src/lib/auth.ts:277-284`)만 사용하며 레거시 `/api/*`나 `guitar-practice` 폴백을 쓰지 않는다. 기존 AI 영상 노트(`GET /api/v1/notes`, `note.html?id=`) 및 자료 뷰어(`kind = 'document'`) 동작은 무변경이다. |
| ② 동시성·트랜잭션 | 프론트는 `uid + auth.getSessionGeneration() + reqSeq` 캡처로 계정 전환·재로그인·지연 응답을 폐기하고(`frontend/src/components/notes/DocViewer.tsx:84-85`, `frontend/src/lib/noteFiles.ts:149-153`), 조회·파일 바이트 로드는 `AbortController`로 취소한다. 본문 `PATCH`는 문서당 단건(`inFlight`)만 보내며 `editSeq`로 전송 중 후속 입력을 보존하고, 한글 IME 조합(`isComposing`) 중 직렬화·저장을 보류한다. 서버 DB/트랜잭션은 무변경이며 `NoteDocService.kt:184-197`의 단일 UPDATE `rev` CAS를 그대로 쓴다. |
| ③ 전제 실재성 (P# 3대 확인 포함) | 아래 §0.2 P1~P13에서 CSS 전역 규칙(`tokens.css`, `ChordsPage.module.css`, `design_rules.test.js`), React 부모 재렌더 원인(`DocViewer.tsx`의 `useAuth()` 갱신), 서버 라우트·DTO 원문(`NoteWorkspaceRoutes.kt`, `NoteDocService.kt`)을 모두 직접 열람해 확인했다. |
| ④ 작업 줄 충돌 | 루트 활성 진행 파일 1건(`개발산출물/진행_NT_학습노트.md`), 열린 `step/*`·`feat/*` PR 0건. 타 담당자 변경 충돌 없음. |
| ⑤ 메뉴얼 게이트 | DB 스키마·백엔드 API 경로/필드/상태코드 변경 **0건**. 프론트 시그니처·export·의존성 추가 제안은 아래 표와 §2 D1·D4에 명시해 사용자 승인을 받는다. |

| 메뉴얼 변경 항목 | 변경 내용 | 이유 | 검증 방법 |
| --- | --- | --- | --- |
| `package.json` 의존성 추가 | D2 선정 에디터 패키지(1순위 `@tiptap/core`, `@tiptap/react`, `@tiptap/pm` 및 필수 확장, 정확한 버전 고정) | Notion형 블록 편집기 엔진 도입(`기능확장.md:125`) | `npm run build`, `test/security.test.js`, CSP 위반 0건(E7), iOS WKWebView 실측(E8) |
| `NoteKindFilter` (`frontend/src/lib/noteWorkspace.mts:174`) | `'all' \| 'ai' \| 'doc'` → `'all' \| 'ai' \| 'doc' \| 'block'` (D4 승인 시) | `NT-2_구현명세.md:60`에서 예고한 NOTES 종류 필터 `블록` 탭 추가 | `test/nt3_block_body.test.js`, `test/e2e/note-editor.spec.js` E1 |
| `NoteUploadDialogProps` (`frontend/src/components/notes/NoteUploadDialog.tsx:25-36`) | 선택적 `imageOnly?: boolean` 추가(기본 `false`는 기존 PDF 포함 그대로) | 블록 노트 이미지 첨부 시 PDF 선택·업로드 사전 차단 | E5 이미지 전용 필터 검증 및 기존 NT2A-U1 회귀 |
| 신규 모듈 export | `BlockEditor`(`components/notes/BlockEditor.tsx`), `decodeBody`·`encodeBody`·블록 헬퍼(`lib/blockNoteBody.mts`) | 블록 본문 v1 직렬화 경계와 에디터 UI 분리 | `test/nt3_block_body.test.js`(E2), E1~E7 |

### 0.2 전제 표 (코드 확인, `main` `d233e1a`)

| P# | 전제 확인 내용 | 근거 (`file:line`) |
| --- | --- | --- |
| P1 | 서버 `POST /api/v1/note-docs`는 `kind ∈ {'document','block'}`, `title`(공백 제외 1~300자), `folderId`(UUID 또는 null), `body`(`kind='block'`일 때만 JSON 객체, 기본 `{}`)를 받아 `rev = 1`인 `NoteDocDetailDto`를 201로 반환한다. 무료 계정은 `document`만 403(`TIER_UPGRADE_REQUIRED`)이며 `block`은 30개까지 허용된다. | `src/main/kotlin/ulevelp/routes/NoteWorkspaceRoutes.kt:32-46,141-155`, `src/main/kotlin/ulevelp/service/NoteDocService.kt:145-163,347-354` |
| P2 | 서버 `PATCH /api/v1/note-docs/{docId}`는 `body` 포함 시 `kind == 'block'`과 `rev >= 1`을 강제하고 단일 UPDATE `WHERE id=? AND user_id=? AND rev=?`로 `rev + 1`한다. 불일치 시 409 `NOTE_REV_CONFLICT`와 `detail: { rev: current }`를 반환하고, 삭제/타인 문서는 404를 반환한다. `title`·`folderId`만 바꿀 때는 `rev` 없이 갱신되며 `rev`가 증가하지 않는다. 본문 상한은 직렬화 UTF-8 `1,048,576`바이트(초과 시 413 `NOTE_BODY_TOO_LARGE`)다. | `NoteWorkspaceRoutes.kt:38-46,164-180`, `NoteDocService.kt:108-113,170-206,349` |
| P3 | 서버 첨부 `POST /api/v1/note-docs/{docId}/files`(multipart 또는 JSON `storage:'drive'`)는 `kind = 'block'` 문서에도 동일하게 허용된다(유료/owner 전용, 노트당 20개, RE:DO 단건 20MB·합산 풀 `fileBytes`). 다운그레이드 후에도 기존 첨부 `GET /api/v1/note-files/{fileId}/url` 열람은 허용된다. | `NoteWorkspaceRoutes.kt:191-238`, `NT-1_구현명세.md:51,164-172` |
| P4 | 프론트 `apiClient.noteWorkspace`에 `listNoteDocs`, `createNoteDoc`, `getNoteDoc`, `updateNoteDoc`, `deleteNoteDoc`, `uploadNoteFile`, `registerDriveNoteFile`, `getNoteFileUrl`, `deleteNoteFile`이 이미 구현되어 있다. 단, `updateNoteDoc`은 `signal` 인자가 없으므로(`apiClient.ts:1776-1788`) 언마운트·계정 전환 시 반환값 무효화(`uid + generation + seq`)로 방어해야 한다. 에러 객체는 `err.status`·`err.code`·`err.data`(`data.detail.rev` 등)를 가진다. | `frontend/src/lib/apiClient.ts:283-325,1751-1835`, `frontend/src/lib/auth.ts:277-284` |
| P5 | **[React 부모 재렌더 확인]** `NoteDetailPage.tsx:44-48`은 `?doc=` 쿼리가 있으면 `<DocViewer docId={doc} />`를 렌더한다. `DocViewer.tsx:35-51`은 `useAuth()`를 구독해 `me`를 자식에 넘기므로 `auth.fetchMe()` 호출 시 부모가 재렌더된다. 또한 `DocViewer.tsx:110`은 현재 `result?.kind === 'document'`가 아니면 `setDocError(true)`로 차단한다. 따라서 `DocViewer`에서 문서 조회 후 `kind === 'document'`와 `kind === 'block'`을 분기해 자료 전용 훅(`useDocAnnotations`, PDF/줌 effect)과 블록 에디터 상태를 완전히 분리하고, `BlockEditor`는 `key={uid + ':' + doc.id}` 기준으로 초기 `body`/`rev`를 1회 시드해 `me` 재렌더로 초안이 초기화되지 않게 해야 한다. | `frontend/src/pages/NoteDetailPage.tsx:44-48`, `frontend/src/components/notes/DocViewer.tsx:35-51,95,105-114` |
| P6 | **[CSS 전역 규칙·정적 검사 확인]** 전역 `tokens.css:250`에 `[hidden] { display: none !important; }`가 있고, 대표 필 `.pillBtn`(`tokens.css:255-272`)과 사각 보조 `.ghostBtn`(`tokens.css:280-306`)이 정의되어 있다. `test/design_rules.test.js:48-109`는 곡률 3종(`--radius-pill`, `--radius-block`, `--radius-card`, `50%`), 순백 금지, 토큰 밖 색 0건, 글자 크기 단계표(`12~32px` 등)를 강제하며 `KNOWN_SMALL_TEXT`에 새 CSS 파일이 없으므로 `BlockEditor.module.css`는 반드시 `12px` 이상만 써야 한다. `test/r1_settings_notes.test.js:111-112`는 `frontend/` 전체에서 `style={{`와 `dangerouslySetInnerHTML=`을 0건으로 단언한다. | `frontend/src/styles/tokens.css:250-306`, `test/design_rules.test.js:48-109`, `test/r1_settings_notes.test.js:91-114` |
| P7 | **[코드 다이어그램 CSS 확인]** `ChordBoxSvg`(`ChordDiagrams.tsx:632-705`)가 출력하는 `<svg className="cb">`와 내부 `.fl`·`.nut`·`.st`·`.open`·`.mut`·`.fr`·`.nd` 스타일은 `App.tsx:11`이 정적 import하는 `ChordsPage.module.css:645-671`의 `:global(...)` 규칙으로 전역 로드된다. 따라서 `ChordBoxSvg`를 그대로 재사용하면 `11px` 이하 글자 규칙을 새 CSS에 복제하지 않고 다이어그램이 그려진다. | `frontend/src/components/chords/ChordDiagrams.tsx:61-77,632-705`, `frontend/src/pages/ChordsPage.module.css:645-671`, `frontend/src/App.tsx:11` |
| P8 | **[PLAYER 타임스탬프 연동 확인]** `PracticePage.tsx:1016-1025`는 URL 쿼리에 `a`/`b`/`r`/`t` 중 하나가 있을 때만 `params` 객체를 만들고, `restoreMedia`(`PracticePage.tsx:837-855`)는 `rawStart = base.t ?? base.pos ?? 0`으로 시작 위치를 정한다. `notePracticeHref`(`noteMarkdown.mts:34-41`)는 `sec > 0`일 때만 `&t=`를 붙이므로, `sec === 0`인 타임스탬프 블록에서 로컬 스냅샷(`pos`) 대신 0초로 정확히 이동시키려면 `t=0`을 명시해야 한다(`practice.html?v=<id>&t=0`, TAB은 `practice.html?song=<uuid>&t=<sec>`). 소유 TAB 곡 목록은 옛 앱 보호 때문에 반드시 `apiClient.songs.list(undefined, { includeTab: true })`로 조회해야 TAB 곡(`mediaType === 'tab'`)이 포함된다. | `frontend/src/pages/PracticePage.tsx:837-855,886-929,1016-1033`, `frontend/src/lib/noteMarkdown.mts:34-41`, `frontend/src/lib/apiClient.ts:814-817,849` |
| P9 | **[기존 NOTES 셀렉터 계약 확인]** `test/e2e/layout/notes.spec.js:115-116`(`NT2A-L1`)은 `main .pillBtn`이 `['noteUploadBtn']` 1개뿐임을 단언하고, `:130-158`(`collectWrappedPills`)은 모든 버튼 글자가 390·768·1280px에서 한 줄임을 단언한다. `test/r1_settings_notes.test.js:78-84,116-123`은 `NotesPage.tsx`와 `NoteDetailPage.tsx`의 필수 ID 및 시퀀스 ref 이름을 단언한다. `NoteCard.tsx:57`은 이미 `item.doc.kind === 'block'`일 때 `t('notes.ws.kindBlock')`(`ko.mts:1664` `"블록"`)을 표시한다. | `test/e2e/layout/notes.spec.js:108-159`, `test/r1_settings_notes.test.js:78-84,116-123`, `frontend/src/components/notes/NoteCard.tsx:38,56-65`, `frontend/src/lib/i18n/ko.mts:1664` |
| P10 | **[이미지 디코드·캐시 확인]** `fetchNoteFileBytes(uid, file, signal)`(`noteFiles.ts:148-209`)는 IndexedDB `ulp-note-files` 계정 격리 캐시 및 Supabase/Drive 바이트 조회를 수행하고, `openImage(bytes, mime, signal)`(`pdfDoc.ts:95-118`)는 `createImageBitmap`으로 디코드해 `<canvas>`에 그리며 `close()`로 해제한다. `<img src="blob:">`를 쓰지 않으므로 현행 CSP `img-src 'self' data: https://i.ytimg.com`(`frontend/index.html:5`, `test/security.test.js:20`)을 변경할 필요가 없다. | `frontend/src/lib/noteFiles.ts:74-96,148-209`, `frontend/src/lib/pdfDoc.ts:95-118`, `frontend/index.html:5`, `test/security.test.js:15-28` |
| P11 | **[이탈 보호 확인]** iOS 네이티브 가장자리 스와이프 뒤로가기는 `useNativeNavigationBlock(blocked)`(`nativeNavigation.ts:38-40`, `NoteDetailPage.tsx:62` 선례)으로 잠글 수 있다. `App.tsx:54`는 `<BrowserRouter>`(Data Router 아님)를 쓰고 `AppShell.tsx:122-183`·`SafeLink.tsx:32`는 `<a href>` 이동을 쓰므로, 미저장 이탈 확인은 에디터 내부 복귀/PLAYER 액션 가드 + 문서 `click`(내부 링크 캡처)·`popstate` 확인 + `beforeunload` + `useNativeNavigationBlock`을 함께 연결한다. | `frontend/src/lib/nativeNavigation.ts:38-40`, `frontend/src/pages/NoteDetailPage.tsx:62-63`, `frontend/src/App.tsx:54`, `frontend/src/components/layout/AppShell.tsx:122-183` |
| P12 | **[빌드·런타임·iOS 하한]** `react` `18.3.1`·`vite` `5.4.11`(`package.json:27,38`), iOS 배포 하한 `IPHONEOS_DEPLOYMENT_TARGET = 15.0`(`ios/App/App.xcodeproj/project.pbxproj:289`), 네이티브 키보드·16px 확대 방지 UI 테스트 선례(`ios/App/NativeUITests/NativeUITests.swift:62-91`). | `package.json:16,27,38`, `ios/App/App.xcodeproj/project.pbxproj:289`, `ios/App/NativeUITests/NativeUITests.swift:62-91` |
| P13 | **[PR CI E2E 분리]** `d233e1a`(PR #76)부터 일반 PR CI는 `npm run test:e2e:smoke`만 실행한다(`.team_docs/프롬프트_템플릿_4단계.md:180`). 화면·흐름을 바꾼 NT-3는 4단계 주니어가 로컬 `npm run test:e2e` 전체 통과를 기록하거나 PR에 `full-e2e` 라벨을 붙여 전체 E2E를 검증해야 한다. | `package.json:15-16`, `.github/workflows/ci.yml`, `.team_docs/프롬프트_템플릿_4단계.md:180` |

---

## 1. 목표·범위 및 골디락스·배정 판정

- **목표:** 사용자가 NOTES 워크스페이스에서 블록 노트를 생성하고, 문단·제목·접기·강조 메모·체크 항목·표와 음악 블록(YouTube/TAB 타임스탬프 → `PLAYER` 이동, 6현 코드 운지 다이어그램)·이미지 블록(NT-1 첨부 재사용·업로드)을 작성·편집·저장하며, 다기기 동시 수정(`409 NOTE_REV_CONFLICT`) 시 데이터 유실 없이 두 버전을 비교해 수동 반영할 수 있게 한다.
- **제외:** 백엔드·DB 변경(NT-1 계약 그대로 사용), 실시간 공동 편집(CRDT), 블록 노트의 외부 Notion 동기화(`기능확장.md:130`), 공유·커뮤니티 게시, AI 요약(M2-5), 마크다운 파일 내보내기, 오프라인 저장 대기열.
- **협업 설명서 §1.2 골디락스 점검 및 담당 배정 (`.team_docs/협업_시니어주니어.md:44-75`):**
  - 예상 변경 규모: 총 **16개 파일**(의존성 2 + 프론트 수정 7 + 프론트 신규 3 + 테스트 신규 3 + 진행 문서 1), 핵심 로직 파일 **5개**(`BlockEditor.tsx`, `blockNoteBody.mts`, `DocViewer.tsx`, `NotesPage.tsx`, `NoteUploadDialog.tsx`), 예상 diff **약 800~1,200줄**(lockfile 제외), 사용자 여정 **1개**(블록 노트 생성→작성·첨부·음악 연결→충돌 복구 저장).
  - 파일 수(7개 상한)와 줄 수(600~700줄 상한)를 초과하지만, 대기능 `NT`는 이미 `NT-1`·`NT-2a`·`NT-2b`·`NT-3`으로 **4 Step 상한**을 모두 사용 중이므로(`진행_NT_학습노트.md:24`) 가짜 하위 분할(`NT-3a/3b`)을 만들지 않는다.
  - 배정 판정 질문 ①(기존 `NotesPage`·`DocViewer`·`NoteUploadDialog` 셀렉터/DOM 공존), ②(`note.html?doc=`에서 자료 뷰어와 블록 에디터 공존), ③(`rev` CAS 충돌 비교·응답 유실 복구·첨부 업로드 중 초안 보존·계정 전환 격리·iOS WKWebView 한글 조합)에 모두 해당하므로 **`[시니어 직접 구현] → 주니어 4단계`**로 배정한다. 상한 예외 유지 여부는 아래 **D1**에서 사용자가 결정한다.

---

## 2. 사용자 결정 항목 (2026-11-30 확정)

확정된 시각 시안은 [`개발산출물/명세/NT-3_시안.html`](NT-3_시안.html)이다.

| ID | 결정 항목 | 확정안 | 비고 |
| --- | --- | --- | --- |
| **D1** | Step 범위·배정 | **A (확정):** §3~§8 전체를 대기능 `NT`의 마지막 4번째 Step으로 유지(골디락스 파일·줄 상한 예외 승인). 시니어가 후보 실측·핵심 구현·표적 검증(`★E3·E4`) 후 작업 브랜치 push, 주니어가 4단계 전체 회귀·4폭 스크린샷·PR/CI 마무리 | 17개 파일(기존 `layout/notes.spec.js` 대표 CTA 단언 갱신 포함) |
| **D2** | 에디터 후보 선정 순서 | **A (확정):** **Tiptap(`@tiptap/react` 계열, MIT)**을 1순위로 §3의 CSP·iOS WKWebView 키보드 관문에서 먼저 실측·확정하고, 탈락 시에만 BlockNote를 평가 | 두 후보 모두 실측 실패 시 증거 보고 후 재결정 |
| **D3** | 에디터 배치 · 버튼 규칙 · 충돌 UX | **반응형(≤767px A / ≥768px B 고정) + 안 1 (확정):** 모바일(`≤767px`, 390px 포함)에서는 본문 위 `＋ 블록 추가` 펼침(A안, 1열)으로, 태블릿·데스크톱(`≥768px`, 768·1150·1280px 포함)에서는 왼쪽 `208px` `position: sticky` 고정 삽입 도구 열 + 오른쪽 본문(B안, 2열)으로 표시한다. 명시적 저장 + `409` 시 2열(모바일 1열) 수동 비교·대체 저장. **전역 UI 금지 규칙(안 1):** 동일 액션 그룹 내 필(`--radius-pill`)과 테두리 있는 사각 버튼(`--radius-block`) 혼용 금지 — 액션 그룹 내 모든 버튼은 `--radius-block`(3px)으로 통일하고 대표 주 행동 1개만 강한 채움(`--fill1`, `data-primary-cta="true"`), 보조 행동은 아웃라인 또는 텍스트 버튼으로 구분(`.team_docs/rules/frontend-design.md` §2 반영) | NOTES 헤더 `#noteUploadBtn`도 3px 채움 대표 버튼으로 통일 |
| **D4** | 본문 v1 규약·필터·첨부 정리 정책 | **A + ①②③·저장 시 자동 삭제 (확정):** ① 라이브러리 독립 `{"version":1,"blocks":[...]}` JSON 저장, ② NOTES 종류 필터에 `블록` 탭 추가(`NoteKindFilter` 확장) 및 무료 안내 문구에 블록 노트 명시, ③ `NoteUploadDialog` `imageOnly?: boolean` 추가, ④ **첨부 4단 정리 정책:** (1) 편집 중 블록 제거(`✕`) 시 즉시 서버 삭제 금지(Undo 보호), (2) 이미지 첨부 선택/관리 창에서 `미사용` 배지 + 개별 `영구 삭제` + `미사용 첨부 N개 정리` 일괄 삭제 제공, (3) **`PATCH` 저장 200 확정 직후 저장된 본문과 현재 `draftBlocks` 양쪽 모두에서 참조되지 않는 `doc.files` 첨부를 자동 `DELETE /api/v1/note-files/{fileId}` + `evictNoteFile` + `/me` 갱신**, (4) 자동 정리 일부 실패 시 본문 저장 성공은 유지하고 상태 줄에 1클릭 재정리 안내 | Undo·전송 중 복구 경합 안전 + 20개 슬롯/500MB~1GB 쿼터 유령 누적 차단 |

---

## 3. 에디터 후보 조사 근거 및 선정 관문

### 3.1 공식 자료·저장소 대조 결과 (확인된 사실)

| 비교 항목 | Tiptap (`@tiptap/core`, `@tiptap/react`, `@tiptap/pm`) | BlockNote (`@blocknote/core`, `@blocknote/react`, `@blocknote/mantine`) |
| --- | --- | --- |
| 라이선스 | 코어·React·기본 확장(Table 등) 모두 **MIT** — 상용·번들·수정 제약 없음 | 코어·표준 UI는 **MPL-2.0**(npm 패키지 그대로 사용 시 상용 가능). 단 `@blocknote/xl-*` 패키지는 **GPL-3.0 / 상용 유료 듀얼**이므로 반입 금지 |
| React·번들 호환 | `react@18.3.1`·`vite@5.4.11`(`package.json:27,38`) 공식 지원. 필요한 확장만 선택 등록해 지연 청크 크기를 줄일 수 있음 | `react@18.3.1` 지원하나 UI 레이어(Mantine/Shadcn + Floating UI + 자체 아이콘/폰트) 동반 번들 비중이 큼 |
| CSP (`style-src 'self'`) 적합성 | 기본값은 `<style>`을 동적 주입하나 공식 옵션 **`useEditor({ injectCSS: false })`**로 런타임 `<style>` 주입을 완전히 차단 가능. 필수 `.ProseMirror` 레이아웃과 커스텀 블록 UI를 정적 `BlockEditor.module.css`로 100% 소유 가능 | 슬래시 메뉴·포맷 팝오버·들여쓰기 위치 계산에서 UI 래퍼가 동적 인라인 `style="..."` 및 런타임 `<style>` 태그를 주입해, 현행 무-`unsafe-inline` `SPA_CSP`(`frontend/index.html:5`)에서 차단·깨짐 위험이 높음 |
| DS2 디자인 규칙 (`DR-2/4/6`, `G5`) | 자체 테마 색·곡률이 없어 `tokens.css` 변수, `3px` 블록 곡률, `12px+` 글자 단계표를 그대로 적용 가능 | 기본 테마 CSS의 원시 hex/rgb 색·중간 곡률·폰트 크기가 `DR-2`·`DR-4`·`DR-6` 및 `G5a/G5b` 팔레트 검사와 충돌해 전면 교체가 필요 |
| 데이터 모델 제어 | 커스텀 NodeView 또는 블록 단위 에디터 조합으로 §4 `v1` 평면 블록 배열(`paragraph`~`image`)과 결정적 양방향 변환을 단순하게 유지 가능 | 중첩 블록 트리·자체 `props` 스키마 중심이라 단일 수준 `v1` 규약 및 자체 파일 업로더 비활성화 래핑 비용이 듦 |
| **1단계 조사 판정** | **1순위 검증 대상 (D2 추천)** — 현행 엄격 CSP 무변경 및 DS2 토큰 일관성에 부합 | **2순위 예비 후보** — Tiptap이 §3.2 실기기 키보드 관문에서 해결 불가능한 결함을 보일 때만 평가 |

참고 공식 문서: [Tiptap Editor API (`injectCSS`)](https://tiptap.dev/docs/editor/api/editor) · [Tiptap React Node Views](https://tiptap.dev/docs/editor/extensions/custom-extensions/node-views/react) · [BlockNote Setup](https://www.blocknotejs.org/docs/getting-started/editor-setup) · [BlockNote Custom Blocks](https://www.blocknotejs.org/docs/features/custom-schemas/custom-blocks) · [BlockNote Styling & Theming](https://www.blocknotejs.org/docs/react/styling-theming)

### 3.2 구현 착수 직후 실측·실기기 검증 관문 (미확인 → 구현 첫 단계에서 확정)

공식 문서는 이 앱의 현행 `SPA_CSP`와 iOS WKWebView 조합 입력 무결성을 대신 보증하지 않으므로, D1~D4 승인 후 제품 본 구현 첫 단계에서 아래 4가지를 확인해 `진행_NT_학습노트.md`에 기록한다.

1. **의존성·지연 청크 기록:** 채택 패키지의 정확한 버전(캐럿 `^` 없이 고정), 라이선스, peer 의존성 경고 유무, `React.lazy` 분리 청크(`BlockEditor`)의 빌드 크기(gzip 포함)를 기록한다. 두 후보를 동시에 `package.json`에 넣지 않는다.
2. **CSP 무위반 실측:** `frontend/index.html:5`의 현행 `SPA_CSP`를 그대로 둔 프로덕션 빌드에서 초기화 전부터 `securitypolicyviolation` 이벤트와 콘솔 오류를 수집한다. 문단 입력·붙여넣기·표 생성/행열 편집·블록 추가 메뉴·이미지 Canvas 렌더·충돌 비교 전 과정에서 **CSP 위반 0건, 외부 CDN 요청 0건**이어야 한다(예: 표 확장이 열 너비 인라인 `style`을 쓰면 colgroup 리사이즈를 끄거나 정적 균등 열 마크업을 사용한다). `'unsafe-inline'`·`'unsafe-eval'` 추가나 런타임 nonce 도입은 금지한다.
3. **iOS WKWebView 키보드·한글 IME 검증:** iOS 배포 하한 `15.0`(`project.pbxproj:289`) 기준 확보 가능한 최저 OS 및 최신 iPhone/iPad 실기기 Capacitor 앱 빌드(`npm run build:app && npx cap sync ios`)에서 다음을 실행한다:
   - 화면 높이를 넘는 긴 블록 노트의 마지막 블록에서 한글 2벌식 연속 조합(`가나다`→받침→백스페이스→Enter 개행→선택 영역 덮어쓰기)
   - `＋ 블록 추가` 펼침 조작 후 본문 포커스 복귀, 기기 가로/세로 회전, 키보드 닫기·재열기, 입력창 자동 확대 고착 없음(본문·입력 `16px` 유지, `NativeUITests.swift:72-73` 선례)
   - 통과 기준: 자모 분리·누락·중복 0건, 커서가 가상 키보드에 가려지지 않고 스크롤로 `저장` 버튼까지 도달 가능, 저장 후 재열기 텍스트 100% 일치.
4. **미확보 기기 구분 기록:** Windows 환경 등 실기기가 연결되지 않은 세션에서는 데스크톱/모바일 뷰포트·시뮬레이터 결과만으로 실기기 통과를 주장하지 않고, 확보/미확보 기기를 구분해 출시 전 관문(NT-2b U5·NT2B-M1과 동일 수준) 또는 Mac 실기기 세션 확인 항목으로 명시한다.

---

## 4. 블록 본문 v1 스키마 및 블록별 동작 계약 (D4 추천안)

서버 `note_docs.body`는 JSON 객체를 저장한다(`NoteWorkspaceRoutes.kt:41`). 생성 직후 초기값 `{}`는 편집기에서 `{"version":1,"blocks":[{"type":"paragraph","text":""}]}`와 동일한 빈 초안으로 열되, **사용자가 실제로 편집하기 전(`dirty === false`)에는 자동 PATCH하지 않는다.**

```json
{
  "version": 1,
  "blocks": [
    { "type": "heading", "text": "1. Cm7 → F7 가이드톤 연결" },
    { "type": "paragraph", "text": "4번줄 Bb이 A로 반음 내려갈 때 힘을 뺀다." },
    { "type": "callout", "text": "메트로놈 2·4박 클릭 고정" },
    { "type": "toggle", "text": "대안 포지션 보기", "detail": "6번줄 루트 Shell 보이싱으로 먼저 리듬 고정" },
    { "type": "check", "text": "72 BPM 무실수 3회", "checked": false },
    { "type": "table", "rows": [["구간", "템포"], ["인트로", "84 BPM"]] },
    { "type": "timestamp", "source": "youtube", "target": "jNQXAC9IVRw", "sec": 42, "label": "솔로 도입부" },
    { "type": "chord", "label": "G7", "notes": [{ "s": 0, "f": 3 }, { "s": 1, "f": 2 }, { "s": 2, "f": 0 }, { "s": 3, "f": 0 }, { "s": 4, "f": 0 }, { "s": 5, "f": 1 }] },
    { "type": "image", "fileId": "00000000-0000-4000-8000-000000000601", "alt": "검지 바레 각도" }
  ]
}
```

### 4.1 블록 9종 필드·검증·동작 전수 표

루트 객체 허용 키는 `version`(`1` 고정), `blocks`(배열, 0~500개)뿐이다. 각 블록 객체는 아래 표에 정의된 키만 허용하며 여벌 키·알 수 없는 `type`·타입 불일치가 하나라도 있으면 **`unsupported` 읽기 전용 상태**로 판정해 원본 손상을 막는다.

| `type` | 필수·선택 필드 및 검증 조건 | 편집·렌더링 동작 |
| --- | --- | --- |
| `paragraph` | `text: string` | 기본 문단(16px). 줄바꿈(`\n`) 보존. 외부 HTML 붙여넣기 시 순수 텍스트(`text/plain`)만 삽입 |
| `heading` | `text: string` | 본문 내 단일 수준 소제목(18px, 굵기 700). 줄바꿈 입력 시 새 `paragraph` 블록 생성 또는 단일 줄 정규화 |
| `callout` | `text: string` | 좌측 스파인(`--fill3`) + `--cream` 배경 강조 메모 상자. 다중 줄 텍스트 편집 |
| `toggle` | `text: string` (요약), `detail: string` (접힘 본문) | 요약 줄과 본문 각각 편집 가능. 열림/닫힘 여부는 화면 보기 상태이며 문서 `dirty`/`rev`를 바꾸지 않음 |
| `check` | `text: string`, `checked: boolean` | 체크박스 토글도 본문 변경(`dirty = true`)으로 취급해 저장 시 서버에 반영 |
| `table` | `rows: string[][]` — 행 수 `1..50`, 열 수 `1..12`, 모든 행의 열 수 동일 | 기본 `2×2` 빈 문자열 표로 생성. 셀 순수 텍스트 편집, 행 추가/삭제, 열 추가/삭제 제공. 1행에서 행 삭제 또는 1열에서 열 삭제 시 블록 제거 확인/처리. 좁은 폭에서는 `.tableWrap { overflow-x: auto }` 내부 스크롤 |
| `timestamp` | `source: 'youtube' \| 'tab'`, `target: string`(`youtube`면 `/^[A-Za-z0-9_-]{11}$/`, `tab`이면 소문자 UUID), `sec: number`(`0 <= sec <= 86400` 안전 정수), `label?: string`(선택 설명, 기본 `""` 생략 가능 또는 빈 문자열 허용) | ① `youtube`: YouTube URL 또는 11자리 ID 입력 시 ID 추출(`videoIdFrom` 재사용), 분:초(`mm:ss` 또는 `hh:mm:ss`, 각 하위 단위 `00..59`) 입력 검사. 이동 링크는 `sec > 0 ? notePracticeHref(target, sec) : 'practice.html?v=' + encodeURIComponent(target) + '&t=0'`(P8: `t=0` 명시로 로컬 `pos` 덮어쓰기 방지). ② `tab`: `apiClient.songs.list(undefined, { includeTab: true })`에서 `mediaType === 'tab'`인 내 보관함 곡 선택(삭제된 곡 UUID가 이미 저장돼 있으면 ID 표시 + 링크 유지, 클릭 시 `PLAYER`가 기존 `tab.missing` 표시), 이동 링크는 `'practice.html?song=' + encodeURIComponent(target) + '&t=' + sec`. `SafeLink`로 이동(미저장 시 이탈 확인 선행) |
| `chord` | `label: string` (`btrim` 1~40자), `notes: Array<{ s: number; f: number }>` — 길이 `1..6`, `s`는 `0..5` 정수(0=6번줄..5=1번줄, 중복 `s` 금지), `f`는 `0..24` 정수 | 6현별 프렛 입력(빈칸=뮤트 배열 생략, `0`=개방현, `1..24`=운지 프렛) 및 코드 이름(`label`) 입력. 렌더링은 기존 `<ChordBoxSvg label={block.label} notes={block.notes} />`(`ChordDiagrams.tsx:637`) 재사용. 사용자 임의 SVG 문자열·`cls` 필드는 받지 않음 |
| `image` | `fileId: string` (소문자 UUID), `alt: string` | 현재 문서 `doc.files` 중 이미지 MIME(`image/png`, `image/jpeg`, `image/webp`)인 항목만 `fetchNoteFileBytes` → `openImage` → `<canvas>`로 렌더링(픽셀 상한 `pdfDoc.ts:4` 16,000,000 공유). `alt` 문구 편집 가능. `doc.files`에 없거나 404/디코드 실패 시 블록 위치·`alt`를 보존하고 대체 안내 + `다시 시도`/`이미지 바꾸기` 표시 |

- **공통 블록 조작:** 모든 블록은 추가(현재 선택 블록 아래 또는 맨 끝), 위/아래 순서 이동(`index === 0`이면 `위로` 비활성, 마지막이면 `아래로` 비활성), 블록 제거, 최근 편집 실행 취소(`undo` / `redo`, 문서 세션 내 최대 50단계)를 지원한다.
- **미지원·손상 본문 보호:** `{}`가 아닌 비어 있지 않은 객체인데 `decodeBody` 검증에 실패하면(예: `version: 2`, 미지원 블록 `type`, 필수 필드 누락) 원본 JSON을 건드리지 않고 읽기 전용 안내 배너를 띄우며 `저장` 버튼을 비활성화한다(일부 블록만 잘라낸 채 PATCH해 서버 데이터를 유실시키는 행위 금지).
- **붙여넣기·외부 리소스 차단:** 클립보드 붙여넣기에서 `<img>`, `<style>`, `<script>`, `<iframe>`, `javascript:`/`data:`/`http(s):` 원격 이미지 자동 로드·삽입을 모두 차단하고 일반 텍스트만 반영한다.

---

## 5. 서버 API·권한·오류 매핑 표 (전수 열거)

서버 변경은 없으며 `NoteWorkspaceRoutes.kt`·`NoteDocService.kt`의 현행 계약을 그대로 사용한다.

| 동작 | 요청 계약 | 성공 응답 | 실패 상태 코드·`err.code` → 프론트 처리 |
| --- | --- | --- | --- |
| 블록 노트 생성 | `POST /api/v1/note-docs` `{ kind: "block", title, folderId }` (`전체`·`기본 노트북`이면 `null`, 지정 폴더면 UUID) | `201 { doc: NoteDocDetailDto }` (`rev = 1`, `body = {}`) → `note.html?doc=<id>`로 이동 | `400 INVALID_INPUT`: 제목 공백/길이 안내 · `403 NOTE_DOC_LIMIT_EXCEEDED`: `describeUploadError` 한도 문구 표시(FREE 30 / PRO 1000 / PRO+ 2000) · `404`: 사라진 폴더 → 목록 새로고침 후 기본 노트북 안내 · `401`: 로그인 안내. 제출 중 중복 클릭 차단 |
| 문서·폴더 열기 | `GET /api/v1/note-docs/{docId}` (`cache: 'no-store'`), `GET /api/v1/note-folders` | `200 { doc }`, `200 { folders }`. `doc.kind === 'block'`이면 `BlockEditor`, `'document'`이면 기존 자료 뷰어 | `401`: `notes.viewer.signIn` · `404` 또는 알 수 없는 `kind`: `notes.viewer.docMissing` + NOTES 복귀 링크 · 네트워크/5xx: 재조회 버튼 제공(빈 편집기로 열지 않음) |
| 본문 저장 (`rev` CAS) | `PATCH /api/v1/note-docs/{docId}` `{ body: v1Json, rev: baseRev }` (`title`·`folderId` 동시 전송 금지) | `200 { doc }` (`doc.rev === baseRev + 1`) → `baseBody`/`baseRev` 전진 | `409 NOTE_REV_CONFLICT` (`err.data.detail.rev`): 자동 재시도 즉시 중단 → §6.1 비교 모드 진입 · `413 NOTE_BODY_TOO_LARGE`: 본문 용량 초과 안내(전송 전 `TextEncoder().encode(JSON.stringify(body)).length > 1_048_576` 사전 차단 병행) · `404`: 문서 삭제됨 알림 + 초안 화면 유지(복사 가능)·저장 비활성 · 네트워크/5xx/손상 응답: §6.1 유실 복구 |
| 제목·폴더 변경 / 삭제 | `PATCH /api/v1/note-docs/{docId}` `{ title }` 또는 `{ folderId }`, `DELETE /api/v1/note-docs/{docId}` | `200 { doc }` (`rev` 불변 — 로컬 `draft`·`baseRev` 유지, 메타만 갱신), 삭제 `200 { ok: true }` → 캐시 정리 후 폴더 목록 복귀 | `400`/`404`/네트워크: `notes.viewer.writeFailed` 알림, 편집 중 본문 초안 그대로 유지 |
| 이미지 첨부 업로드·등록 | `NoteUploadDialog` (`targetDoc={doc}`, `imageOnly={true}`) → `POST /api/v1/note-docs/{docId}/files` (multipart 또는 JSON `drive`) | `201 { file }` 후 `onUploaded(fresh)` → **`doc.files`만 갱신**(로컬 `draft`·`baseRev` 덮어쓰기 금지) | 무료(`limits.noteFiles === false`)는 업로드 버튼 잠금 + PRO 안내(`notes.block.imagePro`). `403 TIER_UPGRADE_REQUIRED` / `NOTE_FILE_COUNT_EXCEEDED`(20개) / `413 NOTE_FILE_TOO_LARGE`(20MB) / `FILE_QUOTA_EXCEEDED` / `400 INVALID_NOTE_FILE` / Drive 취소·보상 삭제는 기존 `NoteUploadDialog` 처리 그대로 재사용 |
| 이미지 바이트 열기 | `fetchNoteFileBytes(uid, file, signal)` → `GET /api/v1/note-files/{fileId}/url` + Supabase/Drive 다운로드 | `ArrayBuffer` → `openImage` → `<canvas>` 드로잉(다운그레이드 무료 계정도 기존 첨부 열람 가능) | `NoteFileError('missing')`(404): 캐시 제거 + 해당 이미지 블록에만 누락 안내 · `'drive'`: Drive 재연결 링크(`settings.html#account`) · `'download'`/디코드 실패: 해당 블록만 재시도 버튼 표시(문서 편집·저장은 정상 유지) |

---

## 6. 저장 상태 기계 · `rev` 충돌 · 계정 격리 제어 흐름

### 6.1 비동기 저장·충돌·유실 응답 복구 의사코드 (핵심 제어 흐름)

```ts
// 상태: baseBody, baseRev, draftBlocks, editSeq(편집마다 +1), composing(IME), inFlight(boolean),
//       conflict: null | { serverBody: BlockDocV1 | 'unsupported'; serverRev: number }
async function saveBlockDoc(replaceServerRev?: number) {
  if (inFlight || mode === 'readonly' || composing) return;
  const targetRev = replaceServerRev ?? baseRev;
  if (replaceServerRev === undefined && !isDirty(baseBody, draftBlocks)) return;

  const encoded = encodeBody(draftBlocks); // 검증 실패 시 즉시 오류 표시·전송 차단
  if (new TextEncoder().encode(JSON.stringify(encoded)).byteLength > 1_048_576) {
    setSaveError('tooLarge'); return;
  }
  const sentSeq = editSeqRef.current;
  const myUid = uid;
  const myGen = sessionGenRef.current;
  const stillLive = () => mountedRef.current && auth.getUser()?.id === myUid && auth.getSessionGeneration() === myGen;

  setInFlight(true);
  try {
    const updated = await apiClient.noteWorkspace.updateNoteDoc(docId, { body: encoded, rev: targetRev });
    if (!stillLive()) return;
    if (!updated || updated.id !== docId || updated.kind !== 'block' || typeof updated.rev !== 'number') {
      throw new Error('CORRUPT_RESPONSE');
    }
    baseBodyRef.current = encoded;
    setBaseRev(updated.rev);
    setConflict(null);
    // D4-A 확정: 저장 200 확정 직후, 저장된 본문(encoded)과 현재 로컬 초안(draftBlocksRef.current)
    // 양쪽 모두에서 참조되지 않는 첨부만 안전하게 자동 삭제(전송 중 Undo로 복구된 파일 보호)
    await pruneUnusedAttachments(encoded, draftBlocksRef.current, myUid, myGen);
    // 전송 중 사용자가 추가 입력했으면(editSeqRef.current !== sentSeq) draftBlocks 유지 → dirty 유지
  } catch (err: any) {
    if (!stillLive()) return;
    if (err?.status === 409 || err?.code === 'NOTE_REV_CONFLICT') {
      // detail.rev 단독 재전송 금지 — 반드시 서버 최신 본문과 rev를 한 쌍으로 재조회
      const fresh = await apiClient.noteWorkspace.getNoteDoc(docId).catch(() => null);
      if (!stillLive()) return;
      if (!fresh) { setSaveError('reloadRequired'); return; }
      setConflict({ serverBody: decodeBody(fresh.body), serverRev: fresh.rev });
      return;
    }
    if (err?.status === 413 || err?.code === 'NOTE_BODY_TOO_LARGE') { setSaveError('tooLarge'); return; }
    if (err?.status === 404) { setSaveError('docDeleted'); return; }
    // 네트워크 끊김·5xx·응답 유실: 서버 반영 여부 미정이므로 재조회해 판별
    const probe = await apiClient.noteWorkspace.getNoteDoc(docId).catch(() => null);
    if (!stillLive()) return;
    if (!probe) { setSaveError('networkUncertain'); return; }
    if (deepEqualBody(probe.body, encoded)) {
      baseBodyRef.current = encoded; setBaseRev(probe.rev); setConflict(null); // 유실된 200 복구(후속 입력 보존)
    } else if (probe.rev === targetRev) {
      setSaveError('retryReady'); // 서버 미반영 확인 → 현재 rev로 재시도 가능
    } else {
      setConflict({ serverBody: decodeBody(probe.body), serverRev: probe.rev });
    }
  } finally {
    if (stillLive()) setInFlight(false);
  }
}
```

### 6.2 충돌 선택·이탈 방어·계정 전환·첨부 경합 규칙

1. **409 충돌 비교 해소 (수동 확인 원칙):**
   - `conflict !== null`이면 일반 `저장` 버튼을 잠그고 비교 패널(`role="region"`, 제목 포커스 이동)에 **내 편집 초안**(계속 편집 가능)과 **서버 저장본**(`rev = serverRev`, 읽기 전용 블록 미리보기)을 함께 표시한다.
   - `서버본으로 편집`: `window.confirm(t('notes.block.confirmAdoptServer'))` 확인 후 `serverBody`가 유효 v1이면 `draftBlocks`·`baseBody`를 `serverBody`로, `baseRev`를 `serverRev`로 맞추고 충돌을 닫는다(`serverBody === 'unsupported'`면 읽기 전용 전환).
   - `서버본을 내 편집으로 대체 저장`: `window.confirm(t('notes.block.confirmOverwriteServer', { rev: conflict.serverRev }))` 확인 후에만 `saveBlockDoc(conflict.serverRev)`를 호출한다. 그 사이 제3의 저장이 또 발생해 두 번째 `409`가 오면 다시 최신 서버본을 조회해 새 `serverRev`로 비교 상태를 갱신한다.
2. **한글 IME 조합 보호:** 텍스트·셀 입력에서 `onCompositionStart` ~ `onCompositionEnd` 동안 `composing = true`로 두어 조합 중 블록 재정렬·저장이 글자를 잘라먹지 않게 하고, 조합 종료 직후 최신 문자열을 반영한 뒤 저장 가능 상태로 전환한다.
3. **미저장 이탈 방어:** `hasUnsavedWork = isDirty || inFlight || conflict !== null`일 때:
   - `useNativeNavigationBlock(hasUnsavedWork)`(`nativeNavigation.ts:38`) 호출로 iOS 가장자리 스와이프 복귀를 잠근다.
   - 상단 `← {노트북}` 복귀 링크, `timestamp` 블록의 `▶ PLAYER` 링크, 문서 내 다른 페이지 이동 클릭 및 `beforeunload`에서 미저장 변경 경고를 띄우고 취소를 기본값으로 둔다.
4. **계정 전환·문서 전환·첨부 경합 격리:**
   - `DocViewer.tsx:40-48`과 동일하게 `uid`가 바뀌면 즉시 `/notes.html`로 이동하고 `key={uid + ':' + docId}`로 에디터 전체 상태(초안·비교본·undo 스택·이미지 캔버스)를 파기한다. 같은 `uid`의 로그아웃 후 재로그인도 `auth.getSessionGeneration()`으로 구분해 이전 세션의 지연 응답을 모두 폐기한다.
   - 이미지 선택 창에서 `NoteUploadDialog`로 새 이미지를 올려 `onUploaded(fresh)`가 호출될 때는 **`files` 목록만 `fresh.files`로 갱신**하고, `fresh.body`·`fresh.rev`로 로컬 `baseBody`·`baseRev`·`draftBlocks`를 덮어쓰지 않는다(업로드 중 다른 기기가 본문을 고쳤더라도 본문 저장 시점의 `409` 검사가 정확히 잡도록 보존).
   - **D4-A 미사용 첨부 정리(`pruneUnusedAttachments` 및 수동 정리):**
     - 편집 중 블록 `✕` 제거 시에는 즉시 `DELETE /note-files`를 호출하지 않는다(Undo 보호).
     - `PATCH` 저장 `200` 확정 직후, `encoded.blocks`와 현재 `draftBlocksRef.current` 양쪽의 `image` 블록 `fileId` 합집합에 포함되지 않는 `files` 항목만 `DELETE /api/v1/note-files/{fileId}` → `evictNoteFile(uid, fileId)`로 순차 삭제하고, 1건 이상 삭제되었으면 `auth.fetchMe()`로 사용량을 갱신한다(`409` 충돌·실패·읽기 전용·계정 전환 시에는 절대 호출하지 않는다). Drive 참조 첨부는 서버 DB 참조 행만 제거된다.
     - 자동 삭제 중 일부가 실패해도 본문 저장 성공(`rev` 전진)은 유지하고, 남게 된 미사용 파일에 대해 상태 줄에 `notes.block.cleanupPartial` 안내 + 1클릭 재정리 버튼(`notes.block.cleanupNow`)을 표시한다.
     - 이미지 첨부 선택/관리 창에서는 현재 `draftBlocks`에 미참조인 항목에 `미사용` 배지(`notes.block.imageUnused`)와 개별 `영구 삭제` 버튼(`notes.block.imageDelete`), 미사용 항목이 1개 이상이면 상단 `미사용 첨부 {n}개 정리` 버튼(`notes.block.cleanupUnused`)을 제공한다.
   - 이미지 블록 렌더링은 요청마다 `AbortController`를 두고, 파일 변경·블록 삭제·언마운트·계정 전환 시 진행 중 다운로드/디코드를 취소하며 생성된 `DocumentSurface`(`ImageBitmap`)의 `close()`를 호출한다. `file.docId === doc.id`이고 현재 `files` 배열에 존재하는 이미지 MIME만 로드하며, 본문 JSON 안에 적힌 타 문서 임의 UUID로는 `getNoteFileUrl`을 호출하지 않는다.

---

## 7. 구현 파일 · 시그니처 · 유지 계약 · 문구 · 배치 약속

### 7.1 파일 목록 (17개 — 목록 밖 파일 수정 금지)

| 경로 | 구분 | 역할 및 변경 범위 |
| --- | --- | --- |
| `package.json` | 수정 | D2 선정 에디터 패키지(1순위 Tiptap 계열) 정확 버전 추가 |
| `package-lock.json` | 수정 | 의존성 잠금 동기화 |
| `frontend/src/lib/blockNoteBody.mts` | 신규 | 블록 v1 타입, `decodeBody`, `encodeBody`, UTF-8 바이트 계산, 타임스탬프/프렛 검증 순수 함수 (`React`/`apiClient` 미참조 — Node 단위 테스트 직접 import) |
| `frontend/src/components/notes/BlockEditor.tsx` | 신규 | 블록 에디터 본체(도구 막대, 블록 9종 편집·이동·제거·undo, 이미지 첨부 선택·미사용 정리 모달, 저장 시 미사용 첨부 자동 삭제, `rev` 충돌 2열 비교, 이탈 보호) |
| `frontend/src/components/notes/BlockEditor.module.css` | 신규 | 에디터·블록·표 내부 스크롤·충돌 비교·반응형 스타일 (`tokens.css` 변수만, 안 1 `3px` 통일 채움, `12px+` 단계표 준수) |
| `frontend/src/components/notes/DocViewer.tsx` | 수정 | `getNoteDoc` 결과 `kind === 'block'`이면 `React.lazy` `BlockEditor` 렌더, `'document'`이면 기존 자료 뷰어 렌더(자료 전용 훅·effect는 `'document'` 하위 컴포넌트로 격리) |
| `frontend/src/components/notes/NoteUploadDialog.tsx` | 수정 | `imageOnly?: boolean` prop 추가(`true`면 `accept=".png,.jpg,.jpeg,.webp"` 및 PDF 파일 선택 시 `type` 오류로 사전 차단) |
| `frontend/src/lib/noteWorkspace.mts` | 수정 | `NoteKindFilter`에 `'block'` 추가 및 `workspaceItems`에서 `kind === 'block'` 필터 분기 추가, `NOTE_IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp'` 및 `checkUploadFiles` `imageOnly` 옵션 지원 |
| `frontend/src/pages/NotesPage.tsx` | 수정 | 상단 `.headActions`에 사각 보조 버튼 `#noteBlockAddBtn`(`＋ 블록 노트`, 무료 잠금 없음) 및 생성 대화상자 추가, `#noteUploadBtn`을 안 1 `3px` 채움 대표 주 행동(`data-primary-cta="true"`)으로 통일, `#noteKindFilter`에 `블록`(`data-kind="block"`) 버튼 추가 |
| `frontend/src/lib/i18n/ko.mts` | 수정 | §7.4 `notes.block.*` 신규 키 추가 및 `notes.ws.freeNote` 블록 노트 안내 반영 |
| `frontend/src/lib/i18n/en.mts` | 수정 | `ko.mts`와 동일한 키 집합 영문 번역 |
| `frontend/src/lib/i18n/ja.mts` | 수정 | `ko.mts`와 동일한 키 집합 일문 번역 |
| `test/nt3_block_body.test.js` | 신규 | `blockNoteBody.mts` v1 인코드·디코드·손상 보호·바이트 상한·타임스탬프 링크·운지 검증 단위 테스트 |
| `test/e2e/note-editor.spec.js` | 신규 | E1~E7 가짜 API E2E (생성·왕복·★E3 동시 저장 충돌/유실 복구·★E4 계정/문서/업로드 경합·첨부 수동/자동 정리·음악/이탈·XSS/CSP) |
| `test/e2e/layout/note-editor.spec.js` | 신규 | 4개 폭(390·768·1150·1280px) + 1280px 다크 `layoutSuite` 정렬·가로 넘침·안 1 대표 채움 1개 단언 |
| `test/e2e/layout/notes.spec.js` | 수정 | `NT2A-L1`(`:115-116`)의 대표 버튼 1개 단언을 안 1(`main [data-primary-cta="true"]` 1개 = `['noteUploadBtn']`, 동일 그룹 필/사각 혼용 0건)에 맞게 갱신 |
| `개발산출물/진행_NT_학습노트.md` | 수정 | 후보 실측 기록, 시니어 구현·표적 검증 증거, 주니어 4단계 인계 상태 기록 (4단계 완료 시 `개발산출물/결과/NT-3.md` 신규 작성) |

### 7.2 핵심 시그니처

```ts
// frontend/src/lib/blockNoteBody.mts
export type BlockItemV1 =
  | { type: 'paragraph' | 'heading' | 'callout'; text: string }
  | { type: 'toggle'; text: string; detail: string }
  | { type: 'check'; text: string; checked: boolean }
  | { type: 'table'; rows: string[][] }
  | { type: 'timestamp'; source: 'youtube' | 'tab'; target: string; sec: number; label?: string }
  | { type: 'chord'; label: string; notes: Array<{ s: number; f: number }> }
  | { type: 'image'; fileId: string; alt: string };

export interface BlockDocV1 {
  version: 1;
  blocks: BlockItemV1[];
}

export type DecodeBodyResult =
  | { ok: true; emptyInit: boolean; doc: BlockDocV1 }
  | { ok: false; reason: string };

export function decodeBody(raw: unknown): DecodeBodyResult;
export function encodeBody(blocks: ReadonlyArray<BlockItemV1>): BlockDocV1;
export function bodyUtf8Bytes(doc: BlockDocV1): number;
export function timestampPracticeHref(source: 'youtube' | 'tab', target: string, sec: number): string;

// frontend/src/components/notes/BlockEditor.tsx
export interface BlockEditorProps {
  uid: string;
  initialDoc: NoteDocDetailDto;
  folders: ReadonlyArray<NoteFolderDto>;
  me: MeProfile | null;
}
export function BlockEditor(props: BlockEditorProps): React.ReactElement;
```

### 7.3 유지해야 할 기존 DOM·셀렉터·정적 검사 계약

| 대상 파일 | 유지해야 할 기존 셀렉터·규칙 | 깨지면 실패하는 기존 테스트 |
| --- | --- | --- |
| `NotesPage.tsx` | 안 1 확정: `main [data-primary-cta="true"]`는 `#noteUploadBtn`(`3px` 채움) 단 1개만 유지하고 `#noteBlockAddBtn`·`#noteFolderAddBtn`은 `.ghostBtn`(`3px` 아웃라인)으로 통일(동일 그룹 필/사각 혼용 0건). 모든 버튼 텍스트 390/768/1280px 한 줄 유지 | `test/e2e/layout/notes.spec.js:115-116` (`NT2A-L1` 갱신), `:130-158` (`collectWrappedPills`) |
| `NotesPage.tsx` | `#keyGateBox`, `#keyGateMsg`, `#form`, `#url`, `#preview`, `#tags`, `#memo`, `#submit`, `#jobs`, `#notesList`, `#aiNoteBox`, `#noteFreeNotice`, `#noteFolders`, `#noteFolderChips`, `#noteKindFilter`, `#noteTagFilter` 및 `notesReqSeqRef`·`jobsReqSeqRef`·`filterTagRef` 시그니처 보존 | `test/r1_settings_notes.test.js:78-80,116-123`, `test/e2e/notes-workspace.spec.js` |
| `DocViewer.tsx` (`kind='document'`) | `#docViewer`, `#docBar`, `#docAddFile`, `#docTools`, `#docSaveStatus`, `#docStage`, `#docPaper[data-page]`, `#docPager`, `#docPageNumber` 무변경 | `test/e2e/note-viewer.spec.js`, `test/e2e/layout/note-viewer.spec.js` |
| `frontend/` 전체 | JSX `style={{` 0건, `dangerouslySetInnerHTML=` 0건, `localStorage` 키 `ulp:`/`sb-` 접두어만, 토큰 밖 색 0건, 곡률 3종 토큰만, 새 CSS 파일 글자 크기 `12px` 이상 단계값만 | `test/r1_settings_notes.test.js:111-112`, `test/security.test.js`, `test/design_rules.test.js` |

### 7.4 다국어 문구 키 전수 표 (`ko.mts` · `en.mts` · `ja.mts` 동일 키 추가)

| i18n 키 | 한국어(`ko.mts`) 값 | 용도 |
| --- | --- | --- |
| `notes.ws.freeNote` *(기존 키 갱신)* | `"무료 계정은 기본 노트북 하나에서 블록 노트와 AI 영상 노트를 쓸 수 있습니다. 노트북 나누기와 PDF·이미지 올리기는 PRO부터입니다."` | 무료 워크스페이스 안내 띠(`#noteFreeNotice`) |
| `notes.block.create` | `"＋ 블록 노트"` | 워크스페이스 상단 보조 버튼(`#noteBlockAddBtn`, 390px 한 줄 유지) |
| `notes.block.createTitle` | `"새 블록 노트"` | 블록 노트 생성 대화상자 제목 |
| `notes.block.titlePlaceholder` | `"예: Autumn Leaves 2마디 보이싱 정리"` | 생성 시 제목 입력 placeholder |
| `notes.block.insert` | `"＋ 블록 추가"` | 블록 추가 펼침/도구 제목 |
| `notes.block.insertGroup` | `"블록 추가 종류"` | 삽입 도구 그룹 `aria-label` |
| `notes.block.editorRegion` | `"{title} 편집 영역"` | 본문 편집 영역 `aria-label` |
| `notes.block.typeParagraph` | `"문단"` | 블록 타입 버튼·라벨 |
| `notes.block.typeHeading` | `"제목"` | 블록 타입 버튼·라벨 |
| `notes.block.typeCallout` | `"강조 메모"` | 블록 타입 버튼·라벨 |
| `notes.block.typeToggle` | `"접기"` | 블록 타입 버튼·라벨 |
| `notes.block.typeCheck` | `"체크 항목"` | 블록 타입 버튼·라벨 |
| `notes.block.typeTable` | `"표"` | 블록 타입 버튼·라벨 |
| `notes.block.typeTimestamp` | `"연습 시각"` | 블록 타입 버튼·라벨 |
| `notes.block.typeChord` | `"코드 운지"` | 블록 타입 버튼·라벨 |
| `notes.block.typeImage` | `"이미지"` | 블록 타입 버튼·라벨 |
| `notes.block.moveUp` | `"위로 이동"` | 블록 순서 이동 `aria-label` |
| `notes.block.moveDown` | `"아래로 이동"` | 블록 순서 이동 `aria-label` |
| `notes.block.removeBlock` | `"블록 제거"` | 블록 삭제 버튼 `aria-label` |
| `notes.block.undo` | `"실행 취소"` | 에디터 undo 버튼 |
| `notes.block.redo` | `"다시 실행"` | 에디터 redo 버튼 |
| `notes.block.save` | `"저장"` | 에디터 상단 유일 대표 필 버튼(`#blockSaveBtn`) |
| `notes.block.clean` | `"변경 없음"` | 미변경 상태 문구 |
| `notes.block.dirty` | `"저장할 변경 있음"` | 변경 있음 상태 문구 |
| `notes.block.saving` | `"저장 중…"` | PATCH 진행 중 상태 문구 |
| `notes.block.saved` | `"저장됨 · rev {rev}"` | 저장 완료 상태 문구 |
| `notes.block.readonlyBadge` | `"읽기 전용"` | 미지원 본문 상태 표시 |
| `notes.block.unsupported` | `"이 버전의 앱에서 편집할 수 없는 형식의 노트입니다. 원본 보호를 위해 저장이 잠겨 있습니다."` | 미지원 스키마 경고 배너 |
| `notes.block.placeholderParagraph` | `"연습 메모를 입력하세요…"` | 빈 문단 안내 |
| `notes.block.placeholderHeading` | `"소제목을 입력하세요"` | 제목 블록 안내 |
| `notes.block.placeholderCallout` | `"기억할 핵심 포인트를 적으세요"` | 강조 메모 안내 |
| `notes.block.placeholderToggleSummary` | `"접기 제목"` | 토글 요약 안내 |
| `notes.block.placeholderToggleDetail` | `"펼쳤을 때 보일 내용"` | 토글 본문 안내 |
| `notes.block.placeholderCheck` | `"연습할 항목"` | 체크 항목 안내 |
| `notes.block.tableAddRow` | `"＋행"` | 표 행 추가 |
| `notes.block.tableDelRow` | `"－행"` | 표 행 삭제 |
| `notes.block.tableAddCol` | `"＋열"` | 표 열 추가 |
| `notes.block.tableDelCol` | `"－열"` | 표 열 삭제 |
| `notes.block.tsSourceYoutube` | `"YouTube 영상"` | 타임스탬프 소스 선택 |
| `notes.block.tsSourceTab` | `"내 TAB 악보"` | 타임스탬프 소스 선택 |
| `notes.block.tsYoutubeInput` | `"YouTube 주소 또는 11자리 영상 ID"` | YouTube 대상 입력 라벨 |
| `notes.block.tsTabSelect` | `"보관함 TAB 악보 선택"` | TAB 곡 선택 라벨 |
| `notes.block.tsTabEmpty` | `"저장된 TAB 악보가 없습니다."` | TAB 곡 0개 안내 |
| `notes.block.tsTimeInput` | `"시작 시각 (분:초)"` | 시각 입력 라벨(`0:00` 형식) |
| `notes.block.tsLabelInput` | `"구간 메모 (선택)"` | 타임스탬프 설명 라벨 |
| `notes.block.tsInvalid` | `"올바른 대상과 시각(예: 0:42, 초는 00~59)을 입력하세요."` | 타임스탬프 검증 오류 |
| `notes.block.tsOpenPlayer` | `"▶ PLAYER에서 열기"` | PLAYER 이동 액션 |
| `notes.block.chordLabel` | `"코드 이름"` | 코드 다이어그램 이름 입력 |
| `notes.block.chordFretHint` | `"6현~1현 프렛 (빈칸=뮤트, 0=개방현, 0~24)"` | 코드 프렛 입력 도움말 |
| `notes.block.chordStringN` | `"{n}현"` | 각 현 입력 라벨 |
| `notes.block.chordInvalid` | `"코드 이름과 최소 1개 이상의 유효한 프렛(0~24)을 입력하세요."` | 코드 블록 검증 오류 |
| `notes.block.imagePickTitle` | `"이미지를 노트에 넣기"` | 이미지 첨부 선택 창 제목 |
| `notes.block.imageEmpty` | `"이 노트에 첨부된 이미지가 아직 없습니다."` | 첨부 이미지 0개 안내 |
| `notes.block.imageUploadNew` | `"＋ 새 이미지 올리기"` | `NoteUploadDialog`(`imageOnly`) 열기 버튼 |
| `notes.block.imageInsertSelected` | `"선택한 이미지 넣기"` | 선택한 `fileId`로 이미지 블록 삽입/변경 |
| `notes.block.imageChange` | `"이미지 바꾸기"` | 기존 이미지 블록의 대상 교체 |
| `notes.block.imageAlt` | `"대체 문구(설명)"` | 이미지 `alt` 입력 라벨 |
| `notes.block.imageUnused` | `"미사용"` | 본문 미참조 첨부 배지 |
| `notes.block.imageDelete` | `"영구 삭제"` | 첨부 관리 창 개별 파일 삭제 버튼 |
| `notes.block.confirmDeleteFile` | `"‘{name}’ 첨부 파일을 영구 삭제할까요? 저장공간에서 즉시 회수됩니다."` | 개별 영구 삭제 확인 |
| `notes.block.cleanupUnused` | `"미사용 첨부 {n}개 정리"` | 첨부 관리 창 일괄 정리 버튼 |
| `notes.block.cleanupPartial` | `"본문은 저장되었으나 미사용 이미지 {n}개 정리에 실패했습니다."` | 저장 후 자동 삭제 일부 실패 안내 |
| `notes.block.cleanupNow` | `"다시 정리"` | 실패한 미사용 첨부 재정리 버튼 |
| `notes.block.imagePro` | `"이미지 첨부는 PRO부터 쓸 수 있습니다."` | 무료 계정 이미지 업로드 안내 |
| `notes.block.imageFormats` | `"PNG · JPEG · WebP · 파일당 최대 20MB (Drive는 2GB)"` | `imageOnly` 업로드 형식 안내 |
| `notes.block.imageFileErrType` | `"PNG·JPEG·WebP 이미지 파일만 올릴 수 있습니다."` | `imageOnly`에서 PDF 등 선택 시 오류 |
| `notes.block.errTooLarge` | `"노트 본문이 1MB 한도를 넘었습니다. 내용을 줄인 뒤 다시 저장하세요."` | 413 `NOTE_BODY_TOO_LARGE` 안내 |
| `notes.block.errDocDeleted` | `"이 노트가 삭제되어 저장할 수 없습니다. 작성한 내용을 복사해 두세요."` | 저장 시 404 안내 |
| `notes.block.errNetworkUncertain` | `"네트워크 오류로 저장 여부를 확인하지 못했습니다. 다시 확인 후 저장하세요."` | 응답 유실 후 재조회 실패 안내 |
| `notes.block.errRetryReady` | `"저장되지 않았습니다. 다시 저장을 눌러 주세요."` | 유실 후 서버 미반영 확인 시 안내 |
| `notes.block.recheckServer` | `"서버 상태 다시 확인"` | 재조회 버튼 |
| `notes.block.conflictTitle` | `"다른 기기에서 먼저 저장했습니다"` | 409 비교 패널 제목 |
| `notes.block.conflictDesc` | `"자동 덮어쓰기를 멈추고 서버 최신 본문(rev {rev})을 불러왔습니다. 두 버전을 비교해 선택하세요."` | 409 비교 설명 |
| `notes.block.conflictMine` | `"내 편집 초안"` | 비교 왼쪽/위쪽 열 제목 |
| `notes.block.conflictServer` | `"서버에 저장된 본문 (rev {rev})"` | 비교 오른쪽/아래쪽 열 제목 |
| `notes.block.overwriteWithMine` | `"서버본을 내 편집으로 대체 저장"` | 내 편집으로 서버 `rev` 덮어쓰기 버튼 |
| `notes.block.adoptServer` | `"서버본으로 편집"` | 내 초안 폐기 후 서버본 채택 버튼 |
| `notes.block.confirmAdoptServer` | `"지금 작성 중인 내 편집 초안을 버리고 서버본으로 바꿀까요?"` | 서버본 채택 확인 |
| `notes.block.confirmOverwriteServer` | `"비교한 서버 버전(rev {rev})을 내 편집 내용으로 대체해 저장할까요?"` | 대체 저장 확인 |
| `notes.block.confirmLeaveDirty` | `"저장하지 않은 변경 사항이 있습니다. 저장하지 않고 이동할까요?"` | 미저장 이탈 확인 |

### 7.5 반응형 배치 약속 표 (`프론트_정렬규격.md` §1)

- **크기 · 형태 적용 대상 (D3 반응형 + 안 1 확정):** **가로**(모바일 `≤767px` 본문 위 펼침 1열 / 태블릿·데스크톱 `≥768px` 왼쪽 `208px` `sticky` 고정 삽입 도구 열 + 오른쪽 본문 `minmax(0, 1fr)` 2열 / 충돌 비교 961px+ `1fr 1fr` 2열, 960px 이하 1열), **세로**(모든 보조 버튼·블록 조작·입력창·체크 항목 높이 `44px` 이상, 유일 대표 채움 주 행동 `#blockSaveBtn` 높이 `48px`), **형태**(액션 그룹 내 모든 버튼 `--radius-block` 3px 통일, 대표 채움 1개 + 보조 아웃라인/텍스트 버튼, 필·사각 혼용 0건), **글자**(본문·입력 `16px`, 제목 블록·패널 제목 `18px`, 상단 문서 제목 `24px` Light `300`, 대표 채움 `17px` `700`, 계기판·메타 `12~14px`).

| 화면 상태 · 뷰포트 폭 | 열 구성 및 줄바꿈 규칙 | `data-align-group` 맞춤 약속 |
| --- | --- | --- |
| 상단 막대 (`#blockDocBar`, 전 폭) | 왼쪽(`← 노트북`, 제목, `⋯`)과 오른쪽(저장 상태, `↶`, `↷`, 대표 채움 `저장`) `flex-wrap: wrap` 배치. 390px에서는 두 줄 전환 허용, 버튼 글자 자체 줄바꿈 0건 | `editorHeaderLeft:center-y`, `editorHeaderRight:center-y` |
| 삽입 도구 (`#blockInsertTools`) | **모바일(`≤767px`, 390px):** 본문 위 `<details>` 펼침(A안), 내부 타입 버튼 9개 `flex-wrap: wrap`. **태블릿·데스크톱(`≥768px`, 768·1150·1280px):** 왼쪽 `208px` `position: sticky; top: 12px` 고정 세로 도구 열(B안, 스크롤 시에도 항상 접근 가능) | `editorWorkspace:top@768` (768px 이상에서 왼쪽 고정 도구 상자와 오른쪽 첫 블록 윗선 일치) |
| 편집 본문 (`#blockEditorContent`, 390·768·1150·1280) | 본문 블록 세로 1열 스택(`min-width: 0`). 페이지 전체 가로 스크롤(`G4`) **0건**. `table` 블록만 `.tableWrap { overflow-x: auto }` 내부 스크롤 | 각 블록 헤더의 타입 라벨과 우측 `↑`/`↓`/`✕` 버튼 줄 `blockItemHead:center-y` |
| `rev` 충돌 비교 (`#blockConflictPanel`) | 961px 이상: `내 편집 초안`과 `서버본` `1fr 1fr` 2열 같은 폭. 960px 이하: `내 편집 초안` 위 → `서버본` 아래 1열 | 961px 이상 두 비교 열 상단 맞춤 `conflictCols:top@961` |
| 로딩·비로그인·조회 실패·읽기 전용 | 로딩 `role="status"`, 비로그인 안내, 404/조회 실패 `role="alert"` + 재시도/복귀 링크, 미지원 버전 `role="alert"` + `저장` 비활성. 입력 준비 전 빈 본문 PATCH 0건 | — |

---

## 8. 테스트 명세 및 실행·인계 체크리스트

### 8.1 테스트 표 (`잡아야 할 버그` 1:1 매핑 — 생략 없음)

| ID | 위치 | 준비 · 실행 | 기대 결과 단언 | 잡아야 할 버그 |
| --- | --- | --- | --- | --- |
| **E1** 생성·필터·호환 | `note-editor.spec.js` | FREE(기본 폴더)·PRO(지정 폴더)에서 `#noteBlockAddBtn` 클릭 → 제목 입력 후 생성 더블클릭 → 에디터 진입 → NOTES 복귀 후 `블록`/`자료`/`AI 영상`/`전체` 필터 전환. 빈 `{}` 문서 열기만 수행 | `POST /note-docs` 1회(`kind:'block'`, `rev:1`), `note.html?doc=` 진입, 빈 `{}` 열기만으로 `PATCH` 0건. `자료` 필터엔 `document`만, `블록` 필터엔 `block`만, `전체`엔 모두 표시. 기존 AI `?id=`·자료 `?doc=` 정상 동작 | 생성 중복 POST, 빈 문서 자동 덮어쓰기, 기존 자료 필터 오염, 무료 계정에서 블록 생성이 막히는 버그 |
| **E2** v1 왕복·손상 보호·한도 | `nt3_block_body.test.js` & `note-editor.spec.js` | 9종 블록 전체 생성·편집·순서 `↑/↓`·삭제 `undo`·저장·재열기. `version: 2` 및 알 수 없는 `type`·깨진 `rows` JSON 주입. 한글·이모지 포함 UTF-8 `1,048,576`바이트 경계 및 `compositionstart` 상태 저장 시도 | 재열기 후 블록 순서·값 100% 일치. 미지원/손상 JSON은 읽기 전용 배너 + `저장` 비활성 + `PATCH` 0건. 1MB 초과 시 사전 차단(`PATCH` 0건) 및 서버 413 모두 오류 표시. IME 조합 중 잘린 텍스트 직렬화 없음 | 블록 순서/체크 상태 누락, 미래 버전 문서를 빈 문서로 덮어쓰는 데이터 파괴, `string.length`로만 계산해 한글 UTF-8 바이트 한도를 놓치는 버그 |
| **★E3** 동시 저장·`rev` 충돌·유실 복구 | `note-editor.spec.js` | ① `rev=2`에서 `PATCH` 응답을 보류한 채 본문에 추가 타이핑 후 `200(rev=3)` 해제. ② 다른 기기 수정으로 `409(detail:{rev:4})` 반환 → 비교 패널 확인 → `대체 저장` 시 또 제3의 변경으로 두 번째 `409(rev:5)` → 재비교 후 저장. ③ 서버는 반영(`rev=3`)됐으나 네트워크 오류로 응답 유실된 뒤 재조회 | ① `baseRev=3` 전진 + 추가 타이핑 초안 유지(`저장할 변경 있음`). ② 첫 409 직후 자동 재PATCH **0건**, `GET /note-docs/{id}` 재조회로 서버본 표시, 사용자 확인 후에만 `rev:4`→`rev:5` 전송. ③ 재조회 본문이 전송 스냅샷과 같으면 저장 완료 복구 | 전송 중 친 글자가 응답 수신 때 날아가는 버그, `detail.rev`만 꺼내 서버 본문 확인 없이 자동 덮어쓰는 버그, 응답 유실 시 불필요한 충돌 오판 |
| **★E4** 계정·문서·업로드 경합 격리 | `note-editor.spec.js` | ① 계정 A의 문서 조회·이미지 URL·`PATCH` 응답을 붙잡아 둔 상태에서 계정 B 전환(및 같은 uid 재로그인) 또는 다른 `docId`로 이동 후 A 응답 해제. ② 에디터에서 초안 수정 중 이미지 업로드(`onUploaded(fresh)`, `fresh`에 구형 `body`/다른 `rev` 포함) 완료 | ① 화면·캔버스·비교 패널에 A의 본문·이미지·재시도 요청 **0건**, `/notes.html` 안전 이동. ② 이미지 선택 목록(`files`)만 갱신되고 로컬 `draftBlocks`·`baseBody`·`baseRev`가 `fresh`로 덮어써지지 않음 | 계정 A 데이터가 B 화면에 섞이는 보안 사고, 첨부 업로드 직후 작성 중이던 본문 초안이나 `baseRev`가 유실되는 경합 |
| **E5** 이미지 첨부·소유권·정리 정책 | `note-editor.spec.js` | ① PRO에서 `imageOnly` 업로드(PDF 사전 차단, PNG 업로드 성공) → 이미지 블록 삽입 → Canvas 픽셀 렌더. ② 편집 중 블록 제거 시 즉시 `DELETE` 호출 수 확인 후 `Undo` 복구 확인. ③ 블록 제거 상태로 `저장`(200) 확정 시 미사용 첨부 자동 `DELETE /note-files/{id}` 호출 및 `/me` 갱신 확인(전송 중 `Undo`로 복구한 파일은 자동 삭제 제외, `409` 실패 시 자동 삭제 0건, 삭제 일부 실패 시 `다시 정리` 안내). ④ 첨부 관리 창 `미사용` 배지·개별 `영구 삭제`·일괄 정리 확인. ⑤ 무료 계정(업로드 잠금·기존 첨부 열람 허용), 파일 404, 타 문서 `fileId` 주입 | ① PDF 차단, PNG Canvas 렌더. ② 편집 중 제거 시 `DELETE /note-files` **0건** 및 Undo 복구 성공. ③ 저장 200 확정 직후 양쪽 미참조 첨부만 자동 `DELETE` 호출, 전송 중 복구 파일·충돌 시에는 `DELETE` **0건**. ④ 수동 삭제·일괄 정리 후 목록/용량 즉시 갱신. ⑤ 타 문서 `fileId`에 대해 `GET /note-files/{other}/url` **0건** | 편집 중 실수 삭제로 Undo 불가 버그, 저장 후 유령 첨부가 20개 슬롯·용량을 잠식하는 버그, 전송 중 복구한 이미지가 지워지는 경합, 타 문서 UUID 조회 경계 누락 |
| **E6** 음악 블록·미저장 이탈 보호 | `note-editor.spec.js` | ① YouTube URL(`0:00`, `0:42`) 및 보관함 TAB 곡(`include=tab` 조회 확인, `0:00`, `1:15`) 타임스탬프 블록 생성 → 링크 클릭하여 실제 `PracticePage` 진입 위치 검증. ② 잘못된 초(`1:75`)·프렛(`25`, 중복 현) 입력 검증. ③ `dirty` 상태에서 `← 노트북` 및 `PLAYER` 이동 클릭 → confirm 취소 후 유지 확인 | ① YouTube `0:00`은 `?v=<id>&t=0`, `0:42`는 `?v=<id>&t=42`, TAB은 `?song=<uuid>&t=<sec>`로 이동해 PLAYER 시작 시각 일치. ② 잘못된 입력 시 오류 안내 및 무효 블록 삽입 차단. ③ 취소 시 현재 에디터와 초안 그대로 유지, `window.__redoSwipeState.blocked === true` | `includeTab: true` 누락으로 TAB 곡 목록이 비는 버그, `0:00`에서 로컬 이전 재생 위치로 점프하는 버그, 미저장 이탈로 초안이 날아가는 버그 |
| **E7** XSS·외부 요청·CSP·4폭 레이아웃 | `note-editor.spec.js` & `layout/note-editor.spec.js` | `<img src="https://evil.example/x" onerror="alert(1)"><script>...</script><p style="color:red">글</p>` 붙여넣기, 표·이미지·충돌 화면 열기, 390·768·1150·1280px 라이트 + 1280px 다크 `layoutSuite` 실행 | 스크립트 실행 0건, 외부 요청 0건, `securitypolicyviolation` **0건**, 인라인 `style` 0건. 4개 폭 `G0~G8` 실패 0건, `main [data-primary-cta="true"]` = `['blockSaveBtn']` 1개(안 1 `3px` 통일, 필·사각 혼용 0건), 페이지 가로 스크롤 0건 | 붙여넣기 HTML/스타일 주입으로 인한 XSS·CSP 위반, 모바일 폭에서 표나 비교 패널이 화면 밖으로 넘치는 레이아웃 파손 |
| **E8** iOS WKWebView 실기기 키보드 | 수동/기기 검증 | §3.2의 3번 절차대로 `npm run build:app` 후 iPhone/iPad 실기기 WKWebView에서 긴 노트 하단 한글 조합·개행·도구 전환·회전·저장·재열기 실행 | 글자 누락/자모 분리 0건, 커서 가림 없음, 확대 고착 없음(`16px`), 저장·재열기 일치. 기기 미확보 시 미실행/보류로 명확히 분리 기록 | 데스크톱 Chromium에서만 통과하고 실제 iOS WebView에서 한글 받침이 씹히거나 키보드에 커서가 가려지는 버그 |

### 8.2 단계별 실행 및 인계 체크리스트

- [ ] **0단계 (시니어 — 후보 실측 및 핵심 구현):**
  - D1~D4 사용자 확정값 확인 후 `git switch main && git pull --ff-only && git switch -c feat/NT-3-block-editor`
  - §3.2 후보 패키지·번들 크기·CSP 위반 0건·기기 확보 여부를 `진행_NT_학습노트.md`에 먼저 기록
  - `test/e2e/layout/note-editor.spec.js`를 먼저 작성해 미구현 상태 실패(Red) 확인 → §7.1 파일 구현 → 로컬 실행 환경에서 직접 블록 작성·저장·충돌 비교·재열기 확인
  - 시니어 표적 검증: `node --test test/nt3_block_body.test.js test/design_rules.test.js test/security.test.js test/r1_settings_notes.test.js` 및 `npx playwright test test/e2e/note-editor.spec.js -g "E3|E4"` 통과 확인 후 작업 브랜치 커밋·push (PR 미생성, 주니어 4단계 인계)
- [ ] **4단계 (주니어 — 전체 회귀·4폭 스크린샷·PR/CI):**
  - `npm run build` (오류 0)
  - `npm test` (전체 통과)
  - PowerShell `$env:LAYOUT_SHOTS='1'; npx playwright test test/e2e/layout/note-editor.spec.js test/e2e/layout/notes.spec.js test/e2e/layout/note-viewer.spec.js` 실행 및 4폭+다크 Q1~Q9 검토 표 작성
  - `npm run test:e2e` 전체 실행(PR #76 스모크 분리 규칙에 따라 로컬 전체 E2E 결과 기록 또는 PR `full-e2e` 라벨 부착) 및 `.\gradlew.bat test` 회귀 확인
  - `개발산출물/결과/NT-3.md` 작성, `진행_NT_학습노트.md` 갱신, `main` 대상 PR 생성 및 최신 HEAD CI·리뷰 확인 후 사용자 머지 안내
