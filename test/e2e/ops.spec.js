// M2-4a·M2-4b 운영 섹션(owner 전용): 비 owner 미노출·/admin 요청 0건, owner인데 /admin 403이면 안내 한 줄, 크리에이터 검색·저장 요청 본문,
// M2-4b 큐레이션·이달의 곡: 만들기 → 곡 저장 → 공개, 6곡째 막힘, PATCH 본문에 기존 en 보존, 삭제, 잘못된 구간
// WP-3(M2-4c): 티어 override·크레딧·공개 이름 초기화, 신고 처리, 감사 기록, 운영 폴더 곡 ▲▼ — 개발산출물/명세/WP_구현명세.md §4·§5 WP3-E1~E6
// 근거: 개발산출물/진행_운영화면.md §2·§3, 결과/M1-2a_티어쿼터관리API.md(PUT /admin/users/{id}/creator)
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, DEFAULT_ME } = require('./support/mock-app');
const { pickOption } = require('./support/app-select');

const TARGET = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'creator@example.com',
  displayName: 'Creator Kim',
  role: 'user',
  tier: 'pro',
  billingTier: 'pro',
  tierOverride: null,
  tierOverrideUntil: null,
  credits: { monthly: 10, purchased: 0 },
  isCreator: false,
  creatorBadge: null,
  creatorBio: '',
};

function json(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
}

const isAdmin = (url) => url.pathname.startsWith('/api/v1/admin/');
const channelsPath = '/api/v1/admin/verified-channels';
const emptyChannels = [url => url.pathname === channelsPath, route => json(route, { channels: [] })];

test('ST3-05 operations: lazy read, mounted draft and owner identity reset', async ({ page }) => {
  const folders = [];
  let me = { role: 'owner' };
  await open(page, {
    ...STATES.user, me,
    routes: [
      [url => url.pathname === '/api/v1/admin/shared-folders', route => {
        folders.push(route.request().method());
        return json(route, { folders: [] });
      }],
      [url => url.pathname === '/api/v1/me', route => json(route, { ...DEFAULT_ME, ...me })],
    ],
  });
  const detail = page.locator('[data-setting-disclosure="operations"]');
  await expect(detail).toHaveAttribute('id', 'opsDetails');
  await expect(detail).not.toHaveAttribute('open', '');
  expect(folders).toEqual([]);
  await page.locator('#hOps').click();
  await expect.poll(() => folders.length).toBe(1);
  await expect(page.locator('#opsFoldersEmpty')).toBeVisible();
  await page.locator('#opsEmail').fill('draft@example.com');
  const input = await page.locator('#opsEmail').elementHandle();
  await page.locator('#hOps').click();
  await expect(page.locator('#opsEmail')).toBeHidden();
  await page.locator('#hOps').click();
  await expect(page.locator('#opsEmail')).toHaveValue('draft@example.com');
  expect(await input.evaluate(node => node === document.getElementById('opsEmail'))).toBe(true);
  expect(folders).toEqual(['GET']);
  me = { ...me, id: '00000000-0000-4000-8000-000000000099', email: 'b@example.com' };
  await page.evaluate(id => {
    const session = { access_token: 'b-token', user: { id, email: 'b@example.com' } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session } });
    window.__supabaseAuthListener('SIGNED_IN', session);
  }, me.id);
  await expect(page.locator('#accEmail')).toHaveText('b@example.com');
  await expect(detail).not.toHaveAttribute('open', '');
  await expect(page.locator('#opsEmail')).toHaveValue('');
  expect(folders).toEqual(['GET']);
});

async function open(page, opts) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, { ...opts, routes: [emptyChannels, ...(opts.routes ?? [])] });
  await page.goto('/settings.html', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await expect(page.locator('#accEmail')).toHaveText('a@example.com');
}

test('M2-4a 비 owner: 운영 섹션 없음 + /admin 요청 0건', async ({ page }) => {
  const adminCalls = [];
  page.on('request', (req) => {
    if (isAdmin(new URL(req.url()))) adminCalls.push(req.url());
  });
  await open(page, STATES.user);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#ops')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('owner 전용');
  expect(adminCalls).toEqual([]);
});

test('M2-4a owner: 펼치기 전에는 /admin 요청 없음, 접힌 채로 보인다', async ({ page }) => {
  const adminCalls = [];
  page.on('request', (req) => {
    if (isAdmin(new URL(req.url()))) adminCalls.push(req.url());
  });
  await open(page, { ...STATES.user, me: { role: 'owner' } });
  await expect(page.locator('#hOps')).toHaveText('운영자'); // UF-3: 다른 그룹과 같은 i18n 그룹 제목
  await expect(page.locator('#opsDetails')).not.toHaveAttribute('open', '');
  await expect(page.locator('#opsEmail')).toBeHidden();
  expect(adminCalls).toEqual([]);
});

test('M2-4a owner인데 /admin 403: 안내 한 줄만 보이고 폼을 숨긴다', async ({ page }) => {
  await open(page, {
    ...STATES.user,
    me: { role: 'owner' },
    routes: [[isAdmin, (route) => json(route, { error: 'FORBIDDEN', message: '권한이 없습니다.' }, 403)]],
  });
  // M2-4b: 펼치면 폴더 목록을 불러오므로 그 403에서 바로 안내
  await page.locator('#hOps').click();
  await expect(page.locator('#opsForbidden')).toHaveText('owner 권한이 없어요. 계정 역할이 바뀌었으면 다시 로그인해 주세요.');
  await expect(page.locator('#opsCreator')).toHaveCount(0);
  await expect(page.locator('#opsEmail')).toHaveCount(0);
  await page.locator('#hOps').click();
  await page.locator('#hOps').click();
  await expect(page.locator('#opsForbidden')).toBeVisible();
  await expect(page.locator('#opsCreator')).toHaveCount(0);
});

test('M2-4a 크리에이터: 이메일 검색 → 지정 저장 요청 본문, 사유가 비면 저장 불가, 없는 이메일 안내', async ({ page }) => {
  const puts = [];
  const gets = [];
  await open(page, {
    ...STATES.user,
    me: { role: 'owner' },
    routes: [
      [
        (url) => url.pathname === '/api/v1/admin/users',
        (route) => {
          const email = new URL(route.request().url()).searchParams.get('email');
          gets.push(email);
          return json(route, { users: email === TARGET.email ? [TARGET] : [] });
        },
      ],
      [
        (url) => url.pathname === `/api/v1/admin/users/${TARGET.id}/creator`,
        (route) => {
          const body = route.request().postDataJSON();
          puts.push({ method: route.request().method(), body });
          return json(route, { ...TARGET, isCreator: body.isCreator, creatorBadge: body.creatorBadge, creatorBio: body.creatorBio });
        },
      ],
    ],
  });
  await page.locator('#hOps').click();

  // 없는 이메일
  await page.locator('#opsEmail').fill('  nobody@example.com ');
  await page.locator('#opsSearch').click();
  await expect(page.locator('#opsNoUser')).toHaveText('그 이메일로 가입한 계정이 없어요.');
  await expect(page.locator('#opsCreatorForm')).toHaveCount(0);

  // 찾기 → 지정
  await page.locator('#opsEmail').fill('creator@example.com');
  await page.locator('#opsEmail').press('Enter');
  await expect(page.locator('#opsUserInfo')).toContainText('Creator Kim');
  await expect(page.locator('#opsUserInfo')).toContainText('creator@example.com');
  await expect(page.locator('#opsUserInfo')).toContainText('일반');
  expect(gets).toEqual(['nobody@example.com', 'creator@example.com']);

  await expect(page.locator('#opsReason')).toHaveValue('크리에이터 지정');
  await page.locator('#opsIsCreator').check();
  await page.locator('#opsBadge').fill('  재즈 기타 ');
  await page.locator('#opsBio').fill('재즈 스탠더드 커버');

  // 사유를 지우면 저장 버튼이 꺼진다
  await page.locator('#opsReason').fill('  ');
  await expect(page.locator('#opsCreatorSave')).toBeDisabled();
  await page.locator('#opsReason').fill('첫 크리에이터 지정');
  await expect(page.locator('#opsCreatorSave')).toBeEnabled();
  await page.locator('#opsCreatorSave').click();

  await expect(page.locator('#opsMsg')).toHaveText('✓ 저장했어요');
  await expect(page.locator('#opsUserInfo')).toContainText('크리에이터 · 재즈 기타');
  expect(puts).toEqual([
    { method: 'PUT', body: { isCreator: true, creatorBadge: '재즈 기타', creatorBio: '재즈 스탠더드 커버', reason: '첫 크리에이터 지정' } },
  ]);

  // 배지를 비우면 null(지움)로 보낸다
  await page.locator('#opsBadge').fill('');
  await page.locator('#opsCreatorSave').click();
  await expect(page.locator('#opsUserInfo')).not.toContainText('재즈 기타');
  expect(puts[1].body.creatorBadge).toBeNull();
});

test('M2-4a 크리에이터: 서버 400은 서버 문장을 그대로 보인다', async ({ page }) => {
  await open(page, {
    ...STATES.user,
    me: { role: 'owner' },
    routes: [
      [(url) => url.pathname === '/api/v1/admin/users', (route) => json(route, { users: [TARGET] })],
      [
        (url) => url.pathname.endsWith('/creator'),
        (route) => json(route, { error: 'INVALID_INPUT', message: 'creatorBadge는 1~20자여야 합니다.' }, 400),
      ],
    ],
  });
  await page.locator('#hOps').click();
  await page.locator('#opsEmail').fill(TARGET.email);
  await page.locator('#opsSearch').click();
  await page.locator('#opsCreatorSave').click();
  await expect(page.locator('#opsMsg')).toHaveText('creatorBadge는 1~20자여야 합니다.');
  await expect(page.locator('#opsCreatorForm')).toBeVisible();
});

// ---- M2-4b 큐레이션·이달의 곡 (결과/M1-4b_큐레이션API.md §3-3) ----

function folderDto(over) {
  return {
    id: '00000000-0000-4000-8000-000000000300',
    kind: 'curated',
    ownerId: null,
    title: '',
    isPublic: false,
    autoSync: false,
    hidden: false,
    hiddenAt: null,
    hiddenReason: null,
    titleI18n: {},
    descriptionI18n: {},
    month: null,
    sortOrder: 0,
    itemCount: 0,
    likeCount: 0,
    cloneCount: 0,
    publishedAt: null,
    createdAt: '2026-11-06T00:00:00Z',
    ...over,
  };
}

function itemDto(videoId, i, over = {}) {
  return { videoId, position: i, title: `YouTube 제목 ${videoId}`, artist: '채널', a: null, b: null, rate: 1, noteI18n: {}, ...over };
}

const CHANNELS = ['A', 'B'].map((letter, index) => ({
  id: `00000000-0000-4000-8000-00000000080${index}`, channelId: 'UC' + letter.repeat(22),
  uploadsPlaylistId: 'UU' + letter.repeat(22), title: `Tutor ${letter}`,
  channelUrl: `https://www.youtube.com/@Tutor${letter}`, handle: `@Tutor${letter}`, createdAt: '2026-12-01T00:00:00Z',
}));

test('CV2-E1 settings loads channels only on open and updates the audited list', async ({ page }) => {
  const adminRequests = [], changes = [];
  let added = false;
  page.on('request', request => {
    if (isAdmin(new URL(request.url()))) adminRequests.push(request.method() + ' ' + new URL(request.url()).pathname);
  });
  await open(page, {
    ...STATES.user, me: { role: 'owner' },
    routes: [
      [url => url.pathname === channelsPath, route => {
        if (route.request().method() === 'GET') return json(route, { channels: added ? [CHANNELS[0]] : [] });
        changes.push(route.request().postDataJSON());
        if (added) return json(route, { code: 'CHANNEL_ALREADY_EXISTS', message: '이미 등록된 검증 채널이에요.' }, 409);
        added = true;
        return json(route, CHANNELS[0], 201);
      }],
      [url => url.pathname === channelsPath + '/' + CHANNELS[0].id, route => {
        expect(route.request().method()).toBe('DELETE');
        changes.push(route.request().postDataJSON());
        added = false;
        return json(route, { id: CHANNELS[0].id, deleted: true });
      }],
    ],
  });
  await expect(page.locator('#opsDetails')).not.toHaveAttribute('open', '');
  await expect(page.locator('#opsChUrl')).toBeHidden();
  expect(adminRequests).toEqual([]);
  await page.locator('#hOps').click();
  await expect(page.locator('#opsVerifiedChannels')).toBeVisible();
  await page.locator('#opsChUrl').fill('@TutorA');
  await page.locator('#opsChLabel').fill('Tutor A');
  await expect(page.locator('#opsChReason')).toHaveValue("검증 채널 'Tutor A' 추가");
  await page.locator('#opsChReason').fill('첫 검증 완료');
  await page.locator('#opsChAdd').click();
  const channel = page.locator(`.opsChRow[data-channel-id="${CHANNELS[0].channelId}"]`);
  await expect(channel).toContainText('Tutor A');
  await page.locator('#opsChUrl').fill('@TutorA');
  await page.locator('#opsChAdd').click();
  await expect(page.locator('#opsChMsg')).toHaveText('이미 등록된 검증 채널이에요.');
  await expect(page.locator('.opsChRow')).toHaveCount(1);
  page.once('dialog', dialog => dialog.accept());
  await channel.locator('.opsChDelete').click();
  await expect(channel).toHaveCount(0);
  await expect(page.locator('#opsChMsg')).toHaveText('검증 채널을 삭제했어요.');
  expect(changes).toEqual([
    { url: '@TutorA', label: 'Tutor A', reason: '첫 검증 완료' },
    { url: '@TutorA', reason: "검증 채널 '@TutorA' 추가" },
    { reason: "검증 채널 'Tutor A' 삭제" },
  ]);
  expect(adminRequests.filter(request => request === 'GET ' + channelsPath)).toHaveLength(1);
  await expect(page.locator('#opsToCommunityOps')).toHaveAttribute('href', 'community.html#ops');
  await page.goto('/settings.html#opsVerifiedChannels');
  await expect(page.locator('#opsDetails')).toHaveAttribute('open', '');
  await expect(page.locator('#opsVerifiedChannels')).toBeFocused();
  await page.goto('/settings.html#opsFolders');
  await expect(page.locator('#opsFolders')).toBeFocused();
});

for (const [role, state, fallback] of [
  ['guest', STATES.guest, '#communityGuest'],
  ['user', { ...STATES.user, me: { role: 'user', publicName: 'Guitar' } }, '#chipAll'],
  ['creator', { ...STATES.user, me: { role: 'user', isCreator: true, publicName: 'Guitar' } }, '#chipAll'],
]) {
  test(`CV2-E2 community denies ${role} including direct #ops`, async ({ page }) => {
    const admin = [];
    page.on('request', request => { if (isAdmin(new URL(request.url()))) admin.push(request.url()); });
    await mockApp(page, state);
    await page.goto('/community.html#ops', { waitUntil: 'domcontentloaded' });
    await expect(page.locator(fallback)).toBeVisible();
    await expect(page.locator('#communityOwnerEntry')).toHaveCount(0);
    await expect(page.locator('#communityOpsPane')).toHaveCount(0);
    // UR2-1: 운영자 관리 진입점은 계정 메뉴. owner가 아니면 항목이 없다
    if (role !== 'guest') {
      await page.locator('#navAuth').click();
      await expect(page.locator('#navProfileMenu')).toBeVisible();
      await expect(page.locator('#navMenuOps')).toHaveCount(0);
    }
    expect(admin).toEqual([]);
  });
}

test('CV2-E2 owner reranks locally, expands manual playlists and saves only selected tracks', async ({ page }) => {
  const folder = folderDto({ titleI18n: { ko: '기타 연습' } });
  const server = folderServer([{ folder, items: [] }]);
  const reqs = [], linkReqs = [];
  const videos = ['abcdefghij1', 'abcdefghij2'];
  const titles = ["RHCP - Can't Stop Tab", 'Red Hot Chili Peppers - Can’t Stop Lesson'];
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, {
    ...STATES.user, me: { role: 'owner', publicName: 'Guitar' },
    routes: [
      server.route,
      [url => url.pathname === channelsPath, route => json(route, { channels: CHANNELS })],
      [url => url.pathname === channelsPath + '/candidates', route => {
        const input = route.request().postDataJSON();
        reqs.push(input);
        return json(route, {
          candidates: input.channelIds.map((id, rank) => {
            const i = CHANNELS.findIndex(channel => channel.channelId === id);
            const isFirst = rank === 0;
            const winner = CHANNELS.find(channel => channel.channelId === input.channelIds[0]);
            return {
              videoId: videos[i], title: titles[i], channelId: id, channelTitle: CHANNELS[i].title,
              priorityRank: rank + 1, songKey: 'cant stop', sourceLabel: i ? 'uploads 누락 보완' : '재생목록: RHCP',
              isUploadFallback: Boolean(i), isDuplicateSong: !isFirst,
              winnerChannelId: isFirst ? null : winner.channelId, winnerChannelTitle: isFirst ? null : winner.title,
            };
          }),
          channelStats: CHANNELS.map(channel => ({
            channelId: channel.channelId, channelTitle: channel.title, uploadsTruncated: !input.uploadsMaxPages,
            matchedPlaylists: 1, scannedUploadPages: input.uploadsMaxPages ?? 10,
          })),
          selectedCount: 1, duplicateSongCount: 1,
        });
      }],
      [url => url.pathname === '/api/v1/admin/youtube/resolve-links', route => {
        linkReqs.push(route.request().postDataJSON());
        if (linkReqs.length === 1) return json(route, { code: 'YOUTUBE_UNAVAILABLE', message: 'YouTube를 사용할 수 없어요.' }, 503);
        return json(route, { items: [
          { videoId: 'abcdefghij3', title: '', artist: '' },
          { videoId: 'abcdefghij4', title: 'Playlist track', artist: 'Tutor C' },
          { videoId: 'abcdefghij2', title: 'Already selected', artist: 'Tutor B' },
        ] });
      }],
    ],
  });
  await page.goto('/community.html', { waitUntil: 'domcontentloaded' });
  // DP-3 K15: 톱니와 계정 메뉴 둘 다 진입점이다. 여기서는 계정 메뉴로 들어간다
  await expect(page.locator('#communityOwnerEntry')).toBeVisible();
  await page.locator('#navAuth').click();
  const entry = page.locator('#navMenuOps');
  await expect(entry).toHaveText('운영자 관리');
  await expect(entry).toHaveAttribute('href', 'community.html#ops');
  await entry.click();
  await expect(page).toHaveURL(/#ops$/);
  await expect(page.locator('#communityOpsPane')).toBeVisible();
  await expect(page.locator('#navProfileMenu')).toBeHidden();
  await page.locator('.opsFolderPick').click();
  await expect(page.locator('#opsChannelGather a')).toHaveAttribute('href', 'settings.html#opsVerifiedChannels');
  for (const name of ['Tutor A', 'Tutor B']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await page.locator('#opsKeywords').fill('RHCP, Red Hot Chili Peppers');
  await page.locator('#opsFetchCandidates').click();
  const [a, b] = videos.map(videoId => page.locator(`.opsCandRow[data-video-id="${videoId}"]`));
  await expect(a.getByRole('checkbox')).toBeChecked();
  await expect(b.getByRole('checkbox')).not.toBeChecked();
  await expect(b).toContainText('중복 · Tutor A 우선 선택됨');
  const [firstTag, secondTag] = CHANNELS.map(channel => page.locator(`.opsPrioTag[data-channel-id="${channel.channelId}"]`));
  await secondTag.locator(':scope > span').dragTo(firstTag.locator(':scope > span'));
  await expect(page.locator('.opsPrioTag').first()).toHaveAttribute('data-channel-id', CHANNELS[1].channelId);
  await expect(b.getByRole('checkbox')).toBeChecked();
  await expect(a.getByRole('checkbox')).not.toBeChecked();
  await expect(a).toContainText('중복 · Tutor B 우선 선택됨');
  await firstTag.getByRole('button', { name: 'Tutor A 우선순위 올리기' }).click();
  await expect(a.getByRole('checkbox')).toBeChecked();
  await expect(b.getByRole('checkbox')).not.toBeChecked();
  await a.getByRole('checkbox').uncheck();
  await firstTag.getByRole('button', { name: 'Tutor A 우선순위 내리기' }).click();
  await secondTag.getByRole('button', { name: 'Tutor B 우선순위 내리기' }).click();
  await expect(a.getByRole('checkbox')).not.toBeChecked();
  expect(reqs).toEqual([{ channelIds: CHANNELS.map(channel => channel.channelId), keywords: ['RHCP', 'Red Hot Chili Peppers'] }]);
  await secondTag.getByRole('button', { name: 'Tutor B 우선순위 올리기' }).click();
  await page.locator('#opsScanMore').click();
  await expect(page.locator('#opsScanMore')).toHaveCount(0);
  expect(reqs[1]).toEqual({ channelIds: [CHANNELS[1].channelId, CHANNELS[0].channelId], keywords: reqs[0].keywords, uploadsMaxPages: 20 });
  await page.locator('#opsApplyCandidates').click();
  await expect(page.locator('#opsItems')).toContainText(titles[1]);
  await expect(page.locator('#opsItems')).toContainText('Tutor B');
  const links = ['https://youtu.be/abcdefghij3', 'https://www.youtube.com/playlist?list=PL123'];
  await page.locator('#opsManualLinks').fill([links[0], '', 'https://example.com/watch?v=abcdefghij9', links[1]].join('\n'));
  await page.locator('#opsAddManualLinks').click();
  await expect(page.locator('#opsModalMsg')).toContainText('3번째 줄');
  expect(linkReqs).toEqual([]);
  await page.locator('#opsManualLinks').fill(links.join('\n'));
  await page.locator('#opsAddManualLinks').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('YouTube를 사용할 수 없어요.');
  await expect(page.locator('.opsItem')).toHaveCount(1);
  await page.locator('#opsAddManualLinks').click();
  await expect(page.locator('.opsItem')).toHaveCount(3);
  await expect(page.locator('#opsItems')).toContainText('Playlist track');
  expect(linkReqs).toEqual([{ urls: links }, { urls: links }]);
  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('저장했어요');
  expect(server.calls.filter(call => call.method === 'PUT').map(call => call.body.items.map(item => item.videoId)))
    .toEqual([['abcdefghij2', 'abcdefghij3', 'abcdefghij4']]);
  await page.locator('#opsModalClose').click();
  await expect(page.locator('#communityOpsBack')).toHaveAttribute('title', '← 커뮤니티로');
  await page.locator('#communityOpsBack').click();
  await expect(page).toHaveURL(/#all$/);
  // UR2N-06: 들어온 곳(계정 메뉴 버튼)으로 포커스
  await expect(page.locator('#navAuth')).toBeFocused();
});

test('CV2-E2 cancels obsolete candidate queries and hides the editor on owner permission loss', async ({ page }) => {
  const folder = folderDto({ titleI18n: { ko: '연습' } });
  const server = folderServer([{ folder, items: [] }]);
  let delayedRoute;
  const oldArrived = new Promise(resolve => { delayedRoute = resolve; });
  let closingRoute;
  const closingArrived = new Promise(resolve => { closingRoute = resolve; });
  await mockApp(page, {
    ...STATES.user, me: { role: 'owner', publicName: 'Guitar' },
    routes: [
      server.route,
      [url => url.pathname === channelsPath, route => json(route, { channels: CHANNELS })],
      [url => url.pathname === channelsPath + '/candidates', route => {
        const { keywords } = route.request().postDataJSON();
        if (keywords[0] === 'Old') return delayedRoute(route);
        if (keywords[0] === 'Closing') return closingRoute(route);
        if (keywords[0] === 'Forbidden') return json(route, { code: 'FORBIDDEN' }, 403);
        return json(route, {
          candidates: [{
            videoId: 'abcdefghij8', title: 'New practice', channelId: CHANNELS[0].channelId, channelTitle: CHANNELS[0].title,
            priorityRank: 1, songKey: 'practice', sourceLabel: '재생목록: New', isUploadFallback: false,
            isDuplicateSong: false, winnerChannelId: null, winnerChannelTitle: null,
          }],
          channelStats: [], selectedCount: 1, duplicateSongCount: 0,
        });
      }],
    ],
  });
  await page.goto('/community.html#ops', { waitUntil: 'domcontentloaded' });
  await page.locator('.opsFolderPick').click();
  await page.locator('.opsChChip').first().click();
  const keywords = page.locator('#opsKeywords');
  const fetchCandidates = page.locator('#opsFetchCandidates');
  await keywords.fill('Old');
  await fetchCandidates.click();
  const oldRoute = await oldArrived;
  const cancelled = page.waitForEvent('requestfailed', { predicate: request => request === oldRoute.request() });
  await keywords.fill('New');
  await cancelled;
  await fetchCandidates.click();
  await expect(page.locator('#opsCandidateList')).toHaveText(/New practice/);
  await oldRoute.abort();
  await expect(page.locator('#opsCandidateList')).toHaveText(/New practice/);
  await keywords.fill('Closing');
  await fetchCandidates.click();
  const inFlight = await closingArrived;
  const abortedOnClose = page.waitForEvent('requestfailed', { predicate: request => request === inFlight.request() });
  await page.locator('#opsModalClose').click();
  await abortedOnClose;
  await inFlight.abort();
  await expect(page.locator('#opsFolderDialog')).toHaveCount(0);

  await page.locator('.opsFolderPick').click();
  await page.locator('.opsChChip').first().click();
  await page.locator('#opsEdTitle').fill('권한 상실 직전의 미저장 제목');
  await keywords.fill('Forbidden');
  await fetchCandidates.click();
  await expect(page.locator('#communityOpsPane #opsForbidden')).toHaveText('owner 권한이 없어요. 계정 역할이 바뀌었으면 다시 로그인해 주세요.');
  await expect(page.locator('#opsFolderDialog, #opsEditor')).toHaveCount(0);
});

/** 가짜 /admin/shared-folders 서버(상태 있음). 요청은 calls에 쌓는다 */
function folderServer(initial) {
  const state = { folders: initial.map((d) => ({ folder: { ...d.folder }, items: d.items.map((x) => ({ ...x })) })) };
  const calls = [];
  const handler = (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const body = method === 'GET' ? null : req.postDataJSON();
    calls.push({ method, path: url.pathname, body });
    const m = url.pathname.match(/^\/api\/v1\/admin\/shared-folders(?:\/([^/]+))?(\/items)?$/);
    const id = m && m[1];
    const found = id ? state.folders.find((d) => d.folder.id === id) : null;
    if (method === 'GET' && !id) return json(route, { folders: state.folders });
    if (method === 'POST' && !id) {
      const folder = folderDto({
        id: '00000000-0000-4000-8000-000000000399',
        kind: body.kind,
        title: body.titleI18n.ko,
        titleI18n: body.titleI18n,
        descriptionI18n: body.descriptionI18n || {},
        month: body.month || null,
      });
      state.folders.push({ folder, items: [] });
      return json(route, folder, 201);
    }
    if (!found) return json(route, { error: 'NOT_FOUND', message: '폴더가 없습니다.' }, 404);
    if (method === 'PATCH') {
      const { reason, ...patch } = body;
      Object.assign(found.folder, patch);
      if (patch.titleI18n) found.folder.title = patch.titleI18n.ko;
      if (patch.isPublic) found.folder.publishedAt = '2026-11-06T01:00:00Z';
      return json(route, found.folder);
    }
    if (method === 'PUT' && m[2]) {
      found.items = body.items.map((x, i) => itemDto(x.videoId, i, { a: x.a ?? null, b: x.b ?? null, rate: x.rate ?? 1, noteI18n: x.noteI18n || {} }));
      found.folder.itemCount = found.items.length;
      return json(route, found);
    }
    if (method === 'DELETE') {
      state.folders = state.folders.filter((d) => d !== found);
      return json(route, { id, deleted: true });
    }
    return json(route, {}, 400);
  };
  return { calls, route: [(url) => url.pathname.startsWith('/api/v1/admin/shared-folders'), handler] };
}

const writes = (calls) => calls.filter((c) => c.method !== 'GET');

async function openOps(page, server) {
  await open(page, { ...STATES.user, me: { role: 'owner' }, routes: [server.route] });
  await page.locator('#hOps').click();
  await expect(page.locator('#opsFolders')).toBeVisible();
}

test('M2-4b 폴더: 펼치면 목록(초안·공개 표시), 만들기 → 곡 저장 → 공개 요청 본문', async ({ page }) => {
  const server = folderServer([]);
  await openOps(page, server);
  await expect(page.locator('#opsFoldersEmpty')).toBeVisible();
  expect(server.calls.map((c) => c.method + ' ' + c.path)).toEqual(['GET /api/v1/admin/shared-folders']);

  // 이달의 곡 만들기: 달 기본값 = KST 다음 달. 사유는 입력칸 없이 작업 이름으로 자동(UX0-2 O1, 아래 요청 본문에서 확인)
  await page.locator('#opsNewOpen').click();
  const dialog = page.locator('#opsFolderDialog');
  await expect(dialog).toBeVisible();
  const createDialog = await dialog.elementHandle();
  await expect(page.getByRole('combobox', { name: '종류' })).toHaveCount(1);
  await pickOption(page, 'opsNewKind', 'monthly_pick');
  await expect(page.locator('#opsNewMonth')).toHaveValue(/^\d{4}-\d{2}$/);
  await page.locator('#opsNewMonth').fill('2026-12');
  await page.locator('#opsNewTitle').fill(' 12월의 곡 ');
  await expect(page.locator('#opsNewReason')).toHaveCount(0);
  await page.locator('#opsNewCreate').click();

  await expect(dialog).toBeVisible();
  expect(await createDialog.evaluate(node => node === document.getElementById('opsFolderDialog'))).toBe(true);
  await expect(page.locator('#opsEdTitle')).toHaveValue('12월의 곡');
  await expect(page.locator('#opsModalMsg')).toHaveText('만들었어요. 곡을 넣고 공개하세요.');
  await expect(page.locator('.opsFolderRow')).toHaveCount(1);
  await expect(page.locator('.opsFolderRow .opsFolderState')).toHaveText('초안');
  // UX0-2 O3: 편집은 연필 아이콘 버튼(이름·툴팁 '<제목> 편집'), 상태 칩과 같은 32px 높이·세로 가운데
  const pickBtn = page.locator('.opsFolderRow .opsFolderPick');
  await expect(pickBtn).toHaveAttribute('aria-label', '12월의 곡 편집');
  await expect(pickBtn).toHaveAttribute('title', '12월의 곡 편집');
  await expect(pickBtn).toHaveText('');
  const rowEnd = await page.locator('.opsFolderRow').first().evaluate((row) => {
    const c = row.querySelector('.opsFolderState').getBoundingClientRect();
    const b = row.querySelector('.opsFolderPick').getBoundingClientRect();
    return { chip: c.height, btn: [b.width, b.height], dy: Math.abs((c.top + c.bottom) / 2 - (b.top + b.bottom) / 2) };
  });
  expect(rowEnd.chip).toBe(32);
  expect(rowEnd.btn).toEqual([32, 32]);
  expect(rowEnd.dy).toBeLessThanOrEqual(0.5);

  // 곡 추가: 주소 붙여넣기 → ID, 틀린 주소는 안내
  await page.locator('#opsAddVideo').fill('https://example.com/not-youtube');
  await page.locator('#opsAddItem').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('유튜브 주소나 영상 ID(11자)를 넣어 주세요.');
  await page.locator('#opsAddVideo').fill('https://www.youtube.com/watch?v=abcdefghij1&t=10');
  await page.locator('#opsAddItem').click();
  await page.locator('#opsAddVideo').fill('abcdefghij2');
  await page.locator('#opsAddVideo').press('Enter');
  await expect(page.locator('.opsItem')).toHaveCount(2);
  await expect(page.locator('#opsItemCount')).toHaveText('2 / 5곡');
  const first = page.locator('.opsItem').first();
  await first.locator('.opsItemA').fill('0:12');
  await first.locator('.opsItemB').fill('48');
  await first.locator('.opsItemRate').fill('0.75');
  await first.locator('.opsItemNote').fill('인트로 리프');
  await expect(page.locator('#opsEdReason')).toHaveCount(0);
  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('저장했어요');
  await expect(first.locator('.opsItemTitle')).toContainText('YouTube 제목 abcdefghij1');

  // 공개
  await expect(page.locator('#opsEdPublish')).toHaveAttribute('aria-checked', 'false');
  await page.locator('#opsEdPublish').click();
  await expect(page.locator('#opsEdPublish')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.opsFolderRow .opsFolderState')).toHaveText('공개');

  expect(writes(server.calls)).toEqual([
    {
      method: 'POST',
      path: '/api/v1/admin/shared-folders',
      body: { kind: 'monthly_pick', titleI18n: { ko: '12월의 곡' }, month: '2026-12', reason: '이달의 곡 2026-12 만들기' },
    },
    {
      method: 'PUT',
      path: '/api/v1/admin/shared-folders/00000000-0000-4000-8000-000000000399/items',
      body: {
        items: [
          { videoId: 'abcdefghij1', a: 12, b: 48, rate: 0.75, noteI18n: { ko: '인트로 리프' } },
          { videoId: 'abcdefghij2', a: null, b: null, rate: 1 },
        ],
        reason: '이달의 곡 2026-12 곡 교체',
      },
    },
    {
      method: 'PATCH',
      path: '/api/v1/admin/shared-folders/00000000-0000-4000-8000-000000000399',
      body: { isPublic: true, reason: '이달의 곡 2026-12 공개' },
    },
  ]);
});

const MONTHLY_FULL = {
  folder: folderDto({
    id: '00000000-0000-4000-8000-000000000301',
    kind: 'monthly_pick',
    title: '12월의 곡',
    titleI18n: { ko: '12월의 곡', en: 'Picks of December' },
    descriptionI18n: { ko: '연말 분위기', en: 'Year-end mood' },
    month: '2026-12',
    itemCount: 5,
    isPublic: true,
    publishedAt: '2026-11-01T00:00:00Z',
  }),
  items: [1, 2, 3, 4, 5].map((n, i) => itemDto('abcdefghij' + n, i, { noteI18n: { ko: '설명 ' + n, en: 'Note ' + n } })),
};

test('M2-4b 이달의 곡 5곡이면 6곡째 추가가 막힌다, 곡 저장에 en 설명 보존', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  await openOps(page, server);
  await page.locator('.opsFolderRow .opsFolderPick').first().click();
  await expect(page.locator('.opsItem')).toHaveCount(5);
  await expect(page.locator('#opsItemCount')).toHaveText('5 / 5곡');
  await page.locator('#opsAddVideo').fill('abcdefghij6');
  await expect(page.locator('#opsAddItem')).toBeDisabled();
  await expect(page.locator('#opsItemsMax')).toHaveText('이달의 곡은 5곡까지예요. 한 곡을 빼고 넣어 주세요.');

  // 한 곡 빼면 다시 추가 가능
  await page.locator('.opsItem').nth(4).locator('.opsItemDel').click();
  await expect(page.locator('#opsAddItem')).toBeEnabled();
  await page.locator('.opsItem').first().locator('.opsItemNote').fill('새 설명');
  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('저장했어요');
  const put = writes(server.calls)[0];
  expect(put.method).toBe('PUT');
  expect(put.body.items).toHaveLength(4);
  expect(put.body.items[0].noteI18n).toEqual({ ko: '새 설명', en: 'Note 1' });
  expect(put.body.items[1].noteI18n).toEqual({ ko: '설명 2', en: 'Note 2' });
});

test('M2-4b 정보 수정: PATCH 본문에 기존 en 보존, 바뀐 칸만 보낸다', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  await openOps(page, server);
  await page.locator('.opsFolderRow .opsFolderPick').first().click();
  await expect(page.locator('#opsEdTitle')).toHaveValue('12월의 곡');
  await page.locator('#opsEdTitle').fill('12월 추천곡');
  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('저장했어요');
  await expect(page.locator('.opsFolderRow').first()).toContainText('12월 추천곡');
  expect(writes(server.calls)).toEqual([
    {
      method: 'PATCH',
      path: '/api/v1/admin/shared-folders/00000000-0000-4000-8000-000000000301',
      body: { titleI18n: { ko: '12월 추천곡', en: 'Picks of December' }, reason: '이달의 곡 2026-12 정보 수정' },
    },
  ]);
  // 설명을 비우면 ko만 빠지고 en은 남는다
  await page.locator('#opsEdDesc').fill('');
  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('저장했어요');
  expect(writes(server.calls)[1].body).toEqual({ descriptionI18n: { en: 'Year-end mood' }, reason: '이달의 곡 2026-12 정보 수정' });
});

test('M2-4b 잘못된 구간은 저장하지 않는다', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  await openOps(page, server);
  await page.locator('.opsFolderRow .opsFolderPick').first().click();
  await page.locator('#opsEdTitle').fill('곡 오류와 함께 바뀐 제목');
  const first = page.locator('.opsItem').first();
  await first.locator('.opsItemA').fill('1:00');
  await first.locator('.opsItemB').fill('0:30');
  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('1번 곡: 끝이 시작보다 뒤여야 해요.');
  expect(writes(server.calls)).toEqual([]);
});

test('M2-4b 서버 400(곡 상한)은 서버 문장을 그대로 보인다', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  await open(page, {
    ...STATES.user,
    me: { role: 'owner' },
    routes: [
      server.route,
      [
        (url) => url.pathname.endsWith('/items'),
        (route) => json(route, { error: 'INVALID_INPUT', message: '이달의 곡은 5개까지 넣을 수 있습니다.', detail: { max: 5 } }, 400),
      ],
    ],
  });
  await page.locator('#hOps').click();
  await page.locator('.opsFolderRow .opsFolderPick').first().click();
  await page.locator('.opsItemNote').first().fill('저장할 설명');
  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('이달의 곡은 5개까지 넣을 수 있습니다.');
});

test('M2-4b 삭제: 확인 → DELETE 사유, 목록에서 빠진다. 확인 취소면 요청 없음', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  await openOps(page, server);
  await page.locator('.opsFolderRow .opsFolderPick').first().click();
  page.once('dialog', (d) => d.dismiss());
  await page.locator('#opsEdDelete').click();
  await expect(page.locator('#opsFolderDialog')).toBeVisible();
  expect(writes(server.calls)).toEqual([]);

  page.once('dialog', (d) => d.accept());
  await page.locator('#opsEdDelete').click();
  await expect(page.locator('#opsFolderDialog')).toHaveCount(0);
  await expect(page.locator('#opsFoldersEmpty')).toBeVisible();
  await expect(page.locator('#opsNewOpen')).toBeFocused();
  await expect(page.locator('#opsFolderMsg')).toHaveText('삭제했어요');
  expect(writes(server.calls)).toEqual([
    { method: 'DELETE', path: '/api/v1/admin/shared-folders/00000000-0000-4000-8000-000000000301', body: { reason: '이달의 곡 2026-12 삭제' } },
  ]);
});


for (const pathname of ['/community.html#ops', '/settings.html#opsFolders']) {
  test(`UX2-2 768×600 생성·편집 머리와 푸터가 창 안에 표시된다 ${pathname}`, async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 600 });
    const server = folderServer([MONTHLY_FULL]);
    await mockApp(page, { ...STATES.user, me: { role: 'owner' }, routes: [server.route] });
    await page.goto(pathname);
    const dialog = page.locator('#opsFolderDialog');
    const expectInside = async (...ids) => {
      await expect(dialog).toBeVisible();
      expect((await dialog.boundingBox()).width).toBe(720);
      for (const id of ids) {
        const box = await page.locator(id).boundingBox();
        expect(box, id).not.toBeNull();
        expect(box.x, id).toBeGreaterThanOrEqual(0);
        expect(box.y, id).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, id).toBeLessThanOrEqual(768);
        expect(box.y + box.height, id).toBeLessThanOrEqual(600);
      }
    };
    await page.locator('#opsNewOpen').click();
    await expectInside('#opsModalTitle', '#opsModalClose', '#opsNewCreate');
    await expect(page.locator('#opsNewTitle')).toBeFocused();
    const kind = page.locator('#opsNewKind');
    await kind.click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(kind).toBeFocused();
    await pickOption(page, 'opsNewKind', 'monthly_pick');
    await expect(page.locator('#opsNewMonth')).toBeVisible();
    await page.locator('#opsModalClose').click();
    await expect(page.locator('#opsNewOpen')).toBeFocused();

    await page.locator('.opsFolderPick').click();
    await expectInside('#opsModalTitle', '#opsEdPublish', '#opsModalClose', '#opsEdDelete', '#opsEdSave');
    expect((await dialog.boundingBox()).height).toBeLessThanOrEqual(528);
    await expect(page.locator('#opsModalTitle')).toBeFocused();
    await page.locator('#opsVerifiedChannelsLink').click();
    await expect(page).toHaveURL(/settings\.html#opsVerifiedChannels$/);
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#opsChUrl')).toBeVisible();
  });
}

test('UX2-2 설정에서 미저장 편집 중 검증 채널 이동을 확인한다', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  await mockApp(page, { ...STATES.user, me: { role: 'owner' }, routes: [server.route] });
  await page.goto('/settings.html#opsFolders');
  await page.locator('.opsFolderPick').click();
  const dialog = page.locator('#opsFolderDialog');
  const title = page.locator('#opsEdTitle');
  const note = page.locator('.opsItemNote').first();
  const link = page.locator('#opsVerifiedChannelsLink');
  await title.fill('미저장 제목');
  await note.fill('미저장 곡 메모');

  const prompts = [];
  page.once('dialog', async prompt => {
    prompts.push(prompt.message());
    await prompt.dismiss();
  });
  await link.click();
  await expect(page).toHaveURL(/settings\.html#opsFolders$/);
  await expect(dialog).toBeVisible();
  await expect(title).toHaveValue('미저장 제목');
  await expect(note).toHaveValue('미저장 곡 메모');

  page.once('dialog', async prompt => {
    prompts.push(prompt.message());
    await prompt.accept();
  });
  await link.click();
  await expect(page).toHaveURL(/settings\.html#opsVerifiedChannels$/);
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#opsVerifiedChannels')).toBeFocused();
  expect(prompts).toEqual(Array(2).fill('저장하지 않은 변경이 있어요. 닫을까요?'));
  expect(writes(server.calls)).toEqual([]);
});

test('UX2-2 390×844 하단 시트에서 본문만 스크롤되고 머리·푸터와 포커스가 유지된다', async ({ page }) => {
  await openOps(page, folderServer([MONTHLY_FULL]));
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = page.locator('.opsFolderPick');
  await trigger.click();
  const dialog = page.locator('#opsFolderDialog');
  const box = await dialog.boundingBox();
  expect(box.width).toBe(390);
  expect(Math.abs(box.y + box.height - 844)).toBeLessThanOrEqual(2);

  const save = page.locator('#opsEdSave');
  const publish = page.locator('#opsEdPublish');
  const [headBefore, footBefore] = await Promise.all([publish.boundingBox(), save.boundingBox()]);
  const scroll = await dialog.locator('#opsSecInfo').evaluate(el => {
    const body = el.parentElement;
    body.scrollTop = body.scrollHeight;
    return {
      top: body.scrollTop,
      overflow: Math.max(0, body.scrollWidth - body.clientWidth, document.documentElement.scrollWidth - window.innerWidth),
    };
  });
  expect(scroll.top).toBeGreaterThan(0);
  expect(scroll.overflow).toBe(0);
  expect(await publish.boundingBox()).toEqual(headBefore);
  expect(await save.boundingBox()).toEqual(footBefore);

  await save.focus();
  await page.keyboard.press('Tab');
  await expect(publish).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(save).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('UX2-2 통합 저장은 순서대로 요청하고 부분 실패 재시도에서 곡만 전송한다', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  const calls = [];
  let failItems = true;
  await mockApp(page, {
    ...STATES.user, me: { role: 'owner' },
    routes: [[server.route[0], route => {
      const method = route.request().method();
      if (method !== 'GET') calls.push(method);
      if (method === 'PUT' && failItems) return json(route, { message: '곡을 저장하지 못했어요.' }, 400);
      return server.route[1](route);
    }]],
  });
  await page.goto('/community.html#ops');
  await page.locator('.opsFolderPick').click();
  const save = page.locator('#opsEdSave');
  const message = page.locator('#opsModalMsg');
  await expect(save).toHaveCount(1);
  await expect(page.locator('#opsItemsSave, #opsEditor, #opsNewForm')).toHaveCount(0);
  await save.click();
  await expect(message).toHaveText('바뀐 내용이 없어요.');
  expect(calls).toEqual([]);

  await page.locator('#opsEdTitle').fill('함께 저장하는 제목');
  await page.locator('#opsEdDesc').fill('함께 저장하는 설명');
  await page.locator('.opsItemDown').first().click();
  await page.locator('.opsItemA').first().fill('0:20');
  await save.click();
  await expect(message).toHaveText('곡을 저장하지 못했어요.');
  await expect(message).toHaveAttribute('role', 'alert');
  expect(calls).toEqual(['PATCH', 'PUT']);
  await expect(page.locator('.opsFolderRow')).toContainText('함께 저장하는 제목');
  await expect(page.locator('.opsItemA').first()).toHaveValue('0:20');
  expect(writes(server.calls)[0].body).toMatchObject({
    titleI18n: { ko: '함께 저장하는 제목', en: 'Picks of December' },
    descriptionI18n: { ko: '함께 저장하는 설명', en: 'Year-end mood' },
  });
  failItems = false;
  await save.click();
  await expect(message).toHaveText('저장했어요');
  await expect(message).toHaveAttribute('role', 'status');
  expect(await message.evaluate(el => {
    const color = getComputedStyle(el).color;
    el.style.color = 'var(--bad)';
    const expected = getComputedStyle(el).color;
    el.style.removeProperty('color');
    return color === expected;
  })).toBe(true);
  expect(calls).toEqual(['PATCH', 'PUT', 'PUT']);
  expect(writes(server.calls)[1].body.items[0]).toMatchObject({
    videoId: 'abcdefghij2', a: 20, noteI18n: { en: 'Note 2' },
  });
  await save.click();
  await expect(message).toHaveText('바뀐 내용이 없어요.');
  expect(calls).toEqual(['PATCH', 'PUT', 'PUT']);
});

test('UX2-2 미저장 닫기 확인과 하위 cancel, 공개 처리 중 입력 보존', async ({ page }) => {
  const server = folderServer([MONTHLY_FULL]);
  let releasePatch;
  const pending = new Promise(resolve => { releasePatch = resolve; });
  let patchStarted;
  const arrived = new Promise(resolve => { patchStarted = resolve; });
  let patches = 0;
  await mockApp(page, {
    ...STATES.user, me: { role: 'owner' },
    routes: [[server.route[0], async route => {
      if (route.request().method() === 'PATCH') {
        patches++;
        patchStarted();
        await pending;
      }
      await server.route[1](route);
    }]],
  });
  await page.goto('/community.html#ops');
  const trigger = page.locator('.opsFolderPick');
  const dialog = page.locator('#opsFolderDialog');
  const title = page.locator('#opsEdTitle');
  const publish = page.locator('#opsEdPublish');
  await trigger.click();
  await title.fill('미저장 제목');
  await title.dispatchEvent('cancel', { bubbles: true });
  await expect(dialog).toBeVisible();
  await expect(title).toHaveValue('미저장 제목');

  await publish.click();
  await arrived;
  await expect(publish).toBeDisabled();
  await publish.evaluate(el => el.click());
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  expect(patches).toBe(1);
  releasePatch();
  await expect(publish).toHaveAttribute('aria-checked', 'false');
  await expect(publish).toBeFocused();
  await expect(title).toHaveValue('미저장 제목');
  await expect(page.locator('.opsFolderState')).toHaveText('초안');

  const close = [
    () => page.locator('#opsModalClose').click(),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(2, 2),
  ];
  for (const [i, attempt] of close.entries()) {
    page.once('dialog', async prompt => {
      expect(prompt.message()).toBe('저장하지 않은 변경이 있어요. 닫을까요?');
      await prompt.dismiss();
    });
    await attempt();
    await expect(title).toHaveValue('미저장 제목');

    page.once('dialog', prompt => prompt.accept());
    await attempt();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    if (i < close.length - 1) {
      await trigger.click();
      await title.fill('미저장 제목');
    }
  }
});

// ---- WP-3 운영 화면 후속 M2-4c (개발산출물/명세/WP_구현명세.md §4·§5 WP3-E1~E6) ----

/** 사용자 관리 쓰기 API 가짜 서버. 요청은 calls에 쌓는다 */
function userServer() {
  const state = { user: { ...TARGET } };
  const calls = [];
  const handler = (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    if (url.pathname === '/api/v1/admin/users') return json(route, { users: [state.user] });
    const body = req.postDataJSON();
    calls.push({ method, path: url.pathname.replace(`/api/v1/admin/users/${TARGET.id}`, ''), body });
    if (url.pathname.endsWith('/tier-override')) {
      state.user = { ...state.user, tierOverride: body.tier, tierOverrideUntil: body.until, tier: body.tier || state.user.billingTier };
      return json(route, state.user);
    }
    if (url.pathname.endsWith('/credits')) {
      const credits = { ...state.user.credits };
      credits[body.bucket] += body.delta;
      state.user = { ...state.user, credits };
      return json(route, { credits, ledgerId: 7 });
    }
    if (url.pathname.endsWith('/public-name')) return json(route, { userId: TARGET.id, publicName: null });
    return json(route, {}, 400);
  };
  return { calls, route: [(url) => url.pathname.startsWith('/api/v1/admin/users'), handler] };
}

async function openUser(page, server, extraRoutes = []) {
  await open(page, { ...STATES.user, me: { role: 'owner' }, routes: [server.route, ...extraRoutes] });
  await page.locator('#hOps').click();
  await page.locator('#opsEmail').fill(TARGET.email);
  await page.locator('#opsSearch').click();
  await expect(page.locator('#opsTierForm')).toBeVisible();
}

test('WP3-E1 티어 override: 저장 본문(KST 23:59:59 ISO)·해제 본문, 크리에이터 기본 사유는 비운다', async ({ page }) => {
  const server = userServer();
  await openUser(page, server);
  await expect(page.locator('#opsTierUntil')).toBeDisabled(); // 해제 상태는 만료일 없음
  await expect(page.locator('#opsUserCredits')).toHaveText('크레딧 구매 0 / 월 10');

  await pickOption(page, 'opsTierSel', 'pro_plus');
  await expect(page.locator('#opsReason')).toHaveValue(''); // '크리에이터 지정'이 남아 감사 기록에 쓰이지 않게
  await expect(page.locator('#opsTierSave')).toBeDisabled();
  await page.locator('#opsTierUntil').fill('2027-01-01');
  await page.locator('#opsReason').fill(' 베타 보상 ');
  await page.locator('#opsTierSave').click();
  await expect(page.locator('#opsMsg')).toHaveText('✓ 티어 override를 저장했어요');
  await expect(page.locator('#opsUserInfo')).toContainText('override');
  await expect(page.locator('#opsUserInfo')).toContainText('~2027-01-01');
  await expect(page.locator('#opsTierUntil')).toHaveValue('2027-01-01');

  await pickOption(page, 'opsTierSel', 'none');
  await expect(page.locator('#opsReason')).toHaveValue(' 베타 보상 '); // 직접 쓴 사유는 그대로(보낼 때만 trim)
  await page.locator('#opsTierSave').click();
  await expect(page.locator('#opsMsg')).toHaveText('✓ 티어 override를 해제했어요');
  await expect(page.locator('#opsUserInfo')).not.toContainText('override');
  expect(server.calls).toEqual([
    { method: 'PUT', path: '/tier-override', body: { tier: 'pro_plus', until: '2027-01-01T14:59:59.000Z', reason: '베타 보상' } },
    { method: 'PUT', path: '/tier-override', body: { tier: null, until: null, reason: '베타 보상' } },
  ]);
});

test('WP3-E1 티어 저장 지연 응답이 새로 찾은 사용자의 대상과 티어를 덮지 않는다', async ({ page }) => {
  const other = {
    ...TARGET,
    id: '00000000-0000-4000-8000-000000000003',
    email: 'other@example.com',
    tierOverride: 'free',
    tierOverrideUntil: '2027-02-01T14:59:59.000Z',
    creatorBio: '다른 사용자의 소개',
  };
  const tierPath = `/api/v1/admin/users/${TARGET.id}/tier-override`;
  let releaseTier;
  const pendingTier = new Promise((resolve) => { releaseTier = resolve; });
  await openUser(page, userServer(), [
    [(url) => url.pathname === '/api/v1/admin/users' && url.searchParams.get('email') === other.email,
      (route) => json(route, { users: [other] })],
    [(url) => url.pathname === tierPath, async (route) => {
      await pendingTier;
      return json(route, { ...TARGET, tier: 'pro_plus', tierOverride: 'pro_plus', tierOverrideUntil: '2027-01-01T14:59:59.000Z' });
    }],
  ]);
  await pickOption(page, 'opsTierSel', 'pro_plus');
  await page.locator('#opsTierUntil').fill('2027-01-01');
  await page.locator('#opsReason').fill('베타 보상');

  const tierRequest = page.waitForRequest((req) => req.method() === 'PUT' && new URL(req.url()).pathname === tierPath);
  try {
    await page.locator('#opsTierSave').click();
    await tierRequest;
    await page.locator('#opsEmail').fill(other.email);
    await page.locator('#opsSearch').click();
    await expect(page.locator('#opsUserInfo')).toContainText(other.email);
  } finally {
    releaseTier();
  }

  await expect(page.locator('#opsMsg')).toHaveText('✓ 티어 override를 저장했어요');
  await expect(page.locator('#opsUserInfo')).toContainText(other.email);
  await expect(page.locator('#opsTierSel')).toHaveText('free');
  await expect(page.locator('#opsTierUntil')).toHaveValue('2027-02-01');
  await expect(page.locator('#opsBio')).toHaveValue(other.creatorBio);
});

test('WP3-E2 크레딧: delta 0·소수는 막고 음수는 차감으로 보낸다', async ({ page }) => {
  const server = userServer();
  await openUser(page, server);
  await page.locator('#opsReason').fill('환불 정정');
  await page.locator('#opsCreditDelta').fill('0');
  await expect(page.locator('#opsCreditSave')).toBeDisabled();
  await expect(page.locator('#opsCreditHint')).toHaveText('0이 아닌 정수만 넣을 수 있어요.');
  await page.locator('#opsCreditDelta').fill('1.5');
  await expect(page.locator('#opsCreditSave')).toBeDisabled();
  await page.locator('#opsCreditDelta').fill('-3');
  await expect(page.locator('#opsCreditHint')).toHaveCount(0);
  await pickOption(page, 'opsCreditBucket', 'monthly');
  await page.locator('#opsCreditSave').click();
  await expect(page.locator('#opsMsg')).toHaveText('✓ 크레딧을 차감했어요');
  await expect(page.locator('#opsUserCredits')).toHaveText('크레딧 구매 0 / 월 7');
  await expect(page.locator('#opsCreditDelta')).toHaveValue('');

  await page.locator('#opsCreditDelta').fill('5');
  await pickOption(page, 'opsCreditBucket', 'purchased');
  await page.locator('#opsCreditSave').click();
  await expect(page.locator('#opsUserCredits')).toHaveText('크레딧 구매 5 / 월 7');
  expect(server.calls).toEqual([
    { method: 'POST', path: '/credits', body: { delta: -3, bucket: 'monthly', reason: '환불 정정' } },
    { method: 'POST', path: '/credits', body: { delta: 5, bucket: 'purchased', reason: '환불 정정' } },
  ]);
});

test('WP3-E3 공개 이름 초기화: 확인 취소면 요청 없음, 확인하면 DELETE 사유', async ({ page }) => {
  const server = userServer();
  await openUser(page, server);
  await page.locator('#opsReason').fill('');
  await expect(page.locator('#opsPublicNameReset')).toBeDisabled();
  await page.locator('#opsReason').fill('부적절한 이름');
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    return d.dismiss();
  });
  await page.locator('#opsPublicNameReset').click();
  await expect.poll(() => asked).toContain('creator@example.com');
  expect(asked).toContain('부적절한 이름');
  expect(server.calls).toEqual([]);

  page.once('dialog', (d) => d.accept());
  await page.locator('#opsPublicNameReset').click();
  await expect(page.locator('#opsMsg')).toHaveText('✓ 공개 이름을 초기화했어요');
  expect(server.calls).toEqual([{ method: 'DELETE', path: '/public-name', body: { reason: '부적절한 이름' } }]);
});

const REPORT_FOLDER = '00000000-0000-4000-8000-000000000500';
function reportDto(id, over = {}) {
  return {
    id,
    folderId: REPORT_FOLDER,
    folderTitle: '재즈 기초 50',
    folderHidden: false,
    ownerId: '00000000-0000-4000-8000-000000000501',
    ownerPublicName: '닉네임',
    reporterId: '00000000-0000-4000-8000-000000000502',
    reason: 'spam',
    detail: '광고 링크 반복',
    status: 'open',
    createdAt: '2026-11-30T16:00:00Z', // KST 12-01
    resolvedAt: null,
    ...over,
  };
}

/** 가짜 신고 서버: GET /reports?status, PATCH /reports/{id}(conflict에 든 id는 409), PATCH /shared-folders/{id}(숨김) */
function reportServer() {
  const state = { reports: [reportDto(1), reportDto(2, { folderTitle: '블루스 연습', reason: 'abuse', detail: '' })], hidden: false, conflict: new Set() };
  const calls = [];
  const handler = (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const body = method === 'GET' ? null : req.postDataJSON();
    calls.push({ method, path: url.pathname + url.search, body });
    const withHidden = (r) => ({ ...r, folderHidden: state.hidden });
    if (method === 'GET') {
      const status = url.searchParams.get('status');
      return json(route, { rows: state.reports.filter((r) => r.status === status).map(withHidden) });
    }
    if (url.pathname.startsWith('/api/v1/admin/shared-folders/')) {
      state.hidden = body.hidden;
      return json(route, folderDto({ id: REPORT_FOLDER, kind: 'user', hidden: body.hidden }));
    }
    const id = Number(url.pathname.split('/').pop());
    const found = state.reports.find((r) => r.id === id);
    if (state.conflict.has(id)) {
      found.status = 'resolved';
      return json(route, { error: 'CONFLICT', message: '이미 처리한 신고입니다.' }, 409);
    }
    found.status = body.status;
    found.resolvedAt = '2026-12-01T16:00:00Z';
    return json(route, withHidden(found));
  };
  return {
    state,
    calls,
    route: [(url) => url.pathname.startsWith('/api/v1/admin/reports') || url.pathname === `/api/v1/admin/shared-folders/${REPORT_FOLDER}`, handler],
  };
}

test('WP3-E4 신고: 대기 목록·건수, 숨김·처리 뒤 다시 조회, 409는 목록 새로 고침, 탭 전환', async ({ page }) => {
  const server = reportServer();
  await open(page, { ...STATES.user, me: { role: 'owner' }, routes: [server.route] });
  await page.locator('#hOps').click();
  await expect(page.locator('#opsReportTab-open')).toHaveText('대기 2');
  await expect(page.locator('#opsReportTab-open')).toHaveAttribute('aria-selected', 'true');
  const rows = page.locator('.opsReportRow');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('by 닉네임 · 12-01');
  await expect(rows.first()).toContainText('spam — 광고 링크 반복');
  await expect(rows.first().locator('.opsReportHide')).toBeDisabled(); // 사유 없음

  await page.locator('#opsReportReason').fill('스팸 확인');
  await rows.first().locator('.opsReportHide').click();
  await expect(page.locator('#opsReportMsg')).toHaveText('✓ 폴더를 숨겼어요');
  await expect(rows.first().locator('.opsReportHidden')).toHaveText('숨김');
  await expect(rows.first().locator('.opsReportHide')).toHaveText('숨김 해제');

  await rows.nth(1).locator('.opsReportResolve').click();
  await expect(page.locator('#opsReportMsg')).toHaveText('✓ 처리했어요');
  await expect(rows).toHaveCount(1);
  await expect(page.locator('#opsReportTab-open')).toHaveText('대기 1');

  // 다른 운영자가 먼저 처리한 신고 → 409 → 목록을 새로 불러온다
  server.state.conflict.add(1);
  await rows.first().locator('.opsReportDismiss').click();
  await expect(page.locator('#opsReportMsg')).toHaveText('이미 처리한 신고예요. 목록을 새로 불러왔어요.');
  await expect(page.locator('#opsReportsEmpty')).toBeVisible();

  await page.locator('#opsReportTab-resolved').click();
  await expect(page.locator('#opsReportTab-resolved')).toHaveAttribute('aria-selected', 'true');
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator('.opsReportResolve')).toHaveCount(0); // 처리된 행은 버튼 없음
  await expect(page.locator('#opsReportReason')).toHaveCount(0);

  expect(server.calls.map((c) => [c.method, c.path, c.body])).toEqual([
    ['GET', '/api/v1/admin/reports?status=open&limit=50', null],
    ['PATCH', `/api/v1/admin/shared-folders/${REPORT_FOLDER}`, { hidden: true, hiddenReason: '스팸 확인', reason: '스팸 확인' }],
    ['GET', '/api/v1/admin/reports?status=open&limit=50', null],
    ['PATCH', '/api/v1/admin/reports/2', { status: 'resolved', reason: '스팸 확인' }],
    ['GET', '/api/v1/admin/reports?status=open&limit=50', null],
    ['PATCH', '/api/v1/admin/reports/1', { status: 'dismissed', reason: '스팸 확인' }],
    ['GET', '/api/v1/admin/reports?status=open&limit=50', null],
    ['GET', '/api/v1/admin/reports?status=resolved&limit=50', null],
  ]);
});

for (const outcome of [
  { status: 200, message: '✓ 처리했어요' },
  { status: 409, message: '이미 처리한 신고예요. 목록을 새로 불러왔어요.' },
]) {
  test(`WP3-E4 신고 처리 중 미조회 탭 전환: ${outcome.status} 재조회 후 선택한 탭이 표시된다`, async ({ page }) => {
    const server = reportServer();
    if (outcome.status === 409) server.state.conflict.add(1);
    const [matchesReport, handleReport] = server.route;
    let releasePatch;
    const pendingPatch = new Promise((resolve) => { releasePatch = resolve; });
    let releaseResolved;
    const pendingResolved = new Promise((resolve) => { releaseResolved = resolve; });
    await open(page, {
      ...STATES.user,
      me: { role: 'owner' },
      routes: [[matchesReport, async (route) => {
        const req = route.request();
        if (req.method() === 'PATCH') await pendingPatch;
        if (new URL(req.url()).searchParams.get('status') === 'resolved') await pendingResolved;
        return handleReport(route);
      }]],
    });
    await page.locator('#hOps').click();
    await expect(page.locator('#opsReportTab-open')).toHaveText('대기 2');
    await page.locator('#opsReportReason').fill('스팸 확인');
    const resolvedTab = page.locator('#opsReportTab-resolved');
    const patch = page.waitForRequest((req) => req.method() === 'PATCH' && matchesReport(new URL(req.url())));
    try {
      await page.locator('[data-report-id="1"] .opsReportResolve').click();
      await patch;
      await resolvedTab.click();
      await expect(resolvedTab).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#opsReportsLoading')).toBeVisible();
      releasePatch();
      // 대기 목록 재조회가 반영된 뒤 처리됨 응답을 내려, 공용 seq에 의해 버려지는 순서를 재현한다.
      await expect(page.locator('#opsReportMsg')).toHaveText(outcome.message);
      await expect(page.locator('#opsReportTab-open')).toHaveText('대기 1');
    } finally {
      releasePatch();
      releaseResolved();
    }

    await expect(page.locator('[data-report-id="1"]')).toContainText('재즈 기초 50');
    await expect(page.locator('#opsReportsLoading')).toHaveCount(0);
  });
}

function auditDto(id, over = {}) {
  return {
    id,
    actorId: '00000000-0000-4000-8000-000000000001',
    action: 'tier_override',
    targetUserId: TARGET.id,
    targetId: null,
    before: { tierOverride: null },
    after: { tierOverride: 'pro' },
    reason: '베타 보상 ' + id,
    createdAt: '2026-12-02T01:31:00Z', // KST 12-02 10:31
    ...over,
  };
}

test('WP3-E5 감사 기록: 50행 → 더 보기(limit=200), 찾은 사용자만 필터, 펼치면 before/after', async ({ page }) => {
  const audits = [];
  await open(page, {
    ...STATES.user,
    me: { role: 'owner' },
    routes: [
      [(url) => url.pathname === '/api/v1/admin/users', (route) => json(route, { users: [TARGET] })],
      [
        (url) => url.pathname === '/api/v1/admin/audit',
        (route) => {
          const q = new URL(route.request().url()).searchParams;
          audits.push(q.toString());
          const n = Number(q.get('limit')) === 200 ? 60 : 50;
          const rows = Array.from({ length: n }, (_, i) => auditDto(i + 1, i % 2 ? { targetUserId: null, targetId: REPORT_FOLDER, action: 'folder_hide' } : {}));
          return json(route, { rows: q.get('targetUserId') ? rows.filter((r) => r.targetUserId === q.get('targetUserId')) : rows });
        },
      ],
    ],
  });
  await page.locator('#hOps').click();
  const rows = page.locator('.opsAuditRow');
  await expect(rows).toHaveCount(50);
  await expect(page.locator('#opsAuditOnlyUser')).toHaveCount(0); // 사용자를 찾기 전에는 필터 없음
  const first = rows.first();
  await expect(first.locator('summary')).toContainText('12-02 10:31');
  await expect(first.locator('.opsAuditAction')).toHaveText('tier_override');
  await expect(rows.nth(1).locator('.opsAuditTarget')).toHaveText('대상 00000000…');
  await first.locator('summary').click();
  await expect(first.locator('pre').first()).toContainText('"tierOverride": null');
  await expect(first.locator('pre').nth(1)).toContainText('"tierOverride": "pro"');

  await page.locator('#opsAuditMore').click();
  await expect(rows).toHaveCount(60);
  await expect(page.locator('#opsAuditMore')).toHaveCount(0);

  await page.locator('#opsEmail').fill(TARGET.email);
  await page.locator('#opsSearch').click();
  await expect(first.locator('.opsAuditTarget')).toHaveText(TARGET.email); // 찾은 사용자는 이메일로
  await page.locator('#opsAuditOnlyUser').check();
  await expect(rows).toHaveCount(30);
  expect(audits).toEqual(['limit=50', 'limit=200', `targetUserId=${TARGET.id}&limit=200`]);
});

test('WP3-E6 운영 폴더 곡 ▲▼: 처음·끝 막힘, 바꾼 순서대로 PUT items', async ({ page }) => {
  const server = folderServer([
    {
      folder: folderDto({ title: '재즈 입문', titleI18n: { ko: '재즈 입문' }, itemCount: 3 }),
      items: [1, 2, 3].map((n, i) => itemDto('abcdefghij' + n, i)),
    },
  ]);
  await openOps(page, server);
  await page.locator('.opsFolderRow .opsFolderPick').first().click();
  const items = page.locator('.opsItem');
  await expect(items).toHaveCount(3);
  await expect(items.first().getByRole('button', { name: '위로' })).toBeDisabled();
  await expect(items.last().getByRole('button', { name: '아래로' })).toBeDisabled();

  await items.first().getByRole('button', { name: '아래로' }).click(); // 2 1 3
  await items.last().getByRole('button', { name: '위로' }).click(); // 2 3 1
  await expect(items.first().locator('.opsItemTitle')).toContainText('abcdefghij2');
  await expect(items.first().getByRole('button', { name: '위로' })).toBeDisabled();
  expect(writes(server.calls)).toEqual([]); // 저장 전에는 요청 없음

  await page.locator('#opsEdSave').click();
  await expect(page.locator('#opsModalMsg')).toHaveText('저장했어요');
  const put = writes(server.calls)[0];
  expect(put.method).toBe('PUT');
  expect(put.body.items.map((x) => x.videoId)).toEqual(['abcdefghij2', 'abcdefghij3', 'abcdefghij1']);
});
