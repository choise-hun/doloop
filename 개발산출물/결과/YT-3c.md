# YT-3c 결과 — 유튜브 값·사용자 값(화면)

2026-12-26 · Mac · 시니어(Codex) 구현, 주니어(Claude) 4단계 검증·수정·게시 · `step/YT-3c` → `main` · 기준 `ad6a02eb`(PR #188 머지) · **중간 step 끝**(전체 회귀 1회).

## 인수 판정

기준은 [구현 명세](../명세/YT-3_구현명세.md) §4.5·§6, [화면계약](../명세/화면계약_곡정보_연결만료.md), [시안](../명세/YT-3_시안.html) A안이다. 판정 환경은 **로컬 `server.js`가 낸 `dist/` + 모의 인증·API 응답**이며 실서버 통합은 아니다.

| 항목 | 내용 |
| --- | --- |
| PLAYER 제목 아래 | 아티스트 → 없으면 `채널 · 이름` → 둘 다 없으면 숨김. 그 자리에서 수정, `⋯`에 `아티스트 수정` |
| 곡 수정 창 | 제목 아래 `아티스트` 입력, 채널은 읽기 전용. 바뀐 값만 `PATCH` 1회 |
| 아티스트별 묶음 | 아티스트 없는 곡은 `이름 · 채널`, 둘 다 없으면 `아티스트 미지정` |
| 전역 검색·TRAILS | 채널로도 검색, 보조 글자는 같은 순서 |
| 서버·DB·API | 변경 없음(YT-3b에서 배포된 `channel`·`PATCH artist` 사용) |

시안과 다른 점: 곡 수정 창의 `저장`은 시안의 주황이 아니라 기존 곡 수정 창의 진한 채움을 그대로 썼다.

## 4단계에서 고친 결함

첫 전체 회귀에서 시니어 타깃 범위 밖의 시험 7건이 실패했다.

| 실패 | 원인 | 수정 |
| --- | --- | --- |
| Node 4건(`r0_core`·`r1_settings_notes`·`r3_practice_log`·`rz2_deploy`) | `PracticePage.tsx`의 인라인 `style={{` 3곳(CSP 규칙 위반) | `PracticePage.module.css`의 `.artistBtn`·`.channelMeta`·`.dlgSave`로 옮김 |
| E2E 3건(`WF2-W` 1920×1080, `UR2P-06` 1920×1080·1000) | 아티스트 글자(약 20px)가 `min-height: 44px` 버튼이 되어 재생 줄이 첫 화면 밖으로 밀림 | `.artistBtn` 높이 24px·위아래 -2px로 배치 높이 복원 |

함께 고친 것: 아티스트 입력칸 글자를 14px → 16px(iOS Safari의 초점 확대 방지). 화면계약·서버 계약·문구는 그대로다.

**남는 점:** 아티스트 줄의 누름 높이는 24px로 WCAG 2.5.8(G7a)은 통과하지만 권장 44px(G7b 경고)에는 못 미친다. 바로 아래에 영상이 있어 누름 영역만 넓히는 방법은 효과가 없었다. 44px 경로는 `⋯`의 `아티스트 수정`이다.

## 전체 회귀 (수정 후 최종 코드)

| 명령 | 결과 |
| --- | --- |
| `~/Documents/RemoteBuild/project doloop verify` | 종료 0 — Node 683개 중 678 통과, 5 건너뜀, 실패 0 |
| `~/Documents/RemoteBuild/project doloop backend` | 종료 0 — `BUILD SUCCESSFUL`, 시험 558 통과·실패 0 |
| `npm run build` 후 `npx playwright test` | 종료 0 — 1,856 통과, 실패 0 |
| `git diff --check` | 통과 |

`backend`는 수정 전 실행이며, 그 뒤 Kotlin·Gradle 입력은 바뀌지 않았다.

## 로컬 조작과 화면 대조

`server.js` + Chromium + 모의 API로 최종 코드를 조작했다: `⋯` → `아티스트 수정` → Enter, `EDIT` → 곡 → 비우고 저장, 요청 `{artist:'Jimi Hendrix'}`·`{artist:''}`, 채널 표시 복귀. 390·1280px에서 아티스트 줄 24px, 제목 버튼과 안 겹침, 입력칸 16px 확인.

Git 제외 증거: `test-results/layout-shots/yt3c-review.html`(시안·제품 대조판), `yt3c-{390,768,1150,1280}-{player,dialog,groups}.png`, `yt3c-390-dialog-dark.png`, `yt3c-local-*.png`. 주니어는 390px PLAYER·창·묶음·다크, 768px 창, 1280px PLAYER와 로컬 조작 캡처를 열어 봤다(캡처 일부는 수정 전 것을 봤고, 수정 후에는 390px PLAYER를 다시 확인).

## 흐름 점검 (확인한 사실)

| 항목 | 내용 |
| --- | --- |
| F1 다음 행동 | 제목 아래 줄을 누르거나 `⋯`에서 `아티스트 수정`. 목록에서는 `EDIT` → 곡 |
| F2 결과 표시 | 저장 중 읽기 전용, 성공 시 새 값, 실패 시 입력 유지와 실패 문구 |
| F3 되돌리기 | Esc는 요청 없음, 비우면 채널 표시로 복귀 |
| F4 누름 수 | 줄 → Enter 2회, `⋯` → 수정 → Enter 3회, `EDIT` → 곡 → 저장 3회(글자 입력 제외) |
| F5 이상 상태 | 채널·아티스트 없음, 지연·중복 저장, 500 재시도, 403 입력 유지, 768×600, 계정 전환 뒤 늦은 응답, 연습 위치 저장 경합 |

관찰: 390px에서 채널 묶음 이름은 두 줄로 접힌다. 연습 세션 카드는 서버의 `songArtist`(사용자 값만)를 쓰므로 아티스트를 정하지 않은 곡에는 이름이 붙지 않는다(명세 §4.5 그대로). Q1~Q13·F1~F5의 **사용자 판정은 대기**다.

## 미실행

실서버·실제 YouTube·실기기(iOS·Android)·운영 배포. 배포 후 첫 정기 cron(2026-12-27 00:15 KST)의 200·`links`는 아직 시각이 되지 않아 확인하지 못했다. YT-4는 구현하지 않았다.

## PR · CI · 리뷰

[PR #189](https://github.com/choise-hun/doloop/pull/189) (`full-e2e` 라벨). 제품 head `2d697ef2`, [run 51914513407](https://github.com/choise-hun/doloop/actions/runs/51914513407) 성공(Kotlin job은 서버 무변경이라 건너뜀). PR에 남은 실패 표시는 라벨 때문에 취소된 [run 51914512087](https://github.com/choise-hun/doloop/actions/runs/51914512087)의 것이다. Codex 코드 리뷰 지적 0건([코멘트](https://github.com/choise-hun/doloop/pull/189#issuecomment-8087448156)). 이 문서 커밋 뒤의 CI는 PR에서 확인한다.

## 머지 뒤 할 일

머지가 곧 배포다. 배포 run 성공과 새 리비전 트래픽 100%를 확인하고, 2026-12-27 00:15 KST 이후 `video-titles-refresh`의 200과 `links` 응답을 확인한다.
