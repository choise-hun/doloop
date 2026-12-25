'use strict';
const { expect } = require('@playwright/test');
const { layoutSuite } = require('../support/layout-check');
const { viewerMock, path } = require('../support/note-viewer');

layoutSuite({
  name: 'note-viewer',
  path,
  states: [{ name: 'viewer', mock: viewerMock() }],
  dark: 'viewer',
  ready: async (page) => {
    const back = page.locator('#docBackBtn');
    await expect(back).toHaveAttribute('aria-label', /돌아가기/);
    expect(await back.boundingBox()).toMatchObject({ width: 44, height: 44 });
    const paper = page.locator('#docPaper[data-page="1"]');
    await expect(paper.locator('canvas')).toBeVisible();
    await expect(paper).toHaveCSS('background-color', 'rgb(251, 251, 248)');
    // 버튼이 브라우저 기본 글꼴로 새지 않는다
    const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    for (const name of ['1 · score.pdf (2쪽)', '펜', '다음 ›']) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCSS('font-family', bodyFont);
    }
    if (page.viewportSize().width === 390) {
      const stage = await page.locator('#docStage').boundingBox();
      const bounds = await paper.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(stage.x);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
    }
  },
});
