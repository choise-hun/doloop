import { t } from '../../lib/i18n.mts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { auth, type ApiClientError } from '../../lib/auth';
import {
  defaultPreferences, samePreferences, type PracticePreferences, type Snapshot,
} from './practicePreferences';

const endpoint = '/api/v1/me/instrument-practice-settings';
const initial: Snapshot = { revision: 0, preferences: defaultPreferences };

type Edit = { preferences: PracticePreferences; revision: number };
type SaveIssue =
  | { type: 'conflict'; server: Snapshot }
  | { type: 'uncertain'; submitted: Edit }
  | { type: 'invalid'; field?: string; message: string }
  | { type: 'error'; message: string };

export function usePracticeSettings({
  uid, generation, restored, accessToken, onApply, onSaved,
}: {
  uid: string | null; generation: number; restored: boolean; accessToken?: string;
  onApply: (preferences: PracticePreferences) => void;
  /** `적용`이 끝났을 때. 서버 값이 그대로여도 부른다 */
  onSaved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [issue, setIssue] = useState<SaveIssue | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [unauthorized, setUnauthorized] = useState(false);

  const entryHash = useRef(window.location.hash);
  const applied = useRef(initial);
  const editRef = useRef<Edit | null>(null);
  const issueRef = useRef<SaveIssue | null>(null);
  const openRef = useRef(false);
  const busy = useRef(false);
  const blockedToken = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const apply = useCallback((snapshot: Snapshot) => {
    if (!samePreferences(applied.current.preferences, snapshot.preferences)) onApply(snapshot.preferences);
    applied.current = snapshot;
  }, [onApply]);

  function updateEdit(next: Edit | null) {
    editRef.current = next;
    setEdit(next);
  }

  function updateIssue(next: SaveIssue | null) {
    issueRef.current = next;
    setIssue(next);
  }

  const isSessionCurrent = useCallback(() =>
    auth.getSessionGeneration() === generation && (auth.getUser()?.id ?? null) === uid
    && window.location.hash === entryHash.current, [generation, uid]);

  const run = useCallback(async (
    controller: AbortController, input?: Edit,
  ): Promise<Snapshot> => {
    const end = new AbortController();
    const abort = () => end.abort();
    controller.signal.addEventListener('abort', abort, { once: true });
    const timer = window.setTimeout(abort, 10_000);
    try {
      const result = await new Promise<Snapshot>((resolve, reject) => {
        end.signal.addEventListener('abort', () => reject(new Error(t('guided.timeout'))), { once: true });
        if (controller.signal.aborted) {
          abort();
          return;
        }
        auth.apiFetch<Snapshot>(endpoint, {
          signal: end.signal,
          ...(input && { method: 'PUT', body: JSON.stringify({ expectedRevision: input.revision, preferences: input.preferences }) }),
        }).then(resolve, reject);
      });
      if (!Number.isInteger(result?.revision) || !result?.preferences) throw new Error(t('guided.badResponse'));
      return result;
    } finally {
      window.clearTimeout(timer);
      controller.signal.removeEventListener('abort', abort);
    }
  }, []);

  const invalidateAccount = useCallback(() => {
    blockedToken.current = auth.getSession()?.access_token ?? '';
    setUnauthorized(true);
    updateEdit(null);
    updateIssue(null);
    setOverwrite(false);
    apply(initial);
  }, [apply]);

  const refresh = useCallback(async (mode: 'observe' | 'latest' | 'keep' = 'observe') => {
    if (!uid || !restored || busy.current || blockedToken.current !== null || !isSessionCurrent()) return;
    if (!navigator.onLine) {
      setLookupFailed(true);
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const active = () => request.current === controller && !controller.signal.aborted && isSessionCurrent();
    setLoading(true);
    try {
      const snapshot = await run(controller);
      if (!active()) return;
      setLookupFailed(false);
      const currentEdit = editRef.current;
      if (!openRef.current || !currentEdit || mode === 'latest') {
        apply(snapshot);
        if (openRef.current) updateEdit(snapshot);
        updateIssue(null);
        setOverwrite(false);
      } else if (mode === 'keep') {
        updateEdit({ ...currentEdit, revision: snapshot.revision });
        updateIssue(null);
        setOverwrite(true);
      } else if (snapshot.revision !== currentEdit.revision && issueRef.current?.type !== 'uncertain') {
        updateIssue({ type: 'conflict', server: snapshot });
      }
    } catch (error) {
      if (!active()) return;
      if ((error as ApiClientError).status === 401) invalidateAccount();
      else setLookupFailed(true);
    } finally {
      if (active()) setLoading(false);
    }
  }, [apply, invalidateAccount, isSessionCurrent, restored, run, uid]);

  useEffect(() => {
    void refresh();
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    const connected = () => { setOnline(true); void refresh(); };
    const disconnected = () => setOnline(false);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    return () => {
      request.current?.abort();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', disconnected);
    };
  }, [refresh]);

  useEffect(() => {
    if (blockedToken.current === null || !accessToken || blockedToken.current === accessToken) return;
    blockedToken.current = null;
    setUnauthorized(false);
    void refresh();
  }, [accessToken, refresh]);

  function show() {
    openRef.current = true;
    setOpen(true);
    if (uid) void refresh();
    else if (restored) updateEdit(applied.current);
  }

  useEffect(() => {
    if (restored && !uid && openRef.current && !editRef.current) updateEdit(applied.current);
  }, [restored, uid]);

  function close() {
    if (busy.current) return;
    openRef.current = false;
    setOpen(false);
    updateEdit(null);
    updateIssue(null);
    setOverwrite(false);
  }

  function change(preferences: PracticePreferences) {
    const current = editRef.current;
    if (!current || busy.current) return;
    updateEdit({ ...current, preferences });
    if (issueRef.current?.type === 'invalid') updateIssue(null);
  }

  async function save(retry = false) {
    const current = editRef.current;
    const problem = issueRef.current;
    if (!current || busy.current || !restored || blockedToken.current !== null || !isSessionCurrent()) return;
    if (!uid) {
      apply({ revision: 0, preferences: current.preferences });
      onSaved?.();
      close();
      return;
    }
    if (lookupFailed || loading || !online || problem?.type === 'conflict') return;
    if (problem?.type === 'uncertain' && !retry) return;

    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const active = () => request.current === controller && !controller.signal.aborted && isSessionCurrent();
    busy.current = true;
    setSaving(true);
    updateIssue(null);
    const submitted = problem?.type === 'uncertain' ? problem.submitted : current;
    let checking = problem?.type === 'uncertain';
    try {
      let result: Snapshot | undefined;
      if (checking) {
        const confirmed = await run(controller);
        if (!active()) return;
        if (confirmed.revision !== submitted.revision) {
          if (confirmed.revision === submitted.revision + 1 && samePreferences(confirmed.preferences, submitted.preferences)) {
            result = confirmed;
          } else {
            updateIssue({ type: 'conflict', server: confirmed });
            return;
          }
        }
        checking = false;
      }
      result ??= await run(controller, submitted);
      if (!active()) return;
      apply(result);
      onSaved?.();
      busy.current = false;
      close();
    } catch (error) {
      if (!active()) return;
      const failure = error as ApiClientError;
      const detail = (failure.data as { detail?: Snapshot & { field?: string } } | undefined)?.detail;
      if (failure.status === 401) invalidateAccount();
      else if (checking) updateIssue({ type: 'uncertain', submitted });
      else if (failure.code === 'PRACTICE_SETTINGS_CONFLICT' && detail?.preferences) updateIssue({ type: 'conflict', server: detail });
      else if (failure.status === 400) updateIssue({ type: 'invalid', field: detail?.field, message: failure.message });
      else if (!failure.status || failure.status >= 500) updateIssue({ type: 'uncertain', submitted });
      else updateIssue({ type: 'error', message: failure.message });
    } finally {
      if (active()) {
        busy.current = false;
        setSaving(false);
      }
    }
  }

  return {
    open, edit, loading, saving, online, lookupFailed, issue, overwrite, unauthorized,
    show, close, change, save, refresh,
  };
}
