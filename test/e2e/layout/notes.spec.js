// 학습 노트 목록 화면 정렬 검사 (FT-2): 공통 검사 G0~G8
// 배치 약속: 명세/M2-1a_구현명세.md §5(제목 줄), 명세/M2-1b_구현명세.md §5(요청 줄 — pro 상태),
//           결과/M2-1c_구간재시도.md §1(구간 줄·재시도 버튼 — retry 상태)
//           NT-2a 워크스페이스(명세/NT-2_구현명세.md §6): notesActions:center-y(제목줄 버튼) · notesWs:top@961(왼쪽 노트북 목록 ↔ 노트북 제목줄)
//           · noteCards:top,bottom(한 줄 카드) — ws·free 상태
// 규격: 개발산출물/프론트_정렬규격.md · 점검 기록: 개발산출물/결과/FT-2_전화면점검.md
'use strict';
const { test, expect } = require('@playwright/test');
const { mkdir } = require('node:fs/promises');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { checkLayout, layoutSuite } = require('../support/layout-check');
const { mockApp, STATES, DEFAULT_ME, FIXTURES } = require('../support/mock-app');
const { imageZip } = require('../../fixtures/note-image-zip');

const PRO_ME = { tier: 'pro', billingTier: 'pro', limits: { ...DEFAULT_ME.limits, ai: true }, credits: { monthly: 30, purchased: 0 } };
const estimateRoute = [
  (url) => url.pathname === '/api/v1/credits/estimate',
  (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({ estimatedCredits: 4, reserveCredits: 12 }),
    }),
];

// M2-1b: Pro + 예상 크레딧이 보이는 상태(요청 줄 submitRow 맞춤 확인)
const PRO = { name: 'pro', mock: { ...STATES.user, me: PRO_ME, routes: [estimateRoute] } };

// M2-1c: 실패한 노트 작업 → 재시도로 폼 복원(옵션 패널 열림·구간·메모 채움)
const FAILED_JOB = {
  id: '00000000-0000-4000-8000-0000000000f1', kind: 'note', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
  tags: ['화성', '리듬'], memo: '후렴 보이싱 위주로', startSec: 60, endSec: 610, pace: null,
  status: 'failed', error: 'GEMINI_MAX_TOKENS: 출력 한도 초과', noteId: null, reservedCredits: 12, chargedCredits: 0,
  createdAt: '2026-11-07T03:00:00Z', startedAt: '2026-11-07T03:00:05Z', finishedAt: '2026-11-07T03:02:00Z',
};
const RETRY = {
  name: 'retry',
  mock: {
    ...STATES.user,
    me: PRO_ME,
    routes: [
      estimateRoute,
      [
        (url) => url.pathname === '/api/v1/notes/jobs',
        (route) => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ jobs: [FAILED_JOB] }) }),
      ],
    ],
  },
};

// NT-2a: 노트북 3개 · AI 노트 2 · 자료 노트 3(명세 §8.1 NT2A-W1과 같은 모양)
const WS_PRO_ME = {
  ...PRO_ME,
  limits: { ...PRO_ME.limits, drive: true, noteFolders: 15, noteDocs: 1000, noteFiles: true, fileBytes: 524288000 },
  usage: { songs: 0, categories: 0, takeBytes: 0, takeSongs: 0, noteFolders: 3, noteDocs: 3, noteFileBytes: 312000000, fileBytes: 327155712 },
};
const FID = (n) => `00000000-0000-4000-8000-0000000003f${n}`;
const WS_FOLDERS = [
  { id: FID(1), name: '재즈 화성', color: 'orange', sortOrder: 0, docCount: 2, aiNoteCount: 1, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' },
  { id: FID(2), name: '클래식 기타 교재 · 아주 긴 노트북 이름이 들어와도 줄이 깨지지 않는다', color: 'slate', sortOrder: 1, docCount: 1, aiNoteCount: 0, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' },
  { id: FID(3), name: '레슨 숙제', color: null, sortOrder: 2, docCount: 0, aiNoteCount: 0, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' },
];
const doc = (n, over) => ({
  id: `00000000-0000-4000-8000-0000000004d${n}`, kind: 'document', title: `자료 ${n} · ${'긴 제목 '.repeat(6)}`, folderId: null, rev: 1,
  fileCount: 1, firstFile: { id: `00000000-0000-4000-8000-0000000005e${n}`, mime: 'application/pdf' },
  createdAt: '2026-11-21T00:00:00Z', updatedAt: `2026-11-2${n}T00:00:00Z`, ...over,
});
const WS_DOCS = [
  doc(1, { folderId: FID(1) }),
  doc(2, { folderId: FID(1), fileCount: 3, firstFile: { id: '00000000-0000-4000-8000-0000000005e9', mime: 'image/jpeg' } }),
  doc(3, { folderId: FID(2) }),
];
const WS_NOTES = [
  { ...FIXTURES.note, folderId: FID(1) },
  { ...FIXTURES.note, id: '00000000-0000-4000-8000-000000000202', title: '두 번째 AI 노트', folderId: null, createdAt: '2026-11-02T00:00:00Z' },
];
const wsRoutes = (folders, docs) => [
  [(url) => url.pathname === '/api/v1/note-folders', (route) => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ folders }) })],
  [(url) => url.pathname === '/api/v1/note-docs', (route) => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ docs }) })],
];
const WS = { name: 'ws', mock: { ...STATES.user, notes: WS_NOTES, me: WS_PRO_ME, routes: wsRoutes(WS_FOLDERS, WS_DOCS) } };
const FREE_ME = { limits: { ...DEFAULT_ME.limits, noteFolders: 0, noteDocs: 30, noteFiles: false, fileBytes: 20971520 }, usage: { songs: 0, categories: 0, takeBytes: 0, takeSongs: 0, fileBytes: 0 } };
const FREE = { name: 'free', mock: { ...STATES.userData, me: FREE_ME, routes: wsRoutes([], []) } };

async function notesReady(page, state) {
  await page.locator('#notesList').waitFor({ state: 'attached' });
  if (state === 'userData') await expect(page.locator('#notesList [data-doc-row]').first()).toBeVisible();
  if (state === 'pro') {
    await page.locator('#noteAiBtn').click();
    await page.locator('#noteAiCreate').click();
    await page.locator('#url').fill('https://www.youtube.com/watch?v=jNQXAC9IVRw');
    await expect(page.locator('#noteEstimate')).toHaveText('예상 4크레딧 · 남은 30');
  }
  if (state === 'ws') await expect(page.locator('#notesList .note-card')).toHaveCount(5);
  if (state === 'free') await expect(page.locator('#noteUploadItem')).not.toHaveAttribute('data-locked', 'true');
  if (state === 'retry') {
    await page.locator('#noteAiBtn').click();
    await page.locator('[data-job-retry]').click();
    await expect(page.locator('#noteStart')).toHaveValue('1:00');
    await expect(page.locator('#noteEstimate')).toHaveText('예상 4크레딧 · 남은 30');
    await page.locator('#noteStart').blur(); // 포커스 고리는 판정·캡처에서 뺀다
  }
}

layoutSuite({
  name: 'notes',
  path: '/notes.html',
  states: ['guest', 'user', 'userData', PRO, RETRY, WS, FREE],
  ready: notesReady,
  dark: 'ws',
});

for (const width of [304, 320, 390, 768, 960, 961, 1150, 1280, 1972]) {
  test(`UX13A V1 NOTES views, responsive folders and UPLOAD at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 768 ? 600 : 900 });
    await mockApp(page, WS.mock);
    await page.goto('/notes.html');
    await notesReady(page, 'ws');
    const header = page.locator('#notesViews');
    await expect(header.getByRole('link')).toHaveCount(2);
    await expect(header.locator('[aria-current="page"]')).toHaveText('노트북');
    await expect(page.getByRole('button', { name: '노트북 추가', exact: true })).toHaveCount(1);
    await expect(page.locator('#noteFolders')).toBeVisible({ visible: width >= 961 });
    await expect(page.locator('#noteFolderChips')).toBeVisible({ visible: width < 961 });
    await expect(page.locator('main [data-primary-cta]')).toHaveAttribute('id', 'noteUploadBtn');
    const pageSize = await page.locator('html').evaluate(el => [el.scrollWidth, el.clientWidth]);
    expect(pageSize[0]).toBe(pageSize[1]);
    if (width >= 961) {
      const main = await page.locator('main').boundingBox();
      // DC-1: 본문은 좌우 40px 여백, 최대 1200px. 상단 바는 화면 폭 전체다
      expect(Math.abs(main.width - Math.min(1200, pageSize[1] - 80))).toBeLessThanOrEqual(1);
      const add = await page.locator('#noteFolderAddBtn').boundingBox();
      const filter = await page.locator('#noteKindFilter').boundingBox();
      expect(Math.abs(add.y + add.height / 2 - filter.y - filter.height / 2)).toBeLessThanOrEqual(1);
      await expect(page.locator('[data-folder-up], [data-folder-down], [data-note-folder-grip]')).toHaveCount(0);
      // 노트북 개수는 + 와 가로 중심을 맞춘다
      for (const pick of ['all', WS_FOLDERS[0].id, 'none']) {
        const count = await page.locator(`#noteFolders [data-folder-pick="${pick}"] > span:last-child`).boundingBox();
        expect(Math.abs(count.x + count.width / 2 - add.x - add.width / 2)).toBeLessThanOrEqual(1);
      }
    }
    if (width < 961) {
      const chips = await page.locator('#noteFolderChips').boundingBox();
      const title = await page.locator('[data-doc-row]').first().boundingBox();
      const firstChip = await page.locator('[data-folder-chip="all"]').boundingBox();
      const add = await page.locator('#noteFolderAddMobileBtn').boundingBox();
      expect(Math.abs(chips.x - title.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(add.y + add.height / 2 - firstChip.y - firstChip.height / 2)).toBeLessThanOrEqual(1);
    }
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: info.outputPath('notes.png') });
    const upload = page.locator('#noteUploadBtn');
    await upload.click();
    await expect(page.locator('#noteUploadMenu button')).toHaveText(['노트 작성', '자료 업로드']);
    await expect(page.locator('#noteBlockAddBtn')).toBeFocused();
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: info.outputPath('upload-menu.png') });
    await page.keyboard.press('Escape');
    await expect(upload).toBeFocused();
    await expect(page.locator('#noteUploadMenu')).toBeHidden();
    const notebookTitle = await page.locator('main h1').boundingBox();
    await header.getByRole('link', { name: '코드 진행' }).click();
    await expect(page).toHaveURL(/\/progressions\.html$/);
    const nav = width >= 961 ? '.site-nav' : '[data-tabbar]';
    await expect(page.locator(`${nav} [aria-current="page"]`)).toContainText('NOTES');
    await expect(header.locator('[aria-current="page"]')).toHaveText('코드 진행');
    const positions = await Promise.all(['main h1', '#notesViews a:first-child', '#progScope', '#progList']
      .map(selector => page.locator(selector).boundingBox()));
    const viewStarts = [notebookTitle, ...positions].map(({ x }) => x);
    expect(Math.max(...viewStarts) - Math.min(...viewStarts)).toBeLessThanOrEqual(1);
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: info.outputPath('progressions.png') });
  });
}

for (const width of [390, 1150]) {
  test(`NOTES 노트북 ⋯ 메뉴는 종류 필터 줄 오른쪽 끝에 있다 at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, WS.mock);
    await page.goto(`/notes.html?folder=${WS_FOLDERS[0].id}`);
    await page.locator('#notesList').waitFor({ state: 'attached' });
    const more = page.locator('#noteFolderMenuBtn');
    await expect(more).toBeVisible();
    await expect(page.locator('#noteFolderRename')).toBeHidden();
    const filter = await page.locator('#noteKindFilter').boundingBox();
    const firstFilter = await page.locator('#noteKindFilter button').first().boundingBox();
    const moreBox = await more.boundingBox();
    const upload = await page.locator('#noteUploadBtn').boundingBox();
    expect(Math.abs(moreBox.y + moreBox.height / 2 - firstFilter.y - firstFilter.height / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(moreBox.x + moreBox.width - upload.x - upload.width)).toBeLessThanOrEqual(1);
    expect(moreBox.x).toBeGreaterThanOrEqual(filter.x + filter.width);
    if (width >= 961) {
      const add = await page.locator('#noteFolderAddBtn').boundingBox();
      expect(Math.abs(add.y + add.height / 2 - firstFilter.y - firstFilter.height / 2)).toBeLessThanOrEqual(1);
    }
    expect((await checkLayout(page)).fails).toEqual([]);
    await more.click();
    await expect(page.locator('#noteFolderMenu button')).toHaveText(['이름 바꾸기', '색', '삭제']);
    const menu = await page.locator('#noteFolderMenu').boundingBox();
    expect(menu.x + menu.width).toBeLessThanOrEqual(width);
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: `test-results/layout-shots/notes-folder-menu-${width}.png` });
  });
}

test('UX11 비로그인 NOTES에서도 코드 진행으로 이동', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/notes.html');
  await expect(page.locator('#noteFolders')).toHaveCount(0);
  await page.getByRole('link', { name: '코드 진행' }).click();
  await expect(page).toHaveURL(/\/progressions\.html$/);
  await expect(page.locator('[data-tabbar] [aria-current="page"]')).toHaveText('NOTES');
});

// 버튼·필 글자가 한 줄인지(FT-4 settings.spec.js collectWrappedPills 복사 — 규격 §8).
// M2-1c: 옵션 토글 "(입력함)" 문구·재시도 버튼이 390에서 두 줄 필이 되지 않는다
function collectWrappedPills() {
  const out = [];
  for (const el of document.querySelectorAll('main button, main a.pillBtn, main a.ghostBtn')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || !(el.textContent || '').trim()) continue;
    const before = el.style.whiteSpace;
    el.style.whiteSpace = 'nowrap';
    const oneLine = el.getBoundingClientRect().height;
    el.style.whiteSpace = before;
    if (r.height > oneLine + 1) {
      out.push(`${el.id ? '#' + el.id : el.tagName.toLowerCase()} "${el.textContent.trim()}" 두 줄(높이 ${Math.round(r.height)}px > 한 줄 ${Math.round(oneLine)}px, 폭 ${Math.round(r.width)}px)`);
    }
  }
  return out;
}

for (const width of [390, 768, 1280]) {
  test(`FT notes retry ${width}px 버튼·필 글자 한 줄(옵션 접힘 "입력함" 포함)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, RETRY.mock);
    await page.goto('/notes.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    await notesReady(page, 'retry');
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(collectWrappedPills)).toEqual([]);
    await page.locator('#noteOptToggle').click(); // 접으면 "(입력함)" 문구 — 가장 긴 토글 글자
    await expect(page.locator('#noteOptToggle')).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(collectWrappedPills)).toEqual([]);
  });
}

test('DP4 영상 행 → 패널 재생·전체 화면', async ({ page }) => {
  await mockApp(page, STATES.userData);
  await page.goto('/notes.html');
  const card = page.locator('[data-note-kind=ai]').first();
  await expect(card.locator('a,[data-card-menu]')).toHaveCount(0);
  await card.locator('[data-doc-row]').click();
  await expect(card.locator('a[href*="practice.html"]')).toHaveAccessibleName(/연습/);
  await expect(card.locator('a[href*="practice.html"]')).toHaveAttribute('href', /practice\.html\?v=/);
  await expect(card.getByText('전체 화면으로 열기')).toHaveAttribute('href', /note\.html\?id=/);
});

for (const width of [390, 768, 1150, 1280]) {
  test(`NF1-V6 B upload dialog ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 800 });
    if (width === 390) await page.emulateMedia({ colorScheme: 'dark' });
    await mockApp(page, WS.mock);
    await page.goto('/notes.html');
    const trigger = page.locator('#noteUploadBtn');
    await trigger.click();
    await page.locator('#noteUploadItem').click();
    const dialog = page.locator('#noteUploadDialog');
    const summary = dialog.getByText('지원 형식 보기');
    await expect(dialog.locator('details')).not.toHaveAttribute('open', '');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(dialog.getByText(/PDF, PNG, JPG/)).toBeVisible();
    const close = await dialog.locator('#noteUploadCancel').boundingBox();
    expect(close).toMatchObject({ width: 40, height: 40 });
    expect((await dialog.locator('#noteUploadSubmit').boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await dialog.evaluate((el) => el.scrollWidth)).toBe(await dialog.evaluate((el) => el.clientWidth));
    if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: info.outputPath('nf1-upload.png') });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
}

for (const [width, dark] of [[390, false], [390, true], [768, false], [1150, false], [1280, false]]) {
  test(`NF2-V5 B ZIP dialog ${width}px ${dark ? 'dark' : 'light'}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 800 });
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await mockApp(page, WS.mock);
    await page.goto('/notes.html');
    const trigger = page.locator('#noteUploadBtn');
    await trigger.click();
    await page.locator('#noteUploadItem').click();
    const dialog = page.locator('#noteUploadDialog');
    await expect(dialog.locator('#noteUploadInput')).toHaveAttribute('accept', /\.zip/);
    await expect(dialog.locator('#noteUploadPick')).toHaveText('파일 또는 ZIP 선택');
    await expect(dialog.getByText(/ZIP 최대 100 MiB/)).toBeHidden();
    await dialog.locator('summary').click();
    await expect(dialog.getByText(/ZIP 최대 100 MiB/)).toBeVisible();
    await expect(dialog.getByText(/RE:DO 파일당 20 MiB/)).toBeVisible();
    await dialog.locator('summary').click();
    expect(await dialog.evaluate((el) => el.scrollWidth)).toBe(await dialog.evaluate((el) => el.clientWidth));
    const evidence = resolve('test-results/nf2-review', `${width}-${dark ? 'dark' : 'light'}`);
    if (process.env.LAYOUT_SHOTS) {
      await mkdir(evidence, { recursive: true });
      await page.screenshot({ path: resolve(evidence, 'app-default.png') });
    }
    await page.setInputFiles('#noteUploadInput', {
      name: '리듬 연습.zip', mimeType: 'application/zip',
      buffer: imageZip([{ name: 'page10.png' }, { name: 'page2.png' }, { name: 'page1.png' },
        { name: 'readme.txt' }, { name: '.hidden.png' }]),
    });
    await expect(dialog.locator('#noteZipReady li')).toHaveText([/page1.png/, /page2.png/, /page10.png/]);
    await expect(dialog.locator('#noteZipSummary')).toContainText('건너뜀 2개');
    if (process.env.LAYOUT_SHOTS) {
      await page.screenshot({ path: resolve(evidence, 'app-ready.png') });
      if (dark) {
        const remove = dialog.getByRole('button', { name: 'ZIP 묶음 지우기' });
        await remove.click();
        await page.setInputFiles('#noteUploadInput', {
          name: '리듬 연습.zip', mimeType: 'application/zip',
          buffer: imageZip(Array.from({ length: 21 }, (_, i) => ({ name: `page${i + 1}.png` }))),
        });
        await expect(dialog.locator('#noteZipError')).toContainText('이미지 21개 중 20개만');
        await page.screenshot({ path: resolve(evidence, 'app-limit.png') });
        await remove.click();
        await page.setInputFiles('#noteUploadInput', {
          name: '리듬 연습.zip', mimeType: 'application/zip', buffer: imageZip([{ name: 'page1.png' }]),
        });
        const id = '00000000-0000-4000-8000-0000000000f2';
        const doc = { id, title: 'page1', kind: 'document', folderId: null, body: {}, files: [], fileCount: 0, firstFile: null };
        await page.route('**/api/v1/note-docs', (route) => route.request().method() === 'POST'
          ? route.fulfill({ status: 201, json: { doc } }) : route.fallback());
        await page.route('**/api/v1/note-docs/' + id, (route) => route.fulfill({ json: { doc } }));
        await page.route('**/api/v1/note-docs/' + id + '/files', (route) => route.abort('failed'));
        await dialog.locator('#noteUploadSubmit').click();
        await expect(dialog.locator('#noteUploadError')).toContainText('올리기 결과를 확인하지 못했습니다');
        await page.screenshot({ path: resolve(evidence, 'app-unconfirmed.png') });
      }
      const preview = await context.newPage();
      await preview.setViewportSize({ width, height: 800 });
      await preview.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
      await preview.goto(pathToFileURL(resolve('개발산출물/명세/NF-2_시안.html')).href);
      // The approved raw frames are 390px drawings. Center the same frame at each tested viewport.
      await preview.addStyleTag({ content: `
        body { align-items: center; }
        body > section { align-items: center; }
        body > :not([data-dyh-variant="B"]) { display: none; }
        [data-dyh-variant="B"] > :not([data-dyh-state]) { display: none; }
      ` });
      for (const state of dark ? ['default', 'ready', 'limit', 'unconfirmed'] : ['default', 'ready']) {
        await preview.locator('[data-dyh-variant="B"] [data-dyh-state]').evaluateAll((frames, current) => {
          frames.forEach((frame) => { frame.style.display = frame.dataset.dyhState === current ? '' : 'none'; });
        }, state);
        await preview.screenshot({ path: resolve(evidence, `design-${state}.png`) });
      }
      await preview.close();
    }
    page.once('dialog', confirmation => confirmation.accept());
    await page.locator('#noteUploadCancel').click();
    await expect(trigger).toBeFocused();
  });
}

test('UX13A V1 aligns the NOTES title and first view link', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto('/notes.html');
  const views = page.locator('#notesViews');
  await expect(views.getByRole('link')).toHaveCount(2, { timeout: 2000 });
  const title = await page.locator('main h1').boundingBox();
  const first = await views.getByRole('link').first().boundingBox();
  expect(Math.abs(title.x - first.x)).toBeLessThanOrEqual(1);
});

test('UX13A V4 file chooser cancel keeps the upload and the selected files', async ({ page }) => {
  await mockApp(page, WS.mock);
  await page.goto('/notes.html');
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  const dialog = page.locator('#noteUploadDialog');
  const input = dialog.locator('#noteUploadInput');
  await input.setInputFiles(['one.csv', 'two.csv'].map(name => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) })));
  await dialog.locator('#noteUploadDocTitle').fill('보존할 제목');
  await dialog.locator('#noteUploadFolder').selectOption(FID(2));
  await dialog.locator('input[name="noteStorage"][value="supabase"]').check();
  const writes = [];
  page.on('request', req => { if (/\/api\/v1\/note-docs/.test(req.url()) && req.method() === 'POST') writes.push(req); });
  await dialog.locator('summary').click();
  await input.dispatchEvent('cancel', { bubbles: true });
  await expect(dialog).toHaveJSProperty('open', true, { timeout: 2000 });
  await expect(dialog.locator('#noteUploadFiles li')).toHaveText([/one.csv/, /two.csv/]);
  await expect(dialog.locator('details')).toHaveJSProperty('open', true);
  await expect(dialog.locator('#noteUploadPick')).toBeFocused();
  await expect(dialog.locator('#noteUploadDocTitle')).toHaveValue('보존할 제목');
  await expect(dialog.locator('#noteUploadFolder')).toHaveValue(FID(2));
  await expect(dialog.locator('input[name="noteStorage"][value="supabase"]')).toBeChecked();
  await expect(input).toHaveValue('');
  await input.setInputFiles({ name: 'three.csv', mimeType: 'text/plain', buffer: Buffer.from('third') });
  await expect(dialog.locator('#noteUploadFiles li')).toHaveText([/one.csv/, /two.csv/, /three.csv/]);
  expect(writes).toHaveLength(0);
});

for (const width of [390, 1280]) test(`DP4 문서 행과 패널 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await mockApp(page, WS.mock);
  await page.goto('/notes.html');
  const row = page.locator('[data-doc-row]').first();
  await expect(row).toBeVisible({ timeout: 2500 });
  await expect(row).toHaveCSS('height', '64px');
  await expect(page.locator('#noteKindFilter button')).toHaveText(['전체','노트','PDF','영상','이미지']);
  await row.click();
  const panel = page.locator('dialog[open]');
  await expect(panel.getByText('전체 화면으로 열기')).toBeVisible();
  if (width > 820) await expect(panel).toHaveCSS('width', '420px');
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
});
