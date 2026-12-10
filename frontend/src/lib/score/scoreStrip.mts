// SC-5: TAB 띠. 자른 마디를 한 줄로 이어 붙이고, 가로가 채워질 만큼만 보여 준다. 끝에 닿으면 다음 묶음으로 쪽 넘김한다.
// DOM·캔버스 없는 순수 계산이라 Node 시험에서 같은 코드를 쓴다.

/** 띠에 들어가는 마디 하나의 가로 크기 정보(쪽 폭 대비 0~1 좌표의 폭) */
export interface StripItem { frac: number }

/** 쪽 한 장의 가로가 화면에서 차지하는 픽셀(= 악보 확대 배율). 좁은 화면은 마디 1개가 들어오도록 키운다 */
export const STRIP_MIN_PAGE_PX = 800;
export const STRIP_MAX_PAGE_PX = 1500;
/** 마디는 마디선에서 잘라 틈 없이 붙인다(양쪽 칸의 마디선 반쪽이 이어져 한 줄 악보처럼 보인다) */
export const STRIP_GAP = 0;
/** 숫자 크기가 묶음마다 달라지지 않게, 가로를 채우려고 줄이거나 늘리는 폭은 5%까지만. 남는 가로는 비워 둔다 */
export const STRIP_SHRINK = 0.95;
export const STRIP_GROW = 1.05;

export function stripPagePx(containerWidth: number): number {
  return Math.min(STRIP_MAX_PAGE_PX, Math.max(STRIP_MIN_PAGE_PX, containerWidth));
}

/** 마디 하나의 화면 폭(px). 컨테이너보다 넓으면 컨테이너에 맞춘다 */
export function itemWidth(item: StripItem, containerWidth: number): number {
  return Math.min(containerWidth, Math.max(1, Math.round(item.frac * stripPagePx(containerWidth))));
}

/** start부터 컨테이너 폭이 찰 때까지 담는다(다음 마디를 담으려고 STRIP_SHRINK까지는 줄일 수 있다). 최소 1마디. 끝(미포함) 인덱스 */
export function packEnd(items: StripItem[], start: number, containerWidth: number): number {
  if (!items.length || containerWidth <= 0) return Math.min(items.length, start + 1);
  const limit = containerWidth / STRIP_SHRINK;
  let used = 0;
  let end = start;
  while (end < items.length) {
    const w = itemWidth(items[end], containerWidth);
    const next = used + (end > start ? STRIP_GAP : 0) + w;
    if (end > start && next > limit) break;
    used = next;
    end++;
  }
  return Math.max(end, Math.min(items.length, start + 1));
}

/** 묶음 전체가 컨테이너를 꼭 채우도록 하는 배율(넘치면 줄이고, 모자라면 STRIP_GROW까지만 늘린다) */
export function groupScale(items: StripItem[], start: number, end: number, containerWidth: number): number {
  if (end <= start || containerWidth <= 0) return 1;
  let used = 0;
  for (let i = start; i < end; i++) used += itemWidth(items[i], containerWidth);
  const gaps = (end - start - 1) * STRIP_GAP;
  const scale = (containerWidth - gaps) / used;
  return Math.min(STRIP_GROW, scale);
}

/** 이전 쪽의 첫 마디: start 바로 앞에서 거꾸로, 가로가 찰 때까지 담는다(최소 1마디) */
export function prevStart(items: StripItem[], start: number, containerWidth: number): number {
  if (start <= 0) return 0;
  if (containerWidth <= 0) return start - 1;
  const limit = containerWidth / STRIP_SHRINK;
  let used = 0;
  let from = start;
  while (from > 0) {
    const w = itemWidth(items[from - 1], containerWidth);
    const next = used + (from < start ? STRIP_GAP : 0) + w;
    if (from < start && next > limit) break;
    used = next;
    from--;
  }
  return Math.min(from, start - 1);
}

/** 쪽 넘김: 지금 마디가 보이는 묶음 안에 있으면 그대로, 벗어나면 지금 마디부터 새 묶음 */
export function flipStart(items: StripItem[], prevStart: number, cur: number, containerWidth: number): number {
  const start = prevStart >= items.length || prevStart < 0 ? 0 : prevStart;
  if (cur < start || cur >= packEnd(items, start, containerWidth)) return Math.max(0, Math.min(cur, items.length - 1));
  return start;
}
