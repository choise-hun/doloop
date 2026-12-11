# FEED 화면 계약

UX2-1 · 2026-12-08 · 사용자 확정 (`UX2-1-screen-r1`)

> **2026-12-10 `UR2` 개정:** §7이 §1~§6의 같은 항목(보기 전환 칩 모양, `U4-1` 공유 진입, 운영자 톱니)보다 우선한다. 구현 상세는 [UR2_구현명세](UR2_구현명세.md) §3.7·§5.

- **목적:** 큐레이션·이달의 곡/담기 Top 5·동료 연습 기록을 한 화면에서 탐색하고 연습 곡을 바로 담거나 내 연습 기록을 공유한다.
- **대표 행동 (1개):** 피드 탐색 및 검색(모달 내 제출 시 `#episodeShareDialog`의 `게시하기` 1개).
- **보조 행동 (상한 5개 이내):** `내 연습 공유하기`(`U4-1` A안 확정: 헤더 우측 공유 아이콘 + `LOGS` 상단 링크), `큐레이션 관리`(owner 전용 톱니 아이콘), `모두` / `LOGS` 필 칩 전환, 선반 내 `이달의 곡` / `담기 Top 5` 탭, 카드 빠른 추가(`+`·꾹 누르기).
- **플랫폼·폭:** 웹 데스크톱(`1280`·`1150`·`768px`) · 모바일(`390`·`360px`) · Capacitor 앱(iOS·Android).
- **참조 시안:** [UX2-1_시안.html](UX2-1_시안.html) (확정) · [커뮤니티_부활_시안.html](커뮤니티_부활_시안.html) · [WP_CV4_시안.html §4](WP_CV4_시안.html) · [UX2-1_구현명세.md](UX2-1_구현명세.md)
- **확정 사항 (2026-12-08):** 로컬 HTML 시안 확정, `U4-1` **A안**, `#communityTitle` **`FEED`**, FEED 선반 좌측 색 띠 제거, 전 레일 `<` `>` 글래스 버튼 기호 크기 확대(`22px` SVG), 최근 공유된 연습 기록 카드 동일 크기. 앱 전체 좌측 색 띠는 SB-1에서 제거했다(최신 기준 [화면계약_좌측색띠제거](화면계약_좌측색띠제거.md)).

---

## 1. 레퍼런스 뼈대 표

| 레퍼런스 요소 (Spotify 홈 + 기존 확정 시안) | 반영 여부 | RE:DO FEED 적용 |
| --- | --- | --- |
| 상단 단일 검색 필 (별도 설명 문단 없음) | 반영 | `#communitySearch` 1곳(`--radius-pill`, `aria-label` 유지, GR-1 중복 힌트 줄 제거) |
| 상단 필 칩 필터 (`모두` · `LOGS`) | 반영 | `#chipAll` · `#chipLog` 2개 필 칩(`--radius-pill`). `84일 집계`·`내 공유 폴더` 링크는 FEED에서 제거 |
| 박스·검은 제목 띠 없는 1:1 정사각 카드 가로 레일 + 아래 2줄 텍스트 | 반영 | `RE:DO 큐레이션`은 동심원 패턴 표지(`커뮤니티_부활_시안.html` 복원), `이달의 곡`/`담기 Top 5`는 1:1 영상 썸네일+순위 숫자(`WP_CV4_시안.html` §4 복원). 카드 외곽 테두리·검은 제목 띠 제거 |
| 선반별 `모두 표시` 버튼 없음 (글래스 `<` `>` 레일 스크롤) | 반영 | `FolderRow`의 `.rowToggle`(`모두 표시`/`접기`)과 `postsRow`의 `#communityPostsAll` 제거. `LOGS` 전체 보기는 상단 `LOGS` 필 칩으로 전환 |
| 스트리밍 재생 바·팔로우 추천 배너 | 범위 밖 | RE:DO의 기존 `FolderSheet`·`QuickAddSheet`·`EpisodeLogCard` 녹음 재생 유지 |

---

## 2. 기능 배치 표 (기존 위치 → 확정 위치)

| 기능 | 기존 위치 → 확정 위치 | 배치 분류 | 찾을 수 있는 이유 및 유지 조건 | 근거 |
| --- | --- | --- | --- | --- |
| 공개 재생목록 검색 | `모두` 탭 본문 `.searchBand`(라벨+사각 입력+힌트 줄) → FEED 헤더 바로 아래 **상단 단일 검색 필** | 보조 컨트롤 | Spotify 셸과 동일하게 최상단에서 즉시 탐색 가능. `aria-label`로 접근 이름 유지, 힌트 줄 제거(GR-1) | L0 `진행 §2.5`, L2 `S-11`·`S-25` |
| 보기 전환 (`모두` · `LOGS`) | 사각 칩(`.chipBtn` `3px`) → **필 칩(`--radius-pill`) 2개** | 보조 컨트롤 | 검색 필 바로 아래에 고정. `모두`는 큐레이션+최근 기록 레일, `LOGS`는 전체/팔로잉 마소니 피드 | L0 `진행 §2.5`, L2 `S-08` |
| 큐레이션 선반 카드 | 사각 테두리+검은 제목 띠+썸네일 → **박스 없는 동심원 패턴 표지** + 아래 제목·부제 | 본문 콘텐츠 | 확정 시안(`커뮤니티_부활_시안.html`) 1:1 복원. 제목 크기 `18px`, `모두 표시` 제거, 글래스 `<` `>` 유지 | L0 `커뮤니티_부활_시안`, L2 `S-20` |
| 이달의 곡 · 담기 Top 5 | 사각 테두리+검은 제목 띠+`16px` 탭 → **박스 없는 1:1 표지** + 좌상단 순위 숫자 + **`18px` 밑줄 탭** | 본문 콘텐츠 | 확정 시안(`WP_CV4_시안.html` §4) 복원. `모두 표시` 제거. 0곡 탭 숨김 계약 유지 | L0 `WP_CV4_시안`, L2 `S-08` |
| `모두 표시` 버튼 | 각 선반 우측 `.rowToggle`·`#communityPostsAll` → **FEED에서 제거** | 화면에 안 둠 | 가로 레일 글래스 `<` `>`와 상단 `LOGS` 필 칩이 역할을 대체해 시각 잡음 제거 | L0 `진행 §2.5`, L2 `S-11` |
| 상단 소개 문구 + 대형 CTA 상자 | `#communityIntro`(소개 문구+대형 버튼+보조 힌트) → **제거** | 화면에 안 둠 | GR-1(상시 보조 안내 억제)·GR-3(대형 사각 버튼 억제) 준수. 공유 진입은 `U4-1`로 단순화 | L0 `진행 §2.5`, L2 `S-11`·`S-21` |
| 내 연습 공유하기 (`U4-1`) | `#communityIntro` 대형 CTA → **FEED 헤더 우측 테두리 없는 공유 아이콘(`Share2`) + `LOGS` 탭 상단 `내 연습 공유하기 →` 링크** | 보조 아이콘·글자 버튼 | `모두`·`LOGS` 어느 탭에서도 1클릭으로 `log.html`(이름 없으면 이름 모달) 진입 | L0 `U4-1` A 확정, L2 `S-05`·`S-21` |
| 운영자 큐레이션 관리 | 헤더 우측 사각 글자 버튼 `+ 큐레이션 관리` → **헤더 우측 톱니 `IconButton`(`Settings`)** | 보조 아이콘 | owner 계정에게만 노출(GR-3). `aria-label`·`title`로 접근 이름 유지. 클릭 시 `#ops` 전환 | L0 `진행 §2.5`, L2 `S-21` |
| 84일 연습 집계 | FEED `.auxLinks` `#chipSummary` → **Profile(`profile.html#profileActivity84`) 전용 섹션** | 다른 화면 이동 | 계정/활동 집계 성격에 맞춰 프로필로 이동. 기존 `community.html#summary` 해시는 프로필로 자동 이동 | L0 `진행 §2.5`, L2 `S-07`·`S-20` |
| 내 공유 폴더 관리 | FEED `.auxLinks` `#chipMyShares` + Profile `#profileFolders` 중복 → **Profile(`profile.html#profileFolders`) 단일화** | 다른 화면 이동 | 이미 `ProfilePage.tsx:177-181`에 동일 패널이 존재. FEED 중복 탭 제거, `#my-shares` 해시는 프로필로 자동 이동 | L0 `진행 §2.5`, L2 `S-20` |
| 공유 창 취소 (`#episodeShareDialog`) | 머리 `✕` + 푸터 사각 `취소` + 필 `게시하기` 혼용 → **머리 `DialogCloseButton`(X) + 푸터 대표 `게시하기` 1개만** | 대화상자 표준 | `G9a` 위반 해소. Esc·바깥 클릭·머리 X로 취소, 푸터는 `게시하기` 1개(`--radius-block` 3px) | L0 `진행 §2.5`, L2 `S-03`·`S-20` |

---

## 3. 반응형·정렬 약속

- **컨테이너·폭:** `CommunityPage` 최대 폭 `1120px`, `ProfilePage` 최대 폭 `840px`(`AppShell variant="narrow"`). `390`·`768`·`1150`·`1280px` 전 폭에서 페이지 가로 넘침 0px.
- **카드 크기:** 레일 카드 폭 데스크톱(`≥768px`) `176px`, 모바일(`≤767px`) `144px`, 표지 `aspect-ratio: 1 / 1`, 곡률 `var(--radius-block)` (`3px`). 카드 윗선 `data-align-group="railCards-${rowKey}:top"` 유지.
- **전 레일 `<` `>` 글래스 버튼:** `RE:DO 큐레이션`·`이달의 곡`/`담기 Top 5`·`최근 공유된 연습 기록`·`공개 폴더`·`팔로잉`·`검색 결과` **모든 가로 레일**에 `RailScroller`의 `<` `>` 글래스 버튼(`44×44px`, 내부 화살표 SVG `22×22px`, 세로 중앙 정렬)을 적용해 넘침이 있을 때 방향별로 표시하고 클릭 시 부드럽게 가로 스크롤한다.
- **선반 테두리:** FEED 선반(`.rowSection`, `.postsRow`, `.searchResults`)은 좌측 색 띠(`--spine-width`) 없이 `1px solid var(--seam-hairline)` 일반 테두리로 통일한다.
- **최근 공유된 연습 기록 카드 크기 통일:** 가로 레일(`layout="row"`) 내 모든 연습 기록 카드는 동일한 폭(`300px`, 모바일 `85%`)과 **동일한 높이**(`align-items: stretch` + 카드 `height: 100%` + 본문 2줄 말줄임 + 하단 액션 바닥 정렬)를 유지한다.
- **헤더·칩 정렬:**
  - `communityHead:center-y`: `#communityTitle`, 헤더 우측 공유 아이콘(A안)·운영자 톱니 아이콘(`#communityOwnerEntry`).
  - `chips:center-y`: `#chipAll`, `#chipLog`.
  - `rowHead-${rowKey}:center-y`: 선반 제목(`18px`) 또는 `rowTabs`(`18px`).
  - `shareHead:center-y`: `#episodeShareDialogTitle`, `#shareScopeInfo`, `DialogCloseButton`.
  - `profileCol:left; profileEdges:right`: `ProfilePage`의 기존 카드 + 신규 `#profileActivity84` 섹션.
- **터치·대비:** 모든 클릭·탭 요소 높이 `≥ 44px`(아이콘 버튼 `40×40px` 또는 모바일 `44×44px`), `tokens.css` 변수 외 색 금지(DR-4·DR-9), 본문 `12px` 이상(DR-6).

---

## 4. 상호작용 표 (신규·변경 트리거)

| 트리거 | 열리는 곳 | 이동·URL·뒤로가기 | 닫기·취소 | 상태 표시 (대기·처리 중·성공·실패·빈 상태) | 포커스 | 근거 |
| --- | --- | --- | --- | --- | --- | --- |
| 상단 검색 필 (`#communitySearch`) | 그 자리 (`#communitySearchResults` 표시, 본문 선반 숨김) | URL 변경 없음. 검색어를 비우면 현재 탭 본문 즉시 복원 | 입력 지우기(X) 또는 빈 문자열 | 대기: 플레이스홀더 / 처리 중: 250ms 디바운스 후 `불러오는 중…`(`role="status"`) / 성공: 패턴 표지 레일+일치 곡 태그+더 보기 / 실패: `role="alert"`+다시 시도 / 빈 상태: `일치하는 공개 폴더가 없습니다.` | 입력 유지. 더 보기 클릭 후 결과 추가 시 포커스 유지 | L2 `S-10`·`S-15`·`S-16`·`S-28` |
| `모두` / `LOGS` 필 칩 | 그 자리 (탭 패널 교체) | 해시 `#all` / `#logs` 갱신. 브라우저 뒤로가기로 직전 탭 복원 | 다른 칩 선택 | 대기: 선택 칩 `--accent` 채움 / 처리 중: 로딩 문구 / 성공: 선반 또는 마소니 피드 / 실패: 오류+다시 시도 / 빈 상태: `#communityAllEmpty` 또는 `#episodeEmpty` | 클릭한 칩 유지. `aria-selected` 동기화 | L2 `S-07`·`S-08`·`S-18` |
| 공유 진입 (`#communityShareCta`, `U4-1`) | 이름 있음 → `log.html` 이동 / 이름 없음 → `PublicNameModal` | 이름 있음: 같은 탭 페이지 이동 / 이름 없음: 모달 열기(URL 유지) | 모달 X·Esc·나중에 하기 | 대기: 아이콘/링크 활성 / 처리 중: 이름 저장 중 버튼 비활성 / 성공: 저장 후 `log.html` 이동 / 실패: 모달 내 `role="alert"`+입력 유지 | 모달 열면 이름 입력, 닫으면 공유 진입 버튼으로 복귀 | L0 `U4-1`, L2 `S-03`·`S-05`·`S-14`·`S-16` |
| 운영자 톱니 (`#communityOwnerEntry`) | 그 자리 (`#communityOpsPane` 전환) | 해시 `#ops` 갱신. 뒤로가기 시 `#all` 복원 | `#communityOpsBack` 또는 뒤로가기 | 대기: owner만 표시 / 처리 중: `OpsFolders` 로딩 / 성공: 폴더 목록 / 실패: 403 시 `#opsForbidden`(`role="status"`) | `#communityOpsBack`으로 복귀 시 `#communityOwnerEntry`로 포커스 복귀 | L2 `S-07`·`S-21` |
| 레거시 해시 `#summary` / `#my-shares` | `profile.html#profileActivity84` / `profile.html#profileFolders` 이동 | `window.location.replace`로 프로필 해당 섹션 이동(뒤로가기 루프 방지) | — | 로그인 사용자: 프로필에서 해당 섹션 스크롤 / 비로그인: `profileGuest` 안내 | 해당 섹션 스크롤 | L2 `S-07`·`S-20` |
| Profile `84일 연습 집계` 범위 칩·더 보기 | `ProfilePage` `#profileActivity84` 내부 | URL 해시 `#profileActivity84` 유지 | — | 대기: `전체` 기본 선택 / 처리 중: 로딩 표시+더 보기 비활성 / 성공: `LogCard` 목록+더 보기 / 실패: `role="alert"`+다시 시도 / 빈 상태: `공개된 학습 기록이 없어요` | 범위 칩·더 보기 포커스 유지 | L2 `S-10`·`S-14`·`S-16`·`S-18` |
| `#episodeShareDialog` 머리 X / Esc / 푸터 `게시하기` | 모달 닫기 또는 제출 | URL 변경 없음 | 머리 `DialogCloseButton`(X), Esc, 배경 직접 클릭(`e.target === e.currentTarget`). 하위 요소 `cancel`·제목 입력 Esc는 모달을 닫지 않음 | 대기: 필수 조건 미충족 시 `게시하기` 비활성 / 처리 중: 업로드/저장 중 문구+중복 제출 차단 / 성공: 모달 닫기+카드 반영 / 실패: `#episodeShareError`(`role="alert"`)+입력 유지 | 열면 제목/동의 버튼, 닫으면 세션 공유 트리거로 복귀 | L2 `S-03`·`S-04`·`S-14`·`S-16` + GR-2 |

---

## 5. 권한과 상태

| 상태 | FEED (`community.html`) | Profile (`profile.html`) |
| --- | --- | --- |
| 비로그인 (`guest`) | `#communityGuest` 안내 + 로그인 링크. 인증 API 호출 0건. 검색·칩·공유·톱니 미노출 | `#profileGuest` 로그인 링크. `84일 집계`·`내 공유 폴더` 미노출 |
| 로그인 · `/me` 로딩/실패 | `#communityLoading` 또는 `#communityError` + 다시 시도 | 계정 이메일만 표시, 커뮤니티 섹션 대기/생략 |
| 일반·유료 로그인 | 검색 필 + `모두`/`LOGS` 칩 + 큐레이션·이달의 곡/Top 5·최근 기록 + 공유 진입(`U4-1`). 톱니 미노출 | `내 공유 폴더 관리`(`#profileFolders`) + `84일 연습 집계`(`#profileActivity84`) 노출 |
| 운영자 (`role === 'owner'`) | 위 동일 + 헤더 우측 톱니 `IconButton`(`#communityOwnerEntry`) 노출 | 위 동일 |
| `communityEnabled() === false` | `App.tsx`에서 홈(`/`)으로 리다이렉트 유지 | 커뮤니티 관련 섹션(`#profileFolders`, `#profileActivity84` 등) 일괄 비노출 |

---

## 6. 화면 수락 기준

- 390·768·1150·1280px 및 1280px 다크 모드에서 `G0`~`G9`(`G9a` `known` 0건) 완전 통과.
- 핵심 과업 4건에 대해 구현 후 결과 파일(`결과/UX2-1.md`)에 흐름 점검 **F1~F5**를 기록한다:
  1. `FEED` 검색 → 일치 폴더 열기 → 곡 담기
  2. `FEED` `이달의 곡` ↔ `담기 Top 5` 전환 및 `모두` ↔ `LOGS` 전환
  3. `Profile`에서 `내 공유 폴더 관리` 및 `84일 연습 집계`(전체↔팔로잉) 접근
  4. `TRAILS` 세션 카드 → `#episodeShareDialog` 열기 → 머리 X/Esc 취소 및 게시하기 제출

---

## 7. UR2 개정 (2026-12-10, 사용자 확정 L0)

> 근거: [UR2 요구사항](UR2_UI개편_요구사항정리.md) §2.4 · [UR2 시안](UR2_시안.html) §4 · 사용자 확정 Q2·Q4 · 추가 지시(2026-12-10): **`LOGS` `UPLOAD`는 NOTES `UPLOAD` 버튼 디자인을 쓴다**(시안의 사각 버튼 폐기).

### 7.1 머리 (바뀐 것만)

- **보조 행동:** `모두 | LOGS` 밑줄 탭(TRAILS 톤), `모두` 최근 공유 머리 `+`, `LOGS` `UPLOAD`. 헤더의 공유 아이콘과 운영자 톱니는 없앤다. 헤더에 남는 것은 제목 `FEED`·설명·기존 FEED 검색뿐이다.
- **운영자 관리:** 상단 계정 메뉴 `운영자 관리`(owner만, [내비 계약 §9](화면계약_내비_PLAYER.md)).

### 7.2 기능 배치 표

| 기능(요청 원문) | 기존 위치 | 새 위치(배치) | 사유·찾을 수 있는 이유 | 근거 |
| --- | --- | --- | --- | --- |
| "`모두 \| LOGS` 필 버튼을 TRAILS 탭 톤으로" | 필 칩 2개(`.chipBtn` `--radius-pill`) | 헤더 아래 밑줄 탭 줄(줄 전체 폭 1px 선, 선택 2px `--ink`) | 같은 화면 안 보기 전환은 탭(TRAILS·PLAYER와 같은 모양) | L0 요구 §2.4-1 · L2 `S-08` `S-20` |
| "설정 중복 정리" — 운영자 관리 | 헤더 우측 톱니 `#communityOwnerEntry` | 상단 계정 메뉴 `운영자 관리` | 상단 톱니와 겹쳐 보이던 문제 해소 | L0 Q2 · L2 `S-09` |
| "헤더 공유 아이콘 제거" | 헤더 우측 `#communityShareCta`(`Share2`) | **삭제** | 페이지 공유처럼 보여 뜻이 어긋남 | L0 요구 §2.4-2 |
| 내 연습 공유 — `모두` 탭 | (헤더 아이콘) | 최근 공유 섹션 `.postsHead` 오른쪽 끝 `+` 아이콘 링크 `#communityPostsShareBtn`(40×40, 상자 없음) | 최근 공유 기록 바로 옆에서 "내 것도 올리기". `+`는 보편 아이콘이고 이름은 `내 연습 공유하기` | L0 요구 §2.4-2·시안 · L2 `S-05` `S-21` |
| 내 연습 공유 — `LOGS` 탭 | `LOGS` 맨 위 `내 연습 공유하기 →` 글자 링크 | `LOGS` 범위 칩 줄 오른쪽 끝 `UPLOAD` 필 `#communityLogsUpload` — **NOTES `#noteUploadBtn`과 같은 디자인**(`.pillBtn` 채움, 48px, 17px 700, 좌우 `clamp(14px,4vw,24px)`) | 기록 피드의 대표 행동. NOTES와 같은 이름·모양으로 "올리기"를 통일 | L0 추가 지시 · L2 `S-20` |
| 빈 상태 공유 버튼 `#communityEmptyShareCta` | `모두` 빈 상태 | 그대로 | 최근 공유 섹션이 숨겨질 때의 첫 행동 | L1 · L2 `S-18` |

- **필 근거(§3-4 필 2항):** `UPLOAD` 필은 사용자 지시(L0)와 NOTES 선례를 따른다. 같은 줄 이웃은 선택 칩 묶음(`전체 | 내 기록`)이라 행동 버튼 줄의 필·사각 혼용 금지에 걸리지 않는다. `LOGS` 탭 안 강한 채움 버튼은 `UPLOAD` 1개다.

### 7.3 상호작용 표

| 트리거 | 열리는 곳 | 이동·URL·뒤로가기 | 닫기·취소 | 상태 표시 | 포커스 | 근거 |
| --- | --- | --- | --- | --- | --- | --- |
| `#chipAll` / `#chipLog`(밑줄 탭) | 그 자리 탭 패널 교체(기존) | 해시 `#all`/`#logs`(기존), 뒤로가기로 직전 탭 | 다른 탭 | 선택 탭 `--ink` 글자 + 아래 2px. 나머지는 §4 기존 표와 같음 | 누른 탭 유지. ←/→로 탭 이동·선택(roving `tabIndex`) | L2 `S-07` `S-08` |
| `#communityPostsShareBtn`(`+`) | 이름 있음 → 새 페이지 / 이름 없음 → `PublicNameModal` | 이름 있음 `log.html` / 이름 없음 URL 유지 | 모달 X·Esc·나중에 하기(기존) | §4 `U4-1` 줄과 같음(처리 중·성공·실패) | 모달 닫으면 `+`로 | L0 · L2 `S-03` `S-05` `S-14` `S-16` |
| `#communityLogsUpload`(`UPLOAD`) | 위와 같음 | 위와 같음 | 위와 같음 | 위와 같음 | 모달 닫으면 `UPLOAD`로 | L0 추가 지시 · 위와 같음 |
| `#communityOpsBack`(운영 화면 ←) | 그 자리(`#all`) | 해시 `#all` | — | 기존 | **`#navAuth`(계정 메뉴 버튼)로 포커스** — 진입점이 계정 메뉴로 옮겨 감 | L2 `S-03` `S-07` |

- §4의 `공유 진입 (#communityShareCta)`·`운영자 톱니 (#communityOwnerEntry)` 줄은 위 표로 대체된다.

### 7.4 핵심 과업 (흐름 점검 F1~F5 대상)

| 과업 | 경로(누름 순서) | 목표 누름 수 |
| --- | --- | --- |
| `모두`에서 내 연습 공유 시작 | `.postsHead` `+` → (`log.html`) | 1회 |
| `LOGS`에서 내 연습 공유 시작 | `LOGS` 탭 → `UPLOAD` | 2회 |
| 공개 이름 없는 사용자가 공유 시작 | `+` 또는 `UPLOAD` → 이름 입력·저장 → (`log.html`) | 2회 + 입력 |
| owner가 운영 화면에 갔다가 돌아오기 | `#navAuth` → `운영자 관리` → `←` | 3회 |
| `모두`↔`LOGS` 키보드 전환 | 탭 포커스 → `→` | 1회 |
