'use strict';
// Run after npm run build. Override CHROME_PATH for a nonstandard Chrome installation.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');

function listen(server){
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('Planner server did not start')),10000);
    const fail=err=>{clearTimeout(timeout);reject(err);};
    server.once('error',fail);
    server.once('exit',code=>fail(new Error('Server exited with code '+code)));
    let log='';
    server.stdout.on('data',chunk=>{
      log+=chunk;
      const url=log.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
      if(url){clearTimeout(timeout);resolve(url);}
    });
  });
}

async function testAppearance(page){
  const film=page.locator('#lp-film');
  const control=action=>page.locator('#lp-welcome [data-lp="'+action+'"]').click();
  const box=page.locator('.lp-config[open]');
  const slider=key=>box.locator('[data-lp-range="'+key+'"]');
  const customLoaded=()=>page.waitForFunction(()=>{
    const v=document.querySelector('#lp-film');
    return v.currentSrc.startsWith('blob:')&&v.readyState>=2&&v.videoWidth>0;
  });
  await page.waitForFunction(()=>document.querySelector('#lp-film').currentTime>0);
  await page.keyboard.press('ControlOrMeta+k');
  assert.equal(await page.locator('dialog[open]').count(),0);
  await control('motion');
  assert(await film.evaluate(v=>v.paused&&v.muted&&v.loop));
  await control('appearance');
  await slider('blur').press('ArrowLeft');
  await slider('opacity').press('ArrowRight');
  await box.locator('input[type=file]').setInputFiles(path.join(root,'assets/breeze.webm'));
  await customLoaded();
  assert.equal(await page.locator('.lp-island').isVisible(),false);
  await page.reload();
  await customLoaded();
  assert(await film.evaluate(v=>v.paused));
  await control('appearance');
  assert.equal(await slider('blur').inputValue(),'23');
  assert.equal(await slider('opacity').inputValue(),'75');
  assert.equal(await box.locator('[data-lp-filename]').textContent(),'breeze.webm');
  await box.locator('[data-lp=reset-film]').click();
  await box.locator('[data-lp=reset-glass]').click();
  assert.equal(await slider('blur').inputValue(),'24');
  assert.equal(await slider('opacity').inputValue(),'74');
  await box.locator('.lp-done').click();
  await control('motion');
  await page.waitForFunction(()=>{
    const v=document.querySelector('#lp-film');
    return v.currentSrc.endsWith('/assets/breeze.webm')&&!v.paused&&v.currentTime>0;
  });
  assert(await page.locator('.lp-island').isVisible());
  await film.evaluate(v=>{window.sceneVideo=v;v.onemptied=()=>{window.sceneVideo=null;};});
}

async function exercise(page){
  const el=sel=>page.locator(sel).first();
  const click=sel=>el(sel).click();
  const action=name=>click('[data-do="'+name+'"]');
  const field=(key,value)=>el('dialog[open] [name="'+key+'"]').fill(value);
  const submit=()=>click('dialog[open] button[type=submit]');
  const go=async name=>{
    if(await el('#mobile-nav').isVisible())await click('#mobile-nav [data-do=drawer]');
    await click('#sidebar .side-links [data-route="'+name+'"]');
    await el('#page .content.'+name).waitFor();
  };
  const task=title=>page.locator('.task-row').filter({hasText:title});
  const create=async title=>{await field('title',title);await submit();};
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  await testAppearance(page);
  await click('#lp-welcome [data-lp=guest]');
  await el('html[data-stage=desk]').waitFor();
  await el('#clock-widget .ft-digits').waitFor();
  await go('tasks');
  await go('home');
  assert(await page.locator('#lp-film').evaluate(v=>window.sceneVideo===v&&!v.paused));
  console.log('Custom movie, playback controls, glass settings and seamless workspace entry passed');
  await action('task-add');
  await field('time','09:25');
  await create('کار روزانه آزمایشی');
  await page.reload();
  const daily=task('کار روزانه آزمایشی');
  await daily.locator('.tick').click();
  assert.equal(await daily.locator('.tick').getAttribute('aria-checked'),'true');
  await daily.locator('.task-name').click();
  await create('بازبینی روزانه');
  await task('بازبینی روزانه').locator('.task-more').click();
  await action('delete');
  await click('.confirm [type=submit]');
  assert.equal(await task('بازبینی روزانه').count(),0);

  await go('habits');
  await action('habit-add');
  await create('یادگیری روزانه');
  const habit=page.locator('.habit-row').filter({hasText:'یادگیری روزانه'}).locator('.habit-check.chosen');
  await habit.click();
  await page.reload();
  assert.equal(await habit.getAttribute('aria-pressed'),'true');
  console.log('Daily tasks and habit persistence passed');

  await go('projects');
  await click('[data-pj=new]');
  await click('[data-pj=date]');
  await click('.pc-dialog [data-pc=today]');
  await create('پروژه نمونه');
  await click('[data-stage=doing] .pj-add');
  await page.selectOption('[name=priority]','high');
  await click('[data-pj=add-sub]');
  await el('.pj-sub-row input[type=text]').fill('قدم اول');
  await create('نوشتن گزارش');
  await click('[data-stage=doing] .pj-checklist summary');
  await click('[data-pj=subtask]');
  await page.selectOption('[data-pj=stage]','done');
  assert.equal(await el('.pj-ring').getAttribute('aria-valuenow'),'100');
  await go('tasks');
  const shared=task('نوشتن گزارش');
  assert.match(await shared.locator('.pj-summary').innerText(),/پروژه نمونه.*اولویت زیاد.*۱ از ۱/);
  await shared.locator('.tick').click();
  await go('projects');
  await page.reload();
  await el('[data-stage=todo] .pj-task').waitFor();
  await click('.pj-checklist summary');
  assert(await el('[data-pj=subtask]').isChecked());
  await page.dragAndDrop('.pj-task','[data-stage=doing]');
  await el('[data-stage=doing] .pj-task').waitFor();
  console.log('Project board, subtasks and daily task synchronization passed');

  await go('notes');
  await click('[data-nt=new]');
  await el('.nt-title').fill('خلاصه جلسه');
  const editor=el('.nt-text');
  await editor.fill('موضوعات آزمایشی');
  await editor.press('ControlOrMeta+a');
  await click('[data-nt=bold]');
  await click('[data-nt=paper]');
  await click('[data-nt=style][data-id=grid]');
  await page.reload();
  await go('home');
  await action('search');
  await el('.search-input input').fill('موضوعات آزمایشی');
  await click('.results button');
  assert.equal(await el('.nt-title').inputValue(),'خلاصه جلسه');
  assert.equal(await el('.nt-paper').getAttribute('data-paper'),'grid');
  assert.equal(await el('.nt-text :is(b,strong)').innerText(),'موضوعات آزمایشی');
  console.log('Rich text, paper style and global search passed');

  await go('finance');
  const transaction=async (kind,title,amount)=>{
    await click('[data-fn=expense]');
    await el('.fn-selector input[name=kind][value="'+kind+'"]').check();
    await field('amount',amount);
    await create(title);
    await page.locator('.fn-row').filter({hasText:title}).waitFor();
  };
  await transaction('income','درآمد نمونه','۱۲۰۰۰۰');
  await transaction('expense','خرید نمونه','25000');
  await click('[data-fn=tab][data-ref=goals]');
  await click('[data-fn=goal]');
  await field('amount','50000');
  await create('هدف نمونه');
  await click('[data-fn=deposit]');
  await field('amount','10000');
  await submit();
  await click('[data-fn=tab][data-ref=loans]');
  await click('[data-fn=loan]');
  await field('amount','5000');
  await field('count','3');
  await create('وام نمونه');
  await click('[data-fn=pay]');
  await submit();
  await page.reload();
  const stats=await page.evaluate(()=>Finance.stats());
  assert.equal(stats.balance,90000);
  assert.equal(stats.saved,10000);
  assert.equal(stats.available,80000);
  assert.equal(stats.remaining,10000);
  console.log('Income, expense, savings and installment balances passed');

  await go('calendar');
  await click('[data-sch=new]');
  await field('start','13:20');
  await field('end','14:40');
  await click('.sch-swatches label:nth-child(2)');
  await create('جلسه ساخت سایت');
  await page.reload();
  await click('.sch-item');
  assert.equal(await el('dialog [name=start]').inputValue(),'13:20');
  assert.equal(await el('dialog [name=end]').inputValue(),'14:40');
  await create('جلسه طراحی');
  await click('[data-sch=next]');
  assert.equal(await page.locator('.sch-item').count(),0);
  await click('[data-sch=prev]');
  await page.locator('.sch-block').filter({hasText:'جلسه طراحی'}).waitFor();
  await go('timer');
  await click('[data-ft=play]');
  await go('home');
  await page.waitForFunction(()=>document.querySelector('.ft-digits')?.textContent!=='25:00');
  await click('[data-ft=play]');
  await click('[data-ft=reset]');
  assert.equal(await el('.ft-digits').innerText(),'25:00');
  console.log('Schedule editing, date navigation and running timer passed');

  const pages=await page.locator('#sidebar .side-links [data-route]').evaluateAll(links=>links.map(a=>a.dataset.route));
  const overflow=[];
  for(const width of [1366,1024,768,390,320]){
    await page.setViewportSize({width,height:800});
    for(const name of pages){
      await go(name);
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('#page .content').evaluate(el=>el.getBoundingClientRect().width);
      const delta=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,document.querySelector('#page').scrollWidth-document.querySelector('#page').clientWidth));
      if(delta>1)overflow.push({width,name,delta});
    }
  }
  assert.deepEqual(overflow,[],'Horizontal page overflow '+JSON.stringify(overflow));
  console.log('Navigation and responsive layout passed for '+pages.length+' panels');
}

async function main(){
  const server=spawn(process.execPath,['server.js'],{
    cwd:root,stdio:['ignore','pipe','inherit'],windowsHide:true,
    env:{...process.env,PORT:'0',PLANNER_HOST:'127.0.0.1',GOOGLE_CLIENT_ID:'',
      NEXT_PUBLIC_SUPABASE_URL:'',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:''}
  });
  let browser;
  const errors=[];
  try{
    const url=await listen(server);
    const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
    browser=await chromium.launch({...chrome,headless:true});
    const page=await browser.newPage({viewport:{width:1366,height:800},reducedMotion:'no-preference'});
    page.setDefaultTimeout(5500);
    page.on('pageerror',err=>errors.push(err.stack||err.message));
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
    page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url());});
    await page.route('**/*',route=>{
      const dst=route.request().url();
      if(dst.startsWith(url)||dst.startsWith('file:'))return route.continue();
      errors.push('Unexpected network request to '+new URL(dst).origin);
      return route.abort();
    });
    await page.goto(url);
    await exercise(page);
    const offline=path.join(root,'Planner-24.html');
    if(fs.existsSync(offline)){
      await page.setViewportSize({width:1366,height:800});
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(offline).href);
      assert(await page.locator('#lp-film').evaluate(v=>v.paused));
      await page.locator('#lp-welcome [data-lp=guest]').click();
      await page.locator('html[data-stage=desk]').waitFor();
      await page.locator('.dashboard #clock-widget .ft-digits').waitFor();
      await page.click('#sidebar [data-route=projects]');
      await page.locator('[data-pj=new]').waitFor();
      assert(await page.evaluate(async()=>{await document.fonts.ready;return document.fonts.check('15px Vazirmatn');}));
      console.log('Standalone offline build passed');
    }
    assert.equal(errors.length,0,'Browser emitted errors');
  }finally{
    if(errors.length)console.error(errors);
    server.kill();
    await browser?.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
