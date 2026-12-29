// DC-2a PLAYER · YOUTUBE 계기판·구간 막대·조작줄 — 개발산출물/명세/DC_구현명세.md §6.2·§6.7, 화면계약_내비_PLAYER.md §10.3
// 그리기와 입력만 맡는다. 재생·구간·프리셋 상태는 PracticePage가 가진다.
import React, { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { t } from '../../lib/i18n.mts';
import controls from '../common/controls.module.css';
import styles from './PlayerConsole.module.css';

/** 누를 때 도는 순서. 눈금 4칸도 같은 순서다 */
export const RATE_CYCLE: ReadonlyArray<number> = [1, 0.75, 0.5, 0.25];
/** A와 B 사이의 최소 간격(초) */
export const MIN_LOOP_SEC = 1;

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
  );
}

/** 지원하지 않는 속도는 건너뛴 다음 속도 */
export function nextRate(rate: number, available: ReadonlyArray<number>): number {
  const at = RATE_CYCLE.indexOf(rate);
  for (let i = 1; i <= RATE_CYCLE.length; i++) {
    const next = RATE_CYCLE[(at + i) % RATE_CYCLE.length];
    if (available.some((r) => Math.abs(r - next) < 0.001)) return next;
  }
  return rate;
}

// 길게 누른 뒤 발생하는 click과 터치 스크롤 취소를 구분한다.
function HoldButton({ onHold, onClick, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { onHold: () => void }) {
  const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const suppress = useRef(false);
  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useLayoutEffect(() => {
    window.addEventListener('blur', cancel);
    return () => { window.removeEventListener('blur', cancel); cancel(); };
  }, [props.disabled]);
  return <button {...props} type="button" aria-haspopup="dialog"
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      cancel();
      suppress.current = false;
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: window.setTimeout(() => {
        suppress.current = true;
        cancel();
        onHold();
      }, 500) };
    }}
    onPointerMove={e => {
      const p = press.current;
      if (p?.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) {
        suppress.current = true;
        cancel();
      }
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel} onPointerUp={cancel}
    onBlur={cancel}
    onContextMenu={e => e.preventDefault()}
    onKeyDown={e => {
      if (e.key === 'F2' || (e.altKey && e.key === 'Enter')) { e.preventDefault(); onHold(); }
    }}
    onClick={e => { if (!suppress.current || e.detail === 0) onClick?.(e); }} />;
}

type Endpoint = 'a' | 'b';

export interface PlayerCellsProps {
  loopText: string;
  times: Record<Endpoint, string>;
  loopOn: boolean;
  canLoop: boolean;
  disabled: boolean;
  stacked: boolean;
  rate: number;
  availRates: ReadonlyArray<number>;
  loops: number;
  countdownSec: number | null;
  onLoop: () => void;
  onPoint: (point: Endpoint) => (() => void) | undefined;
  onToggle: () => void;
  onRate: (rate: number) => void;
  onEditRate: () => void;
}

export function PlayerCells(p: PlayerCellsProps): React.ReactElement {
  const { loopText, disabled, stacked, rate, availRates, loops, countdownSec, onLoop, onRate } = p;
  const rateText = rate === 1 ? '1.0' : String(rate);
  const last = useRef<{ point: Endpoint; at: number; undo?: () => void } | null>(null);
  const open = () => { last.current = null; onLoop(); };
  const setPoint = (point: Endpoint, e: React.MouseEvent) => {
    const prev = last.current;
    if (prev?.point === point && (e.detail > 1 || performance.now() - prev.at < 350)) {
      prev.undo?.();
      open();
      return;
    }
    last.current = { point, at: performance.now(), undo: p.onPoint(point) };
  };
  return (
    <div className={styles.cells} id="playerCells" data-stack={stacked || undefined} data-align-group="player-top:top@1000">
      <div className={styles.rangeCell} data-wide-time={Math.max(p.times.a.length, p.times.b.length) >= 5 || undefined}>
        <button type="button" id="loopCell" disabled={disabled} aria-haspopup="dialog"
          aria-label={t('practice.cellLoopAria', { time: loopText })} onClick={open}>
          <small>{t('practice.cellLoop')}</small><span>{loopText}</span>
        </button>
        {(['a', 'b'] as const).map(point => (
          <HoldButton key={point} data-point={point} disabled={disabled} data-align-group="player-points:top,bottom"
            aria-label={point.toUpperCase() + ' ' + p.times[point] + ', ' + t('practice.setNow')}
            onClick={e => setPoint(point, e)} onHold={open}>
            <small>{point.toUpperCase()}</small>
            <strong data-long={p.times[point].length > 5 || undefined}>{p.times[point]}</strong>
          </HoldButton>
        ))}
      </div>
      <div className={styles.rateCell}>
        <small>{t('practice.labSpeed')}</small>
        <HoldButton id="rates" data-value={rate} disabled={disabled}
          aria-label={t('practice.cellRateAria', { rate: rateText })} onHold={p.onEditRate}
          onClick={() => onRate(nextRate(rate, availRates))}>
          <b data-live={rate !== 1 || undefined}>{rateText}<span>×</span></b>
        </HoldButton>
        <div className={styles.rateBars}>
          {[...RATE_CYCLE].reverse().map(r => (
            <HoldButton key={r} data-rate={r} data-align-group="player-rates:top,bottom"
              aria-label={t('practice.labSpeed') + ' ' + r + '×'} aria-pressed={r === rate}
              disabled={disabled} aria-disabled={!availRates.includes(r) || undefined}
              onClick={() => { if (availRates.includes(r)) onRate(r); }} onHold={p.onEditRate}>
              <i data-on={r === rate || undefined} />
            </HoldButton>
          ))}
        </div>
      </div>
      <button type="button" className={styles.cell} id="loopCount" disabled={!p.canLoop || disabled}
        aria-pressed={p.loopOn} aria-label={t('practice.loopMenu') + ' ×' + loops} onClick={p.onToggle}>
        <small>{countdownSec != null ? t('practice.waitKey', { sec: countdownSec }) : t('practice.btnLoop')}</small>
        <b data-live={p.loopOn || undefined} data-long={loops > 99 || undefined}>×{loops}</b>
      </button>
    </div>
  );
}

export interface LoopBarProps {
  duration: number;
  currentTime: number;
  a: number | null;
  b: number | null;
  formatTime: (sec: number | null, tenths?: boolean) => string;
  /** 끄는 중. 영상은 아직 움직이지 않는다 */
  onScrub: (sec: number) => void;
  onSeek: (sec: number) => void;
  onMovePoint: (which: 'a' | 'b', sec: number) => void;
  /** 손잡이를 놓았을 때(저장 예약) */
  onMoveEnd: () => void;
}

export function LoopBar({ duration, currentTime, a, b, formatTime, onScrub, onSeek, onMovePoint, onMoveEnd }: LoopBarProps): React.ReactElement {
  const bar = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const handleA = useRef<HTMLDivElement>(null);
  const handleB = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const permille = (sec: number) => (duration > 0 ? Math.max(0, Math.min(1000, (sec / duration) * 1000)) : 0);
  const hasRange = duration > 0 && a != null && b != null && b > a;
  const left = hasRange ? permille(a) : 0;

  // CSP 때문에 style 속성을 쓰지 않고 요소에 직접 넣는다
  useLayoutEffect(() => {
    if (head.current) head.current.style.left = permille(currentTime) / 10 + '%';
    if (handleA.current && a != null) handleA.current.style.left = permille(a) / 10 + '%';
    if (handleB.current && b != null) handleB.current.style.left = permille(b) / 10 + '%';
  });

  const handle = (which: 'a' | 'b', value: number, ref: React.RefObject<HTMLDivElement>) => (
    <div
      ref={ref}
      id={which === 'a' ? 'barHandleA' : 'barHandleB'}
      data-handle={which}
      data-label={which.toUpperCase()}
      className={styles.handle}
      role="slider"
      tabIndex={0}
      aria-label={t(which === 'a' ? 'practice.handleA' : 'practice.handleB')}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(value)}
      aria-valuetext={formatTime(value, true)}
      onPointerDown={(event) => {
        if (duration <= 0 || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        moved.current = false;
      }}
      onPointerMove={(event) => {
        const box = bar.current?.getBoundingClientRect();
        if (!box?.width || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        moved.current = true;
        onMovePoint(which, ((event.clientX - box.left) / box.width) * duration);
      }}
      onLostPointerCapture={() => { if (moved.current) onMoveEnd(); }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
        if (!step || duration <= 0) return;
        // 같은 키의 전역 단축키(5초 이동)까지 가지 않게 한다
        event.preventDefault();
        event.stopPropagation();
        onMovePoint(which, value + step);
        onMoveEnd();
      }}
    />
  );

  const commit = (event: React.SyntheticEvent<HTMLInputElement>) => onSeek((Number(event.currentTarget.value) / 1000) * duration);
  return (
    <div className={styles.seek} id="seekRow">
      <div className={styles.barTimes}>
        <span>A {formatTime(a, true)}</span>
        <span className={styles.total}>{formatTime(duration)}</span>
        <span>B {formatTime(b, true)}</span>
      </div>
      <div className={styles.bar} id="bar" ref={bar}>
        <svg className={styles.barSvg} viewBox="0 0 1000 44" preserveAspectRatio="none" aria-hidden="true">
          <rect className={styles.barTrack} x={0} y={21} width={1000} height={2} />
          {hasRange && <rect className={styles.barLoop} id="barLoop" x={left} y={20} width={permille(b) - left} height={5} />}
        </svg>
        <input
          type="range"
          id="seek"
          className={styles.barRange}
          min={0}
          max={1000}
          step={1}
          value={Math.round(permille(currentTime))}
          disabled={duration <= 0}
          aria-label={t('practice.ariaSeekPosition')}
          aria-valuetext={formatTime(currentTime)}
          onChange={(event) => onScrub((Number(event.target.value) / 1000) * duration)}
          onMouseUp={commit}
          onTouchEnd={commit}
          onKeyUp={(event) => { if (/^(Arrow|Home|End|Page)/.test(event.key)) commit(event); }}
        />
        {a != null && handle('a', a, handleA)}
        {b != null && handle('b', b, handleB)}
        <i className={styles.head} id="barHead" ref={head} aria-hidden="true" />
      </div>
    </div>
  );
}

const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d={d} /></svg>
);

export const TRANSPORT_ALIGN = 'transport:center-y';

type KeyProps = { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>;

export function MoveKey({ label, children, ...rest }: KeyProps): React.ReactElement {
  return <button type="button" className={styles.move} data-align-group={TRANSPORT_ALIGN} aria-label={label} {...rest}>{children}</button>;
}

export const StartGlyph = () => <Glyph d="M5 5h2.4v14H5zM19 5v14L8.5 12z" />;
export const EndGlyph = () => <Glyph d="M16.6 5H19v14h-2.4zM5 5v14l10.5-7z" />;

export function PlayKey({ playing, label, ...rest }: { playing: boolean } & KeyProps): React.ReactElement {
  return (
    <button type="button" className={styles.play} id="playBtn" data-align-group={TRANSPORT_ALIGN} data-playing={playing || undefined}
      aria-label={label} {...rest}>
      <Glyph d={playing ? 'M7.5 5h3.2v14H7.5zM13.3 5h3.2v14h-3.2z' : 'M8 5.5v13l11-6.5z'} />
    </button>
  );
}

export interface RecKeyProps {
  recording: boolean;
  recDisabled: boolean;
  onRec: () => void;
}

/** 조작줄 틀: 윗줄은 위치와 키, 아랫줄은 이동·재생과 녹음. `side`는 SCORES의 좁은 오른쪽 칸(명세 §6.3 보정) */
export function TransportFrame({ read, note, noteId, tags, side, children, recording, recDisabled, onRec }: RecKeyProps & {
  read: React.ReactNode;
  /** 데스크톱에서만 보이는 작은 글자 */
  note?: string;
  noteId?: string;
  tags: React.ReactNode;
  side?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={styles.transport} id="playerTransport" data-side={side || undefined}>
      <div className={styles.readRow}>
        <span className={styles.read}>
          {read}
          {note && <small className={styles.presetText} id={noteId}>{note}</small>}
        </span>
        {tags}
      </div>
      <div className={styles.keys}>
        <div className={styles.mid}>{children}</div>
        <button type="button" className={styles.rec} id="recBtn" data-align-group={TRANSPORT_ALIGN + '@340'} aria-pressed={recording}
          aria-label={t(recording ? 'practice.ariaStopRecUpload' : 'practice.ariaStartRec')}
          title={t('practice.secRecToday')} disabled={recDisabled} onClick={onRec}>
          <i aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export interface PlayerTransportProps extends RecKeyProps {
  nowText: string;
  durationText: string;
  /** `프리셋 1/8`. 데스크톱에서만 보인다 */
  presetText: string;
  markPoint: 'a' | 'b' | null;
  onMark: () => void;
  disabled: boolean;
  playing: boolean;
  waitSec: number;
  canChangePreset: boolean;
  onWait: () => void;
  onStart: () => void;
  onSkip: (sec: number) => void;
  onPlay: () => void;
  onNextPreset: () => void;
  /** SCORES 영상 맞춤: 대기·A·B 자리에 놓는 키. A·B를 찍는 중에는 A·B 키가 먼저다 */
  syncTag?: React.ReactNode;
  side?: boolean;
}

export function PlayerTransport(p: PlayerTransportProps): React.ReactElement {
  const markKey = (
    <button type="button" className={controls.key} id="markLoop" data-state={p.markPoint ? 'arm' : undefined}
      aria-haspopup={p.markPoint ? undefined : 'dialog'} disabled={p.disabled} onClick={p.onMark}>
      {t(p.markPoint === 'a' ? 'practice.markA' : p.markPoint === 'b' ? 'practice.markB' : 'practice.markBoth')}
    </button>
  );
  return (
    <TransportFrame side={p.side} recording={p.recording} recDisabled={p.recDisabled} onRec={p.onRec}
      read={<><b id="tNow">{p.nowText}</b><span> / <span id="tDur">{p.durationText}</span></span></>}
      note={p.presetText} noteId="presetPos"
      tags={p.syncTag ? (p.markPoint ? markKey : p.syncTag) : <>
        <button type="button" className={controls.key} id="btnWaitTimer" data-state={p.waitSec > 0 ? 'on' : undefined}
          aria-pressed={p.waitSec > 0} disabled={p.disabled} onClick={p.onWait}>
          {p.waitSec > 0 ? t('practice.waitKey', { sec: p.waitSec }) : t('practice.waitLeadNone')}
        </button>
        {markKey}
      </>}>
      <MoveKey id="startBtn" disabled={p.disabled} label={t(p.canChangePreset ? 'practice.startOrPrev' : 'practice.ariaRestartSegment')}
        onClick={p.onStart}><StartGlyph /></MoveKey>
      <MoveKey id="backBtn" disabled={p.disabled} label={t('practice.ariaRewind')} onClick={() => p.onSkip(-5)}>−5</MoveKey>
      <PlayKey playing={p.playing} disabled={p.disabled} label={t(p.playing ? 'practice.ariaPause' : 'practice.ariaPlay')} onClick={p.onPlay} />
      <MoveKey id="fwdBtn" disabled={p.disabled} label={t('practice.ariaForward')} onClick={() => p.onSkip(5)}>+5</MoveKey>
      <MoveKey id="nextPresetBtn" disabled={p.disabled || !p.canChangePreset} label={t('practice.nextPreset')}
        onClick={p.onNextPreset}><EndGlyph /></MoveKey>
    </TransportFrame>
  );
}
