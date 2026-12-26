// 커뮤니티 화면 정렬 검사 (CM-UI): 공통 검사 G0~G8 및 배치 약속
// 규격: 개발산출물/프론트_정렬규격.md · 상세 명세: 개발산출물/명세/CM-UI_구현명세.md §7
'use strict';
const { test, expect } = require('@playwright/test');
const { checkLayout, layoutSuite } = require('../support/layout-check');
const { STATES } = require('../support/mock-app');
const { COMMUNITY_PRO_ME, communityRoutes, EPISODE_POST_1, EPISODE_POST_FOLLOWING, FOLDER_CURATED_1, CURATION_HOME_FIXTURE } = require('../support/community-fixtures');
const { pickOption, expectValue } = require('../support/app-select');

const COMMUNITY_PRO = {
  ...STATES.userData,
  me: COMMUNITY_PRO_ME,
  routes: communityRoutes(),
};

layoutSuite({
  name: 'community-guest',
  path: '/community.html',
  states: ['guest'],
  ready: async (page) => {
    await page.locator('#communityGuest').waitFor();
  },
  dark: 'guest',
});

layoutSuite({
  name: 'community-pro',
  path: '/community.html',
  states: [{ name: 'communityPro', mock: COMMUNITY_PRO }],
  ready: async (page) => {
    await page.locator('#episodeFeed').waitFor();
    await page.locator(`[data-post-id="${EPISODE_POST_1.postId}"]`).waitFor();
    // CMR-4: 행동 줄 맨 앞 좋아요 버튼이 4개 폭에서 보인다(data-align-group episodeActions-*)
    await page.locator(`[data-post-id="${EPISODE_POST_1.postId}"] [data-episode-like]`).waitFor({ state: 'visible' });
  },
  dark: 'communityPro',
});

// CMR-1: LOGS 탭(마소니 열·범위 칩)도 같은 검사기로 본다
layoutSuite({
  name: 'community-logs',
  path: '/community.html#logs',
  states: [{ name: 'communityPro', mock: COMMUNITY_PRO }],
  ready: async (page) => {
    await page.locator('#episodeScopeAll').waitFor();
    await page.locator(`[data-post-id="${EPISODE_POST_1.postId}"]`).waitFor();
  },
  dark: 'communityPro',
});

// S3b-4: 카드 녹음 재생 중·오류 상태 4폭+다크 검사
const COMMUNITY_CARD_AUDIO_ERROR = {
  ...STATES.userData,
  me: COMMUNITY_PRO_ME,
  routes: communityRoutes({
    onAttachmentUrl: (route, json) => json(route, { code: 'INTERNAL', message: 'error' }, 500),
  }),
};

layoutSuite({
  name: 'community-card-audio',
  path: '/community.html#logs',
  states: [
    { name: 'playing', mock: COMMUNITY_PRO },
    { name: 'error', mock: COMMUNITY_CARD_AUDIO_ERROR },
  ],
  ready: async (page, stateName) => {
    await page.locator('#episodeScopeAll').waitFor();
    const card = page.locator(`[data-post-id="${EPISODE_POST_1.postId}"]`);
    await card.waitFor();
    await page.evaluate(() => {
      HTMLMediaElement.prototype.play = () => Promise.resolve();
      HTMLMediaElement.prototype.pause = () => {};
      HTMLMediaElement.prototype.load = () => {};
    });
    const btn = card.locator('[data-episode-play]');
    await btn.click();
    if (stateName === 'playing') {
      await expect(btn).toHaveAttribute('data-play-state', 'playing');
    } else if (stateName === 'error') {
      await expect(btn).toHaveAttribute('data-play-state', 'error');
      await expect(card.locator('[data-episode-play-error]')).toBeVisible();
    }
  },
  dark: 'playing',
});

// CMR-1: 전체 빈 상태(#communityAllEmpty) 4폭 검사
const COMMUNITY_EMPTY = {
  ...STATES.userData,
  me: COMMUNITY_PRO_ME,
  routes: communityRoutes({
    curationHome: { curated: [], monthlyPick: null, showcase: [], following: [] },
    onEpisodeLogs: (r, json) => json(r, { posts: [], next: null }),
  }),
};

layoutSuite({
  name: 'community-empty',
  path: '/community.html',
  states: [{ name: 'communityEmpty', mock: COMMUNITY_EMPTY }],
  ready: async (page) => {
    await page.locator('#communityAllEmpty').waitFor();
  },
  dark: 'communityEmpty',
});

// CMR-2: 이름 없는 계정의 첫 진입 이름 모달 4폭+다크 검사
const COMMUNITY_NO_NAME = {
  ...STATES.userData,
  me: { ...COMMUNITY_PRO_ME, publicName: null, publicNameNextChangeAt: null },
  routes: communityRoutes(),
};

layoutSuite({
  name: 'community-name-modal',
  path: '/community.html',
  states: [{ name: 'communityNoName', mock: COMMUNITY_NO_NAME }],
  ready: async (page) => {
    await page.locator('#communityNameModalInput').waitFor();
  },
  dark: 'communityNoName',
});

// CMR-3: 폴더 상세 화면(#folderSheet) 4폭+다크 검사
layoutSuite({
  name: 'community-folder-detail',
  path: '/community.html',
  states: [{ name: 'communityPro', mock: COMMUNITY_PRO }],
  ready: async (page) => {
    const card = page.locator('[data-row="curated"] [data-folder-id]').first();
    await card.waitFor();
    await card.click();
    await page.locator('#folderSheet').waitFor();
    await page.locator('#folderSheetItems li').first().waitFor();
  },
  dark: 'communityPro',
});

// CMR-3: 빠른 추가 하단 시트(#quickAddSheet) 1280 + 시트, 390 터치 시트
layoutSuite({
  name: 'community-quick-add',
  path: '/community.html',
  widths: [1280, 390],
  states: [{ name: 'communityPro', mock: COMMUNITY_PRO }],
  ready: async (page) => {
    const card = page.locator('[data-row="curated"] [data-folder-id]').first();
    await card.waitFor();
    const w = page.viewportSize().width;
    if (w <= 480) {
      const box = await card.boundingBox();
      await card.dispatchEvent('pointerdown', {
        pointerType: 'touch', isPrimary: true, pointerId: 1,
        clientX: box.x + box.width / 2, clientY: box.y + box.height / 3,
      });
      await new Promise((r) => setTimeout(r, 550));
      await card.dispatchEvent('pointerup', {
        pointerType: 'touch', isPrimary: true, pointerId: 1,
        clientX: box.x + box.width / 2, clientY: box.y + box.height / 3,
      });
    } else {
      const plus = card.locator('xpath=..').locator('[data-quick-add]');
      await card.hover();
      await plus.click({ force: true });
    }
    await page.locator('#quickAddSheet').waitFor();
    await page.locator('#quickAddClone').waitFor();
  },
  dark: 'communityPro',
});

test('CM-UI CUI-01 커뮤니티 제목과 탭 렌더 검증', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { mockApp } = require('../support/mock-app');
  await mockApp(page, COMMUNITY_PRO);
  await page.goto('/community.html', { waitUntil: 'load' });
  await page.locator('#communityHeader').waitFor();
  await expect(page.locator('#communityTitle')).toHaveText('FEED');
  await expect(page.locator('#chipAll')).toBeVisible();
  await expect(page.locator('#chipLog')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(1);
  await expect(page.locator('#communityIntro, #communityPostsAll')).toHaveCount(0);
  // DCR F01: 기준선과 선택선이 같은 위치에서 끝난다.
  const ink = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--ink)';
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  const selected = page.locator('#chipAll');
  await expect(selected).toHaveCSS('color', ink);
  await expect(selected).toHaveCSS('box-shadow', /0px -3px 0px 0px inset/);
  await expect(selected.locator('..')).toHaveCSS('box-shadow', /0px -1px 0px 0px inset/);
  await expect(page.locator('#chipLog')).toHaveCSS('box-shadow','none');
  await expect(selected).toHaveCSS('height', '44px');
  await expect(selected).toHaveCSS('border-top-left-radius', '0px');
  expect(await selected.evaluate(el => el.getBoundingClientRect().bottom - el.parentElement.getBoundingClientRect().bottom)).toBe(0);
  await expect(page.locator('#communitySearch')).toHaveCSS('height', '48px');
});

test('AS-3 커뮤니티 #folderReportReason .selectPill 3px 전환·접근이름·선택 계약', async ({ page }) => {
  const { mockApp } = require('../support/mock-app');
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApp(page, COMMUNITY_PRO);
  await page.goto('/community.html', { waitUntil: 'load' });
  await page.locator('[data-row="showcase"] [data-folder-id]').first().click();
  await page.locator('#folderMoreBtn').click(); await page.locator('#folderReportBtn').click();
  await page.locator('#folderReportReason').waitFor();
  await expect(page.getByRole('combobox', { name: '신고' })).toHaveCount(1);
  const style = await page.locator('#folderReportReason').evaluate((el) => {
    const s = getComputedStyle(el);
    return { radius: s.borderTopLeftRadius, height: s.height };
  });
  expect(style).toEqual({ radius: '3px', height: '44px' });
  // .selectPill width:auto가 AppSelect 기본 width:100%를 이겨야 한다(CSS 번들 순서에 기대지 않는다)
  const widths = await page.locator('#folderReportReason').evaluate((el) => ({
    box: el.getBoundingClientRect().width,
    row: el.parentElement.getBoundingClientRect().width,
  }));
  expect(widths.box).toBeLessThan(widths.row);
  await expectValue(page, 'folderReportReason', 'spam');
  await pickOption(page, 'folderReportReason', 'copyright');
  await expectValue(page, 'folderReportReason', 'copyright');
});

test('CV3-E3 overflowing curation uses directional 44px glass controls', async ({ page }) => {
  const { mockApp } = require('../support/mock-app');
  await page.setViewportSize({ width: 390, height: 800 });
  await mockApp(page, {
    ...COMMUNITY_PRO,
    community: true,
    routes: communityRoutes({
      curationHome: {
        ...CURATION_HOME_FIXTURE,
        curated: Array.from({ length: 8 }, (_, index) => ({ ...FOLDER_CURATED_1, id: `rail-${index}` })),
      },
    }),
  });
  await page.goto('/community.html');
  const row = page.locator('[data-row="curated"]');
  await expect(row).toBeVisible();
  const next = row.locator('[data-rail-next]');
  const prev = row.locator('[data-rail-prev]');
  await expect(next).toHaveCSS('width', '44px');
  await expect(next).toHaveCSS('height', '44px');
  await expect(prev).toBeHidden();
  await expect(row.locator('[data-rail-scroll]')).toHaveCSS('scrollbar-width', 'none');
  await next.locator('..').locator('[data-rail-scroll]').hover();
  await next.click();
  await expect(prev).toBeVisible();
  await expect(next).toBeVisible();
  await row.locator('[data-rail-scroll]').evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect(next).toBeHidden();
  await expect(next.locator('svg')).toHaveAttribute('width', '22');
  await expect(row.locator('button[aria-expanded]')).toHaveCount(0);
  await expect(row).toHaveCSS('border-left-width', '0px');
  await expect(row).toHaveCSS('border-top-width', '0px'); // DCR F01: 선반 사이 선 없음
  await expect(row.locator('[data-cover-pattern]')).toHaveCount(8);
});


layoutSuite({
  name: 'community-search',
  path: '/community.html',
  states: [
    { name: 'communitySearch', mock: {
      ...COMMUNITY_PRO,
      routes: communityRoutes({ onSearch: (route, json) => json(route, {
        results: Array.from({ length: 8 }, (_, index) => ({
          folder: { ...FOLDER_CURATED_1, id: `search-${index}` },
          matchedTrackCount: index ? 1 : 2,
          firstMatchedTrackTitle: 'Snow (Hey Oh)',
        })),
        next: 'search-page-2',
      }) }),
    } },
    { name: 'communitySearchEmpty', mock: COMMUNITY_PRO },
  ],
  ready: async (page, stateName) => {
    await page.locator('#communitySearch').fill('Snow');
    await page.locator(stateName === 'communitySearch' ? '[data-match-tag]' : '#communitySearchEmpty').first().waitFor();
    await expect(page.locator('#communityMainSections')).toBeHidden();
  },
  dark: 'communitySearch',
});

layoutSuite({
  name: 'community-owner',
  path: '/community.html',
  states: [{ name: 'communityOwner', mock: {
    ...COMMUNITY_PRO,
    me: { ...COMMUNITY_PRO_ME, role: 'owner' },
  } }],
  ready: async (page) => {
    // UR2-1: 운영 화면 진입점이 계정 메뉴로 옮겨 가서 직접 주소로 준비한다
    await page.goto('/community.html#ops');
    await expect(page.locator('#communityOpsPane')).toBeVisible();
  },
  dark: 'communityOwner',
});


for (const [lang, label, heading, matchText] of [
  ['ko', '\uACF5\uAC1C \uC7AC\uC0DD\uBAA9\uB85D \uCC3E\uAE30', '\uAC80\uC0C9 \uACB0\uACFC', '\uC77C\uCE58 \uACE1: Snow'],
  ['en', 'Find public playlists', 'Search Results', 'Match: Snow'],
  ['ja', '\u516C\u958B\u30D7\u30EC\u30A4\u30EA\u30B9\u30C8\u3092\u63A2\u3059', '\u691C\u7D22\u7D50\u679C', '\u4E00\u81F4\u66F2: Snow'],
]) {
  test(`CV3-L1 ${lang} search labels and results fit across four widths`, async ({ page }) => {
    const { mockApp } = require('../support/mock-app');
    await page.addInitScript((value) => localStorage.setItem('ulp:lang', value), lang);
    await mockApp(page, {
      ...COMMUNITY_PRO,
      routes: communityRoutes({ onSearch: (route, json) => json(route, {
        results: [{ folder: FOLDER_CURATED_1, matchedTrackCount: 1, firstMatchedTrackTitle: 'Snow' }],
        next: null,
      }) }),
    });
    await page.goto('/community.html');
    await page.getByRole('searchbox', { name: label }).fill('Snow');
    await expect(page.locator('#communitySearchHeading')).toHaveText(heading);
    await expect(page.locator('[data-match-tag]')).toHaveText(matchText);
    for (const width of [390, 768, 1150, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const { fails } = await checkLayout(page, { width });
      expect(fails, `${lang} at ${width}px`).toEqual([]);
    }
  });
}

// ── CV4-L1: 이달의 곡 선반 'Top 5' 탭 4폭+다크 G0~G8 (명세 CV-4 §4.2) ──
const { CURATION_HOME_TOP_PICKS } = require('../support/community-fixtures');
const COMMUNITY_TOP_PICKS = { ...COMMUNITY_PRO, routes: communityRoutes({ curationHome: CURATION_HOME_TOP_PICKS }) };

layoutSuite({
  name: 'community-top-picks',
  path: '/community.html',
  states: [{ name: 'communityTopPicks', mock: COMMUNITY_TOP_PICKS }],
  ready: async (page) => {
    const tab = page.locator('[data-row="monthly"] #topPicksTab');
    await tab.waitFor();
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await page.locator('[data-row="monthly"] a[data-rank="5"]').waitFor({ state: 'attached' });
  },
  dark: 'communityTopPicks',
});

test('CV4-L1 Top 5 레일: 스크롤바 숨김·< > 방향별 표시·카드 윗선·탭 크기 = 줄 제목', async ({ page }) => {
  const { mockApp } = require('../support/mock-app');
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApp(page, COMMUNITY_TOP_PICKS);
  await page.goto('/community.html');
  const row = page.locator('[data-row="monthly"]');
  await row.locator('#topPicksTab').click();
  const rail = row.locator('[data-rail-scroll]');
  const prev = row.locator('[data-rail-prev]');
  const next = row.locator('[data-rail-next]');
  await expect(rail).toHaveCSS('scrollbar-width', 'none');
  await expect(prev).toBeHidden();
  await expect(next).toBeVisible();
  await next.locator('..').locator('[data-rail-scroll]').hover();
  await next.click();
  await expect(prev).toBeVisible();
  await rail.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect(next).toBeHidden();
  // 줄 수가 다른 제목(1위 긴 제목)이 있어도 카드 윗선은 한 줄
  const tops = await row.locator('[data-align-group="railCards-monthly:top"]').evaluateAll(
    (els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops).toHaveLength(5);
  expect(new Set(tops).size).toBe(1);
  // 탭 글자 크기는 줄 제목과 같고 굵기는 둘 다 800(DP-3 시안)
  const fonts = await row.locator('[role="tab"]').evaluateAll((els) => els.map((el) => {
    const s = getComputedStyle(el);
    return [s.fontSize, s.fontWeight];
  }));
  expect(fonts).toEqual([['18px', '800'], ['18px', '800']]);
  const curatedTitle = await page.locator('[data-row="curated"] h3').evaluate((el) => getComputedStyle(el).fontSize);
  expect(curatedTitle).toBe('18px');
});

test('UX2-1 recent records share dimensions and scroll direction', async ({ page }) => {
  const { mockApp } = require('../support/mock-app');
  await mockApp(page, { ...COMMUNITY_PRO, routes: communityRoutes({
    onEpisodeLogs: (route, json) => json(route, { posts: Array.from({ length: 5 }, (_, index) => ({
      ...(index % 2 ? EPISODE_POST_1 : EPISODE_POST_FOLLOWING),
      postId: `00000000-0000-4000-8000-00000000010${index}`,
      comment: index % 2 ? 'Brief.' : 'More detail about this practice. '.repeat(25),
    })), next: null }),
  }) });
  await page.goto('/community.html');
  const shelf = page.locator('#communityPostsRow');
  const cards = shelf.locator('[data-post-id]');
  await expect(cards).toHaveCount(5);
  for (const width of [390, 768, 1150, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await cards.evaluateAll((items) => items.map((card) => {
      const { width, height } = card.getBoundingClientRect();
      return { width, height };
    }));
    expect(dimensions).toEqual(Array(5).fill(dimensions[0]));
    const railWidth = await shelf.locator('[data-rail-scroll]').evaluate(el => el.clientWidth);
    expect(dimensions[0].width).toBe(width <= 820 ? 260 : Math.min(300, Math.max(260, (railWidth - 42) / 4)));
    await expect(shelf).toHaveCSS('border-top-width', '0px'); // DCR F01: 선반 사이 선 없음
  }
  const next = shelf.locator('[data-rail-next]');
  const prev = shelf.locator('[data-rail-prev]');
  await expect(next.locator('svg')).toHaveAttribute('height', '22');
  await next.locator('..').locator('[data-rail-scroll]').hover();
  await next.click();
  await expect(next).toBeHidden();
  await expect(prev).toBeVisible();
  await shelf.locator('[data-rail-scroll]').hover();
  await prev.click();
  await expect(prev).toBeHidden();
});

// UR2F-01: FEED 보기 전환 키보드
test('UR2F-01 밑줄 탭 키보드 ←/→와 해시', async ({ page }) => {
  const { mockApp } = require('../support/mock-app');
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApp(page, COMMUNITY_PRO);
  await page.goto('/community.html', { waitUntil: 'load' });
  await page.locator('#chipAll').waitFor();
  await page.locator('#chipAll').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#chipLog')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#chipLog')).toBeFocused();
  await expect(page).toHaveURL(/#logs$/);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#chipAll')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/#all$/);
  await expect(page.locator('#chipAll')).not.toHaveAttribute('aria-pressed', /.*/);
});

// DP-3: 머리 아이콘은 본문 오른쪽 끝, LOGS 열 수, 좁은 카드에서도 조작이 겹치지 않는다
for (const [width, columns] of [[1280, 2], [821, 2], [820, 1], [768, 1], [390, 1], [360, 1], [320, 1]]) {
  test(`DP3-L1 머리·LOGS 배치 ${width}px`, async ({ page }) => {
    const { mockApp } = require('../support/mock-app');
    await page.setViewportSize({ width, height: 844 });
    await mockApp(page, { ...COMMUNITY_PRO, me: { ...COMMUNITY_PRO_ME, role: 'owner' } });
    await page.goto('/community.html#logs', { waitUntil: 'load' });
    const card = page.locator(`[data-post-id="${EPISODE_POST_1.postId}"]`);
    await card.waitFor();
    const right = await page.locator('#episodeFeed').evaluate((el) => el.getBoundingClientRect().right);
    const icon = await page.locator('#communityPostsShareBtn svg').boundingBox();
    expect(Math.abs(icon.x + icon.width - right)).toBeLessThanOrEqual(1);
    expect(await page.locator('[data-post-list]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(columns);
    const boxes = [];
    for (const name of ['play', 'like', 'more']) {
      const box = await card.locator(`[data-episode-${name}]`).boundingBox();
      expect([Math.round(box.width), Math.round(box.height)], name).toEqual([44, 44]);
      boxes.push(box);
    }
    const [play, like] = boxes;
    expect(like.x >= play.x + play.width || like.y >= play.y + play.height).toBe(true);
    expect((await card.locator('[data-wave]').boundingBox()).width).toBeGreaterThan(50);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('DP3-L2 데스크톱 좌우 버튼은 선반 끝에 22px 걸치고, 담기 원은 표지 오른쪽 아래 8px', async ({ page }) => {
  const { mockApp } = require('../support/mock-app');
  await mockApp(page, COMMUNITY_TOP_PICKS);
  await page.goto('/community.html');
  await page.locator('#topPicksTab').click();
  const row = page.locator('[data-row="monthly"]');
  for (const [width, cover] of [[1000, 200], [390, 148]]) {
    await page.setViewportSize({ width, height: 900 });
    const next = row.locator('[data-rail-next]');
    await expect(next).toBeVisible();
    const rowBox = await row.boundingBox();
    const nextBox = await next.boundingBox();
    expect(Math.round(nextBox.x + nextBox.width - (rowBox.x + rowBox.width))).toBe(width > 820 ? 22 : 0);
    const art = await row.locator('a[data-rank="1"] > div').first().boundingBox();
    const add = await row.locator('[data-quick-add]').first().boundingBox();
    expect(Math.round(art.width)).toBe(cover);
    expect(Math.round(art.x + art.width - (add.x + add.width))).toBe(8);
    expect(Math.round(art.y + art.height - (add.y + add.height))).toBe(8);
  }
});
