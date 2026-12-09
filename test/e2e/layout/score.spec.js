// SC-3 악보 연습 화면 정렬 검사: 마디 편집 화면(score.html)·박자·템포 탭·PLAYER SCORES 카드(빈 상태·악보 있음) × 4폭 + 다크
// 규격: 개발산출물/프론트_정렬규격.md · 화면 계약: 개발산출물/명세/화면계약_악보연습.md
'use strict';
const { expect } = require('@playwright/test');
const { layoutSuite } = require('../support/layout-check');
const { STATES } = require('../support/mock-app');
const { scoreServer, meScores, seedLayout } = require('../support/score');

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
