// M03-1: 이미 연습 화면일 때 딥링크 이벤트가 구간·배속을 갱신하고, 영상은 같은 영상으로 유지한다.
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');

test('DL-1: 연습 화면에서 ulp:deeplink를 받으면 주소의 배속·구간으로 갱신한다', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await page.locator('#seekRow').waitFor();
  const half = page.locator('#rates');
  await expect(half).toHaveAttribute('data-value', '1');
  await page.evaluate(() => {
    history.pushState({}, '', '/practice.html?v=jNQXAC9IVRw&a=12&b=22&r=0.5');
    window.dispatchEvent(new Event('ulp:deeplink'));
  });
  await expect(half).toHaveAttribute('data-value', '0.5');
  expect(new URL(page.url()).searchParams.get('v')).toBe('jNQXAC9IVRw');
});

test('DL-2: 연습 화면이 아닐 때 ulp:deeplink는 아무 일도 하지 않는다', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await page.locator('#seekRow').waitFor();
  const half = page.locator('#rates');
  await page.evaluate(() => {
    history.pushState({}, '', '/practice.html?v=jNQXAC9IVRw&r=0.5');
    history.replaceState({}, '', '/settings.html');
    window.dispatchEvent(new Event('ulp:deeplink'));
  });
  await expect(half).toHaveAttribute('data-value', '1');
});
