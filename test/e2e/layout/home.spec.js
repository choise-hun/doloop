// 홈 화면 정렬 검사 (FT-1): 공통 검사 G0~G8 + 배치 약속(HomePage.tsx data-align-group)
// 규격: 개발산출물/프론트_정렬규격.md · 옛 H1~H6 대응: 개발산출물/결과/FT-0_규격설계.md §3
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { layoutSuite } = require('../support/layout-check');
const { mockApp, STATES } = require('../support/mock-app');
const { COMMUNITY_FREE_ME, communityRoutes } = require('../support/community-fixtures');

const RECENT_MEMO = '2절 코러스 들어가기 전 슬라이드가 늦다. 메트로놈 70부터 다시, 왼손 3번 손가락 위치 확인하고 넘어가기';
const HOME_RECENT_MEMO = {
  ...STATES.userData,
  songs: STATES.userData.songs.map((s, i) => (i === 0 ? { ...s, memo: RECENT_MEMO } : s)),
};

// WP-2: RECENT 곡의 최신 녹음이 있으면 ▶ 버튼(3열). 없는 상태는 userData(기본 takes: [])
const RECENT_TAKE = {
  id: '00000000-0000-4000-8000-00000000c002',
  sessionId: '00000000-0000-4000-8000-00000000d001',
  recordedAt: '2026-11-03T10:00:00Z',
  a: 12, b: 48, rate: 0.75, durationSec: 45, mime: 'audio/webm', sizeBytes: 9000,
  storage: 'supabase', storageKey: 'u/new.webm', memo: '', completed: false,
};
const HOME_RECENT_TAKE = {
  ...HOME_RECENT_MEMO,
  songDetail: { song: HOME_RECENT_MEMO.songs[0], sessions: [], takes: [RECENT_TAKE] },
};

const HOME_CURATION = {
  ...STATES.userData,
  me: COMMUNITY_FREE_ME,
  routes: communityRoutes(),
};

layoutSuite({
  name: 'home',
  path: '/index.html',
  states: ['guest', 'guestLocal', 'userData', { name: 'curation', mock: HOME_CURATION }, { name: 'recentMemo', mock: HOME_RECENT_MEMO }, { name: 'recentTake', mock: HOME_RECENT_TAKE }],
  ready: async (page, state) => {
    await page.locator('#weeklyStreakCard').waitFor();
    if (state === 'userData' || state === 'curation') {
      await expect(page.locator('#songs li a')).toHaveCount(4);
      await page.locator('#recentNoteBody').waitFor();
    }
    if (state === 'recentTake') {
      await page.locator('#recentTakePlay').waitFor();
    }
    await expect(page.locator('#discover')).toHaveCount(0);
  },
  options: { forbidColors: ['--link'] },
  dark: 'curation',
});

// WP2-L1 ▶ 버튼이 있어도 RECENT 카드 높이·카드 밖 넘침이 없다(4폭)
for (const width of [390, 768, 1280, 1920]) {
  test(`WP2-L1 RECENT ▶ 있음/없음 재생부가 카드 안에 배치됨 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const cardHeight = () => page.locator('#recentSongCard').evaluate((el) => el.getBoundingClientRect().height);
    const DETAIL_RE = /\/api\/v1\/songs\/[a-f0-9-]+$/;

    // 녹음 없음: 상세 응답이 처리된 뒤에도 버튼이 없다
    await mockApp(page, HOME_RECENT_MEMO);
    const detail = page.waitForResponse((r) => DETAIL_RE.test(new URL(r.url()).pathname));
    await page.goto('/index.html', { waitUntil: 'load' });
    await detail;
    await expect(page.locator('#recentSongMemo')).toBeVisible();
    await expect(page.locator('#recentTakePlay')).toHaveCount(0);
    const withoutTake = await cardHeight();

    // 녹음 있음: 독립 재생 줄과 시간만 추가
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockApp(page, HOME_RECENT_TAKE);
    await page.goto('/index.html', { waitUntil: 'load' });
    const btn = page.locator('#recentTakePlay');
    await expect(btn).toBeVisible();
    const withTake = await cardHeight();
    expect(withTake).toBeGreaterThanOrEqual(withoutTake - 1);
    expect(withTake - withoutTake).toBeLessThanOrEqual(100);
    // 버튼·시간은 카드 안쪽에 있다
    const card = await page.locator('#recentSongCard').boundingBox();
    for (const sel of ['#recentTakePlay', '#recentTakeTime']) {
      const b = await page.locator(sel).boundingBox();
      expect(b.x).toBeGreaterThanOrEqual(card.x);
      expect(b.x + b.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
    }
    const bb = await btn.boundingBox();
    expect(Math.round(bb.width)).toBe(48);
    expect(Math.round(bb.height)).toBe(48);
  });
}

// H6 홈 모듈 CSS에 링크 파란색 토큰 없음 (전역 a 색을 홈에서 덮는다)
test('FT home HomePage.module.css에 링크 파란색 토큰 없음', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../../frontend/src/pages/HomePage.module.css'), 'utf8');
  expect(css.match(/var\(--(link|accent-text)\)/g) || []).toEqual([]);
});

test('UI-1 T2 단일 푸터 검증: 홈 화면에 중복 푸터 없이 단 하나의 footer만 존재', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#weeklyStreakCard').waitFor();
  await expect(page.locator('footer')).toHaveCount(1);
});

test('RC-1 RECENT 곡 메모는 한 줄 말줄임으로 보인다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, HOME_RECENT_MEMO);
  await page.goto('/index.html', { waitUntil: 'load' });
  const memo = page.locator('#recentSongMemo');
  await expect(memo).toHaveText(RECENT_MEMO);
  const m = await memo.evaluate((el) => {
    const s = window.getComputedStyle(el);
    return { ws: s.whiteSpace, ov: s.textOverflow };
  });
  expect(m.ws).toBe('nowrap');
  expect(m.ov).toBe('ellipsis');
});

for (const [name, state, videoId] of [['user', STATES.userData, STATES.userData.songs[0].videoId], ['local', STATES.guestLocal, 'jNQXAC9IVRw']]) {
  test(`UXN recent song ${name} thumbnail/title preserve resume query`, async ({ page }) => {
    await mockApp(page, state);
    await page.goto('/index.html');
    await page.locator('#recentSongTitle').waitFor();
    const href = await page.locator('#recentSongGo').getAttribute('href');
    await expect(page.locator('#recentSongGo #recentSongThumbLink, #recentSongGo #recentSongTitle')).toHaveCount(2);
    const query = new URL(href, 'https://example.test').searchParams;
    expect(Object.fromEntries(query)).toEqual({ v: videoId, t: '30', a: '12', b: '48', r: '0.75' });
    await page.locator('#recentSongGo').focus(); await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp('/practice\\.html\\?'));
    expect(new URL(page.url()).search).toBe(new URL(href, 'https://example.test').search);
    await page.goBack();
    await page.locator('#recentSongThumbLink').click();
    await expect(page).toHaveURL(new RegExp('/practice\\.html\\?'));
    expect(new URL(page.url()).search).toBe(new URL(href, 'https://example.test').search);
  });
}

test('UXN empty recent cards keep their existing empty-state destinations', async ({ page }) => {
  await mockApp(page, STATES.guest); await page.goto('/index.html');
  await expect(page.locator('#recentSongEmpty')).toBeVisible();
  await expect(page.locator('#recentNoteEmpty')).toHaveCount(0);
  await expect(page.locator('#recentSongThumbLink, #recentSongTitle, #recentNoteThumbLink, #recentNoteTitle, #recentNoteLink')).toHaveCount(0);
  await expect(page.locator('#recentNoteCard a')).toHaveAttribute('href', 'notes.html');
});

test('DS22-6 버튼 3단계 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#goUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await expect(page.locator('#goPick')).toBeVisible();

  // D의 주 행동은 각진 버튼, 보조 링크는 평면
  const pills = await page
    .locator('#go a, #go button, #weeklyStreakCard a, #weeklyStreakCard button, #recentSongCard a, #recentSongCard button, #songs a, #progressionPickerSection a, #progressionPickerSection button')
    .evaluateAll((els) => els.filter((el) => window.getComputedStyle(el).borderTopLeftRadius === '9999px').map((el) => el.id || el.textContent.trim()));
  expect(pills).toEqual([]);

  for (const id of ['goUrl', 'goPlay']) {
    expect(await page.locator('#' + id).evaluate((el) => window.getComputedStyle(el).borderTopLeftRadius), id).toBe('3px');
  }
  const rand = await page.locator('#btnRandRef').evaluate((el) => {
    const s = window.getComputedStyle(el);
    return { topW: s.borderTopWidth, bg: s.backgroundColor };
  });
  expect(rand.topW).toBe('0px');
  expect(rand.bg).toBe('rgba(0, 0, 0, 0)');
  await expect(page.locator('#btnRandRef')).toHaveText('랜덤 ↻');
  await expect(page.locator('#progRefPlay')).toHaveText('연주하기 →');
  // HM-1 입력 글자 크기
  expect(await page.locator('#goUrl').evaluate((el) => window.getComputedStyle(el).fontSize)).toBe(page.viewportSize().width >= 1000 ? '32px' : '24px');
});

test('UF1-1 홈 틀은 넓은 창에서 1760px까지, 1280에선 창 폭을 따른다', async ({ page }) => {
  await mockApp(page, STATES.guest);
  for (const [vw, want] of [[3600, 1760], [1280, null]]) {
    await page.setViewportSize({ width: vw, height: 1000 });
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.locator('#weeklyStreakCard').waitFor();
    const w = await page.locator('[data-shell-variant="home"] > main').evaluate((el) => el.getBoundingClientRect().width);
    if (want) expect(Math.round(w)).toBe(want);
    else expect(w).toBeGreaterThan(1120 - 80);
    const nav = await page.locator('nav.site-nav').evaluate((el) => el.getBoundingClientRect().width);
    // DC-1: 상단 바는 본문 틀이 아니라 화면 폭 전체다
    const page100 = await page.evaluate(() => document.documentElement.clientWidth);
    expect(Math.abs(nav - page100)).toBeLessThanOrEqual(1);
  }
});

const played = { date:'2026-12-21', seconds:60, loops:1, lastPracticedAt:'2026-12-21T05:32:00Z' };
const resumeTime = '#recentSongBody small';
const detailWith = sessions => ({
  song: STATES.userData.songs[0], sessions,
  takes: [{...RECENT_TAKE, recordedAt:'2026-12-21T06:10:00Z'}],
});

for (const [name, session, expected] of [
  ['NULL',{...played,lastPracticedAt:null},played.date],
  ['구버전',{date:played.date,seconds:60,loops:0},played.date],
  ['녹음만',{...played,seconds:0,loops:0},'—'],
  ['반복만',{...played,seconds:0},'12.21 14:32'],
]) {
  test('DCR-4a H05-2 '+name, async ({page}) => {
    await page.clock.setFixedTime(new Date('2026-12-23T03:00:00Z'));
    await mockApp(page,{...STATES.userData,songDetail:detailWith([session])});
    await page.goto('/index.html');
    await expect(page.locator(resumeTime)).toHaveText(expected === '—' ? expected : '×'+session.loops+' · '+expected);
  });
}

test.describe('기기 시간대 변경', () => {
  test.use({timezoneId:''});
  test('DCR-4a H05-3 자정과 기기 시간대 전환', async ({page}) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTimezoneOverride',{timezoneId:'Asia/Seoul'});
    await page.clock.install({time:new Date('2026-12-21T14:59:00Z')});
    await page.clock.pauseAt(new Date('2026-12-21T14:59:58Z'));
    await mockApp(page,{...STATES.userData,songDetail:detailWith([played])});
    await page.goto('/index.html');
    const line = page.locator(resumeTime);
    await expect(line).toContainText('오늘 14:32');
    await page.clock.fastForward(3000);
    await expect(line).toContainText('어제 14:32');
    await cdp.send('Emulation.setTimezoneOverride',{timezoneId:'UTC'});
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(line).toContainText('오늘 05:32');
  });
});

test('HM2 B09 순서·개수·키보드 진입', async ({page}) => {
  const extra=[];
  page.on('request',r=>{if (/instrument-practice|episode-logs|curation\/home/.test(r.url())) extra.push(r.url());});
  await mockApp(page, HOME_CURATION);
  await page.goto('/');
  await page.locator('#recentSongTitle').waitFor();
  expect(await page.locator('main h2').allTextContents()).toEqual(['RECENT','WEEKLY','내 연습 곡','코드 진행','최근 노트','WHAT YOU DO?']);
  await expect(page.locator('#weeklyStreakCard strong')).toHaveCount(2);
  await expect(page.locator('#betterFrame,#modes,#progScope,#vaultFrame,#discover,#notionLinks,#homeCommunityLink,#homeCommunityBanner :is(a,button)')).toHaveCount(0);
  expect(extra).toEqual([]);
  const banner=page.locator('a#homeCommunityBanner');
  await banner.focus();
  await expect(banner).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/community\.html$/);
  await expect(page.locator('[data-row=following]')).toBeVisible();
});

for (const width of [390,768,1150,1280]) {
  test('B09 요약·구분선·표지·FEED '+width, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({colorScheme:'dark'});
    await mockApp(page,HOME_RECENT_TAKE);
    await page.goto('/');
    await page.locator('#recentTakePlay').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const wide = width >= 1000;
    const numbers=page.locator('#weeklyStreakCard strong');
    for(const number of await numbers.all()){
      const box=await number.boundingBox();
      const label=number.locator('..').locator('small');
      await expect(label).toHaveCSS('font-size','13px');
      expect((await label.boundingBox()).x).toBeGreaterThanOrEqual(box.x+box.width);
    }
    const banner = page.locator('#homeCommunityBanner');
    await expect(banner).toHaveCSS('background-color','rgb(32, 34, 38)');
    for (const theme of ['light','dark']) {
      await page.evaluate(t => document.documentElement.dataset.theme=t,theme);
      await expect(banner).toHaveCSS('background-color',theme==='light'?'rgb(29, 29, 31)':'rgb(32, 34, 38)');
      await expect(banner).toHaveCSS('color','rgb(241, 244, 247)');
      await expect(banner).toHaveCSS('border-radius','3px');
    }
    await page.keyboard.press('Tab');
    await banner.focus();
    await expect(banner).toHaveCSS('outline-style','solid');
    const [r,w,c,p,s,n,b] = await Promise.all(['#recentSongCard','#weeklyStreakCard','#recentSongThumbLink',
      '#progressionPickerSection','#songs','#recentNoteCard','#homeCommunityBanner'].map(sel=>page.locator(sel).boundingBox()));
    expect(c.width).toBe(wide ? 264 : 120);
    expect(c.height).toBeGreaterThanOrEqual(wide ? 165 : 90);
    expect(Math.abs(b.x-r.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.x+b.width-w.x-w.width)).toBeLessThanOrEqual(1);
    const leftPanel=await page.locator("#songs").locator("..").boundingBox();
    const lineBottom=leftPanel.y+leftPanel.height;
    expect(Math.round(b.y-Math.max(n.y+n.height,lineBottom))).toBe(44);
    expect(Math.round(n.y-p.y-p.height)).toBe(44);
    const lower = page.locator('#songs').locator('../..');
    await expect(lower).toHaveCSS('border-top-width','1px');
    const line = await lower.boundingBox();
    expect(line.width).toBe(b.width);
    expect(Math.round(line.y-w.y-w.height)).toBe(wide ? 48 : 40);
    const songs = await page.locator('#songs').locator('..').boundingBox();
    expect(Math.round(songs.y-line.y)).toBe(wide ? 45 : 37);
    if (wide) {
      expect(Math.abs(p.y-songs.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(r.width-w.width)).toBeLessThanOrEqual(1);
      expect(s.x).toBe(r.x);
    } else {
      expect(Math.round(p.y-songs.y-songs.height)).toBe(44);
      expect(Math.round(w.y-r.y-r.height)).toBe(44);
    }
    for (const sel of ['#recentSongCard','#weeklyStreakCard','#progressionPickerSection'])
      await expect(page.locator(sel)).toHaveCSS('border-top-width','0px');
    await expect(page.locator('#recentNoteLink')).toHaveAttribute('href','note.html?id='+STATES.userData.notes[0].id);
    await expect(page.locator('#recentNoteThumbLink')).toHaveCSS('filter','grayscale(1)');
    await page.locator('#recentNoteTitle').hover();
    await expect(page.locator('#recentNoteThumbLink')).toHaveCSS('filter','none');
  });
  test('B01 첫 화면 전폭 코드 '+width, async ({page})=>{
    await page.setViewportSize({width,height:900});
    await mockApp(page,STATES.user);
    await page.goto('/');
    const pad=page.locator('#progRefBox button:not(#btnRandRef)').first();
    await expect(pad).toHaveCSS('font-size',width>=1000?'32px':'24px');
    expect((await pad.boundingBox()).height).toBe(width>=1000?168:112);
    await expect(page.locator('main h2')).toHaveText(['코드 진행','WHAT YOU DO?']);
    await expect(page.locator('#categoryRow,#weeklyStreakCard,#songs,#recentNoteCard')).toHaveCount(0);
    expect((await page.locator('#progRefBox').boundingBox()).width).toBe((await page.locator('#go').boundingBox()).width);
  });
}

for (const width of [390,768,1150,1280]) test('HM3 W07 weekly '+width, async ({page}) => {
  await page.setViewportSize({width,height:950});
  await page.clock.setFixedTime(new Date('2026-12-26T03:00:00Z'));
  await mockApp(page,{...STATES.userData,local:{'ulp:theme':width===1280?'dark':'light'},
    sessions:{calendar:[1200,0,60,2400,1800,1440].map((totalSeconds,i)=>({date:'2026-12-'+(21+i),totalSeconds})),sessions:[]}});
  await page.goto('/');
  for (const mode of ['letters','bars']) {
    if (mode==='bars') {
      await page.evaluate(()=>localStorage.setItem('ulp:week-view','bars'));
      await page.reload();
    }
    await expect(page.locator('#streakDays')).toHaveAttribute('data-week-view',mode);
    await expect(page.locator('#streakDays > span[data-count]')).toHaveCount(7);
    await expect(page.locator('#weeklyStreakCard')).toHaveAttribute('href','log.html');
    if (process.env.LAYOUT_SHOTS) await page.screenshot({path:'test-results/hm3/home-'+width+'-'+mode+'.png',fullPage:true});
  }
});
