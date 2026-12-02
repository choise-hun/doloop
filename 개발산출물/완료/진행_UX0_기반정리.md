# 진행 — UX0 기반 정리 (규칙·검사 개정 + 아이콘 부품·명시 수정)

> **완료 2026-12-02** — 마지막 PR #109

- 목표: 운영 화면 점검 결과([UIUX_전면재검토.md](../UIUX_전면재검토.md))에서 **시안 없이 바로 고칠 수 있는 것**과 **재발 방지 장치**를 먼저 반영한다. 화면 구조 개편(내비 통합·악기 연습실·FEED·NOTES·운영 모달)은 이 파일 범위가 아니며 화면별 시안을 보며 따로 진행한다.
- 근거: [UIUX_전면재검토.md](../UIUX_전면재검토.md) §1(문제 표)·§3(표준)·§4(재발 방지)·§6(결정)·§7(실행 순서)
- 시작: 2026-12-02 / win / Claude 시니어. 진행 파일 작성만 함(코드 변경 없음)
- **승인 근거(2026-12-02 사용자):** "UX0-1 UX0-2 진행 파일 만들고, 새 세션에서 두 작업 진행". 결정 — 아이콘은 `lucide-react` 적용(D6), 데스크톱 메뉴 모양은 시안에서 확인(D1), TAB은 PDF 연동 가능성 검토 후 존폐(D3)
- 담당: 기본 배정 **[시니어 직접 구현]**(CLAUDE.md 2026-11-15). 시니어는 구현 + 표적 테스트 1~2개 + 커밋 + 작업 브랜치 push까지, 전체 회귀·`LAYOUT_SHOTS` Q표·PR 생성·CI 대기·결과 파일은 주니어 4단계(`.team_docs/프롬프트_템플릿_4단계.md` §4)
- 범위 밖: 내비 메뉴 통합(UX1-1), 악기 연습실(UX1-2), NOTES(UX1-3), FEED 시안 복원(UX2-1), 운영 큐레이션 모달(UX2-2), **TAB 업로드 창 결함(P2·P3)·형식 확대** — UX0-T 결론 전에는 고치지 않는다. DB·API 경로·응답 필드 변경 없음

## 단계 표

| Step | 내용 | 담당 | 입력 → 결과 | 완료 기준 | 권장 effort | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| UX0-1 | 규칙·검사 개정 (문서 + 자동 검사) | 시니어 → 주니어 4단계 | 이 파일 §UX0-1 + 재검토 §3.3·§3.4·§4 → `결과/UX0-1.md` | 규칙 문서 개정, 신규 검사 실패 확인 → 기존 위반은 `known` 등록, `npm test` 통과(기존 실패 외 0), `shell.spec.js` 통과 | medium | **주니어 4단계 완료 · 머지 대기** (`step/UX0-1` `50590b5`, [PR #107](https://github.com/choise-hun/doloop/pull/107), `full-e2e` CI 통과) |
| UX0-2 | `lucide-react` 아이콘 부품 + 명시 수정(PLAYER 프리셋 · 운영 목록 · TRAILS) | 시니어 → 주니어 4단계 | 이 파일 §UX0-2 + 재검토 §1.3·§1.5·§1.7 → `결과/UX0-2.md` | 아래 §UX0-2 완료 기준 전부, `practice`·`log`·운영 관련 spec 통과, 4폭 스크린샷 Q1~Q13 | high | **주니어 4단계 완료 · 머지 대기** (`step/UX0-2` `1bda514` + 문서 갱신, [PR #108](https://github.com/choise-hun/doloop/pull/108), `full-e2e` CI 통과, Codex P2 해소·신규 리뷰 없음 — `결과/UX0-2.md` §5~§7) |
| UX0-T | TAB 존폐·PDF 변환 검토(결론 문서만, 코드 변경 없음) | 시니어 | 재검토 §6 D3 → `결과/UX0-T_TAB존폐검토.md` | 변환 경로 가능/불가 판정 근거, 폐기 시 삭제 범위·리소스 영향 | high | **완료**(2026-12-02, `step/UX0-T`, [PR #109](https://github.com/choise-hun/doloop/pull/109), 코드 변경 없음). **사용자 결정: 안 A TAB 폐기**, PDF는 NOTES에서 보기 + NOTES 형식 확대 → [진행_TX_TAB폐기_NOTES형식.md](../진행_TX_TAB폐기_NOTES형식.md) |

- UX0-1과 UX0-2는 **서로 의존하지 않는다.** 둘 다 최신 `main`에서 따로 브랜치를 만든다(PR 쌓기 금지). UX0-1의 신규 검사가 UX0-2에서 고치는 위반을 `known`으로 등록하므로, **나중에 머지되는 PR이 main을 반영하면서 해당 `known` 항목을 지운다.**
- 크기 메모: UX0-2는 파일 7개 상한을 넘을 수 있다(i18n 3개 포함). 사용자가 두 작업으로 범위를 지정했으므로 하나의 Step으로 두되 **커밋을 ① 부품 ② PLAYER ③ 운영·TRAILS로 나눈다.** diff가 700줄을 넘을 것 같으면 구현 전에 사용자에게 묻는다.

## UX0-1 규칙·검사 개정

브랜치 `step/UX0-1` (최신 `main`에서).

### 바꿀 것

| 파일 | 내용 |
| --- | --- |
| `.team_docs/rules/frontend-design.md` §2 | 버튼 위계를 4단계로(채움 / 아웃라인 / **아이콘 버튼 신설** / 글자). 아이콘 대응표(재검토 §3.3: 저장=세이브, 편집=연필, 설정=톱니, 목록=목록, 삭제=휴지통, 닫기=X, 추가=+, 확인=체크, 더 보기=⋯). 아이콘은 `lucide-react`에서만, 공통 부품을 통해서만 쓴다. 아이콘 버튼 32/40px 정사각·`aria-label`·툴팁 필수. 목록 행 오른쪽 끝 칩·아이콘 버튼 같은 높이(32px). **대화상자 표준**(재검토 §3.4: 닫기 X 우상단, 푸터 `취소` 없음, 대표 행동 1개 오른쪽, 삭제는 왼쪽 빨간 글자, 하위 동작이 대화상자를 닫지 않음). "전역 내비게이션" 절의 HOME 포함 순서·`PLAYER` A안 문구는 **이번에 고치지 않는다**(UX1-1 시안에서 결정) |
| `.team_docs/프론트_정렬규격.md` §6 | Q10~Q13 추가(재검토 §4.2). **시안 대조표 의무**(요소 \| 시안 \| 구현 \| 같음/다름·사유, 다름이 있고 사용자 승인이 없으면 Step 미완료)·**자가 채점 금지**(시안 HTML 캡처와 구현 캡처를 같은 폭으로 나란히 결과 파일에 첨부, 판정은 구현자가 아닌 시니어/사용자)·**문서 우선순위**(최신 확정 시안 > 화면 계약 > 구현 명세 > 이전 결정, 시안↔규칙 충돌은 구현 전에 묻고 임의 정규화 금지)·**레퍼런스 뼈대 표**(재검토 §3.6)·**운영 확인**(배포 후 핵심 과업 3개, 못 하면 "운영 미확인"). §10 바뀐 값 기록에 버전 추가 |
| `test/design_rules.test.js` | 새 DR: `lucide-react` import는 공통 아이콘 부품 파일에서만 허용(UX0-2 전에는 대상 0건이라 통과) |
| `test/e2e/support/layout-check.js` | ① 대화상자(`dialog`, `[role=dialog]`) 안 같은 부모 버튼들의 `border-radius` 계산값이 섞이면 실패(필↔사각 혼용 금지 규칙의 검사화). ② 글자 없는 `button`은 `aria-label`/`title` 필수 |
| `test/e2e/layout/shell.spec.js` | 하단 탭 라벨 한 줄 검사(390·360폭에서 탭 항목 높이 ≤ 한 줄 높이). **현재 6메뉴에서 `COMMUNITY`가 꺾이므로 실패 확인 후 `known` 등록**(정렬규격 §8-2, 해소 = UX1-1) |

### 순서

1. `git switch main` → `git pull --ff-only` → `git switch -c step/UX0-1`
2. 검사 먼저 작성 → 실패 확인(탭 라벨, 프리셋 대화상자 혼용) → 현존 위반은 `known`에 사유·해소 Step(UX0-2/UX1-1)과 함께 등록. 기준값 완화 금지
3. 규칙 문서 개정
4. 표적 확인: `npm test` · `npx playwright test test/e2e/layout/shell.spec.js`
5. 커밋 `docs(rules): UX0-1 …` / `test(layout): UX0-1 …` → `git push -u origin step/UX0-1` (PR은 주니어)

### 주니어 4단계에 넘길 것

전체 `npm test`·`npm run test:e2e`, 신규 검사로 새로 드러난 실패 목록을 `결과/UX0-1.md`에 표로(화면·규칙·해소 Step), PR(base main)·CI·리뷰.

## UX0-2 아이콘 부품 + 명시 수정

브랜치 `step/UX0-2` (최신 `main`에서). 모양은 사용자가 요구사항에 지정한 대로 하며 별도 시안을 만들지 않는다(구현 후 로컬 앱에서 직접 조작 확인).

### ① 부품

- `npm install lucide-react --save-exact`(루트 `package.json`, 다른 의존성처럼 정확한 버전 고정). 설치 전 최신 버전과 React 18.3 호환을 npm에서 확인
- `frontend/src/components/common/IconButton.tsx` + `.module.css`: 재검토 §3.3 아이콘 대응표의 9개만 내보내는 이름 있는 아이콘 맵 + `IconButton`(필수 `label` → `aria-label`·`title`, 크기 32/40, `--radius-block`, 테두리 없음, hover 옅은 면, 토큰 색만) + 대화상자 닫기 X 버튼. 새 CSS 변수 만들지 않음(DR-7)
- 번들: `lucide-react`는 이름 있는 import로만(트리 셰이킹). `npm run build` 전후 JS 크기 차이를 결과 파일에 적는다

### ② PLAYER (`frontend/src/pages/PracticePage.tsx`, 3500~3540행·3850행·4139~4190행 부근)

| 재검토 ID | 수정 |
| --- | --- |
| P4 | 구간 반복 줄의 `저장` 버튼 → 세이브 아이콘 버튼, 이름 "구간 프리셋 저장"(i18n ko·en·ja) |
| P5 | 프리셋 저장·덮어쓰기 대화상자: `취소` 버튼 제거 → 우상단 X, 푸터는 확인(필) 하나 |
| P6 | 프리셋 선택 시 글자 링크 `현재 구간으로 덮어쓰기 / 다른 이름 저장 / 삭제` → `덮어쓰기`(세이브)·`삭제`(휴지통) 아이콘 2개. `다른 이름 저장` 제거(기존 번역 키는 삭제하지 않고 사용처만 제거) |
| P7 | `크게 보기`를 하단 꼬리의 `라이트 \| 다크` 오른쪽으로 이동. 테마 토글은 `AppShell.tsx` 223~245행 `siteFoot`에 있으므로 플레이어 화면에서만 그 옆에 붙는 방법(AppShell 슬롯 prop 등)을 고른다. 저장 키 `ulp:playerWide`·961px 이상 조건은 유지 |

### ③ 운영 목록 · TRAILS

| 재검토 ID | 파일 | 수정 |
| --- | --- | --- |
| O1 | `frontend/src/components/ops/OpsFolders.tsx` | `사유 (감사 기록)` 입력칸 제거, 요청에는 기존 `reasonFor`(389행)가 만든 값을 그대로 보냄. API 계약(`reason` 1~200자) 변경 없음 |
| O3 | 같은 파일 | 목록 행 `편집` 글자 버튼 → 연필 아이콘 버튼, 상태 칩(초안·공개)과 같은 32px 높이·세로 가운데. **편집이 하단에 펼쳐지는 구조(O2)는 바꾸지 않는다**(UX2-2 시안) |
| T1 | `frontend/src/pages/LogPage.tsx` | 화면 달력 84일 → 28일(4주). `log.pageSub`·`log.titleCalendar` 문구 "최근 4주"(ko·en·ja). **커뮤니티 공개 범위·개인정보 문구의 "12주"(`community.logHint`, `privacy.secCommunityStreak`)는 서버 공개 계약이므로 바꾸지 않는다.** 달력 데이터가 서버에서 84일로 오는지 먼저 확인하고 화면에서 자르기만 한다 |
| T2 | 같은 파일 + `LogPage.module.css` | 탭과 요약 카드 사이 빈 띠 원인 확인(추정: 빈 `<p class="msg">` `min-height: 20px` + flex 간격, 438행). 문구가 있을 때만 자리를 차지하게. `log.spec.js`에 탭↔첫 카드 간격 약속 추가 |

### 완료 기준

- `lucide-react` 정확 버전 고정, DR(UX0-1에서 추가한 것이 머지돼 있으면) 통과
- 프리셋 대화상자 푸터에 필·사각 혼용 없음, 취소 버튼 없음, X로 닫힘·Esc로 닫힘·포커스 복귀
- 프리셋 선택 시 아이콘 2개만, 다른 이름 저장 없음, 덮어쓰기·삭제 동작은 기존과 같음(저장 API 호출 동일)
- 운영 화면에 `사유` 입력칸 없음, 저장·공개·삭제 요청 성공(로컬 mock 또는 dev 서버)
- TRAILS 달력 28칸, 빈 띠 없음
- 로컬 앱(`npm run dev:client` 또는 도커)에서 위 화면을 직접 조작해 확인, 결과 파일에 확인 항목 기록
- 4폭 스크린샷 Q1~Q13(UX0-1 미머지면 Q1~Q9 + Q10~Q13을 결과 파일에 수기로)

### 순서

1. `git switch main` → `git pull --ff-only` → `git switch -c step/UX0-2`
2. ① 부품 커밋 `feat(ui): UX0-2 lucide-react 아이콘 버튼 부품`
3. ② PLAYER 커밋 `fix(practice): UX0-2 구간 프리셋 저장 아이콘·대화상자 표준`
4. ③ 운영·TRAILS 커밋 `fix(ops,log): UX0-2 사유 입력 제거·편집 아이콘·TRAILS 4주`
5. 표적 확인: `npm test` · `npx playwright test test/e2e/layout/practice.spec.js test/e2e/layout/log.spec.js`
6. `git push -u origin step/UX0-2` (PR은 주니어)

## UX0-T TAB 존폐 검토 (대기)

사용자 결정(2026-12-02): PDF를 재생과 연동할 방법이 어떤 식으로도 없으면 TAB 기능 전부 폐기. PDF를 지금 쓸 수 있는 형식(alphaTab 1.9.0이 읽는 GP·MusicXML 등)으로 바꿀 수 있으면 그 방향을 검토. 폐기 시 남아 있는 것만으로 리소스를 쓰면 코드 삭제까지 고려.

확인할 것:
- PDF → MusicXML/GP 변환 경로(광학 악보 인식 OMR: 오픈소스·상용 서비스·API)가 **기타 TAB 보표**를 인식하는지, 정확도·비용·서버 실행 가능성(Cloud Run) — 공식 문서·실제 샘플로 확인
- 현재 TAB 자원 사용: `@coderline/alphatab` 로딩 방식(`frontend/src/lib/tabEngine.ts`는 type import — 동적 로드 여부), 번들 크기, 서버 `TabFileValidator.kt`·`TabSongService.kt`, 저장소 버킷, DB 컬럼, `PracticePage.tsx`의 TAB 분기
- 폐기 시 삭제 범위(프런트·서버·i18n·테스트·DB 마이그레이션 여부)와 기존 사용자 TAB 데이터 처리

## UX0-T 시니어 검토 기록 (2026-12-02 / win / Claude 시니어)

- 브랜치 `step/UX0-T`(main `6ad00a1`에서, PR #108 머지 확인 후). 결과 [결과/UX0-T_TAB존폐검토.md](../결과/UX0-T_TAB존폐검토.md). 코드·테스트·빌드 실행 없음(검토 세션 가드레일)
- 핵심 사실: ① 오픈소스 OMR(Audiveris)은 TAB 보표를 인식해 **제외**만 하고 전사하지 못한다 ② 상용(Scan2Notes·Soundslice·Tabtify)은 PDF 입력 서버 API 근거 없음 ③ alphaTab은 alphaTex 글자 악보를 읽으므로 AI 비전→alphaTex가 유일한 미검증 후보 ④ **`vite.config.ts` `tabAssets()`가 `sonivox.sf2`를 운영 빌드에서 빼므로 운영 TAB은 재생 불가**(`dist/at/soundfont` 없음, R3 미해결) ⑤ 남겨 두기 자원: `dist/at` 6.2MB, 전용 코드·테스트 약 2,650줄, `PracticePage` 분기 124줄
- 미확인: 운영 DB TAB 곡 수·버킷 사용량(조회 안 함), 운영 배포본 직접 재현
- 사용자 결정(2026-12-02): 영상 캡처 도구 원리 검토(결과 §6) → 안 D(유튜브+TAB 조각) 저작권 위험으로 철회 → **안 A 폐기 확정.** 후속은 [진행_TX_TAB폐기_NOTES형식.md](../진행_TX_TAB폐기_NOTES형식.md)(TX-1·TX-2 TAB 폐기, NF-1·NF-2 NOTES 형식 확대·이미지 zip)

## UX0-1 시니어 구현 기록 (2026-12-02 / win / Claude 시니어)

- 브랜치 `step/UX0-1` (main `1c1c4bc`에서) · 커밋 `6f97a35` · push 완료 · **PR 없음(주니어 4단계)**
- 시작 전 확인: `lucide-react` 최신 `1.85.0`(npm 레지스트리 `npm view`, 2026-12-01 갱신), peer `react ^16.5.1 || ^17 || ^18 || ^19` → React 18.3.1 호환. TRAILS 달력은 서버 `SessionService.DEFAULT_CALENDAR_DAYS = 84L`, 화면은 날짜 키로 조회만 하므로 화면에서 28일로 자르기만 하면 된다(UX0-2 T1)
- 규칙 문서: `.team_docs/`는 doloop git 밖(`~/config` 동기화)이라 원본 `~/config/redo/docs/rules/frontend-design.md`·`redo/docs/프론트_정렬규격.md`에 반영, config `9d4e9f3` push. (config 원본이 11-30 필/사각 혼용 금지 개정을 아직 안 받은 상태였어 함께 올라갔다)
  - `frontend-design.md` §2: 버튼 4단계(채움/아웃라인/**아이콘**/글자), 아이콘 대응표 9개(`Save Pencil Settings List Trash2 X Plus Check Ellipsis`), 아이콘은 `IconButton.tsx`에서만, 32/40px·`aria-label`·`title`, 목록 행 끝 칩·아이콘 32px, 대화상자 표준 5항. §4 검사표에 DR-10·G9a·G9b·UX01-T1·Q10~Q13. 전역 내비 절은 그대로(UX1-1)
  - `프론트_정렬규격.md` v2.0: §5-2 G9a·G9b, §6 Q10~Q13, §6-1 시안 대조표·자가 채점 금지·문서 우선순위, §6-2 레퍼런스 표, §6-3 운영 확인, §10 기록
- 검사(doloop 커밋):
  - `layout-check.js` **G9a**(대화상자 안 같은 부모의 상자 있는 버튼 곡률 혼용 → 실패), **G9b**(글자 없는 button에 `aria-label`/`aria-labelledby`/`title` 없음 → 실패). ID를 `G10`이 아닌 `G9a/G9b`로 한 이유: `ignored()`가 3글자 규칙을 앞 2글자 묶음으로 보므로 `G10`이면 `G1` 예외에 걸린다
  - `shell.spec.js` **UX01-T1**(390·360 탭 라벨 글자 범위의 줄 수 = 1). 셸 spec은 `layoutSuite`가 아니어서 같은 방식의 알려진 실패 표 `TAB_WRAP_KNOWN`(annotation `layout-known`, `LAYOUT_STRICT=1`이면 실패)을 spec 안에 뒀다
  - `design_rules.test.js` **DR-10**(`lucide-react` import는 `frontend/src/components/common/IconButton.tsx`에서만). 임시 위반 파일로 실패 확인 후 삭제
- 실패 확인 → 알려진 실패 등록(기준값 완화 없음):

  | 검사 | 화면·대상 | 현상 | 처리 | 해소 Step |
  | --- | --- | --- | --- | --- |
  | UX01-T1 | 하단 탭 390px | `PLAYER`(▶ 접두 포함)·`COMMUNITY` 2줄 | `TAB_WRAP_KNOWN` | UX1-1 |
  | UX01-T1 | 하단 탭 360px | 위 2개 + `CHORDS` 2줄 | `TAB_WRAP_KNOWN` | UX1-1 |
  | G9a | `share-dialog-compose` 4폭+다크 | `#episodeShareDialog` 푸터 `취소`(3px)+`게시하기`(필) | `share-dialog.spec.js` `known` | UX2-1 |
  | G9a | 플레이어 `#presetDialog` | `#presetDialogCancel`=3px, `#presetDialogSave`=필 | layoutSuite 상태가 아니라 등록 불필요(임시 탐침으로 실패 확인) | UX0-2 |
  | G9b | 전 화면 | 위반 0 | — | — |

- 표적 확인: `npx playwright test test/e2e/layout/` **716 passed / 7 failed** → G9a 5건(share-dialog) known 등록 후 재실행 7/7 통과, 나머지 2건(`FT home guestLocal 768px`·`FT practice-empty guest 390px`)은 `page.goto` 30초 타임아웃(8 worker 부하)으로 단독 재실행 통과. `shell.spec.js` 66/67 → 실패 `DS3-N3 768px`는 단독 재실행 통과(변경 전 main에서도 단독 통과). `npm test` **584/587**, 실패 3건은 기존(`CH-2c-1-1`·`CH-2c-3-2` Windows CRLF, `LA-1` 한글 잔존 — 검사 파일 변경을 되돌려도 실패)
- 범위 메모: 진행 파일 표에 없던 `test/e2e/layout/share-dialog.spec.js`에 known 1줄을 넣었다(순서 2 "현존 위반은 known 등록"의 대상이 새로 드러났기 때문)

## UX0-2 시니어 구현 기록 (2026-12-02 / win / Claude 시니어)

- 브랜치 `step/UX0-2` (main `1c1c4bc`에서, UX0-1과 별개) · 커밋 4개 `2cfc327` ① 부품 → `9ef9eab` ② PLAYER → `bc099b2` 번역 키 정리 → `e40591d` ③ 운영·TRAILS · push 완료 · **PR 없음(주니어 4단계)**
- diff: 18파일 +362/−206(lock 제외 +346/−206) — 700줄 미만이라 묻지 않고 진행
- ① `lucide-react` **1.85.0** 정확 고정(`package.json` 1줄, `engines` 줄 서식은 원래대로). `IconButton.tsx`(아이콘 9개 맵·`IconButton`·`DialogCloseButton`)+`.module.css`(새 CSS 변수 없음). 번들 JS 합계 **2,545,360 → 2,551,382 B (+6,022 B)**(`du -cb dist/assets/*.js`, 이름 있는 import 9개만)
- ② PLAYER
  - P4: `#btnSavePreset` → 세이브 아이콘 40px, 이름·툴팁 `practice.presetSave`(ko '구간 프리셋 저장' 그대로, en 'Save Loop Preset', ja '区間プリセットを保存')
  - **주의(사용자 확인 필요):** 구간 반복 줄의 `#saveBtn`('저장')은 프리셋 저장이 아니라 **진행 저장**(위치·구간·배속 `saveProgressNow`, 미추가 곡이면 '곡 추가')이다. 재검토 P4의 "현재 버튼은 구간 프리셋 저장 역할"과 실제 코드가 달라, 기능을 잘못 이름 붙이지 않도록 `#saveBtn`은 바꾸지 않았다. 없앨지·자동 저장으로 대신할지는 UX1-2(PLAYER 시안)에서 결정
  - P5: `PresetNameDialog`·`ConfirmDialog`(덮어쓰기·삭제·루프 해제 확인 공용) 푸터 취소 제거 → 머리 우상단 X(`#presetDialogClose`, `#confirmDialogClose`). `PlayerDialog.tsx`에 선택 prop `closeLabel` 추가(표에 없던 파일이지만 `ConfirmDialog`의 틀이라 필요). 다른 PlayerDialog 사용처(제목·곡 편집·이름 일괄 정리·SmartPaste)는 그대로 — 취소 버튼 남음, 다음 화면 Step 대상
  - P6: 선택 시 `#btnUpdatePreset`(세이브, '현재 구간으로 덮어쓰기')·`#btnDeletePreset`(휴지통, 새 키 `practice.presetDeleteLabel`) 2개. `다른 이름 저장` 제거. 진행 파일은 "번역 키는 유지"였지만 i18n `I0-6`(사전 키는 모두 소스에서 쓰임)이 실패하므로 `practice.presetSaveAs`·`practice.presetCancel`을 ko·en·ja에서 뺐다(`bc099b2`). 새 이름 저장은 프리셋 선택을 풀면 나오는 세이브 아이콘으로
  - P7: `AppShell` `footExtra` 슬롯 → 플레이어만 `#playerWideBtn`을 `라이트|다크` 오른쪽에(같은 높이 stretch·12px·직각 줄눈). `ulp:playerWide`·960 이하 숨김 유지. 헤더 `ppHeadBtns`는 [분류][곡 목록] 2개
  - 안 쓰게 된 CSS `.presetBtn`·`.presetDeleteBtn`·`.ppCtl` 덮어쓰기 규칙 삭제, `.dlgHead` 추가
- ③ 운영·TRAILS
  - O1: `#opsNewReason`·`#opsEdReason` 입력칸과 상태 제거, 요청 `reason`은 기존 `defaultReason(작업, 폴더)` 그대로(예: '이달의 곡 2026-12 정보 수정'). API 계약 무변경. `ops.spec.js`의 사용자 입력 사유 단언 2곳을 기본 사유로, '사유 빈칸이면 비활성' 단언은 입력칸이 없어져 삭제
  - O3: 행 끝 `.rowEnd` = 상태 칩(`.stateChip` 32px)+연필 `IconButton`(32px, `.opsFolderPick` 유지, 이름·툴팁 '<제목> 편집'), 행별 `data-align-group` `center-y, height`. 편집 영역이 아래 펼쳐지는 구조(O2)는 그대로
  - T1: `build84Days(today).slice(-28)`(`CAL_VIEW_DAYS`), 범위 문구 28일, 격자 12열 → **7열(한 줄 = 한 주, 칸 최대 48px, 왼쪽부터)**. `log.pageSub`·`log.titleCalendar` '최근 4주'(ko·en·ja). `community.logHint`·`privacy.secCommunityStreak`의 12주는 그대로
  - T2: 원인 = 빈 `#logMsg`(`.msg` `min-height: 20px`)가 `logContainer` `gap: 18px` 두 번 사이에 끼어 탭↔요약 카드 56px. 문구가 있을 때만 렌더 → 18px(묶음 간격). `log.spec.js` `UX02-T1`(1280·390: 28칸·범위·한 줄 7칸·'최근 4주'·`#logMsg` 없음·탭↔첫 카드 ≤ 묶음 간격+1)
- 표적 확인
  - `npx playwright test test/e2e/layout/practice.spec.js test/e2e/practice-record.spec.js` **102 passed / 1 failed** → `UXR3-PL01 1150px` 단독 재실행 통과(병렬 부하)
  - `npx playwright test test/e2e/layout/log.spec.js test/e2e/ops.spec.js test/e2e/layout/settings.spec.js` **148 passed / 1 failed** → `FT settings userPro 1280px` `page.goto` 타임아웃, 단독 재실행 통과
  - `npm test` **583/586**, 실패 3건 기존(`CH-2c-1-1`·`CH-2c-3-2` CRLF, `LA-1`). `LA-1`은 `// …$` 정규식이 CRLF의 `\r` 때문에 주석을 못 지우는 Windows 오탐(main 676건). 이 브랜치의 신규 1건(`PracticePage.tsx` `footExtra` 안 `//` 한글 주석)도 같은 원인이라 LF인 CI에서는 걸리지 않는다
  - `npx tsc --noEmit` 오류 0, `npm run build` 성공
  - DR-10은 UX0-1 미머지라 이 브랜치에 없다 → 나중에 머지되는 쪽에서 `npm test`로 확인(실행 전에는 통과로 적지 않는다)
- 로컬 앱 직접 조작(빌드본 `node server.js` + mock, Playwright로 조작·캡처, 임시 spec은 삭제): 1280·1150·768·390 각각 — 프리셋 저장 대화상자 열기→Esc→세이브 아이콘으로 포커스 복귀, 프리셋 선택 시 아이콘 2개, 덮어쓰기 확인을 X로 닫으면 PUT 0회·확인하면 PUT 1회, 삭제 확인 DELETE 1회 후 세이브 아이콘 복귀, 961 이상 꼬리의 크게 보기 클릭 시 `data-wide=true`, 960 이하 숨김 — **8/8 통과**. 운영 목록은 `ops.spec` M2-4b 흐름으로 캡처. 캡처 `test-results/ux02-shots/`(커밋 안 함, 주니어가 다시 찍는다)
- 시니어가 본 캡처 메모(판정 아님, 자가 채점 금지 §6-1): 1280 TRAILS 달력이 7칸×48px로 왼쪽에 몰려 카드 오른쪽이 비어 보인다(Q2 후보). 칸 크기·정렬은 사용자 판정 뒤 조정
- 주니어 4단계에 넘길 것: 전체 `npm test`·`npm run test:e2e`, `LAYOUT_SHOTS=1`로 practice·log·settings(운영) 4폭+다크 Q1~Q9 + Q10~Q13 수기(시안 자리에 §UX0-2 요구사항 문장), `결과/UX0-2.md`(번들 수치·조작 확인 표·요구사항↔구현 대조표), PR(base main)·CI(`full-e2e` 라벨 — 화면 spec 변경)·리뷰. UX0-1이 먼저 머지되면 main 반영 후 DR-10 실행

## 주니어 인계 멘트

```text
# Gemini (주니어) — UX0-1 4단계 전체 회귀·결과 파일·PR/CI 정리
.team_docs/프롬프트_템플릿_4단계.md §4 지시대로 진행한다. 진행 파일 개발산출물/진행_UX0_기반정리.md §UX0-1 시니어 구현 기록을 먼저 읽는다.
목표: step/UX0-1(6f97a35)의 G9a·G9b·UX01-T1·DR-10 검사를 전체 회귀로 확인하고 PR을 올린다(규칙 문서는 ~/config 9d4e9f3, doloop 커밋 없음).
기준: 정렬규격 v2.0 §5-2·§8-2, 기준값 완화 금지, 새로 드러난 실패는 known 등록(화면·규칙·해소 Step 표)만 하고 제품 코드는 고치지 않는다.
선행 조건: gh 계정 choise-hun, origin/step/UX0-1 체크아웃, 미커밋 문서 3개(재검토·진행 파일·인수인계 메모)는 시니어 지시 전 커밋하지 않는다.
범위: test/ 검사 파일과 개발산출물/결과/UX0-1.md만. 제품 코드·.team_docs 수정 금지.
완료 기준: npm test(기존 CH-2c×2·LA-1 외 0)·npm run test:e2e 결과, 신규 실패 표, PR(base main)·full-e2e CI 통과·리뷰 처리 기록.
Git 처리: 결과 파일 커밋 → push → PR 생성 → gh pr checks --watch → 진행 파일 상태 갱신, 머지는 사용자.
```

```text
# Gemini (주니어) — UX0-2 4단계 전체 회귀·4폭 Q1~Q13·결과 파일·PR/CI 정리
.team_docs/프롬프트_템플릿_4단계.md §4 지시대로 진행한다. 진행 파일 개발산출물/진행_UX0_기반정리.md §UX0-2 시니어 구현 기록을 먼저 읽는다.
목표: step/UX0-2(e40591d) 아이콘 부품·프리셋 아이콘/대화상자 X·크게 보기 꼬리 이동·운영 사유 제거/편집 아이콘·TRAILS 4주를 전체 회귀와 스크린샷으로 확인하고 PR을 올린다.
기준: frontend-design §2 버튼 4단계·대화상자 표준, 정렬규격 §6 Q1~Q13(Q10~Q13 수기, 판정은 시니어·사용자 — 자가 채점 금지).
선행 조건: gh 계정 choise-hun, origin/step/UX0-2 체크아웃, UX0-1이 먼저 머지됐으면 main 반영 후 DR-10 포함 npm test.
범위: 회귀 실패의 테스트 단언 정정과 개발산출물/결과/UX0-2.md만. 제품 동작 변경이 필요하면 멈추고 시니어에게 넘긴다.
완료 기준: npm test·npm run test:e2e·LAYOUT_SHOTS=1 practice/log/settings 4폭+다크 Q표, 번들 +6,022B 기록, PR(base main)·full-e2e CI 통과·리뷰 처리.
Git 처리: 결과 파일 커밋 → push → PR 생성 → gh pr checks --watch → 진행 파일 상태 갱신, 머지는 사용자.
```

## 겪은 문제

- 탭 라벨 꺾임이 진행 파일 예상(COMMUNITY 1개)보다 많았다(PLAYER·CHORDS). 원인은 같다(6칸 폭) → 모두 UX1-1로 해소
- UX0-2 i18n: "번역 키 유지" 지시와 `I0-6`이 충돌 → 검사를 따라 키 삭제
- Windows 8 worker 병렬 실행에서 `page.goto` 30초 타임아웃이 무작위로 1~2건 난다. 단독 재실행으로 확인하고 결과에 둘 다 적는다
- `프론트_정렬규격.md`·`frontend-design.md`의 git 원본은 doloop이 아니라 `~/config/redo/docs/`다. 규칙만 고치는 Step은 doloop 커밋에 문서가 남지 않으니 config 커밋 해시를 함께 적는다

## 다음 세션 시작 지시

이 작업은 끝났다. 남은 범위: 화면 시안 작업(UX1-1 내비 통합 / UX1-2 PLAYER / UX1-3 NOTES / UX2-1 FEED / UX2-2 운영 모달 / TRAILS 달력 쏠림 보정)은 [UIUX_전면재검토.md](../UIUX_전면재검토.md) §7 실행 순서에서, TAB 폐기·NOTES 형식 확대는 [진행_TX_TAB폐기_NOTES형식.md](../진행_TX_TAB폐기_NOTES형식.md)에서 이어 간다.
