'use strict';
// DP-1b: ALL 탭 계산 — 화면계약_악기연습실.md §7.3·§7.4
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const CT = require('../frontend/src/lib/engine/theory.mjs').default;

const load = (name, imports) => {
  const source = readFileSync(join(__dirname, `../frontend/src/components/chords/${name}.ts`), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const module_ = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module_, module_.exports, (id) => imports[id]);
  return module_.exports;
};
const engine = { '../../lib/musicEngine': { CT } };
const guided = load('guidedMusic', engine);
const { fifthUpSemitones, lowestFret, matrixForms, nextFifth, toneClass } = load('allMusic', { ...engine, './guidedMusic': guided });

const DROP = 'd2';
const DEFAULTS = { root: 0, span: 4, setKey: null, near: 5 };

test('매트릭스: 드롭 6종 × 성질 9종에서 전위 4개를 내고, 칠 수 있으면 그 코드의 음만 든다', () => {
  assert.equal(CT.DROPS.length, 6);
  assert.equal(CT.Q4.length, 9);
  let shown = 0;
  for (const drop of CT.DROPS) for (const quality of CT.Q4) {
    const forms = matrixForms({ ...DEFAULTS, drop: drop.id, quality: quality.id });
    assert.equal(forms.length, 4);
    for (const form of forms) {
      if (!form.notes.length) continue;
      shown++;
      assert.equal(form.notes.length, 4);
      assert.ok(form.sets.some((item) => item.set.join(',') === form.setKey));
      const expected = [...new Set(form.notes.map((note) => note.deg))];
      assert.equal(expected.length, 4, `${drop.id} ${quality.id}`);
    }
  }
  assert.ok(shown > 100, `그려진 모양 ${shown}`);
});

test('매트릭스: 고른 줄 조합과 가까운 프렛을 쓰고, 그 전위에 없는 조합이면 첫 조합을 쓴다', () => {
  const base = matrixForms({ ...DEFAULTS, drop: DROP, quality: 'maj7' });
  const [first] = base;
  const other = first.sets[first.sets.length - 1].set.join(',');
  const picked = matrixForms({ ...DEFAULTS, drop: DROP, quality: 'maj7', setKey: other });
  assert.equal(picked[0].setKey, other);
  const missing = matrixForms({ ...DEFAULTS, drop: DROP, quality: 'maj7', setKey: 'x' });
  assert.deepEqual(missing.map((form) => form.setKey), base.map((form) => form.sets[0].set.join(',')));
  for (const near of [1, 5, 12]) for (const form of matrixForms({ ...DEFAULTS, near, drop: DROP, quality: 'maj7' })) {
    const chosen = Math.abs(lowestFret(form.placements[form.place]) - near);
    for (const placement of form.placements) assert.ok(chosen <= Math.abs(lowestFret(placement) - near));
  }
});

test('2-5-1 키 칸은 결과가 있는 키만 5도 순서로 돈다', () => {
  assert.equal(nextFifth(0, [0, 2, 7]), 7);
  assert.equal(nextFifth(7, [0, 2, 7]), 2);
  assert.equal(nextFifth(2, [0, 2, 7]), 0);
  assert.equal(nextFifth(4, [4]), 4);
  assert.equal(nextFifth(null, []), null);
});

test('진행 키 칸은 5도 위로 가고 -5~+6을 벗어나지 않으며 12번이면 돌아온다', () => {
  let semis = 0;
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    const next = fifthUpSemitones(semis);
    assert.equal(CT.pc(next - semis), 7);
    assert.ok(next >= -5 && next <= 6);
    seen.add(next);
    semis = next;
  }
  assert.equal(seen.size, 12);
  assert.equal(semis, 0);
});

test('코드톤 분류: 근음·3도·7도(dim7의 7도 포함)·그 밖', () => {
  const classes = (pitches) => toneClass(pitches.map((pitch) => ({ s: 0, f: 0, pitch })), 0).map((note) => note.cls);
  assert.deepEqual(classes([48, 52, 55, 59]), ['root', 'guide', 'other', 'guide']);
  assert.deepEqual(classes([48, 51, 54, 57]), ['root', 'guide', 'other', 'guide']);
});
