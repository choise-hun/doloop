// 연습 띠 정렬: 마디마다 속한 단의 크기·위아래 여백이 달라 이어 붙이면 삐뚤어지므로, 단마다 저장한 TAB 기준
// (맨 아랫줄 b, 줄 간격 g — 쪽 높이 대비)으로 TAB 맨 아랫줄 높이와 줄 간격(크기)을 모든 마디에 똑같이 맞춘다.
// 오선보는 기준으로 쓰지 않는다(오선이 없는 단도 있고, 음표를 오선으로 착각할 수 있다). DOM 없는 순수 계산.
import type { MeasureRef } from './scoreLayout.mts';

/** 줄 간격 배율을 이 범위로만 허용한다(잘못 잰 값이 악보를 찌그러뜨리지 않게) */
export const ALIGN_SCALE_MIN = 0.7;
export const ALIGN_SCALE_MAX = 1.4;
/** TAB 맨 아랫줄 아래로 남기는 여백(줄 간격 단위). 검출기의 단 아래 여백(1.5칸)과 같다 */
export const ALIGN_BELOW = 1.5;
/** TAB 맨 아랫줄 위로 담는 높이의 상한(줄 간격 단위) */
export const ALIGN_UP_MAX = 40;

export interface AlignGeo {
  /** 기준 줄 간격(쪽 높이 대비) */
  gRef: number;
  /** TAB 맨 아랫줄 위로 담는 높이(줄 간격 단위) — 띠에 나오는 모든 단 중 가장 큰 값 */
  up: number;
}

export interface AlignedCrop {
  /** 가로: 마디(양옆 여백 포함, 쪽 폭 대비) */
  x0: number; x1: number;
  /** 원본에서 가져오는 세로 범위(쪽 높이 대비) */
  y0: number; y1: number;
  /** 원본의 TAB 맨 아랫줄(쪽 높이 대비)과 줄 간격 */
  b: number; g: number;
  /** 원본 → 그림 배율(기준 줄 간격 ÷ 이 단의 줄 간격) */
  scale: number;
  geo: AlignGeo;
}

const median = (values: number[]) => {
  const v = [...values].sort((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
};

/** 위쪽 여백(단 높이의 6%)을 포함한 크롭 위끝 */
const cropTop = (m: MeasureRef) => {
  const [, by0, , by1] = m.system.box;
  return Math.max(0, by0 - (by1 - by0) * 0.06);
};

/** 띠 전체의 기준. TAB 기준이 있는 단이 하나도 없으면 null(예전 방식으로 그린다) */
export function alignGeo(order: readonly MeasureRef[]): AlignGeo | null {
  const gaps: number[] = [];
  const ups: number[] = [];
  const seen = new Set<string>();
  for (const m of order) {
    const tab = m.system.tab;
    if (!tab || tab.g <= 0 || seen.has(m.system.id)) continue;
    seen.add(m.system.id);
    gaps.push(tab.g);
    ups.push(Math.min(ALIGN_UP_MAX, Math.max(0, (tab.b - cropTop(m)) / tab.g)));
  }
  if (!gaps.length) return null;
  return { gRef: median(gaps), up: Math.max(...ups) };
}

/** 이 마디를 기준 크기로 맞추는 배율. 기준이 없으면 1 */
export function alignScale(m: MeasureRef, geo: AlignGeo | null): number {
  const tab = m.system.tab;
  if (!geo || !tab || tab.g <= 0) return 1;
  return Math.min(ALIGN_SCALE_MAX, Math.max(ALIGN_SCALE_MIN, geo.gRef / tab.g));
}

/** 정렬해 그릴 크롭. TAB 기준이 없는 단은 null(예전 방식) */
export function alignedCrop(m: MeasureRef, geo: AlignGeo | null): AlignedCrop | null {
  const tab = m.system.tab;
  if (!geo || !tab || tab.g <= 0) return null;
  const [, , , by1] = m.system.box;
  const top = Math.max(cropTop(m), tab.b - geo.up * tab.g);
  const bottom = Math.min(by1, tab.b + ALIGN_BELOW * tab.g);
  if (!(bottom > top)) return null;
  return {
    x0: Math.max(0, m.measure.x0 - 0.004), x1: Math.min(1, m.measure.x1 + 0.004),
    y0: top, y1: bottom, b: tab.b, g: tab.g, scale: alignScale(m, geo), geo,
  };
}
