// SC-4: Web Audio 메트로놈(예비 박 포함). MDN의 두 시계(Two-Clock) 선행 예약 방식:
// 25ms마다 깨어나 100ms 앞까지의 박을 AudioContext 시각으로 미리 예약하고, 화면 표시는 rAF에서 그 시각이 지난 박을 꺼내 갱신한다.
import { beatSeconds, type MeasureTiming } from './scoreSync.mts';

export const SCHEDULER_MS = 25;
export const LOOKAHEAD_SEC = 0.1;
export const SPEED_MIN = 50;
export const SPEED_MAX = 150;
export const SPEED_STEP = 5;

export interface BeatEvent {
  /** AudioContext 시각(초) */
  time: number;
  measureIndex: number;
  /** 0부터 */
  beat: number;
  num: number;
  countIn: boolean;
}

export interface MetronomeOptions {
  timings: readonly MeasureTiming[];
  startIndex: number;
  speedPct: number;
  /** 클릭 소리를 낼지 */
  click: boolean;
  /** 시작 마디 앞에 1마디 예비 박을 둘지 */
  countIn: boolean;
  onBeat: (event: BeatEvent) => void;
  /** 마지막 마디를 지나 저절로 멈췄을 때 */
  onEnd?: () => void;
}

export const clampSpeed = (pct: number) => Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round(pct / SPEED_STEP) * SPEED_STEP));

/** 클릭 높이: 예비 박 낮게·작게, 1박 높게, 나머지 중간 */
export function clickSpec(event: Pick<BeatEvent, 'beat' | 'countIn'>): { freq: number; gain: number } {
  if (event.countIn) return { freq: 660, gain: 0.35 };
  return event.beat === 0 ? { freq: 1000, gain: 0.8 } : { freq: 750, gain: 0.6 };
}

export function createScoreAudioContext(): AudioContext | null {
  const w = window as Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

const CLICK_DURATION = 0.04;

export function playScoreClick(ctx: AudioContext, event: Pick<BeatEvent, 'beat' | 'countIn'>, time = ctx.currentTime): void {
  const { freq, gain } = clickSpec(event);
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain, time);
  amp.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
  osc.connect(amp).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + CLICK_DURATION);
}

export class Metronome {
  private ctx: AudioContext | null = null;
  private timer = 0;
  private raf = 0;
  private queue: BeatEvent[] = [];
  private nextTime = 0;
  private endTime = Infinity;
  private lastClickEnd = 0;
  private measure = 0;
  private beat = 0;
  private inCountIn = false;
  private running = false;
  private opts: MetronomeOptions;

  constructor(opts: MetronomeOptions) { this.opts = opts; }

  get isRunning(): boolean { return this.running; }

  setSpeed(pct: number): void { this.opts = { ...this.opts, speedPct: clampSpeed(pct) }; }
  setClick(on: boolean): void { this.opts = { ...this.opts, click: on }; }
  setTimings(timings: readonly MeasureTiming[]): void { this.opts = { ...this.opts, timings }; }

  /** 사용자 눌림 안에서 불러야 한다(자동 재생 정책). 오디오를 못 쓰면 false */
  async start(): Promise<boolean> {
    if (this.running) return true;
    if (!this.opts.timings.length) return false;
    const ctx = this.ctx ??= createScoreAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') await ctx.resume();
    if (this.ctx !== ctx) return false;
    this.queue = [];
    this.endTime = Infinity;
    this.lastClickEnd = 0;
    this.measure = Math.min(Math.max(0, this.opts.startIndex), this.opts.timings.length - 1);
    this.beat = 0;
    this.inCountIn = this.opts.countIn;
    this.nextTime = ctx.currentTime + 0.06;
    this.running = true;
    this.timer = window.setInterval(() => this.schedule(), SCHEDULER_MS);
    this.schedule();
    this.raf = requestAnimationFrame(this.frame);
    return true;
  }

  /** 타이머·rAF를 바로 끊고 소리를 멈춘다 */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    window.clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    this.queue = [];
    void this.ctx?.suspend();
  }

  /** 화면을 떠날 때: 정지 + AudioContext 닫기 */
  dispose(): void {
    this.stop();
    const ctx = this.ctx;
    this.ctx = null;
    void ctx?.close().catch(() => undefined);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    const { timings } = this.opts;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD_SEC) {
      const m = timings[this.measure];
      if (!m) {
        this.endTime = Math.max(this.nextTime, this.lastClickEnd);
        window.clearInterval(this.timer);
        return;
      }
      const event: BeatEvent = { time: this.nextTime, measureIndex: this.measure, beat: this.beat, num: m.num, countIn: this.inCountIn };
      this.queue.push(event);
      if (this.opts.click) {
        playScoreClick(ctx, event, event.time);
        this.lastClickEnd = event.time + CLICK_DURATION;
      }
      this.nextTime += beatSeconds(m.bpm, m.den, this.opts.speedPct);
      this.beat++;
      if (this.beat >= m.num) {
        this.beat = 0;
        if (this.inCountIn) this.inCountIn = false; else this.measure++;
      }
    }
  }

  private frame = (): void => {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    while (this.queue.length && this.queue[0].time <= ctx.currentTime) this.opts.onBeat(this.queue.shift() as BeatEvent);
    if (ctx.currentTime >= this.endTime) {
      this.stop();
      this.opts.onEnd?.();
    } else {
      this.raf = requestAnimationFrame(this.frame);
    }
  };
}
