// DCR-2: 연습 세션 하나의 메모·공유·삭제. TRAILS 카드와 PLAYER 시트가 함께 쓴다(DCR_구현명세.md §5)
import React, { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../lib/apiClient';
import { auth, useAuth } from '../../lib/auth';
import { fmtSec } from '../../lib/community.mts';
import type { PracticeSessionCardModel } from '../../lib/episode.mts';
import { communityEnabled } from '../../lib/features';
import { t } from '../../lib/i18n.mts';
import { useNativeNavigationBlock } from '../../lib/nativeNavigation';
import { EpisodeShareDialog } from './EpisodeShareDialog';
import { useEpisodeShares } from './useEpisodeShares';
import styles from './PracticeSessionCard.module.css';

/** 저장 전 메모(세션 id → 원문). 날짜를 옮기거나 시트를 닫아도 남고, 계정이 바뀌면 지운다 */
const drafts = new Map<string, string>();
let draftUid: string | null = null;
auth.onChange((state) => {
  const uid = state.user?.id ?? null;
  if (uid !== draftUid) drafts.clear();
  draftUid = uid;
});

export interface SessionAction {
  key: 'open' | 'edit' | 'remove-recording' | 'withdraw' | 'delete-session';
  label: string;
  hint?: string;
  disabled: boolean;
  danger?: boolean;
  onSelect: () => void;
}

export interface SessionCallbacks {
  onMemoSaved?: (sessionId: string, memo: string) => void;
  /** 없으면 세션 삭제를 보이지 않는다 */
  onSessionDeleted?: (sessionId: string) => void;
}

export function useSessionActions(session: PracticeSessionCardModel, { onMemoSaved, onSessionDeleted }: SessionCallbacks) {
  const id = session.sessionId;
  const { me, user } = useAuth();
  const ownerUid = user?.id;
  const { shares, loading: sharesLoading, complete: sharesComplete, error: sharesError, setShare, removeShare, invalidate } = useEpisodeShares();
  const post = shares.get(id) || null;

  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const sameUser = () => ownerUid === auth.getUser()?.id;
  const isCurrent = () => alive.current && sameUser();
  /** 다시 그려지기 전에 또 눌러도 한 번만 보낸다 */
  const saving = useRef(false);
  const running = useRef(false);

  // ── 메모
  const [saved, setSaved] = useState(session.memo || '');
  useEffect(() => { setSaved(session.memo || ''); }, [session.memo]);
  const [draft, setDraft] = useState<string | null>(() => drafts.get(id) ?? null);
  const [savingMemo, setSavingMemo] = useState(false);
  const [memoStatus, setMemoStatus] = useState('');
  const memo = draft ?? saved;
  useNativeNavigationBlock(savingMemo || memo.trim() !== saved.trim());

  const changeMemo = (value: string) => {
    const next = !saving.current && value === saved ? null : value;
    if (next === null) drafts.delete(id); else drafts.set(id, next);
    setDraft(next);
  };
  const saveMemo = async () => {
    if (saving.current) return;
    saving.current = true;
    setSavingMemo(true);
    setMemoStatus(t('log.statusSaving'));
    try {
      await apiClient.sessions.updateMemo(id, memo);
      if (!sameUser()) return;
      // 화면을 떠난 뒤 성공해도 목록에는 반영한다. 저장하는 사이 더 쓴 글은 초안으로 남긴다
      if (drafts.get(id) === memo) drafts.delete(id);
      onMemoSaved?.(id, memo.trim());
      if (!alive.current) return;
      setSaved(memo.trim());
      setDraft((cur) => (cur === memo ? null : cur));
      setMemoStatus(t('log.statusSaved'));
      setTimeout(() => {
        if (isCurrent()) setMemoStatus((cur) => (cur === t('log.statusSaved') ? '' : cur));
      }, 2000);
    } catch (err: any) {
      if (isCurrent()) setMemoStatus(err?.message || t('log.statusSaveFailed'));
    } finally {
      saving.current = false;
      if (isCurrent()) setSavingMemo(false);
    }
  };

  // ── 공유·삭제
  const [busy, setBusy] = useState<SessionAction['key'] | null>(null);
  const [message, setMessage] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const shareTrigger = useRef<HTMLElement | null>(null);

  const run = async (key: SessionAction['key'], confirmText: string, failText: string, work: () => Promise<void>) => {
    if (running.current || shareOpen || !window.confirm(confirmText)) return;
    running.current = true;
    setBusy(key);
    setMessage('');
    try {
      await work();
    } catch (err: any) {
      if (isCurrent()) setMessage(err?.message || failText);
    } finally {
      running.current = false;
      if (isCurrent()) setBusy(null);
    }
  };

  const openShare = () => {
    shareTrigger.current = document.activeElement as HTMLElement | null;
    setShareOpen(true);
  };
  const withdraw = () => run('withdraw', t('episode.share.withdrawConfirm'), t('episode.share.withdrawFailed'), async () => {
    const res = await apiClient.sessions.withdrawShare(id);
    if (!isCurrent() || !res?.ok) return;
    removeShare(id);
    setMessage(t('episode.share.withdrawn'));
  });
  // 녹음만 내리기: 카드·통계는 그대로(R04 ③)
  const removeRecording = () => run('remove-recording', t('episode.share.removeRecordingConfirm'), t('episode.err.generic'), async () => {
    await apiClient.sessions.removeShareAttachment(id);
    if (isCurrent()) invalidate();
  });
  const deleteSession = () => run('delete-session',
    t('episode.deleteSessionConfirm', { date: session.date, duration: fmtSec(session.seconds) }), t('episode.deleteSessionFailed'), async () => {
      try {
        await apiClient.sessions.remove(id);
      } catch (err: any) {
        if (err?.status !== 404) throw err; // 404는 이미 없는 세션이라 성공과 같다
      }
      if (!sameUser()) return;
      drafts.delete(id);
      onSessionDeleted?.(id);
      if (alive.current) invalidate();
    });

  // 공유 상태 판정 (CM-UI 명세 §4.2)
  const hidden = post?.status === 'moderation_hidden';
  const withdrawn = Boolean(post?.withdrawnAt);
  const paused = post?.status === 'tier_paused' && !withdrawn;
  const published = post?.status === 'published' && !withdrawn;
  const isPaid = me?.limits?.communityWrite ?? (me?.tier === 'pro' || me?.tier === 'pro_plus');
  const named = Boolean(me?.publicName?.trim());
  const cannotShare = !isPaid || !named || session.partStats === null;
  const blockedRepublish = (paused || withdrawn) && !post?.canRepublish;

  const actions: SessionAction[] = [];
  if (communityEnabled() && post) {
    actions.push({
      key: 'edit', label: published ? t('episode.share.edit') : t('episode.share.republish'),
      disabled: hidden || cannotShare || blockedRepublish || busy !== null, onSelect: openShare,
      hint: !isPaid ? t('episode.share.tipProRequired') : !named ? t('episode.share.tipNameRequired')
        : blockedRepublish ? t('episode.share.tipCannotRepublish') : undefined,
    });
    if (post.attachment && !withdrawn) {
      actions.push({ key: 'remove-recording', label: t('episode.share.removeRecording'), disabled: busy !== null, onSelect: () => void removeRecording() });
    }
    if (!withdrawn) {
      actions.push({ key: 'withdraw', label: t('episode.share.withdraw'), danger: true, disabled: busy !== null, onSelect: () => void withdraw() });
    }
  } else if (communityEnabled() && sharesComplete) {
    actions.push({
      key: 'open', label: t('episode.share.title'), disabled: cannotShare || busy !== null, onSelect: openShare,
      hint: !isPaid ? t('episode.share.tipFreeNotice') : !named ? t('episode.share.tipNameNotice') : undefined,
    });
  }
  if (onSessionDeleted) {
    actions.push({ key: 'delete-session', label: t('episode.deleteSession'), danger: true, disabled: busy !== null, onSelect: () => void deleteSession() });
  }

  /** 공유 중이거나 손볼 일이 있을 때만 보인다. 공유하지 않은 세션에는 아무것도 적지 않는다 */
  const shareStatus = !communityEnabled() ? null : sharesError && !post ? (
    <span className={styles.shareError}>
      {t('episode.share.stateError')}{' '}
      <button type="button" className={styles.textBtn} onClick={invalidate}>{t('episode.retry')}</button>
    </span>
  ) : published ? (
    <span className={styles.shareOn}><i data-share-dot aria-hidden="true" />{t('episode.share.published')}</span>
  ) : hidden ? (
    <span className={styles.shareError}>
      {t('episode.share.hidden')}
      {post?.hiddenReason && <small>{t('episode.share.reasonPrefix', { reason: post.hiddenReason })}</small>}
      {withdrawn && <small>{t('episode.share.withdrawn')}</small>}
    </span>
  ) : paused ? <span>{t('episode.share.paused')}</span> : withdrawn ? <span>{t('episode.share.withdrawn')}</span> : null;

  return {
    memo, changeMemo, saveMemo, savingMemo, memoStatus,
    actions, busy, message, shareStatus,
    checkingShares: communityEnabled() && sharesLoading && !sharesComplete && !post,
    shareDialog: shareOpen ? (
      <EpisodeShareDialog
        session={session}
        existingShare={post}
        onRefresh={invalidate}
        triggerEl={shareTrigger.current}
        onClose={() => setShareOpen(false)}
        onSuccess={(next) => { setShare(next); setMessage(t('episode.share.success')); }}
      />
    ) : null,
  };
}

export type SessionActions = ReturnType<typeof useSessionActions>;

/** 메모 입력과 명시 저장 */
export function SessionMemo({ id, actions }: { id: string; actions: SessionActions }): React.ReactElement {
  return (
    <div className={styles.sessionMemo}>
      <textarea id={id} className="inpField" aria-label={t('episode.ariaSessionMemo')} rows={2} maxLength={2000} placeholder={t('log.phSessionMemo')}
        value={actions.memo} onChange={(event) => actions.changeMemo(event.target.value)} />
      <div className={styles.sessionMemoAct}>
        <button type="button" className={styles.textBtn} disabled={actions.savingMemo} onClick={() => void actions.saveMemo()}>
          {t('log.btnSaveMemo')}
        </button>
        <span className={styles.memoStatus} role="status">{actions.memoStatus}</span>
      </div>
    </div>
  );
}
