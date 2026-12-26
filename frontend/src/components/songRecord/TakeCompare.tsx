// DP-2: TRAILS 곡 탭의 처음(A)·최근(B) 테이크 비교. 화면계약_TRAILS기록.md §5.2
import React, { useEffect, useRef, useState } from 'react';
import type { TakeDto } from '../../lib/apiClient';
import { drive } from '../../lib/drive';
import { fmtSec } from '../../lib/community.mts';
import { loadTakeAudio, type TakeAudio } from '../../lib/takeAudio';
import { t } from '../../lib/i18n.mts';
import styles from './TakeCompare.module.css';

export const BARS = 44;
type Slot = 'a' | 'b';

/** 올해는 12.24, 다른 해는 25.12.24 */
export function fmtTrailDay(value: string): string {
  // 날짜만 있는 값은 UTC 자정으로 읽혀 하루 밀릴 수 있어 현지 시각으로 읽는다
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${two(date.getMonth() + 1)}.${two(date.getDate())}`;
  return date.getFullYear() === new Date().getFullYear() ? day : `${two(date.getFullYear() % 100)}.${day}`;
}

/** 같은 날 녹음끼리 구별하도록 시각까지 적는다: 12.24 22:14 */
export function fmtTakeWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${fmtTrailDay(value)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** played는 들은 비율(0~1). 있으면 지난 칸을 진하게 칠한다 */
export function Wave({ peaks, played = 0 }: { peaks: number[] | null; played?: number }): React.ReactElement {
  return (
    <svg className={styles.wave} viewBox={`0 0 ${BARS * 10} 100`} preserveAspectRatio="none" aria-hidden="true" data-wave={peaks ? 'ready' : 'flat'}>
      {Array.from({ length: BARS }, (_, i) => {
        const height = Math.max(4, (peaks?.[i] ?? 0) * 100);
        return <rect key={i} x={i * 10} y={(100 - height) / 2} width="7" height={height} data-played={i / BARS < played || undefined} />;
      })}
    </svg>
  );
}

/** names가 있으면 처음·최근 대신 그 이름을 쓴다(직접 고른 두 테이크) */
export function TakeCompare({ first, recent, names }: { first: TakeDto; recent: TakeDto; names?: [string, string] }): React.ReactElement {
  const [selected, setSelected] = useState<Slot>('b');
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState('');
  const [peaks, setPeaks] = useState<Record<string, number[] | null>>({});
  const audioRef = useRef<HTMLAudioElement>(null);
  const loads = useRef(new Map<string, Promise<TakeAudio>>());
  const control = useRef(new AbortController());
  const playSeq = useRef(0);

  const load = (take: TakeDto): Promise<TakeAudio> => {
    const known = loads.current.get(take.id);
    if (known) return known;
    const { signal } = control.current;
    const pending = loadTakeAudio(take, BARS, signal);
    loads.current.set(take.id, pending);
    pending.then(
      (loaded) => { if (!signal.aborted) setPeaks((prev) => ({ ...prev, [take.id]: loaded.peaks })); },
      () => { if (loads.current.get(take.id) === pending) loads.current.delete(take.id); },
    );
    return pending;
  };

  useEffect(() => {
    const own = new AbortController();
    const cache = new Map<string, Promise<TakeAudio>>();
    const audio = audioRef.current;
    control.current = own;
    loads.current = cache;
    // Drive는 연결돼 있을 때만 미리 읽는다. 펼치기만 했는데 로그인 창이 뜨지 않게 한다
    for (const take of [first, recent]) if (take.storage !== 'drive' || drive.hasCachedToken()) void load(take).catch(() => {});
    return () => {
      own.abort();
      playSeq.current++;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        delete audio.dataset.takeId;
      }
      for (const pending of cache.values()) {
        void pending.then(({ src }) => { if (src.startsWith('blob:')) URL.revokeObjectURL(src); }, () => {});
      }
    };
  }, [first.id, recent.id]);

  const toggle = async (slot: Slot, take: TakeDto) => {
    const audio = audioRef.current;
    if (!audio) return;
    const mine = ++playSeq.current;
    const wasPlaying = !audio.paused;
    audio.pause();
    setError('');
    setBusy(false);
    if (wasPlaying && slot === selected) return;
    setSelected(slot);
    try {
      if (audio.dataset.takeId !== take.id) {
        setTime(0);
        setBusy(true);
        const loaded = await load(take);
        if (mine !== playSeq.current) return;
        audio['src'] = loaded.src;
        audio.dataset.takeId = take.id;
      }
      await audio.play();
    } catch (err: any) {
      if (mine !== playSeq.current || err?.name === 'AbortError') return;
      // 서명 주소가 만료됐을 수 있다. 다음에 누르면 새로 받는다
      loads.current.delete(take.id);
      if (audio.src.startsWith('blob:')) URL.revokeObjectURL(audio.src);
      delete audio.dataset.takeId;
      setError(t('record.playFailed'));
    } finally {
      if (mine === playSeq.current) setBusy(false);
    }
  };

  return (
    <div className={styles.compare}>
      {([['a', names?.[0] ?? t('log.compareFirst'), first], ['b', names?.[1] ?? t('log.compareRecent'), recent]] as const).map(([slot, name, take]) => {
        const on = selected === slot;
        const length = fmtSec(take.durationSec || 0);
        const when = `${name} · ${fmtTakeWhen(take.recordedAt)}`;
        const now = on && busy ? t('record.loading') : on && (playing || time > 0) ? `${fmtSec(time)} / ${length}` : length;
        return (
          <button key={slot} type="button" className={styles.take} data-slot={slot} data-on={on} aria-pressed={on && playing}
            aria-label={`${slot.toUpperCase()} ${when} · ${length} ${t('log.compareListen')}`} onClick={() => void toggle(slot, take)}>
            <span className={styles.key}>{slot.toUpperCase()}</span>
            <Wave peaks={peaks[take.id] ?? null} />
            <small>{when} · {now}</small>
          </button>
        );
      })}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <audio ref={audioRef} preload="none" hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onEnded={() => { setPlaying(false); setTime(0); }} />
    </div>
  );
}
