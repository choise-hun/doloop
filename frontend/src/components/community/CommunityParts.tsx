// frontend/src/components/community/CommunityParts.tsx
import React, { useEffect, useRef, useState } from 'react';
import type { PublicFolderDto, PublicFolderItemDto, PublicFolderSearchResponse, CommunitySongPickInput, PracticeLogDto, TopPickDto } from '../../lib/apiClient';
import {
  coverIds,
  durationText,
  folderSubtitle,
  i18nPick,
  itemPracticeHref,
  segText,
} from '../../lib/community.mts';
import { getLang, t } from '../../lib/i18n.mts';
import { thumb } from '../../lib/security';
import { useLongPress } from './QuickAddSheet';
import styles from './Community.module.css';

/** CMR-3 D5: 빠른 추가(+ 버튼·꾹 누르기)가 여는 하단 시트 대상 */
export type QuickAddTarget =
  | { kind: 'folder'; folder: PublicFolderDto }
  | ({ kind: 'song'; item: PublicFolderItemDto } & FolderPickSource);

type FolderPickSource = Pick<Extract<CommunitySongPickInput, { folderId: string }>, 'sourceKind' | 'folderId'>;

export function folderTitle(folder: Pick<PublicFolderDto, 'title' | 'titleI18n'>): string {
  return i18nPick(folder.titleI18n, getLang(), folder.title);
}

/** CMR-3 D1·D3(RV-5): 표지는 1장. coverVideoId → coverVideoIds 첫 ID → 검은 빈 표지(+제목) */
export function CoverArt({
  coverVideoId,
  coverVideoIds,
  label,
}: {
  coverVideoId?: string | null;
  coverVideoIds?: string[];
  label?: string;
}) {
  const own = typeof coverVideoId === 'string' ? coverVideoId.trim() : '';
  const id = own || coverIds(coverVideoIds)[0] || '';
  if (id) {
    return <img className={styles.coverImg} src={thumb(id)} alt="" loading="lazy" />;
  }
  return (
    <div className={styles.coverEmpty} aria-hidden="true">
      {label ? (
        <span
          className={styles.coverLabel}
          data-layout-ignore="G3: 표지 제목 말줄임" // i18n-keep: G3 레이아웃 무시 속성(CMR-3 §8)
        >
          {label}
        </span>
      ) : null}
    </div>
  );
}

/** CMR-3 D4·D6: quickAdd가 있을 때만 셸로 감싸고 형제로 + 버튼을 둔다(버튼 안 버튼 금지) */
function QuickAddShell({
  title,
  onQuickAdd,
  appearance,
  children,
}: {
  title: string;
  onQuickAdd: () => void;
  appearance: 'feed' | 'home';
  children: React.ReactNode;
}) {
  return (
    <div className={styles.cardShell} data-card-shell={appearance}>
      {children}
      <button
        type="button"
        className={styles.quickAddBtn}
        data-quick-add=""
        aria-label={t('folder.quickAddAria', { title })}
        onClick={(e) => {
          e.stopPropagation();
          onQuickAdd();
        }}
      >
        +
      </button>
    </div>
  );
}

export interface FolderCardProps {
  folder: PublicFolderDto;
  rowKey: string;
  coverStyle?: 'pattern' | 'thumb';
  appearance?: 'feed' | 'home';
  match?: PublicFolderSearchResponse['results'][number];
  onOpen: (folderId: string) => void;
  onQuickAdd?: (target: QuickAddTarget) => void;
}

export function FolderCard({ folder, rowKey, match, onOpen, onQuickAdd,
  appearance = 'feed', coverStyle = rowKey === 'curated' || rowKey === 'search' ? 'pattern' : 'thumb',
}: FolderCardProps) {
  const title = folderTitle(folder);
  const coverId = folder.coverVideoId?.trim() || coverIds(folder.coverVideoIds)[0];
  const patterned = appearance === 'feed' && (coverStyle === 'pattern' || !coverId);
  const pattern = Array.from(folder.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  const sub = folderSubtitle(folder.artists, folder.itemCount);
  const isCreator = Boolean(folder.owner?.isCreator);
  const badgeText = folder.owner?.creatorBadge || t('folder.creator');
  const fire = () => onQuickAdd?.({ kind: 'folder', folder });
  const press = useLongPress(fire);

  const card = (
    <button
      type="button"
      className={styles.folderCard}
      data-card-appearance={appearance}
      data-folder-id={folder.id}
      data-align-group={`railCards-${rowKey}:top`}
      onClick={() => onOpen(folder.id)}
      {...(onQuickAdd ? press : null)}
    >
      <div className={styles.cardCoverWrap}>
        {patterned ? (
          <div className={styles.patternCover} data-cover-pattern={`p${pattern}`} aria-hidden="true">
            <span className={styles.coverBrand}>RE:DO</span>
            <span className={styles.coverBig} data-layout-ignore={
              'G3: cover title clamp' // i18n-keep: G3
            }>{title}</span>
          </div>
        ) : <CoverArt coverVideoId={folder.coverVideoId} coverVideoIds={folder.coverVideoIds} label={title} />}
      </div>
      <div className={styles.cardTitleBand}>
        <span className={styles.cardTitleText}
          data-layout-ignore={
            'G3: 카드 제목 말줄임' // i18n-keep: G3 레이아웃 무시 속성(D5-3)
          }
        >
          {title}
        </span>
      </div>
      <div className={styles.cardMetaArea}>
        <p className={styles.cardSubtitle}
          data-layout-ignore={
            'G3: 카드 부제 두 줄 말줄임' // i18n-keep: G3 레이아웃 무시 속성(D5-3)
          }
        >
          {sub || '\u00A0'}
        </p>
        {match && match.matchedTrackCount > 0 && match.firstMatchedTrackTitle && (
          <span className={styles.matchTag} data-match-tag>
            {match.matchedTrackCount === 1
              ? t('community.searchMatchSingle', { title: match.firstMatchedTrackTitle })
              : t('community.searchMatchMulti', { title: match.firstMatchedTrackTitle, n: match.matchedTrackCount - 1 })}
          </span>
        )}
        {(appearance === 'home' || folder.owner) && <div className={styles.cardFooter}>
          {isCreator ? (
            <span className={styles.creatorBadge}
              data-layout-ignore={
                'G3: 배지 말줄임' // i18n-keep: G3 레이아웃 무시 속성(D5-3)
              }
            >
              {badgeText}
            </span>
          ) : (
            <span className={styles.segBadge}>{folder.owner?.publicName || ''}</span>
          )}
        </div>}
      </div>
    </button>
  );
  if (!onQuickAdd) return card;
  return <QuickAddShell title={title} onQuickAdd={fire} appearance={appearance}>{card}</QuickAddShell>;
}

export interface SongCardProps {
  item: PublicFolderItemDto;
  appearance?: 'feed' | 'home';
  rowKey: string;
  folderId?: string;
  /** CV-4: 빠른 추가 출처(기본 이달의 곡) */
  sourceKind?: TopPickDto['sourceKind'];
  /** CV-4: 있으면 표지 왼쪽 위 순위 숫자 + data-rank */
  rank?: number;
  /** CV-4: 있으면 구간 배지 대신 'N명 담음' */
  pickCount?: number;
  onQuickAdd?: (target: QuickAddTarget) => void;
}

export function SongCard({ item, rowKey, folderId, sourceKind = 'monthly_pick', rank, pickCount, onQuickAdd, appearance = 'feed' }: SongCardProps) {
  const title = item.title || item.videoId;
  const sub = item.artist || '';
  const seg = segText(item.a, item.b, item.rate);
  const ranked = typeof rank === 'number';
  const fire = () => {
    if (folderId) onQuickAdd?.({ kind: 'song', item, sourceKind, folderId });
  };
  const press = useLongPress(fire);

  const card = (
    <a
      className={styles.songCard}
      href={itemPracticeHref(item)}
      data-card-appearance={appearance}
      data-video-id={item.videoId}
      data-align-group={`railCards-${rowKey}:top`}
      {...(ranked ? { 'data-rank': rank } : null)}
      {...(onQuickAdd ? press : null)}
    >
      {ranked ? <span className="srOnly">{`${t('discover.rankLabel', { rank })} `}</span> : null}
      <div className={styles.cardCoverWrap}>
        <img className={styles.coverImg} src={thumb(item.videoId)} alt="" loading="lazy" />
        {ranked ? <span className={styles.rankNum} aria-hidden="true">{rank}</span> : null}
      </div>
      <div className={styles.cardTitleBand}>
        <span className={styles.cardTitleText}
          data-layout-ignore={
            'G3: 카드 제목 말줄임' // i18n-keep: G3 레이아웃 무시 속성(D5-3)
          }
        >
          {title}
        </span>
      </div>
      <div className={styles.cardMetaArea}>
        <p className={styles.cardSubtitle}
          data-layout-ignore={
            'G3: 카드 부제 두 줄 말줄임' // i18n-keep: G3 레이아웃 무시 속성(D5-3)
          }
        >
          {sub || '\u00A0'}
        </p>
        <div className={styles.cardFooter}>
          {typeof pickCount === 'number' ? (
            <span className={styles.pickCount} data-pick-count>
              {t('discover.pickCount', { count: pickCount })}
            </span>
          ) : (
            <span className={styles.segBadge}
              data-layout-ignore={
                'G3: 구간 말줄임' // i18n-keep: G3 레이아웃 무시 속성(D5-3)
              }
            >
              {seg}
            </span>
          )}
        </div>
      </div>
    </a>
  );
  if (!onQuickAdd) return card;
  return <QuickAddShell title={title} onQuickAdd={fire} appearance={appearance}>{card}</QuickAddShell>;
}

export function RailScroller({ title, children, alignCards = false }: {
  title: string; children: React.ReactNode; alignCards?: boolean;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [directions, setDirections] = useState({ prev: false, next: false });
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const measure = () => {
      const prev = el.scrollLeft > 2;
      const next = el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
      setDirections((old) => old.prev === prev && old.next === next ? old : { prev, next });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    el.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, [children]);

  function scroll(direction: number) {
    const el = rail.current;
    if (el) el.scrollBy({
      left: direction * Math.max(200, Math.floor(el.clientWidth * 0.8)),
      behavior: 'smooth',
    });
  }

  return (
    <div className={styles.railWrap} data-equal-cards={alignCards || undefined}>
      <div ref={rail} className={styles.railScroller} data-rail-scroll>{children}</div>
      <button type="button" className={styles.railArrow} data-rail-prev hidden={!directions.prev}
        aria-label={t('community.railPrevAria', { section: title })} onClick={() => scroll(-1)}>
        <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden="true">
          <path d="m11 4-5 5 5 5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      <button type="button" className={styles.railArrow} data-rail-next hidden={!directions.next}
        aria-label={t('community.railNextAria', { section: title })} onClick={() => scroll(1)}>
        <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden="true">
          <path d="m7 4 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
    </div>
  );
}

export interface FolderRowProps {
  rowKey: string;
  title: string;
  showAllToggle?: boolean;
  appearance?: 'feed' | 'home';
  folders?: PublicFolderDto[];
  songItems?: PublicFolderItemDto[];
  songFolderId?: string;
  subtitle?: string;
  onOpenFolder: (folderId: string) => void;
  footerAction?: React.ReactNode;
  /** CMR-3 D5: community 변형만 전달. 없으면 카드 DOM은 현행 그대로 */
  onQuickAdd?: (target: QuickAddTarget) => void;
  /** CV-4: 순위 카드(Top 5). 항목마다 출처 폴더·순위·담은 수를 쓴다 */
  rankedItems?: TopPickDto[];
  /** CV-4 §3.1: 있으면 제목 h3 자리에 tablist. 없으면 DOM은 현행 그대로 */
  tabs?: { key: string; label: string }[];
  activeTab?: string;
  onTabChange?: (key: string) => void;
}

export function FolderRow({
  rowKey,
  title,
  folders,
  songItems,
  songFolderId,
  subtitle,
  onOpenFolder,
  footerAction,
  showAllToggle = false,
  appearance = 'feed',
  onQuickAdd,
  rankedItems,
  tabs,
  activeTab,
  onTabChange,
}: FolderRowProps) {
  const [expanded, setExpanded] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const hasRanked = Array.isArray(rankedItems) && rankedItems.length > 0;
  const hasSongs = Array.isArray(songItems) && songItems.length > 0;
  const hasFolders = Array.isArray(folders) && folders.length > 0;
  if (!hasRanked && !hasSongs && !hasFolders) return null;

  const visibleSongs = hasSongs ? songItems.slice(0, 20) : [];
  const visibleFolders = hasFolders ? folders.slice(0, 20) : [];

  const cards = hasRanked
    ? rankedItems.map((pick) => (
        <SongCard key={`${pick.item.videoId}-${pick.rank}`} item={pick.item} rowKey={rowKey} appearance={appearance}
          folderId={pick.folderId} sourceKind={pick.sourceKind} rank={pick.rank} pickCount={pick.pickCount}
          onQuickAdd={onQuickAdd} />
      ))
    : hasSongs
    ? visibleSongs.map((item, idx) => (
        <SongCard key={`${item.videoId}-${idx}`} item={item} rowKey={rowKey} appearance={appearance} folderId={songFolderId} onQuickAdd={onQuickAdd} />
      ))
    : visibleFolders.map((folder) => (
        <FolderCard key={folder.id} folder={folder} rowKey={rowKey} appearance={appearance} onOpen={onOpenFolder} onQuickAdd={onQuickAdd} />
      ));

  const tabbed = Array.isArray(tabs) && tabs.length > 1;
  const panelId = `${rowKey}Panel`;
  const current = tabbed ? (tabs.find((tab) => tab.key === activeTab) ?? tabs[0]) : null;
  const railTitle = current ? current.label : title;

  // CV-4 §3.1: ←/→ roving tabindex(선택과 포커스를 함께 옮긴다)
  function onTabKey(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (!tabbed || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    const next = tabs[(idx + step + tabs.length) % tabs.length];
    onTabChange?.(next.key);
    tabRefs.current[next.key]?.focus();
  }

  const body = showAllToggle && expanded
    ? <div className={styles.cardGrid}>{cards}</div>
    : <RailScroller key={tabbed ? current!.key : undefined} title={railTitle}>{cards}</RailScroller>;

  return (
    <section className={styles.rowSection} data-row={rowKey} data-row-appearance={appearance}>
      <div className={styles.rowHead}>
        {tabbed ? (
          <div
            role="tablist"
            className={styles.rowTabs}
            aria-label={title}
            data-align-group={`rowHead-${rowKey}:center-y`}
          >
            {tabs.map((tab, idx) => {
              const selected = tab.key === current!.key;
              return (
                <button
                  key={tab.key}
                  ref={(el) => { tabRefs.current[tab.key] = el; }}
                  type="button"
                  role="tab"
                  id={`${tab.key}Tab`}
                  className={styles.rowTab}
                  aria-selected={selected}
                  aria-controls={panelId}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onTabChange?.(tab.key)}
                  onKeyDown={(e) => onTabKey(e, idx)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        ) : (
          <h3
            className={styles.rowTitle}
            data-align-group={`rowHead-${rowKey}:center-y`}
            data-layout-ignore="G3: 줄 제목 말줄임" // i18n-keep: G3 레이아웃 무시 속성(D5-3)
          >
            {title}
          </h3>
        )}
        {subtitle && <p className={styles.rowSubtitle}>{subtitle}</p>}
        {showAllToggle && <button
          type="button"
          className={styles.rowToggle}
          data-align-group={`rowHead-${rowKey}:center-y`}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? t('discover.collapse') : t('discover.showAll')}
        </button>}
      </div>
      {tabbed ? (
        <div role="tabpanel" id={panelId} aria-labelledby={`${current!.key}Tab`} className={styles.rowPanel}>{body}</div>
      ) : body}
      {footerAction ? <div className={styles.rowFooter}>{footerAction}</div> : null}
    </section>
  );
}

export interface LogCardProps {
  log: PracticeLogDto;
}

export function LogCard({ log }: LogCardProps) {
  const isCreator = Boolean(log.user?.isCreator);
  const badgeText = log.user?.creatorBadge || t('folder.creator');

  return (
    <article className={styles.logCard} data-user-id={log.user.id}>
      <div className={styles.logCardHead}>
        <div className={styles.logUserGroup}>
          <strong className={styles.logUserName}>{log.user.publicName}</strong>
          {isCreator ? (
            <span className={styles.creatorBadge}
              data-layout-ignore={
                'G3: 배지 말줄임' // i18n-keep: G3 레이아웃 무시 속성(D5-3)
              }
            >
              {badgeText}
            </span>
          ) : null}
        </div>
        <span className={styles.logStats}>
          {t('community.streak', { n: log.streakDays })} ·{' '}
          {t('community.week', { time: durationText(log.thisWeekSeconds) })}
        </span>
      </div>
      {Array.isArray(log.today) && log.today.length > 0 ? (
        <div className={styles.logTodayBlock}>
          <span className={styles.logTodayLabel}>{t('community.today')}</span>
          <ul className={styles.logSongList}>
            {log.today.map((s, idx) => (
              <li key={`${s.videoId}-${idx}`} className={styles.logSongItem}>
                <a className={styles.logSongLink} href={itemPracticeHref({ videoId: s.videoId })}>
                  {s.title || s.videoId}
                </a>
                {s.artist ? <span className={styles.logSongMeta}>· {s.artist}</span> : null}
                <span className={styles.logSongMeta}>({durationText(s.seconds)})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
