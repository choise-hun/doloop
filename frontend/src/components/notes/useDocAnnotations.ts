import { useEffect, useRef, useState } from 'react';
import { apiClient, type NoteAnnotationDto } from '../../lib/apiClient';
import { auth, type ApiClientError } from '../../lib/auth';
import {
  annotationTooLarge, applyAnnotationOps, emptyAnnotations, invertAnnotationOps, readAnnotations,
  type AnnotationData, type AnnotationOp,
} from '../../lib/annotations.mts';

interface Change {
  forward: AnnotationOp[];
  backward: AnnotationOp[];
}

interface PageEntry {
  base: AnnotationData;
  data: AnnotationData;
  rev: number;
  pending: AnnotationOp[][];
  undo: Change[];
  redo: Change[];
  flight: boolean;
  flushAfterFlight: boolean;
  failed: boolean;
  timer?: number;
}

type FileEntries = Map<string, Map<number, PageEntry>>;

const api = apiClient.noteWorkspace;
const empty = emptyAnnotations();
const SAVE_DELAY = 1200;

function pageEntry(remote?: NoteAnnotationDto): PageEntry {
  const data = remote ? readAnnotations(remote.data) : empty;
  return {
    base: data, data, rev: remote?.rev ?? 0, pending: [], undo: [], redo: [],
    flight: false, flushAfterFlight: false, failed: false,
  };
}

export function useDocAnnotations(uid: string, fileId: string | undefined, page: number, onMissing: (id: string) => void, flushOnExit = true) {
  const files = useRef<FileEntries>(new Map());
  const generation = useRef(auth.getSessionGeneration());
  const [, setTick] = useState(0);
  const [loadFailed, setLoadFailed] = useState<string>();
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [notice, setNotice] = useState<{ fileId: string; page: number; kind: 'limit' | 'merged' }>();
  const changed = () => setTick((tick) => tick + 1);
  const sameSession = () => auth.getUser()?.id === uid &&
    auth.getSessionGeneration() === generation.current;

  useEffect(() => () => {
    // Finish pending writes in their original cache, isolated from any new mount.
    const closing = files.current;
    files.current = new Map();
    for (const [id, pages] of closing) {
      for (const [number, entry] of pages) {
        window.clearTimeout(entry.timer);
        if (flushOnExit && sameSession() && entry.pending.length) void flush(id, number, entry, closing);
        else pages.delete(number);
      }
      if (!pages.size) closing.delete(id);
    }
  }, []);

  useEffect(() => {
    if (!fileId || files.current.has(fileId)) return;
    const controller = new AbortController();
    const live = () => !controller.signal.aborted && sameSession();
    void api.listNoteAnnotations(fileId, controller.signal).then((items) => {
      if (!live()) return;
      files.current.set(fileId, new Map(items.map((item) => [item.page, pageEntry(item)])));
      changed();
    }).catch((error: ApiClientError) => {
      if (!live()) return;
      if (error.status === 404) onMissing(fileId);
      else setLoadFailed(fileId);
    });
    return () => controller.abort();
  }, [fileId, loadAttempt]);

  const flush = async (id: string, number: number, entry: PageEntry, cache = files.current) => {
    const mounted = () => files.current === cache;
    const current = () => sameSession() && cache.get(id)?.get(number) === entry;
    if (!current()) return;
    window.clearTimeout(entry.timer);
    entry.timer = undefined;
    if (!entry.pending.length) return;
    if (entry.flight) {
      entry.flushAfterFlight = true;
      return;
    }
    entry.flight = true;
    entry.failed = false;
    if (mounted()) changed();
    const sent = entry.pending.length;
    const ops = entry.pending.slice(0, sent).flat();
    let hadConflict = false;
    try {
      for (;;) {
        const payload = applyAnnotationOps(entry.base, ops);
        if (annotationTooLarge(payload)) throw { status: 413 };
        try {
          // An empty PUT still checks rev. The existing DELETE endpoint cannot
          // protect a concurrent addition when the last local mark is erased.
          const remote = await api.putNoteAnnotation(id, number, payload, entry.rev);
          if (!current()) return;
          entry.base = readAnnotations(remote.data);
          entry.rev = remote.rev;
          entry.pending.splice(0, sent);
          entry.data = applyAnnotationOps(entry.base, entry.pending.flat());
          if (hadConflict && mounted()) setNotice({ fileId: id, page: number, kind: 'merged' });
          break;
        } catch (error) {
          if (!current()) return;
          const e = error as ApiClientError;
          if (e.status !== 409 || e.code !== 'NOTE_REV_CONFLICT' || hadConflict) throw error;
          hadConflict = true;
          const fresh = (await api.listNoteAnnotations(id)).find((item) => item.page === number);
          if (!current()) return;
          entry.base = fresh ? readAnnotations(fresh.data) : empty;
          entry.rev = fresh?.rev ?? 0;
          entry.data = applyAnnotationOps(entry.base, entry.pending.flat());
          if (mounted()) changed();
        }
      }
    } catch (error) {
      if (!current()) return;
      const status = (error as ApiClientError).status;
      if (status === 413) {
        entry.pending.splice(sent - 1, 1);
        entry.data = applyAnnotationOps(entry.base, entry.pending.flat());
        entry.undo = [];
        entry.redo = [];
        if (mounted()) {
          setNotice({ fileId: id, page: number, kind: 'limit' });
          if (entry.pending.length) schedule(id, number, entry);
        } else if (entry.pending.length) {
          entry.flushAfterFlight = true;
        }
      } else {
        entry.failed = true;
        if (status === 404 && mounted()) onMissing(id);
      }
    } finally {
      entry.flight = false;
      const again = entry.flushAfterFlight;
      entry.flushAfterFlight = false;
      const stillCurrent = current();
      if (stillCurrent && mounted()) changed();
      if (stillCurrent && again && !entry.failed && entry.pending.length) {
        void flush(id, number, entry, cache);
      } else if (!mounted()) {
        const pages = cache.get(id);
        pages?.delete(number);
        if (!pages?.size) cache.delete(id);
      }
    }
  };

  const schedule = (id: string, number: number, entry: PageEntry) => {
    window.clearTimeout(entry.timer);
    entry.timer = window.setTimeout(() => void flush(id, number, entry), SAVE_DELAY);
  };

  const flushPage = (id = fileId, number = page) => {
    const entry = id ? files.current.get(id)?.get(number) : undefined;
    if (id && entry && !entry.failed) void flush(id, number, entry);
  };

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState !== 'hidden') return;
      for (const [id, pages] of files.current) {
        for (const number of pages.keys()) flushPage(id, number);
      }
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);

  useEffect(() => () => {
    if (flushOnExit) flushPage();
    const previous = fileId ? files.current.get(fileId)?.get(page) : undefined;
    if (previous) {
      previous.undo = [];
      previous.redo = [];
    }
  }, [fileId, page]);

  const pages = fileId ? files.current.get(fileId) : undefined;
  const entry = pages?.get(page);
  const enqueue = (target: PageEntry, ops: AnnotationOp[]) => {
    if (!fileId || !ops.length) return false;
    const data = applyAnnotationOps(target.data, ops);
    if (annotationTooLarge(data)) {
      setNotice({ fileId, page, kind: 'limit' });
      return false;
    }
    target.data = data;
    target.pending.push(ops);
    target.failed = false;
    schedule(fileId, page, target);
    changed();
    return true;
  };
  const edit = (ops: AnnotationOp[]) => {
    if (!pages) return false;
    const target = pages.get(page) ?? pageEntry();
    const backward = invertAnnotationOps(target.data, ops);
    if (!backward.length || !enqueue(target, ops)) return false;
    pages.set(page, target);
    target.undo = [...target.undo.slice(-49), { forward: ops, backward }];
    target.redo = [];
    return true;
  };
  const history = (direction: 'undo' | 'redo') => {
    if (!entry) return;
    const stack = entry[direction];
    const record = stack[stack.length - 1];
    if (record && enqueue(entry, direction === 'undo' ? record.backward : record.forward)) {
      stack.pop();
      entry[direction === 'undo' ? 'redo' : 'undo'].push(record);
    }
  };
  const status: 'failed' | 'saving' | 'saved' | 'idle' =
    entry?.failed ? 'failed' : entry?.pending.length ? 'saving' : entry?.rev ? 'saved' : 'idle';
  return {
    data: entry?.data ?? empty,
    ready: Boolean(pages),
    status,
    loadFailed: Boolean(fileId && loadFailed === fileId),
    notice: notice?.fileId === fileId && notice?.page === page ? notice.kind : undefined,
    dismiss: () => setNotice(undefined),
    retry: () => {
      if (fileId && entry?.failed) void flush(fileId, page, entry);
      else { setLoadFailed(undefined); setLoadAttempt((attempt) => attempt + 1); }
    },
    flushPage,
    discard: (id: string) => {
      for (const item of files.current.get(id)?.values() ?? []) window.clearTimeout(item.timer);
      files.current.delete(id);
    },
    edit,
    canUndo: Boolean(entry?.undo.length),
    canRedo: Boolean(entry?.redo.length),
    undo: () => history('undo'),
    redo: () => history('redo'),
  };
}
