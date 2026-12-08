# SB-1 구현 명세 — 앱 전체 좌측 색 띠 제거

2026-12-08 · **사용자 확정 2026-12-08** (`SB-1-spec-r2`) · 기준 `main` `b345df2` (PR #126 머지)

[화면 계약](화면계약_좌측색띠제거.md)과 [시안](SB-1_시안.html)을 따른다. D1~D4는 모두 A로 확정됐다. "옅은 면"과 "옅은 선"의 값은 화면 계약 §2를 따른다. 1개 Step, 1개 PR로 처리한다.

**범위 밖:** DB·API·i18n 문구 추가, 카드 배치·여백 개편, `data-fold` 속성 정리, 다른 프로젝트와 공용 템플릿의 디자인 규칙, 크롬 스토어 배포.

## 1. 제거 대상 (앱 24곳 + 확장 1곳)

경로는 `frontend/src/` 기준이다. "기본"은 왼쪽 테두리 선언을 지워 네 변 `1px --seam-hairline`만 남기는 처리다.

| # | 화면 | 코드 | 처리 |
| --- | --- | --- | --- |
| 1 | 홈 WEEKLY·RECENT | `pages/HomePage.module.css:108` `.widgetCard` | 기본 |
| 2 | 홈 BETTER·VAULT | `pages/HomePage.module.css:591` `.frame` | 기본 |
| 3 | 홈 `이어서` 줄 | `pages/HomePage.module.css:716-726` `.curItem` | 그림자 삭제, 배경 `--select-bg`, 링크 좌우 여백 12px (D1) |
| 4 | 홈 큐레이션·이달의 곡 선반 | `components/community/Community.module.css:154-155` | 두 규칙 삭제 |
| 5 | PLAYER 조작 패널 | `pages/PracticePage.module.css:262` `.ppCtl` | 기본 |
| 6 | PLAYER 재생·폴더 카드 | `pages/PracticePage.module.css:276` `.ppCard` | 기본 |
| 7 | PLAYER 폴더 카드 편집 중 | `pages/PracticePage.module.css:1355-1363` | 색 변경 삭제, 곡 카드 점선 (D2) |
| 8 | PLAYER 서랍 편집 중 | `pages/PracticePage.module.css:1512-1514` | 곡 카드 점선 (D2) |
| 9 | PLAYER 곡 기록 | `components/songRecord/SongRecordParts.module.css:6` `.panel` | 기본 |
| 10 | 악기 연습실 전 탭, 진행 연주 | `pages/ChordsPage.module.css:106` `.panel` (`ProgressionPlayTab.tsx` 공유) | 기본 |
| 11 | 넓은 운지 안내 | `pages/ChordsPage.module.css:371` `.npsWide` | 네 변 `1px --seam-hairline`, 곡률 `--radius-block` |
| 12 | TRAILS 비로그인·곡 등 | `pages/LogPage.module.css:357` `.panel` | 기본 |
| 13 | NOTES AI 노트 폼 | `pages/NotesPage.module.css:41` `.noteForm` | 기본 |
| 14 | 분석 노트 카드 | `pages/NoteDetailPage.module.css:29` `.card` | 기본 |
| 15 | 분석 노트 요약 | `pages/NoteDetailPage.module.css:158` `.summaryBox` | 기본 |
| 16 | 코드 진행 넣기 | `pages/ProgressionsPage.module.css:72` `.addPanel` | 기본 |
| 17 | 코드 진행 취향 | `pages/ProgressionsPage.module.css:226` `.tasteCol` | 기본 |
| 18 | 개인정보 안내 | `pages/SettingsPage.module.css:29` `.setSec` | 기본. 설정 화면은 `:42`에서 이미 1px이며 중복 선언이 된 그 줄도 삭제 |
| 19 | 프로필 카드 | `pages/ProfilePage.module.css:23` `.accountCard` | 기본 |
| 20 | 노트 편집기 저장 오류 등 | `components/notes/BlockEditor.module.css:254-256` `.notice` | 네 변 `1px --seam-hairline` |
| 21 | 노트 편집기 강조 메모 | `components/notes/BlockEditor.module.css:442-445` `.callout .text` | 네 변 `1px --seam-hairline`, 여백 `8px 10px`, 곡률 `--radius-block`. 빈 블록 안내(`:424`, left 10·top 8)와 시작점 일치 |
| 22 | 노트 편집기 충돌 비교 | `components/notes/BlockEditor.module.css:650` `.conflict` | 기본 |
| 23 | 노트북 색 선택 모달 | `components/notes/notes.module.css:3-7,517,524` | `.colorOpt::before` 14px 원. 색은 `data-fold`별 규칙에서 `--fill1~3` 직접 사용, `none`은 투명 + 옅은 1px 선. 선택 항목(`:522`)은 검정 테두리 대신 옅은 면 + 옅은 1px 선 (D3) |
| 24 | 전 화면·모달의 선택 목록 | `components/common/AppSelect.module.css:99-103` | 그림자 삭제, 배경을 `--surface2`에서 `--select-bg`로 변경. 보조 글자는 기존 `--ink` 유지 |
| 25 | 크롬 확장 | `extension/overlay.css:264-273` `.redo-panel__dirty` | `::before` 7px 원. 주석도 수정 (D4) |

현재 곡(`pages/PracticePage.module.css:918-921`)도 2px 검정 실선에서 옅은 표시로 낮춘다. 이 규칙은 편집하지 않을 때와 참조 폴더 목록에도 적용된다. 점선은 현재 곡의 실선을 덮지 않게 쓴다.

```css
.ppSongBtn[aria-current="true"] {
  border-color: var(--select-line);
  background: var(--select-bg);
  box-shadow: none;
}

.ppSongBtn[aria-current="true"] .ppSongMeta {
  color: var(--ink);
}

.ppFolderPanel[data-editing] .ppSongBtn:not([aria-current="true"]),
.ppLib[data-editing] .ppSongBtn:not([aria-current="true"]) {
  border: 1px dashed var(--select-line);
}
```

함께 정리할 코드:

- `styles/tokens.css` 세 블록에 `--select-bg`(라이트 `color-mix(in srgb, var(--fill2) 12%, transparent)`, 다크 두 블록 7%)와 `--select-line`(`color-mix(in srgb, var(--muted) 50%, transparent)`)을 추가한다.
- `pages/HomePage.module.css:602-609`의 `.toneFill1`·`.toneFill2`와 `HomePage.tsx:742,783,906,1017`의 클래스 사용을 삭제한다.
- `PracticePage.tsx:3509` 서랍 제목에 `drawerEditing`일 때 기존 `styles.editTag`와 `practice.editingTag`를 쓴다. 한·영·일 문구가 이미 있다.
- `styles/tokens.css:62`의 `--spine-width`와 `:79,137,195`의 `--section-spine`을 삭제한다. 화면별 `--section-spine` 지역 선언과 관련 주석(`tokens.css:4` 포함)도 지운다. `--fill1~3`은 다른 곳에서 쓰므로 유지한다.

조사 방법: `border-left`·`border-inline-start`·`border-width`, `inset` 그림자, 폭 1~14px 의사 요소, 가로 그라디언트, TSX 인라인 스타일, canvas 그리기를 검색했다. FEED 선반, TRAILS 기록 달력·일지, 설정, 운영 큐레이션 모달에는 이미 띠가 없다. 다만 이 화면들의 선택 목록은 24번에 해당한다.

## 2. 개정할 현행 문서

규칙 원본은 `~/config/redo/docs/`다. `.team_docs/`는 git에 없는 사본이므로 원본을 고쳐 커밋·push한 뒤 `bash ~/config/setup.sh`로 반영한다. 현재 사본은 원본보다 오래됐다(공유 아이콘 행 누락).

| 문서 | 위치 | 개정 |
| --- | --- | --- |
| `rules/frontend-design.md` (원본 줄) | 14, 20, 69·71·72, 113 | 아래 §2.1 문구로 교체. §4 검사 표에 `DR-11`·`G10` 추가 |
| `프론트_정렬규격.md` | 165, 176·178, 185, 196, 212(Q7), 213(Q8) | 스파인 요구를 삭제하고 네 변 1px로 교체. §5-2에 `G10`, §10에 v2.2 기록 |
| `기능확장.md` | 162 | "스파인" 삭제 |
| `계획/상용_서비스_계획.md` | 91, 99 | 스파인 아치 검토와 `--fill1` 편집 강조색 확인 대기를 SB-1로 종료. 89는 완료 이력이라 유지하고 최신 기준 링크만 추가 |
| `화면계약_FEED.md` / `화면계약_TRAILS기록.md` | 10 / 43 | SB-1 완료와 최신 기준 연결 |
| `화면계약_내비_PLAYER.md` · `화면계약_NOTES워크스페이스.md` · `화면계약_노트편집기.md` | 해당 요소 절 | 편집 중 표시, 색 견본, 안내·강조 메모를 추가 |
| 루트 `DESIGN.md` (git 제외 개인 파일) | 13, 14, 26 | 명세 승인에 포함해 같은 내용으로 수정. 이 PC에만 적용됨 |

### 2.1 디자인 규칙 개정안

> **좌측 색 띠 금지 (2026-12-08, SB-1):** 카드·패널·목록 항목·안내·모달 어디에도 왼쪽에만 있는 2px 이상 세로 선을 두지 않는다. 테두리, 안쪽 그림자, 의사 요소 등 구현 방식과 색을 가리지 않는다. 카드 테두리는 네 변 모두 `1px solid var(--seam-hairline)`이다. 1px 구분선과 탭 밑줄은 해당하지 않는다.
>
> **상태 표시:** 목록의 선택 항목은 `--select-bg` 면과 굵은 글자 또는 상태 글자로, 편집 중인 항목은 `1px dashed var(--select-line)`과 `수정 중` 글자로 나타낸다. 목록 선택과 안내 상자에 검정 테두리, 2px 이상 테두리, `--select-bg`보다 진한 면을 쓰지 않는다. `--select-bg` 면 위의 보조 글자는 `--ink`를 쓴다. 색 견본은 원으로 둔다. 키보드 포커스 외곽선은 이 제한에서 제외한다.
>
> **유채색 사용처:** `--fill1~3`은 썸네일·표지, 지판·다이어그램, 색 견본, 목록 선택의 옅은 면, 작은 상태 점, 기존 메뉴 밑줄, 화면당 1개의 대표 주 행동에 쓴다.
>
> 이 규칙 이전의 시안·명세·결과에 나오는 "스파인"과 "왼쪽 색 띠"는 당시 기록이며 현행 기준이 아니다.

### 2.2 과거 기록

`결과/`, `완료/`, 확정 시안 HTML은 고치지 않는다. 다시 참조될 수 있는 명세 `DS-1`, `DS-2`, `DS2-1`~`DS2-4`, `CV-4`, `NT-2`, `NT-3`, `커뮤니티_부활`에는 본문을 보존하고 제목 아래에 다음 한 줄만 넣는다.

> 최신 기준: 이 문서의 왼쪽 색 띠(스파인)는 SB-1에서 폐지됐다. `SB-1_구현명세.md` §2.1을 따른다.

## 3. 테스트 개정

| 파일 | 현행 요구 | 개정 |
| --- | --- | --- |
| `test/design_rules.test.js:174`, `test/r0_core.test.js:34` | `--section-spine` 필수 | 목록에서 삭제하고 `--select-bg`·`--select-line` 추가 |
| `test/e2e/layout/home.spec.js:141-152,185-218` | 왼쪽 3px와 색 | 네 변 1px·`--seam-hairline`. 곡률·그림자 단언 유지 |
| 같은 파일 `:349-380` DS22-5 | `inset` 그림자, `fill2` 12% 면, 여백 10/14 | 그림자 `none`, 면은 `--select-bg` 계산값(`fill2Tint` `:180`을 교체), 여백 12/12, `이어서` 글자 |
| 같은 파일 `:567-582` DS22-8 | 다크 띠 색 | 다크 `--seam-hairline` |
| `practice.spec.js:421-447,522-533` | 3px `fill2`, 다크 띠 색 | 네 변 1px |
| 같은 파일 `:1535-1542` | 편집 중 왼쪽 테두리 색이 바뀜 | `수정 중`, 곡 카드 점선, 현재 곡의 1px 실선과 옅은 면, 완료 후 원복. 서랍도 같은 검사 추가 |
| `chords.spec.js:197-218,290-300` | 1px보다 두꺼운 왼쪽 테두리로 카드를 찾음 | 3px 곡률과 1px 테두리로 카드를 찾고 네 변 1px 확인 |
| `log.spec.js:51,75-81` | 띠 설명과 미사용 `lgCardOf` | 주석 수정, 함수 삭제 |
| `ui-polish.spec.js:135-147` 및 호출 6곳, `:350-376` | `expectSpine`, 다크 띠 색 | `expectPlainCard`로 교체, 다크 네 변 확인, 제목의 "스파인" 삭제 |
| `community.spec.js:261,404` | FEED 왼쪽 1px | 유지 |

새 검사:

- **`DR-11` (정적):** `frontend/src` 전체 CSS와 `extension/overlay.css`에서 왼쪽 전용 2px 이상 테두리, `inset Npx 0 0`(N≥2), `--section-spine`, `--spine-width`를 실패로 본다.
- **`G10` (화면):** `layout-check.js`에서 보이는 모든 요소와 `::before`·`::after`를 검사한다. 왼쪽 테두리가 2px 이상이면서 오른쪽보다 두껍거나, 안쪽 그림자가 왼쪽에만 2px 이상이면 실패다. `known` 예외는 두지 않는다.
- **열어야 보이는 상태:** 선택 목록, 노트북 색 모달, 저장 오류·충돌, 강조 메모, 넓은 운지, PLAYER 편집 2곳을 연 상태에서 `G10`과 상태 단서를 확인한다.
- 폭이 좁은 의사 요소를 채워 만든 띠는 자동 검사로 모두 잡기 어렵다. 캡처 검토에서 확인한다.

## 4. 수락 기준

| ID | 기준 | 확인 |
| --- | --- | --- |
| AC1 | 앱 전체 화면·모달에서 띠 0곳 | `DR-11`, 전 layout spec의 `G10`, §1 표 25행 대조 |
| AC2 | 홈 `이어서`, 선택 목록, 노트북 색의 선택 상태가 구별된다 | 전용 단언 + 라이트·다크 캡처. 참조 폴더가 선택된 목록도 포함 |
| AC3 | PLAYER 폴더 카드·서랍의 편집 중 상태와 현재 곡이 구별된다 | 전용 단언 + 직접 조작 |
| AC4 | 저장 오류·충돌·강조 메모·운지 안내가 일반 본문과 구별된다 | 전용 상태 캡처 |
| AC5 | 현행 문서와 테스트에 띠를 요구하거나 허용하는 규정 0건 | `스파인\|색 띠\|section-spine\|spine-width\|왼쪽 강조선` 검색 결과를 금지 규칙·과거 기록 안내·이력으로 모두 분류 |
| AC6 | 1280·1150·768·390과 다크에서 넘침·정렬 실패 0건 | `LAYOUT_SHOTS=1` 캡처와 Q1~Q13 |
| AC7 | 동작 변화 없음 | 기존 기능 테스트와 F1~F5 |
| AC8 | §1 대상과 현재 곡에 검정 테두리·2px 이상 테두리·시안보다 진한 면 0건(포커스 외곽선 제외) | 계산값 단언 + 시안 대조 |

## 5. 구현 순서와 Git

1. 수정 시안 확정을 기록하고 `main`에서 `step/SB-1`을 만든다.
2. `DR-11`·`G10`과 바뀐 단언을 먼저 넣어 현행에서 실패하는지 확인한다.
3. CSS·TSX·확장을 고치고 현행 문서와 중앙 설정을 개정한다.
4. `npm run build:app` → `npm test` → `npm run build` → `npm run test:e2e` → `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/`를 실행한다.
5. 로컬 앱에서 §4 상태를 직접 조작하고 4폭·다크를 캡처한다. `결과/SB-1.md`에 시안 대조표, Q1~Q13, F1~F5를 남긴다.
6. `진행_UX1_UX2_구조개편.md`를 `완료/`로 옮기고 인수인계 메모를 맞춘다.
7. 커밋·push·`main` 대상 PR을 만든다. CI 대기와 머지는 사용자가 한다.
