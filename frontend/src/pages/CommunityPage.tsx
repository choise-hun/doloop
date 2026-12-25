// frontend/src/pages/CommunityPage.tsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import styles from './CommunityPage.module.css';
import controls from '../components/common/controls.module.css';
import { AppShell } from '../components/layout/AppShell';
import { useAuth, auth } from '../lib/auth';
import { apiClient, type PublicFolderSearchResponse } from '../lib/apiClient';
import { t } from '../lib/i18n.mts';
import { CurationRows } from '../components/community/CurationRows';
import { IconButton, NavIcon } from '../components/common/IconButton';
import { PublicNameModal } from '../components/community/PublicNameModal';
import { FolderCard, RailScroller } from '../components/community/CommunityParts';
import { EpisodeLogFeed } from '../components/community/EpisodeLogFeed';
import { FolderSheet } from '../components/community/FolderSheet';
import { OpsFolders } from '../components/ops/OpsFolders';
import { FORBIDDEN_TEXT, isOpsForbidden } from '../components/ops/OpsVerifiedChannels';

type CommunityTab = 'all' | 'logs' | 'summary' | 'my-shares' | 'ops';

// CMR-2 D6·D7: 이름 모달 건너뛰기 기억 (계정별, sessionStorage 예외는 "기억 안 됨")
type NameGate = { reason: 'first' | 'share'; pending: 'navigate' | null; returnFocus: HTMLElement | null } | null;
const skipKey = (uid: string) => `ulp:community-name-skip:${uid}`;
function readSkip(uid: string): boolean {
  try { return sessionStorage.getItem(skipKey(uid)) === '1'; } catch { return false; }
}
function writeSkip(uid: string): void {
  try { sessionStorage.setItem(skipKey(uid), '1'); } catch { /* 기억 안 됨: 다음 진입에 다시 연다 */ }
}
const SHARE_HREF = 'log.html';

function parseTabFromHash(): CommunityTab {
  if (typeof window === 'undefined') return 'all';
  const h = window.location.hash.toLowerCase();
  if (h === '#logs' || h === '#log') return 'logs';
  if (h === '#summary') return 'summary';
  if (h === '#my-shares') return 'my-shares';
  if (h === '#ops') return 'ops';
  return 'all';
}

export function CommunityPage(): React.ReactElement {
  const state = useAuth();
  return <OwnedCommunityPage key={state.user?.id ?? 'guest'} />;
}

function OwnedCommunityPage(): React.ReactElement | null {
  const authState = useAuth();
  const currentUid = authState.user?.id || null;

  const [hashTab, setHashTab] = useState<CommunityTab>(parseTabFromHash);
  // SC-4: 검색 필은 머리 아이콘 왼쪽에 둔다(600px 이하는 돋보기로 펼침). 검색 상태는 CommunitySearch가 갖고, 입력칸만 이 자리로 옮겨 그린다
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [opsForbidden, setOpsForbidden] = useState(false);
  const redirect = hashTab === 'summary' ? 'profile.html#profileActivity84'
    : hashTab === 'my-shares' ? 'profile.html#profileFolders' : null;
  useEffect(() => {
    if (redirect) window.location.replace(redirect);
  }, [redirect]);
  const onOpsForbidden = useCallback((error: unknown) => {
    if (!isOpsForbidden(error)) return false;
    setOpsForbidden(true);
    return true;
  }, []);

  const [profileAttempt, setProfileAttempt] = useState(0);
  const [profilePending, setProfilePending] = useState(!authState.me);
  useEffect(() => {
    if (redirect || !currentUid || authState.me) return;
    let alive = true;
    setProfilePending(true);
    void auth.fetchMe().finally(() => { if (alive) setProfilePending(false); });
    return () => { alive = false; };
  }, [redirect, currentUid, authState.me?.id, profileAttempt]);

  const [postsStatus, setPostsStatus] = useState<'loading' | 'error' | 'empty' | 'ready'>('loading');

  // CMR-2: 이름 모달·공유 가드 (명세 D2·D3·D6~D10)
  const readyMe = currentUid && authState.me && authState.me.id === currentUid ? authState.me : null;
  const isOwner = readyMe?.role === 'owner';
  const activeTab = hashTab === 'ops' && !isOwner ? 'all' : hashTab;
  const ops = activeTab === 'ops';
  const hasName = Boolean(readyMe?.publicName);
  const [gate, setGate] = useState<NameGate>(null);
  useEffect(() => {
    if (redirect || ops || !currentUid || !readyMe || readyMe.publicName || readSkip(currentUid)) return;
    setGate((g) => g ?? {
      reason: 'first', pending: null,
      returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    });
  }, [redirect, ops, currentUid, readyMe?.id, readyMe?.publicName]);

  // 모달이 떠 있거나, 프로필 준비 전이거나, 같은 커밋에서 첫 모달이 열릴 조건이면 true(자식 effect가 부모보다 먼저 돈다)
  const nameGatePending = Boolean(gate) || !readyMe
    || (!readyMe.publicName && !(currentUid && readSkip(currentUid)));

  const openShareGate = (pending: 'navigate' | null, returnFocus: HTMLElement | null) =>
    setGate({ reason: 'share', pending, returnFocus });
  const onShareClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (hasName) return;
    e.preventDefault();
    openShareGate('navigate', e.currentTarget);
  };
  const dismissGate = () => {
    if (currentUid) writeSkip(currentUid);
    const focus = gate?.returnFocus ?? null;
    setGate(null);
    focus?.focus();
  };
  const onNameSaved = () => {
    const pending = gate?.pending ?? null;
    const focus = gate?.returnFocus ?? null;
    setGate(null);
    if (pending === 'navigate') window.location.assign(SHARE_HREF);
    else focus?.focus();
  };

  // hashchange 이벤트 감지
  useEffect(() => {
    const handleHashChange = () => {
      setHashTab(parseTabFromHash());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const switchTab = (tab: CommunityTab) => {
    setHashTab(tab);
    window.location.hash = `#${tab}`;
  };

  if (redirect) return null;
  const shareLabel = t('community.shareCta');

  return (
    <AppShell activeNav="community">
      <div className={styles.container} id="communityPage">
        <header className={styles.header} id="communityHeader">
          <h1 className={styles.title} id="communityTitle" data-align-group="communityHead:center-y">
            {t('episode.heading')}
          </h1>
          <p className={`page-sub ${styles.sub}`}>{t('community.pageSub')}</p>
          {readyMe && !ops && (
            <div className={styles.headerSearch} id="communitySearchSlot" ref={setSearchSlot} data-open={searchOpen || undefined} />
          )}
          {readyMe && !ops && (
            <IconButton id="communitySearchToggle" icon="search" size={40} label={t('community.searchOpen')}
              className={styles.searchToggle} aria-expanded={searchOpen} aria-controls="communitySearchSlot"
              data-align-group="communityHead:center-y"
              onClick={() => {
                setSearchOpen((open) => {
                  if (!open) window.setTimeout(() => document.getElementById('communitySearch')?.focus(), 0);
                  return !open;
                });
              }} />
          )}
        </header>

        {ops ? (
          <section className={styles.opsPane} id="communityOpsPane" aria-labelledby="communityOpsHeading">
            <div className={styles.opsHeading}>
              <IconButton id="communityOpsBack" icon="back" size={40} label={t('community.opsBackBtn')}
                data-align-group="opsPaneHead: center-y" onClick={() => {
                  switchTab('all');
                  // UR2-1: 운영 화면 진입점은 상단 계정 메뉴(#navAuth)다(FEED 계약 §7.3)
                  document.getElementById('navAuth')?.focus();
                }} />
              <h2 className={styles.sectionTitle} id="communityOpsHeading" data-align-group="opsPaneHead: center-y">
                {t('community.opsHeading')}
              </h2>
            </div>
            {opsForbidden ? <p className="msg err" id="opsForbidden" role="status">{FORBIDDEN_TEXT}</p>
              : <OpsFolders open onForbidden={onOpsForbidden} />}
          </section>
        ) : !authState.user ? (
          <div className={`card ${styles.guestCard}`} id="communityGuest">
            <h2 className={styles.guestTitle}>{t('nav.community')}</h2>
            <p className={styles.guestDesc}>{t('community.guestDesc')}</p>
            <div className={styles.guestActions}>
              <a href="settings.html#account" className="pillBtn">
                {t('nav.login')}
              </a>
            </div>
          </div>
        ) : !readyMe ? (
          <div id={profilePending ? 'communityLoading' : 'communityError'} role={profilePending ? 'status' : 'alert'}>
            <p>{t(profilePending ? 'episode.loading' : 'episode.err.generic')}</p>
            {!profilePending && <button type="button" className={controls.ghost} onClick={() => setProfileAttempt((n) => n + 1)}>{t('episode.retry')}</button>}
          </div>
        ) : (
          <CommunitySearch me={readyMe} slot={searchSlot} tabs={
            <div className={styles.feedTabs} role="tablist" aria-label={t('community.tabAria')}>
              {([['all', 'chipAll', 'community.chipAll'], ['logs', 'chipLog', 'community.chipLog']] as const).map(([tab, id, key], index, list) => (
                <button
                  key={id}
                  type="button"
                  id={id}
                  className={styles.feedTab}
                  role="tab"
                  aria-selected={activeTab === tab}
                  tabIndex={activeTab === tab ? 0 : -1}
                  data-align-group="feedTabs:center-y,height"
                  onClick={() => switchTab(tab)}
                  onKeyDown={(event) => {
                    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                    if (!step) return;
                    event.preventDefault();
                    const next = list[(index + step + list.length) % list.length];
                    switchTab(next[0]);
                    document.getElementById(next[1])?.focus();
                  }}
                >
                  {t(key)}
                </button>
              ))}
            </div>
          }>
            {activeTab === 'all' && (
              <CurationRows
                variant="community"
                me={readyMe}
                deferDeepLink={nameGatePending}
                postsEmpty={postsStatus === 'empty'}
                emptyExtra={
                  <>
                    <ol id="communityEmptySteps" className={styles.emptySteps}>
                      <li>{t('community.emptyStepPick')}</li>
                      <li>{t('community.emptyStepCheck')}</li>
                      <li>{t('community.emptyStepAgree')}</li>
                    </ol>
                    <a href={SHARE_HREF} id="communityEmptyShareCta" className={`ghostBtn ${styles.emptyShareCta}`} onClick={onShareClick}>
                      {t('community.shareCta')}
                    </a>
                  </>
                }
                emptyShare={
                  <a href={SHARE_HREF} id="communityEmptyShareCta" className={`ghostBtn ${styles.emptyShareCta}`} onClick={onShareClick}>
                    {t('community.shareCta')}
                  </a>
                }
                postsSlot={
                  <section
                    id="communityPostsRow"
                    data-row="posts"
                    className={styles.postsRow}
                    hidden={postsStatus === 'empty'}
                    aria-label={t('community.recentLogsHeading')}
                  >
                    <div className={styles.postsHead}>
                      <h3 className={styles.postsTitle} data-align-group="postsHead:center-y">
                        {t('community.recentLogsHeading')}
                      </h3>
                      <a href={SHARE_HREF} id="communityPostsShareBtn" className={styles.postsShareBtn}
                        aria-label={shareLabel} title={shareLabel} data-align-group="postsHead:center-y"
                        onClick={onShareClick}>
                        <NavIcon icon="add" size={20} />
                      </a>
                    </div>
                    <EpisodeLogFeed
                      key={`${currentUid}:all`}
                      initialScope="all"
                      showScopeChips={false}
                      layout="row"
                      onStatusChange={setPostsStatus}
                    />
                  </section>
                }
              />
            )}

            {/* [LOGS 탭] 개별 세션 피드 (범위 칩 + 마소니) */}
            {activeTab === 'logs' && (
              <div className={styles.tabContent}>
                <EpisodeLogFeed key={`${currentUid}:logs`} initialScope="all" showScopeChips={true} layout="masonry"
                  scopeEnd={
                    <a href={SHARE_HREF} id="communityLogsUpload" className={`pillBtn ${styles.logsUpload}`}
                      data-primary-cta="true" aria-label={shareLabel} title={shareLabel} onClick={onShareClick}>
                      UPLOAD
                    </a>
                  } />
              </div>
            )}

          </CommunitySearch>
        )}

        {!ops && gate && readyMe ? (
          <PublicNameModal me={readyMe} reason={gate.reason} onDismiss={dismissGate} onSaved={onNameSaved} />
        ) : null}
      </div>
    </AppShell>
  );
}
export default CommunityPage;


type SearchState = PublicFolderSearchResponse & { loading: boolean; error: boolean };
const EMPTY_SEARCH: SearchState = { results: [], next: null, loading: false, error: false };

function CommunitySearch({ me, slot, tabs, children }: {
  me: React.ComponentProps<typeof FolderSheet>['me'];
  slot: HTMLElement | null;
  tabs: React.ReactNode;
  children: React.ReactNode;
}) {
  const uid = me?.id;
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState(EMPTY_SEARCH);
  const [folderId, setFolderId] = useState<string | null>(null);
  const seq = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const request = useCallback(async (q: string, cursor: string | null) => {
    if (!uid || auth.getUser()?.id !== uid || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const mySeq = ++seq.current;
    const isCurrent = () => mySeq === seq.current && !controller.signal.aborted && auth.getUser()?.id === uid;
    setSearch((old) => ({ ...old, loading: true, error: false }));
    try {
      const page = await apiClient.community.searchFolders(q, cursor, controller.signal);
      if (!isCurrent()) return;
      setSearch((old) => ({
        results: cursor ? [...old.results, ...page.results.filter(({ folder }) =>
          !old.results.some((result) => result.folder.id === folder.id))] : page.results,
        next: page.next,
        loading: false,
        error: false,
      }));
    } catch {
      if (isCurrent()) setSearch((old) => ({ ...old, loading: false, error: true }));
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }, [uid]);

  const cancel = useCallback(() => {
    seq.current++;
    pending.current?.abort();
    pending.current = null;
  }, []);
  const trimmed = query.trim();
  useEffect(() => {
    if (!uid || !trimmed) return;
    const timer = window.setTimeout(() => void request(trimmed, null), 250);
    return () => {
      window.clearTimeout(timer);
      cancel();
    };
  }, [cancel, request, trimmed, uid]);

  // A folder deep link takes priority over the current search, including same-page navigation.
  useEffect(() => {
    if (!trimmed) return;
    const openLinkedFolder = () => {
      if (!/^#folder=[A-Za-z0-9_-]{1,64}$/.test(window.location.hash)) return;
      cancel();
      setQuery('');
      setSearch(EMPTY_SEARCH);
      setFolderId(null);
    };
    window.addEventListener('hashchange', openLinkedFolder);
    return () => window.removeEventListener('hashchange', openLinkedFolder);
  }, [cancel, trimmed]);

  const heading = t('community.searchResultsHeading');
  const searchBand = (
    <div className={styles.searchBand} id="communitySearchBand">
      <svg className={styles.searchIcon} width="20" height="20" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m16 16 5 5" />
      </svg>
      <input id="communitySearch" type="search" maxLength={100} value={query}
        className={`inpField ${styles.searchInput}`} placeholder={t('community.searchPlaceholder')}
        aria-label={t('community.searchLabel')}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value.trim() !== trimmed) {
            cancel();
            setFolderId(null);
            setSearch({ ...EMPTY_SEARCH, loading: Boolean(value.trim()) });
          }
          setQuery(value);
        }}
      />
    </div>
  );
  return (
    <div className={styles.tabContent}>
      {slot ? createPortal(searchBand, slot) : null}
      {tabs}
      <div id="communityMainSections" hidden={Boolean(trimmed)}>{children}</div>
      {trimmed && (
        <section id="communitySearchResults" className={styles.searchResults} aria-labelledby="communitySearchHeading">
          <div className={styles.postsHead}>
            <h3 id="communitySearchHeading" className={styles.postsTitle} data-align-group={search.next && !search.error ? 'rowHead-search:center-y' : undefined}>{heading}</h3>
            {search.next && !search.error && (
              <button type="button" id="communitySearchMore" className={styles.postsAllBtn} data-align-group="rowHead-search:center-y"
                disabled={search.loading} onClick={() => void request(trimmed, search.next)}>{t('episode.more')}</button>
            )}
          </div>
          {search.results.length > 0 && (
            <RailScroller title={heading}>
              {search.results.map((match) => (
                <FolderCard key={match.folder.id} folder={match.folder} rowKey="search" match={match} onOpen={setFolderId} />
              ))}
            </RailScroller>
          )}
          {search.loading && <p role="status">{t('episode.loading')}</p>}
          {search.error && (
            <div className={styles.searchError}>
              <p role="alert">{t('community.err.generic')}</p>
              <button type="button" className={styles.postsAllBtn} onClick={() => void request(trimmed, search.next)}>{t('episode.retry')}</button>
            </div>
          )}
          {!search.loading && !search.error && search.results.length === 0 && (
            <p id="communitySearchEmpty" role="status">{t('community.searchEmpty')}</p>
          )}
          <FolderSheet folderId={folderId} me={me} onClose={() => setFolderId(null)} onPatchFolder={(id, patch) => {
            setSearch((old) => ({
              ...old,
              results: old.results.map((result) => result.folder.id === id
                ? { ...result, folder: { ...result.folder, ...patch } } : result),
            }));
          }} />
        </section>
      )}
    </div>
  );
}
