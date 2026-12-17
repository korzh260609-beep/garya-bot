import {personCutouts} from './person-mask.mjs?v=01225';
const backgroundError='Не удалось чисто отделить фигуру. Выбери фото одного человека в полный рост на однотонном фоне или PNG без фона.';
const edgeSample=(x,y,w)=>y*w+x;
const median=xs=>xs.sort((a,b)=>a-b)[xs.length>>1];
export function cutout(data,w,h){
 if(w<24||h<36||data.length!==4*w*h)throw Error('Фото слишком маленькое.');
 const n=w*h, edge=[];
 for(let x=0;x<w;x++){edge.push(x,(h-1)*w+x);}
 for(let y=1;y<h-1;y++){edge.push(edgeSample(0,y,w),edgeSample(w-1,y,w));}
 const transparent=edge.filter(i=>data[i*4+3]<12).length>=edge.length*.2;
 const bg=new Uint8Array(n),q=new Int32Array(n);
 if(transparent){
   for(let i=0;i<n;i++)bg[i]=data[4*i+3]<12?1:0;
 }else{
   const rgb=[0,1,2].map(c=>median(edge.map(i=>data[i*4+c])));
   const color=i=>Math.hypot(data[4*i]-rgb[0],data[4*i+1]-rgb[1],data[4*i+2]-rgb[2]);
   const dev=median(edge.map(color));
   if(dev>30)throw Error(backgroundError);
   const tolerance=Math.max(23,Math.min(54,dev*2.5+12));
   if(edge.filter(i=>color(i)<=tolerance).length<edge.length*.65)throw Error(backgroundError);
   let a=0,b=0;
   const push=i=>{if(!bg[i]&&(data[4*i+3]<12||color(i)<=tolerance)){bg[i]=1;q[b++]=i;}};
   edge.forEach(push);
   while(a<b){
     const i=q[a++],x=i%w,y=(i/w)|0;
     if(x)push(i-1);if(x+1<w)push(i+1);
     if(y)push(i-w);if(y+1<h)push(i+w);
   }
 }
 // Keep a single silhouette, not disconnected background scraps.
 const labels=new Int32Array(n);let cluster=0,best=0,max=0;
 for(let j=0;j<n;j++){
   if(bg[j]||labels[j])continue;
   let a=0,b=1;q[0]=j;labels[j]=++cluster;
   while(a<b){
     const i=q[a++],x=i%w,y=(i/w)|0;
     for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
       if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;
       const k=i+dy*w+dx;
       if(!bg[k]&&!labels[k]){labels[k]=cluster;q[b++]=k;}
     }
   }
   if(b>max){max=b;best=cluster;}
 }
 const alpha=new Uint8ClampedArray(n);let left=w,right=-1,top=h,bottom=-1;
 for(let i=0;i<n;i++){
   if(labels[i]!==best||!best)continue;
   const x=i%w,y=(i/w)|0;
   alpha[i]=data[i*4+3];left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 const width=right-left+1,height=bottom-top+1;
 if(max<n*.013||max>n*.76||height<h*.27||width<w*.064||
    (top===0&&bottom===h-1)||(left===0&&right===w-1))throw Error(backgroundError);
 // A whole-image anchor: column median across the middle of the silhouette.
 // It affects placement only and never segments or reshapes the body.
 const mass=new Uint32Array(w);
 let weight=0,center=(left+right)/2;
 for(let y=Math.round(top+height*.30);y<top+height*.66;y++)
   for(let x=left;x<=right;x++)if(alpha[y*w+x]>100){mass[x]++;weight++;}
 for(let x=left,t=0;x<=right&&weight;x++){t+=mass[x];if(t>=weight/2){center=x;break;}}
 return {alpha,left,top,width,height,center};
}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
export function imageType(bytes){
 const ascii=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
 if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'image/jpeg';
 if(bytes[0]===0x89&&ascii(1,3)==='PNG'&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return 'image/png';
 if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP')return 'image/webp';
 return '';
}
export async function decodePhotoCanvas(file){
 if(file.size>20*1024*1024)throw Error('Фото больше 20 МБ. Выбери снимок меньшего размера.');
 const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
 // Some file providers omit the MIME type or report application/octet-stream.
 const kind=imageType(bytes), blob=kind&&kind!==file.type?file.slice(0,file.size,kind):file;
 const url=URL.createObjectURL(blob);
 try{
  const img=new Image();img.src=url;
  try{await img.decode();}catch{throw Error('Не удалось открыть фото. Подойдут JPG, PNG и WebP.');}
  const s=Math.min(1,760/Math.max(img.naturalWidth,img.naturalHeight));
  const w=Math.max(1,Math.round(img.naturalWidth*s)),h=Math.max(1,Math.round(img.naturalHeight*s));
  const source=canvas(w,h),ctx=source.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0,w,h);
  return source;
 }finally{URL.revokeObjectURL(url);}
}
function crop(source){
 const w=source.width,h=source.height,g=source.getContext('2d',{willReadFrequently:true}),im=g.getImageData(0,0,w,h),mask=cutout(im.data,w,h);
 for(let i=0;i<mask.alpha.length;i++)im.data[i*4+3]=mask.alpha[i];
 g.putImageData(im,0,0);
 const out=canvas(mask.width,mask.height);
 out.getContext('2d').drawImage(source,mask.left,mask.top,mask.width,mask.height,0,0,mask.width,mask.height);
 return out;
}
function clone(source,pad=0){
 const c=canvas(source.width+2*pad,source.height+2*pad);
 c.getContext('2d',{willReadFrequently:true}).drawImage(source,pad,pad);return c;
}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const F=0;
const JOINTS=[
 ['ls','Плечо слева'],['rs','Плечо справа'],['le','Локоть слева'],['re','Локоть справа'],
 ['lw','Кисть слева'],['rw','Кисть справа'],['lh','Таз слева'],['rh','Таз справа'],
 ['lk','Колено слева'],['rk','Колено справа'],['la','Щиколотка слева'],['ra','Щиколотка справа'],
 ['lt','Стопа слева'],['rt','Стопа справа']
];
const LIMBS=[
 ['lU','ls','le'],['lL','le','lw'],['rU','rs','re'],['rL','re','rw'],
 ['lT','lh','lk'],['lS','lk','la'],['lF','la','lt'],['rT','rh','rk'],['rS','rk','ra'],['rF','ra','rt']
];
function canvasOf(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function copyCanvas(c){let d=canvasOf(c.width,c.height);d.getContext('2d').drawImage(c,0,0);return d;}
function point(x,y){return {x,y};}
function add(a,b){return point(a.x+b.x,a.y+b.y);}
function sub(a,b){return point(a.x-b.x,a.y-b.y);}
function mid(a,b){return point((a.x+b.x)/2,(a.y+b.y)/2);}
function length(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
function angle(a,b){return Math.atan2(b.y-a.y,b.x-a.x);}
const rad=d=>d*Math.PI/180;
function rotate(p,a){return point(p.x*Math.cos(a)-p.y*Math.sin(a),p.x*Math.sin(a)+p.y*Math.cos(a));}
function endpoint(p,l,a){return point(p.x+l*Math.cos(a),p.y+l*Math.sin(a));}
function mix(a,b,t){return a+(b-a)*t;}
function ease01(t){t=clamp(t,0,1);return t*t*(3-2*t);}
function alphaBounds(data,w,h){
 let x0=w,y0=h,x1=-1,y1=-1,count=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>35){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);count++;}
 return x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,count};
}
function samplePixel(data,w,h,x,y,rs=2){
 let v=[0,0,0],n=0;
 for(let yy=Math.max(0,y-rs);yy<=Math.min(h-1,y+rs);yy++)for(let xx=Math.max(0,x-rs);xx<=Math.min(w-1,x+rs);xx++){
  const k=(yy*w+xx)*4;if(data[k+3]<30)continue;for(let i=0;i<3;i++)v[i]+=data[k+i];n++;
 }
 return n?v.map(q=>q/n):[0,0,0];
}
function colorDist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}
// Flood-fill only the background connected to the outside of the photograph.
function cutBackground(source,tolerance=60){
 const w=source.width,h=source.height,ctx=source.getContext('2d'),im=ctx.getImageData(0,0,w,h),d=im.data;
 const palette=[[2,2],[w-3,2],[2,h-3],[w-3,h-3]].map(([x,y])=>samplePixel(d,w,h,x,y));
 const found=palette.map(p=>({p,n:palette.filter(x=>colorDist(x,p)<tolerance*.85).length})).sort((a,b)=>b.n-a.n)[0];
 // A transparent image needs no color-based cut. Preserve alpha as-is.
 let transparent=0;for(let i=3;i<d.length;i+=4)if(d[i]<30)transparent++;
 if(transparent>w*h*.025)return {canvas:copyCanvas(source),removed:0,transparent:true};
 const base=found.p,colors=palette.filter(x=>colorDist(x,base)<tolerance*.85);
 if(found.n<2)return {canvas:copyCanvas(source),removed:0,transparent:false,uncertain:true};
 const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;
 function offer(i){
   if(i<0||i>=w*h||seen[i])return;seen[i]=1;
   let off=i*4,min=Infinity;for(const c of colors){const r=d[off]-c[0],g=d[off+1]-c[1],b=d[off+2]-c[2];min=Math.min(min,r*r+g*g+b*b);}
   if(min<=tolerance*tolerance||d[off+3]<30){queue[tail++]=i;}
 }
 for(let x=0;x<w;x++){offer(x);offer((h-1)*w+x);}for(let y=0;y<h;y++){offer(y*w);offer(y*w+w-1);}
 while(head<tail){
  let i=queue[head++],x=i%w,y=Math.floor(i/w);d[i*4+3]=0;
  if(x)offer(i-1);if(x<w-1)offer(i+1);if(y)offer(i-w);if(y<h-1)offer(i+w);
 }
 const out=canvasOf(w,h);out.getContext('2d').putImageData(im,0,0);
 return {canvas:out,removed:tail,transparent:false,uncertain:tail<w*h*.035};
}
function extractBounds(c){const w=c.width,h=c.height,im=c.getContext('2d').getImageData(0,0,w,h);return alphaBounds(im.data,w,h);}
function autoJoints(c){
 const w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data,b=alphaBounds(d,w,h);
 if(!b||b.h<40)throw Error('Не удалось выделить фигуру. Проверь фон и фото.');
 const cy=y=>b.y+b.h*y,cx=b.x+b.w*.5;
 function rowsAt(frac,side,lo,hi){
  let xs=[];const y=Math.round(cy(frac));
  for(let yy=Math.max(0,y-3);yy<=Math.min(h-1,y+3);yy++)for(let x=Math.max(0,Math.floor(lo));x<=Math.min(w-1,Math.ceil(hi));x++){
   if(d[(yy*w+x)*4+3]>70&&(side===0||(side<0?x<cx:x>=cx)))xs.push(x);
  }
  if(!xs.length)return null;xs.sort((a,b)=>a-b);return xs[Math.floor(xs.length*.5)];
 }
 // Estimate the body axis using the central run at chest and hip height.
 function centralRun(frac){
  const y=clamp(Math.round(cy(frac)),0,h-1);let runs=[],a=-1;
  for(let x=b.x;x<b.x+b.w;x++){let fg=d[(y*w+x)*4+3]>75;if(fg&&a<0)a=x;if(!fg&&a>=0){runs.push([a,x-1]);a=-1;}}if(a>=0)runs.push([a,b.x+b.w-1]);
  return runs.sort((p,q)=>Math.abs((p[0]+p[1])/2-cx)-Math.abs((q[0]+q[1])/2-cx))[0];
 }
 const chest=centralRun(.39),hips=centralRun(.48);
 const cc=chest?(chest[0]+chest[1])/2:cx,hc=hips?(hips[0]+hips[1])/2:cx;
 const sw=clamp(chest?(chest[1]-chest[0])*.40:b.w*.20,b.h*.065,b.h*.16),hw=clamp(hips?(hips[1]-hips[0])*.29:b.w*.15,b.h*.045,b.h*.115);
 let p={ls:point(cc-sw,cy(.205)),rs:point(cc+sw,cy(.205)),lh:point(hc-hw,cy(.51)),rh:point(hc+hw,cy(.51))};
 for(const [side,sign] of [['l',-1],['r',1]]){
  // Visible A-pose arms occupy the outside part of the upper silhouette.
  const sh=p[side+'s'];let extreme=null;
  for(let y=Math.round(cy(.24));y<=Math.round(cy(.59));y++)for(let x=b.x;x<b.x+b.w;x++){
   if(d[(y*w+x)*4+3]>100&&sign*(x-sh.x)>b.h*.025){
    if(!extreme||sign*x>sign*extreme.x+.5||Math.abs(x-extreme.x)<2&&y>extreme.y)extreme=point(x,y);
   }
  }
  let wrist=extreme?point(extreme.x-sign*b.h*.025,extreme.y-b.h*.015):point(sh.x+sign*b.h*.075,cy(.55));
  if(wrist.y<cy(.28))wrist.y=cy(.37);
  if(wrist.y>cy(.61))wrist.y=cy(.57);
  const el=mid(sh,wrist);el.y+=b.h*.018;
  p[side+'e']=el;p[side+'w']=wrist;
  const hip=p[side+'h'];
  let kneeX=rowsAt(.745,sign,b.x,b.x+b.w),ankleX=rowsAt(.927,sign,b.x,b.x+b.w),toeX=rowsAt(.976,sign,b.x,b.x+b.w);
  p[side+'k']=point(kneeX??hip.x+sign*b.h*.015,cy(.745));
  p[side+'a']=point(ankleX??p[side+'k'].x,cy(.927));
  p[side+'t']=point(toeX??p[side+'a'].x+sign*b.h*.01,cy(.975));
 }
 for(const k of Object.keys(p)){p[k].x=clamp(p[k].x,0,w-1);p[k].y=clamp(p[k].y,0,h-1);}
 return p;
}
function distSegmentSquared(x,y,a,b){
 const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy||1,t=clamp(((x-a.x)*dx+(y-a.y)*dy)/l,0,1);
 return (x-a.x-t*dx)**2+(y-a.y-t*dy)**2;
}
function polygonContains(x,y,poly){
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;}
 return inside;
}
function lowerBodyVisible(data,w,h,b){
 // This is a conservative silhouette test, not AI pose detection. Both separated
 // legs should show somewhere in the lower quarter of a standing photo.
 let good=0;
 for(const frac of [.74,.81,.88,.94]){
  const y=clamp(Math.round(b.y+b.h*frac),0,h-1),runs=[];let start=-1;
  for(let x=b.x;x<b.x+b.w;x++){
   const on=data[(y*w+x)*4+3]>55;
   if(on&&start<0)start=x;
   if(!on&&start>=0){if(x-start>b.h*.015)runs.push([start,x-1]);start=-1;}
  }
  if(start>=0&&b.x+b.w-start>b.h*.015)runs.push([start,b.x+b.w-1]);
  if(runs.some((v,i)=>i>0&&v[0]-runs[i-1][1]>b.h*.012))good++;
 }
 return good>=1;
}
function validatePoints(c,p,b){
 if(!p||JOINTS.some(([k])=>!p[k]||!Number.isFinite(p[k].x)||!Number.isFinite(p[k].y)||p[k].x<0||p[k].x>=c.width||p[k].y<0||p[k].y>=c.height))throw Error('Не удалось разобрать позу на фото. Выбери кадр в полный рост.');
 const sh=mid(p.ls,p.rs),hip=mid(p.lh,p.rh);
 if(hip.y-sh.y<b.h*.16||length(p.ls,p.rs)<b.h*.07||length(p.lh,p.rh)<b.h*.05)throw Error('Выбери фото, на котором ты стоишь прямо.');
 for(const [id,a,z] of LIMBS){const l=length(p[a],p[z]);if(l<b.h*(id.endsWith('F')?.012:.035)||l>b.h*.48)throw Error('Не удалось разобрать руки или ноги. Выбери фото с немного разведёнными руками и ногами.');}
 for(const side of ['l','r'])if(p[side+'k'].y<p[side+'h'].y+b.h*.07||p[side+'a'].y<p[side+'k'].y+b.h*.06||p[side+'t'].y<p[side+'a'].y-5)throw Error('Выбери фото в полный рост с видимой обувью.');
}
// Pixels are assigned to their nearest real bone, except the protected body/head region.
// Small seam overlap uses original pixels, never a generic body or a scaled limb.
function createPhotoRig(c,p){
 const w=c.width,h=c.height,im=c.getContext('2d').getImageData(0,0,w,h),data=im.data,b=alphaBounds(data,w,h);
 if(!b||b.h<65||b.w<26)throw Error('Нужна видимая фигура человека в полный рост.');
 validatePoints(c,p,b);
 if(b.count>w*h*.94)throw Error('Не удалось убрать фон. Выбери фото на однотонном фоне или PNG без фона.');
 if(!lowerBodyVisible(data,w,h,b))throw Error('Не видны две раздельные ноги. Загрузи фото в полный рост с ногами немного в стороны и убери фон.');
 const sourceP=JSON.parse(JSON.stringify(p)),sh=mid(p.ls,p.rs),hip=mid(p.lh,p.rh);
 const torso=[point(p.ls.x-b.h*.022,p.ls.y-b.h*.018),point(p.rs.x+b.h*.022,p.rs.y-b.h*.018),
  point(p.rh.x+b.h*.035,p.rh.y+b.h*.047),point(hpX(p),hip.y+b.h*.06),point(p.lh.x-b.h*.035,p.lh.y+b.h*.047)];
 function hpX(p){return (p.lh.x+p.rh.x)/2;}
 const segments=LIMBS.map(([id,a,z])=>({id,a:p[a],b:p[z]}));
 const bodyShoulder=length(p.ls,p.rs),bodyHip=length(p.lh,p.rh);
 function bodyRegion(x,y){
  if(y<sh.y-b.h*.025)return Math.abs(x-sh.x)<b.h*.19;
  if(y>hip.y+b.h*.053)return false;
  const t=clamp((y-sh.y)/(hip.y-sh.y||1),0,1),center=mix(sh.x,hip.x,t);
  const half=mix(bodyShoulder*.50+b.h*.015,bodyHip*.53+b.h*.043,t);
  return polygonContains(x,y,torso)||Math.abs(x-center)<=half;
 }
 const owner=new Uint8Array(w*h);owner.fill(255);
 const boxes=Array.from({length:11},()=>[w,h,-1,-1]);
 for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++){
  const i=y*w+x;if(data[i*4+3]<8)continue;
  let part=0;
  // Head, neck and torso form one original cutout.
  if(!bodyRegion(x,y)){
   let best=Infinity;
   for(let j=0;j<segments.length;j++){
    const q=segments[j],ds=distSegmentSquared(x,y,q.a,q.b);
    if(ds<best){best=ds;part=j+1;}
   }
   const db=distSegmentSquared(x,y,sh,hip);
   // Shoulder line and pelvis stay intact, but arms outside the torso do not.
   if(y<hip.y+b.h*.035&&db<best*.95&&Math.abs(x-mix(sh.x,hip.x,clamp((y-sh.y)/(hip.y-sh.y||1),0,1)))<length(p.ls,p.rs)*.61)part=0;
  }
  owner[i]=part;const q=boxes[part];q[0]=Math.min(q[0],x);q[1]=Math.min(q[1],y);q[2]=Math.max(q[2],x);q[3]=Math.max(q[3],y);
 }
 const parts={};
 const neighbors=[['ls','rs','lh','rh'],...LIMBS.map(([,a,z])=>[a,z])];
 function jointRadius(k){
  if(k.endsWith('s'))return Math.max(4,b.h*.034);
  if(k.endsWith('h'))return Math.max(5,b.h*.038);
  if(k.endsWith('e')||k.endsWith('k'))return Math.max(4,b.h*.025);
  if(k.endsWith('a'))return Math.max(3,b.h*.018);
  return Math.max(2,b.h*.012);
 }
 for(let j=0;j<boxes.length;j++){
  const box=boxes[j];if(box[2]<box[0])throw Error('Выбери фото в полный рост с видимыми руками и ногами.');
  const jointPatches=neighbors[j].map(k=>({p:p[k],r:jointRadius(k),related:neighbors.map((list,i)=>list.includes(k)?i:-1).filter(i=>i>=0)}));
  let x0=box[0]-2,y0=box[1]-2,x1=box[2]+2,y1=box[3]+2;
  for(const a of jointPatches){x0=Math.min(x0,Math.floor(a.p.x-a.r));y0=Math.min(y0,Math.floor(a.p.y-a.r));x1=Math.max(x1,Math.ceil(a.p.x+a.r));y1=Math.max(y1,Math.ceil(a.p.y+a.r));}
  x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(w-1,x1);y1=Math.min(h-1,y1);
  const c2=canvasOf(x1-x0+1,y1-y0+1),ctx=c2.getContext('2d'),out=ctx.createImageData(c2.width,c2.height),mask=new Uint8Array(c2.width*c2.height);
  let count=0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const i=y*w+x;if(data[4*i+3]<8)continue;
   const own=owner[i]===j;let opacity=own?1:0;
   if(!own){for(const a of jointPatches){
    if(!a.related.includes(owner[i]))continue;
    const dist=Math.hypot(x-a.p.x,y-a.p.y);
    opacity=Math.max(opacity,clamp((1-dist/a.r)*3.3,0,1));
   }}
   if(opacity>.035){const k=(y-y0)*c2.width+x-x0;mask[k]=1;out.data[k*4]=data[4*i];out.data[k*4+1]=data[4*i+1];out.data[k*4+2]=data[4*i+2];out.data[k*4+3]=Math.round(data[4*i+3]*opacity);if(own)count++;}
  }
  if(count<12)throw Error('Не удалось отделить фигуру целиком. Попробуй фото на однотонном фоне.');
  // Remove disconnected slivers caused by an inaccurate cut. The main connected limb remains.
  const queue=new Int32Array(mask.length),visited=new Uint8Array(mask.length);let best=[];
  for(let i=0;i<mask.length;i++)if(mask[i]&&!visited[i]){
   let a=0,z=1;queue[0]=i;visited[i]=1;
   while(a<z){const u=queue[a++],xx=u%c2.width,yy=(u/c2.width)|0;for(const [ok,v] of [[xx>0,u-1],[xx<c2.width-1,u+1],[yy>0,u-c2.width],[yy<c2.height-1,u+c2.width]])if(ok&&mask[v]&&!visited[v]){visited[v]=1;queue[z++]=v;}}
   if(z>best.length)best=Array.from(queue.subarray(0,z));
  }
  if(best.length){mask.fill(0);for(const n of best)mask[n]=1;for(let i=0;i<mask.length;i++)if(!mask[i])out.data[i*4+3]=0;}
  ctx.putImageData(out,0,0);parts[j===0?'body':LIMBS[j-1][0]]={image:c2,x:x0,y:y0};
 }
 const lens={};for(const [id,a,z] of LIMBS)lens[id]=length(p[a],p[z]);
 return {parts,p:sourceP,bounds:b,hip,shoulder:sh,lens,sourceAngle:angle(hip,sh)};
}
// Two-bone inverse kinematics. Both measured bone lengths stay constant.
function ik(origin,target,a,b,bend){
 const dx=target.x-origin.x,dy=target.y-origin.y,d=Math.hypot(dx,dy)||.00001;
 const distance=clamp(d,Math.abs(a-b)+.02,a+b-.02),ang=Math.atan2(dy,dx);
 const shoulder=ang+bend*Math.acos(clamp((a*a+distance*distance-b*b)/(2*a*distance),-1,1));
 const elbow=endpoint(origin,a,shoulder),end=endpoint(origin,distance,ang);
 return [elbow,end];
}
function rigPose(rig,f,moves){
 const p=rig.p,L=rig.lens,scale=(f.i?132:122)/rig.bounds.h;
 const dl=id=>L[id]*scale;
 const phase=f.a?f.dur-f.a:0,act=f.a?f.act:'idle',m=moves[act];
 // A smooth anticipation / impact / recovery envelope in the same 60 Hz simulation.
 let power=0;
 if(m)power=phase<=m.contact?ease01(phase/m.contact):ease01((m.dur-phase)/(m.dur-m.contact));
 const recoil=f.recoil>0&&!f.guard?clamp(f.recoil/Math.max(1,f.recoilMax),0,1):0;
 const duck=(f.crouch?1:0)*.7+clamp(f.duck/6,0,1)*.3;
 const sweep=act==='sweep'?power:0;
 const air=f.y<F?1:0;
 const walk=f.move&&!f.a&&f.y===F?Math.sin((f.walk||0)*Math.PI/4)*(f.walkDir===f.face?1:-1):0;
 const stance=clamp(length(p.lh,p.rh)*scale*.78+7,10,23);
 const footH=(Math.max(dl('lF'),dl('rF'))*.90)+2;
 const maxLeg=Math.min(dl('lT')+dl('lS'),dl('rT')+dl('rS'));
 let pelvisY=-footH-maxLeg*.90+duck*maxLeg*.30+sweep*maxLeg*.32;
 if(air)pelvisY=-footH-maxLeg*.78;
 let lean=rad(2+walk*2+power*(act==='kick'||act==='airkick'?-10:act==='sweep'?-8:act==='punch'?7:act==='uppercut'?5:act==='grab'?8:2)-recoil*15);
 const bodyAngle=-Math.PI/2-rig.sourceAngle+lean;
 const root=point((act==='punch'||act==='grab'||act==='uppercut'?power*3:0)-recoil*2,pelvisY);
 const bodyPoint=q=>add(root,rotate(point((q.x-rig.hip.x)*scale,(q.y-rig.hip.y)*scale),bodyAngle));
 const T={};for(const k of ['ls','rs','lh','rh'])T[k]=bodyPoint(p[k]);
 const guard=f.guard||f.guardPose>2&&!f.a;
 for(const side of ['l','r']){
  const front=side==='r',s=T[side+'s'];
  let u=front?65:76,v=front?-54:-66;
  if(guard){u=front?25:55;v=front?-86:-85;}
  if(act==='punch'&&front){u=mix(u,-8,power);v=mix(v,-3,power);}
  if(act==='kick'||act==='airkick'||act==='sweep'){u=mix(u,front?50:105,power*.65);v=mix(v,front?-80:-38,power*.65);}
  if(act==='uppercut'&&front){u=mix(u,-38,power);v=mix(v,-72,power);}
  if(act==='grab'){u=mix(u,front?5:-9,power);v=mix(v,front?-5:2,power);}
  if(act==='special'){u=mix(u,front?-5:14,power);v=mix(v,front?0:-14,power);}
  u+=recoil*(front?40:32);v+=recoil*(front?60:40);
  if(!f.a&&!guard){u+=(front?1:-1)*walk*6;v+=(front?-1:1)*walk*5;}
  T[side+'e']=endpoint(s,dl(side+'U'),rad(u));T[side+'w']=endpoint(T[side+'e'],dl(side+'L'),rad(v));
  const hip=T[side+'h'];
  let footX=(front?stance:-stance)+(front?walk:-walk)*8;
  let footY=-footH-(front?Math.max(0,walk):Math.max(0,-walk))*5;
  if(air){footX=front?stance+4:-stance*.5;footY-=front?12:7;}
  if(f.land>0)footY-=0;
  let ankle=point(footX,footY);
  let footAngle=front?70:82;
  if(front&&(act==='kick'||act==='airkick'||act==='sweep')){
   const leg=dl(side+'T')+dl(side+'S'),lift=act==='sweep'?Math.max(2,footH*.25):act==='airkick'?leg*.18:leg*.26;
   const hit=point(hip.x+leg*.96,act==='sweep'?Math.min(-footH,hip.y+leg*.18):hip.y-lift);
   ankle=point(mix(ankle.x,hit.x,power),mix(ankle.y,hit.y,power));footAngle=mix(footAngle,act==='sweep'?10:-20,power);
  }
  const [knee,end]=ik(hip,ankle,dl(side+'T'),dl(side+'S'),-1);
  T[side+'k']=knee;T[side+'a']=end;T[side+'t']=endpoint(end,dl(side+'F'),rad(footAngle));
 }
 return {T,scale,bodyAngle,root};
}
function drawRigPart(ctx,part,sourceAt,targetAt,a,scale){
 ctx.save();ctx.translate(targetAt.x,targetAt.y);ctx.rotate(a);ctx.scale(scale,scale);
 ctx.drawImage(part.image,part.x-sourceAt.x,part.y-sourceAt.y);ctx.restore();
}
function renderPhotoRig(ctx,rig,f,moves){
 const pose=rigPose(rig,f,moves),T=pose.T,p=rig.p;
 const one=id=>{
  const q=LIMBS.find(x=>x[0]===id);if(!q)return;const [,a,b]=q;
  drawRigPart(ctx,rig.parts[id],p[a],T[a],angle(T[a],T[b])-angle(p[a],p[b]),pose.scale);
 };
 // Far side first, followed by body and the near side; body/head remain unchanged.
 for(const id of ['lF','lS','lT','lU','lL','rF','rS','rT'])one(id);
 drawRigPart(ctx,rig.parts.body,rig.hip,pose.root,pose.bodyAngle,pose.scale);
 for(const id of ['rU','rL'])one(id);
}

// Try the original 0.11.1 one-photo cut first. Only use a background mask
// after it fails; neither a mask nor photo pixels go to a server.
// Estimate camera roll from the whole silhouette, without asking the player
// to position landmarks. Compare the centre of the head and lower body.
function silhouetteRoll(c){
 const w=c.width,h=c.height,px=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 function middle(lo,hi){
  const xs=new Float32Array(w);let n=0,ySum=0;
  for(let y=Math.round(h*lo);y<Math.round(h*hi);y++)
   for(let x=0;x<w;x++)if(px[(y*w+x)*4+3]>145){xs[x]++;n++;ySum+=y;}
  if(!n)return null;
  let sum=0;for(let x=0;x<w;x++){sum+=xs[x];if(sum>=n/2)return{x,y:ySum/n};}
 }
 const head=middle(.04,.17),legs=middle(.72,.9);
 if(!head||!legs||legs.y-head.y<h*.45)return 0;
 return clamp(Math.atan2(legs.x-head.x,legs.y-head.y),-.64,.64);
}
function rolled(source,angle){
 const sin=Math.abs(Math.sin(angle)),cos=Math.abs(Math.cos(angle)),w=source.width,h=source.height;
 const c=canvas(Math.ceil(w*cos+h*sin+12),Math.ceil(w*sin+h*cos+12)),g=c.getContext('2d',{willReadFrequently:true});
 g.translate(c.width/2,c.height/2);g.rotate(angle);g.drawImage(source,-w/2,-h/2);return c;
}
async function classicRig(source,progress,active){
 const make=c=>createPhotoRig(c,autoJoints(c));
 const w=source.width,h=source.height,px=source.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const edge=[];
 for(let x=0;x<w;x++){edge.push(x,(h-1)*w+x);}
 for(let y=1;y<h-1;y++){edge.push(y*w,y*w+w-1);}
 const transparent=edge.filter(i=>px[i*4+3]<12).length>=edge.length*.2;
 const ref=[0,1,2].map(k=>median(edge.map(i=>px[i*4+k])));
 const uniform=edge.filter(i=>Math.hypot(...ref.map((v,k)=>px[i*4+k]-v))<24).length>=edge.length*.94;
 let error;
 function inspect(c){
  const angle=silhouetteRoll(c),candidates=Math.abs(angle)>.12?[angle,0,angle*.68]:[0];
  for(const angle of candidates){
   try{return make(angle?crop(rolled(c,angle)):c);}catch(e){error=e;}
  }
 }
 if(transparent||uniform){
  try{const rig=inspect(crop(clone(source)));if(rig)return rig;}catch(e){error=e;}
 }
 progress('Отделяю фон, чтобы собрать кадры…');
 let masks;
 try{masks=await personCutouts(source);}
 catch{throw Error('Фото открыто, но инструмент удаления сложного фона не загрузился.');}
 if(!active())return null;
 // Use the fast first mask to level the photo before running the detailed
 // skin/clothes mask. Retry with the lightweight masks if the model is unavailable.
 let angle=0;
 try{angle=silhouetteRoll(crop(clone(masks[0],6)));}catch{}
 const aligned=Math.abs(angle)>.15?rolled(source,angle):source;
 if(active()){
  progress('Уточняю края фигуры…');
  try{
   const detailed=await personCutouts(aligned,{detail:true});
   if(!active())return null;
   for(const mask of detailed){
    try{const rig=inspect(crop(clone(mask,6)));if(rig)return rig;}catch(e){error=e;}
   }
  }catch(e){error=e;}
  if(aligned!==source&&active()){
   try{
    for(const mask of await personCutouts(aligned)){
     if(!active())return null;
     try{const rig=inspect(crop(clone(mask,6)));if(rig)return rig;}catch(e){error=e;}
    }
   }catch(e){error=e;}
  }
 }
 for(const mask of masks){
  try{const rig=inspect(crop(clone(mask,6)));if(rig)return rig;}catch(e){error=e;}
 }
 throw error||Error('Не удалось выделить фигуру.');
}
function posesFor(moves,tracks,slot){
 const neutral={i:slot,face:1,y:F,a:0,dur:0,act:'idle',recoil:0,recoilMax:1,guard:false,guardPose:0,duck:0,crouch:false,move:0,walk:0,walkDir:1,land:0};
 const frames={0:neutral,13:{...neutral,guard:true},20:{...neutral,recoil:1}};
 for(let i=0;i<8;i++)frames[25+i]={...neutral,move:1,walk:i};
 for(const i of [33,34])frames[i]={...neutral,duck:i===33?3:6,crouch:true};
 for(const i of [35,36,37])frames[i]={...neutral,y:F-1};
 for(const i of [38,39])frames[i]={...neutral,land:i===38?5:2};
 for(const [act,list] of Object.entries(tracks)){
   const m=moves[act];if(!m)continue;
   for(const [time,key] of list){
     if(frames[key])continue;
     frames[key]={...neutral,act,dur:m.dur,a:Math.max(1,m.dur-time),y:act==='airkick'?F-1:F};
   }
 }
 frames[21]||=frames[6]||neutral;
 return Object.entries(frames);
}
// Discard small disconnected scraps after compositing, not whole hands or shoes.
function cleanFrame(ctx,w,h){
 const img=ctx.getImageData(0,0,w,h),d=img.data,b=alphaBounds(d,w,h);
 if(!b)return null;
 const n=b.w*b.h,seen=new Uint8Array(n),q=new Int32Array(n),limit=Math.max(16,Math.min(110,Math.round(b.count*.0019)));
 const at=i=>((b.y+Math.floor(i/b.w))*w+b.x+i%b.w)*4+3;
 function add(i,end){if(!seen[i]&&d[at(i)]>8){seen[i]=1;q[end++]=i;}return end;}
 let changed=false;
 for(let spot=0;spot<n;spot++){
  if(seen[spot]||d[at(spot)]<=8)continue;
  q[0]=spot;seen[spot]=1;let end=1,x0=b.w,y0=b.h,x1=0,y1=0;
  for(let k=0;k<end;k++){
   const i=q[k],x=i%b.w,y=Math.floor(i/b.w);
   x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    if((dx||dy)&&x+dx>=0&&x+dx<b.w&&y+dy>=0&&y+dy<b.h)end=add(i+dy*b.w+dx,end);
   }
  }
  const cw=x1-x0+1,ch=y1-y0+1;
  const thin=Math.min(cw,ch)<=7||end<cw*ch*.29;
  if(end<limit||(thin&&end<limit*2.7)){
   for(let k=0;k<end;k++)d[at(q[k])]=0;changed=true;
  }
 }
 if(changed){ctx.putImageData(img,0,0);return alphaBounds(d,w,h);}
 return b;
}
export async function preparePhotoAvatar(file,{name,moves,tracks,slot=0,active,preview,progress}){
 const source=await decodePhotoCanvas(file);
 if(!active())return null;
 preview(source);
 progress('Готовлю кадры стойки, шагов и ударов…');
 const model=await classicRig(source,progress,active);
 if(!model||!active())return null;
 progress('Фигура выделена. Собираю кадры…');
 const sprite=canvasOf(520,540),ctx=sprite.getContext('2d',{willReadFrequently:true}),ax=228,ay=480,edge=1400;
 const outputs=[],frames={};let page=canvasOf(edge,edge),penX=0,penY=0,rHeight=0,usedW=0,usedH=0;
 function flush(){
   if(!usedW||!usedH)return;
   const out=canvasOf(usedW,usedH);out.getContext('2d').drawImage(page,0,0,usedW,usedH,0,0,usedW,usedH);outputs.push(out);
   page=canvasOf(edge,edge);penX=0;penY=0;rHeight=0;usedW=0;usedH=0;
 }
 let frameNum=0;
 for(const [key,state] of posesFor(moves,tracks,slot)){
   if(frameNum++%5===0){
     await new Promise(r=>setTimeout(r,0));
     if(!active())return null;
   }
   ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,sprite.width,sprite.height);ctx.setTransform(3,0,0,3,ax,ay);
   renderPhotoRig(ctx,model,state,moves);
   const b=cleanFrame(ctx,sprite.width,sprite.height);
   if(!b)continue;
   if(penX+b.w+2>edge){penX=0;penY+=rHeight;rHeight=0;}
   if(penY+b.h+2>edge)flush();
   page.getContext('2d').drawImage(sprite,b.x,b.y,b.w,b.h,penX,penY,b.w,b.h);
   frames[key]=[outputs.length,penX,penY,b.w,b.h,320+b.x-ax,435+b.y-ay];
   usedW=Math.max(usedW,penX+b.w);usedH=Math.max(usedH,penY+b.h);
   penX+=b.w+2;rHeight=Math.max(rHeight,b.h+2);
 }
 flush();
 if(!Object.hasOwn(frames,'0')||!outputs.length)throw Error('Не удалось подготовить кадры.');
 let sheets=outputs.map(c=>c.toDataURL('image/webp',.92));
 if(sheets.reduce((sum,s)=>sum+s.length,0)>4800000)sheets=outputs.map(c=>c.toDataURL('image/webp',.77));
 if(sheets.some(s=>!s.startsWith('data:image/webp;base64,')))throw Error('Этот браузер не сохранил кадры. Открой игру в Chrome.');
 return {format:'IRON-DUEL-FRAMES',version:1,name,sheets,frames};
}
