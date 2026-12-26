'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES, DEFAULT_ME } = require('../support/mock-app');
const { checkLayout } = require('../support/layout-check');

const [first, second] = FIXTURES.longSongs(2);
const song = { ...first, title: 'Little Wing Lesson', artist: '', channel: 'Guitar Room', categoryIds: [] };
const other = { ...second, title: '(비공개 또는 삭제된 영상)', artist: 'John Mayer', channel: 'Guitar Room', categoryIds: [] };
const player = '/practice.html?v=' + song.videoId;

async function open(page, current = song, url = player) {
  const patches = [];
  await mockApp(page, { ...STATES.userData, songs: [current, other] });
  await page.route('**/api/v1/songs/' + current.id, route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const patch = route.request().postDataJSON();
    patches.push(patch);
    return route.fulfill({ json: { song: { ...current, ...patch } } });
  });
  await page.goto(url);
  return patches;
}

async function editDialog(page) {
  await page.locator('#folderEditBtn').click();
  await page.locator('#folderList li button', { hasText: song.title }).click();
  await expect(page.locator('#songEditDialog')).toBeVisible();
}

async function layout(page, width, name) {
  const { fails, warns } = await checkLayout(page, { width });
  expect(fails).toEqual([]);
  for (const description of warns) test.info().annotations.push({ type: 'layout-warn', description });

  if (process.env.LAYOUT_SHOTS) {
    console.log(name, width, warns.map(w => w.split(' ')[0]).join(','));
    await page.screenshot({ path: 'test-results/layout-shots/yt3c-' + width + '-' + name + '.png', fullPage: name === 'player' });
  }
}

for (const width of [390, 768, 1150, 1280]) {
  test('YT-3c PLAYER·곡 수정 배치와 변경분 저장 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const patches = await open(page);
    await expect(page.locator('#songArtist')).toHaveText('채널 · Guitar Room');
    await expect(page.locator('#folderList')).toContainText(other.title);
    await layout(page, width, 'player');
    await page.locator('#folderSelect').click();
    await expect(page.locator('#folderSelect-list')).toContainText('Guitar Room · 채널');
    await expect(page.locator('#folderSelect-list')).toBeInViewport();
    await layout(page, width, 'groups');
    await page.keyboard.press('Escape');
    await editDialog(page);
    const input = page.locator('#songEditArtistInput');
    await expect(input).toHaveValue('');
    await expect(input).toHaveAttribute('maxlength', '200');
    await expect(page.locator('#songEditDialog')).toContainText('채널 · Guitar Room');
    await layout(page, width, 'dialog');
    if (width === 390) {
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await layout(page, width, 'dialog-dark');
    }
    await page.locator('#songEditTitleInput').fill('새 제목');
    await input.fill('  새 이름  ');
    await page.locator('#songEditSave').click();
    await expect(page.locator('#songArtist')).toHaveText('새 이름');
    await expect(page.locator('#songTitle')).toHaveText('새 제목');
    expect(patches).toEqual([{ title: '새 제목', artist: '새 이름' }]);
  });
}

test('YT-3c 채널 묶음 소멸, IME·취소·저장·비우기', async ({ page }) => {
  const patches = await open(page);
  const line = page.locator('#songArtist');
  const input = page.locator('#songArtistInput');
  await page.locator('#folderSelect').click();
  await page.locator('#folderSelect-list').getByRole('option', { name: /Guitar Room · 채널/ }).click();
  await expect(page.locator('#folderList li')).toHaveCount(1);
  await line.click();
  await expect(input).toHaveValue('');
  await expect(input).toHaveAttribute('maxlength', '200');
  await input.fill('버릴 값');
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(line).toBeFocused();
  await page.locator('#playerMoreBtn').click();
  await page.getByRole('menuitem', { name: '아티스트 수정' }).click();
  await expect(input).toBeFocused();
  await input.fill('  지미  ');
  await input.press('Enter');
  await expect(line).toHaveText('지미');
  await expect(line).toBeFocused();
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__all');
  await expect(page.locator('#folderList li')).toHaveCount(2);
  await line.click();
  await input.fill('  ');
  await page.locator('#songTitleBtn').click();
  await expect(line).toHaveText('채널 · Guitar Room');
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__all');
  expect(patches).toEqual([{ artist: '지미' }, { artist: '' }]);
});

test('YT-3c 채널·아티스트 없음, 메뉴로 입력, 중복 저장 방지와 실패 복구', async ({ page }) => {
  await open(page, { ...song, channel: '' });
  await expect(page.locator('#songTitleBtn')).toBeVisible();
  await expect(page.locator('#songArtist')).toHaveCount(0);
  await page.locator('#playerMoreBtn').click();
  await page.getByRole('menuitem', { name: '아티스트 수정' }).click();
  const input = page.locator('#songArtistInput');
  await input.fill('새 값');
  const held = [];
  await page.route('**/api/v1/songs/' + song.id, route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    held.push(route);
  });
  await input.press('Enter');
  await expect(input).toHaveJSProperty('readOnly', true);
  await input.press('Enter');
  await expect.poll(() => held.length).toBe(1);
  await held[0].fulfill({ status: 500, json: { code: 'INTERNAL', message: '저장 실패 예시' } });
  await expect(page.locator('#syncState')).toHaveText('저장 실패 예시');
  await expect(input).toHaveValue('새 값');
  await input.press('Enter');
  await expect.poll(() => held.length).toBe(2);
  await held[1].fulfill({ json: { song: { ...song, artist: '새 값' } } });
  await expect(page.locator('#songArtist')).toHaveText('새 값');
  await expect(page.locator('#syncState')).toHaveText('');
});

test('YT-3c 전역 검색 채널 매칭과 TRAILS 목록·상세 표시', async ({ page }) => {
  await open(page, song, '/log.html#songs');
  await page.locator('#songList button', { hasText: song.title }).click();
  await expect(page.locator('#songList')).toContainText('채널 · Guitar Room');
  await page.locator('#navSearchBtn').click();
  await page.locator('#globalSearchInput').fill('guitar room');
  const rows = page.locator('[data-search-group="songs"] a');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: song.title })).toContainText('채널 · Guitar Room');
  await expect(rows.filter({ hasText: other.title })).toContainText(other.artist);
  await page.goto('/log.html?song=' + song.id);
  await expect(page.locator('#detailArtist')).toHaveText('채널 · Guitar Room');
});

test('YT-3c 낮은 창에서 곡 수정 실패·재시도와 변경 없는 저장', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 600 });
  const patches = await open(page, { ...song, artist: '기존 이름' });
  await editDialog(page);
  const input = page.locator('#songEditArtistInput');
  const save = page.locator('#songEditSave');
  await expect(input).toHaveValue('기존 이름');
  await expect(save).toBeInViewport();
  await save.click();
  await expect(input).toHaveCount(0);
  expect(patches).toEqual([]);
  await page.locator('#folderList li button', { hasText: song.title }).click();
  await input.fill('');
  await page.route('**/api/v1/songs/' + song.id, route => route.fulfill({
    status: 403, json: { code: 'FORBIDDEN', message: '수정할 수 없습니다' },
  }), { times: 1 });
  await save.click();
  await expect(page.locator('#songEditDialog')).toContainText('수정할 수 없습니다');
  await expect(input).toHaveValue('');
  await save.click();
  await expect(page.locator('#songArtist')).toHaveText('채널 · Guitar Room');
  expect(patches).toEqual([{ artist: '' }]);
});

for (const status of [200, 500]) {
  test('YT-3c 계정 전환 후 늦은 PATCH 무시 ' + status, async ({ page }) => {
    await open(page);
    let held;
    await page.route('**/api/v1/songs/' + song.id, route => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      held = route;
    });
    await page.locator('#songArtist').click();
    await page.locator('#songArtistInput').fill('A 저장');
    await page.locator('#songArtistInput').press('Enter');
    await expect.poll(() => !!held).toBe(true);
    const id = '00000000-0000-4000-8000-000000000099';
    const b = { ...song, artist: 'B 이름' };
    await page.route('**/api/v1/me', route => route.fulfill({ json: { ...DEFAULT_ME, id } }));
    await page.route('**/api/v1/songs/by-video/**', route => route.fulfill({ json: { song: b } }));
    await page.route('**/api/v1/songs', route => route.fulfill({ json: { songs: [b] } }));
    await page.evaluate(id => {
      const session = { access_token: 'test-b', user: { id } };
      window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
      return window.__supabaseAuthListener('SIGNED_IN', session);
    }, id);
    await expect(page.locator('#songArtist')).toHaveText('B 이름');
    expect(held.request().postDataJSON()).toEqual({ artist: 'A 저장' });
    const done = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith(song.id));
    await held.fulfill({ status, json: status === 200 ? { song: { ...song, artist: 'A 저장' } } : { message: 'A 실패', code: 'INTERNAL' } });
    await (await done).finished();
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(page.locator('#songArtist')).toHaveText('B 이름');
    await expect(page.locator('#syncState')).not.toContainText('A 실패');
  });
}

test('YT-3c 연습 위치 저장이 늦게 끝나도 새 아티스트 유지', async ({ page }) => {
  await open(page);
  await expect(page.locator('#songArtist')).toBeVisible();
  let progress;
  await page.route('**/api/v1/practice/save', r => { progress = r; });
  await page.keyboard.press('s');
  await expect.poll(() => !!progress).toBe(true);
  await page.locator('#songArtist').click();
  await page.locator('#songArtistInput').fill('새 연주자');
  await page.locator('#songArtistInput').press('Enter');
  await expect(page.locator('#songArtist')).toHaveText('새 연주자');
  const done = page.waitForResponse('**/api/v1/practice/save');
  await progress.fulfill({ json: { ok: true } });
  await (await done).finished();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#songArtist')).toHaveText('새 연주자');
});
