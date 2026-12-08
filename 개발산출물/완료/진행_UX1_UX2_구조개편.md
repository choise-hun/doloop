# 진행 — UX1 구조 개편(내비·PLAYER·연습실·NOTES) + UX2 FEED·운영 모달

> **완료 2026-12-08** — 마지막 [PR #127](https://github.com/choise-hun/doloop/pull/127)

- 목표:
  1. [UIUX_전면재검토.md](../UIUX_전면재검토.md) §5~§7의 미착수 구조 개편(`UX1-1`~`UX2-2`)을 골디락스 단위와 사전 시안(`drawyourhtml`) → 화면 계약·명세 → 구현 → 시안 대조표(P2)·흐름 점검(F1~F5)·운영 확인(P7) 절차로 완결한다.
  2. 2026-12-07 운영 확인([결과/NF.md](../결과/NF.md) §사용자 지적 수정 사항 1~5번 및 병행 확인된 PLAYER 저장 버튼 혼선)을 빠짐없이 각 단계에 흡수하고, 재발 방지 전역 규칙 3건이 모든 화면 개편에 일관되게 적용되게 한다.
- 근거:
  - [UIUX_전면재검토.md](../UIUX_전면재검토.md) §1·§3·§4·§5·§6(D1~D7)·§7
  - [결과/NF.md](../결과/NF.md) §사용자 지적 수정 사항(1~5번)·§병행 확인된 기존 화면 결함(PLAYER `#saveBtn`·`#btnSavePreset`)
  - [완료/진행_UX0_기반정리.md](진행_UX0_기반정리.md) §UX0-1·§UX0-2 시니어 구현 기록(알려진 실패 `TAB_WRAP_KNOWN`·`share-dialog` G9a·`#saveBtn` 보류 메모)
  - [진행_TX_TAB폐기_NOTES형식.md](../진행_TX_TAB폐기_NOTES형식.md) §NF 통합 마감 기록
- 시작: 2026-12-07 / Windows / 시니어 (Gemini 임시 운용) — 전역 규칙 3건 반영 + 문제 정의·`file:line` 전제 고정·단계 배치·사용자 결정 항목 도출(제품/테스트 코드 변경 및 빌드·시안·명세 실행 없음)
- 담당·게이트 원칙:
  - 모든 화면·배치·문구·컨트롤 변경 Step은 `.team_docs/rules/ui-preview.md`에 따라 **HTML 시안(`drawyourhtml`) → 사용자 확정 → 화면 계약(`화면계약_<화면>.md`)·구현 명세(`<Step>_구현명세.md`) → 구현·로컬 앱 직접 조작 확인** 순서를 따른다.
  - 소단계(`UX1-1`, `UX1-2`, `UX1-3a`, `UX1-3b`, `UX2-1`, `UX2-2`)는 담당자가 구현·표적 검증·결과 기록 후 커밋 → 작업 브랜치(`step/<Step ID>`) push → `main` 대상 PR 생성/갱신까지 수행한다. 소단계 CI 종료 대기와 PR 머지는 사용자 담당이다.
  - 주니어 4단계 전체 회귀·`LAYOUT_SHOTS=1` 4폭+다크 캡처 정리·통합 마감은 대분류 **`UX-1` 마감**과 **`UX-2` 마감**에서 각각 1회 수행한다(`.team_docs/문서_운영.md` 최상단 공통 완료 규칙).
- 범위 밖:
  - TAB 악보 관련 기능(UX0-T 안 A 폐기 및 TX-1·TX-2로 제거 완료), AI PDF 요약(M2-5), 실시간 공동 편집(CRDT), 신규 유료 결제 연동(M4-2).

---

## 0. 설계 Pre-flight 5대 관문 및 선행 반영된 전역 규칙 3건

### 0.1 선행 반영 완료된 전역 규칙 3건 (2026-12-07, `.team_docs/` ↔ `~/config` 동기화 완료)

| # | 출처 (`결과/NF.md`) | 반영 규칙 문서 | 핵심 강제 기준 (이후 모든 시안·명세·리뷰 기준) |
| --- | --- | --- | --- |
| **GR-1** | 지적 1번 — 업로드 박스 안내 텍스트 과다 | `.team_docs/rules/frontend-design.md` §2 대화상자 표준 6항, `frontend-ux.md` §3-2·§6, `프론트_정렬규격.md` v2.1 Q12 | 헤더·카드·드롭존·모달 본문의 상시 보조 안내(`.meta`·`.hint` 등)는 **영역당 최대 1줄**만 허용. 형식 목록·용량/개수 한도 등 **2줄(조건 2개) 이상**은 반드시 기본 접힘(`<details>` 또는 `aria-expanded` 토글, `S-11`·`S-26`)으로 숨기고 상자 밖 요약 줄 중복 노출 금지 |
| **GR-2** | 지적 2번 — 파일 선택 취소 시 상위 모달 닫힘 | `.team_docs/rules/frontend-state.md` §7, `frontend-design.md` §2 대화상자 표준 5항, `frontend-ux.md` §6·§7, `testing-security.md` §1 | 모든 `<dialog onCancel>` 및 오버레이 닫기 핸들러 첫 줄에 **`if (e.target !== e.currentTarget) return;`** + `e.stopPropagation()` 필수 적용(`<input type="file">` 시스템 창 취소 시 버블링되는 `cancel` 이벤트 및 중첩 `<dialog>` Esc 전파 차단). 파일 입력·중첩 컨트롤 보유 모달은 `new Event('cancel', { bubbles: true })` 후 열림·입력 유지 회귀 테스트 의무화 |
| **GR-3** | 지적 4번 — 대형 사각 글자 버튼 과다 | `.team_docs/rules/frontend-design.md` §2 버튼 4단계 위계 3번·아이콘 대응표(`ArrowLeft` 추가), `frontend-ux.md` §3-2·§6, `프론트_정렬규격.md` v2.1 Q13 | 글자 라벨이 필수인 대표 행동 1개(`S-21`) 외 상단 막대·툴바·목록 행 조작(뒤로·저장·편집·삭제·설정·더 보기 등)은 **테두리 없는 `IconButton`을 최우선** 적용. 좌상단 복귀는 `[← 폴더명]` 사각 박스 대신 테두리 없는 `←`(`ArrowLeft`) 아이콘 표준화. 한 시야 내 `≥ 40px` 테두리/채움 글자 버튼은 대표 1개(최대 보조 포함 2개)로 억제 |

### 0.2 Pre-flight 5대 관문 (코드 원문 확인, `main` `20b1971`)

| 관문 | 확인 결과 및 근거 (`file:line`) |
| --- | --- |
| ① 격리·호환 | `UX-1`·`UX-2`는 기본적으로 프런트 IA·화면·상호작용 개편이며 기존 `/api/v1` 소유권 경계(`user_id = user.id`, 타인 404)와 앱 구분 테이블의 `app_id = 'ulevelp'` 격리, 레거시 `/api/*` 에러 포맷을 변경하지 않는다. `.md`→블록 노트 변환(NF 5번)도 기존 `POST /api/v1/note-docs`(`src/main/kotlin/ulevelp/routes/NoteWorkspaceRoutes.kt:144-158`, `NoteDocService.kt:145-162` — `kind='block'`, `body` UTF-8 1 MiB 상한, 무료 30개 허용)를 그대로 재사용하면 백엔드 스키마·라우트 변경이 0건이다. |
| ② 동시성·트랜잭션 | 프런트 비동기 요청은 `uid + auth.getSessionGeneration() + reqSeq` 캡처 및 `AbortController` 취소(`PracticePage.tsx:515-520`, `NotesPage.tsx:223-247`, `NoteUploadDialog.tsx:171-193`, `BlockEditor.tsx:153-155`, `OpsFolders.tsx:78,95-116`)를 유지한다. `BlockEditor`의 단일 `inFlight` `rev` CAS(`BlockEditor.tsx:352-393`)와 한글 IME `isComposing` 보류(`BlockEditor.tsx:1230-1240,1265`)는 UI 개편 중에도 보존해야 한다. |
| ③ 전제 실재성 | 아래 §2 단계별 문제 정의에 `AppShell.tsx`, `AppShell.module.css`, `IconButton.tsx`, `build-app-web.mjs`, `PracticePage.tsx`, `NotesPage.tsx`, `NoteFolderNav.tsx`, `NoteUploadDialog.tsx`, `BlockEditor.tsx`, `DocViewer.tsx`, `NoteTextPreview.tsx`, `CommunityPage.tsx`, `OpsFolders.tsx` 및 연관 테스트(`shell.spec.js`, `practice.spec.js`, `lb3-pinned.spec.js`, `note-editor.spec.js`, `cm_ui.test.js`, `app_web_bundle.test.js`)의 실제 줄 번호와 제약을 전수 대조해 기록했다. |
| ④ 작업 줄 충돌 | 열린 PR 0건(`gh pr list --state open` 확인). 로컬 `main`에 미커밋 문서 3건(`인수인계_메모.md`, `진행_TX_TAB폐기_NOTES형식.md`, `결과/NF.md`)이 존재하므로 작업 브랜치 분기·전환 시 절대 삭제하거나 덮어쓰지 않고 보존한다. |
| ⑤ 메뉴얼 게이트 | DB 스키마·백엔드 API 경로/응답 필드 변경은 **0건**이다(`U3-1` 확정: iOS 메모 앱형 마크다운 + 인라인 손글씨/형광펜 필기 구역은 `note_docs.body` `JsonObject` 내 벡터 스트로크로 저장해 무료 티어도 파일 스토리지 없이 가능하며, 사진 업로드는 기존 `NoteFileService` `requireNoteFiles`로 유료 티어만 허용). `IconButton.tsx` 아이콘 맵 확장(`DR-10`), `blockNoteBody.mts` 스키마 하위 호환 확장(`drawing` 블록·형광펜 서식), `AppShellProps` 슬롯/내비 키, 라우트 진입 페이지(`APP_ENTRY_PAGES` 11개 유지)는 각 Step 명세의 메뉴얼 표에서 확정한다. |

---

## 1. 골디락스 대기능·단계 배치 표 (`UX-1` 4 Step + `UX-2` 2 Step)

- **골디락스 분할 판정 (`.team_docs/협업_시니어주니어.md` §1.2):**
  - 기존 `UIUX_전면재검토.md` §7 초안의 `UX1-3`에 NF 운영 확인 수정 사항 5건(업로드 모달 접힘·버블링, NOTES 헤더 `UPLOAD` 단일화·사이드바 `+`·코드 진행 흡수, **iOS 메모 앱 기준 마크다운·인라인 필기·사진 첨부 에디터 전면 재설계**, 에디터 헤더 아이콘화, `.md` 노트 변환)이 모두 합쳐지면 예상 수정 파일이 16개 이상·diff 1,500줄 이상·독립 사용자 여정 2개(워크스페이스 탐색/업로드 vs 문서 편집기 작성 경험)가 되어 과대 뭉텅이 금지선을 넘는다.
  - 이에 따라 대기능 `UX-1` 안에서 **`UX1-3a`(NOTES 워크스페이스·`UPLOAD` 단일화·코드 진행 흡수·업로드 모달 정돈)**와 **`UX1-3b`(iOS 메모 앱 기준 노트 작성·편집기 재설계·헤더 아이콘화·`.md` 노트 변환)**로 분리해 `UX-1`을 **총 4 Step(상한 4개 준수, 가짜 대기능 분할 없음)**, `UX-2`를 **총 2 Step**으로 편성한다.
- **배정 판정:** 6개 소단계 모두 기존 화면의 핵심 DOM·셀렉터·레이아웃 spec(`shell.spec.js`, `practice.spec.js`, `notes.spec.js`, `note-editor.spec.js`, `community.spec.js`, `ops.spec.js`)을 직접 변경하고 기존 비동기 상태와 공존해야 하므로(§1.2 판정 질문 ①·②·③ 해당), **`[시니어 직접 구현·표적 검증·소단계 PR 게시]`**로 배정하고 각 대분류 끝에 **`[주니어 4단계 통합 마감]`**을 둔다.

| 대기능 | Step | 핵심 범위 (NF 수정 5건 + PLAYER 저장 정리 매핑) | 사전 시안 (`drawyourhtml`) | 담당 | 입력 → 산출물 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| **UX-1 구조** (4 Step) | **UX1-1** | **전역 내비 4개 통합**(`▶ PLAYER · TRAILS · FEED · NOTES`, 로고=홈, 하단 탭 4칸 아이콘+1줄 라벨, `UX01-T1` 꺾임 3건 해소, `IconButton` 대응표 확장) **+ PLAYER 저장·프리셋 한 줄 정리**(`#saveBtn`·`#btnSavePreset`·`.presetActionRow` 통합 및 구간 미지정 피드백) | **[브라우저 전체 화면 시안 3종](../명세/UX1-1_시안.html)** (원본 비교 포함) | 시니어 소단계 PR | §2.1 + `U1-1`~`U1-4` → `명세/UX1-1_시안.html` · `명세/화면계약_내비_PLAYER.md` · `명세/UX1-1_구현명세.md` → `결과/UX1-1.md` | 수정 C3 구현·표적 검증 완료 · [PR #118](https://github.com/choise-hun/doloop/pull/118) `main` 머지 |
| | **UX1-2** | **악기 연습실(`LEARN` → `PLAYER` 안 진입)** (`[기본기 연습]` / `[중급자 이상]` 2진입 → 즉시 지판, 성질·5도권 자동 순환, 세부 파라미터 톱니 설정 모달 분리, 지판 아래 중복 칩 제거) | [로컬 HTML 검토안](../명세/UX1-2_시안.html) | 시니어 소단계 PR | §2.2 + `U2-1`~`U2-2` 확정 → `명세/화면계약_악기연습실.md` · `명세/UX1-2_구현명세.md` → `결과/UX1-2.md` | 구현·검증 완료 · [PR #119](https://github.com/choise-hun/doloop/pull/119) `main` 머지 |
| | **UX1-3a** | **NOTES 워크스페이스 개편 + 코드 진행(`CHORDS`) 흡수 + NF 수정 ①·②** (`UPLOAD` 단일 필 메뉴·사이드바 `노트북 +` 아이콘·AI 패널/실패 박스 모달/배지화·코드 진행 사이드바 통합, `NoteUploadDialog` 안내 3줄 `지원 형식 보기` 접힘 통합, 전체 `<dialog onCancel>` 하위 `cancel` 버블링 차단 + 회귀 E2E) | **필요** (NOTES 워크스페이스·`UPLOAD` 메뉴·업로드 모달 접힘) | 시니어 소단계 PR | §2.3 + `U3-2`·`U3-4` 확정 → `명세/화면계약_NOTES워크스페이스.md` · `명세/UX1-3a_구현명세.md` → [결과/UX1-3a.md](../결과/UX1-3a.md) | 구현·검증 완료 · [PR #120](https://github.com/choise-hun/doloop/pull/120) `main` 머지 |
| | **UX1-3b** | **노트 작성·편집 경험 재설계(iOS 기본 메모 앱 단일 레퍼런스) + NF 수정 ③·④·⑤** (블록 카드 테두리·상시 헤더 제거 → 마크다운 기반 연속 메모 + 인라인 손글씨/형광펜 필기 구역 & 사진 업로드 공존[무료 티어는 사진 업로드 차단], 에디터/뷰어 좌상단 `←`·우상단 `저장` 테두리 없는 아이콘화, `.md`·`.txt` 편집 가능 노트 가져오기) | **필요** (iOS 메모 앱 레퍼런스 뼈대 표: 마크다운 연속 텍스트 + 별도 인라인 필기 캔버스/형광펜 + 사진 첨부·무료 잠금 + `.md` 변환) | 시니어 소단계 PR → **UX-1 주니어 4단계 통합 마감** | §2.4 + `U3-1`(확정)·`U3-3`·`U3-5` → `명세/화면계약_노트편집기.md` · `명세/UX1-3b_구현명세.md` → `결과/UX1-3b.md` · `결과/UX-1.md` | [PR #121](https://github.com/choise-hun/doloop/pull/121) `main` 머지 · **UX-1 통합 마감 완료** ([결과/UX-1.md](../결과/UX-1.md)) |
| **UX-2 FEED** (2 Step) | **UX2-1** | **FEED(`CommunityPage`) 확정 시안 복원 + Spotify 셸** (상단 검색 필 → `모두`·`LOGS` 필 칩 → 패턴 표지 큐레이션 선반·이달의 곡/담기 Top 5 순위 카드, `모두 표시` 제거, FEED 선반 좌측 색 띠 제거, 전 레일 `<` `>` 글래스 버튼, 최근 기록 카드 동일 크기, `84일 집계`·`내 공유 폴더` 프로필 이동, `#episodeShareDialog` X 닫기 전환으로 `G9a` `known` 해소) | [확정 HTML 시안](../명세/UX2-1_시안.html) | 시니어 소단계 PR | §2.5 + `U4-1` A 확정 → `명세/UX2-1_시안.html` · `명세/화면계약_FEED.md` · `명세/UX2-1_구현명세.md` → `결과/UX2-1.md` | 구현·검증 완료 · [PR #124](https://github.com/choise-hun/doloop/pull/124) `main` 머지 |
| | **UX2-2** | **운영자 큐레이션 목록·편집 모달 전환** (`OpsFolders.tsx` 하단 인라인 펼침 제거 → `+ 새로 만들기`·연필 아이콘 모달/시트, 머리 공개 스위치+X, 본문 `정보 / 곡 n/50 / 곡 모으기 + ⚙ 검증 채널`, 푸터 좌측 빨간 `삭제` + 우측 채움 `저장`) | [확정 HTML 시안](../명세/UX2-2_시안.html) | 시니어 소단계 PR → **UX-2 주니어 4단계 통합 마감** | §2.6 + `U5-1`~`U5-3` 확정 → `명세/UX2-2_시안.html` · `명세/화면계약_운영큐레이션.md` · `명세/UX2-2_구현명세.md` → `결과/UX2-2.md` · `결과/UX-2.md` | 구현·검증 완료 · [PR #125](https://github.com/choise-hun/doloop/pull/125) `main` 머지 · **UX-2 통합 마감 완료** ([결과/UX-2.md](../결과/UX-2.md)) |

---

## 2. 단계별 문제 구체화 및 코드 전제·함정 지도 (`file:line`)

하위·후속 세션이 시안·명세·구현 중 기존 계약을 깨뜨리거나 같은 확인 질문을 반복하지 않도록, 현재 코드에서 직접 확인한 원인과 제약 경계를 고정한다.

### 2.1 `UX1-1` — 전역 내비 4개 통합 + PLAYER 저장 버튼(`#saveBtn`·`#btnSavePreset`) 정리

1. **전역 내비게이션 (`AppShell.tsx`, `AppShell.module.css`, `IconButton.tsx`):**
   - **현상·원인:** `MAIN_NAV`가 6개(`AppShell.tsx:17-24` `play · learn · trails · community · chords · notes`)이고 좌측 브랜드 링크에 `⌂ HOME` 글자(`AppShell.tsx:134`)가 붙어 있어, 모바일 `≤820px` 하단 탭 바(`AppShell.module.css:294-327`) 390px(칸당 62px)·360px(칸당 57px)에서 `PLAYER`·`COMMUNITY`·`CHORDS`가 2줄로 꺾인다(`test/e2e/layout/shell.spec.js:59-64` `TAB_WRAP_KNOWN` 3건).
   - **목표 구조:**
     - 상단 좌측: `BrandLogo` 단독 클릭 = 홈(`./`, `HOME` 텍스트 제거, `aria-label="RE:DO 홈"` 등 읽기 이름 보장).
     - 주 메뉴 4개 고정: `▶ PLAYER`(`practice.html`) · `TRAILS`(`log.html`) · `FEED`(`community.html`) · `NOTES`(`notes.html`).
     - 모바일(`≤820px`) 하단 탭 바 4칸: 아이콘 위 + 짧은 1줄 라벨(`white-space: nowrap`), 시각 중심 세로 정렬, `shell.spec.js` `TAB_WRAP_KNOWN`을 빈 배열 `[]`로 비워 `UX01-T1` 390·360px 완전 통과.
   - **반드시 지켜야 할 하위 호환·가드레일 (함정 방지):**
     - **앱 번들 진입 파일 11개 유지 (`test/app_web_bundle.test.js` B1):** `scripts/build-app-web.mjs:9-13` `APP_ENTRY_PAGES`·`server.js` `SPA_PAGES`·`src/main/kotlin/ulevelp/Main.kt` `SPA_ENTRY_PAGES`·`frontend/src/App.tsx:41-54`의 `chords.html`·`progressions.html` 라우트는 **삭제하지 않는다**(딥링크·홈 위젯 링크·Capacitor 로컬 페이지 호환).
     - **과도기 고아 화면 방지 (`UX1-1` 단독 머지 시점):** 메뉴에서 `LEARN`·`CHORDS`를 빼는 즉시 `PLAYER` 화면 안에 `악기 연습실 →`(`chords.html`) 보조 진입점을, `NOTES` 사이드바(`NoteFolderNav.tsx:54` 아래)에 `코드 진행 →`(`progressions.html`) 진입 링크를 함께 두어 `UX1-2`·`UX1-3a` 머지 전에도 두 기능에 1클릭 도달 가능하게 한다.
     - **`activeNav` 상위 매핑:** `AppShell.tsx:13`의 `ActiveNavKey` 유니온 타입은 기존 호출부(`ChordsPage` `activeNav="learn"`, `ProgressionsPage` `activeNav="chords"`)가 깨지지 않도록 유지하되, `AppShell` 렌더 시 `'learn' → 'play'`, `'chords' → 'notes'`로 정규화해 상위 탭 `aria-current="page"`를 표시한다(`shell.spec.js:85-90` `W1-4` 단언 `'LEARN'` → `'PLAYER'` 갱신).
     - **정적 테스트·번역 키 정합성:** `test/cm_ui.test.js:33`이 `AppShell.tsx` 내 `"labelKey: 'nav.community'"` 문자열을 단언하므로 키 이름 `'nav.community'`는 유지하고 ko/en/ja 값만 `'FEED'`로 변경한다. 사용처가 사라지는 `'nav.home'`·`'nav.learn'`·`'nav.chords'`는 전체 소스 참조 0건을 확인한 뒤 3개 언어 사전에서 함께 제거해야 `I0-6`(미사용 i18n 키 금지)가 깨지지 않는다.
     - **아이콘 단일 출처 (`DR-10`):** 하단 탭 아이콘·상단 설정 톱니·좌상단 뒤로가기(`ArrowLeft`) 등 새로 쓰는 `lucide-react` 아이콘은 반드시 `frontend/src/components/common/IconButton.tsx` 한 곳에서만 named import하고 `.team_docs/rules/frontend-design.md` §2 대응표와 1:1로 맞춘다.

2. **PLAYER 저장 버튼(`#saveBtn`·`#btnSavePreset`) 배치·동작 혼선 정리 (`PracticePage.tsx`):**
   - **현상·원인 (`file:line` 실측):**
     - 내 보관함에 이미 등록된 곡(`song !== null`)은 일시정지 1.5초(`PracticePage.tsx:758`), 배속·구간 변경 4초(`:488-493`), 재생 중 30초(`:1872-1876`), 곡 전환(`:829`), 탭 숨김/이탈 `keepalive`(`:1880,1884`)에서 **이미 자동 저장(`saveProgressNow('auto')`)** 된다(비로그인도 `persistLocalSnapshot()`이 `localStorage`에 즉시 저장).
     - 그럼에도 구간 반복 줄(`.ppLoopRow`, `:3213-3278`) 맨 왼쪽에 수동 진행 저장 버튼 `#saveBtn`(`저장`)이 남아 있고, 구간 프리셋 저장 아이콘 `#btnSavePreset`(`:3294-3301`)은 다음 줄 `.presetActionRow`(`#presetSection`, `:3279-3303`) 왼쪽에 단독 배치되어 줄을 낭비하며, 구간 미지정(`pointA == null || pointB == null`) 시 네이티브 `disabled`로 막혀 클릭해도 왜 안 눌리는지 아무 안내가 없다.
   - **절대 깨뜨리면 안 되는 숨은 계약 (`lb3-pinned.spec.js:306, 370`):**
     - 로그인 사용자가 **내 보관함에 아직 없는 영상**(`apiClient.isLoggedIn() && videoId && !song` — 대표 사례: LB-3 참조 폴더 `#refSongList`의 `'읽기 전용'` 곡을 클릭해 재생하거나 외부 `?v=` 링크로 진입)을 열었을 때는 `PracticePage.tsx:532` `if (!cur.song && reason !== 'manual') return;` 가드가 자동 곡 생성을 막고, 기존 `#saveBtn`이 `'곡 추가'`(`practice.btnAddSong`, `:2095`)로 바뀌어 명시적 클릭 시에만 `ensureAccountSong()`(`POST /api/v1/songs`)을 호출한다. `lb3-pinned.spec.js:306-308, 370-371`이 참조 곡 클릭 직후 `calls.postSongs === 0`과 `'곡 추가'` 버튼 노출을 직접 단언한다!
   - **정리 설계 (결정 `U1-2`·`U1-3`과 연결):**
     - `song !== null`(내 보관함 곡) 및 비로그인 상태에서는 수동 진행 `저장` 버튼을 제거하고, **`.ppLoopRow` 한 줄**에 `[#presetSelect 프리셋 선택 ▾] + [프리셋 아이콘(#btnSavePreset 또는 선택 시 #btnUpdatePreset · #btnDeletePreset)] + [#btnWaitTimer 대기] + [#clearBtn ✕]`를 나란히 배치하며 아래 `.presetActionRow` 별도 줄을 제거한다(`KeyS` 수동 저장 단축키 `:1915`는 유지).
     - `loggedIn && videoId && !song`(미보관/참조 곡 읽기 전용 재생) 상태에서는 자동 `POST /songs`를 절대 호출하지 않고, 명시적 **`+ 곡 추가`** 버튼(`id="saveBtn"` 유지 또는 전용 버튼 — `lb3-pinned.spec.js` 및 `practice.spec.js:457,764,1240` 단언 정합)만 노출한다.
     - 구간 미지정(`pointA == null || pointB == null`) 또는 미보관/비로그인 상태에서 프리셋 저장 아이콘을 누르면 무반응 `disabled` 대신 `aria-disabled="true"`(또는 클릭 시 `#syncMsg`/상태 안내에 `"A·B 반복 구간을 먼저 지정해 주세요"` 등 즉시 피드백)로 원인을 알려 준다(`U1-3`).

### 2.2 `UX1-2` — 악기 연습실(`LEARN` → `PLAYER` 안 진입 · 실행/설정 분리)

- **원인 (`ChordsPage.tsx:38-50`, 2,911행):** 첫 진입에 8개 모드 탭(`scale · tone · matrix · circle · reint · tf · ds · prog`)과 세부 컨트롤(음표 라벨·손잡이·재생 범위·근음만 보기 등)이 한 화면에 전부 펼쳐져 있고 지판 아래 `6·13 R` 칩 목록이 지판 정보를 중복 노출한다.
- **개편 골자 ([UIUX_전면재검토.md](../UIUX_전면재검토.md) §1.4·§5.3):**
  - 진입 화면: `[기본기 연습]`(스케일 + 2-5-1: 시작 스케일·루트 음·BPM 3개만 노출, 5도권 루트 자동 이동) / `[중급자 이상]`(코드톤 ~ 더블 스탑: 루트 음·패턴·BPM 3개 이하, 왕복·성질 순환 `…→dim7`·5도권 자동 이동) 2개 선택지 → 선택 즉시 지판 실행.
  - 우상단 톱니 `IconButton`(`Settings`) → "악기 연습실 설정" 모달(연습 항목 켜기/끄기·순서 변경·음표 라벨·손잡이·재생 범위·근음만 보기, 같은 계정의 기기 간 설정 동기화, 상세 계약은 구현 명세 §4).
  - 지판 아래 텍스트 칩 목록·상단 긴 안내 상자 삭제(GR-1 준수). 기존 `#prog?c=…` 코드 진행 연주 딥링크(`ChordsPage.tsx:34,103-107`) 호환 경로 유지.
  - `ChordsPage.tsx`가 2,911행이므로 설정 모달·자동 순환 상태 머신은 별도 하위 모듈(`components/chords/*`)로 분리해 파일 비대화를 막는다.

### 2.3 `UX1-3a` — NOTES 워크스페이스 · `UPLOAD` 필 단일화 · 코드 진행 흡수 + NF 수정 ①·②

- **NF 수정 ① (`NoteUploadDialog.tsx:529-550` 안내 텍스트 과다):**
  - 드롭존 상자 안의 상시 보조 텍스트 4줄(`notes.upload.formats`, `notes.upload.formatLimits`, `notes.zip.limits · notes.zip.free`, `notes.zip.selectionHint`)을 드롭존에서 제거해 **`지원 형식 보기`(`<details className={styles.formatDetails}>`, 기본 접힘) 내부 `<dl>`로 통합**한다(GR-1). 드롭존 안에는 제목 1줄(`파일을 끌어 놓거나 아래에서 고르세요`)과 선택 버튼만 남긴다(`imageOnly` 블록 이미지 첨부 시에도 1줄 이내 유지).
- **NF 수정 ② (`<dialog onCancel>` 하위 `cancel` 이벤트 버블링 차단 — 전수 교정):**
  - 대상 6곳 전수 교정: `NoteUploadDialog.tsx:517`, `BlockEditor.tsx:1113`(`#blockImagePicker` — 자식 `NoteUploadDialog` 중첩 렌더 시 연쇄 닫힘 포함), `NoteFolderNav.tsx:170`(`#noteFolderDialog`), `NoteFolderNav.tsx:211`(`#noteProDialog`), `NotesPage.tsx:1085`(`#noteBlockDialog`), `AuthDialog.tsx:27`.
  - 모두 `if (e.target !== e.currentTarget) return;` + `e.stopPropagation()` 표준 패턴(`frontend-state.md` §7)을 적용하고, `notes-workspace.spec.js`(및 `note-editor.spec.js` 이미지 피커 중첩 업로드)에 `#noteUploadInput` `new Event('cancel', { bubbles: true })` 디스패치 후 모달 `open === true` 및 입력 제목·기존 선택 파일 유지 회귀 테스트를 추가한다(GR-2).
- **NOTES 워크스페이스 헤더·사이드바·코드 진행 흡수 (`NotesPage.tsx:508-583, 827-893`, `NoteFolderNav.tsx:53-113`):**
  - 상단 `[+ 노트북]`(`#noteFolderAddBtn`) 제거 → 데스크톱(`≥961px`) 좌측 사이드바 `노트북` 헤더(`.sideTitle`) 우측 테두리 없는 `+` `IconButton`으로 이동, 모바일(`≤960px`) 가로 칩 줄(`#noteFolderChips`) 끝에 `+` 아이콘 버튼 배치(무료 계정은 클릭 시 기존 `ProDialog` 안내 연결).
  - 상단 `[+ 블록 노트]`(`#noteBlockAddBtn`) + `[+ 자료 올리기]`(`#noteUploadBtn`) → 단일 **`UPLOAD` 채움 필 버튼**(화면 유일 대표 주 행동, 클릭 시 하단 작은 팝오버 메뉴: `노트 작성` · `자료 업로드` · `AI 영상 노트` — 메뉴 구성은 `U3-2`에서 최종 확정).
  - 상단 잘리는 설명(`notes.pageSub`) 삭제, 상단 `#aiNoteBox` 접힘 폼·점선 실패 스트립(`#noteJobsStrip`)을 본문 상단에서 걷어 내고 AI 생성은 모달로, 진행/실패 작업은 헤더 우측 작은 작업 상태 배지(클릭 시 작업 모달/드로어)로 전환.
  - 사이드바 저장 용량 막대(`#noteQuota`)는 설정(`SettingsPage`) 또는 하단 1줄 요약으로 정리하고, 사이드바 고정 구역에 **`코드 진행`**(`ProgressionsPage` 통합 뷰 또는 전환, `progressions.html` 진입·`?scope=analysis`·`#p-<id>` 호환 유지 — `U3-4`)을 배치한다.
  - 기존 정적/레이아웃 테스트 정합: `test/r1_settings_notes.test.js:78-84`의 필수 ID 단언 및 `test/e2e/layout/notes.spec.js:115` 대표 CTA 단언을 승인된 새 계약에 맞게 갱신한다.

### 2.4 `UX1-3b` — 노트 작성·편집 경험 재설계(**iOS 기본 메모 앱 단일 레퍼런스**) + NF 수정 ③·④·⑤

- **NF 수정 ③ (`BlockEditor.tsx` → iOS 기본 메모 앱형 마크다운 + 손글씨/형광펜 필기 + 사진 첨부 통합 노트):**
  - **레퍼런스 단일화 결정 (2026-12-07 사용자 확정 — `U3-1`):** "Notion형 vs GoodNote형" 두 가지로 나누어 경계가 모호해지는 대신, **"iOS 기본 메모 앱(Apple Notes)"** 하나로 작성 모델과 시안 레퍼런스를 완전히 통일한다.
  - **현재 코드의 문제 원인 (`file:line`):**
    1. `BlockEditor.tsx:750-766`이 모든 문단 블록마다 카드 테두리(`section.block`)와 상시 상단 바(`.blockHead`: 영문 대문자 `PARAGRAPH` + `↑` `↓` `✕` 버튼 3개)를 그려 일반 메모장과 괴리가 크고, `:1194-1268` `PlainText`가 블록당 평문만 받아 마크다운 연속 타이핑(`# ` 제목, `- [ ] ` 체크리스트, `> ` 인용, 텍스트 형광펜/강조, Enter 문단 분할, 맨 앞 Backspace 병합)이 동작하지 않는다.
    2. 손글씨 펜(4색)·**형광펜(`hl`)**·지우개(`erase`) 엔진(`AnnotationLayer.tsx:44-120`, `lib/annotations.mts:1-140`)은 이미 구현되어 있으나 PDF/이미지 첨부 뷰어(`DocViewer.tsx:534-571`)에만 묶여 있어, 글 메모를 쓰다가 바로 손글씨·형광펜 필기를 끼워 넣을 수 없었다.
  - **iOS 기본 메모 앱 기준 통합 설계 (`U3-1` 확정안):**
    1. **평소 글자 입력 = 마크다운 기반 단순 메모장:** 블록 카드 테두리·상시 `.blockHead` 라벨을 전면 제거해 깨끗한 한 장의 메모지로 보이게 한다. 마크다운 문법(`# `, `- [ ] `, `> `, `**굵게**`, `` `코드` ``, `==형광펜==` 텍스트 하이라이트)과 Enter 분할·Backspace 병합으로 자연스럽게 글을 쓰고, 마크다운을 모르는 사용자를 위해 툴바 보조 버튼으로 서식·체크리스트·표·음악 블록(타임스탬프·6현 코드 다이어그램) 삽입 편의 기능을 제공한다. 줄 이동/삭제는 포커스·호버 시에만 최소 핸들로 드러나며, 사용자 노출 명칭도 `"블록 노트"` 대신 직관적인 **`"노트"`(또는 `"메모"`)**로 통일한다(내부 API `kind: 'block'` 유지).
    2. **글자 입력과 별도로 공존하는 손글씨·형광펜 필기 구역 (원탭 추가):** 에디터 상단 툴바에 **펜/형광펜(손글씨 필기 추가) 아이콘 버튼**을 상시 배치한다. 텍스트 작성 중 누르면 iOS 메모 앱의 인라인 스케치 영역처럼 **글자 줄과 분리된 독립 손글씨 필기 캔버스 구역**(`drawing` 블록: 펜 4색 · **형광펜** · 지우개, 기존 `AnnotationLayer.tsx`·`annotations.mts` 정규화 벡터 `Stroke` 재사용)이 문단 사이에 삽입되어, 글자 타이핑과 섞이지 않고 자유롭게 손글씨·형광펜 필기를 한 뒤 아래 줄에 다시 텍스트를 이어 쓸 수 있다.
    3. **사진 업로드 버튼 상시 노출 + 무료 티어 사진 잠금 (서버 권한 계약 1:1 일치):** 에디터 툴바에 **사진 업로드 아이콘 버튼**을 상시 배치한다.
       - **무료 티어 (`limits.noteFiles === false`):** 마크다운 텍스트·텍스트 형광펜·인라인 손글씨/형광펜 필기 구역(`note_docs.body` JSON 저장, 파일 스토리지 미사용, 무료 30개 한도)은 모두 사용 가능하며, **사진 업로드 버튼을 누르면 `ProDialog`("사진·파일 첨부는 PRO부터 쓸 수 있습니다")가 뜨고 사진 업로드만 차단**된다(서버 `NoteFileService` `requireNoteFiles` 403 계약과 정확히 일치).
       - **유료 티어 / owner (`limits.noteFiles !== false`):** 본문 중간에 사진 업로드·배치가 가능하며, 넣은 사진 위에도 펜·형광펜 마크업(`AnnotationLayer` / `NoteAnnotationsTable` page=1)을 바로 얹을 수 있다. 외부 PDF 악보·오피스 문서·이미지 ZIP은 `UPLOAD → 자료 업로드`(`DocViewer`)에서 동일 펜·형광펜 도구로 열람·필기한다.
    4. **백엔드 무변경·하위 호환:** 서버 `note_docs.body`는 내부 스키마를 강제하지 않는 `JsonObject`(최대 1 MiB UTF-8, `NoteWorkspaceRoutes.kt:40-49`)이므로 **서버 DB/API 변경 0건**으로 `blockNoteBody.mts`에 `drawing` 필기 구역 블록과 인라인 마크다운/형광펜 서식을 확장하며, 기존 NT-3로 작성된 노트도 100% 하위 호환된다.
- **NF 수정 ④ (`BlockEditor.tsx:554-581`, `DocViewer.tsx:481-500`, `NoteDetailPage.tsx:238-240` 헤더 아이콘 버튼화):**
  - 좌상단 `[← 기본 노트북]` 대형 사각 버튼(`.backBtn` 44px 테두리 박스) → 테두리 없는 `IconButton`(`icon="back"` / `ArrowLeft`, `label={t('notes.viewer.backToFolder', { name: folderName })}`)으로 교체(GR-3).
  - 우상단 `[저장]` 대형 채움 사각 버튼(`#blockSaveBtn` 48px) → 테두리 없는 `IconButton`(`icon="save"`, `id="blockSaveBtn"` 유지해 `note-editor.spec.js` 저장 흐름 호환, 미저장 `dirty` 상태는 옆 `#blockSaveStatus` 텍스트·점 표시 및 아이콘 활성 색으로 명확히 구분 — `U3-5`). `test/e2e/layout/note-editor.spec.js:49,53`의 `primary` 사각 채움 단언을 아이콘 버튼 계약으로 함께 갱신한다.
- **NF 수정 ⑤ (`.md`·`.txt` 문서 → 편집 가능한 노트 변환):**
  - **서버 계약 대조 결과:** `POST /api/v1/note-docs`(`NoteWorkspaceRoutes.kt:144-158`)가 이미 `{ kind: "block", title, folderId, body }` 초기 본문 주입(최대 1 MiB UTF-8, 무료 계정도 30개 한도 내 허용)을 지원하므로 **백엔드/DB 수정 0건**으로 구현 가능하다.
  - 클라이언트에서 `.md`(제목 `#`, 체크 `- [ ]`, 인용 `>`, 코드 펜스/문단, 마크다운 표 `|...|`)·`.txt`를 `BlockDocV1` 블록 배열로 변환하는 순수 파서(`markdownToBlocks.mts`, HTML 원문 실행 없음·XSS 안전)를 두고, `자료 업로드`에서 `.md`·`.txt`를 선택해 편집 가능한 노트로 자동 변환하는 B안을 확정했다(`U3-3`, §5).

### 2.5 `UX2-1` — FEED(`CommunityPage`) 확정 시안 복원 + Spotify 셸

- **원인 (`CommunityPage.tsx`, `CurationRows.tsx`, `CommunityParts.tsx`):** 확정 시안(`명세/커뮤니티_부활_시안.html`, `명세/WP_CV4_시안.html` §4)과 달리 `모두 표시` 버튼·`84일 연습 집계 보기`·`내 공유 폴더 관리`가 상단에 덧붙고 큐레이션 표지가 패턴 표지 대신 박스형 썸네일 카드로 변형되었다. 또한 `#episodeShareDialog` 푸터에 사각 `취소`와 필 `게시하기`가 혼용되어 `test/e2e/layout/share-dialog.spec.js`에 `G9a` `known`이 남아 있다.
- **개편 골자:**
  - 레퍼런스 뼈대 표(Spotify 홈: 상단 검색 필 1곳 → `모두`·`LOGS` 필 칩 → 박스 없는 정사각 패턴/표지 가로 레일 + 아래 2줄 텍스트, 이달의 곡/담기 Top 5 탭 순위 카드)를 시안 첫머리에 명시하고 1:1 복원.
  - `모두 표시` 제거, `84일 연습 집계 보기`·`내 공유 폴더 관리`는 프로필(`ProfilePage.tsx`) 내 탭/섹션으로 이전(기존 기능 접근 경로 F1·F4 검증 필수).
  - `#episodeShareDialog`(`EpisodeShareDialog.tsx:451`) 머리 우상단 `DialogCloseButton`(X) 적용 + 푸터 `취소` 제거 → `share-dialog.spec.js`의 `G9a` `known` 삭제.

### 2.6 `UX2-2` — 운영자 큐레이션 목록·편집 모달 전환

- **원인 (`OpsFolders.tsx`):** UX0-2에서 감사 `사유` 칸 제거(O1)와 행 우측 32px 상태 칩+연필 아이콘 정렬(O3)까지 마쳤으나, 연필 아이콘을 누르면 목록 아래 페이지 하단에 편집 폼이 인라인으로 펼쳐져(O2·O4) 창 높이가 낮으면(768×600 등) 열린 것조차 보이지 않고 `정보 저장 · 비공개로 · 삭제` 큰 버튼과 `검증 채널 관리 열기`가 어지럽게 흩어져 있다.
- **개편 골자 ([UIUX_전면재검토.md](../UIUX_전면재검토.md) §5.6):**
  - 목록 상단 `[+ 새로 만들기]` 및 행 우측 연필 `IconButton` 클릭 시 **데스크톱 모달 / 모바일 하단 시트**로 열기(768×600 뷰포트 노출 E2E 포함).
  - 모달 머리: 제목 좌측 + `[공개 스위치]` + 우상단 닫기 `X`(`DialogCloseButton`, GR-2 버블링 차단 포함).
  - 모달 본문 3섹션: ① `정보`(종류·제목·설명) ② `곡 n/50`(곡 목록·순서·제거) ③ `곡 모으기`(제목 우측 톱니 `IconButton` = 검증 채널 관리, 키워드 후보 조회 + 수동 링크 여러 줄 담기).
  - 모달 푸터: 좌측 끝 위험 행동 `삭제`(빨간 글자 버튼 `--bad`, 기존 폴더 편집 시에만) + 우측 끝 대표 행동 `저장`(3px 채움 버튼 1개). 백엔드 `/api/v1/admin/*` 계약(`defaultReason` 자동 생성) 변경 0건.

---

## 3. 사용자 결정·확정 요청 항목 (다음 시안·명세 세션 전 확인)

다음 세션에서 시안·명세 작성자가 추측하거나 재질문하지 않도록, 설계 분기점이 되는 항목만 추천안과 근거(`S-ID`·코드 제약)를 붙여 모았다. 추천안대로 진행할 항목은 번호만 승인하면 된다.

### A. 첫 착수 단계 (`UX1-1`: 전역 내비 4개 통합 + PLAYER 저장 버튼 정리) — **2026-12-07 확정**

| ID | 결정 항목 | 시니어 추천안 (근거) | 대안 및 트레이드오프 | 상태 |
| --- | --- | --- | --- | --- |
| **U1-1** | 데스크톱 상단 바의 `[검색 필]` 및 우측 `[⚙ 설정]` 표시 방식 (`UIUX_전면재검토.md` §5.1) | **추천: 상단 전역 바에는 검색창을 두지 않고 `[로고] [▶ PLAYER] [TRAILS] [FEED] [NOTES]` ── `[⚙ 아이콘] [계정]`으로 구성, 검색 필은 `FEED`(및 각 화면 목록) 상단에 배치.** 우측 `SETTING` 글자 링크는 테두리 없는 톱니 `IconButton`(`Settings`, GR-3)으로 전환. *(근거: 현재 서버에 곡·노트·피드를 한 번에 찾는 통합 검색 API가 없어 전역 검색창을 두면 화면마다 검색 대상이 달라 혼란스럽고(`S-20`), `821~960px` 태블릿 가로폭 한 줄 유지(`DS3-N1`)에도 유리함)* | 대안 B: 상단 바에 검색 필을 상시 노출하고 제출 시 `FEED` 검색(`community.html?q=…`)으로 이동 | 추천안 확정 |
| **U1-2** | PLAYER `#saveBtn` 제거 범위와 **미보관/참조 곡(`loggedIn && videoId && !song`)의 `곡 추가` 동작** | **추천: 내 보관함 곡(`song !== null`)과 비로그인에서는 `#saveBtn`(`저장`)을 완전 제거하고 `.ppLoopRow` 한 줄에 `[프리셋 선택 ▾][프리셋 저장/덮어쓰기·삭제 아이콘][대기][✕]`를 통합(아래 `.presetActionRow` 줄 삭제). 단, 로그인 상태에서 미보관/참조 폴더 곡(`!song`)을 열었을 때만 같은 자리(또는 곡 제목 옆)에 `+ 보관함 추가`(`#saveBtn` 유지)를 노출해 LB-3 읽기 전용 계약(`calls.postSongs === 0`)을 보존** | 대안 B: 미보관 곡도 재생 시작 시 자동 보관함 추가(LB-3 참조 폴더 읽기 전용 둘러보기 계약 변경 필요 — 비권장) | 추천안 확정 |
| **U1-3** | 구간(A·B) 미지정 시 프리셋 저장 아이콘(`#btnSavePreset`) 클릭 무반응 해소 방식 (`결과/NF.md` 병행 결함) | **추천: `pointA == null \|\| pointB == null`일 때 네이티브 `disabled`(클릭 이벤트 자체 차단) 대신 시각적 비활성(`aria-disabled="true"`) 상태로 클릭을 받아, 클릭 시 바로 위/아래 상태 줄(`#syncState`, `role="status"`)에 `"A·B 반복 구간을 먼저 지정해 주세요"`(비로그인/미보관 곡이면 `"곡을 보관함에 추가한 뒤 프리셋을 저장할 수 있어요"`)를 즉시 안내** (`S-15`·`S-16`) | 대안 B: A·B 두 지점이 모두 잡히기 전에는 `#btnSavePreset` 아이콘 자체를 숨기고, 구간이 잡혔을 때만 노출 | 수정 C3 확정. A·B 지정 후 테두리 저장, 프리셋 선택의 양 끝은 위 시작 박스와 일치 |
| **U1-4** | `UX1-1` 단독 머지 시점의 `악기 연습실`(`chords.html`)·`코드 진행`(`progressions.html`) 진입점 유지 | **추천: `UX1-1`에서 메뉴 4개로 줄이는 동시에, `PLAYER` 상단 보조 링크에 `악기 연습실 →`을, `NOTES` 사이드바 고정 항목에 `코드 진행 →`을 함께 연결해 `UX1-2`·`UX1-3a` 머지 전에도 고아 화면이 없게 함** (`frontend-ux.md` §3-2 접근 경로 보존) | 대안 B: `UX1-2`·`UX1-3a` 머지 전까지는 홈(`HomePage`) 위젯 링크로만 진입 허용 | 추천안 확정 |

### B. 후속 단계 사전 방향 확정 (`UX1-2` ~ `UX2-2` — 지금 함께 확정 시 이후 핑퐁 최소화)

| ID | 대상 Step | 결정 항목 | 시니어 추천안 (근거) | 대안 | 상태 |
| --- | --- | --- | --- | --- | --- |
| **U2-1** | `UX1-2` | 악기 연습실 설정 저장 범위 (`UIUX_전면재검토.md` D7) | **추천: 기기별 `localStorage`(`ulp:learnPrefs`) 저장** (서버 DB/API 변경 없음, 비로그인·오프라인 즉시 동작, `크게 보기` `ulp:playerWide`와 동일 원칙) | 계정 프로필 DB 동기화(서버 마이그레이션·API 추가 필요) | **B 확정 (2026-12-08).** 같은 계정으로 로그인한 여러 기기에서 악기 연습실 설정을 동기화한다. DB·API 상세 계약 승인(2026-12-08). |
| **U2-2** | `UX1-2` | 5도권 한 바퀴 이후 연습 항목 전환 | **추천 A. 12루트 후 설정 순서의 다음 항목으로 자동 전환.** 코드톤은 한 루트에서 왕복·성질 순환(`dim7`까지) 후 다음 루트. | B. 현재 항목의 5도권을 계속 순환하고 사용자 조작으로 다음 항목 이동 | **A 확정 (2026-12-08).** 5도권의 12루트가 끝나면 같은 그룹에서 켜져 있고 현재 악기가 지원하는 다음 항목으로 설정 순서에 따라 자동 전환한다. |
| **U3-1** | `UX1-3b` | **노트 에디터 레퍼런스 및 글·필기·사진 통합 구조 (`결과/NF.md` 3번 핵심)** | **확정 (2026-12-07 사용자): "iOS 기본 메모 앱(Apple Notes)" 단일 레퍼런스로 통일.** ① 텍스트 입력 시에는 카드 테두리 없는 **마크다운 기반 단순 메모장**(마크다운 문법 + 비숙련자용 서식/음악 블록 편의 버튼, 텍스트 형광펜 포함)으로 동작, ② 툴바에 **펜/형광펜(손글씨 필기 추가)** 버튼과 **사진 업로드** 버튼을 상시 배치해 작성 중 언제든 글자 줄과 분리된 **인라인 손글씨/형광펜 필기 캔버스 구역**(`AnnotationLayer` 재사용, `note_docs.body` 저장)과 사진을 넣을 수 있음, ③ **무료 티어(`limits.noteFiles === false`)는 텍스트·형광펜·손글씨 필기까지 허용하고 사진 업로드 버튼 클릭 시 PRO 업그레이드 안내로 차단**(유료 티어는 사진 업로드 + 사진 위 필기 가능) | Notion/GoodNote 이원화 모델 폐기(경계 모호성 제거) | **확정 (2026-12-07)** |
| **U3-2** | `UX1-3a` | NOTES 우상단 단일 **`UPLOAD` 필 버튼** 클릭 시 하단 작은 메뉴 항목 구성 (`결과/NF.md` 3번 스케치 + 재검토 §5.7) | **추천: 버튼 라벨은 사용자 스케치대로 `UPLOAD` 필 1개, 클릭 시 작은 팝오버 메뉴 3항목 `노트 작성` · `자료 업로드` · `AI 영상 노트(모달)` 제공** (본문 상단의 `#aiNoteBox` 펼침 상자를 완전히 걷어 내려면 AI 영상 노트 생성 진입점이 이 메뉴 안에 있어야 고아가 되지 않음) | 대안 B: `UPLOAD` 메뉴에는 `노트 작성`·`자료 업로드` 2개만 두고, `AI 영상 노트`는 헤더 옆 별도 작은 아이콘/보조 버튼으로 분리 | 미확정 |
| **U3-3** | `UX1-3b` | `.md`·`.txt` 파일의 편집 가능 노트 변환 방식 (`결과/NF.md` 5번) | **추천: 양방향 모두 지원(서버 무변경, `POST /api/v1/note-docs` `kind='block'` 재사용).** ① `UPLOAD` → `노트 작성` 안(또는 `자료 업로드`에서 `.md`/`.txt` ≤ 1 MiB 단독 선택 시) **"편집 가능한 글 노트로 가져오기"** 옵션 제공(무료 계정도 30개 한도 내 가능), ② 이미 자료로 올라간 `.md`/`.txt` 미리보기(`DocViewer`) 상단에도 **`편집 노트로 복제`** 액션 제공(원본 첨부 보존) | 대안 B: `.md`·`.txt` 파일 선택 시 원본 첨부 저장 없이 편집 노트로 자동 변환 | **B 확정 (2026-12-08, §5)** |
| **U3-4** | `UX1-3a` | `CHORDS`(코드 진행, `progressions.html`)의 `NOTES` 흡수 형태 (`UIUX_전면재검토.md` D5) | **추천: `NOTES` 좌측 사이드바(모바일은 상단 칩 줄) 고정 구역에 `코드 진행` 항목을 두어 같은 `NOTES` 활성 탭 맥락 안에서 전환하고, 기존 `progressions.html(?scope=…#p-…)` URL·기능은 그대로 유지(`activeNav="notes"` 매핑)** (`NotesPage.tsx` 1,115행과 `ProgressionsPage.tsx` 454행을 한 파일로 합치지 않아 복잡도·회귀 폭발 방지) | 대안 B: `progressions.html`을 `notes.html?view=progressions` 단일 페이지 탭으로 완전 병합 후 리다이렉트 | 미확정 |
| **U3-5** | `UX1-3b` | 블록 노트 에디터 상단 우측 `[저장]` 버튼의 아이콘화 방식 (`결과/NF.md` 4번) | **추천: 대형 채움 사각 `[저장]` 글자 버튼을 높이 40px 테두리 없는 `Save` `IconButton`(`id="blockSaveBtn"`)으로 바꾸고, 바로 왼쪽 `#blockSaveStatus`에 `수정됨(미저장)` / `저장 중…` / `저장됨` 상태 문구를 함께 표시** (`dirty`일 때 아이콘 `--fill1` 또는 강조 색 포인트, `clean`일 때 비활성 `opacity: 0.4`) | 대안 B: 타이핑 멈춘 뒤 2~3초 디바운스 자동 저장 + 수동 저장 아이콘 보조 병행(`rev` 증가 빈도 상승) | **B 확정 (2026-12-08, §5)** |
| **U4-1** | `UX2-1` | `FEED` 화면의 `내 연습 공유하기` 진입 위치 (`UIUX_전면재검토.md` D4) | **추천: `FEED` 상단 우측 보조 액션(공유/작성 아이콘 버튼, 운영자는 그 옆 톱니 `큐레이션 관리`) + `LOGS` 필 칩 선택 시 피드 상단 인라인 작성 유도 병행** | `LOGS` 탭 안에서만 노출(`모두` 탭에서는 숨김) | **A 확정 (2026-12-08)** |
| **U4-2** | `UX1` 분할 | 골디락스 단계 분할(`UX1-3` → `UX1-3a` 워크스페이스 + `UX1-3b` 에디터·`.md` 변환, `UX-1` 총 4 Step) 승인 | **추천: 4 Step(`UX1-1` · `UX1-2` · `UX1-3a` · `UX1-3b`) 승인** (각 PR을 6~8파일·700줄 이내·단일 여정으로 유지해 리뷰 누락과 E2E 회귀 폭발 방지) | `UX1-3` 단일 대형 PR(16+ 파일, 상한 예외 승인 필요) | 미확정 |

---

## 4. 단계별 실행·검증 공통 체크리스트 (시안·명세·구현 세션용)

1. **시안 세션 (`drawyourhtml`):**
   - `list_projects`로 연결 확인(`.team_docs/rules/ui-preview.md`) → 레퍼런스가 있는 화면(`UX1-1` 상단 탭, `UX1-3b` **iOS 기본 메모 앱**, `UX2-1` Spotify)은 **레퍼런스 뼈대 표**(`프론트_정렬규격.md` §6-2) 먼저 작성 → 390·768·1150·1280px 폭 및 빈/데이터/오류/모달 상태 시안 게시 → 사용자 확정.
   - 시안 단계에서 **GR-1(상시 안내 ≤ 1줄, 2줄 이상 접힘)**·**GR-3(테두리 없는 아이콘 우선, 대형 사각 글자 버튼 ≤ 1~2개)** 위반이 없는지 자체 점검 후 제시한다.
2. **명세 세션 (`화면계약_<화면>.md` + `<Step>_구현명세.md`):**
   - Tool Lock 엄수(제품·테스트 코드 수정 및 빌드·테스트 실행 금지).
   - `frontend-ux.md` §3 기능 배치 표(기존 위치 → 새 위치 → 찾을 수 있는 이유) + 상호작용 표(`S-ID` 근거 등급 L0~L3, L4 0건) + `프론트_정렬규격.md` §1 배치 약속(`data-align-group`) + 기존 테스트 셀렉터 영향 표 전수 열거.
3. **구현·소단계 PR 게시 세션:**
   - 작업 시작 전 로컬 미커밋 문서 보존 확인 → 최신 `main` fast-forward 동기화 → `step/<Step ID>` 분기.
   - `test/e2e/layout/<화면>.spec.js` Red 확인 → 구현(**GR-2 `<dialog onCancel>` `e.target !== e.currentTarget` 가드 및 취소 버블링 회귀 테스트 포함**) → `npm test`(DR-1~DR-10, `I0-6` 포함)·`npm run build`·표적 layout/기능 E2E 통과 → 로컬 앱(`node server.js` 또는 dev 서버) 직접 조작 확인.
   - `결과/<Step ID>.md`에 시안 대조표(P2, 나란히 캡처 경로)·흐름 점검(F1~F5)·명령 출력 기록(자가 채점 `○` 마감 금지) → 커밋 → `step/<Step ID>` push → `main` 대상 PR 생성 및 게시 시점 상태 보고.
4. **대분류(`UX-1` / `UX-2`) 주니어 4단계 통합 마감:**
   - 마지막 소단계 PR 머지·`main` 동기화 후 `npm run build:app`, `npm test`, `./gradlew test`(변경 시), 전체 Playwright E2E 및 `LAYOUT_SHOTS=1` 영향 화면 4폭+다크 캡처 대조표(`결과/UX-1.md`, `결과/UX-2.md`) 정리.

---

## 5. 겪은 문제 및 주의 기록

- **2026-12-07 기획·전제 대조 발견 사항:**
  1. `PracticePage.tsx:3217` `#saveBtn`을 무조건 삭제하면 로그인 사용자가 LB-3 참조 폴더 읽기 전용 곡(`!song`)을 재생할 때 곡을 내 보관함에 추가할 수단이 사라지고 `test/e2e/lb3-pinned.spec.js:306,370` 단언이 깨진다 → `song !== null`(내 보관함 곡)·비로그인에서만 숨기고 `loggedIn && videoId && !song`일 때의 `+ 보관함 추가` 분기를 명시적으로 분리했다(`U1-2`).
  2. `<dialog onCancel>` 버블링 취약점이 `NoteUploadDialog.tsx:517` 한 곳이 아니라 `BlockEditor.tsx:1113`(`#blockImagePicker`, 내부에 자식 `NoteUploadDialog`가 중첩되어 파일 선택 취소 시 부모·자식 모달이 연쇄로 닫힐 위험), `NoteFolderNav.tsx:170,211`, `NotesPage.tsx:1085`, `AuthDialog.tsx:27` 총 6곳에 동일하게 존재함을 확인했다 → `UX1-3a`에서 6곳 전수 교정 및 회귀 테스트 대상으로 묶었다.
  3. `.md` 파일의 편집 가능 노트 변환(NF 5번)은 서버 `POST /api/v1/note-docs`(`NoteWorkspaceRoutes.kt:144-158`)가 이미 `kind='block'` 생성 시 초기 `body`(최대 1 MiB JSON)를 받으므로 백엔드 API·DB 마이그레이션 없이 프런트 파서만으로 안전하게 구현 가능함을 확인했다.
  4. `.team_docs/` 규칙 파일은 `doloop`에서 `.gitignore` 처리되어 있고 중앙 `~/config/redo/`(`C:\Users\kjca010\config`)가 원본이므로, `doloop/.team_docs/` 5종과 `~/config` 매핑 원본들의 바이트 해시를 100% 동일하게(UTF-8 무BOM, LF) 동기화했다.
- **2026-12-07 `UX1-1` 시안·화면계약·구현명세 초안 작성 발견 사항:**
  1. `get_design_file`에서 기존 게시 문서 `bb8d2368-fa4b-44cc-92e9-8bbfb6f76a69` rev 1의 `kind: single`과 `single/default` 한 프레임을 확인했다. [UX1-1_시안.html](../명세/UX1-1_시안.html)을 `dyh-spec v1` 후보 A/B/C와 정적 상태 7개로 재작성하고, 레퍼런스 표를 [화면 계약 §1.1](../명세/화면계약_내비_PLAYER.md#11-레퍼런스-뼈대-및-보드-프레임)로 옮겼다.
  2. `'nav.home'` 키는 `MySharesPanel.tsx:160`과 `test/i18n.test.js:28,227,233,239`에서 여전히 참조되므로 삭제하지 않고 유지해야 하며(`nav.learn`·`nav.chords`만 삭제해 `I0-6` 충족), `AppShell` 로고 링크 접근 이름은 신규 `'nav.homeAria'`로 분리한다.
  3. `PracticePage.tsx:2692`의 상태 안내 요소 실제 ID는 `#syncMsg`가 아니라 `#syncState`(`aria-live="polite"`)이며, `#presetSection`을 `.ppLoopRow` 내부 인라인 `<span>`으로 유지하면 `practice.spec.js:192,464,587-596` 계약을 매끄럽게 보존할 수 있다.

---

### UX1-1 표준 보드 게시 결과 (2026-12-07)

- 신규 Codex 프로젝트 연결 `ec3dc247-9be3-4656-a71f-848be4dcc765`의 `get_project_context`로 `redo` (`ad133c6c-6d8c-405e-9e85-52283ce4fc84`)와 `owner` 역할을 확인했다. 연결된 MCP에서 `dyh://schema/scene-v1`과 `dyh://schema/frame-content`를 읽었다.
- `publish_design` `create`로 키 `ux1-1-board`를 게시했다. `get_publish_status` (작업 ID `d672dd59-05b3-4569-980d-bfed591cd212`)는 `succeeded`, 경고 0건, [openUrl](https://drawhtml-516701.web.app/?projectId=ad133c6c-6d8c-405e-9e85-52283ce4fc84&documentId=9d2cf2de-beb9-448f-85eb-0a27209df3e4)을 반환했다. 게시된 문서는 `9d2cf2de-beb9-448f-85eb-0a27209df3e4` rev 1이다.
- 게시 후 `list_design_files`에서 새 문서의 `kind: spec`과 기존 `ux1-1-nav-player` `single` rev 1을 확인했다. `get_design_file`에서 `specVersion: 1`, 추천 A 및 A/B/C 상태 4·2·1개를 확인했다. HTML 정적 검사에서 7개 프레임·폭 1280/880/390/360px 정의·스크립트 및 문서 표 부재를 확인했다.
- 게시된 프레임의 `read_frame` 좌표에서 390·360px 하단 탭 네 라벨이 같은 y축에 있고 높이 약 13.2px로 한 줄임을 확인했다. 추천안 네 상태의 `.ppLoopRow` 컨트롤은 각 프레임에서 같은 y축과 40px 높이로 배치됐다.
- 다음 행동은 보드에서 `U1-1`~`U1-4`를 사용자 검토·확정하는 것이다. 이번 세션은 시안과 문서 범위였으며 제품 빌드·테스트 및 Git 게시는 미실행이다.

### UX1-1 원본 배치 복원 및 재게시 (2026-12-07)

- 최초 시안을 복구해 내비게이션·모바일 탭·PLAYER 카드 4개·PLAYER 헤더·NOTES 사이드바의 HTML과 CSS를 사용했다. 제목과 설명 표, 비교 토글, 모바일 본문 안내 문구를 제거했다. 후보·상태의 기존 ID 7개를 재사용했다.
- Chromium에서 최초 시안과 새 HTML의 데스크톱 내비 2개, 모바일 탭 2개, 프리셋 줄 4개, PLAYER 헤더와 NOTES 사이드바의 표시 요소 및 상대 높이를 대조했다. 모바일 목업 외곽선은 안쪽으로 그려 탭 그리드의 가용 폭을 390·360px로 맞췄다.
- 기존 문서 ID에서 `publish_design` `revise`로 갱신했다. 최종 작업 ID `ab058cf5-4a2b-4463-af8a-262fe9c5d095`가 `succeeded`, 경고 0건, rev 3을 반환했다. `list_design_files`·`get_design_file`에서 A/B/C 7개 프레임을 재확인했다. 원격 프레임에서 390·360px의 4칸 탭과 PLAYER 조작 한 줄, 과도기 진입 링크 두 개와 로고의 주황색 콜론을 확인했다.
- 검토 링크는 §1과 같다. 제품 소스와 테스트 코드는 수정하지 않았고, 제품 빌드·테스트와 Git 게시는 미실행이다.

### UX1-1 브라우저 전체 화면 시안 재작성 (2026-12-07)

- 사용자 요청에 따라 브라우저에서 [UX1-1 시안](../명세/UX1-1_시안.html)을 검토한다. `main` `20b1971`을 `npm run build`로 빌드하고 `PORT=4178 node server.js`에서 예시 계정·데이터로 렌더링했다. 전체 원본 DOM과 빌드 CSS를 목업에 담아 내비게이션, PLAYER 헤더 및 프리셋 행, NOTES 코드 진행 링크에만 제안을 적용했다.
- 검토 선택지는 A(저장 조건 안내), B(A + 데스크톱 FEED 검색), C(A·B 지정 후 저장 아이콘 표시)다. ‘원본 비교’를 누르면 같은 화면·상태·너비의 제품 원본을 볼 수 있다. PLAYER의 다섯 상태와 NOTES를 공통으로 제공한다. 실계정 및 실데이터를 사용하지 않았고 미디어 재생·실저장은 연결하지 않았다.
- 검증: 빌드 성공 및 `dist/index.html`과 참조 CSS·JS로 제품 페이지 로드 확인. Chromium에서 A·B·C × 7개 너비 × PLAYER 5개 상태의 탭/프리셋 행, 모든 후보 및 너비의 NOTES 진입 링크, 프리셋 안내·대화상자·곡 추가·FEED 검색 이동, 테마 및 원본 전환을 확인했다. 1280px PLAYER와 390px NOTES를 캡처해 화면 맥락과 링크 위치를 대조했다. 로컬 검토 URL `http://127.0.0.1:4179/`를 웨일에서 열어 A·B·C 전환을 확인했다.
- 상태: 제품·테스트 코드 변경 없이 시안 재작성 완료. Git 게시와 제품 회귀 테스트는 미실행이다. 브라우저에서 A·B·C와 `U1-1`~`U1-4`를 확정하면 화면 계약·구현 명세에 반영한 뒤 구현한다.

### UX1-1 C안 저장 버튼 후속 비교 (2026-12-07)

- 사용자는 A·B 구간 지정 후에만 저장 버튼을 보여 주는 C를 선호하며, 저장 아이콘의 외관 대안을 요청했다. 동일한 PLAYER 전체 화면에서 C1(글자 저장, 추천), C2(프리셋 메뉴의 저장 항목), C3(테두리 아이콘)과 기존 C를 비교할 수 있다. 첫 화면은 다크 테마의 내 곡·A/B 지정 상태다.
- Chromium에서 C1~C3의 1280·768·390·360·320px 줄 정렬, 구간 미지정→A→B 상태 전환, 저장 창 열기·닫기, 기존 C 전환을 검증했다. 제품 코드는 수정하지 않았다. C 하위 후보와 나머지 결정 항목의 사용자 확정이 남아 있다.

### UX1-1 C3 박스 정렬 시안 (2026-12-07)

- 사용자 피드백을 받아 C3를 기본으로 열고, `프리셋 선택` 박스의 양 끝을 위 `시작` 조작과 일치시켰다. 오른쪽에는 테두리 있는 저장 아이콘·`0s`·`×`를 같은 높이 44px로 배치했다. 내 곡은 A·B 지정 전후 선택 박스 너비가 같고, 두 지점 지정 후에 저장 아이콘이 나타난다.
- Chromium에서 1280·1150·880·768·390·360·320px의 A·B 지정 전후 좌우 기준선과 저장 창 진입을 확인했다. 390px 다크 테마를 시각 대조했다. 제품 코드는 수정하지 않았으며 전체 결정 확정 후 구현한다.

### UX1-1 구현 승인 (2026-12-07)

- 사용자가 전역 내비·곡 추가·이동 링크 최신 시안과 PLAYER 수정 C3를 확정했다. A·B가 모두 지정되면 테두리 있는 저장 아이콘을 표시하고 프리셋 선택의 양 끝을 위 시작 박스에 맞춘다. `U1-1` 검색 없는 톱니 내비, `U1-2` 미보관 곡 추가, `U1-3` C3, `U1-4` 두 진입 링크를 화면 계약·구현 명세에 반영했다.
- 같은 요청에서 표적 검증·표준 빌드·로컬 조작 및 `step/UX1-1` 커밋·push·`main` PR을 승인했다. `origin/main`과 로컬 `main`이 `20b1971`로 일치함을 확인하고 기존 문서 커밋 `4310b10`과 작업 트리의 시안·문서 변경을 보존해 분기했다. 문서 PR #117과 겹치는 내용은 구현 PR에도 포함된다.

### UX1-1 구현·검증 결과 (2026-12-07)

- [결과/UX1-1.md](../결과/UX1-1.md)에 시안 대조표·F1~F5·재현 명령과 캡처를 기록했다. `npm test` 591건과 표적 E2E 245건, `npm run build:app` 및 Chromium 로컬 조작을 통과했다.
- `step/UX1-1`의 `main` 대상 구현 PR에 시안·명세와 기존 문서 커밋을 함께 게시한다. 해당 PR 번호와 최신 검사 상태는 `gh pr view step/UX1-1 --json number,headRefOid,statusCheckRollup,url`로 확인한다. CI 종료 확인과 머지는 사용자가 담당한다.
- 다음 행동은 구현 PR의 실제 머지 확인 후 `UX1-2` 시안·화면 계약·구현 명세 준비다. `U2-1`·`U2-2`를 사용자와 확정한다.

### UX1-1 PR #118 CI 후속 검증 (2026-12-07)

- 사용자 요청으로 전체 E2E 16/16의 코드 진행 P1 실패를 재현·수정하고 [PR #118](https://github.com/choise-hun/doloop/pull/118)에 추가 커밋한다. 재현 근거와 검증 결과는 [결과/UX1-1.md](../결과/UX1-1.md#pr-118-ci-수정-2026-12-07)에 기록한다. 같은 PR의 최신 커밋 CI 종료를 확인하는 범위까지 승인됐다.

### UX1-2 시안·계약 초안 (2026-12-07)

- [PR #118](https://github.com/choise-hun/doloop/pull/118)은 21:34 KST에 `main`으로 머지됐다. 시작 브랜치 `step/UX1-1`의 작업 트리는 깨끗했다. `git fetch origin main`과 머지 커밋 조상 확인 뒤 `git switch main` → `git merge --ff-only origin/main`으로 로컬 `main`을 `20b1971`에서 `7791286`으로 갱신했다. 명세 변경은 로컬 `docs/UX1-2-spec` 브랜치에 둔다.
- [로컬 HTML](../명세/UX1-2_시안.html), [화면 계약 초안](../명세/화면계약_악기연습실.md), [구현 명세 초안](../명세/UX1-2_구현명세.md)을 작성했다. drawyourhtml `list_projects` 연결은 성공했고 접근 가능한 프로젝트 0건이었다. 이 단계의 검토 경로는 사용자 선택에 따라 로컬 HTML이다.
- 시안 상태는 `player`·`entry`·`basics`·`advanced`·`settings`·`sequence`다. U2-1은 기기별 저장/계정 동기화, U2-2는 5도권 한 바퀴 뒤 항목 자동/수동 전환을 비교한다. 초안 작성 당시에는 두 결정이 사용자 확정 대기였다.
- 시안 자체를 Chromium 1280·390·320px로 렌더링했다. 1280px 기본기, 390px 중급 지판, 320px 선택 화면과 설정에서 입력 줄 변경·지판 스크롤 경계·하단 내비 배치를 육안 확인했다. 새 문서의 상대 링크와 HTML 내부 앵커, UTF-8/LF 및 문서 diff를 확인했다.
- 사용자 피드백으로 연습 선택을 지판 그림·제목·설명이 있는 큰 카드 두 장으로 바꿨다. 넓은 화면에서는 두 카드가 같은 폭의 가로 두 칸, 600px 이하에서는 기본기 → 중급 순의 한 열이다. Chromium 1280·768·600·390·320px에서 열 전환과 각 카드에서 지판 상태로 이동하는 것을 확인했다.
- 카드 그림이 연습 차이를 설명하지 못한다는 피드백을 반영했다. 기본기는 스케일 계단과 2-5-1 코드 순서, 중급은 코드 구성음과 더블 스탑의 두 음 묶음을 보여주는 과제 예시로 바꿨다. Chromium 1280·390·320px로 렌더링하고 1280·320px 캡처에서 배치와 가독성을 확인했다.
- 사용자 피드백에 따라 카드당 두 줄의 과제 예시를 단일 도식으로 교체했다. 기본기는 `2 → 5 → 1`에서 도착점 1을 강조하고, 중급은 C단조의 Fm을 C장조로 빌려 오는 모달 인터체인지로 표현한다. Chromium 1280·390·320px로 렌더링하고 1280·320px에서 도식의 가독성을 확인했다.
- 후속 피드백에 따라 연습 선택 카드 그림을 제거하고 제목과 설명을 카드 정중앙으로 옮겼다. 데스크톱 두 칸과 600px 이하 세로 배치를 유지한다.
- 2026-12-07 사용자 지시로 현재 로컬 HTML 시안을 확정했다. 1280·600·320px에서 카드 중앙 정렬과 가로·세로 배치를 확인했다. 다음 행동은 U2-1·U2-2만 사용자와 확정해 세 문서에 반영하는 것이다. 구현 착수 조건은 최종 시안 및 U2-1·U2-2 확정 기록과 사용자 구현 지시다. 제품·테스트 파일 변경, 빌드·테스트 실행, 커밋·push·PR·머지는 이번 명세 단계에서 수행하지 않았다.

### UX1-2 사용자 결정 (2026-12-08)

- `git status --short --branch` 및 `git rev-parse main HEAD`로 `docs/UX1-2-spec`과 기준 커밋 `7791286`을 확인했다. 로컬 명세와 확정 HTML을 보존하면서 두 사용자 결정을 [화면 계약](../명세/화면계약_악기연습실.md)과 [구현 명세](../명세/UX1-2_구현명세.md)에 반영했다.
- **U2-1 B.** 같은 계정으로 로그인한 여러 기기에서 악기 연습실 설정을 동기화한다. 서버 계약 및 인증·오프라인·충돌 상태의 화면 계약은 구현 명세 §4를 기준으로 보완한다.
- **U2-2 A.** 5도권의 12루트가 끝나면 같은 그룹에서 켜져 있고 현재 악기가 지원하는 다음 항목으로 설정 순서에 따라 자동 전환한다. 마지막 항목을 마치면 첫 항목으로 돌아간다.
- 세 문서의 결정·착수 조건 일치와 UTF-8/LF를 대조했고, `git diff --check` 및 확정 HTML의 SHA-256 동일성을 확인했다. 제품·테스트 파일 변경, 빌드·테스트 실행, Git 게시는 이번 세션 범위에서 제외했다.
- 다음 행동은 U2-1 B의 상세 계약을 작성해 검토받는 것이다. 계정 동기화의 DB·API 및 상태별 화면 계약 확정, 변경 범위 승인, 사용자 구현 지시가 모두 충족되면 착수한다.

### UX1-2 구현 착수 조건 확인 (2026-12-08)

- `gh pr view 118 --json state,mergeCommit`에서 머지를 확인했다. `git fetch origin main` 후 로컬 `main`과 최신 `origin/main`이 모두 `7791286`이어서 이동할 커밋이 없었다. 같은 커밋에서 로컬 `step/UX1-2`를 만들고, 문서 작업 트리는 `docs/UX1-2-spec`에서 유지했다.
- 사용자 구현 지시를 받았다. 구현 명세 §4에는 DB·API 및 로그인·오프라인·오류·충돌 상태별 화면 계약과 해당 변경 범위가 승인 대기로 남아 있어 구현 착수는 보류했다. 상세 계약의 승인본을 해당 명세와 대조한 뒤 재개한다. 제품·테스트 수정, 빌드·실행, 커밋·push·PR은 미실행이다.

### UX1-2 계정 동기화 상세 계약 작성 (2026-12-08)

- 이번 요청은 명세 작성으로 한정됐다. `git status --short --branch`, `git log -4 --oneline`, `git rev-parse`로 활성 문서 브랜치 `docs/UX1-2-spec`, 구현용 `step/UX1-2`, 기준 커밋 `7791286` 및 기존 문서 변경을 확인했다.
- [구현 명세 §4](../명세/UX1-2_구현명세.md#4-계정-동기화-계약u2-1-b)에 확정 HTML 및 서버·프런트 코드와 대조한 저장 필드, 스키마와 API, 삭제·동시 수정, 상태별 화면 동작, 구현 검증 기준을 기록했다. 상세 계약과 변경 범위는 사용자 검토·승인 대기다.
- 이번 세션의 검증은 문서 정적 대조, 링크·인코딩·diff 확인이다. 제품·테스트 구현, 빌드·테스트 실행, 커밋·push·PR 게시·머지·배포는 미실행이다.

### UX1-2 상세 계약 승인 및 구현 (2026-12-08)

- 사용자가 구현 명세 §4.1~§4.5의 DB·API·화면 계약과 변경 범위, 구현·검증 및 Git 게시를 승인했다. 범위는 `step/UX1-2` 커밋·push와 `main` 대상 PR 및 게시 시점 확인까지다.
- PR #118의 실제 머지 커밋 `7791286`과 최신 `origin/main` 조상 관계를 확인했다. 로컬 `main`을 `git merge --ff-only origin/main`으로 확인했고 동기화할 추가 커밋은 없었다. 문서와 확정 HTML을 보존한 채 `step/UX1-2`에서 작업했다.
- 구현과 검증, 미실행 범위는 [결과/UX1-2](../결과/UX1-2.md)에 기록한다.

### UX1-3a 기획 시안 준비 (2026-12-08)

- 선행 [PR #119](https://github.com/choise-hun/doloop/pull/119)는 2026-12-08 01:28 KST에 `main`으로 머지됐다. 착수 당시 로컬 `main` 작업 트리는 깨끗했다. `git fetch origin main` 후 `git merge-base --is-ancestor 295a0beb94fe92dabd5303ac02537d7c8975a02f origin/main`이 성공했고, `git merge --ff-only origin/main`은 `Already up to date.`였다. `HEAD`, `origin/main`, `FETCH_HEAD`는 모두 해당 머지 커밋이었다.
- 가져오기용 정적 시안은 [데스크톱 1150px](../명세/UX1-3a_시안.html#a-default)과 [모바일 390px](../명세/UX1-3a_시안_모바일.html#a-default)이다. A는 UPLOAD 3항목과 파일 모달의 안내 접힘·펼침, B는 2항목과 AI 별도 아이콘·생성·작업 상태, C는 코드 진행의 두 진입 경로를 비교한다. 데스크톱은 노트북·코드 진행을 216px 사이드바에, 모바일은 상단 칩 줄과 고정 코드 진행 항목에 배치한다. UPLOAD 필은 높이 48px·글자 17px, `+`·닫기 아이콘은 가로·세로 40px다. 저장 공간은 시안에서 데스크톱 사이드바 하단의 한 줄 요약으로 표시했다.
- 첫 수정에서는 사용자 피드백을 반영해 두 폭에서 노트북 탐색과 노트·파일 목록의 사각 외곽선을 제거했다. 바탕과 명도가 가까운 섹션 배경, 제목과 행 사이의 가로선, 현재 노트북 이름의 밑줄로 구분한다. 모바일 `코드 진행` 앞 세로선은 노트북을 바꾸는 칩과 별도 화면 진입을 구분하며, `코드 진행`은 칩을 가로로 넘길 때에도 같은 자리에 보인다.
- **U3-2 초기 비교.** 추천 A는 `UPLOAD → 노트 작성 / 자료 업로드 / AI 영상 노트`다. B는 UPLOAD에서 앞의 두 항목을 열고 AI 영상 노트는 별도 헤더 아이콘에서 한 번에 연다. 두 안 모두 생성은 모달, 기존 진행·실패 상태는 작업 배지에서 연다. `NotesPage.tsx:408,491,530,539,561,828`에서 무료 권한 및 현재 진입점을 확인했다.
- **U3-4 초기 비교.** 추천 A는 NOTES 탐색 안에서 기존 `progressions.html`에 진입한다. B는 `notes.html?view=progressions`에 통합하고 기존 진입점을 쿼리·해시를 보존해 연결한다. 두 안의 화면 배치는 같다. `NoteFolderNav.tsx:88,106,117`에 기존 노트북·코드 진행 진입이 있고 `AppShell.tsx:72`는 이미 코드 진행에서 NOTES 활성 상태를 매핑한다. `ProgressionsPage.tsx:44-52,162-166,233`의 기존 필터·딥링크와 `scripts/build-app-web.mjs:11`의 앱 진입점을 대조했다.
- 파일 모달은 `NoteUploadDialog.tsx:517-550,591-626,657-663` 기준으로 드롭존, 접힌 안내, 제목·노트북·저장 위치 및 초기 비활성 올리기를 표현한다. 안내를 열면 형식, 한도와 선택 규칙을 한 곳에 표시한다. 파일 선택 취소와 기존 파일·입력 유지, 안쪽 Esc의 전파 차단은 다음 화면 계약에 상태 및 단언으로 기록한다.
- Microsoft Edge Chromium에서 각 폭의 프레임 11개, 프레임 내부 가로 넘침 검사, 메뉴 항목 수, 후보 내부 프레임 연결, 코드 진행 두 URL 예시, 안내 접기·펼치기를 확인했다. 브라우저 시안의 렌더링 확인은 drawyourhtml 보드 변환·검토와 별개다.
- 현재 세션 도구 목록에 drawyourhtml 도구가 노출되지 않아 `list_projects`를 호출하지 못했다. 사용자 설정에는 기존 활성 drawyourhtml 별칭이 등록돼 있다. 이전 UX1-1의 대상은 `redo`지만 이번 접근 및 대상은 확인 대기다. 도구가 노출된 세션에서 기존 연결과 대상을 확인하거나 사용자가 이번 단계의 로컬 HTML 검토를 명시하면 시안 검토를 재개한다. 보드 게시·비교 및 시안 승인은 대기 상태다.
- 후속 피드백으로 NOTES의 배경을 같은 색으로 통일했다. 목록 제목은 숨기고 접근성 이름으로 선택한 노트북을 제공한다. 노트·파일 행 사이의 가로선은 유지한다. 헤더의 별만 남기고 기존 AI 작업 개수, 처리 중·실패·다시 시도는 별이 여는 시트/모달 안에 배치했다.
- **후속 U3-2 비교.** 별에서 AI 작업을 여는 동작은 사용자 요청이다. 두 가지 UPLOAD 메뉴를 유지해 비교한다. 추천은 B(노트 작성·자료 업로드)이며 별 내부에서 작업 확인과 영상 노트 만들기를 제공한다. A의 세 번째 항목은 생성으로 곧바로 들어가는 진입을 보존한다. 최종 메뉴 구성은 사용자 선택 대기다.
- **후속 U3-4 비교.** 기존 모바일의 '+ | 코드 진행' 한 줄 배치를 대체한다. 추천 안은 NOTES 헤더 바로 아래 노트북/코드 진행 탭을 두고, 노트북 전용 줄에는 노트북과 추가만 표시한다. 코드 진행 탭은 기존 progressions.html 및 쿼리·해시를 유지하고 노트북 줄을 표시하지 않는다. 분리 안은 NOTES에 노트북만 두며, HOME의 기존 코드 진행 링크와 기존 딥링크에서 독립 화면으로 진입한다(HomePage.tsx:654,1097; ProgressionsPage.tsx:44-52). HOME에서 시작하는 발견 경로를 비교 기준으로 삼으며, 전역 탭 추가나 NOTES URL로의 통합은 이번 비교에 포함하지 않는다. 별도 탭 한 줄과 발견 가능성의 차이는 사용자 검토 대기다.
- 후속 HTML 검증은 Edge Chromium 1150px·390px에서 폭별 12개 프레임과 가로 넘침, 배경 통일·중복 제목 제거, 별 → 작업 목록 → 영상 노트 화면 이동, 통합·분리 시안의 탐색 차이를 확인했다.
- 사용자 첨부 시안에 맞춰 NOTES 코드 진행 보기의 본문에서 중복 제목을 제거했다. 탭 구분선 바로 아래에 합산·레퍼런스·분석 필터를 배치하고 필터와 진행 목록의 왼쪽 시작선을 NOTES 제목·첫 탭과 맞췄다. 데스크톱 사이드바의 노트북 제목·목록·저장 공간, 모바일 노트북 줄의 첫 항목도 각 영역의 시작선에 맞췄다.
- 후속 모바일 검토에서 노트·파일 행의 좌우 안쪽 여백을 없애 NOTES 제목, 보기 탭, 노트북 줄의 시작선에 맞췄다. 노트북 이름과 추가 버튼 사이에 12px 간격을 복원했다. 모바일 HTML은 390px 이하 브라우저 폭에 맞춰 줄고, 긴 노트북 줄은 항목 폭을 유지한 채 필요할 때만 가로 스크롤한다.
- **최종 시안 확정 (2026-12-08).** 사용자가 현재 시안을 승인했다. 마지막 검토 화면(모바일 B 기본 화면과 코드 진행 통합 화면)을 기준으로 U3-2는 UPLOAD의 노트 작성·자료 업로드 2항목과 별 버튼의 AI 생성·작업 통합, U3-4는 NOTES 하위 코드 진행 탭과 기존 progressions.html 진입·쿼리·해시 유지로 기록한다. 독립 화면 분리안은 비교 이력이다. 모바일 마지막 정렬은 304·320·390px에서 확인했다.
- 다음 단계는 명세/화면계약_NOTES워크스페이스.md와 명세/UX1-3a_구현명세.md 작성이다. NOTES 탐색·모바일 배치, UPLOAD·AI 작업 권한과 상태, 코드 진행 URL 호환, 업로드 안내·취소·포커스와 회귀 검증 기준을 실제 코드에 대조한다. 명세 승인과 사용자 구현 지시 후 구현에 착수한다. 기획 산출물은 로컬에 있다.

### UX1-3b 기획 시안 검토 (2026-12-08)

- PR [#120](https://github.com/choise-hun/doloop/pull/120)은 10:15:27 KST에 `main`에 머지됐다. 시작 시 `step/UX1-3a` `8a29058`에서 staged·unstaged·untracked 변경이 없었다. `git fetch origin main`, `git merge-base --is-ancestor 5aa19efb33d8defc46c373c90d34818e8cf49db6 origin/main`, `git rev-list --left-right --count main...origin/main`(`0  2`)을 확인하고 `git switch main`, `git merge --ff-only origin/main`을 실행했다. 로컬 `main`·`origin/main`은 `5aa19ef`로 일치한다.
- drawyourhtml 도구가 현재 세션에 노출되지 않았고, 등록된 연결 두 개의 MCP 초기화는 HTTP 401이었다. **사용자가 이 단계의 검토 경로로 로컬 HTML을 선택했다.** [UX1-3b 시안](../명세/UX1-3b_시안.html)은 로컬 브라우저에서 연다. 시안 결정은 아래에 기록했다.

#### 레퍼런스 뼈대와 공통 배치

| iOS 메모 앱의 요소 | 반영 여부 | doloop 시안 |
| --- | --- | --- |
| 입력이 이어지는 본문과 서식 도구 | 반영 | 연속 문단과 텍스트 형광펜. 서식과 음악 요소 버튼은 편집 도구 줄에 묶고, 본문과 제목의 왼쪽선을 맞춘다. |
| 본문에 넣는 스케치와 필기 도구 | 반영 | 글 사이의 독립 캔버스. 펜 4색·형광펜·지우개와 아래 문단 입력 복귀를 시안에 둔다. |
| 사진 첨부와 마크업 | 반영 | 본문 안 사진과 사진 위 필기 진입. 무료 계정은 잠금 아이콘을 눌러 PRO 안내를 확인한다. |
| 시스템 공유·스캔·협업 조작 | 범위 밖 | 시안은 doloop의 NOTES 셸과 기존 권한을 사용한다. |

레퍼런스는 [Apple 메모 시작하기](https://support.apple.com/guide/iphone/get-started-with-notes-iph9e04f3be2/ios)와 [그림 및 손글씨 추가](https://support.apple.com/en-az/guide/iphone/iphd939f0a1c/ios)를 대조했다. 예제 사진은 Shixart1985의 [기타 지판 사진](https://commons.wikimedia.org/wiki/File:Close-up_view_of_a_guitar_fretboard_showcasing_the_strings_and_frets.jpg)이며 [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)으로 배율·표시 영역을 조정하고 시안 마크업을 얹었다.

세 후보의 공통 제안은 활성 문단 바로 다음에 필기·사진을 넣고, 삽입 기준이 없을 때는 끝에 추가하는 흐름이다. 시안은 첫 문단과 이어쓰기 문단 사이를 예로 보여 준다. 390·768·1150·1280px에서 한 열 본문과 제목의 왼쪽선을 맞춘다. 편집기 폭은 최대 920px이고, 본문 제목 글자는 23~32px 범위에서 변한다. 뒤로·저장·편집 도구 누름 영역은 가로·세로 44px로 제안한다. 필기 영역은 가로 최대 520px·세로 100px, 예시 사진은 가로 최대 390px·세로 148px이다. 이 수치는 시안 비교 기준이다.

#### 기획 비교안

| 선택 | 추천 | 비교안 |
| --- | --- | --- |
| 도구 배치 | **A 상단.** 뒤로·저장 아래 한 줄. 모바일과 데스크톱에서 같은 위치에 서식·음악·필기·사진을 둔다. | B 하단은 제목과 본문이 위쪽에서 바로 시작한다. 모바일 키보드 및 짧은 창의 높이를 검증해야 한다. C 오른쪽은 768px부터 본문 옆 세로 도구 줄을 쓰고 390px에서 상단으로 돌아간다. 좁아지는 본문 폭과 위치 전환을 함께 검토한다. |
| U3-3 가져오기 | **A 명시적 가져오기와 복제.** `UPLOAD → 노트 작성 → 파일 가져오기`에서 로컬 `.md`·`.txt`를 선택해 저장 위치를 확인하고 새 노트를 연다. 기존 텍스트 자료는 뷰어의 `편집 노트로 복제`에서 원본을 보존한다. `자료 업로드`는 UX1-3a의 기존 자료 등록 동선으로 둔다. | B는 자료 업로드에서 텍스트 파일을 고르는 즉시 편집 노트로 변환한다. 조작이 줄고, 로컬 파일을 원본 자료로 보관하는 사용자의 의도는 추가 경로가 필요하다. |
| U3-5 저장 | **A 수동 저장.** 테두리 없는 아이콘과 `수정됨 · 미저장 → 저장 중… → 저장됨` 상태. 브라우저 시안에서는 충돌 상태와 나가기 확인도 볼 수 있다. | B는 2~3초 입력 중단 후 자동 저장에 수동 아이콘을 함께 둔다. 중복 저장, 조합 입력, 최신 draft 및 rev 충돌 조건을 명세에서 정해야 한다. |

#### 명세에 넘길 확인 사항

- 편집기 기준 코드는 `frontend/src/components/notes/BlockEditor.tsx:167,548-585,759-766,1202`의 dirty·저장·블록 헤더·평문 입력이다. `DocViewer.tsx:477-499,568-572`의 자료 권한·헤더·텍스트 미리보기와 `AnnotationLayer.tsx:44-120`의 필기 도구를 대조했다. 인라인 필기는 본문, 사진 위 필기는 첨부 주석이라는 저장 경계를 명세에서 검증한다. 기존 노트 표현 보존, IME·Enter·Backspace·삽입 위치·필기 뒤 입력 복귀, 사진 취소·권한·예약 응답 폐기를 명세에 적는다.
- `frontend/src/pages/NotesPage.tsx:491,1156`에는 무료의 자료 업로드 제한과 `kind: 'block'` 생성 진입이 있다. `src/main/kotlin/ulevelp/routes/NoteWorkspaceRoutes.kt:40-49,144-158`의 기존 생성 계약과 `NoteDocService.kt:349`의 1 MiB 본문 한도, `NoteFileService.kt:89`의 첨부 권한 가드를 대조했다. 명세에서 파일 원문과 변환 후 UTF-8 JSON 크기를 각각 검사하고 빈 파일·디코딩 실패·지원하지 않는 형식·한도·중복 생성·취소·계정 전환 실패의 처리와 복귀점을 정한다. `.md`의 렌더링 규칙과 `.txt`의 평문 보존을 구분하며, 원본 HTML 실행을 막고 새 노트의 본문과 원본 첨부 저장 여부를 검증한다.
- 브라우저 확인은 Edge Chromium에서 **4개 폭 × 3개 후보**의 도구 위치·가로 넘침과, 빈 노트 편집 → 필기 → 이어쓰기 → 사진 → 수동 저장, 무료 PRO 안내·Esc 포커스 복귀, `.md`·`.txt` 가져오기·용량 오류, 기존 자료 복제, 자동 변환안, 저장 충돌 및 다크 상태를 시안에서 조작했다. 사진·필기·저장·파일 선택은 예시 데이터로 시뮬레이션한다. 제품 실행·빌드·제품 테스트·Git 게시는 이 기획에서 수행하지 않았다.

#### UX1-3b 사용자 결정 (2026-12-08)

| 항목 | 확정한 방향 |
| --- | --- |
| 도구 배치 | **C 수정안.** 데스크톱에서는 편집기 오른쪽, 모바일에서는 편집기 하단을 기본으로 한다. 시안에서 390px는 하단, 768·1150·1280px는 오른쪽이다. 짧은 창·가상 키보드와 도구줄의 관계는 화면 계약에서 확인한다. |
| U3-3 가져오기 | **B 자동 변환.** `UPLOAD → 자료 업로드`에서 `.md`·`.txt` 파일을 선택하면 편집 가능한 노트로 바로 열고, 변환한 파일은 별도 원본 첨부로 저장하지 않는다. 기존 자료의 편집 노트 복제는 A안의 범위였다. 여러 파일이나 다른 형식이 섞인 선택, 무료 계정의 기존 자료 업로드 가드, 원문/변환 후 용량 초과, 생성 중 모달 취소·중복 선택은 명세에서 각 동작을 확정한다. |
| U3-5 저장 | **B 자동 저장 + 수동 저장 아이콘.** 입력이 멈추면 자동 저장하며 수동 저장도 제공한다. 시안은 2.5초로 예시했다. 명세에서 기본 대기 시간과 필요 시 설정 제공 여부를 정한다. 저장 요청량과 rev 증가를 줄이도록 입력 재개 시 타이머 갱신, 같은 내용의 중복 요청 방지, 저장 중 최신 수정 한 번만 후속 반영, IME 조합·충돌·실패 상태를 검토한다. |

- 사용자 선택 `C 수정안 / B / B`를 시안 기본 동작에 반영했다. 이전 비교안은 위의 기획 이력으로 보관한다. 새 시안은 시뮬레이션 자료이며, 명세는 §6에서 이어간다.
- 수정 후 Edge에서 기본 C안의 390px 하단과 768·1150·1280px 오른쪽 배치 및 가로 넘침을 확인했다. 자료 업로드의 `.md`·`.txt` 즉시 전환과 용량 오류 후 재선택을 눌러 봤다. 입력을 재개하면 자동 저장 대기가 다시 시작되고, 입력을 멈추면 저장 상태가 바뀌며, 수동 저장은 바로 시작하는 것을 시안에서 확인했다.
- UPLOAD 메뉴는 사용자가 보여 준 drawyourhtml 프로필 메뉴(`CloudControls.tsx:95-141`, `styles/app.css:632-678,976-998`)처럼 트리거 바로 아래 단일 팝오버에 왼쪽 정렬한 텍스트 행으로 표시한다. 행 전체가 클릭 대상이며 호버·키보드 포커스는 해당 행만 강조한다. HTML의 자료 업로드 모달 내 파일 예시 목록도 같은 구조를 사용한다. 기존 제품은 `NotesPage.tsx:609-618`, `NotesPage.module.css:311-338`에서 이미 단일 팝오버와 행 구조를 사용한다. Edge에서 네 가지 폭의 앵커 위치·행 배경·좌측 정렬, 방향키·Esc·바깥 클릭과 두 메뉴 진입을 확인했다. 이 기본 규칙은 doloop 로컬 규칙 사본과 [공통 config 원본·템플릿·프로젝트 사본](https://github.com/choise-hun/config/commit/13fafa2967fa2f6ae458e967c263730a3ce0eec5)에 적용했다.

## 6. 다음 세션 시작 지시

### UX1-3a 명세 및 계약 작성

```text
# 시니어 (Codex) - UX1-3a 명세 및 계약 작성
AGENTS.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.3·§3·§5·§6, 개발산출물/명세/UX1-3a_시안.html과 UX1-3a_시안_모바일.html을 읽고 진행한다.
- 선행 조건: PR #119 머지 커밋 295a0be가 최신 origin/main의 조상인지 확인하고, 브랜치·상태·diff를 확인해 기존 시안과 진행 기록을 보존한다.
- 이번 세션 범위: 확정 시안을 기준으로 NOTES 탐색, UPLOAD 2항목, 별 버튼의 AI 작업·생성, 코드 진행 탭과 기존 URL 호환, 업로드 안내·취소·포커스 계약을 실제 코드에 대조해 작성한다.
- 금지 범위: 제품·테스트 구현 및 빌드·테스트 실행, 미승인 Git 게시, 머지·배포, UX1-3b 이후 작업.
- 완료 조건: 개발산출물/명세/화면계약_NOTES워크스페이스.md와 UX1-3a_구현명세.md에 배치·상태·권한·오류·검증 기준을 기록하고 사용자 검토를 요청한다. 구현 착수는 명세 승인과 사용자 구현 지시 후다.
```

### UX1-3a 명세 작성 및 승인 (2026-12-08)

- `git fetch origin main`, `git merge-base --is-ancestor 295a0be origin/main`(종료 코드 0), `git rev-parse HEAD origin/main FETCH_HEAD`로 선행 머지를 확인했다. 세 참조 모두 `295a0beb94fe92dabd5303ac02537d7c8975a02f`다. 로컬 `main`의 기존 진행 기록과 HTML 두 파일을 보존했다.
- [화면 계약](../명세/화면계약_NOTES워크스페이스.md)과 [구현 명세](../명세/UX1-3a_구현명세.md)에 최종 시안과 현재 코드를 대조해 UI·URL·권한·오류·취소·포커스·수락 조건을 기록했다. 제품·테스트 코드 수정, 빌드·테스트 실행과 Git 게시는 이번 명세 세션 범위 밖이다.
- 명세 승인과 사용자의 구현 지시가 착수 조건이다.

```text
# 시니어 (Codex) - UX1-3a 구현
AGENTS.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.3·§5·§6, 개발산출물/명세/화면계약_NOTES워크스페이스.md, 개발산출물/명세/UX1-3a_구현명세.md와 확정 HTML 두 파일을 읽고 UX1-3a 구현을 진행한다.
- 선행 조건: 사용자 명세 승인과 구현 지시 확인. 최신 origin/main의 295a0be 조상 관계, 현재 브랜치·HEAD·status·diff를 확인한다. 기존 시안·진행 기록을 보존하며 main을 안전하게 fast-forward 동기화하고 step/UX1-3a에서 진행한다.
- 이번 세션 범위: NOTES 탐색, UPLOAD 두 항목, AI 작업·생성, 코드 진행 URL 호환, 업로드 안내와 취소·포커스를 승인본대로 구현하고 명세 §6을 검증한다.
- 금지 범위: UX1-3b 이후, 미승인 Git 게시, 머지·배포.
- 완료 조건: 기존 회귀와 로컬 앱 직접 조작, 시안 대조 및 결과 기록을 마친다. Git 게시 승인 범위에서 커밋·push·main 대상 PR과 게시 시점 CI 상태를 확인한다.
```

### UX1-3a 구현 및 게시 (2026-12-08)

- 사용자가 이 세션에서 확정 시안과 명세를 승인하고 UX1-3a 구현, 로컬 검증, 커밋·push·`main` 대상 PR 게시를 지시했다. 선행 PR #119는 `295a0be`에서 머지됐다. `origin/main`을 fetch한 뒤 조상 관계와 `git merge --ff-only origin/main`을 확인하고 `step/UX1-3a`에서 이어갔다.
- 기존 진행 수정과 명세·HTML 네 파일을 보존했다. 확정 HTML은 원문 그대로 게시 대상으로 삼았다. 구현·검증 근거 및 한계는 [UX1-3a 결과](../결과/UX1-3a.md)를 따른다.
- 소단계 CI 종료와 PR 머지는 사용자가 확인한다. 사용자 머지 확인과 `main` 동기화 뒤 UX1-3b 기획 검토를 시작한다. UX1-3b 명세 및 후속 구현·배포는 각각의 승인 범위를 따른다.

### UX1-3b 명세 및 계약 작성

```text
# 시니어 (Codex) - UX1-3b 명세 및 계약 작성
AGENTS.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.4·§3·§5의 UX1-3b 기록·§6, 개발산출물/명세/UX1-3b_시안.html, 개발산출물/결과/UX1-3a.md를 읽고 UX1-3b 명세 및 계약 작성을 진행한다.
- 선행 조건: §5의 사용자 결정 C 수정안 / B / B를 사용한다. PR #120 머지와 main 5aa19ef 동기화 기록을 기준으로 현재 브랜치·HEAD·status·diff를 확인하고 기존 변경을 보존한다.
- 이번 세션 범위: 데스크톱 오른쪽·모바일 하단 도구 배치, 텍스트·필기·사진, .md/.txt 자동 변환, 입력 중단 후 자동 저장과 수동 저장 보조를 현재 코드와 대조해 화면 계약·구현 명세에 작성한다.
- 금지 범위: 제품·테스트 구현과 빌드·테스트 실행, 미승인 커밋·push·PR, 머지·배포.
- 완료 조건: 반응형 배치, 권한과 기존 노트 호환, 파일·본문 한도, 저장·취소·충돌의 계약과 검증 기준을 기록해 명세 검토에 제출한다.
```

### UX1-3b 명세 작성 완료 및 구현 재개 지시 (2026-12-08)

- `git status --short --branch`, `git rev-parse HEAD origin/main`, `git show -s`, `git diff`로 로컬 `main`·추적 `origin/main`의 PR #120 머지 `5aa19efb33d8defc46c373c90d34818e8cf49db6`와 기존 변경을 확인했다. 이 세션의 확인 범위는 로컬 참조다. 확정 HTML과 기존 진행 기록을 보존했다.
- [화면 계약](../명세/화면계약_노트편집기.md) `UX1-3b-screen-r1`과 [구현 명세](../명세/UX1-3b_구현명세.md) `UX1-3b-spec-r1`에서 사용자 확정안 C 수정안 / B / B를 코드와 대조하고 화면·본문·권한·저장·실패 수락 기준을 작성했다. 두 문서와 확정 HTML의 정확한 내용 확인은 아래 SHA-256을 기준으로 한다.
- 이번 세션은 문서 정적 검토와 diff 확인으로 마쳤다. 제품·테스트 코드, 빌드·테스트, 커밋·push·PR은 구현 세션 범위다. 아래 멘트의 제출 전에는 UX1-3b 구현 및 게시가 승인 대기 상태다.

```text
# 시니어 (Codex) - UX1-3b 구현
AGENTS.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.4·§5·§6, 개발산출물/결과/UX1-3a.md, 아래 UX1-3b 승인 대상 문서를 읽고 구현을 진행한다.
- 승인 대상: 개발산출물/명세/화면계약_노트편집기.md UX1-3b-screen-r1 (SHA-256 9f061ee85814a90daf0d5fc7c7451a71aacc50a4acaeb6fc4cdf8798948efc94), 개발산출물/명세/UX1-3b_구현명세.md UX1-3b-spec-r1 (SHA-256 bbe97f46271180b5155a57bd29fa653448a77f46de610e4317500a99a27bd78a), 개발산출물/명세/UX1-3b_시안.html (SHA-256 d4d139948386c7b03add7e8c66dd8c813902d9856d32be2bbc5af78137860f05).
- 승인: 사용자가 이 멘트를 제출한 것은 여기에 명시된 명세·계약과 구현 범위를 승인한 것이다. 같은 범위의 승인을 다시 묻지 말고 구현에 착수한다. 문서 리비전이 달라졌거나 범위 밖 제품 결정·계약 변경이 필요한 경우에는 해당 차이만 사용자에게 확인한다.
- 선행 조건: 현재 브랜치·HEAD·status·diff 및 승인 문서 리비전을 확인한다. git fetch origin main 뒤 PR #120 머지 5aa19efb33d8defc46c373c90d34818e8cf49db6가 origin/main의 조상인지 확인한다. 기존 진행 기록·시안·명세 및 다른 변경을 보존하며 main을 안전하게 fast-forward 동기화하고 step/UX1-3b에서 구현한다.
- 이번 세션 범위: C 수정안 배치, 연속 텍스트·필기·사진과 구형 노트 호환, 뒤로·저장 아이콘, 2.5초 자동 저장·수동 저장과 rev 충돌 처리, 단독 .md/.txt 자동 변환 및 권한·실패 처리, §6 검증을 완료한다.
- Git 처리: 승인된 UX1-3b 명세·시안·진행/결과와 구현·검증 변경만 커밋하고 작업 브랜치를 push해 main 대상 PR을 생성 또는 갱신한다. 최신 HEAD와 게시 시점 CI 상태·도착한 리뷰를 확인한다. CI 종료 확인과 머지는 사용자가 맡는다.
- 금지 범위: 별도 승인 없는 UX-1 통합 마감, UX-2, 범위 밖 계약 변경, 머지·배포.
- 완료 조건: 명세 §6의 실패 재현과 검증, 로컬 앱 직접 조작·시안 대조, 결과 문서 작성, 자체 diff 검토와 범위 내 결함 수정, PR 링크·최신 커밋·CI/리뷰 상태 및 미실행 범위·다음 세션 멘트 보고.
```

### UX1-3b 구현·검증 및 게시 (2026-12-08)

- 사용자가 §6의 구현 멘트를 제출해 `UX1-3b-screen-r1`·`UX1-3b-spec-r1`·확정 HTML과 구현·검증·커밋·push·main 대상 PR을 승인했다. 착수 전 세 SHA-256이 모두 일치했다. `git fetch origin main`, `git merge-base --is-ancestor 5aa19efb33d8defc46c373c90d34818e8cf49db6 origin/main`, `git merge --ff-only origin/main`으로 선행 관계를 확인하고 작업 브랜치를 만들었다.
- 기존 진행 기록·시안·명세를 보존했다. C 수정안·본문/사진 저장·텍스트 변환을 구현하고 실패 재현, 브라우저·격리 API/DB 검증과 로컬 앱 조작을 기록했다. 검증 범위와 미확인은 [UX1-3b 결과](../결과/UX1-3b.md)를 따른다.
- 소단계 CI 종료 확인 및 PR 머지는 사용자가 맡는다. UX-1 통합 마감은 UX1-3b PR의 실제 머지 확인, `main` 안전 동기화, 별도 승인 뒤 시작한다.

### UX-1 통합 마감 완료 및 UX2-1 착수 지시 (2026-12-08)

- PR #118~#122(`UX1-1`~`UX1-3b` + `TRAILS 기록`) 모두 `main`(`9a4468b`)에 머지된 상태에서 주니어 4단계 통합 마감([PR #123](https://github.com/choise-hun/doloop/pull/123), `step/UX1-closeout`)을 수행했다.
- `PF3-09`(`test/e2e/layout/profile.spec.js`)의 과거 날짜·`summary` 누락 모의 응답을 TRAILS 기록 계약에 맞게 수정해 단독 통과(1.6s)시켰고, `npm run build` 통과, `npm test` 591/594(Windows 기존 환경 차이 3건), `npm run test:e2e` 1257/1259(`PF3-09` 수정 후 통과, `NA-4` Windows 클립보드 CRLF 별건), `LAYOUT_SHOTS=1 test/e2e/layout/` 759/759 통과 및 4폭+다크 Q1~Q13 검토를 완료했다. PR #123 `full-e2e` CI([run 47997741026](https://github.com/choise-hun/doloop/actions/runs/47997741026))에서 `Test (Node 22)`·`E2E XSS & CSP` 16/16·`Docker build & smoke test`·`CI ok` 모두 통과했다([결과/UX-1.md](../결과/UX-1.md)).
- 다음은 PR #123 머지 후 `UX2-1`(FEED 확정 시안 복원 + Spotify 셸) 시안·명세 착수 단계다.

```text
# 시니어 (GPT-6.1 Sol) - UX2-1 기획
AGENTS.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.5·§6, 개발산출물/결과/UX-1.md를 읽고 UX2-1 기획·시안 및 명세 작성을 진행한다.
- 선행 조건: UX-1 통합 마감 PR의 실제 main 머지 확인 및 git fetch origin main → git merge --ff-only origin/main 안전 동기화. 기존 로컬 stash(preserve-user-notes-and-trails-drafts) 필요 시 확인.
- 이번 세션 범위: FEED(CommunityPage) 확정 시안 복원 + Spotify 셸, 84일 집계·내 공유 폴더 프로필 이동, #episodeShareDialog G9a 해소에 대한 시안 대조 및 화면 계약·구현 명세 작성.
- 금지 범위: 제품·테스트 구현 및 빌드·테스트 실행, UX2-2 이후 작업, 미승인 Git 게시, 머지·배포.
- 완료 조건: 시안·화면 계약(화면계약_FEED.md)·구현 명세(UX2-1_구현명세.md) 작성 및 사용자 검토 요청.
```

### UX2-1 기획·시안 및 명세 확정 (2026-12-08)

- 선행 [PR #123](https://github.com/choise-hun/doloop/pull/123)(`step/UX1-closeout`)의 `main` 머지(`c7be3f7`)를 확인하고 로컬 `main`을 `git fetch origin main` → `git merge --ff-only origin/main`으로 안전 동기화했다. 기존 로컬 stash(`preserve-user-notes-and-trails-drafts`)는 보존 상태다.
- **사용자 확정 (2026-12-08):**
  1. [UX2-1_시안.html](../명세/UX2-1_시안.html) 확정 — 전 레일 `<` `>` 글래스 버튼(`22px` SVG / 시안 `24px` 기호), 최근 공유된 연습 기록 카드 동일 크기, **FEED 선반 좌측 색 띠 제거** 기본 적용.
  2. **`U4-1` A안 확정** (FEED 헤더 우측 `IconButton` `share: Share2` + `LOGS` 탭 상단 `내 연습 공유하기 →` 링크), **`#communityTitle` `'FEED'` 확정**.
  3. **앱 전체 좌측 색 띠 일괄 제거**는 `UX2-1` 범위에서 분리해 **별도 정리 PR**로 후속 처리하기로 확정(10개 페이지 CSS + 규칙 개정 + layout spec 5개 파일 갱신; 홈 활성 항목 `inset 4px`·플레이어 편집 모드 강조선 2곳은 유지 권장).
- 제품·테스트 코드 수정, 빌드·테스트 실행, Git 게시는 이번 기획·명세 세션에서 수행하지 않았다.

```text
# 시니어 (Gemini 임시운용) - UX2-1 구현
GEMINI.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.5·§6, 아래 UX2-1 승인 대상 문서를 읽고 UX2-1 구현을 진행한다.
- 승인 대상: 개발산출물/명세/UX2-1_시안.html (SHA-256 b8a2dc77f060a0560548405c03d9df18182e9ef05c9d02c704ea2d00b8d9cf68), 개발산출물/명세/화면계약_FEED.md UX2-1-screen-r1 (SHA-256 bff94371ad7ed95cde38d897df16414469580707a8e09daee134e6c669af4b46), 개발산출물/명세/UX2-1_구현명세.md UX2-1-spec-r1 (SHA-256 b2137d277d4408eba162f03f9760e01b3e20baee37e9a5a963334b058f6b829b).
- 선행 조건: main(c7be3f7) 안전 동기화 및 기존 문서·시안·stash 보존 후 step/UX2-1 브랜치에서 작업한다. 승인 대상 SHA-256 일치 확인.
- 이번 세션 범위: FEED 확정 시안 복원(패턴 표지·18px 제목·모두 표시 제거·FEED 선반 좌측 색 띠 제거·전 레일 22px SVG <> 글래스 버튼·최근 기록 카드 동일 크기) + Spotify 셸(상단 검색 필·모두/LOGS 필 칩·FEED 제목·owner 톱니 아이콘·U4-1 A안 공유 진입), 84일 연습 집계·내 공유 폴더 프로필 단일화 및 해시 리다이렉트, #episodeShareDialog DialogCloseButton 전환 및 푸터 취소 제거(G9a known 삭제), 명세 §6 수락 검증 및 로컬 앱 직접 조작·시안 대조.
- 금지 범위: UX2-2 이후 작업, 앱 전체 좌측 색 띠 일괄 제거(별도 정리 PR), 백엔드/DB 변경, 미승인 범위 밖 계약 변경, 직접 머지·배포.
- 완료 조건: 표적 테스트·npm test·npm run build·로컬 조작·결과/UX2-1.md(P2 시안 대조표·F1~F5) 기록 후 커밋·push·main 대상 PR 생성 및 게시 시점 CI 상태 보고.
```

### UX2-1 구현·검증 및 다음 단계 (2026-12-08)

- 사용자 승인 범위는 위 세 SHA-256과 UX2-1 구현·표적 검증·결과 기록·커밋·작업 브랜치 push·`main` PR 게시다. `c7be3f7`에서 `step/UX2-1`을 만들고 승인 문서·시안과 기존 stash를 보존했다.
- 결과와 재현 경로는 [UX2-1 결과](../결과/UX2-1.md)에 기록했다. 공통 공유 아이콘 표의 중앙 config 반영은 `9bf5fde`다.
- 다음 작업은 UX2-1 PR의 실제 머지 확인 후 `main`을 안전하게 동기화하고 시작한다. 현재 변경·stash를 먼저 확인한다.

```text
# 시니어 (Codex) - UX2-2 명세 및 계약 작성
AGENTS.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.6·§6, 개발산출물/결과/UX2-1.md를 읽고 UX2-2 명세 및 계약 작성을 진행한다.
- 선행 조건: UX2-1 PR 머지를 확인하고 브랜치·HEAD·status·diff·stash를 점검한다. 사용자 변경을 보존하고 main을 origin/main에 안전하게 동기화한다.
- 이번 세션 범위: 운영 큐레이션 목록과 생성·편집의 데스크톱 모달·모바일 하단 시트를 설계한다. 공개·삭제·저장 및 곡 모으기 동작과 768×600 검증 기준을 시안·화면 계약·구현 명세에 기록한다.
- 금지 범위: 소스·테스트 구현, 빌드·테스트 실행, Git 게시, 머지·배포.
- 완료 조건: UX2-2 시안과 화면계약_운영큐레이션.md, UX2-2_구현명세.md를 작성하고 사용자 검토를 요청한다.
```

### UX2-2 시안·화면 계약·구현 명세 확정 (2026-12-08)

- 선행 [PR #124](https://github.com/choise-hun/doloop/pull/124)(`step/UX2-1`)의 `main` 머지(`5b270220c6d3bd340b66ef7be61fecf21dde2390`)를 확인하고 로컬 `main`을 `git pull --ff-only origin main`으로 안전 동기화했다. 기존 로컬 stash 5건(`preserve-user-notes-and-trails-drafts` 포함)은 그대로 보존했다.
- **사용자 확정 (2026-12-08):**
  1. [UX2-2_시안.html](../명세/UX2-2_시안.html) 확정 — 머리 외곽 박스 없는 `공개` 스위치+`X`, `#communityOpsBack` 테두리 없는 `←` 아이콘 버튼, 곡 행 우상단 테두리 없는 위/아래 아이콘 버튼, 생성 모달 `종류` 화살표 우측 여백 정렬, 모달 상단 빈 메시지 줄 숨김 적용.
  2. **`U5-1`:** 추천 A(저장 후 모달 유지) + 성공 문구에서 `✓` 제거 및 빨간 글자(`--bad`)로 표시(`'저장했어요'`, `'만들었어요. 곡을 넣고 공개하세요.'`, `'공개했어요'`, `'비공개로 바꿨어요'`, `'삭제했어요'`).
  3. **`U5-2`:** 추천 A(단일 주소/11자 ID 빠른 추가 `#opsAddVideo` 유지).
  4. **`U5-3`:** 추천 A(`drawyourhtml` 사용 불가 판정, 로컬 HTML 시안 확정).
- 제품·테스트 코드 수정, 빌드·테스트 실행, 커밋·push·PR·머지·배포는 이번 명세 세션에서 수행하지 않았다.

```text
# 시니어 (Gemini 임시 운용) - UX2-2 구현
GEMINI.md, 개발산출물/진행_UX1_UX2_구조개편.md §2.6·§6, 개발산출물/결과/UX2-1.md, 아래 UX2-2 승인 대상 문서를 읽고 UX2-2 구현을 진행한다.
- 승인 대상: 개발산출물/명세/UX2-2_시안.html (SHA-256 d84a08f5c1618eeb6803ebcf0181a2ca0dcf1cb683f10dd0817f5f745b18dae9), 개발산출물/명세/화면계약_운영큐레이션.md UX2-2-screen-r1 (SHA-256 35fa0ab6ad932cb4b19e4e51de44bc0d5be3618e3adda4ffcdf1213179bf881d), 개발산출물/명세/UX2-2_구현명세.md UX2-2-spec-r1 (SHA-256 2893de611297fd093b627f3985efc78a3f123bb1fc01ddb797d423e89bf2c15a).
- 승인: 사용자가 이 멘트를 제출한 것은 위 세 문서와 메뉴얼 변경 예고 표, 구현·검증·소단계 Git 게시 범위를 승인한 것이다. 같은 범위의 승인을 다시 묻지 말고 구현에 착수한다.
- 선행 조건: 현재 브랜치·HEAD·status·diff·stash를 확인하고 기존 문서·시안·stash를 보존한 뒤 main(5b27022)에서 step/UX2-2 브랜치를 분기한다. 승인 대상 SHA-256 일치 확인.
- 이번 세션 범위: OpsFolders.tsx·Ops.module.css·CommunityPage.tsx(#communityOpsBack 아이콘화)의 데스크톱 포털 모달/모바일 하단 시트 전환(머리 외곽 박스 없는 공개 스위치+X, 본문 정보/곡 n/50+우상단 위아래 아이콘/곡 모으기+⚙ 검증 채널, 푸터 삭제/통합 저장, 성공 문구 ✓ 제거+빨간 글자, GR-2 버블링 차단), test/e2e/ops.spec.js·layout/settings.spec.js 갱신 및 768×600·390px E2E 추가, 로컬 앱 직접 조작·시안 대조·결과/UX2-2.md 기록 후 커밋·push·main 대상 PR 게시.
- 금지 범위: 백엔드/DB 변경, UX-2 통합 마감, 미승인 범위 밖 계약 변경, 직접 머지·배포.
- 완료 조건: 명세 §6 V1~V7 검증, 결과/UX2-2.md(P2 시안 대조표·F1~F5) 작성, 자체 diff 검토, PR 링크·최신 커밋·게시 시점 CI 상태 및 다음 세션 멘트 보고.
```

### UX2-2 구현·검증 및 후속 단계 (2026-12-08)

- 사용자가 제출한 `# 시니어 (codex) - UX2-2 구현` 지시로 세 승인 SHA-256, 메뉴얼 변경 예고 표, 구현·검증·소단계 Git 게시가 승인됐다. PR #124의 머지와 원격 `main 5b27022`를 확인하고 `step/UX2-2`를 분기했다. 착수 전 진행 문서·시안과 stash 5건을 확인했다.
- 구현·V1~V7 실행·P2 캡처·F1~F5 조작 결과는 [UX2-2 결과](../결과/UX2-2.md)에 있다. 승인된 Git 처리 범위는 작업 브랜치 커밋·push·`main` 대상 PR 게시와 게시 시점 CI·도착 리뷰 확인이다.
- 다음 착수는 UX2-2 PR 실제 머지 확인과 `main`의 안전 동기화 후 `UX-2` 통합 마감이다. `.team_docs/프롬프트_템플릿_4단계.md` 4단계와 이 파일 §4를 따라 `UX2-1`·`UX2-2` 결과를 통합한다. `npm run build:app`, `npm test`, 전체 Playwright E2E, 영향 화면의 4폭+다크 캡처·Q1~Q13, `결과/UX-2.md` 및 통합 마감 PR의 최신 HEAD CI·리뷰를 확인한다.

### UX2-2 PR #125 리뷰 수정 (2026-12-08)

- 사용자가 승인한 범위는 [P2 리뷰](https://github.com/choise-hun/doloop/pull/125#discussion_r4838127082)의 수정·검증 및 `step/UX2-2` 커밋·push다. 기준 HEAD는 `ac8a924`이다.
- `settings.html`의 검증 채널 톱니가 모달을 즉시 닫아 미저장 값이 유실됐다. 기존 닫기 확인을 적용하여 취소하면 해시와 초안을 유지하고, 수락하면 창을 닫고 검증 채널에 포커스를 둔다.
- `ops.spec.js`의 새 회귀 테스트는 수정 전 확인 없이 해시가 바뀌어 실패했다. 수정 후 `npm run build`와 `npx playwright test test/e2e/ops.spec.js --workers=4`(Chromium 33/33)가 통과했다. 전체 E2E는 UX-2 통합 마감에서 확인한다.

### UX-2 통합 마감 완료 (2026-12-08)

- PR #124(`UX2-1`)·PR #125(`UX2-2`) 모두 `main`(`b424bea`)에 머지된 상태에서 주니어 4단계 통합 마감(`step/UX2-closeout`)을 수행했다.
- `npm run build:app` 통과(`2464 modules transformed`), `npm test` 591/594(Windows CRLF 체크아웃 기존 차이 3건), `npm run test:e2e` 1273/1274(`NA-4` Windows 클립보드 CRLF 별건), `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/` 768/768 통과 및 영향 화면 4폭+다크 Q1~Q13 검토를 완료했다([결과/UX-2.md](../결과/UX-2.md)).
- 다음 작업은 본 통합 마감 PR 머지 후 별도 정리 PR(앱 전체 좌측 색 띠 일괄 제거) 또는 운영 배포·실서버 확인이다.

### SB-1 앱 전체 좌측 색 띠 제거 — 구현·검증 완료 (2026-12-08)

- PR #126의 `main` 머지(`b345df2`)를 확인하고 로컬 `main`을 fast-forward했다. 시작 시 작업 트리는 깨끗했고 이 PC의 stash는 0건이었다.
- 산출물: [시안](../명세/SB-1_시안.html) · [화면 계약](../명세/화면계약_좌측색띠제거.md) · [구현 명세](../명세/SB-1_구현명세.md). 제거 대상은 앱 24곳과 크롬 확장 1곳이다.
- 사용자 지시로 UX2-1 기록의 "홈 `inset 4px`·PLAYER 편집 강조선 유지 권장"은 폐기하고 두 곳을 제거 범위에 넣었다.
- drawyourhtml `list_projects`는 성공했으나 접근 가능한 프로젝트가 0건이다. 사용자는 로컬 HTML 시안을 보고 D1~D4를 모두 A로 확정했고, 면과 테두리가 너무 진하고 두껍다고 지적했다. 면은 현행 홈 바탕색, 테두리는 옅은 1px로 낮춘 r2 시안을 2026-12-08 사용자가 확정했다.
- 사용자가 구현, 명세 §2 문서 개정(`~/config` push 포함), 검증, 소단계 Git 게시를 승인했다. `step/SB-1`에서 25곳을 제거하고 `DR-11`·`G10` 검사를 추가했다.
- `npm test` 595/595, 전체 E2E 1320/1321, layout 814/815. 남은 실패 2건은 이번 변경이 만든 것이 아니다([결과/SB-1 §4](../결과/SB-1.md#4-검증)).
- Q1~Q13 사용자 판정 완료. 서랍 `✕` 위치와 영어 머리줄 3줄은 사용자 지적으로 고쳤다([결과/SB-1 §3](../결과/SB-1.md#3-시안-대조와-q1q13)), PR 머지. 운영 배포는 [상용 서비스 계획](../../계획/상용_서비스_계획.md)의 대기 목록에 연결했다.
- 이 파일의 다음 구현 작업은 없다.
