# NOTES·PLAYER 목록 개선 검증

## 원인과 적용 범위

- 정확히 280px 차이 — 기존 NOTES 본문 840px, 전역 머리줄 1120px. `variant="narrow"`를 제거하고 노트북·코드 진행 두 탭의 시작선을 맞췄다. (`frontend/src/pages/NotesPage.tsx:95`, `frontend/src/pages/ProgressionsPage.tsx:63`)
- UX1-3a `8a29058`은 노트북 `+`를 옮기고 기존 순서 조작을 유지했다. NT-2a `1b845d4`의 위·아래 버튼은 그 결과 운영 배포 커밋 `c0c4d2b`에도 남아 있었다. 모바일에는 이전 순서 조작도 없었다. 두 레이아웃에 같은 순서 저장을 연결했다. (`frontend/src/components/notes/NoteFolderNav.tsx:63`, `frontend/src/pages/NotesPage.tsx:553`)
- 기존 `PUT /api/v1/note-folders/order`와 `PUT /api/v1/categories/order`를 호출한다. 각각 해당 계정의 실제 폴더 ID 전체를 보낸다. 노트북의 전체와 기본 노트북, PLAYER의 미분류는 고정하고 저장 요청에서 제외한다.
- 드래그 임시 순서와 저장된 순서를 구분했다. PLAYER는 이전 분류 GET이 새 순서를 덮는 것을 막고 응답을 계정·쓰기 세대·세션과 대조한다. 사용자가 마지막 폴더를 접으면 빈 펼침 집합을 유지한다. (`frontend/src/pages/PracticePage.tsx:2141`, `frontend/src/pages/PracticePage.tsx:2429`)

## 검증 자료

- 수정 전 Chromium에서 NOTES 본문 너비 280px 차이, PLAYER 진입 버튼의 글자 표기, 모바일 서랍 358.8px 고정, NOTES 두 탭 간 시작선 140px 차이를 재현했다.
- Playwright는 로컬 Node 서버에서 마우스 드래그, 모바일 터치 이벤트, 키보드, Esc 취소, 순서 요청의 전체 ID, 새로고침, 실패 복구 및 304~1972px 레이아웃을 확인했다. 계정 전환 후 늦은 응답 폐기는 관련 기존 회귀로 확인했다.
- `npm run build:app` 통과. `dist-app`의 NOTES·코드 진행·PLAYER 진입 페이지가 `dist`와 동일한 JS·CSS를 참조하는지 SHA-256으로 확인했다.
- `npm test` 595/595. `LAYOUT_SHOTS=1 npx playwright test`로 `layout/{notes,practice,side-bar,progressions}.spec.js`, `player-category.spec.js`, `notes-workspace.spec.js`를 실행해 256/256 통과했다. 분류 순서 응답에서 순서 필드만 반영하도록 보완한 최종 빌드에서 관련 동작과 화면 15/15를 재검증했다.
- 운영 로그인 화면과 실제 모바일 브라우저는 확인하지 않았다. 로컬 검증은 Chromium과 모의 API로 실행했다.

## 화면 증거

| 검토 항목 | 관찰 및 증거 |
| --- | --- |
| Q1~Q4 폭·열·여백·정렬 | NOTES는 961px에서 노트북 두 열로 전환한다. 좁은 창에서는 칩 줄만 가로 스크롤한다. 제목과 목록의 시작선, 데스크톱·모바일 `+` 가운데선을 단언했다. |
| Q5~Q6 긴 이름·빈 상태 | NOTES의 긴 이름 및 제목, PLAYER의 빈 폴더와 미분류를 시험 데이터로 포함했다. |
| Q7~Q9 상태·다크·형태 | 밝은 테마 기본 4폭과 다크 1280px을 캡처했다. PLAYER에서 펼친 행은 면과 아래 방향 표시, 접힌 행은 오른쪽 방향 표시로 나타난다. 수정 중에는 점선 곡 카드와 폴더 핸들이 보인다. |
| Q10~Q13 사용자가 지정한 차이 | `+` 위치·순서 핸들, 3줄 목록 아이콘, 상자 없는 EDIT·닫기, 펼침 방향을 재현했다. 사전 시안 예외에 해당하는 기존 로컬 구현 개선이므로 사용자 비교 기준은 원본 캡처와 이번 화면 계약이다. 별도 사용자 채점은 받지 않았다. |

로컬 캡처 경로는 `test-results/layout-shots/notes-ws-{390,768,1150,1280,1280-dark}.png`와 `test-results/layout-shots/practice-drawer-folders-edit-{390,768,1150,1280,1280-dark}.png`다.
