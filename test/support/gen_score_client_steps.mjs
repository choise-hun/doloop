// 클라이언트(frontend/src/lib/score/scoreLayout.mts) 함수로 실제 저장 순서의 요청 본문을 만들어
// src/test/resources/score/client_layout_steps.json 에 쓴다. Kotlin ClientLayoutCrossCheckTest가 서버에 그대로 넣는다.
// 실행: node test/support/gen_score_client_steps.mjs   (scoreLayout.mts를 고치면 다시 만들어 커밋)
import fs from 'node:fs';
const OUT = new URL('../../src/test/resources/score/client_layout_steps.json', import.meta.url);
const L = await import('../../frontend/src/lib/score/scoreLayout.mts');
const sys = (ms, staff = true, warnings = [], top = 380, bottom = 610) => ({
  tab: { top: 500, bottom: 585, left: 60, right: 1100, gap: 17, lines: [] },
  staff: staff ? { top: 400, bottom: 440, lines: [] } : null,
  top, bottom, barXs: [], warnings, measures: ms.map(([x0, x1]) => ({ x0, x1 })),
});
const det = (systems) => ({ width: 1200, height: 1600, result: { systems } });
const steps = [];
let rev = 1, saved, h;
const save = (name, layout, merges = {}, status) => {
  const moved = L.computeMoved(saved ?? layout, layout, merges);
  steps.push({ kind: 'layout', name, rev, status: status ?? null, moved, layout });
  saved = layout; rev += 1;
};
// 1 자동 자르기 결과 첫 저장(ready) — 3쪽: 정상 / 좁은 칸·오선 없음 / 빈 쪽
let lay = L.layoutFromDetections([
  det([sys([[60, 400], [400, 740], [740, 1100]], true, [], 100, 330), sys([[60, 600], [600, 1100]], false, ['narrow-merged:300'], 400, 630)]),
  det([sys([[60, 300], [300, 700], [700, 1100]], true, ['bar-doubt:5'], 100, 330)]),
  det([]),
]);
save('자동 자르기 결과 저장', lay, {}, 'ready');
h = L.createHistory(lay);
const ids = () => L.measureOrder(h.present.layout).map((r) => r.measure.id);
// 2 템포 변경점 (나중에 합쳐질 마디 포함)
steps.push({ kind: 'tempo', name: '템포 변경', rev, tempo: { base: { bpm: 96, num: 4, den: 4 }, changes: [{ measureId: ids()[2], bpm: 80 }, { measureId: ids()[1], num: 3, den: 4 }] } });
rev += 1;
// 3 나누기
let r = L.splitMeasure(h.present.layout, ids()[0], 0.2);
h = L.pushHistory(h, r.layout); save('마디 나누기', h.present.layout, h.present.merges);
// 4 합치기(ids()[2]가 앞 마디에 합쳐짐 → 서버 moved/템포 이동)
const target = ids()[3];
const m = L.mergeWithPrevious(h.present.layout, target);
h = L.pushHistory(h, m.layout, m.moved); save('마디 합치기', h.present.layout, h.present.merges);
// 5 선 끌기
const s0 = h.present.layout.pages[0].systems[0];
h = L.pushHistory(h, L.moveBar(h.present.layout, s0.id, 0, s0.measures[0].x1 + 0.03)); save('마디선 끌기', h.present.layout, h.present.merges);
// 6 단 추가 + 나누기 2회
let a = L.addSystem(h.present.layout, 3, [0.05, 0.1, 0.95, 0.2]);
h = L.pushHistory(h, a.layout);
let sp = L.splitMeasure(h.present.layout, L.findSystem(h.present.layout, a.systemId).system.measures[0].id, 0.5);
h = L.pushHistory(h, sp.layout); save('3쪽 단 추가 + 나누기', h.present.layout, h.present.merges);
// 7 쪽 제외 + 살펴볼 곳 처리 + 사용자 표시 + 안내 닫기
let l7 = L.setPageExcluded(h.present.layout, 2, true);
l7 = L.dismissReview(l7, l7.review[0]);
l7 = L.markReview(l7, L.measureOrder(l7)[0].measure.id);
l7 = L.dismissHint(l7);
h = L.pushHistory(h, l7); save('쪽 제외·살펴볼 곳·표시', h.present.layout, h.present.merges);
// 8 되돌리기 → 다시 하기 후 저장(되돌린 상태 저장)
h = L.undoHistory(h); save('되돌리기 후 저장', h.present.layout, h.present.merges);
// 9 쪽 다시 자르기
const l9 = L.replacePage(h.present.layout, 1, det([sys([[60, 580], [580, 1100]], true, [], 100, 330)]));
h = L.pushHistory(h, l9); save('1쪽 다시 자르기', h.present.layout, h.present.merges);
fs.writeFileSync(OUT, JSON.stringify(steps, null, 1) + '\n');
console.log(steps.map((s) => `${s.kind} ${s.name} rev=${s.rev} moved=${JSON.stringify(s.moved ?? [])}`).join('\n'));
