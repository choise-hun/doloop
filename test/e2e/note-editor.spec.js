// NT-3 블록 노트 에디터(가짜 API): 생성·왕복·★E3 rev 충돌/유실 복구·★E4 계정/업로드 경합·첨부 정리·음악 블록/이탈·XSS/CSP
// 명세: 개발산출물/명세/NT-3_구현명세.md §5·§6·§8.1 (E1~E7)
'use strict';
const { test, expect } = require('@playwright/test');
const { DEFAULT_ME } = require('./support/mock-app');
const {
  FREE_ME, TAB_SONG_ID, blockDoc, docId, fileId, fullBody, imageFile, mockEditor, path, png,
} = require('./support/note-editor');

const paragraphBody = (text) => ({ version: 1, blocks: [{ type: 'paragraph', text }] });
const textboxes = (page) => page.locator('#blockEditorContent [role="textbox"]');
const patches = (db) => db.calls.filter(([method, p]) => method === 'PATCH' && p === '/api/v1/note-docs/' + docId);
const reads = (db) => db.calls.filter(([method, p]) => method === 'GET' && p === '/api/v1/note-docs/' + docId);
const deletes = (db) => db.calls.filter(([method, p]) => method === 'DELETE' && p.startsWith('/api/v1/note-files/'));
const status = (page) => page.locator('#blockSaveStatus');
const openFormat = (page) => page.getByRole('button', { name: '서식', exact: true }).click();
const openMusic = (page) => page.getByRole('button', { name: '음악', exact: true }).click();
async function undoWithMenu(page) {
  await openFormat(page);
  await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  await page.keyboard.press('Escape');
}
const leaveMessage = '저장하지 않은 변경 사항이 있습니다. 저장하지 않고 이동할까요?';

async function typeAtEnd(page, index, text) {
  const box = textboxes(page).nth(index);
  await box.click();
  // Mac은 Control+End로 커서가 움직이지 않는다. 연달아 누르면 더블클릭으로 단어가 선택돼 다음 글자가 덮어쓴다
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await page.keyboard.type(text);
}

function gate() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

function waitSettled(page, match) {
  return Promise.race([
    page.waitForResponse((response) => match(response.request())),
    page.waitForEvent('requestfailed', (request) => match(request)),
  ]);
}

function nextFrames(page) {
  return page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test('UX1-3b title autosave waits 2500ms and coalesces edits during a PATCH', async ({ page }) => {
  const db = { doc: blockDoc({ rev: 3, body: paragraphBody('starting') }) };
  const hold = gate();
  await mockEditor(page, db, {
    patch: async (route, payload) => {
      if (payload.rev === 3) await hold.promise;
      db.doc = { ...db.doc, ...payload, rev: payload.rev + 1 };
      return route.fulfill({ json: { doc: db.doc } });
    },
  });
  const now = new Date('2026-12-08T00:00:00Z');
  await page.clock.install({ time: now });
  await page.goto(path);
  const title = page.locator('#blockDocTitle');
  await expect(title).toHaveValue(db.doc.title);
  await page.clock.pauseAt(new Date(+now + 60_000));
  expect(patches(db)).toHaveLength(0);
  await title.fill(' First title ');
  await page.clock.runFor(2499);
  expect(patches(db)).toHaveLength(0);
  await page.clock.runFor(1);
  await expect.poll(() => patches(db).length).toBe(1);
  expect(patches(db)[0][2]).toEqual({ title: 'First title', body: paragraphBody('starting'), rev: 3 });
  await title.fill(' Latest title ');
  await textboxes(page).first().fill('Newest text');
  await page.clock.runFor(4000);
  expect(patches(db)).toHaveLength(1);
  hold.release();
  await expect(page.locator('#blockSaveBtn')).toBeEnabled();
  await expect(title).toHaveValue(' Latest title ');
  await expect(textboxes(page).first()).toHaveText('Newest text');
  await page.clock.runFor(1);
  await expect.poll(() => patches(db).length).toBe(2);
  expect(patches(db)[1][2]).toEqual({ title: 'Latest title', body: paragraphBody('Newest text'), rev: 4 });
  await expect(status(page)).toHaveText('저장됨');
});

test('UX1-3b composing and restoring the normalized title are silent until the next settled edit', async ({ page }) => {
  const db = { doc: blockDoc({ title: 'original' }) };
  await mockEditor(page, db);
  const now = new Date('2026-12-08T00:00:00Z');
  await page.clock.install({ time: now });
  await page.goto(path);
  const title = page.locator('#blockDocTitle');
  await expect(title).toHaveValue('original');
  await page.clock.pauseAt(new Date(+now + 60_000));
  await title.fill('temporary');
  await title.fill(' original ');
  await page.clock.runFor(2600);
  expect(patches(db)).toHaveLength(0);
  await title.evaluate((element) => element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
  await title.fill('한글 입력');
  await page.clock.runFor(3000);
  expect(patches(db)).toHaveLength(0);
  await title.evaluate((element) => element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await page.clock.runFor(2499);
  expect(patches(db)).toHaveLength(0);
  await page.locator('#blockSaveBtn').click();
  await page.clock.runFor(1);
  await expect(status(page)).toHaveText('저장됨');
  expect(patches(db).map(([, , patch]) => patch.title)).toEqual(['한글 입력']);
});

test('PR121 autosave resumes when a local field returns to its stored value', async ({ page }) => {
  const timestamp = { type: 'timestamp', source: 'youtube', target: 'jNQXAC9IVRw', sec: 42 };
  const db = { doc: blockDoc({ body: { version: 1, blocks: [
    { type: 'paragraph', text: 'before' }, timestamp,
  ] } }) };
  await mockEditor(page, db);
  const now = new Date('2026-12-08T00:00:00Z');
  await page.clock.install({ time: now });
  await page.goto(path);
  const time = page.locator('[data-block-type="timestamp"] [data-field="time"]');
  await expect(time).toHaveValue('0:42');
  await page.clock.pauseAt(new Date(+now + 60_000));
  await time.fill('invalid');
  await textboxes(page).first().fill('pending text');
  await page.clock.runFor(2500);
  await expect(page.locator('#blockSaveError')).toHaveAttribute('data-error', 'invalid');
  expect(patches(db)).toHaveLength(0);

  await time.fill('0:42');
  await page.clock.runFor(2500);
  await expect(status(page)).toHaveAttribute('data-state', 'saved');
  expect(patches(db).map(([, , payload]) => payload.body.blocks)).toEqual([
    [{ type: 'paragraph', text: 'pending text' }, timestamp],
  ]);
});

for (const [format, token, decoration] of [['bold', '**', 'bold'], ['highlight', '==', 'highlight']]) {
  test(`PR121 ${format} formats each selected line and preserves empty lines on reopening`, async ({ page }) => {
    const db = { doc: blockDoc({ body: paragraphBody('first line\n\nsecond line') }) };
    await mockEditor(page, db);
    await page.goto(path);
    const field = textboxes(page).first();
    await field.click();
    await field.press('ControlOrMeta+a');
    await openFormat(page);
    await page.locator(`[data-insert="${format}"]`).click();
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveAttribute('data-state', 'saved');
    expect(db.doc.body.blocks).toEqual([{
      type: 'paragraph', text: `${token}first line${token}\n\n${token}second line${token}`, format: 'markdown',
    }]);

    await page.reload();
    await expect(field.locator(`p span[class*="${decoration}"]`)).toHaveText(['first line', 'second line']);
    await expect(field.locator('p')).toHaveCount(3);
    await expect(field.locator('p').nth(1)).toHaveText('');
  });
}

test('PR121 autosave preserves an uploaded photo until it can be placed', async ({ page }) => {
  const db = { doc: blockDoc({ body: paragraphBody('photo note') }) };
  await mockEditor(page, db);
  const now = new Date('2026-12-08T00:00:00Z');
  await page.clock.install({ time: now });
  await page.goto(path);
  const title = page.locator('#blockDocTitle');
  await expect(title).toHaveValue(db.doc.title);
  await page.clock.pauseAt(new Date(+now + 60_000));
  await title.fill('Title while picking');
  const picker = page.locator('#blockImagePicker');
  await page.locator('#blockInsertTools [data-insert="image"]').click();
  await page.locator('#blockImageUpload').click();
  const uploadInput = page.locator('#noteUploadInput');
  await uploadInput.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await uploadInput.dispatchEvent('cancel', { bubbles: true });
  await expect(picker).toBeVisible();
  await expect(page.locator('#noteUploadSubmit')).toBeEnabled();
  await page.locator('#noteUploadSubmit').click();
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  const place = page.locator('#blockImagePlace');
  await expect(place).toBeEnabled();

  await page.clock.runFor(2500);
  await expect(status(page)).toHaveAttribute('data-state', 'saved');
  expect(patches(db)).toHaveLength(1);
  await place.click();
  await expect(page.locator('[data-block-type="image"] canvas')).toBeVisible();
  await page.locator('#blockSaveBtn').click();
  await expect(status(page)).toHaveAttribute('data-state', 'saved');
  expect(db.doc.body.blocks).toContainEqual({ type: 'image', fileId: fileId(5), alt: '' });
  expect(deletes(db)).toEqual([]);
});

for (const [code, error] of [[401, 'unauthorized'], [403, 'denied'], [404, 'docDeleted']]) {
  test(`UX1-3b save ${code} keeps the draft and stops later edits from writing`, async ({ page }) => {
    const db = { doc: blockDoc() };
    await mockEditor(page, db, { patch: (route) => route.fulfill({ status: code, json: { code: error } }) });
    const now = new Date('2026-12-08T00:00:00Z');
    await page.clock.install({ time: now });
    await page.goto(path);
    const first = textboxes(page).first();
    await expect(first).toBeVisible();
    await page.clock.pauseAt(new Date(+now + 60_000));
    await first.fill('first draft');
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockSaveError')).toHaveAttribute('data-error', error);
    await first.fill('second draft');
    await page.clock.runFor(5000);
    await expect(page.locator('#blockSaveBtn')).toBeDisabled();
    await expect(first).toHaveText('second draft');
    expect(patches(db)).toHaveLength(1);
  });
}

test('UX1-3b continuous writing, drawing, photo gate and round trip', async ({ page }) => {
  const db = { doc: blockDoc() };
  await mockEditor(page, db, { me: FREE_ME });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto(path);
  const first = textboxes(page).first();
  await first.pressSequentially('startend');
  await first.press('Home');
  for (let i = 0; i < 5; i++) await first.press('ArrowRight');
  await first.press('Enter');
  await expect(textboxes(page).nth(1)).toHaveText('end');
  await textboxes(page).nth(1).press('Backspace');
  await expect(first).toHaveText('startend');
  await expect(textboxes(page)).toHaveCount(1);
  await page.getByRole('button', { name: '필기', exact: true }).click();
  const drawing = page.locator('[data-drawing] svg');
  await drawing.scrollIntoViewIfNeeded();
  const area = await drawing.boundingBox();
  await page.mouse.move(area.x + 15, area.y + 15);
  await page.mouse.down();
  await page.mouse.move(area.x + 95, area.y + 55, { steps: 4 });
  await page.mouse.up();
  await expect(drawing.locator('path')).toHaveCount(1);
  await page.getByRole('button', { name: '아래에 계속 쓰기' }).click();
  await expect(textboxes(page).nth(1)).toBeFocused();
  await page.keyboard.type('after drawing');
  const photo = page.getByRole('button', { name: '사진 (PRO)' });
  await photo.click();
  await expect(page.locator('#noteProDialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(photo).toBeFocused();
  await page.locator('#blockSaveBtn').click();
  await expect(status(page)).toHaveText('저장됨');
  expect(db.doc.body.blocks.map((block) => block.type)).toEqual(['paragraph', 'drawing', 'paragraph']);
  expect(db.doc.body.blocks[1].strokes).toHaveLength(1);
  expect(db.calls.some(([, p]) => /\/files|annotations/.test(p))).toBe(false);
  await page.reload();
  await expect(drawing.locator('path')).toHaveCount(1);
  await expect(textboxes(page).nth(1)).toHaveText('after drawing');
  if (process.env.LAYOUT_SHOTS === '1') await page.screenshot({ path: 'test-results/layout/ux1-3b-mobile-drawing.png', fullPage: true });
});

for (const [leave, scenario] of [
  [false, 'UX1-3b photo markup saves separately from the body'],
  [true, 'PR121 photo markup flushes on navigation before its debounce'],
]) {
  test(scenario, async ({ page }) => {
    const file = imageFile(1);
    const db = { doc: blockDoc({ files: [file], body: { version: 1, blocks: [
      { type: 'image', fileId: file.id, alt: '' },
    ] } }) };
    await mockEditor(page, db);
    const annotationCalls = [];
    const now = new Date('2026-12-08T00:00:00Z');
    await page.clock.install({ time: now });
    await page.route((url) => url.pathname.includes('/' + file.id + '/annotations'), (route) => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: { pages: [] } });
      const payload = request.postDataJSON();
      annotationCalls.push(payload);
      return route.fulfill({ json: { ...payload, page: 1, rev: 1 } });
    });
    await page.goto(path);
    await page.getByRole('button', { name: '사진 위 필기' }).click();
    await page.getByRole('button', { name: '형광', exact: true }).click();
    const host = page.locator('[data-image-file]');
    const layer = page.locator('[data-block-type="image"] svg[data-tool="hl"]');
    expect(await layer.boundingBox()).toEqual(await host.boundingBox());
    await expect(page.locator('[data-block-type="image"] [role="status"]')).toHaveText('보기');
    await page.clock.pauseAt(new Date(+now + 60_000));
    await layer.evaluate((svg) => {
      const rect = svg.getBoundingClientRect();
      for (const [event, x] of [['pointerdown', .15], ['pointerup', .7]]) {
        svg.dispatchEvent(new PointerEvent(event, {
          pointerType: 'mouse', pointerId: 1, clientX: rect.left + x * rect.width, clientY: rect.top + rect.height / 2,
          button: 0, bubbles: true,
        }));
      }
    });
    await expect(layer.locator('path')).toHaveCount(1);
    await expect(status(page)).toHaveText('저장됨');
    expect(annotationCalls).toHaveLength(0);
    if (leave) {
      await page.locator('#blockBackBtn').click();
      await expect(page).toHaveURL(/\/notes\.html\?folder=none/);
    } else {
      await page.clock.runFor(1200);
      await expect(page.locator('[data-block-type="image"] [role="status"]')).toHaveText('저장됨 · 방금');
    }
    await expect.poll(() => annotationCalls.length).toBe(1);
    expect(annotationCalls[0]).toMatchObject({ rev: 0, data: { strokes: [{ t: 'hl', c: 'yellow' }] } });
    expect(patches(db)).toHaveLength(0);
  });
}

test.describe('E1 생성·필터·호환', () => {
  test('E1 무료 계정도 블록 노트를 한 번만 만들고 빈 {} 문서는 열기만으로 PATCH 0건 · 종류 필터', async ({ page }) => {
    const db = {
      doc: null,
      docs: [{ id: '00000000-0000-4000-8000-0000000004d1', kind: 'document', title: '자료 하나', folderId: null, rev: 1, fileCount: 1,
        firstFile: { id: fileId(9), mime: 'application/pdf' }, createdAt: '2026-11-21T00:00:00Z', updatedAt: '2026-11-21T00:00:00Z' }],
    };
    const hold = gate();
    await mockEditor(page, db, {
      me: FREE_ME,
      create: async (route, body) => {
        await hold.promise;
        db.doc = blockDoc({ title: body.title, folderId: body.folderId });
        return route.fulfill({ status: 201, json: { doc: db.doc } });
      },
    });
    await page.goto('/notes.html');
    await page.locator('#noteUploadBtn').click();
    await expect(page.locator('#noteBlockAddBtn')).toBeVisible();
    await expect(page.locator('#noteBlockAddBtn')).not.toContainText('PRO');
    await page.locator('#noteBlockAddBtn').click();
    await page.locator('#noteBlockTitle').fill('새 연습 노트');
    await page.locator('#noteBlockSubmit').dblclick();
    hold.release();
    await expect(page).toHaveURL(new RegExp('/note\\.html\\?doc=' + docId));
    await expect(page.locator('#blockEditorContent [data-block-type="paragraph"]')).toHaveCount(1);
    const posts = db.calls.filter(([method, p]) => method === 'POST' && p === '/api/v1/note-docs');
    expect(posts).toEqual([['POST', '/api/v1/note-docs', { kind: 'block', title: '새 연습 노트', folderId: null }]]);
    await expect(status(page)).toHaveText('저장됨');
    await expect(page.locator('#blockSaveBtn')).toBeDisabled();
    expect(patches(db)).toEqual([]);

    await page.goto('/notes.html');
    await expect(page.locator('#notesList .note-card')).toHaveCount(2);
    const titles = () => page.locator('#notesList .note-card').allTextContents();
    await page.locator('#noteKindFilter [data-kind="block"]').click();
    await expect(page.locator('#notesList .note-card')).toHaveCount(1);
    expect((await titles()).join()).toContain('새 연습 노트');
    await page.locator('#noteKindFilter [data-kind="pdf"]').click();
    await expect(page.locator('#notesList .note-card')).toHaveCount(1);
    expect((await titles()).join()).toContain('자료 하나');
    await page.locator('#noteKindFilter [data-kind="all"]').click();
    await expect(page.locator('#notesList .note-card')).toHaveCount(2);
  });
});

test.describe('E2 v1 왕복·손상 보호', () => {
  test('E2 9종 블록 열기 → 순서 이동·삭제·실행 취소 → 저장 본문이 v1 그대로', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 4, body: fullBody(), files: [imageFile(1)] }) };
    await mockEditor(page, db);
    await page.goto(path);
    const sections = page.locator('#blockEditorContent > section');
    await expect(sections).toHaveCount(9);
    expect(await sections.evaluateAll((els) => els.map((el) => el.dataset.blockType)))
      .toEqual(['heading', 'paragraph', 'callout', 'toggle', 'check', 'table', 'timestamp', 'chord', 'image']);
    await expect(sections.first().getByRole('button', { name: '위로 이동', includeHidden: true })).toBeDisabled();
    await expect(sections.last().getByRole('button', { name: '아래로 이동', includeHidden: true })).toBeDisabled();
    await sections.nth(1).hover();
    await sections.nth(1).getByRole('button', { name: '아래로 이동' }).click();
    await sections.nth(0).hover();
    await sections.nth(0).getByRole('button', { name: '블록 제거' }).click();
    await expect(sections).toHaveCount(8);
    await undoWithMenu(page);
    await expect(sections).toHaveCount(9);
    await sections.nth(4).getByRole('checkbox').uncheck();
    await expect(status(page)).toHaveText('수정됨 · 미저장');
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    const expected = fullBody();
    [expected.blocks[1], expected.blocks[2]] = [expected.blocks[2], expected.blocks[1]];
    expected.blocks[4] = { ...expected.blocks[4], checked: false };
    expect(patches(db).map(([, , body]) => body)).toEqual([{ body: expected, rev: 4 }]);
    await page.reload();
    await expect(sections).toHaveCount(9);
    expect(await sections.evaluateAll((els) => els.map((el) => el.dataset.blockType)))
      .toEqual(['heading', 'callout', 'paragraph', 'toggle', 'check', 'table', 'timestamp', 'chord', 'image']);
    await expect(sections.nth(4).getByRole('checkbox')).not.toBeChecked();
  });

  for (const raw of [{ version: 2, blocks: [] }, { version: 1, blocks: [{ type: 'video', src: 'x' }] }]) {
    test(`E2 미지원 본문 ${JSON.stringify(raw).slice(0, 30)} 은 읽기 전용 · 저장 잠금 · PATCH 0건`, async ({ page }) => {
      const db = { doc: blockDoc({ rev: 3, body: raw }) };
      await mockEditor(page, db);
      await page.goto(path);
      await expect(page.locator('#blockReadonly')).toContainText('원본 보호');
      await expect(status(page)).toHaveText('읽기 전용');
      await expect(page.locator('#blockSaveBtn')).toBeDisabled();
      await expect(page.locator('#blockInsertTools button').first()).toBeDisabled();
      expect(patches(db)).toEqual([]);
    });
  }

  test('E2 1MB를 넘는 본문은 전송 전에 막고 서버 413도 안내', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('가') }) };
    await mockEditor(page, db, {
      patch: (route) => route.fulfill({ status: 413, json: { code: 'NOTE_BODY_TOO_LARGE', message: 'big' } }),
    });
    await page.goto(path);
    await textboxes(page).first().click();
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/plain', '가'.repeat(350_000));
      document.querySelector('#blockEditorContent [role="textbox"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(status(page)).toHaveText('수정됨 · 미저장');
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockSaveError')).toContainText('1MB');
    expect(patches(db)).toEqual([]);
    await undoWithMenu(page);
    await typeAtEnd(page, 0, '나');
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockSaveError')).toContainText('1MB');
    expect(patches(db)).toHaveLength(1);
  });
});

test.describe('★E3 동시 저장·rev 충돌·유실 복구', () => {
  test('E3-① 전송 중 이어 친 글은 200(rev 3) 뒤에도 초안에 남고 다음 저장은 rev 3으로 보낸다', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('첫 메모') }) };
    const hold = gate();
    let count = 0;
    await mockEditor(page, db, {
      patch: async (route, body) => {
        count += 1;
        if (count === 1) await hold.promise;
        if (body.rev !== db.doc.rev) return route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT', detail: { rev: db.doc.rev } } });
        db.doc = { ...db.doc, body: body.body, rev: db.doc.rev + 1 };
        return route.fulfill({ json: { doc: db.doc } });
      },
    });
    await page.goto(path);
    await typeAtEnd(page, 0, ' 하나');
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장 중…');
    await typeAtEnd(page, 0, ' 둘');
    hold.release();
    await expect.poll(() => db.doc.rev).toBe(3);
    await expect(status(page)).toHaveText('수정됨 · 미저장');
    await expect(textboxes(page).first()).toHaveText('첫 메모 하나 둘');
    expect(db.doc.body).toEqual(paragraphBody('첫 메모 하나'));
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    expect(patches(db).map(([, , body]) => body.rev)).toEqual([2, 3]);
    expect(db.doc.body).toEqual(paragraphBody('첫 메모 하나 둘'));
  });

  test('E3-② 409는 자동 재전송 없이 서버본을 다시 읽어 비교하고, 확인한 뒤에만 rev 4 → 두 번째 409 → rev 5로 대체 저장', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 3, body: paragraphBody('내 기기 원본') }) };
    let step = 0;
    await mockEditor(page, db, {
      patch: (route, body) => {
        step += 1;
        if (step === 1) {
          db.doc = { ...db.doc, rev: 4, body: paragraphBody('iPad에서 고친 본문') };
          return route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT', message: 'conflict', detail: { rev: 4 } } });
        }
        if (step === 2) {
          db.doc = { ...db.doc, rev: 5, body: paragraphBody('세 번째 기기 본문') };
          return route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT', message: 'conflict', detail: { rev: 5 } } });
        }
        db.doc = { ...db.doc, rev: body.rev + 1, body: body.body };
        return route.fulfill({ json: { doc: db.doc } });
      },
    });
    const dialogs = [];
    page.on('dialog', (dialog) => { dialogs.push(dialog.message()); void dialog.accept(); });
    await page.goto(path);
    await typeAtEnd(page, 0, ' + 내 수정');
    const conflictPatch = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname === '/api/v1/note-docs/' + docId && r.status() === 409);
    const conflictReload = page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/v1/note-docs/' + docId && r.status() === 200);
    await page.locator('#blockSaveBtn').click();
    await Promise.all([conflictPatch, conflictReload]);
    const panel = page.locator('#blockConflictPanel');
    await expect(panel).toBeVisible();
    await expect(page.locator('#blockConflictTitle')).toBeFocused();
    await expect(page.locator('#blockConflictServer')).toContainText('rev 4');
    await expect(page.locator('#blockConflictServer')).toContainText('iPad에서 고친 본문');
    await expect(page.locator('#blockConflictMine')).toContainText('내 기기 원본 + 내 수정');
    await expect(page.locator('#blockSaveBtn')).toBeDisabled();
    await nextFrames(page);
    expect(patches(db)).toHaveLength(1); // 자동 재PATCH 0건
    expect(reads(db).length).toBe(2); // 열기 1 + 충돌 재조회 1
    expect(dialogs).toEqual([]);
    await page.locator('#blockOverwriteBtn').click();
    await expect(page.locator('#blockConflictServer')).toContainText('rev 5');
    await expect(page.locator('#blockConflictServer')).toContainText('세 번째 기기 본문');
    await page.locator('#blockOverwriteBtn').click();
    await expect(panel).toHaveCount(0);
    await expect(status(page)).toHaveText('저장됨');
    expect(patches(db).map(([, , body]) => body.rev)).toEqual([3, 4, 5]);
    expect(db.doc.body).toEqual(paragraphBody('내 기기 원본 + 내 수정'));
    expect(dialogs).toEqual([
      '비교한 서버 버전(rev 4)을 내 편집 내용으로 대체해 저장할까요?',
      '비교한 서버 버전(rev 5)을 내 편집 내용으로 대체해 저장할까요?',
    ]);
  });

  test('E3-② 서버본으로 편집을 고르면 초안·rev를 서버본으로 맞춘다', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 3, body: paragraphBody('원본') }) };
    await mockEditor(page, db, {
      patch: (route) => {
        db.doc = { ...db.doc, rev: 4, body: paragraphBody('서버에서 고침') };
        return route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT', detail: { rev: 4 } } });
      },
    });
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(path);
    await typeAtEnd(page, 0, ' 수정');
    await page.locator('#blockSaveBtn').click();
    await page.locator('#blockAdoptServerBtn').click();
    await expect(page.locator('#blockConflictPanel')).toHaveCount(0);
    await expect(textboxes(page).first()).toHaveText('서버에서 고침');
    await expect(status(page)).toHaveText('저장됨');
  });

  test('E3-③ 서버는 반영했지만 응답을 잃으면 재조회로 저장 완료를 복구한다(충돌 오판 없음)', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('원본') }) };
    await mockEditor(page, db, {
      patch: (route, body) => {
        db.doc = { ...db.doc, body: body.body, rev: db.doc.rev + 1 };
        return route.abort('connectionreset');
      },
    });
    await page.goto(path);
    await typeAtEnd(page, 0, ' 저장');
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    await expect(page.locator('#blockConflictPanel')).toHaveCount(0);
    await expect(page.locator('#blockSaveError')).toHaveCount(0);
    expect(patches(db)).toHaveLength(1);
  });

  test('E3-③ 응답을 잃었고 서버도 반영하지 않았으면 다시 저장을 안내한다', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('원본') }) };
    let count = 0;
    await mockEditor(page, db, {
      patch: (route, body) => {
        count += 1;
        if (count === 1) return route.abort('connectionreset');
        db.doc = { ...db.doc, body: body.body, rev: db.doc.rev + 1 };
        return route.fulfill({ json: { doc: db.doc } });
      },
    });
    await page.goto(path);
    await typeAtEnd(page, 0, ' 다시');
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockSaveError')).toContainText('다시 저장');
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    expect(patches(db).map(([, , body]) => body.rev)).toEqual([2, 2]);
  });

  test('UX1-3b uncertain save blocks writes until a successful GET reveals a newer revision', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('original') }) };
    let readFails = false;
    await mockEditor(page, db, {
      get: (route) => readFails ? route.abort('connectionreset') : route.fulfill({ json: { doc: db.doc } }),
      patch: (route) => {
        db.doc = { ...db.doc, title: 'remote title', rev: 3, body: paragraphBody('remote body') };
        readFails = true;
        return route.abort('connectionreset');
      },
    });
    await page.goto(path);
    await typeAtEnd(page, 0, ' local');
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockSaveError')).toHaveAttribute('data-error', 'networkUncertain');
    await expect(page.locator('#blockSaveBtn')).toBeDisabled();
    readFails = false;
    await page.locator('#blockSaveError button').click();
    await expect(page.locator('#blockConflictMine')).toContainText('original local');
    await expect(page.locator('#blockConflictServer')).toContainText('remote title');
    await expect(page.locator('#blockConflictServer')).toContainText('remote body');
    expect(patches(db)).toHaveLength(1);
  });
});

test.describe('★E4 계정·문서·업로드 경합 격리', () => {
  const B = { access_token: 'fake-b', user: { id: '00000000-0000-4000-8000-000000000002', email: 'b@example.com' } };
  const A = { access_token: 'fake-a2', user: { id: DEFAULT_ME.id, email: DEFAULT_ME.email } };
  for (const relogin of [false, true]) {
    test(`E4-① 붙잡힌 A의 PATCH·이미지 응답은 ${relogin ? '같은 계정 재로그인' : 'B 계정 전환'} 뒤 화면·재시도·삭제 0건`, async ({ page }) => {
      const db = { doc: blockDoc({ rev: 2, body: { version: 1, blocks: [{ type: 'paragraph', text: 'A 본문' }, { type: 'image', fileId: fileId(1), alt: '' }] }, files: [imageFile(1), imageFile(2)] }) };
      const patchGate = gate();
      const urlGate = gate();
      await mockEditor(page, db, {
        patch: async (route, body) => {
          await patchGate.promise;
          db.doc = { ...db.doc, body: body.body, rev: 3 };
          return route.fulfill({ json: { doc: db.doc } });
        },
        fileUrl: async (route, id) => {
          await urlGate.promise;
          const file = db.doc.files.find((entry) => entry.id === id);
          return route.fulfill({ json: { ...file, url: 'https://vefrfhafmiiivpgjhqiu.supabase.co/test-note-file/' + id, expiresIn: 300 } });
        },
      });
      const urlSettled = waitSettled(page, (req) => req.method() === 'GET' && new URL(req.url()).pathname === '/api/v1/note-files/' + fileId(1) + '/url');
      await page.goto(path);
      await expect(page.locator('#blockEditorContent [data-block-type="image"]')).toHaveCount(1);
      await typeAtEnd(page, 0, ' 수정');
      const patchSettled = waitSettled(page, (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === '/api/v1/note-docs/' + docId);
      await page.locator('#blockSaveBtn').click();
      await expect(status(page)).toHaveText('저장 중…');
      const before = db.calls.length;
      if (relogin) {
        await page.evaluate(() => window.__supabaseAuthListener('SIGNED_OUT', null));
        await expect(page).toHaveURL(/\/notes\.html$/);
        await page.evaluate((session) => window.__supabaseAuthListener('SIGNED_IN', session), A);
      } else {
        await page.evaluate((session) => window.__supabaseAuthListener('SIGNED_IN', session), B);
      }
      await expect(page).toHaveURL(/\/notes\.html$/);
      await expect(page.locator('#blockEditor')).toHaveCount(0);
      patchGate.release();
      urlGate.release();
      await Promise.all([patchSettled, urlSettled]);
      await expect.poll(() => db.doc.rev).toBe(3);
      await nextFrames(page);
      const after = db.calls.slice(before).filter(([method, p]) => p.startsWith('/api/v1/note-docs/' + docId) || p.startsWith('/api/v1/note-files/') || method === 'DOWNLOAD');
      expect(after.filter(([method]) => method !== 'PATCH')).toEqual([]); // 재조회·이미지 내려받기·첨부 자동 삭제 0건
      expect(deletes(db)).toEqual([]);
      await expect(page.locator('#blockConflictPanel, #blockEditor, [data-image-file]')).toHaveCount(0);
    });
  }

  test('E4-① 다른 문서로 옮기면 이전 문서의 늦은 PATCH 응답은 새 화면을 바꾸지 않는다', async ({ page }) => {
    const other = '00000000-0000-4000-8000-000000006002';
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('첫 문서') }) };
    const patchGate = gate();
    await mockEditor(page, db, {
      patch: async (route, body) => {
        await patchGate.promise;
        db.doc = { ...db.doc, body: body.body, rev: 3 };
        return route.fulfill({ json: { doc: db.doc } });
      },
    });
    await page.route((url) => url.pathname === '/api/v1/note-docs/' + other, (route) =>
      route.fulfill({ json: { doc: { ...blockDoc({ id: other, rev: 7, title: '둘째 문서', body: paragraphBody('둘째 본문') }) } } }));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(path);
    await typeAtEnd(page, 0, ' 수정');
    const patchSettled = waitSettled(page, (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === '/api/v1/note-docs/' + docId);
    await page.locator('#blockSaveBtn').click();
    await page.evaluate((id) => {
      window.history.pushState(null, '', '/note.html?doc=' + id);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, other);
    await expect(textboxes(page).first()).toHaveText('둘째 본문');
    patchGate.release();
    await patchSettled;
    await expect.poll(() => db.doc.rev).toBe(3);
    await nextFrames(page);
    await expect(status(page)).toHaveText('저장됨');
    await expect(textboxes(page).first()).toHaveText('둘째 본문');
  });

  test('E4-② 이미지 업로드 완료는 첨부 목록만 바꾸고 작성 중 초안·baseRev를 덮어쓰지 않는다', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('업로드 전 본문'), files: [] }) };
    let uploaded = false;
    await mockEditor(page, db, {
      upload: (route) => {
        uploaded = true;
        const file = imageFile(5, 'new.png');
        db.doc.files = [file];
        return route.fulfill({ status: 201, json: { file } });
      },
      // 업로드 뒤 다시 읽은 문서(fresh)에는 다른 기기가 고친 본문과 rev 9가 들어 있다
      get: (route) => route.fulfill({ json: { doc: uploaded ? { ...db.doc, rev: 9, body: paragraphBody('다른 기기 본문') } : db.doc } }),
      patch: (route, body) => {
        db.doc = { ...db.doc, body: body.body, rev: body.rev + 1 };
        return route.fulfill({ json: { doc: db.doc } });
      },
    });
    await page.goto(path);
    await typeAtEnd(page, 0, ' + 작성 중');
    await page.locator('#blockInsertTools [data-insert="image"]').click();
    await expect(page.locator('#blockImagePicker')).toBeVisible();
    await page.locator('#blockImageUpload').click();
    await page.setInputFiles('#noteUploadInput', { name: 'new.png', mimeType: 'image/png', buffer: png });
    await page.locator('#noteUploadSubmit').click();
    await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
    await expect(page.locator('#blockImageFiles li')).toHaveCount(1);
    await expect(page.locator('#blockImageFiles')).toContainText('new.png');
    await page.locator('#blockImagePicker').getByRole('button', { name: '취소', exact: true }).click();
    await expect(textboxes(page).first()).toHaveText('업로드 전 본문 + 작성 중');
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    expect(patches(db).map(([, , body]) => body)).toEqual([{ body: paragraphBody('업로드 전 본문 + 작성 중'), rev: 2 }]);
  });
});

test('UX13A V5 nested image upload owns Escape and restores focus after file chooser cancel', async ({ page }) => {
  await mockEditor(page, { doc: blockDoc({ body: paragraphBody('Photo notes'), files: [] }) });
  await page.goto(path);
  const launch = page.locator('#blockInsertTools [data-insert="image"]');
  const parent = page.locator('#blockImagePicker');
  const child = page.locator('#noteUploadDialog');
  const upload = page.locator('#blockImageUpload');
  await launch.click();
  await upload.click();
  await child.locator('#noteUploadInput').dispatchEvent('cancel', { bubbles: true });
  await expect(parent).toHaveJSProperty('open', true);
  await expect(child).toHaveJSProperty('open', true);
  await expect(child.locator('#noteUploadPick')).toBeFocused();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement.closest('dialog')?.id !== 'blockImagePicker')).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(child).toHaveCount(0);
  await expect(parent).toHaveJSProperty('open', true);
  await expect(upload).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(parent).toHaveCount(0);
  await expect(launch).toBeFocused();
});

test.describe('E5 이미지 첨부·정리 정책', () => {
  const pixel = (canvas) => canvas.evaluate((element) => [
    ...element.getContext('2d').getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1).data,
  ]);

  test('E5 PDF 사전 차단 · PNG 올려 넣기 · 편집 중 제거는 DELETE 0건(실행 취소) · 저장 200 뒤 미사용만 자동 DELETE', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 2, body: paragraphBody('사진 메모'), files: [] }) };
    await mockEditor(page, db);
    await page.goto(path);
    await page.locator('#blockInsertTools [data-insert="image"]').click();
    await page.locator('#blockImageUpload').click();
    await page.setInputFiles('#noteUploadInput', { name: 'score.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });
    await expect(page.locator('#noteUploadFiles')).toContainText('PNG·JPEG·WebP 이미지 파일만');
    await expect(page.locator('#noteUploadSubmit')).toBeDisabled();
    await page.locator('#noteUploadFiles').getByRole('button').click();
    await page.setInputFiles('#noteUploadInput', { name: 'photo.png', mimeType: 'image/png', buffer: png });
    await page.locator('#noteUploadSubmit').click();
    await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
    await expect(page.locator('#blockImagePlace')).toBeEnabled();
    await page.locator('#blockImagePlace').click();
    const image = page.locator('#blockEditorContent [data-block-type="image"]');
    await expect(image.locator('canvas')).toBeVisible();
    expect(await pixel(image.locator('canvas'))).toEqual([255, 255, 255, 255]);
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    expect(deletes(db)).toEqual([]);
    await image.hover();
    await image.getByRole('button', { name: '블록 제거' }).click();
    await expect(image).toHaveCount(0);
    await expect(status(page)).toHaveText('수정됨 · 미저장');
    expect(deletes(db)).toEqual([]);
    await undoWithMenu(page);
    await expect(image.locator('canvas')).toBeVisible();
    await image.hover();
    await image.getByRole('button', { name: '블록 제거' }).click();
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    await expect.poll(() => deletes(db).map(([, p]) => p)).toEqual(['/api/v1/note-files/' + fileId(5)]);
    expect(db.doc.files).toEqual([]);
  });

  test('E5 저장 409면 자동 삭제 0건 · 일부 실패는 본문 저장 유지 + 다시 정리', async ({ page }) => {
    const files = [imageFile(1), imageFile(2)];
    const db = { doc: blockDoc({ rev: 2, body: { version: 1, blocks: [{ type: 'paragraph', text: 'x' }, { type: 'image', fileId: fileId(1), alt: '' }] }, files }) };
    let conflictOnce = true;
    let failDelete = true;
    await mockEditor(page, db, {
      patch: (route, body) => {
        if (conflictOnce) {
          conflictOnce = false;
          return route.fulfill({ status: 409, json: { code: 'NOTE_REV_CONFLICT', detail: { rev: 2 } } });
        }
        db.doc = { ...db.doc, body: body.body, rev: db.doc.rev + 1 };
        return route.fulfill({ json: { doc: db.doc } });
      },
      deleteFile: (route, id) => {
        if (failDelete) {
          failDelete = false;
          return route.fulfill({ status: 500, json: { code: 'STORAGE_ERROR' } });
        }
        db.doc.files = db.doc.files.filter((entry) => entry.id !== id);
        return route.fulfill({ json: { ok: true } });
      },
    });
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(path);
    await page.locator('#blockEditorContent [data-block-type="image"]').hover();
    await page.locator('#blockEditorContent [data-block-type="image"]').getByRole('button', { name: '블록 제거' }).click();
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockConflictPanel')).toBeVisible();
    expect(deletes(db)).toEqual([]);
    await page.locator('#blockOverwriteBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    await expect(page.locator('#blockCleanupNotice')).toContainText('1개 정리에 실패'); // 미사용 2개 중 첫 DELETE만 500
    await page.locator('#blockCleanupNotice button').click();
    await expect(page.locator('#blockCleanupNotice')).toHaveCount(0);
    expect(db.doc.files).toEqual([]);
  });

  test('E5 첨부 창: 미사용 배지 · 개별 영구 삭제 · 일괄 정리 · 무료는 올리기 잠금 · 다른 문서 fileId는 주소를 묻지 않는다', async ({ page }) => {
    const foreign = '00000000-0000-4000-8000-0000000099ff';
    const db = { doc: blockDoc({ rev: 2, body: { version: 1, blocks: [{ type: 'image', fileId: fileId(1), alt: '' }, { type: 'image', fileId: foreign, alt: '남의 것' }] }, files: [imageFile(1), imageFile(2), imageFile(3)] }) };
    await mockEditor(page, db, { me: FREE_ME });
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(path);
    await expect(page.locator('#blockEditorContent [data-block-type="image"]').first().locator('canvas')).toBeVisible();
    await expect(page.locator('#blockEditorContent [data-block-type="image"]').nth(1)).toContainText('이미지를 찾을 수 없습니다');
    expect(db.calls.filter(([, p]) => p.includes(foreign))).toEqual([]);
    await page.locator('#blockEditorContent [data-block-type="image"]').first().hover();
    await page.locator('#blockEditorContent [data-block-type="image"]').first().getByRole('button', { name: '이미지 바꾸기' }).click();
    await expect(page.locator('#blockImageUpload')).toBeDisabled();
    await expect(page.locator('#blockImagePro')).toBeVisible();
    await expect(page.locator(`#blockImageFiles li[data-file-id="${fileId(2)}"]`)).toContainText('미사용');
    await expect(page.locator(`#blockImageFiles li[data-file-id="${fileId(1)}"]`)).not.toContainText('미사용');
    await page.locator(`#blockImageFiles li[data-file-id="${fileId(2)}"]`).getByRole('button', { name: '영구 삭제' }).click();
    await expect(page.locator('#blockImageFiles li')).toHaveCount(2);
    await page.locator('#blockCleanupUnused').click();
    await expect(page.locator('#blockImageFiles li')).toHaveCount(1);
    expect(deletes(db).map(([, p]) => p)).toEqual(['/api/v1/note-files/' + fileId(2), '/api/v1/note-files/' + fileId(3)]);
  });
});

test.describe('E6 음악 블록·미저장 이탈 보호', () => {
  test('E6 YouTube 0:00·0:42 이동 주소 · 잘못된 입력은 저장 차단 · 새 블록에 TAB 선택지 없음', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 1, body: paragraphBody('') }) };
    await mockEditor(page, db);
    await page.goto(path);
    await openMusic(page);
    await page.locator('#blockInsertTools [data-insert="timestamp"]').click();
    const ts = page.locator('#blockEditorContent [data-block-type="timestamp"]');
    await ts.locator('[data-field="target"]').fill('https://www.youtube.com/watch?v=jNQXAC9IVRw');
    await expect(ts.locator('[data-player-link]')).toHaveAttribute('href', 'practice.html?v=jNQXAC9IVRw&t=0');
    await ts.locator('[data-field="time"]').fill('1:75');
    await expect(ts.getByRole('alert')).toContainText('초는 00~59');
    await page.locator('#blockSaveBtn').click();
    await expect(page.locator('#blockSaveError')).toContainText('입력을 마치지 않은 블록');
    expect(patches(db)).toEqual([]);
    await ts.locator('[data-field="time"]').fill('0:42');
    await expect(ts.locator('[data-player-link]')).toHaveAttribute('href', 'practice.html?v=jNQXAC9IVRw&t=42');

    await expect(ts.locator('[data-field="source"] option')).toHaveText(['YouTube 영상']);

    await openMusic(page);
    await page.locator('#blockInsertTools [data-insert="chord"]').click();
    const chord = page.locator('#blockEditorContent [data-block-type="chord"]');
    await chord.locator('[data-field="label"]').fill('G7');
    await chord.locator('[data-string="6"]').fill('25');
    await expect(chord.getByRole('alert')).toBeVisible();
    await chord.locator('[data-string="6"]').fill('3');
    await chord.locator('[data-string="1"]').fill('1');
    await expect(chord.locator('svg.cb')).toBeVisible();
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    expect(db.doc.body.blocks.slice(1)).toEqual([
      { type: 'timestamp', source: 'youtube', target: 'jNQXAC9IVRw', sec: 42 },
      { type: 'chord', label: 'G7', notes: [{ s: 0, f: 3 }, { s: 5, f: 1 }] },
    ]);
    await ts.first().locator('[data-player-link]').click();
    await expect(page).toHaveURL(/\/practice\.html\?v=jNQXAC9IVRw&t=42$/);
  });

  test('TX-1 예전 TAB 타임스탬프 블록은 지우지 않고 PLAYER 링크 없이 보이며 저장해도 그대로 남는다', async ({ page }) => {
    const tabBlock = { type: 'timestamp', source: 'tab', target: TAB_SONG_ID, sec: 75 };
    const db = { doc: blockDoc({ rev: 1, body: { version: 1, blocks: [{ type: 'paragraph', text: '메모' }, tabBlock] } }) };
    await mockEditor(page, db);
    await page.goto(path);
    const ts = page.locator('#blockEditorContent [data-block-type="timestamp"]');
    await expect(ts.locator('[data-field="target"]')).toContainText(TAB_SONG_ID);
    await expect(ts.locator('[data-player-link]')).toHaveCount(0);
    await expect(ts.getByRole('alert')).toHaveCount(0);
    await typeAtEnd(page, 0, ' 수정');
    await page.locator('#blockSaveBtn').click();
    await expect(status(page)).toHaveText('저장됨');
    expect(db.doc.body.blocks[1]).toEqual(tabBlock);
    expect(db.calls.some(([, p]) => String(p).includes('include=tab'))).toBe(false);
  });

  test('E6 미저장 상태에서 ← 노트북·PLAYER 이동은 확인을 묻고 취소하면 초안 유지 · 스와이프 잠금', async ({ page }) => {
    const db = { doc: blockDoc({ rev: 1, body: { version: 1, blocks: [{ type: 'paragraph', text: '메모' }, { type: 'timestamp', source: 'youtube', target: 'jNQXAC9IVRw', sec: 0 }] } }) };
    await mockEditor(page, db);
    const dialogs = [];
    page.on('dialog', (dialog) => { dialogs.push(dialog.message()); void dialog.dismiss(); });
    await page.goto(path);
    expect(await page.evaluate(() => window.__redoSwipeState?.blocked ?? false)).toBe(false);
    await typeAtEnd(page, 0, ' 미저장');
    await expect.poll(() => page.evaluate(() => window.__redoSwipeState?.blocked)).toBe(true);
    await page.locator('#blockDocBar a').first().click();
    await page.locator('[data-player-link]').click();
    await expect(page).toHaveURL(new RegExp('/note\\.html\\?doc=' + docId));
    await expect(textboxes(page).first()).toHaveText('메모 미저장');
    expect(dialogs).toEqual([leaveMessage, leaveMessage]);
  });

  for (const discard of [false, true]) {
    test(`E6 브라우저 뒤로 가기 ${discard ? '확인으로 초안 폐기' : '취소로 초안 유지 후 저장하고 한 번에 복귀'}`, async ({ page }) => {
      const db = { doc: null };
      await mockEditor(page, db);
      await page.goto('/notes.html');
      await page.locator('#noteFolders [data-folder-pick="none"]').click();
      await expect(page).toHaveURL(/\/notes\.html\?folder=none$/);
      await page.locator('#noteUploadBtn').click();
      await page.locator('#noteBlockAddBtn').click();
      await page.locator('#noteBlockTitle').fill('뒤로 가기 검증');
      await page.locator('#noteBlockSubmit').click();
      await expect(page).toHaveURL(new RegExp('/note\\.html\\?doc=' + docId + '$'));
      await typeAtEnd(page, 0, 'draft');
      await expect(status(page)).toHaveAttribute('data-state', 'dirty');

      const dialogs = [];
      page.on('dialog', async (dialog) => {
        dialogs.push([dialog.type(), dialog.message()]);
        if (discard) await dialog.accept();
        else await dialog.dismiss();
      });
      const prompted = page.waitForEvent('dialog', { timeout: 5000 });
      await page.evaluate(() => window.history.back());
      await prompted;

      if (!discard) {
        await expect(page).toHaveURL(new RegExp('/note\\.html\\?doc=' + docId + '$'));
        await expect(textboxes(page).first()).toHaveText('draft');
        expect(patches(db)).toEqual([]);
        await page.locator('#blockSaveBtn').click();
        await expect(status(page)).toHaveAttribute('data-state', 'saved');
        expect(db.doc.body).toEqual(paragraphBody('draft'));
        await page.evaluate(() => window.history.back());
      } else {
        expect(patches(db)).toEqual([]);
      }

      await expect(page).toHaveURL(/\/notes\.html\?folder=none$/);
      await expect(page.locator('#notesList .note-card')).toContainText('뒤로 가기 검증');
      expect(dialogs).toEqual([['confirm', leaveMessage]]);
    });
  }

  test('E6 일반 링크로 연 기존 노트에서 문서 간 뒤로 가기는 beforeunload 한 번으로 차단', async ({ page }) => {
    const db = { doc: blockDoc() };
    await mockEditor(page, db);
    await page.goto('/notes.html');
    await page.locator('#notesList [data-doc-row]').click();
    await page.getByText('전체 화면으로 열기').click();
    await typeAtEnd(page, 0, 'draft');
    await expect(status(page)).toHaveAttribute('data-state', 'dirty');

    const dialogs = [];
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.type());
      await dialog.dismiss();
    });
    const prompted = page.waitForEvent('dialog');
    await page.evaluate(() => window.history.back());
    await prompted;

    await expect(page).toHaveURL(new RegExp('/note\\.html\\?doc=' + docId + '$'));
    await expect(textboxes(page).first()).toHaveText('draft');
    expect(dialogs).toEqual(['beforeunload']);
    expect(patches(db)).toEqual([]);
  });
});

test.describe('E7 XSS·외부 요청·CSP', () => {
  test('E7 HTML 붙여넣기는 글자만 들어가고 스크립트·원격 이미지·인라인 style·CSP 위반 0건', async ({ page }) => {
    const external = [];
    const consoleViolations = [];
    const errors = [];
    page.on('request', (request) => { if (new URL(request.url()).hostname === 'evil.example') external.push(request.url()); });
    page.on('console', (message) => { if (/content security policy|violates.+directive/i.test(message.text())) consoleViolations.push(message.text()); });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => { errors.push('dialog ' + dialog.message()); void dialog.dismiss(); });
    await page.addInitScript(() => {
      window.__noteCsp = [];
      window.addEventListener('securitypolicyviolation', (event) => window.__noteCsp.push({ directive: event.effectiveDirective, blocked: event.blockedURI }));
    });
    const db = { doc: blockDoc({ rev: 3, body: fullBody(), files: [imageFile(1)] }) };
    await mockEditor(page, db);
    await page.goto(path);
    await expect(page.locator('#blockEditorContent [data-block-type="image"] canvas')).toBeVisible();
    await textboxes(page).nth(1).click();
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/html', '<img src="https://evil.example/x" onerror="alert(1)"><script>alert(2)</script><p style="color:red">글</p>');
      data.setData('text/plain', '글');
      document.querySelectorAll('#blockEditorContent [role="textbox"]')[1].dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(textboxes(page).nth(1)).toContainText('글');
    expect(await page.locator('#blockEditorContent img:not(.ProseMirror-separator), #blockEditorContent script, #blockEditorContent [style*="color"]').count()).toBe(0);
    await page.locator('#blockEditorContent [data-block-type="table"]').getByRole('button', { name: '＋행' }).click();
    await openFormat(page);
    await page.locator('#blockInsertTools [data-insert="table"]').click();
    await expect(page.locator('#blockEditorContent [data-block-type="table"]')).toHaveCount(2);
    await nextFrames(page);
    expect(external).toEqual([]);
    expect(await page.evaluate(() => window.__noteCsp)).toEqual([]);
    expect(consoleViolations).toEqual([]);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.querySelectorAll('style[data-tiptap-style]').length)).toBe(0);
  });
});
