// DCR-2: PLAYER 테이크의 ⋯. 그 녹음이 속한 연습 세션의 메모·공유·삭제를 한 시트에 모은다(DCR_구현명세.md §5)
import React from 'react';
import { buildEpisodePracticeUrl, type PracticeSessionCardModel } from '../../lib/episode.mts';
import { fmtSec } from '../../lib/community.mts';
import { t } from '../../lib/i18n.mts';
import controls from '../common/controls.module.css';
import { SafeLink } from '../common/SafeLink';
import { Sheet } from '../common/Sheet';
import { sessionMeta, SessionParts } from './PracticeSessionCard';
import { SessionMemo, useSessionActions, type SessionCallbacks } from './useSessionActions';
import styles from './PracticeSessionCard.module.css';

export function PlayerSessionSheet({ session, songId, onClose, ...callbacks }: SessionCallbacks & {
  session: PracticeSessionCardModel;
  songId: string;
  onClose: () => void;
}): React.ReactElement {
  const actions = useSessionActions(session, callbacks);
  const remove = actions.actions.find((it) => it.key === 'delete-session');
  const busy = actions.savingMemo || actions.busy !== null;

  // 공유 창이 열린 동안에는 시트를 내렸다가 닫히면 다시 올린다(창을 겹치지 않는다)
  if (actions.shareDialog) return actions.shareDialog;
  return (
    <Sheet
      id="sessionSheet"
      title={t('record.tabSessions')}
      closeLabel={t('practice.ariaClose')}
      busy={busy}
      onClose={() => { if (!busy) onClose(); }}
      footer={remove && (
        <button type="button" className={controls.danger} data-session-action={remove.key} disabled={remove.disabled} onClick={remove.onSelect}>
          {remove.label}
        </button>
      )}
    >
      <div className={styles.sheetBody}>
        <div className={styles.sessionHead}>
          <small>{sessionMeta(session)}</small>
          <span className={styles.sessionTime}>{fmtSec(session.seconds)}</span>
        </div>
        <SessionMemo id={`memoInp-player-${session.sessionId}`} actions={actions} />
        <SessionParts session={session} id={`sessionParts-player-${session.sessionId}`} />
        {actions.checkingShares && <p className={styles.shareStatus} role="status">{t('episode.share.checking')}</p>}
        {actions.shareStatus && <div className={styles.shareStatus}>{actions.shareStatus}</div>}
        {actions.message && <p className={styles.actionMsg} role="status">{actions.message}</p>}
        <div className={styles.sheetRows}>
          {actions.actions.filter((it) => it !== remove).map((it) => (
            <button key={it.key} type="button" data-session-action={it.key} data-danger={it.danger || undefined} disabled={it.disabled} onClick={it.onSelect}>
              <span>{it.label}</span>{it.hint && <small>{it.hint}</small>}
            </button>
          ))}
          {session.videoId && (
            <SafeLink href={buildEpisodePracticeUrl(session.videoId, session.a, session.b, session.rate)}>{t('record.practiceSegment')}</SafeLink>
          )}
          <SafeLink href={`log.html?song=${encodeURIComponent(songId)}`}>{t('record.linkLog')}</SafeLink>
        </div>
      </div>
    </Sheet>
  );
}
