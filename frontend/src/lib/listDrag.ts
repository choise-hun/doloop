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
