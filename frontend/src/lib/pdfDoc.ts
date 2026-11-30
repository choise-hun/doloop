import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

const PDF_ASSETS = '/pdf/';
const PIXEL_LIMIT = 16_000_000;

export interface PageSurface {
  width: number;
  height: number;
  render(canvas: HTMLCanvasElement, cssWidth: number, signal: AbortSignal): Promise<void>;
}

export interface DocumentSurface {
  pages: number;
  getPage(page: number): Promise<PageSurface>;
  close(): void;
}

function canvasScale(canvas: HTMLCanvasElement, width: number, height: number, cssWidth: number): number {
  const scale = Math.min(cssWidth * (window.devicePixelRatio || 1) / width, Math.sqrt(PIXEL_LIMIT / (width * height)));
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(height * scale));
  return scale;
}

export function clearPageCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

const aborted = () => new DOMException('Obsolete document selection', 'AbortError');

export async function openPdf(bytes: ArrayBuffer, signal: AbortSignal): Promise<DocumentSurface> {
  const { AnnotationMode, GlobalWorkerOptions, getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (signal.aborted) throw aborted();
  GlobalWorkerOptions.workerSrc = PDF_ASSETS + 'pdf.worker.min.mjs';
  const task = getDocument({
    data: new Uint8Array(bytes),
    cMapUrl: PDF_ASSETS + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: PDF_ASSETS + 'standard_fonts/',
    iccUrl: PDF_ASSETS + 'iccs/',
    wasmUrl: PDF_ASSETS + 'wasm/',
    useWasm: false,
    useWorkerFetch: true,
    // Keep font drawing on the canvas path. PDF.js 6 removed isEvalSupported.
    disableFontFace: true,
  });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    signal.removeEventListener('abort', close);
    void task.destroy().catch((error) => {
      if (!signal.aborted) console.warn('PDF worker cleanup failed', error);
    });
  };
  signal.addEventListener('abort', close, { once: true });
  let pdf: PDFDocumentProxy;
  try {
    pdf = await task.promise;
    if (signal.aborted) throw aborted();
  } catch (error) {
    close();
    throw error;
  }
  return {
    pages: pdf.numPages,
    close,
    async getPage(number) {
      const page = await pdf.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      return {
        width, height,
        async render(canvas, cssWidth, renderSignal) {
          if (closed || renderSignal.aborted) throw aborted();
          let active: RenderTask | undefined;
          const cancel = () => active?.cancel();
          renderSignal.addEventListener('abort', cancel, { once: true });
          try {
            const scale = canvasScale(canvas, width, height, cssWidth);
            active = page.render({
              canvas, viewport: page.getViewport({ scale }), annotationMode: AnnotationMode.DISABLE,
            });
            await active.promise;
          } finally {
            renderSignal.removeEventListener('abort', cancel);
            page.cleanup();
          }
        },
      };
    },
  };
}

export async function openImage(bytes: ArrayBuffer, mime: string, signal: AbortSignal): Promise<DocumentSurface> {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
  if (signal.aborted) {
    bitmap.close();
    throw aborted();
  }
  return {
    pages: 1,
    close: () => bitmap.close(),
    async getPage() {
      return {
        width: bitmap.width,
        height: bitmap.height,
        async render(canvas, cssWidth, renderSignal) {
          if (signal.aborted || renderSignal.aborted) throw aborted();
          canvasScale(canvas, bitmap.width, bitmap.height, cssWidth);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas unavailable');
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        },
      };
    },
  };
}
