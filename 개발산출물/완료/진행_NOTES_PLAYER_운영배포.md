# NOTES·PLAYER 운영 배포

> **완료 2026-12-09** — 마지막 PR #133 (배포 `ulevelp-00038-zzr`, `b681b4c`)

- 2026-12-09 KST 사용자 배포 승인. PR #131 머지 커밋 `54d3331`을 main에 동기화했다. PR 전체 CI 통과와 머지 전후 Git 트리 동일을 확인했다.
- `docker buildx build --platform linux/amd64 --push` 완료. 이미지 태그 `asia-northeast3-docker.pkg.dev/ulevelp/ulevelp/server:54d3331`. 운영 서비스 `ulevelp-00037-pgc`와 analyze Job은 유지 중이다.
- main CI run 48089124377의 E3 기록 화면에서 Node의 UTC 날짜와 Chromium의 Asia/Seoul 날짜가 달라 세션이 필터링됐다. `test/e2e/xss.spec.js`의 기존 단언은 유지하고 테스트 데이터 날짜를 브라우저와 일치시켰다. 배포 워크플로는 main CI 성공을 선행 조건으로 둔다.
- 재개 시 시간대 수정 PR이 실제 머지된 것을 확인하고 로컬 main을 fast-forward한다. 최신 main CI 통과 후 해당 커밋의 운영 이미지를 빌드하고 Cloud Run 서비스·analyze Job에 같은 digest를 적용한다. 환경 변수와 시크릿 참조 보존, 새 리비전 트래픽 100%, 운영 비로그인 스모크를 확인한다. [직전 배포 기록](결과/W4-1_운영배포.md#8-px-1-운영-배포-2026-12-08-mac-codex-시니어)
- 로컬 `TZ=UTC`에서 E3 수정 전 실패를 재현했다. 동일 조건에서 수정 후 `TZ=UTC npx playwright test test/e2e/xss.spec.js` 12/12 통과.
- 2026-12-09 KST: PR #132 머지 뒤 main CI run 48091697509도 실패. `test/e2e/cm-ui.spec.js`·`test/e2e/layout/share-dialog.spec.js`의 `localToday()`가 Node 시간대로 오늘 날짜를 만들어 같은 날짜 경계 문제가 났다. `Asia/Seoul` 기준으로 바꿨다. 로컬 `TZ=PST8PDT` 수정 전 43 failed → 수정 후 78 passed. 함께 `npm start` 전에 `npm run build`가 돌도록 `prestart`를 추가했다(옛 `dist/`가 서빙돼 NOTES 노트북 드래그 손잡이가 안 보이던 원인).
- 재개: 이 수정 PR 머지 → main CI 성공 확인 → 그 머지 커밋으로 운영 이미지 빌드·서비스/analyze Job 배포(위 절차). `deploy-cloudrun.yml`은 `vars.GCP_PROJECT_ID`가 비어 skip되므로 로컬 `docker buildx` + `gcloud`로 배포한다.
- 2026-12-09 KST: PR #133 머지 `b681b4c`의 main CI success 확인 뒤 `ulevelp-00038-zzr`로 배포 완료(서비스·analyze Job 같은 digest, env 보존, 비로그인 스모크 통과). [결과/W4-1 §9](../결과/W4-1_운영배포.md#9-notesplayer-운영-배포-2026-12-09-windows-claude-시니어)
