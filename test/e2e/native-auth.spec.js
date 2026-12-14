'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, DEFAULT_ME } = require('./support/mock-app');
const fs = require('node:fs');

async function nativeApp(page) {
  await mockApp(page, STATES.guest);
  await page.addInitScript(() => {
    window.CapacitorCustomPlatform = { name: 'ios' };
    const listeners = new Map();
    let nextListenerId = 0;
    window.__emitNativeEvent = (plugin, eventName, event) => {
      for (const listener of listeners.values()) {
        if (listener.plugin === plugin && listener.eventName === eventName) listener.callback(event);
      }
    };
    window.__nativeCalls = [];
    window.Capacitor = {
      PluginHeaders: ['App', 'Browser'].map(name => ({ name, methods: [
        { name: 'addListener', rtype: 'callback' },
        ...['removeListener','getLaunchUrl','open','close'].map(name => ({ name, rtype:'promise' })),
      ] })),
      nativeCallback(plugin, method, options, callback) {
        const callbackId = String(++nextListenerId);
        listeners.set(callbackId, { plugin, eventName: options.eventName, callback });
        return callbackId;
      },
      nativePromise: async (plugin, method, options) => {
        window.__nativeCalls.push({ plugin, method, options });
        if (method === 'removeListener') listeners.delete(options.callbackId);
        return {};
      },
    };
  });
  await page.route('**/supabase.js', route => route.fulfill({ contentType:'application/javascript', body: `
    window.supabase = {createClient() {
      let session=null, changed=()=>{};
      return {auth:{
        getSession:async()=>({data:{session}}),
        onAuthStateChange(cb){changed=cb;return{}},
        signInWithOAuth:async()=>({data:{provider:'google',url:'https://vefrfhafmiiivpgjhqiu.supabase.co/auth/v1/authorize?provider=google',flowId:'e2e-flow'}}),
        signInWithPassword:async()=>{window.__nativeEmailSignIn=true;throw new Error('Native email sign-in during OAuth');},
        resetPasswordForEmail:async()=>{await window.__recordNativeReset?.();throw new Error('Reset request must use the external browser');},
        exchangeCodeForSession:async(code,options)=>{
          window.__exchanged={code,options};
          session={access_token:'fake-jwt-token',user:{id:${JSON.stringify(DEFAULT_ME.id)},email:'test@example.com'}};
          changed('SIGNED_IN',session);return {data:{session,user:session.user}};
        },
        signOut:async()=>{session=null;changed('SIGNED_OUT',null);return{}},
      }};
    }};` }));
}

for (const width of [390, 768, 1150, 1280]) {
  test(`M1A3 UI ${width}px native login pending, callback and cancellation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await nativeApp(page);
    await page.goto('/settings.html#account');
    const status = page.locator('main #nativeAuthStatus');
    await expect(status).toHaveCount(1);
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(status).toBeHidden();
    await page.locator('#btnLogin').click();
    await expect(status).toContainText('인증을 완료');
    await expect(page.locator('#btnLogin')).toBeDisabled();
    await expect.poll(() => page.evaluate(() => window.__nativeCalls.some(x=>x.method==='open'))).toBe(true);
    const main=await page.locator('main').boundingBox(),box=await status.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(main.x);expect(box.x+box.width).toBeLessThanOrEqual(main.x+main.width+1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(process.env.LAYOUT_SHOTS){fs.mkdirSync('test-results/m1a3',{recursive:true});await page.screenshot({path:`test-results/m1a3/pending-${width}.png`,fullPage:true});}
    await page.evaluate(() => window.__emitNativeEvent('Browser', 'browserFinished', {}));
    await expect(status).toContainText('취소');
    await expect(page.locator('#btnLogin')).toBeEnabled();
    await page.locator('#btnLogin').click();
    await expect(page.locator('#btnLogin')).toBeDisabled();
    await expect.poll(() => page.evaluate(() => window.__nativeCalls.filter(call =>
      call.plugin === 'Browser' && call.method === 'open').length)).toBe(2);
    await page.evaluate(() => window.__emitNativeEvent('App', 'appUrlOpen', { url: 'ulevelp://auth/callback?code=e2e-code' }));
    await expect(page.locator('#navAuth')).toHaveAttribute('data-auth-state','signed-in');
    await expect(status).toBeHidden();
    expect(await page.evaluate(()=>window.__exchanged.options.flowId)).toBe('e2e-flow');
  });
}

test('M1A3 native navigation login cancellation stays on the current page and announces retry',async({page})=>{
 await nativeApp(page);await page.goto('/');
 await page.locator('#navAuth').click();
 const dialog = page.getByRole('dialog');
 const signUp = dialog.getByRole('button', { name: '계정이 없으신가요? 회원가입', exact: true });
 await dialog.getByLabel('이메일', { exact: true }).fill('guest@example.com');
 await dialog.getByLabel('비밀번호', { exact: true }).fill('testing123');
 await dialog.locator('#authDialogGoogleBtn').click();
 await expect(page.locator('#nativeAuthStatus')).toBeVisible();
 await expect(dialog.getByRole('button', { name: '로그인', exact: true })).toBeDisabled();
 await expect(dialog.getByLabel('이메일', { exact: true })).toBeDisabled();
 await expect(signUp).toBeDisabled();
 await expect(dialog.locator('#authDialogGoogleBtn')).toBeDisabled();
 expect(await page.evaluate(() => window.__nativeEmailSignIn)).toBeUndefined();
 await page.evaluate(() => window.__emitNativeEvent('Browser', 'browserFinished', {}));
 await expect(page.locator('#nativeAuthStatus')).toContainText('취소');
 await expect(dialog.getByRole('button', { name: '로그인', exact: true })).toBeEnabled();
 await expect(signUp).toBeEnabled();
 expect(new URL(page.url()).pathname).toBe('/');
 await expect(page.locator('#navAuth')).toHaveAttribute('data-auth-state','signed-out');
});

test('AU2-E3 native password reset hands off to HTTPS without sending the email from the WebView', async ({ page }) => {
  await nativeApp(page);
  let nativeResetCalls = 0;
  await page.exposeFunction('__recordNativeReset', () => { nativeResetCalls += 1; });
  const target = /\/settings\.html\?auth_mode=reset_request(?:#account)?$/;
  await page.route(target, route =>
    route.fulfill({ contentType: 'text/html', body: '<title>External reset browser</title>' }));
  await page.goto('/settings.html#account');
  await page.getByLabel('이메일', { exact: true }).fill('private@example.com');
  const request = page.waitForRequest(target);
  await page.getByRole('button', { name: '비밀번호를 잊으셨나요?' }).click();
  const url = new URL((await request).url());
  expect(url.protocol).toBe('https:');
  expect(url.search).toBe('?auth_mode=reset_request');
  await expect(page).toHaveTitle('External reset browser');
  expect(new URL(page.url()).hash).toBe('#account');
  expect(nativeResetCalls).toBe(0);
});
