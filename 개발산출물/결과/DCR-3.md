# DCR-3 결과 — PRACTICE · FEED 정리

2026-12-26 · Mac · 시니어 구현, 주니어 4단계 검증·게시 · `step/DCR-3` → `main` · 기준 `c19596ab`(PR #181 머지) · **중간 step 끝**(전체 회귀 1회).

## 인수 판정

근거와 상세는 [진행 파일](../진행_DCR_콘솔후속.md)의 ‘DCR-3 구현’ 절, 기준은 [구현명세 §6·§7](../명세/DCR_구현명세.md)·[검증명세](../명세/DCR_검증명세.md)·[악기연습실 계약 §6](../명세/화면계약_악기연습실.md)·[FEED 계약 §8](../명세/화면계약_FEED.md)이다.

| ID | 확인 내용 | 판정 |
| --- | --- | --- |
| P01 | CORE/PRO 하단 칩 제거 → 헤더 아래 밑줄 탭, 사용자 설정 역순·단일·미지원, 좌우키·근음 유지·재선택 무변경·12근음 자동 전환 | 통과 |
| P02 | BPM 30·72·100·220 무테 44×44 ±·input 수직 중앙 차 ≤1px, 72→76→72, 양끝 clamp, 유효성 오류·재생 중 step 지속/직접 입력 정지 | 통과 |
| P03 | 12칸 0~11개 완료 시마다 윗선 2px·나머지 세 변 0·반경 0·동일 높이, 한 칸 좌측 선 주입 반례 탐지(`true→false→true`) | 통과 |
| P04 | 허브→ALL 8모드·기타/베이스/건반 지원 조합, 보이싱/선택 줄/전위/재생부 외곽 제거, 지판·건반·운지·범례 도형 보존, 999/1000 배치 | 통과 |
| F01 | 모두\|LOGS 44px 밑줄 탭, 선반 구분선 0, 큐레이션→순위→최근 공유→조건부 목록 순서, 검색·해시·owner·공유 진입 보존 | 통과 |
| F02 | 정밀 포인터 hover/키보드 포커스 시에만 대상 곡 + 표시(원 36px·아이콘 21px·적중 44px), 비대상 `pointer-events: none`, 터치 곡 + 상시·폴더 길게 누르기 및 취소 | 통과 |
| F03 | 레일별 hover/포커스 진입 시 이동 가능 방향만 44px 화살표 노출(표지 양끝·최근 공유 제목 우측), hidden 유지, 터치 스와이프 및 화살표 숨김 | 통과 |
| F04 | 최근 공유·LOGS 공통 ③ 펼침(아바타 제거, 첫 재생 가능 글만 자동 펼침·자동 재생 0, `postId` 0~1개, 무첨부 생략, LOGS만 코멘트) | 통과 |
| F05 | `postId`+`attachmentId` 일치, 접기·첨부 교체·폭 변경·검색·범위 전환·문서 숨김 시 `cardAudio` 정리, 404/사라진 글 제외 및 포커스 복구 | 통과 |
| F06 | 좋아요/취소 서버 확정 후 개수 갱신, `⋯` 상세·구간 재생·담기·신고·본인 분기, `INVALID_CURSOR` 1회 재조회 복구(401/403/409 분류는 Node fixture 기준) | 통과 |
| G01 | Sunny 양일·공통 화면·PRACTICE·FEED·LOGS 이중선 0, `dcr-double-lines` 가짜 두 번째 선 4종 탐지 | 통과 |
| G02 | 200% 글자 확대 넘침 0(`dcr-text200`), `bpmControls:center-y`·`feedTake:center-y` 정렬, 행 전체 포커스 한 겹, 키보드·터치 별도 검사 | 통과 |
| G03 | 계정 A→B·범위 역순 200/503 지연 응답 폐기, 권한·이름·운영 진입, 재생 정리 | **모의 환경** 통과 |
| G04 | 해시·재방문·빈값·재시도·더블 클릭 단일 요청, 검색 시 공개 녹음 정지 | **모의 환경** 통과 |

## 변경

서버 제품 코드·DB·API·다국어 사전 변경 없음.

- PRACTICE(`frontend/src/components/chords/`, `frontend/src/pages/`): `AllParts.tsx`·CSS, `GuidedPractice.tsx`, `PracticeConsole.tsx`·CSS, `ChordsPage.tsx`·CSS.
- FEED(`frontend/src/components/community/`, `frontend/src/pages/`): `CommunityPage.tsx`·CSS, `CommunityParts.tsx`, `Community.module.css`, `EpisodeLogCard.tsx`·CSS, `EpisodeLogFeed.tsx`·CSS.
- 테스트(`test/e2e/`): `cm-ui.spec.js`, `community.spec.js`, `instrument-practice.spec.js`, `layout/{chords,community,dcr-double-lines,instrument-practice}.spec.js`.
- 문서: `화면계약_악기연습실.md` §6, `화면계약_FEED.md` §8, `진행_DCR_콘솔후속.md`, `인수인계_메모.md`, `결과/DCR-3.md`.
- 미추적 `개발산출물/명세/YT_구현명세.md`는 별도 작업이라 커밋에서 제외하고 보존한다.

## 기존 시험의 전후 대응

| 이전 | 지금 |
| --- | --- |
| PRACTICE 하단 항목 버튼 | 헤더 아래 NOTES 형태 밑줄 탭(`AllTabs`) |
| ALL 32px 테두리 선택 칩 | 44px 무테 선택 줄(`data-choice-row`, 윗선 선택 표시) |
| FEED 모두\|LOGS 필 탭 | 44px 밑줄 탭 |
| FEED 두 번째 카드 즉시 재생 | 해당 글 펼침 후 재생(첫 재생 가능 글만 초기 펼침) |
| LOGS JS 3열 마소니 분배(`useColumnCount`)·재마운트 | 같은 DOM 순서 CSS 그리드(820 이하 1열, 821 이상 2열)·동일 카드 유지 |
| 최근 공유 카드 고정 300px | `clamp(260px, calc((100% - 42px) / 4), 300px)`(1280 4개 기준) |
| 레일 화살표 상시 클릭 | 정밀 포인터에서 해당 레일 hover/포커스 진입 후 클릭 |
| `dcr-double-lines` 첫 카드 외곽선 기반 기준선 | 첫 글 외곽 제거에 맞춰 시험에서 CSSOM으로 기준선·가짜 두 번째 선 4종 검증 |

## 시안과 다른 점

- 근음·BPM·곡·녹음 길이는 시안 상수 대신 제품 기본값 및 fixture 값을 사용한다.
- `look.cjs`·`verify.cjs`로 390·768·1150·1280 × ko/en/ja 등 36장 이상을 촬영해 주요 화면을 육안 검토했으며, 캡처 전체를 1:1 육안 비교하지는 않았다.

## 흐름 점검 (F1~F5)

- **F1(위치·즉시 반응):** 연습 탭 전환 즉시 현재 위치 갱신, FEED 행 클릭 시 바로 아래에 재생기가 펼쳐진다.
- **F2(상태 피드백):** 좋아요는 서버 확정 후 개수가 바뀌고, 만료 커서·사라진 글은 안내 문구와 재조회로 반영된다.
- **F3(되돌리기·안전):** 담기 시트 취소·복귀, 오류 후 재시도, 공유 취소는 기존 TRAILS 경로 유지.
- **F4(접근 단계):** 녹음 재생은 열린 글 1회·닫힌 글 2회.
- **F5(경계·오류 상태):** 무첨부·로딩·빈 목록·오류·404·만료 커서·권한 분기 확인.

## 검증 (최종 코드 · 중간 step 끝 전체 회귀 1회)

| 명령 | 결과 |
| --- | --- |
| `npm run build` | 성공 (`tsc --noEmit && vite build`, 2525 modules) |
| `npm test` | **675 통과 · 5 건너뜀 · 0 실패** (총 680건, 58 suites, 4.74s) |
| `npm run test:e2e` | **1,791 통과 · 0 실패** (3.3m) |
| `git diff --check` | 오류 0 |

로그는 `test-results/dcr3/e2e-full.log`(git 무시 경로, 이 PC에만 있다). 시니어 단계의 로컬 빌드본 조작·화면 검토(`test-results/dcr3/look-final.log`, `verify-final.log`, `screens/`) 이후 제품 코드 변경이 없어 재촬영하지 않았다.

## 미실행 범위

RemoteBuild, 실계정·실서버/격리 DB 통합, 실제 Supabase/Drive 저장소, 실기기(iOS·Android), 실제 소리, 캡처 전체 1:1 육안 비교. DCR-4(H05·H06)는 별도 계약 결정 대기라 이번 범위에 포함하지 않는다.

## PR · CI · 리뷰

PR [#182](https://github.com/choise-hun/doloop/pull/182), `full-e2e` 라벨.

- 첫 head `083fffe8`: CI run `51870720119`에서 `UX2-1`(`test/e2e/layout/community.spec.js:414`) 1건 실패(`next.click()`의 smooth scroll 완료 전 `hover()`가 개입해 스냅백). Codex 자동 리뷰 지적 0건(`has_any_findings: false`).
- 수정 head `53c41b4a`: `test/e2e/layout/community.spec.js:412`에 `await expect(next).toBeHidden()` 대기 보강 후 로컬 10/10 통과 확인.
- 최신 CI(`53c41b4a`): [run 51871442772](https://github.com/choise-hun/doloop/actions/runs/51871442772) **21개 체크 전부 통과**(대기 0 · 실패 0, Node · E2E 16분할 · Docker · `CI ok`). `bash ~/config/bin/pr-wait.sh 182` 종료 0, 미해결 리뷰 스레드·리뷰 본문·지적 0건.
