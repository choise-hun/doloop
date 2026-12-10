# UR2 UI 개편 요구사항 및 참고 자료 정리

> **상태:** 요구사항·참고 자료 보존 완료 (구현 미착수, 2026-12-10).
> 이 문서는 사용자 지시에 따라 즉시 구현하지 않고 요구사항과 참고 스크린샷을 먼저 고정해 두기 위한 기준 자료다.
> 이후 시니어 세션에서 HTML 시안·상세 구현 명세(`UR2_구현명세.md` 등) 및 Step 분할을 작성할 때 이 문서와 저장된 이미지 6장을 전부 참조한다.

- **작성 기준 브랜치/커밋:** `fix/url-input-16px` (`a859deb`, UR-1~5 반영 상태)
- **참고 이미지 저장 폴더:** `개발산출물/자료/UR2_UI개편_참고이미지/`

---

## 1. 참고 이미지 목록 (전수 인덱스)

이후 명세·시안·구현 과정에서 각 이미지의 의도를 혼동하지 않도록 파일명과 용도를 1:1로 고정한다.

| 번호 | 저장 파일 | 내용 요약 | 연결 요구사항 |
| --- | --- | --- | --- |
| 01 | [01_player_현재상단.png](../자료/UR2_UI개편_참고이미지/01_player_현재상단.png) | 현재 PLAYER 상단 화면 (`▶ PLAYER` 주황색·아이콘, 회색 탭 띠 `YOUTUBE \| SCORES` + `+ 링크 추가` 필, 아래 `연습 플레이어` 제목 + `≡` 리스트 버튼) | §2.2 PLAYER |
| 02 | [02_practice_기본기연습_현재헤더.png](../자료/UR2_UI개편_참고이미지/02_practice_기본기연습_현재헤더.png) | 현재 PRACTICE 하위 화면 (`← 기본기 연습` 한글 헤더 + 우측 설정 아이콘) | §2.3 PRACTICE |
| 03 | [03_trails_헤더탭_기준.png](../자료/UR2_UI개편_참고이미지/03_trails_헤더탭_기준.png) | 현재 TRAILS 상단 화면 (디스플레이 제목 `TRAILS` + 아래 muted 설명 + 하단 밑줄 탭 `기록 \| 곡`) | §2.2 PLAYER, §2.4 FEED |
| 04 | [04_feed_헤더레이아웃_설정중복.png](../자료/UR2_UI개편_참고이미지/04_feed_헤더레이아웃_설정중복.png) | 현재 FEED 우측 상단 (내비 톱니바퀴+`IC` 아래 FEED 헤더 줄에 검색창 + 공유 + 톱니바퀴 중복 노출) | §2.2 PLAYER (레이아웃 참조), §2.4 FEED (설정 중복) |
| 05 | [05_google_프로필팝오버_레퍼런스.png](../자료/UR2_UI개편_참고이미지/05_google_프로필팝오버_레퍼런스.png) | Google 계정/프로필 클릭 시 아래로 뜨는 팝오버 카드 (상단 아바타·이름·이메일·계정 관리, 구분선 아래 활동·설정 목록, 하단 로그아웃) | §2.1 우측 상단 통합 내비 |
| 06 | [06_upload_버튼아이콘_레퍼런스.png](../자료/UR2_UI개편_참고이미지/06_upload_버튼아이콘_레퍼런스.png) | 인스타그램 글 작성 느낌의 둥근 사각형 `+` 업로드 아이콘 | §2.1 우측 상단 업로드 버튼 |

---

## 2. 항목별 요구사항 및 코드 현황

### 2.1 우측 상단 통합 내비게이션 (프로필 팝오버 · 전역 검색 · 업로드 버튼)

#### 사용자 요구 원문 정리
1. **설정 + 프로필 아이콘 통합 (프로필 하나로 통합):**
   - 현재 우측 상단의 `설정(톱니바퀴)`과 `프로필(IC)` 아이콘을 **프로필 아이콘 하나로 통합**한다.
   - 프로필 아이콘 클릭 시 **Google 계정 창처럼 드롭다운/팝오버가 뜨는 방식**으로 동작한다.
   - 팝오버 안에서 다음 메뉴를 제공한다:
     - 계정 설정
     - 커뮤니티 활동 이력
     - 설정
     - 로그아웃
   - 참고 이미지: [05_google_프로필팝오버_레퍼런스.png](../자료/UR2_UI개편_참고이미지/05_google_프로필팝오버_레퍼런스.png)
2. **전역 검색 아이콘 추가 (프로필 아이콘 왼쪽):**
   - 프로필 아이콘 왼쪽에 **검색(돋보기) 아이콘**을 추가한다 → 전역 검색 기능.
   - 검색 대상:
     - 내가 추가한 곡
     - 노트북
     - 커뮤니티 아티스트 또는 곡
   - 검색 결과 정렬 우선순위:
     - **커뮤니티(FEED) 페이지에서 사용할 때:** 커뮤니티 검색 결과가 최상단
     - **그 외 나머지 페이지에서 사용할 때:** 내 곡 > 커뮤니티 > 노트북 순
3. **업로드 버튼 추가 (검색 아이콘 왼쪽):**
   - 검색 아이콘 왼쪽에 인스타그램 글 작성 아이콘 느낌의 **"업로드" 버튼**을 추가한다.
   - 참고 이미지: [06_upload_버튼아이콘_레퍼런스.png](../자료/UR2_UI개편_참고이미지/06_upload_버튼아이콘_레퍼런스.png)
   - 클릭 시 아이콘 아래에 작은 드롭다운 창이 열리며, 다음 2개 항목을 제공한다 (`연습 기록 공유`는 최상단에서 제외하고 FEED 내부로 배치):
     1. `노트북 업로드`
     2. PLAYER에서 쓰이는 `곡 추가`
   - 각 버튼 클릭 시 동작:
     - `노트북 업로드`: 해당 페이지(`notes.html`)로 이동해서 업로드 버튼을 누른 것과 동일한 동작을 실행한다.
     - `곡 추가`: **링크 | TAB(악보)**을 추가할 수 있는 모달 창을 팝업하고, 추가 완료 후 **PLAYER에서 해당 곡 또는 TAB(악보)을 열었을 때의 화면**으로 이동한다.

#### 현재 코드 현황 (`file:line`)
- `frontend/src/components/layout/AppShell.tsx:148-175`: 우측 `.navLinks`에 `settings.html` 링크(톱니바퀴 아이콘)와 `#navAuth`(`profile.html` 또는 `settings.html#account` / 비로그인 시 `AuthDialog`)가 분리 배치되어 있다.
- 전역 검색 UI 및 우측 상단 업로드 드롭다운은 현재 존재하지 않는다.

---

### 2.2 PLAYER

#### 사용자 요구 원문 정리
1. **상단 메뉴 아이콘과 주황색 제거:**
   - 상단 내비게이션의 `▶ PLAYER`에서 `▶` 아이콘과 주황색 강조를 제거하고, 다른 메뉴들과 동일하게 **검정 글자**로 통일한다.
2. **PLAYER 상단 구조를 TRAILS 방식으로 변경:**
   - 현재의 회색 탭 띠(`YOUTUBE | SCORES` + `+ 링크 추가` 필) + 아래 `연습 플레이어` 헤더 구조를 변경한다.
   - **TRAILS 방식(`PLAYER` 디스플레이 헤더 + 설명, 그 아래에 `YOUTUBE | SCORES` 탭 구조)**으로 통일한다.
   - 참고 이미지: [01_player_현재상단.png](../자료/UR2_UI개편_참고이미지/01_player_현재상단.png) → [03_trails_헤더탭_기준.png](../자료/UR2_UI개편_참고이미지/03_trails_헤더탭_기준.png)
3. **링크 입력칸 + 리스트 버튼 배치:**
   - 링크 입력칸과 리스트(`≡`) 버튼의 배치는 **FEED 페이지 헤더 줄 레이아웃**을 참조한다.
   - 참고 이미지: [04_feed_헤더레이아웃_설정중복.png](../자료/UR2_UI개편_참고이미지/04_feed_헤더레이아웃_설정중복.png)
4. **링크 입력칸 디자인 변경:**
   - 현재의 필 모양 `+ 링크 추가` 입력칸을 **홈(HOME) UI의 사각 박스**로 변경한다.
   - 문구(`placeholder`)와 폰트도 홈 UI와 동일하게 맞추고, 아이콘은 제거한다.

#### 현재 코드 현황 (`file:line`)
- `frontend/src/components/layout/AppShell.module.css:107-118`: `.navPlayer`에 `color: var(--point-text)`와 `.navPlayer::before { content: "▶"; }`가 정의되어 있다.
- `frontend/src/pages/PracticePage.tsx:2784-2835`: `<ScoreViewTabs>`의 `rightSlot`에 `#urlForm` / `#urlInput` (`placeholder={t('practice.urlSearchPlaceholder')}`)이 필 모양(`.urlPill`)으로 들어가 있고, 그 아래 `<header className="pp-head">`에 곡 제목/리스트 버튼이 별도 줄로 배치되어 있다.
- `frontend/src/pages/HomePage.tsx:683-695`: 홈 URL 입력칸은 `#goUrl` (`className="inpField ${styles.goUrl}"`, `placeholder={t('home.phYoutubeUrl')}`)로 사각 박스 형태다.
- `frontend/src/pages/CommunityPage.tsx:140-170`: FEED 헤더 줄에 제목·설명과 함께 검색 슬롯(`#communitySearchSlot`) 및 우측 액션 아이콘들이 배치된 레이아웃을 참조한다.

---

### 2.3 PRACTICE

#### 사용자 요구 원문 정리
1. **하위 화면 헤더 영어 통일 (`CORE`, `PRO`):**
   - PRACTICE에서 각 탭(`기본기 연습`, `심화 연습`)을 클릭했을 때 하위 화면 헤더가 갑자기 한글(`← 기본기 연습`)로 바뀌어 디자인 이질감이 느껴진다.
   - 각각을 영어로 변경한다 → **`CORE`**, **`PRO`**.
   - 참고 이미지: [02_practice_기본기연습_현재헤더.png](../자료/UR2_UI개편_참고이미지/02_practice_기본기연습_현재헤더.png)

#### 현재 코드 현황 (`file:line`)
- `frontend/src/components/chords/GuidedPractice.tsx:222-231`: 상위 화면은 `PageHeader title={t('nav.practice')}`(`PRACTICE`)를 쓰고, 그룹 진입 후 하위 화면은 `PageHeader back={...} title={groupName(group)}`을 쓴다.
- `frontend/src/components/chords/practicePreferences.ts:6,46-49`: `Group = 'basics' | 'advanced'`, `groupKeys = { basics: 'guided.basics', advanced: 'guided.advanced' }`로 현재 한국어 로케일에서 `기본기 연습` / `심화 연습`이 표시된다.

---

### 2.4 FEED

#### 사용자 요구 원문 정리
1. **`모두 | LOGS` 필 버튼을 TRAILS 탭 톤으로 변경:**
   - 현재 알약(필) 모양의 `모두 | LOGS` 버튼을 **TRAILS의 밑줄 탭 톤**에 맞춰 탭으로 변경한다.
   - 참고 이미지: [03_trails_헤더탭_기준.png](../자료/UR2_UI개편_참고이미지/03_trails_헤더탭_기준.png)
2. **설정·공유 버튼 중복 정리 및 FEED 내부 공유 진입점 배치:**
   - 현재 FEED 화면에서 상단 내비의 설정(톱니바퀴)과 FEED 헤더 줄의 설정(톱니바퀴, 운영자 관리 진입)이 시각적으로 중복되어 보인다.
   - 사용자 방향: **"우측 상단에 설정 + 로그인 버튼만 두고"** (비로그인 상태 포함 상단 우측 정리 및 FEED 내부 중복 설정 아이콘 정리 방향).
   - FEED 헤더의 기존 공유 아이콘(`#communityShareCta`, 페이지 공유처럼 보이는 아이콘)을 제거하고, 실제 맥락에 맞게 FEED 본문 내부에 배치한다:
     - `모두` 탭: 최근 공유 섹션(`.postsHead`) 우측 상단에 **`+` 버튼**
     - `LOGS` 탭: 우측 상단에 **`UPLOAD` 버튼** (NOTES의 `UPLOAD` 버튼 디자인 활용)
   - 참고 이미지: [04_feed_헤더레이아웃_설정중복.png](../자료/UR2_UI개편_참고이미지/04_feed_헤더레이아웃_설정중복.png)

#### 현재 코드 현황 (`file:line`)
- `frontend/src/pages/CommunityPage.tsx:165-167`: `isOwner`일 때 FEED 헤더 우측 `.headerActions`에 `#communityOwnerEntry` (`icon="settings"`, `label={t('community.ownerManageBtn')}`)가 렌더링된다.
- `frontend/src/pages/CommunityPage.tsx:204-229`: `#chipAll`, `#chipLog`가 `.chipRow` / `.chipBtn` 필 버튼 스타일로 렌더링된다.

---

## 3. 후속 명세·시안 작성 시 확정할 쟁점 (혼동 방지)

구현 전 시니어 명세·시안 단계에서 아래 항목을 명확히 결정·승인받아야 한다.

| 번호 | 쟁점 | 확인·결정 필요 내용 |
| --- | --- | --- |
| Q1 | 비로그인 시 우측 상단 구성 | 로그인 상태: `[업로드] [검색] [프로필 팝오버]`. 비로그인 상태: `[설정] [로그인]`만 둘지, 비로그인에서도 `[검색]`이나 `[업로드(곡 추가)]`를 노출할지 확정 (§2.1과 §2.4 "우측 상단에 설정 + 로그인 버튼만" 연결 확인). |
| Q2 | FEED 운영자(`owner`) 설정 아이콘 위치 | `#communityOwnerEntry`(톱니바퀴)를 FEED 헤더에서 제거할 경우, 운영자 관리(`#ops`) 진입점을 프로필 팝오버 안으로 옮길지, FEED `⋯` 메뉴로 옮길지, 별도 아이콘으로 바꿀지 확정. |
| Q3 | 전역 검색 데이터 소스·API 및 반응형 | 기존 API(`songs`, `note-docs`, `community/search` 등) 병렬 호출 + 클라이언트 병합으로 갈지, 백엔드 통합 검색 API를 신설할지. 모바일(390px) 및 하단 탭바와의 배치, 검색 결과 클릭 시 각 항목 이동 경로 확정. |
| Q4 | 업로드 드롭다운 동작 상세 | ① `노트북 업로드` → `notes.html` 이동 후 업로드 모달 자동 오픈 여부. ② `곡 추가` 모달의 "링크 \| tab" = YouTube URL 추가 탭 + SCORES PDF 악보 업로드 탭 구성 및 완료 후 `practice.html` 이동 경로 확정. (`연습 기록 공유`는 최상단에서 제외하고 FEED `모두` `+` / `LOGS` `UPLOAD`로 배치) |
| Q5 | PRACTICE `CORE` / `PRO` 적용 범위 | 하위 화면 헤더만 `CORE` / `PRO`로 바꿀지, 상위 PRACTICE 메인 카드 제목(`guided.basics`, `guided.advanced`)도 함께 `CORE` / `PRO`로 통일할지(ko/en/ja 전 로케일 동일 영문 표기 여부). |
| Q6 | PLAYER 곡 열림 상태 헤더 동작 | 곡이 선택된 상태(`videoId` 있음)에서도 `PLAYER` 디스플레이 헤더 + 설명을 유지할지, 곡 제목 편집(`EditableTitle`)·분류(`#songCatBtn`)·링크 입력칸·리스트(`≡`) 버튼을 어떻게 배치할지 시안으로 확정. |
| Q7 | 기존 E2E·레이아웃 셀렉터 영향 | `#navAuth`, `#urlForm`, `#urlInput`, `#chipAll`, `#chipLog`, `#communityOwnerEntry`, `guided-group-heading` 등 기존 테스트 셀렉터와 배치 약속(`data-align-group`) 영향 범위를 명세 전제 표에 기록. |
