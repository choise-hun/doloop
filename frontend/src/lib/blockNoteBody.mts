// NT-3: 블록 노트 본문 v1 규약(라이브러리 독립 JSON). 명세 개발산출물/명세/NT-3_구현명세.md §4·§7.2
// React·apiClient·i18n을 import하지 않는다 — node 테스트 test/nt3_block_body.test.js가 직접 import한다.

import { readAnnotations, type Stroke } from './annotations.mts';

export type TextBlockType = 'paragraph' | 'heading' | 'callout';
type TextFormat = { format?: 'markdown' };
export type BlockItemV1 =
  | ({ type: TextBlockType; text: string } & TextFormat)
  | { type: 'toggle'; text: string; detail: string }
  | ({ type: 'check'; text: string; checked: boolean } & TextFormat)
  | { type: 'table'; rows: string[][] }
  | { type: 'timestamp'; source: 'youtube' | 'tab'; target: string; sec: number; label?: string }
  | { type: 'chord'; label: string; notes: Array<{ s: number; f: number }> }
  | { type: 'image'; fileId: string; alt: string }
  /** 이미지로 그릴 수 없는 첨부(PDF·문서 등). 본문에서 자료 보기로 연다 */
  | { type: 'file'; fileId: string; name: string }
  | { type: 'drawing'; strokes: Stroke[] }
  | { type: 'code'; text: string; language?: string };

export type BlockType = BlockItemV1['type'];

export interface BlockDocV1 {
  version: 1;
  blocks: BlockItemV1[];
}

export type DecodeBodyResult =
  | { ok: true; emptyInit: boolean; doc: BlockDocV1 }
  | { ok: false; reason: string };

/** 서버 상한(NoteDocService.kt BODY_MAX_BYTES)과 같다. 최종 판정은 서버(413) */
export const BODY_MAX_BYTES = 1_048_576;
export const MAX_BLOCKS = 500;
export const TABLE_MAX_ROWS = 50;
export const TABLE_MAX_COLS = 12;
export const CHORD_LABEL_MAX = 40;
export const FRET_MAX = 24;
export const TS_MAX_SEC = 86_400;
export const IMAGE_MIMES: ReadonlyArray<string> = ['image/png', 'image/jpeg', 'image/webp'];

export const BLOCK_TYPES: ReadonlyArray<BlockType> = [
  'paragraph', 'heading', 'callout', 'toggle', 'check', 'table', 'timestamp', 'chord', 'image',
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const onlyKeys = (o: Record<string, unknown>, required: string[], optional: string[] = []): boolean => {
  const keys = Object.keys(o);
  return required.every((k) => k in o) && keys.every((k) => required.includes(k) || optional.includes(k));
};

/** 블록 하나를 v1 규약대로 검사한다. 통과하면 null, 아니면 사유 */
export function blockIssue(raw: unknown): string | null {
  if (!isObj(raw) || !isStr(raw.type)) return 'shape';
  const b = raw;
  switch (b.type) {
    case 'paragraph':
    case 'heading':
    case 'callout':
      return onlyKeys(b, ['type', 'text'], ['format']) && isStr(b.text) &&
        (!('format' in b) || b.format === 'markdown') ? null : 'text';
    case 'toggle':
      return onlyKeys(b, ['type', 'text', 'detail']) && isStr(b.text) && isStr(b.detail) ? null : 'toggle';
    case 'check':
      return onlyKeys(b, ['type', 'text', 'checked'], ['format']) && isStr(b.text) &&
        typeof b.checked === 'boolean' && (!('format' in b) || b.format === 'markdown') ? null : 'check';
    case 'code':
      return onlyKeys(b, ['type', 'text'], ['language']) && isStr(b.text) &&
        (!('language' in b) || isStr(b.language)) ? null : 'code';
    case 'drawing': {
      if (!onlyKeys(b, ['type', 'strokes']) || !Array.isArray(b.strokes)) return 'drawing';
      const ids = new Set<string>();
      for (const stroke of b.strokes as unknown[]) {
        if (!isObj(stroke) || !onlyKeys(stroke, ['id', 't', 'c', 'w', 'p']) ||
          !isStr(stroke.id) || !stroke.id.trim() || ids.has(stroke.id)) return 'drawing';
        ids.add(stroke.id);
      }
      try {
        readAnnotations({ v: 1, strokes: b.strokes, pins: [] });
        return null;
      } catch {
        return 'drawing';
      }
    }
    case 'table': {
      if (!onlyKeys(b, ['type', 'rows']) || !Array.isArray(b.rows)) return 'table';
      const rows = b.rows as unknown[];
      if (rows.length < 1 || rows.length > TABLE_MAX_ROWS) return 'table';
      const first = rows[0];
      if (!Array.isArray(first) || first.length < 1 || first.length > TABLE_MAX_COLS) return 'table';
      const cols = first.length;
      return rows.every((r) => Array.isArray(r) && r.length === cols && r.every(isStr)) ? null : 'table';
    }
    case 'timestamp': {
      if (!onlyKeys(b, ['type', 'source', 'target', 'sec'], ['label'])) return 'timestamp';
      if (b.source !== 'youtube' && b.source !== 'tab') return 'timestamp';
      if (!isStr(b.target)) return 'timestamp';
      if (b.source === 'youtube' ? !YOUTUBE_ID_RE.test(b.target) : !UUID_RE.test(b.target)) return 'timestamp';
      if (!isInt(b.sec, 0, TS_MAX_SEC)) return 'timestamp';
      if ('label' in b && !isStr(b.label)) return 'timestamp';
      return null;
    }
    case 'chord': {
      if (!onlyKeys(b, ['type', 'label', 'notes']) || !isStr(b.label)) return 'chord';
      const label = b.label.trim();
      if (label.length < 1 || label.length > CHORD_LABEL_MAX) return 'chord';
      if (!Array.isArray(b.notes) || b.notes.length < 1 || b.notes.length > 6) return 'chord';
      const seen = new Set<number>();
      for (const n of b.notes as unknown[]) {
        if (!isObj(n) || !onlyKeys(n, ['s', 'f']) || !isInt(n.s, 0, 5) || !isInt(n.f, 0, FRET_MAX) || seen.has(n.s)) return 'chord';
        seen.add(n.s);
      }
      return null;
    }
    case 'image':
      return onlyKeys(b, ['type', 'fileId', 'alt']) && isStr(b.fileId) && UUID_RE.test(b.fileId) && isStr(b.alt) ? null : 'image';
    case 'file':
      return onlyKeys(b, ['type', 'fileId', 'name']) && isStr(b.fileId) && UUID_RE.test(b.fileId) && isStr(b.name) && b.name.trim() !== '' ? null : 'file';
    default:
      return 'type';
  }
}

/** 빈 초안 = 빈 문단 하나 */
export function emptyBlocks(): BlockItemV1[] {
  return [{ type: 'paragraph', text: '' }];
}

/**
 * 서버 body → v1 문서. `{}`(생성 직후)는 빈 초안(emptyInit). 그 밖에 규약을 하나라도 어기면 ok:false —
 * 호출부는 읽기 전용으로 열고 저장을 잠근다(일부만 잘라 저장하지 않는다, §4.1)
 */
export function decodeBody(raw: unknown): DecodeBodyResult {
  if (!isObj(raw)) return { ok: false, reason: 'root' };
  if (Object.keys(raw).length === 0) return { ok: true, emptyInit: true, doc: { version: 1, blocks: emptyBlocks() } };
  if (!onlyKeys(raw, ['version', 'blocks'])) return { ok: false, reason: 'keys' };
  if (raw.version !== 1) return { ok: false, reason: 'version' };
  if (!Array.isArray(raw.blocks) || raw.blocks.length > MAX_BLOCKS) return { ok: false, reason: 'blocks' };
  for (let i = 0; i < raw.blocks.length; i++) {
    const issue = blockIssue(raw.blocks[i]);
    if (issue) return { ok: false, reason: `block ${i}: ${issue}` };
  }
  return { ok: true, emptyInit: false, doc: { version: 1, blocks: (raw.blocks as unknown[]).map(normalizeBlock) } };
}

/** 키 순서를 고정한 사본(비교·직렬화가 결정적이도록). label이 빈 문자열이면 뺀다 */
function normalizeBlock(raw: unknown): BlockItemV1 {
  const b = raw as BlockItemV1;
  switch (b.type) {
    case 'paragraph':
    case 'heading':
    case 'callout':
      return b.format ? { type: b.type, text: b.text, format: b.format } : { type: b.type, text: b.text };
    case 'toggle':
      return { type: 'toggle', text: b.text, detail: b.detail };
    case 'check':
      return b.format ? { type: 'check', text: b.text, checked: b.checked, format: b.format }
        : { type: 'check', text: b.text, checked: b.checked };
    case 'code':
      return b.language === undefined ? { type: 'code', text: b.text } : { type: 'code', text: b.text, language: b.language };
    case 'drawing':
      return { type: 'drawing', strokes: b.strokes.map(({ id, t, c, w, p }) => ({ id, t, c, w, p: [...p] })) };
    case 'table':
      return { type: 'table', rows: b.rows.map((r) => [...r]) };
    case 'timestamp':
      return b.label ? { type: 'timestamp', source: b.source, target: b.target, sec: b.sec, label: b.label }
        : { type: 'timestamp', source: b.source, target: b.target, sec: b.sec };
    case 'chord':
      return { type: 'chord', label: b.label.trim(), notes: [...b.notes].sort((x, y) => x.s - y.s).map((n) => ({ s: n.s, f: n.f })) };
    case 'image':
      return { type: 'image', fileId: b.fileId, alt: b.alt };
    case 'file':
      return { type: 'file', fileId: b.fileId, name: b.name };
  }
}

/** 편집 중 블록 → 저장할 v1 문서(검사는 하지 않는다 — invalidBlockIndex로 따로 본다) */
export function encodeBody(blocks: ReadonlyArray<BlockItemV1>): BlockDocV1 {
  return { version: 1, blocks: blocks.map(normalizeBlock) };
}

/** 규약을 어기는 첫 블록 index(없으면 -1). 저장 전에 막는다 */
export function invalidBlockIndex(blocks: ReadonlyArray<BlockItemV1>): number {
  if (blocks.length > MAX_BLOCKS) return MAX_BLOCKS;
  return blocks.findIndex((b) => blockIssue(b) !== null);
}

/** 직렬화 UTF-8 바이트(한글 3바이트·이모지 4바이트). string.length로 재지 않는다 */
export function bodyUtf8Bytes(doc: BlockDocV1): number {
  return new TextEncoder().encode(JSON.stringify(doc)).byteLength;
}

/** 두 본문이 같은가(키 순서 정규화 후 비교). 규약 밖이면 원문 JSON 비교 */
export function sameBody(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): string => {
    const d = decodeBody(v);
    return d.ok && !d.emptyInit ? JSON.stringify(d.doc) : JSON.stringify(v);
  };
  return canon(a) === canon(b);
}

/** 본문의 이미지·파일 블록이 가리키는 fileId 집합 */
export function referencedFileIds(...docs: ReadonlyArray<ReadonlyArray<BlockItemV1>>): Set<string> {
  const out = new Set<string>();
  for (const blocks of docs) for (const b of blocks) if (b.type === 'image' || b.type === 'file') out.add(b.fileId);
  return out;
}

/** YouTube 주소나 11자리 ID → ID(security.ts videoIdFrom과 같은 규칙) */
export function youtubeIdFrom(text: string): string | null {
  const s = text.trim();
  if (YOUTUBE_ID_RE.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([\w-]{11})/);
  return m ? m[1] : null;
}

/** `m:ss` 또는 `h:mm:ss` → 초. 하위 단위는 00..59, 범위 밖이면 null */
export function parseClock(text: string): number | null {
  const s = text.trim();
  if (!/^\d{1,5}(?::\d{1,2}){1,2}$/.test(s)) return null;
  const parts = s.split(':').map((p) => Number(p));
  const [head, ...rest] = parts;
  if (rest.some((n) => n > 59)) return null;
  if (rest.length === 2 && rest[0] > 59) return null;
  const total = parts.length === 3 ? head * 3600 + rest[0] * 60 + rest[1] : head * 60 + rest[0];
  return Number.isSafeInteger(total) && total <= TS_MAX_SEC ? total : null;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/**
 * PLAYER 이동 주소(P8, YouTube만 — TX-1 TAB 폐기). 0초는 `t=0`을 명시해 기기에 남은 이전 재생 위치(pos)로 점프하지 않게 한다
 */
export function timestampPracticeHref(videoId: string, sec: number): string {
  const t = Math.max(0, Math.floor(sec));
  return 'practice.html?v=' + encodeURIComponent(videoId) + '&t=' + t;
}

/**
 * 6현 프렛 입력 6칸(index 0 = 6번줄 … 5 = 1번줄) → notes. 빈칸 = 뮤트(생략), 0 = 개방현, 1..24.
 * 숫자가 아니거나 범위 밖이면 null
 */
export function fretsToNotes(cells: ReadonlyArray<string>): Array<{ s: number; f: number }> | null {
  const out: Array<{ s: number; f: number }> = [];
  for (let s = 0; s < 6; s++) {
    const v = (cells[s] ?? '').trim();
    if (v === '') continue;
    if (!/^\d{1,2}$/.test(v)) return null;
    const f = Number(v);
    if (f > FRET_MAX) return null;
    out.push({ s, f });
  }
  return out;
}

export function notesToFrets(notes: ReadonlyArray<{ s: number; f: number }>): string[] {
  const cells = ['', '', '', '', '', ''];
  for (const n of notes) if (n.s >= 0 && n.s < 6) cells[n.s] = String(n.f);
  return cells;
}

/** 새 블록 기본값. timestamp·chord는 입력 전이라 규약을 통과하지 못한다(저장 시 차단) */
export function newBlock(type: BlockType): BlockItemV1 {
  switch (type) {
    case 'toggle':
      return { type, text: '', detail: '' };
    case 'check':
      return { type, text: '', checked: false };
    case 'table':
      return { type, rows: [['', ''], ['', '']] };
    case 'timestamp':
      return { type, source: 'youtube', target: '', sec: 0 };
    case 'chord':
      return { type, label: '', notes: [] };
    case 'image':
      return { type, fileId: '', alt: '' };
    case 'file':
      return { type, fileId: '', name: '' };
    case 'drawing':
      return { type, strokes: [] };
    default:
      return { type, text: '' };
  }
}

/** 표 편집(행·열 추가/삭제). 상한을 넘거나 마지막 한 줄을 지우면 null(호출부가 블록 제거를 묻는다) */
export function editTable(rows: ReadonlyArray<ReadonlyArray<string>>, op: 'addRow' | 'delRow' | 'addCol' | 'delCol'): string[][] | null {
  const cols = rows[0]?.length ?? 0;
  const copy = rows.map((r) => [...r]);
  switch (op) {
    case 'addRow':
      return copy.length >= TABLE_MAX_ROWS ? null : [...copy, Array.from({ length: cols }, () => '')];
    case 'delRow':
      return copy.length <= 1 ? null : copy.slice(0, -1);
    case 'addCol':
      return cols >= TABLE_MAX_COLS ? null : copy.map((r) => [...r, '']);
    case 'delCol':
      return cols <= 1 ? null : copy.map((r) => r.slice(0, -1));
  }
}
