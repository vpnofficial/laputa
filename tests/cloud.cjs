'use strict';
// Local integration test. The browser uses the real Supabase client, but its
// Auth and REST requests terminate inside Playwright. SQL runs in PGlite.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const path=require('node:path');
const {chromium}=require('playwright-core');
const {database}=require('./helpers/database.cjs');
const root=path.resolve(__dirname,'..');
const host='https://planner-test.supabase.co';
const publishable='sb_publishable_planner_test';
const account={id:randomUUID(),email:'planner@example.test',role:'authenticated',aud:'authenticated'};

async function serveCloud(page,url,db,errors){
  const token=randomUUID();
  const scalar=async(sql,args)=>(await db.query(sql,args)).rows[0].value;
  const workspace=(action,revision=null,payload=null)=>scalar(
    'select public.planner_workspace($1,$2,$3,$4::jsonb) as value',
    [account.id,action,revision,payload?JSON.stringify(payload):null]);
  const social=(action,body={})=>scalar('select public.planner_social($1,$2::jsonb) as value',[action,JSON.stringify(body)]);
  await db.query('insert into auth.users(id) values($1)',[account.id]);
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[account.id]);
  await page.route('**/*',async route=>{
    const req=route.request(),dst=new URL(req.url());
    if(req.url().startsWith(url) && !dst.pathname.startsWith('/api/social/'))return route.continue();
    const headers={'access-control-allow-origin':new URL(url).origin,
      'access-control-allow-headers':req.headers()['access-control-request-headers']||'*',
      'access-control-allow-methods':'GET, POST, OPTIONS'};
    const reply=(json,status=200)=>route.fulfill({headers,status,json});
    try{
      assert.equal(dst.origin,host,'Unexpected request to '+dst.origin+dst.pathname);
      if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
      assert.equal(req.headers().apikey,publishable);
      const args=req.postDataJSON()||{};
      if(dst.pathname==='/auth/v1/token'){
        assert.equal(dst.searchParams.get('grant_type'),'password');
        assert.equal(args.email,account.email);
        return reply({access_token:token,refresh_token:randomUUID(),token_type:'bearer',expires_in:3600,user:account});
      }
      assert.equal(req.headers().authorization,'Bearer '+token);
      if(dst.pathname==='/auth/v1/user')return reply(account);
      if(dst.pathname==='/auth/v1/logout')return route.fulfill({headers,status:204});
      if(dst.pathname==='/rest/v1/planner_backups'&&req.method()==='GET')return reply([]);
      if(dst.pathname==='/rest/v1/rpc/planner_workspace'){
        assert.equal(args.p_account,account.id);
        return reply(await workspace(args.p_action,args.p_revision,args.p_payload));
      }
      if(dst.pathname==='/rest/v1/rpc/planner_social')return reply(await social(args.action,args.body));
      assert.fail('Unexpected cloud endpoint '+dst.pathname);
    }catch(error){
      if(error.message!=='planner_conflict')errors.push(error);
      return reply({code:error.code,message:error.message},400);
    }
  });
  return {workspace,social};
}

async function exercise(page,{workspace,social}){
  const el=selector=>page.locator(selector);
  const dialog=el('.cl-dialog[open]');
  const open=()=>el('#sidebar .cloud-account').click();
  const close=()=>dialog.locator('[data-do=close]').click();
  const control=name=>dialog.locator('[data-cloud="'+name+'"]');
  const option=name=>dialog.locator('[name="'+name+'"]');
  const confirm=()=>el('dialog[open]:not(.cl-dialog) button[type=submit]').click();
  const go=route=>el('#sidebar .side-links [data-route="'+route+'"]').click();
  const task=title=>el('.task-row').filter({hasText:title});
  const create=async(title,name='title')=>{
    await el('dialog[open] [name='+name+']').fill(title);
    await el('dialog[open] button[type=submit]').click();
  };
  const add=async title=>{
    await el('.quick-task').click();
    await create(title);
    await task(title).waitFor();
  };
  const upload=async()=>{
    await control('upload').click();
    await confirm();
    await control('restore').waitFor();
    await dialog.locator('.cl-view:not([inert])').waitFor();
    return workspace('read');
  };

  await el('#lp-welcome [data-lp=guest]').click();
  await el('html[data-stage=desk]').waitFor();
  // Populate each section through the app, exercising the real browser formats.
  await go('timer');
  await el('[data-ft=reset]').click();
  await el('[data-am-volume=master]').press('ArrowLeft');
  await go('map');
  await el('[data-mm=add]').click();
  await create('برنامهٔ ماه','label');
  await go('projects');
  await el('[data-pj=new]').click();
  await create('پروژهٔ شخصی');
  await el('[data-stage=todo] .pj-add').click();
  await el('[data-pj=add-sub]').click();
  await el('.pj-sub-row input[type=text]').fill('قدم نخست');
  await create('کار پروژه');
  await go('calendar');
  await el('[data-sch=new]').click();
  await el('dialog[open] [name=start]').fill('08:35');
  await el('dialog[open] [name=end]').fill('09:20');
  await create('جلسهٔ صبح');
  await go('notes');
  await el('[data-nt=new]').first().click();
  await el('.nt-title').fill('نکتهٔ آزمون');
  await el('.nt-text').fill('یادداشت شخصی');
  await go('finance');
  await el('[data-fn=expense]').first().click();
  await el('.fn-selector input[name=kind][value=income]').check();
  await el('dialog[open] [name=amount]').fill('31000');
  await create('درآمد آزمایشی');
  await go('home');
  const saved='برنامهٔ ذخیره‌شده', local='تغییر محلی', automatic='کار همگام‌شده';
  await add(saved);
  await open();
  await option('email').waitFor();
  if(process.env.CLOUD_SCREENSHOTS)await page.screenshot({path:path.join(root,'.checks/auth.png')});
  await option('email').fill(account.email);
  await option('password').fill(randomUUID());
  await dialog.locator('button[type=submit]').click();
  await control('upload').waitFor();
  assert.equal((await workspace('head')).revision,null,'Logging in must not upload local data');
  for(const name of ['finance','media','auto'])assert.equal(await option(name).isChecked(),false);
  const first=await upload();
  assert(first.payload.planner.tasks.some(t=>t.title===saved));
  assert.equal(first.payload.planner.projects[0].title,'پروژهٔ شخصی');
  assert.equal(first.payload.planner.tasks.find(t=>t.title==='کار پروژه').subtasks[0].title,'قدم نخست');
  assert(first.payload.planner.habits.length>0);
  assert.equal(first.payload.notes[0].title,'نکتهٔ آزمون');
  assert.equal(first.payload.calendar[0].start,515);
  assert(first.payload.maps.maps[0].nodes.some(n=>n.label==='برنامهٔ ماه'));
  assert.equal(first.payload.focus.mode,'focus');
  assert.equal(first.payload.ambience.volume.master,46);
  assert(!Object.hasOwn(first.payload,'finance'));
  assert.equal(first.media,false);
  await option('finance').check();
  const second=await upload();
  assert.notEqual(second.revision,first.revision);
  assert.equal(second.payload.finance.rows[0].amount,31000);
  if(process.env.CLOUD_SCREENSHOTS)await page.screenshot({path:path.join(root,'.checks/auth-ready.png')});
  await close();
  console.log('Sign-in, manual save and financial opt-in passed');

  await add(local);
  await page.evaluate(()=>localStorage.removeItem('planner24.finance.v1'));
  await page.reload();
  assert.equal(await page.evaluate(()=>Finance.stats().balance),0);
  await open();
  await control('restore').click();
  await Promise.all([page.waitForEvent('load'),confirm()]);
  await task(saved).waitFor();
  assert.equal(await task(local).count(),0);
  assert.equal(await page.evaluate(()=>Finance.stats().balance),31000);
  console.log('Restoring planner and financial data after reload passed');

  await open();
  await control('friends').click();
  await option('name').fill('آزمایش');
  await option('username').fill('planner_test');
  await dialog.locator('button[type=submit]').click();
  const post=el('[data-sc-form=post]'),message='اولین نوشتهٔ آزمایشی';
  await post.locator('[name=message]').fill(message);
  await post.locator('button[type=submit]').click();
  await el('.sc-message').filter({hasText:message}).waitFor();
  assert.equal((await social('state')).posts[0].message,message);
  await go('home');
  console.log('Cloud profile creation and feed persistence passed');

  await open();
  await option('auto').check();
  await option('finance').check();
  await upload();
  await el('.cloud-account[data-state=synced]').waitFor();
  await close();
  await add(automatic);
  await el('.cloud-account[data-state=synced]').waitFor();
  const current=await workspace('read');
  assert(current.payload.planner.tasks.some(t=>t.title===automatic));
  current.payload.planner.name='دستگاه دوم';
  const other=await workspace('save',current.revision,current.payload);
  await add(local);
  await el('.cloud-account[data-state=error]').waitFor();
  const remote=await workspace('read');
  assert.equal(remote.revision,other.revision);
  assert.equal(remote.payload.planner.name,'دستگاه دوم');
  assert(!remote.payload.planner.tasks.some(t=>t.title===local));
  assert.equal(await task(local).count(),1);
  await open();
  await dialog.locator('.cl-alert').waitFor();
  await control('out').click();
  await el('#lp-login').waitFor();
  await el('#lp-welcome [data-lp=guest]').click();
  await el('html[data-stage=desk]').waitFor();
  await el('.cloud-account[data-state=local]').waitFor();
  assert.equal(await task(local).count(),1);
  console.log('Automatic saving and conflict protection passed');
}

async function main(){
  const db=await database();
  const server=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','inherit'],
    env:{...process.env,PORT:'0',PLANNER_HOST:'127.0.0.1',GOOGLE_CLIENT_ID:'',
      NEXT_PUBLIC_SUPABASE_URL:host,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publishable}});
  const errors=[];
  let browser,page;
  try{
    const [address]=await once(server.stdout,'data',{signal:AbortSignal.timeout(15000)});
    const url=address.toString().trim();
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/);
    const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
    browser=await chromium.launch({...chrome,headless:true});
    page=await browser.newPage({viewport:{width:1366,height:800},serviceWorkers:'block'});
    page.setDefaultTimeout(12000);
    page.on('pageerror',err=>errors.push(err));
    const cloud=await serveCloud(page,url,db,errors);
    await page.goto(url);
    await exercise(page,cloud);
    assert.deepEqual(errors,[]);
  }catch(error){
    if(page)console.error(await page.locator('.cl-message, .sc-status, [data-cloud-status]').allTextContents());
    if(errors.length)console.error(errors);
    throw error;
  }finally{
    server.kill();
    await browser?.close();
    await db.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
