'use strict';
// Serve the git checkout at a GitHub Pages subpath. Every request stays in Playwright.
const assert=require('node:assert/strict');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const site='https://vpnofficial.github.io/laputa/';
const url='https://planner-test.supabase.co';
const publishable='sb_publishable_planner_test';

async function exercise(browser,entry){
  const page=await browser.newPage({viewport:{width:1366,height:800},serviceWorkers:'block'});
  const user={id:randomUUID(),email:'planner@example.test',role:'authenticated',aud:'authenticated'};
  const token=randomUUID(),errors=[],served=new Set();
  page.setDefaultTimeout(10000);
  page.on('pageerror',error=>errors.push(error));
  await page.route('**/*',async route=>{
    const req=route.request(),dst=new URL(req.url());
    try{
      if(dst.href.startsWith(site)){
        const file=dst.pathname.slice(new URL(site).pathname.length)||'index.html';
        served.add(file);
        if(file==='supabase/public.json')return await route.fulfill({json:{site,url,publishable}});
        assert.match(file,/^(?:index\.html|vendor\/supabase\.js|[\w-]+\.(?:js|css)|assets\/[\w-]+\.(?:js|svg|woff2|webp|webm|png))$/);
        return await route.fulfill({path:path.join(root,file)});
      }
      assert.equal(dst.origin,url,'Unexpected non-Supabase request to '+dst.pathname);
      const headers={'access-control-allow-origin':new URL(site).origin,
        'access-control-allow-headers':req.headers()['access-control-request-headers']||'*',
        'access-control-allow-methods':'POST, OPTIONS'};
      if(req.method()==='OPTIONS')return await route.fulfill({headers,status:204});
      assert.equal(req.method(),'POST');
      assert.equal(req.headers().apikey,publishable);
      const args=req.postDataJSON();
      if(dst.pathname==='/auth/v1/signup'||dst.pathname==='/auth/v1/recover'){
        assert.equal(args.email,user.email);
        assert.equal(dst.searchParams.get('redirect_to'),site+entry);
        served.add(dst.pathname.split('/').at(-1));
        return await route.fulfill({headers,json:dst.pathname.endsWith('/signup')?user:{}});
      }
      if(dst.pathname==='/auth/v1/token'){
        if(args.password==='invalid')return await route.fulfill({headers,status:400,json:{code:'invalid_credentials',message:'Invalid login credentials'}});
        assert.equal(dst.searchParams.get('grant_type'),'password');
        assert.equal(args.email,user.email);
        return await route.fulfill({headers,json:{access_token:token,refresh_token:randomUUID(),token_type:'bearer',expires_in:3600,user}});
      }
      assert.equal(dst.pathname,'/rest/v1/rpc/planner_workspace');
      assert.equal(req.headers().authorization,'Bearer '+token);
      assert.equal(args.p_account,user.id);
      assert.equal(args.p_action,'head');
      served.add('head');
      return await route.fulfill({headers,json:{revision:null}});
    }catch(error){errors.push(error);await route.abort();}
  });
  try{
    await page.goto(site+entry);
    const dialog=page.locator('.cl-dialog[open]');
    const go=name=>page.locator('#sidebar .side-links [data-route="'+name+'"]').click();
    const form=page.locator('#lp-login');
    await form.waitFor();
    if(!entry){
      await page.locator('[data-lp=signup]').click();
      await form.locator('[name=email]').fill(user.email);
      await form.locator('[autocomplete=new-password]').fill(randomUUID());
      await form.locator('[type=submit]').click();
      await form.locator('.lp-info:not(:empty)').waitFor();
      await page.locator('[data-lp=reset]').click();
      assert.equal(await form.locator('[name=email]').inputValue(),user.email);
      await form.locator('[type=submit]').click();
      await form.locator('.lp-info:not(:empty)').waitFor();
      await form.locator('[autocomplete=current-password]').fill('invalid');
      await form.locator('[type=submit]').click();
      await form.locator('.lp-status:not(.lp-info):not(:empty)').waitFor();
      assert.equal(await page.locator('html').getAttribute('data-stage'),'welcome');
      await form.locator('[name=password]').fill(randomUUID());
      await form.locator('[type=submit]').click();
      await page.locator('html[data-stage=opening]').waitFor();
      assert(await page.locator('#lp-workspace').evaluate(e=>e.inert));
      await page.locator('html[data-stage=desk]').waitFor();
      assert.equal(await page.locator('#lp-password').count(),0);
      assert(!served.has('head'));
      await page.reload();
      await page.locator('html[data-stage=desk]').waitFor();
      await page.locator('#sidebar .cloud-account').click();
      await dialog.locator('[data-cloud=upload]').waitFor();
      for(const item of ['signup','recover','head'])assert(served.has(item),item);
      assert.deepEqual(errors,[]);
      return;
    }
    await page.locator('[data-lp=guest]').click();
    await page.locator('html[data-stage=desk]').waitFor();
    await go('social');
    await page.locator('[data-sc=cloud]').click();
    await dialog.locator('[data-cloud=switch]').click();
    await dialog.locator('input[autocomplete=new-password]').waitFor();
    await dialog.locator('[data-do=close]').click();
    await go('home');
    await page.locator('#sidebar .cloud-account').click();
    await dialog.locator('input[name=email]').fill(user.email);
    await dialog.locator('input[autocomplete=current-password]').fill(randomUUID());
    await dialog.locator('button[type=submit]').click();
    await dialog.locator('[data-cloud=upload]').waitFor();
    for(const item of ['supabase/public.json','vendor/supabase.js','head'])assert(served.has(item),item);
    assert.deepEqual(errors,[]);
  }catch(error){throw errors[0]||error;}
  finally{await page.close();}
}

async function main(){
  const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
  const browser=await chromium.launch({...chrome,headless:true});
  try{
    for(const entry of ['','index.html'])await exercise(browser,entry);
    console.log('GitHub Pages subpath, Laputa onboarding, signup, recovery, sign-in, session restore and account dialog passed');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
