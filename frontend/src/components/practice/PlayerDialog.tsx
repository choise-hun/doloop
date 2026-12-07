// SL-1 플레이어 대화창 틀(PracticePage에서 분리 — LB-2 SmartPasteModal과 공유)
import React, { useEffect, useRef } from 'react';
import styles from '../../pages/PracticePage.module.css';
import { DialogCloseButton } from '../common/IconButton';

export const DIALOG_FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [tabindex="0"]:not(:disabled)';

function dialogTabStops(card: HTMLFormElement): HTMLElement[] {
  const checkedGroups = new Set(
    Array.from(card.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked:not(:disabled)'), (radio) => radio.name)
  );
  return Array.from(card.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE)).filter((el) => {
    if (el.tabIndex < 0) return false;
    if (el instanceof HTMLInputElement && el.type === 'radio' && el.name && checkedGroups.has(el.name)) {
      return el.checked;
    }
    return true;
  });
}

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
  closeLabel,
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
  /** UX0-2 대화상자 표준: 주면 머리 오른쪽 위에 닫기 X를 두고, 푸터의 취소 버튼을 뺀다(접근 이름·툴팁) */
  closeLabel?: string;
}): React.ReactElement {
  const cardRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const card = cardRef.current;
    if (card) {
      const firstInput = dialogTabStops(card).find((el) => el instanceof HTMLInputElement);
      (firstInput || card).focus();
    }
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
    const card = cardRef.current;
    if (e.key !== 'Tab' || !card) return;
    const focusable = dialogTabStops(card);
    if (focusable.length === 0) {
      e.preventDefault();
      card.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className={styles.modalBackdrop}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}Title`}
      data-pp-dialog=""
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        e.stopPropagation();
        cancel();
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
        {closeLabel ? (
          <div className={styles.dlgHead}>
            <h2 className={styles.modalTitle} id={`${id}Title`}>
              {title}
            </h2>
            <DialogCloseButton id={`${id}Close`} label={closeLabel} disabled={busy} onClick={cancel} />
          </div>
        ) : (
          <h2 className={styles.modalTitle} id={`${id}Title`}>
            {title}
          </h2>
        )}
        {children}
        <div className={styles.dlgFoot} data-align-group={footAlignGroup}>
          {actions}
        </div>
      </form>
    </div>
  );
}
