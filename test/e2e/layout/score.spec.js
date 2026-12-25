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
    await expect(page.locator('#scorePanel')).toContainText('마디', { timeout: 20000 });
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
  ready: async (page) => { await cardReady(page); await page.locator('#fwdBtn').click(); },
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
    await expect(page.locator('#scoreNudgeLater')).toBeVisible();
  },
});

layoutSuite({
  name: 'score-practice',
  path: PRACTICE_PATH,
  states: [{ name: 'menu', mock: practiceMock(server) }],
  ready: async (page) => {
    await cardReady(page);
    await page.getByRole('button', { name: '더 보기' }).click();
    await expect(page.getByRole('menuitem', { name: /NOTES에도 저장/ })).toBeVisible();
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

// ---- SC-5: SCORES 탭 데스크탑 배치 — TAB 띠 맨 위 가로 전체, 아래 왼쪽 두 카드와 오른쪽 영상의 세로를 맞춘다 ----
for (const wide of [false, true]) {
  for (const width of [1280, 1600]) {
    test(`SC5 SCORES 배치 ${width}px ${wide ? '크게 보기' : '기본 보기'}: 띠 위·왼쪽 카드 합과 영상 하단 일치`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.addInitScript((on) => { try { localStorage.setItem('ulp:playerWide', on ? '1' : '0'); } catch { /* 무시 */ } }, wide);
      await mockApp(page, practiceMock(server));
      await page.goto(PRACTICE_PATH);
      await cardReady(page);
      const g = await page.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; };
        const main = document.querySelector('[data-view="score"]');
        const kids = [...main.children].map((c) => ({ cls: c.className, ...box(c) }));
        return { main: box(main), strip: box(document.getElementById('scoreStrip')), video: box(document.getElementById('videoBox')), kids };
      });
      const stage = g.kids.find((k) => /ppStage/.test(k.cls));
      const actions = g.kids.find((k) => /ppActions/.test(k.cls));
      const side = g.kids.find((k) => /ppSide/.test(k.cls));
      // 띠는 맨 위, 가로 전체
      expect(g.strip.t).toBeLessThan(actions.t);
      expect(g.strip.w).toBeGreaterThan(g.main.w - 40);
      // 왼쪽 두 카드는 세로로 쌓이고 오른쪽 영상 열과 나란하다
      expect(actions.r).toBeLessThanOrEqual(stage.l + 1);
      expect(side.t).toBeGreaterThanOrEqual(actions.b - 1);
      expect(Math.abs(side.b - stage.b)).toBeLessThanOrEqual(2);
      expect(Math.abs(actions.t - stage.t)).toBeLessThanOrEqual(2);
      // 크게 보기는 영상 열이 더 넓다
      expect(stage.w).toBeGreaterThan(wide ? 700 : 600);
    });
  }
}
