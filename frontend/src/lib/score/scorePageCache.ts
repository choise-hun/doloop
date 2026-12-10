// SC-4: 연습 화면용 쪽 캔버스 캐시. 같은 쪽 안의 마디 넘김은 다시 그리지 않고(0ms) 최근 3쪽만 들고 있다.
import type { DocumentSurface } from '../pdfDoc';
import { ALIGN_BELOW, type AlignedCrop } from './scoreAlign.mts';

/** 쪽 그림 가로 픽셀(마디 크롭을 선명하게 하려는 크기). 기기 배율과 상관없이 고정 */
export const PAGE_PX = 1800;
export const CACHE_PAGES = 3;

export class PageCache {
  private pages = new Map<number, HTMLCanvasElement>();
  private pending = new Map<number, Promise<HTMLCanvasElement>>();
  private life = new AbortController();
  private closed = false;

  constructor(readonly source: DocumentSurface, private readonly limit = CACHE_PAGES) {}

  /** 쪽 캔버스. 그리는 중인 같은 쪽 요청은 하나로 합친다 */
  get(page: number): Promise<HTMLCanvasElement> {
    const hit = this.pages.get(page);
    if (hit) { this.pages.delete(page); this.pages.set(page, hit); return Promise.resolve(hit); }
    const running = this.pending.get(page);
    if (running) return running;
    const job = (async () => {
      const surface = await this.source.getPage(page);
      const canvas = document.createElement('canvas');
      await surface.render(canvas, PAGE_PX / (window.devicePixelRatio || 1), this.life.signal);
      if (this.closed) throw new DOMException('Cache closed', 'AbortError');
      this.pages.set(page, canvas);
      while (this.pages.size > this.limit) this.pages.delete(this.pages.keys().next().value as number);
      return canvas;
    })().finally(() => { this.pending.delete(page); });
    this.pending.set(page, job);
    return job;
  }

  /** 곧 볼 쪽을 미리 그려 둔다(실패는 조용히 넘긴다) */
  prefetch(page: number): void { void this.get(page).catch(() => undefined); }

  close(): void {
    this.closed = true;
    this.life.abort();
    this.pages.clear();
    this.pending.clear();
    try { this.source.close(); } catch { /* 이미 닫힘 */ }
  }
}

export interface CropBox { x0: number; y0: number; x1: number; y1: number }

/** 쪽 캔버스에서 0~1 좌표의 영역을 잘라 대상 캔버스에 그린다. 대상은 크롭 픽셀 크기로 맞춘다 */
export function drawCrop(source: HTMLCanvasElement, target: HTMLCanvasElement, box: CropBox): boolean {
  const w = source.width, h = source.height;
  if (!w || !h) return false;
  const sx = Math.max(0, Math.floor(box.x0 * w));
  const sy = Math.max(0, Math.floor(box.y0 * h));
  const sw = Math.max(1, Math.min(w - sx, Math.ceil((box.x1 - box.x0) * w)));
  const sh = Math.max(1, Math.min(h - sy, Math.ceil((box.y1 - box.y0) * h)));
  target.width = sw;
  target.height = sh;
  const context = target.getContext('2d');
  if (!context) return false;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, sw, sh);
  context.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return true;
}

/** 정렬 그리기(연습 띠): TAB 맨 아랫줄 높이와 줄 간격을 모든 마디에서 같게 맞춘다. 남는 곳은 흰 종이 */
export function drawAligned(source: HTMLCanvasElement, target: HTMLCanvasElement, crop: AlignedCrop): boolean {
  const W = source.width, H = source.height;
  if (!W || !H) return false;
  const { geo, scale } = crop;
  const sx = Math.max(0, Math.floor(crop.x0 * W));
  const sw = Math.max(1, Math.min(W - sx, Math.ceil((crop.x1 - crop.x0) * W)));
  const sy = Math.max(0, Math.floor(crop.y0 * H));
  const sh = Math.max(1, Math.min(H - sy, Math.ceil((crop.y1 - crop.y0) * H)));
  const baseline = geo.up * geo.gRef * H; // 그림 안에서 TAB 맨 아랫줄의 세로 위치
  const dw = Math.max(1, Math.ceil(sw * scale));
  const dh = Math.max(1, Math.ceil((geo.up + ALIGN_BELOW) * geo.gRef * H));
  target.width = dw;
  target.height = dh;
  const context = target.getContext('2d');
  if (!context) return false;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, dw, dh);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, sx, sy, sw, sh, 0, baseline - (crop.b * H - sy) * scale, sw * scale, sh * scale);
  return true;
}

/** 마디 크롭 영역: 가로는 마디, 세로는 그 단 상자에 약간의 여백 */
export function measureCrop(system: { box: [number, number, number, number] }, measure: { x0: number; x1: number }): CropBox {
  const [, by0, , by1] = system.box;
  const padY = (by1 - by0) * 0.06;
  return { x0: Math.max(0, measure.x0 - 0.004), x1: Math.min(1, measure.x1 + 0.004), y0: Math.max(0, by0 - padY), y1: Math.min(1, by1 + padY) };
}
