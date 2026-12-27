'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {database}=require('./helpers/database.cjs');
const owner='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
const name=owner+'/photo-'+'a'.repeat(64)+'-'+'b'.repeat(32);

test('Media policies isolate each owner, even with another permissive policy',async t=>{
  const db=await database(); t.after(()=>db.close());
  const query=(sql,params)=>db.query(sql,params).then(result=>result.rows);
  const put=path=>query("insert into storage.objects values ('planner24-media',$1)",[path]);
  const view=()=>query("select name from storage.objects where bucket_id='planner24-media'");
  assert.deepEqual(await query("select public from storage.buckets where id='planner24-media'"),[{public:false}]);
  await db.exec("set role authenticated; set request.jwt.claim.sub = '"+owner+"'");
  await put(name);
  await assert.rejects(put(owner+'/../invalid'),{code:'42501'});
  assert.deepEqual(await view(),[{name}]);
  await db.exec("reset role; create policy permissive_test on storage.objects for all using (true); grant update on storage.objects to authenticated; set role authenticated;");
  assert.deepEqual(await query('update storage.objects set name=name returning name'),[]);
  await db.exec("set request.jwt.claim.sub = '"+other+"'");
  assert.deepEqual(await view(),[]);
  await assert.rejects(put(name),{code:'42501'});
  assert.deepEqual(await query('delete from storage.objects returning name'),[]);
  await db.exec("set request.jwt.claim.sub = '"+owner+"'");
  assert.deepEqual(await query('delete from storage.objects returning name'),[{name}]);
});

function device(){
  const images=new Map(),audio=new Map(),objects=new Map();
  const local=files=>async(op,id,data)=>{
    if(op==='get')return files.get(id);
    if(op==='delete')return files.delete(id);
    assert.equal(op,'add');assert(!files.has(id));files.set(id,data);
  };
  const client={storage:{from(bucket){
    assert.equal(bucket,'planner24-media');
    return {
      async upload(path,data,options){
        assert.equal(options.upsert,false);assert(!objects.has(path));assert(path.startsWith(owner+'/'));
        objects.set(path,data);return {};
      },
      async download(path){return objects.has(path)?{data:objects.get(path)}:{error:'missing'};},
      async remove(paths){for(const path of paths)objects.delete(path);return {};}
    };
  }}};
  global.window={Notes:{photos:local(images)},Ambience:{fileAction:local(audio)}};
  delete require.cache[require.resolve('../media-sync.js')];require('../media-sync.js');
  images.set('p',new Blob(['image'],{type:'image/png'}));audio.set('a',new Blob(['music'],{type:'audio/mpeg'}));
  const snapshot=()=>({
    notes:[{media:[{kind:'local',key:'p'},{kind:'image',url:'https://example.org/image.png'}]},{media:[{kind:'local',key:'p'}]}],
    ambience:{chosen:'a',library:[{id:'a',file:true},{id:'b',url:'https://example.org/song.mp3'}]}
  });
  return {api:window.PlannerMedia,images,audio,objects,client,snapshot};
}
test('Media snapshots reuse immutable objects, skip links and protect device files',async()=>{
  const {api,images,audio,objects,client,snapshot}=device();
  const first=await api.upload(client,owner,snapshot());
  const second=await api.upload(client,owner,snapshot(),first);
  assert.equal(objects.size,2);
  assert.deepEqual(first,second);
  assert.equal(first.notes[0].media[1].storage,undefined);
  assert.equal(first.ambience.library[1].storage,undefined);
  await api.cleanup(client,owner,first,second);
  const original=new Blob(['do not overwrite'],{type:'audio/mpeg'});
  audio.set('a',original);images.clear();
  const restored=await api.download(client,owner,structuredClone(second));
  assert.deepEqual(restored.notes,snapshot().notes);
  assert.equal(await images.get('p').text(),'image');
  assert.equal(audio.get('a'),original);
  assert.equal(await audio.get(restored.ambience.chosen).text(),'music');
  assert.equal(restored.ambience.chosen,restored.ambience.library[0].id);
  await api.cleanup(client,owner,second,{notes:second.notes});
  assert.equal(objects.size,1);
  await api.cleanup(client,owner,second);
  assert.equal(objects.size,0);
});
test('Failed transfers clean up their own writes and reject another account’s references',async()=>{
  const {api,images,audio,objects,client,snapshot}=device();
  const first=await api.upload(client,owner,snapshot());
  const competing=await api.upload(client,owner,snapshot());
  await api.discard(client,owner,competing);
  assert.equal(objects.size,2);
  await assert.rejects(api.download(client,other,structuredClone(first)));
  images.clear();audio.clear();
  objects.delete(first.ambience.library[0].storage);
  await assert.rejects(api.download(client,owner,structuredClone(first)));
  assert.equal(images.size,0);
  assert.equal(audio.size,0);
  images.set('p',new Blob(['new'],{type:'image/png'}));
  await assert.rejects(api.upload(client,owner,snapshot(),first));
  assert.equal(objects.size,1);
});
