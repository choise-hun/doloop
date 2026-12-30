// M3-1a: 설정 → 연습 일정의 만들기·수정·끄기·삭제, 권한 안내, 알림 탭 → HOME. 화면 계약 개발산출물/명세/화면계약_연습일정.md
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');
const { nativeApp, tapReminder, osState, savedReminder, REMINDER } = require('./support/native-reminders');

const EDITOR = '/settings.html?schedule=reminder&id=basic';
const group = page => page.locator('[data-setting-disclosure="practiceSchedule"]');
const ids = async page => (await osState(page)).pending.map(item => item.id).sort();
const count = async (page, method) => (await osState(page)).calls.filter(call => call.method === method).length;

test('RM-01 웹에서는 그룹·해시·하위 주소가 모두 없다', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto('/settings.html#practiceSchedule');
  await expect(page.locator('#account')).toBeVisible();
  await expect(group(page)).toHaveCount(0);
  await page.goto(EDITOR);
  await expect(page.locator('#account')).toBeVisible();
  await expect(page.locator('#reminderSave')).toHaveCount(0);
});

test('RM-02 비로그인으로 만들고, 목록 줄에 포커스와 저장 안내가 온다', async ({ page }) => {
  await nativeApp(page, { permission: 'prompt' });
  await page.goto('/settings.html');
  await group(page).locator('summary').click();
  await expect(group(page)).toContainText('알림을 누르면 홈이 열려요.');
  expect(await count(page, 'requestPermissions')).toBe(0);
  await page.locator('#reminderBasic').click();
  await expect(page).toHaveURL(/schedule=reminder&id=basic$/);
  await expect(page.locator('#reminderTitle')).toBeFocused();
  await expect(page.locator('#reminderTime')).toHaveValue('20:30');
  await expect(page.locator('[data-day][aria-pressed="true"]')).toHaveText(['월', '수', '금']);
  await expect(page.locator('#reminderAsk')).toBeVisible();
  await expect(page.locator('#reminderMore')).toHaveCount(0);
  await page.locator('#reminderSave').click();
  await expect(page).toHaveURL(/settings\.html#reminderBasic$/);
  await expect(page.locator('#reminderBasic')).toBeFocused();
  await expect(group(page)).toContainText('알림을 저장했어요');
  await expect(page.locator('#reminderSwitch')).toHaveAttribute('aria-checked', 'true');
  expect(await savedReminder(page)).toEqual(REMINDER);
  expect(await ids(page)).toEqual([31002, 31004, 31006]);
  expect(await count(page, 'requestPermissions')).toBe(1);
});

test('RM-03 수정하고 스위치로 끄고 켜며, 삭제는 확인한 뒤 한다', async ({ page }) => {
  await nativeApp(page, { reminder: REMINDER });
  await page.goto('/settings.html#practiceSchedule');
  await page.locator('#reminderBasic').click();
  await page.locator('#reminderTime').fill('07:05');
  await page.locator('[data-day="1"]').click();
  await page.locator('[data-day="2"]').click();
  await page.locator('#reminderSave').click();
  await expect(page.locator('#reminderBasic')).toContainText('07:05');
  await expect(page.locator('#reminderBasic')).toContainText('수 · 금 · 일');
  expect(await savedReminder(page)).toEqual({ ...REMINDER, hour: 7, minute: 5, weekdays: [1, 4, 6] });
  expect(await ids(page)).toEqual([31001, 31004, 31006]);

  const toggle = page.getByRole('switch', { name: '수 금 일 07:05 알림' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(await ids(page)).toEqual([]);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(await ids(page)).toEqual([31001, 31004, 31006]);

  await page.locator('#reminderBasic').click();
  await page.locator('#reminderMore').click();
  await page.getByRole('menuitem', { name: '삭제' }).click();
  await expect(page.locator('#reminderDelete')).toContainText('이 알림을 삭제할까요?');
  await page.keyboard.press('Escape');
  await expect(page.locator('#reminderDelete')).toHaveCount(0);
  await expect(page.locator('#reminderMore')).toBeFocused();
  expect(await savedReminder(page)).not.toBeNull();
  await page.locator('#reminderMore').click();
  await page.getByRole('menuitem', { name: '삭제' }).click();
  await page.locator('#reminderDeleteOk').click();
  await expect(page.locator('#reminderBasic')).toHaveText('기본 알림 만들기');
  await expect(page.locator('#reminderBasic')).toBeFocused();
  await expect(group(page)).toContainText('알림을 삭제했어요');
  expect(await savedReminder(page)).toBeNull();
  expect(await ids(page)).toEqual([]);
});

test('RM-04 입력 오류는 해당 자리에 보이고 포커스를 옮긴다', async ({ page }) => {
  await nativeApp(page);
  await page.goto(EDITOR);
  await page.locator('#reminderTime').fill('');
  await page.locator('#reminderSave').click();
  await expect(page.locator('#reminderTimeError')).toBeVisible();
  await expect(page.locator('#reminderTime')).toBeFocused();
  await page.locator('#reminderTime').fill('09:00');
  for (const day of [2, 4, 6]) await page.locator(`[data-day="${day}"]`).click();
  await page.locator('#reminderSave').click();
  await expect(page.locator('#reminderDaysError')).toBeVisible();
  await expect(page.locator('[data-day="2"]')).toBeFocused();
  expect(await savedReminder(page)).toBeNull();
});

test('RM-05 바꾼 값이 있을 때만 뒤로·취소에서 버릴지 묻는다', async ({ page }) => {
  await nativeApp(page, { reminder: REMINDER });
  const asked = [];
  let accept = false;
  page.on('dialog', dialog => { asked.push(dialog.message()); return accept ? dialog.accept() : dialog.dismiss(); });
  await page.goto('/settings.html#practiceSchedule');
  await page.locator('#reminderBasic').click();
  await page.locator('#reminderBack').click();
  await expect(page.locator('#reminderBasic')).toBeFocused();
  expect(asked).toEqual([]);

  await page.locator('#reminderBasic').click();
  await page.locator('[data-day="3"]').click();
  await page.goBack();
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.locator('[data-day="3"]')).toHaveAttribute('aria-pressed', 'true');
  accept = true;
  await page.locator('#reminderCancel').click();
  await expect(page.locator('#reminderBasic')).toBeFocused();
  expect(asked).toEqual(['저장하지 않은 변경을 버릴까요?', '저장하지 않은 변경을 버릴까요?']);
  expect(await savedReminder(page)).toEqual(REMINDER);
});

test('RM-06 앞 기록 없이 열면 뒤로는 연습 일정 그룹으로 간다', async ({ page }) => {
  await nativeApp(page);
  await page.goto(EDITOR);
  await page.locator('#reminderBack').click();
  await expect(page).toHaveURL(/settings\.html#practiceSchedule$/);
  await expect(group(page)).toHaveAttribute('open', '');
  for (const bad of ['schedule=reminder&id=new', 'schedule=calendar', 'schedule=reminder']) {
    await page.goto('/settings.html?' + bad);
    await expect(page.locator('#account')).toBeVisible();
    await expect(page.locator('#reminderSave')).toHaveCount(0);
  }
});

test('RM-07 권한을 거절해도 설정은 저장하고, 기기 설정을 연 뒤 돌아오면 안내가 사라진다', async ({ page }) => {
  await nativeApp(page, { permission: 'prompt', answer: 'denied' });
  await page.goto('/settings.html#practiceSchedule');
  await page.locator('#reminderBasic').click();
  await page.locator('#reminderSave').click();
  await expect(page.locator('#reminderStatus')).toContainText('알림이 꺼져 있어요.');
  expect(await savedReminder(page)).toEqual(REMINDER);
  expect(await count(page, 'schedule')).toBe(0);
  await page.locator('#reminderStatus').getByRole('button', { name: '기기 설정 열기' }).click();
  await expect.poll(() => count(page, 'openSettings')).toBe(1);
  await page.evaluate(() => {
    window.__os.permission = 'granted';
    window.__emitNative('App', 'appStateChange', { isActive: true });
  });
  await expect(page.locator('#reminderStatus')).toHaveCount(0);
  expect(await ids(page)).toEqual([31002, 31004, 31006]);
});

test('RM-08 채널 꺼짐·일부 예약·아직 묻지 않은 권한을 서로 구분한다', async ({ browser }) => {
  for (const [opts, text, action] of [
    [{ importance: 0 }, '연습 알림 채널이 꺼져 있어요.', '기기 설정 열기'],
    [{ drop: [31004] }, '3개 중 2개만 예약됐어요.', '다시 시도'],
    [{ permission: 'prompt' }, '알림 권한이 필요해요.', '알림 허용하기'],
  ]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await nativeApp(page, { reminder: REMINDER, ...opts });
      await page.goto('/settings.html#practiceSchedule');
      await expect(page.locator('#reminderStatus')).toContainText(text);
      await expect(page.locator('#reminderStatus button')).toHaveText([action]);
    } finally { await context.close(); }
  }
});

test('RM-09 예약하지 못하면 입력을 남기고 이전 설정과 예약을 지킨다', async ({ page }) => {
  await nativeApp(page, { reminder: REMINDER, drop: [31007] });
  await page.goto('/settings.html#practiceSchedule');
  await page.locator('#reminderBasic').click();
  await page.locator('#reminderTime').fill('06:00');
  await page.locator('[data-day="7"]').click();
  await page.locator('#reminderSave').click();
  await expect(page.locator('#reminderError')).toContainText('4개 중 3개만 예약돼');
  await expect(page.locator('#reminderTime')).toHaveValue('06:00');
  await expect(page.locator('#reminderSave')).toBeEnabled();
  expect(await savedReminder(page)).toEqual(REMINDER);
  expect((await osState(page)).pending.map(item => [item.id, item.schedule.on.hour])).toEqual([[31002, 20], [31004, 20], [31006, 20]]);
});

test('RM-10 저장 중에는 다시 누를 수 없고 처리 중을 보인다', async ({ page }) => {
  await nativeApp(page);
  await page.goto(EDITOR);
  await page.evaluate(() => { window.__holdNative = 'schedule'; });
  await page.locator('#reminderSave').click();
  await expect(page.locator('#reminderSave')).toBeDisabled();
  await expect(page.locator('#reminderSave')).toHaveText('저장 중…');
  await expect.poll(() => page.evaluate(() => typeof window.__releaseNative)).toBe('function');
  await page.evaluate(() => { window.__holdNative = null; window.__releaseNative(); });
  await expect(page.locator('#reminderBasic')).toBeFocused();
  expect(await count(page, 'schedule')).toBe(1);
});

test('RM-11 알림 탭은 HOME으로 1번 이동하고, 이미 HOME이면 기록을 늘리지 않는다', async ({ page }) => {
  await nativeApp(page, { reminder: REMINDER });
  await page.goto('/settings.html');
  await expect(page.locator('#account')).toBeVisible();
  const before = await page.evaluate(() => history.length);
  await tapReminder(page);
  await expect(page).toHaveURL(/:3000\/$/);
  await tapReminder(page);
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 100)));
  expect(await page.evaluate(() => history.length)).toBe(before + 1);
  await page.goBack();
  await expect(page).toHaveURL(/settings\.html/);
});

test('RM-12 미저장 편집·열린 창·녹음 중에는 탭해도 지금 화면에 남는다', async ({ page }) => {
  await nativeApp(page, { reminder: REMINDER });
  await page.goto('/settings.html#practiceSchedule');
  await page.locator('#reminderBasic').click();
  await page.locator('[data-day="3"]').click();
  const stay = async pattern => {
    await tapReminder(page);
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 100)));
    await expect(page).toHaveURL(pattern);
  };
  await stay(/schedule=reminder/);
  await page.locator('[data-day="3"]').click(); // 원래 값으로 → 잠금 해제
  await page.locator('#reminderMore').click();
  await page.getByRole('menuitem', { name: '삭제' }).click();
  await stay(/schedule=reminder/);
  await page.keyboard.press('Escape');

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => new Promise(() => {}) } });
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await page.locator('#seekRow').waitFor();
  await page.locator('#recBtn').click();
  await expect.poll(() => page.evaluate(() => window.__redoSwipeState?.blocked)).toBe(true);
  await stay(/practice\.html/);
});
