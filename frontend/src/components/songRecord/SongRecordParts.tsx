// frontend/src/components/songRecord/SongRecordParts.tsx
// PLAYER와 TRAILS가 함께 쓰는 테이크 행·비교·세션 목록(DCR_구현명세.md §5)
import React, { useEffect, useId, useRef, useState } from 'react';
import { IconButton, NavIcon } from '../common/IconButton';
import controls from '../common/controls.module.css';
import { auth, useAuth } from '../../lib/auth';
import { apiClient, SongSessionDto, TakeDto } from '../../lib/apiClient';
import { fmtSec } from '../../lib/community.mts';
import { drive } from '../../lib/drive';
import { t } from '../../lib/i18n.mts';
import { loadTakeAudio } from '../../lib/takeAudio';
import { PracticeSessionCard } from './PracticeSessionCard';
import { BARS, fmtTakeWhen, TakeCompare, Wave } from './TakeCompare';
import type { SessionCallbacks } from './useSessionActions';
import { fromSongSession, deleteConfirmText } from '../../lib/episode.mts';
import styles from './SongRecordParts.module.css';

export function fmtDuration(sec?: number | null): string {
  const n = Number(sec) || 0;
  if (n <= 0) return t('record.durZero');
  if (n < 60) return t('record.durSec', { n });
  if (n < 3600) return t('record.durMin', { m: Math.round(n / 60) });
  const h = Math.floor(n / 3600);
  const m = Math.round((n % 3600) / 60);
  return m > 0 ? t('record.durHourMin', { h, m }) : t('record.durHour', { h });
}

/** 녹음한 순서대로 1부터 */
export function takeNumbers(takes: TakeDto[]): Map<string, number> {
  const sorted = [...takes].sort((x, y) => Date.parse(x.recordedAt) - Date.parse(y.recordedAt));
  return new Map(sorted.map((take, index) => [take.id, index + 1]));
}

const takeName = (take: TakeDto, no: number) => [t('record.takeNo', { n: no }), take.partName].filter(Boolean).join(' · ');

// ── A/B 비교 고르기

export interface TakePicks {
  on: boolean;
  a?: TakeDto;
  b?: TakeDto;
  toggle: () => void;
  reset: () => void;
  pick: (takeId: string) => void;
}

/** 최대 두 개. 지운 테이크의 자리만 비고, 셋째를 고르면 먼저 고른 것이 빠진다 */
export function useTakePicks(takes: TakeDto[]): TakePicks {
  const [on, setOn] = useState(false);
  const [slots, setSlots] = useState<[string, string]>(['', '']);
  const a = takes.find((it) => it.id === slots[0]);
  const b = takes.find((it) => it.id === slots[1]);
  return {
    on, a, b,
    toggle: () => { setOn(!on); setSlots(['', '']); },
    reset: () => { setOn(false); setSlots(['', '']); },
    pick: (id) => setSlots((prev) => {
      const [x, y] = prev.map((it) => (takes.some((take) => take.id === it) ? it : ''));
      if (x === id) return ['', y];
      if (y === id) return [x, ''];
      if (!x) return [id, y];
      return y ? [y, id] : [x, id];
    }),
  };
}

/** onToggle에서 펼친 테이크를 접는다. 비교를 끝냈을 때 예전 펼침이 되살아나지 않는다 */
export function CompareButton({ picks, count, id, onToggle }: {
  picks: TakePicks;
  count: number;
  id: string;
  onToggle: () => void;
}): React.ReactElement | null {
  if (count < 2 && !picks.on) return null;
  return (
    <button type="button" id={id} className={styles.textBtn} aria-pressed={picks.on}
      onClick={() => { onToggle(); picks.toggle(); }}>
      {t(picks.on ? 'record.compareDone' : 'record.compare')}
    </button>
  );
}

export function CompareArea({ picks, numbers }: { picks: TakePicks; numbers: Map<string, number> }): React.ReactElement | null {
  const { a, b } = picks;
  if (!picks.on) return null;
  if (!a || !b) {
    return <p className={`compare-hint ${styles.compareHint}`} role="status">{t('record.comparePick', { n: a || b ? 1 : 0 })}</p>;
  }
  return (
    <div className={styles.compareArea}>
      <TakeCompare key={`${a.id}:${b.id}`} first={a} recent={b}
        names={[takeName(a, numbers.get(a.id) ?? 1), takeName(b, numbers.get(b.id) ?? 1)]} />
    </div>
  );
}

// ── 테이크 행

export interface TakeItemRowProps {
  take: TakeDto;
  no: number;
  open: boolean;
  onToggle: (takeId: string) => void;
  /** 비교 중(picks.on)이면 행을 눌러 고르기만 한다 */
  picks?: TakePicks;
  /** PLAYER만: 이 녹음이 속한 세션의 ⋯. TRAILS는 세션 머리에 있다 */
  onMore?: (opener: HTMLElement) => void;
  onDeleted: (takeId: string) => void;
  onCompleted?: (take: TakeDto) => void;
}

export function TakeItemRow({ take, no, open, onToggle, picks, onMore, onDeleted, onCompleted }: TakeItemRowProps): React.ReactElement {
  const bodyId = useId();
  const picking = Boolean(picks?.on);
  const slot = !picking ? '' : picks?.a?.id === take.id ? 'A' : picks?.b?.id === take.id ? 'B' : '';
  const expanded = open && !picking;
  const [completed, setCompleted] = useState(Boolean(take.completed));
  const [prevTakeCompleted, setPrevTakeCompleted] = useState(take.completed);
  const [deleting, setDeleting] = useState(false);
  /** 다시 그려지기 전에 또 눌러도 한 번만 묻는다 */
  const removing = useRef(false);
  const completeSeq = useRef(0);
  const ownerUid = useAuth().user?.id;
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const isCurrent = () => alive.current && ownerUid === auth.getUser()?.id;

  // 렌더 타임 동기 정규화 (docs/rules/frontend-state.md §2)
  if (take.completed !== prevTakeCompleted) {
    setPrevTakeCompleted(take.completed);
    setCompleted(Boolean(take.completed));
  }

  const toggleComplete = async () => {
    const next = !completed;
    const mine = ++completeSeq.current;
    setCompleted(next);
    try {
      const res = await apiClient.takes.toggleComplete(take.id, next);
      if (!isCurrent() || mine !== completeSeq.current) return;
      setCompleted(Boolean(res.take.completed));
      onCompleted?.(res.take);
    } catch (err: any) {
      if (!isCurrent() || mine !== completeSeq.current) return;
      setCompleted(!next);
      window.alert(err?.message || t('episode.err.generic'));
    }
  };

  const remove = async () => {
    if (removing.current) return;
    removing.current = true;
    setDeleting(true);
    const cancel = () => { removing.current = false; setDeleting(false); };
    // D7: 공유 영향을 최대 3초 확인한다. 실패·시간 초과면 기본 문구로 진행
    const impact = await apiClient.community.shareImpactOrNull({ takeId: take.id });
    if (!isCurrent()) return;
    if (!window.confirm(deleteConfirmText('take', impact))) { cancel(); return; }
    try {
      await apiClient.takes.remove(take.id);
      if (isCurrent()) onDeleted(take.id);
    } catch (err: any) {
      if (!isCurrent()) return;
      window.alert(err?.message || t('record.deleteTakeFailed'));
      cancel();
    }
  };

  const name = takeName(take, no);
  return (
    <div className={`take-row ${styles.takeRow}`} data-take-id={take.id}>
      <button
        type="button"
        className={`take-head ${styles.takeHead}`}
        {...(picking
          ? { 'aria-pressed': slot !== '', onClick: () => picks?.pick(take.id) }
          : { 'aria-expanded': expanded, 'aria-controls': bodyId, onClick: () => onToggle(take.id) })}
      >
        {picking && <i className={styles.pickMark} data-on={slot !== '' || undefined}>{slot}</i>}
        <span>
          <b>{name}</b>
          <small>{fmtTakeWhen(take.recordedAt)}{completed ? ` · ${t('record.btnCompleted')}` : ''}</small>
        </span>
        <em>{fmtSec(take.durationSec || 0)}</em>
      </button>
      <div id={bodyId} hidden={!expanded}>
        {expanded && (
          <TakePlayer
            take={take}
            action={(
              <button type="button" className={`btnComplete ${controls.chip}`} aria-pressed={completed} onClick={() => void toggleComplete()}>
                {completed ? t('record.btnCompleted') : t('record.btnComplete')}
              </button>
            )}
            start={onMore && (
              <IconButton icon="more" size={44} className="btnMore" label={t('record.sessionMore')} aria-haspopup="dialog"
                onClick={(event) => onMore(event.currentTarget)} />
            )}
            end={(
              <IconButton icon="delete" size={44} className="btnDelete" label={t('record.deleteTake', { name })} disabled={deleting}
                onClick={() => void remove()} />
            )}
          />
        )}
      </div>
    </div>
  );
}

/** 펼친 테이크 한 건의 파형과 재생. 접으면 내려가 소리와 주소가 함께 정리된다 */
function TakePlayer({ take, action, start, end }: {
  take: TakeDto;
  action: React.ReactNode;
  start: React.ReactNode;
  end: React.ReactNode;
}): React.ReactElement {
  const audioRef = useRef<HTMLAudioElement>(null);
  const control = useRef(new AbortController());
  const pending = useRef<Promise<void> | null>(null);
  const starting = useRef(false);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState('');

  const unload = (audio: HTMLAudioElement | null) => {
    pending.current = null;
    if (!audio) return;
    const { src } = audio;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (src.startsWith('blob:')) URL.revokeObjectURL(src);
  };

  const load = (): Promise<void> => {
    if (pending.current) return pending.current;
    const { signal } = control.current;
    const mine = loadTakeAudio(take, BARS, signal).then((loaded) => {
      const audio = audioRef.current;
      if (signal.aborted || !audio) {
        if (loaded.src.startsWith('blob:')) URL.revokeObjectURL(loaded.src);
        throw new DOMException('', 'AbortError');
      }
      audio['src'] = loaded.src;
      setPeaks(loaded.peaks);
      setReady(true);
    });
    pending.current = mine;
    mine.catch(() => { if (pending.current === mine) pending.current = null; });
    return mine;
  };

  useEffect(() => {
    const own = new AbortController();
    const audio = audioRef.current;
    control.current = own;
    // Drive는 연결돼 있을 때만 미리 읽는다. 펼치기만 했는데 로그인 창이 뜨지 않게 한다
    if (take.storage !== 'drive' || drive.hasCachedToken()) void load().catch(() => {});
    return () => {
      own.abort();
      unload(audio);
    };
  }, [take.id]);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio || starting.current) return;
    if (!audio.paused) { audio.pause(); return; }
    const { signal } = control.current;
    starting.current = true;
    setError('');
    setBusy(true);
    try {
      await load();
      await audio.play();
    } catch (err: any) {
      if (signal.aborted || err?.name === 'AbortError') return;
      // 서명 주소가 만료됐을 수 있다. 다음에 누르면 새로 받는다
      unload(audio);
      setReady(false);
      setTime(0);
      setError(t('record.playFailed'));
    } finally {
      starting.current = false;
      if (!signal.aborted) setBusy(false);
    }
  };

  const length = take.durationSec || 0;
  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    // 브라우저 녹음 파일은 길이를 모를 때가 있어 저장된 길이를 쓴다
    const max = Number.isFinite(audio.duration) ? audio.duration : length;
    audio.currentTime = Math.min(max, Math.max(0, audio.currentTime + delta));
    setTime(audio.currentTime);
  };

  return (
    <div className={styles.takeBody}>
      <div className={styles.takeWave}>
        <Wave peaks={peaks} played={length ? time / length : 0} />
        <small className="take-time">{fmtSec(length ? Math.min(time, length) : time)} / {fmtSec(length)}</small>
        {action}
      </div>
      <div className={styles.takeKeys}>
        <span>{start}</span>
        <div>
          <button type="button" className={`btnBack5 ${styles.skipKey}`} aria-label={t('practice.ariaRewind')} disabled={!ready} onClick={() => skip(-5)}>−5</button>
          <button type="button" className={`btnPlay ${styles.playKey}`} aria-label={playing ? t('practice.ariaPause') : t('log.compareListen')}
            aria-busy={busy} onClick={() => void toggle()}>
            <NavIcon icon={playing ? 'pause' : 'play'} size={24} />
          </button>
          <button type="button" className={`btnFwd5 ${styles.skipKey}`} aria-label={t('practice.ariaForward')} disabled={!ready} onClick={() => skip(5)}>+5</button>
        </div>
        <span>{end}</span>
      </div>
      {error ? <p className={styles.takeError} role="alert">{error}</p>
        : busy && <p className={styles.takeNote} role="status">{t('record.loading')}</p>}
      <audio ref={audioRef} preload="metadata" hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onEnded={() => { setPlaying(false); setTime(0); }} />
    </div>
  );
}

// ── TRAILS 곡 상세의 세션 목록

export interface SessionTimelineProps extends SessionCallbacks {
  sessions: SongSessionDto[];
  song?: { id?: string; videoId?: string | null; title?: string; artist?: string } | null;
  takes: TakeDto[];
  numbers: Map<string, number>;
  onTakeRemoved: (sessionId: string, takeId: string) => void;
  onTakeCompleted: (take: TakeDto) => void;
  openTake: string | null;
  onToggleTake: (takeId: string) => void;
  picks: TakePicks;
}

export function SessionTimeline({ sessions, song, takes, ...card }: SessionTimelineProps): React.ReactElement {
  return (
    <div id="detailTimeline">
      {sessions.length === 0 ? (
        <p className={`empty ${styles.empty}`}>{t('record.emptySessions')}</p>
      ) : (
        sessions.map((it) => <PracticeSessionCard key={it.id} session={fromSongSession(it, song, takes)} surface="detail" {...card} />)
      )}
    </div>
  );
}
