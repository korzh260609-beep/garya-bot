import { mappedPhotoPose } from './photo-pose-mapping.mjs';
import { cutoutAlpha } from './photo-pose-cutout.mjs?v=0123b';

let runtime, detector, segmenter;
const vendor = new URL('./vendor/pose-v1/', import.meta.url);
function loadRuntime(){
  return runtime ||= (async()=>{
    const vision=await import(new URL('vision_bundle.mjs',vendor).href);
    const files=await vision.FilesetResolver.forVisionTasks(new URL('wasm/',vendor).href.replace(/\/$/,''));
    return {vision,files};
  })().catch(error=>{runtime=null;throw error;});
}
function loadDetector(){
  return detector ||= loadRuntime().then(({vision,files})=>vision.PoseLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:new URL('pose_landmarker_lite.task',vendor).href,delegate:'CPU'},
    runningMode:'IMAGE',numPoses:2,outputSegmentationMasks:false,
    minPoseDetectionConfidence:.45,minPosePresenceConfidence:.45
  })).catch(error=>{detector=null;throw error;});
}
function loadSegmenter(){
  return segmenter ||= loadRuntime().then(({vision,files})=>vision.ImageSegmenter.createFromOptions(files,{
    baseOptions:{modelAssetPath:new URL('selfie_segmenter.tflite',vendor).href,delegate:'CPU'},
    runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true
  })).catch(error=>{segmenter=null;throw error;});
}
// Level a tilted portrait for segmentation, then project the mask back onto
// the untouched source. Joint coordinates and the original pixels do not move.
function levelForAngle(source,angle){
  const w=source.width,h=source.height;
  if(Math.abs(angle)<.16||Math.abs(angle)>.78)return null;
  const c=Math.cos(angle),s=Math.abs(Math.sin(angle)),canvas=document.createElement('canvas');
  canvas.width=Math.ceil(w*c+h*s);canvas.height=Math.ceil(h*c+w*s);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#747474';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(-angle);
  ctx.drawImage(source,-w/2,-h/2);
  return {canvas,angle};
}
function shoulderAngle(p){
  return Math.atan2(p.ls.x+p.rs.x-p.lh.x-p.rh.x,p.lh.y+p.rh.y-p.ls.y-p.rs.y);
}
function transformPoints(points,from,to,angle){
  if(!points)return null;
  const c=Math.cos(angle),s=Math.sin(angle);
  return Object.fromEntries(Object.entries(points).map(([k,p])=>{
    const x=p.x-from.width/2,y=p.y-from.height/2;
    return [k,{x:x*c-y*s+to.width/2,y:x*s+y*c+to.height/2}];
  }));
}
function croppedLevel(level,source,pose){
  if(!level)return null;
  const p=transformPoints(pose.points,source,level.canvas,-level.angle),q=Object.values(p);
  const shoulders=(p.ls.y+p.rs.y)/2,hips=(p.lh.y+p.rh.y)/2;
  const span=Math.max(...q.map(a=>a.y))-shoulders;
  const pad=Math.max(12,span*.16);
  const x=Math.max(0,Math.floor(Math.min(...q.map(a=>a.x))-pad)),
    y=Math.max(0,Math.floor(Math.min(shoulders-(hips-shoulders)*.85,...q.map(a=>a.y))-pad*.45));
  const w=Math.min(level.canvas.width,Math.ceil(Math.max(...q.map(a=>a.x))+pad))-x;
  const h=Math.min(level.canvas.height,Math.ceil(Math.max(...q.map(a=>a.y))+pad*.60))-y;
  if(w<60||h<100)return {...level,x:0,y:0,full:level.canvas};
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  canvas.getContext('2d').drawImage(level.canvas,x,y,w,h,0,0,w,h);
  return {canvas,x,y,angle:level.angle,full:level.canvas};
}
function sourceConfidence(mask,level,w,h){
  const raw=mask.getAsFloat32Array();
  if(!level)return {raw,width:mask.width,height:mask.height};
  const plane=document.createElement('canvas');plane.width=mask.width;plane.height=mask.height;
  const ctx=plane.getContext('2d'),p=ctx.createImageData(plane.width,plane.height);
  for(let i=0;i<raw.length;i++){p.data[4*i]=Math.round(255*raw[i]);p.data[4*i+3]=255;}
  ctx.putImageData(p,0,0);
  const aligned=document.createElement('canvas');aligned.width=w;aligned.height=h;
  const out=aligned.getContext('2d');
  out.translate(w/2,h/2);out.rotate(level.angle);
  const tw=level.canvas.width,th=level.canvas.height;
  out.drawImage(plane,level.x-level.full.width/2,level.y-level.full.height/2,tw,th);
  const bytes=out.getImageData(0,0,w,h).data,conf=new Float32Array(w*h);
  for(let i=0;i<conf.length;i++)conf[i]=bytes[4*i]/255;
  return {raw:conf,width:w,height:h};
}
export async function detectPhotoPose(source,fallback,clean=false){
  const model=await loadDetector();
  // Both models run locally. Only their static asset files are fetched.
  const raw=model.detect(source);
  if(raw.landmarks.length>1)return null;
  const w=source.width,h=source.height;
  let pose=mappedPhotoPose(raw.landmarks[0],w,h,fallback),level=null;
  if(!pose&&clean){
    const lm=raw.landmarks[0],f=lm?.length>=25;
    const estimate=f?Math.atan2((lm[11].x+lm[12].x-lm[23].x-lm[24].x)*w,(lm[23].y+lm[24].y-lm[11].y-lm[12].y)*h):null;
    const candidates=estimate!==null&&Math.abs(estimate)>.16&&Math.abs(estimate)<.78?[estimate,.42,-.42]:[.42,-.42];
    for(const angle of candidates){
      level=levelForAngle(source,angle);
      const l=level.canvas, landmarks=model.detect(l).landmarks;
      if(landmarks.length!==1)continue;
      const rotated=mappedPhotoPose(landmarks[0],l.width,l.height,transformPoints(fallback,source,l,-angle));
      if(!rotated)continue;
      const points=transformPoints(rotated.points,l,source,angle);
      if(Object.values(points).some(p=>p.x<0||p.y<0||p.x>=w||p.y>=h))continue;
      pose={...rotated,points};break;
    }
  }
  if(!pose||!clean)return pose;
  level ||= levelForAngle(source,shoulderAngle(pose.points));
  const cutter=await loadSegmenter(),index=cutter.getLabels().findIndex(label=>/^(selfie|person)$/i.test(label));
  function segment(level){
    let alpha=null;
    cutter.segment(level?.canvas??source,result=>{
      // This pinned model labels its single confidence plane 'selfie'.
      const mask=index>=0?result.confidenceMasks?.[index]:null;
      if(!mask)return;
      const c=sourceConfidence(mask,level,w,h);
      alpha=cutoutAlpha(c.raw,c.width,c.height,w,h,pose.points);
    });
    return alpha;
  }
  return {...pose,alpha:(level&&segment(croppedLevel(level,source,pose)))||segment(null)};
}
