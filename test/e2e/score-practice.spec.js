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
/** 계기판의 지금 마디/전체 마디 */
const at = (page, n, total = 8) => expect(page.locator('#scoreMeasureCell b')).toHaveText(`${n}/${total}`);
/** 메트로놈 조작줄의 이전·다음 마디로 n마디까지 간다 */
async function goMeasure(page, n) {
  for (let i = 0; i < 12; i++) {
    const now = Number.parseInt(await page.locator('#scoreMeasureCell b').innerText(), 10);
    if (now === n) return;
    await page.locator(now < n ? '#scoreNext2' : '#scorePrev').click();
    await at(page, now + (now < n ? 1 : -1));
  }
  throw new Error('measure not found: ' + n);
}
/** 플레이어 ⋯의 `구간 반복` 상태를 읽고 메뉴를 닫는다 */
async function loopMenu(page) {
  await page.locator('#playerMoreBtn').click();
  const item = page.locator('#loopBtn');
  const state = { checked: await item.getAttribute('aria-checked'), disabled: await item.isDisabled() };
  await page.keyboard.press('Escape');
  return state;
}
const closeSheet = (page, id) => page.locator(id).getByRole('button', { name: '닫기' }).click();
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

  test('SC4-E2 넓은 폭: 왼쪽 악보, 오른쪽 영상 / 좁은 폭: 영상 → 악보 → 계기판 → 조작줄 순', async ({ page }) => {
    await open(page, { width: 1280 });
    const box = async (sel) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
    const score = await box('#scorePanel');
    const video = await box('#videoBox');
    expect(score.x).toBeLessThan(video.x);
    expect(Math.round(video.w)).toBeGreaterThanOrEqual(370);
    await page.setViewportSize({ width: 768, height: 900 });
    // 계기판은 폭이 바뀌면 오른쪽 칸에서 악보 아래로 옮겨 그려진다
    await expect.poll(() => page.evaluate(() => {
      const tops = ['videoBox', 'scorePanel', 'scoreCells', 'playerTransport'].map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? 0);
      return tops.every((top, k) => top > (tops[k - 1] ?? 0));
    })).toBe(true);
  });

  test('SC4-E3 PLAYER 곡 목록에서 URL 열기', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server, songs: SONGS });
    await page.route(...ytRoute);
    await page.goto('/practice.html');
    await expect(page.locator('#playerViewBar')).toHaveCount(0);
    await expect(page.locator('#playerHeader #urlInput')).toHaveCount(0);
    await page.locator('#libBtn').click();
    await expect(page.locator('#urlForm button')).toBeVisible();
    const input = page.locator('#urlInput');
    const css = await input.evaluate((el) => { const c = getComputedStyle(el); return { r: c.borderTopLeftRadius, f: c.fontSize, h: el.getBoundingClientRect().height }; });
    expect(css).toEqual({ r: '3px', f: '16px', h: 48 });
    await input.fill('https://youtu.be/jNQXAC9IVRw');
    await input.press('Enter');
    await expect(page.locator('iframe#player[data-stub]')).toBeAttached();
    await expect(input).toBeHidden();
  });

  test('UR2P-03 영상을 연 상태: 곡 제목 행·분류 버튼 보임, #libBtn은 #playerHeader 안', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server, songs: SONGS });
    await page.route(...ytRoute);
    await page.goto('/practice.html');
    await page.locator('#libBtn').click();
    await page.locator('#urlInput').fill('https://youtu.be/jNQXAC9IVRw');
    await page.locator('#urlInput').press('Enter');
    await expect(page.locator('#playerHeader #libBtn')).toBeVisible();
    await expect(page.locator('#playerHeader #songTitleBtn')).toBeVisible();
    await page.locator('#playerMoreBtn').click();
    await expect(page.locator('#songCatBtn')).toBeVisible();
  });
});

test.describe('악보 연습 본문', () => {
  test('SC4-E4 악보: 지금 마디와 다음 마디 두 개, 다음 마디를 누르면 이동, 마지막 마디에는 다음 칸이 없다', async ({ page }) => {
    await open(page);
    const cells = page.locator('#scoreStrip [data-measure]');
    await at(page, 1);
    await expect(page.locator('#scoreNow')).toHaveAttribute('aria-current', 'true');
    await expect(cells).toHaveCount(2);
    await expect(page.locator('#scoreStrip')).toContainText('지금');
    await expect(page.locator('#scoreStrip')).toContainText('다음');
    await expect(page.locator('#scorePrev')).toBeDisabled();
    await cells.nth(1).click();
    await at(page, 2);
    await goMeasure(page, 8);
    await expect(cells).toHaveCount(1);
    await expect(page.locator('#scoreNext2')).toBeDisabled();
    await expect(page.locator('#scoreBeats')).toHaveAttribute('aria-label', /박/);
  });

  test('DC3-E1 이전·다음은 한 마디씩, 두 마디는 틈 없이 악보 안에 놓인다', async ({ page }) => {
    await open(page, { width: 1280 });
    await page.locator('#scoreNext2').click();
    await at(page, 2);
    await expect(page.locator('#scoreBeatPos')).toHaveText('2.1');
    const geo = await page.evaluate(() => {
      const row = document.querySelector('#scoreStrip').getBoundingClientRect();
      const cells = [...document.querySelectorAll('#scoreStrip [data-measure]')].map((c) => c.getBoundingClientRect());
      return { l: row.left, r: row.right, cells: cells.map((c) => ({ l: c.left, r: c.right })) };
    });
    expect(geo.cells).toHaveLength(2);
    for (const c of geo.cells) { expect(c.l).toBeGreaterThanOrEqual(geo.l - 1); expect(c.r).toBeLessThanOrEqual(geo.r + 1); }
    expect(Math.abs(geo.cells[1].l - geo.cells[0].r)).toBeLessThanOrEqual(1);
    await page.locator('#scorePrev').click();
    await at(page, 1);
  });

  test('SC4-E5 SC-6 ▶ 메트로놈: 예비 박 → 마디 넘김 → 끝에서 저절로 멈춤, 속도는 BPM(기본 대비 25~300%)', async ({ page }) => {
    // 한 마디 0.3초(bpm 400, 2/4)로 빨리 끝까지 돌려 본다
    await open(page, { score: { tempo: { base: { bpm: 400, num: 2, den: 4 }, changes: [] } } });
    const play = page.locator('#playBtn');
    await expect(play).toHaveAttribute('aria-label', '연습 시작');
    await expect(page.locator('#scoreBpmCell b')).toHaveText('400');
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await expect(play).toHaveAttribute('aria-label', '정지');
    await expect(page.locator('#scoreStatus')).toContainText(/예비 박|메트로놈 연습 중 · 400 BPM/);
    await expect(play).toHaveAttribute('aria-pressed', 'false', { timeout: 10000 });
    await at(page, 8);
    // |< : 구간이 없으면 1마디로
    await page.locator('#startBtn').click();
    await at(page, 1);
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    // 5 단위 조절은 템포 창에 있다. 저장하는 악보 템포와 별개다
    await page.locator('#scoreTempoBtn').click();
    await expect(page.locator('#scoreBpmUp')).toBeDisabled(); // BPM 상한 400
    await page.locator('#scoreBpmDown').click();
    await expect(page.locator('#scoreBpm')).toHaveText('395');
    await expect(page.locator('#scoreBpmCell b')).toHaveText('395');
    for (let n = 0; n < 80 && await page.locator('#scoreBpmDown').isEnabled(); n++) await page.locator('#scoreBpmDown').click();
    await expect(page.locator('#scoreBpm')).toHaveText('100'); // 400의 25%
    await page.locator('#scoreBpm').click(); // 누르면 원래 BPM
    await expect(page.locator('#scoreBpmCell b')).toHaveText('400');
    await expect(page.locator('#scoreTempoBtn')).toContainText('400');
  });

  test('DC3-E2 BPM 칸: 60 → 80 → 100 → 120 → 60으로 돈다', async ({ page }) => {
    await open(page); // 악보 120
    const bpm = page.locator('#scoreBpmCell b');
    for (const value of ['120', '60', '80', '100', '120']) {
      await expect(bpm).toHaveText(value);
      await page.locator('#scoreBpmCell').click();
    }
  });

  test('SC4-E6 Space: 카드에 초점이 있으면 시작/정지(두 번 토글되지 않는다)', async ({ page }) => {
    await open(page);
    await page.locator('#scorePanel').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'false');
  });

  test('SC6-E1 마디 구간 시트: 시작·끝을 정하면 바로 반복, 끝 마디 뒤에 시작 마디로 돌아가고 횟수가 오른다, |<는 구간 처음, 지우면 반복 꺼짐', async ({ page }) => {
    await open(page, { score: { tempo: { base: { bpm: 400, num: 2, den: 4 }, changes: [] } } });
    expect(await loopMenu(page)).toEqual({ checked: 'false', disabled: true });
    await expect(page.locator('#btnWaitTimer')).toHaveCount(0);
    await expect(page.locator('#nextSectionBtn')).toBeDisabled(); // 저장한 구간이 없다
    await expect(page.locator('#scoreSection')).toContainText('곡 전체');
    await goMeasure(page, 2);
    await page.locator('#scoreMeasureCell').click();
    const sheet = page.locator('#scoreSectionSheet');
    await page.locator('#scoreSetA').click();
    await expect(sheet.locator('[data-section="loop"]')).toHaveCount(0);
    await page.locator('#scoreSetB').click();
    await page.getByRole('button', { name: '끝 마디 뒤로' }).click();
    await expect(page.locator('#scoreSetA b')).toHaveText('2');
    await expect(page.locator('#scoreSetB b')).toHaveText('3');
    await expect(sheet.locator('[data-section="loop"]')).toHaveAttribute('aria-current', 'true');
    await closeSheet(page, '#scoreSectionSheet');
    await expect(page.locator('#scoreMeasureCell')).toBeFocused();
    await expect(page.locator('#scoreSection')).toContainText('마디 2–3');
    expect(await loopMenu(page)).toEqual({ checked: 'true', disabled: false });
    // 한 마디 0.3초: 2·3마디만 오가고 반복 횟수가 오른다
    await expect(page.locator('#scoreLoopCount b')).toHaveText('×0');
    await page.locator('#playBtn').click();
    await expect.poll(async () => {
      expect([2, 3]).toContain(Number.parseInt(await page.locator('#scoreMeasureCell b').innerText(), 10));
      return Number((await page.locator('#scoreLoopCount b').innerText()).slice(1));
    }, { timeout: 8000, intervals: [50] }).toBeGreaterThanOrEqual(2);
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'true'); // 끝까지 가서 멈추지 않는다
    await page.locator('#playBtn').click();
    await page.locator('#startBtn').click();
    await at(page, 2);
    // `곡 전체`는 반복만 끄고 구간은 남긴다. `지금 구간`은 시작 마디로 가서 다시 반복한다
    await page.locator('#scoreSection').click();
    await sheet.locator('[data-section="all"]').click();
    await expect(sheet).toHaveCount(0);
    expect((await loopMenu(page)).checked).toBe('false');
    await goMeasure(page, 5);
    await page.locator('#scoreSection').click();
    await sheet.locator('[data-section="loop"]').click();
    await at(page, 2);
    expect((await loopMenu(page)).checked).toBe('true');
    // 시작을 끝보다 뒤로 밀 수 없다
    await page.locator('#scoreSection').click();
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '시작 마디 뒤로' }).click();
    await expect(page.locator('#scoreSetA b')).toHaveText('3');
    await page.locator('#scoreLoopClear').click();
    await expect(page.locator('#scoreSetA b')).toHaveText('—');
    await expect(page.locator('#scoreLoopClear')).toBeDisabled();
    await closeSheet(page, '#scoreSectionSheet');
    expect(await loopMenu(page)).toEqual({ checked: 'false', disabled: true });
  });

  test('SC6-E2 키보드: ←→ 한 마디, [ ] 구간, L 반복, R 구간 처음 / 영상 맞춤 모드에서는 영상용 조작줄이 된다', async ({ page }) => {
    await open(page, { width: 1280 });
    await page.locator('#playerMoreBtn').click();
    await page.getByRole('menuitem', { name: '단축키' }).click();
    await expect(page.locator('#kbdHint')).toContainText('←→ 마디');
    await page.keyboard.press('Escape');
    const blur = () => page.evaluate(() => document.activeElement?.blur());
    await blur();
    await page.keyboard.press('ArrowRight');
    await at(page, 2);
    await page.keyboard.press('ArrowLeft');
    await at(page, 1);
    await page.keyboard.press('BracketLeft');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('BracketRight'); // 두 점이 정해지면 바로 반복
    await expect(page.locator('#scoreSection')).toContainText('마디 1–2');
    await page.keyboard.press('KeyL');
    await expect(page.locator('#scoreSection')).toContainText('곡 전체');
    await page.keyboard.press('KeyL');
    await expect(page.locator('#scoreSection')).toContainText('마디 1–2');
    await page.keyboard.press('KeyR');
    await at(page, 1);
    await page.locator('#scoreMode-sync').click();
    await expect(page.locator('#playerTransport #tNow')).toBeVisible();
    await expect(page.locator('#playerTransport #tDur')).toBeVisible();
    await expect(page.locator('#backBtn')).toHaveText('−5');
    await expect(page.locator('#scorePrev')).toHaveCount(0);
    await expect(page.locator('#seekRow')).toHaveCount(0);
  });

  test('DC3-E3 영상 맞춤 계기판: BPM은 악보 BPM × 영상 속도, 마디는 구간 다듬기, 구간 줄은 프리셋', async ({ page }) => {
    await open(page, { width: 1280 });
    await page.locator('#scoreMode-sync').click();
    const bpm = page.locator('#scoreBpmCell b');
    const before = Number(await bpm.innerText());
    expect([120, 90, 60, 30]).toContain(before);
    await page.locator('#scoreBpmCell').click();
    await expect(bpm).not.toHaveText(String(before));
    await page.locator('#scoreMeasureCell').click();
    await expect(page.locator('#loopSheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('#scoreSection').click();
    await expect(page.locator('#presetSheet')).toBeVisible();
  });

  test('DC3-E4 메트로놈 녹음: 시트에 마디 구간과 BPM, ▶를 멈추면 녹음도 끝난다', async ({ page }) => {
    await page.addInitScript(() => {
      class FakeRecorder {
        constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'audio/webm'; }
        start() { this.state = 'recording'; }
        stop() {
          this.state = 'inactive';
          queueMicrotask(() => { this.ondataavailable?.({ data: new Blob(['x'], { type: 'audio/webm' }) }); this.onstop?.(); });
        }
        static isTypeSupported() { return true; }
      }
      window.MediaRecorder = FakeRecorder;
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => new MediaStream() }, configurable: true });
    });
    await open(page, { width: 1280 });
    await page.locator('#playBtn').click();
    await page.locator('#recBtn').click();
    const sheet = page.locator('#recordingSheet');
    await expect(sheet).toContainText('마디 1–8 · ♩ 120');
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Space');
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet).toHaveCount(0);
  });

  test('SC6-E3 ⋯ TAB만 보기: 칸 세로가 줄고, 다시 열어도 유지된다', async ({ page }) => {
    await open(page, { width: 1280 });
    const height = () => page.locator('#scoreNow canvas').evaluate((c) => c.height);
    await expect.poll(height).toBeGreaterThan(1);
    const full = await height();
    await page.getByRole('button', { name: '더 보기' }).click();
    await page.locator('#scoreTabOnly').click();
    await expect.poll(height).toBeLessThan(full);
    await page.reload();
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    await expect.poll(height).toBeLessThan(full);
  });
});

test.describe('영상 맞춤(T2)', () => {
  test('SC4-E7 T2: 영상 맞춤 → 첫 음에서 여기가 1마디 → 저장, 다음 마디로 가서 다시 찍기(맞춤점 2개)', async ({ page }) => {
    const { server } = await open(page);
    await page.locator('#scoreMode-sync').click();
    await expect(page.locator('#scoreMode-sync')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#scoreStatus')).toContainText("첫 음이 나오는 순간 '맞춤점 찍기'를 누르세요");
    await expect(page.locator('#scoreMark')).toHaveAttribute('aria-label', /여기가 1마디/);
    await expect(page.locator('#scoreStart')).toHaveCount(0);
    await setVideoTime(page, 12.5);
    await page.locator('#scoreMark').click();
    await expect.poll(() => anchorCalls(server).length).toBe(1);
    expect(anchorCalls(server)[0].body).toEqual({ rev: 1, anchors: [{ measureId: 'ma1', videoSec: 12.5 }] });
    await expect(page.locator('#scoreNotice')).toContainText('맞춤점 1개 · 자동 저장됨');
    await page.locator('#scoreStrip [data-measure]').nth(1).click();
    await expect(page.locator('#scoreMark')).toHaveAttribute('aria-label', /여기가 2마디/);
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
    await at(page, 1);
    await expect(page.locator('#scoreBeats')).toHaveAttribute('aria-label', '4 / 4박');
    await setVideoTime(page, 21); // 마지막 맞춤점(2마디) 뒤 1초 = 악보 속도로 2마디 3박
    await at(page, 2);
    await expect(page.locator('#scoreBeats')).toHaveAttribute('aria-label', '3 / 4박');
    await setVideoTime(page, 24.5); // +4.5초 → 4마디
    await at(page, 4);
    // 영상이 멈춘 채 직접 넘기면 따라가기가 덮어쓰지 않는다
    await page.locator('#scoreStrip [data-measure]').nth(1).click();
    await page.evaluate(() => new Promise((resolve) => { let n = 0; const tick = () => (++n >= 30 ? resolve() : requestAnimationFrame(tick)); tick(); }));
    await at(page, 5);
  });

  test('SC4-E9 맞춤점 목록: 찍을 마디 이동·±0.05초·삭제·되돌리기', async ({ page }) => {
    const { server } = await open(page);
    const id = [...server.state.scores.keys()][0];
    server.state.links.set(SONG_ID, { scoreId: id, anchors: [{ measureId: 'ma1', videoSec: 10 }, { measureId: 'ma2', videoSec: 20 }], rev: 3, updatedAt: '' });
    await page.reload();
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    await page.locator('#scoreMode-sync').click();
    await setVideoTime(page, 10.5); // 곡을 열면 저장된 위치(30초)로 가 있어 1마디 구간으로 되돌린다
    await at(page, 1);
    await page.locator('#scoreMoreBtn').click();
    await expect(page.locator('#scoreAnchorsBtn')).toContainText('2개');
    await page.locator('#scoreAnchorsBtn').click();
    const list = page.locator('#scoreAnchorList');
    await expect(list.locator('#scorePos')).toHaveText('1 / 8');
    await list.locator('#scoreAnchorNext').click();
    await expect(list.locator('#scorePos')).toHaveText('2 / 8');
    await list.locator('#scoreAnchorPrev').click();
    const first = list.locator('[data-anchor="ma1"]');
    await first.getByRole('button', { name: '0.05초 뒤로' }).click();
    await expect.poll(() => anchorCalls(server).length).toBe(1);
    expect(anchorCalls(server)[0].body.anchors[0]).toEqual({ measureId: 'ma1', videoSec: 10.05 });
    await first.getByRole('button', { name: '0.05초 앞으로' }).click();
    await expect.poll(() => anchorCalls(server).length).toBe(2);
    expect(anchorCalls(server)[1].body.anchors[0].videoSec).toBe(10);
    await expect(list).toContainText('1마디 · 0:10.00');
    await expect(list).toContainText('2마디 · 0:20.00');
    await list.getByRole('button', { name: '2마디 맞춤점 지우기' }).click();
    await expect.poll(() => anchorCalls(server).length).toBe(3);
    expect(anchorCalls(server)[2].body.anchors).toEqual([{ measureId: 'ma1', videoSec: 10 }]);
    await list.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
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
    await goMeasure(page, 8);
    await page.locator('#scoreFixBtn').click();
    const dialog = page.locator('#scoreFixDialog');
    await dialog.locator('#scoreFixMerge').click();
    await at(page, 7, 7);
    await expect(dialog).toContainText('자동 저장됨');
    await dialog.locator('#scoreFixDone').click();
    await page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
    await expect(page.locator('#scoreMeasureCell b')).toContainText('/8');
    expect(measureIds(layoutCalls(server)[1].body.layout)).toContain('mc2');
  });

  test('SC4-R3 곡 서랍에서 다른 악보를 열면 이전 악보의 되돌리기를 지운다', async ({ page }) => {
    const { server } = await open(page);
    const other = server.state.make({ title: '다른 악보', layout: seedLayout(), status: 'ready' });
    server.state.links.set(SONGS[1].id, { scoreId: other.id, rev: 1, anchors: [] });
    await page.route('**/api/v1/songs/' + SONGS[1].id, (route) =>
      route.fulfill({ json: { song: SONGS[1], sessions: [], takes: [] } }));
    await goMeasure(page, 2);
    await page.locator('#scoreFixBtn').click();
    const dialog = page.locator('#scoreFixDialog');
    await dialog.locator('#scoreFixMerge').click();
    await dialog.locator('#scoreFixDone').click();
    const undo = page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' });
    await expect(undo).toBeVisible();
    await page.locator('#libBtn').click();
    await page.locator(`#songs [data-song-id="${SONGS[1].id}"]`).getByRole('button').click();
    await expect(undo).toHaveCount(0);
    await page.locator('#scoreMoreBtn').click();
    await expect(page.locator('#scoreMeta')).toContainText(other.title);
    expect(layoutCalls(server)).toHaveLength(1);
  });

  test('SC4-E12 T3: 연필 → 메트로놈·영상 정지 → 앞 마디와 합치기 → 완료 → 되돌리기 안내, 닫으면 연필로 초점', async ({ page }) => {
    const { server } = await open(page);
    await goMeasure(page, 2); // 2마디(ma2)
    await page.locator('#playBtn').click();
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#scoreFixBtn').click();
    const dlg = page.locator('#scoreFixDialog');
    await expect(dlg).toBeVisible();
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => window.__ytPauses)).toBeGreaterThanOrEqual(1);
    await expect(dlg).toContainText('마디 2 고치기');
    await expect(dlg).toContainText('고친 내용은 바로 저장돼요. 메트로놈과 영상은 멈췄어요.');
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
    await expect(page.locator('#scoreMeasureCell b')).toContainText('/7');
    await expect(page.locator('#scoreNotice')).toContainText('1마디 자르기를 고쳤어요');
    await expect(page.locator('#scoreFixBtn')).toBeFocused();
    await page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => layoutCalls(server).length).toBe(2);
    expect(measureIds(layoutCalls(server)[1].body.layout)).toHaveLength(8);
    await expect(page.locator('#scoreMeasureCell b')).toContainText('/8');
  });

  test('SC4-E13 바로 고치기: 마디 나누기·Ctrl+Z·Esc·단 안 마디 선택, 첫 마디는 합칠 수 없다', async ({ page }) => {
    const { server } = await open(page);
    await page.locator('#scoreFixBtn').click();
    const dlg = page.locator('#scoreFixDialog');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#scoreFixMerge')).toBeDisabled(); // 1마디는 단의 첫 마디
    await dlg.locator('[data-measure="ma2"]').click();
    await expect(dlg.locator('#scoreFixMerge')).toBeEnabled();
    await expect(dlg).toContainText('마디 2 고치기');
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
    await goMeasure(page, 2);
    await page.locator('#scoreFixBtn').click();
    await page.locator('#scoreFixLater').click();
    await expect(page.locator('#scoreFixDialog')).toBeHidden();
    await expect.poll(() => layoutCalls(server).length).toBe(1);
    const review = layoutCalls(server)[0].body.layout.review;
    expect(review).toContainEqual({ systemId: 's1', measureId: 'ma2', why: 'user', src: 'user' });
    await expect(page.locator('#scoreNotice')).toContainText("2마디를 '나중에 고칠 곳'으로 표시했어요");
    await page.getByRole('button', { name: '더 보기' }).click();
    await expect(page.getByRole('link', { name: /마디 자르기 전체 보기.*살펴볼 곳 2/ })).toBeVisible();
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
    await goMeasure(page, 2);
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

test.describe('DC-3b 저장한 마디 구간', () => {
  const SEC = (n, name, startMeasureId, endMeasureId) => ({ id: `00000000-0000-4000-8000-00000000900${n}`, name, startMeasureId, endMeasureId });
  const SAVED = [SEC(1, '인트로', 'ma1', 'ma2'), SEC(2, '솔로', 'mb1', 'mb3')];
  const sectionCalls = (server) => server.state.calls.filter((c) => c.method === 'PUT' && c.path.endsWith('/score/sections'));
  /** 구간이 저장된 곡을 연다. ?score= 없이 곡의 연결을 읽는다 */
  async function openSaved(page, { server = scoreServer(), sections = SAVED, score = {} } = {}) {
    const made = server.state.make({ title: '샘플 악보', layout: seedLayout(), status: 'ready', rev: 5, pageCount: 2, ...score });
    server.state.links.set(SONG_ID, { scoreId: made.id, anchors: [], sections, rev: 3, updatedAt: '' });
    await openWithScore(page, { server, songs: SONGS });
    await page.route(...ytRoute);
    await page.goto('/practice.html?v=jNQXAC9IVRw&view=score');
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    return { server, score: made };
  }
  const sheet = (page) => page.locator('#scoreSectionSheet');
  const row = (page, name) => sheet(page).locator('[data-section]').filter({ hasText: name });

  test('DC3b-E1 지금 마디로 새 구간: 이름 창 → 저장 → 바로 그 구간을 반복, 범위를 바꾸면 덮어쓰기·새로 저장, 삭제', async ({ page }) => {
    const { server, score } = await openSaved(page, { sections: [] });
    await goMeasure(page, 3);
    await page.locator('#scoreMeasureCell').click();
    await expect(page.locator('#scoreSectionNew')).toHaveText('지금 마디로 새 구간');
    await page.locator('#scoreSectionNew').click();
    const input = page.locator('#sectionDialogInput');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('구간 1');
    await expect(page.locator('#sectionDialog')).toContainText('구간 이름 · 마디 3');
    // Esc는 이름 창만 닫는다
    await page.keyboard.press('Escape');
    await expect(input).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    await expect(page.locator('#scoreSectionNew')).toBeFocused();
    await page.locator('#scoreSectionNew').click();
    await input.fill(' 솔로 ');
    await page.locator('#sectionDialogSave').click();
    await expect(input).toHaveCount(0);
    const [first] = sectionCalls(server);
    expect(first.body).toEqual({ scoreId: score.id, scoreRev: 5, rev: 3, sections: [{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), name: '솔로', startMeasureId: 'ma3', endMeasureId: 'ma3' }] });
    await expect(row(page, '솔로')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#scoreSectionUpdate')).toHaveCount(0); // 범위가 같으면 덮어쓸 것이 없다

    await page.getByRole('button', { name: '끝 마디 뒤로' }).click();
    await expect(row(page, '지금 구간')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#scoreSectionNew')).toHaveText('지금 구간 새로 저장');
    await page.locator('#scoreSectionUpdate').click();
    await expect(page.locator('#confirmDialog')).toContainText('마디 3–4');
    await page.locator('#confirmDialogOk').click();
    await expect(row(page, '솔로')).toContainText('마디 3–4');
    await expect(row(page, '지금 구간')).toHaveCount(0);
    expect(sectionCalls(server)[1].body).toMatchObject({ rev: 4, sections: [{ id: first.body.sections[0].id, startMeasureId: 'ma3', endMeasureId: 'mb1' }] });

    await page.locator('#scoreSectionDelete').click();
    await page.locator('#confirmDialogOk').click();
    await expect(row(page, '솔로')).toHaveCount(0);
    await expect(page.locator('#scoreSectionNew')).toBeFocused();
    expect(sectionCalls(server)[2].body.sections).toEqual([]);
    await expect(row(page, '지금 구간')).toBeVisible(); // 반복하던 범위는 남는다
  });

  test('DC3b-E2 >|는 다음 구간으로 돌고, |<는 1초 안에 두 번이면 이전 구간', async ({ page }) => {
    await openSaved(page);
    const next = page.locator('#nextSectionBtn');
    const start = page.locator('#startBtn');
    await page.clock.install();
    await next.click();
    await expect(page.locator('#scoreSection')).toContainText('인트로');
    await at(page, 1);
    await next.click();
    await expect(page.locator('#scoreSection')).toContainText('솔로');
    await expect(page.locator('#scoreSection')).toContainText('마디 4–6');
    await at(page, 4);
    await expect(page.getByText('다음 구간: 솔로')).toBeVisible();
    await page.locator('#scoreNext2').click();
    await start.click();
    await at(page, 4);
    await page.clock.fastForward(1100);
    await start.click();
    await expect(page.locator('#scoreSection')).toContainText('솔로');
    await start.click();
    await expect(page.locator('#scoreSection')).toContainText('인트로');
    await expect(page.getByText('이전 구간: 인트로')).toBeVisible();
    await next.click();
    await next.click();
    await expect(page.locator('#scoreSection')).toContainText('인트로'); // 끝에서 처음으로
  });

  test('DC3b-E3 연습 중 다른 구간으로 넘기면 그 구간 안에서만 친다', async ({ page }) => {
    await openSaved(page, { score: { tempo: { base: { bpm: 400, num: 2, den: 4 }, changes: [] } } });
    await page.locator('#nextSectionBtn').click();
    await page.locator('#playBtn').click();
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'true');
    // 넘긴 뒤 화면에 나온 마디를 모두 모은다
    await page.evaluate(() => {
      window.__bars = [];
      const cell = document.querySelector('#scoreMeasureCell b');
      new MutationObserver(() => window.__bars.push(Number.parseInt(cell.textContent, 10))).observe(cell, { childList: true, characterData: true, subtree: true });
      document.querySelector('#nextSectionBtn').addEventListener('click', () => { window.__bars.length = 0; }, { capture: true });
    });
    await page.locator('#nextSectionBtn').click();
    await expect.poll(async () => Number((await page.locator('#scoreLoopCount b').innerText()).slice(1)), { timeout: 8000 }).toBeGreaterThanOrEqual(2);
    const bars = await page.evaluate(() => window.__bars);
    expect(bars.length).toBeGreaterThan(3);
    expect(bars.filter((n) => n < 4 || n > 6)).toEqual([]);
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'true');
  });

  test('DC3b-E4 저장 충돌: 이름을 남기고 서버 구간을 다시 읽는다. 다시 누르면 둘 다 남는다', async ({ page }) => {
    const { server } = await openSaved(page, { sections: [] });
    await page.locator('#scoreMeasureCell').click();
    await page.locator('#scoreSectionNew').click();
    await page.locator('#sectionDialogInput').fill('엔딩');
    Object.assign(server.state.links.get(SONG_ID), { sections: [SAVED[0]], rev: 9 }); // 다른 기기에서 먼저 저장
    await page.locator('#sectionDialogSave').click();
    await expect(page.locator('#sectionDialogNote')).toContainText('다시 불러왔어요');
    await expect(page.locator('#sectionDialogInput')).toHaveValue('엔딩');
    expect(sectionCalls(server)).toHaveLength(1); // 저절로 다시 보내지 않는다
    await page.locator('#sectionDialogSave').click();
    await expect(page.locator('#sectionDialogInput')).toHaveCount(0);
    expect(server.state.links.get(SONG_ID).sections.map((s) => s.name)).toEqual(['인트로', '엔딩']);
  });

  test('DC3b-E5 저장 실패는 창에 알리고, 응답만 못 받은 저장은 두 번 만들지 않는다', async ({ page }) => {
    let mode = 'fail';
    const server = scoreServer({ sectionsHook: async (route, body, link) => {
      if (mode === 'ok') return undefined;
      if (mode === 'lost') { link.sections = body.sections; link.rev += 1; }
      await route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR', message: 'x' } });
      return true;
    } });
    await openSaved(page, { server, sections: [] });
    await page.locator('#scoreMeasureCell').click();
    await page.locator('#scoreSectionNew').click();
    await page.locator('#sectionDialogSave').click();
    await expect(page.locator('#sectionDialogNote')).toContainText('구간을 저장하지 못했어요');
    mode = 'lost';
    await page.locator('#sectionDialogSave').click();
    await expect(page.locator('#sectionDialogInput')).toHaveCount(0);
    await expect(row(page, '구간 1')).toHaveCount(1);
    mode = 'ok';
    await page.locator('#scoreSectionDelete').click();
    await page.locator('#confirmDialogOk').click();
    await expect(row(page, '구간 1')).toHaveCount(0);
    expect(server.state.links.get(SONG_ID).sections).toEqual([]);
  });

  test('DC3b-E6 구간 저장이 가는 동안 찍은 맞춤점은 새 버전으로 이어서 저장된다', async ({ page }) => {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const server = scoreServer({ sectionsHook: async () => { await held; return undefined; } });
    await openSaved(page, { server, sections: [] });
    await page.locator('#scoreMeasureCell').click();
    await page.locator('#scoreSectionNew').click();
    await page.locator('#sectionDialogSave').click();
    await expect.poll(() => sectionCalls(server).length).toBe(1);
    await page.evaluate(() => { document.querySelector('#scoreMode-sync').click(); window.__ytTime = 12.5; });
    await page.evaluate(() => document.querySelector('#scoreMark').click());
    expect(anchorCalls(server)).toHaveLength(0);
    release();
    await expect.poll(() => anchorCalls(server).length).toBe(1);
    expect(anchorCalls(server)[0].body.rev).toBe(4);
    await expect.poll(() => server.state.links.get(SONG_ID).rev).toBe(5);
    expect(server.state.links.get(SONG_ID)).toMatchObject({ sections: [{ name: '구간 1' }], anchors: [{ measureId: 'ma1', videoSec: 12.5 }] });
  });

  test('DC3b-E7 앞 마디와 합치면 지금 마디와 구간이 합쳐진 마디를 가리킨다', async ({ page }) => {
    await openSaved(page, { sections: [SEC(1, '벌스', 'ma2', 'ma3')] });
    await page.locator('#nextSectionBtn').click();
    await at(page, 2);
    await page.locator('#scoreFixBtn').click();
    await page.locator('#scoreFixMerge').click();
    await expect(page.locator('#scoreFixDialog')).toContainText('마디 1 고치기');
    await at(page, 1, 7);
    await page.locator('#scoreFixDone').click();
    await at(page, 1, 7);
    await expect(page.locator('#scoreSection')).toContainText('벌스');
    await expect(page.locator('#scoreSection')).toContainText('마디 1–2');
    await page.locator('#scoreNotice').getByRole('button', { name: '되돌리기' }).click();
    await at(page, 1, 8);
  });

  test('DC3b-E8 곡이 계정에 없으면 저장하지 않고 이유를 알린다', async ({ page }) => {
    const server = scoreServer();
    const score = server.state.make({ title: '샘플 악보', layout: seedLayout(), status: 'ready', rev: 5, pageCount: 2 });
    await openWithScore(page, { server, songs: [] });
    await page.goto(`/practice.html?view=score&score=${score.id}`);
    await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
    await page.locator('#scoreMeasureCell').click();
    await page.locator('#scoreSectionNew').click({ force: true }); // aria-disabled여도 누르면 이유를 알려 준다
    await expect(page.locator('#scoreSectionError')).toHaveText('곡을 먼저 열어 주세요');
    await expect(page.locator('#sectionDialog')).toHaveCount(0);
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
    await expect(page.getByRole('link', { name: 'NOTES에서 열기' })).toBeVisible();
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
      await page.locator('#scoreClickRow').click();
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
    await expect(page.locator('#scoreClickRow')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#scoreCountInRow')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#scoreCountInRow').click();
    await expect(page.locator('#scoreCountInRow')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    // 조작줄의 `예비 박`·`클릭` 키와 같은 값이다
    await expect(page.locator('#scoreCountInKey')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#scoreClickKey').click();
    await expect(page.locator('#scoreClickKey')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#scoreMode-sync').click();
    await menu();
    await expect(page.locator('#scoreClickRow')).toHaveAttribute('aria-pressed', 'false');
  });
});
