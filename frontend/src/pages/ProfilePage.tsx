// frontend/src/pages/ProfilePage.tsx
import React, { useEffect, useRef, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { useAuth, auth } from '../lib/auth';
import { t } from '../lib/i18n.mts';
import { apiClient, type CommunityUserDto, type ShareConsentDto } from '../lib/apiClient';
import { formatEpisodeDate } from '../lib/episode.mts';
import { PublicNameForm } from '../components/community/PublicNameForm';
import { PracticeSummaryPanel } from '../components/community/PracticeSummaryPanel';
import { MySharesPanel } from '../components/community/MySharesPanel';
import { MyEpisodeSharesPanel } from '../components/community/MyEpisodeSharesPanel';
import { communityEnabled } from '../lib/features';
import styles from './ProfilePage.module.css';

export function ProfilePage(): React.ReactElement {
  const authState = useAuth();
  const generation = auth.getSessionGeneration();

  const currentUser = authState.user;
  const currentUid = currentUser?.id ?? null;
  const mountedRef = useRef(true);

  useEffect(() => {
    document.title = 'Profile · RE:DO';
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isMeMatching = Boolean(
    authState.me && currentUser && authState.me.id === currentUser.id
  );
  const email = (isMeMatching && authState.me?.email) || currentUser?.email || null;
  const rawDisplayName = isMeMatching ? authState.me?.displayName?.trim() : null;
  const displayName = rawDisplayName ? rawDisplayName : null;
  const rawPublicName = isMeMatching ? authState.me?.publicName?.trim() : null;
  const publicName = rawPublicName ? rawPublicName : null;

  const embedded = auth.isEmbedded();
  const avatarChar = Array.from((displayName || email || '?').trim())[0]?.toUpperCase() ?? '?';

  const identity = `${currentUid ?? ''}:${generation}`;
  const identityNow = () => `${auth.getUser()?.id ?? ''}:${auth.getSessionGeneration()}`;
  const me = isMeMatching ? authState.me : null;
  const saveRef = useRef<{ identity: string } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const summaryKey = me && publicName && !embedded ? `${identity}:${publicName}:${retry}` : '';
  const [summary, setSummary] = useState<{ key: string; controller: AbortController; data?: CommunityUserDto; failed?: boolean } | null>(null);
  const summaryRef = useRef<AbortController | null>(null);
  const currentSummary = summaryKey && summary?.key === summaryKey && summary.controller === summaryRef.current &&
    !summary.controller.signal.aborted ? summary : null;
  const summaryData = currentSummary?.data;
  const summaryFailed = Boolean(currentSummary?.failed);
  const summaryLoading = Boolean(summaryKey && !summaryData && !summaryFailed);
  const saveBusy = saving === identity;
  const namesDisabled = !me || saveBusy;

  useEffect(() => auth.onChange(() => {
    if (identityNow() !== identity) {
      saveRef.current = null;
      summaryRef.current?.abort();
      setSaving(null);
    }
  }), [identity]);

  useEffect(() => {
    if (!currentUid || embedded || !communityEnabled()) return;
    const scrollToSection = () => {
      const id = location.hash.slice(1);
      if (id === 'profileNames' || id === 'profileFolders' || id === 'profileActivity84') {
        document.getElementById(id)?.scrollIntoView();
      }
    };
    scrollToSection();
    window.addEventListener('hashchange', scrollToSection);
    return () => window.removeEventListener('hashchange', scrollToSection);
  }, [identity, embedded, me?.id]);

  useEffect(() => {
    if (!summaryKey || !currentUid || identityNow() !== identity || auth.getMe()?.id !== currentUid) return;
    const controller = new AbortController();
    summaryRef.current = controller;
    const valid = () => mountedRef.current && !controller.signal.aborted &&
      summaryRef.current === controller && identityNow() === identity;
    setSummary({ controller, key: summaryKey });
    void apiClient.community.user(currentUid, { signal: controller.signal }).then(data => {
      if (!valid()) return;
      if (data.id !== currentUid) { setSummary({ controller, key: summaryKey, failed: true }); return; }
      setSummary({ controller, key: summaryKey, data });
    }, () => { if (valid()) setSummary({ controller, key: summaryKey, failed: true }); });
    return () => { controller.abort(); if (summaryRef.current === controller) summaryRef.current = null; };
  }, [summaryKey, currentUid]);

  function acquireSave(): (() => void) | null {
    if (saveRef.current || identityNow() !== identity || auth.getMe()?.id !== currentUid) return null;
    const action = { identity };
    saveRef.current = action;
    setSaving(identity);
    return () => {
      if (mountedRef.current && saveRef.current === action && identityNow() === identity) {
        saveRef.current = null;
        setSaving(null);
      }
    };
  }

  return (
    <AppShell variant="narrow" activeNav="profile">
      <div className={styles.headerBlock} data-align-group="profileCol:left; profileEdges:right">
        <h1 id="profileTitle" className={`page-title ${styles.pageTitle}`}>Profile</h1>
        <p className={`page-sub ${styles.pageSub}`}>{t('profile.pageSub')}</p>
      </div>

      <section
        id="profileAccount"
        className={styles.accountCard}
        data-align-group="profileCol:left; profileEdges:right"
        aria-labelledby="profileAccountTitle"
      >
        <h2 id="profileAccountTitle">{t('settings.secAccount')}</h2>

        {!currentUser ? (
          <div id="profileGuest" className={styles.stack}>
            <a
              id="profileLoginLink"
              className="pillBtn"
              href="settings.html#account"
              target={embedded ? '_blank' : undefined}
              rel={embedded ? 'noopener' : undefined}
            >
              {embedded ? t('settings.loginBlank') : t('settings.loginGoogle')}
            </a>
          </div>
        ) : (
          <div id="profileUser" className={styles.stack}>
            <div id="profileAvatar" className={styles.avatar} aria-hidden="true">{avatarChar}</div>
            {displayName ? <p id="profileDisplayName" className={styles.viewName}>{displayName}</p> : null}
            {email ? (
              <p id="profileEmail">
                {t('settings.accEmailLabel')} {email}
              </p>
            ) : null}
            {publicName && communityEnabled() ? (
              <p id="profilePublicName">
                {t('community.nameLabel')}: {publicName}
              </p>
            ) : null}
            <a id="profileSettingsLink" className={styles.editLink} href="settings.html#account">
              {t('profile.editInSettings')}
            </a>
          </div>
        )}
      </section>
      {currentUser && !embedded ? <>
        {communityEnabled() ? <section id="profileNames" className={styles.accountCard}
          data-align-group="profileCol:left; profileEdges:right" aria-labelledby="profileNamesTitle">
          <h2 id="profileNamesTitle">{t('profile.namesTitle')}</h2>
          <PublicNameForm key={identity} me={me} inputId="profilePublicNameInput" submitId="profilePublicNameSave"
            disabled={namesDisabled} acquireSave={acquireSave}
            onSaved={name => { if (name === publicName) setRetry(n => n + 1); }} />
        </section> : null}
        {communityEnabled() ? <>
        <ShareConsentSection key={`consent:${identity}`} />
        <section id="profileSummary" className={styles.accountCard}
          data-align-group="profileCol:left; profileEdges:right" aria-labelledby="profileSummaryTitle">
          <h2 id="profileSummaryTitle">{t('profile.summaryTitle')}</h2>
          <p>{t('profile.summaryHint')}</p>
          {me ? <p id="profileTier">{t('profile.tierLabel')}: {t(me.tier === 'free' ? 'tier.free' :
            me.tier === 'pro' ? 'tier.pro' : me.tier === 'pro_plus' ? 'tier.proPlus' : 'profile.tierUnknown')}</p> : null}
          {summaryData ? <div id="profilePublicSummary" className={styles.stack}>
            <p id="profileSummaryName">{summaryData.publicName}</p>
            {summaryData.isCreator ? <p id="profileCreator">{summaryData.creatorBadge || t('folder.creator')}</p> : null}
            {summaryData.creatorBio ? <p id="profileBio">{summaryData.creatorBio}</p> : null}
            <p id="profileFollowers">{t('profile.followers', { count: summaryData.followerCount })}</p>
          </div> : <p id="profileSummaryStatus" role="status" aria-live="polite">{t(!me ? 'profile.meUnavailable' :
            !publicName ? 'profile.summaryEmpty' : summaryFailed ? 'profile.summaryFailed' : 'profile.summaryLoading')}</p>}
          {summaryKey && !summaryData ? <button id="profileSummaryRetry" className="ghostBtn" disabled={summaryLoading}
            onClick={() => setRetry(n => n + 1)}>{t('record.retry')}</button> : null}
        </section>
        {me ? <React.Fragment key={identity}>
          <section id="profileFolders" className={`${styles.accountCard} ${styles.profileFolders}`}
            data-align-group="profileCol:left; profileEdges:right" aria-labelledby="profileFoldersTitle">
            <h2 id="profileFoldersTitle">{t('community.mySharesLink')}</h2>
            <MySharesPanel me={me} onRequireName={() => document.getElementById('profilePublicNameInput')?.focus()} />
          </section>
          <section id="profileActivity84" className={styles.accountCard}
            data-align-group="profileCol:left; profileEdges:right" aria-labelledby="profileActivity84Title">
            <h2 id="profileActivity84Title">{t('community.summaryTitle')}</h2>
            <PracticeSummaryPanel identity={identity} />
          </section>
          <MyEpisodeSharesPanel />
        </React.Fragment> : null}
        </> : null}
      </> : null}

    </AppShell>
  );
}

/** ISO 시각 → 사용자 지역 날짜 문구 */
function consentDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return formatEpisodeDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
}

/**
 * S3b-4 D8: 커뮤니티 공유 동의 상태와 녹음 첨부 동의 철회·재동의.
 * 부모가 계정·세션 세대(identity)로 key를 주므로 계정이 바뀌면 상태가 새로 시작된다.
 */
function ShareConsentSection(): React.ReactElement {
  const [consent, setConsent] = useState<ShareConsentDto | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const aliveRef = useRef(true);
  const busyRef = useRef(false);
  const removeAllRef = useRef<HTMLButtonElement>(null);
  const withdrawRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoadFailed(false);
    apiClient.community.shareConsent(ctrl.signal)
      .then((c) => { if (!ctrl.signal.aborted) setConsent(c); })
      .catch(() => { if (!ctrl.signal.aborted) setLoadFailed(true); });
    return () => ctrl.abort();
  }, [reload]);

  // 확인 창을 열면 첫 버튼, 취소로 닫으면(다시 그려진) 철회 버튼에 포커스
  const returnFocusRef = useRef(false);
  useEffect(() => {
    if (asking) removeAllRef.current?.focus();
    else if (returnFocusRef.current) { returnFocusRef.current = false; withdrawRef.current?.focus(); }
  }, [asking]);

  const run = async (work: () => Promise<{ consent: ShareConsentDto; removed: number }>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    try {
      const res = await work();
      if (!aliveRef.current) return;
      setConsent(res.consent);
      setAsking(false);
      setMsg({
        kind: 'ok',
        text: t('profile.shareConsent.done', {
          removed: res.removed > 0 ? t('profile.shareConsent.removedCount', { count: res.removed }) : '',
        }),
      });
    } catch {
      if (!aliveRef.current) return;
      setMsg({ kind: 'err', text: t('profile.shareConsent.saveFailed') });
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  };

  const withdraw = (removeExisting: boolean) => run(async () => {
    const r = await apiClient.community.withdrawRecordingConsent(removeExisting);
    return { consent: r.consent, removed: r.removedAttachments };
  });
  const reagree = () => run(async () => {
    if (!consent) throw new Error('no consent');
    return { consent: await apiClient.community.agreeShareConsent(consent.noticeVersion), removed: 0 };
  });
  const cancelAsk = () => {
    returnFocusRef.current = true;
    setAsking(false);
  };

  const recordingOff = Boolean(consent && consent.cardShareAllowed && !consent.recordingAllowed && consent.recordingWithdrawnAt);
  const status = !consent ? null
    : consent.recordingAllowed ? t('profile.shareConsent.on', { date: consentDate(consent.consentedAt) })
      : recordingOff ? t('profile.shareConsent.recordingOff', { date: consentDate(consent.recordingWithdrawnAt) })
        : t('profile.shareConsent.none');

  return (
    <section id="profileShareConsent" className={styles.accountCard}
      data-align-group="profileCol:left; profileEdges:right" aria-labelledby="profileShareConsentTitle">
      <h2 id="profileShareConsentTitle">{t('profile.shareConsent.title')}</h2>
      {loadFailed ? <>
        <p id="shareConsentStatus" role="status" aria-live="polite">{t('profile.shareConsent.loadFailed')}</p>
        <button type="button" id="shareConsentRetry" className="ghostBtn" onClick={() => setReload((n) => n + 1)}>
          {t('record.retry')}
        </button>
      </> : <p id="shareConsentStatus" role="status" aria-live="polite">{status}</p>}
      {consent?.recordingAllowed && !asking ? (
        <button ref={withdrawRef} type="button" id="shareConsentWithdraw" className="ghostBtn" disabled={busy}
          onClick={() => setAsking(true)}>
          {t('profile.shareConsent.withdraw')}
        </button>
      ) : null}
      {consent?.recordingAllowed && asking ? (
        <div id="shareConsentWithdrawAsk" className={styles.stack} role="group"
          aria-labelledby="shareConsentWithdrawAskText"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cancelAsk(); } }}>
          <p id="shareConsentWithdrawAskText">{t('profile.shareConsent.withdrawAsk')}</p>
          <div className={styles.consentActions}>
            <button ref={removeAllRef} type="button" id="withdrawRemoveAll" className="ghostBtn" disabled={busy}
              onClick={() => void withdraw(true)}>
              {t('profile.shareConsent.removeAll')}
            </button>
            <button type="button" id="withdrawKeep" className="ghostBtn" disabled={busy}
              onClick={() => void withdraw(false)}>
              {t('profile.shareConsent.keep')}
            </button>
            <button type="button" id="withdrawCancel" className="ghostBtn" disabled={busy}
              onClick={cancelAsk}>
              {t('profile.shareConsent.cancel')}
            </button>
          </div>
        </div>
      ) : null}
      {recordingOff ? (
        <button type="button" id="shareConsentReagree" className="ghostBtn" disabled={busy} onClick={() => void reagree()}>
          {t('profile.shareConsent.reagree')}
        </button>
      ) : null}
      <p id="shareConsentMsg" className={`msg${msg ? ' ' + msg.kind : ''}`} role="status" aria-live="polite">
        {msg?.text}
      </p>
    </section>
  );
}
