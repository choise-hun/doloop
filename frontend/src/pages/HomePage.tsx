// frontend/src/pages/HomePage.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { SafeLink } from '../components/common/SafeLink';
import { NavIcon } from '../components/common/IconButton';
import { useHomeLoad } from './HomeLoad';
import { localWeek, practiceCells, weeklyShares } from '../lib/homeMetrics.mts';
import { workspaceItems } from '../lib/noteWorkspace.mts';
import { loadPeaks } from '../lib/takeAudio';
import { cardAudio } from '../lib/cardAudio';
import { chordPcs, parseChord } from '../lib/chords/symbol.mts';
import type { EpisodeLogListResponse, SessionListResponse, SongDetailResponse } from '../lib/apiClient';
import { auth, useAuth } from '../lib/auth';
import { apiClient, CategoryDto, ProgressionDto, ProgressionScope, TakeDto } from '../lib/apiClient';
import { drive } from '../lib/drive';
import { raw, safeAudioUrl, safeUrl, thumb } from '../lib/security';
import {
  buildPracticeResumeHref,
  CHORD_MODES,
  computeWeeklyStreak,
  DEFAULT_ARCHIVE_PROGRESSIONS,
  DEFAULT_REFERENCE_PROGRESSIONS,
  formatRecentSongSegment,
  getLastChordTab,
  getLocalTodayStr,
} from '../lib/progressions';
import { chordLine, filterScope, KIND_LABEL, ORIGIN_LABEL, playHref, seedToDto } from '../components/progressions/model.mts';
import { pickRandom, tasteStats } from '../lib/chords/stats.mts';
import { CATEGORY_NAME_MAX, homeCategories, setOpenCategory } from '../lib/categories';
import { readRecentSongCache, writeRecentSongCache, type RecentSongCache } from '../lib/recentSongCache.mts';

import { t, type I18nKey } from '../lib/i18n.mts';
import { CurationRows } from '../components/community/CurationRows';
import { communityEnabled } from '../lib/features';
import { PlaylistImportModal } from '../components/community/PlaylistImportModal';
import styles from './HomePage.module.css';

// 홈 "취향 코드 진행 꺼내보기"(CH-6): 서버 진행 목록(없으면 기본 시드) + 범위 토글. 노트 화성 읽기·`편곡` 태그 규칙은 없앴다(설계 §8)
const PROG_SEEDS: ProgressionDto[] = [...DEFAULT_REFERENCE_PROGRESSIONS, ...DEFAULT_ARCHIVE_PROGRESSIONS].map(seedToDto);
const PROG_SCOPES: ReadonlyArray<readonly [ProgressionScope, I18nKey]> = [
  ['all', 'home.scopeAll'],
  ['reference', 'home.scopeReference'],
  ['analysis', 'home.scopeAnalysis'],
];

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

  // 2. 코드 연습실 마지막 탭
  const [lastTab] = useState<string>(() => getLastChordTab());

  // 3. 연습 곡, 주간 스트릭, 최근 노트, 코드 진행 상태
  const [localSongs] = useState(() => apiClient.listLocalSongs());
  const songList = useResource(activeUid, () => apiClient.songs.list());
  const songs = songList.data ?? [];
  const first = songs[0];
  const dailyKey = activeUid && activeUid + ':' + dayKey;
  const detail = useResource<SongDetailResponse>(dailyKey && first && dailyKey + ':' + first.id, () => apiClient.songs.get(first.id));
  const instrument = useResource(dailyKey, () => apiClient.instrumentPractice.summary(today));
  const calendar = useResource<SessionListResponse>(dailyKey, () => apiClient.sessions.list({ today }));
  const notes = useResource(dailyKey, () => apiClient.notes.list());
  const docs = useResource(dailyKey, () => apiClient.noteWorkspace.listNoteDocs());
  const items = useMemo(() => workspaceItems(notes.data ?? [], docs.data ?? [], 'all', 'all'),
    [notes.data, docs.data]);
  const progressions = useResource(activeUid, () => apiClient.progressions.list());
  const feedEnabled = communityEnabled();
  const feed = useResource<EpisodeLogListResponse>(feedEnabled && dailyKey, () => apiClient.community.episodeLogs('all', null));
  const posts = feed.data?.posts.slice(0, 3) ?? [];
  const progSeeded = !activeUid || progressions.data?.length === 0;
  const progAll = progSeeded ? PROG_SEEDS : progressions.data ?? [];
  const [recentCache] = useState(() => readRecentSongCache(activeUid));
  useEffect(() => {
    if (activeUid && songList.data) writeRecentSongCache(activeUid, first ? {
      videoId: first.videoId, title: first.title, a: first.a, b: first.b,
      pos: first.pos, rate: first.rate, memo: (first.memo || '').trim(),
    } : null);
  }, [activeUid, songList.data, first]);
  const [progScope, setProgScope] = useState<ProgressionScope>('all');
  const [progPickId, setProgPickId] = useState<string | null>(null);

  // WP-2: RECENT 곡의 최신 녹음(로그인 사용자만). 캐시에 저장하지 않는다(WP 명세 §3.1)
  // 자정 재조회 중 같은 곡의 재생만 유지한다. 계정 전환은 Dashboard를 다시 마운트한다.
  const [previousTake, setPreviousTake] = useState<{songId: string; take: TakeDto} | null>(null);
  const take = useMemo(() => latestTake(detail.data?.takes), [detail.data]);
  useEffect(() => {
    if (!detail.pending) setPreviousTake(first && take ? {songId:first.id, take} : null);
  }, [detail.pending, first, take]);
  const recentTake = detail.pending && previousTake?.songId === first?.id ? previousTake
    : first && take ? {songId:first.id, take} : null;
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

  // WP-2: uid·녹음이 바뀌거나 화면을 떠나면 재생을 멈추고 URL을 해제한다(frontend-state.md §3)
  const recentTakeId = recentTake ? recentTake.take.id : null;
  useEffect(() => {
    const audio = takeAudioRef.current;
    setTakeStatus('idle');
    setTakeTime(0);
    setTakeMsg('');
    return () => resetTakeSource(audio);
  }, [activeUid, recentTakeId, resetTakeSource]);

  const failRecentTake = (audio: HTMLAudioElement, message: string) => {
    resetTakeSource(audio);
    setTakeStatus('idle');
    setTakeTime(0);
    setTakeMsg(message);
  };

  const handleRecentTakePlay = async () => {
    const audio = takeAudioRef.current;
    const take = recentTake?.take;
    if (!audio || !take || takeStatus === 'loading') return;
    if (takeSrcRef.current && takeStatus === 'playing') {
      audio.pause();
      setTakeStatus('paused');
      return;
    }
    cardAudio.stop();
    const mySeq = ++takePlaySeqRef.current;
    const myUid = activeUid;
    const isCurrent = () => takePlaySeqRef.current === mySeq && myUid === (auth.getUser()?.id ?? null);
    if (!isCurrent()) return;
    setTakeMsg('');
    try {
      if (!takeSrcRef.current) {
        setTakeStatus('loading');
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
          if (!ctl.signal.aborted) setPeaks(values);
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
  const older = useResource(reachesStart && today, live => olderPracticeRun(today, live));
  const streak = older.data ? computeWeeklyStreak([...dates.filter(d => d <= today), ...older.data], today) : recent;
  const exact = known && (!reachesStart || Boolean(older.data));
  const cachedRecent = !songList.data && activeUid ? recentCache : null;
  const recentSong: RecentSongCache | null = activeUid
    ? songs[0]
      ? {
          videoId: songs[0].videoId,
          title: songs[0].title,
          a: songs[0].a,
          b: songs[0].b,
          pos: songs[0].pos,
          rate: songs[0].rate,
          memo: (songs[0].memo || '').trim(),
        }
      : cachedRecent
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

  // 노션 바로가기 링크 — 노션 연동은 동결·은닉(계획/앱_명세.md §5). 설정 고급 메뉴에 주소를 넣은 사용자에게만 보인다
  const nlPracticeUrl = safeUrl(raw.get('ulp:notion-practice'));
  const nlNotesUrl = safeUrl(raw.get('ulp:notion-notes'));
  const mainNotionUrl = nlPracticeUrl || nlNotesUrl;

  const progInScope = useMemo(() => filterScope(progAll, progScope), [progAll, progScope]);
  const progStats = useMemo(() => tasteStats(progInScope), [progInScope]);
  const progCurrent = progInScope.find((p) => p.id === progPickId) || progInScope[0] || null;
  const progScopeLabel = t(PROG_SCOPES.find(([s]) => s === progScope)?.[1] || 'home.scopeReference');
  const progTasteTop = progStats.patterns[0] || progStats.moves[0] || null;
  const progTasteKind = progStats.patterns[0] ? t('home.tasteFrequentPattern') : progStats.moves[0] ? t('home.tasteMostMove') : '';
  const progTasteHref = 'progressions.html?scope=' + progScope + '#progTaste';

  // WP-2: ▶는 로그인 사용자 RECENT 곡(songs[0])의 녹음이 있을 때만(D2)
  const showRecentTake = Boolean(activeUid && recentTake && songs[0] && songs[0].id === recentTake.songId);
  const takeHasStarted = takeStatus === 'playing' || takeStatus === 'paused';
  const takeTotal = Math.max(0, Number(recentTake?.take.durationSec) || 0);
  const takeProgressPct = takeTotal > 0 ? Math.min(100, Math.max(0, (takeTime / takeTotal) * 100)) : 0;

  const audioState = React.useSyncExternalStore(cardAudio.subscribe, cardAudio.getSnapshot);
  useEffect(() => () => cardAudio.stop(), []);
  function seek(delta: number) {
    const audio = takeAudioRef.current;
    if (!audio || !takeSrcRef.current) return;
    audio.currentTime = Math.max(0, Math.min(takeTotal, audio.duration || takeTotal, audio.currentTime + delta));
    setTakeTime(audio.currentTime);
  }
  const practice = recentSong ? buildPracticeResumeHref(recentSong) : 'practice.html';
  const modes = [...CHORD_MODES].sort(([a],[b]) => Number(b === lastTab) - Number(a === lastTab));
  const inWeek = useMemo(() => localWeek(today), [dayKey]);
  const seconds = calendar.data?.summary?.thisWeekSeconds;
  const noteCount = useMemo(() => notes.data && docs.data
    ? items.filter(item => inWeek(item.type === 'doc' ? item.doc.createdAt : item.note.createdAt)).length
    : null, [notes.data, docs.data, items, inWeek]);
  const shares = feed.data && activeUid ? weeklyShares(feed.data, activeUid, inWeek) : null;
  const unknown = t('home.dcr.week') + ' —';
  const practiceSeconds = instrument.data?.thisWeekSeconds;
  const minutes = (value?: number) => value == null ? unknown : value > 0 && value < 60
    ? t('home.dcr.weekUnderMinute') : t('home.dcr.weekMinutes', {count:Math.floor(value/60)});
  const channels = [
    ['PLAYER','practice.html','betterPlayerBtn', songList.data ? t('home.dcr.songs', {count:songs.length}) : '—',
      practiceCells(seconds ?? 0), minutes(seconds)],
    ['PRACTICE','chords.html','betterChordsBtn', modes[0]?.[0] === lastTab ? t(modes[0][1]) : '—',
      practiceCells(practiceSeconds ?? 0), minutes(practiceSeconds)],
    ['NOTES','notes.html','recentNoteCard',noteCount == null ? '—' : t('home.dcr.notes', {count:items.length}),
      Math.min(20, noteCount ?? 0), noteCount == null ? unknown : t('home.dcr.weekNotes', {count:noteCount})],
    ['FEED','community.html','feedChannel',shares?.value ?? '—', Math.min(20, shares?.count ?? 0),
      shares ? t('home.dcr.weekShares', {count:shares.value}) : unknown],
  ] as const;
  // SongService orders sessions by date and then update time, newest first.
  const latest = detail.data?.sessions?.find(row => row.seconds > 0 || row.loops > 0);
  const recording = feed.data?.posts.find(p => p.attachments?.length);
  const playing = recording && audioState.postId === recording.postId;
  return (
    <AppShell variant="home" activeNav="home">
      <h1 className="srOnly">HOME</h1>
      {load.form}
      {load.dialog}
      <section className={styles.summary} aria-label={t('home.ariaDashboard')}>
        <SafeLink id="weeklyStreakCard" href="log.html" className={styles.panel} data-align-group="homeSummary:top,bottom@1000">
          <h2>TODAY · {today.slice(5).replace('-', '.')} ›</h2>
          <div className={styles.stats}>
            <span>{t('home.dcr.today')}<br/><strong>{calendar.data ? Math.floor((totals.get(today) || 0)/60) : '—'}</strong>{t('home.dcr.minutes')}</span>
            <span>{t('home.dcr.streak')}<br/><strong>{exact ? streak.streakDays : '—'}</strong></span>
            <span>{t('home.dcr.week')}<br/><strong>{known ? streak.days.filter(d=>d.practiced).length : '—'}</strong>/7</span>
          </div>
          <div className={styles.week} id="streakDays">
            {streak.days.map(d => {
              const seconds = totals.get(d.dateStr) ?? 0;
              const count = !d.practiced ? 0 : seconds >= 2400 ? 3 : seconds >= 1200 ? 2 : 1;
              return <span key={d.dateStr} data-date={d.dateStr} data-today={d.isToday ? '1' : undefined}
                data-practiced={d.practiced ? '1' : '0'} data-count={count}>
                {[1,2,3].map(i => <i key={i} data-lit={count >= i} data-now={d.isToday && count === i}/>)}
                {d.dowLabel}
              </span>;
            })}
          </div>
          <span id="streakChallengeBar">
            {exact && <span className={styles.dots} aria-hidden="true">
              {[1,2,3].map(i => <i key={i} data-on={i <= streak.cycleStep}/>)}
            </span>}
            {exact ? streak.challengeText : '—'}
          </span>
        </SafeLink>
        <div className={styles.panel} id="recentSongCard" data-align-group="homeSummary:top,bottom@1000">
          <SafeLink href={practice} id="recentSongGo" className={styles.resume}>
            <h2>RESUME ›</h2>
            {recentSong ? <div id="recentSongBody" className={styles.song}>
              <span id="recentSongThumbLink" className={styles.cover}>
                <Cover key={recentSong.videoId} id="recentSongThumb" videoId={recentSong.videoId}/>
              </span>
              <div>
                <strong id="recentSongTitle" className={styles.clip}
                  data-layout-ignore="G3: 한 줄 곡 제목" // i18n-keep: G3 레이아웃 무시 속성(DCR-1)
                >{recentSong.title}</strong>
                <small id="recentSongSegment">{formatRecentSongSegment(recentSong)}</small>
                {recentSong.memo && <p className={styles.clip} id="recentSongMemo" title={recentSong.memo}
                  data-layout-ignore="G3: 한 줄 메모" // i18n-keep: G3 레이아웃 무시 속성(DCR-1)
                >{recentSong.memo}</p>}
              </div>
              <b>{latest && '×' + latest.loops}</b>
            </div> : <p id="recentSongEmpty">{songList.pending ? t('home.loading') : songList.error ? '—' : t('home.emptyRecentSong')}</p>}
            {showRecentTake && <div className={styles.timeline}>
              {peaks && <svg className={styles.wave} viewBox="0 0 192 24" aria-hidden="true">
                {peaks.map((v,i) => <rect key={i} x={4*i} y={12-v*12} width="3" height={v*24}/>)}
              </svg>}
              <progress id={takeHasStarted ? 'recentTakeProgress' : undefined} value={takeProgressPct} max={100}/>
              <span id="recentTakeTime">{takeHasStarted && fmtClock(takeTime) + ' / '}{fmtClock(takeTotal)}</span>
            </div>}
          </SafeLink>
          {showRecentTake && <div className={styles.transport}>
            <button type="button" disabled={!takeHasStarted} onClick={() => seek(-5)}>−5</button>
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
            <button type="button" disabled={!takeHasStarted} onClick={() => seek(5)}>+5</button>
          </div>}
          {takeMsg && <p id="recentTakeMsg" role="status">{takeMsg}</p>}
          {recentSong && <small>{latest ? practiceTime(latest, today) : '—'} · {t('home.dcr.takes')} {detail.data?.takes.length ?? '—'}</small>}
          {detail.retry}
          <audio
            ref={takeAudioRef}
            preload="none"
            hidden
            onTimeUpdate={(e) => setTakeTime(Math.max(0, Math.min(takeTotal, e.currentTarget.currentTime || 0)))}
            onPause={() => setTakeStatus((s) => (s === 'playing' ? 'paused' : s))}
            onError={(e) => {
              const audio = e.currentTarget;
              if (audio.error && takeSrcRef.current && activeUid === (auth.getUser()?.id ?? null)) {
                failRecentTake(audio, t('record.playFailed'));
              }
            }}
            onEnded={() => {
              setTakeStatus('idle');
              setTakeTime(0);
            }}
          />

        </div>
      </section>
      {calendar.retry}
      {older.retry}
      <h2 className={styles.channelsTitle}>CHANNELS</h2>
      <section className={styles.channels} id="betterFrame">
        {channels.map(([label,href,id,value,cells,description]) => label === 'FEED' && !feedEnabled ? null :
          <div key={id} className={styles.panel} data-align-group="homeChannels:top@1000">
            <SafeLink id={id} href={href} className={styles.channel}>
              <h2>{label} ›</h2>
              <strong>{value}</strong>
              <span className={styles.meter} aria-hidden="true">{Array.from({length:20},(_,i)=><i key={i} data-lit={i < cells}/>)}</span>
              <small>{description}</small>
            </SafeLink>
            {label === 'PLAYER' && <>
              <ul id="songs" className={styles.rows}>
                {!activeUid ? <li>{t('home.playerLoginPrompt')} <SafeLink href="settings.html#account">{t('home.linkGoLogin')}</SafeLink></li>
                  : songList.pending ? <li>{t('home.loading')}</li> : songList.error ? <li>{songList.retry}</li>
                  : !songs.length ? <li>{t('home.emptySongs')}</li>
                  : songs.slice(0,3).map(s=><li key={s.id}><SafeLink href={buildPracticeResumeHref(s)}>
                    <span className={styles.clip} title={s.title}
                      data-layout-ignore="G3: 한 줄 곡 제목" // i18n-keep: G3 레이아웃 무시 속성(DCR-1)
                    >{s.title}</span><small>{[s.status,s.rate && s.rate+'×',s.lastDate?.slice(5)].filter(Boolean).join(' · ')}</small>
                  </SafeLink></li>)}
              </ul>
              <SafeLink href="log.html#songs">{t('home.linkSongLibrary')}</SafeLink>
            </>}
            {label === 'PRACTICE' && <><ul id="modes" className={styles.rows}>
              {modes.slice(0,3).map(([key,name]) => <li key={key} className={key === lastTab ? 'cur' : undefined}><SafeLink href={'chords.html#' +encodeURIComponent(key)}>
                {t(name)}<small>{key === lastTab && t('home.tagContinue')}</small>
              </SafeLink></li>)}
            </ul>
              <details><summary>{t('home.titleChordModes')}</summary>
                <ul className={styles.rows}>{modes.slice(3).map(([key,name]) =>
                  <li key={key}><SafeLink href={'chords.html#'+encodeURIComponent(key)}>{t(name)}</SafeLink></li>)}</ul>
              </details>
            </>}
            {label === 'NOTES' && <>
              {notes.retry}{docs.retry}
              {items.length ? <ul id="recentNoteBody" className={styles.rows}>
                {items.slice(0,3).map((item,i) => item.type === 'doc'
                  ? <li key={item.key}><SafeLink href={'note.html?doc='+encodeURIComponent(item.doc.id)}>{item.doc.title}</SafeLink></li>
                  : <li key={item.key}>
                  <SafeLink id={!i ? 'recentNoteLink' : undefined} href={'note.html?id='+encodeURIComponent(item.note.id)}>
                    {!i && <span id="recentNoteThumbLink" className={styles.cover}>
                      <Cover key={item.note.videoId} videoId={item.note.videoId}/>
                    </span>}
                    <span className={styles.clip} title={item.note.title}
                      data-layout-ignore="G3: 한 줄 노트 제목" // i18n-keep: G3 레이아웃 무시 속성(DCR-1)
                    id={!i ? 'recentNoteTitle' : undefined}>{item.note.title || t('home.noTitle')}</span>
                    <small className={styles.clip} title={item.note.headline || item.note.channel}
                      data-layout-ignore="G3: 한 줄 노트 요약" // i18n-keep: G3 레이아웃 무시 속성(DCR-1)
                    id={!i ? 'recentNoteHeadline' : undefined}>{item.note.headline || item.note.channel || t('home.defaultNoteHeadline')}</small>
                  </SafeLink></li>)}
              </ul> : !notes.error && !docs.error && <div id="recentNoteEmpty">{notes.pending || docs.pending ? t('home.loading') :
                <SafeLink href="notes.html">{t('home.emptyRecentNote')} ›</SafeLink>}</div>}
            </>}
            {label === 'FEED' && <>{feed.retry}<ul className={styles.rows}>
              {posts.map(p=><li key={p.postId}><SafeLink href="community.html">
                <span className={styles.clip} title={p.youtubeTitle || p.title}
                  data-layout-ignore="G3: 한 줄 공개 기록 제목" // i18n-keep: G3 레이아웃 무시 속성(DCR-1)
                >{p.youtubeTitle || p.title || t('episode.defaultTitle')}</span>
                <small>{p.date?.slice(5)}</small>
              </SafeLink></li>)}
            </ul></>}
          </div>)}
      </section>
      <section className={styles.tools} id="vaultFrame">
        <div className={styles.panel} id="progressionPickerSection" data-align-group="homeTools:top@1000">
          <SafeLink href="progressions.html"><h2>CUE · {t('home.titleTasteProgressions')} ›</h2></SafeLink>
          {progressions.pending ? t('home.loading') : progressions.error ? progressions.retry : <>
            <div className={styles.progScopeRow} id="progScope" role="group" aria-label={t('home.ariaProgScope')}>
              {PROG_SCOPES.map(([s, labelKey]) => (
                <button
                  key={s}
                  type="button"
                  className={`${styles.progScopeBtn} ${progScope === s ? styles.progScopeBtnOn : ''}`}
                  aria-pressed={progScope === s}
                  data-scope={s}
                  onClick={() => {
                    setProgScope(s);
                    setProgPickId(null);
                  }}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
            <div className={styles.progGrid}>
              <div className={styles.progCard} id="progArchBox">
                <div className={styles.progHead}>
                  <span className={styles.progBadge}>{t('home.badgeTaste')}</span>
                  <span className={styles.progKey} id="progArchKey">
                    {t('home.progCount', { count: progStats.total })}
                  </span>
                </div>
                <SafeLink href={progTasteHref} className={styles.progChordsLink} id="progArchChords">
                  {progTasteTop ? progTasteTop.label : t('home.noOverlapProg')}
                </SafeLink>
                <p className={styles.progSub} id="progArchTitle">
                  {progTasteTop ? t('home.tasteSummaryCount', { kind: progTasteKind, count: progTasteTop.count }) : t('home.tasteSummaryEmpty')}
                  <span className={styles.progSource}>
                    {t('home.topKeyPrefix')} {progStats.keys[0] ? progStats.keys[0].label : '—'}
                  </span>
                </p>
                <div className={styles.progActs}>
                  <SafeLink href={progTasteHref} className={styles.randBtn} id="progTasteLink">
                    {t('home.btnViewTasteStats')}
                  </SafeLink>
                </div>
              </div>
              <div className={styles.progCard} id="progRefBox">
                <div className={styles.progHead}>
                  <span className={styles.progBadge}>{progCurrent ? KIND_LABEL[progCurrent.kind] : progScopeLabel}</span>
                  <span className={styles.progKey} id="progRefKey">
                    {progCurrent ? progCurrent.key || t('home.noKey') : ''}
                  </span>
                </div>
                {progCurrent ? (
                  <>
                    <SafeLink href={playHref(progCurrent)} className={styles.progChordsLink} id="progRefChords">
                      {chordLine(progCurrent)}
                    </SafeLink>
                    <Pads key={progCurrent.id} chords={progCurrent.chords}/>
                      <p className={styles.progSub} id="progRefTitle">
                      {progCurrent.title || t('home.noTitle')}
                      <span className={styles.progSource}>
                        {t('home.originPrefix')} {progSeeded ? t('home.originBasic') : ORIGIN_LABEL[progCurrent.origin] || progCurrent.origin}
                      </span>
                    </p>
                    <div className={styles.progActs}>
                      <button
                        type="button"
                        className={styles.randBtn}
                        id="btnRandRef"
                        disabled={progInScope.length < 2}
                        onClick={() => {
                          const next = pickRandom(progInScope, progCurrent.id);
                          setProgPickId(next ? next.id : null);
                        }}
                      >
                        {t('home.btnPickRandom')}
                      </button>
                      <SafeLink href={playHref(progCurrent)} className={styles.randBtn} id="progRefPlay">
                        {t('home.btnPlayProg')}
                      </SafeLink>
                    </div>
                  </>
                ) : (
                  <>
                    <p className={styles.progSub} id="progRefTitle">
                      {t('home.emptyScopeProg', { scope: progScopeLabel })}
                    </p>
                    <div className={styles.progActs}>
                      <SafeLink href="progressions.html" className={styles.randBtn} id="btnRandRef">
                        {t('home.btnGoAddProg')}
                      </SafeLink>
                    </div>
                  </>
                )}
              </div>

            </div>

          </>}
        </div>
        <div className={styles.panel} data-align-group="homeTools:top@1000">
          <h2>BANK · {t('home.catAriaShortcut')}</h2>
          <CategoryShortcuts key={catRefreshKey} uid={activeUid}/>
        </div>
        {feedEnabled && <div className={styles.panel} data-align-group="homeTools:top@1000">
          <SafeLink href="community.html"><h2>ON AIR ›</h2></SafeLink>
          {recording ? <>
            <SafeLink href="community.html"><strong>{recording.youtubeTitle || recording.title || t('episode.defaultTitle')}</strong>
              <p>{recording.owner?.publicName} · {recording.date}</p></SafeLink>
            <button type="button" className={styles.recentTakeBtn} disabled={playing && audioState.status === 'loading'}
              aria-label={playing && audioState.status === 'playing' ? t('home.recentTakePause') : t('home.recentTakePlay')}
              onClick={() => {
                if (takeStatus === 'loading') {
                  resetTakeSource(takeAudioRef.current);
                  setTakeStatus('idle');
                } else takeAudioRef.current?.pause();
                void cardAudio.toggle(recording.postId, recording.attachments![0].attachmentId);
              }}>{playing && audioState.status === 'playing' ? '❚❚' : '▶'}</button>
            {playing && audioState.error && <p role="status">{t('record.playFailed')}</p>}
          </> : feed.error ? feed.retry : <span>{feed.pending ? t('home.loading') : '—'}</span>}
        </div>}
      </section>
      <div className={styles.out} id="notionLinks">
        {[[mainNotionUrl,'NOTION','notionBig'],[nlPracticeUrl,t('home.footerPractice'),'nlPractice'],[nlNotesUrl,t('home.footerNotes'),'nlNotes']].map(([url,name,id],i)=>
          <SafeLink key={id} id={id} href={url || 'settings.html#links'} external={!!url}>OUT {i+1} · {name} ›</SafeLink>)}
      </div>
      {communityEnabled() ? <>
      <section
        className={`card ${styles.communityBanner}`}
        id="homeCommunityBanner"
        aria-labelledby="homeCommunityTitle"
      >
        <div className={styles.communityBannerContent} data-align-group="bannerText:left">
          <h2 className={styles.communityBannerTitle} id="homeCommunityTitle">
            {t('home.communityTitle')}
          </h2>
          <p className={styles.communityBannerDesc}>{t('home.communityDescription')}</p>
        </div>
        <SafeLink
          href="community.html"
          className={styles.communityBannerLink}
          id="homeCommunityLink"
          data-align-group="bannerText:left"
        >
          {t('home.communityLink')}
        </SafeLink>
      </section>

      <CurationRows variant="home" me={authState.me} />
      </> : null}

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
    const practiced = new Set(practicedDates(await apiClient.sessions.list({ from, to, today })));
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
  const [version, reload] = React.useReducer(n => n + 1, 0);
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

function Cover({ videoId, id }: { videoId: string; id?: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <NavIcon icon="photoOff" size={16}/> :
    <img id={id} src={thumb(videoId)} alt="" onError={() => setFailed(true)}/>;
}
