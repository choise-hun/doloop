// test/dc3_score_sections.test.js
// DC-3b: 저장한 마디 구간 순환·대조, 마디가 합쳐진 뒤 따라가기
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../frontend/src/lib/score/scoreSections.mts');
const S = (id, startMeasureId, endMeasureId, name = id) => ({ id, name, startMeasureId, endMeasureId });
const M = ['m1', 'm2', 'm3', 'm4'];

test('DC3b-S1 저장 순서를 지키고, 끝점이 없거나 뒤집힌 구간은 뺀다', async () => {
  const { sectionViews } = await load();
  assert.deepEqual(sectionViews([S('b', 'm3', 'm4'), S('x', 'm1', 'gone'), S('r', 'm3', 'm1'), S('a', 'm2', 'm2')], M),
    [{ id: 'b', name: 'b', from: 3, to: 4 }, { id: 'a', name: 'a', from: 2, to: 2 }]);
});

test('DC3b-S2 범위가 같은 구간 중 고른 것을 먼저 찾는다', async () => {
  const { sectionViews, matchSection } = await load();
  const views = sectionViews([S('a', 'm1', 'm2'), S('b', 'm1', 'm2')], M);
  assert.equal(matchSection(views, 1, 2, 'b').id, 'b');
  assert.equal(matchSection(views, 1, 2, null).id, 'a');
  assert.equal(matchSection(views, 1, 3, 'b'), null);
});

test('DC3b-S3 다음·이전은 끝에서 돌고, 갈 곳이 없으면 null이다', async () => {
  const { sectionViews, stepSection } = await load();
  const views = sectionViews([S('a', 'm1', 'm1'), S('b', 'm2', 'm2'), S('c', 'm3', 'm3')], M);
  assert.equal(stepSection(views, 'c', 1).id, 'a');
  assert.equal(stepSection(views, 'a', -1).id, 'c');
  assert.equal(stepSection(views, null, 1).id, 'a');
  assert.equal(stepSection(views, null, -1).id, 'c');
  assert.equal(stepSection(views.slice(0, 1), null, 1).id, 'a');
  assert.equal(stepSection(views.slice(0, 1), 'a', 1), null);
  assert.equal(stepSection([], null, 1), null);
});

test('DC3b-S4 이름은 제어 문자를 빼고 50자까지다', async () => {
  const { cleanSectionName } = await load();
  assert.equal(cleanSectionName('  솔로\t코러스\n'), '솔로 코러스');
  assert.equal(cleanSectionName('가'.repeat(60)).length, 50);
  assert.equal(cleanSectionName(' \u0000 '), '');
});

test('DC3b-S5 저장 대조는 키 순서와 상관없고, 순서·값이 다르면 다르다', async () => {
  const { sameSections } = await load();
  const a = [S('a', 'm1', 'm2', '솔로')];
  assert.ok(sameSections(a, [{ endMeasureId: 'm2', startMeasureId: 'm1', name: '솔로', id: 'a' }]));
  assert.ok(!sameSections(a, [S('a', 'm1', 'm3', '솔로')]));
  assert.ok(!sameSections(a, []));
});

test('DC3b-S6 사라진 마디는 바로 앞에 남은 마디를 가리킨다', async () => {
  const { followMeasure } = await load();
  assert.equal(followMeasure(M, ['m1', 'm3', 'm4'], 'm2'), 'm1');
  assert.equal(followMeasure(M, ['m1', 'm4'], 'm3'), 'm1'); // 연달아 합친 경우
  assert.equal(followMeasure(M, ['m1', 'm3', 'm4'], 'm3'), 'm3');
  assert.equal(followMeasure(M, ['m2'], 'm1'), null);
  assert.equal(followMeasure(M, M, null), null);
});
