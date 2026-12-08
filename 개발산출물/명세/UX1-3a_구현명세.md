# UX1-3a 구현 명세

2026-12-08 · 사용자 명세 승인 · 기준 `main` `295a0beb94fe92dabd5303ac02537d7c8975a02f`

[화면 계약](화면계약_NOTES워크스페이스.md)과 확정 HTML 두 폭을 따른다. 범위는 NOTES 탐색, UPLOAD 두 항목, 별의 AI 작업·생성, 코드 진행 페이지의 NOTES 보기, 자료 업로드 안내·취소·포커스다. 편집기 본체·문서 뷰어 재설계, 마크다운 변환, 신규 API·스키마, UX1-3b 이후, 머지·배포는 범위 밖이다. 편집기에서는 기존 이미지 모달의 cancel 가드와 연결 검증만 다룬다.

## 1. 기준 코드와 설계 전제

| ID | 대조 결과 및 근거 | 구현 계약 |
| --- | --- | --- |
| P1 | `frontend/src/pages/NotesPage.tsx:490–583,827–899`에 헤더 3개 액션, 인라인 AI 폼·작업 띠, 목록 제목·필터가 있다. `frontend/src/components/notes/NoteFolderNav.tsx:53–118`에 데스크톱/모바일 코드 진행 링크와 용량 막대가 있다. `NotesPage.module.css:505–515`, `frontend/src/components/notes/notes.module.css:149–219`에 961px 전환 | 노트북·코드 진행 상단 셸의 제목·보기 링크를 공유한다. 기존 폴더·목록 동작은 해당 본문에서 유지 |
| P2 | `frontend/src/App.tsx:47–48` 두 주소. `frontend/src/components/layout/AppShell.tsx:19–21,72`에 코드 진행에서 NOTES 활성 매핑. `scripts/build-app-web.mjs:8–12`, `test/app_web_bundle.test.js:38–48`에 독립 엔트리 계약 | 주소·라우트·서버/앱 엔트리 집합 보존. 공유는 제목 영역으로 제한하고 두 페이지의 상태와 기능 로직은 각 소유 페이지에 둔다 |
| P3 | `frontend/src/pages/NotesPage.tsx:134–190,205–325,331–403`의 분석·조회·최신 태그 참조·5초 폴링·경과 타이머. 기존 노트 목록·작업 일부는 UID/시퀀스만 비교하고, 생성 완료는 요청 후 같은 세션인지 확인하지 않는다. `frontend/src/lib/auth.ts:755,786`에 세대 조회와 auth hook | 효과 수명은 트리거/계정에 고정. 아래 §3의 generation·시퀀스·요청 수명으로 비동기 결과 보호 |
| P4 | `frontend/src/components/notes/NoteUploadDialog.tsx:517–550`은 이미 형식 목록용 details를 갖지만 한도·선택 안내가 상시 노출되고 dialog cancel에 대상 가드가 없다. `frontend/src/styles/tokens.css:249–256`에 전역 focus-visible·hidden 규칙 | 기존 details 확장, 업로드/중첩 보호. 실제 계산 스타일과 Red는 구현 세션에서 확인 |
| P5 | `src/main/kotlin/ulevelp/routes/NoteRoutes.kt:22–79`는 인증 사용자로 요청하며 jobs는 공용 노트/진행 작업 DTO다. `src/main/kotlin/ulevelp/service/NoteService.kt:44–92,560–607`에 두 작업 종류·상태·소유자 조회. `NoteDocService.kt:145–162`, `NoteFileService.kt:63–109`, `TierService.kt:52–75,294–347`에 파일·문서·노트북 권한/한도 | 기존 데이터와 오류 계약을 사용. 별로 재배치하면서 코드 진행 이력을 보존하고 유형별 재시도를 구별 |
| P6 | `frontend/src/components/account/AuthDialog.tsx:26–31`은 하위 cancel 가드와 stopPropagation을 이미 갖는다. `GuidedSettingsDialog.tsx:97–101`도 기존 패턴이다 | 진행 기록의 여섯 개 경로를 대조하되 기존 AuthDialog 가드·인증 pending 동작 보존. 신규 AI 모달에도 동일 패턴 적용 |

## 2. 기존 데이터 및 URL 계약

| 사용자 동작 | 요청·응답·권한 |
| --- | --- |
| 노트북 목록·변경 | `GET/POST /api/v1/note-folders`, `PATCH/DELETE /api/v1/note-folders/{id}`, `PUT /api/v1/note-folders/order`. 생성 `{name,color}` → 201 `{folder}`, 재정렬 `{ids}`. 기존 개수·색·이름·순서, 한도 및 사용자 소유권 유지. `NoteWorkspaceRoutes.kt:69–133`, `NoteFolderService.kt:19–34`, `frontend/src/lib/apiClient.ts:1824–1855` |
| 혼합 목록·문서 생성 | `GET /api/v1/notes[?tag=…]`, `GET /api/v1/note-docs`의 본인 DTO를 기존 `workspaceItems`로 결합한다. `POST /api/v1/note-docs {kind:"block" 또는 "document",title,folderId}` → 201 `{doc}`. 최대 300자 제목, 기본 노트북은 `folderId:null`, 이 단계는 초기 `body`를 넣지 않는다. 성공한 block은 `note.html?doc=<id>`로 이동. `NoteWorkspaceRoutes.kt:134–158`, `NoteDocService.kt:40–71,145–162`, `frontend/src/lib/noteWorkspace.mts:213–274`, `frontend/src/pages/NotesPage.tsx:1036–1084` |
| 자료 전송·첨부 | `POST /api/v1/note-docs/{docId}/files` multipart `file` 또는 Drive 전송 뒤 `{storage:"drive",storageKey,fileName,mime,sizeBytes}` → 201 `{file}`. 파일과 문서 조회·삭제는 기존 경로. 기존 문서 첨부는 문서를 새로 만들지 않는다. `NoteWorkspaceRoutes.kt:193–218`, `NoteFileService.kt:63–109,175–203`, `frontend/src/lib/apiClient.ts:1903–1956` |
| AI 작업·요청 | `GET /api/v1/notes/jobs` → 200 `{jobs}`. `id,kind,url,tags,status,memo,startSec,endSec,error,noteId,createdAt,startedAt,finishedAt`을 기존 표시에 사용. `POST /api/v1/credits/estimate {kind:"note",url,startSec?,endSec?}` → `{estimatedCredits,reserveCredits}`. `POST /api/v1/notes/analyze {url,tags,memo,startSec?,endSec?}` → 202 `{jobId,status,reservedCredits}`. URL은 YouTube 정규화, 태그 기존 순서/허용 목록(1~6), 메모 trim(최대 2000자), 구간은 지정한 값만 초 단위. `NoteRoutes.kt:28–62`, `NoteService.kt:44–92`, `CreditService.kt:101`, `frontend/src/lib/apiClient.ts:1707–1769` |
| 코드 진행 | `GET/POST /api/v1/progressions`, 기존 수정·삭제·분석 API. 로그인한 사용자 데이터, 비로그인 시 공용 시드. 직접·붙여넣기·영상 진입과 취향·검색·정렬·연주 모두 보존. `frontend/src/pages/ProgressionsPage.tsx:84–183,247–447`, `frontend/src/lib/apiClient.ts:1998–2068`, `src/main/kotlin/ulevelp/routes/ProgressionRoutes.kt:25–95` |

- 401은 기존 로그인 안내. 무료는 파일·노트북·AI 각 서버 권한을 독립 적용한다. 403 `TIER_UPGRADE_REQUIRED`, `NOTE_DOC_LIMIT_EXCEEDED`, `NOTE_FOLDER_LIMIT_EXCEEDED`, 413 `FILE_QUOTA_EXCEEDED`는 기존 매핑과 한도/복구 안내. 404 소유권/누락 폴더는 기존 흐름(블록 작성은 기본 노트북 재선택 안내와 목록 재조회). 지원하지 않는 파일·형식은 `INVALID_NOTE_FILE` 및 기존 검사, 크기·개수는 `NOTE_FILE_TOO_LARGE`·`NOTE_FILE_COUNT_EXCEEDED`를 기존 변환기로 표시. 서버 인증·`user_id`·기존 앱 격리는 그대로 적용한다. `frontend/src/lib/noteWorkspace.mts:170–209`, `TierService.kt:229–237,294–347`, `NoteDocService.kt:313–320`, `NoteFileService.kt:198–203`.
- `notes.html?folder=none`은 기본, UUID는 해당 노트북, 미지정/형식 오류는 전체. 유효 UUID가 실제 내 목록에 없는 경우 목록 조회 성공 뒤 전체를 표시한다. 일시적 조회 오류를 폴더 미존재로 처리하지 않는다. 폴더 선택의 히스토리와 다른 쿼리를 유지한다. `note.html?id=<id>`는 영상 노트, `?doc=<id>`는 문서/블록 노트다.
- `progressions.html`의 `scope=all|reference|analysis`, 미지정/잘못된 값의 합산, 유효 `#p-<id>` 우선 및 `?id=` 행 펼침, `#progTaste`를 유지한다. 필터 조작은 기존 replace 의미로 `scope`만 변경하고 다른 쿼리·해시를 보존한다. 일치하고 현재 범위에 보이는 행만 기존 동작대로 연다. 기존 진입을 리다이렉트하거나 가짜 demo id로 링크하지 않는다. `ProgressionsPage.tsx:43–52,159–166,430–446`, `frontend/src/components/progressions/ProgressionRow.tsx:42–62`.
- HOME의 보기·취향 링크, 노트 상세의 분석 범위 링크, 연습실의 `?scope=all#p-…` 복귀를 그대로 연결한다. `frontend/src/pages/HomePage.tsx:654,716–717,1097,1183`, `frontend/src/pages/NoteDetailPage.tsx:306–309`, `frontend/src/components/progressions/model.mts:483`.

## 3. 상태 수명과 불변 조건

1. **팝오버·대화상자.** 일반 대화상자 상태는 단일 활성 경로로 관리한다. UPLOAD는 항목을 고를 때 즉시 닫고, 모달 복귀 대상으로 항상 화면의 UPLOAD 버튼을 저장한다. 별은 작업/생성 상태 사이에 모달 하나를 유지한다. 최초 표시 때만 포커스를 바꾸고, 작업 폴링/경과 타이머의 재렌더가 초점을 빼앗지 않는다. 버림 확인은 실제 사용자 입력 변경을 기준으로 하며 단순 안내 펼침과 파일 선택창 취소는 확인을 열지 않는다. 전송 중 닫기·중단은 §4를 따른다.
2. **소유 세션.** UID와 `auth.getSessionGeneration()` 조합을 캡처한다. 세션 전환·언마운트에서 이전 요청 시퀀스/타이머를 무효화하고, 지원하는 읽기·파일 전송에는 AbortController를 사용한다. API 클라이언트가 signal을 받지 않는 호출도 결과·오류·finally의 상태 변경과 후속 조회/이동 이전에 소유 세션 및 최신 요청을 대조한다. 생성·Estimate는 폼 수명 및 최신 요청도 확인한다. 로그아웃과 같은 UID의 재로그인까지 포함해 작업·크레딧 캐시·폼·선택 파일·권한 메시지를 정리한다. 세션 교체 직후부터 이전 값을 화면에 렌더링하지 않는다.
3. **조회·경합.** 문서·폴더·영상 노트는 성공을 각각 추적한다. 조회 실패 시 빈 데이터로 덮지 않고 마지막 성공 데이터(동일 세션만)와 오류/다시 불러오기를 제공한다. 폴더 변경 중 이전 조회 결과가 새 순서·개수·이동 결과를 덮지 않도록 기존 폴더 쓰기 시퀀스를 유지한다. 작업 폴링은 활성 작업이 있으면 5초에 한 번, 작업 모달 닫힘과 무관하게 계속한다. 일시 오류 때 같은 세션의 기존 활성 작업이 있으면 다음 조회 기회를 유지한다. 다시 열기·수동 조회·새 제출이 타이머를 중복 생성하지 않는다. 완료 전환 시 최신 태그 기준으로 노트를 갱신한다.
4. **AI 생성·재시도.** 기존 `checkNoteRange`, `rangeBody`, `retryDraft`, `jobStage`, `describeAnalyzeRequestError`를 사용한다. 기본 태그, 기존 옵션 접힘, 크레딧 및 BETA 기능 안내를 생성 폼 안에서 유지한다. 전역 NOTES의 기존 BETA 표시는 유지한다. 동시 제출을 ref로 막고, 처리 중에는 생성/재시도를 잠근다. 블록 생성 요청이 진행 중인 동안 명시적 닫기를 잠그고, 세션 이탈·언마운트 뒤 늦은 성공으로 편집기를 열지 않는다. 202이면 접수 메시지·작업/잔액 갱신 후 작업 목록으로 이동. 실패면 폼 유지, 402 부족·403 권한·404 영상 고지·503 분석 서비스 가용성 오류는 기존 매핑 사용. 생성 폼을 닫는 행위가 이미 접수된 서버 작업을 중단했다는 표시로 이어지면 안 된다. 기타 오류와 재시도는 `frontend/src/lib/jobError.mts:65–90`, `frontend/src/pages/NotesPage.tsx:331–399,735–821`을 따른다.
5. **새 조회 상태에 따른 코드 진행.** 코드 진행 진입은 노트북의 조회나 AI 폼 초기화를 실행하지 않는다. 세션 전환 시 진행 목록 및 작업을 이전 세션 응답으로 덮지 않는다. `scope`와 직접 링크의 행 펼침은 계정 데이터·시드의 현재 보이는 데이터에만 적용한다.

## 4. 파일 안내·닫기·취소

- `NoteUploadDialog`의 형식 정보는 시안의 그룹대로 합친다. 미리보기 PDF·PNG·JPG/JPEG·WebP·GIF·MD·TXT·CSV, 다운로드 HWP/HWPX·DOC/DOCX·XLS/XLSX·PPT/PPTX·ODT/ODS/ODP·RTF. 일반 RE:DO 파일당 20 MiB(20,971,520B), Drive 참조 2 GiB, 노트당 20개. 텍스트 미리보기 한도는 기존 1 MiB 경로를 유지한다. ZIP 최대 100 MiB, 이미지당 20 MiB, 유효 이미지 펼친 합계 100 MiB, ZIP 항목 1000개는 기존 검사를 따른다. 남은 칸은 기존 첨부 및 현재 선택분 계산값을 쓴다. `frontend/src/lib/noteWorkspace.mts:6–45,108–130`, `frontend/src/lib/noteImageZip.mts:5,152–224`, `frontend/src/components/notes/NoteUploadDialog.tsx:135–152,517–550`.
- 일반 파일의 추가·정렬·제거, ZIP 단독 선택과 혼합 거부, 이미지 전용 선택, Drive 미연결·기존 용량/검증 가드는 그대로 사용한다. ZIP 취소·부분 성공·서버 등록 여부 불확정에서는 기존 문서를 재사용하고 확정된 파일을 중복 등록하지 않는다. 실패해 정리할 Drive 파일과 결과가 불확정한 파일을 기존 생명주기에 따라 처리한다. 레이아웃 변경으로 새 전송 경로나 자동 재시도를 만들지 않는다. `NoteUploadDialog.tsx:171–193,250–325,331–479,591–665`, `frontend/src/components/notes/noteZipUpload.ts:20–150`.
- `onCancel` 첫 줄 `if (event.target !== event.currentTarget) return;` 뒤 `event.stopPropagation()`을 적용한다. 자기 대화상자의 이벤트에만 기존 `preventDefault` 및 닫기/중단 처리를 수행한다. backdrop 이벤트를 받는 경우 내용 상자 하위의 클릭으로 닫히지 않게 동일 경계 원칙을 쓴다. 파일 시스템 선택창 취소에서 picker에 포커스를 복구할 필요가 있으면 해당 입력 단계에서만 처리한다. 파일을 지우거나 검사를 멈추거나 부모의 stop/close를 호출하면 안 된다.
- 대조 대상은 `NoteUploadDialog.tsx:517`, `BlockEditor.tsx:1113`의 `#blockImagePicker`, `NoteFolderNav.tsx:176,217`의 폴더·PRO 모달, `NotesPage.tsx:1088`의 블록 생성 모달, 가드가 있는 `frontend/src/components/account/AuthDialog.tsx:27–30`이다. 신규 AI 모달과 버림 확인이 중첩되는 경우 안쪽 Esc가 최상단 대화상자만 처리해야 한다.
- X는 시안의 모달 머리에 두고 `#noteUploadCancel`은 상태별 닫기/중단을 수행하는 유일한 버튼에 붙인다. 평상시는 머리 X, 검사·전송 중 라벨이 필요한 중단 조작은 기존 푸터 위치를 사용해 상태와 의미를 표시한다. 초기 초점은 업로드 닫기 버튼, 이후 선택 창 종료는 `#noteUploadPick`, 검사 중단 후 선택 가능해지면 같은 버튼. 업로드의 중단·취소 상태별 기존 메시지와 명시적 조작은 유지한다. 반환 초점은 노트북 진입의 UPLOAD, 문서/이미지 첨부의 실제 진입 조작으로 돌아간다. 중첩에서 안쪽 Esc의 목표는 차단된 상위 닫기가 아니라 안쪽 상태에 해당하는 닫기/중단과 그 트리거 복귀다.

## 5. 구현 면과 테스트 영향

- `NotesPage.tsx`·모듈 CSS는 목록/모달 상태와 권한을 소유한다. `NoteFolderNav`는 이 화면의 단일 호출자에서 추가 동작/잠금을 받아 두 반응형 위치에 제공한다. `ProgressionsPage.tsx`·모듈 CSS는 공통 NOTES 제목·보기 링크를 사용하되 기존 진행 로직을 유지한다. 두 페이지의 셸 내용 폭/여백을 같은 기준으로 맞춘다. `AppShell` 외부 props, 공개 라우트·export 경로와 기존 API·DB 계약에는 변경이 없다.
- `IconButton`의 기존 add/close와 `DialogCloseButton`을 사용한다. 별은 시안의 ✦를 숨김 장식으로 갖는 접근 이름 있는 버튼에 기존 아이콘 버튼 토큰을 적용한다. 신규 공개 아이콘 키 추가 없이 구현한다. 신규 라벨·상태는 기존 i18n 로케일 체계를 따른다.
- 배치용 `notesViews:left`는 제목·첫 보기 링크와 코드 진행 필터/목록 시작에 둔다. 노트북 모바일 텍스트 시작은 전용 그룹 또는 화면 spec의 geometry 비교로 단언한다. `notesFolders:left`는 데스크톱 사이드바 제목·목록·저장 공간, `notesWs:top@961`은 두 열. `notesActions:center-y`, `noteUploadActs:center-y`는 실제 같은 줄에 보이는 조작에만 붙인다. 1px 허용 오차와 실제 사용자 조작은 별도로 확인한다.

| 기존 테스트 | 셀렉터/검증 조정 |
| --- | --- |
| `test/e2e/notes-workspace.spec.js`, `test/e2e/note-editor.spec.js`, `test/e2e/layout/notes.spec.js` | `#noteUploadBtn`은 메뉴 트리거, `#noteBlockAddBtn`은 메뉴 항목으로 유지. 업무 진입 테스트는 메뉴 먼저 열기. 데스크톱 `#noteFolderAddBtn` 유지 및 모바일 위치 접근 이름 사용. 중복 ID 금지. `#noteFolders`·`#noteFolderChips`·`data-folder-pick`·`data-folder-chip`·`#noteQuota`는 역할 유지. 무료 PRO 글자 단언은 실제 잠금 항목/모달 및 금지 API 무호출로 옮김. `#notesProgressionsLink`는 보기 링크로 이동 |
| `test/e2e/notes-form.spec.js`, `notes-range.spec.js`, `layout/notes.spec.js`, `beta-badge.spec.js`, `xss.spec.js`, `layout/ui-polish.spec.js` (모두 `test/e2e/`) | 별/생성 진입 후 폼 검사, 작업 검사 전에는 별을 연다. `#form`, 입력·상태 ID, `#jobs`, `data-job-retry`, `#notesBetaNotice` 의미 유지. `#aiNoteBox`·`#noteJobsStrip`·`#noteJobsShow`에 의존한 동선은 새 트리거로. XSS 단언은 열린 작업 모달의 동일 페이로드·CSP에서 유지 |
| `test/e2e/note-viewer.spec.js`, `test/e2e/note-editor.spec.js` | 기존 `#noteUploadDialog`·`#noteUploadInput`·`#noteUploadPick`·`#noteUploadSubmit`·`#noteUploadCancel` 계약 유지. 기존 문서·이미지 첨부는 UPLOAD 메뉴를 요구하지 않는다 |
| `test/e2e/progressions.spec.js`, `layout/progressions.spec.js`, `layout/shell.spec.js`, `layout/ui-polish.spec.js`, `beta-badge.spec.js` | `#progScope`·`data-scope`·`#progAddBtn`·`#progSort`·`#progList`·`#progTaste` 및 기존 행동 유지. 제목/레이아웃·현재 링크와 깊은 링크 수락 조건 추가. HOME의 동명 `#progScope`는 별개 페이지 |
| `test/r1_settings_notes.test.js:54–86,116–140`, `test/app_web_bundle.test.js:38–48`, `test/design_rules.test.js`, `test/i18n.test.js` | 정적 필수 ID(`keyGateBox`, `keyGateMsg`, `form`, `url`, `preview`, `tags`, `memo`, `submit`, `jobs`, `notesList`)와 폴링 최신 태그 관찰 계약을 유지. 모달로 추출할 때 소스 위치 단언만 조정. 앱 엔트리 집합·DR 규칙·번역 키 검증 유지 |

## 6. 수락 검증

| ID | 단언과 실패 증거 |
| --- | --- |
| V1 | 폭 390·768·1150·1280과 960/961 경계에서 보기 링크 2개, 한 NOTES 활성, 로그인 노트북 보기 대표 채움 1개, UPLOAD 2항목, 위치별 `+` 1개. 304·320에서 페이지 가로 넘침 0 및 노트북만 가로 스크롤. 목록·필터·헤더 실측 정렬, 모달 양끝·낮은 창·다크 토큰 |
| V2 | 데스크톱·모바일에서 전체/기본/UUID와 카운트·종류/태그·관리, 빈·실패 상태. 뒤로/앞으로 노트북 URL 복원. 블록 생성 한 번과 기존 카드 링크 도달. 무료 파일/노트북/AI 요청은 네트워크 호출 0, 무료 block 생성 가능, 유료·관리자 정상 |
| V3 | 작업 0/조회 실패·재조회/대기/처리/실패/완료 표시. 202 후 예약 상태와 잔액 갱신, 완료 노트가 현재 태그 결과에 반영, stale 추정·작업·제출 응답이 새 폼/세션을 변경하지 않음. 다시 시도 데이터 복원 및 시작 입력 포커스, 제출 전 네트워크 0. 동일 순간 두 번 눌러 요청 1. 402·403·404·503과 입력 유지 |
| V4 | 접힌 형식 안내의 본문이 숨고 펼쳤을 때만 각 그룹과 동적 여유 칸 노출. 직접 파일·드롭·이미지 전용·ZIP 혼합/부분/중단/재시도·Drive 기존 검증 유지. 파일을 한 번 선택하고 제목/노트북/저장 위치를 설정한 뒤 `#noteUploadInput`에 `new Event('cancel', { bubbles: true })` 디스패치. dialog.open, 선택 **파일 행**·순서(숨은 input의 value는 기존처럼 비움)·입력·안내 상태·전송 호출 0 확인. 이어 다른 파일을 선택할 수 있어야 함 |
| V5 | 기존 편집기 이미지 피커 안의 업로드에서 동일 이벤트 후 부모/자식 모두 `open === true`. 실제 Escape로 안쪽만 닫히고 부모가 열린 채 실제 트리거에 포커스 복귀. 바깥 모달의 자기 Esc·X·진행 중 중단, 키보드 Tab 격리, UPLOAD와 별 트리거 포커스 복귀 확인. 가능하면 로컬 OS 파일 선택 창을 실제 취소해 확인하고 자동 이벤트와 별도 기록 |
| V6 | 직접 `progressions.html?scope=analysis&test=1#p-<fixture-id>`, `?id=…`, `#progTaste`, 잘못된 scope, 노트북 복귀와 뒤로/앞으로. 렌더와 실제 URL 모두 단언. 필터 선택 뒤 다른 쿼리/해시 유지, 해당 행 펼침. HOME·노트 상세·연습실 기존 링크와 직접 입력/붙여넣기/영상·수정·삭제 기능 회귀 |
| V7 | 사용자 A의 폴더/문서/작업/분석 제출·추정/진행 조회를 지연시키고 B 로그인 또는 동일 UID 새 세션 후 A 응답을 해제. A 데이터·파일·오류·포커스·타이머·이동 누출 0. 기존 소유권 API 증거와 별개로 화면 단언. 자료 전송 실패·세션 이탈에서 확정되지 않은 항목의 성공을 표시하지 않음 |

승인 후 정렬·취소 회귀의 Red를 먼저 확인한다. 구현 다음 `npm test`, `npm run build:app`, `npx playwright test test/e2e/notes-workspace.spec.js test/e2e/notes-form.spec.js test/e2e/notes-range.spec.js test/e2e/note-editor.spec.js test/e2e/note-viewer.spec.js test/e2e/progressions.spec.js test/e2e/beta-badge.spec.js test/e2e/xss.spec.js test/e2e/layout/notes.spec.js test/e2e/layout/progressions.spec.js test/e2e/layout/shell.spec.js test/e2e/layout/ui-polish.spec.js`로 검증한다. 실제 로컬 React 앱에서 조작하고 `LAYOUT_SHOTS=1` 캡처로 확정 시안과 나란히 비교한다. `결과/UX1-3a.md`에 명령별 결과, 시안 대조표(P2), 흐름 F1~F5, OS 취소·Drive/운영 검증의 실제 범위 및 미실행 이유를 적는다. 명세 작성 당시에는 소스·시안 정적 대조와 문서 검토를 수행했다. 구현 증거는 [결과](../결과/UX1-3a.md)에 기록한다.
