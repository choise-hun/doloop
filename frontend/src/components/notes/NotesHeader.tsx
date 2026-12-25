import React from 'react';
import { t } from '../../lib/i18n.mts';
import dc from '../../pages/NotesPage.module.css';
import styles from './NotesHeader.module.css';

// UR-1: TRAILS 머리 기조(큰 제목 + 작은 설명). BETA 필은 제거(사용자 결정 2026-12-10)
export function NotesHeader({ view, children }: { view: 'notebooks' | 'progressions'; children?: React.ReactNode }) {
  return (
    <header data-page-header="top" aria-label={t('notes.pageSub')}>
      <div className={styles.head}>
        <div><small>NOTES</small><h1 data-align-group="notesViews:left">NOTES</h1></div>
        {children}
      </div>
      <nav id="notesViews" className={styles.views} aria-label={t('notes.ws.views')}>
        <a href="notes.html" aria-current={view === 'notebooks' ? 'page' : undefined} data-align-group="notesViews:left">{t('notes.ws.folders')}</a>
        <a href="progressions.html" id="notesProgressionsLink" aria-current={view === 'progressions' ? 'page' : undefined}>{t('notes.ws.progressions')}</a>
      </nav>
    </header>
  );
}

export function ProgressionActions({ loggedIn }: { loggedIn: boolean }) {
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const first = React.useRef<HTMLAnchorElement>(null);
  React.useLayoutEffect(() => { if (open) first.current?.focus(); }, [open]);
  return <div className={dc.headActions}>
    <a className={dc.star} href="notes.html?action=jobs" aria-label={t('notes.ws.aiJobs')}>✦</a>
    {loggedIn && <div className={dc.uploadControl}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } }}>
      <button type="button" className={dc.uploadPill} ref={trigger} aria-expanded={open}
        aria-controls="progUploadMenu" onClick={() => setOpen(!open)}>UPLOAD <span aria-hidden="true">⌄</span></button>
      <div className={dc.uploadMenu} id="progUploadMenu" hidden={!open}>
        <a ref={first} href="notes.html?action=block">{t('notes.block.create')}</a>
        <a href="notes.html?action=upload">{t('notes.ws.upload')}</a>
      </div>
    </div>}
  </div>;
}
