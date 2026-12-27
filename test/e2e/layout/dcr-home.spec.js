const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
test.beforeEach(async ({page}) => {
  await mockApp(page, STATES.userData);
  await page.goto('/index.html');
  await page.waitForSelector('#weeklyStreakCard');
});
test('H01 H02 LOAD D', async ({page}) => {
  const open = page.locator('nav [aria-controls="go"]');
  const field = page.locator('#goUrl');
  await expect(page.locator('#go')).toHaveCount(1);
  await expect(field).toHaveCount(1);
  await expect(open).toHaveCount(0);
  await expect(field).not.toBeFocused();
  await field.fill('노트');
  await field.press('Escape');
  await expect(field).not.toBeFocused();
  await expect(field).toHaveValue('노트');
  await expect(page.locator('#goPlay')).toHaveText('노트로 저장');
});
test('G01 G02 H05 H06 D grid', async ({page}) => {
  for (const width of [1280,1150,1000,999,821,820,768,767,390,374,320]) {
    await page.setViewportSize({width,height:900});
    for (const [id,n] of [['homeSummary',2],['homeChannels',4],['homeTools',3]]) {
      const boxes = await page.locator('[data-align-group^="'+id+':"]').evaluateAll(els=>els.map(e=>e.getBoundingClientRect().toJSON()));
      expect(boxes,id).toHaveLength(n);
      boxes.slice(1).forEach((b,i)=>{
        if(width>=1000) {
          expect(Math.abs(b.top-boxes[0].top)).toBeLessThanOrEqual(1);
          expect(Math.round(b.left-boxes[i].right)).toBe(24);
          if(n===2) expect(Math.abs(b.bottom-boxes[0].bottom)).toBeLessThanOrEqual(1);
        } else expect(b.top).toBeGreaterThanOrEqual(boxes[i].bottom);
      });
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  }
  await expect(page.locator('#songs li:last-child')).toHaveCSS('border-bottom-width','0px');
  await expect(page.locator('#weeklyStreakCard')).toHaveAttribute('href','log.html');
});

test('H02 native input, 붙여넣기 거절·허용, 연습·노트 경로 분리', async ({page})=>{
  const input=page.locator('#goUrl');
  await input.evaluate(el=>{el.value='https://youtu.be/abcdefghij1';el.dispatchEvent(new Event('input'));});
  await expect(page.locator('#goNote')).toHaveAttribute('href','notes.html?url='+encodeURIComponent('https://www.youtube.com/watch?v=abcdefghij1'));
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>{throw new Error('denied')}}}));
  await page.getByRole('button',{name:'붙여넣기'}).click();
  await expect(input).toHaveValue('https://youtu.be/abcdefghij1');
  await expect(input).toBeFocused();
  await page.evaluate(()=>{navigator.clipboard.readText=async()=> 'https://www.youtube.com/watch?v=abcdefghij1&list=PL1'});
  await page.getByRole('button',{name:'붙여넣기'}).click();
  await expect(page.locator('#goImport')).toBeVisible();
  await input.press('Enter');
  await expect(page).toHaveURL(/practice\.html\?v=abcdefghij1$/);
});
test('G03 H01 계정 변경 시 입력·첨부 제거',async ({page})=>{
  await page.fill('#goUrl','이전 계정');
  await page.locator('#go input[type=file]').setInputFiles({name:'private.txt',mimeType:'text/plain',buffer:Buffer.from('old')});
  await page.evaluate(()=>{
    const session={access_token:'test-b',user:{id:'00000000-0000-4000-8000-000000000099'}};
    window.ULAuth.getClient().auth.getSession=async()=>({data:{session},error:null});
    window.__supabaseAuthListener('SIGNED_IN',session);
  });
  await expect(page.locator('#go')).toHaveCount(1);
  await expect(page.locator('#goUrl')).toHaveValue('');
  await expect(page.locator('#go')).not.toContainText('private.txt');
});
test('G04 H05 H06 기능 끄기·채널 보조 동작·공백 시작',async({page})=>{
  await page.evaluate(()=>localStorage.setItem('ulp-feature-community','0'));
  await page.reload();
  await expect(page.locator('#betterPlayerBtn')).toBeVisible();
  await expect(page.locator('#feedChannel,#homeCommunityBanner,#discover')).toHaveCount(0);
  await expect(page.locator('#modes a')).toHaveCount(3);
  await page.locator('#betterFrame summary').click();
  await expect(page.locator('#betterFrame a[href^="chords.html#"]:visible')).toHaveCount(7);
  await expect(page.locator('#notionLinks a[href="settings.html#links"]')).toHaveCount(3);
  await page.fill('#goUrl','   ');
  await page.click('#goPlay');
  await expect(page).toHaveURL(/practice\.html$/);
});

for(const lang of ['ko','en','ja']) test('G02 D 헤더·검색·한 열 전환 '+lang,async({page})=>{
  await page.evaluate(v=>localStorage.setItem('ulp:lang',v),lang);
  await page.reload();
  await page.fill('#goUrl','a'.repeat(2048));
  await page.evaluate(()=>document.fonts.ready);
  for(const width of [1280,1150,1000,999,821,820,768,767,390,374,320]){
    await page.setViewportSize({width,height:900});
    for(const theme of ['light','dark']){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const result=await page.evaluate(()=>{
        const [logo,search]=['nav a[href="./"]','[aria-controls=globalSearch]'].map(s=>document.querySelector(s).getBoundingClientRect());
        return [document.documentElement.scrollWidth,logo.right<=search.left,document.querySelectorAll("[aria-controls=go]").length,document.querySelectorAll('a button,button a,button button').length];
      });
      expect(result,lang+width+theme).toEqual([width,true,0,0]);
    }
  }
  await page.click('[aria-controls=globalSearch]');
  await expect(page.locator('#globalSearchInput')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#goUrl')).toHaveValue('a'.repeat(2048));
});

test('G04 H04 월요일 자정과 달력 오류 재시도',async({page})=>{
  let hits=0, release;
  await page.clock.install({time:new Date('2026-12-27T14:59:55Z')});
  await page.route('**/api/v1/sessions?*',route=>{
    hits++;
    if (hits===3) return new Promise(resolve=>{ release=resolve; }).then(()=>route.fulfill({json:{sessions:[],calendar:[{date:'2026-12-27',totalSeconds:60}]}}));
    return route.fulfill(hits===1?{status:503,json:{message:'failed'}}:{json:{sessions:[],calendar:[{date:'2026-12-27',totalSeconds:60}]}});
  });
  await page.reload();
  await expect(page.locator('#weeklyStreakCard strong')).toHaveText(['—','—','—']);
  await expect(page.locator('#goPhrase')).toHaveText('Let it happen');
  await page.getByRole('button',{name:'다시 시도'}).first().click();
  await expect(page.locator('#weeklyStreakCard strong')).toHaveText(['1','1','1']);
  await page.clock.fastForward(6000);
  await expect(page.locator('#streakDays > span').first()).toHaveAttribute('data-date','2026-12-28');
  await expect.poll(()=>hits).toBe(3);
  await expect(page.locator('#goPhrase')).toHaveText('Let it happen');
  release();
  await expect(page.locator('#weeklyStreakCard strong')).toHaveText(['0','1','0']);
  expect(hits).toBe(3);
  await expect(page.locator('#goPhrase')).toHaveText('Do you have the time?');
});

test('H05 제목·통계·그래프·요약과 각 채널의 클릭 대상',async({page})=>{
  for(const [selector,href] of [['#weeklyStreakCard','log.html'],['#betterPlayerBtn','practice.html'],['#betterChordsBtn','chords.html'],['#recentNoteCard','notes.html'],['#feedChannel','community.html'],['#recentSongGo','practice.html']]){
    const link=page.locator(selector);
    await expect(link).toBeVisible();
    expect((await link.getAttribute('href')).split('?')[0]).toBe(href);
    const events=[];
    await link.evaluate(el=>{
      el.dataset.count='0';
      el.addEventListener('click',e=>{e.preventDefault();el.dataset.count=String(Number(el.dataset.count)+1)});
    });
    for(const child of await link.locator(':scope > *').all()){
      await child.evaluate(el=>el.scrollIntoView({block:'center'}));
      const b=await child.boundingBox();
      await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
      events.push(selector);
    }
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(link).toHaveAttribute('data-count',String(events.length+1));
  }
});

test('H01 상시 입력 초점 전후 본문 위치 유지',async({page})=>{
  await expect(page.locator('main h1')).toHaveCSS('position','absolute');
  const summary=page.locator('#weeklyStreakCard');
  await page.evaluate(()=>document.fonts.ready);
  await expect(page.locator('#goPhrase')).not.toBeEmpty();
  const before=await summary.boundingBox();
  await page.click('#goUrl');
  await expect(page.locator('#goPhrase')).toHaveCSS('opacity','0.42');
  expect((await summary.boundingBox()).y).toBe(before.y);
  await page.keyboard.press('Escape');
  expect((await summary.boundingBox()).y).toBe(before.y);
});

test('HM-1 H3 IME·붙여넣기 지연과 취소', async ({page}) => {
  const input = page.locator('#goUrl');
  await input.fill('초안');
  for (const flags of [{isComposing:true}, {keyCode:229}]) {
    for (const key of ['Enter','Escape']) {
      expect(await input.evaluate((el,init) => el.dispatchEvent(new KeyboardEvent('keydown',
        {...init,bubbles:true,cancelable:true})), {...flags,key})).toBe(false);
      await expect(input).toBeFocused();
    }
  }
  await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{value:{
    readText: () => new Promise((ok,fail) => { window.finishPaste = denied => denied ? fail() : ok('늦은 글'); })
  }}));
  for (const action of ['Escape','input','file']) {
    await page.getByRole('button',{name:'붙여넣기'}).click();
    if (action==='Escape') await page.keyboard.press('Escape');
    if (action==='input') await input.fill('수정');
    if (action==='file') await page.locator('#go input[type=file]').setInputFiles({name:'a.pdf',mimeType:'application/pdf',buffer:Buffer.from('a')});
    await page.evaluate(deny => window.finishPaste(deny),action==='input');
    await expect(input).toHaveValue(action==='Escape'?'초안':'수정');
    await expect(page.locator('#goMsg')).toHaveCount(0);
    if (action!=='input') await expect(input).not.toBeFocused();
  }
});

for (const lang of ['ko','en','ja']) test('HM-1 H4 문구·버튼 경계 '+lang, async ({page}) => {
  await page.evaluate(v=>localStorage.setItem('ulp:lang',v),lang);
  await page.route('**/api/v1/sessions?*',r=>r.fulfill({json:{calendar:[],sessions:[]}}));
  await page.reload();
  const input=page.locator('#goUrl');
  await expect(page.locator('#goPhrase')).toHaveText('Do you have the time?');
  await page.evaluate(()=>document.fonts.ready);
  await input.focus();
  for (const button of await page.locator('#go button').all()) {
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
  }
  for (const width of [1280,1150,1000,999,820,768,390,320]) {
    await page.setViewportSize({width,height:900});
    const wide=width>=1000;
    await expect(input).toHaveCSS('font-size',wide?'32px':'24px');
    const phrase = page.locator('#goPhrase');
    await expect(phrase).toHaveCSS('font-size',wide ? Math.min(82,width*7/100)+'px' : '48px');
    await expect(phrase).toHaveCSS('font-weight','800');
    await expect(phrase.locator('i')).toHaveCSS('width','5px');
    for (const theme of ['dark','light']) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      for (const value of ['', 'https://www.youtube.com/playlist?list=PL1']) {
        await input.fill(value);
        await expect(page.locator(value?'#goImport':'#goPlay')).toBeVisible();
        for (const scale of [1,2]) {
          const errors=await page.locator('#go').evaluate((form,scale)=>{
            const els=['#goPhrase','#goUrl','button[title]','button[title]:nth-of-type(2)','#goPlay,#goImport'].map(s=>form.querySelector(s));
            if (scale===2) for (const el of els) el.style.fontSize=parseFloat(getComputedStyle(el).fontSize)*2+'px';
            const [p,i,a,b,c]=els.map(el=>el.getBoundingClientRect());
            const mid=r=>r.top+r.height/2;
            const wide=innerWidth>=1000;
            const errors=[];
            if (document.documentElement.scrollWidth>innerWidth || els.some(el=>el.tagName!=='INPUT' && el.scrollWidth>el.clientWidth+1)) errors.push('overflow');
            if (p.left<i.left-1 || p.right>i.right+1 || p.bottom>i.bottom+1 || p.top<i.top-1) errors.push('phrase');
            if (a.right>b.left || b.right>c.left || [a,b].some(r=>Math.abs(mid(r)-mid(c))>1 || r.height<44)) errors.push('actions');
            if (wide ? i.right>a.left || Math.abs(mid(i)-mid(c))>1 : i.bottom>Math.min(a.top,c.top)) errors.push('entry');
            if (i.height<(wide?92:124) || c.height<(wide?64:52)) errors.push('height');
            for (const el of els) el.style.removeProperty('font-size');
            return errors;
          },scale);
          expect(errors,[width,theme,value,scale].join('/')).toEqual([]);
        }
      }
      await input.fill('');
      await page.locator('#go input[type=file]').setInputFiles({name:'long'.repeat(48)+'.pdf',mimeType:'application/pdf',buffer:Buffer.from('a')});
      await expect(page.locator('#goPhrase')).toHaveText('Add a line');
      const remove = page.locator('#go button').filter({hasText:'longlong'});
      await remove.evaluate(el=>el.style.fontSize=parseFloat(getComputedStyle(el).fontSize)*2+'px');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      await remove.click();
      await expect(page.locator('#goPhrase')).toHaveText('Do you have the time?');
    }
  }
});

test('HM-1 H3 입력 분류별 설명과 장식, 파일 우선·제거', async ({page}) => {
  const input = page.locator('#goUrl');
  await expect(input).toHaveAccessibleName('영상 링크 또는 글');
  const video = 'https://youtu.be/abcdefghij1';
  for (const [value, hint, arrow] of [
    [' ', '영상 링크는 연습으로, 글과 파일은 노트로 이어져요.', true],
    ['메모', '적은 그대로 노트가 돼요.', false],
    ['https://www.youtube.com/playlist?list=PL1', '목록의 곡을 한 번에 가져와요.', false],
    [video, '이 영상으로 바로 연습해요.', true],
  ]) {
    await input.fill(value);
    await expect(input).toHaveAccessibleDescription(hint);
    await expect(page.locator('#goPhrase')).toBeHidden();
    await expect(page.locator('#goPlay svg')).toHaveCount(arrow ? 1 : 0);
  }
  await page.locator('#go input[type=file]').setInputFiles({name:'a.pdf',mimeType:'application/pdf',buffer:Buffer.from('a')});
  await expect(input).toHaveAccessibleDescription('글을 함께 적으면 노트 하나에 담겨요.');
  await expect(page.locator('#goPick,#goPlay svg')).toHaveCount(0);
  await page.getByText(/첨부 빼기/).click();
  await expect(input).toHaveValue(video);
  await expect(page.locator('#goPick')).toBeVisible();
});
