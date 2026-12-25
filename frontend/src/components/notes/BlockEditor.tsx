// NT-3: Notion형 블록 노트 에디터. 명세 개발산출물/명세/NT-3_구현명세.md §4~§7 · 시안 NT-3_시안.html
// 글 입력 칸은 Tiptap(ProseMirror, injectCSS: false — 런타임 <style> 주입 없음)으로, 블록 목록·순서·undo는 이 파일이 관리한다.
// 본문은 라이브러리와 무관한 v1 JSON(blockNoteBody.mts)으로만 저장한다(D4 ①).
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate } from 'react-router-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import type { JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { apiClient, type NoteDocDetailDto, type NoteFileDto, type NoteFolderDto } from '../../lib/apiClient';
import { auth, type ApiClientError, type MeProfile } from '../../lib/auth';
import {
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
import { applyAnnotationOps, PEN_COLORS, type PenColor } from '../../lib/annotations.mts';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { useNativeNavigationBlock } from '../../lib/nativeNavigation';
import { evictNoteDoc, evictNoteFile, fetchNoteFileBytes, NoteFileError } from '../../lib/noteFiles';
import { formatBytes, noteFileLabel, NOTE_FILES_PER_DOC, NOTE_TITLE_MAX } from '../../lib/noteWorkspace.mts';
import { clearPageCanvas, openImage, type DocumentSurface } from '../../lib/pdfDoc';
import { ChordBoxSvg } from '../chords/ChordDiagrams';
import { SafeLink } from '../common/SafeLink';
import { IconButton, NavIcon } from '../common/IconButton';
import { NoteUploadDialog } from './NoteUploadDialog';
import { ProDialog } from './NoteFolderNav';
import { AnnotationLayer, type DocTool } from './AnnotationLayer';
import { useDocAnnotations } from './useDocAnnotations';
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
type SaveError = 'tooLarge' | 'docDeleted' | 'denied' | 'unauthorized' | 'networkUncertain' | 'retryReady' | 'reloadRequired' | 'invalid' | 'failed';
interface Conflict {
  serverBody: BlockItemV1[] | 'unsupported';
  serverRev: number;
  serverTitle: string;
}
type Picker = { mode: 'insert'; after: string | null } | { mode: 'change'; key: string };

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
  file: 'notes.viewer.genericFile',
  drawing: 'notes.block.typeDrawing',
  code: 'notes.block.typeCode',
};
const SAVE_ERROR: Record<SaveError, I18nKey> = {
  tooLarge: 'notes.block.errTooLarge',
  docDeleted: 'notes.block.errDocDeleted',
  denied: 'notes.import.denied',
  unauthorized: 'notes.errLoginRequired',
  networkUncertain: 'notes.block.errNetworkUncertain',
  retryReady: 'notes.block.errRetryReady',
  reloadRequired: 'notes.block.errReload',
  invalid: 'notes.block.errInvalid',
  failed: 'notes.block.errSave',
};
const HISTORY_MAX = 50;
const COALESCE_MS = 1000;
const AUTO_SAVE_MS = 2500;
const FORMAT_LABEL = {
  heading: TYPE_LABEL.heading, check: TYPE_LABEL.check, callout: TYPE_LABEL.callout,
  bold: 'notes.block.bold', highlight: 'notes.block.highlight',
} as const;

let keySeq = 0;
const nextKey = () => 'b' + String(++keySeq);
const toEntries = (blocks: ReadonlyArray<BlockItemV1>): Entry[] => blocks.map((block) => ({ key: nextKey(), block }));
const json = (value: unknown) => JSON.stringify(value);
const isImage = (file: NoteFileDto) => IMAGE_MIMES.includes(file.mime);

const isText = (block: BlockItemV1): block is Extract<BlockItemV1, { type: 'paragraph' | 'heading' | 'callout' | 'check' }> =>
  block.type === 'paragraph' || block.type === 'heading' || block.type === 'callout' || block.type === 'check';

const escapeMarkdown = (text: string) => text.replace(/[\\*`=]/g, '\\$&');
const inlineTokens = (text: string) => text.matchAll(/\\[\\*`=]|(\*\*|`|==)((?:\\[^\n]|(?!\1)[^\\\n])+?)\1/g);

function InlineText({ text }: { text: string }) {
  const content: React.ReactNode[] = [];
  let offset = 0;
  for (const match of inlineTokens(text)) {
    content.push(text.slice(offset, match.index));
    const [token, marker, inner] = match;
    const tag = marker === '**' ? 'strong' : marker === '`' ? 'code' : 'mark';
    content.push(marker ? React.createElement(tag, { key: match.index }, inner.replace(/\\([\\*`=])/g, '$1')) : token.slice(1));
    offset = match.index + token.length;
  }
  return <>{content}{text.slice(offset)}</>;
}

function editMemoText(block: BlockItemV1, text: string): BlockItemV1 {
  if (!isText(block)) return block;
  if (block.type === 'paragraph') {
    if (text.startsWith('# ') && !block.text.startsWith('# ')) return { ...block, type: 'heading', text: text.slice(2) };
    if (text.startsWith('> ') && !block.text.startsWith('> ')) return { ...block, type: 'callout', text: text.slice(2) };
    const check = /^- \[([ xX])\] /.exec(text);
    if (check && !/^- \[[ xX]\] /.test(block.text)) {
      return { ...block, type: 'check', checked: check[1] !== ' ', text: text.slice(check[0].length) };
    }
  }
  if (block.format) return { ...block, text };
  let from = 0;
  let to = text.length;
  while (from < to && block.text[from] === text[from]) from++;
  let oldEnd = block.text.length;
  while (to > from && oldEnd > from && text[to - 1] === block.text[oldEnd - 1]) { to--; oldEnd--; }
  let result = '';
  let end = 0;
  for (const match of inlineTokens(text)) {
    const next = match.index + match[0].length;
    if (!match[1] || match.index >= to || next <= from) continue;
    result += escapeMarkdown(text.slice(end, match.index)) + match[0];
    end = next;
  }
  return end ? { ...block, text: result + escapeMarkdown(text.slice(end)), format: 'markdown' } : { ...block, text };
}

export function BlockEditor({ uid, initialDoc, folders, me }: BlockEditorProps): React.ReactElement {
  const docId = initialDoc.id;
  const navigate = useNavigate();
  const initial = useMemo(() => decodeBody(initialDoc.body), []);
  const [readonly, setReadonly] = useState(!initial.ok);
  const [entries, setEntriesState] = useState<Entry[]>(() => toEntries(initial.ok ? initial.doc.blocks : []));
  const entriesRef = useRef(entries);
  const baseBodyRef = useRef<BlockDocV1>(encodeBody(initial.ok ? initial.doc.blocks : []));
  const baseTitle = useRef(initialDoc.title.trim());
  const titleDraft = useRef(initialDoc.title);
  const lastEdit = useRef(0);
  const lastFailure = useRef('');
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const readRequest = useRef<AbortController>();
  const [baseTick, setBaseTick] = useState(0);
  const baseRevRef = useRef(initialDoc.rev);
  const [savedRev, setSavedRev] = useState<number | null>(null);
  const [meta, setMeta] = useState({ title: initialDoc.title, folderId: initialDoc.folderId });
  const [files, setFilesState] = useState<NoteFileDto[]>(initialDoc.files);
  const filesRef = useRef(files);
  // 본문에 한 번이라도 연결됐던 첨부. 연결된 적 없는 파일은 저장 뒤 자동 정리로 지우지 않는다
  const linkedRef = useRef(referencedFileIds(initial.ok ? initial.doc.blocks : []));
  const [inFlight, setInFlightState] = useState(false);
  const inFlightRef = useRef(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [invalidKeys, setInvalidKeys] = useState<ReadonlySet<string>>(new Set());
  const invalidRef = useRef(invalidKeys);
  const hasInvalidFields = invalidKeys.size > 0;
  const composingRef = useRef(0);
  const [composing, setComposing] = useState(false);
  const [cleanupFailed, setCleanupFailed] = useState<string[]>([]);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ key: string; offset?: number }>();
  const selection = useRef<{ key: string; from: number; to: number }>();
  const [toolMenu, setToolMenu] = useState<'format' | 'music'>();
  const toolTrigger = useRef<HTMLButtonElement | null>(null);
  const [photoPro, setPhotoPro] = useState(false);
  const [picker, setPickerState] = useState<Picker | null>(null);
  const pickerOpenRef = useRef(false);
  const pickerTrigger = useRef<HTMLElement | null>(null);
  const [action, setAction] = useState<'move'>();
  const [field, setField] = useState('');
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaFailed, setMetaFailed] = useState(false);
  const [, setHistoryTick] = useState(0);
  const undoRef = useRef<Entry[][]>([]);
  const redoRef = useRef<Entry[][]>([]);
  const coalesceRef = useRef<{ key: string; at: number } | null>(null);
  const lastSentRef = useRef<{ encoded: BlockDocV1; targetRev: number; draftTitle: string; title?: string } | null>(null);
  const leaveConfirmedRef = useRef(false);
  const conflictHeading = useRef<HTMLHeadingElement>(null);
  const mountedRef = useRef(true);
  const generation = useRef(auth.getSessionGeneration()).current;
  const live = () => mountedRef.current && !leaveConfirmedRef.current && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(saveTimer.current);
      readRequest.current?.abort();
    };
  }, []);
  useEffect(() => {
    document.title = meta.title + ' · RE:DO';
  }, [meta.title]);

  const blocks = useMemo(() => entries.map((entry) => entry.block), [entries]);
  const encodedDraft = useMemo(() => json(encodeBody(blocks)), [blocks]);
  const draftKey = json([meta.title.trim(), encodedDraft]);
  const dirty = !readonly && (encodedDraft !== json(baseBodyRef.current) || meta.title.trim() !== baseTitle.current);
  void baseTick;
  const hasUnsaved = dirty || inFlight || conflict !== null;
  const folderName = folders.find((folder) => folder.id === meta.folderId)?.name ?? t('notes.ws.defaultFolder');
  const back = '/notes.html?folder=' + encodeURIComponent(meta.folderId ?? 'none');

  const setPicker = (next: Picker | null) => {
    pickerOpenRef.current = next !== null;
    setPickerState(next);
  };
  const setFiles = (next: NoteFileDto[] | ((current: NoteFileDto[]) => NoteFileDto[])) => {
    const value = typeof next === 'function' ? next(filesRef.current) : next;
    filesRef.current = value;
    setFilesState(value);
  };
  const setInFlight = (value: boolean) => {
    inFlightRef.current = value;
    setInFlightState(value);
  };
  const replaceEntries = (next: Entry[]) => {
    entriesRef.current = next;
    lastEdit.current = Date.now();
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
    setFocusRequest({ key: entry.key, offset: 0 });
    setFocusKey(entry.key);
    return entry.key;
  };
  const continueEditing = (key: string, offset: number) => setFocusRequest({ key, offset });
  const insert = (type: BlockType, trigger: HTMLElement) => {
    if (readonly) return;
    setToolMenu(undefined);
    if (type === 'image') {
      pickerTrigger.current = trigger;
      if (me?.limits?.noteFiles === false) setPhotoPro(true);
      else if (me?.limits?.noteFiles === true) setPicker({ mode: 'insert', after: focusKey });
      return;
    }
    insertAfter(newBlock(type), focusKey);
  };
  const updateTitle = (title: string) => {
    if (title === titleDraft.current) return;
    if (title.trim() !== titleDraft.current.trim()) lastEdit.current = Date.now();
    titleDraft.current = title;
    setMeta((previous) => ({ ...previous, title }));
  };
  const split = (key: string, before: string, after: string) => {
    const current = entriesRef.current;
    const index = current.findIndex((item) => item.key === key);
    if (index < 0) return;
    const { block } = current[index];
    if (!isText(block)) return;
    const nextBlock: BlockItemV1 = block.type === 'check' ? { ...block, checked: false, text: after }
      : { type: 'paragraph', text: after, ...(block.format ? { format: block.format } : {}) };
    const next = { key: nextKey(), block: nextBlock };
    commit([...current.slice(0, index), { key, block: { ...block, text: before } }, next, ...current.slice(index + 1)]);
    setFocusRequest({ key: next.key, offset: 0 });
  };
  const merge = (key: string) => {
    const current = entriesRef.current;
    const index = current.findIndex((item) => item.key === key);
    if (index <= 0) return;
    const previous = current[index - 1];
    const block = current[index].block;
    if (!isText(previous.block) || !isText(block)) return;
    const format = previous.block.format || block.format;
    const left = format && !previous.block.format ? escapeMarkdown(previous.block.text) : previous.block.text;
    const right = format && !block.format ? escapeMarkdown(block.text) : block.text;
    commit([...current.slice(0, index - 1), {
      ...previous, block: { ...previous.block, text: left + right, ...(format ? { format } : {}) },
    }, ...current.slice(index + 1)]);
    setFocusRequest({ key: previous.key, offset: left.length });
  };
  const continueAfter = (key: string) => {
    const current = entriesRef.current;
    const next = current[current.findIndex((item) => item.key === key) + 1];
    if (next && isText(next.block)) setFocusRequest({ key: next.key, offset: 0 });
    else insertAfter(newBlock('paragraph'), key);
  };
  const applyFormat = (type: 'heading' | 'check' | 'callout' | 'bold' | 'highlight') => {
    const active = entriesRef.current.find((item) => item.key === focusKey);
    setToolMenu(undefined);
    if (!active || !isText(active.block)) {
      if (type === 'bold' || type === 'highlight') {
        const token = type === 'bold' ? '**' : '==';
        const key = insertAfter({ type: 'paragraph', text: token + token, format: 'markdown' }, focusKey);
        setFocusRequest({ key, offset: token.length });
      } else insertAfter(newBlock(type), focusKey);
      return;
    }
    const block = active.block;
    const range = selection.current?.key === active.key ? selection.current : { from: block.text.length, to: block.text.length };
    if (type === 'bold' || type === 'highlight') {
      const token = type === 'bold' ? '**' : '==';
      const escape = block.format ? (text: string) => text : escapeMarkdown;
      const before = escape(block.text.slice(0, range.from));
      const middle = escape(block.text.slice(range.from, range.to));
      const after = escape(block.text.slice(range.to));
      const formatted = middle
        ? middle.split('\n').map((line) => line ? token + line + token : line).join('\n')
        : token + token;
      updateBlock(active.key, () => ({ ...block, text: before + formatted + after, format: 'markdown' }));
      setFocusRequest({ key: active.key, offset: before.length + (middle ? formatted.length : token.length) });
    } else {
      const text = { text: block.text, ...(block.format ? { format: block.format } : {}) };
      updateBlock(active.key, () => type === 'check' ? {
        ...text, type, checked: block.type === 'check' && block.checked,
      } : { ...text, type });
      setFocusRequest({ key: active.key, offset: range.to });
    }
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
    if (on) clearTimeout(saveTimer.current);
    composingRef.current = Math.max(0, composingRef.current + (on ? 1 : -1));
    setComposing(composingRef.current > 0);
    if (!on && composingRef.current === 0) {
      lastEdit.current = Date.now();
      setBaseTick((tick) => tick + 1);
    }
  };

  const acceptSaved = (encoded: BlockDocV1, rev: number, title: string, draftTitle: string) => {
    baseBodyRef.current = encoded;
    baseTitle.current = title.trim();
    if (titleDraft.current.trim() === draftTitle && baseTitle.current !== draftTitle) {
      titleDraft.current = title;
      setMeta((previous) => ({ ...previous, title }));
    }
    lastFailure.current = '';
    setBaseTick((tick) => tick + 1);
    baseRevRef.current = rev;
    setSavedRev(rev);
    setConflict(null);
    setSaveError(null);
  };

  /** 저장 200 확정 뒤: 저장본과 지금 초안 양쪽 모두가 참조하지 않는 첨부만 지운다(D4 (3)). 전송 시점 목록만 대상 */
  const prune = async (savedBlocks: ReadonlyArray<BlockItemV1>, candidates: ReadonlyArray<string>) => {
    const keep = referencedFileIds(savedBlocks, entriesRef.current.map((entry) => entry.block));
    const targets = candidates.filter((id) => !keep.has(id) &&
      filesRef.current.some((file) => file.id === id && (isImage(file) || linkedRef.current.has(id))));
    for (const id of keep) linkedRef.current.add(id);
    if (!targets.length) {
      setCleanupFailed([]);
      return;
    }
    const failed: string[] = [];
    let removed = 0;
    for (const id of targets) {
      if (!live()) return;
      if (pickerOpenRef.current && filesRef.current.some((file) => file.id === id && isImage(file))) continue;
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

  const readServer = async (): Promise<NoteDocDetailDto | null> => {
    const controller = new AbortController();
    readRequest.current = controller;
    try {
      const doc = await api.getNoteDoc(docId, controller.signal);
      return doc?.id === docId && doc.kind === 'block' && Number.isSafeInteger(doc.rev) &&
        doc.rev > 0 && typeof doc.title === 'string' && Array.isArray(doc.files) && doc.body != null ? doc : null;
    } catch (error) {
      const status = (error as ApiClientError)?.status;
      if (live() && (status === 401 || status === 403 || status === 404)) {
        setSaveError(status === 401 ? 'unauthorized' : status === 403 ? 'denied' : 'docDeleted');
        throw error;
      }
      return null;
    } finally {
      if (readRequest.current === controller) readRequest.current = undefined;
    }
  };
  const showConflict = (fresh: NoteDocDetailDto) => {
    const decoded = decodeBody(fresh.body);
    setFiles(fresh.files);
    setSaveError(null);
    setConflict({ serverBody: decoded.ok ? decoded.doc.blocks : 'unsupported', serverRev: fresh.rev, serverTitle: fresh.title });
  };
  const loadConflict = async () => {
    const fresh = await readServer().catch(() => undefined);
    if (!live()) return;
    if (fresh) showConflict(fresh);
    else if (fresh === null) setSaveError('reloadRequired');
  };

  /** 전송 결과를 모를 때(네트워크·5xx·손상 응답): 서버 본문을 다시 읽어 반영 여부를 가린다(§6.1) */
  const resolveUncertain = async ({ encoded, targetRev, title, draftTitle }: NonNullable<typeof lastSentRef.current>, sentFiles: ReadonlyArray<string>) => {
    const probe = await readServer().catch(() => undefined);
    if (!live()) return;
    if (!probe) {
      if (probe === null) setSaveError('networkUncertain');
      return;
    }
    if (sameBody(probe.body, encoded) && (title === undefined || probe.title.trim() === title)) {
      acceptSaved(encoded, probe.rev, probe.title, draftTitle);
      void prune(encoded.blocks, sentFiles);
    } else if (probe.rev === targetRev) {
      setSaveError('retryReady');
    } else {
      showConflict(probe);
    }
  };

  const writesBlocked = saveError === 'docDeleted' || saveError === 'denied' || saveError === 'unauthorized' ||
    saveError === 'reloadRequired' || saveError === 'networkUncertain';
  const save = async (replaceServerRev?: number) => {
    if (!live() || leaveConfirmedRef.current || inFlightRef.current || readonly || composingRef.current > 0 || writesBlocked) return;
    if (replaceServerRev === undefined && conflict) return;
    clearTimeout(saveTimer.current);
    const current = entriesRef.current.map((entry) => entry.block);
    const targetRev = replaceServerRev ?? baseRevRef.current;
    const encoded = encodeBody(current);
    const draftTitle = titleDraft.current.trim();
    const title = draftTitle !== (replaceServerRev !== undefined ? conflict?.serverTitle.trim() : baseTitle.current) ? draftTitle : undefined;
    if (replaceServerRev === undefined && title === undefined && json(encoded) === json(baseBodyRef.current)) return;
    // Local field errors can clear without changing the encoded draft.
    if (invalidRef.current.size > 0) {
      setSaveError('invalid');
      return;
    }
    lastFailure.current = json([draftTitle, json(encoded)]);
    if (!draftTitle || draftTitle.length > NOTE_TITLE_MAX || invalidBlockIndex(current) >= 0) {
      setSaveError('invalid');
      return;
    }
    if (bodyUtf8Bytes(encoded) > BODY_MAX_BYTES) {
      setSaveError('tooLarge');
      return;
    }
    // The picker can hold an uploaded image before the draft references it.
    const sentFiles = filesRef.current
      .filter((file) => !pickerOpenRef.current || !isImage(file))
      .map((file) => file.id);
    const sent = { encoded, targetRev, title, draftTitle };
    lastSentRef.current = sent;
    setInFlight(true);
    setSaveError(null);
    try {
      const updated = await api.updateNoteDoc(docId, { body: { ...encoded }, rev: targetRev, title });
      if (!live()) return;
      if (!updated || updated.id !== docId || updated.kind !== 'block' || updated.rev !== targetRev + 1 ||
          typeof updated.title !== 'string' || !sameBody(updated.body, encoded) ||
          (title !== undefined && updated.title.trim() !== title)) {
        throw new Error('CORRUPT_RESPONSE');
      }
      acceptSaved(encoded, updated.rev, updated.title, draftTitle);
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
      else if (e?.status === 401) setSaveError('unauthorized');
      else if (e?.status === 403) setSaveError('denied');
      else if (typeof e?.status === 'number' && e.status >= 400 && e.status < 500) setSaveError('failed');
      else await resolveUncertain(sent, sentFiles);
    } finally {
      if (live()) setInFlight(false);
    }
  };

  const recheck = async () => {
    if (!live() || inFlightRef.current) return;
    const sent = lastSentRef.current;
    if (!sent && saveError !== 'reloadRequired') return;
    setInFlight(true);
    setSaveError(null);
    try {
      if (saveError === 'reloadRequired') await loadConflict();
      else if (sent) await resolveUncertain(sent, []);
    } finally {
      if (live()) setInFlight(false);
    }
  };

  const adoptServer = () => {
    if (!conflict || !window.confirm(t('notes.block.confirmAdoptServer'))) return;
    if (conflict.serverBody === 'unsupported') {
      replaceEntries([]);
      titleDraft.current = conflict.serverTitle;
      setMeta((previous) => ({ ...previous, title: conflict.serverTitle }));
      setReadonly(true);
      baseRevRef.current = conflict.serverRev;
      setConflict(null);
      setSaveError(null);
      return;
    }
    const encoded = encodeBody(conflict.serverBody);
    commit(toEntries(conflict.serverBody));
    titleDraft.current = conflict.serverTitle;
    setMeta((previous) => ({ ...previous, title: conflict.serverTitle }));
    acceptSaved(encoded, conflict.serverRev, conflict.serverTitle, conflict.serverTitle.trim());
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
    clearTimeout(saveTimer.current);
    if (window.confirm(t(inFlightRef.current ? 'notes.block.confirmLeaveSaving' : 'notes.block.confirmLeaveDirty'))) {
      leaveConfirmedRef.current = true;
      readRequest.current?.abort();
      blocker.proceed();
    } else {
      blocker.reset();
      setBaseTick((tick) => tick + 1);
    }
  }, [blocker]);

  useLayoutEffect(() => {
    if (!dirty || inFlight || composing || conflict || writesBlocked || blocker.state === 'blocked' ||
        lastFailure.current === draftKey || leaveConfirmedRef.current) return;
    saveTimer.current = setTimeout(() => void save(), Math.max(0, lastEdit.current + AUTO_SAVE_MS - Date.now()));
    return () => clearTimeout(saveTimer.current);
  }, [dirty, draftKey, hasInvalidFields, inFlight, composing, conflict, writesBlocked, blocker.state, baseTick]);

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
      clearTimeout(saveTimer.current);
      if (window.confirm(t(inFlightRef.current ? 'notes.block.confirmLeaveSaving' : 'notes.block.confirmLeaveDirty'))) {
        leaveConfirmedRef.current = true;
        readRequest.current?.abort();
        window.setTimeout(() => { leaveConfirmedRef.current = false; }, 1500);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setBaseTick((tick) => tick + 1);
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
  const updateMeta = (event: React.FormEvent) => {
    event.preventDefault();
    void performMeta(async () => {
      const result = await api.updateNoteDoc(docId, { folderId: field || null });
      if (!live()) return;
      if (!result) throw new Error('Missing updated note');
      setMeta((previous) => ({ ...previous, folderId: result.folderId }));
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
    if (!live() || !picker || !file) return;
    if (picker.mode === 'change') updateBlock(picker.key, (block) => (block.type === 'image' ? { ...block, fileId } : block));
    else insertAfter({ type: 'image', fileId, alt: '' }, picker.after);
    setPicker(null);
  };

  const canUndo = !readonly && undoRef.current.length > 0;
  const canRedo = !readonly && redoRef.current.length > 0;
  const saveDisabled = readonly || inFlight || composing || !dirty || conflict !== null || writesBlocked;
  const status = readonly ? t('notes.block.readonlyBadge')
    : inFlight ? t('notes.block.saving')
      : conflict || saveError === 'reloadRequired' ? t('notes.block.conflictStatus')
        : saveError === 'networkUncertain' ? t('notes.block.checkNeeded')
          : dirty ? t('notes.block.dirty') : t('notes.block.clean');
  const statusState = readonly ? 'readonly' : inFlight ? 'saving' : dirty || conflict ? 'dirty' : savedRev !== null ? 'saved' : 'clean';
  const insertButton = (type: BlockType) => <button key={type} type="button" className={styles.toolBtn} data-insert={type}
    disabled={readonly} onClick={(event) => insert(type, event.currentTarget)}>{t(TYPE_LABEL[type])}</button>;
  const toggleTools = (event: React.MouseEvent<HTMLButtonElement>, group: 'format' | 'music') => {
    toolTrigger.current = event.currentTarget;
    setToolMenu(toolMenu === group ? undefined : group);
  };

  return <section id="blockEditor" className={styles.editor} data-block-doc={docId}>
    <header id="blockDocBar" className={styles.bar}>
      <div className={styles.barLeft}>
        <Link id="blockBackBtn" to={back} className={styles.backBtn} data-router-link data-align-group="editorHeaderLeft:center-y"
          aria-label={t('notes.block.backToFolder', { name: folderName })} title={t('notes.block.backToFolder', { name: folderName })}><NavIcon icon="back" /></Link>
        <span className={styles.folderName} title={folderName}>{folderName}</span>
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
        <IconButton id="blockSaveBtn" icon="save" label={t('notes.block.save')} className={styles.actionIcon}
          data-align-group="editorHeaderRight:center-y" disabled={saveDisabled} onClick={() => void save()} />
      </div>
    </header>

    {action && <form className={styles.metaForm} onSubmit={updateMeta}>
      <label>{t('notes.ws.moveTo')} <select autoFocus value={field} onChange={(event) => setField(event.target.value)}>
          <option value="">{t('notes.ws.defaultFolder')}</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select></label>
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
          <p>{meta.title}</p>
          <BlockPreview blocks={blocks} />
          <button type="button" id="blockOverwriteBtn" className={styles.primary} data-primary-cta="true" disabled={inFlight || composing}
            onClick={overwriteServer}>{t('notes.block.overwriteWithMine')}</button>
        </section>
        <section className={styles.conflictCol} id="blockConflictServer" data-align-group="conflictCols:top@961">
          <h3>{t('notes.block.conflictServer', { rev: conflict.serverRev })}</h3>
          <p>{conflict.serverTitle}</p>
          {conflict.serverBody === 'unsupported'
            ? <p>{t('notes.block.unsupported')}</p>
            : <BlockPreview blocks={conflict.serverBody} />}
          <button type="button" id="blockAdoptServerBtn" className={styles.ghost} disabled={inFlight} onClick={adoptServer}>
            {t('notes.block.adoptServer')}</button>
        </section>
      </div>
    </section>}

    <div className={styles.paper}>
    <input id="blockDocTitle" className={styles.title} value={meta.title} readOnly={readonly} maxLength={NOTE_TITLE_MAX}
      aria-label={t('notes.upload.labTitle')} data-align-group="editorText:left"
      placeholder={t('notes.upload.labTitle')}
      onChange={(event) => updateTitle(event.target.value)} {...compose(onComposing)} />
    <div className={styles.workspace}>
      <div id="blockEditorContent" className={styles.content} role="region"
        aria-label={t('notes.block.editorRegion', { title: meta.title })} data-align-group="editorWorkspace:top@768; editorText:left">
        {entries.map((entry, index) => <BlockItem key={entry.key} entry={entry} index={index} count={entries.length}
          uid={uid} docId={docId} files={files} readonly={readonly} autoFocus={focusRequest?.key === entry.key}
          focusRequest={focusRequest?.key === entry.key ? focusRequest : undefined}
          invalid={invalidKeys.has(entry.key) || (saveError === 'invalid' && blockIssue(entry.block) !== null)}
          showErrors={saveError === 'invalid'}
          onFocus={() => setFocusKey(entry.key)}
          onSelection={(from, to) => { selection.current = { key: entry.key, from, to }; }}
          onTransform={(offset) => continueEditing(entry.key, offset)}
          onSplit={(before, after) => split(entry.key, before, after)}
          onMerge={() => merge(entry.key)}
          onContinue={() => continueAfter(entry.key)}
          onChange={(change, coalesce) => updateBlock(entry.key, change, coalesce)}
          onInvalid={(invalid) => markInvalid(entry.key, invalid)}
          onMove={(delta) => move(entry.key, delta)}
          onRemove={() => remove(entry.key)}
          onChangeImage={() => {
            pickerTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            if (me?.limits?.noteFiles !== undefined) setPicker({ mode: 'change', key: entry.key });
          }}
          onComposing={onComposing} onUndo={undo} onRedo={redo} />)}
        {!entries.length && !readonly && <button type="button" className={styles.textBtn} onClick={() => insertAfter(newBlock('paragraph'), null)}>
          {t('notes.block.typeParagraph')}</button>}
      </div>
      <aside id="blockInsertTools" className={styles.tools} data-align-group="editorWorkspace:top@768"
        aria-label={t('notes.block.insertGroup')} onKeyDown={(event) => {
          if (event.key !== 'Escape' || !toolMenu) return;
          event.stopPropagation();
          setToolMenu(undefined);
          toolTrigger.current?.focus();
        }}>
        <IconButton icon="format" label={t('notes.block.format')} className={styles.actionIcon} disabled={readonly}
          aria-expanded={toolMenu === 'format'} onClick={(event) => toggleTools(event, 'format')} />
        <IconButton icon="music" label={t('notes.block.music')} className={styles.actionIcon} disabled={readonly}
          aria-expanded={toolMenu === 'music'} onClick={(event) => toggleTools(event, 'music')} />
        <IconButton icon="edit" label={t('notes.block.typeDrawing')} className={styles.actionIcon} data-insert="drawing" disabled={readonly}
          onClick={(event) => insert('drawing', event.currentTarget)} />
        <IconButton icon={me?.limits?.noteFiles === false ? 'locked' : 'photo'}
          label={t(me?.limits?.noteFiles === false ? 'notes.block.lockedPhoto' : 'notes.block.photo')}
          className={styles.actionIcon} data-insert="image" disabled={readonly || me?.limits?.noteFiles === undefined}
          onClick={(event) => insert('image', event.currentTarget)} />
        {toolMenu && <div className={styles.toolMenu} role="group" aria-label={t(toolMenu === 'format' ? 'notes.block.format' : 'notes.block.music')}>
          {toolMenu === 'music' ? (['timestamp', 'chord'] as const).map(insertButton) : <>
            {(['heading', 'check', 'callout', 'bold', 'highlight'] as const).map((type) =>
              <button key={type} type="button" className={styles.toolBtn} data-insert={type} onClick={() => applyFormat(type)}>
                {t(FORMAT_LABEL[type])}
              </button>)}
            {(['table', 'paragraph', 'toggle'] as const).map(insertButton)}
            <button type="button" className={styles.toolBtn} disabled={!canUndo} onClick={undo}>{t('notes.block.undo')}</button>
            <button type="button" className={styles.toolBtn} disabled={!canRedo} onClick={redo}>{t('notes.block.redo')}</button>
          </>}
        </div>}
      </aside>
    </div>
    </div>
    {photoPro && <ProDialog kind="photo" trigger={pickerTrigger.current} onClose={() => setPhotoPro(false)} />}

    {picker && <ImagePicker uid={uid} me={me} folders={folders} doc={{ ...initialDoc, title: meta.title, folderId: meta.folderId, files, fileCount: files.length }}
      files={files} unused={unusedFiles} trigger={pickerTrigger.current} initial={picker.mode === 'change'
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
  focusRequest?: { offset?: number };
  invalid: boolean;
  showErrors: boolean;
  onFocus(): void;
  onSelection(from: number, to: number): void;
  onTransform(offset: number): void;
  onSplit(before: string, after: string): void;
  onMerge(): void;
  onContinue(): void;
  onChange(change: (block: BlockItemV1) => BlockItemV1, coalesce?: string): void;
  onInvalid(invalid: boolean): void;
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
  const memoProps = {
    ...textProps, focusRequest: props.focusRequest, markdown: isText(block) && block.format === 'markdown',
    onEnter: props.onSplit, onBackspace: props.onMerge, onSelection: props.onSelection,
  };
  const setText = (field: 'text' | 'detail') => (text: string) => {
    onChange((current) => {
      if (field !== 'text' || !isText(current)) return { ...current, [field]: text } as BlockItemV1;
      const next = editMemoText(current, text);
      if (isText(next) && next.type !== current.type) props.onTransform(next.text.length);
      return next;
    }, key + ':' + field);
  };
  let body: React.ReactNode;
  switch (block.type) {
    case 'paragraph':
    case 'callout':
      body = <div className={block.type === 'callout' ? styles.callout : undefined}>
        <PlainText {...memoProps} value={block.text} autoFocus={props.autoFocus} className={styles.paragraph}
          label={t(TYPE_LABEL[block.type])}
          placeholder={t(block.type === 'callout' ? 'notes.block.placeholderCallout' : 'notes.block.placeholderParagraph')}
          onChange={setText('text')} />
      </div>;
      break;
    case 'heading':
      body = <PlainText {...memoProps} value={block.text} autoFocus={props.autoFocus} className={styles.heading} singleLine
        label={t('notes.block.typeHeading')} placeholder={t('notes.block.placeholderHeading')}
        onChange={setText('text')} />;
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
        <PlainText {...memoProps} value={block.text} autoFocus={props.autoFocus} className={styles.paragraph} singleLine
          label={t('notes.block.typeCheck')} placeholder={t('notes.block.placeholderCheck')}
          onChange={setText('text')} />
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
    case 'file':
      body = <FileBody block={block} docId={props.docId} files={props.files} />;
      break;
    case 'drawing':
      body = <DrawingBody block={block} readonly={readonly} onChange={onChange} onComposing={props.onComposing} onContinue={props.onContinue} />;
      break;
    case 'code':
      body = <div className={styles.code}>
        {block.language && <span>{block.language}</span>}
        <PlainText {...textProps} value={block.text} label={t('notes.block.typeCode')} placeholder="" onChange={setText('text')} />
      </div>;
      break;
  }
  return <section className={styles.block} data-block-type={block.type} data-invalid={props.invalid || undefined}
    aria-label={t(TYPE_LABEL[block.type])} onFocusCapture={props.onFocus}>
    {body}
    {!readonly && <div className={styles.blockHead}>
      <div className={styles.blockActs}>
        {block.type === 'image' && <button type="button" className={styles.textBtn} disabled={readonly}
          onClick={props.onChangeImage}>{t('notes.block.imageChange')}</button>}
        <button type="button" className={styles.iconBtn} aria-label={t('notes.block.moveUp')} disabled={readonly || index === 0}
          onClick={() => props.onMove(-1)}>↑</button>
        <button type="button" className={styles.iconBtn} aria-label={t('notes.block.moveDown')} disabled={readonly || index === count - 1}
          onClick={() => props.onMove(1)}>↓</button>
        <button type="button" className={styles.iconBtn} aria-label={t('notes.block.removeBlock')} disabled={readonly}
          onClick={props.onRemove}>✕</button>
      </div>
    </div>}
  </section>;
}

function ToggleBody({ block, textProps, setText, autoFocus }: BlockItemProps & {
  block: Extract<BlockItemV1, { type: 'toggle' }>;
  textProps: Pick<PlainTextProps, 'readOnly' | 'onComposing' | 'onUndo' | 'onRedo'>;
  setText(field: 'text' | 'detail'): (text: string) => void;
}) {
  const [open, setOpen] = useState(true); // 보기 상태 — 본문·rev와 무관
  return <div>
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
  const emitted = useExternalSync(block, () => {
    setSource(block.source);
    setTarget(block.target);
    setTime(formatClock(block.sec));
    setLabel(block.label ?? '');
  });
  const candidate = (): BlockItemV1 | null => {
    // TX-1: TAB 곡은 폐기됐다. 예전에 저장한 TAB 블록은 지우지 않고 그대로 둔다(새로 고를 수는 없다)
    const id = source === 'youtube' ? youtubeIdFrom(target) : target === block.target ? target : null;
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
  return <div className={styles.music} {...compose(onComposing)}>
    <div className={styles.fields}>
      <label>{t('notes.block.tsSource')}
        <select value={source} disabled={readonly} autoFocus={autoFocus} data-field="source"
          onChange={(event) => { setSource(event.target.value as 'youtube' | 'tab'); setTarget(''); setTouched(true); }}>
          <option value="youtube">{t('notes.block.tsSourceYoutube')}</option>
          {source === 'tab' && <option value="tab">{t('notes.block.tsSourceTab')}</option>}
        </select>
      </label>
      {source === 'youtube'
        ? <label>{t('notes.block.tsYoutubeInput')}
          <input value={target} readOnly={readonly} data-field="target" inputMode="url"
            onChange={(event) => { setTarget(event.target.value); setTouched(true); }} /></label>
        : <span className={styles.hint} data-field="target">{t('notes.block.tsTabMissing', { id: target })}</span>}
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
      {valid.source === 'youtube' && <SafeLink className={styles.ghost} data-player-link href={timestampPracticeHref(valid.target, valid.sec)}>
        {t('notes.block.tsOpenPlayer')}</SafeLink>}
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

function DrawingTools({ tool, setTool, color, setColor, erase }: {
  tool: DocTool;
  setTool(tool: DocTool): void;
  color: PenColor;
  setColor(color: PenColor): void;
  erase?: boolean;
}) {
  const colorLabels = {
    ink: 'notes.block.color.ink', red: 'notes.block.color.red', blue: 'notes.block.color.blue', green: 'notes.block.color.green',
  } as const;
  const toolLabels = { hl: 'notes.viewer.hl', erase: 'notes.viewer.erase', view: 'notes.viewer.view' } as const;
  return <div className={styles.drawingTools}>
    {PEN_COLORS.map((item) => <button type="button" key={item} data-color={item} className={styles.swatch}
      aria-label={t(colorLabels[item])} aria-pressed={tool === 'pen' && color === item}
      onClick={() => { setColor(item); setTool('pen'); }} />)}
    {(['hl', ...(erase ? ['erase'] as const : []), 'view'] as const).map((mode) =>
      <button type="button" key={mode} className={styles.textBtn} aria-pressed={tool === mode}
        onClick={() => setTool(mode)}>{t(toolLabels[mode])}</button>)}
  </div>;
}

function DrawingBody({ block, readonly, onChange, onComposing, onContinue }: Omit<FieldProps, 'autoFocus'> & {
  block: Extract<BlockItemV1, { type: 'drawing' }>;
  onContinue(): void;
}) {
  const [tool, setTool] = useState<DocTool>(block.strokes.length ? 'view' : 'pen');
  const [color, setColor] = useState<PenColor>('ink');
  const [ratio, setRatio] = useState(100 / 520);
  const surface = useRef<HTMLDivElement>(null);
  const penDown = useRef(false);
  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setRatio(entry.contentRect.height / entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div>
    {!readonly && <DrawingTools tool={tool} setTool={setTool} color={color} setColor={setColor} erase />}
    <div className={styles.drawingSurface} ref={surface} data-drawing>
      <AnnotationLayer key={tool} id="" ratio={ratio} tool={readonly ? 'view' : tool} color={color} finger
        penDown={penDown} enabled={!readonly} data={{ v: 1, pins: [], strokes: block.strokes }} onGesture={onComposing}
        edit={(ops) => {
          onChange((current) => current.type === 'drawing' ? {
            ...current, strokes: applyAnnotationOps({ v: 1, pins: [], strokes: current.strokes }, ops).strokes,
          } : current);
          return true;
        }} />
    </div>
    {!readonly && <button type="button" className={styles.textBtn} onClick={() => { setTool('view'); onContinue(); }}>
      {t('notes.block.continueBelow')}</button>}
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

/** 이미지가 아닌 첨부: 이름을 누르면 같은 노트의 자료 보기로 열고, 거기서 미리보기·내려받기를 한다 */
function FileBody({ block, docId, files }: {
  block: Extract<BlockItemV1, { type: 'file' }>;
  docId: string;
  files: ReadonlyArray<NoteFileDto>;
}) {
  const file = files.find((item) => item.id === block.fileId && item.docId === docId);
  if (!file) return <div className={styles.imageState} role="alert">{block.name} · {t('notes.viewer.missing')}</div>;
  return <Link className={styles.fileLink} data-file-link={file.id}
    to={'/note.html?doc=' + encodeURIComponent(docId) + '&file=' + encodeURIComponent(file.id)}>
    <b>{file.fileName}</b>
    <span className={styles.meta}>{noteFileLabel(file.mime)} · {formatBytes(file.sizeBytes)}</span>
  </Link>;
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
  const [ratio, setRatio] = useState(1);
  const [tool, setTool] = useState<DocTool>('view');
  const [color, setColor] = useState<PenColor>('ink');
  const penDown = useRef(false);
  const [markup, setMarkup] = useState(false);
  const annotation = useDocAnnotations(uid, markup && state === 'ready' ? file.id : undefined, 1,
    () => setState('missing'));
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
      setRatio(canvas.height / canvas.width);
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
    <div className={styles.imageSurface}>
      <div className={styles.imageHost} ref={host} data-image-file={file.id} data-state={state} />
      {markup && state === 'ready' && <AnnotationLayer key={tool} id="" ratio={ratio} tool={readonly ? 'view' : tool}
        color={color} finger penDown={penDown} enabled={annotation.ready && !readonly} data={annotation.data} edit={annotation.edit} />}
    </div>
    {state === 'ready' && !readonly && <button type="button" className={styles.textBtn} aria-expanded={markup}
      onClick={() => { if (markup) { annotation.flushPage(); setTool('view'); } setMarkup(!markup); }}>
      {t('notes.block.photoMarkup')}</button>}
    {markup && state === 'ready' && <>
      <DrawingTools tool={tool} setTool={setTool} color={color} setColor={setColor} />
      <span role="status">{t(annotation.status === 'saving' ? 'notes.viewer.saving'
        : annotation.status === 'saved' ? 'notes.viewer.saved' : annotation.ready ? 'notes.viewer.view' : 'notes.viewer.loading')}</span>
      {(annotation.loadFailed || annotation.status === 'failed') && <div role="alert">
        {t('notes.viewer.writeFailed')} <button type="button" className={styles.textBtn} onClick={annotation.retry}>{t('notes.viewer.retry')}</button>
      </div>}
      {annotation.notice && <p role="status">{t(annotation.notice === 'limit' ? 'notes.viewer.limit' : 'notes.viewer.merged')}</p>}
    </>}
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
  const line = (block: BlockItemV1): React.ReactNode => {
    switch (block.type) {
      case 'paragraph': case 'heading': case 'callout': return block.format ? <InlineText text={block.text} /> : block.text;
      case 'toggle': return block.text + (block.detail ? ' — ' + block.detail : '');
      case 'check': return <>{block.checked ? '☑ ' : '☐ '}{block.format ? <InlineText text={block.text} /> : block.text}</>;
      case 'table': return block.rows.map((row) => row.join(' | ')).join(' / ');
      case 'timestamp': return `${block.source === 'tab' ? 'TAB' : 'YouTube'} · ${formatClock(block.sec)}${block.label ? ' · ' + block.label : ''}`;
      case 'chord': return block.label + ' · ' + notesToFrets(block.notes).map((v) => v || '×').join(' ');
      case 'image': return block.alt || block.fileId;
      case 'file': return block.name || block.fileId;
      case 'code': return block.text;
      case 'drawing': return t('notes.block.typeDrawing');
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
function ImagePicker({ uid, me, folders, doc, files, unused, initial, trigger, onClose, onPlace, onUploaded, onDelete }: {
  uid: string;
  me: MeProfile | null;
  folders: ReadonlyArray<NoteFolderDto>;
  doc: NoteDocDetailDto;
  files: ReadonlyArray<NoteFileDto>;
  unused: ReadonlyArray<NoteFileDto>;
  initial?: string;
  trigger: HTMLElement | null;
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
  const closePicker = () => {
    dialog.current?.close();
    onClose();
    if (trigger?.isConnected) trigger.focus();
  };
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
    onCancel={(event) => {
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      event.preventDefault();
      closePicker();
    }}>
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
          <button type="button" className={styles.textBtn} onClick={closePicker}>{t('notes.ws.cancel')}</button>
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
  markdown?: boolean;
  focusRequest?: { offset?: number };
  onEnter?(before: string, after: string): void;
  onBackspace?(): void;
  onSelection?(from: number, to: number): void;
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
  const composition = useRef(false);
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
      decorations: (state) => {
        if (!latest.current.markdown) return null;
        const decorations: Decoration[] = [];
        state.doc.forEach((node, offset) => {
          for (const match of inlineTokens(node.textContent)) {
            const start = offset + 1 + match.index;
            if (!match[1]) {
              decorations.push(Decoration.inline(start, start + 1, { class: styles.markdownDelimiter }));
              continue;
            }
            const end = start + match[0].length;
            const marker = match[1];
            decorations.push(Decoration.inline(start, start + marker.length, { class: styles.markdownDelimiter }));
            decorations.push(Decoration.inline(end - marker.length, end, { class: styles.markdownDelimiter }));
            decorations.push(Decoration.inline(start + marker.length, end - marker.length, {
              class: marker === '**' ? styles.bold : marker === '==' ? styles.highlight : styles.inlineCode,
            }));
          }
        });
        return DecorationSet.create(state.doc, decorations);
      },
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
          if (!composition.current) latest.current.onComposing(true);
          composition.current = true;
          return false;
        },
        compositionend: (view) => {
          window.setTimeout(() => {
            if (!view.isDestroyed) emit(view.state.doc);
            if (composition.current) latest.current.onComposing(false);
            composition.current = false;
          }, 0);
          return false;
        },
      },
      handleKeyDown: (view, event) => {
        if (event.isComposing || event.keyCode === 229 || composition.current || view.composing) return false;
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
        const { doc, selection } = view.state;
        if (event.key === 'Enter' && (latest.current.singleLine || (latest.current.onEnter && !event.shiftKey))) {
          event.preventDefault();
          latest.current.onEnter?.(doc.textBetween(0, selection.from, '\n', '\n'),
            doc.textBetween(selection.to, doc.content.size, '\n', '\n'));
          return true;
        }
        if (event.key === 'Backspace' && selection.empty && selection.from === 1 && latest.current.onBackspace) {
          event.preventDefault();
          latest.current.onBackspace();
          return true;
        }
        return false;
      },
    },
    onSelectionUpdate: ({ editor: current }) => {
      const { doc, selection } = current.state;
      const offset = (position: number) => doc.textBetween(0, position, '\n', '\n').length;
      latest.current.onSelection?.(offset(selection.from), offset(selection.to));
    },
    onUpdate: ({ editor: current }) => {
      if (current.view.composing) return; // 한글 조합 중에는 내보내지 않는다(조합 끝에 한 번)
      emit(current.state.doc);
    },
  }, []);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.updateState(editor.state);
  }, [editor, props.markdown]);
  useEffect(() => () => {
    if (composition.current) latest.current.onComposing(false);
    composition.current = false;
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
    const { doc } = view.state;
    let remaining = props.focusRequest?.offset;
    let position: number | undefined;
    doc.forEach((node, offset) => {
      if (remaining === undefined || position !== undefined) return;
      if (remaining <= node.textContent.length) position = offset + 1 + remaining;
      else remaining -= node.textContent.length + 1;
    });
    view.dispatch(view.state.tr.setSelection(position === undefined ? TextSelection.atEnd(doc) : TextSelection.create(doc, position)));
    view.focus();
  }, [editor, props.focusRequest]);
  return <EditorContent editor={editor} className={styles.textHost} />;
}
