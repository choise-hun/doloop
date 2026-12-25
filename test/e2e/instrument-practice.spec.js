'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');

const api = '**/api/v1/me/instrument-practice-settings';
const entry = '/chords.html';
const prefs = {
  instrument: 'guitar',
  tunings: { guitar: 'g6', bass: 'b4' },
  groups: {
    basics: [{ id: 'scale', enabled: true }, { id: 'tf', enabled: true }],
    advanced: [{ id: 'tone', enabled: true }, { id: 'ds', enabled: true }],
  },
  scale: { label: 'deg', hand: 'right', range: 'oct', rootOnly: false, cagedBlock: 1, npsPosition: 1 },
  tf: { kind: 'major' },
  doubleStop: { scale: 'major', interval: '3rd', stringPair: [4, 5] },
};

const gear = page => page.getByRole('button', { name: '악기 연습실 설정' });
const apply = page => page.getByRole('button', { name: '적용', exact: true });
const instrument = page => page.getByLabel('악기', { exact: true });
const basics = page => page.getByRole('button', { name: /^CORE\b/ });
const advanced = page => page.getByRole('button', { name: /^PRO\b/ });
const position = page => page.getByTestId('guided-position');
const play = page => page.getByRole('button', { name: '재생', exact: true });

async function settingsPage(page, initial = { revision: 0, preferences: prefs }) {
  let server = initial;
  const writes = [];
  let fail;
  await mockApp(page, STATES.user);
  await page.route(api, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: server });
    const submission = route.request().postDataJSON();
    writes.push(submission);
    if (submission.expectedRevision !== server.revision) {
      return route.fulfill({ status: 409, json: { code: 'PRACTICE_SETTINGS_CONFLICT', message: '충돌', detail: server } });
    }
    const outcome = fail;
    fail = undefined;
    if (outcome !== 'before') server = { revision: server.revision + 1, preferences: submission.preferences };
    if (outcome) return route.abort('connectionreset');
    return route.fulfill({ json: server });
  });
  await page.goto(entry);
  return {
    writes,
    remote: next => { server = { revision: server.revision + 1, preferences: next }; },
    fail: mode => { fail = mode; },
    read: () => server,
  };
}

async function start(page) {
  await play(page).click();
  await expect(page.getByRole('button', { name: '정지', exact: true })).toBeVisible();
}

test('비로그인 설정 순서, 사용 가능한 항목과 기기 비영속성', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await gear(page).click();
  // UR-1: 화살표 버튼 대신 노트북 순서 바꾸기와 같은 줄 끌기 + Alt+↑↓
  await expect(page.getByRole('button', { name: '2-5-1 위로' })).toHaveCount(0);
  const from = await page.locator('[data-guided-order-row="tf"]').boundingBox();
  const to = await page.locator('[data-guided-order-row="scale"]').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole('dialog').getByRole('checkbox').first()).toHaveAccessibleName('2-5-1');
  await expect(page.getByRole('checkbox', { name: '2-5-1', exact: true })).toBeChecked(); // 끌기 뒤 클릭으로 체크가 풀리지 않는다
  await page.getByRole('checkbox', { name: '2-5-1', exact: true }).press('Alt+ArrowDown');
  await expect(page.getByRole('dialog').getByRole('checkbox').first()).toHaveAccessibleName('스케일');
  await page.getByRole('checkbox', { name: '2-5-1', exact: true }).press('Alt+ArrowUp');
  await expect(page.getByRole('dialog').getByRole('checkbox').first()).toHaveAccessibleName('2-5-1');
  await page.getByRole('checkbox', { name: '스케일', exact: true }).uncheck();
  await instrument(page).selectOption('bass');
  await expect(apply(page)).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('하나 이상');
  await page.getByRole('checkbox', { name: '스케일', exact: true }).check();
  await apply(page).click();
  await expect(gear(page)).toBeFocused();
  await basics(page).click();
  await expect(position(page)).toContainText('스케일 · C');
  await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
  await page.reload();
  await basics(page).click();
  await expect(page.getByRole('region', { name: /기타 지판/ })).toBeVisible();
});

test('5도권 12루트와 그룹 끝 전환, 2-5-1 코드당 4박', async ({ page }) => {
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await gear(page).click();
  await instrument(page).selectOption('keyboard');
  await apply(page).click();
  await basics(page).click();
  await page.getByLabel('BPM', { exact: true }).fill('90.5');
  await expect(play(page)).toBeDisabled();
  await page.getByLabel('BPM', { exact: true }).fill('200');
  await start(page);
  const roots = ['C', 'G', 'D', 'A', 'E', 'B', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F'];
  for (const root of roots) {
    await expect(position(page)).toHaveText(`스케일 · ${root}`);
    // One pentatonic octave up and back has ten eighth-note steps.
    await page.clock.runFor(1500);
  }
  await expect(position(page)).toHaveText(/2-5-1 · C 메이저 · Dm7/);
  await page.clock.runFor(2667);
  await expect(position(page)).toContainText('G7');
  await page.clock.runFor(2667);
  await expect(position(page)).toContainText('Cmaj7');
  await page.clock.runFor(2667 * 34);
  await expect(position(page)).toHaveText('스케일 · C');
});

test('코드톤 다섯 성질을 왕복한 뒤 루트 전환, 정지 이후 이전 루프 폐기', async ({ page }) => {
  await page.addInitScript(() => {
    const startOscillator = OscillatorNode.prototype.start;
    window.oscillatorStarts = 0;
    OscillatorNode.prototype.start = function (...args) {
      window.oscillatorStarts++;
      return startOscillator.apply(this, args);
    };
  });
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await advanced(page).click();
  await page.getByLabel('BPM', { exact: true }).fill('200');
  await start(page);
  for (const quality of ['maj7', '7', 'm7', 'm7b5', 'dim7']) {
    await expect(position(page)).toHaveText(`코드톤 · C${quality}`);
    await page.clock.runFor(3300);
  }
  await expect(position(page)).toHaveText('코드톤 · Gmaj7');
  await page.getByRole('button', { name: '정지', exact: true }).click();
  await start(page);
  await gear(page).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const paused = await position(page).textContent();
  const attacks = await page.evaluate(() => window.oscillatorStarts);
  expect(attacks).toBeGreaterThan(0);
  await page.clock.runFor(5000);
  expect(await page.evaluate(() => window.oscillatorStarts)).toBe(attacks);
  await expect(position(page)).toHaveText(paused);
  await expect(play(page)).toBeVisible();
  await start(page);
  await page.getByLabel('루트 음').selectOption('2');
  await page.clock.runFor(5000);
  await expect(position(page)).toHaveText('코드톤 · Dmaj7');
  await expect(play(page)).toBeVisible();
  await start(page);
  await page.evaluate(() => { location.hash = '#scale'; });
  await expect(page.locator('#sc-board')).toBeVisible();
  await page.evaluate(() => { location.hash = '#does-not-exist'; });
  await expect(basics(page)).toBeVisible();
});

test('동시 수정 해결은 명시적인 적용 이후에만 저장', async ({ page }) => {
  const server = await settingsPage(page);
  await gear(page).click();
  await instrument(page).selectOption('bass');
  server.remote({ ...prefs, instrument: 'keyboard' });
  await apply(page).click();
  await expect(page.getByText('다른 기기에서 설정을 변경했습니다', { exact: false })).toBeVisible();
  await expect(instrument(page)).toHaveValue('bass');
  await page.getByRole('button', { name: '내 편집 유지' }).click();
  await expect(page.getByText(/전체 연습실 설정을 내 편집값으로/)).toBeVisible();
  expect(server.writes).toHaveLength(1);
  await apply(page).click();
  await expect(gear(page)).toBeFocused();
  expect(server.writes.map(write => write.expectedRevision)).toEqual([0, 1]);
  await basics(page).click();
  await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
  await gear(page).click();
  await instrument(page).selectOption('guitar');
  server.remote({ ...prefs, instrument: 'keyboard' });
  await apply(page).click();
  await page.getByRole('button', { name: '최신 설정 불러오기' }).click();
  await expect(instrument(page)).toHaveValue('keyboard');
  expect(server.writes).toHaveLength(3);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: /건반/ })).toBeVisible();
});

for (const [mode, expectedWrites] of [['before', 2], ['after', 1]]) {
  test(`저장 응답 유실 복구 ${mode}`, async ({ page }) => {
    const server = await settingsPage(page);
    await gear(page).click();
    await instrument(page).selectOption('bass');
    server.fail(mode);
    await apply(page).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(instrument(page)).toHaveValue('bass');
    await page.getByRole('button', { name: '저장 재시도' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(server.writes).toHaveLength(expectedWrites);
    expect(server.read().revision).toBe(1);
    await page.reload();
    await basics(page).click();
    await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
  });
}

test('오프라인 진입은 기본값, 조회 실패 후 재시도와 재연결', async ({ page }) => {
  await mockApp(page, STATES.user);
  let failure = true;
  await page.route(api, route => failure
    ? route.fulfill({ status: 503, json: { code: 'DB_UNAVAILABLE' } })
    : route.fulfill({ json: { revision: 1, preferences: { ...prefs, instrument: 'bass' } } }));
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }));
  await page.goto(entry);
  await basics(page).click();
  await expect(page.getByRole('region', { name: /기타 지판/ })).toBeVisible();
  await gear(page).click();
  await expect(page.getByText(/오프라인입니다/)).toBeVisible();
  await expect(apply(page)).toBeDisabled();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { value: true });
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByText('계정 설정을 확인하지 못했습니다.')).toBeVisible();
  failure = false;
  await page.getByRole('button', { name: '조회 재시도' }).click();
  await expect(instrument(page)).toHaveValue('bass');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
});

test('계정 A→B→A에서 지연 PUT과 GET을 폐기하고 설정 포커스를 되돌림', async ({ page }) => {
  let releasePut;
  const heldPut = new Promise(resolve => { releasePut = resolve; });
  let releaseB;
  const heldB = new Promise(resolve => { releaseB = resolve; });
  let aGets = 0;
  const serverA = { revision: 1, preferences: { ...prefs, instrument: 'bass' } };
  await mockApp(page, STATES.user);
  await page.route(api, async route => {
    if (route.request().method() === 'PUT') {
      await heldPut;
      await route.fulfill({ json: { revision: 2, preferences: { ...prefs, instrument: 'keyboard' } } });
    } else if (route.request().headers().authorization === 'Bearer b') {
      await heldB;
      await route.fulfill({ json: { revision: 1, preferences: { ...prefs, instrument: 'keyboard' } } });
    } else {
      aGets++;
      await route.fulfill({ json: aGets < 3 ? { revision: 0, preferences: prefs } : serverA });
    }
  });
  await page.goto(entry);
  await gear(page).click();
  await instrument(page).selectOption('keyboard');
  const putStarted = page.waitForRequest(request => request.url().includes('instrument-practice-settings') && request.method() === 'PUT');
  await apply(page).click();
  await putStarted;
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  const bStarted = page.waitForRequest(request => request.url().includes('instrument-practice-settings') && request.headers().authorization === 'Bearer b');
  const sessionA = await page.evaluate(() => {
    const original = window.ULAuth.getSession();
    window.__supabaseAuthListener('SIGNED_IN', { access_token: 'b', user: { id: 'other', email: 'b@example.test' } });
    return original;
  });
  await bStarted;
  await expect(gear(page)).toBeFocused();
  await page.evaluate(session => window.__supabaseAuthListener('SIGNED_IN', session), sessionA);
  releasePut();
  releaseB();
  await basics(page).click();
  await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
  await gear(page).click();
  await expect(instrument(page)).toHaveValue('bass');
});

test('한 항목만 지원하는 그룹은 같은 항목으로 돌아온다', async ({ page }) => {
  await page.clock.install();
  await settingsPage(page, {
    revision: 1,
    preferences: {
      ...prefs, instrument: 'keyboard',
      groups: { ...prefs.groups, basics: [{ id: 'tf', enabled: false }, { id: 'scale', enabled: true }] },
    },
  });
  await basics(page).click();
  await expect(page.getByRole('region', { name: /건반/ })).toBeVisible();
  await page.getByLabel('BPM', { exact: true }).fill('200');
  await start(page);
  await page.clock.runFor(16_500);
  await expect(position(page)).toHaveText('스케일 · F');
  await page.clock.runFor(1500);
  await expect(position(page)).toHaveText('스케일 · C');
  await expect(page.getByRole('button', { name: '정지', exact: true })).toBeVisible();
});

test('기타 2-5-1은 보이싱이 없는 루트에서 다음 지원 루트로 진행한다', async ({ page }) => {
  await page.clock.install();
  await settingsPage(page, {
    revision: 1, preferences: {
      ...prefs, groups: { ...prefs.groups, basics: [...prefs.groups.basics].reverse() },
    },
  });
  await gear(page).click();
  await expect(instrument(page)).toHaveValue('guitar');
  await page.keyboard.press('Escape');
  await basics(page).click();
  await page.getByLabel('루트 음').selectOption('1');
  await expect(position(page)).toHaveText('2-5-1 · Db 메이저');
  await expect(page.getByText(/현재 루트에 보이싱이 없습니다/)).toBeVisible();
  await start(page);
  // Db and Ab have no paths with the approved default filter. Eb does.
  await expect(position(page)).toHaveText(/2-5-1 · Eb 메이저 · /);
});

test('설정 조회 10초 제한은 모달을 재시도 가능한 상태로 바꾼다', async ({ page }) => {
  await page.clock.install();
  await mockApp(page, STATES.user);
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let available = false;
  await page.route(api, async route => {
    if (!available) await held;
    await route.fulfill({ json: { revision: 1, preferences: prefs } });
  });
  await page.goto(entry);
  const request = page.waitForRequest(api);
  await gear(page).click();
  await request;
  await expect(page.getByText('설정 확인 중…')).toBeVisible();
  await expect(apply(page)).toBeDisabled();
  await page.clock.runFor(10_000);
  await expect(page.getByText('계정 설정을 확인하지 못했습니다.')).toBeVisible();
  available = true;
  release();
  await page.getByRole('button', { name: '조회 재시도' }).click();
  await expect(instrument(page)).toHaveValue('guitar');
  await expect(apply(page)).toBeEnabled();
});

test('401은 편집값을 비우고 유효한 세션이 확인될 때까지 저장을 잠근다', async ({ page }) => {
  await mockApp(page, STATES.user);
  let writes = 0;
  await page.route(api, route => {
    if (route.request().method() === 'PUT') {
      writes++;
      return route.fulfill({ status: 401, json: { code: 'UNAUTHORIZED' } });
    }
    const renewed = route.request().headers().authorization === 'Bearer renewed';
    return route.fulfill({
      json: { revision: 1, preferences: { ...prefs, instrument: renewed ? 'bass' : 'keyboard' } },
    });
  });
  await page.goto(entry);
  await gear(page).click();
  await expect(instrument(page)).toHaveValue('keyboard');
  await instrument(page).selectOption('guitar');
  await apply(page).click();
  await expect(page.getByText(/로그인 상태를 확인해 주세요/)).toBeVisible();
  await expect(instrument(page)).toHaveCount(0);
  await expect(apply(page)).toBeDisabled();
  await page.evaluate(() => {
    const session = window.ULAuth.getSession();
    window.__supabaseAuthListener('TOKEN_REFRESHED', { ...session, access_token: 'renewed' });
  });
  await expect(instrument(page)).toHaveValue('bass');
  expect(writes).toBe(1);
});

// DC-1 공통 시트(Sheet) — 개발산출물/명세/DC_구현명세.md §4.4. PRACTICE 설정이 첫 사용처다
for (const [width, height, want] of [
  [1280, 800, { x: 860, y: 0, width: 420, height: 800 }],
  [821, 700, { x: 401, y: 0, width: 420, height: 700 }],
]) {
  test(`DC1-S1 ${width}px 설정은 오른쪽 420px 전체 높이 패널, 왼쪽 2px 선`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApp(page, STATES.guest);
    await page.goto(entry);
    await gear(page).click();
    const dialog = page.getByRole('dialog');
    expect(await dialog.boundingBox()).toEqual(want);
    const edge = await dialog.evaluate((el) => { const s = getComputedStyle(el, '::before'); return [s.width, s.height, s.backgroundColor]; });
    expect(edge).toEqual(['2px', `${height}px`, 'rgb(29, 29, 31)']);
  });
}

test('DC1-S2 390px 설정은 아래 시트: 화면 86% 이하, 위 모서리만 3px, 본문만 스크롤', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await gear(page).click();
  const dialog = page.getByRole('dialog');
  const box = await dialog.boundingBox();
  expect([box.x, box.width, box.y + box.height]).toEqual([0, 390, 700]);
  expect(box.height).toBeLessThanOrEqual(700 * 0.86 + 0.5);
  expect(await dialog.evaluate((el) => getComputedStyle(el).borderRadius)).toBe('3px 3px 0px 0px');
  const apply = await dialog.getByRole('button', { name: '적용' }).boundingBox();
  expect(apply.y + apply.height).toBeLessThanOrEqual(700);
  expect(await dialog.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
});

test('DC1-S3 시트는 Esc·X·배경 누르기로 닫히고 연 버튼으로 포커스가 돌아온다, 안쪽 누름·끌어 나가기·하위 cancel은 닫지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  const dialog = page.getByRole('dialog');
  const closers = [
    () => page.keyboard.press('Escape'),
    () => dialog.getByRole('button', { name: '설정 닫기' }).click(),
    () => page.mouse.click(300, 400),
  ];
  for (const close of closers) {
    await gear(page).click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(870, 400); // 패널 안 여백
    await page.mouse.move(870, 400);
    await page.mouse.down();
    await page.mouse.move(300, 400);
    await page.mouse.up();
    await dialog.locator('select').first().dispatchEvent('cancel', { bubbles: true });
    await expect(dialog).toBeVisible();
    await close();
    await expect(dialog).toHaveCount(0);
    await expect(gear(page)).toBeFocused();
  }
});
