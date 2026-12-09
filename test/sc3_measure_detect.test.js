// test/sc3_measure_detect.test.js
// SC-3: 마디 검출기(frontend/src/lib/score/measureDetect.mts) 회귀. SC-0 정답표(225마디)·캡처 4장과 합성 악보.
// 샘플은 구매 저작물이라 저장소 밖에 둔다(SC_SAMPLES 환경 변수, 기본 C:/seokhunchoi_Ax_Fullstack/_sc0_samples). 없으면 해당 시험은 건너뛴다.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const SAMPLES = process.env.SC_SAMPLES || 'C:/seokhunchoi_Ax_Fullstack/_sc0_samples';
const TRUTH = JSON.parse(fs.readFileSync(path.join(ROOT, '개발산출물/자료/SC-0_재현물/truth_tsuyume.json'), 'utf8'));
const loadDetect = () => import('../frontend/src/lib/score/measureDetect.mts');

/** 합성 쪽: TAB 6줄(+오선 5줄) 위에 마디선을 그린다. gap = TAB 줄 간격(px) */
function synthPage({ width = 1200, height = 900, bars, withStaff = true, gap = 17 }) {
  const gray = new Uint8Array(width * height).fill(245);
  const hline = (y, x0, x1) => { for (let x = x0; x <= x1; x++) { gray[y * width + x] = 20; gray[(y + 1) * width + x] = 20; } };
  const vline = (x, y0, y1) => { for (let y = y0; y <= y1; y++) { gray[y * width + x] = 20; gray[y * width + x + 1] = 20; } };
  const left = bars[0], right = bars[bars.length - 1];
  const tabTop = 500;
  for (let i = 0; i < 6; i++) hline(tabTop + i * gap, left, right);
  const tabBottom = tabTop + 5 * gap;
  let top = tabTop;
  if (withStaff) {
    const sg = 11, staffTop = tabTop - 6 * gap;
    for (let i = 0; i < 5; i++) hline(staffTop + i * sg, left, right);
    top = staffTop;
  }
  for (const x of bars) vline(x, top, tabBottom);
  return { width, height, gray };
}

test('SC3-D1 합성 악보: 마디선 4개 → 마디 3개, 오선 있는 단', async () => {
  const { detectPage } = await loadDetect();
  const res = detectPage(synthPage({ bars: [60, 400, 740, 1100] }));
  assert.equal(res.systems.length, 1);
  assert.equal(res.systems[0].measures.length, 3);
  assert.ok(res.systems[0].staff, '오선을 찾는다');
  assert.ok(res.systems[0].top < res.systems[0].tab.top && res.systems[0].bottom > res.systems[0].tab.bottom);
});

test('SC3-D2 합성 악보: 오선 없는 TAB만 있는 악보도 마디를 센다', async () => {
  const { detectPage } = await loadDetect();
  const res = detectPage(synthPage({ bars: [60, 600, 1100], withStaff: false }));
  assert.equal(res.systems[0].measures.length, 2);
  assert.equal(res.systems[0].staff, null);
});

test('SC3-D3 빈 종이: 단 0개(오류 없이)', async () => {
  const { detectPage } = await loadDetect();
  const res = detectPage({ width: 400, height: 400, gray: new Uint8Array(400 * 400).fill(255) });
  assert.deepEqual(res.systems, []);
});

test('SC3-D4 SC-0 재현물(.mjs)과 같은 결과(포팅 동일성, 합성 3종)', async () => {
  const { detectPage } = await loadDetect();
  const orig = await import(pathToFileURL(path.join(ROOT, '개발산출물/자료/SC-0_재현물/measureDetect.mjs')).href);
  for (const page of [synthPage({ bars: [60, 400, 740, 1100] }), synthPage({ bars: [60, 600, 1100], withStaff: false }), synthPage({ bars: [100, 250, 1000], gap: 14 })]) {
    // 경고 문구만 다르다(제품은 한글을 코드에 두지 않아 코드값을 쓴다): 경고를 뺀 나머지가 같고 경고 개수가 같다
    const strip = (r) => r.systems.map(({ warnings, ...rest }) => rest);
    const mine = detectPage(page), theirs = orig.detectPage(page);
    assert.deepEqual(strip(mine), strip(theirs));
    assert.deepEqual(mine.systems.map((s) => s.warnings.length), theirs.systems.map((s) => s.warnings.length));
  }
});

test('SC3-D7 TAB 6줄에 세로로 쌓인 코드 숫자 열(덮음 85% 이상, 숫자 사이 끊김)은 마디선이 아니다', async () => {
  const { detectPage } = await loadDetect();
  const gap = 17;
  const page = synthPage({ bars: [60, 600, 1100], gap });
  // 600~1100 마디 가운데(x=850)에 6줄 코드: 줄마다 숫자 상자(높이 gap-2, 폭 8). 위 오선에도 같은 x에 코드 기둥(음표 묶음)
  const { width: W, gray } = page;
  const tabTop = 500, staffTop = tabTop - 6 * gap;
  for (let i = 0; i < 6; i++) {
    const cy = tabTop + i * gap;
    for (let y = cy - (gap - 2) / 2; y <= cy + (gap - 2) / 2; y++) for (let x = 846; x < 854; x++) gray[Math.round(y) * W + x] = 20;
  }
  for (let y = staffTop; y <= staffTop + 4 * 11; y++) for (let x = 848; x < 852; x++) gray[y * W + x] = 20;
  const sys = detectPage(page).systems[0];
  assert.equal(sys.measures.length, 2, `마디선 ${JSON.stringify(sys.barXs)}`);
});

// ---- SC-0 실제 샘플(없으면 건너뜀) ----

const pdfPath = path.join(SAMPLES, 'tsuyume_medley.pdf');
test('SC3-D5 SC-0 정답표: 이미지형 PDF 18쪽 마디 225/225·단 103/103', { skip: !fs.existsSync(pdfPath) && 'SC-0 샘플 PDF 없음' }, async () => {
  const { detectPage } = await loadDetect();
  const pdfjs = await import(pathToFileURL(path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), verbosity: 0 }).promise;
  let ok = 0, total = 0, sysOk = 0, sysTotal = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const ol = await page.getOperatorList();
    const raw = await new Promise((r) => page.objs.get(ol.argsArray[ol.fnArray.indexOf(pdfjs.OPS.paintImageXObject)][0], r));
    const ch = raw.data.length / (raw.width * raw.height);
    const gray = new Uint8Array(raw.width * raw.height);
    for (let i = 0; i < gray.length; i++) gray[i] = ch === 1 ? raw.data[i] : (raw.data[i * ch] * 299 + raw.data[i * ch + 1] * 587 + raw.data[i * ch + 2] * 114) / 1000;
    const got = detectPage({ width: raw.width, height: raw.height, gray }).systems.map((s) => s.measures.length);
    const want = TRUTH.pages[n - 1];
    sysTotal += want.length; total += want.reduce((a, b) => a + b, 0);
    if (got.length === want.length) for (let k = 0; k < want.length; k++) if (got[k] === want[k]) { sysOk++; ok += want[k]; }
  }
  assert.equal(total, 225);
  assert.equal(ok, 225, `마디 ${ok}/${total}`);
  assert.equal(sysOk, sysTotal, `단 ${sysOk}/${sysTotal}`);
});

// 브라우저는 쪽을 원본 이미지가 아니라 약 1,700px 캔버스로 다시 그려 검출한다(scoreCut.ts TARGET_WIDTH).
// 다시 표본화한 그림에서도 정답이 같아야 한다(2026-12-10 운영 확인: 1700px에서 6줄 코드 열 2곳을 마디선으로 봐 227마디).
test('SC3-D5b SC-0 정답표: 브라우저 폭(1500·1700·2000px)으로 다시 표본화해도 225/225', { skip: !fs.existsSync(pdfPath) && 'SC-0 샘플 PDF 없음' }, async () => {
  const { detectPage } = await loadDetect();
  const pdfjs = await import(pathToFileURL(path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), verbosity: 0 }).promise;
  const raws = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const ol = await page.getOperatorList();
    const raw = await new Promise((r) => page.objs.get(ol.argsArray[ol.fnArray.indexOf(pdfjs.OPS.paintImageXObject)][0], r));
    const ch = raw.data.length / (raw.width * raw.height);
    const gray = new Uint8Array(raw.width * raw.height);
    for (let i = 0; i < gray.length; i++) gray[i] = ch === 1 ? raw.data[i] : (raw.data[i * ch] * 299 + raw.data[i * ch + 1] * 587 + raw.data[i * ch + 2] * 114) / 1000;
    raws.push({ width: raw.width, height: raw.height, gray });
  }
  for (const target of [1500, 1700, 2000]) {
    const wrong = [];
    let total = 0;
    raws.forEach((img, i) => {
      const got = detectPage(upscale(img, target / img.width)).systems.map((s) => s.measures.length);
      total += got.reduce((a, b) => a + b, 0);
      if (JSON.stringify(got) !== JSON.stringify(TRUTH.pages[i])) wrong.push(`${i + 1}쪽 ${JSON.stringify(got)}`);
    });
    assert.deepEqual(wrong, [], `${target}px: ${wrong.join(' · ')}`);
    assert.equal(total, 225, `${target}px`);
  }
});

function decodePng(buf) {
  const W = buf.readUInt32BE(16), H = buf.readUInt32BE(20), color = buf[25];
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[color];
  const idat = [];
  for (let o = 8; o < buf.length;) {
    const len = buf.readUInt32BE(o), type = buf.toString('latin1', o + 4, o + 8);
    if (type === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = W * ch, out = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[y * stride + x - ch] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= ch && y ? out[(y - 1) * stride + x - ch] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * stride + x] = v & 255;
    }
  }
  const gray = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const o = i * ch;
    let g = ch >= 3 ? (out[o] * 299 + out[o + 1] * 587 + out[o + 2] * 114) / 1000 : out[o];
    if (ch === 4 || ch === 2) { const al = out[o + ch - 1] / 255; g = g * al + 255 * (1 - al); }
    gray[i] = g;
  }
  return { width: W, height: H, gray };
}
function upscale(img, s) {
  const W = Math.round(img.width * s), H = Math.round(img.height * s), g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = Math.min(img.width - 1.001, x / s), fy = Math.min(img.height - 1.001, y / s);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), dx = fx - x0, dy = fy - y0;
    const p = (xx, yy) => img.gray[yy * img.width + xx];
    g[y * W + x] = p(x0, y0) * (1 - dx) * (1 - dy) + p(x0 + 1, y0) * dx * (1 - dy) + p(x0, y0 + 1) * (1 - dx) * dy + p(x0 + 1, y0 + 1) * dx * dy;
  }
  return { width: W, height: H, gray: g };
}

const shots = [['1.png', 1], ['2.png', 3], ['3.png', 3], ['4.png', 2]];
for (const scale of [2, 3, 4]) {
  test(`SC3-D6 다른 출판사 캡처 4장 ${scale}배 확대: 단 1개·마디 수 일치`, { skip: !fs.existsSync(path.join(SAMPLES, 'shots/1.png')) && 'SC-0 캡처 없음' }, async () => {
    const { detectPage } = await loadDetect();
    for (const [file, want] of shots) {
      const img = upscale(decodePng(fs.readFileSync(path.join(SAMPLES, 'shots', file))), scale);
      const got = detectPage(img).systems.map((s) => s.measures.length);
      assert.deepEqual(got, [want], `${file} ${scale}배`);
    }
  });
}
