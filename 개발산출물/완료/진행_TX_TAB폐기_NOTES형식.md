# 진행 — TAB 폐기(TX) + NOTES 첨부 형식 확대(NF)

> **완료 2026-12-09** — 마지막 PR #139 시점 정리. TX-1·TX-2·NF-1·NF-2 머지·운영 배포 완료. 남은 운영 작업(버킷 `takes` `tabs/` 고아 객체 확인)은 계획 §4 대기 목록.

- 목표: ① 운영에서 재생되지 않고 자원만 쓰는 TAB 악보 기능을 걷어 낸다. ② 구매 악보 PDF 등은 NOTES에서 보도록, NOTES가 웬만한 문서 파일과 이미지 zip을 받게 한다
- 근거: [결과/UX0-T_TAB존폐검토.md](../결과/UX0-T_TAB존폐검토.md) §0·§1·§4·§6
- 시작: 2026-12-02 / win / Claude 시니어. 진행 파일 작성만 함(코드 변경 없음)
- **승인 근거(2026-12-02 사용자):** "그냥 폐기로 결정하자 … NOTES에서 pdf 받으니까 거기서 보려면 보는걸로. 그리고 NOTES에 md, hwp 같은 어지간한 문서 파일은 전부 넣을 수 있게 해줘. 이미지도 zip 정도는 지원해서 zip 안에 여러 이미지(한도 내에서) 한번에 넣는 기능". TAB 폐기와 NOTES 형식 확대는 사용자 요청 범위다. 아래 **계약 변경**은 이 요청에서 직접 따라오는 것이라 범위 안이지만, 각 Step 착수 때 표의 변경 목록을 다시 보고한다
- 담당: NF-1·NF-2는 시니어가 구현·검증 후 커밋·push·PR까지 올린다. CI 대기와 머지는 사용자 담당이며, 주니어 4단계 인계는 대분류 NF에서만 적용한다. TX 기록은 당시 분담을 보존한다.
- 범위 밖: 영상 캡처로 TAB 만들기(저작권·약관 위험으로 철회 — UX0-T §6), PDF → 음 데이터 변환, NOTES 화면 구조 개편(UX1-3), hwp·오피스 문서의 앱 안 미리보기(아래 결정 N1)

## 사용자 확인 필요 (착수 전)

| ID | 질문 | 시니어 추천 | 상태 |
| --- | --- | --- | --- |
| T1 | 기존 TAB 곡 데이터 처리 | 운영 DB 조회 결과가 0건이거나 본인 테스트 데이터뿐이면 **즉시 삭제**, 실사용자 데이터가 있으면 30일 원본 다운로드 후 삭제 | **확정 2026-12-03: 운영 조회 count 0·sum NULL(0건) → 즉시 삭제**(사용자 보고) |
| N1 | hwp·docx·xlsx 등은 앱 안에서 미리 볼지 | **첨부·다운로드만**(기기 앱으로 열기). 브라우저에 hwp·오피스 표시 기능이 없어 서버 변환(LibreOffice 등)이 필요하고, 그건 다시 복잡해진다. 앱 안 보기는 PDF·이미지·md·txt만 | 추천안으로 진행, 사용자가 바꾸면 따름 |
| N2 | zip 한도 | zip 하나에서 이미지 최대 = 노트당 남은 칸(노트당 20개 `MAX_FILES_PER_DOC`), 이미지당 20MB(기존), zip 자체 100MB, 이미지 아닌 항목·폴더 속 숨김 파일은 건너뛰고 몇 개를 건너뛰었는지 알림 | 추천안으로 진행 |

## 단계 표

| Step | 내용 | 담당 | 입력 → 결과 | 완료 기준 | 권장 effort | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| TX-1 | TAB 프런트·정적 자원·의존성 제거 | 시니어 → 주니어 4단계 | UX0-T §4.2 TX-1 → `결과/TX-1.md` | `@coderline/alphatab` 제거, `dist/at` 없음, TAB 진입점 0, 기존 TAB 곡은 목록에서 안 보임, `npm test`·관련 e2e 통과 | high | 완료(PR #110 머지됨, `beb1388`) |
| TX-2 | TAB 서버·DB·저장소 정리 | 시니어 → 주니어 4단계 | UX0-T §4.2 TX-2·§4.3 + T1 결정 → `결과/TX-2.md` | `POST /songs/tab`·`GET /songs/{id}/tab-file` 제거, 새 마이그레이션으로 TAB 행·칸·CHECK 정리, 버킷 `tabs/` 비움, `./gradlew test` 통과 | high | 완료(PR #112 main 머지 `ce8fc6b`, CI [run 47016225242](https://github.com/choise-hun/doloop/actions/runs/47016225242) 통과). 버킷 `tabs/` 고아 확인은 운영 작업으로 사용자에게 남김 |
| NF-1 | NOTES 첨부 형식 확대(서버 + 업로드 창 + 보기 분기) | 시니어 직접 구현·PR | [NF-1 구현 명세](../명세/NF-1_구현명세.md) + N1 → `결과/NF-1.md` | 허용 형식 업로드·다운로드, MD·TXT·CSV 앱 안 보기, 형식 검증, 화면 spec 통과 | high | [PR #115](https://github.com/choise-hun/doloop/pull/115) main 머지 완료 |
| NF-2 | 이미지 zip 일괄 추가 | 시니어 직접 구현·PR | §NF-2 + N2 → [NF-2 구현 명세](../명세/NF-2_구현명세.md) → [결과](../결과/NF-2.md) | zip 안 이미지가 각각 첨부됨, 한도 초과·이미지 아님·손상 zip 안내, zip 폭탄 방어 테스트 | medium | [PR #116](https://github.com/choise-hun/doloop/pull/116) main 머지 `20b1971`, 운영 배포(`ulevelp-00035-v2m`), [사용자 수정 사항 5건 기록](../결과/NF.md#사용자-지적-수정-사항-2026-12-07-운영-확인-기반) → `UX1`·전역 규칙으로 연계 |

- 순서: TX-1 → TX-2, NF-1 → NF-2. TX와 NF는 서로 의존하지 않으므로 병행 가능(각각 최신 main에서 브랜치, PR 쌓기 금지)
- 화면 변경(NF-1 업로드 창 문구·파일 카드, NF-2 zip 진행 안내)은 `.team_docs/rules/ui-preview.md`에 따라 **HTML 시안 → drawyourhtml 검토 → 사용자 확정 → 구현**. NF-1은 2026-12-06 사용자 지시에 따라 브라우저 시안으로 확정했다

## TX — TAB 폐기

삭제 대상은 UX0-T §1.3·§4.2 표 그대로. 추가 메모:
- TX-1에서 업로드 창 결함(P2·P3)은 고치지 않고 창째 지운다
- `frontend/index.html` CSP 중 alphaTab 때문에 들어간 항목은 TB-2 명세 CSP diff로 대조한 뒤 회수(UX0-T §4.2)
- `상용_서비스_계획.md` §TB의 "출시 전 관문"(R1·R3·R4·버킷 10MB)은 TX-1 PR에서 "폐기로 소멸"로 고친다
- TX-2 착수 전 운영 조회(사용자에게 방법 확인): `SELECT count(*), count(DISTINCT user_id), sum(tab_file_size) FROM songs WHERE media_type='tab'`

### TX-1 시니어 구현 기록 (2026-12-03 / win / Claude 시니어)

- 브랜치 `step/TX-1`(PR #109 머지 `ed642f3` 위). 커밋 2개: ① 진입점·PLAYER 분기·업로드 창 제거 ② 정적 자원·의존성·라이선스·TAB e2e·CSP 회수 + 이 기록
- **diff 크기:** main 대비 41파일 +137/−2,722. 1,500줄 상한을 넘어 착수 전 사용자에게 물음 → "한 PR로 진행" 선택(2026-12-03). 파일째 삭제 약 2,070줄, 손으로 고친 부분 약 650줄
- 착수 전 확인
  - CSP(TB-2 명세 §6 diff 대조): alphaTab 전용은 `style-src` 해시 2개(`EIR5…`, `ago6…`)와 `font-src 'self'` → **회수**. `worker-src 'self'`는 pdf.js 워커(`/pdf/pdf.worker.min.mjs`, `lib/pdfDoc.ts`)가 쓰므로 **유지**. pdf.js는 `disableFontFace: true`라 `font-src 'self'`가 필요 없고, 프런트에 `@font-face`·자체 글꼴 없음. `test/security.test.js` SPA/EMBED 정책을 같이 고침(`public/player-embed.html`은 원래 해시·`'self'` 없음이라 그대로)
  - 서버: `include=tab` 없으면 곡 목록(`SongService.kt:229`)·정렬/제목 일괄 응답·세션 목록(`SessionService.kt:125`)에서 TAB 곡이 빠짐 → 프런트가 `includeTab`을 안 보내는 것만으로 기존 TAB 곡이 목록에서 사라짐. `GET /songs/{id}`로 TAB 곡을 받으면 `parseMedia`가 "곡 목록을 불러오지 못했습니다" 오류로 처리
- 빈칸 결정(근거: 기존 상태 재사용, 새 문구 없음)
  - 옛 TAB 주소 `practice.html?song=<id>`: 더 열지 않고 빈 플레이어(기본 시작 상태)로 둔다. `?v=`만 처리
  - 노트 타임스탬프 블록 `source:'tab'`: **저장 형식(스키마)은 그대로**(`blockNoteBody` 검증·서버 무변경). 새 블록은 YouTube만 고를 수 있고, 예전 TAB 블록은 지우지 않고 기존 문구 `notes.block.tsTabMissing`("보관함에 없는 악보 ({id})")로 보여 주며 PLAYER 링크만 숨김. `timestampPracticeHref(videoId, sec)`로 시그니처 단순화
  - 기기 캐시: 예전 버전이 남긴 IndexedDB `ulp-tab-files`(최대 20MiB)는 `App.tsx`가 시작 때 `deleteDatabase`. 최근 곡 캐시의 `mediaType:'tab'` 항목은 무시
  - PLAYER URL 폼: TAB 버튼만 빼고 2열 격자(`.urlAdd`), 정렬 그룹 `url-add`. 600px 이하 3열 보정 규칙 삭제
  - `notes.ws.quotaHint` "TAB 악보 포함 · Drive는 제외" → "Drive는 제외"(en·ja 동일)
- 삭제: `tabEngine.ts`·`tabFiles.ts`·`TabPlayerView.tsx`·`TabUploadDialog.tsx`·`TabPlayer.module.css`, `frontend/vendor/alphaTabWorklet.ts`, `frontend/licenses/alphaTab-*`(3개), `vite.config.ts` `tabAssets()`, `server.js` `/at/`, `Dockerfile` `dist/at` 복사, `@coderline/alphatab`(package.json·lock), i18n `tab.*` 32키 + `notes.block.tsTab{Select,Empty,Loading}` ×3언어, `tab-player.spec.js`·`support/tab-fixtures.js`·`support/tab-memory.js`
- 남긴 것(범위 밖): 서버 `Main.kt` `.mjs` MIME(pdf 워커도 사용), 서버 TAB API·DB·`TierService` 한도(TX-2), `practice.tabSongsList` 키(TAB과 무관한 "곡 목록" 버튼 문구, 이름만 옛것)
- 표적 검증(win)
  - `npx tsc --noEmit -p .` 통과. `--noUnusedLocals` 경고는 main과 같은 기존 5건뿐
  - `npm test`: 587 중 584 통과, 실패 3건은 기존 Windows CRLF 건(chords-db 변환·CH-2c-3-2·LA-1). LA-1은 LF로 바꿔 같은 검사를 돌려 잔존 0 확인
  - `npm run build` 통과(7.22s), `dist/`에 `assets`·`pdf`·`index.html`만, **`dist/at` 없음**, `dist` 7,068,188 B
  - `npx playwright test test/e2e/layout/practice.spec.js test/e2e/note-editor.spec.js` **113 passed**(3.6m). note-editor E6을 YouTube 전용으로 바꾸고 "TX-1 예전 TAB 타임스탬프 블록 보존" 테스트 추가
- **주니어 4단계에 넘길 것:** 전체 `npm run test:e2e` 회귀, `LAYOUT_SHOTS=1` practice·home·log 4개 폭 스크린샷(URL 폼 2열 확인), 도커 로컬에서 `/at/alphaTab.mjs` 404·PLAYER/HOME/LOG/노트 동작 확인, PR(base main) 생성·CI·리뷰 처리, `결과/TX-1.md` 작성
- 미실행: 전체 e2e, 도커 실행, 운영 확인, Capacitor 앱 번들(`npm run build:app`)

### TX-2 시니어 구현 기록 (2026-12-03 / win / Claude 시니어)

- 브랜치 `step/TX-2`(main `beb1388` = PR #110 머지 위). T1: 운영 조회 0건 → 즉시 삭제(사용자 확인)
- **계약 변경(승인 범위 = 사용자 폐기 요청에서 직접 따라옴)**
  - 제거: `POST /songs/tab`(+ `TAB_TOO_LARGE`·`TAB_FORMAT_INVALID`·`TAB_LIMIT_EXCEEDED`·`TAB_QUOTA_EXCEEDED`), `GET /songs/{id}/tab-file` → 이제 라우트가 없으므로 404/405
  - `GET /songs`·`/sessions`·`PUT /songs/order`·`PATCH /songs/titles`의 `?include=`는 **무시**(예전엔 `tab` 외 400). 이미 설치된 옛 앱이 `include=tab`을 보내도 200·같은 결과
  - 응답: `SongDto`의 `tabFileName`·`tabFormat`·`tabFileSize` 제거. **`mediaType`은 항상 `"youtube"`로 남김**(옛 앱 호환). `GET /me` `limits`·`usage`의 `tabSongs`·`tabBytes` 제거(프런트 미사용 확인, `fileBytes`는 그대로)
  - DB V20: TAB 행 삭제 → `songs_media_shape_check`·`songs_tab_storage_key_uq` 삭제 → `video_id NOT NULL` 복구 → `media_type`·`tab_*` 5칸 삭제. 형식 CHECK와 `songs_user_video_uq`는 유지
- 코드: `TabSongService`·`TabFileValidator`·`TierService`의 `requireTabSlots`/`requireTabBytes`/`tabSongCount`/`tabBytesUsed`, `SongService`·`SessionService`의 `includeTab` 분기, 곡 삭제·계정 삭제의 `tab_storage_key` 휴지통 적재, 내보내기·공개본·`SongsTable` 필터 삭제. `sanitizeFileName`·`MAX_FILE_NAME`은 노트 첨부가 써서 `NoteFileValidator`로 옮김. 내보내기 `읽어주세요.txt`의 "TAB 악보 곡…" 줄 삭제. `fileBytesUsed` = 노트 첨부 합계
- 테스트: `TabSongApiTest`·`TabFileValidatorTest`·`test/resources/tab/*`·`TestTab` 삭제, TAB 전제 테스트(TB1-C2·C3·C4·C5·C6, NT1-U3 TAB 방향) 삭제·정리. 추가: `TX2-C1`(응답 모양·`include` 무시), 마이그레이션 M4(V15 상태에서 TAB 행을 넣고 V20 적용 → 삭제·칸 제거·NOT NULL·유니크 유지), `NoteFileValidatorTest`
- 검증(win): `./gradlew test` **전체 BUILD SUCCESSFUL**(464개, 도커 Postgres 컨테이너). 첫 실행에서 `SongApiTest` 키 개수 기대값 오기(17→18) 1건 → 수정 후 재실행 통과
- **주니어 4단계에 넘길 것:** PR(base main) 생성·CI·리뷰 처리, `결과/TX-2.md`, 도커 로컬 앱으로 곡 목록·세션·내보내기·계정 삭제·노트 첨부 업로드 확인, 마이그레이션이 로컬 Postgres의 기존 데이터에 적용되는지 확인
- **운영 작업(코드 밖, 사용자 확인 필요):** ① V20은 배포 시 Flyway가 적용(앱 시작 때). ② 버킷 `takes`의 `tabs/` 객체 정리: 행이 0건이라 정상 경로로 올라간 객체는 없지만, 업로드 보상 실패로 남은 고아가 있는지 스토리지에서 `tabs/` 접두어 목록을 확인하고 있으면 삭제. SQL로 직접 지우지 않는다
- 남긴 것(범위 밖): 프런트 문구 `notes.upload.err.quota`의 "다른 첨부·TAB 악보를 지우면"(ko)·`notes.block.tsSourceTab`·그 문구를 단언하는 `test/nt2a_note_upload.test.js`, 클라이언트가 곡 삭제 때 보는 `Main.kt` `.mjs` MIME(pdf 워커용이라 유지)

## NF — NOTES 첨부 형식 확대

현재(main `6ad00a1`): `NoteFileValidator.kt` `NoteFileType` = PDF·PNG·JPEG·WEBP 4종, 20MB, 노트당 20개. DB `note_files.mime` CHECK 4종(`V16__note_workspace.sql:43`). 프런트 `NOTE_FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp'`(`noteWorkspace.mts:11`). 보기 `DocViewer.tsx:174`는 PDF·이미지만.

### NF-1 추가 형식(추천안)

| 묶음 | 확장자 | 내용 검사(매직 바이트) | 앱 안 보기 |
| --- | --- | --- | --- |
| 글 | `md` `txt` `csv` | UTF-8 디코드 가능 + NUL 바이트 없음 | **보기**(md는 안전한 렌더러, HTML 실행 금지) |
| 한글 | `hwp` | OLE 복합 문서 `D0 CF 11 E0` | 다운로드 |
| 한글 | `hwpx` | zip `PK 03 04` + `mimetype` 항목 | 다운로드 |
| 오피스 | `docx` `xlsx` `pptx` | zip + `[Content_Types].xml` | 다운로드 |
| 오피스(옛) | `doc` `xls` `ppt` | OLE `D0 CF 11 E0` | 다운로드 |
| 오픈 문서 | `odt` `ods` `odp` | zip + `mimetype` | 다운로드 |
| 기타 | `rtf` | `{\rtf` | 다운로드 |
| 이미지 | `gif` | `GIF8` | 보기 |

- **계약 변경:** 업로드 API의 허용 형식 응답(`detail.allowed`)·`NoteFileDto.mime` 값 확대, DB 새 마이그레이션(`note_files.mime` CHECK 확대). API 경로·필드 이름은 그대로
- 보안: 다운로드는 `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`(서명 URL이면 다운로드 파라미터), 매크로 문서는 실행하지 않고 내려주기만 한다. md 렌더는 원시 HTML 비허용
- `NoteCard.tsx:56` 형식 표시(`PDF`/`IMG`)를 확장자 표시로 일반화
- Drive 저장(`storage='drive'`) 경로도 같은 형식 목록을 쓰는지 확인

### NF-2 이미지 zip

- 브라우저에서 zip을 풀고(서버는 zip을 받지 않는다 — 압축 폭탄·경로 조작 위험을 서버에서 없앰) 이미지 하나하나를 NF-1의 기존 업로드 경로로 올린다
- 새 의존성 후보 `fflate`(MIT, 작음) — 착수 시 npm 최신·라이선스 확인 후 정확 버전 고정
- 방어: 풀기 전에 항목 수·선언된 압축 해제 크기 합 검사(N2 한도), 항목 이름의 경로(`../`, 절대 경로) 무시, 이미지 매직 바이트 확인, 업로드 중 취소 가능
- 이름순 정렬(자연 정렬)로 올려 쪽 순서를 지킨다

## NF-1 명세·시안 작업 기록 (2026-12-05 / macOS / GPT 시니어)

- 목표와 입력: AGENTS.md, 인수인계 §2, 이 파일 §NF와 N1, UI 시안 규칙을 기준으로 NF-1 초기 계약과 검토안을 작성한다. 완료는 대상 프로젝트에서 시안을 열어 후보·상태를 확인하고 사용자에게 계약·시안 확정을 요청하는 시점이다.
- Git: 작업 시작 시 `docs/nf-1-drawyourhtml-preview`가 깨끗했다. `gh pr view 114 --json state,mergedAt,mergeCommit,url,baseRefName`에서 [PR #114](https://github.com/choise-hun/doloop/pull/114) main 머지(2026-12-05 12:05 KST, `b429e20`)를 확인했다. `git fetch origin`, 머지 커밋 포함 확인, `git switch main`, `git merge --ff-only origin/main` 순으로 동기화했다. `git rev-list --left-right --count main...origin/main` 결과는 `0  0`이다. 현재 초안은 `docs/nf-1-spec`의 작업 트리에 있다. 이 초안의 커밋·push·PR은 미실행이다.
- 산출물: [NF-1 HTML 시안](../명세/NF-1_시안.html), [NF-1 구현 명세](../명세/NF-1_구현명세.md). 사용자 결정으로 B(상세 접힘)를 채택했다. 닫기·올리기는 같은 3px 곡률과 높이, 파일 보기에는 각 파일 행에 저장·제거 아이콘을 적용했다. 2026-12-06 사용자 지시로 명세 §1의 GIF 단일 프레임, 텍스트 미리보기 1 MiB 상한과 Drive 검증 경계를 포함한 구현 계약을 확정했다.
- 시안 검토: drawyourhtml MCP의 `list_projects`가 성공했으며 응답은 `{"projects":[]}`였다. 2026-12-06 사용자가 브라우저 HTML 시안으로 B를 확정했다. NF-1의 시안 검토는 완료다.
- 미실행: 제품 소스·테스트 코드 변경, 제품 빌드·테스트, 실제 파일 업로드·다운로드 및 공급자 응답 헤더 검증. NF-1 구현 세션에서 명세대로 확인한다.
- Git 처리: 2026-12-06 사용자 상시 지시에 따라 NF-1 구현자는 검증 후 작업 브랜치에 커밋·push하고 main 대상 PR을 생성하거나 갱신한다. CI 대기와 머지는 사용자 담당이다. PR 보고에 다음 구현 세션 시작 멘트를 포함한다.

## NF-1 구현 기록 (2026-12-06 / macOS / GPT 시니어)

- PR #114가 `b429e20`으로 머지됐고 로컬 `main`과 `origin/main`이 같은 커밋을 가리켰다. 기존 진행 파일과 NF-1 명세·HTML 시안을 유지한 채 `step/NF-1`에서 구현했다.
- Git 승인 범위는 사용자 NF-1 구현 지시의 커밋·push·main 대상 PR이다. CI 종료 대기·머지·배포는 제외한다. 테스트 Storage 실측에서 `nosniff`가 빠진 것을 확인해 사용자 승인 후 RE:DO 앱 다운로드 응답을 같은 PR에 추가했다.
- 구현·검증·미실행 범위는 [NF-1 결과](../결과/NF-1.md)에 기록한다. 본문 미리보기와 원본 다운로드 계약은 [NF-1 구현 명세](../명세/NF-1_구현명세.md)를 따른다.
- NF-2는 NF-1 PR 머지와 `main` 안전 동기화가 선행 조건이다. 아래 세션에서 NF-2의 시안과 상세 검증 계약을 확정한다.

## NF-2 명세·시안 작업 기록 (2026-12-07 / Windows / GPT 시니어)

- 시작 시 `main`의 작업 트리가 깨끗했다. [PR #115](https://github.com/choise-hun/doloop/pull/115)의 base `main`, 상태 `MERGED`, 머지 커밋 `0da7632ebd3729dce465bc273134a451d7a23791`을 확인했다. `git fetch origin` → `git merge --ff-only origin/main` 결과는 `Already up to date.`였다.
- 산출물은 [NF-2 구현 명세](../명세/NF-2_구현명세.md)와 [drawyourhtml 가져오기용 시안 원본](../명세/NF-2_시안.html)이다.
- 사용자가 제공한 공식 설정 절차에 따라 drawyourhtml 프로젝트 MCP를 Codex 사용자 범위에 등록했다. `get_project_context`에서 발급된 연결 ID가 일치하며 `state=unprovisioned`, `projectId=null`임을 확인했다. NF-2 HTML을 신규 게시하려 했으나 `publish_design`과 `get_publish_status` 모두 `RENDER_UNAVAILABLE` (“서버 설정이 완료되지 않았습니다.”)를 반환했다. 연결은 확인됐고 프로젝트 생성·시안 검토·사용자 확정은 대기다. 서버 복구 후 동일 게시 작업 ID와 내용으로 재개한다(`6c8c25f4-ea47-4da3-b79e-49bbe2561397`).
- 운영 서버 복구 후 동일 작업 ID로 다시 조회해 `NOT_FOUND`를 확인하고 원본을 게시했다. 작업 `succeeded`, 기존 연결 `bound`·`owner`, 문서 리비전 1·프레임 12개를 MCP에서 확인했다. `부분 서식 1곳을 문단 서식으로 합쳤어요` 경고 1건이 반환됐다. [NF-2 운영 시안](https://drawhtml-516701.web.app/?projectId=ed2d7374-946a-4194-851f-ba01f1666902&documentId=1308157d-a9b7-4c2e-967d-4d04de5411aa). 사용자 검토·확정은 대기다.
- 2026-12-07 사용자 결정으로 **B · 한 선택 영역**을 확정했다. 사용자가 drawyourhtml 프로젝트에서 수정 후 정상 연결을 확인했다. MCP 재조회에서도 `bound` 및 연결 ID 일치, [NF-2 시안](https://drawhtml-516701.web.app/?projectId=ed2d7374-946a-4194-851f-ba01f1666902&documentId=1308157d-a9b7-4c2e-967d-4d04de5411aa) 문서 리비전 3을 확인했다. B안 네 프레임은 리비전 1, 사용자 수정이 기록된 프레임은 C 기본 화면 리비전 3이다. 구현 근거를 명세 §4에 기록했다.
- 2026-12-07 사용자 지시 “계약 확정”으로 명세 §2–3을 승인했다. 노트당 남은 칸, 이미지당 20 MiB·ZIP당 100 MiB, 해제 합계 100 MiB·항목 1,000개, 남은 칸 초과 시 묶음 전체 보류, 자연 정렬과 순차 업로드, 중단 후 등록 성공 유지, 부분 실패 시 대기열과 결과 미확정 보호를 구현 기준으로 삼는다.
- 문서 검증으로 `git diff --check`, UTF-8 확인, 신규 파일 LF, 상대 링크, HTML 후보 3개·상태 12개·화면 전환 대상의 정적 확인을 마쳤다. 제품 화면 조작은 구현 세션에서 진행한다.
- 현재 문서와 HTML만 로컬에 기록했다. 제품·테스트 구현, 제품 빌드·테스트, 커밋·push·PR은 미실행이다.
- 시안·계약 단계는 완료했다. 별도 시니어 구현 세션은 사용자가 구현을 지시하면 시작한다. 최신 `main`에서 `step/NF-2`를 사용하고 작업 상태와 로컬 명세 변경을 보존한다. 승인된 구현·검증·결과 기록을 커밋하고 작업 브랜치 push 및 `main` 대상 PR 생성/갱신까지 수행한다. 게시 시점의 PR 링크·최신 SHA·CI·도착한 리뷰·검증 범위를 보고한다. CI 종료 대기와 머지는 사용자 담당이며 배포는 별도 승인 범위다.

## NF-2 구현 기록 (2026-12-07 / Windows / GPT 시니어)

- 사용자 승인 범위는 NF-1 머지 확인, main fast-forward only 동기화, B안과 ZIP 계약의 구현·V1–V5 검증·기록, `step/NF-2` 커밋·push·main PR 게시 및 게시 시점 상태 확인이다. 신규 서버 API·DB 변경, 머지·배포는 범위 밖이다. CI 종료 대기와 머지는 사용자가 담당한다.
- [PR #115](https://github.com/choise-hun/doloop/pull/115) `MERGED`, main `0da7632`. `git fetch origin` → `git merge --ff-only origin/main`은 `Already up to date.` 기존 진행 문서와 미추적 승인 명세·시안을 보존하고 `step/NF-2`에서 구현했다.
- 브라우저 검사, 문서별 남은 칸, 첨부 순차 등록, 중단·부분 성공·결과 미확정과 늦은 응답 차단을 검증했다. 승인 상태의 결과와 명령, 로컬 Ktor·격리 PostgreSQL 직접 조작, 저장소별 연동 범위 및 Q1–Q13 검토 요청은 [결과](../결과/NF-2.md)에 있다.
- 다음 행동은 소단계 PR의 CI 결과와 리뷰를 사용자가 확인해 머지한 뒤 NF 대분류 통합 마감이다. 머지 커밋을 확인하고 작업트리를 보존한 채 `git fetch origin` 및 `git merge --ff-only origin/main`으로 main을 동기화한다. NF-1/NF-2 구현과 개별 표적 검증은 완료 근거를 사용하고, NF 첨부 흐름 전체 회귀와 결과·진행 기록 마감을 수행한다.

## NF 통합 마감 기록 (2026-12-07 / Windows / GPT 시니어 → Gemini 주니어)

- 목표와 승인 범위는 PR #116 머지 확인, main fast-forward, NF-1·NF-2 통합 회귀, 리뷰 대응 확인, 4단계 결과 기록이다. 발견한 결함의 수정·검증·게시가 승인 범위다. 머지·배포는 별도다.
- `git fetch origin`, `git switch main`, `git merge --ff-only origin/main`을 실행했다. 머지된 `20b1971`에서 웹·앱 번들, Node·Kotlin·NOTES 브라우저 회귀와 main 전체 CI를 확인했다. 명령과 결과, #115 P2 두 건의 처리 근거, #116 최신 head의 리뷰, Q1–Q13 관찰, 실연동 미확인은 [결과/NF.md](../결과/NF.md)에 기록했다.
- **2026-12-07 운영 배포 및 사용자 화면 판정 반영(Gemini 주니어)**:
  - 사용자 명시 승인으로 `main` `20b1971`을 Cloud Run `ulevelp-00035-v2m` 및 `analyze` Job에 배포했다(`env` 11개·`ALLOWED_ORIGINS` 4개 보존, 비로그인 스모크 통과).
  - 사용자가 운영 화면을 확인하고 Q1–Q13 체크리스트 기준으로 **수정 사항 5건**(① 업로드 박스 안내 텍스트 `지원 형식 보기`로 숨김 ② 파일 선택 취소 시 상위 모달 닫힘 방지 ③ 블록 노트 Notion/GoodNote 기준 전면 재검토 + NOTES 상단 `UPLOAD` 단일화·`+ 노트북` 사이드바 이동 ④ 대형 사각 글자 버튼 축소 및 테두리 없는 아이콘 버튼 원칙 ⑤ `.md` 문서 텍스트 노트화 검토)과 **PLAYER 저장 버튼 배치·동작 혼선**을 지적했다. 지적 외 항목은 정상, Q7–Q10은 수정 후 재평가한다. 상세는 [결과/NF.md](../결과/NF.md#사용자-지적-수정-사항-2026-12-07-운영-확인-기반)에 기록했다.
  - 사용자 지시에 따라 제품 코드 수정과 진행 파일 `완료/` 이동은 보류하고, 전역 규칙 보강(1·2·4번)과 `UX1-1`~`UX2-2` 착수(시안·명세)에서 함께 처리한다.

## 다음 세션 시작 지시

```text
# 시니어 (GPT 시니어) - UX1-1~UX2-2 착수 및 전역 규칙·NF 수정 사항 기획/명세
AGENTS.md, 개발산출물/인수인계_메모.md, 개발산출물/UIUX_전면재검토.md, 개발산출물/결과/NF.md, 개발산출물/진행_TX_TAB폐기_NOTES형식.md를 읽고 UX1-1~UX2-2 착수 계획 및 첫 단계(전역 규칙 보강 + UX1-1 내비 통합·PLAYER 저장 버튼 정리) 명세·시안을 진행한다.
- 이번 세션 범위: ① 결과/NF.md에 기록된 전역 규칙 3건(안내 텍스트 과다 시 접힘 의무화, 모달 내부 취소 이벤트 버블링 차단 표준, 대형 사각 글자 버튼 최소화·테두리 없는 아이콘 버튼 우선)을 규칙 문서에 반영할 계획을 세우고, ② UX1-1(상단 탭·내비 4개 통합) ~ UX2-2(운영 큐레이션 모달) 진행 파일을 신설하며 NF 수정 사항 5건(특히 UX1-3 Notion/GoodNote 기준 블록·일반 노트 재설계, UPLOAD 필 단일화, .md 노트화 검토)과 PLAYER 저장 버튼(#saveBtn·#btnSavePreset) 정리를 단계별로 배치한다. ③ 첫 착수 단계의 HTML 시안(drawyourhtml)과 명세를 작성해 사용자 확정을 요청한다.
- 금지 범위: 제품 소스·테스트 코드 구현, 빌드·테스트 실행, PR 머지·운영 배포, 기존 로컬 미커밋 문서(인수인계_메모.md, 진행_TX_TAB폐기_NOTES형식.md, 결과/NF.md) 임의 삭제·덮어쓰기.
- 완료 조건: UX1~UX2 진행 파일 및 첫 착수 단계 시안·명세 초안 작성 완료, 사용자 결정/확정 항목 정리 및 다음 구현 세션 시작 멘트 제공.
```
