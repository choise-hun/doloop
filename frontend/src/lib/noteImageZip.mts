import { cleanNoteFileName, noteFileMime } from './noteWorkspace.mts';
import { extractZipEntry, ZipOutputLimit } from './zipEntry.mts';

const MIB = 1024 * 1024;
export const IMAGE_ZIP_LIMITS = { archive: 100 * MIB, image: 20 * MIB, expanded: 100 * MIB, entries: 1000, directory: 8 * MIB };
export type ZipSkip = 'type' | 'hidden' | 'path' | 'empty' | 'size' | 'signature';
type ZipProblem = 'archive' | 'structure' | 'unsupported' | 'damaged' | 'output';

export class NoteImageZipError extends Error {
  readonly reason: ZipProblem;

  constructor(reason: ZipProblem) {
    super(reason);
    this.reason = reason;
  }
}

function requireZip(condition: boolean, reason: ZipProblem = 'damaged'): asserts condition {
  if (!condition) throw new NoteImageZipError(reason);
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const cp437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';

async function read(blob: Blob, offset: number, length: number, signal: AbortSignal, end = blob.size) {
  signal.throwIfAborted();
  requireZip(offset >= 0 && offset + length <= end);
  const reader = blob.slice(offset, offset + length).stream().getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  const bytes = new Uint8Array(length);
  try {
    let at = 0;
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes.set(value, at);
      at += value.length;
    }
    requireZip(at === length);
    return bytes;
  } finally {
    cancel();
    signal.removeEventListener('abort', cancel);
  }
}

const dataView = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const u16 = (data: DataView, p: number) => data.getUint16(p, true);
const u32 = (data: DataView, p: number) => data.getUint32(p, true);

interface Entry {
  name: Uint8Array;
  flags: number;
  method: number;
  crc: number;
  packed: number;
  size: number;
  offset: number;
  mode: number;
  attributes: number;
}

function checkExtra(data: DataView, start: number, end: number) {
  while (start < end) {
    requireZip(start + 4 <= end);
    requireZip(u16(data, start) !== 1, 'unsupported');
    start += 4 + u16(data, start + 2);
    requireZip(start <= end);
  }
}

async function directory(blob: Blob, signal: AbortSignal, limits: typeof IMAGE_ZIP_LIMITS) {
  const tailAt = Math.max(0, blob.size - 65_557);
  const tail = dataView(await read(blob, tailAt, blob.size - tailAt, signal));
  let end = tail.byteLength - 22;
  while (end >= 0 && (u32(tail, end) !== 0x06054b50 || end + 22 + u16(tail, end + 20) !== tail.byteLength)) end--;
  requireZip(end >= 0);
  if (end >= 20 && u32(tail, end - 20) === 0x07064b50 && u32(tail, end - 8) === 0) {
    const record = u32(tail, end - 12);
    if (record + 56 <= tailAt + end - 20) {
      requireZip(u32(dataView(await read(blob, record, 4, signal)), 0) !== 0x06064b50, 'unsupported');
    }
  }
  const count = u16(tail, end + 10);
  const length = u32(tail, end + 12);
  const start = u32(tail, end + 16);
  requireZip(u16(tail, end + 4) === 0 && u16(tail, end + 6) === 0 && u16(tail, end + 8) === count &&
    count !== 0xffff && length !== 0xffffffff && start !== 0xffffffff, 'unsupported');
  requireZip(count <= limits.entries && length <= limits.directory, 'structure');
  requireZip(start + length === tailAt + end);
  const bytes = await read(blob, start, length, signal);
  const data = dataView(bytes);
  const entries: Entry[] = [];
  let declared = 0;
  let at = 0;
  for (let index = 0; index < count; index++) {
    requireZip(at + 46 <= length && u32(data, at) === 0x02014b50);
    const nameStart = at + 46;
    const extra = nameStart + u16(data, at + 28);
    const comment = extra + u16(data, at + 30);
    const next = comment + u16(data, at + 32);
    requireZip(next <= length && extra > nameStart);
    const flags = u16(data, at + 8);
    const method = u16(data, at + 10);
    const packed = u32(data, at + 20);
    const size = u32(data, at + 24);
    const offset = u32(data, at + 42);
    requireZip(!(flags & ~0x080e) && (method === 0 || method === 8) && u16(data, at + 34) === 0 &&
      packed !== 0xffffffff && size !== 0xffffffff && offset !== 0xffffffff, 'unsupported');
    checkExtra(data, extra, comment);
    requireZip(method !== 0 || packed === size);
    declared += size;
    requireZip(declared <= limits.expanded, 'structure');
    entries.push({ name: bytes.subarray(nameStart, extra), flags, method, crc: u32(data, at + 16), packed, size, offset,
      mode: u16(data, at + 40) & 0xf000, attributes: u16(data, at + 38) });
    at = next;
  }
  requireZip(at === length);
  return { entries, start };
}

async function localEntry(blob: Blob, entry: Entry, end: number, signal: AbortSignal) {
  const header = dataView(await read(blob, entry.offset, 30, signal, end));
  requireZip(u32(header, 0) === 0x04034b50 && u16(header, 6) === entry.flags && u16(header, 8) === entry.method);
  const nameLength = u16(header, 26);
  const headerLength = nameLength + u16(header, 28);
  const nameAt = entry.offset + 30;
  const position = nameAt + headerLength;
  const after = position + entry.packed;
  requireZip(nameLength === entry.name.length && after <= end);
  const local = await read(blob, nameAt, headerLength, signal, end);
  requireZip(entry.name.every((byte, i) => local[i] === byte));
  checkExtra(dataView(local), nameLength, headerLength);
  const descriptor = Boolean(entry.flags & 8);
  const expected = [entry.crc, entry.packed, entry.size];
  requireZip(u32(header, 18) !== 0xffffffff && u32(header, 22) !== 0xffffffff, 'unsupported');
  requireZip(expected.every((value, i) => {
    const declared = u32(header, 14 + 4 * i);
    return declared === value || (descriptor && declared === 0);
  }));
  if (descriptor) {
    requireZip(after + 12 <= end);
    const data = dataView(await read(blob, after, Math.min(16, end - after), signal, end));
    const matches = (at: number) => expected.every((value, i) => u32(data, at + 4 * i) === value);
    requireZip(matches(0) || (data.byteLength === 16 && u32(data, 0) === 0x08074b50 && matches(4)));
  }
  return position;
}

function classify(entry: Entry): { name: string; mime: string } | ZipSkip | null {
  let path: string;
  try {
    path = entry.flags & 0x800 ? utf8.decode(entry.name) :
      Array.from(entry.name, (byte) => byte < 128 ? String.fromCharCode(byte) : cp437[byte - 128]).join('');
  } catch {
    throw new NoteImageZipError('damaged');
  }
  const parts = path.split(/[\\/]/);
  if (entry.mode === 0x4000) return null;
  if (entry.mode && entry.mode !== 0x8000) return 'path';
  if ((entry.attributes & 0x10) || !parts.at(-1)) return null;
  if (/^[a-z]:/i.test(path) || /[\x00-\x1f\x7f-\x9f]/.test(path) ||
    parts.some((part) => !part || part === '..' || /^[a-z]:/i.test(part))) return 'path';
  if ((entry.attributes & 2) || parts.some((part) => part.startsWith('.') || part.toUpperCase() === '__MACOSX')) return 'hidden';
  const name = cleanNoteFileName(parts[parts.length - 1]);
  const mime = noteFileMime(name);
  return mime?.startsWith('image/') ? { name, mime } : 'type';
}

function compareFileNames(left: File, right: File) {
  const chunks = (name: string) => Array.from(name.normalize('NFC').toLowerCase().normalize('NFC').matchAll(/[0-9]+|[^0-9]/gu), (m) => m[0]);
  const a = chunks(left.name);
  const b = chunks(right.name);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    if (/^[0-9]/.test(a[i]) && /^[0-9]/.test(b[i])) {
      const av = a[i].replace(/^0+/, '');
      const bv = b[i].replace(/^0+/, '');
      if (av.length !== bv.length) return av.length - bv.length;
      if (av !== bv) return av < bv ? -1 : 1;
      return a[i].length - b[i].length;
    }
    return a[i].codePointAt(0)! - b[i].codePointAt(0)!;
  }
  return a.length - b.length;
}

export async function prepareNoteImageZip(
  blob: Blob,
  matchesImage: (mime: string, bytes: Uint8Array) => boolean,
  signal: AbortSignal,
  limits = IMAGE_ZIP_LIMITS,
) {
  requireZip(blob.size > 0 && blob.size <= limits.archive, 'archive');
  const { entries, start } = await directory(blob, signal, limits);
  const byOffset = [...entries].sort((a, b) => a.offset - b.offset);
  const positions = new Map<Entry, number>();
  for (const [i, entry] of byOffset.entries()) {
    positions.set(entry, await localEntry(blob, entry, byOffset[i + 1]?.offset ?? start, signal));
  }
  const files: File[] = [];
  const skipped: Record<ZipSkip, number> = { type: 0, hidden: 0, path: 0, empty: 0, size: 0, signature: 0 };
  let expanded = 0;
  for (const entry of entries) {
    signal.throwIfAborted();
    const target = classify(entry);
    if (target === null) continue;
    if (typeof target === 'string') { skipped[target]++; continue; }
    if (!entry.size) { skipped.empty++; continue; }
    if (entry.size > limits.image) { skipped.size++; continue; }
    const position = positions.get(entry)!;
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = await extractZipEntry(blob.slice(position, position + entry.packed), entry.method, entry.size, entry.crc, signal, (length) => {
        expanded += length;
        if (expanded > limits.expanded) throw new ZipOutputLimit();
      });
    } catch (error) {
      signal.throwIfAborted();
      throw new NoteImageZipError(error instanceof ZipOutputLimit ? 'output' : 'damaged');
    }
    if (matchesImage(target.mime, bytes)) files.push(new File([bytes], target.name, { type: target.mime }));
    else skipped.signature++;
  }
  return { files: files.sort(compareFileNames), skipped };
}
