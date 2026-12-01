# AU-2 결과 — 공용 UI + 다국어 + E2E + 4폭 (주니어 4단계)

- **브랜치:** `feat/AU-2-email-auth-ui` (시니어 구현 커밋 `fa47eeb`, base `main` `1012867`)
- **PR:** [#91](https://github.com/choise-hun/doloop/pull/91) (`full-e2e` 라벨)

---

## 1. 주니어 4단계 수정 내역 (자체 검증 및 리뷰 반영)

1. **`I0-6` 정적 검사 해소 (`56ac310`):**
   - `frontend/src/components/account/AuthPanel.tsx:328`: `placeholder="auth.passwordConfirmPlaceholder"` → `placeholder={'auth.passwordConfirmPlaceholder'}`로 수정해 `I0-6` 정적 키 검사와 일치시킴.
   - `frontend/src/lib/i18n/{ko,en,ja}.mts`: `AuthPanel` 이관 후 미사용 키가 된 `'settings.loginFailed'` 제거.
2. **`i18n-lang` 390px `[ja]` 간격 스케일 수정 (`56ac310`):**
   - `frontend/src/components/account/AuthPanel.module.css:42,148`: `.methodRow`의 `gap: 8px`가 간격 스케일(`[6, 12, 16]`) 밖(`8`)으로 검출되어 `gap: 12px`로 수정.
3. **PR #91 Codex 리뷰 P2 반영 (최신 커밋):**
   - [P2 코멘트](https://github.com/choise-hun/doloop/pull/91#discussion_r4750611638) — `frontend/src/pages/SettingsPage.tsx`의 `AuthMethods`가 `AuthPanel`의 `onPendingChange`를 연결하지 않아 비밀번호 변경/등록 제출 중에도 토글 버튼이 활성화되던 경합을 `panelBusy` 상태 연결 및 `locked = busy || panelBusy` 잠금으로 해소.

---

## 2. 전체 회귀 및 표적 검증 (로컬 Windows, 2026-12-01)

| 명령 | 결과 | 비고 |
| --- | --- | --- |
| `npm run build` | **통과** | `tsc --noEmit && vite build` 오류 0 (`✓ built in 6.00s` 등) |
| `npm test` | **575 pass / 4 fail** (수정 전) → **`I0-6`·`LB-1~5`·`DR-1~9` 32/33 pass** | 수정 전 실패 4건 중 `I0-6`은 해소 완료. 나머지 3건(`CH-2c-1-1`, `CH-2c-3-2`, `LA-1`)은 Windows `core.autocrlf=true` CRLF 환경 차이(`main` 기준선과 동일). 최종 Node 판정은 Linux CI 통과로 확인 |
| `.\gradlew.bat test` | **통과** | `BUILD SUCCESSFUL in 9s` (AU-2는 백엔드 변경 없음) |
| `LAYOUT_SHOTS=1 npx playwright test test/e2e/auth-email.spec.js test/e2e/layout/settings.spec.js test/e2e/layout/shell.spec.js` | **170/170 통과** (`58.2s`) | 4폭(390·768·1150·1280) + 다크 캡처 완료 |
| `npm run test:e2e` | **1084/1088 통과** (`21.3m`) + **실패 수정·표적 재검증 통과** | 실패 4건 중 `[ja] 390px .methodRow gap 8` 수정 후 `i18n-lang`·`auth-email`·`settings` **110/110 통과**, 타임아웃 2건(`viewer 768px`, `SR1-6`) 표적 **2/2 통과**, `NA-4` 클립보드 `\r\n`은 Windows 환경 차이 |
| P2 수정 후 표적 E2E (`auth-email` + `layout/settings`) | **105/105 통과** (`37.4s`) | `onPendingChange` 잠금 반영 후 최종 확인 |

---

## 3. 4폭(390·768·1150·1280px) + 다크 모드 Q1~Q9 검토

대상 캡처: `test-results/layout-shots/settings-guest-{390,768,1150,1280}.png`, `settings-open-userPro-{390,768,768-dark,1150,1280}.png`

| 질문 | 390px | 768px | 1150px | 1280px | 다크(768) | 판정 |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 주 CTA 1개 필 강조 | ○ | ○ | ○ | ○ | ○ | `Google Drive 저장소 사용`만 필 채움, 로그인 방식 버튼은 3px 아웃라인 |
| Q2 여백 균형 | ○ | ○ | ○ | ○ | ○ | 카드·패널 간 여백 균일, 빈 덩어리 없음 |
| Q3 기준선 정렬 | ○ | ○ | ○ | ○ | ○ | `authMethodRow:center-y@481` 좌우 정렬 일치 |
| Q4 타이포·명도 위계 | ○ | ○ | ○ | ○ | ○ | 제목·설명·보조 문구·배지 위계 명확 |
| Q5 빈/게스트 상태 안내 | ○ | ○ | ○ | ○ | ○ | 비로그인 게스트 상태에서 계정·로그인 진입 안내 명확 |
| Q6 390/768 칼럼 순서 | ○ | ○ | ○ | ○ | ○ | 390px 1열 흐름 및 768px 폭 배치 자연스러움 |
| Q7 H2 무채색·포인트 색 | ○ | ○ | ○ | ○ | ○ | 구조 무채색, 주 CTA/활성 강조에만 포인트 색 |
| Q8 곡률·줄눈·스파인 | ○ | ○ | ○ | ○ | ○ | `--radius-block`(3px) 및 `1px` 줄눈 일관 |
| Q9 다크 모드 대비 | - | - | - | - | ○ | 다크 모드 배경·카드 경계·텍스트 대비 충분 |

---

## 4. 미검증 범위 (실기기·외부 실연동)

- **실제 네이티브 기기 및 실서버 Supabase 연동:** Android/iOS 실기기에서 앱 → 기본 브라우저 인계(`auth_mode=reset_request`) → 같은 브라우저에서 메일 링크 열기(`auth_mode=recovery`) → 비밀번호 변경, 실제 Supabase 이메일 발송/인증 및 Google OAuth 계정 연동은 로컬 모의 환경(`mock-app.js`)에서 검증되었으며 실기기·실연동은 출시 전 확인 목록으로 이월한다.

---

## 5. PR·CI 및 리뷰 상태

- **이전 커밋(`56ac310`) CI ([run 46597973939](https://github.com/choise-hun/doloop/actions/runs/46597973939)):** `Detect code changes` · `Test (Node 22)` · `Docker build & smoke test` · `E2E XSS & CSP (1)~(16)` · `CI ok` **전체 통과** (`Kotlin test`는 백엔드 무변경으로 정상 skip).
- **리뷰:** `chatgpt-codex-connector` P2 1건(`SettingsPage.tsx` `onPendingChange` 미연결) 확인 및 수정 반영 완료(`c82fd83`). `c82fd83` 이후 추가 리뷰 코멘트 없음.
- **최신 코드 HEAD(`c82fd83`) CI ([run 46598718557](https://github.com/choise-hun/doloop/actions/runs/46598718557)):** **전체 통과** (`Detect code changes` pass · `Test (Node 22)` pass · `Docker build & smoke test` pass · `E2E XSS & CSP (1)~(16)` 16/16 pass · `CI ok` pass · `Kotlin test` skip).
