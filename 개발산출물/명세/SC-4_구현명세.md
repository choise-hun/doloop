# SC-4 구현 명세 — PLAYER 악보 연습(영상|악보 탭 · 메트로놈 · 영상 맞춤 · 바로 고치기 · NOTES 저장)

> 상태: **확정(구현 대기)**(2026-12-09 / Mac / 시니어 Gemini 임시 운용). 사용자 확정: PLAYER 시안(안 B + 2줄 계층·FEED 동일 검색 필·평면 제목·`분류·2`) 및 FEED 검색창 이동(안 1: 헤더 아이콘 좌측, 모바일 돋보기 토글) 포함, 바꿀 파일·검증 계획 승인.
> 기준 브랜치: `step/SC-4` (`main` `9b36f57`, PR #142 머지 반영).
> 근거 문서: [화면계약_악보연습.md](화면계약_악보연습.md)(SC-1 확정) · [SC-2_구현명세.md](SC-2_구현명세.md) §3~§4 · [SC-3 결과](../결과/SC-3.md) · [진행_SC_악보마디연습.md](../진행_SC_악보마디연습.md) · [SC-4_시안.html](SC-4_시안.html)
> 규칙: `.team_docs/rules/frontend-ux.md`, `frontend-layout.md`, `frontend-state.md`, `frontend-design.md`, `testing-security.md`

---

## 0. 설계 Pre-flight 5대 관문 (`file:line` 증거)

1. **격리·호환**
   - `frontend/src/lib/apiClient.ts:2792-2805` — SC-2 `/api/v1/scores/*` 및 `/api/v1/songs/{songId}/score/*` 12개 클라이언트 메서드가 이미 구현됨(`get`, `getUrl`, `putLayout`, `putTempo`, `copyToNotes`, `songLink`, `link`, `unlink`, `putAnchors`).
   - 서버(Kotlin)·DB 스키마(`V24__scores.sql`)·API 계약 변경 **0건**(사용자 지시: 서버 변경 금지).
   - `D10` free 차단 유지: `PracticePage.tsx:195-196` `scoresLocked = Boolean(authState.me && authState.me.limits?.scores === false)`, `ScoreViewTabs.tsx:18,44,48` `aria-disabled` 유지.
   - 계정 전환/로그아웃 격리: `ScoreCard.tsx:117-158` `uid` 변경 시 상태·진행 작업 초기화 + `seq` 캡처 패턴을 SC-4 상태(원본 `DocumentSurface` 캐시, 메트로놈, 맞춤점, 팝오버, 바로 고치기 창)로 확장한다.
2. **동시성·트랜잭션(프론트 레이스 방어)**
   - `PracticePage.tsx:440-448` 영상 재생 중 250ms마다 `currentTime`이 갱신된다(`frontend-state.md` §6 RECFIX-1). `ScoreCard`에 전달하는 영상 브리지(`getTime`, `pause`, `seekTo`)는 ref 기반 안정 참조로 넘겨 `useEffect` 재실행·요청 취소를 방지한다.
   - 원본 PDF/이미지 다운로드(`getUrl` → `fetchScoreBytes` → `openScoreSource`)는 `AbortController` + `seq` + `uid` 캡처로 이전 악보·계정 응답을 폐기하고, 이전 `DocumentSurface.close?.()`를 정리한다.
   - `PUT /layout`(바로 고치기·나중에 고치기)과 `PUT /anchors`(맞춤점 저장)는 각각 `rev` 낙관적 잠금(`409 SCORE_REV_CONFLICT` / `409 SCORE_LINK_REV_CONFLICT`)을 처리한다. 저장 직렬화 루프(SC-3 `ScorePage` 패턴)로 중복 제출을 막는다.
   - 바로 고치기 `<dialog onCancel>`은 `e.target !== e.currentTarget` 가드 + `e.stopPropagation()`을 적용한다(`frontend-state.md` §7).
3. **전제 실재성(직접 열람 확인)**
   - `AppShell.module.css:15` — `.playerShell` 세로 예산 `451px`(SC-3에서 `392px`→`451px`로 변경).
   - `test/e2e/layout/practice.spec.js:632` — `WF2-W` 영상 폭 하한 `[[1920, 1080, 1100], [1440, 900, 780], [2560, 1440, 1380]]`(SC-3에서 `1200/900/1380`→하향).
   - `PracticePage.tsx:2751-2753, 2893-2903, 3566-3575` — 현재 `<ScoreViewTabs>`와 `<ScoreCard>`가 `ppHead` 위에 있고, `.ppMain` 안에 `.ppStage`(`youtubeMount`/`#player`)·`.ppActions`·`.ppSide`(`#ppCtl`+`#ppFolderPanel`)가 배치됨.
   - `ScoreCard.tsx:17-23, 217-266` — SC-3에서 업로드·자르기·머리·템포 팝오버·`⋯` 3항목·자른 뒤 안내까지 구현됨. 본문은 임시 `readyBody` 상태.
   - `lib/score/scoreLayout.mts:5-120` — `ScoreLayout`, `measureOrder`, `findMeasure`, `findSystem`, `activeReview`, `splitMeasure`, `mergeMeasure`, `moveBar`, `computeMoved`, `flagReview` 등 편집 순수 함수 확인(필요 시 `flagReview` 유무 확인 후 보강).
   - `components/common/IconButton.tsx:9-36` — `edit`, `prev`, `disclosure`(ChevronRight), `undo`, `close`, `more`, `add`는 이미 등록됨. SC-4 추가 아이콘: `minus`(`Minus`), `pause`(`Pause`), `play`(`Play` — `navPlay`와 공용 가능하나 명시적으로 `play`), `volumeOn`(`Volume2`), `volumeOff`(`VolumeX`).
4. **작업 줄 충돌**
   - `main` `9b36f57` 기준 열린 `step/*` PR 없음. `SC-3` PR #142 머지 완료. `SC-4` 단독 진행.
5. **메뉴얼 게이트**
   - 프런트 파일 3개 이상 변경 예정(아래 §7 표 참조). 서버/DB/API 변경 없음. 아래 결정 사항(WF2-W 안 A/B)과 파일 변경 표 승인 후 구현 착수.

---

## 1. 시작 전 확인 결과 및 사용자 결정 요청

### 결정 1 — PLAYER 상단 구성 확정 (안 B 유지 + 2줄 계층 정리)

사용자 확정(2026-12-09):
```text
1줄: YOUTUBE | SCORES                       (🔍 YouTube 주소 붙여넣기)
2줄: 제목(박스 없음)                           분류·2   ☰
```
1. **계층 순서 유지(안 B)**: 상위 메뉴인 `YOUTUBE | SCORES` 탭 줄이 1줄(맨 위), 곡 제목 줄이 2줄(아래). `AppShell` `451px` / `WF2-W` `1100/780/1380` 공식 인정.
2. **검색창 디자인 통일**: 최초 빈 상태(`!videoId`)의 YouTube URL 입력(`#urlForm`/`#urlInput`)을 `FEED` 검색창(`.searchBand` + SVG 돋보기 `20×20` + `.inpField` 필, `border-radius: var(--radius-pill)`)과 **동일한 디자인**으로 탭 줄 우측 끝에 배치한다(문구만 YouTube 주소 입력으로 변경, `열기` 버튼 제거, `Enter`/붙여넣기로 즉시 열기).
3. **평면 헤더 + `분류·2` 글자 버튼**: `.ppHead`의 카드 박스(`background`, `border`, `border-radius`, 카드 패딩)를 제거해 `TRAILS`·`FEED`·`NOTES`와 동일한 평면 톤으로 맞추고, `#songCatBtn`도 `.ghostBtn` 박스를 제거해 `분류·2`(0개면 `분류`) 형태의 상자 없는 글자 버튼으로 변경한다.

### 결정 2 — FEED 검색창 위치 확정 (SC-4 포함)

사용자 확정(2026-12-09): **FEED 검색창 이동을 SC-4에 포함**한다.
- **FEED 안 1 (헤더 아이콘 좌측에 검색 필 배치)**: `[ FEED ] ··· [ 🔍 폴더명, 아티스트 또는 수록곡 검색 ] [공유] [설정]`. 데스크톱 1줄 완결, 600px 이하 모바일에서는 돋보기 아이콘 토글로 인라인 검색 필 확장.
- 기존 `CommunityPage.tsx:348`의 단독 검색 줄을 헤더 안으로 이동해 상단 세로 여백을 줄이고, 검색 동작(`query`, `EMPTY_SEARCH`, 디바운스·결과 목록)은 그대로 유지한다.

### 확인 2 — 영상 요소 탭 전환 중 유지 방식 (YouTube `<iframe>` 재마운트 없음)

- `PracticePage.tsx:2893-3564`의 `.ppMain`에 `data-view={effectiveView}`(`video` | `score`)를 부여한다.
- React 자식 순서를 고정한다:
  - slot 0: `{effectiveView === 'score' ? <ScoreCard ... /> : null}`
  - slot 1: `<section className="pp-stage">` (`#videoBox` > `.playerMount` > `#player` iframe)
  - slot 2: `<div className="pp-actions">` (`#ppPlayCard`)
  - slot 3: `<div className="pp-side">` (`#ppCtl` + `#ppFolderPanel`)
- `slot 1`은 `video ↔ score` 전환 시 React fiber 위치와 실제 DOM 부모(`.ppMain`)가 전혀 바뀌지 않으므로 **YouTube `<iframe>`이 언마운트·재마운트되지 않고 재생 시각·상태가 그대로 유지**된다.
- CSS Grid 배치(`PracticePage.module.css`):
  - **`video` (넓은 폭 > 960px)**: 기존 그대로 (`1fr 360px`, 왼쪽 `ppStage`+`ppActions`, 오른쪽 `ppSide`(`ppCtl`+`ppFolderPanel`), 아래 `songRecord`).
  - **`score` (넓은 폭 > 960px)**: `grid-template-columns: minmax(0, 1fr) 380px`. 왼쪽 열(row 1 / span 3) = `#scorePanel`, 오른쪽 열(row 1·2·3) = `ppStage` → `ppActions` → `ppSide`(`#ppCtl`만 표시, `#ppFolderPanel` 숨김). 아래 `#songRecord` 숨김.
  - **`score` (좁은 폭 ≤ 960px)**: 1열 Flex/Grid `order`로 `ppStage`(1) → `ppActions`(2) → `#scorePanel`(3) → `ppSide`(4).
- E2E 검증: `YOUTUBE`에서 영상 재생/시각 설정 → `SCORES` 전환 → `YOUTUBE` 복귀 시 `iframe` DOM 노드 동일성(`===`) 및 재생 상태 유지 단언.

### 확인 3 — 메트로놈·예비 박 Web Audio 스케줄링 방식 (MDN 확인)

MDN Web Audio API `AudioContext.currentTime` + **Two-Clock Lookahead Scheduler** 패턴을 적용한다(`frontend/src/lib/score/scoreMetronome.ts`).
- `setInterval(scheduler, 25)`(25ms 주기) + `lookahead = 0.1`초(100ms 선행 예약).
- `nextBeatTime < audioCtx.currentTime + lookahead` 동안:
  - 클릭 소리 켜짐 시 `OscillatorNode` + `GainNode`(지수 감쇠 35ms)를 정확한 하드웨어 오디오 시각 `nextBeatTime`에 `start(t)` / `stop(t + 0.04)` 예약.
  - 음높이 구분: 예비 박(660Hz, 낮은 음량), 1박 강박(1000Hz), 나머지 약박(750Hz).
  - 시각 이벤트 큐에 `{ time: nextBeatTime, measureIndex, beatIndex, beatsInMeasure, isCountIn }` push.
- `requestAnimationFrame` 루프에서 `event.time <= audioCtx.currentTime`인 이벤트를 소비해 UI 박 점(`--now`)과 현재/다음 마디 인덱스를 갱신한다.
- 박 길이 계산: 현재 마디의 유효 템포 `(bpm, num, den)`와 속도 `speedPct`(%) 기준
  $$\text{beatSec} = \frac{60}{\text{bpm} \times (\text{speedPct} / 100)} \times \frac{4}{\text{den}}$$
- 예비 박(D8 기본 켬, `⋯`에서 끄기): 시작 마디의 박자 `num`만큼 1마디 카운트인 후 시작 마디 1박으로 진입.
- 정지·언마운트·곡/악보 변경·바로 고치기 창 열기 시 타이머·rAF 즉시 정리 및 `AudioContext.suspend()`(언마운트 시 `close()`).

---

## 2. 영상 맞춤 계산 명세 (`frontend/src/lib/score/scoreSync.mts` — 순수 함수)

서버 계약(`SC-2` §3.2 `tempo`, §3.3 `anchors`)을 그대로 입력으로 받는 순수 함수 모듈로 작성해 Node 단위 테스트로 검증한다.

1. **마디별 템포·박 수 계산 (`buildMeasureTimings(layout, tempo)`)**
   - `measureOrder(layout)` 순서대로 각 마디 `i`에 유효 `(bpm, num, den)`을 누적 계산(`tempo.base`에서 시작해 `tempo.changes`에 해당 `measureId`가 있으면 덮어씀).
   - 각 마디의 기준 길이(100% 속도): `nominalSec = num * (60 / bpm) * (4 / den)`.
   - 누적 박/기준 시각 배열을 생성.
2. **영상 시각 → 마디·박 위치 (`locateAtVideoSec(timings, anchors, videoSec)`)**
   - 유효 맞춤점만 필터링(`measureId`가 `timings`에 존재)하고 마디 순서대로 정렬.
   - **맞춤점 0개**: `null` 반환(자동 넘김 안 함, 상태 줄에 안내 표시).
   - **두 맞춤점 `[A_k, A_{k+1}]` 사이 (`A_k.videoSec <= videoSec < A_{k+1}.videoSec`)**:
     - 구간 내 마디들의 `nominalSec` 합 `S` 대비 비율 `(videoSec - A_k.videoSec) / (A_{k+1}.videoSec - A_k.videoSec)`로 구간 안의 마디와 박 위치(`beatIndex`: `0 .. num-1`, `progress`: `0..1`)를 선형 보간한다. (같은 박자·템포면 균등 분할, 중간 템포/박자 변경이 있어도 기준 길이 비율로 정확히 분배됨.)
   - **첫 맞춤점 앞 (`videoSec < A_0.videoSec`)**:
     - 첫 맞춤점 `A_0`에서 뒤로 각 마디의 `nominalSec`만큼 역산(외삽). `0`번 마디보다 앞이면 `measureIndex = 0, beatIndex = 0, beforeFirst = true`.
   - **마지막 맞춤점 뒤 (`videoSec >= A_last.videoSec`)**:
     - 마지막 맞춤점 `A_last`에서 앞으로 각 마디의 `nominalSec`만큼 순방향 외삽. 마지막 마디 끝을 넘으면 마지막 마디에 고정(`afterLast = true`).
   - 참고: YouTube 재생 속도(`0.5x`, `0.75x`, `1.0x` 등)는 `getCurrentTime()` 자체가 영상 시각 기준이므로 별도 배속 보정 없이 자동으로 맞는다(`화면계약_악보연습.md` §4.1).
3. **맞춤점 추가·갱신·미세 조정 (`upsertAnchor`, `nudgeAnchor`, `removeAnchor`)**
   - `upsertAnchor(timings, anchors, measureId, videoSec)`: `videoSec`를 소수 3자리로 반올림(`0..86400`), 같은 `measureId`가 있으면 덮어쓰기. **순서 규칙(`SC-2` §3.3)** 위반(앞 마디가 더 늦거나 뒤 마디가 더 이른 시각) 시 충돌하는 기존 맞춤점을 제거하거나 명확한 오류 사유를 반환해 서버 400(`SCORE_ANCHORS_INVALID`)을 방지한다. (정책: 새로 찍은 맞춤점을 우선으로 하고 순서가 역전되는 기존 점은 자동 정리 + 상태 줄에 안내, `되돌리기`로 복원 가능.)
   - `nudgeAnchor(timings, anchors, targetMeasureId, deltaSec)`: 최근 찍었거나 현재 마디 이하 가장 가까운 맞춤점(또는 전체 맞춤점 중 현재 구간 기준점)을 `±0.05초` 이동(단조 증가·0 이상 범위로 클램프).

---

## 3. SCORES 카드 본문 & 2마디 렌더링 (`ScoreCard.tsx`, `ScoreMeasureView.tsx`)

1. **원본 문서 로드 및 쪽 캔버스 캐시**
   - 악보가 `ready`이고 마디가 1개 이상일 때 `apiClient.scores.getUrl(score.id)` → `fetchScoreBytes` → `openScoreSource`로 `DocumentSurface`를 연다.
   - 렌더링된 쪽 캔버스(또는 `ImageBitmap` / offscreen canvas)를 최근 3쪽 LRU 캐시로 유지해 마디 넘김(같은 쪽 내 마디 이동 시 0ms)을 즉시 그린다.
   - `ScoreMeasureView`: 대상 마디(`MeasureRef`)의 `system.box`(`[bx0, by0, bx1, by1]`)와 `measure`(`[x0, x1]`) 좌표를 쪽 캔버스에서 `drawImage`로 크롭해 선명하게 표시한다(좌우 여백 약간 포함 가능, 비율 유지).
2. **2마디 표시 (D1)**
   - 넓은 폭: 2열(`1fr 1fr`), 좁은 폭(≤600px): 1열 위아래.
   - **지금 마디**: `1.5px solid var(--ink)` 테두리 + 마디 번호(`12마디 · 2쪽`) + 오른쪽 위 `IconButton(icon="edit")` 연필 버튼(`12마디 고치기`). 아래에 박 진행 점(`num`개, 현재 박 `--now`).
   - **다음 마디**: 불투명도 `0.55`, 마지막 마디일 때는 빈 안내(`마지막 마디예요`).
3. **머리 & 조작 줄**
   - 머리: `악보 이름 · n쪽 · m마디` + 템포 버튼 `♩ = 120 · 4/4`(팝오버, 기존 SC-3 유지) + 모드 세그먼트(`메트로놈 | 영상 맞춤`, `role="radiogroup"`) + `⋯` 메뉴.
   - 조작 줄(메트로놈 모드):
     - 대표 채움 버튼: `▶ 연습 시작` / `❚❚ 정지` (카드에 포커스 있을 때 `Space` 토글).
     - 속도 스테퍼: `−` `100%` `+` (50%~150%, 5% 단위).
     - 오른쪽: `<` `12 / 225` `>` (줄바꿈 금지 `white-space: nowrap`).
   - 조작 줄(영상 맞춤 모드):
     - 아웃라인 버튼: 맞춤점 0개면 `여기가 1마디`, 1개 이상이면 `여기가 {N}마디`.
     - 맞춤점 1개 이상이면 옆에 미세 조정 아이콘 버튼 2개(`−0.05초`, `+0.05초`).
     - 오른쪽: `<` `12 / 225` `>` (마디 수동 이동).
   - 상태 줄(`role="status"`): 현재 상태/안내/저장/되돌리기 스낵바.
4. **`⋯` 메뉴 (화면 계약 §1.1·§3)**
   - `마디 자르기 전체 보기` (살펴볼 곳 n 표시)
   - `박자·템포` (`/score.html?id=...&tab=tempo&return=...`)
   - `맞춤점 목록 (n)` → 인라인/팝오버 목록(각 항목 `N마디 · mm:ss.xx` + 삭제 버튼, `songId` 있을 때만 활성)
   - 구분선
   - `클릭 소리` (켬/끔 토글 — 메트로놈 모드 기본 켬, 영상 맞춤 모드 기본 끔)
   - `예비 박 (1마디)` (켬/끔 토글 — 기본 켬, D8)
   - 구분선
   - `NOTES에도 저장` (이미 `score.noteFileId`가 있으면 `NOTES에서 열기` 링크로 전환) → 노트북 선택 팝오버(`apiClient.noteWorkspace.listNoteFolders()` → `apiClient.scores.copyToNotes(score.id, { folderId })` → 성공 시 `NOTES '<노트북>'에 저장했어요 · 열기`)
   - `다른 악보로 바꾸기`
   - `이 곡에서 악보 빼기` (`songId` 있을 때)

---

## 4. 바로 고치기 창 (`ScoreQuickFixDialog.tsx`, D7)

- **열기**: 지금 마디의 연필 아이콘 클릭 → 실행 중인 메트로놈 정지 + 재생 중인 YouTube 영상 일시정지(`video.pause()`).
- **모양**: `<dialog>` 기반. 넓은 폭은 가운데 모달(`max-width: 680px`), 좁은 폭(≤768px)은 하단 시트.
- **머리**: `{N}마디 고치기` + 부제 `연습은 멈췄어요 · 고치면 바로 저장돼요` + `되돌리기`(`Undo2`, Ctrl+Z) + `닫기`(`X`).
- **본문**:
  - 해당 마디가 속한 **단(system) 하나만** 쪽 캔버스에서 크롭해 확대 표시(좁은 폭에서는 선택 마디 중심 가로 스크롤/확대).
  - 단 안의 마디 클릭 선택, 마디선 포인터/키보드(←→) 끌기, `마디 나누기`, `앞 마디와 합치기`(SC-3 `scoreLayout.mts` 순수 함수 100% 재사용).
  - 편집 즉시 `PUT /api/v1/scores/{id}/layout`(with `moved`) 자동 저장 + `rev` 갱신 + `relocated` 결과를 부모 `ScoreCard`에 반영(필요 시 `songLink` 재조회로 옮겨진 맞춤점 동기화).
- **푸터**:
  - `나중에 고치기(표시만)`: `review`에 `{ systemId, measureId, why: 'user', src: 'user' }` 추가 저장 → 창 닫기 → 스낵바 `{N}마디를 '나중에 고칠 곳'으로 표시했어요 · 되돌리기`.
  - `전체 악보에서 고치기`: `/score.html?id=<id>&m=<measureId>&return=<PLAYER>` 이동.
  - `완료`(채움 버튼 1개): 창 닫기 + 포커스를 연필 버튼으로 복귀 + 변경이 있었으면 스낵바 요약(`{N}마디 자르기를 고쳤어요 · 되돌리기`).

---

## 5. 배치 약속 (`data-align-group`) 및 디자인 규칙

- `scoreHead:center-y` (기존 유지): 악보 메타·템포 버튼·모드 세그먼트·`⋯` 버튼 세로 중앙 정렬.
- `scoreCtl:center-y`: 조작 줄(시작/정지·스테퍼 또는 맞춤점 버튼·마디 이동 묶음) 세로 중앙 정렬.
- `quickFixHead:center-y`: 바로 고치기 창 머리 제목·되돌리기·닫기 정렬.
- `quickFixFoot:center-y`: 바로 고치기 창 푸터 버튼 정렬.
- 아이콘 대응표: `IconButton.tsx`에 `minus`, `pause`, `play`, `volumeOn`, `volumeOff` 추가 (규칙 파일은 추후 중앙 `~/config` 동기화 필요 항목으로 결과 파일에 기록).

---

## 6. 바꿀 파일 · 이유 · 검증 방법 (사전 승인 게이트)

서버(Kotlin)·DB·API 파일은 건드리지 않는다.

| 파일 | 변경 내용 | 이유 |
| --- | --- | --- |
| `개발산출물/명세/화면계약_악보연습.md` | PLAYER 평면 헤더·탭 줄 우측 끝 URL 필(열기 버튼 제거) 반영 | 화면 계약과 구현 일치 |
| `frontend/src/pages/PracticePage.tsx`, `PracticePage.module.css` | `.ppHead` 박스 제거(평면 헤더 통일), `!videoId` URL 필을 탭 줄 우측 끝으로 이동(열기 버튼 제거·Enter/paste), `.ppMain` `data-view="video\|score"` 그리드 재배치(영상 iframe 유지), `ScoreCard`에 ref 기반 영상 브리지 전달 | 사용자 확정 1-1·1-2 + 화면 계약 §1.1·§4.1 |
| `frontend/src/components/score/ScoreViewTabs.tsx`, `.module.css` | 탭 줄 우측 슬롯(`rightSlot`) 지원 및 `TRAILS`와 같은 전체 폭 1px 헤어라인 정렬 | 3줄→2줄 축소 |
| `frontend/src/pages/CommunityPage.tsx`, `CommunityPage.module.css` | FEED 검색 필을 헤더 아이콘 좌측으로 이동(별도 줄 제거, ≤600px 돋보기 토글) | 사용자 확정 결정 2 (SC-4 포함) |
| `frontend/src/lib/score/scoreSync.mts` (신규) | 영상 시각↔마디·박 보간/외삽·맞춤점 추가/이동/충돌 정리 순수 함수 | SC-4 맞춤 계산 + 단위 테스트 |
| `frontend/src/lib/score/scoreMetronome.ts` (신규) | Web Audio `AudioContext.currentTime` Two-Clock Lookahead 메트로놈·예비 박 | MDN 표준 정밀 스케줄링 |
| `frontend/src/lib/score/scoreLayout.mts` | `flagReview`(나중에 고치기 표시 추가/제거) 순수 함수 보강(미구현 시) | D7 나중에 고치기 |
| `frontend/src/components/score/ScoreMeasureView.tsx` (신규) | 쪽 캔버스 LRU 캐시 + 지금/다음 마디 크롭 렌더·박 점 | D1 2마디 표시 |
| `frontend/src/components/score/ScoreQuickFixDialog.tsx` (신규) | 바로 고치기 모달/모바일 시트(단 크롭·나누기·합치기·선 끌기·되돌리기·나중에 고치기) | D7 사용 중 즉시 수정 |
| `frontend/src/components/score/ScoreCard.tsx`, `.module.css` | 2마디 연습 본문·메트로놈/영상 맞춤 컨트롤·맞춤점 저장/목록·`NOTES에도 저장` 팝오버·바로 고치기 연동 | SC-4 핵심 기능 |
| `frontend/src/components/common/IconButton.tsx` | `minus`, `pause`, `play`, `volumeOn`, `volumeOff` 아이콘 등록 | 디자인 규칙 DR-10 준수 |
| `frontend/src/lib/i18n/{ko,en,ja}.mts` | SC-4 신규 `score.*` 키 추가(3언어 동기화) | 다국어 |
| `test/sc4_score_sync.test.js` (신규) | `scoreSync.mts` 보간·외삽·템포 변경·맞춤점 충돌/미세조정·`flagReview` 단위 테스트 | 맞춤 계산 정확성 |
| `test/e2e/score-practice.spec.js` (신규) | T2·T3·T4·T6·iframe 무재마운트·메트로놈·영상 맞춤·바로 고치기·`NOTES에도 저장` E2E | 화면 계약 핵심 과업 |
| `test/e2e/layout/practice.spec.js`, `test/e2e/layout/score.spec.js` | 안 A 시 WF2-W `1200/900/1380` 원복 + SC-4 `SCORES` 탭·바로 고치기 창 4폭(1280/1150/768/390) + 다크 정렬 검사 | G0~G9 + 4폭 스크린샷 Q1~Q13 |

### 검증 계획
1. **단위 테스트**: `node --test test/sc4_score_sync.test.js` + `npm test` + `cd frontend && npx tsc --noEmit`
2. **E2E 기능**: `npx playwright test test/e2e/score.spec.js test/e2e/score-editor.spec.js test/e2e/score-practice.spec.js`
3. **4폭 레이아웃 + 스크린샷 검토**: `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js test/e2e/layout/score.spec.js` (1280/1150/768/390 + 다크, Q1~Q13 및 F1~F5)
4. **로컬 앱 실서버 확인 (운영 Supabase, 사전 승인 후 실행)**: Docker 빌드 → `--env-file .env` 실행 → 테스트 계정 생성·pro 승격 → 실제 업로드·2마디 연습·맞춤점 저장·바로 고치기·`NOTES에도 저장` 확인 → 테스트 계정·Storage·DB 행 전부 삭제 및 컨테이너 정리
5. **실제 연주 악보 PDF 교차 확인(선택)**: 사용자가 로컬 PDF 경로를 제공하면 `test/support/gen_score_client_steps.mjs` 기반 교차 확인 재실행.
