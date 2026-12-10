# UR-1 결과 — 공통 머리·상단 메뉴·PLAYER 탭 띠·PRACTICE

> 진행 파일: [진행_UR_화면정리](../완료/진행_UR_화면정리.md) · 사용자 요청 2026-12-10 항목 0~3

## 바꾼 것

- **공통 머리(`components/layout/PageHeader`)**: TRAILS 값(디스플레이 `clamp(24px, 5vw, 38px)`·900·자간 -0.02em + 14px muted 설명) 그대로. 하위 화면은 `back`을 주면 `← 제목`만(설명 숨김). 프로그램 포커스(tabIndex -1) 제목에는 포커스 상자를 그리지 않는다.
  - 적용: PRACTICE(`PRACTICE` + 설명, 묶음 안에서는 `← 기본기 연습`), NOTES·코드 진행(`NotesHeader`), FEED·SETTING·PROFILE은 같은 값으로 CSS를 맞추고 FEED·PROFILE에 설명 한 줄을 더했다.
  - 새 설명 문구(i18n ko/en/ja): `guided.pageSub`, `notes.pageSub`, `community.pageSub`, `profile.pageSub`.
  - PLAYER는 도구 화면이라 큰 제목을 더하지 않았다(탭 띠 높이를 줄이라는 요청과 충돌).
- **상단 메뉴**: PLAYER 상자 제거 → `▶` + 주황 글자. `--fill1`은 라이트 바탕 대비 3.3이라 글자용 토큰 `--point-text`(라이트 `#B83D00` 대비 4.8, 다크 `#FF6B2B`)를 더했다. NOTES BETA 필은 위 메뉴·NOTES 머리 모두 제거(코드 진행 영상 탭의 AI BETA 표시는 유지).
- **PLAYER 탭 띠**: 바탕 `--surface2` 한 줄 띠(높이 59 → 44px), 선택 탭은 굵은 글자 + 2px 안쪽 밑줄. 검색 필은 돋보기 없이 `+ 링크 추가`, 폭 180px·높이 32px. 띠 안 위·아래 여백 6px/6px(1300·768·390·320px 측정 동일). `.playerShell` 폭 계산 451 → 436px.
- **PRACTICE**: 첫 진입 때 제목으로 포커스를 옮기지 않는다(상자처럼 보이던 원인). 설정 창 악기·튜닝은 내용 폭으로(반 폭 늘림 제거). 연습 항목 순서는 ↑↓ 버튼 대신 노트북과 같은 줄 끌기(`startRowDrag`, 터치는 길게 누르기) + 체크박스에서 `Alt+↑↓`.
- 디자인 규칙 `frontend-design.md` 주황·PLAYER 항목 갱신(config 저장소 `9afaec7`).

## 흐름 점검

- F1 다음 행동: PRACTICE 첫 화면 → 묶음 카드 두 개가 주 행동, 설정은 오른쪽 톱니.
- F2 결과 표시: 묶음을 고르면 머리가 `← 기본기 연습`으로 바뀐다. 끌기 중 줄은 옅은 선택 면.
- F3 되돌리기: `←`로 묶음 선택, 끌기는 Esc로 취소.
- F4 누름 수: 순서 바꾸기 1동작(끌기), 링크 열기는 붙여 넣고 Enter 그대로.
- F5 이상 상태: 끌기 뒤 클릭으로 체크가 풀리지 않는다(테스트로 확인).

## 검증

- `npx tsc --noEmit` 통과, `npx vite build` 통과.
- `npm test`: 662 통과, 3 실패(기존 CRLF 3건 — `CH-2c-1-1`, `CH-2c-3-2`, `LA-1`; 깨끗한 main에서도 실패 확인).
- E2E: `layout/shell`·`layout/instrument-practice`·`instrument-practice`·`score-practice`·`beta-badge`·`layout/notes`·`layout/community`·`layout/settings`·`layout/profile`·`layout/progressions`·`layout/score`·`layout.spec` 실행. 바뀐 디자인에 맞춰 `shell`(DS21-N1·N3·N4), `beta-badge`(B1·B2), `instrument-practice`(끌기·Alt 키) 단언을 고친 뒤 재실행 113/113 통과. `SC4-E7`은 466개 병렬 실행 때 한 번 실패, 단독 재실행 통과(타이밍).
- 화면 직접 확인: 로컬 `node server.js` + 가짜 API로 PLAYER·PRACTICE(첫 화면·설정 창·묶음)·NOTES·코드 진행·FEED·SETTING·PROFILE 1300·390px 스크린샷.
