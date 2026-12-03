# 결과 — TX-1 TAB 프런트·정적 자원·의존성 제거

- **브랜치 / 기준:** `step/TX-1` (base `main` `ed642f3`)
- **시니어 구현 커밋:** `2241a74` (TAB 곡 진입점·PLAYER 분기·업로드 창 제거) → `5cd1277` (alphaTab 의존성·`/at` 정적 자원·라이선스·TAB e2e 삭제, CSP 회수)
- **제품 코드 변경(주니어):** 없음 (전체 회귀·4폭 스크린샷·도커 로컬 확인 및 결과·진행·인수인계 문서 갱신만 수행)

## 1. 제거 기준 대조표

| 완료 기준 | 확인 방법 | 실제 결과 |
| --- | --- | --- |
| `@coderline/alphatab` 제거 | `Select-String -Path package.json,package-lock.json -Pattern "alphatab"` | 출력 0건(완전 제거) |
| `dist/at` 없음 | `npm run build` 후 `Test-Path dist/at` · `Get-ChildItem dist` | `False` (`dist/` 내 `assets`, `pdf`, `index.html`만 존재) |
| TAB 진입점 0 | `practice.spec.js` · `practice-empty-guest-*.png` · 도커 `/practice.html` 확인 | `#addTabBtn`/`[data-testid="tab-upload-btn"]` 0건, URL 폼 2열(`.urlAdd`) |
| 기존 TAB 곡 목록에서 안 보임 | `진행_TX_TAB폐기_NOTES형식.md` 시니어 확인 + `note-editor.spec.js` `TX-1` | 프런트가 `include=tab` 미전송, `note-editor.spec.js` `include=tab` 0회 단언 통과 |
| `npm test` · 전체 e2e 통과 | `npm test` · `npm run test:e2e` | `npm test` 583/586 통과(기존 Windows CRLF 3건), e2e 1149 + 재실행 7 통과(기존 Windows CRLF `NA-4` 1건 별건) |

## 2. 전체 회귀 검증 결과 (`5cd1277` 기준)

| 명령 | 결과 | 비고 |
| --- | --- | --- |
| `npm run build` | 통과 (`10.46s`, 0 errors) | `2446 modules transformed`, `dist/at` 없음 (`assets`, `pdf`, `index.html`) |
| `npm test` | **583 passed / 3 failed** (총 586) | 실패 3건은 기존 Windows CRLF 이슈(`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`) |
| `npm run test:e2e` | **1149 passed / 8 failed** (`4.5m`) | 7건(병렬 부하 `page.goto` 30s 타임아웃) `--last-failed` 재실행 **7 passed (`5.8s`)**, 1건은 기존 Windows 클립보드 CRLF 별건(`NA-4`) |
| `LAYOUT_SHOTS=1` (`practice`·`home`·`log`) | **167 passed / 4 failed** (`2.8m`) | 4건(30s 타임아웃) `--last-failed` 재실행 **4 passed (`4.5s`)** |

## 3. 4개 폭 스크린샷 관찰 (`LAYOUT_SHOTS=1`)

> `프론트_정렬규격.md` §6-1에 따라 구현/검증 측에서는 관찰 사실만 제출하고, 최종 판정(`○`/`△`/`×`)은 시니어·사용자가 결정한다.
> 캡처 경로: `test-results/layout-shots/{practice-empty-guest,practice-userData,home-userData,log-userData}-{1280,1150,768,390}.png` 및 `practice-userData-1280-dark.png`

| 화면 | 관찰 내용 (390 · 768 · 1150 · 1280 · 1280-dark) |
| --- | --- |
| `practice-empty` (PLAYER 빈 상태) | 390·768·1150·1280 모두 URL 입력 폼(`.urlAdd`)이 `[https://youtu.be/… \| 열기]` 2열로 정렬됨. TAB 업로드 버튼·안내 없음. |
| `practice` (PLAYER 재생 상태) | 390 1열·768 1열·1150/1280 2열·1280 다크 모두 넘침·잘림 없이 정렬 유지. |
| `home` (HOME) | 390 1열·1280 2열(WEEKLY/RECENT/BETTER/VAULT) 모두 TAB 관련 항목·깨짐 없음. |
| `log` (TRAILS) | 390·1280 모두 TAB 관련 항목·깨짐 없음. |

## 4. 도커 로컬 검증 (`ulevelp-tx1-test`, `127.0.0.1:3101`)

- `docker build -t ulevelp-tx1-test .` 성공 (Stage 1~3 빌드 통과)
- `GET /api/health` → `200`
- `GET /at/alphaTab.mjs` → `404` (정적 자원 제거 확인)
- `GET /index.html` · `/log.html` · `/practice.html` · `/practice.html?song=old-tab-1` · `/notes.html` → 모두 `200`
- Playwright 도커 브라우저 확인(`mockApp` guest): `/index.html`, `/log.html`, `/practice.html`, `/practice.html?song=old-tab-1` 모두 `#root` 정상 렌더 및 `#addTabBtn`/`[data-testid="tab-upload-btn"]` 0건
- **참고:** 도커 내 `/note.html?doc=doc-1` 직접 스크립트는 mock 응답 형태 차이(`/api/v1/note-docs/:id`)로 셀렉터 대기 타임아웃이 발생했으며, 예전 TAB 타임스탬프 블록 보존(`PLAYER` 링크 숨김·저장 시 유지)은 `npm run test:e2e` 내 `note-editor.spec.js` `TX-1` 테스트 통과로 확인됨. 확인 후 테스트 컨테이너(`ulevelp-tx1-local`) 및 이미지(`ulevelp-tx1-test`) 정리 완료.

## 5. 미실행·남은 확인 범위

- **미실행:** Capacitor 앱 번들(`npm run build:app`), 실서버/운영 배포 확인(TX-1 머지 후 별도), 백엔드 TAB API/DB 정리(`TX-2` 범위).
- **PR · CI · 리뷰 상태:**
  - **PR:** [#110](https://github.com/choise-hun/doloop/pull/110) (`step/TX-1` → `main`, `full-e2e` 라벨)
  - **CI (`7425d67`):** [run 47006240185](https://github.com/choise-hun/doloop/actions/runs/47006240185) 전체 통과 (`Detect code changes`, `Test (Node 22)`, `E2E XSS & CSP (Playwright, spa)` 16/16 샤드, `Kotlin test (JDK 21)`, `Docker build & smoke test`, `CI ok`)
  - **리뷰:** 인라인 리뷰 코멘트 0건 (`chatgpt-codex-connector`는 사용량 한도 초과로 자동 리뷰 미수행)
