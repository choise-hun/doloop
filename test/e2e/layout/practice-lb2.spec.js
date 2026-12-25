// LB-2 E2E (T2-5~T2-7): Smart Paste 일괄 추가 · 곡 카드 소속 폴더 칩 · 아티스트별 가상 폴더
// 명세: 개발산출물/명세/LB_구현명세.md §2.2~§2.5 · 시안 개발산출물/명세/LB_시안.html §1~§3
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES } = require('../support/mock-app');

const CAT_JAZZ = '00000000-0000-4000-8000-000000000301';
const CAT_POP = '00000000-0000-4000-8000-000000000302';
const CAT_ROCK = '00000000-0000-4000-8000-000000000303';
const JSON_OK = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });

const songAt = (i, extra) => ({ ...FIXTURES.longSongs(i + 1)[i], ...extra });

// 입력창에 여러 줄 원문을 붙여 넣는다(브라우저 input은 줄바꿈을 지우므로 paste 이벤트로 원문을 넘긴다)
async function pasteInto(page, selector, text) {
  await page.locator(selector).evaluate((el, raw) => {
    const dt = new DataTransfer();
    dt.setData('text', raw);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

function lb2Mock({ songs, categories, onBatch, auth = 'user' }) {
  const state = { songs: [...songs] };
  return {
    state,
    opts: {
      ...STATES.userData,
      auth,
      songs: state.songs,
      routes: [
        [(url) => url.pathname === '/api/v1/categories', (route) => JSON_OK(route, { categories })],
        [
          (url) => url.pathname === '/api/v1/songs',
          (route) => (route.request().method() === 'GET' ? JSON_OK(route, { songs: state.songs }) : route.fallback()),
        ],
        [
          (url) => url.pathname === '/api/v1/songs/batch',
          (route) => {
            const body = route.request().postDataJSON();
            const result = onBatch(body, state);
            return JSON_OK(route, result);
          },
        ],
      ],
    },
  };
}

test.describe('LB-2 T2-5 Smart Paste', () => {
  test('#urlInput에 3개 URL 붙여넣기 → 모달 미리보기 → 일괄 추가 → 목록 갱신·분류 폴더 열림·칩 표시', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const existing = songAt(0, { title: 'Song 1', categoryIds: [CAT_JAZZ] }); // videoId abcdefghij1
    const batchCalls = [];
    const { opts } = lb2Mock({
      songs: [existing],
      categories: [{ id: CAT_JAZZ, name: 'Jazz', sortOrder: 0, onHome: true, songCount: 1 }],
      onBatch: (body, state) => {
        batchCalls.push(body);
        const created = ['newVideo001', 'newVideo002'].map((videoId, i) => ({
          ...existing,
          id: `00000000-0000-4000-8000-0000000009${i + 1}0`,
          title: `New ${i + 1}`,
          videoId,
          categoryIds: [CAT_JAZZ],
        }));
        state.songs.push(...created);
        return { categoryId: CAT_JAZZ, categoryCreated: false, imported: 2, alreadyInLibrary: 1, skippedLimit: 0, songs: created };
      },
    });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await expect(page.locator('#folderList li')).toHaveCount(1);
    // type="url"이면 여러 URL 제출이 네이티브 검증에 막힌다
    await page.locator('#libBtn').click();
    await expect(page.locator('#urlInput')).toHaveAttribute('type', 'text');

    await pasteInto(
      page,
      '#urlInput',
      'https://www.youtube.com/watch?v=abcdefghij1\nhttps://youtu.be/newVideo001, https://youtube.com/shorts/newVideo002\nhttps://youtu.be/newVideo001'
    );
    const modal = page.locator('#smartPasteModal');
    await expect(modal).toBeVisible();
    await expect(page.locator('#urlInput')).toHaveValue('');
    await expect(modal.locator('[data-chip="detected"]')).toHaveText('감지됨 3곡');
    await expect(modal.locator('[data-chip="new"]')).toHaveText('신규 등록 2곡');
    await expect(modal.locator('[data-chip="dup"]')).toHaveText('이미 보관함 1곡');
    await expect(modal.locator('[data-chip="skip"]')).toHaveCount(0);
    await expect(modal.locator('#smartPasteList [data-state="dup"]')).toHaveAttribute('data-video-id', 'abcdefghij1');
    // 기존 분류가 있으면 "기존 분류에 추가"가 기본, 분류 칸(무료 2)이 남아 새 분류도 고를 수 있다
    await expect(modal.locator('#smartPasteCatExisting')).toBeChecked();
    await expect(modal.locator('#smartPasteCatNew')).toBeEnabled();
    await expect(modal.locator('#smartPasteSubmit')).toHaveText('2곡 일괄 추가');
    await expect(modal.locator('#smartPasteSubmit')).toHaveAttribute('data-primary-cta', 'true');

    await modal.locator('#smartPasteSubmit').click();
    await expect(modal).toHaveCount(0);
    expect(batchCalls).toEqual([{ videoIds: ['abcdefghij1', 'newVideo001', 'newVideo002'], categoryId: CAT_JAZZ }]);
    await expect(page.locator('#syncState')).toHaveText('2곡 추가됨 (기존 1곡, 한도 건너뜀 0곡)');
    await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', CAT_JAZZ);
    await expect(page.locator('#folderList li')).toHaveCount(3);
    await expect(page.locator('#folderList [data-cat-badge]')).toHaveText(['Jazz', 'Jazz', 'Jazz']);
  });

  test('새 분류 만들기는 이름을 넣어야 제출되고, 여러 URL을 공백으로 입력해 제출해도 모달이 열린다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const batchCalls = [];
    const { opts } = lb2Mock({
      songs: [],
      categories: [],
      onBatch: (body) => {
        batchCalls.push(body);
        return { categoryId: CAT_POP, categoryCreated: true, imported: 2, alreadyInLibrary: 0, skippedLimit: 0, songs: [] };
      },
    });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await page.locator('#libBtn').click();
    await page.locator('#urlInput').fill('https://youtu.be/newVideo001 https://youtu.be/newVideo002');
    await page.locator('#urlInput').press('Enter');
    const modal = page.locator('#smartPasteModal');
    await expect(modal).toBeVisible();
    // 분류가 없으면 "기존 분류" 선택지가 없고 "분류 지정 안 함"이 기본
    await expect(modal.locator('#smartPasteCatExisting')).toHaveCount(0);
    await expect(modal.locator('#smartPasteCatNone')).toBeChecked();
    await modal.locator('#smartPasteCatNew').check();
    await expect(modal.locator('#smartPasteSubmit')).toBeDisabled();
    await modal.locator('#smartPasteCatName').fill('  Pop  ');
    await expect(modal.locator('#smartPasteSubmit')).toBeEnabled();
    // 390px: 푸터 두 버튼이 겹치지 않고 터치 높이 44px 이상
    const [cancel, submit] = await Promise.all([
      modal.locator('#smartPasteCancel').boundingBox(),
      modal.locator('#smartPasteSubmit').boundingBox(),
    ]);
    expect(cancel.height).toBeGreaterThanOrEqual(44);
    expect(submit.height).toBeGreaterThanOrEqual(44);
    expect(cancel.x + cancel.width <= submit.x || submit.y >= cancel.y + cancel.height).toBe(true);
    await modal.locator('#smartPasteSubmit').click();
    await expect(modal).toHaveCount(0);
    expect(batchCalls).toEqual([{ videoIds: ['newVideo001', 'newVideo002'], newCategory: true, categoryName: 'Pop' }]);
  });

  test('곡 한도 초과분은 미리보기에서 건너뜀으로 표시, Esc로 닫으면 요청 0건', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    let batchCount = 0;
    // 무료 한도 10곡 중 9곡 사용 → 신규 1곡만 들어간다
    const songs = FIXTURES.longSongs(9).map((s) => ({ ...s, categoryIds: [] }));
    const { opts } = lb2Mock({ songs, categories: [], onBatch: () => { batchCount++; return {}; } });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await expect(page.locator('#folderList li')).toHaveCount(9);
    await page.locator('#libBtn').click();
    await pasteInto(page, '#urlInput', 'https://youtu.be/newVideo001\nhttps://youtu.be/newVideo002\nhttps://youtu.be/newVideo003');
    const modal = page.locator('#smartPasteModal');
    await expect(modal.locator('[data-chip="new"]')).toHaveText('신규 등록 1곡');
    await expect(modal.locator('[data-chip="skip"]')).toHaveText('한도 초과 건너뜀 2곡 (남은 칸 1)');
    await expect(modal.locator('#smartPasteList [data-state="skip"]')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    expect(batchCount).toBe(0);
  });

  test('비로그인: 붙여넣기 하면 로그인 안내만 보이고 API 호출 0건', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const batchRequests = [];
    page.on('request', (req) => {
      if (new URL(req.url()).pathname === '/api/v1/songs/batch') batchRequests.push(req.url());
    });
    await mockApp(page, STATES.guest);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await page.locator('#libBtn').click();
    await pasteInto(page, '#urlInput', 'https://youtu.be/newVideo001\nhttps://youtu.be/newVideo002');
    const modal = page.locator('#smartPasteModal');
    await expect(modal.locator('#smartPasteLoginReq')).toHaveText('여러 곡을 일괄 추가하려면 로그인해 주세요.');
    await expect(modal.locator('#smartPasteSubmit')).toHaveCount(0);
    await modal.locator('#smartPasteCancel').click();
    await expect(modal).toHaveCount(0);
    expect(batchRequests).toEqual([]);
  });

  test('단일 영상 URL 붙여넣기는 가로채지 않는다(기존 입력 흐름 유지)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { opts } = lb2Mock({ songs: [], categories: [], onBatch: () => ({}) });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await page.locator('#libBtn').click();
    await page.locator('#urlInput').focus();
    await pasteInto(page, '#urlInput', 'https://youtu.be/newVideo001');
    await expect(page.locator('#smartPasteModal')).toHaveCount(0);
  });
});

for (const width of [390, 1280]) {
  test(`LB-2 T2-6 ${width}: 3개 분류 소속 곡 카드 — 칩 2개 + "+1", 카드 밖으로 넘치지 않음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const cats = [
      { id: CAT_JAZZ, name: '어쿠스틱 핑거스타일 연습 모음', sortOrder: 0, onHome: true, songCount: 1 },
      { id: CAT_POP, name: '존 메이어', sortOrder: 1, onHome: true, songCount: 1 },
      { id: CAT_ROCK, name: 'Rock', sortOrder: 2, onHome: true, songCount: 1 },
    ];
    const songs = [
      songAt(0, { title: 'Neon', categoryIds: [CAT_ROCK, CAT_POP, CAT_JAZZ] }),
      songAt(1, { title: 'Autumn Leaves', categoryIds: [] }),
    ];
    const { opts } = lb2Mock({ songs, categories: cats, onBatch: () => ({}) });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    const first = page.locator('#folderList li').first();
    // 분류 정렬 순서로 앞 2개 + 나머지 개수
    await expect(first.locator('[data-cat-badge]')).toHaveText(['어쿠스틱 핑거스타일 연습 모음', '존 메이어']);
    await expect(first.locator('[data-cat-badge-more]')).toHaveText('+1');
    // 미분류 곡은 칩 줄이 없다
    await expect(page.locator('#folderList li').nth(1).locator('[data-song-cats]')).toHaveCount(0);
    const geo = await first.evaluate((li) => {
      const btn = li.querySelector('button').getBoundingClientRect();
      const chips = [...li.querySelectorAll('[data-cat-badge], [data-cat-badge-more]')].map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, font: getComputedStyle(el).fontSize, radius: getComputedStyle(el).borderTopLeftRadius };
      });
      return { btn: { left: btn.left, right: btn.right, bottom: btn.bottom }, chips, hScroll: document.documentElement.scrollWidth > window.innerWidth };
    });
    expect(geo.hScroll).toBe(false);
    for (const c of geo.chips) {
      expect(c.left).toBeGreaterThanOrEqual(geo.btn.left);
      expect(c.right).toBeLessThanOrEqual(geo.btn.right + 0.5);
      expect(c.bottom).toBeLessThanOrEqual(geo.btn.bottom + 0.5);
      expect(c.font).toBe('12px');
      expect(c.radius).toBe('3px');
    }
  });
}

test('LB-2 T2-7: 폴더 선택기 아티스트별 그룹 — 그 아티스트 곡만, 수정 중에도 드래그 핸들 없음', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const songs = [
    songAt(0, { title: 'Neon', artist: 'John Mayer', categoryIds: [] }),
    songAt(1, { title: 'Adele 1', artist: 'Adele', categoryIds: [] }),
    songAt(2, { title: 'Gravity', artist: ' john mayer ', categoryIds: [] }),
    songAt(3, { title: 'No artist', artist: '', categoryIds: [] }),
  ];
  const { opts } = lb2Mock({ songs, categories: [], onBatch: () => ({}) });
  await mockApp(page, opts);
  await page.goto('/practice.html', { waitUntil: 'load' });
  await expect(page.locator('#folderList li')).toHaveCount(4);
  // 전체 곡에서는 수정 모드 드래그 핸들이 보인다(대조군)
  await page.locator('#folderEditBtn').click();
  await expect(page.locator('#folderList [data-drag-id]')).toHaveCount(4);

  await page.locator('#folderSelect').click();
  const list = page.locator('#folderSelect-list');
  await expect(list.locator('[data-group-head]')).toHaveText(['내 보관함', '아티스트별']);
  await expect(list.locator('[role="option"]')).toHaveText([
    /전체 곡/, /미분류/, /John Mayer\s*2곡/, /Adele\s*1곡/, /아티스트 미지정\s*1곡/,
  ]);
  // 키보드 ↓ 이동은 머리글을 건너뛰고 항목만 고른다. 마우스가 목록 위에 남아 활성 항목을 바꾸지 않게 치운다
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.locator('#folderSelect').focus();
  await page.keyboard.press('ArrowDown'); // 열기(활성 = 전체 곡)
  await expect(list).toBeVisible();
  await page.keyboard.press('ArrowDown'); // 미분류
  await page.keyboard.press('ArrowDown'); // John Mayer (머리글 건너뜀)
  await page.keyboard.press('Enter');
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__artist:john mayer');
  await expect(page.locator('#folderList li')).toHaveCount(2);
  await expect(page.locator('#folderList li .t')).toHaveText([/Neon/, /Gravity/]);
  await expect(page.locator('#folderCount')).toContainText('2곡');
  await expect(page.locator('#folderList [data-drag-id]')).toHaveCount(0);

  // 미지정 그룹
  await page.locator('#folderSelect').click();
  await page.locator('#folderSelect-list [data-value="__artist:"]').click();
  await expect(page.locator('#folderList li .t')).toHaveText([/No artist/]);
});

test('LB-2 3-P: 아티스트 폴더에서 제목 일괄 정리를 열면 해당 곡만 표시된다', async ({ page }) => {
  const songs = [
    songAt(0, { title: 'Neon', artist: 'John Mayer' }),
    songAt(1, { title: 'Hello', artist: 'Adele' }),
    songAt(2, { title: 'Gravity', artist: ' john mayer ' }),
  ];
  const { opts } = lb2Mock({ songs, categories: [], onBatch: () => ({}) });
  await mockApp(page, opts);
  await page.goto('/practice.html', { waitUntil: 'load' });
  await expect(page.locator('#folderList li')).toHaveCount(3);
  await page.locator('#folderSelect').click();
  await page.locator('#folderSelect-list').getByRole('option', { name: /John Mayer/ }).click();
  await page.locator('#libBtn').click();
  await page.locator('#libEditBtn').click();
  await page.locator('#libBulkTitleBtn').click();

  const modal = page.locator('#bulkTitleDialog');
  await expect(modal.getByRole('checkbox')).toHaveCount(2);
  await expect(modal.getByRole('checkbox', { name: 'Neon' })).toBeChecked();
  await expect(modal.getByRole('checkbox', { name: 'Gravity' })).toBeChecked();
  await expect(modal.locator('#bulkScopeSelect')).toHaveText('John Mayer');
  await modal.locator('#bulkScopeSelect').click();
  await page.locator('#bulkScopeSelect-list').getByRole('option', { name: 'Adele' }).click();
  await expect(modal.getByRole('checkbox')).toHaveCount(1);
  await expect(modal.getByRole('checkbox', { name: 'Hello' })).toBeChecked();
});

test('LB-2 3-P: Smart Paste 미리보기에서 역방향 Tab이 모달 안에서 순환한다', async ({ page }) => {
  const { opts } = lb2Mock({ songs: [], categories: [], onBatch: () => ({}) });
  await mockApp(page, opts);
  await page.goto('/practice.html', { waitUntil: 'load' });
  await page.locator('#libBtn').click();
  await page.locator('#urlInput').focus();
  await pasteInto(page, '#urlInput', 'https://youtu.be/newVideo001\nhttps://youtu.be/newVideo002');

  const list = page.locator('#smartPasteList');
  await list.focus();
  await expect(list).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#smartPasteSubmit')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(list).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#smartPasteCatNone')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(list).toBeFocused();
});

test('LB-2 3-P: Smart Paste 직후 현재 곡 분류를 바꿔도 일괄 추가 소속이 유지된다', async ({ page }) => {
  const current = songAt(0, { mediaType: 'youtube', categoryIds: [], a: 12 });
  const { opts } = lb2Mock({
    songs: [current],
    categories: [
      { id: CAT_JAZZ, name: 'Jazz', sortOrder: 0, onHome: true, songCount: 0 },
      { id: CAT_POP, name: 'Pop', sortOrder: 1, onHome: true, songCount: 0 },
    ],
    onBatch: (body, state) => {
      state.songs[0] = { ...current, categoryIds: [body.categoryId], title: 'Title from batch response' };
      const added = songAt(1, { mediaType: 'youtube', categoryIds: [body.categoryId] });
      state.songs.push(added);
      return { categoryId: body.categoryId, categoryCreated: false, imported: 1, alreadyInLibrary: 1, skippedLimit: 0, songs: [state.songs[0], added] };
    },
  });
  await mockApp(page, opts);
  const currentPath = `/api/v1/songs/${current.id}`;
  await page.route((url) => url.pathname === currentPath, (route) =>
    route.request().method() === 'PATCH'
      ? JSON_OK(route, { song: { ...current, ...route.request().postDataJSON() } })
      : route.fallback()
  );
  await page.goto(`/practice.html?v=${current.videoId}`, { waitUntil: 'load' });
  await expect(page.locator('#songTitleBtn')).toBeVisible();
  await expect(page.locator('#folderList li')).toHaveCount(1);
  await page.locator('#libBtn').click();
  await expect(page.locator('#urlInput')).toBeVisible();
  await pasteInto(page, '#urlInput', `https://youtu.be/${current.videoId}\nhttps://youtu.be/abcdefghij2`);
  await page.locator('#smartPasteSubmit').click();
  await expect(page.locator('#smartPasteModal')).toHaveCount(0);

  await expect(page.locator('#songTitle')).toHaveText(current.title);
  await page.locator('#playerMoreBtn').click();
  await page.locator('#songCatBtn').click();
  const popup = page.locator('#songCatPop');
  await expect(popup.getByRole('checkbox', { name: 'Jazz' })).toBeChecked();
  const patch = page.waitForRequest((req) => req.method() === 'PATCH' && new URL(req.url()).pathname === currentPath);
  await popup.getByRole('checkbox', { name: 'Pop' }).check();
  expect((await patch).postDataJSON()).toEqual({ categoryIds: [CAT_JAZZ, CAT_POP] });
});
