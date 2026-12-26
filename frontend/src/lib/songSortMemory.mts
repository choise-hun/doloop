import type { SongSortMode } from './songOrder.mts';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const modes = new Set<SongSortMode>(['title', 'added_asc', 'added_desc', 'recent', 'stale']);

function decode(raw: string | null) {
  const result = new Map<string, SongSortMode>();
  if (!raw) return result;
  try {
    const data = JSON.parse(raw);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [id, value] of Object.entries(data)) {
        if (modes.has(value as SongSortMode)) result.set(id, value as SongSortMode);
      }
    }
  } catch {
    // 깨진 JSON은 기억이 없는 것으로 본다.
  }
  return result;
}

export function readSongSort(uid: string | null, storage?: Store) {
  if (!uid) return decode(null);
  try {
    return decode((storage ?? localStorage).getItem('ulp:song-sort:' + uid));
  } catch {
    return decode(null);
  }
}

export function writeSongSort(uid: string, id: string, mode: SongSortMode,
  categories: ReadonlySet<string> | null, storage?: Store) {
  const key = 'ulp:song-sort:' + uid;
  try {
    const store = storage ?? localStorage;
    const next = decode(store.getItem(key));
    if (mode === 'custom') next.delete(id);
    else next.set(id, mode);
    if (categories) {
      for (const folder of next.keys()) {
        if (folder !== '__all' && folder !== '__uncategorized' && !categories.has(folder)) next.delete(folder);
      }
    }
    store.setItem(key, JSON.stringify(Object.fromEntries(next)));
    return true;
  } catch {
    return false; // 화면 상태는 저장 성공 여부와 무관하게 유지한다.
  }
}
