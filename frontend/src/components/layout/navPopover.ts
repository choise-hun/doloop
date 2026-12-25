// UR2-1 상단 팝오버 공용 동작(닫기·메뉴 키 이동) — 검색·계정 메뉴가 함께 쓴다. 화면계약_내비_PLAYER.md §9.4·§10
// 팝오버는 AppShell의 openPanel 하나로 하나만 열린다(S-32).
import React, { useEffect, useLayoutEffect, useRef } from 'react';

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
