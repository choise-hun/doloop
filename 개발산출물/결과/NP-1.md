# NP-1 결과 — 3NPS 7포지션 엔진(JS·Kotlin)과 `/api/scale` `position` 추가

> 입력: [명세/E2-1_R2-2_3NPS_구현명세.md](../명세/E2-1_R2-2_3NPS_구현명세.md) (§3~6, §8.1~8.2) · [진행_E2-1_R2-2_3NPS.md](../진행_E2-1_R2-2_3NPS.md)
> 기준: `main` `cd14f34` | 작업 브랜치: `step/NP-1` (`941b66e` 문서·명세, `a3293e2` 시니어 구현)
> 담당: 시니어 직접 구현(2026-12-02, Claude) → 주니어 4단계 전체 회귀·JSON 비교·PR/CI·결과 정리(2026-12-02, Gemini)

## 1. 구현 요약 (시니어 `a3293e2`, 주니어 제품·테스트 코드 무수정)

- **JS·Kotlin 3NPS 엔진:**
  - `frontend/src/lib/engine/theory.mjs`: `NPS3` 상수, `nps3Supported(scaleId, tuningId)`, `scaleNps3(rootPc, scaleId, tuningId, position)`, `scaleNps3Seq(notes)` (`scaleBlockSeq`와 동일 35음, D3-B 최저 근음 시작·끝) 구현 및 export.
  - `src/main/kotlin/ulevelp/chord/ChordTheory.kt`: `Nps3Form`, `NPS3_SCALES`, `NPS3_TUNINGS`, `nps3Supported`, `scaleNps3`, `scaleNps3Seq` 구현 (JS와 1:1 계약).
- **`GET /api/scale` `position=1..7` 확장:**
  - `server.js`, `src/main/kotlin/ulevelp/routes/ChordRoutes.kt`: `circle` 우선 유지, `block`+`position` 동시 지정 400(`block 과 position 은 함께 쓸 수 없습니다`), `position` 범위(1~7)·`type`(`harmMinor`, `melMinor`)·`tuning`(`g6`) 400 검증(기존 `intParam` 1종 + 신규 3종), 200 응답(`nps`·`positions` 18·`sequence` 35, `nps.wideStrings` 줄 번호 변환). `server.js`의 `mapNote`를 블럭·3NPS 공용으로 상단 이동.
- **단위·API 테스트:**
  - `test/engine.test.js` (신규 2건): 168칸 판정표·§4.1 C조 14폼·불변식·합계 70/64/34·대표 4사례·`scaleNps3Seq`(35음)·미지원/예외, `/api/scale` `position` 200 및 400 문구 6종·기존 동작 유지.
  - `src/test/kotlin/ulevelp/ChordEngineTest.kt` (신규 2건): 동일 골든 문자열 168폼·불변식·합계 70/64/34·대표 4사례·`scaleNps3Seq`, `/api/scale` 200·400 문구 6종·기존 동작 유지.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-02, `a3293e2`)

- `node --test test/engine.test.js`: `tests 17 · pass 17 · fail 0`
- `./gradlew test --tests 'ulevelp.ChordEngineTest'`: `tests=21 failures=0 errors=0`
- `npx tsc --noEmit`: 종료 0

### 주니어 4단계 최종 회귀 검증 (2026-12-02 macOS, `step/NP-1`)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 585 tests, 585 pass, 0 fail, 0 skipped** (4.33s) | `engine.test.js` 포함 전체 통과 |
| `./gradlew test --rerun-tasks` | **52 suites, 483 tests, 0 failures, 0 errors, 0 skipped** (`BUILD SUCCESSFUL`, 1m 4s) | 로컬 Docker Testcontainers Postgres 포함 전체 통과 |
| `npx tsc --noEmit` | **통과** (오류 0) | 타입 검사 이상 없음 |
| §8.1-8 JS↔Kotlin 대표 4사례 JSON 비교 | **4/4 완전 일치** (`assert.deepStrictEqual` 통과) | `C P1` (`low`), `C P4` (`high`), `Gb P7` (`low`), `B P1` (`wide`) `harmMinor`/`g6` — `server.js`와 Ktor(`PORT=18099 ./gradlew run`) `/api/scale` 실제 응답 비교 |
| `git diff --check origin/main..HEAD` | **주의 1건 (시니어 기획 문서)** | `개발산출물/명세/E2-1_R2-2_3NPS_기획.md:283` EOF 빈 줄 (코드 파일 0건) |

## 3. 명세 대조 및 미실행 범위

- **명세 §8.1~8.2 대조:**
  - 168칸 판정표·C조 14폼·불변식·합계 `low=70 / high=64 / wide=34` 통과.
  - `scaleNps3Seq` 35음(D3-B, 최저 근음 시작·끝) 통과.
  - `/api/scale` 400 문구 6종(기존 `intParam` 3케이스 + 신규 3종) 및 200 응답(`nps`·`positions` 18·`sequence` 35) 통과.
  - 대표 4사례 JS↔Kotlin HTTP JSON 응답 1:1 일치 직접 확인.
- **미실행 범위 (NP-2 및 운영 단계):**
  - `ChordsPage.tsx`·i18n·Playwright e2e 화면 구현 및 테스트(NP-2 범위).
  - PR 머지 및 운영 배포.

## 4. PR 및 CI · 리뷰 상태

- **PR:** [#96](https://github.com/choise-hun/doloop/pull/96) (`step/NP-1` → `main`)
- **HEAD `2b10a77` CI (6/6 통과):**
  - `CI/Detect code changes`: **pass** (6s)
  - `CI/Test (Node 22)`: **pass** (52s)
  - `CI/E2E XSS & CSP (Playwright)`: **pass** (1m 40s)
  - `CI/Kotlin test (JDK 21)`: **pass** (3m 13s)
  - `CI/Docker build & smoke test`: **pass** (1m 52s)
  - `CI/CI ok`: **pass** (2s)
- **리뷰 (`2b10a77` 기준 `chatgpt-codex-connector`):** ✅ Completed (`has_any_findings: false`, 인라인 리뷰 코멘트 0건). [코멘트](https://github.com/choise-hun/doloop/pull/96#issuecomment-7317208223)
