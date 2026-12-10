// SC-3: 악보 자르기 결과(layout) — 서버 계약(SC-2 §3.1)의 모양·편집 연산·되돌리기·마디 ID 이동 계산.
// 모든 함수는 입력을 바꾸지 않고 새 layout을 돌려준다(순수 함수, Node 테스트 대상).
import type { DetectResult } from './measureDetect.mts';

/** `skip`: 연주가 없어 연습·맞춤에서 뺀 구간(화면에는 흐리게 남겨 되살릴 수 있다) */
export interface ScoreMeasure { id: string; x0: number; x1: number; skip?: true }
/** `tab`: TAB 맨 아랫줄 위치(b)와 줄 간격(g). 모두 쪽 높이 대비 0~1. 연습 띠에서 단마다 높이·크기를 맞추는 기준(없으면 다시 재서 채운다) */
export interface ScoreTabRef { b: number; g: number }
export interface ScoreSystem { id: string; box: [number, number, number, number]; measures: ScoreMeasure[]; tab?: ScoreTabRef }
export interface ScorePage { page: number; excluded: boolean; systems: ScoreSystem[] }
export interface ReviewItem { systemId: string; measureId?: string; why: string; src: 'auto' | 'user' }
export interface ScoreLayout {
  v: 1;
  pages: ScorePage[];
  review: ReviewItem[];
  nextId: number;
  hintDismissed: boolean;
  /** 사람이 고친 단 ID(쪽 목록의 `고침` 표시). 서버는 알 수 없는 필드를 그대로 저장한다 */
  fixed?: string[];
}
export interface MovedMeasure { from: string; to: string }

/** 마디 하나의 최소 폭(쪽 폭 대비). 이보다 좁게 나누거나 끌 수 없다 */
export const MIN_MEASURE_W = 0.012;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const round4 = (v: number) => Math.round(v * 10000) / 10000;
const round5 = (v: number) => Math.round(v * 100000) / 100000;

/** 검출한 단의 TAB 기준(픽셀 → 쪽 높이 대비). 값이 이상하면 undefined */
function tabRefOf(tab: { bottom: number; gap: number } | undefined, height: number): ScoreTabRef | undefined {
  if (!tab || !(height > 0) || !(tab.gap > 0)) return undefined;
  const b = round5(clamp01(tab.bottom / height)), g = round5(tab.gap / height);
  return g > 0 && b > 0 ? { b, g } : undefined;
}

export const WHY = {
  narrow: 'narrow-merged',
  head: 'head-merged',
  noStaff: 'no-staff',
  bar: 'bar-unconfirmed',
  user: 'user',
} as const;

export function emptyLayout(pageCount: number): ScoreLayout {
  return {
    v: 1,
    pages: Array.from({ length: pageCount }, (_, i) => ({ page: i + 1, excluded: false, systems: [] })),
    review: [], nextId: 1, hintDismissed: false,
  };
}

function takeId(layout: ScoreLayout, prefix: 's' | 'm'): [string, ScoreLayout] {
  return [prefix + layout.nextId.toString(36), { ...layout, nextId: layout.nextId + 1 }];
}

export interface PageDetection { width: number; height: number; result: DetectResult }

function warningCode(text: string): string | null {
  const code = text.split(':')[0];
  return code === WHY.narrow || code === WHY.head || code === WHY.bar ? code : null;
}

/** 쪽별 검출 결과를 layout으로 바꾼다. 좌표는 쪽 크기로 나눠 0~1로 둔다 */
export function layoutFromDetections(pages: readonly PageDetection[]): ScoreLayout {
  let layout = emptyLayout(pages.length);
  const anyStaff = pages.some((p) => p.result.systems.some((s) => s.staff));
  const out: ScorePage[] = layout.pages.map((p) => ({ ...p, systems: [] }));
  const review: ReviewItem[] = [];
  pages.forEach((p, pageIndex) => {
    for (const sys of p.result.systems) {
      const ms: { x0: number; x1: number }[] = [];
      for (const m of sys.measures) {
        const x0 = round4(clamp01(m.x0 / p.width));
        const x1 = round4(clamp01(m.x1 / p.width));
        if (x1 - x0 >= MIN_MEASURE_W / 2) ms.push({ x0, x1 });
      }
      const top = round4(clamp01(sys.top / p.height));
      const bottom = round4(clamp01(sys.bottom / p.height));
      if (!ms.length || bottom <= top) continue;
      let sid: string;
      [sid, layout] = takeId(layout, 's');
      const measures: ScoreMeasure[] = [];
      for (const m of ms) {
        let mid: string;
        [mid, layout] = takeId(layout, 'm');
        measures.push({ id: mid, ...m });
      }
      const tab = tabRefOf(sys.tab, p.height);
      out[pageIndex].systems.push({ id: sid, box: [ms[0].x0, top, ms[ms.length - 1].x1, bottom], measures, ...(tab ? { tab } : {}) });
      const whys = new Set<string>();
      for (const w of sys.warnings) { const code = warningCode(w); if (code) whys.add(code); }
      if (anyStaff && !sys.staff) whys.add(WHY.noStaff);
      for (const why of whys) review.push({ systemId: sid, why, src: 'auto' });
    }
  });
  return { ...layout, pages: out, review };
}

// ---- 조회 ----

export interface MeasureRef { measure: ScoreMeasure; system: ScoreSystem; page: ScorePage; index: number; number: number }

/** 연습 순서(제외하지 않은 쪽 → 단 → 마디)의 마디 목록, 번호는 1부터 */
export function measureOrder(layout: ScoreLayout): MeasureRef[] {
  const out: MeasureRef[] = [];
  for (const page of layout.pages) {
    if (page.excluded) continue;
    for (const system of page.systems) {
      system.measures.forEach((measure, index) => { if (!measure.skip) out.push({ measure, system, page, index, number: out.length + 1 }); });
    }
  }
  return out;
}
export const measureCount = (layout: ScoreLayout) => measureOrder(layout).length;
export const systemCount = (layout: ScoreLayout) => layout.pages.reduce((n, p) => n + p.systems.length, 0);

export function findMeasure(layout: ScoreLayout, measureId: string): MeasureRef | undefined {
  return measureOrder(layout).find((m) => m.measure.id === measureId);
}
export type MeasureAny = Omit<MeasureRef, 'number'> & { number: number | null; skipped: boolean };

/** 뺀 구간(`skip`)까지 포함해 찾는다. 뺀 구간은 번호가 없다(null). 제외한 쪽의 마디는 찾지 않는다 */
export function findMeasureAny(layout: ScoreLayout, measureId: string): MeasureAny | undefined {
  const numbers = new Map(measureOrder(layout).map((m) => [m.measure.id, m.number]));
  for (const page of layout.pages) {
    if (page.excluded) continue;
    for (const system of page.systems) {
      const index = system.measures.findIndex((m) => m.id === measureId);
      if (index >= 0) {
        const measure = system.measures[index];
        return { measure, system, page, index, number: numbers.get(measureId) ?? null, skipped: !!measure.skip };
      }
    }
  }
  return undefined;
}

/** 두 마디 사이(양 끝 포함)의 마디 ID를 인쇄 순서로. 뺀 구간도 센다. 둘 중 하나라도 없으면 빈 배열 */
export function measureIdsBetween(layout: ScoreLayout, a: string, b: string): string[] {
  const ids: string[] = [];
  for (const page of layout.pages) {
    if (page.excluded) continue;
    for (const system of page.systems) for (const m of system.measures) ids.push(m.id);
  }
  const i = ids.indexOf(a), j = ids.indexOf(b);
  if (i < 0 || j < 0) return [];
  return ids.slice(Math.min(i, j), Math.max(i, j) + 1);
}

export function findSystem(layout: ScoreLayout, systemId: string): { system: ScoreSystem; page: ScorePage } | undefined {
  for (const page of layout.pages) {
    const system = page.systems.find((s) => s.id === systemId);
    if (system) return { system, page };
  }
  return undefined;
}

/** 지금 살펴볼 곳(제외한 쪽의 표시는 세지 않는다) */
export function activeReview(layout: ScoreLayout): ReviewItem[] {
  return layout.review.filter((r) => {
    const found = findSystem(layout, r.systemId);
    return found && !found.page.excluded;
  });
}

export type PageStatus = 'excluded' | 'review' | 'fixed' | 'measures' | 'empty';
export function pageStatus(layout: ScoreLayout, page: ScorePage): { status: PageStatus; review: number; measures: number } {
  const measures = page.systems.reduce((n, s) => n + s.measures.length, 0);
  if (page.excluded) return { status: 'excluded', review: 0, measures };
  const ids = new Set(page.systems.map((s) => s.id));
  const review = layout.review.filter((r) => ids.has(r.systemId)).length;
  if (review) return { status: 'review', review, measures };
  if (!page.systems.length) return { status: 'empty', review: 0, measures };
  if (page.systems.some((s) => layout.fixed?.includes(s.id))) return { status: 'fixed', review: 0, measures };
  return { status: 'measures', review: 0, measures };
}

// ---- 편집 연산(모두 새 layout을 돌려준다) ----

function mapSystem(layout: ScoreLayout, systemId: string, fn: (s: ScoreSystem) => ScoreSystem): ScoreLayout {
  return { ...layout, pages: layout.pages.map((p) => ({ ...p, systems: p.systems.map((s) => (s.id === systemId ? fn(s) : s)) })) };
}

/** 단을 고쳤다: 그 단의 자동 경고는 지우고 `고침` 표시를 남긴다(화면 계약 §4) */
function touched(layout: ScoreLayout, systemId: string): ScoreLayout {
  const fixed = layout.fixed?.includes(systemId) ? layout.fixed : [...(layout.fixed ?? []), systemId];
  return { ...layout, fixed, review: layout.review.filter((r) => !(r.systemId === systemId && r.src === 'auto')) };
}

/** 마디를 x(쪽 폭 대비 0~1)에서 나눈다. 왼쪽이 원래 ID, 오른쪽이 새 ID. 너무 좁아지면 null */
export function splitMeasure(layout: ScoreLayout, measureId: string, x: number): { layout: ScoreLayout; newId: string } | null {
  const ref = findMeasure(layout, measureId);
  if (!ref) return null;
  const { measure, system } = ref;
  if (x - measure.x0 < MIN_MEASURE_W || measure.x1 - x < MIN_MEASURE_W) return null;
  const [newId, next] = takeId(layout, 'm');
  const cut = round4(x);
  const out = mapSystem(next, system.id, (s) => ({
    ...s,
    measures: s.measures.flatMap((m) => (m.id === measureId
      ? [{ ...m, x1: cut }, { ...m, id: newId, x0: cut }]
      : [m])),
  }));
  return { layout: touched(out, system.id), newId };
}

/** 앞 마디와 합친다(같은 단 안). 왼쪽 ID가 남고, 사라진 ID는 `moved`로 돌려준다 */
export function mergeWithPrevious(layout: ScoreLayout, measureId: string): { layout: ScoreLayout; moved: MovedMeasure } | null {
  for (const page of layout.pages) {
    for (const system of page.systems) {
      const at = system.measures.findIndex((m) => m.id === measureId);
      if (at < 1) continue;
      const left = system.measures[at - 1], right = system.measures[at];
      if (!!left.skip !== !!right.skip) return null; // 뺀 구간과 연습 구간은 합치지 않는다
      const out = mapSystem(layout, system.id, (s) => ({
        ...s,
        measures: s.measures.flatMap((m) => (m.id === left.id ? [{ ...left, x1: right.x1 }] : m.id === right.id ? [] : [m])),
      }));
      // 나중 표시(user)가 합친 마디를 가리키면 남은 마디로 옮긴다
      const review = out.review.map((r) => (r.measureId === right.id ? { ...r, measureId: left.id } : r));
      return { layout: touched({ ...out, review }, system.id), moved: { from: right.id, to: left.id } };
    }
  }
  return null;
}

/** 마디선 끌기: system의 `index`번 마디와 `index+1`번 마디 사이 경계를 x로 옮긴다(이웃을 최소 폭 이상 남김) */
export function moveBar(layout: ScoreLayout, systemId: string, index: number, x: number): ScoreLayout | null {
  const found = findSystem(layout, systemId);
  if (!found) return null;
  const a = found.system.measures[index], b = found.system.measures[index + 1];
  if (!a || !b) return null;
  const at = round4(Math.min(b.x1 - MIN_MEASURE_W, Math.max(a.x0 + MIN_MEASURE_W, x)));
  if (at === a.x1) return layout;
  const out = mapSystem(layout, systemId, (s) => ({
    ...s, measures: s.measures.map((m, i) => (i === index ? { ...m, x1: at } : i === index + 1 ? { ...m, x0: at } : m)),
  }));
  return touched(out, systemId);
}

/**
 * 구간 빼기/되살리기: 마디 여러 개의 `skip`을 한꺼번에 바꾼다. 연습할 마디가 하나도 안 남으면 null.
 * 빼면 그 마디를 가리키는 사용자 표시(나중에 고치기)는 지운다
 */
export function setMeasuresSkipped(layout: ScoreLayout, measureIds: readonly string[], skip: boolean): ScoreLayout | null {
  const ids = new Set(measureIds);
  let changed = false;
  const touchedSystems: string[] = [];
  const pages = layout.pages.map((p) => ({
    ...p,
    systems: p.systems.map((s) => {
      if (!s.measures.some((m) => ids.has(m.id) && !!m.skip !== skip)) return s;
      changed = true;
      touchedSystems.push(s.id);
      return {
        ...s,
        measures: s.measures.map((m) => {
          if (!ids.has(m.id) || !!m.skip === skip) return m;
          if (skip) return { ...m, skip: true as const };
          const { skip: _removed, ...rest } = m;
          return rest;
        }),
      };
    }),
  }));
  if (!changed) return layout;
  let out: ScoreLayout = { ...layout, pages };
  if (skip) out = { ...out, review: out.review.filter((r) => !(r.measureId && ids.has(r.measureId))) };
  if (measureCount(out) === 0) return null;
  for (const id of touchedSystems) out = touched(out, id);
  return out;
}

/** 쪽 위에 단 하나를 더한다(box는 0~1). 마디 하나로 시작하니 나누기로 마저 자른다 */
export function addSystem(layout: ScoreLayout, page: number, box: [number, number, number, number]): { layout: ScoreLayout; systemId: string } | null {
  const [x0, y0, x1, y1] = box.map((v) => round4(clamp01(v))) as [number, number, number, number];
  if (x1 - x0 < MIN_MEASURE_W || y1 - y0 < 0.01) return null;
  if (!layout.pages.some((p) => p.page === page)) return null;
  let l = layout, sid: string, mid: string;
  [sid, l] = takeId(l, 's');
  [mid, l] = takeId(l, 'm');
  const created: ScoreSystem = { id: sid, box: [x0, y0, x1, y1], measures: [{ id: mid, x0, x1 }] };
  const pages = l.pages.map((p) => (p.page === page
    ? { ...p, systems: [...p.systems, created].sort((a, b) => a.box[1] - b.box[1]) }
    : p));
  return { layout: touched({ ...l, pages }, sid), systemId: sid };
}

export function setPageExcluded(layout: ScoreLayout, page: number, excluded: boolean): ScoreLayout {
  return { ...layout, pages: layout.pages.map((p) => (p.page === page ? { ...p, excluded } : p)) };
}

/** 한 쪽을 다시 자른 결과로 바꾼다. 옛 마디 ID는 사라진다(맞춤점은 서버가 정리) */
export function replacePage(layout: ScoreLayout, page: number, detection: PageDetection): ScoreLayout {
  const current = layout.pages.find((p) => p.page === page);
  if (!current) return layout;
  const oldIds = new Set(current.systems.map((s) => s.id));
  const base: ScoreLayout = {
    ...layout,
    pages: layout.pages.map((p) => (p.page === page ? { ...p, systems: [] } : p)),
    review: layout.review.filter((r) => !oldIds.has(r.systemId)),
    fixed: layout.fixed?.filter((id) => !oldIds.has(id)),
  };
  const fresh = layoutFromDetections([detection]);
  // 새 ID는 이 layout의 카운터를 이어서 쓴다(layoutFromDetections는 1부터 시작하므로 다시 번호를 매긴다)
  let l = base;
  const idMap = new Map<string, string>();
  const systems: ScoreSystem[] = [];
  for (const s of fresh.pages[0].systems) {
    let sid: string;
    [sid, l] = takeId(l, 's');
    idMap.set(s.id, sid);
    const measures = s.measures.map((m) => { let mid: string; [mid, l] = takeId(l, 'm'); return { ...m, id: mid }; });
    systems.push({ ...s, id: sid, measures });
  }
  const review = fresh.review.filter((r) => idMap.has(r.systemId)).map((r) => ({ ...r, systemId: idMap.get(r.systemId) as string }));
  return {
    ...l,
    pages: l.pages.map((p) => (p.page === page ? { ...p, systems } : p)),
    review: [...l.review, ...review],
  };
}

/**
 * 저장된 악보(TAB 기준이 없는 단)에 다시 잰 검출 결과로 `tab`을 채운다. 단 상자 안에 TAB 맨 아랫줄이 들어오는 검출 단과 짝짓는다.
 * 마디·상자는 건드리지 않는다. 채울 곳이 없으면 같은 layout을 돌려준다
 */
export function fillTabRefs(layout: ScoreLayout, page: number, detection: PageDetection): ScoreLayout {
  const target = layout.pages.find((p) => p.page === page);
  if (!target || !target.systems.some((s) => !s.tab)) return layout;
  const found = detection.result.systems
    .map((d) => tabRefOf(d.tab, detection.height))
    .filter((t): t is ScoreTabRef => !!t);
  if (!found.length) return layout;
  const used = new Set<ScoreTabRef>();
  let changed = false;
  const systems = target.systems.map((s) => {
    if (s.tab) return s;
    const hit = found.filter((t) => !used.has(t) && t.b >= s.box[1] && t.b <= s.box[3])
      .sort((a, b) => Math.abs(a.b - s.box[3]) - Math.abs(b.b - s.box[3]))[0];
    if (!hit) return s;
    used.add(hit);
    changed = true;
    return { ...s, tab: hit };
  });
  if (!changed) return layout;
  return { ...layout, pages: layout.pages.map((p) => (p.page === page ? { ...p, systems } : p)) };
}

/** TAB 기준이 아직 없는 단 수(제외한 쪽은 뺀다) */
export function missingSystems(layout: ScoreLayout): number {
  return layout.pages.reduce((n, p) => n + (p.excluded ? 0 : p.systems.filter((s) => !s.tab).length), 0);
}

/** TAB 기준이 아직 없는 단이 있는 쪽 번호(제외한 쪽은 뺀다) */
export function pagesMissingTab(layout: ScoreLayout): number[] {
  return layout.pages.filter((p) => !p.excluded && p.systems.some((s) => !s.tab)).map((p) => p.page);
}

/** 연습 중 `나중에 고치기(표시만)` — 사용자 표시. 같은 마디에 이미 있으면 그대로 */
export function markReview(layout: ScoreLayout, measureId: string): ScoreLayout | null {
  const ref = findMeasure(layout, measureId);
  if (!ref) return null;
  if (layout.review.some((r) => r.src === 'user' && r.measureId === measureId)) return layout;
  return { ...layout, review: [...layout.review, { systemId: ref.system.id, measureId, why: WHY.user, src: 'user' }] };
}

/** 살펴볼 곳 `괜찮아요`: 그 줄만 지운다(같은 단·같은 사유) */
export function dismissReview(layout: ScoreLayout, item: ReviewItem): ScoreLayout {
  return { ...layout, review: layout.review.filter((r) => !(r.systemId === item.systemId && r.why === item.why && r.measureId === item.measureId && r.src === item.src)) };
}
export function dismissHint(layout: ScoreLayout): ScoreLayout {
  return layout.hintDismissed ? layout : { ...layout, hintDismissed: true };
}

// ---- 마디 ID 이동(서버 `moved`) ----

/** 저장된 layout과 지금 layout을 비교해 사라진 마디마다 합쳐진 곳(`merges`를 따라감)을 `moved`로 만든다. 남은 마디로 이어지지 않으면 뺀다 */
export function computeMoved(saved: ScoreLayout, current: ScoreLayout, merges: Readonly<Record<string, string>>): MovedMeasure[] {
  const alive = new Set(measureOrder(current).map((m) => m.measure.id));
  const all = (l: ScoreLayout) => l.pages.flatMap((p) => p.systems.flatMap((s) => s.measures.map((m) => m.id)));
  const currentAll = new Set(all(current));
  const out: MovedMeasure[] = [];
  for (const id of all(saved)) {
    if (currentAll.has(id)) continue;
    let to = merges[id];
    for (let hop = 0; to && !currentAll.has(to) && hop < 50; hop++) to = merges[to];
    if (to && alive.has(to)) out.push({ from: id, to });
  }
  return out;
}

// ---- 되돌리기·다시 하기 ----

export interface Snapshot { layout: ScoreLayout; merges: Record<string, string> }
export interface History { past: Snapshot[]; present: Snapshot; future: Snapshot[] }
const HISTORY_LIMIT = 100;

export function createHistory(layout: ScoreLayout): History {
  return { past: [], present: { layout, merges: {} }, future: [] };
}
export function pushHistory(h: History, layout: ScoreLayout, merged?: MovedMeasure): History {
  if (layout === h.present.layout && !merged) return h;
  const merges = merged ? { ...h.present.merges, [merged.from]: merged.to } : h.present.merges;
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: { layout, merges }, future: [] };
}
export function undoHistory(h: History): History {
  const prev = h.past[h.past.length - 1];
  return prev ? { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] } : h;
}
export function redoHistory(h: History): History {
  const [next, ...rest] = h.future;
  return next ? { past: [...h.past, h.present], present: next, future: rest } : h;
}

// ---- 템포 ----

export interface TempoBase { bpm: number; num: number; den: number }
export interface TempoChange { measureId: string; bpm?: number; num?: number; den?: number }
export interface ScoreTempo { base: TempoBase; changes: TempoChange[] }
export const DEFAULT_TEMPO: ScoreTempo = { base: { bpm: 120, num: 4, den: 4 }, changes: [] };
export const TEMPO_DENS = [1, 2, 4, 8, 16] as const;

/** 서버 SC-2 §3.2와 같은 범위. 문제가 있으면 사유 코드, 없으면 null */
export function validateTempoField(field: 'bpm' | 'num' | 'den', value: number): 'range' | null {
  if (!Number.isFinite(value)) return 'range';
  if (field === 'bpm') return value >= 20 && value <= 400 ? null : 'range';
  if (field === 'num') return Number.isInteger(value) && value >= 1 && value <= 32 ? null : 'range';
  return (TEMPO_DENS as readonly number[]).includes(value) ? null : 'range';
}
