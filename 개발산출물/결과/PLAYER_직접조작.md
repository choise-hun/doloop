# PLAYER 직접 조작 — 4단계 결과

2026-12-29 · `step/PLAYER-direct` → `main` · [PR #197](https://github.com/choise-hun/doloop/pull/197) · [진행](../완료/진행_PLAYER_직접조작.md)

- 기준: `main` `30042ae7`(PR #196 머지). 제품 head `a5f99d02`.
- 커밋: 직접 조작 구현, 직접 입력 배속 복원 수정.
- 전체 회귀(복원 수정 전 `e142399d`): `npm run build` 성공, `npm test` 682 통과·5 건너뜀, `npx playwright test` 1,950 통과·1 실패.
- 그 1건은 `instrument-practice.spec.js:697`(DP1B-S3)의 기존 간헐 실패다. `--repeat-each=20 --workers=4`에서 이 브랜치 7/80, `main` 6/80. 고치지 않았다.
- 복원 수정 뒤: practice·native-deeplink·remote-player E2E 136/136, `npm test` 682 통과. 전체 E2E는 다시 돌리지 않았다.
- CI: [run 52511674042](https://github.com/choise-hun/doloop/actions/runs/52511674042) 통과(PR 스모크 E2E, Kotlin skipped).
- 리뷰: Codex P2 1건, 반영·resolve.
- 남음: 앱 딥링크(`nativeDeepLink.ts`)는 `r`을 0.25~1만 받는다. 1배 초과 배속이 담긴 `ulevelp://` 링크는 그 값이 빠진다. 계약 변경이라 손대지 않았다.
- 미실행: 실기기, 실제 YouTube 미디어, 배포.
