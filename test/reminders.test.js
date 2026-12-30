'use strict';
// M3-1a 기본 연습 알림: 저장값 검증, 예약 맞추기, 되돌리기, 탭. 명세 개발산출물/명세/M3-1_구현명세.md §6·§11
// 가짜 플러그인은 원본(8.3.2)의 동작을 흉내 낸다. 실제 수신·콜드/웜 탭은 기기 증거로 따로 남긴다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const load = (file, mocks = {}) => {
  const ctx = {
    exports: {}, URL, URLSearchParams, Promise, Intl, setTimeout,
    require: name => mocks[name] ?? {},
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, ctx);
  return ctx.exports;
};
const { parseBasicReminder, basicNotifications, createReminders, initReminderTap } = load('frontend/src/lib/reminders.ts', {
  '@capacitor/core': { Capacitor: { isNativePlatform: () => false }, registerPlugin: () => ({}) },
});
const { initNativeDeepLink } = load('frontend/src/lib/nativeDeepLink.ts');

const plain = value => JSON.parse(JSON.stringify(value));
const KEY = 'ulp:reminder:basic';
const TEXT = { title: '연습할 시간이에요', body: '눌러서 연습을 시작하세요.', channel: '연습 알림' };
const REMINDER = { v: 1, enabled: true, hour: 20, minute: 30, weekdays: [2, 4, 6] };
const stored = reminder => ({ [KEY]: JSON.stringify(reminder), 'ulp:reminder:tz': 'Asia/Seoul' });

function harness({ platform = 'android', local = {}, session = {}, display = 'granted', answer = 'granted' } = {}) {
  const h = {
    calls: [], pending: new Map(), delivered: new Set(), local: { ...local }, session, display, enabled: true, importance: 3,
    zone: 'Asia/Seoul', text: TEXT, drop: new Set(), stuck: false, late: 0, waits: 0, failRead: false, failWrite: false,
  };
  const log = (name, value) => { h.calls.push([name, plain(value ?? null)]); };
  const store = bag => ({
    getItem: key => { if (h.failRead && bag === h.local) throw new Error('blocked'); return bag[key] ?? null; },
    setItem: (key, value) => { if (h.failWrite && bag === h.local) throw new Error('quota'); bag[key] = String(value); },
    removeItem: key => { delete bag[key]; },
  });
  h.r = createReminders({
    platform,
    plugin: {
      async checkPermissions() { return { display: h.display }; },
      async requestPermissions() { log('request'); h.display = answer; return { display: answer }; },
      async areEnabled() { return { value: h.enabled }; },
      async getPending() {
        if (h.late > 0) { h.late--; return { notifications: [] }; }
        return { notifications: [...h.pending.values()] };
      },
      async schedule({ notifications }) {
        log('schedule', notifications);
        for (const item of notifications) if (!h.drop.has(item.id)) h.pending.set(item.id, plain(item));
        return { notifications };
      },
      async cancel({ notifications }) {
        log('cancel', notifications.map(item => item.id));
        // Android는 화면에 떠 있는 알림의 기록을 취소 뒤에도 남긴다
        if (!h.stuck) for (const { id } of notifications) if (!h.delivered.has(id)) h.pending.delete(id);
      },
      async removeDeliveredNotificationsById({ ids }) {
        log('clear', ids);
        if (!h.stuck) for (const id of ids) if (h.delivered.delete(id)) h.pending.delete(id);
      },
      async createChannel(channel) { log('channel', channel); },
      async listChannels() { return { channels: [{ id: 'default', importance: 0 }, { id: 'practice-reminder', importance: h.importance }] }; },
    },
    settings: { async openSettings(options) { log('settings', options); } },
    app: { async addListener(_name, fn) { h.active = fn; return { remove: async () => {} }; } },
    storage: () => store(h.local),
    session: () => store(h.session),
    timeZone: () => h.zone,
    text: () => h.text,
    onTextChange: fn => { h.textChanged = fn; },
    wait: async () => { h.waits++; },
  });
  h.names = () => h.calls.map(([name]) => name);
  h.scheduled = () => h.calls.filter(([name]) => name === 'schedule').map(([, items]) => items.map(item => item.id));
  h.settle = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };
  return h;
}

test('저장값은 모든 필드가 맞을 때만 읽는다', () => {
  assert.deepEqual(plain(parseBasicReminder(JSON.stringify(REMINDER))), REMINDER);
  for (const bad of [{ v: 2 }, { enabled: 'yes' }, { hour: 24 }, { hour: 1.5 }, { minute: 60 }, { minute: -1 }, { weekdays: [] },
    { weekdays: [0] }, { weekdays: [8] }, { weekdays: [2, 2] }, { weekdays: [4, 2] }, { weekdays: '2' }, { weekdays: null }]) {
    assert.equal(parseBasicReminder(JSON.stringify({ ...REMINDER, ...bad })), null, JSON.stringify(bad));
  }
  for (const bad of ['', '{', 'null', '5', '[]']) assert.equal(parseBasicReminder(bad), null, bad);
});

test('예약은 요일마다 1건이고 부정확 알람·일반 문구만 쓴다', () => {
  const items = plain(basicNotifications({ ...REMINDER, weekdays: [1, 2, 3, 4, 5, 6, 7] }, TEXT));
  assert.deepEqual(items.map(item => item.id), [31001, 31002, 31003, 31004, 31005, 31006, 31007]);
  for (const item of items) {
    assert.equal(item.isExactNotification, false);
    assert.equal(item.foreground, false);
    assert.equal(item.channelId, 'practice-reminder');
    assert.deepEqual(item.schedule, { on: { weekday: item.id - 31000, hour: 20, minute: 30, second: 0 }, allowWhileIdle: true });
    assert.deepEqual([item.title, item.body], [TEXT.title, TEXT.body]);
    assert.deepEqual(Object.keys(item.extra).sort(), ['fp', 'kind', 'rid', 'src']);
  }
  assert.deepEqual(plain(basicNotifications({ ...REMINDER, enabled: false }, TEXT)), []);
});

test('만들기·수정·끄기·삭제가 저장과 예약에 함께 반영된다', async () => {
  const h = harness();
  assert.deepEqual(plain(await h.r.save(REMINDER)), { ok: true });
  assert.deepEqual([...h.pending.keys()], [31002, 31004, 31006]);
  assert.deepEqual(plain(h.r.get().sync), { ok: true, expected: 3, registered: 3 });

  h.calls.length = 0;
  const edited = { ...REMINDER, minute: 45, weekdays: [2, 3] };
  assert.equal((await h.r.save(edited)).ok, true);
  assert.deepEqual([...h.pending.keys()].sort(), [31002, 31003]);
  assert.equal(h.pending.get(31002).schedule.on.minute, 45);
  assert.deepEqual(h.calls.find(([name]) => name === 'cancel')[1], [31004, 31006]);

  assert.equal((await h.r.save({ ...edited, enabled: false })).ok, true);
  assert.equal(h.pending.size, 0);
  assert.equal(h.r.get().basic.enabled, false);
  assert.equal((await h.r.save(null)).ok, true);
  assert.equal(h.r.get().basic, null);
  assert.equal(KEY in h.local, false);
});

test('이 기능 밖 번호의 예약은 건드리지 않고, 설정에 없는 31000번대는 취소한다', async () => {
  const h = harness({ local: stored(REMINDER) });
  for (const id of [7, 30999, 31100, 31015]) h.pending.set(id, { id });
  await h.r.start();
  assert.deepEqual([...h.pending.keys()].sort((a, b) => a - b), [7, 30999, 31002, 31004, 31006, 31100]);
});

test('권한이 없으면 schedule을 부르지 않고 설정은 남긴다', async () => {
  const h = harness({ display: 'prompt', answer: 'denied' });
  assert.equal((await h.r.save(REMINDER)).ok, true);
  assert.deepEqual(h.scheduled(), []);
  assert.equal(h.names().filter(name => name === 'request').length, 1);
  assert.deepEqual(plain(h.r.get().basic), REMINDER);
  assert.equal(h.r.get().permission, 'denied');
  await h.r.save({ ...REMINDER, minute: 0 });
  assert.equal(h.names().filter(name => name === 'request').length, 1, '거절된 뒤 다시 묻지 않는다');
});

test('앱 시작·복귀만으로 권한을 묻지 않는다', async () => {
  const h = harness({ display: 'prompt', local: stored(REMINDER) });
  await h.r.start();
  h.active({ isActive: true }); await h.settle();
  assert.equal(h.names().includes('request'), false);
  assert.deepEqual(h.scheduled(), []);
  assert.equal(h.r.get().permission, 'prompt');
  await h.r.askPermission();
  assert.deepEqual(h.scheduled(), [[31002, 31004, 31006]]);
});

test('꺼진 알림을 저장할 때는 권한을 묻지 않는다', async () => {
  const h = harness({ display: 'prompt' });
  assert.equal((await h.r.save({ ...REMINDER, enabled: false })).ok, true);
  assert.equal(h.names().includes('request'), false);
});

test('성공 응답이어도 목록에 없으면 실패로 보고 이전 설정을 복원한다', async () => {
  const h = harness({ local: stored(REMINDER) });
  await h.r.start();
  h.drop.add(31007);
  const next = { ...REMINDER, hour: 7, weekdays: [6, 7] };
  assert.deepEqual(plain(await h.r.save(next)), { ok: false, reason: 'schedule', expected: 2, registered: 1 });
  assert.deepEqual(JSON.parse(h.local[KEY]), REMINDER);
  assert.deepEqual([...h.pending.keys()].sort(), [31002, 31004, 31006]);
  assert.equal(h.pending.get(31006).schedule.on.hour, 20);
  assert.equal(h.r.get().sync.ok, true);
});

test('같은 번호라도 옛 내용이면 등록된 것으로 세지 않는다', async () => {
  const h = harness({ local: stored(REMINDER), platform: 'ios' });
  await h.r.start();
  h.drop.add(31002); // OS가 새 요청을 받지 않고 옛 요청이 남은 경우
  assert.deepEqual(plain(await h.r.save({ ...REMINDER, hour: 7 })), { ok: false, reason: 'schedule', expected: 3, registered: 2 });
});

test('등록이 늦게 보이면 200ms 간격으로 최대 3번 다시 읽는다', async () => {
  const late = harness({ platform: 'ios' });
  await late.r.save({ ...REMINDER, enabled: false });
  const schedule = late.r.save(REMINDER);
  late.late = 3; // 처음 비교 1회 + 등록 뒤 2회
  assert.equal((await schedule).ok, true);
  assert.equal(late.waits, 2);

  const never = harness({ platform: 'ios' });
  never.drop.add(31002);
  await never.r.save({ ...REMINDER, weekdays: [2] });
  assert.equal(never.waits, 3);
});

test('시작 때 일부만 예약되면 실제 수를 남기고 다시 시도할 수 있다', async () => {
  const h = harness({ local: stored(REMINDER) });
  h.drop.add(31004);
  await h.r.start();
  assert.deepEqual(plain(h.r.get().sync), { ok: false, expected: 3, registered: 2 });
  h.drop.clear();
  await h.r.retry();
  assert.deepEqual(plain(h.r.get().sync), { ok: true, expected: 3, registered: 3 });
});

test('취소를 확인하지 못하면 꺼짐·삭제로 표시하지 않는다', async () => {
  const h = harness({ local: stored(REMINDER) });
  await h.r.start();
  h.stuck = true;
  assert.equal((await h.r.save({ ...REMINDER, enabled: false })).ok, false);
  assert.equal(h.r.get().basic.enabled, true);
  assert.equal((await h.r.save(null)).ok, false);
  assert.deepEqual(plain(h.r.get().basic), REMINDER);
});

test('화면에 떠 있는 알림도 끌 때 함께 지운다', async () => {
  const h = harness({ local: stored(REMINDER) });
  await h.r.start();
  h.delivered.add(31002);
  assert.equal((await h.r.save({ ...REMINDER, enabled: false })).ok, true);
  assert.equal(h.delivered.size, 0);
  assert.equal(h.pending.size, 0);
});

test('Android는 새로 시작할 때 전부, 같은 세션의 문서 이동과 iOS는 차이만 등록한다', async () => {
  const session = {};
  const first = harness({ local: stored(REMINDER), session });
  await first.r.start();
  assert.deepEqual(first.scheduled(), [[31002, 31004, 31006]]);
  const again = harness({ local: stored(REMINDER), session });
  again.pending = first.pending;
  await again.r.start();
  assert.deepEqual(again.scheduled(), []);
  const restarted = harness({ local: stored(REMINDER) });
  restarted.pending = first.pending;
  await restarted.r.start();
  assert.deepEqual(restarted.scheduled(), [[31002, 31004, 31006]]);
  const ios = harness({ local: stored(REMINDER), platform: 'ios' });
  ios.pending = first.pending;
  await ios.r.start();
  assert.deepEqual(ios.scheduled(), []);
  assert.equal(ios.names().includes('channel'), false);
});

test('복귀 때 시간대·권한·언어가 바뀌었을 때만 다시 등록한다', async () => {
  const h = harness({ local: stored(REMINDER) });
  await h.r.start();
  h.calls.length = 0;
  const resume = async () => { h.active({ isActive: false }); h.active({ isActive: true }); await h.settle(); };
  await resume();
  assert.deepEqual(h.scheduled(), []);
  h.zone = 'America/New_York';
  await resume();
  assert.deepEqual(h.scheduled(), [[31002, 31004, 31006]]);
  assert.equal(h.local['ulp:reminder:tz'], 'America/New_York');
  h.display = 'denied'; await resume();
  assert.equal(h.r.get().permission, 'denied');
  h.display = 'granted'; await resume();
  assert.equal(h.scheduled().length, 2);
  h.text = { title: 'Time to practice', body: 'Tap to start practicing.', channel: 'Practice reminders' };
  h.textChanged(); await h.settle();
  assert.equal(h.scheduled().length, 3);
  assert.equal(h.pending.get(31002).title, 'Time to practice');
});

test('앱 알림 꺼짐과 채널 꺼짐을 구분하고 맞는 설정을 연다', async () => {
  const h = harness({ local: stored(REMINDER) });
  h.importance = 0;
  await h.r.start();
  assert.deepEqual([h.r.get().permission, h.r.get().channelBlocked], ['granted', true]);
  await h.r.openSettings();
  h.enabled = false;
  await h.r.retry();
  assert.deepEqual([h.r.get().permission, h.r.get().channelBlocked], ['denied', false]);
  await h.r.openSettings();
  assert.deepEqual(h.calls.filter(([name]) => name === 'settings').map(([, options]) => options), [{ channelId: 'practice-reminder' }, {}]);
});

test('깨진 저장값은 알리고 예약하지 않으며, 저장소를 못 읽으면 있던 예약을 지우지 않는다', async () => {
  const broken = harness({ local: { [KEY]: '{"v":1,"hour":99}' } });
  broken.pending.set(31002, { id: 31002 });
  await broken.r.start();
  assert.equal(broken.r.get().readError, true);
  assert.equal(broken.pending.size, 0);
  assert.deepEqual(broken.scheduled(), []);

  const blocked = harness({ local: stored(REMINDER) });
  blocked.pending.set(31002, { id: 31002 });
  blocked.failRead = true;
  await blocked.r.start();
  assert.equal(blocked.r.get().readError, true);
  assert.equal(blocked.pending.size, 1);
});

test('저장소에 쓰지 못하면 예약을 바꾸지 않는다', async () => {
  const h = harness({ local: stored(REMINDER) });
  await h.r.start();
  h.calls.length = 0;
  h.failWrite = true;
  assert.equal((await h.r.save({ ...REMINDER, hour: 6 })).reason, 'storage');
  assert.deepEqual(h.scheduled(), []);
  assert.deepEqual(plain(h.r.get().basic), REMINDER);
});

test('웹에서는 플러그인을 한 번도 부르지 않는다', async () => {
  const h = harness({ platform: 'web', local: stored(REMINDER) });
  await h.r.start();
  assert.deepEqual(h.calls, []);
  assert.equal(h.active, undefined);
});

async function tapHarness({ ready = Promise.resolve(), blocked = () => false } = {}) {
  let tap; const opened = [];
  let url;
  const links = initNativeDeepLink({
    app: { addListener: async (_name, fn) => { url = fn; return { remove: async () => {} }; }, getLaunchUrl: async () => undefined },
    whenReady: () => ready, open: async path => { opened.push(path); },
  });
  await initReminderTap({
    plugin: { addListener: async (_name, fn) => { tap = fn; return { remove: async () => {} }; } },
    enqueue: links.enqueue, blocked, openHome: () => { opened.push('/'); },
  });
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
  return { opened, links, settle, url: value => url({ url: value }), tap: (over = {}, id = 31002) => tap({ actionId: 'tap', notification: { id, extra: { src: 'reminder', kind: 'basic', rid: 'basic' } }, ...over }) };
}

test('탭: 준비 뒤 HOME으로 1번 이동하고, 처리 중 같은 번호는 버린다', async () => {
  let release; const ready = new Promise(resolve => { release = resolve; });
  const h = await tapHarness({ ready });
  h.tap(); h.tap(); await h.settle();
  assert.deepEqual(h.opened, []);
  release(); await h.settle();
  assert.deepEqual(h.opened, ['/']);
  h.tap(); await h.settle();
  assert.deepEqual(h.opened, ['/', '/']);
});

test('탭: 이동이 잠겨 있으면 지금 화면에 남는다', async () => {
  let locked = true;
  const h = await tapHarness({ blocked: () => locked });
  h.tap(); await h.settle();
  assert.deepEqual(h.opened, []);
  locked = false; await h.settle();
  assert.deepEqual(h.opened, [], '잠금이 풀린 뒤 뒤늦게 이동하지 않는다');
});

test('탭: 닫기·다른 알림·알 수 없는 종류는 무시한다', async () => {
  const h = await tapHarness();
  h.tap({ actionId: 'dismiss' });
  h.tap({ notification: undefined });
  h.tap({ notification: { id: 1 } });
  h.tap({ notification: { id: 1, extra: { src: 'other', kind: 'basic' } } });
  h.tap({ notification: { id: 31011, extra: { src: 'reminder', kind: 'routine' } } });
  await h.settle();
  assert.deepEqual(h.opened, []);
});

test('탭과 딥링크는 받은 순서대로 한 큐에서 처리한다', async () => {
  const h = await tapHarness();
  await h.links.ready;
  h.tap(); await h.settle();
  h.url('ulevelp://practice?v=dQw4w9WgXcQ'); await h.settle();
  assert.deepEqual(h.opened, ['/', '/practice.html?v=dQw4w9WgXcQ']);
});

test('네이티브 설정: 정확한 알람 권한 제거, 플러그인 버전 고정, iOS 전면 표시 없음', () => {
  const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(manifest, /SCHEDULE_EXACT_ALARM" tools:node="remove"/);
  assert.equal(JSON.parse(fs.readFileSync('package.json', 'utf8')).dependencies['@capacitor/local-notifications'], '8.3.2');
  assert.match(fs.readFileSync('capacitor.config.ts', 'utf8'), /presentationOptions: \[\]/);
});
