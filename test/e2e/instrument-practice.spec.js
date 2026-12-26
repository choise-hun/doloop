'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');
const { pickSetting, withSettings, expectPlaying } = require('./support/all-practice');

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
// DP-1a: 선택지가 적은 설정은 칩이다
const instrument = page => page.getByRole('group', { name: '악기', exact: true });
const INSTRUMENTS = { guitar: '기타', bass: '베이스', keyboard: '건반' };
const pickInstrument = (page, id) => instrument(page).getByRole('button', { name: INSTRUMENTS[id] }).click();
const expectInstrument = (page, id) => expect(instrument(page).locator('[aria-pressed="true"]')).toHaveText(INSTRUMENTS[id]);
const bpm = page => page.getByLabel('BPM', { exact: true });
const rootCell = page => page.getByRole('button', { name: /^근음 / });
const laps = page => page.getByTestId('practice-laps').locator('b');
const count = page => page.getByTestId('practice-count').locator('b');
const toHub = page => page.getByRole('button', { name: '연습 선택으로 돌아가기' }).click();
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
  await basics(page).click();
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
  await pickInstrument(page, 'bass');
  await expect(apply(page)).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('하나 이상');
  await page.getByRole('checkbox', { name: '스케일', exact: true }).check();
  await apply(page).click();
  await expect(gear(page)).toBeFocused();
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
  await basics(page).click();
  await gear(page).click();
  await pickInstrument(page, 'keyboard');
  await apply(page).click();
  await bpm(page).fill('90.5');
  await expect(play(page)).toBeDisabled();
  await bpm(page).fill('200');
  await start(page);
  const roots = ['C', 'G', 'D', 'A', 'E', 'B', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F'];
  for (const root of roots) {
    await expect(position(page)).toHaveText(`스케일 · ${root}`);
    const cells = page.locator('ol li');
    await expect(cells).toHaveCount(12);
    await expect(page.locator('ol li[data-done]')).toHaveCount(roots.indexOf(root));
    await expect(page.locator('ol li[aria-current]')).toHaveText(root);
    const edges = await cells.evaluateAll(nodes => nodes.map(n => {
      const s = getComputedStyle(n);
      return [s.borderWidth,s.borderRadius,n.offsetHeight];
    }));
    expect(edges).toEqual(Array(12).fill(['2px 0px 0px','0px',edges[0][2]]));
    // One pentatonic octave up and back has ten eighth-note steps.
    await page.clock.runFor(1500);
  }
  await expect(position(page)).toHaveText(/2-5-1 · C 메이저 · Dm7/);
  await expect(page.getByRole('tab', { selected:true })).toHaveText('2-5-1');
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
  await bpm(page).fill('200');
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
  // G에서 근음 칸을 누르면 5도 위 D로 가고 멈춘다
  await rootCell(page).click();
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
  await basics(page).click();
  await gear(page).click();
  await pickInstrument(page, 'bass');
  server.remote({ ...prefs, instrument: 'keyboard' });
  await apply(page).click();
  await expect(page.getByText('다른 기기에서 설정을 변경했습니다', { exact: false })).toBeVisible();
  await expectInstrument(page, 'bass');
  await page.getByRole('button', { name: '내 편집 유지' }).click();
  await expect(page.getByText(/전체 연습실 설정을 내 편집값으로/)).toBeVisible();
  expect(server.writes).toHaveLength(1);
  await apply(page).click();
  await expect(gear(page)).toBeFocused();
  expect(server.writes.map(write => write.expectedRevision)).toEqual([0, 1]);
  await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
  await gear(page).click();
  await pickInstrument(page, 'guitar');
  server.remote({ ...prefs, instrument: 'keyboard' });
  await apply(page).click();
  await page.getByRole('button', { name: '최신 설정 불러오기' }).click();
  await expectInstrument(page, 'keyboard');
  expect(server.writes).toHaveLength(3);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: /건반/ })).toBeVisible();
});

for (const [mode, expectedWrites] of [['before', 2], ['after', 1]]) {
  test(`저장 응답 유실 복구 ${mode}`, async ({ page }) => {
    const server = await settingsPage(page);
    await basics(page).click();
    await gear(page).click();
    await pickInstrument(page, 'bass');
    server.fail(mode);
    await apply(page).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectInstrument(page, 'bass');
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
  await expectInstrument(page, 'bass');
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
  await basics(page).click();
  await gear(page).click();
  await pickInstrument(page, 'keyboard');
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
  // 계정이 바뀌면 연습 선택으로 돌아간다. 이전 계정의 창은 남지 않는다
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(basics(page)).toBeVisible();
  await page.evaluate(session => window.__supabaseAuthListener('SIGNED_IN', session), sessionA);
  releasePut();
  releaseB();
  await basics(page).click();
  await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
  await gear(page).click();
  await expectInstrument(page, 'bass');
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
  await bpm(page).fill('200');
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
  await basics(page).click();
  await gear(page).click();
  await expectInstrument(page, 'guitar');
  await page.keyboard.press('Escape');
  for (let i = 0; i < 7; i++) await rootCell(page).click();
  await expect(position(page)).toHaveText('2-5-1 · Db 메이저');
  await expect(page.getByText(/이 근음에는 보이싱이 없습니다/)).toBeVisible();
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
  await basics(page).click();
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
  await expectInstrument(page, 'guitar');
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
  await basics(page).click();
  await gear(page).click();
  await expectInstrument(page, 'keyboard');
  await pickInstrument(page, 'guitar');
  await apply(page).click();
  await expect(page.getByText(/로그인 상태를 확인해 주세요/)).toBeVisible();
  await expect(instrument(page)).toHaveCount(0);
  await expect(apply(page)).toBeDisabled();
  await page.evaluate(() => {
    const session = window.ULAuth.getSession();
    window.__supabaseAuthListener('TOKEN_REFRESHED', { ...session, access_token: 'renewed' });
  });
  await expectInstrument(page, 'bass');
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
    await basics(page).click();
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
  await basics(page).click();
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
  await basics(page).click();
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
    await dialog.locator('fieldset button').first().dispatchEvent('cancel', { bubbles: true });
    await expect(dialog).toBeVisible();
    await close();
    await expect(dialog).toHaveCount(0);
    await expect(gear(page)).toBeFocused();
  }
});

// ---- DP-1a 계기판·조작줄 — 화면계약_악기연습실.md §6
test('DP1-E1 스케일 14종을 차례로 돌고 끝에서 처음으로, 설정의 지금 항목에도 전체 목록이 있다', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('무엇부터 칠까요?');
  await expect(gear(page)).toHaveCount(0);
  await basics(page).click();
  const cell = page.getByRole('button', { name: /^시작 스케일 / });
  const seen = [];
  for (let i = 0; i < 14; i++) {
    seen.push((await cell.getAttribute('aria-label')).replace(/^시작 스케일 (.*), 누르면 다음 값$/, '$1'));
    await cell.click();
  }
  expect(new Set(seen).size).toBe(14);
  expect(seen).toContain('Natural Minor (Aeolian)');
  await expect(cell).toHaveAccessibleName(`시작 스케일 ${seen[0]}, 누르면 다음 값`);
  await gear(page).click();
  const scales = page.getByLabel('시작 스케일', { exact: true });
  await expect(scales.locator('option')).toHaveCount(14);
  await expect(page.getByLabel('근음', { exact: true }).locator('option')).toHaveCount(12);
  // 취소하면 그대로, 적용하면 함께 바뀐다
  await scales.selectOption('dorian');
  await page.keyboard.press('Escape');
  await expect(cell).toHaveAccessibleName(`시작 스케일 ${seen[0]}, 누르면 다음 값`);
  await gear(page).click();
  await scales.selectOption('dorian');
  await page.getByLabel('근음', { exact: true }).selectOption('9');
  await apply(page).click();
  await expect(cell).toHaveAccessibleName('시작 스케일 Dorian, 누르면 다음 값');
  await expect(position(page)).toHaveText('스케일 · A');
});

test('DP1-E2 BPM은 4씩 30~220, 재생 중에도 이어지고 직접 입력은 멈춘다', async ({ page }) => {
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  const slower = page.getByRole('button', { name: '느리게' });
  const faster = page.getByRole('button', { name: '빠르게' });
  for (const [open, chips] of [[basics, ['스케일', '2-5-1']], [advanced, ['코드톤', '더블 스탑']]]) {
    await open(page).click();
    for (const name of chips) {
      await page.getByRole('tablist', { name: '연습 항목' }).getByRole('tab', { name, exact: true }).click();
      await bpm(page).fill('218');
      await faster.click();
      await expect(bpm(page)).toHaveValue('220');
      await faster.click();
      await expect(bpm(page)).toHaveValue('220');
      await bpm(page).fill('32');
      await slower.click();
      await expect(bpm(page)).toHaveValue('30');
      await expect(play(page)).toBeEnabled();
      await bpm(page).fill('29');
      await expect(page.getByRole('alert')).toContainText('30~220');
      await expect(play(page)).toBeDisabled();
      await expect(bpm(page)).toHaveValue('29');
    }
    await toHub(page);
  }
  await basics(page).click();
  await bpm(page).fill('60');
  await start(page);
  await expect(count(page)).toHaveText(/^1\//);
  await faster.click();
  await expect(bpm(page)).toHaveValue('64');
  await expect(page.getByRole('button', { name: '정지', exact: true })).toBeVisible();
  await page.clock.runFor(501); // 이미 예약된 60 BPM 8분음표
  await expect(count(page)).toHaveText(/^2\//);
  await page.clock.runFor(469); // 64 BPM 8분음표 468.75ms
  await expect(count(page)).toHaveText(/^3\//);
  await bpm(page).fill('100');
  await expect(play(page)).toBeVisible();
});

test('DP1-E3 바퀴와 5도권이 오르고, 멈춘 뒤 보이는 근음에서 이어진다. 근음·항목을 바꾸면 처음부터', async ({ page }) => {
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await basics(page).click();
  await bpm(page).fill('200');
  const steps = Number((await count(page).textContent()).split('/')[1]);
  await start(page);
  await expect(laps(page)).toHaveText('0');
  await page.clock.runFor(150 * steps);
  await expect(laps(page)).toHaveText('1');
  await expect(position(page)).toHaveText('스케일 · G');
  const path = page.getByRole('list', { name: '5도권 진행' });
  await expect(path.locator('[aria-current="step"]')).toHaveText('G');
  await expect(path.locator('[data-done]')).toHaveText(['C']);
  await page.getByRole('button', { name: '정지', exact: true }).click();
  await start(page);
  await expect(position(page)).toHaveText('스케일 · G');
  await expect(laps(page)).toHaveText('1');
  await rootCell(page).click();
  await expect(play(page)).toBeVisible();
  await expect(position(page)).toHaveText('스케일 · D');
  await expect(laps(page)).toHaveText('0');
  await expect(path.locator('[data-done]')).toHaveCount(0);
  await page.getByRole('tab', { name: '2-5-1', exact: true }).click();
  await expect(position(page)).toContainText('2-5-1 · D 메이저');
  await expect(count(page)).toHaveText(/^1\/3$/);
});

test('DP1-E4 진행 칸의 메이저/마이너는 적용해야 계정에 저장된다', async ({ page }) => {
  const server = await settingsPage(page);
  await basics(page).click();
  await page.getByRole('tab', { name: '2-5-1', exact: true }).click();
  await page.getByRole('button', { name: /^진행 메이저/ }).click();
  await expect(position(page)).toContainText('C 마이너');
  expect(server.writes).toHaveLength(0);
  await gear(page).click();
  const kind = page.getByRole('group', { name: '진행', exact: true }).locator('[aria-pressed="true"]');
  await expect(kind).toHaveText('마이너');
  await page.keyboard.press('Escape');
  expect(server.writes).toHaveLength(0);
  await expect(position(page)).toContainText('C 마이너');
  await gear(page).click();
  await expect(kind).toHaveText('마이너');
  await apply(page).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(server.writes).toHaveLength(1);
  expect(server.writes[0].preferences.tf.kind).toBe('minor');
  await expect(position(page)).toContainText('C 마이너');
});

test('DP1-E5 범례는 실제로 나오는 음만, 좁은 폭에서는 칠 음이 보이는 곳까지 지판이 넘어간다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await advanced(page).click();
  const legend = page.getByTestId('guided-legend').locator('span');
  await expect(legend).toHaveText(['근음', '가이드톤', '5도', '지금 칠 음']);
  const inside = () => page.getByTestId('guided-board').evaluate((board) => {
    const box = board.getBoundingClientRect();
    return [...board.querySelectorAll('.nd.now')].map((note) => note.getBoundingClientRect())
      .every((note) => note.left >= box.left && note.right <= box.right);
  });
  await start(page);
  for (let i = 0; i < 22; i++) {
    await expect(page.locator('.nd.now')).toHaveCount(1);
    expect(await inside()).toBe(true);
    await page.clock.runFor(375);
  }
  await page.getByRole('tab', { name: '더블 스탑', exact: true }).click();
  await expect(legend).toHaveText(['근음', '짝 음', '지금 칠 음']);
});

test('DP1-E6 좁은 폭에서 악기·손잡이를 바꾸면 칠 음 자리가 바로 보인다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApp(page, STATES.guest);
  await page.goto(entry);
  await basics(page).click();
  await gear(page).click();
  await pickInstrument(page, 'bass');
  await page.getByRole('button', { name: '왼손', exact: true }).click();
  await apply(page).click();
  await expect(page.getByRole('region', { name: /베이스 지판/ })).toBeVisible();
  const shown = await page.getByTestId('guided-board').evaluate((board) => {
    const box = board.getBoundingClientRect();
    return [...board.querySelectorAll('.nd:not(.ctx)')].map((note) => note.getBoundingClientRect())
      .filter((note) => note.left >= box.left && note.right <= box.right).length;
  });
  expect(shown).toBeGreaterThan(4);
});

// ---- DP-1b ALL 재생 — 화면계약_악기연습실.md §7.4
async function openAll(page, hash) {
  await page.addInitScript(() => {
    window.oscillatorStarts = 0;
    const original = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) { window.oscillatorStarts++; return original.apply(this, args); };
  });
  await page.clock.install();
  await mockApp(page, STATES.guest);
  await page.goto(`/chords.html#${hash}`);
}
const allGear = page => page.getByRole('button', { name: '연습실 설정', exact: true });
const inversion = page => page.locator('#mx-strip [aria-pressed="true"]');

test('DP1B-S1 매트릭스 ▶는 전위 4개를 돌고, 자동 전환을 켠 때만 바퀴마다 다음 성질로', async ({ page }) => {
  await openAll(page, 'matrix');
  await page.locator('#mx-bpm').fill('220');
  await allGear(page).click();
  while (await page.locator('#mx-beats').textContent() !== '1') {
    await page.getByRole('group', { name: /박/ }).filter({ has: page.locator('#mx-beats') }).getByRole('button').first().click();
  }
  await page.keyboard.press('Escape');
  const quality = page.locator('#mx-q [aria-pressed="true"]');
  const first = await quality.textContent();
  await page.locator('#mx-play').click();
  const seen = [];
  for (let i = 0; i < 4; i++) {
    seen.push(await inversion(page).getAttribute('data-inv'));
    await expect(count(page)).toHaveText(`${i + 1}/4`);
    await page.clock.runFor(273);
  }
  expect(seen).toEqual(['0', '1', '2', '3']);
  await expect(inversion(page)).toHaveAttribute('data-inv', '0');
  await expect(laps(page)).toHaveText('1');
  await expect(quality).toHaveText(first);
  // 켜면 다음 바퀴부터 다음 성질. 설정을 열면 재생은 멈춘다
  await allGear(page).click();
  await page.locator('#mx-auto').check();
  await page.keyboard.press('Escape');
  await expect(play(page)).toBeVisible();
  await expect(laps(page)).toHaveText('0');
  await page.locator('#mx-play').click();
  await page.clock.runFor(273 * 4 + 20);
  await expect(laps(page)).toHaveText('1');
  await expect(quality).not.toHaveText(first);
});

test('DP1B-S2 전위 그림·성질 칩은 재생을 멈추고 고른 값을 보인다', async ({ page }) => {
  await openAll(page, 'matrix');
  await page.locator('#mx-play').click();
  await page.locator('#mx-strip button').nth(2).click();
  await expect(play(page)).toBeVisible();
  await expect(inversion(page)).toHaveAttribute('data-inv', '2');
  await expect.poll(() => page.evaluate(() => window.oscillatorStarts)).toBeGreaterThan(0);
  const title = await page.locator('#mx-btitle').textContent();
  await page.locator('#mx-q button').nth(4).click();
  await expect(page.locator('#mx-btitle')).not.toHaveText(title);
  await expect(inversion(page)).toHaveAttribute('data-inv', '2');
});

for (const [hash, id, bpmId] of [['scale', 'sc-play', 'sc-bpm'], ['tone', 'tone-play', 'tone-bpm'], ['circle', 'cc-play', 'cc-bpm'], ['ds', 'ds-play', 'ds-bpm']]) {
  test(`DP1B-S3 ${hash}: 잘못된 BPM은 ▶를 막고, 값 칸은 재생을 멈추고 바퀴를 0으로`, async ({ page }) => {
    await openAll(page, hash);
    for (const bad of ['29', '221', '']) {
      await page.locator(`#${bpmId}`).fill(bad);
      await expect(page.locator(`#${id}`)).toBeDisabled();
      await expect(page.getByRole('alert')).toContainText('30');
    }
    await page.locator(`#${bpmId}`).fill('220');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.locator(`#${id}`).click();
    await expect(page.getByRole('button', { name: '정지', exact: true })).toBeVisible();
    await expect(count(page)).toHaveText(/^1\//);
    await page.clock.runFor(60000);
    expect(Number(await laps(page).textContent())).toBeGreaterThan(0);
    const cell = page.getByTestId('practice-counters').getByRole('button', { name: /^근음 / });
    const root = await cell.locator('b').textContent();
    await cell.click();
    await expect(play(page)).toBeVisible();
    await expect(laps(page)).toHaveText('0');
    await expect(cell.locator('b')).not.toHaveText(root);
    const quiet = await page.evaluate(() => window.oscillatorStarts);
    await page.clock.runFor(3000);
    expect(await page.evaluate(() => window.oscillatorStarts)).toBe(quiet);
  });
}

test('DP1B-S4 재해석: 개방현을 찍을 수 있고, 음이 모자라면 ▶를 막고 이유를 적는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openAll(page, 'reint');
  await expect(page.locator('#ri-play')).toBeEnabled();
  await page.locator('#ri-clear').click();
  await expect(page.locator('#ri-play')).toBeDisabled();
  await expect(page.locator('#pane-reint [role="status"]')).toBeVisible();
  // C 개방 코드: 5번줄 3, 4번줄 2, 3번줄 0, 2번줄 1, 1번줄 0
  for (const [s, f] of [[1, 3], [2, 2], [3, 0], [4, 1], [5, 0]]) await page.locator(`#ri-board rect.hit[data-s="${s}"][data-f="${f}"]`).click();
  await expect(page.locator('#ri-board g.nd')).toHaveCount(5);
  await expect(page.locator('#ri-presets [aria-pressed="true"]')).toHaveText('직접 찍기');
  await page.locator('#ri-board rect.hit[data-s="5"][data-f="0"]').click();
  await expect(page.locator('#ri-board g.nd')).toHaveCount(4);
});

test('DP1B-S5 진행 입력: 고치면 연주하기, 뒤로가기로 앞 진행, 고르기 시트는 닫으면 버튼으로', async ({ page }) => {
  await openAll(page, 'prog?c=Dm7%2CG7%2CCmaj7&k=C%20Major');
  await expect(page.locator('#pp-chips button')).toHaveCount(3);
  await expect(page.getByRole('button', { name: '연주하기' })).toHaveCount(0);
  await page.locator('#pp-input').fill('Am7 - D7');
  await page.locator('#pp-input').press('Enter');
  await expect(page.locator('#pp-chips button')).toHaveCount(2);
  await page.goBack();
  await expect(page.locator('#pp-chips button')).toHaveCount(3);
  await expect(page.locator('#pp-input')).toHaveValue('Dm7 - G7 - Cmaj7');
  await page.locator('#pp-pick').click();
  await expect(page.locator('#pp-pick-dialog a[data-seed]')).toHaveCount(10);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pp-pick')).toBeFocused();
});

test('DP1B-S6 코드톤 자동 전환은 그 악기에서 칠 수 없는 성질을 건너뛰고 계속 친다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openAll(page, 'tone');
  await page.locator('#instrument-bass').click();
  await pickSetting(page, 'instrument-tuning', 'b6');
  await pickSetting(page, 'tone-root', '10');
  const quality = page.getByRole('button', { name: /^성질 / });
  while (!(await quality.locator('b').textContent()).includes('dim7')) await quality.click();
  await expect(page.locator('#tone-play')).toBeEnabled();
  await withSettings(page, () => page.locator('#tone-auto').check());
  await page.locator('#tone-bpm').fill('220');
  await page.locator('#tone-play').click();
  await page.clock.runFor(137 * 14);
  await expectPlaying(page, 'tone-play', true);
  await expect(laps(page)).toHaveText('1');
  await expect(quality.locator('b')).not.toContainText('dim7');
  await expect(count(page)).not.toHaveText('–');
  expect(errors).toEqual([]);
});

test('DP1B-S7 악기를 바꿔 탭 줄이 다시 넘치면 화살표가 돌아온다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openAll(page, 'scale');
  const next = page.locator('[role="tablist"] ~ button[data-side="next"]');
  await expect(next).toBeVisible();
  await page.locator('#instrument-bass').click();
  await expect(next).toBeHidden();
  await page.locator('#instrument-guitar').click();
  await expect(next).toBeVisible();
});

test('DP1B-S8 스케일 위치 손잡이로 옮긴 지판은 폼으로 되돌아가지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openAll(page, 'scale');
  const position = page.locator('#sc-pos');
  await position.fill('5');
  await expect(position).toHaveValue('5');
});

test('DCR P01 P02 G01 G02 CORE·PRO 탭과 BPM 중심', async ({ page }) => {
  await settingsPage(page);
  for (const open of [basics, advanced]) {
    await open(page).click();
    const strip = page.getByRole('tablist', { name: '연습 항목' });
    await expect(strip.getByRole('tab')).toHaveCount(2);
    expect((await strip.boundingBox()).y).toBeLessThan((await position(page).boundingBox()).y);
    await rootCell(page).click();
    const before = await page.locator('ol [aria-current]').innerText();
    await strip.getByRole('tab').first().press('ArrowRight');
    await expect(strip.getByRole('tab', { selected: true })).toBeFocused();
    await expect(position(page)).toContainText(before);
    await expect(page.locator('ol [aria-current]')).toHaveText(before);
    await strip.getByRole('tab').last().press('ArrowLeft');
    await expect(strip.getByRole('tab').first()).toBeFocused();
    await bpm(page).fill('72');
    await page.getByRole('button', { name:'빠르게' }).click();
    await expect(bpm(page)).toHaveValue('76');
    await page.getByRole('button', { name:'느리게' }).click();
    await expect(bpm(page)).toHaveValue('72');
    for (const n of [30,72,100,220]) {
      await bpm(page).fill(String(n));
      const delta = await bpm(page).evaluate(el => {
        const center = node => node.getBoundingClientRect().y + node.offsetHeight / 2;
        return [...el.parentNode.querySelectorAll('button')].map(b => {
          const s = getComputedStyle(b);
          return [Math.abs(center(b)-center(el)) <= 1,b.offsetWidth,b.offsetHeight,s.borderWidth,s.backgroundColor];
        });
      });
      expect(delta).toEqual(Array(2).fill([true,44,44,'0px','rgba(0, 0, 0, 0)']));
    }
    await toHub(page);
  }
});

test('DCR P01 G04 설정 역순·비활성·재선택·직접 입력 오류', async ({ page }) => {
  const groups = {basics:[...prefs.groups.basics].reverse(),
    advanced:[prefs.groups.advanced[0],{id:'ds', enabled:false}]};
  await settingsPage(page,{revision:1,preferences:{...prefs,groups}});
  await basics(page).click();
  const strip = page.getByRole('tablist',{name:'연습 항목'});
  await expect(strip.getByRole('tab')).toHaveText(['2-5-1','스케일']);
  await strip.getByRole('tab').last().click();
  for (const invalid of ['', 'abc', '221']) {
    await bpm(page).fill(invalid);
    await expect(play(page)).toBeDisabled();
    await expect(page.getByRole('alert')).toContainText('30~220');
  }
  await bpm(page).fill('72');
  await start(page);
  await strip.getByRole('tab',{selected:true}).click();
  await expect(page.getByRole('button',{name:'정지',exact:true})).toBeVisible();
  await toHub(page);
  await advanced(page).click();
  await expect(strip.getByRole('tab')).toHaveText(['코드톤']);
  await strip.getByRole('tab').press('ArrowLeft');
  await expect(strip.getByRole('tab',{selected:true})).toBeFocused();
});

async function captureRuns(page, failFirst = false) {
  const writes = [];
  await page.route('**/api/v1/me/instrument-practice-runs/*', route => {
    const req = route.request();
    writes.push({ id: req.url().split('/').pop(), auth: req.headers().authorization, ...req.postDataJSON() });
    if (failFirst && writes.length === 1) return route.abort('connectionreset');
    return route.fulfill({ json: { ok: true } });
  });
  return writes;
}
const stopRun = page => page.getByRole('button', { name: '정지', exact: true }).click();

test('DCR-4b H06-5 CORE 30초 실패 후 누적 복구, 정지, PRO 계정 전환', async ({page}) => {
  await page.clock.install();
  await settingsPage(page);
  const writes = await captureRuns(page, true);
  await basics(page).click();
  await start(page);
  await page.clock.runFor(30500);
  await expect.poll(() => writes[0]?.seconds).toBe(30);
  await page.clock.runFor(3000);
  await stopRun(page);
  await expect.poll(() => writes.at(-1)?.seconds).toBe(33);
  await page.clock.runFor(7000);
  await start(page);
  await page.clock.runFor(2000);
  await stopRun(page);
  await expect.poll(() => writes.at(-1)?.seconds).toBe(35);
  expect(new Set(writes.map(w => w.id)).size).toBe(1);
  await page.evaluate(() => window.__supabaseAuthListener('SIGNED_IN',
    {access_token:'b',user:{id:'other',email:'b@example.test'}}));
  await advanced(page).click();
  await start(page);
  await page.clock.runFor(2400);
  await stopRun(page);
  await expect.poll(() => writes.at(-1)?.auth).toBe('Bearer b');
  expect(writes.at(-1).seconds).toBe(2);
  expect(writes.at(-1).id).not.toBe(writes[0].id);
});

test('DCR-4b H06-5 ALL 한 번 듣기 제외, 일→월 분리, 숨김과 이탈, 긴 틱 제한', async ({page}) => {
  await page.clock.install({time:new Date('2026-12-20T14:59:50Z')});
  await mockApp(page, STATES.user);
  const writes = await captureRuns(page);
  await page.goto('/chords.html#reint');
  await page.locator('#ri-hear').click();
  await page.clock.runFor(3000);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.clock.pauseAt(new Date('2026-12-20T14:59:57Z'));
  await page.locator('#ri-play').click();
  await page.clock.runFor(5500);
  await expect.poll(() => writes[0]?.seconds).toBe(3);
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => writes.at(-1)?.seconds).toBe(2);
  expect(writes.map(w => w.date)).toEqual(['2026-12-20','2026-12-21']);
  expect(writes[1].id).not.toBe(writes[0].id);
  await page.clock.fastForward(60000);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(() => writes.at(-1)?.seconds).toBe(4);
});

test('DCR-4b H06-5 비로그인 반복 재생은 보내지 않는다', async ({page}) => {
  await openAll(page, 'scale');
  const writes = await captureRuns(page);
  await page.locator('#sc-play').click();
  await page.clock.runFor(33000);
  await stopRun(page);
  await page.goto('/index.html');
  expect(writes).toEqual([]);
});

test('DCR-4b H06-5 ALL 진행 반복 해제는 제외하고 재진입 시 새 run', async ({page}) => {
  await page.clock.install();
  await mockApp(page, STATES.user);
  const writes = await captureRuns(page);
  const url = '/chords.html#prog?c=Dm7%2CG7%2CCmaj7&k=C%20Major';
  await page.goto(url);
  await withSettings(page, () => page.locator('#pp-loop').uncheck());
  await page.locator('#pp-play').click();
  await page.clock.runFor(15000);
  await expectPlaying(page,'pp-play',false);
  await withSettings(page, () => page.locator('#pp-loop').check());
  await page.locator('#pp-play').click();
  await page.clock.runFor(2200);
  await stopRun(page);
  await expect.poll(() => writes.at(-1)?.seconds).toBe(2);
  expect(writes).toHaveLength(1);
  await page.reload();
  await page.locator('#pp-play').click();
  await page.clock.runFor(3200);
  await page.evaluate(() => { location.hash = ''; });
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1].id).not.toBe(writes[0].id);
  expect(writes[1].seconds).toBe(3);
});
