// NT-2a: 자료 올리기 대화상자. 명세/NT-2_구현명세.md §4.3(흐름·오류 문구) · §4.4(Drive 학습자료 폴더) · V7 A(올릴 때 저장 위치 선택)
// 노트 생성 → 파일마다 순서대로 RE:DO(multipart) 또는 Drive(올리기 → 등록). 첫 파일부터 실패하면 빈 노트를 지운다(보상)
import React, { useEffect, useRef, useState } from 'react';
import { apiClient, type NoteDocDetailDto, type NoteFileDto, type NoteFolderDto } from '../../lib/apiClient';
import { auth, type ApiClientError, type MeProfile } from '../../lib/auth';
import { drive, DRIVE_NOTES_FOLDER_NAME } from '../../lib/drive';
import { validateNoteUpload } from '../../lib/noteDocumentValidation';
import { t } from '../../lib/i18n.mts';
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

export interface NoteUploadDialogProps {
  uid: string;
  me: MeProfile | null;
  folders: ReadonlyArray<NoteFolderDto>;
  /** 지금 선택한 노트북(전체면 기본 노트북) */
  folder: FolderPick;
  trigger: HTMLElement | null;
  targetDoc?: NoteDocDetailDto;
  /** NT-3: 블록 노트 이미지 첨부 — PNG·JPEG·WebP만 고르고 PDF는 미리 막는다(기본 false = 기존 그대로) */
  imageOnly?: boolean;
  onClose(): void;
  /** 노트에 파일이 1개 이상 올라갔다(부분 성공 포함) */
  onUploaded(doc: NoteDocDetailDto): void;
}

/**
 * Drive 학습자료 폴더 id(명세/NT-2 §4.4). 서버에 저장하지 않고 이 기기 localStorage에 계정별로 기억한다.
 * 없거나 휴지통이면 ensureFolder가 다시 찾거나 만든다(drive.ts는 localStorage를 쓰지 않는다 — R0-T8)
 */
async function notesFolder(uid: string, live: () => boolean): Promise<string> {
  let remembered = '';
  try {
    remembered = localStorage.getItem('ulp:drive-notes-folder:' + uid) || '';
  } catch {
    /* 저장소 불가 */
  }
  const id = await drive.ensureFolder(remembered || null, DRIVE_NOTES_FOLDER_NAME, live);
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

export function NoteUploadDialog({ uid, me, folders, folder, trigger, targetDoc, imageOnly = false, onClose, onUploaded }: NoteUploadDialogProps): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [folderId, setFolderId] = useState<string>(folder === 'all' ? 'none' : folder);
  const limits = me?.limits;
  const driveAllowed = Boolean(limits?.drive);
  const driveConnected = me?.storageProvider === 'drive';
  const driveUsable = driveAllowed && driveConnected;
  const [storage, setStorage] = useState<NoteStorage>(driveUsable ? 'drive' : 'supabase');
  const [over, setOver] = useState(false);
  const [run, setRun] = useState<RunState | null>(null);
  const [error, setError] = useState<UploadErrorText | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [invalid, setInvalid] = useState<Set<File>>(() => new Set());
  const [partial, setPartial] = useState<{ n: number; m: number; failed: string[] } | null>(null);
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
  const busy = run !== null;
  const tooMany = effectiveCheck.tooMany || files.length + (docRef.current?.fileCount ?? 0) > NOTE_FILES_PER_DOC;
  const canSubmit = effectiveCheck.ok && !tooMany && !busy && !uncertain && Boolean(docRef.current || title.trim()) &&
    !(redoBlocked && effectiveStorage === 'supabase');

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open && typeof el.showModal === 'function') el.showModal();
    return () => {
      request.current?.abort();
      if (trigger && trigger.isConnected) trigger.focus();
    };
  }, [trigger]);

  const addFiles = (list: FileList | null) => {
    if (!list || busy) return;
    const next = [...files, ...Array.from(list)];
    setFiles(next);
    setError(null);
    setPartial(null);
    if (!titleTouched && !docRef.current && next[0]) setTitle(defaultNoteTitle(next[0].name));
  };

  const current = (ctl: AbortController, generation: number) => () =>
    !ctl.signal.aborted && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || request.current) return;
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

  const removeAt = (i: number) => setFiles((list) => list.filter((_, j) => j !== i));
  const redoHint = fileLimit !== null
    ? t('notes.upload.storageRedoLeft', { left: formatBytes(remaining), limit: formatBytes(fileLimit) })
    : t('notes.upload.storageRedoHint');

  return (
    <dialog ref={dialog} className={styles.dialog} id="noteUploadDialog" aria-labelledby="noteUploadTitle" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form className={styles.dialogForm} onSubmit={(e) => void submit(e)}>
        <div className={styles.dialogHead}>
          <h2 id="noteUploadTitle">{t(targetDoc ? 'notes.viewer.addFile' : 'notes.upload.title')}</h2>
        </div>
        <div
          className={styles.drop}
          data-over={over}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}
        >
          <b>{t('notes.upload.drop')}</b>
          <span className={styles.meta}>{t(imageOnly ? 'notes.block.imageFormats' : 'notes.upload.formats')}</span>
          {!imageOnly && <span className={styles.meta}>{t('notes.upload.formatLimits')}</span>}
          <input ref={inputRef} id="noteUploadInput" type="file" accept={imageOnly ? NOTE_IMAGE_ACCEPT : NOTE_FILE_ACCEPT} multiple hidden disabled={busy}
            onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <button type="button" className="ghostBtn" id="noteUploadPick" disabled={busy} onClick={() => inputRef.current?.click()}>
            {t('notes.upload.pick')}
          </button>
        </div>
        {!imageOnly && <details className={styles.formatDetails}>
          <summary>{t('notes.upload.formatDetails')}</summary>
          <dl>
            <dt>{t('notes.upload.previewFormats')}</dt>
            <dd>PDF, PNG, JPG, JPEG, WebP, GIF, MD, TXT, CSV</dd>
            <dt>{t('notes.upload.downloadFormats')}</dt>
            <dd>HWP, HWPX, DOC, DOCX, XLS, XLSX, PPT, PPTX, ODT, ODS, ODP, RTF</dd>
          </dl>
        </details>}
        {files.length > 0 && (
          <ul className={styles.fileList} id="noteUploadFiles">
            {files.map((f, i) => {
              const issue = effectiveCheck.issues[i];
              return (
                <li key={`${f.name}-${i}`} data-file-issue={issue || undefined}>
                  <span>{f.name} · {formatBytes(f.size)}</span>
                  {invalid.has(f) && <span className={styles.error} role="alert">{t('notes.upload.err.invalid')}</span>}
                  {issue && <span className={styles.error}>{t(imageOnly && issue === 'type' ? 'notes.block.imageFileErrType' : FILE_ISSUE_KEY[issue])}</span>}
                  <button type="button" className={styles.textBtn} disabled={busy} onClick={() => removeAt(i)}>{t('notes.upload.remove')}</button>
                </li>
              );
            })}
          </ul>
        )}
        {tooMany && <p className={styles.error} id="noteUploadTooMany">{t('notes.upload.err.count')}</p>}
        {!targetDoc && <>
          <label>
            {t('notes.upload.labTitle')}
            <input type="text" id="noteUploadDocTitle" value={title} maxLength={NOTE_TITLE_MAX} disabled={busy || Boolean(docRef.current)}
              onChange={(e) => { setTitle(e.target.value); setTitleTouched(true); }} />
          </label>
          <label>
            {t('notes.upload.labFolder')}
            <select id="noteUploadFolder" value={folderId} disabled={busy || Boolean(docRef.current)} onChange={(e) => setFolderId(e.target.value)}>
              <option value="none">{t('notes.ws.defaultFolder')}</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
        </>}
        <fieldset id="noteUploadStorage">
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
        </fieldset>
        {run && (
          <div className={styles.progress} id="noteUploadProgress" role="status">
            <span>{t('notes.upload.progress', { i: run.i, n: run.n, name: run.name })}</span>
            <div className={styles.busyBar}><span /></div>
            <span className={styles.meta}>{t('notes.upload.uploading')}</span>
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
            <button type="button" className="ghostBtn" id="noteUploadToDrive" onClick={() => { setStorage('drive'); setError(null); }}>
              {t('notes.upload.saveToDrive')}
            </button>
          )}
          <button type="button" className="ghostBtn" id="noteUploadCancel" data-align-group="noteUploadActs:center-y" onClick={onClose}>
            {busy ? t('notes.ws.cancel') : t('notes.ws.close')}
          </button>
          <button type="submit" className={`ghostBtn ${styles.uploadSubmit}`} id="noteUploadSubmit" data-align-group="noteUploadActs:center-y" disabled={!canSubmit}>
            {t('notes.upload.submit')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
