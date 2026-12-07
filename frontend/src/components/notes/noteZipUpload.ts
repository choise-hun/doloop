import { apiClient, type NoteDocDetailDto, type NoteFileDto } from '../../lib/apiClient';
import type { ApiClientError } from '../../lib/auth';
import { drive } from '../../lib/drive';
import { t } from '../../lib/i18n.mts';
import { validateNoteUpload } from '../../lib/noteDocumentValidation';
import { cleanNoteFileName, describeUploadError, noteFileMime, type NoteStorage, type UploadErrorText } from '../../lib/noteWorkspace.mts';

export interface ZipUploadRow {
  file: File;
  state: 'added' | 'waiting' | 'replace' | 'unknown';
  error?: string;
}

export interface ZipUploadControl {
  controller: AbortController;
  stopped: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

// Token acquisition can wait for user interaction. Detach on abort and check the
// operation again before issuing any subsequent provider or application request.
async function waitForRequest<T>(signal: AbortSignal, request: Promise<T>): Promise<T> {
  let abort: () => void = () => undefined;
  try {
    return await Promise.race([request, new Promise<never>((_, reject) => {
      abort = () => reject(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    })]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function confirmedRejection(error: ApiClientError) {
  if (error?.code === 'NOT_LOGGED_IN') return true;
  return Boolean(error?.data && error.code && (
    [400, 401, 403, 404, 409, 413, 422, 429].includes(error.status ?? 0) ||
    ['AUTH_UNAVAILABLE', 'DB_UNAVAILABLE', 'STORAGE_UNAVAILABLE', 'STORAGE_ERROR'].includes(error.code)
  ));
}

interface ZipTransferOptions {
  files: File[];
  doc: NoteDocDetailDto | null;
  create: (signal: AbortSignal) => Promise<NoteDocDetailDto>;
  storage: NoteStorage;
  control: ZipUploadControl;
  live: () => boolean;
  driveFolder: (live: () => boolean, signal: AbortSignal) => Promise<string>;
  progress: (i: number, n: number, name: string) => void;
}

export async function transferZipSelection(options: ZipTransferOptions) {
  const { files, create, storage, control, live, progress } = options;
  const signal = control.controller.signal;
  const requestLive = () => !signal.aborted && live();
  const rows: ZipUploadRow[] = files.map((file) => ({ file, state: 'waiting' }));
  const added: NoteFileDto[] = [];
  let doc = options.doc;
  let creationPending = false;
  let uncertain = false;
  let retryBlocked = false;
  let error: UploadErrorText | null = null;
  let folder: string | null = null;
  const describe = (failure: ApiClientError, file?: File) =>
    failure?.status === 404 ? { text: t('notes.zip.missing'), upgrade: false, suggestDrive: false } :
    storage === 'drive' && !failure?.status && !failure?.code
      ? { text: t('notes.upload.err.drive'), upgrade: false, suggestDrive: false }
      : describeUploadError(failure, file?.size);
  try {
    if (storage === 'drive') await waitForRequest(signal, drive.requestToken());
    if (!requestLive() || control.stopped) return { doc, rows, added, error, uncertain, retryBlocked };
    if (!doc) {
      creationPending = true;
      doc = await waitForRequest(signal, create(signal));
      creationPending = false;
    }
    for (const [i, row] of rows.entries()) {
      if (!requestLive() || control.stopped) break;
      const { file } = row;
      let registering = false;
      let driveId: string | null = null;
      progress(added.length, files.length, file.name);
      try {
        if (storage === 'drive') {
          const mime = noteFileMime(file.name);
          if (!mime || !await validateNoteUpload(file, signal)) throw { code: 'INVALID_NOTE_FILE', status: 400 };
          if (!requestLive() || control.stopped) break;
          folder ??= await waitForRequest(signal, options.driveFolder(requestLive, signal));
          if (!requestLive() || control.stopped) break;
          const name = cleanNoteFileName(file.name);
          driveId = await waitForRequest(signal, drive.uploadBlob(file, name, mime, folder, requestLive, signal));
          if (!requestLive() || control.stopped) {
            if (requestLive()) await waitForRequest(signal, drive.deleteFile(driveId, requestLive, signal));
            break;
          }
          registering = true;
          added.push(await waitForRequest(signal, apiClient.noteWorkspace.registerDriveNoteFile(
            doc.id, { storageKey: driveId, fileName: name, mime, sizeBytes: file.size }, signal,
          )));
        } else {
          registering = true;
          added.push(await waitForRequest(signal, apiClient.noteWorkspace.uploadNoteFile(doc.id, file, signal)));
        }
        if (!live()) break;
        row.state = 'added';
      } catch (failure) {
        if (!live()) break;
        const e = failure as ApiClientError;
        uncertain = registering && !confirmedRejection(e);
        if (driveId && !uncertain && requestLive()) {
          await waitForRequest(signal, drive.deleteFile(driveId, requestLive, signal)).catch(() => undefined);
        }
        if (uncertain) {
          row.state = 'unknown';
          break;
        }
        const detail = describe(e, file);
        row.error = detail.text;
        if (e?.code === 'INVALID_NOTE_FILE') {
          row.state = 'replace';
          continue;
        }
        error = control.stopped && signal.aborted ? null : detail;
        retryBlocked = e?.status === 401 || e?.status === 404;
        break;
      }
    }
  } catch (failure) {
    const e = failure as ApiClientError;
    uncertain = creationPending && !confirmedRejection(e);
    retryBlocked = e?.status === 401 || e?.status === 404;
    if (!uncertain && !(control.stopped && signal.aborted)) error = describe(e);
  }
  if (uncertain) error = { text: t('notes.zip.unconfirmed'), upgrade: false, suggestDrive: false };
  return { doc, rows, added, error, uncertain, retryBlocked };
}
