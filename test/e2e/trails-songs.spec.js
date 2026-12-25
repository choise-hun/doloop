// TRAILS 곡 탭 E2E (DP-2): 줄 목록·처음·최근 비교·필터·실패 상태. 화면계약_TRAILS기록.md §5.2
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES } = require('./support/mock-app');

const SONGS = FIXTURES.longSongs(3).map((song, i) => ({
  ...song, title: ['Sunny', 'Blue Bossa', 'Wave'][i], createdAt: '2026-10-01T00:00:00Z', lastDate: ['2026-12-24', '2025-12-24', null][i],
}));
const AUDIO = 'https://vefrfhafmiiivpgjhqiu.supabase.co/storage/v1/object/sign/takes/';
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const take = (id, recordedAt, storage = 'supabase') => ({
  id, sessionId: 's', recordedAt, a: null, b: null, rate: 1, durationSec: 2, mime: 'audio/wav', sizeBytes: 1000, storage, storageKey: id, memo: '',
});
const session = (song, takes) => ({
  id: `s-${song.id}`, songId: song.id, songTitle: song.title, songArtist: '', date: '2026-12-24', seconds: 60, minutes: 1, loops: 1,
  a: null, b: null, segment: '', rate: 1, memo: '', takes, videoId: song.videoId, mediaType: 'youtube',
});

/** 2초 8kHz 모노 WAV. 뒤로 갈수록 커진다 */
function wav() {
  const count = 16000;
  const out = Buffer.alloc(44 + count * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + count * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(8000, 24); out.writeUInt32LE(16000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) out.writeInt16LE(Math.round(Math.sin(i / 3) * 20000 * (i / count)), 44 + i * 2);
  return out;
}

/** opts.failTakes·failAudio는 검사 중에 바꿀 수 있다 */
async function open(page, opts = {}) {
  await page.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
  const seen = { urls: [], sessions: [], statuses: [] };
  const takes = opts.takes ?? [
    session(SONGS[0], [take('t-mid', '2026-12-10T03:00:00Z'), take('t-new', '2026-12-24T03:00:00Z')]),
    session(SONGS[0], [take('t-old', '2026-12-02T03:00:00Z')]),
    session(SONGS[1], [take('t-one', '2026-12-20T03:00:00Z')]),
  ];
  await mockApp(page, {
    ...STATES.user,
    songs: SONGS,
    routes: [
      [(url) => url.pathname === '/api/v1/songs', (route) => {
        const status = new URL(route.request().url()).searchParams.get('status') || '';
        seen.statuses.push(status);
        return json(route, { songs: status === 'done' ? [] : SONGS });
      }],
      [(url) => url.pathname === `/api/v1/songs/${SONGS[0].id}`, (route) => route.request().method() === 'PATCH'
        ? json(route, { ok: false, message: '저장 실패' }, 500) : route.fallback()],
      [(url) => url.pathname === '/api/v1/sessions', (route) => {
        const query = new URL(route.request().url()).searchParams;
        seen.sessions.push([query.get('from'), query.get('to')]);
        if (opts.failTakes) return json(route, { ok: false, message: '오류' }, 500);
        return json(route, { summary: { thisWeekSeconds: 0, thisMonthSeconds: 0 }, calendar: [],
          sessions: takes.filter((it) => it.date >= query.get('from') && it.date <= query.get('to')) });
      }],
      [(url) => /^\/api\/v1\/takes\/[^/]+\/url$/.test(url.pathname), (route) => {
        const id = new URL(route.request().url()).pathname.split('/')[4];
        seen.urls.push(id);
        return json(route, { url: AUDIO + id });
      }],
      [(url) => url.href.startsWith(AUDIO), (route) => opts.failAudio
        ? route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' } })
        : route.fulfill({ contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' }, body: wav() })],
    ],
  });
  await page.goto('/log.html#songs', { waitUntil: 'load' });
  await page.locator('.song-card').first().waitFor();
  return seen;
}
const row = (page, i) => page.locator('.song-card').nth(i);
const slot = (page, name) => page.locator(`[data-slot="${name}"]`);
const paused = (page) => page.locator('#songList audio').evaluate((el) => el.paused);

test('DP2-S1 줄마다 마지막 날짜·테이크 수, 처음에는 모두 접힘, 한 번에 한 곡', async ({ page }) => {
  const seen = await open(page);
  await expect(page.locator('.song-card-toggle em')).toHaveText(['3', '1', '0']);
  await expect(page.locator('.song-card-toggle small')).toHaveText(['마지막 12.24', '마지막 25.12.24', '기록 없음']);
  expect(seen.sessions).toEqual([['2025-12-24', '2026-12-24'], ['2026-12-25', '2026-12-25']]);
  await expect(page.locator('.song-card-toggle[aria-expanded="true"]')).toHaveCount(0);
  await expect(row(page, 0).getByRole('button')).toHaveAccessibleName('Sunny, 마지막 12.24, 테이크 3');

  await row(page, 1).locator('.song-card-toggle').click();
  await expect(row(page, 1)).toContainText('테이크가 하나라 아직 비교할 녹음이 없어요.');
  await row(page, 2).locator('.song-card-toggle').click();
  await expect(row(page, 2)).toContainText('아직 녹음된 테이크가 없어요.');
  await expect(page.locator('.song-card-toggle[aria-expanded="true"]')).toHaveCount(1);
  await row(page, 2).locator('.song-card-toggle').click();
  await expect(page.locator('.song-card-toggle[aria-expanded="true"]')).toHaveCount(0);
  expect(seen.urls).toEqual([]);
});

test('DP2-S2 처음·최근 비교: 실제 파형, 누른 쪽만 재생, 다시 누르면 멈춤, 접으면 정지', async ({ page }) => {
  const seen = await open(page);
  await row(page, 0).locator('.song-card-toggle').click();
  await expect(slot(page, 'a')).toContainText('처음 · 12.02 12:00 · 0:02');
  await expect(slot(page, 'b')).toContainText('최근 · 12.24 12:00 · 0:02');
  await expect(page.locator('[data-wave="ready"]')).toHaveCount(2);
  expect([...seen.urls].sort()).toEqual(['t-new', 't-old']);
  const heights = await slot(page, 'a').locator('rect').evaluateAll((els) => els.map((el) => Number(el.getAttribute('height'))));
  expect(heights).toHaveLength(44);
  expect(heights[40]).toBeGreaterThan(heights[10] * 2);

  await expect(slot(page, 'b')).toHaveAttribute('data-on', 'true');
  await expect(slot(page, 'b')).toHaveAttribute('aria-pressed', 'false');
  await slot(page, 'a').click();
  await expect(slot(page, 'a')).toHaveAttribute('aria-pressed', 'true');
  await expect(slot(page, 'b')).toHaveAttribute('data-on', 'false');
  await slot(page, 'b').click();
  await expect(slot(page, 'b')).toHaveAttribute('aria-pressed', 'true');
  await expect(slot(page, 'a')).toHaveAttribute('aria-pressed', 'false');
  await expect(slot(page, 'b')).toContainText('/ 0:02');
  await slot(page, 'b').click();
  await expect(slot(page, 'b')).toHaveAttribute('aria-pressed', 'false');
  expect(await paused(page)).toBe(true);

  await slot(page, 'a').click();
  await expect(slot(page, 'a')).toHaveAttribute('aria-pressed', 'true');
  await row(page, 0).locator('.song-card-toggle').click();
  await expect(page.locator('#songList audio')).toHaveCount(0);
});

test('DP2-S3 녹음을 읽지 못하면 평평한 선과 이유, 다시 누르면 새로 받아 재생', async ({ page }) => {
  const opts = { failAudio: true };
  await open(page, opts);
  await row(page, 0).locator('.song-card-toggle').click();
  await slot(page, 'b').click();
  await expect(row(page, 0).getByRole('alert')).toHaveText('재생 실패');
  await expect(page.locator('[data-wave="ready"]')).toHaveCount(0);
  opts.failAudio = false;
  await slot(page, 'b').click();
  await expect(slot(page, 'b')).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 0).getByRole('alert')).toHaveCount(0);
});

test('DP2-S4 테이크 조회 실패: 0으로 적지 않고 다시 시도', async ({ page }) => {
  const opts = { failTakes: true };
  await open(page, opts);
  await row(page, 0).locator('.song-card-toggle').click();
  await expect(row(page, 0).getByRole('alert')).toContainText('녹음 목록을 불러오지 못했어요.');
  await expect(page.locator('.song-card-toggle em')).toHaveText(['', '', '']);
  opts.failTakes = false;
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.locator('.song-card-toggle em')).toHaveText(['3', '1', '0']);
  await expect(slot(page, 'a')).toBeVisible();
});

test('DP2-S5 Drive 녹음은 펼치기만 해서는 읽지 않는다', async ({ page }) => {
  const google = [];
  page.on('request', (r) => { if (/googleapis\.com\/drive|accounts\.google\.com/.test(r.url())) google.push(r.url()); });
  const seen = await open(page, { takes: [session(SONGS[0], [take('d1', '2026-12-02T03:00:00Z', 'drive'), take('d2', '2026-12-24T03:00:00Z', 'drive')])] });
  const before = google.length;
  await row(page, 0).locator('.song-card-toggle').click();
  await expect(page.locator('[data-wave="flat"]')).toHaveCount(2);
  expect(google.length).toBe(before);
  expect(seen.urls).toEqual([]);
});

test('DP2-S6 K11 필터: 바로 적용·칩으로 해제, 빈 결과 문구', async ({ page }) => {
  const seen = await open(page);
  await page.locator('#songFilterBtn').click();
  await expect(page.getByRole('menuitemcheckbox')).toHaveText(['전체', '연습 중', '보류', '완료']);
  await page.getByRole('menuitemcheckbox', { name: '완료' }).click();
  await expect(page.locator('#songList')).toHaveText('이 상태의 곡이 없어요.');
  await page.locator('#songFilterClear').click();
  await expect(page.locator('.song-card')).toHaveCount(3);
  await expect(page.locator('#songFilterClear')).toHaveCount(0);
  expect(seen.statuses).toEqual(['', 'done', '']);
});

test('DP2-S7 K11 메모·K12 모두 보기: 뒤로 오면 펼친 곡 유지', async ({ page }) => {
  await open(page);
  await row(page, 0).locator('.song-card-toggle').click();
  await row(page, 0).getByRole('button', { name: '더 보기' }).click();
  await page.getByRole('menuitem', { name: '곡 메모' }).click();
  await expect(row(page, 0).getByPlaceholder('곡 메모')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: '곡 기록 모두 보기 →' }).click();
  await expect(page).toHaveURL(new RegExp(`song=${SONGS[0].id}`));
  await expect(page.locator('#detailTitle')).toHaveText('Sunny');
  await page.goBack();
  await expect(row(page, 0).locator('.song-card-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(slot(page, 'a')).toBeVisible();
});

test('DP2-L1 320~1280px에서 곡 줄·비교·⋯ 메뉴가 넘치지 않는다', async ({ page }) => {
  await open(page);
  await row(page, 0).locator('.song-card-toggle').click();
  await expect(slot(page, 'a')).toBeVisible();
  await row(page, 0).getByRole('button', { name: '더 보기' }).click();
  for (const width of [320, 360, 390, 768, 1150, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const over = await page.evaluate(() => {
      const wide = document.documentElement.clientWidth;
      return [...document.querySelectorAll('#songList *, #logTabs, #songFilters')].filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && (box.right > wide + 0.5 || box.left < -0.5);
      }).length + document.documentElement.scrollWidth - wide;
    });
    expect(over, `${width}px`).toBe(0);
  }
});

test('DP2-S8 메모 저장이 실패하면 탭을 다녀와도 초안이 남는다', async ({ page }) => {
  await open(page);
  await row(page, 0).locator('.song-card-toggle').click();
  await row(page, 0).getByRole('button', { name: '더 보기' }).click();
  await page.getByRole('menuitem', { name: '곡 메모' }).click();
  await row(page, 0).getByPlaceholder('곡 메모').fill('브리지 다시');
  const alerts = [];
  page.on('dialog', (dialog) => { alerts.push(dialog.message()); void dialog.dismiss(); });
  await page.getByRole('tab', { name: '기록' }).click();
  await expect.poll(() => alerts.length).toBe(1);
  await page.getByRole('tab', { name: '곡' }).click();
  await expect(row(page, 0).getByPlaceholder('곡 메모')).toHaveValue('브리지 다시');
});
