// test/sc5_score_strip.test.js
// DC-3a: 지금 마디와 다음 마디의 폭 계산(같은 배율로 가로 채우기·상한·마지막 마디)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../frontend/src/lib/score/scoreStrip.mts');

test('DC3-S1 두 마디를 같은 배율로 컨테이너에 채운다', async () => {
  const { pairWidths } = await load();
  assert.deepEqual(pairWidths(0.4, 0.4, 700), { now: 350, next: 350 });
  const { now, next } = pairWidths(0.5, 0.25, 600);
  assert.deepEqual({ now, next }, { now: 400, next: 200 });
});

test('DC3-S2 짧은 마디는 상한 배율까지만 커지고, 폭의 합은 컨테이너를 넘지 않는다', async () => {
  const { pairWidths, PAIR_MAX_PAGE_PX } = await load();
  assert.deepEqual(pairWidths(0.1, 0.1, 1200), { now: PAIR_MAX_PAGE_PX * 0.1, next: PAIR_MAX_PAGE_PX * 0.1 });
  for (const [a, b, w] of [[0.33, 0.47, 691], [2, 0.3, 350], [0.21, 0.19, 333]]) {
    const pair = pairWidths(a, b, w);
    assert.ok(pair.now + pair.next <= w);
    assert.ok(pair.now > 0 && pair.next > 0);
  }
});

test('DC3-S3 마지막 마디는 짝이 있을 때와 같은 크기이고, 폭을 모르면 0이다', async () => {
  const { pairWidths } = await load();
  assert.deepEqual(pairWidths(0.4, null, 700), { now: 350, next: 0 });
  assert.deepEqual(pairWidths(0.4, 0.4, 0), { now: 0, next: 0 });
  assert.deepEqual(pairWidths(0, null, 700), { now: 0, next: 0 });
});
