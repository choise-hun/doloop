// DP-1b ALL 8탭의 배치·줄·설정 부품 — 화면계약_악기연습실.md §7. 상태는 화면이 가진다
import React, { useLayoutEffect, useRef } from 'react';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { AppSelect, type AppSelectOption } from '../common/AppSelect';
import { NavIcon } from '../common/IconButton';
import controls from '../common/controls.module.css';
import { EdgeScroller } from './PracticeConsole';
import guided from './GuidedPractice.module.css';
import styles from './AllParts.module.css';

/** 한 탭의 자리. 1000px 이상은 그림 | 계기판·선택·▶ 두 열이고, 시안에 없던 그림·카드(extra)는 그 아래에 둔다 */
export function AllPane({ wide, entry, counters, problem, figure, choices, transport, extra }: {
  wide: boolean;
  entry?: React.ReactNode;
  counters: React.ReactNode;
  /** 계기판 아래 문제 안내 */
  problem?: React.ReactNode;
  figure: React.ReactNode;
  choices?: React.ReactNode;
  transport: React.ReactNode;
  extra?: React.ReactNode;
}): React.ReactElement {
  const meters = <div className={guided.counterBlock}>{counters}{problem}</div>;
  const below = extra && <div className={styles.extra} data-testid="all-extra">{extra}</div>;
  return wide
    ? <>
      <div className={guided.columns}><div>{entry}{figure}</div><div>{meters}{choices}{transport}</div></div>
      {below}
    </>
    : <>{entry}{meters}{figure}{choices}{transport}{below}</>;
}

export function AllTabs<K extends string>({ tabs, active, onChange, label = t('chords.tabListAria'), panelId }: {
  label?: string; panelId?: string;
  tabs: ReadonlyArray<{ id: K } & ({ labelKey: I18nKey } | { label: string })>; active: K; onChange: (id: K) => void;
}): React.ReactElement {
  const strip = useRef<HTMLDivElement>(null);

  // 한 줄로 넘기는 폭에서 지금 탭이 화살표(44px)에 가리지 않게 한다. 글꼴이 늦게 와서 폭이 바뀌어도 다시 맞춘다
  useLayoutEffect(() => {
    const element = strip.current;
    const current = element?.querySelector('[aria-selected="true"]');
    if (!element || !current) return;
    const show = () => {
      const tab = current.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      if (tab.left - 48 < box.left) element.scrollLeft += tab.left - box.left - 48;
      else if (tab.right + 48 > box.right) element.scrollLeft += tab.right - box.right + 48;
    };
    show();
    const observer = new ResizeObserver(show);
    for (const tab of element.children) observer.observe(tab);
    return () => observer.disconnect();
  }, [active, tabs]);

  return <EdgeScroller label={label} scroller={strip} className={styles.tabs} role="tablist" aria-label={label}>
    {tabs.map((tab, index) => (
      <button
        key={tab.id}
        id={`tab-${tab.id}`}
        role="tab"
        type="button"
        data-align-group="tabs: top,height"
        aria-selected={active === tab.id}
        aria-controls={panelId ?? `pane-${tab.id}`}
        tabIndex={active === tab.id ? 0 : -1}
        onKeyDown={(event) => {
          const last = tabs.length - 1;
          const next = event.key === 'ArrowRight' ? tabs[index === last ? 0 : index + 1]
            : event.key === 'ArrowLeft' ? tabs[index ? index - 1 : last]
            : event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[last] : null;
          if (!next) return;
          event.preventDefault();
          onChange(next.id);
          document.getElementById(`tab-${next.id}`)?.focus();
        }}
        onClick={() => onChange(tab.id)}
      >
        {'label' in tab ? tab.label : t(tab.labelKey)}
      </button>
    ))}
  </EdgeScroller>;
}

export type ChordBarItem = { key: React.Key; label: string; sub?: string; title?: string; disabled?: boolean; data?: Record<`data-${string}`, string | number> };

/** 진행의 코드 줄. 누르면 그 코드를 지판에 보이고 소리를 낸다 */
export function ChordBar({ id, items, current, onPick }: {
  id: string; items: ReadonlyArray<ChordBarItem>; current: number; onPick: (index: number) => void;
}): React.ReactElement {
  return <div id={id} className={styles.bar} role="group" aria-label={t('guided.chord')}>
    {items.map((item, index) => (
      <button key={item.key} type="button" title={item.title || undefined} disabled={item.disabled} aria-pressed={index === current}
        {...item.data} onClick={() => onPick(index)}>
        <b>{item.label}</b>{item.sub && <small>{item.sub}</small>}
      </button>
    ))}
  </div>;
}

/** 누르면 고르고 소리를 내는 그림 카드 */
export function DiagramCard({ title, note, selected, disabled, children, ...rest }: {
  title: string; note?: string; selected?: boolean; children: React.ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title'>): React.ReactElement {
  return <button type="button" className={styles.card} aria-pressed={selected} disabled={disabled} {...rest}>
    <b>{title}</b>{children}{note && <small>{note}</small>}
  </button>;
}

/** 좌우 버튼이 붙은 5도권 원 */
export function WheelRow({ id, prevId, nextId, onMove, children }: {
  id: string; prevId: string; nextId: string; onMove: (direction: 1 | -1) => void; children: React.ReactNode;
}): React.ReactElement {
  return <div className={styles.wheel}>
    <button id={prevId} type="button" className={controls.round} aria-label={t('chords.prevRoot')} onClick={() => onMove(-1)}><NavIcon icon="prev" size={22} /></button>
    <div id={id}>{children}</div>
    <button id={nextId} type="button" className={controls.round} aria-label={t('chords.nextRoot')} onClick={() => onMove(1)}><NavIcon icon="disclosure" size={22} /></button>
  </div>;
}

/** 화면과 설정에서 같이 쓰는 선택 칩 */
export function Chips<V extends string | number>({ id, label, options, value, onChange }: {
  id: string; label: string; value: V | null;
  options: ReadonlyArray<{ value: V; label: string; title?: string; disabled?: boolean; data?: Record<`data-${string}`, string | number> }>;
  onChange: (value: V) => void;
}): React.ReactElement {
  return <div id={id} data-choice-row className={controls.chips} role="group" aria-label={label}>
    {options.map((option) => (
      <button key={option.value} type="button" className={controls.chip} title={option.title} disabled={option.disabled}
        aria-pressed={option.value === value} {...option.data} onClick={() => onChange(option.value)}>{option.label}</button>
    ))}
  </div>;
}

/** 설정 한 줄: 이름 왼쪽, 칩 오른쪽 */
export function ChipsRow<V extends string | number>(props: React.ComponentProps<typeof Chips<V>>): React.ReactElement {
  return <div className={`${guided.field} ${styles.row}`}><span>{props.label}</span><Chips {...props} /></div>;
}

export function SelectRow({ id, label, value, options, onChange }: {
  id: string; label: string; value: string; options: AppSelectOption[]; onChange: (value: string) => void;
}): React.ReactElement {
  return <div className={guided.field}>
    <label id={`${id}-lab`} htmlFor={id}>{label}</label>
    <AppSelect id={id} className={styles.select} value={value} ariaLabelledBy={`${id}-lab`} options={options} onChange={onChange} />
  </div>;
}

/** 숫자 설정. 범위 밖 값이나 빈칸이 생기지 않게 − / +로만 바꾼다 */
export function StepRow({ id, label, value, min, max, step = 1, onChange }: {
  id: string; label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void;
}): React.ReactElement {
  const move = (direction: 1 | -1) => onChange(Math.max(min, Math.min(max, value + direction * step)));
  return <div className={guided.field} role="group" aria-labelledby={`${id}-lab`}>
    <span id={`${id}-lab`}>{label}</span>
    <span className={styles.stepper}>
      <button type="button" className={controls.roundSmall} aria-label={t('chords.decrease')} aria-disabled={value <= min} onClick={() => move(-1)}><NavIcon icon="minus" size={18} /></button>
      <output id={id} aria-live="polite">{value}</output>
      <button type="button" className={controls.roundSmall} aria-label={t('chords.increase')} aria-disabled={value >= max} onClick={() => move(1)}><NavIcon icon="add" size={18} /></button>
    </span>
  </div>;
}

export function CheckRow({ id, label, checked, onChange }: {
  id: string; label: string; checked: boolean; onChange: (checked: boolean) => void;
}): React.ReactElement {
  return <label className={guided.check}>
    <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}
  </label>;
}
