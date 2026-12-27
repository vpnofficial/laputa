(function layers(){
  'use strict';
  const key='planner24.ambience.v1', hz=24000, tau=2*Math.PI;
  const tracks={rain:['باران','cloud','#82b3ff'],waves:['ساحل','droplets','#58cadc'],forest:['جنگل','leaf','#65cf9d'],chill:['ملودی آرام','music-2','#c898f4']};
  const ids=Object.keys(tracks),clipCache=new Map(),nodes=new Map();
  const escape=escapeHtml, random=(a,b)=>a+Math.random()*(b-a), clamp=(v,def)=>Number.isFinite(v)?Math.min(100,Math.max(0,Math.round(v))):def;
  const validLink=link=>{try{const u=new URL(link);return u.protocol==='https:'&&!u.username&&!u.password&&link.length<=4096;}catch{return false;}};
  let preferences={};
  try{preferences=JSON.parse(localStorage.getItem(key))||{};}catch{}
  const volume=Object.fromEntries([...ids,'master','song'].map(name=>[name,clamp(preferences.volume?.[name],name==='master'?47:65)]));
  const enabled=new Set(Array.isArray(preferences.enabled)?preferences.enabled.filter(name=>ids.includes(name)):['rain']);
  const library=Array.isArray(preferences.library)?preferences.library.filter(t=>t&&typeof t.id==='string'&&typeof t.name==='string'&&(t.file||validLink(t.url))):[];
  let chosen=library.find(t=>t.id===preferences.chosen), context,master,paused=true,dialog,nowPlaying,localUrl,sequence=0,error='',dbPromise;
  const memory=new Map();
  function save() {
    try{localStorage.setItem(key,JSON.stringify({volume,enabled:[...enabled],chosen:chosen?.id,library:library.filter(t=>!memory.has(t.id))}));window.Cloud?.changed();}
    catch{error='ذخیره‌سازی مرورگر غیرفعاله. تغییرات فقط تا بستن این صفحه می‌مونه.';}
  }
  function fileStore() {
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('planner24-sounds',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('audio');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(new Error());
    });
    return dbPromise;
  }
  async function fileAction(op,id,file) {
    const store=await fileStore();
    return new Promise((resolve,reject)=>{
      const tx=store.transaction('audio',op==='get'?'readonly':'readwrite');
      const bucket=tx.objectStore('audio');
      const req=op==='put'||op==='add'?bucket[op](file,id):bucket[op](id);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=tx.onerror=()=>reject(tx.error);
    });
  }

  // Pre-render short stereo loops once. BufferSource playback continues in inactive tabs.
  // All envelopes wrap at the loop length, including the last few notes of the song.
  function nature(kind) {
    const seconds=kind==='waves'?36:kind==='rain'?16:30,length=seconds*hz;
    const buffer=context.createBuffer(2,length,hz),left=buffer.getChannelData(0),right=buffer.getChannelData(1);
    for(let c=0;c<2;c++){
      let dark=0,soft=0,wind=0;
      const out=c?right:left;
      for(let i=0;i<length;i++){
        const white=random(-1,1),phase=i*tau/length;
        dark=.974*dark+.026*white;
        soft=.69*soft+.31*white;
        wind=.995*wind+.005*white;
        if(kind==='rain'){
          const swell=.9+.08*Math.sin(phase*3)+.02*Math.cos(phase*11+c);
          out[i]=swell*(.108*white+.29*soft+.54*dark);
        }else if(kind==='waves'){
          const sweep=phase*5+.57*Math.sin(phase*2)+c*.35;
          const crest=.5+.5*Math.cos(sweep),foam=.5+.5*Math.cos(sweep-.88);
          out[i]=(.36+crest)*(.95*dark+.6*wind)+(.19*soft+.05*white)*foam*foam;
        }else{
          const breeze=.64+.23*Math.sin(phase*4+c*.65)+.1*Math.sin(phase*7);
          out[i]=breeze*(1.15*wind+.54*dark+.086*soft+.029*white);
        }
        out[i]*=Math.min(1,i/300,(length-1-i)/300);
      }
    }
    function chirp(when,duration,freq,end,gain,pan,rain) {
      const count=Math.ceil(duration*hz),offset=Math.floor(when*hz);
      let angle=0;
      for(let i=0;i<count;i++){
        const x=i/count,idx=(i+offset)%length;
        const pitch=freq+(end-freq)*x+(rain?0:freq*.08*Math.sin(x*5.9)+36*Math.sin(x*27));
        angle+=tau*pitch/hz;
        const envelope=rain?Math.min(1,35*x)*Math.exp(-8*x):Math.sin(Math.PI*x)**2;
        const value=gain*envelope*(Math.sin(angle)+.16*Math.sin(2*angle));
        left[idx]+=(1-pan)*value;right[idx]+=pan*value;
      }
    }
    if(kind==='rain')for(let i=0;i<seconds*28;i++){
      const freq=random(430,2200);
      chirp(random(0,seconds),random(.018,.09),freq,freq*1.3,random(.018,.104),Math.random(),true);
    }
    if(kind==='forest')for(let i=0;i<10;i++){
      const start=i*3+random(0,1.7),freq=random(1350,2850),pan=random(.08,.92),notes=Math.floor(random(2,6));
      for(let n=0;n<notes;n++)chirp(start+n*.19,random(.09,.23),freq*random(.9,1.2),freq*(n%2?.88:1.38),random(.03,.092),pan,false);
    }
    return buffer;
  }
  function instrumental() {
    const beat=.86,bar=4*beat,length=Math.round(hz*bar*12);
    const buffer=context.createBuffer(2,length,hz),L=buffer.getChannelData(0),R=buffer.getChannelData(1);
    const table=Float32Array.from({length:8192},(_,i)=>Math.sin(tau*i/8192));
    const note=(pitch,start,seconds,strength,pan,soft=false)=>{
      const freq=440*2**((pitch-69)/12),step=freq*8192/hz,offset=Math.floor(start*hz),count=Math.floor(seconds*hz);
      const attack=(soft?.58:.024)*hz;
      const decay=Math.exp(-(soft?2.6:5.2)/count);
      let angle=0,level=strength;
      for(let i=0;i<count;i++){
        const idx=(offset+i)%length;
        const wave=table[angle&8191]+(soft?.12:.24)*table[(angle*2.002)&8191]+.053*table[(angle*3.01)&8191];
        const value=wave*level*Math.min(1,i/attack,(count-1-i)/(.44*hz));
        L[idx]+=value*(1-pan);R[idx]+=value*pan;
        angle+=step;level*=decay;
      }
    };
    const chords=[[41,48,52,57,60],[45,52,55,60,64],[38,45,53,57,60],[43,50,53,57,62]];
    const melody=[[69,72,76],[67,64],[65,69,72],[71,67],[69,76],[72,71,67],[65,64],[62,67,71],[72,76,79],[76,72],[69,72,65],[67,62]];
    melody.forEach((phrase,i)=>{
      const chord=chords[i%4];
      chord.forEach((pitch,n)=>note(pitch,i*bar+n*.055,bar*1.53,n===0?.19:.083,n===0?.5:n%2?.72:.28,true));
      phrase.forEach((pitch,n)=>{
        const t=i*bar+[.33,1.85,2.6][n]*beat;
        note(pitch,t,2.75,.19-n*.022,.41);
        note(pitch,t+.72*beat,2.1,.051,.79);
      });
    });
    return buffer;
  }
  function setLevel(target,value) {
    target.setTargetAtTime(value,context.currentTime,.035);
  }
  function mixVolumes(){
    if(master)setLevel(master.gain,volume.master/100/Math.sqrt(Math.max(1,enabled.size)));
    for(const [id,node] of nodes)setLevel(node.gain.gain,volume[id]/100*(id==='chill'?1.75:1));
    if(nowPlaying)nowPlaying.volume=volume.song*volume.master/10000;
  }
  async function soundscape(){
    if(!enabled.size){if(context)await context.suspend();return;}
    if(!context){
      const AudioCtx=window.AudioContext||window.webkitAudioContext;
      context=new AudioCtx();master=context.createGain();master.gain.value=0;
      const limiter=context.createDynamicsCompressor();
      limiter.threshold.value=-9;limiter.knee.value=12;limiter.ratio.value=6;
      master.connect(limiter).connect(context.destination);
    }
    const resumed=context.resume();
    for(const id of enabled){
      if(nodes.has(id))continue;
      if(!clipCache.has(id))clipCache.set(id,id==='chill'?instrumental():nature(id));
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=clipCache.get(id);source.loop=true;gain.gain.value=0;
      source.connect(gain).connect(master);source.start();nodes.set(id,{source,gain});
    }
    mixVolumes();await resumed;
  }
  function stopLayer(id){
    const node=nodes.get(id);if(!node)return;
    nodes.delete(id);
    if(context.state==='running'){
      setLevel(node.gain.gain,0);node.source.stop(context.currentTime+.18);
    }else node.source.stop();
    node.source.onended=()=>{node.source.disconnect();node.gain.disconnect();};
  }
  function releaseSong(){
    if(nowPlaying){
      nowPlaying.onerror=null;nowPlaying.pause();nowPlaying.removeAttribute('src');nowPlaying.load();nowPlaying=null;
    }
    if(localUrl)URL.revokeObjectURL(localUrl);localUrl=null;
  }
  function failedSong(){
    releaseSong();
    error='آهنگ پخش نشد. فایل یا لینک مستقیم صوتی رو بررسی کن.';
    if(!enabled.size)paused=true;
    refresh();
  }
  async function playSong(token){
    if(!chosen)return;
    if(!nowPlaying){
      let path=chosen.url;
      if(chosen.file){
        const file=memory.get(chosen.id)||await fileAction('get',chosen.id);
        if(token!==sequence||paused)return;
        if(!file)throw new Error();
        localUrl=path=URL.createObjectURL(file);
      }
      nowPlaying=new Audio();nowPlaying.loop=true;nowPlaying.preload='auto';
      nowPlaying.onerror=failedSong;nowPlaying.src=path;
    }
    mixVolumes();await nowPlaying.play();
  }
  function play(){
    if(!enabled.size&&!chosen)enabled.add('rain');
    paused=false;error='';const token=++sequence;
    const audio=soundscape();
    if(chosen)playSong(token).catch(()=>{if(token===sequence)failedSong();});
    audio.catch(()=>{
      if(token!==sequence)return;
      error='مرورگرت از ساخت صدای محیط پشتیبانی نمی‌کنه.';
      if(!chosen)paused=true;refresh();
    });
    save();refresh();
  }
  function pause(){
    ++sequence;paused=true;
    context?.suspend().catch(()=>{});nowPlaying?.pause();save();refresh();
  }
  function choose(track){
    const same=track?.id===chosen?.id;
    releaseSong();chosen=same?null:track;
    if(!chosen&&(paused||!enabled.size))pause();else play();
  }
  function toggle(id){
    if(enabled.has(id)){
      enabled.delete(id);stopLayer(id);
      if(paused||!enabled.size&&!chosen)pause();else play();
    }else{enabled.add(id);play();}
  }
  async function addFile(file){
    if(!file)return;
    if(!file.size||file.type&&!file.type.startsWith('audio/')){error='یک فایل صوتی قابل پخش انتخاب کن.';refresh();return;}
    const track={id:createId(),file:true,name:file.name};
    let temporary=false;
    try{await fileAction('put',track.id,file);}catch{memory.set(track.id,file);temporary=true;}
    library.unshift(track);choose(track);
    if(temporary){error='این فایل فقط تا بستن صفحه در دسترسه.';refresh();}
  }
  function remove(id){
    const i=library.findIndex(t=>t.id===id);if(i<0)return;
    const [item]=library.splice(i,1);error='';
    if(item.file&&!memory.delete(id))fileAction('delete',id).catch(()=>{error='پاک کردن فایل از حافظهٔ مرورگر انجام نشد.';refresh();});
    if(chosen===item)choose(item);else{save();refresh();}
  }
  const label=()=>[...Array.from(enabled,id=>tracks[id][0]),...(chosen?[chosen.name]:[])].join(' + ')||'یک صدا انتخاب کن';
  const action=(id,name,ic,cls='icon-btn',value='')=>`<button type="button" class="${cls}" data-am="${id}" data-val="${escape(value)}" aria-label="${name}" title="${name}">${icon(ic,18)}</button>`;
  const slider=(id,name)=>`<input type="range" name="${id}" aria-label="${name}" min="0" max="100" value="${volume[id]}" dir="ltr" data-am-volume="${id}">`;
  function player(){
    return `<div class="am-player">${action('play','پخش','play','am-play')}<div class="am-desc"><b>صدای پس‌زمینه</b><small data-am-title></small></div><div class="am-master">${slider('master','بلندی صدا')}<output data-am-level></output></div></div>`;
  }
  function songList(){
    return library.map(t=>`<div class="am-song"><button type="button" data-am="track" data-val="${escape(t.id)}" aria-pressed="${t===chosen}">${icon(t===chosen?'check':'music',17)}<bdi dir="auto">${escape(t.name)}</bdi></button>${action('remove','حذف آهنگ','trash-2','icon-btn danger',t.id)}</div>`).join('');
  }
  function refresh(){
    for(const el of document.querySelectorAll('[data-am-panel]')){
      const btn=el.querySelector('[data-am=play]');
      btn.innerHTML=icon(paused?'play':'pause',19);btn.title=paused?'پخش':'مکث';btn.setAttribute('aria-label',btn.title);
      el.classList.toggle('am-on',!paused);
      el.querySelector('[data-am-title]').textContent=label();
      el.querySelector('[data-am-level]').textContent=fa(volume.master)+'٪';
      el.querySelector('.am-error').textContent=error;
      el.querySelectorAll('[data-am=layer]').forEach(button=>{
        const active=enabled.has(button.dataset.val);
        button.setAttribute('aria-pressed',String(active));button.nextElementSibling.disabled=!active;
      });
      el.querySelectorAll('[data-am-volume]').forEach(input=>input.value=volume[input.dataset.amVolume]);
      const songs=el.querySelector('.am-songs');
      if(songs){songs.innerHTML=songList();el.querySelector('.am-song-level').hidden=!chosen;}
    }
    window.dispatchEvent(new CustomEvent('ambiencechange',{detail:{playing:!paused}}));
  }
  function bind(el){
    el.addEventListener('click',event=>{
      const button=event.target.closest('[data-am]');if(!button)return;
      const {am,val}=button.dataset;
      if(am==='play')paused?play():pause();
      if(am==='open')open();
      if(am==='close')dialog.close();
      if(am==='layer')toggle(val);
      if(am==='track')choose(library.find(t=>t.id===val));
      if(am==='remove')remove(val);
      if(am==='browse')el.querySelector('input[type=file]').click();
    });
    el.addEventListener('input',event=>{
      const input=event.target,id=input.dataset.amVolume;if(!id)return;
      volume[id]=Number(input.value);mixVolumes();save();
      for(const other of document.querySelectorAll('[data-am-panel]')){
        other.querySelector('[data-am-level]').textContent=fa(volume.master)+'٪';
        const control=other.querySelector('[data-am-volume="'+id+'"]');if(control&&control!==input)control.value=volume[id];
      }
    });
  }
  function open(){
    if(dialog?.open)return;
    const el=dialog=document.createElement('dialog');el.className='am-dialog';el.dir='rtl';el.setAttribute('aria-label','صداهای تمرکز');el.dataset.amPanel='';
    el.innerHTML=`<div class="am-head"><h2>${icon('headphones',21)}صداهای تمرکز</h2>${action('close','بستن','x')}</div>${player()}
      <p class="am-help">روی هر صدا بزن تا به ترکیب اضافه یا از اون حذف بشه.</p>
      <div class="am-layers">${ids.map(id=>{
        const [name,symbol,color]=tracks[id];
        return `<div style="--am-tone:${color}"><button type="button" data-am="layer" data-val="${id}">${icon(symbol,21)}${name}<i>${icon('check',13)}</i></button>${slider(id,'بلندی صدای '+name)}</div>`;
      }).join('')}</div>
      <h3>آهنگ‌های من</h3>
      <div class="am-song-level" hidden><span>صدای آهنگ</span>${slider('song','بلندی آهنگ شخصی')}</div>
      <div class="am-songs"></div>
      <form class="am-add"><input type="url" dir="ltr" inputmode="url" placeholder="https://…/music.mp3" maxlength="4096" aria-label="لینک مستقیم آهنگ" required>${action('browse','انتخاب فایل صوتی','upload','icon-btn soft-btn')}<button class="icon-btn soft-btn" type="submit" title="افزودن لینک" aria-label="افزودن لینک">${icon('plus',19)}</button><input hidden type="file" accept="audio/*"></form>
        <small class="am-help">لینک مستقیم HTTPS یا فایل صوتی انتخاب کن. برای انتقال فایل، گزینهٔ پیوست‌ها را در حساب ابری فعال کن.</small>
      <p class="am-error" role="alert"></p>`;
    const link=el.querySelector('[type=url]'),file=el.querySelector('[type=file]');
    el.querySelector('form').onsubmit=event=>{
      event.preventDefault();
      const url=link.value.trim();
      if(!validLink(url)){error='لینک مستقیم صوتی باید با https:// شروع بشه.';refresh();return;}
      const parsed=new URL(url);
      let name=parsed.pathname.split('/').pop()||parsed.hostname;
      try{name=decodeURIComponent(name);}catch{}
      let track=library.find(t=>t.url===url);
      if(!track){track={id:createId(),url,name};library.unshift(track);}
      if(chosen===track)play();else choose(track);
      link.value='';
    };
    file.onchange=()=>{addFile(file.files?.[0]);file.value='';};
    el.onclose=()=>{el.remove();if(dialog===el)dialog=null;};
    bind(el);document.body.append(el);refresh();el.showModal();
  }
  function mount(host){
    if(!host)return;
    host.innerHTML=`<section class="am-compact card" data-am-panel dir="rtl">${player()}<button type="button" class="btn subtle" data-am="open" aria-label="انتخاب صدا">${icon('sliders-horizontal',18)}<span>انتخاب صدا</span></button><p class="am-error" role="alert"></p></section>`;
    bind(host.firstElementChild);refresh();
  }
  window.Ambience={mount,open,playing:()=>!paused,fileAction};
})();
