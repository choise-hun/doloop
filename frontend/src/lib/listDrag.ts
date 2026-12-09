import type { PointerEvent as ReactPointerEvent } from 'react';
import { moveId } from './songOrder.mts';

/** A handle drag rearranges only the IDs owned by its list. */
export function startListDrag(
  event: ReactPointerEvent<HTMLButtonElement>,
  { id, base, axis = 'y', rows, scroll, preview, finish }: {
    id: string;
    base: string[];
    axis?: 'x' | 'y';
    rows: () => HTMLElement[];
    scroll: HTMLElement | null;
    preview: (ids: string[]) => void;
    finish: (ids: string[] | null) => void;
  }
): () => void {
  event.preventDefault();
  event.currentTarget.focus();
  const pointerId = event.pointerId;
  const horizontal = axis === 'x';
  const start = horizontal ? event.clientX : event.clientY;
  let ids = base;
  let moved = false;

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const position = horizontal ? ev.clientX : ev.clientY;
    if (!moved && Math.abs(position - start) < 4) return;
    moved = true;
    if (scroll) {
      const box = scroll.getBoundingClientRect();
      const leading = horizontal ? box.left : box.top;
      const trailing = horizontal ? box.right : box.bottom;
      const amount = position < leading + 32 ? -8 : position > trailing - 32 ? 8 : 0;
      if (horizontal) scroll.scrollLeft += amount;
      else scroll.scrollTop += amount;
    }
    const target = rows().filter((row) => {
      const rect = row.getBoundingClientRect();
      const midpoint = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
      return midpoint < position;
    }).length;
    const from = ids.indexOf(id);
    if (from === target) return;
    ids = moveId(ids, from, target);
    preview(ids);
  };

  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    detach();
    finish(ids.some((value, index) => value !== base[index]) ? ids : null);
  };

  const cancel = () => {
    detach();
    finish(null);
  };

  const onCancel = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) cancel();
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    cancel();
  };

  const detach = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', cancel);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', cancel);
  preview(base);
  return detach;
}

/**
 * A whole-row drag: the row stays a normal button until the pointer commits to a drag.
 * Mouse/pen commit after moving 4px. Touch commits after a long press so a swipe still scrolls.
 * finish(ids, dragged): ids is null when the order did not change; dragged says whether a drag started
 * (the click that follows a drag is swallowed so it does not also select the row).
 */
export function startRowDrag(
  event: ReactPointerEvent<HTMLElement>,
  { id, base, axis = 'y', rows, scroll, preview, finish, holdMs = 400 }: {
    id: string;
    base: string[];
    axis?: 'x' | 'y';
    rows: () => HTMLElement[];
    scroll: HTMLElement | null;
    preview: (ids: string[]) => void;
    finish: (ids: string[] | null, dragged: boolean) => void;
    holdMs?: number;
  }
): () => void {
  const pointerId = event.pointerId;
  const touch = event.pointerType === 'touch';
  const horizontal = axis === 'x';
  const startX = event.clientX;
  const startY = event.clientY;
  let ids = base;
  let armed = false;
  let done = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const arm = () => {
    armed = true;
    window.addEventListener('keydown', onKeyDown, true);
    preview(base);
  };

  const place = (position: number) => {
    if (scroll) {
      const box = scroll.getBoundingClientRect();
      const leading = horizontal ? box.left : box.top;
      const trailing = horizontal ? box.right : box.bottom;
      const amount = position < leading + 32 ? -8 : position > trailing - 32 ? 8 : 0;
      if (horizontal) scroll.scrollLeft += amount;
      else scroll.scrollTop += amount;
    }
    const target = rows().filter((row) => {
      const rect = row.getBoundingClientRect();
      const midpoint = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
      return midpoint < position;
    }).length;
    const from = ids.indexOf(id);
    if (from === target) return;
    ids = moveId(ids, from, target);
    preview(ids);
  };

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    if (!armed) {
      const distance = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (touch) {
        // Moving before the long press ends is a scroll, not a drag.
        if (distance > 8) end(null);
        return;
      }
      if (distance < 4) return;
      arm();
    }
    place(horizontal ? ev.clientX : ev.clientY);
  };

  // While a touch drag is armed, keep the page from scrolling under the finger.
  const onTouchMove = (ev: TouchEvent) => {
    if (armed && ev.cancelable) ev.preventDefault();
  };
  const onContextMenu = (ev: Event) => ev.preventDefault();

  const swallowClick = (ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
  };

  const suppressClick = () => {
    window.addEventListener('click', swallowClick, true);
    setTimeout(() => window.removeEventListener('click', swallowClick, true), 0);
  };

  const suppressClickOnRelease = () => {
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const stopWaiting = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) controller.abort();
    };
    window.addEventListener('pointerup', (ev) => {
      if (ev.pointerId !== pointerId) return;
      controller.abort();
      suppressClick();
    }, options);
    window.addEventListener('pointercancel', stopWaiting, options);
    window.addEventListener('pointerdown', stopWaiting, options);
    window.addEventListener('blur', () => controller.abort(), options);
  };

  const end = (result: string[] | null, waitForRelease = false) => {
    if (done) return;
    done = true;
    const dragged = armed;
    detach();
    if (dragged) {
      if (waitForRelease) suppressClickOnRelease();
      else suppressClick();
    }
    finish(dragged && result && result.some((value, index) => value !== base[index]) ? result : null, dragged);
  };

  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) end(ids);
  };
  const onCancel = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) end(null);
  };
  const onBlur = () => end(null);
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    end(null, true);
  };

  const detach = () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('contextmenu', onContextMenu, true);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('blur', onBlur);
  if (touch) {
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('contextmenu', onContextMenu, true);
    timer = setTimeout(() => { timer = null; arm(); }, holdMs);
  }
  return () => end(null);
}
