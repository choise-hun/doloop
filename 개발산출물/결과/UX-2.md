# UX-2 대분류 통합 마감 결과 (`UX2-1` + `UX2-2`)

2026-12-08 · 브랜치 `step/UX2-closeout` · 기준 `main` `b424bea` (PR #124, #125 머지)

## 1. 통합 대상 및 선행 머지 확인

| Step | 핵심 내용 | 머지된 PR | 결과 문서 |
| --- | --- | --- | --- |
| **UX2-1** | FEED(`CommunityPage`) 확정 시안 복원 + Spotify 셸, 84일 집계·내 공유 폴더 프로필 이동, `#episodeShareDialog` X 닫기 전환(`G9a` 해소) | [PR #124](https://github.com/choise-hun/doloop/pull/124) (`5b27022`) | [결과/UX2-1](UX2-1.md) |
| **UX2-2** | 운영자 큐레이션 목록·편집 데스크톱 포털 모달/모바일 하단 시트 전환, 공개 스위치+X, 검증 채널 톱니 미저장 이탈 확인 | [PR #125](https://github.com/choise-hun/doloop/pull/125) (`b424bea`) | [결과/UX2-2](UX2-2.md) |

- 선행 PR #125 머지 커밋(`b424beac62be9f5baf9cb9064ee52087072538de`)이 `origin/main`의 조상임을 확인하고, 로컬 `main`을 `origin/main`으로 fast-forward 동기화한 뒤 `step/UX2-closeout`에서 통합 검증을 수행했다. 기존 로컬 stash 5건(`preserve-user-notes-and-trails-drafts` 등)은 보존했다.

## 2. 통합 회귀 검증 결과

| 구분 | 실행 명령 | 결과 및 비고 |
| --- | --- | --- |
| 앱 번들 빌드 | `npm run build:app` (`tsc --noEmit && vite build && node scripts/build-app-web.mjs`) | **통과** (`2464 modules transformed`, exit 0) |
| 단위·규칙 | `npm test` (`node --test test/*.test.js`) | **591/594 통과**, 3건 실패(`CH-2c-1-1`, `CH-2c-3-2`, `LA-1` — Windows Node + CRLF 체크아웃 환경 기존 차이, `UX2-1`·`UX2-2` 신규 회귀 없음; Linux Node 22 CI에서 재확인) |
| 전체 E2E | `npm run test:e2e` | **1273/1274 통과 (3.5m)** — 유일한 실패 1건은 `NA-4`(`test/e2e/note-actions.spec.js:104`, Windows 클립보드 개행 `\r\n` vs `\n` 기존 환경 차이) |
| 레이아웃 + 다크 + 4폭 | `$env:LAYOUT_SHOTS='1'; npx playwright test test/e2e/layout/` | **768/768 통과 (2.8m)** — 전 화면 G0~G9 자동 검사 실패 0건 |

## 3. 4폭(1280/1150/768/390px) + 다크 스크린샷 Q1~Q13 검토

`test-results/layout-shots/`에 생성된 UX-2 영향 화면(`community-*`, `profile-*`, `share-dialog-*`, `settings-userOwnerChannels-*`)의 1280px(라이트/다크)·390px 등 캡처를 직접 열람해 Q1~Q13 기준을 대조했다.

| 화면 | 대표 캡처 (`test-results/layout-shots/`) | 시각 검토 결과 | 판정 |
| --- | --- | --- | --- |
| **FEED (모두/Top 5/LOGS)** | `community-pro-communityPro-{1280,1280-dark,390}.png`, `community-top-picks-communityTopPicks-1280.png`, `community-logs-communityPro-390.png` | 상단 `FEED` + 우측 공유 아이콘, 검색 필, `모두`/`LOGS` 필 칩, 18px 선반 제목, 144px 정사각 패턴 표지, 최근 기록 카드 동일 크기, Top 5 순위 카드, `LOGS` 상단 `내 연습 공유하기 →` 링크 및 390px 하단 탭 4칸 1줄 정렬·다크 대비 확인 | `○` |
| **프로필 (폴더·84일 집계)** | `profile-userWithNames-{1280,390}.png` | `내 공유 폴더 관리`, `84일 연습 집계`(전체/팔로잉 칩) 섹션의 1280·390px 세로 리듬 및 다크 대비 확인 | `○` |
| **연습 세션 공유 창** | `share-dialog-compose-compose-{1280,390}.png` | 머리 우상단 정보·X 닫기 버튼, 푸터 단일 `게시하기` 3px 버튼의 1280·390px 정렬 확인 | `○` |
| **운영 큐레이션 모달·하단 시트** | `settings-userOwnerChannels-{1280,1280-dark,390}.png` | 1280px 라이트/다크 중앙 모달 및 390px 하단 밀착 시트에서 머리 `공개` 스위치+X, 본문 곡 목록·곡 모으기+톱니, 푸터 좌측 빨간 `삭제`·우측 채움 `저장`의 잘림 없는 배치 확인 | `○` |

- 소단계 시안 대조 원본(`test-results/ux2-1/`, `test-results/ux2-2/`)은 각각 [결과/UX2-1](UX2-1.md#p2-시안-대조)과 [결과/UX2-2](UX2-2.md#p2-시안-대조)에 기록되어 있다.

## 4. 미실행·이월 범위

- **백엔드 전체 Gradle 테스트**: `UX-2`는 프런트·E2E·문서 변경으로 백엔드 소스/마이그레이션 변경이 없어 `./gradlew test`는 재실행하지 않았다.
- **실기기·실서버 확인**: 실제 owner 계정·DB·YouTube Data API·실기기는 로컬 고정 모의 응답 검증 범위 밖이므로 출시 전 운영 확인으로 남긴다.
- **후속 이월 항목**: 앱 전체 좌측 색 띠 일괄 제거는 `UX2-1` 결정에 따라 별도 정리 PR로 분리 진행하며, `진행_UX1_UX2_구조개편.md`의 `완료/` 이동은 통합 마감 PR 머지 시 함께 마무리한다.
