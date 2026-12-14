// E2-1/R2-2 NP-2: CHORDS 스케일 탭 3NPS 7포지션 화면 (명세 §7·§8.3, D1-A·D2-②·D3-B)
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');
const { pickOption } = require('./support/app-select');
const CT = require('../../frontend/src/lib/engine/theory.mjs').default;

async function openScale(page) {
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await expect(page.locator('#sc-board svg')).toBeVisible();
}

async function openSettings(page) {
  await page.getByRole('button', { name: '연습실 설정' }).click();
  await expect(page.locator('#chords-settings-dialog')).toBeVisible();
}

async function closeSettings(page) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#chords-settings-dialog')).toBeHidden();
}

async function pickTuning(page, tuning) {
  await openSettings(page);
  await pickOption(page, 'instrument-tuning', tuning);
  await closeSettings(page);
}

async function pressedPitches(page) {
  return page.locator('#sc-board g.nd.press').evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-p'))).sort((a, b) => a - b));
}

test('NP-2 g6 화성단음계: 3NPS 줄로 교체, P1 기본, 폼 18음', async ({ page }) => {
  await openScale(page);
  await pickOption(page, 'sc-type', 'harmMinor');
  await expect(page.locator('#sc-nps')).toBeVisible();
  await expect(page.locator('#sc-block')).toBeHidden();
  await expect(page.locator('#sc-block-msg')).toBeHidden();
  await expect(page.locator('#sc-nps')).toHaveAttribute('role', 'group');
  await expect(page.locator('#sc-nps')).toHaveAccessibleName('3NPS 7포지션 (줄당 3음)');
  await expect(page.locator('#sc-nps button')).toHaveCount(8);
  await expect(page.locator('#sc-nps button[data-nps="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sc-nps button[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('#sc-board g.nd.press')).toHaveCount(18);
  await expect(page.locator('#sc-board g.nd.lowestRoot')).toHaveCount(1);
  await expect(page.locator('#sc-board .blk')).toHaveCount(1);
  const form = CT.scaleNps3(0, 'harmMinor', 'g6', 1);
  expect(await pressedPitches(page)).toEqual(form.notes.map((n) => n.pitch));
  await expect(page.locator('#sc-nps-info')).toHaveText('P1 · 1도(C) 시작 · 8~13프렛');
  await expect(page.locator('#sc-nps-wide')).toHaveCount(0);
  await openSettings(page);
  await page.locator('#sc-show-legend').check();
  await closeSettings(page);
  await expect(page.locator('#pane-scale')).toContainText('3NPS 포지션 폼');

  // 전체: 폼·띠 없음, 정보 줄 없음
  await page.locator('#sc-nps button[data-nps="0"]').click();
  await expect(page.locator('#sc-nps button[data-nps="0"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sc-board .blk, #sc-board .press, #sc-board .ctx')).toHaveCount(0);
  await expect(page.locator('#sc-nps-info')).toHaveCount(0);

  // 가락단음계로 바꿔도 같은 3NPS 줄·선택 유지, CAGED 선택(scBlock)과 독립
  await page.locator('#sc-nps button[data-nps="5"]').click();
  await pickOption(page, 'sc-type', 'melMinor');
  await expect(page.locator('#sc-nps button[data-nps="5"]')).toHaveAttribute('aria-pressed', 'true');
  const mel5 = CT.scaleNps3(0, 'melMinor', 'g6', 5);
  expect(await pressedPitches(page)).toEqual(mel5.notes.map((n) => n.pitch));
});

test('NP-2 C P4: 12프렛 위 배치 정보', async ({ page }) => {
  await openScale(page);
  await pickOption(page, 'sc-type', 'harmMinor');
  await page.locator('#sc-nps button[data-nps="4"]').click();
  await expect(page.locator('#sc-nps-info')).toContainText('13~19');
  await expect(page.locator('#sc-nps-info')).toContainText('12프렛 위 배치');
  await expect(page.locator('#sc-nps-info')).toHaveText('P4 · 4도(F) 시작 · 13~19프렛 · 12프렛 위 배치');
  await expect(page.locator('#sc-board g.nd.press')).toHaveCount(18);
});

test('NP-2 B P1: 넓은 운지 안내는 문구만 (D2-②)', async ({ page }) => {
  await openScale(page);
  await pickOption(page, 'sc-root', '11');
  await pickOption(page, 'sc-type', 'harmMinor');
  await expect(page.locator('#sc-nps button[data-nps="1"]')).toHaveAttribute('aria-pressed', 'true');
  const wide = page.locator('#sc-nps-wide');
  await expect(wide).toBeVisible();
  await expect(wide).toHaveAttribute('role', 'note');
  await expect(wide).toContainText('넓은 운지 · 손 이동 필요');
  await expect(wide).toContainText('3번줄 7→11');
  // 칩·지판에는 넓음 표시를 더하지 않는다
  await expect(page.locator('#sc-nps [data-nps-wide], #sc-board [data-nps-wide]')).toHaveCount(0);
  await expect(page.locator('#sc-nps button[data-nps="1"]')).toHaveText('P1');
  await expect(page.locator('#sc-board g.nd.press')).toHaveCount(18);
  // 넓지 않은 포지션으로 옮기면 안내가 사라진다
  const narrow = [2, 3, 4, 5, 6, 7].find((p) => !CT.scaleNps3(11, 'harmMinor', 'g6', p).wide);
  await page.locator(`#sc-nps button[data-nps="${narrow}"]`).click();
  await expect(wide).toHaveCount(0);
});

test('NP-2 미지원 튜닝(b6)·다른 스케일·키보드', async ({ page }) => {
  await openScale(page);
  await pickOption(page, 'sc-type', 'harmMinor');
  await page.locator('#instrument-bass').click();
  await pickTuning(page, 'b6');
  await expect(page.locator('#sc-nps')).toHaveCount(0);
  await expect(page.locator('#sc-block')).toBeVisible();
  await expect(page.locator('#sc-block-msg')).toHaveText('화성·가락단음계의 3NPS 7포지션은 기타 6현에서 제공합니다. 지금은 전체 지판으로 표시합니다.');
  await expect(page.locator('#sc-block button').last()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sc-board .blk, #sc-board .press')).toHaveCount(0);
  await openSettings(page);
  await page.locator('#sc-show-legend').check();
  await closeSettings(page);
  await expect(page.locator('#pane-scale')).toContainText('CAGED 블럭 폼');

  // 기타 7현도 미지원
  await page.locator('#instrument-guitar').click();
  await pickTuning(page, 'g7');
  await expect(page.locator('#sc-nps')).toHaveCount(0);
  await expect(page.locator('#sc-block-msg')).toBeVisible();

  // 6현으로 돌아오면 3NPS P1
  await pickTuning(page, 'g6');
  await expect(page.locator('#sc-nps button[data-nps="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sc-board g.nd.press')).toHaveCount(18);

  // major: 기존 CAGED 그대로
  await pickOption(page, 'sc-type', 'major');
  await expect(page.locator('#sc-nps')).toHaveCount(0);
  await expect(page.locator('#sc-block button').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sc-board .blk')).toHaveCount(1);

  // 키보드: 선택 줄 자체가 숨겨진다
  await pickOption(page, 'sc-type', 'harmMinor');
  await page.locator('#instrument-keyboard').click();
  await expect(page.locator('#sc-nps')).toHaveCount(0);
  await expect(page.locator('#sc-block')).toBeHidden();
});

test('NP-2 재생: C P4는 최저 근음에서 시작해 다음 음으로 (D3-B)', async ({ page }) => {
  await page.clock.install();
  await openScale(page);
  await pickOption(page, 'sc-type', 'harmMinor');
  await page.locator('#sc-nps button[data-nps="4"]').click();
  await expect(page.locator('#sc-nps-info')).toContainText('P4');
  const form = CT.scaleNps3(0, 'harmMinor', 'g6', 4);
  const seq = CT.scaleNps3Seq(form.notes);
  expect(seq).toHaveLength(35);
  expect(seq[0].isLowestRoot).toBe(true);
  expect(seq[0]).not.toBe(form.notes[0]); // P4는 폼 중간의 최저 근음에서 시작한다
  const now = page.locator('#sc-board g.nd.now');
  await page.locator('#sc-play').click();
  await page.clock.runFor(400); // 90 BPM 8분음표 = 333ms
  await expect(now).toHaveCount(1);
  await expect(now).toHaveAttribute('data-p', String(seq[0].pitch));
  await expect(now).toHaveClass(/lowestRoot/);
  await page.clock.runFor(333);
  await expect(now).toHaveAttribute('data-p', String(seq[1].pitch));
  await page.locator('#sc-play').click();
  await expect(now).toHaveCount(0);
});
