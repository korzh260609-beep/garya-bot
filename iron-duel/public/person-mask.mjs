const vendor=new URL('./vendor/cutout-v1/',import.meta.url);
const models=new Map();
let runtime;
function model(detail){
 if(!models.has(detail)){
  const running=(async()=>{
   const {vision,files}=await (runtime||=(async()=>{
    const vision=await import(new URL('vision_bundle.mjs',vendor).href);
    const files=await vision.FilesetResolver.forVisionTasks(new URL('wasm/',vendor).href.replace(/\/$/,''));
    return {vision,files};
   })().catch(e=>{runtime=null;throw e;}));
   const asset=detail?'selfie_multiclass_256x256.tflite':'selfie_segmenter.tflite';
   return vision.ImageSegmenter.createFromOptions(files,{
    baseOptions:{modelAssetPath:new URL(asset,vendor).href,delegate:'CPU'},
    runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true
   });
  })().catch(e=>{models.delete(detail);throw e;});
  models.set(detail,running);
 }
 return models.get(detail);
}
const cn=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
async function confidence(source,detail){
 const task=await model(detail),i=task.getLabels().findIndex(label=>/^(selfie|person)$/i.test(label));let confidence;
 task.segment(source,result=>{
  const masks=result.confidenceMasks;
  const mask=masks?.[detail?0:i<0?0:i];if(!mask||detail&&masks.length!==6)return;
  const raw=mask.getAsFloat32Array();
  const accessory=detail?masks[5].getAsFloat32Array():null;
  const p=cn(mask.width,mask.height),ctx=p.getContext('2d'),im=ctx.createImageData(p.width,p.height);
  for(let j=0;j<raw.length;j++){
   // Suppress uncertain accessories such as the phone or mirror frame without
   // discarding confident parts of the person and their clothes.
   const y=Math.floor(j/mask.width)/mask.height;
   const score=detail?1-raw[j]-(y>.68?.16:.25)*accessory[j]:raw[j];
   im.data[4*j]=Math.round(score*255);im.data[4*j+3]=255;
  }
  ctx.putImageData(im,0,0);
  const out=cn(source.width,source.height),g=out.getContext('2d',{willReadFrequently:true});
  g.drawImage(p,0,0,out.width,out.height);confidence=g.getImageData(0,0,out.width,out.height).data;
 });
 if(!confidence)throw Error('Не удалось получить контур человека.');
 return confidence;
}
export async function personCutouts(source,{detail=false}={}){
 const map=await confidence(source,detail);
 const quick=detail?await confidence(source,false).catch(()=>null):null;
 // Reinstate dark footwear only when both models detect it at least weakly.
 // Agreeing predictions keep floor pixels and furniture from filling the gap.
 if(quick){
  const w=source.width,h=source.height,edge=source.getContext('2d').getImageData(0,0,w,h).data;
  let first=h,last=0;
  for(let y=0;y<h;y++){
   let count=0;
   for(let x=0;x<w;x++){const i=(y*w+x)*4;if(edge[i+3]>100&&map[i]>148)count++;}
   if(count>w*.018){first=Math.min(first,y);last=Math.max(last,y);}
  }
  for(let y=Math.max(0,Math.floor(first+.71*(last-first)));y<=Math.min(h-1,last+Math.round(h*.025));y++)
   for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    if(map[i]>68&&quick[i]>165)map[i]=Math.max(map[i],Math.round(.55*map[i]+.45*quick[i]));
   }
 }
 return (detail?[.55,.47,.37]:[.59,.48,.37]).map(level=>{
  const c=cn(source.width,source.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0);
  const im=g.getImageData(0,0,c.width,c.height);
  for(let i=0;i<im.data.length;i+=4){
   const center=map[i]/255,alpha=Math.max(0,Math.min(1,(center-level)/.16));
   im.data[i+3]=Math.round(im.data[i+3]*alpha);
  }
  g.putImageData(im,0,0);
  return c;
 });
}
