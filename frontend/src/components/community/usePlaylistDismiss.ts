import { useLayoutEffect, useRef } from 'react';

// 같은 URL에 한 단계만 쌓아 PLAYER의 곡 복원보다 먼저 뒤로가기를 처리한다.
export function usePlaylistDismiss(open: boolean, dismiss: () => boolean) {
  const latest = useRef(dismiss);
  const afterClose = useRef<(() => void) | null>(null);
  latest.current = dismiss;
  useLayoutEffect(() => {
    if (!open) return;
    const token = performance.now();
    const push = () => history.pushState({ ...history.state, playlistOverlay: token }, '');
    const pop = (e: PopStateEvent) => {
      e.stopImmediatePropagation();
      if (!latest.current()) push();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('#playlistCatSelect[aria-expanded=true]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      latest.current();
    };
    push();
    window.addEventListener('popstate', pop, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('popstate', pop, true);
      window.removeEventListener('keydown', escape, true);
      const next = afterClose.current;
      afterClose.current = null;
      if (history.state?.playlistOverlay === token) {
        window.addEventListener('popstate', e => {
          e.stopImmediatePropagation();
          next?.();
        }, { capture: true, once: true });
        history.back();
      } else next?.();
    };
  }, [open]);
  return afterClose;
}
