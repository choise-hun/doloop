// DCR-1 G01: 내용 없이 빈 배경만 사이에 둔 구분선 두 줄이 어느 화면에도 없어야 한다
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const { COMMUNITY_PRO_ME, communityRoutes } = require('../support/community-fixtures');
const { blankDoubleLines } = require('../support/line-scan');

const PAGES = [
  ['HOME', 'index.html', '#songs li:nth-child(2)'],
  ['TRAILS', 'log.html', '#daySessions .take-row'],
  ['PLAYER', 'practice.html?v=abcdefghij1', '#songRecord .take-row'],
  ['PRACTICE', 'chords.html', '[data-testid=practice-laps]'],
  ['FEED', 'community.html', '#communityPostsRow'],
  ['LOGS', 'community.html#logs', '#episodeFeed article'],
  ['NOTES', 'notes.html', '#notesList'],
  ['진행 모음', 'progressions.html', '#progList'],
];

async function open(page, [name, path, ready], width) {
  await page.setViewportSize({ width, height: 900 });
  const date = '2026-12-10';
  await page.clock.setFixedTime(new Date(date + 'T03:00:00Z'));
  const song = { ...STATES.userData.songs[0], title: 'Sunny' };
  const session = { date, id: 'sun', songId: song.id, videoId: song.videoId, songTitle: 'Sunny', seconds: 1500, minutes: 25, loops: 13, memo: '' };
  // 펼친 테이크까지 검사한다
  const takes = name !== 'PLAYER' && name !== 'TRAILS' ? [] : [{ id: 'tk', sessionId: 'sun', recordedAt: date + 'T01:00:00Z', durationSec: 31, mime: 'audio/webm', storage: 'supabase', storageKey: 'tk', memo: '' }];
  await mockApp(page, name === '진행 모음' ? STATES.guest : { ...STATES.userData, me: COMMUNITY_PRO_ME, routes: communityRoutes(),
    songDetail: { song, sessions: [session], takes },
    sessions: { summary: { thisWeekSeconds: 1500, thisMonthSeconds: 1500 }, calendar: [{ date, totalSeconds: 1500, level: 2 }], sessions: [{ ...session, takes }] } });
  await page.goto('/' + path);
  if (name === 'PRACTICE') await page.getByRole('button', { name: /^CORE/ }).click();
  await expect(page.locator(ready).first()).toBeVisible();
  if (name === 'PLAYER' || name === 'TRAILS') await page.locator('.take-head').first().click();
}

for (const target of PAGES) for (const width of [390, 1280]) {
  test(`G01 ${target[0]} ${width} 빈 두 줄 없음`, async ({ page }) => {
    await open(page, target, width);
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      expect(await blankDoubleLines(page), theme).toEqual([]);
    }
  });
}

test('G01 반례: 밑선·가상 요소·그림자·그라디언트로 만든 두 번째 줄을 모두 찾는다', async ({ page }) => {
  await open(page, PAGES[5], 390);
  const group = page.locator('[role=group]:has(> #episodeScopeAll)');
  // DCR-3에서 첫 글의 외곽을 없앴다. 시험 중에만 첫 줄을 복원하고 두 번째 줄을 주입한다.
  const first = page.locator('[data-post-list] article').first();
  await expect(first).toHaveCSS('border-top-width', '0px');
  await first.evaluate(el => { el.style.borderTop = '1px solid var(--line)'; });
  expect(await blankDoubleLines(page)).toEqual([]);
  for (const css of ['border-bottom:1px solid var(--line)', 'box-shadow:inset 0 -1px 0 var(--line)',
    'background:linear-gradient(var(--line),var(--line)) bottom/100% 1px no-repeat']) {
    await group.evaluate((el, value) => { el.style.cssText = value; }, css);
    expect((await blankDoubleLines(page)).length, css).toBeGreaterThan(0);
  }
  await group.evaluate((el) => el.removeAttribute('style'));
  await group.evaluate(el => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('[role=group]:has(> #episodeScopeAll)::after {content:""; position:absolute; inset:auto 0 0; height:1px; background:var(--line)}');
    el.style.position = 'relative';
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  expect((await blankDoubleLines(page)).length).toBeGreaterThan(0);
  await group.evaluate(el => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.slice(0,-1);
    el.removeAttribute('style');
  });
  await first.evaluate(el => el.removeAttribute('style'));
  expect(await blankDoubleLines(page)).toEqual([]);
});
