'use strict';
const nav = {
  home: ['امروز','house'], tasks:['کارهای من','list-checks'], projects:['پروژه‌ها','folder-open'],
  habits:['عادت‌ها','circle-check-big'], calendar:['تقویم','calendar-days'], timer:['تایمر و پومودورو','timer'],
  map:['نقشه ذهنی','network'], notes:['یادداشت‌ها','notebook-pen'], finance:['مدیریت مالی','chart-pie'],
  social:['دوستان','message-square-quote'], reports:['گزارش‌ها','chart-no-axes-column']
};
const route = () => Object.hasOwn(nav, location.hash.slice(1)) ? location.hash.slice(1) : 'home';
let current=route(), selected=today(), filterBy='all', status='all', chosenMap, lastDate=today();
let toastTimer;
const esc=escapeHtml;
const button=(action,name,title,cls='',attrs='') => `<button type="button" class="icon-btn ${cls}" data-do="${action}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${icon(name)}</button>`;
const mainBtn=(action,label,name='plus',cls='') => `<button type="button" class="btn ${cls}" data-do="${action}">${icon(name,18)}${label}</button>`;
const dot=color=>`<i class="dot" style="--tag:${/^#[0-9a-f]{6}$/i.test(color)?color:colors[0]}"></i>`;
function notify(text){
  const toast=$('#toast'); toast.textContent=stored ? text : 'ذخیره‌سازی مرورگر غیرفعال است. تغییرات ماندگار نیست.';
  clearTimeout(toastTimer);toast.classList.add('show');toastTimer=setTimeout(()=>toast.classList.remove('show'),2800);
}
function closeNav(){document.body.classList.remove('drawer');}
function navigate(path, reset=false){
  closeNav();
  if(reset){selected=today();filterBy='all';status='all';chosenMap=undefined;}
  if(location.hash!=='#'+path) history.pushState(null,'','#'+path);
  current=path; render();$('#page').scrollTop=0;
}
function followRoute(){if(current!==route()){closeNav();current=route();if(Laputa.ready()){render();$('#page').scrollTop=0;}}}
window.addEventListener('popstate',followRoute);
window.addEventListener('hashchange',followRoute);
function updateCloudStatus(value=window.Cloud?.status?.()){
  const {state='local',text='ذخیره روی دستگاه'}=value||{};
  for(const slot of $$('[data-cloud-status]')){
    slot.textContent=text;
    const control=slot.closest('button');
    control.dataset.state=state;
    control.title='حساب ابری · '+text;
  }
}
document.addEventListener('planner:cloud-status',event=>updateCloudStatus(event.detail));
function cloudButton(compact=false){
  return `<button type="button" data-do="cloud" class="cloud-control ${compact?'icon-btn cloud-mobile':'cloud-account'}" aria-label="حساب ابری">
    <i>${icon('cloud',20)}</i><span>حساب ابری<small data-cloud-status></small></span>${compact?'':icon('chevron-left',16)}</button>`;
}
function sidebar(){
  const link=key=>`<a href="#${key}" data-route="${key}" class="nav-item ${current===key?'active':''}" ${current===key?'aria-current="page"':''} title="${nav[key][0]}">${icon(nav[key][1],21)}<span>${nav[key][0]}</span>${key==='tasks'&&dayTasks(today()).some(t=>!t.done)?`<small>${fa(dayTasks(today()).filter(t=>!t.done).length)}</small>`:''}</a>`;
  $('#sidebar').innerHTML=`<div class="brand"><a href="#home" data-route="home"><span class="lp-emblem" role="img" aria-label="لاپوتا"></span><strong dir="ltr">Laputa</strong></a>${button('collapse','panel-right','جمع و باز کردن منو','collapse')}</div>
    <div class="lp-sections"><nav class="side-links">${Object.keys(nav).map(link).join('')}</nav>
    </div><div class="side-bottom">
    <div class="lp-tags"><button type="button" data-do="categories" title="دسته‌بندی‌ها">${icon('tags',18)}<span>دسته‌بندی‌ها</span></button>${button('category-add','plus','دسته‌بندی جدید')}</div>
    ${cloudButton()}
    <div class="account-line">
      <button class="profile" data-do="settings" title="تنظیمات" aria-label="تنظیمات"><img alt="" width="36" height="36" src="assets/avatar.svg"><span>${esc(db.name)}</span>${icon('settings',18)}</button>
      <button class="theme-line icon-btn" data-do="theme" role="switch" aria-checked="${db.theme==='dark'}" aria-label="حالت شب" title="${db.theme==='dark'?'حالت روشن':'حالت شب'}">${icon(db.theme==='dark'?'sunrise':'moon',19)}</button>
    </div></div>`;
  updateCloudStatus();
  const quick=['home','tasks','habits','timer'];
  $('#mobile-nav').innerHTML=quick.map(link).join('')+`<button data-do="drawer" class="nav-item ${quick.includes(current)?'':'active'}">${icon('menu',21)}<span>بیشتر</span></button>`;
  $('#mobile-nav [data-route="timer"] span').textContent='تایمر';
  const links=$('#sidebar .lp-sections');
  requestAnimationFrame(()=>{
    if(!links.isConnected||links.scrollHeight<=links.clientHeight)return;
    const item=links.querySelector('[aria-current=page]');
    if(item)links.scrollTop=Math.max(0,item.getBoundingClientRect().bottom-links.getBoundingClientRect().bottom+6);
  });
}
function categoriesPanel(){
  closeNav();
  const box=modal('دسته‌بندی‌ها',`<div class="lp-categories">${db.categories.map(c=>`<div class="cat-link">
    <button type="button" data-do="filter-category" data-id="${esc(c.id)}">${dot(c.color)}<span>${esc(c.title)}</span><small>${fa(db.tasks.filter(t=>t.category===c.id&&!t.done).length)} کار باز</small></button>
    ${button('category-edit','pencil','ویرایش دسته‌بندی','','data-id="'+esc(c.id)+'"')}</div>`).join('')}</div>${mainBtn('category-add','دسته‌بندی جدید','plus','lp-settings')}`);
  box.addEventListener('click',e=>{if(e.target.closest('[data-do]'))box.close();});
}
function weekBar(){
  return `<section class="week-bar card" aria-label="تقویم هفتگی">
    ${button('prev-week','chevron-right','هفته قبل')}
    ${week(selected).map((date,i)=>`<button class="day ${date===selected?'selected':''} ${date===today()?'present':''}" data-do="day" data-date="${date}" aria-label="${dateLong(date)}" aria-pressed="${selected===date}"><span class="lp-long-day">${weekdays[i]}</span><span class="lp-short-day" aria-hidden="true">${['ش','ی','د','س','چ','پ','ج'][i]}</span><b>${dateNumber(date)}</b><i>${dayDots(date).map(dot).join('')}</i></button>`).join('')}
    ${button('next-week','chevron-left','هفته بعد')}
  </section>`;
}
function dateButton(){return `<div class="date-label"><button type="button" data-do="date-picker">${icon('calendar-days',18)}${dateLong(selected)}${icon('chevron-down',15)}</button>${selected!==today()?'<button class="back-today" data-do="today">امروز</button>':''}</div>`;}
function header(){
  const home=current==='home';
  const upcoming=dayTasks(today()).some(t=>!t.done&&t.time);
  const actions=button('search','search','جستجو')+button('bell','bell','یادآوری‌های امروز',upcoming?'unread':'')+button('ambience','headphones','صدای پس‌زمینه',Ambience.playing()?'is-playing':'')+button('appearance','sliders-horizontal','ظاهر لاپوتا','lp-tools')+cloudButton(true);
  const menu=button('drawer','menu','نمایش منو','mobile-toggle');
  if(home) return `<header class="wrap home-header"><div class="hero"><div class="hero-inner"><div class="hero-copy"><div class="welcome">${menu}<h1>سلام، ${esc(db.name)}!</h1></div>${dateButton()}</div><div class="header-actions">${actions}</div></div></div>${weekBar()}</header>`;
  return `<header class="wrap page-header"><div class="welcome">${menu}<h1>${nav[current][0]}</h1></div><div class="header-actions">${actions}</div></header>`;
}
function cardTitle(page,title,ic,tint,actions='',badge=''){
  return `<div class="card-title"><a href="#${page}" data-route="${page}" class="heading"><i class="tile ${tint}">${icon(ic,21)}</i><h2>${title}</h2></a>${badge}<div class="tools">${actions}</div></div>`;
}
function empty(label, action, title, image='list-checks'){
  return `<div class="empty">${icon(image,32)}<p>${label}</p>${action?mainBtn(action,title,'plus','subtle'):''}</div>`;
}
function taskRow(t,withDate=false){
  const cat=categoryOf(t);
  const summary=Projects.summary(t);
  return `<div class="task-row ${t.done?'done':''}" data-task="${t.id}">
    <button class="tick" role="checkbox" aria-label="${esc(t.title)}" aria-checked="${t.done}" data-do="task-toggle" data-id="${t.id}">${t.done?icon('check',15):''}</button>
    <button class="task-name" data-do="task-edit" data-id="${t.id}"><span>${esc(t.title)}</span>${summary?`<small class="pj-summary">${summary}</small>`:''}${withDate?`<small>${dateLong(t.date)}</small>`:''}</button>
    ${cat?`<button class="tag" style="--tag:${safeColor(cat.color)}" data-do="filter-category" data-id="${cat.id}">${esc(cat.title)}</button>`:''}
    <span class="task-time">${t.time?icon('clock',14)+'<bdi dir="ltr">'+fa(t.time)+'</bdi>':'بدون زمان'}</span>
    ${button('task-menu','ellipsis','گزینه‌های کار','task-more','data-id="'+t.id+'"')}
  </div>`;
}
let insightQuery='', insightOrder='time';
function bindInsights(page,current){
  if(current!=='tasks'){insightQuery='';return;}
  const bar=$('.task-insights',page);
  if(!bar)return;
  const input=$('input',bar),sort=$('select',bar),list=$('.task-list',page);
  const priorities={high:0,normal:1,low:2};
  const normalize=s=>s.toLowerCase().replace(/[\s‌]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک');
  const projects=new Map(db.projects.map(p=>[p.id,p.title]));
  const source=(filterBy==='all'?dayTasks(selected):db.tasks.filter(t=>t.category===filterBy))
    .filter(t=>status==='all'||t.done===(status==='done'));
  const entries=source.map(t=>({task:t,text:normalize([t.title,t.details,categoryOf(t)?.title,projects.get(t.projectId),...(t.subtasks||[]).map(s=>s.title)].join(' '))}));
  const chronological=(a,b)=>a.date.localeCompare(b.date)||(a.time||'99').localeCompare(b.time||'99');
  function refresh(){
    insightQuery=input.value; insightOrder=sort.value;
    const q=normalize(insightQuery);
    const rows=entries.filter(x=>x.text.includes(q)).map(x=>x.task).sort((a,b)=>{
      if(insightOrder==='priority')return (priorities[a.priority]??1)-(priorities[b.priority]??1)||chronological(a,b);
      if(insightOrder==='due')return (a.due||'9999-12-31').localeCompare(b.due||'9999-12-31')||chronological(a,b);
      if(insightOrder==='open')return Number(!!a.done)-Number(!!b.done)||chronological(a,b);
      return chronological(a,b);
    });
    $('output',bar).textContent=fa(rows.length)+' کار · '+fa(rows.filter(t=>t.done).length)+' انجام‌شده';
    list.innerHTML=rows.length?rows.map(t=>taskRow(t,filterBy!=='all')).join(''):q?empty('کاری با این عبارت پیدا نشد.',null,null,'search'):empty('کاری در این فهرست نیست.','task-add','کار جدید');
  }
  input.value=insightQuery;sort.value=insightOrder;
  input.oninput=sort.onchange=refresh;
  refresh();
}
function taskCard(home=false,month=false){
  const all=dayTasks(selected),count=all.filter(t=>t.done).length;
  const label=month?dateText(selected):selected===today()?'کارهای امروز':'کارهای روز';
  const badge=`<small class="badge">${fa(count)} از ${fa(all.length)}</small>`;
  const add=home ? mainBtn('task-add','کار جدید','plus','quick-task') : button('task-add','plus','کار جدید','soft-btn');
  const head=cardTitle('tasks',label,'list-checks','blue',add,badge);
  return `<section class="card panel tasks-card ${home?'compact':''}">
   ${home||month?head:`<div class="filter-line"><div class="segment">${[['all','همه'],['open','انجام‌نشده'],['done','انجام‌شده']].map(([id,text])=>`<button data-do="task-status" data-id="${id}" aria-pressed="${status===id}" class="${status===id?'active':''}">${text}</button>`).join('')}</div>
   <select aria-label="فیلتر دسته‌بندی" id="filter-category"><option value="all">همه دسته‌ها</option>${db.categories.map(c=>`<option value="${c.id}" ${filterBy===c.id?'selected':''}>${esc(c.title)} (همه روزها)</option>`).join('')}</select></div>
   <div class="task-insights"><label>${icon('search',17)}<input type="search" aria-label="جستجو در فهرست کارها" placeholder="جستجو در کارها، پروژه‌ها و زیرکارها"></label>
     <select aria-label="ترتیب کارها"><option value="time">زمان برنامه</option><option value="priority">اولویت بیشتر</option><option value="due">نزدیک‌ترین مهلت</option><option value="open">ابتدا کارهای باز</option></select>
     <output aria-live="polite"></output></div>`}
   ${home&&all.length?`<progress class="task-progress" aria-label="پیشرفت کارهای روز" value="${count}" max="${all.length}"></progress>`:''}
   <div class="task-list">${home||month?(all.length?all.map(t=>taskRow(t)).join(''):empty('برای این روز کاری ثبت نکردی.',home?null:'task-add','کار جدید')):''}</div>
  </section>`;
}
function habitCard(home=false){
  const days=week(selected);
  const list=db.habits.map(h=>`<div class="habit-row">
    <button class="habit-name" data-do="habit-edit" data-id="${h.id}" style="--tag:${safeColor(h.color)}"><i>${icon(h.icon,17)}</i><span>${esc(h.title)}${home?'':`<small>${fa(days.filter(d=>h.dates.includes(d)).length)} از ۷ روز</small>`}</span></button>
    ${days.map(d=>{
      const done=h.dates.includes(d);
      return `<button data-do="habit-toggle" data-date="${d}" data-id="${h.id}" aria-label="${esc(h.title)}، ${dateLong(d)}" aria-pressed="${done}" class="habit-check ${done?'checked':''} ${d===selected?'chosen':''}" style="--tag:${safeColor(h.color)}" ${d>today()?'disabled':''}>${done?icon('check',15):''}</button>`;
    }).join('')}
    ${home?'':button('habit-edit','pencil','ویرایش عادت','','data-id="'+h.id+'"')}
  </div>`).join('');
  return `<section class="card panel habits-card ${home?'compact':'full'}">
    ${cardTitle('habits',home?'پیگیری عادت‌ها':'عادت‌های این هفته','flame','peach',button('habit-add','plus','عادت جدید','soft-btn'))}
    ${list?`<div class="habit-matrix"><div class="habit-row letters"><span></span>${days.map((d,i)=>`<span class="${d===selected?'picked':''}">${home?weekdays[i].slice(0,1):dateNumber(d)}</span>`).join('')}</div>${list}</div>`:empty('اولین عادتت رو اضافه کن.','habit-add','عادت جدید','sprout')}
  </section>`;
}
function mapPreview(){
  const m=getMindMaps().find(x=>x.active)||getMindMaps()[0];
  let nodes=[];
  try{ nodes=JSON.parse(localStorage.getItem('mindmaps.v1'))?.maps.find(x=>x.id===m.id)?.nodes||[]; }catch{}
  const names=(nodes.length?nodes.filter(x=>x.parent===0).map(x=>x.label):['یادگیری','سلامتی','مسیر شغلی','زندگی شخصی']).slice(0,4);
  const branches=['M200 90 C263 90 248 39 325 39','M200 90 C137 90 152 39 75 39','M200 90 C263 90 248 141 325 141','M200 90 C137 90 152 141 75 141'];
  return `<section class="card panel maps-card">
    ${cardTitle('map','نقشه ذهنی','network','mint',button('open-map','arrow-up-left','باز کردن نقشه ذهنی','soft-btn'))}
    <button class="map-preview" data-do="open-map" aria-label="باز کردن نقشه ${esc(m.name)}">
      <svg viewBox="0 0 400 180" preserveAspectRatio="none">${names.map((_,i)=>`<path d="${branches[i]}" fill="none" stroke="${colors[[4,3,1,2][i]]}" stroke-width="2" opacity=".75"/>`).join('')}</svg>
      <b>${esc(m.name)}</b>${names.map((text,i)=>`<span style="--tag:${colors[[4,3,1,2][i]]};left:${i%2?'18.75':'81.25'}%;top:${i<2?'21.66':'78.33'}%">${esc(text)}</span>`).join('')}
    </button></section>`;
}
function reports(){
  const days=week(selected), focus=new Map();
  try {
    const log=JSON.parse(localStorage.getItem('planner.focus.v1'))?.log;
    if(Array.isArray(log))for(const row of log){
      if(!Number.isFinite(row?.time)||!Number.isFinite(row.minutes))continue;
      const key=dayKey(new Date(row.time));
      if(days.includes(key))focus.set(key,(focus.get(key)||0)+row.minutes);
    }
  }catch{}
  if(days.includes(today()))focus.set(today(),Focus.minutesToday());
  const daily=days.map(date=>{
    const tasks=dayTasks(date);
    return {date,total:tasks.length,done:tasks.filter(t=>t.done).length,habits:db.habits.filter(h=>h.dates.includes(date)).length,minutes:focus.get(date)||0};
  });
  const sum=field=>daily.reduce((n,d)=>n+d[field],0);
  const max=Math.max(1,...daily.map(d=>d.total)), total=sum('total'), done=sum('done');
  const values=[['list-checks','blue','انجام کارهای هفته',fa(done)+' از '+fa(total)],['flame','peach','ثبت عادت در هفته',fa(sum('habits'))+' بار'],['timer','lilac','تمرکز در هفته',fa(sum('minutes'))+' دقیقه']];
  return `<div class="summary">${values.map(([ic,tint,label,value])=>`<div class="card panel"><i class="tile ${tint}">${icon(ic)}</i><small>${label}</small><strong>${value}</strong></div>`).join('')}</div>
    <section class="card panel report">${cardTitle('tasks','کارهای هفته','chart-column','blue','',`<span class="legend">${dot(colors[0])}انجام‌شده ${dot(colors[1])}باقی‌مانده</span>`)}
    <div class="report-range"><span>${dateText(days[0])} تا ${dateText(days[6])}</span><strong>${total?fa(Math.round(100*done/total))+'٪ انجام شده · '+fa(total-done)+' کار باز':'هنوز کاری برای این هفته ثبت نشده'}</strong></div>
    <div class="chart">${daily.map(({date,total,done},i)=>{
      const description=dateLong(date)+'، '+fa(done)+' از '+fa(total)+' کار انجام شده';
      return `<button data-do="tasks-day" data-date="${date}" title="${description}" aria-label="نمایش کارهای ${description}"><small>${fa(done)} از ${fa(total)}</small><div style="height:${total/max*65}%"><i style="height:${done/(total||1)*100}%"></i></div><span>${weekdays[i]}</span></button>`;
    }).join('')}</div>
    <details class="report-days"><summary>جزئیات روزانهٔ هفته</summary>
      <table aria-label="کارها، عادت‌ها و تمرکز هر روز"><thead><tr><th scope="col">روز</th><th scope="col">انجام‌شده</th><th scope="col">باز</th><th scope="col">عادت</th><th scope="col">دقیقهٔ تمرکز</th></tr></thead>
      <tbody>${daily.map(({date,done,total,habits,minutes},i)=>`<tr><th scope="row"><button data-do="tasks-day" data-date="${date}" title="نمایش کارهای ${dateLong(date)}">${weekdays[i]} ${dateNumber(date)}</button></th><td>${fa(done)}</td><td>${fa(total-done)}</td><td>${fa(habits)}</td><td>${fa(minutes)}</td></tr>`).join('')}</tbody></table>
    </details></section>`;
}
function render({prepare=false}={}){
  document.documentElement.dataset.theme=db.theme;
  if(!prepare)document.title='لاپوتا | '+nav[current][0];
  sidebar();
  let html='';
  if(current==='home') html=`<div class="dashboard">
    ${taskCard(true)}<section class="card panel focus-card">${cardTitle('timer','پومودورو','timer','lilac',button('timer-settings','settings-2','تنظیمات پومودورو'))}<div id="clock-widget"></div></section>
    ${habitCard(true)}${mapPreview()}
    <div id="latest-notes"></div><div id="month-finance"></div>
  </div>`;
  if(['tasks','habits','reports'].includes(current)) html=`<div class="page-tools">${dateButton()}${current==='tasks'?mainBtn('task-add','کار جدید'):''}</div>${weekBar()}${current==='tasks'?taskCard():current==='habits'?habitCard():reports()}`;
  if(current==='calendar') html=`<div id="schedule"></div><div class="calendar-layout"><section id="calendar" class="card panel"></section>${taskCard(false,true)}</div>`;
  const modules={notes:Notes,finance:Finance,projects:Projects,social:Social,timer:Focus};
  if(current==='map'||modules[current]) html='<div id="tool"></div>';
  if(current==='timer') html=`<div class="timer-extra"><div id="ambience"></div>${mainBtn('focus-invite','تمرکز با دوستان','user-round','subtle')}</div>`+html;
  const page=$('#page'),changedRoute=page.dataset.routeName!==current;
  page.dataset.routeName=current;
  page.innerHTML=header()+`<div class="wrap content ${current}">${html}</div>`;
  bindInsights(page,current);
  if(changedRoute&&Laputa.ready()&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    $('.content',page).animate([{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],{duration:310,easing:'cubic-bezier(.21,.72,.25,1)'});
  }
  updateCloudStatus();
  if(current==='home') {
    Focus.renderWidget($('#clock-widget'));
    Notes.renderWidget($('#latest-notes'));
    Finance.renderWidget($('#month-finance'));
  }
  if(modules[current]) modules[current].renderPage($('#tool'));
  if(current==='timer') Ambience.mount($('#ambience'));
  if(current==='map') {renderMindMap($('#tool'),chosenMap);chosenMap=undefined;}
  if(current==='calendar') {
    PersianPicker.render($('#calendar'),selected,chooseDay,dayDots);
    Schedule.renderPage($('#schedule'),selected,chooseDay);
  }
  if(!prepare&&!stored) notify('');
}
function chooseDay(day){selected=day;filterBy='all';render();}
function change(updater,message){updater();save();render();if(message)notify(message);}

// All main forms share a native modal with keyboard and focus handling.
function modal(title,content,onSubmit,submitText='ذخیره',onRemove){
  const el=document.createElement('dialog');
  el.className='modal';el.setAttribute('aria-label',title);
  el.innerHTML=`<form><div class="modal-head"><h2>${title}</h2>${button('close','x','بستن')}</div>${content}
  ${onSubmit?`<footer><button class="btn" type="submit">${submitText}</button>${mainBtn('close','انصراف','x','plain')}${onRemove?button('remove','trash-2','حذف','danger'):''}</footer>`:''}</form>`;
  el.addEventListener('click',e=>{
    const action=e.target.closest('[data-do]')?.dataset.do;
    if(e.target===el||action==='close')el.close();
    if(action==='remove'&&onRemove) confirmAction('حذف این مورد','این مورد برای همیشه حذف می‌شه.',()=>{el.close();onRemove();});
  });
  el.addEventListener('close',()=>el.remove(),{once:true});
  $('form',el).onsubmit=e=>{
    e.preventDefault();if(!onSubmit)return;
    const field=$('input[name="title"]',el);
    if(field&&!field.value.trim()){field.setCustomValidity('این قسمت رو پر کن.');field.reportValidity();field.oninput=()=>field.setCustomValidity('');return;}
    const values=Object.fromEntries(new FormData(e.target).entries());
    if(values.title)values.title=values.title.trim();
    if(onSubmit(values)!==false)el.close();
  };
  document.body.append(el);el.showModal();return el;
}
function confirmAction(title,msg,fn){
  modal(title,`<p class="form-copy">${msg}</p>`,fn,'حذف').classList.add('confirm');
}
const titleField=(label,value='',max=90)=>`<label class="field">${label}<input name="title" maxlength="${max}" required autofocus value="${esc(value)}" autocomplete="off"></label>`;
function colorPicker(selectedColor){
  return `<fieldset class="field"><legend>رنگ</legend><div class="pick">${colors.map((color,i)=>`<label><input type="radio" value="${color}" name="color" aria-label="رنگ ${fa(i+1)}" ${color===selectedColor?'checked':''}><i style="--tag:${color}">${icon('check',16)}</i></label>`).join('')}</div></fieldset>`;
}
function taskForm(task,copy=false,defaults={}){
  const edit=task&&!copy;
  const rowId=edit?task.id:createId();
  const initial=copy?{...task,done:false,stage:'todo',subtasks:task.subtasks?.map(s=>({...s,id:createId(),done:false}))}:task||defaults;
  let date=task ? (copy ? addDays(task.date,1) : task.date) : defaults.date||selected;
  const category=task?.category??filterBy;
  const d=modal(edit?'ویرایش کار':copy?'کپی کار':'کار جدید',`${titleField('عنوان کار',initial.title)}
    <div class="pair"><div class="field">تاریخ<button type="button" class="inputlike" id="edit-date">${icon('calendar-days',17)}<span>${dateText(date)}</span></button></div>
    <label class="field">ساعت<input type="time" name="time" value="${esc(task?.time)}"></label></div>
    <label class="field">دسته‌بندی<select name="category"><option value="">بدون دسته‌بندی</option>${db.categories.map(c=>`<option value="${c.id}" ${category===c.id?'selected':''}>${esc(c.title)}</option>`).join('')}</select></label>
    <label class="field">توضیحات<textarea rows="3" name="details" maxlength="1500">${esc(initial.details)}</textarea></label>${Projects.fields(initial)}`,
    values=>change(()=>{
      const row={...values,...Projects.read(values,d,initial),date,sample:false};
      if(edit)Object.assign(task,row);
      else db.tasks.push({...row,id:rowId,...(defaults.mapRef?{mapRef:defaults.mapRef}:{})});
      selected=date;filterBy='all';status='all';
      requestAnimationFrame(()=>{
        const row=$('[data-task="'+rowId+'"]');
        if(!row)return;
        const list=row.parentElement;
        if(list.scrollHeight>list.clientHeight)list.scrollTop=row.offsetTop-list.offsetTop-(list.clientHeight-row.offsetHeight)/2;
        row.classList.add('just-saved');
      });
    },edit?'تغییرات ذخیره شد.':'کار اضافه شد.'),edit?'ذخیره تغییرات':'افزودن کار',edit?()=>removeTask(task):null);
  Projects.bind(d,initial);
  $('#edit-date',d).onclick=()=>PersianPicker.open(date,v=>{date=v;$('#edit-date span',d).textContent=dateText(v);},dayDots);
}
function removeTask(task){change(()=>{db.tasks=db.tasks.filter(t=>t!==task);},'کار حذف شد.');}
function linkedTask(ref){return db.tasks.find(t=>t.mapRef===ref);}
function editBranchTask(ref,title,parent){
  taskForm(linkedTask(ref),false,{mapRef:ref,title,date:today(),details:'نقشه ذهنی · '+parent});
}
function taskMenu(task){
  const d=modal('گزینه‌های کار',`<p class="form-copy">${esc(task.title)}</p><div class="menu-rows">
  ${mainBtn('edit','ویرایش کار','pencil')}
  ${mainBtn('duplicate','کپی برای روز دیگر','copy')}
  ${mainBtn('tomorrow','انتقال به فردا','calendar-days')}
  ${mainBtn('delete','حذف کار','trash-2','danger')}</div>`);
  $('.menu-rows',d).onclick=e=>{
    const action=e.target.closest('[data-do]')?.dataset.do;if(!action)return; d.close();
    if(action==='edit')taskForm(task);
    if(action==='duplicate')taskForm(task,true);
    if(action==='tomorrow')change(()=>{task.date=addDays(today(),1);task.sample=false;},'کار به فردا منتقل شد.');
    if(action==='delete')confirmAction('حذف کار',`«${esc(task.title)}» حذف بشه؟`,()=>removeTask(task));
  };
}
function habitForm(h){
  const initial=h?.icon||habitIcons[0];
  modal(h?'ویرایش عادت':'عادت جدید',titleField('عنوان عادت',h?.title,40)+`<fieldset class="field"><legend>نماد</legend><div class="pick images">${habitIcons.map((n,i)=>`<label><input type="radio" name="icon" aria-label="نماد ${fa(i+1)}" value="${n}" ${initial===n?'checked':''}><i>${icon(n,19)}</i></label>`).join('')}</div></fieldset>`+colorPicker(h?.color||colors[1]),
    values=>change(()=>{
      if(h)Object.assign(h,values,{sample:false});else db.habits.unshift({...values,id:createId(),dates:[]});
    },h?'عادت ذخیره شد.':'عادت جدید اضافه شد.'),h?'ذخیره تغییرات':'افزودن عادت',h?()=>change(()=>{db.habits=db.habits.filter(x=>x!==h);},'عادت حذف شد.'):null);
}
function categoryForm(c){
  modal(c?'ویرایش دسته‌بندی':'دسته‌بندی جدید',titleField('نام دسته‌بندی',c?.title,22)+colorPicker(c?.color||colors[db.categories.length%colors.length]),
    values=>change(()=>{
      if(c)Object.assign(c,values);else db.categories.push({...values,id:createId()});
    },'دسته‌بندی ذخیره شد.'),'ذخیره',c?()=>change(()=>{
      db.tasks.forEach(t=>{if(t.category===c.id)t.category='';});db.categories=db.categories.filter(x=>x!==c);filterBy='all';
    },'دسته‌بندی حذف شد. کارها حفظ شدند.'):null);
}
function preferences(){
  const el=modal('تنظیمات',titleField('نام نمایشی',db.name,22)+`<label class="field">ظاهر سایت<select name="theme"><option value="dark">تیره</option><option value="light" ${db.theme==='light'?'selected':''}>روشن</option></select></label>
    <button type="button" class="btn subtle lp-settings" data-lp="appearance">${icon('sliders-horizontal',18)}ظاهر و پس‌زمینه</button>
    ${Cloud.connected()?'':'<button type="button" class="btn plain lp-settings" data-lp="welcome">بازگشت به صفحهٔ ورود</button>'}
    <p class="form-copy">برای مدیریت همگام‌سازی و انتقال برنامه‌ات بین دستگاه‌ها، وارد حساب ابری شو.</p>
    ${mainBtn('cloud','حساب و همگام‌سازی','cloud','subtle')}
    ${hasSample()?mainBtn('clear-samples','پاک کردن کارها و عادت‌های نمونه','trash-2','plain danger'):''}`,
    values=>change(()=>{db.name=values.title;db.theme=values.theme;},'تنظیمات ذخیره شد.'));
  const clear=$('[data-do="clear-samples"]',el);
  if(clear)clear.onclick=()=>confirmAction('پاک کردن نمونه‌ها','کارها و عادت‌های نمونه و سوابقشون حذف می‌شن. مواردی که ساختی یا ویرایش کردی باقی می‌مونن.',()=>{
    change(()=>{db.tasks=db.tasks.filter(t=>!t.sample);db.habits=db.habits.filter(h=>!h.sample);},'نمونه‌ها پاک شدند.');clear.remove();
  });
}
function searchModal(bell=false){
  const dialog=modal(bell?'یادآوری‌های امروز':'جستجو',`${bell?'':`<label class="search-input">${icon('search')}<input type="search" autofocus placeholder="جستجو در کارها، عادت‌ها، یادداشت‌ها و نقشه‌ها" aria-label="عبارت جستجو"></label>`}<div class="results"></div>`);
  const results=$('.results',dialog);
  const entries=(bell?dayTasks(today()).filter(t=>!t.done&&t.time):[...db.tasks].sort((a,b)=>b.date.localeCompare(a.date))).map(t=>[t.title,(t.time?fa(t.time)+' · ':'')+dateLong(t.date),'list-checks',()=>{selected=t.date;filterBy='all';status='all';navigate('tasks');taskForm(t);},t.details]);
  if(!bell){
    db.habits.forEach(h=>entries.push([h.title,'عادت','flame',()=>{navigate('habits');habitForm(h);} ]));
    Notes.list().forEach(n=>entries.push([n.title,'یادداشت','notebook-pen',()=>{navigate('notes');Notes.open(n.id);},n.body]));
    db.projects.forEach(p=>entries.push([p.title,'پروژه','folder-open',()=>{Projects.select(p.id);navigate('projects');},p.description]));
    getMindMaps().forEach(m=>entries.push([m.name,'نقشه ذهنی','network',()=>{chosenMap=m.id;navigate('map');}]));
  }
  const normalize=s=>String(s||'').toLowerCase().replace(/[\s‌]/g,'').replaceAll('ي','ی').replaceAll('ك','ک');
  function list(query=''){
    const rows=entries.filter(([title,,,,body])=>normalize(title+' '+(body||'')).includes(normalize(query)));
    results.innerHTML=rows.map(([title,sub,ic],i)=>`<button type="button" data-index="${i}">${icon(ic)}<span>${esc(title)}<small>${esc(sub)}</small></span>${icon('chevron-left',16)}</button>`).join('')||empty(bell?'برای امروز کار زمان‌دارِ باقی‌مونده‌ای نداری.':'چیزی پیدا نشد.',null,null,bell?'bell':'search');
    results.onclick=e=>{const b=e.target.closest('[data-index]');if(b){dialog.close();rows[b.dataset.index][3]();}};
  }
  if(!bell)$('input',dialog).oninput=e=>list(e.target.value);
  list();
}
function toggleTheme(){
  db.theme=db.theme==='dark'?'light':'dark';save();document.documentElement.dataset.theme=db.theme;
  const settings=$('dialog[open] select[name=theme]');if(settings)settings.value=db.theme;
  if(Laputa.ready())sidebar();
}
document.addEventListener('click',event=>{
  const link=event.target.closest('[data-route]');
  if(link){event.preventDefault();const key=link.dataset.route;navigate(key,!link.closest('.card-title'));return;}
  const btn=event.target.closest('[data-do]');if(!btn)return;
  const {do:action,id,date}=btn.dataset;
  const task=db.tasks.find(t=>t.id===id),habit=db.habits.find(h=>h.id===id);
  switch(action){
    case 'drawer':document.body.classList.add('drawer');break;
    case 'close-nav':closeNav();break;
    case 'collapse':if(window.innerWidth<=850)closeNav();else document.body.classList.toggle('collapsed');break;
    case 'theme':toggleTheme();break;
    case 'settings':preferences();break;
    case 'cloud':closeNav();Cloud.open();break;
    case 'appearance':Laputa.appearance();break;
    case 'ambience':Ambience.open();break;
    case 'focus-invite':navigate('social');Social.invite({kind:'focus',title:'تمرکز با دوستان',minutes:Focus.focusLength()});break;
    case 'date-picker':PersianPicker.open(selected,chooseDay,dayDots);break;
    case 'today':chooseDay(today());break;
    case 'day':chooseDay(date);break;
    case 'prev-week':case 'next-week':chooseDay(addDays(selected,action==='prev-week'?-7:7));break;
    case 'task-add':taskForm();break;
    case 'task-edit':taskForm(task);break;
    case 'task-menu':taskMenu(task);break;
    case 'task-toggle':{
      const offset=btn.closest('.task-list').scrollTop;
      change(()=>Projects.toggle(task));
      $('.task-list').scrollTop=offset;
      break;
    }
    case 'task-status':status=id;render();break;
    case 'tasks-day':selected=date;status='all';filterBy='all';navigate('tasks');break;
    case 'habit-add':habitForm();break;
    case 'habit-edit':habitForm(habit);break;
    case 'habit-toggle':if(date<=today())change(()=>{habit.dates=habit.dates.includes(date)?habit.dates.filter(d=>d!==date):[...habit.dates,date];});break;
    case 'categories':categoriesPanel();break;
    case 'category-add':categoryForm();break;
    case 'category-edit':categoryForm(db.categories.find(c=>c.id===id));break;
    case 'filter-category':filterBy=id;status='all';navigate('tasks');break;
    case 'timer-settings':Focus.settings();break;
    case 'open-map':navigate('map');break;
    case 'note-add':navigate('notes');Notes.open();break;
    case 'note-edit':navigate('notes');Notes.open(id);break;
    case 'search':searchModal();break;
    case 'bell':searchModal(true);break;
  }
});
document.addEventListener('change',e=>{if(e.target.id==='filter-category'){filterBy=e.target.value;render();}});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')closeNav();
  if(Laputa.ready()&&(e.ctrlKey||e.metaKey)&&e.code==='KeyK'&&!$('dialog[open]')){e.preventDefault();searchModal();}
});
window.addEventListener('focuschange',()=>{if(Laputa.ready()&&current==='reports')render();});
window.addEventListener('ambiencechange',e=>$('.header-actions [data-do=ambience]')?.classList.toggle('is-playing',e.detail.playing));
window.addEventListener('storage',e=>{if(e.key===storeKey&&e.newValue){db=JSON.parse(e.newValue);db.projects??=[];document.documentElement.dataset.theme=db.theme;if(!Laputa.ready())return;if(!['map','notes','social'].includes(current))render();else sidebar();}});
setInterval(()=>{
  if(Laputa.ready()&&lastDate!==today()&&!$('dialog[open]')){
    if(selected===lastDate)selected=today();lastDate=today();if(current!=='map')render();
  }
},30000);
Laputa.start();
