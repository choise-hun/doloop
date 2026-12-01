# CV-3 결과 — 커뮤니티 홈 A안 · 내부 검색 · 글래스 `<>` 레일 · 담기 연동 · 플래그 오픈

> 입력: [명세/커뮤니티_부활_구현명세.md](../명세/커뮤니티_부활_구현명세.md) (§4.3~§4.5·§5·§6.2·§6.3) · [완료/진행_커뮤니티_부활.md](../완료/진행_커뮤니티_부활.md)
> 기준: `main` `93553ee` (PR #84 머지) | 작업 브랜치: `feat/CV-3-community-revival-ui`
> 담당: 시니어 구현(2026-12-01 Codex) → 시니어 임시 운용(Gemini) 마무리·전체 회귀·시각 검토·문서·PR/CI(2026-12-01 Windows)

## 1. 구현 요약

- **커뮤니티 홈 A안 및 실시간 내부 검색 (`CommunityPage.tsx`, `CommunityPage.module.css`, `CurationRows.tsx`):**
  - `모두` 탭 선반 순서를 `검색 → RE:DO 큐레이션(--fill1) → 이달의 곡(--fill2) → 최근 공유된 연습 기록(--fill3) → 쇼케이스 → 팔로잉`으로 재배치(데이터 없는 선반 자동 숨김).
  - `#communitySearchBand` 실시간 내부 검색: 250ms 디바운스, `AbortController`, `searchSeqRef`, `auth.getUser()?.id === uid` 가드로 지연 응답·계정 전환 레이스 차단. 검색 중 `#communityMainSections` 숨김, 검색어 삭제 즉시 복원, 수록곡 일치 시 `.matchTag`(`일치 곡: ...`) 배지 및 커서 `더 보기`·오류 재시도(기존 카드 보존) 구현.
- **공용 가로 레일 및 글래스 오버레이 `<>` (`CommunityParts.tsx`, `Community.module.css`, `EpisodeLogFeed.tsx`, `EpisodeLogFeed.module.css`):**
  - 공용 `RailScroller`를 커뮤니티 폴더/이달의 곡/검색 결과/최근 공유된 연습 기록 및 홈 `#discover` 가로 레일에 적용.
  - 기본 가로 스크롤바 전면 숨김(`scrollbar-width: none`, `-ms-overflow-style: none`, `::-webkit-scrollbar { display: none }`), `44×44px` 원형 글래스모피즘 `<` `>` 버튼(`color-mix(in srgb, var(--paper) 78%, transparent)` + `backdrop-filter: blur(10px)`)을 이동 가능 방향에만 노출.
  - DS2 `--radius-block`(3px), `--spine-width` 적용, 원시 색상·중간 곡률·인라인 `style` 0건.
- **곡 단위 담기 API(`pickSong`) 연동 (`QuickAddSheet.tsx`, `FolderSheet.tsx`, `EpisodeLogCard.tsx`, `EpisodeLogCard.module.css`):**
  - 이달의 곡 빠른 추가(`monthly_pick`), 공개 폴더 부분 선택 추가(`curated` / `monthly_pick` / `user_folder`), 타인 게시물 카드 `곡 담기`(`episode`, `postId`) 모두 `POST /api/v1/community/songs/pick` 연동(계정 전환/닫힘 지연 응답 폐기, 한도 초과 403·미존재 404 안내).
- **다국어(i18n) 및 플래그 오픈 (`ko.mts`, `en.mts`, `ja.mts`, `features.ts`):**
  - 명세 §4.4 18개 키를 `ko`/`en`/`ja` 3종 사전에 동시 반영(미사용 키 0건).
  - `COMMUNITY_DEFAULT = true` 전환 및 `localStorage('ulp-feature-community')` `'0'`/`'1'` 양방향 오버라이드 지원.
- **테스트 (`test/e2e/support/mock-app.js`, `community-fixtures.js`, `cm-ui.spec.js`, `community.spec.js`, `layout/community.spec.js`, `layout/ui-polish.spec.js`):**
  - `CV3-E1`~`CV3-E5`, `CV3-L1` 추가 및 `opts.community === false` → `'0'` 오버라이드로 기존 `UP-1`·`UP-2` 숨김 회귀 보존.

## 2. 검증 결과

### 시니어 표적 검증 (2026-12-01 Codex)
- `npm run build`: 통과.
- Git LF 기준 지정 Node 테스트(`m223_community`, `design_rules`, `security`, `i18n`): **56/56 통과** (`test-results/cv3-node-lf.log`).
- 핵심 E2E(`layout/community`, `layout/ui-polish`, `layout/shell`, `community`, `cm-ui`): `286 passed / 2 failed` 후 실패 2건(`SR-14`, `FT community-search communitySearchEmpty 768px`) 및 `CV3-L1` 3종·`DS21-N3` 재실행 **6/6 통과** (`test-results/cv3-targeted-rerun.log`).
- Codex 세션은 `usage_limit_exceeded`로 마지막 보조 E2E 대기 중 중단되어 잔여 프로세스 정리 후 이어서 전체 회귀를 완료함.

### 최종 전체 회귀 검증 (2026-12-01 Windows Gemini 임시 운용)

| 명령 | 실제 결과 | 비고 |
| --- | --- | --- |
| `git diff --check` | **통과** (공백 오류 0건) | 22개 파일 명세 §6.3 범위 일치 |
| `npm run build` | **통과** (`tsc --noEmit && vite build`, 256 modules, 5.90s) | 기존 번들 크기 경고만 출력 |
| `.\gradlew.bat test --no-daemon` | **BUILD SUCCESSFUL** (15s, UP-TO-DATE) | 백엔드 무변경 (CV-1/CV-2에서 50 suites / 466 tests 통과) |
| `npm test` (Windows CRLF 작업 트리) | **566 pass / 3 fail** (569 tests, 0 skipped) | Windows CRLF 기존 차이 3건(`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`); LF 환경 지정 테스트 56/56 및 Linux CI에서 전수 검증 |
| `LAYOUT_SHOTS=1 npx playwright test -c test-results/cv3-playwright.config.js test/e2e/layout/{community,home,shell,profile}.spec.js --workers=2` | **226 passed / 0 failed** (2.0m) | 4폭 + 다크 스크린샷 생성 및 G0~G8·A1 전수 통과 |
| 전체 E2E (`npx playwright test -c test-results/cv3-playwright.config.js --workers=2`) | **1,073 passed / 5 failed** (1,078 tests, 11.3m) | 병렬 타임아웃 3건(`FT settings userGrace 390px`, `NAVG-4`, `FT ch-b-keyboard-progression guest 1150px`)은 `--workers=1` 단독 재실행 **3/3 통과**. 나머지 2건(`NA-4` Windows 클립보드 `\r\n`, `xss.spec.js E10` 로컬 Chrome `notes.html` CSP)은 CV-3 무변경 영역이며 Linux CI(`full-e2e`)에서 최종 확인 |

### 4폭 + 다크(`1280px`) 스크린샷 시각 검토 (`Q1`~`Q9`)

대상: `community-pro-communityPro` (`390·768·1150·1280·1280-dark`), `community-search-communitySearch` (`390·1280·1280-dark`), `community-owner-communityOwner-1280`, `home-curation-1280`.

| 항목 | 390px | 768px | 1150px | 1280px | 1280px 다크 | 비고 |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 대표 행동·위계 | ○ | ○ | ○ | ○ | ○ | `내 연습 공유하기` 유일 채움 CTA, A안 선반·스파인 위계 명확 |
| Q2 여백·정렬 균형 | ○ | ○ | ○ | ○ | ○ | 레일 카드 윗선 맞춤(`align-items: flex-start`), 헤더·탭·보조 링크 정렬 |
| Q3 겹침·가림 없음 | △ | △ | ○ | ○ | ○ | 390·768px `fullPage` 캡처 특성상 고정 하단 탭바가 첫 뷰포트 바닥에 겹쳐 찍힘(실제 스크롤·G2 검사 통과) |
| Q4 글자 잘림·줄바꿈 | ○ | ○ | ○ | ○ | ○ | 검색 `일치 곡` 배지 줄바꿈 및 카드 제목 말줄임 정상 |
| Q5 가로 스크롤 없음 | ○ | ○ | ○ | ○ | ○ | 페이지 가로 스크롤 0, 레일 기본 스크롤바 숨김 + 글래스 `>` 오버레이 확인 |
| Q6 빈·검색·오류 상태 | ○ | ○ | ○ | ○ | ○ | `communitySearch` / `communitySearchEmpty` / `communityOwner` 정상 |
| Q7 터치 크기·밀도 | ○ | ○ | ○ | ○ | ○ | 글래스 화살표 `44×44px`·탭·버튼 G7a 통과 |
| Q8 브랜드·톤 일관성 | ○ | ○ | ○ | ○ | ○ | DS2 `3px` 블록, `--fill1~3` 스파인, 쿨 라이트 통일 |
| Q9 다크 모드 대비 | — | — | — | — | ○ | 다크 모드 글래스 `>` 버튼·배지·텍스트 대비 명확 |

## 3. 명세 대비 차이 및 미실행 범위

- **명세 대비 차이:** 명세 §6.3 표제의 `12개`는 묶음 번호 기준이며 실제 열거 경로는 21개(제품 15 + 테스트 6)로, 열거된 경로 전체와 진행 문서를 반영함. `--spine-width`는 확정 시안과 동일한 `3px` 토큰을 사용함.
- **미실행 범위 (운영 이월):** 운영 `YOUTUBE_DATA_API_KEY` 설정, Cloud Scheduler `ulevelp-video-titles-refresh` 등록·실행, 운영 Cloud Run 배포, `담기 Top 5` 추후 확장은 별도 운영/후속 범위로 이월([상용 계획 §4](../../계획/상용_서비스_계획.md#4-유지보수외부-확인-대기-목록)).

## 4. PR 및 CI · 리뷰 상태

- **PR:** [#85](https://github.com/choise-hun/doloop/pull/85) (`feat/CV-3-community-revival-ui` → `main`, `full-e2e` 라벨, `mergeStateStatus: CLEAN`)
- **코드 반영 HEAD `8fb5f0c` CI ([run 46567015999](https://github.com/choise-hun/doloop/actions/runs/46567015999)):**
  - `Detect code changes`: **pass** (10s)
  - `Test (Node 22)`: **pass** (29s) — Linux LF 기준 전체 단위 테스트 통과
  - `E2E XSS & CSP (Playwright, spa)` (`full-e2e`): **pass** (14m 31s) — 1,078개 전체 E2E 통과
  - `Kotlin test (JDK 21)`: **skipped** (백엔드 변경 없음; 로컬 `.\gradlew.bat test --no-daemon` BUILD SUCCESSFUL)
  - `Docker build & smoke test`: **pass** (1m 54s)
  - `CI ok`: **pass** (2s)
- **리뷰 확인 (`8fb5f0c`):** 라인 코멘트 0건. `chatgpt-codex-connector[bot]`은 계정 사용량 한도(`usage limits for code reviews`)로 미실행(한도 복구 후 필요 시 `@codex review`로 재요청 가능).
