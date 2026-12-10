'use strict';
// M03-1 일반 딥링크: 파서(외부 입력 검증)와 콜드·웜 리스너.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const ctx = { exports: {}, URL, URLSearchParams, Promise };
vm.runInNewContext(ts.transpileModule(fs.readFileSync('frontend/src/lib/nativeDeepLink.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, ctx);
const { parsePracticeDeepLink: parse, initNativeDeepLink } = ctx.exports;
const tick = () => new Promise(resolve => setImmediate(resolve));
const V = 'dQw4w9WgXcQ';

test('정상 URL은 새로 만든 연습 주소가 된다', () => {
  assert.equal(parse(`ulevelp://practice?v=${V}&a=38&b=55.2&r=0.75&t=40`), `/practice.html?v=${V}&a=38&b=55.2&r=0.75&t=40`);
  assert.equal(parse(`ulevelp://practice?v=${V}`), `/practice.html?v=${V}`);
  assert.equal(parse(`ulevelp://practice/?v=${V}`), `/practice.html?v=${V}`);
  assert.equal(parse(`ULEVELP://practice?v=${V}`), `/practice.html?v=${V}`);
});

test('v 누락·11자 아님·허용 밖 문자는 전체 무시', () => {
  for (const url of ['ulevelp://practice', 'ulevelp://practice?', 'ulevelp://practice?a=1', `ulevelp://practice?v=${V}x`,
    'ulevelp://practice?v=short', 'ulevelp://practice?v=dQw4w9WgXc%20', 'ulevelp://practice?v=dQw4w9WgXc.']) {
    assert.equal(parse(url), null, url);
  }
});

test('중복 키·알 수 없는 키는 전체 무시', () => {
  assert.equal(parse(`ulevelp://practice?v=${V}&v=${V}`), null);
  assert.equal(parse(`ulevelp://practice?v=${V}&a=1&a=2`), null);
  assert.equal(parse(`ulevelp://practice?v=${V}&x=1`), null);
  assert.equal(parse(`ulevelp://practice?v=${V}&next=https://evil.example`), null);
});

test('범위 밖·형식 틀린 숫자는 그 파라미터만 버린다', () => {
  assert.equal(parse(`ulevelp://practice?v=${V}&a=-1`), `/practice.html?v=${V}`);
  assert.equal(parse(`ulevelp://practice?v=${V}&a=86401`), `/practice.html?v=${V}`);
  assert.equal(parse(`ulevelp://practice?v=${V}&r=0.1`), `/practice.html?v=${V}`);
  assert.equal(parse(`ulevelp://practice?v=${V}&r=2`), `/practice.html?v=${V}`);
  assert.equal(parse(`ulevelp://practice?v=${V}&r=1`), `/practice.html?v=${V}&r=1`);
  for (const bad of ['', 'abc', 'NaN', 'Infinity', '1e3', '0x10', '+5', ' 5', '5%20']) {
    assert.equal(parse(`ulevelp://practice?v=${V}&t=${bad}&a=3`), `/practice.html?v=${V}&a=3`, bad);
  }
});

test('b<=a이면 a·b 둘 다 버리고 열기는 진행한다', () => {
  assert.equal(parse(`ulevelp://practice?v=${V}&a=10&b=10&r=0.5`), `/practice.html?v=${V}&r=0.5`);
  assert.equal(parse(`ulevelp://practice?v=${V}&a=10&b=5`), `/practice.html?v=${V}`);
  assert.equal(parse(`ulevelp://practice?v=${V}&b=5`), `/practice.html?v=${V}&b=5`);
});

test('다른 호스트·경로·자격 증명·포트·해시·추가 슬래시는 무시', () => {
  for (const url of [
    `ulevelp://auth/callback?code=1`, `ulevelp://auth?v=${V}`, `ulevelp://practices?v=${V}`,
    `ulevelp://practice/extra?v=${V}`, `ulevelp://practice//?v=${V}`, `ulevelp:///practice?v=${V}`,
    `ulevelp://user@practice?v=${V}`, `ulevelp://user:pw@practice?v=${V}`, `ulevelp://practice:80?v=${V}`,
    `ulevelp://practice?v=${V}#frag`, `ulevelp://practice?v=${V}#`, `ulevelp://practice#?v=${V}`,
    `https://practice?v=${V}`, `other://practice?v=${V}`, ` ulevelp://practice?v=${V}`, '', 'garbage',
  ]) assert.equal(parse(url), null, url);
  for (const value of [undefined, null, 5, {}]) assert.equal(parse(value), null);
});

function harness({ launch, retained = [], ready } = {}) {
  const opened = []; const debug = [];
  let handler; let removed = 0;
  const app = {
    async addListener(name, fn) {
      assert.equal(name, 'appUrlOpen');
      handler = fn;
      // iOS·Android는 보존된 이벤트를 리스너 등록 직후 준다.
      for (const url of retained) fn({ url });
      return { remove: async () => { removed++; } };
    },
    async getLaunchUrl() { return launch ? { url: launch } : undefined; },
  };
  const link = initNativeDeepLink({ app, whenReady: () => ready ?? Promise.resolve(), open: p => { opened.push(p); }, debug: m => debug.push(m) });
  return { link, opened, debug, fire: url => handler({ url }), removed: () => removed };
}

test('콜드: getLaunchUrl과 보존된 appUrlOpen이 같은 URL이어도 1번만 연다', async () => {
  const url = `ulevelp://practice?v=${V}&a=38&b=55.2&r=0.75`;
  const h = harness({ launch: url, retained: [url] });
  await h.link.ready; await tick();
  assert.deepEqual(h.opened, [`/practice.html?v=${V}&a=38&b=55.2&r=0.75`]);
});

test('콜드: getLaunchUrl만 있어도 열고, 준비가 끝나기 전에는 열지 않는다', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ launch: `ulevelp://practice?v=${V}`, ready: gate });
  await tick(); await tick();
  assert.deepEqual(h.opened, []);
  release(); await h.link.ready; await tick();
  assert.deepEqual(h.opened, [`/practice.html?v=${V}`]);
});

test('웜: appUrlOpen마다 1번씩 열고 같은 URL을 다시 받으면 다시 연다', async () => {
  const h = harness();
  await h.link.ready;
  h.fire(`ulevelp://practice?v=${V}`); await tick(); await tick();
  h.fire(`ulevelp://practice?v=${V}`); await tick(); await tick();
  assert.equal(h.opened.length, 2);
});

test('웜: 잘못된 입력과 auth 콜백은 열지 않고, 로그인 콜백은 건드리지 않는다', async () => {
  const h = harness();
  await h.link.ready;
  h.fire('ulevelp://auth/callback?code=abc'); await tick(); await tick();
  h.fire(`ulevelp://practice?v=bad`); await tick(); await tick();
  assert.deepEqual(h.opened, []);
  assert.deepEqual(h.debug, ['deeplink rejected']); // practice인데 거부된 것만 기록, auth는 조용히
});

test('콜드에 auth 콜백이 launch URL이어도 연습을 열지 않는다', async () => {
  const h = harness({ launch: 'ulevelp://auth/callback?code=abc', retained: ['ulevelp://auth/callback?code=abc'] });
  await h.link.ready; await tick();
  assert.deepEqual(h.opened, []);
});

test('이동 실패는 삼키고 다음 링크를 처리하며, dispose 뒤에는 열지 않는다', async () => {
  const opened = []; let handler;
  const link = initNativeDeepLink({
    app: { addListener: async (_n, fn) => { handler = fn; return { remove: async () => {} }; }, getLaunchUrl: async () => undefined },
    whenReady: async () => {},
    open: p => { opened.push(p); if (opened.length === 1) throw new Error('boom'); },
  });
  await link.ready;
  handler({ url: `ulevelp://practice?v=${V}` }); await tick(); await tick();
  handler({ url: `ulevelp://practice?v=${V}&r=0.5` }); await tick(); await tick();
  assert.equal(opened.length, 2);
  await link.dispose();
  handler({ url: `ulevelp://practice?v=${V}&r=0.25` }); await tick(); await tick();
  assert.equal(opened.length, 2);
});
