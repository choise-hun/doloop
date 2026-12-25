const { test, expect } = require('@playwright/test');
const { mockApp, STATES } = require('../support/mock-app');
const { COMMUNITY_FREE_ME, communityRoutes } = require('../support/community-fixtures');

for (const day of ['10','25']) test('G01 Sunny 12.'+day, async ({page}) => {
  const date = '2026-12-'+day;
  await page.clock.setFixedTime(new Date(date+'T03:00:00Z'));
  const takes = day === '10' ? [] : [{id:'tk',sessionId:'sun',durationSec:31,recordedAt:date+'T01:00:00Z',storage:'supabase'}];
  await mockApp(page,{...STATES.userData,sessions:{summary:{thisWeekSeconds:1500,thisMonthSeconds:1500},
    calendar:[{date,totalSeconds:1500,level:2}],sessions:[{date,id:'sun',songId:'s',videoId:'abcdefghij1',songTitle:'Sunny',seconds:1500,minutes:25,loops:13,takes,memo:''}]}});
  await page.goto('/log.html');
  const memo = page.locator('#daySessions textarea');
  await expect(memo).toBeVisible();
  await memo.scrollIntoViewIfNeeded();
  const card=page.locator('#daySessions [data-surface="day"]');
  await expect(card).toContainText('Sunny');
  const check = async () => {
    await expect(memo).toHaveCSS('border-bottom-width','0px');
    await expect(card).toHaveCSS('border-bottom-width','0px');
    await expect(page.locator('#agendaPanel')).toHaveCSS('border-width','0px');
  };
  await check();
  for (const text of ['', '리프']) {
    await memo.fill(text);
    await check();
    await expect(memo).toHaveCSS('outline-style','solid');
  }
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  let attempts=0;
  await page.route('**/api/v1/sessions/sun',async route=>{
    expect(route.request().method()).toBe('PATCH');
    await gate;
    attempts++;
    await route.fulfill(attempts===1 ? {status:500,json:{message:'failed'}} : {json:{ok:true}});
  });
  const save=card.getByRole('button',{name:'메모 저장'});
  await save.click();
  await expect(save).toBeDisabled();
  await check();
  release();
  await expect(save).toBeEnabled();
  await expect(memo).toHaveValue('리프');
  await check();
  await save.click();
  await expect(card).toContainText('저장됨');
  await check();
  expect(attempts).toBe(2);
});
for(const [path,selector] of [['practice.html?v=abcdefghij1','#playerTransport'],['chords.html','[data-testid="practice-laps"] >> xpath=..'],
  ['community.html','[data-row-appearance="feed"]'],['notes.html','#notesList']]) {
  test('G01 '+path,async ({page})=>{
    await mockApp(page,{...STATES.userData,me:COMMUNITY_FREE_ME,routes:communityRoutes()});
    await page.goto('/'+path);
    if(path==="chords.html") await page.getByRole("button",{name:/^CORE/}).click();
    const target=page.locator(selector).first();
    await expect(target).toBeVisible();
    await target.scrollIntoViewIfNeeded();
    await expect(target).toHaveCSS('border-bottom-width','0px');
    if(path==='community.html') await expect(target).toHaveCSS('border-top-width','0px');
  });
}

test('G01 NOTES 진행 검색 → 통계 → 목록',async ({page})=>{
  await mockApp(page,STATES.guest);
  await page.goto('/progressions.html');
  const search=page.locator('#progSearch');
  await expect(search).toBeVisible();
  await expect(search.locator('..')).toHaveCSS('border-bottom-width','0px');
  for(const id of ['progRatios','progList']){
    const el=page.locator('#'+id);
    await expect(el).toBeVisible();
    await expect(el).toHaveCSS('border-top-width','2px');
    await expect(el).toHaveCSS('border-bottom-width','0px');
  }
});

test('G01 G02 TRAILS는 한 위치에 기준선과 선택선, LOGS는 기준선 없이 선택선만',async ({page})=>{
  await mockApp(page,{...STATES.userData,me:COMMUNITY_FREE_ME,routes:communityRoutes()});
  await page.goto('/log.html');
  const selected=page.locator('#logTabs [aria-selected=true]');
  await expect(selected).toBeVisible();
  expect(await selected.evaluate(el=>{
    let parent=el.parentElement;
    while(parent && getComputedStyle(parent).borderBottomWidth==='0px') parent=parent.parentElement;
    return [getComputedStyle(parent).borderBottomWidth,Math.round(parent.getBoundingClientRect().bottom-el.getBoundingClientRect().bottom)];
  })).toEqual(['1px',0]);
  await page.goto('/community.html#logs');
  const scope=page.locator('[data-align-group="scope:center-y"][aria-pressed=true]');
  await expect(scope).toBeVisible();
  await expect(scope.locator('..')).toHaveCSS('border-bottom-width','0px');
  expect(await scope.evaluate(el=>getComputedStyle(el).boxShadow)).toContain('0px -3px 0px 0px inset');
});

// Read the rendered band rather than assuming the line comes from a border.
// Canvas sees pseudo-elements, gradients, SVG and inset shadows in the same pass.
async function bands(page, row) {
  await expect(row).toBeVisible();
  await row.evaluate(el=>el.scrollIntoView({block:'center'}));
  const box=await row.boundingBox();
  const clip={x:Math.round(box.x),y:Math.round(box.y)-10,width:Math.floor(box.width),height:22};
  const png=await page.screenshot({clip,scale:'css'});
  return page.evaluate(async bytes=>{
    const img=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
    const canvas=document.createElement('canvas');
    canvas.width=img.width;
    canvas.height=img.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    const {data}=ctx.getImageData(0,0,img.width,img.height);
    const pixels=[];
    for(let y=0;y<img.height;y++){
      const samples=[.05,.25,.5,.75,.95].map(x=>4*(img.width*y+Math.floor(x*img.width)));
      pixels.push(samples.every(k=>[0,1,2].some(c=>Math.abs(data[k+c]-data[c])>4)));
    }
    return pixels.map(on=>on?'1':'0').join('').match(/1+/g)?.map(s=>s.length)??[];
  },Array.from(png));
}

test('G01 반복 행 1px과 가짜 선 반례',async({page})=>{
  await mockApp(page,STATES.userData);
  await page.goto('/index.html');
  const row=page.locator('#modes li').nth(1);
  for(const theme of ['light','dark']){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    expect(await bands(page,row)).toEqual([1]);
    await row.evaluate(el=>el.style.boxShadow='0 -5px 0 -1px var(--ink)');
    expect(await bands(page,row)).not.toEqual([1]);
    await row.evaluate(el=>el.style.removeProperty('box-shadow'));
    expect(await bands(page,row)).toEqual([1]);
  }
});
