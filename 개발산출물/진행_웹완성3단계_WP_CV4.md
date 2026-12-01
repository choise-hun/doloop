# 웹 완성 3단계 — WP(크게 보기 · RECENT ▶ · M2-4c) + CV-4(담기 Top 5) 진행

2026-12-02 시니어 기획·명세 완료(PR #98 머지). WP-1 시니어 구현·주니어 4단계 검증 완료(`결과/WP-1.md`, PR #99 CI 통과). 다음은 PR #99 머지 후 WP-2 시니어 구현.

- **목표:** [웹 완성 계획 §3](../계획/웹_완성_계획.md#3단계-wp-기능--cv-4-ui-코드-웹-마무리-기능--담기-top-5-구현)의 웹 마무리 기능 3건과 ‘담기 Top 5’ API·UI 코드를 구현한다. 운영 배포·`YOUTUBE_DATA_API_KEY`·스케줄러 등록은 4단계에서 한다.
- **근거 문서:** [WP 명세](명세/WP_구현명세.md) · [CV-4 명세](명세/CV-4_구현명세.md) · [시안](명세/WP_CV4_시안.html)
- **선행 확인:** `gh pr view 97` MERGED(2026-12-01T16:45Z). `git fetch origin main` → `git switch main` → `git merge --ff-only origin/main`(`6a5d5f9`). 열린 PR 없음, 활성 진행 파일 없음.
- **Step ID 접두어:** `WP-`, `CV4-`. 다른 진행 파일과 겹치지 않는다(`grep` 확인).

## 단계 표

| 단계 | 담당 | 입력 → 결과 | 완료 기준 | 권장 effort | 상태 |
|---|---|---|---|---|---|
| 기획·명세·시안 | 시니어 | 계획 §3·코드 → 명세 2개·시안 | 사용자 결정 기록 | — | **완료** 2026-12-02 (브랜치 `docs/wp-cv4-spec`) |
| **WP-1** 플레이어 크게 보기 | 시니어 구현 → 주니어 4단계 | WP 명세 §1·§2·§5, 시안 §1 → `결과/WP-1.md` | WP1-L1~L3·공통·로컬 확인·CI | medium | **완료(머지 대기)** 2026-12-02 (PR #99, `31529d1` CI 5 pass/1 skipped, Codex 리뷰 이상 없음) |
| **WP-2** 홈 RECENT 녹음 ▶ | 시니어 구현 → 주니어 4단계 | WP 명세 §1·§3·§5, 시안 §2 → `결과/WP-2.md` | WP2-E1~E5·L1·공통·로컬 확인(supabase·Drive 녹음)·CI | high | 대기 (WP-1 머지 뒤) |
| **WP-3** 운영 화면 후속 M2-4c | 시니어 구현 → 주니어 4단계 | WP 명세 §1·§4·§5, 시안 §3 → `결과/WP-3.md` | WP3-E1~E6·공통·owner 로컬 확인·CI | high | 대기 (WP-2 머지 뒤) |
| **CV4-1** Top 5 집계 API | 시니어 구현 → 주니어 4단계 | CV-4 명세 §1·§2·§4.1 → `결과/CV4-1.md` | CV4-T1~T9·`./gradlew test`·CI | high | 대기 (WP-3 머지 뒤) |
| **CV4-2** Top 5 탭 UI | 시니어 구현 → 주니어 4단계 | CV-4 명세 §1·§3·§4.2, 시안 §4, `결과/CV4-1.md` → `결과/CV4-2.md` | CV4-U1·E1~E6·L1·공통·로컬 확인·CI | high | 대기 (CV4-1 머지 뒤) |

- 순서는 WP-1 → WP-2 → WP-3 → CV4-1 → CV4-2다. Step마다 직전 PR이 머지된 뒤 main을 최신화하고 `step/<ID>` 브랜치를 만든다(base main, 쌓지 않음).
- WP-3 diff가 700줄을 넘으면 `WP-3a`(사용자 관리 + 감사 기록)와 `WP-3b`(신고 처리 + 곡 ▲▼)로 나눈다(WP 명세 §4.3).
- [시니어 직접 구현] Step은 핵심 구현, 표적 테스트 1~2개, `npm test`, 수정 화면의 기존 layout E2E 확인, 커밋, 작업 브랜치 push까지 한다. 전체 회귀, PR 생성, CI 대기, 결과 파일은 주니어 4단계가 맡는다.

## 단계별 실행 명령

| Step | 표적 확인 (시니어) | 전체 회귀 (주니어) |
|---|---|---|
| WP-1 | `npx playwright test test/e2e/layout/practice.spec.js -g "WP1"` · `npm test` | `npm run build` · `npm test` · `npm run test:e2e` · `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js` |
| WP-2 | `npx playwright test test/e2e/home-recent-take.spec.js` · `npm test` | 위와 같음 + `layout/home.spec.js` |
| WP-3 | `npx playwright test test/e2e/ops.spec.js -g "WP3"` · `npm test` | 위와 같음 + `layout/settings.spec.js` |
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

## 겪은 문제

- 계획 §0·상용 계획 §1에 LB-3 #95와 3NPS가 "대기"로 남아 있었다. 실제로는 둘 다 머지 완료였으므로 이번 문서 PR에서 바로잡았다.

## 다음 세션 시작 지시

1. 주니어: `step/WP-1`을 받아 위 "WP-1 시니어 구현"의 미실행 항목을 처리한다(`.team_docs/프롬프트_템플릿_4단계.md` §4). 결과는 `결과/WP-1.md`에 적고, 이 표의 상태를 고친다.
2. WP-1 PR이 머지되면 시니어가 main을 최신화하고 `step/WP-2`에서 WP-2를 구현한다(WP 명세 §1·§3·§5, 시안 §2).
