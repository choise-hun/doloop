# 진행 — TAB 폐기(TX) + NOTES 첨부 형식 확대(NF)

- 목표: ① 운영에서 재생되지 않고 자원만 쓰는 TAB 악보 기능을 걷어 낸다. ② 구매 악보 PDF 등은 NOTES에서 보도록, NOTES가 웬만한 문서 파일과 이미지 zip을 받게 한다
- 근거: [결과/UX0-T_TAB존폐검토.md](결과/UX0-T_TAB존폐검토.md) §0·§1·§4·§6
- 시작: 2026-12-02 / win / Claude 시니어. 진행 파일 작성만 함(코드 변경 없음)
- **승인 근거(2026-12-02 사용자):** "그냥 폐기로 결정하자 … NOTES에서 pdf 받으니까 거기서 보려면 보는걸로. 그리고 NOTES에 md, hwp 같은 어지간한 문서 파일은 전부 넣을 수 있게 해줘. 이미지도 zip 정도는 지원해서 zip 안에 여러 이미지(한도 내에서) 한번에 넣는 기능". TAB 폐기와 NOTES 형식 확대는 사용자 요청 범위다. 아래 **계약 변경**은 이 요청에서 직접 따라오는 것이라 범위 안이지만, 각 Step 착수 때 표의 변경 목록을 다시 보고한다
- 담당: 기본 배정 [시니어 직접 구현] → 주니어 4단계(전체 회귀·PR·CI·결과 파일)
- 범위 밖: 영상 캡처로 TAB 만들기(저작권·약관 위험으로 철회 — UX0-T §6), PDF → 음 데이터 변환, NOTES 화면 구조 개편(UX1-3), hwp·오피스 문서의 앱 안 미리보기(아래 결정 N1)

## 사용자 확인 필요 (착수 전)

| ID | 질문 | 시니어 추천 | 상태 |
| --- | --- | --- | --- |
| T1 | 기존 TAB 곡 데이터 처리 | 운영 DB 조회 결과가 0건이거나 본인 테스트 데이터뿐이면 **즉시 삭제**, 실사용자 데이터가 있으면 30일 원본 다운로드 후 삭제 | 조회 전 |
| N1 | hwp·docx·xlsx 등은 앱 안에서 미리 볼지 | **첨부·다운로드만**(기기 앱으로 열기). 브라우저에 hwp·오피스 표시 기능이 없어 서버 변환(LibreOffice 등)이 필요하고, 그건 다시 복잡해진다. 앱 안 보기는 PDF·이미지·md·txt만 | 추천안으로 진행, 사용자가 바꾸면 따름 |
| N2 | zip 한도 | zip 하나에서 이미지 최대 = 노트당 남은 칸(노트당 20개 `MAX_FILES_PER_DOC`), 이미지당 20MB(기존), zip 자체 100MB, 이미지 아닌 항목·폴더 속 숨김 파일은 건너뛰고 몇 개를 건너뛰었는지 알림 | 추천안으로 진행 |

## 단계 표

| Step | 내용 | 담당 | 입력 → 결과 | 완료 기준 | 권장 effort | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| TX-1 | TAB 프런트·정적 자원·의존성 제거 | 시니어 → 주니어 4단계 | UX0-T §4.2 TX-1 → `결과/TX-1.md` | `@coderline/alphatab` 제거, `dist/at` 없음, TAB 진입점 0, 기존 TAB 곡은 목록에서 안 보임, `npm test`·관련 e2e 통과 | high | 대기 |
| TX-2 | TAB 서버·DB·저장소 정리 | 시니어 → 주니어 4단계 | UX0-T §4.2 TX-2·§4.3 + T1 결정 → `결과/TX-2.md` | `POST /songs/tab`·`GET /songs/{id}/tab-file` 제거, 새 마이그레이션으로 TAB 행·칸·CHECK 정리, 버킷 `tabs/` 비움, `./gradlew test` 통과 | high | 대기(T1 결정·운영 조회 후) |
| NF-1 | NOTES 첨부 형식 확대(서버 + 업로드 창 + 보기 분기) | 시니어 → 주니어 4단계 | 이 파일 §NF + N1 → `결과/NF-1.md` | 아래 형식 표 전부 업로드·다운로드, md·txt 앱 안 보기, 잘못된 내용(확장자 위장)은 거부, 화면 spec 통과 | high | 대기 |
| NF-2 | 이미지 zip 일괄 추가 | 시니어 → 주니어 4단계 | 이 파일 §NF-2 + N2 → `결과/NF-2.md` | zip 안 이미지가 각각 첨부됨, 한도 초과·이미지 아님·손상 zip 안내, zip 폭탄 방어 테스트 | medium | 대기(NF-1 머지 후) |

- 순서: TX-1 → TX-2, NF-1 → NF-2. TX와 NF는 서로 의존하지 않으므로 병행 가능(각각 최신 main에서 브랜치, PR 쌓기 금지)
- 화면 변경(NF-1 업로드 창 문구·파일 카드, NF-2 zip 진행 안내)은 CLAUDE.md에 따라 **HTML 시안 → 사용자 확정 → 구현**. 시안은 NF-1 착수 세션 첫 작업

## TX — TAB 폐기

삭제 대상은 UX0-T §1.3·§4.2 표 그대로. 추가 메모:
- TX-1에서 업로드 창 결함(P2·P3)은 고치지 않고 창째 지운다
- `frontend/index.html` CSP 중 alphaTab 때문에 들어간 항목은 TB-2 명세 CSP diff로 대조한 뒤 회수(UX0-T §4.2)
- `상용_서비스_계획.md` §TB의 "출시 전 관문"(R1·R3·R4·버킷 10MB)은 TX-1 PR에서 "폐기로 소멸"로 고친다
- TX-2 착수 전 운영 조회(사용자에게 방법 확인): `SELECT count(*), count(DISTINCT user_id), sum(tab_file_size) FROM songs WHERE media_type='tab'`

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

## 다음 세션 시작 지시

이 파일과 [결과/UX0-T_TAB존폐검토.md](결과/UX0-T_TAB존폐검토.md)를 읽고, 사용자가 지정한 Step(TX-1 또는 NF-1 시안)부터 시작한다. NF-1은 HTML 시안을 먼저 만든다. TX-2는 T1 결정 전 착수 금지.
