// Day planner and optional Google Calendar transfers.
(() => {
  'use strict';

  const KEY = 'planner24.schedule.v1';
  const CLIENT = 'planner24.google.clientId';
  const palette = ['#afa5ff','#71d7b6','#82b4ff','#ffaf84','#f992b0','#edcd78','#bca4ec'];
  const labels = ['نیلی','نعنایی','آبی','هلویی','صورتی','طلایی','بنفش'];
  const esc = escapeHtml;
  const color = value => palette.includes(value) ? value : palette[0];
  const pad = n => String(n).padStart(2,'0');
  const time = n => `${pad(Math.floor(n/60))}:${pad(n%60)}`;
  const minute = t => { const [h,m] = t.split(':').map(Number); return h*60+m; };
  const clock = d => d.getHours()*60 + d.getMinutes();
  const when = e => e.allDay ? 'تمام روز' : fa(`${time(e.start)} – ${time(e.end)}`);
  const duration = n => [n>=60?fa(Math.floor(n/60))+' ساعت':'',n%60?fa(n%60)+' دقیقه':''].filter(Boolean).join(' و ');
  const makeId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  function read() {
    try {
      const data=JSON.parse(localStorage.getItem(KEY));
      if(Array.isArray(data))return data.filter(e=>e && typeof e.id==='string' && typeof e.date==='string' && typeof e.title==='string' && Number.isInteger(e.start) && e.start>=0 && Number.isInteger(e.end) && e.end>e.start && e.end<=1440);
    } catch {}
    return [];
  }
  let events=read(), mounted;
  const rows=day=>events.filter(e=>e.date===day).sort((a,b)=>Number(b.allDay||false)-Number(a.allDay||false)||a.start-b.start||b.end-a.end);
  function dots(day) { return [...new Set(rows(day).map(e=>color(e.color)))].slice(0,3); }
  function write(next) {
    try { localStorage.setItem(KEY,JSON.stringify(next)); window.Cloud?.changed(); }
    catch { return 'تغییرات ذخیره نشد. فضای خالی و دسترسی مرورگر را بررسی کن.'; }
    events=next;
    return '';
  }
  const button=(cmd,label,ic,cls='icon-btn',show=false)=>`<button type="button" data-sch="${cmd}" title="${label}" aria-label="${label}" class="${cls}">${ic?icon(ic,18):''}${show?label:''}</button>`;
  function dialog(title,body) {
    const box=document.createElement('dialog');
    box.className='sch-dialog';box.dir='rtl';box.setAttribute('aria-label',title);
    box.innerHTML=`<form><div class="sch-head"><h2>${title}</h2>${button('close','بستن','x')}</div>${body}<p class="sch-err" role="alert"></p></form>`;
    const form=box.querySelector('form'), error=box.querySelector('.sch-err');
    box.addEventListener('click',e=>{if(e.target.closest('[data-sch="close"]'))box.close();});
    box.addEventListener('close',()=>box.remove(),{once:true});
    document.body.append(box);box.showModal();
    return {box,form,error,find:selector=>box.querySelector(selector)};
  }
  function edit(day,choose,original,at) {
    let selected=original?.date || day;
    const start=original?.start ?? at ?? (day===today()?Math.min(1380,Math.ceil(clock(new Date())/30)*30):540);
    const end=original?.end ?? Math.min(1440,start+60);
    const {box,form,error,find}=dialog(original?'ویرایش رویداد':'رویداد جدید',`
      <label>عنوان رویداد<input name="title" maxlength="140" value="${esc(original?.title)}" placeholder="مثلاً تمرین زبان" autofocus required autocomplete="off"></label>
      <div class="sch-date-row"><button type="button" class="sch-date" data-sch="date">${icon('calendar-days',17)}<span>${dateLong(selected)}</span></button><label class="sch-all"><input type="checkbox" name="allDay" ${original?.allDay?'checked':''}>تمام روز</label></div>
      <div class="sch-times"><label>شروع<input name="start" type="time" dir="ltr" required value="${time(start)}"></label><label>پایان<input name="end" type="time" dir="ltr" required value="${time(end%1440)}"></label></div>
      <div class="sch-lengths" role="group" aria-label="مدت رویداد">${[15,30,45,60,90].map(n=>`<button type="button" data-minutes="${n}" aria-label="${duration(n)}">${fa(n)}</button>`).join('')}<span>دقیقه</span></div>
      <p class="sch-hint" aria-live="polite"></p>
      <fieldset><legend>رنگ رویداد</legend><div class="sch-swatches">${palette.map((c,i)=>`<label style="--sch:${c}"><input type="radio" name="color" value="${c}" aria-label="${labels[i]}" ${c===color(original?.color)?'checked':''}><i>${icon('check',16)}</i></label>`).join('')}</div></fieldset>
      <label>توضیحات<textarea name="details" rows="3" maxlength="4000" placeholder="نشانی، یادآوری یا جزئیات بیشتر">${esc(original?.details)}</textarea></label>
      ${original?.gid?'<p class="sch-note">این نسخه از تقویم گوگل است. ویرایش و حذف فقط در همین مرورگر انجام می‌شود.</p>':''}
      <footer><button class="btn" type="submit">${original?'ذخیره تغییرات':'افزودن رویداد'}</button>${button('close','انصراف','','btn plain',true)}${original?button('delete','حذف رویداد','trash-2','icon-btn danger'):''}</footer>`);
    const fields=form.elements;
    function bounds() {
      return fields.allDay.checked ? [0,1440] : [minute(fields.start.value),fields.end.value==='00:00'?1440:minute(fields.end.value)];
    }
    function hint() {
      const all=fields.allDay.checked;
      fields.start.disabled=fields.end.disabled=all;
      find('.sch-times').hidden=all;
      find('.sch-lengths').hidden=all;
      const [a,b]=bounds();
      for (const option of form.querySelectorAll('[data-minutes]')) {
        const length=Number(option.dataset.minutes);
        option.disabled=all || !Number.isFinite(a) || a+length>1440;
        option.setAttribute('aria-pressed', !all && b-a===length);
      }
      const conflicts=rows(selected).filter(r=>r.id!==original?.id && !r.allDay && a<r.end && b>r.start);
      const tip=find('.sch-hint');
      tip.textContent=all?'':!(b>a)?'زمان پایان باید بعد از شروع باشد.':duration(b-a)+(b===1440?' تا نیمه‌شب':'')+(conflicts.length?' · تداخل با '+fa(conflicts.length)+' رویداد':'');
      tip.classList.toggle('sch-warn',!all && (!(b>a)||conflicts.length>0));
    }
    form.oninput=hint;
    find('.sch-lengths').onclick=e=>{
      const option=e.target.closest('[data-minutes]');
      if(!option || option.disabled)return;
      fields.end.value=time((minute(fields.start.value)+Number(option.dataset.minutes))%1440);
      hint();
    };
    fields.start.onchange=()=>{
      const [a,b]=bounds();if(b<=a)fields.end.value=time(Math.min(a+60,1440)%1440);
      hint();
    };
    hint();
    find('[data-sch=date]').onclick=()=>PersianPicker.open(selected,d=>{selected=d;find('.sch-date span').textContent=dateLong(d);hint();},dots);
    function commit(record) {
      if(original && !events.includes(original)){error.textContent='این رویداد در برگهٔ دیگری تغییر کرده. دوباره آن را باز کن.';return;}
      const next=events.filter(e=>e.id!==original?.id);
      if(record)next.push(record);
      const problem=write(next);
      if(problem){error.textContent=problem;return;}
      box.close();choose(record?.date||day);
    }
    if(original)find('[data-sch=delete]').onclick=()=>{
      const confirm=dialog('حذف رویداد',`<p>«${esc(original.title)}» از این دستگاه حذف شود؟</p><footer><button type="submit" class="btn">حذف</button>${button('close','انصراف','','btn plain',true)}</footer>`);
      confirm.form.onsubmit=e=>{e.preventDefault();confirm.box.close();commit(null);};
    };
    form.onsubmit=e=>{
      e.preventDefault();const [a,b]=bounds(),title=fields.title.value.trim();
      if(!title){error.textContent='یک عنوان وارد کن.';return;}
      if(!(b>a)){error.textContent='زمان پایان باید بعد از شروع باشد.';return;}
      commit({...original,id:original?.id||makeId(),date:selected,start:a,end:b,title,allDay:fields.allDay.checked,color:fields.color.value,details:fields.details.value.trim(),edited:!!original?.gid});
    };
  }

  function timeline(items) {
    const ends=[];
    const segments=items.filter(e=>!e.allDay).map(e=>{
      let lane=ends.findIndex(end=>end<=e.start);
      if(lane<0)lane=ends.length;
      ends[lane]=e.end;
      const label=esc(`${e.title}، ${when(e)}`);
      return `<button type="button" class="sch-block" data-sch="edit" data-id="${esc(e.id)}" style="--sch:${color(e.color)};left:${e.start/14.4}%;width:${(e.end-e.start)/14.4}%;top:${lane*35+4}px" aria-label="${label}" title="${label}"><span dir="auto">${esc(e.title)}</span></button>`;
    });
    return `<div class="sch-axis" dir="ltr"><div class="sch-track" style="height:${Math.max(1,ends.length)*35+4}px">
      ${Array.from({length:24},(_,h)=>`<button type="button" data-sch="hour" data-hour="${h}" aria-label="افزودن رویداد ساعت ${fa(h)}" title="${fa(time(h*60))}"></button>`).join('')}
      ${segments.join('')}</div><div class="sch-hours">${Array.from({length:9},(_,i)=>`<span>${fa(pad(i*3))}</span>`).join('')}</div></div>`;
  }
  function renderPage(host,day,choose) {
    mounted={host,day,choose};
    const items=rows(day);
    host.innerHTML=`<section class="sch-panel" aria-label="برنامهٔ روزانه">
      <div class="sch-head">
        <div class="sch-day">${button('prev','روز قبل','chevron-right')}<button type="button" data-sch="pick">${dateLong(day)}${icon('chevron-down',15)}</button>${button('next','روز بعد','chevron-left')}${day===today()?'':button('today','امروز','','sch-today',true)}</div>
        <div class="sch-actions">${items.length?button('export','خروجی تقویم این روز','download','icon-btn soft-btn'):''}${button('google','تقویم گوگل','calendar-check','btn subtle',true)}${button('new','رویداد جدید','plus','btn',true)}</div>
      </div>
      ${timeline(items)}
      ${items.length?`<div class="sch-items">${items.map(e=>`<button type="button" data-sch="edit" class="sch-item" style="--sch:${color(e.color)}" data-id="${esc(e.id)}">
        <strong dir="auto">${esc(e.title)}</strong><small><bdi dir="${e.allDay?'rtl':'ltr'}">${when(e)}</bdi>${e.gid?' · گوگل':''}${items.some(x=>x!==e&&!x.allDay&&!e.allDay&&x.end>e.start&&x.start<e.end)?'<em>هم‌زمان</em>':''}</small>
        ${e.details?`<span dir="auto">${esc(e.details)}</span>`:''}</button>`).join('')}</div>`:'<p class="sch-empty">برای برنامه‌ریزی این روز، یک ساعت از نوار بالا را انتخاب کن.</p>'}
    </section>`;
    host.onclick=e=>{
      const target=e.target.closest('button[data-sch]');if(!target)return;
      const {sch,id,hour}=target.dataset;
      switch(sch) {
        case 'prev':case 'next':choose(addDays(day,sch==='prev'?-1:1));break;
        case 'today':choose(today());break;
        case 'pick':PersianPicker.open(day,choose,dots);break;
        case 'new':edit(day,choose);break;
        case 'hour':edit(day,choose,null,Number(hour)*60);break;
        case 'edit':edit(day,choose,events.find(e=>e.id===id));break;
        case 'google':googleDialog(day,choose);break;
        case 'export':download(day,items);break;
      }
    };
  }

  const instant=(day,n)=>{const d=localDate(day);d.setHours(0,n,0,0);return d;};
  function download(day,items) {
    const stamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
    const clean=s=>String(s||'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[;,]/g,'\\$&');
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Laputa//Schedule//FA','CALSCALE:GREGORIAN'];
    for(const e of items){
      lines.push('BEGIN:VEVENT','UID:'+clean(e.id)+'@planner24.local','DTSTAMP:'+stamp(new Date()),'SUMMARY:'+clean(e.title),'DESCRIPTION:'+clean(e.details));
      if(e.allDay)lines.push('DTSTART;VALUE=DATE:'+day.replaceAll('-',''),'DTEND;VALUE=DATE:'+addDays(day,1).replaceAll('-',''));
      else lines.push('DTSTART:'+stamp(instant(day,e.start)),'DTEND:'+stamp(instant(day,e.end)));
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    const encoder=new TextEncoder();
    const folded=lines.map(line=>{
      let length=0,out='';
      for(const ch of line){
        const bytes=encoder.encode(ch).length;
        if(length+bytes>75){out+='\r\n ';length=1;}
        out+=ch;length+=bytes;
      }
      return out;
    }).join('\r\n')+'\r\n';
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([folded],{type:'text/calendar;charset=utf-8'}));
    link.download='laputa-'+day+'.ics';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }

  // Request access only after a click. Tokens are scoped to one transfer and never stored.
  const endpoint='https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const scope='https://www.googleapis.com/auth/calendar.events.owned';
  let loading;
  function loadIdentity(){
    if(window.google?.accounts?.oauth2)return Promise.resolve();
    if(!loading)loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
      script.onload=resolve;script.onerror=()=>{loading=null;script.remove();reject(new Error('بارگذاری گوگل انجام نشد. اتصال اینترنت را بررسی کن.'));};
      document.head.append(script);
    });
    return loading;
  }
  function authorize(clientId,permission) {
    return new Promise((resolve,reject)=>{
      const failed=()=>reject(new Error('دسترسی صادر نشد. تنظیمات گوگل و مجوز پنجرهٔ ورود را بررسی کن.'));
      const client=window.google.accounts.oauth2.initTokenClient({
        client_id:clientId,scope:permission,include_granted_scopes:false,
        callback:r=>r?.access_token && !r.error ? resolve(r.access_token) : failed(),error_callback:failed
      });
      client.requestAccessToken();
    });
  }
  async function googleFetch(token,url,body,signal) {
    const response=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal});
    if(response.status===409 && body)return {id:body.id};
    if(!response.ok)throw new Error('انتقال به گوگل انجام نشد. دسترسی تقویم و فعال بودن Calendar API را بررسی کن. ('+fa(response.status)+')');
    return response.json();
  }
  async function receive(day,token,signal) {
    const query=new URLSearchParams({timeMin:instant(day,0).toISOString(),timeMax:instant(day,1440).toISOString(),singleEvents:'true',orderBy:'startTime',maxResults:'250',fields:'nextPageToken,items(id,summary,description,start,end,colorId,status)'});
    const collected=new Map();
    do {
      const page=await googleFetch(token,endpoint+'?'+query,null,signal);
      for(const row of page.items||[]){
        if(row.status==='cancelled'|| !row.id || !row.start || !row.end)continue;
        const allDay=!!row.start.date;
        const a=new Date(row.start.dateTime), b=new Date(row.end.dateTime);
        if(allDay && (row.start.date>day || row.end.date<=day))continue;
        const start=allDay||dayKey(a)<day?0:clock(a),end=allDay||dayKey(b)>day?1440:clock(b);
        if(!(end>start))continue;
        const swatches={1:0,2:1,3:6,4:4,5:5,6:3,7:2,8:0,9:2,10:1,11:4};
        collected.set(row.id,{date:day,title:(row.summary||'بدون عنوان').slice(0,140),details:(row.description||'').slice(0,4000),start,end,allDay,gid:row.id,color:palette[swatches[row.colorId]??2]});
      }
      if(!page.nextPageToken)break;
      query.set('pageToken',page.nextPageToken);
    } while(!signal.aborted);
    if(signal.aborted)return;
    const next=[...events];let count=0;
    for(const entry of collected.values()){
      const i=next.findIndex(e=>(e.gid===entry.gid && e.date===day)||('p24'+e.id===entry.gid));
      if(i<0)next.push({...entry,id:makeId()});
      else if(!next[i].edited && !next[i].published)next[i]={...entry,id:next[i].id};
      else continue;
      count++;
    }
    const problem=write(next);if(problem)throw new Error(problem);
    return count?fa(count)+' رویداد دریافت یا به‌روز شد.':'رویداد جدیدی برای دریافت وجود ندارد.';
  }
  async function publish(day,token,signal,local) {
    let count=0;
    for(const e of local){
      if(signal.aborted)return;
      if(!events.includes(e))continue;
      const payload={id:'p24'+e.id,summary:e.title,description:e.details||'',colorId:['1','2','9','6','4','5','3'][palette.indexOf(color(e.color))],
        start:e.allDay?{date:day}:{dateTime:instant(day,e.start).toISOString()},
        end:e.allDay?{date:addDays(day,1)}:{dateTime:instant(day,e.end).toISOString()}};
      const result=await googleFetch(token,endpoint,payload,signal);
      const problem=write(events.map(x=>x===e?{...x,gid:result.id,published:true}:x));
      if(problem)throw new Error(problem);
      count++;
    }
    return fa(count)+' رویداد در تقویم اصلی گوگل ثبت شد.';
  }
  async function googleDialog(day,choose) {
    const {box,form,find,error}=dialog('تقویم گوگل',`
      <p class="sch-note">رویدادهای ${dateLong(day)} را از تقویم اصلی حساب گوگل دریافت کن یا رویدادهای جدید این روز را با عنوان و توضیحاتشان به آن بفرست. انتقال دستی است و ویرایش یا حذف محلی به گوگل منتقل نمی‌شود.</p>
      <label>شناسهٔ برنامهٔ گوگل (Client ID)<input name="clientId" dir="ltr" autocomplete="off" placeholder="….apps.googleusercontent.com" required></label>
      <p class="sch-note">از شناسهٔ عمومی OAuth برای وب استفاده کن. در Google Cloud، سرویس Calendar API را فعال و <bdi dir="ltr">${esc(location.origin)}</bdi> را به مبدأهای مجاز جاوااسکریپت اضافه کن.</p>
      <footer class="sch-transfer">${button('receive','دریافت از گوگل','download','btn',true)}${button('publish','ارسال به گوگل','upload','btn subtle',true)}</footer>
      <p class="sch-note sch-progress" role="status"></p>`);
    form.onsubmit=e=>e.preventDefault();
    const input=form.elements.clientId,send=find('[data-sch=publish]'),get=find('[data-sch=receive]'),status=find('.sch-progress');
    const controller=new AbortController();
    let busy=false,ready=false,changed=false;
    box.addEventListener('close',()=>{
      controller.abort();
      if(changed && mounted?.host.isConnected && mounted.day===day)choose(day);
    });
    function update() {
      const count=rows(day).filter(e=>!e.gid).length;
      get.disabled=busy||!ready;send.disabled=busy||!ready||!count;input.disabled=busy;
      send.lastChild.textContent=count?'ارسال '+fa(count)+' رویداد':'ارسال رویداد';
      send.setAttribute('aria-label',send.textContent);
    }
    update();
    if(!/^https?:$/.test(location.protocol)){
      error.textContent='برای اتصال به گوگل، برنامه را از روی سرور باز کن. خروجی فایل تقویم در نسخهٔ آفلاین هم در دسترس است.';
      return;
    }
    try{input.value=localStorage.getItem(CLIENT)||'';}catch{}
    if(!input.value){
      if(window.PLANNER_PUBLIC)input.value ||= window.PLANNER_PUBLIC.clientId || '';
      else fetch('/api/calendar/config',{signal:controller.signal}).then(r=>r.ok?r.json():null).then(v=>{if(!input.value && v?.clientId)input.value=v.clientId;}).catch(()=>{});
    }
    status.textContent='در حال آماده‌سازی اتصال…';
    try{await loadIdentity();ready=true;status.textContent='';update();}
    catch(e){status.textContent='';error.textContent=e.message;return;}
    async function transfer(importing) {
      if(busy)return;
      const clientId=input.value.trim();
      if(!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {error.textContent='یک شناسهٔ معتبر برنامهٔ گوگل وارد کن.';input.focus();return;}
      const local=rows(day).filter(e=>!e.gid);
      try {localStorage.setItem(CLIENT,clientId);} catch{}
      busy=true;update();error.textContent='';status.textContent='در انتظار اجازهٔ حساب گوگل…';
      try {
        const token=await authorize(clientId,importing?scope+'.readonly':scope);
        if(controller.signal.aborted)return;
        status.textContent='در حال انتقال رویدادها…';changed=true;
        status.textContent=importing?await receive(day,token,controller.signal):await publish(day,token,controller.signal,local);
      } catch(e) {
        status.textContent='';error.textContent=/[آ-ی]/.test(e.message)?e.message:'ارتباط با گوگل برقرار نشد. اتصال اینترنت و شناسهٔ برنامه را بررسی کن.';
      } finally {busy=false;update();}
    }
    get.onclick=()=>transfer(true);send.onclick=()=>transfer(false);
  }
  window.addEventListener('storage',e=>{
    if(e.key!==KEY && e.key!==null)return;
    events=read();
    if(mounted?.host.isConnected)mounted.choose(mounted.day);
  });
  window.Schedule={renderPage,dots};
})();
