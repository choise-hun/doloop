// SC-3: 악보 파일(PDF·이미지) → 쪽마다 캔버스로 그려 Web Worker에서 마디를 찾고 layout을 만든다.
// 자르기는 브라우저에서만 한다(서버는 결과만 저장, 진행 파일 SC-2 결정). 쪽 폭은 약 1,700px로 맞춰 그린다(SC-0 §3).
import { openImage, openPdf, type DocumentSurface } from '../pdfDoc';
import { layoutFromDetections, type PageDetection, type ScoreLayout } from './scoreLayout.mts';
import type { DetectReply, DetectRequest } from './scoreDetect.worker';

const TARGET_WIDTH = 1700;

export class ScoreCutError extends Error {
  constructor(readonly kind: 'open' | 'detect', message?: string) { super(message ?? kind); }
}

/** 캔버스 그림 → 회색조(투명한 곳은 흰 종이로 본다) */
export function canvasToGray(canvas: HTMLCanvasElement): { width: number; height: number; gray: Uint8Array } {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new ScoreCutError('detect', 'canvas');
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const a = data[p + 3] / 255;
    const g = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
    gray[i] = a >= 1 ? g : g * a + 255 * (1 - a);
  }
  return { width, height, gray };
}

/** 쪽 하나를 약 1,700px 폭으로 그려 회색조로 바꾼다 */
export async function renderPageGray(source: DocumentSurface, page: number, signal: AbortSignal): Promise<{ width: number; height: number; gray: Uint8Array }> {
  const surface = await source.getPage(page);
  const canvas = document.createElement('canvas');
  await surface.render(canvas, TARGET_WIDTH / (window.devicePixelRatio || 1), signal);
  const out = canvasToGray(canvas);
  canvas.width = 0; canvas.height = 0;
  return out;
}

export async function openScoreSource(bytes: ArrayBuffer, mime: string, signal: AbortSignal): Promise<DocumentSurface> {
  try {
    return mime === 'application/pdf' ? await openPdf(bytes, signal) : await openImage(bytes, mime, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ScoreCutError('open');
  }
}

export interface Detector { detect(width: number, height: number, gray: Uint8Array): Promise<PageDetection['result']>; close(): void }

export function createDetector(): Detector {
  const worker = new Worker(new URL('./scoreDetect.worker.ts', import.meta.url), { type: 'module' });
  let seq = 0;
  const pending = new Map<number, { resolve: (v: PageDetection['result']) => void; reject: (e: Error) => void }>();
  worker.onmessage = (event: MessageEvent<DetectReply>) => {
    const reply = event.data;
    const job = pending.get(reply.id);
    if (!job) return;
    pending.delete(reply.id);
    if ('error' in reply) job.reject(new ScoreCutError('detect', reply.error));
    else job.resolve(reply.result);
  };
  worker.onerror = () => {
    for (const job of pending.values()) job.reject(new ScoreCutError('detect', 'worker'));
    pending.clear();
  };
  return {
    detect(width, height, gray) {
      const id = ++seq;
      const request: DetectRequest = { id, width, height, gray };
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage(request, [gray.buffer]);
      });
    },
    close() {
      worker.terminate();
      for (const job of pending.values()) job.reject(new DOMException('Detector closed', 'AbortError'));
      pending.clear();
    },
  };
}

export interface CutHandle { layout: ScoreLayout; source: DocumentSurface }

/** 악보 전체를 자른다. onProgress(done, total)는 쪽 단위. 취소하면 AbortError */
export async function cutScore(
  source: DocumentSurface,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<ScoreLayout> {
  const detector = createDetector();
  const closeOnAbort = () => detector.close();
  signal.addEventListener('abort', closeOnAbort, { once: true });
  try {
    const pages: PageDetection[] = [];
    onProgress(0, source.pages);
    for (let n = 1; n <= source.pages; n++) {
      signal.throwIfAborted();
      const img = await renderPageGray(source, n, signal);
      const result = await detector.detect(img.width, img.height, img.gray);
      signal.throwIfAborted();
      pages.push({ width: img.width, height: img.height, result });
      onProgress(n, source.pages);
    }
    return layoutFromDetections(pages);
  } finally {
    signal.removeEventListener('abort', closeOnAbort);
    detector.close();
  }
}

/** 한 쪽만 다시 자른 검출 결과(`⋯` > 이 쪽 자동으로 다시 자르기) */
export async function detectOnePage(source: DocumentSurface, page: number, signal: AbortSignal): Promise<PageDetection> {
  const detector = createDetector();
  const closeOnAbort = () => detector.close();
  signal.addEventListener('abort', closeOnAbort, { once: true });
  try {
    const img = await renderPageGray(source, page, signal);
    const result = await detector.detect(img.width, img.height, img.gray);
    return { width: img.width, height: img.height, result };
  } finally {
    signal.removeEventListener('abort', closeOnAbort);
    detector.close();
  }
}

/** 서명 주소에서 악보 원본을 내려받는다(서버 A4) */
export async function fetchScoreBytes(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal });
  if (!response.ok) throw new ScoreCutError('open', 'download ' + response.status);
  return await response.arrayBuffer();
}
