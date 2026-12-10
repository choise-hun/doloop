import React from 'react';
import { t } from '../../lib/i18n.mts';
import { PageHeader } from '../layout/PageHeader';
import styles from './NotesHeader.module.css';

// UR-1: TRAILS 머리 기조(큰 제목 + 작은 설명). BETA 필은 제거(사용자 결정 2026-12-10)
export function NotesHeader({ view, children }: { view: 'notebooks' | 'progressions'; children?: React.ReactNode }) {
  return (
    <PageHeader title="NOTES" sub={t('notes.pageSub')} titleAlignGroup="notesTitle:center-y;notesViews:left"
      actions={children}>
      <nav id="notesViews" className={styles.views} aria-label={t('notes.ws.views')}>
        <a href="notes.html" aria-current={view === 'notebooks' ? 'page' : undefined} data-align-group="notesViews:left">{t('notes.ws.folders')}</a>
        <a href="progressions.html" id="notesProgressionsLink" aria-current={view === 'progressions' ? 'page' : undefined}>{t('notes.ws.progressions')}</a>
      </nav>
    </PageHeader>
  );
}
