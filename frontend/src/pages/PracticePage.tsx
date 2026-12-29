// frontend/src/pages/PracticePage.tsx
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppShell } from '../components/layout/AppShell';
import { ScoreCard, type ScoreTransport, type SectionDraft, type VideoBridge } from '../components/score/ScoreCard';
import { SECTION_NAME_MAX, cleanSectionName } from '../lib/score/scoreSections.mts';
import { ScoreCells, ScoreKeys, SectionSheet, rangeText, sectionText } from '../components/score/ScoreConsole';
import { ScoreViewTabs, type PlayerView } from '../components/score/ScoreViewTabs';
import { SafeAudio } from '../components/common/SafeAudio';
import { SafeLink } from '../components/common/SafeLink';
import { AppSelect } from '../components/common/AppSelect';
import { SongRecordPanel } from '../components/songRecord/SongRecordPanel';
import { auth, useAuth } from '../lib/auth';
import { apiClient, CategoryDto, SongDto, SongPresetDto, TakeDto, type PinnedFolderDto, type PublicFolderItemDto } from '../lib/apiClient';
import { startListDrag } from '../lib/listDrag';
import { takeOpenCategory } from '../lib/categories';
import { i18nPick, playlistUrlFrom } from '../lib/community.mts';
import { deleteConfirmText } from '../lib/episode.mts';
import { readSongSort, writeSongSort } from '../lib/songSortMemory.mts';
import { applySubsetOrder, moveId, isUnpracticed, sortSongs, type SongSortMode } from '../lib/songOrder.mts';
import { ARTIST_FOLDER_PREFIX, CHANNEL_FOLDER_PREFIX, buildArtistGroups, songCredit, isMultiYoutubeInput, type ArtistGroup } from '../lib/smartPaste.mts';
import {
  DEFAULT_BULK_TITLE_OPTIONS,
  detectCommonPhrases,
  transformSongTitle,
  type BulkTitleOptions,
} from '../lib/songTitleBulk.mts';
import { drive } from '../lib/drive';
import { json, videoIdFrom } from '../lib/security';
import { shouldUseRemotePlayer } from '../lib/ytBridge';
import { createYouTubeEngine, type YouTubePlayer } from '../lib/youtubeEngine';
import type { PracticePlayerEngine } from '../lib/playerEngine';
import { SmartPasteModal } from '../components/practice/SmartPasteModal';
import { LoopBar, MIN_LOOP_SEC, PlayerCells, PlayerTransport, useMedia } from '../components/practice/PlayerConsole';
import { LoopSheet, PresetSheet, RecordingSheet } from '../components/practice/PlayerSheets';
import { MoreMenu } from '../components/common/MoreMenu';
import { Sheet } from '../components/common/Sheet';
import controls from '../components/common/controls.module.css';
import { DIALOG_FOCUSABLE, PlayerDialog } from '../components/practice/PlayerDialog';
import { DialogCloseButton, IconButton, NavIcon } from '../components/common/IconButton';
import { usePlaylistLinks } from '../components/practice/usePlaylistLinks';
import { PlaylistImportModal } from '../components/community/PlaylistImportModal';
import { getLang, t } from '../lib/i18n.mts';
import styles from './PracticePage.module.css';
import { blockNativeNavigation, useNativeNavigationBlock } from '../lib/nativeNavigation';
import { DEEP_LINK_EVENT } from '../lib/nativeDeepLink';
import { useKeepAwake } from '../lib/nativeKeepAwake';

export const RATES: ReadonlyArray<number> = [0.25, 0.5, 0.75, 1];
export const AUTOSAVE_MS = 30000;
export const REC_MAX_SEC = 30 * 60;
export const REC_TYPES: ReadonlyArray<string> = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];
export const REC_EXT: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/webm': 'weba',
  'audio/ogg': 'ogg',
};

export function pad2(n: number): string {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

export function formatPlayerTime(s: number | null | undefined, tenths = false): string {
  if (s == null || Number.isNaN(s) || !Number.isFinite(s)) return '--:--';
  const safe = Math.max(0, s);
  const m = Math.floor(safe / 60);
  const r = safe - m * 60;
  return tenths ? `${m}:${r.toFixed(1).padStart(4, '0')}` : `${m}:${pad2(Math.floor(r))}`;
}

export function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function normalizePlaybackRate(value: number | undefined): number {
  const rate = Number(value);
  // 직접 입력한 배속도 복원한다. 범위는 서버 저장 계약(0.25~2)과 같다.
  return rate >= 0.25 && rate <= 2 ? rate : 1;
}

export function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getNowHhMm(): string {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function parseFiniteNum(v: string | null): number | null {
  if (v == null || v.trim() === '') return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function buildPlayerResumeSearch(s: {
  videoId?: string | null;
  pos?: number | null;
  a?: number | null;
  b?: number | null;
  rate?: number | null;
}): string {
  const q = new URLSearchParams({ v: s.videoId || '' });
  const t = s.pos != null ? s.pos : s.a;
  if (t) q.set('t', String(Math.floor(t)));
  if (s.a != null) q.set('a', String(s.a));
  if (s.b != null) q.set('b', String(s.b));
  if (s.rate && s.rate !== 1) q.set('r', String(s.rate));
  return `?${q.toString()}`;
}

/** SC-3: 영상 주소를 다시 쓸 때도 보기 탭(`view=score`)과 악보(`score`)가 남게 한다 */
export function withScoreParams(search: string, from: string = typeof window === 'undefined' ? '' : window.location.search): string {
  const current = new URLSearchParams(from);
  const next = new URLSearchParams(search);
  for (const name of ['view', 'score']) {
    const value = current.get(name);
    if (value) next.set(name, value);
  }
  const text = next.toString();
  return text ? `?${text}` : '';
}

export function sanitizeDownloadName(date: string, time: string, title: string, mime: string): string {
  const base = `${date} ${time.replace(':', '')} ${title || t('practice.recFileDefaultTitle')}`.replace(/[\\/:*?"<>|]+/g, ' ');
  const ext = REC_EXT[mime] || 'webm';
  return `${base}.${ext}`;
}

export interface PendingTakeState {
  blob: Blob;
  url: string;
  mime: string;
  seconds: number;
  done: boolean;
  videoId: string | null;
  uid: string | null;
  song: SongDto | null;
  date: string;
  time: string;
  a: number | null;
  b: number | null;
  rate: number;
  recordedAt: string;
  serverTake?: TakeDto | null;
}

// 서랍에서 어떤 분류에도 속하지 않은 곡을 모으는 폴더 id
const UNCATEGORIZED_FOLDER = '__uncategorized';
// 인라인 곡 목록의 "전체 곡" 가상 선택지(서버 분류 ID와 겹치지 않는다)
const ALL_FOLDER = '__all';

type SavedPractice = { seq: number; id: string; date: string; seconds: number };

function applyPractice(list: SongDto[], changes: SavedPractice[]) {
  if (!changes.length) return list;
  return list.map(song => {
    let next = song;
    for (const change of changes) {
      if (change.id !== song.id) continue;
      next = { ...next, totalSeconds: next.totalSeconds + change.seconds,
        lastDate: next.lastDate && next.lastDate > change.date ? next.lastDate : change.date };
    }
    return next;
  });
}

function initialSort(uid: string | null) {
  return { uid, modes: readSongSort(uid), filter: null as string | null };
}
// LB-3 참조 폴더(커뮤니티 핀) 선택 값 접두사 — 분류 UUID·아티스트 키와 겹치지 않는다
const PINNED_FOLDER_PREFIX = '__pinned:';

type SongEditPatch = Partial<Pick<SongDto, 'title' | 'artist' | 'categoryIds'>>;

type ResumeParams = { a: number | null; b: number | null; rate: number; t: number | null };

type ListStatus = 'idle' | 'loading' | 'success' | 'error';

// WP-1: 961px 이상 '크게 보기'. 기기별 저장(값 '1' = 켬, 없음 = 끔). 읽기·쓰기 실패는 끔으로 본다
const PLAYER_WIDE_KEY = 'ulp:playerWide';
function readPlayerWide(): boolean {
  try {
    return window.localStorage.getItem(PLAYER_WIDE_KEY) === '1';
  } catch {
    return false;
  }
}
function writePlayerWide(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(PLAYER_WIDE_KEY, '1');
    else window.localStorage.removeItem(PLAYER_WIDE_KEY);
  } catch {
    // 저장 불가(사생활 모드 등): 이번 화면에서만 적용
  }
}

export function PracticePage(): React.ReactElement {
  const authState = useAuth();
  const activeUid = authState.user?.id ?? null;
  const isDrive = Boolean(authState.me && authState.me.storageProvider === 'drive');

  // 플레이어 상태
  const [videoId, setVideoId] = useState<string | null>(null);
  const youtubeMount = useRef<HTMLDivElement>(null);
  const youtubeEpoch = useRef(0);
  const disposeYoutube = () => {
    ++youtubeEpoch.current;
    pendingLoadRef.current = null;
    if (playerRef.current) {
      const player = playerRef.current;
      playerRef.current = null;
      void player.destroy();
      const mount = document.createElement('div');
      mount.id = 'player';
      youtubeMount.current?.replaceChildren(mount);
    }
  };
  const [song, setSong] = useState<SongDto | null>(null);
  // SC-3: 보기 탭(YOUTUBE | SCORES). 영상 요소는 그대로 두고 악보 카드만 더한다(배치 개편은 SC-4)
  const [view, setView] = useState<PlayerView>(() => (new URLSearchParams(window.location.search).get('view') === 'score' ? 'score' : 'video'));
  const [scoreParam, setScoreParam] = useState<string | null>(() => new URLSearchParams(window.location.search).get('score'));
  const scoresLocked = Boolean(authState.me && authState.me.limits?.scores === false);
  const effectiveView: PlayerView = scoresLocked ? 'video' : view;
  const changeView = (next: PlayerView) => {
    setView(next);
    const q = new URLSearchParams(window.location.search);
    if (next === 'score') {
      q.set('view', 'score');
      setScoreParam(q.get('score'));
    } else {
      q.delete('view');
    }
    const text = q.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (text ? '?' + text : ''));
  };
  const [wide, setWide] = useState<boolean>(readPlayerWide);
  const toggleWide = () => {
    setWide((v) => {
      writePlayerWide(!v);
      return !v;
    });
  };
  // DC-2a: 1000px부터 3구역. 계기판은 오른쪽 칸, 그보다 좁으면 영상 바로 아래에 그린다(보이는 순서 = DOM 순서)
  const threeZone = useMedia('(min-width: 1000px)');
  const [artistEditSeq, setArtistEditSeq] = useState(0);
  const [titleEditSeq, setTitleEditSeq] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const lastStartRef = useRef(0);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  // SCORES 탭의 조작줄·계기판이 쓰는 악보 상태와 동작. 카드가 넘긴다. 연습할 마디가 없으면 null
  const [scoreTransport, setScoreTransport] = useState<ScoreTransport | null>(null);
  const scoreTpRef = useRef<ScoreTransport | null>(null);
  /** 메트로놈으로 녹음할 때 시트에 적을 구간·빠르기. 시작할 때 정한다 */
  const recScoreContextRef = useRef<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [pointA, setPointA] = useState<number | null>(null);
  const [pointB, setPointB] = useState<number | null>(null);
  const [loopOn, setLoopOn] = useState(false);
  const [waitLeadSec, setWaitLeadSec] = useState<number>(0);
  const [waitTimerOn, setWaitTimerOn] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  const [presets, setPresets] = useState<SongPresetDto[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const presetReqSeqRef = useRef<number>(0);
  /** 이름을 받는 중인 마디 구간(DC-3b) */
  const [sectionDraft, setSectionDraft] = useState<SectionDraft | null>(null);
  const [presetDialogSongId, setPresetDialogSongId] = useState<string | null>(null);

  const [rate, setRateState] = useState<number>(1);
  const [availRates, setAvailRates] = useState<number[]>([0.25, 0.5, 0.75, 1]);
  const [loops, setLoops] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [addingSong, setAddingSong] = useState<{ videoId: string; uid: string | null } | null>(null);
  const [syncMsg, setSyncMsg] = useState<{ text: string; err: boolean }>({ text: '', err: false });

  // 입력 폼 및 곡 목록 서랍 상태
  const [urlError, setUrlError] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [libOpen, setLibOpen] = useState(false);
  const [songsList, setSongsList] = useState<SongDto[] | null>(null);
  const [songsErr, setSongsErr] = useState('');
  // 선택 폴더 곡 목록(인라인). 요청 세대(songsListReqSeqRef)는 서랍과 공유한다
  const [listStatus, setListStatus] = useState<ListStatus>('idle');
  const [listUid, setListUid] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState(ALL_FOLDER);
  const [folderNotice, setFolderNotice] = useState('');
  // LB-3 참조 폴더: 목록(곡 목록과 같은 요청 세대), 고른 참조 폴더 상세(uid·folderId로 렌더 시점 대조), 복제·해제 결과
  const [pinnedFolders, setPinnedFolders] = useState<PinnedFolderDto[]>([]);
  const [pinnedDetail, setPinnedDetail] = useState<{
    uid: string;
    folderId: string;
    folder: PinnedFolderDto;
    items: PublicFolderItemDto[];
  } | null>(null);
  const [pinnedDetailErr, setPinnedDetailErr] = useState<{ uid: string; folderId: string } | null>(null);
  const [pinnedReload, setPinnedReload] = useState(0);
  const [refMsg, setRefMsg] = useState<{ text: string; err: boolean } | null>(null);
  const [refBusy, setRefBusy] = useState(false);
  // LB-2 Smart Paste: 여러 URL을 붙여 넣으면 일괄 추가 확인 모달을 연다(null이면 닫힘)
  const [smartPasteRaw, setSmartPasteRaw] = useState<string | null>(null);
  // SL-1 ⑧: 곡 목록 EDIT(수정 중) — 카드를 누르면 곡 수정 창
  const [listEditing, setListEditing] = useState(false);
  const [editSongId, setEditSongId] = useState<string | null>(null);
  const [switchingSong, setSwitchingSong] = useState(false);
  // UXP: 정렬(방식 A), 서랍 EDIT·인라인 제목 수정, 이름 일괄 정리, 디자인 통일 확인 모달
  const [sortState, setSortState] = useState(() => initialSort(activeUid));
  const sorting = sortState.uid === activeUid ? sortState : initialSort(activeUid);
  if (sorting !== sortState) setSortState(sorting);

  // 요청을 보낸 뒤 저장된 값은 응답이 와도 유지한다. 이미 화면에 반영했다면 새 목록에도 적용한다.
  const saveSeq = useRef(0);
  const pendingPractice = useRef<SavedPractice[]>([]);
  const listRead = useRef<{ since: number; applied: SavedPractice[] } | null>(null);
  const flushPractice = () => {
    const changes = pendingPractice.current;
    if (!changes.length) return;
    pendingPractice.current = [];
    const read = listRead.current;
    if (read) read.applied.push(...changes.filter(x => x.seq > read.since));
    setSongsList(prev => prev && applyPractice(prev, changes));
  };
  const [drawerEditing, setDrawerEditing] = useState(false);
  const [inlineEditKey, setInlineEditKey] = useState<string | null>(null);
  const [inlineEditVal, setInlineEditVal] = useState('');
  const inlineSavingRef = useRef(false);
  const [bulkTitleOpen, setBulkTitleOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    resolve: (ok: boolean) => void;
  } | null>(null);
  const confirmModal = (opts: {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
  }): Promise<boolean> =>
    new Promise((resolve) => {
      setConfirmState((prev) => {
        if (prev) prev.resolve(false);
        return {
          title: opts.title,
          message: opts.message,
          confirmLabel: opts.confirmLabel || t('practice.confirmOk'),
          danger: opts.danger,
          resolve,
        };
      });
    });
  // SL-2 ⑥: 수정 중 핸들 드래그. orderDraft = 끄는 동안의 화면 순서(보이는 폴더 곡 id), 저장 세대는 목록 세대와 따로 둔다
  // scope는 끄는 목록을 가리킨다. 같은 곡이 여러 폴더에 있어도 그 목록만 움직인다.
  const [orderDraft, setOrderDraft] = useState<{ scope: string; id: string; ids: string[] } | null>(null);
  const [orderSaving, setOrderSaving] = useState(false);
  const [orderErr, setOrderErr] = useState('');
  const videoSheetRef = useRef<HTMLDialogElement>(null);
  const [videoSheet, setVideoSheet] = useState<'loop' | 'rate' | 'preset' | 'section' | null>(null);
  const [markPoint, setMarkPoint] = useState<'a' | 'b' | null>(null);
  const [markError, setMarkError] = useState('');
  const [presetHintOn, setPresetHintOn] = useState(false);
  const orderSeqRef = useRef(0);
  const dragRef = useRef<(() => void) | null>(null);
  const saveOrderRef = useRef<(scope: string, ids: string[]) => void>(() => {});
  const categoryOrderEpoch = useRef(0);
  const categoryOrderPending = useRef(false);
  const orderFocusRef = useRef<{ scope: string; id: string } | null>(null);
  const folderBodyRef = useRef<HTMLDivElement | null>(null);
  const listStatusRef = useRef<ListStatus>('idle');
  const selectedFolderRef = useRef(ALL_FOLDER);

  // 곡 분류: 서랍 폴더(null = 전부 펼침)와 현재 곡 분류 팝업
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [openFolders, setOpenFolders] = useState<Set<string> | null>(null);
  const [catPopOpen, setCatPopOpen] = useState(false);
  const [catSaving, setCatSaving] = useState(false);
  const catWrapRef = useRef<HTMLDivElement | null>(null);
  // SL-1 ③: 분류 창 EDIT(추가·이름 변경·삭제)
  const [catEditing, setCatEditing] = useState(false);
  const [catEditId, setCatEditId] = useState<string | null>(null);
  const [catNewName, setCatNewName] = useState('');
  const [catErr, setCatErr] = useState('');
  // 홈 분류 버튼에서 넘어온 분류 id (null = 아직 안 읽음)
  const pendingCategoryRef = useRef<string | null>(null);

  // 녹음 및 무료 녹음 곡 수 한도 모달 상태
  const [recording, setRecording] = useState(false);
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [take, setTakeState] = useState<PendingTakeState | null>(null);
  const [uploadingTake, setUploadingTake] = useState(false);
  const [recMsg, setRecMsg] = useState<{ text: string; err: boolean }>({ text: '', err: false });
  // WF-2: 녹음 팝오버. 메시지가 새로 오면 열리고, ×·Esc로 닫는다. recInfoOpen = Drive 상태 글자를 눌러 설명을 연 경우
  const [recPopOpen, setRecPopOpen] = useState(false);
  const [recInfoOpen, setRecInfoOpen] = useState(false);
  const recPopTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (recMsg.text) setRecPopOpen(true);
  }, [recMsg]);
  const [takeLimitModalOpen, setTakeLimitModalOpen] = useState(false);
  const [takeLimitCount, setTakeLimitCount] = useState<number>(2);
  const [busyDriveConnect, setBusyDriveConnect] = useState(false);
  // M03-2: 재생·녹음·루프 카운트다운 중에만 화면을 켜 둔다(일시정지는 해제)
  useKeepAwake(playing || recording || countdownSec !== null);
  useNativeNavigationBlock(
    recording ||
      uploadingTake ||
      Boolean(take && !take.done) ||
      libOpen ||
      videoSheet !== null ||
      takeLimitModalOpen ||
      presetDialogSongId !== null ||
      bulkTitleOpen ||
      confirmState !== null
  );

  const [srReloadKey, setSrReloadKey] = useState(0);

  // 내부 가변 참조 (인터벌·콜백 최신 상태 유지)
  const playerRef = useRef<PracticePlayerEngine | null>(null);
  const ytReadyRef = useRef(false);
  const pendingLoadRef = useRef<{ id: string; start: number } | null>(null);
  const seekingRef = useRef(false);
  const seekGuardUntilRef = useRef(0);
  const unsavedSecRef = useRef(0);
  const unsavedLoopsRef = useRef(0);
  const savingRef = useRef(false);
  const savePendingRef = useRef(false);
  const saveFinishedRef = useRef<Promise<void> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startAtRef = useRef(0);
  const songReqSeqRef = useRef(0);
  const selectionIntent = useRef(0);
  const songsListReqSeqRef = useRef(0);
  const pinnedDetailSeqRef = useRef(0);
  const refBusyRef = useRef(false);
  const migrationAttemptedRef = useRef<Record<string, boolean>>({});
  const lastUidRef = useRef<string | null>(null);

  const stRef = useRef({
    videoId: null as string | null,
    song: null as SongDto | null,
    ready: false,
    playing: false,
    duration: 0,
    a: null as number | null,
    b: null as number | null,
    loopOn: false,
    waitLeadSec: 0,
    waitTimerOn: false,
    rate: 1,
    loops: 0,
    dirty: false,
  });
  stRef.current = {
    videoId,
    song,
    ready,
    playing,
    duration,
    a: pointA,
    b: pointB,
    loopOn,
    waitLeadSec,
    waitTimerOn,
    rate,
    loops,
    dirty,
  };

  // 녹음 레프
  const mrRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recStartedAtRef = useRef(0);
  const presetNameRef = useRef<string | null>(null);
  const recRequestRef = useRef(0);
  const recordingFinishedRef = useRef<Promise<void> | null>(null);
  const takeUploadFinishedRef = useRef<Promise<void> | null>(null);
  const recNavigationReleaseRef = useRef<(() => void) | null>(null);
  const recMetaRef = useRef<{
    videoId: string | null;
    uid: string | null;
    song: SongDto | null;
    date: string;
    time: string;
    a: number | null;
    b: number | null;
    rate: number;
    recordedAt: string;
    presetName: string;
  } | null>(null);
  const takeRef = useRef<PendingTakeState | null>(null);
  takeRef.current = take;
  const uploadingRef = useRef(false);
  uploadingRef.current = uploadingTake;

  const safePlayerTime = (): number => {
    try {
      return (playerRef.current && typeof playerRef.current.getCurrentTime === 'function'
        ? playerRef.current.getCurrentTime()
        : 0) || 0;
    } catch {
      return 0;
    }
  };

  // SC-4: 악보 카드에 넘기는 영상 다리. ref만 읽는 안정 참조라 영상 시각이 바뀌어도 카드 효과가 다시 돌지 않는다
  const videoBridge = useRef<VideoBridge>({
    getTime: () => safePlayerTime(),
    isPlaying: () => stRef.current.playing,
    pause: () => { try { playerRef.current?.pause(); } catch { /* 플레이어 준비 전 */ } },
  }).current;

  const getVideoTitle = (): string => {
    try {
      return (
        (playerRef.current &&
          typeof playerRef.current.getVideoData === 'function' &&
          playerRef.current.getVideoData()?.title) ||
        ''
      );
    } catch {
      return '';
    }
  };

  const getVideoAuthor = (): string => {
    try {
      return (
        (playerRef.current &&
          typeof playerRef.current.getVideoData === 'function' &&
          playerRef.current.getVideoData()?.author) ||
        ''
      );
    } catch {
      return '';
    }
  };

  const computeCurrentPos = (): number => {
    const cur = stRef.current;
    if (cur.a != null) return cur.a;
    return Math.max(0, Math.floor(safePlayerTime()) - 2);
  };

  const persistLocalSnapshot = (override?: Partial<{
    videoId: string | null;
    pos: number;
    a: number | null;
    b: number | null;
    rate: number;
  }>) => {
    const cur = stRef.current;
    const vid = override?.videoId !== undefined ? override.videoId : cur.videoId;
    if (!vid) return;
    const snap = {
      videoId: vid,
      pos: override?.pos !== undefined ? override.pos : cur.ready ? computeCurrentPos() : startAtRef.current,
      a: override?.a !== undefined ? override.a : cur.a,
      b: override?.b !== undefined ? override.b : cur.b,
      rate: override?.rate !== undefined ? override.rate : cur.rate,
    };
    if (vid) json.set(`ulp:v:${vid}`, { ...snap, date: getTodayStr() });
    try {
      const search = buildPlayerResumeSearch(snap);
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${withScoreParams(search)}`);
    } catch {
      /* ignore */
    }
  };

  const scheduleAutoSave = (ms: number) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void saveProgressNow('auto');
    }, ms);
  };

  const markDirty = (nextSnap?: Partial<{ a: number | null; b: number | null; rate: number }>) => {
    setDirty(true);
    stRef.current.dirty = true;
    persistLocalSnapshot(nextSnap);
    scheduleAutoSave(4000);
  };

  const ensureAccountSong = async (): Promise<SongDto> => {
    if (stRef.current.song) return stRef.current.song;
    const vid = stRef.current.videoId;
    if (!vid) throw new Error(t('practice.errNoPlayingVideo'));
    const current = selectionGuard();
    const created = await apiClient.songs.create({
      videoId: vid,
      title: getVideoTitle(),
      artist: getVideoAuthor(),
      rate: stRef.current.rate,
    });
    if (!current()) throw new DOMException('Obsolete media selection', 'AbortError');
    if (!created) throw new Error(t('practice.errCreateSongFailed'));
    stRef.current.song = created;
    setSong(created);
    void loadSongList({ silent: true });
    return created;
  };

  const selectionGuard = () => {
    const op = songReqSeqRef.current;
    const uid = auth.getUser()?.id ?? null;
    const generation = auth.getSessionGeneration();
    return () => op === songReqSeqRef.current && uid === (auth.getUser()?.id ?? null) &&
      generation === auth.getSessionGeneration();
  };

  const saveProgressNow = async (reason: 'auto' | 'manual', opts?: { keepalive?: boolean; preserveUrl?: boolean }) => {
    const cur = stRef.current;
    if (!cur.videoId) return;
    if (!opts?.preserveUrl) persistLocalSnapshot();
    if (!apiClient.isLoggedIn()) {
      if (reason === 'manual') {
        setSyncMsg({ text: t('practice.syncLocalSaved'), err: false });
      }
      return;
    }
    if (!cur.song && reason !== 'manual') return;
    if (savingRef.current) {
      savePendingRef.current = true;
      return;
    }
    const addSec = Math.floor(unsavedSecRef.current);
    const addLoops = unsavedLoopsRef.current;
    if (reason === 'auto' && !cur.dirty && addSec < 15) return;

    const current = selectionGuard();
    const pos = cur.ready ? computeCurrentPos() : startAtRef.current;
    const saveUid = auth.getUser()?.id ?? null;
    const saveGeneration = auth.getSessionGeneration();
    const adding = !cur.song;
    if (adding) setAddingSong({ videoId: cur.videoId, uid: saveUid });
    savingRef.current = true;
    let finishSave: () => void = () => undefined;
    saveFinishedRef.current = new Promise((resolve) => { finishSave = resolve; });
    setSyncMsg({ text: '', err: false });
    try {
      const targetSong = cur.song || (await ensureAccountSong());
      if (!current()) return;
      const date = getTodayStr();
      const r = await apiClient.saveProgress(
        {
          songId: targetSong.id,
          pos,
          a: cur.a,
          b: cur.b,
          rate: cur.rate,
          date,
          addSeconds: addSec,
          addLoops,
        },
        opts
      );
      if (saveUid !== (auth.getUser()?.id ?? null) || saveGeneration !== auth.getSessionGeneration()) return;
      pendingPractice.current.push({ seq: ++saveSeq.current, id: targetSong.id, date, seconds: r.keep ? 0 : addSec });
      if (!r.keep && cur.song?.id === stRef.current.song?.id && cur.videoId === stRef.current.videoId) {
        unsavedSecRef.current = Math.max(0, unsavedSecRef.current - addSec);
        unsavedLoopsRef.current = Math.max(0, unsavedLoopsRef.current - addLoops);
      }
      if (!current()) return;
      stRef.current.dirty = false;
      setDirty(false);
      // 위치 저장을 기다리는 동안 수정된 제목·아티스트를 이전 값으로 덮지 않는다.
      const latest = stRef.current.song;
      if (latest?.id !== targetSong.id) return;
      const updatedSong: SongDto = {
        ...latest,
        a: cur.a,
        b: cur.b,
        rate: cur.rate,
        pos,
        lastDate: latest.lastDate && latest.lastDate > date ? latest.lastDate : date,
      };
      stRef.current.song = updatedSong;
      setSong(updatedSong);
      setSrReloadKey((k) => k + 1);
      setSyncMsg({ text: adding ? t('practice.songAdded') : '', err: false });
      if (adding) setToast(t('practice.songAdded'));
    } catch (e: any) {
      if (!current()) return;
      if (e && e.status === 404) {
        stRef.current.song = null;
        setSong(null);
        setSyncMsg({ text: t('practice.syncDeletedFromAccount'), err: true });
      } else {
        setSyncMsg({ text: (e && e.message) || t('practice.syncSaveFailed'), err: true });
      }
    } finally {
      if (adding) setAddingSong(null);
      savingRef.current = false;
      saveFinishedRef.current = null;
      finishSave();
      if (savePendingRef.current) {
        savePendingRef.current = false;
        void saveProgressNow('auto');
      }
    }
  };

  const applyPlayerRate = (targetRate: number, explicit = false) => {
    if (!playerRef.current || !stRef.current.ready) return;
    try {
      if (
        // 빠른 연속 입력에서는 이전 배속 응답보다 마지막 선택을 먼저 보낼 수 있다.
        explicit || Math.abs(playerRef.current.getPlaybackRate() - targetRate) > 0.001
      ) {
        playerRef.current.setPlaybackRate(targetRate);
      }
    } catch {
      /* ignore */
    }
  };

  const updateRateAvailability = () => {
    try {
      const avail =
        playerRef.current && typeof playerRef.current.getAvailablePlaybackRates === 'function'
          ? playerRef.current.getAvailablePlaybackRates()
          : null;
      if (Array.isArray(avail) && avail.length > 0) {
        setAvailRates(avail);
      }
    } catch {
      /* ignore */
    }
  };

  const clearLoopCountdown = () => {
    if (countdownTimerRef.current) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdownSec(null);
  };

  const startCountdownAndPlay = (targetTime: number) => {
    clearLoopCountdown();
    seekGuardUntilRef.current = Date.now() + 400;
    const current = selectionGuard();
    // 50ms 감시 타이머·단축키는 마운트 시점 클로저라 상태 대신 stRef로 읽는다
    const curWait = stRef.current.waitLeadSec || (stRef.current.waitTimerOn ? 3 : 0);
    if (!curWait || curWait <= 0) {
      seekGuardUntilRef.current = Date.now() + 400;
      try {
        playerRef.current?.seekTo?.(targetTime, true);
        playerRef.current?.play();
        setCurrentTime(targetTime);
      } catch {
        /* ignore */
      }
      return;
    }
    let remain = curWait;
    setCountdownSec(remain);
    try {
      playerRef.current?.pause();
      playerRef.current?.seekTo?.(targetTime, true);
      setCurrentTime(targetTime);
    } catch {
      /* ignore */
    }
    countdownTimerRef.current = window.setInterval(() => {
      if (!current()) { clearLoopCountdown(); return; }
      remain -= 1;
      if (remain <= 0) {
        if (countdownTimerRef.current) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownSec(null);
        seekGuardUntilRef.current = Date.now() + 400;
        try {
          playerRef.current?.play();
        } catch {
          /* ignore */
        }
      } else {
        setCountdownSec(remain);
      }
    }, 1000);
  };

  /** 대기 0/3초. 감시 타이머는 stRef를 읽으므로 함께 바꾼다 */
  const applyWait = (sec: number) => {
    const next = sec > 0 ? 3 : 0;
    setWaitLeadSec(next);
    setWaitTimerOn(next > 0);
    stRef.current.waitLeadSec = next;
    stRef.current.waitTimerOn = next > 0;
  };

  const jumpToLoopStart = () => {
    if (!playerRef.current || !stRef.current.ready) return;
    const cur = stRef.current;
    const to = cur.a != null ? cur.a : 0;
    if (cur.waitTimerOn && cur.playing) {
      startCountdownAndPlay(to);
    } else {
      seekGuardUntilRef.current = Date.now() + 400;
      try {
        playerRef.current.seekTo(to, true);
        setCurrentTime(to);
      } catch {
        /* ignore */
      }
    }
  };

  const createOrCuePlayer = (id: string, startSec: number) => {
    const win = window as YouTubePlayer;
    // M1A-2: iOS 앱은 원격 플레이어(ytBridge)라 YT 스크립트 준비를 기다리지 않는다
    const remote = shouldUseRemotePlayer();
    if (!remote && (!ytReadyRef.current || !win.YT || typeof win.YT.Player !== 'function')) {
      pendingLoadRef.current = { id, start: startSec };
      return;
    }
    if (playerRef.current && typeof playerRef.current.cueVideoById === 'function') {
      try {
        playerRef.current.cueVideoById({ videoId: id, startSeconds: startSec });
        return;
      } catch {
        /* fallback to new player */
      }
    }
    const epoch = ++youtubeEpoch.current;
    const current = () => epoch === youtubeEpoch.current;
    const events = {
      onReady() {
        if (!current()) return;
        stRef.current.ready = true;
        setReady(true);
        applyPlayerRate(stRef.current.rate);
        updateRateAvailability();
        if (startSec > 0 && playerRef.current?.seekTo) {
          playerRef.current.seekTo(startSec, true);
        }
        const dur = (playerRef.current?.getDuration && playerRef.current.getDuration()) || 0;
        stRef.current.duration = dur;
        setDuration(dur);
      },
      onStateChange(e: { data: number }) {
        if (!current()) return;
        const S = win.YT?.PlayerState || { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 };
        const wasPlaying = stRef.current.playing;
        const nowPlaying = e.data === S.PLAYING || e.data === S.BUFFERING;
        stRef.current.playing = nowPlaying;
        setPlaying(nowPlaying);
        if (e.data === S.PLAYING) {
          applyPlayerRate(stRef.current.rate);
          const dur = (playerRef.current?.getDuration && playerRef.current.getDuration()) || stRef.current.duration;
          stRef.current.duration = dur;
          setDuration(dur);
          updateRateAvailability();
        }
        if (e.data === S.ENDED && stRef.current.loopOn && stRef.current.a != null) {
          jumpToLoopStart();
          stRef.current.loops += 1;
          unsavedLoopsRef.current += 1;
          setLoops(stRef.current.loops);
          playerRef.current?.play();
        }
        if (wasPlaying && e.data === S.PAUSED) {
          scheduleAutoSave(1500);
        }
      },
      onPlaybackRateChange(e: { data: number }) {
        if (!current()) return;
        const nextR = Number(e.data);
        if (Number.isFinite(nextR) && Math.abs(nextR - stRef.current.rate) > 0.001) {
          stRef.current.rate = nextR;
          setRateState(nextR);
          markDirty({ rate: nextR });
        }
      },
      onError() {
        if (!current()) return;
        setSyncMsg({
          text: t('practice.embedBlocked'),
          err: true,
        });
      },
    };
    try {
      playerRef.current = createYouTubeEngine('player', id, startSec, remote, events);
    } catch {
      setSyncMsg({ text: t('practice.ytInitFailed'), err: true });
    }
  };

  const moveToMediaUrl = (id: string, history: boolean) => {
    if (!history) return;
    const search = new URLSearchParams(window.location.search);
    if (search.get('v') === id && !search.has('song')) return;
    const url = withScoreParams(buildPlayerResumeSearch({ videoId: id }));
    window.history.pushState(window.history.state, '', url);
  };

  const startSelection = async (keepYoutube: boolean, preserveUrl = false) => {
    const intent = ++selectionIntent.current;
    const sameAccount = selectionGuard();
    const intended = () => intent === selectionIntent.current && sameAccount();
    const pendingRecording = recordingFinishedRef.current;
    if (pendingRecording || takeUploadFinishedRef.current || takeRef.current) {
      playerRef.current?.pause();
      clearLoopCountdown();
      stopRecordingNow();
      await pendingRecording;
      await takeUploadFinishedRef.current;
      if (!intended()) return null;
      if (takeRef.current && !takeRef.current.done) {
        const discard = await confirmModal({
          title: t('practice.confirmRecDiscardTitle'), message: t('practice.confirmDiscardUnsavedRec'),
        });
        if (!discard || !intended()) return null;
      }
      if (takeRef.current?.url) URL.revokeObjectURL(takeRef.current.url);
      takeRef.current = null;
      setTakeState(null);
      setRecMsg({ text: '', err: false });
      setRecPopOpen(false);
      setTakeLimitModalOpen(false);
    }
    playerRef.current?.pause();
    clearLoopCountdown();
    recRequestRef.current++;
    stopRecordingNow();
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const op = ++songReqSeqRef.current;
    const current = selectionGuard();
    setSwitchingSong(true);
    try {
      await saveFinishedRef.current;
      if (!current()) return null;
      await saveProgressNow('auto', { preserveUrl });
      if (!current()) return null;
    } finally {
      setSwitchingSong(false);
    }
    flushPractice();
    const canCue = keepYoutube && Boolean(playerRef.current?.cueVideoById) && stRef.current.ready;
    if (!keepYoutube) disposeYoutube();
    const next = {
      ...stRef.current, videoId: null, song: null, ready: canCue, playing: false,
      a: null, b: null, loopOn: false, duration: 0, loops: 0, dirty: false,
    };
    stRef.current = next;
    setAvailRates([0.25, 0.5, 0.75, 1]);
    setReady(canCue);
    setPlaying(false);
    setSong(null);
    setPointA(null);
    setPointB(null);
    setLoopOn(false);
    setLoops(0);
    setDirty(false);
    setDuration(0);
    setCurrentTime(0);
    unsavedSecRef.current = 0;
    unsavedLoopsRef.current = 0;
    setSyncMsg({ text: '', err: false });
    return op;
  };

  const restoreMedia = (resolved: SongDto | null, params: ResumeParams | null, local?: unknown, limit = Infinity) => {
    const base = (params || resolved || local || {}) as Partial<ResumeParams & { pos: number | null }>;
    const validTime = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= limit;
    const a = validTime(base.a) ? base.a : null;
    const b = validTime(base.b) ? base.b : null;
    const nextRate = normalizePlaybackRate(base.rate);
    const loop = a != null && b != null && b > a;
    const rawStart = base.t ?? base.pos ?? 0;
    let start = Math.max(0, Math.min(limit, Number.isFinite(rawStart) ? rawStart : 0));
    if (loop && (start < a - 3 || start >= b)) start = a;
    startAtRef.current = start;
    Object.assign(stRef.current, { song: resolved, a, b, rate: nextRate, loopOn: loop });
    setSong(resolved);
    setPointA(a);
    setPointB(b);
    setRateState(nextRate);
    setLoopOn(loop);
    setCurrentTime(start);
    return { start, a, b, rate: nextRate };
  };

  const openSongById = async (id: string, opts?: { params?: ResumeParams | null; song?: SongDto | null; history?: boolean }) => {
    const op = await startSelection(true, opts?.history === false);
    if (op == null || op !== songReqSeqRef.current) return;
    const current = selectionGuard();
    moveToMediaUrl(id, opts?.history !== false);
    stRef.current.videoId = id;
    setVideoId(id);
    const local = json.get<unknown>(`ulp:v:${id}`, null);
    let resolved = opts?.song ?? null;
    if (!resolved && apiClient.isLoggedIn()) {
      setSyncMsg({ text: t('practice.checkingAccountRecord'), err: false });
      try {
        resolved = await apiClient.songs.byVideo(id);
        if (!current()) return;
        setSyncMsg({ text: t(resolved ? 'practice.accountRecordLoaded' : 'practice.notInAccount'), err: false });
      } catch (error) {
        if (!current()) return;
        setSyncMsg({ text: error instanceof Error ? error.message : t('practice.checkAccountRecordFailed'), err: true });
      }
    }
    const restored = restoreMedia(resolved, opts?.params ?? null, local);
    createOrCuePlayer(id, restored.start);
    applyPlayerRate(restored.rate);
    persistLocalSnapshot({ videoId: id, pos: restored.start, a: restored.a, b: restored.b, rate: restored.rate });
  };

  const restoreFromUrl = async () => {
    const q = new URLSearchParams(window.location.search);
    const params = ['a', 'b', 'r', 't'].some((name) => q.has(name)) ? {
      a: parseFiniteNum(q.get('a')), b: parseFiniteNum(q.get('b')),
      rate: parseFiniteNum(q.get('r')) || 1, t: parseFiniteNum(q.get('t')),
    } : null;
    // TX-1: 옛 TAB 곡 주소(?song=)는 더 열지 않는다. v가 없으면 빈 플레이어로 둔다
    const id = videoIdFrom(q.get('v') || '');
    if (id) await openSongById(id, { params, history: false });
    else if (stRef.current.videoId) {
      const op = await startSelection(false, true);
      if (op == null || op !== songReqSeqRef.current) return;
      setVideoId(null);
    }
  };

  // ---------- 배속 및 구간 조작 ----------
  const handleSetRate = (r: number) => {
    stRef.current.rate = r;
    setRateState(r);
    applyPlayerRate(r, true);
    markDirty({ rate: r });
  };

  const handleSetPoint = (which: 'a' | 'b', explicitTime?: number) => {
    if (!stRef.current.ready && explicitTime == null) return;
    setVideoLoopPoint(which, explicitTime);
  };

  const setVideoLoopPoint = (which: 'a' | 'b', explicitTime?: number, fresh = false) => {
    const cur = stRef.current;
    if (!cur.ready || cur.duration <= 0) return false;
    const time = Math.max(0, Math.min(round1(explicitTime ?? safePlayerTime()), cur.duration));
    const a = which === 'a' ? time : cur.a;
    const b = which === 'b' ? time : fresh ? null : cur.b;
    if ((fresh && cur.duration - time < MIN_LOOP_SEC) ||
        (a != null && b != null && round1(b - a) < MIN_LOOP_SEC)) {
      setMarkError(t('practice.loopMinGap'));
      return false;
    }
    cur.a = a;
    cur.b = b;
    const enableLoop = which === 'b' && explicitTime == null && a != null;
    if (enableLoop) {
      cur.loops = 0;
      setLoops(0);
    }
    cur.loopOn = a != null && b != null && (enableLoop || cur.loopOn);
    setPointA(a);
    setPointB(b);
    setLoopOn(cur.loopOn);
    setMarkError('');
    markDirty({ a, b });
    return true;
  };

  // 첫 클릭은 지연 없이 표시하고, 같은 지점의 연속 클릭만 되돌린다.
  const setConsolePoint = (point: 'a' | 'b') => {
    const current = selectionGuard();
    const cur = stRef.current;
    const { a, b, loopOn, loops } = cur;
    if (!setVideoLoopPoint(point)) return;
    // B 지정 직후 재생 감시기가 먼저 A로 이동하면 연속 클릭 복원이 불가능하다.
    if (point === 'b') seekGuardUntilRef.current = Math.max(seekGuardUntilRef.current, Date.now() + 400);
    const applied = { a: cur.a, b: cur.b, loopOn: cur.loopOn };
    return () => {
      const now = stRef.current;
      if (!current() || now.a !== applied.a || now.b !== applied.b || now.loopOn !== applied.loopOn) return;
      Object.assign(now, { a, b, loopOn, loops });
      setPointA(a);
      setPointB(b);
      setLoopOn(loopOn);
      setLoops(loops);
      markDirty({ a, b });
    };
  };

  const closeVideoSheet = () => {
    setVideoSheet(null);
    setSectionDraft(null);
    setMarkError('');
  };

  useEffect(() => {
    closeVideoSheet();
    setMarkPoint(null);
  }, [videoId, activeUid, effectiveView]);

  const armLoop = () => {
    closeVideoSheet();
    const cur = stRef.current;
    cur.loopOn = false;
    setLoopOn(false);
    clearLoopCountdown();
    if (cur.ready && !cur.playing) playerRef.current?.play();
    setMarkPoint('a');
    requestAnimationFrame(() => document.getElementById('markLoop')?.focus());
  };

  const handleMark = () => {
    if (!markPoint) {
      openLoopSheet();
    } else if (setVideoLoopPoint(markPoint, undefined, markPoint === 'a')) {
      setMarkPoint(markPoint === 'a' ? 'b' : null);
    }
  };

  const handleNudge = (which: 'a' | 'b', delta: number) => {
    const curVal = which === 'a' ? stRef.current.a : stRef.current.b;
    if (curVal != null) {
      handleSetPoint(which, curVal + delta);
    } else {
      // UXP D1: 미지정(--:--) 상태에서 +/- 버튼도 현재 재생 시간 지정으로 동작
      handleSetPoint(which);
    }
  };

  const handleToggleLoop = () => {
    const cur = stRef.current;
    if (!cur.ready || cur.a == null || cur.b == null || cur.a < 0 || cur.b <= cur.a || cur.b > cur.duration) return;
    const next = !cur.loopOn;
    stRef.current.loopOn = next;
    stRef.current.loops = 0;
    setLoopOn(next);
    setLoops(0);
    if (next) {
      const t = safePlayerTime();
      if (t < cur.a - 0.5 || t >= cur.b) {
        jumpToLoopStart();
      }
    }
  };

  const handleClearLoop = async () => {
    const currentSelection = selectionGuard();
    if (stRef.current.a != null || stRef.current.b != null) {
      const ok = await confirmModal({
        title: t('practice.confirmClearLoopTitle'),
        message: t('practice.clearLoopConfirm'),
      });
      if (!ok || !currentSelection()) return;
    }
    setMarkPoint(null);
    setMarkError('');
    stRef.current.a = null;
    stRef.current.b = null;
    stRef.current.loopOn = false;
    stRef.current.loops = 0;
    setPointA(null);
    setPointB(null);
    setLoopOn(false);
    setLoops(0);
    setSelectedPresetId('');
    markDirty({ a: null, b: null });
  };

  // ---------- 프리셋 및 드래그 핸들 (UI-2) ----------
  useEffect(() => {
    // 곡 전환 직후에는 앞 곡의 프리셋과 연속 누름을 사용하지 않는다.
    const token = ++presetReqSeqRef.current;
    lastStartRef.current = 0;
    setPresets([]);
    setSelectedPresetId('');
    if (!song || !apiClient.isLoggedIn()) return;
    apiClient.songs
      .listPresets(song.id)
      .then((res) => {
        if (token !== presetReqSeqRef.current) return;
        setPresets(res.presets || []);
      })
      .catch(() => {
        if (token !== presetReqSeqRef.current) return;
        setPresets([]);
      });
  }, [song?.id]);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, []);

  // 프리셋 저장은 브라우저 입력창 대신 모달로 이름을 받는다. 열린 곡 id를 기억해 곡이 바뀌면 모달을 그리지 않는다
  const handleSavePreset = () => {
    if (!song || pointA == null || pointB == null) return;
    setPresetDialogSongId(song.id);
  };

  // 취소는 열기 전 버튼(#btnSavePreset)으로, 저장 성공은 selectedPresetId가 생겨 바뀐 #btnUpdatePreset으로 포커스를 돌린다
  // 포커스는 렌더가 끝난 뒤(effect)에 옮긴다 — 새로 그려질 #btnUpdatePreset은 닫기 직후 DOM에 아직 없다
  const presetFocusIdRef = useRef<string | null>(null);
  const closePresetDialog = (focusId: 'btnSavePreset' | 'btnUpdatePreset' = 'btnSavePreset') => {
    presetFocusIdRef.current = focusId;
    setPresetDialogSongId(null);
  };
  useEffect(() => {
    if (presetDialogSongId != null || !presetFocusIdRef.current) return;
    const id = presetFocusIdRef.current;
    presetFocusIdRef.current = null;
    (document.getElementById(id) ?? document.getElementById('btnSavePreset'))?.focus();
  }, [presetDialogSongId, selectedPresetId]);

  /** 저장 성공이면 null, 실패면 모달에 보여 줄 문구. 같은 이름이면 기존 구간에 합친다(merge) */
  const submitPreset = async (name: string): Promise<string | null> => {
    if (!song || pointA == null || pointB == null) {
      setPresetDialogSongId(null);
      return null;
    }
    const token = ++presetReqSeqRef.current;
    try {
      const res = await apiClient.songs.putPreset(song.id, {
        name,
        a: pointA,
        b: pointB,
        rate,
        waitSec: waitLeadSec,
        merge: true,
      });
      if (token !== presetReqSeqRef.current) return null;
      setPresets((prev) => {
        const idx = prev.findIndex((p) => p.name === name);
        return idx >= 0 ? [...prev.slice(0, idx), res.preset, ...prev.slice(idx + 1)] : [...prev, res.preset];
      });
      setSelectedPresetId(res.preset.id);
      closePresetDialog('btnUpdatePreset');
      return null;
    } catch (err: any) {
      if (token !== presetReqSeqRef.current) return null;
      return err?.message || t('practice.presetSaveFailed');
    }
  };

  const handleUpdatePreset = async () => {
    if (!song || pointA == null || pointB == null || !selectedPresetId) return;
    const curPreset = presets.find((p) => p.id === selectedPresetId);
    if (!curPreset) return;
    const rangeStr = `${formatPlayerTime(pointA)}–${formatPlayerTime(pointB)}`;
    const currentSelection = selectionGuard();
    const ok = await confirmModal({
      title: t('practice.confirmPresetUpdateTitle'),
      message: t('practice.presetUpdateConfirm', { range: rangeStr }),
    });
    if (!ok || !currentSelection()) return;
    const token = ++presetReqSeqRef.current;
    try {
      const res = await apiClient.songs.putPreset(song.id, {
        name: curPreset.name,
        a: pointA,
        b: pointB,
        rate,
        waitSec: waitLeadSec,
        merge: false,
      });
      if (token !== presetReqSeqRef.current || !currentSelection()) return;
      setPresets((prev) => prev.map((p) => (p.id === selectedPresetId ? res.preset : p)));
    } catch (err: any) {
      if (token === presetReqSeqRef.current) window.alert(err.message || 'Error');
    }
  };

  const handleSelectPreset = (presetId: string) => {
    setMarkPoint(null);
    setMarkError('');
    setSelectedPresetId(presetId);
    const p = presets.find((it) => it.id === presetId);
    if (!p) return;
    setPointA(p.a);
    setPointB(p.b);
    stRef.current.a = p.a;
    stRef.current.b = p.b;
    if (p.rate) {
      handleSetRate(p.rate);
    }
    // DC-2: 고른 구간을 처음부터 반복한다. 재생 중이면 계속 재생한다
    stRef.current.loopOn = true;
    stRef.current.loops = 0;
    setLoopOn(true);
    setLoops(0);
    applyWait(p.waitSec);
    const resume = countdownTimerRef.current != null;
    clearLoopCountdown();
    if (playerRef.current && stRef.current.ready) {
      seekGuardUntilRef.current = Date.now() + 400;
      playerRef.current.seekTo(p.a, true);
      setCurrentTime(p.a);
      if (resume) playerRef.current.play();
    }
    markDirty({ a: p.a, b: p.b });
  };

  const handleDeletePreset = async () => {
    if (!song || !selectedPresetId) return;
    const currentSelection = selectionGuard();
    const ok = await confirmModal({
      title: t('practice.confirmPresetDeleteTitle'),
      message: t('practice.presetDeleteConfirm'),
      confirmLabel: t('practice.presetDelete'),
      danger: true,
    });
    if (!ok || !currentSelection()) return;
    const token = ++presetReqSeqRef.current;
    try {
      await apiClient.songs.deletePreset(song.id, selectedPresetId);
      if (token !== presetReqSeqRef.current || !currentSelection()) return;
      setPresets((prev) => prev.filter((p) => p.id !== selectedPresetId));
      const hadFocus = document.activeElement === document.getElementById('btnDeletePreset');
      setSelectedPresetId('');
      if (hadFocus) document.getElementById('btnSavePreset')?.focus();
    } catch (err: any) {
      if (token === presetReqSeqRef.current) window.alert(err.message || 'Error');
    }
  };

  // 막대 손잡이. 두 점은 1초 이상 떨어진다. 저장 예약은 손을 뗐을 때 한 번만 한다
  const movePoint = (which: 'a' | 'b', sec: number) => {
    const { a, b, duration: total } = stRef.current;
    const to = round1(sec);
    if (which === 'a') {
      const next = Math.max(0, b != null ? Math.min(to, round1(b - MIN_LOOP_SEC)) : Math.min(to, total));
      stRef.current.a = next;
      setPointA(next);
    } else {
      const next = Math.min(total, a != null ? Math.max(to, round1(a + MIN_LOOP_SEC)) : Math.max(to, 0));
      stRef.current.b = next;
      setPointB(next);
    }
  };

  const goPreset = (step: 1 | -1) => {
    if (presets.length < 2) return;
    const at = presets.findIndex((p) => p.id === selectedPresetId);
    const next = presets[at < 0 ? (step > 0 ? 0 : presets.length - 1) : (at + step + presets.length) % presets.length];
    handleSelectPreset(next.id);
    setToast(t(step > 0 ? 'practice.presetNextToast' : 'practice.presetPrevToast', { name: next.name }));
  };

  // `|<`: 구간 처음으로. 1초 안에 두 번 누르면 이전 프리셋
  const handleStart = () => {
    const now = Date.now();
    if (presets.length > 1 && lastStartRef.current && now - lastStartRef.current < 1000) {
      lastStartRef.current = 0;
      goPreset(-1);
      return;
    }
    lastStartRef.current = now;
    jumpToLoopStart();
  };

  // 메트로놈의 `|<`·`>|`: 저장한 마디 구간으로 같은 규칙을 쓴다
  const goSection = (step: 1 | -1): boolean => {
    const name = scoreTpRef.current?.act.stepSection(step);
    if (name == null) return false;
    setToast(t(step > 0 ? 'score.section.nextToast' : 'score.section.prevToast', { name }));
    return true;
  };
  const handleScoreStart = () => {
    const now = Date.now();
    const twice = lastStartRef.current > 0 && now - lastStartRef.current < 1000;
    lastStartRef.current = 0;
    if (twice && goSection(-1)) return;
    lastStartRef.current = now;
    scoreTpRef.current?.act.toLoopStart();
  };

  const updateSection = async (): Promise<string | null> => {
    const score = scoreTpRef.current;
    if (!score || score.loop.a == null || score.loop.b == null) return null;
    const currentSelection = selectionGuard();
    const ok = await confirmModal({
      title: t('score.section.updateTitle'),
      message: t('score.section.updateConfirm', { range: rangeText(score.loop.a, score.loop.b) }),
    });
    return ok && currentSelection() ? score.act.updateSection() : null;
  };
  const deleteSection = async (): Promise<string | null> => {
    const score = scoreTpRef.current;
    if (!score) return null;
    const currentSelection = selectionGuard();
    const ok = await confirmModal({
      title: t('score.section.delete'),
      message: t('score.section.deleteConfirm'),
      confirmLabel: t('practice.presetDelete'),
      danger: true,
    });
    if (!ok || !currentSelection()) return null;
    const failed = await score.act.deleteSection();
    // 누른 삭제 버튼은 사라진다
    if (failed === null) document.getElementById('scoreSectionNew')?.focus();
    return failed;
  };

  const finishRecording = () => {
    // 재생을 멈춘 뒤 도착한 마이크 권한 응답으로 녹음을 시작하지 않는다.
    recRequestRef.current++;
    stopRecordingNow();
  };

  const handleTogglePlay = () => {
    if (countdownTimerRef.current) {
      clearLoopCountdown();
      finishRecording();
      return;
    }
    if (!playerRef.current || !stRef.current.ready) return;
    if (stRef.current.playing) {
      playerRef.current.pause();
      finishRecording(); // DC-2: 멈추면 녹음도 저장하고 끝낸다
    } else {
      const { a, b, loopOn: looping } = stRef.current;
      const at = safePlayerTime();
      if (looping && a != null && b != null && (at < a || at >= b)) {
        seekGuardUntilRef.current = Date.now() + 400;
        playerRef.current.seekTo(a, true);
        setCurrentTime(a);
      }
      playerRef.current.play();
    }
  };

  // 메트로놈의 ▶도 YOUTUBE처럼 멈추면 녹음을 저장하고 끝낸다
  const toggleScorePlay = () => {
    const score = scoreTpRef.current;
    if (!score) return;
    score.act.togglePlay();
    if (score.running) finishRecording();
  };

  const handleSkip = (deltaSec: number) => {
    if (!playerRef.current || !stRef.current.ready) return;
    seekGuardUntilRef.current = Date.now() + 300;
    const target = Math.max(0, safePlayerTime() + deltaSec);
    playerRef.current.seekTo?.(target, true);
    setCurrentTime(target);
  };

  // ---------- 녹음 및 Google Drive 기본 연결 / 1곡 제한 교체 모달 ----------
  const recStopRef = useRef<{ elapsedMs: number; discard: boolean } | null>(null);
  const stopRecordingNow = (discard = false) => {
    if (mrRef.current && mrRef.current.state !== 'inactive') {
      try {
        recStopRef.current = { elapsedMs: Date.now() - recStartedAtRef.current, discard };
        mrRef.current.stop();
      } catch {
        /* ignore */
      }
    }
  };

  const targetSongMatches = (take: PendingTakeState) => take.song
    ? take.song.id === stRef.current.song?.id
    : Boolean(take.videoId && stRef.current.videoId === take.videoId);

  const uploadTakeNow = async (opts?: { replaceOldSongTakes?: boolean; targetTake?: PendingTakeState }) => {
    const tk = opts?.targetTake || takeRef.current;
    if (!tk || tk.done || uploadingRef.current) return;
    const generation = auth.getSessionGeneration();
    const sameAccount = () => tk.uid === (auth.getUser()?.id ?? null) && generation === auth.getSessionGeneration();
    if (!sameAccount()) return;
    if (!apiClient.isLoggedIn()) {
      setRecMsg({ text: t('practice.recLoginPrompt'), err: true });
      return;
    }

    let finishUpload: () => void = () => undefined;
    takeUploadFinishedRef.current = new Promise((resolve) => { finishUpload = resolve; });
    uploadingRef.current = true;
    setUploadingTake(true);
    setRecMsg({ text: t('practice.recUploading'), err: false });

    try {
      let targetSong = tk.song;
      if (!targetSong && tk.videoId && stRef.current.videoId === tk.videoId) {
        targetSong = await ensureAccountSong();
        tk.song = targetSong;
      }
      if (!targetSong) {
        throw new Error(t('practice.errNoSongInfo'));
      }

      if (!sameAccount()) return;
      const uploaded = await apiClient.takes.upload(
        {
          songId: targetSong.id,
          date: tk.date,
          recordedAt: tk.recordedAt,
          a: tk.a,
          b: tk.b,
          rate: tk.rate,
          durationSec: tk.seconds,
          mime: tk.mime,
          replaceOldSongTakes: opts?.replaceOldSongTakes === true ? true : undefined,
        },
        tk.blob
      );

      if (!sameAccount() || takeRef.current !== tk) return;
      const nextTake: PendingTakeState = {
        ...tk,
        song: targetSong,
        done: true,
        serverTake: uploaded,
      };
      takeRef.current = nextTake;
      setTakeState(nextTake);
      setTakeLimitModalOpen(false);
      setSrReloadKey((k) => k + 1);
      setRecMsg({
        text: opts?.replaceOldSongTakes
          ? t('practice.recReplaceSaved', { time: tk.time, sec: formatPlayerTime(tk.seconds) })
          : t('practice.recSaved', { time: tk.time, sec: formatPlayerTime(tk.seconds) }),
        err: false,
      });
    } catch (e: any) {
      if (!sameAccount() || takeRef.current !== tk) return;
      if (e && e.status === 403 && e.code === 'FREE_TAKE_SONG_LIMIT_EXCEEDED') {
        const limitNum = Number((e.data as any)?.detail?.limit) || 2;
        setTakeLimitCount(limitNum);
        setTakeLimitModalOpen(true);
        setRecMsg({
          text:
            e.message ||
            t('practice.recFreePlanLimit', { limit: limitNum }),
          err: true,
        });
      } else if (e && e.status === 404) {
        const clearedTake: PendingTakeState = { ...tk, song: null };
        takeRef.current = clearedTake;
        setTakeState(clearedTake);
        if (targetSongMatches(tk)) {
          stRef.current.song = null;
          setSong(null);
        }
        setRecMsg({ text: t('practice.recDeletedFromAccount'), err: true });
      } else {
        setRecMsg({ text: (e && e.message) || t('practice.recUploadFailed'), err: true });
      }
    } finally {
      uploadingRef.current = false;
      takeUploadFinishedRef.current = null;
      finishUpload();
      setUploadingTake(false);
    }
  };

  const handleConnectDriveFromPlayer = async () => {
    if (!apiClient.isLoggedIn()) {
      setRecMsg({ text: t('practice.loginGoogleFirst'), err: true });
      return;
    }
    setBusyDriveConnect(true);
    setRecMsg({ text: t('practice.connectingDrive'), err: false });
    try {
      await drive.enableDriveStorage();
      await auth.fetchMe();
      setTakeLimitModalOpen(false);
      setRecMsg({
        text: t('practice.driveConnected'),
        err: false,
      });
      if (takeRef.current && !takeRef.current.done) {
        await uploadTakeNow({ targetTake: takeRef.current });
      }
    } catch (err: any) {
      setRecMsg({
        text: (err && err.message) || t('practice.driveConnectFailed'),
        err: true,
      });
    } finally {
      setBusyDriveConnect(false);
    }
  };

  const startRecordingNow = async () => {
    if (mrRef.current || !stRef.current.videoId) return;
    const selection = selectionGuard();
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof window.MediaRecorder === 'undefined'
    ) {
      setRecMsg({ text: t('practice.recNotSupported'), err: true });
      return;
    }
    if (
      takeRef.current &&
      !takeRef.current.done &&
      !(await confirmModal({
        title: t('practice.confirmRecDiscardTitle'),
        message: t('practice.confirmDiscardUnsavedRec'),
      }))
    ) {
      return;
    }

    if (recNavigationReleaseRef.current || !selection()) return;
    const request = ++recRequestRef.current;
    const requestUid = auth.getUser()?.id || null;
    const requestGeneration = auth.getSessionGeneration();
    const releaseLock = blockNativeNavigation();
    const releaseNavigation = () => {
      releaseLock();
      if (recNavigationReleaseRef.current === releaseNavigation) recNavigationReleaseRef.current = null;
    };
    recNavigationReleaseRef.current = releaseNavigation;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e: any) {
      releaseNavigation();
      if (request !== recRequestRef.current || !selection()) return;
      setRecMsg({
        text:
          e && e.name === 'NotAllowedError'
            ? t('practice.micPermissionNeeded')
            : t('practice.micOpenFailed'),
        err: true,
      });
      return;
    }

    if (request !== recRequestRef.current || requestGeneration !== auth.getSessionGeneration() || !selection()) {
      stream.getTracks().forEach(track => track.stop());
      releaseNavigation();
      return;
    }
    const supportedMime =
      REC_TYPES.find((t) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t)) ||
      '';
    let mr: MediaRecorder;
    try {
      mr = new MediaRecorder(stream, {
        audioBitsPerSecond: 128000,
        ...(supportedMime ? { mimeType: supportedMime } : {}),
      });
    } catch (error) {
      stream.getTracks().forEach(track => track.stop());
      releaseNavigation();
      setRecMsg({ text: t('practice.micOpenFailed'), err: true });
      return;
    }

    chunksRef.current = [];
    recStopRef.current = null;
    const score = scoreTpRef.current;
    recScoreContextRef.current = score ? `${sectionText(score).range} · ♩ ${score.bpm}` : null;
    streamRef.current = stream;
    recMetaRef.current = {
      videoId: stRef.current.videoId,
      uid: requestUid,
      song: stRef.current.song,
      date: getTodayStr(),
      time: getNowHhMm(),
      a: stRef.current.a,
      b: stRef.current.b,
      rate: stRef.current.rate,
      recordedAt: new Date().toISOString(),
      presetName: presetNameRef.current ?? t('practice.fullSong'),
    };

    mr.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    let finishRecording: () => void = () => undefined;
    recordingFinishedRef.current = new Promise((resolve) => { finishRecording = resolve; });
    const markRecordingFinished = () => {
      recordingFinishedRef.current = null;
      finishRecording();
      releaseNavigation();
    };

    mr.onstop = () => {
      const mime = (mr.mimeType || supportedMime || 'audio/webm').split(';')[0];
      const stop = recStopRef.current;
      recStopRef.current = null;
      const elapsedMs = stop?.elapsedMs ?? Date.now() - recStartedAtRef.current;
      const seconds = Math.round(elapsedMs / 1000);
      const blob = new Blob(chunksRef.current, { type: mime });
      stream.getTracks().forEach((tr) => tr.stop());
      mrRef.current = null;
      streamRef.current = null;
      chunksRef.current = [];
      setRecording(false);
      setRecElapsedSec(0);

      const meta = recMetaRef.current;
      recMetaRef.current = null;
      if (!meta || requestGeneration !== auth.getSessionGeneration() || requestUid !== (auth.getUser()?.id ?? null)) {
        markRecordingFinished();
        return;
      }

      if (stop?.discard || elapsedMs < 1000) {
        if (!stop?.discard) setRecMsg({ text: t('practice.recordingTooShort'), err: true });
        markRecordingFinished();
        return;
      }

      if (takeRef.current?.url) {
        try {
          URL.revokeObjectURL(takeRef.current.url);
        } catch {
          /* ignore */
        }
      }
      const nextUrl = URL.createObjectURL(blob);
      const createdTake: PendingTakeState = {
        blob,
        url: nextUrl,
        mime,
        seconds,
        done: false,
        ...meta,
      };
      takeRef.current = createdTake;
      setTakeState(createdTake);
      void uploadTakeNow({ targetTake: createdTake }).finally(markRecordingFinished);
    };

    mrRef.current = mr;
    recStartedAtRef.current = Date.now();
    setRecording(true);
    setRecElapsedSec(0);
    try { mr.start(1000); }
    catch (error) {
      stream.getTracks().forEach(track => track.stop());
      mrRef.current = null;
      streamRef.current = null;
      recMetaRef.current = null;
      setRecording(false);
      markRecordingFinished();
      setRecMsg({ text: t('practice.micOpenFailed'), err: true });
      return;
    }
    setRecMsg({ text: '', err: false }); // WF-2: 녹음 중 표시는 버튼(■ 시간)이 맡는다
    setRecPopOpen(false);
    setRecInfoOpen(false);
  };

  const recPopVisible = recPopOpen && Boolean(recMsg.text || (take && !recording) || recInfoOpen);
  const closeRecPop = (refocus: boolean) => {
    setRecPopOpen(false);
    setRecInfoOpen(false);
    setRecMsg({ text: '', err: false });
    if (refocus) (recPopTrigger.current ?? document.getElementById('recBtn'))?.focus();
    recPopTrigger.current = null;
  };
  // 상태 글자(Drive 연동/미연결 · 방금 녹음)를 누르면 팝오버를 열고 닫는다
  const toggleRecPop = (withInfo: boolean) => {
    if (recPopVisible && recInfoOpen === withInfo) {
      closeRecPop(false);
      return;
    }
    recPopTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRecInfoOpen(withInfo);
    setRecPopOpen(true);
  };
  useEffect(() => {
    if (!recPopVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const waitingOnDialog = Array.from(document.querySelectorAll('dialog[open], [aria-modal="true"]'))
        .some((dialog) => dialog.getClientRects().length > 0);
      if (!waitingOnDialog) closeRecPop(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [recPopVisible]);

  const handleToggleRec = () => {
    if (mrRef.current) stopRecordingNow();
    else void startRecordingNow();
  };

  // ---------- 곡 목록(인라인 선택 폴더 + 서랍 공용) ----------
  // 곡·분류를 한 요청 세대로 묶는다. silent: 이미 성공한 목록은 그대로 두고 조용히 다시 읽는다
  const loadSongList = async (opts?: { silent?: boolean }) => {
    const myUid = auth.getUser()?.id ?? null;
    if (!apiClient.isLoggedIn() || !myUid) {
      songsListReqSeqRef.current++;
      setSongsList(null);
      setPinnedFolders([]);
      setSongsErr('');
      setListStatus('idle');
      setListUid(null);
      return;
    }
    const mySeq = ++songsListReqSeqRef.current;
    const read = { since: saveSeq.current, applied: [] as SavedPractice[] };
    listRead.current = read;
    const generation = auth.getSessionGeneration();
    const currentList = () => mySeq === songsListReqSeqRef.current &&
      auth.getUser()?.id === myUid && generation === auth.getSessionGeneration();
    const categoryEpoch = categoryOrderEpoch.current;
    if (!opts?.silent || listStatusRef.current !== 'success') {
      setSongsList(null);
      setSongsErr('');
      setListStatus('loading');
      setListUid(myUid);
    }
    try {
      // LB-3: 참조 폴더 실패는 내 목록과 격리한다(참조만 빈 목록)
      const [list, cats, pinned] = await Promise.all([
        apiClient.songs.list(),
        apiClient.categories.list(),
        apiClient.pinnedFolders.list().catch((): PinnedFolderDto[] | null => null),
      ]);
      if (!currentList()) return;
      if (!categoryOrderPending.current && categoryEpoch === categoryOrderEpoch.current) setCategories(cats);
      pendingPractice.current = pendingPractice.current.filter(x => x.seq > read.since);
      setSongsList(applyPractice(list, read.applied));
      if (pinned) setPinnedFolders(pinned);
      else if (!opts?.silent || listStatusRef.current !== 'success') setPinnedFolders([]);
      setSongsErr('');
      setListStatus('success');
      setListUid(myUid);
      // 홈에서 넘어온 분류 선택(성공 확인 뒤 소비). 조회 실패는 삭제로 보지 않는다
      const wanted = pendingCategoryRef.current;
      const known = (id: string) => cats.some((c) => c.id === id);
      if (wanted) {
        pendingCategoryRef.current = '';
        if (known(wanted)) {
          setSelectedFolderId(wanted);
          setFolderNotice('');
        } else {
          setSelectedFolderId(ALL_FOLDER);
          setFolderNotice(t('practice.folderMissing'));
        }
      } else {
        const sel = selectedFolderRef.current;
        // 아티스트별 가상 폴더는 분류가 아니다 — 곡이 사라지면 렌더 시점에 전체로 정규화한다
        if (
          sel !== ALL_FOLDER &&
          sel !== UNCATEGORIZED_FOLDER &&
          !sel.startsWith(ARTIST_FOLDER_PREFIX) &&
          !sel.startsWith(CHANNEL_FOLDER_PREFIX) &&
          !sel.startsWith(PINNED_FOLDER_PREFIX) &&
          !known(sel)
        ) {
          setSelectedFolderId(ALL_FOLDER);
          setFolderNotice(t('practice.folderMissing'));
        }
      }
    } catch (e: any) {
      if (!currentList()) return;
      if (opts?.silent && listStatusRef.current === 'success') return;
      setSongsList([]);
      setSongsErr((e && e.message) || t('practice.songsLoadFailed'));
      setListStatus('error');
      setListUid(myUid);
    } finally {
      if (listRead.current === read) listRead.current = null;
    }
  };

  const openDrawer = () => {
    flushPractice();
    setLibOpen(true);
    void loadSongList({ silent: true });
  };

  const closeDrawer = () => {
    cancelDrag();
    setLibOpen(false);
    setDrawerEditing(false);
    setInlineEditKey(null);
    setUrlError(false);
  };

  const toggleFolder = (folderId: string, allIds: string[]) => {
    setOpenFolders(() => {
      const next = new Set(effectiveOpen ? allIds.filter((id) => effectiveOpen.has(id)) : allIds);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  // 현재 곡 분류 켜고 끄기. 응답에서 categoryIds만 반영한다(재생 위치 등은 화면 상태가 최신)
  const toggleSongCategory = async (categoryId: string) => {
    const cur = stRef.current.song;
    if (!cur) return;
    const ids = cur.categoryIds || [];
    const nextIds = ids.includes(categoryId) ? ids.filter((x) => x !== categoryId) : [...ids, categoryId];
    // 먼저 화면에 반영하고, 실패하면 되돌린다
    const apply = (next: string[]) => {
      if (stRef.current.song && stRef.current.song.id === cur.id) {
        const merged = { ...stRef.current.song, categoryIds: next };
        stRef.current.song = merged;
        setSong(merged);
      }
      setSongsList((prev) => (prev ? prev.map((x) => (x.id === cur.id ? { ...x, categoryIds: next } : x)) : prev));
    };
    apply(nextIds);
    setCatSaving(true);
    try {
      const updated = await apiClient.songs.update(cur.id, { categoryIds: nextIds });
      if (updated && Array.isArray(updated.categoryIds)) apply(updated.categoryIds);
    } catch (e: any) {
      apply(ids);
      setSyncMsg({ text: (e && e.message) || t('practice.categorySaveFailed'), err: true });
    } finally {
      setCatSaving(false);
    }
  };

  // ---------- SL-1: 곡 제목·분류 수정, 곡 삭제, 분류 추가·이름 변경·삭제 ----------
  const sameUid = (uid: string | null) => (auth.getUser()?.id ?? null) === uid;

  // 곡 하나의 바뀐 칸을 목록과 현재 곡에 함께 반영한다
  const applySongPatch = (id: string, patch: Partial<Pick<SongDto, 'title' | 'artist' | 'categoryIds' | 'status' | 'statusCode' | 'memo'>>) => {
    if (stRef.current.song && stRef.current.song.id === id) {
      const merged = { ...stRef.current.song, ...patch };
      stRef.current.song = merged;
      setSong(merged);
    }
    setSongsList((prev) => (prev ? prev.map((x) => (x.id === id ? { ...x, ...patch } : x)) : prev));
  };

  /** 제목·아티스트·분류 저장. 실패 문구를 돌려주고, 성공·계정 변경이면 null */
  const saveSongEdit = async (
    id: string,
    patch: SongEditPatch
  ): Promise<string | null> => {
    const myUid = auth.getUser()?.id ?? null;
    const generation = auth.getSessionGeneration();
    const current = () => sameUid(myUid) && generation === auth.getSessionGeneration();
    if (!myUid || myUid !== activeUid) return null;
    try {
      const updated = await apiClient.songs.update(id, patch);
      if (!current()) return null;
      const next: Partial<SongDto> = {};
      if (patch.title !== undefined) next.title = updated?.title || patch.title;
      if (patch.artist !== undefined) next.artist = updated?.artist ?? patch.artist;
      if (patch.categoryIds !== undefined) {
        next.categoryIds = updated && Array.isArray(updated.categoryIds) ? updated.categoryIds : patch.categoryIds;
      }
      applySongPatch(id, next);
      return null;
    } catch (e: any) {
      if (!current()) return null;
      return (e && e.message) || t('practice.songSaveFailed');
    }
  };

  const savePlayerField = async (id: string, patch: SongEditPatch) => {
    const current = selectionGuard();
    const err = await saveSongEdit(id, patch);
    if (current() && stRef.current.song?.id === id) setSyncMsg({ text: err || '', err: Boolean(err) });
    return !err;
  };

  /** 곡 삭제(기록 화면과 같은 확인 문구). 취소 = '', 실패 = 문구, 성공·계정 변경 = null */
  const deleteSong = async (s: SongDto): Promise<string | null> => {
    const myUid = auth.getUser()?.id ?? null;
    const impact = await apiClient.community.shareImpactOrNull({ songId: s.id });
    if (!sameUid(myUid)) return null;
    const ok = await confirmModal({
      title: t('practice.confirmDeleteTitle'),
      message: deleteConfirmText('song', impact),
      confirmLabel: t('practice.songDelete'),
      danger: true,
    });
    if (!ok || !sameUid(myUid)) return '';
    try {
      await apiClient.songs.remove(s.id);
    } catch (e: any) {
      return (e && e.message) || t('practice.songDeleteFailed');
    }
    if (!sameUid(myUid)) return null;
    setSongsList((prev) => (prev ? prev.filter((x) => x.id !== s.id) : prev));
    if (stRef.current.song && stRef.current.song.id === s.id) {
      // YouTube 영상은 계정 곡을 삭제해도 재생할 수 있다.
      stRef.current.song = null;
      setSong(null);
      setSyncMsg({ text: t('practice.songDeleted'), err: false });
      setToast(t('practice.songDeleted'));
    }
    return null;
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = catNewName.trim();
    if (!name) {
      setCatErr(t('practice.catNameRequired'));
      return;
    }
    const myUid = auth.getUser()?.id ?? null;
    setCatSaving(true);
    setCatErr('');
    try {
      const created = await apiClient.categories.create(name);
      if (!sameUid(myUid)) return;
      if (created) setCategories((prev) => [...prev, created]);
      setCatNewName('');
    } catch (err: any) {
      if (sameUid(myUid)) setCatErr((err && err.message) || t('practice.catSaveFailed'));
    } finally {
      setCatSaving(false);
    }
  };

  /** 분류 이름 변경. 실패 문구 또는 null */
  const renameCategory = async (id: string, name: string): Promise<string | null> => {
    const myUid = auth.getUser()?.id ?? null;
    try {
      const updated = await apiClient.categories.update(id, { name });
      if (!sameUid(myUid)) return null;
      setCategories((prev) => prev.map((c) => (c.id === id ? updated || { ...c, name } : c)));
      return null;
    } catch (e: any) {
      return (e && e.message) || t('practice.catSaveFailed');
    }
  };

  /** 분류 삭제: 서버가 곡 연결만 지우고 곡은 남긴다(FK CASCADE). 화면도 같은 규칙으로 뗀다 */
  const removeCategory = async (id: string): Promise<string | null> => {
    const myUid = auth.getUser()?.id ?? null;
    try {
      await apiClient.categories.remove(id);
    } catch (e: any) {
      return (e && e.message) || t('practice.catSaveFailed');
    }
    if (!sameUid(myUid)) return null;
    const strip = (x: SongDto) =>
      (x.categoryIds || []).includes(id) ? { ...x, categoryIds: (x.categoryIds || []).filter((c) => c !== id) } : x;
    setCategories((prev) => prev.filter((c) => c.id !== id));
    setSongsList((prev) => (prev ? prev.map(strip) : prev));
    if (stRef.current.song) {
      const next = strip(stRef.current.song);
      if (next !== stRef.current.song) {
        stRef.current.song = next;
        setSong(next);
      }
    }
    return null;
  };

  // ---------- 초기화, YouTube API 로드, 인터벌, 키보드 단축키 ----------
  useEffect(() => {
    document.title = t('practice.documentTitle');
    const win = window as YouTubePlayer;
    const prevReady = win.onYouTubeIframeAPIReady;

    // M1A-2: 원격 플레이어(iOS 앱)는 iframe_api를 넣지 않는다. 첫 영상은 createOrCuePlayer 원격 분기로 바로 간다
    if (!shouldUseRemotePlayer()) {
      win.onYouTubeIframeAPIReady = () => {
        ytReadyRef.current = true;
        if (typeof prevReady === 'function') prevReady();
        if (pendingLoadRef.current) {
          const p = pendingLoadRef.current;
          pendingLoadRef.current = null;
          createOrCuePlayer(p.id, p.start);
        }
      };

      if (win.YT && typeof win.YT.Player === 'function') {
        ytReadyRef.current = true;
      } else if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        s.onload = () => {
          if (!ytReadyRef.current && win.YT && typeof win.YT.Player === 'function') {
            win.onYouTubeIframeAPIReady?.();
          }
        };
        s.onerror = () => {
          if (!stRef.current.videoId) return;
          setSyncMsg((previous) => previous.text ? previous : { text: t('practice.ytLoadFailed'), err: true });
        };
        document.head.appendChild(s);
      }
    }

    let mounted = true;
    const onPopState = () => {
      if (window.location.pathname !== '/practice.html') return;
      void restoreFromUrl();
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener(DEEP_LINK_EVENT, onPopState);
    void (async () => {
      await auth.getAccessToken();
      if (!mounted) return;
      const u = auth.getUser();
      lastUidRef.current = u?.id ?? null;
      await restoreFromUrl();
      if (!mounted) return;
      const me = auth.getMe();
      if (me && !me.migratedLocalAt && lastUidRef.current && !migrationAttemptedRef.current[lastUidRef.current]) {
        migrationAttemptedRef.current[lastUidRef.current] = true;
        apiClient
          .runLocalMigration()
          .then((r) => {
            if (!r) return;
            if (r.status === 'done') {
              setSyncMsg({ text: t('practice.migratedCount', { count: r.created }), err: false });
              void loadSongList({ silent: true });
            } else if (r.status === 'failed') {
              setSyncMsg({ text: r.message, err: true });
            }
          })
          .catch((err: any) => {
            setSyncMsg({ text: (err && err.message) || t('practice.migrateFailed'), err: true });
          });
      }
    })();

    // 50ms 재생·구간 반복 감시 타이머
    let lastBarUpdate = 0;
    let lastTick = Date.now();
    const loopInterval = window.setInterval(() => {
      const now = Date.now();
      const cur = stRef.current;
      if (playerRef.current && cur.ready && cur.playing) {
        unsavedSecRef.current += Math.min(2, (now - lastTick) / 1000);
        const t = safePlayerTime();
        if (cur.loopOn && cur.a != null && cur.b != null && cur.b > cur.a && cur.b <= cur.duration && now > seekGuardUntilRef.current && t >= cur.b) {
          jumpToLoopStart();
          cur.loops += 1;
          unsavedLoopsRef.current += 1;
          setLoops(cur.loops);
        }
        if (now - lastBarUpdate > 250 && !seekingRef.current) {
          lastBarUpdate = now;
          setCurrentTime(t);
        }
      }
      if (mrRef.current) {
        const sec = (now - recStartedAtRef.current) / 1000;
        if (sec >= REC_MAX_SEC) {
          stopRecordingNow();
        } else {
          setRecElapsedSec(sec);
        }
      }
      lastTick = now;
    }, 50);

    // 30초 자동 저장 타이머
    const autoSaveInterval = window.setInterval(() => {
      if (stRef.current.playing) {
        void saveProgressNow('auto');
      }
    }, AUTOSAVE_MS);

    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        void saveProgressNow('auto', { keepalive: true });
      }
    };
    const onPageHide = () => {
      void saveProgressNow('auto', { keepalive: true });
      clearLoopCountdown();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (mrRef.current || uploadingRef.current || (takeRef.current && !takeRef.current.done)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('dialog[open]') || target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(target.tagName))) return;
      if (e.key === 'Escape') {
        setLibOpen(false);
        setTakeLimitModalOpen(false);
        return;
      }
      const keyMap: Record<string, () => void> = {
        Space: handleTogglePlay,
        Digit1: () => handleSetRate(0.25),
        Digit2: () => handleSetRate(0.5),
        Digit3: () => handleSetRate(0.75),
        Digit4: () => handleSetRate(1),
        BracketLeft: () => handleSetPoint('a'),
        BracketRight: () => handleSetPoint('b'),
        KeyL: handleToggleLoop,
        KeyR: jumpToLoopStart,
        ArrowLeft: () => handleSkip(-5),
        ArrowRight: () => handleSkip(5),
        KeyS: () => void saveProgressNow('manual'),
        KeyM: handleToggleRec,
      };
      // SC-6: SCORES 탭 메트로놈 모드에서는 같은 키가 악보 기준으로 동작한다(속도 1~4는 영상 전용이라 쓰지 않는다)
      const sc = scoreTpRef.current;
      const scoreMap: Record<string, () => void> | null = sc ? {
        Space: toggleScorePlay,
        BracketLeft: () => sc.act.setPoint('a'),
        BracketRight: () => sc.act.setPoint('b'),
        KeyL: sc.act.toggleLoop,
        KeyR: sc.act.toLoopStart,
        ArrowLeft: sc.act.prev,
        ArrowRight: sc.act.next,
        KeyS: keyMap.KeyS,
        KeyM: keyMap.KeyM,
      } : null;
      const fn = scoreMap ? scoreMap[e.code] : keyMap[e.code];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };

    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      mounted = false;
      ++songReqSeqRef.current;
      ++selectionIntent.current;
      win.onYouTubeIframeAPIReady = prevReady;
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener(DEEP_LINK_EVENT, onPopState);
      clearLoopCountdown();
      recMetaRef.current = null;
      disposeYoutube();
      window.clearInterval(loopInterval);
      window.clearInterval(autoSaveInterval);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('keydown', onKeyDown);
      recRequestRef.current++;
      recNavigationReleaseRef.current?.();
      stopRecordingNow();
      if (takeRef.current?.url) {
        try {
          URL.revokeObjectURL(takeRef.current.url);
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  // 계정 전환 / 로그아웃 감지 (주니어 체크리스트 28·51행)
  useEffect(() => {
    if (activeUid === lastUidRef.current) return;
    lastUidRef.current = activeUid;
    pendingPractice.current = [];
    listRead.current = null;
    setSmartPasteRaw(null);
    songReqSeqRef.current++;
    songsListReqSeqRef.current++;
    orderSeqRef.current++;
    categoryOrderEpoch.current++;
    categoryOrderPending.current = false;
    dragRef.current?.();
    dragRef.current = null;
    setOrderDraft(null);
    setOrderSaving(false);
    setOrderErr('');
    clearLoopCountdown();
    recRequestRef.current++;
    recMetaRef.current = null;
    stopRecordingNow();
    recNavigationReleaseRef.current?.();
    if (takeRef.current?.url) URL.revokeObjectURL(takeRef.current.url);
    takeRef.current = null;
    setTakeState(null);
    setRecMsg({ text: '', err: false });
    setTakeLimitModalOpen(false);
    ++selectionIntent.current;
    stRef.current.song = null;
    unsavedSecRef.current = 0;
    unsavedLoopsRef.current = 0;
    setDirty(false);
    setSong(null);
    setSongsList(null);
    setSongsErr('');
    if (activeUid && stRef.current.videoId) {
      const vid = stRef.current.videoId;
      const mySeq = ++songReqSeqRef.current;
      apiClient.songs
        .byVideo(vid)
        .then((fetched) => {
          if (mySeq !== songReqSeqRef.current || auth.getUser()?.id !== activeUid || stRef.current.videoId !== vid) {
            return;
          }
          stRef.current.song = fetched;
          setSong(fetched);
          setSyncMsg({ text: fetched ? t('practice.accountRecordLoaded') : t('practice.notInAccount'), err: false });
        })
        .catch((e: any) => {
          if (mySeq !== songReqSeqRef.current || auth.getUser()?.id !== activeUid || stRef.current.videoId !== vid) {
            return;
          }
          setSyncMsg({ text: (e && e.message) || t('practice.checkAccountRecordFailed'), err: true });
        });
    }
  }, [activeUid]);

  useEffect(() => {
    setCategories([]);
    setCatPopOpen(false);
    setSelectedFolderId(ALL_FOLDER);
    setFolderNotice('');
    pinnedDetailSeqRef.current++;
    setPinnedFolders([]);
    setPinnedDetail(null);
    setPinnedDetailErr(null);
    setRefMsg(null);
    setListEditing(false);
    setEditSongId(null);
    setDrawerEditing(false);
    setInlineEditKey(null);
    setBulkTitleOpen(false);
    setConfirmState((prev) => {
      if (prev) prev.resolve(false);
      return null;
    });
    setCatEditing(false);
    setCatEditId(null);
    setCatNewName('');
    setCatErr('');
    setSwitchingSong(false);
    if (pendingCategoryRef.current === null) pendingCategoryRef.current = takeOpenCategory();
    // 로그인 상태면 영상이 없어도 곡 목록을 읽는다. guest·로그아웃은 loadSongList가 idle로 초기화
    void loadSongList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUid]);

  // 곡이 바뀌면 분류 팝업은 닫는다
  useEffect(() => {
    setCatPopOpen(false);
  }, [song?.id]);

  useEffect(() => {
    if (catPopOpen) return;
    setCatEditing(false);
    setCatEditId(null);
    setCatNewName('');
    setCatErr('');
  }, [catPopOpen]);

  useEffect(() => {
    if (!catPopOpen) return;
    const closeCategory = () => {
      setCatPopOpen(false);
      document.getElementById('playerMoreBtn')?.focus();
    };
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest('[data-pp-dialog]')) return;
      if (catWrapRef.current && !catWrapRef.current.contains(target as Node)) closeCategory();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as Element | null)?.closest?.('[data-pp-dialog]')) return;
      closeCategory();
    };
    document.getElementById('songCatPop')?.focus();
    document.addEventListener('click', handleOutsideClick, true);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('click', handleOutsideClick, true);
      document.removeEventListener('keydown', handleKey);
    };
  }, [catPopOpen]);

  const displayTitle = song
    ? song.title
    : videoId
      ? getVideoTitle() || t('practice.defaultTitle')
      : t('practice.pickVideoPrompt');
  const displaySync = syncMsg.text;
  const hasBothPoints = pointA != null && pointB != null;
  const score = effectiveView === 'score' ? scoreTransport : null;
  // 메트로놈이면 재생·이동·반복이 악보 기준이다. 영상 맞춤이면 YOUTUBE와 같다
  const tp = score?.mode === 'metro' ? score : null;
  scoreTpRef.current = tp;
  const presetIndex = presets.findIndex((p) => p.id === selectedPresetId);
  presetNameRef.current = presets[presetIndex]?.name ?? null;
  const showAddSong = Boolean(activeUid && apiClient.isLoggedIn() && videoId && !song);
  const addSongPending = addingSong?.videoId === videoId && addingSong.uid === activeUid;
  const canSavePreset = Boolean(activeUid && apiClient.isLoggedIn() && song && hasBothPoints);
  // PX-1: 저장 버튼은 항상 보인다. 아직 저장할 수 없을 때 누르면 바로 위 줄에 먼저 할 일을 알린다
  const presetHint =
    presetHintOn && !canSavePreset
      ? t(
          !activeUid || !apiClient.isLoggedIn()
            ? 'practice.presetNeedLogin'
            : !song
              ? 'practice.presetNeedSong'
              : 'practice.presetNeedRange'
        )
      : '';
  useEffect(() => setPresetHintOn(false), [canSavePreset, videoId]);

  // 분류가 하나라도 있으면 서랍을 분류 폴더로 묶는다. 한 곡이 여러 폴더에 나올 수 있고, 남는 곡은 "미분류"
  const sortedCategories = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const categoryOrderIds = sortedCategories.map((c) => c.id);
  const folderDragEnabled = drawerEditing && categoryOrderIds.length > 1;
  const categoryDraft = folderDragEnabled && orderDraft?.scope === 'drawer-folders' &&
    orderDraft.ids.length === categoryOrderIds.length && orderDraft.ids.every((id) => categoryOrderIds.includes(id))
    ? orderDraft : null;
  const drawerCategories = categoryDraft ? applySubsetOrder(sortedCategories, categoryDraft.ids) : sortedCategories;
  const songCategoryIds = song?.categoryIds || [];
  const drawerFiltered = sorting.filter === ALL_FOLDER;
  const drawerMode = sorting.modes.get(ALL_FOLDER) ?? 'custom';
  const sortedDrawerSongs = songsList && listUid === activeUid ? sortSongs(songsList, drawerMode) : null;
  const drawerSongs = (list: SongDto[]) => drawerFiltered ? list.filter(isUnpracticed) : list;
  const folders =
    sortedDrawerSongs && listUid === activeUid && drawerCategories.length > 0
      ? (() => {
          const known = new Set(sortedCategories.map((c) => c.id));
          const out = drawerCategories.map((c) => ({
            id: c.id,
            name: c.name,
            songs: sortedDrawerSongs.filter((x) => (x.categoryIds || []).includes(c.id)),
          }));
          const rest = sortedDrawerSongs.filter((x) => !(x.categoryIds || []).some((id) => known.has(id)));
          if (rest.length > 0) out.push({ id: UNCATEGORIZED_FOLDER, name: t('practice.uncategorized'), songs: rest });
          return out.map(f => ({ ...f, total: f.songs.length, songs: drawerSongs(f.songs) }));
        })()
      : null;
  const folderIds = folders ? folders.map((f) => f.id) : [];
  // 전부 닫은 상태는 유지한다. 홈에서 고른 폴더가 지워졌을 때는 전부 펼친다.
  const effectiveOpen = openFolders && (openFolders.size === 0 || folderIds.some((id) => openFolders.has(id)))
    ? openFolders : null;

  // 인라인 선택 폴더: 삭제된 분류 ID는 렌더 시점에 전체로 정규화한다
  listStatusRef.current = listStatus;
  selectedFolderRef.current = selectedFolderId;
  const knownCategoryIds = new Set(sortedCategories.map((c) => c.id));
  // 계정이 바뀐 첫 렌더에 이전 사용자 목록이 비치지 않게, 소유 uid가 다르면 로딩으로 본다
  const listState: ListStatus | 'guest' =
    !activeUid || !apiClient.isLoggedIn() ? 'guest' : listUid !== activeUid ? 'loading' : listStatus;
  const allSongs = listState === 'success' && songsList ? songsList : [];
  // LB-2 아티스트별 뷰: 내 곡 artist·channel 기반 가상 폴더(DB 저장 없음)
  const artistGroups = buildArtistGroups(allSongs, t('practice.artistUnknown'));
  const artistGroupByKey = new Map(artistGroups.map((g) => [g.key, g] as const));
  // LB-3 참조 폴더: 목록에 없는 핀(해제·계정 전환)은 렌더 시점에 전체로 정규화한다
  const pinnedByKey = new Map(
    (listState === 'success' ? pinnedFolders : []).map((p) => [PINNED_FOLDER_PREFIX + p.folderId, p] as const)
  );
  const folderId =
    selectedFolderId === ALL_FOLDER ||
    selectedFolderId === UNCATEGORIZED_FOLDER ||
    knownCategoryIds.has(selectedFolderId) ||
    artistGroupByKey.has(selectedFolderId) ||
    pinnedByKey.has(selectedFolderId)
      ? selectedFolderId
      : ALL_FOLDER;
  // 마지막 곡을 옮긴 뒤 같은 묶음이 다시 생겨도 이전 선택을 되살리지 않는다.
  useEffect(() => {
    if (listState === 'success' && folderId === ALL_FOLDER &&
        (selectedFolderId.startsWith(ARTIST_FOLDER_PREFIX) || selectedFolderId.startsWith(CHANNEL_FOLDER_PREFIX))) {
      setSelectedFolderId(ALL_FOLDER);
    }
  }, [listState, folderId, selectedFolderId]);
  const [reconnectCategory, setReconnectCategory] = useState<string | null>(null);
  const playlist = usePlaylistLinks(
    listState === 'success' ? activeUid : null,
    knownCategoryIds.has(folderId) ? folderId : null,
    () => void loadSongList({ silent: true }),
    (url, id) => { setReconnectCategory(id); setImportModalUrl(url); },
  );
  const artistFolder = artistGroupByKey.get(folderId) || null;
  const pinnedFolder = pinnedByKey.get(folderId) || null;
  const pinnedName = (p: PinnedFolderDto) => i18nPick(p.titleI18n, getLang(), p.title) || p.title;
  // 상세는 같은 계정·같은 폴더의 응답만 쓴다(늦은 응답·계정 전환 직후 첫 렌더 방어)
  const refDetail =
    pinnedFolder && pinnedDetail && pinnedDetail.uid === activeUid && pinnedDetail.folderId === pinnedFolder.folderId
      ? pinnedDetail
      : null;
  const refDetailFailed = Boolean(
    pinnedFolder && pinnedDetailErr && pinnedDetailErr.uid === activeUid && pinnedDetailErr.folderId === pinnedFolder.folderId
  );
  const refUnavailable = (refDetail?.folder.available ?? pinnedFolder?.available) === false;
  const rawVisibleSongs =
    folderId === ALL_FOLDER
      ? allSongs
      : pinnedFolder
        ? []
        : artistFolder
        ? artistFolder.songs
        : folderId === UNCATEGORIZED_FOLDER
          ? allSongs.filter((x) => !(x.categoryIds || []).some((id) => knownCategoryIds.has(id)))
          : allSongs.filter((x) => (x.categoryIds || []).includes(folderId));
  const filtered = sorting.filter === folderId;
  const sortMode = sorting.modes.get(folderId) ?? 'custom';
  const visibleSongs = sortSongs(filtered ? rawVisibleSongs.filter(isUnpracticed) : rawVisibleSongs, sortMode);
  const changeSort = (id: string, value: string) => {
    if (!activeUid || !sameUid(activeUid)) return;
    flushPractice();
    cancelDrag();
    if (value === 'unpracticed') {
      setSortState({ ...sorting, filter: id });
      return;
    }
    const mode = value as SongSortMode;
    const modes = new Map(sorting.modes);
    if (mode === 'custom') modes.delete(id);
    else modes.set(id, mode);
    setSortState({ ...sorting, modes, filter: sorting.filter === id ? null : sorting.filter });
    if (!artistGroupByKey.has(id)) {
      writeSongSort(activeUid, id, mode, listState === 'success' ? knownCategoryIds : null);
    }
  };
  const sortOptions = [
    { value: 'custom', label: t('practice.sortCustom') },
    { value: 'title', label: t('practice.sortTitle') },
    { value: 'added_asc', label: t('practice.sortAddedAsc') },
    { value: 'added_desc', label: t('practice.sortAddedDesc') },
    { value: 'recent', label: t('practice.sortRecent') },
    { value: 'stale', label: t('practice.sortStale') },
    { value: 'unpracticed', label: t('practice.unpracticed') },
  ];
  const folderName =
    folderId === ALL_FOLDER
      ? t('practice.folderAll')
      : artistFolder
        ? artistFolder.name
        : pinnedFolder
        ? pinnedName(pinnedFolder)
        : folderId === UNCATEGORIZED_FOLDER
        ? t('practice.uncategorized')
        : sortedCategories.find((c) => c.id === folderId)?.name || '';
  const songCountIn = (fid: string) =>
    fid === ALL_FOLDER
      ? allSongs.length
      : artistGroupByKey.has(fid)
        ? artistGroupByKey.get(fid)!.songs.length
        : pinnedByKey.has(fid)
        ? pinnedByKey.get(fid)!.itemCount
        : fid === UNCATEGORIZED_FOLDER
        ? allSongs.filter((x) => !(x.categoryIds || []).some((id) => knownCategoryIds.has(id))).length
        : allSongs.filter((x) => (x.categoryIds || []).includes(fid)).length;
  const countMeta = (fid: string) =>
    listState === 'success' ? t('practice.folderCount', { count: songCountIn(fid) }) : undefined;
  const groupMy = t('practice.folderGroupMy');
  const groupArtist = t('practice.folderGroupArtist');
  const groupPinned = t('practice.folderGroupPinned');
  const folderOptions: Array<{ value: string; label: string; meta?: string; group?: string; tone?: 'ref' }> = [
    { value: ALL_FOLDER, label: t('practice.folderAll'), meta: countMeta(ALL_FOLDER), group: groupMy },
    ...sortedCategories.map((c) => ({ value: c.id, label: c.name, meta: countMeta(c.id), group: groupMy })),
    { value: UNCATEGORIZED_FOLDER, label: t('practice.uncategorized'), meta: countMeta(UNCATEGORIZED_FOLDER), group: groupMy },
    // LB-3: PINNED 그룹 머리글로 구분하므로 행 오른쪽 [참조] 박스는 생략(--ref-ink 이름 + 곡 수)
    ...[...pinnedByKey.entries()].map(([key, p]) => ({
      value: key,
      label: pinnedName(p),
      meta: p.available ? countMeta(key) : undefined,
      group: groupPinned,
      tone: 'ref' as const,
    })),
    ...artistGroups.map((g) => ({ value: g.key, label: g.name, meta: countMeta(g.key), group: groupArtist })),
  ];
  // 목록이 없거나(게스트·로딩·오류) 곡이 0개면 수정 중을 풀어 보인다(렌더 시점 정규화)
  const editingList = listEditing && listState === 'success' && allSongs.length > 0 && !pinnedFolder;
  // SL-2 ⑥: 끄는 중이면 그 순서로 보인다. 수정 중이 아니거나 목록이 바뀌어 곡 묶음이 다르면 무시(렌더 시점 정규화)
  const orderedRows = (scope: string, list: SongDto[], editing: boolean) => {
    const base = list.map((x) => x.id);
    const draft =
      editing &&
      orderDraft &&
      orderDraft.scope === scope &&
      orderDraft.ids.length === base.length &&
      orderDraft.ids.every((id) => base.includes(id))
        ? orderDraft
        : null;
    return {
      songs: draft ? applySubsetOrder(list, draft.ids) : list,
      order: editing && list.length >= 2 ? { scope, base, draggingId: draft?.id ?? null } : null,
    };
  };
  // 아티스트별 가상 폴더는 저장할 순서가 없어 드래그 핸들을 숨긴다
  const inlineRows = orderedRows('inline', visibleSongs, editingList && !artistFolder && !filtered && sortMode === 'custom');
  const renderDrawerSongs = (list: SongDto[], fid: string) => {
    const rows = orderedRows(`drawer:${fid}`, list, drawerEditing && !drawerFiltered && drawerMode === 'custom');
    return rows.songs.map((x) => renderSongItem(x, fid, false, rows.order));
  };
  const editSong = editingList && editSongId ? allSongs.find((x) => x.id === editSongId) || null : null;
  const catEditTarget = catPopOpen && catEditing && catEditId ? sortedCategories.find((c) => c.id === catEditId) || null : null;
  const currentNotInFolder =
    listState === 'success' && !pinnedFolder && song != null && !rawVisibleSongs.some((x) => x.id === song.id);

  // LB-3 참조 폴더 상세: 고른 폴더·계정이 바뀌면 이전 요청을 버린다(pinnedDetailSeqRef + uid 대조)
  const pinnedSelId = pinnedFolder?.folderId ?? null;
  useEffect(() => {
    const mySeq = ++pinnedDetailSeqRef.current;
    setRefMsg(null);
    if (!pinnedSelId || !activeUid) return;
    const myUid = activeUid;
    const stale = () => mySeq !== pinnedDetailSeqRef.current || (auth.getUser()?.id ?? null) !== myUid;
    apiClient.pinnedFolders
      .get(pinnedSelId)
      .then((d) => {
        if (stale()) return;
        setPinnedDetail({ uid: myUid, folderId: pinnedSelId, folder: d.folder, items: d.items });
        setPinnedDetailErr(null);
      })
      .catch(() => {
        if (stale()) return;
        setPinnedDetailErr({ uid: myUid, folderId: pinnedSelId });
      });
    return () => {
      pinnedDetailSeqRef.current++;
    };
  }, [pinnedSelId, activeUid, pinnedReload]);

  // [내 폴더로 복제]: 무료면 요청 0건으로 업그레이드 안내(D3-1a), 유료면 기존 커뮤니티 복제
  const handleRefClone = async (p: PinnedFolderDto) => {
    if (refBusyRef.current) return;
    const myUid = auth.getUser()?.id ?? null;
    if (!myUid) return;
    if (!authState.me?.limits?.communityWrite) {
      setRefMsg({ text: t('community.err.upgrade'), err: true });
      return;
    }
    refBusyRef.current = true;
    setRefBusy(true);
    setRefMsg(null);
    try {
      const r = await apiClient.community.clone(p.folderId);
      if ((auth.getUser()?.id ?? null) !== myUid) return;
      setRefMsg({ text: t('folder.cloneDone', { n: r.imported, have: r.alreadyInLibrary, skip: r.skippedLimit }), err: false });
      void loadSongList({ silent: true });
    } catch (e: any) {
      if ((auth.getUser()?.id ?? null) !== myUid) return;
      setRefMsg({ text: (e && e.message) || t('community.err.generic'), err: true });
    } finally {
      refBusyRef.current = false;
      setRefBusy(false);
    }
  };

  // [참조 해제]: 원본이 비공개·삭제여도 항상 해제된다(서버 멱등). 성공하면 목록에서 빼고 전체로 이동
  const handleRefUnpin = async (p: PinnedFolderDto) => {
    if (refBusyRef.current) return;
    const myUid = auth.getUser()?.id ?? null;
    if (!myUid) return;
    refBusyRef.current = true;
    setRefBusy(true);
    setRefMsg(null);
    try {
      await apiClient.pinnedFolders.unpin(p.folderId);
      if ((auth.getUser()?.id ?? null) !== myUid) return;
      setPinnedFolders((prev) => prev.filter((x) => x.folderId !== p.folderId));
      setSelectedFolderId(ALL_FOLDER);
      setFolderNotice(t('folder.unpinDone'));
    } catch (e: any) {
      if ((auth.getUser()?.id ?? null) !== myUid) return;
      setRefMsg({ text: (e && e.message) || t('community.err.generic'), err: true });
    } finally {
      refBusyRef.current = false;
      setRefBusy(false);
    }
  };

  // 참조 곡 한 줄: 내 보관함에 있으면 내 곡으로, 없으면 읽기 전용(songs 미등록)으로 바로 재생(D2-A)
  const renderRefItem = (it: PublicFolderItemDto, idx: number) => {
    const matched = allSongs.find((x) => x.videoId === it.videoId) || null;
    const isCurrent = matched
      ? song?.id === matched.id
      : song == null && videoId === it.videoId
        && pointA === it.a && pointB === it.b && rate === normalizePlaybackRate(it.rate);
    const parts: string[] = [];
    if (it.artist) parts.push(it.artist);
    if (it.a != null && it.b != null) parts.push(`${formatPlayerTime(it.a)}–${formatPlayerTime(it.b)}`);
    if (it.rate && it.rate !== 1) parts.push(`${it.rate}×`);
    return (
      <li key={`${it.videoId}-${idx}`} data-ref-video={it.videoId}>
        <div className={styles.cardWrapPlain}>
          <button
            type="button"
            className={styles.ppSongBtn}
            aria-current={isCurrent ? 'true' : undefined}
            aria-disabled={switchingSong || undefined}
            onClick={() => {
              if (isCurrent || switchingSong) return;
              if (matched) {
                void switchToSong(matched);
                return;
              }
              void openSongById(it.videoId, { params: { a: it.a, b: it.b, rate: it.rate, t: null }, song: null });
            }}
          >
            <span className={`t ${styles.ppSongTitle}`}>{it.title || matched?.title || it.videoId}</span>
            <span className={styles.songInfo}>
              <span className={styles.songCatBadges}>
                <span
                  className={`${styles.songCatBadge} ${matched ? '' : styles.refChipReadOnly}`}
                  data-ref-chip={matched ? 'library' : 'readonly'}
                >
                  {matched ? t('practice.refInLibraryChip') : t('practice.refReadOnlyChip')}
                </span>
              </span>
              {parts.length > 0 && <span className={`m ${styles.ppSongMeta}`}>{parts.join(' · ')}</span>}
            </span>
          </button>
        </div>
      </li>
    );
  };

  // 폴더를 바꾸면 목록 안에서만 맨 위로 되돌리고, 현재 곡이 있으면 그 행만 보이게 한다(문서 스크롤 없음)
  useEffect(() => {
    const body = folderBodyRef.current;
    if (!body) return;
    body.scrollTop = 0;
    const cur = body.querySelector<HTMLElement>('[aria-current="true"]');
    if (cur) {
      const top = cur.getBoundingClientRect().top - body.getBoundingClientRect().top;
      const bottom = top + cur.offsetHeight;
      if (bottom > body.clientHeight) body.scrollTop = bottom - body.clientHeight;
    }
  }, [folderId, listState === 'success']);

  // SL-2 ⑥ 순서 저장(명세 §7.3): 낙관적 반영 → PUT → 같은 세대·uid면 응답 반영, 실패면 되돌림
  const saveSongOrder = async (ids: string[]) => {
    const prev = songsList;
    const myUid = auth.getUser()?.id ?? null;
    if (!prev || !myUid) return;
    setSongsList(applySubsetOrder(prev, ids));
    setOrderDraft(null);
    setOrderErr('');
    const mySeq = ++songsListReqSeqRef.current; // 진행 중인 목록 읽기 응답은 버린다
    const myOrder = ++orderSeqRef.current;
    setOrderSaving(true);
    try {
      const list = await apiClient.songs.reorder(ids);
      if (mySeq !== songsListReqSeqRef.current || (auth.getUser()?.id ?? null) !== myUid) return;
      setSongsList(list);
    } catch (e: any) {
      if (mySeq !== songsListReqSeqRef.current || (auth.getUser()?.id ?? null) !== myUid) return;
      setSongsList(prev);
      setOrderErr((e && e.message) || t('practice.orderSaveFailed'));
      // 다른 기기에서 곡이 지워진 경우 등: 되돌린 뒤 목록을 다시 읽는다
      if (e && e.status === 404) void loadSongList({ silent: true });
    } finally {
      if (myOrder === orderSeqRef.current) setOrderSaving(false);
    }
  };

  const saveCategoryOrder = async (ids: string[]) => {
    const myUid = auth.getUser()?.id ?? null;
    if (!myUid || listUid !== myUid || orderSaving || categoryOrderPending.current ||
      ids.length !== categoryOrderIds.length || ids.some((id) => !categoryOrderIds.includes(id))) {
      setOrderDraft(null);
      return;
    }
    const order = ++orderSeqRef.current;
    const session = auth.getSessionGeneration();
    const current = () => order === orderSeqRef.current && sameUid(myUid) && session === auth.getSessionGeneration();
    categoryOrderPending.current = true;
    categoryOrderEpoch.current++;
    setOrderSaving(true);
    setOrderErr('');
    let refresh = false;
    try {
      const list = await apiClient.categories.reorder(ids);
      if (!current()) return;
      const positions = new Map(list.map((item) => [item.id, item.sortOrder]));
      setCategories((previous) => previous.map((item) => ({
        ...item,
        sortOrder: positions.get(item.id) ?? item.sortOrder,
      })));
    } catch (err) {
      if (current()) {
        setOrderErr(err instanceof Error && err.message ? err.message : t('practice.orderSaveFailed'));
        refresh = (err as { status?: number })?.status === 400;
      }
    } finally {
      if (order === orderSeqRef.current) {
        categoryOrderPending.current = false;
        categoryOrderEpoch.current++;
        setOrderDraft(null);
        setOrderSaving(false);
        if (refresh && current()) void loadSongList({ silent: true });
      }
    }
  };

  saveOrderRef.current = (scope, ids) => {
    if (scope === 'drawer-folders') void saveCategoryOrder(ids);
    else void saveSongOrder(ids);
  };

  const cancelDrag = () => {
    dragRef.current?.();
    dragRef.current = null;
    setOrderDraft(null);
  };

  useEffect(() => () => dragRef.current?.(), []);

  const onHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, id: string, scope: string, base: string[]) => {
    if (e.button !== 0 || orderSaving || dragRef.current) return;
    const list = e.currentTarget.closest('ul');
    if (!list) return;
    const scroll = scope === 'inline' ? folderBodyRef.current : e.currentTarget.closest<HTMLElement>('#lib');
    const selector = scope === 'drawer-folders' ? ':scope > li > [data-folder-order-row]' : ':scope > li[data-song-id]';
    dragRef.current = startListDrag(e, {
      id, base, scroll,
      rows: () => Array.from(list.querySelectorAll<HTMLElement>(selector))
        .filter((row) => (row.dataset.folderOrderRow ?? row.dataset.songId) !== id),
      preview: (ids) => setOrderDraft({ scope, id, ids }),
      finish: (ids) => {
        dragRef.current = null;
        if (ids) saveOrderRef.current(scope, ids);
        else setOrderDraft(null);
      },
    });
  };

  // 키보드: ↑↓ 한 칸 이동 후 바로 저장, 같은 곡 핸들에 포커스 유지. Esc = 끄는 중 취소
  const onHandleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, id: string, scope: string, base: string[]) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (orderSaving || dragRef.current) return;
    const from = base.indexOf(id);
    const to = e.key === 'ArrowUp' ? from - 1 : from + 1;
    if (from < 0 || to < 0 || to >= base.length) return;
    orderFocusRef.current = { scope, id };
    saveOrderRef.current(scope, moveId(base, from, to));
  };

  // 순서가 바뀌어 행이 옮겨진 뒤에도 같은 곡 핸들에 포커스를 둔다
  useEffect(() => {
    const target = orderFocusRef.current;
    if (!target) return;
    orderFocusRef.current = null;
    const handle = Array.from(document.querySelectorAll<HTMLElement>('button[data-drag-id]')).find(
      (el) => el.dataset.dragId === target.id && el.dataset.dragScope === target.scope
    );
    if (handle && document.activeElement !== handle) handle.focus();
  });

  const switchToSong = (picked: SongDto) => openSongById(picked.videoId, { song: picked, params: null, history: true });

  const commitInlineTitle = async (s: SongDto, rawVal: string) => {
    if (inlineSavingRef.current) return;
    const trimmed = rawVal.trim();
    setInlineEditKey(null);
    if (!trimmed || trimmed === s.title) return;
    inlineSavingRef.current = true;
    try {
      const err = await saveSongEdit(s.id, { title: trimmed });
      if (err) setSyncMsg({ text: err, err: true });
    } finally {
      inlineSavingRef.current = false;
    }
  };

  // folderId: 서랍에서 고른 곡이 속한 폴더(인라인 선택에도 반영). inline: 인라인 목록 항목
  // order: 순서를 옮길 수 있는 목록이면 그 범위와 저장 기준 순서(없으면 핸들 없음)
  const renderSongItem = (
    s: SongDto,
    itemFolderId: string,
    inline: boolean,
    order: { scope: string; base: string[]; draggingId: string | null } | null
  ) => {
    const parts: string[] = [];
    if (s.status) parts.push(s.status);
    if (s.a != null && s.b != null) parts.push(`${formatPlayerTime(s.a)}–${formatPlayerTime(s.b)}`);
    if (s.rate) parts.push(`${s.rate}×`);
    if (s.lastDate) parts.push(s.lastDate.slice(5).replace('-', '/'));
    const isCurrent = song ? s.id === song.id : s.videoId === videoId;
    const isCardEditing = (inline && editingList) || (!inline && drawerEditing);
    const cardKey = `${itemFolderId}:${s.id}`;
    // LB-2 소속 폴더 칩(선택지 A): 분류 정렬 순서대로 최대 2개 + "+N". 지워진 분류 ID는 세지 않는다
    const catIdsOfSong = new Set(s.categoryIds || []);
    const catNames = sortedCategories.filter((c) => catIdsOfSong.has(c.id)).map((c) => c.name);
    const isInlineTitleEditing = !inline && drawerEditing && inlineEditKey === cardKey;
    return (
      <li
        key={s.id}
        className={isCardEditing ? styles.songRow : undefined}
        data-song-id={s.id}
        data-dragging={order?.draggingId === s.id || undefined}
      >
        {order && (
          <button
            type="button"
            className={styles.dragHandle}
            data-drag-id={s.id}
            data-drag-scope={order.scope}
            aria-label={t('practice.dragHandle', { title: s.title })}
            aria-disabled={orderSaving || undefined}
            onPointerDown={(e) => onHandlePointerDown(e, s.id, order.scope, order.base)}
            onKeyDown={(e) => onHandleKeyDown(e, s.id, order.scope, order.base)}
          >
            ⠿
          </button>
        )}
        <div className={isCardEditing ? styles.cardWrap : styles.cardWrapPlain}>
          {isInlineTitleEditing ? (
            <div className={`${styles.ppSongBtn} ${styles.ppSongBtnEditing}`}>
              <input
                type="text"
                className={styles.inlineTitleInput}
                maxLength={300}
                autoFocus
                value={inlineEditVal}
                aria-label={t('practice.titleLabel')}
                onChange={(e) => setInlineEditVal(e.target.value)}
                onBlur={() => void commitInlineTitle(s, inlineEditVal)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitInlineTitle(s, inlineEditVal);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setInlineEditKey(null);
                  }
                }}
              />
              <span className={`m ${styles.ppSongMeta}`}>{t('practice.inlineEditHint')}</span>
            </div>
          ) : (
            <button
              type="button"
              className={`${styles.ppSongBtn} ${isCardEditing ? styles.ppSongBtnEditing : ''}`}
              aria-current={isCurrent ? 'true' : undefined}
              aria-disabled={(switchingSong && !isCardEditing) || undefined}
              aria-haspopup={inline && editingList ? 'dialog' : undefined}
              onClick={() => {
                if (inline && editingList) {
                  setEditSongId(s.id);
                  return;
                }
                if (!inline && drawerEditing) {
                  setInlineEditKey(cardKey);
                  setInlineEditVal(s.title);
                  return;
                }
                if (!inline) closeDrawer();
                if (isCurrent || switchingSong) return;
                if (!inline) {
                  setSelectedFolderId(itemFolderId);
                  setFolderNotice('');
                }
                void switchToSong(s);
              }}
            >
              <span className={`t ${styles.ppSongTitle}`}>{s.title}</span>
              <span className={styles.songInfo}>
                {catNames.length > 0 && (
                  <span className={styles.songCatBadges} data-song-cats={catNames.length}>
                    {catNames.slice(0, 2).map((name, i) => (
                      <span key={i} className={styles.songCatBadge} data-cat-badge="">
                        {name}
                      </span>
                    ))}
                    {catNames.length > 2 && (
                      <span className={`${styles.songCatBadge} ${styles.songCatBadgeMore}`} data-cat-badge-more="">
                        +{catNames.length - 2}
                      </span>
                    )}
                  </span>
                )}
                <span className={`m ${styles.ppSongMeta}`}>{parts.join(' · ')}</span>
              </span>
            </button>
          )}
          {isCardEditing && (
            <button
              type="button"
              className={styles.cardDelX}
              data-card-del=""
              aria-label={t('practice.ariaDeleteSong', { title: s.title })}
              onClick={(e) => {
                e.stopPropagation();
                void deleteSong(s);
              }}
            >
              ✕
            </button>
          )}
        </div>
      </li>
    );
  };

  const [importModalUrl, setImportModalUrl] = useState<string | null>(null);

  const handleUrlSubmit = (rawVal: string, clearFn: () => void) => (e: React.FormEvent) => {
    e.preventDefault();
    // 재생목록은 단일 토큰일 때만(여러 URL 중 하나가 재생목록이면 Smart Paste가 영상만 모은다)
    const plUrl = /[\s,;]/.test(rawVal.trim()) ? null : playlistUrlFrom(rawVal);
    if (plUrl) {
      clearFn();
      closeDrawer();
      setImportModalUrl(plUrl);
      return;
    }
    if (isMultiYoutubeInput(rawVal)) {
      clearFn();
      closeDrawer();
      setSmartPasteRaw(rawVal);
      return;
    }
    const id = videoIdFrom(rawVal);
    if (!id) {
      setUrlError(true);
      return;
    }
    clearFn();
    closeDrawer();
    void openSongById(id);
  };

  // 입력창은 여러 줄을 한 줄로 합쳐 버리므로, 붙여 넣는 순간 원문으로 판정한다
  const handleUrlPaste = (clearFn: () => void) => (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!isMultiYoutubeInput(pasted)) return;
    e.preventDefault();
    clearFn();
    closeDrawer();
    setSmartPasteRaw(pasted);
  };

  const toggleWait = () => {
    applyWait(waitLeadSec > 0 ? 0 : 3);
    if (countdownTimerRef.current) clearLoopCountdown();
  };

  const openLoopSheet = () => {
    setMarkError('');
    setVideoSheet('loop');
  };
  const recordingMeta = recMetaRef.current;
  const driveActionNeeded = Boolean(activeUid && !isDrive);
  // 네이티브 시트의 최상위 레이어 안에서 기존 이름 입력·확인 창에 상호작용할 수 있다.
  const insideVideoSheet = (dialog: React.ReactElement) => videoSheet && videoSheetRef.current
    ? createPortal(dialog, videoSheetRef.current)
    : dialog;

  const takeStatus = (
    <div className={styles.takeStatus} hidden={!(take && !recording) && !driveActionNeeded}>
      <button type="button" className={styles.ppRecStatus} id="recTakeBtn"
        hidden={!take || recording} aria-expanded={recPopVisible && !recInfoOpen} aria-controls="recPop"
        onClick={() => toggleRecPop(false)}>{t('practice.recTakeReady')}</button>
      <button type="button" className={`${styles.ppRecStatus} ${styles.ppDriveOff}`}
        id="recDriveBanner" hidden={!driveActionNeeded} aria-expanded={recPopVisible && recInfoOpen}
        aria-controls="recPop" onClick={() => toggleRecPop(true)}>{t('practice.driveStatusOff')}</button>
    </div>
  );

  // 크게 보기는 한 줄 배치라 계기판이 영상 아래에 온다
  const sideCells = threeZone && !wide;
  const cells = (
    <PlayerCells
      key={videoId}
      loopText={formatPlayerTime(hasBothPoints ? round1(pointB! - pointA!) : duration)}
      times={{ a: formatPlayerTime(pointA), b: formatPlayerTime(pointB) }}
      loopOn={loopOn}
      canLoop={hasBothPoints && ready}
      onPoint={setConsolePoint}
      onToggle={handleToggleLoop}
      onEditRate={() => setVideoSheet('rate')}
      disabled={!videoId}
      stacked={effectiveView === 'score' ? threeZone : sideCells}
      rate={rate}
      availRates={availRates}
      loops={loops}
      countdownSec={countdownSec}
      onLoop={openLoopSheet}
      onRate={handleSetRate}
    />
  );

  const sectionName = tp ? sectionText(tp) : null;
  const scoreCells = (
    <>
      {score ? (
        <ScoreCells score={score} stacked={threeZone} onMeasure={tp ? () => setVideoSheet('section') : openLoopSheet}
          video={{ playing, rate, availRates, loops, countdownSec, onRate: handleSetRate }} />
      ) : cells}
      <button type="button" id="scoreSection" className={styles.presetTrigger} disabled={!tp && !videoId} aria-haspopup="dialog"
        aria-expanded={videoSheet === (tp ? 'section' : 'preset')} onClick={() => setVideoSheet(tp ? 'section' : 'preset')}>
        <strong>{sectionName?.name ?? presets[presetIndex]?.name ?? t('practice.fullSong')}</strong>
        <span aria-hidden="true">⌄</span>
        <small>{sectionName?.range ?? t('practice.presetCount', { total: presets.length })}</small>
      </button>
    </>
  );
  const recKey = { recording, recDisabled: !recording && ((!videoId && !ready) || uploadingTake), onRec: handleToggleRec };

  return (
    <AppShell
      variant="player"
      activeNav="play"
    >
      <div className={`pp-wrap ${styles.playerWrap}`}>
        {/* DC-2a 머리: 탭 | 곡 목록 · ⋯, 곡 제목, 아티스트 (화면계약_내비_PLAYER.md §10.3) */}
        <header id="playerHeader" className={styles.playerHead}>
          <div className={styles.headRow}>
            <ScoreViewTabs view={effectiveView} onChange={changeView} scoresLocked={scoresLocked} />
            <div className={styles.headActions}>
              <IconButton
                icon="songList"
                label={t('practice.tabSongsList')}
                size={44}
                id="libBtn"
                data-align-group="playerHeadRow:center-y"
                aria-expanded={libOpen}
                aria-controls="lib"
                onClick={() => (libOpen ? closeDrawer() : openDrawer())}
              />
              <div className={styles.ppCatWrap} ref={catWrapRef}>
                <MoreMenu
                  id="playerMoreBtn"
                  label={t('practice.moreMenu')}
                  size={44}
                  alignGroup="playerHeadRow:center-y"
                  onOpen={() => setCatPopOpen(false)}
                  items={[
                    showAddSong && {
                      key: 'add', id: 'saveBtn', disabled: addSongPending,
                      label: addSongPending ? t('practice.addingSong') : t('practice.btnAddSong'),
                      onSelect: () => void saveProgressNow('manual'),
                    },
                    song && { key: 'title', label: t('practice.titleEdit'), onSelect: () => setTitleEditSeq((n) => n + 1) },
                    song && { key: 'artist', label: t('practice.artistEdit'), onSelect: () => setArtistEditSeq((n) => n + 1) },
                    song && {
                      key: 'category', id: 'songCatBtn', onSelect: () => setCatPopOpen(true),
                      label: songCategoryIds.length > 0 ? t('practice.categoryCount', { count: songCategoryIds.length }) : t('practice.categoryLabel'),
                    },
                    threeZone && { key: 'wide', id: 'playerWideBtn', label: t('practice.wideMenu'), checked: wide, onSelect: toggleWide },
                    {
                      key: 'loop', id: 'loopBtn', label: t('practice.loopMenu'),
                      checked: tp ? tp.loop.on : loopOn,
                      disabled: tp ? tp.loop.a == null || tp.loop.b == null : !hasBothPoints,
                      onSelect: tp ? tp.act.toggleLoop : handleToggleLoop,
                    },
                    { key: 'keys', label: t('practice.shortcutsMenu'), onSelect: () => setShortcutsOpen(true) },
                  ]}
                />
              {catPopOpen && (
                <div className={styles.ppCatPop} id="songCatPop" role="dialog" tabIndex={-1} aria-label={t('practice.songCatPopTitle')}>
                  <div className={styles.ppCatPopHead}>
                    <p className={styles.ppCatPopTitle}>{t('practice.songCatPopTitle')}</p>
                    <button
                      type="button"
                      id="songCatEdit"
                      className={styles.uBtn}
                      aria-pressed={catEditing}
                      onClick={() => {
                        setCatEditing((v) => !v);
                        setCatErr('');
                      }}
                    >
                      {catEditing ? t('practice.editDone') : t('practice.editToggle')}
                    </button>
                  </div>
                  {sortedCategories.length === 0 ? (
                    <p className={`note ${styles.ppSongNote}`}>{t('practice.songCatEmpty')}</p>
                  ) : (
                    <ul className={styles.ppCatList}>
                      {sortedCategories.map((c) => (
                        <li key={c.id} data-category={c.id}>
                          {catEditing ? (
                            <button
                              type="button"
                              className={styles.ppCatNameBtn}
                              title={c.name}
                              aria-haspopup="dialog"
                              onClick={() => setCatEditId(c.id)}
                            >
                              {c.name}
                            </button>
                          ) : (
                            <label className={styles.ppCatLabel} title={c.name}>
                              <input
                                type="checkbox"
                                checked={songCategoryIds.includes(c.id)}
                                disabled={catSaving}
                                onChange={() => void toggleSongCategory(c.id)}
                              />
                              <span className={styles.ppCatName}>{c.name}</span>
                            </label>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {catEditing && (
                    <form id="songCatAdd" className={styles.ppCatAdd} onSubmit={(e) => void addCategory(e)}>
                      <input
                        type="text"
                        className={`inpField ${styles.ppCatAddInput}`}
                        maxLength={20}
                        autoComplete="off"
                        placeholder={t('practice.catNewPh')}
                        aria-label={t('practice.catNewPh')}
                        value={catNewName}
                        disabled={catSaving}
                        onChange={(e) => {
                          setCatNewName(e.target.value);
                          setCatErr('');
                        }}
                      />
                      <button type="submit" className="ghostBtn" disabled={catSaving}>
                        {t('practice.catAdd')}
                      </button>
                    </form>
                  )}
                  {catErr && (
                    <p className={styles.ppCatErr} role="alert">
                      {catErr}
                    </p>
                  )}
                </div>
              )}
              </div>
            </div>
          </div>
          {song ? (
            <h1 id="songTitle" className={styles.headTitle}>
              <EditableSongField
                key={song.id}
                field="title"
                value={song.title}
                editSeq={titleEditSeq}
                onSave={(title) => savePlayerField(song.id, { title })}
              />
            </h1>
          ) : (
            <h1 id="songTitle" className={styles.headTitle}><span className={styles.titleText} title={displayTitle} data-layout-ignore="G3: long titles are cut after two lines">{displayTitle}</span></h1>
          )}
          <div className={styles.headSub}>
            {song && (
              <EditableSongField
                key={song.id}
                field="artist"
                value={song.artist || ''}
                display={songCredit(song)}
                editSeq={artistEditSeq}
                onSave={(artist) => savePlayerField(song.id, { artist })}
              />
            )}
            {/* 실패만 눈에 보인다. 나머지는 화면 읽기 프로그램에만 알린다(K4) */}
            <span id="syncState" className={syncMsg.err ? styles.ppSyncErr : 'srOnly'} role="status" aria-live="polite">{displaySync}</span>
          </div>
        </header>

        <div className={`pp-main ${styles.ppMain}`} data-wide={effectiveView === 'video' && wide && threeZone} data-score-wide={effectiveView === 'score' ? wide && threeZone : undefined} data-view={effectiveView}>
          {/* 영상 iframe은 어느 탭에서도 같은 자리(slot 1)에 두어 다시 만들지 않는다. 악보 카드만 slot 0에서 켜고 끈다 */}
          {effectiveView === 'score' ? (
            <div className={styles.ppScore}>
              <ScoreCard uid={activeUid} me={authState.me} songId={song?.id ?? null} scoreParam={scoreParam} video={videoBridge}
                ensureSong={videoId ? async () => (await ensureAccountSong()).id : null} onTransport={setScoreTransport} />
              {!threeZone && scoreCells}
            </div>
          ) : null}
          <section className={`pp-stage ${styles.ppStage}`} data-align-group="sr-left:left">
            <div className={`pp-video ${styles.ppVideo}`} id="videoBox" data-align-group={wide || effectiveView === 'score' ? undefined : 'player-top:top@1000'}>
              <div className={styles.playerMount} ref={youtubeMount}>
                <div id="player" />
              </div>
              <div className={`pp-empty ${styles.ppEmpty}`} id="emptyState" hidden={Boolean(videoId)}>
                <p className="note">{t('practice.pickVideoSub')}</p>
              </div>
            </div>

            {effectiveView === 'video' && !sideCells && cells}
            {effectiveView === 'video' && (
              <>
              <LoopBar
                duration={ready ? duration : 0}
                currentTime={currentTime}
                a={pointA}
                b={pointB}
                formatTime={formatPlayerTime}
                onScrub={(sec) => {
                  seekingRef.current = true;
                  setCurrentTime(sec);
                }}
                onSeek={(sec) => {
                  if (playerRef.current && stRef.current.ready) {
                    seekGuardUntilRef.current = Date.now() + 400;
                    playerRef.current.seekTo?.(sec, true);
                  }
                  seekingRef.current = false;
                }}
                onMovePoint={movePoint}
                onMoveEnd={() => markDirty({ a: stRef.current.a, b: stRef.current.b })}
              />
              <button type="button" id="presetSelect" className={styles.presetTrigger}
                data-value={selectedPresetId} disabled={!videoId} aria-haspopup="dialog"
                aria-expanded={videoSheet === 'preset'} onClick={() => setVideoSheet('preset')}>
                <strong>{presets[presetIndex]?.name ?? t('practice.fullSong')}</strong>
                <span aria-hidden="true">⌄</span>
                <small>{t('practice.presetCount', { total: presets.length })}</small>
              </button>
              </>
            )}
          </section>

          <div className={styles.ppActions}>
            <section
              id="ppPlayCard"
              className={styles.ppPlayCard}
              aria-label={t('practice.ariaPlayControls')}
            >
            {/* WF-2: 녹음 안내·오류·방금 녹음·Drive 설명은 상자 밖(위)에 뜨는 팝오버. 상자 높이는 바뀌지 않는다 */}
            <div
              id="recPop"
              className={`${styles.ppRecPop} ${recMsg.err ? styles.ppRecPopErr : ''}`}
              data-drive-info={recInfoOpen || undefined}
              role="group"
              aria-label={t('practice.secRecToday')}
              hidden={!recPopVisible}
              data-layout-ignore="G1: popover floats outside the card by design"
            >
              <button
                type="button"
                className={styles.ppRecPopClose}
                id="recPopClose"
                aria-label={t('practice.recPopClose')}
                onClick={() => closeRecPop(true)}
              >
                ×
              </button>
              <p
                className={`note pp-recmsg ${styles.ppRecMsg} ${recMsg.err ? `err ${styles.ppRecMsgErr}` : ''}`}
                id="recMsg"
                aria-live="polite"
              >
                {recMsg.text}
              </p>
              <SafeAudio
                id="recPlay"
                className={styles.ppRecAudio}
                srcUrl={take ? take.url : null}
                preload="metadata"
                hidden={!take || recording}
              />
              <div className={`pp-recrow ${styles.ppRecRow}`} hidden={!take || recording}>
                <a
                  className={`pp-recact ${styles.ppRecAct}`}
                  id="recSave"
                  href={take && take.url.startsWith('blob:') ? take.url : undefined}
                  download={
                    take
                      ? sanitizeDownloadName(take.date, take.time, take.song?.title || displayTitle, take.mime)
                      : undefined
                  }
                >
                  {t('practice.btnSaveFile')}
                </a>
                <button
                  type="button"
                  className={`pp-recact ${styles.ppRecAct}`}
                  id="recRetry"
                  hidden={!(take && !take.done && !uploadingTake && !recording)}
                  onClick={() => void uploadTakeNow()}
                >
                  {t('practice.btnReupload')}
                </button>
              </div>
              <div className={styles.ppRecPopInfo} hidden={!recInfoOpen}>
                <p className={styles.ppRecPopNote}>
                  {isDrive ? t('practice.driveUnlimitedActive') : t('practice.driveNotConnectedNotice')}
                </p>
                <button
                  type="button"
                  className={styles.ppDriveBtn}
                  id="btnRecDriveConnect"
                  hidden={!activeUid || isDrive}
                  disabled={busyDriveConnect || recording || uploadingTake}
                  onClick={handleConnectDriveFromPlayer}
                >
                  {t('practice.btnConnectDrive')}
                </button>
              </div>
            </div>
            {tp ? <ScoreKeys score={tp} onPlay={toggleScorePlay} onStart={handleScoreStart} onNextSection={() => goSection(1)} {...recKey} /> : (
              <PlayerTransport
                nowText={formatPlayerTime(currentTime, true)}
                durationText={formatPlayerTime(duration)}
                presetText={score
                  ? (score.mark.anchorSec == null ? '' : t('score.key.anchor', { time: formatPlayerTime(score.mark.anchorSec, true) }))
                  : presetIndex >= 0 ? t('practice.presetPos', { n: presetIndex + 1, total: presets.length }) : ''}
                markPoint={markPoint}
                onMark={handleMark}
                disabled={!videoId}
                playing={playing}
                {...recKey}
                waitSec={waitLeadSec}
                canChangePreset={presets.length > 1}
                onWait={toggleWait}
                onStart={handleStart}
                onSkip={handleSkip}
                onPlay={handleTogglePlay}
                onNextPreset={() => goPreset(1)}
                side={effectiveView === 'score'}
                syncTag={score && (
                  <button type="button" className={controls.key} id="scoreMark" disabled={score.mark.disabled}
                    aria-label={t('score.key.markAria', { n: score.mark.measure })} onClick={score.act.mark}>{t('score.key.mark')}</button>
                )}
              />
            )}
            {!tp && videoSheet !== 'loop' && (
              <p className={styles.markError} id="markError" role="status">{markError}</p>
            )}
            {effectiveView === 'score' && takeStatus}
            </section>
          </div>

          <div className={styles.ppSide}>
            {effectiveView === 'video' ? sideCells && cells : threeZone && scoreCells}
            {(videoId || (effectiveView === 'video' && driveActionNeeded)) && (
              <section id="songRecord" className={styles.songRecord} aria-label={t('practice.ariaSongRecord')} hidden={effectiveView === 'score'}>
                {videoId ? <SongRecordPanel
                  headerActions={effectiveView === 'video' ? takeStatus : undefined}
                  songId={song?.id ?? null}
                  loggedIn={Boolean(activeUid) && apiClient.isLoggedIn()}
                  reloadKey={srReloadKey}
                  visible={effectiveView !== 'score'}
                  onSessionDeleted={() => void loadSongList({ silent: true })}
                /> : takeStatus}
              </section>
            )}
            <section
              id="ppFolderPanel"
              className={`${styles.ppCard} ${styles.ppFolderPanel}`}
              aria-label={t('practice.folderTitle')}
              data-editing={editingList || undefined}
            >
              <div className={`pp-lab ${styles.ppLab} ${styles.folderLab}`}>
                <span id="folderSelectLabel">
                  {t('practice.folderChange')}
                  {editingList && <span className={styles.editTag}> · {t('practice.editingTag')}</span>}
                </span>
                <div className={styles.folderActions}>
                  {listState === 'success' && allSongs.length > 0 && !pinnedFolder && (
                    <button
                      type="button"
                      id="folderEditBtn"
                      className={styles.uBtn}
                      aria-pressed={editingList}
                      onClick={() => setListEditing((v) => !v)}
                    >
                      {editingList ? t('practice.editDone') : t('practice.editToggle')}
                    </button>
                  )}
                  {playlist.controls}
                </div>
              </div>
              <div className={styles.folderSelectWrap}>
                <div className={styles.folderSelectRow}>
                  <AppSelect
                    id="folderSelect"
                    data-align-group="folderSelectors:center-y"
                    className={styles.folderSelect}
                    value={folderId}
                    disabled={listState !== 'success'}
                    ariaLabelledBy="folderSelectLabel folderSelect"
                    options={folderOptions}
                    onChange={(v) => {
                      flushPractice();
                      setSortState({ ...sorting, filter: null });
                      setSelectedFolderId(v);
                      setFolderNotice('');
                      cancelDrag();
                      setOrderErr('');
                    }}
                  >
                    {pinnedFolder ? (
                      // 좁은 폭에서는 곡 수 → 이름 순으로 줄고 [참조] 라벨은 항상 보인다
                      <span className={styles.refTrigger}>
                        <span className={`${styles.folderName} ${styles.refName}`}>{folderName}</span>
                        <span id="folderRefBadge" className={styles.refBadge}>
                          {t('practice.refBadge')}
                        </span>
                        {listState === 'success' && !refUnavailable && (
                          <span id="folderCount" className={`${styles.folderCountText} ${styles.refCount}`}>
                            {' · '}
                            {t('practice.folderCount', { count: refDetail ? refDetail.items.length : pinnedFolder.itemCount })}
                          </span>
                        )}
                      </span>
                    ) : (
                      <>
                        <span className={styles.folderName}>{folderName}</span>
                        {listState === 'success' && (
                          <span id="folderCount" className={styles.folderCountText}>
                            {' · '}
                            {t('practice.folderCount', { count: visibleSongs.length })}
                          </span>
                        )}
                      </>
                    )}
                  </AppSelect>
                  <AppSelect
                    id="folderSortSelect"
                    data-align-group="folderSelectors:center-y"
                    className={styles.sortSelect}
                    value={filtered ? 'unpracticed' : sortMode}
                    disabled={listState !== 'success' || Boolean(pinnedFolder)}
                    ariaLabel={t('practice.sortLabel')}
                    options={sortOptions}
                    onChange={(v) => changeSort(folderId, v)}
                  />
                </div>
              </div>
              {playlist.status}
              {pinnedFolder && (
                <div id="refHeader" className={styles.refHeader}>
                  {!refUnavailable && <p className={`note ${styles.refHint}`}>{t('practice.refReadOnlyHint')}</p>}
                  <div className={styles.refActions}>
                    {!refUnavailable && (
                      <button
                        type="button"
                        id="refCloneBtn"
                        className={styles.refCloneBtn}
                        data-align-group="refHeader:center-y@768"
                        disabled={refBusy}
                        onClick={() => void handleRefClone(pinnedFolder)}
                      >
                        {t('practice.refCloneBtn')}
                      </button>
                    )}
                    <button
                      type="button"
                      id="refUnpinBtn"
                      className={styles.refUnpinBtn}
                      data-align-group={refUnavailable ? undefined : 'refHeader:center-y@768'}
                      disabled={refBusy}
                      onClick={() => void handleRefUnpin(pinnedFolder)}
                    >
                      {t('practice.refUnpinBtn')}
                    </button>
                  </div>
                </div>
              )}
              <div className={styles.folderStatus} aria-live="polite" aria-busy={listState === 'loading'}>
                {listState === 'guest' && <p className="note">{t('practice.folderLoginPrompt')}</p>}
                {listState === 'loading' && <p className="note">{t('practice.folderLoading')}</p>}
                {listState === 'error' && (
                  <>
                    <p className={`note ${styles.folderErr}`}>{t('practice.folderLoadFailed')}</p>
                    <button type="button" id="folderRetry" className="ghostBtn" onClick={() => void loadSongList()}>
                      {t('practice.folderRetry')}
                    </button>
                  </>
                )}
                {folderNotice && <p className="note">{folderNotice}</p>}
                {refMsg && pinnedFolder && (
                  <p id="refMsg" className={refMsg.err ? `note ${styles.folderErr}` : 'note'} role={refMsg.err ? 'alert' : 'status'}>
                    {refMsg.text}
                  </p>
                )}
                {currentNotInFolder && <p className="note">{t('practice.folderCurrentNotIn')}</p>}
                {orderErr && !libOpen && listState === 'success' && (
                  <p id="folderOrderErr" className={`note ${styles.folderErr}`} role="alert">
                    {orderErr}
                  </p>
                )}
              </div>
              <div
                id="folderList"
                ref={folderBodyRef}
                className={styles.folderBody}
                hidden={listState !== 'success'}
              >
                {listState !== 'success' ? null : pinnedFolder ? (
                  refUnavailable ? (
                    <p id="refUnavailable" className="note">{t('practice.refUnavailable')}</p>
                  ) : refDetail ? (
                    refDetail.items.length === 0 ? (
                      <p className="note">{t('practice.folderEmptyFolder')}</p>
                    ) : (
                      <ul id="refSongList" className={styles.ppSongs}>{refDetail.items.map(renderRefItem)}</ul>
                    )
                  ) : refDetailFailed ? (
                    <>
                      <p className={`note ${styles.folderErr}`}>{t('practice.folderLoadFailed')}</p>
                      <button type="button" id="refRetry" className="ghostBtn" onClick={() => setPinnedReload((n) => n + 1)}>
                        {t('practice.folderRetry')}
                      </button>
                    </>
                  ) : (
                    <p className="note">{t('practice.folderLoading')}</p>
                  )
                ) : filtered && rawVisibleSongs.length > 0 && !visibleSongs.length ? (
                  <>
                    <p className="note">{folderId === ALL_FOLDER ? t('practice.emptyUnpracticedAll') : t('practice.emptyUnpracticedFolder')}</p>
                    <button type="button" className={styles.uBtn} onClick={() => {
                      flushPractice();
                      setSortState({ ...sorting, filter: null });
                      document.getElementById('folderSortSelect')?.focus();
                    }}>{t('practice.showAllSongs')}</button>
                  </>
                ) : visibleSongs.length === 0 ? (
                  <p className="note">
                    {folderId === ALL_FOLDER ? t('practice.folderEmptyAll') : t('practice.folderEmptyFolder')}
                  </p>
                ) : (
                  <ul className={styles.ppSongs}>{inlineRows.songs.map((s) => renderSongItem(s, folderId, true, inlineRows.order))}</ul>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* 우측 곡 목록 서랍 */}
      <aside className={`pp-lib ${styles.ppLib}`} id="lib" hidden={!libOpen} data-editing={drawerEditing || undefined}>
        <div className={`pp-lib-head ${styles.ppLibHead}`}>
          <b data-align-group="drawerHead:center-y">
            {t('practice.titleSongDrawer')}
            {drawerEditing && <span className={styles.editTag}> · {t('practice.editingTag')}</span>}
          </b>
          <div className={styles.ppLibHeadActions}>
            {listState === 'success' && (allSongs.length > 0 || categoryOrderIds.length > 1) && (
              <button
                type="button"
                className={styles.drawerEditBtn}
                id="libEditBtn"
                data-align-group="drawerHead:center-y"
                aria-pressed={drawerEditing}
                onClick={() => {
                  setDrawerEditing((v) => !v);
                  setInlineEditKey(null);
                  cancelDrag();
                  setOrderErr('');
                }}
              >
                {drawerEditing ? t('practice.editDone') : t('practice.editToggle')}
              </button>
            )}
            <IconButton
              icon="close"
              label={t('practice.ariaClose')}
              size={40}
              id="libClose"
              data-align-group="drawerHead:center-y"
              onClick={closeDrawer}
            />
          </div>
        </div>
        <form
          className={`pp-url ${styles.ppUrlForm}`}
          id="urlForm"
          onSubmit={handleUrlSubmit(urlInput, () => setUrlInput(''))}
        >
          <label className={styles.urlLabel} htmlFor="urlInput">{t('practice.btnAddSong')}</label>
          <input
            type="text"
            id="urlInput"
            className={styles.ppUrlInput}
            placeholder={t('practice.phYoutubeUrlDrawer')}
            inputMode="url"
            autoComplete="off"
            aria-label={t('practice.ariaYoutubeUrl')}
            value={urlInput}
            aria-invalid={urlError}
            aria-describedby={urlError ? 'urlError' : undefined}
            onChange={(e) => { setUrlError(false); setUrlInput(e.target.value); }}
            onPaste={handleUrlPaste(() => setUrlInput(''))}
          />
          <button className="pillBtn" type="submit">
            {t('practice.btnOpen')}
          </button>
          {urlError && <span className={styles.ppSyncErr} id="urlError" role="alert">{t('practice.ytUrlReadFailed')}</span>}
        </form>
        {listState === 'success' && songsList && songsList.length > 0 && (
          <div className={styles.drawerSortRow}>
            <AppSelect
              id="drawerSortSelect"
              className={styles.drawerSortSelect}
              value={drawerFiltered ? 'unpracticed' : drawerMode}
              ariaLabel={t('practice.sortLabel')}
              options={sortOptions}
              onChange={(v) => changeSort(ALL_FOLDER, v)}
            />
            {/* 편집 중에만 쓰는 이름 정리는 정렬 줄에 둔다: 머리줄이 제목·수정 중·완료·닫기로 한 줄에 들어가게 */}
            {drawerEditing && (
              <button
                type="button"
                className={styles.drawerBulkBtn}
                id="libBulkTitleBtn"
                onClick={() => setBulkTitleOpen(true)}
              >
                {t('practice.bulkTitleBtn')}
              </button>
            )}
          </div>
        )}
        {orderErr && libOpen && (
          <p id="drawerOrderErr" className={`note ${styles.folderErr}`} role="alert">
            {orderErr}
          </p>
        )}
        <ul className={`pp-songs ${styles.ppSongs}`} id="songs">
          {!apiClient.isLoggedIn() ? (
            <li className={`note ${styles.ppSongNote}`}>{t('practice.drawerLoginPrompt')}</li>
          ) : listUid !== activeUid || songsList === null ? (
            <li className={`note ${styles.ppSongNote}`}>{t('practice.loading')}</li>
          ) : songsErr ? (
            <li className={`note ${styles.ppSongNote}`}>{songsErr}</li>
          ) : folders ? (
            folders.map((f) => {
              const isOpen = !effectiveOpen || effectiveOpen.has(f.id);
              const canDragFolder = folderDragEnabled && f.id !== UNCATEGORIZED_FOLDER;
              return (
                <li key={f.id} className={styles.ppFolder} data-folder={f.id}>
                  <div className={styles.ppFolderHead}
                    data-folder-order-row={canDragFolder ? f.id : undefined}
                    data-dragging={categoryDraft?.id === f.id || undefined}>
                    <button
                      type="button"
                      className={styles.ppFolderBtn}
                      aria-expanded={isOpen}
                      onClick={() => toggleFolder(f.id, folderIds)}
                    >
                      <span className={styles.ppFolderArrow}><NavIcon icon="disclosure" size={20} /></span>
                      <span className={styles.ppFolderName}>{f.name}</span>
                      <span className={styles.ppFolderCount}>{f.songs.length}</span>
                    </button>
                    {canDragFolder && (
                      <IconButton icon="reorder" size={40}
                        label={t('practice.dragHandle', { title: f.name })}
                        className={styles.folderDragHandle}
                        data-drag-id={f.id}
                        data-drag-scope="drawer-folders"
                        aria-disabled={orderSaving || undefined}
                        aria-keyshortcuts="ArrowUp ArrowDown"
                        onPointerDown={(event) => onHandlePointerDown(event, f.id, 'drawer-folders', categoryOrderIds)}
                        onKeyDown={(event) => onHandleKeyDown(event, f.id, 'drawer-folders', categoryOrderIds)}
                      />
                    )}
                  </div>
                  {isOpen && (
                    <ul className={`${styles.ppSongs} ${styles.ppFolderSongs}`}>
                      {f.songs.length === 0 ? (
                        <li className={`note ${styles.ppSongNote}`}>{f.total ? t('practice.emptyUnpracticedFolder') : t('practice.drawerEmptyCategory')}</li>
                      ) : (
                        renderDrawerSongs(f.songs, f.id)
                      )}
                    </ul>
                  )}
                </li>
              );
            })
          ) : songsList.length === 0 ? (
            <li className={`note ${styles.ppSongNote}`}>{t('practice.drawerEmptySongs')}</li>
          ) : drawerFiltered && !songsList.some(isUnpracticed) ? (
            <li className={`note ${styles.ppSongNote}`}>{t('practice.emptyUnpracticedAll')}</li>
          ) : (
            renderDrawerSongs(drawerSongs(sortedDrawerSongs || songsList), ALL_FOLDER)
          )}
        </ul>
      </aside>
      <div className={`pp-scrim ${styles.ppScrim}`} id="scrim" hidden={!libOpen} onClick={closeDrawer} />

      <div role="status">{toast && <div className={controls.toast} id="playerToast">{toast}</div>}</div>
      {shortcutsOpen && (
        <Sheet id="shortcutsSheet" title={t('practice.shortcutsMenu')} closeLabel={t('practice.ariaClose')} onClose={() => setShortcutsOpen(false)}>
          <ul className={styles.shortcuts} id="kbdHint">
            {(tp ? t('score.tp.shortcuts') : t('practice.shortcutsHint')).replace(/^[^:]*:\s*/, '').split(' · ').map((line) => <li key={line}>{line}</li>)}
          </ul>
        </Sheet>
      )}

      {/* 무료 녹음 곡 수 한도 초과 모달 (#takeLimitModal) */}
      <div
        className={`pp-modal-backdrop ${styles.modalBackdrop}`}
        id="takeLimitModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="takeLimitTitle"
        hidden={!takeLimitModalOpen}
        onClick={(e) => {
          if (e.target === e.currentTarget) setTakeLimitModalOpen(false);
        }}
      >
        <div className={`pp-modal-card ${styles.modalCard}`}>
          <h2 className={styles.modalTitle} id="takeLimitTitle">
            {t('practice.limitModalTitle')}
          </h2>
          <p className={styles.modalDesc} id="takeLimitDesc">
            {t('practice.limitModalDesc', { takeLimitCount })}
          </p>
          <div className={`pp-modal-actions ${styles.modalActions}`}>
            <button
              type="button"
              className="pillBtn"
              id="btnTakeLimitConnectDrive"
              hidden={!authState.me?.limits?.drive}
              disabled={busyDriveConnect || uploadingTake}
              onClick={handleConnectDriveFromPlayer}
            >
              {t('practice.limitModalConnectDrive')}
            </button>
            <button
              type="button"
              className="ghostBtn"
              id="btnTakeLimitReplaceOld"
              disabled={busyDriveConnect || uploadingTake}
              onClick={async () => {
                const ok = await confirmModal({
                  title: t('practice.confirmReplaceTakesTitle'),
                  message: t('practice.confirmReplaceServerTakes'),
                  danger: true,
                });
                if (!ok) return;
                void uploadTakeNow({ replaceOldSongTakes: true });
              }}
            >
              {t('practice.btnReplaceServerTakes')}
            </button>
            <button
              type="button"
              className="ghostBtn"
              id="btnTakeLimitClose"
              onClick={() => {
                setTakeLimitModalOpen(false);
                setRecMsg({
                  text: t('practice.uploadPendingFileSaveNotice'),
                  err: false,
                });
              }}
            >
              {t('practice.btnCancelSaveFile')}
            </button>
          </div>
        </div>
      </div>

      {videoSheet === 'section' && tp && (
        <SectionSheet score={tp} dialogRef={videoSheetRef} onClose={closeVideoSheet}
          onNew={() => setSectionDraft(tp.act.draftSection())} onUpdate={updateSection} onDelete={deleteSection} />
      )}
      {videoSheet === 'rate' && (
        <Sheet id="rateSheet" title={t('practice.labSpeed')} closeLabel={t('practice.recPopClose')}
          onClose={closeVideoSheet} dialogRef={videoSheetRef}>
          <form className={styles.rateForm} onSubmit={event => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem('customRate');
            if (!(input instanceof HTMLInputElement)) return;
            const value = input.valueAsNumber;
            if (!availRates.includes(value) || value < 0.25 || value > 2) {
              input.setCustomValidity(t('practice.supportedRates', { rates: availRates.filter(r => r >= 0.25 && r <= 2).join(', ') }));
              input.reportValidity();
              return;
            }
            handleSetRate(value);
            closeVideoSheet();
          }}>
            <input id="customRate" type="number" inputMode="decimal" min="0.25" max="2" step="any" required
              aria-label={t('practice.labSpeed')} defaultValue={rate} autoFocus
              onFocus={e => e.currentTarget.select()} onInput={e => e.currentTarget.setCustomValidity('')} />
            <button type="submit" className={controls.primary}>{t('practice.applyRate')}</button>
          </form>
        </Sheet>
      )}
      {!tp && videoSheet === 'loop' && (
        <LoopSheet dialogRef={videoSheetRef} a={pointA} b={pointB} format={formatPlayerTime} error={markError}
          onClose={closeVideoSheet} onSet={handleSetPoint} onNudge={handleNudge}
          onClear={() => void handleClearLoop()} onArm={armLoop} />
      )}
      {!tp && videoSheet === 'preset' && (
        <PresetSheet dialogRef={videoSheetRef} presets={presets} selected={selectedPresetId} format={formatPlayerTime}
          canSave={canSavePreset} hint={presetHint} onClose={closeVideoSheet}
          onSelect={(id) => { handleSelectPreset(id); closeVideoSheet(); }}
          onSave={() => canSavePreset ? handleSavePreset() : setPresetHintOn(true)}
          onUpdate={() => canSavePreset ? void handleUpdatePreset() : setPresetHintOn(true)}
          onDelete={() => void handleDeletePreset()} />
      )}
      {recording && recordingMeta && (
        <RecordingSheet stream={streamRef.current} time={formatPlayerTime(recElapsedSec)}
          context={recScoreContextRef.current ?? `${recordingMeta.presetName}${recordingMeta.a != null && recordingMeta.b != null
            ? ` · ${formatPlayerTime(recordingMeta.a)}–${formatPlayerTime(recordingMeta.b)}` : ''} · ${recordingMeta.rate}×`}
          driveNotice={driveActionNeeded ? t('practice.driveNotConnectedNotice') : undefined}
          onDiscard={() => stopRecordingNow(true)} onStop={() => stopRecordingNow()} />
      )}

      {song && presetDialogSongId === song.id && pointA != null && pointB != null ? insideVideoSheet(
        <PresetNameDialog
          existingNames={presets.map((p) => p.name)}
          onCancel={() => closePresetDialog()}
          onSubmit={submitPreset}
        />
      ) : null}

      {videoSheet === 'section' && tp && sectionDraft ? insideVideoSheet(
        <PresetNameDialog
          id="sectionDialog"
          title={t('score.section.saveTitle')}
          label={t('score.section.namePrompt', { range: rangeText(sectionDraft.from, sectionDraft.to) })}
          initialName={t('score.section.defaultName', { n: tp.sections.length + 1 })}
          maxLength={SECTION_NAME_MAX}
          onCancel={() => { setSectionDraft(null); document.getElementById('scoreSectionNew')?.focus(); }}
          onSubmit={async (name) => {
            const failed = await tp.act.saveSection(sectionDraft, cleanSectionName(name));
            if (failed === null) { setSectionDraft(null); document.getElementById('scoreSectionNew')?.focus(); }
            return failed;
          }}
        />
      ) : null}

      {editSong ? (
        <SongEditDialog
          key={editSong.id}
          song={editSong}
          categories={sortedCategories}
          onCancel={() => setEditSongId(null)}
          onSubmit={async (patch) => {
            const generation = auth.getSessionGeneration();
            const err = Object.keys(patch).length > 0 ? await saveSongEdit(editSong.id, patch) : null;
            if (!err && generation === auth.getSessionGeneration() && sameUid(activeUid)) setEditSongId(null);
            return err;
          }}
          onDelete={async () => {
            const err = await deleteSong(editSong);
            if (err === null) setEditSongId(null);
            return err || null;
          }}
        />
      ) : null}

      {catEditTarget ? (
        <CategoryEditDialog
          key={catEditTarget.id}
          category={catEditTarget}
          onCancel={() => setCatEditId(null)}
          onRename={async (name) => {
            const err = name === catEditTarget.name ? null : await renameCategory(catEditTarget.id, name);
            if (!err) setCatEditId(null);
            return err;
          }}
          onDelete={async () => {
            const ok = await confirmModal({
              title: t('practice.confirmCatDeleteTitle'),
              message: t('practice.catDeleteConfirm', { name: catEditTarget.name }),
              confirmLabel: t('practice.catDelete'),
              danger: true,
            });
            if (!ok) return null;
            const err = await removeCategory(catEditTarget.id);
            if (!err) setCatEditId(null);
            return err;
          }}
        />
      ) : null}

      {bulkTitleOpen && songsList && songsList.length > 0 ? (
        <BulkTitleDialog
          songs={songsList}
          categories={sortedCategories}
          artistGroups={artistGroups}
          initialFolderId={folderId}
          onCancel={() => setBulkTitleOpen(false)}
          onApply={async (items) => {
            const myUid = auth.getUser()?.id ?? null;
            try {
              const updated = await apiClient.songs.batchUpdateTitles(items);
              if (!sameUid(myUid)) return null;
              setSongsList(updated);
              if (stRef.current.song) {
                const match = updated.find((x) => x.id === stRef.current.song?.id);
                if (match) {
                  stRef.current.song = match;
                  setSong(match);
                }
              }
              setBulkTitleOpen(false);
              return null;
            } catch (e: any) {
              return (e && e.message) || t('practice.songSaveFailed');
            }
          }}
        />
      ) : null}

      {confirmState ? insideVideoSheet(
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          onCancel={() => {
            const st = confirmState;
            setConfirmState(null);
            st.resolve(false);
          }}
          onConfirm={() => {
            const st = confirmState;
            setConfirmState(null);
            st.resolve(true);
          }}
        />
      ) : null}

      {smartPasteRaw !== null && (
        <SmartPasteModal
          raw={smartPasteRaw}
          uid={activeUid}
          me={authState.me}
          songs={listState === 'success' ? songsList : null}
          categories={listState === 'success' ? categories : []}
          onClose={() => setSmartPasteRaw(null)}
          onImported={(r) => {
            const currentSongId = stRef.current.song?.id;
            const importedSong = r.songs.find((s) => s.id === currentSongId);
            if (importedSong) applySongPatch(importedSong.id, { categoryIds: importedSong.categoryIds });
            setSmartPasteRaw(null);
            const done = t('practice.smartPasteDone', { imported: r.imported, have: r.alreadyInLibrary, skip: r.skippedLimit });
            setSyncMsg({ text: done, err: false });
            setToast(done);
            // 분류에 담았으면 그 폴더를 열어 방금 담긴 곡과 칩을 보여 준다(목록 성공 뒤 소비)
            if (r.categoryId) pendingCategoryRef.current = r.categoryId;
            void loadSongList({ silent: true });
          }}
        />
      )}

      <PlaylistImportModal
        url={importModalUrl}
        me={authState.me}
        reconnectCategory={reconnectCategory}
        onClose={() => { setReconnectCategory(null); setImportModalUrl(null); }}
        onImported={result => {
          void loadSongList({ silent: true });
          if (result.link) void playlist.refresh();
        }}
        onOnlyThis={(vid, restore) => {
          // WF-1: 모달이 곡을 분류에 담았을 수 있어 곡·분류 목록도 다시 읽는다. restore = 이 기기에 남아 있던 구간·배속·위치
          void openSongById(vid, restore ? { params: restore } : undefined);
          void loadSongList({ silent: true });
        }}
      />
    </AppShell>
  );
}

/** 구간 프리셋 이름 입력 모달. 키 입력은 플레이어 단축키(Space·숫자 등)로 새지 않게 막는다 */
function PresetNameDialog({
  id = 'presetDialog',
  title = t('practice.presetSave'),
  label = t('practice.presetPrompt'),
  initialName = '',
  maxLength = 60,
  existingNames = [],
  onCancel,
  onSubmit,
}: {
  /** 안쪽 요소의 id 앞머리로도 쓴다 */
  id?: string;
  title?: string;
  label?: string;
  initialName?: string;
  maxLength?: number;
  /** 같은 이름이면 합쳐 저장하는 목록 */
  existingNames?: string[];
  onCancel: () => void;
  onSubmit: (name: string) => Promise<string | null>;
}): React.ReactElement {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const savingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const trimmed = name.trim();
  const isMerge = trimmed !== '' && existingNames.includes(trimmed);

  const cancel = () => {
    if (!savingRef.current) onCancel();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || savingRef.current) return;
    savingRef.current = true;
    // 저장 중에는 입력·버튼이 모두 비활성이라 초점이 body로 빠지면 플레이어 단축키가 동작한다 → 카드에 초점을 둔다
    cardRef.current?.focus();
    setSaving(true);
    setErr('');
    const failure = await onSubmit(trimmed);
    savingRef.current = false;
    if (failure) {
      setSaving(false);
      setErr(failure);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
      return;
    }
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE);
    if (focusable.length === 0) {
      e.preventDefault();
      cardRef.current?.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={dialogRef}
      className={styles.modalBackdrop}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}Title`}
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        e.stopPropagation();
        cancel();
      }}
    >
      <form
        ref={cardRef}
        className={styles.modalCard}
        tabIndex={-1}
        aria-busy={saving}
        noValidate
        onSubmit={(e) => void submit(e)}
      >
        <div className={styles.dlgHead}>
          <h2 className={styles.modalTitle} id={`${id}Title`}>
            {title}
          </h2>
          <DialogCloseButton id={`${id}Close`} label={t('practice.ariaClose')} disabled={saving} onClick={cancel} />
        </div>
        <label className={styles.presetDialogLabel} htmlFor={`${id}Input`}>
          {label}
        </label>
        <input
          ref={inputRef}
          id={`${id}Input`}
          className="inpField"
          type="text"
          maxLength={maxLength}
          autoComplete="off"
          value={name}
          disabled={saving}
          onChange={(e) => {
            setName(e.target.value);
            setErr('');
          }}
        />
        <p className={styles.modalDesc} id={`${id}Note`} role="status" aria-live="polite">
          {err ? <span className={styles.presetDialogErr}>{err}</span> : isMerge ? t('practice.presetMergeNote') : ''}
        </p>
        <div className={styles.presetDialogActions}>
          <button type="submit" className="pillBtn" id={`${id}Save`} disabled={saving || !trimmed}>
            {isMerge ? t('practice.presetMergeSave') : t('practice.presetSaveBtn')}
          </button>
        </div>
      </form>
    </div>
  );
}

/** 대화창 저장·삭제를 한 번에 하나만 돌리고, 실패 문구를 보여 준다 */
function useDialogRun(): [boolean, string, (fn: () => Promise<string | null>) => Promise<void>, (m: string) => void] {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    []
  );
  const run = async (fn: () => Promise<string | null>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr('');
    const failure = await fn();
    busyRef.current = false;
    if (!mountedRef.current) return;
    setBusy(false);
    if (failure) setErr(failure);
  };
  return [busy, err, run, setErr];
}

/** 제목은 빈 입력을 취소하고, 아티스트는 빈 입력을 저장한다. 채널 표시값은 편집하지 않는다. */
function EditableSongField({
  field, value, display = value, editSeq, onSave,
}: {
  field: 'title' | 'artist';
  value: string;
  display?: string;
  editSeq: number;
  onSave: (value: string) => Promise<boolean>;
}): React.ReactElement | null {
  const artist = field === 'artist';
  // null = 보기, 문자열 = 고치는 중
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const refocusRef = useRef(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const editing = draft !== null;

  useEffect(() => {
    if (editing || !refocusRef.current) return;
    refocusRef.current = false;
    (btnRef.current ?? document.getElementById('playerMoreBtn'))?.focus();
  }, [editing]);

  const seenSeq = useRef(editSeq);
  useEffect(() => {
    if (seenSeq.current === editSeq) return;
    seenSeq.current = editSeq;
    if (!busyRef.current && !editing) setDraft(value);
  }, [editSeq, editing, value]);

  const close = (refocus: boolean) => {
    refocusRef.current = refocus;
    setDraft(null);
  };
  const commit = async (input: HTMLInputElement) => {
    if (busyRef.current) return;
    const next = input.value.trim();
    if ((!artist && !next) || next === value) {
      close(document.activeElement === input);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    const ok = await onSave(next);
    busyRef.current = false;
    setBusy(false);
    // 저장하는 동안 다른 곳을 눌렀으면 초점을 빼앗지 않는다
    if (ok) close(document.activeElement === input);
  };

  if (editing) return (
    <input
      id={artist ? 'songArtistInput' : 'songTitleInput'}
      className={artist ? `${styles.titleInput} ${styles.artistInput}` : styles.titleInput}
      type="text"
      maxLength={artist ? 200 : 300}
      autoComplete="off"
      autoFocus
      aria-label={t(artist ? 'practice.artistLabel' : 'practice.titleLabel')}
      aria-busy={busy || undefined}
      readOnly={busy}
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => void commit(e.currentTarget)}
      onKeyDown={(e) => {
        // 한글·일본어 조합을 끝내는 Enter는 저장으로 보지 않는다
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          void commit(e.currentTarget);
        } else if (e.key === 'Escape' && !busy) {
          e.preventDefault();
          close(true);
        }
      }}
    />
  );
  if (artist && !display) return null;
  return (
    <button
      ref={btnRef}
      type="button"
      id={artist ? 'songArtist' : 'songTitleBtn'}
      className={artist ? `${styles.titleBtn} ${styles.artistBtn}` : styles.titleBtn}
      title={`${display} — ${t(artist ? 'practice.artistEdit' : 'practice.titleEdit')}`}
      data-layout-ignore={artist ? undefined : 'G3: long titles are cut after two lines'}
      onClick={() => setDraft(value)}
    >
      {artist ? display : <span className={styles.titleText}>{display}</span>}
    </button>
  );
}

/** ⑧ 곡 수정(제목·아티스트·분류·삭제). 드래그 순서는 SL-2 */
function SongEditDialog({
  song,
  categories,
  onCancel,
  onSubmit,
  onDelete,
}: {
  song: SongDto;
  categories: CategoryDto[];
  onCancel: () => void;
  onSubmit: (patch: SongEditPatch) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}): React.ReactElement {
  const [title, setTitle] = useState(song.title);
  const [initialArtist] = useState(song.artist || '');
  const [artist, setArtist] = useState(initialArtist);
  const [catIds, setCatIds] = useState<string[]>(song.categoryIds || []);
  const [busy, err, run, setErr] = useDialogRun();
  const toggle = (id: string) =>
    setCatIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const submit = () => {
    const v = title.trim();
    if (!v) {
      setErr(t('practice.titleRequired'));
      return;
    }
    const patch: SongEditPatch = {};
    if (v !== song.title) patch.title = v;
    if (artist.trim() !== initialArtist.trim()) patch.artist = artist.trim();
    const before = [...(song.categoryIds || [])].sort().join(',');
    if ([...catIds].sort().join(',') !== before) patch.categoryIds = catIds;
    void run(() => onSubmit(patch));
  };
  return (
    <PlayerDialog
      id="songEditDialog"
      title={t('practice.songEditTitle')}
      busy={busy}
      onCancel={onCancel}
      onSubmit={submit}
      actions={
        <>
          <button
            type="button"
            className={styles.dangerText}
            id="songEditDelete"
            disabled={busy}
            onClick={() => void run(onDelete)}
          >
            {t('practice.songDelete')}
          </button>
          <span className={styles.dlgSpacer} />
          <button type="button" className="ghostBtn" id="songEditCancel" disabled={busy} onClick={onCancel}>
            {t('practice.dlgCancel')}
          </button>
          <button type="submit" className={`pillBtn ${styles.dlgSave}`} id="songEditSave" data-primary-cta="true" disabled={busy}>
            {t('practice.dlgSave')}
          </button>
        </>
      }
    >
      <label className={styles.presetDialogLabel} htmlFor="songEditTitleInput">
        {t('practice.titleLabel')}
      </label>
      <input
        id="songEditTitleInput"
        data-align-group="songEditFields:left,right"
        className="inpField"
        type="text"
        maxLength={300}
        autoComplete="off"
        value={title}
        disabled={busy}
        onChange={(e) => {
          setTitle(e.target.value);
          setErr('');
        }}
      />
      <label className={styles.presetDialogLabel} htmlFor="songEditArtistInput">
        {t('practice.artistLabel')}
      </label>
      <input
        id="songEditArtistInput"
        data-align-group="songEditFields:left,right"
        className="inpField"
        type="text"
        maxLength={200}
        autoComplete="off"
        value={artist}
        disabled={busy}
        onChange={(e) => {
          setArtist(e.target.value);
          setErr('');
        }}
      />
      {song.channel?.trim() && (
        <span className={`meta ${styles.channelMeta}`}>
          {t('practice.channelLabel', { name: song.channel.trim() })}
        </span>
      )}
      {categories.length > 0 && (
        <>
          <span className={styles.presetDialogLabel} id="songEditCatsLabel">
            {t('practice.songEditCats')}
          </span>
          <ul className={styles.ppCatList} aria-labelledby="songEditCatsLabel">
            {categories.map((c) => (
              <li key={c.id} data-category={c.id}>
                <label className={styles.ppCatLabel} title={c.name}>
                  <input
                    type="checkbox"
                    checked={catIds.includes(c.id)}
                    disabled={busy}
                    onChange={() => toggle(c.id)}
                  />
                  <span className={styles.ppCatName}>{c.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className={styles.modalDesc} role="status" aria-live="polite">
        {err ? <span className={styles.presetDialogErr}>{err}</span> : ''}
      </p>
    </PlayerDialog>
  );
}

/** ③ 분류 하나 이름 변경 | 삭제 */
function CategoryEditDialog({
  category,
  onCancel,
  onRename,
  onDelete,
}: {
  category: CategoryDto;
  onCancel: () => void;
  onRename: (name: string) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}): React.ReactElement {
  const [name, setName] = useState(category.name);
  const [busy, err, run, setErr] = useDialogRun();
  const submit = () => {
    const v = name.trim();
    if (!v) {
      setErr(t('practice.catNameRequired'));
      return;
    }
    void run(() => onRename(v));
  };
  return (
    <PlayerDialog
      id="catEditDialog"
      title={t('practice.catOneTitle')}
      busy={busy}
      small
      onCancel={onCancel}
      onSubmit={submit}
      actions={
        <>
          <button
            type="button"
            className={styles.dangerText}
            id="catEditDelete"
            disabled={busy}
            onClick={() => void run(onDelete)}
          >
            {t('practice.catDelete')}
          </button>
          <span className={styles.dlgSpacer} />
          <button type="button" className="ghostBtn" id="catEditCancel" disabled={busy} onClick={onCancel}>
            {t('practice.dlgCancel')}
          </button>
          <button type="submit" className="pillBtn" id="catEditSave" disabled={busy}>
            {t('practice.catRename')}
          </button>
        </>
      }
    >
      <input
        id="catEditInput"
        className="inpField"
        type="text"
        maxLength={20}
        autoComplete="off"
        aria-label={t('practice.catOneTitle')}
        value={name}
        disabled={busy}
        onChange={(e) => {
          setName(e.target.value);
          setErr('');
        }}
      />
      <p className={styles.modalDesc} role="status" aria-live="polite">
        {err ? <span className={styles.presetDialogErr}>{err}</span> : ''}
      </p>
    </PlayerDialog>
  );
}

/** UXP D6: window.confirm을 대체하는 디자인 통일 확인 모달 */
function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}): React.ReactElement {
  return (
    <PlayerDialog
      id="confirmDialog"
      title={title}
      busy={false}
      small
      closeLabel={t('practice.ariaClose')}
      onCancel={onCancel}
      onSubmit={onConfirm}
      actions={
        <button
          type="submit"
          className={danger ? styles.dangerBtn : 'pillBtn'}
          id="confirmDialogOk"
        >
          {confirmLabel}
        </button>
      }
    >
      <p className={styles.modalDesc}>{message}</p>
    </PlayerDialog>
  );
}

/** UXP D5: 곡 이름 일괄 정리 모달 (원클릭 규칙 + 공통 문구 칩 + 찾기/바꾸기 + 행별 직접 수정) */
function BulkTitleDialog({
  songs,
  categories,
  artistGroups,
  initialFolderId,
  onCancel,
  onApply,
}: {
  songs: SongDto[];
  categories: CategoryDto[];
  artistGroups: ArtistGroup<SongDto>[];
  initialFolderId: string;
  onCancel: () => void;
  onApply: (items: Array<{ id: string; title: string }>) => Promise<string | null>;
}): React.ReactElement {
  const [scopeId, setScopeId] = useState(initialFolderId);
  const [opts, setOpts] = useState<BulkTitleOptions>(DEFAULT_BULK_TITLE_OPTIONS);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [manual, setManual] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});
  const [busy, err, run] = useDialogRun();

  const knownCatIds = new Set(categories.map((c) => c.id));
  const artistScope = artistGroups.find((g) => g.key === scopeId);
  const scopedSongs =
    scopeId === ALL_FOLDER
      ? songs
      : scopeId === UNCATEGORIZED_FOLDER
        ? songs.filter((x) => !(x.categoryIds || []).some((id) => knownCatIds.has(id)))
        : artistScope?.songs ?? songs.filter((x) => (x.categoryIds || []).includes(scopeId));

  const commonPhrases = detectCommonPhrases(scopedSongs.map((s) => s.title));
  const groupMy = artistGroups.length > 0 ? t('practice.folderGroupMy') : undefined;
  const groupArtist = t('practice.folderGroupArtist');
  const scopeOptions = [
    { value: ALL_FOLDER, label: t('practice.folderAll'), group: groupMy },
    ...categories.map((c) => ({ value: c.id, label: c.name, group: groupMy })),
    { value: UNCATEGORIZED_FOLDER, label: t('practice.uncategorized'), group: groupMy },
    ...artistGroups.map((g) => ({ value: g.key, label: g.name, group: groupArtist })),
  ];

  const rows = scopedSongs.map((s) => {
    const computed = manual[s.id] !== undefined ? manual[s.id] : transformSongTitle(s.title, opts);
    const trimmed = computed.trim();
    const changed = trimmed.length > 0 && trimmed !== s.title;
    const checked = !excluded[s.id];
    return { song: s, next: computed, trimmed, changed, checked };
  });

  const pendingItems = rows
    .filter((r) => r.checked && r.changed)
    .map((r) => ({ id: r.song.id, title: r.trimmed }));

  const toggleRule = (key: 'stripBrackets' | 'stripCoverParen' | 'stripCoverNoise' | 'extractQuotes') => {
    setOpts((prev) => ({ ...prev, [key]: !prev[key] }));
    setManual({});
  };

  const toggleCommonPhrase = (phrase: string) => {
    setOpts((prev) => {
      const exists = prev.customRules.some((r) => r.find === phrase && r.replace === '');
      return {
        ...prev,
        customRules: exists
          ? prev.customRules.filter((r) => !(r.find === phrase && r.replace === ''))
          : [...prev.customRules, { find: phrase, replace: '' }],
      };
    });
    setManual({});
  };

  const addCustomRule = () => {
    if (!findText) return;
    setOpts((prev) => ({
      ...prev,
      customRules: [...prev.customRules, { find: findText, replace: replaceText }],
    }));
    setFindText('');
    setReplaceText('');
    setManual({});
  };

  const resetAll = () => {
    setOpts({
      stripBrackets: false,
      stripCoverParen: false,
      stripCoverNoise: false,
      extractQuotes: false,
      customRules: [],
    });
    setManual({});
    setExcluded({});
  };

  const submit = () => {
    if (pendingItems.length === 0) {
      onCancel();
      return;
    }
    void run(() => onApply(pendingItems));
  };

  return (
    <PlayerDialog
      id="bulkTitleDialog"
      title={t('practice.bulkTitleTitle')}
      busy={busy}
      onCancel={onCancel}
      onSubmit={submit}
      actions={
        <>
          <span className={styles.bulkSummaryText}>
            {t('practice.bulkSummary', { changed: pendingItems.length, total: scopedSongs.length })}
          </span>
          <span className={styles.dlgSpacer} />
          <button type="button" className="ghostBtn" id="bulkTitleCancel" disabled={busy} onClick={onCancel}>
            {t('practice.dlgCancel')}
          </button>
          <button
            type="submit"
            className="pillBtn"
            id="bulkTitleApply"
            disabled={busy || pendingItems.length === 0}
          >
            {t('practice.bulkApply', { count: pendingItems.length })}
          </button>
        </>
      }
    >
      <div className={styles.bulkTopBar}>
        <AppSelect
          id="bulkScopeSelect"
          className={styles.bulkScopeSelect}
          value={scopeId}
          disabled={busy}
          ariaLabel={t('practice.folderChange')}
          options={scopeOptions}
          onChange={(v) => {
            setScopeId(v);
            setManual({});
            setExcluded({});
          }}
        />
        <button type="button" className={styles.uBtn} disabled={busy} onClick={resetAll}>
          {t('practice.bulkTitleReset')}
        </button>
      </div>

      <div className={styles.bulkSection}>
        <span className={styles.bulkSectionLabel}>{t('practice.bulkTitleSecRules')}</span>
        <div className={styles.bulkChipBar}>
          <button
            type="button"
            className={`${styles.bulkRuleBtn} ${opts.stripBrackets ? styles.bulkRuleBtnOn : ''}`}
            disabled={busy}
            onClick={() => toggleRule('stripBrackets')}
          >
            {t('practice.bulkRuleBrackets')}
          </button>
          <button
            type="button"
            className={`${styles.bulkRuleBtn} ${opts.stripCoverParen ? styles.bulkRuleBtnOn : ''}`}
            disabled={busy}
            onClick={() => toggleRule('stripCoverParen')}
          >
            {t('practice.bulkRuleCoverParen')}
          </button>
          <button
            type="button"
            className={`${styles.bulkRuleBtn} ${opts.stripCoverNoise ? styles.bulkRuleBtnOn : ''}`}
            disabled={busy}
            onClick={() => toggleRule('stripCoverNoise')}
          >
            {t('practice.bulkRuleNoise')}
          </button>
          <button
            type="button"
            className={`${styles.bulkRuleBtn} ${opts.extractQuotes ? styles.bulkRuleBtnOn : ''}`}
            disabled={busy}
            onClick={() => toggleRule('extractQuotes')}
          >
            {t('practice.bulkRuleQuotes')}
          </button>
        </div>
      </div>

      {commonPhrases.length > 0 && (
        <div className={styles.bulkSection}>
          <span className={styles.bulkSectionLabel}>{t('practice.bulkTitleSecCommon')}</span>
          <div className={styles.bulkChipBar}>
            {commonPhrases.map((phrase) => {
              const active = opts.customRules.some((r) => r.find === phrase && r.replace === '');
              return (
                <button
                  key={phrase}
                  type="button"
                  className={`${styles.bulkRuleBtn} ${active ? styles.bulkRuleBtnOn : ''}`}
                  disabled={busy}
                  onClick={() => toggleCommonPhrase(phrase)}
                >
                  {active ? '✓ ' : '+ '}
                  {phrase}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.bulkSection}>
        <span className={styles.bulkSectionLabel}>{t('practice.bulkTitleSecFind')}</span>
        <div className={styles.bulkFindRow}>
          <input
            type="text"
            className={`inpField ${styles.bulkFindInp}`}
            placeholder={t('practice.bulkFindPh')}
            value={findText}
            disabled={busy}
            onChange={(e) => setFindText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustomRule();
              }
            }}
          />
          <input
            type="text"
            className={`inpField ${styles.bulkFindInp}`}
            placeholder={t('practice.bulkReplacePh')}
            value={replaceText}
            disabled={busy}
            onChange={(e) => setReplaceText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustomRule();
              }
            }}
          />
          <button
            type="button"
            className="ghostBtn"
            disabled={busy || !findText}
            onClick={addCustomRule}
          >
            {t('practice.bulkAddRule')}
          </button>
        </div>
      </div>

      <div className={styles.bulkPreviewList}>
        {rows.length === 0 ? (
          <p className={`note ${styles.ppSongNote}`}>{t('practice.bulkEmpty')}</p>
        ) : (
          rows.map((r) => (
            <div key={r.song.id} className={styles.bulkPreviewRow}>
              <input
                type="checkbox"
                checked={r.checked}
                disabled={busy}
                aria-label={r.song.title}
                onChange={(e) =>
                  setExcluded((prev) => ({ ...prev, [r.song.id]: !e.target.checked }))
                }
              />
              <div className={styles.bulkPreviewCol}>
                <div className={styles.bulkOrigTitle}>
                  {r.song.title}
                  {r.changed && <span className={styles.bulkChangedTag}>{t('practice.bulkChangedTag')}</span>}
                </div>
                <input
                  type="text"
                  className={`inpField ${styles.bulkRowInp}`}
                  maxLength={300}
                  value={r.next}
                  disabled={busy}
                  onChange={(e) => setManual((prev) => ({ ...prev, [r.song.id]: e.target.value }))}
                />
              </div>
            </div>
          ))
        )}
      </div>

      {err && (
        <p className={styles.modalDesc} role="alert">
          <span className={styles.presetDialogErr}>{err}</span>
        </p>
      )}
    </PlayerDialog>
  );
}

export default PracticePage;
