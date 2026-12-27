'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');

test('Pages publishes only the intended browser configuration and matching SDK',()=>{
  const pagesConfig=require('../supabase/pages.cjs');
  const env={NEXT_PUBLIC_SUPABASE_URL:'https://work.supabase.co/',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SERVICE_ROLE_KEY:'never-copy'};
  const site='https://vpnofficial.github.io/laputa/';
  assert.deepEqual(pagesConfig(env),{site,url:'https://work.supabase.co',publishable:'sb_publishable_test'});
  for(const key of ['','sb_secret_test','eyJ.test.test','sb_publishable_test\nother']){
    assert.throws(()=>pagesConfig({...env,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:key}));
  }
  assert.throws(()=>pagesConfig({...env,NEXT_PUBLIC_SUPABASE_URL:'https://work.supabase.co.example.org/'}));
  const config=require('../supabase/public.json');
  assert.deepEqual(Object.keys(config).sort(),['publishable','site','url']);
  assert.equal(config.site,site);
  pagesConfig({NEXT_PUBLIC_SUPABASE_URL:config.url,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:config.publishable});
  const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8').replaceAll('\r\n','\n');
  assert(read('vendor/supabase.js')===read('node_modules/@supabase/supabase-js/dist/umd/supabase.js'),'Run npm run build:pages after updating the SDK');
});

test('Static output contains only client assets and validated browser configuration',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'planner-build-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=name=>path.join(dir,name);
  const read=name=>fs.readFileSync(file(name),'utf8');
  function write(name,contents){
    fs.mkdirSync(path.dirname(file(name)),{recursive:true});
    fs.writeFileSync(file(name),contents);
  }
  fs.copyFileSync(path.join(__dirname,'../build.js'),file('build.js'));
  const index='<html><head><link rel="stylesheet" href="test.css"><script src="assets/icons.js" defer></script><script src="app.js" defer></script></head><body></body></html>';
  write('index.html',index);write('test.css','body {background:url(assets/logo.svg)}');
  write('app.js','run()');write('assets/icons.js','icons()');write('assets/logo.svg','<svg/>');
  write('assets/OFL.txt','font');write('assets/lucide-license.txt','icons');
  write('server.js','server-only');write('assets/private.js','private');
  write('node_modules/@supabase/supabase-js/dist/umd/supabase.js','sdk');
  write('.env.local','NEXT_PUBLIC_SUPABASE_URL=https://work.supabase.co\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test\n');
  write('.env','NEXT_PUBLIC_SUPABASE_URL=https://ignored.supabase.co\nSUPABASE_SERVICE_ROLE_KEY=never-copy\nGOOGLE_CLIENT_ID=123-test.apps.googleusercontent.com\n');
  const env={...process.env};
  for(const key of Object.keys(env))if(/supabase|google_client_id/i.test(key))delete env[key];
  function build(overrides){
    execFileSync(process.execPath,['build.js'],{cwd:dir,env:{...env,...overrides},windowsHide:true});
    assert.equal(read('index.html'),index);
    assert.doesNotMatch(read('Planner-24.html'),/PLANNER_PUBLIC|supabase\.co|sb_publishable|googleusercontent|never-copy/);
    assert.doesNotMatch(read('dist/index.html'),/never-copy|sb_secret|injection/);
    return JSON.parse(read('dist/index.html').match(/window\.PLANNER_PUBLIC=([^<]+)/)[1]);
  }
  assert.deepEqual(build(),{url:'https://work.supabase.co',publishable:'sb_publishable_test',clientId:'123-test.apps.googleusercontent.com'});
  assert.equal(read('dist/vendor/supabase.js'),'sdk');
  assert.equal(read('dist/assets/logo.svg'),'<svg/>');
  for(const name of ['.env.local','.env','server.js','assets/private.js','node_modules','build.js'])assert(!fs.existsSync(file('dist/'+name)));
  const blank={url:'',publishable:'',clientId:''};
  assert.deepEqual(build({NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_secret_test',GOOGLE_CLIENT_ID:'</script>injection'}),blank);
  assert(!fs.existsSync(file('dist/vendor/supabase.js')));
  assert.deepEqual(build({NEXT_PUBLIC_SUPABASE_URL:'https://work.supabase.co.example.com',GOOGLE_CLIENT_ID:''}),blank);
});
