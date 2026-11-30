# NT 학습 노트 워크스페이스 진행

## 목표와 입력

- 목표: 기존 AI 영상 노트를 그대로 두고, 노트북(폴더) 안에서 ① AI 영상 노트 ② PDF/이미지 자료 노트(GoodNotes형 뷰어·가벼운 주석) ③ 직접 쓰는 블록 노트(Notion형 에디터)를 함께 관리한다(기능확장 D4).
- 근거 문서: [기능확장.md](../기능확장.md) §1 #5·#6, §3, §4.1~4.2, §5 2순위, §6 D4~D8 · [계획/상용_서비스_계획.md](../계획/상용_서비스_계획.md) §4 · [명세/TB-1](명세/TB-1_구현명세.md)(스토리지·한도 원형) · [.team_docs/rules/backend-kotlin.md](../.team_docs/rules/backend-kotlin.md)
- 선행: TB(악보 플레이어) 완료 — PR #71 머지(`65a3657`), 마감 정리 PR #72 머지(`8824cc4`). 기능확장 D1 "TB 완료 뒤 NT".
- 제외(대기능 전체): 노트 공유·커뮤니티 게시, AI PDF 요약(M2-5), 노트북 중첩, 텍스트 OCR. 폐기 기능 연동은 새 경로에 넣지 않는다.

## 기준 브랜치와 보존

- 명세 단계 브랜치: `docs/NT-1-spec`(base `main` `8824cc4`). 2026-11-26 착수 시 `main` 깨끗함, 열린 PR 0건, 활성 진행 파일 0건.
- 명세 단계는 문서만 만든다. 커밋·push·PR은 사용자 승인 뒤에 한다(이번 세션 미실행).

## Step 표

| Step | 입력 → 결과 | 완료 기준 | 담당 | 상태 | 권장 effort |
|---|---|---|---|---|---|
| NT-1 서버 계약·구현 | 기능확장 §3.2·§4·D4~D8, 명세/TB-1 → [명세/NT-1](명세/NT-1_구현명세.md) → [결과/NT-1](결과/NT-1.md) | 명세 §3 N1~N10 승인 → V16·노트북·자료/블록 노트·첨부(업로드·Drive 참조·주소·삭제 정리)·주석(`rev`)·티어 한도·`/me` 사용량 구현, 명세 §12 Kotlin 테스트, PR CI 통과 | [시니어 직접 구현] → 주니어 4단계 | **완료** — PR #73 머지(`3736831`, 2026-11-26) | high |
| NT-2a 워크스페이스·업로드 | [명세/NT-2](명세/NT-2_구현명세.md) §4·§6·§7.1·§8.1 + [시안](명세/NT-2_시안.html) → [결과/NT-2a](결과/NT-2a.md) | 노트북 목록(V1 B)·통합 그리드·AI 폼 접힘(V2 B)·노트북 CRUD·순서·자료 올리기(RE:DO·Drive, V7 A)·한도/무료 안내·AI 노트 이동, NT2A ★ 통과 → 전체 회귀·4폭 스크린샷·PR CI 통과 | [시니어 직접 구현] → 주니어 4단계 | **완료** · [PR #74](https://github.com/choise-hun/doloop/pull/74) 머지 `0165977`. Codex P2 수정 `5203281`, 최신 CI 5/5와 전체 회귀 기록은 결과 파일 참조. | high |
| NT-2b 뷰어·주석·캐시·CSP | 명세/NT-2 §5·§7.2·§8.2·§9 U1~U5 + NT-2a 결과 → [결과/NT-2b](결과/NT-2b.md) | `note.html?doc=` 뷰어(V3 A)·pdfjs/이미지 캔버스·한 쪽씩(V4 A)·주석(V5 A·V6 A 토큰)·`rev` 합치기·기기 캐시(V8 A)·CSP 위반 0, NT2B ★ 통과 → 전체 회귀·PR CI 통과 | [시니어 직접 구현] → 주니어 4단계 | **PR 검증 완료** · [PR #75](https://github.com/choise-hun/doloop/pull/75) (`0383663` CI 6/6 통과, Codex P1 해소) · 머지 대기 | high |
| NT-3 Notion형 블록 에디터 | NT-1·NT-2 → 에디터 선택(Tiptap vs BlockNote, iOS WebView 키보드 검증) → `명세/NT-3_구현명세.md` → `결과/NT-3.md` | 시안 확정 → 블록 에디터·음악 블록(타임스탬프→PLAYER, 코드 다이어그램)·이미지 블록(NT-1 첨부)·`rev` 충돌 처리 | 명세 때 판정 | 대기(NT-2b 머지 뒤) | high |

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
| 2026-11-26 | **확정** NT-2 시안 V1~V9 추천안 그대로: V1 B 왼쪽 노트북 목록, V2 B AI 폼 접힘 상자 유지(대표 필 `＋ 자료 올리기`), V3 A `note.html?doc=`(진입 페이지 무변경), V4 A 한 쪽씩, V5 A 펜·마우스=쓰기·손가락=이동(+`손가락으로 쓰기` 토글), V6 A 새 토큰 `--anno-*`·`--page-paper`, V7 A 올릴 때 저장 위치 선택, V8 A 캐시 계정별 20개·150MB, V9 NT-2a/2b 분할 | [명세/NT-2 §3](명세/NT-2_구현명세.md#3-사용자-결정-2026-11-26-확정--전부-추천안) · [시안](명세/NT-2_시안.html) |
| 2026-11-26 | **승인** NT-1 사용자 결정 N1~N10 추천안 그대로. 추가: N3·N4 한도는 관리자 계정에서 항상 해제(구현 = `role = owner` → `ownerLimits`). 내용: N1 새 테이블 `note_docs`, N2 무료 기본 노트북만, N3 15/30 평면, N4 30/1000/2000, N5 TAB과 합산 풀, N6 PDF·PNG·JPEG·WebP 20MB·노트당 20개, N7 Drive 참조 포함, N8 다운그레이드 데이터 유지, N9 `rev` 검사, N10 한 Step 커밋 3개 | [명세/NT-1 §3](명세/NT-1_구현명세.md#3-사용자-결정-승인-필요) |

## NT-1 확인·구현 기록 (2026-11-26 Mac Claude 시니어)

- U1 버킷 제한 Unset(50MB), U2 Cloud Run 512MiB·1vCPU·요청 32MB(2GiB까지 증설 가능), U3 운영 Postgres 17.11.0.003, U4 스케줄러 4개 ENABLED(일반 키 재시도 매분) — [명세 §13.1](명세/NT-1_구현명세.md#131-확인-결과-2026-11-26).
- 관리자 계정 확인 한계: 연결된 Supabase 계정에서 운영 프로젝트가 보이지 않아 사용자가 말한 관리자 이메일 계정의 `profiles.role`을 확인하지 못했다. 사용자가 SQL 편집기에서 `SELECT p.role FROM profiles p JOIN users u ON u.id = p.id WHERE u.email = '<관리자 이메일>';`로 `owner`인지 확인해야 한다(아니면 노트 한도가 적용된다).
- 구현: V16, `Tables.kt`, `TierService`(노트 한도·합산 `fileBytes`·`requireTabBytes` 합산), `ProfileService`(`/me` 사용량·계정 삭제 정리), `JsonInput.receiveJsonObjectLimited`, `NoteService.setFolder`·`folderId`, 새 `NoteFolderService`·`NoteDocService`·`NoteFileService`·`NoteFileValidator`·`NoteWorkspaceRoutes`, `NoteRoutes` 한 경로, `Main.kt` 배선. 명세와 다른 점은 [명세 §14](명세/NT-1_구현명세.md#14-구현-기록-2026-11-26-mac-claude-시니어-featnt-1-note-workspace).
- 표적 테스트: 새 27건(`NoteWorkspaceApiTest` 10·`NoteFileApiTest` 10 등) + 마이그레이션 테스트 통과, 영향 회귀 61건 통과. 전체 `./gradlew test`·PR·CI는 미실행(주니어 4단계).
- 운영 주의: 20MB 업로드는 서버 메모리에 통째로 올라간다. 512MiB에서 동시 업로드가 겹치면 부족할 수 있어 NT-2 출시 전 관찰 항목으로 둔다.

## 겪은 문제

- 기능확장.md §1·§3.2의 `Tables.kt` 줄 번호(`NotesTable` 171-191, `StorageTrashTable` 297-306)는 TB-1 뒤 밀렸다. 현재 `Tables.kt:181-201`, `:307-316`. NT 명세는 `main` `8824cc4` 기준 줄 번호를 쓴다.
- 기능확장 §3.2는 `notes` 테이블 확장(`video_id` nullable)을 적었지만, 코드 대조 결과 옛 앱·ZIP·태그 규칙 파급이 커서 새 테이블안(N1 A)을 추천으로 올렸다. 사용자 결정 전까지 둘 다 열려 있다.

## NT-2a 구현 기록 (2026-11-27 Mac Claude 시니어)

- 파일 18개(§7.1 15 + 사용자 승인 3: `lib/noteWorkspace.mts`, `layout/ui-polish.spec.js` DS24-N1·D1, `xss.spec.js` E10 한 줄). 명세와 다른 점·결정은 [명세/NT-2](명세/NT-2_구현명세.md) §11.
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
- 빌드 성공, 표적 Node 21/21, 관련 E2E 25/25. 명령과 검증 범위는 [결과/NT-2b §6](결과/NT-2b.md#6-시니어-3-p-수정-및-검증)에 기록했다.

## 다음 세션 시작 지시

- NT-2b PR #75(`0383663`) 최신 CI 6/6 통과 및 Codex P1 해소 확인 완료. 사용자 머지 대기 중.
- NT-3 명세 착수 조건: NT-2b PR #75의 실제 머지 확인 및 로컬 `main`의 안전한 동기화(`git pull --ff-only`) 뒤에 착수한다. (NT-3이 남아 있으므로 `진행_NT_학습노트.md`는 `완료/`로 이동하지 않는다.)
- Mac 함정: TB 머지 뒤 `node_modules`에 alphatab이 없으면 `vite build`가 `vite.config.ts` `tabAssets()`에서 ENOENT로 실패한다 → `npm ci`.
- `docs/NT-1-spec` 로컬 브랜치는 문서 초안만 있던 브랜치다. 지워도 된다.
