'use strict';
// node tools/render-breeze.cjs [--poster] — a self-contained, offline landscape renderer.
// Sky, clouds, terrain and flight paths are deterministic. Nothing is fetched.
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright-core');
const dest = name => path.join(__dirname,'..','assets','breeze.'+name);

// Finite WebM segment and a cue for every keyframe, so browsers can seek to
// the start of the loop without reloading the file. Timecodes are in ms.
function webm({width,height,fps,seconds,frames}) {
  const concat=xs=>Buffer.concat(xs);
  function uint(n,len=Math.max(1,Math.ceil(Math.log2(n+1)/8))){
    const b=Buffer.alloc(len);b.writeUIntBE(n,0,len);return b;
  }
  const double=n=>{const b=Buffer.alloc(8);b.writeDoubleBE(n);return b};
  function tag(id,...values){
    const data=concat(values.map(v=>typeof v==='string'?Buffer.from(v):typeof v==='number'?uint(v):v));
    let n=1;while(data.length>=2**(7*n)-1)n++;
    return concat([uint(id),uint(2**(7*n)+data.length,n),data]);
  }
  const header=tag(0x1a45dfa3,tag(0x4286,1),tag(0x42f7,1),tag(0x42f2,4),tag(0x42f3,8),tag(0x4282,'webm'),tag(0x4287,4),tag(0x4285,2));
  const info=tag(0x1549a966,tag(0x2ad7b1,1000000),tag(0x4d80,'Laputa'),tag(0x5741,'Laputa'),tag(0x4489,double(seconds*1000)));
  const tracks=tag(0x1654ae6b,tag(0xae,tag(0xd7,1),tag(0x73c5,1),tag(0x83,1),tag(0x86,'V_VP9'),tag(0x23e383,Math.round(1e9/fps)),tag(0xe0,tag(0xb0,width),tag(0xba,height))));
  const clusters=[],cues=[];
  let start=0,offset=info.length+tracks.length,blocks=[];
  function flush(){
    if(!blocks.length)return;
    const part=tag(0x1f43b675,tag(0xe7,start),...blocks);
    cues.push(tag(0xbb,tag(0xb3,start),tag(0xb7,tag(0xf7,1),tag(0xf1,offset))));
    clusters.push(part);offset+=part.length;blocks=[];
  }
  if(frames.length!==fps*seconds||!frames[0].key)throw Error('Incomplete stream');
  for(const {time,key,bytes} of frames){
    if(key){flush();start=time}
    blocks.push(tag(0xa3,uint(0x81),uint(time-start,2),uint(key?128:0),Buffer.from(bytes,'base64')));
  }
  flush();return concat([header,tag(0x18538067,info,tracks,...clusters,tag(0x1c53bb6b,...cues))]);
}

async function paint(posterOnly) {
  const W=1600,H=900, FPS=24, SECONDS=14, PI=Math.PI,TAU=2*PI;
  const {min,max,pow,sqrt,cos,sin,floor,abs,exp}=Math;
  let seed=568863;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const rand=(a,b)=>a+(b-a)*rnd();
  const clamp=t=>max(0,min(t,1));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const ease=x=>x*x*(3-2*x);
  const smooth=(a,b,x)=>ease(clamp((x-a)/(b-a)));
  const layer=(w=W,h=H)=>{
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    return canvas.getContext('2d');
  };
  const rgba=(ctx,x,y,r,color)=>{
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  };
  const fade=(ctx,colors,y0=0,y1=H)=>{
    const g=ctx.createLinearGradient(0,y0,0,y1);
    for(const [at,color] of colors)g.addColorStop(at,color);
    return g;
  };
  const table=Float32Array.from({length:65536},()=>rnd()*2-1);
  function noise(x,y,z=0){
    const a=floor(x),b=floor(y),c=floor(z),i=a+89*b+3433*c;
    x=ease(x-a);y=ease(y-b);z=ease(z-c);
    const n=lerp(table[i&65535],table[(i+1)&65535],x);
    const m=lerp(table[(i+89)&65535],table[(i+90)&65535],x);
    const u=lerp(table[(i+3433)&65535],table[(i+3434)&65535],x);
    const v=lerp(table[(i+3522)&65535],table[(i+3523)&65535],x);
    return lerp(lerp(n,m,y),lerp(u,v,y),z);
  }
  function fbm(x,y,z,octaves=5,gain=.55){
    let n=0,amp=1;
    for(let i=0;i<octaves;i++){
      n+=amp*noise(x,y,z);amp*=gain;
      const nx=1.21*x+1.61*y;
      y=-1.61*x+1.21*y;x=nx;z*=2.01;
    }
    return n;
  }
  // Directional volume sweep. Each voxel receives sunlight transmitted by the
  // row above, then contributes to the front-to-back projection of its column.
  function clouds(){
    const w=870,h=370,d=132,S=.5,x0=-70,y0=20;
    const shape=new Float32Array(w*h*d).fill(-35);
    function puff(x,y,z,rx,ry,rz){
      const feather=13;
      const X0=max(0,floor(x-rx)-feather),X1=min(w,x+rx+feather);
      const Y0=max(0,floor(y-ry)-feather),Y1=min(h,y+ry+feather);
      const Z0=max(0,floor(z-rz)-feather),Z1=min(d,z+rz+feather);
      const r=min(rx,ry,rz);
      for(let j=Y0;j<Y1;j++)for(let i=X0;i<X1;i++){
        const q=((i-x)/rx)**2+((j-y)/ry)**2,idx=(j*w+i)*d;
        for(let k=Z0;k<Z1;k++){
          const t=idx+k;
          shape[t]=max(shape[t],(1-sqrt(q+((k-z)/rz)**2))*r);
        }
      }
    }
    function cluster(x,y,r,stretch=1){
      x=(x-x0)*S;y=(y-y0)*S;r*=S;
      const z=rand(56,80);
      puff(x,y,z,r*stretch,r,min(37,r));
      for(let i=0;i<17;i++){
        const a=rnd()*TAU,dist=rand(.52,.94),sz=r*rand(.2,.49);
        const bx=x+cos(a)*r*stretch*dist,by=y+sin(a)*r*dist,bz=z+rand(-23,19);
        puff(bx,by,bz,sz*1.16,sz,min(sz,22));
        for(let j=0;j<5;j++){
          const a=rnd()*TAU,ds=rand(.62,1.1),s=rand(.18,.45)*sz;
          puff(bx+cos(a)*sz*ds,by+sin(a)*sz*ds,bz+rand(-9,8),s*1.13,s,s);
        }
      }
    }
    for(let i=0;i<16;i++)cluster(rand(-30,1650),rand(570,645),rand(22,50),rand(1.7,3));
    for(const c of [[-7,284,118],[68,361,115],[216,439,88],[50,533,124,1.5],[350,530,58,1.34],
      [487,573,49],[733,543,42],[811,568,38],[994,447,68],[1080,516,80,1.4],[1209,424,97],
      [1370,295,126],[1512,237,114],[1610,388,134],[1441,471,155,1.37],[1255,566,76,1.65]])cluster(...c);
    let prev=new Float32Array(d*w).fill(1),next=new Float32Array(d*w);
    const raw=new Float32Array(w*h*4);
    for(let j=0;j<h;j++){
      for(let i=0;i<w;i++){
        const p=j*w+i,off=p*d;
        let remain=1,L=0;
        for(let k=0;k<d;k++){
          const s=i*d+k;
          let illumination=1;
          if(i<w-1&&k<d-1)illumination=lerp(lerp(prev[s],prev[s+1],.43),lerp(prev[s+d],prev[s+1+d],.43),.64);
          const v=shape[off+k];
          if(v < -15){ next[s]=illumination;continue; }
          const rough=fbm(i*.039,j*.039,k*.039,4,.57);
          const lobe=abs(noise(i*.078+12,j*.078,k*.078));
          const density=smooth(-3.2,5,v+rough*6.1-lobe*3.3);
          next[s]=illumination*(1-.112*density);
          if(density>0&&remain>.001){
            const a=remain*density*.24;
            L+=a*(.72*illumination+.28*sqrt(illumination)+.1*rough+.11*(1-k/d));
            remain-=a;
          }
        }
        const value=L/(1-remain+.0001),t=smooth(-.07,.69,value),peak=smooth(.54,1.04,value);
        const fog=.44*smooth(190,357,j);
        const lilac=smooth(.23,.53,abs(i/w-.47));
        raw[p*4]=lerp(lerp(134+23*lilac,255,t)+peak*15,249,fog);
        raw[p*4+1]=lerp(lerp(157-10*lilac,243,t)+peak*13,228,fog);
        raw[p*4+2]=lerp(lerp(223+8*lilac,236,t)+peak*17,236,fog);
        raw[p*4+3]=(1-remain)*255*smooth(h,h-54,j);
      }
      [prev,next]=[next,prev];
    }
    const ctx=layer(w*2,h*2),pic=ctx.createImageData(w*2,h*2),data=pic.data;
    for(let y=0;y<h*2;y++)for(let x=0;x<w*2;x++){
      const i=(y*w*2+x)*4;
      const a=fbm(x*.069,y*.069,7,4,.62),b=fbm(x*.069,y*.069,17,4,.62);
      const u=min(w-1.01,max(0,x*.5+a*1.42)),v=min(h-1.01,max(0,y*.5+b*1.65));
      const k=(floor(v)*w+floor(u))*4;
      for(let c=0;c<4;c++){
        data[i+c]=lerp(lerp(raw[k+c],raw[k+c+4],u%1),lerp(raw[k+c+w*4],raw[k+c+w*4+4],u%1),v%1)+(c===3?0:a*2+b*1.5);
      }
    }
    ctx.putImageData(pic,0,0);return ctx.canvas;
  }
  const sky=layer();
  sky.fillStyle=fade(sky,[[0,'#4e88ea'],[.31,'#8dbbfa'],[.54,'#cfd9ff'],[.72,'#ffe6d4'],[1,'#d6dafa']]);
  sky.fillRect(0,0,W,H);
  rgba(sky,0,184,674,'#a46cf5a6');rgba(sky,1600,225,625,'#b284fbaa');
  rgba(sky,1130,70,740,'#fff0f887');rgba(sky,1150,68,270,'#fff5e74a');
  const cirrus=layer(1760,560),mist=cirrus.createImageData(1760,560);
  for(let y=0;y<560;y++)for(let x=0;x<1760;x++){
    const u=x/340,v=(y+x*.08+sin(x*.005)*16)/83,t=fbm(u,v,5,6);
    const i=(y*1760+x)*4;
    mist.data[i]=251;mist.data[i+1]=249;mist.data[i+2]=255;
    mist.data[i+3]=105*smooth(-.03,1.6,t)*smooth(560,310,y);
  }
  cirrus.putImageData(mist,0,0);
  const volume=clouds();console.log('Cloud volume complete');
  const hills=layer();
  function ridge(height,scale,edge,top,bottom,id){
    hills.fillStyle=fade(hills,[[0,top],[1,bottom]],height-scale/2,height+scale*1.2);
    const profile=[];hills.beginPath();hills.moveTo(0,H);
    for(let x=0;x<=W;x++){
      const v=abs(x/W-.48)*2;
      const y=height-edge*pow(v,2.3)+scale*fbm(x/(scale*2.2),id,4,8,.51);
      hills.lineTo(x,y);profile.push(y);
    }
    hills.lineTo(W,H);hills.closePath();hills.fill();
    hills.save();hills.clip();
    for(let i=-160;i<W;i+=2){
      const x=max(i,0),len=rand(42,120),pitch=.56+noise(i/120,id)*.7;
      const y=profile[x];hills.beginPath();hills.moveTo(i,y);
      hills.quadraticCurveTo(i+42*pitch,y+42,i+len*pitch,y+len);
      hills.lineTo(i+3,y);hills.closePath();
      hills.fillStyle=(profile[min(W,x+10)]>y?'#fcdeff':'#383183')+(height<780?'09':'0e');hills.fill();
    }
    hills.restore();
    if(height>770){
      for(let x=0;x<W;x+=rand(.65,2.4)){
        const y=profile[floor(x)]+1,s=rand(2,8)*(height-700)/95;
        hills.fillStyle=top;
        hills.beginPath();hills.moveTo(x,y-s);
        for(let j=1;j<5;j++){
          hills.lineTo(x+j*s*.05,y-s+j*s*.25);hills.lineTo(x+j*s*.018,y-s+j*s*.25);
        }
        hills.lineTo(x-s*.17,y+1);hills.closePath();hills.fill();
      }
    }
  }
  ridge(657,53,42,'#c7c8ec','#fae7e6',414);
  ridge(687,64,73,'#a7afe6','#ffe4e3',88);
  ridge(722,51,70,'#898bce','#dfdcfa',121);
  ridge(782,65,100,'#676dc2','#c3c5f1',33);
  ridge(857,53,126,'#5047a2','#9ca4e8',984);
  ridge(956,65,201,'#2a317a','#6265b8',45);
  const view=layer();
  const light=layer(W+180,H);
  for(let i=0;i<50;i++){
    const x=rand(805,1450),w=rand(12,137),dx=(x-1430)*.68;
    light.fillStyle=fade(light,[[0,'#fff5ec00'],[.5,'#fff5ec0a'],[1,'#fff5ec00']]);
    light.beginPath();light.moveTo(x,0);light.lineTo(x+dx,H);light.lineTo(x+dx+w*1.75,H);light.lineTo(x+w,0);light.closePath();light.fill();
  }
  const flock=Array.from({length:11},(_,i)=>[i*22,rand(0,55)+i*4,rand(5,12),rand(0,6),rand(20,28)|0]);
  function frame(t){
    const a=t*TAU;
    view.drawImage(sky.canvas,0,0);view.drawImage(cirrus.canvas,-80+76*sin(a),-19+12*cos(a));
    view.drawImage(volume,-70+32*sin(a),21-7*cos(a));
    view.drawImage(hills.canvas,0,0);
    view.globalAlpha=.74+.24*sin(a+.3);view.drawImage(light.canvas,-90+64*sin(a+.3),0);view.globalAlpha=1;
    rgba(view,1050,116,480,'#ffdcc844');
    for(const [dx,dy,s,phase,flaps] of flock){
      const x=2010*((t+.22)%1)-67-dx,y=114+dy+sin(x/189)*31+10*cos(a*4+phase);
      const tilt=sin(a*flaps+phase)*(.33+.33*cos(a*5+phase));
      view.save();view.translate(x,y);view.scale(s,s);view.rotate(.21*sin(a*3+phase));
      view.beginPath();view.moveTo(-1,-.32+tilt);view.quadraticCurveTo(-.51,-.49+tilt*.58,0,-.14);
      view.quadraticCurveTo(.47,-.54+tilt*.53,1,-.35+tilt);view.quadraticCurveTo(.48,-.41+tilt*.61,0,.04);
      view.quadraticCurveTo(-.54,-.37+tilt*.57,-1,-.32+tilt);view.fillStyle='#302f67c4';view.fill();view.restore();
    }
  }
  frame(0);
  await window.savePoster(view.canvas.toDataURL('image/webp',.95).split(',')[1]);
  if(posterOnly)return;
  const frames=[];let error;
  const encoder=new VideoEncoder({output(chunk){
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
    let bytes='';for(let i=0;i<data.length;i+=8192)bytes+=String.fromCharCode(...data.subarray(i,i+8192));
    frames.push({time:Math.round(chunk.timestamp/1000),key:chunk.type==='key',bytes:btoa(bytes)});
  },error:e=>error=e});
  encoder.configure({codec:'vp09.00.41.08',width:W,height:H,framerate:FPS,bitrate:1900000,latencyMode:'realtime'});
  for(let i=0;i<SECONDS*FPS;i++){
    if(error)throw error;
    if(i%72===0)console.log('Encoding frame',i);
    frame(i/(FPS*SECONDS));
    const video=new VideoFrame(view.canvas,{timestamp:Math.round(i*1e6/FPS),duration:Math.round(1e6/FPS)});
    encoder.encode(video,{keyFrame:i%112===0});video.close();
    while(encoder.encodeQueueSize>4&&!error)await new Promise(r=>setTimeout(r,8));
  }
  await encoder.flush();encoder.close();
  return {width:W,height:H,fps:FPS,seconds:SECONDS,frames};
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage();
    page.on('console',m=>console.log(m.text()));
    await page.route('**',r=>r.fulfill({contentType:'text/html',body:'<html></html>'}));
    await page.goto('http://localhost/');
    await page.exposeFunction('savePoster',data=>fs.writeFileSync(dest('webp'),Buffer.from(data,'base64')));
    const video=await page.evaluate(paint,process.argv.includes('--poster'));
    if(video){const data=webm(video);fs.writeFileSync(dest('webm'),data);console.log('Saved',data.length,'bytes')}
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
