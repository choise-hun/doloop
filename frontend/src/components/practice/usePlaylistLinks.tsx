import React, { useLayoutEffect, useRef, useState } from 'react';
import { apiClient, type PlaylistLinkDto } from '../../lib/apiClient';
import { auth } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import { NavIcon } from '../common/IconButton';
import { usePlaylistDismiss } from '../community/usePlaylistDismiss';
import { moveMenuFocus, usePopoverDismiss } from '../layout/navPopover';
import styles from './PlaylistLinks.module.css';

const reasonKeys = {
  limit: 'playlist.limit', shared: 'playlist.shared', not_found: 'playlist.notFound',
  too_large: 'playlist.tooLarge', error: 'playlist.error',
} as const;

type Action = 'first' | 'auto' | 'check' | 'delete' | 'list';

export function usePlaylistLinks(uid: string | null, category: string | null, reload: () => void,
  reconnect: (url: string, categoryId: string) => void) {
  const generation = auth.getSessionGeneration();
  const [links, setLinks] = useState<PlaylistLinkDto[]>([]);
  const [message, setMessage] = useState('');
  const [panel, setPanel] = useState<'menu' | 'confirm' | null>(null);
  const [busy, setBusy] = useState<{ id: string; kind: 'check' | 'delete' } | null>(null);
  const request = useRef<AbortController | null>(null);
  const session = useRef<AbortController | null>(null);
  const linksEpoch = useRef(0);
  const gained = useRef(0);
  const lastAction = useRef<Action>('list');
  const selected = useRef(category);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const link = links.find(l => l.categoryId === category);
  const latestReload = useRef(reload);
  latestReload.current = reload;

  // current는 가장 최근 요청, alive는 같은 계정·화면인지만 본다.
  function begin(action: Action, owner: AbortController) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    lastAction.current = action;
    gained.current = 0;
    if (action === 'delete' || action === 'list') linksEpoch.current++;
    const alive = () => !owner.signal.aborted && auth.getUser()?.id === uid &&
      auth.getSessionGeneration() === generation;
    const current = () => !controller.signal.aborted && alive();
    return { signal: controller.signal, current, alive, epoch: linksEpoch.current };
  }

  // 로컬 연결 생성·해제 뒤에는 이전 GET과 sync가 같은 목록을 덮어쓰지 못하게 한다.
  async function run(action: Action, target?: PlaylistLinkDto) {
    const owner = session.current;
    if (!uid || !owner || (busy && action !== 'first' && action !== 'list')) return;
    const { signal, current, alive, epoch } = begin(action, owner);
    const notify = (text: string) => {
      if (!target || selected.current === target.categoryId) setMessage(text);
    };
    const read = async () => {
      try {
        const data = await apiClient.songs.playlistLinks(signal);
        if (current()) setLinks(data);
      } catch {
        if (current()) notify(t('playlist.error'));
      }
    };
    if (action === 'list') { setBusy(null); return read(); }
    if (action === 'first') void read();
    if (target && (action === 'check' || action === 'delete')) setBusy({ id: target.id, kind: action });
    if (target) setMessage('');
    try {
      if (action === 'delete' && target) {
        await apiClient.songs.unlinkPlaylist(target.id, signal);
        if (!current()) return;
        setLinks(prev => prev.filter(l => l.id !== target.id));
        if (!target.expired) notify(t('playlist.removed'));
        if (selected.current === target.categoryId) document.getElementById('folderSelect')?.focus();
        return;
      }
      const result = await apiClient.songs.syncPlaylistLinks(owner.signal, target?.id);
      if (!alive()) return;
      // 서버는 이미 저장했으므로 뒤 요청에 밀린 응답이라도 변경분은 반영한다.
      if (result.imported + result.linked > 0) latestReload.current();
      gained.current += result.imported;
      const added = () => notify(t('playlist.added', { n: gained.current }));
      if (!current()) {
        if (epoch === linksEpoch.current) setLinks(result.links);
        if (result.imported > 0 && lastAction.current !== 'delete') added();
        return;
      }
      // sync의 전체 links가 초기 GET보다 우선한다.
      request.current?.abort();
      setLinks(result.links);
      setBusy(null);
      if (target && !result.links.some(l => l.id === target.id)) {
        notify(t('playlist.missing'));
        return;
      }
      if (gained.current > 0) added();
      else if (target) notify(t('playlist.checked'));
      else setMessage('');
    } catch (error) {
      if (!current()) return;
      if (target && (error as { status?: number })?.status === 404) {
        notify(t('playlist.missing'));
        setPanel(null);
        await read();
      } else if (target) {
        notify(t(action === 'delete' ? 'playlist.failed' : 'playlist.error'));
        requestAnimationFrame(() => {
          if (current() && selected.current === target.categoryId) trigger.current?.focus();
        });
      }
    } finally {
      if (current()) setBusy(null);
    }
  }

  const latestRun = useRef(run);
  latestRun.current = run;
  useLayoutEffect(() => {
    setLinks([]);
    setBusy(null);
    setMessage('');
    if (!uid) return;
    const owner = new AbortController();
    session.current = owner;
    void latestRun.current('first');
    const visible = () => {
      if (document.visibilityState === 'visible') void latestRun.current('auto');
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      document.removeEventListener('visibilitychange', visible);
      owner.abort();
      session.current = null;
      request.current?.abort();
    };
  }, [uid, generation]);

  useLayoutEffect(() => {
    selected.current = category;
    setMessage('');
  }, [category]);
  useLayoutEffect(() => { setPanel(null); }, [category, link?.id, link?.expired]);

  function close() {
    setPanel(null);
    trigger.current?.focus({ preventScroll: true });
    return true;
  }
  const afterClose = usePlaylistDismiss(panel !== null, close);
  usePopoverDismiss(panel === 'menu', anchor, trigger, close);
  useLayoutEffect(() => {
    const el = menu.current;
    const button = trigger.current;
    if (!el || !button || panel !== 'menu') return;
    const place = () => {
      const rect = button.getBoundingClientRect();
      el.style.right = Math.max(8, innerWidth - rect.right) + 'px';
      const y = rect.bottom + 4;
      el.style.top = Math.max(8, y + el.offsetHeight <= innerHeight - 8 ? y : rect.top - el.offsetHeight - 4) + 'px';
    };
    place();
    el.querySelector<HTMLElement>('[role=menuitem]:not([disabled])')?.focus({ preventScroll: true });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [panel]);

  const url = link ? 'https://www.youtube.com/playlist?list=' + encodeURIComponent(link.playlistId) : '';
  const controls = link && (
    <div ref={anchor} className={styles.anchor}>
      <button type="button" id="playlistMore" className={styles.more} ref={trigger}
        title={t('playlist.manage')} aria-label={t('playlist.manage')} aria-haspopup="menu" aria-expanded={panel === 'menu'}
        disabled={busy?.kind === 'delete'} onClick={() => panel ? close() : setPanel('menu')}><NavIcon icon="more" size={20} /></button>
      {panel === 'menu' && <div ref={menu} role="menu" className={styles.menu}
        aria-label={t('playlist.manage')} onKeyDown={moveMenuFocus}>
        <button type="button" role="menuitem" disabled={!!busy}
          onClick={() => {
            if (link.expired) {
              // 메뉴의 history.back()이 끝난 뒤 가져오기 창의 이력을 쌓는다.
              const owner = session.current;
              afterClose.current = () => {
                if (owner && !owner.signal.aborted && selected.current === link.categoryId &&
                  auth.getUser()?.id === uid && auth.getSessionGeneration() === generation) {
                  reconnect(url, link.categoryId);
                }
              };
            } else void run('check', link);
            close();
          }}>{t(link.expired ? 'playlist.reconnect' : 'playlist.check')}</button>
        <a role="menuitem" href={url}
          target="_blank" rel="noopener noreferrer" onClick={close}>{t('playlist.external')}</a>
        <button type="button" role="menuitem" disabled={!!busy}
          onClick={() => {
            setMessage('');
            if (link.expired) { setPanel(null); void run('delete', link); }
            else setPanel('confirm');
          }}>{t(link.expired ? 'playlist.dismiss' : 'playlist.unlink')}</button>
      </div>}
    </div>
  );
  const status = <>
    {link && (link.expired || link.status !== 'ok') && <p className={styles.reason} id="playlistReason">
      {link.expired ? t('playlist.expired') : link.status !== 'ok' && t(reasonKeys[link.status], { n: link.pendingCount })}
    </p>}
    {link && panel === 'confirm' && <div className={styles.confirm} role="group" aria-labelledby="playlistUnlinkAsk">
      <strong id="playlistUnlinkAsk">{t('playlist.ask')}</strong>
      <p>{t('playlist.consequence')}</p>
      <div>
        <button type="button" autoFocus onClick={close}>{t('playlist.cancel')}</button>
        <button type="button" onClick={() => {
          setPanel(null);
          void run('delete', link);
        }}>{t('playlist.unlink')}</button>
      </div>
    </div>}
    {busy && busy.id === link?.id && !link?.expired && <p role="status" className={styles.reason}>
      {t(busy.kind === 'check' ? 'playlist.checking' : 'playlist.removing')}
    </p>}
    {message && <p id="playlistStatus" className={styles.reason} role="status">{message}</p>}
  </>;
  return { controls, status, refresh: () => run('list') };
}
