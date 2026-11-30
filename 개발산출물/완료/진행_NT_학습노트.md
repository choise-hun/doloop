# NT 학습 노트 워크스페이스 진행

## 목표와 입력

- 목표: 기존 AI 영상 노트를 그대로 두고, 노트북(폴더) 안에서 ① AI 영상 노트 ② PDF/이미지 자료 노트(GoodNotes형 뷰어·가벼운 주석) ③ 직접 쓰는 블록 노트(Notion형 에디터)를 함께 관리한다(기능확장 D4).
- 근거 문서: [기능확장.md](../../기능확장.md) §1 #5·#6, §3, §4.1~4.2, §5 2순위, §6 D4~D8 · [계획/상용_서비스_계획.md](../../계획/상용_서비스_계획.md) §4 · [명세/TB-1](../명세/TB-1_구현명세.md)(스토리지·한도 원형) · [.team_docs/rules/backend-kotlin.md](../../.team_docs/rules/backend-kotlin.md)
- 선행: TB(악보 플레이어) 완료 — PR #71 머지(`65a3657`), 마감 정리 PR #72 머지(`8824cc4`). 기능확장 D1 "TB 완료 뒤 NT".
- 제외(대기능 전체): 노트 공유·커뮤니티 게시, AI PDF 요약(M2-5), 노트북 중첩, 텍스트 OCR. 폐기 기능 연동은 새 경로에 넣지 않는다.

## 기준 브랜치와 보존

- 명세 단계 브랜치: `docs/NT-1-spec`(base `main` `8824cc4`). 2026-11-26 착수 시 `main` 깨끗함, 열린 PR 0건, 활성 진행 파일 0건.
- 명세 단계는 문서만 만든다. 커밋·push·PR은 사용자 승인 뒤에 한다(이번 세션 미실행).

## Step 표

| Step | 입력 → 결과 | 완료 기준 | 담당 | 상태 | 권장 effort |
|---|---|---|---|---|---|
| NT-1 서버 계약·구현 | 기능확장 §3.2·§4·D4~D8, 명세/TB-1 → [명세/NT-1](../명세/NT-1_구현명세.md) → [결과/NT-1](../결과/NT-1.md) | 명세 §3 N1~N10 승인 → V16·노트북·자료/블록 노트·첨부(업로드·Drive 참조·주소·삭제 정리)·주석(`rev`)·티어 한도·`/me` 사용량 구현, 명세 §12 Kotlin 테스트, PR CI 통과 | [시니어 직접 구현] → 주니어 4단계 | **완료** — PR #73 머지(`3736831`, 2026-11-26) | high |
| NT-2a 워크스페이스·업로드 | [명세/NT-2](../명세/NT-2_구현명세.md) §4·§6·§7.1·§8.1 + [시안](../명세/NT-2_시안.html) → [결과/NT-2a](../결과/NT-2a.md) | 노트북 목록(V1 B)·통합 그리드·AI 폼 접힘(V2 B)·노트북 CRUD·순서·자료 올리기(RE:DO·Drive, V7 A)·한도/무료 안내·AI 노트 이동, NT2A ★ 통과 → 전체 회귀·4폭 스크린샷·PR CI 통과 | [시니어 직접 구현] → 주니어 4단계 | **완료** · [PR #74](https://github.com/choise-hun/doloop/pull/74) 머지 `0165977`. Codex P2 수정 `5203281`, 최신 CI 5/5와 전체 회귀 기록은 결과 파일 참조. | high |
| NT-2b 뷰어·주석·캐시·CSP | 명세/NT-2 §5·§7.2·§8.2·§9 U1~U5 + NT-2a 결과 → [결과/NT-2b](../결과/NT-2b.md) | `note.html?doc=` 뷰어(V3 A)·pdfjs/이미지 캔버스·한 쪽씩(V4 A)·주석(V5 A·V6 A 토큰)·`rev` 합치기·기기 캐시(V8 A)·CSP 위반 0, NT2B ★ 통과 → 전체 회귀·PR CI 통과 | [시니어 직접 구현] → 주니어 4단계 | **완료** · [PR #75](https://github.com/choise-hun/doloop/pull/75) main 머지 `9d1775c` (2026-11-30 KST) | high |
| NT-3 Notion형 블록 에디터 | NT-1·NT-2 → 에디터 선택(Tiptap vs BlockNote, iOS WebView 키보드 검증) → `명세/NT-3_구현명세.md` → [결과/NT-3](../결과/NT-3.md) | 시안 확정 → 블록 에디터·음악 블록(타임스탬프→PLAYER, 코드 다이어그램)·이미지 블록(NT-1 첨부)·`rev` 충돌 처리 | [시니어 직접 구현] → 주니어 4단계 | **완료** · [PR #78](https://github.com/choise-hun/doloop/pull/78) `main` 머지(`f9708ca`, 2026-11-30 KST). 시니어 3-P `e23d178` CI 5/5 통과 + 후속 Data Router 전환(`ad42fac`, `popstate` 이탈 보호) 완료. 출시 전 확인(E8 iOS 실기기·실서버 통합·NT-1 관리자 role)은 [계획 §4](../../계획/상용_서비스_계획.md#4-유지보수외부-확인-대기-목록) 이월. | high |

- 대기능 NT는 **Step 4개(상한)**다: NT-1·NT-2a·NT-2b·NT-3. NT-2를 골디락스 상한(7 파일) 초과로 2a·2b로 나눴다(사용자 V9 승인, 2026-11-26). 더 나누지 않는다 — NT-3이 커지면 범위를 줄이거나 새 대기능으로 뺀다.

## 단계별 실행 명령과 확인 기준

### NT-1 (승인 뒤)

```bash
git switch main && git pull --ff-only
git switch -c feat/NT-1-note-workspace
# 구현은 명세 §11 커밋 3개 순서
./gradlew test --tests 'ulevelp.db.DatabaseMigrationAndIntegrityTest' --tests 'ulevelp.note.*'   # 시니어 표적(★)
./gradlew test                                                                                    # 주니어 4단계 전체 회귀
```

- 확인 기준: 명세 §12.1 표 전부 통과, `GET /notes` 응답 호환(NT1-L1), 합산 총량(NT1-U3), 보상 정리 3갈래(NT1-U5).
- Mac 함정: Kotlin 증분 캐시가 깨지면 `./gradlew --stop`, `rm -rf build/kotlin build/classes`, `-Pkotlin.incremental=false`(인수인계 메모).

## 결정 기록

| 날짜 | 결정 | 근거 |
|---|---|---|
| 2026-11-30 | **확정** NT-3 D1~D4 + D3 반응형 + UI 금지 규칙 안 1 + 첨부 정리 4단 정책: D1 4번째 Step 상한 예외(`[시니어 직접 구현] → 주니어 4단계`), D2 Tiptap 1순위 CSP·iOS WKWebView 실측, D3 **모바일(`≤767px`) A 본문 위 펼침 / 태블릿·데스크톱(`≥768px`) B 왼쪽 `208px` `sticky` 고정 도구 열**·수동 2열 충돌 비교 + **동일 액션 그룹 내 필·사각 버튼 혼용 금지(안 1: 3px 통일 + 대표 채움 1개 + 아웃라인/텍스트 위계, 규칙 파일 반영)**, D4 독립 v1 JSON·`블록` 필터·`imageOnly`·**편집 중 Undo 보호 + 첨부 창 미사용 개별/일괄 삭제 + `저장` 200 확정 시 양쪽 미참조 첨부 자동 삭제(실패 시 1클릭 재정리)** | [명세/NT-3 §2](../명세/NT-3_구현명세.md#2-사용자-결정-항목-2026-11-30-확정) · [시안](../명세/NT-3_시안.html) · [.team_docs/rules/frontend-design.md](../../.team_docs/rules/frontend-design.md) |
| 2026-11-26 | **확정** NT-2 시안 V1~V9 추천안 그대로: V1 B 왼쪽 노트북 목록, V2 B AI 폼 접힘 상자 유지(대표 필 `＋ 자료 올리기`), V3 A `note.html?doc=`(진입 페이지 무변경), V4 A 한 쪽씩, V5 A 펜·마우스=쓰기·손가락=이동(+`손가락으로 쓰기` 토글), V6 A 새 토큰 `--anno-*`·`--page-paper`, V7 A 올릴 때 저장 위치 선택, V8 A 캐시 계정별 20개·150MB, V9 NT-2a/2b 분할 | [명세/NT-2 §3](../명세/NT-2_구현명세.md#3-사용자-결정-2026-11-26-확정--전부-추천안) · [시안](../명세/NT-2_시안.html) |
| 2026-11-26 | **승인** NT-1 사용자 결정 N1~N10 추천안 그대로. 추가: N3·N4 한도는 관리자 계정에서 항상 해제(구현 = `role = owner` → `ownerLimits`). 내용: N1 새 테이블 `note_docs`, N2 무료 기본 노트북만, N3 15/30 평면, N4 30/1000/2000, N5 TAB과 합산 풀, N6 PDF·PNG·JPEG·WebP 20MB·노트당 20개, N7 Drive 참조 포함, N8 다운그레이드 데이터 유지, N9 `rev` 검사, N10 한 Step 커밋 3개 | [명세/NT-1 §3](../명세/NT-1_구현명세.md#3-사용자-결정-승인-필요) |

## NT-1 확인·구현 기록 (2026-11-26 Mac Claude 시니어)

- U1 버킷 제한 Unset(50MB), U2 Cloud Run 512MiB·1vCPU·요청 32MB(2GiB까지 증설 가능), U3 운영 Postgres 17.11.0.003, U4 스케줄러 4개 ENABLED(일반 키 재시도 매분) — [명세 §13.1](../명세/NT-1_구현명세.md#131-확인-결과-2026-11-26).
- 관리자 계정 확인 한계: 연결된 Supabase 계정에서 운영 프로젝트가 보이지 않아 사용자가 말한 관리자 이메일 계정의 `profiles.role`을 확인하지 못했다. 사용자가 SQL 편집기에서 `SELECT p.role FROM profiles p JOIN users u ON u.id = p.id WHERE u.email = '<관리자 이메일>';`로 `owner`인지 확인해야 한다(아니면 노트 한도가 적용된다).
- 구현: V16, `Tables.kt`, `TierService`(노트 한도·합산 `fileBytes`·`requireTabBytes` 합산), `ProfileService`(`/me` 사용량·계정 삭제 정리), `JsonInput.receiveJsonObjectLimited`, `NoteService.setFolder`·`folderId`, 새 `NoteFolderService`·`NoteDocService`·`NoteFileService`·`NoteFileValidator`·`NoteWorkspaceRoutes`, `NoteRoutes` 한 경로, `Main.kt` 배선. 명세와 다른 점은 [명세 §14](../명세/NT-1_구현명세.md#14-구현-기록-2026-11-26-mac-claude-시니어-featnt-1-note-workspace).
- 표적 테스트: 새 27건(`NoteWorkspaceApiTest` 10·`NoteFileApiTest` 10 등) + 마이그레이션 테스트 통과, 영향 회귀 61건 통과. 전체 `./gradlew test`·PR·CI는 미실행(주니어 4단계).
- 운영 주의: 20MB 업로드는 서버 메모리에 통째로 올라간다. 512MiB에서 동시 업로드가 겹치면 부족할 수 있어 NT-2 출시 전 관찰 항목으로 둔다.

## 겪은 문제

- 기능확장.md §1·§3.2의 `Tables.kt` 줄 번호(`NotesTable` 171-191, `StorageTrashTable` 297-306)는 TB-1 뒤 밀렸다. 현재 `Tables.kt:181-201`, `:307-316`. NT 명세는 `main` `8824cc4` 기준 줄 번호를 쓴다.
- 기능확장 §3.2는 `notes` 테이블 확장(`video_id` nullable)을 적었지만, 코드 대조 결과 옛 앱·ZIP·태그 규칙 파급이 커서 새 테이블안(N1 A)을 추천으로 올렸다. 사용자 결정 전까지 둘 다 열려 있다.

## NT-2a 구현 기록 (2026-11-27 Mac Claude 시니어)

- 파일 18개(§7.1 15 + 사용자 승인 3: `lib/noteWorkspace.mts`, `layout/ui-polish.spec.js` DS24-N1·D1, `xss.spec.js` E10 한 줄). 명세와 다른 점·결정은 [명세/NT-2](../명세/NT-2_구현명세.md) §11.
- 표적: `npm test` 555/555, 노트 관련 E2E 105/105(★ NT2A-L1·W1·U1·T1·R1 + W2). 전체 E2E·Gradle 회귀·4폭 Q1~Q9 표·PR·CI는 주니어.
- 브랜치: `docs/NT-2-spec`(`061b309`, NT-2 시안·명세 문서) 위에 `feat/NT-2a-note-workspace-ui`. PR은 `feat/NT-2a-note-workspace-ui` → `main` 하나로 연다(문서 커밋 포함). `docs/NT-2-spec` 브랜치는 따로 PR을 열지 않는다.

## NT-2b 시니어 구현 기록 (2026-11-30 Windows Codex)

- 착수 기준은 `main` 및 원격 `main` `0165977`(PR #74 머지)과 깨끗한 작업 트리다. 사용자 요청으로 시니어 핵심 구현·표적 검증·작업 브랜치 커밋 및 push를 수행한다. 전체 회귀·4폭 스크린샷·PR·CI는 주니어 4단계에 인계한다.
- U1: npm 최신 안정판 `pdfjs-dist@6.5.438`(Apache-2.0)을 고정했다. 공식 legacy 빌드의 Safari 하한은 18이다. Vite가 legacy 디스플레이 모듈을 번들링하고, legacy 워커는 `safari15` 구문으로 변환한다. iOS 15.x WKWebView 런타임 호환성은 실기기에서 확인해야 한다. [릴리스](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438) · [지원 브라우저](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions#which-browsersenvironments-are-supported)
- U2·U3: `useWasm: false`로 OpenJPEG·JBIG2 JavaScript 디코더를 배치했다. JPEG 2000 픽셀 렌더를 실측했다. PDF.js 6에는 옛 `isEvalSupported` 옵션이 없으며, 내장 스크립트 런타임 없이 캔버스를 그리고 `disableFontFace: true`를 적용한다. 현행 정책에서 NT2B-Z1 콘솔 및 `securitypolicyviolation` 모두 0건이다. WASM을 사용하는 ICC 색 변환은 비활성이다. [디코더 구현](https://github.com/mozilla/pdf.js/blob/v6.5.438/src/core/wasm_image.js) · [getDocument API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html)
- U4: Vite와 빌드 산출물의 모듈·디코더 `text/javascript`, CMap·표준 글꼴 `application/octet-stream`을 확인했다. Docker 이미지에 `dist/pdf`를 복사하고 앱 조립본 워커 SHA-256이 빌드 원본과 같은 것을 확인했다. 배포된 Ktor 및 실제 기기 동작은 미검증이다.
- 명세 §5.5의 빈 주석 삭제는 `rev`를 검사하는 빈 `PUT`으로 처리한다. 현재 서버 `DELETE`는 `rev` 없이 지우기 때문에 마지막 로컬 획 삭제와 다른 기기의 획 추가가 겹치면 서버 획이 유실될 수 있다. E2E에서 빈 PUT → 409 → 새 `rev`로 서버 획 보존을 검증했다. §8.2 NT2B-S1의 두 번째 409에서 자동 재시도를 멈추고 수동 재시도를 제공한다.
- 구현 파일의 추가 배선은 같은 노트 대상 `NoteUploadDialog`, Drive 다운로드 취소 신호, `server.js`와 `Dockerfile`의 `/pdf/` 제공이다. Kotlin, DB 및 HTTP API 계약은 그대로다.
- 검증: `npm run build` 성공(기존 Vite 대형 청크 경고와 PDF.js 별도 청크 경고). `node --test test/nt2b_annotations.test.js test/design_rules.test.js test/security.test.js test/nt2a_note_upload.test.js` 42/42. i18n 14/14는 Windows CRLF 체크아웃의 영향을 배제한 LF 임시 사본에서 실행했다.
- Playwright 빌드 산출물(Windows, Chromium Headless 134.0.6998.35, 격리 서버 포트 5319) 14/14. `test/e2e/note-viewer.spec.js` 10건(★ V1·Z1·P1·S1·C1 및 C2), L1 390·768 두 폭 자동 단언 2건, NT2A-U1 영향 회귀 2건. 390 배치 테스트는 이전 빌드에서 캔버스 부재로 실패 후 통과했다.

## NT-2b 3-P 핀포인트 수정 (2026-11-30 Windows Codex)

- 사용자 승인 범위는 뷰어 스타일 검사·P1 수정, 표적 검증, 기존 PR #75 브랜치 커밋·push, 최신 CI·리뷰 확인 또는 4단계 인계다. 기준은 `origin/feat/NT-2b-doc-viewer`의 `a709873`이다.
- 핀·메모와 문서 캔버스의 치수·좌표를 CSSOM으로 설정했다. 노트북 복귀 링크는 React Router로 연결했고, 뷰어를 떠난 뒤에도 기존 로그인 세션에서 주석 저장과 대기 중인 편집을 순서대로 처리한다.
- 빌드 성공, 표적 Node 21/21, 관련 E2E 25/25. 명령과 검증 범위는 [결과/NT-2b §6](../결과/NT-2b.md#6-시니어-3-p-수정-및-검증)에 기록했다.

## NT-3 명세와 다음 세션 입력 (2026-11-30)

- 선행 확인: [PR #75](https://github.com/choise-hun/doloop/pull/75)(NT-2b) `main` 머지(`9d1775c`, 2026-11-30 15:39:21 KST) 확인 및 이후 [PR #76](https://github.com/choise-hun/doloop/pull/76)(CI 스모크/전체 E2E 분리) 포함 `git pull --ff-only` 안전 동기화 완료(`HEAD = d233e1a`). 열린 PR 0건, 기존 미커밋 문서 보존.
- 검토 파일: [NT-3 구현명세](../명세/NT-3_구현명세.md) (§0 Pre-flight·P1~P13, §2 D1~D4, §3 후보 조사·관문, §4~§8 계약·테스트), [HTML 시안](../명세/NT-3_시안.html) (D3 A/B 배치·화면 ①~⑤·저장 상태·라이트/다크 전환). 명세 단계 가드레일에 따라 제품 코드·의존성·테스트 수정 및 빌드·테스트 실행은 하지 않았다.
- 협업 §1.2 판정: 예상 16파일(핵심 로직 5파일), 약 800~1,200줄(lockfile 제외), 독립 사용자 여정 1개. 파일(7)·줄(600~700) 상한을 넘지만 대기능 `NT`는 이미 4 Step(상한)이므로 하위 분할하지 않는다. 기존 `NotesPage`·`DocViewer`·`NoteUploadDialog` 셀렉터 공존, `rev` CAS 충돌 비교·응답 유실 복구, 계정/업로드 경합 격리, iOS WKWebView 한글 IME 검증이 결합되어 **[시니어 직접 구현] → 주니어 4단계**로 배정한다(상한 예외 승인 또는 별도 대기능 이관은 D1 사용자 결정).
- 후보 조사 요약: Tiptap(MIT, `injectCSS: false`로 런타임 `<style>` 주입 차단 가능, DS2 토큰·곡률 직접 제어)이 현행 무-`unsafe-inline` `SPA_CSP`와 정합해 1순위(D2 추천). BlockNote(MPL-2.0, Mantine/Floating UI 동적 인라인 `style`·테마 충돌 위험)는 2순위 예비. 실기기 iOS WKWebView 키보드·CSP 위반 0건 실측은 구현 착수 첫 관문(명세 §3.2)으로 수행한다.
- 확정 완료(2026-11-30): **D1=A · D2=A · D3=반응형(≤767px 모바일 A 본문 위 펼침 / ≥768px 태블릿·데스크톱 B 왼쪽 208px sticky 고정 도구 열) + 안 1(액션 그룹 3px 통일 채움, 필·사각 혼용 금지) · D4=A(① Undo 보호 + ② 첨부 창 미사용 개별/일괄 삭제 + ③ 저장 200 확정 시 양쪽 미참조 첨부 자동 삭제·실패 시 1클릭 재정리)**. 전역 금지 규칙은 `.team_docs/rules/frontend-design.md` · `CLAUDE.md` · `AGENTS.md` · `GEMINI.md`에 반영(중앙 `choise-hun/config` 저장소는 로컬 클론 부재로 추후 동기화 필요).
- 다음 단계(0단계 시니어 구현): `feat/NT-3-block-editor` 브랜치에서 후보(Tiptap) CSP·iOS WKWebView 실측 → 레이아웃 spec Red 확인 → 핵심 17파일 구현·로컬 확인 → 표적 검증(`nt3_block_body`·정적 규칙·`note-editor` `★E3·E4`) → 작업 브랜치 push(PR 미생성) 후 주니어 4단계(전체 회귀·`npm run test:e2e` 또는 `full-e2e` 라벨·4폭 Q1~Q9·`결과/NT-3.md`·PR/CI)로 인계.
- Git: 현재 승인 범위는 로컬 문서(`개발산출물/진행_NT_학습노트.md`, `개발산출물/명세/NT-3_구현명세.md`, `개발산출물/명세/NT-3_시안.html`) 작성·보존까지다. NT가 진행 중이므로 이 파일을 활성 위치에 유지한다.
- 환경 함정: ① Mac에서 `node_modules`에 alphatab이 없으면 `vite build`가 `vite.config.ts` `tabAssets()`에서 ENOENT로 실패한다 → `npm ci`. ② Windows에서 Playwright 브라우저 경로가 비어 있으면 `결과/NT-2b.md` §2 참고처럼 `PLAYWRIGHT_BROWSERS_PATH`를 확인한다. ③ `docs/NT-1-spec` 로컬 브랜치는 과거 초안 브랜치다.

## NT-3 시니어 구현 기록 (2026-11-30 Windows Claude 시니어)

- 기준: `main` `b127566`(PR #77 문서 머지 포함, `d233e1a` 이후 문서 1건만 추가 — 로컬 미커밋 인수인계 메모 수정은 원격 커밋과 내용이 같아 stash `NT-3 pre-sync memo`로 보존 후 ff-only). 브랜치 `feat/NT-3-block-editor`. 사용자 승인 범위: §3.2 실측 → 레이아웃 Red → 핵심 구현·로컬 조작 → 표적 검증 → 작업 브랜치 커밋·push(PR·전체 회귀는 주니어).

### §3.2 에디터 후보 실측(D2 Tiptap 1순위 — 채택, BlockNote 미평가)

1. **의존성·청크:** `@tiptap/core`·`@tiptap/react`·`@tiptap/pm`·`@tiptap/extension-document`·`-paragraph`·`-text` 모두 **3.35.1 고정(MIT)**. `@tiptap/react` peer는 `react ^17||^18||^19` — 현재 18.3.1과 경고 없음. `@tiptap/react`가 optional 의존성으로 `extension-bubble-menu`·`floating-menu`를 lockfile에 넣지만 import하지 않아 번들에 없다. `React.lazy` 지연 청크 `BlockEditor-*.js` **357.33 kB (gzip 111.11 kB)**, `BlockEditor-*.css` 11.17 kB(gzip 2.54 kB). 블록 노트를 열 때만 내려받는다. `npm audit`의 high 6건은 기존 `react-router`(`@remix-run/router`) 계열로 이번 변경과 무관.
2. **CSP 무위반:** `useEditor({ injectCSS: false })`로 Tiptap `<style data-tiptap-style>` 주입 0건(E7 단언). ProseMirror 필수 규칙(`.ProseMirror` 상대 위치·separator·hideselection)은 `BlockEditor.module.css`에 정적으로 옮겼다. ProseMirror는 `style.cssText`(CSSOM)만 쓰고 `style` 속성 파싱은 하지 않는다. 붙여넣기는 ProseMirror가 HTML을 해석하기 전에 `handleDOMEvents.paste`에서 `text/plain`만 넣어 원격 이미지·스크립트·인라인 style이 들어올 경로를 없앴다. 현행 `SPA_CSP` 무변경 프로덕션 빌드(로컬 `node server.js`)에서 붙여넣기·표·블록 추가·이미지 Canvas·충돌 비교 전 과정 **`securitypolicyviolation` 0건·콘솔 CSP 0건·외부 요청 0건**(E7, 로컬 조작 스크립트 390·1280).
3. **iOS WKWebView 키보드·한글 IME(E8): 미실행 — 실기기 미확보(Windows 세션).** 코드상 보호: 입력 칸 16px, 조합 중(`view.composing`·`compositionstart~end`) 초안 반영·저장 보류, 조합 끝에 한 번 반영. 시뮬레이터 결과도 없다. **Mac 실기기 세션(최저 iOS 15.x·최신 iPhone/iPad)에서 §3.2-3 절차 확인 필요 — 출시 전 관문(NT2B-M1과 같은 수준).**
4. **설계 결정:** 글 입력 칸만 Tiptap(문단 = 줄, 순수 텍스트)으로 두고 블록 목록·순서·undo(50단계, 같은 칸 1초 묶음)·저장은 React가 v1 JSON으로 관리한다(블록 단위 에디터 조합, 명세 §3.1 "데이터 모델 제어"). 한 문서 전체를 ProseMirror 스키마로 만들지 않아 v1 왕복이 결정적이다.

### 구현 범위와 명세와 다른 점

- 명세 §7.1 17개 중 `진행 파일`을 뺀 코드·테스트 15개 + **목록 밖 3개(구현에 필요)**: `frontend/src/pages/NotesPage.module.css`(안 1 `#noteUploadBtn` 3px 채움 `.primaryBtn`), `test/e2e/layout/ui-polish.spec.js`(DS24-N1이 `#noteUploadBtn` 필 곡률을 단언 — 안 1로 3px·`data-primary-cta` 단언으로 갱신), `test/e2e/support/note-editor.js`(두 spec 공용 가짜 API — spec 사이 export 금지 규칙).
- `DocViewer.tsx`: 문서를 한 번 읽어 `kind`로 나누는 `Viewer`와 기존 자료 뷰어 `DocumentViewer`로 분리(자료 전용 훅·effect 격리, P5). 조회 실패가 네트워크/5xx면 `다시 시도` 버튼(404·401은 기존 `docMissing`).
- **미저장 이탈 보호:** iOS 스와이프(`useNativeNavigationBlock`)·문서 안 링크 클릭(캡처 단계 confirm, `← 노트북`·`▶ PLAYER`·AppShell 메뉴)·`beforeunload` 연결. **브라우저 뒤로 가기(`popstate`)는 막지 못한다** — `BrowserRouter`(Data Router 아님)가 먼저 경로를 바꿔 에디터가 사라지므로, 막으려면 가짜 history 항목을 넣어야 하고 저장 뒤 뒤로 가기가 한 번 헛돈다. **결정(2026-11-30):** NT-3에서는 가짜 history 꼼수를 넣지 않고 `popstate` 제외 상태로 마감하며, [라우터 전환 후속 작업](진행_라우터_DataRouter전환.md)에서 `createBrowserRouter`와 `useBlocker`로 구현·검증했다.
- 저장 뒤 자동 정리 대상은 "전송 시점 첨부 목록" ∩ (저장본·현재 초안 미참조)로 좁혔다 — 저장 응답을 기다리는 사이 새로 올린 이미지를 지우지 않기 위해. 지우는 도중 실행 취소로 되살린 파일은 건너뛴다.
- 새 문구 키 `notes.block.*` 102개(명세 §7.4 전부 + 생성 버튼·오류·표 셀 라벨 등 보조 키), `notes.ws.freeNote` 갱신. 미사용 키 0(`I0-6`).
- 시안 대비: 삽입 도구 768+는 `<aside>`(항상 펼침), 767 이하는 `<details>`(삽입하면 접히고 새 블록에 포커스). 블록 머리 `blockHead<n>:center-y`는 블록마다 그룹 이름을 달리 했다(같은 이름이면 모든 블록이 한 줄 판정됨).

### 검증(시니어 표적, Windows · Chromium Headless · `PLAYWRIGHT_BROWSERS_PATH=$LOCALAPPDATA\ms-playwright`)

- 레이아웃 Red: 블록 분기 전 `DocViewer.tsx`(HEAD)로 빌드 → `layout/note-editor.spec.js` 2건 실패(블록 0개) 확인 후 구현.
- `npx tsc --noEmit` 0 오류 · `vite build` 성공.
- `node --test test/nt3_block_body.test.js test/design_rules.test.js test/security.test.js test/r1_settings_notes.test.js` **51/51**.
- `npx playwright test test/e2e/note-editor.spec.js -g "E3|E4"` **9/9(★E3 ①②③·E4 ①② 계정 전환·재로그인·문서 전환·업로드 경합)**. 같은 파일 전체 E1~E7 **20/20**, `layout/note-editor.spec.js` **13/13**(4폭 편집·충돌 + 1280 다크 + NT3-L1 4폭).
- 영향 회귀 1회: `note-viewer.spec.js`·`layout/note-viewer.spec.js`·`notes-workspace.spec.js` 25/25, `layout/notes.spec.js`·`ui-polish` NT2A-L1·DS24-N1·FT notes 37/37(첫 두 실행에서 `page.goto` 30초 시간 초과 1건 — 세 번째 실행 재현 안 됨, 환경 지연으로 기록), `nt2a`·`nt2b` Node 통과, `i18n.test.js`는 CRLF 체크아웃에서 `LA-1`만 실패(기존 파일 358곳) → LF 임시 사본 14/14.
- 로컬 직접 조작(로컬 `node server.js` 빌드 산출물 + 가짜 API, 390·1280): NOTES `＋ 블록 노트` → 노트북 선택 생성 → 한글 문단 2줄·제목·체크·강조·표·접기·YouTube 0:42 타임스탬프·G7 운지·PNG 업로드 이미지 9종 작성 → 저장(rev 2) → 새로고침 재열기 9블록 일치 → 다른 기기 409 → 비교 패널 → 대체 저장(rev 4). CSP·페이지 오류 0. 이 과정에서 **삽입 직후 포커스가 한 프레임 늦어 빠른 키 입력이 삽입 버튼을 다시 누르는 결함**을 발견해 동기 포커스로 고쳤고, 44px 흰 체크박스·작은 이미지 과대 확대를 다듬었다(22px 체크 + 44px 터치 영역, 캔버스 `max-height: 70vh`).
- **미실행(주니어 4단계):** `npm test` 전체, `npm run test:e2e` 전체 또는 PR `full-e2e` 라벨, `.\gradlew.bat test`, `LAYOUT_SHOTS=1` 4폭+다크 Q1~Q9 표, `결과/NT-3.md`, PR·CI·리뷰. **미실행(사람/실기기):** E8 iOS WKWebView 한글 IME, 실계정·실서버(`/api/v1`) 저장·첨부 삭제 통합 확인.

### 주니어 4단계 인계

```text
# Gemini (주니어) — NT-3 4단계 전체 회귀·4폭 스크린샷·PR/CI 마무리
.team_docs/프롬프트_템플릿_4단계.md §4대로 진행 파일 "NT-3 시니어 구현 기록"과 명세/NT-3 §8.2 4단계만 읽고 시작한다.
목표: feat/NT-3-block-editor의 시니어 구현을 전체 회귀·4폭 Q1~Q9로 검증하고 main PR을 CI 통과까지 올린다.
기준: 명세/NT-3 §7.5·§8.1, .team_docs/프론트_정렬규격.md, 결과 형식은 결과/NT-2b.md.
선행 조건: origin/feat/NT-3-block-editor 최신 pull, Windows면 PLAYWRIGHT_BROWSERS_PATH=$env:LOCALAPPDATA\ms-playwright, i18n LA-1은 LF 사본으로 확인.
범위: npm run build·npm test·npm run test:e2e(또는 PR full-e2e 라벨)·.\gradlew.bat test, LAYOUT_SHOTS=1 note-editor·notes·note-viewer 4폭+다크 Q1~Q9 표, 결과/NT-3.md 작성. 제품 코드 결함은 고치지 말고 시니어 3-P로 되돌린다.
완료 기준: 전체 회귀 통과 기록, 결과/NT-3.md, 진행 파일 NT-3 행 갱신, PR(base main) 최신 HEAD CI·리뷰 확인. 미해결: popstate 이탈 확인(명세 §6.2-3)·E8 iOS 실기기는 결과에 "미구현/미실행"으로 남긴다.
Git 처리: feat/NT-3-block-editor에 결과·진행 문서 커밋·push → main PR 생성(full-e2e 라벨) → gh pr checks --watch. 머지·배포 금지.
```
