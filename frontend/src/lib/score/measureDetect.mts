// SC-3: 악보 쪽 그림(회색조)에서 TAB 단과 마디 상자를 규칙으로 찾는다(AI 없음).
// SC-0 스파이크(`개발산출물/자료/SC-0_재현물/measureDetect.mjs`)의 검증된 규칙을 타입만 붙여 옮겼다.
// DOM·라이브러리 없는 순수 함수라 Web Worker와 Node 테스트에서 같은 코드를 쓴다. 규칙을 고치면 SC-0 정답표 회귀를 다시 돌린다.

/** 회색조 쪽 그림: gray는 width*height, 0 = 검정 255 = 흰색 */
export interface GrayImage { width: number; height: number; gray: Uint8Array }
export interface DetectedMeasure { x0: number; x1: number }
export interface DetectedSystem {
  tab: { top: number; bottom: number; left: number; right: number; gap: number; lines: number[] };
  staff: { top: number; bottom: number; lines: number[] } | null;
  top: number; bottom: number;
  barXs: number[];
  measures: DetectedMeasure[];
  /** 자동 검사 경고 `<코드>:<값>`. 코드 = narrow-merged(좁은 칸 합침) · head-merged(단 머리 칸 합침) · bar-unconfirmed(오선에서 확인 안 된 마디선 제외) */
  warnings: string[];
}
export interface DetectResult { systems: DetectedSystem[] }
export interface DetectOptions { threshold?: number; minLineRatio?: number }

interface Group { s: number; e: number }
interface Line { y: number; s: number; e: number }
interface Run { ls: Line[]; gap: number }
interface Stave { kind: 'tab' | 'staff'; lines: number[]; top: number; bottom: number; gap: number; left: number; right: number }
interface Bar { s: number; e: number; x: number; w: number; staffConfirmed: boolean | null }
interface ColRun { s: number; e: number; staffConfirmed?: boolean }

const DARK = 150;

function rowProfile(img: GrayImage): Float32Array {
  const { width: W, height: H, gray } = img;
  const prof = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    let c = 0;
    const o = y * W;
    for (let x = 0; x < W; x++) if (gray[o + x] < DARK) c++;
    prof[y] = c / W;
  }
  return prof;
}

// 행 묶기: 기준 이상인 연속 행
function groupRows(prof: Float32Array, from: number, to: number, minRatio: number): Group[] {
  const groups: Group[] = [];
  let cur: Group | null = null;
  for (let y = from; y <= to; y++) {
    if (prof[y] >= minRatio) {
      if (cur && y - cur.e <= 1) cur.e = y;
      else { cur = { s: y, e: y }; groups.push(cur); }
    }
  }
  return groups;
}

// 가로선 후보. 두께 상한은 진한 줄(비율 0.8 이상)들의 보통 두께 × 1.6(최소 4px)으로 정한다.
// 빔이 줄에 붙어 두꺼운 덩어리가 되면 그 덩어리 안에서 가장 진한 행(최대의 85% 이상)만 다시 골라 줄 핵심을 되살린다.
function findLines(prof: Float32Array, minRatio: number): Line[] {
  const groups = groupRows(prof, 0, prof.length - 1, minRatio);
  const strongThick: number[] = [];
  for (const g of groups) {
    for (const c of groupRows(prof, g.s, g.e, 0.8)) strongThick.push(c.e - c.s + 1);
  }
  strongThick.sort((x, y) => x - y);
  const typical = strongThick.length ? strongThick[Math.floor(strongThick.length / 2)] : 2;
  const maxThick = Math.max(4, Math.round(typical * 1.6));
  const out: Group[] = [];
  for (const g of groups) {
    if (g.e - g.s + 1 <= maxThick) { out.push(g); continue; }
    let max = 0;
    for (let y = g.s; y <= g.e; y++) max = Math.max(max, prof[y]);
    for (const c of groupRows(prof, g.s, g.e, max * 0.85)) if (c.e - c.s + 1 <= maxThick) out.push(c);
  }
  return out.map((l) => ({ y: (l.s + l.e) / 2, s: l.s, e: l.e }));
}

// 간격이 같은 연속선 묶음(5줄 이상)을 모두 찾는다.
function findRuns(lines: Line[]): Run[] {
  const runs: Line[][] = [];
  let i = 0;
  while (i < lines.length) {
    let j = i + 1;
    let gap: number | null = null;
    while (j < lines.length) {
      const d = lines[j].y - lines[j - 1].y;
      if (d < 7 || d > 32) break;
      // 지금까지의 평균 간격과 비교(확대·재표본화로 생긴 1~2px 흔들림 흡수)
      if (gap !== null && Math.abs(d - gap) > Math.max(2.5, gap * 0.2)) break;
      gap = (lines[j].y - lines[i].y) / (j - i);
      j++;
    }
    if (j - i >= 5) { runs.push(lines.slice(i, j)); i = j; } else i++;
  }
  return runs.map((ls) => ({ ls, gap: (ls[ls.length - 1].y - ls[0].y) / (ls.length - 1) }));
}

// 줄 묶음 안에서 가장 진한 연속 k줄(빔·덧줄이 붙어 줄 수가 늘어난 경우 대비)
function strongestWindow(ls: Line[], k: number, prof: Float32Array): Line[] {
  let best = 0, bestScore = -1;
  for (let s = 0; s + k <= ls.length; s++) {
    let sc = 0;
    for (let t = s; t < s + k; t++) sc += prof[Math.round(ls[t].y)];
    if (sc > bestScore) { bestScore = sc; best = s; }
  }
  return ls.slice(best, best + k);
}

type Staff = Omit<Stave, 'left' | 'right'> & { left?: number; right?: number };

// 6줄 = TAB, 5줄 = 오선. 같은 출판물에서 TAB 줄 간격이 오선보다 넓다는 점으로 나눈다.
function findStaves(lines: Line[], prof: Float32Array): Staff[] {
  const runs = findRuns(lines);
  if (!runs.length) return [];
  const gaps = runs.map((r) => r.gap).sort((a, b) => a - b);
  const maxGap = gaps[gaps.length - 1];
  const small = gaps.filter((g) => g < maxGap * 0.82);
  const twoKinds = small.length > 0;
  const out: Staff[] = [];
  for (const r of runs) {
    const isTabGap = !twoKinds || r.gap >= maxGap * 0.82;
    let kind: 'tab' | 'staff';
    let ls: Line[];
    if (r.ls.length === 5) { kind = 'staff'; ls = r.ls; }
    else if (isTabGap && r.ls.length >= 6) { kind = 'tab'; ls = r.ls.length === 6 ? r.ls : strongestWindow(r.ls, 6, prof); }
    else if (!isTabGap && r.ls.length >= 5) { kind = 'staff'; ls = r.ls.length === 5 ? r.ls : strongestWindow(r.ls, 5, prof); }
    else continue;
    out.push({ kind, lines: ls.map((l) => l.y), top: ls[0].s, bottom: ls[ls.length - 1].e, gap: (ls[ls.length - 1].y - ls[0].y) / (ls.length - 1) });
  }
  return out;
}

// 보표의 가로 범위: 줄 대부분이 어두운 열의 최소·최대
function staffExtent(img: GrayImage, st: Staff): { left: number; right: number } {
  const { width: W, gray } = img;
  const ys = st.lines.map((y) => Math.round(y));
  const need = Math.ceil(ys.length * 0.66);
  let left = -1, right = -1;
  for (let x = 0; x < W; x++) {
    let c = 0;
    for (const y of ys) if (gray[y * W + x] < DARK || gray[(y + 1) * W + x] < DARK || gray[(y - 1) * W + x] < DARK) c++;
    if (c >= need) { if (left < 0) left = x; right = x; }
  }
  return { left, right };
}

// 보표 위끝~아래끝을 거의 다 덮는 세로 기둥(열) 후보
function fullSpanColumns(img: GrayImage, top: number, bottom: number, left: number, right: number, cover = 0.85): ColRun[] {
  const { width: W, gray } = img;
  const h = bottom - top + 1;
  const cols: number[] = [];
  for (let x = Math.max(0, left - 2); x <= Math.min(W - 1, right + 2); x++) {
    let c = 0;
    for (let y = top; y <= bottom; y++) if (gray[y * W + x] < DARK) c++;
    if (c / h >= cover) cols.push(x);
  }
  // 붙어 있는 열만 한 기둥으로 묶는다. 반복 마디선(가는 선+굵은 선)은 두 기둥으로 나뉘고 뒤의 겹줄 합치기가 다시 합친다.
  // (빈 열 1개까지 이어 붙이면 확대 배율에 따라 두 선이 한 덩어리가 되어 '너무 두꺼움'으로 버려졌다)
  const runs: ColRun[] = [];
  for (const x of cols) {
    const r = runs[runs.length - 1];
    if (r && x - r.e <= 1) r.e = x; else runs.push({ s: x, e: x });
  }
  return runs;
}

// 기둥이 보표 밖으로 길게 뻗으면(벤딩 화살표·트레몰로 등) 마디선이 아니다
function extendsBeyond(img: GrayImage, run: ColRun, top: number, bottom: number, gap: number): { above: number; below: number } {
  const { width: W, gray } = img;
  const probe = Math.round(gap * 0.9);
  const xs: number[] = [];
  for (let x = run.s; x <= run.e; x++) xs.push(x);
  const darkAt = (y: number) => xs.some((x) => gray[y * W + x] < DARK);
  let above = 0, below = 0;
  for (let d = 2; d <= probe; d++) { if (darkAt(top - d)) above++; if (darkAt(bottom + d)) below++; }
  return { above: above / (probe - 1), below: below / (probe - 1) };
}

// 기둥 안에서 가장 덜 끊긴 열의 끊김(흰 구간) 수. 마디선은 0, TAB 6줄에 세로로 쌓인 코드 숫자는 숫자 사이마다 끊겨 5 이상이다.
// 덮음 비율(85%)만으로는 렌더 배율에 따라 숫자 열이 기준을 넘나든다(실제 PDF 1718px 원본 0.84 → 1700px 다시 그림 0.88).
const MAX_BAR_BREAKS = 3;
function fewestBreaks(img: GrayImage, run: ColRun, top: number, bottom: number): number {
  const { width: W, gray } = img;
  let best = Infinity;
  for (let x = run.s; x <= run.e; x++) {
    let breaks = 0, inGap = false;
    for (let y = top; y <= bottom; y++) {
      const dark = gray[y * W + x] < DARK;
      if (!dark && !inGap) breaks++;
      inGap = !dark;
    }
    best = Math.min(best, breaks);
  }
  return best;
}

// TAB 안의 잉크(줄·마디선 근처 제외) 픽셀 수. 숫자 하나가 약 50px 이상이다(208dpi 기준).
function tabInk(img: GrayImage, tab: Stave, x0: number, x1: number): number {
  const { width: W, gray } = img;
  const margin = Math.round(tab.gap * 0.8);
  const band = Math.max(1.5, tab.gap * 0.15);
  const nearLine = (y: number) => tab.lines.some((ly) => Math.abs(y - ly) <= band);
  let c = 0;
  for (let y = Math.round(tab.lines[0]) + 2; y <= Math.round(tab.lines[5]) - 2; y++) {
    if (nearLine(y)) continue;
    for (let x = Math.round(x0) + margin; x <= Math.round(x1) - margin; x++) if (gray[y * W + x] < DARK) c++;
  }
  return c;
}

// 종이 밝기(밝은 쪽 가장 흔한 값)보다 25 어두우면 잉크로 본다. 옅은 회색 선(축소 캡처)과 누런 종이(스캔본)를 함께 다룬다.
function inkThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v]++;
  let paper = 255;
  for (let v = 255, best = -1; v >= 128; v--) if (hist[v] > best) { best = hist[v]; paper = v; }
  return Math.min(235, Math.max(110, paper - 25));
}

export function detectPage(src: GrayImage, opts: DetectOptions = {}): DetectResult {
  // 기준 밝기 아래를 잉크(0), 나머지를 종이(255)로 바꾼 뒤 아래 규칙은 고정 기준 DARK로 처리한다
  const threshold = opts.threshold ?? inkThreshold(src.gray);
  const bin = new Uint8Array(src.gray.length);
  for (let i = 0; i < bin.length; i++) bin[i] = src.gray[i] <= threshold ? 0 : 255;
  const img: GrayImage = { width: src.width, height: src.height, gray: bin };
  const prof = rowProfile(img);
  const lines = findLines(prof, opts.minLineRatio ?? 0.4);
  const staves: Stave[] = findStaves(lines, prof).map((st) => ({ ...st, ...staffExtent(img, st) }));
  // 폭이 페이지의 절반도 안 되면 보표가 아니다(문자·빔 묶음 오인)
  const wide = staves.filter((st) => st.right - st.left > img.width * 0.5);
  const tabs = wide.filter((s) => s.kind === 'tab');
  const staffs = wide.filter((s) => s.kind === 'staff');

  const systems: DetectedSystem[] = [];
  for (const tab of tabs) {
    const warnings: string[] = [];
    // 바로 위 오선(TAB 위 14칸 이내, 다른 TAB보다 아래)
    const prevTabBottom = Math.max(-1, ...tabs.filter((t) => t.bottom < tab.top).map((t) => t.bottom));
    const staff = staffs
      .filter((s) => s.bottom < tab.top && s.top > prevTabBottom && tab.top - s.bottom < tab.gap * 14)
      .sort((a, b) => b.bottom - a.bottom)[0] ?? null;

    const tabTop = Math.round(tab.lines[0]);
    const tabBottom = Math.round(tab.lines[5]);
    const runs = fullSpanColumns(img, tabTop, tabBottom, tab.left, tab.right);
    let bars: Bar[] = [];
    for (const r of runs) {
      const ext = extendsBeyond(img, r, tabTop, tabBottom, tab.gap);
      const w = r.e - r.s + 1;
      if (w > tab.gap * 0.8) continue; // 너무 두꺼우면 글자 덩어리
      // 마디선은 위로는 오선까지 이어질 수 있으므로 아래로 뻗는 것만 막는다(화살표·세로 기호)
      if (ext.below > 0.6) continue;
      // 여러 번 끊긴 기둥은 6줄에 쌓인 코드 숫자다(마디선은 TAB 위아래를 끊김 없이 지난다)
      if (fewestBreaks(img, r, tabTop, tabBottom) > MAX_BAR_BREAKS) continue;
      // 위 오선이 있으면 같은 x에서 오선도 위아래로 덮여야 마디선
      if (staff) {
        const sTop = Math.round(staff.lines[0]);
        const sBot = Math.round(staff.lines[4]);
        r.staffConfirmed = fullSpanColumns(img, sTop, sBot, r.s - 4, r.e + 4, 0.85).length > 0;
      }
      bars.push({ s: r.s, e: r.e, x: (r.s + r.e) / 2, w, staffConfirmed: r.staffConfirmed ?? null });
    }
    // 오선 확인이 하나라도 되면, 확인 안 된 후보는 버린다(오선 쪽 마디선이 그려지지 않는 출판사는 확인 0건 → 전부 유지)
    if (staff && bars.some((b) => b.staffConfirmed)) {
      const dropped = bars.filter((b) => !b.staffConfirmed).length;
      if (dropped) warnings.push(`bar-unconfirmed:${dropped}`);
      bars = bars.filter((b) => b.staffConfirmed);
    }
    // 겹줄·반복 마디선 합치기(가까운 후보)
    const merged: Bar[] = [];
    for (const b of bars) {
      const m = merged[merged.length - 1];
      if (m && b.s - m.e <= tab.gap * 1.2) { m.e = b.e; m.x = (m.s + m.e) / 2; }
      else merged.push({ ...b });
    }
    // 단 왼쪽·오른쪽 끝을 경계로 보강
    const xs = merged.map((m) => m.x);
    const minW = tab.gap * 4;
    if (!xs.length || xs[0] - tab.left > minW) xs.unshift(tab.left);
    if (tab.right - xs[xs.length - 1] > minW) xs.push(tab.right);
    // 좁은 칸은 경계를 지워 이웃 마디에 합친다(겹마디선 자투리 등)
    for (let k = 1; k < xs.length; ) {
      if (xs[k] - xs[k - 1] < minW) {
        warnings.push(`narrow-merged:${Math.round(xs[k - 1])}`);
        xs.splice(k === xs.length - 1 ? k - 1 : k, 1);
      } else k++;
    }
    // 단 머리(음자리표·조표·박자표)만 있고 TAB에 숫자가 없는 첫 칸은 다음 마디에 합친다(반복 시작 마디선 앞)
    const headInk = xs.length >= 3 ? tabInk(img, tab, xs[0], xs[1]) : null;
    if (headInk !== null && xs[1] - xs[0] < tab.gap * 8 && headInk < tab.gap * tab.gap * 0.3) {
      warnings.push(`head-merged:${Math.round(xs[0])}`);
      xs.splice(1, 1);
    }
    const measures: DetectedMeasure[] = [];
    for (let k = 0; k + 1 < xs.length; k++) measures.push({ x0: Math.round(xs[k]), x1: Math.round(xs[k + 1]) });
    // 세로 범위: 오선을 찾았으면 오선 위 6칸(음표 기둥·코드 이름 포함), 못 찾았으면 TAB 위 14칸까지
    const top = staff ? Math.max(0, Math.round(staff.top - staff.gap * 6)) : Math.max(0, Math.round(tab.top - tab.gap * 14));
    const bottom = Math.min(img.height - 1, Math.round(tab.bottom + tab.gap * 1.5));
    systems.push({
      tab: { top: tab.top, bottom: tab.bottom, left: tab.left, right: tab.right, gap: tab.gap, lines: tab.lines },
      staff: staff ? { top: staff.top, bottom: staff.bottom, lines: staff.lines } : null,
      top, bottom, barXs: merged.map((m) => Math.round(m.x)), measures, warnings,
    });
  }
  // 위아래 겹침 정리: 다음 단 위끝이 이전 단 아래끝보다 위면 중간으로 자른다
  for (let k = 1; k < systems.length; k++) {
    const a = systems[k - 1], b = systems[k];
    if (b.top >= a.bottom) continue;
    if (b.staff) { const mid = Math.round((a.tab.bottom + b.staff.top) / 2); a.bottom = mid; b.top = mid; }
    else b.top = a.bottom; // 오선을 못 찾은 단은 이전 단 바로 아래부터(오선이 잘리지 않게)
  }
  return { systems };
}
