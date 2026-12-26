// UR-2: 머리·카드의 `⋯` 부가 기능 메뉴. 단추는 상자 없는 아이콘, 목록은 단추 아래 오른쪽 정렬.
// WAI-ARIA APG Menu Button: 단추 aria-haspopup·aria-expanded, Esc·바깥 누르기로 닫고 단추로 포커스를 돌려준다.
import React, { useEffect, useId, useRef, useState } from 'react';
import { IconButton, NavIcon, type IconName } from './IconButton';
import { SafeLink } from './SafeLink';
import styles from './MoreMenu.module.css';

export interface MoreMenuItem {
  key: string;
  /** 항목 요소 id(기존 단추 id를 옮겨 올 때) */
  id?: string;
  label: React.ReactNode;
  onSelect?: () => void;
  /** 링크 항목(새 창 등) */
  href?: string;
  external?: boolean;
  disabled?: boolean;
  /** 막힌 이유 등 짧은 설명. 이름 아래에 작게 보인다 */
  hint?: string;
  /** 되돌릴 수 없는 항목 */
  danger?: boolean;
  /** 켜고 끄는 항목이면 지금 상태 */
  checked?: boolean;
}

export interface MoreMenuProps {
  label: string;
  items: ReadonlyArray<MoreMenuItem | false | null | undefined>;
  id?: string;
  alignGroup?: string;
  size?: 32 | 40 | 44;
  /** 기본 ⋯. 필터처럼 고르는 메뉴는 그 아이콘을 쓴다 */
  icon?: IconName;
  onOpen?: () => void;
}

export function MoreMenu({ label, items, id, alignGroup, size = 40, icon = 'more', onOpen }: MoreMenuProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const list = items.filter(Boolean) as MoreMenuItem[];

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    wrap.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"]):not(:disabled)')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const moveFocus = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const nodes = Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"]):not(:disabled)') ?? []);
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    const next = nodes[(at + (event.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length];
    next?.focus();
  };

  return (
    <div className={styles.wrap} ref={wrap}>
      <IconButton ref={button} id={id} icon={icon} size={size} label={label} aria-haspopup="menu" aria-expanded={open}
        data-align-group={alignGroup} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }} />
      {open && (
        <div className={styles.menu} role="menu" aria-label={label} onKeyDown={moveFocus}>
          {list.map((item) => item.href ? (
            <SafeLink key={item.key} id={item.id} role="menuitem" className={styles.item} href={item.href} data-menu-item={item.key}
              external={item.external} onClick={() => setOpen(false)}>{item.label}</SafeLink>
          ) : (
            <button key={item.key} id={item.id} type="button" role={item.checked == null ? 'menuitem' : 'menuitemcheckbox'} aria-checked={item.checked} className={`${styles.item} ${item.danger ? styles.danger : ''}`} data-menu-item={item.key}
              disabled={item.disabled}
              {...(item.hint ? { 'aria-labelledby': `${hintId}-${item.key}-name`, 'aria-describedby': `${hintId}-${item.key}` } : {})}
              onClick={() => {
                // 항목이 사라지기 전에 단추로 돌려놓는다. 이어서 열리는 창은 닫힐 때 이 단추로 돌아온다
                button.current?.focus();
                setOpen(false);
                item.onSelect?.();
              }}>{item.hint ? <span><span id={`${hintId}-${item.key}-name`}>{item.label}</span><small id={`${hintId}-${item.key}`} className={styles.hint}>{item.hint}</small></span> : item.label}{item.checked && <NavIcon icon="confirm" size={16} />}</button>
          ))}
        </div>
      )}
    </div>
  );
}
