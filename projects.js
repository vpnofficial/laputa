// Projects and daily tasks share one task record, including completion state.
(() => {
  'use strict';
  const stages = {todo:'برای انجام', doing:'در حال انجام', done:'انجام‌شده'};
  const priorities = {normal:'معمولی', high:'زیاد', low:'کم'};
  const projectList = () => db.projects ||= [];
  const getProject = id => projectList().find(p=>p.id===id);
  const stageOf = task => task.done || task.stage==='done' ? 'done' : task.stage==='doing' ? 'doing' : 'todo';
  const subtasks = task => Array.isArray(task.subtasks) ? task.subtasks : [];
  const fmtDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'short'});
  const shortDate = date => fmtDay.format(localDate(date));
  let activeId;
  let filteredProject, search='', scope='all';
  const scopes={all:'همهٔ کارها',open:'کارهای باز',high:'اولویت زیاد',late:'مهلت گذشته'};
  const normalize=s=>s.toLowerCase().replace(/[‌\s]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک');
  function select(id) { activeId=id; }

  function setStage(task, stage) {
    if(!Object.hasOwn(stages, stage))return;
    task.stage=stage;
    task.done=stage==='done';
    task.sample=false;
  }
  function toggle(task) { setStage(task,stageOf(task)==='done'?'todo':'done'); }

  const action=(name,ico,label,cls='icon-btn',attrs='') =>
    `<button type="button" data-pj="${name}" class="${cls}" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${icon(ico,18)}${cls.includes('icon-btn')?'':esc(label)}</button>`;
  const options=(dict,current)=>Object.entries(dict).map(([id,label])=>
    `<option value="${id}" ${id===current?'selected':''}>${label}</option>`).join('');
  const projectOptions=(id,optional=false)=>(optional?'<option value="">بدون پروژه</option>':'')+projectList().map(p=>
    `<option value="${esc(p.id)}" ${id===p.id?'selected':''}>${esc(p.title)}</option>`).join('');

  function deadlineField(value='') {
    return `<div class="field pj-date">مهلت انجام
      <div><button type="button" class="inputlike" data-pj="date" data-value="${esc(value)}">${icon('calendar-days',17)}<span>${value?dateText(value):'بدون مهلت'}</span></button>
      ${action('clear-date','x','پاک کردن مهلت','icon-btn',value?'':'hidden')}</div></div>`;
  }
  function bindDate(dialog) {
    const picker=$('[data-pj=date]',dialog);
    const clear=$('[data-pj=clear-date]',dialog);
    const update=day=>{
      picker.dataset.value=day;
      $('span',picker).textContent=day?dateText(day):'بدون مهلت';
      clear.hidden=!day;
    };
    picker.onclick=()=>PersianPicker.open(picker.dataset.value||today(),update,dayDots);
    clear.onclick=()=>update('');
  }
  const readDate=dialog=>$('[data-pj=date]',dialog).dataset.value;

  function projectForm(project,onCreated) {
    const dialog=modal(project?'ویرایش پروژه':'پروژه جدید',
      titleField('نام پروژه',project?.title,90)+
      `<label class="field">توضیحات<textarea maxlength="700" rows="2" name="description" placeholder="قراره به چه نتیجه‌ای برسی؟">${esc(project?.description)}</textarea></label>`+
      deadlineField(project?.deadline)+colorPicker(project?.color||colors[projectList().length%colors.length]),
      values=>{
        const item=project||{id:createId()};
        const row={...values,description:values.description.trim(),deadline:readDate(dialog)};
        change(()=>{
          if(!project)projectList().unshift(item);
          Object.assign(item,row);
          select(item.id);
        },project?'تغییرات پروژه ذخیره شد.':'پروژه ساخته شد.');
        onCreated?.(item);
      },project?'ذخیره تغییرات':'ساخت پروژه');
    bindDate(dialog);
    if(project){
      const foot=$('footer',dialog);
      foot.insertAdjacentHTML('beforeend',action('delete','trash-2','حذف پروژه','icon-btn danger'));
      $('[data-pj=delete]',foot).onclick=()=>confirmAction('حذف پروژه',`پروژهٔ «${esc(project.title)}» حذف بشه؟ کارها و زیرکارها در «کارهای من» باقی می‌مونن.`,
        ()=>{
          dialog.close();
          change(()=>{
            db.tasks.forEach(t=>{if(t.projectId===project.id)t.projectId='';});
            db.projects=projectList().filter(p=>p.id!==project.id);
          },'پروژه حذف شد و کارها باقی موندن.');
        });
    }
  }

  function subtaskRow(s={}) {
    return `<div class="pj-sub-row" data-sub="${esc(s.id||createId())}">
      <input type="checkbox" aria-label="انجام زیرکار" ${s.done?'checked':''}>
      <input type="text" aria-label="عنوان زیرکار" maxlength="120" autocomplete="off" value="${esc(s.title)}" placeholder="عنوان زیرکار">
      ${action('remove-sub','x','حذف زیرکار','icon-btn danger')}
    </div>`;
  }
  function fields(task) {
    task ||= {};
    const expanded=task.projectId||task.stage==='doing'||task.due||subtasks(task).length||['high','low'].includes(task.priority);
    return `<details class="pj-fields" ${expanded?'open':''}>
      <summary>${icon('sliders-horizontal',17)}پروژه، اولویت، مهلت و زیرکارها${icon('chevron-down',16)}</summary>
      <div class="field pj-project-field">پروژه<div>
        <select aria-label="پروژه" name="projectId">${projectOptions(task.projectId,true)}</select>
        ${action('new','folder-plus','پروژه جدید','icon-btn soft-btn')}
      </div></div>
      <div class="pair"><label class="field">مرحله<select name="stage">${options(stages,stageOf(task))}</select></label>
        <label class="field">اولویت<select name="priority">${options(priorities,task.priority||'normal')}</select></label></div>
      ${deadlineField(task.due)}
      <div class="pj-sub-head"><span>زیرکارها</span>${action('add-sub','plus','افزودن زیرکار','pj-link')}</div>
      <div class="pj-sub-list">${subtasks(task).map(subtaskRow).join('')}</div>
    </details>`;
  }
  function bind(dialog) {
    const group=$('.pj-fields',dialog);
    bindDate(group);
    const list=$('.pj-sub-list',group);
    const add=()=>{
      list.insertAdjacentHTML('beforeend',subtaskRow());
      $('input[type=text]',list.lastElementChild).focus();
    };
    $('[data-pj=add-sub]',group).onclick=add;
    $('[data-pj=new]',group).onclick=()=>projectForm(null,p=>{
      $('[name=projectId]',group).innerHTML=projectOptions(p.id,true);
    });
    list.onclick=e=>e.target.closest('[data-pj=remove-sub]')?.closest('.pj-sub-row').remove();
    list.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing&&e.target.type==='text'){
        e.preventDefault();
        if(e.target.value.trim())add();
      }
    };
  }
  function read(values,dialog) {
    const items=$$('.pj-sub-row',dialog).map(row=>({
      id:row.dataset.sub,title:$('input[type=text]',row).value.trim(),done:$('input[type=checkbox]',row).checked
    })).filter(s=>s.title);
    const projectId=getProject(values.projectId)?.id||'';
    const stage=Object.hasOwn(stages,values.stage)?values.stage:'todo';
    const priority=Object.hasOwn(priorities,values.priority)?values.priority:'normal';
    return {projectId,stage,priority,done:stage==='done',due:readDate(dialog),subtasks:items};
  }
  function summary(task) {
    const items=subtasks(task);
    return esc([getProject(task.projectId)?.title,task.stage==='doing'?'در حال انجام':'',
      task.priority==='high'?'اولویت زیاد':'',task.due?(task.due<today()&&!task.done?'معوق از ':'تا ')+shortDate(task.due):'',
      items.length?fa(items.filter(s=>s.done).length)+' از '+fa(items.length)+' زیرکار':''
    ].filter(Boolean).join(' · '));
  }

  function emptyState() {
    return `<section class="card pj-start">
      <div class="pj-art" aria-hidden="true">
        <div>${icon('circle-dashed')}<b></b><b></b></div>
        <div>${icon('clock')}<b></b></div>
        <div>${icon('circle-check-big')}<b></b><b></b></div>
      </div>
      <h2>اولین پروژه‌ات رو بساز</h2>
      <p>کارهای مرتبط رو کنار هم بچین و پیشرفت هر مرحله رو ببین.</p>
      ${action('new','plus','پروژه جدید','btn')}
    </section>`;
  }
  function projectHeader(p,items) {
    const done=items.filter(t=>stageOf(t)==='done').length;
    const percent=items.length?Math.round(100*done/items.length):0;
    const overdue=p.deadline && p.deadline<today() && (!items.length || done<items.length);
    return `<div class="pj-bar">
      <div class="pj-select">${icon('folder-open',20)}<select aria-label="انتخاب پروژه" data-pj="project">${projectOptions(p.id)}</select></div>
      ${action('new','plus','پروژه جدید','btn')}
    </div>
    <section class="card panel pj-overview" style="--project:${safeColor(p.color)}">
      <div class="pj-ring" style="--part:${percent}%" role="progressbar" aria-label="پیشرفت پروژه" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><b>${fa(percent)}٪</b></div>
      <div class="pj-info">
        <h2>${esc(p.title)}</h2>
        ${p.description?`<p>${esc(p.description)}</p>`:''}
        <div class="pj-stats"><span>${icon('list-checks',17)}${fa(done)} از ${fa(items.length)} کار انجام شده</span>
          ${p.deadline?`<span class="${overdue?'pj-late':''}">${icon('calendar-days',16)}${overdue?'مهلت گذشته • ':'تا '}${dateText(p.deadline)}</span>`:''}
        </div>
      </div>
      <div class="pj-actions">${action('invite','user-round','دعوت دوستان','btn subtle')}${action('edit','pencil','ویرایش پروژه','icon-btn soft-btn')}</div>
    </section>`;
  }
  function taskCard(t) {
    const stage=stageOf(t);
    const items=subtasks(t);
    const done=items.filter(s=>s.done).length;
    const priority=t.priority==='high'||t.priority==='low'?t.priority:'';
    const late=stage!=='done'&&t.due&&t.due<today();
    return `<article class="pj-task" draggable="true" data-task="${esc(t.id)}">
      <div class="pj-title">
        <button type="button" data-pj="toggle" class="tick" role="checkbox" aria-checked="${stage==='done'}" aria-label="تکمیل ${esc(t.title)}">${stage==='done'?icon('check',15):''}</button>
        <button type="button" data-pj="task">${esc(t.title)}</button>
      </div>
      ${t.details?`<p>${esc(t.details)}</p>`:''}
      <div class="pj-meta">
        ${priority?`<span class="pj-${priority}">${icon('flag',13)}اولویت ${priorities[priority]}</span>`:''}
        <span class="${late?'pj-late':''}" title="${dateLong(t.due||t.date)}">${icon(t.due?'alarm-clock':'calendar-days',14)}${late?'معوق از ':t.due?'تا ':''}${shortDate(t.due||t.date)}${!t.due&&t.time?' • '+fa(esc(t.time)):''}</span>
      </div>
      ${items.length?`<details class="pj-checklist"><summary>${icon('list-checks',16)}${fa(done)} از ${fa(items.length)} زیرکار <i style="--part:${100*done/items.length}%"></i>${icon('chevron-down',16)}</summary>
        ${items.map((s,i)=>`<label><input type="checkbox" data-pj="subtask" data-index="${i}" ${s.done?'checked':''}><span>${esc(s.title)}</span></label>`).join('')}
      </details>`:''}
      <div class="pj-controls"><select data-pj="stage" aria-label="مرحلهٔ ${esc(t.title)}">${options(stages,stage)}</select>
        ${action('task','pencil','ویرایش کار')}
      </div>
    </article>`;
  }
  function column(id,items) {
    const order={high:0,normal:1,low:2};
    const list=items.filter(t=>stageOf(t)===id).sort((a,b)=>
      (order[a.priority]??1)-(order[b.priority]??1)||(a.due||a.date).localeCompare(b.due||b.date));
    return `<section class="pj-stage" data-stage="${id}">
      <div class="pj-stage-head"><i></i><h3>${stages[id]}</h3><small>${fa(list.length)}</small>${action('add','plus','کار جدید در «'+stages[id]+'»')}</div>
      ${list.map(taskCard).join('')}
      ${action('add','plus','افزودن کار','pj-add')}
    </section>`;
  }
  function invite(p,items) {
    if(items.length>120){notify('یک پروژهٔ مشترک حداکثر ۱۲۰ کار می‌تونه داشته باشه.');return;}
    modal('دعوت به پروژه',`<p class="form-copy">با فرستادن دعوت، یک نسخهٔ گروهی از «${esc(p.title)}» همراه عنوان، مهلت و مرحلهٔ کارها ساخته می‌شه. توضیحات و زیرکارها خصوصی می‌مونن. تغییرات نسخهٔ گروهی در بخش دوستان ثبت می‌شن و پروژهٔ شخصی رو تغییر نمی‌دن.</p>`,
      ()=>{
        navigate('social');
        Social.invite({kind:'project',title:p.title,deadline:p.deadline||'',tasks:items.map(t=>({title:t.title,due:t.due||'',status:stageOf(t)}))});
      },'انتخاب دوستان');
  }
  function renderPage(host) {
    const p=getProject(activeId)||projectList()[0];
    activeId=p?.id;
    const items=p?db.tasks.filter(t=>t.projectId===p.id):[];
    host.classList.add('pj-app');
    if(filteredProject!==p){filteredProject=p;search='';scope='all';}
    host.innerHTML=p?projectHeader(p,items)+`
      <div class="pj-filters" ${items.length?'':'hidden'}>
        <label>${icon('search',17)}<input type="search" value="${esc(search)}" aria-label="جستجو در کارها و زیرکارها" placeholder="جستجو در کارها و زیرکارها"></label>
        <select data-pj="scope" aria-label="فیلتر کارهای پروژه">${options(scopes,scope)}</select>
        <output aria-live="polite"></output>${action('clear','x','پاک کردن فیلترها','icon-btn soft-btn')}
      </div><div class="pj-board"></div>`:emptyState();
    function drawBoard(){
      const q=normalize(search), now=today();
      const rows=items.filter(task=>{
        if(scope==='open' && stageOf(task)==='done')return false;
        if(scope==='high' && task.priority!=='high')return false;
        if(scope==='late' && (stageOf(task)==='done'||!task.due||task.due>=now))return false;
        return !q || normalize([task.title,task.details,...subtasks(task).map(s=>s.title)].join(' ')).includes(q);
      });
      $('.pj-filters output',host).textContent=q || scope!=='all' ? fa(rows.length)+' از '+fa(items.length)+' کار' : '';
      $('[data-pj=clear]',host).hidden=!search && scope==='all';
      $('.pj-board',host).innerHTML=Object.keys(stages).map(id=>column(id,rows)).join('');
    }
    if(p){
      $('.pj-filters input',host).oninput=e=>{search=e.target.value;drawBoard();};
      drawBoard();
    }
    const findTask=el=>items.find(t=>t.id===el.closest('[data-task]')?.dataset.task);
    host.onclick=e=>{
      const btn=e.target.closest('button[data-pj]');
      if(!btn)return;
      const task=findTask(btn);
      switch(btn.dataset.pj){
        case 'new':projectForm();break;
        case 'edit':projectForm(p);break;
        case 'invite':invite(p,items);break;
        case 'clear':{
          const input=$('.pj-filters input',host);
          search=input.value='';scope=$('[data-pj=scope]',host).value='all';
          drawBoard();input.focus();break;
        }
        case 'add':taskForm(null,false,{projectId:p.id,stage:btn.closest('[data-stage]').dataset.stage,date:today()});break;
        case 'task':taskForm(task);break;
        case 'toggle':change(()=>toggle(task));break;
      }
    };
    host.onchange=e=>{
      const el=e.target, t=findTask(el);
      if(el.dataset.pj==='project'){select(el.value);renderPage(host);}
      if(el.dataset.pj==='scope'){scope=el.value;drawBoard();}
      if(el.dataset.pj==='stage'&&t)change(()=>setStage(t,el.value));
      if(el.dataset.pj==='subtask'&&t){
        t.subtasks[Number(el.dataset.index)].done=el.checked;
        t.sample=false;
        save();
        if(!stored)notify('');
        const checklist=el.closest('.pj-checklist');
        const count=t.subtasks.filter(s=>s.done).length;
        $('summary',checklist).innerHTML=`${icon('list-checks',16)}${fa(count)} از ${fa(t.subtasks.length)} زیرکار <i style="--part:${100*count/t.subtasks.length}%"></i>${icon('chevron-down',16)}`;
      }
    };
    let dragging;
    const clearTarget=()=>$$('.pj-over',host).forEach(el=>el.classList.remove('pj-over'));
    host.ondragstart=e=>{
      dragging=findTask(e.target);
      if(!dragging)return;
      e.dataTransfer.setData('text/plain',dragging.title);
      e.dataTransfer.effectAllowed='move';
    };
    host.ondragover=e=>{
      const col=e.target.closest('[data-stage]');
      if(!dragging||!col)return;
      e.preventDefault();
      if(!col.classList.contains('pj-over')){clearTarget();col.classList.add('pj-over');}
    };
    host.ondragend=()=>{clearTarget();dragging=null;};
    host.ondrop=e=>{
      const stage=e.target.closest('[data-stage]')?.dataset.stage;
      if(!dragging||!stage)return;
      e.preventDefault();
      clearTarget();
      if(stageOf(dragging)!==stage)change(()=>setStage(dragging,stage));
      dragging=null;
    };
  }
  window.Projects={renderPage,fields,bind,read,toggle,summary,select};
})();
