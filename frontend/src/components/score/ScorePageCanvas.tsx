// SC-3: 마디 자르기 전체 화면의 쪽 그림 — 쪽 이미지 위에 단 상자·마디선·마디 번호를 얹고 고른 마디·마디선 끌기·단 그리기를 받는다.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import type { DocumentSurface } from '../../lib/pdfDoc';
import {
  MIN_MEASURE_W, measureOrder, type ReviewItem, type ScoreLayout, type ScorePage,
} from '../../lib/score/scoreLayout.mts';
import styles from './ScorePage.module.css';

export const WHY_KEY = {
  'narrow-merged': 'score.why.narrow', 'head-merged': 'score.why.head', 'no-staff': 'score.why.noStaff',
  'bar-unconfirmed': 'score.why.bar', user: 'score.why.user',
} as const;
export const whyText = (why: string): string => t(why in WHY_KEY ? WHY_KEY[why as keyof typeof WHY_KEY] : 'score.why.other');

export interface ScorePageCanvasProps {
  source: DocumentSurface;
  page: ScorePage;
  layout: ScoreLayout;
  review: ReviewItem[];
  /** 고른 마디(범위를 골랐으면 여러 개) */
  selectedIds?: ReadonlySet<string>;
  splitX?: number;
  drawMode: boolean;
  onSelect: (measureId: string, x: number, extend: boolean) => void;
  onClear: () => void;
  onMoveBar: (systemId: string, index: number, x: number) => void;
  onDraw: (box: [number, number, number, number]) => void;
}

const pct = (v: number) => `${(v * 100).toFixed(3)}%`;
/** CSP(style-src)가 인라인 style 속성을 막으므로 위치·크기는 CSS 변수로 CSSOM에 넣는다(`.system`·`.measure` 등이 var(--l)을 읽음) */
const geo = (v: { l?: string; t?: string; w?: string; h?: string }) => (el: HTMLElement | null) => {
  if (!el) return;
  if (v.l !== undefined) el.style.setProperty('--geo-l', v.l);
  if (v.t !== undefined) el.style.setProperty('--geo-t', v.t);
  if (v.w !== undefined) el.style.setProperty('--geo-w', v.w);
  if (v.h !== undefined) el.style.setProperty('--geo-h', v.h);
};

export function ScorePageCanvas(props: ScorePageCanvasProps): React.ReactElement {
  const { source, page, layout, review, selectedIds, splitX, drawMode, onSelect, onClear, onMoveBar, onDraw } = props;
  const paper = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState<number>();
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const [drag, setDrag] = useState<{ systemId: string; index: number; x: number }>();
  const [draw, setDraw] = useState<{ x0: number; y0: number; x1: number; y1: number }>();
  const numbers = useMemo(() => new Map(measureOrder(layout).map((m) => [m.measure.id, m.number])), [layout]);

  useLayoutEffect(() => {
    const el = paper.current;
    if (!el) return;
    const update = () => setWidth(Math.round(el.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 쪽 그림: 쪽·폭이 바뀌면 다시 그린다(이전 그리기는 취소)
  useEffect(() => {
    if (!width || !canvas.current) return;
    const controller = new AbortController();
    setFailed(false);
    void (async () => {
      try {
        const surface = await source.getPage(page.page);
        if (controller.signal.aborted) return;
        setRatio(surface.width / surface.height);
        await surface.render(canvas.current as HTMLCanvasElement, width, controller.signal);
      } catch (error) {
        if (!controller.signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [source, page.page, width]);

  const xOf = (event: { clientX: number }) => {
    const rect = (paper.current as HTMLDivElement).getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  };
  const yOf = (event: { clientY: number }) => {
    const rect = (paper.current as HTMLDivElement).getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  };

  const startBar = (event: React.PointerEvent<HTMLDivElement>, systemId: string, index: number) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ systemId, index, x: xOf(event) });
  };
  const moveBarTo = (event: React.PointerEvent<HTMLDivElement>) => {
    if (drag) setDrag({ ...drag, x: xOf(event) });
  };
  const endBar = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const done = { ...drag, x: xOf(event) };
    setDrag(undefined);
    onMoveBar(done.systemId, done.index, done.x);
  };
  const keyBar = (event: React.KeyboardEvent, systemId: string, index: number, at: number) => {
    const step = event.key === 'ArrowRight' ? 0.004 : event.key === 'ArrowLeft' ? -0.004 : 0;
    if (!step) return;
    event.preventDefault();
    onMoveBar(systemId, index, at + step);
  };

  const rectOf = (d: { x0: number; y0: number; x1: number; y1: number }) => ({
    left: Math.min(d.x0, d.x1), top: Math.min(d.y0, d.y1), width: Math.abs(d.x1 - d.x0), height: Math.abs(d.y1 - d.y0),
  });

  return (
    <div
      className={styles.paper}
      id="scorePaper"
      data-draw={drawMode || undefined}
      data-page={page.page}
      ref={(el) => { paper.current = el; if (el) el.style.setProperty('--geo-ratio', ratio ? String(ratio) : 'auto'); }}
      onPointerDown={(event) => {
        if (drawMode) { event.currentTarget.setPointerCapture(event.pointerId); setDraw({ x0: xOf(event), y0: yOf(event), x1: xOf(event), y1: yOf(event) }); }
      }}
      onPointerMove={(event) => { if (drawMode && draw) setDraw({ ...draw, x1: xOf(event), y1: yOf(event) }); }}
      onPointerUp={(event) => {
        if (!drawMode || !draw) return;
        const r = rectOf({ ...draw, x1: xOf(event), y1: yOf(event) });
        setDraw(undefined);
        onDraw([r.left, r.top, r.left + r.width, r.top + r.height]);
      }}
      onClick={(event) => { if (!drawMode && event.target === event.currentTarget) onClear(); }}
    >
      <canvas ref={canvas} className={styles.pageCanvas} aria-hidden="true" />
      {failed && <p role="alert" className={styles.pageError}>{t('score.page.failed')}</p>}
      {page.excluded && <p className={styles.excludedNote} role="status">{t('score.page.excluded')}</p>}
      {!page.excluded && page.systems.map((sys, sysIndex) => {
        const [bx0, by0, bx1, by1] = sys.box;
        const reasons = review.filter((r) => r.systemId === sys.id);
        const bw = bx1 - bx0;
        return (
          <div key={sys.id} className={styles.system} data-review={reasons.length ? 'true' : undefined}
            ref={geo({ l: pct(bx0), t: pct(by0), w: pct(bw), h: pct(by1 - by0) })}
            data-system={sys.id}>
            {reasons.length > 0 && <span className={styles.badge}
              data-layout-ignore="G1: 단 위에 붙는 살펴볼 곳 라벨" // i18n-keep: G1 레이아웃 무시 속성(SC-3)
            >
              {t('score.badge', { n: sysIndex + 1, why: reasons.map((r) => whyText(r.why)).join(', ') })}
            </span>}
            {sys.measures.map((m, i) => {
              const selected = !!selectedIds?.has(m.id);
              const skipped = !!m.skip;
              return (
                <button key={m.id} type="button" className={styles.measure} data-selected={selected || undefined}
                  data-skipped={skipped || undefined}
                  data-measure={m.id}
                  aria-pressed={selected}
                  aria-label={skipped ? t('score.measure.skippedAria') : t('score.measure.aria', { n: numbers.get(m.id) ?? 0 })}
                  ref={geo({ l: pct((m.x0 - bx0) / bw), w: pct((m.x1 - m.x0) / bw) })}
                  onClick={(event) => { event.stopPropagation(); onSelect(m.id, xOf(event), event.shiftKey); }}>
                  {!skipped && <span className={styles.num}>{numbers.get(m.id)}</span>}
                  {selected && !skipped && splitX !== undefined && splitX > m.x0 && splitX < m.x1 && (
                    <span className={styles.splitMark} ref={geo({ l: pct((splitX - m.x0) / (m.x1 - m.x0)) })} aria-hidden="true" />
                  )}
                </button>
              );
            })}
            {sys.measures.slice(0, -1).map((m, i) => {
              const at = drag && drag.systemId === sys.id && drag.index === i ? drag.x : m.x1;
              const lo = m.x0 + MIN_MEASURE_W, hi = sys.measures[i + 1].x1 - MIN_MEASURE_W;
              const shown = Math.min(hi, Math.max(lo, at));
              return (
                <div key={m.id + ':bar'} className={styles.barLine} role="separator" aria-orientation="vertical" tabIndex={0}
                  aria-label={t('score.bar.aria', { n: numbers.get(m.id) ?? 0 })}
                  ref={geo({ l: pct((shown - bx0) / bw) })}
                  onPointerDown={(event) => startBar(event, sys.id, i)}
                  onPointerMove={moveBarTo} onPointerUp={endBar}
                  onKeyDown={(event) => keyBar(event, sys.id, i, m.x1)}
                  onClick={(event) => event.stopPropagation()} />
              );
            })}
          </div>
        );
      })}
      {draw && <div className={styles.drawRect} ref={geo({ l: pct(rectOf(draw).left), t: pct(rectOf(draw).top), w: pct(rectOf(draw).width), h: pct(rectOf(draw).height) })} />}
    </div>
  );
}
