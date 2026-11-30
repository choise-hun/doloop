// NT-3 블록 노트 에디터 정렬 검사: 공통 검사 G0~G8 + 안 1(대표 채움 1개) · D3 반응형 배치
// 배치 약속: 명세/NT-3_구현명세.md §7.5 — editorHeaderLeft/Right:center-y · editorWorkspace:top@768 · blockHead<n>:center-y · conflictCols:top@961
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

// 안 1: main 안의 강한 채움은 저장 1개 · 필 곡률 0개 · D3: 768 이상 왼쪽 208px 고정 열, 767 이하 본문 위 펼침
for (const width of [390, 768, 1150, 1280]) {
  test(`NT3-L1 note-editor ${width}px 대표 채움 1개 · 반응형 삽입 도구`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, editorMock(editorDb()));
    await page.goto(path, { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    await editorReady(page, 'editor');
    const primary = await page.locator('main [data-primary-cta="true"]').evaluateAll((els) =>
      els.filter((el) => el.getBoundingClientRect().width > 0).map((el) => el.id));
    expect(primary).toEqual(['blockSaveBtn']);
    const pills = await page.locator('main').evaluate((root) => [...root.querySelectorAll('a, button, summary')]
      .filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).borderTopLeftRadius === '9999px').map((el) => el.textContent.trim()));
    expect(pills).toEqual([]);
    expect(await page.locator('#blockSaveBtn').evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('3px');
    const tools = page.locator('#blockInsertTools');
    const content = await page.locator('#blockEditorContent').boundingBox();
    const box = await tools.boundingBox();
    if (width >= 768) {
      expect(await tools.evaluate((el) => el.tagName)).toBe('ASIDE');
      expect(await tools.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
      expect(Math.round(box.width)).toBe(208);
      expect(box.x + box.width).toBeLessThanOrEqual(content.x);
      expect(Math.abs(box.y - content.y)).toBeLessThanOrEqual(1);
    } else {
      expect(await tools.evaluate((el) => el.tagName)).toBe('DETAILS');
      expect(box.y + box.height).toBeLessThanOrEqual(content.y);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
