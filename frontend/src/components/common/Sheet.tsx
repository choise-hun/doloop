// DC-1 시트·패널 — 개발산출물/명세/DC_구현명세.md §4.4, 시안 .pan
// 좁은 폭(≤820px)은 아래에서 올라오는 시트, 넓은 폭은 오른쪽에 붙은 420px 패널이다.
// PLAYER·PRACTICE·NOTES 창에 쓴다. 곡 추가·공유·업로드·계정 창은 가운데 창을 유지한다.
import React, { useId, useLayoutEffect, useRef } from 'react';
import { IconButton } from './IconButton';
import styles from './Sheet.module.css';

export interface SheetProps {
  title: React.ReactNode;
  closeLabel: string;
  onClose: () => void;
  /** 저장 중처럼 닫으면 안 되는 동안 X와 배경 누르기를 막는다 */
  busy?: boolean;
  id?: string;
  /** 본문 요소를 찾거나 포커스를 옮길 때 쓴다 */
  dialogRef?: React.RefObject<HTMLDialogElement>;
  /** 머리와 스크롤 본문 사이에 고정되는 안내 */
  notice?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

function outside(element: HTMLElement, event: React.MouseEvent): boolean {
  const box = element.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

/** 열릴 때 렌더하고 닫을 때 내린다. 네이티브 <dialog>라서 Esc·초점 가두기·연 버튼으로 초점 복귀가 따라온다 */
export function Sheet({ title, closeLabel, onClose, busy = false, id, dialogRef, notice, footer, children }: SheetProps): React.ReactElement {
  const own = useRef<HTMLDialogElement>(null);
  const dialog = dialogRef ?? own;
  const titleId = useId();
  /** 배경에서 누르기 시작했을 때만 닫는다(본문에서 끌다가 밖에서 놓는 경우 제외) */
  const pressedOutside = useRef(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [dialog]);

  return (
    <dialog
      ref={dialog}
      id={id}
      className={styles.sheet}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // 파일 선택 취소·안쪽 창의 cancel이 이 창을 닫지 않게 한다(frontend-state.md §7)
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget && outside(event.currentTarget, event);
      }}
      onClick={(event) => {
        const close = pressedOutside.current && event.target === event.currentTarget && outside(event.currentTarget, event);
        pressedOutside.current = false;
        if (close && !busy) onClose();
      }}
    >
      <header className={styles.head}>
        <h2 id={titleId} className={styles.title}>{title}</h2>
        <IconButton icon="close" size={44} label={closeLabel} onClick={onClose} disabled={busy} className={styles.close} />
      </header>
      {notice}
      <div className={styles.body}>{children}</div>
      {footer && <footer className={styles.foot}>{footer}</footer>}
    </dialog>
  );
}
