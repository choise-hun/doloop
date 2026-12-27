// DCR-1 G03·G04 잔여: HOME 전 구역의 계정 역순 응답, 재생 전환·중복, 링크 동등성, 모달 중복 — 검증명세 §2
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES, DEFAULT_ME } = require('./support/mock-app');
const { COMMUNITY_PRO_ME, communityRoutes } = require('./support/community-fixtures');

const B = '00000000-0000-4000-8000-000000000099';
const SONG = STATES.userData.songs[0];
const ZONES = '#weeklyStreakCard,#recentSongCard,#songs,#categoryRow,#progressionPickerSection,#recentNoteCard,#homeCommunityBanner';
const LISTS = ['songs', 'sessions', 'notes', 'note-docs', 'progressions', 'categories'];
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
  songs: { songs: [{ ...SONG, title: 'OLD-A' }] }, notes: { notes: [{ ...FIXTURES.note, title: 'OLD-A' }] }, 'note-docs': { docs: [] },
  sessions: { calendar: [{ date: '2026-12-26', totalSeconds: 6600 }], sessions: [] }, progressions: { progressions: [] },
  ['songs/' + SONG.id]: { song: SONG, sessions: [{ loops: 9123, lastPracticedAt: '2026-12-21T05:32:00Z' }], takes: [] },
};
for (const status of [200, 503]) for (const [zone, paths] of [['목록 6종', LISTS], ['곡 상세', ['songs/' + SONG.id]]])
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
    await expect(page.locator('#songs a')).toHaveCount(4);
    await expect(page.locator('#recentNoteBody li')).toHaveCount(1);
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

test('G04 최근 녹음 이중 클릭·정지·재개', async ({ page }) => {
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
  await take.click();
  await expect(take).toHaveText('▶');
  await expect.poll(() => live(page)).toBeLessThanOrEqual(1);
  await take.click();
  await expect(take).toHaveText('❚❚');
  await expect.poll(() => live(page)).toBe(1);
  expect(urls).toHaveLength(1);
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
  await expect(page.locator('#songs a')).toHaveCount(4);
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
  await page.route('**/api/v1/sessions?*', route => {
    const monday = new URL(route.request().url()).searchParams.get('today') === '2026-12-21';
    return route.fulfill({json:{...FIXTURES.sessions,calendar:monday ? [] : [{date:'2026-12-20',totalSeconds:600}]}});
  });
  await page.goto('/index.html');
  const player = page.locator('#weeklyStreakCard strong').first();
  await expect(player).toHaveText('10');
  const play = page.locator('#recentTakePlay');
  await play.click();
  await expect(play).toHaveText('❚❚');
  await page.clock.fastForward(3000);
  await expect(player).toHaveText('0');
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
    if (songsFirst && !empty) await expect(page.locator('#songs')).toContainText('불러오는 중');
    else if (songsFirst) await expect(page.locator('#songs')).toContainText('아직 곡이 없어요');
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
    await mockApp(page,{...STATES.guest,local:{'ulp:week-view':'bars',...(date?{'ulp:v:jNQXAC9IVRw':JSON.stringify({date,pos:10})}:{})}});
    await page.goto('/index.html');
    await expect(page.locator('#goPhrase')).toHaveText(expected);
    await expect(page.locator('#streakDays[data-week-view=bars] [data-count="1"] i')).toHaveCount(date?1:0);
    await expect(page.locator('#weeklyStreakCard strong').first()).toHaveText('—');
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

for (const path of ['songs','notes','note-docs']) for (const status of [200,500]) {
  test('HM2 B01 '+path+' 지연·잘못된 응답·재시도 '+status, async ({page}) => {
    await mockApp(page, {...STATES.user,local:{'ulp:week-view':'bars'}});
    let release;
    const hold = new Promise(r => { release = r; });
    await page.route('**/api/v1/'+path, async route => {
      await hold;
      await route.fulfill({status,json:{}});
    }, {times:1});
    await page.goto('/');
    const input = page.locator('#goUrl');
    await input.fill('keep');
    await expect(page.locator('#weeklyStreakCard')).toBeVisible();
    release();
    await page.locator(path === 'songs' ? '#songs [role=status] button' : '#recentNoteCard [role=status] button').click();
    await expect(page.locator('#weeklyStreakCard,#categoryRow,#songs,#recentNoteBody')).toHaveCount(0);
    expect(await page.evaluate(()=>localStorage['ulp:week-view'])).toBe('bars');
    await expect(input).toHaveValue('keep');
    await expect(input).toBeAttached();
    await expect(page.locator('#progRefBox')).toBeVisible();
  });
}

for(const mode of ['ai','doc','both','partial']) test('B01 B07 노트 단독과 부분 실패 '+mode,async({page})=>{
  const doc={id:'D /?',title:'DOC',updatedAt:'2026-12-25T00:00:00Z'};
  const note={...FIXTURES.note,id:'A /?',headline:'',title:'AI'};
  await mockApp(page,{...STATES.user,local:{'ulp:week-view':'bars'},notes:mode==='doc'?[]:[note],docs:mode==='ai'?[]:[doc]});
  const reads=[];
  page.on('request', r=>{if(/\/api\/v1\/(notes|note-docs)\//.test(r.url())) reads.push(r.url());});
  if(mode==='partial') await page.route('**/api/v1/note-docs',r=>r.fulfill({json:{docs:null}}),{times:1});
  await page.goto('/');
  await expect(page.locator('#songs')).toContainText('아직 곡이 없어요');
  await expect(page.locator('#categoryRow')).toBeVisible();
  await expect(page.locator('#streakDays[data-week-view=bars] small')).toHaveCount(7);
  if(mode==='ai'||mode==='partial'){
    await expect(page.locator('#recentNoteLink')).toHaveAttribute('href','note.html?id='+encodeURIComponent(note.id));
    await expect(page.locator('#recentNoteHeadline')).toHaveText(note.channel);
  }
  if(mode==='partial') await page.locator('#recentNoteCard [role=status] button').click();
  if(mode!=='ai'){
    await expect(page.locator('#recentNoteTitle')).toHaveText(doc.title);
    await expect(page.locator('#recentNoteLink')).toHaveAttribute('href','note.html?doc='+encodeURIComponent(doc.id));
    await expect(page.locator('#recentNoteThumbLink,#recentNoteHeadline')).toHaveCount(0);
  }
  await expect(page.locator('#recentNoteBody li')).toHaveCount(1);
  expect(reads).toEqual([]);
});

for (const offset of [-84,-83,0,1]) test('B02 달력 실패 후 경계 재선택 '+offset,async({page})=>{
  const today='2026-12-27';
  await page.clock.setFixedTime(new Date(today+'T03:00:00Z'));
  const date=new Date(Date.parse(today)+offset*86400000).toISOString().slice(0,10);
  const songs=FIXTURES.longSongs(2);
  await mockApp(page,{...STATES.user,songs,sessions:{calendar:[],sessions:[{date,seconds:1,songId:songs[1].id}]}});
  await page.route('**/api/v1/sessions?*',r=>r.fulfill({status:500,json:{message:'calendar'}}),{times:1});
  await page.goto('/');
  await expect(page.locator('#recentSongTitle')).toHaveText(SONG.title);
  await expect(page.locator('#streakDays [data-count]')).toHaveCount(0);
  await page.getByRole('button',{name:'다시 시도'}).click();
  await expect(page.locator('#streakDays [data-count]')).toHaveCount(7);
  await expect(page.locator('#recentSongTitle')).toHaveText(songs[offset>=-83&&offset<=0?1:0].title);
});

for(const mode of ['same','new','other','empty']) test('B04 자정 녹음 교체 '+mode,async({page})=>{
  await page.clock.install({time:new Date('2026-12-20T14:59:00Z')});
  await page.clock.pauseAt(new Date('2026-12-20T14:59:58Z'));
  await audioProbe(page);
  await open(page,withTake);
  const other=STATES.userData.songs[1];
  await page.route('**/api/v1/sessions?*',route=>{
    const date=new URL(route.request().url()).searchParams.get('today');
    return route.fulfill({json:{calendar:[],sessions:[{date,seconds:1,songId:mode==='other'&&date.endsWith('21')?other.id:SONG.id}]}});
  });
  let calls=0, release;
  const hold=new Promise(r=>{release=r;});
  await page.route(/\/api\/v1\/songs\/[a-f0-9-]+$/,async route=>{
    const song=route.request().url().endsWith(other.id)?other:SONG;
    if(++calls>1) await hold;
    const takes=calls===1?[TAKE]:mode==='empty'?[]:mode==='new'?[{...TAKE,id:'new',durationSec:12}]:[TAKE];
    await route.fulfill({json:{song,sessions:[{loops:calls,seconds:10,date:'2026-12-21'}],takes}});
  });
  await page.goto('/');
  const play=page.locator('#recentTakePlay');
  await play.click();
  await expect(play).toHaveText('❚❚');
  await page.clock.fastForward(3000);
  await expect.poll(()=>calls).toBeGreaterThanOrEqual(mode==='other'?3:2);
  if(mode==='other') await expect(play).toHaveCount(0);
  else await expect(play).toHaveText('❚❚');
  release();
  await expect(page.locator('#recentSongBody small')).toContainText('×'+calls);
  await expect.poll(()=>live(page)).toBe(mode==='same'?1:0);
  if(mode==='empty') await expect(play).toHaveCount(0);
  else await expect(play).toHaveText(mode==='same'?'❚❚':'▶');
  if(mode==='new') await expect(page.locator('#recentTakeTime')).toHaveText('0:12');
});

for(const mode of ['broken','other','empty','denied','unowned']) test('B03 캐시 '+mode,async({page})=>{
  const key='ulp:recentSong';
  const cached={uid:mode==='other'?B:DEFAULT_ME.id,
    song:{...SONG,title:'CACHE',videoId:mode==='unowned'?'abcdefghij9':SONG.videoId}};
  const value=mode==='broken'?'{':JSON.stringify(cached);
  await mockApp(page,{...STATES.userData,local:{[key]:value}});
  if(mode==='denied') await page.addInitScript(()=>{
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k==='ulp:recentSong'&&v.includes('Neo-Soul')) throw new Error('denied');
      return save.call(this,k,v);
    };
  });
  let songs,calendar;
  await page.route('**/api/v1/songs',r=>{songs=r;});
  await page.route('**/api/v1/sessions?*',r=>{calendar=r;});
  await page.goto('/');
  await expect.poll(()=>!!songs&&!!calendar).toBe(true);
  if(mode==='broken'||mode==='other') await expect(page.locator('#recentSongTitle')).toHaveCount(0);
  else await expect(page.locator('#recentSongTitle')).toHaveText('CACHE');
  await songs.fulfill({json:{songs:mode==='empty'?[]:[SONG]}});
  if(mode==='unowned') await expect(page.locator('#recentSongTitle')).toHaveCount(0);
  await calendar.fulfill({json:FIXTURES.sessions});
  const read=()=>page.evaluate(k=>localStorage.getItem(k),key);
  if(mode==='empty'){
    await expect.poll(read).toBeNull();
    await expect(page.locator('#recentSongTitle')).toHaveCount(0);
  }else{
    await expect(page.locator('#recentSongTitle')).toHaveText(SONG.title);
    if(mode==='denied') expect(await read()).toBe(value);
    else await expect.poll(async()=>JSON.parse(await read()).song.title).toBe(SONG.title);
  }
});
