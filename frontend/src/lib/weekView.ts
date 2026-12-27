import { raw } from './security';

export type WeekView = 'letters' | 'bars';
const key = 'ulp:week-view';

export function getWeekView(): WeekView {
  return raw.get(key) === 'bars' ? 'bars' : 'letters';
}

export function setWeekView(value: WeekView): boolean {
  const expected = value === 'bars' ? 'bars' : null;
  raw.set(key, expected ?? '');
  // raw.get treats missing keys and blocked reads alike. Only null confirms deletion.
  try {
    return localStorage.getItem(key) === expected;
  } catch {
    return false;
  }
}
