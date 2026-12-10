// SC-3: 마디 자르기 전체 화면(`score.html?id=<악보>&return=<돌아갈 주소>&m=<마디ID>`) — 화면 계약 §1.3.
// 훑어보기·고치기(나누기·합치기·선 끌기·되돌리기)·살펴볼 곳 처리·박자·템포. 고치는 즉시 자동 저장한다(낙관적 잠금 rev).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { IconButton, NavIcon } from '../components/common/IconButton';
import { ScorePageCanvas, whyText } from '../components/score/ScorePageCanvas';
import { ScorePageRail } from '../components/score/ScorePageRail';
import { ScoreTempoPanel } from '../components/score/ScoreTempoPanel';
import { apiClient, type ScoreDto } from '../lib/apiClient';
import { auth, useAuth, type ApiClientError } from '../lib/auth';
import { t } from '../lib/i18n.mts';
import type { DocumentSurface } from '../lib/pdfDoc';
import { cutScore, detectOnePage, fetchScoreBytes, openScoreSource } from '../lib/score/scoreCut';
import {
  DEFAULT_TEMPO, activeReview, addSystem, computeMoved, createHistory, dismissReview, findMeasure, findMeasureAny, findSystem, measureCount,
  measureIdsBetween, mergeWithPrevious, moveBar, pushHistory, redoHistory, replacePage, setMeasuresSkipped, setPageExcluded, splitMeasure, undoHistory,
  type History, type MovedMeasure, type ReviewItem, type ScoreLayout, type ScoreTempo,
} from '../lib/score/scoreLayout.mts';
import styles from '../components/score/ScorePage.module.css';

type SaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'conflict';
type Tab = 'cut' | 'tempo';

/** 같은 출처의 상대 주소만 돌아갈 곳으로 쓴다(`//`·외부 주소 거부) */
export function safeReturn(value: string | null, fallback: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}

export function ScorePage(): React.ReactElement {
  const authState = useAuth();
  const uid = authState.user?.id;
  return <AppShell activeNav="play">
    {uid
      ? <Editor key={uid + ':' + auth.getSessionGeneration()} uid={uid} />
      : <p role="status">{t('score.signedOut')} <a href="/settings.html#account">{t('score.signIn')}</a></p>}
  </AppShell>;
}

function Editor({ uid }: { uid: string }): React.ReactElement {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const scoreId = params.get('id');
  const generation = useRef(auth.getSessionGeneration()).current;
  const live = () => auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
  const returnTo = safeReturn(params.get('return'), '/practice.html?view=score&score=' + encodeURIComponent(scoreId ?? ''));

  const [score, setScore] = useState<ScoreDto>();
  const [source, setSource] = useState<DocumentSurface>();
  const [loadError, setLoadError] = useState<'missing' | 'open' | 'failed'>();
  const [cutting, setCutting] = useState<{ done: number; total: number }>();
  const [hist, setHist] = useState<History>();
  const [tempo, setTempo] = useState<ScoreTempo>(DEFAULT_TEMPO);
  const [tempoKey, setTempoKey] = useState(0);
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'tempo' ? 'tempo' : 'cut');
  const [pageNo, setPageNo] = useState(1);
  const [selected, setSelected] = useState<{ id: string; x?: number; to?: string }>();
  const [drawMode, setDrawMode] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [snack, setSnack] = useState<string>();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState<string>();
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const histRef = useRef<History>();
  const tempoRef = useRef<ScoreTempo>(DEFAULT_TEMPO);
  const revRef = useRef(0);
  const saved = useRef<ScoreLayout>();
  const loadedCount = useRef(0);
  const relocatedAnchors = useRef(0);
  const dirty = useRef({ layout: false, tempo: false });
  const inflight = useRef<Promise<void>>();
  const recut = useRef<AbortController>();
  const leaving = useRef(false);
  const timer = useRef<number>();
  const lastSaveState = useRef<SaveState>('idle');

  const layout = hist?.present.layout;

  // ---- 불러오기: 악보 → 원본 내려받기 → (자르기 결과가 없으면) 지금 자르기 ----
  useEffect(() => {
    if (!scoreId) { setLoadError('missing'); return; }
    const controller = new AbortController();
    const life = new AbortController();
    const { signal } = controller;
    setBusy(false);
    const current = () => !signal.aborted && live();
    void (async () => {
      let sc: ScoreDto | null;
      try { sc = await apiClient.scores.get(scoreId, signal); }
      catch (error) { if (current()) setLoadError((error as ApiClientError)?.status === 404 ? 'missing' : 'failed'); return; }
      if (!current()) return;
      if (!sc) { setLoadError('missing'); return; }
      let src: DocumentSurface;
      try {
        const { url } = await apiClient.scores.getUrl(scoreId, signal);
        src = await openScoreSource(await fetchScoreBytes(url, signal), sc.mime, life.signal);
      } catch { if (current()) setLoadError('open'); return; }
      if (!current()) return;
      try {
        if (!sc.layout) {
          setCutting({ done: 0, total: src.pages });
          const cut = await cutScore(src, signal, (done, total) => { if (current()) setCutting({ done, total }); });
          sc = (await apiClient.scores.putLayout(scoreId, { rev: sc.rev, layout: cut, status: 'ready' }, signal)).score;
        }
      } catch { if (current()) setLoadError('failed'); return; }
      if (!current() || !sc.layout) return;
      const first = sc.layout;
      histRef.current = createHistory(first);
      saved.current = first;
      revRef.current = sc.rev;
      loadedCount.current = measureCount(first);
      tempoRef.current = sc.tempo ?? DEFAULT_TEMPO;
      setTempo(tempoRef.current);
      setHist(histRef.current);
      setScore(sc);
      setSource(src);
      setCutting(undefined);
      const wanted = params.get('m');
      const ref = wanted ? findMeasure(first, wanted) : undefined;
      const firstReview = activeReview(first)[0];
      const reviewPage = firstReview ? findSystem(first, firstReview.systemId)?.page.page : undefined;
      setPageNo(ref?.page.page ?? reviewPage ?? first.pages.find((p) => p.systems.length)?.page ?? 1);
      if (ref) setSelected({ id: ref.measure.id });
    })();
    return () => {
      controller.abort();
      life.abort();
      recut.current?.abort();
      recut.current = undefined;
      window.clearTimeout(timer.current);
    };
    // 주소의 id가 바뀔 때만 다시 읽는다(m·tab은 첫 진입에만 쓴다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoreId, generation]);

  // ---- 자동 저장(한 번에 하나씩, 낙관적 잠금 rev) ----
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (inflight.current) return inflight.current;
    if (!scoreId || !histRef.current || (!dirty.current.layout && !dirty.current.tempo)) return;
    setSaveState('saving'); lastSaveState.current = 'saving';
    const save = async () => {
      let outcome: SaveState = 'saved';
      try {
        do {
          if (dirty.current.layout) {
            const snapshot = histRef.current?.present;
            if (!snapshot) break;
            const moved = computeMoved(saved.current as ScoreLayout, snapshot.layout, snapshot.merges);
            dirty.current.layout = false;
            try {
              const res = await apiClient.scores.putLayout(scoreId, { rev: revRef.current, layout: snapshot.layout, moved });
              revRef.current = res.score.rev;
              saved.current = snapshot.layout;
              relocatedAnchors.current += res.relocated?.anchorsMoved ?? 0;
              // 서버가 마디 이동에 맞춰 정리한 템포 변경점을 받는다(사용자가 템포를 고치는 중이 아닐 때)
              if (!dirty.current.tempo && JSON.stringify(res.score.tempo) !== JSON.stringify(tempoRef.current)) {
                tempoRef.current = res.score.tempo;
                if (live()) { setTempo(res.score.tempo); setTempoKey((k) => k + 1); }
              }
            } catch (error) { dirty.current.layout = true; throw error; }
          }
          if (dirty.current.tempo) {
            dirty.current.tempo = false;
            try {
              const next = await apiClient.scores.putTempo(scoreId, { rev: revRef.current, tempo: tempoRef.current });
              revRef.current = next.rev;
            } catch (error) { dirty.current.tempo = true; throw error; }
          }
        } while (dirty.current.layout || dirty.current.tempo);
      } catch (error) {
        const e = error as ApiClientError;
        outcome = e?.status === 409 ? 'conflict' : 'failed';
      }
      lastSaveState.current = outcome;
      if (live()) setSaveState(outcome);
    };
    inflight.current = save().finally(() => { inflight.current = undefined; });
    return inflight.current;
  }, [scoreId]);
  const schedule = useCallback(() => {
    window.clearTimeout(timer.current);
    setSaveState('saving'); lastSaveState.current = 'saving';
    if (!inflight.current) timer.current = window.setTimeout(() => void flush(), 500);
  }, [flush]);

  const commit = useCallback((next: History) => {
    if (next === histRef.current) return;
    histRef.current = next;
    dirty.current.layout = true;
    setHist(next);
    schedule();
  }, [schedule]);
  const edit = useCallback((next: ScoreLayout | null, merged?: MovedMeasure) => {
    if (!next || !histRef.current) return false;
    commit(pushHistory(histRef.current, next, merged));
    return true;
  }, [commit]);
  const undo = useCallback(() => { if (histRef.current) commit(undoHistory(histRef.current)); }, [commit]);
  const redo = useCallback(() => { if (histRef.current) commit(redoHistory(histRef.current)); }, [commit]);

  const changeTempo = useCallback((next: ScoreTempo) => {
    tempoRef.current = next;
    setTempo(next);
    dirty.current.tempo = true;
    schedule();
  }, [schedule]);

  // 되돌리기 안내(스낵바): 6초 뒤 사라진다
  useEffect(() => {
    if (!snack) return;
    const id = window.setTimeout(() => setSnack(undefined), 6000);
    return () => window.clearTimeout(id);
  }, [snack]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      else if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      else if (event.key === 'Escape') { setSelected(undefined); setDrawMode(false); setMenu(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menu]);

  // 대기 중이거나 완료되지 않은 저장이 있으면 브라우저 종료 확인을 띄운다.
  useEffect(() => {
    const onUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current.layout || dirty.current.tempo || inflight.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const review = useMemo(() => (layout ? activeReview(layout) : []), [layout]);
  const page = layout?.pages.find((p) => p.page === pageNo);
  const pageSystemIds = useMemo(() => new Set(page?.systems.map((s) => s.id) ?? []), [page]);
  const pageReview = review.filter((r) => pageSystemIds.has(r.systemId));
  const selectedRef = layout && selected ? findMeasureAny(layout, selected.id) : undefined;
  // 고른 마디(Shift+누름으로 끝 마디까지 이으면 그 사이 전부, 뺀 구간 포함)
  const selectedIds = useMemo(
    () => new Set(layout && selected ? (selected.to ? measureIdsBetween(layout, selected.id, selected.to) : [selected.id]) : []),
    [layout, selected],
  );
  const allSkipped = !!layout && selectedIds.size > 0 && [...selectedIds].every((id) => findMeasureAny(layout, id)?.skipped);
  const count = layout ? measureCount(layout) : 0;

  // ---- 연산 ----
  const onSelect = (measureId: string, x: number, extend: boolean) => {
    setSelected((cur) => (extend && cur ? { id: cur.id, to: measureId } : { id: measureId, x }));
  };
  const doSkip = () => {
    if (!layout || selectedIds.size === 0) return;
    const skip = !allSkipped;
    const next = setMeasuresSkipped(layout, [...selectedIds], skip);
    if (!next) { setSnack(t('score.snack.skipLast')); return; }
    edit(next);
    setSnack(t(skip ? 'score.snack.skipped' : 'score.snack.unskipped'));
  };
  const doSplit = () => {
    if (!layout || !selectedRef || selectedRef.skipped || selected?.to) return;
    const m = selectedRef.measure;
    const at = selected?.x !== undefined && selected.x > m.x0 && selected.x < m.x1 ? selected.x : (m.x0 + m.x1) / 2;
    const done = splitMeasure(layout, m.id, at);
    if (!done) { setSnack(t('score.snack.tooNarrow')); return; }
    edit(done.layout);
    setSelected({ id: m.id });
  };
  const doMerge = () => {
    if (!layout || !selectedRef || selectedRef.skipped || selected?.to) return;
    const done = mergeWithPrevious(layout, selectedRef.measure.id);
    if (!done) return;
    edit(done.layout, done.moved);
    setSelected({ id: done.moved.to });
  };
  const doMoveBar = (systemId: string, index: number, x: number) => { if (layout) edit(moveBar(layout, systemId, index, x)); };
  const doDraw = (box: [number, number, number, number]) => {
    setDrawMode(false);
    if (!layout) return;
    const done = addSystem(layout, pageNo, box);
    if (!done) { setSnack(t('score.snack.drawTooSmall')); return; }
    edit(done.layout);
    setSnack(t('score.snack.systemAdded'));
  };
  const doDismiss = (item: ReviewItem) => { if (layout && edit(dismissReview(layout, item))) setSnack(t('score.snack.dismissed')); };
  const doExclude = () => {
    if (!layout || !page) return;
    edit(setPageExcluded(layout, page.page, !page.excluded));
    setSnack(page.excluded ? t('score.snack.included') : t('score.snack.excluded'));
    setMenu(false);
  };
  const doRecut = async () => {
    if (!layout || !source || recut.current) return;
    setMenu(false); setBusy(true);
    const targetPage = pageNo;
    const controller = new AbortController();
    recut.current = controller;
    const current = () => !controller.signal.aborted && live();
    try {
      const detection = await detectOnePage(source, targetPage, controller.signal);
      const latest = histRef.current?.present.layout;
      if (!current() || !latest) return;
      const next = replacePage(latest, targetPage, detection);
      edit(next);
      setSelected((selection) => selection && findMeasureAny(next, selection.id) ? { id: selection.id } : undefined);
      setSnack(t('score.snack.recut'));
    } catch { if (current()) setSnack(t('score.fail.detect')); }
    finally {
      if (current()) {
        recut.current = undefined;
        setBusy(false);
      }
    }
  };
  const nextReview = () => {
    if (!layout || !review.length) return;
    // 지금 쪽 안의 다음 → 뒤 쪽 → 처음으로 돌아 한 바퀴
    const order = layout.pages.flatMap((p) => p.systems.map((s) => ({ page: p.page, id: s.id })));
    const idx = (r: ReviewItem) => order.findIndex((o) => o.id === r.systemId);
    const here = selectedRef ? order.findIndex((o) => o.id === selectedRef.system.id) : -1;
    const sorted = [...review].sort((a, b) => idx(a) - idx(b));
    const next = sorted.find((r) => idx(r) > here) ?? sorted[0];
    const found = findSystem(layout, next.systemId);
    if (!found) return;
    setPageNo(found.page.page);
    setSelected(next.measureId ? { id: next.measureId } : { id: found.system.measures[0].id });
  };

  const leave = async () => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      if (lastSaveState.current !== 'conflict') await flush();
      if (!live()) return;
      if ((dirty.current.layout || dirty.current.tempo) && !window.confirm(t('score.leave.unsaved'))) return;
      const latest = histRef.current?.present.layout;
      if (scoreId && latest) {
        const after = measureCount(latest);
        if (after !== loadedCount.current || relocatedAnchors.current > 0) {
          try {
            window.sessionStorage.setItem('ulp:score-change:' + scoreId, JSON.stringify({ before: loadedCount.current, after, anchors: relocatedAnchors.current }));
          } catch { /* 사생활 모드: 요약만 못 보인다 */ }
        }
      }
      navigate(returnTo);
    } finally {
      leaving.current = false;
    }
  };

  const rename = async (event: React.FormEvent) => {
    event.preventDefault();
    const title = (renaming ?? '').trim();
    if (!title || !scoreId) { setRenaming(undefined); return; }
    try {
      const next = await apiClient.scores.rename(scoreId, title);
      if (next && live()) setScore((s) => (s ? { ...s, title: next.title } : s));
    } catch { if (live()) setSnack(t('score.fail.save')); }
    setRenaming(undefined);
  };
  const switchTab = (next: Tab) => {
    setTab(next);
    const q = new URLSearchParams(params);
    if (next === 'tempo') q.set('tab', 'tempo'); else q.delete('tab');
    setParams(q, { replace: true });
  };

  // ---- 화면 ----
  if (loadError) {
    return <p role="alert" id="scoreLoadError">{t(loadError === 'missing' ? 'score.fail.notFound' : loadError === 'open' ? 'score.fail.open' : 'score.fail.detect')}{' '}
      <Link to={returnTo}>{t('score.leave.back')}</Link></p>;
  }
  if (cutting && !layout) {
    return <p role="status" id="scoreProgress">{t('score.phase.cutting', { done: cutting.done, total: cutting.total })}</p>;
  }
  if (!score || !layout || !source) return <p role="status">{t('score.loading')}</p>;

  const saveText = saveState === 'saving' ? t('score.save.saving') : saveState === 'saved' ? t('score.save.saved')
    : saveState === 'failed' ? t('score.save.failed') : saveState === 'conflict' ? t('score.save.conflict') : '';
  const first = selectedRef ? selectedRef.index === 0 : true;

  return <section className={styles.editor} id="scoreEditor">
    <header className={styles.bar} id="scoreBar">
      <button type="button" id="scoreBackBtn" className={styles.backIcon} data-align-group="scoreBar:center-y"
        aria-label={t('score.leave.aria')} title={t('score.leave.aria')} onClick={() => void leave()}>
        <NavIcon icon="prev" />
      </button>
      <h1 className={styles.title} data-align-group="scoreBar:center-y" title={score.title}>{score.title}</h1>
      <span className={styles.saveState} role="status" id="scoreSaveState" data-state={saveState} data-align-group="scoreBar:center-y">
        {saveText}
        {saveState === 'failed' && <button type="button" className={styles.textBtn} onClick={() => void flush()}>{t('score.save.retry')}</button>}
        {saveState === 'conflict' && <button type="button" className={styles.textBtn} onClick={() => window.location.reload()}>{t('score.save.reload')}</button>}
      </span>
      <IconButton icon="undo" label={t('score.undo')} disabled={!hist || hist.past.length === 0} onClick={undo} data-align-group="scoreBar:center-y" id="scoreUndo" />
      <IconButton icon="redo" label={t('score.redo')} disabled={!hist || hist.future.length === 0} onClick={redo} data-align-group="scoreBar:center-y" id="scoreRedo" />
      <div className={styles.menuWrap} ref={menuRef}>
        <IconButton icon="more" label={t('score.menu.aria')} aria-expanded={menu} aria-haspopup="menu" data-align-group="scoreBar:center-y"
          onClick={() => setMenu((v) => !v)} id="scoreMenuBtn" />
        {menu && <div className={styles.menu} role="menu">
          <button type="button" role="menuitem" disabled={busy || tab !== 'cut'} onClick={() => void doRecut()}>{t('score.page.recut')}</button>
          <button type="button" role="menuitem" disabled={tab !== 'cut'} onClick={() => { setMenu(false); setDrawMode(true); setSelected(undefined); }}>{t('score.page.addSystem')}</button>
          <button type="button" role="menuitem" disabled={tab !== 'cut'} onClick={doExclude}>{page?.excluded ? t('score.page.include') : t('score.page.exclude')}</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setRenaming(score.title); }}>{t('score.page.rename')}</button>
        </div>}
      </div>
    </header>
    {renaming !== undefined && <form className={styles.renameForm} onSubmit={(event) => void rename(event)}>
      <label>{t('score.page.rename')} <input autoFocus value={renaming} maxLength={200} onChange={(event) => setRenaming(event.target.value)} /></label>
      <button type="submit" className={styles.outlineBtn}>{t('score.rename.save')}</button>
    </form>}

    <div className={styles.tabs} role="tablist" aria-label={t('score.tab.aria')}>
      {(['cut', 'tempo'] as const).map((id) => (
        <button key={id} type="button" role="tab" className={styles.tab} aria-selected={tab === id} id={'scoreTab-' + id}
          data-align-group="scoreTabs:center-y" onClick={() => switchTab(id)}>{t(id === 'cut' ? 'score.tab.cut' : 'score.tab.tempo')}</button>
      ))}
    </div>

    {tab === 'tempo'
      ? <ScoreTempoPanel key={tempoKey} layout={layout} tempo={tempo} onChange={changeTempo} />
      : <div className={styles.body}>
        <ScorePageRail source={source} layout={layout} current={pageNo} onPick={(n) => { setPageNo(n); setSelected(undefined); }} />
        <div className={styles.main}>
          {pageReview.length > 0 && <ul className={styles.reviewList} aria-label={t('score.review.aria')} id="scoreReviewList">
            {pageReview.map((item, i) => {
              const sysIndex = (page?.systems.findIndex((s) => s.id === item.systemId) ?? 0) + 1;
              return <li key={item.systemId + item.why + (item.measureId ?? '') + i} className={styles.reviewRow}>
                <button type="button" className={styles.reviewText} onClick={() => {
                  const found = findSystem(layout, item.systemId);
                  setSelected({ id: item.measureId ?? found?.system.measures[0].id ?? '' });
                }}>{t('score.review.row', { n: sysIndex, why: whyText(item.why) })}</button>
                <button type="button" className={styles.textBtn} onClick={() => doDismiss(item)}>{t('score.review.ok')}</button>
              </li>;
            })}
          </ul>}
          {drawMode && <p role="status" className={styles.drawHint}>{t('score.page.drawHint')}</p>}
          {selectedRef && <div className={styles.selbar} role="toolbar" aria-label={t('score.sel.aria')} id="scoreSelBar">
            <span className={styles.selLabel}>{selectedIds.size > 1 ? t('score.sel.range', { n: selectedIds.size })
              : selectedRef.skipped ? t('score.sel.skippedLabel') : t('score.sel.label', { n: selectedRef.number ?? 0 })}</span>
            <button type="button" className={styles.outlineBtn} id="scoreSplit" disabled={selectedIds.size > 1 || selectedRef.skipped} onClick={doSplit}>{t('score.sel.split')}</button>
            <button type="button" className={styles.outlineBtn} id="scoreMerge" disabled={first || selectedIds.size > 1 || selectedRef.skipped} onClick={doMerge}>{t('score.sel.merge')}</button>
            <button type="button" className={styles.outlineBtn} id="scoreSkip" onClick={doSkip}>{allSkipped ? t('score.sel.unskip') : t('score.sel.skip')}</button>
          </div>}
          {page && <ScorePageCanvas source={source} page={page} layout={layout} review={review}
            selectedIds={selectedIds} splitX={selected?.x} drawMode={drawMode}
            onSelect={onSelect} onClear={() => setSelected(undefined)} onMoveBar={doMoveBar} onDraw={doDraw} />}
        </div>
      </div>}

    <footer className={styles.footer} id="scoreFooter"
      data-layout-ignore="G2: 스크롤 위에 붙는 아래 바" // i18n-keep: G2 레이아웃 무시 속성(SC-3)
    >
      <span className={styles.footText} role="status" data-align-group="scoreFoot:center-y">
        {review.length > 0 ? t('score.foot.review', { measures: count, n: review.length }) : t('score.foot.clean', { measures: count })}
      </span>
      <button type="button" className={styles.textBtn} id="scoreNextReview" disabled={review.length === 0} data-align-group="scoreFoot:center-y" onClick={nextReview}>{t('score.foot.next')}</button>
      <button type="button" className={styles.primaryBtn} id="scorePractice" data-primary-cta="true" data-align-group="scoreFoot:center-y" onClick={() => void leave()}>{t('score.foot.practice')}</button>
    </footer>
    {snack && <div className={styles.snack} role="status" id="scoreSnack">
      <span>{snack}</span>
      {snack !== t('score.snack.tooNarrow') && snack !== t('score.snack.drawTooSmall') && snack !== t('score.snack.skipLast') && (
        <button type="button" className={styles.textBtn} onClick={() => { undo(); setSnack(undefined); }}>{t('score.undo')}</button>
      )}
    </div>}
  </section>;
}
