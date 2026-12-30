// frontend/src/pages/SettingsPage.tsx
import React, { useEffect, useRef, useState } from 'react';
import { getWeekView, setWeekView } from '../lib/weekView';
import { AppShell } from '../components/layout/AppShell';
import { OpsPanel } from '../components/ops/OpsPanel';
import { SafeLink } from '../components/common/SafeLink';
import { auth, canUseAi, useAuth } from '../lib/auth';
import { apiClient, CreditsSummaryDto, NotionSyncStatusDto } from '../lib/apiClient';
import { SETTINGS_GROUPS, resolveSettingsHash } from '../lib/settingsRegistry.mts';
import { tierLabel } from '../lib/jobError.mts';
import { communityErrorKey } from '../lib/community.mts';
import { getLangChoice, onLangChange, setLang, t, type I18nKey, type LangChoice, type LocaleCode } from '../lib/i18n.mts';
import { drive } from '../lib/drive';
import { getTheme, raw, setTheme, THEME_EVENT } from '../lib/security';
import commStyles from '../components/community/Community.module.css';
import { communityEnabled } from '../lib/features';
import { DisplayNameForm } from '../components/account/DisplayNameForm';
import { AuthPanel, authErrorKey } from '../components/account/AuthPanel';
import authStyles from '../components/account/AuthPanel.module.css';
import { PracticeSchedule } from '../components/settings/PracticeSchedule';
import { Capacitor } from '@capacitor/core';
import styles from './SettingsPage.module.css';

const LANG_LABEL_KEY: Record<LangChoice, I18nKey> = {
  auto: 'settings.langAuto',
  ko: 'settings.langKo',
  en: 'settings.langEn',
  ja: 'settings.langJa',
};

function AuthMethods({ email, linked, disabled }: {
  email: string; linked: { google: boolean; email: boolean }; disabled: boolean;
}) {
  const [active, setActive] = useState<'change' | 'password' | 'google'>();
  const [message, setMessage] = useState<{ key: I18nKey; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [panelBusy, setPanelBusy] = useState(false);
  const pending = useRef(false);
  const confirmId = 'auth-confirm-' + React.useId();
  const locked = busy || panelBusy;

  function select(next: typeof active) {
    if (locked) return;
    setActive(active === next ? undefined : next);
    setMessage(undefined);
  }

  async function linkGoogle() {
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    setMessage(undefined);
    const generation = auth.getSessionGeneration();
    try {
      await auth.linkGoogleIdentity();
      if (generation === auth.getSessionGeneration()) setActive(undefined);
    } catch (error) {
      if (generation === auth.getSessionGeneration()) setMessage({ key: authErrorKey(error), error: true });
    } finally {
      pending.current = false;
      if (generation === auth.getSessionGeneration()) setBusy(false);
    }
  }

  return (
    <section id="authMethodsPanel" className={authStyles.methods} aria-labelledby="authMethodsTitle">
      <h3 id="authMethodsTitle">{t('auth.methodsTitle')}</h3>
      <div className={authStyles.methodRow}>
        <span data-align-group="authMethodRow:center-y@481">{t('auth.methodGoogle')}</span>
        <span className={authStyles.methodActions} data-align-group="authMethodRow:center-y@481">
          {linked.google ? <span className={authStyles.badge}>{t('auth.methodLinked')}</span> : (
            <button type="button" aria-expanded={active === 'google'} disabled={locked || disabled}
              onClick={() => select('google')}>{t('auth.methodLinkGoogle')}</button>
          )}
        </span>
      </div>
      <div className={authStyles.methodRow}>
        <span data-align-group="authMethodRowEmail:center-y@481">{t('auth.methodEmail')}</span>
        <span className={authStyles.methodActions} data-align-group="authMethodRowEmail:center-y@481">
          {linked.email && <span className={authStyles.badge}>{t('auth.methodLinked')}</span>}
          <button type="button" aria-expanded={active === 'change' || active === 'password'}
            disabled={locked || disabled} onClick={() => select(linked.email ? 'change' : 'password')}>
            {t(linked.email ? 'auth.methodChangePw' : 'auth.methodAddPw')}
          </button>
        </span>
      </div>
      {active === 'google' && !linked.google && (
        <div className={authStyles.form} role="group" aria-labelledby={confirmId}>
          <h3 id={confirmId}>{t('auth.titleLinkGoogle')}</h3>
          <p>{t('auth.linkGoogleConfirm', { email })}</p>
          <button type="button" className={authStyles.primary} data-primary-cta="true"
            disabled={locked || disabled} onClick={() => void linkGoogle()}>{t('auth.submitLinkGoogle')}</button>
          <button type="button" className={authStyles.text} disabled={locked}
            onClick={() => select(undefined)}>{t('auth.cancelBtn')}</button>
        </div>
      )}
      {(active === 'password' || active === 'change') && (
        <AuthPanel key={active} variant="inline" initialEmail={email}
          initialMode={active === 'password' ? 'link_password' : 'recovery'}
          onPendingChange={setPanelBusy}
          onClose={() => { setPanelBusy(false); setActive(undefined); setMessage(undefined); }}
          onSuccess={key => {
            setPanelBusy(false);
            setActive(undefined);
            setMessage({ key });
          }} />
      )}
      {message && <p role={message.error ? 'alert' : 'status'}
        className={message.error ? authStyles.error : authStyles.notice}>{t(message.key)}</p>}
    </section>
  );
}

export function SettingsPage(): React.ReactElement {
  useEffect(() => {
    document.title = '설정 · RE:DO'; // i18n-keep: RZ3-4 소스 문자열 단언
  }, []);

  const authState = useAuth();
  const user = authState.user;
  const signedIn = Boolean(authState.user);
  const activeUid = authState.user?.id ?? null;
  const embedded = auth.isEmbedded();
  const authMode = authState.recoveryMode ? 'recovery'
    : authState.linkPasswordMode ? 'link_password'
      : authState.passwordResetRequestMode ? 'forgot' : undefined;
  const accountDisclosure = useRef<HTMLDetailsElement>(null);
  const [authNotice, setAuthNotice] = useState<{ generation: number; key: I18nKey }>();

  useEffect(() => {
    if (!authMode || embedded) return;
    setAuthNotice(undefined);
    if (accountDisclosure.current) accountDisclosure.current.open = true;
  }, [authMode, embedded]);

  // 계정 상태
  const [accMsg, setAccMsg] = useState<{ text: string; kind: '' | 'ok' | 'err' }>({ text: '', kind: '' });
  const [delConfirm, setDelConfirm] = useState('');
  const [busyAuth, setBusyAuth] = useState(false);

  // Google Drive 저장소 상태
  const [driveMsg, setDriveMsg] = useState<{ text: string; kind: '' | 'ok' | 'err' }>({ text: '', kind: '' });
  const [busyDrive, setBusyDrive] = useState(false);

  // 노션 ZIP 입출력 상태
  const [exportAudio, setExportAudio] = useState(true);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [previewSummary, setPreviewSummary] = useState('');
  const [previewItems, setPreviewItems] = useState<Array<{ text: string; isErr?: boolean }>>([]);
  const [nxMsg, setNxMsg] = useState<{ text: string; kind: '' | 'ok' | 'err' }>({ text: '', kind: '' });
  const [busyNx, setBusyNx] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 실시간 노션 동기화 상태
  const [syncState, setSyncState] = useState<NotionSyncStatusDto>({
    enabled: false,
    pending: 0,
    failed: 0,
  });

  // AI 분석 크레딧(M1-3c): 잔액은 /me credits, 다음 지급은 GET /credits
  const [creditSummary, setCreditSummary] = useState<CreditsSummaryDto | null>(null);

  // 커뮤니티 설정 스위치(M2-23 D5, S5: 낙관적 + 되돌림)
  const [optAutosync, setOptAutosync] = useState<boolean | null>(null);
  const [optPracticeLog, setOptPracticeLog] = useState<boolean | null>(null);
  const [commErr, setCommErr] = useState<{ key: string; vars?: Record<string, string> } | null>(null);
  const commBusyRef = useRef(new Set<string>());

  useEffect(() => {
    setOptAutosync(null);
    setOptPracticeLog(null);
    setCommErr(null);
  }, [authState.me?.id, authState.me?.shareAutosync, authState.me?.sharePracticeLog]);

  const canCommunityWrite = Boolean(authState.me?.limits?.communityWrite);
  const hasPublicName = Boolean(authState.me?.publicName);
  const currentAutosync = optAutosync !== null ? optAutosync : Boolean(authState.me?.shareAutosync);
  const currentPracticeLog = optPracticeLog !== null ? optPracticeLog : Boolean(authState.me?.sharePracticeLog);

  const handleToggleAutosync = async () => {
    if (!canCommunityWrite || commBusyRef.current.has('autosync')) return;
    const generation = auth.getSessionGeneration();
    commBusyRef.current.add('autosync');
    setCommErr(null);
    const prev = currentAutosync;
    const next = !prev;
    setOptAutosync(next);
    try {
      const updated = await auth.updateProfile({ shareAutosync: next });
      if (generation !== auth.getSessionGeneration()) return;
      setOptAutosync(typeof updated?.shareAutosync === 'boolean' ? updated.shareAutosync : next);
    } catch (e) {
      if (generation !== auth.getSessionGeneration() || (e as Error)?.name === 'AbortError') return;
      setOptAutosync(prev);
      setCommErr(communityErrorKey(e));
    } finally {
      commBusyRef.current.delete('autosync');
    }
  };

  const handleTogglePracticeLog = async () => {
    if (!canCommunityWrite || !hasPublicName || commBusyRef.current.has('practiceLog')) return;
    const generation = auth.getSessionGeneration();
    commBusyRef.current.add('practiceLog');
    setCommErr(null);
    const prev = currentPracticeLog;
    const next = !prev;
    setOptPracticeLog(next);
    try {
      const updated = await auth.updateProfile({ sharePracticeLog: next });
      if (generation !== auth.getSessionGeneration()) return;
      setOptPracticeLog(typeof updated?.sharePracticeLog === 'boolean' ? updated.sharePracticeLog : next);
    } catch (e) {
      if (generation !== auth.getSessionGeneration() || (e as Error)?.name === 'AbortError') return;
      setOptPracticeLog(prev);
      setCommErr(communityErrorKey(e));
    } finally {
      commBusyRef.current.delete('practiceLog');
    }
  };

  // 고급 설정(노션) 접힘: 노션 관련 해시로 들어오면 펼친다
  // 노션 바로가기 및 화면 테마
  const [nlPractice, setNlPractice] = useState(() => raw.get('ulp:notion-practice'));
  const [nlNotes, setNlNotes] = useState(() => raw.get('ulp:notion-notes'));
  const [nlMsg, setNlMsg] = useState('');
  const [weekView, selectWeekView] = useState(getWeekView);
  const [weekUnconfirmed, setWeekUnconfirmed] = useState(false);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      selectWeekView(getWeekView());
      setWeekUnconfirmed(false);
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  const [themeVal, setThemeVal] = useState<'light' | 'dark' | ''>(() => getTheme());
  useEffect(() => {
    const sync = () => setThemeVal(getTheme());
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);

  // Resolve only registered IDs. A new hash or auth generation cancels queued focus.
  const navigateHashRef = useRef<() => void>(() => {});
  const retryPendingHashRef = useRef<() => void>(() => {});
  // Reset only the outer disclosures, before this identity's hash navigation.
  // The mounted body and nested account-deletion disclosure retain their state.
  useEffect(() => {
    for (const id of ['account', 'credits', 'community', 'practiceSchedule', 'appearanceLanguage', 'advancedData']) {
      const detail = document.querySelector<HTMLDetailsElement>(`details[data-setting-disclosure="${id}"]`);
      if (detail) detail.open = false;
    }
  }, [activeUid]);
  useEffect(() => {
    let sequence = 0;
    let frame = 0;
    let disposed = false;
    let pending = false;
    const navigate = () => {
      const current = ++sequence;
      cancelAnimationFrame(frame);
      const hash = window.location.hash;
      const destination = resolveSettingsHash(hash, SETTINGS_GROUPS);
      pending = Boolean(destination);
      if (!destination) return;
      const item = SETTINGS_GROUPS.flatMap(group => group.items).find(item => item.renderKey === destination.renderKey);
      if (!item) return;
      if (item.availability === 'native' && !Capacitor.isNativePlatform()) return;
      if (item.availability === 'signedIn' && !signedIn) return;
      if (item.availability === 'owner' && (!signedIn || authState.me?.id !== activeUid || authState.me?.role !== 'owner')) return;
      const target = document.getElementById(destination.targetId);
      if (!target) return; // Retry after auth or conditional credit targets render.
      const generation = auth.getSessionGeneration();
      // Clicking the native summary also updates the existing React onToggle owner.
      const details: HTMLDetailsElement[] = [];
      for (let parent = target.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) details.unshift(parent);
      }
      if (target instanceof HTMLDetailsElement) details.push(target);
      if (['account', 'credits', 'community', 'practiceSchedule'].includes(destination.targetId)) {
        const ownDetails = target.querySelector<HTMLDetailsElement>(`:scope > details[data-setting-disclosure="${destination.targetId}"]`);
        if (ownDetails) details.push(ownDetails);
      }
      if (destination.targetId === 'ops') {
        const ownDetails = target.querySelector('details');
        if (ownDetails) details.push(ownDetails);
      }
      for (const detail of details) {
        if (!detail.open) detail.querySelector<HTMLElement>(':scope > summary')?.click();
      }
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (disposed || sequence !== current || window.location.hash !== hash || generation !== auth.getSessionGeneration() || !target.isConnected) return;
          if (auth.getUser()?.id !== (activeUid ?? undefined)) return;
          if (item.availability === 'owner' && (auth.getMe()?.id !== activeUid || auth.getMe()?.role !== 'owner')) return;
          if (details.some(detail => !detail.open)) return;
          const section = target.closest<HTMLElement>('section');
          const disabled = target.matches(':disabled, [aria-disabled="true"]');
          const focusTarget = disabled ? (section?.querySelector<HTMLElement>('h2') ?? section?.querySelector<HTMLElement>('summary')) : target;
          if (!focusTarget || !focusTarget.checkVisibility({ visibilityProperty: true })) return;
          if (!focusTarget.matches('a[href], button, input, select, textarea, summary, [tabindex]')) focusTarget.tabIndex = -1;
          focusTarget.scrollIntoView({ block: 'start', behavior: 'instant' });
          focusTarget.focus({ preventScroll: true });
          pending = false;
        });
      });
    };
    navigateHashRef.current = navigate;
    retryPendingHashRef.current = () => { if (pending) navigate(); };
    window.addEventListener('hashchange', navigate);
    navigate();
    return () => {
      disposed = true;
      sequence++;
      cancelAnimationFrame(frame);
      navigateHashRef.current = () => {};
      retryPendingHashRef.current = () => {};
      window.removeEventListener('hashchange', navigate);
    };
  }, [activeUid, signedIn, authState.me?.id, authState.me?.role]);

  useEffect(() => {
    retryPendingHashRef.current();
  }, [creditSummary]);

  const [langChoice, setLangChoiceState] = useState<LangChoice>(() => getLangChoice());
  const pendingLocaleRef = useRef<{ locale: LocaleCode | null; generation: number } | undefined>(undefined);
  const syncingLocaleRef = useRef(false);
  useEffect(() => onLangChange(() => setLangChoiceState(getLangChoice())), []);
  const handleLangChange = (next: LangChoice) => {
    setLangChoiceState(next);
    setLang(next);
    if (!user) return;
    pendingLocaleRef.current = { locale: next === 'auto' ? null : next, generation: auth.getSessionGeneration() };
    if (syncingLocaleRef.current) return;
    syncingLocaleRef.current = true;
    void (async () => {
      while (pendingLocaleRef.current !== undefined) {
        const target = pendingLocaleRef.current;
        pendingLocaleRef.current = undefined;
        if (target.generation !== auth.getSessionGeneration()) continue;
        try { await apiClient.me.update({ locale: target.locale }); }
        catch (err) { console.warn('[i18n] locale sync failed:', err); }
      }
      syncingLocaleRef.current = false;
    })();
  };

  const syncReqSeqRef = useRef(0);

  const resetAllUserFields = () => {
    setPreviewToken(null);
    setPreviewSummary('');
    setPreviewItems([]);
    setNxMsg({ text: '', kind: '' });
    if (fileInputRef.current) fileInputRef.current.value = '';
    setCreditSummary(null);
    setSyncState({ enabled: false, pending: 0, failed: 0 });
    setDriveMsg({ text: '', kind: '' });
  };

  const loadSyncStatusForUid = async (uid: string) => {
    const mySeq = ++syncReqSeqRef.current;
    try {
      const s = await apiClient.notionSync.status();
      if (activeUid !== uid || mySeq !== syncReqSeqRef.current) return;
      setSyncState(s || { enabled: false, pending: 0, failed: 0 });
    } catch (e: any) {
      if (activeUid !== uid || mySeq !== syncReqSeqRef.current) return;
      // 상태를 못 가져오면 동기화 꺼짐으로 둔다(Drive 전환 잠금은 이 값으로만 판단)
    }
  };

  useEffect(() => {
    resetAllUserFields();
    if (!activeUid) return;

    void loadSyncStatusForUid(activeUid);
  }, [activeUid]);

  // 유료 계정(유예 중 포함 — /me tier가 유료)만 다음 지급·유예 끝 정보를 받는다
  const meTier = authState.me ? authState.me.tier || 'free' : '';
  useEffect(() => {
    if (!activeUid || !meTier || meTier === 'free') return;
    let alive = true;
    apiClient.credits
      .summary()
      .then((c) => {
        if (alive && activeUid === auth.getUser()?.id) setCreditSummary(c);
      })
      .catch(() => {
        /* 다음 지급 줄만 빠진다 */
      });
    return () => {
      alive = false;
    };
  }, [activeUid, meTier]);

  const aiAllowed = canUseAi(authState.me);
  const meCredits = (authState.me && authState.me.credits) || { monthly: 0, purchased: 0 };
  const kstDay = (iso: string | null | undefined): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }).format(d);
  };
  const nextGrantText = (() => {
    if (!creditSummary || !(creditSummary.monthlyGrant > 0)) return '';
    const day = kstDay(creditSummary.nextGrantAt);
    return day ? t('settings.creditNext', { day, grant: creditSummary.monthlyGrant }) : '';
  })();
  // M1-3e 유예: 무료로 바꿨어도 주기 끝까지 Pro — 끝나는 날과 그때 사라질 월 지급분
  const graceText = (() => {
    const day = kstDay(creditSummary?.monthlyExpiresAt);
    if (!day) return '';
    const left = meCredits.monthly > 0 ? t('settings.creditGraceLoss', { left: meCredits.monthly }) : '';
    return t('settings.creditGraceChange', { day, left });
  })();

  // 프로필 및 쿼터 계산
  const email = (authState.me && authState.me.email) || (authState.user && authState.user.email) || '';
  const displayName = (authState.me && authState.me.displayName) || '';
  const nameSuffix = displayName && displayName !== email.split('@')[0] ? `(${displayName})` : '';
  const quota = (authState.me && authState.me.takeQuotaBytes) || 209715200;
  const used = (authState.me && authState.me.takeUsedBytes) || 0;
  const quotaText = `${(used / 1048576).toFixed(1)}MB / ${Math.round(quota / 1048576)}MB`;
  const isDrive = Boolean(authState.me && authState.me.storageProvider === 'drive');

  // UF-3: 옛 위쪽 목록(#settingsGroups)의 카드 모양을 접이식 제목줄로 합친다 — 제목 + 보이는 하위 항목 줄
  const groupSummary = (groupId: string): React.ReactElement | null => {
    const group = SETTINGS_GROUPS.find(g => g.id === groupId);
    if (!group) return null;
    const items = group.items.filter(item => item.availability === 'always' ||
      (item.availability === 'native' && Capacitor.isNativePlatform()) ||
      (item.availability === 'signedIn' && signedIn) ||
      (item.availability === 'owner' && signedIn && authState.me?.id === activeUid && authState.me?.role === 'owner'));
    return (
      <>
        <strong className={styles.sumTitle}>{t(group.titleKey as I18nKey)}</strong>
        <span className={styles.sumSub}>{items.map(item => t(item.titleKey as I18nKey)).join(' · ')}</span>
      </>
    );
  };

  return (
    <AppShell variant="narrow" activeNav="settings" showThemeToggle={false}>
      <div className={styles.headerBlock} data-align-group="col: left">
        <h1 className={`page-title ${styles.pageTitle}`}>Setting</h1>
        <p className={`page-sub ${styles.pageSub}`}>
          {t('settings.pageSub')}
        </p>
      </div>

      {/* 1. 계정 및 Google Drive 저장소 */}
      <section className={`set-sec ${styles.setSec} ${styles.serviceSection}`} data-align-group="col: left; secs: right" id="account" data-setting-render-key="account" aria-labelledby="hAccount">
        <details ref={accountDisclosure} className={styles.serviceDisclosure} data-setting-disclosure="account">
          <summary className={styles.serviceSummary} data-align-group="accountDisclosure:left,right">{groupSummary('accountStorage')}</summary>
          <div className={styles.serviceBody} data-align-group="accountDisclosure:left,right">
        <h2 id="hAccount">{t('settings.secAccount')}</h2>
        <p id="accDesc" hidden={signedIn}>{t('settings.accDesc')}</p>

        {authMode && !embedded && (
          <AuthPanel key={authMode + ':' + (activeUid ?? '')} variant="inline" initialMode={authMode}
            initialEmail={user?.email} onClose={auth.clearAuthMode} onSuccess={key => {
              setAuthNotice({ generation: auth.getSessionGeneration(), key });
            }} />
        )}
        {authNotice && !authMode && authNotice.generation === auth.getSessionGeneration() && (
          <p role="status" className={authStyles.notice}>{t(authNotice.key)}</p>
        )}
        <div id="accGuest" className={styles.stack} hidden={signedIn || Boolean(authMode && !embedded)}>
          {embedded ? <SafeLink
            className="pillBtn"
            id="btnLoginBlank"
            href="settings.html#account"
            target="_blank"
            rel="noopener"
          >
            {t('settings.loginBlank')}
          </SafeLink> : !signedIn && !authMode && <AuthPanel variant="inline" googleButtonId="btnLogin" />}
        </div>

        <div className={styles.stack} id="accUser" hidden={!signedIn || Boolean(authMode && !embedded)}>
          <div className={styles.settingRow}>
            <div className={styles.settingRowInfo}>
              <span className={styles.settingRowLabel}>{t('settings.accEmailLabel')}</span>
              <span className={styles.settingRowValue}>
                <b id="accEmail">{email}</b>{' '}
                <span id="accName" className="hint">
                  {nameSuffix}
                </span>
              </span>
            </div>
            <div className={styles.settingRowActions}>
              <button
                className="ghostBtn"
                type="button"
                id="btnLogout"
                disabled={busyAuth}
                onClick={async () => {
                  setBusyAuth(true);
                  try {
                    await auth.signOut();
                    setAccMsg({ text: t('settings.logoutSuccess'), kind: 'ok' });
                  } catch (e: any) {
                    setAccMsg({ text: (e && e.message) || t('settings.logoutFail'), kind: 'err' });
                  } finally {
                    setBusyAuth(false);
                  }
                }}
              >
                {t('settings.logoutBtn')}
              </button>
            </div>
          </div>
          <DisplayNameForm />
          {activeUid && !embedded && !authMode && <AuthMethods key={activeUid} email={user?.email ?? email}
            linked={authState.linkedProviders} disabled={busyAuth || !authState.configured ||
              ['opening', 'waiting', 'exchanging'].includes(authState.login?.status ?? '')} />}

          <div className={styles.panel} id="driveStoragePanel">
            <h3>{t('settings.driveTitle')}</h3>
            <div className={styles.field} id="accQuota">
              <div className={styles.quotaHead}>
                <span className={styles.lab}>{t('settings.quotaTitle')}</span>
                <span id="quotaText" className={styles.quotaValue}>{quotaText}</span>
              </div>
              <progress className={`tl-bar ${styles.quotaBar}`} id="quotaBar" max={quota} value={used} />
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingRowInfo}>
                <p className="hint">
                  {t('settings.driveHintPre')}<b>{t('settings.driveHintBold')}</b>{t('settings.driveHintPost')}
                </p>
                <p className={styles.driveStatus} id="driveProviderText">
                  {authState.me
                    ? isDrive
                      ? t('settings.driveUsing')
                      : t('settings.driveDefault')
                    : ''}
                </p>
              </div>
              <div className={styles.settingRowActions}>
                <button
                  className="pillBtn"
                  type="button"
                  id="btnDriveEnable"
                  hidden={isDrive}
                  disabled={busyDrive || syncState.enabled}
                  onClick={async () => {
                    const generation = auth.getSessionGeneration();
                    setDriveMsg({ text: '', kind: '' });
                    setBusyDrive(true);
                    try {
                      await drive.enableDriveStorage();
                      if (generation !== auth.getSessionGeneration()) return;
                      setDriveMsg({ text: t('settings.driveEnableSuccess'), kind: 'ok' });
                      await auth.fetchMe();
                    } catch (err: any) {
                      if (generation !== auth.getSessionGeneration() || err?.name === 'AbortError') return;
                      setDriveMsg({
                        text: (err && err.message) || t('settings.driveEnableFail'),
                        kind: 'err',
                      });
                    } finally {
                      setBusyDrive(false);
                    }
                  }}
                >
                  {t('settings.driveEnableBtn')}
                </button>
                <button
                  className="ghostBtn"
                  type="button"
                  id="btnDriveDisable"
                  hidden={!isDrive}
                  disabled={busyDrive}
                  onClick={async () => {
                    const generation = auth.getSessionGeneration();
                    setDriveMsg({ text: '', kind: '' });
                    setBusyDrive(true);
                    try {
                      await drive.disableDriveStorage();
                      if (generation !== auth.getSessionGeneration()) return;
                      setDriveMsg({ text: t('settings.driveDisableSuccess'), kind: 'ok' });
                      await auth.fetchMe();
                    } catch (err: any) {
                      if (generation !== auth.getSessionGeneration() || err?.name === 'AbortError') return;
                      setDriveMsg({ text: (err && err.message) || t('settings.driveDisableFail'), kind: 'err' });
                    } finally {
                      setBusyDrive(false);
                    }
                  }}
                >
                  {t('settings.driveDisableBtn')}
                </button>
                <button
                  className="ghostBtn"
                  type="button"
                  id="btnDriveMigrate"
                  hidden={!isDrive}
                  disabled={busyDrive || syncState.enabled}
                  onClick={async () => {
                    if (!window.confirm(t('settings.driveMigrateConfirm'))) return;
                    setBusyDrive(true);
                    setDriveMsg({ text: t('settings.driveMigrateStart'), kind: '' });
                    try {
                      const res = await drive.migrateAllToDrive((p) => {
                        setDriveMsg({ text: t('settings.driveMigrateProgress', { current: p.current, total: p.total }), kind: '' });
                      });
                      setDriveMsg({
                        text: t('settings.driveMigrateDone', { migrated: res.migrated, skipped: res.skipped }),
                        kind: 'ok',
                      });
                      await auth.fetchMe();
                    } catch (err: any) {
                      setDriveMsg({ text: (err && err.message) || t('settings.driveMigrateFail'), kind: 'err' });
                    } finally {
                      setBusyDrive(false);
                    }
                  }}
                >
                  {t('settings.driveMigrateBtn')}
                </button>
              </div>
            </div>
            <p className={`msg${driveMsg.kind ? ' ' + driveMsg.kind : ''}`} id="driveStatusMsg" role="status">
              {driveMsg.text}
            </p>
            <p className="msg err" id="driveConflictNotice" role="status" hidden={!syncState.enabled}>
              {t('settings.driveConflictNotice')}
            </p>
          </div>

          <details className={styles.dangerDisclosure}>
            <summary>{t('settings.delAccSummary')}</summary>
            <div className={`${styles.stackTight} ${styles.detailsBody}`}>
              <p className="hint">
                {t('settings.delAccDesc')}
              </p>
              <label className={styles.field}>
                <span className={styles.lab}>
                  {t('settings.deleteConfirmPre')}<b>{t('settings.deleteConfirmWord')}</b>{t('settings.deleteConfirmPost')}
                </span>
                <input
                  className="inpField"
                  id="delConfirm"
                  placeholder={t('settings.deleteConfirmWord')}
                  autoComplete="off"
                  value={delConfirm}
                  onChange={(e) => setDelConfirm(e.target.value)}
                />
              </label>
              <div className={styles.row}>
                <button
                  className="ghostBtn"
                  type="button"
                  id="btnDeleteAcc"
                  disabled={busyAuth}
                  onClick={async () => {
                    if (delConfirm.trim() !== t('settings.deleteConfirmWord')) {
                      setAccMsg({ text: t('settings.deleteConfirmErr', { word: t('settings.deleteConfirmWord') }), kind: 'err' });
                      return;
                    }
                    setBusyAuth(true);
                    setAccMsg({ text: t('settings.delAccProgress'), kind: '' });
                    try {
                      await auth.deleteAccount(delConfirm.trim());
                      setDelConfirm('');
                      setAccMsg({ text: t('settings.delAccSuccess'), kind: 'ok' });
                    } catch (e: any) {
                      setAccMsg({ text: (e && e.message) || t('settings.delAccFail'), kind: 'err' });
                    } finally {
                      setBusyAuth(false);
                    }
                  }}
                >
                  {t('settings.delAccBtn')}
                </button>
              </div>
            </div>
          </details>
        </div>

        <p className={`msg${accMsg.kind ? ' ' + accMsg.kind : ''}`} id="accMsg" role="status">
          {accMsg.text}
        </p>
        <p className={styles.accountFooter}>
          <SafeLink className={styles.privacyLink} href="privacy.html">{t('settings.privacyLink')}</SafeLink>
        </p>
          </div>
        </details>
      </section>

      {/* 3. AI 분석 크레딧 (M1-3c — Gemini는 서버 키 + 크레딧, BYOK 칸 삭제) */}
      <section className={`set-sec ${styles.setSec} ${styles.serviceSection}`} data-align-group="col: left; secs: right" id="credits" data-setting-render-key="credits" aria-labelledby="hCredits">
        <details className={styles.serviceDisclosure} data-setting-disclosure="credits">
          <summary className={styles.serviceSummary} data-align-group="creditsDisclosure:left,right">{groupSummary('subscriptionCredits')}</summary>
          <div className={styles.serviceBody} data-align-group="creditsDisclosure:left,right">
        <h2 id="hCredits">{t('settings.secCredits')}</h2>
        <p>{t('settings.creditsDesc')}</p>
        <div className={styles.panel}>
          <div className={styles.cardHead}>
            <h3 data-align-group="creditHead: center-y">{t('settings.creditsRemaining')}</h3>
            {signedIn && meTier && (
              <span className={`${styles.badge}${aiAllowed ? ' ' + styles.badgeOk : ''}`} id="creditTier" data-align-group="creditHead: center-y">
                {tierLabel(meTier)}
              </span>
            )}
          </div>
          {!signedIn ? (
            <p className="hint" id="creditMsg">
              {t('settings.creditsLoginReq')}
            </p>
          ) : !aiAllowed ? (
            <p className="hint" id="creditMsg">
              {t('settings.creditsProOnly')}
            </p>
          ) : (
            <>
              <p className={styles.creditTotalLine}>
                <b id="creditTotal" className={styles.creditTotal}>
                  {meCredits.monthly + meCredits.purchased}
                </b>{' '}
                {t('settings.creditsUnit')}
              </p>
              <p className="hint" id="creditBuckets">
                {t('settings.creditsBuckets', { monthly: meCredits.monthly, purchased: meCredits.purchased })}
              </p>
              {nextGrantText && (
                <p className="hint" id="creditNext">
                  {nextGrantText}
                </p>
              )}
              {graceText && (
                <p className="hint" id="creditExpire">
                  {graceText}
                </p>
              )}
            </>
          )}
        </div>
          </div>
        </details>
      </section>

      {/* 3-b. 커뮤니티 (M2-23 D5) — 커뮤니티 숨김 중에는 그리지 않는다 */}
      {signedIn && communityEnabled() ? (
        <section
          className={`set-sec ${styles.setSec} ${styles.serviceSection}`}
          data-align-group="col: left; secs: right"
          id="community" data-setting-render-key="community"
          aria-labelledby="hCommunity"
        >
          <details className={styles.serviceDisclosure} data-setting-disclosure="community">
            <summary className={styles.serviceSummary} data-align-group="communityDisclosure:left,right">{groupSummary('publicIntegration')}</summary>
            <div className={styles.serviceBody} data-align-group="communityDisclosure:left,right">
          <h2 id="hCommunity">{t('community.settingsTitle')}</h2>
          <div className={styles.panel}>
            <a id="settingsProfileLink" className="ghostBtn" href="profile.html#profileNames">
              {t('profile.editLink')}
            </a>
          </div>
          <div className={styles.panel}>
            <div className={commStyles.commSwitchRow}>
              <div className={commStyles.commRowInfo} data-align-group="commSw:center-y@481">
                <b className={styles.lab}>{t('community.autosyncSetting')}</b>
                <p>{t('community.autosyncHint')}</p>
              </div>
              <button
                type="button"
                id="commAutosync"
                role="switch"
                aria-checked={currentAutosync}
                disabled={!canCommunityWrite}
                className={commStyles.switchBtn}
                data-align-group="commSw:center-y@481"
                onClick={() => void handleToggleAutosync()}
              >
                {t('community.autoSync')}
              </button>
            </div>
            <div className={commStyles.commSwitchRow}>
              <div className={commStyles.commRowInfo} data-align-group="commSw2:center-y@481">
                <b className={styles.lab}>{t('community.logSetting')}</b>
                <p>{t('community.logHint')}</p>
              </div>
              <button
                type="button"
                id="commPracticeLog"
                role="switch"
                aria-checked={currentPracticeLog}
                disabled={!canCommunityWrite || !hasPublicName}
                className={commStyles.switchBtn}
                data-align-group="commSw2:center-y@481"
                onClick={() => void handleTogglePracticeLog()}
              >
                {t('community.public')}
              </button>
            </div>
            {!canCommunityWrite ? (
              <p id="commProNotice" className="hint">
                {t('community.proOnly')}
              </p>
            ) : !hasPublicName ? (
              <p id="commNameRequiredNotice" className="hint">
                {t('community.err.nameRequired')}
              </p>
            ) : null}
            {commErr ? (
              <p id="commErrMsg" role="alert" className="msg err">
                {t(commErr.key as any, commErr.vars)}
              </p>
            ) : null}
          </div>
            </div>
          </details>
        </section>
      ) : null}

      {/* 연습 일정(M3-1a) — 앱에서만. 웹에는 항목·해시·하위 화면이 없다 */}
      {Capacitor.isNativePlatform() ? (
        <section className={`set-sec ${styles.setSec} ${styles.serviceSection}`} data-align-group="col: left; secs: right"
          id="practiceSchedule" data-setting-render-key="practiceSchedule" aria-labelledby="hPracticeSchedule">
          <details className={styles.serviceDisclosure} data-setting-disclosure="practiceSchedule">
            <summary className={styles.serviceSummary} data-align-group="scheduleDisclosure:left,right">{groupSummary('practiceSchedule')}</summary>
            <div className={styles.serviceBody} data-align-group="scheduleDisclosure:left,right">
              <h2 id="hPracticeSchedule">{t('settings.groups.practiceSchedule')}</h2>
              <PracticeSchedule />
            </div>
          </details>
        </section>
      ) : null}

      {/* 화면·언어 — 본문을 마운트한 채 그룹 단위로 접는다. */}
      <div className={`${styles.setSec} ${styles.serviceSection}`} data-align-group="col: left; secs: right">
        <details className={styles.serviceDisclosure} data-setting-disclosure="appearanceLanguage">
          <summary className={styles.serviceSummary} data-align-group="appearanceDisclosure: left,right">{groupSummary('appearanceLanguage')}</summary>
          <div className={styles.serviceBody} data-align-group="appearanceDisclosure: left,right">
      <section className={`set-sec ${styles.groupItem}`} id="screen" data-setting-render-key="screen" aria-labelledby="hScreen">
        <h2 id="hScreen">{t('settings.secScreen')}</h2>
        <div className={styles.settingRow}>
          <div className={styles.settingRowInfo}>
            <span className={styles.settingRowLabel}>{t('settings.secScreen')}</span>
          </div>
          <div className={`seg-pill ${styles.segPill}`} role="group" aria-label={t('settings.screenAria')}>
            {(
              [
                ['', 'settings.screenThemeSys'],
                ['light', 'settings.screenThemeLight'],
                ['dark', 'settings.screenThemeDark'],
              ] as const
            ).map(([val, labelKey]) => (
              <button
                key={val || 'sys'}
                type="button"
                className={styles.segBtn}
                data-theme={val}
                aria-pressed={themeVal === val}
                onClick={() => {
                  setTheme(val);
                  setThemeVal(val);
                }}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className={`set-sec ${styles.groupItem}`} id="weekView" data-setting-render-key="weekView" aria-labelledby="hWeekView">
        <h2 id="hWeekView">{t('settings.secWeekView')}</h2>
        <div className={styles.settingRow}>
          <div className={styles.settingRowInfo}>
            <span className={styles.settingRowLabel}>{t('settings.secWeekView')}</span>
            <p>{t('settings.weekViewDesc')}</p>
            {weekUnconfirmed && <p role="status">{t('settings.weekViewUnconfirmed')}</p>}
          </div>
          <div className={`seg-pill ${styles.segPill}`} role="group" aria-labelledby="hWeekView">
            {(['letters', 'bars'] as const).map(mode => (
              <button key={mode} type="button" className={styles.segBtn}
                data-week-view={mode} aria-pressed={weekView === mode}
                onClick={() => {
                  if (mode === weekView && !weekUnconfirmed) return;
                  const confirmed = setWeekView(mode);
                  setWeekUnconfirmed(!confirmed);
                  if (confirmed) selectWeekView(mode);
                }}>
                {mode === 'letters' ? t('settings.weekViewLetters') : t('settings.weekViewBars')}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 5. 언어 설정 */}
      <section className={`set-sec ${styles.groupItem}`} id="langSec" data-setting-render-key="language" aria-labelledby="hLang">
        <h2 id="hLang">{t('settings.secLang')}</h2>
        <div className={styles.settingRow}>
          <div className={styles.settingRowInfo}>
            <span className={styles.settingRowLabel}>{t('settings.secLang')}</span>
            <p id="langDesc">{t('settings.langDesc')}</p>
          </div>
          <div className={`seg-pill ${styles.segPill}`} id="langSelect" role="group" aria-label={t('settings.langAria')}>
            {(['auto', 'ko', 'en', 'ja'] as const).map((code) => (
              <button
                key={code}
                type="button"
                className={`seg-btn ${styles.segBtn}`}
                data-lang={code}
                aria-pressed={langChoice === code}
                onClick={() => handleLangChange(code)}
              >
                {t(LANG_LABEL_KEY[code])}
              </button>
            ))}
          </div>
        </div>
      </section>
          </div>
        </details>
      </div>

      {/* 고급·백업·데이터 관리 — 기존 상세 기능과 요청 수명은 유지한다. */}
      <div className={`${styles.setSec} ${styles.serviceSection}`} data-align-group="col: left; secs: right">
        <details className={styles.serviceDisclosure} data-setting-disclosure="advancedData">
          <summary className={styles.serviceSummary} data-align-group="advancedDisclosure: left,right">{groupSummary('advancedData')}</summary>
          <div className={styles.serviceBody} data-align-group="advancedDisclosure: left,right">
      <section className={`set-sec ${styles.groupItem}`} id="nx" data-setting-render-key="backup" aria-labelledby="hNx">
        <h2 id="hNx">{t('settings.secNx')}</h2>
        <p>{t('settings.nxDesc')}</p>
        <div className={styles.panel}>
          <h3>{t('settings.nxExportTitle')}</h3>
          <p className="hint">
            {t('settings.nxExportDesc')}
          </p>
          <label className={styles.checkRow}>
            <input
              type="checkbox"
              id="chkExportAudio"
              checked={exportAudio}
              onChange={(e) => setExportAudio(e.target.checked)}
            />
            <span>{t('settings.nxExportAudio')}</span>
          </label>
          <div className={styles.row}>
            <button
              className="ghostBtn"
              type="button"
              id="btnExportZip"
              disabled={busyNx}
              onClick={async () => {
                if (!activeUid) {
                  setNxMsg({ text: t('settings.nxLoginReq'), kind: 'err' });
                  return;
                }
                const reqUid = activeUid;
                setBusyNx(true);
                setNxMsg({ text: t('settings.nxExportProgress'), kind: '' });
                try {
                  const res = await apiClient.nx.exportZip(exportAudio);
                  if (auth.getUser()?.id !== reqUid) return;
                  const url = URL.createObjectURL(res.blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = res.filename || 'REDO-export.zip';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  setNxMsg({ text: t('settings.nxExportDone'), kind: 'ok' });
                } catch (e: any) {
                  if (auth.getUser()?.id !== reqUid) return;
                  setNxMsg({ text: (e && e.message) || t('settings.nxExportFail'), kind: 'err' });
                } finally {
                  setBusyNx(false);
                }
              }}
            >
              {t('settings.nxExportBtn')}
            </button>
          </div>
        </div>

        <p className={`msg${nxMsg.kind ? ' ' + nxMsg.kind : ''}`} id="nxMsg" role="status">
          {nxMsg.text}
        </p>
      </section>

      <section className={`set-sec ${styles.groupItem}`} id="advanced" data-setting-render-key="advanced" aria-labelledby="hAdvanced">
        <div id="advNotion">
          <h2 id="hAdvanced">{t('settings.advSummary')}</h2>
          <div className={styles.advBody}>
            <p className="hint">
              {t('settings.advDesc')}
            </p>
            <div className={styles.panel}>
              <h3>{t('settings.nxImportTitle')}</h3>
              <p className="hint">{t('settings.nxImportDesc')}</p>
              <label className={styles.field}>
                <span className={styles.lab}>{t('settings.nxImportLab')}</span>
                <input
                  ref={fileInputRef}
                  className={styles.fileInput}
                  type="file"
                  id="inpImportZip"
                  accept=".zip,application/zip"
                  onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                />
              </label>
              <div className={styles.row}>
                <button
                  className="ghostBtn"
                  type="button"
                  id="btnPreviewZip"
                  disabled={busyNx}
                  onClick={async () => {
                    if (!activeUid) {
                      setNxMsg({ text: t('settings.nxImportLoginReq'), kind: 'err' });
                      return;
                    }
                    if (!importFile) {
                      setNxMsg({ text: t('settings.nxImportSelectZip'), kind: 'err' });
                      return;
                    }
                    const reqUid = activeUid;
                    setBusyNx(true);
                    setNxMsg({ text: t('settings.nxImportAnalyzing'), kind: '' });
                    try {
                      const r = await apiClient.nx.previewNotionZip(importFile);
                      if (auth.getUser()?.id !== reqUid) return;
                      setPreviewToken(r.previewToken);
                      const errSuffix =
                        Array.isArray(r.errors) && r.errors.length > 0 ? t('settings.nxImportErrCount', { count: r.errors.length }) : '';
                      setPreviewSummary(
                        t('settings.nxImportSummary', {
                          newSongs: r.newSongs || 0,
                          updatedSongs: r.updatedSongs || 0,
                          sessions: r.sessions || 0,
                          takes: r.takes || 0,
                          errSuffix,
                        })
                      );
                      const rows: Array<{ text: string; isErr?: boolean }> = [];
                      if (Array.isArray(r.songsSample)) {
                        r.songsSample.forEach((s: any) => {
                          const tag = s.isNew ? t('settings.nxImportNewTag') : t('settings.nxImportUpdateTag');
                          rows.push({
                            text: `${tag}${s.title || t('settings.nxImportUntitled')}${s.artist ? ' · ' + s.artist : ''}`,
                          });
                        });
                      }
                      if (Array.isArray(r.errors)) {
                        r.errors.forEach((er: any) => {
                          const rowPart = er.row != null ? t('settings.nxImportRowSuffix', { row: er.row }) : '';
                          rows.push({
                            text: `${t('settings.nxImportErrTag')}${er.file || t('settings.nxImportDefaultFile')} ${rowPart}${er.reason || ''}`,
                            isErr: true,
                          });
                        });
                      }
                      setPreviewItems(rows);
                      setNxMsg({ text: '', kind: '' });
                    } catch (e: any) {
                      if (auth.getUser()?.id !== reqUid) return;
                      setPreviewToken(null);
                      setPreviewItems([]);
                      setNxMsg({ text: (e && e.message) || t('settings.nxImportPreviewFail'), kind: 'err' });
                    } finally {
                      setBusyNx(false);
                    }
                  }}
                >
                  {t('settings.nxImportPreviewBtn')}
                </button>
              </div>

              <div className={styles.previewBox} id="nxPreviewBox" hidden={!previewToken}>
                <p className={styles.previewSummary} id="nxPreviewSummary">
                  {previewSummary}
                </p>
                <ul className={styles.previewList} id="nxPreviewList">
                  {previewItems.map((it, idx) => (
                    <li key={idx} className={it.isErr ? styles.previewItemErr : undefined}>
                      {it.text}
                    </li>
                  ))}
                </ul>
                <div className={styles.row}>
                  <button
                    className="pillBtn"
                    type="button"
                    id="btnConfirmZip"
                    disabled={busyNx}
                    onClick={async () => {
                      if (!previewToken) {
                        setNxMsg({ text: t('settings.nxImportNoPreview'), kind: 'err' });
                        return;
                      }
                      const reqUid = activeUid;
                      setBusyNx(true);
                      setNxMsg({ text: t('settings.nxImportApplying'), kind: '' });
                      try {
                        const r = await apiClient.nx.confirmNotionZip(previewToken);
                        if (auth.getUser()?.id !== reqUid) return;
                        setNxMsg({
                          text: t('settings.nxImportDone', {
                            created: r.createdSongs || 0,
                            updated: r.updatedSongs || 0,
                            sessions: r.upsertedSessions || 0,
                            takes: r.importedTakes || 0,
                          }),
                          kind: 'ok',
                        });
                        setPreviewToken(null);
                        setPreviewItems([]);
                        setImportFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      } catch (e: any) {
                        if (auth.getUser()?.id !== reqUid) return;
                        setNxMsg({ text: (e && e.message) || t('settings.nxImportConfirmFail'), kind: 'err' });
                      } finally {
                        setBusyNx(false);
                      }
                    }}
                  >
                    {t('settings.nxImportConfirmBtn')}
                  </button>
                  <button
                    className="ghostBtn"
                    type="button"
                    id="btnCancelZip"
                    disabled={busyNx}
                    onClick={() => {
                      setPreviewToken(null);
                      setPreviewItems([]);
                      setNxMsg({ text: t('settings.nxImportCancelled'), kind: '' });
                    }}
                  >
                    {t('settings.nxImportCancelBtn')}
                  </button>
                </div>
              </div>
            </div>

          <div className={styles.panel} id="links">
            <h3 id="hLinks">{t('settings.linksTitle')}</h3>
            <p>
              {t('settings.linksDescPre')}<b>{t('settings.linksDescBold')}</b>{t('settings.linksDescPost')}
            </p>
            <label className={styles.field}>
              <span className={styles.lab}>{t('settings.linksPracticeLab')}</span>
              <input
                className="inpField"
                id="nlPractice"
                type="url"
                placeholder="https://www.notion.so/…"
                autoComplete="off"
                value={nlPractice}
                onChange={(e) => setNlPractice(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.lab}>{t('settings.linksNotesLab')}</span>
              <input
                className="inpField"
                id="nlNotes"
                type="url"
                placeholder="https://www.notion.so/…"
                autoComplete="off"
                value={nlNotes}
                onChange={(e) => setNlNotes(e.target.value)}
              />
            </label>
            <div className={styles.row}>
              <button
                className="ghostBtn"
                type="button"
                id="nlSave"
                onClick={() => {
                  raw.set('ulp:notion-practice', nlPractice.trim());
                  raw.set('ulp:notion-notes', nlNotes.trim());
                  setNlMsg(t('settings.linksSaved'));
                }}
              >
                {t('settings.linksSaveBtn')}
              </button>
            </div>
            <p className={`msg${nlMsg ? ' ok' : ''}`} id="nlMsg" role="status">
              {nlMsg}
            </p>
          </div>

          </div>
        </div>
      </section>
          </div>
        </details>
      </div>

      {/* 7. 운영 — owner만(M2-4, 권한 판정은 서버 /admin). 기본 접힘 */}
      {signedIn && authState.me?.id === activeUid && authState.me.role === 'owner' ? <div data-setting-render-key="opsHost"><OpsPanel key={activeUid} /></div> : null}
    </AppShell>
  );
}

export default SettingsPage;
