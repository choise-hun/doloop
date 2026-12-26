'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const { COMMUNITY_FREE_ME, COMMUNITY_PRO_ME, communityRoutes } = require('../support/community-fixtures');
const { checkLayout } = require('../support/layout-check');

const url = 'https://www.youtube.com/watch?v=abcdefghij1&list=PL1';
async function openImport(page, options = {}) {
  await mockApp(page, { ...STATES.userData, me: COMMUNITY_FREE_ME, routes: communityRoutes(options) });
  await page.goto('/index.html');
  await page.locator('[aria-controls=go]').click();
  await page.locator('#goUrl').fill(url);
  await page.locator('#goImport').click();
}
async function shot(page, name) {
  if (process.env.LAYOUT_SHOTS === '1') await page.screenshot({
    path: 'test-results/layout-shots/yt2-' + page.viewportSize().width + '-' + name + '.png',
  });
}
for (const width of [390, 768, 1150, 1280]) {
  test('YT-2 01·04 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let body;
    await openImport(page, { onImport: (route, json) => {
      body = route.request().postDataJSON();
      return json(route, { imported: 0, alreadyInLibrary: 1910, skippedUnavailable: 2,
        skippedLimit: 20, notRead: 12, link: null });
    } });
    await expect(page.locator('#playlistSummary')).toBeVisible();
    const keep = page.locator('#playlistKeepLinked');
    await expect(keep).toBeVisible();
    await expect(keep).not.toBeChecked();
    const labels = page.locator('#playlistImportModal label');
    const boxes = await labels.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect()));
    expect(boxes.at(-1).height).toBeGreaterThanOrEqual(44);
    expect(boxes.at(-1).x).toBeCloseTo(boxes[0].x, 0);
    expect(boxes.at(-1).y).toBeGreaterThanOrEqual(boxes.at(-2).bottom);
    await expect(page.locator('#playlistImportModal details:not([open])')).toHaveCount(2);
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await shot(page, '01');
    await page.locator('#playlistSubmit').click();
    await expect(page.locator('#playlistDoneMsg')).toHaveText('0곡을 가져왔어요');
    expect(body.keepLinked).toBe(false);
    await expect(page.locator('#playlistImportModal dd')).toHaveText(['1,910', '2', '8', '12']);
    await expect(page.locator('#playlistClose')).toBeFocused();
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await shot(page, '04');
  });
}

const link = { id: 'link1', categoryId: 'cat-2', status: 'limit', pendingCount: 3, playlistId: 'PL+1', lastCheckedAt: null };
const path = '**/api/v1/songs/playlist-links';
const visible = page => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const response = (links, imported = 0, linked = 0) => ({ json: { links, imported, linked } });
async function player(page, sync, get = route => route.fulfill({ json: { links: [link] } })) {
  await mockApp(page, { ...STATES.userData, me: COMMUNITY_PRO_ME, routes: communityRoutes() });
  await page.route(path, get);
  await page.route(path + '/sync', sync);
  await page.goto('/practice.html');
  await expect(page.locator('#folderEditBtn')).toBeVisible();
  await expect(page.locator('#playlistMore')).toHaveCount(0);
  await pick(page, 'cat-2');
}
async function pick(page, id) {
  await page.locator('#folderSelect').click();
  await page.locator('#folderSelect-list [data-value="' + id + '"]').click();
}
async function openMenu(page) {
  await page.locator('#playlistMore').click();
  await expect(page.getByRole('menuitem').first()).toBeFocused();
}
async function share(page, writes) {
  await mockApp(page, { ...STATES.userData, me: COMMUNITY_PRO_ME, routes: communityRoutes({
    onSetShare(route, json, id) {
      const body = route.request().postDataJSON();
      writes.push(body);
      return json(route, { share: { categoryId: id, ...body } });
    },
  }) });
  await page.route(path, route => route.fulfill({ json: { links: [link] } }));
  await page.goto('/community.html#my-shares');
}

for (const width of [390, 768, 1150, 1280]) {
  test('YT-2 02·03·05 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests = [];
    await player(page, route => {
      requests.push(route.request().postDataJSON());
      return route.fulfill(response([link]));
    });
    await expect(page.locator('#playlistReason')).toHaveText('곡 한도에 도달해 3곡이 대기 중이에요.');
    await page.locator('#ppFolderPanel').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await openMenu(page);
    const more = await page.locator('#playlistMore').boundingBox();
    const edit = await page.locator('#folderEditBtn').boundingBox();
    expect(more.x).toBeGreaterThanOrEqual(edit.x + edit.width);
    const menu = await page.getByRole('menu').boundingBox();
    expect(menu.x + menu.width).toBeCloseTo(more.x + more.width, 0);
    expect(menu.y + menu.height).toBeLessThanOrEqual(900);
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await shot(page, '02');
    await page.keyboard.press('ArrowDown');
    const external = page.getByRole('menuitem').nth(1);
    await expect(external).toBeFocused();
    await expect(external).toHaveAttribute('href', 'https://www.youtube.com/playlist?list=PL%2B1');
    await expect(external).toHaveAttribute('rel', 'noopener noreferrer');
    await page.keyboard.press('Escape');
    await expect(page.locator('#playlistMore')).toBeFocused();
    await openMenu(page);
    await page.keyboard.press('Enter');
    await expect(page.locator('#playlistStatus')).toHaveText('확인 요청이 끝났어요.');
    expect(requests).toEqual([{}, { linkId: 'link1', force: true }]);
    await openMenu(page);
    await page.getByRole('menuitem').last().click();
    await expect(page.locator('#playlistUnlinkAsk')).toBeVisible();
    await shot(page, '02-confirm');
    await page.goBack();
    await expect(page.locator('#playlistMore')).toBeFocused();

    const writes = [];
    await share(page, writes);
    const pub = page.locator('[data-share-public="cat-2"]');
    await pub.click();
    const ask = page.locator('#playlistShareAsk');
    await expect(ask).toHaveText('블루스를 공개할까요?');
    await expect(pub).toHaveAttribute('aria-checked', 'false');
    await expect(ask.locator('..')).toContainText('지금 이 분류에 있는 곡이 모두 공개돼요. 자동 연동을 켜면 유튜브에서 자동으로 가져오기가 멈춰요.');
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await shot(page, '03');
    await page.keyboard.press('Escape');
    await expect(pub).toBeFocused();
    expect(writes).toEqual([]);
    await pub.click();
    await page.getByRole('button', { name: '공개하기', exact: true }).click();
    await expect(pub).toBeEnabled();
    expect(writes).toEqual([{ isPublic: true, title: '블루스' }]);
    await page.locator('[data-share-autosync="cat-2"]').click();
    await expect(ask).toHaveText('자동 연동을 켤까요?');
    await page.getByRole('button', { name: '자동 연동 켜기' }).click();
    await expect(pub).toBeEnabled();
    expect(writes[1]).toEqual({ isPublic: true, autoSync: true });

    const outside = [];
    await page.context().route('https://www.youtube.com/results**', route => {
      outside.push(route.request().url());
      return route.fulfill({ body: 'ok' });
    });
    await page.locator('#navSearchBtn').click();
    const input = page.locator('#globalSearchInput');
    const search = page.getByRole('link', { name: '유튜브에서 검색 ↗' });
    await input.fill('   ');
    await expect(search).toHaveCount(0);
    const query = '  한글 + & #?  ';
    await input.fill(query);
    await expect(search).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(search).toHaveAttribute('href', 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query.trim()));
    await expect(page.locator('#globalSearchStatus')).toContainText('없');
    await expect(search).toBeVisible();
    const box = await search.boundingBox();
    expect(box.y).toBeGreaterThan((await input.boundingBox()).y);
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('#globalSearchStatus').boundingBox()).y);
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await shot(page, '05');
    expect(outside).toEqual([]);
    const opened = page.waitForEvent('popup');
    await search.click();
    await (await opened).close();
    expect(outside).toHaveLength(1);
    await expect(input).toHaveValue(query);
  });
}

test('YT-2 낮은 창·다크·404·연결 오류·중복 제출·결과', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await openImport(page, { onPreview: (r, json) => json(r, { code: 'PLAYLIST_NOT_FOUND' }, 404) });
  await expect(page.locator('#playlistErrMsg')).toBeFocused();
  await expect(page.locator('details[open]')).toContainText('누구나 목록을 보고 공유');
  await shot(page, '404');
  let submits = 0;
  const codes = [
    [409, 'CATEGORY_AUTO_SHARED', '자동 연동으로 공개'],
    [409, 'PLAYLIST_ALREADY_LINKED', '이미 연결된 재생목록'],
    [409, 'CATEGORY_ALREADY_LINKED', '이 분류에는 이미'],
    [403, 'PLAYLIST_LINK_LIMIT_EXCEEDED', '최대 10개'],
    [400, 'PLAYLIST_TOO_LARGE', '2,000개'],
    [502, 'YOUTUBE_API_ERROR', '다시 시도'],
    [503, 'YOUTUBE_UNAVAILABLE', '다시 시도'],
    [404, 'PLAYLIST_NOT_FOUND', '주소와 공개 범위'],
  ];
  const gate = Promise.withResolvers();
  await openImport(page, { onImport: async (route, json) => {
    const err = codes[submits++];
    expect(route.request().postDataJSON()).toEqual({ url, categoryName: '주말', newCategory: true, keepLinked: true });
    if (err) return json(route, { code: err[1] }, err[0]);
    await gate.promise;
    return json(route, { imported: 2, alreadyInLibrary: 0, skippedUnavailable: 1, skippedLimit: 0, notRead: 0, link });
  } });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.locator('#playlistCatName').fill('주말');
  await page.locator('#playlistKeepLinked').check();
  await page.locator('summary').filter({ hasText: '자동 가져오기' }).click();
  await expect(page.locator('#playlistFreeNotice')).toBeVisible();
  await shot(page, 'dark');
  const submit = page.locator('#playlistSubmit');
  for (const [, , reason] of codes) {
    await submit.click();
    await expect(page.locator('#playlistErrMsg')).toContainText(reason);
    await expect(page.locator('#playlistKeepLinked')).toBeChecked();
    await expect(page.locator('#playlistCatName')).toHaveValue('주말');
  }
  await expect(page.locator('#playlistImportModal details[open]')).toHaveCount(2);
  await submit.evaluate(el => { el.click(); el.click(); });
  await expect(page.locator('#playlistOnlyThis')).toBeDisabled();
  gate.resolve();
  await expect(page.locator('#playlistDoneMsg')).toHaveText('2곡을 가져왔어요 · 연결했어요');
  await expect(page.locator('#playlistImportModal dd')).toHaveCount(3);
  expect(submits).toBe(codes.length + 1);
  await page.locator('#playlistClose').click();
  await page.locator('#goImport').click();
  await expect(page.locator('#playlistKeepLinked')).not.toBeChecked();
});

test('YT-2 확인 상태 6종, linked 재조회와 imported 알림, 목록 실패 보존', async ({ page }) => {
  const states = ['limit', 'shared', 'not_found', 'too_large', 'error', 'ok'];
  const reasons = ['3곡', '자동 연동 공개', '공개 범위', '2,000개', '실패'];
  let calls = 0, reads = 0;
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/songs') reads++; });
  await player(page, route => {
    const i = calls++;
    return route.fulfill(response([{ ...link, status: states[i] }], i === 5 ? 2 : 0, i === 1 ? 1 : 0));
  });
  const reason = page.locator('#playlistReason');
  const note = page.locator('#playlistStatus');
  await expect(reason).toContainText(reasons[0]);
  const initial = reads;
  for (let i = 1; i < states.length; i++) {
    if (i === 5) await page.route('**/api/v1/songs', r => r.abort());
    await visible(page);
    if (i < 5) await expect(reason).toContainText(reasons[i]);
    else await expect(reason).toHaveCount(0);
    if (i === 1) {
      await expect.poll(() => reads).toBe(initial + 1);
      await expect(note).toHaveCount(0);
    }
  }
  await expect(note).toHaveText('재생목록에서 2곡을 가져왔어요');
  await expect.poll(() => reads).toBe(initial + 2);
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', 'cat-2');
  await expect(page.locator('#folderEditBtn')).toBeVisible();
  expect(calls).toBe(6);
});

test('YT-2 낮은 창 메뉴, 해제 취소·확정 후 늦은 확인 폐기', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 360 });
  let held;
  let deletes = 0;
  await player(page, route => { held = route; });
  await page.route(path + '/link1', route => {
    expect(route.request().method()).toBe('DELETE');
    deletes++;
    return route.fulfill({ status: 204 });
  });
  await openMenu(page);
  await expect(page.getByRole('menuitem').last()).toBeInViewport({ ratio: 1 });
  await shot(page, 'short');
  await page.getByRole('menuitem').last().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#playlistMore')).toBeFocused();
  expect(deletes).toBe(0);
  await openMenu(page);
  await page.getByRole('menuitem').last().click();
  await page.getByRole('button', { name: '연결 해제', exact: true }).click();
  await expect(page.locator('#playlistStatus')).toHaveText('연결을 해제했어요.');
  const songs = page.waitForRequest(req => new URL(req.url()).pathname === '/api/v1/songs');
  await held.fulfill(response([link], 2));
  await songs;
  await expect(page.locator('#folderSelect')).toBeFocused();
  await expect(page.locator('#playlistMore,#playlistReason')).toHaveCount(0);
  await expect(page.locator('#playlistStatus')).toHaveText('연결을 해제했어요.');
  expect(deletes).toBe(1);
});

for (const order of ['앞 응답 먼저', '뒤 응답 먼저']) {
  for (const kind of ['imported', 'linked']) {
    test('YT-2 겹친 자동 확인 ' + kind + ' 보존, ' + order, async ({ page }) => {
      const held = [];
      let reads = 0;
      page.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/songs') reads++; });
      await player(page, route => { held.push(route); });
      await expect.poll(() => held.length).toBe(1);
      await visible(page);
      await expect.poll(() => held.length).toBe(2);
      const initial = reads;
      const reason = page.locator('#playlistReason');
      const first = () => held[0].fulfill(response([{ ...link, pendingCount: 7 }],
        kind === 'imported' ? 2 : 0, kind === 'linked' ? 1 : 0));
      const second = () => held[1].fulfill(response([{ ...link, pendingCount: 5 }]));
      if (order === '앞 응답 먼저') {
        await first();
        await expect(reason).toContainText('7곡');
        await second();
        await expect(reason).toContainText('5곡');
      } else {
        await second();
        await expect(reason).toContainText('5곡');
        await first();
        await expect(reason).toContainText('7곡');
      }
      await expect.poll(() => reads).toBe(initial + 1);
      const note = page.locator('#playlistStatus');
      if (kind === 'imported') await expect(note).toHaveText('재생목록에서 2곡을 가져왔어요');
      else await expect(note).toHaveCount(0);
    });
  }
}

test('YT-2 직접 확인과 겹친 자동 확인의 새 곡 합산, 중복 차단 유지', async ({ page }) => {
  const held = [];
  let reads = 0;
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/songs') reads++; });
  await player(page, route => { held.push(route); });
  await openMenu(page);
  await page.keyboard.press('Enter');
  await expect.poll(() => held.length).toBe(2);
  const initial = reads;
  await held[0].fulfill(response([link], 2));
  await expect(page.locator('#playlistStatus')).toHaveText('재생목록에서 2곡을 가져왔어요');
  await expect(page.locator('#ppFolderPanel')).toContainText('확인 중');
  await visible(page);
  await page.locator('#playlistMore').click();
  await expect(page.getByRole('menuitem').first()).toBeDisabled();
  await page.keyboard.press('Escape');
  await held[1].fulfill(response([link], 1));
  await expect(page.locator('#playlistStatus')).toHaveText('재생목록에서 3곡을 가져왔어요');
  await expect(page.locator('#ppFolderPanel')).not.toContainText('확인 중');
  await expect.poll(() => reads).toBe(initial + 2);
  expect(held).toHaveLength(2);
});

test('YT-2 가져오기로 새 연결을 읽은 뒤 늦은 확인은 곡만 갱신', async ({ page }) => {
  let held, gets = 0, reads = 0;
  const added = { ...link, id: 'link2', categoryId: 'cat-1', pendingCount: 4 };
  await player(page, route => { held = route; }, route => route.fulfill(response(++gets === 1 ? [link] : [link, added])));
  await page.route('**/api/v1/songs/import-playlist', route => route.fulfill({ json: {
    link: added, imported: 1, alreadyInLibrary: 0, skippedUnavailable: 0, skippedLimit: 0, notRead: 0 } }));
  await page.locator('#libBtn').click();
  await page.locator('#urlInput').fill(url);
  await page.locator('#urlInput').press('Enter');
  await page.locator('#playlistKeepLinked').check();
  await page.locator('#playlistSubmit').click();
  await page.locator('#playlistClose').click();
  await expect.poll(() => gets).toBe(2);
  await pick(page, 'cat-1');
  const reason = page.locator('#playlistReason');
  await expect(reason).toContainText('4곡');
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/songs') reads++; });
  await held.fulfill(response([link], 2));
  await expect(page.locator('#playlistStatus')).toHaveText('재생목록에서 2곡을 가져왔어요');
  await expect.poll(() => reads).toBe(1);
  await expect(reason).toContainText('4곡');
});

test('YT-2 계정 A → B 이후 늦은 확인 폐기', async ({ page }) => {
  let held;
  await player(page, route => {
    if (!held) { held = route; return; }
    return route.fulfill(response([]));
  });
  await expect(page.locator('#playlistMore')).toBeVisible();
  await switchAccount(page);
  await expect(page.locator('#playlistMore')).toHaveCount(0);
  await expect(page.locator('#folderEditBtn')).toBeVisible();
  await page.waitForLoadState('networkidle');
  let reads = 0;
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/songs') reads++; });
  await held.fulfill(response([link], 9));
  await pick(page, 'cat-2');
  await expect(page.locator('#playlistMore,#playlistReason,#playlistStatus')).toHaveCount(0);
  expect(reads).toBe(0);
});

test('YT-2 공유 확인 실패 시 저장 차단, 재시도·뒤로가기 제목 보존', async ({ page }) => {
  const writes = [];
  await share(page, writes);
  await page.route(path, route => route.abort(), { times: 1 });
  const pub = page.locator('[data-share-public="cat-2"]');
  const title = page.locator('[data-share-row="cat-2"] input');
  await title.fill('수정한 제목');
  await pub.click();
  await expect(page.locator('#mySharesErr')).toContainText('확인에 실패');
  await pub.click();
  await expect(page.locator('#playlistShareAsk')).toBeVisible();
  await page.goBack();
  await expect(pub).toBeFocused();
  await expect(title).toHaveValue('수정한 제목');
  expect(writes).toEqual([]);
});

for (const action of ['check', 'delete']) {
  test('YT-2 ' + action + ' 404는 GET 갱신만 수행', async ({ page }) => {
    let gets = 0, mutations = 0;
    const gone = route => {
      mutations++;
      return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
    };
    await player(page, route => route.request().postDataJSON().force ? gone(route) : route.fulfill(response([link])),
      route => route.fulfill(response(++gets === 1 ? [link] : [])));
    await page.route(path + '/link1', gone);
    await openMenu(page);
    if (action === 'delete') {
      await page.getByRole('menuitem').last().click();
      await page.getByRole('button', { name: '연결 해제', exact: true }).click();
    } else await page.keyboard.press('Enter');
    await expect(page.locator('#playlistStatus')).toHaveText('연결을 찾지 못했어요.');
    await expect(page.locator('#playlistMore')).toHaveCount(0);
    expect(mutations).toBe(1);
    expect(gets).toBe(2);
  });
}

test('YT-2 직접 확인 실패와 재시도, 다른 분류에서 이전 알림 숨김', async ({ page }) => {
  let calls = 0, held;
  await player(page, route => {
    if (++calls === 1) return route.fulfill(response([link]));
    if (calls === 2) return route.abort();
    held = route;
  });
  await openMenu(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#playlistStatus')).toContainText('실패');
  await openMenu(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#ppFolderPanel')).toContainText('확인 중');
  await pick(page, 'cat-1');
  await held.fulfill(response([link], 3));
  await expect(page.locator('#playlistStatus,#playlistMore,#playlistReason')).toHaveCount(0);
});

test('YT-2 입력 폐기 거절·하위 Esc·뒤로가기·호출부 복귀', async ({ page }) => {
  await openImport(page);
  await page.locator('#playlistChoiceExisting').check();
  await page.locator('#playlistCatSelect').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#playlistCatSelect-list')).toHaveCount(0);
  await page.locator('#playlistKeepLinked').check();
  page.once('dialog', d => d.dismiss());
  await page.goBack();
  await expect(page.locator('#playlistKeepLinked')).toBeChecked();
  page.once('dialog', d => d.accept());
  await page.keyboard.press('Escape');
  await expect(page.locator('#playlistImportModal')).toHaveCount(0);
  await expect(page.locator('#goImport')).toBeFocused();
});

test('YT-2 검색 A는 결과 있음·부분 실패·Enter에서도 유지', async ({ page }) => {
  await mockApp(page, { ...STATES.userData, me: COMMUNITY_PRO_ME });
  await page.route('**/api/v1/community/folders/search**', r => r.abort());
  await page.goto('/index.html');
  await page.locator('#navSearchBtn').click();
  const input = page.locator('#globalSearchInput');
  await input.fill('Neo-Soul');
  await input.press('Enter');
  await expect(page.locator('[data-search-group="songs"]')).toBeVisible();
  await expect(page.locator('[data-search-group="community"]')).toContainText('불러오지 못했어요');
  await expect(page.getByRole('link', { name: '유튜브에서 검색 ↗' })).toHaveAttribute('href',
    'https://www.youtube.com/results?search_query=Neo-Soul');
  await expect(page).toHaveURL(/index.html$/);
});

test('YT-2 이 곡만 열기는 자동 가져오기 선택과 무관, 늦은 import 결과 폐기', async ({ page }) => {
  let held, calls = 0;
  await openImport(page, { onImport: route => { held = route; calls++; } });
  await page.locator('#playlistKeepLinked').check();
  await page.locator('#playlistSubmit').click();
  await expect.poll(() => calls).toBe(1);
  await page.locator('#playlistClose').click();
  await page.locator('#goImport').click();
  await expect(page.locator('#playlistKeepLinked')).not.toBeChecked();
  await held.fulfill({ json: { link, imported: 7, alreadyInLibrary: 0, skippedUnavailable: 0, skippedLimit: 0, notRead: 0 } });
  await expect(page.locator('#playlistDoneMsg')).toHaveCount(0);
  await page.locator('#playlistKeepLinked').check();
  await page.locator('#playlistOnlyThis').click();
  await expect(page).toHaveURL(/practice.html\?v=abcdefghij1/);
  expect(calls).toBe(1);
});

const expired = { ...link, status: 'not_found', expired: true };
for (const width of [390, 768, 1150, 1280]) {
  test('YT-3a E15 만료 안내와 다시 연결 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await player(page, r => r.fulfill(response([expired])), r => r.fulfill(response([expired])));
    const reason = page.locator('#playlistReason');
    await expect(reason).toHaveText('오래 확인하지 못해 연결이 끊겼어요. 곡은 그대로 있어요.');
    await page.reload();
    await expect(page.locator('#folderEditBtn')).toBeVisible();
    if (!await page.locator('#playlistMore').count()) await pick(page, 'cat-2');
    await expect(reason).toContainText('끊겼어요');
    await reason.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await shot(page, 'notice');
    await openMenu(page);
    const entries = page.getByRole('menuitem');
    await expect(entries).toHaveText(['다시 연결', '유튜브에서 열기 ↗', '안내 지우기']);
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await shot(page, 'expired');
    await entries.first().click();
    await expect(page.locator('#playlistKeepLinked')).toBeChecked();
    await expect(page.locator('#playlistChoiceExisting')).toBeChecked();
    await expect(page.locator('#playlistCatSelect')).toContainText('블루스');
    await expect(page.getByText('지웠던 곡도 다시 들어올 수 있어요.')).toBeVisible();
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await expect(page.locator('#playlistSubmit')).toHaveCSS('color', 'rgb(241, 244, 247)');
    await shot(page, 'reconnect');
    if (width === 390) {
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await expect(page.locator('#playlistSubmit')).toHaveCSS('color', 'rgb(241, 244, 247)');
      await shot(page, 'reconnect-dark');
    }
    page.on('dialog', dialog => dialog.accept());
    await page.keyboard.press('Escape');
    await expect(page.locator('#playlistMore')).toBeFocused();
    await expect(reason).toBeVisible();
    await page.route(path + '/link1', r => {
      expect(r.request().method()).toBe('DELETE');
      return r.fulfill({ status: 204 });
    });
    await openMenu(page);
    if (width === 390) await shot(page, 'expired-dark');
    await entries.last().click();
    await expect(page.locator('#playlistReason,#playlistMore')).toHaveCount(0);
    await expect(page.locator('#folderSelect')).toBeFocused();
  });
}

async function switchAccount(page) {
  const id = '00000000-0000-4000-8000-000000000099';
  await page.route(path, route => route.fulfill(response([])));
  await page.route('**/api/v1/me', route => route.fulfill({ json: { ...COMMUNITY_PRO_ME, id } }));
  await page.evaluate(id => {
    const session = { access_token: 'test-b', user: { id } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    return window.__supabaseAuthListener('SIGNED_IN', session);
  }, id);
}

for (const switchUser of [false, true]) {
  test('YT-3a E15 다시 연결 저장 ' + (switchUser ? '계정 변경 후 폐기' : '성공'), async ({ page }) => {
    let held;
    let current = expired;
    await player(page, r => r.fulfill(response([current])), r => r.fulfill(response([current])));
    await page.route('**/api/v1/songs/import-playlist', r => { held = r; });
    await openMenu(page);
    await page.getByRole('menuitem').first().click();
    await page.locator('#playlistSubmit').click();
    await expect.poll(() => Boolean(held)).toBe(true);
    expect(held.request().postDataJSON()).toEqual({
      url: 'https://www.youtube.com/playlist?list=PL%2B1', categoryId: 'cat-2', keepLinked: true,
    });
    if (switchUser) {
      await page.route(path + '/sync', r => r.fulfill(response([])));
      const nextSync = page.waitForResponse(path + '/sync');
      await switchAccount(page);
      await nextSync;
      await expect(page.locator('#playlistImportModal')).toHaveCount(0);
      await expect(page.locator('#folderEditBtn')).toBeVisible();
    }
    let reads = 0;
    page.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/songs') reads++; });
    current = { ...link, id: 'link2', expired: false, status: 'ok', pendingCount: 0 };
    await held.fulfill({ json: { link: current, imported: 1, alreadyInLibrary: 0,
      skippedUnavailable: 0, skippedLimit: 0, notRead: 0 } });
    if (switchUser) {
      await pick(page, 'cat-2');
      await expect(page.locator('#playlistMore,#playlistReason,#playlistDoneMsg')).toHaveCount(0);
      expect(reads).toBe(0);
    } else {
      await expect(page.locator('#playlistDoneMsg')).toBeVisible();
      await page.locator('#playlistClose').click();
      await expect(page.locator('#playlistReason')).toHaveCount(0);
      await openMenu(page);
      await expect(page.getByRole('menuitem').first()).toHaveText('지금 확인');
    }
  });
}

test('YT-3a E15 안내 삭제 실패 후 유지와 중복 방지', async ({ page }) => {
  let held, calls = 0;
  await player(page, r => r.fulfill(response([expired])), r => r.fulfill(response([expired])));
  await page.route(path + '/link1', r => { held = r; calls++; });
  await openMenu(page);
  await page.getByRole('menuitem').last().click();
  await expect(page.locator('#playlistMore')).toBeDisabled();
  await expect.poll(() => calls).toBe(1);
  await held.fulfill({ status: 500, json: {} });
  await expect(page.locator('#playlistReason')).toContainText('끊겼어요');
  await expect(page.locator('#playlistStatus')).toContainText('연결 해제에 실패');
  await expect(page.locator('#playlistMore')).toBeFocused();
});
