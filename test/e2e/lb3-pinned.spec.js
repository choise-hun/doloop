// LB-3 E2E (T3-2~T3-5): 커뮤니티 참조(핀)·복제 통합 + 플레이어 참조 폴더 읽기 전용 재생
// 명세: 개발산출물/명세/LB_구현명세.md §3.3·§3.4·§3.7 · 확정 시안 개발산출물/명세/LB_FolderSheet_전체시안.html
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES } = require('./support/mock-app');
const {
  COMMUNITY_FREE_ME,
  COMMUNITY_PRO_ME,
  FOLDER_CURATED_1,
  communityRoutes,
} = require('./support/community-fixtures');

const JSON_OK = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });

const PIN_ID = '00000000-0000-4000-8000-000000000701';
const GONE_ID = '00000000-0000-4000-8000-000000000702';

const pinnedDto = (extra) => ({
  folderId: PIN_ID,
  available: true,
  unavailableReason: null,
  title: '네오소울 필수 리프',
  titleI18n: {},
  kind: 'user',
  owner: { id: 'owner-1', publicName: 'GuitarLab', isCreator: true, creatorBadge: 'PRO' },
  itemCount: 2,
  coverVideoId: 'abcdefghij1',
  autoSync: true,
  sortOrder: 0,
  pinnedAt: '2026-12-01T07:00:00Z',
  ...extra,
});

const REF_ITEMS = [
  // 내 보관함에 있는 곡(FIXTURES.longSongs 첫 곡과 같은 videoId)
  { videoId: 'abcdefghij1', position: 0, title: 'In My Library', artist: 'John Mayer', a: 10, b: 20, rate: 1, noteI18n: {} },
  // 미등록 곡 → 읽기 전용 재생
  { videoId: 'refOnly0001', position: 1, title: 'Ref Only Groove', artist: 'Tom Misch', a: 38, b: 55, rate: 0.75, noteI18n: {} },
];

/** 플레이어용 모의: 참조 목록·상세·해제·복제와 곡 생성(POST /songs) 호출을 기록한다 */
function practiceMock({ me, pinned, detail, onClone }) {
  const calls = { postSongs: 0, unpin: [], clone: 0, detail: 0 };
  const state = { pinned: [...pinned] };
  const songs = [FIXTURES.longSongs(1)[0]];
  return {
    calls,
    opts: {
      ...STATES.userData,
      me,
      songs,
      routes: [
        [(url) => url.pathname === '/api/v1/categories', (route) => JSON_OK(route, { categories: [] })],
        [
          (url) => url.pathname === '/api/v1/songs' || url.pathname === '/api/v1/songs/',
          (route) => {
            if (route.request().method() === 'POST') {
              calls.postSongs += 1;
              return JSON_OK(route, {}, 500);
            }
            return JSON_OK(route, { songs });
          },
        ],
        // 미등록 영상은 내 계정에 없다(기본 모의는 첫 곡을 돌려주므로 덮는다)
        [
          (url) => url.pathname.startsWith('/api/v1/songs/by-video/'),
          (route) => {
            const v = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
            return JSON_OK(route, { song: songs.find((s) => s.videoId === v) || null });
          },
        ],
        [(url) => url.pathname === '/api/v1/pinned-folders', (route) => JSON_OK(route, { folders: state.pinned })],
        [
          (url) => /^\/api\/v1\/pinned-folders\/[^/]+$/.test(url.pathname),
          (route) => {
            const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
            const method = route.request().method();
            if (method === 'DELETE') {
              calls.unpin.push(id);
              state.pinned = state.pinned.filter((p) => p.folderId !== id);
              return JSON_OK(route, { pinned: false, folderId: id, pinnedCount: state.pinned.length });
            }
            calls.detail += 1;
            return JSON_OK(route, detail(id));
          },
        ],
        [
          (url) => /^\/api\/v1\/community\/folders\/[^/]+\/clone$/.test(url.pathname),
          (route) => {
            calls.clone += 1;
            return onClone ? onClone(route) : JSON_OK(route, { categoryId: 'c1', imported: 1, alreadyInLibrary: 1, skippedLimit: 0 });
          },
        ],
      ],
    },
  };
}

async function choosePinned(page, folderId) {
  await page.locator('#folderSelect').click();
  await page.locator(`#folderSelect-list [data-value="__pinned:${folderId}"]`).click();
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', `__pinned:${folderId}`);
}

test.describe('LB-3 T3-2·T3-3 커뮤니티 FolderSheet 참조·복제', () => {
  test('T3-2 무료 유저 [내 목록에 참조] → PUT 성공, [참조 중 ✓] 전환 / 다시 누르면 DELETE', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const pinCalls = [];
    await mockApp(page, {
      ...STATES.userData,
      me: COMMUNITY_FREE_ME,
      routes: [
        ...communityRoutes(),
        [
          (url) => url.pathname === `/api/v1/pinned-folders/${FOLDER_CURATED_1.id}`,
          (route) => {
            const m = route.request().method();
            pinCalls.push(m);
            return JSON_OK(route, { pinned: m === 'PUT', folderId: FOLDER_CURATED_1.id, pinnedCount: m === 'PUT' ? 1 : 0 });
          },
        ],
      ],
    });
    await page.goto('/community.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    await page.locator(`[data-row] [data-folder-id="${FOLDER_CURATED_1.id}"]`).click();

    const pin = page.locator('#folderPin');
    await expect(pin).toHaveText('내 목록에 참조');
    await expect(pin).toHaveAttribute('aria-pressed', 'false');
    // 대표 주 행동 1개만 --fill1 채움, 같은 툴바 버튼은 모두 3px
    const look = await page.locator('#folderSheetControls').evaluate((bar) => {
      const fill1 = getComputedStyle(document.documentElement).getPropertyValue('--fill1').trim();
      const probe = document.createElement('i');
      probe.style.color = fill1;
      document.body.appendChild(probe);
      const fillRgb = getComputedStyle(probe).color;
      probe.remove();
      return [...bar.querySelectorAll('button')].map((b) => ({
        id: b.id,
        radius: getComputedStyle(b).borderTopLeftRadius,
        filled: getComputedStyle(b).backgroundColor === fillRgb,
      }));
    });
    expect(look).toEqual([
      { id: 'folderPin', radius: '3px', filled: true },
      { id: 'folderClone', radius: '3px', filled: false },
    ]);

    await pin.click();
    await expect(pin).toHaveText('참조 중 ✓');
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#folderSheetOk')).toHaveText('내 플레이어 목록에 참조했어요.');
    await pin.click();
    await expect(pin).toHaveText('내 목록에 참조');
    await expect(page.locator('#folderSheetOk')).toHaveText('참조를 해제했어요.');
    expect(pinCalls).toEqual(['PUT', 'DELETE']);
  });

  test('T3-2b 참조 상한 403 PINNED_FOLDER_LIMIT_EXCEEDED → 전용 안내, 버튼 상태 유지', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockApp(page, {
      ...STATES.userData,
      me: COMMUNITY_FREE_ME,
      routes: [
        ...communityRoutes(),
        [
          (url) => url.pathname.startsWith('/api/v1/pinned-folders/'),
          (route) =>
            JSON_OK(route, { error: 'PINNED_FOLDER_LIMIT_EXCEEDED', code: 'PINNED_FOLDER_LIMIT_EXCEEDED', message: 'limit', detail: { limit: 10, used: 10 } }, 403),
        ],
      ],
    });
    await page.goto('/community.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    await page.locator(`[data-row] [data-folder-id="${FOLDER_CURATED_1.id}"]`).click();
    await page.locator('#folderPin').click();
    await expect(page.locator('#folderSheetAlert')).toHaveText(
      '참조 폴더 한도에 도달했어요. 기존 참조를 해제하거나 플랜을 업그레이드해 주세요.'
    );
    await expect(page.locator('#folderPin')).toHaveText('내 목록에 참조');
  });

  test('T3-3 무료 유저 [내 폴더로 복제] → 요청 0건·업그레이드 안내 (FolderSheet·QuickAddSheet)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    let cloneCalls = 0;
    await mockApp(page, {
      ...STATES.userData,
      me: COMMUNITY_FREE_ME,
      routes: communityRoutes({
        onClone: async (route, fulfillJson) => {
          cloneCalls += 1;
          return fulfillJson(route, {});
        },
      }),
    });
    await page.goto('/community.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    await page.locator(`[data-row] [data-folder-id="${FOLDER_CURATED_1.id}"]`).click();
    await expect(page.locator('#folderClone')).toHaveText('내 폴더로 복제');
    await page.locator('#folderClone').click();
    await expect(page.locator('#folderSheetAlert')).toHaveText('Pro로 업그레이드하면 쓸 수 있어요');
    expect(cloneCalls).toBe(0);
  });

  test('QuickAddSheet: [참조](주 행동) → [복제] → [자세히] → [취소] 순서·3px·참조 토글', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const pinCalls = [];
    await mockApp(page, {
      ...STATES.userData,
      me: COMMUNITY_PRO_ME,
      routes: [
        ...communityRoutes(),
        [
          (url) => url.pathname.startsWith('/api/v1/pinned-folders/'),
          (route) => {
            const m = route.request().method();
            pinCalls.push(m);
            return JSON_OK(route, { pinned: m === 'PUT', folderId: 'x', pinnedCount: 1 });
          },
        ],
      ],
    });
    await page.goto('/community.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    const card = page.locator('[data-row="curated"] [data-folder-id]').first();
    await card.hover();
    await card.locator('xpath=..').locator('[data-quick-add]').click();
    await expect(page.locator('#quickAddSheet')).toBeVisible();
    const ids = await page.locator('#quickAddSheet button').evaluateAll((els) =>
      els.map((b) => [b.id, getComputedStyle(b).borderTopLeftRadius])
    );
    expect(ids).toEqual([
      ['quickAddPin', '3px'],
      ['quickAddClone', '3px'],
      ['quickAddOpen', '3px'],
      ['quickAddCancel', '3px'],
    ]);
    await page.locator('#quickAddPin').click();
    await expect(page.locator('#quickAddPin')).toHaveText('참조 해제');
    await expect(page.locator('#quickAddStatus')).toHaveText('내 플레이어 목록에 참조했어요.');
    expect(pinCalls).toEqual(['PUT']);
  });

  test('⋯ 더보기: Esc는 메뉴만 닫고 시트는 유지, 바깥 누름도 메뉴만 닫음', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockApp(page, { ...STATES.userData, me: COMMUNITY_PRO_ME, routes: communityRoutes() });
    await page.goto('/community.html', { waitUntil: 'load' });
    test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
    await page.locator(`[data-row] [data-folder-id="${FOLDER_CURATED_1.id}"]`).click();
    await page.locator('#folderMoreBtn').click();
    await expect(page.locator('#folderMoreBtn')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#folderMoreMenu #folderShare')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#folderMoreMenu')).toHaveCount(0);
    await expect(page.locator('#folderSheet')).toBeVisible();
    await expect(page.locator('#folderMoreBtn')).toBeFocused();
    await page.locator('#folderMoreBtn').click();
    await page.locator('#folderSheetTitle').click();
    await expect(page.locator('#folderMoreMenu')).toHaveCount(0);
    await expect(page.locator('#folderSheet')).toBeVisible();
  });
});

test.describe('LB-3 T3-4·T3-5 플레이어 참조 폴더', () => {
  test('T3-4 참조 폴더 선택 → 미등록 곡 클릭은 읽기 전용 재생(POST /songs 0건), EDIT·드래그 없음', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { opts, calls } = practiceMock({
      me: COMMUNITY_FREE_ME,
      pinned: [pinnedDto()],
      detail: () => ({ folder: pinnedDto(), items: REF_ITEMS }),
    });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await expect(page.locator('#folderEditBtn')).toBeVisible();

    // 선택기: 내 보관함 → 참조 폴더 그룹, 참조 행은 --ref-ink 이름
    await page.locator('#folderSelect').click();
    const list = page.locator('#folderSelect-list');
    await expect(list.locator('[data-group-head]')).toHaveText(['내 보관함', '참조 폴더', '아티스트별']);
    const refOpt = list.locator(`[data-value="__pinned:${PIN_ID}"]`);
    await expect(refOpt).toHaveAttribute('data-tone', 'ref');
    await expect(refOpt).toContainText('2곡');
    await refOpt.click();

    await expect(page.locator('#folderRefBadge')).toHaveText('참조');
    await expect(page.locator('#folderEditBtn')).toHaveCount(0);
    await expect(page.locator('#folderSortSelect')).toBeDisabled();
    await expect(page.locator('#refSongList li')).toHaveCount(2);
    await expect(page.locator('#refSongList [data-ref-chip]')).toHaveText(['내 보관함', '읽기 전용']);
    await expect(page.locator('#folderList [data-drag-id]')).toHaveCount(0);
    const color = await page.locator('#folderSelect [class*="refName"]').evaluate((el) => {
      const want = getComputedStyle(document.documentElement).getPropertyValue('--ref-ink').trim();
      const probe = document.createElement('i');
      probe.style.color = want;
      document.body.appendChild(probe);
      const rgb = getComputedStyle(probe).color;
      probe.remove();
      return { got: getComputedStyle(el).color, want: rgb };
    });
    expect(color.got).toBe(color.want);

    await page.locator('#refSongList li[data-ref-video="refOnly0001"] button').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('v')).toBe('refOnly0001');
    await page.locator('#playerMoreBtn').click();
    await expect(page.locator('#saveBtn')).toHaveText('곡 추가');
    await expect(page.locator('#refSongList li[data-ref-video="refOnly0001"] button')).toHaveAttribute('aria-current', 'true');
    expect(calls.postSongs).toBe(0);
  });

  test('T3-4b 무료 유저가 참조 헤더 [내 폴더로 복제] → 요청 0건·업그레이드 안내', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { opts, calls } = practiceMock({
      me: COMMUNITY_FREE_ME,
      pinned: [pinnedDto()],
      detail: () => ({ folder: pinnedDto(), items: REF_ITEMS }),
    });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await choosePinned(page, PIN_ID);
    await page.locator('#refCloneBtn').click();
    await expect(page.locator('#refMsg')).toHaveText('Pro로 업그레이드하면 쓸 수 있어요');
    expect(calls.clone).toBe(0);
    const radii = await page.locator('#refHeader button').evaluateAll((els) => els.map((b) => getComputedStyle(b).borderTopLeftRadius));
    expect(radii).toEqual(['3px', '3px']);
  });

  test('3-P 같은 미등록 영상의 A, B, 배속이 하나씩 달라도 참조 항목을 전환한다', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const original = REF_ITEMS[1];
    const variants = [
      { label: 'A만 변경', params: { a: 42 }, aTime: '0:42.0', bTime: '0:55.0', speed: '0.75' },
      { label: 'B만 변경', params: { a: 42, b: 59 }, aTime: '0:42.0', bTime: '0:59.0', speed: '0.75' },
      { label: '배속만 변경', params: { a: 42, b: 59, rate: 0.5 }, aTime: '0:42.0', bTime: '0:59.0', speed: '0.5' },
    ].map((variant, i) => ({
      ...variant,
      folder: pinnedDto({ folderId: `00000000-0000-4000-8000-00000000070${i + 3}`, title: variant.label, itemCount: 1 }),
      item: { ...original, ...variant.params, position: 0 },
    }));
    const first = pinnedDto();
    const details = new Map([
      [PIN_ID, { folder: first, items: REF_ITEMS }],
      ...variants.map(({ folder, item }) => [folder.folderId, { folder, items: [item] }]),
    ]);
    const { opts, calls } = practiceMock({
      me: COMMUNITY_FREE_ME,
      pinned: [first, ...variants.map(({ folder }) => folder)],
      detail: (id) => details.get(id),
    });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await choosePinned(page, PIN_ID);
    const track = page.locator(`#refSongList [data-ref-video="${original.videoId}"] button`);
    const pressedRate = page.locator('#rates');
    await track.click();
    await expect(page.locator('#seekRow').getByText(/^A /)).toHaveText('A 0:38.0');
    await expect(page.locator('#seekRow').getByText(/^B /)).toHaveText('B 0:55.0');
    await expect(pressedRate).toHaveAttribute('data-value', '0.75');

    for (const { label, folder, aTime, bTime, speed } of variants) {
      await test.step(label, async () => {
        await choosePinned(page, folder.folderId);
        await track.click();
        await expect(page.locator('#seekRow').getByText(/^A /)).toHaveText(`A ${aTime}`);
        await expect(page.locator('#seekRow').getByText(/^B /)).toHaveText(`B ${bTime}`);
        await expect(pressedRate).toHaveAttribute('data-value', speed);
        await expect(track).toHaveAttribute('aria-current', 'true');
      });
    }
    await page.locator('#playerMoreBtn').click();
    await expect(page.locator('#saveBtn')).toHaveText('곡 추가');
    expect(calls.postSongs).toBe(0);
  });

  test('3-P 목록 조회 후 공개된 참조 폴더는 최신 상세 응답의 곡과 복제 버튼을 표시한다', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { opts } = practiceMock({
      me: COMMUNITY_PRO_ME,
      pinned: [pinnedDto({ available: false, unavailableReason: 'private', kind: null, owner: null, itemCount: 0, coverVideoId: null, autoSync: false })],
      detail: () => ({ folder: pinnedDto(), items: REF_ITEMS }),
    });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    const detailResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === `/api/v1/pinned-folders/${PIN_ID}` && response.ok()
    );
    await choosePinned(page, PIN_ID);
    await detailResponse;

    await expect(page.locator('#refSongList li')).toHaveCount(2);
    await expect(page.locator('#refUnavailable')).toHaveCount(0);
    await expect(page.locator('#folderCount')).toHaveText('· 2곡');
    await expect(page.locator('#refCloneBtn')).toBeVisible();
  });

  test('T3-5 원본 비공개/삭제 → 안내 + [참조 해제]만, 해제하면 목록에서 빠지고 전체 곡으로', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const gone = pinnedDto({
      folderId: GONE_ID,
      available: false,
      unavailableReason: 'deleted',
      title: '사라진 폴더',
      kind: null,
      owner: null,
      itemCount: 0,
      coverVideoId: null,
      autoSync: false,
    });
    const { opts, calls } = practiceMock({
      me: COMMUNITY_PRO_ME,
      pinned: [gone],
      detail: () => ({ folder: gone, items: [] }),
    });
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await choosePinned(page, GONE_ID);
    await expect(page.locator('#refUnavailable')).toHaveText(
      '원본 폴더가 비공개되었거나 삭제되어 곡 목록을 불러올 수 없습니다.'
    );
    await expect(page.locator('#refCloneBtn')).toHaveCount(0);
    await expect(page.locator('#refUnpinBtn')).toBeVisible();
    await expect(page.locator('#folderCount')).toHaveCount(0);

    await page.locator('#refUnpinBtn').click();
    await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__all');
    expect(calls.unpin).toEqual([GONE_ID]);
    await page.locator('#folderSelect').click();
    await expect(page.locator(`#folderSelect-list [data-value="__pinned:${GONE_ID}"]`)).toHaveCount(0);
    await expect(page.locator('#folderSelect-list [data-group-head]')).not.toContainText(['참조 폴더']);
  });

  test('참조 목록 조회 실패는 내 목록과 격리된다(곡 목록 정상, 참조 그룹 없음)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { opts } = practiceMock({ me: COMMUNITY_PRO_ME, pinned: [], detail: () => ({}) });
    opts.routes.push([(url) => url.pathname === '/api/v1/pinned-folders', (route) => JSON_OK(route, { error: 'X' }, 500)]);
    await mockApp(page, opts);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await expect(page.locator('#folderList li')).toHaveCount(1);
    await page.locator('#folderSelect').click();
    await expect(page.locator('#folderSelect-list [data-group-head]')).toHaveText(['내 보관함', '아티스트별']);
  });
});
