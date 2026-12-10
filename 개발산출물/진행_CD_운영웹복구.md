# CD 운영 웹 복구

## 2026-12-10 장애 확인과 수정

- 사용자 요청 범위는 `main` 머지 후 운영 웹이 갱신되지 않는 원인 확인과 복구다. `origin/main` `b955437`에서 별도 워크트리와 `fix/cd-main-e2e` 브랜치를 만들어 수정하고 `main` 대상 PR로 제출한다.
- 마지막 성공한 [자동 배포](https://github.com/choise-hun/doloop/actions/runs/48301778100)는 `9b36f57`을 배포했다. Cloud Run 서비스 `ulevelp` 트래픽 100%가 `ulevelp-00045-lff`에 있고, `analyze` Job도 이 배포의 이미지 digest를 가리킨다. 운영 `/api/health`는 200 `{"ok":true}`였다.
- PR #143부터 PR #147까지 `main` CI가 연속 실패했다. 최신 [main CI](https://github.com/choise-hun/doloop/actions/runs/48445271532)에서 10번 샤드의 `score-fix dialog 390px`와 13번 샤드의 1280px 네이티브 로그인 테스트가 실패했다. [후속 CD](https://github.com/choise-hun/doloop/actions/runs/48446009988)는 CI 성공 조건에 따라 배포 작업을 건너뛰었다.
- 악보 수정 창 푸터에서 버튼이 줄 밖으로 밀리던 문제를 SC-4 명세 §5의 세로 중앙 정렬에 맞춰 수정했다. 네이티브 로그인 E2E의 Capacitor 모의 브리지가 로그인과 연습 딥링크의 `appUrlOpen` 리스너를 함께 보관하도록 수정하고, 재시도에서 브라우저가 열린 뒤 콜백을 전달한다.
- CI와 동일한 `mcr.microsoft.com/playwright:v1.51.1-noble`에서 390px 정렬 실패를 재현했다. 수정 후 `npm run build`와 `npx playwright test test/e2e/layout/score.spec.js test/e2e/score-practice.spec.js test/e2e/native-auth.spec.js test/e2e/native-deeplink.spec.js --workers=3 --reporter=dot`이 통과했다(82건). 390px 전후 화면에서 푸터의 문구와 세 동작을 확인했다.
- PR #146의 `PF2-07` 실패는 PR #147의 main CI에서 반복되지 않았고, 같은 Linux 컨테이너에서 `npx playwright test test/e2e/layout/profile.spec.js --grep PF2-07 --repeat-each=15`가 15회 통과했다.

## 머지 후 완료 조건

1. 사용자가 복구 PR을 머지한 뒤 실제 머지 여부와 merge SHA를 확인한다. 작업 중인 체크아웃을 보존하고 `git fetch origin main`으로 `origin/main`을 갱신한다. 로컬 `main` 동기화는 깨끗한 `main`에서 `--ff-only`로 한다.
2. 머지 SHA의 main push `CI`와 이어지는 `Deploy to Cloud Run`의 성공을 확인한다. 배포가 건너뛰어지거나 실패하면 해당 SHA의 CI 결과와 CD 로그에서 원인을 확인한다.
3. Cloud Run에서 새 리비전의 서비스 트래픽 100%와 `analyze` Job의 동일한 이미지 digest를 확인한다. 운영 `/api/health`, `/practice.html`과 JS 자산 응답을 확인하고, 결과를 `결과/W4-1_운영배포.md`에 남긴 뒤 이 진행 파일을 `완료/`로 옮긴다.
