// 연습 화면 정렬 검사 (FT-2 · SR-1): 공통 검사 G0~G8 + #songRecord 배치 약속(sr-left, 1열) + 트랜스포트(transport)
// 규격: 개발산출물/프론트_정렬규격.md · 명세: 개발산출물/명세/SR-1_구현명세.md §3
'use strict';
const { test, expect } = require('@playwright/test');
const { layoutSuite, checkLayout } = require('../support/layout-check');
const { mockApp, STATES, FIXTURES, DEFAULT_ME, LONG_TITLE } = require('../support/mock-app');

const SONG_0 = FIXTURES.longSongs(1)[0];

// SL-1 ⑤: 플레이어 선택창은 공용 AppSelect(박스 = #id, 목록 = #id-list). 고른 값은 박스의 data-value
async function pickOption(page, id, value) {
  await page.locator(`#${id}`).click();
  await page.locator(`#${id}-list [data-value="${value}"]`).click();
  await expect(page.locator(`#${id}-list`)).toHaveCount(0);
}

const SR_SONG_DETAIL = {
  song: SONG_0,
  takes: [
    {
      id: '00000000-0000-4000-8000-000000000901',
      sessionId: '00000000-0000-4000-8000-000000000801',
      recordedAt: '2026-11-05T10:00:00Z',
      a: 12,
      b: 48,
      rate: 0.75,
      durationSec: 25,
      mime: 'audio/webm',
      sizeBytes: 12000,
      storage: 'supabase',
      storageKey: 'u1/tk1.weba',
      memo: '',
    },
    {
      id: '00000000-0000-4000-8000-000000000902',
      sessionId: '00000000-0000-4000-8000-000000000802',
      recordedAt: '2026-11-06T11:30:00Z',
      a: 12,
      b: 48,
      rate: 1,
      durationSec: 36,
      mime: 'audio/webm',
      sizeBytes: 18000,
      storage: 'supabase',
      storageKey: 'u1/tk2.weba',
      memo: '',
    },
  ],
  sessions: Array.from({ length: 6 }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000080${i + 1}`,
    date: `2026-11-0${6 - i}`,
    seconds: (6 - i) * 180,
    minutes: (6 - i) * 3,
    loops: (6 - i) * 2,
    a: 12,
    b: 48,
    segment: '0:12–0:48',
    rate: 0.75,
    memo: i === 0 ? '인트로 구간 박자 맞춰 반복 연습' : '',
  })),
};

// UXR-3: 연습 화면은 분류 목록도 함께 읽는다. 오형태({})는 오류가 되므로 빈 분류를 명시한다
const EMPTY_CATEGORIES_ROUTE = [
  (url) => url.pathname === '/api/v1/categories',
  (route) =>
    route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ categories: [] }) }),
];

const USER_DATA_SR = {
  ...STATES.userData,
  songDetail: SR_SONG_DETAIL,
  routes: [EMPTY_CATEGORIES_ROUTE],
};

const USER_EMPTY_SR = {
  ...STATES.userData,
  songDetail: { song: SONG_0, takes: [], sessions: [] },
  routes: [EMPTY_CATEGORIES_ROUTE],
};

// 영상 없이 연 빈 화면
layoutSuite({
  name: 'practice-empty',
  path: '/practice.html',
  states: ['guest'],
  ready: async (page) => {
    await page.locator('#emptyState').waitFor();
  },
});

// 영상을 연 화면(기기 저장 진행 있음 · 로그인 곡 있음 + 곡 상세 녹음 2·세션 6 · 빈 곡 상세)
layoutSuite({
  name: 'practice',
  path: '/practice.html?v=jNQXAC9IVRw',
  states: [
    'guest',
    'guestLocal',
    { name: 'userData', mock: USER_DATA_SR },
    { name: 'userEmpty', mock: USER_EMPTY_SR },
  ],
  ready: async (page, state) => {
    await page.locator('#seekRow').waitFor();
    await page.locator('#songRecord').waitFor();
    if (state === 'userData') {
      await expect(page.locator('#songRecord .take-row')).toHaveCount(2);
      // 녹음 2줄 + 녹음 없는 세션 3줄(나머지 1줄은 더 보기)
      await expect(page.locator('#srTimeline .session-row')).toHaveCount(3);
      await page.locator('#songRecord .take-head').first().click();
      await page.locator('#songRecord .btnPlay').waitFor();
    } else if (state === 'userEmpty') {
      await expect(page.locator('#songRecord .take-row')).toHaveCount(0);
      await expect(page.locator('#srTimeline')).toContainText('아직 연습 세션 기록이 없어요');
    }
  },
  dark: 'userData',
  // 알려진 실패(FT-2 기록, M2에서 다시 만들 때 data-layout-ignore로 표기). 결과/FT-2_전화면점검.md §3
  known: [{ match: /^G3 #songTitle /, why: '곡 제목은 의도한 한 줄 말줄임(nowrap+ellipsis). 예외 표기만 없음' }],
});

// UI-2 검증 테스트 (T1 ~ T4)
test('T1: #leads 제거 및 음수 대기 타이머(#btnWaitTimer) 렌더링', async ({ page }) => {
  await mockApp(page, USER_DATA_SR);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  await expect(page.locator('#leads')).toHaveCount(0);
  const btnWait = page.locator('#btnWaitTimer');
  await expect(btnWait).toBeVisible();
  await expect(btnWait).toHaveAttribute('aria-pressed', 'false');
  await btnWait.click();
  await expect(btnWait).toHaveAttribute('aria-pressed', 'true');
});

test('T2: 프리셋 저장 및 병합 다이얼로그 호출', async ({ page }) => {
  let putPayload = null;
  const mockWithPresets = {
    ...USER_DATA_SR,
    routes: [
      ...(USER_DATA_SR.routes || []),
      [
        (url) => url.pathname.includes('/presets'),
        (route) => {
          if (route.request().method() === 'GET') {
            return route.fulfill({
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify({
                presets: [
                  {
                    id: 'preset-1',
                    songId: SONG_0.id,
                    name: '인트로',
                    a: 10,
                    b: 25,
                    rate: 1,
                    completed: false,
                    createdAt: '2026-11-07T00:00:00Z',
                    updatedAt: '2026-11-07T00:00:00Z',
                  },
                ],
              }),
            });
          }
          if (route.request().method() === 'PUT') {
            putPayload = JSON.parse(route.request().postData() || '{}');
            return route.fulfill({
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify({
                ok: true,
                preset: {
                  id: 'preset-1',
                  songId: SONG_0.id,
                  name: putPayload.name,
                  a: putPayload.a,
                  b: putPayload.b,
                  rate: putPayload.rate || 1,
                  completed: false,
                  createdAt: '2026-11-07T00:00:00Z',
                  updatedAt: '2026-11-07T00:00:00Z',
                },
              }),
            });
          }
          return route.continue();
        },
      ],
    ],
  };

  await mockApp(page, mockWithPresets);
  await page.goto('/practice.html?v=jNQXAC9IVRw&a=10&b=20', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  await page.locator('#presetSelect').waitFor();

  await page.locator('#presetSelect').click();

  // 브라우저 기본 입력창(prompt/confirm)은 더 쓰지 않는다 — 모달로 이름을 받는다
  const dialogTypes = [];
  page.on('dialog', (dialog) => { dialogTypes.push(dialog.type()); void dialog.dismiss(); });

  await page.locator('#btnSavePreset').click();
  const modal = page.locator('#presetDialog');
  await expect(modal).toBeVisible();
  await expect(page.locator('#presetDialogInput')).toBeFocused();
  await expect(page.locator('#presetDialogSave')).toBeDisabled(); // 빈 이름은 저장 불가
  // UX0-2 P5: 푸터 취소 없음 · 우상단 X · 같은 그룹 필/사각 혼용 없음(G9a)
  await expect(page.locator('#presetDialogCancel')).toHaveCount(0);
  await expect(page.locator('#presetDialogClose')).toHaveAttribute('aria-label', '닫기');
  const g9 = (await checkLayout(page)).fails.filter((f) => /^G9/.test(f));
  expect(g9).toEqual([]);
  await page.locator('#presetDialogInput').fill('취소 이벤트 확인');
  await page.locator('#presetDialogInput').dispatchEvent('cancel', { bubbles: true });
  await expect(modal).toBeVisible();
  await expect(page.locator('#presetDialogInput')).toHaveValue('취소 이벤트 확인');
  // X로 닫으면 PUT 없이 닫히고 저장 버튼으로 초점이 돌아온다
  await page.locator('#presetDialogClose').click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator('#btnSavePreset')).toBeFocused();
  await page.locator('#btnSavePreset').click();
  await expect(modal).toBeVisible();

  // Esc로 닫으면 PUT 없이 닫히고 저장 버튼으로 초점이 돌아온다
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(page.locator('#btnSavePreset')).toBeFocused();
  expect(putPayload).toBeNull();

  await page.locator('#btnSavePreset').click();
  await page.locator('#presetDialogInput').fill('인트로');
  // 같은 이름이면 합쳐진다는 안내와 버튼 문구가 바뀐다
  await expect(page.locator('#presetDialogNote')).toHaveText('같은 이름의 프리셋이 있어요. 저장하면 기존 구간에 합쳐집니다.');
  await expect(page.locator('#presetDialogSave')).toHaveText('합쳐서 저장');
  await page.locator('#presetDialogInput').press('Enter');
  await expect.poll(() => putPayload).not.toBeNull();
  await expect(modal).toHaveCount(0);
  // 저장 성공 후에는 사라진 #btnSavePreset 대신 바뀐 #btnUpdatePreset으로 초점이 가야 한다(UX0-2 P2)
  await expect(page.locator('#btnUpdatePreset')).toBeFocused();
  expect(dialogTypes).toEqual([]);
  expect(putPayload.name).toBe('인트로');
  expect(putPayload.merge).toBe(true);
});

test('T2b: 프리셋 저장 응답을 기다리는 동안 초점이 모달 안에 남아 Space가 재생으로 새지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  let release;
  const gate = new Promise((r) => { release = r; });
  await mockApp(page, {
    ...USER_DATA_SR,
    routes: [...(USER_DATA_SR.routes || []), [(url) => url.pathname.includes('/presets'), async (route) => {
      if (route.request().method() !== 'PUT') return route.fulfill({ json: { presets: [] } });
      await gate;
      const body = JSON.parse(route.request().postData() || '{}');
      return route.fulfill({ json: { preset: { id: 'p-new', name: body.name, a: body.a, b: body.b, rate: 1, parts: [] } } });
    }]],
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw&a=10&b=20', { waitUntil: 'load' });
  await page.locator('#presetSelect').waitFor();
  await page.locator('#presetSelect').click();
  await page.locator('#btnSavePreset').click();
  await page.locator('#presetDialogInput').fill('벌스');
  await page.locator('#presetDialogInput').press('Enter');
  await expect(page.locator('#presetDialogSave')).toBeDisabled();
  const inside = () => page.evaluate(() => document.getElementById('presetDialog').contains(document.activeElement));
  expect(await inside()).toBe(true);
  await page.keyboard.press('Tab');
  expect(await inside()).toBe(true);
  const label = await page.locator('#playBtn').getAttribute('aria-label');
  await page.keyboard.press('Space');
  await expect(page.locator('#playBtn')).toHaveAttribute('aria-label', label);
  release();
  await expect(page.locator('#presetDialog')).toHaveCount(0);
});

test('T3: 세션 시트의 커버리지와 파트 상세 목록', async ({ page }) => {
  const sessionWithParts = {
    ...USER_DATA_SR,
    songDetail: {
      ...SR_SONG_DETAIL,
      sessions: [
        {
          id: 's-1',
          date: '2026-11-07',
          seconds: 300,
          minutes: 5,
          loops: 0,
          a: 10,
          b: 40,
          segment: '0:10–0:40',
          rate: 1,
          memo: '메모',
          coveragePct: 75,
          partStats: [
            { name: 'Part A', a: 10, b: 25, rate: 1, completed: true, seconds: 150, loops: 3 },
            { name: 'Part B', a: 25, b: 40, rate: 1, completed: false, seconds: 150, loops: 2 },
          ],
        },
      ],
    },
  };

  await mockApp(page, sessionWithParts);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#songRecord').waitFor();

  await expect(page.locator('.tl-memo')).toHaveCount(0);
  await page.locator('#songRecord .session-row').click();
  await expect(page.locator('#sessionSheet')).toContainText('커버리지 75%');

  const btnAccordion = page.locator('.btnAccordion').first();
  await expect(btnAccordion).toBeVisible();
  const partStats = page.locator('.tlPartStats').first();
  await expect(partStats).toBeHidden();
  await btnAccordion.click();
  await expect(partStats).toBeVisible();
  await expect(partStats).toContainText('Part A');
  await expect(partStats).toContainText('Part B');
});

test('T4: 테이크 비교 고르기 및 구간 완료 토글', async ({ page }) => {
  let patchCompleted = null;
  const mockWithPatch = {
    ...USER_DATA_SR,
    routes: [
      ...(USER_DATA_SR.routes || []),
      [
        (url) => url.pathname.includes('/complete'),
        (route) => {
          patchCompleted = JSON.parse(route.request().postData() || '{}');
          return route.fulfill({
            status: 200,
            contentType: 'application/json; charset=utf-8',
            body: JSON.stringify({
              ok: true,
              take: {
                ...SR_SONG_DETAIL.takes[0],
                completed: patchCompleted.completed,
              },
            }),
          });
        },
      ],
    ],
  };

  await mockApp(page, mockWithPatch);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#srTimeline .take-row').first().waitFor();

  const heads = page.locator('#songRecord .take-head');
  await expect(heads).toHaveCount(2);
  await page.locator('#srCompareBtn').click();
  await heads.nth(0).click();
  await heads.nth(1).click();
  await expect(heads.nth(0).locator('i')).toHaveText('A');
  await expect(heads.nth(1).locator('i')).toHaveText('B');
  await page.locator('#srCompareBtn').click();

  // 완료 응답은 첫 녹음(901, 오래된 쪽)이다
  await heads.nth(1).click();
  const btnComp = page.locator('#songRecord .btnComplete');
  await expect(btnComp).toBeVisible();
  await btnComp.click();
  await expect.poll(() => patchCompleted).not.toBeNull();
  expect(patchCompleted.completed).toBe(true);
  await expect(btnComp).toContainText('✓');
});

// DC-2b: 시작·끝과 현재 위치 설정은 시트에서 확인한다.
test('T5: 시작/끝 라벨, 대기 기본값과 본문 폭', async ({ page }) => {
  await mockApp(page, USER_DATA_SR);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();

  // 1. A/B 라벨이 '시작' / '끝'으로 렌더링되는지 확인
  await page.locator('#loopCell').click();
  await expect(page.locator('#loopSheet')).toBeVisible();
  await expect(page.locator('#setA')).toHaveAttribute('aria-label', '시작 · 지금 위치로');
  await expect(page.locator('#setB')).toHaveAttribute('aria-label', '끝 · 지금 위치로');
  await page.keyboard.press('Escape');
  await expect(page.locator('#loopCell')).toBeFocused();

  await expect(page.locator('#waitSelect')).toHaveCount(0);
  await expect(page.locator('#btnWaitTimer')).toHaveText('대기 없음');
  expect((await page.locator('#playerHeader').boundingBox()).width).toBe(1200);
});

// DS2-3: 토큰을 실제 계산값으로 해석한다(라이트·다크 공통 비교).
async function ds23Tokens(page) {
  return page.evaluate(() => {
    const read = (prop, val) => {
      const el = document.createElement('span');
      el.style[prop] = val;
      document.body.appendChild(el);
      const out = window.getComputedStyle(el)[prop];
      el.remove();
      return out;
    };
    return {
      selectBg: read('backgroundColor', 'var(--select-bg)'),
      selectLine: read('color', 'var(--select-line)'),
      seamHairline: read('color', 'var(--seam-hairline)'),
      reliefBottomMid: read('color', 'var(--relief-bottom-mid)'),
      shadowAmbient: read('color', 'var(--shadow-ambient)'),
      accent: read('backgroundColor', 'var(--accent)'),
    };
  });
}
const ds23Box = (el) => {
  const s = window.getComputedStyle(el);
  return {
    left: s.borderLeftWidth, leftColor: s.borderLeftColor, top: s.borderTopWidth, topColor: s.borderTopColor,
    widths: s.borderWidth, colors: s.borderColor,
    radius: s.borderTopLeftRadius, shadow: s.boxShadow, bgImage: s.backgroundImage, bg: s.backgroundColor,
    border: s.borderTopStyle,
  };
};

test('DC-2a 영상 곡률과 기존 폴더 카드, 상자 없는 테이크 목록 (1280)', async ({ page }) => {
  await mockApp(page, USER_DATA_SR);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  await page.locator('#songRecord .take-row').first().waitFor();
  const tk = await ds23Tokens(page);
  const b = await page.locator('#ppFolderPanel').evaluate(ds23Box);
  expect(b.widths).toBe('1px');
  expect(b.colors).toBe(tk.seamHairline);
  expect(b.radius).toBe('3px');
  expect(b.shadow).toContain(tk.shadowAmbient);
  expect(b.shadow).not.toContain(tk.reliefBottomMid);
  // DCR-2: 테이크 목록은 상자 없이 선으로만 나눈다
  await expect(page.locator('#songRecord .panel')).toHaveCount(0);
  await expect(page.locator('#videoBox')).toHaveCSS('border-top-left-radius', '3px');
  await expect(page.locator('#ppPlayCard')).toHaveCSS('border-top-width', '0px');
});

test('DC-2a 계기판 속도와 프리셋 저장 버튼 (1280)', async ({ page }) => {
  await mockApp(page, USER_DATA_SR);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  await page.locator('#songRecord .take-row').first().waitFor();
  const tk = await ds23Tokens(page);
  await expect(page.locator('#playerCells > *')).toHaveCount(3);
  await expect(page.locator('button#rates')).toHaveAttribute('data-value', '0.75');
  await expect(page.locator('#playerCells [data-rate] i')).toHaveCount(4);
  await expect(page.locator('#playerCells [data-rate] i[data-on]')).toHaveCount(1);
  await expect(page.locator('#saveBtn')).toHaveCount(0);
  await page.locator('#presetSelect').click();
  const save = page.locator('#btnSavePreset');
  await expect(save).toHaveCSS('border-radius', '9999px');
  await expect(save).toHaveCSS('height', '48px');
  await expect(save).toHaveText('지금 구간 새로 저장');
});

test('DC-2a 영상 없음: 곡 목록에서 URL 열기, 조작줄 비활성', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/practice.html', { waitUntil: 'load' });
  await expect(page.locator('#playerTransport button')).toHaveCount(8);
  await expect(page.locator('#playerTransport button:enabled')).toHaveCount(0);
  await page.locator('#libBtn').click();
  const input = await page.locator('#urlInput').evaluate((el) => ({ r: window.getComputedStyle(el).borderTopLeftRadius, f: window.getComputedStyle(el).fontSize }));
  expect(input).toEqual({ r: '3px', f: '16px' });
  await expect(page.locator('#lib #urlForm button[type="submit"]')).toHaveCSS('border-top-left-radius', '3px');
  expect(await page.locator('#lib').evaluate((el) => [...el.querySelectorAll('a, button')].filter((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && window.getComputedStyle(b).borderTopLeftRadius === '9999px';
  }).length)).toBe(0);
  await expect(page.locator('#tNow')).toHaveCSS('font-size', '24px');
  await expect(page.locator('#tNow')).toHaveCSS('font-weight', '500');
});

test('DS23-P4 다크: 네 변 1px 줄눈(SB-1)·평면 배경 (1280)', async ({ page }) => {
  await mockApp(page, USER_DATA_SR);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  const folder = await page.locator('#ppFolderPanel').evaluate(ds23Box);
  expect(folder.widths).toBe('1px');
  expect(folder.colors).toBe('rgb(38, 40, 45)');
  const play = await page.locator('#ppPlayCard').evaluate(ds23Box);
  expect(play.bgImage).toBe('none'); // UF-1 D1: 그라데이션 두께감 제거
});

test('T6 (UI-3): ✕ 구간 해제 확인 가드 및 프리셋 덮어쓰기 검증', async ({ page }) => {
  let putPayload = null;
  const mockWithPresets = {
    ...USER_DATA_SR,
    routes: [
      ...(USER_DATA_SR.routes || []),
      [
        (url) => url.pathname.includes('/presets'),
        (route) => {
          if (route.request().method() === 'GET') {
            return route.fulfill({
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify({
                presets: [
                  {
                    id: 'preset-1',
                    songId: SONG_0.id,
                    name: '인트로',
                    a: 10,
                    b: 25,
                    rate: 1,
                    completed: false,
                    createdAt: '2026-11-07T00:00:00Z',
                    updatedAt: '2026-11-07T00:00:00Z',
                  },
                ],
              }),
            });
          }
          if (route.request().method() === 'PUT') {
            putPayload = JSON.parse(route.request().postData() || '{}');
            return route.fulfill({
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify({
                ok: true,
                preset: {
                  id: 'preset-1',
                  songId: SONG_0.id,
                  name: putPayload.name,
                  a: putPayload.a,
                  b: putPayload.b,
                  rate: putPayload.rate || 1,
                  completed: false,
                  createdAt: '2026-11-07T00:00:00Z',
                  updatedAt: '2026-11-07T00:00:00Z',
                },
              }),
            });
          }
          return route.continue();
        },
      ],
    ],
  };

  await mockApp(page, mockWithPresets);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  await page.locator('#presetSelect').waitFor();

  // DC-2b: 현재 항목에는 덮어쓰기와 삭제, 푸터에는 새로 저장.
  await pickOption(page, 'presetSelect', 'preset-1');
  await page.locator('#presetSelect').click();
  await expect(page.locator('#presetSelect-list [aria-current="true"]')).toHaveAttribute('data-value', 'preset-1');
  await expect(page.locator('#presetSelect-list button')).toHaveCount(3);
  await expect(page.locator('#btnUpdatePreset')).toHaveAttribute('aria-label', '현재 구간으로 덮어쓰기');
  await expect(page.locator('#btnDeletePreset')).toHaveAttribute('aria-label', '프리셋 삭제');
  await expect(page.locator('#btnDeletePreset')).toHaveAttribute('title', '프리셋 삭제');
  await expect(page.locator('#btnSavePreset')).toHaveText('지금 구간 새로 저장');

  // 360px 모바일 뷰포트에서 프리셋 액션 버튼 줄바꿈(flex-wrap) 및 가로 스크롤 없음 검증
  await page.setViewportSize({ width: 360, height: 740 });
  const hasHScroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(hasHScroll).toBe(false);

  // 덮어쓰기 클릭 시 확인 모달 검증 (UXP D6)
  await page.locator('#btnUpdatePreset').click();
  await expect(page.locator('#confirmDialog')).toBeVisible();
  // UX0-2 P5: 덮어쓰기 확인도 대화상자 표준 — 푸터 취소 없음, 우상단 X
  await expect(page.locator('#confirmDialogCancel')).toHaveCount(0);
  await expect(page.locator('#confirmDialogClose')).toHaveAttribute('aria-label', '닫기');
  await page.locator('#confirmDialogOk').click();
  await expect.poll(() => putPayload).not.toBeNull();
  expect(putPayload.merge).toBe(false);

  // 구간 시트의 지우기에서 확인 창을 유지한다 (UXP D6)
  await page.keyboard.press('Escape');
  await page.locator('#loopCell').click();
  await page.locator('#clearBtn').click();
  await expect(page.locator('#confirmDialog')).toBeVisible();
  await page.locator('#confirmDialogOk').click();
  await expect(page.locator('#aTime')).toHaveText('--:--');
  await expect(page.locator('#bTime')).toHaveText('--:--');
});



// DC-2a: 한 줄 제목 기준 세로 예산 515px, 두 줄은 Q2 적용
for (const [w, h] of [[1920, 1080], [1440, 900], [2560, 1440]]) {
  test(`WF2-W: ${w}×${h} 영상 폭과 본문 좌우선`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await mockApp(page, USER_DATA_SR);
    await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
    await page.locator('#seekRow').waitFor();
    const r = await page.evaluate(() => {
      const b = (sel) => document.querySelector(sel).getBoundingClientRect();
      return { shell: b('[data-shell-variant="player"]'), page: document.documentElement.clientWidth, nav: b('nav.site-nav'), foot: b('footer'), video: b('#videoBox'), play: b('#playerTransport'), ctl: b('#playerCells') };
    });
    const bodyWidth = Math.max(1200, Math.min(1760, ((h - 515) * 16 / 9 + 36) * 2.55 / 1.55));
    expect(Math.abs(r.video.width - (bodyWidth * 1.55 / 2.55 - 38))).toBeLessThan(1);
    expect(r.foot.width).toBeLessThanOrEqual(1760);
    // Q2: 두 줄 제목은 한 줄 높이만큼 더 스크롤한다.
    if (h >= 1080) {
      const line = await page.locator('#songTitleBtn').evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
      expect(r.play.bottom).toBeLessThanOrEqual(h + line);
    }
    // DC-1: 상단 바는 화면 폭 전체, 본문은 가운데 틀
    expect(Math.abs(r.nav.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.nav.right - r.page)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.ctl.width - (bodyWidth / 2.55 - 32))).toBeLessThan(1);
    // 꼬리(라이트|다크 줄)도 넓어진 본문 틀 폭을 따른다
    expect(Math.abs(r.foot.left - r.video.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.foot.right - r.ctl.right)).toBeLessThanOrEqual(1);
  });
}

for (const width of [1280, 1150, 1000, 999, 900, 768, 390, 375, 360, 340, 320]) {
  test(`DC-2a 조작줄 순서·최소 크기·겹침·녹음 위치 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, USER_DATA_SR);
    await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
    await page.locator('#seekRow').waitFor();
    await expect(page.locator('#ppRecCard')).toHaveCount(0);
    const boxes = await page.locator('#playerTransport button').evaluateAll(nodes =>
      nodes.map(el => ({ id: el.id, ...el.getBoundingClientRect().toJSON() })));
    expect(boxes.map(b => b.id)).toEqual(['btnWaitTimer', 'markLoop', 'startBtn', 'backBtn', 'playBtn', 'fwdBtn', 'nextPresetBtn', 'recBtn']);
    for (const [i, b] of boxes.entries()) {
      if (['btnWaitTimer', 'markLoop'].includes(b.id)) {
        expect(b.height).toBe(32);
        const hit = await page.locator('#' + b.id).evaluate(el => getComputedStyle(el, '::after').top);
        expect(hit).toBe('-6px');
      } else expect(Math.min(b.width, b.height), b.id).toBeGreaterThanOrEqual(44);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(width);
      for (const a of boxes.slice(0, i)) {
        expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, a.id + '/' + b.id).toBe(true);
      }
    }
    const play = boxes[4];
    expect(play.width).toBe(width < 375 ? 60 : width <= 820 ? 64 : 76);
    expect(boxes[7].width).toBe(width <= 820 ? 44 : 56);
    for (const [i, b] of boxes.slice(2).entries()) {
      if (i === 5 && width < 340) expect(b.bottom).toBeLessThanOrEqual(play.top);
      else expect(Math.abs(b.y + b.height / 2 - play.y - play.height / 2)).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('WF2-P1: 마이크 권한 오류는 상자 밖 팝오버로 뜨고 재생 상자 높이는 변하지 않는다, ×로 닫힌다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    const deny = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: deny } });
  });
  await mockApp(page, USER_DATA_SR);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  const cardBox = () => page.locator('#ppPlayCard').boundingBox();
  const before = await cardBox();
  await expect(page.locator('#recPop')).toBeHidden();
  await page.locator('#recBtn').click();
  const pop = page.locator('#recPop');
  await expect(pop).toBeVisible();
  await expect(page.locator('#recMsg')).toHaveText('마이크 권한이 필요해요. 브라우저 주소창에서 마이크를 허용해 주세요');
  const after = await cardBox();
  expect(after.height).toBe(before.height);
  const popBox = await pop.boundingBox();
  expect(popBox.y + popBox.height).toBeLessThanOrEqual(after.y + 1); // 상자 위쪽 바깥
  expect(popBox.x).toBeGreaterThanOrEqual(0);
  await page.locator('#recPopClose').click();
  await expect(pop).toBeHidden();
  await expect(page.locator('#recBtn')).toBeFocused();
});

test('WF2-P2: Drive 미연결은 주황 점 + 짧은 글자, 누르면 팝오버에 안내와 연결 버튼', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  const status = page.locator('#recDriveBanner');
  await expect(status).toBeVisible();
  await expect(status).toHaveText('Drive 미연결');
  await expect(page.locator('#btnRecDriveConnect')).toBeHidden();
  await expect(status).toHaveAttribute('aria-expanded', 'false');
  await status.click();
  await expect(status).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#recPop')).toContainText('Google Drive 미연결 시 가장 최근 연습 곡 1곡만 서버에 녹음할 수 있어요.');
  await expect(page.locator('#btnRecDriveConnect')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#recPop')).toBeHidden();
  await expect(status).toBeFocused();
});

test('DC-2a 재생 상태 전환 중 원형 버튼 크기 유지', async ({ page }) => {
  await setupConsole(page);
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  const play = page.locator('#playBtn');
  await expect(play).toHaveCSS('border-radius', '50%');
  const before = await play.boundingBox();
  await play.click();
  await expect(play).toHaveAttribute('data-playing', 'true');
  expect((await play.boundingBox()).height).toBe(before.height);
});

// PR-1: 재생 줄 순서 ⏮ 맨 왼쪽 + −5 · ▶ · +5, 대기 시간 묶음 상한·반복 버튼 확대 (결과/M0-0 §4 4~6)
for (const width of [1280, 1150, 768, 390]) {
  test(`PR1-O: 재생 줄 순서 ⏮ · −5 · ▶ · +5 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, USER_DATA_SR);
    await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
    await page.locator('#seekRow').waitFor();
    const r = await page.evaluate(() => {
      const b = (id) => document.getElementById(id).getBoundingClientRect();
      const ids = ['startBtn', 'backBtn', 'playBtn', 'fwdBtn', 'recBtn'];
      const row = document.getElementById('startBtn').parentElement;
      const rowCs = getComputedStyle(row);
      const rr = row.getBoundingClientRect();
      return {
        rects: Object.fromEntries(ids.map((i) => [i, b(i)])),
        rowLeft: rr.left + parseFloat(rowCs.paddingLeft),
        rowRight: rr.right - parseFloat(rowCs.paddingRight),
        firstId: row.firstElementChild.id,
      };
    });
    const { startBtn: s, backBtn: bk, playBtn: p, fwdBtn: f } = r.rects;
    expect(r.firstId).toBe('startBtn'); // DOM 순서도 ⏮이 먼저(Tab 순서 = 보이는 순서)
    expect(Math.abs(s.left - r.rowLeft)).toBeLessThanOrEqual(1); // ⏮ 맨 왼쪽
    expect(bk.left).toBeGreaterThanOrEqual(s.right);
    expect(p.left).toBeGreaterThanOrEqual(bk.right);
    expect(f.left).toBeGreaterThanOrEqual(p.right);
    expect(p.width).toBeGreaterThanOrEqual(bk.width - 1); // ▶가 가운데 묶음의 중심
    if (width <= 600) {
      // 전화 폭 5칸(⏮ −5 ▶ +5 저장): ▶가 줄 정가운데
      const mid = (r.rowLeft + r.rowRight) / 2;
      expect(Math.abs((p.left + p.right) / 2 - mid)).toBeLessThanOrEqual(1);
    } else {
      expect(r.rects.recBtn.left).toBeGreaterThanOrEqual(f.right);
    }
  });
}

test('PR1-I: 처음으로(#startBtn)는 글자 ⏮가 아니라 SVG 아이콘, 접근 이름 유지', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, USER_DATA_SR);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();
  const btn = page.locator('#startBtn');
  await expect(btn).toHaveAttribute('aria-label', /\S/);
  const info = await btn.evaluate((el) => {
    const svg = el.querySelector('svg');
    const r = svg && svg.getBoundingClientRect();
    return { text: el.textContent.trim(), hasSvg: !!svg, hidden: svg && svg.getAttribute('aria-hidden'), w: r && r.width, h: r && r.height, fill: svg && getComputedStyle(svg).fill, color: getComputedStyle(el).color };
  });
  expect(info.text).toBe(''); // U+23EE 같은 글자 없음(모바일 컬러 이모지 방지)
  expect(info.hasSvg).toBe(true);
  expect(info.hidden).toBe('true');
  expect(info.w).toBeGreaterThanOrEqual(18);
  expect(info.h).toBeGreaterThanOrEqual(18);
  expect(info.fill).toBe(info.color); // currentColor — 다크 모드·비활성도 글자색을 따른다
});

// UXN-A's previous secondary wait/wrap expectations are superseded by UXN-AC below.

// ---------- UXR-3: 연습 화면 재배치 + 선택 폴더 곡 목록 ----------
const CAT_JAZZ = '00000000-0000-4000-8000-000000000301';
const CAT_POP = '00000000-0000-4000-8000-000000000302';
const CAT_EMPTY = '00000000-0000-4000-8000-000000000303';
const UX3_CATEGORIES = [
  { id: CAT_JAZZ, name: 'Jazz', sortOrder: 0, onHome: true, songCount: 2 },
  { id: CAT_POP, name: 'Pop', sortOrder: 1, onHome: true, songCount: 1 },
  { id: CAT_EMPTY, name: '빈 분류', sortOrder: 2, onHome: false, songCount: 0 },
];
// 곡1: Jazz+Pop(두 폴더), 곡2: Jazz, 곡3: 미분류
const UX3_SONGS = FIXTURES.longSongs(3).map((s, i) => ({
  ...s,
  title: `Song ${i + 1}`,
  categoryIds: [[CAT_JAZZ, CAT_POP], [CAT_JAZZ], []][i],
}));
const UX3_JSON = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });

function ux3Mock({ categories = () => ({ categories: UX3_CATEGORIES }), songs, count = {} } = {}) {
  const base = { ...STATES.userData, songs: songs || UX3_SONGS, songDetail: SR_SONG_DETAIL };
  return {
    ...base,
    routes: [
      [
        (url) => url.pathname === '/api/v1/categories',
        (route) => {
          count.cat = (count.cat || 0) + 1;
          const r = categories(count.cat);
          return r && r.__status ? UX3_JSON(route, r.body, r.__status) : UX3_JSON(route, r);
        },
      ],
    ],
  };
}

for (const width of [1280, 1150]) {
  test(`UXR3-PL01: 데스크톱 2열 배치 — 영상/계기판 윗선, 재생 줄은 타임라인 아래, 기록은 아래 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, ux3Mock());
    await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
    await page.locator('#songRecord').waitFor();
    const r = await wideRects(page);
    expect(Math.abs(r.video.top - r.cells.top)).toBeLessThanOrEqual(1);
    expect(r.video.right).toBeLessThan(r.cells.left);
    expect(r.record.top).toBeGreaterThanOrEqual(r.cells.bottom);
    expect(r.folder.top).toBeGreaterThanOrEqual(r.record.bottom);
    expect(r.seek.top).toBeGreaterThanOrEqual(r.video.bottom);
    expect(r.transport.top).toBeGreaterThanOrEqual(r.seek.bottom);
    expect(r.preset.top).toBeGreaterThanOrEqual(r.seek.bottom);
    expect(r.transport.top).toBeGreaterThanOrEqual(r.preset.bottom);
  });
}

test('UXR3-PL02: 모바일 단일 열·DOM 순서·목록 바로 표시(SL-1 D9), 999↔1000에서 플레이어 노드·선택 폴더 유지', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#ppFolderPanel').waitFor();
  const order = await page.evaluate(() => {
    const ids = ['videoBox', 'playerCells', 'seekRow', 'presetSelect', 'playerTransport', 'songRecord', 'ppFolderPanel'];
    const tops = ids.map((i) => document.getElementById(i).getBoundingClientRect().top);
    return { tops, hScroll: document.documentElement.scrollWidth > window.innerWidth };
  });
  expect([...order.tops].sort((a, b) => a - b)).toEqual(order.tops);
  expect(order.hScroll).toBe(false);
  // SL-1 D9: 펼치기 버튼 없음 — 모바일도 목록이 바로 보이고 안에서 스크롤
  await expect(page.locator('#folderToggle')).toHaveCount(0);
  await expect(page.locator('#folderList')).toBeVisible();
  await pickOption(page, 'folderSelect', CAT_POP);

  await page.evaluate(() => { window.__playerEl = document.getElementById('player'); });
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.setViewportSize({ width: 999, height: 900 });
  await page.setViewportSize({ width: 1000, height: 900 });
  expect(await page.evaluate(() => window.__playerEl === document.getElementById('player'))).toBe(true);
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', CAT_POP);
  await expect(page.locator('#folderList')).toBeVisible();
});

test('UXR3-PL05: 전체/폴더/미분류 필터·곡 수·중복 소속·빈 폴더', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  const items = page.locator('#folderList li button');
  await expect(items).toHaveCount(3); // 기본값: 전체 곡
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__all');
  await pickOption(page, 'folderSelect', CAT_JAZZ);
  await expect(items).toHaveText([/Song 1/, /Song 2/]);
  await expect(page.locator('#folderCount')).toHaveText(/2/);
  await pickOption(page, 'folderSelect', CAT_POP);
  await expect(items).toHaveText([/Song 1/]); // 곡1은 Pop에도 한 번만
  await pickOption(page, 'folderSelect', '__uncategorized');
  await expect(items).toHaveText([/Song 3/]);
  await pickOption(page, 'folderSelect', CAT_EMPTY);
  await expect(items).toHaveCount(0);
  await expect(page.locator('#folderList')).toContainText('이 폴더에는 곡이 없습니다');
});

test('UXR3-PL06: 곡 GET 실패→재시도 성공, 분류 envelope 오형태는 오류(빈 목록과 구분)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // 1) 분류 응답이 잘못된 형태 → 오류 + 재시도로 복구
  const count = {};
  await mockApp(
    page,
    ux3Mock({ count, categories: (n) => (n === 1 ? { categories: { oops: true } } : { categories: UX3_CATEGORIES }) })
  );
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  const panel = page.locator('#ppFolderPanel');
  await expect(panel).toContainText('곡 목록을 불러오지 못했습니다');
  await expect(page.locator('#folderList li button')).toHaveCount(0);
  await expect(panel).not.toContainText('저장한 곡이 없습니다');
  await page.locator('#folderRetry').click();
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  await expect(panel).not.toContainText('곡 목록을 불러오지 못했습니다');
});

test('UXR3-PL03: 긴 폴더/곡 제목·30곡 스크롤(높이 ≤320, scrollHeight > clientHeight, 마지막 곡 도달/선택)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const longSongs = FIXTURES.longSongs(30).map((s, i) => ({
    ...s,
    title: `Song ${i + 1} — ${LONG_TITLE}`,
    categoryIds: [CAT_JAZZ],
  }));
  const longCategories = [
    { id: CAT_JAZZ, name: 'Very Long Category Name That Should Wrap Or Ellipsize Gracefully', sortOrder: 0, onHome: true, songCount: 30 },
  ];
  await mockApp(page, ux3Mock({ songs: longSongs, categories: () => ({ categories: longCategories }) }));
  await page.goto('/practice.html?v=abcdefghij1', { waitUntil: 'load' });
  await page.locator('#ppFolderPanel').waitFor();

  const folderBody = page.locator('#folderList');
  await expect(folderBody).toBeVisible();
  const box = await folderBody.boundingBox();
  expect(box.height).toBeLessThanOrEqual(321);

  const scroll = await folderBody.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
  expect(scroll.sh).toBeGreaterThan(scroll.ch);

  const items = folderBody.locator('li button');
  await expect(items).toHaveCount(30);

  // 마지막 곡(30번째 곡)까지 목록 내부 스크롤하여 도달
  await folderBody.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const lastBtn = items.last();
  await expect(lastBtn).toBeVisible();
  await expect(lastBtn).toContainText('Song 30');

  // 목록 내부 스크롤 조작 중 페이지 전체 스크롤 점프 없음
  const pageY = await page.evaluate(() => window.scrollY);
  expect(pageY).toBeLessThanOrEqual(10);
});

test('UXR3-PL04: 홈에서 삭제/미존재 분류 전달 시 전체 곡 복구 및 안내', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, ux3Mock());
  // 존재하지 않는 분류 ID를 sessionStorage에 설정
  await page.addInitScript(() => {
    sessionStorage.setItem('ulp:open-category', '00000000-0000-4000-8000-000000000399');
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#ppFolderPanel').waitFor();

  // 삭제된 분류는 전체로 복구되고 안내 메시지 표시
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__all');
  const panel = page.locator('#ppFolderPanel');
  await expect(panel).toContainText('선택한 폴더를 찾을 수 없어 전체 곡을 표시합니다');
  // 세션 스토리지 값은 소비됨
  expect(await page.evaluate(() => sessionStorage.getItem('ulp:open-category'))).toBeNull();
  // 현재 곡이 다중 분류(곡1: Jazz+Pop)여도 임의로 폴더가 변경되지 않고 __all 유지
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__all');
});

test('UXR3-PL07: A 조회 중 B 로그인 계정 경합 — 지연 응답 해제 후 B 화면에 A 데이터 없음', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  let resolveUserASongs;
  const userASongsDelayed = new Promise((r) => { resolveUserASongs = r; });
  let resolveUserBSongs;
  const userBSongsDelayed = new Promise((r) => { resolveUserBSongs = r; });

  const userAId = '00000000-0000-4000-8000-000000000001';
  const userBId = '00000000-0000-4000-8000-000000000002';
  const songA = { ...UX3_SONGS[0], id: 'song-a-1', title: 'User A Secret Song' };
  const songB = { ...UX3_SONGS[1], id: 'song-b-1', title: 'User B Welcome Song' };

  let currentUid = userAId;
  let songsReqCount = 0;
  await mockApp(page, {
    ...STATES.userData,
    routes: [
      [
        (url) => url.pathname.startsWith('/api/v1/me'),
        (route) => UX3_JSON(route, { ...DEFAULT_ME, id: currentUid, email: currentUid === userAId ? 'a@example.com' : 'b@example.com' }),
      ],
      [
        (url) => url.pathname === '/api/v1/songs' && url.searchParams.get('brief') !== '1',
        async (route) => {
          songsReqCount++;
          if (songsReqCount === 1) {
            await userASongsDelayed;
            return UX3_JSON(route, { songs: [songA] });
          }
          await userBSongsDelayed;
          return UX3_JSON(route, { songs: [songB] });
        },
      ],
      [
        (url) => url.pathname === '/api/v1/categories',
        (route) => UX3_JSON(route, { categories: UX3_CATEGORIES }),
      ],
    ],
  });

  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#ppFolderPanel').waitFor();

  // A 요청이 진행 중인 상태에서 B로 로그인 전환
  currentUid = userBId;
  await page.evaluate((bId) => {
    window.__supabaseAuthListener('SIGNED_IN', {
      access_token: 'fake-jwt-token-b',
      user: { id: bId, email: 'b@example.com', user_metadata: {} },
    });
  }, userBId);

  // A 응답 먼저 해제
  resolveUserASongs();

  // B 화면에는 여전히 A 데이터가 노출되지 않음
  const panel = page.locator('#ppFolderPanel');
  await expect(panel).not.toContainText('User A Secret Song');

  // 이제 B 응답 해제
  resolveUserBSongs();

  // B 화면에는 B의 곡만 표시되고 A 곡은 없음
  await expect(panel).toContainText('User B Welcome Song');
  await expect(panel).not.toContainText('User A Secret Song');
});

test('UXR3-PL09: 현재 곡 재클릭 no-op, 다른 곡 전환 중 잠금(aria-disabled)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  let resolveSaveProgress;
  const saveProgressDelayed = new Promise((r) => { resolveSaveProgress = r; });
  let saveReqCount = 0;

  await mockApp(page, {
    ...STATES.userData,
    songs: UX3_SONGS,
    songDetail: { song: UX3_SONGS[0], sessions: [], takes: [] },
    routes: [
      [
        (url) => url.pathname === '/api/v1/practice/save',
        async (route) => {
          saveReqCount++;
          await saveProgressDelayed;
          return UX3_JSON(route, { ok: true, song: UX3_SONGS[0] });
        },
      ],
      [
        (url) => url.pathname === '/api/v1/categories',
        (route) => UX3_JSON(route, { categories: UX3_CATEGORIES }),
      ],
    ],
  });

  // 곡1로 진입 (videoId = UX3_SONGS[0].videoId)
  await page.goto(`/practice.html?v=${UX3_SONGS[0].videoId}`, { waitUntil: 'load' });
  await page.locator('#ppFolderPanel').waitFor();

  const song1Btn = page.locator('#folderList li button').first();
  const song2Btn = page.locator('#folderList li button').nth(1);

  // 현재 곡은 aria-current="true"
  await expect(song1Btn).toHaveAttribute('aria-current', 'true');
  await expect(song2Btn).not.toHaveAttribute('aria-current', 'true');

  // 현재 곡 재클릭: no-op (진행 저장이나 전환 발생 안 함)
  await song1Btn.click();
  expect(saveReqCount).toBe(0);

  // 배속 버튼을 클릭하여 변경 사항(dirty)을 생성
  await page.locator('#rates').click();

  // 다른 곡 클릭: 진행 저장 완료까지 곡 버튼들에 aria-disabled="true"
  await song2Btn.click();
  await expect(song1Btn).toHaveAttribute('aria-disabled', 'true');
  await expect(song2Btn).toHaveAttribute('aria-disabled', 'true');

  // 지연된 저장 응답 완료 후 잠금 해제 및 aria-current 이동
  resolveSaveProgress();
  await expect(song2Btn).toHaveAttribute('aria-current', 'true');
  await expect(song1Btn).not.toHaveAttribute('aria-disabled', 'true');
  await expect(song2Btn).not.toHaveAttribute('aria-disabled', 'true');
});

// RECFIX-1(F7): PL-08 — 현재 곡 분류 할당 성공이 인라인 선택 폴더 목록에 같은 데이터로 반영된다
test('UXR3-PL08: 현재 곡을 빈 분류에 넣으면 그 폴더 목록·곡 수에 즉시 나타나고 실패하면 되돌린다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const mock = ux3Mock();
  let patchFail = false;
  const patches = [];
  mock.routes.push([
    (url) => /^\/api\/v1\/songs\/[^/]+$/.test(url.pathname),
    (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      const body = route.request().postDataJSON();
      patches.push(body);
      if (patchFail) return UX3_JSON(route, { code: 'INTERNAL' }, 500);
      return UX3_JSON(route, { song: { ...UX3_SONGS[0], categoryIds: body.categoryIds } });
    },
  ]);
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  const items = page.locator('#folderList li button');
  await pickOption(page, 'folderSelect', CAT_EMPTY);
  await expect(items).toHaveCount(0);

  await page.locator('#playerMoreBtn').click();
  await page.locator('#songCatBtn').click();
  await page.locator(`#songCatPop [data-category="${CAT_EMPTY}"] input`).check();
  await expect(items).toHaveText([/Song 1/]);
  await expect(page.locator('#folderCount')).toHaveText(/1/);
  expect(patches.at(-1).categoryIds).toContain(CAT_EMPTY);

  // 실패하면 화면 반영을 되돌린다(성공으로 남기지 않음)
  const beforeFailPatches = patches.length;
  patchFail = true;
  await page.locator(`#songCatPop [data-category="${CAT_EMPTY}"] input`).click();
  await expect.poll(() => patches.length).toBe(beforeFailPatches + 1);
  await expect(items).toHaveText([/Song 1/]);
  await expect(page.locator(`#songCatPop [data-category="${CAT_EMPTY}"] input`)).toBeChecked();
});

// RECFIX-1(F7): PL-11 → SL-1 D9로 접힘이 없어졌다. 390에서 폴더 박스 다음 Tab이 곧 목록 첫 곡에 닿는다
test('UXR3-PL11: 390 폴더 박스(#folderSelect) 다음 Tab으로 목록 첫 곡에 도달', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  const box = page.locator('#folderSelect');
  await expect(box).toHaveAttribute('aria-controls', /.+/);
  await box.focus();
  const inList = async () => page.evaluate(() => Boolean(document.activeElement?.closest('#folderList')));
  let reached = false;
  for (let i = 0; i < 4 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await inList();
  }
  expect(reached).toBe(true);
});

test('UXR3-PL10: guest / Drive 미연결 / 녹음 상태 가드', async ({ page }) => {
  // 1) guest 상태: 드라이브 배너 없음, 폴더 로그인 유도
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await expect(page.locator('#recDriveBanner')).toBeHidden();
  await expect(page.locator('#ppFolderPanel')).toContainText('로그인하면 폴더별 곡 목록을 볼 수 있어요');

  // 2) 로그인 + Drive 미연결: 배너 노출, 영상 없음일 때 녹음 버튼 disabled
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html', { waitUntil: 'load' }); // 영상 없음
  await expect(page.locator('#recDriveBanner')).toBeVisible();
  await expect(page.locator('#recBtn')).toBeDisabled();
  // 로그인 목록은 영상이 없어도 사용 가능
  await expect(page.locator('#folderList li button')).toHaveCount(3);
});


// UXN-Z: URL focus must not trigger iOS's small-input auto zoom.
for (const width of [390, 768, 1150, 1280]) {
  test(`UXN-Z ${width}: 곡 목록 URL 입력 글자 16px 및 열기 버튼 간격`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, STATES.guest);
    await page.goto('/practice.html', { waitUntil: 'load' });
    await expect(page.locator('#playerHeader input')).toHaveCount(0);
    await page.locator('#libBtn').click();
    const drawerInput = page.locator('#urlInput');
    await expect(drawerInput).toBeVisible();
    await expect(drawerInput).toHaveCSS('font-size', '16px');
    const drawer = await drawerInput.boundingBox();
    const drawerOpen = await page.locator('#urlForm button[type="submit"]').boundingBox();
    expect(drawer.x + drawer.width).toBeLessThanOrEqual(drawerOpen.x);
    expect(drawerOpen.x + drawerOpen.width).toBeLessThanOrEqual(width);
    if (process.env.LAYOUT_SHOTS) {
      await page.locator('#urlForm').screenshot({ path: `test-results/uxn-input/drawer-${width}.png` });
      if (width === 1280) {
        await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
        await page.locator('#urlForm').screenshot({ path: 'test-results/uxn-input/drawer-dark.png' });
      }
    }
  });
}


test('PX1-N1 PLAYER 헤더에는 연습실 링크가 없고 PRACTICE 탭으로 이동', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, USER_DATA_SR);
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await expect(page.locator('#playerHeader a')).toHaveCount(0);
  const link = page.locator('[data-tabbar] a[href="chords.html"]');
  await link.click();
  await expect(page).toHaveURL(/\/chords\.html$/);
  await expect(page.locator('[data-tabbar] [aria-current="page"]')).toHaveText('PRACTICE');
});

test('UX11 곡 추가는 명시적 요청 한 번으로 실행하고 메뉴 버튼에 초점을 돌려준다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  let postCount = 0;
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  await mockApp(page, {
    ...USER_DATA_SR,
    songs: [],
    routes: [...USER_DATA_SR.routes, [/\/api\/v1\/songs\/?$/, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      postCount++;
      await pending;
      return route.fulfill({ status: 201, json: { song: SONG_0, created: true } });
    }]],
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw&a=12&b=22');
  await page.locator('#playerMoreBtn').click();
  const add = page.locator('#saveBtn');
  await expect(add).toBeVisible();
  await expect(page.locator('#btnSavePreset')).toHaveCount(0);
  expect(postCount).toBe(0);
  await add.focus();
  await page.keyboard.press('Enter');
  try {
    await expect(page.locator('#playerMoreBtn')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(add).toBeDisabled();
    await page.keyboard.press('Escape');
  } finally {
    release();
  }
  await expect(add).toHaveCount(0);
  await expect(page.locator('#syncState')).toHaveText('보관함에 추가했어요');
  await expect(page.locator('#playerMoreBtn')).toBeFocused();
  await page.locator('#presetSelect').click();
  await expect(page.locator('#btnSavePreset')).toBeVisible();
  expect(postCount).toBe(1);
});

for (const width of [320, 360, 390, 768, 880, 1150, 1280]) {
  test(`DC-2b ${width}px 구간 시트 열 정렬과 프리셋 저장 가드(PX-1)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupConsole(page, 0, { ...SONG_0, a: null, b: null, pos: 0 });
    await page.goto('/practice.html?v=jNQXAC9IVRw');
    await page.locator('#presetSelect').click();
    const save = page.locator('#btnSavePreset');
    const hint = page.locator('#presetHint');
    await expect(save).toBeVisible();
    await expect(save).toHaveAttribute('aria-disabled', 'true');
    await save.dispatchEvent('click');
    await expect(hint).toHaveText('시작·끝을 먼저 지정하세요');
    await expect(page.locator('#presetDialog')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await expect(page.locator('#seek')).toBeEnabled();
    await page.locator('#loopCell').click();
    await page.locator('#setA').click();
    await expect(page.locator('#aTime')).toHaveText('0:00.0');
    await page.evaluate(() => { window.position = 5; });
    await page.locator('#setB').click();
    await expect(page.locator('#bTime')).toHaveText('0:05.0');
    const a = await page.locator('#setA').boundingBox();
    const b = await page.locator('#setB').boundingBox();
    expect(a.x).toBeCloseTo(b.x);
    expect(a.width).toBeCloseTo(b.width);
    expect(a.height).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
    const dialog = await page.locator('#loopSheet').boundingBox();
    expect(dialog.x).toBeGreaterThanOrEqual(0);
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(width);
    if (process.env.LAYOUT_SHOTS && [390, 1280].includes(width)) {
      await page.locator('#loopSheet').screenshot({ path: `test-results/dc2b/loop-${width}.png` });
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await page.locator('#loopSheet').screenshot({ path: `test-results/dc2b/loop-${width}-dark.png` });
    }
    await page.keyboard.press('Escape');

    await page.locator('#presetSelect').click();
    await expect(save).not.toHaveAttribute('aria-disabled');
    await expect(hint).toHaveText('');
    await page.keyboard.press('Escape');
    await page.locator('#loopCell').click();
    await page.locator('#clearBtn').click();
    await page.locator('#confirmDialogOk').click();
    await page.keyboard.press('Escape');
    await page.locator('#presetSelect').click();
    await expect(save).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');

    const wait = page.locator('#btnWaitTimer');
    for (let i = 0; i < 3; i++) {
      await expect(wait).toHaveText('대기 없음');
      await wait.click();
      await expect(wait).toHaveText('대기 3s');
      await expect(wait).toHaveAttribute('aria-pressed', 'true');
      await wait.click();
    }
  });
}

test('UXN-AC timer: three seconds only, cancellation never resumes playback', async ({ page }) => {
  await mockApp(page, USER_DATA_SR);
  await page.route(/https:\/\/(www\.)?youtube\.com\/.*/, route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.__ytPlays=0;window.YT={PlayerState:{PLAYING:1,PAUSED:2},Player:function(el,opts){
      const api={getCurrentTime:()=>20,getDuration:()=>100,getAvailablePlaybackRates:()=>[1],setPlaybackRate(){},seekTo(){},
      playVideo(){window.__ytPlays++;opts.events.onStateChange({data:1})},pauseVideo(){opts.events.onStateChange({data:2})},destroy(){}};
      queueMicrotask(()=>opts.events.onReady());return api;}};window.onYouTubeIframeAPIReady?.();`,
  }));
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await expect(page.locator('#playBtn')).toBeEnabled();
  await page.clock.install();
  await page.locator('#playBtn').click();
  await expect.poll(()=>page.evaluate(()=>window.__ytPlays)).toBe(1);
  const wait=page.locator('#btnWaitTimer');
  await wait.click();await expect(wait).toHaveText('대기 3s');
  await page.locator('#startBtn').click();await expect(page.locator('#loopCount small')).toHaveText('대기 3s');
  await page.clock.runFor(1000);await expect(page.locator('#loopCount small')).toHaveText('대기 2s');
  await wait.click();await expect(wait).toHaveText('대기 없음');
  await page.clock.runFor(4000);expect(await page.evaluate(()=>window.__ytPlays)).toBe(1);
  await page.locator('#playBtn').click();
  await expect.poll(()=>page.evaluate(()=>window.__ytPlays)).toBe(2);
  await wait.click();await page.locator('#startBtn').click();await expect(page.locator('#loopCount small')).toHaveText('대기 3s');
  await page.clock.runFor(2999);expect(await page.evaluate(()=>window.__ytPlays)).toBe(2);
  await page.clock.runFor(1);await expect.poll(()=>page.evaluate(()=>window.__ytPlays)).toBe(3);
  await expect(wait).toHaveText('대기 3s');
});

// ---------- SL-1 플레이어 곡 목록·분류 화면 (진행_SL_곡목록분류.md §2, 시안 명세/SL_시안.html) ----------
test('SL1-01 1280: ①곡 목록 아이콘 ②라벨 13px ④⑦폴더 박스·목록 간격 ⑤앱 선택창 위치·키보드 ⑨제목 수정', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, ux3Mock());
  // 현재 곡(Song 1)이 목록에 있어야 "현재 곡이 이 폴더에 없음" 안내가 박스·목록 사이에 끼지 않는다
  await page.goto(`/practice.html?v=${UX3_SONGS[0].videoId}`, { waitUntil: 'load' });
  await expect(page.locator('#folderList li button')).toHaveCount(3);

  // ① 곡 목록은 3줄 아이콘만 표시하고 분류 버튼과 세로 중심을 맞춘다.
  const library = page.getByRole('button', { name: '곡 목록', exact: true });
  await expect(library).toHaveText('');
  await expect(library.locator('svg')).toHaveCount(1);
  await expect(library).toHaveCSS('border-top-width', '0px');
  const [listButton, urlBox] = await Promise.all([library.boundingBox(), page.locator('#playerViewTabs').boundingBox()]);
  expect(Math.abs(listButton.y + listButton.height / 2 - urlBox.y - urlBox.height / 2)).toBeLessThanOrEqual(1);

  // ② 패널 라벨 13px
  for (const lab of await page.locator('.pp-lab').all()) await expect(lab).toHaveCSS('font-size', '13px');
  await expect(page.locator('#folderSelectLabel')).toHaveText('폴더 선택');

  // ⑦ 제목 줄·펼치기 없음, 박스 안 "이름 · N곡"
  await expect(page.locator('#folderToggle')).toHaveCount(0);
  await expect(page.locator('#folderSelect')).toHaveText(/전체 곡\s*·\s*3곡/);
  // ④ 폴더+정렬 줄 가로 = 곡 카드 가로, ▾ 오른쪽 여백 = 글자 왼쪽 여백, 목록은 박스 아래 8px
  const g = await page.evaluate(() => {
    const box = document.getElementById('folderSelect').getBoundingClientRect();
    const sortBox = document.getElementById('folderSortSelect').getBoundingClientRect();
    const card = document.querySelector('#folderList li button').getBoundingClientRect();
    const val = document.querySelector('#folderSelect > span').getBoundingClientRect();
    const chev = document.querySelector('#folderSelect > span:last-child').getBoundingClientRect();
    return { bl: box.left, br: sortBox.right, cl: card.left, cr: card.right, gap: card.top - box.bottom,
      padL: val.left - box.left, padR: box.right - chev.right };
  });
  expect(Math.abs(g.bl - g.cl)).toBeLessThanOrEqual(1);
  expect(Math.abs(g.br - g.cr)).toBeLessThanOrEqual(1);
  expect(Math.abs(g.gap - 8)).toBeLessThanOrEqual(1);
  // ▾는 회전한 사각형이라 바깥 상자가 약 2px 넓다
  expect(Math.abs(g.padL - g.padR)).toBeLessThanOrEqual(3);

  // ⑤ D3: 목록은 박스 바로 아래, 같은 가로. 기본 <select> 없음
  await expect(page.locator('#ppFolderPanel select')).toHaveCount(0);
  await page.locator('#folderSelect').click();
  const list = page.locator('#folderSelect-list');
  await expect(list).toBeVisible();
  await expect(page.locator('#folderSelect')).toHaveAttribute('aria-expanded', 'true');
  const p = await page.evaluate(() => {
    const b = document.getElementById('folderSelect').getBoundingClientRect();
    const l = document.getElementById('folderSelect-list').getBoundingClientRect();
    return { dl: l.left - b.left, dw: l.width - b.width, dy: l.top - b.bottom };
  });
  expect(Math.abs(p.dl)).toBeLessThanOrEqual(1);
  expect(Math.abs(p.dw)).toBeLessThanOrEqual(1);
  expect(p.dy).toBeGreaterThanOrEqual(0);
  expect(p.dy).toBeLessThanOrEqual(6);
  // LB-2: 내 보관함 그룹 아래 아티스트별 가상 폴더 그룹(UX3 곡 3개 모두 artist 'Artist')
  await expect(list.locator('[role="option"]')).toHaveText([/전체 곡\s*3곡/, /Jazz\s*2곡/, /Pop\s*1곡/, /빈 분류\s*0곡/, /미분류\s*1곡/, /Artist\s*3곡/]);
  await expect(list.locator('[data-group-head]')).toHaveText(['내 보관함', '아티스트별']);
  // 목록을 다시 열 때 클릭 위치에 남은 포인터가 키보드 활성 항목에 개입하지 않게 한다.
  await page.mouse.move(5, 5);
  // Esc = 닫고 박스로 초점, 재생 단축키로 새지 않음
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(page.locator('#folderSelect')).toBeFocused();
  // 키보드: ↓ 열기 → ↓ → Enter = Jazz
  await page.keyboard.press('ArrowDown');
  await expect(list).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const jazzOptionId = await list.getByRole('option', { name: /^Jazz/ }).getAttribute('id');
  await expect(list).toHaveAttribute('aria-activedescendant', jazzOptionId);
  await page.keyboard.press('Enter');
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', CAT_JAZZ);
  await expect(page.locator('#folderCount')).toHaveText(/2곡/);
  // 바깥 누름 = 닫힘(값 그대로)
  await page.locator('#folderSelect').click();
  await page.mouse.click(5, 5);
  await expect(list).toHaveCount(0);
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', CAT_JAZZ);

  // ⑨ 저장 시각은 표시하지 않는다. 제목 수정은 제목 자체를 누른다(PX-1)
  await expect(page.locator('#titleEditBtn')).toHaveCount(0);
  await expect(page.locator('#songTitleBtn')).toHaveAttribute('title', / — 제목 수정$/);
  await expect(page.locator('#syncState')).not.toContainText('저장됨');
  await expect(page.locator('#syncState')).not.toContainText('계정 연결됨');
});

// SB-1 D2-A: 현재 곡 1개 = 옅은 면 + 1px 실선(편집 중에도 그대로), 나머지 = 편집 중에만 1px 점선
async function expectSongCards(cards, tk, { editing }) {
  const got = await cards.evaluateAll((els) => els.map((el) => {
    const s = getComputedStyle(el);
    return {
      current: el.getAttribute('aria-current') === 'true',
      border: [s.borderWidth, s.borderStyle, s.borderColor].join(' '), bg: s.backgroundColor, shadow: s.boxShadow,
    };
  }));
  expect(got.filter((c) => c.current)).toEqual([
    { current: true, border: `1px solid ${tk.selectLine}`, bg: tk.selectBg, shadow: 'none' },
  ]);
  const others = got.filter((c) => !c.current);
  expect(others.length).toBeGreaterThan(0);
  for (const c of others) {
    expect(c.border).toBe(editing ? `1px dashed ${tk.selectLine}` : `1px solid ${tk.seamHairline}`);
    expect(c.bg).not.toBe(tk.selectBg);
  }
}

test('SB1-P1 곡 목록 서랍 편집 중: 제목 옆 수정 중·곡 카드 점선, 완료하면 원복', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  await page.locator('#libBtn').click();
  const lib = page.locator('#lib');
  await expect(lib).toBeVisible();
  const tk = await ds23Tokens(page);
  const title = lib.locator('.pp-lib-head b');
  const folder = lib.locator('[data-folder]').filter({ has: page.locator('[aria-current="true"]') }).first();
  const cards = folder.locator('li button:not([data-drag-id]):not([data-card-del])');
  await expect(title).toHaveText('연습 곡');
  await expectSongCards(cards, tk, { editing: false });
  await page.locator('#libEditBtn').click();
  await expect(title).toHaveText('연습 곡 · 수정 중');
  await expectSongCards(cards, tk, { editing: true });
  await page.locator('#libEditBtn').click();
  await expect(title).toHaveText('연습 곡');
  await expectSongCards(cards, tk, { editing: false });
});

test('SL1-02: ⑨제목 수정·⑧목록 EDIT 곡 수정 창·③분류 EDIT 추가/이름 변경/삭제', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const mock = ux3Mock();
  const calls = [];
  let cats = UX3_CATEGORIES.map((c) => ({ ...c }));
  mock.routes = [
    [
      (url) => url.pathname === '/api/v1/categories' || url.pathname.startsWith('/api/v1/categories/'),
      (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        const method = req.method();
        if (method === 'GET' && path === '/api/v1/categories') return UX3_JSON(route, { categories: cats });
        const body = method === 'GET' || method === 'DELETE' ? null : req.postDataJSON();
        calls.push({ method, path, body });
        if (method === 'POST') {
          if (cats.some((c) => c.name === body.name)) return UX3_JSON(route, { code: 'CONFLICT', message: '같은 이름의 분류가 이미 있습니다.' }, 409);
          const created = { id: '00000000-0000-4000-8000-000000000304', name: body.name, sortOrder: 3, onHome: false, songCount: 0 };
          cats = [...cats, created];
          return UX3_JSON(route, { category: created }, 201);
        }
        const id = path.split('/').pop();
        if (method === 'PATCH') {
          cats = cats.map((c) => (c.id === id ? { ...c, ...body } : c));
          return UX3_JSON(route, { category: cats.find((c) => c.id === id) });
        }
        if (method === 'DELETE') {
          cats = cats.filter((c) => c.id !== id);
          return UX3_JSON(route, { ok: true });
        }
        return route.fallback();
      },
    ],
    [
      (url) => /^\/api\/v1\/songs\/[^/]+$/.test(url.pathname),
      (route) => {
        const req = route.request();
        if (req.method() !== 'PATCH') return route.fallback();
        const id = new URL(req.url()).pathname.split('/').pop();
        const body = req.postDataJSON();
        calls.push({ method: 'PATCH', path: `/songs/${id}`, body });
        const base = UX3_SONGS.find((x) => x.id === id) || UX3_SONGS[0];
        return UX3_JSON(route, { song: { ...base, ...body } });
      },
    ],
  ];
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  page.on('dialog', (d) => d.accept());

  // ⑨ 제목을 눌러 그 자리에서 수정: 빈 값·Esc는 원래 제목(요청 없음), Enter는 PATCH title 1번
  const titleBtn = page.locator('#songTitleBtn');
  const titleInput = page.locator('#songTitleInput');
  const origTitle = await titleBtn.textContent();
  await page.locator('#playerMoreBtn').click();
  await page.getByRole('menuitem', { name: '제목 수정' }).click();
  await expect(titleInput).toBeFocused();
  await titleInput.fill('   ');
  await titleInput.press('Enter');
  await expect(titleBtn).toHaveText(origTitle);
  await titleBtn.click();
  await titleInput.fill('버릴 제목');
  await titleInput.press('Escape');
  await expect(titleBtn).toHaveText(origTitle);
  await expect(titleBtn).toBeFocused();
  await titleBtn.click();
  await titleInput.fill('새 제목');
  await titleInput.press('Enter');
  await expect(titleInput).toHaveCount(0);
  await expect(titleBtn).toBeFocused();
  await expect(page.locator('#songTitle')).toHaveText('새 제목');
  expect(calls.filter((c) => c.path.startsWith('/songs/'))).toEqual([
    { method: 'PATCH', path: `/songs/${UX3_SONGS[0].id}`, body: { title: '새 제목' } },
  ]);
  await expect(page.locator('#folderList li button').first()).toContainText('새 제목');

  // ⑧ 목록 EDIT: 수정 중 표시(라벨·곡 카드 점선, SB-1 D2-A), 카드 누르면 곡 전환 대신 수정 창
  const panel = page.locator('#ppFolderPanel');
  const tk = await ds23Tokens(page);
  const songCards = page.locator('#folderList li button:not([data-drag-id]):not([data-card-del])');
  await expectSongCards(songCards, tk, { editing: false });
  await page.locator('#folderEditBtn').click();
  await expect(panel).toHaveAttribute('data-editing', 'true');
  await expect(page.locator('#folderSelectLabel')).toContainText('수정 중');
  await expect(page.locator('#folderEditBtn')).toHaveText('완료');
  await expect(panel).toHaveCSS('border-color', tk.seamHairline);
  await expect(panel).toHaveCSS('border-width', '1px');
  await expectSongCards(songCards, tk, { editing: true });
  await page.locator('#folderList li button', { hasText: 'Song 2' }).click();
  const dlg = page.locator('#songEditDialog');
  await expect(dlg).toBeVisible();
  await expect(page.locator('#songEditTitleInput')).toHaveValue('Song 2');
  await expect(page.locator('#songTitle')).toHaveText('새 제목'); // 곡 전환 없음
  await dlg.locator(`[data-category="${CAT_POP}"] input`).check();
  await page.locator('#songEditSave').click();
  await expect(dlg).toHaveCount(0);
  expect(calls.at(-1)).toEqual({ method: 'PATCH', path: `/songs/${UX3_SONGS[1].id}`, body: { categoryIds: [CAT_JAZZ, CAT_POP] } });
  await pickOption(page, 'folderSelect', CAT_POP);
  // SL-2 ⑥ + UXP D3: 수정 중에는 드래그 핸들(data-drag-id)과 삭제 ✕(data-card-del)가 붙으므로 카드 버튼만 센다
  await expect(page.locator('#folderList li button:not([data-drag-id]):not([data-card-del])')).toHaveText([/새 제목/, /Song 2/]);
  await page.locator('#folderEditBtn').click();
  await expect(panel).not.toHaveAttribute('data-editing', /.*/);
  await expect(page.locator('#folderSelectLabel')).not.toContainText('수정 중');
  await expectSongCards(songCards, tk, { editing: false });

  // ③ 분류 EDIT: 체크박스 대신 이름 버튼 + 새 분류 입력 줄
  await page.locator('#playerMoreBtn').click();
  await page.locator('#songCatBtn').click();
  const pop = page.locator('#songCatPop');
  await pop.locator('#songCatEdit').click();
  await expect(pop.locator('input[type="checkbox"]')).toHaveCount(0);
  const addInput = pop.locator('#songCatAdd input');
  await addInput.fill('Jazz');
  await pop.locator('#songCatAdd button').click();
  await expect(pop).toContainText('같은 이름의 분류가 이미 있습니다');
  await addInput.fill('Rock');
  await pop.locator('#songCatAdd button').click();
  await expect(pop.locator('li', { hasText: 'Rock' })).toHaveCount(1);
  await expect(addInput).toHaveValue('');
  expect(calls.at(-1)).toEqual({ method: 'POST', path: '/api/v1/categories', body: { name: 'Rock' } });

  // 이름 변경: 작은 창, 창 안 누름은 분류 창을 닫지 않는다
  await pop.locator(`[data-category="${CAT_POP}"] button`).click();
  const one = page.locator('#catEditDialog');
  await expect(one).toBeVisible();
  await page.locator('#catEditInput').fill('Pop 2');
  await page.locator('#catEditSave').click();
  await expect(one).toHaveCount(0);
  await expect(pop).toBeVisible();
  expect(calls.at(-1)).toEqual({ method: 'PATCH', path: `/api/v1/categories/${CAT_POP}`, body: { name: 'Pop 2' } });
  await expect(page.locator('#folderSelect')).toHaveText(/Pop 2\s*·\s*2곡/);

  // 삭제: 확인 모달 뒤 DELETE, 곡은 남고 이 분류에서만 빠진다 → 지운 폴더를 보던 목록은 전체 곡
  await pop.locator(`[data-category="${CAT_POP}"] button`).click();
  await page.locator('#catEditDelete').click();
  await expect(page.locator('#confirmDialog')).toBeVisible();
  await page.locator('#confirmDialogOk').click();
  await expect(one).toHaveCount(0);
  expect(calls.at(-1)).toEqual({ method: 'DELETE', path: `/api/v1/categories/${CAT_POP}`, body: null });
  await expect(pop.locator(`[data-category="${CAT_POP}"]`)).toHaveCount(0);
  await expect(page.locator('#folderSelect')).toHaveAttribute('data-value', '__all');
  await expect(page.locator('#folderList li button')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.locator('#playerMoreBtn').click();
  await expect(page.locator('#songCatBtn')).toHaveText('분류·1');
});

// ============================================================
// SL-2 ⑥ 곡 순서(수정 중 핸들 드래그·키보드)·패널 높이, ⑩ 세션 삭제 ✕ (명세 SL-2 §7·§8·§11.2)
// ============================================================
const songRowIds = (page) =>
  page.locator('#folderList li[data-song-id]').evaluateAll((els) => els.map((el) => el.dataset.songId));
const handleOf = (page, id) => page.locator(`#folderList [data-drag-id="${id}"]`);
const [S1, S2, S3] = UX3_SONGS.map((s) => s.id);

// PUT /songs/order: 요청 본문을 모으고, onOrder가 응답을 정한다(기본 = 서버처럼 전체 목록에 자리 유지 반영)
function sl2Mock({ onOrder, songs = UX3_SONGS } = {}) {
  const mock = ux3Mock({ songs });
  const orders = [];
  mock.routes.push([
    (url) => url.pathname === '/api/v1/songs/order',
    async (route) => {
      const req = route.request();
      if (req.method() !== 'PUT') return route.fallback();
      const ids = req.postDataJSON().ids;
      orders.push(ids);
      if (onOrder) return onOrder(route, ids);
      const moving = new Set(ids);
      let k = 0;
      const next = songs.map((s) => {
        if (!moving.has(s.id)) return s;
        const id = ids[k++];
        return songs.find((x) => x.id === id);
      });
      return UX3_JSON(route, { songs: next });
    },
  ]);
  return { mock, orders };
}

test('SL2-01: 핸들은 수정 중·곡 2개 이상인 목록에만 있다(서랍은 서랍 EDIT 중에만)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, sl2Mock().mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await expect(page.locator('#folderList li[data-song-id]')).toHaveCount(3);
  await expect(page.locator('#folderList [data-drag-id]')).toHaveCount(0);

  await page.locator('#folderEditBtn').click();
  await expect(page.locator('#folderList [data-drag-id]')).toHaveCount(3);
  await expect(handleOf(page, S1)).toHaveAttribute('aria-label', '순서 이동: Song 1');
  const hb = await handleOf(page, S1).boundingBox();
  expect(hb.width).toBeGreaterThanOrEqual(44);
  expect(hb.height).toBeGreaterThanOrEqual(44);

  // 곡 1개 폴더(Pop)에서는 핸들 없음
  await pickOption(page, 'folderSelect', CAT_POP);
  await expect(page.locator('#folderList li[data-song-id]')).toHaveCount(1);
  await expect(page.locator('#folderList [data-drag-id]')).toHaveCount(0);

  // 폴더 카드만 수정 중이면 서랍 목록에는 핸들 없음
  await pickOption(page, 'folderSelect', '__all');
  await page.locator('#libBtn').click();
  await expect(page.locator('#lib li button').first()).toBeVisible();
  await expect(page.locator('#lib [data-drag-id]')).toHaveCount(0);
});

test('SL2-02: 키보드 ↓ 한 칸 이동 → PUT 본문 = 새 순서, 응답 반영·같은 핸들 포커스 유지', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { mock, orders } = sl2Mock();
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#folderEditBtn').click();
  await handleOf(page, S1).focus();
  const reqP = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/v1/songs/order' && r.method() === 'PUT');
  const resP = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/songs/order');
  await page.keyboard.press('ArrowDown');
  expect((await reqP).postDataJSON()).toEqual({ ids: [S2, S1, S3] });
  await resP;
  expect(await songRowIds(page)).toEqual([S2, S1, S3]);
  await expect(handleOf(page, S1)).toBeFocused();
  // 맨 위에서 ↑는 무시(요청 없음)
  await handleOf(page, S2).focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => orders.length).toBe(2);
  expect(orders[1]).toEqual([S1, S2, S3]);
});

test('SL2-03: 포인터로 끌어 맨 위로 옮기면 저장', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { mock } = sl2Mock();
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#folderEditBtn').click();
  // 목록 안에서 보이는 두 번째 곡 핸들을 첫 곡 위쪽으로 끈다
  const from = await handleOf(page, S2).boundingBox();
  const top = await page.locator(`#folderList li[data-song-id="${S1}"]`).boundingBox();
  const fx = from.x + from.width / 2;
  const fy = from.y + from.height / 2;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.dataset?.dragId, [fx, fy])).toBe(S2);
  const reqP = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/v1/songs/order' && r.method() === 'PUT');
  await page.mouse.move(fx, fy);
  await page.mouse.down();
  await expect(page.locator(`#folderList li[data-song-id="${S2}"]`)).toHaveAttribute('data-dragging', 'true');
  await page.mouse.move(fx, top.y + 4, { steps: 8 });
  // 끄는 중: 화면 순서가 바뀐다(아직 저장 요청 없음)
  await expect.poll(() => songRowIds(page)).toEqual([S2, S1, S3]);
  await page.mouse.up();
  expect((await reqP).postDataJSON()).toEqual({ ids: [S2, S1, S3] });
  await expect(page.locator('#folderList li[data-dragging]')).toHaveCount(0);
  await expect.poll(() => songRowIds(page)).toEqual([S2, S1, S3]);
});

test('PX1-O1 서랍 EDIT에서 옮긴 순서가 PLAYER 폴더 목록에도 보인다(키보드·포인터), 실패하면 서랍에 알리고 되돌린다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { mock, orders } = sl2Mock();
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await expect.poll(() => songRowIds(page)).toEqual([S1, S2, S3]);
  await page.locator('#libBtn').click();
  await page.locator('#libEditBtn').click();
  const jazz = page.locator(`#lib [data-folder="${CAT_JAZZ}"]`);
  const ids = () => jazz.locator('li[data-song-id]').evaluateAll((els) => els.map((el) => el.dataset.songId));
  const disclosure = jazz.locator(':scope > div > button[aria-expanded]');
  if ((await disclosure.getAttribute('aria-expanded')) !== 'true') await disclosure.click();
  const before = await ids();
  expect(before).toHaveLength(2);
  const swapped = [before[1], before[0]];
  // 곡이 1개인 폴더에는 핸들이 없다
  await expect(page.locator(`#lib [data-folder="${CAT_POP}"] [data-drag-scope^="drawer:"]`)).toHaveCount(0);

  const handle = (id) => jazz.locator(`[data-drag-id="${id}"]`);
  await handle(before[0]).focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(ids).toEqual(swapped);
  await expect(handle(before[0])).toBeFocused();
  await expect(handle(before[0])).not.toHaveAttribute('aria-disabled');
  expect(orders).toEqual([swapped]);
  const inFolder = async () => (await songRowIds(page)).filter((id) => before.includes(id));
  expect(await inFolder()).toEqual(swapped);

  // 포인터: 아래 곡을 맨 위로 끌어 원래 순서로
  const from = await handle(before[0]).boundingBox();
  const top = await jazz.locator('li[data-song-id]').first().boundingBox();
  await page.mouse.move(from.x + 22, from.y + 22);
  await page.mouse.down();
  await page.mouse.move(from.x + 22, top.y + 4, { steps: 8 });
  await expect.poll(ids).toEqual(before);
  expect(orders).toHaveLength(1);
  await page.mouse.up();
  await expect.poll(() => orders.length).toBe(2);
  expect(orders[1]).toEqual(before);
  await expect.poll(inFolder).toEqual(before);
  await expect(handle(before[0])).not.toHaveAttribute('aria-disabled');

  await page.route((url) => url.pathname === '/api/v1/songs/order', (route) =>
    UX3_JSON(route, { ok: false, status: 500, code: 'INTERNAL', message: '순서 저장 실패(테스트)' }, 500));
  await handle(before[0]).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#drawerOrderErr')).toHaveText('순서 저장 실패(테스트)');
  await expect.poll(ids).toEqual(before);

  // 이름순이면 저장할 순서가 없으므로 핸들이 사라진다
  await pickOption(page, 'drawerSortSelect', 'title');
  await expect(page.locator('#lib [data-drag-scope^="drawer:"]')).toHaveCount(0);
  await expect(page.locator('#lib [data-drag-scope="drawer-folders"]')).toHaveCount(UX3_CATEGORIES.length);
});

for (const wide of [true, false]) {
  test(`PX1-C1 ${wide ? '크게' : '기본'} 보기: 완료 오른쪽 끝 = 상자 오른쪽 끝${wide ? ', 카드 두 줄(칩·정보 한 줄), 곡 3개가 온전히 보임' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    if (wide) await page.addInitScript(() => localStorage.setItem('ulp:playerWide', '1'));
    await mockApp(page, sl2Mock().mock);
    await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
    await page.locator('#folderEditBtn').click();
    await expect(page.locator('#folderList [data-drag-id]')).toHaveCount(3);
    const m = await page.evaluate(() => {
      const r = (el) => el.getBoundingClientRect();
      const list = r(document.getElementById('folderList'));
      const cards = [...document.querySelectorAll('#folderList li')];
      const badge = r(document.querySelector('#folderList [data-cat-badge]'));
      const meta = r(document.querySelector('#folderList [data-cat-badge]').closest('button').querySelector('.m'));
      return {
        done: r(document.getElementById('folderEditBtn')).right,
        sort: r(document.getElementById('folderSortSelect')).right,
        card: r(cards[0]).right,
        heights: cards.map((c) => Math.round(r(c).height)),
        lastBottom: r(cards[2]).bottom - list.bottom,
        center: Math.abs((badge.top + badge.bottom) / 2 - (meta.top + meta.bottom) / 2),
        order: meta.left - badge.right,
      };
    });
    expect(Math.abs(m.done - m.sort), JSON.stringify(m)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.done - m.card)).toBeLessThanOrEqual(1);
    if (!wide) return; // 좁은 카드에서는 칩이 많거나 구간이 있으면 정보가 다음 줄로 내려간다
    expect(m.heights).toEqual([56, 56, 56]);
    expect(m.center).toBeLessThanOrEqual(1);
    expect(m.order).toBeGreaterThan(0);
    expect(m.lastBottom).toBeLessThanOrEqual(0);
  });
}

test('PX1-T1 제목 저장 실패: 입력을 유지하고 알린다, 바깥을 누르면 저장한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  let fail = true;
  const bodies = [];
  const { mock } = sl2Mock();
  mock.routes.push([(url) => /^\/api\/v1\/songs\/[^/]+$/.test(url.pathname), (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const body = route.request().postDataJSON();
    bodies.push(body);
    if (fail) return UX3_JSON(route, { ok: false, status: 500, code: 'INTERNAL', message: '제목 저장 실패(테스트)' }, 500);
    return UX3_JSON(route, { song: { ...UX3_SONGS[0], ...body } });
  }]);
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#songTitleBtn').click();
  const input = page.locator('#songTitleInput');
  await input.fill('고친 제목');
  await input.press('Enter');
  await expect(page.locator('#syncState')).toHaveText('제목 저장 실패(테스트)');
  await expect(input).toHaveValue('고친 제목');
  fail = false;
  await page.locator('#loopCell').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#songTitleBtn')).toHaveText('고친 제목');
  await expect(page.locator('#syncState')).toHaveText('');
  expect(bodies).toEqual([{ title: '고친 제목' }, { title: '고친 제목' }]);
});

test('SL2-03b: 4px 미만으로 움직이고 놓으면 저장하지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { mock, orders } = sl2Mock();
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#folderEditBtn').click();
  const from = await handleOf(page, S2).boundingBox();
  await page.mouse.move(from.x + 22, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 22, from.y + 23);
  await page.mouse.up();
  await expect(page.locator('#folderList li[data-dragging]')).toHaveCount(0);
  // 다음 키보드 저장이 첫 요청이어야 한다(앞의 놓기는 요청을 만들지 않음)
  await handleOf(page, S1).focus();
  // waitForRequest는 요청 발사 시점에 풀려 목 핸들러가 orders에 쌓기 전일 수 있다 → 결정적으로 poll
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => orders).toEqual([[S2, S1, S3]]);
});

test('SL2-04: 저장 실패 500 → 원래 순서로 되돌리고 #folderOrderErr 표시', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { mock } = sl2Mock({
    onOrder: (route) => UX3_JSON(route, { ok: false, status: 500, code: 'INTERNAL', message: '순서 저장 실패(테스트)' }, 500),
  });
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#folderEditBtn').click();
  await handleOf(page, S2).focus();
  const resP = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/songs/order');
  await page.keyboard.press('ArrowUp');
  await resP;
  await expect(page.locator('#folderOrderErr')).toHaveText('순서 저장 실패(테스트)');
  await expect.poll(() => songRowIds(page)).toEqual([S1, S2, S3]);
  // 폴더를 바꾸면 오류 문구는 지운다
  await pickOption(page, 'folderSelect', CAT_JAZZ);
  await expect(page.locator('#folderOrderErr')).toHaveCount(0);
});

test('SL2-05: 저장 응답을 붙잡은 채 다른 계정으로 바뀌면 늦은 응답이 화면을 덮지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const userBId = '00000000-0000-4000-8000-000000000002';
  const songB = { ...UX3_SONGS[2], id: '00000000-0000-4000-8000-0000000002b1', title: 'User B Song', categoryIds: [] };
  let release;
  const held = new Promise((r) => { release = r; });
  let currentUid = DEFAULT_ME.id;
  const { mock } = sl2Mock({
    onOrder: async (route) => {
      await held;
      return UX3_JSON(route, { songs: [UX3_SONGS[1], UX3_SONGS[0], UX3_SONGS[2]] });
    },
  });
  mock.routes.push(
    [(url) => url.pathname.startsWith('/api/v1/me'), (route) => UX3_JSON(route, { ...DEFAULT_ME, id: currentUid })],
    [
      (url) => url.pathname === '/api/v1/songs',
      (route) => UX3_JSON(route, { songs: currentUid === userBId ? [songB] : UX3_SONGS }),
    ],
  );
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#folderEditBtn').click();
  await handleOf(page, S1).focus();
  const reqP = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/v1/songs/order');
  await page.keyboard.press('ArrowDown');
  await reqP;
  expect(await songRowIds(page)).toEqual([S2, S1, S3]); // 낙관적 반영

  currentUid = userBId;
  await page.evaluate((bId) => {
    window.__supabaseAuthListener('SIGNED_IN', {
      access_token: 'fake-jwt-token-b',
      user: { id: bId, email: 'b@example.com', user_metadata: {} },
    });
  }, userBId);
  const panel = page.locator('#ppFolderPanel');
  await expect(panel).toContainText('User B Song');
  const resP = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/songs/order');
  release();
  await resP;
  await expect(panel).toContainText('User B Song');
  await expect(panel).not.toContainText('Song 1');
  await expect(page.locator('#folderOrderErr')).toHaveCount(0);
});

for (const width of [1150, 1280]) {
  test(`SL2-06: ${width} 곡 목록은 기록 아래, 목록은 안에서 스크롤`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const many = FIXTURES.longSongs(30).map((s, i) => ({ ...s, title: `Song ${i + 1}`, categoryIds: [] }));
    for (const songs of [UX3_SONGS, many]) {
      await mockApp(page, ux3Mock({ songs }));
      // 현재 곡이 목록에 있는 보통 상태(없으면 "이 폴더에 없음" 안내 줄만큼 오른쪽이 길어진다)
      await page.goto(`/practice.html?v=${songs[0].videoId}`, { waitUntil: 'load' });
      await expect(page.locator('#folderList li[data-song-id]')).toHaveCount(songs.length);
      const r = await page.evaluate(() => {
        const record = document.getElementById('songRecord');
        const list = document.getElementById('folderList');
        return {
          panel: document.getElementById('ppFolderPanel').getBoundingClientRect().top,
          record: record.getBoundingClientRect().bottom,
          listH: list.clientHeight,
          scroll: list.scrollHeight > list.clientHeight,
        };
      });
      expect(r.panel).toBeGreaterThanOrEqual(r.record);
      expect(r.listH).toBeGreaterThanOrEqual(160);
      if (songs === many) expect(r.scroll).toBe(true);
    }
  });
}

for (const width of [390, 768]) {
  test(`SL2-06: ${width} 곡 목록 최대 높이 360px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const many = FIXTURES.longSongs(30).map((s, i) => ({ ...s, title: `Song ${i + 1}`, categoryIds: [] }));
    await mockApp(page, ux3Mock({ songs: many }));
    await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
    await expect(page.locator('#folderList li[data-song-id]')).toHaveCount(30);
    const box = await page.locator('#folderList').boundingBox();
    expect(box.height).toBeLessThanOrEqual(361);
    expect(box.height).toBeGreaterThan(300);
  });
}

// ⑩ 세션 삭제: 테이크를 펼쳐 ⋯ → 세션 시트의 맨 아래
const SL2_SESSION = SR_SONG_DETAIL.sessions[0].id; // 2026-11-06, 18분, 녹음 …901
const SL2_TAKE = SR_SONG_DETAIL.takes[0].id;
async function openSl2Sheet(page) {
  const row = page.locator(`#songRecord .take-row[data-take-id="${SL2_TAKE}"]`);
  await row.locator('.take-head').click();
  await row.locator('.btnMore').click();
  await expect(page.locator('#sessionSheet')).toBeVisible();
  return row;
}

function sl2SessionMock({ onDelete } = {}) {
  const mock = ux3Mock();
  const calls = { del: [], detail: 0, list: 0 };
  let deleted = false;
  mock.routes.push(
    [
      (url) => url.pathname.startsWith('/api/v1/sessions/'),
      async (route) => {
        const req = route.request();
        if (req.method() !== 'DELETE') return route.fallback();
        calls.del.push(new URL(req.url()).pathname);
        if (onDelete) return onDelete(route);
        deleted = true;
        return UX3_JSON(route, { ok: true });
      },
    ],
    [
      (url) => /^\/api\/v1\/songs\/[0-9a-f-]+$/.test(url.pathname),
      (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        calls.detail++;
        const sessions = SR_SONG_DETAIL.sessions.filter((s) => !(deleted && s.id === SL2_SESSION));
        const takes = SR_SONG_DETAIL.takes.filter((tk) => !(deleted && tk.sessionId === SL2_SESSION));
        return UX3_JSON(route, { ...SR_SONG_DETAIL, sessions, takes });
      },
    ],
    [
      (url) => url.pathname === '/api/v1/songs',
      (route) => {
        calls.list++;
        return UX3_JSON(route, { songs: UX3_SONGS });
      },
    ],
  );
  return { mock, calls };
}

test('SL2-07: 세션 시트 삭제 → 확인 취소면 요청 없음, 확인하면 DELETE 후 그 녹음 줄이 빠지고 요약·곡 목록을 다시 읽는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { mock, calls } = sl2SessionMock();
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  const card = await openSl2Sheet(page);
  const more = await card.locator('.btnMore').boundingBox();
  expect(more.width).toBeGreaterThanOrEqual(44);
  expect(more.height).toBeGreaterThanOrEqual(44);
  const x = page.locator('#sessionSheet [data-session-action="delete-session"]');
  await expect(x).toHaveText('이 연습 세션 삭제');
  expect((await x.boundingBox()).height).toBeGreaterThanOrEqual(44);

  let message = '';
  page.once('dialog', (d) => { message = d.message(); return d.dismiss(); });
  await x.click();
  expect(message).toContain('2026-11-06');
  expect(message).toContain('되돌릴 수 없습니다');
  expect(calls.del).toEqual([]);

  const detailBefore = calls.detail;
  const listBefore = calls.list;
  page.once('dialog', (d) => d.accept());
  const reqP = page.waitForRequest((r) => r.method() === 'DELETE' && r.url().endsWith(`/api/v1/sessions/${SL2_SESSION}`));
  await x.click();
  await reqP;
  await expect(card).toHaveCount(0);
  await expect.poll(() => calls.detail).toBeGreaterThan(detailBefore);
  await expect.poll(() => calls.list).toBeGreaterThan(listBefore);
  expect(calls.del).toEqual([`/api/v1/sessions/${SL2_SESSION}`]);
  // 남은 녹음 1줄 + 녹음 없는 세션 4줄이 처음 5줄로 보인다
  await expect(page.locator('#srTimeline .take-row, #srTimeline .session-row')).toHaveCount(5);
});

test('SL2-08: 세션 삭제 실패 500 → 카드 유지·오류 문구', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { mock } = sl2SessionMock({
    onDelete: (route) => UX3_JSON(route, { ok: false, status: 500, code: 'INTERNAL', message: '삭제 실패(테스트)' }, 500),
  });
  await mockApp(page, mock);
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  const card = await openSl2Sheet(page);
  const sheet = page.locator('#sessionSheet');
  page.once('dialog', (d) => d.accept());
  const resP = page.waitForResponse((r) => r.request().method() === 'DELETE');
  await sheet.locator('[data-session-action="delete-session"]').click();
  await resP;
  await expect(sheet).toContainText('삭제 실패(테스트)');
  await expect(card).toHaveCount(1);
  await expect(sheet.locator('[data-session-action="delete-session"]')).toBeEnabled();
});

test('UXP-E1: --:-- +/- 시간 지정, 정렬 전환, EDIT 카드 ✕ 모달 삭제, 서랍 EDIT 인라인 제목 수정 및 이름 일괄 정리', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const songs = [
    { ...UX3_SONGS[0], a: null, b: null, title: 'Bocchi The Rock! - Flashbacker (guitar cover with tabs & chords)', createdAt: '2026-11-20T01:00:00Z' },
    { ...UX3_SONGS[1], title: '【TAB譜】勇者 YOASOBI ギター 弾いてみた', createdAt: '2026-11-22T01:00:00Z' },
    { ...UX3_SONGS[2], title: 'Bocchi The Rock! - Constellation (slow tempo guitar cover with tab)', createdAt: '2026-11-21T01:00:00Z' },
  ];
  let liveSongs = songs.slice();
  const patchCalls = [];
  const delCalls = [];
  let bulkItems = null;
  const mock = ux3Mock({ songs: liveSongs });
  mock.routes = [
    [
      (url) => url.pathname === '/api/v1/songs/titles',
      async (route) => {
        if (route.request().method() !== 'PATCH') return route.fallback();
        bulkItems = route.request().postDataJSON().items;
        const map = new Map(bulkItems.map((x) => [x.id, x.title]));
        liveSongs = liveSongs.map((s) => (map.has(s.id) ? { ...s, title: map.get(s.id) } : s));
        return UX3_JSON(route, { songs: liveSongs });
      },
    ],
    [
      (url) => /^\/api\/v1\/songs\/[^/]+$/.test(url.pathname) && !url.pathname.endsWith('/titles'),
      async (route) => {
        const m = route.request().method();
        const id = route.request().url().split('/').pop();
        if (m === 'PATCH') {
          const body = route.request().postDataJSON();
          patchCalls.push({ id, body });
          liveSongs = liveSongs.map((s) => (s.id === id ? { ...s, ...body } : s));
          return UX3_JSON(route, { song: liveSongs.find((s) => s.id === id) });
        }
        if (m === 'DELETE') {
          delCalls.push(id);
          liveSongs = liveSongs.filter((s) => s.id !== id);
          return UX3_JSON(route, { ok: true });
        }
        return route.fallback();
      },
    ],
    ...mock.routes,
  ];
  await mockApp(page, mock);
  await page.route(/https:\/\/(www\.)?youtube\.com\/.*/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.YT={PlayerState:{PLAYING:1,PAUSED:2},Player:function(el,opts){
        const api={getCurrentTime:()=>20,getDuration:()=>100,getAvailablePlaybackRates:()=>[1],setPlaybackRate(){},seekTo(){},
        playVideo(){},pauseVideo(){},destroy(){}};
        queueMicrotask(()=>opts.events.onReady());return api;}};window.onYouTubeIframeAPIReady?.();`,
    })
  );
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#seekRow').waitFor();

  await page.locator('#loopCell').click();
  // D1: --:-- 상태에서 - 버튼 클릭해도 현재 재생 시간(0:20.0)으로 시작 시간이 지정된다
  await expect(page.locator('#aTime')).toHaveText('--:--');
  await page.locator('button[data-pt="a"][data-d="-0.2"]').click();
  await expect(page.locator('#aTime')).toHaveText('0:20.0');

  await page.keyboard.press('Escape');

  // D3: 정렬 전환(이름순 → 추가순)
  await pickOption(page, 'folderSortSelect', 'added_asc');
  await expect(page.locator('#folderList li[data-song-id]')).toHaveCount(3);
  const ascIds = await songRowIds(page);
  expect(ascIds).toEqual([songs[0].id, songs[2].id, songs[1].id]);

  // D4 + D5: 서랍 열고 EDIT → 이름 일괄 정리 모달 실행
  await page.locator('#libBtn').click();
  await expect(page.locator('#libEditBtn')).toBeVisible();
  await page.locator('#libEditBtn').click();
  await expect(page.locator('#libBulkTitleBtn')).toBeVisible();
  await page.locator('#libBulkTitleBtn').click();
  await expect(page.locator('#bulkTitleDialog')).toBeVisible();
  await page.locator('#bulkTitleApply').click();
  await expect(page.locator('#bulkTitleDialog')).toHaveCount(0);
  expect(bulkItems).not.toBeNull();
  expect(bulkItems.find((x) => x.id === songs[1].id)?.title).toBe('勇者 YOASOBI');

  // D4: 서랍 EDIT 중 카드 제목 클릭 → 인라인 수정 Enter 저장
  await page.locator('#songs button', { hasText: '勇者 YOASOBI' }).first().click();
  const inlineInp = page.locator('#songs input[type="text"]');
  await expect(inlineInp).toBeVisible();
  await inlineInp.fill('勇者');
  await inlineInp.press('Enter');
  await expect.poll(() => patchCalls.length).toBeGreaterThanOrEqual(1);
  expect(patchCalls.at(-1)).toEqual({ id: songs[1].id, body: { title: '勇者' } });

  // D4 + D6: 서랍 카드 우측 상단 ✕ 클릭 → 커스텀 확인 모달 후 삭제
  await page.locator('#songs [data-card-del]').first().click();
  await expect(page.locator('#confirmDialog')).toBeVisible();
  await page.locator('#confirmDialogOk').click();
  await expect.poll(() => delCalls.length).toBe(1);
});

// WP-1 크게 보기 (WP 명세 §2·§5)
async function wideRects(page) {
  return page.evaluate(() => {
    const b = (sel) => document.querySelector(sel).getBoundingClientRect();
    return {
      main: b('.pp-main'), video: b('#videoBox'), cells: b('#playerCells'), record: b('#songRecord'), seek: b('#seekRow'), transport: b('#playerTransport'),
      preset: b('#presetSelect'), folder: b('#ppFolderPanel'),
    };
  });
}

async function expectLayoutOk(page, width) {
  const { fails } = await checkLayout(page, { width });
  expect(fails).toEqual([]);
}

test('WP1-L1: 1280 크게 보기 — 영상 폭 = 본문 폭, 테이크·곡 목록은 영상 아래 좌우 2열 윗선 일치, G0~G8', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#songRecord').waitFor();
  const btn = page.locator('#playerWideBtn');
  await page.locator('#playerMoreBtn').click();
  await expect(btn).toHaveAttribute('aria-checked', 'false');
  await expect(btn).toHaveText('크게 보기');

  await btn.click();
  await expect(page.locator('.pp-main')).toHaveAttribute('data-wide', 'true');
  await expect(page.locator('#playerMoreBtn')).toBeFocused();
  const r = await wideRects(page);
  expect(Math.abs(r.video.width - r.main.width), JSON.stringify(r)).toBeLessThanOrEqual(1);
  expect(Math.abs(r.video.width / r.video.height - 16 / 9)).toBeLessThan(0.02);
  expect(Math.abs(r.record.top - r.folder.top)).toBeLessThanOrEqual(1);
  expect(r.record.top).toBeGreaterThanOrEqual(r.transport.bottom - 1);
  expect(r.record.right).toBeLessThanOrEqual(r.folder.left);
  expect(Math.abs(r.record.left - r.main.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(r.folder.right - r.main.right)).toBeLessThanOrEqual(1);
  await expectLayoutOk(page, 1280);
});

test('WP1-L2: 새로고침 뒤 크게 보기 유지(ulp:playerWide), 다시 누르면 기존 2열·practice-side 정렬 복귀', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#songRecord').waitFor();
  await page.locator('#playerMoreBtn').click();
  await page.locator('#playerWideBtn').click();
  expect(await page.evaluate(() => localStorage.getItem('ulp:playerWide'))).toBe('1');

  await page.reload({ waitUntil: 'load' });
  await page.locator('#songRecord').waitFor();
  await expect(page.locator('.pp-main')).toHaveAttribute('data-wide', 'true');
  await page.locator('#playerMoreBtn').click();
  await expect(page.locator('#playerWideBtn')).toHaveAttribute('aria-checked', 'true');

  await page.locator('#playerWideBtn').click();
  await expect(page.locator('.pp-main')).toHaveAttribute('data-wide', 'false');
  expect(await page.evaluate(() => localStorage.getItem('ulp:playerWide'))).toBeNull();
  const r = await wideRects(page);
  expect(Math.abs(r.video.top - r.cells.top)).toBeLessThanOrEqual(1);
  expect(r.cells.left).toBeGreaterThan(r.video.right);
  expect(Math.abs(r.cells.left - r.folder.left)).toBeLessThanOrEqual(1);
  await expectLayoutOk(page, 1280);
});

test('WP1-L3: 999에서 버튼 숨김·켜진 상태여도 1열, 999↔1000 전환 시 플레이어 노드 유지', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('wp1-seeded')) {
      localStorage.setItem('ulp:playerWide', '1');
      sessionStorage.setItem('wp1-seeded', '1');
    }
  });
  await page.setViewportSize({ width: 999, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await page.locator('#songRecord').waitFor();
  await page.locator('#playerMoreBtn').click();
  await expect(page.locator('#playerWideBtn')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pp-main')).toHaveAttribute('data-wide', 'false');
  const narrow = await page.evaluate(() => {
    const ids = ['videoBox', 'playerCells', 'seekRow', 'presetSelect', 'playerTransport', 'songRecord', 'ppFolderPanel'];
    const rs = ids.map((i) => document.getElementById(i).getBoundingClientRect());
    return { tops: rs.map((r) => r.top), ctl: rs[3], folder: rs[4] };
  });
  expect([...narrow.tops].sort((a, b) => a - b)).toEqual(narrow.tops);
  expect(Math.abs(narrow.ctl.left - narrow.folder.left)).toBeLessThanOrEqual(1);
  expect(narrow.folder.top).toBeGreaterThanOrEqual(narrow.ctl.bottom - 1);
  await expectLayoutOk(page, 999);

  await page.evaluate(() => { window.__playerEl = document.getElementById('player'); });
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.locator('#playerMoreBtn').click();
  await expect(page.locator('#playerWideBtn')).toBeVisible();
  await page.keyboard.press('Escape');
  const r = await wideRects(page);
  expect(Math.abs(r.record.top - r.folder.top)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 999, height: 900 });
  await page.setViewportSize({ width: 1000, height: 900 });
  expect(await page.evaluate(() => window.__playerEl === document.getElementById('player'))).toBe(true);
});

test('PLAYER 서랍 폭은 창에 맞춰 바뀌고 EDIT·닫기에는 상자가 없다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApp(page, ux3Mock());
  await page.goto(`/practice.html?v=${UX3_SONGS[0].videoId}`);
  await page.locator('#libBtn').click();
  const drawer = page.locator('#lib');
  await expect(drawer).toBeVisible();
  const narrow = await drawer.boundingBox();
  expect(narrow.width).toBeCloseTo(390, 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  const wide = await drawer.boundingBox();
  expect(wide.width).toBeGreaterThan(narrow.width);
  await expect(page.locator('#libEditBtn')).toHaveCSS('border-top-width', '0px');
  await expect(page.locator('#libClose')).toHaveCSS('border-top-width', '0px');
  await expect(page.locator('#libClose svg')).toHaveCount(1);
  await page.locator('#libClose').click();
  await expect(drawer).toBeHidden();
});

layoutSuite({
  name: 'practice',
  path: '/practice.html',
  states: [{ name: 'drawer-folders-edit', mock: ux3Mock() }],
  dark: 'drawer-folders-edit',
  ready: async (page) => {
    await page.locator('#libBtn').click();
    const folders = page.locator('#songs > li[data-folder]');
    await expect(folders).not.toHaveCount(0);
    const fold = folders.first().locator('button[aria-expanded]');
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#libEditBtn').click();
    await expect(page.locator('[data-drag-scope="drawer-folders"]')).toHaveCount(UX3_CATEGORIES.length);
    await page.locator('#libEditBtn').blur();
  },
});

// DC-2a PLAYER 머리와 뷰 전환
for (const width of [1280, 390, 360]) {
  test(`DC-2a 영상 없음 ${width}: 탭·곡 목록·메뉴와 안내 제목`, async ({ page }) => {
    await mockApp(page, STATES.guest);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/practice.html');
    await expect(page.locator('#playerHeader h1')).toHaveText('연습할 영상을 고르세요');
    const [tabs, lib, menu, title] = await Promise.all(['playerViewTabs', 'libBtn', 'playerMoreBtn', 'songTitle'].map(id => page.locator('#' + id).boundingBox()));
    await expect(page.locator('[data-shell-variant=player]')).toHaveCSS('padding-top', width <= 820 ? '8px' : '28px');
    expect(tabs.x + tabs.width).toBeLessThanOrEqual(lib.x);
    expect(lib.x + lib.width).toBeLessThanOrEqual(menu.x);
    expect(title.y).toBeGreaterThanOrEqual(menu.y + menu.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('UR2P-04 잘못된 URL Enter: 오류 표시', async ({ page }) => {
  await mockApp(page, STATES.guest);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/practice.html', { waitUntil: 'load' });
  await page.locator('#libBtn').click();
  await page.locator('#urlInput').fill('not a youtube link');
  await page.locator('#urlInput').press('Enter');
  await expect(page.locator('#lib #urlError')).toHaveText('유튜브 링크를 읽지 못했어요');
  await expect(page.locator('#urlError')).toBeInViewport();
  await expect(page.locator('#urlInput')).toHaveValue('not a youtube link');
  await page.locator('#urlInput').fill('https://youtu.be/jNQXAC9IVRw');
  await expect(page.locator('#urlError')).toHaveCount(0);
});

test('UR2P-05 SCORES 탭: 클릭·방향키 전환, view=score URL, 밑줄 3px', async ({ page }) => {
  await mockApp(page, STATES.userData);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/practice.html', { waitUntil: 'load' });
  const video = page.locator('#playerTab-video');
  await expect(video).toHaveAttribute('aria-selected', 'true');
  await expect(video).toHaveCSS('box-shadow', /0px -3px 0px 0px inset/);
  await video.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#playerTab-score')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/view=score/);
  await page.keyboard.press('ArrowLeft');
  await expect(video).toHaveAttribute('aria-selected', 'true');
});

// 한 줄 제목에서 재생 줄까지 들어오는 큰 창
// 1280×800·720은 본문 폭 1200px을 유지한다(Q2).
for (const [w, h] of [[1920, 1080], [1920, 1000], [2200, 1200]]) {
  test(`UR2P-06 ${w}×${h} 한 줄 제목 보관함 곡: 재생 줄 아랫선이 첫 화면(뷰포트 높이) 안에 든다`, async ({ page }) => {
    const song = { ...SONG_0, title: '밤편지' };
    await mockApp(page, { ...USER_DATA_SR, songs: [song], songDetail: { ...SR_SONG_DETAIL, song } });
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
    await page.locator('#seekRow').waitFor();
    const bottom = await page.evaluate(() => document.getElementById('playerTransport').getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(h);
  });
}

// 기본 mock의 playVideo는 상태를 보내지 않으므로 재생과 탐색을 관측할 수 있게 한다.
async function setupConsole(page, count = 2, song = SONG_0) {
  const presets = Array.from({ length: count }, (_, i) => ['인트로', '후렴'][i] ?? `다른 구간 ${i}`).map((name, i) => ({
    id: 'p' + i, name, songId: SONG_0.id, a: 10 + (i === 1 ? 30 : i * 2), b: 20 + (i === 1 ? 30 : i * 2), rate: 1, completed: false,
  }));
  await mockApp(page, { ...USER_DATA_SR, songs: [song], songDetail: { ...SR_SONG_DETAIL, song }, routes: [
    EMPTY_CATEGORIES_ROUTE,
    [url => url.pathname.endsWith('/presets'), route => route.fulfill({ json: { presets } })],
  ] });
  await page.route(/https:\/\/(www\.)?youtube\.com\/.*/, route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.YT = { PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 }, Player: function(el, opts) {
      window.position = 0;
      queueMicrotask(() => opts.events.onReady());
      return {
        getCurrentTime: () => window.position, getDuration: () => 100,
        getAvailablePlaybackRates: () => [1.25, 1, 0.75, 0.5, 0.25],
        getPlaybackRate: () => 1, // 마지막 응답이 늦게 오는 플레이어
        setPlaybackRate(r) { window.sentRate = r; },
        seekTo(t) { window.position = t; }, destroy() {},
        playVideo() { opts.events.onStateChange({ data: 1 }); },
        pauseVideo() { opts.events.onStateChange({ data: 2 }); }
      };
    }}; window.onYouTubeIframeAPIReady?.();`,
  }));
}

test('DC-2a 다음 프리셋 순환, 1초 경계와 이전 프리셋, 구간 밖 재생', async ({ page }) => {
  await setupConsole(page);
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  const next = page.locator('#nextPresetBtn');
  const start = page.locator('#startBtn');
  await expect(next).toBeEnabled();
  await page.clock.install();
  for (const id of ['p0', 'p1', 'p0']) {
    await next.click();
    await expect(page.locator('#presetSelect')).toHaveAttribute('data-value', id);
    expect(await page.evaluate(() => window.position)).toBe(id === 'p0' ? 10 : 40);
  }
  await start.click();
  await page.clock.fastForward(1100);
  await start.click();
  await expect(page.locator('#presetSelect')).toHaveAttribute('data-value', 'p0');
  await start.click();
  await expect(page.locator('#presetSelect')).toHaveAttribute('data-value', 'p1');
  await page.evaluate(() => { window.position = 60; });
  await page.locator('#playBtn').click();
  expect(await page.evaluate(() => window.position)).toBe(40);
  await next.click();
  await expect(page.locator('#playBtn')).toHaveAttribute('data-playing', 'true');
  await page.locator('#playerMoreBtn').click();
  await expect(page.locator('#loopBtn')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#loopBtn').click();
  await expect(page.locator('#playerMoreBtn')).toBeFocused();
  await page.locator('#playerMoreBtn').click();
  await expect(page.locator('#loopBtn')).toHaveAttribute('aria-checked', 'false');
});

test('DC-3b 프리셋 대기: 고르면 저장한 대기로 바뀌고 카운트다운은 취소, 새로 저장·덮어쓰기에 지금 대기를 보낸다', async ({ page }) => {
  await setupConsole(page);
  const presets = [['인트로', 3, 10], ['후렴', 0, 40]].map(([name, waitSec, a], i) => ({
    id: 'p' + i, name, songId: SONG_0.id, a, b: a + 10, rate: 1, completed: false, waitSec }));
  const puts = [];
  await page.route((url) => url.pathname.endsWith('/presets'), (route) => {
    if (route.request().method() !== 'PUT') return route.fulfill({ json: { presets } });
    const body = route.request().postDataJSON();
    puts.push(body);
    const old = presets.find((p) => p.name === body.name);
    return route.fulfill({ json: { ok: true, preset: { ...(old ?? { id: 'p9', songId: SONG_0.id, completed: false }), ...body } } });
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  const wait = page.locator('#btnWaitTimer');
  const next = page.locator('#nextPresetBtn');
  await expect(next).toBeEnabled();
  await page.clock.install();
  await next.click();
  await expect(wait).toHaveText('대기 3s');
  await page.locator('#playBtn').click();
  await page.locator('#startBtn').click();
  await expect(page.locator('#loopCount small')).toHaveText('대기 3s');
  await next.click(); // 카운트다운 중에 대기 없는 프리셋으로
  await expect(wait).toHaveText('대기 없음');
  await expect(page.locator('#loopCount small')).not.toContainText('대기');
  await expect(page.locator('#playBtn')).toHaveAttribute('data-playing', 'true');

  await wait.click();
  await page.locator('#presetSelect').click();
  await expect(page.locator('#presetSelect-list [data-value="p0"]')).toContainText('대기 3s');
  await expect(page.locator('#presetSelect-list [data-value="p1"]')).toContainText('대기 없음');
  await page.locator('#btnUpdatePreset').click();
  await page.locator('#confirmDialogOk').click();
  await expect(page.locator('#presetSelect-list [data-value="p1"]')).toContainText('대기 3s');
  await page.locator('#btnSavePreset').click();
  await page.locator('#presetDialogInput').fill('새 구간');
  await page.locator('#presetDialogSave').click();
  await expect(page.locator('#presetSelect-list [data-value="p9"]')).toContainText('대기 3s');
  expect(puts.map(({ name, waitSec, merge }) => ({ name, waitSec, merge }))).toEqual([
    { name: '후렴', waitSec: 3, merge: false }, { name: '새 구간', waitSec: 3, merge: true }]);
});

for (const count of [0, 1]) {
  test(`DC-2a 프리셋 ${count}개 다음 비활성, 구간 손잡이 방향키·끌기 1초 간격`, async ({ page }) => {
    await setupConsole(page, count);
    const loaded = page.waitForResponse(r => r.url().endsWith('/presets'));
    await page.goto('/practice.html?v=jNQXAC9IVRw&a=10&b=20');
    await loaded;
    await expect(page.locator('#nextPresetBtn')).toBeDisabled();
    await page.locator('#loopCell').click();
    await expect(page.locator('#loopSheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#loopCell')).toBeFocused();
    const a = page.locator('#barHandleA');
    const b = page.locator('#barHandleB');
    await a.press('ArrowRight');
    await b.press('ArrowLeft');
    await expect(a).toHaveAttribute('aria-valuenow', '11');
    await expect(b).toHaveAttribute('aria-valuenow', '19');
    await a.scrollIntoViewIfNeeded();
    const box = await a.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 250, box.y + 5, { steps: 4 });
    await page.mouse.up();
    await expect(a).toHaveAttribute('aria-valuenow', '18');
    await b.press('ArrowLeft');
    await expect(b).toHaveAttribute('aria-valuenow', '19');
  });
}

test('DC-2b 320px 녹음 시트, 재생 멈춤 시 테이크 업로드', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await setupConsole(page);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] });
    window.MediaRecorder = class {
      static isTypeSupported() { return true; }
      mimeType = 'audio/webm';
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        this.ondataavailable({ data: new Blob(['test']) });
        this.onstop();
      }
    };
  });
  await page.route('**/api/v1/takes', route => route.fulfill({ status: 201, json: { take: SR_SONG_DETAIL.takes[0] } }));
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  const play = page.locator('#playBtn');
  await play.click();
  await expect(play).toHaveAttribute('data-playing', 'true');
  await page.locator('#recBtn').click();
  await expect(page.locator('#recordingSheet')).toBeVisible();
  await expect(page.locator('#recordingSheet svg rect')).toHaveCount(40);
  await page.clock.install();
  await page.clock.fastForward(1600);
  const mark = await page.locator('#markLoop').boundingBox();
  const rec = await page.locator('#recBtn').boundingBox();
  expect(mark.x + mark.width).toBeLessThanOrEqual(rec.x);
  await expect(page.locator('#stopRecording')).toHaveCSS('width', '72px');
  const upload = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/api/v1/takes'));
  await play.focus();
  await play.press('Space');
  await upload;
  await expect(page.locator('#recBtn')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#recordingSheet')).toHaveCount(0);
});

test('DC-2a 멈춘 뒤 마이크 승인이 도착하면 트랙을 닫고 녹음을 시작하지 않는다', async ({ page }) => {
  await setupConsole(page);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(resolve => {
      window.allowMic = () => resolve({ getTracks: () => [{ stop() { window.trackClosed = true; } }] });
    });
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await page.locator('#playBtn').click();
  await expect(page.locator('#playBtn')).toHaveAttribute('data-playing', 'true');
  await page.locator('#recBtn').click();
  await page.waitForFunction(() => !!window.allowMic);
  await page.locator('#playBtn').click();
  await page.evaluate(() => window.allowMic());
  await expect.poll(() => page.evaluate(() => window.trackClosed)).toBe(true);
  await expect(page.locator('#recBtn')).toHaveAttribute('aria-pressed', 'false');
});

test('DC-2b 구간 시트에서 새로 찍고 짧은 B를 거절한 뒤 프리셋을 고른다', async ({ page }) => {
  await setupConsole(page);
  await page.goto('/practice.html?v=jNQXAC9IVRw&a=10&b=20');
  await page.locator('#loopCell').click();
  await expect(page.locator('#loopSheet')).toBeVisible();
  await page.locator('#armLoop').click();
  const mark = page.locator('#markLoop');
  await expect(mark).toHaveText('A 찍기');
  await page.evaluate(() => { window.position = 24; });
  await mark.click();
  await expect(mark).toHaveText('B 찍기');
  await page.evaluate(() => { window.position = 24.5; });
  await mark.click();
  await expect(page.locator('#markError')).toContainText('1초');
  await page.evaluate(() => { window.position = 29; });
  await mark.click();
  await expect(mark).toHaveText('A·B');
  await expect(page.locator('#barHandleA')).toHaveAttribute('aria-valuenow', '24');
  await expect(page.locator('#barHandleB')).toHaveAttribute('aria-valuenow', '29');
  await page.locator('#presetSelect').click();
  await page.locator('#presetSelect-list [data-value="p0"]').click();
  await expect(page.locator('#presetSelect')).toBeFocused();
  await expect(page.locator('#barHandleA')).toHaveAttribute('aria-valuenow', '10');
  await expect(page.locator('#songRecord .take-head').first()).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`DC-2b ${width}px 프리셋 검색 → 녹음 → 테이크와 짧은 녹음·버리기 검증`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await setupConsole(page, 6);
    await page.addInitScript(() => {
      window.trackStops = 0;
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop() { window.trackStops++; } }],
      });
      window.MediaRecorder = class {
        static isTypeSupported() { return true; }
        mimeType = 'audio/webm';
        start() { this.state = 'recording'; }
        stop() {
          this.state = 'inactive';
          this.ondataavailable({ data: new Blob(['test'], { type: this.mimeType }) });
          this.onstop();
        }
      };
    });
    const take = { ...SR_SONG_DETAIL.takes[0], id: 'dc2b-take', partName: '후렴', durationSec: 2, sessionId: 'new-session' };
    let uploads = 0;
    await page.route('**/api/v1/takes', route => {
      uploads++;
      return route.fulfill({ status: 201, json: { take } });
    });
    await page.route(`**/api/v1/songs/${SONG_0.id}`, route => route.request().method() !== 'GET'
      ? route.fallback()
      : route.fulfill({ json: { ...SR_SONG_DETAIL, takes: uploads ? [take, ...SR_SONG_DETAIL.takes] : SR_SONG_DETAIL.takes } }));
    await page.goto('/practice.html?v=jNQXAC9IVRw&a=7.2&b=38&r=0.75');
    await page.locator('#presetSelect').click();
    const search = page.getByRole('searchbox', { name: '프리셋 이름 찾기' });
    await expect(search).toBeVisible();
    await search.fill('없는 이름');
    await expect(page.locator('#presetSelect-list')).toContainText('표시할 프리셋이 없어요.');
    await search.fill('후렴');
    await expect(page.locator('#presetSelect-list button')).toHaveCount(1);
    await page.locator('#presetSelect-list button').click();
    await expect(page.locator('#presetSelect')).toContainText('후렴');
    if (process.env.LAYOUT_SHOTS) {
      await page.locator('#presetSelect').click();
      await page.screenshot({ path: `test-results/dc2b/preset-${width}.png` });
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await page.screenshot({ path: `test-results/dc2b/preset-${width}-dark.png` });
      await page.keyboard.press('Escape');
      await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    }

    await page.clock.install();
    const rec = page.locator('#recBtn');
    const panel = page.locator('#recordingSheet');
    const stop = page.locator('#stopRecording');
    await rec.click();
    await expect(panel).toBeVisible();
    await expect(stop).toBeFocused();
    await expect(panel).toContainText('녹음 중 · 후렴 · 0:40–0:50 · 1×');
    const bounds = await panel.boundingBox();
    expect(bounds.width).toBe(width === 390 ? width : 430);
    const tabBar = width === 390 ? await page.locator('[data-tabbar]').boundingBox() : null;
    expect(bounds.height).toBeCloseTo((tabBar ? (tabBar.y - 56) * .64 : (800 - 64) * .76), 0);
    expect(bounds.y + bounds.height).toBeCloseTo(tabBar?.y ?? 800, 0);
    expect(width - bounds.x - bounds.width).toBe(width === 390 ? 0 : 40);
    await page.clock.fastForward(500);
    await stop.click();
    await expect(page.locator('#recMsg')).toHaveText('1초 이상 녹음해야 저장돼요');
    expect(uploads).toBe(0);
    await page.locator('#recPopClose').click();

    await rec.click();
    await expect(panel).toBeVisible();
    await page.clock.fastForward(2000);
    await page.locator('#discardRecording').click();
    await expect(panel).toHaveCount(0);
    expect(uploads).toBe(0);

    // M 키 진입도 현재 선택한 프리셋과 같은 녹음 문맥을 사용한다.
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('m');
    await expect(panel).toContainText('녹음 중 · 후렴');
    await page.clock.fastForward(2000);
    await expect(page.locator('#recT')).toHaveText('0:02');
    if (process.env.LAYOUT_SHOTS) {
      await page.screenshot({ path: `test-results/dc2b/rec-${width}.png` });
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await page.screenshot({ path: `test-results/dc2b/rec-${width}-dark.png` });
    }
    await stop.click();
    await expect(panel).toHaveCount(0);
    const row = page.locator('#songRecord .take-row[data-take-id="dc2b-take"] .take-head');
    await expect(row).toContainText('후렴');
    await expect(row).toContainText('0:02');
    expect(uploads).toBe(1);
    expect(await page.evaluate(() => window.trackStops)).toBe(3);
  });
}

for (const width of [390, 768, 1150, 1280]) {
  test(`PLAYER 직접 조작 배치 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupConsole(page);
    await page.goto('/practice.html?v=jNQXAC9IVRw');
    await expect(page.locator('#seek')).toBeEnabled();
    const points = page.locator('#playerCells [data-point]');
    const rates = page.locator('#playerCells [data-rate]');
    await expect(points).toHaveCount(2, { timeout: 2000 });
    await expect(rates).toHaveCount(4);
    expect(await rates.evaluateAll(es => es.map(e => [e.dataset.rate, e.innerText.trim()]))).toEqual(
      ['0.25', '0.5', '0.75', '1'].map(r => [r, '']));
    for (const group of [points, rates]) {
      const boxes = await group.evaluateAll(es => es.map(e => e.getBoundingClientRect().toJSON()));
      for (const [i, box] of boxes.entries()) {
        expect(box.top).toBeCloseTo(boxes[0].top);
        expect(box.height).toBeGreaterThanOrEqual(44);
        if (i) expect(box.left).toBeGreaterThanOrEqual(boxes[i-1].right - 0.1);
      }
    }
    expect((await rates.first().locator('i').boundingBox()).width).toBeGreaterThan(12);
    if (process.env.LAYOUT_SHOTS) await page.locator('#playerCells').screenshot({ path: 'test-results/player-cells/' + width + '.png' });
  });
}

test('PLAYER 직접 조작 즉시 지정, 연속 복원, 길게 누르기, 속도와 반복', async ({ page }) => {
  await setupConsole(page);
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await expect(page.locator('#seek')).toBeEnabled();
  const a = page.locator('[data-point="a"]'), b = page.locator('[data-point="b"]');
  await page.evaluate(() => { window.position = 14; });
  await a.click();
  await expect(a).toContainText('0:14');
  await page.evaluate(() => { window.position = 22; });
  await b.click();
  await expect(b).toContainText('0:22');
  await expect(page.locator('#loopCell')).toContainText('0:08');
  const toggle = page.locator('#loopCount');
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed','false');
  await page.evaluate(() => { window.position = 16; });
  await a.dblclick();
  await expect(page.locator('#aTime')).toHaveText('0:14.0');
  await page.keyboard.press('Escape');
  await b.click({ delay: 600 });
  await expect(page.locator('#bTime')).toHaveText('0:22.0');
  await page.keyboard.press('Escape');
  const bars = page.locator('#playerCells [data-rate]');
  await bars.first().dblclick();
  await expect(page.locator('#rateSheet')).toHaveCount(0);
  for (const i of [1, 2, 3]) await bars.nth(i).click();
  await expect(page.locator('#rates')).toHaveAttribute('data-value','1');
  expect(await page.evaluate(() => window.sentRate)).toBe(1);
  await bars.first().click({delay: 600});
  await expect(page.locator('#rates')).toHaveAttribute('data-value','1');
  await page.locator('#customRate').fill('0.63');
  await page.locator('#customRate').press('Enter');
  await expect(page.locator('#rateSheet')).toBeVisible();
  await page.locator('#customRate').fill('0.5');
  await page.locator('#customRate').press('Enter');
  await expect(page.locator('#rates')).toHaveAttribute('data-value','0.5');
  await expect(bars.nth(1)).toHaveAttribute('aria-pressed','true');
  await bars.nth(1).press('F2');
  await page.locator('#customRate').fill('1.25');
  await page.locator('#customRate').press('Enter');
  await expect(page.locator('#rates')).toHaveAttribute('data-value','1.25');
  expect(await page.evaluate(() => window.sentRate)).toBe(1.25);
  await expect(page.locator('[data-rate][aria-pressed=true]')).toHaveCount(0);
});

test('PLAYER 직접 조작 재생 중 B 연속 입력 복원과 속도 드래그 취소', async ({ page }) => {
  await setupConsole(page);
  await page.goto('/practice.html?v=jNQXAC9IVRw');
  await expect(page.locator('#seek')).toBeEnabled();
  await page.locator('#playBtn').click();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.evaluate(() => { window.position = 26; });
  const end = page.locator('[data-point="b"]');
  await end.click();
  await page.clock.runFor(150);
  expect(await page.evaluate(() => window.position)).toBe(26);
  await end.click();
  await expect(page.locator('#bTime')).toHaveText('0:48.0');
  await page.keyboard.press('Escape');
  const bar = page.locator('#playerCells [data-rate]').first();
  await bar.hover();
  await page.mouse.down();
  await page.mouse.move(10, 10);
  await page.clock.runFor(600);
  await page.mouse.up();
  await expect(page.locator('#rateSheet')).toHaveCount(0);
  await expect(page.locator('#rates')).toHaveAttribute('data-value','0.75');
});

test('PLAYER 직접 조작 직접 입력 배속 복원, 범위 밖은 1배', async ({ page }) => {
  await setupConsole(page);
  for (const [query, want] of [['1.25', 1.25], ['3', 1]]) {
    await page.goto('/practice.html?v=jNQXAC9IVRw&r=' + query);
    await expect(page.locator('#seek')).toBeEnabled();
    await expect(page.locator('#rates')).toHaveAttribute('data-value', String(want));
    expect(await page.evaluate(() => window.sentRate ?? 1)).toBe(want);
  }
});
