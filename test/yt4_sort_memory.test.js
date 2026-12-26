'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('YT4 U3 계정·폴더별 기억, 다른 탭의 변경 유지, 기본값과 사라진 분류 삭제', async () => {
  const { readSongSort, writeSongSort } = await import('../frontend/src/lib/songSortMemory.mts');
  const data = new Map();
  const storage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v) };
  const read = () => Object.fromEntries(readSongSort('a', storage));
  const write = (id, mode, cats = null) => writeSongSort('a', id, mode, cats, storage);
  write('x', 'recent');
  writeSongSort('b', 'x', 'title', null, storage);
  assert.equal(readSongSort('b', storage).get('x'), 'title');
  assert.deepEqual(read(), { x: 'recent' });
  data.set('ulp:song-sort:a', JSON.stringify({ ...read(), y: 'stale', __all: 'title' }));
  write('__uncategorized','added_desc');
  assert.deepEqual(read(), { x: 'recent', y: 'stale', __all: 'title', __uncategorized: 'added_desc' });
  write('x','custom',new Set(['x']));
  assert.deepEqual(JSON.parse(data.get('ulp:song-sort:a')), { __all: 'title', __uncategorized: 'added_desc' });
});

test('YT4 U3 깨진 JSON·형식·미지원 값과 저장소 오류', async () => {
  const { readSongSort, writeSongSort } = await import('../frontend/src/lib/songSortMemory.mts');
  for (const raw of ['{','null','["recent"]','{"x":"unknown","y":"unpracticed"}']) {
    assert.equal(readSongSort('a', { getItem: () => raw }).size, 0);
  }
  const fail = () => { throw new Error('blocked'); };
  assert.equal(readSongSort('a', { getItem: fail }).size, 0);
  assert.equal(writeSongSort('a','x','recent',null,{ getItem: () => null, setItem: fail }), false);
  assert.equal(writeSongSort('a','x','recent',null,{ getItem: fail, setItem: assert.fail }), false);
});
