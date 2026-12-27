// Both outputs share the same list of client assets, in index.html order.
const fs = require('node:fs');
const path = require('node:path');
const read = filename => fs.readFileSync(path.join(__dirname,filename),'utf8');
const files = new Set(['assets/OFL.txt','assets/lucide-license.txt']);
function source(filename) {
  if (!/^(?:assets\/icons\.js|[\w-]+\.(?:js|css))$/.test(filename) || ['server.js','build.js'].includes(filename)) {
    throw Error('Invalid client asset: '+filename);
  }
  files.add(filename);
  return read(filename);
}
const asset = filename => {
  files.add(filename);
  const mime = {woff2:'font/woff2',svg:'image/svg+xml',webm:'video/webm',webp:'image/webp',png:'image/png'}[path.extname(filename).slice(1)];
  return 'data:' + mime + ';base64,' + fs.readFileSync(path.join(__dirname,filename)).toString('base64');
};
const scripts = [];
const styles = [];
const index = read('index.html');
let html = index.replace(/<script src="([^"]+)" defer><\/script>/g,(_,file)=>{
  scripts.push(source(file));
  return '';
}).replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,file)=>{
  styles.push(source(file));
  return '';
});
// Remove the blank rows left by the external script and stylesheet tags.
html = html.replace(/\n(?:[ \t]*\r?\n)+/g,'\n');
const licenses = ['assets/OFL.txt','assets/lucide-license.txt'].map(read).join('\n');
html = html.replace('</head>',()=>'<style>\n'+styles.join('\n')+'\n</style>\n</head>')
  .replace('</body>',()=>scripts.map(source=>'<script>\n'+source+'\n</script>').join('\n')+'\n<!--\n'+licenses+'\n-->\n</body>')
  .replace(/assets\/[\w-]+\.(?:woff2|svg|webm|webp|png)/g,asset);
fs.writeFileSync(path.join(__dirname,'Planner-24.html'),html);

// The offline copy never receives environment values. Only the static site uses
// these browser-safe settings, with process variables taking priority over files.
for (const filename of ['.env.local','.env']) {
  const env = path.join(__dirname,filename);
  if (fs.existsSync(env)) process.loadEnvFile(env);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
const clientId = process.env.GOOGLE_CLIENT_ID || '';
const enabled = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && /^sb_publishable_[\w-]+$/.test(publishable);
const config = {
  url: enabled ? url : '',
  publishable: enabled ? publishable : '',
  clientId: /^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId) ? clientId : ''
};
const site = index.replace('</head>',()=> '  <script>window.PLANNER_PUBLIC='+JSON.stringify(config)+'</script>\n</head>');
const dist = path.join(__dirname,'dist');
const vendor = 'vendor/supabase.js';
const output = new Map([...files].map(file=>[file,file]));
if (enabled) output.set(vendor,'node_modules/@supabase/supabase-js/dist/umd/supabase.js');

// Never publish leftovers from a previous build or overwrite an unrelated directory.
if (fs.existsSync(dist)) {
  if (!fs.lstatSync(dist).isDirectory()) throw Error('dist must be a local directory');
  for (const entry of fs.readdirSync(dist,{recursive:true,withFileTypes:true})) {
    const relative = path.relative(dist,path.join(entry.parentPath,entry.name)).split(path.sep).join('/');
    if (entry.isDirectory() && ['assets','vendor'].includes(relative)) continue;
    if (entry.isFile() && (output.has(relative) || relative==='index.html' || relative===vendor)) continue;
    throw Error('Unexpected file in dist: '+relative);
  }
  if (!enabled) fs.rmSync(path.join(dist,vendor),{force:true});
}
for (const [target,file] of output) {
  const dest = path.join(dist,target);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(path.join(__dirname,file),dest);
}
fs.writeFileSync(path.join(dist,'index.html'),site);
