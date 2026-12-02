import { Capacitor } from '@capacitor/core';
import React, { useEffect, useState } from 'react';
import styles from './AppShell.module.css';
import { useAuth, auth } from '../../lib/auth';
import { getTheme, setTheme, THEME_EVENT } from '../../lib/security';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { BetaBadge } from '../common/BetaBadge';
import { BrandLogo } from '../common/BrandLogo';
import { communityEnabled } from '../../lib/features';
import { AuthDialog } from '../account/AuthDialog';

export type AppShellVariant = 'default' | 'narrow' | 'player' | 'home';
export type ActiveNavKey = 'home' | 'learn' | 'play' | 'trails' | 'community' | 'chords' | 'notes' | 'settings' | 'privacy' | 'profile';

// 좌측 기능 메뉴. href가 null이면 페이지가 아직 없어 비활성으로 보인다
// DS2-1: PLAYER가 첫 기능 메뉴다(▶ 프레임 강조는 AppShell.module.css .navPlayer·.tabPlayer)
const MAIN_NAV: Array<{ key: ActiveNavKey; labelKey: I18nKey; href: string | null }> = [
  { key: 'play', labelKey: 'nav.play', href: 'practice.html' },
  { key: 'learn', labelKey: 'nav.learn', href: 'chords.html' },
  { key: 'trails', labelKey: 'nav.trails', href: 'log.html' },
  { key: 'community', labelKey: 'nav.community', href: 'community.html' },
  { key: 'chords', labelKey: 'nav.chords', href: 'progressions.html' },
  { key: 'notes', labelKey: 'nav.notes', href: 'notes.html' },
];

export interface AppShellProps {
  variant?: AppShellVariant;
  activeNav?: ActiveNavKey;
  showThemeToggle?: boolean;
  /** UX0-2: 아래 꼬리의 라이트|다크 오른쪽에 붙일 화면 전용 보기 옵션(플레이어 '크게 보기') */
  footExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  variant = 'default',
  activeNav = 'home',
  showThemeToggle = true,
  footExtra,
  children,
}: AppShellProps): React.ReactElement {
  const authState = useAuth();
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const authTrigger = React.useRef<HTMLAnchorElement>(null);
  const [theme, setThemeState] = useState<'light' | 'dark' | ''>(() => getTheme());
  const shellRef = React.useRef<HTMLDivElement | null>(null);
  const tabBarRef = React.useRef<HTMLElement | null>(null);

  useEffect(() => {
    const sync = () => setThemeState(getTheme());
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);

  useEffect(() => {
    const updateHeight = () => {
      if (tabBarRef.current && shellRef.current) {
        const h = Math.ceil(tabBarRef.current.getBoundingClientRect().height);
        if (h > 0) shellRef.current.style.setProperty('--tabbar-real-height', `${h}px`);
      }
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    if (tabBarRef.current) observer.observe(tabBarRef.current);
    window.addEventListener('resize', updateHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateHeight);
    };
  }, []);

  // 커뮤니티 숨김 중이면 위 메뉴·하단 탭 바에서 함께 뺀다
  const navItems = MAIN_NAV.filter((item) => item.key !== 'community' || communityEnabled());
  const signedInUser = authState.user;
  const navLabel = signedInUser ? auth.computeInitial(signedInUser, authState.me) : t('nav.login');
  const navAriaLabel = signedInUser
    ? t('nav.accountAria', { who: signedInUser.email || navLabel })
    : t('nav.loginAria');
  const embedded = auth.isEmbedded();
  const login = authState.login;
  const errorKeys: Record<string, I18nKey> = {
    NATIVE_AUTH_CANCELLED: 'auth.nativeCancelled',
    NATIVE_AUTH_CONFIG: 'auth.nativeConfig',
    NATIVE_AUTH_OPEN_FAILED: 'auth.nativeOpenFailed',
    NATIVE_AUTH_CALLBACK_INVALID: 'auth.nativeCallbackInvalid',
    NATIVE_AUTH_EXCHANGE_FAILED: 'auth.nativeExchangeFailed',
  };
  const loginKey: I18nKey = login?.errorCode
    ? errorKeys[login.errorCode] || 'auth.nativeExchangeFailed'
    : 'auth.nativePending';

  const nativeStatus = Capacitor.isNativePlatform() && (
    <p id="nativeAuthStatus" className="hint" role="status" aria-live="polite"
      hidden={!login || login.status === 'idle'}>{t(loginKey)}</p>
  );

  const handleAuthClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (signedInUser || embedded || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!auth.isConfigured()) return;
    e.preventDefault();
    setAuthDialogOpen(true);
  };

  const handleThemePick = (next: 'light' | 'dark') => {
    const nextVal = theme === next ? '' : next;
    setTheme(nextVal);
    setThemeState(nextVal);
  };

  const shellClass =
    variant === 'player' ? styles.playerShell : variant === 'home' ? `${styles.shell} ${styles.homeShell}` : styles.shell;
  const mainClass =
    variant === 'narrow'
      ? styles.mainNarrow
      : variant === 'player'
        ? styles.mainPlayer
        : styles.mainDefault;

  return (
    <div
      ref={shellRef}
      className={shellClass}
      data-shell-variant={variant}
    >
      <nav className={`site-nav ${styles.siteNav}`} aria-label={t('nav.ariaSite')}>
        <span className={styles.navMain}>
          <a
            href="./"
            className={styles.brandLink}
            aria-current={activeNav === 'home' ? 'page' : undefined}
            data-align-group="navRow:center-y"
          >
            <BrandLogo variant="wordmark" className={styles.navLogo} />
            <span className={styles.brandText}>{t('nav.home')}</span>
          </a>
          {navItems.map((item) =>
            item.href ? (
              <a
                key={item.key}
                href={item.href}
                className={`${styles.navItem} ${styles.navMainItem}${item.key === 'play' ? ` ${styles.navPlayer}` : ''}`}
                aria-current={activeNav === item.key ? 'page' : undefined}
                data-align-group={item.key === 'play' ? 'navRow:center-y@821' : undefined}
              >
                {item.key === 'notes' ? (
                  <>
                    <span>{t(item.labelKey)}</span>
                    <BetaBadge />
                  </>
                ) : (
                  t(item.labelKey)
                )}
              </a>
            ) : (
              <span
                key={item.key}
                className={`${styles.navItem} ${styles.navItemDisabled} ${styles.navMainItem}`}
                aria-disabled="true"
                title={t('nav.disabledTitle')}
              >
                {t(item.labelKey)}
              </span>
            )
          )}
        </span>
        <span className={`links ${styles.navLinks}`}>
          <a
            href="settings.html"
            className={styles.navItem}
            aria-current={activeNav === 'settings' ? 'page' : undefined}
            data-align-group="navRow:center-y"
          >
            {t('nav.settings')}
          </a>
          <a
            href={signedInUser ? 'profile.html' : 'settings.html#account'}
            id="navAuth"
            ref={authTrigger}
            aria-haspopup={!signedInUser && !embedded && authState.configured ? 'dialog' : undefined}
            data-nav-auth="1"
            data-auth-state={signedInUser ? 'signed-in' : 'signed-out'}
            className={styles.navItem}
            aria-label={navAriaLabel}
            aria-current={signedInUser && activeNav === 'profile' ? 'page' : undefined}
            target={!signedInUser && embedded ? '_blank' : undefined}
            rel={!signedInUser && embedded ? 'noopener' : undefined}
            onClick={handleAuthClick}
          >
            {navLabel}
          </a>
        </span>
      </nav>
      <main className={mainClass}>
        {!authDialogOpen && nativeStatus}
        {children}
      </main>
      {authDialogOpen && <AuthDialog nativeStatus={nativeStatus} signedIn={Boolean(signedInUser)} onClose={() => {
        setAuthDialogOpen(false);
        authTrigger.current?.focus();
      }} />}
      <nav ref={tabBarRef} className={styles.tabBar} aria-label={t('nav.ariaTabs')} data-tabbar="1">
        {navItems.map((item) =>
          item.href ? (
            <a
              key={item.key}
              href={item.href}
              className={item.key === 'play' ? `${styles.tabItem} ${styles.tabPlayer}` : styles.tabItem}
              data-align-group="tabs:top,bottom,height"
              aria-current={activeNav === item.key ? 'page' : undefined}
            >
              {t(item.labelKey)}
            </a>
          ) : (
            <span
              key={item.key}
              className={`${styles.tabItem} ${styles.tabItemDisabled}`}
              data-align-group="tabs:top,bottom,height"
              aria-disabled="true"
              title={t('nav.disabledTitle')}
            >
              {t(item.labelKey)}
            </span>
          )
        )}
      </nav>
      {showThemeToggle && (
        <footer className={styles.siteFoot}>
          <span className={styles.themeGroup} role="group" aria-label={t('theme.group')}>
            <button
              type="button"
              id="theme-light"
              className={styles.themeBtn}
              aria-pressed={theme === 'light'}
              onClick={() => handleThemePick('light')}
            >
              {t('theme.light')}
            </button>
            <button
              type="button"
              id="theme-dark"
              className={styles.themeBtn}
              aria-pressed={theme === 'dark'}
              onClick={() => handleThemePick('dark')}
            >
              {t('theme.dark')}
            </button>
          </span>
          {footExtra}
        </footer>
      )}
    </div>
  );
}

