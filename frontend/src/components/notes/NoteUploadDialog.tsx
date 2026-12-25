// NT-2a: 자료 올리기 대화상자. 명세/NT-2_구현명세.md §4.3(흐름·오류 문구) · §4.4(Drive 학습자료 폴더) · V7 A(올릴 때 저장 위치 선택)
// 노트 생성 → 파일마다 순서대로 RE:DO(multipart) 또는 Drive(올리기 → 등록). 첫 파일부터 실패하면 빈 노트를 지운다(보상)
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DialogCloseButton } from '../common/IconButton';
import { apiClient, type NoteDocDetailDto, type NoteFileDto, type NoteFolderDto } from '../../lib/apiClient';
import { auth, type ApiClientError, type MeProfile } from '../../lib/auth';
import { drive, DRIVE_NOTES_FOLDER_NAME } from '../../lib/drive';
import { matchesNotePreview, validateNoteUpload } from '../../lib/noteDocumentValidation';
import { NoteImageZipError, prepareNoteImageZip, type ZipSkip } from '../../lib/noteImageZip.mts';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { BODY_MAX_BYTES, encodeBody } from '../../lib/blockNoteBody.mts';
import { isTextNoteFile, textFileToBlocks, TextNoteImportError, type TextNoteError } from '../../lib/markdownToBlocks.mts';
import { ProDialog } from './NoteFolderNav';
import { SafeLink } from '../common/SafeLink';
import {
  checkUploadFiles,
  cleanNoteFileName,
  defaultNoteTitle,
  describeUploadError,
  FILE_ISSUE_KEY,
  formatBytes,
  NOTE_FILE_ACCEPT,
  NOTE_FILES_PER_DOC,
  NOTE_IMAGE_ACCEPT,
  NOTE_TITLE_MAX,
  noteFileMime,
  type FolderPick,
  type NoteStorage,
  type UploadErrorText,
} from '../../lib/noteWorkspace.mts';
import styles from './notes.module.css';
import { discardLinkedNote, isLinked, saveLinkedNote, type LinkedStep } from './linkedNote';
import { transferZipSelection, type ZipUploadControl, type ZipUploadRow } from './noteZipUpload';

export interface NoteUploadDialogProps {
  uid: string;
  me: MeProfile | null;
  folders: ReadonlyArray<NoteFolderDto>;
  /** 지금 선택한 노트북(전체면 기본 노트북) */
  folder: FolderPick;
  trigger: HTMLElement | null;
  initialFile?: File;
  /** DCR H03: 이 글을 본문으로 하는 block 노트 하나에 파일을 첨부하고 본문에 연결한다 */
  memo?: string;
  /** memo 저장이 끝났는지 알 수 없는 노트가 서버에 남았을 수 있다 */
  onUnconfirmed?(): void;
  targetDoc?: NoteDocDetailDto;
  /** NT-3: 블록 노트 이미지 첨부 — PNG·JPEG·WebP만 고르고 PDF는 미리 막는다(기본 false = 기존 그대로) */
  imageOnly?: boolean;
  onClose(): void;
  onImportCheck?(): void | Promise<void>;
  /** 노트에 파일이 1개 이상 올라갔다(부분 성공 포함) */
  onUploaded(doc: NoteDocDetailDto): void;
}

/**
 * Drive 학습자료 폴더 id(명세/NT-2 §4.4). 서버에 저장하지 않고 이 기기 localStorage에 계정별로 기억한다.
 * 없거나 휴지통이면 ensureFolder가 다시 찾거나 만든다(drive.ts는 localStorage를 쓰지 않는다 — R0-T8)
 */
async function notesFolder(uid: string, live: () => boolean, signal?: AbortSignal): Promise<string> {
  let remembered = '';
  try {
    remembered = localStorage.getItem('ulp:drive-notes-folder:' + uid) || '';
  } catch {
    /* 저장소 불가 */
  }
  const id = await drive.ensureFolder(remembered || null, DRIVE_NOTES_FOLDER_NAME, live, signal);
  if (!live()) throw new DOMException('Obsolete note upload', 'AbortError');
  try {
    localStorage.setItem('ulp:drive-notes-folder:' + uid, id);
  } catch {
    /* 저장소 불가 */
  }
  return id;
}

interface RunState {
  i: number;
  n: number;
  name: string;
}

interface ZipSelection {
  name: string;
  files: File[];
  skipped: Record<ZipSkip, number>;
}

const ZIP_PROBLEM_KEY = {
  archive: 'notes.zip.problem.archive',
  structure: 'notes.zip.problem.structure',
  unsupported: 'notes.zip.problem.unsupported',
  damaged: 'notes.zip.problem.damaged',
  output: 'notes.zip.problem.output',
} as const;

const ZIP_SKIP_KEY = {
  type: 'notes.zip.skip.type',
  hidden: 'notes.zip.skip.hidden',
  path: 'notes.zip.skip.path',
  empty: 'notes.zip.skip.empty',
  size: 'notes.zip.skip.size',
  signature: 'notes.zip.skip.signature',
} as const;

const ZIP_ROW_KEY = {
  added: 'notes.zip.row.added',
  waiting: 'notes.zip.row.waiting',
  replace: 'notes.zip.row.replace',
  unknown: 'notes.zip.row.unknown',
} as const;

const IMPORT_ERROR: Record<TextNoteError, I18nKey> = {
  sourceLimit: 'notes.import.sourceLimit',
  bodyLimit: 'notes.import.bodyLimit',
  structureLimit: 'notes.import.structureLimit',
  invalidText: 'notes.import.invalidText',
};

export function NoteUploadDialog(props: NoteUploadDialogProps): React.ReactElement {
  return <UploadDialog key={JSON.stringify([props.uid, props.targetDoc?.id, props.imageOnly])} {...props} />;
}

function UploadDialog({ initialFile, memo, onUnconfirmed, uid, me, folders, folder, trigger, targetDoc, imageOnly = false, onClose, onUploaded, onImportCheck }: NoteUploadDialogProps): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState(() => Array.from(memo?.trim() ?? '').slice(0, NOTE_TITLE_MAX).join(''));
  const [titleTouched, setTitleTouched] = useState(memo !== undefined);
  const [pending, setPending] = useState<LinkedStep | null>(null);
  const [closing, setClosing] = useState(false);
  const saved = useRef(false);
  const [folderId, setFolderId] = useState<string>(folder === 'all' ? 'none' : folder);
  const limits = me?.limits;
  const driveAllowed = Boolean(limits?.drive);
  const driveConnected = me?.storageProvider === 'drive';
  const driveUsable = driveAllowed && driveConnected;
  const [storage, setStorage] = useState<NoteStorage>(driveUsable ? 'drive' : 'supabase');
  const initialStorage = useRef(storage);
  const initialFolder = useRef(folderId);
  const [over, setOver] = useState(false);
  const [run, setRun] = useState<RunState | null>(null);
  const [error, setError] = useState<UploadErrorText | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [invalid, setInvalid] = useState<Set<File>>(() => new Set());
  const [partial, setPartial] = useState<{ n: number; m: number; failed: string[] } | null>(null);
  const inspection = useRef<AbortController | null>(null);
  const zipRun = useRef<ZipUploadControl | null>(null);
  const refresh = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [zip, setZip] = useState<ZipSelection | null>(null);
  const [zipError, setZipError] = useState('');
  const [result, setResult] = useState<ZipUploadRow[] | null>(null);
  const [retryBlocked, setRetryBlocked] = useState(false);
  const [importPhase, setImportPhase] = useState<'reading' | 'creating' | null>(null);
  // UR-3: .md·.txt 하나를 고르면 "노트로 변환 / 파일 그대로"를 먼저 묻는다
  const [textPick, setTextPick] = useState<File | null>(null);
  const importRequest = useRef<{ controller: AbortController; sent: boolean } | null>(null);
  const [importUncertain, setImportUncertain] = useState(false);
  const [folderMissing, setFolderMissing] = useState(false);
  const [showPro, setShowPro] = useState(false);
  // 부분 성공 뒤 남은 파일을 다시 올리면 같은 노트에 붙인다
  const docRef = useRef<NoteDocDetailDto | null>(targetDoc ?? null);

  const fileLimit = typeof limits?.fileBytes === 'number' ? limits.fileBytes : null;
  const usedBytes = typeof me?.usage?.fileBytes === 'number' ? me.usage.fileBytes : 0;
  const remaining = fileLimit === null ? null : Math.max(0, fileLimit - usedBytes);
  const checkOptions = { imageOnly };
  const check = checkUploadFiles(files, storage, remaining, checkOptions);
  const redoBlocked = check.needsDrive;
  const effectiveStorage: NoteStorage = redoBlocked && driveUsable ? 'drive' : storage;
  const effectiveCheck = effectiveStorage === storage ? check : checkUploadFiles(files, effectiveStorage, remaining, checkOptions);
  const canImport = !targetDoc && !imageOnly && Boolean(onImportCheck);
  const filesLocked = canImport && me?.limits?.noteFiles !== true;
  const busy = run !== null || closing || checking || importPhase !== null;
  const zipFiles = zip?.files ?? [];
  const registered = targetDoc?.fileCount ?? docRef.current?.fileCount ?? 0;
  const freeSlots = Math.max(0, NOTE_FILES_PER_DOC - registered - (result ? result.filter((row) => row.state === 'waiting').length : files.length));
  const tooMany = effectiveCheck.tooMany || files.length + registered > NOTE_FILES_PER_DOC;
  const canSubmit = effectiveCheck.ok && !tooMany && !busy && !uncertain && !retryBlocked && (!zip || zip.files.length > 0) && Boolean(docRef.current || title.trim()) &&
    !(redoBlocked && effectiveStorage === 'supabase');
  const canContinue = (pending === 'check' || pending === 'link') && !busy && !retryBlocked;
  const hasRetry = canContinue || files.length > 0 && !uncertain && !retryBlocked;

  useEffect(() => {
    if (result && !busy && !dialog.current?.contains(document.activeElement)) {
      dialog.current?.querySelector<HTMLButtonElement>('#noteUploadCancel')?.focus();
    }
  }, [result, busy]);

  useEffect(() => {
    const el = dialog.current;
    const generation = auth.getSessionGeneration();
    if (el && !el.open && typeof el.showModal === 'function') {
      el.showModal();
      el.querySelector<HTMLButtonElement>('#noteUploadCancel')?.focus();
    }
    const onPickerCancel = (event: Event) => {
      if (event.target === inputRef.current) el?.querySelector<HTMLButtonElement>('#noteUploadPick')?.focus();
    };
    el?.addEventListener('cancel', onPickerCancel);
    return () => {
      el?.removeEventListener('cancel', onPickerCancel);
      el?.close();
      request.current?.abort();
      if (generation === auth.getSessionGeneration() && trigger && trigger.isConnected) trigger.focus();
    };
  }, [trigger]);

  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
  useLayoutEffect(() => {
    const generation = auth.getSessionGeneration();
    const dispose = () => {
      inspection.current?.abort();
      request.current?.abort();
      refresh.current?.abort();
      importRequest.current?.controller.abort();
      const transfer = zipRun.current;
      if (transfer) {
        clearTimeout(transfer.timer);
        transfer.controller.abort();
        zipRun.current = null;
      }
    };
    const unsubscribe = auth.onChange(() => {
      if (auth.getUser()?.id === uid && auth.getSessionGeneration() === generation) return;
      dispose();
      closeRef.current();
    });
    return () => {
      unsubscribe();
      dispose();
    };
  }, [uid]);

  useLayoutEffect(() => {
    if (targetDoc) docRef.current = targetDoc;
  }, [targetDoc]);

  const importText = async (file: File) => {
    const ctl = new AbortController();
    const operation = { controller: ctl, sent: false };
    importRequest.current = operation;
    const live = current(ctl, auth.getSessionGeneration());
    const into = folderId === 'none' ? null : folderId;
    setError(null);
    setImportPhase('reading');
    try {
      if (file.size > BODY_MAX_BYTES) throw new TextNoteImportError('sourceLimit');
      let bytes: ArrayBuffer;
      try { bytes = await file.arrayBuffer(); } catch { throw new TextNoteImportError('invalidText'); }
      if (!live()) return;
      const body = textFileToBlocks(bytes, file.name);
      const title = file.name.slice(0, file.name.lastIndexOf('.')).trim().slice(0, NOTE_TITLE_MAX)
        .replace(/[\uD800-\uDBFF]$/, '').trimEnd() || t('notes.import.title');
      operation.sent = true;
      setImportPhase('creating');
      const doc = await apiClient.noteWorkspace.createNoteDoc({ kind: 'block', title, folderId: into, body: { ...body } }, ctl.signal);
      if (!live()) return;
      if (doc.kind !== 'block' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(doc.id) ||
          doc.fileCount !== 0 || !Array.isArray(doc.files) || doc.files.length !== 0) throw new Error('Incomplete note response');
      onUploaded(doc);
      onClose();
    } catch (error) {
      if (!live()) return;
      const show = (message: string) => setError({ text: message, upgrade: false, suggestDrive: false });
      const e = error as ApiClientError;
      if (error instanceof TextNoteImportError) show(t(IMPORT_ERROR[error.reason]));
      else if (e.status === 413) show(t('notes.import.bodyLimit'));
      else if (e.status === 404) {
        show(t('notes.import.folderMissing'));
        if (into !== null) setFolderMissing(true);
        void onImportCheck?.();
      } else if (e.status && e.status >= 400 && e.status < 500) {
        if (e.status === 400) show(t('notes.import.invalidText'));
        else if (e.status === 403 && e.code !== 'NOTE_DOC_LIMIT_EXCEEDED' && e.code !== 'TIER_UPGRADE_REQUIRED') show(t('notes.import.denied'));
        else setError(describeUploadError(e));
      } else if (operation.sent) {
        setImportUncertain(true);
        show(t('notes.import.uncertain'));
      }
    } finally {
      if (importRequest.current === operation) {
        importRequest.current = null;
        if (live()) setImportPhase(null);
      }
    }
  };

  const addFiles = async (list: FileList | File[] | null, asFile = false) => {
    if (!list || request.current || importRequest.current || inspection.current || zipRun.current || result || uncertain || importUncertain || folderMissing) return;
    const selected = Array.from(list);
    if (!selected.length) return;
    setTextPick(null);
    if (!asFile && canImport && selected.some((file) => isTextNoteFile(file.name))) {
      if (selected.length === 1 && !files.length && !zip && !docRef.current) {
        setError(null);
        setTextPick(selected[0]);
      } else setError({ text: t('notes.import.chooseOne'), upgrade: false, suggestDrive: false });
      return;
    }
    if (filesLocked) {
      setShowPro(true);
      return;
    }
    const archive = imageOnly ? undefined : selected.find((file) => /\.zip$/i.test(file.name));
    setZipError('');
    if (archive) {
      if (zip || selected.length !== 1 || freeSlots === 0) {
        setZipError(t(zip ? 'notes.zip.oneBatch' : selected.length !== 1 ? 'notes.zip.selection' : 'notes.upload.err.count'));
        return;
      }
      const ctl = new AbortController();
      const live = current(ctl, auth.getSessionGeneration());
      inspection.current = ctl;
      setChecking(true);
      try {
        const prepared = await prepareNoteImageZip(archive, matchesNotePreview, ctl.signal);
        if (!live() || inspection.current !== ctl) return;
        const available = Math.max(0, NOTE_FILES_PER_DOC - (docRef.current?.fileCount ?? 0) - files.length);
        if (!prepared.files.length || prepared.files.length > available) {
          setZip({ name: archive.name, files: [], skipped: prepared.skipped });
          setZipError(prepared.files.length
            ? t('notes.zip.capacity', { count: prepared.files.length, available })
            : t('notes.zip.empty'));
          return;
        }
        setZip({ name: archive.name, ...prepared });
        setFiles([...files, ...prepared.files]);
        setError(null);
        setPartial(null);
        if (!titleTouched && !docRef.current) setTitle(defaultNoteTitle(prepared.files[0].name));
      } catch (failure) {
        if (live() && inspection.current === ctl) {
          setZipError(t(ZIP_PROBLEM_KEY[failure instanceof NoteImageZipError ? failure.reason : 'damaged']));
        }
      } finally {
        if (inspection.current === ctl) {
          inspection.current = null;
          if (live()) setChecking(false);
        }
      }
      return;
    }
    const next = [...files, ...selected];
    setFiles(next);
    setError(null);
    setPartial(null);
    if (!zip?.files.length && !titleTouched && !docRef.current && next[0]) setTitle(defaultNoteTitle(next[0].name));
  };

  // Reuse picker validation, including ZIP inspection and plan limits.
  useEffect(() => {
    if (initialFile) void addFiles([initialFile]);
  }, [initialFile]);

  const current = (ctl: AbortController, generation: number) => () =>
    !ctl.signal.aborted && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;

  /** memo 저장을 그만둔다. 본문만 남은 노트를 지우고, 지웠는지 모르면 화면에 알린다. 글과 파일은 HOME이 그대로 갖고 있다 */
  const closeLinked = async () => {
    const doc = docRef.current;
    if (saved.current || (!doc && pending !== 'created')) return onClose();
    if (!doc) {
      onUnconfirmed?.();
      return onClose();
    }
    const generation = auth.getSessionGeneration();
    const live = () => auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
    setClosing(true);
    const fresh = pending === 'link' ? await apiClient.noteWorkspace.getNoteDoc(doc.id).catch(() => null) : null;
    if (!live()) return;
    if (fresh && isLinked(fresh)) onUploaded(fresh);
    else if (!await discardLinkedNote(doc.id) && live()) onUnconfirmed?.();
    if (live()) onClose();
  };

  const stopOrClose = () => {
    if (closing) return;
    if (importRequest.current) {
      if (importRequest.current.sent) return;
      importRequest.current.controller.abort();
      importRequest.current = null;
      setImportPhase(null);
      onClose();
      return;
    }
    if (inspection.current) {
      inspection.current.abort();
      inspection.current = null;
      setChecking(false);
      requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>('#noteUploadPick')?.focus());
      return;
    }
    const transfer = zipRun.current;
    if (transfer) {
      if (!transfer.stopped) {
        transfer.stopped = true;
        setStopping(true);
        transfer.timer = setTimeout(() => transfer.controller.abort(), 30_000);
      }
      return;
    }
    const changed = files.length > 0 || (titleTouched && title !== '') ||
      folderId !== initialFolder.current || storage !== initialStorage.current;
    if (!run && !result && changed && !window.confirm(t('notes.ws.discard'))) return;
    if (memo !== undefined) void closeLinked();
    else onClose();
  };

  const submitLinked = async (text: string) => {
    const body = encodeBody([{ type: 'paragraph', text }]);
    // 첨부 블록이 붙을 자리까지 미리 잰다. 만든 뒤에 크기 때문에 연결하지 못하는 일을 막는다
    if (new TextEncoder().encode(JSON.stringify(body)).byteLength + 2048 * files.length > BODY_MAX_BYTES) {
      setError({ text: t('notes.import.bodyLimit'), upgrade: false, suggestDrive: false });
      return;
    }
    const control: ZipUploadControl = { controller: new AbortController(), stopped: false };
    const generation = auth.getSessionGeneration();
    const live = () => zipRun.current === control && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
    zipRun.current = control;
    setStopping(false);
    setError(null);
    setZipError('');
    setRun({ i: 0, n: files.length, name: files[0]?.name ?? '' });
    const transfer = await saveLinkedNote({
      files, all: result?.filter((row) => row.state !== 'replace').map((row) => row.file) ?? files,
      doc: docRef.current, pending, storage: effectiveStorage, control, live,
      create: (signal) => apiClient.noteWorkspace.createNoteDoc({
        kind: 'block', title: title.trim().slice(0, NOTE_TITLE_MAX), folderId: folderId === 'none' ? null : folderId, body: { ...body },
      }, signal),
      driveFolder: (valid, signal) => notesFolder(uid, valid, signal),
      progress: (i, n, name) => setRun({ i, n, name }),
      describe: describeUploadError,
    });
    clearTimeout(control.timer);
    if (!live()) return;
    zipRun.current = null;
    setRun(null);
    setStopping(false);
    docRef.current = transfer.doc;
    const updates = new Map(transfer.rows.map((row) => [row.file, row]));
    const rows: ZipUploadRow[] = (result ?? transfer.rows).map((row) => updates.get(row.file) ?? row).map((row) =>
      row.state === 'replace' ? row
        : transfer.restart && !updates.has(row.file) || transfer.restart && !transfer.doc ? { ...row, state: 'waiting' }
          : updates.has(row.file) || transfer.pending === 'check' ? row : { ...row, state: 'added', error: undefined });
    const failed = rows.filter((row) => row.state !== 'added');
    if (transfer.linked && transfer.doc) {
      saved.current = true;
      onUploaded(transfer.doc);
      if (!failed.length) {
        onClose();
        return;
      }
    }
    setPending(transfer.pending);
    setUncertain(transfer.pending === 'created');
    setRetryBlocked(transfer.retryBlocked);
    // 결과를 모르는 파일은 다시 확인할 때 맨 앞에 둔다
    setFiles(failed.filter((row) => row.state !== 'replace').map((row) => row.file));
    setError(transfer.error && !transfer.pending ? transfer.error : transfer.pending
      ? { text: t(transfer.pending === 'created' ? 'home.dcr.check' : 'notes.upload.err.linkPending'), upgrade: false, suggestDrive: false } : null);
    setResult(rows);
  };

  const submitZip = async () => {
    const control: ZipUploadControl = { controller: new AbortController(), stopped: false };
    const generation = auth.getSessionGeneration();
    const sameSession = () => auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
    const live = () => zipRun.current === control && sameSession();
    refresh.current?.abort();
    zipRun.current = control;
    setStopping(false);
    setError(null);
    setZipError('');
    setRun({ i: 0, n: files.length, name: files[0].name });
    const transfer = await transferZipSelection({
      files, doc: docRef.current, storage: effectiveStorage, control, live,
      create: (signal) => apiClient.noteWorkspace.createNoteDoc({
        kind: 'document', title: title.trim().slice(0, NOTE_TITLE_MAX), folderId: folderId === 'none' ? null : folderId,
      }, signal),
      driveFolder: (valid, signal) => notesFolder(uid, valid, signal),
      progress: (i, n, name) => setRun({ i, n, name }),
    });
    clearTimeout(control.timer);
    if (!live()) return;
    zipRun.current = null;
    setRun(null);
    setStopping(false);
    setUncertain(transfer.uncertain);
    setRetryBlocked(transfer.retryBlocked);
    setError(transfer.error);
    setFiles(transfer.rows.filter((row) => row.state === 'waiting').map((row) => row.file));
    setResult((previous) => {
      if (!previous) return transfer.rows;
      const updates = new Map(transfer.rows.map((row) => [row.file, row]));
      return previous.map((row) => updates.get(row.file) ?? row);
    });
    if (transfer.doc) {
      const { doc, added } = transfer;
      const confirmed = {
        ...doc,
        files: [...doc.files, ...added],
        fileCount: doc.fileCount + added.length,
        firstFile: doc.firstFile ?? (added[0] ? { id: added[0].id, mime: added[0].mime } : null),
      };
      docRef.current = confirmed;
      onUploaded(confirmed);
      // Refresh authoritative counts and any registration whose response was lost.
      const ctl = new AbortController();
      refresh.current = ctl;
      const refreshLive = () => !ctl.signal.aborted && refresh.current === ctl && sameSession();
      void apiClient.noteWorkspace.getNoteDoc(doc.id, ctl.signal).then((fresh) => {
        if (!refreshLive()) return;
        if (!fresh) throw new Error(t('notes.zip.refresh'));
        docRef.current = fresh;
        onUploaded(fresh);
      }).catch(() => {
        if (refreshLive()) setError((previous) => previous ?? { text: t('notes.zip.refresh'), upgrade: false, suggestDrive: false });
      });
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (memo !== undefined) {
      if ((canSubmit || canContinue) && !zipRun.current && !inspection.current) await submitLinked(memo);
      return;
    }
    if (!canSubmit || request.current || inspection.current || zipRun.current ||
        files.length + (docRef.current?.fileCount ?? 0) > NOTE_FILES_PER_DOC) return;
    if (zip) {
      await submitZip();
      return;
    }
    const ctl = new AbortController();
    const generation = auth.getSessionGeneration();
    const live = current(ctl, generation);
    const sameAccount = () => auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
    request.current = ctl;
    setError(null);
    setPartial(null);
    setInvalid(new Set());
    const queue = [...files];
    const into = effectiveStorage;
    let doc = docRef.current;
    let createdNow = false;
    let registrationUncertain = false;
    const uploaded: NoteFileDto[] = [];
    const failed: File[] = [];
    let firstError: UploadErrorText | null = null;
    try {
      setRun({ i: 0, n: queue.length, name: queue[0]?.name ?? '' });
      if (into === 'drive') {
        await drive.requestToken();
        if (!live()) return;
      }
      if (!doc) {
        doc = await apiClient.noteWorkspace.createNoteDoc(
          { kind: 'document', title: title.trim().slice(0, NOTE_TITLE_MAX), folderId: folderId === 'none' ? null : folderId },
          ctl.signal,
        );
        if (!live()) {
          if (sameAccount()) void apiClient.noteWorkspace.deleteNoteDoc(doc.id).catch(() => {});
          return;
        }
        createdNow = true;
      }
      let driveFolder: string | null = null;
      for (let i = 0; i < queue.length; i++) {
        const file = queue[i];
        if (!live()) break;
        setRun({ i: i + 1, n: queue.length, name: file.name });
        const mime = noteFileMime(file.name);
        try {
          if (!mime) throw { code: 'INVALID_NOTE_FILE', status: 400 };
          if (into === 'supabase') {
            registrationUncertain = true;
            uploaded.push(await apiClient.noteWorkspace.uploadNoteFile(doc.id, file, ctl.signal));
            registrationUncertain = false;
          } else {
            if (!await validateNoteUpload(file, ctl.signal)) throw { code: 'INVALID_NOTE_FILE', status: 400 };
            if (!live()) break;
            driveFolder ??= await notesFolder(uid, live);
            if (!live()) break;
            const name = cleanNoteFileName(file.name);
            const driveId = await drive.uploadBlob(file, name, mime, driveFolder, live);
            if (!live()) {
              if (sameAccount()) void drive.deleteFile(driveId, sameAccount);
              break;
            }
            registrationUncertain = true;
            try {
              uploaded.push(await apiClient.noteWorkspace.registerDriveNoteFile(
                doc.id, { storageKey: driveId, fileName: name, mime, sizeBytes: file.size }, ctl.signal,
              ));
              registrationUncertain = false;
            } catch (err) {
              const error = err as ApiClientError;
              const rejected = [400, 401, 403, 404, 413].includes(error?.status ?? 0) ||
                (error?.status === 503 && ['DB_UNAVAILABLE', 'AUTH_UNAVAILABLE'].includes(error.code ?? ''));
              if (rejected && error?.data && error.code) {
                registrationUncertain = false;
                if (sameAccount()) void drive.deleteFile(driveId, sameAccount);
              }
              throw err;
            }
          }
        } catch (err) {
          const e = err as ApiClientError;
          if (into === 'supabase' && e?.data && ((typeof e.status === 'number' && e.status >= 400 && e.status < 500) ||
              ['STORAGE_ERROR', 'STORAGE_UNAVAILABLE', 'DB_UNAVAILABLE'].includes(e.code ?? ''))) {
            registrationUncertain = false;
          }
          if (!live()) break;
          failed.push(file);
          if (e?.code === 'INVALID_NOTE_FILE') setInvalid((previous) => new Set(previous).add(file));
          firstError ??= e && e.status ? describeUploadError(e, file.size) : into === 'drive' && !e?.code
            ? { text: t('notes.upload.err.drive'), upgrade: false, suggestDrive: false }
            : describeUploadError(e, file.size);
          if (registrationUncertain) {
            setUncertain(true);
            firstError = { text: t('notes.upload.err.unconfirmed'), upgrade: false, suggestDrive: false };
            failed.push(...queue.slice(i + 1));
            break;
          }
          // 한도·형식·업그레이드 오류는 다음 파일도 같은 이유로 실패한다 — 남은 파일은 시도하지 않고 실패로 둔다
          const code = e?.code || '';
          if (['TIER_UPGRADE_REQUIRED', 'NOTE_FILE_COUNT_EXCEEDED', 'FILE_QUOTA_EXCEEDED', 'STORAGE_UNAVAILABLE'].includes(code)) {
            failed.push(...queue.slice(i + 1));
            break;
          }
        }
      }
      if (!live()) {
        if (createdNow && uploaded.length === 0 && !registrationUncertain && sameAccount()) void apiClient.noteWorkspace.deleteNoteDoc(doc.id).catch(() => {});
        return;
      }
      if (uploaded.length === 0) {
        if (registrationUncertain) docRef.current = doc;
        if (createdNow && !registrationUncertain) {
          await apiClient.noteWorkspace.deleteNoteDoc(doc.id).catch(() => {}); // 보상: 파일 없는 빈 노트를 남기지 않는다
          docRef.current = null;
        }
        if (live()) setError(firstError ?? { text: t('notes.upload.err.storage'), upgrade: false, suggestDrive: false });
        return;
      }
      const fresh = (await apiClient.noteWorkspace.getNoteDoc(doc.id, ctl.signal).catch(() => null)) ??
        {
          ...doc,
          files: [...doc.files, ...uploaded],
          fileCount: doc.fileCount + uploaded.length,
          firstFile: doc.firstFile ?? { id: uploaded[0].id, mime: uploaded[0].mime },
        };
      if (!live()) return;
      onUploaded(fresh);
      if (failed.length === 0) {
        onClose();
        return;
      }
      docRef.current = fresh;
      setFiles(failed);
      setPartial({ n: queue.length, m: uploaded.length, failed: failed.map((f) => f.name) });
      setError(firstError);
    } catch (err) {
      if (createdNow && doc && uploaded.length === 0 && !registrationUncertain && sameAccount()) {
        await apiClient.noteWorkspace.deleteNoteDoc(doc.id).catch(() => {});
        docRef.current = null;
      }
      if (!live()) return;
      const e = err as ApiClientError;
      setError(e && (e.status || e.code) ? describeUploadError(e) : into === 'drive'
        ? { text: t('notes.upload.err.drive'), upgrade: false, suggestDrive: false }
        : describeUploadError(e));
    } finally {
      if (request.current === ctl) request.current = null;
      if (!ctl.signal.aborted) setRun(null);
    }
  };

  const renderFile = (file: File, i: number) => {
    const issue = effectiveCheck.issues[i];
    const fromZip = zipFiles.includes(file);
    return (
      <li key={i} data-file-issue={issue || undefined}>
        <span>{file.name}{!fromZip && ` · ${formatBytes(file.size)}`}</span>
        {fromZip && <span className={styles.meta}>{formatBytes(file.size)}</span>}
        {invalid.has(file) && <span className={styles.error} role="alert">{t('notes.upload.err.invalid')}</span>}
        {issue && <span className={styles.error}>{t(imageOnly && issue === 'type' ? 'notes.block.imageFileErrType' : FILE_ISSUE_KEY[issue])}</span>}
        {!fromZip && <button type="button" className={styles.textBtn} disabled={busy}
          onClick={() => setFiles((list) => list.filter((_, at) => at !== i))}>{t('notes.upload.remove')}</button>}
      </li>
    );
  };
  const removeZip = () => {
    const ordinary = files.filter((file) => !zipFiles.includes(file));
    setFiles(ordinary);
    setZip(null);
    setZipError('');
    if (!titleTouched && !docRef.current) setTitle(ordinary[0] ? defaultNoteTitle(ordinary[0].name) : '');
  };
  const skipped = zip ? (Object.keys(zip.skipped) as ZipSkip[])
    .filter((reason) => zip.skipped[reason] > 0)
    .map((reason) => [reason, zip.skipped[reason]] as const) : [];
  const skipCount = skipped.reduce((total, [, count]) => total + count, 0);
  const pickingLocked = busy || Boolean(result) || uncertain || importUncertain || folderMissing;
  const zipIndex = zip ? files.indexOf(zip.files[0]) : -1;
  const ordinaryBefore = zipIndex < 0 ? files : files.slice(0, zipIndex);
  const ordinaryAfter = zipIndex < 0 ? [] : files.slice(zipIndex + zipFiles.length);
  const redoHint = fileLimit !== null
    ? t('notes.upload.storageRedoLeft', { left: formatBytes(remaining), limit: formatBytes(fileLimit) })
    : t('notes.upload.storageRedoHint');

  return (<>
    <dialog ref={dialog} className={`${styles.dialog} ${styles.sheet}`} id="noteUploadDialog" aria-labelledby="noteUploadTitle" onCancel={(event) => {
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      event.preventDefault();
      stopOrClose();
    }}>
      <form className={styles.dialogForm} onSubmit={(e) => void submit(e)}>
        <div className={styles.dialogHead}>
          <h2 id="noteUploadTitle">{t(targetDoc ? 'notes.viewer.addFile' : 'notes.upload.title')}</h2>
          {!busy && <DialogCloseButton size={40} id="noteUploadCancel" label={t('notes.ws.close')} onClick={stopOrClose} />}
        </div>
        {canImport && <p>{t('notes.import.hint')}</p>}
        {memo !== undefined && <p id="noteUploadMemo">{t('home.dcr.together')}</p>}
        {importPhase && <p role="status">{t(importPhase === 'reading' ? 'notes.import.reading' : 'notes.import.creating')}</p>}
        {textPick && !importPhase && (
          <div className={styles.textChoice} id="noteTextChoice" role="group" aria-labelledby="noteTextChoiceTitle">
            <p id="noteTextChoiceTitle"><b>{textPick.name}</b> · {t('notes.import.chooseHow')}</p>
            <div className={styles.textChoiceActs}>
              <button type="button" className={styles.textChoicePrimary} id="noteTextAsNote" data-primary-cta="true"
                onClick={() => { const file = textPick; setTextPick(null); void importText(file); }}>{t('notes.import.asNote')}</button>
              <button type="button" className="ghostBtn" id="noteTextAsFile"
                onClick={() => { const file = textPick; setTextPick(null); void addFiles([file], true); }}>{t('notes.import.asFile')}</button>
            </div>
            <p className={styles.textChoiceHint}>{t('notes.import.asNoteHint')}</p>
          </div>
        )}
        {!result && <div
          className={zip?.files.length ? styles.compactDrop : styles.drop}
          data-over={over}
          onDragOver={(e) => { e.preventDefault(); setOver(!pickingLocked); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles(e.dataTransfer.files); }}
        >
          {!zip?.files.length && <>
            <b>{t('notes.upload.drop')}</b>
          </>}
          <input ref={inputRef} id="noteUploadInput" type="file" accept={imageOnly ? NOTE_IMAGE_ACCEPT : NOTE_FILE_ACCEPT + ',.zip'} multiple hidden disabled={pickingLocked}
            onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
          <button type="button" className="ghostBtn" id="noteUploadPick" disabled={pickingLocked} onClick={() => inputRef.current?.click()}>
            {t(imageOnly ? 'notes.upload.pick' : 'notes.zip.pick')}
          </button>
        </div>}
        {!result && <details className={styles.formatDetails}>
          <summary>{t('notes.upload.formatDetails')}</summary>
          {imageOnly ? <p>{t('notes.block.imageFormats')}</p> : <>
          <dl>
            <dt>{t('notes.upload.previewFormats')}</dt>
            <dd>PDF, PNG, JPG, JPEG, WebP, GIF, MD, TXT, CSV</dd>
            <dt>{t('notes.upload.downloadFormats')}</dt>
            <dd>HWP, HWPX, DOC, DOCX, XLS, XLSX, PPT, PPTX, ODT, ODS, ODP, RTF</dd>
          </dl>
          <p>{t('notes.upload.formatLimits')}</p>
          <p>{t('notes.zip.limits')} · {t('notes.zip.free', { count: freeSlots })}</p>
          <p>{t('notes.zip.selectionHint')}</p>
          </>}
        </details>}
        {checking && <p id="noteZipChecking" role="status">{t('notes.zip.checking')}</p>}
        {zipError && <p className={styles.error} id="noteZipError" role="alert">{zipError}</p>}
        {!result && ordinaryBefore.length > 0 && (
          <ul className={styles.fileList} id="noteUploadFiles">{ordinaryBefore.map(renderFile)}</ul>
        )}
        {zip && <div className={styles.zipSummary} id="noteZipSummary">
          <p role="status">
            <b>{zip.name}</b>
            {result ? t('notes.zip.result', {
              added: result.filter((row) => row.state === 'added').length,
              waiting: result.filter((row) => row.state === 'waiting').length,
              failed: result.filter((row) => row.state === 'replace' || row.state === 'unknown').length,
              skipped: skipCount,
            }) : t('notes.zip.ready', { count: zip.files.length, skipped: skipCount })}
          </p>
          {skipped.length > 0 && <p className={styles.meta}>
            {skipped.map(([reason, count]) => t(ZIP_SKIP_KEY[reason], { count })).join(' · ')}
          </p>}
          {!result && zipIndex >= 0 && <ul className={`${styles.fileList} ${styles.zipFiles}`} id="noteZipReady">
            {zip.files.map((file, i) => renderFile(file, zipIndex + i))}
          </ul>}
          {!result && <button type="button" className={styles.textBtn} disabled={busy} onClick={removeZip}>{t('notes.zip.remove')}</button>}
        </div>}
        {!result && ordinaryAfter.length > 0 && (
          <ul className={styles.fileList}>
            {ordinaryAfter.map((file, i) => renderFile(file, zipIndex + zipFiles.length + i))}
          </ul>
        )}
        {result && <ul className={`${styles.fileList} ${styles.zipFiles}`} id="noteZipResult">
          {result.map((row, i) => {
            const issue = effectiveCheck.issues[files.indexOf(row.file)];
            return (
              <li key={i} data-zip-state={row.state}>
                <span>{row.file.name}</span>
                <span>{t(ZIP_ROW_KEY[row.state])}{row.error ? ` · ${row.error}` : ''}</span>
                {row.state === 'waiting' && issue && <span className={styles.error}>{t(FILE_ISSUE_KEY[issue])}</span>}
              </li>
            );
          })}
        </ul>}
        {tooMany && <p className={styles.error} id="noteUploadTooMany">{t('notes.upload.err.count')}</p>}
        {!targetDoc && (!result || (hasRetry && !docRef.current)) && <>
          {!filesLocked && <label>
            {t('notes.upload.labTitle')}
            <input type="text" id="noteUploadDocTitle" value={title} maxLength={NOTE_TITLE_MAX} disabled={busy || Boolean(docRef.current)}
              onChange={(e) => { setTitle(e.target.value); setTitleTouched(true); }} />
          </label>}
          <label>
            {t('notes.upload.labFolder')}
            <select id="noteUploadFolder" value={folderMissing ? '' : folderId} disabled={busy || Boolean(docRef.current)}
              onChange={(e) => { setFolderId(e.target.value); setFolderMissing(false); }}>
              {folderMissing && <option value="" disabled>{t('notes.upload.labFolder')}</option>}
              <option value="none">{t('notes.ws.defaultFolder')}</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
        </>}
        {!filesLocked && (!result || hasRetry) && <fieldset id="noteUploadStorage">
          <legend>{t('notes.upload.storage')}</legend>
          <label className={styles.radio}>
            <input type="radio" name="noteStorage" value="supabase" checked={effectiveStorage === 'supabase'} disabled={busy || redoBlocked}
              onChange={() => setStorage('supabase')} />
            <span>
              <b>{t('notes.upload.storageRedo')}</b>
              <br />
              <span className={styles.meta}>{redoBlocked ? t('notes.upload.bigOnlyDrive') : redoHint}</span>
            </span>
          </label>
          <label className={styles.radio}>
            <input type="radio" name="noteStorage" value="drive" checked={effectiveStorage === 'drive'} disabled={busy || !driveUsable}
              onChange={() => setStorage('drive')} />
            <span>
              <b>{t('notes.upload.storageDrive')}</b>
              <br />
              {!driveAllowed ? (
                <span className={styles.meta} id="noteUploadDriveWhy">{t('notes.upload.driveFree')}</span>
              ) : !driveConnected ? (
                <SafeLink href="settings.html#account" id="noteUploadDriveWhy">{t('notes.upload.driveOff')}</SafeLink>
              ) : (
                <span className={styles.meta}>{t('notes.upload.storageDriveHint')}</span>
              )}
            </span>
          </label>
        </fieldset>}
        {run && (
          <div className={styles.progress} id="noteUploadProgress" role="status">
            <span>{t(zip ? 'notes.zip.progress' : 'notes.upload.progress', { i: run.i, n: run.n, name: run.name })}</span>
            <div className={styles.busyBar}><span /></div>
            <span className={styles.meta}>{t(stopping ? 'notes.zip.stopping' : 'notes.upload.uploading')}</span>
          </div>
        )}
        {partial && (
          <p id="noteUploadPartial" role="status">
            {t('notes.upload.partial', { n: partial.n, m: partial.m })} {t('notes.upload.failedFiles', { names: partial.failed.join(', ') })}
          </p>
        )}
        {error && (
          <p className={styles.error} id="noteUploadError" role="alert">
            {error.text}{' '}
            {error.upgrade && <SafeLink href="settings.html#credits">{t('notes.ws.planLink')}</SafeLink>}
          </p>
        )}
        <div className={`${styles.dialogActs} ${styles.uploadActs}`}>
          {error?.suggestDrive && driveUsable && effectiveStorage !== 'drive' && (
            <button type="button" className="ghostBtn" id="noteUploadToDrive" data-align-group="noteUploadActs:center-y" onClick={() => { setStorage('drive'); setError(null); }}>
              {t('notes.upload.saveToDrive')}
            </button>
          )}
          {importUncertain && <button type="button" className="ghostBtn" onClick={() => {
            void onImportCheck?.();
            onClose();
          }}>{t('notes.import.checkFolder')}</button>}
          {busy && !closing && importPhase !== 'creating' && <button type="button" className="ghostBtn" id="noteUploadCancel" data-align-group="noteUploadActs:center-y" disabled={stopping} onClick={stopOrClose}>
            {(zip || memo !== undefined) && run ? t('notes.zip.stop') : t('notes.ws.cancel')}
          </button>}
          {!filesLocked && (!result || hasRetry) && (
            <button type="submit" className={`ghostBtn ${styles.uploadSubmit}`} id="noteUploadSubmit" data-align-group="noteUploadActs:center-y" disabled={!canSubmit && !canContinue}>
              {t(canContinue ? 'home.dcr.retry' : result ? 'notes.zip.retry' : 'notes.upload.submit')}
            </button>
          )}
        </div>
      </form>
    </dialog>
    {showPro && <ProDialog kind="upload" trigger={dialog.current?.querySelector('#noteUploadPick') ?? null} onClose={() => setShowPro(false)} />}
  </>);
}
