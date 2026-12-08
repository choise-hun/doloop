// 디자인 규칙 정적 검사 (docs/rules/frontend-design.md §4)
// frontend/src 아래 모든 CSS를 본다. 새 CSS 파일도 자동으로 포함된다.
// 외부 의존성 없이 Node 내장 모듈만 사용한다.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CSS_ROOT = path.join(ROOT, 'frontend', 'src');
const TOKENS = 'frontend/src/styles/tokens.css';

function walkCss(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkCss(p, out);
    else if (e.name.endsWith('.css')) out.push(p);
  }
  return out;
}

const cssFiles = walkCss(CSS_ROOT)
  .map((abs) => ({
    rel: path.relative(ROOT, abs).split(path.sep).join('/'),
    // 주석 안의 예시 값은 검사하지 않는다
    src: fs.readFileSync(abs, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
  }))
  .sort((a, b) => a.rel.localeCompare(b.rel));

// 허용 곡률은 test/support/design_allow.js 한 곳에서 관리한다(페이지별 r*_*.test.js와 공유).
const { ALLOWED_RADIUS } = require('./support/design_allow');

// 토큰 밖 색은 0이다(DS-1). 새 예외를 이 표에 추가하지 않는다.
const KNOWN_RAW_COLORS = {};

function countRawColors(src) {
  const hex = src.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  const fn = src.match(/\b(?:rgba?|hsla?)\(/g) || [];
  return hex.length + fn.length;
}

test('DR-1: 검사 대상 CSS가 실제로 수집된다', () => {
  assert.ok(cssFiles.length >= 20, 'frontend/src CSS 파일 수가 예상보다 적음: ' + cssFiles.length);
  assert.ok(cssFiles.some((f) => f.rel === TOKENS), TOKENS + '가 대상에 없음');
});

test('DR-2: 모든 CSS에서 곡률은 필(9999px)·블록(3px 토큰)·직각(0)·원(50%)만 쓴다', () => {
  const bad = [];
  for (const { rel, src } of cssFiles) {
    for (const m of src.matchAll(/border(?:-[a-z]+){0,2}-radius\s*:\s*([^;!}]+)/gi)) {
      const val = m[1].trim();
      if (!ALLOWED_RADIUS.has(val)) bad.push(rel + ' → ' + m[0].trim());
    }
  }
  assert.deepEqual(bad, [], '허용되지 않은 곡률');
});

test('DR-3: 모든 CSS에서 순백(#fff/#ffffff)을 쓰지 않는다', () => {
  const bad = [];
  for (const { rel, src } of cssFiles) {
    const m = src.match(/#(?:ffffff|fff)\b/i);
    if (m) bad.push(rel + ' → ' + m[0]);
  }
  assert.deepEqual(bad, [], '순백 사용');
});

test('DR-4: tokens.css 밖에서 hex·rgb()·hsl()을 쓰지 않는다', () => {
  const over = [];
  const stale = [];
  for (const { rel, src } of cssFiles) {
    if (rel === TOKENS) continue;
    const n = countRawColors(src);
    const allowed = KNOWN_RAW_COLORS[rel] || 0;
    if (n > allowed) over.push(rel + ' → ' + n + '개 (허용 ' + allowed + ')');
    if (n < allowed) stale.push(rel + ' → 실제 ' + n + '개, 표는 ' + allowed);
  }
  assert.deepEqual(over, [], '토큰 밖 색이 늘었다. tokens.css 변수나 color-mix()를 쓴다');
  assert.deepEqual(stale, [], '토큰 밖 색이 줄었다. KNOWN_RAW_COLORS의 숫자를 실제 값으로 내린다');
  for (const rel of Object.keys(KNOWN_RAW_COLORS)) {
    assert.ok(cssFiles.some((f) => f.rel === rel), 'KNOWN_RAW_COLORS에 없는 파일이 적혀 있음: ' + rel);
  }
});

test('DR-5: 주황 토큰을 글자색으로 쓰지 않는다', () => {
  const bad = [];
  for (const { rel, src } of cssFiles) {
    if (rel === TOKENS) continue;
    for (const m of src.matchAll(/(?:^|[\s;{])color\s*:\s*var\(--(?:orange-[a-z]+|now-ring|moved)\)/g)) {
      bad.push(rel + ' → ' + m[0].trim());
    }
  }
  assert.deepEqual(bad, [], '주황 토큰을 글자색으로 사용');
});

// DS-3: 글자 크기 단계 (docs/rules/frontend-design.md §3)
const FONT_STEPS = new Set([
  '12px', '13px', '14px', '15px', '16px', '17px', '18px', '24px', '32px',
  'clamp(24px, 5vw, 38px)', 'clamp(36px, 7vw, 56px)', 'clamp(48px, 7vw, 82px)', 'clamp(48px, 10vw, 96px)',
]);
const SMALL_TEXT = new Set(['6px', '8px', '9px', '10px', '11px']);
// 11px 이하는 지판·건반·다이어그램·썸네일·요일 칸처럼 공간이 정해진 표기에만 쓴다.
// 본문용으로 이 표에 파일을 추가하거나 숫자를 올리지 않는다.
const KNOWN_SMALL_TEXT = {
  'frontend/src/pages/ChordsPage.module.css': 19,
  'frontend/src/pages/HomePage.module.css': 2,
  'frontend/src/components/community/EpisodeLogCard.module.css': 1,
  'frontend/src/components/songRecord/EpisodeShareDialog.module.css': 1,
};
// 실행 중에 스크립트가 넣는 변수(tokens.css에 정의가 없다)
const RUNTIME_VARS = ['--tabbar-real-height'];

function walkFiles(dir, exts, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, exts, out);
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

test('DR-6: 글자 크기는 단계 값만 쓰고 11px 이하는 허용 표의 파일에만 있다', () => {
  const offStep = [];
  const shorthand = [];
  const over = [];
  const stale = [];
  for (const { rel, src } of cssFiles) {
    let small = 0;
    for (const m of src.matchAll(/(?:^|[\s;{])font-size\s*:\s*([^;}]+)/g)) {
      const val = m[1].replace(/!important/i, '').trim().replace(/\s+/g, ' ');
      if (SMALL_TEXT.has(val)) small += 1;
      else if (!FONT_STEPS.has(val)) offStep.push(rel + ' → font-size: ' + val);
    }
    for (const m of src.matchAll(/(?:^|[\s;{])font\s*:\s*([^;}]+)/g)) {
      if (/\d(?:px|rem|em|pt|%)/.test(m[1])) shorthand.push(rel + ' → font: ' + m[1].trim());
    }
    const allowed = KNOWN_SMALL_TEXT[rel] || 0;
    if (small > allowed) over.push(rel + ' → ' + small + '개 (허용 ' + allowed + ')');
    if (small < allowed) stale.push(rel + ' → 실제 ' + small + '개, 표는 ' + allowed);
  }
  assert.deepEqual(offStep, [], '단계 밖 글자 크기. 12·13·14·15·16·17·18·24·32px 또는 정해진 clamp() 3가지만 쓴다');
  assert.deepEqual(shorthand, [], 'font: 축약으로 글자 크기를 정하지 않는다');
  assert.deepEqual(over, [], '11px 이하 글자가 늘었다. 본문은 12px 이상으로 쓴다');
  assert.deepEqual(stale, [], '11px 이하 글자가 줄었다. KNOWN_SMALL_TEXT의 숫자를 실제 값으로 내린다');
  for (const rel of Object.keys(KNOWN_SMALL_TEXT)) {
    assert.ok(cssFiles.some((f) => f.rel === rel), 'KNOWN_SMALL_TEXT에 없는 파일이 적혀 있음: ' + rel);
  }
});

test('DR-7: 정의하지 않은 CSS 변수를 쓰지 않는다', () => {
  const tokens = cssFiles.find((f) => f.rel === TOKENS);
  assert.ok(tokens, TOKENS + '가 대상에 없음');
  const defined = new Set();
  for (const m of tokens.src.matchAll(/(?:^|[\s;{])(--[\w-]+)\s*:/g)) defined.add(m[1]);
  assert.ok(defined.size >= 20, 'tokens.css에서 모은 변수 수가 예상보다 적음: ' + defined.size);

  const bad = [];
  for (const { rel, src } of cssFiles) {
    for (const m of src.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (!defined.has(m[1]) && !RUNTIME_VARS.includes(m[1])) bad.push(rel + ' → ' + m[1]);
    }
  }
  assert.deepEqual(bad, [], 'tokens.css에 없는 변수. 있는 토큰으로 바꾸거나 선언을 지운다');

  const scripts = walkFiles(CSS_ROOT, ['.tsx', '.ts']).map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  for (const name of RUNTIME_VARS) {
    assert.ok(scripts.includes("setProperty('" + name + "'"), 'RUNTIME_VARS의 ' + name + '를 넣는 코드(setProperty)가 없음');
  }
});

// 다크 값은 OS 다크(prefers-color-scheme)와 수동 다크([data-theme="dark"]) 두 블록에 같은 값으로 둔다.
const DS2_COLOR_TOKENS = [
  '--paper', '--cream', '--surface3', '--ink-strong', '--fill1', '--fill2', '--fill3',
  '--section-spine', '--panel-frosted', '--seam-hairline', '--seam-highlight',
  '--relief-bottom-mid', '--shadow-ambient', '--streak-done', '--ref-ink',
];

function blockBody(src, startIdx) {
  const open = src.indexOf('{', startIdx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  throw new Error('닫는 괄호를 찾지 못함: ' + startIdx);
}

function varMap(body) {
  const map = new Map();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) map.set(m[1], m[2].trim());
  return map;
}

test('DR-8: 다크 두 블록의 토큰이 같고 DS2 색 토큰이 세 블록 모두에 있다', () => {
  const tokens = cssFiles.find((f) => f.rel === TOKENS);
  assert.ok(tokens, TOKENS + '가 대상에 없음');
  const src = tokens.src;

  const lightIdx = src.search(/(^|\n):root\s*\{/);
  const mediaIdx = src.indexOf('@media (prefers-color-scheme: dark)');
  const manualIdx = src.indexOf(':root[data-theme="dark"]');
  assert.ok(lightIdx >= 0 && mediaIdx >= 0 && manualIdx >= 0, '라이트·OS 다크·수동 다크 블록을 모두 찾아야 함');

  const mediaBody = blockBody(src, mediaIdx);
  const innerIdx = mediaBody.indexOf(':root:not([data-theme="light"])');
  assert.ok(innerIdx >= 0, 'OS 다크 블록 안의 :root:not([data-theme="light"])를 찾아야 함');

  const light = varMap(blockBody(src, lightIdx));
  const osDark = varMap(blockBody(mediaBody, innerIdx));
  const manualDark = varMap(blockBody(src, manualIdx));

  assert.deepEqual(
    Object.fromEntries([...osDark].sort()),
    Object.fromEntries([...manualDark].sort()),
    'OS 다크와 수동 다크 블록의 토큰 이름·값이 달라졌다. 두 블록을 같이 고친다',
  );

  const missing = [];
  for (const name of DS2_COLOR_TOKENS) {
    if (!light.has(name)) missing.push(':root → ' + name);
    if (!osDark.has(name)) missing.push('OS 다크 → ' + name);
    if (!manualDark.has(name)) missing.push('수동 다크 → ' + name);
  }
  assert.deepEqual(missing, [], 'DS2 색 토큰은 세 블록에 모두 넣는다');
});

// G5b(layout-check.js parseColor)는 rgb()·color(srgb)만 읽는다. oklab·oklch·lab·lch 색은 검사에서 빠지므로 쓰지 않는다.
// 불투명 혼합은 tokens.css의 미리 계산한 hex 토큰, 반투명은 color-mix(in srgb, var(--토큰) N%, transparent)를 쓴다.
test('DR-9: CSS에서 oklab·oklch·lab·lch 색 공간을 쓰지 않는다', () => {
  const bad = [];
  for (const { rel, src } of cssFiles) {
    for (const m of src.matchAll(/\bin\s+(?:oklab|oklch|lab|lch)\b|\b(?:oklab|oklch|lab|lch)\(/gi)) {
      bad.push(rel + ' → ' + m[0]);
    }
  }
  assert.deepEqual(bad, [], 'G5b가 읽지 못하는 색 공간. hex 파생 토큰이나 color-mix(in srgb, …)로 바꾼다');
});

// UX0-1: 아이콘은 lucide-react 한 세트에서만, 공통 부품을 통해서만 쓴다(frontend-design.md §2 버튼 4단계 위계).
// 화면 코드가 lucide-react를 직접 import하면 아이콘 대응표 밖 아이콘·aria-label 없는 버튼이 생긴다.
const ICON_MODULE = 'frontend/src/components/common/IconButton.tsx';

function walkScripts(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkScripts(p, out);
    else if (/\.(?:[cm]?[jt]sx?|mts)$/.test(e.name)) out.push(p);
  }
  return out;
}

test('DR-10: lucide-react import는 공통 아이콘 부품 파일에서만 허용한다', () => {
  const bad = [];
  for (const abs of walkScripts(CSS_ROOT)) {
    const rel = path.relative(ROOT, abs).split(path.sep).join('/');
    if (rel === ICON_MODULE) continue;
    const src = fs.readFileSync(abs, 'utf8');
    if (/(?:from\s*|import\s*\(\s*|require\s*\(\s*|import\s+)['"]lucide-react(?:\/[^'"]*)?['"]/.test(src)) bad.push(rel);
  }
  assert.deepEqual(bad, [], 'lucide-react를 직접 import했다. ' + ICON_MODULE + '의 아이콘 맵·IconButton을 쓴다');
});
