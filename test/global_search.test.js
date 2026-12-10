// UR2-1 전역 검색 순수 함수 (UR2S-01·UR2S-02) — 개발산출물/명세/UR2_구현명세.md §3.5·§7
'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');

let G;
before(async () => {
  G = await import('../frontend/src/lib/globalSearch.mts');
});

test('UR2S-01 정규화·포함·시작 우선·5개 상한', () => {
  assert.equal(G.normalizeSearch('  ＡＵＴＵＭＮ   Leaves '), 'autumn leaves');
  const songs = [
    { title: 'Fly Me to the Moon', artist: 'Sinatra' },
    { title: 'Autumn Leaves', artist: 'Kosma' },
    { title: 'Blue Bossa', artist: 'Autumn Trio' },
    { title: 'autumn in new york', artist: 'Duke' },
    { title: 'Late AUTUMN', artist: 'X' },
    { title: 'Ａｕｔｕｍｎ Song', artist: 'Y' },
    { title: 'Autumn Waltz', artist: 'Z' },
  ];
  const got = G.filterAndRank(songs, 'ＡＵＴＵＭＮ', (s) => [s.title, s.artist]);
  assert.equal(got.length, 5, '6개가 맞아도 5개까지');
  // 제목이 검색어로 시작하는 것 4개가 원래 순서로 먼저, 그다음 포함
  assert.deepEqual(got.map((s) => s.title), [
    'Autumn Leaves', 'autumn in new york', 'Ａｕｔｕｍｎ Song', 'Autumn Waltz', 'Blue Bossa',
  ]);
  assert.deepEqual(G.filterAndRank(songs, '   ', (s) => [s.title]), [], '빈 검색어는 결과 없음');
  assert.deepEqual(G.filterAndRank(songs, 'zzz', (s) => [s.title]), []);
});

test('UR2S-02 묶음 순서: FEED는 커뮤니티 먼저, 0건 묶음 제외', () => {
  assert.deepEqual(G.searchGroupOrder(true), ['community', 'songs', 'notes']);
  assert.deepEqual(G.searchGroupOrder(false), ['songs', 'community', 'notes']);
  assert.deepEqual(G.searchGroupOrder(false, { songs: 0, community: 2, notes: 1 }), ['community', 'notes']);
  assert.deepEqual(G.searchGroupOrder(true, { songs: 3 }), ['songs']);
});
