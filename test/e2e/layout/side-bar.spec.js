// SB-1 좌측 색 띠 제거: 열거나 눌러야 보이는 상태의 정렬 검사(G10 포함)와 띠를 대신하는 상태 단서
// 명세: 개발산출물/명세/SB-1_구현명세.md §3·§4(AC2~AC4·AC8) · 화면 계약: 개발산출물/명세/화면계약_좌측색띠제거.md §2
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { checkLayout, layoutSuite } = require('../support/layout-check');
const { STATES, FIXTURES, mockApp } = require('../support/mock-app');
const { pickOption } = require('../support/app-select');
const { pickSetting } = require('../support/all-practice');
const { COMMUNITY_FREE_ME } = require('../support/community-fixtures');
const { PRO_ME, blockDoc, editorMock, fullBody, imageFile, path: editorPath } = require('../support/note-editor');

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });

const tokens = (page) => page.evaluate(() => {
  const el = document.body.appendChild(document.createElement('span'));
  const read = (name) => {
    el.style.color = `var(${name})`;
    return getComputedStyle(el).color;
  };
  const out = {
    selectBg: read('--select-bg'), selectLine: read('--select-line'), seam: read('--seam-hairline'), cream: read('--cream'),
    paper: read('--paper'), ink: read('--ink'), fill1: read('--fill1'), fill2: read('--fill2'), fill3: read('--fill3'),
  };
  el.remove();
  return out;
});

const box = (locator) => locator.evaluate((el) => {
  const s = getComputedStyle(el);
  return { border: `${s.borderWidth} ${s.borderStyle} ${s.borderColor}`, radius: s.borderRadius, bg: s.backgroundColor, shadow: s.boxShadow };
});

// 선택 목록은 스크롤·창 크기 변화에 닫히므로 전체 페이지 캡처와 별도로 지금 화면을 찍는다
async function shot(page, name) {
  if (process.env.LAYOUT_SHOTS !== '1') return;
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const dir = path.join(process.cwd(), 'test-results', 'layout-shots');
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `sb1-open-${name}-${page.viewportSize().width}${dark ? '-dark' : ''}.png`) });
}

const suite = (name, url, mock, ready) =>
  layoutSuite({ name: 'sb1', path: url, states: [{ name, mock }], ready, dark: name });

// --- PLAYER: 선택 목록(참조 폴더 선택 포함)과 편집 중 2곳
const PIN = {
  folderId: '00000000-0000-4000-8000-000000000701', available: true, unavailableReason: null, title: '리프', titleI18n: {},
  kind: 'user', owner: { id: 'owner-1', publicName: 'GuitarLab', isCreator: true, creatorBadge: 'PRO' }, itemCount: 1,
  coverVideoId: 'abcdefghij1', autoSync: true, sortOrder: 0, pinnedAt: '2026-12-01T07:00:00Z',
};
const SONGS = FIXTURES.longSongs(3).map((s, i) => ({ ...s, title: `Song ${i + 1}` }));
const PLAYER = {
  ...STATES.userData,
  me: COMMUNITY_FREE_ME,
  songs: SONGS,
  routes: [
    [(url) => url.pathname === '/api/v1/categories', (route) => json(route, { categories: [] })],
    [(url) => url.pathname === '/api/v1/pinned-folders', (route) => json(route, { folders: [PIN] })],
    [(url) => url.pathname.startsWith('/api/v1/pinned-folders/'), (route) => json(route, {
      folder: PIN,
      items: [{ videoId: 'abcdefghij1', position: 0, title: 'In My Library', artist: 'John Mayer', a: 10, b: 20, rate: 1, noteI18n: {} }],
    })],
  ],
};
const PLAYER_URL = '/practice.html?v=jNQXAC9IVRw';

async function expectSelected(page, value) {
  const tk = await tokens(page);
  const option = page.locator(`#folderSelect-list [data-value="${value}"]`);
  await expect(option).toHaveAttribute('aria-selected', 'true');
  await expect(option).toHaveCSS('background-color', tk.selectBg);
  await expect(option).toHaveCSS('box-shadow', 'none');
  await expect(option).toHaveCSS('font-weight', '700');
  await expect(option.locator('span').last()).toHaveCSS('color', tk.ink); // 옅은 면 위 보조 글자
  expect(await page.locator('#folderSelect-list [aria-selected="false"]').evaluateAll((els, bg) =>
    els.filter((el) => getComputedStyle(el).backgroundColor === bg).length, tk.selectBg)).toBe(0);
}

suite('select-list', PLAYER_URL, PLAYER, async (page) => {
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  await page.locator('#folderSelect').click();
  await expectSelected(page, await page.locator('#folderSelect').getAttribute('data-value'));
  await shot(page, 'select-list');
});

suite('select-list-ref', PLAYER_URL, PLAYER, async (page) => {
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  const value = `__pinned:${PIN.folderId}`;
  await pickOption(page, 'folderSelect', value);
  await expect(page.locator('#refSongList li')).toHaveCount(1);
  await page.locator('#folderSelect').click();
  await expectSelected(page, value);
  await shot(page, 'select-list-ref');
});

async function expectEditingCards(page, cards) {
  const tk = await tokens(page);
  const current = cards.and(page.locator('[aria-current="true"]'));
  await expect(current).toHaveCount(1);
  expect(await box(current)).toMatchObject({ border: `1px solid ${tk.selectLine}`, bg: tk.selectBg, shadow: 'none' });
  const rest = cards.and(page.locator(':not([aria-current="true"])'));
  await expect(rest).toHaveCount(2);
  for (const card of await rest.all()) expect((await box(card)).border).toBe(`1px dashed ${tk.selectLine}`);
}

suite('folder-editing', PLAYER_URL, PLAYER, async (page) => {
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  await page.locator('#folderEditBtn').click();
  await expect(page.locator('#folderSelectLabel')).toContainText('수정 중');
  await expectEditingCards(page, page.locator('#folderList li button:not([data-drag-id]):not([data-card-del])'));
  await page.locator('#folderEditBtn').blur();
});

suite('drawer-editing', PLAYER_URL, PLAYER, async (page) => {
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  await page.locator('#libBtn').click();
  await page.locator('#libEditBtn').click();
  await expect(page.locator('#lib .pp-lib-head b')).toHaveText('연습 곡 · 수정 중');
  await expectEditingCards(page, page.locator('#lib li button:not([data-drag-id]):not([data-card-del])')); // 분류가 없으면 폴더 머리줄 없이 곡만 나온다
  await expectDrawerEditLayout(page);
  await page.locator('#libEditBtn').blur();
  await shot(page, 'drawer-editing');
});

// SB-1 후속(사용자 지적 2026-12-08): 삭제 ✕는 카드 안 오른쪽 위, 편집 중 머리줄(제목 · 수정 중 + 완료 + 닫기)은 한 줄
async function expectDrawerEditLayout(page) {
  const r = await page.evaluate(() => {
    const rect = (el) => el.getBoundingClientRect();
    const xs = [...document.querySelectorAll('#lib [data-card-del]')].map((x) => {
      const card = rect(x.parentElement.querySelector('button:not([data-card-del])'));
      const b = rect(x);
      return { inside: b.left >= card.left && b.right <= card.right && b.top >= card.top && b.bottom <= card.bottom };
    });
    const title = document.querySelector('#lib .pp-lib-head b');
    const lh = parseFloat(getComputedStyle(title).lineHeight) || parseFloat(getComputedStyle(title).fontSize) * 1.6;
    return { xs, titleLines: Math.round(rect(title).height / lh), bulkInSort: !!document.querySelector('#lib .pp-lib-head ~ * #libBulkTitleBtn') };
  });
  expect(r.xs.length).toBeGreaterThan(0);
  for (const x of r.xs) expect(x.inside).toBe(true);
  expect(r.titleLines).toBe(1);
  expect(r.bulkInSort).toBe(true);
}

for (const lang of ['en', 'ja']) {
  test(`SB1-D1 ${lang}: 서랍 편집 중 머리줄은 390px에서도 한 줄이고 ✕는 카드 안에 있다`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApp(page, PLAYER);
    await page.addInitScript((l) => localStorage.setItem('ulp:lang', l), lang);
    await page.goto(PLAYER_URL);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('#folderList li button')).toHaveCount(3);
    await page.locator('#libBtn').click();
    await page.locator('#libEditBtn').click();
    await expect(page.locator('#libBulkTitleBtn')).toBeVisible();
    await expectDrawerEditLayout(page);
    if (process.env.LAYOUT_SHOTS === '1') await page.screenshot({ path: `test-results/layout-shots/sb1-drawer-editing-${lang}-390.png` });
  });
}

// --- NOTES: 노트북 색 견본
suite('notebook-color', '/notes.html', {
  ...STATES.user,
  me: PRO_ME,
  routes: [
    [(url) => url.pathname === '/api/v1/note-folders', (route) => json(route, { folders: [] })],
    [(url) => url.pathname === '/api/v1/note-docs', (route) => json(route, { docs: [] })],
  ],
}, async (page) => {
  await page.locator('#noteFolderAddBtn:visible, #noteFolderAddMobileBtn:visible').click();
  const dialog = page.locator('#noteFolderDialog');
  await dialog.locator('[data-color-opt="slate"]').click();
  const tk = await tokens(page);
  const got = await dialog.locator('[data-fold]').evaluateAll((els) => els.map((el) => {
    const s = getComputedStyle(el);
    const dot = getComputedStyle(el, '::before');
    return {
      key: el.dataset.fold, on: el.getAttribute('aria-pressed') === 'true', weight: s.fontWeight, bg: s.backgroundColor,
      border: `${s.borderWidth} ${s.borderStyle} ${s.borderColor}`,
      dot: [dot.width, dot.height, dot.borderRadius, dot.backgroundColor].join(' '), dotLine: `${dot.borderWidth} ${dot.borderColor}`,
    };
  }));
  const dot = (color) => `14px 14px 50% ${color}`;
  expect(got.map((c) => [c.key, c.dot])).toEqual([
    ['none', dot('rgba(0, 0, 0, 0)')], ['orange', dot(tk.fill1)], ['slate', dot(tk.fill2)], ['sage', dot(tk.fill3)],
  ]);
  expect(got[0].dotLine).toBe(`1px ${tk.selectLine}`);
  expect(got.filter((c) => c.on)).toMatchObject([{ key: 'slate', weight: '700', bg: tk.selectBg, border: `1px solid ${tk.selectLine}` }]);
  for (const c of got.filter((x) => !x.on)) expect(c).toMatchObject({ weight: '400', border: `1px solid ${tk.seam}` });
  await dialog.locator('[data-color-opt="slate"]').blur();
  await shot(page, 'notebook-color');
});

// --- 노트 편집기: 저장 오류·충돌·강조 메모
const editor = (options) => editorMock({ doc: blockDoc({ rev: 4, body: fullBody(), files: [imageFile(1)] }) }, options);

async function typeAndSave(page) {
  await expect(page.locator('[data-image-file] canvas')).toBeVisible();
  await page.locator('#blockEditorContent [data-block-type="paragraph"] [role="textbox"]').first().click();
  await page.keyboard.type(' 추가');
  await page.locator('#blockSaveBtn').click();
}

suite('save-error', editorPath, editor({ patch: (route) => json(route, { code: 'INTERNAL', message: 'fail' }, 500) }), async (page) => {
  await typeAndSave(page);
  const notice = page.locator('#blockSaveError');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute('role', 'alert');
  await expect(notice).not.toBeEmpty();
  const tk = await tokens(page);
  expect(await box(notice)).toMatchObject({ border: `1px solid ${tk.seam}`, radius: '3px', bg: tk.cream });
  await shot(page, 'save-error');
});

suite('conflict', editorPath, editor({
  patch: (route) => json(route, { code: 'NOTE_REV_CONFLICT', message: 'conflict', detail: { rev: 5 } }, 409),
}), async (page) => {
  await expect(page.locator('[data-image-file] canvas')).toBeVisible();
  const server = { ...blockDoc({ rev: 5, files: [imageFile(1)] }), body: { version: 1, blocks: [{ type: 'paragraph', text: '다른 기기에서 고친 본문' }] } };
  await page.route((url) => url.pathname === '/api/v1/note-docs/' + server.id, (route) =>
    (route.request().method() === 'GET' ? json(route, { doc: server }) : route.fallback()));
  await typeAndSave(page);
  const panel = page.locator('#blockConflictPanel');
  await expect(panel).toBeVisible();
  const tk = await tokens(page);
  expect(await box(panel)).toMatchObject({ border: `1px solid ${tk.seam}`, radius: '3px', bg: tk.paper });
  await shot(page, 'conflict');
});

suite('callout', editorPath, editorMock({
  doc: blockDoc({ body: { version: 1, blocks: [
    { type: 'paragraph', text: '일반 문단입니다. 강조 메모와 구별됩니다.' },
    { type: 'callout', text: '메트로놈 2·4박 클릭 고정' },
    { type: 'callout', text: '' },
  ] } }),
}), async (page) => {
  const memo = page.locator('#blockEditorContent [data-block-type="callout"] [role="textbox"]');
  await expect(memo).toHaveCount(2);
  const tk = await tokens(page);
  for (const el of await memo.all()) {
    expect(await box(el)).toMatchObject({ border: `1px solid ${tk.seam}`, radius: '3px', bg: tk.cream });
    await expect(el).toHaveCSS('padding', '8px 10px');
  }
  const plain = await box(page.locator('#blockEditorContent [data-block-type="paragraph"] [role="textbox"]'));
  expect(plain.bg).not.toBe(tk.cream);
  // 빈 블록 안내 글자의 시작점 = 본문 글자 시작점
  const hint = await memo.nth(1).evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    return { content: s.content, left: s.left, top: s.top };
  });
  expect(hint).toMatchObject({ left: '10px', top: '8px' });
  expect(hint.content).not.toBe('none');
  await shot(page, 'callout');
});

// --- 악기 연습실: 넓은 운지 안내
suite('nps-wide', '/chords.html#scale', STATES.guest, async (page) => {
  await expect(page.locator('#sc-board svg')).toBeVisible();
  await pickSetting(page, 'sc-root', '11');
  await pickSetting(page, 'sc-type', 'harmMinor');
  const wide = page.locator('#sc-nps-wide');
  await expect(wide).toContainText('넓은 운지 · 손 이동 필요');
  const tk = await tokens(page);
  expect(await box(wide)).toMatchObject({ border: `1px solid ${tk.seam}`, radius: '3px', bg: tk.cream });
});

// --- 크롬 확장: 글자 앞 7px 점(D4-A). 확장은 앱 밖이라 배포 CSS를 그대로 넣어 본다
test('SB1-E1 확장 저장 안 됨 표시: 띠 없이 글자 앞 7px 주황 점', async ({ page }) => {
  const css = fs.readFileSync(path.join(__dirname, '../../../extension/overlay.css'), 'utf8');
  await page.setContent(`<style>${css}</style><body><div class="redo-panel__save"><span class="redo-panel__dirty">저장 안 됨</span></div></body>`);
  expect((await checkLayout(page)).fails.filter((f) => f.startsWith('G10'))).toEqual([]);
  const dirty = page.locator('.redo-panel__dirty');
  await expect(dirty).toHaveCSS('border-left-width', '0px');
  expect(await dirty.evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    return [s.width, s.height, s.borderRadius, s.backgroundColor];
  })).toEqual(['7px', '7px', '50%', 'rgb(230, 77, 1)']);
});
