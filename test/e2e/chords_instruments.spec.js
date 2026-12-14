'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');
const { pickOption } = require('./support/app-select');

test('CH-B 건반 5모드의 MIDI 표시·재생·입력·악기 전환 취소', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.__keyboardAudio = [];
    const original = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (...args) {
      const oscillator = original.apply(this, args);
      let plannedFrequency;
      const setFrequency = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
      oscillator.frequency.setValueAtTime = (frequency, when) => { plannedFrequency = frequency; return setFrequency(frequency, when); };
      const start = oscillator.start.bind(oscillator);
      oscillator.start = (...values) => { window.__keyboardAudio.push({ type: oscillator.type, frequency: plannedFrequency }); return start(...values); };
      return oscillator;
    };
  });
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await page.locator('#instrument-keyboard').click();
  await expect(page.locator('#sc-board [data-midi="48"]')).toHaveAttribute('data-pressed', 'true');
  await expect(page.locator('#sc-board [data-midi="49"]')).toHaveAttribute('data-pressed', 'false');
  await page.locator('#sc-play').click();
  await page.clock.runFor(400);
  await expect(page.locator('#sc-board [data-now="true"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.__keyboardAudio.some((o) => o.type === 'sine' && Math.abs(o.frequency - 130.8128) < 0.01))).toBe(true);
  await page.locator('#tab-tone').click();
  await page.locator('#tone-play').click();
  await page.clock.runFor(400);
  await expect(page.locator('#tone-board [data-now="true"]')).toHaveCount(1);
  await page.locator('#tab-reint').click();
  await page.locator('#ri-clear').click();
  await expect(page.locator('#ri-board [data-pressed="true"]')).toHaveCount(0);
  await pickOption(page, 'ri-keyboard-note', '69');
  await page.locator('#ri-keyboard-toggle').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#ri-board [data-midi="69"]')).toHaveAttribute('data-pressed', 'true');
  expect(await page.evaluate(() => window.__keyboardAudio.some((o) => o.type === 'sine' && o.frequency === 440))).toBe(true);
  await page.locator('#ri-keyboard-toggle').click();
  await expect(page.locator('#ri-board [data-pressed="true"]')).toHaveCount(0);
  await page.locator('#tab-tf').click();
  await expect(page.locator('#a-board svg[data-keyboard]')).toBeVisible();
  await page.locator('#a-vplay').click();
  await page.clock.runFor(100);
  await page.locator('#instrument-bass').click();
  const stopped = await page.evaluate(() => window.__keyboardAudio.length);
  await page.clock.runFor(5000);
  expect(await page.evaluate(() => window.__keyboardAudio.length)).toBe(stopped);
  await expect(page.locator('#tab-scale')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#instrument-keyboard').click();
  await page.evaluate(() => { location.hash = '#prog?c=C%2FE,Dm7,G7'; });
  await expect(page.locator('#pp-boxes svg')).toHaveCount(3);
  await expect(page.locator('#pane-prog svg').first().locator('[data-midi="40"]')).toHaveAttribute('data-pressed', 'true');
  await page.locator('#pp-chips [data-chord="1"]').click();
  await expect(page.locator('#pane-prog svg').first().locator('[data-midi="38"]')).toHaveAttribute('data-hand', 'lh');
  await expect(page.locator('#pane-prog svg').first().locator('[data-midi="50"]')).toHaveAttribute('data-hand', 'rh');
  await expect(page.locator('#pp-open-matrix, #pp-lo, #pp-hi')).toHaveCount(0);
  await page.locator('#pp-play').click();
  await expect(page.locator('#pp-play')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#instrument-guitar').click();
  await expect(page.locator('#pp-play')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#pp-boxes svg.cb').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('PR166: 진행 연주 재생 중 설정 모달을 열면 재생과 타이머가 즉시 멈춘다', async ({ page }) => {
  await page.addInitScript(() => {
    window.__oscStarts = 0;
    const origStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.__oscStarts++;
      return origStart.apply(this, args);
    };
  });
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#prog?c=C%2FE,Dm7,G7');
  await expect(page.locator('#pp-play')).toBeEnabled();
  await page.locator('#pp-play').click();
  await expect(page.locator('#pp-play')).toHaveAttribute('aria-pressed', 'true');
  const beforeOpen = await page.evaluate(() => window.__oscStarts);
  expect(beforeOpen).toBeGreaterThan(0);

  await page.getByRole('button', { name: '연습실 설정' }).click();
  await expect(page.locator('#chords-settings-dialog')).toBeVisible();
  await expect(page.locator('#pp-play')).toHaveAttribute('aria-pressed', 'false');

  const afterOpen = await page.evaluate(() => window.__oscStarts);
  await page.clock.runFor(5000);
  expect(await page.evaluate(() => window.__oscStarts)).toBe(afterOpen);

  await page.keyboard.press('Escape');
  await expect(page.locator('#chords-settings-dialog')).toBeHidden();
  await expect(page.locator('#pp-play')).toHaveAttribute('aria-pressed', 'false');
});

test('PR166: 공통 설정(음표 라벨·손잡이)이 코드톤·보이싱 매트릭스·더블 스탑 지판에도 반영된다', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#tone');

  const getFretX = (selector, fretText) =>
    page.locator(`${selector} svg text.flab`).evaluateAll((els, target) => {
      const el = els.find((node) => node.textContent?.trim() === target);
      return el ? Number(el.getAttribute('x')) : null;
    }, fretText);

  const getNoteTexts = (selector) =>
    page.locator(`${selector} svg g.nd text`).evaluateAll((els) =>
      els.map((node) => node.textContent?.trim() ?? '')
    );

  // 기본: 오른손(1프렛 x < 12프렛 x), 도수 라벨 표시
  const rightF1 = await getFretX('#tone-board', '1');
  const rightF12 = await getFretX('#tone-board', '12');
  expect(rightF1).not.toBeNull();
  expect(rightF12).not.toBeNull();
  expect(rightF1).toBeLessThan(rightF12);
  const degTexts = await getNoteTexts('#tone-board');
  expect(degTexts.length).toBeGreaterThan(0);
  expect(degTexts.some((txt) => txt === '1' || txt === '3')).toBe(true);

  // 설정 모달: 라벨 숨김 + 왼손잡이
  await page.getByRole('button', { name: '연습실 설정' }).click();
  await expect(page.locator('#chords-settings-dialog')).toBeVisible();
  await page.locator('#sc-label button').nth(2).click();
  await page.locator('#sc-hand button').nth(1).click();
  await page.keyboard.press('Escape');

  const leftF1 = await getFretX('#tone-board', '1');
  const leftF12 = await getFretX('#tone-board', '12');
  expect(leftF1).toBeGreaterThan(leftF12);
  const hiddenTexts = await getNoteTexts('#tone-board');
  expect(hiddenTexts.every((txt) => txt === '')).toBe(true);

  // 설정 모달: 음이름으로 전환 후 코드톤·보이싱 매트릭스·더블 스탑 모두 반영 확인
  await page.getByRole('button', { name: '연습실 설정' }).click();
  await page.locator('#sc-label button').nth(1).click();
  await page.keyboard.press('Escape');

  const nameTexts = await getNoteTexts('#tone-board');
  expect(nameTexts.some((txt) => /^[A-G][b#]?$/.test(txt))).toBe(true);
  expect(nameTexts.some((txt) => txt === '1')).toBe(false);

  await page.locator('#tab-matrix').click();
  expect(await getFretX('#mx-board', '1')).toBeGreaterThan(await getFretX('#mx-board', '12'));
  const mxTexts = await getNoteTexts('#mx-board');
  expect(mxTexts.some((txt) => /^[A-G][b#]?$/.test(txt))).toBe(true);

  await page.locator('#tab-ds').click();
  expect(await getFretX('#ds-board', '1')).toBeGreaterThan(await getFretX('#ds-board', '12'));
  const dsTexts = await getNoteTexts('#ds-board');
  expect(dsTexts.some((txt) => /^[A-G][b#]?$/.test(txt))).toBe(true);
});
