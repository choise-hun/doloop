// SC-0 일반화 시험: 다른 출판사 캡처 PNG(저해상도)를 배율을 키워 같은 규칙에 넣는다.
// node run_png.mjs <배율> <png>=<정답 마디 수> ...
// 제품은 PDF를 TAB 줄 간격이 약 17px이 되도록 배율을 정해 그린다(결과 문서 §3). 여기서는 그 상황을 확대로 흉내 낸다.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { detectPage } from './measureDetect.mjs';

function decodePng(buf) {
  const W = buf.readUInt32BE(16), H = buf.readUInt32BE(20), depth = buf[24], color = buf[25];
  if (depth !== 8 || buf[28] !== 0) throw new Error('8비트 비인터레이스 PNG만 지원');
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

// 쌍선형 확대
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

const [, , scale, ...items] = process.argv;
let ok = 0;
for (const it of items) {
  const [file, want] = it.split('=');
  const img = upscale(decodePng(fs.readFileSync(file)), Number(scale));
  const res = detectPage(img, process.env.TH ? { threshold: Number(process.env.TH) } : {});
  const got = res.systems.map((s) => s.measures.length);
  const pass = got.length === 1 && got[0] === Number(want);
  if (pass) ok++;
  console.log(`${file.split(/[\\/]/).pop()} 정답 ${want} 검출 [${got}] 오선 ${res.systems.map((s) => (s.staff ? 'O' : 'X')).join('')} ${pass ? '맞음' : '틀림'} ${res.systems.flatMap((s) => s.warnings).join('; ')}`);
  if (!pass) console.log('  staves', JSON.stringify(res.debug.staves), 'bars', JSON.stringify(res.systems.map((s) => s.barXs)));
}
console.log(`일치 ${ok}/${items.length}`);

if (process.env.DBG) {
  const img = upscale(decodePng(fs.readFileSync(items[0].split('=')[0])), Number(scale));
  const hist = {}; for (const v of img.gray) { const b = v >> 5; hist[b] = (hist[b] || 0) + 1; }
  console.log('밝기 분포(32단위)', JSON.stringify(hist));
  const rows = [];
  for (let y = 0; y < img.height; y++) { let c = 0, m = 255; for (let x = 0; x < img.width; x++) { const v = img.gray[y * img.width + x]; if (v < 200) c++; m = Math.min(m, v); } if (c / img.width > 0.3) rows.push(`${y}:${(c / img.width).toFixed(2)}/min${m}`); }
  console.log(rows.join(' '));
}
