import React from 'react';
import { BetaBadge } from '../common/BetaBadge';
import { t } from '../../lib/i18n.mts';
import styles from './NotesHeader.module.css';

export function NotesHeader({ view, children }: { view: 'notebooks' | 'progressions'; children?: React.ReactNode }) {
  return (
    <header className={styles.header}>
      <div className={styles.titleRow}>
        <h1 className={`page-title ${styles.title}`} data-align-group="notesTitle:center-y;notesViews:left">NOTES</h1>
        {view === 'notebooks' && <BetaBadge alignGroup="notesTitle:center-y" />}
        {children}
      </div>
      <nav id="notesViews" className={styles.views} aria-label={t('notes.ws.views')}>
        <a href="notes.html" aria-current={view === 'notebooks' ? 'page' : undefined} data-align-group="notesViews:left">{t('notes.ws.folders')}</a>
        <a href="progressions.html" id="notesProgressionsLink" aria-current={view === 'progressions' ? 'page' : undefined}>{t('notes.ws.progressions')}</a>
      </nav>
    </header>
  );
}
