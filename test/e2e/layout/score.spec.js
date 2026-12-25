// SC-3 악보 연습 화면 정렬 검사: 마디 편집 화면(score.html)·박자·템포 탭·PLAYER SCORES 카드(빈 상태·악보 있음) × 4폭 + 다크
// 규격: 개발산출물/프론트_정렬규격.md · 화면 계약: 개발산출물/명세/화면계약_악보연습.md
'use strict';
const { test, expect } = require('@playwright/test');
const { layoutSuite } = require('../support/layout-check');
const { STATES, mockApp } = require('../support/mock-app');
const { scoreServer, meScores, seedLayout, ytRoute } = require('../support/score');
const { FIXTURES } = require('../support/mock-app');

const server = scoreServer();
const score = server.state.make({ title: '샘플 악보', layout: seedLayout(), status: 'ready', rev: 5, pageCount: 2 });
const blank = scoreServer();
const mock = (srv) => ({
  ...STATES.user, me: meScores(true),
  routes: [
    [(url) => url.hostname === 'fonts.googleapis.com', (route) => route.fulfill({ contentType: 'text/css', body: '' })],
    ...srv.routes,
  ],
});

layoutSuite({
  name: 'score-editor',
  path: `/score.html?id=${score.id}`,
  states: [{ name: 'editor', mock: mock(server) }],
  dark: 'editor',
  ready: async (page) => {
    await expect(page.locator('#scorePaper[data-page="1"]')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('#scorePaper canvas')).toBeVisible();
    // 쪽 그림이 실제로 그려질 때까지(흰 바탕이 아닌 픽셀이 생길 때까지) 기다린다
    await expect.poll(() => page.locator('#scorePaper canvas').evaluate((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 128) return true;
      return false;
    })).toBe(true);
  },
});

layoutSuite({
  name: 'score-tempo',
  path: `/score.html?id=${score.id}&tab=tempo`,
  states: [{ name: 'tempo', mock: mock(server) }],
  ready: async (page) => { await expect(page.locator('#scoreTempoPanel')).toBeVisible({ timeout: 20000 }); },
});

layoutSuite({
  name: 'score-card',
  path: '/practice.html?view=score',
  states: [{ name: 'empty', mock: mock(blank) }],
  dark: 'empty',
  ready: async (page) => { await expect(page.locator('#scoreUploadBtn')).toBeVisible({ timeout: 20000 }); },
});

layoutSuite({
  name: 'score-card',
  path: `/practice.html?view=score&score=${score.id}`,
  states: [{ name: 'ready', mock: mock(server) }],
  ready: async (page) => {
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
  },
});

// ---- SC-4: PLAYER SCORES 탭 연습 본문(곡이 열린 상태, 영상은 YT 스텁) ----
const practiceMock = (srv) => ({ ...mock(srv), songs: FIXTURES.longSongs(3), routes: [...mock(srv).routes, ytRoute] });
const cardReady = async (page) => {
  await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
  await expect(page.locator('#scoreStrip canvas[data-state="ready"]').last()).toBeAttached({ timeout: 20000 });
};
const PRACTICE_PATH = `/practice.html?v=jNQXAC9IVRw&view=score&score=${score.id}`;

layoutSuite({
  name: 'score-practice',
  path: PRACTICE_PATH,
  states: [{ name: 'metronome', mock: practiceMock(server) }],
  dark: 'metronome',
  ready: async (page) => { await cardReady(page); await page.locator('#scoreNext2').click(); },
});

layoutSuite({
  name: 'score-practice',
  path: PRACTICE_PATH,
  states: [{ name: 'sync', mock: practiceMock(server) }],
  ready: async (page) => {
    await cardReady(page);
    await page.locator('#scoreMode-sync').click();
    await page.evaluate(() => { window.__ytTime = 12.5; });
    await page.locator('#scoreMark').click();
    await expect(page.locator('#scoreStatus')).toContainText('맞춤점 1개');
  },
});

layoutSuite({
  name: 'score-practice',
  path: PRACTICE_PATH,
  states: [{ name: 'menu', mock: practiceMock(server) }],
  ready: async (page) => {
    await cardReady(page);
    await page.getByRole('button', { name: '더 보기' }).click();
    await expect(page.getByRole('button', { name: /NOTES에도 저장/ })).toBeVisible();
  },
});

layoutSuite({
  name: 'score-fix',
  path: PRACTICE_PATH,
  states: [{ name: 'dialog', mock: practiceMock(server) }],
  dark: 'dialog',
  ready: async (page) => {
    await cardReady(page);
    await page.locator('#scoreFixBtn').click();
    await expect(page.locator('#scoreFixDialog')).toBeVisible();
    await expect(page.locator('#scoreFixSystem canvas')).toBeVisible();
    await expect.poll(() => page.locator('#scoreFixSystem canvas').evaluate((c) => c.width > 10)).toBe(true);
  },
});

// DC-3b: 저장한 구간이 있는 마디 구간 시트와 이름 창
const sectionServer = scoreServer();
const sectionScore = sectionServer.state.make({ title: '샘플 악보', layout: seedLayout(), status: 'ready', rev: 5, pageCount: 2 });
sectionServer.state.links.set(FIXTURES.longSongs(3)[0].id, { scoreId: sectionScore.id, anchors: [], rev: 1, updatedAt: '', sections: [
  { id: '00000000-0000-4000-8000-000000009001', name: '인트로', startMeasureId: 'ma1', endMeasureId: 'ma2' },
  { id: '00000000-0000-4000-8000-000000009002', name: '이름이 아주 길어서 한 줄에 다 들어가지 않는 솔로 코러스 두 번째 반복 구간', startMeasureId: 'mb1', endMeasureId: 'mb3' },
] });
const openSections = async (page) => {
  await cardReady(page);
  await page.locator('#nextSectionBtn').click();
  await page.locator('#nextSectionBtn').click();
  await page.locator('#scoreMeasureCell').click();
  await page.getByRole('button', { name: '끝 마디 앞으로' }).click();
  await expect(page.locator('#scoreSectionUpdate')).toBeVisible();
};

layoutSuite({
  name: 'score-sections',
  path: '/practice.html?v=jNQXAC9IVRw&view=score',
  states: [{ name: 'sheet', mock: practiceMock(sectionServer) }],
  dark: 'sheet',
  ready: openSections,
});

layoutSuite({
  name: 'score-sections',
  path: '/practice.html?v=jNQXAC9IVRw&view=score',
  states: [{ name: 'name', mock: practiceMock(sectionServer) }],
  ready: async (page) => { await openSections(page); await page.locator('#scoreSectionNew').click(); await expect(page.locator('#sectionDialogInput')).toBeFocused(); },
});

layoutSuite({
  name: 'player-head',
  path: '/practice.html',
  states: [{ name: 'empty-search', mock: practiceMock(blank) }],
  dark: 'empty-search',
  ready: async (page) => { await page.locator('#libBtn').click(); await expect(page.locator('#urlInput')).toBeVisible(); },
});

layoutSuite({
  name: 'player-head',
  path: '/practice.html?v=jNQXAC9IVRw',
  states: [{ name: 'video', mock: practiceMock(blank) }],
  ready: async (page) => { await expect(page.locator('#songTitleBtn')).toBeVisible({ timeout: 20000 }); },
});

// ---- DC-3a: 배치 — 계약 화면계약_악보연습.md §7.2 ----
const PARTS = { score: '#scorePanel', video: '#videoBox', transport: '#playerTransport', cells: '#scoreCells' };
const partBoxes = (page) => page.evaluate((parts) => Object.fromEntries(Object.entries(parts).map(([name, sel]) => {
  const r = document.querySelector(sel).getBoundingClientRect();
  return [name, { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }];
})), PARTS);

for (const width of [360, 390, 768, 960]) {
  test(`DC3 SCORES ${width}px: 영상 → 악보 → 계기판 → 조작줄, 조작 버튼은 겹치지 않고 44px 이상`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, practiceMock(server));
    await page.goto(PRACTICE_PATH);
    await cardReady(page);
    const g = await partBoxes(page);
    expect(g.video.b).toBeLessThanOrEqual(g.score.t + 1);
    expect(g.score.b).toBeLessThanOrEqual(g.cells.t + 1);
    expect(g.cells.b).toBeLessThanOrEqual(g.transport.t + 1);
    await expectKeysApart(page);
  });
}

for (const width of [1000, 1150, 1280, 1600]) {
  test(`DC3 SCORES ${width}px: 왼쪽 악보, 오른쪽 영상 → 조작줄 → 계기판, 버튼 겹침 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, practiceMock(server));
    await page.goto(PRACTICE_PATH);
    await cardReady(page);
    const g = await partBoxes(page);
    expect(g.score.r).toBeLessThan(g.video.l);
    expect(Math.abs(g.score.t - g.video.t)).toBeLessThanOrEqual(1);
    expect(g.score.w / g.video.w).toBeGreaterThan(1.4);
    expect(g.video.b).toBeLessThanOrEqual(g.transport.t + 1);
    expect(g.transport.b).toBeLessThanOrEqual(g.cells.t + 1);
    await expectKeysApart(page);
  });
}

test('DC3 SCORES 크게 보기: 악보가 위 전체 폭, 아래 왼쪽 영상 · 오른쪽 조작줄과 계기판', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => localStorage.setItem('ulp:playerWide', '1'));
  await mockApp(page, practiceMock(server));
  await page.goto(PRACTICE_PATH);
  await cardReady(page);
  const g = await partBoxes(page);
  expect(g.score.b).toBeLessThanOrEqual(g.video.t + 1);
  expect(g.score.w).toBeGreaterThan(g.video.w * 1.4);
  expect(g.video.r).toBeLessThan(g.transport.l);
  expect(g.transport.b).toBeLessThanOrEqual(g.cells.t + 1);
});

async function expectKeysApart(page) {
  const keys = await page.evaluate(() => ['startBtn', 'scorePrev', 'playBtn', 'scoreNext2', 'nextSectionBtn', 'recBtn']
    .map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { id, l: r.left, r: r.right, w: r.width, h: r.height }; }));
  for (const [i, key] of keys.entries()) {
    expect(Math.min(key.w, key.h), key.id).toBeGreaterThanOrEqual(44);
    if (i > 0) expect(key.l, key.id).toBeGreaterThanOrEqual(keys[i - 1].r - 0.5);
  }
}

for (const lang of ['ko', 'en', 'ja']) {
  test(`DC3 SCORES 360px ${lang}: 카드 머리가 화면 밖으로 나가지 않는다`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('ulp:lang', value), lang);
    await page.setViewportSize({ width: 360, height: 740 });
    await mockApp(page, practiceMock(server));
    await page.goto(PRACTICE_PATH);
    await cardReady(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const right = await page.locator('#scoreMoreBtn').evaluate((el) => el.getBoundingClientRect().right);
    expect(right).toBeLessThanOrEqual(360);
  });
}
