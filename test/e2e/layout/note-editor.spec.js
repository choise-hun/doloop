// UX1-3b editor layout: header controls, title/body left edge, right/bottom toolbar, and conflict columns.
'use strict';
const { test, expect } = require('@playwright/test');
const { layoutSuite } = require('../support/layout-check');
const { mockApp } = require('../support/mock-app');
const { blockDoc, editorMock, fullBody, imageFile, path } = require('../support/note-editor');

const editorDb = () => ({ doc: blockDoc({ rev: 4, body: fullBody(), files: [imageFile(1)] }) });
const EDITOR = { name: 'editor', mock: editorMock(editorDb()) };
const CONFLICT = { name: 'conflict', mock: editorMock(editorDb()) };

async function editorReady(page, state) {
  await expect(page.locator('#blockEditorContent > section')).toHaveCount(9);
  await expect(page.locator('[data-image-file] canvas')).toBeVisible();
  if (state === 'conflict') {
    const server = { ...blockDoc({ rev: 5, files: [imageFile(1)] }), body: { version: 1, blocks: [{ type: 'paragraph', text: '다른 기기에서 고친 본문' }] } };
    await page.route((url) => url.pathname === '/api/v1/note-docs/' + server.id, (route) => (
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT', message: 'conflict', detail: { rev: 5 } } })
        : route.fulfill({ json: { doc: server } })));
    const first = page.locator('#blockEditorContent [data-block-type="paragraph"] [role="textbox"]').first();
    await first.click();
    await page.keyboard.type(' 추가');
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockConflictPanel')).toBeVisible();
  }
  await page.locator('#blockEditorContent [role="textbox"]').first().evaluate((el) => el.blur());
}

layoutSuite({
  name: 'note-editor',
  path,
  states: [EDITOR, CONFLICT],
  ready: editorReady,
  dark: 'editor',
});

for (const [width, height] of [[304, 490], [320, 510], [390, 600], [767, 600], [768, 600], [1150, 900], [1280, 900]]) {
  test(`UX1-3b note editor layout ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApp(page, editorMock(editorDb()));
    await page.goto(path, { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    await editorReady(page, 'editor');
    const primary = await page.locator('main [data-primary-cta="true"]').evaluateAll((els) =>
      els.filter((el) => el.getBoundingClientRect().width > 0).map((el) => el.id));
    expect(primary).toEqual([]);
    const pills = await page.locator('main').evaluate((root) => [...root.querySelectorAll('a, button, summary')]
      .filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).borderTopLeftRadius === '9999px').map((el) => el.textContent.trim()));
    expect(pills).toEqual([]);
    await expect(page.locator('#blockSaveBtn')).toHaveAttribute('aria-label', /.+/);
    for (const button of await page.locator('#blockSaveBtn, #blockBackBtn, #blockInsertTools > button').all()) {
      await expect(button).toHaveAttribute('aria-label', /.+/);
      expect(await button.boundingBox()).toMatchObject({ width: 44, height: 44 });
      expect(await button.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth))).toBe(0);
    }
    const tools = page.locator('#blockInsertTools');
    expect(await tools.locator('> button').count()).toBe(4);
    await tools.locator('> button').last().scrollIntoViewIfNeeded();
    await expect(tools.locator('> button').last()).toBeInViewport();
    const content = await page.locator('#blockEditorContent').boundingBox();
    const title = await page.locator('#blockDocTitle').boundingBox();
    expect(Math.abs(title.x - content.x)).toBeLessThanOrEqual(1);
    const box = await tools.boundingBox();
    if (width >= 768) {
      expect(await tools.evaluate((el) => el.tagName)).toBe('ASIDE');
      expect(Math.round(box.width)).toBe(65);
      expect(box.x).toBeGreaterThanOrEqual(content.x + content.width - 1);
      expect(Math.abs(box.y - content.y)).toBeLessThanOrEqual(1);
    } else {
      expect(box.y).toBeGreaterThanOrEqual(content.y + content.height - 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
