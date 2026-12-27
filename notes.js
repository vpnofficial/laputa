(() => {
  'use strict';
  const KEY = 'planner24.notes.v2';
  const palette = ['#94a4ff', '#62d6ae', '#ffac7d', '#d69af7', '#65c6fa', '#ff889d', '#f1ce6d', '#9ad577'];
  const swatches = ['نیلی','نعنایی','هلویی','یاسی','آبی','صورتی','طلایی','سبز'];
  const paper = [['plain','ساده'],['dots','نقطه‌ای'],['grid','شطرنجی'],['lines','خط‌دار']];
  const marks = ['#ffe283','#97eabd','#fbabc4','#b8baff'];
  const paths = {
    bold:'<path stroke-width="3" d="M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z"/>',
    italic:'<path d="M10 4h9M5 20h9M15 4 9 20"/>',
    underline:'<path d="M6 3v7a6 6 0 1 0 12 0V3M4 21h16"/>',
    header:'<path d="M4 5v14M15 5v14M4 12h11M18 13l2-2v8"/>',
    marker:'<path d="M19 3 7 15l4 4L23 7M8 16l-4 4h6l1-1M3 21h15"/>',
    numbered:'<path d="M9 6h12M9 12h12M9 18h12M3 5l1-1v5M3 14q3-1 2 1l-2 3h3"/>',
    link:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>',
    photo:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m4 19 5-5 2 2 5-6 5 5"/>',
    media:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9v6l5-3z"/>',
    erase:'<path d="m15 3 6 6L9 21H6l-4-4L15 3Zm-9 9 7 7M9 21h12"/>',
    paper:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
    attach:'<path d="m21 11-8.8 8.8a6 6 0 1 1-8.5-8.5l9-9a4 4 0 1 1 5.6 5.6l-9 9a2 2 0 0 1-2.8-2.8L15 6"/>'
  };
  const $ = (root, sel) => root.querySelector(sel);
  const svg = (name, n = 18) => paths[name]
    ? `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
    : window.icon(name, n);
  const enc = v => String(v ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
  const btn = (cmd, name, label, cls = '', show = false) => `<button type="button" data-nt="${cmd}" title="${label}" aria-label="${label}" class="nt-btn ${cls}">${svg(name)}${show ? `<span>${label}</span>` : ''}</button>`;
  const fa = n => n.toLocaleString('fa-IR');
  const displayDate = (ts, full = false) => new Date(ts).toLocaleDateString('fa-IR', { day:'numeric', month:'long', ...(full ? {year:'numeric',hour:'2-digit',minute:'2-digit'} : {}) });
  const key = () => Date.now().toString(36) + Math.random().toString(36).slice(2,10);
  const urlOf = value => {
    if (typeof value !== 'string' || value.length > 8000 || !/^https?:\/\//i.test(value.trim())) return null;
    try {
      const u = new URL(value.trim());
      return u.username || u.password ? null : u;
    } catch { return null; }
  };
  const title = n => n.title.trim() || n.body.trim().split('\n')[0].slice(0,70) || n.media[0]?.label || 'بدون عنوان';
  const sorted = () => [...notes].sort((a,b) => Number(b.pinned)-Number(a.pinned) || b.changed-a.changed);
  const text = value => typeof value === 'string' ? value : '';
  const normal = s => s.toLowerCase().replace(/[\s‌]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک');
  function normalize(n = {}) {
    const iso = /^\d{4}-\d\d-\d\d$/.test(n.date) ? Date.parse(n.date+'T12:00:00') : 0;
    return {
      id: text(n.id) || key(), title: text(n.title), body: text(n.body),
      blocks: Array.isArray(n.blocks) ? n.blocks : null,
      changed: Number.isFinite(n.changed) ? n.changed : iso || Date.now(),
      color: palette.includes(n.color) ? n.color : palette[0], pinned: !!n.pinned,
      paper: paper.some(([k])=>k===n.paper) ? n.paper : 'plain',
      media: Array.isArray(n.media) ? n.media.filter(x=>x && (urlOf(x.url) || x.kind==='local' && text(x.key))) : []
    };
  }
  let notes = [], saved = true, active = null, requestId = null;
  function save() {
    try { localStorage.setItem(KEY,JSON.stringify(notes)); saved = true; window.Cloud?.changed(); }
    catch { saved = false; }
  }
  function read() {
    try {
      const file = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(file)) notes = file.filter(Boolean).map(normalize);
      else {
        const old = JSON.parse(localStorage.getItem('planner24.main.v1'))?.notes;
        if (Array.isArray(old) && old.length) { notes = old.filter(Boolean).map(normalize); save(); }
      }
    } catch { saved = false; }
  }
  read();

  // Store a small allowlisted tree. User HTML and arbitrary attributes are never restored.
  const tags = new Set(['div','p','br','b','strong','i','em','u','s','ul','ol','li','h2','h3','blockquote','span','a']);
  const rgb = color => 'rgb(' + color.slice(1).match(/../g).map(x=>parseInt(x,16)).join(', ') + ')';
  function encodeNodes(parent, depth = 0) {
    if (depth > 28) return [parent.textContent];
    return Array.from(parent.childNodes).flatMap(node=>{
      if (node.nodeType === 3) return [node.textContent];
      if (node.nodeType !== 1 || ['SCRIPT','STYLE','IFRAME','OBJECT'].includes(node.tagName)) return [];
      const tag = node.tagName.toLowerCase();
      const children = encodeNodes(node, depth+1);
      const mark = marks.indexOf(marks.find(x=>rgb(x)===node.style?.backgroundColor));
      const href = tag === 'a' && urlOf(node.getAttribute('href'))?.href;
      if (!tags.has(tag) || tag === 'a' && !href || tag === 'span' && mark < 0) return children;
      return [{ tag, children, ...(mark>=0?{mark}:{}), ...(href?{href}:{}) }];
    });
  }
  function restore(parent, blocks, depth = 0) {
    if (!Array.isArray(blocks) || depth > 29) return;
    for (const block of blocks) {
      if (typeof block === 'string') { parent.append(document.createTextNode(block)); continue; }
      if (!block || !tags.has(block.tag)) continue;
      const node = document.createElement(block.tag);
      if (block.tag === 'a' && urlOf(block.href)) {
        node.href = urlOf(block.href).href; node.target='_blank'; node.rel='noopener noreferrer';
      }
      if (Number.isInteger(block.mark) && marks[block.mark]) {
        node.style.backgroundColor=marks[block.mark]; node.style.color='#201d32';
      }
      restore(node, block.children, depth+1);
      parent.append(node);
    }
  }
  function fillBody(parent, n) {
    parent.replaceChildren();
    if (n.blocks) restore(parent,n.blocks);
    else parent.textContent = n.body;
  }

  // IndexedDB keeps photo bytes outside the small text storage quota.
  let imageDB;
  function photos(operation, id, blob) {
    if (!imageDB) imageDB = new Promise((resolve,reject)=>{
      const req = indexedDB.open('planner24.notePhotos',1);
      req.onupgradeneeded = () => req.result.createObjectStore('files');
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => reject(req.error);
    });
    return imageDB.then(db=> new Promise((resolve,reject)=>{
      const tx = db.transaction('files',operation==='get'?'readonly':'readwrite');
      const files = tx.objectStore('files');
      const req = operation==='put' || operation==='add' ? files[operation](blob,id) : files[operation](id);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    }));
  }
  function cleanup(media) {
    if (!saved) return;
    media.filter(m=>m.kind==='local').forEach(m=>{
      if (!notes.some(n=>n.media.some(x=>x.key===m.key))) photos('delete',m.key).catch(()=>{});
    });
  }
  function describe(source, kind='auto', label='') {
    const url = urlOf(source);
    if (!url) return null;
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/,'');
    const path = url.pathname.split('/').filter(Boolean);
    const item = {url:url.href, label:label.trim().slice(0,110)||host, kind:'link'};
    if (kind==='link') return item;
    if (['youtube.com','youtube-nocookie.com','youtu.be'].includes(host)) {
      const id = host==='youtu.be' ? path[0] : ['embed','shorts','live'].includes(path[0]) ? path[1] : url.searchParams.get('v');
      if (/^[\w-]{11}$/.test(id||'')) return {...item,kind:'youtube',poster:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg', embed:'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&playsinline=1'};
    }
    if (host==='aparat.com' && path[0]==='v' && /^[a-zA-Z0-9_-]+$/.test(path[1]||'')) {
      return {...item, kind:'aparat',embed:'https://www.aparat.com/video/video/embed/videohash/'+path[1]+'/vt/frame'};
    }
    if (kind==='image' || /\.(avif|jpg|jpeg|png|webp|gif|bmp)$/i.test(url.pathname)) item.kind='image';
    else if (kind==='video' || /\.(mp4|webm|m4v|ogv|mov)$/i.test(url.pathname)) item.kind='video';
    return item;
  }
  const looks = m => m.kind==='local' ? {kind:'local',label:text(m.label)||'تصویر',key:m.key} : describe(m.url,m.kind,text(m.label));
  function link(url, label) {
    const anchor=document.createElement('a');
    anchor.href=urlOf(url).href;anchor.target='_blank';anchor.rel='noopener noreferrer';anchor.textContent=label;
    return anchor;
  }
  function dialog(root, heading, content, onSubmit, label='افزودن', danger=false) {
    const box=document.createElement('dialog');
    box.className='nt-dialog'; box.dir='rtl'; box.setAttribute('aria-label',heading);
    box.innerHTML=`<form><header><h3>${heading}</h3>${btn('cancel','x','بستن')}</header>${content}
      <p class="nt-error" role="alert"></p><footer><button type="submit" class="nt-btn nt-main ${danger?'nt-red':''}">${label}</button><button class="nt-btn" data-nt="cancel" type="button">انصراف</button></footer></form>`;
    root.append(box);
    box.addEventListener('close',()=>box.remove(),{once:true});
    box.addEventListener('click',e=>{
      e.stopPropagation();
      if(e.target===box||e.target.closest('[data-nt="cancel"]'))box.close();
    });
    $(box,'form').onsubmit=e=>{
      e.preventDefault();
      const error=onSubmit(Object.fromEntries(new FormData(e.currentTarget)));
      if (error) $(box,'.nt-error').textContent=error; else box.close();
    };
    box.showModal();return box;
  }
  function asData(blob) {
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
    });
  }
  async function download(n) {
    const doc=document.createElement('main');
    const heading=document.createElement('h1');heading.textContent=title(n);doc.append(heading);
    const body=document.createElement('article');fillBody(body,n);doc.append(body);
    for (const media of n.media) {
      const m=looks(media);if(!m)continue;
      const section=document.createElement('p');
      if (m.kind==='local' || m.kind==='image') {
        const img=document.createElement('img'); img.alt=m.label;
        img.src=m.kind==='local' ? await asData(await photos('get',m.key)) : m.url;
        section.append(img);
      }
      if (m.url) section.append(link(m.url,m.label));
      doc.append(section);
    }
    const html='<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+enc(title(n))+'</title><style>body{font:17px/2 Tahoma,sans-serif;margin:2em auto;padding:0 1em;max-width:760px;overflow-wrap:anywhere}article{white-space:pre-wrap}img{max-width:100%;display:block}</style>'+doc.outerHTML+'</html>';
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    a.download=title(n).slice(0,75).replace(/[\\/:*?"<>|]/g,'-')+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }

  function renderPage(host) {
    active?.dispose();
    const root=document.createElement('section');root.dir='rtl';root.className='nt-app';
    host.replaceChildren(root);
    root.innerHTML=`
      <aside class="nt-list">
        <div class="nt-list-head"><h2>دفتر من <small class="nt-count"></small></h2>${btn('new','plus','یادداشت جدید','nt-main')}</div>
        <label class="nt-search">${svg('search',17)}<input type="search" placeholder="جستجوی یادداشت‌ها" aria-label="جستجوی یادداشت‌ها"></label>
        <div class="nt-filters" role="group" aria-label="نمایش یادداشت‌ها">
          ${[['all','همه'],['pinned','سنجاق‌شده'],['media','با پیوست']].map(([id,label])=>`<button type="button" data-nt="filter" data-id="${id}">${label}</button>`).join('')}
        </div>
        <div class="nt-cards"></div>
      </aside>
      <section class="nt-editor">
        <div class="nt-head">
          ${btn('back','arrow-right','یادداشت‌ها','nt-back')}
          ${btn('pin','pin','سنجاق کردن')}
          <span class="nt-status" role="status"></span><i class="nt-spacer"></i>
          ${btn('paper','palette','رنگ و کاغذ')}
          ${btn('copy','copy','ساخت کپی')}
          ${btn('export','download','دانلود یادداشت')}
          ${btn('delete','trash-2','حذف یادداشت','nt-remove')}
          ${btn('expand','maximize','نمای متمرکز','nt-expand')}
          <div class="nt-choice" hidden>
            <b>رنگ یادداشت</b><div class="nt-palette">${palette.map((c,i)=>`<button type="button" data-nt="accent" data-id="${i}" title="${swatches[i]}" aria-label="${swatches[i]}" style="background:${c}">${svg('check',15)}</button>`).join('')}</div>
            <b>پس‌زمینه</b><div class="nt-papers">${paper.map(([k,t])=>`<button data-nt="style" data-id="${k}"><i data-paper="${k}"></i>${t}</button>`).join('')}</div>
          </div>
        </div>
        <div class="nt-toolbar" role="toolbar" aria-label="قالب‌بندی نوشته">
          ${btn('undo','undo-2','واگردانی') + btn('redo','redo-2','انجام دوباره')}<i></i>
          ${btn('heading','header','عنوان بخش') + btn('bold','bold','ضخیم') + btn('italic','italic','مورب') + btn('underline','underline','زیرخط')}
          ${btn('mark','marker','هایلایت','nt-marker') + btn('mark-colors','chevron-down','رنگ هایلایت','nt-mark-select')}
          <i></i>${btn('insertUnorderedList','list','فهرست نقطه‌ای') + btn('insertOrderedList','numbered','فهرست شماره‌دار') + btn('removeFormat','erase','حذف قالب‌بندی')}
          <i></i>${btn('link','link','افزودن پیوند') + btn('video','media','افزودن ویدیو') + btn('image','photo','افزودن تصویر')}
        </div>
        <div class="nt-marks" hidden>${marks.map((m,i)=>`<button type="button" style="background:${m}" data-nt="mark-color" data-id="${i}" aria-label="${['زرد','سبز','صورتی','بنفش'][i]}">${svg('check',15)}</button>`).join('')}</div>
        <div class="nt-paper" data-paper="plain">
          <div class="nt-page-head"><i></i><span class="nt-date"></span></div>
          <input class="nt-title" aria-label="عنوان یادداشت" placeholder="عنوان یادداشت" maxlength="160" autocomplete="off">
          <div class="nt-text" contenteditable="true" role="textbox" aria-label="متن یادداشت" aria-multiline="true" data-placeholder="اینجا بنویس یا لینک یک ویدیو رو بچسبون…"></div>
          <div class="nt-media"></div>
        </div>
        <footer class="nt-bottom"><span class="nt-words"></span><i class="nt-spacer"></i>${btn('upload','upload','بارگذاری عکس','nt-upload',true)}${btn('link','attach','پیوست لینک','nt-attach',true)}</footer>
        <input class="nt-file" hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" multiple>
      </section>
      <div class="nt-notice" role="status" hidden></div>`;
    const find=sel=>$(root,sel), control=cmd=>find('[data-nt="'+cmd+'"]');
    const area=find('.nt-text'), heading=find('.nt-title'), cards=find('.nt-cards'), sheet=find('.nt-paper'),
      attachments=find('.nt-media'), query=find('.nt-search input'), choice=find('.nt-choice'), highlighters=find('.nt-marks');
    let note, range, marker=0, infoTimeout, disposed=false, images=[], filter='all';
    function inform(msg) {
      const el=find('.nt-notice');el.textContent=msg;el.hidden=false;
      clearTimeout(infoTimeout);infoTimeout=setTimeout(()=>el.hidden=true,4000);
    }
    function updateStatus() {
      const has=notes.includes(note);
      for (const name of ['copy','delete','export']) control(name).disabled=!has;
      const pin=control('pin');pin.setAttribute('aria-pressed',note.pinned);
      pin.innerHTML=svg(note.pinned?'pin-off':'pin');
      pin.title=note.pinned?'برداشتن سنجاق':'سنجاق کردن';pin.setAttribute('aria-label',pin.title);
      const status=find('.nt-status');
      status.classList.toggle('nt-problem',!saved);
      status.innerHTML=!saved?'ذخیره نشد؛ فضا و دسترسی مرورگر را بررسی کن.':has?svg('check-check',16)+'ذخیره شد':'یادداشت جدید';
      find('.nt-words').textContent=fa(note.body.trim().split(/\s+/).filter(Boolean).length)+' کلمه';
      find('.nt-date').textContent=displayDate(note.changed,true);
      root.style.setProperty('--nt-color',note.color);
      sheet.dataset.paper=note.paper;
      choice.querySelectorAll('[data-nt="accent"]').forEach((el,i)=>el.setAttribute('aria-pressed',palette[i]===note.color));
      choice.querySelectorAll('[data-nt="style"]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.id===note.paper));
    }
    function drawList() {
      const q=normal(query.value);
      const rows=sorted().filter(x=>(filter==='all' || (filter==='pinned' ? x.pinned : x.media.length)) &&
        (!q || normal(x.title+' '+x.body+' '+x.media.map(m=>(m.label||'')+' '+(m.url||'')).join(' ')).includes(q)));
      find('.nt-filters').hidden=!notes.length;
      root.querySelectorAll('[data-nt="filter"]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.id===filter));
      find('.nt-count').textContent=q || filter!=='all' ? fa(rows.length)+' از '+fa(notes.length) : fa(notes.length);
      cards.innerHTML=rows.map(n=>`<button type="button" class="nt-card" data-id="${enc(n.id)}" data-nt="open" aria-current="${n.id===note.id}" style="--nt-accent:${n.color}">
        <span><i></i><strong>${enc(title(n))}</strong>${n.pinned?svg('pin',15):''}</span>
        <small>${enc(n.body.slice(0,150)||n.media[0]?.label||'یادداشت خالی')}</small>
        <span><time>${displayDate(n.changed)}</time>${n.media.length?`<em>${svg('attach',13)}${fa(n.media.length)}</em>`:''}</span></button>`).join('') ||
        (q || filter!=='all'?`<div class="nt-empty">${svg('search',26)}<span>${q?'یادداشتی پیدا نشد.':filter==='pinned'?'هنوز یادداشتی سنجاق نکردی.':'یادداشت پیوست‌دار نداری.'}</span>${btn('clear','x','نمایش همه','nt-action',true)}</div>`:`<div class="nt-empty"><div>${svg('notebook-pen',31)}</div><b>اولین یادداشتت رو بنویس</b><span>هر چیزی که می‌نویسی، اینجا ذخیره می‌شه.</span>${btn('new','plus','یادداشت جدید','nt-action',true)}</div>`);
    }
    function commit() {
      if (!notes.includes(note)) notes.push(note);
      note.changed=Date.now();save();drawList();updateStatus();
    }
    function fromEditor() {
      note.title=heading.value;
      note.body=area.innerText === '\n' ? '' : area.innerText;
      note.blocks=encodeNodes(area);
      commit();
    }
    function revoke() { images.forEach(url=>URL.revokeObjectURL(url)); images=[]; }
    function showPhoto(url,label) {
      const box=document.createElement('dialog');box.className='nt-photo';box.setAttribute('aria-label',label);
      box.innerHTML=btn('cancel','x','بستن');
      const photo=new Image();photo.alt=label;photo.src=url;box.append(photo);
      box.onclick=e=>{ e.stopPropagation();box.close(); };box.onclose=()=>box.remove();
      root.append(box);box.showModal();
    }
    function drawAttachments() {
      revoke();attachments.replaceChildren();
      note.media.forEach((data,index)=>{
        const m=looks(data);if(!m)return;
        const card=document.createElement('figure');card.className='nt-attachment nt-'+m.kind;
        const caption=document.createElement('figcaption');
        caption.innerHTML=svg(m.kind==='link'?'link':m.kind==='local'||m.kind==='image'?'photo':'media',17);
        const label=m.url?link(m.url,m.label):document.createElement('span');
        label.textContent=m.label;label.title=m.label;
        if (m.url) label.insertAdjacentHTML('beforeend',svg('external-link',14));
        caption.append(label);
        caption.insertAdjacentHTML('beforeend',btn('detach','x','حذف پیوست','nt-remove'));
        $(caption,'[data-nt]').dataset.id=index;
        const fail=()=>{
          const message=document.createElement('p');
          message.textContent=m.url?'پیش‌نمایش در دسترس نیست. از لینک زیر باز کن.':'عکس در این مرورگر در دسترس نیست.';
          card.replaceChildren(message,caption);
        };
        if(m.kind==='image' || m.kind==='local'){
          const preview=document.createElement('button');preview.type='button';preview.className='nt-image-box';
          preview.setAttribute('aria-label','نمایش تصویر');
          const img=new Image();img.referrerPolicy='no-referrer';img.alt=m.label;img.onerror=fail;
          if(m.kind==='local') {
            photos('get',m.key).then(file=>{
              if(!card.isConnected)return;
              if(!file)return fail();
              img.src=URL.createObjectURL(file);images.push(img.src);
            }).catch(fail);
          } else img.src=m.url;
          preview.onclick=()=>{if(img.src)showPhoto(img.src,m.label);};
          preview.append(img);card.append(preview);
        } else if(m.kind==='video'){
          const video=document.createElement('video');video.preload='metadata';video.controls=true;video.playsInline=true;video.onerror=fail;
          video.src=m.url;card.append(video);
        } else if(m.embed){
          const launch=document.createElement('button');launch.className='nt-play';launch.type='button';launch.setAttribute('aria-label','پخش ویدیو');
          if(m.poster){const poster=new Image();poster.alt='';poster.src=m.poster;poster.onerror=()=>poster.remove();launch.append(poster);}
          launch.insertAdjacentHTML('beforeend',`<span>${svg('play',24)}</span><small>${m.kind==='aparat'?'آپارات':'YouTube'}</small>`);
          launch.onclick=()=>{
            const frame=document.createElement('iframe');frame.title=m.label;
            frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';frame.allowFullscreen=true;
            frame.referrerPolicy='strict-origin-when-cross-origin';frame.src=m.embed;launch.replaceWith(frame);
          };
          card.append(launch);
        }
        card.append(caption);attachments.append(card);
      });
    }
    function show(id, focus=true, keepFilters=false) {
      if(!keepFilters){query.value='';filter='all';}
      note=notes.find(x=>x.id===id)||normalize();range=null;
      root.classList.remove('nt-show-list');
      choice.hidden=highlighters.hidden=true;
      heading.value=note.title;fillBody(area,note);sheet.scrollTop=0;
      drawList();drawAttachments();updateStatus();
      if(focus)heading.focus({preventScroll:true});
    }
    function insertMedia(m) {
      note.media.push(m);commit();drawAttachments();
      const card=attachments.lastElementChild;
      if(card) sheet.scrollTop += card.getBoundingClientRect().top-sheet.getBoundingClientRect().top-30;
    }
    async function upload(files) {
      const original=note;
      for(const file of files){
        if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(file.type)) {inform('عکس PNG، JPEG، GIF، WebP یا AVIF انتخاب کن.');continue;}
        const id=key();
        try {
          await photos('put',id,file);
          if(original!==note || disposed){cleanup([{kind:'local',key:id}]);continue;}
          insertMedia({kind:'local',key:id,label:file.name.slice(0,110)});
        } catch {inform('ذخیره عکس ممکن نیست. فضای مرورگر رو بررسی کن.');}
      }
    }
    function attach(kind) {
      const currentSelection=range?.toString().trim()||'';
      const body=`<label>نشانی ${kind==='image'?'تصویر':kind==='video'?'ویدیو':'پیوند'}<input name="url" dir="ltr" placeholder="https://…" autofocus autocomplete="off" required></label>
        <label>عنوان دلخواه<input name="label" maxlength="110" autocomplete="off"></label>
        ${kind==='image'?btn('upload','upload','انتخاب عکس از دستگاه','nt-action',true):''}
        ${kind==='video'?'<p>لینک یوتیوب، آپارات یا فایل ویدیویی مثل MP4 رو وارد کن. پخش به دسترسی و اجازهٔ سایت مبدأ بستگی داره.</p>':''}`;
      const box=dialog(root,kind==='image'?'افزودن عکس':kind==='video'?'افزودن ویدیو':'افزودن پیوند',body,values=>{
        const m=describe(values.url,kind==='link'?'auto':kind,values.label);
        if(!m)return 'یک نشانی معتبر با https یا http وارد کن.';
        if(currentSelection && kind==='link' && m.kind==='link') command('createLink',m.url);
        else {
          delete m.embed;delete m.poster;insertMedia(m);
        }
      });
      if(kind==='image')$(box,'[data-nt="upload"]').onclick=()=>{box.close();find('.nt-file').click();};
    }

    function toolbar() {
      for (const action of ['bold','italic','underline','insertOrderedList','insertUnorderedList']) {
        control(action).setAttribute('aria-pressed',document.queryCommandState(action));
      }
      control('heading').setAttribute('aria-pressed',String(document.queryCommandValue('formatBlock')).toLowerCase()==='h2');
    }
    function select() {
      const s=window.getSelection();
      if(!s?.rangeCount || !area.contains(s.anchorNode) || !area.contains(s.focusNode))return;
      range=s.getRangeAt(0).cloneRange();toolbar();
    }
    function command(name,value) {
      const previous=range;
      area.focus({preventScroll:true});
      if(previous && area.contains(previous.commonAncestorContainer)) {
        const s=window.getSelection();s.removeAllRanges();s.addRange(previous);
      }
      if(name==='heading') {
        name='formatBlock';value=String(document.queryCommandValue(name)).toLowerCase()==='h2'?'div':'h2';
      }
      if(name==='mark'){name='hiliteColor';value=marks[marker];}
      document.execCommand('styleWithCSS',false,false);
      document.execCommand(name,false,value);
      if(name==='createLink') area.querySelectorAll('a').forEach(a=>{a.rel='noopener noreferrer';a.target='_blank';});
      select();fromEditor();
    }
    const formatting=['bold','italic','underline','insertOrderedList','insertUnorderedList','heading','mark','removeFormat','redo','undo'];
    heading.oninput=()=>{note.title=heading.value;commit();};
    heading.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();area.focus();}};
    query.oninput=drawList;
    area.oninput=fromEditor;
    area.onpaste=e=>{
      e.preventDefault();
      const images=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));
      if(images.length)return upload(images);
      const content=e.clipboardData.getData('text/plain');
      const media=!/\s/.test(content.trim()) && describe(content);
      if(media){delete media.embed;delete media.poster;insertMedia(media);}
      else document.execCommand('insertText',false,content);
    };
    area.ondrop=e=>{
      e.preventDefault();
      if(e.dataTransfer.files.length)upload([...e.dataTransfer.files]);
      else {
        const content=e.dataTransfer.getData('text/plain');
        if(content)command('insertText',content);
      }
    };
    area.onclick=e=>{
      const a=e.target.closest('a');
      if(a && urlOf(a.href)){e.preventDefault();window.open(a.href,'_blank','noopener,noreferrer');}
    };
    find('.nt-file').onchange=e=>{upload([...e.target.files]);e.target.value='';};
    root.addEventListener('mousedown',e=>{if(e.target.closest('.nt-toolbar, .nt-marks'))e.preventDefault();});
    root.addEventListener('keydown',e=>{
      if(e.target.closest('dialog'))return;
      if(e.key==='Escape'){
        if(!choice.hidden || !highlighters.hidden)choice.hidden=highlighters.hidden=true;
        else if(root.classList.contains('nt-wide'))control('expand').click();
      }
      if(e.ctrlKey||e.metaKey){
        if(e.code==='KeyS'){e.preventDefault();fromEditor();}
        if(e.code==='KeyK'&&area.contains(e.target)){e.preventDefault();e.stopPropagation();attach('link');}
      }
    });
    root.addEventListener('click',e=>{
      const button=e.target.closest('[data-nt]');
      const cmd=button?.dataset.nt, id=button?.dataset.id;
      if(cmd!=='paper'&&!e.target.closest('.nt-choice'))choice.hidden=true;
      if(cmd!=='mark-colors')highlighters.hidden=true;
      if(!cmd)return;
      if(formatting.includes(cmd)){command(cmd);return;}
      switch(cmd) {
        case 'open':show(id,false,true);break;
        case 'filter':filter=id;drawList();cards.scrollTop=0;break;
        case 'clear':filter='all';query.value='';drawList();query.focus();break;
        case 'new':show(null);break;
        case 'back':root.classList.add('nt-show-list');break;
        case 'paper':choice.hidden=!choice.hidden;break;
        case 'mark-colors':highlighters.hidden=!highlighters.hidden;break;
        case 'mark-color':
          marker=Number(id);control('mark').style.setProperty('--nt-marker',marks[marker]);
          highlighters.querySelectorAll('button').forEach((el,i)=>el.setAttribute('aria-pressed',i===marker));
          command('mark');break;
        case 'accent':note.color=palette[id];commit();break;
        case 'style':note.paper=id;commit();choice.hidden=true;break;
        case 'pin':note.pinned=!note.pinned;commit();break;
        case 'expand':{
          const wide=root.classList.toggle('nt-wide');
          button.title=wide?'نمای معمولی':'نمای متمرکز';button.setAttribute('aria-label',button.title);
          button.innerHTML=svg(wide?'minimize':'maximize');break;
        }
        case 'upload':find('.nt-file').click();break;
        case 'image':case 'video':case 'link':attach(cmd);break;
        case 'detach':{
          const removed=note.media.splice(Number(id),1);commit();cleanup(removed);drawAttachments();break;
        }
        case 'copy':{
          const copy=normalize({...note,id:key(),pinned:false,title:('کپی '+title(note)).slice(0,160),changed:Date.now(),media:[...note.media]});
          notes.push(copy);save();show(copy.id);inform('یک کپی ساخته شد.');break;
        }
        case 'delete':{
          const old=note;
          dialog(root,'حذف یادداشت','<p>«'+enc(title(old))+'» و پیوست‌هاش حذف بشن؟</p>',()=>{
            notes=notes.filter(n=>n!==old);save();cleanup(old.media);show(sorted()[0]?.id,false);
          },'حذف',true);break;
        }
        case 'export':download(note).catch(()=>inform('دانلود ممکن نشد. پیوست‌ها رو بررسی کن.'));break;
      }
    });
    const outside=e=>{if(!root.contains(e.target))choice.hidden=highlighters.hidden=true;};
    document.addEventListener('selectionchange',select);
    document.addEventListener('pointerdown',outside);
    function dispose() {
      if(disposed)return;
      disposed=true;revoke();clearTimeout(infoTimeout);
      document.removeEventListener('selectionchange',select);
      document.removeEventListener('pointerdown',outside);
      observer.disconnect();
      if(active?.root===root)active=null;
    }
    const observer=new MutationObserver(()=>{if(!root.isConnected)dispose();});
    observer.observe(document.body,{childList:true,subtree:true});
    highlighters.firstElementChild.setAttribute('aria-pressed','true');
    active={root,show,dispose,get id(){return note.id;}};
    show(requestId===null?sorted()[0]?.id:requestId,false);
    if(requestId===null && notes.length)root.classList.add('nt-show-list');
    requestId=null;
  }
  function open(id) {
    if(active?.root.isConnected)active.show(id);
    else {
      requestId=id||'';
      if(location.hash!=='#notes')location.hash='notes';
    }
  }
  function list() {
    return sorted().map(n=>({id:n.id,title:title(n),body:n.body,color:n.color,pinned:n.pinned,changed:n.changed}));
  }
  function renderWidget(host) {
    const box=document.createElement('div');box.className='nt-widget';box.dir='rtl';
    box.innerHTML=`<header><h2>${svg('notebook-pen',20)}یادداشت‌ها</h2>${btn('new','plus','یادداشت جدید','nt-action')}</header>`+
      (sorted().slice(0,3).map(n=>`<button type="button" class="nt-mini" data-id="${enc(n.id)}"><i style="background:${n.color}"></i><b>${enc(title(n))}</b><span>${displayDate(n.changed)}</span></button>`).join('')||btn('new','pen-line','شروع نوشتن','nt-action',true));
    box.onclick=e=>{const button=e.target.closest('button');if(button)open(button.dataset.id);};
    host.replaceChildren(box);
  }
  window.addEventListener('storage',e=>{
    if(e.key!==KEY || !e.newValue || !saved)return;
    const id=active?.id;read();if(active?.root.isConnected)active.show(id,false);
  });
  window.Notes={renderPage,renderWidget,open,list,photos};
})();
