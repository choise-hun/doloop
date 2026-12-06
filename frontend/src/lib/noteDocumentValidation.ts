import { cleanNoteFileName, noteFileMime } from './noteWorkspace.mts';

const decoder = new TextDecoder();
const MAX_DIRECTORY = 8 * 1024 * 1024;
const TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const zipParts = new Map([
  ['docx', 'word/document.xml'], ['xlsx', 'xl/workbook.xml'], ['pptx', 'ppt/presentation.xml'],
]);
const compoundNames = new Map([
  ['fileheader', 'hwp'], ['worddocument', 'doc'], ['workbook', 'xls'], ['book', 'xls'], ['powerpoint document', 'ppt'],
]);

class InvalidDocument extends Error {}
function requireFormat(condition: boolean): asserts condition {
  if (!condition) throw new InvalidDocument();
}

function prefix(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((value, i) => bytes[offset + i] === value);
}

function ascii(bytes: Uint8Array, start: number, length: number) {
  return decoder.decode(bytes.subarray(start, start + length));
}

async function read(file: Blob, at: number, length: number, signal: AbortSignal) {
  signal.throwIfAborted();
  requireFormat(at >= 0 && length >= 0 && at + length <= file.size);
  const bytes = new Uint8Array(await file.slice(at, at + length).arrayBuffer());
  signal.throwIfAborted();
  return bytes;
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const u16 = (data: DataView, at: number) => data.getUint16(at, true);
const i32 = (data: DataView, at: number) => data.getInt32(at, true);

export function decodeNoteText(bytes: ArrayBuffer | Uint8Array): string {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.includes(0)) throw new InvalidDocument();
  return new TextDecoder('utf-8', { fatal: true }).decode(data);
}

async function validateText(file: Blob, signal: AbortSignal) {
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const step = 256 * 1024;
  for (let at = 0; at < file.size; at += step) {
    const bytes = await read(file, at, Math.min(step, file.size - at), signal);
    requireFormat(!bytes.includes(0));
    utf8.decode(bytes, { stream: true });
  }
  utf8.decode();
}

function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return ~crc;
}

async function inflateRawBounded(packed: Uint8Array<ArrayBuffer>, size: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (typeof DecompressionStream === 'function') {
    const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const cancel = () => { void reader.cancel().catch(() => undefined); };
    signal.addEventListener('abort', cancel, { once: true });
    const bytes = new Uint8Array(size);
    try {
      let at = 0;
      for (;;) {
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        requireFormat(at + value.length <= size);
        bytes.set(value, at);
        at += value.length;
      }
      requireFormat(at === size);
      return bytes;
    } finally {
      cancel();
      signal.removeEventListener('abort', cancel);
    }
  }
  const { Inflate } = await import('pako');
  signal.throwIfAborted();
  const bytes = new Uint8Array(size);
  let at = 0;
  const inflater = new Inflate({ raw: true, chunkSize: Math.min(size + 1, 16 * 1024) });
  inflater.onData = (chunk: Uint8Array) => {
    requireFormat(at + chunk.length <= size);
    bytes.set(chunk, at);
    at += chunk.length;
  };
  inflater.push(packed, true);
  requireFormat(inflater.err === 0 && inflater.ended && at === size);
  return bytes;
}

async function zipMarker(packed: Uint8Array<ArrayBuffer>, method: number, size: number, crc: number, signal: AbortSignal) {
  const bytes = method === 8 ? await inflateRawBounded(packed, size, signal) : packed;
  requireFormat(bytes.length === size && crc32(bytes) === crc);
  return bytes;
}

async function validateZip(file: Blob, extension: string, mime: string, signal: AbortSignal) {
  const tailSize = Math.min(file.size, 65_557);
  const tail = view(await read(file, file.size - tailSize, tailSize, signal));
  let end = tailSize - 22;
  while (end >= 0 && (i32(tail, end) !== 0x06054b50 || end + 22 + u16(tail, end + 20) !== tailSize)) end--;
  requireFormat(end >= 0);
  const count = u16(tail, end + 10);
  const length = i32(tail, end + 12);
  const start = i32(tail, end + 16);
  requireFormat(u16(tail, end + 4) === 0 && u16(tail, end + 6) === 0 && u16(tail, end + 8) === count);
  requireFormat(count > 0 && count <= 10_000 && length >= 46 && length <= MAX_DIRECTORY && start === file.size - tailSize + end - length);
  const central = await read(file, start, length, signal);
  const data = view(central);
  const part = zipParts.get(extension);
  const marker = part ? '[Content_Types].xml' : 'mimetype';
  const content = part ?? (extension === 'hwpx' ? 'Contents/content.hpf' : 'content.xml');
  const seen = new Set<string>();
  let identifier: Uint8Array | undefined;
  let at = 0;
  for (let index = 0; index < count; index++) {
    requireFormat(at + 46 <= length && i32(data, at) === 0x02014b50);
    const nameLength = u16(data, at + 28);
    const next = at + 46 + nameLength + u16(data, at + 30) + u16(data, at + 32);
    const local = i32(data, at + 42);
    requireFormat(next <= length && nameLength > 0 && u16(data, at + 34) === 0 && local >= 0 && local + 30 <= start);
    const name = ascii(central, at + 46, nameLength);
    if (name === marker || name === content) {
      requireFormat(!seen.has(name));
      seen.add(name);
      const flags = u16(data, at + 8);
      const method = u16(data, at + 10);
      const crc = i32(data, at + 16);
      const packed = i32(data, at + 20);
      const size = i32(data, at + 24);
      requireFormat(!(flags & 0x2041) && (method === 0 || method === 8) && packed > 0 && size > 0);
      const header = view(await read(file, local, 30, signal));
      requireFormat(i32(header, 0) === 0x04034b50 && u16(header, 6) === flags && u16(header, 8) === method);
      const position = local + 30 + u16(header, 26) + u16(header, 28);
      requireFormat(u16(header, 26) === name.length && position + packed <= start);
      requireFormat(ascii(await read(file, local + 30, name.length, signal), 0, name.length) === name);
      if (!(flags & 8)) {
        requireFormat(i32(header, 14) === crc && i32(header, 18) === packed && i32(header, 22) === size);
      }
      if (name === marker) {
        const limit = part ? 256 * 1024 : 128;
        requireFormat(size <= limit && packed <= limit + 1024);
        identifier = await zipMarker(await read(file, position, packed, signal), method, size, crc, signal);
      }
    }
    at = next;
  }
  requireFormat(at === length && seen.has(content) && identifier !== undefined);
  if (!part) {
    requireFormat(identifier.length === mime.length && prefix(identifier, Array.from(mime, (c) => c.charCodeAt(0))));
    return;
  }
  // XML manifests may use either UTF-8 or UTF-16. The browser never resolves external resources.
  const utf16 = identifier[0] === 0xff || identifier[1] === 0 || identifier[0] === 0xfe || identifier[0] === 0;
  const encoding = utf16 ? (identifier[0] === 0xfe || identifier[0] === 0 ? 'utf-16be' : 'utf-16le') : 'utf-8';
  const xml = new TextDecoder(encoding, { fatal: true }).decode(identifier);
  requireFormat(!xml.includes('<!DOCTYPE') && !xml.includes('\u0000'));
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  requireFormat(root.namespaceURI === TYPES_NS && root.localName === 'Types');
  const matching = Array.from(root.children).filter((element) =>
    element.namespaceURI === TYPES_NS && element.localName === 'Override' && element.getAttribute('PartName') === '/' + part);
  requireFormat(matching.length === 1 && matching[0].getAttribute('ContentType') === mime + '.main+xml');
}

async function validateCompound(file: Blob, extension: string, signal: AbortSignal) {
  const bytes = await read(file, 0, 512, signal);
  const header = view(bytes);
  requireFormat(prefix(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  const version = u16(header, 26);
  requireFormat(version === 3 || version === 4);
  const size = version === 3 ? 512 : 4096;
  const sectors = file.size / size - 1;
  const perFat = size / 4;
  const count = i32(header, 44);
  const difCount = i32(header, 72);
  requireFormat(u16(header, 28) === 0xfffe && u16(header, 30) === (version === 3 ? 9 : 12) &&
    u16(header, 32) === 6 && i32(header, 56) === 4096 && Number.isInteger(sectors) && sectors > 0);
  requireFormat(count >= Math.ceil(sectors / perFat) && count <= sectors && difCount >= 0 && difCount <= sectors);
  const fat: number[] = [];
  const used = new Set<number>();
  const offset = (id: number) => {
    requireFormat(id >= 0 && id < sectors);
    return (id + 1) * size;
  };
  const sector = async (id: number) => view(await read(file, offset(id), size, signal));
  const add = (id: number) => {
    if (id === -1) return;
    offset(id);
    requireFormat(fat.length < count && !used.has(id));
    fat.push(id);
    used.add(id);
  };
  for (let index = 0; index < 109; index++) add(i32(header, 76 + index * 4));
  let dif = i32(header, 68);
  for (let index = 0; index < difCount; index++) {
    requireFormat(!used.has(dif));
    used.add(dif);
    const data = await sector(dif);
    for (let i = 0; i < perFat - 1; i++) add(i32(data, i * 4));
    dif = i32(data, size - 4);
  }
  requireFormat(fat.length === count && (dif === -2 || difCount === 0 && dif === -1));
  // FAT lookups are random-access. Bound the sector cache even for large Drive files.
  const fatCache = new Map<number, DataView>();
  const next = async (id: number) => {
    offset(id);
    const table = fat[Math.floor(id / perFat)];
    let data = fatCache.get(table);
    if (!data) {
      data = await sector(table);
      if (fatCache.size === 64) fatCache.delete(fatCache.keys().next().value!);
      fatCache.set(table, data);
    }
    return i32(data, id % perFat * 4);
  };
  const fatIds = new Set(fat);
  for (const id of used) requireFormat(await next(id) === (fatIds.has(id) ? -3 : -4));

  const chain = async (first: number, maximum: number) => {
    const ids: number[] = [];
    let id = first;
    while (id !== -2) {
      requireFormat(ids.length < maximum && !used.has(id));
      used.add(id);
      ids.push(id);
      id = await next(id);
    }
    return ids;
  };
  const lengthOf = (data: DataView, at: number) => {
    const length = Number(data.getBigUint64(at + 120, true));
    requireFormat(length > 0 && length <= file.size);
    return length;
  };
  const directory = await chain(i32(header, 48), MAX_DIRECTORY / size);
  requireFormat(directory.length > 0 && (version !== 4 || i32(header, 40) === directory.length));
  const entries = await Promise.all(directory.map(sector));
  const perDirectory = size / 128;
  const root = entries[0];
  requireFormat(root.getUint8(66) === 5);
  const pending = [i32(root, 76)];
  const seen = new Set([0]);
  const candidates: { kind: string; data: DataView; at: number }[] = [];
  const utf16 = new TextDecoder('utf-16le');
  while (pending.length) {
    const id = pending.pop()!;
    if (id === -1) continue;
    requireFormat(id >= 0 && id < directory.length * perDirectory && !seen.has(id));
    seen.add(id);
    const data = entries[Math.floor(id / perDirectory)];
    const at = id % perDirectory * 128;
    const kind = data.getUint8(at + 66);
    const length = u16(data, at + 64);
    requireFormat((kind === 1 || kind === 2) && length >= 4 && length <= 64 && length % 2 === 0 && u16(data, at + length - 2) === 0);
    pending.push(i32(data, at + 68), i32(data, at + 72));
    if (kind !== 2) continue;
    const name = utf16.decode(new Uint8Array(data.buffer, data.byteOffset + at, length - 2)).toLowerCase();
    const format = compoundNames.get(name);
    if (format) candidates.push({ kind: format, data, at });
  }
  requireFormat(candidates.length === 1 && candidates[0].kind === extension);
  const { data, at } = candidates[0];
  const length = lengthOf(data, at);
  const first = i32(data, at + 116);
  let firstOffset: number;
  if (length >= 4096) {
    const expected = Math.ceil(length / size);
    const stream = await chain(first, expected);
    requireFormat(stream.length === expected);
    firstOffset = offset(stream[0]);
  } else {
    const miniCount = i32(header, 64);
    requireFormat(miniCount > 0 && miniCount <= sectors);
    const miniFat = await chain(i32(header, 60), miniCount);
    requireFormat(miniFat.length === miniCount);
    const rootLength = lengthOf(root, 0);
    const rootCount = Math.ceil(rootLength / size);
    const stream = await chain(i32(root, 116), rootCount);
    requireFormat(stream.length === rootCount);
    const miniSeen = new Set<number>();
    let id = first;
    let data: DataView | undefined;
    let table = -1;
    for (let index = 0; index < Math.ceil(length / 64); index++) {
      const sectorIndex = Math.floor(id / perFat);
      requireFormat(id >= 0 && id * 64 + 64 <= rootLength && sectorIndex < miniFat.length && !miniSeen.has(id));
      miniSeen.add(id);
      if (!data || table !== sectorIndex) {
        table = sectorIndex;
        data = await sector(miniFat[table]);
      }
      id = i32(data, id % perFat * 4);
    }
    requireFormat(id === -2);
    firstOffset = offset(stream[Math.floor(first * 64 / size)]) + first * 64 % size;
  }
  if (extension === 'hwp') {
    requireFormat(length >= 36);
    const identifier = await read(file, firstOffset, 36, signal);
    requireFormat(ascii(identifier, 0, 17) === 'HWP Document File' &&
      identifier.subarray(17, 32).every((byte) => byte === 0) && identifier[35] === 5);
  }
}

export function matchesNotePreview(mime: string, bytes: Uint8Array): boolean {
  switch (mime) {
    case 'application/pdf': return ascii(bytes, 0, 5) === '%PDF-';
    case 'image/png': return prefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/jpeg': return prefix(bytes, [0xff, 0xd8, 0xff]);
    case 'image/webp': return ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP';
    case 'image/gif':
      return bytes.length >= 13 && ['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6)) &&
        Boolean((bytes[6] | bytes[7]) && (bytes[8] | bytes[9]));
    default: return false;
  }
}

export async function validateNoteUpload(file: File, signal: AbortSignal): Promise<boolean> {
  const extension = cleanNoteFileName(file.name).split('.').pop()!.toLowerCase();
  const mime = noteFileMime(file.name);
  if (!mime || !file.size) return false;
  try {
    if (mime.startsWith('text/')) await validateText(file, signal);
    else if (mime.startsWith('image/') || mime === 'application/pdf') {
      return matchesNotePreview(mime, await read(file, 0, Math.min(file.size, 13), signal));
    } else if (extension === 'rtf') {
      const bytes = await read(file, 0, Math.min(file.size, 6), signal);
      return ascii(bytes, 0, 5) === '{\\rtf' && bytes[5] >= 48 && bytes[5] <= 57;
    } else if (['hwp', 'doc', 'xls', 'ppt'].includes(extension)) {
      await validateCompound(file, extension, signal);
    } else {
      await validateZip(file, extension, mime, signal);
    }
    return true;
  } catch {
    signal.throwIfAborted();
    return false;
  }
}
