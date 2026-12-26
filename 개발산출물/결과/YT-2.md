# YT-2 결과 — 유튜브 재생목록 연결 (화면)

2026-12-26 · Mac · 시니어(Codex) 구현, 주니어(Claude) 4단계 검증·게시 · `step/YT-2` → `main` · 기준 `78758615`(PR #185 머지) · **중간 step 끝**(전체 회귀 1회).

## 인수 판정

기준은 [화면계약](../명세/화면계약_유튜브재생목록연결.md), [확정 시안](../명세/YT-2_시안.html) 01~04·05 A, [구현명세](../명세/YT_구현명세.md) §5.4·§6이다. 변경 파일·문자열 상세는 [진행 파일](../진행_YT_유튜브재생목록연결.md)에 있다. 판정 환경은 **로컬 `server.js`가 낸 `dist/` + 모의 API 응답**이며 실서버·실제 YouTube 통합은 아니다.

| 항목 | 판정 |
| --- | --- |
| 01 가져오기 창의 연결 선택·안내·오류 | 타깃·전체 E2E 통과 |
| 02 폴더 `⋯`·상태 6종·확인·해제 | 타깃·전체 E2E 통과 |
| 03 공개·자동 연동 전 확인 | 시험 통과, 아래 표시 수정 후 시안과 일치 |
| 04 결과와 미조회 분리 · 05 A 검색 링크 | 타깃·전체 E2E 통과 |
| 서버 계약·DB·의존성 | 변경 없음 |

## 주니어 검토

diff를 화면계약·시안과 대조했다. 화면 캡처에서 03 경고가 시안과 달라 표시만 고쳤다.

- 시안은 두 문장이 두 줄인데 한 문단으로 이어졌다 → `playlist.warning`(ko·en·ja)에 줄바꿈, `white-space: pre-line`.
- 본문색이 `--ink`가 아니라 설정 화면의 `.setSec p`(`--muted`)에 덮였다 → `div.linkWarning p`로 우선순위를 올렸다.
- 390px에서 `돼/요.`로 끊겼다 → `word-break: keep-all`.

동작·계약·시험 단언은 바꾸지 않았다.

## 전체 회귀

| 명령 | 결과 |
| --- | --- |
| `~/Documents/RemoteBuild/project doloop verify` | 종료 0 — 682개 중 677 통과, 5 건너뜀, 실패 0 |
| `~/Documents/RemoteBuild/project doloop backend` | 종료 0 — `BUILD SUCCESSFUL` 3분 38초 |
| `npm run build` 후 `npx playwright test` | 종료 0 — 1,832 통과, 실패 0 |

위 회귀는 줄바꿈까지 반영한 작업 트리에서 돌렸다. 그 뒤 `Community.module.css`의 선택자·`word-break`만 바꿨고, 이후 `npm run build`, Node 타깃 34/34(`i18n`·`design_rules`·`m223_community`), `LAYOUT_SHOTS=1` `layout/playlist-links`·`layout/profile`·`community` E2E 294/294를 다시 통과했다. 최종 head의 전체 E2E는 PR `full-e2e` CI가 근거다(아래).

## 화면 대조 증거

Mac 로컬, Git 제외: `test-results/layout-shots/yt2-review.html`(시안·제품 같은 폭 대조판)과 `yt2-{390,768,1150,1280}-{01,02,02-confirm,03,04,05}[-ref].png`, 404·다크·낮은 창·Pro 캡처. 캡처는 최종 CSS로 다시 만들었다. 주니어는 390px 01~05, 1280px 02, 768×360 메뉴, 03 시안을 직접 열어 봤다.

## 흐름 점검 (확인한 사실)

| 항목 | 내용 |
| --- | --- |
| F1 다음 행동 | 미리보기에서 대표 행동은 `가져오기`, 결과에서는 `닫기` 하나 |
| F2 결과 표시 | 처리 중·결과 수치·새 곡 알림·상태 6종·실패 문구를 해당 위치에 표시 |
| F3 되돌리기 | 입력 폐기·해제·공개는 확정 전 취소 가능, 취소 시 쓰기 0회 |
| F4 누름 수 | 연결 3회, 폴더 확인 2회·해제 3회, 공개 확정 2회 |
| F5 이상 상태 | 404 안내 펼침, 실패 시 기존 목록 유지, 계정 전환·해제 뒤 늦은 응답 폐기 |

Q1~Q13·F1~F5의 **사용자 판정은 대기**다.

## 미실행 범위

실서버·실제 YouTube 계정·실기기(iOS·Android)·운영 배포. YT-3(값 구분·만료 처리)·YT-4는 구현하지 않았다.

## 배포 조건

YT-1 서버(V28)가 먼저 배포돼야 한다. **YT-1 운영 배포 후 21일 이내에 YT-3 만료 처리 배포**가 필요하다(명세 §4).

## PR · CI · 리뷰

- PR: [#186](https://github.com/choise-hun/doloop/pull/186) (`step/YT-2` → `main`, 커밋 `f9c1a963`, `full-e2e` 라벨).
- CI([run 51894010900](https://github.com/choise-hun/doloop/actions/runs/51894010900)): 첫 시도에서 E2E 16번 샤드 `score-practice.spec.js:875`(SC4-R5) 1건 실패. 이번에 바꾸지 않은 영역이고 로컬 전체 E2E는 통과했다. 실패 job 재실행(2차 시도) 성공, Kotlin job은 서버 무변경이라 건너뜀. PR 화면에 남은 실패 표시는 라벨 때문에 취소된 [run 51894010548](https://github.com/choise-hun/doloop/actions/runs/51894010548)의 것이다.
- 리뷰: `chatgpt-codex-connector` 지적 1건(P2) — **타당, 시니어 3-P에서 수정, 주니어 재게시**([스레드](https://github.com/choise-hun/doloop/pull/186#discussion_r5058711284)). 새 head의 CI·리뷰 결과는 아래 "재게시"에 적는다.

### 결함 (P2) — 3-P 수정, 주니어 재게시

`frontend/src/components/practice/usePlaylistLinks.tsx`의 `run`/`begin`은 새 요청을 시작할 때 진행 중 요청을 abort하고 늦은 응답을 통째로 버린다. 첫 자동 sync 중 `visibilitychange`(직접 확인·해제·가져오기 뒤 목록 갱신도 같음)가 겹치면, 서버가 이미 저장한 곡의 `imported`·`linked`를 잃는다. 뒤 요청은 간격 제한으로 0을 받을 수 있어 새 곡이 목록을 다시 읽기 전까지 보이지 않는다. 데이터는 유실되지 않는다.

**수정(3-P, 2026-12-26 시니어 Claude).** 서버 계약·문구·배치는 그대로다.

- sync는 계정·화면 수명의 신호로만 중단한다. 뒤 요청이 시작돼도 응답을 받고, `imported + linked > 0`이면 곡 목록을 조용히 다시 읽는다.
- 겹친 요청의 새 곡 수는 합쳐서 알린다. 뒤 요청의 0곡 결과가 알림을 지우지 않는다.
- 늦은 응답의 `links`는 그 사이 해제나 가져오기 뒤 목록 갱신이 없었을 때만 반영한다. 해제 뒤에는 곡 목록만 갱신하고 연결·메뉴·알림은 바꾸지 않는다.
- 계정 전환·화면 이탈 뒤 응답은 전부 폐기한다. 직접 확인 중복 차단도 유지한다.

| 검증 (Mac 로컬, 모의 API) | 결과 |
| --- | --- |
| 수정 전 코드 | 겹침 4건(응답 순서 2 × imported/linked)·직접 확인 겹침·가져오기 겹침·해제 뒤 곡 목록 갱신, 7건 실패 |
| 수정 후 `layout/playlist-links` | 25/25 통과 |
| 폴더 패널을 쓰는 E2E 11개 파일 | 542건 중 540 통과, 2 실패. 1건은 새 시험의 준비 단계 누락(수정 후 통과), 1건은 `score-practice.spec.js:340`(SC4-E7) |
| SC4-E7 단독 10회 반복 | 10/10 통과. 재현되지 않았고 원인은 확정하지 않았다 |
| `npm run build`, Node 타깃(`i18n`·`design_rules`·`m223_community`) | 종료 0, 34/34 |

시니어 3-P 시점에는 전체 회귀를 돌리지 않았다. 위 "전체 회귀" 표는 수정 전 코드의 결과이고, 수정 후 결과는 아래다.

#### 수정 후 전체 회귀 (주니어, 2026-12-26)

| 명령 | 결과 |
| --- | --- |
| `~/Documents/RemoteBuild/project doloop verify` | 종료 0 — 682개 중 677 통과, 5 건너뜀, 실패 0 |
| `npm run build` 후 `npx playwright test` | 종료 0 — 1,838 통과, 실패 0 (`score-practice` SC4-E7 재현 없음, 원인은 미확정) |

Kotlin은 서버 무변경이라 다시 돌리지 않았다. 실서버·실제 YouTube는 미실행이다.

### 재게시 (2026-12-26)

- 커밋 `25185694`(3-P 수정). CI([run 51896469437](https://github.com/choise-hun/doloop/actions/runs/51896469437)) 첫 시도 성공: `full-e2e` 16개 샤드·Node 22·Docker 스모크·`CI ok` 통과, Kotlin job은 서버 무변경이라 건너뜀.
- 리뷰: Codex P2 스레드에 반영 [답글](https://github.com/choise-hun/doloop/pull/186#discussion_r5058798588) 후 resolve. 새 커밋에는 Codex 자동 리뷰가 달리지 않았다(마지막 리뷰 대상 `f9c1a963`, 수정분의 봇 재리뷰 없음).
