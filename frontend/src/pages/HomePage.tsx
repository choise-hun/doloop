// frontend/src/pages/HomePage.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getWeekView } from '../lib/weekView';
import { AppShell } from '../components/layout/AppShell';
import { SafeLink } from '../components/common/SafeLink';
import { NavIcon } from '../components/common/IconButton';
import { useHomeLoad } from './HomeLoad';
import { workspaceItems } from '../lib/noteWorkspace.mts';
import { loadPeaks } from '../lib/takeAudio';
import { cardAudio } from '../lib/cardAudio';
import { chordPcs, parseChord } from '../lib/chords/symbol.mts';
import type { SessionListResponse, SongDetailResponse } from '../lib/apiClient';
import { auth, useAuth } from '../lib/auth';
import { apiClient, CategoryDto, ProgressionDto, TakeDto } from '../lib/apiClient';
import { drive } from '../lib/drive';
import { safeAudioUrl, thumb } from '../lib/security';
import {
  buildPracticeResumeHref,
  computeWeeklyStreak,
  DEFAULT_ARCHIVE_PROGRESSIONS,
  DEFAULT_REFERENCE_PROGRESSIONS,
  formatRecentSongSegment,
  getLocalTodayStr,
} from '../lib/progressions';
import { chordLine, ORIGIN_LABEL, playHref, seedToDto } from '../components/progressions/model.mts';
import { pickRandom } from '../lib/chords/stats.mts';
import { CATEGORY_NAME_MAX, homeCategories, setOpenCategory } from '../lib/categories';
import { readRecentSongCache, writeRecentSongCache, type RecentSongCache } from '../lib/recentSongCache.mts';

import { t, getLang } from '../lib/i18n.mts';
import { communityEnabled } from '../lib/features';
import { PlaylistImportModal } from '../components/community/PlaylistImportModal';
import styles from './HomePage.module.css';

const PROG_SEEDS: ProgressionDto[] = [...DEFAULT_REFERENCE_PROGRESSIONS, ...DEFAULT_ARCHIVE_PROGRESSIONS].map(seedToDto);

// BANK — 분류 바로가기와 관리 팝업(서버 저장)
function CategoryShortcuts({ uid }: { uid: string | null }): React.ReactElement {
  const [list, setList] = useState<CategoryDto[]>([]);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const uidRef = useRef(uid);
  uidRef.current = uid;

  const reload = async (myUid: string) => {
    try {
      const next = await apiClient.categories.list();
      if (uidRef.current !== myUid) return;
      setList(next);
      setLoadState('ok');
    } catch {
      if (uidRef.current !== myUid) return;
      setLoadState('error');
    }
  };

  useEffect(() => {
    setList([]);
    setOpen(false);
    setErr('');
    if (!uid || !apiClient.isLoggedIn()) {
      setLoadState('idle');
      return;
    }
    setLoadState('loading');
    void reload(uid);
  }, [uid]);

  useEffect(() => {
    if (!open) {
      setEditId(null);
      setConfirmId(null);
      setErr('');
      return;
    }
    const handleDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const sorted = [...list].sort((a, b) => a.sortOrder - b.sortOrder);
  const shown = homeCategories(list);

  // 실패하면 문구를 보이고 서버 목록으로 되돌린다
  const run = async (job: () => Promise<void>) => {
    setErr('');
    try {
      await job();
    } catch (e: any) {
      setErr((e && e.message) || t('home.catSaveFailed'));
      if (uidRef.current) void reload(uidRef.current);
    }
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setErr(t('home.catNameRequired'));
      return;
    }
    void run(async () => {
      const created = await apiClient.categories.create(name);
      if (created) setList((prev) => [...prev, created]);
      setNewName('');
    });
  };

  const patchOne = (id: string, patch: { name?: string; onHome?: boolean }) => {
    setList((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    void run(async () => {
      const updated = await apiClient.categories.update(id, patch);
      if (updated) setList((prev) => prev.map((c) => (c.id === id ? updated : c)));
    });
  };

  const saveEdit = () => {
    if (!editId) return;
    const id = editId;
    const name = editName.trim();
    setEditId(null);
    const cur = list.find((c) => c.id === id);
    if (!name || !cur || cur.name === name) return;
    patchOne(id, { name });
  };

  const move = (idx: number, dir: -1 | 1) => {
    const to = idx + dir;
    if (to < 0 || to >= sorted.length) return;
    const next = [...sorted];
    [next[idx], next[to]] = [next[to], next[idx]];
    setList(next.map((c, i) => ({ ...c, sortOrder: i })));
    void run(async () => {
      setList(await apiClient.categories.reorder(next.map((c) => c.id)));
    });
  };

  const remove = (id: string) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setConfirmId(null);
    setList((prev) => prev.filter((c) => c.id !== id));
    void run(async () => {
      await apiClient.categories.remove(id);
    });
  };

  if (!uid) {
    return (
      <div className={styles.genreWrap}>
        <div className={styles.genreRow} id="categoryRow" aria-label={t('home.catAriaShortcut')}>
          <p className={`${styles.genreCell} ${styles.genreHint} ${styles.genreHintFull}`} id="categoryHint">
            {t('home.catLoginPrompt')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.genreWrap} ref={wrapRef}>
      <div className={styles.genreRow} id="categoryRow" aria-label={t('home.catAriaShortcut')}>
        {shown.map((c) => (
          <SafeLink
            key={c.id}
            href="practice.html"
            className={styles.genreCell}
            data-category={c.id}
            title={c.name}
            onClick={() => setOpenCategory(c.id)}
          >
            <span className={styles.genreName}>{c.name}</span>
            <small>{c.songCount}</small>
          </SafeLink>
        ))}
        {loadState === 'error' && <button type="button" onClick={() => {
          setLoadState('loading');
          void reload(uid);
        }}>{t('home.dcr.retry')}</button>}
        {loadState !== 'loading' && shown.length === 0 && (
          <p className={`${styles.genreCell} ${styles.genreHint}`} id="categoryHint">
            {loadState === 'error'
              ? t('home.catLoadFailed')
              : list.length === 0
                ? t('home.catCreatePrompt')
                : t('home.catShowPrompt')}
          </p>
        )}
        <button
          type="button"
          className={`${styles.genreCell} ${styles.genreAdd}`}
          id="categorySettingsBtn"
          aria-label={t('home.catAriaManage')}
          aria-expanded={open}
          aria-controls="categorySettings"
          onClick={() => setOpen((v) => !v)}
        >
          <NavIcon icon="settings" size={18}/>
        </button>
      </div>
      {open && (
        <div className={styles.genrePop} id="categorySettings" role="dialog" aria-label={t('home.catAriaManage')}>
          <p className={styles.genrePopTitle}>{t('home.catManageTitle')}</p>
          <form className={styles.genrePopAdd} onSubmit={add}>
            <input
              type="text"
              id="categoryNewName"
              className={styles.genrePopInput}
              value={newName}
              maxLength={CATEGORY_NAME_MAX}
              placeholder={t('home.catNewNamePh')}
              aria-label={t('home.catNewNamePh')}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button type="submit" className={styles.genrePopBtn} id="categoryAddBtn">
              {t('home.catBtnAdd')}
            </button>
          </form>
          {err && (
            <p className={styles.genrePopErr} role="alert" id="categoryError">
              {err}
            </p>
          )}
          {sorted.length === 0 ? (
            <p className={styles.genrePopEmpty}>{t('home.catEmpty')}</p>
          ) : (
            <ul className={styles.genrePopList}>
              {sorted.map((c, idx) => (
                <li key={c.id} data-category={c.id}>
                  {editId === c.id ? (
                    <input
                      type="text"
                      className={styles.genrePopInput}
                      value={editName}
                      maxLength={CATEGORY_NAME_MAX}
                      aria-label={t('home.catNameAria')}
                      autoFocus
                      onChange={(e) => setEditName(e.target.value)}
                      onBlur={saveEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          saveEdit();
                        } else if (e.key === 'Escape') {
                          // 팝업은 닫지 않고 이름 고치기만 취소
                          e.nativeEvent.stopImmediatePropagation();
                          e.stopPropagation();
                          setEditId(null);
                        }
                      }}
                    />
                  ) : (
                    <label className={styles.genrePopLabel} title={c.name}>
                      <input type="checkbox" checked={c.onHome} onChange={() => patchOne(c.id, { onHome: !c.onHome })} />
                      <span className={styles.genreName}>{c.name}</span>
            <small>{c.songCount}</small>
                    </label>
                  )}
                  <button
                    type="button"
                    className={styles.genreMove}
                    aria-label={t('home.catRenameAria', { name: c.name })}
                    onClick={() => {
                      setEditId(c.id);
                      setEditName(c.name);
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className={styles.genreMove}
                    aria-label={t('home.catMoveUpAria', { name: c.name })}
                    disabled={idx === 0}
                    onClick={() => move(idx, -1)}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    className={styles.genreMove}
                    aria-label={t('home.catMoveDownAria', { name: c.name })}
                    disabled={idx === sorted.length - 1}
                    onClick={() => move(idx, 1)}
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    className={`${styles.genreMove} ${confirmId === c.id ? styles.genreConfirm : ''}`}
                    aria-label={confirmId === c.id ? t('home.catDeleteConfirmAria', { name: c.name }) : t('home.catDeleteAria', { name: c.name })}
                    onClick={() => remove(c.id)}
                  >
                    {confirmId === c.id ? t('home.catBtnDelete') : '×'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** WP-2: 녹음 목록에서 recordedAt 최신 1개. 같은 시각이면 배열 앞쪽 것 */
function latestTake(takes: unknown): TakeDto | null {
  if (!Array.isArray(takes)) return null;
  let best: TakeDto | null = null;
  let bestAt = -Infinity;
  for (const tk of takes as TakeDto[]) {
    if (!tk || typeof tk.id !== 'string' || !tk.id) continue;
    const at = Date.parse(tk.recordedAt);
    const atNum = Number.isFinite(at) ? at : -Infinity;
    if (!best || atNum > bestAt) {
      best = tk;
      bestAt = atNum;
    }
  }
  return best;
}

/** 초 → m:ss */
function fmtClock(sec: number): string {
  const n = Math.max(0, Math.floor(Number(sec) || 0));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

type RecentTakeStatus = 'idle' | 'loading' | 'playing' | 'paused';

export function HomePage(): React.ReactElement {
  const authState = useAuth();
  if (!authState.restored) return <AppShell variant="home">{t('home.loading')}</AppShell>;
  return <Dashboard key={JSON.stringify([authState.user?.id, auth.getSessionGeneration()])} authState={authState}/>;
}

const STORY = 'What’s the story?';
const PLAYED = 'Let it happen';
const NOT_YET = 'Do you have the time?';

function Dashboard({ authState }: { authState: ReturnType<typeof useAuth> }) {
  const activeUid = authState.user?.id ?? null;
  const [weekView, selectWeekView] = useState(getWeekView);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      selectWeekView(getWeekView());
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  const [dayKey, setDayKey] = useState(localDayKey);
  const today = dayKey.slice(0, 10);
  useEffect(() => {
    const refresh = () => setDayKey(localDayKey());
    const now = new Date();
    const timer = window.setTimeout(refresh, new Date(now.getFullYear(), now.getMonth(), now.getDate()+1).getTime()-now.getTime()+10);
    const zoneCheck = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearTimeout(timer);
      clearInterval(zoneCheck);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [dayKey]);
  const [importModalUrl, setImportModalUrl] = useState<string | null>(null);
  const [catRefreshKey, setCatRefreshKey] = useState(0);

  const [localSongs] = useState(() => apiClient.listLocalSongs());
  const songList = useResource(activeUid, () => apiClient.songs.list());
  const songs = songList.data ?? [];
  const dailyKey = activeUid && activeUid + ':' + dayKey;
  const calendar = useResource<SessionListResponse>(dailyKey, () => readCalendar({today}));
  const notes = useResource(dailyKey, () => apiClient.notes.list(undefined, true));
  const docs = useResource(dailyKey, () => apiClient.noteWorkspace.listNoteDocs(undefined, undefined, true));
  const items = useMemo(() => workspaceItems(notes.data ?? [], docs.data ?? [], 'all', 'all'),
    [notes.data, docs.data]);
  const progressions = useResource(activeUid, () => apiClient.progressions.list());
  const feedEnabled = communityEnabled();
  const progSeeded = !activeUid || progressions.data?.length === 0;
  const progAll = progSeeded ? PROG_SEEDS : progressions.data ?? [];
  const [recentCache, setRecentCache] = useState(() => readRecentSongCache(activeUid));

  const generation = auth.getSessionGeneration();
  const [confirmed, setConfirmed] = useState<string | null>();
  const held = songs.find(song => song.id === confirmed);
  const start = shiftDate(today, 1 - CALENDAR_DAYS);
  // 기본 달력의 서버 정렬 순서만 사용한다. older는 연속일 전용이다.
  const candidate = useMemo(() => {
    if (!songList.data || !calendar.data) return undefined;
    const owned = new Set(songList.data.map(song => song.id));
    return calendar.data.sessions.find(row =>
      row.date >= start && row.date <= today && (row.seconds > 0 || row.loops > 0) && owned.has(row.songId));
  }, [songList.data, calendar.data, start, today]);
  const resumeId = !songList.data ? undefined : !songs.length ? null
    : calendar.data ? candidate?.songId ?? songs[0].id
    : held?.id ?? (calendar.error ? songs[0].id : undefined);
  const resumeSong = songs.find(song => song.id === resumeId);
  const detail = useResource<SongDetailResponse>(dailyKey && resumeId && dailyKey + ':' + resumeId, async () => {
    if (!resumeId) throw new Error(t('home.songsLoadFailed'));
    const data = await apiClient.songs.get(resumeId);
    if (data.song.id !== resumeId || !Array.isArray(data.sessions) || !Array.isArray(data.takes)) {
      throw new Error(t('home.songsLoadFailed'));
    }
    return data;
  });
  useEffect(() => {
    if (!activeUid || resumeId === undefined || auth.getUser()?.id !== activeUid ||
        auth.getSessionGeneration() !== generation) return;
    setRecentCache(null);
    setConfirmed(resumeId);
    if (resumeSong) {
      const {videoId, title, a, b, pos, rate, memo} = resumeSong;
      writeRecentSongCache(activeUid, {videoId, title, a, b, pos, rate, memo: (memo || '').trim()});
    } else if (readRecentSongCache(activeUid)) {
      writeRecentSongCache(activeUid, null);
    }
  }, [activeUid, generation, resumeId, resumeSong]);
  useEffect(() => { if (songList.error) setRecentCache(null); }, [songList.error]);
  const [progPickId, setProgPickId] = useState<string | null>(null);


  // WP-2: RECENT 곡의 최신 녹음(로그인 사용자만). 캐시에 저장하지 않는다(WP 명세 §3.1)
  // 자정 재조회 중 같은 곡의 재생만 유지한다. 계정 전환은 Dashboard를 다시 마운트한다.
  const [previousTake, setPreviousTake] = useState<{songId: string; take: TakeDto} | null>(null);
  const take = useMemo(() => latestTake(detail.data?.takes), [detail.data]);
  useEffect(() => {
    if (!detail.pending) setPreviousTake(resumeSong && take ? {songId:resumeSong.id, take} : null);
  }, [detail.pending, resumeSong, take]);
  const recentTake = detail.pending && previousTake?.songId === resumeSong?.id ? previousTake
    : resumeSong && take ? {songId:resumeSong.id, take} : null;

  // calendar는 이미 일별 합산된 값이다. 세션과 곡 목록을 다시 더하지 않는다.
  const totals = new Map((calendar.data?.calendar ?? []).map(d => [d.date, d.totalSeconds]));
  const dates = activeUid ? practicedDates(calendar.data) : localSongs.map(s => s.date || '');
  // 목록 오류와 빈 목록을 구분한다. 날짜 변경·재시도 중에는 이 Dashboard의 마지막 문구만 유지한다.
  const phrase = !activeUid
    ? !localSongs.length ? STORY : dates.includes(today) ? PLAYED : NOT_YET
    : songList.pending ? undefined
    : songList.data?.length === 0 ? STORY
    : calendar.pending ? undefined
    : calendar.error || (totals.get(today) ?? 0) > 0 ? PLAYED : NOT_YET;
  const [lastPhrase, setLastPhrase] = useState('');
  useEffect(() => {
    if (phrase) setLastPhrase(phrase);
  }, [phrase]);
  const load = useHomeLoad(authState, setImportModalUrl, phrase ?? lastPhrase);
  const recent = computeWeeklyStreak(dates.filter(d => d <= today), today);
  const known = Boolean(calendar.data || !activeUid);
  // 기본 응답은 84일치다. 첫날까지 이어지면 더 길 수 있어 앞 기간을 끊길 때까지 조회한다(DCR §4.1 H04).
  const reachesStart = Boolean(calendar.data) && recent.streakDays >= (totals.get(today) ? CALENDAR_DAYS : CALENDAR_DAYS - 1);
  const older = useResource(reachesStart && dayKey, live => olderPracticeRun(today, live));
  const streak = older.data ? computeWeeklyStreak([...dates.filter(d => d <= today), ...older.data], today) : recent;
  const exact = known && (!reachesStart || Boolean(older.data));

  const cached = confirmed === undefined && resumeId === undefined && !songList.error &&
    (!songList.data || songs.some(song => song.videoId === recentCache?.videoId)) ? recentCache : null;
  const recentSong: RecentSongCache | null = activeUid
    ? resumeSong ? {...resumeSong, memo:(resumeSong.memo || '').trim()} : cached
    : localSongs[0]
        ? {
            videoId: localSongs[0].videoId,
            title: t('home.recentLocalSongTitle', { videoId: localSongs[0].videoId }),
            a: localSongs[0].a,
            b: localSongs[0].b,
            pos: localSongs[0].pos,
            rate: localSongs[0].rate,
            memo: '',
          }
        : null;

  const practice = recentSong ? buildPracticeResumeHref(recentSong) : 'practice.html';
  const latest = detail.data?.sessions.find(row => row && (row.seconds > 0 || row.loops > 0));
  const progCurrent = progAll.find(p => p.id === progPickId) ?? progAll[0];
  const compact = songList.data?.length === 0 && notes.data?.length === 0 && docs.data?.length === 0;
  const item = items[0];
  const minutes = calendar.data ? Math.floor((totals.get(today) ?? 0) / 60) : '—';
  const days = exact ? streak.streakDays : '—';
  const digits = (String(minutes) + days).replace(/—/g, '').length;
  const english = getLang() === 'en';
  const labels = english ? ['Mo','Tu','We','Th','Fr','Sa','Su'] :
    [t('log.weekdayMon'), t('log.weekdayTue'), t('log.weekdayWed'), t('log.weekdayThu'),
      t('log.weekdayFri'), t('log.weekdaySat'), t('log.weekdaySun')];
  const practiced = labels.filter((_, i) => streak.days[i].practiced).join(', ');
  return (
    <AppShell variant="home" activeNav="home">
      <h1 className="srOnly">HOME</h1>
      {load.form}
      {load.dialog}

      <div>
        {!compact && <>
          <section className={styles.summary} aria-label={t('home.ariaDashboard')}>
            <section className={styles.panel} id="recentSongCard" data-align-group="homeSummary:top,bottom@1000">
              <SafeLink href={practice} id="recentSongGo" className={styles.resume}>
                <div className={styles.heading}><h2>RECENT</h2>{t('home.linkResume')}</div>
                {recentSong ? <div id="recentSongBody" className={styles.song}>
                  <span id="recentSongThumbLink" className={styles.cover}>
                    <Cover recent key={recentSong.videoId} id="recentSongThumb" videoId={recentSong.videoId}/>
                  </span>
                  <div>
                    <strong id="recentSongTitle" className={styles.clip} title={recentSong.title}
                      data-layout-ignore="G3: 한 줄 곡 제목" // i18n-keep: G3
                    >{recentSong.title}</strong>
                    <span id="recentSongSegment">{formatRecentSongSegment(recentSong)}</span>
                    {recentSong.memo && <p className={styles.clip} id="recentSongMemo" title={recentSong.memo}
                      data-layout-ignore="G3: 한 줄 메모" // i18n-keep: G3
                    >{recentSong.memo}</p>}
                    <small>{latest ? '×' + latest.loops + ' · ' + practiceTime(latest, today) : '—'}</small>
                  </div>
                </div> : <p id="recentSongEmpty">{songList.error ? '—' :
                  activeUid && resumeId === undefined ? t('home.loading') : t('home.emptyRecentSong')}</p>}
              </SafeLink>
              {activeUid && recentTake && <Transport key={JSON.stringify([recentTake.songId, recentTake.take.id])}
                activeUid={activeUid} take={recentTake.take}/>}
              {detail.retry}
            </section>
            <SafeLink id="weeklyStreakCard" href="log.html" className={styles.panel} data-align-group="homeSummary:top,bottom@1000">
              <div className={styles.heading}><h2>WEEKLY</h2>{t('home.linkLog')}</div>
              <div className={styles.stats} data-small={digits >= 5}>
                <div>
                  <strong className={styles.weeklyNumber}>{minutes}</strong>
                  <span><small>{t('home.dcr.today')}</small>{t('home.dcr.minutes')}</span>
                </div>
                <div>
                  <strong className={styles.weeklyNumber} id="streakChallengeBar">{days}</strong>
                  <span><small>{t('home.dcr.streak')}</small>{t(days === 1 ? 'home.dayUnitOne' : 'home.dayUnit')}</span>
                </div>
              </div>
              <div className={weekView === 'bars' ? styles.weekBars : styles.week}
                id="streakDays" data-week-view={weekView} role="img" data-en={english}
                aria-label={t('home.weekAria', {days: known ? practiced || t('home.noPracticeDays') : '—'})}>
                {streak.days.map((d,i) => {
                  const seconds = totals.get(d.dateStr) ?? 0;
                  const count = !d.practiced ? 0 : seconds >= 2400 ? 3 : seconds >= 1200 ? 2 : 1;
                  return <span key={d.dateStr} data-date={d.dateStr} data-today={d.isToday ? '1' : undefined}
                    data-practiced={known ? Number(d.practiced) : undefined} data-count={known ? count : undefined}>
                    {weekView === 'bars' ? <><i aria-hidden="true"/><small>{labels[i]}</small></> : labels[i]}
                  </span>;
                })}
              </div>
            </SafeLink>
          </section>
          {calendar.retry}{older.retry}
        </>}
        <div className={compact ? styles.first : styles.lower}>
          {!compact && <section className={styles.panel}>
            <div className={styles.heading}><h2>{t('home.songsTitle')}</h2>
              <SafeLink href="log.html#songs">{t('home.linkSongLibrary')}</SafeLink></div>
            <ul id="songs" className={styles.rows}>
              {!activeUid ? <li>{t('home.playerLoginPrompt')} <SafeLink href="settings.html#account">{t('home.linkGoLogin')}</SafeLink></li>
                : songList.error ? <li>{songList.retry}</li> : resumeId === undefined ? <li>{t('home.loading')}</li>
                : !songs.length ? <li>{t('home.emptySongs')}</li>
                : songs.filter(s => s.id !== resumeId).slice(0,4).map(s => <li key={s.id}>
                  <SafeLink href={buildPracticeResumeHref(s)}>
                    <span className={styles.cover}><Cover key={s.videoId} videoId={s.videoId}/></span>
                    <span className={styles.clip} title={s.title}
                      data-layout-ignore="G3: 한 줄 곡 제목" // i18n-keep: G3
                    >{s.title}</span>
                    <small>{[s.status,s.rate && s.rate+'×',s.lastDate?.slice(5)].filter(Boolean).join(' · ')}</small>
                  </SafeLink>
                </li>)}
            </ul>
            <CategoryShortcuts key={catRefreshKey} uid={activeUid}/>
          </section>}
          <div className={styles.stack}>
            <section className={styles.panel} id="progressionPickerSection">
              <div className={styles.heading}><h2>{t('home.progTitle')}</h2>
                <SafeLink href="progressions.html">{t('home.linkAll')}</SafeLink></div>
              {progressions.pending ? t('home.loading') : progressions.error ? progressions.retry : progCurrent &&
                <div id="progRefBox">
                  <div className={styles.progHead}>
                    <strong id="progRefKey">{progCurrent.key || t('home.noKey')}</strong>
                    <span id="progRefTitle">{progCurrent.title || t('home.noTitle')} · {t('home.originPrefix')} {
                      progSeeded ? t('home.originBasic') : ORIGIN_LABEL[progCurrent.origin] || progCurrent.origin}</span>
                  </div>
                  <SafeLink href={playHref(progCurrent)} className={styles.chords} id="progRefChords">{chordLine(progCurrent)}</SafeLink>
                  <Pads key={progCurrent.id} chords={progCurrent.chords}/>
                  <div className={styles.progActs}>
                    <button type="button" className={styles.randBtn} id="btnRandRef" disabled={progAll.length < 2}
                      onClick={() => setProgPickId(pickRandom(progAll, progCurrent.id)?.id ?? null)}>
                      {t('home.btnPickRandom')}
                    </button>
                    <SafeLink href={playHref(progCurrent)} id="progRefPlay">{t('home.btnPlayProg')}</SafeLink>
                  </div>
                </div>}
            </section>
            {!compact && <section className={styles.panel} id="recentNoteCard">
              <div className={styles.heading}><h2>{t('home.noteTitle')}</h2>
                <SafeLink href="notes.html">{t('home.linkAll')}</SafeLink></div>
              {notes.retry}{docs.retry}
              {(notes.pending || docs.pending) && t('home.loading')}
              {item ? <ul id="recentNoteBody" className={styles.rows}><li>
                {item.type === 'doc'
                  ? <SafeLink id="recentNoteLink" href={'note.html?doc='+encodeURIComponent(item.doc.id)}>
                    <strong id="recentNoteTitle">{item.doc.title || t('home.noTitle')}</strong>
                  </SafeLink>
                  : <SafeLink id="recentNoteLink" href={'note.html?id='+encodeURIComponent(item.note.id)}>
                    <span id="recentNoteThumbLink" className={styles.cover}><Cover key={item.note.videoId} videoId={item.note.videoId}/></span>
                    <span><strong id="recentNoteTitle">{item.note.title || t('home.noTitle')}</strong>
                      <small id="recentNoteHeadline">{item.note.headline || item.note.channel || t('home.defaultNoteHeadline')}</small></span>
                  </SafeLink>}
              </li></ul> : notes.data && docs.data && <p id="recentNoteEmpty">{t('home.emptyRecentNote')}</p>}
            </section>}
          </div>
        </div>
        {feedEnabled && <SafeLink href="community.html" className={styles.communityBanner} id="homeCommunityBanner">
          <div><h2 id="homeCommunityTitle">{t('home.communityTitle')}</h2>
            <p>{t('home.communityDescription')}</p></div>
          <strong>FEED <span aria-hidden="true">→</span></strong>
        </SafeLink>}
      </div>
      <PlaylistImportModal
        url={importModalUrl}
        me={authState.me}
        onClose={() => setImportModalUrl(null)}
        onImported={() => setCatRefreshKey((k) => k + 1)}
        onOnlyThis={(vid, restore) => {
          // WF-1: 모달이 계정 곡을 새로 만들었으면 이 기기의 구간·배속·위치를 연습 화면 주소로 넘긴다
          const q = new URLSearchParams({ v: vid });
          if (restore) {
            if (restore.a != null) q.set('a', String(restore.a));
            if (restore.b != null) q.set('b', String(restore.b));
            q.set('r', String(restore.rate));
            if (restore.t != null) q.set('t', String(restore.t));
          }
          window.location.href = 'practice.html?' + q.toString();
        }}
      />

    </AppShell>
  );
}

export default HomePage;

/** GET /api/v1/sessions 기본 기간(SessionService.DEFAULT_CALENDAR_DAYS)과 양끝 포함 최대 기간(MAX_RANGE_DAYS + 1) */
const CALENDAR_DAYS = 84;
const SESSION_RANGE_DAYS = 366;

async function readCalendar(range: {today: string; from?: string; to?: string}): Promise<SessionListResponse> {
  const data = await apiClient.sessions.list(range);
  if (!Array.isArray(data.calendar)) throw new Error(t('home.songsLoadFailed'));
  return data;
}

function practicedDates(response?: SessionListResponse): string[] {
  return (response?.calendar ?? []).filter(d => d.totalSeconds > 0).map(d => d.date);
}

function localDayKey() {
  return getLocalTodayStr() + ':' + Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function practiceTime(row: SongDetailResponse['sessions'][number], today: string) {
  if (!row.lastPracticedAt) return row.date;
  const at = new Date(row.lastPracticedAt);
  if (!Number.isFinite(at.getTime())) return row.date;
  const date = getLocalTodayStr(at);
  const day = date === today ? t('home.dcr.today')
    : date === shiftDate(today, -1) ? t('home.dcr.yesterday') : date.slice(5).replace('-', '.');
  return day + ' ' + at.toTimeString().slice(0, 5);
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
}

/** 기본 기간 바로 앞날부터 거슬러 올라가며 이어진 연습일. 한 구간이라도 실패하면 전체가 실패한다 */
async function olderPracticeRun(today: string, live: () => boolean): Promise<string[]> {
  const run: string[] = [];
  let to = shiftDate(today, -CALENDAR_DAYS);
  while (live()) {
    const from = shiftDate(to, 1 - SESSION_RANGE_DAYS);
    const practiced = new Set(practicedDates(await readCalendar({ from, to, today })));
    for (let day = to; day >= from; day = shiftDate(day, -1)) {
      if (!practiced.has(day)) return run;
      run.push(day);
    }
    to = shiftDate(from, -1);
  }
  return run;
}

// Each resource has its own retry boundary. Dashboard remounts on auth generation changes.
function useResource<T>(key: string | false | null | undefined, read: (live: () => boolean) => Promise<T>) {
  // A → B → A에서도 첫 요청의 상태가 다시 일치하지 않게 한다.
  const [request, setRequest] = useState({key, version: 0});
  const reload = () => setRequest({key, version: request.version + 1});
  if (request.key !== key) reload();
  const {version} = request;
  const [result, setResult] = useState<{ key: string; version: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!key) return;
    let current = true;
    read(() => current).then(data => {
      if (current) setResult({ key, version, data });
    }, err => {
      if (current) setResult({ key, version, error: err?.message || t('home.songsLoadFailed') });
    });
    return () => { current = false; };
  }, [key, version]);
  const state = result && result.key === key && result.version === version ? result : null;
  return {
    pending: Boolean(key && !state), data: state?.data, error: state?.error,
    retry: state?.error && <div role="status">{state.error} <button type="button" onClick={reload}>{t('home.dcr.retry')}</button></div>,
  };
}

function Pads({ chords }: Pick<ProgressionDto, 'chords'>) {
  const ctx = useRef<AudioContext>();
  useEffect(() => () => { void ctx.current?.close(); }, []);
  function preview(pitches: number[]) {
    const audio = (ctx.current ??= new AudioContext());
    void audio.resume();
    const now = audio.currentTime;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    gain.connect(audio.destination);
    for (const pitch of pitches) {
      const osc = audio.createOscillator();
      osc.frequency.value = 440 * 2 ** ((pitch - 9) / 12);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.81);
    }
  }
  return <div className={styles.pads}>{chords.map(({symbol}, i) => {
    const parsed = parseChord(symbol);
    return <button type="button" key={i} disabled={!parsed.ok}
      onClick={() => parsed.ok && preview(chordPcs(parsed))}>{symbol}</button>;
  })}</div>;
}

function Cover({videoId, id, recent}: {videoId:string; id?:string; recent?:boolean}): React.ReactElement {
  const [stage, setStage] = useState(recent ? 0 : 1);
  const src = thumb(videoId);
  if (!src || stage === 2) return <NavIcon icon="photoOff" size={16}/>;
  const fallback = () => setStage(stage + 1);
  return <img key={stage} id={id} src={stage ? src : src.replace('mqdefault.jpg','hq720.jpg')} alt=""
    onError={fallback} onLoad={e => { if (e.currentTarget.naturalWidth <= 120) fallback(); }}/>;
}

// Dashboard와 곡·녹음 key가 바뀌면 DOM과 상태를 함께 폐기한다.
function Transport({activeUid, take}: {activeUid:string; take:TakeDto}) {
  const generation = auth.getSessionGeneration();
  const ownsAudio = () => activeUid === auth.getUser()?.id && generation === auth.getSessionGeneration();
  const [takeStatus, setTakeStatus] = useState<RecentTakeStatus>('idle');
  const [takeTime, setTakeTime] = useState(0);
  const [takeMsg, setTakeMsg] = useState('');
  const takeAudioRef = useRef<HTMLAudioElement | null>(null);
  const takeSrcRef = useRef<{ url: string; blob: boolean } | null>(null);
  const takePlaySeqRef = useRef(0);

  const [peaks, setPeaks] = useState<number[] | null>(null);
  const peakRequest = useRef<AbortController>();
  const resetTakeSource = useCallback((audio: HTMLAudioElement | null) => {
    takePlaySeqRef.current++;
    peakRequest.current?.abort();
    setPeaks(null);
    const src = takeSrcRef.current;
    takeSrcRef.current = null;
    if (audio && src) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (src?.blob) URL.revokeObjectURL(src.url);
  }, []);

  React.useLayoutEffect(() => {
    const audio = takeAudioRef.current;
    return () => resetTakeSource(audio);
  }, [resetTakeSource]);
  const failRecentTake = (audio: HTMLAudioElement, message: string) => {
    resetTakeSource(audio);
    setTakeStatus('idle');
    setTakeTime(0);
    setTakeMsg(message);
  };

  const handleRecentTakePlay = async () => {
    const audio = takeAudioRef.current;
    if (!audio || !ownsAudio() || takeStatus === 'loading') return;
    if (takeSrcRef.current && takeStatus === 'playing') {
      audio.pause();
      setTakeStatus('paused');
      return;
    }
    cardAudio.stop();
    const mySeq = ++takePlaySeqRef.current;
    const isCurrent = () => takePlaySeqRef.current === mySeq && ownsAudio() && audio === takeAudioRef.current;
    if (!isCurrent()) return;
    setTakeMsg('');
    setTakeStatus('loading');
    try {
      if (!takeSrcRef.current) {
        let url = '';
        const blob = take.storage === 'drive';
        if (blob) {
          // 사용자 클릭 안에서 호출해 Drive 인증 팝업을 허용한다
          const objectUrl = await drive.fetchMediaObjectUrl(take.storageKey);
          if (!isCurrent()) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          url = safeAudioUrl(objectUrl);
          if (!url) URL.revokeObjectURL(objectUrl);
        } else {
          const r = await apiClient.takes.getUrl(take.id);
          if (!isCurrent()) return;
          url = r && r.url ? safeAudioUrl(r.url) : '';
        }
        if (!url) {
          failRecentTake(audio, t('record.urlIssueFailed'));
          return;
        }
        takeSrcRef.current = { url, blob };
        audio.setAttribute('src', url);
        const ctl = new AbortController();
        peakRequest.current = ctl;
        void loadPeaks(url, 48, ctl.signal).then(values => {
          if (!ctl.signal.aborted && ownsAudio() && peakRequest.current === ctl) setPeaks(values);
        });
      }
      await audio.play();
      if (!isCurrent()) return;
      setTakeStatus('playing');
    } catch (err: any) {
      if (!isCurrent()) return;
      failRecentTake(audio, (err && err.message) || t('record.playFailed'));
    }
  };

  const takeHasStarted = takeStatus === 'playing' || takeStatus === 'paused';
  const takeTotal = Math.max(0, Number(take.durationSec) || 0);
  const takeProgressPct = takeTotal > 0 ? Math.min(100, Math.max(0, (takeTime / takeTotal) * 100)) : 0;

  const current = (audio: HTMLAudioElement) => audio === takeAudioRef.current && ownsAudio() &&
    takeSrcRef.current !== null && audio.getAttribute('src') === takeSrcRef.current.url;
  return <>
    <div className={styles.transport}>
      <button
        type="button"
        id="recentTakePlay"
        className={styles.recentTakeBtn}
        aria-label={takeStatus === 'playing' ? t('home.recentTakePause') : t('home.recentTakePlay')}
        aria-busy={takeStatus === 'loading' ? 'true' : undefined}
        disabled={takeStatus === 'loading'}
        onClick={handleRecentTakePlay}
      >
        {takeStatus === 'playing' ? '❚❚' : '▶'}
      </button>
      <div className={styles.timeline}>
        {peaks && <svg className={styles.wave} viewBox="0 0 192 24" preserveAspectRatio="none" aria-hidden="true">
          {peaks.map((v,i) => <rect key={i} x={4*i} y={12-v*12} width="3" height={v*24}/>)}
        </svg>}
        {takeHasStarted && <progress id="recentTakeProgress" value={takeProgressPct} max={100}/>}
      </div>
      <span id="recentTakeTime">{takeHasStarted && fmtClock(takeTime) + ' / '}{fmtClock(takeTotal)}</span>
    </div>
    {takeMsg && <p id="recentTakeMsg" role="status">{takeMsg}</p>}
    <audio ref={takeAudioRef} preload="none" hidden
      onTimeUpdate={e => current(e.currentTarget) && setTakeTime(Math.max(0, Math.min(takeTotal, e.currentTarget.currentTime || 0)))}
      onPause={e => current(e.currentTarget) && setTakeStatus(s => s === 'playing' ? 'paused' : s)}
      onError={e => {
        if (e.currentTarget.error && current(e.currentTarget)) failRecentTake(e.currentTarget, t('record.playFailed'));
      }}
      onEnded={e => {
        if (!current(e.currentTarget)) return;
        e.currentTarget.currentTime = 0;
        setTakeStatus('idle');
        setTakeTime(0);
      }}/>
  </>;
}
