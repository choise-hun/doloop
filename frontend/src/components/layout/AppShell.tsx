import { Capacitor } from '@capacitor/core';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import styles from './AppShell.module.css';
import { useAuth, auth } from '../../lib/auth';
import { getTheme, setTheme, THEME_EVENT } from '../../lib/security';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { BrandLogo } from '../common/BrandLogo';
import { NavIcon, type IconName } from '../common/IconButton';
import { communityEnabled } from '../../lib/features';
import { AuthDialog } from '../account/AuthDialog';
import { AddSongDialog } from '../songs/AddSongDialog';
import { GlobalSearch } from './GlobalSearch';
import { NavProfileMenu } from './NavProfileMenu';
import { NavUploadMenu } from './NavUploadMenu';

export type AppShellVariant = 'default' | 'narrow' | 'player' | 'home';
export type ActiveNavKey = 'home' | 'learn' | 'play' | 'trails' | 'community' | 'chords' | 'notes' | 'settings' | 'privacy' | 'profile';

// DS2-1: PLAYER가 첫 기능 메뉴다.
const MAIN_NAV: Array<{ key: ActiveNavKey; labelKey: I18nKey; icon: IconName; href: string }> = [
  { key: 'play', labelKey: 'nav.play', icon: 'navPlay', href: 'practice.html' },
  { key: 'learn', labelKey: 'nav.practice', icon: 'navPractice', href: 'chords.html' },
  { key: 'trails', labelKey: 'nav.trails', icon: 'navTrails', href: 'log.html' },
  { key: 'community', labelKey: 'nav.community', icon: 'navFeed', href: 'community.html' },
  { key: 'notes', labelKey: 'nav.notes', icon: 'navNotes', href: 'notes.html' },
];

/** UR2-1: 상단 우측 팝오버는 한 번에 하나만 열린다(S-32) */
type NavPanel = 'upload' | 'search' | 'profile' | null;

/** UR2-1: 계정 메뉴에서 로그아웃하면 새 LOGIN(#navAuth)으로 포커스를 옮긴다.
 *  FEED처럼 계정마다 화면을 다시 만드는(key=uid) 곳에서는 AppShell도 새로 생기므로 모듈 수준에 둔다 */
let focusLoginAfterSignOut = false;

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
  const [openPanel, setOpenPanel] = useState<NavPanel>(null);
  const [addSongTrigger, setAddSongTrigger] = useState<HTMLElement | null | false>(false);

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

  // UR2-1: 페이지를 떠나면(bfcache 복귀 포함) 열린 팝오버를 닫는다
  useEffect(() => {
    const reset = () => setOpenPanel(null);
    window.addEventListener('pagehide', reset);
    return () => window.removeEventListener('pagehide', reset);
  }, []);

  // 커뮤니티 숨김 중이면 위 메뉴·하단 탭 바에서 함께 뺀다
  const navItems = MAIN_NAV.filter((item) => item.key !== 'community' || communityEnabled());
  const effectiveActiveNav = activeNav === 'chords' ? 'notes' : activeNav;
  const signedInUser = authState.user;
  const signedInUid = signedInUser?.id ?? null;

  // 로그아웃·계정 전환이면 팝오버·곡 추가 모달을 닫는다. 메뉴에서 로그아웃했으면 새 LOGIN으로 포커스
  useLayoutEffect(() => {
    setOpenPanel(null);
    setAddSongTrigger(false);
    if (!signedInUid && focusLoginAfterSignOut) {
      focusLoginAfterSignOut = false;
      authTrigger.current?.focus();
    }
  }, [signedInUid]);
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
    if (embedded || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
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
            aria-label={t('nav.homeAria')}
            title={t('nav.homeAria')}
            aria-current={activeNav === 'home' ? 'page' : undefined}
            data-align-group="navRow:center-y"
          >
            <BrandLogo variant="wordmark" className={styles.navLogo} />
          </a>
          {navItems.map((item) => (
            <a
              key={item.key}
              href={item.href}
              className={`${styles.navItem} ${styles.navMainItem}${item.key === 'play' ? ` ${styles.navPlayer}` : ''}`}
              aria-current={effectiveActiveNav === item.key ? 'page' : undefined}
              data-align-group={item.key === 'play' ? 'navRow:center-y@821' : undefined}
            >
              <span>{t(item.labelKey)}</span>
            </a>
          ))}
        </span>
        <span className={`links ${styles.navLinks}${signedInUser ? ` ${styles.navLinksUser}` : ''}`}>
          {signedInUser ? (
            <>
              <NavUploadMenu
                open={openPanel === 'upload'}
                onOpenChange={(open) => setOpenPanel(open ? 'upload' : null)}
                onAddSong={(trigger) => setAddSongTrigger(trigger)}
              />
              <GlobalSearch
                key={signedInUser.id}
                open={openPanel === 'search'}
                onOpenChange={(open) => setOpenPanel(open ? 'search' : null)}
                onCommunity={effectiveActiveNav === 'community'}
              />
              <NavProfileMenu
                authState={authState}
                open={openPanel === 'profile'}
                onOpenChange={(open) => setOpenPanel(open ? 'profile' : null)}
                current={activeNav === 'profile' || activeNav === 'settings'}
                onSignOutStart={() => { focusLoginAfterSignOut = true; }}
              />
            </>
          ) : (
            <>
              <a
                href="settings.html"
                className={styles.navIconLink}
                aria-label={t('nav.settings')}
                title={t('nav.settings')}
                aria-current={activeNav === 'settings' ? 'page' : undefined}
                data-align-group="navRow:center-y"
              >
                <NavIcon icon="settings" />
              </a>
              <a
                href="settings.html#account"
                id="navAuth"
                ref={authTrigger}
                aria-haspopup={!embedded && authState.configured ? 'dialog' : undefined}
                data-nav-auth="1"
                data-auth-state="signed-out"
                className={styles.navItem}
                aria-label={t('nav.loginAria')}
                target={embedded ? '_blank' : undefined}
                rel={embedded ? 'noopener' : undefined}
                onClick={handleAuthClick}
              >
                {t('nav.login')}
              </a>
            </>
          )}
        </span>
      </nav>
      <main className={mainClass}>
        {!authDialogOpen && nativeStatus}
        {children}
      </main>
      {authDialogOpen && <AuthDialog nativeStatus={nativeStatus} signedIn={Boolean(signedInUser)} onClose={() => {
        setAuthDialogOpen(false);
        // 로그인에 성공했으면 LOGIN 링크 대신 계정 메뉴 버튼(같은 #navAuth)으로
        (authTrigger.current ?? document.getElementById('navAuth'))?.focus();
      }} />}
      {signedInUser && addSongTrigger !== false && (
        <AddSongDialog key={signedInUser.id} me={authState.me} trigger={addSongTrigger} onClose={() => setAddSongTrigger(false)} />
      )}
      <nav ref={tabBarRef} className={styles.tabBar} aria-label={t('nav.ariaTabs')} data-tabbar="1">
        {navItems.map((item) => (
          <a
            key={item.key}
            href={item.href}
            className={item.key === 'play' ? `${styles.tabItem} ${styles.tabPlayer}` : styles.tabItem}
            data-align-group="tabs:top,bottom,height"
            aria-current={effectiveActiveNav === item.key ? 'page' : undefined}
          >
            <NavIcon icon={item.icon} />
            <span>{t(item.labelKey)}</span>
          </a>
        ))}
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

