// DCR-1 G02: 글자 크기 2배에서도 페이지가 가로로 넘치지 않고 하단 탭 글자가 겹치지 않는다
const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const { COMMUNITY_PRO_ME, communityRoutes } = require('../support/community-fixtures');

const date = '2026-12-10';
const PAGES = [
  ['HOME', 'index.html', '#songs li:nth-child(2)'],
  ['TRAILS', 'log.html', '#daySessions .take-row'],
  ['PLAYER', 'practice.html?v=abcdefghij1', '#songRecord .take-row'],
  ['PRACTICE', 'chords.html', '[data-testid=practice-laps]'],
  ['FEED', 'community.html', '#communityPostsRow'],
  ['LOGS', 'community.html#logs', '[data-align-group="scope:center-y"]'],
  ['NOTES', 'notes.html', '#notesList'],
];

async function doubleText(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const sizes = Array.from(document.querySelectorAll('body, body *')).filter(el => el instanceof HTMLElement)
      .map(el => [el, parseFloat(getComputedStyle(el).fontSize)]);
    for (const [el, size] of sizes) el.style.fontSize = 2 * size + 'px';
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

for (const [name, path, ready] of PAGES) test('G02 글자 200% ' + name, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(date + 'T03:00:00Z'));
  const song = { ...STATES.userData.songs[0], title: 'Sunny' };
  const session = { date, id: 'sun', songId: song.id, videoId: song.videoId, songTitle: 'Sunny', seconds: 1500, minutes: 25, loops: 13, memo: '' };
  // 펼친 테이크까지 검사한다
  const takes = name !== 'PLAYER' && name !== 'TRAILS' ? [] : [{ id: 'tk', sessionId: 'sun', recordedAt: date + 'T01:00:00Z', durationSec: 31, mime: 'audio/webm', storage: 'supabase', storageKey: 'tk', memo: '' }];
  await mockApp(page, { ...STATES.userData, me: COMMUNITY_PRO_ME, routes: communityRoutes(),
    songDetail: { song, sessions: [session], takes },
    sessions: { summary: { thisWeekSeconds: 1500, thisMonthSeconds: 1500 }, calendar: [{ date, totalSeconds: 1500, level: 2 }], sessions: [{ ...session, takes }] } });
  await page.goto('/' + path);
  if (name === 'PRACTICE') await page.getByRole('button', { name: /^CORE/ }).click();
  await expect(page.locator(ready).first()).toBeVisible();
  if (name === 'PLAYER' || name === 'TRAILS') await page.locator('.take-head').first().click();
  await doubleText(page);
  const result = await page.evaluate(() => {
    // 자체 스크롤 영역 안의 내용은 페이지 넘침이 아니다
    const clipped = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
    const wide = Array.from(document.querySelectorAll('body *')).filter(el => el.getBoundingClientRect().right > innerWidth + 1 && !clipped(el))
      .map(el => el.tagName + '#' + el.id + '.' + (el.getAttribute('class') || '') + ' ' + Math.round(el.getBoundingClientRect().right));
    const tabs = Array.from(document.querySelectorAll('nav')).find(n => getComputedStyle(n).position === 'fixed');
    const labels = Array.from(tabs.querySelectorAll('a')).map(a => {
      const range = document.createRange();
      range.selectNodeContents(a);
      const box = range.getBoundingClientRect(), own = a.getBoundingClientRect();
      return { left: box.left, right: box.right, over: box.left < own.left - 1 || box.right > own.right + 1 || box.bottom > own.bottom + 1 };
    });
    return { scroll: document.documentElement.scrollWidth, wide, labels };
  });
  expect.soft(result.wide).toEqual([]);
  expect.soft(result.scroll).toBe(390);
  expect(result.labels).toHaveLength(5);
  result.labels.forEach((label, i) => {
    expect.soft(label.over, 'tab ' + i).toBe(false);
    if (i) expect.soft(label.left, 'tab ' + i).toBeGreaterThanOrEqual(result.labels[i - 1].right);
  });
});

for (const lang of ['ko','ja','en']) for (const minutes of [999,1000]) {
  test('HM2 B10 본문 확대 '+lang+' '+minutes, async ({page})=>{
    await page.clock.setFixedTime(new Date('2026-12-27T03:00:00Z'));
    await mockApp(page,{...STATES.userData,local:{'ulp:lang':lang},sessions:{calendar:[{date:'2026-12-27',totalSeconds:minutes*60}],sessions:[]}});
    await page.goto('/');
    await expect(page.locator('#weeklyStreakCard strong')).toHaveText([String(minutes),'1']);
    await expect(page.locator('#streakDays span')).toHaveText(({ko:'월 화 수 목 금 토 일',ja:'月 火 水 木 金 土 日',en:'Mo Tu We Th Fr Sa Su'})[lang].split(' '));
    if (lang==='en') await expect(page.locator('#streakChallengeBar + span')).toHaveText('Streakday');
    await page.locator('#recentNoteTitle').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    for(const width of [320,374,375,390,768,820,999,1000,1150,1280]){
      await page.setViewportSize({width,height:900});
      const failures = await page.evaluate(({width,minutes})=>{
        const bad=[];
        const root=document.documentElement;
        const card=document.querySelector('#weeklyStreakCard');
        const number=card.querySelector('strong');
        const size=width<=374 || minutes>=1000 ? Math.max(48,Math.min(82,width*.07)) : 96;
        if(Math.abs(parseFloat(getComputedStyle(number).fontSize)-size)>.1) bad.push('size');
        for(const theme of ['light','dark']){
          root.dataset.theme=theme;
          const sizes=[...document.querySelectorAll('main,main *')].filter(el=>el instanceof HTMLElement)
            .map(el=>[el,parseFloat(getComputedStyle(el).fontSize)]);
          for(const scale of [1,2]){
            if(scale===2) for(const [el,px] of sizes) el.style.fontSize=px*2+'px';
            if(root.scrollWidth>width) bad.push([theme,scale,root.scrollWidth]);
            for(const el of document.querySelectorAll('#streakDays span,#weeklyStreakCard strong,#progRefBox button, #homeCommunityBanner')){
              if(el.scrollWidth>el.clientWidth+1) bad.push([scale,el.tagName,el.innerText,el.scrollWidth,el.clientWidth]);
            }
            for(const el of document.querySelectorAll('main a,main button')){
              if(el.offsetHeight && el.getBoundingClientRect().height<43.9) bad.push(['touch',el.id,el.innerText]);
            }
          }
          for(const [el] of sizes) el.style.removeProperty('font-size');
        }
        return bad;
      },{width,minutes});
      expect.soft(failures,lang+width).toEqual([]);
    }
  });
}

// HM-3 §5. Measure the actual painted tracks and controls after each font change.
async function weekGeometry(page, scale, settings) {
  const errors = await page.evaluate(({scale, settings}) => {
    const failures = [];
    const rect = el => el.getBoundingClientRect();
    const near = (name, actual, expected) => {
      if (Math.abs(actual - expected) > 1) failures.push([name, actual, expected]);
    };
    const fits = (el, parent) => {
      const r = rect(el), p = rect(parent);
      if (!r.width || !r.height || r.left < p.left-1 || r.right > p.right+1 ||
          el.scrollWidth > el.clientWidth+1 ||
          (getComputedStyle(el).overflowY !== 'visible' && el.scrollHeight > el.clientHeight+1))
        failures.push(['overflow', el.textContent, r.width, el.scrollWidth, r.left, r.right]);
    };
    // Font ascent can exceed line-height with visible overflow. Check text against adjacent content.
    const separate = (a,b) => {
      const range = document.createRange();
      range.selectNodeContents(a);
      const x = range.getBoundingClientRect();
      range.selectNodeContents(b);
      const y = range.getBoundingClientRect();
      if (x.right > y.left+1 && x.left < y.right-1 && x.bottom > y.top+1 && x.top < y.bottom-1)
        failures.push(['overlap',a.textContent,b.textContent]);
    };
    if (document.documentElement.scrollWidth > innerWidth) failures.push('page overflow');
    if (settings) {
      const section = document.querySelector('#weekView');
      const summary = section.closest('details').querySelector('summary');
      const buttons = [...section.querySelectorAll('button')];
      separate(summary.firstElementChild,summary.lastElementChild);
      for (const el of [section, summary, ...summary.children]) fits(el, summary.parentElement);
      for (const button of buttons) {
        fits(button, section);
        if (rect(button).height < 44) failures.push('touch');
        near('top', rect(button).top, rect(buttons[0]).top);
        near('bottom', rect(button).bottom, rect(buttons[0]).bottom);
      }
      near('pair', rect(buttons[0]).right, rect(buttons[1]).left);
      near('left', rect(summary).left, rect(section).left);
      near('right', rect(summary).right, rect(section).right);
      return failures;
    }
    const week = document.querySelector('#streakDays'), card = week.closest('a');
    const prev = rect(card.previousElementSibling), current = rect(card);
    const desktop = innerWidth >= 1000;
    if (desktop) {
      near('columns',current.width,prev.width);
      near('gap',current.left-prev.right,64);
      near('top',current.top,prev.top);
      near('bottom',current.bottom,prev.bottom);
    } else near('gap',current.top-prev.bottom,44);
    near('height',rect(week).height,desktop ? 96 : 112);
    near('stats',rect(week).top-rect(week.previousElementSibling).bottom,32);
    for (const num of card.querySelectorAll('strong')) {
      fits(num, num.parentElement);
      separate(num, num.nextElementSibling);
    }
    const color = token => {
      const probe = document.createElement('div');
      probe.style.color = 'var(--'+token+')';
      week.append(probe);
      const result = getComputedStyle(probe).color;
      probe.remove();
      return result;
    };
    const days = [...week.children];
    const baseline = rect(days[0].querySelector('small')).top-8;
    days.forEach((day, index) => {
      const bar = day.querySelector('i'), label = day.querySelector('small');
      fits(label, day);
      near('width', rect(day).width, (rect(week).width-60)/7);
      if (index) near('gap', rect(day).left-rect(days[index-1]).right,10);
      near('base', rect(bar).bottom, baseline);
      near('label', rect(label).top, baseline+8);
      near('bar',rect(bar).height,(baseline-rect(week).top)*[.04,.34,.67,1][day.dataset.count]);
      near('font', parseFloat(getComputedStyle(label).fontSize),14*scale);
      const played = day.dataset.practiced === '1';
      if (getComputedStyle(bar).backgroundColor !== color(day.dataset.today ? 'orange-vivid' : played ? 'ink' : 'surface3')
        || getComputedStyle(label).color !== color(played ? 'ink' : 'muted')
        || (played && getComputedStyle(label).fontWeight !== '700')) failures.push(['color', index]);
    });
    return failures;
  }, {scale, settings});
  expect(errors, page.viewportSize().width+'px ×'+scale).toEqual([]);
}

for (const lang of ['ko','en','ja']) for (const theme of ['light','dark']) {
  test('HM3 W07 '+lang+' '+theme, async ({page}) => {
    test.setTimeout(90000);
    await page.clock.setFixedTime(new Date('2026-12-26T03:00:00Z'));
    const calendar = [0,1,1200,2400,60,theme === 'light' ? 600000 : 0]
      .map((totalSeconds,i) => ({date:'2026-12-'+(21+i),totalSeconds}));
    await mockApp(page, {...STATES.userData,me:{locale:lang},sessions:{calendar,sessions:[]},
      local:{'ulp:theme':theme,'ulp:lang':lang,'ulp:week-view':'bars'}});
    for (const settings of [true,false]) {
      await page.goto(settings ? '/settings.html#weekView' : '/index.html');
      if (settings) await expect(page.locator('#weekView')).toBeFocused();
      for (const width of [320,374,390,768,820,999,1000,1150,1280]) {
        await page.setViewportSize({width,height:900});
        await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
        const items = page.locator(settings ? '#weekView button:visible' : '#streakDays > span[data-count] i:visible');
        await expect(items).toHaveCount(settings ? 2 : 7);
        if (settings) {
          await page.focus('#weekView');
          await page.keyboard.press('Tab');
          await expect(items.first()).toBeFocused();
        } else {
          await expect(page.locator('#weeklyStreakCard strong').first()).toHaveText(theme === 'light' ? '10000' : '0');
          await page.focus('#weeklyStreakCard');
          await expect(page.locator('#weeklyStreakCard')).toBeFocused();
        }
        await page.evaluate(() => document.fonts.ready);
        await weekGeometry(page,1,settings);
        const original = await page.evaluateHandle(() => [...document.querySelectorAll('body, body *')]
          .filter(el => el instanceof HTMLElement).map(el => [el, el.style.fontSize]));
        await doubleText(page);
        await weekGeometry(page,2,settings);
        await original.evaluate(entries => { for (const [el, size] of entries) el.style.fontSize = size; });
        await original.dispose();
      }
    }
  });
}
