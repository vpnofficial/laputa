// The scenery and its player live outside the workspace so navigation never restarts the movie.
(function LaputaView(){
  'use strict';
  const root=document.documentElement, gate=$('#lp-welcome'), workspace=$('#lp-workspace');
  const film=$('#lp-film'), defaultMovie=film.getAttribute('src'), defaultPoster=film.getAttribute('poster');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const appearanceKey='laputa.scene.v1', guestKey='laputa.local';
  let busy=false, mode='login', unavailable=location.protocol==='file:', signedIn=false;
  let sceneURL='', sceneFile='', selection=0, paused, entry=0;
  const prefs={blur:24,opacity:74};
  try{
    const settings=JSON.parse(localStorage.getItem(appearanceKey));
    if(Number.isInteger(settings?.blur))prefs.blur=Math.max(0,Math.min(42,settings.blur));
    if(Number.isInteger(settings?.opacity))prefs.opacity=Math.max(48,Math.min(98,settings.opacity));
    if(typeof settings?.paused==='boolean')prefs.paused=settings.paused;
    prefs.custom=!!settings?.custom;
  }catch{}
  function persist(){try{localStorage.setItem(appearanceKey,JSON.stringify(prefs));}catch{}}
  function glass(){
    root.style.setProperty('--lp-blur',prefs.blur+'px');
    root.style.setProperty('--lp-opacity',prefs.opacity+'%');
  }
  function label(el,text,symbol){
    el.title=text;el.setAttribute('aria-label',text);el.innerHTML=icon(symbol,18);
  }
  function updateControls(){
    for(const control of $$('[data-lp=motion]')){
      label(control,paused?'پخش پس‌زمینه':'توقف پس‌زمینه',paused?'play':'pause');
      control.setAttribute('aria-pressed',String(!paused));
    }
    for(const control of $$('[data-lp=theme]')){
      const dark=db.theme==='dark';label(control,dark?'حالت روشن':'حالت تیره',dark?'sun':'moon');
    }
    for(const el of $$('[data-lp-filename]'))el.textContent=sceneFile||'باغ آسمان';
    for(const el of $$('[data-lp=reset-film]'))el.hidden=!sceneURL;
    const meta=$('meta[name=theme-color]');if(meta)meta.content=db.theme==='dark'?'#252142':'#b8baf5';
  }
  function playback(){
    paused=prefs.paused??reduced.matches;
    root.classList.toggle('lp-still',paused);updateControls();
    if(paused||document.hidden){film.pause();return;}
    film.muted=true;
    film.play().catch(err=>{
      if(err.name==='NotAllowedError'){paused=true;root.classList.add('lp-still');updateControls();}
    });
  }
  function files(action,file){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('laputa.background',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('video');
      open.onerror=()=>reject(open.error);open.onblocked=()=>reject(Error());
      open.onsuccess=()=>{
        const db=open.result,t=db.transaction('video',action==='get'?'readonly':'readwrite');
        const store=t.objectStore('video');
        const op=action==='put'?store.put(file,'background'):store[action]('background');
        t.oncomplete=()=>{db.close();resolve(op.result);};
        t.onabort=()=>{db.close();reject(t.error);};
      };
    });
  }
  async function useMovie(file,status,restore=false){
    const id=++selection, url=file?URL.createObjectURL(file):'';
    if(status)status.textContent='';
    if(file){
      const probe=document.createElement('video');probe.muted=true;probe.playsInline=true;
      try{
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(reject,12000);
          probe.onloadeddata=()=>{clearTimeout(timer);probe.videoWidth?resolve():reject();};
          probe.onerror=()=>{clearTimeout(timer);reject();};probe.preload='auto';probe.src=url;
        });
      }catch{
        URL.revokeObjectURL(url);
        if(status&&id===selection)status.textContent='این ویدیو پخش نمی‌شود. یک فایل MP4 یا WebM دیگر انتخاب کن.';
        return;
      }finally{probe.removeAttribute('src');probe.load();}
    }
    if(id!==selection){if(url)URL.revokeObjectURL(url);return;}
    const previous=sceneURL;sceneURL=url;sceneFile=file?.name||'';
    root.classList.toggle('lp-personal',!!url);
    if(url)film.removeAttribute('poster');else film.setAttribute('poster',defaultPoster);
    film.preload='auto';film.src=url||defaultMovie;film.load();playback();
    if(previous)URL.revokeObjectURL(previous);
    if(!restore){
      prefs.custom=!!file;persist();
      try{await files(file?'put':'delete',file);}
      catch{if(id===selection){prefs.custom=false;persist();if(status)status.textContent='تغییر ویدیو فقط تا بستن صفحه می‌ماند.';}}
    }
  }
  function appearance(){
    const slider=(key,title,max,min,unit)=>`<label class="lp-slider"><span>${title}</span><input dir="ltr" aria-label="${title}" data-lp-range="${key}" type="range" min="${min}" max="${max}" value="${prefs[key]}"><output data-unit="${unit}">${fa(prefs[key])}${unit}</output></label>`;
    const box=modal('ظاهر لاپوتا',`<div class="lp-custom">
      <div class="lp-movie-line"><button class="icon-btn" data-lp="motion" type="button"></button><div><small>ویدیوی پس‌زمینه</small><bdi data-lp-filename dir="auto"></bdi></div><button type="button" class="btn subtle" data-lp="browse">${icon('upload',16)}انتخاب ویدیو</button></div>
      <input hidden type="file" accept="video/*" aria-label="ویدیوی شخصی"><button type="button" class="lp-link" data-lp="reset-film">بازگشت به باغ آسمان</button>
      <p class="lp-hint">ویدیوی شخصی بی‌صدا پخش می‌شود و فقط در همین مرورگر می‌ماند.</p><p class="lp-status" role="status"></p>
      ${slider('blur','تاری شیشه',42,0,'')}${slider('opacity','ماتی شیشه',98,48,'٪')}
      <div class="lp-skin"><button type="button" data-lp="theme" class="icon-btn soft-btn"></button><span>تغییر حالت روشن و تیره</span><button type="button" class="lp-link" data-lp="reset-glass">مقادیر اولیه</button></div>
      <button class="btn lp-done" type="button" data-do="close">انجام شد</button></div>`);
    box.classList.add('lp-config');
    const input=$('[type=file]',box),status=$('.lp-status',box);
    $('[data-lp=browse]',box).onclick=()=>input.click();
    $('[data-lp=reset-film]',box).onclick=()=>useMovie(null,status);
    input.onchange=()=>{const file=input.files?.[0];if(file)useMovie(file,status);input.value='';};
    const sliders=$$('[data-lp-range]',box);
    for(const control of sliders)control.oninput=()=>{
      const output=control.nextElementSibling;
      prefs[control.dataset.lpRange]=Number(control.value);output.value=fa(control.value)+output.dataset.unit;
      glass();persist();
    };
    $('[data-lp=reset-glass]',box).onclick=()=>{for(const el of sliders){el.value=el.dataset.lpRange==='blur'?24:74;el.oninput();}};
    updateControls();
  }
  const lock=`<svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/></svg>`;
  const mail=`<svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="16" rx="4"/><path d="m3 6 8 6q1 1 2 0l8-6"/></svg>`;
  function showForm(next='login',message=''){
    mode=next;
    const email=$('#lp-email')?.value||'';
    const signup=mode==='signup', reset=mode==='reset';
    const title=unavailable?'به لاپوتا خوش اومدی':signup?'ساخت حساب':reset?'بازیابی رمز عبور':'ورود به لاپوتا';
    const intro=unavailable?'نسخهٔ آفلاین برنامه‌ات را روی همین دستگاه نگه می‌دارد.':signup?'با ایمیل و یک رمز تازه، حساب خودت را بساز.':reset?'لینک تغییر رمز را به ایمیلت می‌فرستیم.':'برای ادامه وارد حساب کاربری‌ات شو.';
    document.title=title+' | Laputa';
    gate.innerHTML=`<div class="lp-controls"><button type="button" data-lp="motion" class="icon-btn"></button><button type="button" data-lp="theme" class="icon-btn"></button><button type="button" data-lp="appearance" class="icon-btn" title="ظاهر لاپوتا" aria-label="ظاهر لاپوتا">${icon('sliders-horizontal',18)}</button></div>
      <div class="lp-scroll"><div class="lp-content">
      <div class="lp-logo" dir="ltr"><span class="lp-emblem" aria-hidden="true"></span>Laputa</div>
      <div class="lp-copy"><h1>${title}</h1><p>${intro}</p></div>
      ${unavailable?'':`<form id="lp-login">
        <label for="lp-email">ایمیل</label><div class="lp-entry">${mail}<input id="lp-email" name="email" required dir="ltr" type="email" placeholder="name@example.com" autocomplete="email" inputmode="email"></div>
        ${reset?'':`<div class="lp-password-label"><label for="lp-password">رمز عبور</label>${signup?'':'<button type="button" class="lp-link" data-lp="reset">رمزت رو فراموش کردی؟</button>'}</div>
        <div class="lp-entry">${lock}<input id="lp-password" placeholder="${signup?'حداقل ۸ نویسه':'••••••••'}" name="password" type="password" required dir="ltr" ${signup?'minlength="8" autocomplete="new-password"':'autocomplete="current-password"'}><button class="icon-btn" data-lp="show" type="button" aria-label="نمایش رمز عبور">${icon('eye',18)}</button></div>`}
        <p class="lp-status" role="status"></p>
        <button class="btn lp-go" type="submit">${reset?'ارسال لینک بازیابی':signup?'ساخت حساب':'ورود'}${icon('arrow-left',19)}</button>
      </form>`}
      ${!unavailable&&(reset||signup)?'':`${unavailable?'':'<div class="lp-divider">یا</div>'}<button type="button" class="btn lp-guest" data-lp="guest">${icon('laptop',19)}${unavailable?'باز کردن برنامه':'ادامه بدون حساب'}</button>`}
      ${unavailable?'':`<div class="lp-join">${signup?'حساب داری؟':reset?'':'حساب نداری؟'}<button type="button" class="lp-link" data-lp="${signup||reset?'login':'signup'}">${signup||reset?'برگشت به ورود':'ثبت‌نام'}</button></div>`}
      </div></div>`;
    if(!unavailable){$('#lp-email').value=email;$('.lp-status',gate).textContent=message;$('.lp-status',gate).classList.add('lp-info');}
    updateControls();
  }
  function enter(guest=false,immediate=false){
    if(root.dataset.stage!=='welcome')return;
    const id=++entry;
    try{if(guest)sessionStorage.setItem(guestKey,'1');else sessionStorage.removeItem(guestKey);}catch{}
    gate.inert=true;
    root.dataset.stage=immediate||reduced.matches?'desk':'opening';
    render();
    const complete=()=>{
      if(id!==entry)return;
      if($('#page').dataset.routeName!==current){render();$('#page').scrollTop=0;}
      gate.replaceChildren();root.dataset.stage='desk';workspace.inert=false;
      if(!$('dialog[open]')&&!immediate)$('#page').focus({preventScroll:true});
      window.dispatchEvent(new Event('resize'));
    };
    // Wait for the actual reveal, including its delay, even when the first render is slow.
    const reveal=root.dataset.stage==='opening'&&workspace.getAnimations().find(a=>a.animationName==='lp-arrive');
    if(reveal)reveal.finished.then(complete,complete);else complete();
  }
  function welcome(){
    entry++;closeNav();
    for(const box of $$('dialog[open]'))box.close();
    try{sessionStorage.removeItem(guestKey);}catch{}
    workspace.inert=true;gate.inert=false;root.dataset.stage='welcome';
    gate.replaceChildren();showForm();
  }
  gate.addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const form=e.target,submit=$('[type=submit]',form),msg=$('.lp-status',form);
    const fields=Object.fromEntries(new FormData(form));
    busy=true;form.setAttribute('aria-busy','true');submit.disabled=true;
    msg.textContent='';msg.classList.remove('lp-info');
    try{
      const result=await Cloud.login(mode,fields);
      if(!result)enter();else showForm('login',result);
    }catch(error){msg.textContent=error.message;}
    finally{busy=false;form.removeAttribute('aria-busy');submit.disabled=false;}
  });
  document.addEventListener('click',event=>{
    const b=event.target.closest('[data-lp]');if(!b)return;
    const op=b.dataset.lp;
    if(op==='appearance')appearance();
    if(op==='motion'){prefs.paused=!paused;persist();playback();}
    if(op==='theme'){toggleTheme();updateControls();}
    if(busy)return;
    if(op==='guest')enter(true);
    if(op==='welcome'){b.closest('dialog')?.close();welcome();}
    if(['login','signup','reset'].includes(op)){showForm(op);$('#lp-email')?.focus();}
    if(op==='show'){
      const input=$('#lp-password'),show=input.type==='password';input.type=show?'text':'password';
      label(b,show?'پنهان کردن رمز عبور':'نمایش رمز عبور',show?'eye-off':'eye');
    }
  });
  document.addEventListener('planner:account',()=>{
    const previous=signedIn;signedIn=Cloud.connected();
    if(signedIn){try{sessionStorage.removeItem(guestKey);}catch{}}
    if(signedIn&&!busy&&root.dataset.stage==='welcome')enter(false,true);
    if(!signedIn&&previous)welcome();
  });
  function start(){
    glass();playback();
    if(prefs.custom){const initial=selection;files('get').then(file=>{if(file&&initial===selection)useMovie(file,null,true);}).catch(()=>{});}
    signedIn=Cloud.connected();let guest=false;
    try{guest=sessionStorage.getItem(guestKey)==='1';}catch{}
    if(signedIn||guest)enter(!signedIn,true);
    else{
      showForm();
      // Warm only the local home view when the browser is idle. Keep it inert and
      // transparent, and always render fresh data on entry. Never mount a remote tab here.
      window.requestIdleCallback?.(()=>{
        if(current!=='home'||root.dataset.stage!=='welcome'||document.hidden||busy||reduced.matches)return;
        render({prepare:true});
        workspace.classList.add('lp-prepared');
      });
    }
    Cloud.available().then(online=>{
      if(!online&&!unavailable){unavailable=true;if(root.dataset.stage==='welcome')showForm();}
    }).catch(()=>{});
  }
  document.addEventListener('visibilitychange',playback);
  reduced.addEventListener('change',playback);
  new MutationObserver(updateControls).observe(root,{attributes:true,attributeFilter:['data-theme']});
  window.Laputa={start,appearance,ready:()=>root.dataset.stage==='desk'};
})();
