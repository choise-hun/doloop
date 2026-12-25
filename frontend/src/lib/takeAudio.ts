// DP-2: 저장된 녹음을 브라우저가 읽어 재생 주소와 파형을 만든다(DC_구현명세.md Q5). 서버에는 파형이 없다
import { apiClient, type SessionWithSongDto, type SongDto, type TakeDto } from './apiClient';
import { drive } from './drive';
import { safeAudioUrl } from './security';
import { t } from './i18n.mts';

/** 이보다 큰 파일은 풀지 않고 재생만 한다(압축을 풀면 메모리가 수십 배로 는다) */
const MAX_DECODE_BYTES = 20 * 1024 * 1024;
const DAY_MS = 86_400_000;
/** 서버의 한 번 조회 한도(366일)와 같다 */
const WINDOW_DAYS = 366;

/** 가장 큰 구간을 1로 맞춘 구간별 최댓값. 소리가 없으면 모두 0 */
export function peaksOf(samples: Float32Array, count: number): number[] {
  const peaks = Array.from({ length: count }, (_, i) => {
    let peak = 0;
    const end = Math.floor(((i + 1) * samples.length) / count);
    for (let at = Math.floor((i * samples.length) / count); at < end; at++) peak = Math.max(peak, Math.abs(samples[at]));
    return peak;
  });
  const top = Math.max(...peaks);
  return top > 0 ? peaks.map((peak) => peak / top) : peaks;
}

async function decodePeaks(blob: Blob, count: number): Promise<number[] | null> {
  if (blob.size > MAX_DECODE_BYTES || typeof OfflineAudioContext === 'undefined') return null;
  try {
    const decoded = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await blob.arrayBuffer());
    return peaksOf(decoded.getChannelData(0), count);
  } catch {
    return null; // 이 브라우저가 풀지 못하는 형식이다. 재생은 따로 시도한다
  }
}

/** DP-3: 재생과 따로 파형만 읽는다. 읽지 못하면 null(평평한 선) */
export async function loadPeaks(rawUrl: string, count: number, signal: AbortSignal): Promise<number[] | null> {
  const url = safeAudioUrl(rawUrl);
  if (!url) return null;
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    return await decodePeaks(await response.blob(), count);
  } catch {
    return null;
  }
}

export interface TakeAudio {
  src: string;
  /** 읽지 못했으면 null(평평한 선) */
  peaks: number[] | null;
}

/** src가 blob:이면 다 쓴 뒤 URL.revokeObjectURL로 푼다 */
export async function loadTakeAudio(take: TakeDto, count: number, signal: AbortSignal): Promise<TakeAudio> {
  let blob: Blob;
  if (take.storage === 'drive') {
    blob = await drive.fetchMediaBlob(take.storageKey, signal);
  } else {
    const issued = await apiClient.takes.getUrl(take.id);
    signal.throwIfAborted();
    const url = issued?.url ? safeAudioUrl(issued.url) : '';
    if (!url) throw new Error(t('record.cannotGetPlayUrl'));
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(String(response.status));
      blob = await response.blob();
    } catch {
      signal.throwIfAborted();
      return { src: url, peaks: null }; // 파일을 읽지 못해도 주소로 재생은 해 본다
    }
  }
  const peaks = await decodePeaks(blob, count);
  signal.throwIfAborted();
  return { src: URL.createObjectURL(blob), peaks };
}

/** 가장 먼저 만든 곡부터 오늘까지를 서버 한도에 맞춰 나눈 [from, to] 목록 */
export function takeWindows(songs: Pick<SongDto, 'createdAt' | 'lastDate'>[], today: string): [string, string][] {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const last = Date.parse(today);
  // 만든 시각은 UTC라 현지 날짜보다 하루 늦을 수 있다
  const starts = songs.flatMap((song) => [Date.parse(song.createdAt || '') - DAY_MS, Date.parse(song.lastDate || '')])
    .filter((ms) => Number.isFinite(ms) && ms <= last);
  let from = starts.length ? Math.min(...starts) : last - (WINDOW_DAYS - 1) * DAY_MS;
  const windows: [string, string][] = [];
  while (from <= last) {
    const to = Math.min(from + (WINDOW_DAYS - 1) * DAY_MS, last);
    windows.push([day(from), day(to)]);
    from = Math.floor(to / DAY_MS) * DAY_MS + DAY_MS;
  }
  return windows;
}

/** 곡 id → 녹음 시각 순 테이크 */
export function takesBySong(sessions: Pick<SessionWithSongDto, 'songId' | 'takes'>[]): Map<string, TakeDto[]> {
  const map = new Map<string, TakeDto[]>();
  for (const session of sessions) map.set(session.songId, [...(map.get(session.songId) ?? []), ...(session.takes ?? [])]);
  for (const takes of map.values()) takes.sort((x, y) => Date.parse(x.recordedAt) - Date.parse(y.recordedAt));
  return map;
}

export async function loadSongTakes(songs: SongDto[], today: string): Promise<Map<string, TakeDto[]>> {
  if (songs.length === 0) return new Map();
  const parts = await Promise.all(takeWindows(songs, today).map(([from, to]) => apiClient.sessions.list({ from, to, today })));
  return takesBySong(parts.flatMap((part) => part.sessions));
}
