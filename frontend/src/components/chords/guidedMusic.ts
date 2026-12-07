import { CT, GE, type BoardNote, type Voicing } from '../../lib/musicEngine';
import type { DiagramNote } from './ChordDiagrams';
import { roundTrip, scaleSequence, toneSequence } from './practiceNotes';
import type { PracticeId, PracticePreferences } from './practicePreferences';

export const qualities = ['maj7', '7', 'm7', 'm7b5', 'dim7'] as const;
export const tempos: Record<PracticeId, { min: number; max: number; initial: string }> = {
  scale: { min: 30, max: 220, initial: '90' },
  tf: { min: 30, max: 220, initial: '90' },
  tone: { min: 40, max: 200, initial: '80' },
  ds: { min: 30, max: 200, initial: '75' },
};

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

const boardNote = (note: BoardNote): DiagramNote => ({ ...note, cls: note.isRoot ? 'root' : 'guide' });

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
        return { s: 0, f: pitch, pitch, deg: degree, cls: degree === 'R' ? 'root' : 'guide' };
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
      ...note, s: note.s + shift, cls: note.cls === 'root' ? 'root' : 'guide',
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
    const notes = toneSequence(keyboard, tuningId, root, toneStart, 3, qualities[quality]);
    return { notes, steps: roundTrip(notes).map(note => [note]), lo: 0, hi: Math.max(12, ...notes.map(note => note.f)) };
  }
  if (id === 'ds') {
    const ds = preferences.doubleStop;
    const pairs = CT.doubleStops({
      rootPc: root, scaleId: ds.scale, interval: ds.interval, pair: ds.stringPair,
      open: tuning.open, lo: 0, hi: tuning.frets,
    });
    const steps = roundTrip(pairs).map(pair => pair.notes.map(boardNote));
    const notes = CT.scaleOnBoard(root, ds.scale, tuning.open, 0, tuning.frets).map(note => ({ ...boardNote(note), ctx: true }));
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
    ...boardNote(note), text: label(note),
    ctx: !!positions && !positions.has(`${note.s}:${note.f}`),
    lowestRoot: form?.notes.some(lowest => lowest.isLowestRoot && lowest.s === note.s && lowest.f === note.f),
  }));
  return { notes, steps: sequence.map(note => [{ ...boardNote(note), text: label(note) }]), lo, hi };
}
