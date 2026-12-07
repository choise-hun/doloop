'use strict';
const assert = require('node:assert/strict');
const { before, test } = require('node:test');
const { imageZip, png } = require('./fixtures/note-image-zip');
let IMAGE_ZIP_LIMITS, prepareNoteImageZip, matchesNotePreview;
before(async () => {
  ({ IMAGE_ZIP_LIMITS, prepareNoteImageZip } = await import('../frontend/src/lib/noteImageZip.mts'));
  ({ matchesNotePreview } = await import('../frontend/src/lib/noteDocumentValidation.ts'));
});

const signal = () => new AbortController().signal;
const prepare = (data, limits, abort = signal()) => prepareNoteImageZip(new Blob([data]), matchesNotePreview, abort, limits);
const reason = (value) => ({ reason: value });

test('NF2-V1 stored, raw deflate, both descriptors, UTF-8 and CP437, skips and natural sort', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff]);
  const data = imageZip([
    { name: 'p/page10.png', method: 8, descriptor: 'signed' },
    { name: 'page02.png', method: 8, descriptor: 'unsigned' },
    { name: 'p/page2.png' }, { name: 'q/page2.png' },
    { name: '한글.jpg', bytes: jpeg },
    { name: Buffer.concat([Buffer.from([0x82]), Buffer.from('.JPEG')]), bytes: jpeg },
    { name: 'rgb.webp', bytes: Buffer.from('RIFFabcdWEBP') },
    { name: 'gray.gif', bytes: Buffer.from('47494638396101000100800000', 'hex') },
    { name: 'folder/', bytes: Buffer.alloc(0) },
    { name: '.hidden/a.png' }, { name: '__MACOSX/b.png' }, { name: 'hidden.png', attributes: 2 },
    { name: 'p\\..\\escape.png' }, { name: '/root.png' }, { name: 'd:drive.png' }, { name: 'link.png', attributes: 0xa0000000 },
    { name: 'x.svg' }, { name: 'empty.png', bytes: Buffer.alloc(0) },
    { name: 'fake.png', bytes: Buffer.from('not PNG') },
  ]);
  const result = await prepare(data);
  assert.deepEqual(result.files.map((f) => f.name), ['gray.gif', 'page2.png', 'page2.png', 'page02.png', 'page10.png', 'rgb.webp', 'é.JPEG', '한글.jpg']);
  assert.deepEqual(result.skipped, { type: 1, hidden: 3, path: 4, empty: 1, size: 0, signature: 1 });
  assert.deepEqual(Buffer.from(await result.files[1].arrayBuffer()), png);
});

test('NF2-V2 bounds, CRC, header agreement, unsupported formats and actual output', async () => {
  const limits = { archive: 4096, entries: 2, directory: 512, image: png.length, expanded: 2 * png.length };
  const good = { name: 'a.png' };
  const exact = imageZip([good, good]);
  assert.equal((await prepare(exact, { ...limits, archive: exact.length })).files.length, 2);
  await assert.rejects(prepare(exact, { ...limits, archive: exact.length - 1 }), reason('archive'));
  await assert.rejects(prepare(exact, { ...limits, entries: 1 }), reason('structure'));
  await assert.rejects(prepare(exact, { ...limits, directory: 101 }), reason('structure'));
  assert.equal((await prepare(exact, { ...limits, directory: 102 })).files.length, 2);
  await assert.rejects(prepare(exact, { ...limits, expanded: 2 * png.length - 1 }), reason('structure'));
  assert.equal((await prepare(exact, { ...limits, image: png.length - 1 })).skipped.size, 2);
  for (const entry of [{ ...good, flags: 1 }, { ...good, method: 12 }, { ...good, method: 8, size: 0xffffffff }]) {
    await assert.rejects(prepare(imageZip([entry])), reason('unsupported'));
  }
  await assert.rejects(prepare(imageZip([good], { endDisk: 1 })), reason('unsupported'));
  for (const entry of [{ ...good, crc: 5 }, { ...good, offset: 1 }, { ...good, method: 8, size: png.length + 1 }]) {
    await assert.rejects(prepare(imageZip([good, entry])), reason('damaged'));
  }
  const bomb = imageZip([good, { name: 'overshoot.png', bytes: Buffer.alloc(128 * 1024), method: 8, size: 16 }]);
  await assert.rejects(prepare(bomb, limits), reason('output'));
  const ctl = new AbortController();
  ctl.abort();
  await assert.rejects(prepare(exact, limits, ctl.signal), { name: 'AbortError' });
});

test('NF2-V2 product sizes include exact declared boundaries and skip oversized images', async () => {
  const { archive, entries, directory, image, expanded } = IMAGE_ZIP_LIMITS;
  const empty = imageZip([]);
  const positioned = imageZip([], { prefix: Buffer.alloc(archive - empty.length) });
  assert.equal((await prepare(positioned)).files.length, 0);
  await assert.rejects(prepare(new Blob([positioned, Uint8Array.of(0)])), reason('archive'));
  const dirs = Array.from({ length: entries }, () => ({ name: 'd/', bytes: Buffer.alloc(0) }));
  assert.equal((await prepare(imageZip(dirs))).files.length, 0);
  await assert.rejects(prepare(imageZip([...dirs, dirs[0]])), reason('structure'));
  const commentRows = Array.from({ length: 128 }, (_, i) => {
    const length = Math.min(65_535, directory - 128 * 48 - i * 65_535);
    return { name: 'd/', bytes: Buffer.alloc(0), comment: Buffer.alloc(length) };
  });
  assert.equal((await prepare(imageZip(commentRows))).files.length, 0);
  commentRows.at(-1).comment = Buffer.alloc(commentRows.at(-1).comment.length + 1);
  await assert.rejects(prepare(imageZip(commentRows)), reason('structure'));
  const imageBytes = Buffer.alloc(image);
  png.copy(imageBytes);
  assert.equal((await prepare(imageZip([{ name: 'large.png', bytes: imageBytes, method: 8 }]))).files[0].size, image);
  const declarations = [{ name: 'large.png', method: 8, size: image + 1 },
    { name: 'other.bin', method: 8, size: expanded - image - 1 }];
  assert.equal((await prepare(imageZip(declarations))).skipped.size, 1);
  declarations[1].size++;
  await assert.rejects(prepare(imageZip(declarations)), reason('structure'));
});

test('NF2-V2 pako fallback accepts a complete raw stream and rejects overflow', async () => {
  const prior = globalThis.DecompressionStream;
  globalThis.DecompressionStream = undefined;
  try {
    assert.equal((await prepare(imageZip([{ name: 'ok.png', method: 8 }]))).files.length, 1);
    await assert.rejects(prepare(imageZip([{ name: 'long.png', method: 8, size: 1 }])), reason('output'));
    const { deflateRawSync } = require('node:zlib');
    const packed = Buffer.concat([deflateRawSync(png), Buffer.from([0x11])]);
    await assert.rejects(prepare(imageZip([{ name: 'trailing.png', method: 8, packed }])), reason('damaged'));
  } finally {
    globalThis.DecompressionStream = prior;
  }
});
