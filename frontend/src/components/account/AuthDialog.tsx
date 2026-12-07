import React, { useEffect, useId, useRef } from 'react';
import { AuthPanel } from './AuthPanel';
import styles from './AuthPanel.module.css';

export function AuthDialog({ onClose, nativeStatus, signedIn }: {
  onClose: () => void; nativeStatus?: React.ReactNode; signedIn: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (signedIn) dialogRef.current?.close();
  }, [signedIn]);

  function close() {
    dialogRef.current?.close();
  }

  return (
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId} onClose={onClose}
      onCancel={event => {
        if (event.target !== event.currentTarget) return;
        event.stopPropagation();
        if (pending.current) event.preventDefault();
      }}>
      <AuthPanel variant="modal" titleId={titleId} googleButtonId="authDialogGoogleBtn"
        onClose={close} nativeStatus={nativeStatus}
        onPendingChange={next => { pending.current = next; }} />
    </dialog>
  );
}
