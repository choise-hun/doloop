'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const { layoutSuite } = require('../support/layout-check');
const { pickOption, expectValue } = require('../support/app-select');
const { expectPlaying, withSettings } = require('../support/all-practice');

test('CH-B 악기 전환은 지원 탭과 튜닝을 첫 렌더부터 정규화한다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#ds');
  await page.locator('#instrument-bass').click();
  await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveAttribute('id', 'tab-scale');
  await expect(page.locator('[role="tab"]')).toHaveCount(2);
  await page.getByRole('button', { name: '연습실 설정' }).click();
  await expectValue(page, 'instrument-tuning', 'b4');
  for (const tuning of ['b4', 'b5', 'b6']) {
    await pickOption(page, 'instrument-tuning', tuning);
    await page.keyboard.press('Escape');
    await page.locator('#tab-tone').click();
    await expect(page.locator('#tone-board svg')).toHaveAttribute('data-strings', tuning.slice(1));
    if (tuning !== 'b6') await page.getByRole('button', { name: '연습실 설정' }).click();
  }
  await page.locator('#instrument-keyboard').click();
  await expect(page.locator('[role="tab"]')).toHaveCount(5);
  await expect(page.locator('#tab-matrix, #tab-circle, #tab-ds')).toHaveCount(0);
  await expect(page.locator('#tone-board svg')).toHaveAttribute('data-keyboard', 'true');
  await page.locator('#tab-tone').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab-reint')).toBeFocused();
  await expect(page.locator('#tab-reint')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#tab-tone').click();
  await page.locator('#instrument-guitar').click();
  await expect(page.locator('[role="tab"]')).toHaveCount(8);
  await page.getByRole('button', { name: '연습실 설정' }).click();
  await expectValue(page, 'instrument-tuning', 'g6');
  await pickOption(page, 'instrument-tuning', 'g7');
  await page.keyboard.press('Escape');
  await expect(page.locator('#tone-board svg')).toHaveAttribute('data-strings', '7');
  await page.locator('#instrument-bass').click();
  await page.evaluate(() => { location.hash = '#ds'; });
  await expect(page).toHaveURL(/#scale$/);
  await expect(page.locator('#pane-ds, #pane-prog, #pane-matrix')).toHaveCount(0);
  await page.locator('#instrument-guitar').click();
  await page.getByRole('button', { name: '연습실 설정' }).click();
  await expectValue(page, 'instrument-tuning', 'g7');
  await page.keyboard.press('Escape');
  await page.locator('#tab-ds').click();
  await expect(page.locator('#ds-board svg')).toHaveAttribute('data-strings', '7');
  expect(errors).toEqual([]);
});

for (const instrument of ['bass', 'keyboard']) {
  for (const tab of instrument === 'bass' ? ['scale', 'tone'] : ['scale', 'tone', 'reint', 'tf', 'prog']) {
    layoutSuite({
      name: `ch-b-${instrument}-${tab}`,
      path: `/chords.html#${tab}`,
      states: ['guest'],
      ready: async (page) => {
        await page.locator(`#instrument-${instrument}`).click();
        await page.locator(`#tab-${tab}`).click();
        await expect(page.locator(`#pane-${tab}`)).toBeVisible();
        if (instrument === 'keyboard' && tab !== 'prog') {
          await expect(page.locator(`#pane-${tab} svg[data-keyboard]`).first()).toBeVisible();
        }
      },
      dark: instrument === 'keyboard' && tab === 'scale' ? 'guest' : undefined,
    });
  }
}

for (const state of ['progression', 'empty-reint']) {
  layoutSuite({
    name: `ch-b-keyboard-${state}`,
    path: state === 'progression' ? '/chords.html#prog?c=C%2FE,Dm7,G7' : '/chords.html#reint',
    states: ['guest'],
    ready: async (page) => {
      await page.locator('#instrument-keyboard').click();
      if (state === 'progression') await expect(page.locator('#pp-boxes svg')).toHaveCount(3);
      else { await page.locator('#ri-clear').click(); await expect(page.locator('#ri-board [data-pressed="true"]')).toHaveCount(0); }
    },
  });
}

// ---- UXR-2: 악기 버튼군·접이식 설정·스케일 행·재해석 2열 ----
const rectOf = (page, selector) => page.locator(selector).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
});
const visible = (page, selector) => page.locator(selector).first().isVisible();

test.describe('UXR-2', () => {
  for (const width of [390, 768, 1150]) {
    for (const lang of ['ko', 'en', 'ja']) {
      test(`UXR2-1 악기 버튼군 ${width} ${lang}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await mockApp(page, { ...STATES.guest, local: { 'ulp:lang': lang } });
        await page.goto('/chords.html#scale');
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        const rects = [];
        for (const kind of ['guitar', 'bass', 'keyboard']) {
          const r = await rectOf(page, `#instrument-${kind}`);
          // DP-1b: 두 갈래 단추(.seg) 32px, 누르는 높이는 ::after로 44px
          expect(r.height).toBe(32);
          expect(r.width).toBeGreaterThanOrEqual(44);
          expect(await page.locator(`#instrument-${kind}`).evaluate((el) => parseFloat(getComputedStyle(el, '::after').height))).toBeGreaterThanOrEqual(44);
          rects.push(r);
        }
        for (let i = 1; i < rects.length; i++) {
          expect(Math.abs(rects[i].top - rects[0].top)).toBeLessThanOrEqual(1);
          expect(rects[i].left).toBeGreaterThanOrEqual(rects[i - 1].right - 0.5);
        }
        await expect(page.locator('#instrument-kind button[aria-pressed="true"]')).toHaveCount(1);
        const overflow = await page.locator('#instrument-kind').evaluate((el) => el.scrollWidth > el.clientWidth + 1);
        expect(overflow).toBe(false);
      });
    }
  }

  test('UXR2-2 설정 모달 열기·닫기·포커스 복귀', async ({ page }) => {
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#scale');
    await expect(page.locator('#chords-settings-dialog')).toBeHidden();
    const gear = page.getByRole('button', { name: '연습실 설정' });
    await gear.click();
    await expect(page.locator('#chords-settings-dialog')).toBeVisible();
    await expect(page.locator('#instrument-tuning')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#chords-settings-dialog')).toBeHidden();
    await expect(gear).toBeFocused();
  });

  test('UXR2-3 튜닝 순환', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#scale');
    await page.getByRole('button', { name: '연습실 설정' }).click();
    await pickOption(page, 'instrument-tuning', 'g7');
    await page.keyboard.press('Escape');
    await page.locator('#instrument-bass').click();
    await page.getByRole('button', { name: '연습실 설정' }).click();
    await expectValue(page, 'instrument-tuning', 'b4');
    await page.keyboard.press('Escape');
    await page.locator('#instrument-guitar').click();
    await page.getByRole('button', { name: '연습실 설정' }).click();
    await expectValue(page, 'instrument-tuning', 'g7');
    await page.keyboard.press('Escape');
    await page.locator('#instrument-keyboard').click();
    await page.getByRole('button', { name: '연습실 설정' }).click();
    await expect(page.locator('#instrument-tuning')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('UXR2-4 설정 모달 동적 옵션 실효', async ({ page }) => {
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#scale');
    await page.getByRole('button', { name: '연습실 설정' }).click();
    await expect(page.locator('#sc-hand')).toBeVisible();
    await expect(page.locator('#sc-dir')).toHaveCount(0);
    await page.locator('#sc-mode button').nth(1).click();
    await expect(page.locator('#sc-dir')).toBeVisible();
    await expect(page.locator('#sc-bars')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('#instrument-keyboard').click();
    await page.getByRole('button', { name: '연습실 설정' }).click();
    await expect(page.locator('#sc-hand')).toHaveCount(0);
    await page.keyboard.press('Escape');
  });

  test('UXR2-5 스케일 정렬 1150', async ({ page }) => {
    await page.setViewportSize({ width: 1150, height: 900 });
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#scale');
    expect((await rectOf(page, '#sc-play')).height).toBeGreaterThanOrEqual(44);
    // 선택칸은 설정 안에서 오른쪽 끝을 맞춘다
    await withSettings(page, async () => {
      const a = await rectOf(page, '#sc-root');
      const b = await rectOf(page, '#sc-type');
      expect(a.height).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(a.right - b.right)).toBeLessThanOrEqual(1);
    });
  });

  test('UXR2-6 재생 유지', async ({ page }) => {
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#scale');
    await page.locator('#sc-bpm').fill('90');
    await expect(page.locator('#sc-bpm')).toHaveValue('90');
    await page.locator('#sc-play').click();
    await expectPlaying(page, 'sc-play', true);
    await page.locator('#sc-play').click();
    await expectPlaying(page, 'sc-play', false);
  });

  for (const [width, twoCols] of [[1000, true], [999, false], [768, false], [390, false]]) {
    test(`UXR2-7 재해석 열 ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockApp(page, STATES.guest);
      await page.goto('/chords.html#reint');
      await page.getByRole('button', { name: '연습실 설정' }).click();
      await page.locator('#ri-show-quiz').check();
      await page.keyboard.press('Escape');
      if (process.env.LAYOUT_SHOTS === '1' && (width === 999 || width === 1000)) {
        await page.screenshot({ path: `test-results/layout-shots/chords-reint-guest-${width}.png`, fullPage: true });
      }
      const board = await rectOf(page, '#ri-board');
      const counters = await rectOf(page, '[data-testid="practice-counters"]');
      const swap = await rectOf(page, '#ri-swap');
      const quiz = await rectOf(page, '#qz-box');
      if (twoCols) expect(board.right).toBeLessThanOrEqual(counters.left + 1);
      else expect(board.top).toBeGreaterThanOrEqual(counters.bottom - 1);
      expect(swap.top).toBeGreaterThanOrEqual(board.bottom - 1);
      expect(quiz.top).toBeGreaterThanOrEqual(swap.bottom - 1);
      const cards = await page.locator('#ri-swap > button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
      expect(cards.length).toBe(3);
      expect(Math.abs(cards[0].top - cards[2].top)).toBeLessThanOrEqual(1);
      expect(Math.abs(cards[0].width - cards[1].width)).toBeLessThanOrEqual(1);
      await expect(page.locator('#qz-opts button').nth(1)).toBeVisible();
    });
  }

  test('UXR2-8 퀴즈 1회 채점', async ({ page }) => {
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#reint');
    await page.getByRole('button', { name: '연습실 설정' }).click();
    await page.locator('#ri-show-quiz').check();
    await page.keyboard.press('Escape');
    await expect(page.locator('#qz-opts button').first()).toBeEnabled();
    await page.locator('#qz-opts button').first().click();
    await expect(page.locator('#qz-fb')).toBeVisible();
    await expect(page.locator('#qz-score')).toContainText('/ 1');
    await expect(page.locator('#qz-opts button').first()).toBeDisabled();
    await page.locator('#qz-next').click();
    await expect(page.locator('#qz-opts button').first()).toBeEnabled();
    await expect(page.locator('#qz-score')).toContainText('/ 1');
  });
});
