# PLAYER 직접 조작

> **완료 2026-12-29** — 마지막 PR #197

2026-12-29 · 사용자 승인. 기존 YOUTUBE 계기판만 변경. drawyourhtml PLAYER-1141 r29→30, PLAYER-390 r1→2. 기존 악보·API·미추적 HOME 파일 보존.

| 상태 | 폭 | 열과 맞춤 |
|---|---|---|
| 영상 없음, A/B 미지정, 지정, 반복 켜짐·꺼짐, 대기, 속도 입력 | 390·768 | 영상 아래 구간·속도·반복 3열. A/B 버튼 player-points:top,bottom, 네 막대 player-rates:top,bottom |
| 동일 | 1150·1280 | 영상 오른쪽 세로 3행, A/B 중앙 세로선, 길이 우상단. 영상과 player-top:top@1000 유지 |

단일 클릭 현재 위치 지정, 같은 끝점 연속 클릭은 첫 변경을 원복하고 기존 시트, 500ms 길게 누르면 시트. 속도는 숫자 없는 막대만 0.25·0.5·0.75·1 순서로 확대. 빠른 입력 허용, 길게 누르면 영상 지원 배속 직접 입력. 반복 숫자는 기존 메뉴와 같은 상태. 근거 PracticePage.tsx:1055–1139, PlayerConsole.tsx:34–73, SongRoutes.kt:71.

## 구현·검증

- drawyourhtml Doloop 프로젝트 89c9fe88-b09f-46a8-9cb3-30412d26a1b7. 사용자 편집본을 읽고 두 시안의 구간·막대·반복 색만 변경, read_frame으로 리비전과 새 요소 확인. 기본 캔버스 폭은 그대로다.
- frontend/src/components/practice/PlayerConsole.tsx, PlayerConsole.module.css — A/B 독립 버튼, 세로 구분선, 길이 헤더(탭 시 기존 창), 동일 지점 350ms 이내 또는 브라우저 다중 클릭 시 복원·시트, 500ms 길게 누르기, 이동·취소·초점 이탈 처리. F2/Alt+Enter도 열기. 막대 4개 높이 4→10px, 누를 영역 높이 44px 이상. 옆 숫자의 기존 순환 유지. 반복은 재생 여부 대신 실제 loopOn 기준, 미지정은 비활성.
- frontend/src/pages/PracticePage.tsx, PracticePage.module.css — 현재 위치 지정·이전 점/반복 상태와 횟수 복원 및 저장값 갱신, 선택 변경 가드, B 지정 후 400ms 자동 점프 보호, 기존 반복 토글 재사용. 빠른 명시적 배속 선택은 마지막 명령까지 전송. 곡 교체 시 지원 목록 초기화. 기존 Sheet로 속도 직접 입력, 0.25~2 범위와 영상 지원 목록 검사. 직접 입력값은 해당 곡 진행에 저장, 기본 막대는 고정.
- frontend/src/lib/i18n/{ko,en,ja}.mts — practice.applyRate(적용/Apply/適用), practice.supportedRates(지원하는 배속/Available speeds/利用可能な再生速度 · {rates}).
- test/e2e/layout/practice.spec.js — 막대 선택자 변경, 재생기 지연 응답 대역, 4폭 배치·즉시 클릭·더블 클릭 복원·길게 누르기·반복·미지원 거부·1.25 직접 적용·드래그 취소·재생 중 B 복원 검사.
- Red: npx playwright test test/e2e/layout/practice.spec.js -g 'PLAYER 직접 조작 배치 390' → A/B 기대 2, 실제 0. 초안 DR-6 단계 밖 글자 크기 실패 후 허용 단계로 교체. node --test test/design_rules.test.js 13/13 통과.
- npm run build 성공, dist/index.html 및 index-BoMncrwE.js 확인. LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js test/e2e/native-deeplink.spec.js test/e2e/remote-player.spec.js -g 'PLAYER 직접 조작|계기판 속도|FT practice (guest |userData )|UXR3-PL0[12]|구간 시트 열 정렬|DL-|remote-player' --workers=3 → 29/29. 로그 /tmp/dlp-build.log, /tmp/dlp-broad.log.
- ~/Documents/RemoteBuild/project doloop verify 종료 0, 8b0ada044e9a4f2a866b06ac767c36de, 웹 빌드·Node 682 통과, 5 skipped, 실패 0. /tmp/dlp-remote.log.
- 로컬 node server.js + Chromium 터치 모의 조작 320·390·768·1150·1280에서 배속 더블 탭 후 시트 없음, 길게 누르면 시트, 반복 해제 확인. test-results/player-cells/{폭}.png, screen-{폭}.png, input-{폭}.png. 390·768은 가로 3열, 1150·1280은 세로 3행. 양 끝점·선택 막대·현재 배속 분리 확인. 정적 시안과 달리 길이는 mm:ss 표기, 배속·횟수는 현재 상태에 따름. 사용자 UX 판정 대기.
- 미실행: 실기기·실제 YouTube 미디어·전체 Playwright 회귀·Doloop Git 게시·배포. 다음은 사용자 게시 승인 후 주니어 4단계. step/HM-3 상태와 PR #196 실제 머지 확인 후 별도 브랜치에서 이번 9개 파일만 처리. HOME_입력중심_* 3개는 제외한다.

## 4단계 (2026-12-29)

위 "Git 게시·전체 회귀 미실행" 기록 이후의 결과는 [결과](../결과/PLAYER_직접조작.md)에 있다.
