// frontend/src/pages/HomePage.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { SafeLink } from '../components/common/SafeLink';
import { BrandLogo } from '../components/common/BrandLogo';
import { auth, useAuth } from '../lib/auth';
import { apiClient, CategoryDto, LocalSongRecord, NoteSummaryDto, ProgressionDto, ProgressionScope, SongDto, TakeDto } from '../lib/apiClient';
import { drive } from '../lib/drive';
import { raw, safeAudioUrl, safeUrl, thumb, videoIdFrom } from '../lib/security';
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
import { peekStoredUid, readRecentSongCache, writeRecentSongCache, type RecentSongCache } from '../lib/recentSongCache.mts';
import { playlistUrlFrom } from '../lib/community.mts';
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

// 최근 곡 위젯 아래 분류 바로가기 `ㅁ ㅁ ㅁ +`. +는 분류 추가·이름·삭제·홈 표시·순서 팝업 (서버 저장)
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
        <div className={styles.genreRow} id="categoryRow" aria-label={t('home.catAriaShortcut')} data-align-group="strip:bottom@821">
          <p className={`${styles.genreCell} ${styles.genreHint} ${styles.genreHintFull}`} id="categoryHint">
            {t('home.catLoginPrompt')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.genreWrap} ref={wrapRef}>
      <div className={styles.genreRow} id="categoryRow" aria-label={t('home.catAriaShortcut')} data-align-group="strip:bottom@821">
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
          </SafeLink>
        ))}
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
          +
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
  const activeUid = authState.user?.id ?? null;

  // 1. 유튜브 링크 빠른 시작 상태
  const [goUrl, setGoUrl] = useState('');
  const goUrlRef = useRef<HTMLInputElement | null>(null);

  // csp_check.js처럼 el.value 대입 후 native input 이벤트만 보내는 경우에도 상태를 맞춘다
  useEffect(() => {
    const el = goUrlRef.current;
    if (!el) return;
    const handleNativeInput = (e: Event) => {
      const target = e.target as HTMLInputElement | null;
      if (target && typeof target.value === 'string') {
        setGoUrl(target.value);
      }
    };
    el.addEventListener('input', handleNativeInput);
    return () => el.removeEventListener('input', handleNativeInput);
  }, []);
  const pickedVideoId = videoIdFrom(goUrl);
  const pickedPlaylistUrl = playlistUrlFrom(goUrl);
  const hasInvalidUrl = Boolean(goUrl.trim() && !pickedVideoId && !pickedPlaylistUrl);
  const [importModalUrl, setImportModalUrl] = useState<string | null>(null);
  const [catRefreshKey, setCatRefreshKey] = useState(0);

  // 2. 코드 연습실 마지막 탭
  const [lastTab] = useState<string>(() => getLastChordTab());

  // 3. 연습 곡, 주간 스트릭, 최근 노트, 코드 진행 상태
  const [songs, setSongs] = useState<SongDto[]>([]);
  const [songsLoading, setSongsLoading] = useState<boolean>(false);
  const [songsError, setSongsError] = useState<string>('');
  const [songsReady, setSongsReady] = useState<boolean>(false); // 이번 uid의 서버 곡 목록이 성공으로 도착했는가
  // 세션 복원 전에도 같은 사용자의 마지막 최근 곡을 먼저 보여 준다(ulp:auth의 uid 기준, 다른 uid 값은 읽지 않음)
  const [recentCache, setRecentCache] = useState<{ uid: string; song: RecentSongCache } | null>(() => {
    const uid = peekStoredUid();
    const song = readRecentSongCache(uid);
    return uid && song ? { uid, song } : null;
  });
  const [activeDates, setActiveDates] = useState<string[]>([]);
  const [localSongs, setLocalSongs] = useState<LocalSongRecord[]>(() => apiClient.listLocalSongs());
  const [recentNote, setRecentNote] = useState<NoteSummaryDto | null>(null);
  const [progAll, setProgAll] = useState<ProgressionDto[]>(PROG_SEEDS);
  const [progSeeded, setProgSeeded] = useState<boolean>(true);
  const [progScope, setProgScope] = useState<ProgressionScope>('all');
  const [progPickId, setProgPickId] = useState<string | null>(null);

  // WP-2: RECENT 곡의 최신 녹음(로그인 사용자만). 캐시에 저장하지 않는다(WP 명세 §3.1)
  const [recentTake, setRecentTake] = useState<{ songId: string; take: TakeDto } | null>(null);
  const [takeStatus, setTakeStatus] = useState<RecentTakeStatus>('idle');
  const [takeTime, setTakeTime] = useState(0);
  const [takeMsg, setTakeMsg] = useState('');
  const takeAudioRef = useRef<HTMLAudioElement | null>(null);
  const takeSrcRef = useRef<{ url: string; blob: boolean } | null>(null);
  const takePlaySeqRef = useRef(0);

  const reqSeqRef = useRef(0);

  useEffect(() => {
    const mySeq = ++reqSeqRef.current;
    const myUid = activeUid;
    setRecentTake(null); // uid 변경·새 목록 요청이면 이전 녹음 ▶를 바로 지운다

    if (!myUid || !apiClient.isLoggedIn()) {
      const locals = apiClient.listLocalSongs();
      setLocalSongs(locals);
      setSongs([]);
      setSongsLoading(false);
      setSongsReady(false);
      setSongsError('');
      setActiveDates(locals.map((it) => it.date || '').filter(Boolean));
      setRecentNote(null);
      setProgAll(PROG_SEEDS);
      setProgSeeded(true);
      setProgPickId(null);
      return;
    }

    setSongsLoading(true);
    setSongsReady(false);
    setSongsError('');

    // 곡 목록 조회
    apiClient.songs
      .list(undefined, { includeTab: true })
      .then((list) => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        const safeList = Array.isArray(list) ? list : [];
        setSongs(safeList);
        setSongsLoading(false);
        setSongsReady(true);
        const first = safeList[0];
        const summary: RecentSongCache | null = first
          ? {
              ...(first.mediaType === 'tab'
                ? { mediaType: 'tab', songId: first.id, videoId: null }
                : { videoId: first.videoId }),
              title: first.title,
              a: first.a,
              b: first.b,
              pos: first.pos,
              rate: first.rate,
              memo: (first.memo || '').trim(),
            }
          : null;
        writeRecentSongCache(myUid, summary); // 성공 0곡이면 캐시도 지운다
        setRecentCache(summary ? { uid: myUid, song: summary } : null);
        if (!first || !first.id) return;
        // WP-2: 최근 곡 상세를 한 번 조회해 최신 녹음을 고른다. 실패는 조용히 null
        apiClient.songs
          .get(first.id)
          .then((detail) => {
            if (reqSeqRef.current !== mySeq || myUid !== (auth.getUser()?.id ?? null)) return;
            const take = latestTake(detail?.takes);
            setRecentTake(take ? { songId: first.id, take } : null);
          })
          .catch(() => {
            if (reqSeqRef.current !== mySeq || myUid !== (auth.getUser()?.id ?? null)) return;
            setRecentTake(null);
          });
      })
      .catch((err: any) => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        setSongs([]);
        setSongsLoading(false);
        setSongsError((err && err.message) || t('home.songsLoadFailed'));
      });

    // 세션 달력 조회 (주간 스트릭용)
    apiClient.sessions
      .list({ today: getLocalTodayStr() })
      .then((res) => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        const calDates = (res?.calendar || [])
          .filter((d) => d && d.totalSeconds > 0)
          .map((d) => d.date);
        const sessDates = (res?.sessions || [])
          .filter((s) => s && s.seconds > 0)
          .map((s) => s.date);
        setActiveDates([...calDates, ...sessDates]);
      })
      .catch(() => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        setActiveDates([]);
      });

    // 최근 학습 노트 조회
    apiClient.notes
      .list()
      .then((notes) => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        const safeNotes = Array.isArray(notes) ? notes : [];
        setRecentNote(safeNotes[0] || null);
      })
      .catch(() => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        setRecentNote(null);
      });

    // 코드 진행 목록 (취향 코드 진행). 하나도 없거나 실패하면 기본 시드
    apiClient.progressions
      .list()
      .then((list) => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        const mine = Array.isArray(list) ? list : [];
        setProgAll(mine.length > 0 ? mine : PROG_SEEDS);
        setProgSeeded(mine.length === 0);
        setProgPickId(null);
      })
      .catch(() => {
        if (reqSeqRef.current !== mySeq || activeUid !== myUid) return;
        setProgAll(PROG_SEEDS);
        setProgSeeded(true);
        setProgPickId(null);
      });
  }, [activeUid]);

  const resetTakeSource = useCallback((audio: HTMLAudioElement | null) => {
    takePlaySeqRef.current++;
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
    const take = recentTake ? recentTake.take : null;
    if (!audio || !take || takeStatus === 'loading') return;
    if (takeSrcRef.current && takeStatus === 'playing') {
      audio.pause();
      setTakeStatus('paused');
      return;
    }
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
      }
      await audio.play();
      if (!isCurrent()) return;
      setTakeStatus('playing');
    } catch (err: any) {
      if (!isCurrent()) return;
      failRecentTake(audio, (err && err.message) || t('record.playFailed'));
    }
  };

  // 주간 스트릭 계산 (로그인 시 세션 날짜 + 곡 lastDate 병합, 비로그인 시 로컬 날짜)
  const mergedDates = activeUid
    ? [...activeDates, ...songs.map((s) => s.lastDate || '').filter(Boolean)]
    : activeDates;
  const streak = computeWeeklyStreak(mergedDates);

  // 최근 연습 곡 결정
  // 캐시는 (1) 서버 목록이 아직 성공으로 오지 않았을 때(로딩·실패), (2) 세션 복원 전(activeUid=null)이면서 저장된 세션 uid와 같을 때만 쓴다.
  // 서버가 성공으로 0곡을 돌려주면(songsReady) 캐시를 버리고 빈 상태를 보인다.
  const cachedRecent: RecentSongCache | null = recentCache
    ? activeUid
      ? recentCache.uid === activeUid && !songsReady
        ? recentCache.song
        : null
      : recentCache.uid === peekStoredUid()
        ? recentCache.song
        : null
    : null;
  const recentSong: RecentSongCache | null = activeUid
    ? songs[0]
      ? {
          ...(songs[0].mediaType === 'tab'
            ? { mediaType: 'tab', songId: songs[0].id, videoId: null }
            : { videoId: songs[0].videoId }),
          title: songs[0].title,
          a: songs[0].a,
          b: songs[0].b,
          pos: songs[0].pos,
          rate: songs[0].rate,
          memo: (songs[0].memo || '').trim(),
        }
      : cachedRecent
    : cachedRecent
      ? cachedRecent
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
  const takeTotal = recentTake ? Number(recentTake.take.durationSec) || 0 : 0;
  const takeProgressPct = takeTotal > 0 ? Math.min(100, Math.max(0, (takeTime / takeTotal) * 100)) : 0;

  // 빈 상태에서만 CHORDS·PLAYER 목록 아랫선을 맞춘다(안내 칸이 높이를 채움) — 프론트_정렬규격.md §3
  const songsEmpty = !activeUid || songs.length === 0;

  const handleGoSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pickedVideoId) {
      window.location.href = 'practice.html?v=' + encodeURIComponent(pickedVideoId);
    } else if (pickedPlaylistUrl) {
      setImportModalUrl(pickedPlaylistUrl);
    }
  };

  return (
    <AppShell variant="home" activeNav="home">
      <div className={styles.hero}>
        <h1 className={`wordmark ${styles.wordmark}`}>
          <BrandLogo variant="wordmark" className={styles.wordmarkSvg} />
        </h1>
        <hr className={`home-rule ${styles.homeRule}`} />
        <p className={`tagline ${styles.tagline}`}>{t('home.tagline')}</p>

        <form className={`go ${styles.goForm}`} id="go" onSubmit={handleGoSubmit}>
          <input
            className={`inpField ${styles.goUrl}`}
            id="goUrl"
            ref={goUrlRef}
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder={t('home.phYoutubeUrl')}
            aria-label={t('home.ariaYoutubeUrl')}
            value={goUrl}
            onChange={(e) => setGoUrl(e.target.value)}
          />
          <div className={`go-pick ${styles.goPick}`} id="goPick" hidden={!pickedVideoId}>
            <img
              id="goThumb"
              className={styles.goThumb}
              src={pickedVideoId ? thumb(pickedVideoId) : undefined}
              alt=""
            />
            <div className={`acts ${styles.goActs}`}>
              <SafeLink
                className="pillBtn"
                id="goPlay"
                href={pickedVideoId ? 'practice.html?v=' + encodeURIComponent(pickedVideoId) : 'practice.html'}
              >
                {t('home.btnPracticeNow')}
              </SafeLink>
              <SafeLink
                className={`ghostBtn ${styles.goGhost}`}
                id="goNote"
                href={
                  pickedVideoId
                    ? 'notes.html?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + pickedVideoId)
                    : 'notes.html'
                }
              >
                {t('home.btnCreateNote')}
              </SafeLink>
            </div>
          </div>
          {pickedPlaylistUrl ? (
            <button
              type="button"
              className={`ghostBtn ${styles.goGhost}`}
              id="goImport"
              onClick={() => setImportModalUrl(pickedPlaylistUrl)}
            >
              {t('playlist.open')}
            </button>
          ) : null}
          <p className={`msg${hasInvalidUrl ? ' err' : ''}`} id="goMsg" role="status">
            {hasInvalidUrl ? t('home.errInvalidYoutubeUrl') : ''}
          </p>
        </form>
      </div>

      {/* 상단 연속성 위젯: WEEKLY(Mo~Su)·작심삼일 + RECENT */}
      <section className={styles.topWidgets} aria-label={t('home.ariaDashboard')}>
        <div className={`${styles.widgetCard} ${styles.toneFill1}`} id="weeklyStreakCard" data-align-group="top1:top,bottom@821">
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>WEEKLY</h2>
            <SafeLink href="log.html" className={styles.widgetLink}>
              {t('home.linkViewLog')}
            </SafeLink>
          </div>
          <div className={styles.streakGrid} id="streakDays">
            {streak.days.map((d) => (
              <div
                key={d.dateStr}
                className={`${styles.streakCell} ${d.practiced ? styles.streakCellDone : ''} ${
                  d.isToday ? styles.streakCellToday : ''
                }`}
                data-date={d.dateStr}
                data-practiced={d.practiced ? '1' : '0'}
                data-today={d.isToday ? '1' : undefined}
              >
                <span className={styles.dowText}>{d.dowLabel}</span>
                <span className={styles.dayNum}>{d.dayNumber}</span>
              </div>
            ))}
          </div>
          <SafeLink
            href="log.html"
            className={styles.streakBar}
            id="streakChallengeBar"
            data-align-group="strip:bottom@821"
          >
            <span id="streakChallengeText">{streak.challengeText}</span>
            <span className={styles.streakDots} aria-hidden="true">
              {[1, 2, 3].map((step) => (
                <i
                  key={step}
                  className={`${styles.streakDot} ${streak.cycleStep >= step ? styles.streakDotOn : ''}`}
                />
              ))}
            </span>
          </SafeLink>
        </div>

        <div className={`${styles.widgetCard} ${styles.toneFill2}`} id="recentSongCard" data-align-group="top1:top,bottom@821">
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>{t('home.titleRecentSong')}</h2>
            {recentSong && (
              <SafeLink
                href={buildPracticeResumeHref(recentSong)}
                className={styles.widgetLink}
                id="recentSongGo"
              >
                {t('home.shortcutLabel')}
              </SafeLink>
            )}
          </div>
          {recentSong ? (
            <div
              className={`${styles.recentBody} ${showRecentTake ? styles.recentBodyTake : ''}`}
              id="recentSongBody"
            >
              <SafeLink
                href={buildPracticeResumeHref(recentSong)}
                className={styles.cardThumbLink}
                id="recentSongThumbLink"
                aria-label={recentSong.title}
              >
                {recentSong.mediaType === "tab" ? <span id="recentSongThumb">TAB</span> : <img
                  id="recentSongThumb"
                  className={styles.recentThumb}
                  data-align-group="songBody:top"
                  src={thumb(recentSong.videoId)}
                  alt=""
                />}
              </SafeLink>
              <div className={styles.recentInfo} data-align-group="songBody:top; songText:left">
                <SafeLink
                  href={buildPracticeResumeHref(recentSong)}
                  className={`${styles.recentSongTitle} ${styles.cardTitleLink}`}
                  id="recentSongTitle"
                  data-layout-ignore="G3: 최근 곡 제목은 한 줄 말줄임(카드 높이 고정)" // i18n-keep: G3 레이아웃 무시 속성(D5-3)
                >
                  {recentSong.title}
                </SafeLink>
                <p className={styles.recentSegment} id="recentSongSegment" data-align-group="songText:left">
                  {formatRecentSongSegment(recentSong)}
                </p>
                {recentSong.memo && (
                  <p
                    className={styles.recentMemo}
                    id="recentSongMemo"
                    data-align-group="songText:left"
                    data-layout-ignore="G3: 최근 곡 메모는 한 줄 말줄임(카드 높이 고정)" // i18n-keep: G3 레이아웃 무시 속성(D5-3)
                    title={recentSong.memo}
                  >
                    {recentSong.memo}
                  </p>
                )}
                {showRecentTake && takeHasStarted && (
                  <div className={styles.recentTakeProgress} id="recentTakeProgress" aria-hidden="true">
                    <i data-pct={Math.round(takeProgressPct)} ref={(el) => { if (el) el.style.width = `${takeProgressPct}%`; }} />
                  </div>
                )}
                {showRecentTake && takeMsg && (
                  <p className={`msg err ${styles.recentTakeMsg}`} id="recentTakeMsg" role="status">
                    {takeMsg}
                  </p>
                )}
              </div>
              {showRecentTake && recentTake && (
                <div className={styles.recentTakeCol}>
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
                  <span className={styles.recentTakeTime} id="recentTakeTime">
                    {takeHasStarted
                      ? fmtClock(takeTime) + ' / ' + fmtClock(recentTake.take.durationSec)
                      : fmtClock(recentTake.take.durationSec)}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className={styles.recentBody} id="recentSongEmpty">
              <div className={styles.recentPlaceholder} data-align-group="songEmpty:top">
                NO SONG
              </div>
              <div className={styles.recentInfo} data-align-group="songEmpty:top">
                <p className={styles.emptyText}>
                  {t('home.emptyRecentSong')}
                </p>
              </div>
            </div>
          )}
          <audio
            ref={takeAudioRef}
            preload="none"
            hidden
            onTimeUpdate={(e) => setTakeTime(e.currentTarget.currentTime || 0)}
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
          <CategoryShortcuts key={catRefreshKey} uid={activeUid} />
        </div>
      </section>

      {/* 하단 메인 분할 대시보드: 좌측 BETTER (연습실) | 우측 VAULT (학습) */}
      <div className={`frames ${styles.splitFrames}`}>
        <section
          className={`frame ${styles.frame} ${styles.toneFill2}`}
          id="betterFrame"
          aria-labelledby="fBetter"
          data-align-group="frames:top,bottom@821"
        >
          <div className={`frame-head ${styles.frameHead}`}>
            <h2 id="fBetter">BETTER</h2>
            <span>{t('home.hubPractice')}</span>
          </div>

          <div className={styles.betterCols}>
            <div className={styles.subCol} data-align-group="chordsCol:center-x">
              <div className={styles.subColHead}>
                <h3 className={styles.subColTitle}>{t('home.titleChordModes')}</h3>
              </div>
              <ul
                className={`frame-list ${styles.frameList}`}
                id="modes"
                data-align-group={songsEmpty ? 'player:bottom@821' : undefined}
              >
                {CHORD_MODES.map(([id, nameKey], idx) => {
                  const isCur = id === lastTab;
                  return (
                    <li key={id} className={isCur ? `cur ${styles.curItem}` : undefined}>
                      <SafeLink href={`chords.html#${encodeURIComponent(id)}`}>
                        <span className={`t ${styles.itemTitle}`}>
                          {idx + 1} · {t(nameKey)}
                        </span>
                        <span className={`m ${styles.itemMeta}`}>{isCur ? t('home.tagContinue') : ''}</span>
                      </SafeLink>
                    </li>
                  );
                })}
              </ul>
              <div className={styles.subColAction}>
                <SafeLink
                  className={styles.sectionBtn}
                  id="betterChordsBtn"
                  href="chords.html"
                  data-align-group="btns:height,bottom@821; chordsCol:center-x; vaultBtm:bottom@821"
                >
                  {t('home.linkChordsHub')}
                </SafeLink>
              </div>
            </div>

            <div className={styles.subCol} data-align-group="playerCol:center-x">
              <div className={styles.subColHead}>
                <h3 className={styles.subColTitle}>{t('home.titlePlayerSongs')}</h3>
                <SafeLink href="log.html#songs" className={styles.widgetLink}>
                  {t('home.linkSongLibrary')}
                </SafeLink>
              </div>
              <ul
                className={`frame-list ${styles.frameList}`}
                id="songs"
                data-align-group={songsEmpty ? 'player:bottom@821' : undefined}
              >
                {!activeUid ? (
                  <li className={`note ${styles.noteItem}`}>
                    {t('home.playerLoginPrompt')}
                    <SafeLink href="settings.html#account">{t('home.linkGoLogin')}</SafeLink>
                  </li>
                ) : songsLoading ? (
                  <li className={`note ${styles.noteItem}`}>{t('home.loading')}</li>
                ) : songsError ? (
                  <li className={`note ${styles.noteItem}`}>{songsError}</li>
                ) : songs.length === 0 ? (
                  <li className={`note ${styles.noteItem}`}>
                    {t('home.emptySongs')}
                  </li>
                ) : (
                  songs.slice(0, 5).map((s) => {
                    const meta = [
                      s.status,
                      s.rate ? `${s.rate}×` : '',
                      s.lastDate ? s.lastDate.slice(5).replace('-', '/') : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={s.id}>
                        <SafeLink href={s.mediaType === 'tab' ? `practice.html?song=${encodeURIComponent(s.id)}` : `practice.html?v=${encodeURIComponent(s.videoId)}`}>
                          <span
                            className={`t ${styles.itemTitle}`}
                            data-layout-ignore="G3: 곡 목록 제목은 한 줄 말줄임(목록 줄 높이 고정)" // i18n-keep: G3 레이아웃 무시 속성(D5-3)
                          >
                            {s.title}
                          </span>
                          <span className={`m ${styles.itemMeta}`}>{meta}</span>
                        </SafeLink>
                      </li>
                    );
                  })
                )}
              </ul>
              <div className={styles.subColAction}>
                <SafeLink
                  className={styles.sectionBtn}
                  id="betterPlayerBtn"
                  href="practice.html"
                  data-align-group="btns:height,bottom@821; playerCol:center-x"
                >
                  {t('home.linkPlayerHub')}
                </SafeLink>
              </div>
            </div>
          </div>
        </section>

        <section
          className={`frame ${styles.frame} ${styles.toneFill2}`}
          id="vaultFrame"
          aria-labelledby="fVault"
          data-align-group="frames:top,bottom@821"
        >
          <div className={`frame-head ${styles.frameHead}`}>
            <h2 id="fVault">VAULT</h2>
            <span>{t('home.hubStudy')}</span>
          </div>

          <div className={styles.vaultSection} id="recentNoteCard">
            <div className={styles.subColHead}>
              <h3 className={styles.subColTitle}>{t('home.titleRecentStudy')}</h3>
              <SafeLink href="notes.html" className={styles.widgetLink}>
                {t('home.linkAllNotes')}
              </SafeLink>
            </div>
            {recentNote ? (
              <div className={styles.noteBox} id="recentNoteBody">
                <SafeLink
                  href={`note.html?id=${encodeURIComponent(recentNote.id)}`}
                  className={styles.cardThumbLink}
                  id="recentNoteThumbLink"
                  aria-label={recentNote.title || t('home.noTitle')}
                >
                  <img
                    className={styles.noteThumb}
                    data-align-group="noteBody:top"
                    src={thumb(recentNote.videoId)}
                    alt=""
                  />
                </SafeLink>
                <div className={styles.noteBoxBody} data-align-group="noteBody:top; noteText:left">
                  <SafeLink
                    href={`note.html?id=${encodeURIComponent(recentNote.id)}`}
                    className={`${styles.noteBoxTitle} ${styles.cardTitleLink}`}
                    id="recentNoteTitle"
                    data-layout-ignore="G3: 최근 노트 제목은 한 줄 말줄임(카드 높이 고정)" // i18n-keep: G3 레이아웃 무시 속성(D5-3)
                  >
                    {recentNote.title || t('home.noTitle')}
                  </SafeLink>
                  <p
                    className={styles.noteBoxSummary}
                    id="recentNoteHeadline"
                    data-layout-ignore="G3: 최근 노트 요약은 한 줄 말줄임(카드 높이 고정)" // i18n-keep: G3 레이아웃 무시 속성(D5-3)
                  >
                    {recentNote.headline || recentNote.channel || t('home.defaultNoteHeadline')}
                  </p>
                  <div className={`${styles.noteBoxFoot} ${styles.noteBoxFootEnd}`} data-align-group="noteAction:right">
                    <SafeLink
                      href={`note.html?id=${encodeURIComponent(recentNote.id)}`}
                      className={`${styles.widgetLink} ${styles.noteMoveLink}`}
                      id="recentNoteLink"
                      data-align-group="noteAction:right"
                    >
                      {t('home.btnConfirmNote')}
                    </SafeLink>
                  </div>
                </div>
              </div>
            ) : (
              <div className={styles.noteBox} id="recentNoteEmpty">
                <div className={styles.recentPlaceholder} data-align-group="noteEmpty:top">
                  NO NOTE
                </div>
                <div className={styles.noteBoxBody} data-align-group="noteEmpty:top; noteEmptyText:left">
                  <p className={`${styles.noteBoxSummary} ${styles.wrapText}`}>{t('home.emptyRecentNote')}</p>
                  <div className={styles.noteBoxFoot}>
                    <SafeLink href="notes.html" className={styles.widgetLink} data-align-group="noteEmptyText:left">
                      {t('home.btnGoCreateNote')}
                    </SafeLink>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className={`${styles.vaultSection} ${styles.vaultSectionGrow}`} id="progressionPickerSection">
            <div className={styles.subColHead}>
              <h3 className={styles.subColTitle}>{t('home.titleTasteProgressions')}</h3>
              <SafeLink href="progressions.html" className={styles.widgetLink}>
                {t('home.linkProgLibrary')}
              </SafeLink>
            </div>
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
              <div className={styles.progCard} id="progArchBox" data-align-group="prog:top,bottom@821">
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
              <div className={styles.progCard} id="progRefBox" data-align-group="prog:top,bottom@821; vaultBtm:bottom@821">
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
          </div>
        </section>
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

      <SafeLink
        className={`notion-big ${styles.notionBig}`}
        id="notionBig"
        href={mainNotionUrl || '#'}
        external={Boolean(mainNotionUrl)}
        hidden={!mainNotionUrl}
      >
        NOTION
      </SafeLink>
      <div
        className={`notion-links ${styles.notionLinks}`}
        id="notionLinks"
        hidden={!nlPracticeUrl && !nlNotesUrl}
      >
        <SafeLink id="nlPractice" href={nlPracticeUrl || 'settings.html#links'} external={Boolean(nlPracticeUrl)} hidden={!nlPracticeUrl}>
          {t('home.footerPractice')}
        </SafeLink>
        <SafeLink id="nlNotes" href={nlNotesUrl || 'settings.html#links'} external={Boolean(nlNotesUrl)} hidden={!nlNotesUrl}>
          {t('home.footerNotes')}
        </SafeLink>
      </div>
    </AppShell>
  );
}

export default HomePage;

