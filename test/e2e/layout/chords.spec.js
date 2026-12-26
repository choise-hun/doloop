// 코드 연습 화면 정렬 검사 (FT-2): 공통 검사 G0~G8, 탭 8개 × 4폭. 로그인과 무관한 화면이라 guest만
// 규격: 개발산출물/프론트_정렬규격.md · 점검 기록: 개발산출물/결과/FT-2_전화면점검.md
// FT-3-chords: tf 탭 다이어그램 넘침(F1·F2)을 고쳐 알려진 실패(known) 없음 — 결과/FT-3-chords_정렬수정.md
'use strict';
const { checkLayout, layoutSuite } = require('../support/layout-check');
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const CT = require('../../../frontend/src/lib/engine/theory.mjs').default;
const { pickOption, expectValue } = require('../support/app-select');
const { closeSettings, openSettings, pickSetting, withSettings } = require('../support/all-practice');

// CH-A·NP-2 → DP-1b: 포지션 칩의 자리와 모양(화면계약_악기연습실.md §7.1)
async function chipGeometry(page, id) {
  return page.locator(id).evaluate((el) => {
    const rect = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
    const at = (selector) => rect(document.querySelector(selector));
    return {
      board: at('#sc-board'), zoom: at('#sc-zoom'), legend: at('[data-testid="guided-legend"]'), counters: at('[data-testid="practice-counters"]'),
      chips: rect(el), play: at('#sc-play'),
      buttons: [...el.querySelectorAll('button')].map((button) => {
        const style = getComputedStyle(button);
        return { radius: style.borderTopLeftRadius, border: style.borderTopWidth, height: button.getBoundingClientRect().height, hit: parseFloat(getComputedStyle(button, '::after').height) };
      }),
    };
  });
}

function expectChipLayout(geometry, wide, count) {
  const { board, zoom, legend, counters, chips, play, buttons } = geometry;
  expect(zoom.top).toBeGreaterThanOrEqual(board.bottom);
  expect(legend.top).toBeGreaterThanOrEqual(zoom.bottom);
  if (wide) {
    expect(chips.left).toBeGreaterThan(board.right);
    expect(chips.top).toBeGreaterThanOrEqual(counters.bottom);
  } else {
    expect(board.top).toBeGreaterThanOrEqual(counters.bottom);
    expect(chips.top).toBeGreaterThanOrEqual(legend.bottom);
    expect(Math.abs(chips.left - board.left)).toBeLessThanOrEqual(1);
  }
  expect(play.top).toBeGreaterThanOrEqual(chips.bottom);
  expect(buttons).toHaveLength(count);
  for (const button of buttons) {
    expect(button.radius).toBe('0px');
    expect(button.border).toBe('0px');
    expect(button.height).toBe(44); // DCR P04 무테 선택 줄
    expect(button.hit).toBeGreaterThanOrEqual(42);
  }
}

for (const width of [390, 768, 1150, 1280]) {
  test(`CH-A 선택기 배치·모양 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#scale');
    await expect(page.locator('#sc-board svg')).toBeVisible();
    await expect(page.locator('#sc-seq, [class*="seqSummary"]')).toHaveCount(0);
    expectChipLayout(await chipGeometry(page, '#sc-block'), width >= 1000, 6);
    await expect(page.locator('#sc-block')).toHaveAttribute('role', 'group');
    await expect(page.locator('#sc-block')).toHaveAccessibleName(/CAGED/);
    // 좁은 화면의 고정 하단 내비게이션 아래에서도 각 선택에 도달할 수 있다.
    const buttons = page.locator('#sc-block button');
    for (let i = 0; i < 6; i++) {
      await buttons.nth(i).click();
      await expect(buttons.nth(i)).toHaveAttribute('aria-pressed', 'true');
    }
  });

  // E2-1/R2-2 명세 §7.1·§7.8: g6 두 단음계의 3NPS 줄은 CAGED 줄과 같은 자리·같은 칩 모양이다.
  test(`NP-2 3NPS 선택기 배치·모양 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApp(page, STATES.guest);
    await page.goto('/chords.html#scale');
    await expect(page.locator('#sc-board svg')).toBeVisible();
    await pickSetting(page, 'sc-root', '11');
    await pickSetting(page, 'sc-type', 'harmMinor');
    await expect(page.locator('#sc-nps-wide')).toBeVisible();
    const geometry = await chipGeometry(page, '#sc-nps');
    expectChipLayout(geometry, width >= 1000, 8);
    const [info, wide] = await Promise.all(['#sc-nps-info', '#sc-nps-wide'].map((id) => page.locator(id).boundingBox()));
    expect(info.y).toBeGreaterThanOrEqual(geometry.chips.bottom);
    expect(wide.y).toBeGreaterThanOrEqual(info.y + info.height);
    expect(wide.x + wide.width).toBeLessThanOrEqual(geometry.chips.right + 1);
    expect(geometry.play.top).toBeGreaterThanOrEqual(wide.y + wide.height);
    const buttons = page.locator('#sc-nps button');
    for (let i = 0; i < 8; i++) {
      await buttons.nth(i).click();
      await expect(buttons.nth(i)).toHaveAttribute('aria-pressed', 'true');
    }
  });
}

for (const tab of ['scale', 'tone', 'matrix', 'circle', 'reint', 'tf', 'ds', 'prog']) {
  layoutSuite({
    name: `chords-${tab}`,
    path: `/chords.html#${tab}`,
    states: ['guest'],
    ready: async (page) => {
      await page.locator(`#pane-${tab}`).waitFor();
    },
    dark: tab === 'scale' ? 'guest' : undefined,
  });
}

for (const lang of ['en', 'ja']) {
  layoutSuite({
    name: `chords-scale-${lang}`,
    path: '/chords.html#scale',
    states: [{ name: 'guest', mock: { ...STATES.guest, local: { 'ulp:lang': lang } } }],
    widths: [1280, 768, 390],
    ready: async (page) => {
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('#sc-block button')).toHaveCount(6);
    },
  });
}

for (const state of ['unsupported', 'circle', 'nps', 'nps-wide']) {
  layoutSuite({
    name: `chords-scale-${state}`,
    path: '/chords.html#scale',
    states: ['guest'],
    ready: async (page) => {
      await page.locator('#sc-board svg').waitFor();
      if (state === 'unsupported') {
        // NP-2: g6 두 단음계는 3NPS로 바뀌어, 미지원 폴백은 베이스(b4)에서 본다.
        await page.locator('#instrument-bass').click();
        await pickSetting(page, 'sc-type', 'harmMinor');
        await expect(page.locator('#sc-block-msg')).toBeVisible();
      } else if (state === 'nps') {
        await pickSetting(page, 'sc-type', 'harmMinor');
        await page.locator('#sc-nps button[data-nps="4"]').click();
        await expect(page.locator('#sc-nps-info')).toContainText('13~19');
      } else if (state === 'nps-wide') {
        await pickSetting(page, 'sc-root', '11');
        await pickSetting(page, 'sc-type', 'harmMinor');
        await expect(page.locator('#sc-nps-wide')).toBeVisible();
      } else {
        await page.getByRole('button', { name: '연습실 설정' }).click();
        await page.locator('#sc-mode button').nth(1).click();
        await page.keyboard.press('Escape');
        await expect(page.locator('#sc-circle')).toBeVisible();
      }
    },
  });
}

async function chTokens(page) {
  return page.evaluate(() => {
    const read = (prop, val) => {
      const el = document.createElement('span');
      el.style[prop] = val;
      document.body.appendChild(el);
      const out = window.getComputedStyle(el)[prop];
      el.remove();
      return out;
    };
    return { ink: read('color', 'var(--ink)') };
  });
}
// DP-1b: ALL은 카드 없이 종이 위에 선으로만 나눈다(화면계약 §7, DC_구현명세 §4)
async function boardBoxes(page) {
  return page.locator('#sc-board').evaluate((el) => {
    const found = [];
    for (let n = el; n && !n.matches('[role="tabpanel"]'); n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.boxShadow !== 'none' || s.borderLeftWidth !== '0px') found.push(n.className);
    }
    return found;
  });
}

test('DS23-C1 카드 없는 배치·T1 제목 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await expect(page.locator('#sc-board svg')).toBeVisible();
  expect(await boardBoxes(page)).toEqual([]);
  const h1 = await page.locator('h1').first().evaluate((el) => ({ w: getComputedStyle(el).fontWeight, t: el.textContent.trim() }));
  expect(h1).toEqual({ w: '800', t: 'ALL' }); // DP-1a 안쪽 화면 머리(CORE·PRO와 같음)
});

test('DS23-C2 밑줄 탭·셀렉트 3px·탭마다 ▶ 1개 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await expect(page.locator('#sc-board svg')).toBeVisible();
  const tk = await chTokens(page);
  const tabs = page.locator('[role="tablist"] [role="tab"]');
  await expect(tabs).toHaveCount(8);
  for (const tab of await tabs.all()) {
    const st = await tab.evaluate((el) => ({ r: getComputedStyle(el).borderTopLeftRadius, bg: getComputedStyle(el).backgroundColor, sh: getComputedStyle(el).boxShadow, sel: el.getAttribute('aria-selected') }));
    expect(st.r).toBe('0px');
    expect(st.bg).toBe('rgba(0, 0, 0, 0)');
    if (st.sel === 'true') expect(st.sh).toContain(tk.ink);
    else expect(st.sh).toBe('none');
  }
  for (const [tab, play] of [['scale', 'sc-play'], ['tone', 'tone-play'], ['matrix', 'mx-play'], ['circle', 'cc-play'], ['reint', 'ri-play'], ['tf', 'a-vplay'], ['ds', 'ds-play']]) {
    await page.locator(`#tab-${tab}`).click();
    await expect(page.locator(`#pane-${tab} #${play}`)).toBeEnabled();
    await expect(page.locator(`#pane-${tab}`).getByRole('button', { name: '재생', exact: true })).toHaveCount(1);
  }
  await page.locator('#tab-scale').click();
  await withSettings(page, async () => {
    expect(await page.locator('#sc-type').evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('3px');
  });
});

// UI 금지 규칙: 한 버튼 줄에 필과 테두리 있는 사각 버튼을 나란히 두지 않는다(선택 칩·두 갈래 단추 묶음은 제외)
test('DS23-C3 버튼 줄마다 곡률이 하나 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#prog?c=C%2CG%2CAm%2CF');
  await expect(page.locator('#pp-boxes > button')).toHaveCount(4);
  const mixed = (scope) => page.locator(scope).evaluate((root) => {
    const rows = new Map();
    for (const button of root.querySelectorAll('button')) {
      const style = getComputedStyle(button);
      if (!button.getClientRects().length || button.closest('[role="group"], [role="combobox"]') || style.borderTopWidth === '0px') continue;
      rows.set(button.parentElement, (rows.get(button.parentElement) ?? new Set()).add(style.borderTopLeftRadius));
    }
    return [...rows].filter(([, radii]) => radii.size > 1).map(([row]) => row.outerHTML.slice(0, 120));
  });
  expect(await mixed('#pane-prog')).toEqual([]);
  for (const tab of ['reint', 'tf']) {
    await page.locator(`#tab-${tab}`).click();
    await expect(page.locator(`#pane-${tab} svg`).first()).toBeVisible();
    expect(await mixed(`#pane-${tab}`), tab).toEqual([]);
  }
  // 건반: 누른 음은 눌린 상태로 보인다
  await page.locator('#instrument-keyboard').click();
  await page.locator('#tab-reint').click();
  const toggle = page.locator('#ri-keyboard-toggle');
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await mixed('#pane-reint')).toEqual([]);
});

test('DS23-C4 다크: 카드 없음, 지판은 선만 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await expect(page.locator('#sc-board svg')).toBeVisible();
  const nut = () => page.locator('#sc-board .nut').evaluate((el) => getComputedStyle(el).stroke);
  const light = await nut();
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  expect(await boardBoxes(page)).toEqual([]);
  expect(await nut()).not.toBe(light);
  // DP-1a: 지판은 나무 면 없이 바탕 위에 선만 그린다
  await expect(page.locator('#sc-board svg.fb .wood, #sc-board svg.fb .inlay')).toHaveCount(0);
});

// DS23-C5 (사용자 추가 요구 2026-11-19): 지판·코드 박스의 모든 음 원이 칸 중앙에 있는지 렌더 좌표로 검사한다.
// 가로 지판(svg.fb): 원 중심 y = 줄 선(line.str) y, 프렛 음 x = 양옆 프렛 선(line.fret/.nut) 가운데, 개방현 점은 너트 바깥 칸 안.
// 인레이(circle.inlay)는 프렛 가운데·두 줄 사이 가운데. 세로 코드 박스(svg.cb): x = 줄 선(line.st), y = 양옆 프렛 선(line.fl/.nut) 가운데.
const CENTER_TOL = 0.5;
async function diagramCenterIssues(page, scope) {
  return page.locator(scope).evaluate((root, tol) => {
    const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const cx = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
    const cy = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    const between = (sorted, v) => {
      let lo = null; let hi = null;
      for (const p of sorted) { if (p <= v) lo = p; else if (hi === null) hi = p; }
      return { lo, hi };
    };
    const nearest = (arr, v) => arr.reduce((b, p) => (Math.abs(p - v) < Math.abs(b - v) ? p : b), arr[0]);
    const issues = [];
    let dots = 0;
    const desc = (svg, el) => `${svg.getAttribute('aria-label') || svg.className.baseVal}: ${el.parentElement.getAttribute('class') || el.getAttribute('class') || 'circle'}`;
    for (const svg of root.querySelectorAll('svg.fb, svg.cb')) {
      if (!visible(svg)) continue;
      const box = svg.classList.contains('cb');
      const strings = [...svg.querySelectorAll(box ? 'line.st' : 'line.str')].map(box ? cx : cy).sort((a, b) => a - b);
      const frets = [...svg.querySelectorAll(box ? 'line.fl, line.nut' : 'line.fret, line.nut')].map(box ? cy : cx).sort((a, b) => a - b);
      const nutEl = svg.querySelector('line.nut');
      const nut = nutEl ? (box ? cy(nutEl) : cx(nutEl)) : null;
      const strEls = [...svg.querySelectorAll(box ? 'line.st' : 'line.str')];
      const strStart = box ? null : Math.min(...strEls.map((e) => e.getBoundingClientRect().left));
      const strEnd = box ? null : Math.max(...strEls.map((e) => e.getBoundingClientRect().right));
      for (const c of svg.querySelectorAll('circle')) {
        if (c.classList.contains('lr-ring')) continue;
        const along = box ? cy(c) : cx(c); // 프렛 방향
        const across = box ? cx(c) : cy(c); // 줄 방향
        const inlay = c.classList.contains('inlay');
        const open = c.classList.contains('open');
        dots += 1;
        if (inlay) {
          const s = between(strings, across);
          if (s.lo === null || s.hi === null || Math.abs(across - (s.lo + s.hi) / 2) > tol) issues.push(`${desc(svg, c)} 인레이 줄 사이 중앙 아님 (${across.toFixed(2)} vs ${s.lo}~${s.hi})`);
        } else {
          const s = nearest(strings, across);
          if (Math.abs(across - s) > tol) issues.push(`${desc(svg, c)} 줄 선에서 벗어남 ${(across - s).toFixed(2)}px`);
        }
        if (open) continue; // 코드 박스 개방현 표시(너트 위 작은 원)는 줄 위만 본다
        const f = between(frets, along);
        if (f.lo !== null && f.hi !== null) {
          const mid = (f.lo + f.hi) / 2;
          if (Math.abs(along - mid) > tol) issues.push(`${desc(svg, c)} 프렛 칸 중앙에서 ${(along - mid).toFixed(2)}px`);
        } else if (!box) {
          // 너트 바깥(개방현) 칸: 줄 선 시작 ~ 너트 사이 중앙
          const edge = f.lo === null ? strStart : strEnd;
          const fret = f.lo === null ? f.hi : f.lo;
          const mid = (edge + fret) / 2;
          if (Math.abs(along - mid) > tol) issues.push(`${desc(svg, c)} 개방현 칸 중앙에서 ${(along - mid).toFixed(2)}px (칸 ${edge.toFixed(1)}~${fret.toFixed(1)}, nut ${nut})`);
        } else {
          issues.push(`${desc(svg, c)} 프렛 칸 밖`);
        }
      }
    }
    return { dots, issues };
  }, CENTER_TOL);
}

const C5_CASES = [
  ...['scale', 'tone', 'matrix', 'circle', 'reint', 'tf', 'ds'].map((tab) => ({ name: `기타 ${tab}`, tab })),
  { name: '기타 prog 진행 선택', tab: 'prog', path: '/chords.html#prog?c=C%2CG%2CAm%2CF', prep: async (page) => { await page.locator('#pp-boxes > button').nth(1).click(); await expect(page.locator('#pp-cur')).toBeVisible(); } },
  { name: '기타 reint 개방현 입력', tab: 'reint', prep: async (page) => { for (const s of ['0', '5']) await page.locator(`#pane-reint svg.fb rect.hit[data-s="${s}"][data-f="0"]`).first().click(); } },
  { name: '기타 scale 왼손', tab: 'scale', prep: async (page) => { await page.getByRole('button', { name: '연습실 설정' }).click(); await page.locator('#sc-hand button').nth(1).click(); await page.keyboard.press('Escape'); } },
  { name: '기타 scale CAGED C', tab: 'scale', prep: async (page) => { await page.locator('#sc-block button').nth(1).click(); } },
  { name: '기타 scale 확대 최대', tab: 'scale', prep: async (page) => { const zoom = page.locator('#sc-zoom'); await zoom.fill(await zoom.getAttribute('max')); } },
  { name: '베이스 scale', tab: 'scale', instrument: 'bass' },
  { name: '베이스 tone', tab: 'tone', instrument: 'bass' },
];
for (const c of C5_CASES) {
  test(`DS23-C5 지판 원 중앙 — ${c.name} (1280)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockApp(page, STATES.guest);
    await page.goto(c.path || `/chords.html#${c.tab}`);
    if (c.instrument) await page.locator(`#instrument-${c.instrument}`).click();
    await page.locator(`#tab-${c.tab}`).click();
    await expect(page.locator(`#pane-${c.tab}`)).toBeVisible();
    await expect(page.locator(`#pane-${c.tab} svg.fb, #pane-${c.tab} svg.cb`).first()).toBeVisible();
    if (c.prep) await c.prep(page);
    const r = await diagramCenterIssues(page, `#pane-${c.tab}`);
    expect(r.dots).toBeGreaterThan(0);
    expect(r.issues).toEqual([]);
  });
}

// AS-1 → DP-1b: 목록이 긴 값은 설정 `지금 탭`의 선택칸에서 전체를 고른다. 선택지 수는 엔진 목록과 같아야 한다
test('AS-1 선택칸 접근 이름과 선택지 수', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await expect(page.locator('#sc-board svg')).toBeVisible();

  const combo = async (id, name, count) => {
    const box = page.locator('#chords-settings-dialog').getByRole('combobox', { name, exact: true });
    await expect(box).toHaveCount(1);
    await expect(box).toHaveAttribute('id', id);
    await box.click();
    await expect(page.locator(`#${id}-list [data-value]`), id).toHaveCount(count);
    await page.keyboard.press('Escape');
    await expect(page.locator(`#${id}-list`)).toHaveCount(0);
  };
  const chips = async (id, count) => expect(page.locator(`#${id} button`), id).toHaveCount(count);
  const inTab = async (tab, work) => {
    await page.locator(`#tab-${tab}`).click();
    await withSettings(page, work);
  };

  await inTab('scale', async () => {
    await combo('instrument-tuning', '현 수 · 튜닝', 2);
    await combo('sc-type', '스케일 종류', CT.SCALES.length);
    await combo('sc-root', '루트 음', 12);
    await chips('sc-label', 3); await chips('sc-hand', 2); await chips('sc-range', 2);
    await page.locator('#sc-mode button').nth(1).click();
    await chips('sc-dir', 2);
    await combo('sc-bars', '키당 마디 수', 4);
    await page.locator('#sc-mode button').nth(0).click();
    if (process.env.LAYOUT_SHOTS === '1') {
      await page.locator('#sc-type').click();
      await page.screenshot({ path: 'test-results/layout-shots/as1-chords-select-open-1280.png', fullPage: false });
      await page.keyboard.press('Escape');
    }
  });
  await inTab('tone', async () => { await combo('tone-root', '루트 음', 12); await chips('tone-dir', 3); });
  await chips('tone-start', 4);
  await inTab('matrix', async () => {
    await combo('mx-drop', '드롭 종류', 6);
    await combo('mx-root', '루트 음', 12);
    await expect(page.locator('#mx-set button').first()).toBeVisible();
    await expect(page.locator('#mx-place button').first()).toBeVisible();
  });
  await chips('mx-q', 9);
  await chips('mx-strip', 4);
  await inTab('circle', async () => {
    await combo('cc-top', '탑노트 음정', 11);
    await combo('cc-root', '시작 루트', 12);
    await combo('cc-str', '탑노트 줄', 6);
  });
  await chips('cc-strip', 12);
  await inTab('reint', () => combo('ri-key', '2-5-1 키', 12));
  await chips('ri-presets', 6);
  await inTab('tf', async () => {
    await expect(page.getByRole('combobox', { name: '키', exact: true })).toHaveAttribute('id', 'a-key');
    await chips('a-guide', 3); await chips('a-ptype', 2);
    await combo('a-proot', '펜타토닉 기준 루트', 12);
  });
  await inTab('ds', async () => {
    await combo('ds-scale', '스케일 종류', 6);
    await combo('ds-root', '루트 음', 12);
    await chips('ds-dir', 3);
    await expect(page.locator('#ds-pair button').first()).toBeVisible();
  });
  await chips('ds-interval', 3);
  await page.goto('/chords.html#prog?c=C%2CG%2CAm%2CF&k=C%20Major');
  await withSettings(page, async () => { await combo('pp-semis', '키 옮기기', 12); await chips('pp-beats', 4); });

  // 건반: 음 선택은 화면에 있다
  await page.locator('#instrument-keyboard').click();
  await withSettings(page, () => combo('pp-semis', '키 옮기기', 12));
  await page.locator('#tab-reint').click();
  await expect(page.getByRole('combobox', { name: '음 선택', exact: true })).toHaveAttribute('id', 'ri-keyboard-note');
});

// AS-1 시니어 검증: 숫자 상태 변환(Number(v))이 화면에 실제 반영되는지, 스타일 계약(3px·44px), 키 입력이 화면으로 새지 않는지
test('AS-1 숫자 상태 변환·스타일·키 입력 계약', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#scale');
  await expect(page.locator('#sc-board svg')).toBeVisible();

  // 숫자 상태: 루트 음 F#(6) → 계기판에 반영, 박스 data-value는 문자열
  const root = page.getByRole('button', { name: /^근음 / }).locator('b');
  await expect(root).toHaveText('C');
  await openSettings(page);
  await pickOption(page, 'sc-root', '6');
  await expectValue(page, 'sc-root', '6');
  await expect(root).toHaveText('Gb');

  // 스타일 계약: 높이 44px, 곡률 3px(필 9999px 아님)
  const style = await page.locator('#sc-type').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { h: Math.round(el.getBoundingClientRect().height), r: cs.borderTopLeftRadius };
  });
  expect(style).toEqual({ h: 44, r: '3px' });

  // 키 입력: 박스에서 Space/Enter/방향키는 목록만 열고 화면 재생 등으로 새지 않는다
  await page.locator('#sc-type').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#sc-type-list')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sc-type-list')).toHaveCount(0);
  await expect(page.locator('#sc-type')).not.toHaveAttribute('data-value', 'major');
  await closeSettings(page);
  await expect(page.locator('#sc-play')).not.toHaveAttribute('data-playing', 'true');

  // 코드당 박(숫자) — 진행 연주 탭
  await page.goto('/chords.html#prog?c=C%2CG%2CAm%2CF&k=C%20Major');
  await withSettings(page, async () => {
    await page.locator('#pp-beats button').nth(3).click();
    await expect(page.locator('#pp-beats button').nth(3)).toHaveAttribute('aria-pressed', 'true');
    await pickOption(page, 'pp-semis', '2');
    await expectValue(page, 'pp-semis', '2');
  });
  await expect(page.locator('#pp-title')).toContainText('D');

  // 건반 음 선택(숫자 pitch)
  await page.locator('#instrument-keyboard').click();
  await page.locator('#tab-reint').click();
  await pickOption(page, 'ri-keyboard-note', '60');
  await expectValue(page, 'ri-keyboard-note', '60');
  await expect(page.locator('#ri-keyboard-note')).toContainText('C4');
});

// ---- DP-1b 배치와 동작 — 화면계약_악기연습실.md §7
const TABS = ['scale', 'tone', 'matrix', 'circle', 'reint', 'tf', 'ds', 'prog?c=Dm7%2CG7%2CCmaj7&k=C%20Major'];
const overlaps = (a, b) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

for (const [width, lang] of [[320, 'ja'], [320, 'en'], [360, 'en'], [390, 'ko'], [820, 'ja'], [999, 'ko'], [1000, 'en'], [1280, 'ko']]) {
  test(`DP1B-L1 8탭 배치 순서와 겹침 없음 ${width}px ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((l) => { localStorage.setItem('ulp:lang', l); }, lang);
    await mockApp(page, STATES.guest);
    for (const hash of TABS) {
      const id = hash.split('?')[0];
      await page.goto('about:blank');
      await page.goto(`/chords.html#${hash}`);
      const pane = page.locator(`#pane-${id}`);
      const counters = pane.getByTestId('practice-counters');
      const play = pane.locator('#sc-play, #tone-play, #mx-play, #cc-play, #ri-play, #a-vplay, #ds-play, #pp-play');
      await expect(play).toBeEnabled();
      const figure = pane.locator('#sc-board, #tone-board, #mx-strip, #cc-wheel, #ri-board, #a-board, #ds-board, #pp-board').first();
      await expect(figure.locator('svg').first()).toBeVisible();
      const [c, f, p] = await Promise.all([counters.boundingBox(), figure.boundingBox(), play.boundingBox()]);
      if (width >= 1000) expect(f.x + f.width, id).toBeLessThan(c.x);
      else expect(f.y, id).toBeGreaterThanOrEqual(c.y + c.height);
      expect(p.y, id).toBeGreaterThan(c.y + c.height);
      const extra = pane.getByTestId('all-extra');
      if (await extra.count()) expect((await extra.boundingBox()).y, id).toBeGreaterThan(p.y + p.height);

      const boxes = await counters.locator('b, input, span > button').evaluateAll((els) => els.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = (el.matches('b') ? range : el).getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, name: el.textContent };
      }));
      for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) expect(overlaps(boxes[a], boxes[b]), `${id} ${JSON.stringify([boxes[a], boxes[b]])}`).toBe(false);
      for (const item of boxes) expect(item.x + item.width, `${id} ${item.name}`).toBeLessThanOrEqual(c.x + c.width + 1);
      // 카드·칩의 글자가 상자 밖으로 나가지 않는다
      expect(await pane.locator('button:visible').evaluateAll((els) => els.filter((el) => el.textContent && el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent)), id).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBe(width);
      // 지금 탭은 화살표에 가리지 않고 다 보인다
      const [tab, strip] = await Promise.all([page.locator(`#tab-${id}`).boundingBox(), page.locator('[role="tablist"]').boundingBox()]);
      expect(tab.x, id).toBeGreaterThanOrEqual(strip.x - 1);
      expect(tab.x + tab.width, id).toBeLessThanOrEqual(strip.x + strip.width + 1);
      const fails = (await checkLayout(page)).fails.filter((fail) => /^(G[039]|A1)/.test(fail));
      expect(fails, id).toEqual([]);
    }
  });
}

test('DCR P04 G01 악기·진행 선택 줄, 전위와 코드 줄의 외곽', async ({page}) => {
  await mockApp(page, STATES.guest);
  await page.goto('/chords.html#matrix');
  const flat = async selector => {
    const items = page.locator(selector);
    await expect(items.first()).toBeVisible();
    expect(await items.evaluateAll(nodes => nodes.every(n => {
      const s = getComputedStyle(n);
      return [s.borderLeftWidth,s.borderRightWidth,s.borderBottomWidth,s.borderRadius].every(v=>v==='0px');
    })),selector).toBe(true);
  };
  await flat('#instrument-kind, #instrument-kind button');
  await expect(page.locator('#mx-strip button')).toHaveCount(4);
  await flat('#mx-strip button');
  await flat('#mx-q button');
  await expect(page.locator('#mx-strip button[aria-pressed=true]')).toHaveCSS('border-top-width','2px');
  await page.locator('#tab-tf').click();
  await flat('#a-kind, #a-kind button');
  await flat('#a-vchips button');
  await expect(page.locator('#a-board svg').first()).toBeVisible();
});
