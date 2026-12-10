# 진행 — UR2 UI 개편 (통합 내비 · 전역 검색 · 업로드 · PLAYER · PRACTICE · FEED)

> **상태:** 명세 PR #156 머지. **`UR2-1` 구현·검증·주니어 마감 완료 — [PR #157](https://github.com/choise-hun/doloop/pull/157) 머지 대기**(`step/UR2-1`) (2026-12-10 · Mac · Claude 시니어 구현 / Gemini 주니어 마감)

- **목표:** 상단 내비 우측 통합(프로필 메뉴·전역 검색·업로드 메뉴) 및 PLAYER·PRACTICE·FEED 머리·탭 디자인 일관성 완성.
- **근거 문서:**
  - [UR2_UI개편_요구사항정리.md](명세/UR2_UI개편_요구사항정리.md) · 참고 이미지 6장 `개발산출물/자료/UR2_UI개편_참고이미지/01~06*.png`
  - 시안 [UR2_시안.html](명세/UR2_시안.html) (Q1~Q6 추천안 화면이 L0. 단 `LOGS` `UPLOAD` 사각 버튼은 사용자 지시로 폐기 → NOTES `UPLOAD` 디자인)
  - **구현 명세 [UR2_구현명세.md](명세/UR2_구현명세.md)** (Step 상세·셀렉터 영향 표 §6·새 테스트 표 §7·승인 때 확인 항목 §9)
  - 화면 계약 개정: [내비·PLAYER §9](명세/화면계약_내비_PLAYER.md) · [FEED §7](명세/화면계약_FEED.md) · [NOTES 워크스페이스 §6](명세/화면계약_NOTES워크스페이스.md) · [악기 연습실 §5](명세/화면계약_악기연습실.md)
- **선행 조건:** 명세 PR(`docs/ur2-spec`) 머지 → `main` 동기화 후 `UR2-1` 착수. 서버·API·DB 변경 없음.

---

## 1. 설계 Pre-flight 5대 관문 (코드 대조 증거, 2026-12-10 `main` `e48916a2` 재확인)

| 관문 | 점검 결과 (`file:line` 증거) |
| --- | --- |
| ① 격리·호환 | 기존 `/api/v1` 함수만 재사용: `songs.list`(`apiClient.ts:959`)·`songs.create`(`:975`, 서버 중복 시 기존 곡 반환 `SongService.kt:370-379`)·`noteWorkspace.listNoteDocs`(`:1860`)·`community.searchFolders`(`:2310`)·`importScoreFile`(`lib/score/scoreImport.ts:72`)·`auth.signOut`(`lib/auth.ts:592`). 서버·DB·`app_id` 격리 변경 없음 |
| ② 동시성·트랜잭션 | 전역 검색: `AbortController` + `reqSeqRef` + `auth.getSessionGeneration()`(`lib/auth.ts:758`) + uid 확인(`frontend-state.md` §1·§4). 곡 추가 `<dialog onCancel>` 하위 버블링 차단(`frontend-state.md` §7). 상단 팝오버 3개는 한 상태로 하나만 열림(`S-32`, MDN 확인 2026-12-10) |
| ③ 전제 실재성 | `AppShell.tsx:142-174`(우측 톱니+`#navAuth`) · `AppShell.module.css:107-118`(`.navPlayer` 주황·`▶`) · `PracticePage.tsx:2784-2918`(`ScoreViewTabs` `rightSlot` `#urlForm`·`pp-head`·`#libBtn`) · `ScoreViewTabs.module.css`(회색 띠) · `HomePage.tsx:683-695`·`HomePage.module.css:65-70`(`#goUrl` 사각) · `CommunityPage.tsx:139-170`(헤더 공유·운영 톱니)·`:204-229`(필 칩)·`:255-283`(최근 공유·LOGS 링크) · `NotesPage.tsx:614-631`(`UPLOAD` `.pillBtn`)·`NotesPage.module.css:304-308` · `practicePreferences.ts:46`(`guided.basics`/`advanced` = `기본기 연습`/`중급자 이상`) · `LogPage.tsx:712-765`·`LogPage.module.css:30-70`(TRAILS 밑줄 탭) |
| ④ 작업 줄 충돌 | 활성 진행 파일은 `진행_CD_운영웹복구.md`(운영 웹, 프런트 충돌 없음)와 이 파일. 열린 주니어 PR 없음 |
| ⑤ 메뉴얼 게이트 | ① `IconButton.tsx` `ICONS` 추가(`upload: SquarePlus`·`fileUpload: Upload`·`activity: Activity`·`admin: Shield`·`logout: LogOut`) + `frontend-design.md` 아이콘 대응표 동시 갱신(DR-10). ② 새 URL 계약 1개 `notes.html?action=upload`. ③ 셀렉터 영향은 명세 §6에 전수 고정 |

---

## 2. Q1~Q7 확정 (2026-12-10 사용자 "전부 추천안")

| 번호 | 확정안 | 명세 위치 |
| --- | --- | --- |
| Q1 | 비로그인 우측 `[⚙ 설정] [LOGIN]`(지금과 같음), 로그인 `[⊞ 업로드] [🔍 검색] [이니셜]` | §3.1 |
| Q2 | FEED 운영자 관리 → 계정 메뉴 `운영자 관리`(owner), FEED 헤더 톱니 제거 | §3.2·§3.7 |
| Q3 | 기존 API 병렬 조회 + 클라이언트 병합, FEED에서는 커뮤니티 우선, 모바일 전체 폭 검색 패널 | §3.5 |
| Q4 | `노트북 업로드` → `notes.html?action=upload` 자동 열림, `곡 추가` → `링크 \| TAB` 모달 후 PLAYER 이동. 연습 기록 공유는 FEED `+`/`UPLOAD` | §3.3·§3.4·§3.6·§5.3 |
| Q5 | 상위 카드 + 하위 헤더 모두 `CORE`/`PRO`(3개 로케일 동일) | §5.1 |
| Q6 | 곡을 연 상태에서도 `PLAYER` 머리·밑줄 탭 유지, 아래 곡 제목 행 | §4 |
| Q7 | 셀렉터 영향 표·새 테스트 표 | §6·§7 |
| 추가 | `LOGS` `UPLOAD` = NOTES `UPLOAD` 디자인(`.pillBtn`) | §5.3 |

- 명세 작성 중 정한 9개 항목(URL 칸 항상 보임, FEED 검색 유지, 검색 묶음당 5개 등)은 [명세 §9](명세/UR2_구현명세.md#9-승인-때-함께-확인할-항목-명세-중-정한-것-추천안대로-적용-예정)에서 명세 승인 때 함께 확인한다.

---

## 3. Step 표

| Step | 범위 | 담당 | 입력 파일 → 결과 파일 | 완료 기준 | 권장 effort | 상태 | 결과 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `UR2-1` | 상단 우측 통합(프로필 메뉴·업로드 메뉴·전역 검색) + 곡 추가 모달 + NOTES `?action=upload` + FEED 운영자 진입 이전 + 상단 `PLAYER` 검정 | 시니어 직접 구현 → 마감(커밋·push·PR) 주니어 | 이 파일 + 명세 §2·§3·§6.1·§7(`UR2N/S/A/U`) + 내비 계약 §9 → `결과/UR2-1.md` | 명세 §3.8 | 높음 | [PR #157](https://github.com/choise-hun/doloop/pull/157) 머지 대기(2026-12-10) | [결과/UR2-1](결과/UR2-1.md) |
| `UR2-2` | PLAYER 머리 TRAILS 기조(`PLAYER`·설명·밑줄 탭·사각 URL 칸·곡 목록·곡 제목 행) + 세로 예산 | 시니어 직접 구현 | 이 파일 + 명세 §4·§6.2·§7(`UR2P`) + 내비 계약 §9 → `결과/UR2-2.md` | 명세 §4.7 | 높음 | 대기(`UR2-1` 머지 후) | — |
| `UR2-3` | PRACTICE `CORE`/`PRO` + FEED 밑줄 탭 + 공유 진입점 이전(`+`·`UPLOAD`) | 시니어 직접 구현(사용자가 주니어 지정 시 이관) | 이 파일 + 명세 §5·§6.3·§7(`UR2C/F`) + FEED 계약 §7 → `결과/UR2-3.md` | 명세 §5.4 | 중간 | 대기(`UR2-2` 머지 후) | — |

- 배정은 프로젝트 기본 배정(시니어 원스톱). 초안의 `UR2-3` 주니어 배정은 사용자 지정이 아니어서 바꿨다.
- `UR2-1`은 크기 상한을 넘지만 사용자 여정이 하나라 쪼개지 않는다(Step 분리 최소화 원칙).
- 각 Step은 직전 PR 머지 뒤 `main`에서 `step/UR2-n` 브랜치를 새로 딴다(`AppShell.module.css`를 UR2-1·UR2-2가 함께 고침).
- 마지막 Step(`UR2-3`) PR에서 이 파일을 `완료/`로 옮기고 남은 범위를 계획에 연결한다.

---

## 4. 완료 기준 (기획·명세 단계)

- [x] 참고 이미지 6장(`01`~`06`) 전수 확인 및 실제 코드 `file:line` 대조
- [x] 인터랙티브 HTML 시안 작성
- [x] Q1~Q7 사용자 확정(2026-12-10, 전부 추천안) + 추가 지시(`LOGS` `UPLOAD` = NOTES 디자인)
- [x] 구현 명세(`UR2_구현명세.md`)·화면 계약 개정 4건·표준 사전 `S-32` 추가(`~/config` `d55505c`)
- [x] 사용자 명세 승인(§9 항목 포함) → 명세 PR #156 머지(2026-12-10)

---

## 5. 겪은 문제

- 요구사항 문서의 PRACTICE 그룹 이름 `심화 연습`은 실제 문구가 아니었다(`중급자 이상`). 명세 §0에 정정했다.
- 시안의 FEED 검색 사각 입력칸·`LOGS` 사각 `UPLOAD`처럼 요구사항에 없는 모양 변경이 섞여 있었다. `UPLOAD`는 사용자 지시로 NOTES 디자인, FEED 검색은 기존 유지(명세 §9-2).
- 검색 팝오버의 Esc·바깥 클릭 닫기는 표준 사전에 없어 MDN Popover API 원문을 확인해 `S-32`로 추가했다.
- (UR2-1) i18n 키 형식 검사(`I0-3`, 첫 마디 소문자만)로 `addSong.*`를 `upload.*`로 바꿨다. 숨긴 메뉴가 다른 화면 테스트의 `[role="menu"]`에 걸려 메뉴는 열릴 때만 렌더한다. FEED는 계정마다 화면을 다시 만들어 로그아웃 포커스 플래그를 모듈 수준에 뒀다. 상세 [결과/UR2-1 §2](결과/UR2-1.md#2-명세와-다른-점구현-중-결정).
- (UR2-1) 포트 3000에 2026-12-08부터 떠 있는 낡은 `node server.js`를 Playwright가 재사용해 `score-editor` 17건이 404로 실패했다. 새 포트 임시 설정으로 돌려 통과 확인. 전체 E2E 전에 확인한다.

---

## 6. 다음 세션 시작 지시

- **지금:** [PR #157](https://github.com/choise-hun/doloop/pull/157) CI·머지 대기(사용자).
- **그다음:** `UR2-1` PR #157 머지 뒤 `main` 동기화 → `step/UR2-2`(PLAYER 머리). 아래 멘트로 시작한다.

```text
UR2-2 PLAYER 머리 TRAILS 기조 개편(PLAYER 제목·설명·밑줄 탭·사각 URL 칸·곡 목록·곡 제목 행·세로 예산)을 시작해.
먼저 읽어: 개발산출물/인수인계_메모.md, 개발산출물/진행_UR2_UI개편.md, 개발산출물/결과/UR2-1.md, 개발산출물/명세/UR2_구현명세.md §4·§6.2·§7(UR2P)·§8, 개발산출물/명세/화면계약_내비_PLAYER.md §9.
git: UR2-1 PR이 머지된 뒤 main으로 전환해 git pull --ff-only, 새 브랜치 step/UR2-2. gh 계정은 choise-hun 그대로.
시작하기 전에 확인: 포트 3000에 낡은 node server.js가 떠 있는지(lsof -iTCP:3000) — 있으면 끄거나 다른 포트로 E2E, practice.spec.js의 세로 예산 단언(grep 436) 위치.
범위: PracticePage.tsx 머리(#playerHeader)·PracticePage.module.css, ScoreViewTabs.tsx/.module.css, AppShell.module.css .playerShell 상수, i18n practice.pageSub 3개, 테스트(명세 §6.2·§7 UR2P). FEED 탭·CORE/PRO·상단 내비는 건드리지 말 것. 서버·API 변경이 필요해 보이면 먼저 묻기.
끝나면: 로컬 앱 직접 조작·스크린샷, 결과/UR2-2.md(F1~F5·4폭 Q1~Q13·세로 예산 실측), 진행 파일 상태 칸, 인수인계 메모 갱신 후 커밋·push·main PR. UR2-3은 아직 시작하지 말 것.
```
