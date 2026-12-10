# SC-6 결과 — SCORES 탭 TAB 플레이어

> 2026-12-10 / `feat/score-tab-player` / 시니어(Claude) 원스톱 구현. 화면 계약: [화면계약_악보띠 §SC-6](../명세/화면계약_악보띠.md#sc-6-tab-플레이어-2026-12-10-확정).

## 시작점

외부 검토(TAB 자르기 개선안 5항목)를 현재 코드와 대조해 평가했다. 1번(줄 간격 기준 크기)은 이미 구현돼 있었지만 묶음 맞춤 배율(0.82~1.25)이 크기를 다시 흔들었고, 2번(이전 마디 오선 꼬리)의 원인은 탐지가 아니라 크롭 여백 `±0.004`와 칸 간격 6px였다. 사용자 지시: 4번 제외, 5번 둘 다 제외, 나머지 진행 + 지금 마디 색 연하게 + 재생 줄·속도·구간 반복을 TAB 기준으로. 확인 질문 4건은 모두 추천안(카드 조작 제거 / % 속도 없애고 BPM 섹션만 / 프리셋·여유 초 숨김 / 3a 빈 행 압축 제외).

## 바꾼 것

- 띠: 마디선 중심에서 여백 없이 자르고(`alignedCrop`·`measureCrop`) 간격 0(`STRIP_GAP`). 묶음 배율은 0.95~1.05(`STRIP_SHRINK`·`STRIP_GROW`). 이전 쪽 계산 `prevStart` 추가. `ScoreStrip`이 보이는 묶음(`start·end·prev`)을 `onRange`로 알린다.
- `⋯` → TAB만 보기(`alignGeo(order, { tabOnly })`, `TAB_ONLY_UP = 8.5`, localStorage `ulevelp.score.tabOnly`).
- 지금 마디 바탕색 9% → 5%.
- 메트로놈: `loop` 옵션·`setLoop`(끝 마디 뒤 시작 마디로), 속도 배율을 반올림 없이(25~300%), `bpmSpeedPct`·`clampPracticeBpm`.
- `ScoreCard` → `ScoreTransport`(상태 + 고정 참조 동작)를 `onTransport`로 PLAYER에 넘긴다. 메트로놈 모드 카드의 `연습 시작`·`− 100% +`·`‹ n/총 ›` 제거, 영상 맞춤 모드에는 맞춤점 도구와 마디 이동을 남김.
- `PracticePage`: SCORES 메트로놈 모드에서 `|<`(구간 처음)·`‹ ›`(쪽 넘김)·▶(연습)·반복이 악보 기준, 속도 섹션은 BPM, 구간 섹션은 마디(프리셋·`0s` 숨김), 키보드 안내·단축키도 악보 기준.
- i18n: `score.tp.*`·`score.menu.tabOnly` 추가(ko·en·ja), `score.speed.*` 삭제, `score.state.running`은 BPM 문구.
- 서버·DB·API·레이아웃 JSON 계약 변경 없음.

## 흐름 점검 F1~F5

[화면계약_악보띠 §SC-6 흐름 점검](../명세/화면계약_악보띠.md#흐름-점검-f1f5-sc-6)에 적은 대로 실제 화면에서 눌러 확인했다(1300·390px 스크린샷, 실제 구매 PDF `tsuyume_medley.pdf` 225마디 + 가짜 API): 다음 쪽 → 5~8마디, 시작 5·끝 7 지정 → `3마디`·`반복 중`, BPM 120 → 110, TAB만 보기로 띠 세로 약 270 → 120px.

## 검증

- `npx tsc --noEmit` 통과, `npx vite build` 통과.
- 단위 `node --test test/sc5_score_strip.test.js test/sc4_score_sync.test.js test/sc3_score_layout.test.js test/i18n.test.js`: 51 통과, 1 실패(`LA-1` — 주석 줄을 한글로 잡는 Windows 기존 실패. 변경 전 main에서도 같은 방식으로 실패, CI(Linux)에서 확인).
- E2E 악보·배치(`score-practice`·`layout/score`) 2회 반복 154/154 통과. 전체 E2E 1446건 중 1443 통과, 3 실패(`AU2-E3`·`PF1-03`·`NA-4`) — main 빌드로 같은 3건을 돌려도 실패하는 기존 실패.
- 화면 직접 조작: 실제 PDF로 390·768·1300·1600px 스크린샷(쪽 넘김·구간 지정·반복·BPM·TAB만 보기).

## 남은 것

- 4번(줄 첫머리 분리)·5번·3a는 사용자 결정으로 하지 않음.
- 실기기 소리(메트로놈 구간 반복 청취)·운영 Supabase 확인은 미실행(서버 변경 없음).
- 390px처럼 한 쪽에 1마디만 들어가는 폭은 크기 고정 때문에 오른쪽이 조금 빈다(결정 T2의 결과).
