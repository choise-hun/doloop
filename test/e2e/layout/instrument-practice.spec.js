'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const { checkLayout } = require('../support/layout-check');

async function checkTextAndIcons(page) {
  const result = await checkLayout(page);
  expect(result.fails.filter(fail => /^G[039]/.test(fail))).toEqual([]);
}


for (const width of [320, 360, 390, 600, 768, 880, 1150, 1280]) {
  test(`연습 선택과 지판 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 600 : 900 });
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html');
    const basics = page.getByRole('button', { name: /^CORE\b/ });
    const advanced = page.getByRole('button', { name: /^PRO\b/ });
    await expect(basics).toContainText('스케일과 2-5-1로 조성마다 기본기를 익혀요.');
    const a = await basics.boundingBox();
    const b = await advanced.boundingBox();
    expect(a.width).toBeCloseTo(b.width, 0);
    if (width > 600) {
      expect(a.y).toBe(b.y);
      expect(a.height).toBe(b.height);
    } else {
      expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    }
    await checkTextAndIcons(page);
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: test.info().outputPath('entry.png') });
    await basics.click();
    const board = page.getByTestId('guided-board');
    await expect(board.locator('svg')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width <= 390) {
      expect(await board.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
      await board.focus();
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => board.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    }
    await checkTextAndIcons(page);
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: test.info().outputPath('practice.png') });
    await page.getByRole('button', { name: '악기 연습실 설정' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('button', { name: '적용', exact: true })).toBeInViewport({ ratio: 1 });

    await checkTextAndIcons(page);
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: test.info().outputPath('settings.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: '악기 연습실 설정' })).toBeFocused();
  });
}

// UR2-3 UR2C-01: 상위 카드·하위 헤더가 ko·en·ja 모두 CORE/PRO, 설명 줄은 로케일 문구
for (const [lang, width] of [['ko', 1280], ['en', 1280], ['ja', 1280], ['ja', 390]]) {
  test(`UR2C-01 CORE/PRO ${lang} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((l) => { localStorage.setItem('ulp:lang', l); }, lang);
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html');
    const basics = page.getByRole('button', { name: /^CORE\b/ });
    const advanced = page.getByRole('button', { name: /^PRO\b/ });
    await expect(basics).toBeVisible();
    await expect(advanced).toBeVisible();
    // 카드 제목은 한 줄(줄바꿈 없음)
    for (const card of [basics, advanced]) {
      const heading = card.locator('h2, h3, strong, span').first();
      const h = await heading.evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      expect(h).toBeLessThan(1.6);
    }
    const sub = await basics.innerText();
    expect(sub.split('\n').length).toBeGreaterThan(1);
    if (lang === 'ko') await expect(basics).toContainText('스케일과 2-5-1로');
    if (lang === 'en') await expect(basics).toContainText('Build fundamentals');
    if (lang === 'ja') await expect(basics).toContainText('スケールと2-5-1');
    await basics.click();
    await expect(page.locator('h1').filter({ hasText: /^CORE$/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('PRACTICE 허브 ALL 카드 진입·복귀·탭 번호 제거 및 keep-all 검증', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html');
  const allCard = page.getByTestId('guided-all-card');
  await expect(allCard).toBeVisible();
  await expect(allCard).toContainText('ALL');
  const coreBox = await page.getByRole('button', { name: /^CORE\b/ }).boundingBox();
  const proBox = await page.getByRole('button', { name: /^PRO\b/ }).boundingBox();
  const allBox = await allCard.boundingBox();
  expect(allBox.y).toBeGreaterThanOrEqual(coreBox.y + coreBox.height);
  expect(allBox.width).toBeGreaterThan(coreBox.width * 1.5);
  expect(Math.abs(allBox.x - coreBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs((allBox.x + allBox.width) - (proBox.x + proBox.width))).toBeLessThanOrEqual(2);

  await allCard.click();
  await expect(page).toHaveURL(/#scale$/);
  await expect(page.locator('h1')).toHaveText('ALL');
  await expect(page.locator('#sc-notes')).toHaveCount(0);
  await expect(page.locator('#sc-board svg text.slab')).toHaveCount(0);
  const tabTexts = await page.locator('[role="tab"]').allTextContents();
  expect(tabTexts).toHaveLength(8);
  for (const label of tabTexts) {
    expect(label).not.toMatch(/^\d+\s*·/);
  }
  const wordBreak = await page.locator('#tab-matrix').evaluate((el) => getComputedStyle(el).wordBreak);
  expect(wordBreak).toBe('keep-all');

  await page.getByRole('button', { name: '연습 선택으로 돌아가기' }).click();
  await expect(page.getByTestId('guided-all-card')).toBeVisible();
});
