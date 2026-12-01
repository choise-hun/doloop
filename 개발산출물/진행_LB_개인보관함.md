# 진행 파일 — LB: 개인 보관함 고도화 (Smart Paste · N:M 뱃지 · 아티스트별 뷰 / 참조·복제 폴더 모델)

- **생성일:** 2026-12-01 (시니어 Gemini 임시 운용)
- **근거 문서:** [웹 완성 계획 §2](../계획/웹_완성_계획.md#2단계-lb-개인-보관함-고도화--다중-링크--nm-뱃지--아티스트별-뷰--참조-폴더-모델) · [상용 서비스 계획 §1 `11-2`](../계획/상용_서비스_계획.md#1-현재-작업-순서)
- **선행 완료:** `AU-2` [PR #91](https://github.com/choise-hun/doloop/pull/91) `main` 머지 확인 및 로컬 `main` fast-forward 동기화(`efeb852`).
- **확정 시안 / 구현 명세:** [LB_시안.html](명세/LB_시안.html) · [LB_FolderSheet_전체시안.html](명세/LB_FolderSheet_전체시안.html) · [LB_구현명세.md](명세/LB_구현명세.md) (2026-12-01 피드백 반영 완료).
- **사용자 확정 결정 (2026-12-01, `LB-0` 사전 기획):**
  - **`D1-A` (참조 폴더 범위·저장 방식):** 둘 다 지원 — ① **아티스트별 뷰**는 내 보관함 `songs.artist` 메타 기반 자동 가상 그룹(DB 저장·쿼터 0), ② **커뮤니티 폴더 참조(핀)**는 신규 DB 테이블 `user_pinned_folders(user_id, folder_id, sort_order, created_at)`에 저장해 기기 간 동기화(`categories` 쿼터 미차감). 원본 수정·자동 연동은 자동 반영, 원본 비공개·숨김·삭제·소유자 무료 강등 시 참조 행은 유지하되 플레이어에서 “원본이 비공개/삭제됨” 안내 + `[참조 해제]`만 표시(곡 자동 복사 금지).
  - **`D2-A` (곡 보유 한도 `songs` 경계):** 참조 폴더 곡은 읽기 전용 재생(내 `songs` 미등록·곡 한도 미차감, `shared_folder_items`의 `videoId · a · b · rate` 로드). 이미 내 `songs`에 있는 `videoId`는 내 곡과 자동 매칭. 미등록 곡에서 구간 저장·프리셋·녹음·메모 시 기존 `btnAddSong` 흐름대로 1곡 추가(`requireSongSlots` 적용).
  - **`D3-A` + `D3-1a` (커뮤니티 `clone` 통합 UX 및 티어 권한):** 커뮤니티 `FolderSheet`·`QuickAddSheet`에 `[내 목록에 참조]`(주 행동, 무료 포함 전 티어, 핀 상한 예: 무료 10 / 유료 50) + `[내 폴더로 복제]`(보조 행동, 기존 정책대로 유료 전용 `requireCommunityWrite`) 병치. 플레이어 참조 폴더 헤더에도 `[내 폴더로 복제]`·`[참조 해제]` 배치(참조 폴더에서 `EDIT`·드래그 비활성화). 같은 액션 그룹 내 버튼은 모두 `--radius-block`(3px) 통일·주 행동 1개만 강한 채움(DS2 규칙).
  - **`D4-A` (시각 구분 규격):** `tokens.css` 3개 블록(`:root`, `prefers-color-scheme: dark`, `:root[data-theme="dark"]`)에 신규 시맨틱 토큰 `--ref-ink` 추가(라이트 `#38586B` 대비 ~6.7:1, 다크 `#8CB4C9` 대비 ~7.4:1). 일반 폴더 이름은 `--ink`, 참조 폴더 이름은 `--ref-ink` + 우측 `12px` 모노 라벨(`참조`/`REF`, `--radius-block` 1px 테두리)로 구분.
  - **`D5` (Smart Paste 진입 & 3 Step 고정):** 플레이어 URL 입력창(`#urlInput1`, `#urlInput2`)에 여러 줄/공백 구분 YouTube URL 붙여넣기·제출 시 자동 감지해 일괄 추가 확인 모달(분류 선택 + 중복/한도 초과 안내) 오픈.
  - **엄격 제약 (사용자 지시):** **3 Step 분할(`LB-1`, `LB-2`, `LB-3`)을 절대 4 Step 이상으로 늘리지 않는다.** 명세 작성·구현 과정에서 범위가 예상보다 커져도 추가 분할 없이 3 Step 안에서 완결한다.

---

## 0. 코드 대조 전제 (`file:line` 증거)

- **실제 티어 한도 (`TierService.kt:53-63, 480-485`):** 분류(`categories`) 무료 5 / Pro 15 / Pro+ 30, 곡(`songs`) 무료 100 / Pro 1000 / Pro+ 2000, `communityWrite` 무료 `false` / 유료 `true`.
- **N:M 분류 기반 (`V2__categories.sql:16-23`, `SongService.kt:598-613`, `PlaylistImportService.kt:169-175`, `CommunityService.kt:994-1000`):** DB·서버 N:M 완비. 프론트 곡 카드(`PracticePage.tsx:2472-2557`)에 소속 폴더 수/뱃지 추가 및 `categoryIds` 병합 전수 점검 필요.
- **Smart Paste 파서·메타 클라이언트:** `frontend/src/lib/security.ts:103-108`(`videoIdFrom`), `frontend/src/lib/community.mts`(`playlistUrlFrom`), 서버 `YoutubeVerifiedChannelClient.kt:91-105`(`videos.list` 50개 일괄 조회), `VideoMetaClient.kt:26-68`(oEmbed fallback).
- **미등록 곡 읽기 전용 재생 기반:** `PracticePage.tsx:2221`(`videoId != null && song == null` 상태 재생·A-B 반복 지원, 저장 시 `btnAddSong`으로 등록).

---

## 1. 단계 표 (3 Step 고정 — 추가 분할 엄금)

| Step | 담당 | 상태 | 브랜치 / PR | 결과 파일 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **LB-0 (사전 기획)** | 시니어 (Gemini 임시 운용) | **완료** (2026-12-01 사용자 확정) | 로컬 문서 (`main` `efeb852`) | 이 진행 파일 | `D1-A`, `D2-A`, `D3-A`(`D3-1a`), `D4-A`, `D5` 확정 · 3 Step 고정 |
| **LB-0b (시안·상세 명세)** | 시니어 (Gemini 임시 운용) | **검토 대기** (2026-12-01 초안 완료) | 로컬 문서 (`main` `efeb852`) | [LB_시안.html](명세/LB_시안.html) · [LB_구현명세.md](명세/LB_구현명세.md) | HTML 시안·선택지 + 3 Step(`LB-1`~`LB-3`) 전수 계약·테스트 명세 작성 완료 |
| **LB-1 (백엔드·DB)** | 시니어 직접 구현 → 주니어 4단계 | 대기 | - | `결과/LB-1.md` | `V18__user_pinned_folders.sql`, 참조 폴더 핀/목록/해제 API, `POST /api/v1/songs/batch` (`videos.list` + oEmbed fallback + 부분 등록), 단위·통합 테스트 |
| **LB-2 (프론트 1: Smart Paste · N:M 뱃지 · 아티스트 뷰)** | 시니어 직접 구현 → 주니어 4단계 | 대기 | - | `결과/LB-2.md` | 다중 URL 파서·일괄 추가 모달, `categoryIds` 병합 전수 점검 + 곡 카드 소속 폴더 뱃지, 내 곡 `artist` 기반 아티스트별 뷰 |
| **LB-3 (프론트 2: 참조·복제 폴더 통합 UI + 커뮤니티 연동)** | 시니어 직접 구현 → 주니어 4단계 | 대기 | - | `결과/LB-3.md` | `--ref-ink` 토큰 3블록, 플레이어 참조 폴더·읽기 전용 재생·복제/해제, 커뮤니티 `FolderSheet`/`QuickAddSheet` 참조·복제 통합, E2E·4폭 스크린샷 |

---

## 2. 다음 세션 시작 지시 — LB-1 백엔드·DB 구현 (시안·명세 확정 후 착수)

```text
# 시니어 (Gemini 임시 운용) - LB-1 구현
AGENTS.md, GEMINI.md, 개발산출물/진행_LB_개인보관함.md, 개발산출물/명세/LB_구현명세.md, .team_docs/rules/backend-kotlin.md를 읽고 LB-1(백엔드·DB) 핵심 구현을 진행한다.
- 이번 세션 범위: V18__user_pinned_folders.sql 및 Tables.kt 매핑, TierLimits pinnedFolders 한도(무료 10 / 유료 50 / owner 무제한), POST /api/v1/songs/batch(videos.list 50개 배치 + oEmbed fallback + 부분 등록), 참조 폴더 API(/api/v1/pinned-folders GET·PUT·DELETE·상세), PublicFolderSummaryDto.pinnedByMe 확장, 표적 통합 테스트(T1-1~T1-12 핵심) 검증 후 step/LB-1 브랜치 커밋·push까지 수행한다(PR은 만들지 않고 주니어 4단계에 전체 회귀·PR·CI 인계).
- 금지 범위: 4 Step 이상 추가 분할 금지, 프론트엔드(LB-2·LB-3) 소스 수정 금지, 직접 PR 머지 금지.
- 완료 조건: LB-1 핵심 구현 + 표적 테스트 통과 + step/LB-1 브랜치 push 완료 + 주니어 4단계 인계 멘트 제공.
```
