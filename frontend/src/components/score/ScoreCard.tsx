// SC-3: PLAYER `SCORES` 탭의 악보 카드 — 올리기·마디 찾기 진행·실패·0단·자른 뒤 안내·템포·`⋯`(화면 계약 §1.1·§4).
// 연습 재생(메트로놈·영상 맞춤·지금/다음 마디 표시)은 SC-4 범위라 여기에 없다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, type ScoreDto } from '../../lib/apiClient';
import type { MeProfile } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import {
  ImportError, SCORE_ACCEPT, classifyScoreError, cutExistingScore, importScoreFile, type ImportFail, type ImportPhase,
} from '../../lib/score/scoreImport';
import {
  DEFAULT_TEMPO, activeReview, dismissHint, measureCount, validateTempoField, TEMPO_DENS, type ScoreTempo,
} from '../../lib/score/scoreLayout.mts';
import { IconButton } from '../common/IconButton';
import styles from './ScoreCard.module.css';

export interface ScoreCardProps {
  uid: string | null;
  me: MeProfile | null;
  /** 지금 열린 곡(서버 곡 ID). 없으면 `?score=`로 받은 악보만 보여 준다 */
  songId: string | null;
  scoreParam: string | null;
}

interface Failure { fail: ImportFail | 'notFound'; score?: ScoreDto }

const failKey = {
  type: 'score.fail.type', size: 'score.fail.size', tier: 'score.fail.tier', quota: 'score.fail.quota', format: 'score.fail.format',
  open: 'score.fail.open', detect: 'score.fail.detect', upload: 'score.fail.upload', save: 'score.fail.save',
  conflict: 'score.fail.conflict', notFound: 'score.fail.notFound',
} as const;

/** 지금 주소에 view=score와 악보 ID를 얹은 되돌아올 주소 */
function returnUrl(scoreId: string): string {
  const q = new URLSearchParams(window.location.search);
  q.set('view', 'score');
  q.set('score', scoreId);
  return window.location.pathname + '?' + q.toString();
}

/** 전체 화면에서 돌아오면 고친 요약을 한 번 보여 준다(화면 계약 §4 `연습하기`·`←` 행) */
function takeChangeSummary(scoreId: string): string | null {
  try {
    const key = 'ulp:score-change:' + scoreId;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    window.sessionStorage.removeItem(key);
    const c = JSON.parse(raw) as { before: number; after: number; anchors: number };
    const parts: string[] = [];
    if (c.before !== c.after) parts.push(t('score.back.summary', { from: c.before, to: c.after }));
    if (c.anchors > 0) parts.push(t('score.back.anchors', { n: c.anchors }));
    return parts.length ? parts.join(' · ') : null;
  } catch { return null; }
}

function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) close(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, close, ref]);
}

export function ScoreCard({ uid, me, songId, scoreParam }: ScoreCardProps): React.ReactElement {
  const [score, setScore] = useState<ScoreDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState<ImportPhase | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [justCut, setJustCut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tempoOpen, setTempoOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const seq = useRef(0);
  // `?score=`는 한 번만 쓴다: 곡에 붙이거나 곡이 이미 다른 악보를 가진 걸 보면 그 뒤 곡 바꿈에는 곡의 연결을 따른다
  const paramConsumed = useRef(false);
  const job = useRef<AbortController>();
  const fileInput = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const tempoRef = useRef<HTMLDivElement>(null);
  const tempoButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closeTempo = useCallback(() => { setTempoOpen(false); tempoButton.current?.focus(); }, []);
  useDismiss(menuOpen, closeMenu, menuRef);
  useDismiss(tempoOpen, closeTempo, tempoRef);

  const runJob = useCallback(async (work: (signal: AbortSignal, onPhase: (p: ImportPhase) => void) => Promise<ScoreDto>) => {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const mySeq = ++seq.current;
    const current = () => mySeq === seq.current && !controller.signal.aborted;
    setFailure(null); setNotice(null); setPhase({ kind: 'uploading' });
    try {
      const done = await work(controller.signal, (p) => { if (current()) setPhase(p); });
      if (!current()) return;
      setScore(done); setJustCut(true); setPhase(null);
      if (songId) await apiClient.scores.link(songId, done.id, controller.signal).catch(() => undefined);
      if (!songId) {
        const q = new URLSearchParams(window.location.search);
        q.set('score', done.id);
        window.history.replaceState(window.history.state, '', window.location.pathname + '?' + q.toString());
      }
    } catch (error) {
      if (!current()) return;
      setPhase(null);
      if (error instanceof ImportError) setFailure({ fail: error.fail, score: error.score });
      else setFailure({ fail: classifyScoreError(error) });
    }
  }, [songId]);

  // 곡·악보 주소가 바뀌면 다시 읽는다(uid + seq 캡처: 늦게 온 응답·다른 계정 응답은 버린다)
  useEffect(() => {
    job.current?.abort();
    const mySeq = ++seq.current;
    setPhase(null); setFailure(null); setJustCut(false); setMenuOpen(false); setTempoOpen(false);
    if (!uid) { setScore(null); setLoading(false); return; }
    const controller = new AbortController();
    const { signal } = controller;
    const current = () => mySeq === seq.current && !signal.aborted;
    setLoading(true);
    void (async () => {
      let found: ScoreDto | null = null;
      let missing = false;
      try {
        if (scoreParam && !paramConsumed.current) {
          found = await apiClient.scores.get(scoreParam, signal);
          missing = !found;
          if (found && songId) {
            const existing = await apiClient.scores.songLink(songId, signal);
            if (!current()) return;
            paramConsumed.current = true;
            if (!existing.link) await apiClient.scores.link(songId, found.id, signal).catch(() => undefined);
            else found = existing.score ?? found;
          }
        } else if (songId) {
          found = (await apiClient.scores.songLink(songId, signal)).score ?? null;
        }
      } catch (error) {
        if (!current()) return;
        const e = error as { status?: number };
        missing = e?.status === 404;
        found = null;
        if (!missing) setFailure({ fail: 'upload' });
      }
      if (!current()) return;
      setScore(found); setLoading(false);
      if (found) setNotice(takeChangeSummary(found.id));
      if (missing) setFailure({ fail: 'notFound' });
      // NOTES에서 복사했거나 중간에 끊긴 악보: 자르기 결과가 없으면 지금 자른다
      if (found && !found.layout) void runJob((s, onPhase) => cutExistingScore(found as ScoreDto, s, onPhase));
    })();
    return () => { controller.abort(); };
  }, [uid, songId, scoreParam, runJob]);

  useEffect(() => () => { job.current?.abort(); }, []);

  const pick = (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (file) void runJob((s, onPhase) => importScoreFile(file, s, onPhase));
  };
  const retry = () => {
    if (failure?.score) void runJob((s, onPhase) => cutExistingScore(failure.score as ScoreDto, s, onPhase));
    else fileInput.current?.click();
  };
  const unlink = async () => {
    setMenuOpen(false);
    if (!songId) return;
    try { await apiClient.scores.unlink(songId); setScore(null); setJustCut(false); }
    catch { setNotice(t('score.fail.upload')); }
  };
  const closeHint = async () => {
    if (!score?.layout) return;
    setJustCut(false);
    try {
      const saved = await apiClient.scores.putLayout(score.id, { rev: score.rev, layout: dismissHint(score.layout) });
      setScore(saved.score);
    } catch { /* 안내만 닫는 일이라 저장이 안 돼도 이번 화면에서는 닫힌 채로 둔다 */ }
  };

  const locked = me?.limits?.scores === false;
  const input = <input ref={fileInput} type="file" accept={SCORE_ACCEPT} hidden id="scoreFileInput"
    onChange={(event) => pick(event.target.files?.[0])} />;

  let body: React.ReactNode;
  if (!uid) {
    body = <p role="status" className={styles.line}>{t('score.signedOut')} <a href="/settings.html#account">{t('score.signIn')}</a></p>;
  } else if (locked) {
    body = <p role="status" className={styles.line}>{t('score.tabs.locked')}</p>;
  } else if (phase) {
    body = <div className={styles.progress}>
      <p role="status" className={styles.line} id="scoreProgress">
        {phase.kind === 'uploading' ? t('score.phase.uploading') : t('score.phase.cutting', { done: phase.done, total: phase.total })}
      </p>
      <button type="button" className={styles.textBtn} onClick={() => { job.current?.abort(); setPhase(null); }}>{t('score.cancel')}</button>
    </div>;
  } else if (loading) {
    body = <p role="status" className={styles.line}>{t('score.loading')}</p>;
  } else if (failure) {
    body = <div className={styles.progress}>
      <p role="alert" className={styles.line} id="scoreError">{t(failKey[failure.fail])}</p>
      {failure.fail === 'notFound' || !failure.score
        ? <button type="button" className={styles.outlineBtn} onClick={() => { setFailure(null); fileInput.current?.click(); }}>{t('score.pickAgain')}</button>
        : <button type="button" className={styles.outlineBtn} onClick={retry}>{t('score.retry')}</button>}
    </div>;
  } else if (!score) {
    body = <div className={styles.empty}>
      <p className={styles.line}>{t('score.empty.title')}</p>
      <button type="button" className={styles.outlineBtn} id="scoreUploadBtn" onClick={() => fileInput.current?.click()}>{t('score.upload')}</button>
      <details className={styles.formats}><summary>{t('score.formats.summary')}</summary>{t('score.formats.body')}</details>
    </div>;
  } else {
    const layout = score.layout;
    const measures = layout ? measureCount(layout) : 0;
    const review = layout ? activeReview(layout).length : 0;
    const tempo: ScoreTempo = score.tempo ?? DEFAULT_TEMPO;
    const full = '/score.html?id=' + encodeURIComponent(score.id) + '&return=' + encodeURIComponent(returnUrl(score.id));
    body = <>
      <div className={styles.head} data-align-group="scoreHead:center-y">
        <span className={styles.meta} data-align-group="scoreHead:center-y">
          <b className={styles.name} title={score.title}>{score.title}</b>
          <span>{t('score.meta', { pages: score.pageCount ?? layout?.pages.length ?? 0, measures })}</span>
        </span>
        <div className={styles.tempoWrap} ref={tempoRef}>
          <button type="button" ref={tempoButton} className={styles.tempoBtn} id="scoreTempoBtn" aria-expanded={tempoOpen} aria-haspopup="dialog"
            aria-label={t('score.tempo.aria')} data-align-group="scoreHead:center-y"
            onClick={() => setTempoOpen((v) => !v)}>{t('score.tempo.label', { bpm: tempo.base.bpm, num: tempo.base.num, den: tempo.base.den })}</button>
          {tempoOpen && <TempoPopover score={score} onSaved={(next) => { setScore(next); setNotice(t('score.tempo.saved')); closeTempo(); }} />}
        </div>
        <div className={styles.menuWrap} ref={menuRef}>
          <IconButton ref={menuButton} icon="more" label={t('score.menu.aria')} aria-expanded={menuOpen} aria-haspopup="menu"
            data-align-group="scoreHead:center-y" onClick={() => setMenuOpen((v) => !v)} />
          {menuOpen && <div className={styles.menu} role="menu">
            <Link role="menuitem" to={full} onClick={closeMenu}>{review > 0 ? t('score.menu.fullCount', { n: review }) : t('score.menu.full')}</Link>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); fileInput.current?.click(); }}>{t('score.menu.replace')}</button>
            {songId && <button type="button" role="menuitem" onClick={() => void unlink()}>{t('score.menu.unlink')}</button>}
          </div>}
        </div>
      </div>
      {justCut && layout && !layout.hintDismissed && measures > 0 && <div className={styles.hint} role="group" aria-label={t('score.hint.aria')} id="scoreHint">
        <p>{review > 0 ? t('score.hint.review', { measures, review }) : t('score.hint.clean', { measures })}</p>
        <Link className={styles.textBtn} to={full}>{t('score.hint.open')}</Link>
        <IconButton icon="close" label={t('score.hint.close')} onClick={() => void closeHint()} />
      </div>}
      {measures === 0
        ? <div className={styles.empty}>
          <p role="status" className={styles.line}>{t('score.zero.title')}</p>
          <Link className={styles.outlineBtn} to={full} id="scoreManualCut">{t('score.zero.manual')}</Link>
        </div>
        : <div className={styles.readyBody}>
          <p role="status" className={styles.line} id="scoreStatus">{review > 0 ? t('score.status.review', { n: review }) : t('score.status.ok')}</p>
          <Link className={styles.textBtn} to={full} id="scoreOpenFull">{t('score.menu.full')}</Link>
        </div>}
    </>;
  }

  return <section id="scorePanel" className={styles.card} aria-label={t('score.card.aria')} role="tabpanel" aria-labelledby="playerTab-score">
    {input}
    {body}
    {notice && <p role="status" className={styles.line}>{notice}</p>}
  </section>;
}

function TempoPopover({ score, onSaved }: { score: ScoreDto; onSaved: (next: ScoreDto) => void }): React.ReactElement {
  const base = score.tempo?.base ?? DEFAULT_TEMPO.base;
  const [bpm, setBpm] = useState(String(base.bpm));
  const [num, setNum] = useState(String(base.num));
  const [den, setDen] = useState(String(base.den));
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const bpmInput = useRef<HTMLInputElement>(null);
  useEffect(() => { bpmInput.current?.focus(); }, []);
  const apply = async (event: React.FormEvent) => {
    event.preventDefault();
    const b = Math.round(Number(bpm) * 10) / 10, n = Number(num), d = Number(den);
    if (validateTempoField('bpm', b) || validateTempoField('num', n) || validateTempoField('den', d)) { setError(true); return; }
    setError(false); setBusy(true);
    try {
      const next = await apiClient.scores.putTempo(score.id, { rev: score.rev, tempo: { base: { bpm: b, num: n, den: d }, changes: score.tempo?.changes ?? [] } });
      onSaved(next);
    } catch { setError(true); setBusy(false); }
  };
  return <form className={styles.tempoPop} role="dialog" aria-label={t('score.tempo.title')} onSubmit={(event) => void apply(event)}>
    <label>{t('score.tempo.bpm')}
      <input ref={bpmInput} type="number" inputMode="decimal" min={20} max={400} step={0.1} value={bpm} onChange={(event) => setBpm(event.target.value)} />
    </label>
    <label>{t('score.tempo.meter')}
      <span className={styles.meter}>
        <input type="number" min={1} max={32} step={1} value={num} aria-label={t('score.tempo.num')} onChange={(event) => setNum(event.target.value)} />
        <span aria-hidden="true">/</span>
        <select value={den} aria-label={t('score.tempo.den')} onChange={(event) => setDen(event.target.value)}>
          {TEMPO_DENS.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      </span>
    </label>
    {error && <p role="alert" className={styles.err}>{t('score.tempo.err')}</p>}
    <button type="submit" className={styles.primaryBtn} disabled={busy}>{t('score.tempo.apply')}</button>
  </form>;
}
