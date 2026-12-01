'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const defer = () => {
  let resolve, reject;
  const promise = new Promise((r, j) => {
    resolve = r;
    reject = j;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((r) => setImmediate(r));
const plain = (v) => JSON.parse(JSON.stringify(v));

function loadAuthErrors() {
  const ctx = { exports: {}, URL };
  const code = ts.transpileModule(
    fs.readFileSync('frontend/src/lib/authErrors.mts', 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  vm.runInNewContext(code, ctx);
  return ctx.exports;
}

async function setupAuth({
  native = false,
  nativeBlocking = false,
  initialSession = null,
  locationHref = 'https://app.example.com/settings.html#account',
  apiBaseUrl = 'https://api.example.com',
  sdkOverrides = {},
} = {}) {
  let session = initialSession;
  let onAuthChangeCb = () => {};
  const calls = [];
  const requests = [];
  const events = [];
  const replacedUrls = [];
  const navigatedUrls = [];
  const cache = new Map();
  const parsedLoc = new URL(locationHref);

  const authErrors = loadAuthErrors();

  const sdkAuth = {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange: (fn) => {
      onAuthChangeCb = fn;
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
    signInWithOAuth: async (params) => {
      calls.push(['signInWithOAuth', params]);
      return { data: { provider: 'google', url: 'https://auth.test/oauth', flowId: null }, error: null };
    },
    linkIdentity: async (params) => {
      calls.push(['linkIdentity', params]);
      return { data: { provider: 'google', url: 'https://auth.test/link' }, error: null };
    },
    signUp: async (params) => {
      calls.push(['signUp', params]);
      return {
        data: {
          user: { id: 'U1', email: params.email, identities: [{ id: 'id-1', provider: 'email' }] },
          session: null,
        },
        error: null,
      };
    },
    signInWithPassword: async (params) => {
      calls.push(['signInWithPassword', params]);
      session = {
        access_token: 'tok-email',
        user: { id: 'U1', email: params.email, identities: [{ id: 'id-1', provider: 'email' }] },
      };
      return { data: { user: session.user, session }, error: null };
    },
    resetPasswordForEmail: async (email, options) => {
      calls.push(['resetPasswordForEmail', email, options]);
      return { data: {}, error: null };
    },
    resend: async (params) => {
      calls.push(['resend', params]);
      return { data: {}, error: null };
    },
    updateUser: async (params) => {
      calls.push(['updateUser', params]);
      const updatedUser = {
        id: session?.user?.id || 'U1',
        email: session?.user?.email || 'u1@example.com',
        identities: [
          { id: 'id-g', provider: 'google' },
          { id: 'id-e', provider: 'email' },
        ],
      };
      if (session) {
        session = { ...session, user: updatedUser };
      }
      return { data: { user: updatedUser }, error: null };
    },
    exchangeCodeForSession: async () => ({ data: { session: null, user: null }, error: null }),
    signOut: async () => {
      calls.push(['signOut']);
      session = null;
      cache.delete('ulp:auth');
      onAuthChangeCb('SIGNED_OUT', null);
      return { error: null };
    },
    ...sdkOverrides,
  };

  const nativeAuthStub = {
    ready: Promise.resolve(),
    getState: () => ({ status: nativeBlocking ? 'waiting' : 'idle' }),
    blocksSession: () => nativeBlocking,
    signIn: async () => {},
    cancel: async () => { await sdkAuth.signOut({ scope: 'local' }); },
  };

  const ctx = {
    URL,
    URLSearchParams,
    Headers,
    queueMicrotask,
    exports: {},
    location: {
      href: parsedLoc.href,
      origin: parsedLoc.origin,
      pathname: parsedLoc.pathname,
      search: parsedLoc.search,
      hash: parsedLoc.hash,
      assign: (url) => navigatedUrls.push(url),
    },
    history: {
      replaceState: (_state, _title, nextUrl) => {
        replacedUrls.push(nextUrl);
      },
    },
    localStorage: {
      getItem: (k) => cache.get(k) ?? null,
      setItem: (k, v) => cache.set(k, v),
      removeItem: (k) => cache.delete(k),
    },
    window: {
      ULEVELP_CONFIG: {
        supabaseUrl: 'https://test.supabase.co',
        supabaseAnonKey: 'anon-key',
        apiBaseUrl,
      },
      supabase: {
        createClient: () => ({ auth: sdkAuth }),
      },
    },
    fetch: async (url, opts) => {
      requests.push({ url, opts });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: session?.user?.id || 'U1',
          email: session?.user?.email || 'u1@example.com',
          displayName: 'U1',
          locale: 'ko',
          keys: { notion: null },
        }),
      };
    },
    require: (name) => {
      if (name === 'react') return {};
      if (name === '@capacitor/core') return { Capacitor: { isNativePlatform: () => native } };
      if (name === './nativeAuth') return { createNativeAuth: () => nativeAuthStub };
      if (name === './apiUrl') return { resolveApiUrl: (p) => p };
      if (name === './authErrors.mts') return authErrors;
      if (name === './i18n.mts') return { syncLangFromProfile: () => {}, t: (k) => k, getLang: () => 'ko' };
      throw new Error(`Unexpected require: ${name}`);
    },
  };

  const code = ts.transpileModule(
    fs.readFileSync('frontend/src/lib/auth.ts', 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  vm.runInNewContext(code, ctx);
  const auth = ctx.exports.auth;
  auth.onChange((s) => events.push(s));
  await tick();
  await tick();

  return {
    auth,
    calls,
    requests,
    events,
    cache,
    replacedUrls,
    navigatedUrls,
    sdkAuth,
    emitAuthChange: (ev, nextSession) => {
      session = nextSession;
      onAuthChangeCb(ev, nextSession);
    },
    setSession: (nextSession) => {
      session = nextSession;
    },
  };
}

test('AU1-U1: email/password validation, strength 3 levels, allowed symbols, confirm check', () => {
  const {
    ALLOWED_PASSWORD_SYMBOLS,
    normalizeEmail,
    validateEmail,
    validatePassword,
    evaluatePasswordStrength,
    validatePasswordConfirm,
  } = loadAuthErrors();

  assert.equal(normalizeEmail('  User@Example.COM '), 'user@example.com');
  assert.equal(validateEmail(''), 'EMAIL_REQUIRED');
  assert.equal(validateEmail('   '), 'EMAIL_REQUIRED');
  assert.equal(validateEmail('no-at-sign.com'), 'EMAIL_INVALID');
  assert.equal(validateEmail('a b@example.com'), 'EMAIL_INVALID');
  assert.equal(validateEmail('user@localhost'), 'EMAIL_INVALID');
  assert.equal(validateEmail('user@.example.com'), 'EMAIL_INVALID');
  assert.equal(validateEmail('user@example..com'), 'EMAIL_INVALID');
  assert.equal(validateEmail(`${'a'.repeat(245)}@example.com`), 'EMAIL_INVALID');
  assert.equal(validateEmail('user+tag@sub.example.com'), null);

  // signin mode
  assert.equal(validatePassword('', 'signin'), 'PASSWORD_REQUIRED');
  assert.equal(validatePassword('a', 'signin'), null);

  // signup mode boundaries
  assert.equal(validatePassword('abc1234', 'signup'), 'PASSWORD_TOO_SHORT');
  assert.equal(validatePassword(`${'a'.repeat(72)}1`, 'signup'), 'PASSWORD_TOO_LONG');
  assert.equal(validatePassword('abcdefgh', 'signup'), 'PASSWORD_NEED_ALNUM');
  assert.equal(validatePassword('12345678', 'signup'), 'PASSWORD_NEED_ALNUM');
  assert.equal(validatePassword('abcdefg1', 'signup'), null);
  assert.equal(validatePassword(`${'a'.repeat(71)}1`, 'signup'), null);

  // strength 3 levels
  assert.deepEqual(plain(evaluatePasswordStrength('')), {
    level: 'empty',
    hasLength: false,
    hasLetterAndNumber: false,
    hasSymbol: false,
    hasMixedCase: false,
  });
  assert.equal(evaluatePasswordStrength('abc1234').level, 'weak');
  assert.equal(evaluatePasswordStrength('abcdefgh').level, 'weak');
  assert.equal(evaluatePasswordStrength('12345678').level, 'weak');
  assert.equal(evaluatePasswordStrength(`${'a'.repeat(72)}1`).level, 'weak');

  const fair = evaluatePasswordStrength('abcdef12');
  assert.equal(fair.level, 'fair');
  assert.equal(fair.hasLength, true);
  assert.equal(fair.hasLetterAndNumber, true);
  assert.equal(fair.hasSymbol, false);

  // 9 chars with symbol is still fair (strong requires >=10 + symbol or >=12 + mixed case)
  assert.equal(evaluatePasswordStrength('abcdef12!').level, 'fair');
  assert.equal(evaluatePasswordStrength('abcdef123!').level, 'strong');
  assert.equal(evaluatePasswordStrength('Abcdef12345').level, 'fair');
  assert.equal(evaluatePasswordStrength('Abcdef123456').level, 'strong');

  // Every advertised allowed symbol must satisfy hasSymbol
  const symbols = ALLOWED_PASSWORD_SYMBOLS.split(' ').filter(Boolean);
  assert.ok(symbols.length >= 20);
  for (const sym of symbols) {
    const res = evaluatePasswordStrength(`abcdef123${sym}`);
    assert.equal(res.hasSymbol, true, `symbol ${sym} must be recognized`);
    assert.equal(res.level, 'strong', `10-char alnum + ${sym} must be strong`);
  }

  // confirm
  assert.equal(validatePasswordConfirm('abcdef12', 'abcdef13'), 'PASSWORD_MISMATCH');
  assert.equal(validatePasswordConfirm('abcdef12', 'abcdef12'), null);
});

test('AU1-U2: mapSupabaseAuthError all 11 branches and getLinkedProviders', () => {
  const { mapSupabaseAuthError, getLinkedProviders } = loadAuthErrors();

  assert.deepEqual(plain(mapSupabaseAuthError({ code: 'email_not_confirmed' })), {
    code: 'EMAIL_NOT_CONFIRMED',
    i18nKey: 'auth.errEmailNotConfirmed',
    canResend: true,
    suggestLink: false,
  });
  assert.equal(mapSupabaseAuthError({ message: 'Email not confirmed' }).canResend, true);

  for (const code of ['user_already_exists', 'email_exists', 'identity_already_exists']) {
    assert.deepEqual(plain(mapSupabaseAuthError({ code })), {
      code: 'EMAIL_ALREADY_REGISTERED',
      i18nKey: 'auth.errAlreadyRegistered',
      canResend: false,
      suggestLink: true,
    });
  }

  assert.equal(mapSupabaseAuthError({ code: 'invalid_credentials' }).code, 'INVALID_CREDENTIALS');
  assert.equal(mapSupabaseAuthError({ message: 'Invalid login credentials' }).i18nKey, 'auth.errInvalidCredentials');

  assert.equal(mapSupabaseAuthError({ code: 'over_email_send_rate_limit' }).code, 'RATE_LIMITED');
  assert.equal(mapSupabaseAuthError({ code: 'over_request_rate_limit' }).code, 'RATE_LIMITED');
  assert.equal(mapSupabaseAuthError({ status: 429 }).code, 'RATE_LIMITED');
  assert.equal(mapSupabaseAuthError({ message: 'Rate limit exceeded' }).code, 'RATE_LIMITED');

  assert.equal(mapSupabaseAuthError({ code: 'weak_password' }).code, 'WEAK_PASSWORD');
  assert.equal(mapSupabaseAuthError({ message: 'Password should be at least 8 characters' }).code, 'WEAK_PASSWORD');

  assert.equal(mapSupabaseAuthError({ code: 'same_password' }).code, 'SAME_PASSWORD');
  assert.equal(mapSupabaseAuthError({ message: 'New password should be different from the old password.' }).code, 'SAME_PASSWORD');

  assert.equal(mapSupabaseAuthError({ code: 'email_address_invalid' }).code, 'INVALID_EMAIL');
  assert.equal(mapSupabaseAuthError({ code: 'validation_failed' }).code, 'INVALID_EMAIL');

  assert.equal(mapSupabaseAuthError({ code: 'signup_disabled' }).code, 'EMAIL_AUTH_DISABLED');
  assert.equal(mapSupabaseAuthError({ code: 'email_provider_disabled' }).code, 'EMAIL_AUTH_DISABLED');

  assert.equal(mapSupabaseAuthError({ code: 'otp_expired' }).code, 'LINK_EXPIRED');
  assert.equal(mapSupabaseAuthError({ code: 'flow_state_expired' }).code, 'LINK_EXPIRED');
  assert.equal(mapSupabaseAuthError({ code: 'flow_state_not_found' }).code, 'LINK_EXPIRED');

  assert.equal(mapSupabaseAuthError({ code: 'manual_linking_disabled' }).code, 'LINKING_DISABLED');

  assert.deepEqual(plain(mapSupabaseAuthError(null)), {
    code: 'UNKNOWN',
    i18nKey: 'auth.errGeneric',
    canResend: false,
    suggestLink: false,
  });
  assert.equal(mapSupabaseAuthError({ message: 'Network failed' }).code, 'UNKNOWN');

  assert.deepEqual(plain(getLinkedProviders(null)), { email: false, google: false });
  assert.deepEqual(plain(getLinkedProviders({ id: 'u1', identities: [] })), { email: false, google: false });
  assert.deepEqual(plain(getLinkedProviders({ id: 'u1', identities: [{ provider: 'email' }] })), { email: true, google: false });
  assert.deepEqual(plain(getLinkedProviders({ id: 'u1', identities: [{ provider: 'google' }] })), { email: false, google: true });
  assert.deepEqual(
    plain(getLinkedProviders({ id: 'u1', identities: [{ provider: 'google' }, { provider: 'email' }] })),
    { email: true, google: true }
  );
});

test('AU1-U3: resolveEmailRedirectUrl never leaks capacitor://localhost and returns https web URLs', () => {
  const { resolveEmailRedirectUrl, DEFAULT_WEB_ORIGIN } = loadAuthErrors();

  assert.equal(
    resolveEmailRedirectUrl('signup', { isNative: false, locationOrigin: 'http://localhost:3000' }),
    'http://localhost:3000/settings.html#account'
  );
  assert.equal(
    resolveEmailRedirectUrl('recovery', { isNative: false, locationOrigin: 'https://redo.example.com' }),
    'https://redo.example.com/settings.html?auth_mode=recovery#account'
  );
  assert.equal(
    resolveEmailRedirectUrl('link_password', { isNative: false, locationOrigin: 'https://redo.example.com' }),
    'https://redo.example.com/settings.html?auth_mode=link_password#account'
  );
  assert.equal(
    resolveEmailRedirectUrl('link_google', { isNative: false, locationOrigin: 'https://redo.example.com' }),
    'https://redo.example.com/settings.html#account'
  );

  // Native must use https apiBaseUrl or DEFAULT_WEB_ORIGIN, never capacitor://localhost
  for (const kind of ['signup', 'reset_request', 'recovery', 'link_password', 'link_google']) {
    const withApi = resolveEmailRedirectUrl(kind, {
      isNative: true,
      locationOrigin: 'capacitor://localhost',
      apiBaseUrl: 'https://api.redo.example.com',
    });
    assert.ok(withApi.startsWith('https://api.redo.example.com/settings.html'));
    assert.equal(withApi.includes('capacitor://'), false);

    const fallback = resolveEmailRedirectUrl(kind, {
      isNative: true,
      locationOrigin: 'capacitor://localhost',
      apiBaseUrl: 'http://localhost:3000',
    });
    assert.ok(fallback.startsWith(`${DEFAULT_WEB_ORIGIN}/settings.html`));
  }
});

test('AU1-U4: auth.ts email signup duplicate detection, 8 methods, and modes', async () => {
  // 1. Duplicate email via empty identities[] -> already_registered
  const dupIdentities = await setupAuth({
    sdkOverrides: {
      signUp: async () => ({
        data: { user: { id: 'U-dup', email: 'dup@example.com', identities: [] }, session: null },
        error: null,
      }),
    },
  });
  assert.deepEqual(
    plain(await dupIdentities.auth.signUpWithEmail({ email: ' DUP@Example.com ', password: 'Password1!' })),
    { status: 'already_registered' }
  );

  // 2. Duplicate email via user_already_exists error -> already_registered
  const dupErr = await setupAuth({
    sdkOverrides: {
      signUp: async () => ({
        data: { user: null, session: null },
        error: { code: 'user_already_exists', message: 'User already registered' },
      }),
    },
  });
  assert.deepEqual(
    plain(await dupErr.auth.signUpWithEmail({ email: 'dup@example.com', password: 'Password1!' })),
    { status: 'already_registered' }
  );

  // 3. Normal signup verify_sent and signed_in
  const normal = await setupAuth();
  assert.deepEqual(
    plain(await normal.auth.signUpWithEmail({ email: 'New@Example.com', password: 'Password1!', displayName: '  Alex  ' })),
    { status: 'verify_sent' }
  );
  assert.equal(normal.calls[0][0], 'signUp');
  assert.equal(normal.calls[0][1].email, 'new@example.com');
  assert.equal(normal.calls[0][1].options.data.full_name, 'Alex');
  assert.equal(normal.calls[0][1].options.emailRedirectTo, 'https://app.example.com/settings.html#account');

  // 4. signInWithEmail, requestPasswordReset, resendSignupEmail, beginGoogleLinkPassword, linkGoogleIdentity
  await normal.auth.signInWithEmail({ email: ' User@Example.com ', password: 'Password1!' });
  assert.equal(normal.auth.getUser()?.id, 'U1');
  assert.equal(normal.auth.getMe()?.id, 'U1');
  assert.deepEqual(plain(normal.auth.getSnapshot().linkedProviders), { email: true, google: false });

  assert.equal((await normal.auth.requestPasswordReset(' User@Example.com ')).status, 'email_sent');
  assert.deepEqual(plain(normal.calls.at(-1)), [
    'resetPasswordForEmail',
    'user@example.com',
    { redirectTo: 'https://app.example.com/settings.html?auth_mode=recovery#account' },
  ]);

  await normal.auth.resendSignupEmail(' User@Example.com ');
  assert.deepEqual(plain(normal.calls.at(-1)), [
    'resend',
    {
      type: 'signup',
      email: 'user@example.com',
      options: { emailRedirectTo: 'https://app.example.com/settings.html#account' },
    },
  ]);

  await normal.auth.beginGoogleLinkPassword();
  assert.deepEqual(plain(normal.calls.at(-1)), [
    'signInWithOAuth',
    {
      provider: 'google',
      options: { redirectTo: 'https://app.example.com/settings.html?auth_mode=link_password#account' },
    },
  ]);

  await normal.auth.linkGoogleIdentity();
  assert.deepEqual(plain(normal.calls.at(-1)), [
    'linkIdentity',
    {
      provider: 'google',
      options: { redirectTo: 'https://app.example.com/settings.html#account' },
    },
  ]);

  // 5. URL auth_mode=link_password + updatePassword clears mode, URL, and updates linkedProviders
  const linkFlow = await setupAuth({
    initialSession: {
      access_token: 'tok-g',
      user: { id: 'U-g', email: 'g@example.com', identities: [{ id: 'id-g', provider: 'google' }] },
    },
    locationHref: 'https://app.example.com/settings.html?auth_mode=link_password#account',
  });
  assert.equal(linkFlow.auth.getSnapshot().linkPasswordMode, true);
  assert.equal(linkFlow.auth.getSnapshot().recoveryMode, false);
  assert.deepEqual(plain(linkFlow.auth.getSnapshot().linkedProviders), { email: false, google: true });

  await linkFlow.auth.updatePassword('NewPass123!');
  assert.equal(linkFlow.auth.getSnapshot().linkPasswordMode, false);
  assert.equal(linkFlow.auth.getSnapshot().recoveryMode, false);
  assert.deepEqual(plain(linkFlow.auth.getSnapshot().linkedProviders), { email: true, google: true });
  assert.equal(linkFlow.replacedUrls.at(-1), '/settings.html#account');

  // 6. PASSWORD_RECOVERY event + clearAuthMode
  linkFlow.emitAuthChange('PASSWORD_RECOVERY', linkFlow.auth.getSession());
  assert.equal(linkFlow.auth.getSnapshot().recoveryMode, true);
  linkFlow.auth.clearAuthMode();
  assert.equal(linkFlow.auth.getSnapshot().recoveryMode, false);

  // 7. Native OAuth busy rejects email auth synchronously-safe (Promise rejection)
  const busy = await setupAuth({ native: true, nativeBlocking: true });
  await assert.rejects(
    () => busy.auth.signInWithEmail({ email: 'a@b.com', password: 'Password1!' }),
    (err) => err && err.code === 'NATIVE_AUTH_BUSY'
  );
  await assert.rejects(
    () => busy.auth.signUpWithEmail({ email: 'a@b.com', password: 'Password1!' }),
    (err) => err && err.code === 'NATIVE_AUTH_BUSY'
  );
});

test('AU1 P1: native delegates recovery to the browser, which sends the email for its own HTTPS origin', async () => {
  const native = await setupAuth({
    native: true,
    locationHref: 'capacitor://localhost/settings.html#account',
  });
  const handoff = await native.auth.requestPasswordReset('user@example.com');
  assert.deepEqual(native.calls, []);
  assert.equal(handoff.status, 'browser_handoff');
  assert.deepEqual(native.navigatedUrls, [
    'https://api.example.com/settings.html?auth_mode=reset_request#account',
  ]);
  assert.equal(native.auth.getSnapshot().passwordResetRequestMode, false);

  const browser = await setupAuth({ locationHref: native.navigatedUrls[0] });
  browser.emitAuthChange('INITIAL_SESSION', null);
  assert.equal(browser.auth.getSnapshot().passwordResetRequestMode, true);
  assert.equal(browser.auth.getSnapshot().recoveryMode, false);
  assert.deepEqual(browser.calls, []);
  assert.equal((await browser.auth.requestPasswordReset(' User@Example.com ')).status, 'email_sent');
  assert.deepEqual(plain(browser.calls), [[
    'resetPasswordForEmail', 'user@example.com',
    { redirectTo: 'https://api.example.com/settings.html?auth_mode=recovery#account' },
  ]]);
  browser.auth.clearAuthMode();
  assert.equal(browser.auth.getSnapshot().passwordResetRequestMode, false);
  assert.equal(browser.replacedUrls.at(-1), '/settings.html#account');
});

for (const [method, sdkMethod, native] of [
  ['signInWithEmail', 'signInWithPassword', false],
  ['signUpWithEmail', 'signUp', false],
  ['signInWithEmail', 'signInWithPassword', true],
]) test(`AU1 P2: logout quarantines SDK storage and SIGNED_IN from ${method} (native=${native})`, async () => {
  const gate = defer();
  const cleanup = defer();
  const stale = {
    access_token: 'stale-tok',
    user: { id: 'STALE', email: 'a@b.com', identities: [{ provider: 'email' }] },
  };
  const fresh = {
    access_token: 'fresh-tok',
    user: { id: 'FRESH', email: 'fresh@b.com', identities: [{ provider: 'email' }] },
  };
  const race = await setupAuth({
    native,
    sdkOverrides: {
      [sdkMethod]: async () => {
        await gate.promise;
        race.cache.set('ulp:auth', JSON.stringify(stale));
        race.emitAuthChange('SIGNED_IN', stale);
        return { data: { user: stale.user, session: stale }, error: null };
      },
    },
  });
  const signOut = race.sdkAuth.signOut;
  race.sdkAuth.signOut = async (options) => {
    await cleanup.promise;
    assert.equal(options.scope, 'local');
    return signOut();
  };
  const pending = race.auth[method]({ email: 'a@b.com', password: 'Password1!' });
  await tick();
  const logout = race.auth.signOut();
  assert.equal(race.auth.getUser(), null);

  let freshStarts = 0;
  race.sdkAuth.signInWithPassword = async () => {
    freshStarts++;
    assert.equal(race.cache.has('ulp:auth'), false);
    race.cache.set('ulp:auth', JSON.stringify(fresh));
    race.emitAuthChange('SIGNED_IN', fresh);
    return { data: { user: fresh.user, session: fresh }, error: null };
  };
  const next = race.auth.signInWithEmail({ email: 'fresh@b.com', password: 'Password1!' });
  gate.resolve();
  await pending;
  assert.equal(race.auth.getUser(), null);
  assert.equal(await race.auth.getAccessToken(), '');
  assert.equal(race.requests.length, 0);
  assert.equal(freshStarts, 0);

  cleanup.resolve();
  await logout;
  await next;
  assert.equal(freshStarts, 1);
  assert.equal(race.auth.getUser()?.id, 'FRESH');
  assert.equal(await race.auth.getAccessToken(), 'fresh-tok');
  assert.equal(JSON.parse(race.cache.get('ulp:auth')).user.id, 'FRESH');
  assert.equal(race.events.some((event) => event.user?.id === 'STALE'), false);
  assert.equal(race.calls.filter(([name]) => name === 'signOut').length, 1);
});
