// Assemble an offline copy, keeping all scripts in the same order as index.html.
const fs = require('node:fs');
const path = require('node:path');
const read = filename => fs.readFileSync(path.join(__dirname,filename),'utf8');
const asset = filename => {
  const mime = filename.endsWith('.woff2') ? 'font/woff2' : 'image/svg+xml';
  return 'data:' + mime + ';base64,' + fs.readFileSync(path.join(__dirname,filename)).toString('base64');
};
const scripts = [];
const styles = [];
let html = read('index.html').replace(/<script src="([^"]+)" defer><\/script>/g,(_,source)=>{
  scripts.push(read(source));
  return '';
}).replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,source)=>{
  styles.push(read(source));
  return '';
});
const licenses = ['assets/OFL.txt','assets/lucide-license.txt'].map(read).join('\n');
html = html.replace('</head>',()=>'<style>\n'+styles.join('\n')+'\n</style>\n</head>')
  .replace('</body>',()=>scripts.map(source=>'<script>\n'+source+'\n</script>').join('\n')+'\n<!--\n'+licenses+'\n-->\n</body>')
  .replace(/assets\/[\w-]+\.(?:woff2|svg)/g,asset);
fs.writeFileSync(path.join(__dirname,'Planner-24.html'),html);
