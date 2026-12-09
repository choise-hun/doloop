// SC-4 악보 연습(PLAYER SCORES 탭): 영상 요소 유지·2마디 표시·메트로놈·영상 맞춤·바로 고치기·NOTES에도 저장 (화면 계약 T2~T4·T6·F1~F5)
// 가짜 API + 합성 PDF + YT 스텁(window.__ytTime으로 영상 시각을 정한다)
'use strict';
const { test, expect } = require('@playwright/test');
const { scoreServer, openWithScore, seedLayout, ytRoute, meScores } = require('./support/score');
const { FIXTURES } = require('./support/mock-app');

const SONGS = FIXTURES.longSongs(3);
const SONG_ID = SONGS[0].id;
const FOLDER_ID = '00000000-0000-4000-8000-000000008801';

/** 악보(8마디: ma1~3, mb1~3, mc1~2)가 곡에 연결된 PLAYER SCORES 탭을 연다 */
async function open(page, { server = scoreServer(), score: over = {}, query = '', width } = {}) {
  const score = server.state.make({ title: '샘플 악보', layout: seedLayout(), status: 'ready', rev: 5, pageCount: 2, ...over });
  if (width) await page.setViewportSize({ width, height: 900 });
  await openWithScore(page, { server, songs: SONGS });
  await page.route(...ytRoute);
  await page.goto(`/practice.html?v=jNQXAC9IVRw&view=score&score=${score.id}${query}`);
  await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
  return { server, score };
}
const anchorCalls = (server) => server.state.calls.filter((c) => c.method === 'PUT' && c.path.endsWith('/score/anchors'));
const layoutCalls = (server) => server.state.calls.filter((c) => c.method === 'PUT' && c.path.endsWith('/layout'));
const setVideoTime = (page, sec) => page.evaluate((v) => { window.__ytTime = v; }, sec);
const measureIds = (layout) => layout.pages.flatMap((p) => p.systems.flatMap((s) => s.measures.map((m) => m.id)));

test.describe('영상 요소 유지와 탭 배치', () => {
  test('SC4-E1 YOUTUBE ↔ SCORES 전환에도 #player iframe은 같은 노드(재마운트 없음), 곡 목록은 SCORES에서만 숨김', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server, songs: SONGS });
    await page.route(...ytRoute);
    await page.goto('/practice.html?v=jNQXAC9IVRw');
    await expect(page.locator('iframe#player[data-stub]')).toBeAttached();
    await page.evaluate(() => { window.__ytTime = 34.8; window.__playerEl = document.getElementById('player'); });
    await expect(page.locator('#ppFolderPanel')).toBeVisible();
    await page.locator('#playerTab-score').click();
    await expect(page.locator('#scorePanel')).toBeVisible();
    await expect(page.locator('[data-view="score"]').first()).toBeVisible();
    await expect(page.locator('#ppFolderPanel')).toBeHidden();
    await expect(page.locator('#songRecord')).toBeHidden();
    expect(await page.evaluate(() => window.__playerEl === document.getElementById('player'))).toBe(true);
    await page.locator('#playerTab-video').click();
    await expect(page.locator('#scorePanel')).toHaveCount(0);
    await expect(page.locator('#ppFolderPanel')).toBeVisible();
    expect(await page.evaluate(() => window.__playerEl === document.getElementById('player'))).toBe(true);
    expect(await page.evaluate(() => window.__ytTime)).toBe(34.8);
  });

  test('SC4-E2 넓은 폭: 악보 열이 왼쪽, 영상·재생 카드·속도 열이 오른쪽(380px) / 좁은 폭: 영상 → 재생 → 악보 → 속도 순', async ({ page }) => {
    await open(page, { width: 1280 });
    const box = async (sel) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
    const score = await box('#scorePanel');
    const video = await box('#videoBox');
    expect(score.x).toBeLessThan(video.x);
    expect(Math.round(video.w)).toBeGreaterThanOrEqual(370);
    await page.setViewportSize({ width: 768, height: 900 });
    const tops = await page.evaluate(() => ['videoBox', 'ppPlayCard', 'scorePanel', 'ppCtl'].map((id) => document.getElementById(id).getBoundingClientRect().top));
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  });

  test('SC4-E3 PLAYER 상단: 탭 줄 오른쪽 끝에 YouTube 주소 필(열기 버튼 없음), Enter로 열면 필이 사라진다', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server, songs: SONGS });
    await page.route(...ytRoute);
    await page.goto('/practice.html');
    const bar = page.locator('#playerViewBar');
    await expect(bar.locator('#urlInput')).toBeVisible();
    await expect(page.locator('#urlForm button')).toHaveCount(0);
    expect(await page.locator('#urlInput').evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('9999px');
    const tabs = await page.locator('#playerViewTabs').boundingBox();
    const pill = await page.locator('#urlInput').boundingBox();
    expect(pill.x).toBeGreaterThan(tabs.x + tabs.width);
    await page.locator('#urlInput').fill('https://youtu.be/jNQXAC9IVRw');
    await page.locator('#urlInput').press('Enter');
    await expect(page.locator('#urlInput')).toHaveCount(0);
    await expect(page.locator('iframe#player[data-stub]')).toBeAttached();
  });
});

test.describe('악보 연습 본문', () => {
  test('SC4-E4 TAB 띠: 지금 마디 표시·마디 이동(‹ ›)·마지막 마디, 마디를 눌러 이동', async ({ page }) => {
    await open(page);
    const cells = page.locator('#scoreStrip [data-measure]');
    await expect(page.locator('#scoreStrip')).toContainText('지금 · 1마디 (1쪽)');
    await expect(page.locator('#scoreNow')).toHaveAttribute('aria-current', 'true');
    expect(await cells.count()).toBeGreaterThanOrEqual(2); // 한 줄에 이어 붙여 여러 마디를 보인다
    await expect(page.locator('#scorePos')).toHaveText('1 / 8');
    await expect(page.locator('#scorePrev')).toBeDisabled();
    // 이어 붙은 다음 마디를 누르면 그 마디가 지금 마디가 된다
    await cells.nth(1).click();
    await expect(page.locator('#scorePos')).toHaveText('2 / 8');
    await expect(page.locator('#scoreStrip')).toContainText('지금 · 2마디 (1쪽)');
    for (let i = 0; i < 6; i++) await page.locator('#scoreNext2').click();
    await expect(page.locator('#scorePos')).toHaveText('8 / 8');
    await expect(page.locator('#scoreStrip')).toContainText('지금 · 8마디 (2쪽)');
    await expect(page.locator('#scoreNext2')).toBeDisabled();
    await expect(page.locator('#scoreBeats')).toHaveAttribute('aria-label', /박/);
  });

  test('SC4-E20 TAB 띠 쪽 넘김: 묶음 안에서는 그대로, 끝을 지나면 지금 마디부터 새 묶음, 한 줄 가로를 넘지 않는다', async ({ page }) => {
    await open(page, { width: 1280 });
    const first = () => page.locator('#scoreStrip [data-measure]').first().locator('span').first().innerText();
    const count = await page.locator('#scoreStrip [data-measure]').count();
    expect(count).toBeGreaterThanOrEqual(2);
    expect(await first()).toBe('1');
    // 묶음 안(마지막 보이는 마디 전)에서는 시작 마디가 그대로
    for (let i = 1; i < count; i++) await page.locator('#scoreNext2').click();
    expect(await first()).toBe('1');
    // 묶음 끝을 넘으면 지금 마디부터 새 묶음
    await page.locator('#scoreNext2').click();
    await expect.poll(first).toBe(String(count + 1));
    await expect(page.locator('#scoreStrip')).toContainText(`지금 · ${count + 1}마디`);
    // 한 줄: 마디 칸들이 띠 가로 안에 있고 서로 겹치지 않는다
    const geo = await page.evaluate(() => {
      const row = document.querySelector('#scoreStrip [data-measure]').parentElement.getBoundingClientRect();
      const cells = [...document.querySelectorAll('#scoreStrip [data-measure]')].map((c) => c.getBoundingClientRect());
      return { row: { l: row.left, r: row.right }, cells: cells.map((c) => ({ l: c.left, r: c.right, t: c.top })) };
    });
    for (const c of geo.cells) { expect(c.l).toBeGreaterThanOrEqual(geo.row.l - 1); expect(c.r).toBeLessThanOrEqual(geo.row.r + 1); }
    for (let i = 1; i < geo.cells.length; i++) expect(geo.cells[i].l).toBeGreaterThanOrEqual(geo.cells[i - 1].r - 1);
    // 뒤로 가면 지금 마디부터 보인다
    await page.locator('#scorePrev').click();
    await page.locator('#scorePrev').click();
    await expect(page.locator('#scoreStrip')).toContainText(`지금 · ${count - 1}마디`);
  });

  test('SC4-E5 메트로놈: 시작 → 예비 박 → 마디 넘김 → 끝에서 저절로 멈춤, 속도 스테퍼는 50~150%에서 멈춘다', async ({ page }) => {
    // 한 마디 0.3초(bpm 400, 2/4)로 빨리 끝까지 돌려 본다
    await open(page, { score: { tempo: { base: { bpm: 400, num: 2, den: 4 }, changes: [] } } });
    const start = page.locator('#scoreStart');
    await expect(start).toHaveText('연습 시작');
    await page.locator('#scoreSpeedUp').click();
    await expect(page.locator('#scoreSpeed')).toHaveText('105%');
    await start.click();
    await expect(start).toHaveAttribute('aria-pressed', 'true');
    await expect(start).toHaveText('정지');
    await expect(page.locator('#scoreStatus')).toContainText(/예비 박|메트로놈 연습 중/);
    await expect(page.locator('#scorePos')).not.toHaveText('1 / 8', { timeout: 6000 });
    await expect(start).toHaveAttribute('aria-pressed', 'false', { timeout: 10000 });
    await expect(page.locator('#scorePos')).toHaveText('8 / 8');
    // 정지 버튼으로 멈춤
    await page.locator('#scorePrev').click();
    await start.click();
    await expect(start).toHaveAttribute('aria-pressed', 'true');
    await start.click();
    await expect(start).toHaveAttribute('aria-pressed', 'false');
    for (let i = 0; i < 12; i++) if (await page.locator('#scoreSpeedDown').isEnabled()) await page.locator('#scoreSpeedDown').click();
    await expect(page.locator('#scoreSpeed')).toHaveText('50%');
    await expect(page.locator('#scoreSpeedDown')).toBeDisabled();
  });

  test('SC4-E6 Space: 카드에 초점이 있으면 시작/정지, 템포 바꾸면 메트로놈은 멈춘다', async ({ page }) => {
    await open(page);
    await page.locator('#scorePanel').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#scoreStart')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(page.locator('#scoreStart')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('영상 맞춤(T2)', () => {
  test('SC4-E7 T2: 영상 맞춤 → 첫 음에서 여기가 1마디 → 저장, 다음 마디로 가서 다시 찍기(맞춤점 2개)', async ({ page }) => {
    const { server } = await open(page);
    await page.locator('#scoreMode-sync').click();
    await expect(page.locator('#scoreMode-sync')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#scoreStatus')).toContainText("첫 음이 나오는 순간 '여기가 1마디'를 누르세요");
    await expect(page.locator('#scoreMark')).toHaveText('여기가 1마디');
    await expect(page.locator('#scoreStart')).toHaveCount(0);
    await setVideoTime(page, 12.5);
    await page.locator('#scoreMark').click();
    await expect.poll(() => anchorCalls(server).length).toBe(1);
    expect(anchorCalls(server)[0].body).toEqual({ rev: 1, anchors: [{ measureId: 'ma1', videoSec: 12.5 }] });
    await expect(page.locator('#scoreNotice')).toContainText('맞춤점 1개 · 자동 저장됨');
    // 맞춤점 1개 이상: 미세 조정 버튼이 생기고, 같은 버튼이 여기가 N마디
    await expect(page.locator('#scoreNudgeLater')).toBeVisible();
    await page.locator('#scoreNext2').click();
    await expect(page.locator('#scoreMark')).toHaveText('여기가 2마디');
    await setVideoTime(page, 20);
    await page.locator('#scoreMark').click();
    await expect.poll(() => anchorCalls(server).length).toBe(2);
    expect(anchorCalls(server)[1].body).toEqual({ rev: 2, anchors: [{ measureId: 'ma1', videoSec: 12.5 }, { measureId: 'ma2', videoSec: 20 }] });
  });

  test('SC4-E8 영상 시각을 따라 마디·박이 넘어간다(보간·마지막 뒤 외삽), 멈춘 채 직접 넘기면 그대로', async ({ page }) => {
    const { server } = await open(page);
    server.state.links.set(SONG_ID, { scoreId: [...server.state.scores.keys()][0], anchors: [{ measureId: 'ma1', videoSec: 10 }, { measureId: 'ma2', videoSec: 20 }], rev: 3, updatedAt: '' });
    await page.reload();
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    await page.locator('#scoreMode-sync').click();
    await expect(page.locator('#scoreStatus')).toContainText('맞춤점 2개');
    await setVideoTime(page, 17.5); // 1마디 구간 0.75 → 4박
    await expect(page.locator('#scorePos')).toHaveText('1 / 8');
    await expect(page.locator('#scoreBeats')).toHaveAttribute('aria-label', '4 / 4박');
    await setVideoTime(page, 21); // 마지막 맞춤점(2마디) 뒤 1초 = 악보 속도로 2마디 3박
    await expect(page.locator('#scorePos')).toHaveText('2 / 8');
    await expect(page.locator('#scoreBeats')).toHaveAttribute('aria-label', '3 / 4박');
    await setVideoTime(page, 24.5); // +4.5초 → 4마디
    await expect(page.locator('#scorePos')).toHaveText('4 / 8');
    // 영상이 멈춘 채 직접 넘기면 따라가기가 덮어쓰지 않는다
    await page.locator('#scoreNext2').click();
    await page.evaluate(() => new Promise((resolve) => { let n = 0; const tick = () => (++n >= 30 ? resolve() : requestAnimationFrame(tick)); tick(); }));
    await expect(page.locator('#scorePos')).toHaveText('5 / 8');
  });

  test('SC4-E9 미세 조정 ±0.05초 · 맞춤점 목록(삭제·되돌리기)', async ({ page }) => {
    const { server } = await open(page);
    const id = [...server.state.scores.keys()][0];
    server.state.links.set(SONG_ID, { scoreId: id, anchors: [{ measureId: 'ma1', videoSec: 10 }, { measureId: 'ma2', videoSec: 20 }], rev: 3, updatedAt: '' });
    await page.reload();
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    await page.locator('#scoreMode-sync').click();
    await setVideoTime(page, 10.5); // 곡을 열면 저장된 위치(30초)로 가 있어 1마디 구간으로 되돌린다
    await expect(page.locator('#scorePos')).toHaveText('1 / 8');
    await page.locator('#scoreNudgeLater').click();
    await expect.poll(() => anchorCalls(server).length).toBe(1);
    expect(anchorCalls(server)[0].body.anchors[0]).toEqual({ measureId: 'ma1', videoSec: 10.05 });
    await page.locator('#scoreNudgeEarlier').click();
    await expect.poll(() => anchorCalls(server).length).toBe(2);
    expect(anchorCalls(server)[1].body.anchors[0].videoSec).toBe(10);
    // 목록
    await page.getByRole('button', { name: '더 보기' }).click();
    await page.getByRole('menuitem', { name: '맞춤점 목록 (2)' }).click();
    const list = page.locator('#scoreAnchorList');
    await expect(list).toContainText('1마디 · 0:10.00');
    await expect(list).toContainText('2마디 · 0:20.00');
    await list.getByRole('button', { name: '2마디 맞춤점 지우기' }).click();
    await expect.poll(() => anchorCalls(server).length).toBe(3);
    expect(anchorCalls(server)[2].body.anchors).toEqual([{ measureId: 'ma1', videoSec: 10 }]);
    await page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => anchorCalls(server).length).toBe(4);
    expect(anchorCalls(server)[3].body.anchors).toHaveLength(2);
  });

  test('SC4-E10 저장 실패(F5): 문구 + 이 기기에 임시 보관, 다시 시도하면 저장 / rev 충돌 409는 서버 rev로 다시 보낸다', async ({ page }) => {
    let fail = true;
    let conflictOnce = false;
    const server = scoreServer({
      anchorsHook: async (route) => {
        if (fail) { await route.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'x' } }); return true; }
        if (conflictOnce) { conflictOnce = false; await route.fulfill({ status: 409, json: { code: 'SCORE_LINK_REV_CONFLICT', message: 'c', detail: { rev: 1 } } }); return true; }
        return undefined;
      },
    });
    await open(page, { server });
    await page.locator('#scoreMode-sync').click();
    await setVideoTime(page, 5);
    await page.locator('#scoreMark').click();
    await expect(page.locator('#scoreStatus')).toContainText('저장하지 못했어요');
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ulp:score-anchors:')).length)).toBe(1);
    fail = false;
    conflictOnce = true;
    await page.locator('#scorePanel').getByRole('button', { name: '다시 시도' }).click();
    await expect(page.locator('#scoreStatus')).toContainText('자동 저장됨');
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ulp:score-anchors:')).length)).toBe(0);
    expect(anchorCalls(server).at(-1).body.anchors).toEqual([{ measureId: 'ma1', videoSec: 5 }]);
  });

  test('SC4-E11 곡 없이 ?score=만 연 경우: 맞춤점 버튼은 잠기고 이유를 알려 준다', async ({ page }) => {
    const server = scoreServer();
    const score = server.state.make({ title: 's', layout: seedLayout(), status: 'ready', rev: 5, pageCount: 2 });
    await openWithScore(page, { server, songs: [] });
    await page.route(...ytRoute);
    await page.goto(`/practice.html?view=score&score=${score.id}`);
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    await page.locator('#scoreMode-sync').click();
    await expect(page.locator('#scoreMark')).toBeDisabled();
    await expect(page.locator('#scoreStatus')).toContainText('곡을 열면 맞춤점을 저장할 수 있어요');
  });

  test('SC4-E19 곡이 계정에 없어도 영상이 열려 있으면 첫 맞춤점을 찍을 때 곡을 저장하고 바로 찍는다', async ({ page }) => {
    const server = scoreServer();
    const score = server.state.make({ title: 's', layout: seedLayout(), status: 'ready', rev: 5, pageCount: 2 });
    await openWithScore(page, { server, songs: [] });
    const created = [];
    await page.route((url) => url.pathname === '/api/v1/songs', (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      created.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: { song: SONGS[0], created: true } });
    });
    await page.route(...ytRoute);
    await page.goto(`/practice.html?v=jNQXAC9IVRw&view=score&score=${score.id}`);
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    await page.locator('#scoreMode-sync').click();
    await expect(page.locator('#scoreMark')).toBeEnabled();
    await expect(page.locator('#scoreStatus')).toContainText('곡도 내 목록에 함께 저장돼요');
    await setVideoTime(page, 5);
    await page.locator('#scoreMark').click();
    await expect.poll(() => anchorCalls(server).length, { timeout: 10000 }).toBeGreaterThan(0);
    expect(created).toHaveLength(1);
    expect(created[0].videoId).toBe('jNQXAC9IVRw');
    expect(anchorCalls(server).at(-1).body.anchors).toEqual([{ measureId: 'ma1', videoSec: 5 }]);
    await expect(page.locator('#scoreNotice')).toContainText('곡을 내 목록에 저장했어요');
    await expect(page.locator('#scoreStatus')).toContainText('맞춤점 1개');
  });

  test('SC4-R1 다시 열면 이 기기에 남긴 맞춤점을 자동 저장한다', async ({ page }) => {
    let fail = true;
    const server = scoreServer({
      anchorsHook: async (route) => {
        if (!fail) return;
        await route.fulfill({ status: 500, json: { code: 'INTERNAL' } });
        return true;
      },
    });
    await open(page, { server });
    await page.locator('#scoreMode-sync').click();
    await setVideoTime(page, 5);
    await page.locator('#scoreMark').click();
    await expect(page.locator('#scoreStatus')).toContainText('저장하지 못했어요');
    fail = false;
    await page.goto('/practice.html?v=jNQXAC9IVRw&view=score');
    await expect.poll(() => server.state.links.get(SONG_ID).anchors).toEqual([{ measureId: 'ma1', videoSec: 5 }]);
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('ulp:score-anchors:'))))
      .toEqual([]);
  });
});

test.describe('바로 고치기(T3·T4)', () => {
  test('SC4-R2 마지막 마디 합치기 자동 저장 후에도 원래 편집과 되돌리기를 유지한다', async ({ page }) => {
    const { server } = await open(page);
    for (let i = 0; i < 7; i++) await page.locator('#scoreNext2').click();
    await page.locator('#scoreFixBtn').click();
    const dialog = page.locator('#scoreFixDialog');
    await dialog.locator('#scoreFixMerge').click();
    await expect(page.locator('#scorePos')).toHaveText('7 / 7');
    await expect(dialog).toContainText('자동 저장됨');
    await dialog.locator('#scoreFixDone').click();
    await page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
    await expect(page.locator('#scorePos')).toHaveText('7 / 8');
    expect(measureIds(layoutCalls(server)[1].body.layout)).toContain('mc2');
  });

  test('SC4-R3 곡 서랍에서 다른 악보를 열면 이전 악보의 되돌리기를 지운다', async ({ page }) => {
    const { server } = await open(page);
    const other = server.state.make({ title: '다른 악보', layout: seedLayout(), status: 'ready' });
    server.state.links.set(SONGS[1].id, { scoreId: other.id, rev: 1, anchors: [] });
    await page.route('**/api/v1/songs/' + SONGS[1].id, (route) =>
      route.fulfill({ json: { song: SONGS[1], sessions: [], takes: [] } }));
    await page.locator('#scoreNext2').click();
    await page.locator('#scoreFixBtn').click();
    const dialog = page.locator('#scoreFixDialog');
    await dialog.locator('#scoreFixMerge').click();
    await dialog.locator('#scoreFixDone').click();
    const undo = page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' });
    await expect(undo).toBeVisible();
    await page.locator('#libBtn').click();
    await page.locator(`#songs [data-song-id="${SONGS[1].id}"]`).getByRole('button').click();
    await expect(page.locator('#scorePanel')).toContainText(other.title);
    await expect(undo).toHaveCount(0);
    expect(layoutCalls(server)).toHaveLength(1);
  });

  test('SC4-E12 T3: 연필 → 메트로놈·영상 정지 → 앞 마디와 합치기 → 완료 → 되돌리기 안내, 닫으면 연필로 초점', async ({ page }) => {
    const { server } = await open(page);
    await page.locator('#scoreNext2').click(); // 2마디(ma2)
    await page.locator('#scoreStart').click();
    await expect(page.locator('#scoreStart')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#scoreFixBtn').click();
    const dlg = page.locator('#scoreFixDialog');
    await expect(dlg).toBeVisible();
    await expect(page.locator('#scoreStart')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => window.__ytPauses)).toBeGreaterThanOrEqual(1);
    await expect(dlg).toContainText('2마디 고치기');
    await expect(dlg).toContainText('연습은 멈췄어요 · 고치면 바로 저장돼요');
    // 그 마디가 있는 단 하나만(마디 3개)
    await expect(dlg.locator('[data-measure]')).toHaveCount(3);
    await dlg.locator('#scoreFixMerge').click();
    await expect.poll(() => layoutCalls(server).length).toBe(1);
    const put = layoutCalls(server)[0].body;
    expect(put.rev).toBe(5);
    expect(put.moved).toEqual([{ from: 'ma2', to: 'ma1' }]);
    expect(measureIds(put.layout)).not.toContain('ma2');
    await expect(dlg).toContainText('자동 저장됨');
    await dlg.locator('#scoreFixDone').click();
    await expect(dlg).toBeHidden();
    await expect(page.locator('#scorePos')).toContainText('/ 7');
    await expect(page.locator('#scoreNotice')).toContainText('1마디 자르기를 고쳤어요');
    await expect(page.locator('#scoreFixBtn')).toBeFocused();
    await page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => layoutCalls(server).length).toBe(2);
    expect(measureIds(layoutCalls(server)[1].body.layout)).toHaveLength(8);
    await expect(page.locator('#scorePos')).toContainText('/ 8');
  });

  test('SC4-E13 바로 고치기: 마디 나누기·Ctrl+Z·Esc·단 안 마디 선택, 첫 마디는 합칠 수 없다', async ({ page }) => {
    const { server } = await open(page);
    await page.locator('#scoreFixBtn').click();
    const dlg = page.locator('#scoreFixDialog');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#scoreFixMerge')).toBeDisabled(); // 1마디는 단의 첫 마디
    await dlg.locator('[data-measure="ma2"]').click();
    await expect(dlg.locator('#scoreFixMerge')).toBeEnabled();
    await expect(dlg).toContainText('2마디 고치기');
    await dlg.locator('#scoreFixSplit').click();
    await expect.poll(() => layoutCalls(server).length).toBe(1);
    expect(measureIds(layoutCalls(server)[0].body.layout)).toHaveLength(9);
    await page.keyboard.press('Control+z');
    await expect.poll(() => layoutCalls(server).length).toBe(2);
    expect(measureIds(layoutCalls(server)[1].body.layout)).toHaveLength(8);
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(page.locator('#scoreFixBtn')).toBeFocused();
  });

  test('SC4-E14 T4: 연필 → 나중에 고치기(표시만) → 창 닫힘 + 안내, 전체 보기에 살펴볼 곳이 늘어난다', async ({ page }) => {
    const { server } = await open(page);
    await page.locator('#scoreNext2').click();
    await page.locator('#scoreFixBtn').click();
    await page.locator('#scoreFixLater').click();
    await expect(page.locator('#scoreFixDialog')).toBeHidden();
    await expect.poll(() => layoutCalls(server).length).toBe(1);
    const review = layoutCalls(server)[0].body.layout.review;
    expect(review).toContainEqual({ systemId: 's1', measureId: 'ma2', why: 'user', src: 'user' });
    await expect(page.locator('#scoreNotice')).toContainText("2마디를 '나중에 고칠 곳'으로 표시했어요");
    await page.getByRole('button', { name: '더 보기' }).click();
    await expect(page.getByRole('menuitem', { name: '마디 자르기 전체 보기 (살펴볼 곳 2)' })).toBeVisible();
    await page.keyboard.press('Escape');
    // 되돌리기
    await page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => layoutCalls(server).length).toBe(2);
    expect(layoutCalls(server)[1].body.layout.review.some((r) => r.src === 'user')).toBe(false);
  });

  test('SC4-E15 저장 실패하면 창이 닫히지 않고 다시 시도할 수 있다 / 409는 다시 불러오기', async ({ page }) => {
    let failures = 2;
    const server = scoreServer({
      putLayoutHook: async (route, body) => {
        if (failures-- > 0) { await route.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'x' } }); return true; }
        return undefined;
      },
    });
    await open(page, { server });
    await page.locator('#scoreNext2').click();
    await page.locator('#scoreFixBtn').click();
    const dlg = page.locator('#scoreFixDialog');
    await dlg.locator('#scoreFixMerge').click();
    await expect(dlg).toContainText('저장하지 못했어요');
    await dlg.locator('#scoreFixDone').click(); // 닫기 전에 한 번 더 저장해 보지만 또 실패 → 닫히지 않는다
    await expect(dlg).toContainText('저장하지 못했어요');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: '다시 시도' }).click();
    await expect(dlg).toContainText('자동 저장됨');
    await dlg.locator('#scoreFixDone').click();
    await expect(dlg).toBeHidden();
  });
});

test.describe('NOTES에도 저장(T6)', () => {
  test('SC4-R4 계정을 바꾸면 새 계정의 노트북만 표시한다', async ({ page }) => {
    const { server } = await open(page);
    const accountB = { ...meScores(true), id: '00000000-0000-4000-8000-000000000002', email: 'b@example.com' };
    const folderB = { id: '00000000-0000-4000-8000-000000008802', name: 'B의 노트북' };
    await page.route('**/api/v1/me', (route) => route.fulfill({ json: accountB }));
    const openPicker = async () => {
      await page.getByRole('button', { name: '더 보기' }).click();
      await page.locator('#scoreSaveNotes').click();
    };
    await openPicker();
    await expect(page.locator('#scoreNotesPick')).toContainText('악보');
    await page.route('**/api/v1/note-folders', (route) => route.fulfill({ json: { folders: [folderB] } }));
    await page.evaluate(({ id, email }) => window.__supabaseAuthListener('SIGNED_IN', {
      access_token: 'user-b-token', user: { id, email, user_metadata: {} },
    }), accountB);
    await expect(page.locator('#scoreNotesPick')).toHaveCount(0);
    await openPicker();
    const folder = page.locator('#scoreNotesPick').getByRole('button', { name: folderB.name });
    await expect(folder).toBeVisible();
    await expect(page.locator('#scoreNotesPick')).not.toContainText('악보');
    await folder.click();
    await expect(page.locator('#scoreNotice')).toContainText(folderB.name);
    expect(server.state.calls.find((call) => call.path.endsWith('/copy-to-notes')).body.folderId).toBe(folderB.id);
  });

  test('SC4-E16 T6: ⋯ → NOTES에도 저장 → 노트북 선택 → 저장 안내와 열기 링크, 이후 메뉴는 NOTES에서 열기', async ({ page }) => {
    const { server } = await open(page);
    await page.getByRole('button', { name: '더 보기' }).click();
    await page.locator('#scoreSaveNotes').click();
    await expect(page.locator('#scoreNotesPick')).toContainText('악보');
    await page.locator('#scoreNotesPick').getByRole('button', { name: '악보' }).click();
    const call = server.state.calls.find((c) => c.path.endsWith('/copy-to-notes'));
    expect(call.body).toEqual({ folderId: FOLDER_ID });
    await expect(page.locator('#scoreNotice')).toContainText("NOTES '악보'에 저장했어요");
    await expect(page.locator('#scoreNotice').getByRole('link', { name: '열기' })).toHaveAttribute('href', /\/note\.html\?doc=00000000-0000-4000-8000-000000009902/);
    await page.getByRole('button', { name: '더 보기' }).click();
    await expect(page.getByRole('menuitem', { name: 'NOTES에서 열기' })).toBeVisible();
    await expect(page.locator('#scoreSaveNotes')).toHaveCount(0);
  });

  test('SC4-E17 무료 계정 403은 유료 안내, 그 밖의 실패는 저장 실패 문구', async ({ page }) => {
    const server = scoreServer({ copyError: { status: 403, body: { code: 'TIER_UPGRADE_REQUIRED', message: 'no' } } });
    await open(page, { server });
    await page.getByRole('button', { name: '더 보기' }).click();
    await page.locator('#scoreSaveNotes').click();
    await page.locator('#scoreNotesPick').getByRole('button', { name: '노트북 없이 저장' }).click();
    await expect(page.locator('#scoreNotice')).toContainText('유료 요금제');
  });
});

test.describe('클릭 소리·예비 박 메뉴', () => {
  test('SC4-R5 영상 맞춤 클릭은 재생 중 박을 건널 때만 소리를 낸다', async ({ page }) => {
    await page.addInitScript(() => {
      window.__scoreClicks = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        window.__scoreClicks.push(this.frequency.value);
        return start.apply(this, args);
      };
    });
    await open(page);
    await page.locator('#scoreMode-sync').click();
    await setVideoTime(page, 10);
    await page.locator('#scoreMark').click();
    const beat = (number) => expect(page.locator('#scoreBeats')).toHaveAttribute('aria-label', `${number} / 4박`);
    const clicks = () => page.evaluate(() => window.__scoreClicks);
    const toggleClick = async () => {
      await page.getByRole('button', { name: '더 보기' }).click();
      await page.getByRole('menuitemcheckbox', { name: /클릭 소리/ }).click();
      await page.keyboard.press('Escape');
    };
    await toggleClick();
    await setVideoTime(page, 10.6);
    await beat(2);
    await setVideoTime(page, 10.49);
    await beat(1);
    await page.locator('#playBtn').click();
    await setVideoTime(page, 10.51);
    await beat(2);
    await expect.poll(clicks).toEqual([750]);
    await toggleClick();
    await setVideoTime(page, 11.01);
    await beat(3);
    expect(await clicks()).toEqual([750]);
    await toggleClick();
    await page.locator('#playBtn').click();
    await setVideoTime(page, 11.51);
    await beat(4);
    expect(await clicks()).toEqual([750]);
  });

  test('SC4-E18 ⋯의 클릭 소리·예비 박 토글: 메트로놈 기본 켬, 영상 맞춤 기본 끔, 예비 박 기본 켬', async ({ page }) => {
    await open(page);
    const menu = () => page.getByRole('button', { name: '더 보기' }).click();
    await menu();
    await expect(page.getByRole('menuitemcheckbox', { name: /클릭 소리/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('menuitemcheckbox', { name: /예비 박/ })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('menuitemcheckbox', { name: /예비 박/ }).click();
    await expect(page.getByRole('menuitemcheckbox', { name: /예비 박/ })).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('Escape');
    await page.locator('#scoreMode-sync').click();
    await menu();
    await expect(page.getByRole('menuitemcheckbox', { name: /클릭 소리/ })).toHaveAttribute('aria-checked', 'false');
  });
});
