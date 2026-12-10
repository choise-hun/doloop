'use strict';
const { test, expect } = require('@playwright/test');
const { FIXTURES, DEFAULT_ME } = require('./support/mock-app');
const { fixture, mockViewer, path } = require('./support/note-viewer');
const { imageZip } = require('../fixtures/note-image-zip');

test.use({ hasTouch: true });

const currentCanvas = (page, number) => page.locator(`#docPaper[data-page="${number}"] canvas`);
const paths = (page) => page.locator('#docAnnotationLayer path');
const tool = (page, mode) => page.locator(`#docTools button[data-tool="${mode}"]`);
const file = (page, name) => page.getByRole('button', { name: new RegExp(name) }).first();
const pixel = (canvas) => canvas.evaluate((element) => [
  ...element.getContext('2d').getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1).data,
]);

test('NF2-V1 existing detail counts ordinary files and accepts exactly the remaining ZIP slots', async ({ page }) => {
  const doc = fixture();
  doc.fileCount = 18;
  await mockViewer(page, { doc });
  const sent = [];
  await page.route('**/api/v1/note-docs/*/files', async (route) => {
    const fileName = route.request().postData().match(/filename="([^"]+)"/)[1];
    sent.push(fileName);
    const file = { ...doc.files[1], id: 'added-' + sent.length, fileName, sortOrder: doc.fileCount++ };
    doc.files.push(file);
    await route.fulfill({ status: 201, json: { file } });
  });
  await page.goto(path);
  await page.locator('#docMoreBtn').click();
  await page.locator('#docAddFile').click();
  const select = (names) => page.setInputFiles('#noteUploadInput', {
    name: 'pages.zip', mimeType: 'application/zip', buffer: imageZip(names.map((name) => ({ name }))),
  });
  await page.setInputFiles('#noteUploadInput', {
    name: 'regular.txt', mimeType: 'text/plain', buffer: Buffer.from('regular'),
  });
  await select(['page2.png', 'page10.png']);
  await expect(page.locator('#noteZipError')).toContainText('이미지 2개 중 1개만');
  await expect(page.locator('#noteUploadSubmit')).toBeDisabled();
  await page.getByRole('button', { name: 'ZIP 묶음 지우기' }).click();
  await select(['page2.png']);
  await expect(page.locator('#noteZipReady')).toContainText('page2.png');
  expect(sent).toEqual([]);
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteZipResult [data-zip-state=added]')).toHaveCount(2);
  await page.getByRole('button', { name: '닫기', exact: true }).last().click();
  await expect(page.getByRole('button', { name: /· page2\.png$/ })).toBeVisible();
  expect(sent).toEqual(['regular.txt', 'page2.png']);
  await page.locator('#docMoreBtn').click();
  await page.locator('#docAddFile').click();
  await select(['no-slot.png']);
  await expect(page.locator('#noteZipError')).toBeVisible();
  await expect(page.locator('#noteZipReady')).toHaveCount(0);
  expect(sent).toHaveLength(2);
});

test('NF2-V3 changing the open document discards a pending ZIP registration', async ({ page }) => {
  const doc = fixture();
  const other = { ...doc, id: '00000000-0000-4000-8000-000000005010', title: '다른 자료', files: [], fileCount: 0 };
  const sent = [];
  let ready, release;
  const started = new Promise((resolve) => { ready = resolve; });
  const held = new Promise((resolve) => { release = resolve; });
  await mockViewer(page, { doc });
  await page.route('**/api/v1/note-docs/' + other.id, (route) => route.fulfill({ json: { doc: other } }));
  await page.route('**/api/v1/note-docs/*/files', async (route) => {
    sent.push(route.request().postData().match(/filename="([^"]+)"/)[1]);
    ready();
    await held;
    await route.fulfill({ status: 201, json: { file: { ...doc.files[1], fileName: 'pending.png' } } });
  });
  await page.goto(path);
  await page.locator('#docMoreBtn').click();
  await page.locator('#docAddFile').click();
  await page.setInputFiles('#noteUploadInput', {
    name: 'held.zip', mimeType: 'application/zip',
    buffer: imageZip([{ name: 'pending.png' }, { name: 'waiting.png' }]),
  });
  await page.locator('#noteUploadSubmit').click();
  await started;
  await page.evaluate((id) => {
    history.pushState({}, '', '/note.html?doc=' + id);
    dispatchEvent(new PopStateEvent('popstate'));
  }, other.id);
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  release();
  await expect(page.getByText('다른 자료', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /pending\.png/ })).toHaveCount(0);
  expect(sent).toEqual(['pending.png']);
});

async function stroke(page, pointerType, pointerId, offset = 0, ending = 'pointerup') {
  const layer = page.locator('#docAnnotationLayer');
  const bounds = await layer.boundingBox();
  const sample = (x, y, buttons) => ({
    pointerId, pointerType, bubbles: true, cancelable: true, button: 0, buttons,
    clientX: bounds.x + bounds.width * x, clientY: bounds.y + bounds.height * y,
  });
  await layer.dispatchEvent('pointerdown', sample(0.2, 0.2 + offset, 1));
  await layer.dispatchEvent('pointermove', sample(0.3, 0.25 + offset, 1));
  await layer.dispatchEvent(ending, sample(0.4, 0.3 + offset, 0));
}

test('NT2B-Z1 ★ production CSP and worker · NT2B-V1 ★ PDF pages, query and image pixels', async ({ page }) => {
  const consoleViolations = [];
  const errors = [];
  page.on('console', (message) => {
    if (/content security policy|violates.+directive/i.test(message.text())) consoleViolations.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.__noteCsp = [];
    window.addEventListener('securitypolicyviolation', (event) => window.__noteCsp.push({
      directive: event.effectiveDirective, blocked: event.blockedURI,
    }));
  });
  await mockViewer(page, { annotations: (route) => route.fulfill({ json: { pages: [{
    page: 1, rev: 1, data: { v: 1, strokes: [], pins: [{ id: 'n_csp', x: 0.4, y: 0.85, text: 'Pin memo' }] },
  }] } }) });
  const worker = page.waitForEvent('worker', (item) => new URL(item.url()).pathname === '/pdf/pdf.worker.min.mjs');
  await page.goto(path + '&id=' + FIXTURES.note.id);
  await expect(page.locator('#noteTitle')).toHaveCount(0);
  await expect(currentCanvas(page, 1)).toBeVisible();
  const pin = page.locator('#docPaper button[aria-expanded]');
  await expect(pin).toHaveAttribute('aria-expanded', 'false');
  expect(await pin.evaluate((element) => [element.style.left, element.style.top])).toEqual(['40%', '85%']);
  await pin.click();
  const memo = page.locator('#docPaper form');
  await expect(memo.locator('textarea')).toHaveValue('Pin memo');
  expect(await memo.evaluate((element) => element.style.top)).toBe('72%');
  await memo.locator('textarea').press('Escape');
  expect(await pixel(currentCanvas(page, 1))).toEqual([255, 0, 0, 255]);
  const jpxPixel = await currentCanvas(page, 1).evaluate((element) => [
    ...element.getContext('2d').getImageData(Math.floor(element.width * 56 / 300), Math.floor(element.height * 324 / 420), 1, 1).data,
  ]);
  expect(jpxPixel).toEqual([0, 128, 0, 255]);
  expect(new URL((await worker).url()).pathname).toBe('/pdf/pdf.worker.min.mjs');
  const base = new URL(page.url()).origin;
  const cmap = await page.request.get(base + '/pdf/cmaps/Adobe-Korea1-UCS2.bcmap');
  expect(cmap.ok()).toBe(true);
  expect(cmap.headers()['content-type']).toContain('application/octet-stream');
  for (const name of ['openjpeg', 'jbig2']) {
    const decoder = await page.request.get(base + '/pdf/wasm/' + name + '_nowasm_fallback.js');
    expect(decoder.ok()).toBe(true);
    expect(decoder.headers()['content-type']).toContain('javascript');
  }
  await page.getByRole('button', { name: '다음 ›', exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(currentCanvas(page, 2)).toBeVisible();
  expect(await pixel(currentCanvas(page, 2))).toEqual([0, 0, 255, 255]);
  await page.locator('#docPageNumber').fill('1');
  await page.locator('#docPageNumber').press('Enter');
  await expect(page).toHaveURL(/page=1/);
  await expect(currentCanvas(page, 1)).toBeVisible();
  await file(page, 'photo.png').click();
  await expect(file(page, 'photo.png')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => pixel(currentCanvas(page, 1))).toEqual([255, 255, 255, 255]);
  expect(await page.evaluate(() => window.__noteCsp)).toEqual([]);
  expect(consoleViolations).toEqual([]);
  expect(errors).toEqual([]);
});

test('NT2B-V1 ★ adds a file to the open document through the existing upload dialog', async ({ page }) => {
  const doc = await mockViewer(page);
  const added = { ...doc.files[0], id: '00000000-0000-4000-8000-000000005013', fileName: 'new-score.pdf' };
  const writes = [];
  await page.route((url) => url.pathname.startsWith('/api/v1/note-docs'), async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    writes.push(new URL(request.url()).pathname);
    if (!request.url().endsWith('/' + doc.id + '/files')) return route.fulfill({ status: 400, json: {} });
    expect(request.headers()['content-type']).toContain('multipart/form-data');
    doc.files.push(added);
    doc.fileCount = doc.files.length;
    return route.fulfill({ status: 201, json: { file: added } });
  });
  await page.goto(path);
  await expect(currentCanvas(page, 1)).toBeVisible();
  await page.locator('#docMoreBtn').click();
  await page.locator('#docAddFile').click();
  await expect(page.locator('#noteUploadDocTitle')).toHaveCount(0);
  await page.setInputFiles('#noteUploadInput', {
    name: added.fileName, mimeType: added.mime, buffer: Buffer.from('%PDF-1.4\n'),
  });
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await expect(file(page, added.fileName)).toBeVisible();
  expect(writes).toEqual(['/api/v1/note-docs/' + doc.id + '/files']);
});

test('NT2B-P1 ★ pen and mouse write, touch requires opt-in, palm and cancelled stroke are ignored', async ({ page }) => {
  await mockViewer(page);
  await page.goto(path);
  await tool(page, 'pen').click();
  await expect(page.locator('#docAnnotationLayer')).toBeVisible();
  await stroke(page, 'touch', 10);
  await expect(paths(page)).toHaveCount(0);
  await stroke(page, 'pen', 11);
  await stroke(page, 'mouse', 12, 0.1);
  await expect(paths(page)).toHaveCount(2);
  await page.getByRole('checkbox', { name: '손가락으로 쓰기' }).check();
  await stroke(page, 'touch', 13, 0.2);
  await expect(paths(page)).toHaveCount(3);
  await stroke(page, 'pen', 14, 0.3, 'pointercancel');
  await expect(paths(page)).toHaveCount(3);
  const layer = page.locator('#docAnnotationLayer');
  const rect = await layer.boundingBox();
  const pen = { pointerId: 15, pointerType: 'pen', button: 0, clientX: rect.x + 25, clientY: rect.y + 25 };
  await layer.dispatchEvent('pointerdown', pen);
  await stroke(page, 'touch', 16, 0.4);
  await layer.dispatchEvent('pointerup', { ...pen, clientX: rect.x + 40 });
  await expect(paths(page)).toHaveCount(4);
  await page.getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect(paths(page)).toHaveCount(3);
  await page.getByRole('button', { name: '다시', exact: true }).click();
  await expect(paths(page)).toHaveCount(4);
});

for (const doubleConflict of [false, true]) {
  test(`NT2B-S1 ★ ${doubleConflict ? 'second 409 stops until retry' : 'debounce and conflict merge with the new rev'}`, async ({ page }) => {
    let reads = 0;
    const writes = [];
    const remote = { id: 's_remote', t: 'pen', c: 'ink', w: 0.004, p: [0.6, 0.6, 0.75, 0.75] };
    await mockViewer(page, { annotations: async (route, id, number) => {
      const request = route.request();
      if (request.method() === 'GET') {
        reads++;
        return route.fulfill({ json: { pages: reads === 1 ? [] : [
          { page: 1, rev: 21, data: { v: 1, strokes: [remote], pins: [] } },
        ] } });
      }
      expect(request.method()).toBe('PUT');
      const record = request.postDataJSON();
      writes.push({ record, time: Date.now() });
      if (writes.length === 1 || (doubleConflict && writes.length === 2)) {
        return route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT' } });
      }
      return route.fulfill({ json: { page: Number(number), data: record.data, rev: 22 } });
    } });
    await page.goto(path);
    await tool(page, 'pen').click();
    await expect(page.locator('#docAnnotationLayer')).toBeVisible();
    const began = Date.now();
    await stroke(page, 'pen', 1);
    await stroke(page, 'pen', 2, 0.1);
    await expect.poll(() => writes.length).toBe(2);
    expect(writes[0].time - began).toBeGreaterThanOrEqual(1150);
    expect(reads).toBe(2);
    const first = writes[0].record;
    expect(first.rev).toBe(0);
    expect(first.data.strokes).toHaveLength(2);
    expect(writes[1].record).toEqual({ rev: 21, data: { ...first.data, strokes: [remote, ...first.data.strokes] } });
    if (doubleConflict) {
      await expect(page.locator('#docSaveStatus')).toContainText('저장 안 됨');
      await page.locator('#docSaveStatus button').click();
      await expect(page.locator('#docSaveStatus')).toContainText('저장됨');
      expect(writes).toHaveLength(3);
    } else {
      await expect(page.getByText('다른 기기에서 이 쪽을 고쳤습니다.', { exact: false })).toBeVisible();
      await expect(page.locator('#docSaveStatus')).toContainText('저장됨');
      expect(writes).toHaveLength(2);
    }
    await expect(paths(page)).toHaveCount(3);
  });
}

test('NT2B-S1 ★ erasing the final local stroke and leaving the page preserves a concurrent stroke', async ({ page }) => {
  const erased = { id: 's_erased', t: 'pen', c: 'ink', w: 0.004, p: [0.2, 0.2, 0.4, 0.3] };
  const added = { ...erased, id: 's_added', p: [0.6, 0.6, 0.75, 0.75] };
  const writes = [];
  let rev = 1;
  await mockViewer(page, { annotations: async (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { pages: [{
        page: 1, rev, data: { v: 1, strokes: rev === 1 ? [erased] : [erased, added], pins: [] },
      }] } });
    }
    expect(route.request().method()).toBe('PUT');
    const record = route.request().postDataJSON();
    writes.push(record);
    if (record.rev === 1) {
      rev = 2;
      return route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT' } });
    }
    return route.fulfill({ json: { page: 1, rev: 3, data: record.data } });
  } });
  await page.goto(path);
  await tool(page, 'erase').click();
  await expect(paths(page)).toHaveCount(1);
  await stroke(page, 'pen', 7);
  await expect(paths(page)).toHaveCount(0);
  await page.getByRole('button', { name: '다음 ›', exact: true }).click();
  await expect.poll(() => writes).toEqual([
    { rev: 1, data: { v: 1, strokes: [], pins: [] } },
    { rev: 2, data: { v: 1, strokes: [added], pins: [] } },
  ]);
  await page.getByRole('button', { name: '‹ 이전', exact: true }).click();
  await expect(paths(page)).toHaveCount(1);
});

for (const inFlight of [false, true]) {
  test(`NT2B-R1 leaving the viewer saves ${inFlight ? 'edits queued behind an in-flight write' : 'edits before debounce'}`, async ({ page }) => {
    let releaseFirst;
    const firstResponse = new Promise((resolve) => { releaseFirst = resolve; });
    const writes = [];
    let stored;
    const doc = await mockViewer(page, { annotations: async (route, id, number) => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: { pages: stored ? [stored] : [] } });
      writes.push({ id, number, ...request.postDataJSON() });
      if (inFlight && writes.length === 1) await firstResponse;
      const { rev, data } = request.postDataJSON();
      expect(request.method()).toBe('PUT');
      expect(rev).toBe(stored?.rev ?? 0);
      stored = { page: Number(number), rev: rev + 1, data };
      await route.fulfill({ json: stored });
    } });
    await page.goto(path);
    await tool(page, 'pen').click();
    await expect(page.locator('#docAnnotationLayer')).toBeVisible();
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 100));
    await stroke(page, 'pen', 1);
    if (inFlight) {
      await page.clock.runFor(1200);
      await expect.poll(() => writes.length).toBe(1);
      await stroke(page, 'pen', 2, 0.1);
    }
    await expect(paths(page)).toHaveCount(inFlight ? 2 : 1);
    expect(writes).toHaveLength(inFlight ? 1 : 0);
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    try {
      await page.locator('a[href="/notes.html?folder=none"]').click();
      await expect(page).toHaveURL(/\/notes\.html\?folder=none$/);
      await expect(page.locator('#docAnnotationLayer')).toHaveCount(0);
      expect(await page.evaluate(() => document.visibilityState)).toBe('visible');
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);
    } finally {
      releaseFirst();
    }
    const expectedCount = inFlight ? 2 : 1;
    await expect.poll(() => stored?.data.strokes.length).toBe(expectedCount);
    expect(writes.map(({ id, number, rev }) => [id, number, rev]))
      .toEqual(Array.from({ length: expectedCount }, (_, rev) => [doc.files[0].id, '1', rev]));
    if (inFlight) expect(stored.data.strokes[0]).toEqual(writes[0].data.strokes[0]);
    await page.clock.resume();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp('/note\\.html'));
    await expect(paths(page)).toHaveCount(expectedCount);
  });
}

async function cacheKeys(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('ulp-note-files', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const keys = db.transaction('files').objectStore('files').getAllKeys();
      keys.onsuccess = () => { db.close(); resolve(keys.result); };
      keys.onerror = () => { db.close(); reject(keys.error); };
    };
  }));
}

test('NT2B-C1 ★ second open uses cache, file deletion and A→B evict A entries', async ({ page }) => {
  const urls = [];
  const downloads = [];
  const doc = await mockViewer(page, { urls, downloads });
  const [pdf, png] = doc.files;
  await page.goto(path);
  await expect(currentCanvas(page, 1)).toBeVisible();
  await file(page, 'photo.png').click();
  await expect.poll(() => pixel(currentCanvas(page, 1))).toEqual([255, 255, 255, 255]);
  const a = DEFAULT_ME.id;
  await expect.poll(() => cacheKeys(page)).toEqual([[a, pdf.id], [a, png.id]]);
  await page.reload();
  await expect(currentCanvas(page, 1)).toBeVisible();
  expect(urls).toEqual([pdf.id, png.id]);
  expect(downloads).toEqual([pdf.id, png.id]);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'photo.png 제거', exact: true }).click();
  await expect.poll(() => cacheKeys(page)).toEqual([[a, pdf.id]]);
  await page.evaluate(() => window.__supabaseAuthListener('SIGNED_IN', {
    access_token: 'fake-b', user: { id: '00000000-0000-4000-8000-000000000002', email: 'b@example.com' },
  }));
  await expect(page).toHaveURL(/\/notes\.html$/);
  await expect.poll(() => cacheKeys(page)).toEqual([]);
});

for (const bySize of [false, true]) {
  test(`NT2B-C1 ★ LRU evicts the oldest on the ${bySize ? '150 MiB cap' : '21st file'}`, async ({ page }) => {
    const doc = await mockViewer(page);
    await page.goto(path);
    await expect(currentCanvas(page, 1)).toBeVisible();
    await page.evaluate(({ uid, bySize, first }) => new Promise((resolve, reject) => {
      const request = indexedDB.open('ulp-note-files', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('files', 'readwrite');
        const store = tx.objectStore('files');
        store.delete([uid, first]);
        const count = bySize ? 2 : 20;
        const sizeBytes = bySize ? 75 * 1024 * 1024 : 1;
        const bytes = new ArrayBuffer(sizeBytes);
        for (let index = 0; index < count; index++) {
          store.put({ uid, fileId: 'seed-' + String(index).padStart(2, '0'), used: index, mime: 'image/png', sizeBytes, bytes });
        }
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    }), { uid: DEFAULT_ME.id, bySize, first: doc.files[0].id });
    await file(page, 'photo.png').click();
    await expect.poll(() => pixel(currentCanvas(page, 1))).toEqual([255, 255, 255, 255]);
    const keys = await cacheKeys(page);
    expect(keys).toHaveLength(bySize ? 2 : 20);
    expect(keys).not.toContainEqual([DEFAULT_ME.id, 'seed-00']);
    expect(keys).toContainEqual([DEFAULT_ME.id, 'seed-01']);
    expect(keys).toContainEqual([DEFAULT_ME.id, doc.files[1].id]);
  });
}

test('NT2B-C2 obsolete file response cannot change the canvas or populate the cache', async ({ page }) => {
  const doc = fixture();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const downloads = [];
  await mockViewer(page, { doc, downloads, holdDownload: (id) => id === doc.files[0].id ? gate : undefined });
  await page.goto(path);
  try {
    await expect.poll(() => downloads).toEqual([doc.files[0].id]);
    await file(page, 'photo.png').click();
    await expect.poll(() => pixel(currentCanvas(page, 1))).toEqual([255, 255, 255, 255]);
  } finally {
    release();
  }
  expect(await cacheKeys(page)).toEqual([[DEFAULT_ME.id, doc.files[1].id]]);
  expect(await pixel(currentCanvas(page, 1))).toEqual([255, 255, 255, 255]);
});

test('NF1-V4 text and download-only branches, row actions target the named file', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 820 });
  const contents = [
    Buffer.from('# 오늘 연습\n\n- **리듬**\n- `80 BPM`\n\n<img src="https://example.test/raw">\n![외부](https://example.test/image)\n'),
    Buffer.from('  하나\n   둘  \n'),
    Buffer.from('템포,계산\n80,=1+2\n'),
    Buffer.from('{\\rtf1 practice}'),
    Buffer.alloc(1_048_577, 65),
  ];
  const definitions = [
    ['연습 메모.md', 'text/markdown'],
    ['템포 기록.txt', 'text/plain'],
    ['연습.csv', 'text/csv'],
    ['수업자료'.repeat(24) + '.rtf', 'application/rtf'],
    ['큰 기록.txt', 'text/plain'],
  ];
  const doc = fixture();
  const urls = [];
  const downloads = [];
  const saves = [];
  const files = definitions.map(([fileName, mime], sortOrder) => ({
    ...doc.files[0], id: doc.files[0].id.slice(0, -3) + (120 + sortOrder), fileName, mime,
    sizeBytes: contents[sortOrder].length, sortOrder,
  }));
  doc.files = files.slice();
  doc.fileCount = files.length;
  let failed = false;
  await mockViewer(page, {
    doc, urls, downloads, body: (item) => contents[item.sortOrder],
    annotations: () => { throw new Error('Unexpected annotation request'); },
    save: async (route, item) => {
      saves.push(item.id);
      if (!failed) {
        failed = true;
        return route.fulfill({ status: 502, json: { code: 'STORAGE_ERROR' } });
      }
      return route.fulfill({
        contentType: 'application/octet-stream',
        headers: { 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'attachment' },
        body: contents[item.sortOrder],
      });
    },
  });
  const external = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://example.test/')) external.push(request.url());
  });
  await page.goto(path);
  const stage = page.locator('#docStage');
  await expect(stage.getByRole('heading', { name: '오늘 연습' })).toBeVisible();
  await expect(stage.locator('li strong')).toHaveText('리듬');
  await expect(stage.locator('li code')).toHaveText('80 BPM');
  await expect(stage).toContainText('<img src=');
  await expect(stage.locator('a,img,canvas')).toHaveCount(0);
  await expect(page.locator('#docTools,#docPager')).toHaveCount(0);

  await file(page, '템포 기록.txt').click();
  await expect.poll(() => stage.locator('pre').textContent()).toBe(contents[1].toString());
  await file(page, '연습.csv').click();
  await expect.poll(() => stage.locator('pre').textContent()).toBe(contents[2].toString());
  await file(page, '큰 기록.txt').click();
  await expect(stage).toContainText('1 MiB');
  await file(page, files[3].fileName).click();
  await expect(stage).toContainText('기기의 앱에서 열 수 있습니다');
  expect(urls).toEqual(files.slice(0, 3).map((item) => item.id));
  expect(downloads).toEqual(urls);
  expect(external).toEqual([]);

  const nonSelected = files[1];
  const save = page.getByRole('button', { name: nonSelected.fileName + ' 저장', exact: true });
  const remove = page.getByRole('button', { name: nonSelected.fileName + ' 제거', exact: true });
  for (const button of [save, remove]) {
    const bounds = await button.boundingBox();
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(await button.getAttribute('title')).toBe(await button.getAttribute('aria-label'));
  }
  await save.click();
  await expect(page.getByRole('alert')).toHaveText('파일을 저장하지 못했습니다.');
  const downloaded = page.waitForEvent('download');
  await save.click();
  const result = await downloaded;
  expect(result.suggestedFilename()).toBe(nonSelected.fileName);
  expect(require('node:fs').readFileSync(await result.path())).toEqual(contents[1]);
  expect(saves).toEqual([nonSelected.id, nonSelected.id]);
  page.once('dialog', (dialog) => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  await expect(stage).toContainText('기기의 앱에서 열 수 있습니다');
  expect(await page.locator('#docViewer').evaluate((el) => el.scrollWidth)).toBe(await page.locator('#docViewer').evaluate((el) => el.clientWidth));
  if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: info.outputPath('nf1-view-390.png'), fullPage: true });
});

test('NF-1 native save hands off the original bytes and surfaces write failure', async ({ page }) => {
  const body = Buffer.from([0, 127, 128, 255]);
  const doc = fixture();
  const item = { ...doc.files[0], fileName: '원본 문서.hwp', mime: 'application/x-hwp', sizeBytes: body.length };
  doc.files[0] = item;
  await page.addInitScript(() => {
    window.noteExports = [];
    window.Capacitor = {
      PluginHeaders: [{ name: 'NoteFileExport', methods: [{ name: 'save', rtype: 'promise' }] }],
      async nativePromise(plugin, method, options) {
        window.noteExports.push({ plugin, method, options });
        if (window.noteExports.length === 1) throw new Error('Unable to write document');
      },
    };
  });
  await mockViewer(page, {
    doc, save: (route) => route.fulfill({ contentType: 'application/octet-stream', body }),
  });
  const browserDownloads = [];
  page.on('download', (download) => browserDownloads.push(download.suggestedFilename()));
  await page.goto(path);
  const save = page.getByRole('button', { name: item.fileName + ' 저장', exact: true });
  await expect(save).toBeVisible();
  await page.evaluate(() => { window.androidBridge = {}; });
  await save.click();
  const exports = () => page.evaluate(() => window.noteExports);
  const expected = { plugin: 'NoteFileExport', method: 'save', options: {
    name: item.fileName, mime: item.mime, base64: body.toString('base64'),
  } };
  await expect.poll(exports, { timeout: 3000 }).toEqual([expected]);
  await expect(page.getByRole('alert')).toHaveText('파일을 저장하지 못했습니다.');
  await save.click();
  await expect.poll(exports).toEqual([expected, expected]);
  await expect(save).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(browserDownloads).toEqual([]);
});

test('NF1-V4 late download is discarded on selection change; GIF has one annotation page', async ({ page }) => {
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  const doc = fixture();
  doc.files[1] = { ...doc.files[1], fileName: '움직임.gif', mime: 'image/gif', sizeBytes: gif.length };
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  await mockViewer(page, {
    doc, body: (item) => item.mime === 'image/gif' ? gif : undefined,
    save: async (route) => {
      await hold;
      await route.fulfill({ contentType: 'application/octet-stream', body: gif });
    },
  });
  const saved = [];
  page.on('download', (download) => saved.push(download.suggestedFilename()));
  await page.goto(path);
  await expect(currentCanvas(page, 1)).toBeVisible();
  const request = page.waitForRequest((req) => req.url().endsWith('/download'));
  await page.getByRole('button', { name: '움직임.gif 저장', exact: true }).click();
  await request;
  const settled = page.waitForEvent('requestfailed', (req) => req.url().endsWith('/download'));
  await file(page, '움직임.gif').click();
  release();
  await expect(page.locator('#docPager')).toContainText('/ 1');
  await expect(page.locator('#docAnnotationLayer')).toBeVisible();
  await expect(page.getByRole('button', { name: '움직임.gif 저장', exact: true })).toBeEnabled();
  await settled;
  expect(saved).toEqual([]);
});

test('NF1-V5 Drive save checks download permission and only opens a verified Google link', async ({ page }) => {
  const doc = fixture();
  const key = 'drive-test-key';
  const file = { ...doc.files[0], fileName: 'Drive 문서.rtf', mime: 'application/rtf', storage: 'drive', storageKey: key };
  doc.files = [file];
  doc.fileCount = 1;
  await page.addInitScript(() => {
    const google = { accounts: { oauth2: { initTokenClient: ({ callback }) => ({
      requestAccessToken: () => queueMicrotask(() => callback({ access_token: 'nf1-oauth', expires_in: 3600 })),
    }) } } };
    Object.defineProperty(window, 'google', { get: () => google, set() {} });
    window.open = () => null; // Popup policy requires an explicit link.
  });
  await page.route('https://accounts.google.com/gsi/client', (route) => route.abort());
  await page.route('**/config.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: "window.ULEVELP_CONFIG={supabaseUrl:'https://vefrfhafmiiivpgjhqiu.supabase.co',supabaseAnonKey:'local',googleClientId:'local-drive'};",
  }));
  const responses = [
    { capabilities: { canDownload: false } },
    { capabilities: { canDownload: true }, webContentLink: 'https://example.test/uc?id=' + key },
    { capabilities: { canDownload: true }, webContentLink: 'https://drive.google.com/uc?id=' + key + '&export=download' },
  ];
  let calls = 0;
  await page.route((url) => url.origin === 'https://www.googleapis.com', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    expect(url.pathname).toBe('/drive/v3/files/' + key);
    expect(url.searchParams.get('fields')).toBe('trashed,capabilities(canDownload),webContentLink');
    expect(req.headers().authorization).toBe('Bearer nf1-oauth');
    return route.fulfill({ json: responses[calls++], headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  const urls = [];
  await mockViewer(page, { doc, urls });
  await page.goto(path);
  await expect(page.locator('#docStage')).toContainText('기기의 앱에서 열 수 있습니다');
  expect(calls).toBe(0);
  expect(urls).toEqual([]);
  const name = file.fileName + ' 저장';
  const button = page.getByRole('button', { name, exact: true });
  const link = page.getByRole('link', { name, exact: true });
  for (let i = 0; i < 2; i++) {
    await button.click();
    await expect(page.getByRole('alert')).toContainText('파일을 저장하지 못했습니다');
    await expect(link).toHaveCount(0);
  }
  await button.click();
  await expect(link).toHaveAttribute('href', responses[2].webContentLink);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(calls).toBe(3);
});

test('NF1-V4 text response is bounded at 1 MiB even when metadata allows preview', async ({ page }) => {
  const doc = fixture();
  const size = 1_048_576;
  doc.files = [{ ...doc.files[0], fileName: '텍스트 한도.txt', mime: 'text/plain', sizeBytes: size }];
  doc.fileCount = 1;
  const original = Buffer.alloc(size, ' ');
  original.set(Buffer.from('preview-ok'));
  let attempts = 0;
  await mockViewer(page, { doc, body: () => ++attempts === 1 ? Buffer.concat([original, Buffer.from('x')]) : original });
  await page.goto(path);
  await expect(page.locator('#docStage [role="alert"]')).toBeVisible();
  await expect(page.locator('#docStage pre')).toHaveCount(0);
  await page.locator('#docStage button').click();
  await expect(page.locator('#docStage pre')).toContainText('preview-ok');
  expect(await page.locator('#docStage pre').evaluate((el) => el.textContent.length)).toBe(size);
  expect(attempts).toBe(2);
});
