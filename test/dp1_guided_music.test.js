'use strict';
// DP-1a: BPM 범위와 − / + 한 번의 결과 — 화면계약_악기연습실.md §6.3
const { test } = require('node:test');
const assert = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

const source = readFileSync(join(__dirname, '../frontend/src/components/chords/guidedMusic.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const module_ = { exports: {} };
new Function('module', 'exports', 'require', outputText)(module_, module_.exports, () => ({ CT: { pc: (n) => ((n % 12) + 12) % 12 } }));
const { BPM_RANGE, FIFTHS, initialBpm, stepBpm, validBpm } = module_.exports;

test('BPM은 모든 연습에서 30~220 정수', () => {
  assert.deepEqual({ ...BPM_RANGE }, { min: 30, max: 220, step: 4 });
  for (const value of ['30', '220', ...Object.values(initialBpm)]) assert.equal(validBpm(value), true, value);
  for (const value of ['29', '221', '90.5', '', '-90', 'abc']) assert.equal(validBpm(value), false, value);
});

test('− / +는 4씩, 범위 끝에서 멈추고 잘못 적은 값도 고쳐 준다', () => {
  assert.equal(stepBpm('90', 1, '90'), '94');
  assert.equal(stepBpm('90', -1, '90'), '86');
  assert.equal(stepBpm('218', 1, '90'), '220');
  assert.equal(stepBpm('32', -1, '90'), '30');
  assert.equal(stepBpm('999', 1, '90'), '220');
  assert.equal(stepBpm('5', -1, '90'), '30');
  assert.equal(stepBpm('', 1, '80'), '84');
  assert.equal(stepBpm('90.5', 1, '90'), '95');
});

test('5도권 순서는 12개 근음을 한 번씩 지난다', () => {
  assert.deepEqual([...FIFTHS], [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]);
});
