// SC-0 실행기: node run.mjs <pdfjs pdf.mjs 경로> <샘플 PDF> <정답 JSON> [그림 출력 폴더]
// 샘플 PDF는 쪽마다 이미지 1장인 파일을 전제로 한다(Node에는 캔버스가 없어 벡터 PDF는 그리지 못함).
// 제품에서는 브라우저 캔버스로 쪽을 그린 뒤 같은 detectPage를 쓴다.
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { detectPage } from './measureDetect.mjs';
const TH = process.env.TH ? { threshold: Number(process.env.TH) } : {};

const [, , pdfjsPath, pdfPath, truthPath, outDir] = process.argv;
const pdfjs = await import(pathToFileURL(pdfjsPath).href);
const truth = JSON.parse(fs.readFileSync(truthPath, 'utf8'));
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), verbosity: 0 }).promise;

function toGray(img) {
  const { width: W, height: H, data } = img;
  const ch = data.length / (W * H);
  const g = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (ch === 1) g[i] = data[i];
    else g[i] = (data[i * ch] * 299 + data[i * ch + 1] * 587 + data[i * ch + 2] * 114) / 1000;
  }
  return { width: W, height: H, gray: g };
}

// --- 아주 작은 PNG 저장기(RGB) ---
const crcTable = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function savePng(file, W, H, rgb) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
function overlay(img, res) {
  const { width: W, height: H, gray } = img;
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = gray[i]; }
  const put = (x, y, r, g, b) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = b; };
  for (const s of res.systems) {
    for (const m of s.measures) {
      for (let x = m.x0; x <= m.x1; x++) { put(x, s.top, 0, 90, 255); put(x, s.top + 1, 0, 90, 255); put(x, s.bottom, 0, 90, 255); put(x, s.bottom - 1, 0, 90, 255); }
      for (let y = s.top; y <= s.bottom; y++) { put(m.x0 + 2, y, 230, 0, 0); put(m.x0 + 3, y, 230, 0, 0); }
    }
  }
  return rgb;
}

let ok = 0, total = 0, sysOk = 0, sysTotal = 0, detected = 0, noStaff = 0, sysCount = 0;
const report = [];
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const ol = await page.getOperatorList();
  const idx = ol.fnArray.indexOf(pdfjs.OPS.paintImageXObject);
  const raw = await new Promise((r) => page.objs.get(ol.argsArray[idx][0], r));
  const img = toGray(raw);
  const t0 = performance.now();
  const res = detectPage(img, TH);
  const ms = performance.now() - t0;
  const got = res.systems.map((s) => s.measures.length);
  sysCount += res.systems.length; noStaff += res.systems.filter((s) => !s.staff).length;
  const want = truth.pages[n - 1];
  // 단 단위 대조: 단 수가 같을 때만 단별 비교, 다르면 그 쪽 마디는 맞은 수를 0으로 본다(보수적)
  let pageOk = 0;
  if (got.length === want.length) {
    for (let k = 0; k < want.length; k++) { sysTotal++; if (got[k] === want[k]) { sysOk++; pageOk += want[k]; } }
  } else sysTotal += want.length;
  const wantSum = want.reduce((a, b) => a + b, 0);
  ok += pageOk; total += wantSum; detected += got.reduce((a, b) => a + b, 0);
  const warn = res.systems.flatMap((s, k) => s.warnings.map((w) => `단${k + 1}:${w}`));
  report.push(`p${String(n).padStart(2)} 정답 [${want}] 검출 [${got}] ${pageOk}/${wantSum} ${ms.toFixed(0)}ms${warn.length ? ' | ' + warn.join('; ') : ''}`);
  if (outDir) { fs.mkdirSync(outDir, { recursive: true }); savePng(path.join(outDir, `p${String(n).padStart(2, '0')}.png`), img.width, img.height, overlay(img, res)); }
}
console.log(report.join('\n'));
console.log(`\n단 일치 ${sysOk}/${sysTotal} · 마디 정확 ${ok}/${total} (${(ok / total * 100).toFixed(1)}%) · 검출 합계 ${detected} · 오선 못 찾은 단 ${noStaff}/${sysCount}`);
