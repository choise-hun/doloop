import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient, type NoteDocDetailDto, type NoteFileDto, type NoteFolderDto } from '../../lib/apiClient';
import { auth, useAuth, type ApiClientError, type MeProfile } from '../../lib/auth';
import { PEN_COLORS, type PenColor } from '../../lib/annotations.mts';
import { t } from '../../lib/i18n.mts';
import { evictNoteDoc, evictNoteFile, fetchNoteFileBytes, getNoteDownload, NoteFileError } from '../../lib/noteFiles';
import { drive } from '../../lib/drive';
import { decodeNoteText } from '../../lib/noteDocumentValidation';
import { formatBytes, noteFileLabel, noteFileView, NOTE_FILES_PER_DOC, NOTE_TEXT_MAX_BYTES, NOTE_TITLE_MAX } from '../../lib/noteWorkspace.mts';
import { openImage, openPdf, type DocumentSurface } from '../../lib/pdfDoc';
import { IconButton, NavIcon } from '../common/IconButton';
import { SafeLink } from '../common/SafeLink';
import { AppShell } from '../layout/AppShell';
import { AnnotationLayer, type DocTool } from './AnnotationLayer';
import { DocCanvas } from './DocCanvas';
import { NoteTextPreview } from './NoteTextPreview';
import { NoteUploadDialog } from './NoteUploadDialog';
import { useDocAnnotations } from './useDocAnnotations';
import styles from './DocViewer.module.css';

const api = apiClient.noteWorkspace;
interface NoteFileExportPlugin {
  save(options: { name: string; mime: string; base64: string }): Promise<void>;
}
const NoteFileExport = registerPlugin<NoteFileExportPlugin>('NoteFileExport');

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let at = 0; at < bytes.length; at += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(at, at + 0x8000)));
  }
  return btoa(chunks.join(''));
}
const toolLabel = {
  view: 'notes.viewer.view', pen: 'notes.viewer.pen', hl: 'notes.viewer.hl',
  erase: 'notes.viewer.erase', pin: 'notes.viewer.pin',
} as const;
const colorLabel = {
  ink: 'notes.viewer.ink', red: 'notes.viewer.red', blue: 'notes.viewer.blue', green: 'notes.viewer.green',
} as const;
const message = {
  missing: 'notes.viewer.missing', drive: 'notes.viewer.drive', download: 'notes.viewer.download', pdf: 'notes.viewer.pdf',
  saving: 'notes.viewer.saving', saved: 'notes.viewer.saved', merged: 'notes.viewer.merged', limit: 'notes.viewer.limit',
  writeFailed: 'notes.viewer.writeFailed', cleared: 'notes.viewer.cleared',
} as const;
const practiceErrorKey = {
  tier: 'score.fail.tier', quota: 'score.fail.quota', size: 'score.fail.size', failed: 'score.practice.failed',
} as const;
type LoadError = 'missing' | 'drive' | 'download' | 'pdf';
const fitZoom = 100;
// NT-3: 블록 노트 에디터(Tiptap)는 블록 노트를 열 때만 내려받는다
const BlockEditor = React.lazy(() => import('./BlockEditor').then((module) => ({ default: module.BlockEditor })));
const clampZoom = (value: number) => Math.round(Math.max(50, Math.min(300, value)));

export function DocViewer({ docId }: { docId: string }): React.ReactElement {
  const authState = useAuth();
  const uid = authState.user?.id;
  const previous = useRef(uid);
  const navigate = useNavigate();
  const accountChanged = Boolean(previous.current && previous.current !== uid);
  useEffect(() => {
    if (accountChanged) navigate('/notes.html', { replace: true });
    else previous.current = uid;
  }, [uid, accountChanged, navigate]);

  return <AppShell activeNav="notes">
    {!accountChanged && (uid
      ? <Viewer key={uid + ':' + auth.getSessionGeneration() + ':' + docId} uid={uid} docId={docId} me={authState.me} />
      : <p role="status">{t('notes.viewer.signIn')}</p>)}
  </AppShell>;
}

/** NT-3: 노트를 한 번 읽어 종류로 나눈다 — 자료(document)는 기존 뷰어, 블록(block)은 블록 에디터(명세/NT-3 §5·P5) */
function Viewer({ uid, docId, me }: { uid: string; docId: string; me: MeProfile | null }) {
  const [loaded, setLoaded] = useState<NoteDocDetailDto>();
  const [folders, setFolders] = useState<NoteFolderDto[]>([]);
  const [foldersFailed, setFoldersFailed] = useState(false);
  const [docError, setDocError] = useState<'missing' | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(auth.getSessionGeneration()).current;
  const live = () => auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;

  useEffect(() => {
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && live();
    void api.getNoteDoc(docId, controller.signal).then((result) => {
      if (!current()) return;
      if (result?.kind === 'document' || result?.kind === 'block') setLoaded(result);
      else setDocError('missing');
    }).catch((error: ApiClientError) => {
      if (current()) setDocError(error?.status === 404 || error?.status === 401 ? 'missing' : 'failed');
    });
    return () => controller.abort();
  }, [docId, generation, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    void api.listNoteFolders(controller.signal).then((items) => {
      if (!controller.signal.aborted && live()) setFolders(items);
    }).catch(() => {
      if (!controller.signal.aborted && live()) setFoldersFailed(true);
    });
    return () => controller.abort();
  }, [generation]);

  if (docError) return <p role="alert">{t('notes.viewer.docMissing')} <SafeLink href="notes.html">{t('nav.notes')}</SafeLink>
    {docError === 'failed' && <> <button type="button" onClick={() => { setDocError(undefined); setAttempt((n) => n + 1); }}>
      {t('notes.viewer.retry')}</button></>}</p>;
  if (!loaded) return <p role="status">{t('note.loading')}</p>;
  if (loaded.kind === 'block') {
    return <Suspense fallback={<p role="status">{t('note.loading')}</p>}>
      <BlockEditor uid={uid} initialDoc={loaded} folders={folders} me={me} />
    </Suspense>;
  }
  return <DocumentViewer uid={uid} docId={docId} me={me} initialDoc={loaded} folders={folders} foldersFailed={foldersFailed} />;
}

interface DocumentViewerProps {
  uid: string;
  docId: string;
  me: MeProfile | null;
  initialDoc: NoteDocDetailDto;
  folders: NoteFolderDto[];
  foldersFailed: boolean;
}

function DocumentViewer({ uid, docId, me, initialDoc, folders, foldersFailed }: DocumentViewerProps) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [doc, setDoc] = useState<NoteDocDetailDto | undefined>(initialDoc);
  const [selection, setSelection] = useState<string>();
  const [loaded, setLoaded] = useState<{ id: string; source?: DocumentSurface; text?: string }>();
  const [saves, setSaves] = useState<Record<string, 'busy' | 'failed' | 'drive' | 'missing'>>({});
  const [saveLinks, setSaveLinks] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, LoadError>>({});
  const [action, setAction] = useState<'rename' | 'move'>();
  const [field, setField] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'writeFailed' | 'cleared'>();
  const [upload, setUpload] = useState<HTMLElement>();
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [tool, setTool] = useState<DocTool>('view');
  const [color, setColor] = useState<PenColor>('ink');
  const [finger, setFinger] = useState(false);
  const [zoom, setZoom] = useState(fitZoom);
  const [previewZoom, setPreviewZoom] = useState(fitZoom);
  const [width, setWidth] = useState(0);
  const [input, setInput] = useState<string>();
  const [practiceBusy, setPracticeBusy] = useState(false);
  const [practiceError, setPracticeError] = useState<'tier' | 'quota' | 'size' | 'failed'>();
  const stage = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLElement>(null);
  const fileRequest = useRef<{ id: string; controller: AbortController }>();
  const downloads = useRef(new Map<string, AbortController>());
  const penDown = useRef(false);
  const zoomTimer = useRef<number>();
  const zoomRef = useRef({ zoom, previewZoom });
  zoomRef.current = { zoom, previewZoom };

  const generation = useRef(auth.getSessionGeneration()).current;
  const live = () => auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
  const folderName = folders.find((folder) => folder.id === doc?.folderId)?.name ?? t('notes.ws.defaultFolder');
  const back = '/notes.html?folder=' + encodeURIComponent(doc?.folderId ?? 'none');
  const file = doc?.files.find((item) => item.id === selection) ?? doc?.files[0];
  const fileId = file?.id;
  const selectedFile = useRef(fileId);
  selectedFile.current = fileId;
  const fileError = fileId ? errors[fileId] : undefined;
  const currentFile = loaded?.id === fileId && !fileError ? loaded : undefined;
  const source = currentFile?.source;
  const view = file ? noteFileView(file.mime) : undefined;
  const textTooLarge = view === 'text' && (file?.sizeBytes ?? 0) > NOTE_TEXT_MAX_BYTES;
  const rawPage = Number(params.get('page'));
  const requestedPage = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const page = source ? Math.min(source.pages, requestedPage) : requestedPage;
  const annotation = useDocAnnotations(uid, view === 'canvas' ? fileId : undefined, page, (id) => {
    if (fileRequest.current?.id === id) fileRequest.current.controller.abort();
    void evictNoteFile(uid, id);
    setErrors((current) => ({ ...current, [id]: 'missing' }));
  });

  useEffect(() => {
    if (doc?.title) document.title = doc.title + ' · RE:DO';
  }, [doc?.title]);

  useEffect(() => {
    if (foldersFailed && live()) setNotice('writeFailed');
  }, [foldersFailed]);

  useEffect(() => {
    if (!file || view === 'download' || textTooLarge) return;
    const controller = new AbortController();
    const { signal } = controller;
    fileRequest.current = { id: file.id, controller };
    const current = () => !signal.aborted && live();
    let opened: DocumentSurface | undefined;
    let parsing = false;
    void fetchNoteFileBytes(uid, file, signal).then(async (bytes) => {
      if (!current()) return;
      parsing = true;
      if (view === 'text') {
        setLoaded({ id: file.id, text: decodeNoteText(bytes) });
        return;
      }
      opened = file.mime === 'application/pdf' ? await openPdf(bytes, signal) : await openImage(bytes, file.mime, signal);
      if (!current()) {
        opened.close();
        return;
      }
      setCounts((previousCounts) => ({ ...previousCounts, [file.id]: opened!.pages }));
      setLoaded({ id: file.id, source: opened });
    }).catch((error: Error) => {
      if (!current()) return;
      if (parsing) void evictNoteFile(uid, file.id);
      const kind = error instanceof NoteFileError ? error.kind : file.mime === 'application/pdf' ? 'pdf' : 'download';
      setErrors((previousErrors) => ({ ...previousErrors, [file.id]: kind }));
    });
    return () => {
      controller.abort();
      opened?.close();
      if (fileRequest.current?.controller === controller) fileRequest.current = undefined;
    };
  }, [fileId, file?.mime, file?.sizeBytes, file?.storage, view, textTooLarge, loadAttempt, generation]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const resize = () => setWidth(Math.max(0, Math.min(620, element.clientWidth - 32)));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [Boolean(doc)]);

  const finishZoom = (value: number) => {
    window.clearTimeout(zoomTimer.current);
    setZoom(value);
    setPreviewZoom(value);
  };
  const queueZoom = (value: number) => {
    zoomRef.current.previewZoom = value;
    setPreviewZoom(value);
    window.clearTimeout(zoomTimer.current);
    zoomTimer.current = window.setTimeout(() => finishZoom(value), 200);
  };
  useEffect(() => {
    const element = stage.current;
    if (!element || !source) return;
    let pinch: { distance: number; zoom: number } | undefined;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      queueZoom(clampZoom(zoomRef.current.previewZoom * Math.exp(-event.deltaY / 350)));
    };
    const distance = (touches: TouchList) => Math.hypot(
      touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY,
    );
    const start = (event: TouchEvent) => {
      if (penDown.current || finger && tool !== 'view' || event.touches.length !== 2) return;
      pinch = { distance: Math.max(1, distance(event.touches)), zoom: zoomRef.current.previewZoom };
    };
    const move = (event: TouchEvent) => {
      if (penDown.current) {
        if (event.cancelable) event.preventDefault();
        return;
      }
      if (!pinch || event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      const value = clampZoom(pinch.zoom * distance(event.touches) / pinch.distance);
      window.clearTimeout(zoomTimer.current);
      zoomRef.current.previewZoom = value;
      setPreviewZoom(value);
    };
    const end = (event: TouchEvent) => {
      if (!pinch || event.touches.length >= 2) return;
      pinch = undefined;
      queueZoom(zoomRef.current.previewZoom);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('touchstart', start, { passive: true });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', end);
    return () => {
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('touchstart', start);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', end);
    };
  }, [source, finger, tool]);
  useEffect(() => () => window.clearTimeout(zoomTimer.current), []);

  const changePage = (number: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(number));
    setInput(undefined);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  };
  useEffect(() => {
    if (source && params.get('page') !== null && params.get('page') !== String(page)) changePage(page);
  }, [source, page, params]);
  useEffect(() => { penDown.current = false; }, [fileId, page]);

  const abortDownloads = () => {
    for (const controller of downloads.current.values()) controller.abort();
    downloads.current.clear();
  };
  useEffect(() => abortDownloads, [fileId]);

  const saveFile = async (item: NoteFileDto) => {
    if (!live() || downloads.current.has(item.id)) return;
    const controller = new AbortController();
    const { signal } = controller;
    downloads.current.set(item.id, controller);
    setSaveLinks(({ [item.id]: previousLink, ...previous }) => previous);
    setSaves((previous) => ({ ...previous, [item.id]: 'busy' }));
    const native = Capacitor.isNativePlatform();
    // Start Google authorization while this click still has user activation.
    const hasDriveToken = item.storage === 'drive' && drive.hasCachedToken();
    const authorize = item.storage === 'drive' ? drive.requestToken() : undefined;
    const popup = hasDriveToken && !native ? window.open('about:blank', '_blank') : null;
    if (popup) popup.opener = null;
    const closePopup = () => popup?.close();
    signal.addEventListener('abort', closePopup, { once: true });
    let opened = false;
    try {
      if (authorize) {
        try {
          await authorize;
        } catch {
          throw new NoteFileError('drive');
        }
        if (signal.aborted || !live()) return;
      }
      const result = await getNoteDownload(uid, item, signal);
      if (signal.aborted || !live()) return;
      if (result instanceof URL) {
        if (popup && !popup.closed) {
          const link = popup.document.createElement('a');
          link.href = result.href;
          link.referrerPolicy = 'no-referrer';
          popup.document.body.append(link);
          link.click();
        } else if (native) {
          await Browser.open({ url: result.href });
        } else {
          setSaveLinks((previous) => ({ ...previous, [item.id]: result.href }));
        }
        opened = Boolean(popup && !popup.closed);
      } else if (native) {
        const bytes = new Uint8Array(await result.blob.arrayBuffer());
        if (signal.aborted || !live()) return;
        await NoteFileExport.save({ name: result.name, mime: item.mime, base64: bytesToBase64(bytes) });
      } else {
        const url = URL.createObjectURL(result.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = result.name;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      if (live() && !signal.aborted) setSaves(({ [item.id]: done, ...previous }) => previous);
    } catch (error) {
      if (!signal.aborted && live()) {
        const kind = error instanceof NoteFileError ? error.kind : (error as { status?: number }).status === 404 ? 'missing' : 'failed';
        setSaves((previous) => ({ ...previous, [item.id]: kind === 'drive' || kind === 'missing' ? kind : 'failed' }));
      }
    } finally {
      if (!opened) closePopup();
      signal.removeEventListener('abort', closePopup);
      if (downloads.current.get(item.id) === controller) downloads.current.delete(item.id);
    }
  };

  const selectFile = (id: string) => {
    if (id === fileId) return;
    fileRequest.current?.controller.abort();
    abortDownloads();
    setSaves({});
    setSaveLinks({});
    annotation.flushPage();
    finishZoom(fitZoom);
    setLoaded(undefined);
    selectedFile.current = id;
    setSelection(id);
    if (stage.current) stage.current.scrollTo(0, 0);
    changePage(1);
  };
  const retryFile = () => {
    if (!fileId) return;
    setLoaded(undefined);
    setErrors(({ [fileId]: unused, ...other }) => other);
    setLoadAttempt((attempt) => attempt + 1);
    if (annotation.loadFailed) annotation.retry();
  };
  const perform = async (work: () => Promise<void>) => {
    if (!live() || busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      await work();
    } catch {
      if (live()) setNotice('writeFailed');
    } finally {
      if (live()) setBusy(false);
    }
  };
  const deleteFile = (id: string, name: string) => {
    if (!doc || !window.confirm(t('notes.viewer.deleteFileConfirm', { name }))) return;
    void perform(async () => {
      await api.deleteNoteFile(id);
      downloads.current.get(id)?.abort();
      const selected = selectedFile.current === id;
      if (selected) {
        fileRequest.current?.controller.abort();
        abortDownloads();
        setSaves({});
        setSaveLinks({});
      }
      annotation.discard(id);
      await evictNoteFile(uid, id);
      if (!live()) return;
      setDoc((current) => {
        if (!current) return current;
        const files = current.files.filter((item) => item.id !== id);
        return { ...current, files, fileCount: files.length };
      });
      if (selected) {
        setLoaded(undefined);
        setSelection(undefined);
        changePage(1);
      }
    });
  };
  const deleteDoc = () => {
    if (!doc || !window.confirm(t('notes.ws.deleteDocConfirm', { title: doc.title }))) return;
    void perform(async () => {
      await api.deleteNoteDoc(docId);
      abortDownloads();
      fileRequest.current?.controller.abort();
      await evictNoteDoc(uid, doc.files.map((item) => item.id));
      if (live()) navigate(back, { replace: true });
    });
  };
  const clearFiles = () => void perform(async () => {
    await evictNoteDoc(uid, doc?.files.map((item) => item.id) ?? []);
    if (live()) setNotice('cleared');
  });
  const updateDoc = (event: React.FormEvent) => {
    event.preventDefault();
    if (action === 'rename' && !field.trim()) return;
    void perform(async () => {
      const result = await api.updateNoteDoc(docId, action === 'rename' ? { title: field.trim() } : { folderId: field || null });
      if (!live()) return;
      if (!result) throw new Error('Missing updated note');
      setDoc(result);
      setAction(undefined);
    });
  };
  // SC-3 T5: 연습 모드 — NOTES의 PDF·이미지를 악보로 복사해 PLAYER `SCORES` 탭으로 간다(D2). 자르기는 그 화면이 이어서 한다
  const startPractice = () => {
    if (!file) return;
    const target = file;
    void (async () => {
      if (!live() || busy || practiceBusy) return;
      setPracticeBusy(true);
      setPracticeError(undefined);
      const controller = new AbortController();
      try {
        let scoreId: string;
        try {
          if (target.storage === 'drive') throw Object.assign(new Error('drive'), { code: 'SCORE_SOURCE_DRIVE' });
          scoreId = (await apiClient.scores.fromNoteFile(target.id, controller.signal)).id;
        } catch (error) {
          const failure = error as ApiClientError;
          if (failure.code !== 'SCORE_SOURCE_DRIVE') throw error;
          // Drive에 있는 파일은 서버가 읽을 수 없으니 브라우저가 받아 올린다(A1 + noteFileId)
          const bytes = await fetchNoteFileBytes(uid, target, controller.signal);
          const upload = new File([bytes], target.fileName, { type: target.mime });
          try {
            scoreId = (await apiClient.scores.upload(upload, controller.signal, { noteFileId: target.id })).id;
          } catch (uploadError) {
            const known = uploadError as ApiClientError & { data?: { detail?: { scoreId?: string } } };
            const existing = known.code === 'SCORE_ALREADY_EXISTS' ? known.data?.detail?.scoreId : undefined;
            if (!existing) throw uploadError;
            scoreId = existing;
          }
        }
        if (live()) navigate('/practice.html?view=score&score=' + encodeURIComponent(scoreId));
      } catch (error) {
        if (!live()) return;
        const failure = error as ApiClientError;
        setPracticeError(failure.code === 'TIER_UPGRADE_REQUIRED' || failure.status === 403 ? 'tier'
          : failure.code === 'FILE_QUOTA_EXCEEDED' ? 'quota'
          : failure.code === 'SCORE_FILE_TOO_LARGE' ? 'size' : 'failed');
      } finally {
        if (live()) setPracticeBusy(false);
      }
    })();
  };
  const applyPage = () => {
    const number = Number(input);
    if (source && input?.trim() && Number.isSafeInteger(number)) {
      changePage(Math.max(1, Math.min(source.pages, number)));
    } else setInput(undefined);
  };
  const toggleFullscreen = () => void perform(async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await viewer.current?.requestFullscreen();
  });
  const closeMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.closest('details')?.removeAttribute('open');
  };

  if (!doc) return <p role="status">{t('note.loading')}</p>;
  const canUpload = me !== null && me.limits?.noteFiles !== false && doc.files.length < NOTE_FILES_PER_DOC;
  const ready = Boolean(source && annotation.ready);
  const saveStatus = annotation.loadFailed ? 'failed' : annotation.status;
  return <section id="docViewer" className={styles.viewer} ref={viewer}>
    <header id="docBar" className={styles.bar}>
      <Link to={back} id="docBackBtn" className={styles.backIcon} data-align-group="docBar:center-y"
        aria-label={t('notes.block.backToFolder', { name: folderName })} title={t('notes.block.backToFolder', { name: folderName })}>
        <NavIcon icon="back" />
      </Link>
      <span className={styles.folderName} data-align-group="docBar:center-y">{folderName}</span>
      <h1 data-align-group="docBar:center-y">
        <button type="button" className={styles.title} onClick={() => { setField(doc.title); setAction('rename'); }}>{doc.title}</button>
      </h1>
      {file && view === 'canvas' && ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(file.mime) && (
        <button type="button" id="docPracticeMode" data-align-group="docBar:center-y"
          disabled={busy || practiceBusy || me?.limits?.scores === false}
          title={me?.limits?.scores === false ? t('score.tabs.locked') : undefined}
          onClick={startPractice}>{practiceBusy ? t('score.practice.busy') : t('score.practice.start')}</button>)}
      <button type="button" id="docAddFile" data-align-group="docBar:center-y" disabled={!canUpload || busy}
        onClick={(event) => setUpload(event.currentTarget)}>{t('notes.viewer.addFile')}</button>
      <details className={styles.menu} data-align-group="docBar:center-y">
        <summary aria-label={t('notes.viewer.noteActions')}>⋯</summary>
        <div className={styles.menuItems}>
          <button type="button" onClick={(event) => {
            closeMenu(event); setField(doc.folderId ?? ''); setAction('move');
          }}>{t('notes.ws.moveTo')}</button>
          <button type="button" disabled={busy} onClick={(event) => { closeMenu(event); deleteDoc(); }}>{t('notes.ws.delete')}</button>
          <button type="button" disabled={busy || Boolean(file && view !== 'download' && !textTooLarge && !currentFile && !fileError)} onClick={(event) => {
            closeMenu(event); clearFiles();
          }}>{t('notes.viewer.clearCopy')}</button>
        </div>
      </details>
    </header>
    {action && <form className={styles.actions} onSubmit={updateDoc}>
      {action === 'rename'
        ? <label>{t('notes.ws.rename')} <input autoFocus value={field} maxLength={NOTE_TITLE_MAX} onChange={(event) => setField(event.target.value)} /></label>
        : <label>{t('notes.ws.moveTo')} <select autoFocus value={field} onChange={(event) => setField(event.target.value)}>
          <option value="">{t('notes.ws.defaultFolder')}</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select></label>}
      <button type="submit" disabled={busy}>{t('notes.viewer.done')}</button>
      <button type="button" onClick={() => setAction(undefined)}>{t('notes.ws.cancel')}</button>
    </form>}
    {notice && <p role="status">{t(message[notice])}</p>}
    {practiceError && <p role="alert" id="docPracticeError">{t(practiceErrorKey[practiceError])}</p>}
    {doc.files.length > 0 && <div className={styles.files} aria-label={t('notes.viewer.files')}>
      {doc.files.map((item, index) => <div className={styles.file} key={item.id}>
        <div className={styles.fileRow}>
          <button type="button" className={styles.fileName} data-align-group={`noteFileRow${index}:center-y`} aria-pressed={fileId === item.id} onClick={() => selectFile(item.id)}>
            {doc.files.length > 1 && `${index + 1} · `}{item.fileName}{counts[item.id] && item.mime === 'application/pdf'
              ? ' (' + t('notes.viewer.pageCount', { n: counts[item.id] }) + ')' : ''}
          </button>
          <IconButton icon="save" className={styles.fileIcon} data-align-group={`noteFileRow${index}:center-y`} label={t('notes.viewer.saveFileNamed', { name: item.fileName })}
            disabled={saves[item.id] === 'busy' || busy} onClick={() => void saveFile(item)} />
          <IconButton icon="delete" className={styles.fileIcon} data-align-group={`noteFileRow${index}:center-y`} label={t('notes.viewer.removeFileNamed', { name: item.fileName })}
            disabled={busy} onClick={() => deleteFile(item.id, item.fileName)} />
        </div>
        {saveLinks[item.id] && <SafeLink external href={saveLinks[item.id]} className={styles.button}>
          {t('notes.viewer.saveFileNamed', { name: item.fileName })}
        </SafeLink>}
        {saves[item.id] && saves[item.id] !== 'busy' && <div role="alert" className={styles.fileError}>
          {t('notes.viewer.saveFileFailed')}
          {saves[item.id] === 'drive' && <> {t('notes.viewer.drive')} <SafeLink href="settings.html#account">{t('notes.viewer.reconnect')}</SafeLink></>}
          {saves[item.id] === 'missing' && <> {t('notes.viewer.missing')}</>}
        </div>}
      </div>)}
    </div>}
    {(view === 'canvas' || !file) && <div id="docTools" role="toolbar" aria-label={t('notes.viewer.tools')} className={styles.tools}>
      <div className={styles.controlGroup} data-align-group="docTools:center-y@601">
        {(Object.keys(toolLabel) as DocTool[]).map((mode) => <button key={mode} type="button" data-tool={mode} aria-pressed={tool === mode}
          disabled={!ready} onClick={() => { penDown.current = false; setTool(mode); }}>{t(toolLabel[mode])}</button>)}
      </div>
      {tool === 'pen' && <div className={styles.controlGroup} data-align-group="docTools:center-y@601">
        {PEN_COLORS.map((item) => <button key={item} type="button" className={styles.swatch} data-color={item}
          aria-label={t(colorLabel[item])} aria-pressed={item === color} onClick={() => setColor(item)} />)}
      </div>}
      <div className={styles.controlGroup} data-align-group="docTools:center-y@601">
        <button type="button" aria-label={t('notes.viewer.undo')} disabled={!ready || !annotation.canUndo} onClick={annotation.undo}>↶</button>
        <button type="button" aria-label={t('notes.viewer.redo')} disabled={!ready || !annotation.canRedo} onClick={annotation.redo}>↷</button>
      </div>
      <span id="docSaveStatus" data-align-group="docTools:center-y@601" className={styles.save} role="status">
        {saveStatus === 'failed'
          ? <button type="button" onClick={annotation.retry}>{t('notes.viewer.failed')}</button>
          : saveStatus !== 'idle' && t(message[saveStatus])}
      </span>
      <label className={styles.finger}>
        <input type="checkbox" checked={finger} onChange={(event) => setFinger(event.target.checked)} /> {t('notes.viewer.finger')}
      </label>
    </div>}
    {view === 'canvas' && annotation.notice && <div role="status" className={styles.actions}>
      {t(message[annotation.notice])}
      <button type="button" onClick={annotation.dismiss}>{t('notes.viewer.ok')}</button>
    </div>}
    <div className={styles.stageFrame}><div id="docStage" className={`${styles.stage} ${file && view !== 'canvas' ? styles.plainStage : ''}`} ref={stage}>
      {source && <div className={styles.stageInner}>
        <DocCanvas key={fileId} source={source} page={page} width={width * zoom / 100} scale={previewZoom / zoom}
          onError={() => {
            if (!fileId) return;
            void evictNoteFile(uid, fileId);
            setErrors((current) => ({ ...current, [fileId]: file?.mime === 'application/pdf' ? 'pdf' : 'download' }));
          }}>
          {(ratio) => <AnnotationLayer key={page + ':' + tool} ratio={ratio} tool={tool} color={color} finger={finger}
            penDown={penDown} enabled={annotation.ready} data={annotation.data} edit={annotation.edit} />}
        </DocCanvas>
      </div>}
      {currentFile?.text !== undefined && file && <NoteTextPreview text={currentFile.text} mime={file.mime} />}
      {file && (view === 'download' || textTooLarge) && <div className={styles.downloadInfo}>
        <b>{noteFileLabel(file.mime)} · {formatBytes(file.sizeBytes)}</b>
        <p>{t(textTooLarge ? 'notes.viewer.textTooLarge' : 'notes.viewer.openDownload')}</p>
      </div>}
      {!source && currentFile?.text === undefined && view !== 'download' && !textTooLarge && <div className={styles.state} role={fileError ? 'alert' : 'status'}>
        {fileError ? t(message[fileError]) : t(file ? 'notes.viewer.loading' : 'notes.viewer.empty')}
        {fileError === 'drive' && <SafeLink className={styles.button} href="settings.html#account">{t('notes.viewer.reconnect')}</SafeLink>}
        {fileError === 'missing' && <SafeLink className={styles.button} href={back}>{t('nav.notes')}</SafeLink>}
        {fileError && fileError !== 'missing' && <button type="button" onClick={retryFile}>{t('notes.viewer.retry')}</button>}
      </div>}
    </div></div>
    {source && <div id="docPager" className={styles.pager}>
      <div className={styles.controlGroup} data-align-group="docPager:center-y">
        <button type="button" disabled={page <= 1} onClick={() => changePage(page - 1)}>{t('notes.viewer.previous')}</button>
        <input id="docPageNumber" aria-label={t('notes.viewer.page')} inputMode="numeric"
          value={input ?? page} onChange={(event) => setInput(event.target.value)} onBlur={applyPage}
          onKeyDown={(event) => { if (event.key === 'Enter') applyPage(); }} />
        <span className={styles.meta}>/ {source.pages}</span>
        <button type="button" disabled={page >= source.pages} onClick={() => changePage(page + 1)}>{t('notes.viewer.next')}</button>
      </div>
      <div className={styles.controlGroup} data-align-group="docPager:center-y">
        <button type="button" aria-label={t('notes.viewer.zoomOut')} disabled={previewZoom <= 50}
          onClick={() => finishZoom(clampZoom(previewZoom - 25))}>−</button>
        <button type="button" onClick={() => finishZoom(fitZoom)}>{t('notes.viewer.fit')} · {previewZoom}%</button>
        <button type="button" aria-label={t('notes.viewer.zoomIn')} disabled={previewZoom >= 300}
          onClick={() => finishZoom(clampZoom(previewZoom + 25))}>＋</button>
      </div>
      {document.fullscreenEnabled && <button type="button" data-align-group="docPager:center-y"
        onClick={toggleFullscreen}>{t('notes.viewer.fullscreen')}</button>}
    </div>}
    {upload && <NoteUploadDialog uid={uid} me={me} folders={folders} folder={doc.folderId ?? 'none'} targetDoc={doc}
      trigger={upload} onClose={() => setUpload(undefined)} onUploaded={(fresh) => {
        if (!live()) return;
        setDoc(fresh);
        void auth.fetchMe();
      }} />}
  </section>;
}
