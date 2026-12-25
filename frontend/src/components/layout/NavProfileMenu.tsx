// UR2-1 계정 메뉴(로그인 상단 우측 사람 아이콘, DC-1) — 개발산출물/명세/UR2_구현명세.md §3.2, 화면계약_내비_PLAYER.md §9.4
// 설정·계정 설정·커뮤니티 활동 이력·운영자 관리(owner)·로그아웃을 한 메뉴에 모은다(Q1·Q2).
// DC-1(K10): 상단 바에 있던 업로드 두 항목이 메뉴 맨 위로 들어왔다.
import React, { useRef, useState } from 'react';
import { auth, type AuthState } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import { communityEnabled } from '../../lib/features';
import { NavIcon } from '../common/IconButton';
import { moveMenuFocus, useFocusFirstItem, usePopoverDismiss } from './navPopover';
import styles from './NavPopover.module.css';

export interface NavProfileMenuProps {
  authState: AuthState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 프로필·설정 화면이면 트리거에 aria-current="page" */
  current: boolean;
  /** 로그아웃 시작 직전에 부른다. signOut이 세션을 먼저 비우므로 AppShell이 새 #navAuth(LOGIN)로 포커스를 옮길 수 있게 미리 알린다 */
  onSignOutStart: () => void;
  /** 곡 추가 모달 열기. 닫히면 돌아갈 포커스 = 계정 버튼 */
  onAddSong: (trigger: HTMLButtonElement | null) => void;
}

/** 머리에 보일 이름: displayName → 메타데이터 이름 → 이메일 앞부분(computeInitial과 같은 순서) */
function displayNameOf(state: AuthState): string {
  const user = state.user;
  const metaName = user?.user_metadata?.full_name || user?.user_metadata?.name || '';
  return (state.me?.displayName || metaName || (user?.email ? user.email.split('@')[0] : '') || '').trim();
}

export function NavProfileMenu({ authState, open, onOpenChange, current, onSignOutStart, onAddSong }: NavProfileMenuProps): React.ReactElement {
  const anchor = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => {
    setFailed(false);
    onOpenChange(false);
  };
  usePopoverDismiss(open, anchor, trigger, close);
  useFocusFirstItem(open, menu);

  const user = authState.user;
  const initial = auth.computeInitial(user, authState.me);
  const email = authState.me?.email || user?.email || '';
  const name = displayNameOf(authState) || initial;
  const isOwner = authState.me?.role === 'owner' && authState.me.id === user?.id && communityEnabled();

  const logout = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    onSignOutStart();
    try {
      await auth.signOut();
    } catch {
      // auth.signOut은 세션을 먼저 비우므로 보통 이 메뉴는 이미 사라진다. 아직 로그인 상태일 때만 알린다(S-16)
      if (auth.getUser()) setFailed(true);
    } finally {
      if (anchor.current?.isConnected) setBusy(false);
    }
  };

  return (
    <span
      ref={anchor}
      className={styles.anchor}
      onBlur={(event) => {
        if (open && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        id="navAuth"
        data-nav-auth="1"
        data-auth-state="signed-in"
        className={styles.iconTrigger}
        aria-label={t('nav.accountMenu', { who: email || initial })}
        title={t('nav.accountMenu', { who: email || initial })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="navProfileMenu"
        aria-current={current ? 'page' : undefined}
        data-align-group="navRow:center-y"
        onClick={() => (open ? close() : onOpenChange(true))}
      >
        <NavIcon icon="account" size={20} />
      </button>
      {open && <div id="navProfileMenu" className={`${styles.panel} ${styles.profilePanel}`}>
        <div className={styles.profileHead}>
          <span className={styles.avatar} aria-hidden="true">{initial}</span>
          <span className={styles.profileText}>
            <span className={styles.profileName} id="navProfileName">{name}</span>
            {email && <span className={styles.profileEmail} id="navProfileEmail">{email}</span>}
          </span>
        </div>
        <ul ref={menu} className={styles.menu} role="menu" aria-label={t('nav.accountMenu', { who: email || initial })}
          onKeyDown={moveMenuFocus}>
          <li role="none">
            <a id="navUploadNotebook" role="menuitem" href="notes.html?action=upload" className={styles.menuItem} onClick={close}>
              <NavIcon icon="fileUpload" />
              <span>{t('upload.notebook')}</span>
            </a>
          </li>
          <li role="none">
            <button id="navUploadSong" type="button" role="menuitem" className={styles.menuItem}
              onClick={() => {
                close();
                onAddSong(trigger.current);
              }}>
              <NavIcon icon="music" />
              <span>{t('upload.addSong')}</span>
            </button>
          </li>
          <li role="separator" className={styles.sep} />
          <li role="none">
            <a id="navMenuAccount" role="menuitem" href="settings.html#account" className={styles.menuItem} onClick={close}>
              <span>{t('nav.menuAccount')}</span>
            </a>
          </li>
          <li role="separator" className={styles.sep} />
          <li role="none">
            <a id="navMenuActivity" role="menuitem" href="profile.html" className={styles.menuItem} onClick={close}>
              <NavIcon icon="activity" />
              <span>{t('nav.menuActivity')}</span>
            </a>
          </li>
          <li role="none">
            <a id="navMenuSettings" role="menuitem" href="settings.html" className={styles.menuItem} onClick={close}>
              <NavIcon icon="settings" />
              <span>{t('nav.settings')}</span>
            </a>
          </li>
          {isOwner && (
            <li role="none">
              <a id="navMenuOps" role="menuitem" href="community.html#ops" className={styles.menuItem} onClick={close}>
                <NavIcon icon="admin" />
                <span>{t('nav.menuOps')}</span>
              </a>
            </li>
          )}
          <li role="separator" className={styles.sep} />
          <li role="none">
            <button id="navMenuLogout" type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuDanger}`}
              disabled={busy} aria-busy={busy || undefined} onClick={() => void logout()}>
              <NavIcon icon="logout" />
              <span>{t('settings.logoutBtn')}</span>
            </button>
          </li>
        </ul>
        {failed && <p className={styles.menuAlert} role="alert">{t('nav.logoutFail')}</p>}
      </div>}
    </span>
  );
}
