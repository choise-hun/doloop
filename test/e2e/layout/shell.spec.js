// W-1: 하단 탭 바(≤820px)·위 메뉴 한 줄 — 명세 개발산출물/명세/W-1_구현명세.md
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');

// UX1-1·PX-1: 상단 메뉴와 하단 탭은 같은 목적지를 표시한다.
const TAB_LABELS = ['PLAYER', 'PRACTICE', 'TRAILS', 'FEED', 'NOTES'];
const TAB_HREFS = ['practice.html', 'chords.html', 'log.html', 'community.html', 'notes.html'];

async function open(page, path, width) {
  await page.setViewportSize({ width, height: 800 });
  await mockApp(page, STATES.guest);
  await page.goto(path, { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await page.locator('nav[data-tabbar="1"]').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
}

for (const width of [390, 768]) {
  test(`W1-1 ${width}px 탭 바: 5칸·순서·화면 바닥 고정`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const bar = page.locator('nav[data-tabbar="1"]');
    await expect(bar).toBeVisible();
    await expect(bar.locator(':scope > a')).toHaveText(TAB_LABELS);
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

for (const width of [320, 360, 390]) {
  test(`UX01-T1 ${width}px 하단 탭 라벨 한 줄`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const tabs = page.locator('[data-tabbar] > a');
    await expect(tabs).toHaveText(TAB_LABELS);
    await expect(tabs.locator('svg[aria-hidden="true"]')).toHaveCount(5);
    const items = await tabs.locator('span').evaluateAll((labels) => labels.map((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      return { lines: tops.size, fits: label.getBoundingClientRect().width <= label.parentElement.clientWidth };
    }));
    expect(items).toEqual(TAB_LABELS.map(() => ({ lines: 1, fits: true })));
  });
}

for (const [path, label] of [['chords.html', 'PRACTICE'], ['progressions.html', 'NOTES']]) {
  test(`W1-4 ${path}의 상위 메뉴에 aria-current 표시`, async ({ page }) => {
    await open(page, '/' + path, 390);
    for (const nav of ['.site-nav', '[data-tabbar]']) {
      const current = page.locator(`${nav} [aria-current="page"]`);
      await expect(current).toHaveCount(1);
      await expect(current.locator('span').first()).toHaveText(label);
    }
  });
}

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
    await expect(homeLink).toHaveAccessibleName('RE:DO 홈');
    await expect(homeLink).toHaveText('');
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
    // 같은 줄: 오른쪽 컨트롤들의 윗선이 홈 링크 아랫선보다 위(UR2-1: 로그인은 업로드·검색·계정)
    for (const [name, box] of await rightBoxes(page, stateName)) {
      expect(box.y, `${name}이 다음 줄로 내려감`).toBeLessThan(home.y + home.height - 0.5);
    }
    expect((await top.boundingBox()).height).toBeLessThan(64);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}

/** UR2-1: 상단 우측 컨트롤 — 비로그인 설정 톱니·LOGIN, 로그인 업로드·검색·계정 메뉴 */
async function rightBoxes(page, stateName) {
  const sel = stateName === 'user'
    ? ['#navUploadBtn', '#navSearchBtn', '#navAuth']
    : ['nav.site-nav a[href="settings.html"]', '#navAuth'];
  const out = [];
  for (const s of sel) out.push([s, await page.locator(s).boundingBox()]);
  return out;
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
      for (const [name, box] of await rightBoxes(page, stateName)) {
        expect(box.y, `${name}이 다음 줄로 내려감`).toBeLessThan(home.y + home.height - 0.5);
      }
      if (stateName === 'user') await expect(top.locator('.links > a[href="settings.html"]')).toHaveCount(0);
      expect((await top.boundingBox()).height).toBeLessThan(64);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}

for (const width of [820, 850, 881]) {
  test(`DS3-N2 ${width}px 홈 링크에 로고만 표시`, async ({ page }) => {
    const top = await openNav(page, 'guest', width);
    const homeLink = top.locator('a[href="./"]');
    await expect(homeLink).toHaveText('');
    const logo = homeLink.locator('svg[aria-label="RE:DO"]');
    await expect(logo).toBeVisible();
    expect(Math.abs((await logo.boundingBox()).width - 66.56)).toBeLessThanOrEqual(1);
    await expect(top.getByRole('link', { name: /RE:DO/ })).toHaveCount(1);
  });
}

for (const width of [390, 768, 1280]) {
  test(`DS3-N3 ${width}px 위 메뉴 터치 높이`, async ({ page }) => {
    const top = await openNav(page, 'guest', width);
    const settings = top.locator('a[href="settings.html"]');
    await expect(settings).toHaveAccessibleName('설정');
    await expect(settings).toHaveAttribute('title', '설정');
    await expect(settings.locator('svg')).toBeVisible();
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
  test(`DS21-N1 ${width}px 위 메뉴 순서·PLAYER 검정 글자(UR2-1)`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const navMain = page.locator('nav.site-nav > span').first();
    const hrefs = await navMain.locator('a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    expect(hrefs).toEqual(['./', ...TAB_HREFS]);

    const player = navMain.locator('a[href="practice.html"]');
    await expect(player).toBeVisible();
    const st = await playerStyle(player);
    // UR2-1(2026-12-10 요구 §2.2-1): 상자 없이 다른 메뉴와 같은 검정 글자, ▶ 없음
    expect(st.topWidth).toBe('0px');
    expect(st.bottomWidth).toBe('0px');
    expect(st.background).toBe('rgba(0, 0, 0, 0)');
    expect(st.color).toBe((await playerStyle(navMain.locator('a[href="log.html"]'))).color);
    expect(st.before).toBe('none');
    // NOTES BETA 필 제거
    await expect(navMain.locator('[data-beta]')).toHaveCount(0);
    await expect(player).not.toHaveAttribute('style', /./);
    expect(await axName(page, 'nav.site-nav a[href="practice.html"]'), '▶가 접근 이름에 섞이면 안 된다').toBe('PLAYER');
  });
}

for (const width of [390, 768]) {
  test(`DS21-N2 ${width}px 탭 바 첫 칸 PLAYER 아이콘`, async ({ page }) => {
    await open(page, '/privacy.html', width);
    const first = page.locator('nav[data-tabbar="1"] > a').first();
    await expect(first).toHaveAttribute('href', 'practice.html');
    await expect(first).not.toHaveAttribute('aria-current', 'page');
    const st = await playerStyle(first);
    expect(st.color, 'PLAYER 탭은 현재가 아니어도 --ink').toBe('rgb(29, 29, 31)');
    expect(st.before).toBe('none');
    await expect(first.locator('svg[aria-hidden="true"]')).toBeVisible();
    expect(await axName(page, 'nav[data-tabbar="1"] a[href="practice.html"]'), '▶가 접근 이름에 섞이면 안 된다').toBe('PLAYER');
  });
}

test('DS21-N3 1280px 플레이어 화면에서 PLAYER 현재 표시', async ({ page }) => {
  await open(page, '/practice.html', 1280);
  const top = page.locator('nav.site-nav');
  const player = top.locator('a[href="practice.html"]');
  await expect(player).toHaveAttribute('aria-current', 'page');
  await expect(top.locator('[aria-current="page"]')).toHaveCount(1);
  // UR-1: 현재 위치는 다른 메뉴처럼 밑줄(상자·배경 없음)
  const st = await playerStyle(player);
  expect(st.decoration).toBe('underline');
  expect(st.background).toBe('rgba(0, 0, 0, 0)');
});

test('DS21-N4 1280px 다크에서 바탕·PLAYER 색', async ({ page }) => {
  await open(page, '/privacy.html', 1280);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bodyBg).toBe('rgb(23, 23, 22)');
  const st = await playerStyle(page.locator('nav.site-nav a[href="practice.html"]'));
  // UR2-1: 다크에서도 다른 메뉴와 같은 글자색
  expect(st.color).toBe((await playerStyle(page.locator('nav.site-nav a[href="log.html"]'))).color);
  expect(st.background).toBe('rgba(0, 0, 0, 0)');
});

test('DS21-T1 1280px 라이트 바탕은 쿨 미네랄', async ({ page }) => {
  await open(page, '/privacy.html', 1280);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bodyBg).toBe('rgb(236, 238, 240)');
});

// UR2-1 상단 우측 통합 내비 — 개발산출물/명세/UR2_구현명세.md §3.1·§7 (UR2N-01·03·10)
for (const stateName of ['guest', 'user']) {
  test(`UR2N-01 ${stateName} 1280px PLAYER 메뉴 = TRAILS 글자색, ▶ 없음`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockApp(page, STATES[stateName]);
    await page.goto('/practice.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    const navMain = page.locator('nav.site-nav > span').first();
    const player = await playerStyle(navMain.locator('a[href="practice.html"]'));
    const trails = await playerStyle(navMain.locator('a[href="log.html"]'));
    expect(player.color).toBe(trails.color);
    expect(player.before).toBe('none');
  });
}

for (const width of [390, 768]) {
  test(`UR2N-03 user ${width}px 업로드·검색·계정 44×44·세로 가운데·한 줄`, async ({ page }) => {
    const top = await openNav(page, 'user', width);
    const boxes = (await rightBoxes(page, 'user')).map(([, b]) => b);
    for (const b of boxes) {
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    const cy = boxes.map((b) => b.y + b.height / 2);
    expect(Math.max(...cy) - Math.min(...cy), '세로 중심 차').toBeLessThanOrEqual(1);
    expect(boxes[0].x).toBeLessThan(boxes[1].x);
    expect(boxes[1].x).toBeLessThan(boxes[2].x);
    expect((await top.boundingBox()).height).toBeLessThan(64);
  });
}

async function noOverflowX(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const width of [1280, 768, 390, 360]) {
  for (const theme of ['light', 'dark']) {
    test(`UR2N-10 user ${width}px ${theme} 세 패널이 뷰포트 안`, async ({ page }) => {
      await openNav(page, 'user', width);
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      const vw = width;
      for (const [btn, panel] of [['#navUploadBtn', '#navUploadMenu'], ['#navSearchBtn', '#globalSearch'], ['#navAuth', '#navProfileMenu']]) {
        await page.locator(btn).click();
        await expect(page.locator(panel)).toBeVisible();
        const box = await page.locator(panel).boundingBox();
        expect(box.x, `${panel} 왼쪽`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${panel} 오른쪽`).toBeLessThanOrEqual(vw + 0.5);
        expect(await noOverflowX(page), `${panel} 가로 넘침`).toBeLessThanOrEqual(0);
        await page.keyboard.press('Escape');
        await expect(page.locator(panel)).toBeHidden();
      }
    });
  }
}

test('UR2N-10 user 768×600 검색 패널 결과 스크롤·하단 탭 바 안 가림', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 600 });
  const songs = Array.from({ length: 5 }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000030${i}`, title: `Autumn ${i}`, artist: 'A', status: '연습 중', statusCode: 'practicing',
    videoId: `autumnvid0${i}`, pos: 0, a: null, b: null, rate: 1, lastDate: null, memo: '', totalSeconds: 0, resumeUrl: '',
  }));
  const docs = Array.from({ length: 5 }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000040${i}`, kind: 'document', title: `Autumn note ${i}`, folderId: null, rev: 1,
    fileCount: 0, firstFile: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
  }));
  await mockApp(page, { ...STATES.user, songs, routes: [
    [(url) => url.pathname === '/api/v1/note-docs', (route) => route.fulfill({ json: { docs } })],
    [(url) => url.pathname === '/api/v1/community/folders/search', (route) => route.fulfill({ json: { results: [], next: null } })],
  ] });
  await page.goto('/privacy.html', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await page.locator('#navSearchBtn').click();
  await page.locator('#globalSearchInput').fill('autumn');
  await expect(page.locator('#globalSearchStatus')).toHaveText('10건 찾음');
  const panel = await page.locator('#globalSearch').boundingBox();
  const bar = await page.locator('nav[data-tabbar="1"]').boundingBox();
  expect(panel.y + panel.height, '하단 탭 바를 가림').toBeLessThanOrEqual(bar.y + 0.5);
  const scroll = await page.locator('#globalSearch > div:last-child').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, oy: getComputedStyle(el).overflowY }));
  expect(scroll.oy).toBe('auto');
  expect(scroll.sh, '결과가 패널 안에서 스크롤된다').toBeGreaterThan(scroll.ch);
});
