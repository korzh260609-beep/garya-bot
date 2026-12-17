// Photo poses are entire sprites. No landmark detection or limb transforms.
export const poses=[
 {id:'idle',name:'Стойка',hint:'Встань боком вправо, руки в защите.'},
 {id:'stepA',name:'Шаг 1',hint:'Правая нога впереди.'},
 {id:'stepB',name:'Шаг 2',hint:'Левая нога впереди.'},
 {id:'punch',name:'Удар рукой',hint:'Вытяни руку в момент удара.'},
 {id:'kick',name:'Удар ногой',hint:'Покажи положение ноги в момент удара.'},
 {id:'block',name:'Блок',hint:'Необязательно. Закройся руками.',optional:true},
 {id:'low',name:'Присед',hint:'Необязательно. Покажи низкую стойку.',optional:true},
 {id:'jump',name:'Прыжок',hint:'Необязательно. Загрузи кадр в прыжке.',optional:true}
];
const groups={
 idle:[0,1,3,4,8,9,12,15,16,17,18,19,20,38,39,46],
 stepA:[25,26,27,32],stepB:[28,29,30,31],
 punch:[2,10,11,22,24,40,42,47,48],kick:[5,6,7,21,23,41,43,44,45],
 block:[13],low:[14,33,34],jump:[35,36,37]
};
export function mapPoses(byPose){
 const frames={};
 for(const [pose,keys] of Object.entries(groups)){
   const r=byPose[pose]||byPose.idle;
   for(const key of keys)frames[key]=r;
 }
 return frames;
}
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
  const s=Math.min(1,720/Math.max(img.naturalWidth,img.naturalHeight));
  const w=Math.max(1,Math.round(img.naturalWidth*s)),h=Math.max(1,Math.round(img.naturalHeight*s));
  const source=canvas(w,h),ctx=source.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0,w,h);
  return source;
 }finally{URL.revokeObjectURL(url);}
}
export async function cropPhoto(file){
 const source=await decodePhotoCanvas(file),w=source.width,h=source.height,ctx=source.getContext('2d');
 const im=ctx.getImageData(0,0,w,h),mask=cutout(im.data,w,h);
 for(let i=0;i<mask.alpha.length;i++)im.data[i*4+3]=mask.alpha[i];
 ctx.putImageData(im,0,0);
 const crop=canvas(mask.width,mask.height);
 crop.getContext('2d').drawImage(source,mask.left,mask.top,mask.width,mask.height,0,0,mask.width,mask.height);
 return {canvas:crop,center:mask.center-mask.left};
}
export function photoPack(shots,name){
 const base=shots.get('idle');
 if(!base)throw Error('Добавь фото боевой стойки.');
 const sheets=[],byPose={};
 for(const p of poses){
  const shot=shots.get(p.id);
  if(!shot){
   if(!p.optional)throw Error('Добавь фото: '+p.name.toLowerCase()+'.');
   continue;
  }
  const c=shot.canvas;
  // Scale both axes together so no frame changes proportions.
  const s=Math.min(555/Math.max(c.width,c.height),405/base.canvas.height);
  const w=Math.max(1,Math.round(c.width*s)),h=Math.max(1,Math.round(c.height*s));
  const f=canvas(w,h);f.getContext('2d').drawImage(c,0,0,w,h);
  const sheet=f.toDataURL('image/webp',.91);
  if(!sheet.startsWith('data:image/webp;base64,'))throw Error('В этом браузере не удалось сохранить кадры. Открой игру в Chrome.');
  const foot=p.id==='jump'?386:435;
  byPose[p.id]=[sheets.length,0,0,w,h,Math.round(320-shot.center*s),foot-h];
  sheets.push(sheet);
 }
 return {format:'IRON-DUEL-FRAMES',version:1,name,sheets,frames:mapPoses(byPose)};
}
