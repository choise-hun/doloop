# HM 구현 명세: HOME 문장형 이식

> **상태:** 디자인 확정(2026-12-27, 사용자). 구현 전. §1의 추천안은 사용자가 바꾸라고 하면 바꾼다.
> **코드 기준:** `main` `3721652`. 줄 번호는 이 커밋 기준이다. 어긋나면 적힌 코드 문자열로 찾는다.
> **디자인 원본:** `HM_시안.html`(같은 폴더). 값이 이 문서와 다르면 이 문서의 §4가 맞다.
> **범위:** 화면 코드만 바꾼다. 서버 API와 DB는 바꾸지 않는다.

## 0. 확정된 것

| 항목 | 결정 |
| --- | --- |
| 입력칸 | 늘 열려 있는 큰 문장이 곧 입력칸이다. 화면에서 가장 크다 |
| 문구 | 오늘 쳤으면 `Let it happen`, 아직이면 `Do you have the time?`, 곡이 없으면 `What’s the story?`. 세 언어 모두 영어 그대로 |
| 이번 주 기록 | 요일 글자. 친 날은 진하게, 안 친 날은 흐리게, 오늘은 주황 밑줄. 큰 숫자 두 개: 오늘 연습한 분, 연속일 |
| 요일 표기 | 한국어 `월 화 수 목 금 토 일`, 일본어 `月 火 水 木 金 土 日`, 영어 `Mo Tu We Th Fr Sa Su` |
| 배치 | 1000px 이상에서 좌우 반반. 위 단(RECENT, WEEKLY)과 아래 단은 본문 폭의 1px 선 하나로만 나눈다 |
| FEED 박스 | 이전 홈의 검정 박스(`#homeCommunityBanner`)를 홈의 마지막에 둔다 |
| 막대그래프 | 지우지 않고 설정에서 고를 수 있게 둔다. 기본값은 요일 글자 |

## 1. 구현 전에 볼 것

시안만으로 정할 수 없던 네 가지다. 답이 없으면 추천안으로 진행한다.

| 번호 | 정할 것 | 추천안 | 대가 |
| --- | --- | --- | --- |
| **Q1** | PRACTICE의 "이번 주 연습 시간"은 지금 HOME에만 나온다(`HomePage.tsx:395`). 채널 막대를 빼면 볼 곳이 없어진다 | HOME에서 뺀다. 기록은 계속 쌓이므로 보여 줄 곳은 따로 정한다 | 그때까지 이 숫자를 화면에서 볼 수 없다 |
| **Q2** | 추천 목록 줄(`CurationRows variant="home"`: 운영자 추천, 이달의 곡, 쇼케이스, 팔로잉) | HOME에서 뺀다. FEED가 같은 컴포넌트를 쓴다 | `계획/앱_명세.md` 119행과 124행은 이 줄을 홈에도 둔다고 적었다. 그 두 곳도 고친다 |
| **Q3** | RECENT에 어떤 곡을 보일까. 지금은 목록 맨 위 곡(`songs[0]`)이고, 순서는 사용자가 바꿀 수 있다 | 마지막에 연습한 곡. 84일 안에 기록이 없으면 지금처럼 목록 맨 위 곡 | 맨 위에 올려 둔 곡과 RECENT가 다를 수 있다 |
| **Q4** | 오늘 숫자 96px은 허용된 글자 크기 단계(DR-6)에 없다 | `FONT_STEPS`에 `'96px'` 하나만 더한다 | 기존 `clamp(48px, 10vw, 96px)`로 두면 휴대폰에서 48px로 작아진다 |

## 2. 단계

각 단계는 브랜치와 PR 하나다. 앞 단계가 머지된 뒤 다음 단계를 시작한다.

| 단계 | 범위 | 끝난 것으로 보는 기준 |
| --- | --- | --- |
| **HM-1** | 문장형 입력칸 | HOME을 열면 입력칸이 바로 보이고, 링크·글·파일·재생목록이 전과 같은 곳으로 간다 |
| **HM-2** | 본문: RECENT, WEEKLY, 내 연습 곡, 코드 진행, 최근 노트, FEED 박스. 나머지 구역 제거 | §4의 배치와 §5의 상태가 모두 나온다 |
| **HM-3** | 설정 "이번 주 기록", 막대그래프 | 설정에서 바꾸고 HOME을 열면 모양이 바뀌고, 새로고침해도 유지된다 |

## 3. 단계별 상세

### 3.1 HM-1 문장형 입력칸

| 파일 | 바꿀 것 |
| --- | --- |
| `frontend/src/pages/HomeLoad.tsx` | `open`, `trigger`, `toggle()`, `action`을 지운다. `form`은 늘 렌더한다 |
| `frontend/src/pages/HomePage.tsx` | `useHomeLoad` 호출을 `calendar`와 `localSongs`보다 아래로 옮기고 문구를 넘긴다. `homeAction`을 지운다 |
| `frontend/src/components/layout/AppShell.tsx` | 쓰는 곳이 없어진 `homeAction` prop(40·50·176행)을 지운다 |
| `frontend/src/components/common/IconButton.tsx` | `ICONS`에 `go: ArrowRight`를 더한다(DR-10 때문에 여기서만 import) |
| `frontend/src/pages/HomePage.module.css` | `.load`, `.entry`를 §4.2로 바꾼다 |

**문구 고르기** (`HomePage.tsx`)

```ts
const noSongs = activeUid ? songList.data?.length === 0 : localSongs.length === 0;
const practicedToday = activeUid ? (totals.get(today) ?? 0) > 0 : localSongs.some(s => s.date === today);
const phrase = noSongs ? 'What’s the story?'
  : activeUid && (songList.pending || calendar.pending) ? ''      // 아직 모름: 자리만 비워 둔다
  : practicedToday || calendar.error ? 'Let it happen'
  : 'Do you have the time?';
```

- 자정에 달력을 다시 읽는 동안에는 앞 문구를 유지한다. 빈칸으로 깜빡이지 않게 한다.
- 문구는 상수로 둔다. 번역하지 않으므로 사전에 넣지 않는다.

**입력칸 구조**

```tsx
<div className={styles.field} data-filled={text ? '1' : undefined} data-dim={file ? '1' : undefined}>
  <span className={styles.phrase} aria-hidden="true">{file ? 'Add a line' : phrase}</span>
  <input id="goUrl" ref={field} value={text} disabled={busy} autoComplete="off"
    onChange={e => setText(e.target.value)} aria-label={t('home.dcr.input')}/>
</div>
```

- 문구를 `placeholder`로 넣지 않는다. 휴대폰에서 두 줄이 되는데 `placeholder`는 줄을 바꾸지 못한다.
- 화면 읽기 프로그램에는 지금처럼 `영상 링크 또는 글`로 읽힌다.
- 입력칸에 들어가면 문구가 42%로 흐려지고, 한 글자라도 쓰면 사라진다.

**동작**

- 화면을 열 때 입력칸에 자동으로 초점을 주지 않는다. 휴대폰에서 자판이 올라온다. `field.current.focus()`는 붙여넣기 뒤에만 남긴다.
- `#goUrl`의 native `input` 리스너는 유지한다(`test/rz2_deploy.test.js`). effect의 의존성은 `[open]`에서 `[]`로 바꾼다.
- Esc는 글을 지우지 않고 초점만 뺀다. 한글 조합 중 Enter를 막는 코드는 그대로 둔다.
- 그대로 두는 것: 링크·재생목록·글·파일 판별, 빈칸으로 누르면 `practice.html`, 두 번 저장 방지(`uncertain`), 계정이 바뀌면 입력 제거, PRO 안내, `NoteUploadDialog`.
- 그대로 두는 id: `go` `goUrl` `goPlay` `goImport` `goPick` `goThumb` `goNote` `goMsg`.
- 버튼 아래 한 줄 안내는 상태에 따라 바뀐다(§6). 오류 `goMsg`가 있으면 안내 대신 오류를 보인다.

### 3.2 HM-2 본문

**남기거나 바꾸는 것**

| 구역 | 데이터(지금 코드에 있는 값) | 규칙 |
| --- | --- | --- |
| RECENT `#recentSongCard` | `resumeSong`, `latest`, `recentTake`, `peaks` | 표지, 제목, 구간·배속, 메모·반복 수·마지막 연습 시각, ▶와 파형. −5와 +5는 뺀다 |
| WEEKLY `#weeklyStreakCard` | `totals.get(today)`, `streak` | 오늘 분, 연속일(`streak.streakDays`, `exact`가 거짓이면 `—`), 요일 글자 |
| 내 연습 곡 `#songs` | `songs` | `resumeSong`을 뺀 앞 4곡. 바로 아래에 `CategoryShortcuts` |
| 코드 진행 `#progressionPickerSection` | `progCurrent`, `Pads`, `pickRandom` | 카드 하나. 제목, 랜덤, 연주하기. 범위는 늘 `all` |
| 최근 노트 `#recentNoteBody` | `items` | 첫 1개. 문서면 표지 없이 제목만 |
| FEED 박스 `#homeCommunityBanner` | 기존 문구 `home.communityTitle`, `home.communityDescription` | 박스 전체가 `community.html` 링크 하나. 오른쪽에 `FEED`와 화살표. `communityEnabled()`가 거짓이면 숨긴다. `home.communityLink`는 쓰지 않으므로 지운다 |

**최근 곡 고르기** (Q3). 달력을 다시 읽는 동안 곡이 바뀌면 재생이 끊기므로 id를 따로 기억한다.

```ts
const [resumeId, setResumeId] = useState<string | null>();          // undefined: 아직 모름
useEffect(() => {
  if (calendar.data) setResumeId(calendar.data.sessions?.find(s => s.seconds > 0 || s.loops > 0)?.songId ?? null);
  else if (calendar.error) setResumeId(id => id ?? null);
}, [calendar.data, calendar.error]);
const resumeSong = resumeId === undefined ? undefined : songs.find(s => s.id === resumeId) ?? songs[0];
```

- 세션은 서버가 날짜와 수정 시각의 최신순으로 준다(`SessionService.kt`).
- `first`와 `songs[0]`을 쓰던 곳을 모두 `resumeSong`으로 바꾼다: `detail` 조회, `writeRecentSongCache`, `recentTake`, `recentSong`, `showRecentTake`. 하나라도 남으면 다른 곡의 녹음이 재생된다.
- `resumeId`를 모르는 동안에는 지금처럼 `recentCache`를 보여 준다.
- 기존 변수 `recent`는 연속일 계산이다. 이름이 겹치지 않게 한다.

**큰 표지.** `mqdefault.jpg`(320×180)는 크게 쓰면 흐리다. RECENT 표지만 `hq720.jpg`를 먼저 부른다. 유튜브는 큰 표지가 없을 때 120×90 대체 그림을 주기도 하므로, `onError`와 `onLoad`의 `naturalWidth <= 120` 두 경우 모두 `mqdefault.jpg`로 바꾼다. 목록 표지는 지금 크기를 쓴다.

**파형.** ▶를 누르기 전에는 얇은 선이다. 누르면 지금처럼 `loadPeaks`로 그린다. 처음부터 보이려면 녹음할 때 값을 저장해야 하므로 이번 범위가 아니다.

**요일 글자.** `progressions.ts`의 `DOW_LABELS`와 `dowLabel`은 바꾸지 않는다(`R1-H1`이 값을 고정한다). HOME에서만 고른다.

```tsx
const label = getLang() === 'en' ? d.dowLabel : t(WEEKDAY_KEYS[i]);  // LogPage.tsx:150의 키 배열을 함께 쓴다
<span key={d.dateStr} data-date={d.dateStr} data-today={d.isToday ? '1' : undefined}
  data-practiced={d.practiced ? '1' : '0'} data-count={count}>{label}</span>
```

- `#streakDays`에 `role="img"`와 `aria-label`(이번 주 연습한 날: 월, 수, 금)을 준다. 색만으로 알리지 않기 위해서다.
- `count`(0~3)는 지금 계산식 그대로다. HM-3의 막대가 쓴다.

**빼는 것**

| 빼는 것 | 지금 자리 | 대신 볼 곳 |
| --- | --- | --- |
| CHANNELS 네 칸과 20칸 막대 | `#betterFrame` | 상단 메뉴와 하단 탭 |
| 연습 모드 7개 | `#modes` | PRACTICE |
| 취향 통계, 범위 선택 | `#progArchBox`, `#progScope` | `progressions.html`(이미 있음) |
| ON AIR, 추천 줄 | `#vaultFrame`, `#discover` | FEED |
| OUT 1~3 | `#notionLinks` | 설정의 노션 링크 |
| 작심삼일 점 세 개와 문장 | `#streakChallengeBar`의 내용 | 연속일 숫자. id는 숫자에 남긴다 |

- 쓰지 않게 된 코드도 함께 지운다: `instrument`와 `feed` 조회, ON AIR 재생, `lib/homeMetrics.mts`, `CurationRows`의 `home` 갈래, 관련 CSS. `lib/cardAudio.ts`는 FEED가 쓰므로 남기고, 최근 녹음을 틀 때 부르는 `cardAudio.stop()`도 남긴다.
- 지운 화면의 문구 키는 세 사전에서 모두 지운다. 남기면 `I0-6`이 실패한다. `home.dcr.together`는 `NoteUploadDialog`가 쓰므로 남긴다.
- `PlaylistImportModal`과 `catRefreshKey`는 남긴다.

### 3.3 HM-3 설정과 막대그래프

| 파일 | 바꿀 것 |
| --- | --- |
| `frontend/src/lib/security.ts` | `ULPStorageKey`에 `'ulp:week-view'` |
| `frontend/src/lib/weekView.ts` (새 파일) | 아래 두 함수 |
| `frontend/src/lib/settingsRegistry.mts` | `appearanceLanguage`의 `screen`과 `language` 사이에 항목 추가 |
| `frontend/src/pages/SettingsPage.tsx` | 화면 구역(`#screen`)과 언어 구역(`#langSec`) 사이에 구역 추가 |
| `frontend/src/pages/HomePage.tsx`, `.module.css` | `bars`일 때 막대 |

```ts
export type WeekView = 'letters' | 'bars';
export const getWeekView = (): WeekView => raw.get('ulp:week-view') === 'bars' ? 'bars' : 'letters';
export const setWeekView = (v: WeekView) => raw.set('ulp:week-view', v === 'bars' ? 'bars' : '');
```

```ts
{ id: 'weekView', titleKey: 'settings.secWeekView', renderKey: 'weekView', targetId: 'weekView',
  aliases: ['hWeekView'], availability: 'always', kind: 'fixed' },
```

- 설정 구역은 화면 모드 구역의 `settingRow`와 `segPill`을 그대로 쓴다. 새 모양을 만들지 않는다.
- 화면 모드처럼 기기마다 따로 저장한다. HOME은 열릴 때 읽으므로 변경 이벤트는 필요 없다.
- 막대 높이는 `data-count`별 CSS로 준다. `style={{`는 `RZ2-4`가 막는다. 높이는 0회 4%, 1단계 34%, 2단계 67%, 3단계 100%다. 단계는 20분과 40분에서 나뉜다.
- 오늘 막대는 주황, 친 날은 먹색, 안 친 날은 `--surface3`. 아래 요일은 14px이다.

## 4. 배치와 크기

### 4.1 배치

| 폭 | 배치 |
| --- | --- |
| 1000px 이상 | 두 칸 1:1, 가로 간격 64. 위 단은 RECENT와 WEEKLY, 아래 단은 내 연습 곡과 코드 진행·최근 노트. RECENT와 WEEKLY는 윗선과 아랫선이 맞는다. 마지막에 FEED 박스가 본문 폭 전체로 온다 |
| 999px 이하 | 한 칸. 순서는 입력칸, RECENT, WEEKLY, 내 연습 곡, 코드 진행, 최근 노트, FEED 박스. 세로 간격 44 |

- `data-align-group`은 `homeSummary:top,bottom@1000`을 유지하고 `homeChannels`와 `homeTools`는 지운다.
- **위아래 구분.** 두 단 사이에 1px `--line` 선 하나만 긋는다. 선의 폭은 FEED 박스와 같은 본문 폭이고, 화면 끝까지 늘리지 않는다. 바탕색은 바꾸지 않는다. 선 위 여백 48(좁은 폭 40), 아래 여백 44(36).
- **RECENT.** 표지 264px, 높이는 칸에 맞춰 최소 165px. 오른쪽에 제목·구간·메모, 그 아래 ▶·파형·시간 한 줄. 999px 이하는 표지 120px(4:3), 재생 줄은 아래 전체 폭.
- **WEEKLY.** 숫자 줄과 요일 줄 사이는 32px로 고정한다. 남는 높이를 벌려서 채우지 않는다. 막대그래프면 높이 96px(999px 이하 112px).
- 굵은 선은 입력칸 밑줄(4px `--ink`) 하나만 쓴다. 구역마다 있던 2px 윗선은 뺀다.

### 4.2 크기

`HM_시안.html`은 이미 아래 값으로 맞춰져 있다.

| 요소 | 1000px 이상 | 999px 이하 | CSS |
| --- | --- | --- | --- |
| 입력 문구 | 82px/800 | 48px/800 | `clamp(48px, 7vw, 82px)`, 줄 높이 1.05, 자간 −.05em, `text-wrap: balance` |
| 입력한 글 | 32px/700 | 24px/700 | `--font-display` |
| 입력칸 높이 | 92px 이상 | 124px 이상 | 999px 이하는 버튼이 다음 줄로 내려간다 |
| 실행 버튼 | 높이 64, 17px/800 | 높이 52, 16px/800 | `--ink` 채움, 3px |
| 오늘 분, 연속일 | 96px/700 | 96px/700 | Q4. 옆에 작은 이름 13px, 단위 24px. 두 칸은 1000px 이상에서 1:1, 그 아래는 간격 28px. 폭 374px 이하이거나 두 숫자의 자릿수 합이 5 이상이면 `clamp(48px, 7vw, 82px)` |
| FEED 박스 | 문구 32px/800, 설명 15px | 문구 24px/800, 설명 14px | 안쪽 여백 26·28 / 22·20, 3px |
| 요일 글자 | 38px/800 | 32px/800 | `clamp(24px, 5vw, 38px)` / `32px`. 영어는 두 글자라 `--font-display` 32px / 24px |
| 구역 제목 | 24px/800 | 24px/800 | |
| RECENT 제목 | 32px/800 | 24px/800 | 한 줄 말줄임, G3 예외 사유 유지 |
| 코드 칸 | 높이 64, 16px | 높이 64, 16px | 첫 화면(§5)만 높이 168·32px, 좁은 폭 112·24px |
| 곡 이름 / 보조 글 | 16px / 13px | 16px / 13px | |

- **색.** 안 친 날의 요일은 `color-mix(in srgb, var(--muted) 45%, transparent)`. 주황(`--orange-vivid`)은 문구 옆 세로 표시, 오늘 밑줄, 재생 위치에만 쓴다. 글자색으로는 쓰지 않는다(DR-5).
- **문구 옆 세로 표시.** 폭 5px의 독립 요소다. 1.1초마다 깜빡이고, `prefers-reduced-motion`이면 멈춘다. `border-left`나 안쪽 그림자로 만들면 DR-11과 G10에 걸린다.
- **문구 폭.** 82px에서 가장 긴 `Do you have the time?`은 831px이다. 1000~1100px에서는 한 줄에 다 들어가지 않으므로 줄바꿈을 막지 않는다.
- **FEED 박스 색.** 라이트 `#1D1D1F`, 다크 `#202226`, 글자 `--media-ink`. 다크에서 흰 면으로 뒤집히지 않게 `tokens.css` 세 블록에 새 토큰 `--feed-block`을 넣는다(DR-4, DR-8). `--ink`나 `--accent`를 쓰지 않는다.
- **표지.** RECENT만 색이 있다. 목록과 노트 표지는 흑백이고 마우스를 올리면 색이 나온다.
- 누르는 곳은 높이 44px 이상이다.

## 5. 상태

| 상태 | 입력칸 | 본문 |
| --- | --- | --- |
| 오늘 연습함 | `Let it happen` | 전체. 오늘 글자는 진하고 밑줄 |
| 오늘 아직 | `Do you have the time?` | 전체. 오늘 `0분`, 오늘 글자는 흐리고 밑줄 |
| 첫 화면(곡과 노트가 모두 없음) | `What’s the story?` | 코드 진행을 크게, 그 아래 FEED 박스. RECENT와 WEEKLY는 숨긴다 |
| 곡은 없고 노트는 있음 | `What’s the story?` | 전체. RECENT는 빈 문구 |
| 비로그인, 이 기기에 곡 있음 | 오늘 날짜 기록으로 고름 | RECENT는 기기 곡. 오늘 분은 `—`. 내 연습 곡과 분류는 로그인 안내 |
| 불러오는 중 | 문구 자리만 비움 | RECENT는 저장해 둔 곡, 숫자는 `—` |
| 달력 실패 | `Let it happen` | 숫자 `—`와 다시 시도. 0으로 보이지 않는다 |
| 곡 목록이나 노트 실패 | 그대로 | 그 구역만 다시 시도. 첫 화면으로 바꾸지 않는다 |

첫 화면은 곡과 노트 조회가 **성공해서** 비어 있을 때만 보인다.

## 6. 문구

세 사전에 같은 키를 넣는다(`LB-1`, `LB-2`). 일본어와 영어는 초안이다.

| 키 | ko | en | ja |
| --- | --- | --- | --- |
| `home.hint.empty` | 영상 링크는 연습으로, 글과 파일은 노트로 이어져요. | Video links open practice. Text and files become notes. | 動画リンクは練習へ、文章とファイルはノートになります。 |
| `home.hint.video` | 이 영상으로 바로 연습해요. | Practice with this video. | この動画ですぐ練習します。 |
| `home.hint.list` | 목록의 곡을 한 번에 가져와요. | Import every song in this playlist. | リストの曲をまとめて取り込みます。 |
| `home.hint.note` | 적은 그대로 노트가 돼요. | Your text becomes a note. | 書いた文章がそのままノートになります。 |
| `home.hint.file` | 글을 함께 적으면 노트 하나에 담겨요. | Add text to keep both in one note. | 文章も書くと1つのノートにまとまります。 |
| `home.songsTitle` | 내 연습 곡 | My songs | 練習曲 |
| `home.progTitle` | 코드 진행 | Progressions | コード進行 |
| `home.noteTitle` | 최근 노트 | Latest note | 最近のノート |
| `home.linkResume` | 이어서 연습 → | Resume → | 続きから練習 → |
| `home.linkLog` | 기록 보기 → | View log → | 記録を見る → |
| `home.linkAll` | 모두 보기 → | View all → | すべて見る → |
| `home.dayUnit` | 일 | days | 日 |
| `home.weekAria` | 이번 주 연습한 날: {days} | Days practiced this week: {days} | 今週練習した日: {days} |
| `settings.secWeekView` | 이번 주 기록 | This week | 今週の記録 |
| `settings.weekViewDesc` | 홈의 WEEKLY에 보이는 모양이에요. | How WEEKLY looks on Home. | ホームのWEEKLYの表示です。 |
| `settings.weekViewLetters` | 요일 글자 | Day letters | 曜日 |
| `settings.weekViewBars` | 막대그래프 | Bar chart | 棒グラフ |

- 숫자 옆 이름과 분 단위는 이미 있는 `home.dcr.today`, `home.dcr.streak`, `home.dcr.minutes`를 쓴다. 영어 단위는 1일 때 `days`가 아니라 `day`여야 하므로 `home.dayUnitOne`(일 / day / 日)을 함께 넣는다.
- 고칠 문구: `home.emptyRecentSong`은 없어지는 "새로 시작"을 가리킨다. "연습 중인 곡이 없어요. 위에 영상 링크를 넣어 보세요."로 바꾸고 en·ja도 맞춘다.
- 지울 문구: `home.dcr.start`, `home.dcr.close`.

## 7. 테스트

사용자가 승인한 디자인 변경이므로 옛 화면을 고정한 기대값은 새 화면에 맞춰 고친다. 검사를 끄거나 건너뛰지 않는다. **동작을 지키는 검사는 기대값을 느슨하게 하지 않는다.**

| 파일 | 할 일 | 단계 |
| --- | --- | --- |
| `test/e2e/layout/dcr-home.spec.js` | `[aria-controls=go]`를 누르는 줄을 지운다. `H01`은 "늘 열려 있고 자동 초점이 없다"로 바꾼다. `G02`의 상단 버튼 순서는 로고와 검색만 본다 | 1 |
| `test/e2e/community.spec.js`, `notes-workspace.spec.js`, `home-linked-note.spec.js`, `home-states.spec.js`, `layout/playlist-links.spec.js`, `layout/ui-polish.spec.js`, `layout/home.spec.js` | 입력칸을 여는 단계(`[aria-controls=go]`)만 지운다. 나머지 단언은 그대로 통과해야 한다 | 1 |
| `test/e2e/home-streak.spec.js`, `home-states.spec.js` | 숫자 3개 대신 오늘 분과 연속일 두 개를 본다. 늦은 응답, 자정, 계정 전환 검사는 유지한다. `ON AIR`와 번갈아 누르는 부분만 뺀다 | 2 |
| `test/e2e/home-recent-take.spec.js` | ▶ 동작 유지. "세션이 가리키는 곡의 녹음이 재생된다"를 더한다 | 2 |
| `test/e2e/home-category.spec.js` | 그대로 통과해야 한다 | 2 |
| `test/e2e/layout/home.spec.js` | 채널, 범위, 취향 검사를 지우고 §4 검사를 더한다. 배너 검사(`DS2-7`, `DS2-8`)는 새 색과 링크 하나로 고쳐 유지한다 | 2 |
| `community`, `cm-ui`, `av2-community`, `lb3-pinned`, `layout/dcr-lines`, `layout/dcr-double-lines`, `layout/dcr-text200`, `layout/ui-polish`의 `.spec.js` | HOME에서 빠진 구역의 id를 쓰는 부분만 고친다. 추천 줄의 동작 검사(담기, 폴더 열기)는 지우지 말고 FEED 화면에서 하도록 옮긴다 | 2 |
| `test/r1_home.test.js` | `R1-H6`의 id 목록을 §3.2에 맞추고, 지운 `homeMetrics` 검사 두 개(`H06-1`, `H06-3`)를 뺀다 | 2 |
| `test/design_rules.test.js` | `FONT_STEPS`에 `'96px'` | 2 |
| `test/e2e/layout/settings.spec.js`, `i18n-lang.spec.js`, `test/settings_registry.test.js` | 새 항목과 `#weekView` 해시 이동 | 3 |

**새로 더할 검사**

1. 문구 세 가지가 §5의 조건대로 나오고, 불러오는 동안 다른 문구가 잠깐 보이지 않는다.
2. `Do you have the time?`이 1280·1150·1000·999·820·390·320px에서 잘리거나 버튼과 겹치지 않는다. ko·en·ja와 라이트·다크 모두.
3. 요일 글자가 ko·en·ja에서 §0의 표기로 나온다.
4. 목록 맨 위 곡과 마지막 연습 곡이 다를 때 RECENT의 제목, 링크, 녹음이 모두 마지막 연습 곡이다.
5. FEED 박스가 마지막에 있고, 누르면 `community.html`로 가며, 다크에서도 어두운 면이다. 커뮤니티 기능을 끄면 없다.
6. 설정에서 막대그래프를 고르고 HOME을 새로고침해도 막대다. 저장 값이 이상하면 요일 글자다.

**실행:** `npm run build`, `npm test`, 바뀐 E2E 파일. HM-3 끝에서 전체 E2E를 한 번 돌린다.

## 8. 함께 고칠 문서

- `개발산출물/명세/DCR_구현명세.md` 42행 `LOAD D`("+ 새로 시작")에 HM-1로 바뀌었다고 적는다.
- `계획/앱_명세.md` 119행(크리에이터 연습 곡)과 124행(이달의 곡)의 "홈"(Q2).
- 단계마다 `개발산출물/진행_HM_홈문장형.md`와 `개발산출물/결과/HM-n.md`를 쓴다.

## 9. 확인하지 못한 것

- 이 문서의 코드 조각은 앱에 넣어 실행해 보지 않았다. 시안의 배치와 크기만 1280px과 390px에서 화면으로 확인했다.
- `DESIGN.md`와 `.team_docs/`는 레포에 없어 읽지 못했다. 이 명세와 다르면 진행 파일에 적고 사용자에게 묻는다.
- `hq720.jpg`가 없는 영상의 비율은 확인하지 않았다. 그래서 되돌아가는 경로가 꼭 필요하다.
