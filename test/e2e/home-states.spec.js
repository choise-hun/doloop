// DCR-1 G03·G04 잔여: HOME 전 구역의 계정 역순 응답, 재생 전환·중복, 링크 동등성, 모달 중복 — 검증명세 §2
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES } = require('./support/mock-app');
const { COMMUNITY_PRO_ME, EPISODE_POST_1, communityRoutes } = require('./support/community-fixtures');

const B = '00000000-0000-4000-8000-000000000099';
const SONG = STATES.userData.songs[0];
const ZONES = '#weeklyStreakCard,#recentSongCard,#betterFrame,#vaultFrame,#discover';
const LISTS = ['songs', 'sessions', 'me/instrument-practice-runs/summary', 'notes', 'note-docs', 'progressions', 'community/episode-logs', 'categories', 'curation/home'];
const api = (url) => url.pathname.slice('/api/v1/'.length);
const open = (page, over = {}) => mockApp(page, { ...STATES.userData, me: COMMUNITY_PRO_ME, routes: communityRoutes(), ...over });

async function signInB(page) {
  await page.route('**/api/v1/me', (route) => route.fulfill({ json: { ...COMMUNITY_PRO_ME, id: B } }));
  await page.evaluate((id) => {
    const session = { access_token: 'test-b', user: { id } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    window.__supabaseAuthListener('SIGNED_IN', session);
  }, B);
}

const OLD = {
  'me/instrument-practice-runs/summary': { thisWeekSeconds: 7380 },
  songs: { songs: [{ ...SONG, title: 'OLD-A' }] }, notes: { notes: [{ ...FIXTURES.note, title: 'OLD-A' }] }, 'note-docs': { docs: [] },
  sessions: { calendar: [{ date: '2026-12-26', totalSeconds: 6600 }], sessions: [] }, progressions: { progressions: [] },
  'community/episode-logs': { posts: [{ ...EPISODE_POST_1, title: 'OLD-A', youtubeTitle: 'OLD-A' }] },
  ['songs/' + SONG.id]: { song: SONG, sessions: [{ loops: 9123, lastPracticedAt: '2026-12-21T05:32:00Z' }], takes: [] },
};
for (const status of [200, 503]) for (const [zone, paths] of [['목록 9종', LISTS], ['곡 상세', ['songs/' + SONG.id]]])
  test(`G03 A의 ${zone} ${status} 응답이 B 조회 뒤 역순으로 와도 B 화면 불변`, async ({ page }) => {
    await open(page);
    const held = [], done = [], asB = new Set();
    let phase = 'A';
    await page.route((url) => paths.includes(api(url)), async (route) => {
      const key = api(new URL(route.request().url()));
      if (phase === 'B') { asB.add(key); return route.fallback(); }
      await new Promise((resolve) => held.push(resolve));
      await route.fulfill({ status, json: status === 503 ? { message: 'OLD-A' } : OLD[key] ?? {} }).catch(() => {}); // 취소된 요청
      done.push(key);
    });
    await page.goto('/index.html');
    await expect.poll(() => held.length).toBe(paths.length);
    phase = 'B';
    await signInB(page);
    await expect.poll(() => asB.size).toBe(paths.length);
    await expect(page.locator('#songs a')).toHaveCount(3);
    await expect(page.locator('#feedChannel ~ ul li')).toHaveCount(2);
    let before = [];
    await expect.poll(async () => { // B 화면이 다 그려져 더 바뀌지 않을 때까지
      const last = before.join();
      before = await page.locator(ZONES).allInnerTexts();
      return before.join() === last;
    }, { intervals: [300] }).toBe(true);
    for (const resolve of held.reverse()) resolve();
    await expect.poll(() => done.length).toBe(paths.length);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await page.locator(ZONES).allInnerTexts()).toEqual(before);
    await expect(page.locator('body')).not.toContainText(/OLD-A|×9123|14:32|이번 주 123분/);
  });

/** 실제 소리 대신 재생 중인 요소 수를 센다 */
async function audioProbe(page) {
  await page.addInitScript(() => {
    const live = window.__live = new Set(), proto = HTMLMediaElement.prototype;
    window.__plays = 0;
    proto.play = function () { window.__plays++; live.add(this); this.dispatchEvent(new Event('play')); this.dispatchEvent(new Event('playing')); return Promise.resolve(); };
    proto.pause = function () { live.delete(this); this.dispatchEvent(new Event('pause')); };
  });
}
const TAKE = { id: '00000000-0000-4000-8000-00000000c002', sessionId: '00000000-0000-4000-8000-00000000d001', recordedAt: '2026-11-03T10:00:00Z',
  a: 12, b: 48, rate: 0.75, durationSec: 45, mime: 'audio/webm', sizeBytes: 9000, storage: 'supabase', storageKey: 'u/new.webm', memo: '', completed: false };
const withTake = { songDetail: { song: SONG, sessions: [], takes: [TAKE] }, takeUrl: { url: 'https://vefrfhafmiiivpgjhqiu.supabase.co/take-new.wav' } };
const live = (page) => page.evaluate(() => window.__live.size);

test('G04 최근 녹음 이중 클릭은 한 번만 재생하고, ON AIR와 번갈아 눌러도 동시에 울리지 않는다', async ({ page }) => {
  await audioProbe(page);
  await open(page, withTake);
  const urls = [];
  page.on('request', (request) => { if (/\/takes\/[^/]+\/url$/.test(request.url())) urls.push(request.url()); });
  await page.goto('/index.html');
  const take = page.locator('#recentTakePlay');
  await take.dblclick();
  await expect(take).toHaveText('❚❚');
  expect(urls).toHaveLength(1);
  expect(await page.evaluate(() => window.__plays)).toBe(1);
  const air = page.locator('[data-align-group^="homeTools"]').getByRole('button', { name: '최근 녹음 재생' });
  await air.click();
  await expect(take).toHaveText('▶');
  await expect.poll(() => live(page)).toBeLessThanOrEqual(1);
  await take.click();
  await expect(take).toHaveText('❚❚');
  await expect.poll(() => live(page)).toBe(1);
  await expect(air).toHaveText('▶');
});

test('G03 재생 중 계정 전환·로그아웃·화면 이동이면 소리가 멈추고 이전 녹음이 남지 않는다', async ({ page }) => {
  await audioProbe(page);
  await open(page, withTake);
  await page.goto('/index.html');
  await page.click('#recentTakePlay');
  await expect.poll(() => live(page)).toBe(1);
  await signInB(page);
  await expect.poll(() => live(page)).toBe(0);
  await expect(page.locator('#recentTakePlay')).toHaveText('▶');
  await page.click('#recentTakePlay');
  await expect.poll(() => live(page)).toBe(1);
  await page.click('#weeklyStreakCard');
  await expect(page).toHaveURL(/log\.html|community\.html/);
  await expect.poll(() => live(page)).toBe(0);
  await page.goBack();
  await page.click('#recentTakePlay');
  await expect.poll(() => live(page)).toBe(1);
  await page.evaluate(() => {
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session: null }, error: null });
    window.__supabaseAuthListener('SIGNED_OUT', null);
  });
  await expect.poll(() => live(page)).toBe(0);
  await expect(page.locator('#recentTakePlay')).toHaveCount(0);
});

test('G04 HOME의 모든 내부 링크: 눌러서 이동한 화면과 주소로 직접 연 화면이 같다', async ({ page }) => {
  test.setTimeout(90000);
  await open(page, withTake);
  await page.goto('/index.html');
  await expect(page.locator('#songs a')).toHaveCount(3);
  await page.waitForLoadState('networkidle');
  const links = () => page.locator('main a[href]:not([target="_blank"]):visible');
  const hrefs = await links().evaluateAll((items) => [...new Set(items.map((item) => item.getAttribute('href')))]);
  expect(hrefs.length).toBeGreaterThan(8);
  const seen = async () => {
    await page.waitForLoadState('networkidle');
    const url = new URL(page.url());
    return { url: url.pathname + url.search + url.hash, heading: await page.locator('h1').allInnerTexts(), current: await page.locator('nav [aria-current="page"]').allInnerTexts() };
  };
  let visited = 0;
  for (const href of hrefs) {
    await page.goto('/index.html');
    await page.waitForLoadState('networkidle');
    const link = page.locator(`main a[href="${href}"]:visible`).first();
    if (!await link.count()) continue; // CUE는 매번 다른 진행을 뽑는다
    visited++;
    await link.click({ position: { x: 8, y: 8 } });
    await expect(page).not.toHaveURL(/index\.html/);
    const inApp = await seen();
    await page.goto('/' + href);
    const direct = await seen();
    expect.soft(direct, href).toEqual(inApp);
    await page.reload();
    expect.soft(await seen(), href + ' 새로고침').toEqual(direct);
  }
  expect(visited).toBeGreaterThan(8);
});

test('G04 가져오기를 연달아 눌러도 모달은 하나, 닫으면 0', async ({ page }) => {
  await open(page);
  await page.goto('/index.html');
  await page.fill('#goUrl', 'https://www.youtube.com/watch?v=abcdefghij1&list=PL1');
  await page.locator('#goImport').evaluate((button) => { button.click(); button.click(); });
  await expect(page.locator('#playlistImportModal')).toHaveCount(1);
  await page.click('#playlistClose');
  await expect(page.locator('#playlistImportModal')).toHaveCount(0);
});

test('DCR-4a 자정 재조회 중 같은 곡의 재생을 끊지 않고 월요일 지표로 전환', async ({page}) => {
  await page.clock.install({time:new Date('2026-12-20T14:59:00Z')});
  await page.clock.pauseAt(new Date('2026-12-20T14:59:58Z'));
  await audioProbe(page);
  await open(page,withTake);
  await page.route('**/instrument-practice-runs/summary?*', route => {
    const monday = new URL(route.request().url()).searchParams.get('today') === '2026-12-21';
    return route.fulfill({json:{thisWeekSeconds:monday ? 1 : 1200}});
  });
  await page.route('**/api/v1/sessions?*', route => {
    const monday = new URL(route.request().url()).searchParams.get('today') === '2026-12-21';
    return route.fulfill({json:{...FIXTURES.sessions,summary:{thisWeekSeconds:monday ? 0 : 600}}});
  });
  await page.goto('/index.html');
  const player = page.locator('#betterPlayerBtn small');
  await expect(player).toHaveText('이번 주 10분');
  await expect(page.locator('#betterChordsBtn small')).toHaveText('이번 주 20분');
  const play = page.locator('#recentTakePlay');
  await play.click();
  await expect(play).toHaveText('❚❚');
  await page.clock.fastForward(3000);
  await expect(player).toHaveText('이번 주 0분');
  await expect(page.locator('#betterChordsBtn small')).toHaveText('이번 주 1분 미만');
  await expect(page.locator('#betterPlayerBtn i[data-lit=true]')).toHaveCount(0);
  await expect(play).toHaveText('❚❚');
  expect(await live(page)).toBe(1);
});

const story = 'What’s the story?', yet = 'Do you have the time?', played = 'Let it happen';
for (const [songsFirst,empty,seconds] of [[true,true,1],[true,false,0],[false,false,1],[false,true,0]]) {
  test('HM-1 H2 응답 순서 '+[songsFirst,empty,seconds], async ({page}) => {
    await page.clock.setFixedTime(new Date('2026-12-27T03:00:00Z'));
    await open(page);
    const held = {};
    await page.route(url=>['songs','sessions'].includes(api(url)),r=>{ held[api(new URL(r.request().url()))]=r; });
    await page.goto('/index.html');
    await expect.poll(()=>Object.keys(held).length).toBe(2);
    const phrase=page.locator('#goPhrase');
    await expect(phrase).toHaveCount(1);
    await expect(phrase).toBeEmpty();
    const songs=()=>held.songs.fulfill({json:{songs:empty?[]:[SONG]}});
    const calendar=()=>held.sessions.fulfill({json:{calendar:[{date:'2026-12-27',totalSeconds:seconds}],sessions:[]}});
    await (songsFirst?songs:calendar)();
    if (songsFirst) await expect(page.locator('#songs')).not.toContainText('불러오는 중');
    else await expect(page.locator('#weeklyStreakCard strong').first()).toHaveText('0');
    await expect(phrase).toHaveText(songsFirst&&empty?story:'');
    const input=page.locator('#goUrl');
    await input.fill('원문');
    await input.evaluate(el=>el.setSelectionRange(0,1));
    await (songsFirst?calendar:songs)();
    await expect(phrase).toHaveText(empty?story:seconds?played:yet);
    await expect(input).toBeFocused();
    expect(await input.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd])).toEqual(['원문',0,1]);
  });
}
for (const [date,expected] of [['',story],['2026-12-26',yet],['2026-12-27',played]]) {
  test('HM-1 H2 guest '+expected, async ({page})=>{
    await page.clock.setFixedTime(new Date('2026-12-27T03:00:00Z'));
    await mockApp(page,{...STATES.guest,local:date?{'ulp:v:jNQXAC9IVRw':JSON.stringify({date,pos:10})}:{}});
    await page.goto('/index.html');
    await expect(page.locator('#goPhrase')).toHaveText(expected);
  });
}

test('HM-1 H2 목록 오류·재시도와 계정 전환 중 붙여넣기 폐기',async({page})=>{
  await open(page,{sessions:{calendar:[],sessions:[]}});
  let hits=0;
  await page.route(url=>api(url)==='songs',r=>++hits===1?r.fulfill({status:503,json:{message:'failed'}}):r.fulfill({json:{songs:hits===2?[]:[SONG]}}));
  await page.goto('/index.html');
  const phrase=page.locator('#goPhrase');
  await expect(phrase).toHaveText(yet);
  await page.getByRole('button',{name:'다시 시도'}).first().click();
  await expect(phrase).toHaveText(story);
  const original = await page.evaluate(async()=> (await window.ULAuth.getClient().auth.getSession()).data.session);
  await page.fill('#goUrl','계정 A');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{readText:()=>new Promise(ok=>window.finishPaste=ok)}}));
  await page.getByRole('button',{name:'붙여넣기'}).click();
  await signInB(page);
  await expect(phrase).toHaveText(yet);
  await expect(page.locator('#goUrl')).toHaveValue('');
  await page.fill('#goUrl','계정 B');
  await page.route('**/api/v1/me',r=>r.fulfill({json:COMMUNITY_PRO_ME}));
  await page.evaluate(session=>{
    window.ULAuth.getClient().auth.getSession=async()=>({data:{session},error:null});
    window.__supabaseAuthListener('SIGNED_IN',session);
  },original);
  await expect.poll(()=>hits).toBe(4);
  await expect(phrase).toHaveText(yet);
  await page.evaluate(()=>window.finishPaste('A'));
  await expect(page.locator('#goUrl')).toHaveValue('');
  await expect(page.locator('#goUrl')).not.toBeFocused();
});
