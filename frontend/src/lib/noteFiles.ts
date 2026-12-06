import { apiClient, type NoteFileDto } from './apiClient';
import { auth } from './auth';
import { drive } from './drive';
import { decodeNoteText, matchesNotePreview } from './noteDocumentValidation';
import { cleanNoteFileName, NOTE_TEXT_MAX_BYTES, noteFileView } from './noteWorkspace.mts';

interface CachedFile {
  uid: string;
  fileId: string;
  bytes: ArrayBuffer;
  sizeBytes: number;
  mime: string;
  used: number;
}

const MAX_FILES = 20;
const MAX_BYTES = 150 * 1024 * 1024;
let database: Promise<IDBDatabase> | undefined;
let lastUsed = 0;

export class NoteFileError extends Error {
  constructor(readonly kind: 'missing' | 'drive' | 'download') {
    super(kind);
  }
}

function openCache() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ulp-note-files', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('files', { keyPath: ['uid', 'fileId'] });
      store.createIndex('usage', ['uid', 'used', 'sizeBytes']);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Note file cache is blocked'));
  }).catch((error) => {
    database = undefined;
    throw error;
  });
}

async function cache<T>(
  run: (store: IDBObjectStore, result: (value: T) => void) => void,
  signal?: AbortSignal,
): Promise<T | undefined> {
  try {
    const db = await openCache();
    if (signal?.aborted) return;
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      let result: T | undefined;
      const abort = () => {
        try { tx.abort(); } catch (error) {
          // Completion can already be queued when the selection changes.
          if (!(error instanceof DOMException) || error.name !== 'InvalidStateError') throw error;
        }
      };
      signal?.addEventListener('abort', abort, { once: true });
      tx.oncomplete = () => {
        signal?.removeEventListener('abort', abort);
        resolve(result);
      };
      tx.onabort = () => {
        signal?.removeEventListener('abort', abort);
        reject(tx.error);
      };
      run(tx.objectStore('files'), (value) => { result = value; });
    });
  } catch {
    // IndexedDB may be unavailable or full. The network file remains usable.
    return undefined;
  }
}

export function clearOtherNoteAccounts(uid: string | null) {
  return cache<void>((store) => {
    const request = store.openKeyCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || (auth.getUser()?.id ?? null) !== uid) return;
      const [owner] = cursor.primaryKey as [string, string];
      if (owner !== uid) store.delete(cursor.primaryKey);
      cursor.continue();
    };
  });
}

export function evictNoteDoc(uid: string, fileIds: readonly string[]) {
  return cache<void>((store) => {
    if (auth.getUser()?.id !== uid) return;
    for (const fileId of fileIds) store.delete([uid, fileId]);
  });
}

export function evictNoteFile(uid: string, fileId: string) {
  return evictNoteDoc(uid, [fileId]);
}

function nextUsed() {
  lastUsed = Math.max(Date.now(), lastUsed + 1);
  return lastUsed;
}

function readFile(uid: string, file: NoteFileDto, live: () => boolean, signal: AbortSignal) {
  return cache<ArrayBuffer>((store, result) => {
    if (!live()) return;
    const request = store.get([uid, file.id]);
    request.onsuccess = () => {
      const entry: CachedFile | undefined = request.result;
      if (!live() || !entry) return;
      if (entry.mime !== file.mime || entry.sizeBytes !== file.sizeBytes || entry.bytes.byteLength !== file.sizeBytes) {
        store.delete([uid, file.id]);
        return;
      }
      store.put({ ...entry, used: nextUsed() });
      result(entry.bytes);
    };
  }, signal);
}

function rememberFile(uid: string, file: NoteFileDto, bytes: ArrayBuffer, live: () => boolean, signal: AbortSignal) {
  if (bytes.byteLength !== file.sizeBytes || bytes.byteLength > MAX_BYTES) return;
  return cache<void>((store) => {
    if (!live()) return;
    let count = 1;
    let size = bytes.byteLength;
    const range = IDBKeyRange.bound([uid], [uid, []], false, true);
    // Index keys hold sizes, so eviction does not deserialize all cached documents.
    const request = store.index('usage').openKeyCursor(range, 'prev');
    request.onsuccess = () => {
      if (!live()) return;
      const cursor = request.result;
      if (!cursor) {
        store.put({
          uid, fileId: file.id, bytes, sizeBytes: bytes.byteLength, mime: file.mime, used: nextUsed(),
        } satisfies CachedFile);
        return;
      }
      if ((cursor.primaryKey as [string, string])[1] !== file.id) {
        count += 1;
        size += (cursor.key as [string, number, number])[2];
        if (count > MAX_FILES || size > MAX_BYTES) store.delete(cursor.primaryKey);
      }
      cursor.continue();
    };
  }, signal);
}

function checkNoteSession(uid: string, signal: AbortSignal) {
  const generation = auth.getSessionGeneration();
  const live = () => !signal.aborted && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
  const check = () => {
    if (!live()) throw new DOMException('Obsolete note file selection', 'AbortError');
  };
  return { live, check };
}

async function resolveNoteFile(file: NoteFileDto, signal: AbortSignal, check: () => void) {
  const meta = await apiClient.noteWorkspace.getNoteFileUrl(file.id, signal);
  check();
  if (meta.storage !== file.storage || meta.mime !== file.mime || meta.sizeBytes !== file.sizeBytes) {
    throw new NoteFileError('download');
  }
  return meta;
}

function storageUrl(raw: string | null | undefined) {
  if (!raw || !window.ULEVELP_CONFIG?.supabaseUrl) throw new NoteFileError('download');
  const url = new URL(raw);
  const origin = new URL(window.ULEVELP_CONFIG.supabaseUrl).origin;
  if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password) {
    throw new NoteFileError('download');
  }
  return url;
}

async function readFileResponse(response: Response, expected: number, signal: AbortSignal): Promise<ArrayBuffer> {
  const declared = response.headers.get('Content-Length');
  if (!response.body || (declared !== null && Number(declared) > expected)) {
    await response.body?.cancel();
    throw new NoteFileError('download');
  }
  const output = new Uint8Array(expected);
  const reader = response.body.getReader();
  let used = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      if (used + value.length > expected) throw new NoteFileError('download');
      output.set(value, used);
      used += value.length;
    }
  } finally {
    await reader.cancel();
  }
  if (used !== expected) throw new NoteFileError('download');
  return output.buffer;
}

async function fetchStorageFile(file: NoteFileDto, signal: AbortSignal, check: () => void) {
  for (let attempt = 0; ; attempt++) {
    const meta = await resolveNoteFile(file, signal, check);
    const url = storageUrl(meta.url);
    const response = await fetch(url, {
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal,
    });
    if (response.ok) return readFileResponse(response, file.sizeBytes, signal);
    await response.body?.cancel();
    check();
    if (attempt === 0 && (response.status === 401 || response.status === 403)) continue;
    throw new NoteFileError(response.status === 404 ? 'missing' : 'download');
  }
}

async function driveFile<T>(read: () => Promise<T>, check: () => void) {
  try {
    return await read();
  } catch (error) {
    check();
    if ((error as { status?: number }).status === 404) throw new NoteFileError('missing');
    if (error instanceof NoteFileError) throw error;
    throw new NoteFileError('drive');
  }
}

export async function getNoteDownload(uid: string, file: NoteFileDto, signal: AbortSignal): Promise<URL | { blob: Blob; name: string }> {
  const { check } = checkNoteSession(uid, signal);
  check();
  if (file.storage === 'drive') {
    const meta = await resolveNoteFile(file, signal, check);
    if (!meta.storageKey) throw new NoteFileError('download');
    const url = await driveFile(() => drive.getDownloadUrl(meta.storageKey!, signal), check);
    check();
    return url;
  }
  const name = cleanNoteFileName(file.fileName);
  const response = await apiClient.noteWorkspace.downloadNoteFile(file.id, signal);
  if (!response.ok) {
    await response.body?.cancel();
    throw new NoteFileError(response.status === 404 ? 'missing' : 'download');
  }
  const bytes = await readFileResponse(response, file.sizeBytes, signal);
  check();
  return { blob: new Blob([bytes], { type: 'application/octet-stream' }), name };
}

export async function fetchNoteFileBytes(uid: string, file: NoteFileDto, signal: AbortSignal): Promise<ArrayBuffer> {
  const { live, check } = checkNoteSession(uid, signal);
  check();
  const view = noteFileView(file.mime);
  if (view === 'download' || (view === 'text' && file.sizeBytes > NOTE_TEXT_MAX_BYTES)) {
    throw new NoteFileError('download');
  }
  const hit = await readFile(uid, file, live, signal);
  check();
  if (hit) return hit;
  let bytes: ArrayBuffer;
  try {
    if (file.storage === 'drive') {
      const meta = await resolveNoteFile(file, signal, check);
      const key = meta.storageKey;
      if (!key) throw new NoteFileError('download');
      bytes = await driveFile(async () => {
        const response = await drive.fetchMediaResponse(key, signal);
        return readFileResponse(response, file.sizeBytes, signal);
      }, check);
    } else {
      bytes = await fetchStorageFile(file, signal, check);
    }
    check();
    // Validate before cache writes. Drive references contain user-reported metadata.
    if (view === 'text') decodeNoteText(bytes);
    else if (!matchesNotePreview(file.mime, new Uint8Array(bytes))) {
      throw new Error('File signature mismatch');
    }
  } catch (error) {
    check();
    if ((error as { status?: number }).status === 404 || (error instanceof NoteFileError && error.kind === 'missing')) {
      await evictNoteFile(uid, file.id);
      throw new NoteFileError('missing');
    }
    throw error;
  }
  await rememberFile(uid, file, bytes, live, signal);
  check();
  return bytes;
}
