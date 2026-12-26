'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES, DEFAULT_ME } = require('../support/mock-app');

const [A, B, C] = [301,302,303].map(n => '00000000-0000-4000-8000-000000000' + n);
const categories = [A,B,C].map((id, sortOrder) => ({
  id, sortOrder, name: ['Jazz','Pop','Empty'][sortOrder], songCount: [3,1,0][sortOrder], onHome: true,
}));
const songs = FIXTURES.longSongs(4).map((s,i) => ({
  ...s, title: ['Amber','Blue','Coral','Dawn'][i], categoryIds: [[A,B],[A],[A],[]][i],
  lastDate: ['2024-01-01','2025-02-02',null,null][i], totalSeconds: [1,0,0,60][i],
}));
async function start(page, index = 0, player) {
  await mockApp(page, { ...STATES.userData, songs, songDetail: { song: songs[index], sessions: [], takes: [] },
    routes: [[url => url.pathname === '/api/v1/categories', route => route.fulfill({ json: { categories } })]] });
  await page.route('**/api/v1/songs/by-video/**', route => route.fulfill({ json: { song: songs[index] } }));
  if (player) await page.route(/https:\/\/(www\.)?youtube\.com\/.*/, route => route.fulfill({
    contentType: 'application/javascript', body: '(' + player.toString() + ')(); window.onYouTubeIframeAPIReady?.();',
  }));
  await page.goto('/practice.html?v=' + songs[index].videoId);
  await expect(page.locator('#folderSortSelect')).toBeEnabled();
}
async function pick(page, value, id = 'folderSortSelect') {
  await page.locator('#' + id).click();
  await page.locator('#' + id + '-list [data-value="' + value + '"]').click();
}
const folder = (page, id) => pick(page, id, 'folderSelect');
const mode = (page, value, id = 'folderSortSelect') =>
  expect(page.locator('#' + id)).toHaveAttribute('data-value', value);
const labels = { ko: ['최근 연습순','오래 안 한 순','아직 안 한 곡'],
  en: ['Recent','Least recent','Unpracticed'], ja: ['最近の練習順','久しぶり順','未練習の曲'] };
for (const width of [390,768,1150,1280]) for (const lang of Object.keys(labels)) {
  test('YT4 E7 ' + width + ' ' + lang, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 600 : 900 });
    await page.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light' });
    await page.addInitScript(l => localStorage.setItem('ulp:lang', l), lang);
    await start(page);
    const box = page.locator('#folderSortSelect');
    await box.scrollIntoViewIfNeeded();
    const [a,b] = await Promise.all([page.locator('#folderSelect').boundingBox(),box.boundingBox()]);
    expect(Math.abs(a.y+a.height/2-b.y-b.height/2)).toBeLessThanOrEqual(1);
    for (const id of ['folderSortSelect','drawerSortSelect']) {
      if (id === 'drawerSortSelect') await page.locator('#libBtn').click();
      const trigger = page.locator('#' + id);
      for (const label of labels[lang]) {
        await trigger.click();
        const opts = page.locator('#' + id + '-list [role=option]');
        await expect(opts).toHaveCount(7);
        const item = opts.nth(4 + labels[lang].indexOf(label));
        await expect(item).toHaveText(label);
        await item.scrollIntoViewIfNeeded();
        await expect(item).toBeInViewport({ ratio: 0.99 });
        await item.click();
        await expect(trigger).toHaveText(label);
        expect(await trigger.locator('> span').first().evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

const rows = page => page.locator('#folderList li[data-song-id] .t');
test('YT4 E1 분류별 기억과 새로고침', async ({ page }) => {
  await start(page);
  await folder(page,A);
  await pick(page,'recent');
  await expect(rows(page)).toHaveText(['Blue','Amber','Coral']);
  await folder(page,B);
  await mode(page,'custom');
  await folder(page,A);
  await mode(page,'recent');
  await page.reload();
  await folder(page,A);
  await mode(page,'recent');
  await pick(page,'stale');
  await expect(rows(page)).toHaveText(['Amber','Blue','Coral']);
});

test('YT4 E2 개수, 현재 곡, 빈 상태와 복귀, 새로고침', async ({ page }) => {
  await start(page);
  await expect(page.locator('#songArtist')).toBeVisible();
  await pick(page,'unpracticed');
  await expect(rows(page)).toHaveText(['Blue','Coral']);
  await expect(page.locator('#folderCount')).toContainText('2곡');
  await expect(page.getByText('현재 곡은 이 폴더에 없습니다')).toHaveCount(0);
  await page.locator('#folderSelect').click();
  await expect(page.locator('#folderSelect-list [data-value="__all"]')).toContainText('4곡');
  await page.keyboard.press('Escape');
  await folder(page,B);
  await mode(page,'custom');
  await pick(page,'recent');
  await pick(page,'unpracticed');
  await expect(page.getByText('이 폴더에는 아직 안 한 곡이 없어요.')).toBeVisible();
  await page.getByRole('button',{name:'모든 곡 보기'}).click();
  await mode(page,'recent');
  await expect(page.locator('#folderSortSelect')).toBeFocused();
  await expect(rows(page)).toHaveText(['Amber']);
  await folder(page,C);
  await pick(page,'unpracticed');
  await expect(page.locator('#folderList')).toHaveText('이 폴더에는 곡이 없습니다');
  await folder(page,'__all');
  await pick(page,'unpracticed');
  await page.reload();
  await mode(page,'custom');
  await expect(rows(page)).toHaveCount(4);
});

test('YT4 E3 서랍·전체 공유와 0곡 폴더, 서랍에서 곡 선택', async ({ page }) => {
  await start(page);
  await pick(page,'stale');
  await folder(page,A);
  await pick(page,'recent');
  await page.locator('#libBtn').click();
  await mode(page,'stale','drawerSortSelect');
  await pick(page,'unpracticed','drawerSortSelect');
  await expect(page.locator('#songs [data-folder]')).toHaveCount(4);
  await expect(page.locator('#songs [data-folder="'+B+'"]')).toContainText('이 폴더에는 아직 안 한 곡이 없어요.');
  await expect(page.locator('#songs [data-folder="__uncategorized"] button')).toContainText('0');
  await page.locator('#songs .t').filter({hasText:'Blue'}).click();
  await mode(page,'recent');
  await page.locator('#libBtn').click();
  await mode(page,'unpracticed','drawerSortSelect');
  await pick(page,'title','drawerSortSelect');
  await page.locator('#libClose').click();
  await mode(page,'recent');
  await folder(page,'__all');
  await mode(page,'title');
});

test('YT4 E4 EDIT에서 곡·폴더 핸들 분리와 수정·삭제 진입', async ({ page }) => {
  await start(page);
  await folder(page,A);
  await page.locator('#folderEditBtn').click();
  const handles = page.locator('#folderList [data-drag-scope="inline"]');
  await expect(handles).toHaveCount(3);
  await pick(page,'unpracticed');
  await expect(handles).toHaveCount(0);
  await expect(page.locator('#folderList [data-card-del]')).toHaveCount(2);
  await rows(page).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await pick(page,'recent');
  await expect(handles).toHaveCount(0);
  await page.locator('#libBtn').click();
  await page.locator('#libEditBtn').click();
  const drawer = page.locator('#songs [data-drag-scope^="drawer:"]');
  await expect(drawer).toHaveCount(3);
  await pick(page,'unpracticed','drawerSortSelect');
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('#songs [data-drag-scope="drawer-folders"]')).toHaveCount(3);
});

async function practice(page, keep) {
  await page.clock.install({ time: new Date('2026-12-26T02:00:00Z') });
  await startWithPlayer(page);
  const saved = [];
  await page.route('**/api/v1/practice/save', async route => {
    const input = route.request().postDataJSON();
    saved.push(input);
    await route.fulfill({ json: { ok: true, keep: keep || input.addSeconds < 60 } });
  });
  await pick(page,'recent');
  await pick(page,'unpracticed');
  await page.locator('#playBtn').click();
  await page.clock.runFor(62000);
  const done = page.waitForResponse('**/api/v1/practice/save');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('s');
  await (await done).finished();
  expect(saved.some(x => x.songId === songs[2].id && x.addSeconds >= 60)).toBe(true);
  await expect(rows(page)).toHaveText(['Blue','Coral']);
  await expect(page.locator('#folderList')).not.toContainText('12/26');
}

async function startWithPlayer(page) {
  await start(page,2,() => {
    window.YT = { PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 }, Player: function(el,opts) {
      queueMicrotask(() => opts.events.onReady());
      return {
        getCurrentTime: () => 15, getDuration: () => 150, getAvailablePlaybackRates: () => [1,0.75],
        setPlaybackRate() {}, seekTo() {}, destroy() {},
        playVideo() { opts.events.onStateChange({ data: 1 }); },
        pauseVideo() { opts.events.onStateChange({ data: 2 }); },
      };
    }};
  });

  await expect(page.locator('#playBtn')).toBeEnabled();
}

for (const keep of [true,false]) {
  test('YT4 E5 자동 저장 뒤 곡 변경 keep=' + keep, async ({ page }) => {
    await practice(page,keep);
    await rows(page).first().click();
    await expect(rows(page)).toHaveText(keep ? ['Coral','Blue'] : ['Blue']);
    await pick(page,'recent');
    await expect(rows(page)).toHaveText(['Coral','Blue','Amber','Dawn']);
    await expect(page.locator('#folderList')).toContainText('12/26');
  });
}

test('YT4 E6 계정 교체 시 기억·필터·미반영 저장 격리', async ({ page }) => {
  await practice(page,false);
  const id = '00000000-0000-4000-8000-000000000099';
  await page.route('**/api/v1/me', route => route.fulfill({ json: { ...DEFAULT_ME, id } }));
  const b = songs.map(s => ({ ...s, title: 'B ' + s.title }));
  await page.route('**/api/v1/songs', route => route.fulfill({ json: { songs: b } }));
  await page.route('**/api/v1/songs/by-video/**', route => route.fulfill({ json: { song: b[2] } }));
  await page.evaluate(id => {
    localStorage.setItem('ulp:song-sort:' + id, JSON.stringify({ __all: 'stale' }));
    const session = { access_token: 'test-b', user: { id } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    return window.__supabaseAuthListener('SIGNED_IN', session);
  }, id);
  await mode(page,'stale');
  await expect(rows(page)).toHaveText(b.map(s => s.title));
  await pick(page,'unpracticed');
  await expect(rows(page)).toHaveText(['B Blue','B Coral']);
  await expect(page.locator('#folderList')).not.toContainText('12/26');
});

test('YT4 E5 서랍 조회 중 저장·정렬 뒤 지연 응답, 다음 조회는 서버 값 우선', async ({ page }) => {
  await start(page,2);
  let held;
  await page.route('**/api/v1/songs', route => { held = route; }, { times: 1 });
  await page.locator('#libBtn').click();
  await expect.poll(() => !!held).toBe(true);
  await page.locator('#libClose').click();
  await page.route('**/api/v1/practice/save', route => route.fulfill({ json: { keep: true } }));
  const saved = page.waitForResponse('**/api/v1/practice/save');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('s');
  await (await saved).finished();
  await pick(page,'recent');
  await expect(rows(page).first()).toHaveText('Coral');
  const updated = songs.map(s => ({ ...s, title: s.title + '!' }));
  await held.fulfill({ json: { songs: updated } });
  await expect(rows(page).first()).toHaveText('Coral!');
  await page.locator('#libBtn').click();
  await page.locator('#libClose').click();
  await expect(rows(page).first()).toHaveText('Blue');
  await pick(page,'stale');
  await expect(rows(page)).toHaveText(['Amber','Blue','Coral','Dawn']);
});

test('YT4 E1 가상 폴더와 저장 실패는 화면 안에서만 기억', async ({ page }) => {
  await start(page);
  const key = 'ulp:song-sort:' + DEFAULT_ME.id;
  await folder(page,'__artist:artist');
  await pick(page,'stale');
  expect(await page.evaluate(k => localStorage.getItem(k),key)).toBeNull();
  await page.evaluate(k => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(id, value) {
      if (id === k) throw new Error('quota');
      return write.call(this,id,value);
    };
  },key);
  await folder(page,A);
  await pick(page,'recent');
  await folder(page,'__artist:artist');
  await mode(page,'stale');
  await folder(page,A);
  await mode(page,'recent');
  await page.reload();
  await folder(page,A);
  await mode(page,'custom');
});
