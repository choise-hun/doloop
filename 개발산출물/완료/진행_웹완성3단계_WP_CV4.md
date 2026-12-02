# 웹 완성 3단계 — WP(크게 보기 · RECENT ▶ · M2-4c) + CV-4(담기 Top 5) 진행

> **완료 2026-12-02** — 마지막 PR (생성 후 번호 기록)

2026-12-02 시니어 기획·명세 완료(PR #98 머지). WP-1 완료(PR #99 머지). WP-2 완료(PR #100 머지). WP-3a 완료(PR #101 머지), WP-3b 완료(PR #102 머지 `1a15efb`). CV4-1 완료(PR #103 머지 `59dffb6`). CV4-2 4단계 전체 회귀·4폭+다크 Q1~Q9 완료(PR 생성 및 CI 확인 진행 중).

- **목표:** [웹 완성 계획 §3](../../계획/웹_완성_계획.md#3단계-wp-기능--cv-4-ui-코드-웹-마무리-기능--담기-top-5-구현)의 웹 마무리 기능 3건과 ‘담기 Top 5’ API·UI 코드를 구현한다. 운영 배포·`YOUTUBE_DATA_API_KEY`·스케줄러 등록은 4단계에서 한다.
- **근거 문서:** [WP 명세](../명세/WP_구현명세.md) · [CV-4 명세](../명세/CV-4_구현명세.md) · [시안](../명세/WP_CV4_시안.html)
- **선행 확인:** `gh pr view 97` MERGED(2026-12-01T16:45Z). `git fetch origin main` → `git switch main` → `git merge --ff-only origin/main`(`6a5d5f9`). 열린 PR 없음, 활성 진행 파일 없음.
- **Step ID 접두어:** `WP-`, `CV4-`. 다른 진행 파일과 겹치지 않는다(`grep` 확인).

## 단계 표

| 단계 | 담당 | 입력 → 결과 | 완료 기준 | 권장 effort | 상태 |
|---|---|---|---|---|---|
| 기획·명세·시안 | 시니어 | 계획 §3·코드 → 명세 2개·시안 | 사용자 결정 기록 | — | **완료** 2026-12-02 (브랜치 `docs/wp-cv4-spec`) |
| **WP-1** 플레이어 크게 보기 | 시니어 구현 → 주니어 4단계 | WP 명세 §1·§2·§5, 시안 §1 → `결과/WP-1.md` | WP1-L1~L3·공통·로컬 확인·CI | medium | **완료** 2026-12-02 (PR #99 머지 `4418acc`) |
| **WP-2** 홈 RECENT 녹음 ▶ | 시니어 구현 → 주니어 4단계 | WP 명세 §1·§3·§5, 시안 §2 → `결과/WP-2.md` | WP2-E1~E5·R1·L1·공통·로컬 확인(supabase·Drive 녹음)·CI | high | **완료** 2026-12-02 (PR #100 머지 `99a8834`) |
| **WP-3a** 운영 후속: 사용자 관리 + 감사 기록 | 시니어 구현 → 주니어 4단계 | WP 명세 §1·§4·§5, 시안 §3 → `결과/WP-3a.md` | WP3-E1·E2·E3·E5·공통·owner 로컬 확인·CI | high | **완료** 2026-12-02 (PR #101 머지 `a8c5310`) |
| **WP-3b** 운영 후속: 신고 처리 + 곡 ▲▼ | 시니어 구현 → 주니어 4단계 | WP 명세 §1·§4·§5, 시안 §3, `결과/WP-3a.md` → `결과/WP-3b.md` | WP3-E4·E6·공통·owner 로컬 확인·CI | high | **완료** 2026-12-02 (PR #102 머지 `1a15efb`) |
| **CV4-1** Top 5 집계 API | 시니어 구현 → 주니어 4단계 | CV-4 명세 §1·§2·§4.1 → `결과/CV4-1.md` | CV4-T1~T9·`./gradlew test`·CI | high | **완료** 2026-12-02 (PR #103 머지 `59dffb6`) |
| **CV4-2** Top 5 탭 UI | 시니어 구현 → 주니어 4단계 | CV-4 명세 §1·§3·§4.2, 시안 §4, `../결과/CV4-1.md` → `../결과/CV4-2.md` | CV4-U1·E1~E6·L1·공통·로컬 확인·CI | high | **완료** 2026-12-02 (PR 생성 중) |

- 순서는 WP-1 → WP-2 → WP-3a → WP-3b → CV4-1 → CV4-2다(CV4-1은 WP-3b 머지 뒤). Step마다 직전 PR이 머지된 뒤 main을 최신화하고 `step/<ID>` 브랜치를 만든다(base main, 쌓지 않음).
- WP-3 구현 diff가 약 814줄(테스트 제외)이어서 미리 정한 경계대로 `WP-3a`(사용자 관리 + 감사 기록)와 `WP-3b`(신고 처리 + 곡 ▲▼)로 나눴다(WP 명세 §4.3). WP는 4 Step(상한)이다.
- [시니어 직접 구현] Step은 핵심 구현, 표적 테스트 1~2개, `npm test`, 수정 화면의 기존 layout E2E 확인, 커밋, 작업 브랜치 push까지 한다. 전체 회귀, PR 생성, CI 대기, 결과 파일은 주니어 4단계가 맡는다.

## 단계별 실행 명령

| Step | 표적 확인 (시니어) | 전체 회귀 (주니어) |
|---|---|---|
| WP-1 | `npx playwright test test/e2e/layout/practice.spec.js -g "WP1"` · `npm test` | `npm run build` · `npm test` · `npm run test:e2e` · `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js` |
| WP-2 | `npx playwright test test/e2e/home-recent-take.spec.js` · `npm test` | 위와 같음 + `layout/home.spec.js` |
| WP-3a·3b | `npx playwright test test/e2e/ops.spec.js -g "WP3"` · `npm test` | 위와 같음 + `layout/settings.spec.js` · `LAYOUT_SHOTS=1 ... layout/settings.spec.js` |
| CV4-1 | `./gradlew test --tests "ulevelp.community.CommunityTopPicksTest"` | `./gradlew test` |
| CV4-2 | `npx playwright test test/e2e/community.spec.js -g "CV4"` · `npm test` | 위와 같음 + `LAYOUT_SHOTS=1 ... layout/community.spec.js` · `full-e2e` 라벨 |

- Mac 포트 함정: `lsof -nP -iTCP:3000 -sTCP:LISTEN`로 다른 워크트리 서버가 떠 있는지 먼저 확인한다(인수인계 메모 §4).

## 명세·계약·시안 단계 기록 (2026-12-02 Claude 시니어)

- **사용자 결정:**
  - D0: WP는 크게 보기, RECENT ▶, M2-4c 세 개를 모두 포함한다. 3NPS는 NP-1·NP-2로 완료했다.
  - C1: 집계는 30일 롤링이다.
  - C2: 이달의 곡 선반 안에 탭으로 둔다.
  - C3: 카드는 순위 숫자와 정사각 표지를 쓴다.
  - D1: 크게 보기 버튼은 헤더의 사각 버튼이다. 순서는 사용자가 수정한 대로 `[크게 보기][분류][곡 목록]`이며 곡 목록이 맨 오른쪽이다.
  - D2: ▶는 녹음이 있을 때만 보인다.
  - D3: 운영 화면은 기존 세로 패널을 확장한다.
  - C4: Top 5가 0곡이면 탭을 숨긴다.
- **시니어 결정(CV-4 명세 S1~S5):**
  - Top 5는 `GET /curation/home`의 `topPicks` 추가 필드로 내려 준다(하위 호환).
  - 후보는 지금 공개 폴더에 있는 곡만이고, 대표 출처를 붙여 기존 pick API를 재사용한다.
  - 결과는 서버 메모리에 10분 캐시하고, V19 `created_at` 인덱스를 추가한다.
- **계약 영향:**
  - API: `CurationHomeResponse.topPicks` 필드만 추가한다.
  - DB: V19 인덱스 1개를 추가한다.
  - WP-2·WP-3는 이미 있는 API만 쓴다. 다만 프론트 `apiClient.admin`에 함수 6개를 추가하고 `AdminFolderPatch`에 `hidden`·`hiddenReason`을 추가한다(서버와 맞춤).
- **근거 확인:**
  - `GET /songs/{id}` 응답에는 이미 `takes`가 있다(`SongService.kt:112`). 녹음 재생 경로는 `SongRecordParts.tsx:92-140`이다.
  - 관리자 API 13개 가운데 프론트에 연결되지 않은 것은 tier-override, credits, reports(GET·PATCH), public-name, audit이다(`AdminRoutes.kt`).
  - 플레이어 측면 열은 `#ppCtl`과 `#ppFolderPanel`이 `practice-side:left,right@961`로 정렬된다.
- **미실행:** 이번 세션 범위가 아니어서 제품 소스·테스트 구현, 빌드·테스트 실행을 하지 않았다. 시안은 브라우저로 열어 사용자가 검토했다.

## PR #98 리뷰 처리 (2026-12-02 Claude 시니어)

- CI: `aa0782b`에서 통과했다(`CI ok`, 문서 전용이라 테스트 작업은 skip, [run 46698147275](https://github.com/choise-hun/doloop/actions/runs/46698147275)).
- Codex P2 ① `CV-4_구현명세.md` §2.3: 상위 50개를 자른 뒤 자격을 거르면 Top 5가 비거나 모자랄 수 있다는 지적이다. **타당하다.** 자격 폴더 집합 `F`와 비가용 조건을 집계 WHERE(EXISTS)에 넣고 LIMIT 5를 마지막에 하도록 고쳤다. CV4-T9를 추가했다.
- Codex P2 ② CV4-2 범위: `normalizeCurationHome`(`community.mts:139`)이 기존 4개 필드만 다시 만들어 `topPicks`를 버린다는 지적이다. **타당하다(코드로 확인).** 정규화 규칙(§2.4)을 추가하고, CV4-2 범위에 `community.mts`·`m223_community.test.js`를 넣었다(12개). CV4-U1을 추가했다.

## WP-1 시니어 구현 (2026-12-02 Claude 시니어)

- **선행:** `gh pr view 98` MERGED(2026-12-01T17:13Z). main `c0c8214`에서 `step/WP-1`을 만들었다.
- **변경 (6파일, +196/−5):**
  - `PracticePage.tsx`: `ulp:playerWide` 지연 초기화 읽기·쓰기(try/catch, 실패하면 끔), `#playerWideBtn`(`.ppHeadActions` 첫 자식, `aria-pressed`)을 넣었다. `.ppMain`에 `data-wide`를 달고, `#ppCtl`·`#ppFolderPanel`의 정렬 그룹이 켬 상태면 `practice-wide:top@961`로 바뀐다. 헤더 버튼 3개에는 `ppHeadBtns:top,bottom@961`을 붙였다.
  - **명세 보완 1건:** 켬 상태에서는 `#videoBox`도 `practice-top`에서 뺐다. 짝인 `#ppCtl`이 빠지면 구성원 1개로 A1 경고가 나기 때문이다.
  - `PracticePage.module.css`: 960 이하에서는 `.ppWideBtn`을 `display:none`으로 숨긴다. 961 이상 `[data-wide='true']`는 1열 grid이고, `.ppSide`는 2열 grid(`align-items:start`)다. SL-2 ⑥ 높이 맞춤(`contain:size`)은 끔 상태 전용으로 두고, 켬 상태에서는 목록 상한을 320px로 되돌린다. TAB 곡의 `grid-row` 규칙은 같은 명시도 뒤에 오는 규칙으로 덮는다.
  - i18n ko/en/ja: `practice.wideOn`·`practice.wideOff`를 추가했다.
  - `layout/practice.spec.js`: WP1-L1~L3를 추가했다(`checkLayout`으로 G0~G8 확인, 기존 suite와 같이 `G3 #songTitle`은 알려진 예외).
- **검증 (실행함):**
  - `npm run build` 성공
  - `npx playwright test test/e2e/layout/practice.spec.js -g "WP1"` → 3 passed
  - `practice.spec.js` 전체 → 89 passed
  - `npm test` → 585 pass / 0 fail
  - 1280 켬 상태 스크린샷을 눈으로 확인했다(임시, 커밋 안 함).
  - 3000번 포트는 비어 있었다.
- **미실행 (주니어 4단계 인계):**
  - `npm run test:e2e` 전체 회귀
  - `LAYOUT_SHOTS=1` 4폭+다크 스크린샷 Q1~Q9 검토(켬 상태와 TAB 곡 켬 상태 포함)
  - 로컬 앱(도커/`node server.js`)에서 실제 조작 확인
  - PR 생성(base main)·CI 대기·리뷰 처리
  - `결과/WP-1.md` 작성

## WP-2 시니어 구현 (2026-12-02 Claude 시니어)

- **선행:** `gh pr view 99` MERGED(2026-12-01T17:41Z). main `4418acc`에서 `step/WP-2`를 만들었다. 3000번 포트는 비어 있었다.
- **변경 (7파일, +489/−5, 테스트 포함):**
  - `HomePage.tsx`
    - 곡 목록 성공 뒤 `apiClient.songs.get(first.id)`를 한 번 호출하고 `latestTake()`로 `recordedAt` 최신 1개를 고른다(같은 시각이면 앞쪽). 결과는 `{ songId, take }`로 두고 `songs[0].id`가 같을 때만 ▶를 그린다.
    - 경합 방어: 기존 `reqSeqRef` 캡처에 `auth.getUser()?.id` 비교를 더했다. effect 시작(uid 변경) 때 `recentTake`를 바로 `null`로 만든다. 실패는 조용히 `null`. `recentSongCache`에는 녹음을 저장하지 않는다.
    - 재생: 숨은 `<audio preload="none">` 하나. 첫 클릭에 URL을 받는다(`drive`면 `drive.fetchMediaObjectUrl`, 아니면 `apiClient.takes.getUrl`, 둘 다 `safeAudioUrl`). 이후 클릭은 `play()`↔`pause()`만 한다. 비동기 복귀마다 재생 seq·uid를 확인하고, 늦게 온 Drive `blob:`은 바로 해제한다.
    - 정리: `[activeUid, recentTake.id]`가 바뀌거나 언마운트되면 `pause()` → `removeAttribute('src')` → `load()`, Drive `blob:` URL `revokeObjectURL`(frontend-state.md §3).
    - 상태 표시: 대기 ▶ + `m:ss`, 로딩 `disabled`·`aria-busy`, 재생 ❚❚ + 진행선 + `현재 / 전체`, 실패 `#recentTakeMsg`(`msg err`, `role=status`). 진행선 폭은 인라인 `style={{}}` 금지 규칙(R0-T4) 때문에 ref 콜백으로 넣는다(`NoteFolderNav.tsx`와 같은 방식).
  - `HomePage.module.css`: `.recentBodyTake`(3열 `96px minmax(0,1fr) auto`, 썸네일 96px)는 버튼이 있을 때만 붙는다. 원형 40px 버튼(`--paper` 배경, `--ink` 1px 테두리, `--fill1` 미사용), 2px 진행선(`--surface3`/`--ink`)을 추가했다.
  - i18n ko/en/ja: `home.recentTakePlay`·`home.recentTakePause`를 추가했다.
  - `test/e2e/home-recent-take.spec.js`(신규): WP2-E1~E5 6개(E2는 `takes: []`·500 두 경우).
  - `layout/home.spec.js`: `recentTake` 상태를 `layoutSuite`에 넣었다(4폭 G0~G8). WP2-L1(390·768·1280·1920에서 ▶ 있음/없음 카드 높이 ±1px, 버튼·시간이 카드 안, 버튼 40×40)을 추가했다.
- **검증 (실행함):**
  - `npm run build` 성공(`tsc --noEmit` 포함)
  - `npx playwright test test/e2e/home-recent-take.spec.js` → 6 passed
  - `npx playwright test test/e2e/layout/home.spec.js` → 56 passed(새 `recentTake` 4폭·WP2-L1 4개 포함)
  - `npm test` → 585 pass / 0 fail
  - 1280·390·1280 다크 재생 중 RECENT 카드 스크린샷을 눈으로 확인했다(임시, 커밋 안 함).
- **E4 참고:** 컴포넌트 가드를 잠시 빼도 E4는 통과했다. `auth.ts` `requestApi`(302행)가 uid·세대가 바뀐 지연 응답을 `obsoleteRequest`로 먼저 버리기 때문이다(2중 방어). 테스트는 사용자에게 보이는 동작(A의 ▶가 나타나지 않음)을 검증하므로 그대로 둔다.
- **주니어 확인 요청:** 390에서 재생 중 `0:00 / 0:45` 열 때문에 구간 문구(`#recentSongSegment`)가 두 줄로 접힌다. 카드 높이는 같다(WP2-L1). Q1~Q9 검토 때 문제로 보이면 시니어에게 알린다.
- **미실행 (주니어 4단계 인계):**
  - `npm run test:e2e` 전체 회귀
  - `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/home.spec.js` 4폭+다크 스크린샷 Q1~Q9 검토(▶ 있음 상태 포함)
  - 로컬 앱(도커/`node server.js` + 실계정)에서 supabase 녹음·Drive 녹음 각 1회 재생 확인. Drive 인증 팝업이 홈에서 막히는지 함께 본다(명세 §7 미확인)
  - PR 생성(base main)·CI 대기·리뷰 처리
  - `결과/WP-2.md` 작성

## WP-2 시니어 3-P (2026-12-02)

- `git fetch && git switch step/WP-2 && git pull --ff-only` 후 로컬과 PR #100 head가 `764af77`로 일치했다. 이번 세션에서 사용자가 승인한 Git 범위는 P2 수정 커밋, `step/WP-2` push, 기존 PR 최신 head CI 확인이다. 머지는 사용자 담당이다.
- [Codex P2](https://github.com/choise-hun/doloop/pull/100#discussion_r4758567966)는 타당했다. 실패한 URL이 `takeSrcRef`에 남아 재클릭이 같은 소스를 썼고, `play()` 이행 뒤 발생하는 미디어 `error`는 처리되지 않았다.
- `frontend/src/pages/HomePage.tsx:523`의 공통 정리에서 재생 시퀀스를 무효화하고 소스를 제거하며 Drive blob을 해제한다. 첫 재생·재개의 실패와 `<audio onError>`(`:892`)가 이 정리를 사용한다. 재클릭은 메시지를 지우고 새 URL을 요청한다.
- 수정 전 Chromium에서 WP2-R1은 재클릭 뒤 이전 오류 메시지가 남았고, WP2-E3는 로드 실패 메시지가 나타나지 않았다. 수정 후 R1은 Supabase URL 재발급과 메시지 제거를, E3는 Chromium 로드 오류 뒤 Drive blob 해제, 재요청 및 새 오디오 로드를 검증했다(`test/e2e/home-recent-take.spec.js:88,148`).
- `npm run build` 통과. `npx playwright test test/e2e/home-recent-take.spec.js test/e2e/layout/home.spec.js` 63건 통과(재생 7건, 레이아웃 56건). `npm test` 585건 통과.
- 로컬 확인은 `node server.js`를 띄운 Playwright에서 모의 계정·저장소로 수행했다. 실계정 Supabase·Drive 재생/OAuth와 로컬 전체 E2E·Kotlin 테스트는 이번 3-P에서 재실행하지 않았다. 검토 범위는 P2 관련 재생 코드와 회귀에 한정했다.
- 게시된 최신 head의 CI/리뷰 상태는 [PR #100 Checks](https://github.com/choise-hun/doloop/pull/100/checks)와 [PR 타임라인](https://github.com/choise-hun/doloop/pull/100)에서 확인한다.

## WP-3a·WP-3b 시니어 구현 (2026-12-02 Claude 시니어)

- **선행:** `gh pr view 100` MERGED(2026-12-01T22:58Z). main `99a8834`에서 브랜치를 만들었다. 3000번 포트는 비어 있었다(Windows `netstat`).
- **분할:** 처음에 7파일을 한 번에 구현했는데 구현 diff가 약 814줄(테스트 제외)이었다. 그래서 명세 §4.3의 경계대로 나눴다. `step/WP-3a`는 main 위 커밋 1개다. `step/WP-3b`는 `step/WP-3a` 커밋 위에 커밋 1개를 더했다. WP-3b PR은 WP-3a 머지 뒤 `git merge origin/main`으로 맞춘 다음 base main으로 연다(rebase 금지).
- **WP-3a 변경 (5파일, 구현 약 370줄 + 테스트 173줄):**
  - `apiClient.ts`: `admin.setTierOverride`·`adjustCredits`·`resetPublicName`·`listAudit`, 타입 `AdminTier`·`AdminTierOverrideInput`·`AdminCreditInput`·`AdminAuditDto`(서버 DTO 그대로)를 추가했다.
  - `OpsPanel.tsx`: 제목을 ‘사용자 관리’로 바꿨다(`#opsCreator` id는 유지).
    - 요약 줄: `tier (billing · override ~KST 날짜)`를 보이고, 크레딧은 `#opsUserCredits`에 보인다.
    - 티어 override `#opsTierForm`: 선택은 `#opsTierSel`(AppSelect, `none`=해제)이고, 만료일 `#opsTierUntil`은 해제일 때 disabled다. 만료일은 KST 23:59:59를 ISO(UTC)로 보낸다.
    - 크레딧 `#opsCreditForm`: 0이 아닌 정수만 받는다. 0이나 소수면 `#opsCreditHint`를 보이고 버튼을 막는다. 성공하면 크레딧을 갱신한다.
    - `#opsPublicNameReset`: `confirm()`에 이메일과 사유를 보인 뒤 실행한다.
    - 사유는 `#opsReason` 한 칸을 같이 쓰고, 시안대로 맨 아래에 둔다.
  - **명세 보완 1건:** 크리에이터 기본 사유(‘크리에이터 지정’ 등)가 남은 상태에서 티어나 크레딧 입력을 바꾸면 사유를 비운다. 엉뚱한 사유가 감사 기록에 남지 않게 하려는 것이다.
  - `OpsAudit.tsx`(신규):
    - 펼친 동안 조회하고, 늦은 응답은 seq로 버린다.
    - 한 행은 `MM-DD HH:mm`(KST) · action · 대상 · 사유다. 대상은 찾은 사용자면 이메일, 아니면 id 앞 8자다.
    - `<details>`를 펼치면 before/after JSON을 보인다.
    - `#opsAuditMore`는 50행 이상일 때만 보이고 limit 200으로 다시 조회한다.
    - `#opsAuditOnlyUser`는 사용자를 찾았을 때만 보이고 `targetUserId`로 거른다.
  - `Ops.module.css`: `.inlineForm`(칸+칸+버튼, 좁으면 줄바꿈)과 감사 목록 스타일을 추가했다. 토큰만 썼고, 버튼은 모두 `--radius-block`(크리에이터 [저장] 필은 기존 그대로 혼자 한 줄).
  - `ops.spec.js`: WP3-E1(override 저장·해제 본문, 기본 사유 비움), E2(delta 0·소수 차단, 음수 차감, bucket), E3(confirm 취소면 요청 0건, 확인하면 DELETE 사유), E5(50→200, 사용자 필터, 펼침 JSON).
- **WP-3b 변경 (`step/WP-3b`):**
  - `apiClient.ts`: `admin.listReports`·`resolveReport`, `AdminReportDto`·`AdminReportStatus`, `AdminFolderPatch.hidden`·`hiddenReason`를 추가했다.
  - `OpsReports.tsx`(신규):
    - 탭: `#opsReportTab-{open|resolved|dismissed}`(`role=tab`). 대기 탭에 건수를 보인다.
    - 행 `.opsReportRow`: 폴더 제목, 숨김 태그, `by 공개 이름 · MM-DD`, 사유 — 상세.
    - 대기 행 버튼: `.opsReportHide`(숨김·해제), `.opsReportResolve`, `.opsReportDismiss`. 사유는 `#opsReportReason` 하나를 같이 쓴다.
    - 성공 뒤에는 지금 탭만 다시 부르고 다른 탭 캐시는 버린다. 지금 탭까지 비우면 effect가 한 번 더 조회해 성공 문구가 사라지기 때문이다.
    - 409는 ‘이미 처리한 신고예요’를 보이고 목록을 다시 부른다.
  - `OpsFolders.tsx`: 곡 행 제목 칸 아래에 ▲▼(`aria-label` 위로/아래로)를 추가했다. 첫 행 ▲·끝 행 ▼는 disabled이고, 로컬 순서만 바꾼 뒤 기존 [곡 저장]으로 반영한다.
    - 처음에는 grid의 별도 칸에 뒀다. 그러자 설정 운영 섹션 간격 검사(6·12·16)가 11/34/204px로 실패해서 제목 칸 안(간격 6)으로 옮겼다.
  - `Ops.module.css`: 탭과 행 버튼은 `padding-inline: 12px`다(390에서 탭 3개가 한 줄). `.tagBad`(`--bad`)를 추가했다.
  - `ops.spec.js`: WP3-E4(건수, 숨김 본문 `{hidden, hiddenReason, reason}`, 처리 뒤 재조회, 409 재조회, 처리됨 탭은 버튼·사유 칸 없음, 요청 순서), E6(처음·끝 disabled, 저장 전 요청 0건, PUT 순서).
- **검증 (Windows, 실행함):**
  - 처음 전체(3a+3b)로 실행했다.
    - `npm run build` 성공.
    - `ops.spec.js` 24 passed.
    - `ops.spec.js`+`layout/settings.spec.js` 120 passed.
  - 분할 뒤 WP-3a 단독:
    - `npm run build` 성공.
    - 같은 두 spec 118 passed.
    - `npm test` 582 pass / 3 fail.
  - WP-3b(`step/WP-3b`, 3a+3b):
    - `npm run build` 성공.
    - 두 spec 119~120 passed(실패 1건은 위 `page.goto` 시간 초과).
    - `npm test` 582 pass / 3 fail(같은 3건).
  - `npm test` 실패 3건(CH-2c-1-1, CH-2c-3-2, LA-1)은 `git stash -u`로 깨끗한 main에서도 똑같이 실패했다. Windows 줄바꿈 환경 문제로 보고 WP-3와 무관하다고 판단했다. Mac·CI에서 다시 확인해야 한다.
  - 390·1280·1280 다크에서 사용자 관리, 신고, 감사, 곡 ▲▼ 패널 스크린샷을 눈으로 확인했다. 임시 spec은 지웠고 커밋하지 않았다.
- **간헐 실패 주의:** `ops.spec.js`+`layout/settings.spec.js` 전체 실행 8회 가운데 4회는 매번 다른 settings 테스트 1건이 실패했다. 실패 메시지를 남긴 1회는 `page.goto('/settings.html')`가 30초 시간 초과로 끝났다(`127.0.0.1:3000` 응답 지연). 해당 테스트만 반복(92회)하면 재현되지 않았다. 그래서 앱·레이아웃 판정이 아니라 Windows 로컬 서버 지연으로 판단했다. 주니어 전체 회귀·CI에서 시간 초과가 아닌 단언 실패가 나오면 시니어에게 알린다.
- **미실행 (주니어 4단계 인계):**
  - `npm run test:e2e` 전체 회귀
  - `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/settings.spec.js` 4폭+다크 Q1~Q9
  - 실서버 owner 계정 로컬 확인(티어·크레딧·공개 이름·신고·감사 실제 응답)
  - `./gradlew test`(서버 무변경)
  - PR 생성·CI·리뷰
  - `결과/WP-3a.md`·`결과/WP-3b.md`

## CV4-1 시니어 구현 (2026-12-02 Claude 시니어)

- **선행:** `gh pr view 102` MERGED(2026-12-02T02:42Z, `1a15efb`). `git fetch origin main` → `git switch main` → `git merge --ff-only origin/main` → `step/CV4-1` 생성. 작업 트리는 깨끗했다.
- **변경 (4파일):**
  - `src/main/resources/db/migration/V19__community_pick_logs_created_idx.sql`: `community_song_pick_logs (created_at DESC)` 인덱스 1개. 테이블·컬럼 무변경(`ALL_TABLES` 37개 그대로).
  - `CommunityService.kt`: `TopPickDto` 추가, `CurationHomeResponse.topPicks`(기본 `[]`, 맨 뒤 필드) 추가. `CurationPolicy`에 `TOP_PICKS_MAX=5`·`TOP_PICKS_DAYS=30`·`TOP_PICKS_CACHE_MINUTES=10`. `topPicks(now)`(공개 suspend) + `computeTopPicks`: ① 자격 폴더 `F`를 S5 순서(이달의 곡 → curated `sort_order·created_at·id` → 유료 소유자 user `like_count DESC·published_at DESC NULLS LAST·id`)로 만든다. ② `created_at >= now-30일`·`coalesce(is_available,true)`·`EXISTS(F 안 항목)`을 WHERE에 넣고 `count DESC, max(created_at) DESC, video_id ASC` 정렬 후 LIMIT 5. ③ 대표 폴더 = F 우선순위 최솟값. ④ `publicFolderItems(folderId, includeUnavailable=false)`의 같은 `videoId` 항목. 한 번의 `dbQuery`, 외부 HTTP 없음. 캐시는 `AtomicReference<Pair<Instant, List<TopPickDto>>?>`(경과가 음수가 아니고 10분 미만이면 재사용), `internal fun clearTopPicksCache()`. `curationHome`은 기존 4개 필드 결과에 `.copy(topPicks = topPicks(now))`.
  - `src/test/kotlin/ulevelp/community/CommunityTopPicksTest.kt`(신규): CV4-T1~T9. 기존 `CommunityRevivalApiTest` 픽스처(`folder`·`seedVideo`·`user`·`configureApp`)는 private이라 같은 모양으로 복제했다. 시간 의존 검사(T1~T6·T9)는 서비스 인스턴스를 직접 부르고, T7·T8은 HTTP로 확인한다.
  - `DatabaseMigrationAndIntegrityTest.kt`: 대상 버전 18 → 19, V16→최신 업그레이드 실행 수 2 → 3.
- **명세와 다른 점(기록):** CV4-T8은 명세에 `200`으로 적혀 있지만, 처음 담는 곡은 기존 pick API가 `201 Created`(이미 보유면 200)를 준다. 출처 검증 통과를 뜻하므로 테스트는 `201`로 단언했다. curated·user_folder 출처 둘 다 확인했다.
- **검증 (실행함, win):**
  - `./gradlew test --tests "ulevelp.community.CommunityTopPicksTest" --tests "ulevelp.db.DatabaseMigrationAndIntegrityTest"` → `BUILD SUCCESSFUL`, CommunityTopPicksTest 9/9 통과, DatabaseMigrationAndIntegrityTest 11/11 통과(V19 적용 로그 `Successfully applied 3 migrations ... now at version v19`).
  - 인접 회귀(`curationHome` 변경): `./gradlew test --tests "ulevelp.community.CurationApiTest" --tests "ulevelp.community.CommunityRevivalApiTest" --tests "ulevelp.community.CommunityApiTest"` → `BUILD SUCCESSFUL`, 4·15·11건 모두 통과.
- **알려진 한계:** 자격 폴더 `F`는 공개 user 폴더 id 전체를 메모리에 모아 `IN (...)`으로 넘긴다(유료 판정이 Kotlin의 `effectiveTier`라서). 지금 규모에서는 문제없고, 10분 캐시로 호출 빈도를 줄였다(명세 §6 미측정 항목).
- **미실행 (주니어 4단계 인계):** `./gradlew test` 전체 회귀, PR 생성(base main)·CI 대기·리뷰 확인, `결과/CV4-1.md` 작성. CV4-2 UI는 범위 밖.

## CV4-2 시니어 구현 (2026-12-02 Claude 시니어)

- **선행:** `gh pr view 103` MERGED(`59dffb6`). `git fetch origin main` → `git switch main` → `git merge --ff-only origin/main` → `step/CV4-2` 생성. 작업 트리는 깨끗했다.
- **변경 (12파일 — 핵심 4 + CSS, i18n 3, 테스트 4):**
  - `apiClient.ts`: `TopPickDto` 추가, `CurationHomeDto.topPicks?`(옛 서버 대비 선택 필드).
  - `community.mts`: `normalizeCurationHome` 반환에 `topPicks` 추가(§2.4 — 배열 아니면 `[]`, `rank`·`pickCount` 정수 ≥1, `sourceKind` 3종, `folderId` 비지 않은 문자열, `item.videoId` 문자열만 통과, `rank` 정렬 후 5개).
  - `CommunityParts.tsx`: `SongCard`에 `sourceKind`(기본 `monthly_pick`)·`rank`(표지 왼쪽 위 `.rankNum` aria-hidden + `data-rank` + 접근성 이름 앞 `.srOnly` `N위`)·`pickCount`(구간 배지 대신 `[data-pick-count]` `N명 담음`). `FolderRow`에 `rankedItems`·`tabs`·`activeTab`·`onTabChange`. `tabs`가 2개 이상일 때만 `h3` 대신 `role="tablist"`(`#monthlyTab`·`#topPicksTab`, `aria-controls="monthlyPanel"`, roving tabindex ←/→) + `role="tabpanel"` `#monthlyPanel`로 감싼다. 탭 전환 시 `RailScroller`를 `key`로 다시 만들어 스크롤 0, `expanded`는 유지. prop이 없으면 DOM은 그대로(CMR3-*·AS-3 셀렉터 보존).
  - `CurationRows.tsx`(community 변형만): §3.1 표 4가지 분기. `shelfTab` 기본 `monthly`, 데이터 재요청(계정 변경 등) 때 `monthly`로 되돌림(기억 안 함). Top 5가 있으면 `#communityAllEmpty`를 띄우지 않는다. 홈 변형은 손대지 않았다(C2).
  - `Community.module.css`: `.rowTabs`·`.rowTab`(16px, 선택 700 + 2px 밑줄 / 미선택 `--muted` 300)·`.rowPanel`·`.rankNum`·`.pickCount`.
  - i18n ko/en/ja: `discover.topPicks`·`topPicksSub`·`pickCount`·`rankLabel`(명세 §3.3 문구 그대로).
  - 테스트: `m223_community.test.js` CM-U5 빈 결과에 `topPicks: []`, CV4-U1 신규. `community-fixtures.js` `TOP_PICKS_FIXTURE`(출처 3종 섞음)·`CURATION_HOME_TOP_PICKS`. `community.spec.js` CV4-E1~E6. `layout/community.spec.js` `community-top-picks` layoutSuite(4폭+다크) + CV4-L1(스크롤바 숨김·`<` `>` 방향별·카드 윗선 `railCards-monthly:top` 일치·탭 글자 크기 = 줄 제목).
- **명세와 다른 점(기록):** `.rankNum` 글자색을 명세의 `--surface` 대신 `--page-paper`로 했다. `--surface`는 다크에서 `#20201e`라 표지 위 숫자가 보이지 않았다(390 다크 캡처로 확인). `--page-paper`는 두 테마 모두 `#FBFBF8`이라 라이트는 사실상 같고 다크만 고쳐진다. `text-shadow`는 명세대로 `--shadow-ambient`.
- **검증 (실행함, win):**
  - `npm run build`(tsc 포함) 통과.
  - `npm test` → 586건 중 583 pass / 3 fail. 실패 3건(CH-2c-1-1·CH-2c-3-2·LA-1)은 변경을 stash한 main에서도 같은 Windows CRLF 기존 실패다. LA-1 목록에 새로 생긴 2줄(`CommunityParts.tsx`·`CurationRows.tsx` 주석)은 CRLF에서 `//.*$`가 ``을 못 넘는 탓이며, LF로 바꿔 같은 규칙을 돌리면 변경 파일 4개 모두 0건이다(CI는 LF).
  - `npx playwright test test/e2e/community.spec.js -g "CV4"` → 6 passed.
  - `npx playwright test test/e2e/layout/community.spec.js -g "top-picks|CV4-L1"` → 6 passed(4폭 + 다크 + CV4-L1).
  - 화면 인접 회귀 `community.spec.js` + `layout/community.spec.js` + `layout/home.spec.js` → 213 passed / 2 failed. 실패 2건(CMR3-1·CV4-E2)은 둘 다 `page.goto` load 30초 타임아웃이었고, `--repeat-each=3`으로 다시 돌리면 6/6 통과했다(일시적 지연). `.rankNum` 색 수정 뒤 재빌드해 CV4·top-picks·CMR3-3·CMR3-9 14건 다시 통과.
  - 로컬 확인: 위 mock 화면을 1280/390, 라이트/다크로 선반만 캡처해 탭·순위 숫자·`N명 담음`·`>` 방향 표시를 눈으로 확인했다(외부 썸네일은 mock에서 막혀 회색 표지).
- **미실행 (주니어 4단계 인계):** `npm run test:e2e` 전체 회귀, `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/community.spec.js` 4폭+다크 Q1~Q9 검토, 실서버(Ktor+DB) 로컬 앱에서 실제 `topPicks` 응답으로 탭 확인, `./gradlew test`(서버 무변경), PR 생성(base main, `full-e2e` 라벨)·CI·리뷰, `결과/CV4-2.md`.

## 겪은 문제

- 계획 §0·상용 계획 §1에 LB-3 #95와 3NPS가 "대기"로 남아 있었다. 실제로는 둘 다 머지 완료였으므로 이번 문서 PR에서 바로잡았다.

## WP-3a PR #101 시니어 3-P 인계 (2026-12-02)

- 착수 시 `step/WP-3a`의 로컬 HEAD와 열린 PR #101의 head는 `3ca64ec`으로 일치했고 작업 트리는 깨끗했다. 결과와 CI 기준 SHA는 [WP-3a 결과 §6](결과/WP-3a.md#6-pr-101-시니어-3-p-핀포인트-검증)에 기록했다.
- 미커밋 변경 4개는 `frontend/src/components/ops/OpsPanel.tsx`, `test/e2e/ops.spec.js`, `개발산출물/결과/WP-3a.md`, `개발산출물/진행_웹완성3단계_WP_CV4.md`다. 수정 전 지연 응답 테스트는 B 대신 A가 표시되어 실패했고, 수정 후 티어 표적 테스트는 2건 통과했다.
- NA-4는 Windows Chromium 클립보드에 LF로 쓰고 CRLF로 읽는 차이를 실측했다. 별건으로 원인만 판정했다. Windows 전체 회귀에서 동일 단언이 실패하면 이 근거와 대조해 기록한다.
- 주니어 4단계가 변경을 보존해 지정 회귀를 수행하고, `step/WP-3a` 커밋·push로 기존 PR #101을 갱신한다. 코드 변경을 포함한 최신 head의 CI와 새 리뷰를 확인하고 결과를 기록한다. 머지는 사용자가 한다.

## WP-3b PR #102 시니어 3-P 인계 (2026-12-02)

- 기준은 `step/WP-3b` `9b2cfb7`(열린 PR #102 head)이다. 미커밋 변경은 `frontend/src/components/ops/OpsReports.tsx`, `test/e2e/ops.spec.js`, `결과/WP-3b.md`, 이 진행 파일의 4개다.
- 신고 처리 중 탭 선택은 그대로 가능하며, 미조회 탭 GET은 처리와 대기 목록 재조회가 끝난 뒤 시작한다. 수정 전 200·409에서 2건 실패했고 수정 후 기존 신고 흐름 포함 3건이 통과했다. 명령과 단언은 [WP-3b 결과 §6](결과/WP-3b.md#6-pr-102-시니어-3-p-핀포인트-수정-2026-12-02)에 기록했다.
- 주니어 4단계는 로컬 변경을 보존하고 시작 시 브랜치·HEAD·status·diff를 확인한다. 수정분 관련 회귀를 실행하고, 승인된 변경을 커밋·push해 기존 PR #102를 갱신한다. 새 head의 CI 종료와 신규 리뷰를 확인해 결과·진행 기록을 현행화한다. PR 머지는 사용자가 한다.

## CV4-2 주니어 4단계 마무리 (2026-12-02 Gemini 주니어)

- **선행:** `step/CV4-2` (`3679285`, `60675e9`) 확인. 제품·테스트 코드 무수정.
- **검증 결과 ([결과/CV4-2.md](../결과/CV4-2.md)):**
  - `npm run build` 통과 (`✓ 266 modules transformed.`, `7.03s`).
  - `npm test` 586건 중 583 pass / 3 fail (기존 Windows CRLF 3건 `CH-2c-1-1`, `CH-2c-3-2`, `LA-1` 외 실패 0).
  - `npm run test:e2e` 1164 passed / 2 failed (`FT home curation 768px` 30초 타임아웃은 `--last-failed`에서 통과, `NA-4` 1건은 기존 Windows CRLF 클립보드 별건).
  - `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/community.spec.js` 68 passed / 1 failed (`FT community-card-audio playing 1280px` 타임아웃은 `--last-failed`에서 통과), `communityTopPicks` 4폭+다크 Q1~Q9 검토 완료.
- **미실행:** 실서버(Ktor+DB) 로컬 앱 `topPicks` 탭 확인(`.env` 비로컬 및 운영 데이터 필요 → 웹 완성 4단계 운영 확인 이월), `./gradlew test`(서버 무변경).

## 다음 세션 시작 지시

1. PR 머지 후 [웹 완성 계획 §4](../../계획/웹_완성_계획.md) (운영 배포 · `YOUTUBE_DATA_API_KEY` · 스케줄러 등록 · 실서버 `topPicks` 및 실연동 스모크)로 넘어간다.
