import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, type PracticeLogDto } from '../../lib/apiClient';
import { auth } from '../../lib/auth';
import { communityErrorKey } from '../../lib/community.mts';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { LogCard } from './CommunityParts';
import controls from '../common/controls.module.css';
import styles from './Community.module.css';

type Scope = 'all' | 'following';
const scopes = [
  { key: 'all', id: 'logScopeAll', label: 'community.scopeAll' },
  { key: 'following', id: 'logScopeFollowing', label: 'community.scopeFollowing' },
] as const;

export function PracticeSummaryPanel({ identity }: { identity: string }) {
  const [scope, setScope] = useState<Scope>('all');
  const [logs, setLogs] = useState<PracticeLogDto[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<{
    cursor: string | null;
    message: ReturnType<typeof communityErrorKey>;
  } | null>(null);
  const mounted = useRef(false);
  const sequence = useRef(0);
  const pending = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    sequence.current++;
    pending.current?.abort();
    pending.current = null;
  }, []);

  const load = useCallback(async (selected: Scope, cursor: string | null) => {
    const identityNow = () => `${auth.getUser()?.id ?? ''}:${auth.getSessionGeneration()}`;
    if (!mounted.current || identityNow() !== identity || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const request = ++sequence.current;
    const isCurrent = () => mounted.current && !controller.signal.aborted &&
      request === sequence.current && identityNow() === identity;
    setLoading(true);
    setFailure(null);
    try {
      const page = await apiClient.community.logs(selected, cursor, controller.signal);
      if (!isCurrent()) return;
      setLogs((previous) => cursor ? [...previous, ...page.logs.filter((log) =>
        !previous.some(({ user }) => user.id === log.user.id))] : page.logs);
      setNext(page.next);
    } catch (error) {
      if (isCurrent()) setFailure({ cursor, message: communityErrorKey(error) });
    } finally {
      if (isCurrent()) {
        pending.current = null;
        setLoading(false);
      }
    }
  }, [identity]);

  useEffect(() => {
    mounted.current = true;
    void load(scope, null);
    return () => {
      mounted.current = false;
      cancel();
    };
  }, [cancel, load, scope]);

  function changeScope(selected: Scope) {
    if (scope === selected) return;
    cancel();
    setLogs([]);
    setNext(null);
    setFailure(null);
    setLoading(true);
    setScope(selected);
  }

  return (
    <div id="summaryPane" className={styles.logFeed}>
      <div className={styles.scopeRow} role="group" aria-label={t('community.summaryScopeAria')}>
        {scopes.map(({ key, id, label }) => (
          <button key={key} id={id} type="button" className={styles.chipBtn}
            aria-pressed={scope === key} onClick={() => changeScope(key)}>
            {t(label)}
          </button>
        ))}
      </div>
      {logs.map((log) => <LogCard key={log.user.id} log={log} />)}
      {loading && <p role="status">{t('episode.loading')}</p>}
      {failure && (
        <div>
          <p role="alert" className="msg err">{t(failure.message.key as I18nKey, failure.message.vars)}</p>
          <button type="button" className={controls.ghost} onClick={() => void load(scope, failure.cursor)}>
            {t('episode.retry')}
          </button>
        </div>
      )}
      {!loading && !failure && !logs.length && <p role="status">{t('community.logEmpty')}</p>}
      {next && (
        <div className={styles.summaryMore}>
          <button type="button" className={controls.ghost} aria-disabled={loading || Boolean(failure)}
            onClick={() => { if (!failure) void load(scope, next); }}>
            {t('discover.more')}
          </button>
        </div>
      )}
    </div>
  );
}
