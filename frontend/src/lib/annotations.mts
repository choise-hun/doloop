export const PEN_COLORS = ['ink', 'red', 'blue', 'green'] as const;
export type PenColor = typeof PEN_COLORS[number];
export type StrokeColor = PenColor | 'yellow';
export type Point = readonly [number, number];

export interface Stroke {
  id: string;
  t: 'pen' | 'hl';
  c: StrokeColor;
  w: number;
  p: number[];
}

export interface Pin {
  id: string;
  x: number;
  y: number;
  text: string;
}

export type AnnotationData = { v: 1; strokes: Stroke[]; pins: Pin[] };
export type AnnotationOp =
  | { type: 'addStroke'; stroke: Stroke }
  | { type: 'removeStroke'; id: string }
  | { type: 'upsertPin'; pin: Pin }
  | { type: 'removePin'; id: string };

export const emptyAnnotations = (): AnnotationData => ({ v: 1, strokes: [], pins: [] });
export const annotationTooLarge = (data: AnnotationData): boolean =>
  new TextEncoder().encode(JSON.stringify(data)).byteLength > 250 * 1024;

const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 1;

export function readAnnotations(raw: Record<string, unknown>): AnnotationData {
  if (raw.v !== 1 || !Array.isArray(raw.strokes) || !Array.isArray(raw.pins)) {
    throw new Error('Unsupported annotation format');
  }
  const strokes = (raw.strokes as Stroke[]).filter((s) => s && typeof s.id === 'string' &&
    (s.t === 'pen' || s.t === 'hl') && (s.c === 'yellow' || PEN_COLORS.includes(s.c)) &&
    coordinate(s.w) && s.w > 0 && s.w <= 0.018 &&
    Array.isArray(s.p) && s.p.length >= 2 && s.p.length % 2 === 0 && s.p.every(coordinate));
  const pins = (raw.pins as Pin[]).filter((p) => p && typeof p.id === 'string' &&
    coordinate(p.x) && coordinate(p.y) && typeof p.text === 'string' && p.text.length > 0 && p.text.length <= 500);
  if (strokes.length !== raw.strokes.length || pins.length !== raw.pins.length) {
    throw new Error('Invalid annotation data');
  }
  return { v: 1, strokes, pins };
}

export function applyAnnotationOps(base: AnnotationData, operations: readonly AnnotationOp[]): AnnotationData {
  let { strokes, pins } = base;
  for (const op of operations) {
    switch (op.type) {
      case 'addStroke':
        if (!strokes.some((stroke) => stroke.id === op.stroke.id)) strokes = [...strokes, op.stroke];
        break;
      case 'removeStroke':
        strokes = strokes.filter((stroke) => stroke.id !== op.id);
        break;
      case 'upsertPin': {
        const index = pins.findIndex((pin) => pin.id === op.pin.id);
        pins = index < 0 ? [...pins, op.pin] : pins.map((pin, i) => i === index ? op.pin : pin);
        break;
      }
      case 'removePin':
        pins = pins.filter((pin) => pin.id !== op.id);
        break;
    }
  }
  return { v: 1, strokes, pins };
}

export function invertAnnotationOps(base: AnnotationData, operations: readonly AnnotationOp[]): AnnotationOp[] {
  const inverses: AnnotationOp[] = [];
  for (const op of operations) {
    switch (op.type) {
      case 'addStroke':
        if (!base.strokes.some((stroke) => stroke.id === op.stroke.id)) {
          inverses.push({ type: 'removeStroke', id: op.stroke.id });
        }
        break;
      case 'removeStroke': {
        const stroke = base.strokes.find((stroke) => stroke.id === op.id);
        if (stroke) inverses.push({ type: 'addStroke', stroke });
        break;
      }
      case 'upsertPin':
      case 'removePin': {
        const id = op.type === 'upsertPin' ? op.pin.id : op.id;
        const pin = base.pins.find((item) => item.id === id);
        if (pin) inverses.push({ type: 'upsertPin', pin });
        else if (op.type === 'upsertPin') inverses.push({ type: 'removePin', id });
        break;
      }
    }
    base = applyAnnotationOps(base, [op]);
  }
  return inverses.reverse();
}

export function distanceToSegmentSquared(point: Point, from: Point, to: Point): number {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = dx * dx + dy * dy;
  const fraction = length === 0 ? 0 : Math.max(0, Math.min(1, (
    (point[0] - from[0]) * dx + (point[1] - from[1]) * dy
  ) / length));
  return (point[0] - from[0] - fraction * dx) ** 2 + (point[1] - from[1] - fraction * dy) ** 2;
}

export function simplifyStroke(points: readonly Point[], epsilon = 0.0015): number[] {
  if (points.length <= 2) return points.flatMap((point) => [...point]);
  const keep = new Uint8Array(points.length);
  const lastIndex = points.length - 1;
  keep[0] = keep[lastIndex] = 1;
  const sections: [number, number][] = [[0, lastIndex]];
  while (sections.length) {
    const [from, to] = sections.pop()!;
    let furthest = -1;
    let distance = epsilon ** 2;
    for (let index = from + 1; index < to; index += 1) {
      const candidate = distanceToSegmentSquared(points[index], points[from], points[to]);
      if (candidate > distance) {
        distance = candidate;
        furthest = index;
      }
    }
    if (furthest !== -1) {
      keep[furthest] = 1;
      sections.push([from, furthest], [furthest, to]);
    }
  }
  return points.flatMap((point, index) => keep[index] ? [...point] : []);
}

export function annotationId(prefix: 's' | 'n'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return prefix + '_' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}
