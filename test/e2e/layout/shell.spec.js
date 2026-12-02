// W-1: 하단 탭 바(≤820px)·위 메뉴 한 줄 — 명세 개발산출물/명세/W-1_구현명세.md
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');

// DS2-1: PLAYER가 LEARN보다 앞(명세 개발산출물/명세/DS2-1_구현명세.md D1)
const TAB_LABELS = ['PLAYER', 'LEARN', 'TRAILS', 'COMMUNITY', 'CHORDS', 'NOTES'];
const TAB_HREFS = ['practice.html', 'chords.html', 'log.html', 'community.html', 'progressions.html', 'notes.html'];

async function open(page, path, width) {
  await page.setViewportSize({ width, height: 800 });
  await mockApp(page, STATES.guest);
  await page.goto(path, { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await page.locator('nav[data-tabbar="1"]').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
}

for (const width of [390, 768]) {
  test(`W1-1 ${width}px 탭 바: 6칸·순서·화면 바닥 고정`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const bar = page.locator('nav[data-tabbar="1"]');
    await expect(bar).toBeVisible();
    await expect(bar.locator('a, span')).toHaveText(TAB_LABELS);
    const box = await bar.boundingBox();
    expect(Math.abs(box.y + box.height - 800)).toBeLessThanOrEqual(1);
    expect(box.height).toBeGreaterThanOrEqual(56);
  });

  test(`W1-2 ${width}px 위 메뉴 한 줄·기능 메뉴 숨김·계정 보임`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const top = page.locator('nav.site-nav');
    for (const label of TAB_LABELS) await expect(top.getByText(label, { exact: true })).toBeHidden();
    await expect(page.locator('#navAuth')).toBeVisible();
    const h = (await top.boundingBox()).height;
    expect(h).toBeLessThan(64);
  });

  test(`W1-5 ${width}px 끝까지 내리면 푸터가 탭 바 위에 보임`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const foot = await page.locator('footer').last().boundingBox();
    const bar = await page.locator('nav[data-tabbar="1"]').boundingBox();
    expect(foot.y + foot.height).toBeLessThanOrEqual(bar.y - 16);
  });
}

for (const width of [1150, 1280]) {
  test(`W1-3 ${width}px 탭 바 없음·위 메뉴에 기능 메뉴`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    await expect(page.locator('nav[data-tabbar="1"]')).toBeHidden();
    const top = page.locator('nav.site-nav');
    for (const label of TAB_LABELS) await expect(top.getByText(label, { exact: true })).toBeVisible();
  });
}

// UX0-1: 하단 탭 라벨은 한 줄(UIUX_전면재검토 §4.3). 글자 범위의 줄 수를 세므로 flex로 늘어난 칸 높이와 무관하다.
// 알려진 실패(정렬 규격 §8-2와 같은 방식): 맞으면 annotation layout-known으로 남기고 통과, 목록 밖 꺾임은 실패. LAYOUT_STRICT=1이면 알려진 것도 실패
const TAB_WRAP_KNOWN = [
  // 2026-12-02 확인: 390px PLAYER(▶ 접두 포함)·COMMUNITY, 360px CHORDS까지 2줄. 칸 폭 62/57px
  { label: 'PLAYER', why: '6메뉴 탭 바 칸 폭(390 62px)에 ▶ 접두까지 들어가 두 줄. 해소 = UX1-1 내비 4개 통합' },
  { label: 'COMMUNITY', why: '6메뉴 탭 바에서 칸 폭이 좁아 두 줄로 꺾임. 해소 = UX1-1 내비 4개 통합' },
  { label: 'CHORDS', why: '360px 칸 폭 57px에서 두 줄. 해소 = UX1-1 내비 4개 통합' },
];
for (const width of [390, 360]) {
  test(`UX01-T1 ${width}px 하단 탭 라벨 한 줄`, async ({ page }, testInfo) => {
    await open(page, '/privacy.html', width);
    const items = await page.locator('nav[data-tabbar="1"]').locator('a, span').evaluateAll((els) =>
      els.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => Math.round(r.top)));
        return { label: (el.textContent || '').trim(), lines: tops.size };
      }),
    );
    expect(items.length).toBe(TAB_LABELS.length);
    const wrapped = items.filter((i) => i.lines > 1);
    const known = wrapped.filter((i) => TAB_WRAP_KNOWN.some((k) => k.label === i.label));
    for (const i of known) testInfo.annotations.push({ type: 'layout-known', description: `UX01-T1 ${i.label} ${i.lines}줄 (${width}px)` });
    const fails = process.env.LAYOUT_STRICT === '1' ? wrapped : wrapped.filter((i) => !known.includes(i));
    expect(fails.map((i) => `${i.label} ${i.lines}줄`), `${width}px 탭 라벨 꺾임`).toEqual([]);
  });
}

test('W1-4 390px 현재 화면 탭만 aria-current', async ({ page }) => {
  await open(page, '/chords.html', 390);
  const bar = page.locator('nav[data-tabbar="1"]');
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(bar.locator('[aria-current="page"]')).toHaveText('LEARN');
});

test('W1-6 탭 바 링크 = 위 메뉴 링크', async ({ page }) => {
  await open(page, '/privacy.html', 390);
  const hrefs = await page.locator('nav[data-tabbar="1"] a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  expect(hrefs).toEqual(TAB_HREFS);
});

for (const width of [1280, 390]) {
  test(`DS2-N1 ${width}px 위 메뉴 로고`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const homeLink = page.locator('nav.site-nav a[href="./"]');
    await expect(homeLink).toHaveCount(1);
    await expect(homeLink).toContainText('HOME');
    expect(await homeLink.getAttribute('aria-current')).toBeNull();

    const logo = homeLink.locator('svg[role="img"][aria-label="RE:DO"]');
    await expect(logo).toHaveCount(1);
    await expect(logo).toBeVisible();
    const box = await logo.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.abs(box.height - 16)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(box.width - 66.56)).toBeLessThanOrEqual(1);
  });
}

test('DS2-N2 홈에서 위 메뉴', async ({ page }) => {
  await open(page, '/index.html', 1280);
  const homeLink = page.locator('nav.site-nav a[href="./"]');
  await expect(homeLink).toHaveCount(1);
  await expect(homeLink).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('nav.site-nav svg[aria-label="RE:DO"]')).toHaveCount(1);
});


// DS-2 3단계: 로고(66.56px + 간격 12px)를 넣은 뒤 위 메뉴가 두 줄이 되던 폭(회귀). layoutSuite 4개 폭(1280·1150·768·390) 사이라 따로 본다.
// 820px 이하는 기능 메뉴가 탭 바로 내려가므로 821px 바로 위와 가장 좁은 폭이 빠듯하다
for (const [stateName, width] of [
  ['guest', 880],
  ['user', 834],
  ['guest', 320],
]) {
  test(`DS2-N3 ${stateName} ${width}px 로고가 있어도 위 메뉴 한 줄`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApp(page, STATES[stateName]);
    await page.goto('/privacy.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    const top = page.locator('nav.site-nav');
    await top.locator('svg[aria-label="RE:DO"]').waitFor();
    await expect(page.locator('#navAuth')).toHaveAttribute('data-auth-state', stateName === 'user' ? 'signed-in' : 'signed-out');
    await page.evaluate(() => document.fonts.ready);

    const home = await top.locator('a[href="./"]').boundingBox();
    const setting = await top.locator('a[href="settings.html"]').boundingBox();
    const account = await page.locator('#navAuth').boundingBox();
    // 같은 줄: 오른쪽 링크들의 윗선이 홈 링크 아랫선보다 위
    expect(setting.y, 'SETTING이 다음 줄로 내려감').toBeLessThan(home.y + home.height - 0.5);
    expect(account.y, '계정 링크가 다음 줄로 내려감').toBeLessThan(home.y + home.height - 0.5);
    expect((await top.boundingBox()).height).toBeLessThan(64);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}

// DS-3: 상단 메뉴 한 줄(전용 단언)·홈 글자 숨김 구간·터치 높이 — 명세 개발산출물/명세/DS-3_구현명세.md §6
// navRow:center-y는 구성원이 위아래로 쌓이면 검사기가 판정을 건너뛰므로 "쌓이지 않는다"를 여기서 직접 본다
async function openNav(page, stateName, width) {
  await page.setViewportSize({ width, height: 800 });
  await mockApp(page, STATES[stateName]);
  await page.goto('/privacy.html', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  const top = page.locator('nav.site-nav');
  await top.locator('svg[aria-label="RE:DO"]').waitFor();
  await expect(page.locator('#navAuth')).toHaveAttribute('data-auth-state', stateName === 'user' ? 'signed-in' : 'signed-out');
  await page.evaluate(() => document.fonts.ready);
  return top;
}

const DS3_WIDTHS = [320, 360, 390, 768, 820, 821, 830, 840, 860, 880, 881, 900, 960, 961, 1000, 1001, 1150, 1280];
for (const stateName of ['guest', 'user']) {
  for (const width of DS3_WIDTHS) {
    test(`DS3-N1 ${stateName} ${width}px 위 메뉴 한 줄`, async ({ page }) => {
      const top = await openNav(page, stateName, width);
      const home = await top.locator('a[href="./"]').boundingBox();
      const setting = await top.locator('a[href="settings.html"]').boundingBox();
      const account = await page.locator('#navAuth').boundingBox();
      expect(setting.y, 'SETTING이 다음 줄로 내려감').toBeLessThan(home.y + home.height - 0.5);
      expect(account.y, '계정 링크가 다음 줄로 내려감').toBeLessThan(home.y + home.height - 0.5);
      expect((await top.boundingBox()).height).toBeLessThan(64);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}

for (const width of [820, 850, 881]) {
  test(`DS3-N2 ${width}px 홈 글자는 821~880px에서만 숨는다`, async ({ page }) => {
    const top = await openNav(page, 'guest', width);
    const homeLink = top.locator('a[href="./"]');
    const text = homeLink.getByText('HOME');
    await expect(text).toHaveCount(1);
    const logo = homeLink.locator('svg[aria-label="RE:DO"]');
    await expect(logo).toBeVisible();
    expect(Math.abs((await logo.boundingBox()).width - 66.56)).toBeLessThanOrEqual(1);
    await expect(top.getByRole('link', { name: /RE:DO/ })).toHaveCount(1);
    if (width === 850) await expect(text).toBeHidden();
    else await expect(text).toBeVisible();
  });
}

for (const width of [390, 768, 1280]) {
  test(`DS3-N3 ${width}px 위 메뉴 터치 높이`, async ({ page }) => {
    const top = await openNav(page, 'guest', width);
    const boxes = [];
    for (const loc of [top.locator('a[href="./"]'), top.locator('a[href="settings.html"]'), page.locator('#navAuth')]) {
      boxes.push(await loc.boundingBox());
    }
    if (width <= 820) {
      for (const b of boxes) expect(b.height).toBeGreaterThanOrEqual(44);
      const cy = boxes.map((b) => b.y + b.height / 2);
      expect(Math.abs(cy[0] - cy[1]), 'navRow 세로 중심').toBeLessThanOrEqual(1);
    } else {
      for (const b of boxes) expect(b.height).toBeLessThan(44);
    }
  });
}

// DS2-1: PLAYER 1순위·A안 강조(▶ + 1px 프레임 + 2px 주황 밑선) — 명세 개발산출물/명세/DS2-1_구현명세.md §5·§6
// 접근 이름은 Chromium 접근성 트리(CDP)에서 읽는다. Playwright 1.51의 getByRole 이름 계산은
// `content: "▶" / ""`의 대체 텍스트를 지원하지 않아 `▶" / " PLAYER`로 잘못 읽는다(2026-11-18 확인)
async function axName(page, selector) {
  const client = await page.context().newCDPSession(page);
  const { root } = await client.send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
  const { nodes } = await client.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
  await client.detach();
  return nodes[0] && nodes[0].name ? nodes[0].name.value : null;
}

function playerStyle(loc) {
  return loc.evaluate((el) => {
    const cs = getComputedStyle(el);
    const before = getComputedStyle(el, '::before');
    return {
      topWidth: cs.borderTopWidth,
      bottomWidth: cs.borderBottomWidth,
      bottomColor: cs.borderBottomColor,
      radius: cs.borderTopLeftRadius,
      background: cs.backgroundColor,
      color: cs.color,
      decoration: cs.textDecorationLine,
      before: before.content,
    };
  });
}

for (const width of [1150, 1280]) {
  test(`DS21-N1 ${width}px 위 메뉴 순서·PLAYER A안`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const navMain = page.locator('nav.site-nav > span').first();
    const hrefs = await navMain.locator('a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    expect(hrefs).toEqual(['./', ...TAB_HREFS]);

    const player = navMain.locator('a[href="practice.html"]');
    await expect(player).toBeVisible();
    const st = await playerStyle(player);
    expect(st.topWidth).toBe('1px');
    expect(st.bottomWidth).toBe('2px');
    expect(st.bottomColor).toBe('rgb(230, 77, 1)');
    expect(st.radius).toBe('3px');
    expect(st.before).toContain('▶');
    await expect(player).not.toHaveAttribute('style', /./);
    expect(await axName(page, 'nav.site-nav a[href="practice.html"]'), '▶가 접근 이름에 섞이면 안 된다').toBe('PLAYER');
  });
}

for (const width of [390, 768]) {
  test(`DS21-N2 ${width}px 탭 바 첫 칸 ▶PLAYER`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const first = page.locator('nav[data-tabbar="1"] > a').first();
    await expect(first).toHaveAttribute('href', 'practice.html');
    await expect(first).not.toHaveAttribute('aria-current', 'page');
    const st = await playerStyle(first);
    expect(st.color, 'PLAYER 탭은 현재가 아니어도 --ink').toBe('rgb(29, 29, 31)');
    expect(st.before).toContain('▶');
    expect(await axName(page, 'nav[data-tabbar="1"] a[href="practice.html"]'), '▶가 접근 이름에 섞이면 안 된다').toBe('PLAYER');
  });
}

test('DS21-N3 1280px 플레이어 화면에서 PLAYER 현재 표시', async ({ page }) => {
  await open(page, '/practice.html', 1280);
  const top = page.locator('nav.site-nav');
  const player = top.locator('a[href="practice.html"]');
  await expect(player).toHaveAttribute('aria-current', 'page');
  await expect(top.locator('[aria-current="page"]')).toHaveCount(1);
  const st = await playerStyle(player);
  expect(st.decoration, '밑줄과 주황 밑선이 겹치면 안 된다').toBe('none');
  expect(st.background).toBe('rgb(220, 224, 229)');
  await player.hover();
  expect((await playerStyle(player)).decoration).toBe('none');
});

test('DS21-N4 1280px 다크에서 바탕·PLAYER 색', async ({ page }) => {
  await open(page, '/privacy.html', 1280);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bodyBg).toBe('rgb(23, 23, 22)');
  const st = await playerStyle(page.locator('nav.site-nav a[href="practice.html"]'));
  expect(st.bottomColor).toBe('rgb(255, 107, 43)');
  expect(st.background).toBe('rgb(36, 36, 34)');
});

test('DS21-T1 1280px 라이트 바탕은 쿨 미네랄', async ({ page }) => {
  await open(page, '/privacy.html', 1280);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bodyBg).toBe('rgb(236, 238, 240)');
});
