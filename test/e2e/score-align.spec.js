// SC-5 연습 띠 정렬: 단마다 크기·여백이 달라 삐뚤어지던 것을 TAB 맨 아랫줄·줄 간격 기준으로 맞춘다(합성 PDF, 쪽마다 TAB 간격 다름)
'use strict';
const { test, expect } = require('@playwright/test');
const { scoreServer, openWithScore, ytRoute } = require('./support/score');
const { FIXTURES } = require('./support/mock-app');
const SONGS = FIXTURES.longSongs(3);

function pdf(streams) {
  const W = 612, H = 792;
  const NL = String.fromCharCode(10);
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${streams.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${streams.length} >>`];
  streams.forEach((ops, i) => { objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${4 + i * 2} 0 R >>`); objs.push(`<< /Length ${ops.length} >>${NL}stream${NL}${ops}${NL}endstream`); });
  let s = '%PDF-1.4' + NL; const off = [0];
  objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj${NL}${o}${NL}endobj${NL}`; });
  const x = s.length; s += `xref${NL}0 ${off.length}${NL}0000000000 65535 f ${NL}`;
  for (const o of off.slice(1)) s += String(o).padStart(10, '0') + ' 00000 n ' + NL;
  return Buffer.from(s + `trailer${NL}<< /Size ${off.length} /Root 1 0 R >>${NL}startxref${NL}${x}${NL}%%EOF${NL}`, 'latin1');
}
const bars = [40, 170, 300, 430, 560];
let p1 = '0 G 1 w' + String.fromCharCode(10);
for (let i = 0; i < 5; i++) p1 += `40 ${702 - i * 4} m 560 ${702 - i * 4} l S` + String.fromCharCode(10);
for (let i = 0; i < 6; i++) p1 += `40 ${650 - i * 6} m 560 ${650 - i * 6} l S` + String.fromCharCode(10);
for (const x of bars) p1 += `${x} 702 m ${x} 620 l S` + String.fromCharCode(10);
p1 += '0 0 0 rg 100 560 8 8 re f' + String.fromCharCode(10);
let p2 = '0 G 1 w' + String.fromCharCode(10);
for (let i = 0; i < 6; i++) p2 += `40 ${445 - i * 9} m 560 ${445 - i * 9} l S` + String.fromCharCode(10);
for (const x of bars) p2 += `${x} 445 m ${x} 400 l S` + String.fromCharCode(10);
p2 += '0 0 0 rg 300 470 8 8 re f' + String.fromCharCode(10);
const ops = [p1, p2];

const seed = () => {
  const ms = (p) => [0, 1, 2, 3].map((i) => ({ id: `m${p}${i}`, x0: bars[i] / 612, x1: bars[i + 1] / 612 }));
  return { v: 1, nextId: 100, hintDismissed: true, review: [], pages: [
    { page: 1, excluded: false, systems: [{ id: 's1', box: [40 / 612, 0.07, 560 / 612, 0.26], measures: ms('a').slice(0, 2) }] },
    { page: 2, excluded: false, systems: [{ id: 's2', box: [40 / 612, 0.40, 560 / 612, 0.58], measures: ms('b').slice(2) }] },
  ] };
};

test('SC5-A1 예전 악보를 열면 TAB 기준을 다시 재서 저장하고, 크기가 다른 단의 마디도 TAB 아랫줄·크기가 같게 이어 붙는다', async ({ page }) => {
  const server = scoreServer({ pdf: pdf(ops) });
  const score = server.state.make({ title: '정렬', layout: seed(), status: 'ready', rev: 5, pageCount: 2 });
  await openWithScore(page, { server, songs: SONGS });
  await page.route(...ytRoute);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto(`/practice.html?v=jNQXAC9IVRw&view=score&score=${score.id}`);
  await expect(page.locator('#scoreNow canvas[data-state="ready"]')).toBeAttached({ timeout: 20000 });
  await expect.poll(() => server.state.calls.filter((c) => c.method === 'PUT' && c.path.endsWith('/layout')).length, { timeout: 30000 }).toBe(1);
  const put = server.state.calls.find((c) => c.method === 'PUT' && c.path.endsWith('/layout'));
  const tabs = put.body.layout.pages.flatMap((p) => p.systems.map((s) => s.tab));
  expect(tabs).toHaveLength(2);
  expect(tabs[0].g).toBeLessThan(tabs[1].g); // 쪽마다 TAB 줄 간격이 다르다
  expect(put.body.rev).toBe(5);
  expect(put.body.moved ?? []).toEqual([]);
  const read = () => page.evaluate(() => [...document.querySelectorAll('#scoreStrip canvas')].map((c) => {
    const ctx = c.getContext('2d'); const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
    const dark = []; for (let y = 0; y < height; y++) { let n = 0; for (let x = 0; x < width; x++) if (data[(y * width + x) * 4] < 140) n++; if (n > width * 0.8) dark.push(y); }
    return { w: c.width, h: c.height, last: dark[dark.length - 1], lines: dark.length };
  }));
  // 두 마디씩 보이므로 단이 바뀌는 2·3마디를 나란히 놓고 본다. 다시 그려져 맞춰질 때까지 기다린다(고정 시간 대기 금지)
  await page.locator('#scoreNext2').click();
  await expect(page.locator('#scoreMeasureCell b')).toHaveText('2/4');
  await expect.poll(async () => { const r = await read(); return r.length === 2 && r.every((x) => x.lines > 0) && new Set(r.map((x) => x.h)).size === 1 && new Set(r.map((x) => x.last)).size === 1; }, { timeout: 15000 }).toBe(true);
  const rows = await read();
  expect(rows[0].w).not.toBe(rows[1].w); // 줄 간격을 맞추느라 단마다 가로 배율은 다르다
});
