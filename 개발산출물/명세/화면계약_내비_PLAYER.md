# 화면 계약 — 전역 내비게이션(`AppShell`) · PLAYER 저장·프리셋 줄

> 규칙: `.team_docs/rules/frontend-ux.md` §3. 근거 ID: `.team_docs/rules/ux-standards.md`.
> 이 문서는 전역 내비게이션(`AppShell`)과 `PLAYER` 구간·프리셋 제어 줄(`.ppLoopRow`)의 요소·동작을 책임진다. 새 기능이 이 화면에 요소를 추가하려면 **이 문서를 먼저 고치고** 사용자 확인을 받는다.
> 최종 수정: 2026-12-07 · Step `UX1-1` · 시안 `개발산출물/명세/UX1-1_시안.html` (초안 — drawyourhtml 검토 및 `U1-1`~`U1-4` 사용자 최종 확정 대기)

## 1. 머리

- **목적(한 문장):**
  - 전역 내비게이션: 사용자가 RE:DO의 4대 핵심 목적지(`PLAYER · TRAILS · FEED · NOTES`)와 홈·설정·계정 사이를 데스크톱·모바일 어느 폭에서도 1줄·1클릭으로 일관되게 이동한다.
  - PLAYER 저장·프리셋 줄: 보관함 곡의 자동 저장과 충돌하는 수동 진행 저장 버튼을 걷어 내고, A·B 구간 프리셋 선택·저장/덮어쓰기·삭제·대기·초기화를 한 줄로 정리하되 미보관/참조 곡의 명시적 보관함 추가(`곡 추가`) 계약은 보존한다.
- **대표 행동(1개):**
  - 전역 내비게이션: `▶ PLAYER` 이동 (`practice.html`, DS2-1 A안 프레임+밑선 강조)
  - PLAYER 화면: 영상 열기/재생(기존 유지; `.ppLoopRow`에는 대표 채움 버튼을 두지 않음)
- **보조 행동(상한 5개):**
  - 전역 내비게이션(상단 바): 로고(=홈 `./`), `TRAILS`, `FEED`, `NOTES`, 설정 아이콘(`settings.html`), 계정/로그인(`#navAuth`)
  - PLAYER `.ppLoopRow`: 프리셋 선택(`#presetSelect`), 프리셋 저장/덮어쓰기(`#btnSavePreset` / `#btnUpdatePreset`), 프리셋 삭제(`#btnDeletePreset`, 프리셋 선택 시), 대기 타이머(`#btnWaitTimer`), 구간 지우기(`#clearBtn`), [조건부: 미보관 참조 곡일 때만] `곡 추가`(`#saveBtn`)
- **플랫폼·폭:** 웹 데스크톱(`1280`·`1150`·`821~1000`), 모바일 웹(`768`·`390`·`360`·`320`), Capacitor 앱(Android·iOS)
- **숨긴 설정(설정·`⋯`·펼침으로 보낸 것):**
  - `LEARN`(`chords.html`) → 전역 메뉴에서 제거하고 `PLAYER` 헤더 보조 링크 `악기 연습실 →`으로 이동(`UX1-2`에서 본격 통합)
  - `CHORDS`(`progressions.html`) → 전역 메뉴에서 제거하고 `NOTES` 사이드바(모바일 칩 줄 아래) 고정 링크 `코드 진행 →`으로 이동(`UX1-3a`에서 본격 통합)
  - 진행 상황 수동 저장(`#saveBtn` 보관함 곡·비로그인 상태) → 기존 자동 저장(`saveProgressNow('auto')` + `KeyS` 단축키)으로 자동 처리(`S-12`)

## 1.1 레퍼런스 뼈대 및 보드 프레임

| 영역 | 기준 레퍼런스·표준 | 기존 화면 (`main` 20b1971) | 시안 배치 | 확인 항목 |
| --- | --- | --- | --- | --- |
| 데스크톱 전역 내비 (≥821px) | HIG·M3 최상위 메뉴 수와 순서(`S-06`), 기존 `DS2-1` PLAYER 강조 | `⌂ HOME` + 6메뉴 + `SETTING`이 821~960px에서 과밀 | 홈 역할의 `RE:DO` 로고 + `▶ PLAYER · TRAILS · FEED · NOTES` + 우측 톱니·계정 | GR-3, DR-10, DS3-N1 |
| 모바일 탭 (390·360px) | HIG Tab Bar·M3 Navigation Bar(`S-06`) | 6칸 폭 62·57px, `PLAYER`·`COMMUNITY`·`CHORDS` 줄바꿈 | 좌우 각 8px를 제외한 4칸 폭 93.5·86px, 18px 아이콘 위 + 12px 한 줄 라벨 아래, 높이 56px | UX01-T1, G7a/G7b, DR-10 |
| PLAYER `.ppLoopRow` | 자동 저장(`S-12`), 상태 피드백(`S-15`·`S-16`), 보조 아이콘(`S-21`) | 자동 저장과 수동 저장 중복, 별도 `.presetActionRow`, 구간 미지정 시 무반응 | 보관함·비로그인에서는 `#saveBtn` 숨김, 로그인·미보관 영상에서만 `곡 추가`. 프리셋 선택·인라인 액션·대기·지우기 한 줄 | GR-1, GR-3, LB-3 |
| 과도기 진입 (`U1-4`) | 접근 경로 보존(`frontend-ux.md` §3-2, `S-05`) | `LEARN`·`CHORDS`를 메뉴에서 내리면 후속 통합 전 진입 경로가 사라짐 | `PLAYER` 헤더의 `악기 연습실 →`(`chords.html`), `NOTES` 사이드바·모바일 칩의 `코드 진행 →`(`progressions.html`) | `APP_ENTRY_PAGES` 11개 유지 |

| 보드 후보 | 상태 프레임 | 비교 기준 |
| --- | --- | --- |
| A · 추천안 | `default` (1280·880px 데스크톱 내비와 구간 미지정 안내), `range-ready` (구간 지정·프리셋 미선택, PLAYER·NOTES 과도기 경로), `preset-selected` (390px 탭과 프리셋 선택 카드), `reference-song` (360px 탭과 미보관 참조 곡 카드) | 구간 미지정·미보관 안내는 동작 직후 화면. 나머지 두 상태는 저장 1개와 덮어쓰기·삭제 2개 액션 비교 |
| B · `U1-1` 대안 | `default` (1280px), `compact-desktop` (880px) | 상단 `FEED 검색` 필 추가. 제안 동작은 `community.html?q=…` 이동. 나머지 배치는 A와 동일한 방향 |
| C · `U1-3` 대안 | `default` (1280px, 보관함 곡·구간 미지정) | A·B를 모두 지정하기 전까지 프리셋 저장 아이콘을 숨기는 안 |

보드의 공통 폭은 1280px이다. 데스크톱 내비의 목업 폭은 원본의 1120·880px을 유지하고, 모바일 탭 목업은 390·360px로 표시한다. PLAYER 카드는 원본 크기대로 모바일 내비 목업과 나란히 배치한다. 시안에 사용된 상태 키와 폭은 검토용이며, 제품 계약은 아래 §2~§4를 따른다.

## 2. 요소 목록

| 요소 | 종류(버튼·링크·입력·표시) | 위치 | 근거(L0~L3) |
| --- | --- | --- | --- |
| `RE:DO` 워드마크 로고 링크 (`a[href="./"]`) | 링크 (`aria-label="RE:DO 홈"`, `HOME` 글자 제거) | 상단 바 좌측 끝 (`AppShell`) | L1 (`UIUX_전면재검토.md` §5.1) · L2 `S-05` `S-06` `S-21` |
| `▶ PLAYER` (`a[href="practice.html"]`) | 링크 (데스크톱: 프레임+2px `--fill1` 밑선 / 모바일 하단 탭: `Play` 아이콘 + `PLAYER` 1줄) | 상단 바 1번 · 하단 탭 1번 | L0 (DS2-1 확정) · L2 `S-05` `S-06` |
| `TRAILS` (`a[href="log.html"]`) | 링크 (모바일 하단 탭: `Activity` 아이콘 + `TRAILS` 1줄) | 상단 바 2번 · 하단 탭 2번 | L1 · L2 `S-05` `S-06` |
| `FEED` (`a[href="community.html"]`, 키 `nav.community`) | 링크 (`communityEnabled()`일 때 노출 / 모바일 하단 탭: `Compass` 아이콘 + `FEED` 1줄) | 상단 바 3번 · 하단 탭 3번 | L1 · L2 `S-05` `S-06` |
| `NOTES` (`a[href="notes.html"]`) | 링크 (데스크톱 `BetaBadge` 포함 / 모바일 하단 탭: `NotebookPen` 아이콘 + `NOTES` 1줄) | 상단 바 4번 · 하단 탭 4번 | L1 · L2 `S-05` `S-06` |
| 설정 아이콘 링크 (`a[href="settings.html"]`) | 테두리 없는 아이콘 링크 (`Settings` 18px, `aria-label`·`title` 필수, ≤820px 터치 44×44) | 상단 바 우측 (`#navAuth` 왼쪽) | L1 (GR-3, `U1-1` 추천안) · L2 `S-05` `S-21` `S-22` |
| 계정/로그인 링크 (`#navAuth`) | 링크/모달 트리거 (비로그인 `LOGIN` · 로그인 이니셜) | 상단 바 우측 끝 | L0 (기존 `AppShell.tsx:175-190` 유지) · L2 `S-03` `S-22` |
| `악기 연습실 →` (`a[href="chords.html"]`) | 텍스트 링크 (`U1-4` 추천안) | `PLAYER` 헤더 우측 `.ppHeadActions` 좌측 끝 | L1 (`U1-4` 추천안) · L2 `S-05` `S-20` |
| `코드 진행 →` (`a[href="progressions.html"]`) | 텍스트 링크 (`U1-4` 추천안) | `NOTES` 사이드바(`#noteFolders`) 하단 고정 + 모바일 `#noteFolderChips` 우측 끝 | L1 (`U1-4` 추천안) · L2 `S-05` `S-20` |
| `곡 추가` (`#saveBtn`, 조건부) | 아웃라인 버튼 (`loggedIn && videoId && !song`일 때만 렌더) | `PLAYER` `.ppLoopRow` 맨 왼쪽 | L1 (`U1-2` 추천안 · `lb3-pinned.spec.js:306,370`) · L2 `S-14` `S-15` |
| 프리셋 선택 (`#presetSelect`) | `AppSelect` 드롭다운 | `PLAYER` `.ppLoopRow` | L0 (기존 `PracticePage.tsx:3225-3234`) · L2 `S-20` |
| 프리셋 액션 슬롯 (`#presetSection`) | 인라인 아이콘 그룹 (`#btnSavePreset` 1개 또는 선택 시 `#btnUpdatePreset` + `#btnDeletePreset` 2개, `IconButton` 40px) | `PLAYER` `.ppLoopRow` `#presetSelect` 바로 오른쪽 | L1 (`U1-2`·`U1-3` 추천안, GR-3) · L2 `S-15` `S-16` `S-21` |
| 대기 타이머 (`#btnWaitTimer`) | 토글 버튼 (`대기` / `3s` / `-Ns`) | `PLAYER` `.ppLoopRow` | L0 (기존 `PracticePage.tsx:3236-3267`) |
| 구간 지우기 (`#clearBtn`) | 아이콘 버튼 (`✕`) | `PLAYER` `.ppLoopRow` 맨 오른쪽 | L0 (기존 `PracticePage.tsx:3268-3277`) |
| 상태 안내 (`#syncState`) | `role="status"` `aria-live="polite"` 1줄 상태 문구 | `PLAYER` 헤더 제목 아래 (GR-1 ≤ 1줄 준수) | L0 (기존 `PracticePage.tsx:2691-2697`) · L2 `S-15` `S-16` |

## 3. 기능 배치 표

| 기능(요청 원문) | 기존 위치 | 새 위치(배치) | 사유 및 찾을 수 있는 이유 | 근거(L0~L3, `S-ID`) |
| --- | --- | --- | --- | --- |
| 홈 이동 (`./`) | 로고 + `⌂ HOME` 텍스트 | 로고 단독 링크 (보조 링크) | `RE:DO` 로고 클릭 = 홈은 웹 표준 관례이며 상단 가로폭과 821~880px 특수 숨김 분기를 제거함 | L1 · L2 `S-05` `S-06` |
| 주 메뉴 6개 → 4개 통합 | `PLAYER·LEARN·TRAILS·COMMUNITY·CHORDS·NOTES` | `▶ PLAYER · TRAILS · FEED · NOTES` (주 내비게이션) | 최상위 목적지 4개로 축소해 390·360px 하단 탭 2줄 꺾임(`TAB_WRAP_KNOWN` 3건) 완전 해소 | L1 · L2 `S-06` |
| 설정 진입 (`settings.html`) | 상단 우측 `SETTING` 글자 링크 | 상단 우측 테두리 없는 톱니 아이콘 링크 (`Settings`) | 반복·보편 아이콘은 테두리 없는 아이콘 버튼 우선(GR-3), 상단 여백 확보 | L1 (`U1-1` 추천안, GR-3) · L2 `S-21` |
| 전역 검색창 (검토) | 없음 | 화면에 안 둠 (`U1-1` 추천안) | 통합 검색 API 미존재, 화면별 대상 혼선 방지(`FEED` 등 각 화면 내 검색 유지) | L1 (`U1-1` 추천안) · L2 `S-20` |
| `LEARN` (악기 연습실) 진입 | 전역 내비 2번 | `PLAYER` 헤더 `악기 연습실 →` (보조 링크, 과도기) | `UX1-2` 통합 전에도 연주 맥락(`PLAYER`)에서 1클릭 도달 가능 | L1 (`U1-4` 추천안) · L2 `S-05` |
| `CHORDS` (코드 진행) 진입 | 전역 내비 5번 | `NOTES` 사이드바/칩 줄 `코드 진행 →` (보조 링크, 과도기) | `UX1-3a` 통합 전에도 학습 기록 맥락(`NOTES`)에서 1클릭 도달 가능 | L1 (`U1-4` 추천안) · L2 `S-05` |
| 내 보관함 곡·비로그인 진행 저장 | `.ppLoopRow` `#saveBtn`(`저장`) | 자동 처리 (기존 1.5s/4s/30s/이탈 자동 저장 + `KeyS` 단축키) | 이미 자동 저장되므로 수동 버튼이 프리셋 저장과 혼선 유발 | L1 (`U1-2` 추천안) · L2 `S-12` |
| 미보관/참조 곡 보관함 추가 | `.ppLoopRow` `#saveBtn`(`곡 추가`) | `.ppLoopRow` 맨 왼쪽 조건부 `#saveBtn`(`곡 추가`, 보조 버튼) | 참조 폴더 읽기 전용 둘러보기(`calls.postSongs === 0`) 유지 + 명시적 추가 시에만 `POST /songs` | L1 (`U1-2` 추천안 · `lb3-pinned.spec.js`) · L2 `S-14` |
| 구간 프리셋 저장·덮어쓰기·삭제 | `.ppLoopRow` 아래 `.presetActionRow` 별도 줄 | `.ppLoopRow` 인라인 `#presetSection` (보조 아이콘 버튼) | `#saveBtn` 제거로 생긴 가로 공간을 활용해 프리셋 드롭다운 바로 옆 1줄에 통합, 세로 공간 절약 | L1 (`U1-2` 추천안, GR-3) · L2 `S-21` |
| 구간 미지정·미보관 상태 프리셋 저장 안내 | 네이티브 `disabled` 무반응 | `aria-disabled="true"` 클릭 시 `#syncState` 즉시 1줄 안내 | 무반응 `disabled` 대신 원인과 해결 행동("A·B 반복 구간을 먼저 지정해 주세요")을 즉시 안내 | L1 (`U1-3` 추천안, GR-1) · L2 `S-15` `S-16` |

## 4. 상호작용 표

| 트리거 | 열리는 곳 | 이동·URL·뒤로가기 | 닫기·취소 | 상태 표시 | 포커스 | 근거 |
| --- | --- | --- | --- | --- | --- | --- |
| 상단 로고 링크 (`a[href="./"]`) | 새 페이지 | `./` 이동, 뒤로가기로 직전 페이지 복귀 | 해당 없음 | 현재 홈이면 `aria-current="page"`(하단 2px 선) | 링크 표준 포커스(`:focus-visible`) | L2 `S-05` `S-07` `S-23` |
| 상단 4메뉴 / 하단 4칸 탭 바 | 새 페이지 | `practice.html`·`log.html`·`community.html`·`notes.html` 이동, 뒤로가기 복귀 | 해당 없음 | 현재 화면 `aria-current="page"`. `chords.html`(`learn`)→`PLAYER`, `progressions.html`(`chords`)→`NOTES`로 상위 매핑 | 링크 표준 포커스 | L1 · L2 `S-05` `S-06` `S-07` |
| 상단 설정 톱니 아이콘 (`a[href="settings.html"]`) | 새 페이지 | `settings.html` 이동, 뒤로가기 복귀 | 해당 없음 | 현재 설정이면 `aria-current="page"` + `--surface2` 배경 | 링크 표준 포커스, `aria-label`·`title`="설정" | L1 (GR-3) · L2 `S-05` `S-21` `S-22` |
| `PLAYER` `악기 연습실 →` / `NOTES` `코드 진행 →` | 새 페이지 | `chords.html` / `progressions.html` 이동, 뒤로가기 복귀 | 해당 없음 | 기본 링크(호버 밑줄) | 링크 표준 포커스 | L1 (`U1-4`) · L2 `S-05` `S-07` |
| `#btnSavePreset` 클릭 (구간 미지정 또는 미보관/비로그인) | 인라인 상태 안내 (`#syncState`) | URL 그대로 | 4초 후 또는 다음 정상 동작 시 자동 해소 | **대기:** `aria-disabled="true"`(`opacity: 0.4`) / **클릭(비로그인·미보관):** `#syncState` 경고 `"곡을 보관함에 추가한 뒤 프리셋을 저장할 수 있어요"` / **클릭(구간 미지정):** `#syncState` 경고 `"A·B 반복 구간을 먼저 지정해 주세요"` | 포커스 이동 없음(`role="status"` `aria-live="polite"`) | L1 (`U1-3`) · L2 `S-15` `S-16` |
| `#btnSavePreset` 클릭 (보관함 곡 + A·B 지정) | 모달 (`PresetDialog`) | URL 그대로 | X(`DialogCloseButton`)·Esc (`e.target !== e.currentTarget` 버블링 차단 적용, GR-2) | **대기:** 이름 입력 / **처리 중:** 버튼 비활성+진행 표시 / **성공:** 모달 닫고 프리셋 선택됨 / **실패:** 입력 유지+모달 내 오류 문구 | 열면 이름 입력, 취소 시 `#btnSavePreset`, 저장 성공 시 `#btnUpdatePreset`으로 복귀 | L0 (UX0-2 P2) · L1 (GR-2) · L2 `S-01` `S-03` `S-14` `S-16` |
| `#btnUpdatePreset` 클릭 (프리셋 선택됨) | 확인 모달 (`confirmModal`) 또는 구간 미지정 안내 | URL 그대로 | X·Esc (GR-2 버블링 차단) | **구간 미지정:** `#syncState` `"A·B 반복 구간을 먼저 지정해 주세요"` / **지정됨:** 확인 모달("선택한 프리셋을 현재 구간(A–B)으로 덮어씁니다") → **처리 중·성공·실패** `#syncState` 표시 | 모달 닫힘 후 `#btnUpdatePreset` 복귀 | L0 · L1 (GR-2) · L2 `S-03` `S-13` `S-15` |
| `#saveBtn`(`곡 추가`) 클릭 (`loggedIn && videoId && !song`) | 인라인 처리 | URL 그대로 | 해당 없음 | **처리 중:** 비활성+저장 중 표시 / **성공:** `song` 생성 완료 후 `#saveBtn` 자연 소멸·`#syncState` `"보관함에 추가했어요"` / **실패:** 버튼 유지+`#syncState` 오류 | 성공 시 `#presetSelect` 또는 포커스 손실 방지 유지 | L1 (`U1-2` · `lb3-pinned.spec.js`) · L2 `S-14` `S-15` `S-16` |

## 5. 사용자에게 물은 것 (L4 → 결정)

| 질문 | 추천안·근거 | 사용자 결정 | 날짜 |
| --- | --- | --- | --- |
| `U1-1` 데스크톱 상단 바 검색창 여부 및 설정 톱니 아이콘화 | 상단 검색창 미배치 + `SETTING` → 톱니 `IconButton` (GR-3, `S-20`, `S-21`) | 확정 대기 (추천안 기준 초안 반영) | 2026-12-07 |
| `U1-2` PLAYER `#saveBtn` 제거 범위 및 미보관/참조 곡 `곡 추가` 유지 | 보관함 곡·비로그인은 `#saveBtn` 제거 + `.ppLoopRow` 1줄 통합, 미보관 참조 곡(`!song`)만 `#saveBtn`(`곡 추가`) 유지 (`S-12`, LB-3 계약) | 확정 대기 (추천안 기준 초안 반영) | 2026-12-07 |
| `U1-3` 구간 미지정 시 `#btnSavePreset` 무반응 해소 | `aria-disabled="true"` 클릭 시 `#syncState` 1줄 즉시 안내 (`S-15`, `S-16`) | 확정 대기 (추천안 기준 초안 반영) | 2026-12-07 |
| `U1-4` 과도기 `악기 연습실`·`코드 진행` 진입점 | `PLAYER` 헤더 `악기 연습실 →` + `NOTES` 사이드바 `코드 진행 →` 동시 배치 (`S-05`) | 확정 대기 (추천안 기준 초안 반영) | 2026-12-07 |

## 6. 핵심 과업 (흐름 점검 F1~F5 대상)

| 과업 | 경로(누름 순서) | 목표 누름 수 |
| --- | --- | --- |
| 모바일(390·360px)에서 4대 메뉴·홈·설정 이동 | 하단 탭 4칸(`PLAYER`/`TRAILS`/`FEED`/`NOTES`) 또는 상단 로고/톱니 클릭 | 1회 |
| PLAYER에서 악기 연습실(`chords.html`) 및 NOTES에서 코드 진행(`progressions.html`) 진입 | `PLAYER` → `악기 연습실 →` / `NOTES` → `코드 진행 →` | 1회 |
| 보관함 곡에서 구간 미지정 안내 확인 후 A·B 지정 → 프리셋 저장 → 덮어쓰기 | `#btnSavePreset`(안내 확인) → `A`·`B` 지정 → `#btnSavePreset` → 이름 저장 → `#btnUpdatePreset` | 3회 (저장 완료까지) |
| LB-3 참조 폴더 읽기 전용 곡 재생 후 명시적 보관함 추가 | 참조 곡 클릭(`POST /songs` 0건) → `#saveBtn`(`곡 추가`) 클릭 → 보관함 등록 및 `#saveBtn` 소멸 | 2회 |
