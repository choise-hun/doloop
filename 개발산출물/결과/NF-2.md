# NF-2 NOTES 이미지 ZIP 일괄 추가

2026-12-07 · Windows · GPT 시니어. [NF-1 PR #115](https://github.com/choise-hun/doloop/pull/115)의 main 머지 `0da7632`를 확인했다. `git fetch origin`과 `git merge --ff-only origin/main` 후 `step/NF-2`에서 [확정 B안과 ZIP 계약](../명세/NF-2_구현명세.md)을 구현했다. 착수 때 있던 진행 기록·명세·시안 원본을 보존해 함께 게시한다.

## 구현

- 자료 올리기와 기존 자료의 파일 추가가 한 선택 영역으로 일반 파일 여러 개 또는 ZIP 한 개를 받는다. 검사 결과에 자연 정렬한 이미지와 건너뜀 사유를 표시한다. 준비 화면에는 일반 파일을 별도로 추가할 수 있도록 선택 버튼을 유지했다. [공용 창](../../frontend/src/components/notes/NoteUploadDialog.tsx)
- 중앙·로컬 헤더, 데이터 디스크립터, 범위, 실제 해제 길이와 CRC를 확인한다. Stored·Deflate, UTF-8·CP437, 선언 및 실제 해제 상한을 적용한다. NF-1 오피스 ZIP 식별은 기존 구조 조건을 쓰며, CRC와 제한된 해제 처리만 공유한다. [이미지 ZIP 검사](../../frontend/src/lib/noteImageZip.mts) · [공용 해제](../../frontend/src/lib/zipEntry.mts)
- 파일마다 기존 첨부 API를 순차 호출한다. 중단하면 진행 중 요청의 확정 결과를 반영하고 다음 요청을 막는다. 30초 이후 결과 미확정인 생성·등록은 재전송을 잠근다. 재시도에서는 같은 자료에 대기 중인 파일만 보낸다. 자료 ID가 확인되면 상세를 새로 조회한다. 생성 직후 빈 자료는 삭제 시점까지 다른 탭의 변경이 없음을 보장할 조건부 삭제 계약이 없어 유지한다. [전송](../../frontend/src/components/notes/noteZipUpload.ts)

## 검증

| 조건 | 실행과 관찰 |
| --- | --- |
| NF2-V1 | 두 자료 진입점, 일반 파일과 ZIP 혼합 거부 및 기존 선택 유지, 남은 칸 0·같음·1개 초과, 폴더·한글·CP437·숫자 정렬·중복 이름·이미지 5개 확장자와 건너뜀 사유를 확인했다. 블록 이미지 첨부와 Drive 오피스 ZIP 판독을 표적으로 회귀 확인했다. |
| NF2-V2 | `node --test test/note-image-zip.test.js` 4건. 100 MiB ZIP, 이미지 20 MiB, 선언 합산 100 MiB, 항목 1,000개, 디렉터리 8 MiB의 정확한 경계와 초과, 지원 외 방식·헤더·크기·CRC 오류, 실제 출력 초과와 pako 경로를 확인했다. 브라우저에서 검사 중 취소·손상 ZIP 뒤 생성과 등록 요청이 0건임을 확인했다. |
| NF2-V3 | 검사 취소 직후 재선택과 늦은 읽기 폐기, Escape 중단 시 현재 응답 반영, 자료 생성 대기 30초 종료, 계정·자료 전환 시 후속 전송 및 이전 응답 반영 차단을 확인했다. |
| NF2-V4 | 같은 자료의 대기 파일 재시도와 상대 순서, 확정 형식 오류 행 표시, Drive 미확정 등록에서 재전송·원본 삭제 차단을 확인했다. `gradlew.bat test --tests '*NoteFileApiTest.NF2*' installDist --console=plain`에서 PostgreSQL Testcontainers API 테스트 1건 통과. 두 저장소가 마지막 한 칸에 경합할 때 하나만 등록되고 다른 계정 조회·등록은 `404`였다. |
| NF2-V5 | 구현 전 추가한 B안 레이아웃 5건이 ZIP 선택 항목 누락으로 실패했다. 구현 후 `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/notes.spec.js test/e2e/notes-workspace.spec.js test/e2e/note-viewer.spec.js --workers=4` 82건 통과. `npx playwright test test/e2e/note-editor.spec.js -g 'E4-②\|E5 PDF' --workers=2` 2건 통과. |
| 빌드·단위 | `npm run build` 통과. Vite 번들 크기 경고가 남았다. Git 인덱스를 LF로 내보낸 격리 사본에서 `npm test` 590건 통과. 원래 Windows 워크트리의 CRLF 영향을 받은 기존 검사와 분리했다. |

### 로컬 조작

Chromium에서 파일 선택창을 열어 ZIP 선택 → 정렬된 목록 확인 → 올리기 → 기존 자료를 다시 열어 첨부 확인까지 수행했다. 로컬 Ktor와 격리 PostgreSQL을 사용했다. 저장소는 Supabase Storage HTTP 계약을 구현한 로컬 테스트 대역, 인증은 로컬 발급 서명 JWT를 사용했다. 준비 전 쓰기 0건, 이미지 등록 `201` 3건, 원본 다운로드 바이트 일치 2건, 다른 계정 상세 조회 `404`를 확인했다. 기존 자료에 두 장을 추가하는 도중 Escape로 중단해 진행 중 한 장만 등록되고 다음 장이 대기에 남는 것을 확인했다. 두 브라우저 탭으로 마지막 한 칸에 동시에 제출했을 때 `201`과 `403 NOTE_FILE_COUNT_EXCEEDED`가 각각 1건이었고 재조회 결과 첨부는 20개였다. Drive의 OAuth·파일 전송·등록 응답은 브라우저 테스트 대역으로 확인했다.

### 시안과 화면 대조 · 사용자 검토 요청

[로컬 대조표](../../test-results/nf2-review/index.html)에서 시안과 구현을 나란히 볼 수 있다. 시안은 승인된 B안 HTML의 390px 프레임을 각 뷰포트 중앙에 배치해 캡처했다. 앱 캡처는 기존 대화상자 폭, 실제 제목 자동 입력, 저장소 선택을 반영한다. PNG는 `test-results/nf2-review/`에 생성되며 레이아웃 명령으로 재생성할 수 있다.

| 뷰포트 | 시안 / 구현 | Q1–Q13 |
| --- | --- | --- |
| 390px 라이트 | [기본 시안](../../test-results/nf2-review/390-light/design-default.png) / [구현](../../test-results/nf2-review/390-light/app-default.png) · [준비 시안](../../test-results/nf2-review/390-light/design-ready.png) / [구현](../../test-results/nf2-review/390-light/app-ready.png) | 검토 요청 |
| 390px 다크 | [기본 시안](../../test-results/nf2-review/390-dark/design-default.png) / [구현](../../test-results/nf2-review/390-dark/app-default.png) · [준비 시안](../../test-results/nf2-review/390-dark/design-ready.png) / [구현](../../test-results/nf2-review/390-dark/app-ready.png) · [한도 시안](../../test-results/nf2-review/390-dark/design-limit.png) / [구현](../../test-results/nf2-review/390-dark/app-limit.png) · [미확정 시안](../../test-results/nf2-review/390-dark/design-unconfirmed.png) / [구현](../../test-results/nf2-review/390-dark/app-unconfirmed.png) | 검토 요청 |
| 768px | [기본 시안](../../test-results/nf2-review/768-light/design-default.png) / [구현](../../test-results/nf2-review/768-light/app-default.png) · [준비 시안](../../test-results/nf2-review/768-light/design-ready.png) / [구현](../../test-results/nf2-review/768-light/app-ready.png) | 검토 요청 |
| 1150px | [기본 시안](../../test-results/nf2-review/1150-light/design-default.png) / [구현](../../test-results/nf2-review/1150-light/app-default.png) · [준비 시안](../../test-results/nf2-review/1150-light/design-ready.png) / [구현](../../test-results/nf2-review/1150-light/app-ready.png) | 검토 요청 |
| 1280px | [기본 시안](../../test-results/nf2-review/1280-light/design-default.png) / [구현](../../test-results/nf2-review/1280-light/app-default.png) · [준비 시안](../../test-results/nf2-review/1280-light/design-ready.png) / [구현](../../test-results/nf2-review/1280-light/app-ready.png) | 검토 요청 |

F1–F5는 파일 선택 1회 → 검사 완료 상태 읽기 → 올리기 1회 → 결과 확인, 업로드 중단 → 대기 행 확인, 확인된 실패 → 남은 파일 올리기 흐름을 위 조작·테스트 증거로 대조한다. 화면 최종 판정은 사용자가 한다. [Q1–Q13](../../.team_docs/프론트_정렬규격.md#6-스크린샷-검토-자동으로-못-잡는-것) · [F1–F5](../../.team_docs/rules/frontend-ux.md#5-흐름-점검-f1f5--화면-step-결과-파일에-필수)

실계정 Google Drive OAuth, 운영 Supabase Storage, 전체 브라우저·Kotlin 회귀는 NF-2 표적 검증 범위 밖이다. CI 종료 확인과 PR 머지는 사용자 담당이다. 배포는 별도 범위다.
