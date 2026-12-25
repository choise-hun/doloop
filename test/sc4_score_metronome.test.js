'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');

test('SC4-R6 lookahead keeps the metronome running until the final beat and click finish', async (t) => {
  const { Metronome } = await import('../frontend/src/lib/score/scoreMetronome.ts');
  const clicks = [];
  const suspensions = [];
  const amp = { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  let ctx;
  class AudioClock {
    currentTime = 0;
    state = 'running';
    constructor() { ctx = this; }
    createOscillator() {
      return { frequency: {}, connect: () => amp, start: (time) => clicks.push(time), stop() {} };
    }
    createGain() { return amp; }
    suspend() { suspensions.push(this.currentTime); return Promise.resolve(); }
  }
  let schedule;
  let frame;
  const originalWindow = globalThis.window;
  globalThis.window = {
    AudioContext: AudioClock,
    setInterval: (callback) => { schedule = callback; return 1; },
    clearInterval() {},
  };
  globalThis.requestAnimationFrame = (callback) => { frame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    if (originalWindow) globalThis.window = originalWindow; else delete globalThis.window;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  const beats = [];
  const endTimes = [];
  const metronome = new Metronome({
    timings: [{ id: 'a', index: 0, bpm: 400, num: 2, den: 16, startSec: 0, nominalSec: 0.075 }],
    startIndex: 0, speedPct: 100, click: true, countIn: false,
    onBeat: ({ beat }) => beats.push(beat),
    onEnd: () => endTimes.push(ctx.currentTime),
  });
  await metronome.start();
  ctx.currentTime = 0.05;
  schedule();
  frame();
  assert.deepEqual(clicks, [0.06, 0.0975]);
  assert.deepEqual(beats, []);
  assert.deepEqual(suspensions, []);
  ctx.currentTime = 0.10;
  frame();
  assert.deepEqual(beats, [0, 1]);
  assert.deepEqual(endTimes, []);
  ctx.currentTime = 0.14;
  frame();
  assert.deepEqual(suspensions, [0.14]);
  assert.deepEqual(endTimes, [0.14]);
});

test('SC6 루프를 마지막 박 예약 뒤에 켜도 멈추지 않고 구간 처음으로 돌아온다', async (t) => {
  const { Metronome } = await import('../frontend/src/lib/score/scoreMetronome.ts');
  const amp = { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  let ctx;
  class AudioClock {
    currentTime = 0;
    state = 'running';
    constructor() { ctx = this; }
    createOscillator() { return { frequency: {}, connect: () => amp, start() {}, stop() {} }; }
    createGain() { return amp; }
    suspend() { return Promise.resolve(); }
  }
  let schedule;
  let frame;
  const originalWindow = globalThis.window;
  globalThis.window = { AudioContext: AudioClock, setInterval: (callback) => { schedule = callback; return 1; }, clearInterval() {} };
  globalThis.requestAnimationFrame = (callback) => { frame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    if (originalWindow) globalThis.window = originalWindow; else delete globalThis.window;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  const beats = [];
  let ended = 0;
  const metronome = new Metronome({
    timings: [{ id: 'a', index: 0, bpm: 120, num: 2, den: 4, startSec: 0, nominalSec: 1 }],
    startIndex: 0, speedPct: 100, click: false, countIn: false,
    onBeat: ({ measureIndex, beat }) => beats.push([measureIndex, beat]),
    onEnd: () => { ended++; },
  });
  await metronome.start();
  ctx.currentTime = 0.6; // 둘째 박(0.56)까지 예약된 상태: 다음 마디는 악보 밖
  schedule();
  metronome.setLoop({ from: 0, to: 0 });
  ctx.currentTime = 1.2;
  schedule();
  frame();
  assert.equal(ended, 0);
  assert.equal(metronome.isRunning, true);
  assert.deepEqual(beats.slice(-1)[0], [0, 0]);
});

test('DC3-M1 BPM 칸: 다음으로 큰 값, 끝에서는 처음, 악보 BPM의 25~300%를 벗어나면 건너뛴다', async () => {
  const { nextCycleBpm, clampPracticeBpm } = await import('../frontend/src/lib/score/scoreMetronome.ts');
  assert.deepEqual([60, 80, 100, 120].map((b) => nextCycleBpm(b, 120)), [80, 100, 120, 60]);
  assert.equal(nextCycleBpm(95, 120), 100);
  assert.equal(nextCycleBpm(400, 400), 100); // 400의 25% = 100 → 60·80은 건너뛴다
  for (const base of [20, 25, 40, 400]) for (const now of [20, 60, 120, 400]) {
    const next = nextCycleBpm(clampPracticeBpm(now, base), base);
    assert.equal(clampPracticeBpm(next, base), next);
  }
});
