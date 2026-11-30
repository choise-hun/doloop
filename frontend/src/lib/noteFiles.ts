import { apiClient, type NoteFileDto } from './apiClient';
import { auth } from './auth';
import { drive } from './drive';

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

export async function fetchNoteFileBytes(uid: string, file: NoteFileDto, signal: AbortSignal): Promise<ArrayBuffer> {
  const generation = auth.getSessionGeneration();
  const live = () => !signal.aborted && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation;
  const check = () => {
    if (!live()) throw new DOMException('Obsolete note file selection', 'AbortError');
  };
  check();
  const hit = await readFile(uid, file, live, signal);
  check();
  if (hit) return hit;
  let bytes: ArrayBuffer;
  try {
    for (let attempt = 0; ; attempt += 1) {
      const meta = await apiClient.noteWorkspace.getNoteFileUrl(file.id, signal);
      check();
      if (meta.storage !== file.storage || meta.mime !== file.mime || meta.sizeBytes !== file.sizeBytes) {
        throw new NoteFileError('download');
      }
      if (meta.storage === 'drive' && meta.storageKey) {
        try {
          const blob = await drive.fetchMediaBlob(meta.storageKey, signal);
          check();
          bytes = await blob.arrayBuffer();
        } catch (error) {
          check();
          if ((error as { status?: number }).status === 404) throw new NoteFileError('missing');
          throw new NoteFileError('drive');
        }
        break;
      }
      if (meta.storage !== 'supabase' || !meta.url) throw new NoteFileError('download');
      const url = new URL(meta.url);
      const origin = new URL(window.ULEVELP_CONFIG?.supabaseUrl || '').origin;
      if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password) {
        throw new NoteFileError('download');
      }
      const response = await fetch(url, {
        credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        check();
        if (attempt === 0 && (response.status === 401 || response.status === 403)) continue;
        throw new NoteFileError(response.status === 404 ? 'missing' : 'download');
      }
      bytes = await response.arrayBuffer();
      if (bytes.byteLength !== file.sizeBytes) throw new NoteFileError('download');
      break;
    }
  } catch (error) {
    check();
    if ((error as { status?: number }).status === 404 || (error instanceof NoteFileError && error.kind === 'missing')) {
      await evictNoteFile(uid, file.id);
      throw new NoteFileError('missing');
    }
    throw error;
  }
  check();
  await rememberFile(uid, file, bytes, live, signal);
  check();
  return bytes;
}
