// Supabase is loaded only when the user opens account settings. No automatic uploads.
(() => {
  'use strict';
  const keys={planner:'planner24.main.v1',maps:'mindmaps.v1',calendar:'planner24.schedule.v1',notes:'planner24.notes.v2',finance:'planner24.finance.v1'};
  const labels={planner:'کارها، پروژه‌ها و عادت‌ها',maps:'نقشه‌ها',calendar:'تقویم',notes:'یادداشت‌ها',finance:'اطلاعات مالی'};
  let client, loading;
  const table='planner_backups';
  const bad=()=>{throw Error('نسخهٔ پشتیبان معتبر نیست. تغییری ایجاد نشد.');};
  const outdated='نسخهٔ ابری تغییر کرده. دوباره بررسی کن.';
  const first='هنوز نسخهٔ پشتیبان نداری.';
  function report(error){
    if(['PGRST205','42P01','42501'].includes(error?.code))return 'جدول خصوصی فعال نیست. مدیر سایت باید فایل SQL پشتیبان را در Supabase اجرا کند.';
    if(error?.code==='23505')return outdated;
    if(error?.code==='email_not_confirmed')return 'اول ایمیل تأیید رو باز کن.';
    if(error?.code==='invalid_credentials')return 'ایمیل یا رمز عبور درست نیست.';
    if(error?.code==='user_already_exists')return 'این حساب قبلاً ساخته شده. وارد شو.';
    if(error?.status===429)return 'درخواست‌های زیادی ثبت شده. چند دقیقه بعد تلاش کن.';
    if(error?.name==='QuotaExceededError')return 'فضای مرورگر برای بازگردانی کافی نیست.';
    if(/[آ-ی]/.test(error?.message))return error.message;
    return 'ارتباط با سرویس برقرار نشد. اینترنت و تنظیمات حساب رو بررسی کن.';
  }
  async function connect(){
    if(client)return client;
    if(loading)return loading;
    loading=(async()=>{
      const res=await fetch('/api/cloud/config',{cache:'no-store'});
      const {url,publishable}=await res.json();
      if(!url||!publishable)throw Error('تنظیمات Supabase روی این سرور وارد نشده.');
      if(!window.supabase)await new Promise((ok,fail)=>{
        const script=document.createElement('script');script.src='/vendor/supabase.js';
        script.onload=ok;script.onerror=()=>fail(Error('کتابخانهٔ Supabase روی سرور نصب نشده.'));document.head.append(script);
      });
      client=window.supabase.createClient(url,publishable,{auth:{detectSessionInUrl:false}});
      return client;
    })();
    try{return await loading;}finally{loading=null;}
  }
  function capture(includeFinance){
    const payload={version:1};
    for(const [name,key] of Object.entries(keys)){
      if(name==='finance'&&!includeFinance)continue;
      const value=JSON.parse(localStorage.getItem(key));
      if(value==null)continue;
      if(name==='planner')delete value.notes;
      if(name==='notes')for(const note of value)note.media=note.media.filter(m=>m.kind!=='local');
      payload[name]=value;
    }
    if(!payload.planner||!stored)throw Error('ذخیره‌سازی محلی رو بررسی کن و دوباره تلاش کن.');
    if(new Blob([JSON.stringify(payload)]).size>4500000)throw Error('حجم نسخه بیش از حد مجازه.');
    return payload;
  }
  function validate(payload){
    if(payload?.version!==1||!payload.planner)bad();
    const planner=payload.planner;
    const isDay=day=>/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(+localDate(day));
    const list=(items,test)=>Array.isArray(items)&&items.every(x=>x && typeof x==='object' && test(x));
    const item=x=>typeof x.id==='string'&&/^[a-zA-Z0-9_-]+$/.test(x.id)&&typeof x.title==='string';
    if(typeof planner.name!=='string'||!['light','dark'].includes(planner.theme)||!list(planner.categories,item)||!list(planner.tasks,x=>item(x)&&isDay(x.date)&&(!x.due||isDay(x.due)))||!list(planner.habits,x=>item(x)&&Array.isArray(x.dates))||!list(planner.projects||[],item))bad();
    if(payload.maps && (!payload.maps.maps?.length||!list(payload.maps.maps,m=>{
      if(!Array.isArray(m.nodes)||m.nodes[0]?.id!==0||m.nodes[0].parent!==null)return false;
      const seen=new Set([0]);
      for(const n of m.nodes){if(!Number.isSafeInteger(n.id)||!Number.isInteger(n.color)||typeof n.label!=='string'||!Number.isFinite(n.x)||!Number.isFinite(n.y))return false;}
      const pending=new Map(m.nodes.slice(1).map(n=>[n.id,n.parent]));
      if(pending.size!==m.nodes.length-1||pending.has(0))return false;
      for(const id of pending.keys()){
        let p=id;const chain=new Set();
        while(!seen.has(p)){if(chain.has(p)||!pending.has(p))return false;chain.add(p);p=pending.get(p);}
        chain.forEach(k=>seen.add(k));
      }
      return true;
    })))bad();
    if(payload.calendar&&!list(payload.calendar,x=>item(x)&&isDay(x.date)))bad();
    if(payload.notes&&!list(payload.notes,x=>item(x)&&Array.isArray(x.media)))bad();
    if(payload.finance&&!['rows','loans','goals'].every(k=>list(payload.finance[k],x=>item(x)&&isDay(x.date))))bad();
  }
  function restore(payload){
    validate(payload);
    const previous=new Map();
    try{
      for(const [name,key] of Object.entries(keys)){
        if(!Object.hasOwn(payload,name))continue;
        const prev=localStorage.getItem(key);previous.set(key,prev);
        // Device-only images are not sent to the cloud. Retain their associations when possible.
        if(name==='notes'){
          const existing=JSON.parse(prev)||[];
          for(const old of existing){
            const local=old.media?.filter(media=>media.kind==='local');if(!local?.length)continue;
            const note=payload.notes.find(n=>n.id===old.id);
            if(note)note.media.push(...local);else payload.notes.push(old);
          }
        }
        localStorage.setItem(key,JSON.stringify(payload[name]));
      }
    }catch(error){
      for(const key of previous.keys())localStorage.removeItem(key);
      for(const [key,value] of previous)if(value!=null)localStorage.setItem(key,value);
      throw error;
    }
    location.reload();
  }
  function open(forFriends=false){
    const box=modal('حساب ابری',`<div class="cl-view"></div><p role="status" class="cl-message"></p>`);
    box.classList.add('cl-dialog');
    const body=$('.cl-view',box), status=$('.cl-message',box);
    const act=(id,label,ic,cls='subtle')=>`<button type="button" class="btn ${cls}" data-cloud="${id}">${icon(ic,17)}${label}</button>`;
    const fields=()=>`<label class="field">ایمیل<input name="email" type="email" dir="ltr" autocomplete="email" required></label><label class="field">رمز عبور<input name="password" type="password" dir="ltr" minlength="8" required autocomplete="${signUp?'new-password':'current-password'}" placeholder="حداقل ۸ نویسه"></label>`;
    let signUp=false, user, snapshot, busy=false, profile=false;
    if(location.protocol==='file:'){
      body.innerHTML='<p class="form-copy">برای استفاده از حساب ابری، برنامه را از روی سرور باز کن. نسخهٔ آفلاین اطلاعات را در همین مرورگر نگه می‌دارد.</p>';return;
    }
    function login(){
      profile=false;
      body.innerHTML=`<p class="form-copy">${forFriends?'با حساب ابری وارد بخش دوستان شو.':'برای پشتیبان‌گیری اختیاری با ایمیلت وارد شو.'}</p>${fields()}
        <div class="cl-actions"><button class="btn" type="submit">${signUp?'ساخت حساب':'ورود'}</button>${act('switch',signUp?'ورود به حساب':'ثبت‌نام','user-round','plain')}</div>`;
    }
    async function account(){
      const {data,error}=await client.auth.getSession();if(error)throw error;
      user=data.session?.user;
      if(!user){login();return;}
      if(forFriends)return enterFriends();
      profile=false;
      body.innerHTML=`<strong class="cl-email" dir="ltr">${esc(user.email)}</strong>
        <p class="form-copy">با زدن دکمهٔ ذخیره، کارها، پروژه‌ها، عادت‌ها، نقشه‌ها، متن یادداشت‌ها، لینک‌ها و رویدادهای تقویم به حساب شخصی‌ات منتقل می‌شن. عکس‌های دستگاه و فایل‌های صدا محلی می‌مونن.</p>
        <label class="cl-permission"><input type="checkbox" name="finance">اطلاعات مالی هم در نسخه ذخیره شود</label>
        <div class="cl-snapshot"></div><div class="cl-actions">${act('friends','ورود به بخش دوستان','user-round','plain')}${act('out','خروج از حساب ابری','log-out','plain')}</div>`;
      await refresh();
    }
    async function enterFriends(){
      const {data,error}=await client.auth.getSession();if(error)throw error;
      if(!data.session || data.session.user.id!==user.id)throw Error('دوباره وارد حساب شو.');
      const payload=profile?Object.fromEntries(new FormData($('form',box))):{};
      const res=await fetch('/api/social/supabase',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const result=await res.json();if(!res.ok)throw Error(result.error||'ورود به بخش دوستان انجام نشد.');
      if(result.needsProfile){
        profile=true;
        body.innerHTML=`<p class="form-copy">برای معرفی به دوستات، یک نام و شناسه برای این سرور انتخاب کن.</p>
          <label class="field">نام نمایشی<input required maxlength="40" name="name" value="${esc(db.name)}"></label>
          <label class="field">شناسهٔ دوستان<input required dir="ltr" name="username" pattern="[A-Za-z0-9_]{3,24}" placeholder="your_id"></label>
          <button class="btn" type="submit">ساخت نمایهٔ دوستان</button>`;return;
      }
      box.close();navigate('social');
    }
    async function refresh(){
      snapshot=null;
      const slot=$('.cl-snapshot',box);
      slot.innerHTML=act('refresh','بررسی دوباره','refresh-cw');
      const {data,error}=await client.from(table).select('updated_at,revision').eq('user_id',user.id).maybeSingle();
      if(error)throw error;
      snapshot=data;
      slot.innerHTML=`<p>${data?'آخرین نسخه · '+new Date(data.updated_at).toLocaleString('fa-IR',{dateStyle:'medium',timeStyle:'short'}):first}</p><div class="cl-actions">${act('upload','ذخیرهٔ نسخه','upload','')}${data?act('restore','بازگردانی','download')+act('delete','حذف','trash-2','plain danger'):''}</div>`;
    }
    function confirm(label,text,callback){
      modal(label,`<p class="form-copy">${esc(text)}</p>`,()=>run(callback),label);
    }
    async function run(job){
      if(busy||!box.open)return;
      busy=true;body.inert=true;status.textContent='در حال بررسی…';
      try{const message=await job();status.textContent=message||'';}
      catch(error){status.textContent=report(error);}
      finally{busy=false;body.inert=false;}
    }
    $('form',box).onsubmit=event=>{
      event.preventDefault();
      run(async()=>{
        if(profile)return enterFriends();
        if(user)return;
        const credentials=Object.fromEntries(new FormData(event.target));
        const {data,error}=signUp?await client.auth.signUp(credentials):await client.auth.signInWithPassword(credentials);
        if(error)throw error;
        if(!data.session){signUp=false;login();return 'لینک تأیید ایمیل رو باز کن و دوباره وارد شو.';}
        await account();
      });
    };
    body.onclick=event=>{
      const cmd=event.target.closest('[data-cloud]')?.dataset.cloud;if(!cmd||busy)return;
      status.textContent='';
      if(cmd==='switch'){signUp=!signUp;login();return;}
      if(cmd==='out')return run(async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;user=null;login();return 'از حساب ابری خارج شدی. اطلاعات مرورگر و حساب دوستان باقی می‌مونن.';});
      if(cmd==='friends')return run(enterFriends);
      if(cmd==='refresh')return run(refresh);
      const filter=q=>q.eq('user_id',user.id).eq('revision',snapshot.revision);
      if(cmd==='upload'){
        const finance=$('[name=finance]',box).checked;
        confirm('ذخیرهٔ نسخه', (snapshot?'نسخهٔ ابری قبلی جایگزین می‌شه. ':'')+(finance?'اطلاعات مالی هم ارسال می‌شه.':'اطلاعات مالی در نسخهٔ جدید نیست.'),async()=>{
          const payload=capture(finance);validate(payload);
          const {data:session}=await client.auth.getSession();if(session.session?.user.id!==user.id)throw Error('دوباره وارد حساب شو.');
          const q=client.from(table);
          const {data,error}=await (snapshot?filter(q.update({payload})):q.insert({payload})).select('revision');
          if(error)throw error;if(!data?.length)throw Error(outdated);
          await refresh();return 'نسخهٔ جدید ذخیره شد.';
        });
      }
      if(cmd==='delete')confirm('حذف نسخهٔ ابری','نسخهٔ ابری برای همیشه حذف می‌شه. اطلاعات این دستگاه حفظ می‌شه.',async()=>{
        const {data,error}=await filter(client.from(table).delete()).select('revision');if(error)throw error;if(!data.length)throw Error(outdated);
        await refresh();return 'نسخه حذف شد.';
      });
      if(cmd==='restore')run(async()=>{
        const {data,error}=await filter(client.from(table).select('payload')).maybeSingle();if(error)throw error;if(!data)throw Error(outdated);
        validate(data.payload);
        const sections=Object.keys(keys).filter(k=>Object.hasOwn(data.payload,k)).map(k=>labels[k]);
        confirm('بازگردانی',sections.join('، ')+' در این مرورگر با نسخهٔ ابری جایگزین می‌شن. ادامه می‌دی؟',()=>restore(data.payload));
      });
    };
    run(async()=>{await connect();if(box.open)await account();});
  }
  window.Cloud={open};
})();
