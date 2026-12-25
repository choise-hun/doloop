// UR2-1 상단 우측 통합 내비(업로드 메뉴·전역 검색·계정 메뉴·곡 추가·NOTES ?action=upload)
// 명세 개발산출물/명세/UR2_구현명세.md §3·§7, 화면계약_내비_PLAYER.md §9
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, DEFAULT_ME } = require('./support/mock-app');
const { scorePdf, scoreServer, meScores } = require('./support/score');

const SONG = (i, title, artist = 'Artist') => ({
  id: `00000000-0000-4000-8000-0000000005${String(i).padStart(2, '0')}`,
  title, artist, status: '연습 중', statusCode: 'practicing', videoId: `vidautumn${String(i).padStart(2, '0')}`,
  pos: 0, a: null, b: null, rate: 1, lastDate: null, memo: '', totalSeconds: 0, resumeUrl: '',
});
const SONGS = [SONG(1, 'Autumn Leaves', 'Kosma'), SONG(2, 'Blue Bossa', 'Dorham'), SONG(3, 'Fly Me', 'Autumn Trio')];
const DOCS = [
  { id: '00000000-0000-4000-8000-000000000601', kind: 'document', title: 'Autumn 코드 정리', folderId: null, rev: 1, fileCount: 1,
    firstFile: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
  { id: '00000000-0000-4000-8000-000000000602', kind: 'block', title: 'Scale notes', folderId: null, rev: 1, fileCount: 0,
    firstFile: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
];
const FOLDER = (id, title) => ({
  folder: {
    id, kind: 'user_folder', title, titleI18n: { ko: title }, descriptionI18n: {}, month: null,
    owner: { id: DEFAULT_ME.id, publicName: 'Curator', isCreator: false, creatorBadge: null },
    itemCount: 3, coverVideoId: null, coverVideoIds: [], artists: [], likeCount: 0, likedByMe: false, cloneCount: 0,
  },
  matchedTrackCount: 1,
  firstMatchedTrackTitle: 'Autumn Leaves (live)',
});
const FOLDER_ID = '00000000-0000-4000-8000-000000000701';

/** 로그인 상태로 연다. community(q, route)로 커뮤니티 검색 응답을 바꿀 수 있다 */
async function openUser(page, { path = '/privacy.html', width = 1280, me, songs = SONGS, community, extra = [], calls } = {}) {
  await page.setViewportSize({ width, height: 800 });
  const log = calls || { songsGet: 0, docsGet: 0, community: [] };
  await mockApp(page, {
    ...STATES.user, songs, me,
    routes: [
      [(url) => url.pathname === '/api/v1/songs' , (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        log.songsGet += 1;
        return route.fulfill({ json: { songs } });
      }],
      [(url) => url.pathname === '/api/v1/note-docs', (route) => { log.docsGet += 1; return route.fulfill({ json: { docs: DOCS } }); }],
      [(url) => url.pathname === '/api/v1/community/folders/search', (route) => {
        const q = new URL(route.request().url()).searchParams.get('q');
        log.community.push(q);
        if (community) return community(q, route);
        return route.fulfill({ json: { results: /autumn/i.test(q) ? [FOLDER(FOLDER_ID, 'Autumn Jazz Picks')] : [], next: null } });
      }],
      ...extra,
    ],
  });
  await page.goto(path, { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await expect(page.locator('#navAuth')).toHaveAttribute('data-auth-state', 'signed-in');
  return log;
}

const PANELS = ['#globalSearch', '#navProfileMenu'];
async function visiblePanels(page) {
  const out = [];
  for (const sel of PANELS) if (await page.locator(sel).isVisible()) out.push(sel);
  return out;
}

// ---------------------------------------------------------------------------
// 상단 바 · 계정 메뉴
// ---------------------------------------------------------------------------
test('UR2N-02 user 1280 상단 우측 순서·이름, 톱니 링크 없음', async ({ page }) => {
  await openUser(page);
  const ids = ['#navSearchBtn', '#navAuth'];
  const xs = [];
  for (const id of ids) xs.push((await page.locator(id).boundingBox()).x);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  await expect(page.locator('nav.site-nav .links > a[href="settings.html"]')).toHaveCount(0);
  // DC-1(K10): 업로드는 상단 바가 아니라 계정 메뉴 안에 있다
  await expect(page.locator('#navUploadBtn')).toHaveCount(0);
  await expect(page.locator('#navSearchBtn')).toHaveAccessibleName('곡·노트 검색');
  await expect(page.locator('#navAuth')).toHaveAccessibleName('계정 메뉴 (a@example.com)');
  await expect(page.locator('#navAuth')).toHaveText('');
  await expect(page.locator('#navAuth svg[aria-hidden="true"]')).toBeVisible();
});

test('UR2N-04 계정 메뉴 열기 → ↓ 이동 → Esc 닫기·포커스 복귀', async ({ page }) => {
  await openUser(page);
  const trigger = page.locator('#navAuth');
  await trigger.click();
  await expect(page.locator('#navProfileMenu')).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#navProfileName')).toHaveText('Tester');
  await expect(page.locator('#navProfileEmail')).toHaveText('a@example.com');
  await expect(page.locator('#navUploadNotebook')).toBeFocused();
  for (const id of ['#navUploadSong', '#navMenuAccount', '#navMenuActivity']) {
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(id)).toBeFocused();
  }
  await page.keyboard.press('End');
  await expect(page.locator('#navMenuLogout')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#navProfileMenu')).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

test('UR2N-05 계정 메뉴 항목 href, owner만 운영자 관리', async ({ page }) => {
  await openUser(page);
  await page.locator('#navAuth').click();
  await expect(page.locator('#navMenuAccount')).toHaveAttribute('href', 'settings.html#account');
  await expect(page.locator('#navMenuActivity')).toHaveAttribute('href', 'profile.html');
  await expect(page.locator('#navMenuSettings')).toHaveAttribute('href', 'settings.html');
  await expect(page.locator('#navMenuOps')).toHaveCount(0);
});

test('UR2N-05 owner 계정 메뉴에 운영자 관리', async ({ page }) => {
  await openUser(page, { me: { role: 'owner' } });
  await page.locator('#navAuth').click();
  await expect(page.locator('#navMenuOps')).toHaveAttribute('href', 'community.html#ops');
  await expect(page.locator('#navMenuOps')).toHaveText('운영자 관리');
});

test('UR2N-07 로그아웃 성공 → LOGIN·포커스', async ({ page }) => {
  await openUser(page);
  await page.locator('#navAuth').click();
  await page.locator('#navMenuLogout').click();
  const navAuth = page.locator('#navAuth');
  await expect(navAuth).toHaveAttribute('data-auth-state', 'signed-out');
  await expect(navAuth).toHaveText('LOGIN');
  await expect(navAuth).toBeFocused();
  await expect(page.locator('#navProfileMenu, #navSearchBtn')).toHaveCount(0);
  await expect(page.locator('nav.site-nav .links > a[href="settings.html"]')).toBeVisible();
});

test('UR2N-07 FEED(계정마다 다시 그리는 화면)에서도 로그아웃 뒤 LOGIN으로 포커스', async ({ page }) => {
  await openUser(page, { path: '/community.html', me: { publicName: 'Guitar' } });
  await page.locator('#navAuth').click();
  await page.locator('#navMenuLogout').click();
  const navAuth = page.locator('#navAuth');
  await expect(navAuth).toHaveAttribute('data-auth-state', 'signed-out');
  await expect(navAuth).toBeFocused();
});

test('UR2N-09 상단 팝오버는 언제나 하나만, 바깥 누름으로 닫힘', async ({ page }) => {
  await openUser(page);
  await page.locator('#navSearchBtn').click();
  expect(await visiblePanels(page)).toEqual(['#globalSearch']);
  await page.locator('#navAuth').click();
  expect(await visiblePanels(page)).toEqual(['#navProfileMenu']);
  await page.mouse.click(640, 600);
  await expect.poll(() => visiblePanels(page)).toEqual([]);
});

// ---------------------------------------------------------------------------
// 전역 검색
// ---------------------------------------------------------------------------
test('UR2S-03 검색어 → 세 묶음·링크·건수', async ({ page }) => {
  await openUser(page);
  await page.locator('#navSearchBtn').click();
  await expect(page.locator('#globalSearchInput')).toBeFocused();
  await expect(page.locator('#globalSearchStatus')).toHaveText('곡·노트북·커뮤니티를 한 번에 찾아요');
  await page.locator('#globalSearchInput').fill('autumn');
  await expect(page.locator('#globalSearchStatus')).toHaveText('4건 찾음');
  const groups = page.locator('#globalSearch [data-search-group]');
  await expect(groups).toHaveCount(3);
  expect(await groups.evaluateAll((els) => els.map((e) => e.getAttribute('data-search-group')))).toEqual(['songs', 'community', 'notes']);
  const songs = page.locator('[data-search-group="songs"] a');
  // 제목이 검색어로 시작하는 곡 먼저, 아티스트만 맞는 곡은 다음
  await expect(songs).toHaveCount(2);
  await expect(songs.nth(0)).toHaveAttribute('href', 'practice.html?v=vidautumn01');
  await expect(songs.nth(1)).toHaveAttribute('href', 'practice.html?v=vidautumn03');
  await expect(page.locator('[data-search-group="community"] a')).toHaveAttribute('href', `community.html#folder=${FOLDER_ID}`);
  await expect(page.locator('[data-search-group="community"] a')).toContainText('Autumn Leaves (live)');
  await expect(page.locator('[data-search-group="notes"] a')).toHaveAttribute('href', `note.html?doc=${DOCS[0].id}`);
  await expect(page.locator('[data-search-group="notes"] h3')).toHaveText('노트북');
});

test('UR2S-04 FEED에서 검색하면 커뮤니티 묶음이 맨 위', async ({ page }) => {
  await openUser(page, { path: '/community.html', me: { publicName: 'Guitar' } });
  await page.locator('#navSearchBtn').click();
  await page.locator('#globalSearchInput').fill('autumn');
  await expect(page.locator('#globalSearchStatus')).toHaveText('4건 찾음');
  await expect(page.locator('#globalSearch [data-search-group]').first()).toHaveAttribute('data-search-group', 'community');
});

test('UR2S-05 빠른 입력: 늦은 이전 응답은 끊기고 마지막 검색어 결과만', async ({ page }) => {
  let releaseFirst;
  const firstHeld = new Promise((r) => { releaseFirst = r; });
  const aborted = [];
  page.on('requestfailed', (req) => {
    if (req.url().includes('/community/folders/search')) aborted.push(new URL(req.url()).searchParams.get('q'));
  });
  const calls = { songsGet: 0, docsGet: 0, community: [] };
  await openUser(page, {
    calls,
    community: async (q, route) => {
      if (q === 'au') {
        await firstHeld;
        return route.fulfill({ json: { results: [FOLDER('00000000-0000-4000-8000-000000000799', 'STALE au')], next: null } }).catch(() => {});
      }
      return route.fulfill({ json: { results: [FOLDER(FOLDER_ID, 'Autumn Jazz Picks')], next: null } });
    },
  });
  await page.locator('#navSearchBtn').click();
  const input = page.locator('#globalSearchInput');
  await input.fill('a');
  await input.fill('au');
  // 'au' 요청이 나가 응답을 붙잡고 있는 동안 다음 글자를 친다
  await expect.poll(() => calls.community).toContain('au');
  await input.fill('aut');
  await expect(page.locator('#globalSearchStatus')).toHaveText(/건 찾음/);
  releaseFirst();
  await expect(page.locator('[data-search-group="community"] a')).toContainText('Autumn Jazz Picks');
  await expect(page.locator('#globalSearch')).not.toContainText('STALE au');
  await expect.poll(() => aborted).toContain('au');
});

test('UR2S-06 커뮤니티 실패는 그 묶음만, 다시 시도로 채움', async ({ page }) => {
  let fail = true;
  await openUser(page, {
    community: (q, route) => (fail
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: { results: [FOLDER(FOLDER_ID, 'Autumn Jazz Picks')], next: null } })),
  });
  await page.locator('#navSearchBtn').click();
  await page.locator('#globalSearchInput').fill('autumn');
  const community = page.locator('[data-search-group="community"]');
  await expect(community).toContainText('불러오지 못했어요');
  await expect(page.locator('[data-search-group="songs"] a')).toHaveCount(2);
  await expect(page.locator('[data-search-group="notes"] a')).toHaveCount(1);
  await expect(page.locator('#globalSearchStatus')).toHaveText('3건 찾음');
  fail = false;
  await community.getByRole('button', { name: '다시 시도' }).click();
  await expect(community.locator('a')).toHaveAttribute('href', `community.html#folder=${FOLDER_ID}`);
  await expect(page.locator('#globalSearchStatus')).toHaveText('4건 찾음');
});

test('UR2S-07 결과 0건 / 빈 검색어', async ({ page }) => {
  await openUser(page);
  await page.locator('#navSearchBtn').click();
  await page.locator('#globalSearchInput').fill('zzzz');
  await expect(page.locator('#globalSearchStatus')).toHaveText("'zzzz'에 맞는 결과가 없어요");
  await expect(page.locator('#globalSearch [data-search-group]')).toHaveCount(0);
  await page.locator('#globalSearchInput').fill('');
  await expect(page.locator('#globalSearchStatus')).toHaveText('곡·노트북·커뮤니티를 한 번에 찾아요');
});

test('UR2S-08 Esc·바깥 누름으로 닫힘, 다시 열면 빈 검색어·목록 다시 받음', async ({ page }) => {
  const calls = { songsGet: 0, docsGet: 0, community: [] };
  await openUser(page, { calls });
  await page.locator('#navSearchBtn').click();
  await page.locator('#globalSearchInput').fill('autumn');
  await expect(page.locator('#globalSearchStatus')).toHaveText('4건 찾음');
  const before = calls.songsGet;
  await page.keyboard.press('Escape');
  await expect(page.locator('#globalSearch')).toHaveCount(0);
  await expect(page.locator('#navSearchBtn')).toBeFocused();
  await page.locator('#navSearchBtn').click();
  await expect(page.locator('#globalSearchInput')).toHaveValue('');
  await page.locator('#globalSearchInput').fill('blue');
  await expect(page.locator('#globalSearchStatus')).toHaveText('1건 찾음');
  expect(calls.songsGet).toBe(before + 1);
  await page.mouse.click(640, 600);
  await expect(page.locator('#globalSearch')).toHaveCount(0);
});

test('UR2S-09 검색 중 로그아웃(세션 변경)이면 늦은 응답을 그리지 않는다', async ({ page }) => {
  let release;
  const held = new Promise((r) => { release = r; });
  let settled = false;
  const calls = { songsGet: 0, docsGet: 0, community: [] };
  await openUser(page, {
    calls,
    community: async (q, route) => {
      await held;
      await route.fulfill({ json: { results: [FOLDER(FOLDER_ID, 'Late Folder')], next: null } }).catch(() => {});
      settled = true;
    },
  });
  await page.locator('#navSearchBtn').click();
  await page.locator('#globalSearchInput').fill('autumn');
  await expect.poll(() => calls.community.length).toBeGreaterThan(0);
  await page.evaluate(() => window.__supabaseAuthListener('SIGNED_OUT', null));
  await expect(page.locator('#navAuth')).toHaveAttribute('data-auth-state', 'signed-out');
  release();
  await expect.poll(() => settled).toBe(true);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.getByText('Late Folder')).toHaveCount(0);
  await expect(page.locator('#globalSearch')).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 곡 추가 모달
// ---------------------------------------------------------------------------
async function openAddSong(page) {
  await page.locator('#navAuth').click();
  await expect(page.locator('#navProfileMenu')).toBeVisible();
  await expect(page.locator('#navUploadNotebook')).toBeFocused();
  await expect(page.locator('#navUploadNotebook')).toHaveAttribute('href', 'notes.html?action=upload');
  await page.locator('#navUploadSong').click();
  await expect(page.locator('#addSongDialog')).toBeVisible();
  await expect(page.locator('#addSongUrl')).toBeFocused();
}

function countPosts(page) {
  const posts = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/v1/songs') posts.push(req.postDataJSON());
  });
  return posts;
}

test('UR2A-01 링크 제출 → POST 1회 → PLAYER 이동', async ({ page }) => {
  await openUser(page);
  const posts = countPosts(page);
  await openAddSong(page);
  await expect(page.locator('#addSongSubmit')).toBeDisabled();
  await page.locator('#addSongUrl').fill('https://www.youtube.com/watch?v=abcdefghij1');
  await page.locator('#addSongSubmit').click();
  await page.waitForURL(/practice\.html\?v=abcdefghij1/);
  expect(posts).toHaveLength(1);
  expect(posts[0].videoId).toBe('abcdefghij1');
});

test('UR2A-02 잘못된 링크·재생목록·여러 링크는 오류, POST 0', async ({ page }) => {
  await openUser(page);
  const posts = countPosts(page);
  await openAddSong(page);
  for (const bad of [
    'not a link',
    'https://www.youtube.com/watch?v=abcdefghij1&list=PLabcdef',
    'https://youtu.be/abcdefghij1 https://youtu.be/abcdefghij2',
  ]) {
    await page.locator('#addSongUrl').fill(bad);
    await page.locator('#addSongSubmit').click();
    await expect(page.locator('#addSongErr')).toHaveText('유튜브 영상 링크 1개를 넣어 주세요');
    await expect(page.locator('#addSongUrl')).toHaveValue(bad);
  }
  expect(posts).toHaveLength(0);
});

test('UR2A-03 느린 POST에 두 번 제출해도 1회', async ({ page }) => {
  let release;
  const held = new Promise((r) => { release = r; });
  await openUser(page, { extra: [[(url) => url.pathname === '/api/v1/songs', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await held;
    return route.fulfill({ status: 201, json: { song: SONGS[0], created: true } });
  }]] });
  const posts = countPosts(page);
  await openAddSong(page);
  await page.locator('#addSongUrl').fill('https://youtu.be/abcdefghij1');
  await page.locator('#addSongUrl').press('Enter');
  await expect(page.locator('#addSongSubmit')).toBeDisabled();
  await expect(page.locator('#addSongSubmit')).toHaveText('추가하는 중…');
  await page.locator('#addSongDialog form').evaluate((f) => f.requestSubmit());
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(posts).toHaveLength(1);
  release();
  await page.waitForURL(/practice\.html\?v=abcdefghij1/);
});

test('UR2A-04 POST 실패는 모달 유지·서버 문구·입력 유지', async ({ page }) => {
  await openUser(page, { extra: [[(url) => url.pathname === '/api/v1/songs', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    return route.fulfill({ status: 403, json: { code: 'SONG_LIMIT', message: '무료 계정은 곡을 10개까지 저장할 수 있어요.' } });
  }]] });
  await openAddSong(page);
  await page.locator('#addSongUrl').fill('https://youtu.be/abcdefghij1');
  await page.locator('#addSongSubmit').click();
  await expect(page.locator('#addSongErr')).toHaveText('무료 계정은 곡을 10개까지 저장할 수 있어요.');
  await expect(page.locator('#addSongDialog')).toBeVisible();
  await expect(page.locator('#addSongUrl')).toHaveValue('https://youtu.be/abcdefghij1');
  await expect(page.locator('#addSongSubmit')).toBeEnabled();
});

test('UR2A-05 무료 계정은 TAB 탭 잠금', async ({ page }) => {
  await openUser(page, { me: meScores(false) });
  await openAddSong(page);
  const tab = page.locator('#addSongTabScore');
  await expect(tab).toHaveAttribute('aria-disabled', 'true');
  await expect(tab).toHaveAttribute('title', /.+/);
  await tab.click({ force: true });
  await expect(page.locator('#addSongTabLink')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#addSongFile')).toHaveCount(0);
});

test('UR2A-05 TAB 탭 PDF 올리기 → 진행 문구 → PLAYER SCORES 이동', async ({ page }) => {
  const server = scoreServer();
  await openUser(page, { me: meScores(true), extra: [
    [(url) => url.hostname === 'fonts.googleapis.com', (route) => route.fulfill({ contentType: 'text/css', body: '' })],
    ...server.routes,
  ] });
  await openAddSong(page);
  await page.locator('#addSongTabScore').click();
  await expect(page.locator('#addSongTabScore')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#addSongSubmit')).toBeDisabled();
  await page.locator('#addSongFile').setInputFiles({ name: 'sample.pdf', mimeType: 'application/pdf', buffer: scorePdf() });
  await expect(page.locator('#addSongFileName')).toHaveText('sample.pdf');
  await page.locator('#addSongSubmit').click();
  await page.waitForURL(/practice\.html\?view=score&score=[0-9a-f-]+/, { timeout: 20000 });
});

test('UR2A-06 파일 선택 창 취소(cancel 버블링)는 모달을 닫지 않는다', async ({ page }) => {
  await openUser(page, { me: meScores(true) });
  await openAddSong(page);
  await page.locator('#addSongUrl').fill('https://youtu.be/abcdefghij1');
  await page.locator('#addSongTabScore').click();
  await page.locator('#addSongFile').dispatchEvent('cancel', { bubbles: true });
  await expect(page.locator('#addSongDialog')).toBeVisible();
  await page.locator('#addSongTabLink').click();
  await expect(page.locator('#addSongUrl')).toHaveValue('https://youtu.be/abcdefghij1');
});

test('UR2A-07 Esc·X로 닫힘·포커스 복귀, 배경 누름은 닫지 않음', async ({ page }) => {
  await openUser(page);
  await openAddSong(page);
  await page.locator('#addSongUrl').fill('https://youtu.be/abcdefghij1');
  await page.mouse.click(10, 10);
  await expect(page.locator('#addSongDialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#addSongDialog')).toHaveCount(0);
  await expect(page.locator('#navAuth')).toBeFocused();
  await openAddSong(page);
  await page.locator('#addSongDialog').getByRole('button', { name: '닫기' }).click();
  await expect(page.locator('#addSongDialog')).toHaveCount(0);
  await expect(page.locator('#navAuth')).toBeFocused();
});

test('UR2A-08 느린 POST 중 닫으면 늦은 성공 응답이 와도 PLAYER로 이동하지 않는다', async ({ page }) => {
  let release;
  const held = new Promise((r) => { release = r; });
  let settled = false;
  await openUser(page, { extra: [[(url) => url.pathname === '/api/v1/songs', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await held;
    settled = true;
    return route.fulfill({ status: 201, json: { song: SONGS[0], created: true } });
  }]] });
  const startUrl = page.url();
  await openAddSong(page);
  await page.locator('#addSongUrl').fill('https://youtu.be/abcdefghij1');
  await page.locator('#addSongSubmit').click();
  await expect(page.locator('#addSongSubmit')).toBeDisabled();
  await page.locator('#addSongDialog').getByRole('button', { name: '닫기' }).click();
  await expect(page.locator('#addSongDialog')).toHaveCount(0);
  release();
  await expect.poll(() => settled).toBe(true);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(page.url()).toBe(startUrl);
});

// ---------------------------------------------------------------------------
// NOTES ?action=upload
// ---------------------------------------------------------------------------
test('UR2U-01 user notes.html?action=upload → 업로드 대화상자 한 번, action 제거', async ({ page }) => {
  await openUser(page, { path: '/notes.html?action=upload' });
  await expect(page.locator('#noteUploadDialog')).toBeVisible();
  await expect(page).not.toHaveURL(/action=/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
  await expect(page.locator('#noteUploadBtn')).toBeFocused();
  await page.reload({ waitUntil: 'load' });
  await expect(page.locator('#noteUploadBtn')).toBeVisible();
  await expect(page).not.toHaveURL(/action=/);
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
});

test('UR2U-02 guest notes.html?action=upload → 대화상자 없음, action 제거', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.goto('/notes.html?action=upload', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await expect(page).not.toHaveURL(/action=/);
  await expect(page.locator('#noteUploadDialog')).toHaveCount(0);
});
