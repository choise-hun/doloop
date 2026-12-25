// DP-1b ALL 탭 계산 — 화면계약_악기연습실.md §7
import { CT } from '../../lib/musicEngine';
import type { DiagramNote } from './ChordDiagrams';
import { FIFTHS, noteClass } from './guidedMusic';

export const INVERSIONS = [0, 1, 2, 3] as const;

type Placement = { R0: number; frets: number[] };
type PlayableSet = { set: number[]; label: string; placements: Placement[] };
export type MatrixForm = {
  /** 이 전위에서 칠 수 있는 줄 조합과, 그 가운데 고른 것 */
  sets: PlayableSet[];
  setKey: string;
  placements: Placement[];
  place: number;
  /** 칠 수 없으면 빈 배열 */
  notes: DiagramNote[];
};

export const lowestFret = (placement: Placement): number => Math.min(...placement.frets);

/** 전위 4개의 모양. 고른 줄 조합과 가까운 프렛을 우선 쓰고, 그 전위에서 칠 수 없는 조합이면 첫 조합을 쓴다 */
export function matrixForms({ drop, root, quality, span, setKey, near }: {
  drop: string; root: number; quality: string; span: number; setKey: string | null; near: number;
}): MatrixForm[] {
  const structures = CT.dropStructure(drop);
  return INVERSIONS.map((inversion) => {
    const sets: PlayableSet[] = CT.playableSets(drop, inversion, root, span);
    const chosen = sets.find((item) => item.set.join(',') === setKey) ?? sets[0];
    if (!chosen) return { sets, setKey: '', placements: [], place: 0, notes: [] };
    const distances = chosen.placements.map((placement) => Math.abs(lowestFret(placement) - near));
    const place = distances.indexOf(Math.min(...distances));
    const form = CT.atR0(structures[inversion], chosen.set, chosen.placements[place].R0, quality);
    return { sets, setKey: chosen.set.join(','), placements: chosen.placements, place, notes: form.valid ? form.notes : [] };
  });
}

/** 있는 근음 가운데 5도 순서로 다음 것 */
export function nextFifth(current: number | null, available: readonly number[]): number | null {
  const ring = FIFTHS.filter((root) => available.includes(root));
  if (!ring.length) return null;
  return ring[(ring.indexOf(current ?? -1) + 1) % ring.length];
}

/** 키 옮기기(-5~+6)에서 5도 위 */
export const fifthUpSemitones = (semitones: number): number => CT.pc(semitones + 7 + 5) - 5;

/** 코드톤의 음 분류. dim7의 7도(9반음)도 가이드톤이다 */
export const toneClass = <N extends DiagramNote & { pitch: number }>(notes: readonly N[], root: number): N[] =>
  notes.map((note) => ({ ...note, cls: noteClass(note.pitch, root, [9, 10, 11]) }));
