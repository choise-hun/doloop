// PLAYER `SCORES` 탭의 악보 카드. SC-3: 올리기·마디 찾기 진행·실패·0단·자른 뒤 안내·템포·`⋯`.
// DC-3a: 카드에는 머리·두 마디·상태만 남고 조작줄·계기판은 ScoreTransport로 PracticePage가 그린다(화면계약_악보연습.md §7).
// SC-4: 지금·다음 마디 표시, 메트로놈(예비 박·속도), 영상 맞춤(맞춤점·보간), 바로 고치기 창, NOTES에도 저장(화면 계약 §1.1·§4).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, type NoteFolderDto, type SongScoreLinkDto, type ScoreAnchorDto, type ScoreDto, type ScoreRelocatedDto } from '../../lib/apiClient';
import type { MeProfile } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import { BPM_STEP, Metronome, SCHEDULER_MS, bpmSpeedPct, clampPracticeBpm, createScoreAudioContext, nextCycleBpm, playScoreClick, type BeatEvent } from '../../lib/score/scoreMetronome';
import { PageCache } from '../../lib/score/scorePageCache';
import {
  ImportError, SCORE_ACCEPT, classifyScoreError, cutExistingScore, importScoreFile, type ImportFail, type ImportPhase,
} from '../../lib/score/scoreImport';
import { detectOnePage, fetchScoreBytes, openScoreSource } from '../../lib/score/scoreCut';
import {
  DEFAULT_TEMPO, activeReview, dismissHint, fillTabRefs, measureCount, measureOrder, missingSystems, pagesMissingTab, validateTempoField, TEMPO_DENS, type ScoreLayout, type ScoreTempo,
} from '../../lib/score/scoreLayout.mts';
import {
  NUDGE_SEC, buildMeasureTimings, formatSec, locateAtVideoSec, nearestAnchorAtOrBefore, nudgeAnchor, removeAnchor, upsertAnchor, type SyncPosition,
} from '../../lib/score/scoreSync.mts';
import {
  SECTION_MAX, followMeasure, matchSection, sameSections, sectionViews, stepSection, type ScoreSection, type SectionView,
} from '../../lib/score/scoreSections.mts';
import { IconButton } from '../common/IconButton';
import { Sheet } from '../common/Sheet';
import controls from '../common/controls.module.css';
import { ScoreStrip } from './ScoreStrip';
import { ScoreQuickFixDialog, type QuickFixResult } from './ScoreQuickFixDialog';
import styles from './ScoreCard.module.css';

/** PLAYER가 넘기는 영상 다리. 안정된 참조(ref 기반)라 영상 시각이 바뀌어도 카드 효과가 다시 돌지 않는다 */
export interface VideoBridge {
  getTime: () => number;
  isPlaying: () => boolean;
  pause: () => void;
}

/** 조작줄·계기판(PracticePage)에 넘기는 상태와 동작. 마디 번호는 1부터. 동작 함수는 카드 안 ref를 거쳐 늘 최신 상태를 쓴다 */
export interface ScoreTransport {
  mode: 'metro' | 'sync';
  running: boolean;
  cur: number;
  total: number;
  /** 지금 박(0부터) */
  beat: number;
  clickOn: boolean;
  countIn: boolean;
  loop: { a: number | null; b: number | null; on: boolean };
  /** 메트로놈이 구간을 되돌아간 횟수 */
  loops: number;
  bpm: number;
  baseBpm: number;
  /** 저장한 마디 구간(저장 순서) */
  sections: SectionView[];
  /** 지금 반복하는 범위와 같은 저장 구간 */
  sectionNow: SectionView | null;
  /** 고른 저장 구간. 시작·끝을 옮겨 범위가 달라져도 남아 있어 덮어쓸 수 있다 */
  sectionPicked: string | null;
  /** 저장할 수 없는 이유: 곡이 계정에 없음 / 100개를 채움 */
  sectionBlock: 'song' | 'full' | null;
  mark: { disabled: boolean; measure: number; anchorSec: number | null };
  act: ScoreTransportActions;
}
/** 이름 창을 여는 순간의 범위. 연습 중에 마디가 넘어가도 바뀌지 않는다 */
export interface SectionDraft extends Omit<ScoreSection, 'name'> { from: number; to: number }
export interface ScoreTransportActions {
  togglePlay: () => void;
  prev: () => void;
  next: () => void;
  toLoopStart: () => void;
  setPoint: (which: 'a' | 'b') => void;
  nudgePoint: (which: 'a' | 'b', delta: number) => void;
  clearLoop: () => void;
  toggleLoop: () => void;
  /** `all` 곡 전체, `loop` 지금 구간, 그 밖에는 저장한 구간 ID */
  selectSection: (which: string) => void;
  /** 다음·이전 저장 구간으로 간다. 간 구간의 이름, 갈 곳이 없으면 null */
  stepSection: (step: 1 | -1) => string | null;
  draftSection: () => SectionDraft | null;
  /** 저장·덮어쓰기·삭제: 성공이면 null, 실패면 보여 줄 문구 */
  saveSection: (draft: SectionDraft, name: string) => Promise<string | null>;
  updateSection: () => Promise<string | null>;
  deleteSection: () => Promise<string | null>;
  nextBpm: () => void;
  toggleClick: () => void;
  toggleCountIn: () => void;
  mark: () => void;
}

const TAB_ONLY_KEY = 'ulevelp.score.tabOnly';
const readTabOnly = () => { try { return window.localStorage.getItem(TAB_ONLY_KEY) === '1'; } catch { return false; } };

export interface ScoreCardProps {
  uid: string | null;
  me: MeProfile | null;
  /** 지금 열린 곡(서버 곡 ID). 없으면 `?score=`로 받은 악보만 보여 준다 */
  songId: string | null;
  scoreParam: string | null;
  video: VideoBridge;
  /** 곡이 계정에 없을 때 첫 맞춤점을 찍으면 곡을 저장한다(영상이 열려 있을 때만 있음) */
  ensureSong?: (() => Promise<string>) | null;
  /** 조작줄·계기판 연결. 연습할 마디가 없으면 null */
  onTransport?: (transport: ScoreTransport | null) => void;
}

interface Failure { fail: ImportFail | 'notFound'; score?: ScoreDto }
type Mode = 'metro' | 'sync';
type MenuView = 'main' | 'anchors' | 'notes';
interface Notice { text: string; undo?: () => void; href?: string; linkLabel?: string }
type AnchorSave = 'idle' | 'saving' | 'saved' | 'failed';
interface FixSession { uid: string; songId: string | null; scoreId: string; measureId: string; signal: AbortSignal }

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

/** 맞춤점 저장이 실패하면 이 기기에 임시 보관하고, 다시 열면 이어서 저장한다(화면 계약 §4) */
const backupKey = (uid: string, songId: string, scoreId: string) => `ulp:score-anchors:${uid}:${songId}:${scoreId}`;
function readBackup(key: string): ScoreAnchorDto[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) as ScoreAnchorDto[] : null;
    return Array.isArray(list) ? list.filter((a) => typeof a?.measureId === 'string' && Number.isFinite(a?.videoSec)) : null;
  } catch { return null; }
}
function writeBackup(key: string, anchors: ScoreAnchorDto[] | null): void {
  try {
    if (anchors) window.localStorage.setItem(key, JSON.stringify(anchors)); else window.localStorage.removeItem(key);
  } catch { /* 저장 불가(사생활 모드): 이번 화면에서만 유지 */ }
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

export function ScoreCard({ uid, me, songId, scoreParam, video, ensureSong = null, onTransport }: ScoreCardProps): React.ReactElement {
  const [score, setScore] = useState<ScoreDto | null>(null);
  const [loading, setLoading] = useState(false);
  // 마지막으로 읽기를 끝낸 곡(곡을 새로 저장한 뒤 연결이 끝났는지 알기 위함)
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [phase, setPhase] = useState<ImportPhase | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [justCut, setJustCut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<MenuView>('main');
  const [tempoOpen, setTempoOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const seq = useRef(0);
  // `?score=`는 한 번만 쓴다: 곡에 붙이거나 곡이 이미 다른 악보를 가진 걸 보면 그 뒤 곡 바꿈에는 곡의 연결을 따른다
  const paramConsumed = useRef(false);
  const job = useRef<AbortController>();
  const loadScope = useRef<AbortController>();
  const fileInput = useRef<HTMLInputElement>(null);
  const tempoRef = useRef<HTMLDivElement>(null);
  const tempoButton = useRef<HTMLButtonElement>(null);
  const fixButton = useRef<HTMLButtonElement>(null);

  // ---- SC-4 연습 상태 ----
  const [mode, setMode] = useState<Mode>('metro');
  const [cur, setCur] = useState(0);
  /** 연습 BPM(null = 악보 기본 BPM 그대로) */
  const [bpmPick, setBpmPick] = useState<number | null>(null);
  /** 구간 반복: 시작·끝 마디 ID(마디가 합쳐지거나 나뉘어도 같은 마디를 따라간다) */
  const [loopA, setLoopA] = useState<string | null>(null);
  const [loopB, setLoopB] = useState<string | null>(null);
  const [loopOn, setLoopOn] = useState(false);
  const [loops, setLoops] = useState(0);
  const [sections, setSections] = useState<ScoreSection[]>([]);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [tabOnly, setTabOnly] = useState(readTabOnly);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState<{ beat: number; countIn: boolean } | null>(null);
  const [clickPref, setClickPref] = useState<boolean | null>(null);
  const [countIn, setCountIn] = useState(true);
  const [anchors, setAnchors] = useState<ScoreAnchorDto[]>([]);
  const [anchorSave, setAnchorSave] = useState<AnchorSave>('idle');
  const [cache, setCache] = useState<PageCache | null>(null);
  const [audioFail, setAudioFail] = useState(false);
  const [following, setFollowing] = useState(false);
  const [fix, setFix] = useState<FixSession | null>(null);
  const [folders, setFolders] = useState<NoteFolderDto[] | null>(null);
  const [foldersFail, setFoldersFail] = useState(false);
  const [noteDocId, setNoteDocId] = useState<string | null>(null);
  const metro = useRef<Metronome | null>(null);
  const syncAudio = useRef<AudioContext | null>(null);
  const anchorsRef = useRef<ScoreAnchorDto[]>([]);
  const sectionsRef = useRef<ScoreSection[]>([]);
  const linkRev = useRef(0);
  const anchorRecovery = useRef<string | null>(null);
  const anchorDirty = useRef(false);
  const anchorFlight = useRef<Promise<void>>();
  const anchorFailed = useRef(false);
  const scoreRef = useRef<ScoreDto | null>(null);
  const songIdRef = useRef<string | null>(songId);
  const uidRef = useRef<string | null>(uid);
  const curId = useRef<string | null>(null);
  const orderIds = useRef<string[]>([]);
  scoreRef.current = score;
  songIdRef.current = songId;
  uidRef.current = uid;

  const clickOn = clickPref ?? mode === 'metro';

  const closeMenu = useCallback(() => { setMenuOpen(false); setMenuView('main'); }, []);
  const closeTempo = useCallback(() => { setTempoOpen(false); tempoButton.current?.focus(); }, []);
  useDismiss(tempoOpen, closeTempo, tempoRef);

  const layout: ScoreLayout | null = score?.layout ?? null;
  const tempo: ScoreTempo = score?.tempo ?? DEFAULT_TEMPO;
  const order = useMemo(() => (layout ? measureOrder(layout) : []), [layout]);
  const timings = useMemo(() => (layout ? buildMeasureTimings(layout, tempo) : []), [layout, tempo]);
  const total = order.length;
  const hasMeasures = total > 0;

  // 알림: 되돌리기 안내는 8초 뒤 사라진다
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const stopMetro = useCallback(() => {
    metro.current?.dispose();
    metro.current = null;
    setRunning(false);
    setBeat(null);
  }, []);

  const closeSyncAudio = useCallback(() => {
    const ctx = syncAudio.current;
    syncAudio.current = null;
    void ctx?.close().catch(() => undefined);
  }, []);

  const putSectionsState = useCallback((next: ScoreSection[] | undefined) => {
    sectionsRef.current = next ?? [];
    setSections(sectionsRef.current);
  }, []);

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
      if (done.id !== scoreRef.current?.id) {
        // 다른 악보로 바꾸면 앞 악보의 마디·구간을 이어받지 않는다
        curId.current = null; orderIds.current = [];
        setCur(0); setLoopA(null); setLoopB(null); setLoopOn(false); setSectionId(null); putSectionsState([]);
      }
      setScore(done); setJustCut(true); setPhase(null);
      if (songId) {
        const linked = await apiClient.scores.link(songId, done.id, controller.signal).catch(() => undefined);
        if (current() && linked) { anchorsRef.current = linked.link.anchors; setAnchors(linked.link.anchors); linkRev.current = linked.link.rev; putSectionsState(linked.link.sections); }
      }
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
  }, [songId, putSectionsState]);

  useEffect(() => { setFolders(null); setFoldersFail(false); }, [uid]);

  // 곡·악보 주소가 바뀌면 다시 읽는다(uid + seq 캡처: 늦게 온 응답·다른 계정 응답은 버린다)
  useEffect(() => {
    job.current?.abort();
    const mySeq = ++seq.current;
    setScore(null); setNotice(null); setLoadedFor(null);
    setPhase(null); setFailure(null); setJustCut(false); setMenuOpen(false); setMenuView('main'); setTempoOpen(false); setFix(null);
    setCur(0); curId.current = null; setLoopA(null); setLoopB(null); setLoopOn(false); setSectionId(null); putSectionsState([]); setBpmPick(null); setAnchors([]); anchorsRef.current = []; linkRev.current = 0; setAnchorSave('idle'); setNoteDocId(null);
    anchorRecovery.current = null; anchorDirty.current = false; anchorFailed.current = false; anchorFlight.current = undefined;
    stopMetro(); closeSyncAudio(); setClickPref(null);
    if (!uid) { setLoading(false); return; }
    const controller = new AbortController();
    loadScope.current = controller;
    const { signal } = controller;
    const current = () => mySeq === seq.current && !signal.aborted;
    setLoading(true);
    void (async () => {
      let found: ScoreDto | null = null;
      let link: SongScoreLinkDto | null = null;
      let missing = false;
      try {
        if (scoreParam && !paramConsumed.current) {
          found = await apiClient.scores.get(scoreParam, signal);
          missing = !found;
          if (found && songId) {
            const existing = await apiClient.scores.songLink(songId, signal);
            if (!current()) return;
            paramConsumed.current = true;
            if (!existing.link) {
              const linked = await apiClient.scores.link(songId, found.id, signal).catch(() => undefined);
              if (linked) link = linked.link;
            } else { found = existing.score ?? found; link = existing.link; }
          }
        } else if (songId) {
          const res = await apiClient.scores.songLink(songId, signal);
          found = res.score ?? null;
          link = res.link;
        }
      } catch (error) {
        if (!current()) return;
        const e = error as { status?: number };
        missing = e?.status === 404;
        found = null;
        if (!missing) setFailure({ fail: 'upload' });
      }
      if (!current()) return;
      setScore(found); setLoading(false); setLoadedFor(songId);
      if (found) {
        const summary = takeChangeSummary(found.id);
        if (summary) setNotice({ text: summary });
        if (link && link.anchors) {
          linkRev.current = link.rev;
          putSectionsState(link.sections);
          // 저장에 실패해 이 기기에 남겨 둔 맞춤점이 있으면 이어서 저장한다
          const backup = songId ? readBackup(backupKey(uid, songId, found.id)) : null;
          const next = backup ?? link.anchors;
          anchorsRef.current = next; setAnchors(next);
          if (backup) anchorRecovery.current = found.id;
        }
      }
      if (missing) setFailure({ fail: 'notFound' });
      // NOTES에서 복사했거나 중간에 끊긴 악보: 자르기 결과가 없으면 지금 자른다
      if (found && !found.layout) void runJob((s, onPhase) => cutExistingScore(found as ScoreDto, s, onPhase));
    })();
    return () => { controller.abort(); };
  }, [uid, songId, scoreParam, runJob, stopMetro, closeSyncAudio, putSectionsState]);

  useEffect(() => () => { seq.current++; job.current?.abort(); metro.current?.dispose(); closeSyncAudio(); }, [closeSyncAudio]);

  // 원본 쪽 그림 캐시: 마디가 있는 악보를 열면 원본을 내려받아 연다(악보·계정이 바뀌면 이전 것은 닫는다)
  const scoreId = score?.id ?? null;
  const mime = score?.mime ?? '';
  useEffect(() => {
    if (!uid || !scoreId || !hasMeasures) { setCache(null); return; }
    const controller = new AbortController();
    const { signal } = controller;
    let created: PageCache | null = null;
    setAudioFail(false);
    void (async () => {
      try {
        const { url } = await apiClient.scores.getUrl(scoreId, signal);
        const bytes = await fetchScoreBytes(url, signal);
        const source = await openScoreSource(bytes, mime, signal);
        if (signal.aborted) { source.close(); return; }
        created = new PageCache(source);
        setCache(created);
      } catch {
        if (!signal.aborted) { setCache(null); setNotice({ text: t('score.fail.open') }); }
      }
    })();
    return () => { controller.abort(); created?.close(); setCache(null); };
  }, [uid, scoreId, mime, hasMeasures]);

  // 연습 띠 정렬용 TAB 기준(맨 아랫줄·줄 간격)이 없는 예전 악보: 열 때 한 번 다시 재서 채우고 저장한다(실패해도 예전 모양으로 보인다)
  const fixRef = useRef(fix);
  fixRef.current = fix;
  const tabTried = useRef<string | null>(null);
  const tabSaving = useRef(false); // 재측정 저장이 진행 중이면 고치기 창을 열지 않는다(창이 옛 rev를 잡아 409가 나는 것을 막는다)
  useEffect(() => {
    if (!cache || !scoreId || tabTried.current === scoreId) return;
    const first = scoreRef.current;
    if (!first || first.id !== scoreId || !first.layout) return;
    const missing = pagesMissingTab(first.layout);
    const before = missingSystems(first.layout);
    if (!missing.length) return;
    tabTried.current = scoreId;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        for (const page of missing) {
          const detection = await detectOnePage(cache.source, page, signal);
          if (signal.aborted) return;
          if (fixRef.current) return; // 고치기 창이 열려 있으면 그 창의 저장과 겹치지 않게 다음에 다시 한다
          setScore((s) => (s && s.id === scoreId && s.layout ? { ...s, layout: fillTabRefs(s.layout, page, detection) } : s));
        }
        await new Promise((resolve) => window.setTimeout(resolve, 50)); // 위 setScore가 화면에 반영된 뒤의 값을 읽는다
        const latest = scoreRef.current;
        if (signal.aborted || fixRef.current || !latest || latest.id !== scoreId || !latest.layout) return;
        // 쪽이 아니라 채워진 단 수로 비교한다(한 쪽에 못 채운 단이 남아도 채운 것은 저장)
        if (missingSystems(latest.layout) >= before) return;
        tabSaving.current = true;
        const saved = await apiClient.scores.putLayout(scoreId, { rev: latest.rev, layout: latest.layout }, signal);
        if (!signal.aborted) setScore((s) => (s && s.id === scoreId && s.rev === latest.rev ? saved.score : s));
      } catch { /* 재측정·저장 실패는 조용히 넘긴다(예전 방식으로 그려진다) */ }
      finally { tabSaving.current = false; }
    })();
    return () => { controller.abort(); if (tabTried.current === scoreId) tabTried.current = null; };
  }, [cache, scoreId]);

  // 지금 마디·구간 시작·끝: 마디가 나뉘어도 같은 마디(ID)를, 합쳐져 사라지면 합쳐진 앞 마디를 따라간다
  useEffect(() => {
    const before = orderIds.current;
    const ids = order.map((m) => m.measure.id);
    orderIds.current = ids;
    if (!ids.length) { setCur(0); return; }
    const id = followMeasure(before, ids, curId.current);
    setCur((c) => (id ? ids.indexOf(id) : Math.min(c, ids.length - 1)));
    setLoopA((v) => followMeasure(before, ids, v));
    setLoopB((v) => followMeasure(before, ids, v));
  }, [order]);
  useEffect(() => { curId.current = order[cur]?.measure.id ?? null; if (cache && order[cur + 1]) cache.prefetch(order[cur + 1].page.page); }, [cur, order, cache]);

  // 모드·악보가 바뀌면 메트로놈은 멈춘다
  useEffect(() => { stopMetro(); }, [mode, scoreId, stopMetro]);

  // ---- 연습 BPM·구간 반복(SC-6) ----
  const baseBpm = tempo.base.bpm;
  const bpm = bpmPick ?? baseBpm;
  const speedPct = bpmSpeedPct(bpm, baseBpm);
  // 악보 기본 BPM이 바뀌면(템포 저장) 고른 연습 BPM은 원래대로 돌린다(새 기본 BPM 기준 범위를 벗어날 수 있다)
  useEffect(() => { setBpmPick(null); }, [baseBpm]);
  const indexOf = (id: string | null) => { if (!id) return null; const i = order.findIndex((m) => m.measure.id === id); return i >= 0 ? i : null; };
  const loopAi = indexOf(loopA);
  const loopBi = indexOf(loopB);
  const loopRange = loopAi !== null && loopBi !== null ? { from: Math.min(loopAi, loopBi), to: Math.max(loopAi, loopBi) } : null;
  const loopActive = loopOn && loopRange !== null;
  const loopFrom = loopActive ? loopRange.from : -1;
  const loopTo = loopActive ? loopRange.to : -1;
  const views = useMemo(() => sectionViews(sections, order.map((m) => m.measure.id)), [sections, order]);
  const sectionNow = useMemo(() => (loopActive ? matchSection(views, loopFrom + 1, loopTo + 1, sectionId) : null), [views, loopActive, loopFrom, loopTo, sectionId]);
  const sectionPicked = loopActive ? sectionNow?.id ?? views.find((v) => v.id === sectionId)?.id ?? null : null;
  const loopRef = useRef({ from: loopFrom, to: loopTo });
  loopRef.current = { from: loopFrom, to: loopTo };
  useEffect(() => {
    metro.current?.setLoop(loopFrom >= 0 ? { from: loopFrom, to: loopTo } : null);
    setLoops(0);
  }, [loopFrom, loopTo]);

  // ---- 메트로놈 ----
  const startMetro = async (from: number, withCountIn: boolean, loop = loopFrom >= 0 ? { from: loopFrom, to: loopTo } : null) => {
    if (!timings.length) return;
    metro.current?.dispose();
    if (loop && (from < loop.from || from > loop.to)) from = loop.from; // 구간 밖에서 시작하면 구간 처음부터
    let last = -1; // 바로 앞에 울린 마디. 끝 마디 다음에 시작 마디 1박이 오면 한 바퀴다
    const m = new Metronome({
      timings, startIndex: from, speedPct, click: clickOn, countIn: withCountIn, loop,
      onBeat: (e: BeatEvent) => {
        setBeat({ beat: e.beat, countIn: e.countIn }); if (e.countIn) return;
        const { from: first, to: end } = loopRef.current;
        if (e.beat === 0 && first >= 0 && e.measureIndex === first && last === end) setLoops((n) => n + 1);
        last = e.measureIndex;
        setCur(e.measureIndex);
      },
      onEnd: stopMetro,
    });
    metro.current = m;
    const ok = await m.start().catch(() => false);
    if (metro.current !== m) return;
    if (!ok) { stopMetro(); setAudioFail(true); return; }
    setAudioFail(false);
    setRunning(true);
  };
  const toggleMetro = () => { if (running) stopMetro(); else void startMetro(cur, countIn); };
  const pickBpm = (value: number) => {
    const next = clampPracticeBpm(value, baseBpm);
    setBpmPick(next === baseBpm ? null : next);
    metro.current?.setSpeed(bpmSpeedPct(next, baseBpm));
  };
  const resetBpm = () => { setBpmPick(null); metro.current?.setSpeed(100); };
  useEffect(() => { metro.current?.setClick(clickOn); }, [clickOn]);

  const toggleClick = () => {
    setClickPref(!clickOn);
    if (mode !== 'sync') return;
    setAudioFail(false);
    if (clickOn) { closeSyncAudio(); return; }
    try {
      const ctx = createScoreAudioContext();
      if (!ctx) throw new Error('AudioContext unavailable');
      syncAudio.current = ctx;
      void ctx.resume().catch(() => {
        if (syncAudio.current !== ctx) return;
        closeSyncAudio();
        setClickPref(false);
        setAudioFail(true);
      });
    } catch {
      setClickPref(false);
      setAudioFail(true);
    }
  };

  /** loop: 같은 누름에서 구간도 바꿀 때 새 구간(상태는 아직 이전 값이다) */
  const go = (index: number, loop?: { from: number; to: number }) => {
    if (!total) return;
    const next = Math.min(total - 1, Math.max(0, index));
    setCur(next);
    setBeat(null);
    if (running) void startMetro(next, false, loop); // 연습 중 넘기면 그 마디부터 다시(예비 박 없이)
  };

  // ---- 구간 반복(마디). 시작과 끝이 모두 정해지면 바로 반복한다(YOUTUBE와 같은 규칙) ----
  const idAt = (index: number) => order[Math.min(total - 1, Math.max(0, index))]?.measure.id ?? null;
  const setPoint = (which: 'a' | 'b') => {
    if (!total) return;
    const id = idAt(cur);
    // 시작이 끝보다 뒤로 가면 둘을 같은 마디로 맞춘다(그 반대도)
    if (which === 'a') { setLoopA(id); if (loopBi !== null && loopBi < cur) setLoopB(id); if (loopBi !== null) setLoopOn(true); }
    else { setLoopB(id); if (loopAi !== null && loopAi > cur) setLoopA(id); if (loopAi !== null) setLoopOn(true); }
  };
  const nudgePoint = (which: 'a' | 'b', delta: number) => {
    if (!total) return;
    if (which === 'a') {
      const next = Math.min(total - 1, Math.max(0, (loopAi ?? cur) + delta));
      setLoopA(idAt(loopBi !== null ? Math.min(next, loopBi) : next));
    } else {
      const next = Math.min(total - 1, Math.max(0, (loopBi ?? cur) + delta));
      setLoopB(idAt(loopAi !== null ? Math.max(next, loopAi) : next));
    }
    if ((which === 'a' ? loopBi : loopAi) !== null) setLoopOn(true);
  };
  const clearLoop = () => { setSectionId(null); setLoopA(null); setLoopB(null); setLoopOn(false); };
  const toggleLoop = () => { if (loopRange) setLoopOn((v) => !v); };
  const toLoopStart = () => go(loopAi ?? 0);
  const selectSection = (which: string) => {
    if (which === 'all') { setSectionId(null); setLoopOn(false); return; }
    const saved = views.find((v) => v.id === which);
    const range = saved ? { from: saved.from - 1, to: saved.to - 1 } : which === 'loop' ? loopRange : null;
    if (!range) return;
    if (saved) { setSectionId(saved.id); setLoopA(idAt(range.from)); setLoopB(idAt(range.to)); }
    setLoopOn(true);
    setLoops(0);
    go(range.from, range);
  };
  const goSection = (step: 1 | -1) => {
    const next = stepSection(views, sectionPicked, step);
    if (next) selectSection(next.id);
    return next?.name ?? null;
  };
  const toggleTabOnly = () => setTabOnly((v) => {
    try { window.localStorage.setItem(TAB_ONLY_KEY, v ? '0' : '1'); } catch { /* 저장 못 해도 이번 화면에서는 바뀐다 */ }
    return !v;
  });

  // ---- 영상 맞춤: 영상 시각이 움직이면 그 위치의 마디·박으로 따라간다(멈춘 채 마디를 직접 넘기면 그대로 둔다) ----
  useEffect(() => {
    if (mode !== 'sync' || !anchors.length || !timings.length) { setFollowing(false); return; }
    let lastTime = Number.NaN;
    let lastPosition: SyncPosition | null = null;
    const tick = () => {
      const time = video.getTime();
      const delta = time - lastTime;
      if (Math.abs(delta) < 0.001) return;
      lastTime = time;
      const pos = locateAtVideoSec(timings, anchors, time);
      if (!pos) return;
      setCur(pos.index);
      setBeat((previous) => previous?.beat === pos.beat ? previous : { beat: pos.beat, countIn: false });
      if (lastPosition && (pos.index !== lastPosition.index || pos.beat !== lastPosition.beat || lastPosition.beforeFirst)) {
        // 정지·되감기·큰 탐색 이동에서는 클릭하지 않는다.
        const ctx = syncAudio.current;
        if (clickOn && ctx?.state === 'running' && video.isPlaying() && delta > 0 && delta <= 0.25 &&
            !pos.beforeFirst && !pos.afterLast) playScoreClick(ctx, { beat: pos.beat, countIn: false });
      }
      lastPosition = pos;
      setFollowing(true);
    };
    tick();
    const id = window.setInterval(tick, clickOn ? SCHEDULER_MS : 100);
    return () => { window.clearInterval(id); setFollowing(false); setBeat(null); };
  }, [mode, anchors, timings, video, clickOn]);

  // ---- 맞춤점 저장(한 번에 하나씩, rev 낙관적 잠금) ----
  const flushAnchors = useCallback(() => {
    const sid = songIdRef.current;
    const scoreIdNow = scoreRef.current?.id;
    const mine = uidRef.current;
    const signal = loadScope.current?.signal;
    if (!sid || !scoreIdNow || !mine || !signal || signal.aborted || anchorFlight.current) return;
    const live = () => !signal.aborted && songIdRef.current === sid && scoreRef.current?.id === scoreIdNow && uidRef.current === mine;
    setAnchorSave('saving');
    anchorFailed.current = false;
    anchorFlight.current = (async () => {
      let outcome: AnchorSave = 'saved';
      let tries = 0;
      try {
        while (anchorDirty.current && live()) {
          anchorDirty.current = false;
          const snapshot = anchorsRef.current;
          try {
            const res = await apiClient.scores.putAnchors(sid, { rev: linkRev.current, anchors: snapshot }, signal);
            if (!live()) return;
            linkRev.current = res.link.rev;
          } catch (error) {
            if (!live()) return;
            anchorDirty.current = true;
            const status = (error as { status?: number })?.status;
            if (status === 409 && tries++ < 3) {
              // 다른 곳에서 먼저 고쳤다: 서버 rev만 다시 받고 지금 맞춤점을 다시 보낸다
              const cur = await apiClient.scores.songLink(sid, signal);
              if (!live()) return;
              if (cur.link?.scoreId !== scoreIdNow) throw error;
              linkRev.current = cur.link.rev;
              putSectionsState(cur.link.sections);
              continue;
            }
            throw error;
          }
        }
        if (live()) writeBackup(backupKey(mine, sid, scoreIdNow), null);
      } catch {
        if (!live()) return;
        outcome = 'failed';
        anchorFailed.current = true;
        writeBackup(backupKey(mine, sid, scoreIdNow), anchorsRef.current);
      }
      if (live()) setAnchorSave(outcome);
    })().finally(() => {
      if (signal.aborted) return;
      anchorFlight.current = undefined;
      // 실패한 뒤에는 저절로 다시 보내지 않는다(`다시 시도`를 눌렀을 때만). 보내는 동안 새로 찍은 맞춤점만 이어서 보낸다
      if (anchorDirty.current && !anchorFailed.current) flushAnchors();
    });
  }, [putSectionsState]);

  // ---- 연결을 읽고 쓰는 그 밖의 일. 맞춤점과 구간이 같은 연결 rev를 쓰므로 맞춤점 저장과 겹치지 않게 차례를 기다린다 ----
  /** 곡·악보·계정이 바뀌어 버린 일은 undefined */
  const withLink = useCallback(async <T,>(job: (scope: { sid: string; scoreId: string; signal: AbortSignal; live: () => boolean }) => Promise<T>): Promise<T | undefined> => {
    const sid = songIdRef.current;
    const scoreId = scoreRef.current?.id;
    const mine = uidRef.current;
    const signal = loadScope.current?.signal;
    if (!sid || !scoreId || !mine || !signal) return undefined;
    const live = () => !signal.aborted && songIdRef.current === sid && scoreRef.current?.id === scoreId && uidRef.current === mine;
    while (live() && anchorFlight.current) await anchorFlight.current;
    if (!live()) return undefined;
    const run = job({ sid, scoreId, signal, live });
    anchorFlight.current = run.then(() => undefined, () => undefined).finally(() => {
      if (signal.aborted) return;
      anchorFlight.current = undefined;
      if (anchorDirty.current && !anchorFailed.current) flushAnchors();
    });
    const out = await run;
    return live() ? out : undefined;
  }, [flushAnchors]);

  const adoptLink = useCallback((link: SongScoreLinkDto) => {
    linkRev.current = link.rev;
    putSectionsState(link.sections);
    if (anchorDirty.current) return; // 아직 못 보낸 맞춤점은 이 기기 것을 남긴다
    anchorsRef.current = link.anchors;
    setAnchors(link.anchors);
  }, [putSectionsState]);

  /** 곡 연결의 맞춤점·구간·rev를 서버에서 다시 읽는다(마디 합치기로 옮겨졌을 때) */
  const refreshLink = useCallback(() => withLink(async ({ sid, scoreId, signal, live }) => {
    try {
      const res = await apiClient.scores.songLink(sid, signal);
      if (live() && res.link?.scoreId === scoreId) adoptLink(res.link);
    } catch { /* 다음 저장 때 충돌 처리로 다시 읽는다 */ }
  }), [withLink, adoptLink]);

  /** 구간 목록 저장. 성공이면 null, 실패면 문구, 화면이 바뀌어 버렸으면 undefined */
  const writeSections = (change: (list: ScoreSection[]) => ScoreSection[]) => withLink(async ({ sid, scoreId, signal, live }): Promise<string | null> => {
    const next = change(sectionsRef.current);
    try {
      const res = await apiClient.scores.putSections(sid, { scoreId, scoreRev: scoreRef.current?.rev ?? 0, rev: linkRev.current, sections: next }, signal);
      if (live()) adoptLink(res.link);
      return null;
    } catch (error) {
      // 충돌이면 서버 것을 다시 읽어 두고 사용자가 다시 누를 때만 저장한다. 응답만 못 받은 저장은 이미 된 것으로 본다
      try {
        const fresh = await apiClient.scores.songLink(sid, signal);
        if (live() && fresh.link?.scoreId === scoreId) {
          adoptLink(fresh.link);
          const latest = fresh.score;
          if (latest) setScore((s) => (s && s.id === latest.id && s.rev < latest.rev ? latest : s));
          if (sameSections(fresh.link.sections ?? [], next)) return null;
        }
      } catch { /* 다시 읽지 못해도 원래 실패를 알린다 */ }
      return t((error as { status?: number })?.status === 409 ? 'score.section.conflict' : 'score.section.saveFailed');
    }
  });
  const draftSection = (): SectionDraft | null => {
    const range = loopRange && !matchSection(views, loopRange.from + 1, loopRange.to + 1, null) ? loopRange : { from: cur, to: cur };
    const startMeasureId = idAt(range.from), endMeasureId = idAt(range.to);
    return startMeasureId && endMeasureId ? { id: crypto.randomUUID(), startMeasureId, endMeasureId, from: range.from + 1, to: range.to + 1 } : null;
  };
  const saveSection = async ({ id, startMeasureId, endMeasureId }: SectionDraft, name: string) => {
    const failed = await writeSections((list) => [...list.filter((s) => s.id !== id), { id, name, startMeasureId, endMeasureId }]);
    if (failed === null) { setSectionId(id); setLoopA(startMeasureId); setLoopB(endMeasureId); setLoopOn(true); }
    return failed ?? null;
  };
  const updateSection = async () => {
    const startMeasureId = loopRange && idAt(loopRange.from), endMeasureId = loopRange && idAt(loopRange.to);
    if (!sectionPicked || !startMeasureId || !endMeasureId) return null;
    return await writeSections((list) => list.map((s) => (s.id === sectionPicked ? { ...s, startMeasureId, endMeasureId } : s))) ?? null;
  };
  const deleteSection = async () => {
    if (!sectionPicked) return null;
    return await writeSections((list) => list.filter((s) => s.id !== sectionPicked)) ?? null;
  };

  useEffect(() => {
    // 복구한 악보가 렌더된 뒤 저장에 쓰는 scoreRef를 읽는다.
    if (!scoreId || anchorRecovery.current !== scoreId) return;
    anchorRecovery.current = null;
    anchorDirty.current = true;
    flushAnchors();
  }, [scoreId, uid, songId, flushAnchors]);

  const commitAnchors = (next: ScoreAnchorDto[], undoFrom?: ScoreAnchorDto[], text?: string) => {
    anchorsRef.current = next;
    setAnchors(next);
    anchorDirty.current = true;
    if (uid && songId && scoreId) writeBackup(backupKey(uid, songId, scoreId), next);
    flushAnchors();
    if (text) {
      setNotice({
        text,
        undo: undoFrom ? () => { setNotice(null); commitAnchors(undoFrom); } : undefined,
      });
    }
  };

  // 곡이 아직 계정에 없을 때 찍은 첫 맞춤점: 곡을 저장하고 악보를 연결한 뒤 같은 시각으로 찍는다
  const pendingMark = useRef<{ sec: number; scoreId: string } | null>(null);
  const [savingSong, setSavingSong] = useState(false);
  const applyMark = (sec: number, savedSong: boolean) => {
    const index = anchors.length === 0 ? 0 : cur;
    const target = timings[index];
    if (!target) return;
    const done = upsertAnchor(timings, anchors, target.id, sec);
    if (!done) return;
    if (anchors.length === 0) setCur(0);
    const marked = done.dropped > 0 ? t('score.sync.dropped', { n: done.dropped }) : t('score.sync.marked', { n: done.anchors.length });
    commitAnchors(done.anchors, anchors, savedSong ? t('score.sync.songSaved') + ' · ' + marked : marked);
  };
  const mark = () => {
    if (!timings.length) return;
    if (songId) { applyMark(video.getTime(), false); return; }
    if (!ensureSong || !scoreId || savingSong) return;
    pendingMark.current = { sec: video.getTime(), scoreId };
    setSavingSong(true);
    void ensureSong().catch(() => {
      pendingMark.current = null;
      setSavingSong(false);
      setNotice({ text: t('score.sync.songFailed') });
    });
  };
  useEffect(() => {
    const pending = pendingMark.current;
    if (!pending || !songId || loadedFor !== songId || loading || !score || score.id !== pending.scoreId || !timings.length) return;
    pendingMark.current = null;
    setSavingSong(false);
    applyMark(pending.sec, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songId, loadedFor, loading, score, timings.length]);
  const nudge = (measureId: string, delta: number) => {
    const next = nudgeAnchor(timings, anchors, measureId, delta);
    if (next) commitAnchors(next);
  };
  const dropAnchor = (measureId: string) => commitAnchors(removeAnchor(anchors, measureId), anchors, t('score.anchors.removed'));

  // PLAYER에 넘기는 동작: 늘 최신 상태로 부르도록 ref를 거친다(참조는 한 번 만든 것을 그대로 쓴다)
  const actImpl = useRef<ScoreTransportActions | null>(null);
  actImpl.current = {
    togglePlay: toggleMetro, prev: () => { if (cur > 0) go(cur - 1); }, next: () => { if (cur < total - 1) go(cur + 1); }, toLoopStart, setPoint, nudgePoint,
    clearLoop, toggleLoop, selectSection, stepSection: goSection, draftSection, saveSection, updateSection, deleteSection, nextBpm: () => pickBpm(nextCycleBpm(bpm, baseBpm)), toggleClick, toggleCountIn: () => setCountIn((v) => !v), mark,
  };
  const act = useMemo<ScoreTransportActions>(() => ({
    togglePlay: () => actImpl.current?.togglePlay(),
    prev: () => actImpl.current?.prev(),
    next: () => actImpl.current?.next(),
    toLoopStart: () => actImpl.current?.toLoopStart(),
    setPoint: (w) => actImpl.current?.setPoint(w),
    nudgePoint: (w, d) => actImpl.current?.nudgePoint(w, d),
    clearLoop: () => actImpl.current?.clearLoop(),
    toggleLoop: () => actImpl.current?.toggleLoop(),
    selectSection: (w) => actImpl.current?.selectSection(w),
    stepSection: (step) => actImpl.current?.stepSection(step) ?? null,
    draftSection: () => actImpl.current?.draftSection() ?? null,
    saveSection: async (draft, name) => await actImpl.current?.saveSection(draft, name) ?? null,
    updateSection: async () => await actImpl.current?.updateSection() ?? null,
    deleteSection: async () => await actImpl.current?.deleteSection() ?? null,
    nextBpm: () => actImpl.current?.nextBpm(),
    toggleClick: () => actImpl.current?.toggleClick(),
    toggleCountIn: () => actImpl.current?.toggleCountIn(),
    mark: () => actImpl.current?.mark(),
  }), []);
  const practiceReady = Boolean(uid) && me?.limits?.scores !== false && !phase && !loading && !failure && Boolean(score) && hasMeasures;
  const beatNow = beat && !beat.countIn ? beat.beat : 0;
  const markDisabled = (!songId && !ensureSong) || savingSong;
  const sectionBlock = !songId ? 'song' : sections.length >= SECTION_MAX ? 'full' : null;
  const markMeasure = anchors.length === 0 ? 1 : cur + 1;
  const anchorSec = nearestAnchorAtOrBefore(timings, anchors, cur)?.videoSec ?? null;
  useEffect(() => {
    if (!onTransport) return;
    onTransport(practiceReady ? {
      mode, running, cur: cur + 1, total, beat: beatNow, clickOn, countIn, loops,
      loop: { a: loopAi === null ? null : loopAi + 1, b: loopBi === null ? null : loopBi + 1, on: loopActive },
      sections: views, sectionNow, sectionPicked, sectionBlock,
      bpm: Math.round(bpm), baseBpm, mark: { disabled: markDisabled, measure: markMeasure, anchorSec }, act,
    } : null);
  }, [onTransport, practiceReady, mode, running, cur, total, beatNow, clickOn, countIn, loops, loopAi, loopBi, loopActive, views, sectionNow, sectionPicked, sectionBlock, bpm, baseBpm, markDisabled, markMeasure, anchorSec, act]);
  useEffect(() => () => onTransport?.(null), [onTransport]);

  // ---- 바로 고치기 ----
  const openFix = (measureId: string) => {
    const signal = loadScope.current?.signal;
    if (!uid || !scoreId || !signal || signal.aborted || tabSaving.current) return;
    stopMetro();
    video.pause();
    setNotice(null);
    setFix({ uid, songId, scoreId, measureId, signal });
  };
  const isCurrentFix = useCallback((session: FixSession) =>
    !session.signal.aborted && session.uid === uidRef.current && session.songId === songIdRef.current &&
    session.scoreId === scoreRef.current?.id, []);
  const onFixSaved = useCallback((next: ScoreDto, relocated: ScoreRelocatedDto) => {
    if (!fix || !isCurrentFix(fix)) return;
    setScore(next);
    if (relocated && (relocated.anchorsMoved || relocated.anchorsDropped || relocated.sectionsMoved || relocated.sectionsDropped)) void refreshLink();
  }, [fix, isCurrentFix, refreshLink]);
  const onFixClosed = (result: QuickFixResult) => {
    if (!fix || !isCurrentFix(fix)) return;
    setFix(null);
    window.setTimeout(() => { if (isCurrentFix(fix)) fixButton.current?.focus(); }, 0);
    if (!result.changed) return;
    const undo = () => {
      const latest = scoreRef.current;
      if (!latest || !isCurrentFix(fix)) return;
      setNotice(null);
      void apiClient.scores.putLayout(fix.scoreId, { rev: latest.rev, layout: result.before }, fix.signal)
        .then((res) => {
          if (!isCurrentFix(fix)) return;
          setScore(res.score);
          void refreshLink();
        })
        .catch(() => { if (isCurrentFix(fix)) setNotice({ text: t('score.fail.save') }); });
    };
    setNotice({
      text: result.later ? t('score.snack.later', { n: result.measureNumber }) : t('score.snack.fixed', { n: result.measureNumber }),
      undo,
    });
  };

  const pick = (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (file) void runJob((s, onPhase) => importScoreFile(file, s, onPhase));
  };
  const retry = () => {
    if (failure?.score) void runJob((s, onPhase) => cutExistingScore(failure.score as ScoreDto, s, onPhase));
    else fileInput.current?.click();
  };
  const unlink = async () => {
    closeMenu();
    if (!songId) return;
    try {
      await apiClient.scores.unlink(songId);
      stopMetro(); setNotice(null); setScore(null); setJustCut(false); setAnchors([]); anchorsRef.current = []; putSectionsState([]);
    } catch { setNotice({ text: t('score.fail.upload') }); }
  };
  const closeHint = async () => {
    if (!score?.layout) return;
    setJustCut(false);
    try {
      const saved = await apiClient.scores.putLayout(score.id, { rev: score.rev, layout: dismissHint(score.layout) });
      setScore(saved.score);
    } catch { /* 안내만 닫는 일이라 저장이 안 돼도 이번 화면에서는 닫힌 채로 둔다 */ }
  };

  // NOTES에도 저장: 노트북 고르기
  const openNotes = async () => {
    setMenuView('notes');
    setFoldersFail(false);
    if (folders) return;
    const mySeq = seq.current;
    try {
      const list = await apiClient.noteWorkspace.listNoteFolders();
      if (mySeq === seq.current) setFolders(list);
    } catch { if (mySeq === seq.current) setFoldersFail(true); }
  };
  const saveToNotes = async (folder: NoteFolderDto | null) => {
    if (!score) return;
    const mySeq = seq.current;
    closeMenu();
    try {
      const res = await apiClient.scores.copyToNotes(score.id, { folderId: folder?.id ?? null });
      if (mySeq !== seq.current) return;
      setScore((s) => (s ? { ...s, noteFileId: res.fileId } : s));
      setNoteDocId(res.docId);
      setNotice({
        text: folder ? t('score.notes.saved', { name: folder.name }) : t('score.notes.savedNone'),
        href: '/note.html?doc=' + encodeURIComponent(res.docId), linkLabel: t('score.notes.open'),
      });
    } catch (error) {
      if (mySeq !== seq.current) return;
      setNotice({ text: classifyScoreError(error) === 'tier' ? t('score.fail.tier') : t('score.notes.fail') });
    }
  };

  const locked = me?.limits?.scores === false;
  const input = <input ref={fileInput} type="file" accept={SCORE_ACCEPT} hidden id="scoreFileInput"
    onChange={(event) => pick(event.target.files?.[0])} />;

  // 맞춤점 목록 창은 최상위 레이어라 창 밖 안내를 가린다. 되돌리기를 창 안에 둔다
  const inSheet = menuOpen && menuView === 'anchors';
  const noticeLine = notice && <p role="status" className={inSheet ? styles.sheetNotice : styles.notice} id="scoreNotice">
    <span>{notice.text}</span>
    {notice.undo && <button type="button" className={styles.textBtn} onClick={notice.undo}>{t('score.undo')}</button>}
    {notice.href && <Link className={styles.textBtn} to={notice.href}>{notice.linkLabel}</Link>}
  </p>;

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
    const lay = score.layout;
    const review = lay ? activeReview(lay).length : 0;
    const full = '/score.html?id=' + encodeURIComponent(score.id) + '&return=' + encodeURIComponent(returnUrl(score.id));
    const now = order[cur] ?? null;
    const timing = timings[cur];
    const noteSaved = Boolean(score.noteFileId);
    const anchorList = [...anchors].map((a) => ({ a, n: (order.findIndex((m) => m.measure.id === a.measureId)) + 1 }))
      .filter((x) => x.n > 0).sort((x, y) => x.n - y.n);

    let status: string;
    if (audioFail) status = t('score.state.audioFail');
    else if (anchorSave === 'failed') status = t('score.sync.failed');
    else if (running) status = beat?.countIn ? t('score.state.countIn') : t('score.state.running', { bpm: Math.round(bpm) });
    else if (mode === 'sync') {
      status = !songId ? (ensureSong ? t('score.sync.firstNoSong') : t('score.sync.needSong')) : anchors.length === 0 ? t('score.sync.first')
        : anchorSave === 'saving' ? t('score.sync.saving') : following ? t('score.sync.following', { n: anchors.length }) : t('score.sync.saved', { n: anchors.length });
    } else status = review > 0 ? t('score.status.review', { n: review }) : t('score.status.ok');

    body = <>
      <div className={styles.head}>
        {hasMeasures && <ModeSwitch mode={mode} onChange={(m) => {
          if (m === mode) return;
          closeSyncAudio(); setAudioFail(false); setMode(m); setClickPref(null);
        }} />}
        <div className={styles.headTools}>
        <div className={styles.tempoWrap} ref={tempoRef}>
          <button type="button" ref={tempoButton} className={styles.tempoBtn} id="scoreTempoBtn" aria-expanded={tempoOpen} aria-haspopup="dialog"
            aria-label={t('score.tempo.aria')} data-align-group="scoreHead:center-y"
            onClick={() => setTempoOpen((v) => !v)}>{t('score.tempo.label', { bpm: tempo.base.bpm, num: tempo.base.num, den: tempo.base.den })}</button>
          {tempoOpen && <TempoPopover score={score} practice={mode === 'metro' && hasMeasures ? { bpm: Math.round(bpm), base: baseBpm, pick: pickBpm, reset: resetBpm } : null}
            onSaved={(saved) => { stopMetro(); setScore(saved); setNotice({ text: t('score.tempo.saved') }); closeTempo(); }} />}
        </div>
        {now && <IconButton ref={fixButton} icon="edit" size={44} label={t('score.practice.fix', { n: now.number })} id="scoreFixBtn"
          data-align-group="scoreHead:center-y" onClick={() => openFix(now.measure.id)} />}
        <IconButton icon="more" size={44} label={t('score.menu.aria')} id="scoreMoreBtn" aria-expanded={menuOpen} aria-haspopup="dialog"
          data-align-group="scoreHead:center-y" onClick={() => { setMenuOpen(true); setMenuView('main'); }} />
        </div>
      </div>
      {menuOpen && menuView === 'main' && <Sheet key="main" id="scoreMoreSheet" title={t('score.more.title')} closeLabel={t('practice.recPopClose')} onClose={closeMenu}>
        <p className={styles.sheetMeta} id="scoreMeta"><b>{score.title}</b> {t('score.meta', { pages: score.pageCount ?? lay?.pages.length ?? 0, measures: total })}</p>
        <Link className={styles.sheetRow} to={full}><span>{t('score.menu.full')}</span>{review > 0 && <small>{t('score.more.review', { n: review })}</small>}</Link>
        <Link className={styles.sheetRow} to={full + '&tab=tempo'}><span>{t('score.menu.tempo')}</span><small>{tempo.base.num}/{tempo.base.den} · ♩{tempo.base.bpm}</small></Link>
        <button type="button" className={styles.sheetRow} aria-pressed={tabOnly} id="scoreTabOnly" onClick={toggleTabOnly}>
          <span>{t('score.menu.tabOnly')}</span><small>{tabOnly ? t('score.on') : t('score.off')}</small></button>
        {songId && <button type="button" className={styles.sheetRow} id="scoreAnchorsBtn" onClick={() => setMenuView('anchors')}>
          <span>{t('score.more.anchors')}</span><small>{t('score.more.count', { n: anchors.length })}</small></button>}
        <button type="button" className={styles.sheetRow} aria-pressed={clickOn} id="scoreClickRow" onClick={toggleClick}>
          <span>{t('score.menu.click')}</span><small>{clickOn ? t('score.on') : t('score.off')}</small></button>
        <button type="button" className={styles.sheetRow} aria-pressed={countIn} id="scoreCountInRow" onClick={() => setCountIn((v) => !v)}>
          <span>{t('score.menu.countIn')}</span><small>{countIn ? t('score.on') : t('score.off')}</small></button>
        {noteSaved
          ? <Link className={styles.sheetRow} to={noteDocId ? '/note.html?doc=' + encodeURIComponent(noteDocId) : '/notes.html'}>{t('score.menu.notesOpen')}</Link>
          : <button type="button" className={styles.sheetRow} id="scoreSaveNotes" onClick={() => void openNotes()}>{t('score.menu.notes')}</button>}
        <button type="button" className={styles.sheetRow} onClick={() => { closeMenu(); fileInput.current?.click(); }}>{t('score.menu.replace')}</button>
        {songId && <button type="button" className={styles.sheetRow} data-danger="true" onClick={() => void unlink()}>{t('score.menu.unlink')}</button>}
      </Sheet>}
      {menuOpen && menuView === 'anchors' && <Sheet key="anchors" id="scoreAnchorList" title={t('score.more.anchors')} closeLabel={t('practice.recPopClose')} onClose={closeMenu}
        footer={<button type="button" className={controls.ghost} onClick={() => setMenuView('main')}>{t('score.back')}</button>}>
        {mode === 'sync' && <div className={styles.anchorRow}>
          <span>{t('score.anchors.pick')}</span>
          <IconButton icon="prev" size={44} label={t('score.nav.prev')} disabled={cur <= 0} onClick={() => go(cur - 1)} id="scoreAnchorPrev" />
          <span className={styles.pos} id="scorePos">{t('score.nav.pos', { n: cur + 1, total })}</span>
          <IconButton icon="disclosure" size={44} label={t('score.nav.next')} disabled={cur >= total - 1} onClick={() => go(cur + 1)} id="scoreAnchorNext" />
        </div>}
        {anchorList.length === 0 && <p className={styles.sheetMeta}>{t('score.anchors.empty')}</p>}
        {anchorList.map(({ a, n }) => <div key={a.measureId} className={styles.anchorRow} data-anchor={a.measureId}>
          <button type="button" className={styles.anchorGo} onClick={() => { go(n - 1); closeMenu(); }}>{t('score.anchors.row', { n, time: formatSec(a.videoSec) })}</button>
          <button type="button" className={controls.round} aria-label={t('score.sync.earlier')} onClick={() => nudge(a.measureId, -NUDGE_SEC)}>−</button>
          <button type="button" className={controls.round} aria-label={t('score.sync.later')} onClick={() => nudge(a.measureId, NUDGE_SEC)}>+</button>
          <IconButton icon="delete" size={44} label={t('score.anchors.remove', { n })} onClick={() => dropAnchor(a.measureId)} />
        </div>)}
        {noticeLine}
      </Sheet>}
      {menuOpen && menuView === 'notes' && <Sheet key="notes" id="scoreNotesPick" title={t('score.notes.title')} closeLabel={t('practice.recPopClose')} onClose={closeMenu}
        footer={<button type="button" className={controls.ghost} onClick={() => setMenuView('main')}>{t('score.back')}</button>}>
        {foldersFail && <p role="alert" className={styles.err}>{t('score.notes.fail')}</p>}
        {!folders && !foldersFail && <p role="status" className={styles.sheetMeta}>{t('score.loading')}</p>}
        {folders && <>
          {folders.map((f) => <button key={f.id} type="button" className={styles.sheetRow} onClick={() => void saveToNotes(f)}>{f.name}</button>)}
          <button type="button" className={styles.sheetRow} onClick={() => void saveToNotes(null)}>{t('score.notes.none')}</button>
        </>}
      </Sheet>}
      {justCut && lay && !lay.hintDismissed && total > 0 && <div className={styles.hint} role="group" aria-label={t('score.hint.aria')} id="scoreHint">
        <p>{review > 0 ? t('score.hint.review', { measures: total, review }) : t('score.hint.clean', { measures: total })}</p>
        <Link className={styles.textBtn} to={full}>{t('score.hint.open')}</Link>
        <IconButton icon="close" label={t('score.hint.close')} onClick={() => void closeHint()} />
      </div>}
      {total === 0
        ? <div className={styles.empty}>
          <p role="status" className={styles.line}>{t('score.zero.title')}</p>
          <Link className={styles.outlineBtn} to={full} id="scoreManualCut">{t('score.zero.manual')}</Link>
        </div>
        : <>
          <ScoreStrip cache={cache} order={order} cur={cur} beat={beat?.beat ?? 0} beats={timing?.num ?? 0}
            beatOn={Boolean(beat) && (running || following)}
            onPick={go} tabOnly={tabOnly} />
          <p role="status" className={styles.statusLine} id="scoreStatus">{status}</p>
          {anchorSave === 'failed' && <button type="button" className={styles.textBtn} onClick={() => { anchorDirty.current = true; anchorFailed.current = false; flushAnchors(); }}>{t('score.save.retry')}</button>}
        </>}
      {fix && cache && isCurrentFix(fix) && <ScoreQuickFixDialog score={score} cache={cache} measureId={fix.measureId}
        signal={fix.signal} returnTo={returnUrl(score.id)} onSaved={onFixSaved} onClose={onFixClosed} />}
    </>;
  }

  return <section id="scorePanel" className={styles.card} aria-label={t('score.card.aria')} role="tabpanel" aria-labelledby="playerTab-score"
    tabIndex={-1}>
    {input}
    {body}
    {!inSheet && noticeLine}
  </section>;
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }): React.ReactElement {
  const items: Array<{ id: Mode; label: string }> = [
    { id: 'metro', label: t('score.mode.metro') },
    { id: 'sync', label: t('score.mode.sync') },
  ];
  const onKey = (event: React.KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const target = items[(index + step + items.length) % items.length];
    onChange(target.id);
    document.getElementById('scoreMode-' + target.id)?.focus();
  };
  return <div className={controls.seg} role="radiogroup" aria-label={t('score.mode.aria')} data-align-group="scoreHead:center-y">
    {items.map((item, index) => (
      <button key={item.id} type="button" role="radio" id={'scoreMode-' + item.id} aria-checked={mode === item.id}
        tabIndex={mode === item.id ? 0 : -1} onClick={() => onChange(item.id)} onKeyDown={(event) => onKey(event, index)}>{item.label}</button>
    ))}
  </div>;
}

function TempoPopover({ score, practice, onSaved }: {
  score: ScoreDto;
  /** 메트로놈의 연습 BPM(저장하지 않는다). 영상 맞춤이면 null */
  practice: { bpm: number; base: number; pick: (bpm: number) => void; reset: () => void } | null;
  onSaved: (next: ScoreDto) => void;
}): React.ReactElement {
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
    {practice && <div className={styles.practiceBpm} role="group" aria-label={t('score.tempo.practice')}>
      <span>{t('score.tempo.practice')}</span>
      <button type="button" className={controls.round} id="scoreBpmDown" aria-label={t('score.tp.bpmDown')}
        disabled={clampPracticeBpm(practice.bpm - BPM_STEP, practice.base) >= practice.bpm} onClick={() => practice.pick(practice.bpm - BPM_STEP)}>−</button>
      <button type="button" className={styles.bpmReset} id="scoreBpm" aria-label={`${practice.bpm} BPM · ${t('score.tp.bpmReset')}`} onClick={practice.reset}>{practice.bpm}</button>
      <button type="button" className={controls.round} id="scoreBpmUp" aria-label={t('score.tp.bpmUp')}
        disabled={clampPracticeBpm(practice.bpm + BPM_STEP, practice.base) <= practice.bpm} onClick={() => practice.pick(practice.bpm + BPM_STEP)}>+</button>
    </div>}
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
