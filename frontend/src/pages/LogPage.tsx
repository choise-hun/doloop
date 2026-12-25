// frontend/src/pages/LogPage.tsx
import { buildPracticeResumeHref } from '../lib/progressions';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { NavIcon } from '../components/common/IconButton';
import { MoreMenu } from '../components/common/MoreMenu';
import { PageHeader, pageBackClass } from '../components/layout/PageHeader';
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
import { t, getLang, onLangChange, type LocaleCode } from '../lib/i18n.mts';
import { PracticeSessionCard } from '../components/songRecord/PracticeSessionCard';
import { fmtTrailDay, TakeCompare } from '../components/songRecord/TakeCompare';
import { loadSongTakes } from '../lib/takeAudio';
import { fromSessionWithSong, deleteConfirmText } from '../lib/episode.mts';
// i18n-keep: 'community.tab' 'log.sessionMeta' 'log.sessionSegment' 'log.durZero' 'log.calLess' 'log.calMore' 'log.dateRecords' 'log.recordsHeader' 호환 키 보존
import controls from '../components/common/controls.module.css';
import styles from './LogPage.module.css';

export { fmtDuration, fmtTakeMeta };

export function getLogTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface TrailsDayCell {
  key: string;
  year: number;
  month: number;
  day: number;
  isNextMonth: boolean;
}

export interface TrailsCalendarModel {
  year: number;
  month: number;
  daysInMonth: number;
  monthStartKey: string;
  leadingBlanks: number;
  days: TrailsDayCell[];
}

export function parseDateKey(key: string): { year: number; month: number; day: number } {
  const [y, m, d] = key.split('-').map(Number);
  return { year: y || 2000, month: m || 1, day: d || 1 };
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getLocalNoonDate(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0, 12, 0, 0, 0).getDate();
}

function getMondayOffset(year: number, month: number, day: number): number {
  return (getLocalNoonDate(year, month, day).getDay() + 6) % 7;
}

export function buildTrailsCalendarModel(todayKey: string): TrailsCalendarModel {
  const today = parseDateKey(todayKey);
  const daysInMonth = getDaysInMonth(today.year, today.month);
  const leadingBlanks = getMondayOffset(today.year, today.month, 1);
  const monthStartKey = formatDateKey(today.year, today.month, 1);

  const nextYear = today.month === 12 ? today.year + 1 : today.year;
  const nextMonth = today.month === 12 ? 1 : today.month + 1;
  const nextMonthOffset = getMondayOffset(nextYear, nextMonth, 1);
  const nextMonthDays = today.day >= daysInMonth - 6 ? 7 - nextMonthOffset : 0;

  const days: TrailsDayCell[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    days.push({
      key: formatDateKey(today.year, today.month, d),
      year: today.year,
      month: today.month,
      day: d,
      isNextMonth: false,
    });
  }
  for (let d = 1; d <= nextMonthDays; d++) {
    days.push({
      key: formatDateKey(nextYear, nextMonth, d),
      year: nextYear,
      month: nextMonth,
      day: d,
      isNextMonth: true,
    });
  }

  return { year: today.year, month: today.month, daysInMonth, monthStartKey, leadingBlanks, days };
}

export function getAgendaSlice(days: TrailsDayCell[], selectedKey: string): TrailsDayCell[] {
  if (days.length <= 5) return days;
  const idx = days.findIndex((d) => d.key === selectedKey);
  const safeIdx = idx >= 0 ? idx : 0;
  const start = Math.max(0, Math.min(safeIdx - 2, days.length - 5));
  return days.slice(start, start + 5);
}

function msUntilNextLocalMidnight(now = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 50);
  return Math.max(100, next.getTime() - now.getTime());
}

function isValidSessionListResponse(data: unknown): data is SessionListResponse {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<SessionListResponse>;
  if (!obj.summary || typeof obj.summary !== 'object') return false;
  if (typeof obj.summary.thisWeekSeconds !== 'number' || !Number.isFinite(obj.summary.thisWeekSeconds)) return false;
  if (typeof obj.summary.thisMonthSeconds !== 'number' || !Number.isFinite(obj.summary.thisMonthSeconds)) return false;
  if (!Array.isArray(obj.calendar) || !Array.isArray(obj.sessions)) return false;
  return true;
}

const INTL_LOCALE_MAP: Record<LocaleCode, string> = {
  ko: 'ko-KR',
  en: 'en-US',
  ja: 'ja-JP',
};

const WEEKDAY_KEYS = [
  'log.weekdayMon',
  'log.weekdayTue',
  'log.weekdayWed',
  'log.weekdayThu',
  'log.weekdayFri',
  'log.weekdaySat',
  'log.weekdaySun',
] as const;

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

type SongTakes = { status: 'loading' | 'ready' | 'error'; map: Map<string, TakeDto[]> };

const SONG_FILTERS = [
  ['', 'log.filterAll'],
  ['practicing', 'log.filterPracticing'],
  ['paused', 'log.filterPaused'],
  ['done', 'log.filterDone'],
] as const;

// 곡 한 줄과 펼친 비교 영역 (미저장 메모 격리)
interface SongCardItemProps {
  song: SongDto;
  expanded: boolean;
  onToggle: () => void;
  takesStatus: SongTakes['status'];
  takes: TakeDto[];
  onRetryTakes: () => void;
  onOpenDetail: (songId: string) => void;
  onUpdated: (updated: SongDto) => void;
  onRemoved: (songId: string) => void;
  /** 지금 화면을 캡처하고, 비동기 대기 뒤에도 같은 화면·계정인지 돌려주는 검사기를 준다 (PR #17 리뷰) */
  captureView: () => () => boolean;
}

function SongCardItem({ song, expanded, onToggle, takesStatus, takes, onRetryTakes, onOpenDetail, onUpdated, onRemoved, captureView }: SongCardItemProps): React.ReactElement {
  const [statusVal, setStatusVal] = useState(song.statusCode || 'practicing');
  const [memoVal, setMemoVal] = useState(song.memo || '');
  const [editingMemo, setEditingMemo] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);
  const [busyMemo, setBusyMemo] = useState(false);
  const [busyDel, setBusyDel] = useState(false);
  const mountedRef = useRef(true);
  const memoInputRef = useRef<HTMLInputElement>(null);
  const savingMemoRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setStatusVal(song.statusCode || 'practicing');
  }, [song.statusCode]);

  useEffect(() => {
    if (!editingMemo && !busyMemo) setMemoVal(song.memo || '');
  }, [song.memo, editingMemo, busyMemo]);

  useEffect(() => {
    if (editingMemo) memoInputRef.current?.focus();
  }, [editingMemo]);

  const commitMemo = async () => {
    if (savingMemoRef.current) return;
    const trimmed = memoVal.trim();
    const prev = (song.memo || '').trim();
    setEditingMemo(false);
    if (trimmed === prev) {
      setMemoVal(song.memo || '');
      return;
    }
    savingMemoRef.current = true;
    setBusyMemo(true);
    try {
      const updated = await apiClient.songs.update(song.id, { memo: trimmed });
      if (!mountedRef.current) return;
      if (updated) onUpdated(updated);
      setMemoVal(updated?.memo ?? trimmed);
    } catch (err: any) {
      if (!mountedRef.current) return;
      window.alert((err && err.message) || t('log.errSaveMemo'));
      // 저장 실패: 작성 중이던 초안을 지우지 않고 편집기를 다시 열어 재시도할 수 있게 한다.
      setMemoVal(trimmed);
      setEditingMemo(true);
    } finally {
      savingMemoRef.current = false;
      if (mountedRef.current) setBusyMemo(false);
    }
  };

  const handleDelete = async () => {
    setBusyDel(true);
    const isViewValid = captureView();
    const impact = await apiClient.community.shareImpactOrNull({ songId: song.id });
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
  };

  const changeStatus = async (nextStatus: string) => {
    if (nextStatus === statusVal || busyStatus) return;
    setStatusVal(nextStatus);
    setBusyStatus(true);
    try {
      const updated = await apiClient.songs.update(song.id, { status: nextStatus });
      if (updated) onUpdated(updated);
    } catch (err: any) {
      window.alert((err && err.message) || t('log.errChangeStatus'));
      setStatusVal(song.statusCode || 'practicing');
    } finally {
      if (mountedRef.current) setBusyStatus(false);
    }
  };

  const safeResumeHref = (song.resumeUrl ? safeUrl(song.resumeUrl) : '') || buildPracticeResumeHref(song);
  const hasMemo = Boolean((song.memo || '').trim());

  const panelId = `songCardBody-${song.id}`;
  const statusItems = (['practicing', 'paused', 'done'] as const).map((code) => ({
    key: `status-${code}`,
    label: `${t('log.ariaSongStatus')}: ${t(code === 'practicing' ? 'log.statusPracticing' : code === 'paused' ? 'log.statusPaused' : 'log.statusDone')}${statusVal === code ? ' ✓' : ''}`,
    disabled: busyStatus,
    onSelect: () => void changeStatus(code),
  }));

  const lastText = song.lastDate ? t('log.songLast', { date: fmtTrailDay(song.lastDate) }) : t('log.summaryNoRecord');
  const countText = takesStatus === 'ready' ? t('practice.takeCount', { total: takes.length }) : '';

  return (
    <article className={`song-card ${styles.songCard}`} data-expanded={expanded ? 'true' : 'false'}>
      <button
        type="button"
        className={`song-card-toggle ${styles.songCardToggle}`}
        aria-label={[song.title, lastText, countText].filter(Boolean).join(', ')}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <small>{lastText}</small>
        <b>{song.title}</b>
        <em>{takesStatus === 'ready' ? takes.length : ''}</em>
      </button>

      {expanded && (
        <div id={panelId} className={styles.songCardBody}>
          {takesStatus === 'loading' ? (
            <p className={styles.empty} role="status">{t('record.loading')}</p>
          ) : takesStatus === 'error' ? (
            <p className={styles.empty} role="alert">
              {t('log.takesFailed')}{' '}
              <button type="button" className={styles.textLink} onClick={onRetryTakes}>{t('log.retry')}</button>
            </p>
          ) : takes.length < 2 ? (
            <p className={styles.empty}>{t(takes.length ? 'log.compareOne' : 'log.emptyTakes')}</p>
          ) : (
            <TakeCompare first={takes[0]} recent={takes[takes.length - 1]} />
          )}
          <div className={`meta ${styles.songCardMeta}`}>
            {[song.artist, song.lastDate
              ? t('log.summaryRecent', { duration: fmtDuration(song.totalSeconds), date: song.lastDate })
              : t('log.summaryNoRecent', { duration: fmtDuration(song.totalSeconds) })].filter(Boolean).join(' · ')}
          </div>

          <div className={`song-card-edit ${styles.songCardFoot}`}>
            {editingMemo ? (
              <input
                ref={memoInputRef}
                type="text"
                className={`inp ${styles.memoInlineInput}`}
                maxLength={2000}
                disabled={busyMemo}
                placeholder={t('log.phSongMemo')}
                value={memoVal}
                onChange={(e) => setMemoVal(e.target.value)}
                onBlur={() => void commitMemo()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (e.nativeEvent.isComposing) return; // IME 조합 확정 Enter는 저장하지 않는다
                    e.preventDefault();
                    void commitMemo();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setMemoVal(song.memo || '');
                    setEditingMemo(false);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className={`${styles.memoPreviewBtn}${hasMemo ? ` ${styles.memoPreviewFilled}` : ''}`}
                disabled={busyMemo}
                title={hasMemo ? song.memo || '' : t('log.phSongMemo')}
                data-layout-ignore="G3: song memo ellipsis"
                onClick={() => setEditingMemo(true)}
              >
                {hasMemo ? song.memo : `${t('log.phSongMemo')}…`}
              </button>
            )}
          </div>
          <div className={styles.songCardActions}>
            <SafeLink className={`song-resume-link ${styles.textLink}`} href={safeResumeHref}>
              {t('log.btnResumePractice')}
            </SafeLink>
            <a
              className={`song-detail-link ${styles.textLink}`}
              href={`log.html?song=${encodeURIComponent(song.id)}`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                onOpenDetail(song.id);
              }}
            >
              {t('log.songAll')}
            </a>
            <MoreMenu
              size={44}
              label={t('record.btnMore')}
              items={[
                { key: 'memo', label: t('log.phSongMemo'), onSelect: () => setEditingMemo(true) },
                ...statusItems,
                { key: 'delete', label: t('log.btnDeleteSong'), disabled: busyDel, onSelect: () => void handleDelete() },
              ]}
            />
          </div>
        </div>
      )}
    </article>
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
  const [lang, setLang] = useState<LocaleCode>(() => getLang());
  useEffect(() => onLangChange((next) => setLang(next)), []);

  // 탭 1: 기록 달력 상태
  const [todayKey, setTodayKey] = useState<string>(() => getLogTodayStr());
  const todayKeyRef = useRef(todayKey);
  todayKeyRef.current = todayKey;

  const [explicitSelectedDate, setExplicitSelectedDate] = useState<string | null>(null);
  const [logState, setLogState] = useState<{
    status: 'loading' | 'success' | 'error';
    requestKey: string;
    data: SessionListResponse | null;
    errorMessage: string;
  }>(() => ({
    status: 'loading',
    requestKey: `${activeUid ?? 'guest'}:${getLogTodayStr()}`,
    data: null,
    errorMessage: '',
  }));

  const calGridRef = useRef<HTMLDivElement>(null);
  const agendaRef = useRef<HTMLElement>(null);
  const pendingFocusRef = useRef<{ surface: 'calendar' | 'agenda'; dateKey: string } | null>(null);

  // 탭 2: 곡 보관함 상태
  const [songFilter, setSongFilter] = useState<string>('');
  const [songsList, setSongsList] = useState<SongDto[]>([]);
  const [songTakes, setSongTakes] = useState<SongTakes>(() => ({ status: 'loading', map: new Map() }));
  const [openSongId, setOpenSongId] = useState<string | null>(null);

  // 탭 3: 곡 상세 및 A/B 비교 상태
  const [detailData, setDetailData] = useState<SongDetailResponse | null>(null);
  const [detailStatus, setDetailStatus] = useState<string>('practicing');
  const [detailMemo, setDetailMemo] = useState<string>('');
  const [detailMemoBtnText, setDetailMemoBtnText] = useState<string>(t('log.btnSave'));
  const [abSelected, setAbSelected] = useState<string[]>([]);

  // 요청 순번·마운트·인증 세대 레프
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      logReqSeqRef.current++;
      songsReqSeqRef.current++;
      detailReqSeqRef.current++;
    };
  }, []);

  const authGenRef = useRef(0);
  useEffect(() => {
    authGenRef.current++;
  }, [activeUid, isGuest]);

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
    setLogState({ status: 'loading', requestKey: `guest:${todayKeyRef.current}`, data: null, errorMessage: '' });
    setExplicitSelectedDate(null);
    setSongsList([]);
    setSongTakes({ status: 'loading', map: new Map() });
    setOpenSongId(null);
    setDetailData(null);
    setAbSelected([]);
    setMsg({ text: '', kind: '' });
  };

  const loadLogView = async (uid: string | null, targetTodayKey: string) => {
    if (!uid || !apiClient.isLoggedIn()) return;
    const mySeq = ++logReqSeqRef.current;
    const myAuthGen = authGenRef.current;
    const myViewSeq = viewSeqRef.current;
    const reqKey = `${uid}:${targetTodayKey}`;
    const { year, month } = parseDateKey(targetTodayKey);
    const monthStartKey = formatDateKey(year, month, 1);

    const isCurrent = () =>
      mountedRef.current &&
      mySeq === logReqSeqRef.current &&
      myAuthGen === authGenRef.current &&
      myViewSeq === viewSeqRef.current &&
      todayKeyRef.current === targetTodayKey &&
      auth.getUser()?.id === uid &&
      apiClient.isLoggedIn();

    setLogState({ status: 'loading', requestKey: reqKey, data: null, errorMessage: '' });
    setMsg({ text: t('log.loadingRecords'), kind: '' });
    try {
      const data = await apiClient.sessions.list({ today: targetTodayKey, from: monthStartKey, to: targetTodayKey });
      if (!isCurrent()) return;
      if (!isValidSessionListResponse(data)) {
        throw new Error(t('log.loadRecordsFailed'));
      }
      setLogState({ status: 'success', requestKey: reqKey, data, errorMessage: '' });
      setMsg({ text: '', kind: '' });
    } catch (e: any) {
      if (!isCurrent()) return;
      const errText = (e && e.message) || t('log.loadRecordsFailed');
      setLogState({ status: 'error', requestKey: reqKey, data: null, errorMessage: errText });
      setMsg({ text: errText, kind: 'err' });
    }
  };

  // 테이크 수·처음·최근 비교. 곡 목록 응답에는 테이크가 없어 세션에서 모은다(화면계약_TRAILS기록.md §5.3)
  const loadTakes = async (uid: string, list: SongDto[]) => {
    const mySeq = songsReqSeqRef.current;
    const isCurrent = () => mountedRef.current && mySeq === songsReqSeqRef.current && auth.getUser()?.id === uid;
    setSongTakes({ status: 'loading', map: new Map() });
    try {
      const map = await loadSongTakes(list, getLogTodayStr());
      if (isCurrent()) setSongTakes({ status: 'ready', map });
    } catch {
      if (isCurrent()) setSongTakes({ status: 'error', map: new Map() });
    }
  };

  const loadSongsView = async (uid: string | null, statusFilter: string) => {
    if (!uid || !apiClient.isLoggedIn()) return;
    const mySeq = ++songsReqSeqRef.current;
    setMsg({ text: t('log.loadingSongs'), kind: '' });
    try {
      const list = await apiClient.songs.list(statusFilter);
      if (mySeq !== songsReqSeqRef.current || auth.getUser()?.id !== uid) return;
      const songs = Array.isArray(list) ? list : [];
      setSongsList(songs);
      setMsg({ text: '', kind: '' });
      void loadTakes(uid, songs);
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

  const isLogViewActive = !isGuest && !detailSongId && activeTab === 'log';

  // 계정 전환, 뷰 전환, 또는 현지 기준 날짜 갱신 시 데이터 로드
  useEffect(() => {
    if (!activeUid || !apiClient.isLoggedIn()) {
      resetAllLogState();
      return;
    }
    if (detailSongId) {
      logReqSeqRef.current++;
      void loadSongDetailView(activeUid, detailSongId);
    } else if (activeTab === 'songs') {
      logReqSeqRef.current++;
      void loadSongsView(activeUid, songFilter);
    } else {
      void loadLogView(activeUid, todayKey);
    }
  }, [activeUid, detailSongId, activeTab, songFilter, todayKey]);

  // 기록 화면 활성 중 현지 자정 교체 및 창 포커스·문서 가시성 복귀 시 날짜 재확인
  useEffect(() => {
    if (!isLogViewActive) return;
    let timerId: number | null = null;
    const syncToday = () => {
      const nextToday = getLogTodayStr();
      if (nextToday === todayKeyRef.current) return;
      const prevToday = todayKeyRef.current;
      todayKeyRef.current = nextToday;
      setTodayKey(nextToday);
      if (nextToday.slice(0, 7) !== prevToday.slice(0, 7)) {
        setExplicitSelectedDate(null);
      }
    };
    const scheduleMidnight = () => {
      timerId = window.setTimeout(() => {
        syncToday();
        scheduleMidnight();
      }, msUntilNextLocalMidnight());
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    scheduleMidnight();
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isLogViewActive]);

  // A/B 선택된 테이크 계산 (주니어 체크리스트 58·59행, PR #43 리뷰 1번)
  const detailTakes = detailData?.takes || [];
  // 두 테이크 객체가 바뀔 때만 새 쌍을 만든다(렌더마다 새 배열이면 AbCompare가 재생 요청을 버림, RECFIX-1)
  const abT1 = abSelected[0] && abSelected[1] ? detailTakes.find((t) => t.id === abSelected[0]) : undefined;
  const abT2 = abSelected[0] && abSelected[1] ? detailTakes.find((t) => t.id === abSelected[1]) : undefined;
  const abPair = useMemo<[TakeDto, TakeDto] | null>(
    () => (abT1 && abT2 ? sortAbTakes(abT1, abT2) : null),
    [abT1, abT2]
  );

  // TRAILS 월별 달력 및 5일 목록 파생 계산
  const calendarModel = useMemo(() => buildTrailsCalendarModel(todayKey), [todayKey]);
  const effectiveSelectedDate = useMemo(() => {
    if (explicitSelectedDate && calendarModel.days.some((d) => d.key === explicitSelectedDate)) {
      return explicitSelectedDate;
    }
    return todayKey;
  }, [explicitSelectedDate, calendarModel.days, todayKey]);

  const selectedCell = useMemo(
    () => calendarModel.days.find((d) => d.key === effectiveSelectedDate) || calendarModel.days[0],
    [calendarModel.days, effectiveSelectedDate]
  );
  const agendaDays = useMemo(
    () => getAgendaSlice(calendarModel.days, effectiveSelectedDate),
    [calendarModel.days, effectiveSelectedDate]
  );

  // 선택 버튼 포커스 유지 (목록 재배치 후에도 조작한 쪽 버튼에 포커스 복원)
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending || pending.dateKey !== effectiveSelectedDate) return;
    pendingFocusRef.current = null;
    const host = pending.surface === 'calendar' ? calGridRef.current : agendaRef.current;
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(pending.dateKey) : pending.dateKey;
    host?.querySelector<HTMLButtonElement>(`button[data-date="${escaped}"]`)?.focus({ preventScroll: true });
  }, [effectiveSelectedDate, todayKey]);

  const intlLocale = INTL_LOCALE_MAP[lang] || 'ko-KR';
  const formatters = useMemo(
    () => ({
      fullDate: new Intl.DateTimeFormat(intlLocale, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }),
      monthYear: new Intl.DateTimeFormat(intlLocale, { year: 'numeric', month: 'long' }),
      month: new Intl.DateTimeFormat(intlLocale, { month: 'long' }),
      weekday: new Intl.DateTimeFormat(intlLocale, { weekday: 'long' }),
    }),
    [intlLocale]
  );

  const currentRequestKey = `${activeUid ?? 'guest'}:${todayKey}`;
  const isFreshLogState = logState.requestKey === currentRequestKey;
  const effectiveLogStatus = isFreshLogState ? logState.status : 'loading';
  const effectiveSessionsData = isFreshLogState && logState.status === 'success' ? logState.data : null;

  const calendarMap = useMemo(() => {
    const map = new Map<string, { totalSeconds: number; level: number }>();
    (effectiveSessionsData?.calendar || []).forEach((c) => {
      map.set(c.date, c);
    });
    return map;
  }, [effectiveSessionsData]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, SessionWithSongDto[]>();
    (effectiveSessionsData?.sessions || []).forEach((s) => {
      const list = map.get(s.date);
      if (list) list.push(s);
      else map.set(s.date, [s]);
    });
    return map;
  }, [effectiveSessionsData]);

  const selectDateFrom = (surface: 'calendar' | 'agenda', dateKey: string) => {
    pendingFocusRef.current = { surface, dateKey };
    setExplicitSelectedDate(dateKey);
  };

  const weekTotalText =
    effectiveLogStatus === 'success' && effectiveSessionsData
      ? fmtDuration(effectiveSessionsData.summary.thisWeekSeconds)
      : '—';
  const monthTotalText =
    effectiveLogStatus === 'success' && effectiveSessionsData
      ? fmtDuration(effectiveSessionsData.summary.thisMonthSeconds)
      : '—';

  const baseMonthText = formatters.month.format(getLocalNoonDate(calendarModel.year, calendarModel.month, 1));
  const selectedNoonDate = getLocalNoonDate(selectedCell.year, selectedCell.month, selectedCell.day);
  const selectedDayNumText = String(selectedCell.day).padStart(2, '0');
  const selectedMonthText = formatters.monthYear.format(selectedNoonDate);
  const selectedWeekdayText = formatters.weekday.format(selectedNoonDate);

  const activeFilter = SONG_FILTERS.find(([code]) => code !== '' && code === songFilter);
  const detailSong = detailData?.song || null;
  const detailSessions = detailData?.sessions || [];

  const detailResumeHref = detailSong
    ? (detailSong.resumeUrl ? safeUrl(detailSong.resumeUrl) : '') || buildPracticeResumeHref(detailSong)
    : '#';

  const handleSessionMemoSaved = (sessId: string, nextMemo: string) => {
    const capturedUid = activeUid;
    const capturedReqKey = currentRequestKey;
    const capturedViewSeq = viewSeqRef.current;
    const capturedAuthGen = authGenRef.current;
    if (
      !mountedRef.current ||
      !capturedUid ||
      capturedViewSeq !== viewSeqRef.current ||
      capturedAuthGen !== authGenRef.current ||
      todayKeyRef.current !== todayKey ||
      auth.getUser()?.id !== capturedUid ||
      !apiClient.isLoggedIn()
    ) {
      return;
    }
    setLogState((prev) => {
      if (prev.status !== 'success' || prev.requestKey !== capturedReqKey || !prev.data) return prev;
      return {
        ...prev,
        data: {
          ...prev.data,
          sessions: prev.data.sessions.map((it) => (it.id === sessId ? { ...it, memo: nextMemo } : it)),
        },
      };
    });
  };

  const handleSessionTakeRemoved = (sessId: string, takeId: string) => {
    const capturedUid = activeUid;
    const capturedReqKey = currentRequestKey;
    const capturedViewSeq = viewSeqRef.current;
    const capturedAuthGen = authGenRef.current;
    if (
      !mountedRef.current ||
      !capturedUid ||
      capturedViewSeq !== viewSeqRef.current ||
      capturedAuthGen !== authGenRef.current ||
      todayKeyRef.current !== todayKey ||
      auth.getUser()?.id !== capturedUid ||
      !apiClient.isLoggedIn()
    ) {
      return;
    }
    setLogState((prev) => {
      if (prev.status !== 'success' || prev.requestKey !== capturedReqKey || !prev.data) return prev;
      return {
        ...prev,
        data: {
          ...prev.data,
          sessions: prev.data.sessions.map((it) =>
            it.id === sessId ? { ...it, takes: (it.takes || []).filter((tk) => tk.id !== takeId) } : it
          ),
        },
      };
    });
  };

  return (
    <AppShell variant="default" activeNav="trails">
      <div className={`log-page ${styles.logContainer}`}>
        <header id="logHeader" className={styles.headerBlock} hidden={!isGuest && Boolean(detailSongId)}>
          <small className={styles.pageLabel} aria-hidden="true">TRAILS</small>
          <h1 className={`page-title ${styles.pageTitle}`}>TRAILS</h1>
          <p className={`page-sub ${styles.pageSub}`}>
            {t('log.pageSub')}
          </p>
          <div className={styles.overview} hidden={isGuest || Boolean(detailSongId)}>
            <nav
              className={`tabs ${controls.tabs} ${styles.tabs}`}
              id="logTabs"
              role="tablist"
              aria-label={t('log.ariaViewRecords')}
            >
              <button
                type="button"
                className="tab"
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
                className="tab"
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
            {activeTab === 'log' ? (
              <dl className={styles.totals}>
                <div>
                  <dt>{t('log.titleWeekTotal')}</dt>
                  <dd id="sumWeek">{weekTotalText}</dd>
                </div>
                <div>
                  <dt>{t('log.titleMonthTotal')}</dt>
                  <dd id="sumMonth">{monthTotalText}</dd>
                </div>
              </dl>
            ) : (
              <div className={styles.filterRow} id="songFilters" role="group" aria-label={t('log.ariaSongFilters')}>
                {activeFilter && (
                  <button type="button" className={controls.chip} id="songFilterClear"
                    aria-label={t('log.clearFilter', { label: t(activeFilter[1]) })} onClick={() => setSongFilter('')}>
                    {t(activeFilter[1])} ×
                  </button>
                )}
                <MoreMenu
                  id="songFilterBtn"
                  icon="filter"
                  size={44}
                  label={t('log.ariaSongFilters')}
                  items={SONG_FILTERS.map(([code, labelKey]) => ({
                    key: code || 'all', label: t(labelKey), checked: songFilter === code, onSelect: () => setSongFilter(code),
                  }))}
                />
              </div>
            )}
          </div>
        </header>

        {/* 문구가 있을 때만 그린다 (대기·실패 알림 단일 출력 위치) */}
        {msg.text ? (
          <p className={`msg${msg.kind ? ' ' + msg.kind : ''}`} id="logMsg" role="status" aria-live="polite">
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
          <div className={styles.recordGrid}>
            <section
              id="calPanel"
              className={styles.recordPanel}
              aria-label={t('log.titleCalendar')}
              data-align-group="recordPanels:top,bottom@768"
            >
              <div className={styles.dateHero} aria-live="polite">
                <div className={styles.dateHeroNumber} id="selectedDay">{selectedDayNumText}</div>
                <div className={styles.dateHeroCaption}>
                  <small>
                    <span id="selectedMonth">{selectedMonthText}</span>
                    <span id="calendarMonth" hidden={!selectedCell.isNextMonth}> · {t('log.calendarBase', { month: baseMonthText })}</span>
                  </small>
                  <strong id="selectedWeekday">{selectedWeekdayText}</strong>
                </div>
              </div>
              <div>
                <div className={`${styles.calendarGrid} ${styles.weekdays}`} aria-hidden="true">
                  {WEEKDAY_KEYS.map((wk) => (
                    <span key={wk}>{t(wk)}</span>
                  ))}
                </div>
                <div
                  className={`cal-grid ${styles.calendarGrid}`}
                  id="calGrid"
                  ref={calGridRef}
                  aria-label={t('log.titleCalendar')}
                >
                  {Array.from({ length: calendarModel.leadingBlanks }, (_, idx) => (
                    <span key={`blank-${idx}`} aria-hidden="true" className={styles.calBlank} data-blank-day="true" />
                  ))}
                  {calendarModel.days.map((cell) => {
                    const cal = effectiveLogStatus === 'success' ? calendarMap.get(cell.key) : undefined;
                    const totalSeconds = cal && cal.totalSeconds > 0 ? cal.totalSeconds : 0;
                    const hasPractice = effectiveLogStatus === 'success' && totalSeconds > 0;
                    const cellSessions = effectiveLogStatus === 'success' ? sessionsByDate.get(cell.key) || [] : [];
                    const hasTakes = cellSessions.some((s) => (s.takes || []).length > 0);
                    const hasZeroSession = !hasPractice && cellSessions.length > 0;
                    const fullDateText = formatters.fullDate.format(getLocalNoonDate(cell.year, cell.month, cell.day));
                    const statusLabel =
                      effectiveLogStatus !== 'success'
                        ? ''
                        : hasPractice
                          ? t('log.ariaCalPracticed', { duration: fmtDuration(totalSeconds) })
                          : hasTakes
                            ? t('log.summaryRecordingOnly')
                            : hasZeroSession
                              ? t('log.summaryHasRecord')
                              : t('log.summaryNoRecord');
                    const ariaLabel = statusLabel ? `${fullDateText}, ${statusLabel}` : fullDateText;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        className={`cal-day ${styles.calDay}${hasPractice ? ` ${styles.hasRecord}` : ''}`}
                        data-date={cell.key}
                        data-next-month={cell.isNextMonth ? 'true' : 'false'}
                        aria-pressed={cell.key === effectiveSelectedDate}
                        aria-label={ariaLabel}
                        onClick={() => selectDateFrom('calendar', cell.key)}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
                <div className={styles.legend} aria-hidden="true">
                  <span><i className={styles.legendPracticed} />{t('log.legendPracticed')}</span>
                  <span><i />{t('log.legendNoRecord')}</span>
                  <span><i className={styles.legendSelected} />{t('log.legendSelected')}</span>
                </div>
              </div>
            </section>

            <section
              id="agendaPanel"
              ref={agendaRef}
              className={styles.recordPanel}
              aria-label={t('log.ariaAgenda')}
              data-align-group="recordPanels:top,bottom@768"
            >
              <h2 className={styles.agendaTitle}>{t('log.titleAgenda')}</h2>
              <div className={styles.agendaRows}>
              {agendaDays.map((cell) => {
                const isSelected = cell.key === effectiveSelectedDate;
                const noonDate = getLocalNoonDate(cell.year, cell.month, cell.day);
                const weekdayText = formatters.weekday.format(noonDate);
                const fullDateText = formatters.fullDate.format(noonDate);
                const cal = effectiveLogStatus === 'success' ? calendarMap.get(cell.key) : undefined;
                const totalSeconds = cal && cal.totalSeconds > 0 ? cal.totalSeconds : 0;
                const hasPractice = effectiveLogStatus === 'success' && totalSeconds > 0;
                const cellSessions = effectiveLogStatus === 'success' ? sessionsByDate.get(cell.key) || [] : [];
                const hasTakes = cellSessions.some((s) => (s.takes || []).length > 0);
                const hasZeroSession = !hasPractice && cellSessions.length > 0;

                const rowStatusText =
                  effectiveLogStatus !== 'success'
                    ? ''
                    : hasPractice
                      ? t('log.rowPracticed', { duration: fmtDuration(totalSeconds) })
                      : hasTakes
                        ? t('log.summaryRecordingOnly')
                        : hasZeroSession
                          ? t('log.summaryHasRecord')
                          : t('log.summaryNoRecord');
                const rowAriaLabel = rowStatusText ? `${fullDateText}, ${rowStatusText}` : fullDateText;

                return (
                  <React.Fragment key={cell.key}>
                    <button
                      type="button"
                      className={styles.dateRow}
                      data-date={cell.key}
                      aria-pressed={isSelected}
                      aria-label={rowAriaLabel}
                      onClick={() => selectDateFrom('agenda', cell.key)}
                    >
                      <span className={styles.dateRowMain}>
                        <strong>{weekdayText}</strong>
                        <span className={styles.rowStatus}>
                          {hasPractice ? <i className={styles.practiceDot} data-practice-dot="true" aria-hidden="true" /> : null}
                          {rowStatusText}
                        </span>
                      </span>
                      <span className={styles.dateNumber}>{String(cell.day).padStart(2, '0')}</span>
                    </button>
                    {isSelected && effectiveLogStatus === 'success' ? (
                      <div className={`log-sessions ${styles.dayContent}`} id="daySessions" aria-live="polite">
                        {cellSessions.length === 0 ? (
                          <p className={`empty ${styles.empty}`}>{t('log.emptyDateSessions')}</p>
                        ) : (
                          cellSessions.map((s) => (
                            <PracticeSessionCard
                              key={s.id}
                              session={fromSessionWithSong(s)}
                              surface="day"
                              onMemoSaved={handleSessionMemoSaved}
                              onTakeRemoved={handleSessionTakeRemoved}
                            />
                          ))
                        )}
                      </div>
                    ) : null}
                  </React.Fragment>
                );
              })}
              </div>
            </section>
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
          <div className={`log-sessions ${styles.songRows}`} id="songList">
            {songsList.length === 0 ? (
              msg.text ? null : <p className={`empty ${styles.empty}`}>{t(songFilter ? 'log.emptyFilteredSongs' : 'log.emptySongs')}</p>
            ) : (
              songsList.map((s) => (
                <SongCardItem
                  key={s.id}
                  song={s}
                  // 다른 탭·상세에서는 접어 재생을 멈춘다. 카드는 남겨 저장 안 한 메모를 지킨다
                  expanded={openSongId === s.id && activeTab === 'songs' && !detailSongId}
                  onToggle={() => setOpenSongId((prev) => (prev === s.id ? null : s.id))}
                  takesStatus={songTakes.status}
                  takes={songTakes.map.get(s.id) ?? []}
                  onRetryTakes={() => { if (activeUid) void loadTakes(activeUid, songsList); }}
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
          {/* UR-2: 하위 화면 머리 `‹ 곡 제목 … ⋯` — 상태 변경·삭제는 ⋯ 안 */}
          <PageHeader
            id="detailHeader"
            titleId="detailTitle"
            back={
              <button
                type="button"
                className={pageBackClass}
                id="btnBackSongs"
                aria-label={t('log.linkBackSongList')}
                title={t('log.linkBackSongList')}
                onClick={() => {
                  setDetailSongId(null);
                  setActiveTab('songs');
                  window.history.pushState(null, '', 'log.html#songs');
                }}
              >
                <NavIcon icon="back" />
              </button>
            }
            title={detailSong?.title || ''}
            actions={
              <MoreMenu
                id="detailMoreBtn"
                label={t('record.btnMore')}
                items={[
                  ...(['practicing', 'paused', 'done'] as const).map((code) => ({
                    key: `status-${code}`,
                    id: `detailStatus-${code}`,
                    label: `${t('log.ariaSongStatus')}: ${t(code === 'practicing' ? 'log.statusPracticing' : code === 'paused' ? 'log.statusPaused' : 'log.statusDone')}${detailStatus === code ? ' ✓' : ''}`,
                    disabled: !detailSong,
                    onSelect: async () => {
                      if (!detailSong || code === detailStatus) return;
                      setDetailStatus(code);
                      try {
                        const updated = await apiClient.songs.update(detailSong.id, { status: code });
                        if (updated) {
                          setDetailData((prev) => (prev ? { ...prev, song: updated } : prev));
                        }
                      } catch (err: any) {
                        window.alert((err && err.message) || t('log.errChangeStatus'));
                        setDetailStatus(detailSong.statusCode || 'practicing');
                      }
                    },
                  })),
                  {
                    key: 'delete',
                    id: 'btnDeleteSong',
                    label: t('log.btnDeleteSong'),
                    disabled: !detailSong,
                    onSelect: async () => {
                      if (!detailSong) return;
                      const targetId = detailSong.id;
                      const isViewValid = captureView();
                      const impact = await apiClient.community.shareImpactOrNull({ songId: targetId });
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
                    },
                  },
                ]}
              />
            }
          />
          <div className={`panel ${styles.panel}`}>
            <span className={`meta ${styles.meta}`} id="detailArtist">
              {detailSong?.artist || ''}
            </span>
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

