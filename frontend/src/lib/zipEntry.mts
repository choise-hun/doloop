export class ZipOutputLimit extends Error {}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc;
});

function rawDecompressor() {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    return new DecompressionStream('deflate-raw');
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return null;
  }
}

async function inflateWithPako(blob: Blob, append: (chunk: Uint8Array) => void, signal: AbortSignal) {
  const { Inflate } = await import('pako');
  const inflater = new Inflate({ raw: true, chunkSize: 16 * 1024 });
  let remainingInput = () => 0;
  inflater.onStart = (stream) => { remainingInput = () => stream.avail_in; };
  inflater.onData = append;
  const chunkSize = 4096;
  let at = 0;
  let yieldedAt = performance.now();
  while (at < blob.size && !inflater.ended) {
    signal.throwIfAborted();
    const end = Math.min(at + chunkSize, blob.size);
    const input = new Uint8Array(await blob.slice(at, end).arrayBuffer());
    signal.throwIfAborted();
    if (!inflater.push(input, end === blob.size)) throw new Error('Invalid DEFLATE stream');
    at = end;
    if (performance.now() - yieldedAt >= 12) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      yieldedAt = performance.now();
    }
  }
  if (!inflater.ended || inflater.err || at !== blob.size || remainingInput()) throw new Error('Invalid DEFLATE stream');
}

export async function extractZipEntry(
  packed: Blob,
  method: number,
  size: number,
  expectedCrc: number,
  signal: AbortSignal,
  countOutput?: (length: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  signal.throwIfAborted();
  const bytes = new Uint8Array(size);
  let at = 0;
  let crc = 0xffffffff;
  const append = (chunk: Uint8Array) => {
    countOutput?.(chunk.length);
    if (at + chunk.length > size) throw new ZipOutputLimit();
    bytes.set(chunk, at);
    at += chunk.length;
    for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  };
  const stream = method === 8 ? rawDecompressor() : null;
  if (method === 8 && !stream) {
    await inflateWithPako(packed, append, signal);
  } else {
    const input = packed.stream();
    const reader = (stream ? input.pipeThrough(stream) : input).getReader();
    const cancel = () => { void reader.cancel().catch(() => undefined); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      for (;;) {
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        append(value);
      }
    } finally {
      cancel();
      signal.removeEventListener('abort', cancel);
    }
  }
  signal.throwIfAborted();
  if (at !== size || ((~crc) >>> 0) !== (expectedCrc >>> 0)) throw new Error('ZIP entry size or CRC mismatch');
  return bytes;
}
