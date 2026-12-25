// DCR-2 T01~T06: PLAYER와 TRAILS가 함께 쓰는 테이크 행·세션 카드. DCR_구현명세.md §5, DCR_검증명세.md §2
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES } = require('./support/mock-app');
const { COMMUNITY_PRO_ME, MY_EPISODE_LOG_1, communityRoutes } = require('./support/community-fixtures');

const { AUDIO, wav } = require('./support/take-audio');
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const SONGS = FIXTURES.longSongs(2).map((song, i) => ({ ...song, title: ['Sunny', 'Blue Bossa'][i], videoId: ['jNQXAC9IVRw', 'dQw4w9WgXcQ'][i] }));
const S = { a: '00000000-0000-4000-8000-0000000000a1', b: '00000000-0000-4000-8000-0000000000b1', c: '00000000-0000-4000-8000-0000000000c1' };

const take = (id, sessionId, recordedAt, more = {}) => ({
  id, sessionId, recordedAt, a: null, b: null, rate: 1, durationSec: 8, mime: 'audio/wav', sizeBytes: 1000,
  storage: 'supabase', storageKey: id, memo: '', completed: false, ...more,
});
const session = (id, date, more = {}) => ({
  id, date, songId: SONGS[0].id, songTitle: 'Sunny', songArtist: 'Bobby Hebb', videoId: SONGS[0].videoId, mediaType: 'youtube',
  seconds: 1500, minutes: 25, loops: 13, a: 0, b: 38, segment: '0:00–0:38', rate: 0.75, memo: '', coveragePct: 35, partStats: [], ...more,
});

const DETAIL = () => ({
  song: SONGS[0],
  // 세션 2개: 녹음 있는 25일, 녹음 없는 10일. t3은 응답의 어떤 세션에도 속하지 않는다
  sessions: [session(S.a, '2026-12-25'), session(S.b, '2026-12-10', { memo: '리프' })],
  takes: [
    take('t2', S.a, '2026-12-25T02:00:00Z', { partName: '후렴' }), take('t1', S.a, '2026-12-25T01:00:00Z'),
    take('t3', 'gone-session', '2026-12-20T01:00:00Z'),
  ],
});

/** state는 검사 중에 바꿀 수 있다 */
async function open(page, path, state = {}) {
  await page.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
  state.detail ??= DETAIL();
  state.seen = { urls: [], calls: [], plays: 0 };
  const day = () => state.day ?? state.detail.sessions.map((it) => ({ ...it, takes: state.detail.takes.filter((tk) => tk.sessionId === it.id) }));
  await mockApp(page, {
    ...STATES.userData, songs: SONGS, me: state.me ?? COMMUNITY_PRO_ME,
    routes: [
      ...communityRoutes({ onMyEpisodeLogs: (route, reply) => reply(route, { posts: state.posts ?? [], next: null }) }),
      [(url) => url.pathname === `/api/v1/songs/${SONGS[0].id}`, (route) => json(route, state.detail)],
      [(url) => url.pathname === `/api/v1/songs/${SONGS[1].id}`, (route) => json(route, {
        song: SONGS[1], sessions: [], takes: [take('other', 'x', '2026-12-01T01:00:00Z')] })],
      [(url) => url.pathname === '/api/v1/sessions', (route) => json(route, {
        summary: { thisWeekSeconds: 1500, thisMonthSeconds: 3000 },
        calendar: day().map((it) => ({ date: it.date, totalSeconds: it.seconds, level: 2 })), sessions: day() })],
      [(url) => /^\/api\/v1\/sessions\/[^/]+$/.test(url.pathname), async (route) => {
        const request = route.request();
        const id = new URL(request.url()).pathname.split('/')[4];
        state.seen.calls.push([request.method(), id, request.postDataJSON()?.memo]);
        if (state.gate) await state.gate;
        if (state.fail) return json(route, { message: '서버 실패(시험)' }, 500);
        if (request.method() === 'DELETE') {
          state.detail.sessions = state.detail.sessions.filter((it) => it.id !== id);
          state.detail.takes = state.detail.takes.filter((it) => it.sessionId !== id);
        }
        return json(route, { ok: true });
      }],
      [(url) => /^\/api\/v1\/takes\/[^/]+(\/\w+)?$/.test(url.pathname), (route) => {
        const [, , , , id, action] = new URL(route.request().url()).pathname.split('/');
        if (action === 'url') { state.seen.urls.push(id); return json(route, { url: AUDIO + id }); }
        state.seen.calls.push([route.request().method(), id]);
        if (state.fail) return json(route, { message: '서버 실패(시험)' }, 500);
        const found = [...state.detail.takes, ...day().flatMap((it) => it.takes)].find((it) => it.id === id);
        if (action === 'complete') return json(route, { ok: true, take: { ...found, completed: route.request().postDataJSON().completed } });
        state.detail.takes = state.detail.takes.filter((it) => it.id !== id);
        return json(route, { ok: true });
      }],
      [(url) => url.href.startsWith(AUDIO), (route) => state.failAudio
        ? route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' } })
        : route.fulfill({ contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' }, body: wav() })],
    ],
  });
  await page.addInitScript(() => {
    window.livePlays = 0;
    document.addEventListener('play', () => { window.livePlays++; }, true);
  });
  await page.goto(path, { waitUntil: 'load' });
  return state;
}
const PLAYER = `/practice.html?v=${SONGS[0].videoId}`;
const DETAIL_PATH = `/log.html?song=${SONGS[0].id}`;
const row = (page, id, scope = '') => page.locator(`${scope} .take-row[data-take-id="${id}"]`);
const head = (page, id, scope) => row(page, id, scope).locator('.take-head');
const opened = (page) => page.locator('.take-head[aria-expanded="true"]');
const sounding = (page) => page.evaluate(() => [...document.querySelectorAll('audio')].filter((el) => !el.paused).length);

test('T01 PLAYER: 연결·미연결 녹음이 한 번씩, 녹음 없는 세션도 한 줄, 다른 곡과 섞이지 않는다', async ({ page }) => {
  await open(page, PLAYER);
  await expect(page.locator('#srTitle')).toContainText('테이크 3');
  await expect(page.locator('#srTitle')).toHaveAttribute('href', `log.html?song=${SONGS[0].id}`);
  await expect(page.locator('#songRecord .take-row')).toHaveCount(3);
  for (const id of ['t1', 't2', 't3']) await expect(row(page, id)).toHaveCount(1);
  // 최근 녹음부터, 번호는 오래된 것부터
  await expect(page.locator('#songRecord .take-head b')).toHaveText([/^테이크 3 · 후렴$/, /^테이크 2$/, /^테이크 1$/]);
  await expect(head(page, 't2')).toContainText('12.25 11:00');
  await expect(head(page, 't2').locator('em')).toHaveText('0:08');
  await expect(page.locator('#songRecord .session-row')).toHaveCount(1);
  await expect(page.locator('#ppFolderPanel')).toBeVisible();

  await page.locator('#libBtn').click();
  await page.locator('#songs button', { hasText: 'Blue Bossa' }).click();
  await expect(page.locator('#songRecord .take-row')).toHaveCount(1);
  await expect(row(page, 'other')).toHaveCount(1);
});

test('T01 TRAILS 곡 상세: 같은 녹음은 세션 카드에 한 번, 연결 안 된 녹음만 아래 목록', async ({ page }) => {
  await open(page, DETAIL_PATH);
  await expect(page.locator('#pane-song-detail .take-row')).toHaveCount(3);
  await expect(row(page, 't1', `[data-session-id="${S.a}"]`)).toHaveCount(1);
  await expect(page.locator('#detailUnlinked .take-row')).toHaveCount(1);
  await expect(row(page, 't3', '#detailUnlinked')).toHaveCount(1);
});

test('T01 불러오는 중·실패에는 개수를 0으로 적지 않고 다시 시도로 복구한다', async ({ page }) => {
  let release, fail = true;
  const gate = new Promise((resolve) => { release = resolve; });
  await mockApp(page, { ...STATES.userData, songs: SONGS, routes: [[(url) => url.pathname === `/api/v1/songs/${SONGS[0].id}`, async (route) => {
    await gate;
    return fail ? json(route, { message: 'x' }, 500) : json(route, DETAIL());
  }]] });
  await page.goto(PLAYER);
  await expect(page.locator('#srTimeline')).toContainText('불러오는 중…');
  await expect(page.locator('#srTitle')).not.toContainText('0');
  release();
  await expect(page.locator('#songRecord')).toContainText('기록을 불러오지 못했어요');
  await expect(page.locator('#srTitle')).not.toContainText('0');
  fail = false;
  await page.locator('#songRecord').getByRole('button', { name: '다시 시도' }).click();
  await expect(page.locator('#songRecord .take-row')).toHaveCount(3);
});

for (const [name, path] of [['PLAYER', PLAYER], ['TRAILS 날짜', '/log.html'], ['TRAILS 곡 상세', DETAIL_PATH]]) {
  test(`T02 ${name}: 한 건만 펼치고 재생·±5·완료·접기가 맞고 소리는 하나다`, async ({ page }) => {
    const state = await open(page, path);
    await expect(head(page, 't1')).toHaveAttribute('aria-expanded', 'false');
    expect(state.seen.urls).toEqual([]);
    await head(page, 't1').press('Enter');
    await expect(opened(page)).toHaveCount(1);
    await expect(row(page, 't1').locator('[data-wave="ready"]')).toHaveCount(1);
    await expect(row(page, 't1').locator('.take-time')).toHaveText('0:00 / 0:08');
    expect(await sounding(page)).toBe(0);
    const audio = row(page, 't1').locator('audio');
    const now = () => audio.evaluate((el) => el.currentTime);

    // 양 끝에서 멈춘다. 멈춘 채로도 옮길 수 있다
    await row(page, 't1').locator('.btnBack5').click();
    expect(await now()).toBe(0);
    await row(page, 't1').locator('.btnFwd5').click();
    await expect(row(page, 't1').locator('.take-time')).toHaveText('0:05 / 0:08');
    await row(page, 't1').locator('.btnFwd5').click();
    await expect(row(page, 't1').locator('.take-time')).toHaveText('0:08 / 0:08');
    await row(page, 't1').locator('.btnBack5').click();
    await expect(row(page, 't1').locator('.take-time')).toHaveText('0:03 / 0:08');

    await row(page, 't1').locator('.btnPlay').dblclick();
    expect(state.seen.urls).toEqual(['t1']);
    if (await sounding(page) === 0) await row(page, 't1').locator('.btnPlay').click();
    await expect.poll(() => sounding(page)).toBe(1);

    await row(page, 't1').locator('.btnComplete').click();
    await expect(row(page, 't1').locator('.btnComplete')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => sounding(page)).toBe(1);

    // 다른 행을 펼치면 앞 소리는 멈춘다
    await head(page, 't2').press('Space');
    await expect(opened(page)).toHaveCount(1);
    await expect(head(page, 't2')).toHaveAttribute('aria-expanded', 'true');
    expect(await sounding(page)).toBe(0);
    await expect(head(page, 't1')).toContainText('✓ 구간 완료');
    await head(page, 't2').click();
    await expect(opened(page)).toHaveCount(0);
    await expect(page.locator('.take-row audio')).toHaveCount(0);
  });
}

test('T02 TRAILS 날짜: 완료한 녹음은 다른 날짜를 다녀와도 완료이고, 펼침과 소리는 남지 않는다', async ({ page }) => {
  await open(page, '/log.html');
  await head(page, 't1').click();
  await row(page, 't1').locator('.btnComplete').click();
  await expect(head(page, 't1')).toContainText('✓ 구간 완료');
  await page.locator('#agendaPanel button[data-date="2026-12-24"]').click();
  await expect(page.locator('.take-row')).toHaveCount(0);
  await page.locator('#agendaPanel button[data-date="2026-12-25"]').click();
  await expect(head(page, 't1')).toContainText('✓ 구간 완료');
  await expect(opened(page)).toHaveCount(0);
  // 숨은 탭에서 소리가 나지 않는다
  await head(page, 't1').click();
  await row(page, 't1').locator('.btnPlay').click();
  await expect.poll(() => sounding(page)).toBe(1);
  await page.locator('#tab-songs').click();
  await expect.poll(() => sounding(page)).toBe(0);
});

test('T02 녹음 삭제: 취소·실패는 그대로, 성공하면 그 녹음만 빠지고 세션은 남는다', async ({ page }) => {
  const state = await open(page, PLAYER);
  await head(page, 't1').click();
  const del = row(page, 't1').locator('.btnDelete');
  page.once('dialog', (d) => d.dismiss());
  await del.click();
  await expect(del).toBeEnabled();
  expect(state.seen.calls).toEqual([]);

  state.fail = true;
  const seen = [];
  const both = (d) => { seen.push(d.type()); return d.accept(); };
  page.on('dialog', both);
  await del.click();
  await expect.poll(() => seen).toEqual(['confirm', 'alert']);
  await expect(row(page, 't1')).toHaveCount(1);
  state.fail = false;
  await del.click();
  await expect(row(page, 't1')).toHaveCount(0);
  await expect(page.locator('#songRecord .take-row')).toHaveCount(2);
  expect(state.seen.calls.filter(([, id]) => id !== 't1')).toEqual([]);
  await head(page, 't2').click();
  await row(page, 't2').locator('.btnMore').click();
  await expect(page.locator('#sessionSheet')).toBeVisible();
});

test('T02 재생 실패는 이유를 알리고 다시 누르면 새 주소로 재생한다', async ({ page }) => {
  const state = await open(page, PLAYER, { failAudio: true });
  await head(page, 't1').click();
  await row(page, 't1').locator('.btnPlay').click();
  await expect(row(page, 't1').getByRole('alert')).toHaveText('재생 실패');
  await expect(row(page, 't1').locator('[data-wave="ready"]')).toHaveCount(0);
  state.failAudio = false;
  const before = state.seen.urls.length;
  await row(page, 't1').locator('.btnPlay').click();
  await expect.poll(() => sounding(page)).toBe(1);
  expect(state.seen.urls.length).toBe(before + 1);
  await expect(row(page, 't1').getByRole('alert')).toHaveCount(0);
});

test('T02 악보 보기로 바꾸면 숨은 테이크 소리가 멈춘다', async ({ page }) => {
  await open(page, PLAYER);
  await head(page, 't1').click();
  await row(page, 't1').locator('.btnPlay').click();
  await expect.poll(() => sounding(page)).toBe(1);
  await page.getByRole('button', { name: 'SCORES' }).or(page.getByRole('tab', { name: 'SCORES' })).first().click();
  await expect(page.locator('#songRecord')).toBeHidden();
  await expect.poll(() => sounding(page)).toBe(0);
});

for (const [name, path, button] of [['PLAYER', PLAYER, '#srCompareBtn'], ['TRAILS 곡 상세', DETAIL_PATH, '#detailCompareBtn']]) {
  test(`T03 ${name}: 두 개까지 고르고 번갈아 듣고, 지우면 그 자리만 빈다`, async ({ page }) => {
    await open(page, path);
    await head(page, 't1').click();
    await page.locator(button).click();
    // 비교 중에는 펼치지 않고 고르기만 한다
    await expect(opened(page)).toHaveCount(0);
    await expect(page.locator('.take-row audio')).toHaveCount(0);
    await expect(page.locator('.compare-hint')).toContainText('0/2');
    await head(page, 't1').click();
    await expect(head(page, 't1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.compare-hint')).toContainText('1/2');
    await head(page, 't1').click();
    await expect(page.locator('.compare-hint')).toContainText('0/2');
    await head(page, 't1').click();
    await head(page, 't2').click();
    await expect(page.locator('[data-slot]')).toHaveCount(2);
    await expect(page.locator('[data-slot="a"]')).toContainText('12.25 10:00');
    await expect(page.locator('[data-slot="b"]')).toContainText('12.25 11:00');

    // 세 번째를 고르면 먼저 고른 것이 빠진다
    await head(page, 't3').click();
    await expect(page.locator('.take-head[aria-pressed="true"]')).toHaveCount(2);
    await expect(head(page, 't1')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-slot="a"]')).toContainText('12.25 11:00');

    await page.locator('[data-slot="a"]').click();
    await expect.poll(() => sounding(page)).toBe(1);
    await page.locator('[data-slot="b"]').click();
    await expect(page.locator('[data-slot="b"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => sounding(page)).toBe(1);

    await page.locator(button).click();
    await expect(page.locator('[data-slot]')).toHaveCount(0);
    expect(await sounding(page)).toBe(0);
    await expect(head(page, 't1')).toHaveAttribute('aria-expanded', 'false');
  });
}

test('T03 비교 상태는 TRAILS 날짜 화면으로 넘어가지 않는다', async ({ page }) => {
  await open(page, PLAYER);
  await page.locator('#srCompareBtn').click();
  await head(page, 't1').click();
  await page.locator('#srTitle').click();
  await expect(page.locator('#pane-song-detail')).toBeVisible();
  await expect(page.locator('.take-head[aria-pressed]')).toHaveCount(0);
  await page.goto('/log.html');
  await expect(row(page, 't1')).toHaveCount(1);
  await expect(page.locator('.take-head[aria-pressed]')).toHaveCount(0);
});

test('T04 세션 머리: 제목·날짜·반복·구간은 왼쪽, 연습 시간은 오른쪽, 0%와 미공유는 적지 않는다', async ({ page }) => {
  const sessions = [
    session(S.a, '2026-12-25', { takes: [], coveragePct: 35 }),
    session(S.b, '2026-12-25', { songTitle: 'Wave', seconds: 61, loops: 0, coveragePct: 0, takes: [], a: null, b: null, rate: null }),
    session(S.c, '2026-12-25', { songTitle: '녹음만', seconds: 0, loops: 0, coveragePct: 0, takes: [take('z', S.c, '2026-12-25T01:00:00Z', { durationSec: 0 })] }),
  ];
  await open(page, '/log.html', { day: sessions, posts: [{ ...MY_EPISODE_LOG_1, sessionId: S.a }] });
  const card = (id) => page.locator(`#daySessions [data-session-id="${id}"]`);
  await expect(card(S.a).locator('.session-meta')).toHaveText('12.25 · 13회 루프 · 커버리지 35% · 0:00–0:38 · 0.75x');
  await expect(card(S.a).locator('.session-time')).toHaveText('25:00');
  await expect(card(S.a).locator('.session-time')).toHaveCSS('font-size', '24px');
  await expect(card(S.a).locator('.session-title')).toHaveCSS('font-size', '17px');
  await expect(card(S.a).locator('[data-share-dot]')).toHaveCount(1);
  await expect(card(S.b).locator('.session-time')).toHaveText('1:01');
  await expect(card(S.b)).not.toContainText('%');
  await expect(card(S.b).locator('[data-share-dot]')).toHaveCount(0);
  await expect(card(S.b)).not.toContainText('미공유');
  await expect(card(S.c).locator('.take-head em')).toHaveText('0:00');
  for (const id of [S.a, S.b, S.c]) await expect(card(id).locator('textarea')).toBeVisible();
  const [left, right] = [await card(S.a).locator('.session-title').boundingBox(), await card(S.a).locator('.session-time').boundingBox()];
  expect(right.x).toBeGreaterThan(left.x + left.width - 1);
});

for (const width of [768, 1150, 1280]) test(`T04 ${width}px 두 열 위·아래 차이 1px 이하, 외곽 상자 없음`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await open(page, '/log.html');
  const panels = page.locator('[data-align-group^="recordPanels"]');
  await expect(panels).toHaveCount(2);
  const [a, b] = [await panels.nth(0).boundingBox(), await panels.nth(1).boundingBox()];
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.y + a.height - b.y - b.height)).toBeLessThanOrEqual(1);
  expect(b.x - a.x - a.width).toBeCloseTo(20, 0);
  for (const i of [0, 1]) {
    await expect(panels.nth(i)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(panels.nth(i)).toHaveCSS('border-width', '0px');
  }
});

test('T05 메모: 2000자까지, 한 번만 PATCH, 실패하면 원문 유지, 200 뒤에만 저장됨', async ({ page }) => {
  const state = await open(page, '/log.html');
  const card = page.locator(`[data-session-id="${S.a}"]`);
  const memo = card.locator('textarea');
  const save = card.getByRole('button', { name: '메모 저장' });
  await memo.fill('가'.repeat(1999));
  await memo.press('End');
  await memo.pressSequentially('나다');
  expect((await memo.inputValue()).length).toBe(2000);
  const text = '첫 줄\n둘째 줄';
  await memo.fill(`  ${text}  `);
  let release;
  state.gate = new Promise((resolve) => { release = resolve; });
  state.fail = true;
  await save.dblclick({ force: true });
  await expect(save).toBeDisabled();
  await expect(card).not.toContainText('저장됨');
  release();
  await expect(card.getByRole('status')).toContainText('서버 실패(시험)');
  await expect(memo).toHaveValue(`  ${text}  `);
  expect(state.seen.calls).toHaveLength(1);
  state.fail = false;
  await save.click();
  await expect(card.getByRole('status')).toHaveText('저장됨');
  expect(state.seen.calls.map(([method, id]) => [method, id])).toEqual([['PATCH', S.a], ['PATCH', S.a]]);
  await page.locator('#agendaPanel button[data-date="2026-12-24"]').click();
  await page.locator('#agendaPanel button[data-date="2026-12-25"]').click();
  await expect(memo).toHaveValue(text);
});

test('T05 저장 전에 날짜를 옮기거나 저장 중에 떠나도 메모를 잃지 않는다', async ({ page }) => {
  const state = await open(page, '/log.html');
  const memo = page.locator(`[data-session-id="${S.a}"] textarea`);
  const away = () => page.locator('#agendaPanel button[data-date="2026-12-24"]').click();
  const back = () => page.locator('#agendaPanel button[data-date="2026-12-25"]').click();
  await memo.fill('쓰다 만 메모');
  await away(); await back();
  await expect(memo).toHaveValue('쓰다 만 메모');

  for (const fail of [true, false]) {
    let release;
    state.gate = new Promise((resolve) => { release = resolve; });
    state.fail = fail;
    await page.locator(`[data-session-id="${S.a}"]`).getByRole('button', { name: '메모 저장' }).click();
    await away();
    const answered = page.waitForResponse((r) => r.request().method() === 'PATCH');
    release();
    await (await answered).finished();
    await back();
    await expect(memo).toHaveValue('쓰다 만 메모');
  }
  await expect.poll(() => state.seen.calls.length).toBe(2);
});

test('T05 저장 중에 메모를 원래 글로 되돌려도 성공 응답이 최신 입력을 덮어쓰지 않는다', async ({ page }) => {
  const state = await open(page, '/log.html');
  const card = page.locator(`[data-session-id="${S.a}"]`);
  const memo = card.locator('textarea');
  const initial = await memo.inputValue();
  await memo.fill('수정 중');
  let release;
  state.gate = new Promise((resolve) => { release = resolve; });
  state.fail = false;
  await card.getByRole('button', { name: '메모 저장' }).click();
  await memo.fill(initial);
  const answered = page.waitForResponse((r) => r.request().method() === 'PATCH');
  release();
  await (await answered).finished();
  await expect(card.getByRole('status')).toHaveText('저장됨');
  await expect(memo).toHaveValue(initial);
});

test('T05 PLAYER: ⋯ 시트에서 메모를 쓰고, 닫았다 열어도 입력이 남고, 저장하면 목록에 반영된다', async ({ page }) => {
  const state = await open(page, PLAYER);
  await expect(page.locator('#songRecord textarea')).toHaveCount(0);
  await head(page, 't1').click();
  await row(page, 't1').locator('.btnMore').click();
  const sheet = page.locator('#sessionSheet');
  await expect(sheet.locator('textarea')).toHaveCount(1);
  await sheet.locator('textarea').fill('초안');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(row(page, 't1').locator('.btnMore')).toBeFocused();
  // 같은 세션의 다른 녹음에서 열어도 같은 초안이다
  await head(page, 't2').click();
  await row(page, 't2').locator('.btnMore').click();
  await expect(sheet.locator('textarea')).toHaveValue('초안');
  await sheet.getByRole('button', { name: '메모 저장' }).click();
  await expect(sheet.getByRole('status')).toHaveText('저장됨');
  expect(state.seen.calls).toEqual([['PATCH', S.a, '초안']]);
  await page.keyboard.press('Escape');

  // 녹음 없는 세션의 메모·공유
  await page.locator('#songRecord .session-row').click();
  await expect(sheet.locator('textarea')).toHaveValue('리프');
  await expect(sheet.locator('[data-session-action="open"]')).toBeEnabled();
});

test('T06 연습 링크는 구간·배속을 잇고, 빈 값과 기본 속도는 빼고, 영상이 없으면 링크가 없다', async ({ page }) => {
  await open(page, '/log.html', { day: [
    session(S.a, '2026-12-25', { takes: [] }),
    session(S.b, '2026-12-25', { a: null, b: null, rate: 1, takes: [] }),
    // 영상이 비어 있는 예전 세션(apiClient parseMedia가 허용하는 모양)
    session(S.c, '2026-12-25', { videoId: '', mediaType: undefined, takes: [] }),
  ] });
  const link = (id) => page.locator(`[data-session-id="${id}"] a[href*="practice.html"]`);
  await expect(link(S.a)).toHaveAttribute('href', `practice.html?v=${SONGS[0].videoId}&a=0&b=38&r=0.75`);
  await expect(link(S.b)).toHaveAttribute('href', `practice.html?v=${SONGS[0].videoId}`);
  await expect(link(S.c)).toHaveCount(0);
  await expect(page.locator(`[data-session-id="${S.c}"] textarea`)).toBeVisible();
});

for (const [name, path] of [['날짜', '/log.html'], ['곡 상세', DETAIL_PATH]]) {
  test(`T06 TRAILS ${name} 세션 삭제: 취소·실패는 그대로, 성공하면 그 세션만 빠지고 다시 읽는다`, async ({ page }) => {
    const state = await open(page, path);
    const card = page.locator(`[data-session-id="${S.a}"]`);
    const choose = async () => {
      await card.locator('[id^="sessionMenu-"]').click();
      await page.locator('[data-menu-item="delete-session"]').click();
    };
    let message = '';
    page.once('dialog', (d) => { message = d.message(); return d.dismiss(); });
    await choose();
    expect(message).toContain('2026-12-25');
    expect(message).toContain('되돌릴 수 없습니다');
    expect(state.seen.calls).toEqual([]);

    page.on('dialog', (d) => d.accept());
    state.fail = true;
    await choose();
    await expect(card).toContainText('서버 실패(시험)');
    state.fail = false;
    await card.locator('textarea').fill('지울 초안');
    const reread = page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/v1\/(sessions\?|songs\/)/.test(r.url()));
    await choose();
    await reread;
    await expect(card).toHaveCount(0);
    expect(state.seen.calls).toEqual([['DELETE', S.a, undefined], ['DELETE', S.a, undefined]]);
    if (name === '날짜') await expect(page.locator('#agendaPanel button[data-date="2026-12-25"]')).toContainText('기록 없음');
    else await expect(page.locator(`[data-session-id="${S.b}"]`)).toBeVisible();
  });
}

test('T06 PLAYER 시트: 공유 창을 열고 닫으면 시트로 돌아오고, 세션 삭제 뒤 그 녹음들이 빠진다', async ({ page }) => {
  await open(page, PLAYER);
  await head(page, 't1').click();
  await row(page, 't1').locator('.btnMore').click();
  const sheet = page.locator('#sessionSheet');
  await expect(sheet.locator('a[href^="practice.html"]')).toHaveAttribute('href', `practice.html?v=${SONGS[0].videoId}&a=0&b=38&r=0.75`);
  await sheet.locator('[data-session-action="open"]').click();
  await expect(page.locator('#episodeShareDialog')).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await page.locator('#episodeShareDialog').getByRole('button', { name: '취소', exact: true }).click();
  await expect(sheet).toBeVisible();
  page.on('dialog', (d) => d.accept());
  await sheet.locator('[data-session-action="delete-session"]').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#songRecord .take-row')).toHaveCount(1);
  await expect(row(page, 't3')).toHaveCount(1);
  await expect(page.locator('#srTitle')).toBeFocused();
});

test('T06 무료 회원은 공유가 막힌 이유를 보고, 메모와 삭제는 할 수 있다', async ({ page }) => {
  const { COMMUNITY_FREE_ME } = require('./support/community-fixtures');
  await open(page, '/log.html', { me: COMMUNITY_FREE_ME });
  await page.locator(`#sessionMenu-day-${S.a}`).click();
  await expect(page.locator('[data-menu-item="open"]')).toBeDisabled();
  await expect(page.locator('[data-menu-item="open"]')).toContainText('유료 플랜');
  await expect(page.locator('[data-menu-item="delete-session"]')).toBeEnabled();
});

for (const [name, path] of [['PLAYER', PLAYER], ['TRAILS 날짜', '/log.html']]) {
  test(`G03 ${name}: 재생 주소를 기다리다 다른 계정으로 바뀌면 이전 소리·펼침·메모 초안이 남지 않는다`, async ({ page }) => {
    const { DEFAULT_ME } = require('./support/mock-app');
    const bId = '00000000-0000-4000-8000-000000000099';
    await open(page, path);
    const player = path === PLAYER;
    await head(page, 't2').click();
    if (player) await row(page, 't2').locator('.btnMore').click();
    const memo = page.locator(player ? '#sessionSheet textarea' : `[data-session-id="${S.a}"] textarea`);
    await memo.fill('A의 초안');
    if (player) await page.keyboard.press('Escape');

    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route('**/api/v1/takes/t1/url', async (route) => {
      await gate;
      await json(route, { url: `${AUDIO}t1` }).catch(() => {}); // 화면이 이미 요청을 끊었을 수 있다
    });
    await head(page, 't1').click();
    await row(page, 't1').locator('.btnPlay').click();
    await page.route('**/api/v1/me', (route) => json(route, { ...DEFAULT_ME, ...COMMUNITY_PRO_ME, id: bId }));
    const reread = page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/v1\/(sessions\?|songs\/0)/.test(r.url()));
    await page.evaluate((id) => {
      const session = { access_token: 'b-token', user: { id } };
      window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
      window.__supabaseAuthListener('SIGNED_IN', session);
    }, bId);
    await reread;
    release();
    await expect(head(page, 't1')).toBeVisible();
    await expect(opened(page)).toHaveCount(0);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await sounding(page)).toBe(0);
    if (player) {
      await head(page, 't2').click();
      await row(page, 't2').locator('.btnMore').click();
    }
    await expect(memo).toHaveValue('');
  });
}

test('G03 공유 기능을 끄면 공유 항목과 상태만 빠지고 메모·연습·삭제는 남는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ulp-feature-community', '0'));
  await open(page, '/log.html', { posts: [{ ...MY_EPISODE_LOG_1, sessionId: S.a }] });
  const card = page.locator(`[data-session-id="${S.a}"]`);
  await expect(card.locator('textarea')).toBeVisible();
  await expect(card.locator('[data-share-dot]')).toHaveCount(0);
  await expect(card.locator('a[href*="practice.html"]')).toBeVisible();
  await card.locator('[id^="sessionMenu-"]').click();
  await expect(page.locator('[data-menu-item]')).toHaveCount(1);
  await expect(page.locator('[data-menu-item="delete-session"]')).toBeEnabled();
});

test('G02·G04 키보드만으로 펼쳐 재생하고, 빠른 이중 누름에도 요청·소리·창이 하나다', async ({ page }) => {
  const state = await open(page, PLAYER);
  await head(page, 't1').focus();
  await page.keyboard.press('Enter');
  await expect(head(page, 't1')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Space');
  await expect(opened(page)).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(row(page, 't1').locator('[data-wave="ready"]')).toBeVisible();
  // 시각 순서와 같은 순서로 도달한다
  const order = ['.btnComplete', '.btnMore', '.btnBack5', '.btnPlay', '.btnFwd5', '.btnDelete'];
  for (const name of order) {
    await page.keyboard.press('Tab');
    await expect(row(page, 't1').locator(name)).toBeFocused();
  }
  expect(await page.locator('#songRecord button button, #songRecord a button, #songRecord button a').count()).toBe(0);

  const urls = state.seen.urls.filter((id) => id === 't1').length;
  await row(page, 't1').locator('.btnPlay').evaluate((el) => { el.click(); el.click(); });
  await expect.poll(() => sounding(page)).toBe(1);
  expect(state.seen.urls.filter((id) => id === 't1')).toHaveLength(urls);
  await row(page, 't1').locator('.btnMore').evaluate((el) => { el.click(); el.click(); });
  await expect(page.locator('#sessionSheet')).toHaveCount(1);
  await page.keyboard.press('Escape');

  let asked = 0;
  page.on('dialog', (d) => { asked++; return d.accept(); });
  await row(page, 't1').locator('.btnDelete').evaluate((el) => { el.click(); el.click(); });
  await expect(row(page, 't1')).toHaveCount(0);
  expect(asked).toBe(1);
  expect(state.seen.calls).toEqual([['DELETE', 't1']]);
});
