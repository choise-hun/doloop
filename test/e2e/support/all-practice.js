// PRACTICE ALL 8탭(DP-1b) 조작 도우미. 선택칸은 화면이 아니라 톱니 설정의 `지금 탭`에 있다
'use strict';
const { expect } = require('@playwright/test');
const { pickOption } = require('./app-select');

const dialog = (page) => page.locator('#chords-settings-dialog');

async function openSettings(page) {
  await page.getByRole('button', { name: '연습실 설정' }).click();
  await expect(dialog(page)).toBeVisible();
}

async function closeSettings(page) {
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
}

async function withSettings(page, work) {
  await openSettings(page);
  await work();
  await closeSettings(page);
}

/** 설정을 열어 선택칸 하나를 바꾸고 닫는다 */
const pickSetting = (page, id, value) => withSettings(page, () => pickOption(page, id, value));

/** ▶ 버튼의 상태는 이름(재생/정지)이 아니라 data-playing으로 본다 */
async function expectPlaying(page, id, playing) {
  if (playing) await expect(page.locator(`#${id}`)).toHaveAttribute('data-playing', 'true');
  else await expect(page.locator(`#${id}`)).not.toHaveAttribute('data-playing', 'true');
}

module.exports = { openSettings, closeSettings, withSettings, pickSetting, expectPlaying };
