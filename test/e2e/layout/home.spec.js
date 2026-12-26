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
      await expect(page.locator('#songs li a')).toHaveCount(3);
      await page.locator('#recentNoteBody').waitFor();
    }
    if (state === 'recentTake') {
      await page.locator('#recentTakePlay').waitFor();
    }
    if (state === 'curation') {
      await expect(page.locator('#discover [data-row]')).toHaveCount(4);
      await expect(page.locator('#discover')).not.toContainText('i18n-keep');
    }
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

test('UI-1 T3 버튼 폭 일치 검증: #betterChordsBtn의 너비가 상위 #modes 리스트 박스의 너비와 일치', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#betterChordsBtn').waitFor();
  const list = page.locator('#modes');
  const btn = page.locator('#betterChordsBtn');
  const listBox = await list.boundingBox();
  const btnBox = await btn.boundingBox();
  expect(listBox).not.toBeNull();
  expect(btnBox).not.toBeNull();
  expect(Math.abs(btnBox.width - listBox.width)).toBeLessThanOrEqual(1);
});

test('DCR 4채널 24px 간격·각 제목 위 한 선', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto('/index.html');
  const cards = page.locator('#betterFrame > div');
  await expect(cards).toHaveCount(4);
  const links = await cards.evaluateAll(els => els.map(el => el.firstElementChild.getAttribute('href')));
  expect(links).toEqual(['practice.html','chords.html','notes.html','community.html']);
  for (const card of await cards.all()) {
    await expect(card).toHaveCSS('border-width','2px 0px 0px');
    await expect(card.locator('i')).toHaveCount(20);
  }
  await expect(page.locator('#betterFrame')).toHaveCSS('column-gap','24px');
});

async function resolveTokenColors(page) {
  return page.evaluate(() => {
    const readColor = (prop, val) => {
      const el = document.createElement('span');
      el.style[prop] = val;
      document.body.appendChild(el);
      const out = window.getComputedStyle(el)[prop];
      el.remove();
      return out;
    };
    return {
      nowRing: readColor('color', 'var(--now-ring)'),
      ink: readColor('color', 'var(--ink)'),
      line: readColor('color', 'var(--line)'),
      surface2: readColor('color', 'var(--surface2)'),
      muted: readColor('color', 'var(--muted)'),
      accent: readColor('backgroundColor', 'var(--accent)'),
      accentInk: readColor('color', 'var(--accent-ink)'),
      fill1: readColor('color', 'var(--fill1)'),
      fill2: readColor('color', 'var(--fill2)'),
      seamHairline: readColor('color', 'var(--seam-hairline)'),
      panelFrosted: readColor('backgroundColor', 'var(--panel-frosted)'),
      streakDone: readColor('backgroundColor', 'var(--streak-done)'),
      paper: readColor('backgroundColor', 'var(--paper)'),
      reliefBottomMid: readColor('color', 'var(--relief-bottom-mid)'),
      shadowAmbient: readColor('color', 'var(--shadow-ambient)'),
      selectBg: readColor('backgroundColor', 'var(--select-bg)'),
    };
  });
}

// SB-1: 네 변 1px 줄눈 + 3px 블록 + 그림자 1겹(UF-1, 두께 릴리프 없음)
const rgbOf = (c) => (c.match(/\d+(?:\.\d+)?/g) || []).slice(0, 3).map(Number).join(',');

test('DS22-1 D 구역 외곽 대신 제목 윗선', async ({ page }) => {
  await mockApp(page, STATES.userData);
  await page.goto('/index.html');
  const panels = page.locator('#weeklyStreakCard,#recentSongCard,#vaultFrame > div');
  await expect(panels).toHaveCount(5);
  for (const panel of await panels.all()) {
    await expect(panel).toHaveCSS('border-width','2px 0px 0px');
    await expect(panel).toHaveCSS('box-shadow','none');
  }
});

test('DS22-2 범위 세그먼트 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#progScope').waitFor();

  const colors = await resolveTokenColors(page);
  const btns = page.locator('#progScope button');
  expect(await btns.evaluateAll((els) => els.map((el) => el.dataset.scope))).toEqual(['all', 'reference', 'analysis']);
  await expect(btns).toHaveText(['합산', '레퍼런스', '분석']);
  expect(await btns.evaluateAll((els) => els.map((el) => el.getAttribute('aria-pressed')))).toEqual(['true', 'false', 'false']);
  await expect(page.locator('#progArchKey')).toHaveText('진행 10개');
  await expect(page.locator('#progTasteLink')).toHaveAttribute('href', 'progressions.html?scope=all#progTaste');
  expect(await page.locator('#progScope').evaluate((el) => window.getComputedStyle(el).borderTopLeftRadius)).toBe('3px');
  expect(await btns.evaluateAll((els) => els.map((el) => window.getComputedStyle(el).borderTopLeftRadius))).toEqual(['0px', '0px', '0px']);
  expect(await page.locator('#progScope [data-scope="all"]').evaluate((el) => window.getComputedStyle(el).backgroundColor)).toBe(colors.paper);
});

test('DS2-2 카드 제목', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#weeklyStreakCard').waitFor();

  await expect(page.locator('#weeklyStreakCard h2')).toHaveText(/^TODAY · \d{2}\.\d{2} ›$/);
  await expect(page.locator('#recentSongCard h2')).toHaveText('RESUME ›');
});

for (const seconds of [0,1,1199,1200,2399,2400]) {
  test('DS22-3/4 H04 월말 오늘 마지막 활성 칸 '+seconds, async ({page}) => {
    await page.clock.setFixedTime(new Date('2026-12-31T03:00:00Z'));
    await mockApp(page, {...STATES.userData, sessions:{
      calendar:[{date:'2026-12-31',totalSeconds:seconds},{date:'2027-01-01',totalSeconds:2400}],
      sessions:[{date:'2026-12-31',seconds:2400},{date:'2026-12-31',seconds:1000}]
    }});
    await page.goto('/index.html');
    await expect(page.locator('#weeklyStreakCard strong')).toHaveText([String(Math.floor(seconds/60)),seconds?'1':'0',seconds?'1':'0']);
    const cell=page.locator('[data-today="1"]');
    await expect(cell).toHaveAttribute('data-date','2026-12-31');
    const count=seconds===0 ? 0 : seconds<1200 ? 1 : seconds<2400 ? 2 : 3;
    await expect(cell.locator('i[data-lit=true]')).toHaveCount(count);
    await expect(page.locator('#streakDays i[data-now=true]')).toHaveCount(seconds?1:0);
    if(count) {
      const last=cell.locator('i').nth(count-1);
      await expect(last).toHaveAttribute('data-now','true');
      await expect(last).toHaveCSS('background-color','rgb(230, 77, 1)');
    }
    await expect(page.locator('[data-date="2027-01-01"] i[data-lit=true]')).toHaveCount(0);
  });
}

test('RC-1 RECENT 구간은 배지 없음·기존 헤더와 썸네일/제목 이동', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.userData);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#recentSongSegment').waitFor();

  const colors = await resolveTokenColors(page);
  const seg = await page.locator('#recentSongSegment').evaluate((el) => {
    const s = window.getComputedStyle(el);
    return { topW: s.borderTopWidth, leftW: s.borderLeftWidth, bg: s.backgroundColor, color: s.color };
  });
  expect(seg.topW).toBe('0px');
  expect(seg.leftW).toBe('0px');
  expect(seg.bg).toBe('rgba(0, 0, 0, 0)');
  expect(seg.color).toBe(colors.muted);

  await expect(page.locator('#recentSongCard a')).toHaveCount(1);
  await expect(page.locator('#recentSongGo #recentSongThumbLink, #recentSongGo #recentSongTitle')).toHaveCount(2);
  // 메모가 빈 곡이면 메모 줄이 없다
  await expect(page.locator('#recentSongMemo')).toHaveCount(0);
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

test('DS22-5 이어서 줄', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, { ...STATES.guest, local: { 'ulp:tab': 'reint' } });
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#modes').waitFor();

  const colors = await resolveTokenColors(page);
  const curItem = page.locator('#modes li.cur');
  await expect(curItem).toHaveCount(1);

  const cur = await curItem.evaluate((el) => {
    const s = window.getComputedStyle(el);
    return { shadow: s.boxShadow, bg: s.backgroundColor };
  });
  // SB-1 D1-A: 띠 없이 옅은 면 + '이어서' 글자
  expect(cur.shadow).toBe('none');
  expect(cur.bg).toBe(colors.selectBg);
  await expect(curItem).toContainText('이어서');

  const curPadLeft = await curItem.locator('a').evaluate((el) => window.getComputedStyle(el).paddingLeft);
  expect(curPadLeft).toBe('12px');
  // UF-1: '이어서'가 오른쪽 끝에 붙지 않는다
  expect(await curItem.locator('a').evaluate((el) => window.getComputedStyle(el).paddingRight)).toBe('12px');

  const otherShadows = await page
    .locator('#modes li:not(.cur)')
    .evaluateAll((els) => els.map((el) => window.getComputedStyle(el).boxShadow));
  expect(otherShadows.length).toBeGreaterThan(0);
  for (const sh of otherShadows) {
    expect(sh).toBe('none');
  }
});

test('DS2-7 배너 색 (라이트)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#homeCommunityBanner').waitFor();

  const colors = await resolveTokenColors(page);
  const bannerBg = await page.locator('#homeCommunityBanner').evaluate((el) => window.getComputedStyle(el).backgroundColor);
  const titleColor = await page.locator('#homeCommunityTitle').evaluate((el) => window.getComputedStyle(el).color);
  const linkInfo = await page.locator('#homeCommunityLink').evaluate((el) => {
    const s = window.getComputedStyle(el);
    return {
      color: s.color,
      textDecorationLine: s.textDecorationLine,
      href: el.getAttribute('href'),
    };
  });

  expect(bannerBg).toBe(colors.accent);
  expect(titleColor).toBe(colors.accentInk);
  expect(linkInfo.color).toBe(colors.accentInk);
  expect(linkInfo.textDecorationLine).toContain('underline');
  expect(linkInfo.href).toBe('community.html');

  await page.setViewportSize({ width: 390, height: 900 });
  const linkBox = await page.locator('#homeCommunityLink').boundingBox();
  expect(linkBox).not.toBeNull();
  expect(linkBox.height).toBeGreaterThanOrEqual(44);
});

test('DS2-7 배너 색 (다크)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#homeCommunityBanner').waitFor();

  const colors = await resolveTokenColors(page);
  const bannerBg = await page.locator('#homeCommunityBanner').evaluate((el) => window.getComputedStyle(el).backgroundColor);
  const titleColor = await page.locator('#homeCommunityTitle').evaluate((el) => window.getComputedStyle(el).color);
  const linkInfo = await page.locator('#homeCommunityLink').evaluate((el) => {
    const s = window.getComputedStyle(el);
    return {
      color: s.color,
      textDecorationLine: s.textDecorationLine,
      href: el.getAttribute('href'),
    };
  });

  expect(bannerBg).toBe(colors.accent);
  expect(titleColor).toBe(colors.accentInk);
  expect(linkInfo.color).toBe(colors.accentInk);
  expect(linkInfo.textDecorationLine).toContain('underline');
  expect(linkInfo.href).toBe('community.html');
});

test('DS2-8 배너 링크 포커스와 빈 썸네일', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#homeCommunityLink').waitFor();

  const colors = await resolveTokenColors(page);
  const focusInfo = await page.locator('#homeCommunityLink').evaluate((el) => {
    el.focus();
    const s = window.getComputedStyle(el);
    return {
      focusVisible: el.matches(':focus-visible'),
      outlineColor: s.outlineColor,
      outlineStyle: s.outlineStyle,
    };
  });
  expect(focusInfo.focusVisible).toBe(true);
  expect(focusInfo.outlineColor).toBe(colors.accentInk);
  expect(focusInfo.outlineStyle).not.toBe('none');

  const songPlaceholderColor = await page
    .locator('#recentSongEmpty')
    .first()
    .evaluate((el) => window.getComputedStyle(el).color);
  const notePlaceholderColor = await page
    .locator('#recentNoteEmpty')
    .first()
    .evaluate((el) => window.getComputedStyle(el).color);

  expect(songPlaceholderColor).toBe(colors.ink);
  expect(notePlaceholderColor).toBe(colors.ink);
});

// UXN: user-approved thumbnail/title navigation; preserve existing card identities.
for (const width of [390, 768, 1150, 1280]) {
  test(`UXN recent note ${width}px thumbnail/title/action share destination and action aligns right`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, STATES.userData);
    await page.goto('/index.html');
    const title = page.locator('#recentNoteTitle');
    const action = page.locator('#recentNoteLink');
    const thumbnail = page.locator('#recentNoteThumbLink');
    await expect(action).toHaveAttribute('href', `note.html?id=${STATES.userData.notes[0].id}`);
    await expect(thumbnail).toBeVisible();
    await expect(title).toBeVisible();
    await expect(action).not.toHaveText('이동');
    const textColumn = await page.locator('#recentNoteBody').boundingBox();
    const actionBox = await action.boundingBox();
    expect(Math.abs(actionBox.x + actionBox.width - textColumn.x - textColumn.width)).toBeLessThanOrEqual(1);
    if (width <= 768) expect(actionBox.height).toBeGreaterThanOrEqual(44);
    for (const id of ['recentNoteThumbLink', 'recentNoteTitle', 'recentNoteLink']) {
      const link = page.locator('#' + id);
      if (id === 'recentNoteTitle') { await action.focus(); await page.keyboard.press('Enter'); }
      else await link.click();
      await expect(page).toHaveURL(new RegExp('/note\\.html\\?id=' + STATES.userData.notes[0].id + '$'));
      await page.goBack();
      await expect(page.locator('#recentNoteBody')).toBeVisible();
    }
  });
}

for (const [name, state, videoId] of [['user', STATES.userData, STATES.userData.songs[0].videoId], ['local', STATES.guestLocal, 'jNQXAC9IVRw']]) {
  test(`UXN recent song ${name} thumbnail/title preserve resume query`, async ({ page }) => {
    await mockApp(page, state);
    await page.goto('/index.html');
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
  await expect(page.locator('#recentNoteEmpty')).toBeVisible();
  await expect(page.locator('#recentSongThumbLink, #recentSongTitle, #recentNoteThumbLink, #recentNoteTitle, #recentNoteLink')).toHaveCount(0);
  await expect(page.locator('#recentNoteEmpty a')).toHaveAttribute('href', 'notes.html');
});

test('DS22-6 버튼 3단계 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('[aria-controls=go]').click();
  await page.locator('#goUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await expect(page.locator('#goPick')).toBeVisible();

  // D의 주 행동은 각진 버튼, 보조 링크는 평면
  const pills = await page
    .locator('#go a, #go button, #weeklyStreakCard a, #weeklyStreakCard button, #recentSongCard a, #recentSongCard button, #betterFrame a, #betterFrame button, #vaultFrame a, #vaultFrame button')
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
  // iOS 확대 방지 16px는 유지한다(UXN)
  expect(await page.locator('#goUrl').evaluate((el) => window.getComputedStyle(el).fontSize)).toBe('16px');
});

test('DS22-7 터치 (390)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#progScope').waitFor();

  for (const sel of ['#btnRandRef', '#progRefPlay', '#progTasteLink']) {
    const box = await page.locator(sel).boundingBox();
    expect(box, sel).not.toBeNull();
    expect(box.height, sel + ' 높이').toBeGreaterThanOrEqual(44);
  }
  const scopeHeights = await page.locator('#progScope button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(scopeHeights).toHaveLength(3);
  for (const h of scopeHeights) expect(h).toBeGreaterThanOrEqual(44);
});

test('DS22-8 다크 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#weeklyStreakCard').waitFor();
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));

  const colors = await resolveTokenColors(page);
  for (const sel of ['#weeklyStreakCard','#recentSongCard','#progressionPickerSection']) {
    await expect(page.locator(sel)).toHaveCSS('border-top-color', colors.ink);
    await expect(page.locator(sel)).toHaveCSS('border-width', '2px 0px 0px');
  }
  expect(await page.locator('#progScope [data-scope="all"]').evaluate((el) => window.getComputedStyle(el).backgroundColor)).toBe('rgb(26, 27, 31)');
});

// UF-1(2026-11-20 승인): 홈 최대 폭 1760(D2)·취향 칸 순서(취향 → 진행)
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

test('UF1-2 취향 코드 진행: 취향 다음 진행을 CUE 안에 적층 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.locator('#progScope').waitFor();
  const arch = await page.locator('#progArchBox').boundingBox();
  const ref = await page.locator('#progRefBox').boundingBox();
  expect(arch.x).toBe(ref.x);
  expect(arch.y + arch.height).toBeLessThanOrEqual(ref.y);
});

const monday = '2026-12-20T15:00:00Z';
const sunday = '2026-12-20T14:59:59Z';
const played = { date:'2026-12-21', seconds:60, loops:1, lastPracticedAt:'2026-12-21T05:32:00Z' };
const resumeTime = '#recentSongCard > small';
const detailWith = sessions => ({
  song: STATES.userData.songs[0], sessions,
  takes: [{...RECENT_TAKE, recordedAt:'2026-12-21T06:10:00Z'}],
});

for (const width of [390,768,1150,1280]) {
  test('DCR-4a H05-2 H06-1~3 주간 지표와 RESUME '+width, async ({page}, info) => {
    await page.setViewportSize({width,height:900});
    await page.clock.setFixedTime(new Date('2026-12-21T08:00:00Z'));
    const notes = Array.from({length:6}, (_,i) => ({
      ...STATES.userData.notes[0], id:'note'+i, createdAt:i ? sunday : monday, updatedAt:monday,
    }));
    await mockApp(page, {...STATES.userData, community:true, notes,
      songDetail:detailWith([{seconds:0,loops:0,date:'2026-12-22'}, played])});
    await page.route('**/api/v1/note-docs', route => route.fulfill({json:{
      docs:[{id:'doc',title:'연습 문서',createdAt:monday,updatedAt:monday}],
    }}));
    await page.route('**/api/v1/me/instrument-practice-runs/summary?today=2026-12-21',
      route => route.fulfill({json:{thisWeekSeconds:1800}}));
    const posts = Array.from({length:20}, (_,i) => ({
      postId:String(i), title:'공유 '+i, publishedAt:monday,
      owner:{id:i ? 'other' : '00000000-0000-4000-8000-000000000001', publicName:'연주자'},
    }));
    await page.route('**/api/v1/community/episode-logs?scope=all', route => route.fulfill({json:{posts,next:'more'}}));
    await page.goto('/index.html');
    await expect(page.locator(resumeTime)).toHaveText('오늘 14:32 · 테이크 1');
    for (const [id, value, label, count] of [
      ['betterPlayerBtn','연습 곡 5','이번 주 10분',1],
      ['betterChordsBtn',null,'이번 주 30분',3],
      ['recentNoteCard','노트 7','이번 주 노트 2개',2],
      ['feedChannel','19+','이번 주 새 공유 19+개',19],
    ]) {
      const link = page.locator('#'+id);
      if (value) await expect(link.locator('strong')).toHaveText(value);
      await expect(link.locator('small')).toHaveText(label);
      await expect(link.locator('[aria-hidden=true] i')).toHaveCount(20);
      await expect(link.locator('i[data-lit=true]')).toHaveCount(count);
    }
    if (process.env.LAYOUT_SHOTS) await page.screenshot({path:info.outputPath('home-'+width+'.png'),fullPage:true});
    if (process.env.LAYOUT_SHOTS && width === 1280) {
      await page.emulateMedia({colorScheme:'dark'});
      await page.screenshot({path:info.outputPath('home-dark.png'),fullPage:true});
    }
    await page.locator('#recentNoteCard').click();
    await expect(page).toHaveURL(/notes\.html/);
  });
}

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
    await expect(page.locator(resumeTime)).toHaveText(expected+' · 테이크 1');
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

test('DCR-4a H06-2 문서 실패와 재시도, H06-1 1초, H06-3 주 경계', async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-12-21T08:00:00Z'));
  await mockApp(page,{...STATES.userData,community:true,
    sessions:{...STATES.userData.sessions,summary:{thisWeekSeconds:1}}});
  await page.route('**/api/v1/note-docs', route => route.fulfill({json:{docs:[]}}));
  await page.route('**/api/v1/note-docs', route => route.fulfill({status:503,json:{message:'docs error'}}),{times:1});
  const posts = [monday,sunday].map((publishedAt,i) => ({publishedAt,postId:String(i),owner:{id:'other'}}));
  await page.route('**/api/v1/community/episode-logs?scope=all', route => route.fulfill({json:{posts,next:'more'}}));
  await page.goto('/index.html');
  const retry = page.locator('#recentNoteCard ~ [role=status] button');
  await expect(retry).toBeVisible();
  await expect(page.locator('#recentNoteCard small')).toHaveText('이번 주 —');
  await expect(page.locator('#recentNoteCard i[data-lit=true]')).toHaveCount(0);
  await retry.click();
  await expect(page.locator('#recentNoteCard small')).toHaveText('이번 주 노트 0개');
  await expect(page.locator('#betterPlayerBtn small')).toHaveText('이번 주 1분 미만');
  await expect(page.locator('#betterPlayerBtn i[data-lit=true]')).toHaveCount(1);
  await expect(page.locator('#feedChannel strong')).toHaveText('1');
  await expect(page.locator('#feedChannel i[data-lit=true]')).toHaveCount(1);
});

for (const [locale,day,minutes,notes,shares] of [
  ['en','Yesterday','This week · 10 min','Notes this week · 0','New shares this week · 0'],
  ['ja','昨日','今週 10分','今週のノート 0件','今週の新規共有 0件'],
]) {
  test('DCR-4a H05·H06 '+locale, async ({page}) => {
    await page.clock.setFixedTime(new Date('2026-12-22T03:00:00Z'));
    await mockApp(page,{...STATES.userData,me:{locale},community:true,songDetail:detailWith([played])});
    await page.route('**/api/v1/community/episode-logs?scope=all', route => route.fulfill({json:{posts:[],next:null}}));
    await page.goto('/index.html');
    await expect(page.locator(resumeTime)).toContainText(day+' 14:32');
    await expect(page.locator('#betterPlayerBtn small')).toHaveText(minutes);
    await expect(page.locator('#recentNoteCard small')).toHaveText(notes);
    await expect(page.locator('#feedChannel small')).toHaveText(shares);
  });
}

for (const n of [0,1,3]) {
  test('DCR-4b H06-4 채널별 미터·목록·캡션 '+n, async ({page}) => {
    await page.clock.setFixedTime(new Date('2026-12-21T08:00:00Z'));
    const notes = Array.from({length:n}, (_,i) => ({...STATES.userData.notes[0],id:'n'+i,createdAt:monday}));
    const posts = notes.map(({id}) => ({postId:id,title:id,publishedAt:monday,owner:{id:'other'}}));
    await mockApp(page,{...STATES.userData, community:true, songs:STATES.userData.songs.slice(0,n),notes,
      sessions:{...STATES.user.sessions,summary:{thisWeekSeconds:600*n,thisMonthSeconds:600*n}}});
    await page.route('**/api/v1/note-docs', r => r.fulfill({json:{docs:[]}}));
    await page.route('**/api/v1/community/episode-logs?scope=all',r => r.fulfill({json:{posts,next:null}}));
    await page.route('**/instrument-practice-runs/summary?*',r => r.fulfill({json:{thisWeekSeconds:n*600}}));
    await page.goto('/index.html');
    for (const [id,label] of [['betterPlayerBtn',n*10+'분'],['betterChordsBtn',n*10+'분'],
      ['recentNoteCard','노트 '+n+'개'],['feedChannel','새 공유 '+n+'개']]) {
      await expect(page.locator('#'+id+' small')).toHaveText('이번 주 '+label);
      await expect(page.locator('#'+id+' i[data-lit=true]')).toHaveCount(n);
    }
    await expect(page.locator('#songs li a')).toHaveCount(n);
    await expect(page.locator('#recentNoteBody li a')).toHaveCount(n);
    await expect(page.locator('#feedChannel + ul li a')).toHaveCount(n);
    await expect(page.locator('#modes li a')).toHaveCount(3);
    await expect(page.locator('#weeklyStreakCard strong')).toHaveText(['0','0','0']);
    await page.locator('#modes + details summary').click();
    await expect(page.locator('#modes + details li a').first()).toBeVisible();
    await expect(page.locator('#betterChordsBtn')).toHaveAttribute('href','chords.html');
  });
}

test('DCR-4b H06-4 네 채널 조회 실패는 0과 구별', async ({page}) => {
  await mockApp(page,{...STATES.userData,community:true});
  for (const url of ['sessions?*','me/instrument-practice-runs/summary?*','note-docs','community/episode-logs?*']) {
    await page.route('**/api/v1/'+url, route => route.fulfill({status:503,json:{message:'offline'}}));
  }
  const responses = page.waitForResponse(r => r.url().includes('instrument-practice-runs/summary') && r.status() === 503);
  await page.goto('/index.html');
  await responses;
  await expect(page.locator('#betterFrame > div > a > small')).toHaveText(Array(4).fill('이번 주 —'));
  await expect(page.locator('#betterFrame i[data-lit=true]')).toHaveCount(0);
});

test('DCR-4b H06-4 모드 펼침 전후 요약·채널·도구 정렬과 FEED 화면 분리', async ({page}) => {
  await mockApp(page,{...STATES.userData,community:true});
  await page.goto('/index.html');
  await expect(page.locator('#songs a')).toHaveCount(3);
  const toggle = page.locator('#modes + details summary');
  for (const width of [390,768,1150,1280]) {
    await page.setViewportSize({width,height:900});
    for (const expanded of [false,true]) {
      if (expanded) await toggle.click();
      await expect(page.locator('#modes + details li a:visible')).toHaveCount(expanded ? 4 : 0);
      await expect(page.locator('#communityTitle,[data-align-group^=feedTabs]')).toHaveCount(0);
      for (const [group,size] of [['homeSummary',2],['homeChannels',4],['homeTools',3]]) {
        const boxes = await page.locator('[data-align-group^="'+group+':"]').evaluateAll(
          nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
        expect(boxes).toHaveLength(size);
        for (let i=1;i<size;i++) {
          if (width < 1000) expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i-1].bottom);
          else {
            expect(Math.abs(boxes[i].top-boxes[0].top)).toBeLessThanOrEqual(1);
            expect(Math.round(boxes[i].left-boxes[i-1].right)).toBe(24);
            if (group === 'homeSummary') {
              expect(Math.abs((boxes[0].width+24)*5-(boxes[1].width+24)*7)).toBeLessThan(2);
            }
          }
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await toggle.click();
  }
});
