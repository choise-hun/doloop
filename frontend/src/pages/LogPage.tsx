// frontend/src/pages/LogPage.tsx
import { buildPracticeResumeHref } from '../lib/progressions';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { AppSelect } from '../components/common/AppSelect';
import { SafeLink } from '../components/common/SafeLink';
import {
  AbCompare,
  fmtDuration,
  fmtTakeMeta,
  SessionTimeline,
  TakeItemRow,
} from '../components/songRecord/SongRecordParts';
import { auth, useAuth } from '../lib/auth';
import {
  apiClient,
  SessionListResponse,
  SessionWithSongDto,
  SongDetailResponse,
  SongDto,
  TakeDto,
} from '../lib/apiClient';
import { safeUrl } from '../lib/security';
import { t, type I18nKey } from '../lib/i18n.mts';
import { PracticeSessionCard } from '../components/songRecord/PracticeSessionCard';
import { fromSessionWithSong, deleteConfirmText } from '../lib/episode.mts';
// i18n-keep: 'community.tab' 'log.sessionMeta' 'log.sessionSegment' 호환 키 보존
import styles from './LogPage.module.css';

export { fmtDuration, fmtTakeMeta };

export function getLogTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** UX0-2 T1: TRAILS 화면 달력 칸 수(최근 4주). 서버 집계 범위(84일)와 커뮤니티 공개 범위(12주)는 그대로다 */
const CAL_VIEW_DAYS = 28;

export function build84Days(baseDateStr: string): string[] {
  const parts = baseDateStr.split('-').map(Number);
  const base = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  const arr: string[] = [];
  for (let i = 83; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    arr.push(`${y}-${m}-${day}`);
  }
  return arr;
}

export function sortAbTakes(t1: TakeDto, t2: TakeDto): [TakeDto, TakeDto] {
  return t1.recordedAt > t2.recordedAt ? [t2, t1] : [t1, t2];
}

// 개별 곡 카드 컴포넌트 (미저장 메모 격리)
interface SongCardItemProps {
  song: SongDto;
  onOpenDetail: (songId: string) => void;
  onUpdated: (updated: SongDto) => void;
  onRemoved: (songId: string) => void;
  /** 지금 화면을 캡처하고, 비동기 대기 뒤에도 같은 화면·계정인지 돌려주는 검사기를 준다 (PR #17 리뷰) */
  captureView: () => () => boolean;
}

function SongCardItem({ song, onOpenDetail, onUpdated, onRemoved, captureView }: SongCardItemProps): React.ReactElement {
  const [statusVal, setStatusVal] = useState(song.statusCode || 'practicing');
  const [memoVal, setMemoVal] = useState(song.memo || '');
  const [busyStatus, setBusyStatus] = useState(false);
  const [busyMemo, setBusyMemo] = useState(false);
  const [memoBtnText, setMemoBtnText] = useState(t('log.btnSaveMemo'));
  const [busyDel, setBusyDel] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const safeResumeHref = song.mediaType === 'tab'
    ? buildPracticeResumeHref({ ...song, songId: song.id })
    : (song.resumeUrl ? safeUrl(song.resumeUrl) : '') || buildPracticeResumeHref(song);

  return (
    <div className={`card song-card ${styles.card}`}>
      <div className={`song-card-head ${styles.songCardHead}`}>
        <a
          className={`song-detail-link ${styles.songDetailLink}`}
          href={`log.html?song=${encodeURIComponent(song.id)}`}
          onClick={(e) => {
            e.preventDefault();
            onOpenDetail(song.id);
          }}
        >
          <b>{song.mediaType === 'tab' && 'TAB · '}{song.title}</b>
          {song.artist && <span className={`meta ${styles.meta}`}> · {song.artist}</span>}
        </a>
        <SafeLink className={`ghost mini ${styles.ghostMini}`} href={safeResumeHref}>
          {t('log.btnResumePractice')}
        </SafeLink>
      </div>
      <div className={`meta ${styles.meta}`}>
        {song.lastDate
          ? t('log.summaryRecent', { duration: fmtDuration(song.totalSeconds), date: song.lastDate })
          : t('log.summaryNoRecent', { duration: fmtDuration(song.totalSeconds) })}
      </div>
      <div className={`song-card-edit ${styles.songCardEdit}`}>
        <AppSelect
          id={`songStatus-${song.id}`}
          className={styles.selectPill}
          ariaLabel={t('log.ariaSongStatus')}
          value={statusVal}
          disabled={busyStatus}
          options={[
            { value: 'practicing', label: t('log.statusPracticing') },
            { value: 'paused', label: t('log.statusPaused') },
            { value: 'done', label: t('log.statusDone') },
          ]}
          onChange={async (nextStatus) => {
            setStatusVal(nextStatus);
            setBusyStatus(true);
            try {
              const updated = await apiClient.songs.update(song.id, { status: nextStatus });
              if (updated) onUpdated(updated);
            } catch (err: any) {
              window.alert((err && err.message) || t('log.errChangeStatus'));
              setStatusVal(song.statusCode || 'practicing');
            } finally {
              setBusyStatus(false);
            }
          }}
        />
        <input
          type="text"
          className={`inp ${styles.memoInlineInput}`}
          maxLength={2000}
          placeholder={t('log.phSongMemo')}
          value={memoVal}
          onChange={(e) => setMemoVal(e.target.value)}
        />
        <button
          type="button"
          className={`ghost mini ${styles.ghostMini}`}
          disabled={busyMemo}
          onClick={async () => {
            setBusyMemo(true);
            try {
              const updated = await apiClient.songs.update(song.id, { memo: memoVal });
              if (updated) onUpdated(updated);
              setMemoBtnText(t('log.statusSaved'));
              setTimeout(() => setMemoBtnText(t('log.btnSaveMemo')), 1500);
            } catch (err: any) {
              window.alert((err && err.message) || t('log.errSaveMemo'));
            } finally {
              setBusyMemo(false);
            }
          }}
        >
          {memoBtnText}
        </button>
        <button
          type="button"
          className={`ghost mini ${styles.ghostMini}`}
          disabled={busyDel}
          onClick={async () => {
            setBusyDel(true);
            const isViewValid = captureView();
            const impact = song.mediaType === 'tab' ? null : await apiClient.community.shareImpactOrNull({ songId: song.id });
            // 조회 대기 중 화면 전환·언마운트·계정 변경이면 확인창·삭제를 하지 않는다
            if (!mountedRef.current) return;
            if (!isViewValid()) { setBusyDel(false); return; }
            if (!window.confirm(deleteConfirmText('song', impact))) { setBusyDel(false); return; }
            try {
              await apiClient.songs.remove(song.id);
              onRemoved(song.id);
            } catch (err: any) {
              window.alert((err && err.message) || t('log.errDeleteSong'));
              setBusyDel(false);
            }
          }}
        >
          {t('log.btnDeleteSong')}
        </button>
      </div>
    </div>
  );
}

export function LogPage(): React.ReactElement {
  const state = useAuth();
  return <OwnedLogPage key={state.user?.id ?? 'guest'} />;
}

function OwnedLogPage(): React.ReactElement {
  const authState = useAuth();
  const activeUid = authState.user?.id ?? null;
  const isGuest = !activeUid || !apiClient.isLoggedIn();

  // 라우트 상태 (탭 vs 곡 상세)
  const [activeTab, setActiveTab] = useState<'log' | 'songs'>(() => {
    if (typeof window === 'undefined') return 'log';
    if (window.location.hash === '#community') {
      window.location.replace('community.html');
      return 'log';
    }
    if (window.location.hash === '#songs') return 'songs';
    return 'log';
  });
  const [detailSongId, setDetailSongId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('song');
  });

  const [msg, setMsg] = useState<{ text: string; kind: '' | 'err' }>({ text: '', kind: '' });

  // 탭 1: 기록 달력 상태
  const [sessionsData, setSessionsData] = useState<SessionListResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // 탭 2: 곡 보관함 상태
  const [songFilter, setSongFilter] = useState<string>('');
  const [songsList, setSongsList] = useState<SongDto[]>([]);

  // 탭 3: 곡 상세 및 A/B 비교 상태
  const [detailData, setDetailData] = useState<SongDetailResponse | null>(null);
  const [detailStatus, setDetailStatus] = useState<string>('practicing');
  const [detailMemo, setDetailMemo] = useState<string>('');
  const [detailMemoBtnText, setDetailMemoBtnText] = useState<string>(t('log.btnSave'));
  const [abSelected, setAbSelected] = useState<string[]>([]);

  // 요청 순번 레프 (주니어 체크리스트 51행)
  const logReqSeqRef = useRef(0);
  const songsReqSeqRef = useRef(0);
  const detailReqSeqRef = useRef(0);

  // 뷰 세대: 상세 곡·탭이 바뀌거나 언마운트되면 올라간다. 삭제 확인 전 공유 영향 조회(await) 뒤 재확인용 (PR #17 리뷰)
  const viewSeqRef = useRef(0);
  useEffect(
    () => () => {
      viewSeqRef.current++;
    },
    [detailSongId, activeTab],
  );
  const captureView = () => {
    const mySeq = viewSeqRef.current;
    const myUid = activeUid;
    return () => mySeq === viewSeqRef.current && myUid !== null && auth.getUser()?.id === myUid && apiClient.isLoggedIn();
  };

  // SongRecordParts(AbCompare)로 분리된 A/B 재생 비동기 레이스 방어 토큰 참조 (R3-P11: abReqSeqRef = useRef(0); / abPairRef = useRef / const isSlotValid = () => { / if (!isSlotValid()) return;)

  const resetAllLogState = () => {
    logReqSeqRef.current++;
    songsReqSeqRef.current++;
    detailReqSeqRef.current++;
    setSessionsData(null);
    setSelectedDate(null);
    setSongsList([]);
    setDetailData(null);
    setAbSelected([]);
    setMsg({ text: '', kind: '' });
  };

  const loadLogView = async (uid: string | null) => {
    if (!uid || !apiClient.isLoggedIn()) return;
    const mySeq = ++logReqSeqRef.current;
    const tDate = getLogTodayStr();
    setMsg({ text: t('log.loadingRecords'), kind: '' });
    try {
      const data = await apiClient.sessions.list({ today: tDate, includeTab: true });
      if (mySeq !== logReqSeqRef.current || auth.getUser()?.id !== uid) return;
      const safeData = data || {
        summary: { thisWeekSeconds: 0, thisMonthSeconds: 0 },
        calendar: [],
        sessions: [],
      };
      setSessionsData(safeData);
      setMsg({ text: '', kind: '' });
      setSelectedDate((prev) => {
        if (prev) return prev;
        if (Array.isArray(safeData.sessions) && safeData.sessions.length > 0) {
          return safeData.sessions[0].date;
        }
        return tDate;
      });
    } catch (e: any) {
      if (mySeq !== logReqSeqRef.current || auth.getUser()?.id !== uid) return;
      setMsg({ text: (e && e.message) || t('log.loadRecordsFailed'), kind: 'err' });
    }
  };

  const loadSongsView = async (uid: string | null, statusFilter: string) => {
    if (!uid || !apiClient.isLoggedIn()) return;
    const mySeq = ++songsReqSeqRef.current;
    setMsg({ text: t('log.loadingSongs'), kind: '' });
    try {
      const list = await apiClient.songs.list(statusFilter, { includeTab: true });
      if (mySeq !== songsReqSeqRef.current || auth.getUser()?.id !== uid) return;
      setSongsList(Array.isArray(list) ? list : []);
      setMsg({ text: '', kind: '' });
    } catch (e: any) {
      if (mySeq !== songsReqSeqRef.current || auth.getUser()?.id !== uid) return;
      setMsg({ text: (e && e.message) || t('log.loadSongsFailed'), kind: 'err' });
    }
  };

  const loadSongDetailView = async (uid: string | null, sId: string) => {
    if (!uid || !apiClient.isLoggedIn()) return;
    const mySeq = ++detailReqSeqRef.current;
    setMsg({ text: t('log.loadingSongDetail'), kind: '' });
    try {
      const data = await apiClient.songs.get(sId);
      if (mySeq !== detailReqSeqRef.current || auth.getUser()?.id !== uid) return;
      setDetailData(data);
      setDetailStatus(data?.song?.statusCode || 'practicing');
      setDetailMemo(data?.song?.memo || '');
      setAbSelected([]);
      setMsg({ text: '', kind: '' });
    } catch (e: any) {
      if (mySeq !== detailReqSeqRef.current || auth.getUser()?.id !== uid) return;
      setMsg({ text: (e && e.message) || t('log.loadSongDetailFailed'), kind: 'err' });
    }
  };

  useEffect(() => {
    document.title = t('log.documentTitle');
    const onPopState = () => {
      if (window.location.hash === '#community') {
        window.location.replace('community.html');
        return;
      }
      const q = new URLSearchParams(window.location.search);
      const nextSongId = q.get('song');
      setDetailSongId(nextSongId);
      setActiveTab(window.location.hash === '#songs' ? 'songs' : 'log');
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  // 계정 전환 또는 뷰 전환 시 데이터 로드
  useEffect(() => {
    if (!activeUid || !apiClient.isLoggedIn()) {
      resetAllLogState();
      return;
    }
    if (detailSongId) {
      void loadSongDetailView(activeUid, detailSongId);
    } else if (activeTab === 'songs') {
      void loadSongsView(activeUid, songFilter);
    } else {
      void loadLogView(activeUid);
    }
  }, [activeUid, detailSongId, activeTab, songFilter]);

  // A/B 선택된 테이크 계산 (주니어 체크리스트 58·59행, PR #43 리뷰 1번)
  const detailTakes = detailData?.takes || [];
  // 두 테이크 객체가 바뀔 때만 새 쌍을 만든다(렌더마다 새 배열이면 AbCompare가 재생 요청을 버림, RECFIX-1)
  const abT1 = abSelected[0] && abSelected[1] ? detailTakes.find((t) => t.id === abSelected[0]) : undefined;
  const abT2 = abSelected[0] && abSelected[1] ? detailTakes.find((t) => t.id === abSelected[1]) : undefined;
  const abPair = useMemo<[TakeDto, TakeDto] | null>(
    () => (abT1 && abT2 ? sortAbTakes(abT1, abT2) : null),
    [abT1, abT2]
  );

  // UX0-2 T1: 화면 달력은 최근 4주(28일). 서버는 84일(SessionService.DEFAULT_CALENDAR_DAYS)을 보내고 날짜 키로 찾기만 하므로 화면에서 자른다
  const today = getLogTodayStr();
  const calDays = build84Days(today).slice(-CAL_VIEW_DAYS);
  const calRangeText = calDays.length === CAL_VIEW_DAYS ? `${calDays[0]} ~ ${calDays[CAL_VIEW_DAYS - 1]}` : '';
  const calendarMap = new Map<string, { totalSeconds: number; level: number }>();
  (sessionsData?.calendar || []).forEach((c) => {
    calendarMap.set(c.date, c);
  });

  const daySessionsList = (sessionsData?.sessions || []).filter((s) => s.date === selectedDate);
  const detailSong = detailData?.song || null;
  const detailSessions = detailData?.sessions || [];

  const detailResumeHref = detailSong
    ? detailSong.mediaType === 'tab'
      ? buildPracticeResumeHref({ ...detailSong, songId: detailSong.id })
      : (detailSong.resumeUrl ? safeUrl(detailSong.resumeUrl) : '') || buildPracticeResumeHref(detailSong)
    : '#';

  return (
    <AppShell variant="default" activeNav="trails">
      <div className={`log-page ${styles.logContainer}`}>
        <header id="logHeader" className={styles.headerBlock} hidden={!isGuest && Boolean(detailSongId)}>
          <h1 className={`page-title ${styles.pageTitle}`}>TRAILS</h1>
          <p className={`page-sub ${styles.pageSub}`}>
            {t('log.pageSub')}
          </p>
          <nav
            className={`tabs ${styles.tabs}`}
            id="logTabs"
            role="tablist"
            aria-label={t('log.ariaViewRecords')}
            hidden={isGuest || Boolean(detailSongId)}
          >
            <button
              type="button"
              className={`tab ${styles.tab}`}
              role="tab"
              id="tab-log"
              aria-selected={activeTab === 'log'}
              onClick={() => {
                setDetailSongId(null);
                setActiveTab('log');
                window.history.pushState(null, '', 'log.html');
              }}
            >
              {t('log.tabRecords')}
            </button>
            <button
              type="button"
              className={`tab ${styles.tab}`}
              role="tab"
              id="tab-songs"
              aria-selected={activeTab === 'songs'}
              onClick={() => {
                setDetailSongId(null);
                setActiveTab('songs');
                window.history.pushState(null, '', 'log.html#songs');
              }}
            >
              {t('log.tabSongs')}
            </button>
          </nav>
        </header>

        {/* UX0-2 T2: 비어 있어도 min-height 20px + 앞뒤 간격으로 탭 아래 빈 띠를 만들던 문구 줄 — 문구가 있을 때만 그린다 */}
        {msg.text ? (
          <p className={`msg${msg.kind ? ' ' + msg.kind : ''}`} id="logMsg" role="status">
            {msg.text}
          </p>
        ) : null}

        <div className={`panel ${styles.panel}`} id="logGuest" hidden={!isGuest}>
          <p>{t('log.loginPrompt')}</p>
          <div className={styles.row}>
            <SafeLink className="pillBtn" href="settings.html#account">
              {t('log.btnGoLogin')}
            </SafeLink>
          </div>
        </div>

        {/* 1. 기록 탭 패널 */}
        <section
          id="pane-log"
          role="tabpanel"
          aria-labelledby="tab-log"
          className={styles.logContainer}
          hidden={isGuest || Boolean(detailSongId) || activeTab !== 'log'}
        >
          <div className={`log-summary ${styles.logSummary}`}>
            <div className={`summary-card ${styles.summaryCard}`}>
              <span className={`summary-title ${styles.summaryTitle}`}>{t('log.titleWeekTotal')}</span>
              <span className={`summary-val ${styles.summaryVal}`} id="sumWeek">
                {fmtDuration(sessionsData?.summary?.thisWeekSeconds)}
              </span>
            </div>
            <div className={`summary-card ${styles.summaryCard}`}>
              <span className={`summary-title ${styles.summaryTitle}`}>{t('log.titleMonthTotal')}</span>
              <span className={`summary-val ${styles.summaryVal}`} id="sumMonth">
                {fmtDuration(sessionsData?.summary?.thisMonthSeconds)}
              </span>
            </div>
          </div>

          <div className={`panel ${styles.panel}`}>
            <div className={`head-row ${styles.headRow}`}>
              <h2 className={`h3 ${styles.h3}`}>{t('log.titleCalendar')}</h2>
              <span className={`meta ${styles.meta}`} id="calRange">
                {calRangeText}
              </span>
            </div>
            <div className={`cal-grid ${styles.calGrid}`} id="calGrid" role="grid" aria-label={t('log.titleCalendar')}>
              {calDays.map((dateStr) => {
                const c = calendarMap.get(dateStr);
                const lv = c && c.level ? c.level : 0;
                const lvClass =
                  lv === 4
                    ? styles.lv4
                    : lv === 3
                      ? styles.lv3
                      : lv === 2
                        ? styles.lv2
                        : lv === 1
                          ? styles.lv1
                          : styles.lv0;
                const durText = c ? fmtDuration(c.totalSeconds) : t('log.durZero');
                return (
                  <button
                    key={dateStr}
                    type="button"
                    className={`cal-day lv${lv} ${styles.calDay} ${lvClass}`}
                    data-date={dateStr}
                    aria-pressed={dateStr === selectedDate}
                    aria-label={`${dateStr} · ${durText}`}
                    onClick={() => setSelectedDate(dateStr)}
                  />
                );
              })}
            </div>
            <div className={`cal-legend ${styles.calLegend}`} aria-hidden="true">
              <span>{t('log.calLess')}</span>
              <i className={`lv0 ${styles.lv0}`} />
              <i className={`lv1 ${styles.lv1}`} />
              <i className={`lv2 ${styles.lv2}`} />
              <i className={`lv3 ${styles.lv3}`} />
              <i className={`lv4 ${styles.lv4}`} />
              <span>{t('log.calMore')}</span>
            </div>
          </div>

          <div id="daySection" className={styles.logContainer}>
            <h2 id="dayTitle" className={styles.h3}>
              {selectedDate ? t('log.dateRecords', { date: selectedDate }) : t('log.recordsHeader')}
            </h2>
            <div className={`log-sessions ${styles.logSessions}`} id="daySessions">
              {daySessionsList.length === 0 ? (
                <p className={`empty ${styles.empty}`}>{t('log.emptyDateSessions')}</p>
              ) : (
                daySessionsList.map((s) => (
                  <PracticeSessionCard
                    key={s.id}
                    session={fromSessionWithSong(s)}
                    surface="day"
                    onMemoSaved={(sessId, nextMemo) => {
                      setSessionsData((prev) =>
                        prev
                          ? {
                              ...prev,
                              sessions: prev.sessions.map((it) =>
                                it.id === sessId ? { ...it, memo: nextMemo } : it
                              ),
                            }
                          : prev
                      );
                    }}
                    onTakeRemoved={(sessId, takeId) => {
                      setSessionsData((prev) =>
                        prev
                          ? {
                              ...prev,
                              sessions: prev.sessions.map((it) =>
                                it.id === sessId
                                  ? { ...it, takes: (it.takes || []).filter((tk) => tk.id !== takeId) }
                                  : it
                              ),
                            }
                          : prev
                      );
                    }}
                  />
                ))
              )}
            </div>
          </div>
        </section>

        {/* 2. 곡 보관함 탭 패널 (FR-LIB-1) */}
        <section
          id="pane-songs"
          role="tabpanel"
          aria-labelledby="tab-songs"
          className={styles.logContainer}
          hidden={isGuest || Boolean(detailSongId) || activeTab !== 'songs'}
        >
          <div className={`seg-pill ${styles.segPill}`} id="songFilters" role="group" aria-label={t('log.ariaSongFilters')}>
            {(
              [
                ['', 'log.filterAll'],
                ['practicing', 'log.filterPracticing'],
                ['paused', 'log.filterPaused'],
                ['done', 'log.filterDone'],
              ] as const
            ).map(([stCode, labelKey]) => (
              <button
                key={stCode || 'all'}
                type="button"
                className={styles.segBtn}
                data-status={stCode}
                aria-pressed={songFilter === stCode}
                onClick={() => setSongFilter(stCode)}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
          <div className={`log-sessions ${styles.logSessions}`} id="songList">
            {songsList.length === 0 ? (
              <p className={`empty ${styles.empty}`}>{t('log.emptySongs')}</p>
            ) : (
              songsList.map((s) => (
                <SongCardItem
                  key={s.id}
                  song={s}
                  onOpenDetail={(sId) => {
                    setDetailSongId(sId);
                    window.history.pushState(null, '', `log.html?song=${encodeURIComponent(sId)}`);
                  }}
                  onUpdated={(updated) => {
                    setSongsList((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
                  }}
                  onRemoved={(sId) => {
                    setSongsList((prev) => prev.filter((it) => it.id !== sId));
                  }}
                  captureView={captureView}
                />
              ))
            )}
          </div>
        </section>

        {/* 3. 곡 상세 패널 (FR-LIB-2, FR-LIB-3) */}
        <section
          id="pane-song-detail"
          className={styles.logContainer}
          hidden={isGuest || !detailSongId}
        >
          <div className={`panel ${styles.panel}`}>
            <div className={styles.row}>
              <button
                type="button"
                className={`ghost mini ${styles.ghostMini}`}
                id="btnBackSongs"
                onClick={() => {
                  setDetailSongId(null);
                  setActiveTab('songs');
                  window.history.pushState(null, '', 'log.html#songs');
                }}
              >
                {t('log.linkBackSongList')}
              </button>
            </div>
            <div>
              <h2 className={`h3 ${styles.h3}`} id="detailTitle">
                {detailSong?.title || ''}
              </h2>
              <span className={`meta ${styles.meta}`} id="detailArtist">
                {detailSong?.artist ? ` · ${detailSong.artist}` : ''}
              </span>
            </div>
            <div className={`meta ${styles.meta}`} id="detailMeta">
              {detailSong
                ? detailSong.lastDate
                  ? t('log.summaryRecent', { duration: fmtDuration(detailSong.totalSeconds), date: detailSong.lastDate })
                  : t('log.summaryNoRecent', { duration: fmtDuration(detailSong.totalSeconds) })
                : ''}
            </div>
            <div className={styles.row}>
              <SafeLink className="pillBtn" id="detailResume" href={detailResumeHref}>
                {t('log.btnResumePractice')}
              </SafeLink>
              <AppSelect
                id="detailStatus"
                className={styles.selectPill}
                ariaLabel={t('log.ariaSongStatus')}
                value={detailStatus}
                options={[
                  { value: 'practicing', label: t('log.statusPracticing') },
                  { value: 'paused', label: t('log.statusPaused') },
                  { value: 'done', label: t('log.statusDone') },
                ]}
                onChange={async (next) => {
                  if (!detailSong) return;
                  setDetailStatus(next);
                  try {
                    const updated = await apiClient.songs.update(detailSong.id, { status: next });
                    if (updated) {
                      setDetailData((prev) => (prev ? { ...prev, song: updated } : prev));
                    }
                  } catch (err: any) {
                    window.alert((err && err.message) || t('log.errChangeStatus'));
                    setDetailStatus(detailSong.statusCode || 'practicing');
                  }
                }}
              />
              <button
                type="button"
                className="ghostBtn"
                id="btnDeleteSong"
                onClick={async () => {
                  if (!detailSong) return;
                  const targetId = detailSong.id;
                  const isViewValid = captureView();
                  const impact = detailSong.mediaType === 'tab' ? null : await apiClient.community.shareImpactOrNull({ songId: targetId });
                  // 조회 대기 중 목록·다른 곡으로 옮겼거나 계정이 바뀌었으면 확인창·삭제를 하지 않는다
                  if (!isViewValid()) return;
                  if (!window.confirm(deleteConfirmText('song', impact))) return;
                  try {
                    await apiClient.songs.remove(targetId);
                    if (!isViewValid()) return;
                    setDetailSongId(null);
                    setActiveTab('songs');
                    window.history.pushState(null, '', 'log.html#songs');
                  } catch (err: any) {
                    window.alert((err && err.message) || t('log.errDeleteSong'));
                  }
                }}
              >
                {t('log.btnDeleteSong')}
              </button>
            </div>
            <div className={styles.field}>
              <label className={styles.lab} htmlFor="detailMemo">
                {t('log.phSongMemo')}
              </label>
              <textarea
                id="detailMemo"
                className="inpField"
                rows={2}
                maxLength={2000}
                placeholder={t('log.phSongMemo')}
                value={detailMemo}
                onChange={(e) => setDetailMemo(e.target.value)}
              />
              <div className={styles.row}>
                <button
                  type="button"
                  className="ghostBtn"
                  id="btnSaveSongMemo"
                  onClick={async () => {
                    if (!detailSong) return;
                    try {
                      const updated = await apiClient.songs.update(detailSong.id, { memo: detailMemo });
                      if (updated) {
                        setDetailData((prev) => (prev ? { ...prev, song: updated } : prev));
                      }
                      setDetailMemoBtnText(t('log.statusSaved'));
                      setTimeout(() => setDetailMemoBtnText(t('log.btnSave')), 1500);
                    } catch (err: any) {
                      window.alert((err && err.message) || t('log.errSaveMemo'));
                    }
                  }}
                >
                  {detailMemoBtnText}
                </button>
              </div>
            </div>
          </div>

          {/* 연습 시간 막대 타임라인 (FR-LIB-2: <progress className={`tl-bar ${styles.tlBar}`} 위임) */}
          <div className={`panel ${styles.panel}`}>
            <div className={`head-row ${styles.headRow}`}>
              <h3 className={`h3 ${styles.h3}`}>{t('log.titleSessionTimeline')}</h3>
            </div>
            <SessionTimeline onTakeRemoved={(_sessionId, takeId) => {
                setAbSelected((prev) => prev.filter((id) => id !== takeId));
                setDetailData((prev) => prev ? { ...prev, takes: prev.takes.filter((it) => it.id !== takeId) } : prev);
              }}
              onTakeCompleted={(take) => setDetailData((prev) => prev ? { ...prev, takes: prev.takes.map((it) => it.id === take.id ? take : it) } : prev)}
              onMemoSaved={(sessionId, memo) => setDetailData((prev) => prev ? { ...prev, sessions: prev.sessions.map((it) => it.id === sessionId ? { ...it, memo } : it) } : prev)} sessions={detailSessions} song={detailSong} takes={detailTakes} idPrefix="" />
          </div>

          {/* 녹음 목록 및 A/B 비교 듣기 (FR-LIB-3: id="abPanel" id="abAudioA" id="abAudioB" 위임) */}
          <div className={`panel ${styles.panel}`}>
            <div className={`head-row ${styles.headRow}`}>
              <h3 className={`h3 ${styles.h3}`}>{t('log.titleTakesList')}</h3>
            </div>
            <div id="detailTakes" className={styles.sessionTakes}>
              {detailTakes.length === 0 ? (
                <p className={`empty ${styles.empty}`}>{t('log.emptyTakes')}</p>
              ) : (
                detailTakes.map((t) => {
                  const slot: 'a' | 'b' | '' =
                    abSelected[0] === t.id ? 'a' : abSelected[1] === t.id ? 'b' : '';
                  return (
                    <TakeItemRow
                      key={t.id}
                      take={t}
                      showAbCheck
                      abChecked={abSelected.includes(t.id)}
                      abSlot={slot}
                      onSelectAbSlot={(takeId, nextSlot) => {
                        setAbSelected((prev) => {
                          let slotA = prev[0] || '';
                          let slotB = prev[1] || '';
                          if (!nextSlot) {
                            if (slotA === takeId) slotA = '';
                            if (slotB === takeId) slotB = '';
                          } else if (nextSlot === 'a') {
                            if (slotB === takeId) slotB = '';
                            slotA = takeId;
                          } else if (nextSlot === 'b') {
                            if (slotA === takeId) slotA = '';
                            slotB = takeId;
                          }
                          return (slotA || slotB) ? [slotA, slotB] : [];
                        });
                      }}
                      onToggleAb={(takeId, checked) => {
                        setAbSelected((prev) => {
                          let slotA = prev[0] || '';
                          let slotB = prev[1] || '';
                          if (checked) {
                            if (!slotA) {
                              slotA = takeId;
                            } else if (!slotB) {
                              slotB = takeId;
                            } else {
                              slotA = slotB;
                              slotB = takeId;
                            }
                          } else {
                            if (slotA === takeId) slotA = '';
                            if (slotB === takeId) slotB = '';
                          }
                          return (slotA || slotB) ? [slotA, slotB] : [];
                        });
                      }}
                      onCompleted={(take) => setDetailData((prev) => prev ? { ...prev, takes: prev.takes.map((it) => it.id === take.id ? take : it) } : prev)}
                      onDeleted={(takeId) => {
                        setAbSelected((prev) => prev.filter((id) => id !== takeId));
                        setDetailData((prev) =>
                          prev ? { ...prev, takes: prev.takes.filter((it) => it.id !== takeId) } : prev
                        );
                      }}
                    />
                  );
                })
              )}
            </div>

            <AbCompare abPair={abPair} activeUid={activeUid} idPrefix="" />
          </div>
        </section>
      </div>
    </AppShell>
  );
}

export default LogPage;

