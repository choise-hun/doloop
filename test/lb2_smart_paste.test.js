// test/lb2_smart_paste.test.js
// LB-2 T2-1~T2-4: Smart Paste 다중 URL 파서·아티스트별 그룹(명세 개발산출물/명세/LB_구현명세.md §2.1)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../frontend/src/lib/smartPaste.mts');
const vid = (n) => 'v' + String(n).padStart(10, '0'); // 11자 영상 ID

test('T2-1 줄바꿈·공백·쉼표·세미콜론·탭 + watch·shorts·youtu.be·embed·맨 ID 혼합 5건', async () => {
  const { parseMultipleYoutubeUrls } = await load();
  const raw = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s',
    'https://youtube.com/shorts/9bZkp7q19f0 , https://youtu.be/3JZ_D3ELwOQ?si=x',
    '\thttps://www.youtube.com/embed/kJQP7kiw5Fk;JGwWNGJdvx8  ',
  ].join('\n');
  const r = parseMultipleYoutubeUrls(raw);
  assert.deepEqual(r.videoIds, ['dQw4w9WgXcQ', '9bZkp7q19f0', '3JZ_D3ELwOQ', 'kJQP7kiw5Fk', 'JGwWNGJdvx8']);
  assert.equal(r.duplicateInInput, 0);
  assert.equal(r.invalidTokens, 0);
  assert.equal(r.truncatedCount, 0);
});

test('T2-2 중복 2건 + 무효 토큰 2건 + 고유 55건 → 50건 유지, 5건 잘림', async () => {
  const { parseMultipleYoutubeUrls, MAX_BATCH_VIDEO_IDS } = await load();
  assert.equal(MAX_BATCH_VIDEO_IDS, 50);
  const ids = Array.from({ length: 55 }, (_, i) => vid(i));
  const tokens = ids.map((id) => 'https://youtu.be/' + id);
  tokens.splice(3, 0, 'https://www.youtube.com/watch?v=' + ids[0]); // 중복 1
  tokens.push(ids[54]); // 중복 2(잘린 영역의 ID도 중복으로 센다)
  tokens.push('hello', 'https://example.com/watch?x=1'); // 무효 2
  const r = parseMultipleYoutubeUrls(tokens.join(' '));
  assert.equal(r.videoIds.length, 50);
  assert.deepEqual(r.videoIds, ids.slice(0, 50), '입력 순서를 지킨다');
  assert.equal(r.duplicateInInput, 2);
  assert.equal(r.invalidTokens, 2);
  assert.equal(r.truncatedCount, 5);
});

test('T2-3 단일 재생목록 URL·단일 영상 URL은 Smart Paste가 가로채지 않는다', async () => {
  const { isMultiYoutubeInput } = await load();
  assert.equal(isMultiYoutubeInput('https://www.youtube.com/playlist?list=PLabcdefghij'), false);
  assert.equal(isMultiYoutubeInput('  https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghij  '), false);
  assert.equal(isMultiYoutubeInput('https://youtu.be/dQw4w9WgXcQ'), false);
  assert.equal(isMultiYoutubeInput('https://youtu.be/dQw4w9WgXcQ\nhttps://youtu.be/dQw4w9WgXcQ'), false, '같은 영상 2번은 1곡');
  assert.equal(isMultiYoutubeInput(''), false);
  assert.equal(isMultiYoutubeInput('https://youtu.be/dQw4w9WgXcQ https://youtu.be/9bZkp7q19f0'), true);
  // 여러 줄이면 재생목록 URL이 섞여 있어도 영상 ID로 본다
  assert.equal(
    isMultiYoutubeInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc\nhttps://youtu.be/9bZkp7q19f0'),
    true
  );
});

test('T2-4 buildArtistGroups: 대소문자·공백 병합, 곡 수 내림차순 → 이름순, 미지정 맨 아래', async () => {
  const { buildArtistGroups, ARTIST_FOLDER_PREFIX, UNKNOWN_ARTIST_KEY } = await load();
  const songs = [
    { id: '1', artist: '  John Mayer ' },
    { id: '2', artist: '' },
    { id: '3', artist: 'john mayer' },
    { id: '4', artist: 'Adele' },
    { id: '5', artist: '   ' },
    { id: '6', artist: 'Beatles' },
    { id: '7', artist: 'JOHN MAYER' },
    { id: '8', artist: 'adele' },
    { id: '9', artist: '  ' },
    { id: '10', artist: '  ' },
    { id: '11', artist: null },
  ];
  const groups = buildArtistGroups(songs, '아티스트 미지정');
  assert.deepEqual(
    groups.map((g) => [g.name, g.songs.map((s) => s.id)]),
    [
      ['John Mayer', ['1', '3', '7']],
      ['Adele', ['4', '8']],
      ['Beatles', ['6']],
      ['아티스트 미지정', ['2', '5', '9', '10', '11']],
    ],
    '미지정은 곡 수가 가장 많아도 맨 아래'
  );
  assert.equal(groups[0].key, ARTIST_FOLDER_PREFIX + 'john mayer');
  assert.equal(groups[3].key, UNKNOWN_ARTIST_KEY);
  assert.deepEqual(buildArtistGroups([], 'x'), []);
});

test('YT-3c 같은 이름의 채널과 아티스트를 구별하고 채널만 대소문자 병합', async () => {
  const { buildArtistGroups } = await load();
  const groups = buildArtistGroups([
    { artist: 'Room', channel: 'Other' }, { artist: '', channel: ' Room ' },
    { artist: ' ', channel: 'room' }, { artist: '', channel: '' },
  ], '미지정');
  assert.deepEqual(groups.map(g => [g.name, g.songs.length]), [['Room · 채널', 2], ['Room', 1], ['미지정', 1]]);
  assert.equal(new Set(groups.map(g => g.key)).size, 3);
});
