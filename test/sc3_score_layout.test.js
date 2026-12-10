// test/sc3_score_layout.test.js
// SC-3: 악보 자르기 결과(layout) 편집 연산·마디 ID 이동·되돌리기·템포 범위. 서버 계약(SC-2 §3)과 같은 모양을 지키는지 본다.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../frontend/src/lib/score/scoreLayout.mts');
const ID = /^[sm][0-9a-z]{1,15}$/;

function sys(measures, staff = true, warnings = []) {
  return {
    tab: { top: 500, bottom: 585, left: 60, right: 1100, gap: 17, lines: [] },
    staff: staff ? { top: 400, bottom: 440, lines: [] } : null,
    top: 380, bottom: 610, barXs: [], warnings,
    measures: measures.map(([x0, x1]) => ({ x0, x1 })),
  };
}
const detection = (systems) => ({ width: 1200, height: 1600, result: { systems } });

/** 서버 SC-2 §3.1 검사의 핵심(좌표 0~1·x0<x1·ID 형식·유일) */
function assertServerShape(layout) {
  assert.equal(layout.v, 1);
  const seen = new Set();
  layout.pages.forEach((p, i) => {
    assert.equal(p.page, i + 1);
    for (const s of p.systems) {
      assert.match(s.id, ID); assert.ok(!seen.has(s.id)); seen.add(s.id);
      const [x0, y0, x1, y1] = s.box;
      for (const v of s.box) assert.ok(v >= 0 && v <= 1);
      assert.ok(x0 < x1 && y0 < y1);
      for (const m of s.measures) {
        assert.match(m.id, ID); assert.ok(!seen.has(m.id)); seen.add(m.id);
        assert.ok(m.x0 >= 0 && m.x1 <= 1 && m.x0 < m.x1);
      }
    }
  });
}

async function sample() {
  const L = await load();
  return L.layoutFromDetections([
    detection([sys([[60, 400], [400, 740], [740, 1100]]), sys([[60, 600], [600, 1100]], false, ['narrow-merged:300'])]),
    detection([]),
  ]);
}

test('SC3-L1 검출 → layout: 서버 모양·0~1 좌표·쪽 수·경고 → 살펴볼 곳', async () => {
  const L = await load();
  const layout = await sample();
  assertServerShape(layout);
  assert.equal(layout.pages.length, 2);
  assert.equal(L.measureCount(layout), 5);
  assert.equal(L.systemCount(layout), 2);
  const whys = layout.review.map((r) => r.why).sort();
  // 두 번째 단: 좁은 칸 합침 + (다른 단에는 오선이 있는데 이 단만 없음) 오선 없음
  assert.deepEqual(whys, ['narrow-merged', 'no-staff']);
  assert.ok(layout.review.every((r) => r.src === 'auto'));
});

test('SC3-L2 TAB만 있는 악보(어느 단도 오선 없음)는 오선 없음을 경고하지 않는다', async () => {
  const L = await load();
  const layout = L.layoutFromDetections([detection([sys([[60, 600], [600, 1100]], false)])]);
  assert.deepEqual(layout.review, []);
});

test('SC3-L3 나누기: 왼쪽이 원래 ID·오른쪽 새 ID, 너무 좁으면 거절, 그 단의 자동 경고는 지워짐', async () => {
  const L = await load();
  const layout = await sample();
  const target = layout.pages[0].systems[1].measures[0];
  const out = L.splitMeasure(layout, target.id, (target.x0 + target.x1) / 2);
  assert.ok(out);
  assertServerShape(out.layout);
  const ms = out.layout.pages[0].systems[1].measures;
  assert.equal(ms.length, 3);
  assert.equal(ms[0].id, target.id);
  assert.equal(ms[1].id, out.newId);
  assert.equal(ms[0].x1, ms[1].x0);
  assert.equal(out.layout.review.filter((r) => r.systemId === layout.pages[0].systems[1].id).length, 0, '고친 단의 경고는 지워진다');
  assert.ok(out.layout.fixed.includes(layout.pages[0].systems[1].id));
  assert.equal(L.splitMeasure(layout, target.id, target.x0 + 0.001), null);
  assert.deepEqual(layout, await sample(), '원본은 바뀌지 않는다');
});

test('SC3-L4 합치기: 왼쪽 ID가 남고 moved를 돌려줌, 단의 첫 마디는 합칠 수 없음', async () => {
  const L = await load();
  const layout = await sample();
  const sysA = layout.pages[0].systems[0];
  assert.equal(L.mergeWithPrevious(layout, sysA.measures[0].id), null);
  const out = L.mergeWithPrevious(layout, sysA.measures[1].id);
  assert.deepEqual(out.moved, { from: sysA.measures[1].id, to: sysA.measures[0].id });
  const ms = out.layout.pages[0].systems[0].measures;
  assert.equal(ms.length, 2);
  assert.equal(ms[0].x1, sysA.measures[1].x1);
  assertServerShape(out.layout);
});

test('SC3-L5 마디선 끌기: 이웃을 최소 폭 이상 남기고 단 경계 밖으로 못 감', async () => {
  const L = await load();
  const layout = await sample();
  const s = layout.pages[0].systems[0];
  const moved = L.moveBar(layout, s.id, 0, 0.2);
  assert.equal(moved.pages[0].systems[0].measures[0].x1, 0.2);
  assert.equal(moved.pages[0].systems[0].measures[1].x0, 0.2);
  const clamped = L.moveBar(layout, s.id, 0, 5);
  assert.ok(clamped.pages[0].systems[0].measures[1].x1 - clamped.pages[0].systems[0].measures[1].x0 >= L.MIN_MEASURE_W - 1e-9);
  assertServerShape(clamped);
  assert.equal(L.moveBar(layout, s.id, 9, 0.5), null);
});

test('SC3-L6 단 추가·쪽 제외·마디 번호는 제외한 쪽을 건너뜀', async () => {
  const L = await load();
  const layout = await sample();
  const added = L.addSystem(layout, 2, [0.1, 0.2, 0.9, 0.3]);
  assert.ok(added);
  assertServerShape(added.layout);
  assert.equal(L.measureCount(added.layout), 6);
  assert.equal(L.addSystem(layout, 2, [0.1, 0.2, 0.1005, 0.3]), null, '너무 좁은 단');
  const excluded = L.setPageExcluded(added.layout, 1, true);
  assert.equal(L.measureCount(excluded), 1);
  assert.equal(L.measureOrder(excluded)[0].number, 1);
  assert.deepEqual(L.activeReview(excluded), [], '제외한 쪽의 살펴볼 곳은 세지 않는다');
  assert.equal(L.pageStatus(excluded, excluded.pages[0]).status, 'excluded');
});

test('SC3-L7 이 쪽 다시 자르기: 새 ID 부여·ID 충돌 없음·옛 표시 제거', async () => {
  const L = await load();
  const layout = await sample();
  const out = L.replacePage(layout, 1, detection([sys([[60, 500], [500, 1100]])]));
  assertServerShape(out);
  assert.equal(out.pages[0].systems.length, 1);
  assert.equal(L.measureCount(out), 2);
  assert.deepEqual(out.review, []);
  assert.ok(out.nextId > layout.nextId);
});

test('SC3-L8 사용자 표시(나중에 고치기)·괜찮아요·안내 닫기', async () => {
  const L = await load();
  const layout = await sample();
  const m = layout.pages[0].systems[0].measures[1];
  const marked = L.markReview(layout, m.id);
  const mine = marked.review.find((r) => r.src === 'user');
  assert.deepEqual({ ...mine }, { systemId: layout.pages[0].systems[0].id, measureId: m.id, why: 'user', src: 'user' });
  assert.equal(L.markReview(marked, m.id), marked, '같은 마디 표시는 한 번만');
  const cleared = L.dismissReview(marked, mine);
  assert.equal(cleared.review.some((r) => r.src === 'user'), false);
  assert.equal(L.dismissHint(layout).hintDismissed, true);
});

test('SC3-L9 마디 ID 이동 계산: 합치기 사슬·되돌린 뒤·사라진 마디(고아)', async () => {
  const L = await load();
  const base = await sample();
  const [a, b, c] = base.pages[0].systems[0].measures;
  // m_b를 m_a에 합친 뒤, 그 결과(m_a)에 m_c를 또 합침 → c → a
  let h = L.createHistory(base);
  const m1 = L.mergeWithPrevious(h.present.layout, b.id);
  h = L.pushHistory(h, m1.layout, m1.moved);
  const m2 = L.mergeWithPrevious(h.present.layout, c.id);
  h = L.pushHistory(h, m2.layout, m2.moved);
  const moved = L.computeMoved(base, h.present.layout, h.present.merges);
  assert.deepEqual(moved.sort((x, y) => x.from.localeCompare(y.from)), [{ from: b.id, to: a.id }, { from: c.id, to: a.id }].sort((x, y) => x.from.localeCompare(y.from)));
  // 되돌리면 이동 없음
  const undone = L.undoHistory(L.undoHistory(h));
  assert.deepEqual(L.computeMoved(base, undone.present.layout, undone.present.merges), []);
  // 다시 하기로 복구
  const redone = L.redoHistory(L.undoHistory(h));
  assert.equal(L.measureCount(redone.present.layout), 3);
  // 다시 자르기로 사라진 마디는 moved에 없다(서버가 정리)
  const recut = L.replacePage(base, 1, detection([sys([[60, 1100]])]));
  assert.deepEqual(L.computeMoved(base, recut, {}), []);
  // 제외한 쪽으로 합쳐진 마디(연습 순서 밖)는 보내지 않는다
  const excluded = L.setPageExcluded(m1.layout, 1, true);
  assert.deepEqual(L.computeMoved(base, excluded, { [b.id]: a.id }), []);
});

test('SC3-L10 되돌리기·다시 하기: 새 변경이 다시 하기 목록을 지우고 한도 100', async () => {
  const L = await load();
  const base = await sample();
  let h = L.createHistory(base);
  const a = L.moveBar(h.present.layout, base.pages[0].systems[0].id, 0, 0.2);
  h = L.pushHistory(h, a);
  h = L.undoHistory(h);
  assert.equal(h.future.length, 1);
  const b = L.moveBar(h.present.layout, base.pages[0].systems[0].id, 0, 0.25);
  h = L.pushHistory(h, b);
  assert.equal(h.future.length, 0);
  assert.equal(L.pushHistory(h, h.present.layout), h, '같은 layout은 기록하지 않는다');
  for (let i = 0; i < 150; i++) h = L.pushHistory(h, L.moveBar(h.present.layout, base.pages[0].systems[0].id, 0, 0.2 + (i % 2) * 0.01 + 0.001 * i));
  assert.ok(h.past.length <= 100);
});

test('SC3-L11 템포 범위(서버 SC-2 §3.2와 같음)', async () => {
  const L = await load();
  assert.equal(L.validateTempoField('bpm', 19), 'range');
  assert.equal(L.validateTempoField('bpm', 401), 'range');
  assert.equal(L.validateTempoField('bpm', 20), null);
  assert.equal(L.validateTempoField('bpm', 400), null);
  assert.equal(L.validateTempoField('num', 0), 'range');
  assert.equal(L.validateTempoField('num', 33), 'range');
  assert.equal(L.validateTempoField('num', 3.5), 'range');
  assert.equal(L.validateTempoField('den', 3), 'range');
  assert.equal(L.validateTempoField('den', 8), null);
  assert.equal(L.validateTempoField('bpm', Number.NaN), 'range');
});

test('SC3-L12 구간 빼기: 번호 건너뜀·나누기 상속·합치기 거절·마지막 하나 보호·되살리기', async () => {
  const L = await load();
  const layout = L.layoutFromDetections([detection([sys([[60, 300], [300, 600], [600, 900], [900, 1100]])])]);
  const ids = L.measureOrder(layout).map((m) => m.measure.id);
  const skipped = L.setMeasuresSkipped(layout, ids.slice(1, 3), true);
  assertServerShape(skipped);
  assert.deepEqual(L.measureOrder(skipped).map((m) => m.measure.id), [ids[0], ids[3]]);
  assert.equal(L.measureOrder(skipped)[1].number, 2, '뺀 뒤 번호가 이어진다');
  assert.equal(L.findMeasure(skipped, ids[1]), undefined);
  assert.equal(L.findMeasureAny(skipped, ids[1]).skipped, true);
  assert.equal(L.findMeasureAny(skipped, ids[1]).number, null);
  assert.deepEqual(L.measureIdsBetween(skipped, ids[3], ids[1]), ids.slice(1));
  // 뺀 구간끼리만 합치고, 뺀/연습 구간은 합치지 않는다
  assert.equal(L.mergeWithPrevious(skipped, ids[1]), null);
  assert.ok(L.mergeWithPrevious(skipped, ids[2]));
  // 뺀 구간은 나눌 수 없고, 연습 구간을 나누면 조각에 skip이 붙지 않는다
  assert.equal(L.splitMeasure(skipped, ids[1], 0.35), null);
  assert.ok(L.splitMeasure(skipped, ids[0], 0.1).layout.pages[0].systems[0].measures.every((m) => !m.skip || ids.slice(1, 3).includes(m.id)));
  // 하나도 안 남기는 변경은 거절
  assert.equal(L.setMeasuresSkipped(layout, ids, true), null);
  // 되살리기: skip 필드가 사라진다
  const back = L.setMeasuresSkipped(skipped, ids.slice(1, 3), false);
  assert.deepEqual(back.pages, layout.pages.map((p) => ({ ...p, systems: p.systems.map((s) => ({ ...s })) })));
  assert.equal(L.setMeasuresSkipped(layout, ids, false), layout, '바뀐 게 없으면 그대로');
});

test('SC3-L13 TAB 기준: 검출 결과에서 저장 · 예전 악보 채우기 · 띠 정렬 계산', async () => {
  const L = await load();
  const A = await import('../frontend/src/lib/score/scoreAlign.mts');
  // sys(): tab.bottom 585, gap 17, 쪽 1200x1600 → b = 585/1600, g = 17/1600
  const layout = L.layoutFromDetections([detection([sys([[60, 600], [600, 1100]])])]);
  const sy = layout.pages[0].systems[0];
  assert.deepEqual(sy.tab, { b: 0.36563, g: 0.01063 });
  assertServerShape(layout);
  // 예전 악보(tab 없음)는 다시 잰 결과로 채운다. 상자 밖의 검출은 붙이지 않는다
  const old = { ...layout, pages: layout.pages.map((p) => ({ ...p, systems: p.systems.map(({ tab, ...rest }) => rest) })) };
  assert.deepEqual(L.pagesMissingTab(old), [1]);
  const filled = L.fillTabRefs(old, 1, detection([sys([[60, 600], [600, 1100]])]));
  assert.deepEqual(filled.pages[0].systems[0].tab, sy.tab);
  assert.equal(filled.pages[0].systems[0].box, old.pages[0].systems[0].box, '상자는 그대로');
  assert.deepEqual(L.pagesMissingTab(filled), []);
  const far = detection([{ ...sys([[60, 600]]), tab: { ...sys([]).tab, bottom: 1500 } }]);
  assert.equal(L.fillTabRefs(old, 1, far), old);
  // 띠 정렬: 줄 간격이 다른 두 단 → 배율이 기준(중앙값)에 맞고, 높이는 가장 큰 단에 맞춘다
  const two = {
    ...layout,
    pages: [{ ...layout.pages[0], systems: [
      { id: 's1', box: [0.05, 0.2, 0.9, 0.4], tab: { b: 0.38, g: 0.01 }, measures: [{ id: 'm1', x0: 0.05, x1: 0.4 }] },
      { id: 's2', box: [0.05, 0.5, 0.9, 0.8], tab: { b: 0.78, g: 0.02 }, measures: [{ id: 'm2', x0: 0.05, x1: 0.4 }] },
    ] }],
  };
  const order = L.measureOrder(two);
  const geo = A.alignGeo(order);
  assert.ok(Math.abs(geo.gRef - 0.015) < 1e-9);
  assert.ok(geo.up >= (0.38 - 0.2 + 0.0) / 0.01 - 14 && geo.up <= A.ALIGN_UP_MAX);
  assert.equal(A.alignScale(order[0], geo), 1.4, '작은 단은 키운다(상한 1.4)');
  assert.ok(Math.abs(A.alignScale(order[1], geo) - 0.75) < 1e-9, '큰 단은 줄인다');
  const c = A.alignedCrop(order[1], geo);
  assert.ok(c.y1 <= 0.8 && c.y0 < c.b && c.y1 > c.b);
  // 기준이 없는 악보는 예전 방식
  const none = L.measureOrder(old);
  assert.equal(A.alignGeo(none), null);
  assert.equal(A.alignedCrop(none[0], null), null);
  assert.equal(A.alignScale(none[0], null), 1);
});

test('SC3-L14 띠 정렬: 배율이 한계에 걸린 단도 그림 안에 다 들어온다 · 못 채운 단 수 세기', async () => {
  const L = await load();
  const A = await import('../frontend/src/lib/score/scoreAlign.mts');
  const mk = (id, b, g, y0) => ({ id: 's' + id, box: [0.05, y0, 0.9, b + g * 1.5], tab: { b, g }, measures: [{ id: 'm' + id, x0: 0.05, x1: 0.4 }] });
  const layout = { v: 1, review: [], nextId: 9, hintDismissed: true, pages: [{ page: 1, excluded: false, systems: [
    mk(1, 0.2, 0.01, 0.1), mk(2, 0.4, 0.01, 0.3), mk(3, 0.7, 0.04, 0.5)] }] };
  const geo = A.alignGeo(L.measureOrder(layout));
  for (const m of L.measureOrder(layout)) {
    const c = A.alignedCrop(m, geo);
    const s = A.alignScale(m, geo);
    assert.ok((c.b - c.y0) * s <= geo.up * geo.gRef + 1e-9, '위쪽이 잘리지 않는다');
    assert.ok((c.y1 - c.b) * s <= geo.down * geo.gRef + 1e-9, '아래쪽이 잘리지 않는다');
  }
  assert.equal(A.alignScale(L.measureOrder(layout)[2], geo), A.ALIGN_SCALE_MIN);
  const none = { ...layout, pages: [{ ...layout.pages[0], systems: layout.pages[0].systems.map(({ tab, ...r }, i) => (i === 0 ? { ...r, tab } : r)) }] };
  assert.equal(L.missingSystems(none), 2);
});
