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
    const basics = page.getByRole('button', { name: /기본기 연습/ });
    const advanced = page.getByRole('button', { name: /중급자 이상/ });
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
