import { useLayoutEffect, useRef } from 'react';
import { auth, useAuth } from '../../lib/auth';
import { apiClient } from '../../lib/apiClient';
import { getLocalTodayStr } from '../../lib/progressions';

function newRun(date: string) {
  return { id: crypto.randomUUID(), date, elapsed: 0, saved: 0 };
}

function recorder(uid: string, generation: number) {
  let current = newRun(getLocalTodayStr());
  const pending = new Set([current]);
  let previous = performance.now();
  let checkpoint = 0;

  function flush() {
    if (auth.getSessionGeneration() !== generation || auth.getSession()?.user?.id !== uid) return;
    checkpoint = current.elapsed;
    for (const run of pending) {
      const seconds = Math.min(86400, Math.floor(run.elapsed / 1000));
      if (seconds <= run.saved) {
        if (run !== current) pending.delete(run);
        continue;
      }
      void apiClient.instrumentPractice.save(run.id, run.date, seconds).then(() => {
        run.saved = Math.max(run.saved, seconds);
        if (run !== current && run.saved >= Math.floor(run.elapsed / 1000)) pending.delete(run);
      }, () => {
        // Keep the cumulative value for the next checkpoint, including a failed midnight save.
        pending.add(run);
      });
    }
  }

  function tick() {
    const now = performance.now();
    let delta = Math.min(2000, Math.max(0, now - previous));
    previous = now;
    const wall = new Date();
    const date = getLocalTodayStr(wall);
    if (date !== current.date) {
      const sinceMidnight = wall.getTime() - wall.setHours(0, 0, 0, 0);
      current.elapsed += Math.max(0, delta - sinceMidnight);
      delta = Math.min(delta, sinceMidnight);
      current = newRun(date);
      pending.add(current);
      flush();
    }
    current.elapsed += delta;
    if (current.elapsed - checkpoint >= 30000) flush();
  }

  let timer: number | undefined;
  function send() {
    if (timer !== undefined) tick();
    flush();
  }
  const visibility = () => { if (document.hidden) send(); };
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', send);

  return {
    setPlaying(playing: boolean) {
      if (!playing) {
        if (timer !== undefined) {
          clearInterval(timer);
          send();
          timer = undefined;
        }
        return;
      }
      previous = performance.now();
      tick();
      timer = window.setInterval(tick, 1000);
    },
    dispose() {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', send);
      clearInterval(timer);
      send();
    },
  };
}

// One recorder survives stop/start, but never a screen or account change.
export function usePracticeRun(playing: boolean) {
  const uid = useAuth().user?.id;
  const generation = auth.getSessionGeneration();
  const ref = useRef<ReturnType<typeof recorder>>();
  useLayoutEffect(() => {
    if (!uid) return;
    const run = recorder(uid, generation);
    ref.current = run;
    return () => {
      ref.current = undefined;
      run.dispose();
    };
  }, [uid, generation]);

  useLayoutEffect(() => {
    ref.current?.setPlaying(playing);
  }, [uid, generation, playing]);
}
