// SC-4: 영상 시각 ↔ 마디·박 위치 계산, 맞춤점 추가·이동·삭제. 서버 계약(SC-2 §3.2 tempo, §3.3 anchors)을 입력으로 받는 순수 함수(Node 테스트 대상).
import { measureOrder, type ScoreLayout, type ScoreTempo } from './scoreLayout.mts';

export interface MeasureTiming {
  id: string;
  /** 연습 순서 안의 0부터 시작하는 위치 */
  index: number;
  bpm: number;
  num: number;
  den: number;
  /** 속도 100%에서 이 마디의 길이(초) */
  nominalSec: number;
  /** 첫 마디 시작을 0으로 한 이 마디 시작 시각(초, 속도 100% 기준) */
  startSec: number;
}
export interface AnchorLike { measureId: string; videoSec: number }
export interface SyncPosition {
  index: number;
  /** 0부터. 마디 안 몇 번째 박인지 */
  beat: number;
  /** 마디 안 진행률 0~1 */
  progress: number;
  beforeFirst: boolean;
  afterLast: boolean;
}

export const MAX_VIDEO_SEC = 86400;
export const NUDGE_SEC = 0.05;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** 박 길이(초): 템포(bpm은 den분음표 기준이 아니라 4분음표 기준) × 속도 */
export function beatSeconds(bpm: number, den: number, speedPct = 100): number {
  return (60 / (bpm * (speedPct / 100))) * (4 / den);
}

/** 연습 순서의 마디마다 효과 있는 템포·박자와 시작 시각을 만든다. 변경점은 그 마디부터 이어서 적용한다 */
export function buildMeasureTimings(layout: ScoreLayout, tempo: ScoreTempo): MeasureTiming[] {
  const changes = new Map(tempo.changes.map((c) => [c.measureId, c]));
  let { bpm, num, den } = tempo.base;
  let start = 0;
  return measureOrder(layout).map((ref, index) => {
    const change = changes.get(ref.measure.id);
    if (change) {
      if (change.bpm !== undefined) bpm = change.bpm;
      if (change.num !== undefined) num = change.num;
      if (change.den !== undefined) den = change.den;
    }
    const nominalSec = num * beatSeconds(bpm, den, 100);
    const out: MeasureTiming = { id: ref.measure.id, index, bpm, num, den, nominalSec, startSec: start };
    start += nominalSec;
    return out;
  });
}

interface Resolved { index: number; sec: number }

/** 지금 layout에 있는 마디의 맞춤점만, 마디 순서대로. 순서가 어긋난 것(앞 마디보다 이르거나 같은 시각)은 건너뛴다 */
function resolveAnchors(timings: readonly MeasureTiming[], anchors: readonly AnchorLike[]): Resolved[] {
  const at = new Map(timings.map((t) => [t.id, t.index]));
  const list = anchors
    .filter((a) => at.has(a.measureId) && Number.isFinite(a.videoSec))
    .map((a) => ({ index: at.get(a.measureId) as number, sec: a.videoSec }))
    .sort((a, b) => a.index - b.index);
  const out: Resolved[] = [];
  for (const a of list) {
    const prev = out[out.length - 1];
    if (!prev || (a.index > prev.index && a.sec > prev.sec)) out.push(a);
  }
  return out;
}

function totalSec(timings: readonly MeasureTiming[]): number {
  const last = timings[timings.length - 1];
  return last ? last.startSec + last.nominalSec : 0;
}

/** 영상 시각 → 마디·박 위치. 맞춤점이 하나도 없으면 null(자동 넘김 안 함) */
export function locateAtVideoSec(timings: readonly MeasureTiming[], anchors: readonly AnchorLike[], videoSec: number): SyncPosition | null {
  if (!timings.length) return null;
  const list = resolveAnchors(timings, anchors);
  if (!list.length) return null;
  const nominal = (a: Resolved) => timings[a.index].startSec;
  let position: number; // 속도 100% 기준 악보 시각
  let beforeFirst = false;
  let afterLast = false;
  const first = list[0];
  const last = list[list.length - 1];
  if (videoSec < first.sec) {
    position = nominal(first) - (first.sec - videoSec);
    beforeFirst = position < 0;
  } else if (videoSec >= last.sec) {
    position = nominal(last) + (videoSec - last.sec);
    afterLast = position >= totalSec(timings);
  } else {
    let k = 0;
    while (k + 1 < list.length - 1 && list[k + 1].sec <= videoSec) k++;
    const a = list[k], b = list[k + 1];
    const ratio = (videoSec - a.sec) / (b.sec - a.sec);
    position = nominal(a) + ratio * (nominal(b) - nominal(a));
  }
  if (beforeFirst) return { index: 0, beat: 0, progress: 0, beforeFirst: true, afterLast: false };
  if (afterLast) {
    const t = timings[timings.length - 1];
    return { index: t.index, beat: t.num - 1, progress: 1, beforeFirst: false, afterLast: true };
  }
  // position이 속한 마디(이진 탐색 대신 선형: 마디 수가 수백)
  let index = 0;
  for (let i = 0; i < timings.length; i++) { if (timings[i].startSec <= position) index = i; else break; }
  const t = timings[index];
  const progress = Math.min(1, Math.max(0, (position - t.startSec) / t.nominalSec));
  const beat = Math.min(t.num - 1, Math.floor(progress * t.num));
  return { index, beat, progress, beforeFirst: false, afterLast: false };
}

/** 같은 마디에 맞춤점을 찍거나 덮어쓴다. 순서가 어긋나는 기존 맞춤점은 지우고 그 수를 돌려준다(새로 찍은 것이 우선) */
export function upsertAnchor(
  timings: readonly MeasureTiming[], anchors: readonly AnchorLike[], measureId: string, videoSec: number,
): { anchors: AnchorLike[]; dropped: number } | null {
  const target = timings.find((t) => t.id === measureId);
  if (!target || !Number.isFinite(videoSec)) return null;
  const sec = Math.min(MAX_VIDEO_SEC, Math.max(0, round3(videoSec)));
  const at = new Map(timings.map((t) => [t.id, t.index]));
  const kept: AnchorLike[] = [];
  let dropped = 0;
  for (const a of anchors) {
    const index = at.get(a.measureId);
    if (index === undefined || a.measureId === measureId) continue;
    const conflict = index < target.index ? a.videoSec >= sec : a.videoSec <= sec;
    if (conflict) dropped++; else kept.push({ measureId: a.measureId, videoSec: a.videoSec });
  }
  kept.push({ measureId, videoSec: sec });
  kept.sort((x, y) => (at.get(x.measureId) as number) - (at.get(y.measureId) as number));
  return { anchors: kept, dropped };
}

/** 맞춤점 하나의 시각을 ±delta초 옮긴다(앞뒤 맞춤점과 0·86400 사이로 가둔다). 없으면 null */
export function nudgeAnchor(
  timings: readonly MeasureTiming[], anchors: readonly AnchorLike[], measureId: string, deltaSec: number,
): AnchorLike[] | null {
  const list = resolveAnchors(timings, anchors);
  const at = timings.find((t) => t.id === measureId)?.index;
  const k = list.findIndex((a) => a.index === at);
  if (k < 0) return null;
  const lo = k > 0 ? list[k - 1].sec + 0.001 : 0;
  const hi = k + 1 < list.length ? list[k + 1].sec - 0.001 : MAX_VIDEO_SEC;
  const next = round3(Math.min(hi, Math.max(lo, list[k].sec + deltaSec)));
  return anchors.map((a) => (a.measureId === measureId ? { measureId, videoSec: next } : { measureId: a.measureId, videoSec: a.videoSec }));
}

export function removeAnchor(anchors: readonly AnchorLike[], measureId: string): AnchorLike[] {
  return anchors.filter((a) => a.measureId !== measureId).map((a) => ({ measureId: a.measureId, videoSec: a.videoSec }));
}

/** 지금 마디 이하에서 가장 가까운 맞춤점(미세 조정 대상). 없으면 첫 맞춤점 */
export function nearestAnchorAtOrBefore(timings: readonly MeasureTiming[], anchors: readonly AnchorLike[], index: number): AnchorLike | null {
  const at = new Map(timings.map((t) => [t.id, t.index]));
  const list = anchors.filter((a) => at.has(a.measureId)).sort((a, b) => (at.get(a.measureId) as number) - (at.get(b.measureId) as number));
  let found: AnchorLike | null = null;
  for (const a of list) { if ((at.get(a.measureId) as number) <= index) found = a; }
  return found ?? list[0] ?? null;
}

/** 초 → `m:ss.xx` */
export function formatSec(sec: number): string {
  const total = Math.max(0, sec);
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
