// frontend/src/pages/NotesPage.tsx
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { SafeLink } from '../components/common/SafeLink';
import { auth, canUseAi, useAuth } from '../lib/auth';
import { AnalysisJobDto, apiClient, CreditEstimateDto, NoteDocSummaryDto, NoteFolderDto, NoteSummaryDto } from '../lib/apiClient';
import { thumb, videoIdFrom } from '../lib/security';
import { describeAnalyzeRequestError, describeJobError } from '../lib/jobError.mts';
import { checkNoteRange, ESTIMATE_DEBOUNCE_MS, jobStage, rangeBody, retryDraft } from '../lib/noteForm.mts';
import type { NoteRangeError } from '../lib/noteForm.mts';
import { t, type I18nKey } from '../lib/i18n.mts';
import { DialogCloseButton, IconButton } from '../components/common/IconButton';
import iconStyles from '../components/common/IconButton.module.css';
import { NotesHeader } from '../components/notes/NotesHeader';
import { useNotesSession } from '../lib/useNotesSession';
import { NoteCard } from '../components/notes/NoteCard';
import { FolderDialog, NoteFolderNav, ProDialog } from '../components/notes/NoteFolderNav';
import { NoteUploadDialog } from '../components/notes/NoteUploadDialog';
import {
  describeUploadError,
  folderFromSearch,
  folderToQuery,
  NOTE_TITLE_MAX,
  workspaceItems,
  type FolderPick,
  type NoteKindFilter,
} from '../lib/noteWorkspace.mts';
import noteStyles from '../components/notes/notes.module.css';
import styles from './NotesPage.module.css';

export const NOTE_FORM_TAGS: ReadonlyArray<string> = [
  '화성', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  '사운드 디자인', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  'DAW/MIDI',
  '리듬', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  '편곡', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  '믹싱', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  'TAB',
];

export const NOTE_TAG_KEY: Record<string, I18nKey> = {
  '화성': 'notes.tagHarmony', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  '사운드 디자인': 'notes.tagSoundDesign', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  'DAW/MIDI': 'notes.tagDawMidi',
  '리듬': 'notes.tagRhythm', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  '편곡': 'notes.tagArrangement', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  '믹싱': 'notes.tagMixing', // i18n-keep: 서버 전송 및 비교용 태그 데이터(D5-1)
  'TAB': 'notes.tagTab',
};

export function noteTagLabel(tag: string): string {
  return NOTE_TAG_KEY[tag] ? t(NOTE_TAG_KEY[tag]) : tag;
}

export const NOTE_FILTER_TAGS: ReadonlyArray<string> = ['', ...NOTE_FORM_TAGS];

/** M2-1b: 첫 진입 때 골라 둔 태그(앱 명세 §3.1-2 "기본 화성") */
const DEFAULT_FORM_TAGS: ReadonlyArray<string> = ['화성']; // i18n-keep: 서버 태그 기본값(D5-1)

/** M2-1c: 구간 오류 → 문구 키 */
const RANGE_ERROR_KEY = { format: 'notes.range.errFormat', order: 'notes.range.errOrder' } as const;
const rangeErrorText = (e: NoteRangeError): string => (e ? t(RANGE_ERROR_KEY[e]) : '');

type EstimateState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; estimated: number; reserve: number }
  | { kind: 'error' };

function formatAgo(iso?: string | null): string {
  if (!iso) return '';
  const diffSec = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diffSec < 60) return t('notes.agoJustNow');
  if (diffSec < 3600) return t('notes.agoMinutes', { m: Math.floor(diffSec / 60) });
  if (diffSec < 86400) return t('notes.agoHours', { h: Math.floor(diffSec / 3600) });
  return new Date(iso).toLocaleDateString('ko-KR');
}

type WorkspaceDialog =
  | { kind: 'ai'; view: 'jobs' | 'create' }
  | { kind: 'block' | 'upload'; trigger: HTMLElement | null }
  | { kind: 'folder'; mode: 'create' | 'rename' | 'color'; folder?: NoteFolderDto; trigger: HTMLElement }
  | { kind: 'pro'; feature: 'folders' | 'upload'; trigger: HTMLElement };

type ReadState = 'loading' | 'ready' | 'error';

export function NotesPage(): React.ReactElement {
  const authState = useAuth();
  const generation = auth.getSessionGeneration();
  useEffect(() => {
    document.title = '학습 노트 · RE:DO'; // i18n-keep: RZ3-4
  }, []);
  return (
    <AppShell activeNav="notes">
      <NotesWorkspace key={`${authState.user?.id ?? ''}:${generation}`} authState={authState} generation={generation} />
    </AppShell>
  );
}

function NotesWorkspace({ authState, generation }: { authState: ReturnType<typeof useAuth>; generation: number }) {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const activeUid = authState.user?.id ?? null;
  const sessionIsCurrent = useNotesSession(activeUid, generation);
  const [modal, setModal] = useState<WorkspaceDialog | null>(null);
  const aiView = modal?.kind === 'ai' ? modal.view : null;
  const aiDialog = useRef<HTMLDialogElement>(null);
  const aiDiscardDialog = useRef<HTMLDialogElement>(null);
  const aiResumeFocus = useRef<HTMLElement | null>(null);
  const [aiDiscard, setAiDiscard] = useState(false);
  const aiTrigger = useRef<HTMLButtonElement>(null);
  const uploadTrigger = useRef<HTMLButtonElement>(null);
  const uploadMenu = useRef<HTMLDivElement>(null);
  const jobReturnId = useRef('noteAiCreate');
  const draftBaseline = useRef('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [jobsState, setJobsState] = useState<ReadState>('loading');

  useLayoutEffect(() => {
    if (!menuOpen) return;
    uploadMenu.current?.querySelector('button')?.focus();
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !uploadMenu.current?.contains(event.target) && !uploadTrigger.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [menuOpen]);

  // 노트북 ⋯ 메뉴(이름 바꾸기·색·삭제) — UPLOAD 메뉴와 같은 열기·닫기 규칙(S-09)
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const folderMenuTrigger = useRef<HTMLButtonElement>(null);
  const folderMenu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!folderMenuOpen) return;
    folderMenu.current?.querySelector('button')?.focus();
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !folderMenu.current?.contains(event.target) && !folderMenuTrigger.current?.contains(event.target)) {
        setFolderMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [folderMenuOpen]);

  const [urlVal, setUrlVal] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>(() => [...DEFAULT_FORM_TAGS]);
  const [memoVal, setMemoVal] = useState('');
  const [optOpen, setOptOpen] = useState(false); // M2-1b: 구간·메모 옵션 접기(처음엔 접힘)
  // M2-1c: 분석 구간(시작~끝) 칸 글자. 초·오류는 렌더 때 계산(docs/rules/frontend-state.md §2)
  const [startText, setStartText] = useState('');
  const [endText, setEndText] = useState('');
  const range = checkNoteRange(startText, endText);
  const optFilled = Boolean(memoVal.trim() || startText.trim() || endText.trim());
  const startInputRef = useRef<HTMLInputElement>(null);
  const [formMsg, setFormMsg] = useState<{ text: string; kind: '' | 'ok' | 'err' }>({ text: '', kind: '' });
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false); // state 반영 전 같은 순간의 두 번째 제출 막기(VideoAnalyzeForm GA-4와 같은 방식)

  const [jobs, setJobs] = useState<AnalysisJobDto[]>([]);
  const [notes, setNotes] = useState<NoteSummaryDto[]>([]);
  const [filterTag, setFilterTag] = useState('');
  const filterTagRef = useRef(filterTag);
  filterTagRef.current = filterTag;


  const notesReqSeqRef = useRef(0);
  const jobsReqSeqRef = useRef(0);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeJobIdsRef = useRef<Set<string>>(new Set());
  const acceptedJobs = useRef(new Map<string, AnalysisJobDto>());

  // NT-2a: 워크스페이스(노트북·자료 노트). 목록은 한 번에 받고 노트북·종류는 클라이언트에서 거른다(명세/NT-2 §4.2)
  const [folders, setFolders] = useState<NoteFolderDto[]>([]);
  const [docs, setDocs] = useState<NoteDocSummaryDto[]>([]);
  const [folderState, setFolderState] = useState<ReadState>('loading');
  const [docsState, setDocsState] = useState<ReadState>('loading');
  const [notesState, setNotesState] = useState<ReadState>('loading');
  const wsSeqRef = useRef(0);
  const foldersSeqRef = useRef(0);
  const workspaceRead = useRef<AbortController | null>(null);
  const folderRead = useRef<AbortController | null>(null);
  const writePending = useRef(false);
  const pick = folderFromSearch(search);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [kind, setKind] = useState<NoteKindFilter>('all');
  const [wsBusy, setWsBusy] = useState(false);
  const [wsMsg, setWsMsg] = useState('');

  const loggedIn = Boolean(activeUid && apiClient.isLoggedIn());
  // M1-3c: 분석 가능 여부는 /me limits.ai(무료 false). /me를 받기 전에는 막지 않는다(서버가 403으로 판단)
  const permissionsPending = loggedIn && authState.me === null;
  const tierBlocked = loggedIn && Boolean(authState.me) && !canUseAi(authState.me);
  const pickedVideoId = videoIdFrom(urlVal);

  // M2-1b: 예상 크레딧은 /me를 받았고 AI를 쓸 수 있을 때만 묻는다. 잔액 = 월 지급 + 구매
  const aiReady = loggedIn && Boolean(authState.me) && canUseAi(authState.me);
  const balance = authState.me?.credits ? authState.me.credits.monthly + authState.me.credits.purchased : null;

  // M2-1b: 예상 크레딧 — URL이 멈추면 ESTIMATE_DEBOUNCE_MS 뒤 한 번만 묻는다. 늦게 온 응답·다른 계정 응답은 버린다(docs/rules/frontend-state.md §1)
  const [estimate, setEstimate] = useState<EstimateState>({ kind: 'idle' });
  const estimateSeqRef = useRef(0);
  const estimateCacheRef = useRef<Map<string, CreditEstimateDto>>(new Map());

  // M2-1c: 구간도 반영 — 잘못된 구간이면 묻지 않는다(칸 아래 안내가 대신). 캐시 키 = 계정·영상·구간
  const estStart = range.error ? null : range.startSec;
  const estEnd = range.error ? null : range.endSec;
  const rangeInvalid = Boolean(range.error);
  useEffect(() => {
    const mySeq = ++estimateSeqRef.current; // 이전 요청 무효화
    const vid = pickedVideoId;
    const uid = activeUid;
    if (aiView !== 'create' || !vid || !uid || !aiReady || rangeInvalid) {
      setEstimate({ kind: 'idle' });
      return;
    }
    const span = rangeBody({ startSec: estStart, endSec: estEnd, error: '' });
    const cacheKey = `${uid}|${vid}|${estStart ?? ''}|${estEnd ?? ''}`;
    const cached = estimateCacheRef.current.get(cacheKey);
    if (cached) {
      setEstimate({ kind: 'ok', estimated: cached.estimatedCredits, reserve: cached.reserveCredits });
      return;
    }
    setEstimate({ kind: 'loading' });
    const timer = setTimeout(async () => {
      try {
        const r = await apiClient.credits.estimate({ kind: 'note', url: `https://www.youtube.com/watch?v=${vid}`, ...span });
        if (mySeq !== estimateSeqRef.current || !sessionIsCurrent()) return; // 무효화된 응답 버림
        if (!r || !Number.isFinite(r.estimatedCredits) || !Number.isFinite(r.reserveCredits)) throw new Error('bad estimate');
        estimateCacheRef.current.set(cacheKey, r);
        setEstimate({ kind: 'ok', estimated: r.estimatedCredits, reserve: r.reserveCredits });
      } catch {
        if (mySeq !== estimateSeqRef.current || !sessionIsCurrent()) return;
        setEstimate({ kind: 'error' }); // 배지만 바꾼다. 요청 버튼은 막지 않는다(서버가 판단)
      }
    }, ESTIMATE_DEBOUNCE_MS);
    return () => { ++estimateSeqRef.current; clearTimeout(timer); }; // 입력이 또 바뀌면 아직 안 보낸 요청 취소
  }, [aiView, pickedVideoId, aiReady, activeUid, estStart, estEnd, rangeInvalid]);

  // M2-1b: 진행 중 작업의 경과 시간 — 진행 중 작업이 있을 때만 1초마다 다시 그린다
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasActiveJob = jobs.some((j) => j && (j.status === 'queued' || j.status === 'running'));
  useEffect(() => {
    if (!hasActiveJob) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasActiveJob]);

  const draftKey = JSON.stringify([urlVal, [...selectedTags].sort(), memoVal, startText, endText]);
  const openCreate = (url = '') => {
    setUrlVal(url);
    setSelectedTags([...DEFAULT_FORM_TAGS]);
    setMemoVal('');
    setStartText('');
    setEndText('');
    setOptOpen(false);
    setFormMsg({ text: '', kind: '' });
    draftBaseline.current = JSON.stringify([url, [...DEFAULT_FORM_TAGS].sort(), '', '', '']);
    jobReturnId.current = 'noteAiCreate';
    setModal({ kind: 'ai', view: 'create' });
  };

  useEffect(() => {
    const q = new URLSearchParams(search);
    if (!authState.restored || !q.has('url')) return;
    openCreate(q.get('url') ?? '');
    q.delete('url');
    navigate({ pathname, search: q.toString(), hash }, { replace: true });
  }, [authState.restored, pathname, search, hash, navigate]);

  const aiOpen = aiView !== null;
  useLayoutEffect(() => {
    if (!aiOpen) return;
    const el = aiDialog.current;
    el?.showModal();
    return () => {
      el?.close();
      if (aiTrigger.current?.isConnected && generation === auth.getSessionGeneration()) aiTrigger.current.focus();
    };
  }, [aiOpen]);
  useLayoutEffect(() => {
    if (aiView === 'create') {
      if (jobReturnId.current !== 'noteAiCreate') startInputRef.current?.focus();
      else aiDialog.current?.querySelector<HTMLInputElement>('#url')?.focus();
    } else if (aiView === 'jobs') {
      const frame = requestAnimationFrame(() => {
        const element = aiDialog.current;
        if (!sessionIsCurrent() || !element?.open) return;
        const previous = document.getElementById(jobReturnId.current);
        (previous ?? element.querySelector<HTMLElement>('#noteAiTitle'))?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [aiView]);

  useLayoutEffect(() => {
    if (aiDiscard) aiDiscardDialog.current?.showModal();
  }, [aiDiscard]);

  const showJobs = () => {
    ++estimateSeqRef.current;
    setEstimate({ kind: 'idle' });
    setModal({ kind: 'ai', view: 'jobs' });
  };

  const closeAi = () => {
    if (submittingRef.current) return;
    if (aiView === 'jobs') {
      setModal(null);
    } else if (draftKey === draftBaseline.current) {
      showJobs();
    } else {
      aiResumeFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setAiDiscard(true);
    }
  };

  const finishAiDiscard = (discard: boolean) => {
    aiDiscardDialog.current?.close();
    setAiDiscard(false);
    if (discard) showJobs();
    else aiResumeFocus.current?.focus();
    aiResumeFocus.current = null;
  };

  const loadNotesOnly = async (tag: string, uid: string | null) => {
    if (!uid || !apiClient.isLoggedIn() || !sessionIsCurrent()) return;
    const mySeq = ++notesReqSeqRef.current;
    setNotesState((state) => state === 'error' ? 'loading' : state);
    try {
      const list = await apiClient.notes.list(tag);
      if (mySeq !== notesReqSeqRef.current || !sessionIsCurrent()) return;
      setNotes(list);
      setNotesState('ready');
    } catch {
      if (mySeq === notesReqSeqRef.current && sessionIsCurrent()) setNotesState('error');
    }
  };

  const reloadFolders = async (uid: string | null) => {
    if (!uid || !sessionIsCurrent()) return;
    folderRead.current?.abort();
    const controller = new AbortController();
    folderRead.current = controller;
    const seq = ++foldersSeqRef.current;
    try {
      const list = await apiClient.noteWorkspace.listNoteFolders(controller.signal);
      if (!sessionIsCurrent() || seq !== foldersSeqRef.current) return;
      setFolders(list);
      setFolderState('ready');
    } catch {
      if (!controller.signal.aborted && sessionIsCurrent() && seq === foldersSeqRef.current) setFolderState('error');
    }
  };

  const loadWorkspace = async (uid: string | null) => {
    if (!uid || !sessionIsCurrent()) return;
    workspaceRead.current?.abort();
    const controller = new AbortController();
    workspaceRead.current = controller;
    const seq = ++wsSeqRef.current;
    setDocsState((state) => state === 'error' ? 'loading' : state);
    setFolderState((state) => state === 'error' ? 'loading' : state);
    void reloadFolders(uid);
    try {
      const list = await apiClient.noteWorkspace.listNoteDocs(undefined, controller.signal);
      if (!sessionIsCurrent() || seq !== wsSeqRef.current) return;
      setDocs(list);
      setDocsState('ready');
    } catch {
      if (!controller.signal.aborted && sessionIsCurrent() && seq === wsSeqRef.current) setDocsState('error');
    }
  };

  const refreshJobsAndNotes = async (uid: string | null) => {
    if (!uid || !apiClient.isLoggedIn() || !sessionIsCurrent()) return;
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    const mySeq = ++jobsReqSeqRef.current;
    try {
      const fetchedJobs = await apiClient.notes.listJobs();
      if (mySeq !== jobsReqSeqRef.current || !sessionIsCurrent()) return;
      for (const job of fetchedJobs) acceptedJobs.current.delete(job.id);
      const visibleJobs = [...acceptedJobs.current.values(), ...fetchedJobs];
      setJobs(visibleJobs);
      setJobsState('ready');
      const newlyFinished = fetchedJobs.some((job) => job.status === 'done' && activeJobIdsRef.current.has(job.id));
      activeJobIdsRef.current = new Set(visibleJobs.filter((job) => job.status === 'queued' || job.status === 'running').map((job) => job.id));
      if (newlyFinished) void loadNotesOnly(filterTagRef.current, uid);
    } catch {
      if (mySeq === jobsReqSeqRef.current && sessionIsCurrent()) setJobsState('error');
    } finally {
      if (mySeq === jobsReqSeqRef.current && sessionIsCurrent() && activeJobIdsRef.current.size > 0) {
        pollTimerRef.current = setTimeout(() => void refreshJobsAndNotes(uid), 5000);
      }
    }
  };

  useEffect(() => {
    void loadWorkspace(activeUid);
    void refreshJobsAndNotes(activeUid);
    void loadNotesOnly(filterTagRef.current, activeUid);
    return () => {
      ++notesReqSeqRef.current;
      ++jobsReqSeqRef.current;
      workspaceRead.current?.abort();
      folderRead.current?.abort();
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, [activeUid]);

  const toggleFormTag = (tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (aiView !== 'create' || !sessionIsCurrent() || permissionsPending) return;
    if (!pickedVideoId) {
      setFormMsg({ text: t('notes.errNotYoutubeUrl'), kind: 'err' });
      return;
    }
    if (range.error) {
      setOptOpen(true); // 접혀 있어도 고칠 칸을 보여 준다
      setFormMsg({ text: rangeErrorText(range.error), kind: 'err' });
      return;
    }
    if (selectedTags.length === 0) {
      setFormMsg({ text: t('notes.errSelectTag'), kind: 'err' });
      return;
    }
    if (!loggedIn) {
      setFormMsg({ text: t('notes.errLoginRequired'), kind: 'err' });
      return;
    }
    if (tierBlocked) {
      setFormMsg({ text: t('notes.errProRequired'), kind: 'err' });
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormMsg({ text: t('notes.sendingAnalyzeReq'), kind: '' });
    try {
      const orderedTags = NOTE_FORM_TAGS.filter((t) => selectedTags.includes(t));
      const r = await apiClient.notes.analyze({
        url: `https://www.youtube.com/watch?v=${pickedVideoId}`,
        tags: orderedTags,
        memo: memoVal.trim(),
        ...rangeBody(range),
      });
      if (!sessionIsCurrent()) return;
      if (r.jobId) {
        activeJobIdsRef.current.add(r.jobId);
        const job: AnalysisJobDto = {
          id: r.jobId,
          kind: 'note',
          url: `https://www.youtube.com/watch?v=${pickedVideoId}`,
          tags: orderedTags,
          status: r.status,
          reservedCredits: r.reservedCredits,
          createdAt: new Date().toISOString(),
        };
        acceptedJobs.current.set(job.id, job);
        setJobs((current) => [job, ...current.filter((item) => item.id !== job.id)]);
      }
      const reserved = typeof r.reservedCredits === 'number' ? t('notes.reservedCredits', { n: r.reservedCredits }) : '';
      setReceipt(t('notes.analyzeRequested', { reserved }));
      setModal({ kind: 'ai', view: 'jobs' });
      void auth.fetchMe();
      void refreshJobsAndNotes(activeUid);
    } catch (err) {
      if (sessionIsCurrent()) setFormMsg({ text: describeAnalyzeRequestError(err), kind: 'err' });
    } finally {
      if (sessionIsCurrent()) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  const handleRetry = (job: AnalysisJobDto) => {
    if (submittingRef.current) return;
    const d = retryDraft(job, NOTE_FORM_TAGS, DEFAULT_FORM_TAGS);
    jobReturnId.current = `noteRetry-${job.id}`;
    draftBaseline.current = JSON.stringify([d.url, [...d.tags].sort(), d.memo, d.startText, d.endText]);
    setUrlVal(d.url);
    setSelectedTags(d.tags);
    setMemoVal(d.memo);
    setStartText(d.startText);
    setEndText(d.endText);
    setOptOpen(true);
    setFormMsg({ text: t('notes.retry.filled'), kind: '' });
    setModal({ kind: 'ai', view: 'create' });
  };

  // ---- NT-2a 워크스페이스 파생 값(렌더 때 계산 — frontend-state §2) ----
  const me = authState.me;
  const limits = me?.limits;
  const folderLocked = loggedIn && limits?.noteFolders === 0; // 무료: 노트북 만들기 불가
  const listsLoading = [folderState, docsState, notesState].includes('loading');
  const listsFailed = [folderState, docsState, notesState].includes('error');
  const effectivePick: FolderPick =
    pick !== 'all' && pick !== 'none' && folderState === 'ready' && !folders.some((f) => f.id === pick) ? 'all' : pick;
  const selectedFolder = effectivePick !== 'all' && effectivePick !== 'none' ? folders.find((f) => f.id === effectivePick) : undefined;
  const items = workspaceItems(notes, docs, effectivePick, filterTag && kind === 'video' ? 'ai' : kind);
  const allCount = notes.length + docs.length;
  const noneCount = notes.filter((n) => !n.folderId).length + docs.filter((d) => !d.folderId).length;
  const quota =
    loggedIn && typeof me?.usage?.fileBytes === 'number'
      ? { used: me.usage.fileBytes, limit: typeof limits?.fileBytes === 'number' ? limits.fileBytes : null }
      : null;
  const attentionJobs = jobs.filter((job) => job.status !== 'done').length;
  const aiLabel = t('notes.ws.aiJobs');

  const choosePick = (next: FolderPick) => {
    if (next === effectivePick) return;
    const q = new URLSearchParams(search);
    const v = folderToQuery(next);
    if (v) q.set('folder', v);
    else q.delete('folder');
    // Create a router history entry so BlockEditor can block back navigation to this folder.
    navigate({ pathname, search: q.toString(), hash });
  };

  const chooseKind = (next: NoteKindFilter) => {
    if (next === kind) return;
    setKind(next);
    setTagsOpen(false);
    if (next !== 'video' && filterTagRef.current) {
      // 태그 필터는 AI 노트 전용 — 다른 종류로 가면 풀고 전체 AI 노트를 다시 받는다
      setFilterTag('');
      filterTagRef.current = '';
      void loadNotesOnly('', activeUid);
    }
  };

  /** 쓰기 공통: 같은 계정일 때만 결과를 반영한다. 실패는 문구로 던진다 */
  const wsWrite = async <T,>(fn: () => Promise<T>, apply: (r: T) => void): Promise<void> => {
    if (!sessionIsCurrent()) return;
    if (writePending.current) throw new Error(t('notes.ws.actionError'));
    writePending.current = true;
    setWsBusy(true);
    setWsMsg('');
    try {
      const result = await fn();
      if (!sessionIsCurrent()) return;
      apply(result);
      void loadWorkspace(activeUid);
      void loadNotesOnly(filterTagRef.current, activeUid);
    } catch (err) {
      if (!sessionIsCurrent()) return;
      const e = err as { code?: string; status?: number; data?: unknown };
      throw new Error(e && (e.code || e.status) ? describeUploadError(e).text : t('notes.ws.actionError'));
    } finally {
      if (sessionIsCurrent()) {
        writePending.current = false;
        setWsBusy(false);
      }
    }
  };

  const alignFolderHeader = loggedIn;
  const reorderFolders = async (ids: string[]) => {
    if (wsBusy || writePending.current) return;
    await wsWrite(() => apiClient.noteWorkspace.reorderNoteFolders(ids), (list) => {
      if (list.length) setFolders(list);
    }).catch((err: Error) => setWsMsg(err.message));
  };

  const deleteFolder = (folder: NoteFolderDto) => {
    if (!window.confirm(t('notes.ws.deleteFolderConfirm', { name: folder.name }))) return;
    void wsWrite(() => apiClient.noteWorkspace.deleteNoteFolder(folder.id), () => {
      // 서버가 안의 노트를 기본 노트북으로 옮긴다
      setFolders((list) => list.filter((f) => f.id !== folder.id));
      setNotes((list) => list.map((n) => (n.folderId === folder.id ? { ...n, folderId: null } : n)));
      setDocs((list) => list.map((d) => (d.folderId === folder.id ? { ...d, folderId: null } : d)));
      if (effectivePick === folder.id) choosePick('all');
    }).catch((err: Error) => setWsMsg(err.message));
  };

  const openUploadItem = (kind: 'block' | 'upload') => {
    setMenuOpen(false);
    const trigger = uploadTrigger.current;
    setModal({ kind, trigger });
  };

  // UR2-1: 상단 업로드 메뉴 `노트북 업로드` → notes.html?action=upload (NOTES 계약 §6, UR2 명세 §2.2·§3.6)
  // 로그인·권한 확인이 끝나면 `파일 업로드`를 누른 것처럼 한 번 열고 action을 지운다(replace — 새로고침·뒤로가기로 다시 안 열림)
  useEffect(() => {
    const q = new URLSearchParams(search);
    const action = q.get('action');
    if (!authState.restored || (action !== 'upload' && action !== 'jobs' && action !== 'block')) return;
    if (activeUid && (!loggedIn || permissionsPending)) return;
    if (action === 'jobs') setModal({ kind: 'ai', view: 'jobs' });
    else if (loggedIn) openUploadItem(action);
    q.delete('action');
    navigate({ pathname, search: q.toString(), hash }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openUploadItem은 매 렌더 새로 만들어지는 setState 묶음이다
  }, [authState.restored, activeUid, loggedIn, permissionsPending, pathname, search, hash, navigate]);
  const openFolderCreate = (trigger: HTMLElement) => {
    if (folderLocked) setModal({ kind: 'pro', feature: 'folders', trigger });
    else setModal({ kind: 'folder', mode: 'create', trigger });
  };

  const keyGateVisible = !loggedIn || tierBlocked;
  const keyGateText = !loggedIn
    ? t('notes.errLoginRequired')
    : t('notes.gatePro');

  const folderTitle = selectedFolder ? selectedFolder.name : effectivePick === 'none' ? t('notes.ws.defaultFolder') : t('notes.ws.all');

  return (
    <>
      <NotesHeader view="notebooks">
        <div className={styles.headActions}>
          <button ref={aiTrigger} type="button" id="noteAiBtn" className={`${iconStyles.iconBtn} ${iconStyles.size40} ${styles.star}`}
            title={aiLabel} aria-label={aiLabel} aria-haspopup="dialog" data-align-group="notesActions:center-y"
            onClick={() => { jobReturnId.current = ''; setMenuOpen(false); setModal({ kind: 'ai', view: 'jobs' }); }}>
            <span aria-hidden="true">✦</span>
            {attentionJobs > 0 && <span className={styles.jobCount} aria-hidden="true">{attentionJobs}</span>}
          </button>
          {loggedIn && <div className={styles.uploadControl}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !menuOpen) return;
              event.preventDefault();
              setMenuOpen(false);
              uploadTrigger.current?.focus();
            }}>
            <button ref={uploadTrigger} type="button" className={styles.uploadPill} id="noteUploadBtn"
              aria-expanded={menuOpen} aria-controls="noteUploadMenu" data-primary-cta="true"
              data-align-group="notesActions:center-y" onClick={() => setMenuOpen((open) => !open)}>UPLOAD <span aria-hidden="true">⌄</span></button>
            <div ref={uploadMenu} className={styles.uploadMenu} id="noteUploadMenu" hidden={!menuOpen}>
              <button type="button" id="noteBlockAddBtn" onClick={() => openUploadItem('block')}>{t('notes.block.create')}</button>
              <button type="button" id="noteUploadItem" disabled={permissionsPending} onClick={() => openUploadItem('upload')}>
                {t('notes.ws.upload')}
              </button>
            </div>
          </div>}
        </div>
      </NotesHeader>

      {aiOpen && <dialog ref={aiDialog} id="noteAiDialog" className={`${noteStyles.dialog} ${noteStyles.sheet} ${styles.aiDialog}`}
        aria-labelledby="noteAiTitle"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          event.preventDefault();
          if (aiDiscard) finishAiDiscard(false);
          else closeAi();
        }}
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          event.stopPropagation();
          event.preventDefault();
          closeAi();
        }}>
        <div className={styles.aiBody}>
          <div className={noteStyles.dialogHead}>
            <h2 id="noteAiTitle" tabIndex={-1}>{t(aiView === 'create' ? 'notes.ws.newVideo' : 'notes.titleJobs')}</h2>
            <DialogCloseButton size={40} label={t('notes.ws.close')} onClick={closeAi} disabled={submitting} />
          </div>
          <div className={styles.aiContent}>
          {aiView === 'create' ? <>
              <div className={`card key-gate-box ${styles.keyGateBox}`} id="keyGateBox" hidden={!keyGateVisible}>
                <p id="keyGateMsg">{keyGateText}</p>
                <div className={styles.keyGateActions}>
                  {loggedIn ? (
                    <SafeLink href="settings.html#credits">{t('notes.linkSettingsCredits')}</SafeLink>
                  ) : (
                    <SafeLink href="settings.html#account">{t('notes.linkLogin')}</SafeLink>
                  )}
                </div>
              </div>

              <form className={`note-form ${styles.noteForm}`} id="form" onSubmit={handleSubmit}>
                <label className={styles.field}>
                  <span className={styles.lab}>{t('notes.labYoutubeUrl')}</span>
                  <input
                    className="inpField"
                    id="url"
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=..."
                    autoComplete="off"
                    required
                    value={urlVal}
                    onChange={(e) => setUrlVal(e.target.value)}
                  />
                  <span
                    className={`preview ${styles.preview} ${pickedVideoId ? `show ${styles.previewShow}` : ''}`}
                    id="preview"
                  >
                    <img src={pickedVideoId ? thumb(pickedVideoId) : undefined} alt="" />
                    <span className="hint">{t('notes.hintVideoConfirmed')}</span>
                  </span>
                </label>

                <div className={styles.field}>
                  <span className={styles.lab}>{t('notes.labTags')}</span>
                  <div className={`tags ${styles.tags}`} id="tags" role="group" aria-label={t('notes.ariaTags')}>
                    {NOTE_FORM_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={styles.tagBtn}
                        aria-pressed={selectedTags.includes(tag)}
                        onClick={() => toggleFormTag(tag)}
                      >
                        {noteTagLabel(tag)}
                      </button>
                    ))}
                  </div>
                  <span className="hint">{t('notes.hintTags')}</span>
                </div>

                <div className={styles.optBlock}>
                  <button
                    type="button"
                    className={`ghostBtn ${styles.optToggle}`}
                    id="noteOptToggle"
                    aria-expanded={optOpen}
                    aria-controls="noteOptPanel"
                    onClick={() => setOptOpen((v) => !v)}
                  >
                    {optOpen ? t('notes.opt.close') : optFilled ? t('notes.opt.openFilled') : t('notes.opt.open')}
                  </button>
                  <div id="noteOptPanel" className={styles.optPanel} hidden={!optOpen}>
                    <div className={styles.field}>
                      <div className={styles.rangeRow}>
                        <label className={styles.field}>
                          <span className={styles.lab}>
                            {t('notes.range.start')} <span className="hint">{t('notes.range.optional')}</span>
                          </span>
                          <input
                            ref={startInputRef}
                            className="inpField"
                            id="noteStart"
                            type="text"
                            placeholder={t('notes.range.startPh')}
                            autoComplete="off"
                            value={startText}
                            aria-invalid={range.error ? true : undefined}
                            aria-describedby="noteRangeHelp"
                            data-align-group="noteRange:top,height@390"
                            onChange={(e) => setStartText(e.target.value)}
                          />
                        </label>
                        <label className={styles.field}>
                          <span className={styles.lab}>
                            {t('notes.range.end')} <span className="hint">{t('notes.range.optional')}</span>
                          </span>
                          <input
                            className="inpField"
                            id="noteEnd"
                            type="text"
                            placeholder={t('notes.range.endPh')}
                            autoComplete="off"
                            value={endText}
                            aria-invalid={range.error ? true : undefined}
                            aria-describedby="noteRangeHelp"
                            data-align-group="noteRange:top,height@390"
                            onChange={(e) => setEndText(e.target.value)}
                          />
                        </label>
                      </div>
                      <span id="noteRangeHelp">
                        {range.error ? (
                          <span className={styles.rangeErr} id="noteRangeErr">
                            {rangeErrorText(range.error)}
                          </span>
                        ) : (
                          <span className="hint">{t('notes.range.hint')}</span>
                        )}
                      </span>
                    </div>
                    <label className={styles.field}>
                      <span className={styles.lab}>
                        {t('notes.labMemo')} <span className="hint">{t('notes.range.optional')}</span>
                      </span>
                      <textarea
                        className="inpField"
                        id="memo"
                        placeholder={t('notes.phMemo')}
                        value={memoVal}
                        maxLength={2000}
                        onChange={(e) => setMemoVal(e.target.value)}
                      />
                    </label>
                  </div>
                </div>

                <div className={styles.submitRow}>
                  <button
                    className={`ghostBtn ${styles.submitBtn}`}
                    id="submit"
                    type="submit"
                    data-align-group="submitRow:center-y"
                    disabled={submitting || permissionsPending || keyGateVisible}
                  >
                    {t('notes.btnAnalyze')}
                  </button>
                  {estimate.kind !== 'idle' && (
                    <span
                      className={styles.estimate}
                      id="noteEstimate"
                      data-estimate={estimate.kind}
                      data-align-group="submitRow:center-y"
                      aria-live="polite"
                    >
                      {estimate.kind === 'loading'
                        ? t('notes.estimate.loading')
                        : estimate.kind === 'ok'
                          ? t('notes.estimate.ok', { n: estimate.estimated, balance: balance ?? 0 })
                          : t('notes.estimate.error')}
                    </span>
                  )}
                </div>
                {estimate.kind === 'ok' && balance !== null && balance < estimate.reserve && (
                  <p className={styles.creditWarn} id="noteCreditWarn">
                    {t('notes.estimate.low', { reserve: estimate.reserve, balance })}{' '}
                    <SafeLink href="settings.html#credits">{t('notes.estimate.creditsLink')}</SafeLink>
                  </p>
                )}
                <p className={styles.betaNotice} id="notesBetaNotice">
                  {t('beta.notice')}
                </p>
                <p className={`msg${formMsg.kind ? ' ' + formMsg.kind : ''}`} id="msg" role="status">
                  {formMsg.text}
                </p>
              </form>

          </> : <>
              <button className="pillBtn" id="noteAiCreate" type="button" onClick={() => openCreate()}>{t('notes.ws.newVideo')}</button>
              {receipt && <p id="noteAiReceipt" role="status">{receipt}</p>}
              {loggedIn && jobsState === 'error' && <p role="alert">{t('notes.ws.loadError')}{' '}
                <button type="button" className={styles.textBtn} onClick={() => void refreshJobsAndNotes(activeUid)}>{t('notes.ws.reload')}</button>
              </p>}
              <ul className={`runs ${styles.runs}`} id="jobs">
                {!loggedIn ? (
                  <li>{t('notes.errLoginRequired')}</li>
                ) : jobs.length === 0 ? (
                  jobsState !== 'error' && <li className={`empty ${styles.empty}`}>{t(jobsState === 'loading' ? 'notes.ws.loading' : 'notes.emptyJobs')}</li>
                ) : (
                  jobs.map((job) => {
                    const vid = videoIdFrom(job.url || '');
                    const tagStr = Array.isArray(job.tags) && job.tags.length > 0 ? job.tags.map(noteTagLabel).join(', ') : t('notes.noTags');
                    const timeStr = formatAgo(job.createdAt);
                    const title = job.kind === 'progression' ? t('notes.ws.progressionJob') : tagStr;
                    const why = job.status === 'failed' ? describeJobError(job.error) : null;
                    const stage = jobStage(job, nowMs); // 대기·분석 중이면 경과 시간 배지·안내, 끝났으면 null
                    const canRetry = job.status === 'failed' && job.kind !== 'progression'; // 코드 진행 작업은 CHORDS 폼에서
                    return (
                      <li key={job.id} className={`run ${styles.runItem}`}>
                        <div data-align-group={canRetry ? 'jobRetry:left' : undefined}>
                          <div className={`t ${styles.runTitle}`}>
                            {vid ? (
                              <SafeLink href={`https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`} external>
                                {title}
                              </SafeLink>
                            ) : title}
                          </div>
                          <div
                            className={`sub ${styles.runSub}`}
                            data-layout-ignore="G3: 작업 줄 URL은 한 줄 말줄임(줄 높이 고정)" // i18n-keep: G3 레이아웃 무시 속성(D5-3)
                          >
                            {(timeStr ? `${timeStr} · ` : '') + (job.url || '')}
                          </div>
                          {why && (
                            <div className={styles.runHint} data-error-code={why.code} title={why.detail || undefined}>
                              {why.hint}
                            </div>
                          )}
                          {stage && (
                            <div className={styles.runHint} data-job-stage={stage.stage}>
                              {stage.hint}
                            </div>
                          )}
                        </div>
                        <div className={`acts ${styles.runActs}`}>
                          {job.status === 'done' && job.noteId && (
                            <SafeLink
                              className={`badge ok ${styles.badge} ${styles.badgeOk}`}
                              href={`note.html?id=${encodeURIComponent(job.noteId)}`}
                            >
                              {t('notes.btnViewNote')}
                            </SafeLink>
                          )}
                          <span
                            className={`badge ${styles.badge} ${
                              job.status === 'done'
                                ? `ok ${styles.badgeOk}`
                                : job.status === 'failed'
                                  ? `fail ${styles.badgeFail}`
                                  : ''
                            }`}
                          >
                            {stage
                              ? stage.label
                              : job.status === 'done'
                                ? t('notes.statusDone')
                                : why
                                  ? why.title
                                  : t('notes.statusFailed')}
                          </span>
                        </div>
                        {canRetry && (
                          <button
                            type="button"
                            className={`ghostBtn ${styles.retryBtn}`}
                            id={`noteRetry-${job.id}`}
                            data-job-retry={job.id}
                            data-align-group="jobRetry:left"
                            disabled={submitting}
                            onClick={() => handleRetry(job)}
                          >
                            {why?.code === 'GEMINI_MAX_TOKENS' ? t('notes.retry.shorten') : t('notes.retry.again')}
                          </button>
                        )}
                      </li>
                    );
                  })
                )}
              </ul>

          </>}
          </div>
        </div>
        {aiDiscard && (
          <dialog ref={aiDiscardDialog} className={noteStyles.dialog} role="alertdialog" aria-labelledby="noteAiDiscardTitle"
            onCancel={(event) => {
              if (event.target !== event.currentTarget) return;
              event.stopPropagation();
              event.preventDefault();
              finishAiDiscard(false);
            }}>
            <div className={noteStyles.dialogForm}>
              <h2 id="noteAiDiscardTitle">{t('notes.ws.discard')}</h2>
              <div className={noteStyles.dialogActs}>
                <button type="button" className="ghostBtn" autoFocus onClick={() => finishAiDiscard(false)}>{t('notes.ws.keepEditing')}</button>
                <button type="button" className="ghostBtn" onClick={() => finishAiDiscard(true)}>{t('notes.ws.discardAction')}</button>
              </div>
            </div>
          </dialog>
        )}
      </dialog>}

      {!loggedIn && <p className={styles.workspaceLogin}>
        {t('notes.errLoginRequired')}{' '}<SafeLink href="settings.html#account">{t('notes.linkLogin')}</SafeLink>
      </p>}

      <div className={styles.ws} data-ws={loggedIn ? 'nav' : 'plain'}>
        {loggedIn && (
          <NoteFolderNav
            folders={folders}
            pick={effectivePick}
            allCount={allCount}
            noneCount={noneCount}
            folderLimit={limits?.noteFolders}
            quota={quota}
            busy={wsBusy || permissionsPending}
            locked={folderLocked}
            onAdd={openFolderCreate}
            onPick={choosePick}
            alignHeader={alignFolderHeader}
            onReorder={reorderFolders}
          />
        )}
        <div className={styles.wsMain} id="noteFolderHead" data-align-group="notesWs:top@961">
          <div className={styles.folderBar}>
            <div className={styles.filterTags} id="noteKindFilter" data-align-group={alignFolderHeader ? 'notesFolderHead:center-y@961' : undefined} role="group" aria-label={t('notes.ws.ariaKind')}>
              {([['all', 'notes.ws.kindAll'], ['block', 'notes.dc.note'], ['pdf', null], ['video', 'notes.dc.video'], ['image', 'notes.dc.image']] as const).map(([k, key]) => (
                <button key={k} type="button" className={styles.filterBtn} data-kind={k} aria-pressed={kind === k} onClick={() => chooseKind(k)}>
                  {key ? t(key) : 'PDF'}
                </button>
              ))}
            </div>
            {kind === 'video' && <button type="button" className={styles.tagToggle} id="noteTagsToggle"
              aria-label={t('notes.ariaTagFilter')} aria-expanded={tagsOpen} aria-controls="noteTagFilter"
              onClick={() => setTagsOpen(!tagsOpen)}>#</button>}
            {selectedFolder && (
              <div className={styles.folderMenuControl}
                onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFolderMenuOpen(false); }}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape' || !folderMenuOpen) return;
                  event.preventDefault();
                  setFolderMenuOpen(false);
                  folderMenuTrigger.current?.focus();
                }}>
                <IconButton ref={folderMenuTrigger} icon="more" id="noteFolderMenuBtn" disabled={wsBusy}
                  label={t('notes.ws.cardMenu', { title: selectedFolder.name })}
                  aria-expanded={folderMenuOpen} aria-controls="noteFolderMenu"
                  onClick={() => setFolderMenuOpen((open) => !open)} />
                <div ref={folderMenu} className={styles.uploadMenu} id="noteFolderMenu" hidden={!folderMenuOpen}>
                  <button type="button" id="noteFolderRename" disabled={wsBusy} onClick={(e) => {
                    setFolderMenuOpen(false);
                    setModal({ kind: 'folder', mode: 'rename', folder: selectedFolder, trigger: folderMenuTrigger.current ?? e.currentTarget });
                  }}>{t('notes.ws.rename')}</button>
                  <button type="button" id="noteFolderColor" disabled={wsBusy} onClick={(e) => {
                    setFolderMenuOpen(false);
                    setModal({ kind: 'folder', mode: 'color', folder: selectedFolder, trigger: folderMenuTrigger.current ?? e.currentTarget });
                  }}>{t('notes.ws.color')}</button>
                  <button type="button" id="noteFolderDelete" disabled={wsBusy} onClick={() => {
                    setFolderMenuOpen(false);
                    folderMenuTrigger.current?.focus();
                    deleteFolder(selectedFolder);
                  }}>{t('notes.ws.delete')}</button>
                </div>
              </div>
            )}
          </div>
          {wsMsg && <p className="msg err" id="noteWsMsg" role="alert">{wsMsg}</p>}
          <div className={`tags filter-tags ${styles.filterTags}`} id="noteTagFilter" role="group" aria-label={t('notes.ariaTagFilter')} hidden={!tagsOpen || kind !== 'video'}>
            {NOTE_FILTER_TAGS.map((tag) => (
              <button
                key={tag || 'all'}
                type="button"
                className={styles.filterBtn}
                aria-pressed={filterTag === tag}
                onClick={() => {
                  if (filterTag === tag) return;
                  setFilterTag(tag);
                  filterTagRef.current = tag;
                  void loadNotesOnly(tag, activeUid);
                }}
              >
                {tag ? noteTagLabel(tag) : t('notes.tagAll')}
              </button>
            ))}
          </div>

          <section className={`notes-list ${styles.notesList}`} id="notesList" tabIndex={-1} aria-label={folderTitle}>
            {loggedIn && listsFailed && <p role="alert">{t('notes.ws.loadError')}{' '}
              <button type="button" className={styles.textBtn} onClick={() => {
                void loadWorkspace(activeUid);
                void loadNotesOnly(filterTagRef.current, activeUid);
              }}>{t('notes.ws.reload')}</button>
            </p>}
            {loggedIn && listsLoading && !listsFailed && <p role="status">{t('notes.ws.loading')}</p>}
            {items.length === 0 ? (
              loggedIn && !listsLoading && !listsFailed && <div className={`empty ${styles.empty}`}>
                {filterTag && kind === 'video' ? (
                  <p>{t('notes.emptyFilteredNotes', { tag: noteTagLabel(filterTag) })}</p>
                ) : allCount > 0 ? (
                  <p>{t('notes.ws.emptyFolder')}</p>
                ) : (
                  <>
                    <p>{t('notes.emptyNotes')}</p>
                    {loggedIn && <p>{t('notes.ws.emptyHint')}</p>}
                  </>
                )}
              </div>
            ) : (
              items.map((it) =>
                it.type === 'ai' ? (
                  <NoteCard
                    key={it.key}
                    item={{ type: 'ai', note: it.note }}
                    folders={folders}
                    canMove={folders.length > 0 || Boolean(it.note.folderId)}
                    timeText={formatAgo(it.note.createdAt)}
                    tagLabel={noteTagLabel}
                    onMove={(folderId) =>
                      wsWrite(() => apiClient.notes.setFolder(it.note.id, folderId), () =>
                        setNotes((list) => list.map((n) => (n.id === it.note.id ? { ...n, folderId } : n))),
                      )
                    }
                    onRename={(title) =>
                      wsWrite(() => apiClient.notes.update(it.note.id, { title }), (r) =>
                        setNotes((list) => list.map((n) => (n.id === it.note.id ? { ...n, title: r?.title ?? title } : n))),
                      )
                    }
                    onDelete={() =>
                      wsWrite(() => apiClient.notes.remove(it.note.id), () => setNotes((list) => list.filter((n) => n.id !== it.note.id)))
                    }
                  />
                ) : (
                  <NoteCard
                    key={it.key}
                    item={{ type: 'doc', doc: it.doc }}
                    folders={folders}
                    canMove={folders.length > 0 || Boolean(it.doc.folderId)}
                    timeText={formatAgo(it.doc.updatedAt)}
                    tagLabel={noteTagLabel}
                    onMove={(folderId) =>
                      wsWrite(() => apiClient.noteWorkspace.updateNoteDoc(it.doc.id, { folderId }), (r) =>
                        setDocs((list) => list.map((d) => (d.id === it.doc.id ? { ...d, ...(r ?? {}), folderId } : d))),
                      )
                    }
                    onRename={(title) =>
                      wsWrite(() => apiClient.noteWorkspace.updateNoteDoc(it.doc.id, { title }), (r) =>
                        setDocs((list) => list.map((d) => (d.id === it.doc.id ? { ...d, ...(r ?? {}), title: r?.title ?? title } : d))),
                      )
                    }
                    onDelete={() =>
                      wsWrite(() => apiClient.noteWorkspace.deleteNoteDoc(it.doc.id), () => {
                        setDocs((list) => list.filter((d) => d.id !== it.doc.id));
                        void auth.fetchMe(); // 지운 첨부만큼 사용량이 준다
                      })
                    }
                  />
                ),
              )
            )}
          </section>
        </div>
      </div>

      {modal?.kind === 'upload' && activeUid && (
        <NoteUploadDialog
          uid={activeUid}
          me={me}
          folders={folders}
          folder={effectivePick}
          trigger={modal.trigger}
          onClose={() => setModal(null)}
          onImportCheck={() => loadWorkspace(activeUid)}
          onUploaded={(doc) => {
            const { body: _body, files: _files, ...summary } = doc;
            setDocs((list) => [summary, ...list.filter((d) => d.id !== doc.id)]);
            void loadWorkspace(activeUid);
            void auth.fetchMe(); // 사용량 막대(§4.3-8)
            if (doc.kind === 'block') navigate('/note.html?doc=' + encodeURIComponent(doc.id));
          }}
        />
      )}
      {modal?.kind === 'folder' && (
        <FolderDialog
          mode={modal.mode}
          folder={modal.folder}
          trigger={modal.trigger}
          onClose={() => setModal(null)}
          onSubmit={(input) => {
            const target = modal.folder;
            if (!target) {
              return wsWrite(() => apiClient.noteWorkspace.createNoteFolder({ name: input.name ?? '', color: input.color }), (f) => {
                if (f) setFolders((list) => [...list, f]);
              });
            }
            return wsWrite(() => apiClient.noteWorkspace.updateNoteFolder(target.id, input), (f) => {
              if (f) setFolders((list) => list.map((x) => (x.id === f.id ? f : x)));
            });
          }}
        />
      )}
      {modal?.kind === 'pro' && <ProDialog kind={modal.feature} trigger={modal.trigger} onClose={() => setModal(null)} />}
      {modal?.kind === 'block' && activeUid && (
        <BlockCreateDialog
          uid={activeUid}
          generation={generation}
          folders={folders}
          folder={effectivePick}
          trigger={modal.trigger}
          onClose={() => setModal(null)}
          onFolderMissing={() => void reloadFolders(activeUid)}
        />
      )}
    </>
  );
}

/** NT-3: 블록 노트 만들기(무료도 30개까지 — 잠금 없음). 만들면 에디터(note.html?doc=)로 간다. 명세/NT-3 §5 */
function BlockCreateDialog({ uid, generation, folders, folder, trigger, onClose, onFolderMissing }: {
  uid: string;
  generation: number;
  folders: ReadonlyArray<NoteFolderDto>;
  folder: FolderPick;
  trigger: HTMLElement | null;
  onClose(): void;
  onFolderMissing(): void;
}): React.ReactElement {
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const sending = useRef(false);
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState(folder === 'all' ? 'none' : folder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = useNotesSession(uid, generation);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => {
      el?.close();
      if (generation === auth.getSessionGeneration() && trigger?.isConnected) trigger.focus();
    };
  }, [generation, trigger]);
  const requestClose = () => {
    if (sending.current) return;
    if ((title || folderId !== (folder === 'all' ? 'none' : folder)) && !window.confirm(t('notes.ws.discard'))) return;
    onClose();
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = title.trim().slice(0, NOTE_TITLE_MAX);
    if (!name || sending.current) return; // 생성 중 두 번 눌러도 한 번만 보낸다
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const doc = await apiClient.noteWorkspace.createNoteDoc({ kind: 'block', title: name, folderId: folderId === 'none' ? null : folderId });
      if (!live()) return;
      navigate('/note.html?doc=' + encodeURIComponent(doc.id));
    } catch (err) {
      if (!live()) return;
      const e = err as { code?: string; status?: number; data?: unknown };
      if (e?.status === 404) {
        setFolderId('none');
        setError(t('notes.block.folderMissing'));
        onFolderMissing();
      } else {
        setError(e && (e.code || e.status) ? describeUploadError(e).text : t('notes.block.createFailed'));
      }
    } finally {
      sending.current = false;
      if (live()) setBusy(false);
    }
  };
  return (
    <dialog ref={dialog} className={`${noteStyles.dialog} ${noteStyles.sheet}`} id="noteBlockDialog" aria-labelledby="noteBlockDialogTitle"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.stopPropagation();
        event.preventDefault();
        requestClose();
      }}>
      <form className={noteStyles.dialogForm} onSubmit={(e) => void submit(e)}>
        <div className={noteStyles.dialogHead}>
          <h2 id="noteBlockDialogTitle">{t('notes.block.createTitle')}</h2>
          <DialogCloseButton size={40} id="noteBlockCancel" label={t('notes.ws.close')} onClick={requestClose} disabled={busy} />
        </div>
        <label>
          {t('notes.upload.labTitle')}
          <input type="text" id="noteBlockTitle" value={title} maxLength={NOTE_TITLE_MAX} autoFocus disabled={busy}
            placeholder={t('notes.block.titlePlaceholder')} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {folders.length > 0 && (
          <label>
            {t('notes.upload.labFolder')}
            <select id="noteBlockFolder" value={folderId} disabled={busy} onChange={(e) => setFolderId(e.target.value)}>
              <option value="none">{t('notes.ws.defaultFolder')}</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
        )}
        {error && <p className={noteStyles.error} id="noteBlockError" role="alert">{error}</p>}
        <div className={noteStyles.dialogActs}>
          <button type="submit" className="ghostBtn" id="noteBlockSubmit" disabled={busy || !title.trim()}>{t('notes.block.createSubmit')}</button>
        </div>
      </form>
    </dialog>
  );
}

export default NotesPage;

