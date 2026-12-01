// SL-1 플레이어 대화창 틀(PracticePage에서 분리 — LB-2 SmartPasteModal과 공유)
import React, { useEffect, useRef } from 'react';
import styles from '../../pages/PracticePage.module.css';

export const DIALOG_FOCUSABLE = 'button:not(:disabled), input:not(:disabled)';

/** SL-1 대화창 틀: 초점 가두기·Esc 취소·바깥 누름 취소, 키 입력은 플레이어 단축키로 새지 않는다.
 *  data-pp-dialog: 분류 창의 바깥 누름 닫기에서 뺀다. 닫히면 연 자리로 초점을 돌린다 */
export function PlayerDialog({
  id,
  title,
  busy,
  small,
  onCancel,
  onSubmit,
  children,
  actions,
  footAlignGroup,
}: {
  id: string;
  title: string;
  busy: boolean;
  small?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  children: React.ReactNode;
  actions: React.ReactNode;
  /** 푸터 배치 약속(예: LB-2 `smartPasteFoot:center-y`) */
  footAlignGroup?: string;
}): React.ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first = cardRef.current?.querySelector<HTMLElement>('input:not(:disabled)');
    (first || cardRef.current)?.focus();
    return () => {
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const cancel = () => {
    if (!busy) onCancel();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
      return;
    }
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE);
    if (focusable.length === 0) {
      e.preventDefault();
      cardRef.current?.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={dialogRef}
      className={styles.modalBackdrop}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}Title`}
      data-pp-dialog=""
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
    >
      <form
        ref={cardRef}
        className={`${styles.modalCard} ${small ? styles.modalCardSmall : ''}`}
        tabIndex={-1}
        aria-busy={busy}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onSubmit();
        }}
      >
        <h2 className={styles.modalTitle} id={`${id}Title`}>
          {title}
        </h2>
        {children}
        <div className={styles.dlgFoot} data-align-group={footAlignGroup}>
          {actions}
        </div>
      </form>
    </div>
  );
}
