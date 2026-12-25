'use strict';
// DP-2: 파형·테이크 모으기 계산 — 화면계약_TRAILS기록.md §5.3
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

const source = readFileSync(join(__dirname, '../frontend/src/lib/takeAudio.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const module_ = { exports: {} };
new Function('module', 'exports', 'require', outputText)(module_, module_.exports, () => ({}));
const { peaksOf, takeWindows, takesBySong } = module_.exports;

test('파형: 가장 큰 구간이 1이고, 무음은 0, 칸보다 짧은 소리도 NaN이 없다', () => {
  assert.deepEqual(peaksOf(Float32Array.from([0.1, -0.5, 0.25, 0]), 2), [1, 0.5]);
  assert.deepEqual(peaksOf(new Float32Array(8), 4), [0, 0, 0, 0]);
  assert.ok(peaksOf(Float32Array.from([1]), 4).every(Number.isFinite));
  assert.ok(peaksOf(new Float32Array(0), 4).every((peak) => peak === 0));
});

test('조회 기간: 빈틈·겹침 없이 366일 이하로 나눈다', () => {
  assert.deepEqual(takeWindows([{ createdAt: '2026-12-25T01:00:00Z', lastDate: null }], '2026-12-25'), [['2026-12-24', '2026-12-25']]);
  const windows = takeWindows([
    { createdAt: '2026-05-01T00:00:00Z', lastDate: null },
    { createdAt: '2024-02-28T15:30:00Z', lastDate: '2026-01-01' },
  ], '2026-12-25');
  assert.equal(windows[0][0], '2024-02-27');
  assert.equal(windows.at(-1)[1], '2026-12-25');
  const day = (value) => Date.parse(value) / 86_400_000;
  windows.forEach(([from, to], i) => {
    assert.ok(day(to) - day(from) <= 365 && day(to) >= day(from));
    if (i) assert.equal(day(from), day(windows[i - 1][1]) + 1);
  });
  // 만든 시각이 없거나 읽을 수 없으면 최근 366일
  assert.deepEqual(takeWindows([{ createdAt: '?', lastDate: null }], '2026-12-25'), [['2025-12-25', '2026-12-25']]);
});

test('테이크: 곡별로 모아 녹음 시각 순으로 세운다', () => {
  const take = (id, recordedAt) => ({ id, recordedAt });
  const map = takesBySong([
    { songId: 's1', takes: [take('new', '2026-12-24T00:00:00Z')] },
    { songId: 's2', takes: [] },
    { songId: 's1', takes: [take('old', '2026-12-01T00:00:00Z'), take('mid', '2026-12-24T00:00:00+09:00')] },
  ]);
  assert.deepEqual(map.get('s1').map((it) => it.id), ['old', 'mid', 'new']);
  assert.deepEqual(map.get('s2'), []);
});
