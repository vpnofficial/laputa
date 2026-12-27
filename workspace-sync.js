// The same local formats power the standalone copy and the signed-in workspace.
(() => {
  'use strict';
  const keys = {planner:'planner24.main.v1', maps:'mindmaps.v1', calendar:'planner24.schedule.v1',
    notes:'planner24.notes.v2', finance:'planner24.finance.v1', focus:'planner.focus.v1', ambience:'planner24.ambience.v1'};
  const invalid=()=>{throw Error('اطلاعات این نسخه معتبر نیست. داده‌های دستگاه تغییر نکردند.');};
  const list=(v,test)=>Array.isArray(v)&&v.every(x=>x&&typeof x==='object'&&test(x));
  const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
  const item=x=>id(x.id)&&typeof x.title==='string';
  const date=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&dayKey(localDate(d))===d;
  const validMap=m=>{
    if(!id(m.id)||!Array.isArray(m.nodes)||m.nodes[0]?.id!==0||m.nodes[0].parent!==null)return false;
    const known=new Set([0]), parents=new Map();
    for(const n of m.nodes){
      if(!Number.isSafeInteger(n?.id)||parents.has(n.id)||!Number.isInteger(n.color)||n.color<0||n.color>5||typeof n.label!=='string'||!Number.isFinite(n.x)||!Number.isFinite(n.y))return false;
      parents.set(n.id,n.parent);
    }
    for(const key of parents.keys()){
      const path=new Set();let p=key;
      while(!known.has(p)){
        if(path.has(p)||!parents.has(p))return false;
        path.add(p);p=parents.get(p);
      }
      for(const entry of path)known.add(entry);
    }
    return true;
  };
  function validate(v){
    const p=v?.planner;
    if(v?.version!==1||!p||typeof p.name!=='string'||!['light','dark'].includes(p.theme)||!list(p.categories,item)||
       !list(p.tasks,x=>item(x)&&date(x.date)&&(!x.due||date(x.due))&&list(x.subtasks??[],item))||
       !list(p.habits,x=>item(x)&&Array.isArray(x.dates)&&x.dates.every(date))||
       !list(p.projects??[],x=>item(x)&&(!x.deadline||date(x.deadline))))invalid();
    if('maps' in v&&(!v.maps?.maps?.length||!list(v.maps.maps,validMap)))invalid();
    if('calendar' in v&&!list(v.calendar,x=>item(x)&&date(x.date)&&Number.isInteger(x.start)&&Number.isInteger(x.end)&&x.start>=0&&x.start<x.end&&x.end<=1440))invalid();
    if('notes' in v&&!list(v.notes,x=>item(x)&&Array.isArray(x.media)&&list(x.media,m=>m.kind==='local'?v.mediaIncluded===true&&id(m.key):typeof m.url==='string')))invalid();
    if('finance' in v&&!['rows','loans','goals'].every(k=>list(v.finance?.[k],x=>item(x)&&date(x.date)&&Number.isSafeInteger(x.amount)&&x.amount>0)))invalid();
    if('focus' in v){
      const f=v.focus;
      if(!['focus','short','long','timer','watch'].includes(f?.mode)||!Number.isFinite(f.elapsed)||!Number.isFinite(f.duration)||
        !(f.started===null||Number.isFinite(f.started))||!Array.isArray(f.laps)||!f.laps.every(Number.isFinite)||
        !['timer','goal','short','long','focus'].every(k=>Number.isFinite(f.options?.[k])&&f.options[k]>0)||
        !list(f.log,l=>Number.isFinite(l.time)&&Number.isFinite(l.minutes)))invalid();
    }
    if('ambience' in v&&!list(v.ambience?.library,t=>id(t.id)&&typeof t.name==='string'&&(t.file?v.mediaIncluded===true:typeof t.url==='string')))invalid();
    if(new Blob([JSON.stringify(v)]).size>4500000)throw Error('حجم داده‌های متنی از سقف ۴٫۵ مگابایت بیشتر است.');
  }
  function capture({finance=false,media=false}={}){
    const doc={version:1,mediaIncluded:media};
    for(const [name,key] of Object.entries(keys)){
      if(name==='finance'&&!finance)continue;
      const value=JSON.parse(localStorage.getItem(key));
      if(value==null)continue;
      if(name==='planner')delete value.notes;
      if(name==='notes'&&!media)for(const n of value)n.media=n.media.filter(m=>m.kind!=='local');
      if(name==='ambience'&&!media){
        value.library=value.library.filter(t=>!t.file);
        if(!value.library.some(t=>t.id===value.chosen))delete value.chosen;
      }
      doc[name]=value;
    }
    if(!doc.planner||!stored)throw Error('ذخیره روی دستگاه در دسترس نیست.');
    validate(doc);return doc;
  }
  // Keep local-only attachments if the incoming document has no copy of them.
  function retainFiles(section,value,previous){
    if(section==='notes')for(const old of previous||[]){
      const photos=old.media?.filter(m=>m.kind==='local');if(!photos?.length)continue;
      const match=value.find(n=>n.id===old.id);
      if(!match)value.push(old);
      else for(const photo of photos)if(!match.media.some(m=>m.key===photo.key))match.media.push(photo);
    }
    if(section==='ambience')for(const track of previous?.library||[]){
      if(track.file&&!value.library.some(t=>t.id===track.id))value.library.push(track);
    }
  }
  function restore(doc){
    validate(doc);
    const before=new Map();
    try{
      for(const [name,key] of Object.entries(keys)){
        if(!Object.hasOwn(doc,name))continue;
        const prev=localStorage.getItem(key);before.set(key,prev);
        retainFiles(name,doc[name],JSON.parse(prev));
        localStorage.setItem(key,JSON.stringify(doc[name]));
      }
    }catch(error){
      for(const key of before.keys())localStorage.removeItem(key);
      for(const [key,prev] of before)if(prev!==null)localStorage.setItem(key,prev);
      throw error;
    }
  }
  window.PlannerWorkspace={capture,validate,restore};
})();
