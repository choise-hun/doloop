# NF-1 NOTES 첨부 형식 확대 구현 명세

- 2026-12-06 사용자가 브라우저 HTML 시안으로 업로드 B와 파일별 저장·제거 아이콘을 확정했다. 같은 날 사용자가 이 명세의 나머지 구현 계약을 확정했다. 기준 소스는 PR #114 머지 커밋 `b429e20`이다.
- 2026-12-06 구현 중 로컬 Supabase Storage 서명 응답에서 `Content-Disposition: attachment`는 확인됐고 `X-Content-Type-Options: nosniff`는 없었다. 사용자가 이번 PR 범위 확대를 승인했다. RE:DO 원본 다운로드는 §4의 앱 응답으로 제공한다.
- 입력은 [TX·NF 진행 파일의 NF-1 및 N1](../완료/진행_TX_TAB폐기_NOTES형식.md#nf--notes-첨부-형식-확대), 화면은 [NF-1 HTML 시안](NF-1_시안.html)이다.
- 범위는 자료 노트의 새 업로드 및 파일 추가, RE:DO·Drive 등록, 파일 카드, 보기·다운로드다. NF-2의 ZIP 이미지 일괄 추가, 오피스·한글 렌더링, 블록 노트 이미지 허용 범위 확대는 후속 또는 별도 작업이다.

## 1. 검토할 결정

| ID | 결정·제안 | 화면 및 계약 |
| --- | --- | --- |
| D1 업로드 안내 | **B 확정.** 짧은 안내와 접힌 상세 목록 | 닫기·올리기는 3px 곡률, 같은 높이와 15px 글자다. Drive 전환 버튼이 같은 줄에 표시되면 동일한 곡률을 쓴다. 올리기는 채움과 글자 굵기로 강조한다. 창 가로 상한은 520px이며 상세를 펼치면 내용의 세로 높이가 늘어난다. |
| D2 보기와 카드 | **확정.** 파일별 저장·제거 아이콘, MD 서식, TXT·CSV 원문, GIF 정적 단일 프레임 | 파일명 옆에 저장·제거 아이콘을 둔다. 기존 PDF·PNG·JPEG·WebP 보기와 주석, GIF는 단일 페이지 주석을 사용한다. 카드에는 대표 MIME의 형식명, 파일 선택 목록에는 실제 파일명을 사용한다. |
| D3 텍스트 보기 한도 | **확정.** 1 MiB까지 미리보기. 초과 파일은 저장 위치별 기존 업로드 한도에서 받아 다운로드 제공 | 초과 파일은 미리보기를 위한 파일 본문 요청을 생략한다. 한도를 실제 응답에도 적용한다. |
| D4 Drive 검증 경계 | **확정.** 앱에서 업로드 원본을 검사한 뒤 Drive에 전송. 서버는 Drive 참조 JSON의 메타데이터와 노트 소유권 검증 | Drive OAuth 토큰과 파일 본문을 API 서버로 보내는 계약은 없다. 서버에서 Drive 바이트까지 검증해야 한다면 새 계약에 대한 결정이 필요하다. |

## 2. 코드 대조

| 전제 | 확인한 소스와 반영 사항 |
| --- | --- |
| P1 경로 및 서버 DTO | `src/main/kotlin/ulevelp/Main.kt:373,389`, `routes/NoteWorkspaceRoutes.kt:191–235`, `service/NoteDocService.kt:25–64,97–105`, `service/NoteFileService.kt:29–41,198–233`. 카드의 `firstFile`에는 `id,mime`만 있다. 파일명 필드 추가 없이 `image/jpeg → JPG`로 표시한다. |
| P2 포맷·크기·저장 단위 | `src/main/kotlin/ulevelp/service/NoteFileValidator.kt:11–58`, `routes/NoteWorkspaceRoutes.kt:275–311`, `src/main/resources/db/migration/V16__note_workspace.sql:36–50`. RE:DO는 본문을 검증하고 Drive는 메타데이터를 받는다. `mime` CHECK가 네 값을 허용한다. |
| P3 브라우저·Drive 경로 | `frontend/src/lib/noteWorkspace.mts:6–13,30–36,63–85`, `frontend/src/components/notes/NoteUploadDialog.tsx:119–221,249–271`, `frontend/src/lib/drive.ts:236–310,354–370`. 현재 `File.type`가 빈 문자열인 경우엔 허용하지만, 별칭 MIME은 막는다. Drive 등록용 MIME은 파일명 매핑에서 생성한다. |
| P4 선택·렌더와 경합 | `frontend/src/components/notes/DocViewer.tsx:56–101,142–192,275–292,415–470`, `frontend/src/lib/noteFiles.ts:148–208`. 뷰어가 선택 파일을 찾고 PDF 외 MIME을 이미지로 시도한다. 이전 파일 요청을 취소하며 계정 세대도 확인한다. 분기 의존성은 파일 ID·MIME·크기·재시도 번호·세대 및 필요 시 계산한 보기 종류의 원시값으로 둔다. 렌더마다 생성하는 파일 분류 객체를 effect에 넣지 않는다. |
| P5 배치·토큰 | `frontend/src/components/notes/notes.module.css:383–450`, `frontend/src/styles/tokens.css:11–30,53–62`, `frontend/src/components/notes/NoteCard.tsx:56`. 현재 모달의 CSS 지정 가로 상한과 토큰을 근거로 한다. `frontend/src/components/common/IconButton.tsx:5–16,24–41`에 재사용할 저장·삭제 도형과 접근 이름 API가 있다. 전역 스타일을 포함한 제품 계산값과 터치 영역은 승인 후 로컬 화면에서 검증할 항목이다. |
| P6 다운로드 헤더 | `src/main/kotlin/ulevelp/Main.kt:360`의 `nosniff`는 앱 응답에 적용된다. `storage/SupabaseStorageClient.kt:45–72`는 별도 오리진의 signed URL을 반환한다. 실제 Storage 응답 헤더와 Drive 기기 동작은 미검증이다. |

## 3. 허용 형식과 검증

입력 확장자는 파일명 정리 후 대소문자 구분 없이 비교한다. 저장 MIME은 다음 정규값을 사용한다. `File.type`은 힌트이며 비어 있거나 OS별 별칭이 있어도 확장자와 내용으로 판정한다. multipart의 클라이언트 선언 MIME 역시 판정 기준에 넣지 않는다.

| 확장자 | 정규 MIME | 보기 | 내용 확인 |
| --- | --- | --- | --- |
| pdf | `application/pdf` | PDF 캔버스 | 기존 `%PDF-` |
| png | `image/png` | 이미지 캔버스 | 기존 8바이트 PNG 시그니처 |
| jpg, jpeg | `image/jpeg` | 이미지 캔버스 | 기존 `FF D8 FF` |
| webp | `image/webp` | 이미지 캔버스 | 기존 RIFF + 오프셋 8의 WEBP |
| gif | `image/gif` | 단일 프레임 이미지 캔버스 | `GIF87a` 또는 `GIF89a`, 논리 화면 헤더 길이와 0보다 큰 가로·세로 |
| md | `text/markdown` | Markdown | 엄격한 UTF-8, 원본 NUL 금지 |
| txt | `text/plain` | 텍스트 | 위와 동일 |
| csv | `text/csv` | 텍스트 | 위와 동일 |
| hwp | `application/x-hwp` | 다운로드 | CFB 시그니처 8바이트 + 루트 `FileHeader` 스트림의 HWP 5 식별자 |
| hwpx | `application/hwp+zip` | 다운로드 | ZIP, 정확한 `mimetype` 값 `application/hwp+zip` 및 `Contents/content.hpf` |
| docx | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | 다운로드 | ZIP, `[Content_Types].xml`의 `/word/document.xml` Override 및 실제 항목 |
| xlsx | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | 다운로드 | ZIP, `[Content_Types].xml`의 `/xl/workbook.xml` Override 및 실제 항목 |
| pptx | `application/vnd.openxmlformats-officedocument.presentationml.presentation` | 다운로드 | ZIP, `[Content_Types].xml`의 `/ppt/presentation.xml` Override 및 실제 항목 |
| doc | `application/msword` | 다운로드 | CFB 시그니처 8바이트 + 루트 `WordDocument` 스트림 |
| xls | `application/vnd.ms-excel` | 다운로드 | CFB 시그니처 8바이트 + 루트 `Workbook` 또는 `Book` 스트림 |
| ppt | `application/vnd.ms-powerpoint` | 다운로드 | CFB 시그니처 8바이트 + 루트 `PowerPoint Document` 스트림 |
| odt | `application/vnd.oasis.opendocument.text` | 다운로드 | ZIP, 정확한 `mimetype` 값(해당 정규 MIME)과 `content.xml` |
| ods | `application/vnd.oasis.opendocument.spreadsheet` | 다운로드 | 위와 동일, 정규 MIME은 스프레드시트 값 |
| odp | `application/vnd.oasis.opendocument.presentation` | 다운로드 | 위와 동일, 정규 MIME은 프레젠테이션 값 |
| rtf | `application/rtf` | 다운로드 | 시작의 `{\rtf` 및 버전 숫자 |

- UTF-8 BOM을 허용한다. 디코딩은 대체 문자 없이 끝까지 검증하며 원본을 그대로 보관한다. 텍스트 세 형식은 바이트 표현을 공유하므로 확장자로 보기 모드를 정한다. HTML 또는 CSV 수식처럼 보이는 UTF-8 데이터는 텍스트로 취급한다.
- ZIP 기반 문서는 중앙 디렉터리와 필요한 표식만 확인한다. ZIP 자체를 첨부 형식으로 받지 않는다. 초기 가드 제안은 중앙 디렉터리 8 MiB·항목 10,000개, `mimetype` 128 B, 실제로 읽는 비압축 `[Content_Types].xml` 256 KiB다. 중복 식별 항목, 암호화된 식별 항목, 손상된 구조, 선언 값 및 실제 검사 읽기 상한 초과를 거부한다. 파일을 디스크에 풀거나 본문을 열지 않는다. XML은 외부 엔터티와 DTD를 끄고 OOXML 주 항목의 정확한 비매크로 ContentType을 비교한다(`application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml`, `application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml`).
- CFB는 8바이트 `D0 CF 11 E0 A1 B1 1A E1`와 실제 디렉터리 스트림을 검사한다. 파일 경계·섹터 체인·순환을 확인하고 디렉터리 탐색은 합계 8 MiB로 제한한다. 여러 후보의 식별 스트림을 함께 가진 모호한 파일은 거부한다. 이 검사는 형식 식별 수준이며 문서의 모든 레코드나 안전성을 보증하지 않는다. 암호화된 OOXML을 CFB에 싼 경우는 OOXML 검사 조건을 충족하지 않는다.
- 브라우저 Drive 사전 검사는 같은 정상·거부 자료로 RE:DO 검증과 대조한다. 큰 Drive 파일은 청크 디코딩과 `Blob.slice`로 필요한 바이트만 읽는다. 검사 중 취소·계정 세대 변경 시 전송하지 않는다. JSON API를 직접 호출하면 이용자가 신고한 MIME과 실제 Drive 객체 바이트가 다를 수 있다. 앱에서 열 수 있는 분기는 가져온 본문 역시 해당 검사와 안전 렌더링을 통과해야 한다.
- 구현 전 ZIP·CFB 검사 도구와 정상 실물 자료를 대조한다. 기준 커밋의 `build.gradle.kts`와 `package.json`에서 전용 파서 의존성은 확인되지 않았다. 새 패키지가 필요하면 범위와 선택 근거를 명시하고 승인된 범위에서만 추가한다. HWPX의 내부 MIME은 한컴 자료를 따른다. [한컴 HWPX 포맷 구조](https://tech.hancom.com/hwpxformat/) · [한컴 개발자 포럼](https://forum.developer.hancom.com/t/hwp-hwpx-mime-type-whitelist/1641)

## 4. API·DB·저장소

| 호출 | 요청 및 성공 |
| --- | --- |
| `POST /api/v1/note-docs/{docId}/files` RE:DO | 인증 및 UUID. `multipart/form-data`의 `file` 파일 파트. 파일명 정리, 내용과 확장자 검증 후 `201 {file}`과 `Cache-Control: no-store`. 파일 최대 20,971,520 B, multipart 최대 22,020,096 B. |
| 같은 경로 Drive | `application/json`의 `storage:"drive"`, `storageKey`(Drive ID 기존 정규식, 최대 200자), `fileName`(입력 최대 1,000자, 정리 후 최대 200 코드 포인트), `mime`(최대 100자), `sizeBytes`(JSON 정수, 1–2,147,483,648). MIME과 확장자가 표와 일치해야 한다. `201 {file}`, `no-store`. |
| `GET /api/v1/note-files/{fileId}/url` | 인증·소유 확인 후 `200`, `no-store`. 공통 `storage,fileName,mime,sizeBytes`. RE:DO는 `url,expiresIn:300`, Drive는 `storageKey`. 해당하지 않는 값은 기존 nullable 직렬화 계약을 따른다. |
| `GET /api/v1/note-files/{fileId}/download` | RE:DO 첨부의 인증·UUID·소유를 확인한 뒤 `200` 원본 바이트(최대 20 MiB). `Content-Type: application/octet-stream`, `Content-Disposition: attachment`와 정리된 UTF-8 파일명(`filename*`), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`. Drive 참조·다른 계정·없는 첨부는 `404`, 저장소 본문 오류·기록 크기와 다른 응답은 `502 STORAGE_ERROR`. |
| `DELETE /api/v1/note-files/{fileId}` 및 노트 삭제 | 기존 인증·소유 확인과 삭제 계약. 첨부 삭제 성공은 `200 {"ok":true}`. 기존 주석 CASCADE 및 RE:DO 저장소 휴지통·커밋 후 정리 사용. |

`file`의 필드는 `id,docId,storage,fileName,mime,sizeBytes,sortOrder,createdAt`이다. `mime`과 카드 요약 `firstFile.mime`, URL 응답의 `mime`에 같은 정규값을 사용한다. 기존 JSON 경로와 필드 구조를 유지하고 RE:DO 원본 다운로드 경로를 추가한다. 형식 오류는 `400 INVALID_NOTE_FILE`이며 `detail.allowed`는 다음 쉼표 문자열이다.

```text
pdf,png,jpg,jpeg,webp,gif,md,txt,csv,hwp,hwpx,doc,docx,xls,xlsx,ppt,pptx,odt,ods,odp,rtf
```

| 실패 | 판정 |
| --- | --- |
| `400 INVALID_INPUT` | UUID·본문 형식 오류, 누락/빈 multipart 파일, Drive ID·크기 입력 오류 등 기존 경로의 잘못된 입력 |
| `400 INVALID_NOTE_FILE` | 미지원 확장자, 내용 식별 실패/불일치, Drive JSON의 미지원 MIME 또는 확장자 불일치 |
| `401 UNAUTHORIZED` / `404 NOT_FOUND` | 인증 실패 / 소유권 확인에서 다른 계정 또는 없는 노트·첨부 |
| `403 TIER_UPGRADE_REQUIRED` / `403 NOTE_FILE_COUNT_EXCEEDED` | 티어 미충족 / 노트당 20개 초과. RE:DO·Drive 합산 |
| `413 NOTE_FILE_TOO_LARGE` / `413 FILE_QUOTA_EXCEEDED` | RE:DO 파일·요청 상한 / RE:DO 사용자 저장 한도. Drive 참조는 RE:DO 바이트 한도에서 제외 |
| `503 DB_UNAVAILABLE`, `503 STORAGE_UNAVAILABLE`, `502 STORAGE_ERROR` | 연결 구성 부재 또는 RE:DO 저장소 작업 실패. 취소는 상태 오류로 바꾸지 않는다. |

- DB는 다음 Flyway 버전(기준 HEAD 기준 V22)에서 `note_files_mime_check`를 §3 정규 MIME으로 교체한다. V16 수정이나 기존 값 변환 없이 기존 행·RLS·인덱스·소유권·기존 첨부 키를 보존한다.
- RE:DO 객체는 기존 `application/octet-stream`으로 저장하고 정규 MIME은 DB·응답에서 관리한다. RE:DO는 검증 후 기존 트랜잭션 A → 외부 업로드 → 프로필 잠금·소유권·한도 재확인 트랜잭션 B → 실패 시 보상 정리 계약을 적용한다. 동시에 마지막 한 칸을 올리면 하나만 성공한다. Drive는 앱 전송 → 서버 잠금 후 등록이다. 서버의 확정된 등록 실패는 기존 Drive 보상 정리를 적용한다. 취소나 네트워크 단절로 등록 결과가 불명확한 경우 Drive 원본을 보존한다. 등록 전 취소가 확실하거나, 같은 계정에서 서버가 등록 실패를 확정해 준 경우에만 보상 삭제한다. 다른 계정으로 전환된 세션에서 후속 작업을 실행하지 않는다. 부분 성공 재시도는 성공 항목의 원본을 보존하고 실패 파일만 같은 노트에 올린다.
- RE:DO 미리보기는 기존 300초 서명 URL을 사용하며, HTTPS·설정 오리진·URL 자격정보·리디렉션 제한을, 만료·권한 오류 시 서명 재조회 1회를 적용한다. 원본 다운로드에서는 Ktor가 인증·소유 확인을 끝낸 뒤 저장소의 바이트를 DB 기록 크기 이내로 받아 별도 첨부 응답으로 보낸다. 브라우저는 이 응답으로 원본을 저장하며 크기와 세션 세대를 확인한다. 서명 URL `download` 옵션은 로컬 저장소 실응답에 `nosniff`가 없어 제품 다운로드 경로에 사용하지 않는다. [Supabase 서명 다운로드](https://supabase.com/docs/reference/javascript/file-buckets-createsignedurl)
- Drive 원본 다운로드는 사용자 OAuth로 `capabilities.canDownload` 및 `webContentLink`를 요청하고, 검증된 HTTPS Google Drive 다운로드 링크를 사용자 동작으로 연다. 큰 파일을 앱 배열이나 Blob으로 받지 않는다. 실제 웹·로컬 앱에서 Drive 계정 선택/권한, 다운로드 동작과 실패 상태를 확인한다. Drive 응답의 HTTP 헤더는 Google이 제어한다. 앱은 URL에 OAuth 토큰을 싣거나 파일을 앱 화면에 삽입하지 않는다. 브라우저가 새 창을 차단한 경우 해당 파일 행에 검증된 다운로드 링크를 제공한다. [Google Drive 다운로드](https://developers.google.com/workspace/drive/api/guides/manage-downloads)

## 5. 화면과 상태

- 진입은 NOTES의 자료 올리기와 자료 뷰어의 파일 추가다. 두 경로에 D1의 안내를 적용한다. 블록 노트 이미지 선택은 PNG·JPG·JPEG·WebP만 허용한다. `imageOnly`는 명시적 이미지 집합으로 검사하며 선택 창과 끌어놓기에 동일하게 적용한다.
- 정상·초기 선택, 빈 파일, 미지원 확장자, 실제 형식 불일치, 파일당/노트당/계정 한도, 업로드 중, 부분 성공과 재시도, Drive 연결 끊김을 기존 흐름에 연결한다. 미지원 확장자는 “지원하는 파일 형식을 확인하세요.”, 내용 불일치는 “파일 내용이 확장자와 맞는지 확인하세요.”를 사용한다. 형식 오류는 해당 파일명이 보이는 행에 표시하고 성공 항목을 다시 전송하지 않는다. ko/en/ja 문구와 ARIA 이름을 동기화한다.
- 노트 카드의 대표 형식은 MIME 역매핑으로 대문자 표시하며 JPEG는 `JPG`로 통일한다. `firstFile:null`은 형식 라벨을 생략한다. 알 수 없는 MIME은 일반 파일로 표시하고 이미지 캔버스를 열지 않는다.
- PDF·이미지·GIF는 기존 캔버스·페이지·주석을 쓴다. MD·TXT·CSV에는 본문을 표시하고 주석 요청·컨트롤, 페이지 이동, 캔버스, 확대는 사용하지 않는다. 원시 HTML을 DOM으로 삽입하지 않고 React 텍스트 노드로 처리한다. MD는 제목·단락·순서 있는/없는 목록·강조·코드만 서식으로 표현하고 링크/이미지 문법의 URL이나 외부 자원을 자동으로 열지 않는다. TXT·CSV는 공백과 줄바꿈을 보존해 줄 접기한다. 수식 평가나 오피스 변환은 하지 않는다.
- 텍스트 계열에서 DTO 크기가 1,048,576 B 초과면 본문을 가져오지 않는다. 미리보기 대상의 실제 다운로드도 바이트 상한을 넘는 즉시 중단한다. 누락·변경된 Drive 객체 또는 디코딩 실패는 기존 파일 오류·재시도 처리에 연결하고 미리보기 오류에서도 파일 행의 저장 아이콘으로 원본을 받을 수 있다.
- 보기 방식과 첨부 개수에 관계없이 각 파일명의 오른쪽에 테두리 없는 저장·제거 아이콘을 한 쌍으로 배치한다. 단일 파일도 파일 행을 표시한다. 기존 `IconButton`의 `save`·`delete`를 재사용하며 파일명과 동작명을 합친 접근 이름·툴팁을 ko/en/ja로 제공한다. 아이콘 터치 영역은 각각 최소 44×44px로 확보한다. 여러 파일일 때 파일명은 뷰어 선택, 아이콘은 그 행의 파일에 동작한다. 저장 또는 제거가 현재 표시 중인 파일로 묵시적으로 바뀌지 않아야 한다.
- 저장 아이콘은 파일 원본 다운로드를 시작한다. 다운로드 전용 화면의 본문은 형식·크기·“파일을 다운로드해 기기의 앱에서 열 수 있습니다.”를 표시한다. 선택만으로 다운로드/미리보기 요청을 시작하지 않는다. 저장 진행 중 같은 파일 중복 클릭을 차단하고, 해당 행에 실패 문구 “파일을 저장하지 못했습니다.”를 표시한다. 같은 저장 아이콘으로 재시도할 수 있다. Drive 연결 복구와 파일 없음 안내는 기존 흐름을 사용한다. 선택 이동·로그아웃·화면 종료 후 늦은 응답으로 링크 열기, 이전 본문 표시 또는 캐시 갱신이 일어나지 않아야 한다.
- 제거 아이콘은 기존 파일 삭제 확인과 권한 검사를 거친다(`frontend/src/components/notes/DocViewer.tsx:303–322`). 취소 시 파일·선택을 유지한다. 성공 시 제거된 행만 사라지며, 선택 파일을 제거하면 기존 파일 목록 순서의 첫 파일 또는 빈 상태로 이동한다. 기존 파일 메뉴의 같은 삭제 액션을 파일 행 아이콘으로 옮긴다. 전체 노트 삭제 메뉴는 기존 검증·동작을 쓴다.
- 390·768·1150·1280px 대화상자는 단일 열과 내부 세로 스크롤을 사용한다. 바닥 버튼은 기본적으로 같은 행에서 높이·중심선을 맞추고 줄바꿈이 필요한 경우 가로 스크롤 대신 새 행을 쓴다(`data-align-group`은 같은 행에 있는 요소에 한정). 뷰어는 파일명과 아이콘을 한 행에서 가운데 선에 맞추고 긴 파일명은 자기 영역 안에서 줄바꿈한다. 형식 안내 텍스트도 창 안에서 줄바꿈한다. 닫기·올리기와 파일 아이콘의 터치 높이는 최소 44px다. 네이티브 dialog의 Escape와 트리거 포커스 복귀, B의 키보드 펼치기, 상태의 `role="status"`와 실패 알림, 모바일 다크 모드를 확인한다.

## 6. 승인 후 검증

| ID | 실패를 방지할 동작과 단언 |
| --- | --- |
| NF1-V1 형식 검증 | 정상 실물 fixture 전부와 확장자 대문자·JPEG 별칭·UTF-8 BOM을 받는다. 다른 ZIP/CFB 계열 이름으로 바꾼 파일, 잘린 서명, 잘못된 UTF-8·NUL, 손상/상한 초과 컨테이너를 거부한다. 범용 ZIP과 SVG가 목록에 없는지 확인한다. 서버와 Drive 사전 검사에 같은 자료를 사용한다. |
| NF1-V2 API·마이그레이션 | 기존 행을 넣은 V21 DB에 다음 마이그레이션을 적용한다. 기존 네 형식과 신규 전 형식의 등록·조회·다운로드, 미허용 MIME의 DB 거부, `201 {file}`, URL 응답의 nullable/TTL, `400`과 정확한 `detail.allowed`를 확인한다. |
| NF1-V3 권한·한도·경합 | 계정 B가 A 파일의 URL·삭제·등록과 A 노트 첨부에 접근하면 404. 정책 실패에서 객체 전송/서명 생성이 없음을 확인한다. 20개·20 MiB·사용자 할당량 경계, 동시 마지막 첨부, 저장 후 DB 실패 보상, 취소 후 지연 완료, 부분 성공 뒤 재시도를 단언한다. |
| NF1-V4 렌더와 다운로드 | PDF/이미지 주석이 열리고 GIF는 단일 페이지로 열린다. 텍스트 세 형식 및 1 MiB 경계, 파일 전환·세션 전환 시 이전 본문/다운로드 폐기, HTML/링크/CSV 수식이 실행되거나 외부 요청을 만들지 않음을 확인한다. 다운로드 전용 선택은 자동 다운로드·미리보기·주석 요청이 없음을 검사한다. |
| NF1-V5 다운로드 실연동 | 로컬 테스트 Storage에서는 직접 서명 응답과 앱 첨부 응답을 비교한다. 앱 다운로드의 한글·공백 파일명, 실제 응답 헤더, 원본 바이트 동일성과 소유권을 확인한다. 미리보기는 다른 오리진과 서명 만료·재시도를 별도로 검증한다. 권한 있는 테스트 Drive에서 업로드·참조 등록·브라우저/앱 다운로드와 연결 끊김·삭제된 파일을 직접 조작한다. 테스트 공급자가 없으면 실연동 미검증으로 남긴다. |
| NF1-V6 화면 배치 | 승인 후 `test/e2e/layout/notes.spec.js`와 자료 뷰어 시나리오에 실패 단언을 먼저 추가한다. B 기본 접힘·펼치기, 닫기·올리기 곡률 일치(G9a), 파일명 포함 아이콘 접근 이름(G9b), 비선택 파일 행 액션 대상, 제거 확인 취소, 긴 파일명, 좁은 화면, 저장 실패, 블록 이미지 허용 범위 회귀를 `test/e2e/notes-workspace.spec.js` 등과 교차 검증한다. 4폭 및 다크 스크린샷 Q1–Q9, 로컬 실행에서 업로드→보기→다운로드를 직접 조작한다. |

표적 검증 후보는 `./gradlew test --tests '*NoteFileValidatorTest' --tests '*NoteFileApiTest'`, `node --test test/nt2a_note_upload.test.js`, `npx playwright test test/e2e/layout/notes.spec.js test/e2e/notes-workspace.spec.js`다. 구현 결과와 실행 명령은 [NF-1 결과](../결과/NF-1.md)에 기록한다.
