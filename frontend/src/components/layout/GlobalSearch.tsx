// UR2-1 전역 검색(비모달 패널) — 개발산출물/명세/UR2_구현명세.md §3.5, 화면계약_내비_PLAYER.md §9.4
// 서버 신설 없이 기존 API 세 개를 따로 부르고(Promise.allSettled) 클라이언트에서 합친다(Q3).
// 경합: 요청마다 seq·uid·세션 세대를 잡아 두고 셋이 그대로일 때만 그린다(frontend-state.md §1·§4).
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiClient, type NoteDocSummaryDto, type SongDto } from '../../lib/apiClient';
import { songCredit } from '../../lib/smartPaste.mts';
import { auth } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import { communityEnabled } from '../../lib/features';
import { filterAndRank, SEARCH_GROUP_LIMIT, searchGroupOrder, type SearchGroup } from '../../lib/globalSearch.mts';
import { folderTitle } from '../community/CommunityParts';
import { NavIcon } from '../common/IconButton';
import { usePopoverDismiss } from './navPopover';
import styles from './NavPopover.module.css';

/** FEED 검색과 같은 지연(CommunityPage 검색 250ms) */
const SEARCH_DELAY_MS = 250;
/** 1초를 넘으면 진행 문구(S-10) */
const SLOW_MS = 1000;

interface Row { id: string; href: string; title: string; sub: string }
interface GroupResult { status: 'ok' | 'error'; rows: Row[] }
interface SearchResult { q: string; groups: Partial<Record<SearchGroup, GroupResult>>; done: boolean }

const GROUP_TITLE = {
  songs: 'search.groupSongs',
  community: 'search.groupCommunity',
  notes: 'search.groupNotes',
} as const;

export interface GlobalSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** FEED 화면이면 커뮤니티 묶음을 맨 위에 둔다 */
  onCommunity: boolean;
}

export function GlobalSearch({ open, onOpenChange, onCommunity }: GlobalSearchProps): React.ReactElement {
  const anchor = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  usePopoverDismiss(open, anchor, trigger, () => onOpenChange(false));
  const label = t('nav.searchPill');

  return (
    <span ref={anchor} className={styles.anchor}>
      <button
        ref={trigger}
        type="button"
        id="navSearchBtn"
        className={`${styles.iconTrigger} ${styles.searchTrigger}`}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls="globalSearch"
        data-align-group="navRow:center-y"
        onClick={() => onOpenChange(!open)}
      >
        <NavIcon icon="search" size={20} />
        <span className={styles.searchLabel}>{label}</span>
      </button>
      {/* 닫으면 패널을 내린다 → 검색어·기억한 목록·진행 중 요청이 함께 사라진다(다시 열면 최신) */}
      {open && <SearchPanel trigger={trigger} onCommunity={onCommunity} onNavigate={() => onOpenChange(false)} />}
    </span>
  );
}

function SearchPanel({ trigger, onCommunity, onNavigate }: {
  trigger: React.RefObject<HTMLButtonElement | null>;
  onCommunity: boolean;
  onNavigate: () => void;
}): React.ReactElement {
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [slow, setSlow] = useState(false);
  const seq = useRef(0);
  const queryCtl = useRef<AbortController | null>(null);
  const listCtl = useRef<AbortController>(new AbortController());
  const songsReq = useRef<Promise<SongDto[]> | null>(null);
  const notesReq = useRef<Promise<NoteDocSummaryDto[]> | null>(null);
  const withCommunity = communityEnabled();

  // 열면 입력칸으로. 좁은 폭에서는 상단 바 바로 아래에 붙인다
  useLayoutEffect(() => {
    input.current?.focus();
    const place = () => {
      const nav = trigger.current?.closest('nav');
      const bottom = nav ? nav.getBoundingClientRect().bottom : 64;
      panel.current?.style.setProperty('--search-top', `${Math.max(8, Math.round(bottom) + 4)}px`);
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
    };
  }, [trigger]);

  // 닫힘(언마운트): 늦은 응답을 버리고 요청을 끊는다
  // StrictMode(개발)는 설정→정리→설정을 되풀이하므로 컨트롤러는 설정 때마다 새로 만든다
  useEffect(() => {
    const ctl = new AbortController();
    listCtl.current = ctl;
    notesReq.current = null;
    return () => {
      seq.current += 1;
      queryCtl.current?.abort();
      ctl.abort();
    };
  }, []);

  const loadSongs = (): Promise<SongDto[]> => {
    if (!songsReq.current) {
      const req = apiClient.songs.list();
      songsReq.current = req;
      req.catch(() => { if (songsReq.current === req) songsReq.current = null; });
    }
    return songsReq.current;
  };
  const loadNotes = (): Promise<NoteDocSummaryDto[]> => {
    if (!notesReq.current) {
      const req = apiClient.noteWorkspace.listNoteDocs(undefined, listCtl.current.signal);
      notesReq.current = req;
      req.catch(() => { if (notesReq.current === req) notesReq.current = null; });
    }
    return notesReq.current;
  };

  const fetchGroup = async (group: SearchGroup, q: string, signal: AbortSignal): Promise<Row[]> => {
    if (group === 'songs') {
      const songs = await loadSongs();
      return filterAndRank(songs, q, (s) => [s.title, s.artist, s.channel]).map((s) => ({
        id: s.id,
        href: 'practice.html?v=' + encodeURIComponent(s.videoId),
        title: s.title || s.videoId,
        sub: songCredit(s),
      }));
    }
    if (group === 'notes') {
      const docs = await loadNotes();
      return filterAndRank(docs, q, (d) => [d.title]).map((d) => ({
        id: d.id,
        href: 'note.html?doc=' + encodeURIComponent(d.id),
        title: d.title,
        sub: t(d.kind === 'block' ? 'notes.ws.kindBlock' : 'notes.ws.kindDoc'),
      }));
    }
    const res = await apiClient.community.searchFolders(q, null, signal);
    return (res?.results ?? []).slice(0, SEARCH_GROUP_LIMIT).map((r) => ({
      id: r.folder.id,
      href: 'community.html#folder=' + encodeURIComponent(r.folder.id),
      title: folderTitle(r.folder),
      sub: r.firstMatchedTrackTitle || r.folder.owner?.publicName || '',
    }));
  };

  const run = async (q: string, groups: SearchGroup[]) => {
    const mySeq = ++seq.current;
    const uid = auth.getUser()?.id ?? null;
    const generation = auth.getSessionGeneration();
    const current = () =>
      mySeq === seq.current && uid === (auth.getUser()?.id ?? null) && generation === auth.getSessionGeneration();
    queryCtl.current?.abort();
    const ctl = new AbortController();
    queryCtl.current = ctl;
    setResult((prev) => ({ q, groups: prev?.groups ?? {}, done: false }));
    setSlow(false);
    const slowTimer = window.setTimeout(() => { if (current()) setSlow(true); }, SLOW_MS);
    const settled = await Promise.allSettled(groups.map(async (group): Promise<[SearchGroup, GroupResult]> => {
      try {
        return [group, { status: 'ok', rows: await fetchGroup(group, q, ctl.signal) }];
      } catch (error) {
        if (ctl.signal.aborted) throw error;
        return [group, { status: 'error', rows: [] }];
      }
    }));
    window.clearTimeout(slowTimer);
    if (!current()) return;
    const update: Partial<Record<SearchGroup, GroupResult>> = {};
    for (const s of settled) if (s.status === 'fulfilled') update[s.value[0]] = s.value[1];
    setSlow(false);
    setResult((prev) => ({
      q,
      // 새 검색어는 묶음을 모두 바꾸고, 한 묶음 다시 시도는 그 묶음만 바꾼다
      groups: { ...(prev && prev.q === q ? prev.groups : {}), ...update },
      done: true,
    }));
  };
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      seq.current += 1;
      queryCtl.current?.abort();
      setResult(null);
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void runRef.current(q, withCommunity ? ['songs', 'community', 'notes'] : ['songs', 'notes']);
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [query, withCommunity]);

  const q = query.trim();
  const shown = result && result.q === q ? result : null;
  const order = searchGroupOrder(onCommunity).filter((g) => {
    const r = shown?.groups[g];
    return r && (r.status === 'error' || r.rows.length > 0);
  });
  const total = order.reduce((n, g) => n + (shown?.groups[g]?.rows.length ?? 0), 0);
  const anyFail = order.some((g) => shown?.groups[g]?.status === 'error');
  let status = '';
  if (!q) status = t('search.idle');
  else if (!shown?.done) status = slow ? t('search.loading') : '';
  else if (total === 0 && !anyFail) status = t('search.empty', { q });
  else status = t('search.count', { n: total });

  return (
    <div ref={panel} id="globalSearch" className={`${styles.panel} ${styles.searchPanel}`} role="dialog"
      aria-label={t('search.label')}>
      <div className={styles.searchField}>
        <NavIcon icon="search" size={16} />
        <input
          ref={input}
          id="globalSearchInput"
          type="search"
          className={styles.searchInput}
          value={query}
          placeholder={t('search.placeholder')}
          aria-label={t('search.label')}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {q && <a className={styles.youtubeSearch} target="_blank" rel="noopener noreferrer"
        href={'https://www.youtube.com/results?search_query=' + encodeURIComponent(q)}>
        {t('playlist.search')}
      </a>}
      <p id="globalSearchStatus" className={styles.searchStatus} role="status" aria-live="polite">{status}</p>
      {order.length > 0 && (
        <div className={styles.searchResults}>
          {order.map((group) => {
            const r = shown?.groups[group];
            if (!r) return null;
            const titleId = `globalSearchGroup-${group}`;
            return (
              <section key={group} className={styles.searchGroup} data-search-group={group} aria-labelledby={titleId}>
                <h3 id={titleId} className={styles.searchGroupTitle}>{t(GROUP_TITLE[group])}</h3>
                {r.status === 'error' ? (
                  <p className={styles.searchFail}>
                    <span>{t('search.groupFail')}</span>
                    <button type="button" className={styles.textBtn} onClick={() => void run(q, [group])}>
                      {t('episode.retry')}
                    </button>
                  </p>
                ) : (
                  <ul className={styles.searchList}>
                    {r.rows.map((row) => (
                      <li key={row.id}>
                        <a className={styles.searchRow} href={row.href} onClick={onNavigate}>
                          <span className={styles.searchRowTitle}>{row.title}</span>
                          {row.sub && <span className={styles.searchRowSub}>{row.sub}</span>}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
