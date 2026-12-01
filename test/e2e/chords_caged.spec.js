'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');
const { pickOption } = require('./support/app-select');

async function openScale(page) {
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await expect(page.locator('#sc-board svg')).toBeVisible();
}

test('CH-A 전체·5블럭과 두 단음계 3NPS 교체·복귀', async ({ page }) => {
  await openScale(page);
  const buttons = page.locator('#sc-block button');
  const forms = [];
  for (let i = 0; i < 5; i++) {
    await buttons.nth(i).click();
    await expect(buttons.nth(i)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#sc-board .blk'), `block ${i}`).toHaveCount(1);
    await expect(page.locator('#sc-board .press').first()).toBeVisible();
    await expect(page.locator('#sc-board .lowestRoot')).toHaveCount(1);
    forms.push(await page.locator('#sc-board').innerHTML());
  }
  expect(new Set(forms).size).toBe(5);
  await buttons.nth(5).focus();
  await page.keyboard.press('Enter');
  await expect(buttons.nth(5)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sc-board .blk, #sc-board .press, #sc-board .ctx')).toHaveCount(0);
  await buttons.nth(3).click();
  // E2-1/R2-2(명세 §8.3): g6의 두 단음계는 CAGED 줄 대신 3NPS 줄(#sc-nps)을 같은 자리에 보인다.
  // 미지원 튜닝(b6·g7)의 전체 지판 폴백은 chords_nps.spec.js가 검사한다.
  for (const scale of ['harmMinor', 'melMinor']) {
    await pickOption(page, 'sc-type', scale);
    await expect(page.locator('#sc-block')).toBeHidden();
    await expect(page.locator('#sc-block-msg')).toBeHidden();
    await expect(page.locator('#sc-nps')).toBeVisible();
    await expect(page.locator('#sc-board .blk')).toHaveCount(1);
  }
  await pickOption(page, 'sc-type', 'major');
  await expect(buttons.nth(3)).toBeEnabled();
  await expect(buttons.nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sc-block-msg')).toBeHidden();
  await page.locator('#tab-tone').click();
  await expect(page.locator('#tone-seq .seqn').first()).toBeVisible();
});

for (const tuning of ['g6', 'b4']) {
  test(`CH-A ${tuning} 재생·현재음·정지·탭 이탈`, async ({ page }) => {
    // 실제 AudioContext 동작을 보존하고 oscillator 시작만 관찰한다.
    await page.addInitScript(() => {
      window.__audioStarts = 0;
      const original = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function (...args) {
        const osc = original.apply(this, args);
        const start = osc.start.bind(osc);
        osc.start = (...values) => { window.__audioStarts++; return start(...values); };
        return osc;
      };
    });
    await page.clock.install();
    await openScale(page);
    if (tuning === 'b4') await page.locator('#instrument-bass').click();
    await page.locator('#sc-play').click();
    await page.clock.runFor(400);
    await expect(page.locator('#sc-play')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#sc-board g.nd.now')).toHaveCount(1);
    expect(await page.evaluate(() => window.__audioStarts)).toBeGreaterThan(0);
    await page.locator('#sc-play').click();
    await expect(page.locator('#sc-board g.nd.now')).toHaveCount(0);
    await expect(page.locator('#sc-play')).toHaveAttribute('aria-pressed', 'false');
    const stopped = await page.evaluate(() => window.__audioStarts);
    await page.clock.runFor(1000);
    expect(await page.evaluate(() => window.__audioStarts)).toBe(stopped);
    await page.locator('#sc-play').click();
    await page.clock.runFor(400);
    await expect(page.locator('#sc-board g.nd.now')).toHaveCount(1);
    await page.locator('#tab-tone').click();
    const left = await page.evaluate(() => window.__audioStarts);
    await page.clock.runFor(1000);
    expect(await page.evaluate(() => window.__audioStarts)).toBe(left);
    await page.locator('#tab-scale').click();
    await expect(page.locator('#sc-board g.nd.now')).toHaveCount(0);
    await expect(page.locator('#sc-play')).toHaveAttribute('aria-pressed', 'false');
  });
}
