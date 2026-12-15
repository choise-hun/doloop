# NOTES 목록 UI 분석 및 개선안 (`image.png` → `goal.png`)

> 작성일: 2026-12-15
> 목적: NOTES 목록(`NoteCard`)의 산만함 원인을 실제 코드·규칙(`DESIGN.md`, `.team_docs/rules/frontend-design.md`)과 대조하고, **① 디자인 규칙(`DESIGN.md` 등)에 반영할 내용**과 **② 제품 코드 수정 범위·쟁점**을 정리해 반영 여부를 결정한다.
> 상태: **규칙·NOTES 코드 반영 완료 (2026-12-15 · 결정 2·3은 대안 선택지 유지)**

---

## 1. 현황 진단 — 실제 코드에서 확인된 "미정돈" 원인

| 증상 (`image.png`) | 실제 코드 원인 (`file:line`) | 문제점 |
| --- | --- | --- |
| **5줄 수직 나열 · 우측 공백 과다** | `NoteCard.tsx:67-97` (`head` → `row` → `desc` → `timeText` → `actions` 순차 스택) | 데스크톱에서도 우측이 텅 비고, 항목 하나가 세로로 길어져 목록 스캔 속도가 떨어짐 |
| **제목 ↔ 설명 위계 붕괴** | `notes.module.css:272-278` (`.desc { color: var(--ink); }`) | 설명 문구가 제목과 동일한 검정(`--ink`)이라 첫눈에 제목과 본문이 구분되지 않음 |
| **박스형 + 텍스트형 메타 혼용** | `NoteCard.tsx:85-90` (`.tag` 1px 박스 옆에 `.meta` 대문자 모노 텍스트를 같은 줄에 나열) | `AI 영상`·`화성`(박스) 사이에 `CHILL THE WORLD`(텍스트)가 끼어 시각 언어가 깨짐 |
| **상단 여백 불균형** | `notes.module.css:212` (`.title { padding-top: 10px; }`) | 우측 `⋯` 버튼(44px) 높이에 맞추기 위한 임시 패딩으로 구분선 아래 간격이 어긋남 |
| **`▶ 연습 →` CTA 이탈** | `NoteCard.tsx:93-97`, `notes.module.css:288-296` (별도 44px 줄로 하단 배치) | 본문·날짜와 분리되지 않은 채 굵은 검정 글자가 바닥에 툭 떨어져 시선을 끊음 |

---

## 2. `goal.png` 제안안 ↔ 기존 디자인 규칙 충돌·조율 점검

외부 분석 제안 중 일부는 현재 `DESIGN.md` 및 `.team_docs/rules/frontend-design.md`(자동 검사 `DR-1~11`)와 그대로 충돌하므로, **그대로 가져갈 것**과 **규칙에 맞게 변형할 것**을 먼저 가른다.

| 분석 제안 | 기존 규칙과의 관계 | 조율 추천안 |
| --- | --- | --- |
| **① 좌(콘텐츠) / 우(메타·날짜·`⋯`) 수평 그리드 분리** | 충돌 없음 (`DESIGN.md`에 목록 행 그리드 규칙 자체가 비어 있음) | **채택 추천.** 데스크톱(`≥768px`) 2열 그리드(`minmax(0, 1fr) auto`), 모바일(`≤767px`) 자연 스택 |
| **② 제목 → 설명 → 태그 순서 + 3단계 명도 위계** | **일치** (`DESIGN.md` §색 "강조는 명도와 굵기로", §형태 "글의 위계는 크기와 검정·회색으로") | **채택 추천.** `.desc`를 `--ink` → `--muted`로 내리고 순서를 `제목 → 요약(2줄 말줄임) → 태그`로 재배치 |
| **③ 모든 태그를 필(Pill)로 통일** | **충돌:** `DESIGN.md` §형태(42줄) 및 `frontend-design.md` §2(78줄)는 **"누를 수 없는 태그는 필(`9999px`) 금지, 직각/블록(`3px`) 사용"**.<br>*(참고: 실제 `goal.png`의 `Design`·`General`·`Wallet` 태그도 필이 아니라 작은 둥근 사각 칩이다. 단, `goal.png`의 왼쪽 굵은 세로 띠는 `DR-11`/`SB-1` 금지 대상.)* | **변형 채택 추천:**<br>• **안 A (규칙 유지·`goal.png` 유사):** 모든 태그를 **`--radius-block` (3px) + 옅은 배경 채움(`--surface2` 또는 `--cream`) + 테두리 없음**으로 통일(좌측 띠 없음). `CHILL THE WORLD`·`MD · 파일 1` 같은 출처/형식 메타는 태그 줄에서 분리해 우측 메타 열이나 제목/설명 보조 메타로 보냄.<br>• **안 B (필 채택 시):** 태그를 **"누르면 해당 태그로 필터되는 버튼"**으로 격상하면 `frontend-ux.md` §3-4 `S-30` 기준에 따라 필(`--radius-pill`) 사용 가능. |
| **④ `▶ 연습 →`을 고스트 버튼(Ghost Button)으로 변경** | **충돌:** `DESIGN.md` §형태(41줄) 및 `frontend-design.md` §2(41~43줄)는 **"목록의 각 항목에 테두리/채움 버튼을 반복 배치하지 않고, 아이콘 버튼 또는 텍스트 링크 사용"**. | **변형 채택 추천:**<br>• **안 A (최소화·아이콘):** 우측 메타 열(날짜 옆, `⋯` 왼쪽)에 **상자 없는 재생 아이콘 버튼(`IconButton icon="play"`, 44×44, 툴팁 "연습하기")** 배치 → 행 높이 대폭 축소.<br>• **안 B (인라인 링크):** 우측 메타 열에 `연습 →` 텍스트 링크를 날짜와 나란히 정렬(별도 하단 줄 제거). |

---

## 3. `DESIGN.md` (및 프로젝트 공용 디자인 규칙)에 반영할 내용

> 참고: 루트 `DESIGN.md`는 개인 취향 프로필(git 미추적)이고, 실제 프로젝트 구현·CI 검사 기준은 `.team_docs/rules/frontend-design.md`와 중앙 설정 저장소(`~/config/rules/frontend-design.md`)다. 결정 후 두 곳을 함께 동기화하는 것을 권장한다.

### 3.1 `DESIGN.md`에 추가·보강할 항목
현재 `DESIGN.md`에는 **"목록 행(List Row) 배치"**와 **"태그 vs 메타 분리"** 규칙이 비어 있다. 아래 4가지를 `## 형태` 또는 새 섹션 `## 목록·정보 밀도`로 추가할 것을 제안한다.

1. **목록 행 수평 정렬 원칙 (Organized Minimalism):**
   - 데스크톱 목록 행은 모든 정보를 좌측에 수직으로 쌓지 않고, **좌측 콘텐츠 열(제목 → 요약 → 태그)**과 **우측 메타·행동 열(출처/형식·날짜·보조 아이콘·`⋯`)**의 2영역 그리드로 분리한다.
   - 우측 메타 열의 항목들은 행마다 같은 가로 위치(고정 폭 또는 우측 정렬 컬럼)에 맞춰 수직 스캔 시 표처럼 정돈된 리듬을 만든다.
2. **행 내부 정보 순서와 3단계 명도 위계:**
   - 콘텐츠 열은 항상 **제목(Bold, `--ink`) → 요약/설명(Regular, `--muted`, 최대 2줄) → 태그 칩(12px)** 순서를 따른다.
   - 날짜·파일 수·채널 같은 메타 정보는 콘텐츠 열에 섞지 않고 우측 열에 `--muted` 12px로 정렬한다.
3. **태그 칩과 메타 텍스트의 시각 언어 분리:**
   - 한 줄 안에 테두리 박스(`.tag`)와 일반 텍스트(`.meta`)를 뒤섞어 나열하지 않는다.
   - 분류/성격 태그(`AI 영상`, `자료`, `블록`, `화성` 등)는 **동일한 칩 형태(3px 블록 + `--surface2` 옅은 채움, 테두리 생략 또는 통일)**로만 묶고, 채널명·파일 형식·날짜는 순수 텍스트 메타로 분리한다.
4. **목록 행 CTA의 수평 통합:**
   - 항목별 이동/실행 행동(`연습 →` 등)은 콘텐츠 하단에 별도 줄로 떨어뜨리지 않고, **우측 행동 열에 상자 없는 아이콘 버튼 또는 컴팩트 링크**로 통합한다(기존 "목록 항목마다 테두리/필 버튼 반복 금지" 원칙과 결합).

### 3.2 `DESIGN.md` 기존 문구 중 현행 코드와 어긋난 부분(함께 정비 추천)
- `DESIGN.md:39`: `"버튼, 탭, 토글 같은 컨트롤은 완전한 필(9999px)"` → 실제 프로젝트는 2026-11-30 이후 컨트롤을 `--radius-block` (`3px`) 중심으로 전환했고 필은 단독 히어로·선택 칩에 제한(`frontend-design.md` §2). 취향 프로필도 현행 기준과 맞춰두면 혼선을 막을 수 있다.

---

## 4. 코드 수정 범위 및 구체적 변경안 (NOTES 페이지)

규칙 방향이 확정되면 아래 파일들을 최소 범위로 수정한다(서버·API 변경 없음).

### 4.1 `frontend/src/components/notes/NoteCard.tsx`
- **DOM 구조 재편 (수직 5줄 → 좌/우 2열 그리드):**
  - 기존: `head(제목 + ⋯)` → `row(종류 + 채널/파일 + 태그)` → `desc` → `timeText` → `actions(▶ 연습 →)`
  - 변경:
    ```tsx
    <article className={`card note-card ${styles.card}`} ...>
      <div className={styles.rowGrid}>
        {/* 좌측 콘텐츠 열: 제목 → 설명 → 통일된 태그 */}
        <div className={styles.mainCol}>
          <h3 className={`note-card-title ${styles.title}`}>
            <SafeLink href={href}>{title}</SafeLink>
          </h3>
          {isAi && item.note.headline && (
            <p className={`note-card-desc ${styles.desc}`}>{item.note.headline}</p>
          )}
          <div className={styles.tagRow}>
            <span className={styles.tag}>{kindLabel}</span>
            {isAi && Array.isArray(item.note.tags) && item.note.tags.map((tag) => (
              <span key={tag} className={styles.tag}>{tagLabel(tag)}</span>
            ))}
          </div>
        </div>

        {/* 우측 메타·행동 열: 출처/형식 · 날짜 · 연습 · ⋯ */}
        <div className={styles.metaCol}>
          <span className={styles.subMeta}>
            {isAi ? (item.note.channel || '') : `${fmt ? `${fmt} · ` : ''}${t('notes.ws.files', { n: item.doc.fileCount })}`}
          </span>
          {timeText && <span className={styles.dateMeta}>{timeText}</span>}
          <div className={styles.rowActions}>
            {isAi && item.note.videoId && (
              /* 기존 E2E 단언(.note-actions a) 호환 유지 */
              <div className={`note-actions ${styles.actions}`}>
                <SafeLink href={`practice.html?v=${encodeURIComponent(item.note.videoId)}`}>
                  {/* 안 A: 재생 아이콘 / 안 B: 연습 → */}
                </SafeLink>
              </div>
            )}
            <button type="button" className={styles.menuBtn} ...>⋯</button>
          </div>
        </div>
      </div>
      {/* 인라인 메뉴(menu/move/rename)는 그리드 아래 full-width 유지 */}
    </article>
    ```
- **선택적 목록 헤더 줄 (`NotesPage.tsx`):**
  - `goal.png`처럼 목록 최상단에 `NOTE | SOURCE / FORMAT | DATE` 같은 얇은 12px 모노 컬럼 헤더 줄을 넣을지 여부(데스크톱 `≥768px`만 표시, 모바일 숨김).

### 4.2 `frontend/src/components/notes/notes.module.css`
- `.card:global(.note-card)`: 패딩을 `16px 0`으로 정돈해 행 간 호흡 확보.
- `.rowGrid`:
  - 데스크톱(`≥768px`): `display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px 24px; align-items: start;` (또는 `align-items: center`).
  - 모바일(`≤767px`): `grid-template-columns: minmax(0, 1fr); gap: 8px;`로 자연 전환하고, 메타 줄을 1줄로 컴팩트하게 배치.
- `.title`: 불필요한 `padding-top: 10px` 제거, `font-size: 16px; font-weight: 700; color: var(--ink);`.
- `.desc`: **`color: var(--muted);`** 로 변경해 제목과 명확한 명도 대비 확보 + 2줄 클램프(`-webkit-line-clamp: 2`)로 행 높이 균일화.
- `.tag`: 테두리 없는 옅은 면 채움 칩으로 통일 (`background: var(--surface2); color: var(--ink); border: 0; border-radius: var(--radius-block); padding: 2px 8px; font-size: 12px;`).
- `.metaCol`: 데스크톱에서 우측 컬럼 폭을 일정하게 맞춰(`display: grid; grid-template-columns: minmax(0, 140px) 92px auto; align-items: center; gap: 16px;`) `goal.png`의 `REPLIES / VIEWS / ACTIVITY`처럼 세로 줄이 칼같이 맞도록 정렬.

### 4.3 상단 필터 바 (`NotesPage.tsx` · `NotesPage.module.css`)
- 현재 `image.png` 상단의 `[전체] [AI 영상] [자료] [블록]` 사각 버튼들은 `frontend-design.md`·`frontend-ux.md` §3-4 기준으로 나쁘지 않으나, `goal.png`처럼 **정렬 드롭다운(최신순 등)을 우측 끝에 두고 목록 영역을 하나의 깔끔한 종이 프레임(`--paper` + `1px solid var(--seam-hairline)` + `--radius-block`)으로 감쌀지**, 아니면 현재처럼 투명 배경 + 가로선 목록을 유지할지도 함께 선택할 수 있다.

### 4.4 기존 테스트·계약 영향 확인
- `NoteCard.tsx:2` 주석에 명시된 기존 E2E 단언: `.note-card`, `.note-card-title a`, `.note-actions a` 선택자는 그대로 유지해야 회귀가 없다.
- `test/e2e/layout/notes.spec.js` 및 `note-workspace` E2E에서 카드 높이·정렬(`data-align-group="noteCards:top,bottom"`) 및 `G0~G10` 검사를 실행해 4폭(390·768·1150·1280) + 다크 모드를 검증해야 한다.

---

## 5. 결정 결과 및 선택지 정리 (2026-12-15 확정)

> **규칙 반영 경계 구분:**
> - **전역 공용 규칙 반영 (`DESIGN.md` · `.team_docs/rules/frontend-design.md`):** 모든 목록 화면의 평균적인 번잡함을 낮추는 4원칙 — ① 데스크톱(`≥768px`) 좌(콘텐츠)/우(메타·행동) 2영역 수평 배치, ② `제목(--ink) → 요약(--muted) → 분류 태그` 3단계 위계, ③ 태그 칩(`--radius-block` 3px + `--surface2` 테두리 없는 옅은 채움)과 순수 메타 텍스트의 시각 언어 분리, ④ 보조 CTA의 우측 행동 열 수평 통합.
> - **NOTES 지엽 적용 (`NoteCard.tsx` · `notes.module.css`):** NOTES 전용 우측 컬럼 고정 폭(`minmax(0, 140px) 92px auto`), `channel` / `fmt · 파일 N` 매핑, 기존 E2E 선택자 호환(`.note-card`, `.note-card-title a`, `.note-actions a`), `.title` 임시 `padding-top: 10px` 제거.

| 항목 | 판정 | 적용 내용 및 유지 선택지 |
| --- | --- | --- |
| **1. 태그 스타일** | **확실한 개선 → 추천 채택** | `3px` (`--radius-block`) + `--surface2` 옅은 채움 + `--ink` 글자 + 테두리 없음으로 통일 적용. 누를 수 없는 라벨에 필(`9999px`) 금지 원칙 및 기존 필터 UI(`#noteKindFilter`·`#noteTagFilter`)와 정합. |
| **2. `▶ 연습 →` 위치·모양** | **양쪽 합리성 충분 → 안 A 기본 적용 + 안 B 선택지 유지** | • **기본 적용 (안 A — 추천):** 우측 행동 열에 상자 없는 재생 아이콘 링크(`NavIcon icon="play"`, 44×44, `aria-label`·`title`에 `t('notes.btnPractice')`, `.note-actions a` 유지). 고스트 버튼은 기존 규칙 충돌로 제외.<br>• **유지 선택지 (안 B):** 아이콘만으로 "연습" 의미가 덜 드러난다고 판단되면 우측 행동 열의 인라인 `연습 →` 텍스트 링크로 전환 가능. |
| **3. 목록 헤더 & 외곽 패널** | **양쪽 합리성 충분 → 안 A 기본 적용 + 안 B 선택지 유지** | • **기본 적용 (안 A):** 현재처럼 투명 바탕 + `1px` 가로 구분선 유지(상자 절제 원칙 및 `notes.spec.js`의 `chips.x === title.x` 정렬 계약 유지).<br>• **유지 선택지 (안 B):** 데스크톱 전용 얇은 컬럼 헤더(`NOTE / SOURCE / DATE`) + `--paper` 외곽 카드 프레임 적용(채택 시 모바일/태블릿 `chips.x === title.x` 정렬 계약 함께 조정 필요). |
| **4. 규칙 반영 범위** | **전역/지엽 분리 반영 완료** | 전역에 유효한 "평균적인 번잡함 낮추기" 원칙만 `DESIGN.md`와 `.team_docs/rules/frontend-design.md`에 반영하고, NOTES 전용 세부 수치는 NOTES 코드에만 적용. |
