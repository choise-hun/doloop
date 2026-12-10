'use strict';
// M03-2 화면 유지: 전이·중복·백그라운드·비네이티브·플러그인 예외.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const effects = [];
const ctx = {
  exports: {}, queueMicrotask, Promise,
  require: name => name === 'react' ? { useEffect: fn => effects.push(fn) } : {},
};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('frontend/src/lib/nativeKeepAwake.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, ctx);
const { createKeepAwake } = ctx.exports;

function make({ native = true, failOn } = {}) {
  const calls = []; let state; let removed = 0;
  const ports = {
    native,
    plugin: {
      async keepAwake() { calls.push('on'); if (failOn === 'on') throw new Error('x'); },
      async allowSleep() { calls.push('off'); if (failOn === 'off') throw new Error('x'); },
    },
    app: { async addListener(_n, fn) { state = fn; return { remove: async () => { removed++; } }; } },
  };
  const k = createKeepAwake(ports);
  return { k, calls, background: async v => { state({ isActive: v }); await k.settled(); await Promise.resolve(); await k.settled(); }, removed: () => removed };
}
const flush = async k => { await Promise.resolve(); await k.settled(); await Promise.resolve(); await k.settled(); };

test('켜기→끄기 전이가 플러그인에 한 번씩 전달된다', async () => {
  const h = make();
  h.k.set(true); await flush(h.k);
  h.k.set(false); await flush(h.k);
  assert.deepEqual(h.calls, ['on', 'off']);
});

test('중복 켜기·중복 끄기는 호출하지 않는다', async () => {
  const h = make();
  h.k.set(true); await flush(h.k);
  h.k.set(true); await flush(h.k);
  h.k.set(false); await flush(h.k);
  h.k.set(false); await flush(h.k);
  assert.deepEqual(h.calls, ['on', 'off']);
});

test('같은 틱의 해제→재설정(React 정리·재실행)은 깜빡이지 않는다', async () => {
  const h = make();
  h.k.set(true); await flush(h.k);
  h.k.set(false); h.k.set(true); await flush(h.k);
  assert.deepEqual(h.calls, ['on']);
});

test('언마운트(set false)와 dispose는 해제하고 리스너를 지운다', async () => {
  const h = make();
  h.k.set(true); await flush(h.k);
  await h.k.dispose();
  assert.deepEqual(h.calls, ['on', 'off']);
  assert.equal(h.removed(), 1);
});

test('앱이 백그라운드로 가면 해제하고, 돌아오면 아직 필요할 때만 다시 켠다', async () => {
  const h = make();
  h.k.set(true); await flush(h.k);
  await h.background(false);
  assert.deepEqual(h.calls, ['on', 'off']);
  await h.background(true);
  assert.deepEqual(h.calls, ['on', 'off', 'on']);
  h.k.set(false); await flush(h.k);
  await h.background(false); await h.background(true);
  assert.deepEqual(h.calls, ['on', 'off', 'on', 'off']);
});

test('백그라운드 중에 켜 달라는 요청은 돌아올 때까지 보류한다', async () => {
  const h = make();
  h.k.set(true); await flush(h.k);
  await h.background(false);
  h.k.set(false); await flush(h.k);
  h.k.set(true); await flush(h.k);
  assert.deepEqual(h.calls, ['on', 'off']);
  await h.background(true);
  assert.deepEqual(h.calls, ['on', 'off', 'on']);
});

test('비네이티브(웹)에서는 플러그인·리스너를 한 번도 부르지 않는다', async () => {
  const h = make({ native: false });
  h.k.set(true); await flush(h.k); h.k.set(false); await flush(h.k);
  assert.deepEqual(h.calls, []);
});

test('플러그인 예외는 무시하고 다음 전이에서 다시 시도한다', async () => {
  const h = make({ failOn: 'on' });
  h.k.set(true); await flush(h.k);
  assert.deepEqual(h.calls, ['on']);
  h.k.set(false); await flush(h.k);   // 켜진 적 없으므로 끄기 호출 없음
  h.k.set(true); await flush(h.k);
  assert.deepEqual(h.calls, ['on', 'on']);
});
