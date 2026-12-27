// DCR-1 H04: 기본 84일 앞까지 이어진 연속 연습일 — 구현명세 §4.1
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('./support/mock-app');

const NOW = '2026-12-26T03:00:00Z';
const TODAY = '2026-12-26';
const shift = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);

/** skip일 전부터 거꾸로 length일 연속. 서버처럼 기간으로 자른다 */
function server({ skip = 0, length, today = TODAY, hits = [], hook } = {}) {
  const practiced = new Set(Array.from({ length }, (_, i) => shift(today, -(i + skip))));
  return [(url) => url.pathname === '/api/v1/sessions', async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const now = query.get('today'), to = query.get('to') ?? now, from = query.get('from') ?? shift(to, -83);
    hits.push([query.get('from'), query.get('to'), now]);
    if (await hook?.(route, { from: query.get('from'), today: now, n: hits.length })) return;
    const calendar = [];
    for (let day = from; day <= to; day = shift(day, 1)) if (practiced.has(day)) calendar.push({ date: day, totalSeconds: 1500, level: 2 });
    await route.fulfill({ json: { summary: { thisWeekSeconds: 0, thisMonthSeconds: 0 }, calendar, sessions: [] } });
  }];
}
async function open(page, options) {
  await page.clock.setFixedTime(new Date(NOW));
  await mockApp(page, { ...STATES.userData, routes: [server(options)] });
  await page.goto('/index.html');
}
const stats = (page) => page.locator('#weeklyStreakCard strong');
const WINDOW1 = ['2025-10-03', '2026-10-03', TODAY]; // 366일(양끝 포함), 기본 구간 첫날 2026-10-04의 전날까지
const WINDOW2 = ['2024-10-02', '2025-10-02', TODAY];

for (const [name, skip, length, extra] of [
  ['오늘 포함 83일', 0, 83, []], ['오늘 포함 84일', 0, 84, [WINDOW1]],
  ['오늘 미실시 82일', 1, 82, []], ['오늘 미실시 83일', 1, 83, [WINDOW1]],
  ['앞 구간 첫 공백', 0, 100, [WINDOW1]], ['앞 구간 끝 하루 전 공백', 0, 449, [WINDOW1]],
  ['앞 구간을 꽉 채움', 0, 450, [WINDOW1, WINDOW2]], ['여러 구간', 0, 500, [WINDOW1, WINDOW2]],
]) test('H04 연속일 경계 ' + name, async ({ page }) => {
  const hits = [];
  await open(page, { skip, length, hits });
  await expect(stats(page)).toHaveText([skip ? '0' : '25', String(length)]);
  await expect(page.locator('#streakChallengeBar')).toHaveText(String(length));
  await expect(page.locator('#streakDays [data-practiced="1"]')).toHaveCount(skip ? 5 : 6);
  await page.waitForLoadState('networkidle');
  expect(hits).toEqual([[null, null, TODAY], ...extra]);
});

test('H04 두 번째 구간 실패 → 두 값만 — → 재시도로 확정', async ({ page }) => {
  const hits = [];
  let fail = true;
  await open(page, { length: 500, hits, hook: async (route, { from }) => {
    if (from !== WINDOW2[0] || !fail) return false;
    await route.fulfill({ status: 503, json: { message: '앞 기간 실패' } });
    return true;
  } });
  await expect(page.getByText('앞 기간 실패')).toBeVisible();
  await expect(stats(page)).toHaveText(['25', '—']);
  await expect(page.locator('#streakChallengeBar')).toHaveText('—');
  await expect(page.locator('#streakDays [data-practiced="1"]')).toHaveCount(6);
  fail = false;
  await page.getByRole('status').filter({ hasText: '앞 기간 실패' }).getByRole('button', { name: '다시 시도' }).click();
  await expect(stats(page)).toHaveText(['25', '500']);
  expect(hits.filter(([from]) => from === null)).toHaveLength(1); // 오늘·이번 주는 다시 읽지 않는다
});

test('H04 자정: 늦게 온 어제 기준 앞 기간 응답을 버린다', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const hits = [];
  await page.clock.install({ time: new Date('2026-12-26T14:59:55Z') });
  await mockApp(page, { ...STATES.userData, routes: [server({ length: 100, hits, hook: async (route, { from, today }) => {
    if (!from || today !== TODAY) return false;
    await gate;
    await route.fulfill({ json: { calendar: Array.from({ length: 366 }, (_, i) => ({ date: shift('2026-10-03', -i), totalSeconds: 60 })), sessions: [] } });
    return true;
  } })] });
  await page.goto('/index.html');
  await expect(stats(page)).toHaveText(['25', '—']);
  await page.clock.fastForward(6000);
  // 27일은 아직 연습 전. 26일부터 100일, 기본 구간 첫날(10-05)까지 83일이 이어져 다시 앞 기간을 읽는다
  await expect(stats(page)).toHaveText(['0', '100']);
  release();
  await page.waitForLoadState('networkidle');
  await expect(stats(page)).toHaveText(['0', '100']);
  expect(hits.filter(([from]) => from)).toEqual([WINDOW1, ['2025-10-04', '2026-10-04', '2026-12-27']]);
});

test('H04 계정 A→B: A의 늦은 앞 기간 응답이 B에 나타나지 않는다', async ({ page }) => {
  let release, user = 'A';
  const gate = new Promise((resolve) => { release = resolve; });
  const seen = [];
  await open(page, { length: 500, hook: async (route, { from }) => {
    seen.push([user, from]);
    if (user === 'B') {
      await route.fulfill({ json: { calendar: [{ date: TODAY, totalSeconds: 60, level: 1 }], sessions: [] } });
      return true;
    }
    if (!from) return false;
    await gate;
    return false;
  } });
  await expect(stats(page)).toHaveText(['25', '—']);
  await expect.poll(() => seen.length).toBe(2);
  user = 'B';
  await page.evaluate(() => {
    const session = { access_token: 'test-b', user: { id: '00000000-0000-4000-8000-000000000099' } };
    window.ULAuth.getClient().auth.getSession = async () => ({ data: { session }, error: null });
    window.__supabaseAuthListener('SIGNED_IN', session);
  });
  await expect(stats(page)).toHaveText(['1', '1']);
  const settled = page.waitForResponse((r) => r.url().includes('from=' + WINDOW1[0]));
  release();
  await settled;
  await page.waitForLoadState('networkidle');
  await expect(stats(page)).toHaveText(['1', '1']);
  expect(seen.filter(([who]) => who === 'A')).toHaveLength(2); // 전환 뒤 A의 다음 구간을 더 읽지 않는다
});

for (const [seconds,count] of [[0,0],[1,1],[59,1],[60,1],[1199,1],[1200,2],[2399,2],[2400,3]]) {
  test('B05 연습 초와 요일 '+seconds,async({page})=>{
    await page.clock.setFixedTime(new Date(NOW));
    await mockApp(page,{...STATES.userData,sessions:{
      calendar:[{date:TODAY,totalSeconds:seconds},{date:shift(TODAY,1),totalSeconds:100}],
      sessions:[{date:TODAY,loops:1,seconds:0,songId:STATES.userData.songs[1].id}],
    }});
    await page.goto('/');
    await expect(stats(page)).toHaveText([String(Math.floor(seconds/60)),seconds?'1':'0']);
    const week=page.locator('#streakDays');
    await expect(week.locator('span')).toHaveText(['월','화','수','목','금','토','일']);
    await expect(week).toHaveAttribute('aria-label','이번 주 연습한 날: '+(seconds?'토':'없음'));
    const today=week.locator('[data-today]');
    await expect(today).toHaveAttribute('data-count',String(count));
    await expect(today).toHaveAttribute('data-practiced',seconds?'1':'0');
    await expect(today).toHaveCSS('border-bottom-width','4px');
    expect(await today.evaluate(el=>getComputedStyle(el).borderBottomColor===getComputedStyle(el).getPropertyValue('--orange-vivid').trim() ||
      getComputedStyle(el).borderBottomColor.startsWith('rgb('))).toBe(!!seconds);
  });
}
