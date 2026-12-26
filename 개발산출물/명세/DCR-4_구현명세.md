# DCR-4 · HOME 지표(H05·H06) 계약과 세부 명세

2026-12-26 · 정적 대조 기준 `step/DCR-3` ea2f56f1 = PR #182로 `main` 1963fb44에 머지됨 · **D1~D4 사용자 확정. 구현 전**

상위: [DCR_구현명세](DCR_구현명세.md) §4·§4.1, [DCR_검증명세](DCR_검증명세.md) H05·H06, [진행](../진행_DCR_콘솔후속.md). 경로 약어 K=`src/main/kotlin/ulevelp`, F=`frontend/src`.

## 1. 코드 대조 결과

| 사실 | 근거 | 계약에 주는 영향 |
|---|---|---|
| `sessions`는 사용자·곡·날짜당 한 행이고 연습 시각 열이 없다 | V1__init.sql:60–76, K/db/Tables.kt:109–131 | 시각을 표시하려면 열을 추가해야 한다 |
| `updated_at`은 모든 UPDATE에서 바뀐다(메모 수정, 가져오기 포함) | V1__init.sql:79, K/service/SessionService.kt:192–204, K/service/ExportImportService.kt:931 | 연습 시각으로 쓸 수 없다. 기존 행을 이 값으로 채우지 않는다 |
| `songs.last_date`는 추가 시간·반복이 0인 저장과 60초 미만 첫 저장에서도 바뀐다 | K/service/PracticeService.kt:118–151, 158–169 | 지금 RESUME의 날짜(F/pages/HomePage.tsx:654 `first.lastDate`)는 연습하지 않은 날일 수 있다 |
| 녹음 업로드는 `seconds=0` 세션을 만들 수 있다 | K/service/TakeService.kt:115–145 | 최신 세션이 곧 최근 연습은 아니다 |
| RESUME 곡은 `songs[0]`이고 순서는 사용자 지정 `sort_order`다 | K/service/SongService.kt:951–954, F/pages/HomePage.tsx:386 | ‘최근 연습 시각’은 표시된 곡의 시각이다. 곡 선택 기준은 이번 범위에서 바꾸지 않는다 |
| 연습 초를 더하는 앱 경로는 `POST /api/v1/practice/save`뿐이고 PLAYER와 크롬 확장이 호출한다. 나머지 쓰기는 가져오기와 0초 세션 생성이다 | K/service/PracticeService.kt:100, F/lib/apiClient.ts:1168·1194, extension/background.js:201 | `summary.thisWeekSeconds`가 이미 PLAYER 주간 시간이다. **분할 집계는 필요 없다**(이전 기록 정정) |
| 주간 합은 요청한 `today`의 월~일 `date`로 계산한다 | K/service/SessionService.kt:81–97 | 기기 현지 날짜 기준. H04와 같은 주다 |
| PRACTICE는 연습 시간을 어디에도 저장하지 않는다. 있는 것은 설정과 마지막 탭뿐이다 | V23, F/components/chords/GuidedPractice.tsx:167–230, F/components/chords/usePracticeLoop.ts, F/pages/ChordsPage.tsx:299 | 새 기록 없이는 주간 시간을 낼 수 없고 과거 값도 복원할 수 없다 |
| 노트 두 목록에 `createdAt`이 있다 | K/service/NoteService.kt:95–113, K/service/NoteDocService.kt:40–50 | 서버 변경 없이 이번 주 만든 수를 셀 수 있다 |
| 공유 목록은 `publishedAt` 내림차순 20건과 `next`다. 수정해도 시각은 유지되고 중지·등급 정지 후 재게시하면 갱신된다 | K/service/EpisodeLogService.kt:163–176, 239–281 | 서버 변경 없이 0~20건을 셀 수 있고 넘치면 `+`로 표시한다 |

## 2. 사용자 확정 (2026-12-26, 네 항목 모두 추천안)

| # | 항목 | 확정 | 채택하지 않은 안과 이유 |
|---|---|---|---|
| D1 | H05 최근 연습 시각의 기준 사건 | 연습 시간이나 반복이 실제로 더해진 저장을 **서버가 받은 시각** | 기기가 보낸 시각: 늦은 저장도 정확하지만 기기 시계 오류를 검증해야 하고 확장도 고쳐야 한다. / 날짜만 유지: DB 변경은 없지만 H05를 요구에서 빼야 한다 |
| D2 | PRACTICE 주간 시간 | **재생 중인 시간을 새로 기록** | 기록하지 않고 마지막 모드만 표시: 새 테이블·API가 없지만 H06에서 PRACTICE 미터를 빼야 한다 |
| D3 | 미터 20칸의 분모 | **고정**: 시간 1칸 10분(200분에서 가득), 건수 1칸 1건(20건) | 개인 목표: 설정 화면과 저장이 필요. / 최근 최고치: 같은 연습량도 주마다 칸 수가 달라진다 |
| D4 | FEED ‘새 공유’ | **이번 주 월요일 0시 이후, 전체 공개 기록, 본인 글 제외** | 마지막 방문 이후: ‘새’에 더 가깝지만 방문 시각 저장이 필요하고 기기마다 다르거나 서버 변경이 든다. / 최근 7일: 월요일에도 0이 되지 않지만 다른 채널과 기간이 다르다 |

알고 선택한 한계: D1은 멈춘 뒤 늦게 저장하면 그만큼 늦은 시각이 찍힌다(PLAYER는 일시정지 1.5초 뒤 저장하지만 15초 미만 잔여분은 다음 저장으로 넘어가고, 확장은 저장 버튼을 누른 때다). D3은 200분을 넘는 차이가 보이지 않는다(숫자로는 보인다). D4는 월요일 오전에 0에 가깝다.

PRACTICE 시간은 TODAY·연속 일수·이번 주 일수에 합산하지 않는다. H04의 확정 계약이 바뀌기 때문이다. 그 결과 PRACTICE만 한 날은 TODAY가 0분이다.

## 3. 세부 명세

### 3.1 DCR-4a — H05와 PLAYER·NOTES·FEED 지표

서버
- 새 마이그레이션(현재 마지막 V25. `YT_구현명세.md`가 V26을 예정하므로 착수 때 번호를 정한다): `ALTER TABLE sessions ADD COLUMN last_practiced_at TIMESTAMPTZ`. NULL 허용, 기본값과 과거 채우기 없음.
- `PracticeService.saveProgress`: `addSeconds > 0 || addLoops > 0`이고 세션 행을 INSERT/UPDATE할 때만 서버 현재 시각을 쓴다. 충돌 후 재UPDATE도 같다. 0/0 저장과 `keep=true`는 쓰지 않는다. 기존 값보다 이르게 되돌리지 않는다.
- 메모 수정, 녹음 업로드, 백업·Notion 가져오기는 이 열을 바꾸지 않는다.
- `SongSessionDto.lastPracticedAt: String? = null`(UTC ISO-8601). 경로·상태 코드·기존 필드는 그대로다. `SessionWithSongDto`와 공개 DTO에는 넣지 않는다.

프런트
- RESUME: `sessions`에서 `seconds > 0 || loops > 0`인 첫 행을 최근 연습으로 본다. 시각이 있으면 기기 시간대로 `오늘 14:32`·`어제 21:10`·`12.23 21:10`, 없으면 그 행의 날짜만, 연습 행이 없거나 조회 실패면 `—`. `lastDate`와 `recordedAt`으로 대체하지 않는다.
- 주 경계는 H04와 같은 기기 현지 월요일 0시~다음 월요일 0시. 자정·계정 변경 때 다시 계산하고 이전 응답은 버린다.

| 채널 | 이번 주 값 | 칸 수 | 설명 줄 |
|---|---|---|---|
| PLAYER | `summary.thisWeekSeconds` | 0초 0칸, 그 외 max(1, floor(분/10)), 최대 20 | 이번 주 n분 |
| PRACTICE | 4a에서는 `—`, 4b에서 연결 | PLAYER와 같음 | 이번 주 n분 |
| NOTES | 노트와 문서 중 `createdAt`이 이번 주인 수(수정은 제외) | min(n, 20) | 이번 주 노트 n개 |
| FEED | 첫 페이지에서 본인 글을 뺀 이번 주 `publishedAt` 수. 마지막 글도 이번 주이고 `next`가 있으면 `n+` | min(n, 20) | 이번 주 새 공유 n개 |

- 1분 미만은 `1분 미만`으로 쓰고 1칸을 켠다. 0은 `0`과 0칸, 로딩·실패·비로그인은 `—`와 0칸으로 구분한다. NOTES는 두 목록이 모두 성공해야 값을 낸다. 미터는 장식(`aria-hidden`)이고 값은 글자로 읽힌다.
- FEED가 꺼져 있으면 지금처럼 채널을 숨긴다. 채널의 큰 값(곡 수·모드·노트 수), 링크, 최근 항목 3개는 유지하고 FEED의 큰 값 `—`는 새 공유 수로 바꾼다. 문구는 ko/en/ja에 추가한다.

### 3.2 DCR-4b — PRACTICE 시간 기록

- 테이블 `instrument_practice_runs(user_id, app_id, id, date, seconds)`: `id`는 기기가 만든 UUID, PK `(user_id, app_id, id)`, `app_id='ulevelp'`, `seconds` 0~86400, `(user_id, app_id, date)` 인덱스, 사용자 삭제 시 CASCADE, RLS·REVOKE는 V23과 같게.
- `PUT /api/v1/me/instrument-practice-runs/{runId}` 본문 `{date, seconds}` → 200 `{ok:true}`. `seconds`는 그 실행의 **누적값**이고 서버는 큰 값만 남긴다. 응답 유실 뒤 재전송해도 두 번 더해지지 않는다. 기존 run의 `date`가 다르면 409, 형식 오류 400, 미인증 401.
- `GET /api/v1/me/instrument-practice-runs/summary?today=YYYY-MM-DD` → 200 `{thisWeekSeconds}`. `today` 검증과 주 계산은 `/sessions`와 같다. 두 응답 모두 `no-store`.
- 재는 시간: CORE·PRO와 ALL에서 반복 재생이 켜진 동안. 한 번 듣기, 정지, 화면만 연 시간은 제외한다. 한 틱 최대 2초로 잘라 기기 잠자기 시간을 넣지 않는다.
- run은 화면 진입·날짜·계정마다 새로 만든다. 정지, 30초마다, 화면 숨김·이탈 때 보낸다. 실패하면 화면이 살아 있는 동안 다음 전송에서 누적값으로 회복한다. 비로그인은 기록하지 않는다.
- 출시 전 기록은 없으므로 첫 주는 출시 이후 시간만 나온다. 백업 파일에는 넣지 않는다.

## 4. 인수 기준

| ID | 합격 조건 |
|---|---|
| H05-1 | 연습 저장 뒤 시각이 생기고, 0/0 저장·60초 미만 첫 저장·메모·녹음·가져오기 뒤에는 바뀌지 않는다 |
| H05-2 | 연습 14:32, 녹음 15:10인 곡은 14:32를 표시한다. 과거 NULL 행은 날짜만, 0초 세션만 있으면 `—` |
| H05-3 | 자정 전후와 시간대 변경에서 오늘/어제가 기기 기준으로 맞다. 사용자 A의 시각이 B에게 보이지 않는다 |
| H06-1 | PLAYER 0초/1초/9분 59초/10분/19분 59초/20분/200분/201분 → 0/1/1/1/1/2/20/20칸 |
| H06-2 | 총 노트 7개·이번 주 2개면 2칸. 지난주 만든 노트를 이번 주에 고쳐도 늘지 않는다. 한 목록 실패 시 `—` |
| H06-3 | 일요일 23:59와 월요일 00:00 공유를 가른다. 본인 글 제외. 이번 주 글이 20건을 넘으면 `n+` |
| H06-4 | 4채널 각각 0/1/3건에서 미터·목록·설명 줄이 맞고 실패를 0으로 표시하지 않는다. 기존 링크·재생·정렬 유지 |
| H06-5 (4b) | 같은 run 재전송·역순 도착에도 합이 늘거나 줄지 않는다. 한 번 듣기 0초, 정지 후 증가 0, 자정·계정 전환 시 새 run, A↔B 격리 |

- 4a 검사 위치: `src/test/kotlin/ulevelp/song/PracticeSaveApiTest.kt`, `SongApiTest.kt`, `nx/ExportImportApiTest.kt`, `test/r1_home.test.js`, `test/e2e/layout/home.spec.js`. 실제 소리와 로컬 화면 조작은 별도로 확인한다.
- 4b 검사 위치: `src/test/kotlin/ulevelp/practicesettings/` 옆 새 API 테스트, `test/e2e/instrument-practice.spec.js`, `test/e2e/layout/home.spec.js`.
- H05·H06 전체 판정은 4b까지 끝난 뒤 DCR_검증명세 원래 조건과 함께 한다.
- 배포 순서: 마이그레이션과 서버가 먼저, 프런트가 다음. 필드가 없는 응답도 날짜만 표시로 동작해야 한다.
