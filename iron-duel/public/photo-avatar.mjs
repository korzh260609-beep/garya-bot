import {personCutouts} from './person-mask.mjs?v=01218';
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
// Whole-sprite motion only: one preserved silhouette, moved as a single piece.
// Real pose-by-pose animation is still available from saved frame packs.
const walk=[[0,-2,-.054],[0,-8,-.032],[0,-13,0],[0,-6,.025],[0,-2,.051],[0,-8,.025],[0,-13,0],[0,-6,-.027]];
const move={
 1:[-15,0,-.061],2:[27,-5,.128],3:[13,0,.074],5:[-9,-12,-.067],6:[22,-18,.158],7:[6,-7,.06],
 9:[-10,0,-.055],10:[18,-9,.11],11:[18,-9,.11],13:[-8,0,-.08],14:[0,6,.16],
 19:[0,0,-.14],21:[22,-18,.15],22:[13,-26,.09],23:[18,5,.23],24:[12,-19,.09],
 33:[-9,0,.11],34:[-10,7,.19],35:[-2,-4,-.06],36:[0,-5,0],37:[3,-3,.056],38:[0,4,.09],39:[0,5,.13],
 40:[12,-23,.1],41:[15,4,.17],42:[15,-5,.08],43:[0,-11,-.035],44:[13,-14,.085],45:[18,-20,.13],
 46:[4,0,.022],47:[10,-3,.066],48:[17,-4,.103]
};
function pack(silhouette,name){
 const c=canvas(1260,1260),g=c.getContext('2d'),sheetIndex={},frames={};
 // Tile only the distinct whole-image transforms; no joint or limb processing.
 const list=Array.from({length:49},(_,i)=>i>=25&&i<=32?walk[i-25]:move[i]||[0,0,0]);
 const z=Math.min(138/silhouette.height,112/silhouette.width),w=silhouette.width*z,h=silhouette.height*z;
 for(let i=0;i<list.length;i++){
  const key=list[i].join(',');
  if(sheetIndex[key]===undefined){
   const n=Object.keys(sheetIndex).length;sheetIndex[key]=n;
   const x=(n%7)*180,y=Math.floor(n/7)*180,[dx,dy,r]=list[i];
   g.save();g.beginPath();g.rect(x,y,180,180);g.clip();
   g.translate(x+90+dx/3,y+160+dy/3);g.rotate(r);g.drawImage(silhouette,-w/2,-h,w,h);g.restore();
  }
  const q=sheetIndex[key];frames[i]=[0,(q%7)*180,Math.floor(q/7)*180,180,180,230,275];
 }
 const sheet=c.toDataURL('image/webp',.91);
 if(!sheet.startsWith('data:image/webp;base64,'))throw Error('Не удалось сохранить фото в этом браузере.');
 return {format:'IRON-DUEL-FRAMES',version:1,name,sheets:[sheet],frames};
}
export async function preparePhotoAvatar(file,{name,preview,progress,active}){
 const source=await decodePhotoCanvas(file);
 if(!active())return;
 preview(source);
 let figure;
 try{figure=crop(clone(source));}catch{
  progress('Фото открыто. Отделяю человека от фона…');
  let candidates;
  try{candidates=await personCutouts(source);}
  catch{throw Error('Фото открылось, но инструмент удаления фона не загрузился. Для первого запуска нужен интернет.');}
  if(!active())return;
  for(const c of candidates){try{figure=crop(clone(c,6));break;}catch{}}
  if(!figure)throw Error('Фото открылось, но фигуру не удалось отделить от фона.');
 }
 if(!active())return;
 return pack(figure,name);
}
