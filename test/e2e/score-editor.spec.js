// SC-3 마디 자르기 전체 화면(score.html): 훑기·고치기·되돌리기·자동 저장·살펴볼 곳·박자·템포·돌아가기
'use strict';
const { test, expect } = require('@playwright/test');
const { scoreServer, openWithScore, seedLayout, scorePdf } = require('./support/score');

async function open(page, over = {}) {
  const server = scoreServer(over.server);
  const score = server.state.make({ title: '샘플 악보', layout: over.layout === null ? null : seedLayout(), status: 'ready', rev: 5, pageCount: 2, ...over.score });
  await openWithScore(page, { server, me: over.me });
  await page.goto(`/score.html?id=${score.id}&return=${encodeURIComponent('/practice.html?view=score&score=' + score.id)}${over.query || ''}`);
  await expect(over.query && over.query.includes('tempo') ? page.locator('#scoreTempoPanel') : page.locator('#scorePaper[data-page="1"]')).toBeVisible({ timeout: 20000 });
  return { server, score };
}
const layoutCalls = (server) => server.state.calls.filter((c) => c.method === 'PUT' && c.path.endsWith('/layout'));
const count = (layout) => layout.pages.reduce((n, p) => n + p.systems.reduce((m, s) => m + s.measures.length, 0), 0);

test('SC3-S1 열면 머리·탭·쪽 목록·살펴볼 곳·아래 바가 보이고 첫 살펴볼 곳 쪽으로 간다', async ({ page }) => {
  await open(page);
  await expect(page.locator('#scoreBar h1')).toHaveText('샘플 악보');
  await expect(page.locator('#scoreTab-cut')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#scorePageRail button')).toHaveCount(2);
  await expect(page.locator('#scoreReviewList')).toContainText('2단 · 좁은 칸을 합쳤어요');
  await expect(page.locator('#scoreFooter')).toContainText('8마디 · 살펴볼 곳 1 — 확인은 선택이에요');
  await expect(page.locator('#scorePractice')).toBeEnabled();
  await expect(page.locator('#scoreUndo')).toBeDisabled();
});

test('SC3-S2 마디 고르기 → 나누기 → 자동 저장(rev 일치) → 되돌리기 → 다시 하기', async ({ page }) => {
  const { server } = await open(page);
  await page.locator('[data-measure="ma2"]').click();
  await expect(page.locator('#scoreSelBar')).toContainText('2마디');
  await page.locator('#scoreSplit').click();
  await expect(page.locator('#scoreSaveState')).toHaveText('자동 저장됨', { timeout: 10000 });
  let put = layoutCalls(server);
  expect(put).toHaveLength(1);
  expect(put[0].body.rev).toBe(5);
  expect(count(put[0].body.layout)).toBe(9);
  expect(put[0].body.moved).toEqual([]);
  const ids = put[0].body.layout.pages[0].systems[0].measures.map((m) => m.id);
  expect(ids.slice(0, 2)).toEqual(['ma1', 'ma2']);
  expect(new Set(ids).size).toBe(ids.length);
  // 되돌리기(버튼) → 8마디로 저장
  await page.locator('#scoreUndo').click();
  await expect(page.locator('#scoreFooter')).toContainText('8마디');
  await expect.poll(() => layoutCalls(server).length).toBe(2);
  expect(count(layoutCalls(server)[1].body.layout)).toBe(8);
  expect(layoutCalls(server)[1].body.rev).toBe(6);
  // 다시 하기
  await page.locator('#scoreRedo').click();
  await expect(page.locator('#scoreFooter')).toContainText('9마디');
  // 키보드 Ctrl+Z
  await page.locator('#scorePaper').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect(page.locator('#scoreFooter')).toContainText('8마디');
});

test('SC3-S3 앞 마디와 합치기: 왼쪽 ID가 남고 moved가 서버로 간다, 단의 첫 마디는 합칠 수 없다', async ({ page }) => {
  const { server } = await open(page);
  await page.locator('[data-measure="ma1"]').click();
  await expect(page.locator('#scoreMerge')).toBeDisabled();
  await page.locator('[data-measure="ma3"]').click();
  await page.locator('#scoreMerge').click();
  await expect.poll(() => layoutCalls(server).length).toBe(1);
  const body = layoutCalls(server)[0].body;
  expect(body.moved).toEqual([{ from: 'ma3', to: 'ma2' }]);
  expect(count(body.layout)).toBe(7);
  await expect(page.locator('#scoreSelBar')).toContainText('2마디');
});

test('SC3-S4 마디선 끌기: 이웃 마디 폭이 바뀌고 저장된다', async ({ page }) => {
  const { server } = await open(page);
  const bar = page.locator('[data-system="s1"] [role="separator"]').first();
  const box = await bar.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => layoutCalls(server).length).toBe(1);
  const m = layoutCalls(server)[0].body.layout.pages[0].systems[0].measures;
  expect(m[0].x1).toBeGreaterThan(0.35);
  expect(m[0].x1).toBe(m[1].x0);
});

test('SC3-S5 살펴볼 곳: 괜찮아요(스낵바 되돌리기) · 다음 살펴볼 곳 · 단을 고치면 표시가 지워지고 쪽 상태가 고침', async ({ page }) => {
  const { server } = await open(page);
  await page.getByRole('button', { name: '괜찮아요' }).click();
  await expect(page.locator('#scoreReviewList')).toHaveCount(0);
  await expect(page.locator('#scoreSnack')).toContainText('살펴볼 곳에서 뺐어요');
  await expect(page.locator('#scoreNextReview')).toBeDisabled();
  await page.locator('#scoreSnack').getByRole('button', { name: '되돌리기' }).click();
  await expect(page.locator('#scoreReviewList')).toBeVisible();
  await expect(page.locator('#scoreNextReview')).toBeEnabled();
  // 단을 고치면(나누기) 그 단의 자동 경고가 사라진다
  await page.locator('[data-measure="mb2"]').click();
  await page.locator('#scoreSplit').click();
  await expect(page.locator('#scoreReviewList')).toHaveCount(0);
  await expect(page.locator('#scorePageRail button').first()).toContainText('고침');
  await expect.poll(() => layoutCalls(server).length).toBeGreaterThan(0);
  expect(layoutCalls(server).at(-1).body.layout.review).toEqual([]);
});

test('SC3-S6 이 쪽 제외·포함(⋯)과 쪽 목록 상태', async ({ page }) => {
  const { server } = await open(page);
  await page.locator('#scoreMenuBtn').click();
  await page.getByRole('menuitem', { name: '이 쪽 제외' }).click();
  await expect(page.locator('#scorePageRail button').first()).toContainText('제외');
  await expect(page.locator('#scoreFooter')).toContainText('2마디');
  await expect.poll(() => layoutCalls(server).length).toBe(1);
  expect(layoutCalls(server)[0].body.layout.pages[0].excluded).toBe(true);
  await page.locator('#scoreMenuBtn').click();
  await expect(page.getByRole('menuitem', { name: '이 쪽 포함' })).toBeVisible();
});

test('SC3-S7 단 추가: 쪽 위에 끌어 그리면 마디 1개짜리 단이 생긴다', async ({ page }) => {
  const { server } = await open(page, { layout: undefined });
  await page.locator('#scoreMenuBtn').click();
  await page.getByRole('menuitem', { name: '단 추가' }).click();
  await page.locator('#scorePaper').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  const paper = await page.locator('#scorePaper').boundingBox();
  const view = page.viewportSize();
  const y0 = Math.min(paper.y + paper.height * 0.75, view.height - 120);
  await page.mouse.move(paper.x + paper.width * 0.1, y0);
  await page.mouse.down();
  await page.mouse.move(paper.x + paper.width * 0.9, y0 + 60, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => layoutCalls(server).length).toBe(1);
  expect(count(layoutCalls(server)[0].body.layout)).toBe(9);
});

test('SC3-S8 박자·템포 탭: 기본값·변경 추가·잘못된 입력은 저장하지 않고 문구로 알린다', async ({ page }) => {
  const { server } = await open(page, { query: '&tab=tempo' });
  await expect(page.locator('#scoreTempoPanel')).toBeVisible();
  await page.getByLabel('BPM', { exact: true }).first().fill('300');
  await expect.poll(() => server.state.calls.filter((c) => c.path.endsWith('/tempo')).length).toBe(1);
  await page.getByLabel('BPM', { exact: true }).first().fill('19');
  await expect(page.getByRole('alert')).toContainText('20~400');
  await page.getByLabel('BPM', { exact: true }).first().fill('96');
  await page.locator('#scoreTempoAdd').click();
  await expect(page.getByRole('alert')).toContainText('BPM이나 박자');
  await page.getByLabel('몇 마디부터').fill('5');
  await page.getByLabel('BPM', { exact: true }).nth(1).fill('80');
  await expect.poll(() => server.state.calls.filter((c) => c.path.endsWith('/tempo')).length).toBeGreaterThan(1);
  const last = server.state.calls.filter((c) => c.path.endsWith('/tempo')).at(-1).body.tempo;
  expect(last.base.bpm).toBe(96);
  expect(last.changes).toEqual([{ measureId: 'mb2', bpm: 80 }]);
  // 범위 밖 마디 번호
  await page.getByLabel('몇 마디부터').fill('99');
  await expect(page.getByRole('alert')).toContainText('1~8');
});

test('SC3-S9 저장 실패(F5): 문구와 다시 시도, 변경은 화면에 남는다 / 409는 다시 불러오기', async ({ page }) => {
  let fail = true;
  const { server } = await open(page, { server: { putLayoutHook: async (route) => { if (fail) { await route.abort(); return true; } return null; } } });
  await page.locator('[data-measure="ma2"]').click();
  await page.locator('#scoreSplit').click();
  await expect(page.locator('#scoreSaveState')).toContainText('저장하지 못했어요', { timeout: 10000 });
  await expect(page.locator('#scoreFooter')).toContainText('9마디');
  fail = false;
  await page.locator('#scoreSaveState').getByRole('button', { name: '다시 시도' }).click();
  await expect(page.locator('#scoreSaveState')).toHaveText('자동 저장됨', { timeout: 10000 });
  expect(layoutCalls(server).at(-1).body.rev).toBe(5);
  // 다른 곳에서 먼저 고쳐 rev가 달라짐 → 409
  server.state.scores.values().next().value.rev = 99;
  await page.locator('[data-measure="ma1"]').click();
  await page.locator('#scoreSplit').click();
  await expect(page.locator('#scoreSaveState')).toContainText('다른 곳에서 먼저 고쳤어요', { timeout: 10000 });
  await expect(page.locator('#scoreSaveState').getByRole('button', { name: '다시 불러오기' })).toBeVisible();
});

test('SC3-S10 연습하기·←: 저장을 마치고 return 주소로, 고친 요약을 남긴다 / 바깥 주소는 무시', async ({ page }) => {
  const { server, score } = await open(page);
  await page.locator('[data-measure="ma3"]').click();
  await page.locator('#scoreMerge').click();
  await page.locator('#scorePractice').click();
  await expect(page).toHaveURL(new RegExp('/practice\\.html\\?view=score&score=' + score.id));
  expect(layoutCalls(server)).toHaveLength(1);
  // 돌아온 카드에 변경 요약이 한 번 보인다(8 → 7마디)
  await expect(page.locator('#scorePanel')).toContainText('마디가 8개에서 7개로 바뀌었어요', { timeout: 20000 });
  // 바깥 주소 return은 기본 주소로
  const server2 = scoreServer();
  const s2 = server2.state.make({ layout: seedLayout(), status: 'ready', rev: 1, pageCount: 2 });
  const p2 = await page.context().newPage();
  await openWithScore(p2, { server: server2 });
  await p2.goto(`/score.html?id=${s2.id}&return=${encodeURIComponent('https://evil.example/x')}`);
  await expect(p2.locator('#scorePaper')).toBeVisible({ timeout: 20000 });
  await p2.locator('#scoreBackBtn').click();
  await expect(p2).toHaveURL(/\/practice\.html\?view=score&score=/);
});

test('SC3-S11 자르기 결과가 없는 악보는 이 화면이 열면서 바로 잘라 저장한다', async ({ page }) => {
  const server = scoreServer({ pdf: scorePdf({ pages: 2, systems: 2 }) });
  const score = server.state.make({ title: '미분할', layout: null });
  await openWithScore(page, { server });
  await page.goto(`/score.html?id=${score.id}`);
  await expect(page.locator('#scorePaper')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#scoreFooter')).toContainText('16마디');
  expect(layoutCalls(server)[0].body.status).toBe('ready');
});

test('SC3-S12 없는 악보는 안내 문구와 돌아가기, 남의 악보도 같은 404', async ({ page }) => {
  const server = scoreServer();
  await openWithScore(page, { server });
  await page.goto('/score.html?id=00000000-0000-4000-8000-000000009999');
  await expect(page.locator('#scoreLoadError')).toContainText('악보를 찾을 수 없어요');
});

test('SC3-S13 악보 이름 바꾸기(⋯)', async ({ page }) => {
  const { server } = await open(page);
  await page.locator('#scoreMenuBtn').click();
  await page.getByRole('menuitem', { name: '악보 이름 바꾸기' }).click();
  await page.getByLabel('악보 이름 바꾸기').fill('새 이름');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.locator('#scoreBar h1')).toHaveText('새 이름');
  expect(server.state.calls.find((c) => c.method === 'PATCH').body).toEqual({ title: '새 이름' });
});

async function unloadPrevented(page) {
  return page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
}

test('SC3 리뷰: 저장 대기·요청 중·충돌 상태에서 브라우저 종료를 막는다', async ({ page }) => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const { score } = await open(page, { server: {
    putLayoutHook: async (route) => { await pending; return null; },
  } });
  try {
    expect(await unloadPrevented(page)).toBe(false);
    await page.locator('[data-measure="ma2"]').click();
    const request = page.waitForRequest((req) => req.method() === 'PUT' && req.url().endsWith('/layout'));
    const duringDebounce = await page.locator('#scoreSplit').evaluate((button) => {
      button.click();
      return !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    });
    expect(duringDebounce).toBe(true);
    await request;
    expect(await unloadPrevented(page)).toBe(true);
    score.rev = 99;
    release();
    await expect(page.locator('#scoreSaveState')).toContainText('다른 곳에서 먼저 고쳤어요');
    expect(await unloadPrevented(page)).toBe(true);
  } finally {
    release();
  }
});

test('SC3 리뷰: 저장 중 연습하기를 누르면 실패 확인을 기다리고 편집을 유지한다', async ({ page }) => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  await open(page, { server: {
    putLayoutHook: async (route) => { await pending; await route.abort(); return true; },
  } });
  try {
    await page.locator('[data-measure="ma2"]').click();
    const request = page.waitForRequest((req) => req.method() === 'PUT' && req.url().endsWith('/layout'));
    await page.locator('#scoreSplit').click();
    await request;
    const dialogs = [];
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.type());
      await dialog.dismiss();
    });
    await page.locator('#scorePractice').click();
    release();
    await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible();
    await expect.poll(() => dialogs).toEqual(['confirm']);
    await expect(page).toHaveURL(/\/score\.html/);
    await expect(page.locator('#scoreFooter')).toContainText('9마디');
    expect(await unloadPrevented(page)).toBe(true);
  } finally {
    release();
  }
});

test('SC3 리뷰: 한 쪽을 다시 자르는 동안 다른 쪽을 나눠도 두 변경이 저장된다', async ({ page }) => {
  await page.addInitScript(() => {
    const OriginalWorker = window.Worker;
    window.Worker = class extends OriginalWorker {
      constructor(url, options) {
        super(url, options);
        if (!String(url).includes('scoreDetect.worker')) return;
        const post = this.postMessage.bind(this);
        this.postMessage = (...args) => {
          window.releaseScoreDetection = () => post(...args);
        };
      }
    };
  });
  const { server } = await open(page);
  await page.locator('#scoreMenuBtn').click();
  await page.getByRole('menuitem', { name: '이 쪽 자동으로 다시 자르기' }).click();
  await expect.poll(() => page.evaluate(() => typeof window.releaseScoreDetection)).toBe('function');
  await page.locator('#scorePageRail button').nth(1).click();
  await expect(page.locator('#scorePaper')).toHaveAttribute('data-page', '2');
  await page.locator('[data-system] [data-measure]').first().click();
  await page.locator('#scoreSplit').click();
  await page.evaluate(() => window.releaseScoreDetection());
  await expect(page.locator('#scoreSnack')).toContainText('이 쪽을 다시 잘랐어요');
  await expect(page.locator('#scoreSaveState')).toHaveText('자동 저장됨');
  const last = layoutCalls(server).at(-1).body.layout;
  expect(last.pages[0].systems.map((system) => system.id)).not.toContain('s1');
  expect(last.pages[0].systems).toHaveLength(2);
  expect(last.pages[1].systems[0].measures).toHaveLength(3);
});

test('SC3-S20 구간 제거: Shift로 범위를 골라 빼면 번호가 건너뛰고 저장되며, 되살리면 돌아온다', async ({ page }) => {
  const { server } = await open(page);
  await page.locator('[data-measure="ma2"]').click();
  await page.locator('[data-measure="mb1"]').click({ modifiers: ['Shift'] });
  await expect(page.locator('#scoreSelBar')).toContainText('3마디 고름');
  await expect(page.locator('#scoreSplit')).toBeDisabled();
  await page.locator('#scoreSkip').click();
  await expect(page.locator('#scoreSaveState')).toHaveText('자동 저장됨', { timeout: 10000 });
  const put = layoutCalls(server);
  expect(put).toHaveLength(1);
  const skipped = put[0].body.layout.pages.flatMap((p) => p.systems.flatMap((s) => s.measures.filter((m) => m.skip).map((m) => m.id)));
  expect(skipped).toEqual(['ma2', 'ma3', 'mb1']);
  await expect(page.locator('[data-measure="ma2"]')).toHaveAttribute('data-skipped', 'true');
  await expect(page.locator('#scoreFooter')).toContainText('5마디');
  await expect(page.locator('[data-measure="mb2"] span').first()).toHaveText('2'); // 7번째 → 2번
  await page.locator('[data-measure="ma3"]').click();
  await expect(page.locator('#scoreSkip')).toHaveText('구간 되살리기');
  await page.locator('#scoreSkip').click();
  await expect(page.locator('#scoreFooter')).toContainText('6마디');
});
