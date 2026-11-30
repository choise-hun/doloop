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
    const paper = page.locator('#docPaper[data-page="1"]');
    await expect(paper.locator('canvas')).toBeVisible();
    await expect(paper).toHaveCSS('background-color', 'rgb(251, 251, 248)');
    if (page.viewportSize().width === 390) {
      const stage = await page.locator('#docStage').boundingBox();
      const bounds = await paper.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(stage.x);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
    }
  },
});
