// DCR-1 G02: 글자 크기 2배에서도 페이지가 가로로 넘치지 않고 하단 탭 글자가 겹치지 않는다
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const { COMMUNITY_PRO_ME, communityRoutes } = require('../support/community-fixtures');

const date = '2026-12-10';
const PAGES = [
  ['HOME', 'index.html', '#modes li:nth-child(2)'],
  ['TRAILS', 'log.html', '#daySessions .take-row'],
  ['PLAYER', 'practice.html?v=abcdefghij1', '#songRecord .take-row'],
  ['PRACTICE', 'chords.html', '[data-testid=practice-laps]'],
  ['FEED', 'community.html', '#communityPostsRow'],
  ['LOGS', 'community.html#logs', '[data-align-group="scope:center-y"]'],
  ['NOTES', 'notes.html', '#notesList'],
];

async function doubleText(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const sizes = Array.from(document.querySelectorAll('body, body *')).filter(el => el instanceof HTMLElement)
      .map(el => [el, parseFloat(getComputedStyle(el).fontSize)]);
    for (const [el, size] of sizes) el.style.fontSize = 2 * size + 'px';
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

for (const [name, path, ready] of PAGES) test('G02 글자 200% ' + name, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(date + 'T03:00:00Z'));
  const song = { ...STATES.userData.songs[0], title: 'Sunny' };
  const session = { date, id: 'sun', songId: song.id, videoId: song.videoId, songTitle: 'Sunny', seconds: 1500, minutes: 25, loops: 13, memo: '' };
  // 펼친 테이크까지 검사한다
  const takes = name !== 'PLAYER' && name !== 'TRAILS' ? [] : [{ id: 'tk', sessionId: 'sun', recordedAt: date + 'T01:00:00Z', durationSec: 31, mime: 'audio/webm', storage: 'supabase', storageKey: 'tk', memo: '' }];
  await mockApp(page, { ...STATES.userData, me: COMMUNITY_PRO_ME, routes: communityRoutes(),
    songDetail: { song, sessions: [session], takes },
    sessions: { summary: { thisWeekSeconds: 1500, thisMonthSeconds: 1500 }, calendar: [{ date, totalSeconds: 1500, level: 2 }], sessions: [{ ...session, takes }] } });
  await page.goto('/' + path);
  if (name === 'PRACTICE') await page.getByRole('button', { name: /^CORE/ }).click();
  await expect(page.locator(ready).first()).toBeVisible();
  if (name === 'PLAYER' || name === 'TRAILS') await page.locator('.take-head').first().click();
  await doubleText(page);
  const result = await page.evaluate(() => {
    // 자체 스크롤 영역 안의 내용은 페이지 넘침이 아니다
    const clipped = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
    const wide = Array.from(document.querySelectorAll('body *')).filter(el => el.getBoundingClientRect().right > innerWidth + 1 && !clipped(el))
      .map(el => el.tagName + '#' + el.id + '.' + (el.getAttribute('class') || '') + ' ' + Math.round(el.getBoundingClientRect().right));
    const tabs = Array.from(document.querySelectorAll('nav')).find(n => getComputedStyle(n).position === 'fixed');
    const labels = Array.from(tabs.querySelectorAll('a')).map(a => {
      const range = document.createRange();
      range.selectNodeContents(a);
      const box = range.getBoundingClientRect(), own = a.getBoundingClientRect();
      return { left: box.left, right: box.right, over: box.left < own.left - 1 || box.right > own.right + 1 || box.bottom > own.bottom + 1 };
    });
    return { scroll: document.documentElement.scrollWidth, wide, labels };
  });
  expect.soft(result.wide).toEqual([]);
  expect.soft(result.scroll).toBe(390);
  expect(result.labels).toHaveLength(5);
  result.labels.forEach((label, i) => {
    expect.soft(label.over, 'tab ' + i).toBe(false);
    if (i) expect.soft(label.left, 'tab ' + i).toBeGreaterThanOrEqual(result.labels[i - 1].right);
  });
});
