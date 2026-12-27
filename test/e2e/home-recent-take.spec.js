// WP-2 홈 RECENT 카드 최신 녹음 ▶ (개발산출물/명세/WP_구현명세.md §3·§5 WP2-E1~E5)
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES, DEFAULT_ME } = require('./support/mock-app');

const gsiStub = `window.google = { accounts: { oauth2: { initTokenClient: (cfg) => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'mock-drive-token', expires_in: '3600' }), 0) }) } } };`;
const SONGS = FIXTURES.longSongs(3);
const SONG = SONGS[0];
const OLD_TAKE = {
  id: '00000000-0000-4000-8000-00000000c001',
  sessionId: '00000000-0000-4000-8000-00000000d001',
  recordedAt: '2026-11-01T10:00:00Z',
  a: 12, b: 48, rate: 0.75, durationSec: 30, mime: 'audio/webm', sizeBytes: 9000,
  storage: 'supabase', storageKey: 'u/old.webm', memo: '', completed: false,
};
const NEW_TAKE = { ...OLD_TAKE, id: '00000000-0000-4000-8000-00000000c002', recordedAt: '2026-11-03T10:00:00Z', durationSec: 45, storageKey: 'u/new.webm' };
const DRIVE_TAKE = { ...NEW_TAKE, id: '00000000-0000-4000-8000-00000000c003', storage: 'drive', storageKey: 'drive-file-wp2' };
const B_ID = '00000000-0000-4000-8000-000000000099';
const DETAIL_RE = /\/api\/v1\/songs\/[a-f0-9-]+$/;
const STORAGE_ORIGIN = 'https://vefrfhafmiiivpgjhqiu.supabase.co'; // 홈 CSP media-src 허용 도메인
const SILENT_WAV = Buffer.concat([
  // 8 kHz · 8-bit mono PCM, 800 samples
  Buffer.from('524946464403000057415645666d74201000000001000100401f0000401f0000010008006461746120030000', 'hex'),
  Buffer.alloc(800, 128),
]);

/** 실제 디코딩 없이 재생 호출을 기록한다 */
async function stubAudio(page, rejectPlays = []) {
  await page.addInitScript((failures) => {
    window.__audioLog = [];
    let plays = 0;
    const P = HTMLMediaElement.prototype;
    P.play = function () {
      window.__audioLog.push('play:' + this.getAttribute('src'));
      if (failures.includes(++plays)) return Promise.reject(new Error('Playback rejected'));
      return Promise.resolve();
    };
    P.pause = function () { window.__audioLog.push('pause'); };
  }, rejectPlays);
}

function countRequests(page, re) {
  const hits = [];
  page.on('request', (req) => { if (re.test(new URL(req.url()).pathname)) hits.push(req.url()); });
  return hits;
}

async function mockSignedAudio(page) {
  await page.route(STORAGE_ORIGIN + '/take-*.wav', (route) =>
    route.fulfill({ contentType: 'audio/wav', body: SILENT_WAV }));
}

test('WP2-E1 supabase 최신 녹음: ▶ 표시, 클릭 시 /takes/{id}/url 1회·❚❚·진행선', async ({ page }) => {
  await stubAudio(page);
  await mockSignedAudio(page);
  const takeUrl = STORAGE_ORIGIN + '/take-new.wav';
  await mockApp(page, {
    ...STATES.userData,
    songs: SONGS,
    songDetail: { song: SONG, sessions: [], takes: [OLD_TAKE, NEW_TAKE] },
    takeUrl: { url: takeUrl },
  });
  const urlHits = countRequests(page, /\/api\/v1\/takes\/[^/]+\/url$/);
  await page.goto('/index.html');
  const btn = page.locator('#recentTakePlay');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('▶');
  await expect(btn).toHaveAttribute('aria-label', '최근 녹음 재생');
  await expect(page.locator('#recentTakeTime')).toHaveText('0:45'); // 최신(NEW_TAKE) 길이
  await expect(page.locator('#recentTakeProgress')).toHaveCount(0);

  expect(urlHits).toHaveLength(0);
  await btn.click();
  await expect(btn).toHaveText('❚❚');
  await expect(btn).toHaveAttribute('aria-label', '일시정지');
  await expect(page.locator('#recentTakeProgress')).toBeVisible();
  await expect(page.locator('#recentTakeTime')).toHaveText('0:00 / 0:45');
  expect(urlHits).toHaveLength(1);
  expect(urlHits[0]).toContain(NEW_TAKE.id);
  expect(await page.evaluate(() => window.__audioLog)).toContain('play:' + takeUrl);

  await expect(page.locator('#recentSongCard button')).toHaveCount(1);
  await page.locator('#recentSongCard audio').evaluate(el => {
    Object.defineProperty(el, 'currentTime', {value: 43, writable: true});
    el.dispatchEvent(new Event('timeupdate'));
  });
  await expect(page.locator('#recentTakeTime')).toHaveText('0:43 / 0:45');
  await expect(page).toHaveURL(/index\.html$/);

  // 다시 누르면 일시정지, 그다음 재생은 URL을 다시 받지 않는다
  await btn.click();
  await expect(btn).toHaveText('▶');
  await btn.click();
  await expect(btn).toHaveText('❚❚');
  expect(urlHits).toHaveLength(1);
  await page.locator('#recentSongCard audio').evaluate(el=>el.dispatchEvent(new Event('ended')));
  await expect(btn).toHaveText('▶');
  await expect(page.locator('#recentTakeProgress')).toHaveCount(0);
  expect(await page.locator('#recentSongCard audio').evaluate(el=>el.currentTime)).toBe(0);
});

test('WP2-R1 첫 재생 및 일시정지 후 재개 실패 → 재클릭마다 새 URL로 재생', async ({ page }) => {
  await stubAudio(page, [1, 3]);
  await mockSignedAudio(page);
  const takeUrlPath = '/api/v1/takes/' + NEW_TAKE.id + '/url';
  let urlHits = 0;
  await mockApp(page, {
    ...STATES.userData,
    songs: SONGS,
    songDetail: { song: SONG, sessions: [], takes: [NEW_TAKE] },
    routes: [[
      (url) => url.pathname === takeUrlPath,
      (route) => route.fulfill({ json: { url: STORAGE_ORIGIN + '/take-' + ++urlHits + '.wav' } }),
    ]],
  });
  await page.goto('/index.html');
  const btn = page.locator('#recentTakePlay');
  const msg = page.locator('#recentTakeMsg');
  const audio = page.locator('audio');

  await btn.click();
  await expect(msg).toHaveText('Playback rejected');
  await btn.click();
  await expect(msg).toHaveCount(0);
  await expect(btn).toHaveText('❚❚');
  await expect(audio).toHaveAttribute('src', STORAGE_ORIGIN + '/take-2.wav');

  await btn.click();
  await expect(btn).toHaveText('▶');
  await btn.click();
  await expect(msg).toHaveText('Playback rejected');
  await expect(page.locator('audio[src]')).toHaveCount(0);
  await expect(page.locator('#recentTakeProgress')).toHaveCount(0);
  expect(urlHits).toBe(2);
  await btn.click();
  await expect(msg).toHaveCount(0);
  await expect(btn).toHaveText('❚❚');
  await expect(audio).toHaveAttribute('src', STORAGE_ORIGIN + '/take-3.wav');
  expect(urlHits).toBe(3);
});

for (const kind of ['empty', '500']) {
  test(`WP2-E2 녹음 없음(${kind}) → 버튼 없음, 카드 나머지 그대로`, async ({ page }) => {
    const detailHits = countRequests(page, DETAIL_RE);
    await mockApp(page, {
      ...STATES.userData,
      songs: SONGS,
      songDetail: { song: SONG, sessions: [], takes: [] },
      routes: kind === '500'
        ? [[(url) => DETAIL_RE.test(url.pathname), (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"INTERNAL"}' })]]
        : [],
    });
    await page.goto('/index.html');
    await expect(page.locator('#recentSongTitle')).toHaveText(SONG.title);
    await expect.poll(() => detailHits.length).toBe(1);
    await expect(page.locator('#recentSongSegment')).toBeVisible();
    await expect(page.locator('#recentTakePlay')).toHaveCount(0);
    await expect(page.locator('#recentTakeMsg')).toHaveCount(0);
  });
}

test('WP2-E3 Drive 녹음 → 로드 에러 시 blob 해제 후 새 미디어 요청', async ({ page }) => {
  await stubAudio(page);
  await page.addInitScript(() => {
    window.__revokedUrls = [];
    window.__mediaErrors = [];
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url) => {
      window.__revokedUrls.push(url);
      revoke(url);
    };
    document.addEventListener('error', (event) => {
      if (event.target instanceof HTMLAudioElement) {
        window.__mediaErrors.push(event.target.getAttribute('src'));
      }
    }, true);
  });

  let driveHits = 0;
  await mockApp(page, {
    ...STATES.userData,
    songs: SONGS,
    songDetail: { song: SONG, sessions: [], takes: [OLD_TAKE, DRIVE_TAKE] },
    takeUrl: { url: 'https://storage.example.com/should-not-be-used.webm' },
    routes: [
      [
        (url) => url.href.startsWith('https://accounts.google.com/gsi/client'),
        (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: gsiStub }),
      ],
      [
        (url) => url.origin === 'https://www.googleapis.com' && url.pathname.includes('/drive/v3/files/drive-file-wp2'),
        (route) => route.fulfill({
          contentType: 'audio/wav',
          body: ++driveHits === 1 ? Buffer.from('INVALID_AUDIO') : SILENT_WAV,
        }),
      ],
    ],
  });
  const urlHits = countRequests(page, /\/api\/v1\/takes\/[^/]+\/url$/);
  await page.goto('/index.html');
  const btn = page.locator('#recentTakePlay');
  const audio = page.locator('audio');
  await audio.evaluate((el) => { el.preload = 'auto'; });
  await btn.click();

  // play() 스텁은 성공하고 Chromium의 실제 미디어 로드가 별도로 실패한다.
  const msg = page.locator('#recentTakeMsg');
  await expect(msg).toHaveText('재생 실패');
  expect(driveHits).toBe(1);
  const [failedUrl] = await page.evaluate(() => window.__mediaErrors);
  expect(failedUrl).toMatch(/^blob:/);
  expect(await page.evaluate(() => window.__audioLog)).toContain('play:' + failedUrl);
  await expect(btn).toHaveText('▶');
  await expect(btn).toBeEnabled();
  await expect(page.locator('#recentTakeTime')).toHaveText('0:45');
  await expect(page.locator('#recentTakeProgress')).toHaveCount(0);
  await expect(page.locator('audio[src]')).toHaveCount(0);
  expect(await page.evaluate((failed) => window.__revokedUrls.filter((url) => url === failed), failedUrl)).toEqual([failedUrl]);

  await btn.click();
  await expect(msg).toHaveCount(0);
  await expect(btn).toHaveText('❚❚');
  await expect(audio).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => audio.evaluate((el) => el.readyState)).toBeGreaterThanOrEqual(2);
  expect(await audio.getAttribute('src')).not.toBe(failedUrl);
  expect(driveHits).toBe(2);
  expect(urlHits).toHaveLength(0);
});

test('WP2-E4 지연 응답 경합: A의 상세 응답을 늦추고 B로 전환 → A의 ▶가 나타나지 않음', async ({ page }) => {
  let accountB = false;
  let releaseA;
  const gateA = new Promise((r) => { releaseA = r; });
  let aDetailStarted;
  const aStarted = new Promise((r) => { aDetailStarted = r; });
  let aRequest = null;
  const bDetailHits = [];
  await mockApp(page, {
    ...STATES.userData,
    songs: SONGS,
    routes: [
      [
        (url) => DETAIL_RE.test(url.pathname),
        async (route) => {
          if (!accountB) {
            aRequest = route.request();
            aDetailStarted();
            await gateA;
            return route.fulfill({ json: { song: SONG, sessions: [], takes: [NEW_TAKE] } });
          }
          bDetailHits.push(route.request().url());
          return route.fulfill({ json: { song: SONG, sessions: [], takes: [] } });
        },
      ],
    ],
  });
  await page.route('**/api/v1/me', (route) => route.fulfill({ json: { ...DEFAULT_ME, id: accountB ? B_ID : DEFAULT_ME.id } }));
  await page.goto('/index.html');
  await aStarted;
  accountB = true;
  await page.evaluate((id) => {
    const session = { access_token: 'b-token', user: { id } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    window.__supabaseAuthListener('SIGNED_IN', session);
  }, B_ID);
  await expect.poll(() => bDetailHits.length).toBe(1);
  releaseA();
  // A 응답이 페이지에 도착하고 그 처리(then)와 다음 렌더가 끝난 뒤에도 버튼이 없어야 한다
  await aRequest.response();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#recentSongTitle')).toHaveText(SONG.title);
  await expect(page.locator('#recentTakePlay')).toHaveCount(0);
});

test('WP2-E5 비로그인 → GET /songs/{id} 미호출·버튼 없음', async ({ page }) => {
  const detailHits = countRequests(page, DETAIL_RE);
  await mockApp(page, {
    ...STATES.guestLocal,
    songs: SONGS,
    songDetail: { song: SONG, sessions: [], takes: [NEW_TAKE] },
  });
  await page.goto('/index.html');
  await page.locator('#weeklyStreakCard').waitFor();
  await expect(page.locator('#recentSongTitle')).toBeVisible(); // 기기 곡 RECENT
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#recentTakePlay')).toHaveCount(0);
  expect(detailHits).toHaveLength(0);
});

test('HM2 B02 B06 응답 순서·유효한 첫 곡·목록 제외', async ({page}) => {
  const songs = FIXTURES.longSongs(6);
  const b = {...songs[1],memo:'  solo  '};
  songs[1] = b;
  await mockApp(page,{...STATES.userData,songs});
  const calls = [];
  await page.route(DETAIL_RE, route => {
    calls.push(route.request().url().split('/').pop());
    return route.fulfill({json:{song:b,sessions:[],takes:[NEW_TAKE]}});
  });
  let release;
  const hold = new Promise(r => {release=r;});
  await page.route('**/api/v1/sessions?*',async route=>{
    const date = new URL(route.request().url()).searchParams.get('today');
    await hold;
    const sessions = ['X',songs[0].id,b.id,songs[2].id].map((songId,i)=>({songId,date,seconds:i===0||i===3?1:0,loops:i===2?1:0}));
    await route.fulfill({json:{calendar:[],sessions}});
  });
  await page.goto('/');
  await expect.soft(page.locator('#songs')).toContainText('불러', {timeout:1500});
  expect.soft(calls).toEqual([]);
  release();
  await expect(page.locator('#recentSongTitle')).toHaveText(b.title);
  await expect(page.locator('#recentSongGo')).toHaveAttribute('href','practice.html?v='+b.videoId+'&t=30&a=12&b=48&r=0.75');
  await expect(page.locator('#recentSongMemo')).toHaveText('solo');
  await expect(page.locator('#recentTakePlay')).toBeVisible();
  expect(calls).toEqual([b.id]);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('ulp:recentSong')).song.memo)).toBe('solo');
  expect(await page.locator('#songs a').evaluateAll(links=>links.map(a=>new URL(a.href).searchParams.get('v')))).toEqual([0,2,3,4].map(i=>songs[i].videoId));
});

for (const status of [200,404,500]) test('B03 상세 불일치·실패 후 재시도 '+status,async({page})=>{
  const detail={song:SONG,sessions:[],takes:[NEW_TAKE,{...NEW_TAKE,id:'tie',durationSec:3}]};
  await mockApp(page,{...STATES.userData,songDetail:detail});
  await page.route(DETAIL_RE,r=>r.fulfill({status,json:{...detail,song:SONGS[1]}}),{times:1});
  await page.goto('/');
  const retry=page.locator('#recentSongCard [role=status] button');
  await expect(retry).toBeVisible();
  await expect(page.locator('#recentSongTitle')).toHaveText(SONG.title);
  await expect(page.locator('#recentTakePlay')).toHaveCount(0);
  await retry.click();
  await expect(page.locator('#recentTakeTime')).toHaveText('0:45');
});

for(const hq of [0,120,121,-1]) test('B04 고화질 표지와 대체 횟수 '+hq,async({page})=>{
  await mockApp(page,{...STATES.user,songs:[SONG]});
  const hits=[];
  await page.route('https://i.ytimg.com/**',r=>{
    const file=r.request().url().split('/').pop();
    hits.push(file);
    const w=file==='hq720.jpg'?hq:320;
    return w<=0||hq===-1?r.abort():r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="90"/>'});
  });
  await page.goto('/');
  await expect(page.locator('#recentSongTitle')).toHaveText(SONG.title);
  if(hq===-1) await expect(page.locator('#recentSongThumbLink svg')).toBeVisible();
  else await expect.poll(()=>page.locator('#recentSongThumb').evaluate(el=>el.naturalWidth)).toBe(hq===121?121:320);
  expect(hits).toEqual(hq===121?['hq720.jpg']:['hq720.jpg','mqdefault.jpg']);
  await expect(page.locator('#songs li')).toHaveCount(0);
});

for (const stage of ['url','drive','play','peaks']) for(const failed of [false,true]){
  test('B03 계정 A→B→A 늦은 '+stage+' 실패='+failed,async({page})=>{
    await stubAudio(page);
    const take=stage==='drive'?DRIVE_TAKE:NEW_TAKE;
    const url=STORAGE_ORIGIN+'/take-new.wav';
    await mockApp(page,{...STATES.userData,songDetail:{song:SONG,sessions:[],takes:[take]},takeUrl:{url}});
    await page.route('https://accounts.google.com/gsi/client*',r=>r.fulfill({contentType:'application/javascript',body:gsiStub}));
    await page.addInitScript(({stage,url})=>{
      const original=window.fetch;
      window.revoked=[];
      const revoke=URL.revokeObjectURL;
      URL.revokeObjectURL=u=>{window.revoked.push(u);revoke(u);};
      const hold=()=>new Promise((ok,no)=>{window.release=failed=>failed?no(new Error('OLD-A')):ok();});
      window.fetch=async (input,init)=>{
        const path=String(input);
        if(stage==='peaks' && path===url) {
          init.signal.addEventListener('abort',()=>{window.aborted=true;});
          await hold();
          return new Response(new Blob(['invalid']));
        }
        if(stage==='drive' && path.includes('/drive/v3/files/')){
          await hold();
          return new Response(new Blob(['drive']));
        }
        if(stage==='url' && path.includes('/takes/') && path.endsWith('/url')){
          await hold();
          return Response.json({url});
        }
        if(path===url) return new Response('',{status:500});
        return original(input,init);
      };
      if(stage==='play') HTMLMediaElement.prototype.play=hold;
    },{stage,url});
    await page.goto('/');
    const btn=page.locator('#recentTakePlay');
    await btn.click();
    await expect.poll(()=>page.evaluate(()=>Boolean(window.release))).toBe(true);
    for(const id of [B_ID,DEFAULT_ME.id]){
      await page.route('**/api/v1/me',r=>r.fulfill({json:{...DEFAULT_ME,id}}));
      await page.evaluate(id=>{
        const session={access_token:id,user:{id}};
        window.ULAuth.getClient().auth.getSession=async()=>({data:{session}});
        window.__supabaseAuthListener('SIGNED_IN',session);
      },id);
      await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('ulp:recentSong')).uid)).toBe(id);
      await expect(btn).toHaveText('▶');
    }
    await page.evaluate(async failed=>{
      window.release(failed);
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    },failed);
    if(stage==='drive'&&!failed) await expect.poll(()=>page.evaluate(()=>window.revoked.length)).toBe(1);
    if(stage==='peaks') expect(await page.evaluate(()=>window.aborted)).toBe(true);
    await expect(btn).toHaveText('▶');
    await expect(page.locator('#recentTakeMsg,#recentTakeProgress,#recentSongCard audio[src],#recentSongCard svg rect')).toHaveCount(0);
  });
}
