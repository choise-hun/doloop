import { CT, GE, type BoardNote, type Voicing } from '../../lib/musicEngine';
import type { DiagramNote } from './ChordDiagrams';
import { roundTrip, scaleSequence, toneSequence } from './practiceNotes';
import type { PracticeId, PracticePreferences } from './practicePreferences';

export const qualities = ['maj7', '7', 'm7', 'm7b5', 'dim7'] as const;
/** DP-1: 모든 연습이 같은 범위를 쓴다(사용자 결정 2026-12-25) */
export const BPM_RANGE = { min: 30, max: 220, step: 4 } as const;
export const initialBpm: Record<PracticeId, string> = { scale: '90', tf: '90', tone: '80', ds: '75' };

export const validBpm = (value: string) =>
  /^\d+$/.test(value) && Number(value) >= BPM_RANGE.min && Number(value) <= BPM_RANGE.max;

/** − / + 한 번. 잘못 적은 값에서는 가까운 범위 끝이나 초깃값에서 시작한다 */
export function stepBpm(value: string, direction: 1 | -1, fallback: string): string {
  const from = Number.isFinite(parseFloat(value)) ? Math.round(parseFloat(value)) : Number(fallback);
  return String(Math.max(BPM_RANGE.min, Math.min(BPM_RANGE.max, from + direction * BPM_RANGE.step)));
}

/** 5도권 칸 순서 */
export const FIFTHS: readonly number[] = Array.from({ length: 12 }, (_, index) => CT.pc(index * 7));

export type Position = { id: PracticeId; root: number; rootsDone: number; quality: number };
export type MusicFrame = {
  steps: DiagramNote[][];
  notes: DiagramNote[];
  lo: number;
  hi: number;
  chordNames?: string[];
};

export function nextPosition(current: Position, order: PracticeId[], startRoot: number): Position {
  if (current.id === 'tone' && current.quality < qualities.length - 1) {
    return { ...current, quality: current.quality + 1 };
  }
  if (current.rootsDone < 11) {
    return { ...current, root: CT.pc(current.root + 7), quality: 0, rootsDone: current.rootsDone + 1 };
  }
  const id = order[(order.indexOf(current.id) + 1) % order.length];
  return { id, root: startRoot, rootsDone: 0, quality: 0 };
}

/** 근음 / 가이드톤(3도·7도) / 그 밖. dim7의 7도는 장6도와 같은 9반음이라 코드톤일 때만 7도로 본다 */
export function noteClass(pitch: number, root: number, sevenths: readonly number[] = [10, 11]): string {
  const interval = CT.pc(pitch - root);
  if (interval === 0) return 'root';
  return interval === 3 || interval === 4 || sevenths.includes(interval) ? 'guide' : 'other';
}
const boardNote = (note: BoardNote, root: number): DiagramNote => ({ ...note, cls: noteClass(note.pitch, root) });

export function tuningFor(preferences: PracticePreferences) {
  return preferences.tunings[preferences.instrument === 'bass' ? 'bass' : 'guitar'];
}

export function searchGuided251(preferences: PracticePreferences) {
  const { kind } = preferences.tf;
  if (preferences.instrument === 'keyboard') {
    const chordTypes = kind === 'major' ? ['m7', '7', 'maj7'] : ['m7b5', '7', 'm7'];
    return Array.from({ length: 12 }, (_, key) => [2, 7, 0].map((offset, index) => {
      const root = CT.pc(key + offset);
      const q = chordTypes[index];
      const notes = GE.CH[q].map((degree): DiagramNote => {
        const pitch = 48 + root + GE.DEG[degree][0];
        return { s: 0, f: pitch, pitch, deg: degree, cls: noteClass(pitch, root) };
      });
      return { name: GE.chordName(root, q), notes };
    }));
  }
  // Standard six-string voicings also fit the upper six strings of g7.
  const shift = preferences.tunings.guitar === 'g7' ? 1 : 0;
  const results: Array<{ key: number; paths: Array<{ chords: Voicing[] }> }> = GE.search251({
    kind, lo: 5, hi: 8, perKey: 1, needGuide: 2, outsideMax: 2, pent: { root: 9, type: 'min' },
  });
  return results.map(({ paths }) => (paths[0]?.chords ?? []).map(chord => ({
    name: chord.name,
    notes: chord.notes.map(note => ({
      ...note, s: note.s + shift, cls: note.cls === 'root' ? 'root' : note.cls === '3' || note.cls === '7' ? 'guide' : 'other',
    })),
  })));
}

export function practiceFrame(
  position: Position, preferences: PracticePreferences, scaleId: string, toneStart: number,
  paths: ReturnType<typeof searchGuided251> | null,
): MusicFrame {
  const { id, root, quality } = position;
  const tuningId = tuningFor(preferences);
  const tuning = CT.TUNING_BY[tuningId];
  const keyboard = preferences.instrument === 'keyboard';
  if (id === 'tf') {
    const chords = paths?.[root] ?? [];
    const steps = chords.map(chord => chord.notes);
    return { steps, notes: steps[0] ?? [], lo: 0, hi: 12, chordNames: chords.map(chord => chord.name) };
  }
  if (id === 'tone') {
    const notes = toneSequence(keyboard, tuningId, root, toneStart, 3, qualities[quality])
      .map(note => ({ ...note, cls: noteClass(note.pitch, root, [9, 10, 11]) }));
    return { notes, steps: roundTrip(notes).map(note => [note]), lo: 0, hi: Math.max(12, ...notes.map(note => note.f)) };
  }
  if (id === 'ds') {
    const ds = preferences.doubleStop;
    const pairs = CT.doubleStops({
      rootPc: root, scaleId: ds.scale, interval: ds.interval, pair: ds.stringPair,
      open: tuning.open, lo: 0, hi: tuning.frets,
    });
    // 칠 두 음은 근음과 짝 음으로만 나누고, 나머지 스케일 음은 옅게 둔다
    const pairNote = (note: BoardNote): DiagramNote => ({ ...note, cls: note.isRoot ? 'root' : 'other' });
    const steps = roundTrip(pairs).map(pair => pair.notes.map(pairNote));
    const played = new Set(steps.flat().map(note => `${note.s}:${note.f}`));
    const notes = CT.scaleOnBoard(root, ds.scale, tuning.open, 0, tuning.frets)
      .map(note => ({ ...pairNote(note), ctx: !played.has(`${note.s}:${note.f}`) }));
    return { steps, notes, lo: 0, hi: tuning.frets };
  }

  const settings = preferences.scale;
  const info = CT.scaleInfo(root, scaleId);
  const nps = CT.nps3Supported(scaleId, tuningId);
  const blocks = !keyboard && !['harmMinor', 'melMinor'].includes(scaleId) && settings.cagedBlock
    ? CT.scaleBlocks(root, scaleId, tuning.open, tuning.frets) : [];
  const form = blocks.find(block => block.blockId === settings.cagedBlock) ?? blocks[0] ??
    (!keyboard && nps && settings.npsPosition ? CT.scaleNps3(root, scaleId, tuningId, settings.npsPosition) : null);
  const lo = form ? Math.max(0, Math.min(tuning.frets - 12, form.lo - 1)) : 0;
  const hi = Math.min(tuning.frets, lo + 12);
  const sequence = scaleSequence(keyboard, info, scaleId, settings.range, tuning, lo, hi, form);
  const positions = form ? new Set(form.notes.map(note => `${note.s}:${note.f}`)) : null;
  const label = (note: BoardNote) => settings.label === 'deg' ? note.deg : settings.label === 'name' ? note.name : '';
  const notes = (keyboard ? sequence : CT.scaleOnBoard(root, scaleId, tuning.open, lo, hi)).map(note => ({
    ...boardNote(note, root), text: label(note),
    ctx: !!positions && !positions.has(`${note.s}:${note.f}`),
    lowestRoot: form?.notes.some(lowest => lowest.isLowestRoot && lowest.s === note.s && lowest.f === note.f),
  }));
  return { notes, steps: sequence.map(note => [{ ...boardNote(note, root), text: label(note) }]), lo, hi };
}
