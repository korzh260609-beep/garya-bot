const vendor=new URL('./vendor/cutout-v1/',import.meta.url);
let segmenter;
function model(){
 return segmenter ||= (async()=>{
  const vision=await import(new URL('vision_bundle.mjs',vendor).href);
  const files=await vision.FilesetResolver.forVisionTasks(new URL('wasm/',vendor).href.replace(/\/$/,''));
  return vision.ImageSegmenter.createFromOptions(files,{
   baseOptions:{modelAssetPath:new URL('selfie_segmenter.tflite',vendor).href,delegate:'CPU'},
   runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true
  });
 })().catch(e=>{segmenter=null;throw e;});
}
const cn=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
async function confidence(source){
 const task=await model(),i=task.getLabels().findIndex(label=>/^(selfie|person)$/i.test(label));let confidence;
 task.segment(source,result=>{
  const mask=result.confidenceMasks?.[i<0?0:i];if(!mask)return;
  const raw=mask.getAsFloat32Array(),p=cn(mask.width,mask.height),ctx=p.getContext('2d'),im=ctx.createImageData(p.width,p.height);
  for(let j=0;j<raw.length;j++){im.data[4*j]=Math.round(raw[j]*255);im.data[4*j+3]=255;}
  ctx.putImageData(im,0,0);
  const out=cn(source.width,source.height),g=out.getContext('2d',{willReadFrequently:true});
  g.drawImage(p,0,0,out.width,out.height);confidence=g.getImageData(0,0,out.width,out.height).data;
 });
 if(!confidence)throw Error('Не удалось получить контур человека.');
 return confidence;
}
export async function personCutouts(source){
 const map=await confidence(source);
 return [.44,.34,.54].map(level=>{
  const c=cn(source.width,source.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0);
  const im=g.getImageData(0,0,c.width,c.height);
  for(let i=0;i<im.data.length;i+=4){
   const center=map[i]/255,alpha=Math.max(0,Math.min(1,(center-level)/.18));
   im.data[i+3]=Math.round(im.data[i+3]*alpha);
  }
  g.putImageData(im,0,0);
  return c;
 });
}
