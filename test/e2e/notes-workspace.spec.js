// NT-2a 학습 노트 워크스페이스(가짜 API): 노트북 선택·주소·뒤로 가기, 노트북 쓰기, 자료 올리기·보상, 무료/관리자, 계정 전환
// 명세: 개발산출물/명세/NT-2_구현명세.md §4·§8.1 (NT2A-W1·W2·U1·T1·R1)
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, DEFAULT_ME, FIXTURES } = require('./support/mock-app');
const { imageZip } = require('../fixtures/note-image-zip');

const FID = (n) => `00000000-0000-4000-8000-0000000003f${n}`;
const DID = (n) => `00000000-0000-4000-8000-0000000004d${n}`;
const PRO_LIMITS = { ...DEFAULT_ME.limits, ai: true, drive: false, noteFolders: 15, noteDocs: 1000, noteFiles: true, fileBytes: 524288000 };
const PRO_ME = { tier: 'pro', billingTier: 'pro', limits: PRO_LIMITS, usage: { songs: 0, categories: 0, takeBytes: 0, takeSongs: 0, fileBytes: 1048576 }, credits: { monthly: 30, purchased: 0 } };

const folder = (n, name, color = null) => ({ id: FID(n), name, color, sortOrder: n, docCount: 0, aiNoteCount: 0, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' });
const doc = (n, folderId, over) => ({
  id: DID(n), kind: 'document', title: `자료 ${n}`, folderId, rev: 1, fileCount: 1,
  firstFile: { id: `00000000-0000-4000-8000-0000000005e${n}`, mime: 'application/pdf' },
  createdAt: '2026-11-21T00:00:00Z', updatedAt: `2026-11-2${n}T00:00:00Z`, ...over,
});
const aiNote = (id, title, folderId, createdAt) => ({ ...FIXTURES.note, id, title, folderId, createdAt });

function fixture() {
  return {
    folders: [folder(1, '재즈 화성', 'orange'), folder(2, '클래식 기타', 'slate'), folder(3, '레슨 숙제')],
    docs: [doc(1, FID(1)), doc(2, FID(1)), doc(3, FID(2))],
    notes: [
      aiNote('00000000-0000-4000-8000-000000000201', 'AI 노트 하나', FID(1), '2026-11-02T00:00:00Z'),
      aiNote('00000000-0000-4000-8000-000000000202', 'AI 노트 둘', null, '2026-11-01T00:00:00Z'),
    ],
  };
}

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });

/** 상태를 가진 가짜 노트 워크스페이스 API. calls에 [method, path, body]를 남긴다 */
function workspaceRoutes(db, calls, opts = {}) {
  const countOf = (f) => ({
    ...f,
    docCount: db.docs.filter((d) => d.folderId === f.id).length,
    aiNoteCount: db.notes.filter((n) => n.folderId === f.id).length,
  });
  return [
    [(url) => url.pathname.startsWith('/api/v1/note-folders'), async (route) => {
      const req = route.request();
      const p = new URL(req.url()).pathname;
      const body = req.postDataJSON ? (() => { try { return req.postDataJSON(); } catch { return null; } })() : null;
      calls.push([req.method(), p, body]);
      if (opts.holdFolders) await opts.holdFolders(req);
      if (req.method() === 'GET') return json(route, { folders: db.folders.map(countOf) });
      if (req.method() === 'POST') {
        const f = folder(db.folders.length + 4, body.name, body.color ?? null);
        db.folders.push(f);
        return json(route, { folder: countOf(f) }, 201);
      }
      if (p.endsWith('/order')) {
        db.folders = body.ids.map((id) => db.folders.find((f) => f.id === id));
        return json(route, { folders: db.folders.map(countOf) });
      }
      const id = p.split('/').pop();
      if (req.method() === 'DELETE') {
        db.folders = db.folders.filter((f) => f.id !== id);
        db.docs.forEach((d) => { if (d.folderId === id) d.folderId = null; });
        db.notes.forEach((n) => { if (n.folderId === id) n.folderId = null; });
        return json(route, { ok: true });
      }
      const f = db.folders.find((x) => x.id === id);
      Object.assign(f, body);
      return json(route, { folder: countOf(f) });
    }],
    [(url) => url.pathname.startsWith('/api/v1/note-docs'), async (route) => {
      const req = route.request();
      const p = new URL(req.url()).pathname;
      const isJson = (req.headers()['content-type'] || '').includes('application/json');
      const body = isJson ? req.postDataJSON() : null;
      calls.push([req.method(), p, body ?? (req.method() === 'POST' ? 'multipart' : null)]);
      if (req.method() === 'GET' && p === '/api/v1/note-docs') {
        if (opts.holdDocs) await opts.holdDocs(req);
        return json(route, { docs: opts.docsFor ? opts.docsFor(req) : db.docs });
      }
      if (req.method() === 'POST' && p === '/api/v1/note-docs') {
        if (opts.createDoc) return opts.createDoc(route, body);
        const d = doc(db.docs.length + 5, body.folderId, { kind: body.kind, body: body.body ?? {}, title: body.title, fileCount: 0, firstFile: null, updatedAt: '2026-11-30T00:00:00Z' });
        db.docs.push(d);
        return json(route, { doc: { ...d, body: d.body, files: [] } }, 201);
      }
      const m = p.match(/^\/api\/v1\/note-docs\/([^/]+)(\/files)?$/);
      const d = m && db.docs.find((x) => x.id === m[1]);
      if (!d) return json(route, { code: 'NOT_FOUND', message: 'no' }, 404);
      if (m[2]) {
        if (opts.failUpload) return json(route, { code: 'STORAGE_ERROR', message: 'fail' }, 503);
        const fileName = body?.fileName ?? req.postData()?.match(/filename="([^"]+)"/)?.[1];
        const failure = await opts.zipUpload?.(fileName, d.id);
        if (failure === 'lost') return route.abort('failed');
        if (failure) return json(route, { code: failure.code }, failure.status);
        d.fileCount += 1;
        const file = { id: `00000000-0000-4000-8000-00000000060${d.fileCount}`, docId: d.id,
          storage: body?.storage ?? 'supabase', fileName: opts.zipUpload ? fileName : `f${d.fileCount}.pdf`,
          mime: body?.mime ?? 'application/pdf', sizeBytes: 9, sortOrder: d.fileCount - 1, createdAt: '2026-11-30T00:00:00Z' };
        d.files = [...(d.files || []), file];
        d.firstFile = d.firstFile || { id: file.id, mime: file.mime };
        return json(route, { file }, 201);
      }
      if (req.method() === 'DELETE') {
        db.docs = db.docs.filter((x) => x.id !== d.id);
        return json(route, { ok: true });
      }
      if (req.method() === 'PATCH') {
        Object.assign(d, body);
        return json(route, { doc: { ...d, body: d.body ?? {}, files: d.files || [] } });
      }
      return json(route, { doc: { ...d, body: d.body ?? {}, files: d.files || [] } });
    }],
    [(url) => /^\/api\/v1\/notes\/[^/]+\/folder$/.test(url.pathname), (route) => {
      const req = route.request();
      const id = new URL(req.url()).pathname.split('/')[4];
      const body = req.postDataJSON();
      calls.push([req.method(), new URL(req.url()).pathname, body]);
      const n = db.notes.find((x) => x.id === id);
      n.folderId = body.folderId;
      return json(route, { note: n });
    }],
  ];
}

async function open(page, { me = PRO_ME, db = fixture(), calls = [], width = 1280, opts = {}, path = '/notes.html', extraRoutes = [] } = {}) {
  await page.setViewportSize({ width, height: 900 });
  await mockApp(page, { ...STATES.user, me, notes: db.notes, routes: [...workspaceRoutes(db, calls, opts), ...extraRoutes] });
  await page.goto(path, { waitUntil: 'load' });
  return (await page.locator('#root').count()) > 0;
}

const cards = (page) => page.locator('#notesList .note-card');

async function openMaterialPicker(page) {
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await expect(page.locator('#noteUploadDialog')).toBeVisible();
}

test('UX1-3b free text import starts on file drop with no attachment or Drive calls', async ({ page }) => {
  const calls = [];
  const me = { ...PRO_ME, limits: { ...PRO_LIMITS, noteFiles: false, drive: false }, storageProvider: 'supabase' };
  await open(page, { calls, me, db: { folders: [], docs: [], notes: [] } });
  await openMaterialPicker(page);
  await page.locator('#noteUploadInput').dispatchEvent('cancel', { bubbles: true, cancelable: true });
  await expect(page.locator('#noteUploadPick')).toBeFocused();
  const drop = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['# 제목\n**한글** 😀'], 'memo.MD', { type: 'application/octet-stream' }));
    return transfer;
  });
  await page.locator('#noteUploadPick').dispatchEvent('drop', { dataTransfer: drop });
  await page.locator('#noteTextAsNote').click(); // UR-3: 노트로 변환 / 파일 그대로 선택
  await expect(page).toHaveURL(/\/note\.html\?doc=/);
  await expect(page.locator('#blockDocTitle')).toHaveValue('memo');
  await expect(page.locator('#blockSaveStatus')).toHaveText('저장됨');
  expect(calls.filter(([method]) => method !== 'GET')).toEqual([['POST', '/api/v1/note-docs', {
    kind: 'block', title: 'memo', folderId: null,
    body: { version: 1, blocks: [
      { type: 'heading', text: '제목', format: 'markdown' },
      { type: 'paragraph', text: '**한글** 😀', format: 'markdown' },
    ] },
  }]]);
});

test('UX1-3b text selection rejects mixed and queued files and honors notebook choice', async ({ page }) => {
  const calls = [];
  await open(page, { calls });
  await openMaterialPicker(page);
  await page.locator('#noteUploadFolder').selectOption(FID(2));
  const input = page.locator('#noteUploadInput');
  const text = { name: '연습.TXT', mimeType: 'text/plain', buffer: Buffer.from('  plain **text**  ') };
  const csv = { name: 'ordinary.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') };
  await input.setInputFiles([text, csv]);
  await expect(page.locator('#noteUploadError')).toContainText('하나만');
  await input.setInputFiles(csv);
  await expect(page.locator('#noteUploadFiles')).toContainText(csv.name);
  await input.setInputFiles(text);
  await expect(page.locator('#noteUploadError')).toContainText('하나만');
  await expect(page.locator('#noteUploadFiles')).toContainText(csv.name);
  await expect(page.locator('#noteUploadFolder')).toHaveValue(FID(2));
  expect(calls.filter(([method]) => method !== 'GET')).toHaveLength(0);
  await page.locator('#noteUploadFiles button').click();
  await input.setInputFiles(text);
  await page.locator('#noteTextAsNote').click();
  await expect(page).toHaveURL(/\/note\.html\?doc=/);
  expect(calls.filter(([method]) => method !== 'GET')).toEqual([['POST', '/api/v1/note-docs', {
    kind: 'block', title: '연습', folderId: FID(2),
    body: { version: 1, blocks: [{ type: 'paragraph', text: '  plain **text**  ' }] },
  }]]);
});

test('UX1-3b cancelling a pending text read discards it and lets a fresh selection create one note', async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      if (this.name !== 'delayed.md') return read.call(this);
      return new Promise((resolve) => { window.finishTextRead = () => resolve(new TextEncoder().encode('stale').buffer); });
    };
  });
  const calls = [];
  await open(page, { calls });
  await openMaterialPicker(page);
  const picker = page.locator('#noteUploadInput');
  await picker.setInputFiles({ name: 'delayed.md', mimeType: 'text/markdown', buffer: Buffer.from('stale') });
  await page.locator('#noteTextAsNote').click();
  await expect(page.locator('#noteUploadDialog')).toContainText('텍스트 파일을 읽는 중');
  await page.locator('#noteUploadCancel').click();
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await page.evaluate(() => window.finishTextRead());
  await openMaterialPicker(page);
  await picker.setInputFiles({ name: 'fresh.md', mimeType: 'text/markdown', buffer: Buffer.from('fresh') });
  await page.locator('#noteTextAsNote').click();
  await expect(page.locator('#blockDocTitle')).toHaveValue('fresh');
  expect(calls.filter(([method]) => method !== 'GET').map(([, , payload]) => payload.title)).toEqual(['fresh']);
});

test('UX1-3b posted conversion locks selection and ignores the result after account changes', async ({ page }) => {
  const entered = deferred();
  const release = deferred();
  const calls = [];
  let uid = DEFAULT_ME.id;
  await open(page, {
    calls,
    opts: { async createDoc(route, payload) {
      entered.resolve();
      await release.promise;
      return json(route, { doc: doc(9, null, { ...payload, fileCount: 0, firstFile: null, files: [] }) }, 201);
    } },
    extraRoutes: [[(url) => url.pathname === '/api/v1/me', (route) => json(route, { ...DEFAULT_ME, ...PRO_ME, id: uid })]],
  });
  await openMaterialPicker(page);
  const file = { name: 'held.md', mimeType: 'text/markdown', buffer: Buffer.from('held') };
  await page.locator('#noteUploadInput').setInputFiles(file);
  await page.locator('#noteTextAsNote').click();
  await entered.promise;
  await expect(page.locator('#noteUploadDialog')).toContainText('노트 만드는 중');
  await expect(page.locator('#noteUploadPick')).toBeDisabled();
  await expect(page.locator('#noteUploadFolder')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteUploadDialog')).toBeVisible();
  uid = '00000000-0000-4000-8000-000000000002';
  await page.evaluate((id) => {
    const session = { access_token: 'new-session', user: { id } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    window.__supabaseAuthListener('SIGNED_IN', session);
  }, uid);
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  release.resolve();
  await expect(page).toHaveURL(/\/notes\.html/);
  expect(calls.filter(([method]) => method !== 'GET')).toEqual([['POST', '/api/v1/note-docs', {
    kind: 'block', title: 'held', folderId: null,
    body: { version: 1, blocks: [{ type: 'paragraph', text: 'held', format: 'markdown' }] },
  }]]);
});

for (const [status, code, message] of [
  [401, 'UNAUTHORIZED', /로그인/], [403, 'NOTE_DOC_LIMIT_EXCEEDED', /30/],
  [404, 'NOT_FOUND', /저장 위치/], [413, 'NOTE_BODY_TOO_LARGE', /1 MiB/], [503, 'UNAVAILABLE', /생성 여부/],
]) {
  test(`UX1-3b import failure ${status} keeps the dialog and never posts an attachment`, async ({ page }) => {
    const calls = [];
    await open(page, { calls, opts: { createDoc: (route) => json(route, { code, detail: { limit: 30 } }, status) } });
    await openMaterialPicker(page);
    await page.locator('#noteUploadInput').setInputFiles({ name: 'memo.txt', mimeType: 'text/plain', buffer: Buffer.from('memo') });
    await page.locator('#noteTextAsNote').click();
    await expect(page.locator('#noteUploadError')).toContainText(message);
    await expect(page.locator('#noteUploadDialog')).toBeVisible();
    await expect(page.locator('#noteUploadPick'))[status === 503 ? 'toBeDisabled' : 'toBeEnabled']();
    expect(calls.filter(([method]) => method !== 'GET').map(([, path]) => path)).toEqual(['/api/v1/note-docs']);
  });
}

test('UR-3 md 하나를 고르면 먼저 넣는 방식을 묻고, 파일 그대로는 대기 목록 → 자료로 올린다', async ({ page }) => {
  const calls = [];
  await open(page, { calls });
  await openMaterialPicker(page);
  await page.locator('#noteUploadInput').setInputFiles({ name: 'Sound_Design.md', mimeType: 'text/markdown', buffer: Buffer.from('# 제목\n본문') });
  const choice = page.locator('#noteTextChoice');
  await expect(choice).toContainText('Sound_Design.md');
  await expect(choice.locator('button')).toHaveText(['노트로 변환', '파일 그대로 올리기']);
  expect(calls.filter(([method]) => method !== 'GET')).toHaveLength(0); // 고르기 전에는 아무것도 만들지 않는다
  await page.locator('#noteTextAsFile').click();
  await expect(choice).toHaveCount(0);
  await expect(page.locator('#noteUploadFiles')).toContainText('Sound_Design.md');
  await page.locator('#noteUploadSubmit').click();
  await expect.poll(() => calls.filter(([method]) => method === 'POST').map(([, path, body]) => [path, body === 'multipart' ? 'multipart' : body?.kind])).toEqual([
    ['/api/v1/note-docs', 'document'], [`/api/v1/note-docs/${DID(8)}/files`, 'multipart'],
  ]);
});

test('UR-3 무료 계정이 파일 그대로를 고르면 업그레이드 안내, 노트로 변환은 그대로 된다', async ({ page }) => {
  const calls = [];
  const me = { ...PRO_ME, limits: { ...PRO_LIMITS, noteFiles: false } };
  await open(page, { calls, me, db: { folders: [], docs: [], notes: [] } });
  await openMaterialPicker(page);
  await page.locator('#noteUploadInput').setInputFiles({ name: 'memo.md', mimeType: 'text/markdown', buffer: Buffer.from('memo') });
  await page.locator('#noteTextAsFile').click();
  await expect(page.locator('#noteProDialog')).toContainText('PRO부터');
  expect(calls.filter(([method]) => method !== 'GET')).toHaveLength(0);
  await page.locator('#noteProDialog button').click();
  await page.locator('#noteUploadInput').setInputFiles({ name: 'memo.md', mimeType: 'text/markdown', buffer: Buffer.from('memo') });
  await page.locator('#noteTextAsNote').click();
  await expect(page).toHaveURL(/\/note\.html\?doc=/);
});

const archive = (entries, name = 'pages.ZIP') => ({ name, mimeType: 'application/zip', buffer: imageZip(entries) });
const regular = { name: 'ordinary.csv', mimeType: 'text/plain', buffer: Buffer.from('ordinary') };
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

test('NF2-V1/V4 preserves regular uploads and retries on the same document in order', async ({ page }) => {
  const calls = [];
  const sent = [];
  const db = fixture();
  let retry = false;
  await open(page, { db, calls, opts: { zipUpload(name, id) {
    sent.push([name, id]);
    if (name === 'page2.png' && !retry) return { code: 'STORAGE_ERROR', status: 502 };
    if (name === 'page3.png') return { code: 'INVALID_NOTE_FILE', status: 400 };
  } } });
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', regular);
  await page.setInputFiles('#noteUploadInput', [regular, archive([{ name: 'mixed.png' }])]);
  await expect(page.locator('#noteZipError')).toContainText('ZIP은 한 개만');
  await expect(page.locator('#noteUploadFiles li')).toHaveCount(1);
  const fileChooser = page.waitForEvent('filechooser');
  await page.locator('#noteUploadPick').click();
  await (await fileChooser).setFiles(archive([
    { name: 'sub/page10.png', method: 8 }, { name: 'page3.png' }, { name: 'page2.png' },
    { name: '.hidden.png' }, { name: 'readme.txt' },
  ]));
  await expect(page.locator('#noteZipReady li')).toHaveText([/page2.png/, /page3.png/, /page10.png/]);
  await expect(page.locator('#noteZipSummary')).toContainText('건너뜀 2개');
  await expect(page.locator('#noteUploadDocTitle')).toHaveValue('page2');
  expect(calls.filter(([method]) => method === 'POST')).toEqual([]);
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteZipResult [data-zip-state=added]')).toHaveCount(1);
  await expect(page.locator('#noteZipResult [data-zip-state=waiting]')).toHaveCount(3);
  retry = true;
  await page.getByRole('button', { name: '남은 파일 올리기' }).click();
  await expect(page.locator('#noteZipResult [data-zip-state=added]')).toHaveCount(3);
  await expect(page.locator('#noteZipResult [data-zip-state=replace]')).toContainText('page3.png');
  expect(sent.map(([name]) => name)).toEqual(['ordinary.csv', 'page2.png', 'page2.png', 'page3.png', 'page10.png']);
  expect(new Set(sent.map(([, id]) => id)).size).toBe(1);
  expect(calls.filter(([method, path]) => method === 'POST' && path === '/api/v1/note-docs')).toHaveLength(1);
  expect(db.docs.at(-1).files.map(({ fileName }) => fileName)).toEqual(['ordinary.csv', 'page2.png', 'page10.png']);
});

test('NF2-V2/V3 cancels a slow browser read and ignores it after immediate reselection', async ({ page }) => {
  await page.addInitScript(() => {
    const slice = File.prototype.slice;
    let release;
    window.releaseZipRead = () => release?.();
    File.prototype.slice = function (...args) {
      const blob = slice.apply(this, args);
      if (this.name === 'slow.ZIP') blob.stream = () => new ReadableStream({
        async start(controller) {
          await new Promise((resolve) => { release = resolve; });
          try { controller.close(); } catch { /* cancelled stream */ }
        },
      });
      return blob;
    };
  });
  const calls = [];
  await open(page, { calls });
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', regular);
  await page.locator('#noteUploadDocTitle').fill('유지할 제목');
  await page.setInputFiles('#noteUploadInput', archive([{ name: 'slow.png' }], 'slow.ZIP'));
  await expect(page.locator('#noteZipChecking')).toBeVisible();
  await expect(page.locator('#noteUploadPick')).toBeDisabled();
  await expect(page.locator('#noteUploadSubmit')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteZipChecking')).toHaveCount(0);
  await expect(page.locator('#noteUploadDocTitle')).toHaveValue('유지할 제목');
  await page.setInputFiles('#noteUploadInput', archive([{ name: 'damaged.png', crc: 15 }]));
  await expect(page.locator('#noteZipError')).toContainText('ZIP이 손상');
  await page.setInputFiles('#noteUploadInput', archive([{ name: 'fast.png' }]));
  await page.evaluate(() => window.releaseZipRead());
  await expect(page.locator('#noteZipReady li')).toHaveText([/fast.png/]);
  await expect(page.locator('#noteUploadFiles li')).toHaveText([/ordinary.csv/]);
  expect(calls.filter(([method]) => method === 'POST')).toEqual([]);
});

test('NF2-V3 Escape waits for the current response and stops with confirmed success', async ({ page }) => {
  const sent = [];
  const started = deferred();
  const release = deferred();
  await open(page, { opts: { async zipUpload(name) {
    sent.push(name);
    started.resolve();
    await release.promise;
  } } });
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', archive([{ name: 'page1.png' }, { name: 'page2.png' }]));
  await page.locator('#noteUploadSubmit').click();
  await started.promise;
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteUploadProgress')).toContainText('현재 파일의 결과를 확인하고 중단합니다.');
  release.resolve();
  await expect(page.locator('#noteZipResult [data-zip-state=added]')).toHaveText(/page1.png/);
  await expect(page.locator('#noteZipResult [data-zip-state=waiting]')).toHaveText(/page2.png/);
  expect(sent).toEqual(['page1.png']);
});

test('NF2-V3 account change abandons a held registration and suppresses subsequent writes', async ({ page }) => {
  const started = deferred();
  const release = deferred();
  const sent = [];
  const id = '00000000-0000-4000-8000-000000000002';
  const bDoc = doc(9, null, { title: '계정 B 자료' });
  let changed = false;
  await open(page, {
    opts: { async zipUpload(name) {
      sent.push(name);
      started.resolve();
      await release.promise;
      return 'lost';
    }, docsFor: () => changed ? [bDoc] : [] },
    extraRoutes: [[(url) => url.pathname === '/api/v1/me', (route) => json(route, { ...DEFAULT_ME, ...PRO_ME, id: changed ? id : DEFAULT_ME.id })]],
  });
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', archive([{ name: 'a1.png' }, { name: 'a2.png' }]));
  await page.locator('#noteUploadSubmit').click();
  await started.promise;
  changed = true;
  await page.evaluate((id) => {
    const session = { access_token: 'b-token', user: { id } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    window.__supabaseAuthListener('SIGNED_IN', session);
  }, id);
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  release.resolve();
  await expect(cards(page).filter({ hasText: '계정 B 자료' })).toHaveCount(1);
  await expect(cards(page).filter({ hasText: 'a1' })).toHaveCount(0);
  expect(sent).toEqual(['a1.png']);
});

test('NF2-V4 Drive registers only individual images and keeps an unconfirmed object', async ({ page }) => {
  const db = fixture();
  const calls = [];
  const google = [];
  await page.addInitScript(() => {
    const google = { accounts: { oauth2: { initTokenClient: ({ callback }) => ({
      requestAccessToken: () => queueMicrotask(() => callback({ access_token: 'nf2-oauth', expires_in: 3600 })),
    }) } } };
    Object.defineProperty(window, 'google', { get: () => google, set() {} });
  });
  await page.route('https://accounts.google.com/gsi/client', (route) => route.abort());
  await page.route('**/config.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: "window.ULEVELP_CONFIG={supabaseUrl:'https://vefrfhafmiiivpgjhqiu.supabase.co',supabaseAnonKey:'local',googleClientId:'local-drive'};",
  }));
  await page.route((url) => url.origin === 'https://www.googleapis.com', async (route) => {
    const request = route.request();
    google.push([request.method(), request.postData()]);
    if (request.method() === 'GET') return json(route, { files: [{ id: 'folder-id' }] });
    return json(route, { id: 'drive-' + google.length });
  });
  await open(page, {
    db, calls,
    me: { ...PRO_ME, storageProvider: 'drive', limits: { ...PRO_LIMITS, drive: true } },
    opts: { zipUpload: (name) => name === 'page2.png' ? 'lost' : undefined },
  });
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', archive([{ name: 'page3.png' }, { name: 'page2.png' }, { name: 'page1.png' }]));
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteUploadError')).toContainText('올리기 결과를 확인하지 못했습니다');
  await expect(page.locator('#noteZipResult [data-zip-state=added]')).toContainText('page1.png');
  await expect(page.locator('#noteZipResult [data-zip-state=unknown]')).toContainText('page2.png');
  await expect(page.locator('#noteZipResult [data-zip-state=waiting]')).toContainText('page3.png');
  await expect(page.locator('#noteUploadSubmit')).toHaveCount(0);
  await expect.poll(() => calls.filter(([method, url]) => method === 'GET' && url === '/api/v1/note-docs/' + db.docs.at(-1).id).length).toBeGreaterThan(0);
  expect(calls.filter(([method, url]) => method === 'POST' && url.endsWith('/files')).map(([, , body]) => [body.fileName, body.storage, body.mime]))
    .toEqual([['page1.png', 'drive', 'image/png'], ['page2.png', 'drive', 'image/png']]);
  expect(google.filter(([method]) => method === 'POST').map(([, body]) => body.match(/"name":"([^"]+)"/)[1]))
    .toEqual(['page1.png', 'page2.png']);
  expect(google.some(([method]) => method === 'DELETE')).toBe(false);
  expect(calls.some(([method]) => method === 'DELETE')).toBe(false);
});

test('NF2-V3 30 second stop deadline abandons an unconfirmed note creation', async ({ page }) => {
  const started = deferred();
  const release = deferred();
  const calls = [];
  const holdCreation = [(url) => url.pathname === '/api/v1/note-docs', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    started.resolve();
    await release.promise;
    return json(route, { doc: { ...doc(9, null), files: [], fileCount: 0 } }, 201);
  }];
  await page.clock.install();
  await open(page, { calls, extraRoutes: [holdCreation] });
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', archive([{ name: 'late.png' }]));
  await page.locator('#noteUploadSubmit').click();
  await started.promise;
  await page.locator('#noteUploadCancel').click();
  await page.clock.fastForward(29_000);
  await expect(page.locator('#noteUploadProgress')).toContainText('현재 파일의 결과');
  await page.clock.fastForward(1_100);
  await expect(page.locator('#noteUploadError')).toContainText('올리기 결과를 확인하지 못했습니다');
  await expect(page.locator('#noteUploadSubmit')).toHaveCount(0);
  release.resolve();
  await expect(page.locator('#noteZipResult [data-zip-state=waiting]')).toContainText('late.png');
  expect(calls.filter(([method]) => method === 'POST' || method === 'DELETE')).toEqual([]);
});

test('NT2A-W1 ★ 전체 5개 · 노트북 선택 · ?folder=none · 뒤로 가기 복원', async ({ page }) => {
  test.skip(!(await open(page)), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(5);
  // 최근순: 자료(updatedAt 11-23·22·21) 다음 AI(createdAt 11-02·01)
  await expect(cards(page).first()).toContainText('자료 3');
  await page.locator(`#noteFolders [data-folder-pick="${FID(1)}"]`).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(page).toHaveURL(new RegExp(`folder=${FID(1)}`));
  await expect(page.locator('#notesList')).toHaveAttribute('aria-label', '재즈 화성');
  await expect(page.locator(`#noteFolders [data-folder-pick="${FID(1)}"]`)).toContainText('3'); // docCount 2 + aiNoteCount 1
  await page.locator('#noteFolders [data-folder-pick="none"]').click();
  await expect(page).toHaveURL(/folder=none/);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('AI 노트 둘');
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`folder=${FID(1)}`));
  await expect(cards(page)).toHaveCount(3);
  // 종류 필터: 자료만 → 2개, 태그 필터는 AI 영상일 때만
  await page.locator('#noteKindFilter [data-kind="pdf"]').click();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.locator('#noteTagFilter')).toBeHidden();
  await page.locator('#noteKindFilter [data-kind="video"]').click();
  await expect(cards(page)).toHaveCount(1);
  await page.locator('#noteTagsToggle').click();
  await expect(page.locator('#noteTagFilter')).toBeVisible();
  // 주소로 바로 들어와도 그 노트북
  await page.goto(`/notes.html?folder=${FID(2)}`, { waitUntil: 'load' });
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('자료 3');
  // 카드 링크: 자료 → note.html?doc=, AI → note.html?id=
  await cards(page).first().locator('[data-doc-row]').click();
  await expect(cards(page).first().getByText('전체 화면으로 열기')).toHaveAttribute('href', `note.html?doc=${DID(3)}`);
});

test('NT2A-W2 노트북 만들기 · 드래그 순서(전체 id) · 삭제 뒤 기본 노트북 · AI 노트 이동', async ({ page }) => {
  const calls = [];
  const db = fixture();
  test.skip(!(await open(page, { db, calls })), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(5);
  await page.locator('#noteFolderAddBtn').click();
  await page.locator('#noteFolderName').fill('새 노트북');
  await page.locator('#noteFolderDialog [data-color-opt="sage"]').click();
  await page.locator('#noteFolderSubmit').click();
  await expect(page.locator('#noteFolderDialog')).toHaveCount(0);
  await expect(page.locator('#noteFolders')).toContainText('새 노트북');
  expect(calls.find((c) => c[0] === 'POST' && c[1] === '/api/v1/note-folders')[2]).toEqual({ name: '새 노트북', color: 'sage' });

  const sidebar = page.locator('#noteFolders');
  // 손잡이 없이 노트북 행 자체를 끈다. 끈 뒤의 클릭은 선택으로 처리하지 않는다.
  await expect(sidebar.locator('[data-note-folder-grip]')).toHaveCount(0);
  const urlBefore = page.url();
  const handle = await sidebar.locator(`[data-folder-pick="${FID(1)}"]`).boundingBox();
  const target = await sidebar.locator(`[data-note-folder-row="${FID(2)}"]`).boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, target.y + target.height * 0.75, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => calls.filter((c) => c[1] === '/api/v1/note-folders/order').length).toBe(1);
  const order = calls.find((c) => c[1] === '/api/v1/note-folders/order')[2].ids;
  expect(order).toEqual([FID(2), FID(1), FID(3), db.folders[3].id]);
  await expect(sidebar.locator('[data-note-folder-row]').first()).toHaveAttribute('data-note-folder-row', FID(2));
  expect(page.url()).toBe(urlBefore);
  await expect(sidebar.locator(`[data-folder-pick="${FID(1)}"]`)).toHaveAttribute('aria-pressed', 'false');
  // 3px 이하로 흔들린 누름은 끌기가 아니라 선택이다
  const pickBox = await sidebar.locator(`[data-folder-pick="${FID(3)}"]`).boundingBox();
  await page.mouse.move(pickBox.x + 20, pickBox.y + pickBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(pickBox.x + 22, pickBox.y + pickBox.height / 2);
  await page.mouse.up();
  await expect(sidebar.locator(`[data-folder-pick="${FID(3)}"]`)).toHaveAttribute('aria-pressed', 'true');
  expect(calls.filter((c) => c[1] === '/api/v1/note-folders/order')).toHaveLength(1);
  await sidebar.locator('[data-folder-pick="all"]').click();

  // AI 노트(기본 노트북)를 레슨 숙제로 이동
  const ai = page.locator('[data-note-id="00000000-0000-4000-8000-000000000202"]');
  await ai.locator('[data-doc-row]').click();
  await ai.locator('[data-card-menu]').click();
  await ai.locator('[data-card-action="move"]').click();
  await ai.locator('select').selectOption(FID(3));
  await ai.getByRole('button', { name: '이동', exact: true }).click();
  await expect.poll(() => calls.some((c) => c[0] === 'PUT' && c[1].endsWith('/folder'))).toBe(true);
  expect(calls.find((c) => c[1].endsWith('/folder'))[2]).toEqual({ folderId: FID(3) });

  // 재즈 화성 삭제 → 안의 노트(AI 1 · 자료 2)는 기본 노트북으로
  await page.locator(`#noteFolders [data-folder-pick="${FID(1)}"]`).click();
  // 이름 바꾸기·색·삭제는 필터 줄 오른쪽 ⋯ 메뉴 안에 있다
  await expect(page.locator('#noteFolderDelete')).toBeHidden();
  const more = page.getByRole('button', { name: '재즈 화성 메뉴', exact: true });
  await more.click();
  await expect(page.locator('#noteFolderMenu button')).toHaveText(['이름 바꾸기', '색', '삭제']);
  await expect(page.locator('#noteFolderRename')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteFolderMenu')).toBeHidden();
  await expect(more).toBeFocused();
  await more.click();
  await page.locator('#noteFolderRename').click();
  await expect(page.locator('#noteFolderDialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteFolderDialog')).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  page.once('dialog', (d) => d.accept());
  await page.locator('#noteFolderDelete').click();
  await expect(page.locator(`#noteFolders [data-folder-pick="${FID(1)}"]`)).toHaveCount(0);
  await page.locator('#noteFolders [data-folder-pick="none"]').click();
  await expect(cards(page)).toHaveCount(3);
});

test('Escape cancels a notebook drag and consumes the delayed release click', async ({ page }) => {
  const calls = [];
  expect(await open(page, { calls })).toBe(true);
  await expect(cards(page)).toHaveCount(5);
  const sidebar = page.locator('#noteFolders');
  const rows = sidebar.locator('[data-note-folder-row]');
  const source = sidebar.locator(`[data-folder-pick="${FID(1)}"]`);
  const handle = await source.boundingBox();
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 4;
  const urlBefore = page.url();
  await expect(source).toHaveAttribute('aria-pressed', 'false');
  await page.clock.install();

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y);
  await expect(rows.first()).toHaveAttribute('data-dragging', 'true');
  await page.keyboard.press('Escape');
  await expect(sidebar.locator('[data-dragging]')).toHaveCount(0);
  await expect(rows.first()).toHaveAttribute('data-note-folder-row', FID(1));
  // Let the Escape handler's timers run while the mouse button is still held.
  await page.clock.runFor(16);
  await page.mouse.move(x, y);
  await page.mouse.up();

  await expect(source).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(urlBefore);
  await expect(cards(page)).toHaveCount(5);
  expect(calls.filter((c) => c[1] === '/api/v1/note-folders/order')).toHaveLength(0);

  await source.click();
  await expect(source).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(new RegExp(`folder=${FID(1)}`));
});

const PDF = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%nt2a\n') });

test('NT2A-U1 ★ 업로드: 노트 생성 → 파일 2개 multipart → 그리드 맨 앞 · /me 다시 받음', async ({ page }) => {
  const calls = [];
  let meCalls = 0;
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/v1/me') meCalls += 1; });
  test.skip(!(await open(page, { calls })), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(5);
  await page.locator(`#noteFolders [data-folder-pick="${FID(2)}"]`).click();
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await expect(page.locator('#noteUploadDialog')).toBeVisible();
  await page.setInputFiles('#noteUploadInput', [PDF('ii-V-I 발췌.pdf'), PDF('보이싱.pdf')]);
  await expect(page.locator('#noteUploadDocTitle')).toHaveValue('ii-V-I 발췌');
  await expect(page.locator('#noteUploadFolder')).toHaveValue(FID(2)); // 지금 고른 노트북이 기본값
  const meBefore = meCalls;
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  const posts = calls.filter((c) => c[0] === 'POST' && c[1].startsWith('/api/v1/note-docs'));
  expect(posts[0]).toEqual(['POST', '/api/v1/note-docs', { kind: 'document', title: 'ii-V-I 발췌', folderId: FID(2) }]);
  expect(posts.slice(1).map((c) => c[2])).toEqual(['multipart', 'multipart']);
  await expect(cards(page).first()).toContainText('ii-V-I 발췌');
  await cards(page).first().locator('[data-doc-row]').click();
  await expect(cards(page).first().locator('dialog')).toContainText('파일 2');
  await expect.poll(() => meCalls).toBeGreaterThan(meBefore);
});

test('NT2A-U1 ★ 업로드 보상: 첫 파일부터 실패하면 방금 만든 빈 노트를 DELETE', async ({ page }) => {
  const calls = [];
  test.skip(!(await open(page, { calls, opts: { failUpload: true } })), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(5);
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', [PDF('실패.pdf')]);
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteUploadError')).toHaveText('지금 파일을 저장할 수 없습니다. 잠시 뒤 다시 시도하세요.');
  const created = calls.find((c) => c[0] === 'POST' && c[1] === '/api/v1/note-docs');
  expect(created).toBeTruthy();
  await expect.poll(() => calls.some((c) => c[0] === 'DELETE' && c[1].startsWith('/api/v1/note-docs/'))).toBe(true);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#noteUploadCancel').click();
  await expect(cards(page)).toHaveCount(5); // 빈 노트가 그리드에 남지 않는다
});

test('NT2A-T1 ★ 무료: 필·노트북 버튼 · PRO, 누르면 안내(요청 0건) · 노트북은 전체·기본만', async ({ page }) => {
  const calls = [];
  const db = { folders: [], docs: [], notes: [aiNote('00000000-0000-4000-8000-000000000201', 'AI 노트 하나', null, '2026-11-02T00:00:00Z')] };
  const FREE_ME = { limits: { ...DEFAULT_ME.limits, noteFolders: 0, noteDocs: 30, noteFiles: false, fileBytes: 20971520 }, usage: { songs: 0, categories: 0, takeBytes: 0, takeSongs: 0, fileBytes: 0 } };
  test.skip(!(await open(page, { me: FREE_ME, db, calls })), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(1);
  await expect(page.locator('#noteUploadItem')).not.toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#noteFolderAddBtn')).toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#noteFolders [data-folder-pick]')).toHaveCount(2);
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.locator('#noteUploadInput').setInputFiles({ name: 'guide.pdf', mimeType: 'application/pdf', buffer: Buffer.from('PDF') });
  await expect(page.locator('#noteProDialog')).toContainText('PDF·이미지 자료 노트는 PRO부터');
  await expect(page.locator('#noteUploadDialog')).toBeVisible();
  await page.locator('#noteProDialog button').click();
  await page.locator('#noteUploadCancel').click();
  await page.locator('#noteFolderAddBtn').click();
  await expect(page.locator('#noteProDialog')).toContainText('노트북 나누기는 PRO부터');
  expect(calls.filter((c) => c[0] !== 'GET')).toEqual([]);
});

test('NT2A-T1 ★ 관리자(한도 null): · PRO·한도 문구 없음, 사용량 숫자만', async ({ page }) => {
  const OWNER_ME = {
    role: 'owner', tier: 'pro', limits: { ...PRO_LIMITS, noteFolders: null, noteDocs: null, fileBytes: null },
    usage: { songs: 0, categories: 0, takeBytes: 0, takeSongs: 0, fileBytes: 734003200 },
  };
  test.skip(!(await open(page, { me: OWNER_ME })), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(5);
  await expect(page.locator('#noteUploadItem')).not.toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#noteFolderAddBtn')).not.toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#noteQuota')).toContainText('파일 저장 700MB');
  await expect(page.locator('#noteQuota')).not.toContainText('/');
  await expect(page.locator('#noteQuota [role="img"]')).toHaveCount(0);
  await expect(page.locator('#noteFolders')).not.toContainText(' / ');
});

test('NT2A-R1 ★ 계정 A→B: 붙잡힌 A 목록 응답은 버리고 B 목록만, 열린 업로드 대화상자는 닫힘', async ({ page }) => {
  const bId = '00000000-0000-4000-8000-000000000002';
  let account = 'A';
  let releaseA = null;
  const db = fixture();
  const B_DOCS = [doc(9, null, { title: 'B 자료' })];
  const aHeld = new Promise((resolve) => { releaseA = resolve; });
  let heldOnce = false;
  const opts = {
    holdDocs: async () => {
      if (account === 'A' && !heldOnce) {
        heldOnce = true;
        await aHeld;
      }
    },
    docsFor: () => (account === 'B' ? B_DOCS : db.docs),
  };
  const meRoute = [(url) => url.pathname === '/api/v1/me', (route) => json(route, { ...DEFAULT_ME, ...PRO_ME, id: account === 'B' ? bId : DEFAULT_ME.id })];
  const bNotes = [(url) => url.pathname === '/api/v1/notes', (route) => json(route, { notes: account === 'B' ? [] : db.notes })];
  test.skip(!(await open(page, { db, opts, extraRoutes: [meRoute, bNotes] })), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(2); // A의 AI 노트만(자료 목록 응답은 붙잡혀 있다)
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await expect(page.locator('#noteUploadDialog')).toBeVisible();

  // 이제 A의 늦은 응답(자료 3개)을 푼다 → 응답이 브라우저에 도착한 뒤에도 화면에 반영되지 않는다
  const aFinished = new Promise((resolve) => {
    const done = (r) => {
      if (new URL(r.url()).pathname === '/api/v1/note-docs' && (r.headers().authorization || '').includes('fake-jwt-token')) resolve();
    };
    page.on('requestfinished', done);
    page.on('requestfailed', done);
  });

  account = 'B';
  await page.evaluate((id) => {
    const session = { access_token: 'b-token', user: { id } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    window.__supabaseAuthListener('SIGNED_IN', session);
  }, bId);
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('B 자료');

  releaseA();
  await aFinished;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // 응답 처리 뒤 렌더 두 번
  await expect(cards(page)).toHaveCount(1);
  await expect(page.locator('#notesList')).not.toContainText('자료 1');
});

test('NT2A-R2 ★ 느린 첫 목록 조회 중 끝난 업로드를 옛 스냅샷이 덮어쓰지 않는다', async ({ page }) => {
  const db = fixture();
  let release = null;
  const held = new Promise((resolve) => { release = resolve; });
  let heldOnce = false;
  let stale = null;
  let staleRequest;
  const opts = {
    holdDocs: async (request) => {
      if (!heldOnce) {
        staleRequest = request;
        heldOnce = true;
        stale = db.docs.slice(); // 업로드 전 옛 스냅샷
        await held;
      }
    },
    docsFor: (request) => request === staleRequest ? stale : db.docs,
  };
  test.skip(!(await open(page, { db, opts })), 'legacy 모드: React 화면 아님');
  await expect(cards(page)).toHaveCount(2); // 자료 목록은 붙잡혀 있다
  await page.locator('#noteUploadBtn').click();
  await page.locator('#noteUploadItem').click();
  await page.setInputFiles('#noteUploadInput', [PDF('늦은 경합.pdf')]);
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await expect(cards(page).first()).toContainText('늦은 경합');
  release();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(cards(page).first()).toContainText('늦은 경합');
  await expect(cards(page)).toHaveCount(6); // 자료 3 + 방금 올린 1 + AI 노트 2
});

for (const [scenario, ambiguous, oldWebView] of [
  ['confirmed rejection cleans up only that object', false, false],
  ['ambiguous registration preserves the object', true, false],
  ['deflated marker validation without Compression Streams', false, true],
]) {
  test(`NF1-V3 Drive preflight and ${scenario}`, async ({ page }) => {
    const db = fixture();
    const calls = [];
    const googleCalls = [];
    const ref = 'nf1-drive-file';
    // HWPX with a raw-deflated mimetype and a stored Contents/content.hpf.
    const zip = Buffer.from('UEsDBBQAAAAIAAAAIQCC8EFHFQAAABMAAAAIAAAAbWltZXR5cGVLLCjIyUxOLMnMz9PPKC/QrsosAABQSwMEFAAAAAAAAAAhAJ7g9LwKAAAACgAAABQAAABDb250ZW50cy9jb250ZW50LmhwZjxjb250ZW50Lz5QSwECFAMUAAAACAAAACEAgvBBRxUAAAATAAAACAAAAAAAAAAAAAAAgAEAAAAAbWltZXR5cGVQSwECFAMUAAAAAAAAACEAnuD0vAoAAAAKAAAAFAAAAAAAAAAAAAAAgAE7AAAAQ29udGVudHMvY29udGVudC5ocGZQSwUGAAAAAAIAAgB4AAAAdwAAAAAA', 'base64');
    const good = oldWebView
      ? { name: 'good.hwpx', mimeType: 'application/hwp+zip', buffer: zip }
      : { name: 'good.csv', mimeType: 'text/csv', buffer: Buffer.from('valid UTF-8') };
    const bad = [{ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from([0x41, 0x00]) }];
    if (oldWebView) {
      await page.addInitScript(() => { window.DecompressionStream = undefined; });
      const central = zip.readUInt32LE(zip.length - 6);
      for (const [name, localOffset, centralOffset] of [
        ['overflow.hwpx', 22, 24], ['truncated.hwpx', 18, 20], ['bad-crc.hwpx', 14, 16],
      ]) {
        const buffer = Buffer.from(zip);
        buffer.writeUInt32LE(zip.readUInt32LE(localOffset) - 1, localOffset);
        buffer.writeUInt32LE(zip.readUInt32LE(central + centralOffset) - 1, central + centralOffset);
        bad.push({ name, mimeType: good.mimeType, buffer });
      }
    }
    await page.addInitScript(() => {
      const google = { accounts: { oauth2: { initTokenClient: ({ callback }) => ({
        requestAccessToken: () => queueMicrotask(() => callback({ access_token: 'nf1-oauth', expires_in: 3600 })),
      }) } } };
      Object.defineProperty(window, 'google', { get: () => google, set() {} });
    });
    await page.route('https://accounts.google.com/gsi/client', (route) => route.abort());
    await page.route('**/config.js', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: "window.ULEVELP_CONFIG={supabaseUrl:'https://vefrfhafmiiivpgjhqiu.supabase.co',supabaseAnonKey:'local',googleClientId:'local-drive'};",
    }));
    await page.route((url) => url.origin === 'https://www.googleapis.com', async (route) => {
      const req = route.request();
      googleCalls.push([req.method(), new URL(req.url()).pathname]);
      expect(req.headers().authorization).toBe('Bearer nf1-oauth');
      if (req.method() === 'GET') return json(route, { files: [{ id: 'folder-id' }] });
      if (req.method() === 'DELETE') return route.fulfill({ status: 204 });
      expect(req.postData()).toContain('Content-Type: ' + good.mimeType);
      expect(req.postData()).toContain(good.name);
      return json(route, { id: ref });
    });
    const registrations = [];
    const routeRegistration = [(url) => /^\/api\/v1\/note-docs\/[^/]+\/files$/.test(url.pathname), (route) => {
      registrations.push(route.request().postDataJSON());
      return ambiguous ? route.abort('failed') : json(route, { code: 'NOTE_FILE_COUNT_EXCEEDED' }, 403);
    }];
    await open(page, { me: { ...PRO_ME, storageProvider: 'drive', limits: { ...PRO_LIMITS, drive: true } },
      db, calls, extraRoutes: [routeRegistration] });
    await page.locator('#noteUploadBtn').click();
    await page.locator('#noteUploadItem').click();
    await page.setInputFiles('#noteUploadInput', [...bad, { ...good, mimeType: 'application/octet-stream' }]);
    await page.locator('#noteUploadSubmit').click();
    await expect(page.locator('#noteUploadError')).toBeVisible();
    for (const { name } of bad) {
      await expect(page.locator('#noteUploadFiles li', { hasText: name })).toContainText('파일 내용이 확장자와 맞는지 확인하세요.');
    }
    expect(registrations).toEqual([{ storage: 'drive', storageKey: ref, fileName: good.name, mime: good.mimeType, sizeBytes: good.buffer.length }]);
    expect(googleCalls.filter(([method]) => method === 'POST')).toEqual([['POST', '/upload/drive/v3/files']]);
    if (ambiguous) {
      await expect(page.locator('#noteUploadError')).toContainText('등록 결과를 확인하지 못했습니다');
      await expect(page.locator('#noteUploadSubmit')).toBeDisabled();
      expect(googleCalls.some(([method]) => method === 'DELETE')).toBe(false);
      expect(calls.some(([method]) => method === 'DELETE')).toBe(false);
    } else {
      await expect.poll(() => googleCalls.filter(([method]) => method === 'DELETE')).toEqual([['DELETE', '/drive/v3/files/' + ref]]);
    }
  });
}

test('UX13A V2 one failed read leaves successful notes visible and retries an unresolved folder', async ({ page }) => {
  const db = fixture();
  let failFolders = true;
  const routes = [[url => url.pathname === '/api/v1/note-folders', route => {
    if (failFolders) return json(route, { code: 'SERVICE_UNAVAILABLE' }, 503);
    return json(route, { folders: db.folders });
  }]];
  await open(page, { db, extraRoutes: routes, path: '/notes.html?folder=' + FID(1) });
  await expect(page.locator('#notesList [role="alert"]')).toBeVisible();
  await expect(cards(page)).toHaveCount(3);
  await expect(page).toHaveURL(new RegExp('folder=' + FID(1)));
  failFolders = false;
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.locator('#notesList [role="alert"]')).toHaveCount(0);
  await expect(page.locator('#notesList')).toHaveAttribute('aria-label', '재즈 화성');
  await expect(cards(page)).toHaveCount(3);
});

test('노트북 모바일 칩은 터치로 순서를 저장하고 전체와 기본 노트북을 양 끝에 둔다', async ({ page }) => {
  const calls = [];
  await open(page, { calls, width: 768 });
  const chips = page.locator('#noteFolderChips');
  const handle = chips.locator(`[data-folder-chip="${FID(1)}"]`);
  await expect(chips.locator('[data-note-folder-grip]')).toHaveCount(0);
  const grip = await handle.boundingBox();
  const target = await chips.locator(`[data-note-folder-row="${FID(2)}"]`).boundingBox();
  const client = await page.context().newCDPSession(page);
  const y = grip.y + grip.height / 2;
  // 바로 미는 터치는 가로 스크롤이라 순서를 바꾸지 않는다
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: grip.x + grip.width / 2, y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: target.x + target.width * 0.75, y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(chips.locator('[data-dragging]')).toHaveCount(0);
  expect(calls.filter((call) => call[1] === '/api/v1/note-folders/order')).toHaveLength(0);
  await chips.evaluate((el) => { el.scrollLeft = 0; });
  const start = await handle.boundingBox();
  const to = await chips.locator(`[data-note-folder-row="${FID(2)}"]`).boundingBox();
  // 길게 누른 뒤 끌면 순서를 바꾼다
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x + start.width / 2, y }] });
  // 0.4초 길게 누르면 끌기 상태가 된다
  await expect(chips.locator(`[data-note-folder-row="${FID(1)}"]`)).toHaveAttribute('data-dragging', 'true');
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to.x + to.width * 0.75, y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => calls.find((call) => call[1] === '/api/v1/note-folders/order')?.[2].ids)
    .toEqual([FID(2), FID(1), FID(3)]);
  await expect(chips.locator('[data-folder-chip]').first()).toHaveAttribute('data-folder-chip', 'all');
  await expect(chips.locator('[data-folder-chip]').last()).toHaveAttribute('data-folder-chip', 'none');
  await expect(chips.locator('[data-note-folder-row]').first()).toHaveAttribute('data-note-folder-row', FID(2));
  await expect(handle).toHaveAttribute('aria-keyshortcuts', 'Alt+ArrowLeft Alt+ArrowRight');
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  expect(calls.filter((call) => call[1] === '/api/v1/note-folders/order')).toHaveLength(1);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect.poll(() => calls.filter((call) => call[1] === '/api/v1/note-folders/order')).toHaveLength(2);
  await expect(chips.locator('[data-note-folder-row]').first()).toHaveAttribute('data-note-folder-row', FID(1));
  await expect(handle).toBeFocused();

  await page.route('**/api/v1/note-folders/order', (route) => route.fulfill({ status: 500, json: {} }));
  await handle.focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(page.locator('#noteWsMsg')).toBeVisible();
  await expect(chips.locator('[data-note-folder-row]').first()).toHaveAttribute('data-note-folder-row', FID(1));
});

test('DP4 FILE·이미지 구분, 이름 변경·삭제와 초점', async ({ page }) => {
  const db = fixture(), calls = [];
  db.docs[0].firstFile = null;
  db.docs[1].firstFile.mime = 'image/png';
  await open(page, { db, calls, width: 390 });
  await expect(cards(page).filter({hasText:'FILE'})).toHaveCount(1);
  await page.click('[data-kind=image]');
  await expect(cards(page)).toHaveCount(1);
  await page.click('[data-doc-row]');
  await expect(page.getByText('연습 모드', {exact:true})).toBeVisible();
  await page.click('[data-card-menu]');
  await page.click('[data-card-action=rename]');
  await page.fill('dialog input', '새 자료명');
  await page.click('dialog button[type=submit]');
  await expect(cards(page)).toContainText('새 자료명');
  await page.click('[data-doc-row]');
  await page.click('[data-card-menu]');
  page.once('dialog', dialog => dialog.accept());
  await page.click('[data-card-action=delete]');
  await expect(cards(page)).toHaveCount(0);
  await expect(page.locator('#notesList')).toBeFocused();
  expect(calls.filter(([m]) => m === 'DELETE').map(c => c[1])).toEqual(['/api/v1/note-docs/' + DID(2)]);
});

test('DP4 PDF → 연습 모드 첫 파일 전달과 PLAYER SCORES 이동', async ({ page }) => {
  const db = fixture(), sent = [];
  const { fixture: viewerFixture, viewerMock } = require('./support/note-viewer');
  const d = viewerFixture();
  d.firstFile = d.files[0];
  db.docs = [d];
  const extraRoutes = [...viewerMock(d).routes, [u => u.pathname === '/api/v1/scores/from-note-file', route => {
    sent.push(route.request().postDataJSON());
    return json(route, { score: { id: DID(9) } });
  }]];
  await open(page, { db, extraRoutes });
  await page.click('[data-doc-row="'+d.id+'"]');
  const canvas = page.locator('dialog canvas');
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate(c => [...c.getContext('2d').getImageData(50,50,1,1).data])).toEqual([255,0,0,255]);
  await page.getByText('연습 모드', {exact:true}).click();
  await expect(page).toHaveURL('/practice.html?view=score&score=' + DID(9));
  expect(sent).toEqual([{ noteFileId: d.firstFile.id }]);
});

for (const [action, selector] of [['jobs','#noteAiDialog'],['upload','#noteUploadDialog'],['block','#noteBlockDialog']]) {
  test(`DP4 진행에서 ${action} → 노트북에서 한 번만 열기`, async ({page}) => {
    await open(page, {path:'/progressions.html'});
    if (action !== 'jobs') {
      await page.click('[aria-controls=progUploadMenu]');
      await expect(page.locator('#progUploadMenu a').first()).toBeFocused();
    }
    await Promise.all([
      page.waitForURL(url => url.pathname === '/notes.html'),
      page.locator('main a[href="notes.html?action='+action+'"]').click(),
    ]);
    await expect(page.locator(selector)).toBeVisible();
    await expect(page).toHaveURL('/notes.html');
    await page.reload();
    await expect(page.locator('#notesList')).toBeVisible();
    await expect(page.locator(selector)).toHaveCount(0);
  });
}

for (const switchUser of [false, true]) test(`DP4 연습 대기 중 ${switchUser ? '계정 교체' : '닫기'} 후 늦은 이동 금지`, async ({page}) => {
  const db = fixture(), d = db.docs[2];
  d.files = [{ ...d.firstFile, storage: 'supabase', fileName: 'sheet.pdf' }];
  const started = deferred(), release = deferred(), settled = deferred();
  const id = '00000000-0000-4000-8000-000000000002';
  let changed = false;
  await open(page, {
    db, opts: { docsFor: () => changed ? [doc(9, null, {title: 'B only'})] : db.docs },
    extraRoutes: [
      [u => u.pathname === '/api/v1/me', route => json(route, { ...DEFAULT_ME, ...PRO_ME, id: changed ? id : DEFAULT_ME.id })],
      [u => u.pathname === '/api/v1/scores/from-note-file', async route => {
        started.resolve();
        await release.promise;
        await json(route, {score: {id: DID(9)}});
        settled.resolve();
      }],
    ],
  });
  await page.click('[data-doc-row="'+d.id+'"]');
  await page.getByText('연습 모드', {exact:true}).click();
  await started.promise;
  if (switchUser) {
    changed = true;
    await page.evaluate(id => {
      const session = { access_token: 'b-token', user: { id } };
      window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
      window.__supabaseAuthListener('SIGNED_IN', session);
    }, id);
    await expect(page.locator('#notesList')).toContainText('B only');
    await expect(page.locator('#notesList')).not.toContainText(d.title);
  } else await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  release.resolve();
  await settled.promise;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page).toHaveURL('/notes.html');
});

for (const text of ['한글 초안  그대로', 'https://example.org/?q=a&b=1']) {
  test('DCR H02 H03 글·일반 링크를 블록 노트로 한 번만 저장 '+text, async ({page}) => {
    const db = fixture(), calls = [];
    await open(page, {db, calls, path:'/index.html'});
    const input = page.locator('#goUrl');
    await input.fill(text);
    await input.dispatchEvent('keydown', {key:'Enter',isComposing:true});
    expect(calls.filter(([m])=>m==='POST')).toHaveLength(0);
    if (text.startsWith('https')) await input.press('Enter');
    else await page.locator('#goPlay').evaluate(el => { el.click(); el.click(); });
    await expect(page).toHaveURL(new RegExp('/note.html\\?doc='+DID(8)+'$'));
    await expect(page.locator('#blockDocTitle')).toHaveValue(text);
    expect(calls.filter(([m])=>m==='POST')).toEqual([['POST','/api/v1/note-docs',{
      kind:'block',title:text,folderId:null,body:{version:1,blocks:[{type:'paragraph',text}]}
    }]]);
    await page.goto('/notes.html');
    await page.locator('[data-doc-row="'+DID(8)+'"]').click();
    await page.locator('#notesList a[href$="'+DID(8)+'"]').click();
    await expect(page.locator('#blockDocTitle')).toHaveValue(text);
  });
}

test('DCR H03 파일 우선, 동시 메모는 한 노트로 안내, 파일만 올리면 기존 문서 노트', async ({page}) => {
  const db = fixture(), calls = [];
  await open(page,{db,calls,path:'/index.html'});
  await page.fill('#goUrl','원문');
  const file = {name:'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')};
  const picker=page.locator('#go input[type=file]');
  await picker.setInputFiles(file);
  await expect(page.locator('#goPlay')).toHaveText('노트로 올리기');
  await page.click('#goPlay');
  await expect(page.locator('#noteUploadMemo')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.click('#noteUploadCancel');
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await page.getByText(/첨부 빼기/).click();
  await expect(page.locator('#goUrl')).toHaveValue('원문');
  await page.fill('#goUrl','');
  await picker.setInputFiles(file);
  await page.click('#goPlay');
  await expect(page.locator('#noteUploadFiles')).toContainText('sample.pdf');
  await page.locator('#noteUploadInput').dispatchEvent('cancel',{bubbles:true});
  await expect(page.locator('#noteUploadDialog')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.click('#noteUploadCancel');
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  expect(calls.filter(([m])=>m==='POST')).toHaveLength(0);
  await page.click('#goPlay');
  await page.click('#noteUploadSubmit');
  await expect(page).toHaveURL(new RegExp('/note.html\\?doc='+DID(8)+'$'));
  expect(calls.filter(([m])=>m==='POST').map(([,url])=>url)).toEqual(['/api/v1/note-docs','/api/v1/note-docs/'+DID(8)+'/files']);
  expect(db.docs.at(-1).fileCount).toBe(1);
});

test('DCR H03 응답 유실 시 같은 글을 다시 만들지 않는다', async ({page})=>{
  const calls=[];
  await open(page,{path:'/index.html',calls,opts:{createDoc:route=>route.abort('failed')}});
  await page.fill('#goUrl','확인 전');
  await page.click('#goPlay');
  await expect(page.locator('#goPlay')).toBeDisabled();
  await expect(page.locator('#go a[href="notes.html"]')).toBeVisible();
  await page.fill('#goUrl','확인 전 수정');
  await expect(page.locator('#goPlay')).toBeEnabled();
  await page.fill('#goUrl','확인 전');
  await expect(page.locator('#goPlay')).toBeDisabled();
  expect(calls.filter(([method])=>method==='POST')).toHaveLength(1);
});

test('HM-1 H3 503 뒤 Esc와 원복으로도 중복 저장 차단',async({page})=>{
  const calls=[];
  await open(page,{path:'/index.html',calls,opts:{createDoc:r=>r.fulfill({status:503,json:{message:'failed'}})}});
  const input=page.locator('#goUrl');
  await input.fill('원문');
  await input.press('Enter');
  await expect(page.locator('#go a[href="notes.html"]')).toBeVisible();
  await input.press('Escape');
  await input.fill('수정');
  await input.fill('원문');
  await expect(page.locator('#goPlay')).toBeDisabled();
  await input.press('Enter');
  expect(calls.filter(([m])=>m==='POST')).toHaveLength(1);
});
