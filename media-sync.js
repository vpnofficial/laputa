// Storage transfers run only on an explicit cloud action. Links never enter this pipeline.
(() => {
  'use strict';
  const bucket='planner24-media', max=25*1024*1024;
  const pending=new WeakMap();
  const invalid=()=>{throw Error('پیوست نسخهٔ ابری معتبر نیست.');};
  function storage(client,userId){
    if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(userId))invalid();
    return client.storage.from(bucket);
  }
  function *files(snapshot){
    for(const note of snapshot?.notes||[])for(const item of note.media||[]){
      if(item.kind==='local')yield {item,kind:'photo',key:'key',store:window.Notes.photos};
    }
    for(const item of snapshot?.ambience?.library||[]){
      if(item.file)yield {item,kind:'audio',key:'id',store:window.Ambience.fileAction};
    }
  }
  function reference(userId,kind,path){
    const match=typeof path==='string'&&/^([0-9a-f-]{36})\/(photo|audio)-([a-f0-9]{64})-[a-f0-9]{32}$/.exec(path);
    if(!match||match[1]!==userId||match[2]!==kind)invalid();
    return match[3];
  }
  function paths(userId,payload){
    const result=new Set();
    for(const {item,kind} of files(payload)){
      if(item.storage){reference(userId,kind,item.storage);result.add(item.storage);}
    }
    return result;
  }
  const id=()=>crypto.randomUUID().replaceAll('-','');
  async function hash(blob,kind){
    if(!(blob instanceof Blob)||!blob.size)throw Error('یکی از پیوست‌ها در این دستگاه پیدا نشد.');
    if(blob.size>max)throw Error('حجم هر پیوست برای ذخیرهٔ ابری حداکثر ۲۵ مگابایت است.');
    if(!(kind==='photo'?/^image\/(jpeg|png|webp|gif|avif)$/:/^audio\/[\w.+-]+$/).test(blob.type)){
      throw Error('نوع فایل برای ذخیرهٔ ابری مناسب نیست. عکس یا فایل صوتی معتبر انتخاب کن.');
    }
    if(!crypto.subtle)throw Error('برای انتقال پیوست‌ها، برنامه را با HTTPS یا روی همین رایانه باز کن.');
    const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function remove(store,objects){
    for(let i=0;i<objects.length;i+=100){
      const {error}=await store.remove(objects.slice(i,i+100));
      if(error)throw Error('حذف پیوست‌های قبلی کامل نشد. اتصال به فضای ذخیره‌سازی را بررسی کن.');
    }
  }
  async function discard(client,userId,payload){
    const batch=pending.get(payload);
    if(!batch||batch.userId!==userId)return;
    await remove(storage(client,userId),batch.objects);
    pending.delete(payload);
  }
  // Run only after a successful revision-checked replacement or deletion. Never sweep
  // the whole bucket: another device may be uploading its next version right now.
  async function cleanup(client,userId,previous,current){
    pending.delete(current);
    const keep=paths(userId,current);
    const obsolete=[...paths(userId,previous)].filter(path=>!keep.has(path));
    if(obsolete.length)await remove(storage(client,userId),obsolete);
  }
  async function upload(client,userId,payload,previous){
    const store=storage(client,userId), seen=new Map(), reusable=new Map(), objects=[];
    for(const {item,kind} of files(previous)){
      if(item.storage)reusable.set(kind+reference(userId,kind,item.storage),item.storage);
    }
    pending.set(payload,{userId,objects});
    try{
      for(const {item,kind,key,store:local} of files(payload)){
        const source=item[key];
        if(typeof source!=='string'||!/^[-\w]{1,128}$/.test(source))invalid();
        if(!seen.has(kind+source)){
          const blob=await local('get',source), digest=await hash(blob,kind);
          let path=reusable.get(kind+digest);
          if(!path){
            // Independent concurrent uploads of identical bytes must not share a new object.
            path=userId+'/'+kind+'-'+digest+'-'+id();
            const {error}=await store.upload(path,blob,{contentType:blob.type,upsert:false});
            if(error)throw Error('ارسال پیوست انجام نشد. اتصال و فضای ذخیره‌سازی حساب را بررسی کن.');
            objects.push(path);reusable.set(kind+digest,path);
          }
          seen.set(kind+source,path);
        }
        item.storage=seen.get(kind+source);
      }
      return payload;
    }catch(error){
      await discard(client,userId,payload).catch(()=>{});
      throw error;
    }
  }
  async function download(client,userId,payload){
    const store=storage(client,userId), cache=new Map(), created=[];
    const selected=payload.ambience?.chosen;
    try{
      for(const {item,kind,key,store:local} of files(payload)){
        const source=item[key], digest=reference(userId,kind,item.storage);
        if(typeof source!=='string'||!/^[-\w]{1,128}$/.test(source))invalid();
        const identity=kind+':'+source;
        if(!cache.has(identity)){
          const existing=await local('get',source);
          let target=source;
          if(!existing||await hash(existing,kind).catch(()=>null)!==digest){
            const {data,error}=await store.download(item.storage);
            if(error)throw Error('دریافت پیوست کامل نشد. نسخهٔ فعلی دستگاه تغییر نکرد.');
            if(await hash(data,kind)!==digest)invalid();
            if(existing)target=id();
            // add() refuses to overwrite, even if another tab wrote this key after get().
            await local('add',target,data);created.push([local,target]);
          }
          cache.set(identity,{digest,target});
        }
        const restored=cache.get(identity);
        if(restored.digest!==digest)invalid();
        item[key]=restored.target;
        if(kind==='audio'&&selected===source)payload.ambience.chosen=restored.target;
        delete item.storage;
      }
      return payload;
    }catch(error){
      await Promise.allSettled(created.map(([local,key])=>local('delete',key)));
      throw error;
    }
  }
  window.PlannerMedia={upload,download,cleanup,discard};
})();
