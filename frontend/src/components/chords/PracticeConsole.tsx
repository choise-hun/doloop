// DP-1a PRACTICE 계기판·5도권 칸·지판 틀·범례·조작줄 — 개발산출물/명세/DC_구현명세.md §6.4, 화면계약_악기연습실.md §6
// 그리기와 입력만 맡는다. 재생과 선택 상태는 화면이 가진다. 칸과 ▶의 모양은 PLAYER 계기판(PlayerConsole)과 같은 클래스를 쓴다.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import { CT } from '../../lib/musicEngine';
import { NavIcon } from '../common/IconButton';
import { PlayKey } from '../practice/PlayerConsole';
import consoleStyles from '../practice/PlayerConsole.module.css';
import { FIFTHS } from './guidedMusic';
import styles from './PracticeConsole.module.css';

export function Counters({ stacked, children }: { stacked: boolean; children: React.ReactNode }): React.ReactElement {
  return <div className={`${consoleStyles.cells} ${styles.counters}`} data-stack={stacked || undefined} data-testid="practice-counters">{children}</div>;
}

/** 누르면 바뀌는 칸. onClick이 없으면 읽기 전용이다. `text`는 숫자가 아닌 긴 값 */
export function Counter({ id, label, value, ariaLabel, text = false, onClick }: {
  id?: string; label: string; value: string; ariaLabel?: string; text?: boolean; onClick?: () => void;
}): React.ReactElement {
  const body = <><small>{label}</small><b className={text ? styles.text : undefined} data-live={!!onClick || undefined}>{value}</b></>;
  const className = `${consoleStyles.cell}${text ? ` ${styles.textCell}` : ''}`;
  return onClick
    ? <button type="button" id={id} className={className} aria-label={ariaLabel} onClick={onClick}>{body}</button>
    : <div id={id} className={className}>{body}</div>;
}

export function BpmCounter({ id, value, invalid, errorId, onStep, onInput }: {
  id?: string; value: string; invalid: boolean; errorId: string; onStep: (direction: 1 | -1) => void; onInput: (value: string) => void;
}): React.ReactElement {
  return <div className={consoleStyles.cell}>
    <small aria-hidden="true">BPM</small>
    <span className={styles.bpm}>
      <button type="button" className={styles.step} data-align-group="bpmControls:center-y" aria-label={t('guided.slower')} onClick={() => onStep(-1)}><NavIcon icon="minus" size={18} /></button>
      <input id={id} type="text" inputMode="numeric" autoComplete="off" className={styles.bpmInput} data-align-group="bpmControls:center-y" aria-label="BPM" value={value}
        data-long={value.length > 2 || undefined} aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
        onFocus={event => event.currentTarget.select()}
        onChange={event => onInput(event.currentTarget.value.trim())} />
      <button type="button" className={styles.step} data-align-group="bpmControls:center-y" aria-label={t('guided.faster')} onClick={() => onStep(1)}><NavIcon icon="add" size={18} /></button>
    </span>
  </div>;
}

/** 5도권 12칸(읽기 전용). done은 이번 바퀴에서 이미 지난 근음 수 */
export function FifthsPath({ root, done }: { root: number; done: number }): React.ReactElement {
  const start = (FIFTHS.indexOf(root) - done + 24) % 12;
  return <ol className={styles.path} aria-label={t('guided.fifths')}>
    {FIFTHS.map((pitch, index) => <li key={pitch} aria-current={pitch === root ? 'step' : undefined}
      data-done={(index - start + 12) % 12 < done || undefined}>{CT.NAMES[pitch]}</li>)}
  </ol>;
}

/** 넘치면 스크롤바 없이 옆으로 넘기고, 갈 수 있는 쪽에만 화살표를 띄운다 */
export function EdgeScroller({ label, className, scroller, children, ...rest }: {
  label: string; scroller: React.RefObject<HTMLDivElement>; children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>): React.ReactElement {
  const [more, setMore] = useState({ prev: false, next: false });

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => {
      const prev = element.scrollLeft > 2;
      const next = element.scrollWidth - element.clientWidth - element.scrollLeft > 2;
      setMore(old => old.prev === prev && old.next === next ? old : { prev, next });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const watch = () => {
      for (const child of element.children) observer.observe(child);
      measure();
    };
    watch();
    // 악기를 바꾸면 탭 목록이 갈린다. 새 자식도 재야 화살표가 맞는다
    const children = new MutationObserver(watch);
    children.observe(element, { childList: true });
    element.addEventListener('scroll', measure, { passive: true });
    return () => {
      children.disconnect();
      observer.disconnect();
      element.removeEventListener('scroll', measure);
    };
  }, [label, scroller]);

  const move = (direction: 1 | -1) => scroller.current?.scrollBy({ left: direction * scroller.current.clientWidth * 0.8, behavior: 'smooth' });
  return <div className={styles.boardWrap}>
    <div ref={scroller} className={`${styles.scroller} ${className ?? ''}`} {...rest}>
      {children}
    </div>
    <button type="button" className={styles.arrow} data-side="prev" hidden={!more.prev}
      aria-label={t('community.railPrevAria', { section: label })} onClick={() => move(-1)}><NavIcon icon="prev" size={22} /></button>
    <button type="button" className={styles.arrow} data-side="next" hidden={!more.next}
      aria-label={t('community.railNextAria', { section: label })} onClick={() => move(1)}><NavIcon icon="disclosure" size={22} /></button>
  </div>;
}

/** 지판 틀. active가 바뀌면 지금 칠 음을, 멈춘 채 view가 바뀌면 첫 음 자리를 보이게 한다 */
export function BoardScroller({ id, label, active, view, children }: { id?: string; label: string; active: unknown; view: unknown; children: React.ReactNode }): React.ReactElement {
  const board = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = board.current;
    if (!element || element.scrollWidth <= element.clientWidth) return;
    const target = active == null ? '.nd:not(.ctx), [data-pressed="true"]' : '.nd.now, [data-now="true"]';
    const notes = Array.from(element.querySelectorAll(target)).map(note => note.getBoundingClientRect());
    if (!notes.length) return;
    const box = element.getBoundingClientRect();
    // 화살표(44px)에 가리지 않는 안쪽
    const left = Math.min(...notes.map(note => note.left)) - box.left - 48;
    const right = Math.max(...notes.map(note => note.right)) - box.right + 48;
    if (active == null || left < 0) element.scrollLeft += left;
    else if (right > 0) element.scrollLeft += right;
  }, [active, view]);

  return <EdgeScroller id={id} label={label} scroller={board} className={styles.board} data-testid="guided-board" role="region"
    aria-label={t('guided.scrollBoard', { board: label })} tabIndex={0}>{children}</EdgeScroller>;
}

export type LegendKind = 'root' | 'guide' | 'other' | 'start' | 'block' | 'moved' | 'now';

export function BoardLegend({ items }: { items: ReadonlyArray<readonly [LegendKind, string]> }): React.ReactElement {
  return <div className={styles.legend} data-testid="guided-legend">
    {items.map(([kind, label]) => <span key={kind}><i data-kind={kind} aria-hidden="true" />{label}</span>)}
  </div>;
}

export function PracticeTransport({ playId, laps, countLabel, count, total, playing, disabled, onPlay }: {
  playId?: string; laps: number; countLabel: string; count: number; total: number; playing: boolean; disabled: boolean; onPlay: () => void;
}): React.ReactElement {
  return <div className={styles.transport}>
    <span className={styles.lap} data-testid="practice-laps"><small>{t('guided.laps')}</small><b>{laps}</b></span>
    <PlayKey {...(playId && { id: playId })} playing={playing} disabled={disabled} label={t(playing ? 'guided.stop' : 'guided.play')} onClick={onPlay} />
    <span className={styles.lap} data-testid="practice-count"><small>{countLabel}</small><b>{total ? `${count}/${total}` : '–'}</b></span>
  </div>;
}
