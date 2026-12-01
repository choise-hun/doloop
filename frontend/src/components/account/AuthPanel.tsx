import { Capacitor } from '@capacitor/core';
import React, { useEffect, useId, useRef, useState } from 'react';
import { auth, useAuth } from '../../lib/auth';
import {
  ALLOWED_PASSWORD_SYMBOLS, evaluatePasswordStrength, mapSupabaseAuthError, normalizeEmail,
  validateEmail, validatePassword, validatePasswordConfirm, type AuthValidationError,
} from '../../lib/authErrors.mts';
import { t, type I18nKey } from '../../lib/i18n.mts';
import type { SupabaseAuthErrorLike } from '../../vite-env';
import styles from './AuthPanel.module.css';

export type AuthPanelMode = 'signin' | 'signup' | 'forgot' | 'recovery' | 'link_password';
type Mode = AuthPanelMode | 'verify' | 'duplicate';
type NoticeKey = 'auth.recoveryDone' | 'auth.linkPwDone';

const titles: Record<Mode, I18nKey> = {
  signin: 'auth.titleSignin', signup: 'auth.titleSignup', forgot: 'auth.titleForgot',
  recovery: 'auth.titleRecovery', link_password: 'auth.titleLinkPw', verify: 'auth.titleVerify',
  duplicate: 'auth.dupTitle',
};
const kickers: Record<Mode, I18nKey> = {
  signin: 'auth.kickerAccount', signup: 'auth.kickerAccount', forgot: 'auth.kickerRecovery',
  recovery: 'auth.kickerNewPassword', link_password: 'auth.kickerLink', verify: 'auth.kickerVerify',
  duplicate: 'auth.kickerLink',
};
const validationKeys: Record<AuthValidationError, I18nKey> = {
  EMAIL_REQUIRED: 'auth.errEmailRequired', EMAIL_INVALID: 'auth.errEmailInvalid',
  PASSWORD_REQUIRED: 'auth.errPasswordRequired', PASSWORD_TOO_SHORT: 'auth.errPasswordTooShort',
  PASSWORD_TOO_LONG: 'auth.errPasswordTooLong', PASSWORD_NEED_ALNUM: 'auth.errPasswordNeedAlnum',
  PASSWORD_MISMATCH: 'auth.errPasswordMismatch',
};
const strengthKeys = {
  empty: 'auth.strengthEmpty', weak: 'auth.strengthWeak',
  fair: 'auth.strengthFair', strong: 'auth.strengthStrong',
} as const;
const COOLDOWN_MS = 60_000;

export function authErrorKey(error: unknown): I18nKey {
  const authError = error as SupabaseAuthErrorLike | undefined;
  if (authError?.code === 'NATIVE_AUTH_BUSY') return 'auth.errNativeBusy';
  if (authError?.code === 'NOT_CONFIGURED') return 'auth.supabaseConfigReq';
  return mapSupabaseAuthError(authError).i18nKey as I18nKey;
}

function PasswordField({ label, placeholder, autoComplete, value, onChange }: {
  label: I18nKey; placeholder: I18nKey; autoComplete: string;
  value: string; onChange: (value: string) => void;
}) {
  const id = 'auth-field-' + useId();
  const [show, setShow] = useState(false);
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{t(label)}</label>
      <div className={styles.passwordRow}>
        <input id={id} type={show ? 'text' : 'password'} placeholder={t(placeholder)}
          autoComplete={autoComplete} value={value} onChange={e => onChange(e.target.value)} />
        <button type="button" aria-controls={id} onClick={() => setShow(!show)}>
          {t(show ? 'auth.pwHide' : 'auth.pwShow')}
        </button>
      </div>
    </div>
  );
}

function StrengthMeter({ password }: { password: string }) {
  const strength = evaluatePasswordStrength(password);
  return (
    <div className={styles.strength} data-strength={strength.level}>
      <div className={styles.strengthHead}>
        <span>{t('auth.strengthTitle')}</span>
        <strong role="status">{t(strengthKeys[strength.level])}</strong>
      </div>
      <div className={styles.bars} aria-hidden="true"><span /><span /><span /></div>
      <ul className={styles.rules}>
        <li data-met={strength.hasLength}>{strength.hasLength ? '✓' : '○'} {t('auth.ruleLen')}</li>
        <li data-met={strength.hasLetterAndNumber}>{strength.hasLetterAndNumber ? '✓' : '○'} {t('auth.ruleAlnum')}</li>
        <li data-met={strength.hasSymbol}>{strength.hasSymbol ? '✓' : '○'} {t('auth.ruleSym')}</li>
      </ul>
      <p>{t('auth.allowedSymbols', { symbols: ALLOWED_PASSWORD_SYMBOLS })}</p>
    </div>
  );
}

interface AuthPanelProps {
  initialMode?: AuthPanelMode;
  initialEmail?: string;
  variant: 'modal' | 'inline';
  onClose?: () => void;
  onSuccess?: (notice: NoticeKey) => void;
  googleButtonId?: string;
  titleId?: string;
  nativeStatus?: React.ReactNode;
  onPendingChange?: (pending: boolean) => void;
}

export function AuthPanel({
  initialMode = 'signin', initialEmail = '', variant, onClose, onSuccess, googleButtonId,
  titleId, nativeStatus, onPendingChange,
}: AuthPanelProps) {
  const state = useAuth();
  const native = Capacitor.isNativePlatform();
  const uid = state.user?.id;
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<I18nKey>();
  const [notice, setNotice] = useState<I18nKey>();
  const [resendEmail, setResendEmail] = useState('');
  const cooldowns = useRef(new Map<string, number>());
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousMode = useRef(mode);
  const id = 'auth-tab-' + useId();
  const nativeBusy = ['opening', 'waiting', 'exchanging'].includes(state.login?.status ?? '');
  const blocked = busy || nativeBusy || !state.configured;
  const accountMode = mode === 'signin' || mode === 'signup';
  const newPassword = mode === 'signup' || mode === 'recovery' || mode === 'link_password';
  const needsGoogleVerification = mode === 'link_password' && !uid;
  const lockedEmail = mode === 'link_password' ? state.user?.email ?? email : email;
  const cooldownUntil = cooldowns.current.get(resendEmail) ?? 0;
  const remaining = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const previous = previousMode.current;
    previousMode.current = mode;
    if (previous !== mode && (!accountMode || (previous !== 'signup' && previous !== 'signin'))) {
      heading.current?.focus();
    }
  }, [mode, accountMode]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setNow(Date.now());
      return;
    }
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= cooldownUntil) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  function switchMode(next: Mode) {
    setMode(next);
    setPassword('');
    setConfirm('');
    setError(undefined);
    setNotice(undefined);
    setResendEmail('');
  }

  function startCooldown(address: string) {
    const time = Date.now();
    cooldowns.current.set(address, time + COOLDOWN_MS);
    setNow(time);
  }

  async function run(action: (isCurrent: () => boolean) => Promise<void>, google = false) {
    if (pending.current || blocked) return;
    pending.current = true;
    onPendingChange?.(true);
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    const generation = auth.getSessionGeneration();
    const isCurrent = () => mounted.current && generation === auth.getSessionGeneration();
    try {
      await action(isCurrent);
    } catch (cause) {
      if (isCurrent() && !(google && native)) {
        setError(authErrorKey(cause));
        if (mapSupabaseAuthError(cause as SupabaseAuthErrorLike).canResend) {
          setResendEmail(normalizeEmail(email));
          setNow(Date.now());
        }
      }
    } finally {
      pending.current = false;
      onPendingChange?.(false);
      if (mounted.current) setBusy(false);
    }
  }

  function resetPassword() {
    if (!native) {
      switchMode('forgot');
      return;
    }
    void run(async isCurrent => {
      const result = await auth.requestPasswordReset('');
      if (isCurrent() && result.status === 'browser_handoff') setNotice('auth.resetBrowserHandoff');
    });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || blocked) return;
    const address = normalizeEmail(email);
    const validation = (accountMode || mode === 'forgot' ? validateEmail(email) : null)
      ?? (mode === 'signin' ? validatePassword(password, 'signin') : null)
      ?? (newPassword && !needsGoogleVerification
        ? validatePassword(password, 'signup') ?? validatePasswordConfirm(password, confirm) : null);
    if (validation) {
      setNotice(undefined);
      setError(validationKeys[validation]);
      return;
    }

    void run(async isCurrent => {
      if (mode === 'signin') {
        await auth.signInWithEmail({ email: address, password });
      } else if (mode === 'signup') {
        const { status } = await auth.signUpWithEmail({ email: address, password, displayName });
        if (status !== 'signed_in' && isCurrent()) {
          setEmail(address);
          switchMode(status === 'verify_sent' ? 'verify' : 'duplicate');
          if (status === 'verify_sent') {
            startCooldown(address);
            setResendEmail(address);
          }
        }
      } else if (mode === 'forgot') {
        const { status } = await auth.requestPasswordReset(address);
        if (isCurrent()) setNotice(status === 'email_sent' ? 'auth.forgotSent' : 'auth.resetBrowserHandoff');
      } else if (needsGoogleVerification) {
        await auth.beginGoogleLinkPassword();
      } else if (mode === 'recovery' || mode === 'link_password') {
        const generation = auth.getSessionGeneration();
        await auth.updatePassword(password);
        if (isCurrent()) {
          setPassword('');
          setConfirm('');
        }
        // Clearing callback mode can unmount this form before the SDK promise resolves.
        if (generation === auth.getSessionGeneration()) {
          onSuccess?.(mode === 'link_password' ? 'auth.linkPwDone' : 'auth.recoveryDone');
        }
      }
    });
  }

  function resend() {
    if (!resendEmail || Date.now() < cooldownUntil) return;
    void run(async isCurrent => {
      await auth.resendSignupEmail(resendEmail);
      if (isCurrent()) {
        startCooldown(resendEmail);
        setNotice('auth.resendDone');
      }
    });
  }

  const submitKey = mode === 'signup' ? 'auth.submitSignup'
    : mode === 'forgot' ? 'auth.submitForgot'
      : mode === 'recovery' ? 'auth.submitRecovery'
        : mode === 'link_password' ? (needsGoogleVerification ? 'auth.linkPwVerifyGoogleBtn' : 'auth.submitLinkPw')
          : 'auth.submitSignin';
  const Title = variant === 'modal' ? 'h2' : 'h3';
  const formAlign = 'authFormCol:left,right';
  const tabs = ['signin', 'signup'] as const;

  return (
    <section className={styles.card} data-auth-panel={mode}>
      <header className={styles.head}>
        <div data-align-group={variant === 'modal' ? 'authDlgHead:top' : undefined}>
          <p className={styles.kicker}>{t(kickers[mode])}</p>
          <Title id={titleId} ref={heading} tabIndex={-1}>{t(titles[mode])}</Title>
        </div>
        {variant === 'modal' && <button type="button" className={styles.close} disabled={busy}
          aria-label={t('auth.closeDialog')} data-align-group="authDlgHead:top" onClick={onClose}>×</button>}
      </header>
      {nativeStatus}
      {!state.configured && <p role="status">{t('auth.supabaseConfigReq')}</p>}
      {accountMode && (
        <div className={styles.tabs} role="tablist" aria-label={t('auth.tabListAria')}
          onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || blocked) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 'signin' : event.key === 'End' ? 'signup'
              : mode === 'signin' ? 'signup' : 'signin';
            switchMode(next);
            document.getElementById(id + next)?.focus();
          }}>
          {tabs.map(tab => <button key={tab} id={id + tab} type="button" role="tab" aria-selected={mode === tab}
            aria-controls={id + '-form'} tabIndex={mode === tab ? 0 : -1} disabled={blocked}
            data-align-group="authTabs:top,bottom,height" onClick={() => switchMode(tab)}>
            {t(tab === 'signin' ? 'auth.tabSignin' : 'auth.tabSignup')}
          </button>)}
        </div>
      )}
      {mode === 'verify' && <><p>{t('auth.verifySent', { email })}</p><p>{t('auth.verifySpamHint')}</p></>}
      {mode === 'duplicate' && <p>{t('auth.dupDesc', { email })}</p>}
      {mode === 'forgot' && <><p>{t('auth.forgotDesc')}</p><p>{t('auth.resetSameBrowser')}</p></>}
      {mode === 'recovery' && (state.recoveryMode || !uid) && (
        <p>{t(uid ? 'auth.recoveryDesc' : 'auth.errLinkExpired')}</p>
      )}
      {mode === 'link_password' && <p>{t(needsGoogleVerification ? 'auth.linkPwVerifyFirst' : 'auth.linkPwDesc')}</p>}
      {mode !== 'verify' && mode !== 'duplicate' && (mode !== 'recovery' || uid) && (
        <div id={id + '-form'} role={accountMode ? 'tabpanel' : undefined} aria-labelledby={accountMode ? id + mode : undefined}>
          <form noValidate onSubmit={submit}>
            <fieldset className={styles.form} disabled={blocked}>
              {(accountMode || mode === 'forgot' || mode === 'link_password') && <label className={styles.field} data-align-group={formAlign}>
                {t(mode === 'link_password' ? 'auth.emailLinkLabel' : 'auth.emailLabel')}
                <input type="email" autoComplete="email" placeholder={t('auth.emailPlaceholder')}
                  value={lockedEmail} readOnly={mode === 'link_password'}
                  onChange={event => { setEmail(event.target.value); setResendEmail(''); setError(undefined); setNotice(undefined); }} />
              </label>}
              {(mode === 'signin' || (newPassword && !needsGoogleVerification)) && (
                <div className={styles.passwordGroup} key={mode} data-align-group={formAlign}>
                  <PasswordField label={accountMode ? 'auth.passwordLabel' : 'auth.newPasswordLabel'}
                    placeholder={newPassword ? 'auth.passwordNewPlaceholder' : 'auth.passwordPlaceholder'}
                    autoComplete={newPassword ? 'new-password' : 'current-password'}
                    value={password} onChange={value => { setPassword(value); setError(undefined); }} />
                  {newPassword && <>
                    <StrengthMeter password={password} />
                    <PasswordField label={accountMode ? 'auth.passwordConfirmLabel' : 'auth.newPasswordConfirmLabel'}
                      placeholder={'auth.passwordConfirmPlaceholder'} autoComplete="new-password"
                      value={confirm} onChange={value => { setConfirm(value); setError(undefined); }} />
                  </>}
                </div>
              )}
              {mode === 'signup' && <label className={styles.field} data-align-group={formAlign}>
                {t('auth.displayNameLabel')}
                <input autoComplete="nickname" maxLength={100} placeholder={t('auth.displayNamePlaceholder')}
                  value={displayName} onChange={event => setDisplayName(event.target.value)} />
                <small>{t('auth.displayNameOpt')}</small>
              </label>}
              <button type="submit" className={styles.primary} data-align-group={formAlign} data-primary-cta="true">{t(submitKey)}</button>
            </fieldset>
          </form>
        </div>
      )}
      {error && <p className={styles.error} role="alert">{t(error)}</p>}
      {notice && <p className={styles.notice} role="status">{t(notice)}</p>}
      {resendEmail && <button type="button" disabled={blocked || remaining > 0} onClick={resend}>
        {remaining ? t('auth.resendCooldown', { sec: remaining }) : t('auth.resendBtn')}
      </button>}
      {mode === 'signin' && <button type="button" className={styles.text} onClick={resetPassword} disabled={blocked}>{t('auth.forgotLink')}</button>}
      {accountMode && <>
        <p className={styles.divider}>{t('auth.orDivider')}</p>
        <button id={googleButtonId} type="button" disabled={blocked}
          data-align-group={formAlign} onClick={() => void run(() => auth.signIn(window.location.href), true)}>
          {t('auth.continueGoogle')}
        </button>
      </>}
      {mode === 'duplicate' && <button type="button" className={styles.primary} data-primary-cta="true"
        disabled={blocked} onClick={() => switchMode('link_password')}>{t('auth.dupGoLinkPw')}</button>}
      {['forgot', 'verify', 'duplicate'].includes(mode) && <button type="button" className={styles.text} disabled={busy}
        onClick={() => initialMode === 'forgot' && onClose ? onClose() : switchMode('signin')}>
        {t(mode === 'duplicate' ? 'auth.dupGoSignin' : 'auth.backToSignin')}
      </button>}
      {(mode === 'recovery' || mode === 'link_password') && <button type="button" className={styles.text} disabled={busy}
        onClick={() => initialMode === 'signin' ? switchMode('signup') : onClose?.()}>{t('auth.cancelBtn')}</button>}
    </section>
  );
}
