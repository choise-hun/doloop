# UR2 구현 명세 — 통합 내비 · 전역 검색 · 업로드 · PLAYER · PRACTICE · FEED

> **상태:** 명세·계약 작성 완료, 사용자 승인 대기 (2026-12-10 · Mac · Claude 시니어)
> **기준:** `main` `e48916a2` (PR #155 머지 직후). 브랜치 `docs/ur2-spec`
> **근거:** [요구사항 정리](UR2_UI개편_요구사항정리.md) · [시안](UR2_시안.html) · 참고 이미지 `개발산출물/자료/UR2_UI개편_참고이미지/01~06` · [진행 파일](../진행_UR2_UI개편.md)
> **화면 계약(이 명세와 같은 차례에 개정):** [내비·PLAYER §9](화면계약_내비_PLAYER.md#9-ur2-개정-2026-12-10-사용자-확정-l0) · [FEED §7](화면계약_FEED.md#7-ur2-개정-2026-12-10-사용자-확정-l0) · [NOTES 워크스페이스 §6](화면계약_NOTES워크스페이스.md#6-ur2-개정--외부-진입-actionupload-2026-12-10) · [악기 연습실 §5](화면계약_악기연습실.md#5-ur2-문구-변경-2026-12-10)
> **문서 역할:** 이 문서는 Step별 구현 계약(파일·구조·치수·상태·경합 방어)과 **셀렉터 영향 표(§6)·테스트 표(§7)** 를 책임진다. 기능 배치 표·상호작용 표·핵심 과업은 위 화면 계약 개정 절이 원본이다.

---

## 0. 확정 결정 (L0)

| 번호 | 확정안 (2026-12-10 사용자 "전부 추천안") | 이 명세에 미치는 영향 |
| --- | --- | --- |
| Q1 | 비로그인 우측 상단 = `[⚙ 설정] [LOGIN]`(지금과 같음). 로그인 = `[⊞ 업로드] [🔍 검색] [이니셜 프로필]` | 비로그인 DOM은 바꾸지 않는다. 로그인 상태에서 톱니 링크를 없애고 3개 컨트롤을 둔다 |
| Q2 | FEED 운영자 관리(`#communityOwnerEntry`)는 **프로필 팝오버 안** owner 전용 항목으로 옮기고 FEED 헤더 톱니는 제거 | UR2-1에서 함께 옮긴다(옮길 곳과 지울 곳을 한 Step에 둔다) |
| Q3 | 전역 검색 = 기존 API 병렬 조회 + 클라이언트 병합. **백엔드 신설 없음.** FEED에서는 커뮤니티가 맨 위, 그 밖은 내 곡 > 커뮤니티 > 노트북. 모바일(≤820px)은 상단 우측 3개 유지 + 전체 폭 검색 패널 | API·DB·Kotlin 변경 0 |
| Q4 | `노트북 업로드` → `notes.html?action=upload`(업로드 대화상자 자동 열림). `곡 추가` → `링크 \| TAB (악보)` 2탭 모달, 완료 시 PLAYER 해당 곡/악보로 이동. `연습 기록 공유`는 최상단에서 제외하고 FEED `모두` `+` / `LOGS` `UPLOAD`로 | 새 URL 계약 1개(`?action=upload`) |
| Q5 | PRACTICE 상위 카드 제목 + 하위 화면 헤더 모두 `CORE` / `PRO`, ko·en·ja 같은 영문 | 문구만 바뀜(화면 계약 변경 없음) |
| Q6 | 곡을 연 상태에서도 `PLAYER` 디스플레이 헤더 + `YOUTUBE \| SCORES` 밑줄 탭 유지, 그 아래 곡 제목·분류 행 | 플레이어 세로 예산 상수 갱신(§4.6) |
| Q7 | 기존 테스트 셀렉터 영향을 명세에 1:1로 고정 | §6 표(전수), §7 새 테스트 |
| 추가 지시 | FEED `LOGS`의 `UPLOAD`는 시안의 사각 버튼이 아니라 **NOTES `UPLOAD` 버튼 디자인**(`.pillBtn` 채움 필)을 쓴다 | §5.3. 시안 `.feed-upload-btn`(사각)은 폐기 |

**정정:** 요구사항 문서의 PRACTICE 그룹 이름 `심화 연습`은 실제 문구가 아니다. 현재 ko 값은 `기본기 연습`(`guided.basics`) / `중급자 이상`(`guided.advanced`)이다(`frontend/src/lib/i18n/ko.mts:570-571`). 바꿀 대상은 이 두 키다.

---

## 1. Step 구성과 배정

| Step | 범위 | 담당 | 선행 | 예상 변경 |
| --- | --- | --- | --- | --- |
| `UR2-1` | 상단 우측 통합(프로필 메뉴·업로드 메뉴·전역 검색) + `곡 추가` 모달 + NOTES `?action=upload` + FEED 운영자 진입 이전 + 상단 `PLAYER` 검정 통일 | 시니어 직접 구현 | 이 명세 승인·PR 머지 | 제품 14~16파일, 테스트 6~8파일, 약 1,100줄 |
| `UR2-2` | PLAYER 머리 TRAILS 기조 개편(`PLAYER` 제목·설명·밑줄 탭·사각 URL 칸·곡 목록 버튼·곡 제목 행) + 세로 예산 | 시니어 직접 구현 | `UR2-1` PR 머지 → `main` 동기화 | 제품 5파일, 테스트 4파일, 약 400줄 |
| `UR2-3` | PRACTICE `CORE`/`PRO` + FEED `모두 \| LOGS` 밑줄 탭 + 공유 진입점 이전(`+`·`UPLOAD`) | 시니어 직접 구현 | `UR2-2` PR 머지 → `main` 동기화 | 제품 8파일(i18n 3 포함), 테스트 6파일, 약 300줄 |

- **배정:** 프로젝트 `CLAUDE.md`의 기본 배정(시니어 원스톱)을 따른다. 진행 파일 초안의 `UR2-3` 주니어 배정은 사용자 지정이 아니었으므로 시니어로 바꿨다. 사용자가 주니어를 지정하면 `UR2-3`만 넘긴다(이 명세 §5·§6·§7이 그대로 주니어 명세다).
- **크기:** `UR2-1`은 골디락스 상한(파일 7개·600~700줄)을 넘는다. 상단 우측 3개 컨트롤은 서로 하나만 열리는 한 묶음이고 사용자 여정이 하나이므로 쪼개지 않는다(사용자 원칙: Step 분리 최소화).
- **순서:** `AppShell.module.css`를 `UR2-1`(내비)과 `UR2-2`(플레이어 세로 예산)가 함께 고치므로 병렬로 열지 않는다. 각 Step은 직전 PR 머지 뒤 `main`에서 새 브랜치(`step/UR2-1` 등)를 딴다.
- **각 Step 공통 완료:** 구현 → 자체 diff 검토 → 검증(§8) → 로컬 앱 직접 조작·스크린샷(전역 규칙) → 결과 파일 `개발산출물/결과/UR2-n.md`(F1~F5 포함) → 진행 파일 갱신 → 커밋·push·`main` 대상 PR. CI 대기·머지는 사용자.

---

## 2. 공통 계약

### 2.1 바뀌지 않는 것

- 서버·DB·`/api/v1` 경로·응답 필드·상태 코드: **변경 없음.** 쓰는 API는 모두 기존 것이다.

| 용도 | 함수 (`frontend/src/lib/apiClient.ts`) | 비고 |
| --- | --- | --- |
| 전역 검색 · 내 곡 | `apiClient.songs.list()` (`:959`) | 전체 목록을 받아 클라이언트에서 거른다 |
| 전역 검색 · 노트북 | `apiClient.noteWorkspace.listNoteDocs(undefined, signal)` (`:1860`) | 전체 문서, 제목으로 거른다 |
| 전역 검색 · 커뮤니티 | `apiClient.community.searchFolders(q, null, signal)` (`:2310`) | 서버 검색. FEED 검색(`CommunityPage.tsx:341-349`)과 같은 250ms 지연 |
| 곡 추가 · 링크 | `apiClient.songs.create({ videoId })` (`:975`) | 서버가 같은 영상이면 기존 곡을 돌려준다(`SongService.kt:370-379`), 제목은 oEmbed로 채운다(`:382-387`) |
| 곡 추가 · TAB | `importScoreFile(file, signal, onPhase)` (`lib/score/scoreImport.ts:72`) | SCORES 카드와 같은 경로(업로드 → 페이지 나누기). 형식·크기 검사는 `validateScoreFile`(`:24`, 20MB, PDF·PNG·JPG·WEBP) |
| 로그아웃 | `auth.signOut()` (`lib/auth.ts:592`) | 설정 화면 `#btnLogout`(`SettingsPage.tsx:593-611`)과 같은 함수 |

### 2.2 새 URL 계약 (1개)

| URL | 받는 쪽 | 동작 |
| --- | --- | --- |
| `notes.html?action=upload` | `NotesPage.tsx` | 로그인·권한 확인이 끝나면(`authState.restored && activeUid && !permissionsPending`) `UPLOAD` 메뉴의 `파일 업로드`(`#noteUploadItem`)를 누른 것과 같은 동작(`openUploadItem('upload')`, 되돌아갈 포커스 = `#noteUploadBtn`)을 한 번 실행하고, `action`을 지운 URL로 `replace` 이동한다. 기존 `?url=` 처리(`NotesPage.tsx:266-272`)와 같은 모양. 로그인이 아니면 `action`만 지우고 아무것도 열지 않는다 |

- 검색 결과·곡 추가 완료 이동은 **이미 있는 URL**만 쓴다: `practice.html?v=<videoId>`(`lib/community.mts:74` 등), `practice.html?view=score&score=<id>`(`DocViewer.tsx:498`), `community.html#folder=<id>`(`CurationRows.tsx:20`), `note.html?doc=<id>`(`NoteCard.tsx:37`).
- FEED 공유 진입점의 이동 대상은 지금과 같은 `log.html`(`CommunityPage.tsx:29` `SHARE_HREF`)이다. 시안 주석의 `log.html?action=share`는 신설하지 않는다(§9-8).

### 2.3 새·변경 요소 ID (셀렉터 계약)

| ID | 요소 | Step | 비고 |
| --- | --- | --- | --- |
| `#navAuth` | 비로그인: `LOGIN` 링크(변경 없음) / 로그인: 프로필 메뉴 버튼(`<button>`로 바뀜) | UR2-1 | `data-nav-auth="1"`·`data-auth-state` 유지. `AppShell.tsx` 안에 `id="navAuth"`·`data-auth-state` 문자열 유지(`test/r0_core.test.js:146`) |
| `#navProfileMenu` | 프로필 메뉴 패널 | UR2-1 | 머리(아바타·이름·이메일) + `ul[role=menu]` |
| `#navMenuAccount` `#navMenuActivity` `#navMenuSettings` `#navMenuOps` | 메뉴 항목 링크 | UR2-1 | `#navMenuOps`는 `me.role === 'owner'`일 때만 |
| `#navMenuLogout` | 로그아웃 버튼 | UR2-1 | |
| `#navUploadBtn` `#navUploadMenu` | 업로드 버튼·메뉴 | UR2-1 | |
| `#navUploadNotebook` `#navUploadSong` | 메뉴 항목(링크 / 버튼) | UR2-1 | |
| `#navSearchBtn` `#globalSearch` `#globalSearchInput` `#globalSearchStatus` | 검색 버튼·패널·입력·상태 줄 | UR2-1 | 결과 묶음은 `[data-search-group="songs\|community\|notes"]` |
| `#addSongDialog` | 곡 추가 `<dialog>` | UR2-1 | 하위 `#addSongTabLink` `#addSongTabScore` `#addSongUrl` `#addSongFile` `#addSongDrop` `#addSongSubmit` `#addSongErr` |
| `#playerHeader` | PLAYER 머리(`PLAYER` 제목·설명·URL 칸·곡 목록·탭) | UR2-2 | `#urlForm`·`#urlInput`·`#libBtn`·`#playerViewTabs`·`#playerTab-video`·`#playerTab-score` ID 유지 |
| `#playerViewBar` | **없어짐** | UR2-2 | 회색 띠 제거. 탭 목록 `#playerViewTabs`로 대신 찾는다 |
| `#communityPostsShareBtn` | FEED `모두` 최근 공유 머리 `+` | UR2-3 | `community.shareCta` 이름 |
| `#communityLogsUpload` | FEED `LOGS` `UPLOAD` | UR2-3 | `#communityLogsShareCta` 대체 |
| `#communityShareCta` | **없어짐** | UR2-3 | |
| `#communityOwnerEntry` | **없어짐** | UR2-1 | |
| `#chipAll` `#chipLog` | 밑줄 탭으로 모양만 바뀜 | UR2-3 | ID·`role="tab"`·`aria-selected` 유지, `aria-pressed` 제거 |

### 2.4 i18n (ko 값 기준, en·ja 함께 추가)

| 키 | ko | en | ja | Step |
| --- | --- | --- | --- | --- |
| `nav.upload` | 업로드 | Upload | アップロード | 1 |
| `nav.search` | 검색 | Search | 検索 | 1 |
| `nav.accountMenu` | 계정 메뉴 ({who}) | Account menu ({who}) | アカウントメニュー（{who}） | 1 |
| `nav.menuAccount` | 계정 설정 | Account settings | アカウント設定 | 1 |
| `nav.menuActivity` | 커뮤니티 활동 이력 | Community activity | コミュニティ活動履歴 | 1 |
| `nav.menuOps` | 운영자 관리 | Admin tools | 運営者管理 | 1 |
| `nav.logoutFail` | 로그아웃하지 못했어요. 다시 시도해 주세요 | Couldn't sign out. Please try again. | ログアウトできませんでした。もう一度お試しください | 1 |
| `upload.notebook` | 노트북 업로드 | Upload to notebook | ノートブックにアップロード | 1 |
| `upload.addSong` | 곡 추가 (링크 · TAB) | Add song (link · TAB) | 曲を追加（リンク・TAB） | 1 |
| `addSong.title` | 곡 추가 | Add song | 曲を追加 | 1 |
| `addSong.tabLink` | 링크 | Link | リンク | 1 |
| `addSong.tabScore` | TAB (악보) | TAB (score) | TAB（楽譜） | 1 |
| `addSong.linkHint` | 추가하면 PLAYER에서 이 곡을 엽니다. | We'll open it in PLAYER after adding. | 追加するとPLAYERでこの曲を開きます。 | 1 |
| `addSong.scoreHint` | 올리면 PLAYER SCORES에서 이 악보를 엽니다. | We'll open it in PLAYER SCORES after uploading. | アップロードするとPLAYER SCORESでこの楽譜を開きます。 | 1 |
| `addSong.drop` | 악보 파일을 끌어다 놓거나 눌러서 고르세요 | Drop a score file here or click to choose | 楽譜ファイルをドロップするか、クリックして選択 | 1 |
| `addSong.submit` | 추가하고 열기 | Add and open | 追加して開く | 1 |
| `addSong.adding` | 추가하는 중… | Adding… | 追加中… | 1 |
| `addSong.errLink` | 유튜브 영상 링크 1개를 넣어 주세요 | Enter one YouTube video link | YouTube動画のリンクを1つ入力してください | 1 |
| `search.placeholder` | 내 곡, 노트북, 커뮤니티 검색 | Search my songs, notebooks, community | 自分の曲・ノートブック・コミュニティを検索 | 1 |
| `search.label` | 전역 검색 | Search everything | 全体検索 | 1 |
| `search.groupSongs` | 내 곡 | My songs | 自分の曲 | 1 |
| `search.groupCommunity` | 커뮤니티 | Community | コミュニティ | 1 |
| `search.groupNotes` | 노트북 | Notebooks | ノートブック | 1 |
| `search.idle` | 곡·노트북·커뮤니티를 한 번에 찾아요 | Find songs, notebooks and community at once | 曲・ノートブック・コミュニティをまとめて検索 | 1 |
| `search.loading` | 찾는 중… | Searching… | 検索中… | 1 |
| `search.count` | {n}건 찾음 | {n} results | {n}件 | 1 |
| `search.empty` | '{q}'에 맞는 결과가 없어요 | No results for '{q}' | 「{q}」に一致する結果はありません | 1 |
| `search.groupFail` | 불러오지 못했어요 | Couldn't load | 読み込めませんでした | 1 |
| `practice.pageSub` | 구간 반복·속도 조절·악보 연습 플레이어 | Loop, slow down and practice with scores | 区間リピート・速度調整・楽譜練習プレーヤー | 2 |
| `guided.basics` (값 변경) | CORE | CORE | CORE | 3 |
| `guided.advanced` (값 변경) | PRO | PRO | PRO | 3 |

- 재사용: `nav.settings`(설정), `settings.logoutBtn`(로그아웃), `home.phYoutubeUrl`(PLAYER URL 칸·곡 추가 링크 칸 placeholder, 요구 "홈과 같은 문구"), `home.ariaYoutubeUrl`, `score.tabs.locked`, `episode.retry`, `community.shareCta`, `practice.tabSongsList`.
- `nav.accountAria`(`계정 설정 ({who})`)는 로그인 트리거가 메뉴 버튼이 되므로 `nav.accountMenu`로 바꾸고, 다른 곳에서 안 쓰면 키를 지운다.
- 더 쓰지 않게 되는 키: `practice.urlSearchPlaceholder`(`+ 링크 추가`), `community.ownerManageBtn`(다른 사용처 확인 후 삭제). i18n 키 짝 검사(`npm test`)가 세 언어 동시 삭제를 확인한다.

### 2.5 아이콘 (`IconButton.tsx` `ICONS` + `frontend-design.md` 아이콘 대응표 동시 갱신, DR-10)

| 행동 이름 | `lucide-react` | 쓰는 곳 |
| --- | --- | --- |
| `upload` | `SquarePlus` | 상단 업로드 버튼(참고 06 둥근 사각 +) |
| `fileUpload` | `Upload` | 업로드 메뉴 `노트북 업로드` |
| `activity` | `Activity` | 프로필 메뉴 `커뮤니티 활동 이력`(기존 `navTrails`와 같은 그림, 이름만 추가) |
| `admin` | `Shield` | 프로필 메뉴 `운영자 관리` |
| `logout` | `LogOut` | 프로필 메뉴 `로그아웃` |

- 기존 재사용: `search`(검색), `settings`(설정), `music`(곡 추가), `add`(FEED `+`), `close`(대화상자 닫기), `songList`(곡 목록). `lucide-react` 1.85.0에 위 5개 이름이 있음을 확인했다(2026-12-10).

---

## 3. UR2-1 상세 — 상단 우측 통합 내비

### 3.1 상단 바 구조 (`AppShell.tsx`)

| 상태 | 우측(`.navLinks`) 순서 | 비고 |
| --- | --- | --- |
| 비로그인 | `a[href="settings.html"]`(톱니) · `#navAuth`(`LOGIN`, `AuthDialog` 열기) | **지금 DOM·동작 그대로**(Q1). embedded면 `target=_blank` 유지 |
| 로그인 | `#navUploadBtn` · `#navSearchBtn` · `#navAuth`(이니셜 원형) | 톱니 링크는 렌더하지 않는다(설정은 프로필 메뉴 안) |

- 새 부품(모두 `frontend/src/components/layout/`): `NavUploadMenu.tsx`, `GlobalSearch.tsx`, `NavProfileMenu.tsx`, 공용 스타일 `NavPopover.module.css`. `AddSongDialog.tsx`는 `frontend/src/components/songs/`(새 폴더). 순수 함수 `frontend/src/lib/globalSearch.mts`(정규화·거르기·정렬·묶음 순서, 단위 테스트 대상).
- **하나만 열림(`S-32`):** 세 팝오버의 열림 상태는 `AppShell`의 `openPanel: 'upload' | 'search' | 'profile' | null` 하나로 둔다. 하나를 열면 다른 것은 닫힌다. 페이지 이동(`pagehide`)·로그아웃·계정 전환 때 `null`.
- **치수(시안 L0):** 데스크톱(≥821px) 아이콘 버튼 36×36(상자·테두리 없음, hover·열림 `--surface2`), 아바타 원형 34×34(`1px var(--line)` 테두리, 열림·`aria-current` 때 `--ink` 테두리). ≤820px은 기존 `.navIconLink`처럼 누르는 자리 44×44(아바타 그림은 34 유지, 바깥 여백으로 44). 우측 간격 8px.
- **정렬 약속:** 세 컨트롤 모두 `data-align-group="navRow:center-y"`(기존 톱니·`#navAuth`와 같은 묶음).
- **폭 검사:** 821~960px 로그인 상태에서 우측이 약 +50px 늘어난다. 로고 66.56 + 5메뉴 + 우측 122px로 821px 한 줄 안에 든다(계산 약 510px). `DS3-N1` 18개 폭 × 로그인에서 한 줄·가로 넘침 0을 다시 확인한다(§6).
- **PLAYER 메뉴(요구 §2.2-1):** `.navPlayer`의 `color: var(--point-text)`와 `::before "▶"`를 지운다(`AppShell.module.css:107-118`). 클래스·`data-align-group="navRow:center-y@821"`는 남겨도 되고 지워도 된다(검사 묶음 유지가 목적이면 남긴다). 하단 탭 바 `.tabPlayer`는 요구 범위 밖이라 그대로 둔다.

### 3.2 프로필 메뉴 (`NavProfileMenu.tsx`, 참고 05)

- **트리거 `#navAuth`(로그인):** `<button type="button" aria-haspopup="menu" aria-expanded aria-controls="navProfileMenu" aria-label={nav.accountMenu({who: email||이니셜})}>`. 글자는 `auth.computeInitial(user, me)`(지금과 같음). 현재 화면이 `profile`·`settings`면 `aria-current="page"`.
- **패널 `#navProfileMenu`:** 폭 296px(≤820px은 `min(296px, 100vw - 16px)`), 트리거 오른쪽 끝에 맞춰 바로 아래 8px. `--surface` 바탕, `1px var(--line)`, `--radius-block`, `--card-shadow`.
  1. 머리(메뉴 밖, `aria-hidden` 아님): 아바타 44 원형 + 이름(15px 700) + 이메일(12px `--muted`). 이름 = `me.displayName` → `user_metadata.full_name|name` → 이메일 앞부분(`computeInitial`과 같은 순서), 이메일 = `me.email || user.email`. 둘 다 `textContent`로만 넣는다(XSS 회귀 `xss.spec.js`).
  2. `ul role="menu"` 항목(세로 텍스트 행, 행 전체가 누르는 자리, 평소 테두리·채움 없음, hover·포커스 행만 `--surface2` — `frontend-ux.md` §3-2):
     - `#navMenuAccount` `계정 설정` → `settings.html#account` (시안의 머리 아래 사각 CTA는 메뉴 행으로 통일한다 — 같은 패널에 사각 버튼과 텍스트 행을 섞지 않는다, `frontend-ux.md` §3-2 팝오버 세로 목록)
     - 구분선
     - `#navMenuActivity` `커뮤니티 활동 이력`(`activity`) → `profile.html`
     - `#navMenuSettings` `설정`(`settings`) → `settings.html`
     - `#navMenuOps` `운영자 관리`(`admin`) → `community.html#ops` — `me.role === 'owner'`일 때만
     - 구분선
     - `#navMenuLogout` `로그아웃`(`logout`, `--bad` 글자) — `<button role="menuitem">`
  - 이동 항목은 `<a role="menuitem" href>`(`S-05`). 같은 화면 해시 이동(`community.html#ops`를 FEED에서 누름)은 `hashchange`로 처리된다(`CommunityPage.tsx:120-127`).
- **로그아웃:** 누르면 버튼 비활성 + `aria-busy`. 성공 → 메뉴 닫힘, 상단은 비로그인 모양이 되고 포커스는 새 `#navAuth`(`LOGIN`)로. 실패 → 메뉴 유지, 메뉴 아래 `role="alert"` 한 줄 `nav.logoutFail`, 버튼 다시 활성(`S-14`·`S-16`). 되돌릴 수 있는 행동이라 확인 대화상자는 두지 않는다(`S-13`).

### 3.3 업로드 메뉴 (`NavUploadMenu.tsx`, 참고 06)

- **트리거 `#navUploadBtn`:** 아이콘 `upload`(`SquarePlus`), 이름·title `업로드`, `aria-haspopup="menu" aria-expanded aria-controls="navUploadMenu"`.
- **패널 `#navUploadMenu`:** 폭 216px, 트리거 바로 아래 오른쪽 끝 맞춤(뷰포트 밖이면 오른쪽 8px 안으로). 항목 2개(순서 고정):
  1. `#navUploadNotebook` `노트북 업로드`(`fileUpload`) — `<a role="menuitem" href="notes.html?action=upload">`
  2. `#navUploadSong` `곡 추가 (링크 · TAB)`(`music`) — `<button role="menuitem">` → 메뉴 닫고 `AddSongDialog` 열기(되돌아갈 포커스 = `#navUploadBtn`)

### 3.4 곡 추가 모달 (`AddSongDialog.tsx`)

- **형식:** 네이티브 `<dialog id="addSongDialog">` `showModal()`, 최대 폭 460px, `aria-labelledby` 제목 `곡 추가`, 머리 오른쪽 `DialogCloseButton`. 모바일(≤600px)은 기존 대화상자 시트 클래스(`noteStyles.sheet`와 같은 방식)로 하단 시트(`S-02`).
- **탭(`S-08`):** `#addSongTabLink` `링크` | `#addSongTabScore` `TAB (악보)` — TRAILS 밑줄 탭 값(§4.2와 같은 토큰), ←/→ 이동. 무료 계정(`me.limits.scores === false`)은 `TAB (악보)`에 `aria-disabled` + title `score.tabs.locked`, 눌러도 바뀌지 않는다(SCORES 탭 D10과 같음).
- **링크 탭:** `#addSongUrl` `type="url"`, 사각 입력칸(§4.4와 같은 모양, 폭 100%), placeholder `home.phYoutubeUrl`, 라벨은 `aria-label`(`home.ariaYoutubeUrl`) + 탭 이름. 아래 안내 1줄 `addSong.linkHint`.
  - 제출: `videoIdFrom(값)`이 없거나 재생목록·여러 링크(`isMultiYoutubeInput`, `playlistUrlFrom`)면 `#addSongErr`에 `addSong.errLink`, 입력 유지(`S-16`).
  - 맞으면 `songs.create({ videoId })` → 성공(새 곡이든 기존 곡이든) `practice.html?v=<videoId>`로 이동.
- **TAB 탭:** 숨긴 `#addSongFile`(`accept=SCORE_ACCEPT`) + `#addSongDrop`(누르면 파일 고르기, 끌어다 놓기 지원, `role="button"` 아님 — 안에 `<button>` `파일 선택`을 두고 영역은 드롭 대상). 고른 파일 이름을 드롭 영역 안 1줄로 보인다. 안내 1줄 `addSong.scoreHint`. 형식·크기 안내는 오류 때만 보인다(상시 안내 1줄 상한, `frontend-ux.md` §3-2).
  - 제출: `validateScoreFile` 실패면 기존 SCORES 오류 문구(`classifyScoreError` 대응 키) 표시. 통과면 `importScoreFile(file, signal, onPhase)` → 성공 `practice.html?view=score&score=<id>` 이동.
- **대표 행동:** 푸터 오른쪽 `#addSongSubmit` `추가하고 열기` 1개(`--fill1` 채움, `--radius-block`). 링크 탭은 입력이 비면, TAB 탭은 파일이 없으면 비활성.
- **상태:** 처리 중 = 제출 버튼 비활성 + 버튼 안 문구(링크: `addSong.adding`, TAB: SCORES 카드와 같은 `score.phase.uploading` / `score.phase.cutting`(`ScoreCard.tsx:809`)), 중복 제출 막기(`S-14`). 1초를 넘는 TAB 처리에는 진행 문구, 10초 이상 가능하므로 닫기 = 취소를 허용(`S-10`).
- **닫기:** X·Esc. 입력·선택 파일이 있고 처리 중이 아니면 바로 닫는다(되돌릴 데이터가 짧은 링크·다시 고를 수 있는 파일뿐이라 버림 확인은 두지 않는다 — `S-04`의 "입력을 잃게 하지 않는다"는 바깥 클릭 닫기 금지로 지킨다: **배경 클릭으로 닫지 않는다**). 처리 중 X·Esc = `AbortController.abort()` 후 닫힘. 이미 서버에 만들어진 악보는 남고 SCORES 목록에서 이어 나눌 수 있다(`cutExistingScore`).
- **`<dialog>` 하위 cancel 버블링 차단(`frontend-state.md` §7, `S-03`):** `onCancel`에 `if (e.target !== e.currentTarget) return;` — 파일 선택 창 취소가 모달을 닫지 않는다. 회귀 테스트 `UR2A-06`.
- **포커스:** 열면 링크 입력칸. 닫으면 `#navUploadBtn`.
- **경합:** 열 때 `auth.getSessionGeneration()`과 uid를 잡아 두고, 응답이 오면 둘이 같을 때만 이동한다. 언마운트 때 abort.
  - **링크 제출 취소:** `songs.create()`는 abort 신호를 받지 않으므로 열림 단위 요청 세대값(`linkGen`)을 둔다. 제출 때 +1 해 값을 잡고, 닫기(X·Esc)·언마운트 때 +1 해 무효화하며, 응답 뒤 세대값이 그대로일 때만 PLAYER로 이동한다. 닫은 뒤의 늦은 성공·실패는 이동도 오류 표시도 하지 않는다.
  - **TAB 재시도:** 올라간 뒤 마디 감지·저장만 실패해 `ImportError.score`가 오면 보관하고, 같은 파일로 다시 누를 때 `cutExistingScore`로 이어 처리한다(다시 올려 용량을 또 쓰지 않는다). 다른 파일을 고르면 버린다.

### 3.5 전역 검색 (`GlobalSearch.tsx` + `lib/globalSearch.mts`)

- **트리거 `#navSearchBtn`:** 아이콘 `search`, 이름·title `검색`, `aria-expanded aria-controls="globalSearch"`.
- **패널 `#globalSearch`:** `role="dialog"`(비모달) `aria-label={search.label}`.
  - ≥821px: 트리거 아래 오른쪽 끝 맞춤, 폭 420px(`max-width: calc(100vw - 48px)`), 최대 높이 `min(70dvh, 560px)` 안에서 결과만 세로 스크롤.
  - ≤820px: 상단 바 바로 아래 `position: fixed` 좌우 8px 전체 폭 패널, 최대 높이 = 뷰포트 − 상단 바 − 하단 탭 바(`--tabbar-real-height`) − 16px. 하단 탭 바를 가리지 않는다.
  - 내용: 입력 줄(돋보기 16px + `#globalSearchInput` `type="search"` 16px 글자 — iOS 확대 방지, 사각 40px `--radius-block`, `--cream` 바탕) → `#globalSearchStatus`(`role="status"`, 12px `--muted`) → 결과 묶음.
- **검색어:** 앞뒤 공백을 자른 1자 이상. 250ms 지연 뒤 조회(FEED 검색과 같음).
- **데이터 흐름:**
  1. 패널이 열린 뒤 첫 검색 때 `songs.list()`와 `listNoteDocs()`를 한 번 받아 **패널이 열려 있는 동안** 기억한다(닫으면 버림 → 다시 열면 최신).
  2. 커뮤니티는 검색어마다 `searchFolders(q)` 첫 쪽만. `communityEnabled()`가 꺼져 있으면 부르지 않고 묶음도 없다.
  3. 세 요청은 `Promise.allSettled`로 따로 끝난다. 한 묶음이 실패해도 다른 묶음은 보인다.
- **거르기·정렬(`globalSearch.mts`):** 비교 문자열은 `NFKC` + 소문자 + 공백 하나로. 내 곡 = 제목·아티스트에 검색어 포함, 노트북 = 문서 제목 포함. 묶음 안 순서: 제목이 검색어로 **시작**하는 것 먼저, 그다음 포함, 같으면 원래 목록 순서. 묶음당 **최대 5개**(§9-3).
- **묶음 순서(Q3):** `activeNav === 'community'`면 `community → songs → notes`, 그 밖은 `songs → community → notes`. 결과 0인 묶음은 숨긴다.
- **결과 행:** 모두 링크(`S-05`), 제목 1줄 말줄임 + 보조 1줄(12px `--muted`):
  - 내 곡 → `practice.html?v=<videoId>`, 보조 = 아티스트
  - 커뮤니티 → `community.html#folder=<folder.id>`, 보조 = `firstMatchedTrackTitle` 또는 폴더 소유자 이름
  - 노트북 → `note.html?doc=<id>`, 보조 = 문서 종류 라벨(`notes.ws.kind*` 키 재사용)
  - 묶음 제목: 12px mono 대문자 `--muted`, 묶음 사이 1px `--seam-hairline`.
- **상태 줄 `#globalSearchStatus`:** 빈 검색어 `search.idle` / 요청 중이고 1초를 넘으면 `search.loading`(`S-10`) / 끝나면 `search.count`(`S-15`) / 0건 `search.empty`. 묶음 실패는 그 묶음 자리에 `search.groupFail` + `다시 시도` 글자 버튼(그 묶음만 다시).
- **닫기(`S-32`):** Esc(포커스 → `#navSearchBtn`), 바깥 누름, 트리거 다시 누름, 결과 링크 이동. 다른 팝오버가 열리면 닫힘. 검색어는 패널을 닫으면 지운다.
- **포커스:** 열면 입력칸. Tab은 입력 → 결과 링크 순서(조합 상자 방향키 탐색은 이번 범위가 아니다 — 근거 없는 동작 추가 금지).
- **경합(`frontend-state.md` §1·§4):** 요청마다 `AbortController` + `reqSeqRef` 증가, 응답 반영 전에 `seq`·`uid`·`auth.getSessionGeneration()`이 모두 같은지 확인. 검색어가 바뀌면 이전 커뮤니티 요청을 abort. 로그아웃·계정 전환 때 기억한 목록·결과를 비운다.
- **비로그인:** 검색 버튼 자체가 없다(Q1).

### 3.6 NOTES `?action=upload` (`NotesPage.tsx`)

- §2.2 계약대로. 조건이 갖춰지기 전에는 기다리고(effect 의존성 `authState.restored`, `activeUid`, `permissionsPending`, `search`), 한 번 실행한 뒤 `navigate({ pathname, search: q(action 삭제), hash }, { replace: true })`. 새로고침·뒤로가기로 다시 열리지 않는다(`S-07`).
- 대화상자 닫힘 포커스는 `#noteUploadBtn`(`openUploadItem`이 `uploadTrigger.current`를 넘긴다).

### 3.7 FEED 운영자 진입 이전 (`CommunityPage.tsx`)

- `#communityOwnerEntry`와 비게 되는 `.headerActions`의 그 버튼을 지운다(공유 아이콘 `#communityShareCta`는 **UR2-3에서** 지운다 — 이 Step에서는 그대로).
- `#communityOpsBack`(운영 화면 ←)은 `switchTab('all')` 뒤 포커스를 `#navAuth`(프로필 메뉴 버튼 = 들어온 곳)로 옮긴다. `ownerEntry` ref는 지운다.
- `community.html#ops` 직접 진입·owner 판정(`CommunityPage.tsx:81-83`)은 그대로.

### 3.8 UR2-1 완료 기준

- §6 UR2-1 줄 전부 갱신·통과, §7 `UR2N-*`·`UR2S-*`·`UR2A-*`·`UR2U-*` 통과, `npm run build`·`npm test`·전체 `npm run test:e2e`·`LAYOUT_SHOTS=1 test/e2e/layout/shell.spec.js` 통과.
- 4폭(1280·768·390·360) + 다크에서 로그인 상단 바·세 패널 열림 스크린샷 Q1~Q13.
- 로컬 앱에서 직접: 업로드 → 곡 추가(링크) → PLAYER 열림 / 업로드 → 노트북 업로드 → 대화상자 열림 / 검색 → 결과 이동 / 프로필 → 설정 / 로그아웃. F1~F5는 화면 계약 [내비 §9.6](화면계약_내비_PLAYER.md#96-핵심-과업-흐름-점검-f1f5-대상) 과업으로.

---

## 4. UR2-2 상세 — PLAYER 머리

### 4.1 구조 (`PracticePage.tsx:2784-2918` 교체)

`<header id="playerHeader" className={styles.playerHead}>` 안의 자식 순서와 격자 자리(CSS grid `grid-template-areas`):

| 자식 | 내용 | ≥601px 자리 | ≤600px 자리 |
| --- | --- | --- | --- |
| `h1.page-title` | `PLAYER` (`nav.play`) | `title` (1행 1열) | `title` (1행 1열) |
| `p.page-sub` | `practice.pageSub` | `sub` (2행 1열) | `sub` (2행 전체) |
| `form#urlForm` | 사각 URL 칸(§4.4) | `url` (1행 2열, 세로 가운데) | `url` (3행 전체) |
| `#libBtn` | 곡 목록 아이콘 버튼(기존 그대로, 40px) | `list` (1행 3열) | `list` (1행 2열) |
| `ScoreViewTabs` | `YOUTUBE \| SCORES` 밑줄 탭(§4.2) | `tabs` (3행 전체) | `tabs` (4행 전체) |

- ≥601px: `grid-template-columns: minmax(0,1fr) auto auto; grid-template-areas: "title url list" "sub . ." "tabs tabs tabs"`, 열 간격 8px.
- ≤600px: `grid-template-columns: minmax(0,1fr) auto; grid-template-areas: "title list" "sub sub" "url url" "tabs tabs"`.
- 제목·설명 글자 값은 `PageHeader.module.css`와 같다(`clamp(24px, 5vw, 38px)` 900 / 14px `--muted`) — 주석으로 출처를 적는다. 기존 `PageHeader`는 격자 자리를 나눌 수 없어 쓰지 않는다.
- 정렬 약속: `#urlInput`·`#libBtn` = `data-align-group="playerHeadRow:center-y@601"`, 제목과 같은 줄.
- 기존 `<b id="songTitle">`의 빈 상태 문구(`연습 플레이어`)는 `PLAYER` 제목이 대신하므로 영상이 없을 때 렌더하지 않는다.

### 4.2 `YOUTUBE | SCORES` 탭 (`ScoreViewTabs.tsx`·`.module.css`)

- 회색 띠(`.wrap`의 `--surface2` 바탕·`--radius-block`·좌우 패딩)를 없애고 TRAILS 개요 줄(`LogPage.module.css` `.overview`·`.tab`)과 같은 모양으로: 줄 전체 폭 아래 1px `--seam-hairline`, 탭 사이 18px, 탭 = 본문 글꼴 14px 700, 최소 높이 40px, 평소 `--muted`, 선택 `--ink` + 아래 2px `--ink`, `:focus-visible` 2px `--fill1` 외곽선.
- `id="playerViewBar"` 래퍼와 `rightSlot` prop을 지운다(쓰는 곳이 PLAYER뿐). `#playerViewTabs`·`#playerTab-*`·방향키 이동·`scoresLocked` 동작은 그대로.
- 400px 이하 작은 글자 규칙(`@media (max-width:400px)`)은 TRAILS 값과 같아지므로 지운다.

### 4.3 곡 제목 행 (`header.pp-head`, Q6)

- 위치: `#playerHeader` 바로 아래(지금 `pp-head` 자리). 내용: 왼쪽 `EditableTitle`(보관함 곡) 또는 `<b id="songTitle">`(보관함에 없는 영상) + 그 아래 `#syncState`, 오른쪽 `#songCatBtn`(보관함 곡일 때만, 기존 팝오버 그대로).
- `#libBtn`은 이 행에서 빠져 `#playerHeader`로 간다.
- **보임 조건:** `videoId`가 있으면 항상. 영상이 없으면 `#syncState`에 글자가 있을 때만(주소를 잘못 넣었을 때 `practice.ytUrlReadFailed` 오류가 보여야 한다, `S-16`). 둘 다 아니면 `hidden`.
- 600px 이하 줄바꿈 규칙(`PracticePage.module.css:1129-1145`)은 `#libBtn`이 빠진 구성에 맞춰 다듬는다(분류 버튼만 오른쪽).

### 4.4 URL 칸 (`#urlForm` / `#urlInput`)

- **항상 렌더**(영상이 있어도 — 시안 Q6 안 A 화면 L0, §9-1). 동작(`handleUrlSubmit`·`handleUrlPaste`, 재생목록·Smart Paste·단일 영상 열기)은 그대로.
- 모양(요구 §2.2-4 "홈 UI 사각 박스, 문구·폰트 홈과 동일, 아이콘 제거" + 시안 치수):
  - `className="inpField"` + 모듈 클래스. 세로 **40px**, 가로 **300px**(≥601px) / 100%(≤600px), `--radius-block` 3px, `1px var(--seam-hairline)`, 바탕 `--paper`(홈 `#goUrl`과 같음), 그림자 없음(시안), 좌우 패딩 14px.
  - 글자 16px(홈과 같음, iOS 확대 방지 — `a859deb` 회귀 유지), placeholder `home.phYoutubeUrl`.
  - `type="text"` 유지(여러 링크 붙여넣기 — `practice-lb2.spec.js:76` 계약). `inputMode="url"`·`aria-label` 유지.
- `.urlPill`·`.urlPillInput` 규칙은 지운다. 서랍의 `#urlForm2`는 바꾸지 않는다.

### 4.5 다크·폭

- 다크는 토큰만 쓰므로 별도 값 없음. 1280·1150·961·768·600·390·360·320에서 머리가 가로로 넘치지 않는다(G 검사).

### 4.6 세로 예산 (`AppShell.module.css` `.playerShell`)

- 지금 상수 436px = 탭 띠 44 + 머리 메뉴·곡 제목·타임라인·재생 줄·여백 383 + 여유. 바뀐 머리는 `PLAYER` 제목(≈42) + 8 + 설명(≈20) + 8 + 탭 줄(41) ≈ 119px로 띠 44px보다 약 75px 크다(시안 "약 +76px").
- 상수를 **511px**로 바꾸고 주석의 내역을 새 구성으로 고친다. 구현 때 1280×800·1280×720에서 영상 아래 재생 줄이 첫 화면 안에 드는지 실측해 ±8px 안에서 확정하고 결과 파일에 적는다.

### 4.7 UR2-2 완료 기준

- §6 UR2-2 줄 갱신·통과, §7 `UR2P-*` 통과, `npm run build`·`npm test`·전체 E2E·`LAYOUT_SHOTS=1 test/e2e/layout/practice.spec.js test/e2e/layout/score.spec.js` 통과.
- 4폭 + 다크 × (영상 없음 / 보관함 곡 / 보관함에 없는 영상 / SCORES) 스크린샷 Q1~Q13. 로컬 앱에서 URL 붙여넣기 → 곡 열림 → 곡 재생 중 다른 URL 붙여넣기 → SCORES 전환을 직접 확인.

---

## 5. UR2-3 상세 — PRACTICE · FEED

### 5.1 PRACTICE `CORE` / `PRO`

- `guided.basics` → `CORE`, `guided.advanced` → `PRO`(ko·en·ja 세 파일 모두). 상위 카드 제목(`GuidedPractice.tsx:236`), 하위 화면 헤더(`:225`), 연습 설정 대화상자 묶음 제목(`GuidedSettingsDialog.tsx:137`)이 함께 바뀐다(Q5 안 A = 같은 이름은 어디서나 같게, `S-20`).
- 카드 아래 설명(`guided.basicsDescription`·`advancedDescription`)은 그대로 두어 뜻을 전한다.
- 디스플레이 글꼴은 `PageHeader`가 이미 적용한다. 코드 변경은 i18n 값뿐이다.

### 5.2 FEED `모두 | LOGS` 밑줄 탭

- `.chipRow`·`.chipBtn`(`CommunityPage.module.css:58-80`)을 TRAILS 개요 줄 탭 값(§4.2와 같음)으로 바꾼다: 줄 전체 폭 아래 1px `--seam-hairline`, 탭 사이 18px, 14px 700, 최소 40px, 선택 아래 2px `--ink`.
- `#chipAll`·`#chipLog` ID, `role="tablist"`/`role="tab"`, `aria-selected`, 해시 전환(`switchTab`)은 그대로. `aria-pressed`는 지운다(탭에 맞지 않는 속성). ←/→로 탭 이동 + 선택(roving `tabIndex`, `ScoreViewTabs`와 같은 방식, `S-08`).
- 헤더 `.header`의 아래 테두리(`1px var(--line)`)는 지운다 — 탭 줄의 1px 선이 구분선이다(TRAILS와 같음).
- 탭 글자 `LOGS`·`모두`는 그대로(i18n 변경 없음).
- 정렬 약속 `chips:center-y`는 `feedTabs:center-y,height`로 바꾼다.

### 5.3 공유 진입점 이전 (요구 §2.4-2 + 추가 지시)

| 기존 | 새 위치 | 모양 | 동작 |
| --- | --- | --- | --- |
| 헤더 `#communityShareCta`(공유 아이콘) | **삭제** | — | — |
| (없음) | `모두` 탭 최근 공유 섹션 `.postsHead` 오른쪽 끝 `#communityPostsShareBtn` | 상자 없는 아이콘 링크 40×40, 아이콘 `add`(`+`), 이름·title `community.shareCta` | `<a href={SHARE_HREF} onClick={onShareClick}>` — 공개 이름이 없으면 이름 대화상자(기존 가드 `openShareGate('navigate', trigger)`), 있으면 `log.html` 이동 |
| `LOGS` 탭 `#communityLogsShareCta` 글자 링크 | **`#communityLogsUpload`** — `LOGS` 내용 맨 위 줄 오른쪽 끝, 범위 칩(`전체 \| 내 기록`)과 같은 줄 | **NOTES `UPLOAD`와 같은 디자인:** `className="pillBtn"` + NOTES `.uploadControl .uploadPill`와 같은 값(최소 높이 48px, 17px 700, 좌우 `clamp(14px, 4vw, 24px)`, `--radius-pill`, `--ink` 채움·`--bg` 글자), 글자 `UPLOAD`(고정 영문, NOTES와 같음), `data-primary-cta="true"`, `aria-label`·title `community.shareCta` | `<a href={SHARE_HREF} onClick={onShareClick}>` — 위와 같은 가드 |

- 빈 상태의 `#communityEmptyShareCta`(`CommunityPage.tsx:249`)는 그대로(최근 공유 섹션이 숨겨질 때의 첫 행동, `S-18`).
- `LOGS` 같은 줄 배치: `EpisodeLogFeed`에 선택 prop `scopeEnd?: React.ReactNode`를 더해 범위 칩 줄(`EpisodeLogFeed.tsx:173-174` `.scopeRow`) 오른쪽 끝에 그린다(`justify-content: space-between`, 칩 묶음 왼쪽). 칩 줄이 없는 변형(`layout === 'row'`)에서는 무시한다.
- **필 규칙 확인:** `UPLOAD` 필의 이웃은 범위 선택 칩 묶음이다. 선택 칩 묶음은 행동 버튼 줄이 아니므로 "필과 사각 버튼 혼용 금지"(`frontend-design.md` §2, `frontend-ux.md` §3-4 필 4항)에 걸리지 않는다. 대표 채움 버튼은 `LOGS` 탭 안에서 `UPLOAD` 1개다. 근거 = 사용자 지시(L0, 2026-12-10)와 NOTES 선례.
- `.logsShareLink` 규칙은 지운다. `.headerActions`는 비면 렌더하지 않는다.
- 헤더에 남는 것: 제목 `FEED` + 설명 + 기존 FEED 검색(`#communitySearchSlot`·`#communitySearchToggle`, 변경 없음 — §9-2).

### 5.4 UR2-3 완료 기준

- §6 UR2-3 줄 갱신·통과, §7 `UR2C-*`·`UR2F-*` 통과, `npm run build`·`npm test`·전체 E2E·`LAYOUT_SHOTS=1 test/e2e/layout/community.spec.js test/e2e/layout/instrument-practice.spec.js` 통과.
- 4폭 + 다크 × (FEED 모두 / LOGS / 공개 이름 없음 / owner 운영 화면, PRACTICE 상위 / CORE / PRO) 스크린샷 Q1~Q13. ja 1280·390에서 `CORE`/`PRO` 카드 한 줄 확인.

---

## 6. 셀렉터 영향 표 (Q7 전수, 2026-12-10 `main` `e48916a2` 기준 grep)

판정: **유지**(그대로 통과해야 함) / **갱신**(단언을 새 계약으로 고침) / **삭제**(대상이 없어져 새 테스트로 대체). 줄 번호는 작성 시점 값이며 구현 때 다시 grep한다.

### 6.1 UR2-1

| 파일:줄 | 지금 셀렉터·단언 | 판정 | 새 단언 |
| --- | --- | --- | --- |
| `test/r0_core.test.js:146` | `AppShell.tsx` 소스에 `id="navAuth"`·`data-auth-state` | 유지 | 비로그인 링크가 `AppShell.tsx`에 남으므로 그대로 |
| `test/e2e/xss.spec.js:363-364` | 설정 화면 `#navAuth` 보임 | 유지 | 추가: 프로필 메뉴를 열어 이름·이메일이 글자로만 보이고 `__xss` 없음(`UR2N-08`) |
| `test/e2e/native-auth.spec.js:80,103` | `#navAuth` `data-auth-state` | 유지 | — |
| `test/e2e/native-auth.spec.js:88` | 비로그인 `#navAuth` 클릭 → 로그인 대화상자 | 유지 | — |
| `test/e2e/auth-email.spec.js:18,76` | 비로그인 `#navAuth` 클릭 → 대화상자·Esc 포커스 복귀 | 유지 | — |
| `test/e2e/auth-email.spec.js:94` | 로그인 뒤 `data-auth-state=signed-in` | 유지 | — |
| `test/e2e/layout/profile.spec.js:102-117` `PF1-01` | 로그인 `#navAuth` `href=profile.html` → 클릭 이동 | 갱신 | `#navAuth` 클릭 → `#navProfileMenu` 보임 → `#navMenuActivity` 클릭 → `profile.html`, `#navAuth[aria-current=page]`. `a[href="settings.html"]` 줄은 "상단 바에 톱니 링크 없음"(로그인)으로 |
| `test/e2e/layout/profile.spec.js:161-163,179-181,261` | 비로그인·embedded `#navAuth` href·target | 유지 | — |
| `test/e2e/layout/shell.spec.js:34` | `#navAuth` 보임 | 유지 | — |
| `test/e2e/layout/shell.spec.js:125-142` `DS2-N3` user 834 | 우측 `a[href="settings.html"]` 박스로 한 줄 판정 | 갱신 | user 상태는 `#navSearchBtn`·`#navUploadBtn`·`#navAuth` 박스로 한 줄 판정. guest 두 경우는 유지 |
| `test/e2e/layout/shell.spec.js:163-173` `DS3-N1` user × 18폭 | 같음 | 갱신 | 같음(user만), guest 18폭 유지 |
| `test/e2e/layout/shell.spec.js:189-205` `DS3-N3` (guest) | 톱니 이름·터치 44 | 유지 | 추가 `UR2N-03`: user 390·768에서 세 컨트롤 44×44·세로 가운데 ±1px |
| `test/e2e/ops.spec.js:304-313` | user·creator에 `#communityOwnerEntry` 0개 | 갱신 | `#communityOwnerEntry` 0개 유지 + 프로필 메뉴에 `#navMenuOps` 0개 |
| `test/e2e/ops.spec.js:365-372` | `#communityOwnerEntry` 이름 `큐레이션 관리`·제목 줄 정렬·클릭 → `#ops` | 갱신 | `#navAuth` → `#navMenuOps`(이름 `운영자 관리`) 클릭 → URL `#ops`, `#communityOpsPane` 보임. 제목 줄 정렬 단언 삭제. `#communityOpsBack` → 포커스 `#navAuth`(`UR2N-06`) |
| `test/e2e/layout/community.spec.js:296-306` `communityOwner` ready | `#communityOwnerEntry` 클릭 → 운영 화면 | 갱신 | `page.goto('/community.html#ops')` 직접 진입으로 준비 |
| `AppShell.module.css` `.navPlayer` 관련 단언 | (grep 결과 테스트 참조 0건) | — | 추가 `UR2N-01`: `PLAYER` 메뉴 글자색 = 다른 메뉴와 같은 `--ink`, `::before` 내용 없음 |

### 6.2 UR2-2

| 파일:줄 | 지금 셀렉터·단언 | 판정 | 새 단언 |
| --- | --- | --- | --- |
| `test/e2e/score-practice.spec.js:75-84` | `#playerViewBar` 안 `#urlInput`, 반경 9999px, 열기 버튼 0, 영상 연 뒤 `#urlInput` 0개 | 갱신 | `#playerHeader #urlInput` 보임, 반경 3px, 높이 40px, 글자 16px, `#urlForm button` 0개, 영상 연 뒤에도 `#urlInput` 보임(§4.4) |
| `test/e2e/layout/score.spec.js:121` | ready: `#urlInput` 보임 | 유지 | — |
| `test/e2e/layout/practice.spec.js:439-460` `DS23` 머리 측정 | `header.pp-head` 박스·자식 정렬 | 갱신 | 머리 측정 대상을 `#playerHeader`(제목 줄)로, `pp-head`는 곡 제목 행 기준 값으로 다시 잰다. 기대값은 구현 때 실측해 고정하고 결과 파일에 기록 |
| `test/e2e/layout/practice.spec.js:492-507` `DS23-P3` | `#urlForm` 열기 버튼 0, `pp-head` 주변 버튼 위계, 입력 16px, 서랍 제출 3px | 갱신 | 입력 반경 `9999px` 기대 → `3px`, 16px 유지, `#urlForm2` 단언 유지. `pp-head` 부모 범위 버튼 세기는 `#playerHeader` 기준으로 |
| `test/e2e/layout/practice.spec.js:1204-1235` `UXN` 입력 | 탭 줄 필 32px, 서랍 44px, 스크린샷 | 갱신 | `#urlInput` 높이 40px(필 32px 기대 삭제), 서랍 44px 유지 |
| `test/e2e/layout/practice.spec.js:1246` | `.pp-head a` 0개 | 유지 | — |
| `test/e2e/layout/practice-lb2.spec.js:52-186,306-307` | `#urlInput` 붙여넣기·Enter·`type=text`·값 비움 | 유지 | 칸이 탭 줄에서 머리로 옮겨도 ID·동작 동일 |
| `test/e2e/community.spec.js:251-432` `CM-8` 계열 5건 | `#urlInput` fill·Enter(재생목록) | 유지 | — |
| 플레이어 첫 화면 높이 단언(`practice.spec.js` `playerShell` 관련, 구현 때 grep `436`) | 세로 예산 | 갱신 | 상수 511 기준 실측값 |

### 6.3 UR2-3

| 파일:줄 | 지금 셀렉터·단언 | 판정 | 새 단언 |
| --- | --- | --- | --- |
| `test/e2e/instrument-practice.spec.js:22-23` | 버튼 이름 `/기본기 연습/`·`/중급자 이상/` | 갱신 | `/^CORE\b/`·`/^PRO\b/` (다른 버튼의 `PRO…` 글자와 겹치지 않게 앞 고정) |
| `test/e2e/progression-play.spec.js:46` | `/기본기 연습/` 보임 | 갱신 | `/^CORE\b/` |
| `test/e2e/layout/instrument-practice.spec.js:17-18` | 같음 | 갱신 | 같음 |
| `test/e2e/layout/community.spec.js:177-183` | `#chipAll`·`#chipLog` 보임, `#chipAll` 반경 9999px | 갱신 | 보임 유지, 반경 대신 선택 탭 `border-bottom-width: 2px`·`border-bottom-color` = `--ink` 계산값, 비선택 투명 |
| `test/e2e/cm-ui.spec.js:132,992-1003` | `#chipLog` 클릭·`aria-selected`·글자 `LOGS` | 유지 | — |
| `test/e2e/community.spec.js:663-676` `CMR2-1` | 헤더 `#communityShareCta` 이름·보임(390), `#communityLogsShareCta` href, 헤더 클릭 → `log.html` | 갱신 | `#communityHeader` 안 공유 아이콘 0개. `#communityPostsShareBtn` 이름 `내 연습 공유하기`·`href=log.html`, 390에서 보임, 클릭 → `log.html`. `#chipLog` → `#communityLogsUpload` 글자 `UPLOAD`·`href=log.html`·`.pillBtn` |
| `test/e2e/community.spec.js:691,726` (guest) | `#communityShareCta` 0개 | 갱신 | `#communityShareCta, #communityPostsShareBtn, #communityLogsUpload` 0개 |
| `test/e2e/community.spec.js:806-812` | 공개 이름 없음: `#communityShareCta` 클릭 → 이름 대화상자, URL 유지 | 갱신 | `#communityPostsShareBtn` 클릭으로 같은 단언 |
| `test/e2e/community.spec.js:851-860` | `#communityShareCta` 클릭 → 이름 저장 → 이동 | 갱신 | `#chipLog` → `#communityLogsUpload` 클릭으로 같은 흐름(두 진입점 모두 가드를 탄다는 확인) |
| `test/e2e/community.spec.js:730,1109,1946-1948,2386,2403` | `#chipAll`·`#chipLog`·`#communityEmptyShareCta` | 유지 | — |
| `test/e2e/layout/community.spec.js` `communityHead:center-y` 묶음(`community.spec.js` 1건 포함) | 헤더 정렬 묶음 | 갱신 | 공유·운영 버튼이 빠져 묶음 구성원 = 제목·검색 토글. 구성원 2개 미만이 되는 폭은 검사기가 건너뜀을 확인 |

---

## 7. 새 테스트 표

`test/e2e/global-nav.spec.js`(새, UR2-1), `test/global_search.test.js`(새, 단위), 기존 파일 보강. 모의 데이터는 `test/e2e/helpers`의 `mockApp`·`STATES`를 쓴다.

| ID | Step | 파일 | 시나리오 | 기대 |
| --- | --- | --- | --- | --- |
| `UR2N-01` | 1 | `layout/shell.spec.js` | 1280 user/guest `practice.html` | `PLAYER` 메뉴 글자색 = `TRAILS` 글자색, `::before` content `none` |
| `UR2N-02` | 1 | `global-nav.spec.js` | user 1280 상단 우측 | 순서 `#navUploadBtn` → `#navSearchBtn` → `#navAuth`, 상단 바에 `a[href="settings.html"]` 0개, 각 이름(`업로드`·`검색`·`계정 메뉴…`) |
| `UR2N-03` | 1 | `layout/shell.spec.js` | user 390·768 | 세 컨트롤 44×44 이상, 세로 중심 차 ≤1px, 한 줄 |
| `UR2N-04` | 1 | `global-nav.spec.js` | `#navAuth` 클릭 → 방향키 → Esc | 메뉴 열림·`aria-expanded=true`, 첫 항목 포커스, ↓로 다음 항목, Esc로 닫힘·포커스 `#navAuth` |
| `UR2N-05` | 1 | `global-nav.spec.js` | 메뉴 항목 href | 계정 설정 `settings.html#account`, 활동 이력 `profile.html`, 설정 `settings.html`; user `#navMenuOps` 0개, owner 1개 `community.html#ops` |
| `UR2N-06` | 1 | `ops.spec.js` | owner: 메뉴 → 운영자 관리 → ← | `#communityOpsPane` 보임 → ← 뒤 `모두` 탭, 포커스 `#navAuth` |
| `UR2N-07` | 1 | `global-nav.spec.js` | 로그아웃 성공 / 실패(모의 `signOut` 오류) | 성공: 상단 `LOGIN`·`data-auth-state=signed-out`, 포커스 `#navAuth`. 실패: 메뉴 유지·`role=alert` 문구·버튼 다시 활성 |
| `UR2N-08` | 1 | `xss.spec.js` | XSS 이름·이메일로 프로필 메뉴 열기 | 글자 그대로 표시, `__xss` 미설정, CSP 위반 0 |
| `UR2N-09` | 1 | `global-nav.spec.js` | 업로드 열기 → 검색 열기 → 프로필 열기 | 언제나 패널 1개만 보임(`S-32`), 바깥 클릭으로 모두 닫힘 |
| `UR2N-10` | 1 | `layout/shell.spec.js` | user 1280·768·390·360 + 다크, 세 패널 각각 열림 | 패널이 뷰포트 안(가로 넘침 0), 768×600 낮은 창에서 검색 패널 결과 스크롤·하단 탭 바 안 가림 |
| `UR2S-01` | 1 | `global_search.test.js` | 정규화·포함·시작 우선·5개 상한 | `ＡＵＴＵＭＮ`(전각)과 `autumn` 일치, 시작 일치가 앞, 6개 중 5개 |
| `UR2S-02` | 1 | `global_search.test.js` | 묶음 순서 | `community` 화면 `[community, songs, notes]`, 그 밖 `[songs, community, notes]`, 0건 묶음 제외 |
| `UR2S-03` | 1 | `global-nav.spec.js` | 검색어 입력 → 결과 | 세 묶음 제목·행 링크 href(`practice.html?v=`·`community.html#folder=`·`note.html?doc=`), `#globalSearchStatus` `n건 찾음` |
| `UR2S-04` | 1 | `global-nav.spec.js` | FEED에서 검색 | 첫 묶음 = 커뮤니티 |
| `UR2S-05` | 1 | `global-nav.spec.js` | 빠른 타이핑 `a`→`au`→`aut`, 첫 응답 지연 | 화면에 `aut` 결과만, 이전 커뮤니티 요청 abort됨 |
| `UR2S-06` | 1 | `global-nav.spec.js` | 커뮤니티 500 | 커뮤니티 자리 `불러오지 못했어요`+`다시 시도`, 내 곡·노트북 결과는 보임, 다시 시도 성공 시 채워짐 |
| `UR2S-07` | 1 | `global-nav.spec.js` | 결과 0건 / 빈 검색어 | `'q'에 맞는 결과가 없어요` / 안내 문구 |
| `UR2S-08` | 1 | `global-nav.spec.js` | Esc / 바깥 클릭 / 다시 열기 | 닫힘·포커스 `#navSearchBtn`, 다시 열면 빈 검색어·목록 재요청 |
| `UR2S-09` | 1 | `global-nav.spec.js` | 검색 중 로그아웃(세션 세대 변경) | 늦게 온 응답이 그려지지 않음 |
| `UR2A-01` | 1 | `global-nav.spec.js` | 업로드 → 곡 추가 → 링크 제출 | `POST /api/v1/songs` 1회(`videoId`), `practice.html?v=<id>` 이동 |
| `UR2A-02` | 1 | `global-nav.spec.js` | 잘못된 링크·재생목록·여러 링크 | `#addSongErr` 문구, 입력 유지, POST 0 |
| `UR2A-03` | 1 | `global-nav.spec.js` | 느린 POST에 제출 두 번 | POST 1회, 버튼 비활성 |
| `UR2A-04` | 1 | `global-nav.spec.js` | POST 실패(한도 초과 오류) | 모달 유지, 서버 문구 표시, 입력 유지 |
| `UR2A-05` | 1 | `global-nav.spec.js` | TAB 탭 PDF 올리기(모의 업로드) | 진행 문구 → `practice.html?view=score&score=<id>` 이동. 무료 계정은 TAB 탭 `aria-disabled`·전환 안 됨 |
| `UR2A-06` | 1 | `global-nav.spec.js` | 모달 안 `#addSongFile`에서 `cancel`(bubbles) 디스패치 | 모달 열림 유지, 링크 입력값 보존(`frontend-state.md` §7) |
| `UR2A-07` | 1 | `global-nav.spec.js` | Esc·X·배경 클릭 | Esc·X 닫힘 + 포커스 `#navUploadBtn`, 배경 클릭은 닫히지 않음 |
| `UR2U-01` | 1 | `notes` 기존 spec 또는 `global-nav.spec.js` | user `notes.html?action=upload` | 업로드 대화상자 열림, URL에서 `action` 사라짐, 새로고침 시 다시 안 열림, 닫으면 포커스 `#noteUploadBtn` |
| `UR2U-02` | 1 | 같음 | guest `notes.html?action=upload` | 대화상자 없음, `action` 제거 |
| `UR2P-01` | 2 | `layout/practice.spec.js` | 영상 없음 1280 | `#playerHeader` 제목 `PLAYER`·설명 보임, `#urlInput`·`#libBtn`이 제목 줄과 세로 가운데 ±1px, 탭 줄 아래 1px 선, 회색 띠 없음 |
| `UR2P-02` | 2 | `layout/practice.spec.js` | 390·360 | 1행 제목+곡 목록, 3행 URL 칸 100% 폭, 가로 넘침 0 |
| `UR2P-03` | 2 | `score-practice.spec.js` | 영상 연 상태 | `#urlInput` 보임, 곡 제목 행 `#songTitle`/`EditableTitle`·`#songCatBtn` 보임, `#libBtn`은 `#playerHeader` 안 |
| `UR2P-04` | 2 | `layout/practice.spec.js` | 영상 없음 + 잘못된 URL Enter | `#syncState` 오류 보임(곡 제목 행이 그때만 나타남) |
| `UR2P-05` | 2 | `layout/practice.spec.js` | SCORES 탭 + 방향키 | 탭 전환·`view=score` URL·무료 잠금 동작 유지 |
| `UR2P-06` | 2 | `layout/practice.spec.js` | 1280×800 보관함 곡 | 재생 줄 아랫선 ≤ 뷰포트 높이(세로 예산) |
| `UR2C-01` | 3 | `layout/instrument-practice.spec.js` | ko·en·ja 상위 카드·하위 헤더 | 카드 제목 `CORE`/`PRO`, 하위 헤더 `CORE`/`PRO`, 설명 줄은 로케일 문구 |
| `UR2F-01` | 3 | `layout/community.spec.js` | 탭 모양·키보드 | 선택 탭 아래 2px `--ink`, ←/→로 `모두`↔`LOGS` 전환·해시 변경 |
| `UR2F-02` | 3 | `community.spec.js` | `모두` 최근 공유 `+` | `.postsHead` 오른쪽 끝(제목과 세로 가운데 ±1px), href `log.html`, 공개 이름 없으면 이름 대화상자 |
| `UR2F-03` | 3 | `community.spec.js` | `LOGS` `UPLOAD` | 범위 칩과 같은 줄 오른쪽 끝, 계산 스타일이 NOTES `#noteUploadBtn`과 같음(반경 9999px·높이 48·글자 17px 700·바탕색), href `log.html` |
| `UR2F-04` | 3 | `layout/community.spec.js` | 1280·768·390·360 + 다크 | 헤더에 공유·톱니 없음, 가로 넘침 0, `UPLOAD` 한 줄 |

---

## 8. 검증 명령 (Step마다)

```bash
npm run build
npm test
npx playwright test test/e2e/global-nav.spec.js        # UR2-1
npm run test:e2e                                       # 전체 회귀
LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/<화면>.spec.js   # 4폭+다크 캡처 → Q1~Q13
```

- 화면별 `<화면>`: UR2-1 `shell`·`profile`·`community`(owner), UR2-2 `practice`·`score`, UR2-3 `community`·`instrument-practice`.
- 로컬 앱(dev 서버 또는 도커)을 Claude가 직접 열어 §3.8·§4.7·§5.4의 흐름을 조작하고 스크린샷을 결과 파일에 남긴다.
- i18n 세 언어 폭 검사(`i18n-lang.spec.js`)를 UR2-1·UR2-3에서 함께 본다(ja 메뉴·`CORE`/`PRO`).

---

## 9. 승인 때 함께 확인할 항목 (명세 중 정한 것, 추천안대로 적용 예정)

| # | 항목 | 이 명세의 처리 | 근거 |
| --- | --- | --- | --- |
| 1 | PLAYER URL 칸을 곡 재생 중에도 보일지 | **항상 보임**(지금은 영상이 없을 때만). 재생 중에도 다른 곡을 바로 열 수 있다 | 시안 Q6 안 A 화면(L0)이 곡 재생 상태에서 칸을 그림 |
| 2 | FEED 자체 검색칸 모양 | **지금 그대로**(필 검색칸·좁은 폭 토글). 시안의 사각 검색칸은 반영하지 않는다 | 요구사항에 FEED 검색 변경 없음. LOGS UPLOAD처럼 시안 작성 AI가 임의로 그린 것으로 판단 |
| 3 | 전역 검색 결과 수 | 묶음당 5개, "더 보기" 없음 | 팝오버는 빠른 이동용. 전체 목록은 각 화면(PLAYER 서랍·FEED 검색·NOTES)에 있다 |
| 4 | 곡 추가 · 링크 | 보관함에 추가한 뒤 PLAYER로 이동(이미 있으면 그 곡 열기) | 메뉴 이름이 "곡 추가". 서버 생성 API가 중복에 안전 |
| 5 | 운영자 메뉴 이름 | `운영자 관리`(지금 FEED 버튼은 `큐레이션 관리`) | 시안·Q2 문구 |
| 6 | `UR2-3` 담당 | 시니어 | 프로젝트 기본 배정(사용자 지정 없음) |
| 7 | 하단 탭 바 `PLAYER` 강조(진한 글자) | 그대로 | 요구는 상단 메뉴의 `▶`·주황만 |
| 8 | 공유 이동 URL | 지금과 같은 `log.html`(`?action=share` 신설 안 함) | 기존 공유 흐름과 같고 계약 추가가 없다 |
| 9 | 프로필 메뉴 `계정 설정` | 시안의 머리 아래 사각 버튼 대신 메뉴 첫 행 | 같은 패널의 세로 목록 통일(`frontend-ux.md` §3-2), 사각 버튼 1개만 튀는 것 방지 |
