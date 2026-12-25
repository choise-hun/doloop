// SC-4: 바로 고치기 창(D7) — 연습 중 지금 마디가 있는 단 하나만 띄워 나누기·합치기·마디선 끌기·되돌리기·나중에 고치기를 한다.
// 고친 즉시 PUT /layout(낙관적 잠금 rev)으로 자동 저장한다. 닫기·완료는 저장이 끝난 뒤에 닫는다.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, type ScoreDto, type ScoreRelocatedDto } from '../../lib/apiClient';
import type { ApiClientError } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import {
  MIN_MEASURE_W, computeMoved, createHistory, findMeasure, markReview, measureOrder, mergeWithPrevious, moveBar,
  pushHistory, splitMeasure, undoHistory, type History, type MovedMeasure, type ScoreLayout,
} from '../../lib/score/scoreLayout.mts';
import { drawCrop, type PageCache } from '../../lib/score/scorePageCache';
import { IconButton } from '../common/IconButton';
import { Sheet } from '../common/Sheet';
import controls from '../common/controls.module.css';
import cardStyles from './ScoreCard.module.css';
import pageStyles from './ScorePage.module.css';
import styles from './ScoreQuickFixDialog.module.css';

export interface QuickFixResult {
  /** 창을 열 때의 layout(스낵바 되돌리기용) */
  before: ScoreLayout;
  /** 이 창에서 layout이 바뀌었는지 */
  changed: boolean;
  measureNumber: number;
  /** 나중에 고치기(표시만)로 닫았는지 */
  later: boolean;
}

export interface ScoreQuickFixDialogProps {
  score: ScoreDto;
  cache: PageCache;
  measureId: string;
  signal: AbortSignal;
  returnTo: string;
  onSaved: (score: ScoreDto, relocated: ScoreRelocatedDto) => void;
  onClose: (result: QuickFixResult) => void;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'conflict';

const pct = (v: number) => `${(v * 100).toFixed(3)}%`;
/** CSP(style-src)가 인라인 style 속성을 막으므로 위치·크기는 CSS 변수로 CSSOM에 넣는다 */
const geo = (v: { l?: string; t?: string; w?: string; h?: string }) => (el: HTMLElement | null) => {
  if (!el) return;
  if (v.l !== undefined) el.style.setProperty('--geo-l', v.l);
  if (v.t !== undefined) el.style.setProperty('--geo-t', v.t);
  if (v.w !== undefined) el.style.setProperty('--geo-w', v.w);
  if (v.h !== undefined) el.style.setProperty('--geo-h', v.h);
};

export function ScoreQuickFixDialog({ score, cache, measureId, signal, returnTo, onSaved, onClose }: ScoreQuickFixDialogProps): React.ReactElement {
  const navigate = useNavigate();
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const initial = useRef(score.layout as ScoreLayout).current;
  const [hist, setHist] = useState<History>(() => createHistory(initial));
  const histRef = useRef(hist);
  const [selected, setSelected] = useState<{ id: string; x?: number }>({ id: measureId });
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [snack, setSnack] = useState<string>();
  const [drag, setDrag] = useState<{ index: number; x: number }>();
  const [ready, setReady] = useState(false);
  const revRef = useRef(score.rev);
  const savedLayout = useRef<ScoreLayout>(initial);
  const dirty = useRef(false);
  const inflight = useRef<Promise<void>>();
  const closing = useRef(false);
  const alive = useRef(true);
  const failedSave = useRef(false);
  const layout = hist.present.layout;

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // 창은 Sheet가 연다(Esc·바깥 누름은 닫기와 같음). 닫히면 연 버튼으로 포커스가 돌아가는 건 부모가 맡는다
  useEffect(() => { first.current?.focus(); }, []);

  const startRef = useMemo(() => findMeasure(initial, measureId), [initial, measureId]);
  const ref = findMeasure(layout, selected.id) ?? findMeasure(layout, measureId) ?? measureOrder(layout)[0];
  const system = ref?.system;
  const box = system?.box;

  // 단 그림: 그 단 상자만 잘라 그린다
  useEffect(() => {
    if (!system || !ref || !canvas.current) return;
    let live = true;
    const target = canvas.current;
    void cache.get(ref.page.page).then((source) => {
      if (!live) return;
      const [x0, y0, x1, y1] = system.box;
      if (drawCrop(source, target, { x0, y0, x1, y1 })) setReady(true);
    }).catch(() => undefined);
    return () => { live = false; };
    // 단이 바뀔 때만(마디 나누기·합치기로 마디 목록이 바뀌어도 단 그림은 같다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, system?.id, ref?.page.page]);

  // 선택한 마디가 보이도록 가로로 맞춘다(좁은 폭: 단이 화면보다 넓다)
  useEffect(() => {
    if (!ready || !stage.current || !system || !ref) return;
    const [bx0, , bx1] = system.box;
    const center = ((ref.measure.x0 + ref.measure.x1) / 2 - bx0) / (bx1 - bx0);
    const el = stage.current;
    el.scrollLeft = Math.max(0, center * el.scrollWidth - el.clientWidth / 2);
    // 처음 열 때와 단이 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, system?.id]);

  // 단이 창보다 넓으면 좌우 끝 버튼으로도 넘긴다
  const [edge, setEdge] = useState({ left: false, right: false });
  const measureEdge = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const left = el.scrollLeft > 1, right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdge((v) => (v.left === left && v.right === right ? v : { left, right }));
  }, []);
  useEffect(() => {
    measureEdge();
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(measureEdge);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measureEdge, ready]);
  const scrollStage = (dir: -1 | 1) => stage.current?.scrollBy({ left: dir * stage.current.clientWidth * 0.8, behavior: 'smooth' });

  // ---- 저장(한 번에 하나씩, 낙관적 잠금 rev) ----
  const flush = useCallback((): Promise<void> => {
    if (inflight.current) return inflight.current;
    if (!dirty.current) return Promise.resolve();
    setSaveState('saving');
    const run = async () => {
      let outcome: SaveState = 'saved';
      try {
        while (dirty.current && alive.current && !signal.aborted) {
          const snapshot = histRef.current.present;
          const moved = computeMoved(savedLayout.current, snapshot.layout, snapshot.merges);
          dirty.current = false;
          try {
            const res = await apiClient.scores.putLayout(score.id, { rev: revRef.current, layout: snapshot.layout, moved }, signal);
            revRef.current = res.score.rev;
            savedLayout.current = snapshot.layout;
            if (alive.current) onSaved(res.score, res.relocated);
          } catch (error) { dirty.current = true; throw error; }
        }
      } catch (error) {
        outcome = (error as ApiClientError)?.status === 409 ? 'conflict' : 'failed';
      }
      failedSave.current = outcome !== 'saved';
      if (alive.current) setSaveState(outcome);
    };
    inflight.current = run().finally(() => { inflight.current = undefined; });
    return inflight.current;
  }, [score.id, signal, onSaved]);

  const commit = useCallback((next: History) => {
    if (next === histRef.current) return;
    histRef.current = next;
    dirty.current = true;
    setHist(next);
    void flush();
  }, [flush]);
  const edit = useCallback((next: ScoreLayout | null, merged?: MovedMeasure): boolean => {
    if (!next) return false;
    commit(pushHistory(histRef.current, next, merged));
    return true;
  }, [commit]);
  const undo = useCallback(() => { commit(undoHistory(histRef.current)); }, [commit]);

  // ---- 연산 ----
  const doSplit = () => {
    if (!ref) return;
    const m = ref.measure;
    const at = selected.x !== undefined && selected.x > m.x0 && selected.x < m.x1 ? selected.x : (m.x0 + m.x1) / 2;
    const done = splitMeasure(layout, m.id, at);
    if (!done) { setSnack(t('score.snack.tooNarrow')); return; }
    edit(done.layout);
    setSelected({ id: m.id });
  };
  const doMerge = () => {
    if (!ref) return;
    const done = mergeWithPrevious(layout, ref.measure.id);
    if (!done) return;
    edit(done.layout, done.moved);
    setSelected({ id: done.moved.to });
  };
  const doMoveBar = (index: number, x: number) => { if (system) edit(moveBar(layout, system.id, index, x)); };

  const finish = async (later: boolean) => {
    if (closing.current) return;
    closing.current = true;
    try {
      if (later && ref) {
        const marked = markReview(histRef.current.present.layout, ref.measure.id);
        if (marked && marked !== histRef.current.present.layout) {
          histRef.current = pushHistory(histRef.current, marked);
          dirty.current = true;
        }
      }
      await flush();
      while (dirty.current && !failedSave.current && alive.current && !signal.aborted) await flush();
      if (failedSave.current || !alive.current || signal.aborted) return;
      onClose({
        before: initial,
        changed: JSON.stringify(histRef.current.present.layout.pages) !== JSON.stringify(initial.pages) || histRef.current.present.layout.review.length !== initial.review.length,
        measureNumber: findMeasure(histRef.current.present.layout, ref?.measure.id ?? measureId)?.number ?? startRef?.number ?? 0,
        later,
      });
    } finally { closing.current = false; }
  };

  // 6초 뒤 사라지는 안내
  useEffect(() => {
    if (!snack) return;
    const id = window.setTimeout(() => setSnack(undefined), 5000);
    return () => window.clearTimeout(id);
  }, [snack]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) { event.preventDefault(); undo(); }
  };

  const xOf = (event: { clientX: number }) => {
    const rect = (stage.current?.querySelector('[data-sys]') as HTMLElement).getBoundingClientRect();
    const [bx0, , bx1] = (box as [number, number, number, number]);
    return bx0 + Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) * (bx1 - bx0);
  };
  const numbers = useMemo(() => new Map(measureOrder(layout).map((m) => [m.measure.id, m.number])), [layout]);

  const saveText = saveState === 'saving' ? t('score.save.saving') : saveState === 'saved' ? t('score.save.saved')
    : saveState === 'failed' ? t('score.save.failed') : saveState === 'conflict' ? t('score.save.conflict') : '';
  const isFirst = ref ? ref.index === 0 : true;
  const full = '/score.html?id=' + encodeURIComponent(score.id) + '&m=' + encodeURIComponent(ref?.measure.id ?? measureId) + '&return=' + encodeURIComponent(returnTo);

  const flagged = Boolean(ref && layout.review.some((v) => v.src === 'user' && v.measureId === ref.measure.id));

  return <div className={styles.keys} onKeyDown={onKeyDown}>
    <Sheet id="scoreFixDialog" title={t('score.fix.title', { n: ref?.number ?? 0 })} closeLabel={t('score.fix.close')} onClose={() => void finish(false)}
      notice={<div className={styles.state}>
        <p role="status">{saveText || t('score.fix.sub')}</p>
        {saveState === 'failed' && <button type="button" className={cardStyles.textBtn} onClick={() => void flush()}>{t('score.save.retry')}</button>}
        {saveState === 'conflict' && <button type="button" className={cardStyles.textBtn} onClick={() => window.location.reload()}>{t('score.save.reload')}</button>}
      </div>}
      footer={<button type="button" className={controls.primary} id="scoreFixDone" data-primary-cta="true" onClick={() => void finish(false)}>{t('score.fix.done')}</button>}>
      <div className={styles.stageWrap}>
        {edge.left && <IconButton icon="prev" size={44} label={t('score.fix.scrollPrev')} className={`${styles.edge} ${styles.edgeLeft}`} onClick={() => scrollStage(-1)} />}
        <div className={styles.stage} ref={stage} onScroll={measureEdge}>
          {system && box && <div className={styles.sys} data-sys={system.id} id="scoreFixSystem"
            data-layout-ignore="G1: 좁은 폭에서 가로로 밀어 보는 단 그림" // i18n-keep: G1 레이아웃 무시 속성(SC-4)
          >
            <canvas ref={canvas} className={styles.crop} aria-hidden="true" />
            <div className={pageStyles.system} ref={geo({ l: '0%', t: '0%', w: '100%', h: '100%' })}>
              {system.measures.map((m) => {
                const bw = box[2] - box[0];
                const selectedNow = m.id === ref?.measure.id;
                // 뺀 구간은 고를 수 없다(이 창은 연습하는 마디만 고친다. 되살리기는 전체 화면에서)
                return <button key={m.id} type="button" className={pageStyles.measure} data-measure={m.id} data-selected={selectedNow || undefined}
                  data-skipped={m.skip || undefined} disabled={!!m.skip}
                  aria-pressed={selectedNow} aria-label={m.skip ? t('score.measure.skippedAria') : t('score.measure.aria', { n: numbers.get(m.id) ?? 0 })}
                  ref={geo({ l: pct((m.x0 - box[0]) / bw), w: pct((m.x1 - m.x0) / bw) })}
                  onClick={(event) => setSelected({ id: m.id, x: xOf(event) })}>
                  {!m.skip && <span className={pageStyles.num}>{numbers.get(m.id)}</span>}
                  {selectedNow && selected.x !== undefined && selected.x > m.x0 && selected.x < m.x1 && (
                    <span className={pageStyles.splitMark} ref={geo({ l: pct((selected.x - m.x0) / (m.x1 - m.x0)) })} aria-hidden="true" />
                  )}
                </button>;
              })}
              {system.measures.slice(0, -1).map((m, i) => {
                const bw = box[2] - box[0];
                const at = drag && drag.index === i ? drag.x : m.x1;
                const lo = m.x0 + MIN_MEASURE_W, hi = system.measures[i + 1].x1 - MIN_MEASURE_W;
                const shown = Math.min(hi, Math.max(lo, at));
                return <div key={m.id + ':bar'} className={pageStyles.barLine} role="separator" aria-orientation="vertical" tabIndex={0}
                  aria-label={t('score.bar.aria', { n: numbers.get(m.id) ?? 0 })}
                  ref={geo({ l: pct((shown - box[0]) / bw) })}
                  onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); setDrag({ index: i, x: xOf(event) }); }}
                  onPointerMove={(event) => { if (drag) setDrag({ index: i, x: xOf(event) }); }}
                  onPointerUp={(event) => { if (!drag) return; const done = xOf(event); setDrag(undefined); doMoveBar(i, done); }}
                  onKeyDown={(event) => {
                    const step = event.key === 'ArrowRight' ? 0.004 : event.key === 'ArrowLeft' ? -0.004 : 0;
                    if (!step) return;
                    event.preventDefault();
                    doMoveBar(i, m.x1 + step);
                  }}
                  onClick={(event) => event.stopPropagation()} />;
              })}
            </div>
          </div>}
        </div>
        {edge.right && <IconButton icon="disclosure" size={44} label={t('score.fix.scrollNext')} className={`${styles.edge} ${styles.edgeRight}`} onClick={() => scrollStage(1)} />}
      </div>
      <div className={styles.tools} role="toolbar" aria-label={t('score.sel.aria')}>
        <button type="button" ref={first} className={controls.ghost} id="scoreFixSplit" onClick={doSplit}>{t('score.sel.split')}</button>
        <button type="button" className={controls.ghost} id="scoreFixMerge" disabled={isFirst} onClick={doMerge}>{t('score.sel.merge')}</button>
        <button type="button" className={controls.ghost} id="scoreFixUndo" disabled={hist.past.length === 0} onClick={undo}>{t('score.undo')}</button>
      </div>
      {snack && <p role="status" className={styles.snack}>{snack}</p>}
      <button type="button" className={cardStyles.sheetRow} id="scoreFixLater" onClick={() => void finish(true)}>
        <span>{t('score.fix.later')}</span>{flagged && <small>{t('score.fix.flagged')}</small>}</button>
      <Link className={cardStyles.sheetRow} to={full} id="scoreFixFull"
        onClick={(event) => { event.preventDefault(); void (async () => { await flush(); if (!failedSave.current) navigate(full); })(); }}>
        <span>{t('score.fix.full')}</span><small>{t('score.fix.fullScreen')}</small></Link>
    </Sheet>
  </div>;
}
