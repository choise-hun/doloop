// UR-2: 머리·카드의 `⋯` 부가 기능 메뉴. 단추는 상자 없는 아이콘, 목록은 단추 아래 오른쪽 정렬.
// WAI-ARIA APG Menu Button: 단추 aria-haspopup·aria-expanded, Esc·바깥 누르기로 닫고 단추로 포커스를 돌려준다.
import React, { useEffect, useRef, useState } from 'react';
import { IconButton } from './IconButton';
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
}

export interface MoreMenuProps {
  label: string;
  items: ReadonlyArray<MoreMenuItem | false | null | undefined>;
  id?: string;
  alignGroup?: string;
  size?: 32 | 40;
}

export function MoreMenu({ label, items, id, alignGroup, size = 40 }: MoreMenuProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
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
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"]):not(:disabled)')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const moveFocus = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const nodes = Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"]):not(:disabled)') ?? []);
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    const next = nodes[(at + (event.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length];
    next?.focus();
  };

  return (
    <div className={styles.wrap} ref={wrap}>
      <IconButton ref={button} id={id} icon="more" size={size} label={label} aria-haspopup="menu" aria-expanded={open}
        data-align-group={alignGroup} onClick={() => setOpen((v) => !v)} />
      {open && (
        <div className={styles.menu} role="menu" aria-label={label} onKeyDown={moveFocus}>
          {list.map((item) => item.href ? (
            <SafeLink key={item.key} id={item.id} role="menuitem" className={styles.item} href={item.href} data-menu-item={item.key}
              external={item.external} onClick={() => setOpen(false)}>{item.label}</SafeLink>
          ) : (
            <button key={item.key} id={item.id} type="button" role="menuitem" className={styles.item} data-menu-item={item.key}
              disabled={item.disabled}
              onClick={() => { setOpen(false); item.onSelect?.(); }}>{item.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
