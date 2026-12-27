'use strict';
// A configured site uses Supabase Auth and the social RPC. Local servers can run independently.
(function social(){
  const e = escapeHtml, glyph = (name,size=18) => icon(name,size);
  const button = (action,label,symbol='',value='',style='subtle') => `<button type="button" class="btn ${style}" data-sc="${action}" data-val="${e(value)}">${symbol?glyph(symbol,17):''}${label}</button>`;
  const small = (action,label,symbol,value='',style='') => `<button type="button" class="icon-btn ${style}" title="${label}" aria-label="${label}" data-sc="${action}" data-val="${e(value)}">${glyph(symbol,17)}</button>`;
  const panel = (html,cls='') => `<section class="card panel sc-panel ${cls}">${html}</section>`;
  const empty = (symbol,title,description) => `<div class="sc-empty">${glyph(symbol,30)}<strong>${title}</strong><span>${description}</span></div>`;
  const person = (u,copy=false) => {
    const handle=`<bdi dir="ltr">@${e(u.username)}</bdi>`;
    return `<div class="sc-person"><span class="sc-avatar" aria-hidden="true">${e([...u.name][0])}</span><div><b dir="auto">${e(u.name)}</b>${copy?`<button type="button" data-sc="copy-id" aria-label="کپی شناسهٔ من" title="کپی شناسهٔ من">${handle}${glyph('copy',14)}</button>`:handle}</div></div>`;
  };
  const badge = count => count?`<span class="sc-count">${fa(count)}</span>`:'';
  const row = (content,actions='') => `<div class="sc-row">${content}<div class="sc-actions">${actions}</div></div>`;
  const heading = (title,ic) => `<h2>${glyph(ic,21)}${title}</h2>`;
  const send = (label,ic='check') => `<button type="submit" class="btn">${glyph(ic,17)}${label}</button>`;
  const field = (label,name,attrs,value='') => `<label>${label}<input name="${name}" ${attrs} value="${e(value)}"></label>`;
  const dateField = (name,value='') => field('مهلت',name,'type="date" dir="ltr" min="0001-01-01" max="9999-12-31"',value);
  const form = (action,html,cls='') => `<form class="sc-form ${cls}" data-sc-form="${action}">${html}</form>`;
  const kindName = kind => kind==='focus'?'تمرکز گروهی':'پروژهٔ مشترک';
  const stages = {todo:'برای انجام',doing:'در حال انجام',done:'انجام شد'};
  let taskFilter='all';
  let root, state, signature, tab='feed', auth='login', invitation, roomId='', query='', found, draft='', editing='';
  let skew=0, busy=false, loading=false, requestId=0, unavailable='', pendingPaint=false, poll, ticker, pendingDialog;
  const active = () => root?.isConnected;
  const currentRoom = () => state?.rooms?.find(r=>r.id===roomId);
  const member = (users,id) => users.some(u=>u.id===id);
  const owner = room => room.owner.id===state.user.id;
  const status = (message='') => { if(active()) root.querySelector('.sc-status').textContent=message; };

  async function localRequest(action,body,signal) {
    const response=await fetch('/api/social/'+action,{
      cache:'no-store',signal,credentials:'same-origin',
      ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    });
    const data=await response.json();
    if(!response.ok)throw Object.assign(new Error(data.error||'درخواست انجام نشد.'),{status:response.status});
    return data;
  }
  async function api(action,body) {
    const start=Date.now(), aborter=new AbortController();
    const timeout=setTimeout(()=>aborter.abort(),13000);
    try {
      const cloud=await Cloud.social(action,body||{},aborter.signal);
      const data=cloud===null?await localRequest(action,body,aborter.signal):{...cloud,cloud:true};
      if(typeof data.serverTime==='number')skew=data.serverTime-(start+Date.now())/2;
      return data;
    } catch(error) {
      if(error.status||/[آ-ی]/.test(error.message))throw error;
      throw new Error('ارتباط با سرور دوستان برقرار نشد. دوباره تلاش کن.');
    } finally {clearTimeout(timeout);}
  }
  function clearUser() {
    taskFilter='all';
    if(state?.user||invitation?.room)invitation=null;
    if(pendingDialog?.open)pendingDialog.close();
    if(active())root.querySelector('.sc-body').replaceChildren();
    draft=''; found=undefined; query=''; roomId=''; editing=''; tab=invitation?'rooms':'feed';
  }
  function update(data,background=false) {
    const {serverTime,roomId:opened,...next}=data;
    const changedUser=state?.user?.id!==next.user?.id;
    if(changedUser)clearUser();
    if(opened){roomId=opened;taskFilter='all';tab='rooms';}
    const nextSignature=JSON.stringify(next);
    if(background && !changedUser && nextSignature===signature && !pendingPaint)return;
    state=next;signature=nextSignature;
    if(roomId&&!currentRoom()){roomId='';editing='';}
    if(editing&&!currentRoom()?.tasks?.some(task=>task.id===editing))editing='';
    if(invitation?.room&&!state.rooms?.some(r=>r.id===invitation.room))invitation=null;
    if(background&&!changedUser&&active()&&root.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea')){
      pendingPaint=true;return;
    }
    paint();
  }
  async function refresh() {
    if(!active()||busy||loading||location.protocol==='file:'||document.hidden)return;
    const token=++requestId;loading=true;
    try {
      const result=await api('state');
      if(token!==requestId)return;
      if(unavailable){unavailable='';status();}
      update(result,true);
    }catch(err){
      if(token!==requestId)return;
      unavailable=err.message;
      if(err.status===401&&state?.user)update({user:null,cloud:state.cloud});
      if(!state)paint();else status(err.message);
    }
    finally{if(token===requestId)loading=false;}
  }
  async function mutation(action,body={},after) {
    if(busy)return;
    const token=++requestId;loading=false;busy=true;status();
    if(active())root.setAttribute('aria-busy','true');
    try {
      const data=await api(action,body);
      if(token!==requestId)return;
      unavailable='';
      if(action==='search'){found=data.found;paint();return;}
      after?.();update(data);
    }catch(err){
      if(token!==requestId)return;
      if(err.status===401&&state?.user)update({user:null,cloud:state.cloud});
      else if(action==='change-task'&&!editing)paint();
      status(err.message);
    }finally{if(token===requestId){busy=false;if(active())root.removeAttribute('aria-busy');}}
  }
  function welcome() {
    const offline=location.protocol==='file:', signup=auth==='register';
    const intro=`<div class="sc-orbit" aria-hidden="true">${glyph('message-square-quote',32)}<i>${glyph('heart',21)}</i><i>${glyph('timer',21)}</i><i>${glyph('list-checks',21)}</i></div>
      <h2>با هم پیش بریم</h2><p>از روزت بنویس، کارها رو بین دوستات تقسیم کن و با یک تایمر مشترک روی هدفت تمرکز کن.</p>`;
    let content;
    if(offline){
      content=heading('اتصال به سرور دوستان','cloud')+`<p>این فایل آفلاینه. برای استفاده از بخش دوستان، نسخهٔ سایت رو باز کن.</p>
        <p>برای اجرای محلی از پوشهٔ پروژه <code dir="ltr">node server.js</code> رو اجرا کن، بعد نشانی سایت رو باز کن.</p>
        <div class="sc-actions"><a class="btn subtle" href="http://127.0.0.1:4124/#social">${glyph('external-link')}نسخهٔ محلی</a></div>`;
    }else if(!state&&unavailable){
      content=heading('اتصال به بخش دوستان','cloud')+`<p role="alert">${e(unavailable)}</p>`+button('reload','تلاش دوباره','refresh-cw');
    }else if(!state)content='<p role="status">در حال اتصال به سرور دوستان…</p>';
    else if(state.unconfigured){
      content=heading('راه‌اندازی بخش دوستان','cloud')+`<p>مدیر سایت باید نشانی پروژه و کلید عمومی <bdi>Supabase</bdi> را در <code dir="ltr">.env.local</code> وارد کند و با <code dir="ltr">npm run build</code> سایت را دوباره بسازد و منتشر کند.</p>`;
    }else if(state.cloud){
      const setup=state.needsProfile;
      const hint=invitation?'برای دعوت دوستات به '+kindName(invitation.kind)+' '+(setup?'نمایه‌ات رو بساز.':'وارد شو.') : '';
      content=heading(setup?'دوستات چطور پیدات کنن؟':'حساب لاپوتا','user-round')+
        `<p>${setup?'یک نام نمایشی و شناسهٔ یکتا برای خودت انتخاب کن. ایمیلت برای دیگران نمایش داده نمی‌شه.':'با حساب ابری‌ات وارد شو تا دوستات رو پیدا کنی و به اتاق‌های مشترک دسترسی داشته باشی.'}</p>
         ${hint?'<p class="sc-hint">'+hint+'</p>':''}`+
        button('cloud',setup?'ساخت نمایهٔ دوستان':'ورود یا ثبت‌نام',setup?'user-round':'cloud','','');
    }
    else content=`<div class="segment">${[['login','ورود'],['register','ثبت‌نام']].map(([k,label])=>`<button type="button" data-sc="auth" data-val="${k}" class="${k===auth?'active':''}" aria-pressed="${k===auth}">${label}</button>`).join('')}</div>
      ${invitation?'<p class="sc-hint">برای دعوت دوستات به '+kindName(invitation.kind)+' وارد شو.</p>':''}
      ${form(auth,`${signup?field('نام نمایشی','name','required maxlength="40" autocomplete="nickname" placeholder="نام تو"'):''}
        ${field('شناسهٔ کاربری','username','required autocomplete="username" minlength="3" maxlength="24" dir="ltr" autocapitalize="none" pattern="[A-Za-z0-9_]{3,24}" placeholder="your_id"')}
        ${signup?'<small>۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط</small>':''}
        ${field('رمز عبور','password',`required type="password" dir="ltr" minlength="8" maxlength="120" placeholder="حداقل ۸ کاراکتر" autocomplete="${signup?'new':'current'}-password"`)}
        ${send(signup?'ساخت حساب دوستان':'ورود به حساب دوستان','arrow-left')}`)}<small>اطلاعات دوستان و اتاق‌ها روی همین سرور نگهداری می‌شه.</small>`;
    return `<div class="sc-auth card"><div class="sc-intro">${intro}</div><section>${content}</section></div>`;
  }
  function people() {
    const {friends,incoming,sent,user}=state;
    const reply = id => button('accept','پذیرش','check',id)+small('decline','رد درخواست','x',id);
    const withdraw = id => button('withdraw','لغو درخواست','x',id,'plain');
    let result='';
    if(found===null)result='<p>کاربری با این شناسه پیدا نشد.</p>';
    else if(found){
      const id=found.id;
      result=row(person(found),id===user.id?'حساب شما':member(friends,id)?'دوست شما':member(sent,id)?withdraw(id):member(incoming,id)?reply(id):button('request','درخواست دوستی','plus',id));
    }
    const peopleCard=(title,users,action)=>users.length?panel(`<h2>${title}${badge(users.length)}</h2>${users.map(u=>row(person(u),action(u.id))).join('')}`):'';
    return panel(heading('پیدا کردن دوست','search')+form('search',`<input name="username" required aria-label="شناسهٔ دوست" dir="ltr" autocapitalize="none" autocomplete="off" placeholder="@username" maxlength="25" value="${e(query)}">${send('جستجو','search')}`,'sc-inline')+result)+
      peopleCard('درخواست‌های دریافتی',incoming,reply)+peopleCard('درخواست‌های ارسالی',sent,withdraw)+
      (peopleCard('دوستان من',friends,id=>small('remove','حذف دوست','trash-2',id,'danger'))||panel(empty('user-round','هنوز دوستی اضافه نکردی','شناسهٔ کامل دوستت رو در کادر بالا بنویس.')));
  }
  function feed() {
    const posts=state.posts.map(post=>panel(row(person(post.author),`<time datetime="${new Date(post.time).toISOString()}">${new Date(post.time).toLocaleString('fa-IR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time>${post.author.id===state.user.id?small('delete-post','حذف نوشته','trash-2',post.id,'danger'):''}`)+
      `<p class="sc-message" dir="auto">${e(post.message)}</p><button type="button" class="sc-like" data-sc="like" data-val="${post.id}" aria-pressed="${post.liked}" aria-label="پسندیدن نوشته">${glyph('heart')} ${fa(post.likes)}</button>`,'sc-post')).join('');
    return panel(form('post',`<textarea name="message" required maxlength="560" rows="3" dir="auto" aria-label="متن نوشته" placeholder="امروز به چی فکر می‌کنی؟">${e(draft)}</textarea>
      <div class="sc-row"><small>فقط برای دوستان · <span data-count>${fa([...draft].length)}</span> از ۲۸۰</small>${send('انتشار','pen-line')}</div>`))+
      (posts||panel(empty('message-square-quote','اولین نوشته‌ات رو منتشر کن','نوشته‌های تو و دوستات اینجا نمایش داده می‌شن.')));
  }
  function invitePanel() {
    const {kind,room,title,minutes,deadline,tasks}=invitation;
    const existing=room&&state.rooms.find(r=>r.id===room);
    const choices=state.friends.filter(u=>!existing||!member(existing.members,u.id)&&!member(existing.pending,u.id));
    return panel(row(heading('دعوت به '+kindName(kind),kind==='focus'?'timer':'folder-plus'),small('cancel-invite','انصراف','x'))+
      form('invite',`${existing?`<strong>${e(existing.title)}</strong>`:`${field('عنوان','title','required maxlength="110"',title)}${kind==='focus'?field('مدت تمرکز به دقیقه','minutes','type="number" required min="1" max="180"',minutes):dateField('deadline',deadline)}`}
        ${tasks?.length?`<p>نسخه‌ای از ${fa(tasks.length)} کار در پروژهٔ مشترک ایجاد می‌شه. تغییرات بعدی پروژهٔ شخصی جدا می‌مونه.</p>`:''}
        ${choices.length?`<fieldset><legend>انتخاب دوستان</legend><div class="sc-options">${choices.map(u=>`<label><input type="checkbox" name="guests" value="${u.id}">${person(u)}</label>`).join('')}</div></fieldset>${send('ارسال دعوت','arrow-left')}`:`<p>${state.friends.length?'دوست دیگری برای دعوت باقی نمونده.':'اول یک دوست اضافه کن. دعوتت تا اون موقع اینجا می‌مونه.'}</p>${button('tab','پیدا کردن دوست','search','friends')}`}`),'sc-invite');
  }
  function rooms() {
    if(invitation)return invitePanel();
    const open=currentRoom();
    if(open)return roomView(open);
    return (state.invites.length?panel(heading('دعوت‌های من','inbox')+state.invites.map(r=>row(`<div><b>${e(r.title)}</b><small>${kindName(r.kind)} از ${e(r.owner.name)}</small></div>`,button('join','پیوستن','plus',r.id)+small('dismiss','رد دعوت','x',r.id))).join('')):'')+
      panel(heading('اتاق‌های من','network')+`<div class="sc-actions">${button('create','پروژهٔ مشترک','folder-plus','project')}${button('create','تمرکز گروهی','timer','focus')}</div>`+
        (state.rooms.length?state.rooms.map(r=>`<button class="sc-room-link" type="button" data-sc="room" data-val="${r.id}">${glyph(r.kind==='focus'?'timer':'folder',23)}<span><strong>${e(r.title)}</strong><small>${kindName(r.kind)} · ${fa(r.members.length)} نفر${r.kind==='project'?' · '+fa(r.tasks.filter(t=>t.status==='done').length)+' از '+fa(r.tasks.length)+' کار':r.started!==null?` · <bdi dir="ltr" data-left="${r.id}"></bdi>`:' · '+fa(r.minutes)+' دقیقه'}</small></span>${glyph('chevron-left')}</button>`).join(''):empty('network','اولین اتاقت رو بساز','می‌تونی برای هر پروژه یا جلسهٔ تمرکز، دوستانت رو دعوت کنی.')));
  }
  function roomView(r) {
    const mine=owner(r);
    const roster=(users,pending)=>users.map(u=>row(person(u),`${pending?'<small>دعوت شده</small>':u.id===r.owner.id?'<small>میزبان</small>':''}${mine&&u.id!==r.owner.id?small('kick',pending?'لغو دعوت':'حذف عضو','x',u.id):''}`)).join('');
    return panel(`<div class="sc-row">${button('room','همهٔ اتاق‌ها','arrow-right','','plain')}${mine?button('more','دعوت دوست','plus'):''}</div><h2>${e(r.title)}</h2>${r.kind==='focus'?focusRoom(r):projectRoom(r)}`)+
      panel(heading('اعضای اتاق','user-circle')+roster(r.members,false)+roster(r.pending,true)+button('leave',mine?'بستن اتاق':'خروج از اتاق','log-out',r.id,'plain danger'));
  }
  const left = room => Math.max(0,room.remaining-(room.started===null?0:Date.now()+skew-room.started));
  function focusRoom(r) {
    return `<div class="sc-clock"><span>تمرکز گروهی · ${fa(r.minutes)} دقیقه</span><strong dir="ltr" data-left="${r.id}"></strong><small data-clock-status></small>
      ${owner(r)?`<div class="sc-actions">${button('clock','شروع','play','start','')}${button('clock','مکث','pause','pause','')}${button('clock','از نو','rotate-ccw','reset')}</div>`:`<small>کنترل تایمر با ${e(r.owner.name)} است.</small>`}</div>`;
  }
  function tick() {
    if(!active()){clearInterval(ticker);clearInterval(poll);return;}
    root.querySelectorAll('[data-left]').forEach(node=>{
      const room=state?.rooms?.find(r=>r.id===node.dataset.left);
      if(!room)return;
      const seconds=Math.ceil(left(room)/1000), running=room.started!==null&&seconds>0;
      const clock=fa(String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'));
      if(node.textContent!==clock)node.textContent=clock;
      const area=node.closest('.sc-clock');if(!area)return;
      area.querySelector('[data-clock-status]').textContent=!seconds?'جلسه تموم شد':running?'در حال تمرکز':room.members.length<2?'منتظر پیوستن یک دوست':seconds<room.minutes*60?'مکث':'آمادهٔ شروع';
      const start=area.querySelector('[data-val="start"]');
      if(start){start.hidden=running;start.disabled=room.members.length<2;area.querySelector('[data-val="pause"]').hidden=!running;}
    });
  }
  function projectRoom(r) {
    const options = (choices,value) => Object.entries(choices).map(([key,label])=>`<option value="${e(key)}" ${key===value?'selected':''}>${e(label)}</option>`).join('');
    const members = {'':'بدون مسئول',...Object.fromEntries(r.members.map(u=>[u.id,u.name]))};
    const taskForm = t => form(t?'change-task':'add-task',`${field('عنوان کار','title','required maxlength="160" placeholder="عنوان کار"',t?.title)}${dateField('due',t?.due)}${send(t?'ذخیره':'افزودن',t?'check':'plus')}${t?small('edit','انصراف','x'):''}`,'sc-inline sc-task-form');
    const visible=r.tasks.filter(t=>t.id===editing || taskFilter==='all' || (taskFilter==='mine' ? t.assignee===state.user.id : t.status!=='done'));
    const filters=r.tasks.length?`<div class="sc-task-filter" role="group" aria-label="فیلتر کارهای مشترک">${[['all','همه'],['mine','کارهای من'],['open','کارهای باز']].map(([id,label])=>`<button type="button" data-sc="filter-tasks" data-val="${id}" aria-pressed="${id===taskFilter}" ${editing?'disabled':''}>${label}</button>`).join('')}</div>`:'';
    const list=visible.map(t=>t.id===editing?taskForm(t):`<div class="sc-row sc-task" data-item="${t.id}"><div><strong class="${t.status==='done'?'sc-done':''}">${e(t.title)}</strong>${t.due?`<small>${dateText(t.due)}</small>`:''}</div><div class="sc-actions"><select name="status" aria-label="وضعیت کار">${options(stages,t.status)}</select><select name="assignee" aria-label="مسئول کار">${options(members,t.assignee)}</select>${small('edit','ویرایش کار','pencil',t.id)}${owner(r)?small('delete-task','حذف کار','trash-2',t.id,'danger'):''}</div></div>`).join('');
    return `<div class="sc-row"><small>${fa(r.tasks.filter(t=>t.status==='done').length)} از ${fa(r.tasks.length)} کار انجام شده</small><small>${r.deadline?'مهلت پروژه تا '+dateText(r.deadline):'بدون مهلت'}</small></div>`+
      (owner(r)?form('deadline',dateField('deadline',r.deadline)+send('تغییر مهلت','calendar-days'),'sc-inline'):'')+filters+
      (list || (r.tasks.length?`<p role="status">${taskFilter==='mine'?'کاری به تو واگذار نشده.':'همهٔ کارها انجام شده‌اند.'}</p>`:''))+(editing?'':taskForm());
  }
  function home() {
    const {friends,user,incoming,invites}=state;
    const navigation=`<nav class="sc-tabs card" aria-label="بخش‌های دوستان">${[['feed','نوشته‌ها','message-square-quote',0],['friends','دوستان','user-round',incoming.length],['rooms','اتاق‌ها','network',invites.length+(invitation?1:0)]].map(([id,label,ic,count])=>`<button type="button" data-sc="tab" data-val="${id}" aria-pressed="${id===tab}">${glyph(ic)}${label}${badge(count)}</button>`).join('')}</nav>`;
    const aside=panel(row(person(user,true),small('logout',state.cloud?'خروج از حساب ابری':'خروج از حساب دوستان','log-out'))+`<div class="sc-stats">${button('tab',fa(friends.length)+' دوست','user-round','friends','plain')}${button('tab',fa(state.rooms.length)+' اتاق','network','rooms','plain')}</div>`,'sc-profile')+
      panel(heading('شروع با هم','sparkles')+button('create','پروژهٔ مشترک','folder-plus','project')+button('create','تمرکز گروهی','timer','focus')+button('tab','پیدا کردن دوست','search','friends','plain'),'sc-shortcuts');
    return `<div class="sc-layout"><aside class="sc-stack">${aside}</aside><div class="sc-stack">${navigation}${tab==='friends'?people():tab==='rooms'?rooms():feed()}</div></div>`;
  }
  function paint() {
    if(!active())return;
    pendingPaint=false;
    const body=root.querySelector('.sc-body');
    // Preserve incomplete forms, including guest selections, on a live refresh.
    const pending=Array.from(body.querySelectorAll('[data-dirty]')).filter(node=>node.type!=='password').map(node=>({
      form:node.form.dataset.scForm,name:node.name,value:node.value,checked:node.checked
    }));
    body.innerHTML=state?.user?home():welcome();
    for(const input of body.querySelectorAll('input,textarea')){
      const p=pending.find(x=>x.form===input.form.dataset.scForm&&x.name===input.name&&(input.type!=='checkbox'||input.value===x.value));
      if(p){input.value=p.value;input.checked=p.checked;input.dataset.dirty='';}
    }
    tick();
  }
  function invite(options) {
    const {kind,title,minutes,deadline,tasks,room}=options;
    invitation={kind,title:title??(kind==='focus'?'جلسهٔ تمرکز':''),minutes:minutes??25,deadline:deadline||'',tasks:tasks||[],room};
    tab='rooms';roomId='';editing='';
    if(active()){
      root.querySelector('[data-sc-form="invite"]')?.remove();
      if(state?.user||state?.cloud)paint();
      else if(state&&!root.querySelector('.sc-hint'))root.querySelector('.sc-form')?.insertAdjacentHTML('beforebegin',`<p class="sc-hint">برای دعوت دوستات به ${kindName(kind)} وارد شو.</p>`);
    }
  }
  function submit(event) {
    event.preventDefault();if(busy)return;
    const f=event.target,action=f.dataset.scForm,fields=new FormData(f),data=Object.fromEntries(fields),done=()=>{f.querySelectorAll('[data-dirty]').forEach(node=>node.removeAttribute('data-dirty'));};
    if(action==='invite'){
      const guests=fields.getAll('guests');
      if(!guests.length)return status('حداقل یک دوست رو انتخاب کن.');
      const payload=invitation.room?{room:invitation.room,guests}:{kind:invitation.kind,title:data.title,guests,...(invitation.kind==='focus'?{minutes:Number(data.minutes)}:{deadline:data.deadline,tasks:invitation.tasks})};
      return mutation('invite',payload,()=>{invitation=null;});
    }
    if(action==='post'){
      if(!draft.trim()||[...draft.trim()].length>280)return status('نوشته باید بین ۱ تا ۲۸۰ نویسه باشه.');
      return mutation(action,data,()=>{draft='';done();});
    }
    if(action==='search'){query=data.username;found=undefined;}
    if(action==='deadline')data.room=roomId;
    if(action==='add-task')return mutation(action,{room:roomId,task:data},done);
    if(action==='change-task')return mutation(action,{...data,id:editing,room:roomId},()=>{editing='';done();});
    mutation(action,data,done);
  }
  async function copyHandle(btn){
    try {
      await navigator.clipboard.writeText('@'+state.user.username);
      if(btn.isConnected)notify('شناسه‌ات کپی شد.');
    }catch{
      if(!btn.isConnected)return;
      window.getSelection()?.selectAllChildren(btn.querySelector('bdi'));
      status('شناسه را انتخاب کردم. با گزینهٔ کپی آن را بردار.');
    }
  }
  function click(event) {
    const btn=event.target.closest('[data-sc]');if(!btn||busy)return;
    const {sc:action,val:id}=btn.dataset;status();
    if(action==='auth'){auth=id;paint();return;}
    if(action==='cloud'){Cloud.open(true);return;}
    if(action==='copy-id'){copyHandle(btn);return;}
    if(action==='filter-tasks'){taskFilter=id;paint();return;}
    if(action==='reload'){refresh();return;}
    if(action==='tab'){tab=id;editing='';roomId='';paint();return;}
    if(action==='create'){invite({kind:id});return;}
    if(action==='cancel-invite'){roomId=invitation.room||'';invitation=null;paint();return;}
    if(action==='more'){const r=currentRoom();invite({room:r.id,kind:r.kind});return;}
    if(action==='room'){roomId=id;taskFilter='all';editing='';paint();return;}
    if(action==='edit'){editing=id;paint();return;}
    if(action==='clock'){mutation(action,{room:roomId,command:id});return;}
    const messages={remove:'با حذف این دوست، دسترسی متقابل به اتاق‌هایی که میزبانی می‌کنید هم قطع می‌شه.', 'delete-post':'این نوشته برای همیشه حذف می‌شه.',kick:'این کاربر از لیست اعضا یا دعوت‌ها حذف می‌شه.', 'delete-task':'این کار از پروژهٔ مشترک حذف می‌شه.',leave:currentRoom()&&owner(currentRoom())?'با بستن اتاق، محتوای اون برای تمام اعضا حذف می‌شه.':'از این اتاق خارج می‌شی.'};
    const payload=['join','dismiss','leave'].includes(action)?{room:id}:['delete-task','kick'].includes(action)?{room:roomId,id}:{id};
    const apply=()=>mutation(action,payload,()=>{if(action==='logout')auth='login';});
    if(action==='logout'&&state.cloud)messages.logout='از حساب ابری در تمام بخش‌های برنامه روی این دستگاه خارج می‌شی. همگام‌سازی هم تا ورود دوباره متوقف می‌شه. ادامه می‌دی؟';
    if(messages[action])pendingDialog=modal(btn.title||btn.textContent,`<p class="form-copy">${messages[action]}</p>`,apply,action==='logout'?'خروج':'تأیید');else apply();
  }
  function renderPage(host) {
    clearInterval(poll);clearInterval(ticker);
    host.innerHTML='<div class="sc-root"><div role="alert" class="sc-status"></div><div class="sc-body"></div></div>';
    root=host.firstElementChild;
    root.addEventListener('click',click);
    root.addEventListener('submit',submit);
    root.addEventListener('input',event=>{
      const input=event.target;
      if(!input.form)return;
      input.dataset.dirty='';
      if(input.name==='message'){
        draft=input.value;root.querySelector('[data-count]').textContent=fa([...draft].length);
      }else if(input.form.dataset.scForm==='invite'&&['title','minutes','deadline'].includes(input.name))invitation[input.name]=input.value;
    });
    root.addEventListener('change',event=>{
      const input=event.target,item=input.closest('[data-item]');
      if(item&&input.matches('select'))mutation('change-task',{room:roomId,id:item.dataset.item,[input.name]:input.value});
    });
    paint();
    if(location.protocol==='file:')return;
    refresh();ticker=setInterval(tick,500);
    poll=setInterval(()=>{if(!active())return;if(state?.user||unavailable)refresh();},2500);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  document.addEventListener('planner:account',()=>{
    // Ignore responses from the previous session, including mutations still in flight.
    ++requestId;loading=busy=pendingPaint=false;unavailable='';
    clearUser();state=signature=undefined;auth='login';skew=0;
    if(active()){
      root.removeAttribute('aria-busy');status();paint();
      // Let Supabase finish its auth callback before requesting another session.
      setTimeout(refresh,0);
    }
  });
  window.Social={renderPage,invite};
})();
