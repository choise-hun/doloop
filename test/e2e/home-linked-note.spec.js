// DCR-1 H03: HOME의 글 + 파일을 block 노트 하나에 저장하고 NOTES에서 다시 연다 — 구현명세 §4.1
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');
const { PRO_ME, FREE_ME } = require('./support/note-editor');
const { pdf, png, storage } = require('./support/note-viewer');
const { imageZip } = require('../fixtures/note-image-zip');

const uuid = (group, n) => `00000000-0000-4000-8000-${group}${String(n).padStart(8, '0')}`;
const MEMO = '한글 메모  그대로 https://example.org/?q=a&b=1';
const MIMES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
  md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', hwp: 'application/x-hwp', hwpx: 'application/hwp+zip',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation', rtf: 'application/rtf',
};
const jpg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAeACgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAQG/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AngI2kAAAAAAAAAAf/9k=', 'base64');
const webp = Buffer.from('UklGRioCAABXRUJQVlA4WAoAAAAgAAAAJwAAHQAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDggPAAAADADAJ0BKigAHgA+0WasUSglpCKlaAEAGglnAM7sDwqaCAAA/uQBfqqnr8bv/4hz+XL+IK/25+FSUYAAAA==', 'base64');
const contentOf = (name) => {
  const ext = name.split('.').pop();
  return ext === 'pdf' ? pdf : ext === 'webp' ? webp : ['jpg', 'jpeg'].includes(ext) ? jpg : ['png', 'gif'].includes(ext) ? png : Buffer.from('첨부 내용 ' + ext);
};
const picked = (name) => ({ name, mimeType: MIMES[name.split('.').pop()], buffer: contentOf(name) });

/**
 * 서버 계약을 흉내 낸다: 생성·업로드 201, rev 비교, 노트가 없으면 404, 삭제하면 첨부도 사라짐.
 * on[단계](n) → 'lost'(처리 후 응답 유실) · 'drop'(처리 전 끊김) · [status, code](거절) · 함수(직접 처리)
 */
function server(on = {}) {
  const db = { docs: new Map(), files: new Map(), calls: [], count: {} };
  let ids = 0;
  const view = (doc) => {
    const files = [...db.files.values()].filter((file) => file.docId === doc.id);
    return { ...doc, files, fileCount: files.length, firstFile: files[0] ? { id: files[0].id, mime: files[0].mime } : null };
  };
  const step = async (name, route, work) => {
    const n = db.count[name] = (db.count[name] ?? 0) + 1;
    db.calls.push(name);
    const plan = await on[name]?.(n, db);
    if (Array.isArray(plan)) return route.fulfill({ status: plan[0], json: { code: plan[1], message: plan[1] } });
    if (plan === 'drop') return route.abort('failed');
    const [status, body] = work();
    if (plan === 'lost') return route.abort('failed');
    return route.fulfill({ status, json: body });
  };
  const missing = [404, { code: 'NOT_FOUND', message: 'missing' }];
  db.routes = [
    [(url) => url.pathname === '/api/v1/note-folders', (route) => route.fulfill({ json: { folders: [] } })],
    [(url) => url.pathname === '/api/v1/note-docs', (route) => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: { docs: [...db.docs.values()].map(view) } });
      return step('create', route, () => {
        const input = request.postDataJSON();
        if (input.body && input.kind !== 'block') return [400, { code: 'INVALID_INPUT', message: 'body' }];
        if (input.title.length > 300) return [400, { code: 'INVALID_INPUT', message: 'title' }]; // 서버는 UTF-16 길이를 잰다
        const doc = { id: uuid('0d0c', ++ids), kind: input.kind, title: input.title, folderId: input.folderId, rev: 1, body: input.body ?? {},
          createdAt: '2026-12-26T00:00:00Z', updatedAt: '2026-12-26T00:00:00Z' };
        db.docs.set(doc.id, doc);
        return [201, { doc: view(doc) }];
      });
    }],
    [(url) => url.pathname.startsWith('/api/v1/note-docs/'), (route) => {
      const request = route.request(), [id, sub] = new URL(request.url()).pathname.split('/').slice(4);
      const find = () => db.docs.get(id);
      if (sub === 'files') {
        const linked = /json/.test(request.headers()['content-type']) ? request.postDataJSON() : null; // Drive는 참조만 등록
        const name = linked?.fileName ?? request.postData()?.match(/filename="([^"]+)"/)?.[1];
        return step('upload', route, () => {
          if (!find()) return missing;
          const file = { id: uuid('0f1e', ++ids), docId: id, storage: linked?.storage ?? 'supabase', fileName: name, mime: MIMES[name.split('.').pop()],
            sizeBytes: contentOf(name).length, sortOrder: db.files.size, createdAt: '2026-12-26T00:00:00Z' };
          db.files.set(file.id, file);
          return [201, { file }];
        });
      }
      if (request.method() === 'GET') return step('get', route, () => find() ? [200, { doc: view(find()) }] : missing);
      if (request.method() === 'DELETE') return step('delete', route, () => {
        if (!find()) return missing;
        db.docs.delete(id);
        for (const file of [...db.files.values()]) if (file.docId === id) db.files.delete(file.id);
        return [200, { ok: true }];
      });
      return step('patch', route, () => {
        const input = request.postDataJSON(), doc = find();
        if (!doc) return missing;
        if (input.body && input.rev !== doc.rev) return [409, { code: 'NOTE_REV_CONFLICT', message: 'conflict', detail: { rev: doc.rev } }];
        Object.assign(doc, input, { rev: doc.rev + (input.body ? 1 : 0) });
        return [200, { doc: view(doc) }];
      });
    }],
    [(url) => url.pathname.startsWith('/api/v1/note-files/'), (route) => {
      const [id, operation] = new URL(route.request().url()).pathname.split('/').slice(4), file = db.files.get(id);
      if (route.request().method() === 'DELETE') db.calls.push('deleteFile');
      if (!file) return route.fulfill({ status: 404, json: missing[1] });
      if (route.request().method() === 'DELETE') {
        db.files.delete(id);
        return route.fulfill({ json: { ok: true } });
      }
      if (operation === 'url') return route.fulfill({ json: { ...file, url: storage + '/linked/' + id, expiresIn: 300 } });
      if (operation === 'download') return route.fulfill({ contentType: 'application/octet-stream', body: contentOf(file.fileName) });
      return route.fulfill({ json: { pages: [] } });
    }],
    [(url) => url.origin === storage && url.pathname.startsWith('/linked/'), (route) => {
      const file = db.files.get(new URL(route.request().url()).pathname.split('/').pop());
      return route.fulfill({ contentType: file.mime, headers: { 'Access-Control-Allow-Origin': '*' }, body: contentOf(file.fileName) });
    }],
  ];
  db.only = () => {
    expect(db.docs.size).toBe(1);
    return view([...db.docs.values()][0]);
  };
  return db;
}

async function compose(page, db, file, { me = PRO_ME, memo = MEMO, submit = true } = {}) {
  await mockApp(page, { ...STATES.user, me, routes: db.routes });
  await page.goto('/index.html');
  await page.click('[aria-controls=go]');
  await page.fill('#goUrl', memo);
  await page.locator('#go input[type=file]').setInputFiles(file);
  await page.click('#goPlay');
  if (!submit) return;
  await expect(page.locator('#noteUploadMemo')).toBeVisible();
  await expect(page.locator('#noteUploadSubmit')).toBeEnabled();
  await page.click('#noteUploadSubmit');
}
const steps = (db) => db.calls.filter((name) => name !== 'get');
const saved = (page) => expect(page).toHaveURL(/\/note\.html\?doc=/);

/** 노트 하나에 원문과 첨부 n개가 있고 본문이 그 첨부를 한 번씩 가리킨다 */
function expectComplete(db, names) {
  const doc = db.only();
  expect(doc.kind).toBe('block');
  expect(doc.files.map((file) => file.fileName)).toEqual(names);
  const [text, ...linked] = doc.body.blocks;
  expect(text).toEqual({ type: 'paragraph', text: MEMO });
  expect(linked).toEqual(doc.files.map((file) => ['image/png', 'image/jpeg', 'image/webp'].includes(file.mime)
    ? { type: 'image', fileId: file.id, alt: '' } : { type: 'file', fileId: file.id, name: file.fileName }));
  return doc;
}

for (const ext of Object.keys(MIMES)) test('H03 글+파일 저장 → NOTES 재열기 → 편집 후에도 첨부 유지 .' + ext, async ({ page }) => {
  const db = server(), name = '연습 자료.' + ext;
  await compose(page, db, picked(name));
  await saved(page);
  const doc = expectComplete(db, [name]);
  expect(steps(db)).toEqual(['create', 'upload', 'patch']);

  // NOTES 목록에서 같은 노트를 다시 연다
  await page.goto('/notes.html');
  await page.locator(`[data-doc-row="${doc.id}"]`).click();
  await page.locator(`#notesList a[href$="${doc.id}"]`).click();
  await saved(page);
  await expect(page.locator('#blockEditorContent')).toContainText('한글 메모');
  const [file] = doc.files;
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    await expect(page.locator(`[data-image-file="${file.id}"]`)).toBeVisible();
    await expect(page.locator(`[data-image-file="${file.id}"]`)).toHaveAttribute('data-state', 'ready');
  } else {
    await page.locator(`[data-file-link="${file.id}"]`).click();
    await expect(page).toHaveURL(new RegExp('file=' + file.id));
    if (ext === 'pdf') await expect(page.locator('#docPaper canvas')).toBeVisible();
    else if (['md', 'txt', 'csv'].includes(ext)) await expect(page.locator('#docStage')).toContainText('첨부 내용 ' + ext);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: name + ' 저장', exact: false }).first().click();
    expect((await download).suggestedFilename()).toBe(name);
    await page.locator('#docBackBtn').click();
    await expect(page).toHaveURL(new RegExp('/note\\.html\\?doc=' + doc.id + '$'));
  }
  // 편집기는 저장 뒤 안 쓰는 첨부를 지운다. 연결된 파일은 남아야 한다
  await page.fill('#blockDocTitle', '제목 수정');
  await expect(page.locator('#blockSaveStatus')).toHaveText('저장됨', { timeout: 8000 });
  await expect.poll(() => db.only().title).toBe('제목 수정');
  expect(db.only().files).toHaveLength(1);
  expect(db.calls).not.toContain('deleteFile');
});

test('H03 ZIP + 글: 이미지 여러 장이 순서대로 한 노트 본문에 연결된다', async ({ page }) => {
  const db = server();
  await compose(page, db, { name: 'pages.zip', mimeType: 'application/zip', buffer: imageZip([{ name: 'p1.png' }, { name: 'p2.png' }]) });
  await saved(page);
  expectComplete(db, ['p1.png', 'p2.png']);
  expect(steps(db)).toEqual(['create', 'upload', 'upload', 'patch']);
});

test('H03 생성 거절 → 같은 창에서 재시도하면 한 번만 만든다', async ({ page }) => {
  const db = server({ create: (n) => n === 1 && [403, 'NOTE_DOC_LIMIT_EXCEEDED'] });
  await compose(page, db, picked('a.pdf'));
  await expect(page.locator('#noteUploadError')).toBeVisible();
  expect(db.docs.size).toBe(0);
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['a.pdf']);
});

test('H03 생성 응답 유실: 완료로 표시하지 않고 같은 내용을 다시 만들지 않는다', async ({ page }) => {
  const db = server({ create: () => 'lost' });
  await compose(page, db, picked('a.pdf'));
  await expect(page.locator('#noteUploadError')).toContainText('NOTES에서 확인');
  await expect(page.locator('#noteUploadSubmit')).toHaveCount(0);
  await page.click('#noteUploadCancel');
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await expect(page).toHaveURL(/index\.html$/);
  await expect(page.locator('#goUrl')).toHaveValue(MEMO);
  await expect(page.locator('#goPlay')).toBeDisabled();
  await expect(page.locator('#go a[href="notes.html"]')).toBeVisible();
  expect(steps(db)).toEqual(['create']);
});

for (const [status, code] of [[403, 'TIER_UPGRADE_REQUIRED'], [403, 'FILE_QUOTA_EXCEEDED'], [400, 'INVALID_NOTE_FILE'], [413, 'NOTE_FILE_TOO_LARGE'], [502, 'STORAGE_ERROR']])
  test('H03 업로드 거절 ' + code + ': 본문만 남은 노트를 지우고 입력은 보존', async ({ page }) => {
    const db = server({ upload: (n) => n === 1 && [status, code] });
    await compose(page, db, picked('a.pdf'));
    await expect(page.locator('#noteZipResult [data-zip-state]')).toHaveCount(1);
    await expect.poll(() => db.docs.size).toBe(0);
    await expect(page).toHaveURL(/index\.html$/);
    if (code === 'INVALID_NOTE_FILE') {
      await page.click('#noteUploadCancel');
      await expect(page.locator('#goUrl')).toHaveValue(MEMO);
      await expect(page.locator('#go')).toContainText('a.pdf');
      return;
    }
    await page.click('#noteUploadSubmit');
    await saved(page);
    expectComplete(db, ['a.pdf']);
    expect(steps(db)).toEqual(['create', 'upload', 'delete', 'create', 'upload', 'patch']);
  });

test('H03 업로드 응답 유실(서버에는 저장됨): 다시 올리지 않고 연결한다', async ({ page }) => {
  const db = server({ upload: () => 'lost' });
  await compose(page, db, picked('a.pdf'));
  await saved(page);
  expectComplete(db, ['a.pdf']);
  expect(db.count.upload).toBe(1);
});

test('H03 업로드 중단(서버에 없음): 노트를 지운 뒤 재시도해 하나만 남는다', async ({ page }) => {
  const db = server({ upload: (n) => n === 1 && 'drop' });
  await compose(page, db, picked('a.pdf'));
  await expect(page.locator('#noteUploadError')).toBeVisible();
  expect(db.docs.size).toBe(0);
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['a.pdf']);
});

test('H03 업로드 유실 뒤 확인도 실패: 미완료로 두고, 다시 시도하면 확인 후 이어 간다', async ({ page }) => {
  const db = server({ upload: () => 'lost', get: (n) => n === 1 && 'drop' });
  await compose(page, db, picked('a.pdf'));
  await expect(page.locator('#noteUploadError')).toContainText('확인하지 못했습니다');
  await expect(page).toHaveURL(/index\.html$/);
  await expect(page.locator('#noteUploadSubmit')).toHaveText('다시 시도');
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['a.pdf']);
  expect(db.count).toMatchObject({ create: 1, upload: 1, patch: 1 });
});

test('H03 ZIP 두 번째 파일 유실·확인 실패·서버에 없음: 처음부터 다시 올려도 중복이 없다', async ({ page }) => {
  const db = server({ upload: (n) => n === 2 && 'drop', get: (n) => n === 1 && 'drop' });
  await compose(page, db, { name: 'pages.zip', mimeType: 'application/zip', buffer: imageZip([{ name: 'p1.png' }, { name: 'p2.png' }, { name: 'p3.png' }]) });
  await expect(page.locator('#noteUploadSubmit')).toHaveText('다시 시도');
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['p1.png', 'p2.png', 'p3.png']);
});

test('H03 ZIP 일부 거절: 올라간 것만 연결해 두고, 남은 파일은 같은 노트에 이어 붙인다', async ({ page }) => {
  const db = server({ upload: (n) => n === 2 && [502, 'STORAGE_ERROR'] });
  await compose(page, db, { name: 'pages.zip', mimeType: 'application/zip', buffer: imageZip([{ name: 'p1.png' }, { name: 'p2.png' }]) });
  await expect(page.locator('#noteZipResult [data-zip-state=waiting]')).toHaveCount(1);
  await expect(page.locator('#noteZipResult [data-zip-state=added]')).toHaveCount(1);
  expectComplete(db, ['p1.png']);
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['p1.png', 'p2.png']);
  expect(db.count.create).toBe(1);
});

for (const [name, patch] of [
  ['응답 유실(적용됨)', (n) => n === 1 && 'lost'], ['중단(미적용)', (n) => n === 1 && 'drop'], ['503', (n) => n === 1 && [503, 'DB_UNAVAILABLE']],
  ['다른 기기의 동시 수정 409', (n, db) => { if (n === 1) { const doc = [...db.docs.values()][0]; doc.rev += 1; } }],
]) test('H03 본문 연결 ' + name + ' → 다시 읽어 한 번만 연결', async ({ page }) => {
  const db = server({ patch });
  await compose(page, db, picked('a.pdf'));
  await saved(page);
  expectComplete(db, ['a.pdf']);
  expect(db.count).toMatchObject({ create: 1, upload: 1 });
});

test('H03 본문 연결이 계속 실패: 완료로 보이지 않고, 재시도는 연결만 다시 한다', async ({ page }) => {
  let broken = true;
  const db = server({ patch: () => broken && [503, 'DB_UNAVAILABLE'] });
  await compose(page, db, picked('a.pdf'));
  await expect(page.locator('#noteUploadError')).toContainText('확인하지 못했습니다');
  await expect(page).toHaveURL(/index\.html$/);
  broken = false;
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['a.pdf']);
  expect(db.count).toMatchObject({ create: 1, upload: 1 });
});

test('H03 연결 실패 상태에서 닫기: 미완성 노트를 지우고 HOME 입력을 유지, 다시 저장해도 하나', async ({ page }) => {
  let broken = true;
  const db = server({ patch: () => broken && [503, 'DB_UNAVAILABLE'] });
  await compose(page, db, picked('a.pdf'));
  await expect(page.locator('#noteUploadError')).toBeVisible();
  await page.click('#noteUploadCancel');
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  expect(db.docs.size).toBe(0);
  await expect(page.locator('#goUrl')).toHaveValue(MEMO);
  broken = false;
  await page.click('#goPlay');
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['a.pdf']);
});

test('H03 닫을 때 삭제까지 실패하면 저장 여부 확인을 안내하고 같은 입력을 막는다', async ({ page }) => {
  const db = server({ patch: () => [503, 'DB_UNAVAILABLE'], delete: () => 'drop' });
  await compose(page, db, picked('a.pdf'));
  await expect(page.locator('#noteUploadError')).toBeVisible();
  await page.click('#noteUploadCancel');
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await expect(page.locator('#goPlay')).toBeDisabled();
  await expect(page.locator('#go a[href="notes.html"]')).toBeVisible();
  expect(db.docs.size).toBe(1);
});

test('H03 업로드 중 취소: 진행 중이던 파일을 확인한 뒤 완성하거나 지운다', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const db = server({ upload: async (n) => { if (n === 1) await gate; } });
  await compose(page, db, { name: 'pages.zip', mimeType: 'application/zip', buffer: imageZip([{ name: 'p1.png' }, { name: 'p2.png' }]) });
  await expect.poll(() => db.count.upload).toBe(1);
  await page.click('#noteUploadCancel');
  release();
  await expect(page.locator('#noteZipResult [data-zip-state=waiting]')).toHaveCount(1);
  expectComplete(db, ['p1.png']); // 확인된 것만 남고 두 번째는 보내지 않는다
  expect(db.count.upload).toBe(1);
  await page.click('#noteUploadCancel');
  await saved(page);
});

test('H03 저장 전 닫기: 요청 0건, 글과 첨부 유지', async ({ page }) => {
  const db = server();
  await compose(page, db, picked('a.pdf'), { submit: false });
  page.once('dialog', (dialog) => dialog.accept());
  await page.click('#noteUploadCancel');
  await expect(page.locator('#goUrl')).toHaveValue(MEMO);
  await expect(page.locator('#go')).toContainText('a.pdf');
  expect(steps(db)).toEqual([]);
});

test('H03 무료 계정: 글+파일은 이유를 알리고 요청하지 않으며, 첨부를 빼면 글만 저장된다', async ({ page }) => {
  const db = server();
  await compose(page, db, picked('a.pdf'), { me: FREE_ME, submit: false });
  await expect(page.locator('#goMsg')).toContainText('PRO부터');
  expect(steps(db)).toEqual([]);
  await page.getByText(/첨부 빼기/).click();
  await page.click('#goPlay');
  await saved(page);
  expect(steps(db)).toEqual(['create']);
});

test('H03 G03 업로드 중 계정 전환: A의 창과 입력이 사라지고 늦은 응답이 B를 옮기지 않는다', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const db = server({ upload: () => gate });
  await compose(page, db, picked('a.pdf'));
  await expect.poll(() => db.count.upload).toBe(1);
  await page.evaluate(() => {
    const session = { access_token: 'test-b', user: { id: '00000000-0000-4000-8000-000000000099' } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    window.__supabaseAuthListener('SIGNED_IN', session);
  });
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  release();
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/index\.html$/);
  expect(steps(db)).toEqual(['create', 'upload']);
  await page.click('[aria-controls=go]');
  await expect(page.locator('#goUrl')).toHaveValue('');
});

test('H03 빠른 이중 클릭에도 생성·업로드는 한 번', async ({ page }) => {
  const db = server();
  await compose(page, db, picked('a.pdf'), { submit: false });
  await page.locator('#noteUploadSubmit').evaluate((button) => { button.click(); button.click(); });
  await saved(page);
  expect(db.count).toMatchObject({ create: 1, upload: 1, patch: 1 });
});

test('H03 연결된 적 없는 PDF는 편집 저장 뒤에도 지우지 않는다', async ({ page }) => {
  const db = server();
  const id = uuid('0d0c', 900), file = { id: uuid('0f1e', 901), docId: id, storage: 'supabase', fileName: 'loose.pdf', mime: 'application/pdf', sizeBytes: pdf.length, sortOrder: 0, createdAt: '' };
  db.docs.set(id, { id, kind: 'block', title: '노트', folderId: null, rev: 1, body: { version: 1, blocks: [{ type: 'paragraph', text: 'a' }] }, createdAt: '', updatedAt: '' });
  db.files.set(file.id, file);
  await mockApp(page, { ...STATES.user, me: PRO_ME, routes: db.routes });
  await page.goto('/note.html?doc=' + id);
  await page.fill('#blockDocTitle', '수정');
  await expect.poll(() => db.only().title, { timeout: 8000 }).toBe('수정');
  await page.waitForLoadState('networkidle');
  expect(db.files.size).toBe(1);
});

test('H03 다크 모드에서도 올리기 버튼 글자가 바탕과 구분된다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ulp:theme', 'dark'));
  await compose(page, server(), picked('a.pdf'), { submit: false });
  const button = page.locator('#noteUploadSubmit');
  await expect(button).toHaveCSS('background-color', 'rgb(236, 238, 240)');
  await expect(button).toHaveCSS('color', 'rgb(22, 23, 26)');
});

for (const [name, plan, googleCalls] of [
  ['정상', undefined, ['POST']],
  ['등록 응답 유실(저장됨): Drive에 다시 올리지 않는다', () => 'lost', ['POST']],
  ['등록 거절: Drive 파일과 노트를 지우고 재시도는 하나만', (n) => n === 1 && [502, 'STORAGE_ERROR'], ['POST', 'DELETE', 'POST']],
]) test('H03 Drive 저장 ' + name, async ({ page }) => {
  const google = [];
  await page.addInitScript(() => {
    const google = { accounts: { oauth2: { initTokenClient: ({ callback }) => ({
      requestAccessToken: () => queueMicrotask(() => callback({ access_token: 'dcr-oauth', expires_in: 3600 })),
    }) } } };
    Object.defineProperty(window, 'google', { get: () => google, set() {} });
  });
  await page.route('https://accounts.google.com/gsi/client', (route) => route.abort());
  await page.route('**/config.js', (route) => route.fulfill({ contentType: 'application/javascript',
    body: `window.ULEVELP_CONFIG={supabaseUrl:'${storage}',supabaseAnonKey:'local',googleClientId:'local-drive'};` }));
  await page.route((url) => url.origin === 'https://www.googleapis.com', (route) => {
    const method = route.request().method();
    if (method === 'GET') return route.fulfill({ json: { files: [{ id: 'folder-id' }] } });
    google.push(method);
    return method === 'DELETE' ? route.fulfill({ status: 204 }) : route.fulfill({ json: { id: 'drive-' + google.length } });
  });
  const db = server({ upload: plan });
  await compose(page, db, picked('a.pdf'), { me: { ...PRO_ME, storageProvider: 'drive', limits: { ...PRO_ME.limits, drive: true } } });
  if (googleCalls.length > 1) {
    await expect(page.locator('#noteUploadError')).toBeVisible();
    await expect.poll(() => db.docs.size).toBe(0);
    await page.click('#noteUploadSubmit');
  }
  await saved(page);
  const doc = expectComplete(db, ['a.pdf']);
  expect(doc.files[0].storage).toBe('drive');
  expect(google).toEqual(googleCalls);
});

test('H03 ZIP 일부 거절 + 본문 연결 실패 → 재시도가 남은 파일까지 올린 뒤 연결한다', async ({ page }) => {
  let broken = true;
  const db = server({ upload: (n) => n === 2 && [502, 'STORAGE_ERROR'], patch: () => broken && [503, 'DB_UNAVAILABLE'] });
  await compose(page, db, { name: 'pages.zip', mimeType: 'application/zip', buffer: imageZip([{ name: 'p1.png' }, { name: 'p2.png' }]) });
  await expect(page.locator('#noteUploadSubmit')).toHaveText('다시 시도');
  await expect(page.locator('#noteZipResult [data-zip-state=waiting]')).toHaveCount(1);
  broken = false;
  await page.click('#noteUploadSubmit');
  await saved(page);
  expectComplete(db, ['p1.png', 'p2.png']);
  expect(db.count).toMatchObject({ create: 1, upload: 3 });
});

for (const [name, file] of [['글만', null], ['글+파일', 'a.pdf']])
  test('H03 ' + name + ': 300자 경계의 이모지를 쪼개지 않고 서버 길이 안에서 제목을 자른다', async ({ page }) => {
    const db = server(), memo = '가'.repeat(299) + '😀 끝';
    if (file) await compose(page, db, picked(file), { memo });
    else {
      await mockApp(page, { ...STATES.user, me: PRO_ME, routes: db.routes });
      await page.goto('/index.html');
      await page.click('[aria-controls=go]');
      await page.fill('#goUrl', memo);
      await page.click('#goPlay');
    }
    await saved(page);
    expect(db.only().title).toBe('가'.repeat(299));
    expect(db.only().body.blocks[0]).toEqual({ type: 'paragraph', text: memo });
  });
