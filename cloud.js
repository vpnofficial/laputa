// Supabase Auth is shared by the personal workspace and the friends panel.
// A cloud account alone never starts uploading this browser's data.
(() => {
  'use strict';
  const prefsKey='planner24.sync.v1';
  const setup='برای آماده‌سازی دیتابیس، فایل supabase/setup.sql را در SQL Editor پروژه اجرا کن.';
  const conflict='نسخهٔ ابری تغییر کرده. قبل از ادامه، نسخهٔ جدید را بررسی کن.';
  const pages=location.hostname.endsWith('.github.io')&&!window.PLANNER_PUBLIC;
  const missing=pages?'تنظیمات اتصال در این نسخهٔ GitHub Pages پیدا نشد. مدیر سایت باید خروجی npm run build:pages را منتشر کند.':'نشانی پروژه و کلید عمومی Supabase در تنظیمات سرور یا خروجی سایت موجود نیست.';
  let client,config,connecting,identity,dialog,job,timer,liveView,pendingRecovery=false;
  let badge={text:'ذخیره روی دستگاه',state:'local'};
  function status(state,text){
    badge={state,text};
    document.dispatchEvent(new CustomEvent('planner:cloud-status',{detail:badge}));
  }
  function describe(err){
    if(err?.message==='planner_conflict')return conflict;
    if(err?.message==='planner_account_changed')return 'حساب فعال تغییر کرده. دوباره وارد شو.';
    if(['PGRST202','PGRST205','42P01','42883'].includes(err?.code))return setup;
    if(err?.code==='42501')return 'اجازهٔ دسترسی به این بخش را نداری. دوباره وارد شو و در صورت تکرار، دسترسی حساب را بررسی کن.';
    if(/invalid api key/i.test(err?.message))return 'کلید عمومی Supabase برای این پروژه معتبر نیست.';
    if(err?.code==='signup_disabled')return 'ثبت‌نام در این پروژه غیرفعال است.';
    if(err?.code==='over_email_send_rate_limit')return 'تعداد ایمیل‌های درخواستی زیاد است. کمی بعد دوباره تلاش کن.';
    if(err?.code==='23505')return 'این شناسه قبلاً استفاده شده است.';
    if(err?.code==='email_not_confirmed')return 'ابتدا ایمیلت را تأیید کن.';
    if(err?.code==='invalid_credentials')return 'ایمیل یا رمز عبور درست نیست.';
    if(err?.code==='user_already_exists')return 'این حساب قبلاً ساخته شده است.';
    if(err?.code==='weak_password')return 'رمز قوی‌تری انتخاب کن.';
    if(err?.status===429)return 'کمی بعد دوباره تلاش کن.';
    if(err?.name==='QuotaExceededError')return 'فضای مرورگر کافی نیست. اطلاعات فعلی دستگاه حفظ شد.';
    if(/[آ-ی]/.test(err?.message))return err.message;
    return 'ارتباط با سرویس ابری برقرار نشد. تنظیمات پروژه و اتصال اینترنت را بررسی کن.';
  }
  function prefs(){
    try{
      const p=JSON.parse(localStorage.getItem(prefsKey));
      if(identity && p?.account===identity.id && p?.url===config?.url && p.revision)return p;
    }catch{}
    return null;
  }
  function remember(value){
    if(value)localStorage.setItem(prefsKey,JSON.stringify(value));
    else {clearTimeout(timer);localStorage.removeItem(prefsKey);}
  }
  function setIdentity(next){
    if(identity?.id===next?.id && identity!==undefined){identity=next;return;}
    const previous=identity;identity=next||null;clearTimeout(timer);
    if(previous && previous.id!==identity?.id){
      try{remember(null);}catch{}
      dialog?.close();
    }
    const p=prefs();
    if(!identity)status('local','ورود یا ثبت‌نام');
    else if(p){status('busy','بررسی تغییرات…');setTimeout(check,0);}
    else status('ready','حساب متصل است');
    document.dispatchEvent(new Event('planner:account'));
  }
  async function connect(){
    if(client)return client;
    if(location.protocol==='file:')return null;
    if(connecting)return connecting;
    connecting=(async()=>{
      // GitHub Pages serves the source tree under /<project>/ without server.js.
      let settings=window.PLANNER_PUBLIC;
      if(!settings){
        const response=await fetch(pages?'supabase/public.json':'/api/cloud/config',{cache:'no-store',signal:AbortSignal.timeout(9000)});
        if(!response.ok)throw Error(missing);
        settings=await response.json().catch(()=>{throw Error(missing);});
        if(pages && settings?.site!==new URL('.',location.href).href)throw Error(missing);
      }
      const {url,publishable}=settings||{};
      if(!url||!publishable){
        if(pages)throw Error(missing);
        return null;
      }
      config=settings;
      if(pages)window.PLANNER_PUBLIC=settings;
      if(!window.supabase)await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='vendor/supabase.js';
        script.onload=resolve;script.onerror=()=>reject(Error('کتابخانهٔ Supabase بارگذاری نشد. نصب بسته‌ها را بررسی کن.'));
        document.head.append(script);
      });
      const instance=window.supabase.createClient(url,publishable);
      instance.auth.onAuthStateChange((event,session)=>{
        if(event==='PASSWORD_RECOVERY')pendingRecovery=true;
        // Never await SDK calls inside an Auth callback.
        setTimeout(()=>{
          if(instance!==client)return;
          if(event!=='INITIAL_SESSION')setIdentity(session?.user||null);
          if(pendingRecovery&&identity&&!dialog?.open)open();
        },0);
      });
      const {data,error}=await instance.auth.getSession();if(error)throw error;
      client=instance;setIdentity(data.session?.user||null);return client;
    })();
    try{return await connecting;}finally{connecting=null;}
  }
  async function assertSession(id){
    const {data,error}=await client.auth.getSession();
    if(error||!id||data.session?.user?.id!==id||identity?.id!==id)throw Error('planner_account_changed');
  }
  // The welcome screen and the in-app account panel share one Auth client.
  async function authenticate(mode,{email,password}){
    if(!await connect())throw Error(missing);
    const redirect=location.origin+location.pathname;
    if(mode==='reset'){
      const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:redirect});
      if(error)throw error;
      return 'اگر حسابی با این ایمیل وجود داشته باشد، لینک تغییر رمز ارسال می‌شود.';
    }
    if(mode==='recover'){
      const {error}=await client.auth.updateUser({password});if(error)throw error;
      pendingRecovery=false;return 'رمز جدید ثبت شد.';
    }
    if(!['signup','login'].includes(mode))throw Error('درخواست ورود معتبر نیست.');
    const {data,error}=mode==='signup'?
      await client.auth.signUp({email,password,options:{emailRedirectTo:redirect}}):
      await client.auth.signInWithPassword({email,password});
    if(error)throw error;
    if(!data.session)return 'لینک تأیید ایمیل را باز کن و دوباره وارد شو.';
    setIdentity(data.session.user);
    return '';
  }
  async function signOut(){
    if(job)throw Error('تا پایان ذخیره‌سازی صبر کن.');
    const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;
    setIdentity(null);
  }
  async function social(action,body={},signal){
    try{
      if(!await connect())return window.PLANNER_PUBLIC?{user:null,cloud:true,unconfigured:true}:null;
      if(action==='logout')await signOut();
      if(!identity){
        if(['logout','state'].includes(action))return {user:null,cloud:true};
        throw Object.assign(Error('ابتدا وارد حساب ابری شو.'),{status:401});
      }
      const owner=identity.id;
      let query=client.rpc('planner_social',{action,body});
      if(signal&&query.abortSignal)query=query.abortSignal(signal);
      const {data,error}=await query;if(error)throw error;
      if(identity?.id!==owner)throw Error('planner_account_changed');
      return {...data,cloud:true,needsProfile:data.needsProfile||(!data.user&&action==='state')};
    }catch(error){throw Object.assign(Error(describe(error)),{status:error.status||400});}
  }
  async function rpc(id,action,revision=null,payload=null){
    await assertSession(id);
    const {data,error}=await client.rpc('planner_workspace',{p_account:id,p_action:action,p_revision:revision,p_payload:payload});
    if(error)throw error;
    if(identity?.id!==id)throw Error('planner_account_changed');
    return data;
  }
  function exclusive(task){
    if(job)throw Error('ذخیره یا دریافت قبلی هنوز تمام نشده.');
    job=Promise.resolve().then(task).finally(()=>{job=null;});return job;
  }
  function changed(section){
    const p=prefs();if(!p || (section==='finance'&&!p.finance))return;
    try{
      p.dirty=true; p.changeId=createId();remember(p);
      status('busy','در انتظار ذخیره');clearTimeout(timer);timer=setTimeout(check,1700);
    }catch{status('error','ذخیرهٔ محلی ناموفق');}
  }
  async function current(id,revision){
    const remote=await rpc(id,'read');
    if(remote.revision!==revision)throw Error('planner_conflict');
    return remote.payload;
  }
  async function upload(id,revision,options,automatic=false){
    const start=prefs();
    status('busy','در حال ذخیره…');
    const doc=PlannerWorkspace.capture(options);
    const previous=revision?await current(id,revision):null;
    if(options.media)await PlannerMedia.upload(client,id,doc,previous);
    let next;
    try{
      if(automatic&&prefs()?.revision!==revision)throw Error('همگام‌سازی متوقف شد.');
      next=await rpc(id,'save',revision,doc);
    }catch(error){
      if(error.code||error.message==='planner_conflict')await PlannerMedia.discard(client,id,doc).catch(()=>{});
      throw error;
    }
    const active=prefs();
    const dirty=active?.changeId!==start?.changeId;
    if(!automatic||active?.revision===revision){
      remember(options.auto?{...options,url:config.url,account:id,revision:next.revision,dirty}:null);
    }
    liveView?.(next);
    status('synced',options.auto?'ذخیرهٔ خودکار روشن':'ذخیره شد');
    if(dirty&&options.auto)changed();
    await PlannerMedia.cleanup(client,id,previous,doc);
    return next;
  }
  async function check(){
    const p=prefs();if(!p)return;
    if(job){clearTimeout(timer);timer=setTimeout(check,2200);return;}
    try{
      await exclusive(async()=>{
        const head=await rpc(p.account,'head');
        if(prefs()?.revision!==p.revision)return;
        if(head.revision!==p.revision){status('error','نسخهٔ جدید در ابر');return;}
        if(prefs()?.dirty)await upload(p.account,p.revision,prefs(),true);
        else status('synced','ذخیرهٔ خودکار روشن');
      });
    }catch(err){status('error',err.message==='planner_conflict'?'نسخهٔ جدید در ابر':'ذخیره را بررسی کن');}
  }
  window.addEventListener('online',check);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden||prefs()?.dirty)check();});
  setInterval(()=>{if(!document.hidden&&prefs())check();},90000);
  function open(forFriends=false){
    if(dialog?.open)return;
    const box=dialog=modal(forFriends?'حساب دوستان':'حساب و همگام‌سازی',
      '<div class="cl-view"></div><p role="status" class="cl-message"></p>');
    box.classList.add('cl-dialog');
    const body=$('.cl-view',box),message=$('.cl-message',box),form=$('form',box);
    const act=(id,label,symbol,style='subtle')=>`<button type="button" class="btn ${style}" data-cloud="${id}">${icon(symbol,17)}${label}</button>`;
    const submit=label=>`<button class="btn" type="submit">${label}</button>`;
    const choice=(key,label,checked)=>`<label class="cl-permission"><input type="checkbox" name="${key}" ${checked?'checked':''}>${label}</label>`;
    const stamp=ts=>new Date(ts).toLocaleString('fa-IR',{dateStyle:'medium',timeStyle:'short'});
    let mode='login',busy=false,snapshot,accountId;
    box.addEventListener('close',()=>{if(dialog===box){liveView=null;dialog=null;}},{once:true});
    if(location.protocol==='file:'){
      body.innerHTML='<p class="form-copy">در نسخهٔ آفلاین، داده‌ها روی همین دستگاه می‌مانند. برای اتصال حساب، سایت را روی سرور باز کن.</p>';return;
    }
    async function run(task){
      if(busy||!box.open)return;
      busy=true;body.inert=true;message.textContent='در حال بررسی…';
      try{message.textContent=await task()||'';}
      catch(err){message.textContent=describe(err);if(identity)status('error',err.message==='planner_conflict'?'نسخهٔ جدید در ابر':'اتصال را بررسی کن');}
      finally{busy=false;body.inert=false;}
    }
    const confirm=(title,text,fn)=>modal(title,`<p class="form-copy">${esc(text)}</p>`,()=>{run(()=>exclusive(fn));},title);
    function auth(kind='login'){
      mode=kind;const signup=mode==='signup',reset=mode==='reset',recover=mode==='recover';
      const intro=reset?'لینک تغییر رمز به ایمیلت فرستاده می‌شود.':recover?'رمز جدید حساب را وارد کن.':forFriends?'برای پیداکردن دوستان و پیوستن به اتاق‌ها وارد شو.':'کارها، یادداشت‌ها و برنامه‌هایت را روی دستگاه‌های دیگر هم داشته باش.';
      body.innerHTML=`<div class="cl-intro">${icon('cloud',23)}<span>${intro}</span></div>
        ${recover?'':'<label class="field">ایمیل<input name="email" type="email" dir="ltr" autocomplete="email" placeholder="name@example.com" required></label>'}
        ${reset?'':`<label class="field">${recover?'رمز جدید':'رمز عبور'}<input name="password" type="password" dir="ltr" required ${signup||recover?'minlength="8" placeholder="حداقل ۸ نویسه" autocomplete="new-password"':'autocomplete="current-password"'}></label>`}
        <div class="cl-actions">${submit(signup?'ساخت حساب':reset?'ارسال لینک':recover?'ثبت رمز':'ورود')}
        ${recover?'':act('switch',mode==='login'?'ساخت حساب':'ورود به حساب','user-round','plain')}</div>
        ${mode==='login'?act('reset','رمزم را فراموش کردم','mail','plain cl-recover'):''}`;
    }
    async function friends(fields={}){
      const data=await social('supabase',fields);
      if(data.needsProfile){
        mode='profile';
        body.innerHTML=`<p class="form-copy">دوستانت با این شناسه پیدایت می‌کنند.</p>
          <label class="field">نام نمایشی<input name="name" maxlength="40" value="${esc(db.name)}" required></label>
          <label class="field">شناسهٔ دوستان<input name="username" dir="ltr" autocomplete="off" pattern="[A-Za-z0-9_]{3,24}" placeholder="your_id" required></label>
          <p class="cl-note">۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط</p>${submit('ساخت نمایهٔ دوستان')}`;
        return;
      }
      box.close();closeNav();navigate('social');
    }
    function showHead(info){
      if(mode!=='account'||!box.open)return;
      snapshot=info;const p=prefs();
      const warning=p&&p.revision!==info.revision;
      const summary=info.revision?'آخرین ذخیره · '+stamp(info.updated_at):'هنوز داده‌ای در ابر ذخیره نشده.';
      $('.cl-snapshot',box).innerHTML=`<div class="cl-row"><strong>${summary}</strong>${act('refresh','بررسی','refresh-cw','plain')}</div>
        ${warning?'<p class="cl-alert">نسخهٔ دیگری ذخیره شده. ذخیرهٔ خودکار تا انتخاب تو متوقف است.</p>':''}
        ${choice('finance','اطلاعات مالی و اقساط',!!p?.finance)}
        ${choice('media','عکس‌ها و فایل‌های صوتی تا ۲۵ مگابایت',!!p?.media)}
        ${choice('auto','ذخیرهٔ خودکار تغییرات این دستگاه',!!p)}
        <div class="cl-actions">${act('upload','ذخیره در ابر','upload','')}${info.revision?act('restore','دریافت از ابر','download'):''}</div>
        ${p?act('pause','توقف ذخیرهٔ خودکار','pause','plain'):''}
        ${info.revision?act('delete','حذف نسخهٔ ابری','trash-2','plain danger'):''}`;
    }
    async function refresh(){
      if(job)await job;
      const info=await rpc(accountId,'head');showHead(info);
      if(!prefs())status('ready','حساب متصل است');
      else if(info.revision!==prefs().revision)status('error','نسخهٔ جدید در ابر');
    }
    async function account(){
      if(!identity){auth();return;}
      accountId=identity.id;
      if(pendingRecovery){auth('recover');return;}
      if(forFriends)return friends();
      mode='account';liveView=showHead;
      body.innerHTML=`<div class="cl-row"><bdi dir="ltr" class="cl-email">${esc(identity.email)}</bdi>${act('out','خروج','log-out','plain')}</div>
        <p class="cl-note">کارها، پروژه‌ها، عادت‌ها، نقشه‌ها، تقویم، تایمر، متن یادداشت‌ها، لینک‌ها و تنظیمات صدا ذخیره می‌شوند. برای دریافت تغییرات دستگاه دیگر «دریافت از ابر» را بزن.</p>
        <section class="cl-snapshot">${act('refresh','بررسی دوباره','refresh-cw')}</section>
        <p class="cl-note">با خروج، اطلاعات محلی روی این مرورگر باقی می‌ماند.</p>
        <div class="cl-actions">${act('friends','ورود به دوستان','user-round')}
        ${act('legacy','پشتیبان قدیمی','download','plain')}</div><div class="cl-legacy"></div>`;
      await refresh();
    }
    async function legacy(){
      await assertSession(accountId);
      const {data,error}=await client.from('planner_backups').select('updated_at,revision').eq('user_id',accountId).maybeSingle();
      if(error)throw error;
      const area=$('.cl-legacy',box);
      if(!data){area.replaceChildren();return 'پشتیبان قدیمی پیدا نشد.';}
      area.innerHTML=`<p class="cl-note">نسخهٔ قدیمی · ${stamp(data.updated_at)}</p><div class="cl-actions">${act('old-restore','دریافت قدیمی','download')}${act('old-delete','حذف قدیمی','trash-2','plain danger')}</div>`;
      area.dataset.revision=data.revision;
    }
    form.onsubmit=e=>{
      e.preventDefault();const fields=Object.fromEntries(new FormData(form));
      run(async()=>{
        if(mode==='profile')return friends(fields);
        const message=await authenticate(mode,fields);
        if(mode==='recover'||!message)await account();
        else auth();
        return message;
      });
    };
    body.onclick=e=>{
      const cmd=e.target.closest('[data-cloud]')?.dataset.cloud;if(!cmd||busy)return;
      message.textContent='';
      if(cmd==='retry')return run(start);
      if(cmd==='switch')return auth(mode==='login'?'signup':'login');
      if(cmd==='reset')return auth('reset');
      if(cmd==='refresh')return run(refresh);
      if(cmd==='friends')return run(()=>friends());
      if(cmd==='legacy')return run(legacy);
      if(cmd==='out')return run(signOut);
      if(cmd==='pause')return run(()=>{remember(null);showHead(snapshot);status('ready','ذخیره روی دستگاه');return 'ذخیرهٔ خودکار متوقف شد.';});
      if(cmd==='old-restore'||cmd==='old-delete'){
        const remove=cmd==='old-delete', area=$('.cl-legacy',box);
        const revision=area.dataset.revision;
        return confirm(remove?'حذف پشتیبان قدیمی':'دریافت نسخهٔ قدیمی',remove?'نسخهٔ قدیمی برای همیشه حذف می‌شود.':'بخش‌های موجود در نسخهٔ قدیمی جایگزین اطلاعات مرورگر می‌شوند. ذخیرهٔ خودکار متوقف می‌شود.',async()=>{
          await assertSession(accountId);
          const table=client.from('planner_backups');
          const {data,error}=await (remove?table.delete().select('revision'):table.select('payload')).eq('user_id',accountId).eq('revision',revision).maybeSingle();
          if(error)throw error;if(!data)throw Error(conflict);
          if(remove){area.replaceChildren();return 'پشتیبان قدیمی حذف شد.';}
          remember(null);PlannerWorkspace.restore(data.payload);location.reload();
        });
      }
      if(!snapshot)return;
      const {revision}=snapshot;
      if(cmd==='upload'){
        const options=Object.fromEntries(['auto','finance','media'].map(name=>[name,form.elements.namedItem(name).checked]));
        const warning=(revision?'نسخهٔ ابری قبلی جایگزین می‌شود. ':'')+
          (options.finance?'اطلاعات مالی ارسال می‌شود. ':'اطلاعات مالی در نسخهٔ جدید نیست. ')+
          (options.media?'عکس‌ها و صداها هم فرستاده می‌شوند. ':'فایل‌های دستگاه در نسخهٔ جدید نیستند. ')+
          (options.auto?'تغییرات بعدی این مرورگر خودکار ذخیره می‌شوند.':'ذخیرهٔ خودکار خاموش خواهد بود.');
        confirm('ذخیره در ابر',warning,async()=>{
          await upload(accountId,revision,options);return 'تغییرات با موفقیت ذخیره شد.';
        });
      }
      if(cmd==='restore'){
        const text='اطلاعات این مرورگر با نسخهٔ ابری جایگزین می‌شود. '+(snapshot.finance?'اطلاعات مالی هم جایگزین می‌شود. ':'اطلاعات مالی این دستگاه تغییر نمی‌کند. ')+(snapshot.media?'عکس‌ها و فایل‌های صوتی دریافت می‌شوند. ':'')+'برای فعال‌سازی دوبارهٔ ذخیرهٔ خودکار، بعد از دریافت تنظیمات را انتخاب کن.';
        confirm('دریافت از ابر',text,async()=>{
          const doc=await current(accountId,revision);PlannerWorkspace.validate(doc);
          if(doc.mediaIncluded)await PlannerMedia.download(client,accountId,doc);
          await assertSession(accountId);remember(null);PlannerWorkspace.restore(doc);location.reload();
        });
      }
      if(cmd==='delete')confirm('حذف نسخهٔ ابری','نسخهٔ فعلی و پیوست‌های ابری آن برای همیشه حذف می‌شوند. داده‌های دستگاه و بخش دوستان باقی می‌مانند.',async()=>{
        const previous=await current(accountId,revision);
        await rpc(accountId,'delete',revision);remember(null);showHead({revision:null});status('ready','حساب متصل است');
        await PlannerMedia.cleanup(client,accountId,previous);return 'نسخهٔ ابری حذف شد.';
      });
    };
    async function start(){
      try{if(!await connect())throw Error(missing);}
      catch(error){body.innerHTML=act('retry','تلاش دوباره','refresh-cw');throw error;}
      return account();
    }
    run(start);
  }
  window.Cloud={open,social,changed,status:()=>badge,
    connected:()=>!!identity, available:async()=>!!await connect(),
    login:async(mode,fields)=>{
      if(!['login','signup','reset'].includes(mode))throw Error('فرم معتبر نیست.');
      try{return await authenticate(mode,fields);}catch(error){throw Error(describe(error));}
    }
  };
  if(location.protocol!=='file:')connect().catch(()=>status('error','بررسی اتصال'));
})();
