# LB-2 결과 — 개인 보관함 고도화 프론트 1 (Smart Paste · N:M 뱃지 · 아티스트별 뷰)

> 입력: [명세/LB_구현명세.md](../명세/LB_구현명세.md) (§2.1~§2.5, §3.5 `smartPasteFoot`, §3.6 LB-2 키 18개) · [진행_LB_개인보관함.md](../진행_LB_개인보관함.md) (§4)
> 기준: `main` `01d379e` | 작업 브랜치: `step/LB-2` (`c1aa582` 시니어 구현, `f3777e8` 인계 기록)
> 담당: 시니어 직접 구현(2026-12-01, Claude) → 주니어 4단계 전체 회귀·4폭 스크린샷·문서·PR/CI(2026-12-01, Gemini)

## 1. 구현 요약 (시니어 `c1aa582`, 주니어 제품·테스트 코드 무수정)

- **Smart Paste 순수 함수·ID 파서:**
  - `frontend/src/lib/smartPaste.mts` *(신규)*: `MAX_BATCH_VIDEO_IDS=50`, `parseMultipleYoutubeUrls`(`[\s,;]+`, 순서 유지 dedup, 잘림 수), `isMultiYoutubeInput`, `ARTIST_FOLDER_PREFIX`·`UNKNOWN_ARTIST_KEY`(`'__artist:'`), `buildArtistGroups`(제네릭).
  - `frontend/src/lib/youtubeId.mts` *(신규)*: `videoIdFrom` 본체(`parseYoutubeVideoId`). `security.ts`의 `export function videoIdFrom`은 위임만 수행해 기존 export 이름·동작 유지.
- **Smart Paste 모달 & 다이얼로그:**
  - `frontend/src/components/practice/SmartPasteModal.tsx` *(신규)*: 미리보기 칩(감지·신규·이미 보관함·한도 초과)·스크롤 목록(최대 148px)·50곡 초과 안내, 분류 라디오 3종(기존 분류 / 새 분류 / 지정 안 함), 비로그인 안내 + `[취소]`만 노출(API 0건), `busyRef`·`seqRef`·uid 대조 가드, `smartPasteFoot:center-y` 배치 약속.
  - `frontend/src/components/practice/PlayerDialog.tsx` *(신규)*: `PracticePage.tsx`의 `PlayerDialog` 분리 + 선택 인자 `footAlignGroup`, `DIALOG_FOCUSABLE` export.
- **플레이어 연동 · 소속 폴더 뱃지 · 아티스트별 뷰:**
  - `frontend/src/pages/PracticePage.tsx`, `PracticePage.module.css`: `#urlInput`·`#urlInput2` `type="text"` + `onPaste` 감지, `handleUrlSubmit` 판정 순서(`playlistUrlFrom` → `isMultiYoutubeInput` → `videoIdFrom`), 완료 후 `#syncState` 문구 + 분류 폴더 열기 + `loadSongList({silent})`, 곡 카드 소속 폴더 칩(최대 2개 + `+N`), 아티스트별 가상 폴더(렌더 시점 정규화·드래그 핸들 비활성).
  - `frontend/src/components/common/AppSelect.tsx`, `AppSelect.module.css`: `AppSelectOption.group?` 머리글(`li[role=presentation][data-group-head]`) 지원 및 키보드 ↑↓ 건너뛰기·높이 계산 반영(`tone`·`badge`·`meta`는 LB-3 범위로 미추가).
  - `frontend/src/lib/apiClient.ts`: `SongBatchResultDto`·`SongBatchBody`, `apiClient.songs.batch` (`POST /api/v1/songs/batch`).
  - `frontend/src/lib/i18n/{ko,en,ja}.mts`: LB-2 신규 키 18개(`practice.smartPaste*` 15 · `folderGroupMy` · `folderGroupArtist` · `artistUnknown`).
- **테스트:**
  - `test/lb2_smart_paste.test.js` *(신규)*: T2-1~T2-4.
  - `test/e2e/layout/practice-lb2.spec.js` *(신규)*: T2-5(붙여넣기·일괄 추가·분류 폴더 열림·칩 / 공백 구분 제출·새 분류 이름 필수·390px 푸터 / 한도 초과 미리보기·Esc 요청 0 / 비로그인 API 0 / 단일 URL 미가로채기), T2-6(390·1280), T2-7.
  - `test/e2e/layout/practice.spec.js`: SL1-01 폴더 선택지 열거 단언에 아티스트 그룹 항목·머리글 2개 반영.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-01, `c1aa582`, Node 24 · `npm run build` 후)
- `npx tsc --noEmit -p .`: 오류 0.
- `npm test`: 583 tests, pass 583, fail 0.
- `npx playwright test test/e2e/layout/practice-lb2.spec.js --repeat-each=3` (×3회): 24 passed ×3.
- `npx playwright test test/e2e/layout/practice.spec.js test/e2e/player-category.spec.js test/e2e/home-category.spec.js test/e2e/practice-record.spec.js`: SL1-01 단언 갱신 후 전체 passed.

### 주니어 4단계 최종 회귀 검증 (2026-12-01 macOS, 3-P 수정 반영 후)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `npx tsc --noEmit -p .` | **통과** (오류 0) | 타입 검사 이상 없음 |
| `npm test` (`node --test test/*.test.js`) | **58 suites, 583 tests, 583 pass, 0 fail, 0 skipped** (4.12s) | 기존 579 + LB-2 T2-1~T2-4(4건) |
| `npm run build` (`tsc --noEmit && vite build`) | **성공** (1.87s) | `dist/` 최신 빌드 반영 |
| `npm run test:e2e -- --workers=4` | **1099 passed, 0 failed** (5.7m) | 전체 E2E(3-P 회귀 3건 포함) 일괄 통과 |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js --grep "FT practice" --workers=1` | **21 passed** (19.0s) | 4폭(390·768·1150·1280) + 다크(1280) G0~G8 통과 |
| `git diff --check origin/main..HEAD` | **통과** (출력 없음) | 공백·줄바꿈·인코딩 이상 없음 |

```text
# npm test 끝부분
ℹ tests 583
ℹ suites 58
ℹ pass 583
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4119.35375
```

## 3. 4폭(390·768·1150·1280) + 다크 스크린샷 Q1~Q9 검토 (`practice-userData`)

> 캡처: `LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/practice.spec.js --grep "FT practice" --workers=1` → `test-results/layout-shots/practice-userData-{390,768,1150,1280}.png`, `practice-userData-1280-dark.png` 직접 열람 판정 (`○` 문제없음 / `△` 어색하지만 둠 / `×` 수정 필요).

| 질문 | 390px | 768px | 1150px | 1280px | 1280px 다크 |
| --- | --- | --- | --- | --- | --- |
| Q1 (시선·강한 채움 버튼 1개 위계) | ○ | ○ | ○ | ○ | ○ |
| Q2 (같은 위계 칸 사이 여백 균등) | ○ | ○ | ○ | ○ | ○ |
| Q3 (기준선 어긋남 없음) | ○ | ○ | ○ | ○ | ○ |
| Q4 (크기·굵기·모노 계기판 위계) | ○ | ○ | ○ | ○ | ○ |
| Q5 (빈 상태 다음 행동 안내) | ○ (`userEmpty`) | ○ (`userEmpty`) | ○ (`userEmpty`) | ○ (`userEmpty`) | — |
| Q6 (390 1칼럼 순서·768 빈 칸 없음) | ○ | ○ | ○ | ○ | ○ |
| Q7 (무채색 구조·포인트 색 절제) | ○ | ○ | ○ | ○ | ○ |
| Q8 (곡률 `--radius-block`/`--radius-card` 일관) | ○ | ○ | ○ | ○ | ○ |
| Q9 (다크 모드 경계·글자 대비) | — | — | — | — | ○ |

## 4. 명세 해석·차이 및 미실행 범위

- **진행 파일 §4.2 명세 해석 7건 대조 확인 (무수정 유지):**
  1. 곡 카드 뱃지 = 선택지 A(정렬 순 앞 2개 + `+N`, 지워진 분류 ID 제외, 미분류 칩 줄 없음, 인라인·서랍 모두 표시).
  2. `AppSelectOption.group`을 LB-2에서 선반영(`tone`·`badge`·`meta`는 LB-3 유지).
  3. 테스트 파일명 `test/lb2_smart_paste.test.js`(`npm test` `test/*.test.js` 패턴 호환).
  4. 실제 입력 id `#urlInput`·`#urlInput2` 유지.
  5. `handleUrlSubmit`에서 공백/구분자(`[\s,;]`) 포함 시 재생목록 판정 건너뛰어 다중 URL 오인 방지.
  6. 일괄 추가 완료 후 `#syncState` 문구 + 응답 `categoryId` 분류 폴더 자동 열기.
  7. `categoryIds` 병합 전수 점검 결과 단일 값 덮어쓰기 0건.
- **미실행 범위:** 로컬 E2E는 가짜 API(`mock-app.js`) 기반이며, 실제 Docker/백엔드 연동 수동 조작 및 `./gradlew test`(백엔드 소스 무변경, CI `Kotlin test`로 검증)는 로컬에서 미실행. PR 머지 및 운영 배포는 미실행.

## 5. PR 및 CI · 리뷰 상태

- **PR:** [#94](https://github.com/choise-hun/doloop/pull/94) (`step/LB-2` → `main`)
- **HEAD `24e098b` CI ([run 46637951192](https://github.com/choise-hun/doloop/actions/runs/46637951192)):**
  - `Detect code changes`: **pass** (5s)
  - `Test (Node 22)`: **pass** (48s)
  - `E2E XSS & CSP (Playwright, spa) (1)`: **pass** (1m 20s)
  - `Kotlin test (JDK 21)`: **skipped** (백엔드 소스 무변경)
  - `Docker build & smoke test`: **pass** (1m 48s)
  - `CI ok`: **pass** (3s)
- **시니어 3-P 판정 (`24e098b` 기준 Codex P2 3건)** — 모두 타당. `e89e45c` 위 로컬 작업 트리에 수정했으며 PR 반영과 수정 후 CI는 주니어 4단계에서 진행한다.
  1. 제목 일괄 정리의 초기 범위와 선택지에 아티스트 그룹을 반영했다. [리뷰](https://github.com/choise-hun/doloop/pull/94#discussion_r4753507253)
  2. Smart Paste 미리보기와 선택된 라디오를 대화창 Tab 순환에 반영했다. [리뷰](https://github.com/choise-hun/doloop/pull/94#discussion_r4753507263)
  3. 배치 응답에서 현재 곡의 `categoryIds`를 화면과 저장에 사용하는 ref에 반영했다. [리뷰](https://github.com/choise-hun/doloop/pull/94#discussion_r4753507277)
- 재현·검증 명령과 미검증 범위는 [진행_LB §5](../진행_LB_개인보관함.md#5-lb-2-pr-94-핀포인트-수정-및-4단계-인계-2026-12-01-codex)에 기록했다.
