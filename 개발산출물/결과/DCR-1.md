# DCR-1 결과 — HOME D · 공통 구분선

2026-12-26 · Mac · 시니어 구현, 4단계 게시 · `step/DCR-1` → `main` · 기준 `cc581e76` · **중간 step 끝**(전체 회귀 1회).

## 인수 판정

근거와 ID별 상세는 [진행 파일](../진행_DCR_콘솔후속.md)의 ‘시니어 구현 보완’ 절, 기준은 [구현명세 §4.1](../명세/DCR_구현명세.md)·[검증명세](../명세/DCR_검증명세.md)다.

| ID | 판정 |
| --- | --- |
| G01·G02 | 타깃 통과 |
| G03·G04 | **모의 환경** 통과 |
| H01~H04 | 타깃 통과(H03 실제 저장소·Drive는 미확인) |
| H05·H06 | **미충족.** 사용자 승인으로 DCR-4에 분리. 대체 데이터 없음(날짜만 표시, 미터 미점등, 신규 수 —) |

## 변경

서버 제품 코드·API·DB 변경 없음.

- HOME: `HomeLoad.tsx`(신규, `새로 시작` 토글·입력·첨부), `HomePage.tsx`·CSS(요약 링크, 채널 4칸, 앞 기간 역산), `AppShell`.
- H03: `linkedNote.ts`(신규)·`NoteUploadDialog`·`BlockEditor`·`DocViewer`·`blockNoteBody.mts`. 블록 본문 v1에 `{type:'file', fileId, name}` 추가. **이 블록을 모르는 이전 버전 앱에서는 해당 노트가 읽기 전용으로 열린다.**
- 공통선: PLAYER·PRACTICE·TRAILS·FEED·LOGS·NOTES·진행 CSS.
- 사전 `ko/en/ja`: `home.dcr.*` 추가, 쓰는 곳이 없어진 `home.*` 17개 삭제.
- 아이콘 `attach`·`paste`·`photoOff`, `~/config` 대응표 반영(`3df3507`).
- 문서: DCR 명세·시안·검증표, 진행 파일, 계획, 인수인계. 미추적 `명세/YT_구현명세.md`는 다른 작업이라 제외했다.

## 4단계에서 고친 것

시니어는 직접 관련 시험만 돌려 아래가 남아 있었다.

| 실패 | 원인 | 수정 |
| --- | --- | --- |
| `i18n.test.js` I0-6 | HOME 개편 뒤 안 쓰는 키 17개 | 세 사전에서 삭제 |
| `i18n.test.js` LA-1 | `data-layout-ignore` 한글 사유 6곳에 표식 없음 | `// i18n-keep:` 추가 |
| `ui-polish` DS24-C2 | 홈 `#goNote`가 `＋` 안의 글자 링크로 바뀜 | `＋`를 연 뒤 `#goUrl` 3px·`#goNote` 무테 확인 |

## 검증 (최종 코드)

| 명령 | 결과 |
| --- | --- |
| `npm run build` | 성공 |
| `npm run test:e2e` | **1,743 통과** (실패 0). 첫 실행 1,742 통과·1 실패(위 DS24-C2) |
| `RemoteBuild/project doloop verify` (빌드·Node) | 681건 중 **676 통과 · 5 건너뜀 · 0 실패**. 첫 실행 2 실패(위 i18n) |
| `RemoteBuild/project doloop backend` (Gradle 전체) | `BUILD SUCCESSFUL` |
| `git diff --check` | 오류 0 |

로그는 `test-results/dcr-1/publish/`(git 무시 경로, 이 PC에만 있다). 로컬 앱 조작과 스크린샷은 시니어 단계 기록(`test-results/dcr-1/fix/local/`, API 모의)이며 4단계에서 다시 하지 않았다. 4단계 수정은 화면 모양을 바꾸지 않는다.

## 미실행

실계정·실제 Supabase 저장소·실제 Drive, 실물 IME·실기기·OS 글자 확대, 실제 소리. Drive 등록 응답이 끊기고 서버에도 등록되지 않으면 Drive에 쓰지 않는 파일이 남을 수 있다. H06 채널별 0/1/3건 전 조합은 DCR-4.

## PR · CI · 리뷰

(게시 뒤 기록)
