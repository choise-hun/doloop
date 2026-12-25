// frontend/src/components/songRecord/PracticeSessionCard.tsx
// TRAILS 연습 세션 한 건. PLAYER는 같은 동작을 PlayerSessionSheet에서 쓴다(DCR_구현명세.md §5)
import React, { useState } from 'react';
import styles from './PracticeSessionCard.module.css';
import type { TakeDto } from '../../lib/apiClient';
import { useAuth } from '../../lib/auth';
import type { PracticeSessionCardModel } from '../../lib/episode.mts';
import { buildEpisodePracticeUrl } from '../../lib/episode.mts';
import { segText, fmtSec } from '../../lib/community.mts';
import { TakeItemRow, takeNumbers, type TakePicks } from './SongRecordParts';
import { fmtTrailDay } from './TakeCompare';
import { SessionMemo, useSessionActions, type SessionCallbacks } from './useSessionActions';
import { MoreMenu } from '../common/MoreMenu';
import { NavIcon } from '../common/IconButton';
import { SafeLink } from '../common/SafeLink';
import { t } from '../../lib/i18n.mts';

export interface PracticeSessionCardProps extends SessionCallbacks {
  session: PracticeSessionCardModel;
  surface?: 'day' | 'detail';
  onTakeRemoved?: (sessionId: string, takeId: string) => void;
  onTakeCompleted?: (take: TakeDto) => void;
  /** 화면에서 펼친 테이크 하나. 카드가 여럿이어도 한 건만 열린다 */
  openTake: string | null;
  onToggleTake: (takeId: string) => void;
  /** 곡 전체 번호. 없으면 세션 안에서 센다 */
  numbers?: Map<string, number>;
  /** 비교 중일 때만 */
  picks?: TakePicks;
}

/** 12.25 · 13회 루프 · 커버리지 35% · 0:00–0:38 · 0.75x */
export function sessionMeta(session: PracticeSessionCardModel): string {
  return [
    fmtTrailDay(session.date),
    t('episode.loopsCount', { count: session.loops }),
    session.coveragePct > 0 ? t('episode.aria.coverage', { pct: session.coveragePct }) : '',
    segText(session.a, session.b, session.rate),
  ].filter(Boolean).join(' · ');
}

export function SessionParts({ session, id }: { session: PracticeSessionCardModel; id: string }): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const parts = session.partStats;
  if (parts === null) return <p className={styles.partsUnreadable}>{t('episode.partsUnreadable')}</p>;
  if (parts.length === 0) return null;
  return (
    <div aria-label={t('episode.aria.details')} role="group">
      <button type="button" className={`btnAccordion ${styles.textBtn}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? t('episode.partsFold') : t('episode.partsUnfold', { count: parts.length })}
      </button>
      <div id={id} className={`tlPartStats ${styles.partsList}`} hidden={!open}>
        {parts.map((part, index) => (
          <div key={index} className={styles.partItem}>
            <span className={styles.partName}>{part.name || t('episode.partEmpty')}</span>
            <span className={styles.partStats}>
              {segText(part.a, part.b, part.rate)} · {fmtSec(part.seconds)} · {t('episode.loopsUnit', { loops: part.loops })}
              {part.completed ? ' ✓' : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PracticeSessionCard(props: PracticeSessionCardProps): React.ReactElement {
  const state = useAuth();
  return <OwnedPracticeSessionCard key={`${state.user?.id}:${props.session.sessionId}`} {...props} />;
}

function OwnedPracticeSessionCard({
  session, surface = 'day', onTakeRemoved, onTakeCompleted, onMemoSaved, onSessionDeleted, openTake, onToggleTake, numbers, picks,
}: PracticeSessionCardProps): React.ReactElement {
  const actions = useSessionActions(session, { onMemoSaved, onSessionDeleted });
  const domId = `${surface}-${session.sessionId}`;
  const takes = session.takes || [];
  const no = numbers ?? takeNumbers(takes);
  const headGroup = `sessionHead-${domId}:center-y`;

  return (
    <article className={`card tl-row ${styles.card}`} data-session-id={session.sessionId} data-surface={surface}
      aria-label={`${session.date} ${t('episode.defaultTitle')}`}>
      <div className={styles.sessionHead}>
        <div className={styles.sessionName} data-align-group={headGroup}>
          <b className={`session-title ${styles.sessionTitle}`}>
            {session.songTitle || t('log.noTitleSong')}{session.songArtist ? ` · ${session.songArtist}` : ''}
          </b>
          <small className="session-meta">{sessionMeta(session)}</small>
        </div>
        <span className={`session-time ${styles.sessionTime}`} data-align-group={headGroup}>{fmtSec(session.seconds)}</span>
      </div>

      <div className={styles.tools}>
        <div className={styles.shareStatus}>{actions.shareStatus}</div>
        {/* 영상이 없는 세션은 열 곳이 없다 */}
        {session.videoId && (
          <SafeLink className={styles.practiceLink} href={buildEpisodePracticeUrl(session.videoId, session.a, session.b, session.rate)}>
            <NavIcon icon="play" size={14} />{t('record.practice')}
          </SafeLink>
        )}
        {actions.actions.length > 0 && (
          <MoreMenu id={`sessionMenu-${domId}`} size={44} label={t('record.sessionMore')} items={actions.actions} />
        )}
      </div>
      {actions.message && <p className={styles.actionMsg} role="status">{actions.message}</p>}

      <SessionParts session={session} id={`sessionParts-${domId}`} />

      {takes.length > 0 && (
        <div className={styles.takesList}>
          {takes.map((take) => (
            <TakeItemRow key={take.id} take={take} no={no.get(take.id) ?? 1} open={openTake === take.id} onToggle={onToggleTake} picks={picks}
              onCompleted={onTakeCompleted} onDeleted={(takeId) => onTakeRemoved?.(session.sessionId, takeId)} />
          ))}
        </div>
      )}

      <SessionMemo id={`memoInp-${domId}`} actions={actions} />
      {actions.shareDialog}
    </article>
  );
}
export default PracticeSessionCard;
