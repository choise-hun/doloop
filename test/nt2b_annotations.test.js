'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const annotations = import('../frontend/src/lib/annotations.mts');
const stroke = (id) => ({ id, t: 'pen', c: 'ink', w: 0.004, p: [0, 0, 1, 1] });

test('NT2B-A1 ★ RDP keeps both endpoints and corners', async () => {
  const { simplifyStroke } = await annotations;
  assert.deepEqual(simplifyStroke([[0, 0], [0.25, 0.0001], [0.5, 0], [0.5, 1]]), [0, 0, 0.5, 0, 0.5, 1]);
  assert.deepEqual(simplifyStroke([[0.5, 0.5]]), [0.5, 0.5]);
});

test('NT2B-A1 ★ pending operations preserve concurrent additions and ignore a duplicate deletion', async () => {
  const { applyAnnotationOps, emptyAnnotations, invertAnnotationOps } = await annotations;
  const server = { ...emptyAnnotations(), strokes: [stroke('S'), stroke('X')] };
  const pin = { id: 'N', x: 0.5, y: 0.5, text: 'memo' };
  const ops = [
    { type: 'addStroke', stroke: stroke('Y') },
    { type: 'removeStroke', id: 'S' },
    { type: 'removeStroke', id: 'D' },
    { type: 'upsertPin', pin },
  ];
  const merged = applyAnnotationOps(server, ops);
  assert.deepEqual(merged.strokes.map((s) => s.id), ['X', 'Y']);
  assert.deepEqual(merged.pins, [pin]);
  const undone = applyAnnotationOps(merged, invertAnnotationOps(server, ops));
  assert.deepEqual(undone.strokes.map((s) => s.id).sort(), ['S', 'X']);
  assert.deepEqual(undone.pins, []);
});

test('NT2B-A1 ★ limit uses UTF-8 bytes and includes the exact 250 KiB boundary', async () => {
  const { annotationTooLarge, emptyAnnotations } = await annotations;
  const data = { ...emptyAnnotations(), pins: [{ id: 'N', x: 1, y: 1, text: '' }] };
  const remaining = 250 * 1024 - Buffer.byteLength(JSON.stringify(data));
  data.pins[0].text = '한'.repeat(Math.floor(remaining / 3)) + 'x'.repeat(remaining % 3);
  assert.equal(Buffer.byteLength(JSON.stringify(data)), 250 * 1024);
  assert.equal(annotationTooLarge(data), false);
  data.pins[0].text += '한';
  assert.equal(annotationTooLarge(data), true);
});
