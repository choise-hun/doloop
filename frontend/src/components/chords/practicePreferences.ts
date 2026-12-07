import { t, type I18nKey } from '../../lib/i18n.mts';
import type { DoubleStopIntervalId } from '../../lib/musicEngine';

export type Instrument = 'guitar' | 'bass' | 'keyboard';
export type PracticeId = 'scale' | 'tf' | 'tone' | 'ds';
export type Group = 'basics' | 'advanced';
export type GroupEntry = { id: PracticeId; enabled: boolean };

export interface PracticePreferences {
  instrument: Instrument;
  tunings: { guitar: 'g6' | 'g7'; bass: 'b4' | 'b5' | 'b6' };
  groups: Record<Group, GroupEntry[]>;
  scale: {
    label: 'deg' | 'name' | 'none';
    hand: 'right' | 'left';
    range: 'oct' | 'pos';
    rootOnly: boolean;
    cagedBlock: number;
    npsPosition: number;
  };
  tf: { kind: 'major' | 'minor' };
  doubleStop: {
    scale: string;
    interval: DoubleStopIntervalId;
    stringPair: [number, number];
  };
}

export interface Snapshot {
  revision: number;
  preferences: PracticePreferences;
}

export const defaultPreferences: PracticePreferences = {
  instrument: 'guitar',
  tunings: { guitar: 'g6', bass: 'b4' },
  groups: {
    basics: [{ id: 'scale', enabled: true }, { id: 'tf', enabled: true }],
    advanced: [{ id: 'tone', enabled: true }, { id: 'ds', enabled: true }],
  },
  scale: { label: 'deg', hand: 'right', range: 'oct', rootOnly: false, cagedBlock: 1, npsPosition: 1 },
  tf: { kind: 'major' },
  doubleStop: { scale: 'major', interval: '3rd', stringPair: [4, 5] },
};

const groupKeys: Record<Group, I18nKey> = { basics: 'guided.basics', advanced: 'guided.advanced' };
const practiceKeys: Record<PracticeId, I18nKey> = { scale: 'guided.scale', tf: 'guided.tf', tone: 'guided.tone', ds: 'guided.doubleStop' };

export const groupName = (id: Group) => t(groupKeys[id]);
export const practiceName = (id: PracticeId) => t(practiceKeys[id]);

const supported: Record<Instrument, readonly PracticeId[]> = {
  guitar: ['scale', 'tf', 'tone', 'ds'],
  bass: ['scale', 'tone'],
  keyboard: ['scale', 'tf', 'tone'],
};

export function supports(instrument: Instrument, id: PracticeId): boolean {
  return supported[instrument].includes(id);
}

export function groupOrder(preferences: PracticePreferences, group: Group): PracticeId[] {
  return preferences.groups[group].filter(({ id, enabled }) => enabled && supports(preferences.instrument, id))
    .map(({ id }) => id);
}

export function samePreferences(left: PracticePreferences, right: PracticePreferences): boolean {
  // PostgreSQL JSONB can return object keys in a different order.
  const sortKeys = (_key: string, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  };
  return left === right || JSON.stringify(left, sortKeys) === JSON.stringify(right, sortKeys);
}
