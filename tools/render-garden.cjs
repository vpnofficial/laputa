'use strict';
// Rebuild the transparent, original foreground illustration using plain canvas primitives.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const path=require('node:path');
function paintGarden(){
  const canvas=document.createElement('canvas'), c=canvas.getContext('2d');
  canvas.width=1600;canvas.height=1600;c.scale(2,2);
  let seed=29369;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),range=(a,b)=>a+rand()*(b-a),pick=a=>a[Math.floor(rand()*a.length)];
  const grad=(x,y,X,Y,...colors)=>{const g=c.createLinearGradient(x,y,X,Y);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g};
  function draw(p,f,s,w=1){if(f){c.fillStyle=f;c.fill(p)}if(s){c.lineWidth=w;c.strokeStyle=s;c.stroke(p)}}
  const path=(d,...args)=>draw(new Path2D(d),...args),rect=(x,y,w,h,f)=>{c.fillStyle=f;c.fillRect(x,y,w,h)},oval=(x,y,w,h,f,s,t=1,a=0)=>{const p=new Path2D();p.ellipse(x,y,w,h,a,0,Math.PI*2);draw(p,f,s,t)};
  const line=(x,y,X,Y,s,w=1)=>path(`M${x} ${y}L${X} ${Y}`,null,s,w);
  const place=(x,y,k,fn)=>{c.save();c.translate(x,y);c.scale(k,k);fn();c.restore()};
  const gold=grad(180,0,580,0,'#906142','#cca05d','#fff5bd','#d49943','#fff1a0');
  function rock(x,y,w,h){
    const points=[[-1,0],[-.91,.19],[-.78,.26],[-.7,.50],[-.62,.45],[-.48,.6],[-.3,.66],[-.28,.81],[-.18,.73],[-.06,.93],[.00,1],[.12,.81],[.18,.85],[.32,.64],[.48,.56],[.58,.43],[.74,.43],[.83,.20],[.965,.17],[1,0]];
    const cliff=new Path2D('M'+points.map(([a,b])=>[x+a*w,y+b*h].join(' ')).join('L')+'Z');
    draw(cliff,grad(x-w,y,x+w,y,'#283055','#303763','#706a96','#c3abd1','#9089af'));
    c.save();c.clip(cliff);
    for(let i=0;i<350;i++){
      const a=range(-w,w),u=x+a,v=y+range(-.12,.8)*h,b=range(3,32),d=range(.10,.53)*h,t=range(.14,.36)*a;
      const shade=a>w*.2&&rand()>.39?pick(['#fadba778','#b4bf888c','#f2eec336']):pick(['#162f41a1','#1037479a','#193e526b','#45767091']);
      path(`M${u} ${v}l${b} ${range(-8,6)} -${b*.3} ${d*.27} ${-t} ${.73*d} ${-b*.65} ${-d*.3}z`,shade);
    }
    rect(x-w,y,w*2,h,grad(0,y,0,y+h,'#102e37b0','#38606900','#6194a556'));c.restore();
  }
  const deep=['#153754','#134e56','#196558','#2d855f','#5ca366','#9cc862','#c9de7b','#f2eba0'];
  const blue=['#203057','#184664','#18586a','#206960','#328561','#5c9f56','#81aa47','#b9cc66'];
  function bush(x,y,r,p=deep,shade=0){
    const value=i=>p[Math.max(0,Math.min(p.length-1,i+shade))];
    oval(x,y,r,.7*r,value(1));
    for(let i=0;i<58;i++){
      const a=range(0,6.29),d=Math.sqrt(rand()),u=Math.cos(a)*d,v=Math.sin(a)*d,xx=x+r*u,yy=y+r*.65*v,s=r*range(.12,.36);
      const light=Math.floor(2.5+u*1.4-v*2.3+range(-1,1));
      oval(xx,yy,s,s*.78,value(light));
      for(let j=0;j<9;j++)oval(xx+s*range(-.95,1),yy+s*range(-1,.5),s*range(.07,.39),s*range(.08,.32),value(light+Math.floor(range(-.5,2.3))));
    }
  }
  function vine(x,y,len,thickness){
    const s=range(0,6);for(let i=0;i<len;i+=1.45){const t=1-i/len,u=x+Math.sin(i*.12+s)*t*2,w=thickness*t+.5;oval(u,y+i,w*.5,2,'#285642');for(let j=0;j<2;j++)oval(u+range(-1,1)*w,y+i,range(.55,1.5)+w*.2,range(1,3),pick(deep.slice(1,6)))}
  }
  function mast(x,y,h,flag=false){
    line(x,y,x,y-h,'#615e49',1.7);line(x+1,y,x+1,y-h,'#ffe6ab',.9);
    for(let j=0;j<3;j++)rect(x-2.5,y-h+8+j*10,5,2,'#b48144');oval(x,y-h,2,3,'#fff6ac');
    if(flag)path(`M${x} ${y-h+4} q-10 -3 -18 0 t-25 -2 q12 12 26 10 l17 3Z`,'#7441db');
  }
  function dome(x,y,w,h){
    const p=new Path2D();p.moveTo(x-w,y);p.bezierCurveTo(x-w,y-h*.66,x-w*.38,y-h*.9,x,y-h);p.bezierCurveTo(x+w*.38,y-h*.9,x+w,y-h*.66,x+w,y);p.closePath();
    draw(p,grad(x-w,0,x+w,0,'#352463','#4b3790','#6451bb','#8580dc','#b9b9fd','#ffedff'),'#796548',1);
    for(let k=-.91;k<1;k+=.29)path(`M${x} ${y-h}Q${x+w*k} ${y-h*.62} ${x+w*k} ${y}`,null,'#fcdaaa',w*.016);
    rect(x-w-1,y-2,2*w+2,4,gold);mast(x,y-h+2,Math.min(42,.9*h));
  }
  function terrace(x,y,r,h,count,windows=true){
    const g=grad(x-r,y,x+r,y,'#514c72','#807899','#b3a6b0','#efd7bc','#fff3dd','#ffffd8');
    rect(x-r,y,r*2,h,g);oval(x,y+h,r,r*.103,g);
    for(let j=0;j<100;j++){
      const z=range(-.98,.98),xx=x+z*r,yy=y+Math.floor(rand()*h/6)*6+Math.sqrt(1-z*z)*r*.1;
      rect(xx,yy,Math.min(x+r-xx,range(1,13)),range(1,6),pick(['#673d251a','#fff5be50','#40585520']));
    }
    for(let i=0;i<count;i++){
      const a=Math.PI*(i+.5)/count,xx=x-Math.cos(a)*r,yy=y+r*.1*Math.sin(a)+2,b=Math.sin(a)*r/count*.78;
      if(windows){
        path(`M${xx-b} ${yy+h*.81}V${yy+h*.28}a${b} ${h*.20} 0 0 1 ${b*2} 0V${yy+h*.81}Z`,'#3b365f','#c5ac75',1.7);
        rect(xx-b*.92,yy+h*.44,b*1.23,h*.34,'#766692');rect(xx+b*.25,yy+h*.20,b*.36,h*.59,'#504771');
      }
      rect(xx+b*1.2,yy,b*.42,h*.93,'#54423047');rect(xx+b*1.28,yy,b*.18,h*.93,'#fff1be91');
    }
    oval(x,y+2,r+4,r*.105,'#665746');oval(x,y-1,r+4,r*.105,'#c79d60');oval(x,y-3,r+3,r*.105,'#ffecb5');oval(x,y-4,r-3,r*.1,'#668752');
  }
  function tower(x,y,s){place(x,y,s,()=>{terrace(0,-84,25,92,8);terrace(0,-98,29,13,10,false);dome(0,-100,27,30)})}
  function tree(x,y,s){place(x,y,s,()=>{
    for(let i=0;i<14;i++){
      const a=range(-108,118),b=range(-163,-106);
      path(`M0 -37 Q${a*.3} -94 ${a} ${b} L${a*.5} -81 3 -19`,'#423f30');
    }
    path('M-50 5 Q-12 -12 -12 -55L-34 -95 -8 -80 0 -131 13 -80 54 -112 16 -53Q9 -10 48 5Z',grad(-18,0,19,0,'#262f32','#544732','#997042','#514d32'));
    for(let i=0;i<75;i++){
      const x=range(-116,126),y=-102-Math.sqrt(1-(x/130)**2)*range(0,88)+x*.12;
      bush(x,y,range(17,42),y<-128?deep:blue,y<-150?1:-1);
    }
    for(let i=0;i<28;i++)vine(range(-120,110),range(-128,-95),range(10,55),range(1,4));
  })}
  function fir(x,y,s){place(x,y,s,()=>{line(0,0,0,-55,'#504d35',2);for(let j=0;j<17;j++){
    const w=(j+1)*.45,v=-62+j*3;oval(0,v,w,range(3,8),blue[2]);oval(w*.5,v,w*.49,3,deep[Math.floor(range(2,6))]);
  }})}
  function mistFall(x,y,w,h){
    const waterfall=grad(0,y,0,y+h,'#c8ffff','#a8f0f9c0','#dbffff50','#d7f6ff00');
    path(`M${x} ${y}q${-w*.2} 10 ${-w*.15} ${h}h${w*1.35}q${-w*.3} ${-h*.65} ${-w*.2} ${-h}Z`,waterfall);
    for(let i=0;i<60;i++){const u=x+range(-.1,1.04)*w;line(u,y+range(-2,7),u+range(-3,3),y+h*range(.25,1),waterfall,range(.2,1.6))}
    for(let i=0;i<190;i++){const t=rand();oval(x+w/2+range(-w,w)*(.6+2*t*t),y+t*h,range(.3,1.55),range(.4,2.3),'#f4ffff9c')}
  }
  function small(x,y,k){place(x,y,k,()=>{rock(0,0,80,99);tower(12,1,.68);for(let j=0;j<18;j++)bush(range(-72,64),0,range(7,21));for(let j=0;j<12;j++)vine(range(-70,70),0,range(10,56),4)})}
  c.globalAlpha=.73;small(77,310,.52);small(710,362,.39);c.globalAlpha=1;
  // Open astronomical rings behind the terraces.
  oval(408,309,204,205,null,'#916744',4);oval(409,307,204,205,null,gold,3);
  oval(408,308,195,195,null,'#fff6c9',1.6);
  for(let j=0;j<72;j++){const a=Math.PI*j/36,dx=Math.cos(a),dy=Math.sin(a),r=j%3?200:190;line(408+r*dx,308+r*dy,408+209*dx,308+209*dy,gold,j%3?1:3)}
  oval(405,313,287,79,null,gold,2.7,-.55);oval(571,162,10,10,'#f6cf70','#b7884d',2);oval(576,159,5,5,'#fffadc');
  rock(395,422,245,268);rock(360,455,172,140);
  terrace(396,383,210,60,31);terrace(392,336,152,53,22);
  for(let i=0;i<50;i++)fir(range(188,601),range(373,403),range(.4,1.7));
  mast(451,291,200,true);mast(462,294,162);mast(474,278,111);
  tower(310,349,.86);tower(288,366,.65);tower(541,369,1.2);
  terrace(404,275,93,68,14);terrace(404,256,66,32,12);dome(405,256,63,54);
  tree(349,321,1.07);
  terrace(469,312,44,43,9);dome(469,311,42,37);tower(506,340,.84);
  for(let i=0;i<37;i++)bush(range(245,531),range(332,351),range(7,18),deep);
  for(let i=0;i<12;i++)fir(range(297,501),range(335,368),range(.43,.74));
  tower(216,407,1.18);tower(249,405,.6);mast(206,362,145,true);
  for(let i=0;i<56;i++){const x=range(179,611);bush(x,range(382,403),range(6,21),x<310?blue:deep)}
  terrace(408,397,69,55,11);tower(575,434,.8);
  for(let i=0;i<97;i++){
    const x=range(153,632),z=(x-395)/245,y=421+Math.sqrt(1-z*z)*36+range(-12,9);
    if(Math.abs(x-392)<38)continue;
    bush(x,y,range(7,23),x<330?blue:deep,rand()>.6?0:-1);
    vine(x,y,range(22,125)*(1-.6*Math.abs(z)),range(2,7));
  }
  for(let i=0;i<46;i++){const x=range(201,579);bush(x,range(470,489),range(5,16),blue,-1);vine(x,485,range(30,103),range(1,4))}
  mistFall(318,457,18,274);mistFall(301,460,6,218);mistFall(484,463,10,200);
  for(let j=0;j<14;j++){const x=range(165,658),y=range(543,708);if(Math.abs(x-400)>130)rock(x,y,range(1,9),range(3,17))}
  // Small sunlit particles on the wind.
  for(let i=0;i<130;i++)oval(range(75,728),range(98,665),range(.5,2.1),range(.4,1.8),pick(['#f9eca4','#fff7c9','#ffffffaa']));
  return canvas.toDataURL('image/webp',.95).split(',')[1];
}
(async()=>{
  const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  try{const page=await browser.newPage();const art=await page.evaluate(paintGarden);
    fs.writeFileSync(path.join(__dirname,'../assets/garden.webp'),Buffer.from(art,'base64'));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
