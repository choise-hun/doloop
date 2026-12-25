// NT-3 블록 본문 v1 규약 단위 테스트(E2). 명세 개발산출물/명세/NT-3_구현명세.md §4·§8.1
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const body = import('../frontend/src/lib/blockNoteBody.mts');
const workspace = import('../frontend/src/lib/noteWorkspace.mts');
const textImport = import('../frontend/src/lib/markdownToBlocks.mts');

test('UX1-3b validates the optional rich-text fields and normalizes drawing strokes', async () => {
  const { decodeBody, encodeBody, blockIssue } = await body;
  const stroke = { id: 's1', t: 'hl', c: 'yellow', w: 0.018, p: [0, 0.5, 1, 1] };
  const blocks = [
    { type: 'paragraph', text: '**literal**' },
    { type: 'check', checked: true, text: '==marked==', format: 'markdown' },
    { type: 'code', text: '  print()', language: 'py' },
    { type: 'drawing', strokes: [stroke] },
  ];
  assert.deepEqual(decodeBody(encodeBody(blocks)).doc.blocks, blocks);
  assert.equal(blockIssue({ type: 'drawing', strokes: [] }), null);
  for (const bad of [
    [stroke, stroke], [{ ...stroke, id: ' ' }], [{ ...stroke, p: [0, 1, 0] }],
    [{ ...stroke, p: [-0.1, 2] }], [{ ...stroke, p: [0, NaN] }],
    [{ ...stroke, w: 0.019 }], [{ ...stroke, c: 'purple' }], [{ ...stroke, extra: 1 }],
  ]) assert.equal(blockIssue({ type: 'drawing', strokes: bad }), 'drawing');
  assert.equal(blockIssue({ ...blocks[0], format: 'html' }), 'text');
});

const utf8 = (text) => new TextEncoder().encode(text).buffer;

test('UX1-3b imports plain text and supported Markdown while retaining source text', async () => {
  const { textFileToBlocks, isTextNoteFile } = await textImport;
  assert.equal(isTextNoteFile('memo.MD'), true);
  assert.equal(isTextNoteFile('memo.md.pdf'), false);
  const plain = '  **한글** 😀\n\n  end  ';
  assert.deepEqual(textFileToBlocks(utf8('\uFEFF' + plain.replace(/\n/g, '\r\n')), '노트.TXT').blocks,
    [{ type: 'paragraph', text: plain }]);
  const html = '<b>literal HTML</b>';
  const md = ['# 제목', '- [X] 작업', '> 인용', '', '~~~ js', '  literal', '~~~~',
    '| A\\|A | B |', '| --- | :---: |', '| x | y |', html, '~~~', 'open'].join('\n');
  assert.deepEqual(textFileToBlocks(utf8(md), '노트.md').blocks, [
    { type: 'heading', text: '제목', format: 'markdown' },
    { type: 'check', checked: true, text: '작업', format: 'markdown' },
    { type: 'callout', text: '인용', format: 'markdown' },
    { type: 'paragraph', text: '', format: 'markdown' },
    { type: 'code', language: 'js', text: '  literal' },
    { type: 'table', rows: [['A|A', 'B'], ['x', 'y']] },
    { type: 'paragraph', text: html, format: 'markdown' },
    { type: 'paragraph', text: '~~~\nopen' },
  ]);
  const incomplete = ['A | B', '--- | ---', 'x | y | z'];
  assert.deepEqual(textFileToBlocks(utf8(incomplete.join('\n')), 'note.md').blocks.map((block) => block.text), incomplete);
});

test('UX1-3b checks encoding, source bytes, serialized body bytes, and structure independently', async () => {
  const { textFileToBlocks } = await textImport;
  const { BODY_MAX_BYTES, MAX_BLOCKS, bodyUtf8Bytes } = await body;
  const rejects = (data, name, reason) => assert.throws(() => textFileToBlocks(data, name), { reason });
  for (const input of ['', ' \r\n\t', 'a\0b']) rejects(utf8(input), 'a.txt', 'invalidText');
  rejects(Uint8Array.from([0xc3, 0x28]).buffer, 'a.txt', 'invalidText');
  rejects(utf8('a'.repeat(BODY_MAX_BYTES + 1)), 'a.txt', 'sourceLimit');
  rejects(utf8('a'.repeat(BODY_MAX_BYTES)), 'a.txt', 'bodyLimit');
  const overhead = bodyUtf8Bytes(textFileToBlocks(utf8('a'), 'a.txt')) - 1;
  const max = BODY_MAX_BYTES - overhead;
  assert.equal(bodyUtf8Bytes(textFileToBlocks(utf8('a'.repeat(max)), 'a.txt')), BODY_MAX_BYTES);
  rejects(utf8('a'.repeat(max + 1)), 'a.txt', 'bodyLimit');
  assert.equal(textFileToBlocks(utf8('line\n'.repeat(MAX_BLOCKS - 1)), 'a.md').blocks.length, MAX_BLOCKS);
  rejects(utf8('line\n'.repeat(MAX_BLOCKS)), 'a.md', 'structureLimit');
  rejects(utf8('a | b\n--- | ---\n' + 'x | y\n'.repeat(50)), 'a.md', 'structureLimit');
});

const UUID = '00000000-0000-4000-8000-000000000601';
const ALL = [
  { type: 'heading', text: '1. Cm7 → F7' },
  { type: 'paragraph', text: '첫 줄\n둘째 줄' },
  { type: 'callout', text: '메트로놈 2·4박' },
  { type: 'toggle', text: '대안', detail: 'Shell 보이싱' },
  { type: 'check', text: '72 BPM', checked: false },
  { type: 'table', rows: [['구간', '템포'], ['인트로', '84']] },
  { type: 'timestamp', source: 'youtube', target: 'jNQXAC9IVRw', sec: 42, label: '솔로' },
  { type: 'timestamp', source: 'tab', target: UUID, sec: 0 },
  { type: 'chord', label: 'G7', notes: [{ s: 0, f: 3 }, { s: 1, f: 2 }, { s: 5, f: 1 }] },
  { type: 'image', fileId: UUID, alt: '바레' },
  { type: 'file', fileId: UUID, name: '악보 1.pdf' },
];

test('NT3-B1 10종 블록 v1 왕복: encode → JSON → decode가 순서·값 그대로', async () => {
  const { decodeBody, encodeBody, invalidBlockIndex } = await body;
  const encoded = encodeBody(ALL);
  assert.equal(encoded.version, 1);
  assert.equal(invalidBlockIndex(ALL), -1);
  const decoded = decodeBody(JSON.parse(JSON.stringify(encoded)));
  assert.equal(decoded.ok, true);
  assert.equal(decoded.emptyInit, false);
  assert.deepEqual(decoded.doc.blocks, ALL);
});

test('NT3-B2 빈 {}는 빈 문단 초안(emptyInit) — 편집 전 저장 대상이 아니다', async () => {
  const { decodeBody, encodeBody, sameBody } = await body;
  const decoded = decodeBody({});
  assert.deepEqual(decoded, { ok: true, emptyInit: true, doc: { version: 1, blocks: [{ type: 'paragraph', text: '' }] } });
  assert.equal(sameBody(encodeBody(decoded.doc.blocks), encodeBody([{ type: 'paragraph', text: '' }])), true);
});

test('NT3-B3 미래 버전·알 수 없는 type·여벌 키·깨진 표는 ok:false(읽기 전용 보호)', async () => {
  const { decodeBody } = await body;
  const bad = [
    { version: 2, blocks: [] },
    { version: 1, blocks: [{ type: 'video', text: 'x' }] },
    { version: 1, blocks: [{ type: 'paragraph', text: 'x', color: 'red' }] },
    { version: 1, blocks: [{ type: 'table', rows: [['a', 'b'], ['c']] }] },
    { version: 1, blocks: [{ type: 'table', rows: [] }] },
    { version: 1, blocks: [{ type: 'check', text: 'x' }] },
    { version: 1, blocks: 'nope' },
    { version: 1, blocks: [], extra: true },
    [],
    null,
  ];
  for (const raw of bad) assert.equal(decodeBody(raw).ok, false, JSON.stringify(raw));
});

test('NT3-B4 timestamp·chord·image 필드 검사(대상·초·프렛·중복 현·UUID)', async () => {
  const { blockIssue } = await body;
  const ts = (over) => blockIssue({ type: 'timestamp', source: 'youtube', target: 'jNQXAC9IVRw', sec: 0, ...over });
  assert.equal(ts({}), null);
  assert.notEqual(ts({ target: 'short' }), null);
  assert.notEqual(ts({ source: 'tab' }), null); // tab이면 UUID
  assert.notEqual(ts({ sec: -1 }), null);
  assert.notEqual(ts({ sec: 86401 }), null);
  assert.notEqual(ts({ sec: 1.5 }), null);
  const chord = (over) => blockIssue({ type: 'chord', label: 'C', notes: [{ s: 0, f: 0 }], ...over });
  assert.equal(chord({}), null);
  assert.notEqual(chord({ label: '  ' }), null);
  assert.notEqual(chord({ label: 'x'.repeat(41) }), null);
  assert.notEqual(chord({ notes: [] }), null);
  assert.notEqual(chord({ notes: [{ s: 0, f: 25 }] }), null);
  assert.notEqual(chord({ notes: [{ s: 6, f: 1 }] }), null);
  assert.notEqual(chord({ notes: [{ s: 1, f: 1 }, { s: 1, f: 2 }] }), null);
  assert.notEqual(chord({ notes: [{ s: 0, f: 1, cls: 'x' }] }), null);
  assert.notEqual(blockIssue({ type: 'image', fileId: 'NOT-A-UUID', alt: '' }), null);
  assert.notEqual(blockIssue({ type: 'image', fileId: '0000000A-0000-4000-8000-00000000060B', alt: '' }), null); // 소문자 UUID만
});

test('NT3-B5 UTF-8 바이트: 한글 3·이모지 4바이트로 1MB 경계를 잰다(string.length 아님)', async () => {
  const { bodyUtf8Bytes, encodeBody, BODY_MAX_BYTES } = await body;
  const empty = bodyUtf8Bytes(encodeBody([{ type: 'paragraph', text: '' }]));
  const hangul = bodyUtf8Bytes(encodeBody([{ type: 'paragraph', text: '가'.repeat(10) }]));
  assert.equal(hangul - empty, 30);
  const emoji = bodyUtf8Bytes(encodeBody([{ type: 'paragraph', text: '🎸' }]));
  assert.equal(emoji - empty, 4);
  const fill = Math.floor((BODY_MAX_BYTES - empty) / 3);
  const atLimit = encodeBody([{ type: 'paragraph', text: '가'.repeat(fill) }]);
  assert.ok(bodyUtf8Bytes(atLimit) <= BODY_MAX_BYTES);
  assert.ok('가'.repeat(fill).length < BODY_MAX_BYTES / 2); // 글자 수로 재면 한도를 한참 못 미친다고 오판한다
  assert.ok(bodyUtf8Bytes(encodeBody([{ type: 'paragraph', text: '가'.repeat(fill + 1) }])) > BODY_MAX_BYTES);
});

test('NT3-B6 PLAYER 주소: YouTube 0초는 t=0 명시, TAB은 song=', async () => {
  const { timestampPracticeHref } = await body;
  assert.equal(timestampPracticeHref('jNQXAC9IVRw', 0), 'practice.html?v=jNQXAC9IVRw&t=0');
  assert.equal(timestampPracticeHref('jNQXAC9IVRw', 42), 'practice.html?v=jNQXAC9IVRw&t=42');
});

test('NT3-B7 시각·프렛·YouTube 입력 해석', async () => {
  const { parseClock, formatClock, fretsToNotes, notesToFrets, youtubeIdFrom } = await body;
  assert.equal(parseClock('0:00'), 0);
  assert.equal(parseClock('0:42'), 42);
  assert.equal(parseClock('1:15'), 75);
  assert.equal(parseClock('1:02:05'), 3725);
  assert.equal(parseClock('1:75'), null);
  assert.equal(parseClock('1:60:00'), null);
  assert.equal(parseClock('42'), null);
  assert.equal(parseClock('abc'), null);
  assert.equal(formatClock(75), '1:15');
  assert.equal(formatClock(3725), '1:02:05');
  assert.deepEqual(fretsToNotes(['3', '2', '0', '', '0', '1']), [{ s: 0, f: 3 }, { s: 1, f: 2 }, { s: 2, f: 0 }, { s: 4, f: 0 }, { s: 5, f: 1 }]);
  assert.equal(fretsToNotes(['25', '', '', '', '', '']), null);
  assert.equal(fretsToNotes(['x', '', '', '', '', '']), null);
  assert.deepEqual(notesToFrets([{ s: 0, f: 3 }, { s: 5, f: 1 }]), ['3', '', '', '', '', '1']);
  assert.equal(youtubeIdFrom('https://www.youtube.com/watch?v=jNQXAC9IVRw&t=3'), 'jNQXAC9IVRw');
  assert.equal(youtubeIdFrom('https://youtu.be/jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(youtubeIdFrom('jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(youtubeIdFrom('not a video'), null);
});

test('NT3-B8 첨부 참조 집합 · 표 편집 상한 · 새 블록 기본값', async () => {
  const { referencedFileIds, editTable, newBlock, blockIssue, TABLE_MAX_COLS } = await body;
  const a = [{ type: 'image', fileId: UUID, alt: '' }];
  const other = '00000000-0000-4000-8000-000000000602';
  assert.deepEqual([...referencedFileIds(a, [{ type: 'image', fileId: other, alt: '' }])].sort(), [UUID, other]);
  assert.deepEqual(editTable([['a', 'b']], 'addRow'), [['a', 'b'], ['', '']]);
  assert.equal(editTable([['a']], 'delRow'), null);
  assert.equal(editTable([['a']], 'delCol'), null);
  assert.equal(editTable([Array.from({ length: TABLE_MAX_COLS }, () => '')], 'addCol'), null);
  assert.equal(blockIssue(newBlock('table')), null);
  assert.notEqual(blockIssue(newBlock('timestamp')), null); // 입력 전에는 저장이 막힌다
  assert.notEqual(blockIssue(newBlock('chord')), null);
});

test('DCR H03 file 블록: 잘못된 ID·빈 이름·여벌 키 거절, 첨부 참조에 포함', async () => {
  const { blockIssue, decodeBody, referencedFileIds } = await body;
  const file = { type: 'file', fileId: UUID, name: 'a.pdf' };
  assert.equal(blockIssue(file), null);
  for (const bad of [{ ...file, fileId: 'x' }, { ...file, name: '' }, { ...file, name: 1 }, { type: 'file', fileId: UUID }]) {
    assert.notEqual(blockIssue(bad), null, JSON.stringify(bad));
  }
  assert.equal(decodeBody({ version: 1, blocks: [{ ...file, url: 'https://example.org' }] }).ok, false);
  assert.deepEqual([...referencedFileIds([file])], [UUID]); // 저장 뒤 정리에서 지워지지 않는다
});

test('NT3-W1 NOTES 종류 필터 블록 · imageOnly 업로드 검사', async () => {
  const { workspaceItems, checkUploadFiles } = await workspace;
  const docs = [
    { id: 'd1', kind: 'document', folderId: null, updatedAt: '2026-11-30T00:00:00Z' },
    { id: 'b1', kind: 'block', folderId: null, updatedAt: '2026-11-29T00:00:00Z' },
  ];
  const notes = [{ id: 'n1', folderId: null, createdAt: '2026-11-28T00:00:00Z' }];
  const keys = (kind) => workspaceItems(notes, docs, 'all', kind).map((item) => item.key);
  assert.deepEqual(keys('all'), ['doc:d1', 'doc:b1', 'ai:n1']);
  assert.deepEqual(keys('doc'), ['doc:d1']);
  assert.deepEqual(keys('block'), ['doc:b1']);
  assert.deepEqual(keys('ai'), ['ai:n1']);
  const pdf = [{ name: 'score.pdf', size: 10, type: 'application/pdf' }];
  assert.equal(checkUploadFiles(pdf, 'supabase', null).ok, true);
  assert.deepEqual(checkUploadFiles(pdf, 'supabase', null, { imageOnly: true }).issues, ['type']);
  assert.equal(checkUploadFiles([{ name: 'a.webp', size: 10, type: 'image/webp' }], 'supabase', null, { imageOnly: true }).ok, true);
});
