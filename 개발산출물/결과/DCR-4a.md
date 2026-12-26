# DCR-4a 결과 — H05 최근 연습 시각 · H06 PLAYER·NOTES·FEED 지표

2026-12-26 · Mac · 시니어 구현, 주니어 4단계 검증·게시 · `step/DCR-4a` → `main` · 기준 `1963fb44`(PR #182 머지) · **최소 step**(전체 회귀는 DCR-4b 끝에서 1회 일괄 실행).

## 인수 판정

근거와 상세는 [진행 파일](../진행_DCR_콘솔후속.md)의 ‘DCR-4a 구현’ 절, 기준은 [DCR-4 명세 §1~§3.1·§4](../명세/DCR-4_구현명세.md)이다. H05·H06 전체 판정은 DCR-4b(PRACTICE 시간 기록) 마감 후 함께 진행한다.

| ID | 확인 내용 | 판정 |
| --- | --- | --- |
| H05-1 | `V26__session_last_practiced_at.sql` nullable 열 추가, `PracticeService.saveProgress`에서 `addSeconds > 0 \|\| addLoops > 0` INSERT/UPDATE 시 UTC 시각 기록(이전 값보다 늦을 때만 갱신), 0/0·60초 미만 첫 저장(`keep=true`)·메모·녹음·가져오기 시 미변경 | 통과 |
| H05-2 | RESUME에서 `seconds > 0 \|\| loops > 0`인 첫 세션의 `lastPracticedAt` 표시(연습 14:32·녹음 15:10 → 14:32), 과거 NULL/구버전 응답은 날짜만, 연습 행 없음·조회 실패 시 `—`, `lastDate`·`recordedAt` 미대체 | 통과 |
| H05-3 | 자정 전후 및 기기 시간대 전환(서울→UTC) 시 `오늘`/`어제`/`MM.DD HH:mm` 현지 기준 갱신, 사용자 A→B 404 및 지연 응답 폐기, 자정 재조회 중 같은 곡 재생 유지 | 통과 |
| H06-1 | PLAYER `summary.thisWeekSeconds` 기준 0/1/599/600/1199/1200/12000/12060초 → 0/1/1/1/1/2/20/20칸, 1분 미만 표기, 미확정 `—`와 0 구분 | 통과 |
| H06-2 | NOTES 두 목록(`notes`·`note-docs`) 모두 성공 시 이번 주 `createdAt` 합산(수정은 제외), 한 목록 실패 시 `—` 및 재시도 복구 | 통과 |
| H06-3 | FEED 첫 페이지에서 본인 글 제외·현지 월요일 0시 경계(`일 23:59` vs `월 00:00`) 판정, 마지막 글도 이번 주이고 `next` 존재 시 `n+`, FEED 큰 값 반영 | 통과 |

## 변경 파일

- DB·백엔드(4): `src/main/resources/db/migration/V26__session_last_practiced_at.sql`(신규), `src/main/kotlin/ulevelp/db/Tables.kt`, `src/main/kotlin/ulevelp/service/PracticeService.kt`, `src/main/kotlin/ulevelp/service/SongService.kt`
- 프런트(7): `frontend/src/lib/homeMetrics.mts`(신규), `frontend/src/lib/apiClient.ts`, `frontend/src/pages/HomePage.tsx`, `frontend/src/pages/HomePage.module.css`, `frontend/src/lib/i18n/{ko,en,ja}.mts`
- 테스트(9): `src/test/kotlin/ulevelp/db/DatabaseMigrationAndIntegrityTest.kt`, `src/test/kotlin/ulevelp/nx/ExportImportApiTest.kt`, `src/test/kotlin/ulevelp/practicesettings/InstrumentPracticeSettingsTest.kt`, `src/test/kotlin/ulevelp/song/PracticeSaveApiTest.kt`, `src/test/kotlin/ulevelp/song/SongApiTest.kt`, `src/test/kotlin/ulevelp/take/TakeApiTest.kt`, `test/r1_home.test.js`, `test/e2e/home-states.spec.js`, `test/e2e/layout/home.spec.js`
- 문서(5): `개발산출물/명세/DCR_구현명세.md`, `개발산출물/명세/DCR-4_구현명세.md`, `개발산출물/진행_DCR_콘솔후속.md`, `개발산출물/인수인계_메모.md`, `개발산출물/결과/DCR-4a.md`
- 미추적 `개발산출물/명세/YT_구현명세.md`는 별도 작업이라 수정·커밋에서 제외하고 보존한다(V26 번호 충돌 주의는 YT 착수 시 재확인).

## 검증

### 시니어 타깃 검증 (변경 없음, 최종 코드 일치)

| 명령 | 결과 |
| --- | --- |
| `./gradlew cleanTest test --tests ... installDist` (격리 Docker PostgreSQL 16, JDK 21) | Kotlin XML **53/53 통과** (실패·건너뜀 0), `installDist` JAR 및 V26 SQL 일치 |
| `npm run build` | 성공 (`tsc --noEmit && vite build`, 2526 modules) |
| `node --test test/r1_home.test.js` | **8/8 통과** |
| `LAYOUT_SHOTS=1 npx playwright test layout/home.spec.js home-states.spec.js home-recent-take.spec.js -g '...'` | **38/38 통과** (실패·건너뜀 0) |
| 로컬 `server.js` + Chromium 조작·440Hz WAV Range 재생(PCM peak 0.238, +5s seek) | 정상 확인 |

### 주니어 4단계 추가 타깃 검증 (다국어·디자인·보안·위생)

```text
$ node --test test/r1_home.test.js test/design_rules.test.js test/security.test.js test/i18n*.test.js
ℹ tests 60
ℹ suites 0
ℹ pass 60
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 523.860584

$ git diff --check
(출력 없음, 종료 0)
```

- UTF-8(BOM 없음)·LF 인코딩 점검: 대상 24개 파일 이상 없음.
- 주니어 체크리스트(공통·Kotlin/Ktor·React) 대조 완료: UTC ISO 직렬화(`formatTimestamp`), `FOR UPDATE` 행 잠금 및 역행 방지(`receivedAt.isAfter(previous)`), `SessionWithSongDto` `Omit` 분리, `dailyKey` 기반 지연 응답 폐기, CSS 토큰(`--ink`) 준수, i18n 3개 언어 대칭(`LB-1`/`LB-2`) 확인.

### 스크린샷 검토 (4개 폭 + 다크, 시니어 `test-results/dcr4a/` 근거)

| 폭 | 배치·시각 | 미터·캡션 | Q1~Q13 |
| --- | --- | --- | --- |
| 390 | 한 열, RESUME 아래 CHANNELS | 세 지표와 PRACTICE `—` 순서 유지, 잘림 없음 | ○ |
| 768 | 한 열, 긴 제목 말줄임 | 20칸과 설명 줄 구별 | ○ |
| 1150 | 상단 7+5, 채널 4열 | 1/0/2/19칸, 설명 기준선 일치 | ○ |
| 1280 라이트·다크 | 상단 7+5, 채널 4열 | 명암 반전, 시각·캡션 겹침 없음, 점등 구별 | ○ |

## 명세와 달라진 점

없음. (명세 §3.1에 따라 V26 번호를 사용했으며, `YT_구현명세.md`의 V26 예정 번호는 YT 착수 시 조정한다.)

## 미실행 범위

- **전체 회귀 미실행 — DCR-4b(중간 step 끝)에서 일괄 실행.**
- `insertIgnore` 동시 충돌 강제 주입 테스트(동일 `updateSessionInTransaction` 호출 대조로 확인), RemoteBuild 전체 묶음, 실계정·운영 DB/저장소 통합, 실제 스피커 청취·실기기(iOS·Android), 배포.

## 다음 step(DCR-4b)에 넘길 것

- PR 머지 후 `main` 안전 동기화 → `step/DCR-4b`에서 [DCR-4 명세 §3.2](../명세/DCR-4_구현명세.md)의 PRACTICE 시간 기록(`instrument_practice_runs`, `PUT/GET` API 2개, 4채널 마감) 구현 및 H05·H06 전체 판정.
- 운영 배포 순서는 DB 마이그레이션(V26)·서버 먼저, 프런트 나중.

## PR · CI · 리뷰

- PR: [#183](https://github.com/choise-hun/doloop/pull/183) (`step/DCR-4a` → `main`, 제품·테스트 커밋 `202b7a0b`).
- CI(`202b7a0b`): [run 51876475067](https://github.com/choise-hun/doloop/actions/runs/51876475067) **6개 체크 전부 통과**(대기 0 · 실패 0 — `Detect code changes`, `Test (Node 22)`, `Kotlin test (JDK 21)`, `E2E XSS & CSP (Playwright, spa) (1)`, `Docker build & smoke test`, `CI ok`).
- 리뷰: `bash ~/config/bin/pr-wait.sh 183` 종료 0, `chatgpt-codex-connector[bot]` 자동 리뷰 완료(`has_any_findings: false`, 미해결 스레드·지적 0건).
