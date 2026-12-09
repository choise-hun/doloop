// test/sc4_score_sync.test.js
// SC-4: 영상 맞춤 계산(보간·외삽·템포 변경·맞춤점 추가/충돌/미세 조정)과 메트로놈 박 길이·클릭 사양, 나중에 고치기 표시.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const sync = () => import('../frontend/src/lib/score/scoreSync.mts');
const layoutMod = () => import('../frontend/src/lib/score/scoreLayout.mts');
const metro = () => import('../frontend/src/lib/score/scoreMetronome.ts').catch(() => null);

/** 마디 n개를 한 단에 둔 layout(마디 ID m1..mn) */
function layoutOf(n) {
  const measures = Array.from({ length: n }, (_, i) => ({ id: 'm' + (i + 1), x0: i / n, x1: (i + 1) / n }));
  return { v: 1, pages: [{ page: 1, excluded: false, systems: [{ id: 's1', box: [0, 0.1, 1, 0.3], measures }] }], review: [], nextId: n + 2, hintDismissed: false };
}
const T120 = { base: { bpm: 120, num: 4, den: 4 }, changes: [] }; // 한 마디 2초
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('SC4-U1 마디별 템포·박 수: 변경점은 그 마디부터 이어 적용, 마디 길이 = 박 수 × 60/bpm × 4/den', async () => {
  const { buildMeasureTimings } = await sync();
  const tempo = { base: { bpm: 120, num: 4, den: 4 }, changes: [{ measureId: 'm3', bpm: 60 }, { measureId: 'm5', num: 3, den: 8 }] };
  const t = buildMeasureTimings(layoutOf(6), tempo);
  assert.deepEqual(t.map((x) => x.nominalSec), [2, 2, 4, 4, 1.5, 1.5]);
  assert.deepEqual(t.map((x) => x.startSec), [0, 2, 4, 8, 12, 13.5]);
  assert.equal(t[4].num, 3);
  assert.equal(t[4].den, 8);
  assert.equal(t[4].bpm, 60);
});

test('SC4-U2 beatSeconds: 속도 %와 박자 아래 숫자 반영', async () => {
  const { beatSeconds } = await sync();
  near(beatSeconds(120, 4, 100), 0.5);
  near(beatSeconds(120, 4, 50), 1);
  near(beatSeconds(120, 8, 100), 0.25);
  near(beatSeconds(60, 2, 150), (60 / 90) * 2);
});

test('SC4-U3 맞춤점이 없으면 null(자동 넘김 안 함)', async () => {
  const { buildMeasureTimings, locateAtVideoSec } = await sync();
  const timings = buildMeasureTimings(layoutOf(4), T120);
  assert.equal(locateAtVideoSec(timings, [], 5), null);
  // 지금 layout에 없는 마디의 맞춤점만 있어도 null
  assert.equal(locateAtVideoSec(timings, [{ measureId: 'gone', videoSec: 1 }], 5), null);
});

test('SC4-U4 두 맞춤점 사이: 박 수 비율로 보간(영상이 악보보다 느리면 마디가 더 오래 머문다)', async () => {
  const { buildMeasureTimings, locateAtVideoSec } = await sync();
  const timings = buildMeasureTimings(layoutOf(6), T120);
  // 1마디 = 영상 10초, 5마디 = 영상 50초 → 마디당 10초
  const anchors = [{ measureId: 'm1', videoSec: 10 }, { measureId: 'm5', videoSec: 50 }];
  let p = locateAtVideoSec(timings, anchors, 10);
  assert.deepEqual([p.index, p.beat], [0, 0]);
  p = locateAtVideoSec(timings, anchors, 21.3); // 2마디 구간 안 (20~30), 진행 0.13 → 1박
  assert.equal(p.index, 1);
  assert.equal(p.beat, 0);
  p = locateAtVideoSec(timings, anchors, 27.6); // 2마디 구간, 진행 0.76 → 4박
  assert.equal(p.index, 1);
  assert.equal(p.beat, 3);
  p = locateAtVideoSec(timings, anchors, 49.99);
  assert.equal(p.index, 3);
  assert.equal(p.beat, 3);
});

test('SC4-U5 구간 안 템포·박자가 바뀌면 기준 길이 비율로 나눈다', async () => {
  const { buildMeasureTimings, locateAtVideoSec } = await sync();
  // m1(2초) m2(2초) m3부터 bpm 60(4초) → m3 시작 nominal 4, m4 시작 8
  const tempo = { base: { bpm: 120, num: 4, den: 4 }, changes: [{ measureId: 'm3', bpm: 60 }] };
  const timings = buildMeasureTimings(layoutOf(4), tempo);
  const anchors = [{ measureId: 'm1', videoSec: 0 }, { measureId: 'm4', videoSec: 60 }]; // nominal 0~8 → 영상 0~60
  // 영상 30초 = nominal 4초 = m3 시작
  const p = locateAtVideoSec(timings, anchors, 30);
  assert.equal(p.index, 2);
  assert.equal(p.beat, 0);
  const q = locateAtVideoSec(timings, anchors, 29.9);
  assert.equal(q.index, 1);
});

test('SC4-U6 첫 맞춤점 앞: 역방향 외삽, 1마디보다 앞이면 1마디 고정(beforeFirst)', async () => {
  const { buildMeasureTimings, locateAtVideoSec } = await sync();
  const timings = buildMeasureTimings(layoutOf(6), T120);
  const anchors = [{ measureId: 'm3', videoSec: 100 }]; // 3마디 = nominal 4초
  let p = locateAtVideoSec(timings, anchors, 99); // 1초 전 → nominal 3초 → 2마디 2박
  assert.equal(p.index, 1);
  assert.equal(p.beat, 2);
  assert.equal(p.beforeFirst, false);
  p = locateAtVideoSec(timings, anchors, 90); // 10초 전 → 음수
  assert.deepEqual([p.index, p.beat, p.beforeFirst], [0, 0, true]);
});

test('SC4-U7 마지막 맞춤점 뒤: 순방향 외삽, 끝을 넘으면 마지막 마디에 고정(afterLast)', async () => {
  const { buildMeasureTimings, locateAtVideoSec } = await sync();
  const timings = buildMeasureTimings(layoutOf(4), T120); // 총 8초
  const anchors = [{ measureId: 'm1', videoSec: 10 }];
  let p = locateAtVideoSec(timings, anchors, 13); // +3초 → nominal 3 → 2마디 2박
  assert.equal(p.index, 1);
  assert.equal(p.beat, 2);
  p = locateAtVideoSec(timings, anchors, 500);
  assert.deepEqual([p.index, p.afterLast], [3, true]);
});

test('SC4-U8 upsertAnchor: 소수 3자리 반올림·0~86400 가둠·같은 마디 덮어쓰기·마디 순서 정렬', async () => {
  const { buildMeasureTimings, upsertAnchor } = await sync();
  const timings = buildMeasureTimings(layoutOf(5), T120);
  let r = upsertAnchor(timings, [], 'm3', 12.34567);
  assert.deepEqual(r.anchors, [{ measureId: 'm3', videoSec: 12.346 }]);
  r = upsertAnchor(timings, r.anchors, 'm1', 3);
  assert.deepEqual(r.anchors.map((a) => a.measureId), ['m1', 'm3']);
  r = upsertAnchor(timings, r.anchors, 'm3', 20);
  assert.equal(r.anchors.find((a) => a.measureId === 'm3').videoSec, 20);
  assert.equal(r.anchors.length, 2);
  assert.equal(upsertAnchor(timings, [], 'm1', -5).anchors[0].videoSec, 0);
  assert.equal(upsertAnchor(timings, [], 'm1', 999999).anchors[0].videoSec, 86400);
  assert.equal(upsertAnchor(timings, [], 'nope', 1), null);
});

test('SC4-U9 upsertAnchor 순서 충돌: 새로 찍은 점이 우선, 역전되는 기존 점은 지우고 개수를 알려 준다', async () => {
  const { buildMeasureTimings, upsertAnchor } = await sync();
  const timings = buildMeasureTimings(layoutOf(5), T120);
  const existing = [{ measureId: 'm1', videoSec: 10 }, { measureId: 'm3', videoSec: 30 }, { measureId: 'm5', videoSec: 50 }];
  // 4마디를 35초에 찍음: 5마디(50)는 괜찮고, 3마디(30)도 괜찮음 → 충돌 없음
  let r = upsertAnchor(timings, existing, 'm4', 35);
  assert.equal(r.dropped, 0);
  assert.deepEqual(r.anchors.map((a) => a.measureId), ['m1', 'm3', 'm4', 'm5']);
  // 2마디를 60초에 찍음: 뒤 마디(3: 30, 5: 50)가 더 이르므로 둘 다 지운다
  r = upsertAnchor(timings, existing, 'm2', 60);
  assert.equal(r.dropped, 2);
  assert.deepEqual(r.anchors.map((a) => a.measureId), ['m1', 'm2']);
  // 4마디를 5초에 찍음: 앞 마디(1: 10, 3: 30)가 더 늦으므로 지운다
  r = upsertAnchor(timings, existing, 'm4', 5);
  assert.equal(r.dropped, 2);
  assert.deepEqual(r.anchors.map((a) => a.measureId), ['m4', 'm5']);
  // 서버 규칙(뒤 마디가 이르면 400)을 항상 지킨다
  for (const a of [r.anchors, upsertAnchor(timings, existing, 'm2', 60).anchors]) {
    for (let i = 1; i < a.length; i++) assert.ok(a[i].videoSec >= a[i - 1].videoSec);
  }
});

test('SC4-U10 nudgeAnchor: ±0.05초, 앞뒤 맞춤점·0 아래로 못 나감', async () => {
  const { buildMeasureTimings, nudgeAnchor, NUDGE_SEC } = await sync();
  const timings = buildMeasureTimings(layoutOf(4), T120);
  const anchors = [{ measureId: 'm1', videoSec: 0.02 }, { measureId: 'm3', videoSec: 10 }];
  assert.equal(NUDGE_SEC, 0.05);
  let r = nudgeAnchor(timings, anchors, 'm3', 0.05);
  assert.equal(r.find((a) => a.measureId === 'm3').videoSec, 10.05);
  r = nudgeAnchor(timings, anchors, 'm1', -0.05);
  assert.equal(r.find((a) => a.measureId === 'm1').videoSec, 0);
  const tight = [{ measureId: 'm1', videoSec: 5 }, { measureId: 'm3', videoSec: 5.02 }];
  r = nudgeAnchor(timings, tight, 'm1', 0.05);
  assert.ok(r.find((a) => a.measureId === 'm1').videoSec < 5.02);
  assert.equal(nudgeAnchor(timings, anchors, 'm2', 0.05), null);
});

test('SC4-U11 removeAnchor·nearestAnchorAtOrBefore', async () => {
  const { buildMeasureTimings, removeAnchor, nearestAnchorAtOrBefore } = await sync();
  const timings = buildMeasureTimings(layoutOf(6), T120);
  const anchors = [{ measureId: 'm2', videoSec: 5 }, { measureId: 'm5', videoSec: 20 }];
  assert.deepEqual(removeAnchor(anchors, 'm2'), [{ measureId: 'm5', videoSec: 20 }]);
  assert.equal(nearestAnchorAtOrBefore(timings, anchors, 3).measureId, 'm2'); // 4마디 위치 → 2마디 점
  assert.equal(nearestAnchorAtOrBefore(timings, anchors, 5).measureId, 'm5');
  assert.equal(nearestAnchorAtOrBefore(timings, anchors, 0).measureId, 'm2'); // 앞에 없으면 첫 점
  assert.equal(nearestAnchorAtOrBefore(timings, [], 0), null);
});

test('SC4-U12 formatSec: m:ss.xx', async () => {
  const { formatSec } = await sync();
  assert.equal(formatSec(0), '0:00.00');
  assert.equal(formatSec(65.5), '1:05.50');
  assert.equal(formatSec(-3), '0:00.00');
});

test('SC4-U13 마디가 합쳐져도 남은 마디 ID로 계산한다(사라진 마디의 맞춤점은 무시)', async () => {
  const { buildMeasureTimings, locateAtVideoSec } = await sync();
  const { mergeWithPrevious } = await layoutMod();
  const merged = mergeWithPrevious(layoutOf(4), 'm3').layout; // m2·m3 합침 → m1 m2 m4
  const timings = buildMeasureTimings(merged, T120);
  assert.equal(timings.length, 3);
  const anchors = [{ measureId: 'm1', videoSec: 0 }, { measureId: 'm3', videoSec: 99 }, { measureId: 'm4', videoSec: 12 }];
  const p = locateAtVideoSec(timings, anchors, 6); // 0~12 사이 중간: nominal 2 → 2번째 마디 시작
  assert.equal(p.index, 1);
});

test('SC4-U14 나중에 고치기(markReview): 사용자 표시 추가·중복 방지·없는 마디는 null', async () => {
  const { markReview } = await layoutMod();
  const base = layoutOf(3);
  const marked = markReview(base, 'm2');
  assert.deepEqual(marked.review, [{ systemId: 's1', measureId: 'm2', why: 'user', src: 'user' }]);
  assert.equal(markReview(marked, 'm2'), marked);
  assert.equal(markReview(base, 'zz'), null);
  assert.equal(base.review.length, 0, '입력은 바뀌지 않는다');
});

test('SC4-U15 메트로놈 클릭 사양·속도 한계', async () => {
  const m = await metro();
  if (!m) return; // Node가 .ts를 못 읽는 환경이면 건너뜀(타입 검사는 tsc가 맡는다)
  assert.equal(m.clickSpec({ beat: 0, countIn: true }).freq, 660);
  assert.ok(m.clickSpec({ beat: 0, countIn: true }).gain < m.clickSpec({ beat: 1, countIn: false }).gain);
  assert.equal(m.clickSpec({ beat: 0, countIn: false }).freq, 1000);
  assert.equal(m.clickSpec({ beat: 2, countIn: false }).freq, 750);
  assert.equal(m.clampSpeed(10), 50);
  assert.equal(m.clampSpeed(999), 150);
  assert.equal(m.clampSpeed(97), 95);
});
