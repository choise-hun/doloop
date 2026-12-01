# NP-2 결과 — CHORDS 스케일 탭 3NPS 7포지션 선택·정보·넓은 운지 안내

> 입력: [명세/E2-1_R2-2_3NPS_구현명세.md](../명세/E2-1_R2-2_3NPS_구현명세.md) (§7, §8.3, §9) · [진행_E2-1_R2-2_3NPS.md](../완료/진행_E2-1_R2-2_3NPS.md) · [NP-1 결과](NP-1.md)
> 기준: `main` `dc40098` | 작업 브랜치: `step/NP-2` (시니어 구현 `9c841aa`·문서 `62adc44`·`2732ab2`)
> 담당: 시니어 직접 구현(2026-12-02, Claude) → 주니어 4단계 전체 회귀·4폭 Q1~Q9·PR/CI·문서 정리(2026-12-02, Gemini)

## 1. 구현 요약 (시니어 `9c841aa`, 주니어 제품·테스트 코드 무수정)

- **CHORDS 스케일 탭 3NPS UI (`frontend/src/pages/ChordsPage.tsx`, `ChordsPage.module.css`):**
  - 확정안 D1-A(같은 자리 교체)·D2-②(문구만)·D3-B(최저 근음 시작) 반영.
  - 상태 `scNps`(기본 `1`, `scBlock`과 분리) 및 렌더 타임 정규화 `scNpsOn = !isKeyboard && CT.nps3Supported(scType, selectedTuning)`, `scEffNps`, `scNpsForm` 추가.
  - 활성 폼 일반화(`scActiveForm = scActiveBlockObj || scNpsForm`)로 창 자동 맞춤(`lo-1 ~ hi+1`)·재생 순서(`scaleBlockSeq`, 35음)·지판 표시(`press`/`ctx`/`lowestRoot`/`NeckSvg block`) 공용 연결.
  - `#sc-nps`(P1~P7 + 전체 지판, `data-nps="0..7"`, `aria-pressed`, `data-align-group="scBoardFlow:left,right"` / `scBlocks:height`), `#sc-nps-info`(`octave=high`면 `· 12프렛 위 배치`), `#sc-nps-wide`(`role="note"`, `--line` 왼쪽 막대·`--cream`·`--ink`, 새 색·토큰 없음), 범례 `3NPS 포지션 폼` 교체.
- **타입 래퍼 및 다국어:**
  - `frontend/src/lib/musicEngine.ts`: `Nps3Form` 타입 및 `CT.nps3Supported`·`scaleNps3`·`scaleNps3Seq` 노출.
  - `frontend/src/lib/i18n/{ko,en,ja}.mts`: 명세 §7.7 키 8개 추가 및 `chords.cagedMinorNotice` 문구 갱신.
- **테스트:**
  - `test/e2e/chords_caged.spec.js`: `g6` 두 단음계 기대값을 `#sc-block`/`#sc-block-msg` 숨김 + `#sc-nps` 보임 + 폼 띠 1개로 갱신(명세 §8.3).
  - `test/e2e/chords_nps.spec.js` (신규 5건): P1 기본·18음 좌표 일치·전체·스케일 전환 유지, C P4 `13~19 · 12프렛 위 배치`, B P1 넓은 운지 문구(`3번줄 7→11`)·칩/지판 표시 없음, `b6`/`g7` 폴백·`major` CAGED·키보드 숨김, 재생 `now` `seq[0]` → `seq[1]`(`page.clock`).
  - `test/e2e/layout/chords.spec.js`: `NP-2 3NPS 선택기 배치·모양` 4폭 및 `chords-scale-nps`·`chords-scale-nps-wide` 추가, `chords-scale-unsupported`는 `b4`로 이동.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-02, `9c841aa`)

- `npm run build` 후 `npx playwright test test/e2e/chords_nps.spec.js test/e2e/chords_caged.spec.js test/e2e/layout/chords.spec.js`: `chords_nps` 5 passed 포함 표적 통과.
- `npx tsc --noEmit`: 종료 0
- `node --test test/i18n.test.js test/design_rules.test.js`: 23/23 통과, `node --test test/r2_chords.test.js`: 10/10 통과.
- `LAYOUT_SHOTS=1 … -g "chords-scale-(nps|unsupported)"`: 12 passed.

### 주니어 4단계 전체 회귀 검증 (2026-12-02 macOS, `step/NP-2`, `9c841aa`)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 585 tests, 585 pass, 0 fail, 0 skipped** (4.16s) | 전체 단위·보안·i18n·디자인 규칙 통과 |
| `./gradlew test --rerun-tasks` | **52 suites, 483 tests, 0 failures, 0 errors, 0 skipped** (`BUILD SUCCESSFUL`, 58s) | Kotlin 무변경, 로컬 Docker Postgres 포함 전체 통과 |
| `npx tsc --noEmit && npm run build` | **통과** (오류 0, 2.19s) | Vite 프로덕션 번들 빌드 성공 |
| `npx playwright test` | **1127 passed, 0 failed, 0 skipped** (2.3m) | `chords_nps` 5건·`chords_caged`·`layout/chords` 포함 전체 E2E·레이아웃 통과 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/chords.spec.js -g "chords-scale-(nps|unsupported)"` | **12 passed, 0 failed** (12.0s) | 4폭(390·768·1150·1280) × 3상태(`nps`, `nps-wide`, `unsupported`) 캡처 및 Q1~Q9 검토 |
| `git diff --check origin/main..HEAD` | **통과** (공백/EOL 오류 0건) | — |

## 3. 4폭 스크린샷 Q1~Q9 검토 (`chords-scale-nps`, `chords-scale-nps-wide`, `chords-scale-unsupported`)

검토 대상 PNG (`test-results/layout-shots/`):
- `chords-scale-nps-guest-{390,768,1150,1280}.png` (C Harmonic Minor P4 · `12프렛 위 배치`)
- `chords-scale-nps-wide-guest-{390,768,1150,1280}.png` (B Harmonic Minor P1 · `넓은 운지 · 손 이동 필요`)
- `chords-scale-unsupported-guest-{390,1280}.png` (`b4` 미지원 폴백 + 새 안내 문구)

| 질문 | 390 | 768 | 1150 | 1280 | 비고 |
| --- | --- | --- | --- | --- | --- |
| Q1 첫눈에 주 대상·강한 채움 버튼 1개 | ○ | ○ | ○ | ○ | 지판 폼과 `재생` 주 CTA 필 버튼 1개가 명확히 구분됨 |
| Q2 같은 위계 칸 여백 균형 | ○ | ○ | ○ | ○ | 지판·선택 칩·범례·설정 패널 간 여백 균일, 큰 빈 덩어리 없음 |
| Q3 기준선 어긋남 | ○ | ○ | ○ | ○ | `#sc-nps` 칩(`P1`~`P7`, `전체 지판`) 좌우선·높이(44px) 정렬 일치 |
| Q4 크기·굵기·계기판·명도 위계 | ○ | ○ | ○ | ○ | 제목·지판·포지션 정보(`mono`)·넓은 운지 안내 위계 명확 |
| Q5 빈 상태/미지원 안내 | ○ | ○ | ○ | ○ | `b4` 미지원 시 CAGED 칩 비활성 + 새 안내 문구로 전체 지판 이유 안내 |
| Q6 390 한 칼럼·768 열 구성 | ○ | ○ | ○ | ○ | 390에서 칩 2줄(`P1`~`P6` / `P7`·`전체 지판`) 자연 줄바꿈, 768 이상 1줄 |
| Q7 무채색 구조·포인트 색 절제 | ○ | ○ | ○ | ○ | `#sc-nps-wide`는 `--line` 막대+`--cream`+`--ink`만 사용(주황/경고색 미사용) |
| Q8 곡률(`3px`/필)·1px 줄눈·12px 스파인 | ○ | ○ | ○ | ○ | 칩·패널 `--radius-block`(3px), 스파인·줄눈 일관 |
| Q9 다크 모드 경계·대비 | — | — | — | — | `chords-scale-nps` 상태의 `dark` 옵션 미지정으로 별도 다크 캡처 미실행(기존 `chords-scale-guest-1280-dark`만 존재) |

## 4. 미실행 범위 (사용자 확인 항목)

- **로컬 앱 직접 조작 및 대표 4사례(`C P1`·`C P4`·`Gb P7`·`B P1`) 실연주 확인** (명세 §10): 사용자 확인 항목으로 남김.
- **`chords-scale-nps` 다크 모드 전용 스크린샷**: `chords.spec.js`의 `chords-scale-nps` suite에 `dark` 설정이 없어 미실행.
- **PR 머지 및 운영 배포**: 사용자 승인 범위 밖(수동 진행).

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#97](https://github.com/choise-hun/doloop/pull/97) (`step/NP-2` → `main`)
- **CI (`1d0e100` 기준, 5 pass · 1 skipped):**
  - `CI/Detect code changes`: **pass** (10s)
  - `CI/Test (Node 22)`: **pass** (51s)
  - `CI/E2E XSS & CSP (Playwright)`: **pass** (1m 39s)
  - `CI/Kotlin test (JDK 21)`: **skipped** (Kotlin 무변경 — 로컬 `./gradlew test --rerun-tasks` 52 suites / 483 tests 통과)
  - `CI/Docker build & smoke test`: **pass** (2m 24s)
  - `CI/CI ok`: **pass** (5s)
- **리뷰 (`chatgpt-codex-connector`, `d55ab89` PR opened 기준):** ✅ Completed (`has_any_findings: false`, 인라인 리뷰 코멘트 0건). 이후 `1d0e100` 및 이 문서 갱신은 문서 변경만 포함.
