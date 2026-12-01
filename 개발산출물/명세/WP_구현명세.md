# WP 구현 명세 — 웹 마무리 기능 묶음 (플레이어 크게 보기 · 홈 RECENT 녹음 ▶ · 운영 화면 후속 M2-4c)

- **작성:** 시니어(Claude), 2026-12-02 · 기준 main `6a5d5f9`(PR #97 머지)
- **근거:** [웹 완성 계획 §3](../../계획/웹_완성_계획.md#3단계-wp-기능--cv-4-ui-코드-웹-마무리-기능--담기-top-5-구현), [상용 계획 §4](../../계획/상용_서비스_계획.md#4-유지보수외부-확인-대기-목록) 해당 항목, [WF_시안 §4 방안 나](WF_시안.html), [완료/진행_운영화면 §2 O4](../완료/진행_운영화면.md), [진행 파일](../진행_웹완성3단계_WP_CV4.md)
- **화면 시안:** [WP_CV4_시안.html](WP_CV4_시안.html) §1~§3 — ‘확정’ 배지가 사용자 선택안
- **상태:** **사용자 확정 2026-12-02** (D1~D4). 짝 명세: [CV-4_구현명세.md](CV-4_구현명세.md)

## 1. 확정 결정

| # | 질문 | 결정 (2026-12-02 사용자) |
|---|---|---|
| D0 | WP 포함 후보 | 플레이어 크게 보기 · 홈 RECENT 녹음 ▶ · M2-4c 운영 화면 후속 **세 개 모두**. `E2-1/R2-2` 3NPS는 NP-1 #96·NP-2 #97로 완료되어 제외 |
| D1 | 크게 보기 버튼 | **A 수정안**: 헤더 오른쪽 사각 `.ghostBtn`. 순서 `[⤢ 크게 보기] [분류 #songCatBtn] [곡 목록 #libBtn]`. 곡 목록이 맨 오른쪽, 크게 보기가 맨 왼쪽 |
| D2 | RECENT ▶ | **A**: RECENT 곡의 가장 최근 녹음이 **있을 때만** 원형 ▶ 표시. 없거나 조회 실패면 그리지 않음 |
| D3 | M2-4c 화면 | **A**: 기존 세로 패널 확장(사용자 관리 확장 + 신고 처리 + 감사 기록 + 운영 폴더 곡 ▲▼) |

- 운영 배포는 4단계(`ja` 개편 + CV-4 운영 연동)에 합친다. 이 명세의 Step은 배포하지 않는다.
- API 계약 변경 없음: WP-2·WP-3는 이미 있는 서버 API만 사용한다(§3.1, §4.1). DB 변경 없음.

## 2. WP-1 플레이어 ‘크게 보기’

### 2.1 동작

| 항목 | 규칙 |
|---|---|
| 적용 폭 | `min-width: 961px`에서만 버튼이 보이고 배치가 바뀐다. 960px 이하는 원래 1열이므로 버튼을 CSS로 숨긴다(`display: none`, DOM은 유지) |
| 상태 저장 | `localStorage` 키 `ulp:playerWide`, 값 `'1'`(켬)·없음(끔). 사용자별이 아니라 **기기별**. 읽기 실패(`try/catch`)는 끔으로 본다. 첫 렌더 전에 지연 초기화(`useState(() => read())`)로 읽어 깜빡임을 막는다 |
| 버튼 | `<button type="button" className="ghostBtn" id="playerWideBtn" aria-pressed={wide}>`. 문구 `practice.wideOn`(⤢ 크게 보기) ↔ `practice.wideOff`(⤡ 기본 보기). 위치는 `.ppHeadActions`의 **첫 자식**(D1). `song`이 없어도(빈 플레이어) 보인다 |
| 배치(켬) | `.ppMain[data-wide="true"]` @961+: `grid-template-columns: minmax(0, 1fr)`. `.ppStage` → `.ppActions` → `.ppSide` 순서로 세로로 쌓는다. `.ppSide`는 `display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start`이며, `#ppCtl`(구간 설정)은 왼쪽, `#ppFolderPanel`(곡 목록)은 오른쪽에 둔다 |
| 영상 | 16:9 비율은 유지하고 폭은 `.ppMain` 전체(WF-2 상한 1760px 안)를 쓴다. 글자 크기·버튼 크기는 바뀌지 않는다(가로 배치만) |
| TAB 곡 | `data-tab="true"`에서도 같은 규칙을 적용한다(악보 뷰가 넓어짐) |
| 960↔961 전환 | 플레이어 노드를 다시 만들지 않는다(기존 `UXR3-PL02` 불변식 유지). `data-wide`는 속성만 바꾸고 DOM 순서는 바꾸지 않는다 |
| 단축키 | 넣지 않는다(WF 시안의 단축키는 범위 밖) |

### 2.2 정렬 약속 (`.team_docs/프론트_정렬규격.md`)

- 끔(기존): `#ppCtl`·`#ppFolderPanel`은 `practice-side:left,right@961`을 쓴다. 그대로 둔다.
- 켬: 두 카드가 좌우 2열이 되므로 `data-align-group`을 `practice-wide:top@961`으로 바꾼다(렌더 시 `wide`로 분기). `#ppCtl`의 `practice-top:top@961`(영상과 윗선 맞춤)은 켬 상태에서는 빼낸다.
- 헤더: `#playerWideBtn`·`#songCatBtn`·`#libBtn`에 `ppHeadBtns:top,bottom@961`을 붙여 높이와 윗선을 맞춘다.

### 2.3 파일·i18n

| 파일 | 변경 |
|---|---|
| `frontend/src/pages/PracticePage.tsx` | `wide` 상태, 버튼, `data-wide`, 조건부 `data-align-group` |
| `frontend/src/pages/PracticePage.module.css` | `@media (min-width: 961px)` 아래 `[data-wide="true"]` 규칙, `@media (max-width: 960px) { #playerWideBtn 숨김 }`(클래스 `.ppWideBtn`) |
| `frontend/src/lib/i18n/{ko,en,ja}.mts` | `practice.wideOn` = `⤢ 크게 보기` / `⤢ Wide view` / `⤢ ワイド表示`, `practice.wideOff` = `⤡ 기본 보기` / `⤡ Default view` / `⤡ 標準表示` |
| `test/e2e/layout/practice.spec.js` | WP1-L1~L3 (§5) |

## 3. WP-2 홈 RECENT 녹음 ▶

### 3.1 데이터 (서버 계약 무변경)

- 대상: RECENT 카드의 곡 = `apiClient.songs.list(undefined, { includeTab: true })` 결과 `safeList[0]`(기존과 같음).
- **로그인 사용자만** 조회한다. 비로그인(기기 곡)은 녹음 API가 없으므로 ▶를 그리지 않는다.
- 목록 성공 뒤 `apiClient.songs.get(first.id)`(`GET /api/v1/songs/{songId}` → `{ song, sessions, takes }`)를 **한 번** 호출하고, `takes` 중 `recordedAt` 최신 1개를 `recentTake`로 둔다. 같은 `recordedAt`이면 배열 앞쪽 것.
- 경합 방어(`.team_docs/rules/frontend-state.md`): 기존 `reqSeqRef`·`activeUid` 캡처 패턴을 그대로 쓴다. uid가 바뀌거나 새 목록 요청이 시작되면 이전 응답을 버리고 `recentTake`를 `null`로 되돌린다. 조회 실패는 조용히 `null`(카드의 다른 내용은 영향 없음).
- 캐시: `recentSongCache`에는 take를 저장하지 않는다(녹음 URL·Drive id를 localStorage에 남기지 않음). 캐시로 그린 첫 화면에는 ▶가 없고 조회 뒤 나타난다.

### 3.2 재생

| 상태 | 표시 |
|---|---|
| `recentTake == null` | 버튼 없음. 카드 그리드는 기존 2열 그대로(D2) |
| 대기 | `<button id="recentTakePlay" class="(원형 40px, 50%, 1px --ink 테두리, --paper 배경)" aria-label={t('home.recentTakePlay')}>▶</button>` + 아래 `#recentTakeTime` mono 12px `m:ss`(`durationSec`) |
| 로딩 | 버튼 `disabled` + `aria-busy="true"` |
| 재생 중 | 글리프 `❚❚`, `aria-label={t('home.recentTakePause')}`, 메모 아래 `#recentTakeProgress` 2px 진행선(`--surface3` 바탕 · `--ink` 채움, `timeupdate` 비율), 시간 `현재/전체` |
| 실패 | 카드 안 `<p class="msg err" id="recentTakeMsg" role="status">` 한 줄(서버/Drive 오류 메시지 또는 `record.playFailed`) |

- URL 얻기: `take.storage === 'drive'`면 `drive.fetchMediaObjectUrl(take.storageKey)`(사용자 클릭 안에서 호출해 Drive 인증 팝업 허용), 그 밖에는 `apiClient.takes.getUrl(take.id)`. 둘 다 `safeAudioUrl`로 검증한다(`SongRecordParts.tsx:92-140`과 같은 규칙. 공용 함수로 뽑아 쓰는 것은 자유).
- 오디오: 화면에 보이지 않는 `<audio preload="none">` 하나를 `ref`로 둔다. 첫 클릭에 URL을 얻고 재생하며, 이후 클릭은 `play()`↔`pause()`만 한다. 끝나면(`ended`) ▶로 돌아가고 진행선을 0으로 둔다.
- 재시도: `play()` 거절 또는 `<audio>`의 `error` 이벤트가 발생하면 재생 소스와 진행 위치를 초기화하고 Drive `blob:` URL을 해제한다. 다음 클릭은 실패 메시지를 지우고 새 URL을 요청한다.
- 정리: 언마운트, uid 변경, `recentTake.id` 변경 때 `pause()`하고 Drive가 만든 `blob:` URL은 `URL.revokeObjectURL`로 해제한다.
- 대표 주 행동 채움(`--fill1`)은 쓰지 않는다(홈의 대표 행동은 기존 그대로).

### 3.3 파일·i18n

| 파일 | 변경 |
|---|---|
| `frontend/src/pages/HomePage.tsx` | `recentTake` 조회·재생 상태·버튼 |
| `frontend/src/pages/HomePage.module.css` | `.recentBody` 3열 변형(`96px minmax(0,1fr) auto`, 버튼 있을 때만), 원형 버튼·진행선 |
| `frontend/src/lib/i18n/{ko,en,ja}.mts` | `home.recentTakePlay` = `최근 녹음 재생` / `Play latest recording` / `最新の録音を再生`, `home.recentTakePause` = `일시정지` / `Pause` / `一時停止` |
| `test/e2e/home-recent-take.spec.js` (신규) | WP2-E1~E5 (§5) |
| `test/e2e/layout/home.spec.js` | WP2-L1 (§5) |

## 4. WP-3 운영 화면 후속 (M2-4c)

### 4.1 프론트 API 추가 (`frontend/src/lib/apiClient.ts` `admin`, 서버 계약은 기존 그대로)

| 함수 | 호출 | 응답 타입(서버 DTO 그대로) |
|---|---|---|
| `setTierOverride(userId, { tier: 'free'\|'pro'\|'pro_plus'\|null, until: string\|null, reason })` | `PUT /api/v1/admin/users/{userId}/tier-override` | `AdminUserDto` |
| `adjustCredits(userId, { delta: number, bucket: 'purchased'\|'monthly', reason })` | `POST /api/v1/admin/users/{userId}/credits` | `{ credits: CreditsDto; ledgerId: number }` |
| `resetPublicName(userId, reason)` | `DELETE /api/v1/admin/users/{userId}/public-name` (본문 `{ reason }`) | `{ userId: string; publicName: string\|null }` |
| `listReports(status: 'open'\|'resolved'\|'dismissed', limit = 50)` | `GET /api/v1/admin/reports?status=&limit=` | `{ rows: AdminReportDto[] }` |
| `resolveReport(reportId: number, status: 'resolved'\|'dismissed', reason)` | `PATCH /api/v1/admin/reports/{reportId}` | `AdminReportDto` |
| `listAudit({ targetUserId?, limit = 50 })` | `GET /api/v1/admin/audit?targetUserId=&limit=` (limit 1~200) | `{ rows: AdminAuditDto[] }` |

- `AdminFolderPatch`에 `hidden?: boolean; hiddenReason?: string`을 추가한다(서버 `AdminFolderPatch`와 일치). user 폴더 숨김·해제는 기존 `updateFolder`로 한다.
- `AdminReportDto`·`AdminAuditDto` TS 타입은 서버 필드(`AdminService.kt:50-84`)를 그대로 옮긴다.
- 오류: 기존 운영 패널과 같이 403이면 `onForbidden`, 그 밖에는 패널의 `msg err`에 서버 `message`를 보인다. `409`(이미 처리한 신고)는 목록을 다시 불러온다.

### 4.2 화면 (설정 › 운영 `#ops`, owner 전용, 한국어 고정 문구 — 기존 운영 패널 관례)

1. **사용자 관리** (`#opsCreator`를 확장하고 id는 유지): 이메일 검색 결과 한 사용자에 대해
   - 요약 줄 `#opsUserInfo`: 이메일 · `tier`(billing/override~until) · 크레딧 구매/월.
   - 크리에이터(기존 그대로, `#opsCreatorSave`).
   - 티어 override `#opsTierForm`: 선택 `해제/free/pro/pro_plus` + 만료일 `date`(빈칸 = 무기한, 저장 시 KST 23:59:59를 ISO로 보냄) + `#opsTierSave`.
   - 크레딧 `#opsCreditForm`: 정수 `delta`(0 금지, 음수 허용) + `bucket` + `#opsCreditSave`. 성공 시 요약 줄의 크레딧 갱신.
   - 공개 이름 초기화 `#opsPublicNameReset`: 확인 `confirm()` 뒤 실행.
   - 사유 입력은 기존 `#opsReason` 한 칸을 같이 쓰고, 비면 모든 저장 버튼 `disabled`.
2. **신고 처리** `#opsReports` (새 `components/ops/OpsReports.tsx`): 세그먼트 `대기/처리됨/기각`(`role="tablist"`, 기본 `대기`, 대기 탭에 건수). 행마다 폴더 제목·숨김 태그·소유자 공개 이름·신고 사유·상세·날짜. 대기 행의 버튼 `[폴더 숨김|숨김 해제]`·`[처리]`·`[기각]`. 사유 칸 `#opsReportReason` 하나를 같이 쓴다. 숨김은 `updateFolder(folderId, { hidden: true, hiddenReason: reason, reason })`.
3. **감사 기록** `#opsAudit` (새 `components/ops/OpsAudit.tsx`): 최근 50행 표(시각 KST `MM-DD HH:mm` · `action` · 대상 · 사유). `before/after`는 행 펼침 `<details>`에 JSON `pre`. `[더 보기]`는 limit 200으로 다시 조회. 사용자 관리에서 사용자를 찾은 상태면 `이 사용자만` 체크로 `targetUserId` 필터.
4. **운영 폴더 곡 순서** (`OpsFolders.tsx`): 곡 편집 행마다 `▲`·`▼`(첫 행 ▲·끝 행 ▼ `disabled`, `aria-label` `위로`/`아래로`). 로컬 `rows` 순서만 바꾸고 기존 `[곡 저장]`(PUT items)으로 반영한다.
- 조회 시점: 기존처럼 `<details open>`일 때만 처음 조회한다(`open` prop). 숨김·처리 성공 뒤 해당 목록만 다시 부른다. 요청 경합은 `seq` ref로 늦은 응답을 버린다.

### 4.3 파일 (상한 7개)

`apiClient.ts` · `OpsPanel.tsx` · `OpsReports.tsx`(신규) · `OpsAudit.tsx`(신규) · `OpsFolders.tsx` · `Ops.module.css` · `test/e2e/ops.spec.js`. i18n 변경 없음.
- **분할 경계(미리 정함):** 구현 diff가 700줄을 넘으면 `WP-3a`(사용자 관리 확장 + 감사 기록)와 `WP-3b`(신고 처리 + 곡 ▲▼)로 나눈다. 그래도 WP는 최대 4 Step이다.

## 5. 검증 조건

| ID | 파일 | 확인 |
|---|---|---|
| WP1-L1 | `layout/practice.spec.js` | 1280에서 `#playerWideBtn` 클릭 → `.ppMain[data-wide="true"]`, `#ppCtl`·`#ppFolderPanel` 윗선 같음(±1px)·영상 아래, 영상 폭 = `.ppMain` 폭(±1px), G0~G8 통과 |
| WP1-L2 | 〃 | 새로고침 뒤 상태 유지(`ulp:playerWide`), 다시 누르면 기존 2열·`practice-side` 정렬 복귀 |
| WP1-L3 | 〃 | 960에서 버튼 숨김(`toBeHidden`)·켜진 상태여도 1열 그대로, 960↔961 전환 시 플레이어 노드 유지(기존 UXR3-PL02와 같은 방식) |
| WP2-E1 | `home-recent-take.spec.js` | 최신 녹음(supabase)이 있으면 `#recentTakePlay` 보임, 클릭 → `/takes/{id}/url` 1회·`❚❚`·진행선 |
| WP2-E2 | 〃 | `takes: []` 또는 `GET /songs/{id}` 500 → 버튼 없음, 카드 나머지 그대로 |
| WP2-E3 | 〃 | `storage: 'drive'` → Drive 경로 사용(`/takes/{id}/url` 미호출) |
| WP2-E4 | 〃 | 지연 응답 경합: 첫 `songs.get`을 늦추고 uid 전환 → 이전 사용자 버튼이 나타나지 않음 |
| WP2-E5 | 〃 | 비로그인 → `GET /songs/{id}` 미호출·버튼 없음 |
| WP2-R1 / E3 | 〃 | 첫 재생·재개 거절 또는 Drive 미디어 로드 오류 → ▶ 대기·실패 표시, Drive blob 해제, 재클릭 시 새 URL·실패 표시 제거 |
| WP2-L1 | `layout/home.spec.js` | 버튼 있음/없음 두 상태 4폭 G0~G8, `#recentSongCard` 높이 변화 없음 |
| WP3-E1~E6 | `ops.spec.js` | 티어 override 저장·해제 요청 본문, 크레딧 delta 0 차단·음수 허용, 공개 이름 초기화 confirm, 신고 목록 탭 전환·숨김·처리·409 재조회, 감사 기록 더 보기(limit=200)·사용자 필터, ▲▼ 후 PUT items 순서 |
| 공통 | — | `npm test`(DR-4·DR-6·DR-7 포함)·`npm run build` 오류 0, 4폭(390·768·1280·1920)+다크 스크린샷 Q1~Q9 |

- 각 Step 완료 뒤 로컬 앱(도커 또는 `node server.js` + 실서버)에서 직접 조작 확인한다(프로젝트 CLAUDE.md 첫 규칙).

## 6. Step 분할 (대기능 WP, 3 Step)

| Step | 담당 | 입력 → 결과 | 범위 | 완료 기준 | 권장 effort |
|---|---|---|---|---|---|
| **WP-1** 크게 보기 | 시니어 직접 구현 → 주니어 4단계 | 이 명세 §1·§2·§5, 시안 §1 → `결과/WP-1.md` | §2.3 파일 5개 | WP1-L1~L3, 공통, 로컬 확인 | medium |
| **WP-2** RECENT ▶ | 시니어 직접 구현 → 주니어 4단계 | §1·§3·§5, 시안 §2 → `결과/WP-2.md` | §3.3 파일 6개 | WP2-E1~E5·L1, 공통, 로컬 확인(supabase·Drive 녹음 각 1회) | high |
| **WP-3** 운영 후속 | 시니어 직접 구현 → 주니어 4단계 | §1·§4·§5, 시안 §3 → `결과/WP-3.md` | §4.3 파일 7개 | WP3-E1~E6, 공통, owner 계정 로컬 확인 | high |

- 배정 판정(협업 §1.2-3): 세 Step 모두 기존 화면의 DOM·셀렉터·정렬 약속을 바꾸거나(①) 요청 경합·캐시(③)에 걸리므로 **[시니어 직접 구현]**이다. 시니어는 핵심 구현·표적 테스트·커밋·브랜치 push까지 하고, 전체 회귀·PR·CI·결과 파일은 주니어 4단계가 맡는다.
- WP-1은 예상 diff가 하한(150줄) 근처이지만 WP-2와 사용자 여정이 달라(상한 규칙 ③) 합치지 않는다.
- 순서: WP-1 → WP-2 → WP-3 (각 Step은 직전 PR 머지 뒤 main에서 새 브랜치 `step/WP-n`). 서로 파일이 거의 겹치지 않지만 i18n·`apiClient.ts` 충돌을 피하려고 차례대로 한다.

## 7. 범위 밖·미확인

- 크게 보기 단축키, 사용자별(서버) 저장.
- RECENT 카드에서 녹음 목록 고르기·여러 녹음 이어 듣기. 홈 다른 카드의 녹음 재생.
- 운영 화면 다국어화(owner 전용 한국어 유지), 사용자 목록 전체 보기(이메일 검색만), 신고 자동 숨김 규칙.
- Drive 인증 팝업이 홈에서 막히는 브라우저(팝업 차단) 동작은 실기기·실계정으로 WP-2 로컬 확인 때 본다(미확인).
- OAuth 앱 "테스트" 상태 경고 화면(BR-2 ②)은 사람 작업으로 그대로 대기.
