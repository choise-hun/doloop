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
  await expect(field).toHaveCount(0);
  await expect(open).toHaveCount(1);
  await open.click();
  await expect(field).toBeFocused();
  await field.fill('노트');
  await field.press('Escape');
  await expect(open).toBeFocused();
  await open.click();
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
  await page.click('[aria-controls=go]');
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
  await page.click('[aria-controls=go]');
  await page.fill('#goUrl','이전 계정');
  await page.locator('#go input[type=file]').setInputFiles({name:'private.txt',mimeType:'text/plain',buffer:Buffer.from('old')});
  await page.evaluate(()=>{
    const session={access_token:'test-b',user:{id:'00000000-0000-4000-8000-000000000099'}};
    window.ULAuth.getClient().auth.getSession=async()=>({data:{session},error:null});
    window.__supabaseAuthListener('SIGNED_IN',session);
  });
  await expect(page.locator('#go')).toHaveCount(0);
  await page.click('[aria-controls=go]');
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
  await page.click('[aria-controls=go]');
  await page.fill('#goUrl','   ');
  await page.click('#goPlay');
  await expect(page).toHaveURL(/practice\.html$/);
});

for(const lang of ['ko','en','ja']) test('G02 D 헤더·검색·한 열 전환 '+lang,async({page})=>{
  await page.evaluate(v=>localStorage.setItem('ulp:lang',v),lang);
  await page.reload();
  await page.click('[aria-controls=go]');
  await page.fill('#goUrl','a'.repeat(2048));
  await page.evaluate(()=>document.fonts.ready);
  for(const width of [1280,1150,1000,999,821,820,768,767,390,374,320]){
    await page.setViewportSize({width,height:900});
    for(const theme of ['light','dark']){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const result=await page.evaluate(()=>{
        const [logo,trigger,search]=['nav a[href="./"]','[aria-controls=go]','[aria-controls=globalSearch]'].map(s=>document.querySelector(s).getBoundingClientRect());
        return [document.documentElement.scrollWidth,logo.right<=trigger.left,trigger.right<=search.left,document.querySelectorAll('a button,button a,button button').length];
      });
      expect(result,lang+width+theme).toEqual([width,true,true,0]);
    }
  }
  await page.click('[aria-controls=globalSearch]');
  await expect(page.locator('#globalSearchInput')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#goUrl')).toHaveValue('a'.repeat(2048));
});

test('G04 H04 월요일 자정과 달력 오류 재시도',async({page})=>{
  let hits=0;
  await page.clock.install({time:new Date('2026-12-27T14:59:55Z')});
  await page.route('**/api/v1/sessions?*',route=>{
    hits++;
    return route.fulfill(hits===1?{status:503,json:{message:'failed'}}:{json:{sessions:[],calendar:[{date:'2026-12-27',totalSeconds:60}]}});
  });
  await page.reload();
  await expect(page.locator('#weeklyStreakCard strong')).toHaveText(['—','—','—']);
  await page.getByRole('button',{name:'다시 시도'}).first().click();
  await expect(page.locator('#weeklyStreakCard strong')).toHaveText(['1','1','1']);
  await page.clock.fastForward(6000);
  await expect(page.locator('#streakDays > span').first()).toHaveAttribute('data-date','2026-12-28');
  await expect(page.locator('#weeklyStreakCard strong')).toHaveText(['0','1','0']);
  expect(hits).toBe(3);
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

test('H01 D 닫힘에서 제목·빈 행이 높이를 차지하지 않는다',async({page})=>{
  const title=page.locator('main h1');
  await expect(title).toHaveCSS('position','absolute');
  const summary=page.locator('#weeklyStreakCard');
  const before=await summary.boundingBox();
  await page.click('[aria-controls=go]');
  await expect(page.locator('[aria-controls=go]')).toHaveAttribute('aria-expanded','true');
  expect((await summary.boundingBox()).y).toBeGreaterThan(before.y);
  await page.click('[aria-controls=go]');
  await expect(page.locator('[aria-controls=go]')).toHaveAttribute('aria-expanded','false');
  expect((await summary.boundingBox()).y).toBe(before.y);
});
