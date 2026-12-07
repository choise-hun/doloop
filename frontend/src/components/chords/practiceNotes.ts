import type { DiagramNote } from './ChordDiagrams';
import { CT, type BoardNote, type TuningId } from '../../lib/musicEngine';

export function roundTrip<T>(ascending: T[]): T[] {
  return ascending.concat(ascending.slice(1, -1).reverse());
}

export function toneSequence(
  isKeyboard: boolean, selectedTuning: TuningId, toneRoot: number, toneStart: number, toneNear: number, toneQ: string,
): Array<DiagramNote & { pitch: number }> {
  if (isKeyboard) {
    const quality = CT.QBY[toneQ];
    return [...Array(8)].map((_, index) => {
      const slot = (toneStart + index) % 4;
      const pitch = 48 + toneRoot + quality.iv[slot] + Math.floor((toneStart + index) / 4) * 12;
      return { s: 0, f: pitch, pitch, slot, deg: quality.deg[slot], cls: slot === 0 ? 'root' : 'guide' };
    });
  }
  if (selectedTuning !== 'g6') {
    const tuning = CT.TUNING_BY[selectedTuning];
    const quality = CT.QBY[toneQ];
    const candidates: Array<Array<{ s: number; f: number; pitch: number; slot: number; deg: string; cls: string }>> = [];
    for (let fret = 0; fret <= tuning.frets; fret++) {
      if (CT.pc(tuning.open[0] + fret) !== CT.pc(toneRoot + quality.iv[toneStart])) continue;
      let previous = tuning.open[0] + fret - 1;
      const notes = tuning.open.flatMap((open, s) => [0, 1].map((offset) => {
        const slot = (toneStart + s * 2 + offset) % 4;
        let pitch = previous + 1;
        while (CT.pc(pitch) !== CT.pc(toneRoot + quality.iv[slot])) pitch++;
        previous = pitch;
        return { s, f: pitch - open, pitch, slot, deg: quality.deg[slot], cls: slot === 0 ? 'root' : 'guide' };
      }));
      if (notes.every((n) => n.f >= 0 && n.f <= tuning.frets)) candidates.push(notes);
    }
    candidates.sort((a, b) => Math.abs(a[0].f - toneNear) - Math.abs(b[0].f - toneNear));
    return candidates[0] || [];
  }
  const base = CT.arpeggio2nps(toneRoot, toneStart, toneNear);
  return CT.arpeggioAs(base, toneQ);
}

export function scaleSequence(
  isKeyboard: boolean, scCurrentKey: ReturnType<typeof CT.scaleInfo>, scType: string,
  scRange: 'oct' | 'pos', scTuning: (typeof CT.TUNING_BY)[TuningId], scWinLo: number, scWinHi: number,
  scActiveForm: { notes: BoardNote[] } | null,
): BoardNote[] {
  if (isKeyboard) {
    const notes = scCurrentKey.notes;
    const up: BoardNote[] = [];
    for (let pitch = 48 + scCurrentKey.root; pitch <= 48 + scCurrentKey.root + (scRange === 'oct' ? 12 : 24); pitch++) {
      const meta = notes.find((n) => n.pc === CT.pc(pitch));
      if (meta) up.push({ s: 0, f: pitch, pitch, deg: meta.deg, name: meta.name, isRoot: meta.iv === 0 });
    }
    return roundTrip(up);
  }
  if (scActiveForm) {
    return CT.scaleBlockSeq(scActiveForm.notes);
  }
  const all = CT.scaleOnBoard(scCurrentKey.root, scType, scTuning.open, scWinLo, scWinHi);
  if (!all.length) return [];
  let pitches = [...new Set(all.map((n) => n.pitch))].sort((a, b) => a - b);
  if (scRange === 'oct') {
    const r = pitches.find((p) => CT.pc(p) === scCurrentKey.root);
    if (r != null && pitches.includes(r + 12)) {
      pitches = pitches.filter((p) => p >= r && p <= r + 12);
    }
  }
  let prev: BoardNote | null = null;
  const up = pitches.map((p) => {
    const cands = all.filter((n) => n.pitch === p);
    const previous = prev;
    const pick = previous
      ? cands.reduce((a, b) =>
          Math.abs(b.f - previous.f) + 0.6 * Math.abs(b.s - previous.s) <
          Math.abs(a.f - previous.f) + 0.6 * Math.abs(a.s - previous.s)
            ? b
            : a
        )
      : cands.reduce((a, b) => (b.s < a.s ? b : a));
    prev = pick;
    return pick;
  });
  return roundTrip(up);
}
