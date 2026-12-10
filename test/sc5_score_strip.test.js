// test/sc5_score_strip.test.js
// SC-5: TAB 띠 묶음 계산(가로가 찰 만큼 담기·꼭 맞추는 배율·쪽 넘김)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../frontend/src/lib/score/scoreStrip.mts');
const items = (...fracs) => fracs.map((frac) => ({ frac }));

test('SC5-S1 가로가 찰 만큼만 담는다(1174px, 마디 폭 0.33 × 5 → 3개)', async () => {
  const { packEnd } = await load();
  // 1174px 화면에서 쪽 폭 = 1174px, 마디 하나 = 352px, 3개 + 간격 12 = 1068 ≤ 1174 < 4개
  assert.equal(packEnd(items(0.33, 0.33, 0.33, 0.33, 0.33), 0, 1174), 3);
  assert.equal(packEnd(items(0.3, 0.3, 0.3, 0.3, 0.3), 0, 1174), 3); // SC-6: 5%까지만 줄인다(352×4=1408은 못 담음)
  assert.equal(packEnd(items(0.25, 0.25, 0.25, 0.25, 0.25), 0, 1174), 4);
});

test('SC5-S2 마디 폭이 다르면 담기는 수도 다르다(넓은 마디 2개 / 좁은 마디 5개)', async () => {
  const { packEnd } = await load();
  assert.equal(packEnd(items(0.5, 0.45, 0.4), 0, 1174), 2);
  assert.equal(packEnd(items(0.48, 0.55), 0, 1214), 2); // 1.03배 넘치지만 5% 안이라 줄여서 담는다
  assert.equal(packEnd(items(0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2), 0, 1174), 5);
});

test('SC5-S3 마디 하나가 컨테이너보다 넓어도 최소 1마디는 보이고 폭은 컨테이너에 맞춘다', async () => {
  const { packEnd, itemWidth } = await load();
  assert.equal(packEnd(items(2, 0.3), 0, 600), 1);
  assert.equal(itemWidth({ frac: 2 }, 600), 600);
});

test('SC5-S4 좁은 화면(390px)은 쪽 폭을 800px로 보아 확대하고 마디 1~2개를 보인다', async () => {
  const { packEnd, stripPagePx } = await load();
  assert.equal(stripPagePx(390), 800);
  assert.equal(stripPagePx(3000), 1500);
  assert.equal(packEnd(items(0.3, 0.3, 0.3), 0, 390), 1);
});

test('SC5-S5 쪽 넘김: 묶음 안에서는 그대로, 끝을 지나면 지금 마디부터 새 묶음, 뒤로 가도 지금 마디부터', async () => {
  const { flipStart } = await load();
  const list = items(...Array(12).fill(0.25)); // 1174px에서 묶음당 4마디
  assert.equal(flipStart(list, 0, 0, 1174), 0);
  assert.equal(flipStart(list, 0, 3, 1174), 0);
  assert.equal(flipStart(list, 0, 4, 1174), 4);
  assert.equal(flipStart(list, 4, 5, 1174), 4);
  assert.equal(flipStart(list, 4, 8, 1174), 8);
  assert.equal(flipStart(list, 8, 2, 1174), 2);
});

test('SC5-S6 악보가 바뀌어 이전 시작이 범위를 벗어나면 처음부터', async () => {
  const { flipStart } = await load();
  assert.equal(flipStart(items(0.3, 0.3), 9, 0, 1174), 0);
  assert.equal(flipStart(items(0.3, 0.3), 9, 1, 1174), 0); // 마디 1은 처음 묶음(0~1) 안
});

test('SC5-S7 컨테이너 폭을 아직 모를 때(0)도 최소 1마디', async () => {
  const { packEnd } = await load();
  assert.equal(packEnd(items(0.3, 0.3), 0, 0), 1);
});

test('SC5-S8 배율: 넘치면 줄여 꼭 맞추고, 모자라면 5%까지만 늘린다(SC-6 숫자 크기 고정)', async () => {
  const { groupScale, itemWidth, STRIP_GAP } = await load();
  const list = items(0.48, 0.55);
  const used = itemWidth(list[0], 1214) + itemWidth(list[1], 1214);
  const s = groupScale(list, 0, 2, 1214);
  assert.ok(s < 1);
  assert.ok(Math.abs(used * s + STRIP_GAP - 1214) < 1e-6);
  assert.equal(groupScale(items(0.1), 0, 1, 1214), 1.05);
});

test('SC6-S1 이전 쪽: 앞에서 거꾸로 가로가 찰 때까지 담고, 맨 앞이면 0', async () => {
  const { prevStart, packEnd, STRIP_GAP } = await load();
  const list = items(0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3);
  assert.equal(STRIP_GAP, 0);
  const end = packEnd(list, 0, 1214);
  assert.equal(prevStart(list, end, 1214), 0); // 같은 폭이면 앞 묶음 처음으로
  assert.equal(prevStart(list, 0, 1214), 0);
  assert.equal(prevStart(list, 1, 1214), 0);
  assert.equal(prevStart(list, 5, 0), 4); // 폭을 모르면 한 마디 앞
});
