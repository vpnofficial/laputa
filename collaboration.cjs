'use strict';
// One server process owns one private JSON store. Do not expose its directory as static assets.
const fs = require('node:fs');
const path = require('node:path');
const {randomBytes, timingSafeEqual, scrypt, createHash} = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const uid = () => randomBytes(12).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const passwordHash = (password, salt) => derive(password,salt,64,{N:32768,r:8,p:2,maxmem:64*1024*1024});
const day = 86400000;
const stageList = ['todo','doing','done'];
const createStore = () => ({users:[],sessions:[],requests:[],posts:[],rooms:[]});
const publicUser = u => ({id:u.id,username:u.username,name:u.name});
class UserError extends Error {
  constructor(message, status=400) { super(message); this.status=status; }
}
function requireValue(test, message='اطلاعات واردشده معتبر نیست.', status=400) {
  if(!test) throw new UserError(message,status);
}
function text(value, limit, optional=false) {
  requireValue(typeof value==='string'||(optional&&value==null));
  const result = (value||'').trim().replace(/[\x00-\x08\x0B-\x1F\x7F\u202a-\u202e\u2066-\u2069]/g,'');
  requireValue((optional||result.length)&&result.length<=limit,'متن را بررسی کن. طول یا محتوای آن معتبر نیست.');
  return result;
}
function username(input) {
  const s = text(input,30).replace(/^@/,'').toLowerCase();
  requireValue(/^[a-z0-9_]{3,24}$/.test(s),'شناسه باید ۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط داشته باشه.');
  return s;
}
function date(input) {
  if(!input) return '';
  requireValue(typeof input==='string' && /^\d{4}-\d\d-\d\d$/.test(input) && Number.isFinite(Date.parse(input)) && new Date(input).toISOString().slice(0,10)===input,'تاریخ معتبر نیست.');
  return input;
}
function newTask(o) {
  requireValue(o && typeof o==='object');
  return {id:uid(),title:text(o.title,160),due:date(o.due),status:stageList.includes(o.status)?o.status:'todo',assignee:''};
}
async function body(req) {
  requireValue(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''),'نوع درخواست مجاز نیست.',415);
  const parts=[];
  let bytes=0;
  for await(const chunk of req){
    bytes+=chunk.length;
    requireValue(bytes<=65536,'حجم درخواست زیاد است.',413);
    parts.push(chunk);
  }
  let data;
  try { data=JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw new UserError('ساختار درخواست معتبر نیست.'); }
  requireValue(data&&typeof data==='object'&&!Array.isArray(data));
  return data;
}
function createHandler(file=path.join(__dirname,'.data','collaboration.json'),verifySupabase) {
  let db;
  let hashing=0;
  const limits=new Map();
  function rate(key, maximum, span=60000) {
    const now=Date.now();
    if(limits.size>1500) for(const [k,rec] of limits) if(rec.until<now)limits.delete(k);
    let record=limits.get(key);
    if(!record||record.until<now){ record={until:now+span,count:0}; limits.set(key,record); }
    requireValue(++record.count<=maximum,'درخواست‌های زیادی ثبت شده. کمی بعد دوباره تلاش کن.',429);
  }
  function load() {
    if(db)return;
    if(file&&fs.existsSync(file))db=JSON.parse(fs.readFileSync(file,'utf8'));
    else db=createStore();
  }
  function persist(){
    db.sessions=db.sessions.filter(s=>s.until>Date.now());
    if(!file)return;
    const tmp=file+'.tmp';
    try {
      fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
      fs.writeFileSync(tmp,JSON.stringify(db),{mode:0o600});
      fs.renameSync(tmp,file);
    } catch (err) { db=null; throw err; }
  }
  const findUser=id=>db.users.find(u=>u.id===id);
  const presentRoom = (room, invited=false) => {
    const {id,title,kind,owner,deadline,created,minutes}=room;
    const summary={id,title,kind,owner:publicUser(findUser(owner)),deadline,created,minutes};
    if(invited)return summary;
    return {...summary,members:room.members.map(id=>publicUser(findUser(id))),
      pending:room.pending.map(id=>publicUser(findUser(id))),
      tasks:room.tasks,remaining:room.remaining,started:room.started,updated:room.updated};
  };
  function snapshot(user) {
    if(!user)return {user:null};
    const id=user.id;
    const people=ids=>ids.map(id=>publicUser(findUser(id)));
    return {
      user:publicUser(user), friends:people(user.friends),
      incoming:people(db.requests.filter(r=>r.to===id).map(r=>r.from)),
      sent:people(db.requests.filter(r=>r.from===id).map(r=>r.to)),
      posts:db.posts.filter(p=>p.author===id||user.friends.includes(p.author)).slice(0,100).map(p=>({
        id:p.id,author:publicUser(findUser(p.author)),message:p.message,time:p.time,
        likes:p.likes.length,liked:p.likes.includes(id)
      })),
      invites:db.rooms.filter(r=>r.pending.includes(id)).map(r=>presentRoom(r,true)),
      rooms:db.rooms.filter(r=>r.members.includes(id)).map(r=>presentRoom(r))
    };
  }
  function removeMember(room,id){
    room.members=room.members.filter(m=>m!==id);
    room.pending=room.pending.filter(m=>m!==id);
    room.tasks?.forEach(t=>{if(t.assignee===id)t.assignee='';});
    room.updated=Date.now();
  }
  function mutate(user,action,b) {
    const me=user.id;
    let roomId;
    if(['request','accept','decline','withdraw','remove'].includes(action)){
      const target=findUser(b.id);
      requireValue(target&&target!==user,'کاربر پیدا نشد.',404);
      const from=action==='request'||action==='withdraw'?me:target.id;
      const to=from===me?target.id:me;
      const req=db.requests.find(r=>r.from===from&&r.to===to);
      if(action==='remove'){
        requireValue(user.friends.includes(target.id));
        user.friends=user.friends.filter(id=>id!==target.id);
        target.friends=target.friends.filter(id=>id!==me);
        for(const r of db.rooms){
          if(r.owner===me) removeMember(r,target.id);
          if(r.owner===target.id) removeMember(r,me);
        }
      }else if(action==='request'){
        requireValue(!user.friends.includes(target.id)&&!req&&!db.requests.some(r=>r.from===to&&r.to===from),'درخواست ثبت شده یا قبلاً دوست شده‌اید.');
        requireValue(db.requests.filter(r=>r.from===me).length<60,'تعداد درخواست‌های باز به حد مجاز رسیده.');
        db.requests.push({from,to});
      }else{
        requireValue(req,'این درخواست دیگر فعال نیست.',404);
        if(action==='accept'){
          requireValue(target.friends.length<200 && user.friends.length<200,'تعداد دوستان به حد مجاز رسیده.');
          user.friends.push(target.id);
          target.friends.push(me);
        }
        db.requests=db.requests.filter(x=>x!==req);
      }
    }else if(action==='post'){
      const message=text(b.message,560);
      requireValue([...message].length<=280,'حداکثر ۲۸۰ نویسه بنویس.');
      requireValue(db.posts.filter(p=>p.author===me).length<500,'برای نوشتن پست جدید، یکی از پست‌های قبلی را حذف کن.');
      db.posts.unshift({id:uid(),author:me,message,time:Date.now(),likes:[]});
    }else if(['like','delete-post'].includes(action)){
      const post=db.posts.find(p=>p.id===b.id&&(p.author===me||user.friends.includes(p.author)));
      requireValue(post,'این نوشته در دسترس نیست.',404);
      if(action==='like')post.likes=post.likes.includes(me)?post.likes.filter(uid=>uid!==me):[...post.likes,me];
      else {
        requireValue(post.author===me,'فقط نویسنده می‌تونه این پست رو حذف کنه.',403);
        db.posts=db.posts.filter(p=>p!==post);
      }
    }else if(action==='invite'){
      requireValue(Array.isArray(b.guests)&&b.guests.length>0&&b.guests.length<=15 && b.guests.every(id=>user.friends.includes(id)),'حداقل یک دوست رو انتخاب کن.');
      const guests=[...new Set(b.guests)];
      const now=Date.now();
      if(b.room){
        const r=db.rooms.find(room=>room.id===b.room&&room.owner===me);
        requireValue(r,'اتاق در دسترس نیست.',404);
        const pending=[...new Set([...r.pending,...guests.filter(id=>!r.members.includes(id))])];
        requireValue(r.members.length+pending.length<=16,'هر گروه حداکثر ۱۶ عضو داره.');
        r.pending=pending;r.updated=now;roomId=r.id;
      }else {
        requireValue(db.rooms.filter(r=>r.owner===me).length<40,'برای ساخت گروه تازه، یکی از گروه‌های قبلی رو ببند.');
        requireValue(['focus','project'].includes(b.kind));
        const r={id:uid(),title:text(b.title,110),kind:b.kind,owner:me,members:[me],pending:guests,created:now,updated:now};
        if(b.kind==='focus'){
          requireValue(Number.isInteger(b.minutes)&&b.minutes>0&&b.minutes<=180,'زمان جلسه باید بین ۱ تا ۱۸۰ دقیقه باشه.');
          r.minutes=b.minutes;r.remaining=b.minutes*60000;r.started=null;
        }else {
          requireValue(Array.isArray(b.tasks)&&b.tasks.length<=120,'در هر پروژه حداکثر ۱۲۰ کار می‌تونی داشته باشی.');
          r.deadline=date(b.deadline);r.tasks=b.tasks.map(newTask);
        }
        db.rooms.unshift(r);roomId=r.id;
      }
    }else{
      const r=db.rooms.find(room=>room.id===b.room);
      requireValue(r,'گروه در دسترس نیست.',404);
      if(action==='join'||action==='dismiss'){
        requireValue(r.pending.includes(me)&&user.friends.includes(r.owner),'دعوت فعال نیست.',403);
        r.pending=r.pending.filter(id=>id!==me);
        if(action==='join'){r.members.push(me);roomId=r.id;}
      }else{
        requireValue(r.members.includes(me),'به این گروه دسترسی نداری.',403);
        if(action==='leave'){
          if(r.owner===me)db.rooms=db.rooms.filter(room=>room!==r);
          else removeMember(r,me);
        }else if(action==='kick'){
          requireValue(r.owner===me&&b.id!==me&&(r.pending.includes(b.id)||r.members.includes(b.id)),'دسترسی نداری.',403);
          removeMember(r,b.id);
        }else if(action==='clock'){
          requireValue(r.kind==='focus'&&r.owner===me,'فقط میزبان می‌تونه تایمر رو کنترل کنه.',403);
          const now=Date.now();
          const left=r.started===null?r.remaining:Math.max(0,r.remaining-(now-r.started));
          if(b.command==='start'){
            requireValue(r.members.length>=2,'یک نفر دیگه باید دعوت رو بپذیره.');
            requireValue(r.started===null||left===0,'جلسه شروع شده.');
            r.remaining=left||r.minutes*60000;r.started=now;
          }else if(b.command==='pause'){
            requireValue(r.started!==null,'تایمر در حال اجرا نیست.');
            r.remaining=left;r.started=null;
          }else if(b.command==='reset'){ r.started=null;r.remaining=r.minutes*60000; }
          else throw new UserError('عملیات نامعتبر است.');
        }else if(action==='deadline'){
          requireValue(r.kind==='project'&&r.owner===me,'فقط مالک می‌تونه مهلت پروژه رو تغییر بده.',403);
          r.deadline=date(b.deadline);
        }else if(action==='add-task'){
          requireValue(r.kind==='project'&&r.tasks.length<120,'برای این پروژه امکان افزودن کار نیست.');
          r.tasks.push(newTask(b.task));
        }else if(action==='change-task'||action==='delete-task'){
          const t=r.tasks?.find(t=>t.id===b.id);
          requireValue(t,'کار در دسترس نیست.',404);
          if(action==='delete-task'){
            requireValue(r.owner===me,'فقط مالک می‌تونه کار رو حذف کنه.',403);
            r.tasks=r.tasks.filter(x=>x!==t);
          }else{
            if(b.assignee!==undefined)requireValue(b.assignee===''||r.members.includes(b.assignee));
            if(b.status!==undefined)requireValue(stageList.includes(b.status));
            const label=b.title===undefined?t.title:text(b.title,160);
            if(b.due!==undefined)t.due=date(b.due);
            t.title=label;
            if(b.status!==undefined)t.status=b.status;
            if(b.assignee!==undefined)t.assignee=b.assignee;
          }
        }else throw new UserError('مسیر شناخته نشد.',404);
      }
      r.updated=Date.now();
    }
    return roomId;
  }

  return async function handle(req,res) {
    const send=(data,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify({...data,serverTime:Date.now()}));
    };
    try {
      const action=req.url.split('?')[0].slice('/api/social/'.length);
      const remote=req.socket.remoteAddress||'local';
      const origin=req.headers.origin;
      if(origin){
        requireValue(origin==='http://'+req.headers.host || origin==='https://'+req.headers.host,'مبدأ درخواست مجاز نیست.',403);
      }
      requireValue(!req.headers['sec-fetch-site']||['same-origin','none'].includes(req.headers['sec-fetch-site']),'مبدأ درخواست مجاز نیست.',403);
      requireValue(req.method===(action==='state'?'GET':'POST'),'روش درخواست معتبر نیست.',405);
      rate(remote,400,60000);
      if(action!=='state')rate('write:'+remote,150,60000);
      const b=action==='state'?{}:await body(req);
      load();
      const cookie=(req.headers.cookie||'').match(/(?:^|;\s*)planner24_sid=([0-9a-f]{64})(?:;|$)/)?.[1];
      const sid=cookie?digest(cookie):'';
      const session=db.sessions.find(s=>s.key===sid&&s.until>Date.now());
      let user=session&&findUser(session.user);
      const setCookie=(value,age)=>res.setHeader('Set-Cookie',`planner24_sid=${value}; Max-Age=${age}; Path=/api/social; HttpOnly; SameSite=Strict${req.socket.encrypted?'; Secure':''}`);
      if(action==='state')return send(snapshot(user));
      if(action==='logout'){
        if(session){db.sessions=db.sessions.filter(s=>s!==session);persist();}
        setCookie('',0);return send({user:null});
      }
      function signIn(account){
        const token=randomBytes(32).toString('hex');
        db.sessions=db.sessions.filter(s=>s.key!==sid);
        const old=db.sessions.filter(s=>s.user===account.id).slice(0,-7);
        db.sessions=db.sessions.filter(s=>!old.includes(s));
        db.sessions.push({key:digest(token),user:account.id,until:Date.now()+14*day});
        persist();setCookie(token,14*86400);return send(snapshot(account));
      }
      if(action==='supabase'){
        rate('identity:'+remote,20,60000);
        requireValue(typeof verifySupabase==='function','ورود با سوپابیس روی این سرور فعال نیست.',503);
        const bearer=/^Bearer ([^\s]+)$/i.exec(req.headers.authorization||'');
        const invalid='ورود با سوپابیس تأیید نشد. دوباره وارد حساب شو.';
        requireValue(bearer,invalid,401);
        let subject;
        try { subject=await verifySupabase(bearer[1]); }
        catch { throw new UserError(invalid,401); }
        requireValue(typeof subject==='string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(subject),invalid,401);
        const supabaseId=subject.toLowerCase();
        // Only a verified account ID identifies a returning user. Handles are public labels.
        load();
        const account=db.users.find(u=>u.supabaseId===supabaseId);
        if(account)return signIn(account);
        if(!b.username||!b.name)return send({needsProfile:true});
        const handle=username(b.username),name=text(b.name,40);
        requireValue(!db.users.some(u=>u.username===handle),'این شناسه قبلاً ثبت شده.',409);
        requireValue(db.users.length<500,'ظرفیت این سرور تکمیل است.',409);
        const profile={id:uid(),username:handle,name,supabaseId,friends:[]};
        db.users.push(profile);
        return signIn(profile);
      }
      if(action==='register'||action==='login'){
        rate('identity:'+remote,20,60000);
        requireValue(hashing<3,'سرور مشغوله. چند ثانیه دیگه تلاش کن.',429);
        const handle=username(b.username);
        requireValue(typeof b.password==='string' && b.password.length>=8 && b.password.length<=120,'رمز باید ۸ تا ۱۲۰ نویسه داشته باشه.');
        const existing=db.users.find(u=>u.username===handle);
        const salt=existing?.salt||randomBytes(16).toString('hex');
        let result;
        hashing++;
        try { result=await passwordHash(b.password,salt); } finally { hashing--; }
        load();
        if(action==='register'){
          const name=text(b.name,40);
          requireValue(!db.users.some(u=>u.username===handle),'این شناسه قبلاً ثبت شده.',409);
          requireValue(db.users.length<500,'ظرفیت این سرور تکمیل است.',409);
          user={id:uid(),username:handle,name,salt,hash:result.toString('hex'),friends:[]};
          db.users.push(user);
        }else{
          requireValue(existing&&!existing.supabaseId&&typeof existing.hash==='string'&&timingSafeEqual(result,Buffer.from(existing.hash,'hex')),'شناسه یا رمز درست نیست.',401);
          user=findUser(existing.id);
        }
        return signIn(user);
      }
      requireValue(user,'برای ادامه دوباره وارد حساب شو.',401);
      if(action==='search'){
        rate('search:'+remote,40);
        const handle=username(b.username);
        const result=db.users.find(u=>u.username===handle);
        return send({found:result?publicUser(result):null});
      }
      const roomId=mutate(user,action,b);
      persist();send({...snapshot(user),roomId});
    }catch(err){
      if(err instanceof UserError)return send({error:err.message},err.status);
      send({error:'سرور نتونست این درخواست رو ذخیره یا پردازش کنه.'},500);
    }
  };
}
module.exports={handle:createHandler(),createHandler};
