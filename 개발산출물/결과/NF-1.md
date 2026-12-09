# NF-1 NOTES 첨부 형식 확대

- 2026-12-06, macOS, GPT 시니어. PR #114 머지 커밋 `b429e20`을 기준으로 `step/NF-1`에서 확정 시안 B와 첨부 계약을 구현했다. Git 승인 범위와 다음 단계는 [진행 파일](../완료/진행_TX_TAB폐기_NOTES형식.md)에 기록했다.
- V22에서 기존 첨부 행을 유지하며 20개 MIME(확장자 21개)을 허용한다. RE:DO는 API가 검사하고 Drive 파일은 브라우저가 전송 전에 검사한다. 두 검사기는 ZIP 식별 항목과 CFB 루트 스트림만 읽으며 파일 형식 검사를 위해 새 패키지를 추가하지 않았다. [서버 검증기](../../src/main/kotlin/ulevelp/service/NoteFileValidator.kt#L68) · [브라우저 검증기](../../frontend/src/lib/noteDocumentValidation.ts#L312)
- PDF와 이미지에는 캔버스·주석을 제공한다. GIF는 한 페이지 정적 이미지로 표시한다. MD·TXT·CSV는 1 MiB까지 표시하고, 한글·오피스·오픈 문서·RTF는 원본을 받는다. 저장·제거는 파일 행 단위다. [뷰어](../../frontend/src/components/notes/DocViewer.tsx#L298)
- 로컬 Storage의 서명 다운로드는 `Content-Disposition: attachment`와 원본을 반환했고 `nosniff`는 없었다. 사용자 승인 후 Ktor가 RE:DO 원본을 내려주는 인증 경로를 추가했다. 기존 서명 URL은 미리보기에 사용한다. Drive는 OAuth로 권한과 검증된 링크를 확인한다. [다운로드 라우트](../../src/main/kotlin/ulevelp/routes/NoteWorkspaceRoutes.kt#L233) · [계약](../명세/NF-1_구현명세.md#4-apidb저장소)

## 검증

| 구분 | 실행과 관찰 |
| --- | --- |
| 웹·앱 웹 번들 | `npm ci`, `npm run build:app` 통과. `dist/`와 `dist-app/`에서 NOTE 진입점·JS·CSS·PDF 워커를 확인했다. Vite 청크 크기 경고가 있다. |
| 서버·Docker | JDK 21에서 `./gradlew clean build installDist`를 실행했다. Gradle 배포 tar/zip과 설치 디렉터리에 서버 JAR과 실행 스크립트를 확인했다. `docker build -t doloop-nf1:local .`로 통합 이미지를 생성했다. |
| 단위·API | `npm test` 587/587. Gradle 전체 469/469. V21 기존 행을 넣은 뒤 V22로 이행, 허용 MIME/미허용 MIME, 전 형식 양쪽 저장 경로·조회, A/B 계정 격리, 요청 길이 헤더가 없는 multipart의 총량 상한, 기존 한도·동시 업로드·보상 삭제를 확인했다. |
| 브라우저 | `LAYOUT_SHOTS=1 PW_WORKERS=3 npx playwright test test/e2e/layout/notes.spec.js test/e2e/notes-workspace.spec.js test/e2e/note-viewer.spec.js test/e2e/note-editor.spec.js` 91/91. B 접힘·키보드·포커스, 행 터치 영역, PDF/GIF·MD/TXT/CSV·다운로드 전용 보기, 1 MiB 메타데이터와 실제 본문 경계, 바이트 동일성, 늦은 저장 취소를 확인했다. 최종 프런트 변경 뒤 NF-1 표적 6/6을 재실행했다. 가짜 Drive에서 전송 전 오류, 확정 실패 보상, 불명확 등록 보존, 다운로드 권한과 링크 제한을 확인했다. |
| 로컬 통합 | 격리한 Supabase Storage·PostgreSQL과 빌드한 Ktor, Chromium에서 MD와 DOCX를 업로드하고 직접 열고 저장했다. 업로드 `201` 2건, Markdown 서식, DOCX 다운로드 안내, 한글 공백 파일명 및 원본 바이트, `attachment`·`nosniff`·`no-store`, 다른 계정 `404`·게스트 `401`을 확인했다. 테스트 발급자와 계정 두 개를 사용했다. |
| 파일 자료 | Ktor multipart와 Chromium 사전 검사에 실제 정상 20형식과 거부 9건을 동일하게 넣었다. 결과는 정상 전부 수용, 거부 전부 차단이다. Office와 ODS는 Apache POI, ODT·ODP·RTF는 Apache Tika, HWP는 pyhwp, HWPX는 hwpxlib의 시료를 썼다. PDF·이미지·텍스트는 로컬에서 생성했다. |

### 화면 캡처 검토

`LAYOUT_SHOTS=1`로 촬영한 업로드 B와 390px 뷰어를 검토했다.

| 확인 | 390px 다크 | 768px | 1150px | 1280px |
| --- | --- | --- | --- | --- |
| Q1 주 행동, Q2 간격, Q3 정렬, Q4 위계 | ○ | ○ | ○ | ○ |
| Q5 빈/다운로드 안내, Q6 단일 열과 내부 스크롤 | ○ | ○ | ○ | ○ |
| Q7 색 사용, Q8 곡률과 줄눈 | ○ | ○ | ○ | ○ |
| Q9 다크 대비 | ○ | 해당 없음 | 해당 없음 | 해당 없음 |

### 확인 범위

- 실제 Google Drive OAuth 계정 선택과 원본 다운로드, iOS/Android 실기기 다운로드는 미실행이다. Playwright의 Drive OAuth와 Drive API는 테스트 응답을 썼다.
- 로컬 전체 Playwright 회귀와 운영 배포는 실행하지 않았다. PR 게시 시점의 CI는 GitHub에서 확인하며, CI 종료와 머지는 사용자가 담당한다.
- ZIP은 패키지 식별에 필요한 일반 ZIP 구조를 검사한다. ZIP64·다중 디스크 패키지에는 해당 식별 경로를 제공하지 않는다.
