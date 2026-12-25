# DC-2b 결과 — PLAYER YOUTUBE 구간·프리셋·녹음 시트

2026-12-25 · Mac · 시니어 구현, Codex 주니어 4단계. [PR #171](https://github.com/choise-hun/doloop/pull/171) · `step/DC-2b` → `main` · 기준 `e5cb97f4` · 중간 step DC-2 마감.

## 변경과 화면 확인

- 시작 시 시니어 인계와 일치하는 미커밋 변경 18개를 확인했다. 파일별 로직·문자열 변경은 [진행 파일의 DC-2b 변경 지점](../진행_DC_녹음콘솔이식.md#변경-지점)과 [PR diff](https://github.com/choise-hun/doloop/pull/171/files)에 기록했다.
- 390×844와 1280×800의 라이트·다크 비교 이미지 12장(`test-results/dc2b/compare-{loop,preset,rec}-{390,1280}-{light,dark}.png`, 로컬)을 [화면 계약 §10.3](../명세/화면계약_내비_PLAYER.md#103-player--youtube-dc-2), 구현 명세 §4.4·§5.2·§6.2, K6·K7과 대조했다.
- **구간 다듬기**는 시작·끝 두 행, 44px ± 조절, 56px 현재 위치 버튼, 구간 지우기와 재생 중 새로 찍기를 확인했다. 데스크톱 폭 420px의 공통 패널은 화면 위에서 시작하고, 시안은 상단 바 아래에서 시작한다. 제품의 지우기와 새로 찍기는 공통 푸터에 배치한다. 짧은 B를 거절한 뒤 다시 찍을 수 있다.
- **프리셋 시트**는 검색, 행 구분선, 현재 항목의 주황 점과 두 조작, 새 저장 푸터를 확인했다. Q4 이전이므로 예시의 프리셋별 대기는 표시하지 않는다. 더 좁은 화면은 공통 하단 시트에 목록 길이가 반영된다. 프리셋 선택 뒤 구간·반복 설정과 초점 복귀를 검사했다.
- **녹음 시트**는 배경을 가리지 않는 주황 면, 시작 스냅샷·경과 시간·40칸·눈금, 72px 정지와 버리기를 확인했다. 녹음 시트 높이 비율은 상단 바와 모바일 탭 바를 뺀 본문 기준 64%/76%이고, 데스크톱은 폭 430px·오른쪽 40px다. 모의 입력의 파형은 평평하고, Drive 미연결 안내와 키보드 초점 표시가 보인다. 테스트 데이터의 제목과 배경 영상, 스크롤 위치는 예시와 다르다.
- **테이크·폴더**는 날짜·이름·길이 행, K6 Drive 조작, K7 참조 폴더 카드와 선택 자리 유지 여부를 코드 및 로컬 테스트에서 확인했다. 기존 테이크에서 이름이 비어 있으면 기본 테이크 문구가 나온다.

## 로컬 검증

| 구분 | 실제 결과 |
| --- | --- |
| `npm run build` | 성공. `dist/index.html`이 가리키는 `index-Dv-s0oUA.js`·`index-CCKMjpFa.css` 실물과 JS의 `loopSheet`·`presetSheet`·`recordingSheet`·`markLoop`를 확인했다. Vite CJS, `config.js`, 큰 청크 경고가 있었다. |
| `npm test` | 661 통과·5 스킵·실패 0 (Node 24.16.0). |
| `JAVA_HOME=$(/usr/libexec/java_home -v 21) ./gradlew test --no-daemon` | 511/511 통과, 실패·스킵 0. JDK 21과 임시 로컬 Docker PostgreSQL 16에서 실행했다. 종료 뒤 테스트 DB 포트가 정리됐다. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/dc2a.Qjxj6p/browser npm run test:e2e -- --workers=10 --fully-parallel --reporter=dot --output=/tmp/doloop-dc2b-e2e` | 전체 1회. 1,530 통과·2 실패. 아래에 원인과 후속 검증을 기록했다. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/dc2a.Qjxj6p/browser npm run test:e2e -- test/e2e/native-navigation.spec.js test/e2e/practice-record.spec.js test/e2e/layout/practice.spec.js -g 'NAVG-\|DC-2b\|한도' --workers=4 --fully-parallel --reporter=dot --output=/tmp/doloop-dc2b-rerun` | 관련 16/16 통과. |

- **NAVG-2**는 녹음 시간이 1초에 못 미쳐 미완료 테이크가 생기지 않았다. `test/e2e/native-navigation.spec.js`에서 Playwright 시계를 설치하고 정지 전에 1,000ms를 전진시킨다. 녹음 중과 정지 후에 스와이프 잠금이 유지돼야 한다는 기존 단언은 유지했다. 제품 코드는 변경하지 않았다.
- **note-editor E3-①**은 `첫 메모 하나 둘` 대신 `첫 메모  둘`이 남았다. `e5cb97f4`를 임시 디렉터리에 풀어 별도 빌드하고 로컬 포트 3317에서 `npm run test:e2e -- test/e2e/note-editor.spec.js -g 'E3-①' --workers=1`로 같은 행과 문자열 차이를 재현했다. 범위 밖 기존 실패로 기록한다.
- 실제 YouTube 스트리밍, 마이크·음질, 모바일 실기기, Drive OAuth와 운영 저장은 미검증이다.

## CI와 리뷰

- 제품 커밋 `ee4ead87`의 [CI run 51717616639](https://github.com/choise-hun/doloop/actions/runs/51717616639)에서 Node 22 빌드·테스트(661 통과·5 스킵), Playwright 스모크 103/103, Docker 빌드·스모크, `CI ok`가 통과했다. Kotlin CI 작업은 백엔드 diff가 없어 스킵됐다.
- `bash ~/config/bin/pr-wait.sh 171` 종료 코드 0. [Codex 코드 리뷰](https://github.com/choise-hun/doloop/pull/171#issuecomment-8054754843)는 `ee4ead87`에서 지적 0건으로 완료했고 미해결 스레드도 없었다.
- 머지는 사용자 담당이다. 머지 확인과 `main` 안전 동기화 뒤 별도 승인 범위에서 DC-S 명세를 진행한다.
