// Local fallback and public browser configuration. Supabase authenticates cloud requests directly.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
for(const filename of ['.env.local','.env']){
 const full=path.join(__dirname,filename);
 if(fs.existsSync(full))process.loadEnvFile(full);
}
const cloudUrl=process.env.NEXT_PUBLIC_SUPABASE_URL||'';
const publishable=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
const cloudEnabled=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cloudUrl)&&/^sb_publishable_[\w-]+$/.test(publishable);
async function verifySupabase(token){
 const res=await fetch(cloudUrl+'/auth/v1/user',{
   headers:{apikey:publishable,Authorization:'Bearer '+token},signal:AbortSignal.timeout(9000),redirect:'error'
 });
 if(!res.ok)throw Error('Supabase sign-in failed');
 return (await res.json()).id;
}
const social=require('./collaboration.cjs').createHandler(undefined,cloudEnabled?verifySupabase:undefined);
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.webm':'video/webm','.webp':'image/webp','.png':'image/png'};
const port = Number(process.env.PORT || 4124);
const site = http.createServer((req,res)=>{
 const url = req.url.split('?')[0];
 if(url==='/api/cloud/config'){
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
   res.end(JSON.stringify(cloudEnabled?{url:cloudUrl,publishable}:{}));return;
 }
 if(url==='/vendor/supabase.js'&&cloudEnabled){
   fs.readFile(path.join(__dirname,'node_modules/@supabase/supabase-js/dist/umd/supabase.js'),(err,js)=>{
     if(err){res.writeHead(503).end();return;}
     res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-cache'});res.end(js);
   });return;
 }
 if(url.startsWith('/api/social/'))return social(req,res);
 if(url==='/api/calendar/config'){
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
   res.end(JSON.stringify({clientId:process.env.GOOGLE_CLIENT_ID||''}));return;
 }
 const file = url==='/' ? 'index.html' : url.slice(1);
 if(!/^(?:index\.html|(?:laputa|app|calendar|mindmap|style|data|timer|social|finance|notes|workspace|projects|ambience|schedule|cloud|media-sync|workspace-sync)\.(?:js|css)|assets\/[\w-]+\.(?:js|woff2|svg|webm|webp|png|txt))$/.test(file)){
   res.writeHead(404).end(); return;
 }
 fs.readFile(path.join(__dirname,file),(error,data)=>{
  if(error){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)],'Cache-Control':'no-cache'});res.end(data);
 });
});
const host=process.env.PLANNER_HOST||'127.0.0.1';
site.listen(port,host,()=>console.log(`http://${host}:${site.address().port}/`));
