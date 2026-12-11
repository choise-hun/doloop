// UR2-1 상단 업로드 메뉴 — 개발산출물/명세/UR2_구현명세.md §3.3, 화면계약_내비_PLAYER.md §9.4
// 상단 팝오버 3개(업로드·검색·계정)는 AppShell의 openPanel 하나로 하나만 열린다(S-32).
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { t } from '../../lib/i18n.mts';
import { NavIcon } from '../common/IconButton';
import styles from './NavPopover.module.css';

/** 바깥 누름(S-32)·Esc로 닫는다. Esc는 트리거로 포커스를 돌린다 */
export function usePopoverDismiss(
  open: boolean,
  anchor: React.RefObject<HTMLElement | null>,
  trigger: React.RefObject<HTMLElement | null>,
  close: () => void,
): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && anchor.current?.contains(event.target)) return;
      closeRef.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // 모달(<dialog>)이 떠 있으면 그 Esc다
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      closeRef.current();
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, anchor, trigger]);
}

/** 메뉴 항목 사이 ↑↓·Home·End 이동(WAI-ARIA APG Menu Button, S-09) */
export function moveMenuFocus(event: React.KeyboardEvent<HTMLElement>): void {
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'),
  );
  if (!items.length) return;
  event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  let next = 0;
  if (event.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % items.length;
  else if (event.key === 'ArrowUp') next = at <= 0 ? items.length - 1 : at - 1;
  else if (event.key === 'End') next = items.length - 1;
  items[next].focus();
}

/** 열리면 첫 메뉴 항목으로 포커스 */
export function useFocusFirstItem(open: boolean, menu: React.RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [open, menu]);
}

export interface NavUploadMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 곡 추가 모달 열기. 닫히면 돌아갈 포커스 = 업로드 버튼 */
  onAddSong: (trigger: HTMLButtonElement | null) => void;
}

export function NavUploadMenu({ open, onOpenChange, onAddSong }: NavUploadMenuProps): React.ReactElement {
  const anchor = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  usePopoverDismiss(open, anchor, trigger, () => onOpenChange(false));
  useFocusFirstItem(open, menu);
  const label = t('nav.upload');

  return (
    <span
      ref={anchor}
      className={styles.anchor}
      onBlur={(event) => {
        if (open && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) onOpenChange(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        id="navUploadBtn"
        className={styles.iconTrigger}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="navUploadMenu"
        data-align-group="navRow:center-y"
        onClick={() => onOpenChange(!open)}
      >
        <NavIcon icon="upload" size={20} />
      </button>
      {/* 닫혀 있으면 내리지 않고 DOM에서 뺀다(다른 화면의 role=menu와 섞이지 않게) */}
      {open && <div id="navUploadMenu" className={`${styles.panel} ${styles.uploadPanel}`}>
        <ul ref={menu} className={styles.menu} role="menu" aria-label={label} onKeyDown={moveMenuFocus}>
          <li role="none">
            <a id="navUploadNotebook" role="menuitem" href="notes.html?action=upload" className={styles.menuItem}
              onClick={() => onOpenChange(false)}>
              <NavIcon icon="fileUpload" />
              <span>{t('upload.notebook')}</span>
            </a>
          </li>
          <li role="none">
            <button id="navUploadSong" type="button" role="menuitem" className={styles.menuItem}
              onClick={() => {
                onOpenChange(false);
                onAddSong(trigger.current);
              }}>
              <NavIcon icon="music" />
              <span>{t('upload.addSong')}</span>
            </button>
          </li>
        </ul>
      </div>}
    </span>
  );
}
