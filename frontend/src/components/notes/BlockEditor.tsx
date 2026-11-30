// NT-3: Notion형 블록 노트 에디터. 명세 개발산출물/명세/NT-3_구현명세.md §4~§7 · 시안 NT-3_시안.html
// 글 입력 칸은 Tiptap(ProseMirror, injectCSS: false — 런타임 <style> 주입 없음)으로, 블록 목록·순서·undo는 이 파일이 관리한다.
// 본문은 라이브러리와 무관한 v1 JSON(blockNoteBody.mts)으로만 저장한다(D4 ①).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate } from 'react-router-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import type { JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { apiClient, type NoteDocDetailDto, type NoteFileDto, type NoteFolderDto, type SongDto } from '../../lib/apiClient';
import { auth, type ApiClientError, type MeProfile } from '../../lib/auth';
import {
  BLOCK_TYPES,
  BODY_MAX_BYTES,
  blockIssue,
  bodyUtf8Bytes,
  decodeBody,
  editTable,
  encodeBody,
  formatClock,
  fretsToNotes,
  IMAGE_MIMES,
  invalidBlockIndex,
  isTabTarget,
  newBlock,
  notesToFrets,
  parseClock,
  referencedFileIds,
  sameBody,
  timestampPracticeHref,
  youtubeIdFrom,
  type BlockDocV1,
  type BlockItemV1,
  type BlockType,
} from '../../lib/blockNoteBody.mts';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { useNativeNavigationBlock } from '../../lib/nativeNavigation';
import { evictNoteDoc, evictNoteFile, fetchNoteFileBytes, NoteFileError } from '../../lib/noteFiles';
import { NOTE_FILES_PER_DOC, NOTE_TITLE_MAX } from '../../lib/noteWorkspace.mts';
import { clearPageCanvas, openImage, type DocumentSurface } from '../../lib/pdfDoc';
import { ChordBoxSvg } from '../chords/ChordDiagrams';
import { SafeLink } from '../common/SafeLink';
import { NoteUploadDialog } from './NoteUploadDialog';
import noteStyles from './notes.module.css';
import styles from './BlockEditor.module.css';

const api = apiClient.noteWorkspace;

export interface BlockEditorProps {
  uid: string;
  initialDoc: NoteDocDetailDto;
  folders: ReadonlyArray<NoteFolderDto>;
  me: MeProfile | null;
}

interface Entry {
  key: string;
  block: BlockItemV1;
}
type SaveError = 'tooLarge' | 'docDeleted' | 'networkUncertain' | 'retryReady' | 'reloadRequired' | 'invalid' | 'failed';
interface Conflict {
  serverBody: BlockItemV1[] | 'unsupported';
  serverRev: number;
}
type Picker = { mode: 'insert' } | { mode: 'change'; key: string };

const TYPE_LABEL: Record<BlockType, I18nKey> = {
  paragraph: 'notes.block.typeParagraph',
  heading: 'notes.block.typeHeading',
  callout: 'notes.block.typeCallout',
  toggle: 'notes.block.typeToggle',
  check: 'notes.block.typeCheck',
  table: 'notes.block.typeTable',
  timestamp: 'notes.block.typeTimestamp',
  chord: 'notes.block.typeChord',
  image: 'notes.block.typeImage',
};
const SAVE_ERROR: Record<SaveError, I18nKey> = {
  tooLarge: 'notes.block.errTooLarge',
  docDeleted: 'notes.block.errDocDeleted',
  networkUncertain: 'notes.block.errNetworkUncertain',
  retryReady: 'notes.block.errRetryReady',
  reloadRequired: 'notes.block.errReload',
  invalid: 'notes.block.errInvalid',
  failed: 'notes.block.errSave',
};
const HISTORY_MAX = 50;
const COALESCE_MS = 1000;

let keySeq = 0;
const nextKey = () => 'b' + String(++keySeq);
const toEntries = (blocks: ReadonlyArray<BlockItemV1>): Entry[] => blocks.map((block) => ({ key: nextKey(), block }));
const json = (value: unknown) => JSON.stringify(value);
const isImage = (file: NoteFileDto) => IMAGE_MIMES.includes(file.mime);

function useWide(): boolean {
  const query = '(min-width: 768px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setWide(list.matches);
    change();
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, []);
  return wide;
}

export function BlockEditor({ uid, initialDoc, folders, me }: BlockEditorProps): React.ReactElement {
  const docId = initialDoc.id;
  const navigate = useNavigate();
  const wide = useWide();
  const initial = useMemo(() => decodeBody(initialDoc.body), []);
  const [readonly, setReadonly] = useState(!initial.ok);
  const [entries, setEntriesState] = useState<Entry[]>(() => toEntries(initial.ok ? initial.doc.blocks : []));
  const entriesRef = useRef(entries);
  const baseBodyRef = useRef<BlockDocV1>(encodeBody(initial.ok ? initial.doc.blocks : []));
  const [baseTick, setBaseTick] = useState(0);
  const [baseRev, setBaseRevState] = useState(initialDoc.rev);
  const baseRevRef = useRef(initialDoc.rev);
  const [savedRev, setSavedRev] = useState<number | null>(null);
  const [meta, setMeta] = useState({ title: initialDoc.title, folderId: initialDoc.folderId });
  const [files, setFilesState] = useState<NoteFileDto[]>(initialDoc.files);
  const filesRef = useRef(files);
  const [inFlight, setInFlightState] = useState(false);
  const inFlightRef = useRef(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [invalidKeys, setInvalidKeys] = useState<ReadonlySet<string>>(new Set());
  const invalidRef = useRef(invalidKeys);
  const composingRef = useRef(0);
  const [composing, setComposing] = useState(false);
  const [cleanupFailed, setCleanupFailed] = useState<string[]>([]);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [autoFocusKey, setAutoFocusKey] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [action, setAction] = useState<'rename' | 'move'>();
  const [field, setField] = useState('');
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaFailed, setMetaFailed] = useState(false);
  const [, setHistoryTick] = useState(0);
  const undoRef = useRef<Entry[][]>([]);
  const redoRef = useRef<Entry[][]>([]);
  const coalesceRef = useRef<{ key: string; at: number } | null>(null);
  const editSeqRef = useRef(0);
  const lastSentRef = useRef<{ encoded: BlockDocV1; targetRev: number } | null>(null);
  const leaveConfirmedRef = useRef(false);
  const conflictHeading = useRef<HTMLHeadingElement>(null);
  const mountedRef = useRef(true);
  const generation = useRef(auth.getSessionGeneration()).current;
  const live = () => mountedRef.current && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    document.title = meta.title + ' · RE:DO';
  }, [meta.title]);

  const blocks = useMemo(() => entries.map((entry) => entry.block), [entries]);
  const encodedDraft = useMemo(() => json(encodeBody(blocks)), [blocks]);
  const dirty = !readonly && encodedDraft !== json(baseBodyRef.current);
  void baseTick;
  const hasUnsaved = dirty || inFlight || conflict !== null;
  const folderName = folders.find((folder) => folder.id === meta.folderId)?.name ?? t('notes.ws.defaultFolder');
  const back = '/notes.html?folder=' + encodeURIComponent(meta.folderId ?? 'none');

  const setFiles = (next: NoteFileDto[] | ((current: NoteFileDto[]) => NoteFileDto[])) => {
    const value = typeof next === 'function' ? next(filesRef.current) : next;
    filesRef.current = value;
    setFilesState(value);
  };
  const setInFlight = (value: boolean) => {
    inFlightRef.current = value;
    setInFlightState(value);
  };
  const setBaseRev = (rev: number) => {
    baseRevRef.current = rev;
    setBaseRevState(rev);
  };
  const replaceEntries = (next: Entry[]) => {
    entriesRef.current = next;
    editSeqRef.current += 1;
    setEntriesState(next);
  };

  /** 편집 하나를 기록한다. 같은 칸을 1초 안에 이어 치면 실행 취소 한 단계로 묶는다 */
  const commit = (next: Entry[], coalesce?: string) => {
    if (readonly) return;
    const now = Date.now();
    const last = coalesceRef.current;
    if (!(coalesce && last && last.key === coalesce && now - last.at < COALESCE_MS)) {
      undoRef.current = [...undoRef.current.slice(-(HISTORY_MAX - 1)), entriesRef.current];
      redoRef.current = [];
      setHistoryTick((tick) => tick + 1);
    }
    coalesceRef.current = coalesce ? { key: coalesce, at: now } : null;
    replaceEntries(next);
  };
  const updateBlock = (key: string, change: (block: BlockItemV1) => BlockItemV1, coalesce?: string) => {
    const current = entriesRef.current;
    const index = current.findIndex((entry) => entry.key === key);
    if (index < 0) return;
    const block = change(current[index].block);
    if (json(block) === json(current[index].block)) return;
    const next = [...current];
    next[index] = { key, block };
    commit(next, coalesce);
  };
  const undo = () => {
    const stack = undoRef.current;
    if (!stack.length || readonly) return;
    undoRef.current = stack.slice(0, -1);
    redoRef.current = [...redoRef.current, entriesRef.current];
    coalesceRef.current = null;
    replaceEntries(stack[stack.length - 1]);
    setHistoryTick((tick) => tick + 1);
  };
  const redo = () => {
    const stack = redoRef.current;
    if (!stack.length || readonly) return;
    redoRef.current = stack.slice(0, -1);
    undoRef.current = [...undoRef.current, entriesRef.current];
    coalesceRef.current = null;
    replaceEntries(stack[stack.length - 1]);
    setHistoryTick((tick) => tick + 1);
  };

  const insertAfter = (block: BlockItemV1, afterKey: string | null) => {
    const entry = { key: nextKey(), block };
    const current = entriesRef.current;
    const at = afterKey ? current.findIndex((item) => item.key === afterKey) : -1;
    commit(at >= 0 ? [...current.slice(0, at + 1), entry, ...current.slice(at + 1)] : [...current, entry]);
    setAutoFocusKey(entry.key);
    setFocusKey(entry.key);
  };
  const insert = (type: BlockType) => {
    if (readonly) return;
    setToolsOpen(false);
    if (type === 'image') {
      setPicker({ mode: 'insert' });
      return;
    }
    insertAfter(newBlock(type), focusKey);
  };
  const move = (key: string, delta: -1 | 1) => {
    const current = entriesRef.current;
    const index = current.findIndex((entry) => entry.key === key);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= current.length) return;
    const next = [...current];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  };
  /** 블록 제거는 첨부를 지우지 않는다(실행 취소 보호, D4 (1)) */
  const remove = (key: string) => {
    commit(entriesRef.current.filter((entry) => entry.key !== key));
    markInvalid(key, false);
    if (focusKey === key) setFocusKey(null);
  };
  const markInvalid = (key: string, invalid: boolean) => {
    const current = invalidRef.current;
    if (current.has(key) === invalid) return;
    const next = new Set(current);
    if (invalid) next.add(key);
    else next.delete(key);
    invalidRef.current = next;
    setInvalidKeys(next);
  };
  const onComposing = (on: boolean) => {
    composingRef.current = Math.max(0, composingRef.current + (on ? 1 : -1));
    setComposing(composingRef.current > 0);
  };

  const acceptSaved = (encoded: BlockDocV1, rev: number) => {
    baseBodyRef.current = encoded;
    setBaseTick((tick) => tick + 1);
    setBaseRev(rev);
    setSavedRev(rev);
    setConflict(null);
    setSaveError(null);
  };

  /** 저장 200 확정 뒤: 저장본과 지금 초안 양쪽 모두가 참조하지 않는 첨부만 지운다(D4 (3)). 전송 시점 목록만 대상 */
  const prune = async (savedBlocks: ReadonlyArray<BlockItemV1>, candidates: ReadonlyArray<string>) => {
    const keep = referencedFileIds(savedBlocks, entriesRef.current.map((entry) => entry.block));
    const targets = candidates.filter((id) => !keep.has(id) && filesRef.current.some((file) => file.id === id));
    if (!targets.length) {
      setCleanupFailed([]);
      return;
    }
    const failed: string[] = [];
    let removed = 0;
    for (const id of targets) {
      if (!live()) return;
      if (referencedFileIds(entriesRef.current.map((entry) => entry.block)).has(id)) continue; // 지우는 중에 실행 취소로 되살렸다
      try {
        await api.deleteNoteFile(id);
        if (!live()) return;
        removed += 1;
        void evictNoteFile(uid, id);
        setFiles((list) => list.filter((file) => file.id !== id));
      } catch (error) {
        if (!live()) return;
        if ((error as ApiClientError)?.status === 404) {
          setFiles((list) => list.filter((file) => file.id !== id));
          continue;
        }
        failed.push(id);
      }
    }
    setCleanupFailed(failed);
    if (removed) void auth.fetchMe();
  };

  const loadConflict = async () => {
    const fresh = await api.getNoteDoc(docId).catch(() => null);
    if (!live()) return;
    if (!fresh || fresh.id !== docId || typeof fresh.rev !== 'number') {
      setSaveError('reloadRequired');
      return;
    }
    const decoded = decodeBody(fresh.body);
    setFiles(fresh.files);
    setConflict({ serverBody: decoded.ok ? decoded.doc.blocks : 'unsupported', serverRev: fresh.rev });
  };

  /** 전송 결과를 모를 때(네트워크·5xx·손상 응답): 서버 본문을 다시 읽어 반영 여부를 가린다(§6.1) */
  const resolveUncertain = async (encoded: BlockDocV1, targetRev: number, sentFiles: ReadonlyArray<string>) => {
    const probe = await api.getNoteDoc(docId).catch(() => null);
    if (!live()) return;
    if (!probe || probe.id !== docId || typeof probe.rev !== 'number') {
      setSaveError('networkUncertain');
      return;
    }
    if (sameBody(probe.body, encoded)) {
      acceptSaved(encoded, probe.rev); // 응답만 잃은 200 — 전송 뒤 이어 친 입력은 초안에 남는다
      void prune(encoded.blocks, sentFiles);
    } else if (probe.rev === targetRev) {
      setSaveError('retryReady');
    } else {
      const decoded = decodeBody(probe.body);
      setFiles(probe.files);
      setConflict({ serverBody: decoded.ok ? decoded.doc.blocks : 'unsupported', serverRev: probe.rev });
    }
  };

  const save = async (replaceServerRev?: number) => {
    if (inFlightRef.current || readonly || composingRef.current > 0 || saveError === 'docDeleted') return;
    if (replaceServerRev === undefined && conflict) return;
    const current = entriesRef.current.map((entry) => entry.block);
    const targetRev = replaceServerRev ?? baseRevRef.current;
    const encoded = encodeBody(current);
    if (replaceServerRev === undefined && json(encoded) === json(baseBodyRef.current)) return;
    if (invalidRef.current.size > 0 || invalidBlockIndex(current) >= 0) {
      setSaveError('invalid');
      return;
    }
    if (bodyUtf8Bytes(encoded) > BODY_MAX_BYTES) {
      setSaveError('tooLarge');
      return;
    }
    const sentFiles = filesRef.current.map((file) => file.id);
    lastSentRef.current = { encoded, targetRev };
    setInFlight(true);
    setSaveError(null);
    try {
      const updated = await api.updateNoteDoc(docId, { body: encoded as unknown as Record<string, unknown>, rev: targetRev });
      if (!live()) return;
      if (!updated || updated.id !== docId || updated.kind !== 'block' || typeof updated.rev !== 'number') {
        throw new Error('CORRUPT_RESPONSE');
      }
      acceptSaved(encoded, updated.rev);
      void prune(encoded.blocks, sentFiles);
    } catch (error) {
      if (!live()) return;
      const e = error as ApiClientError;
      if (e?.status === 409 || e?.code === 'NOTE_REV_CONFLICT') {
        await loadConflict(); // detail.rev만 꺼내 다시 보내지 않는다 — 서버 본문과 rev를 한 쌍으로 다시 읽는다
        return;
      }
      if (e?.status === 413 || e?.code === 'NOTE_BODY_TOO_LARGE') setSaveError('tooLarge');
      else if (e?.status === 404) setSaveError('docDeleted');
      else if (typeof e?.status === 'number' && e.status >= 400 && e.status < 500) setSaveError('failed');
      else await resolveUncertain(encoded, targetRev, sentFiles);
    } finally {
      if (live()) setInFlight(false);
    }
  };

  const recheck = async () => {
    if (inFlightRef.current) return;
    if (saveError === 'reloadRequired') {
      setSaveError(null);
      await loadConflict();
      return;
    }
    const sent = lastSentRef.current;
    if (!sent) return;
    setInFlight(true);
    setSaveError(null);
    try {
      await resolveUncertain(sent.encoded, sent.targetRev, []);
    } finally {
      if (live()) setInFlight(false);
    }
  };

  const adoptServer = () => {
    if (!conflict || !window.confirm(t('notes.block.confirmAdoptServer'))) return;
    if (conflict.serverBody === 'unsupported') {
      setReadonly(true);
      setBaseRev(conflict.serverRev);
      setConflict(null);
      return;
    }
    const encoded = encodeBody(conflict.serverBody);
    commit(toEntries(conflict.serverBody));
    baseBodyRef.current = encoded;
    setBaseTick((tick) => tick + 1);
    setBaseRev(conflict.serverRev);
    setConflict(null);
    setSaveError(null);
  };
  const overwriteServer = () => {
    if (!conflict || !window.confirm(t('notes.block.confirmOverwriteServer', { rev: conflict.serverRev }))) return;
    void save(conflict.serverRev);
  };
  useEffect(() => {
    if (conflict) conflictHeading.current?.focus();
  }, [conflict?.serverRev]);

  // 미저장 이탈 보호(§6.2-3): 라우터 이동·뒤로 가기, 문서 이동, iOS 가장자리 스와이프
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasUnsaved && !leaveConfirmedRef.current
    && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(t('notes.block.confirmLeaveDirty'))) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useNativeNavigationBlock(hasUnsaved);
  useEffect(() => {
    if (!hasUnsaved) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (leaveConfirmedRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.hasAttribute('data-router-link') || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (window.confirm(t('notes.block.confirmLeaveDirty'))) {
        leaveConfirmedRef.current = true;
        window.setTimeout(() => { leaveConfirmedRef.current = false; }, 1500);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', click, true);
    };
  }, [hasUnsaved]);

  const performMeta = async (work: () => Promise<void>) => {
    if (!live() || metaBusy) return;
    setMetaBusy(true);
    setMetaFailed(false);
    try {
      await work();
    } catch {
      if (live()) setMetaFailed(true);
    } finally {
      if (live()) setMetaBusy(false);
    }
  };
  /** 제목·노트북 변경은 rev를 바꾸지 않는다 — 초안·baseRev는 그대로 둔다 */
  const updateMeta = (event: React.FormEvent) => {
    event.preventDefault();
    if (action === 'rename' && !field.trim()) return;
    void performMeta(async () => {
      const result = await api.updateNoteDoc(docId, action === 'rename' ? { title: field.trim() } : { folderId: field || null });
      if (!live()) return;
      if (!result) throw new Error('Missing updated note');
      setMeta({ title: result.title, folderId: result.folderId });
      setAction(undefined);
    });
  };
  const deleteDoc = () => {
    if (!window.confirm(t('notes.ws.deleteDocConfirm', { title: meta.title }))) return;
    void performMeta(async () => {
      await api.deleteNoteDoc(docId);
      await evictNoteDoc(uid, filesRef.current.map((file) => file.id));
      if (!live()) return;
      leaveConfirmedRef.current = true;
      navigate(back, { replace: true });
    });
  };
  const closeMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.closest('details')?.removeAttribute('open');
  };

  const unusedFiles = files.filter((file) => !referencedFileIds(blocks).has(file.id));
  const deleteFiles = async (ids: ReadonlyArray<string>) => {
    let removed = 0;
    for (const id of ids) {
      if (!live()) return;
      try {
        await api.deleteNoteFile(id);
        if (!live()) return;
        removed += 1;
        void evictNoteFile(uid, id);
        setFiles((list) => list.filter((file) => file.id !== id));
      } catch (error) {
        if (!live()) return;
        if ((error as ApiClientError)?.status === 404) setFiles((list) => list.filter((file) => file.id !== id));
        else setMetaFailed(true);
      }
    }
    if (removed) void auth.fetchMe();
  };
  const placeImage = (fileId: string) => {
    const file = filesRef.current.find((item) => item.id === fileId);
    if (!picker || !file) return;
    if (picker.mode === 'change') updateBlock(picker.key, (block) => (block.type === 'image' ? { ...block, fileId } : block));
    else insertAfter({ type: 'image', fileId, alt: '' }, focusKey);
    setPicker(null);
  };

  const canUndo = !readonly && undoRef.current.length > 0;
  const canRedo = !readonly && redoRef.current.length > 0;
  const saveDisabled = readonly || inFlight || composing || !dirty || conflict !== null || saveError === 'docDeleted';
  const status = readonly ? t('notes.block.readonlyBadge')
    : inFlight ? t('notes.block.saving')
      : dirty || conflict ? t('notes.block.dirty')
        : savedRev !== null ? t('notes.block.saved', { rev: savedRev }) : t('notes.block.clean');
  const statusState = readonly ? 'readonly' : inFlight ? 'saving' : dirty || conflict ? 'dirty' : savedRev !== null ? 'saved' : 'clean';
  const typeButtons = BLOCK_TYPES.map((type) => <button key={type} type="button" className={styles.toolBtn} data-insert={type}
    disabled={readonly} onClick={() => insert(type)}>{t(TYPE_LABEL[type])}</button>);

  return <section id="blockEditor" className={styles.editor} data-block-doc={docId}>
    <header id="blockDocBar" className={styles.bar}>
      <div className={styles.barLeft}>
        <Link to={back} className={styles.backBtn} data-router-link data-align-group="editorHeaderLeft:center-y">← {folderName}</Link>
        <h1 className={styles.titleWrap} data-align-group="editorHeaderLeft:center-y">
          <button type="button" className={styles.title} id="blockDocTitle"
            onClick={() => { setField(meta.title); setAction('rename'); }}>{meta.title}</button>
        </h1>
        <details className={styles.menu} data-align-group="editorHeaderLeft:center-y">
          <summary aria-label={t('notes.viewer.noteActions')}>⋯</summary>
          <div className={styles.menuItems}>
            <button type="button" onClick={(event) => { closeMenu(event); setField(meta.folderId ?? ''); setAction('move'); }}>
              {t('notes.ws.moveTo')}</button>
            <button type="button" disabled={metaBusy} onClick={(event) => { closeMenu(event); deleteDoc(); }}>{t('notes.ws.delete')}</button>
          </div>
        </details>
      </div>
      <div className={styles.barRight}>
        <span id="blockSaveStatus" role="status" className={styles.status} data-state={statusState}
          data-align-group="editorHeaderRight:center-y">{status}</span>
        <button type="button" className={styles.textBtn} aria-label={t('notes.block.undo')} title={t('notes.block.undo')}
          data-align-group="editorHeaderRight:center-y" disabled={!canUndo} onClick={undo}>↶</button>
        <button type="button" className={styles.textBtn} aria-label={t('notes.block.redo')} title={t('notes.block.redo')}
          data-align-group="editorHeaderRight:center-y" disabled={!canRedo} onClick={redo}>↷</button>
        <button type="button" id="blockSaveBtn" className={styles.primary} data-primary-cta={conflict ? undefined : 'true'}
          data-align-group="editorHeaderRight:center-y" disabled={saveDisabled} onClick={() => void save()}>
          {t('notes.block.save')}</button>
      </div>
    </header>

    {action && <form className={styles.metaForm} onSubmit={updateMeta}>
      {action === 'rename'
        ? <label>{t('notes.ws.rename')} <input autoFocus value={field} maxLength={NOTE_TITLE_MAX} onChange={(event) => setField(event.target.value)} /></label>
        : <label>{t('notes.ws.moveTo')} <select autoFocus value={field} onChange={(event) => setField(event.target.value)}>
          <option value="">{t('notes.ws.defaultFolder')}</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select></label>}
      <button type="submit" className={styles.ghost} disabled={metaBusy}>{t('notes.viewer.done')}</button>
      <button type="button" className={styles.textBtn} onClick={() => setAction(undefined)}>{t('notes.ws.cancel')}</button>
    </form>}

    {readonly && <p role="alert" id="blockReadonly" className={styles.notice}>{t('notes.block.unsupported')}</p>}
    {metaFailed && <p role="alert" className={styles.notice}>{t('notes.viewer.writeFailed')}</p>}
    {saveError && <div role="alert" id="blockSaveError" className={styles.notice} data-error={saveError}>
      <span>{t(SAVE_ERROR[saveError])}</span>
      {(saveError === 'networkUncertain' || saveError === 'reloadRequired') &&
        <button type="button" className={styles.ghost} disabled={inFlight} onClick={() => void recheck()}>{t('notes.block.recheckServer')}</button>}
    </div>}
    {cleanupFailed.length > 0 && <div role="status" id="blockCleanupNotice" className={styles.notice}>
      <span>{t('notes.block.cleanupPartial', { n: cleanupFailed.length })}</span>
      <button type="button" className={styles.ghost} onClick={() => void prune(baseBodyRef.current.blocks, cleanupFailed)}>
        {t('notes.block.cleanupNow')}</button>
    </div>}

    {conflict && <section id="blockConflictPanel" role="region" aria-labelledby="blockConflictTitle" className={styles.conflict}>
      <span className={styles.meta}>409 NOTE_REV_CONFLICT · rev {conflict.serverRev}</span>
      <h2 id="blockConflictTitle" tabIndex={-1} ref={conflictHeading}>{t('notes.block.conflictTitle')}</h2>
      <p>{t('notes.block.conflictDesc', { rev: conflict.serverRev })}</p>
      <div className={styles.conflictCols}>
        <section className={styles.conflictCol} id="blockConflictMine" data-align-group="conflictCols:top@961">
          <h3>{t('notes.block.conflictMine')}</h3>
          <BlockPreview blocks={blocks} />
          <button type="button" id="blockOverwriteBtn" className={styles.primary} data-primary-cta="true" disabled={inFlight || composing}
            onClick={overwriteServer}>{t('notes.block.overwriteWithMine')}</button>
        </section>
        <section className={styles.conflictCol} id="blockConflictServer" data-align-group="conflictCols:top@961">
          <h3>{t('notes.block.conflictServer', { rev: conflict.serverRev })}</h3>
          {conflict.serverBody === 'unsupported'
            ? <p>{t('notes.block.unsupported')}</p>
            : <BlockPreview blocks={conflict.serverBody} />}
          <button type="button" id="blockAdoptServerBtn" className={styles.ghost} disabled={inFlight} onClick={adoptServer}>
            {t('notes.block.adoptServer')}</button>
        </section>
      </div>
    </section>}

    <div className={styles.workspace}>
      {wide
        ? <aside id="blockInsertTools" className={styles.tools} data-align-group="editorWorkspace:top@768">
          <h2 className={styles.toolsTitle}>{t('notes.block.insert')}</h2>
          <div className={styles.toolGrid} role="group" aria-label={t('notes.block.insertGroup')}>{typeButtons}</div>
        </aside>
        : <details id="blockInsertTools" className={styles.tools} open={toolsOpen}
          onToggle={(event) => setToolsOpen(event.currentTarget.open)}>
          <summary className={styles.toolsTitle}>{t('notes.block.insert')}</summary>
          <div className={styles.toolGrid} role="group" aria-label={t('notes.block.insertGroup')}>{typeButtons}</div>
        </details>}
      <div id="blockEditorContent" className={styles.content} role="region"
        aria-label={t('notes.block.editorRegion', { title: meta.title })} data-align-group="editorWorkspace:top@768">
        {entries.map((entry, index) => <BlockItem key={entry.key} entry={entry} index={index} count={entries.length}
          uid={uid} docId={docId} files={files} readonly={readonly} autoFocus={autoFocusKey === entry.key}
          invalid={invalidKeys.has(entry.key) || (saveError === 'invalid' && blockIssue(entry.block) !== null)}
          showErrors={saveError === 'invalid'}
          onFocus={() => setFocusKey(entry.key)}
          onChange={(change, coalesce) => updateBlock(entry.key, change, coalesce)}
          onInvalid={(invalid) => markInvalid(entry.key, invalid)}
          onInsertAfter={(block) => insertAfter(block, entry.key)}
          onMove={(delta) => move(entry.key, delta)}
          onRemove={() => remove(entry.key)}
          onChangeImage={() => setPicker({ mode: 'change', key: entry.key })}
          onComposing={onComposing} onUndo={undo} onRedo={redo} />)}
      </div>
    </div>

    {picker && <ImagePicker uid={uid} me={me} folders={folders} doc={{ ...initialDoc, title: meta.title, folderId: meta.folderId, files, fileCount: files.length }}
      files={files} unused={unusedFiles} initial={picker.mode === 'change'
        ? (entries.find((entry) => entry.key === picker.key)?.block as { fileId?: string } | undefined)?.fileId : undefined}
      onClose={() => setPicker(null)} onPlace={placeImage}
      onUploaded={(fresh) => {
        if (!live()) return;
        setFiles(fresh.files); // 본문·rev는 덮어쓰지 않는다(§6.2-4) — 본문 저장 때 409 검사가 그대로 잡는다
        void auth.fetchMe();
      }}
      onDelete={(ids) => deleteFiles(ids)} />}
  </section>;
}

// ---------------------------------------------------------------------------
// 블록 하나
// ---------------------------------------------------------------------------
interface BlockItemProps {
  entry: Entry;
  index: number;
  count: number;
  uid: string;
  docId: string;
  files: ReadonlyArray<NoteFileDto>;
  readonly: boolean;
  autoFocus: boolean;
  invalid: boolean;
  showErrors: boolean;
  onFocus(): void;
  onChange(change: (block: BlockItemV1) => BlockItemV1, coalesce?: string): void;
  onInvalid(invalid: boolean): void;
  onInsertAfter(block: BlockItemV1): void;
  onMove(delta: -1 | 1): void;
  onRemove(): void;
  onChangeImage(): void;
  onComposing(on: boolean): void;
  onUndo(): void;
  onRedo(): void;
}

function BlockItem(props: BlockItemProps) {
  const { entry, index, count, readonly, onChange } = props;
  const { block, key } = entry;
  const textProps = { readOnly: readonly, onComposing: props.onComposing, onUndo: props.onUndo, onRedo: props.onRedo };
  const setText = (field: 'text' | 'detail') => (text: string) =>
    onChange((current) => ({ ...current, [field]: text }) as BlockItemV1, key + ':' + field);
  let body: React.ReactNode;
  switch (block.type) {
    case 'paragraph':
    case 'callout':
      body = <div className={block.type === 'callout' ? styles.callout : undefined}>
        <PlainText {...textProps} value={block.text} autoFocus={props.autoFocus} className={styles.paragraph}
          label={t(TYPE_LABEL[block.type])}
          placeholder={t(block.type === 'callout' ? 'notes.block.placeholderCallout' : 'notes.block.placeholderParagraph')}
          onChange={setText('text')} />
      </div>;
      break;
    case 'heading':
      body = <PlainText {...textProps} value={block.text} autoFocus={props.autoFocus} className={styles.heading} singleLine
        label={t('notes.block.typeHeading')} placeholder={t('notes.block.placeholderHeading')}
        onChange={setText('text')} onEnter={() => props.onInsertAfter({ type: 'paragraph', text: '' })} />;
      break;
    case 'toggle':
      body = <ToggleBody {...props} textProps={textProps} block={block} setText={setText} />;
      break;
    case 'check':
      body = <div className={styles.check}>
        <label className={styles.checkBox}>
          <input type="checkbox" checked={block.checked} disabled={readonly} aria-label={t('notes.block.checkDone')}
            onChange={(event) => onChange((current) => ({ ...current, checked: event.target.checked }) as BlockItemV1)} />
        </label>
        <PlainText {...textProps} value={block.text} autoFocus={props.autoFocus} className={styles.paragraph} singleLine
          label={t('notes.block.typeCheck')} placeholder={t('notes.block.placeholderCheck')}
          onChange={setText('text')} onEnter={() => props.onInsertAfter({ type: 'check', text: '', checked: false })} />
      </div>;
      break;
    case 'table':
      body = <TableBody block={block} readonly={readonly} autoFocus={props.autoFocus} entryKey={key} onChange={onChange}
        onRemove={props.onRemove} onComposing={props.onComposing} />;
      break;
    case 'timestamp':
      body = <TimestampBody block={block} readonly={readonly} autoFocus={props.autoFocus} showErrors={props.showErrors}
        onChange={onChange} onInvalid={props.onInvalid} onComposing={props.onComposing} />;
      break;
    case 'chord':
      body = <ChordBody block={block} readonly={readonly} autoFocus={props.autoFocus} showErrors={props.showErrors}
        onChange={onChange} onInvalid={props.onInvalid} onComposing={props.onComposing} />;
      break;
    case 'image':
      body = <ImageBody block={block} uid={props.uid} docId={props.docId} files={props.files} readonly={readonly}
        onChange={onChange} onChangeImage={props.onChangeImage} onComposing={props.onComposing} />;
      break;
  }
  const group = `blockHead${index}:center-y`;
  return <section className={styles.block} data-block-type={block.type} data-invalid={props.invalid || undefined}
    aria-label={t(TYPE_LABEL[block.type])} onFocusCapture={props.onFocus}>
    <div className={styles.blockHead}>
      <span className={styles.meta} data-align-group={group}>{t(TYPE_LABEL[block.type])}</span>
      <div className={styles.blockActs} data-align-group={group}>
        {block.type === 'image' && <button type="button" className={styles.textBtn} disabled={readonly}
          onClick={props.onChangeImage}>{t('notes.block.imageChange')}</button>}
        <button type="button" className={styles.iconBtn} aria-label={t('notes.block.moveUp')} disabled={readonly || index === 0}
          onClick={() => props.onMove(-1)}>↑</button>
        <button type="button" className={styles.iconBtn} aria-label={t('notes.block.moveDown')} disabled={readonly || index === count - 1}
          onClick={() => props.onMove(1)}>↓</button>
        <button type="button" className={styles.iconBtn} aria-label={t('notes.block.removeBlock')} disabled={readonly}
          onClick={props.onRemove}>✕</button>
      </div>
    </div>
    {body}
  </section>;
}

function ToggleBody({ block, textProps, setText, autoFocus }: BlockItemProps & {
  block: Extract<BlockItemV1, { type: 'toggle' }>;
  textProps: Pick<PlainTextProps, 'readOnly' | 'onComposing' | 'onUndo' | 'onRedo'>;
  setText(field: 'text' | 'detail'): (text: string) => void;
}) {
  const [open, setOpen] = useState(true); // 보기 상태 — 본문·rev와 무관
  return <div className={styles.toggle}>
    <div className={styles.toggleHead}>
      <button type="button" className={styles.iconBtn} aria-expanded={open}
        aria-label={t(open ? 'notes.block.toggleClose' : 'notes.block.toggleOpen')} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button>
      <PlainText {...textProps} value={block.text} autoFocus={autoFocus} className={styles.toggleSummary} singleLine
        label={t('notes.block.placeholderToggleSummary')} placeholder={t('notes.block.placeholderToggleSummary')} onChange={setText('text')} />
    </div>
    {open && <div className={styles.toggleBody}>
      <PlainText {...textProps} value={block.detail} className={styles.paragraph}
        label={t('notes.block.placeholderToggleDetail')} placeholder={t('notes.block.placeholderToggleDetail')} onChange={setText('detail')} />
    </div>}
  </div>;
}

interface FieldProps {
  readonly: boolean;
  autoFocus: boolean;
  onChange(change: (block: BlockItemV1) => BlockItemV1, coalesce?: string): void;
  onComposing(on: boolean): void;
}
const compose = (onComposing: (on: boolean) => void) => ({
  onCompositionStart: () => onComposing(true),
  onCompositionEnd: () => onComposing(false),
});

function TableBody({ block, readonly, autoFocus, entryKey, onChange, onRemove, onComposing }: FieldProps & {
  block: Extract<BlockItemV1, { type: 'table' }>;
  entryKey: string;
  onRemove(): void;
}) {
  const edit = (op: 'addRow' | 'delRow' | 'addCol' | 'delCol') => {
    const rows = editTable(block.rows, op);
    if (rows) onChange((current) => ({ ...current, rows }) as BlockItemV1);
    else if ((op === 'delRow' || op === 'delCol') && window.confirm(t('notes.block.tableRemoveConfirm'))) onRemove();
  };
  return <>
    <div className={styles.tableWrap}><div className={styles.tableScroll}>
      <table className={styles.table}><tbody>
        {block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}>
          <input value={cell} readOnly={readonly} autoFocus={autoFocus && r === 0 && c === 0}
            aria-label={t('notes.block.tableCell', { row: r + 1, col: c + 1 })} {...compose(onComposing)}
            onChange={(event) => {
              const value = event.target.value;
              onChange((current) => current.type === 'table'
                ? { ...current, rows: current.rows.map((cells, i) => i === r ? cells.map((v, j) => (j === c ? value : v)) : cells) }
                : current, `${entryKey}:cell:${r}:${c}`);
            }} />
        </td>)}</tr>)}
      </tbody></table>
    </div></div>
    <div className={styles.inlineActs}>
      <button type="button" className={styles.textBtn} disabled={readonly} onClick={() => edit('addRow')}>{t('notes.block.tableAddRow')}</button>
      <button type="button" className={styles.textBtn} disabled={readonly} onClick={() => edit('delRow')}>{t('notes.block.tableDelRow')}</button>
      <button type="button" className={styles.textBtn} disabled={readonly} onClick={() => edit('addCol')}>{t('notes.block.tableAddCol')}</button>
      <button type="button" className={styles.textBtn} disabled={readonly} onClick={() => edit('delCol')}>{t('notes.block.tableDelCol')}</button>
    </div>
  </>;
}

/** 같은 블록의 외부 변경(실행 취소·서버본 채택)일 때만 입력 칸 원문을 다시 맞춘다 */
function useExternalSync(block: BlockItemV1, reset: () => void) {
  const emitted = useRef(json(block));
  useEffect(() => {
    if (json(block) === emitted.current) return;
    emitted.current = json(block);
    reset();
  }, [json(block)]);
  return emitted;
}

let tabSongs: Promise<SongDto[]> | null = null;
let tabSongsUid: string | null = null;
function loadTabSongs(): Promise<SongDto[]> {
  const uid = auth.getUser()?.id ?? null;
  if (!tabSongs || tabSongsUid !== uid) {
    tabSongsUid = uid;
    // 옛 앱 보호 때문에 TAB 곡은 include=tab으로만 온다(P8)
    tabSongs = apiClient.songs.list(undefined, { includeTab: true }).then((songs) => songs.filter((song) => song.mediaType === 'tab'));
    tabSongs.catch(() => { tabSongs = null; });
  }
  return tabSongs;
}

function TimestampBody({ block, readonly, autoFocus, showErrors, onChange, onInvalid, onComposing }: FieldProps & {
  block: Extract<BlockItemV1, { type: 'timestamp' }>;
  showErrors: boolean;
  onInvalid(invalid: boolean): void;
}) {
  const [source, setSource] = useState(block.source);
  const [target, setTarget] = useState(block.target);
  const [time, setTime] = useState(block.target ? formatClock(block.sec) : '0:00');
  const [label, setLabel] = useState(block.label ?? '');
  const [touched, setTouched] = useState(false);
  const [songs, setSongs] = useState<SongDto[] | null>(null);
  const emitted = useExternalSync(block, () => {
    setSource(block.source);
    setTarget(block.target);
    setTime(formatClock(block.sec));
    setLabel(block.label ?? '');
  });
  useEffect(() => {
    if (source !== 'tab') return;
    let active = true;
    void loadTabSongs().then((list) => { if (active) setSongs(list); }).catch(() => { if (active) setSongs([]); });
    return () => { active = false; };
  }, [source]);

  const candidate = (): BlockItemV1 | null => {
    const id = source === 'youtube' ? youtubeIdFrom(target) : isTabTarget(target) ? target : null;
    const sec = parseClock(time);
    if (!id || sec === null) return null;
    const next: BlockItemV1 = label.trim()
      ? { type: 'timestamp', source, target: id, sec, label: label.trim() }
      : { type: 'timestamp', source, target: id, sec };
    return blockIssue(next) === null ? next : null;
  };
  const valid = candidate();
  useEffect(() => {
    const next = candidate();
    onInvalid(next === null);
    if (next && json(next) !== json(block)) {
      emitted.current = json(next);
      onChange(() => next, 'ts');
    }
  }, [source, target, time, label]);
  useEffect(() => () => onInvalid(false), []);

  const showError = !valid && (touched || showErrors);
  const missingSong = source === 'tab' && songs !== null && target && !songs.some((song) => song.id === target);
  return <div className={styles.music} {...compose(onComposing)}>
    <div className={styles.fields}>
      <label>{t('notes.block.tsSource')}
        <select value={source} disabled={readonly} autoFocus={autoFocus} data-field="source"
          onChange={(event) => { setSource(event.target.value as 'youtube' | 'tab'); setTarget(''); setTouched(true); }}>
          <option value="youtube">{t('notes.block.tsSourceYoutube')}</option>
          <option value="tab">{t('notes.block.tsSourceTab')}</option>
        </select>
      </label>
      {source === 'youtube'
        ? <label>{t('notes.block.tsYoutubeInput')}
          <input value={target} readOnly={readonly} data-field="target" inputMode="url"
            onChange={(event) => { setTarget(event.target.value); setTouched(true); }} /></label>
        : <label>{t('notes.block.tsTabSelect')}
          {songs === null ? <span className={styles.hint}>{t('notes.block.tsTabLoading')}</span>
            : songs.length === 0 && !target ? <span className={styles.hint}>{t('notes.block.tsTabEmpty')}</span>
              : <select value={target} disabled={readonly} data-field="target"
                onChange={(event) => { setTarget(event.target.value); setTouched(true); }}>
                <option value="">—</option>
                {missingSong && <option value={target}>{t('notes.block.tsTabMissing', { id: target })}</option>}
                {songs.map((song) => <option key={song.id} value={song.id}>{song.title}</option>)}
              </select>}
        </label>}
      <label>{t('notes.block.tsTimeInput')}
        <input value={time} readOnly={readonly} data-field="time" inputMode="numeric" className={styles.short}
          onChange={(event) => { setTime(event.target.value); setTouched(true); }} /></label>
      <label>{t('notes.block.tsLabelInput')}
        <input value={label} readOnly={readonly} data-field="label" onChange={(event) => setLabel(event.target.value)} /></label>
    </div>
    {showError && <p className={styles.error} role="alert">{t('notes.block.tsInvalid')}</p>}
    {valid && valid.type === 'timestamp' && <div className={styles.musicRow}>
      <span className={styles.badge}>{source === 'tab' ? 'TAB' : 'YouTube'} · {formatClock(valid.sec)}</span>
      {valid.label && <span>{valid.label}</span>}
      <SafeLink className={styles.ghost} data-player-link href={timestampPracticeHref(valid.source, valid.target, valid.sec)}>
        {t('notes.block.tsOpenPlayer')}</SafeLink>
    </div>}
  </div>;
}

function ChordBody({ block, readonly, autoFocus, showErrors, onChange, onInvalid, onComposing }: FieldProps & {
  block: Extract<BlockItemV1, { type: 'chord' }>;
  showErrors: boolean;
  onInvalid(invalid: boolean): void;
}) {
  const [label, setLabel] = useState(block.label);
  const [frets, setFrets] = useState(() => notesToFrets(block.notes));
  const [touched, setTouched] = useState(false);
  const emitted = useExternalSync(block, () => {
    setLabel(block.label);
    setFrets(notesToFrets(block.notes));
  });
  const candidate = (): BlockItemV1 | null => {
    const notes = fretsToNotes(frets);
    if (!notes) return null;
    const next: BlockItemV1 = { type: 'chord', label: label.trim(), notes };
    return blockIssue(next) === null ? next : null;
  };
  const valid = candidate();
  useEffect(() => {
    const next = candidate();
    onInvalid(next === null);
    if (next && json(next) !== json(block)) {
      emitted.current = json(next);
      onChange(() => next, 'chord');
    }
  }, [label, frets.join('|')]);
  useEffect(() => () => onInvalid(false), []);
  const showError = !valid && (touched || showErrors);
  return <div className={styles.chord} {...compose(onComposing)}>
    <div className={styles.chordSvg}>{valid && valid.type === 'chord' && <ChordBoxSvg label={valid.label} notes={valid.notes} />}</div>
    <div className={styles.fields}>
      <label>{t('notes.block.chordLabel')}
        <input value={label} readOnly={readonly} autoFocus={autoFocus} maxLength={40} data-field="label"
          onChange={(event) => { setLabel(event.target.value); setTouched(true); }} /></label>
      <p className={styles.hint}>{t('notes.block.chordFretHint')}</p>
      <div className={styles.frets}>
        {frets.map((value, s) => <label key={s}>{t('notes.block.chordStringN', { n: 6 - s })}
          <input value={value} readOnly={readonly} inputMode="numeric" maxLength={2} data-string={6 - s}
            onChange={(event) => {
              const next = [...frets];
              next[s] = event.target.value;
              setFrets(next);
              setTouched(true);
            }} /></label>)}
      </div>
      {showError && <p className={styles.error} role="alert">{t('notes.block.chordInvalid')}</p>}
    </div>
  </div>;
}

function ImageBody({ block, uid, docId, files, readonly, onChange, onChangeImage, onComposing }: {
  block: Extract<BlockItemV1, { type: 'image' }>;
  uid: string;
  docId: string;
  files: ReadonlyArray<NoteFileDto>;
  readonly: boolean;
  onChange(change: (block: BlockItemV1) => BlockItemV1, coalesce?: string): void;
  onChangeImage(): void;
  onComposing(on: boolean): void;
}) {
  // 이 노트의 첨부 목록에 있는 이미지만 연다 — 본문에 적힌 다른 문서의 UUID로는 주소를 묻지 않는다(§6.2-4)
  const file = files.find((item) => item.id === block.fileId && item.docId === docId && isImage(item));
  return <div className={styles.image}>
    {file ? <ImageCanvas key={file.id} uid={uid} file={file} label={block.alt || file.fileName} onChangeImage={onChangeImage} readonly={readonly} />
      : <div className={styles.imageState} role="alert">
        <span>{t('notes.block.imageMissing')}</span>
        <button type="button" className={styles.ghost} disabled={readonly} onClick={onChangeImage}>{t('notes.block.imageChange')}</button>
      </div>}
    <label className={styles.altLabel}>{t('notes.block.imageAlt')}
      <input value={block.alt} readOnly={readonly} data-field="alt" {...compose(onComposing)}
        onChange={(event) => {
          const alt = event.target.value;
          onChange((current) => ({ ...current, alt }) as BlockItemV1, 'alt:' + block.fileId);
        }} /></label>
  </div>;
}

function ImageCanvas({ uid, file, label, readonly, onChangeImage }: {
  uid: string;
  file: NoteFileDto;
  label: string;
  readonly: boolean;
  onChangeImage(): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'drive' | 'download'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const canvas = document.createElement('canvas');
    let surface: DocumentSurface | undefined;
    let parsing = false;
    setState('loading');
    void fetchNoteFileBytes(uid, file, controller.signal).then(async (bytes) => {
      if (controller.signal.aborted) return;
      parsing = true;
      surface = await openImage(bytes, file.mime, controller.signal);
      const page = await surface.getPage(1);
      const width = Math.max(1, Math.min(720, host.current?.clientWidth || 560));
      await page.render(canvas, width, controller.signal);
      if (controller.signal.aborted || !host.current) return;
      host.current.replaceChildren(canvas);
      setState('ready');
    }).catch((error: Error) => {
      if (controller.signal.aborted) return;
      if (parsing) void evictNoteFile(uid, file.id);
      setState(error instanceof NoteFileError ? error.kind : 'download');
    });
    return () => {
      controller.abort();
      surface?.close();
      clearPageCanvas(canvas);
      host.current?.replaceChildren();
    };
  }, [uid, file.id, file.sizeBytes, attempt]);
  useEffect(() => {
    const canvas = host.current?.querySelector('canvas');
    if (canvas) {
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', label);
    }
  }, [label, state]);
  return <div className={styles.imageStage}>
    <div className={styles.imageHost} ref={host} data-image-file={file.id} data-state={state} />
    {state !== 'ready' && <div className={styles.imageState} role={state === 'loading' ? 'status' : 'alert'}>
      <span>{t(state === 'loading' ? 'notes.block.imageLoading' : state === 'missing' ? 'notes.block.imageMissing'
        : state === 'drive' ? 'notes.viewer.drive' : 'notes.block.imageFailed')}</span>
      {state === 'drive' && <SafeLink className={styles.ghost} href="settings.html#account">{t('notes.viewer.reconnect')}</SafeLink>}
      {(state === 'download' || state === 'drive') && <button type="button" className={styles.ghost}
        onClick={() => setAttempt((n) => n + 1)}>{t('notes.viewer.retry')}</button>}
      {state === 'missing' && <button type="button" className={styles.ghost} disabled={readonly} onClick={onChangeImage}>
        {t('notes.block.imageChange')}</button>}
    </div>}
  </div>;
}

/** 읽기 전용 미리보기(충돌 비교) */
function BlockPreview({ blocks }: { blocks: ReadonlyArray<BlockItemV1> }) {
  const line = (block: BlockItemV1): string => {
    switch (block.type) {
      case 'paragraph': case 'heading': case 'callout': return block.text;
      case 'toggle': return block.text + (block.detail ? ' — ' + block.detail : '');
      case 'check': return (block.checked ? '☑ ' : '☐ ') + block.text;
      case 'table': return block.rows.map((row) => row.join(' | ')).join(' / ');
      case 'timestamp': return `${block.source === 'tab' ? 'TAB' : 'YouTube'} · ${formatClock(block.sec)}${block.label ? ' · ' + block.label : ''}`;
      case 'chord': return block.label + ' · ' + notesToFrets(block.notes).map((v) => v || '×').join(' ');
      case 'image': return block.alt || block.fileId;
    }
  };
  return <ol className={styles.preview}>
    {blocks.map((block, index) => <li key={index} data-block-type={block.type}>
      <span className={styles.meta}>{t(TYPE_LABEL[block.type])}</span>
      <span className={block.type === 'heading' ? styles.previewHeading : undefined}>{line(block) || t('notes.block.previewEmpty')}</span>
    </li>)}
  </ol>;
}

// ---------------------------------------------------------------------------
// 이미지 첨부 선택·관리 창(D4 (2)) — 미사용 배지 · 개별 영구 삭제 · 일괄 정리 · imageOnly 올리기
// ---------------------------------------------------------------------------
function ImagePicker({ uid, me, folders, doc, files, unused, initial, onClose, onPlace, onUploaded, onDelete }: {
  uid: string;
  me: MeProfile | null;
  folders: ReadonlyArray<NoteFolderDto>;
  doc: NoteDocDetailDto;
  files: ReadonlyArray<NoteFileDto>;
  unused: ReadonlyArray<NoteFileDto>;
  initial?: string;
  onClose(): void;
  onPlace(fileId: string): void;
  onUploaded(fresh: NoteDocDetailDto): void;
  onDelete(ids: ReadonlyArray<string>): Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<string | undefined>(initial);
  const [upload, setUpload] = useState<HTMLElement>();
  const [busy, setBusy] = useState(false);
  const known = useRef(new Set(files.map((file) => file.id)));
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open && typeof element.showModal === 'function') element.showModal();
  }, []);
  useEffect(() => {
    // 새로 올린 이미지를 바로 고른다
    const added = files.find((file) => !known.current.has(file.id) && isImage(file));
    known.current = new Set(files.map((file) => file.id));
    if (added) setSelected(added.id);
  }, [files]);
  const unusedIds = new Set(unused.map((file) => file.id));
  const canUpload = me !== null && me.limits?.noteFiles !== false && files.length < NOTE_FILES_PER_DOC;
  const remove = async (ids: ReadonlyArray<string>) => {
    setBusy(true);
    try {
      await onDelete(ids);
    } finally {
      setBusy(false);
    }
  };
  return <dialog ref={dialog} className={noteStyles.dialog} id="blockImagePicker" aria-labelledby="blockImagePickerTitle"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className={noteStyles.dialogForm}>
      <div className={noteStyles.dialogHead}>
        <h2 id="blockImagePickerTitle">{t('notes.block.imagePickTitle')}</h2>
        {unused.length > 0 && <button type="button" className={styles.textBtn} id="blockCleanupUnused" disabled={busy}
          onClick={() => {
            if (window.confirm(t('notes.block.confirmCleanup', { n: unused.length }))) void remove(unused.map((file) => file.id));
          }}>{t('notes.block.cleanupUnused', { n: unused.length })}</button>}
      </div>
      <p className={styles.hint}>{t('notes.block.imagePickHint')}</p>
      {files.length === 0 ? <p>{t('notes.block.imageEmpty')}</p>
        : <ul className={styles.fileList} id="blockImageFiles">
          {files.map((file) => <li key={file.id} data-file-id={file.id}>
            <span className={styles.fileName}><b>{file.fileName}</b>{' '}
              <span className={styles.meta}>· {file.storage === 'drive' ? 'Drive' : 'RE:DO'}</span>{' '}
              {unusedIds.has(file.id) ? <span className={styles.unused}>{t('notes.block.imageUnused')}</span>
                : <span className={styles.meta}>· {t('notes.block.imageInUse')}</span>}</span>
            <span className={styles.inlineActs}>
              {isImage(file) && <button type="button" className={styles.ghost} aria-pressed={selected === file.id}
                onClick={() => setSelected(file.id)}>{t(selected === file.id ? 'notes.block.imageSelected' : 'notes.block.imageSelect')}</button>}
              {unusedIds.has(file.id) && <button type="button" className={`${styles.textBtn} ${styles.danger}`} disabled={busy}
                onClick={() => {
                  if (window.confirm(t('notes.block.confirmDeleteFile', { name: file.fileName }))) void remove([file.id]);
                }}>{t('notes.block.imageDelete')}</button>}
            </span>
          </li>)}
        </ul>}
      {!canUpload && me?.limits?.noteFiles === false && <p className={styles.hint} id="blockImagePro">{t('notes.block.imagePro')}</p>}
      <div className={styles.pickerFoot}>
        <button type="button" className={styles.ghost} id="blockImageUpload" disabled={!canUpload}
          onClick={(event) => setUpload(event.currentTarget)}>{t('notes.block.imageUploadNew')}</button>
        <span className={styles.inlineActs}>
          <button type="button" className={styles.textBtn} onClick={onClose}>{t('notes.ws.cancel')}</button>
          <button type="button" className={styles.primary} id="blockImagePlace" disabled={!selected}
            onClick={() => selected && onPlace(selected)}>{t('notes.block.imageInsertSelected')}</button>
        </span>
      </div>
    </div>
    {upload && <NoteUploadDialog uid={uid} me={me} folders={folders} folder={doc.folderId ?? 'none'} targetDoc={doc} imageOnly
      trigger={upload} onClose={() => setUpload(undefined)} onUploaded={onUploaded} />}
  </dialog>;
}

// ---------------------------------------------------------------------------
// 글 입력 칸(Tiptap). 순수 텍스트만: 줄 = 문단, 붙여넣기는 text/plain만, 끌어 놓기 차단
// ---------------------------------------------------------------------------
interface PlainTextProps {
  value: string;
  label: string;
  placeholder: string;
  className?: string;
  singleLine?: boolean;
  readOnly: boolean;
  autoFocus?: boolean;
  onChange(text: string): void;
  onEnter?(): void;
  onComposing(on: boolean): void;
  onUndo(): void;
  onRedo(): void;
}

const toContent = (text: string): JSONContent => ({
  type: 'doc',
  content: text.split('\n').map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })),
});
const fromDoc = (doc: PMNode): string => {
  const lines: string[] = [];
  doc.forEach((node) => { lines.push(node.textContent); });
  return lines.join('\n');
};

function PlainText(props: PlainTextProps) {
  const latest = useRef(props);
  latest.current = props;
  const emitted = useRef(props.value);
  const emit = (doc: PMNode) => {
    const text = fromDoc(doc);
    if (text === emitted.current) return;
    emitted.current = text;
    latest.current.onChange(text);
  };
  const editor = useEditor({
    extensions: [Document, Paragraph, Text],
    content: toContent(props.value),
    injectCSS: false,
    editable: !props.readOnly,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: (state) => ({
        role: 'textbox',
        'aria-label': latest.current.label,
        'aria-multiline': latest.current.singleLine ? 'false' : 'true',
        class: [styles.text, latest.current.className].filter(Boolean).join(' '),
        'data-placeholder': latest.current.placeholder,
        'data-empty': state.doc.childCount === 1 && state.doc.textContent === '' ? 'true' : 'false',
      }),
      handleDOMEvents: {
        // ProseMirror가 클립보드 HTML을 해석하기 전에 막는다 — 원격 이미지·스타일·스크립트가 들어올 길이 없다
        paste: (view, event) => {
          event.preventDefault();
          const raw = event.clipboardData?.getData('text/plain') ?? '';
          const text = latest.current.singleLine ? raw.replace(/\r?\n/g, ' ') : raw.replace(/\r\n?/g, '\n');
          if (!text) return true;
          const { state } = view;
          const lines = text.split('\n');
          let tr = state.tr.deleteSelection();
          lines.forEach((line, index) => {
            if (index > 0) tr = tr.split(tr.selection.from);
            if (line) tr = tr.insertText(line);
          });
          view.dispatch(tr.scrollIntoView());
          return true;
        },
        drop: (_view, event) => {
          event.preventDefault();
          return true;
        },
        compositionstart: () => {
          latest.current.onComposing(true);
          return false;
        },
        compositionend: (view) => {
          window.setTimeout(() => {
            latest.current.onComposing(false);
            if (!view.isDestroyed) emit(view.state.doc);
          }, 0);
          return false;
        },
      },
      handleKeyDown: (_view, event) => {
        if (event.isComposing || event.keyCode === 229) return false;
        const mod = event.metaKey || event.ctrlKey;
        if (mod && !event.altKey && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          if (event.shiftKey) latest.current.onRedo();
          else latest.current.onUndo();
          return true;
        }
        if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'y') {
          event.preventDefault();
          latest.current.onRedo();
          return true;
        }
        if (event.key === 'Enter' && latest.current.singleLine) {
          event.preventDefault();
          latest.current.onEnter?.();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: current }) => {
      if (current.view.composing) return; // 한글 조합 중에는 내보내지 않는다(조합 끝에 한 번)
      emit(current.state.doc);
    },
  }, []);

  useEffect(() => {
    if (!editor || editor.isDestroyed || editor.view.composing) return;
    if (fromDoc(editor.state.doc) === props.value) return;
    emitted.current = props.value;
    editor.commands.setContent(toContent(props.value), { emitUpdate: false });
  }, [editor, props.value]);
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!props.readOnly, false);
  }, [editor, props.readOnly]);
  useEffect(() => {
    // 새 블록은 그 자리에서 바로 포커스한다(commands.focus는 다음 프레임이라 그 사이 키 입력이 삽입 버튼으로 간다)
    if (!editor || editor.isDestroyed || !props.autoFocus) return;
    const { view } = editor;
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    view.focus();
  }, [editor]);
  return <EditorContent editor={editor} className={styles.textHost} />;
}
