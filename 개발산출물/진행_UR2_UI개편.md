# 진행 — UR2 UI 개편 (통합 내비 · 전역 검색 · 업로드 · PLAYER · PRACTICE · FEED)

> **상태:** 기획·시안 초안 작성 완료, 사용자 Q1~Q7 확정 및 시안 승인 대기 (2026-12-10, 시니어 Gemini 임시운용)

- **목표:** 상단 내비게이션 우측 통합(프로필 팝오버·전역 검색·업로드 드롭다운) 및 PLAYER·PRACTICE·FEED 헤더/탭 디자인 일관성 완성.
- **근거 문서:**
  - [UR2_UI개편_요구사항정리.md](명세/UR2_UI개편_요구사항정리.md)
  - 참고 이미지 6장: `개발산출물/자료/UR2_UI개편_참고이미지/01~06*.png`
  - 인터랙티브 시안: [UR2_시안.html](명세/UR2_시안.html)
- **선행 조건:** 선행 UI 정리 PR(`UR-1~4` PR #152, `UR-5` `fix/settings-dedupe`) 머지 후 `main` 동기화 상태에서 구현 착수.

---

## 1. 설계 Pre-flight 5대 관문 (코드 대조 증거)

| 관문 | 점검 결과 (`file:line` 증거) |
| --- | --- |
| ① 격리·호환 | 앱 구분·사용자 소유권은 기존 `/api/v1` API(`apiClient.songs.list`, `apiClient.noteWorkspace.listNoteDocs`, `apiClient.community.searchFolders`, `apiClient.scores.upload`)를 그대로 재사용하므로 서버/DB 계약 및 `app_id = 'ulevelp'` 격리에 변경 없음. 레거시 `/api/*` 무관. |
| ② 동시성·트랜잭션 | 전역 검색 병렬 호출 시 `AbortController` + 요청 순번(`reqIdRef`) + `auth.getSessionGeneration()` 가드 필수(계정 전환·빠른 타이핑 시 지연 응답 폐기). `곡 추가` 모달의 `<dialog onCancel>`에 `if (e.target !== e.currentTarget) return;` 적용(파일 선택 취소 버블링 방어, `frontend-design.md` §2). 팝오버 외부 클릭·Esc·포커스 복귀(`S-03`) 필수. |
| ③ 전제 실재성 | 직접 열람 확인: `AppShell.tsx:148-175`(우측 `.navLinks` 톱니+`#navAuth`), `AppShell.module.css:107-118`(`.navPlayer` 주황·`▶`), `PageHeader.tsx:28-50`(TRAILS 기조 공통 헤더), `IconButton.tsx:9-42`(`ICONS` 맵, `DR-10` 단일 진입점), `PracticePage.tsx:2784-2921`(`ScoreViewTabs`·`#urlForm`·`pp-head`·`EditableTitle`·`#songCatBtn`·`#libBtn`), `HomePage.tsx:683-695`(#goUrl 사각 박스·`home.phYoutubeUrl`), `CommunityPage.tsx:139-230`(`#communityHeader`·`#communityOwnerEntry`·`#chipAll`·`#chipLog`), `GuidedPractice.tsx:222-238` 및 `practicePreferences.ts:46-49`(`groupKeys`), `LogPage.tsx:712-765`(TRAILS 밑줄 탭), `ProfilePage.tsx:113-199`(활동 이력·프로필), `ScoreViewTabs.tsx:17-58`. |
| ④ 작업 줄 충돌 | 활성 진행 파일은 `진행_CD_운영웹복구.md`뿐이며 프런트 코드 충돌 없음. 현재 브랜치 `fix/url-input-16px`에 요구사항 문서·참고 이미지 6장이 untracked 상태. |
| ⑤ 메뉴얼 게이트 | ① `IconButton.tsx` `ICONS` 맵 신규 아이콘 추가(`upload: SquarePlus`, `logout: LogOut`, `shield: Shield` 등) — 디자인 규칙 아이콘 대응표 동시 갱신 필요. ② 업로드 드롭다운 딥링크 계약(`log.html?action=share`, `notes.html?action=upload`). ③ 기존 E2E/레이아웃 셀렉터 영향(§3 Q7 표) 사전 확인. |

---

## 2. Q1~Q7 쟁점 및 추천안 (사용자 확정 대기)

| 번호 | 쟁점 | 추천안 | 대안 |
| --- | --- | --- | --- |
| Q1 | 비로그인 시 우측 상단 구성 | **안 A (추천):** `[⚙ 설정] [로그인]`만 노출 (§2.4 "우측 상단에 설정 + 로그인 버튼만"과 일치, 로그인 시 `[⊞ 업로드] [🔍 검색] [IC 프로필]`) | 안 B: 비로그인에서도 `[🔍 검색]` 노출 |
| Q2 | FEED 운영자(`#communityOwnerEntry`) 위치 | **안 A (추천):** 프로필 팝오버 안에 `운영자 관리` 항목 추가(owner 전용) → FEED 헤더 중복 톱니바퀴 완전 제거 | 안 B: FEED 헤더 `⋯` 메뉴 안으로 이동 |
| Q3 | 전역 검색 데이터 소스 & 모바일 배치 | **클라이언트 병렬 조회(추천):** 기존 API(`songs.list` + `noteWorkspace.listNoteDocs` + `community.searchFolders`) 병렬 호출 + 클라이언트 병합/정렬(백엔드 API 신설 불필요, `FEED`에서는 커뮤니티 최상단·그 외 내 곡 > 커뮤니티 > 노트북). 모바일(≤820px)은 상단 우측 `[⊞][🔍][IC]` 유지 + 풀폭 검색 시트 | 백엔드 통합 검색 API 신설 (서버 Step 추가 필요) |
| Q4 | 업로드 드롭다운 동작 상세 | ① `노트북 업로드` → `notes.html?action=upload`(업로드 모달 자동 오픈) ② `곡 추가` → `링크 \| TAB(악보)` 2탭 모달(YouTube URL 추가 / PDF 악보 업로드, 완료 시 `practice.html?v=...` 또는 `practice.html?view=score&score=...` 이동). (`연습 기록 공유`는 최상단 제외, FEED `모두` 최근 공유 `+` / `LOGS` `UPLOAD` 버튼으로 이동) | 각 페이지 단순 이동만(자동 오픈 없음) |
| Q5 | PRACTICE `CORE` / `PRO` 적용 범위 | **안 A (추천):** 상위 메인 카드 제목 + 하위 화면 헤더 모두 `CORE` / `PRO`로 통일 (ko/en/ja 전 로케일 동일 영문, 카드 아래 보조 설명으로 의미 전달) | 안 B: 하위 화면 헤더만 `CORE` / `PRO`, 상위 카드는 한글 유지 |
| Q6 | PLAYER 곡 선택 시(`videoId` 있음) 헤더 | **안 A (추천):** `PLAYER` 디스플레이 헤더 + `YOUTUBE \| SCORES` 밑줄 탭 유지, 그 아래 곡 제목(`EditableTitle`)·`분류` 행 배치 (일관성 최우선) | 안 B: 곡 선택 시 디스플레이 제목을 곡 제목으로 교체 (세로 16:9 영상 공간 절약) |
| Q7 | 기존 E2E·레이아웃 셀렉터 영향 | 명세 단계에서 영향 테스트 6개 파일(45건 참조)의 유지/갱신 계약을 1:1로 고정: `shell.spec.js`(6), `practice.spec.js`(13), `practice-lb2.spec.js`(15), `community.spec.js`(5), `profile.spec.js`(5), `score.spec.js`(1) | — |

---

## 3. Step 분할안 (골디락스 3 Step 고정)

| Step | 범위 | 담당 판정 | 주요 파일(예상) | 상태 | 결과 |
| --- | --- | --- | --- | --- | --- |
| `UR2-1` | 우측 상단 통합 내비(프로필 팝오버·전역 검색·업로드 드롭다운·`곡 추가` 모달) + 상단 `PLAYER` 검정 통일 | 시니어 직접 구현 (전역 상태·병렬 검색 경합·모달/팝오버 접근성·다중 페이지 진입 계약) | `AppShell.tsx/css`, `IconButton.tsx`, 신규 `GlobalSearchPopover`·`ProfilePopover`·`UploadMenu`·`AddSongModal`, `LogPage.tsx`, `NotesPage.tsx` | 대기 | — |
| `UR2-2` | PLAYER 상단 TRAILS 기조 개편(`PLAYER` 헤더·밑줄 탭·홈 사각 URL 입력칸·리스트 버튼 배치) | 시니어 직접 구현 (`PracticePage.tsx` 대형 파일·`playerShell` 높이 예산·E2E 28건 영향) | `PracticePage.tsx/css`, `ScoreViewTabs.tsx/css`, `AppShell.module.css`, `practice.spec.js`, `practice-lb2.spec.js` | 대기 | — |
| `UR2-3` | PRACTICE `CORE`/`PRO` 영어 통일 + FEED `모두\|LOGS` 밑줄 탭 전환 & 설정 중복 정리 | 주니어 구현 (격리된 2개 화면·i18n·레이아웃 갱신; 단 셀렉터 대조표 명세 제공) | `GuidedPractice.tsx`, `practicePreferences.ts`, `CommunityPage.tsx/css`, `i18n.mts`, `community.spec.js` | 대기 | — |

---

## 4. 완료 기준 (기획 단계)

- [x] 참고 이미지 6장(`01`~`06`) 전수 확인 및 실제 코드 `file:line` 대조
- [x] 인터랙티브 HTML 시안([UR2_시안.html](명세/UR2_시안.html)) 작성 (Q1~Q6 선택지·치수·다크 모드 포함)
- [x] 기획 진행 파일(`진행_UR2_UI개편.md`) 작성 및 3 Step 분할안 정리
- [ ] 사용자 시안 검토 및 Q1~Q7 최종 확정 (현재 대기 중)

---

## 5. 다음 세션 시작 지시

사용자 시안 검토 및 Q1~Q7 확정 후 아래 멘트로 **명세 및 계약 작성** 세션을 시작한다. (권장 Effort: **높음**)

```text
# 시니어 (Gemini 임시운용) - UR2 명세 및 계약 작성
AGENTS.md, GEMINI.md, 개발산출물/진행_UR2_UI개편.md, 개발산출물/명세/UR2_UI개편_요구사항정리.md, 개발산출물/명세/UR2_시안.html을 읽고 UR2 명세 및 계약 작성을 진행한다.
- 이번 세션 범위: 사용자가 확정한 Q1~Q7 결정을 진행 파일에 반영하고, UR2-1·UR2-2·UR2-3 상세 구현 명세(개발산출물/명세/UR2_구현명세.md) 및 화면 계약(기능 배치 표·상호작용 표·셀렉터 영향 표·테스트 표)을 전수 열거하여 작성
- 금지 범위: 제품 소스/테스트 구현 및 빌드·테스트 실행 금지 (명세·계약 문서만 작성)
- 완료 조건: UR2_구현명세.md 및 화면 계약 작성 완료 후 사용자 승인 대기
```
