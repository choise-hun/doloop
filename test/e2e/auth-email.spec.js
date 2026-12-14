'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, DEFAULT_ME } = require('./support/mock-app');

function authCalls(page) {
  return page.evaluate(() => window.__emailAuthCalls);
}

async function fillNewPassword(panel, password = 'Guitar2026!!') {
  await panel.getByLabel('새 비밀번호', { exact: true }).fill(password);
  await panel.getByLabel('새 비밀번호 확인', { exact: true }).fill(password);
}

test('AU2-E1 navigation opens the shared auth dialog and Escape restores focus', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/');
  const trigger = page.locator('#navAuth');
  await trigger.click();
  const panel = page.getByRole('dialog', { name: '로그인' });
  await expect(panel).toBeVisible();
  const submitBtn = panel.getByRole('button', { name: '로그인', exact: true });
  const googleBtn = panel.getByRole('button', { name: 'Google로 계속하기' });
  const switchBtn = panel.getByRole('button', { name: '계정이 없으신가요? 회원가입' });
  const boxes = await Promise.all([submitBtn.boundingBox(), googleBtn.boundingBox(), switchBtn.boundingBox()]);
  expect(boxes[0].x).toBe(boxes[1].x);
  expect(boxes[0].width).toBe(boxes[1].width);
  expect(boxes[1].width).toBe(boxes[2].width);
  expect(boxes[0].y).toBeLessThan(boxes[1].y);
  expect(boxes[1].y).toBeLessThan(boxes[2].y);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
});

for (const width of [390, 1280]) {
  test(`AU2-E1 signup strength, validation and confirmation at ${width}px`, async ({ page }, testInfo) => {
    await mockApp(page, { ...STATES.guest, emailAuth: {} });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/settings.html#account');
    await page.getByRole('button', { name: '계정이 없으신가요? 회원가입' }).click();
    const panel = page.locator('[data-auth-panel="signup"]');
    const password = panel.getByLabel('비밀번호', { exact: true });
    await expect(panel.getByText('입력 대기')).toBeVisible();
    await panel.getByLabel('이메일', { exact: true }).fill(' New@Example.com ');
    await password.fill('abcdefgh');
    await expect(panel.getByText('위험', { exact: true })).toBeVisible();
    await panel.getByRole('button', { name: '가입하기' }).click();
    await expect(panel.getByRole('alert')).toContainText('영문과 숫자');
    expect(await authCalls(page)).toEqual([]);
    await password.fill('abcde123');
    await expect(panel.getByText('적절', { exact: true })).toBeVisible();
    await password.fill('Guitar2026!!');
    await expect(panel.getByText('안전', { exact: true })).toBeVisible();
    await expect(panel.getByText('사용 가능한 기호:')).toBeVisible();
    await panel.getByLabel('비밀번호 확인', { exact: true }).fill('Guitar2026!!');
    expect(await password.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    expect((await password.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390) {
      const path = testInfo.outputPath('auth-signup-390.png');
      await panel.screenshot({ path });
      await testInfo.attach('auth-signup-390', { path, contentType: 'image/png' });
    }
    await panel.getByRole('button', { name: '가입하기' }).click();
    await expect(page.getByText('new@example.com 주소로 확인 메일을 보냈습니다.')).toBeVisible();
    await expect(page.getByRole('button', { name: /60초 후 가능/ })).toBeDisabled();
    expect(await authCalls(page)).toEqual([{
      method: 'signUp',
      input: { email: 'new@example.com', password: 'Guitar2026!!',
        options: { emailRedirectTo: new URL('/settings.html#account', page.url()).href } },
    }]);
  });
}

test('AU2-E1 unconfirmed sign-in can resend once per minute and sign in', async ({ page }) => {
  await mockApp(page, { ...STATES.guest, emailAuth: { unconfirmed: true } });
  await page.clock.install();
  await page.goto('/');
  await page.locator('#navAuth').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('이메일', { exact: true }).fill('person@example.com');
  await dialog.getByLabel('비밀번호', { exact: true }).fill('Guitar2026!!');
  const signIn = dialog.getByRole('button', { name: '로그인', exact: true });
  await signIn.click();
  await expect(dialog.getByRole('alert')).toContainText('인증이 완료되지 않았습니다');
  await dialog.getByRole('button', { name: '인증 메일 다시 보내기', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('인증 메일을 다시 보냈습니다');
  const cooldown = dialog.getByRole('button', { name: /인증 메일 다시 보내기/ });
  await expect(cooldown).toBeDisabled();
  await page.clock.fastForward(58_000);
  await expect(cooldown).toBeDisabled();
  await page.clock.fastForward(2_000);
  await expect(cooldown).toBeEnabled();
  expect((await authCalls(page)).filter(call => call.method === 'resend')).toHaveLength(1);
  await signIn.click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#navAuth')).toHaveAttribute('data-auth-state', 'signed-in');
});

test('AU2-E1 browser reset request only confirms after sending and recovery clears its mode', async ({ page }) => {
  await mockApp(page, { ...STATES.guest, emailAuth: {} });
  const requestUrl = '/settings.html?auth_mode=reset_request#account';
  await page.goto(requestUrl);
  const forgot = page.locator('[data-auth-panel="forgot"]');
  await expect(forgot.getByText('같은 브라우저', { exact: false })).toBeVisible();
  await expect(forgot.getByText('재설정 링크를 보냈습니다', { exact: false })).toBeHidden();
  await forgot.getByLabel('이메일', { exact: true }).fill('person@example.com');
  await forgot.getByRole('button', { name: '재설정 메일 보내기' }).click();
  await expect(forgot.getByRole('status')).toContainText('재설정 링크를 보냈습니다');
  const [request] = await authCalls(page);
  expect(request).toEqual({
    method: 'resetPasswordForEmail', input: {
      email: 'person@example.com', redirectTo: new URL('/settings.html?auth_mode=recovery#account', page.url()).href,
    },
  });
  await page.goto(request.input.redirectTo);
  await page.evaluate(session => window.__supabaseAuthListener('PASSWORD_RECOVERY', session), {
    access_token: 'fake-jwt-token',
    user: { id: DEFAULT_ME.id, email: 'person@example.com', identities: [{ provider: 'email' }] },
  });
  const recovery = page.locator('[data-auth-panel="recovery"]');
  await expect(recovery.getByText('복구 링크 확인이 완료되었습니다.', { exact: false })).toBeVisible();
  await fillNewPassword(recovery);
  await recovery.getByRole('button', { name: '비밀번호 변경' }).click();
  await expect(page.getByText('비밀번호가 변경되었습니다.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/settings\.html#account$/);
  await expect(recovery).toBeHidden();
  expect(await authCalls(page)).toEqual([{ method: 'updateUser', input: { password: 'Guitar2026!!' } }]);
});

test('AU2-E2 duplicate signup verifies the Google account before enabling password registration', async ({ page }) => {
  await mockApp(page, { ...STATES.guest, emailAuth: { duplicateEmail: 'existing@example.com' } });
  await page.goto('/settings.html#account');
  await page.getByRole('button', { name: '계정이 없으신가요? 회원가입' }).click();
  await page.getByLabel('이메일', { exact: true }).fill('existing@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill('Guitar2026!!');
  await page.getByLabel('비밀번호 확인', { exact: true }).fill('Guitar2026!!');
  await page.getByRole('button', { name: '가입하기' }).click();
  await expect(page.getByRole('heading', { name: '이미 가입된 이메일입니다.' })).toBeVisible();
  await page.getByRole('button', { name: '이메일 로그인 등록으로 이동 →' }).click();
  const link = page.locator('[data-auth-panel="link_password"]');
  const email = link.getByLabel('연동할 이메일');
  await expect(email).toHaveValue('existing@example.com');
  await expect(email).not.toBeEditable();
  await expect(link.getByLabel('새 비밀번호', { exact: true })).toHaveCount(0);
  await link.getByRole('button', { name: 'Google로 본인 확인 후 비밀번호 설정' }).click();
  await expect(page).toHaveURL(/auth_mode=link_password#account$/);
  await expect(email).toHaveValue('existing@example.com');
  await fillNewPassword(link);
  await link.getByRole('button', { name: '비밀번호 설정하고 연동 완료' }).click();
  await expect(page.getByText('이메일 로그인이 등록되어 Google 계정과 연동되었습니다.')).toBeVisible();
  await expect(page.locator('#authMethodsPanel').getByText('연동됨')).toHaveCount(2);
  await expect(page).toHaveURL(/settings\.html#account$/);
});

test('AU2-E2 signed-in email account confirms Google linking and can change its password', async ({ page }) => {
  await mockApp(page, { ...STATES.user, emailAuth: {},
    sessionUser: { id: DEFAULT_ME.id, email: DEFAULT_ME.email, identities: [{ provider: 'email' }] },
  });
  await page.goto('/settings.html#authMethodsPanel');
  const methods = page.locator('#authMethodsPanel');
  await expect(methods).toBeFocused();
  await expect(methods.getByText('연동됨')).toHaveCount(1);
  await methods.getByRole('button', { name: 'Google 연동', exact: true }).click();
  await expect(methods.getByText(/a@example\.com 이메일 계정에/)).toBeVisible();
  expect(await authCalls(page)).toEqual([]);
  await methods.getByRole('button', { name: 'Google 연동하기' }).click();
  await expect(methods.getByText('연동됨')).toHaveCount(2);
  const [link] = await authCalls(page);
  expect(link).toEqual({ method: 'linkIdentity', input: {
    provider: 'google', options: { redirectTo: new URL('/settings.html#account', page.url()).href },
  } });
  await methods.getByRole('button', { name: '비밀번호 변경' }).click();
  const change = methods.locator('[data-auth-panel="recovery"]');
  await expect(change.getByText('복구 링크 확인이 완료되었습니다.', { exact: false })).toBeHidden();
  await fillNewPassword(change);
  await change.getByRole('button', { name: '비밀번호 변경' }).click();
  await expect(methods.getByRole('status')).toHaveText('비밀번호가 변경되었습니다.');
});

test('AU2-E3 embedded account offers only the new-window entry', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.setContent('<iframe src="http://127.0.0.1:3000/settings.html#account"></iframe>');
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('#btnLoginBlank')).toBeVisible();
  await expect(frame.locator('#btnLoginBlank')).toHaveAttribute('target', '_blank');
  await expect(frame.locator('[data-auth-panel], #btnLogin')).toHaveCount(0);
});

test('AU2-L1 Japanese signup keeps mobile controls readable in dark theme', async ({ page }) => {
  await mockApp(page, { ...STATES.guest, local: { 'ulp:lang': 'ja' } });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/settings.html#account');
  await page.getByRole('button', { name: 'アカウントをお持ちでないですか？ アカウント作成' }).click();
  const panel = page.locator('[data-auth-panel="signup"]');
  await expect(panel.getByRole('heading', { name: 'アカウントをつくる' })).toBeVisible();
  await expect(panel.getByText('使える記号:')).toBeVisible();
  const form = await panel.locator('form').boundingBox();
  const submit = await panel.getByRole('button', { name: 'アカウントをつくる' }).boundingBox();
  expect(submit.x).toBe(form.x);
  expect(submit.width).toBe(form.width);
  expect(submit.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
