(() => {
  'use strict';
  const key = 'planner24.finance.v1';
  const icons = {income:'arrow-down-left',expense:'arrow-up-left',deposit:'target',withdraw:'undo-2',loan:'calendar-clock'};
  const labels = {income:'درآمد',expense:'هزینه',deposit:'واریز به پس‌انداز',withdraw:'برداشت از پس‌انداز',loan:'پرداخت قسط'};
  const defaults = {
    expense: ['خرید','خوراک','مسکن','رفت‌وآمد','سلامتی','آموزش','تفریح','قبوض','سایر'],
    income: ['حقوق','پروژه','فروش','هدیه','موجودی اولیه','سایر']
  };
  const palette = ['#ada2ff','#6dd5b5','#80b4ff','#ffab86','#f594b2','#f2cc7e','#88c9e7','#c7a5e7'];
  const fmtDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {day:'numeric'});
  const fmtMonth = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {month:'long', year:'numeric'});
  const fmtFull = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {day:'numeric',month:'long',year:'numeric'});
  const fmtShort = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {day:'numeric',month:'long'});
  const fmtAmount = new Intl.NumberFormat('fa-IR');
  const fa = n => fmtAmount.format(n);
  const iso = d => [d.getFullYear(), d.getMonth()+1, d.getDate()].map(v => String(v).padStart(2,'0')).join('-');
  const today = () => iso(new Date());
  const date = str => new Date(str+'T12:00:00');
  const step = (str,n) => { const d = date(str); d.setDate(d.getDate()+n); return iso(d); };
  const dayNum = str => Number(fmtDay.format(date(str)));
  const first = str => step(str, 1-dayNum(str));
  const next = start => first(step(start,32));
  function monthly(start, count) {
    const day = dayNum(start);
    let m = first(start);
    for(let k=0;k<count;k++) m = next(m);
    const last = dayNum(step(next(m),-1));
    return step(m, Math.min(day,last)-1);
  }
  const esc = text => String(text??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const amount = n => `<bdi class="fn-value" dir="ltr">${fa(n)}</bdi> <small>تومان</small>`;
  const icon = (name,n=18) => window.icon(name,n);
  const id = () => Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const sum = rows => rows.reduce((total,x)=>total+x.amount,0);
  const number = str => {
    const n = String(str||'').replace(/[۰-۹٠-٩]/g, x=>String(x.charCodeAt(0)&15)).replace(/[,،٬\s]/g,'');
    return /^\d+$/.test(n) && Number.isSafeInteger(+n) ? +n : 0;
  };
  const parse = () => {
    try {
      const d=JSON.parse(localStorage.getItem(key));
      if(d && ['rows','goals','loans'].every(k=>Array.isArray(d[k])))return d;
    } catch {}
    return {rows:[],goals:[],loans:[]};
  };
  const sumBy = (rows,type) => sum(rows.filter(x=>x.kind===type));
  const impact = row => ['income','withdraw'].includes(row.kind) ? row.amount : -row.amount;
  const orders = {newest:'جدیدترین',oldest:'قدیمی‌ترین',largest:'بیشترین مبلغ',smallest:'کمترین مبلغ'};
  let order='newest';
  function saved(goalId, rows=db.rows) {
    const selected = goalId ? rows.filter(x=>x.ref===goalId) : rows;
    return sumBy(selected,'deposit')-sumBy(selected,'withdraw');
  }
  const payments = loan => db.rows.filter(x=>x.kind==='loan' && x.ref===loan.id);
  const dueDate = loan => payments(loan).length < loan.count ? monthly(loan.date,payments(loan).length) : null;
  function period(start) {
    const end = next(start);
    return db.rows.filter(r=>r.date>=start && r.date<end);
  }
  function totals(start) {
    const rows=period(start), expenses=items=>sumBy(items,'expense')+sumBy(items,'loan');
    const reserved=saved(), balance=sumBy(db.rows,'income')-expenses(db.rows);
    const pending = db.loans.reduce((total,x)=>total+x.amount*(x.count-payments(x).length),0);
    const due=db.loans.filter(l=>{const d=dueDate(l);return d && d<=today();}).length;
    return {balance,available:balance-reserved,income:sumBy(rows,'income'),expense:expenses(rows),saved:reserved,remaining:pending,due};
  }
  let db=parse(),month=first(today()),filter='all',category='',query='',tab='rows',pageLimit=30;
  const hosts=new Map();
  function redraw(){
    for(const [root,full] of hosts){
      if(!root.isConnected){hosts.delete(root);continue;}
      if(full)drawPage(root);else drawWidget(root);
    }
  }
  function store(update){
    const copy=JSON.parse(JSON.stringify(db));
    update(copy);
    try { localStorage.setItem(key,JSON.stringify(copy)); window.Cloud?.changed('finance'); }
    catch {return 'ذخیره نشد. مجوز یا فضای ذخیره‌سازی مرورگر رو بررسی کن.';}
    db=copy; redraw();
    window.dispatchEvent(new CustomEvent('financechange'));
    return '';
  }
  function resetFilters(){ filter='all';category='';query='';pageLimit=30; }
  const btn=(action,label,symbol='',cls='',ref='')=>`<button type="button" class="fn-btn ${cls}" data-fn="${action}" data-ref="${esc(ref)}" aria-label="${esc(label)}" title="${esc(label)}">${symbol?icon(symbol):''}${cls.includes('fn-icon')?'':esc(label)}</button>`;
  const group = (kind,title,value,sub='')=>`<div class="fn-box fn-metric fn-${kind}"><div><i>${icon(icons[kind]||'chart-pie',20)}</i>${title}</div><strong>${amount(value)}</strong>${sub?`<span>${sub}</span>`:''}</div>`;
  const empty=(title,action,label,ic)=>`<div class="fn-empty">${icon(ic,28)}<p>${title}</p>${btn(action,label,'plus','fn-subtle')}</div>`;
  const bar=(n,total)=>`<div class="fn-bar" role="progressbar" aria-label="پیشرفت" aria-valuenow="${Math.round(n/total*100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(n/total*100,100)}%"></i></div>`;
  function drawWidget(root){
    const s=totals(first(today()));
    root.innerHTML=`<div class="fn-box fn-widget"><div class="fn-head"><a href="#finance">${icon('chart-pie',20)} مدیریت مالی</a>${btn('expense','ثبت تراکنش','plus','fn-icon')}</div>
      <div class="fn-wallet"><span>موجودی قابل خرج</span><strong>${amount(s.available)}</strong></div>
      <div class="fn-pair">${group('income','درآمد ماه',s.income)}${group('expense','هزینه ماه',s.expense)}</div></div>`;
  }
  function drawPage(root){
    const s=totals(month), rows=period(month);
    const options=[['rows','تراکنش‌ها','list'],['goals','پس‌انداز','target'],['loans','اقساط','calendar-clock']];
    const sub = tab==='goals'?btn('goal','هدف جدید','plus','fn-subtle'):tab==='loans'?btn('loan','وام جدید','plus','fn-subtle'):'';
    const categories=[...new Set(rows.map(x=>x.category))];
    if(category && !categories.includes(category))category='';
    root.innerHTML=`<div class="fn-toolbar"><div class="fn-month">${btn('prev','ماه قبل','chevron-right','fn-icon')}<button type="button" data-fn="month" title="انتخاب ماه">${fmtMonth.format(date(month))}${icon('chevron-down',15)}</button>${btn('next','ماه بعد','chevron-left','fn-icon')}
        ${month!==first(today())?btn('today','این ماه','','fn-plain'):''}</div>${btn('expense','ثبت تراکنش','plus','fn-primary')}</div>
      <div class="fn-kpis">
      ${group('balance','موجودی قابل خرج',s.available,'کل موجودی '+amount(s.balance))}
      ${group('income','درآمد ماه',s.income)}${group('expense','هزینه ماه',s.expense)}${group('deposit','پس‌انداز فعلی',s.saved)}</div>
      <div class="fn-board"><section class="fn-box fn-ledger"><div class="fn-head"><div class="fn-tabs">${options.map(([k,label,sym])=>`<button type="button" data-fn="tab" data-ref="${k}" aria-pressed="${tab===k}">${icon(sym,16)}${label}</button>`).join('')}</div>${sub}</div>
      ${tab==='rows'?`<div class="fn-filters"><label>${icon('search',16)}<input type="search" aria-label="جستجوی تراکنش‌ها" placeholder="عنوان، دسته یا مبلغ" value="${esc(query)}"></label>
        <select data-filter="kind" aria-label="نوع تراکنش">${Object.entries({all:'همه تراکنش‌ها',income:'درآمد',expense:'هزینه',saving:'پس‌انداز',loan:'پرداخت قسط'}).map(([k,t])=>`<option value="${k}" ${filter===k?'selected':''}>${t}</option>`).join('')}</select>
        <select data-filter="category" aria-label="دسته‌بندی"><option value="">همه دسته‌ها</option>${categories.map(c=>`<option ${category===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
        <div class="fn-review"><span role="status"></span><select data-filter="order" aria-label="ترتیب تراکنش‌ها">${Object.entries(orders).map(([k,t])=>`<option value="${k}" ${order===k?'selected':''}>${t}</option>`).join('')}</select></div>
        <div class="fn-rows"></div>`:plans(tab)}
      </section><aside class="fn-details">${chart(rows,s.expense)}${upcoming(s)}</aside></div>`;
    if(tab==='rows'){
      const search=root.querySelector('input[type=search]');
      search.oninput=()=>{query=search.value;pageLimit=30;list(root);};
      root.querySelectorAll('[data-filter]').forEach(control=>control.onchange=()=>{
        if(control.dataset.filter==='kind')filter=control.value;
        else if(control.dataset.filter==='order')order=control.value;
        else category=control.value;
        pageLimit=30;list(root);
      });
      list(root);
    }
  }
  function list(root){
    const normalized = str=>str.toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)&15)).replace(/[,،٬\s‌]/g,'');
    const q=normalized(query);
    const rows=period(month).filter(r=>{
      const matches=filter==='all'||r.kind===filter||(filter==='saving'&&['deposit','withdraw'].includes(r.kind))||(filter==='expense'&&r.kind==='loan');
      return matches && (!category||r.category===category) && (!q || normalized(r.title+r.category).includes(q) || String(r.amount).includes(q));
    }).sort((a,b)=>{
      if(order==='oldest')return a.date.localeCompare(b.date);
      if(order==='largest')return b.amount-a.amount;
      if(order==='smallest')return a.amount-b.amount;
      return b.date.localeCompare(a.date);
    });
    const review=root.querySelector('.fn-review');
    review.hidden=!rows.length;
    const net=rows.reduce((value,row)=>value+impact(row),0);
    review.querySelector('span').innerHTML=`${fa(rows.length)} تراکنش <strong title="اثر تراکنش‌های این فهرست بر موجودی قابل خرج">خالص ${amount(net)}</strong>${query||category||filter!=='all'?btn('clear','پاک کردن فیلترها','x','fn-icon'):''}`;
    const body=root.querySelector('.fn-rows');
    if(!rows.length){
      body.innerHTML=query||category||filter!=='all'?`<div class="fn-empty">${icon('search',26)}<p>تراکنشی پیدا نشد.</p>${btn('clear','پاک کردن فیلترها','','fn-subtle')}</div>`:empty('در این ماه تراکنشی ثبت نکردی.','income','ثبت درآمد یا هزینه','clipboard-list');
      return;
    }
    body.innerHTML=rows.slice(0,pageLimit).map(r=>`<button type="button" class="fn-row fn-${r.kind}" data-fn="edit-row" data-ref="${esc(r.id)}"><i>${icon(icons[r.kind])}</i>
        <span>${esc(r.title)}<small>${fmtShort.format(date(r.date))} · ${esc(r.category)}</small></span>
        <strong>${['deposit','withdraw'].includes(r.kind)?`<small>${r.kind==='deposit'?'واریز':'برداشت'}</small> `:''}${amount(impact(r))}</strong>${icon('chevron-left',15)}</button>`).join('')+(rows.length>pageLimit?btn('more','نمایش بیشتر','chevron-down','fn-plain'):'');
  }
  function chart(rows,total){
    const groups=new Map();
    for(const x of rows.filter(x=>x.kind==='expense'||x.kind==='loan'))groups.set(x.category,(groups.get(x.category)||0)+x.amount);
    const breakdown=[...groups].sort((a,b)=>b[1]-a[1]);
    let start=0;
    const slices=breakdown.map(([,value],index)=>{
      const end=start+value*100/total;
      const slice=`${palette[index%palette.length]} ${start}% ${end}%`;start=end;return slice;
    });
    const ring=total?'conic-gradient('+slices.join(',')+')':'var(--soft)';
    return `<section class="fn-box fn-breakdown"><h3>هزینه‌های ماه</h3><div class="fn-donut" style="background:${ring}"><div>${total?`<b>${fa(groups.size)}</b> دسته‌ هزینه`:icon('chart-pie',30)}</div></div>
      ${breakdown.map(([cat,value],i)=>`<button type="button" data-fn="breakdown" data-ref="${esc(cat)}"><i style="background:${palette[i%palette.length]}"></i><span>${esc(cat)}</span><bdi>${fa(value)}</bdi><small>${fa(Math.round(value*100/total))}٪</small></button>`).join('')||'<p>بعد از ثبت هزینه، سهم هر دسته رو اینجا می‌بینی.</p>'}</section>`;
  }
  function upcoming(s){
    const loans=db.loans.map(l=>({...l,due:dueDate(l)})).filter(x=>x.due).sort((a,b)=>a.due.localeCompare(b.due));
    return `<section class="fn-box fn-upcoming"><div class="fn-head"><h3>سررسید اقساط</h3>${btn('loan','وام جدید','plus','fn-icon')}</div>
    ${loans.slice(0,3).map(l=>`<button type="button" data-fn="pay" data-ref="${esc(l.id)}"><span>${esc(l.title)}<small class="${l.due<today()?'fn-overdue':''}">${fmtFull.format(date(l.due))}${l.due<today()?' · معوق':''}</small></span><bdi>${fa(l.amount)}</bdi></button>`).join('')||'<p>قسط پرداخت‌نشده‌ای نداری.</p>'}
    ${loans.length?`<div>مانده بدهی <strong>${amount(s.remaining)}</strong></div>`:''}</section>`;
  }
  function plans(which){
    const isGoal=which==='goals';
    const records=db[which];
    if(!records.length)return isGoal?empty('برای هدفت مبلغ و تاریخ مشخص کن.','goal','ساخت هدف پس‌انداز','target'):empty('مبلغ هر قسط و اولین سررسید رو مشخص کن.','loan','ثبت وام و اقساط','calendar-clock');
    return `<div class="fn-plans">${records.map(item=>{
      const value=isGoal?saved(item.id):payments(item).length, max=isGoal?item.amount:item.count;
      const progress=isGoal?`${amount(value)} از ${amount(max)}`:`${fa(value)} از ${fa(max)} قسط · هر قسط ${amount(item.amount)}`;
      const deadline=isGoal?item.date:dueDate(item);
      return `<article><div class="fn-head"><h3>${esc(item.title)}</h3>${btn(isGoal?'edit-goal':'edit-loan','ویرایش','pencil','fn-icon',item.id)}</div>
        <div class="fn-flex"><span>${progress}</span><b>${fa(Math.round(100*value/max))}٪</b></div>${bar(value,max)}
        <div class="fn-flex"><span class="${deadline&&value<max&&deadline<today()?'fn-overdue':''}">${value===max?(isGoal?'به هدف رسیدی':'تسویه شد'):deadline?`${isGoal?'تاریخ هدف':'سررسید بعدی'} · ${fmtFull.format(date(deadline))}`:''}</span>
          <div class="fn-actions">${isGoal&&value>0?btn('withdraw','برداشت','','fn-plain',item.id):''}${value<max?btn(isGoal?'deposit':'pay',isGoal?'واریز':'پرداخت قسط','plus','fn-subtle',item.id):''}</div></div></article>`;
    }).join('')}</div>`;
  }

  // Dialogs keep changes in the form until validation and persistence succeed.
  function dialog(title,body,submit,save,remove){
    const el=document.createElement('dialog');
    el.className='fn-dialog';el.dir='rtl';el.setAttribute('aria-label',title);
    el.innerHTML=`<form><div class="fn-head"><h3>${esc(title)}</h3>${btn('close','بستن','x','fn-icon')}</div>${body}<p class="fn-error" role="alert"></p>
    <footer><button type="submit" class="fn-btn fn-primary">${esc(submit)}</button>${btn('close','انصراف','','fn-plain')}${remove?btn('delete','حذف','trash-2','fn-icon fn-red'):''}</footer></form>`;
    const form=el.querySelector('form'), err=el.querySelector('.fn-error');
    form.onsubmit=e=>{
      e.preventDefault();
      const values=Object.fromEntries(new FormData(form));
      const problem=save(values);
      if(problem)err.textContent=problem;else el.close();
    };
    el.addEventListener('click',e=>{
      const action=e.target.closest('[data-fn]')?.dataset.fn;
      if(e.target===el||action==='close')el.close();
      if(action==='delete'&&remove){
        dialog('تأیید حذف',`<p class="fn-hint">${remove.message}</p>`,'حذف',()=>{
          const problem=remove.run();if(!problem)el.close();return problem;
        });
      }
      if(action==='date'){
        const field=form.elements.date;
        window.PersianPicker.open(field.value,chosen=>{
          field.value=chosen;el.querySelector('[data-fn=date] span').textContent=fmtFull.format(date(chosen));
        });
      }
    });
    for(const field of form.querySelectorAll('[name=amount]')){
      field.oninput=()=>{
        const val=number(field.value);
        if(val){
          const before=field.value.slice(0,field.selectionStart).replace(/[,،٬\s]/g,'').length;
          field.value=fa(val);
          let count=0,pos=0;
          while(pos<field.value.length&&count<before){if(field.value[pos]!=='٬')count++;pos++;}
          field.setSelectionRange(pos,pos);
        }
      };
    }
    el.addEventListener('close',()=>el.remove(),{once:true});
    document.body.append(el);el.showModal();return form;
  }
  const titleInput=(label,value='')=>`<label class="fn-field">${label}<input name="title" required autocomplete="off" maxlength="80" value="${esc(value)}" autofocus></label>`;
  const amountInput=(label,value=0)=>`<label class="fn-field">${label} (تومان)<input name="amount" type="text" inputmode="numeric" maxlength="19" autocomplete="off" placeholder="۰" dir="ltr" value="${value?fa(value):''}" required></label>`;
  const dateInput=(label,value)=>window.PersianPicker?`<div class="fn-field">${label}<input type="hidden" name="date" value="${esc(value)}"><button type="button" class="fn-date" data-fn="date">${icon('calendar-days')}<span>${fmtFull.format(date(value))}</span></button></div>`:`<label class="fn-field">${label}<input type="date" name="date" required value="${esc(value)}"></label>`;
  const validAmount=n=>n>0&&n<=99999999999999;
  function transaction(initial='expense',existing){
    const start=month===first(today())||month>today()?today():month;
    const categories=kind=>[...new Set([...defaults[kind],...db.rows.filter(r=>r.kind===kind).map(r=>r.category)])];
    const opts=kind=>categories(kind).map(c=>`<option ${c===existing?.category?'selected':''}>${esc(c)}</option>`).join('')+'<option value="__custom__">+ دستهٔ جدید</option>';
    const body=`<div class="fn-selector">${['expense','income'].map(k=>`<label class="fn-${k}"><input type="radio" name="kind" value="${k}" ${initial===k?'checked':''}><span>${icon(icons[k])} ${labels[k]}</span></label>`).join('')}</div>
      ${titleInput('عنوان تراکنش',existing?.title)}${amountInput('مبلغ',existing?.amount)}
      <div class="fn-pair"><label class="fn-field">دسته‌بندی<select name="category">${opts(initial)}</select></label>${dateInput('تاریخ',existing?.date||start)}</div>
      <label class="fn-field" hidden>نام دستهٔ جدید<input name="custom" maxlength="30" autocomplete="off"></label>
      <label class="fn-field">توضیح اختیاری<input name="memo" value="${esc(existing?.memo)}" maxlength="300"></label>`;
    const form=dialog(existing?'ویرایش تراکنش':'ثبت تراکنش',body,existing?'ذخیره تغییرات':'ثبت تراکنش',v=>{
      const n=number(v.amount),cat=v.category==='__custom__'?v.custom.trim():v.category;
      if(!v.title.trim()||!cat||cat==='__custom__')return 'عنوان و دسته‌بندی تراکنش رو وارد کن.';
      if(!validAmount(n))return 'مبلغ رو با عدد صحیح و مثبت، حداکثر ۱۴ رقم، وارد کن.';
      if(v.date>today())return 'تاریخ تراکنش باید امروز یا قبل از امروز باشه.';
      const item={id:existing?.id||id(),title:v.title.trim(),category:cat,kind:v.kind,amount:n,date:v.date,memo:v.memo.trim()};
      month=first(v.date);resetFilters();tab='rows';
      return store(copy=>{if(existing)copy.rows=copy.rows.map(x=>x.id===existing.id?item:x);else copy.rows.unshift(item);});
    },existing?dropRow(existing):null);
    const custom=form.elements.custom.parentElement;
    form.elements.category.onchange=()=>{custom.hidden=form.elements.category.value!=='__custom__';if(!custom.hidden)form.elements.custom.focus();};
    for(const radio of form.querySelectorAll('[name=kind]'))radio.onchange=()=>{form.elements.category.innerHTML=opts(radio.value);custom.hidden=true;};
  }
  function plan(isGoal,item){
    const type=isGoal?'goals':'loans';
    const body=titleInput(isGoal?'نام هدف':'نام وام',item?.title)+amountInput(isGoal?'مبلغ هدف':'مبلغ هر قسط',item?.amount)+
      (isGoal?'':`<label class="fn-field">تعداد اقساط ماهانه<input name="count" inputmode="numeric" maxlength="3" value="${fa(item?.count||12)}" required></label>`)+
      dateInput(isGoal?'تاریخ هدف':'اولین سررسید',item?.date||monthly(today(),1))+
      `<p class="fn-hint">${isGoal?'هر واریز از موجودی قابل خرج کم می‌شه و کل موجودی ثابت می‌مونه.':'هر پرداخت در هزینه‌ها ثبت می‌شه. مبلغ دریافتی وام رو در صورت نیاز جداگانه به درآمد اضافه کن.'}</p>`;
    const msg=isGoal?'با حذف هدف، مبالغ کنارگذاشته‌شده به موجودی قابل خرج برمی‌گردن و سابقهٔ واریز و برداشت این هدف پاک می‌شه.':'برنامهٔ اقساط حذف می‌شه و هزینه‌های پرداخت‌شده در تراکنش‌ها باقی می‌مونن.';
    dialog((item?'ویرایش ':'ثبت ')+(isGoal?'هدف پس‌انداز':'وام و اقساط'),body,'ذخیره',v=>{
      const n=number(v.amount),count=number(v.count);
      if(!v.title.trim())return 'یک نام وارد کن.';
      if(!validAmount(n))return 'مبلغ معتبر و مثبت وارد کن.';
      if(isGoal&&item&&n<saved(item.id))return 'مبلغ هدف کمتر از پس‌انداز فعلیه.';
      if(!isGoal&&(!count||count>600||!Number.isSafeInteger(n*count)))return 'تعداد اقساط باید بین ۱ تا ۶۰۰ و مجموع مبلغ حداکثر ۱۵ رقمی باشه.';
      if(!isGoal&&item&&payments(item).length){
        if(item.amount!==n)return 'برای تغییر مبلغ، اول پرداخت‌های ثبت‌شدهٔ این وام رو حذف کن.';
        if(payments(item).length>count)return 'تعداد اقساط کمتر از تعداد پرداخت‌های قبلیه.';
      }
      const entry={id:item?.id||id(),title:v.title.trim(),amount:n,date:v.date,...(isGoal?{}:{count})};
      tab=type;
      return store(copy=>{
        if(item){
          copy[type]=copy[type].map(x=>x.id===item.id?entry:x);
          copy.rows.forEach(x=>{if(x.ref===item.id)x.title=entry.title;});
        }else copy[type].unshift(entry);
      });
    },item?{message:msg,run:()=>store(copy=>{
      copy[type]=copy[type].filter(x=>x.id!==item.id);
      if(isGoal)copy.rows=copy.rows.filter(x=>x.ref!==item.id);
      else copy.rows.forEach(x=>{if(x.ref===item.id){x.kind='expense';delete x.ref;}});
    })}:null);
  }
  function dropRow(row){
    return {message:'این تراکنش حذف و موجودی و پیشرفت مرتبط دوباره محاسبه می‌شه.',run:()=>{
      if(['deposit','withdraw'].includes(row.kind)){
        const remaining=saved(row.ref,db.rows.filter(x=>x.id!==row.id));
        if(remaining<0||remaining>db.goals.find(x=>x.id===row.ref)?.amount)return 'با حذف این تراکنش، ماندهٔ هدف از محدوده خارج می‌شه. اول تراکنش‌های بعدی رو ویرایش کن.';
      }
      return store(copy=>{copy.rows=copy.rows.filter(x=>x.id!==row.id);});
    }};
  }
  function transfer(kind,ref,existing){
    const loan=kind==='loan',out=kind==='withdraw';
    const item=(loan?db.loans:db.goals).find(x=>x.id===ref);if(!item)return;
    const value=saved(ref,db.rows.filter(x=>x.id!==existing?.id));
    const hint=loan?`هر قسط ${amount(item.amount)}`:`${out?'قابل برداشت':'باقی‌مانده تا هدف'} · ${amount(out?value:item.amount-value)}`;
    const body=`<p class="fn-hint">${esc(item.title)}<br>${hint}</p>`+(loan?'':amountInput('مبلغ',existing?.amount))+dateInput('تاریخ',existing?.date||today());
    dialog(labels[kind],body,existing?'ذخیره تغییرات':'ثبت',v=>{
      const n=loan?item.amount:number(v.amount);
      if(v.date>today())return 'پرداخت آینده رو بعد از انجامش ثبت کن.';
      if(!validAmount(n))return 'مبلغ معتبر و مثبت وارد کن.';
      if(!loan){
        const projected=value+(out?-n:n);
        if(projected<0||projected>item.amount)return 'پس‌انداز باید بین صفر و مبلغ هدف باشه.';
      }else if(!existing&&payments(item).length>=item.count)return 'این وام قبلاً تسویه شده.';
      const row={id:existing?.id||id(),ref,title:item.title,amount:n,date:v.date,kind,category:loan?'اقساط':'پس‌انداز'};
      month=first(v.date);resetFilters();
      return store(copy=>{if(existing)copy.rows=copy.rows.map(x=>x.id===existing.id?row:x);else copy.rows.unshift(row);});
    },existing?dropRow(existing):null);
  }
  function openAdd(kind='expense'){
    if(kind==='goal'||kind==='loan')plan(kind==='goal');else transaction(kind==='income'?'income':'expense');
  }
  function mount(host,full){
    const root=document.createElement('div');root.className='fn-root';root.dir='rtl';host.replaceChildren(root);
    hosts.set(root,full);redraw();
    root.addEventListener('click',event=>{
      const control=event.target.closest('button[data-fn]');if(!control)return;
      const {fn,ref}=control.dataset;
      switch(fn){
        case 'income':case 'expense':case 'goal':case 'loan':if(!full)month=first(today());openAdd(fn);return;
        case 'deposit':case 'withdraw':case 'pay':transfer(fn==='pay'?'loan':fn,ref);return;
        case 'edit-row':{
          const r=db.rows.find(x=>x.id===ref);if(r?.ref)transfer(r.kind,r.ref,r);else if(r)transaction(r.kind,r);return;
        }
        case 'edit-goal':plan(true,db.goals.find(x=>x.id===ref));return;
        case 'edit-loan':plan(false,db.loans.find(x=>x.id===ref));return;
        case 'prev':month=first(step(month,-1));break;
        case 'next':month=next(month);break;
        case 'today':month=first(today());break;
        case 'month':
          if(window.PersianPicker)window.PersianPicker.open(month,d=>{month=first(d);resetFilters();redraw();});
          else{month=first(today());redraw();}return;
        case 'tab':tab=ref;break;
        case 'clear':resetFilters();break;
        case 'more':pageLimit+=30;list(root);return;
        case 'breakdown':resetFilters();category=ref;tab='rows';filter='expense';break;
      }
      if(['next','prev','today'].includes(fn))resetFilters();
      redraw();
    });
  }
  window.addEventListener('storage',event=>{if(event.key===key||event.key===null){db=parse();redraw();}});
  window.Finance={renderPage:host=>mount(host,true),renderWidget:host=>mount(host,false),openAdd,stats:()=>totals(first(today()))};
})();
