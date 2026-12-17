import { mappedPhotoPose } from './photo-pose-mapping.mjs';
import { cutoutAlpha } from './photo-pose-cutout.mjs';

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
export async function detectPhotoPose(source,fallback,clean=false){
  const model=await loadDetector();
  // Both models run locally. Only their static asset files are fetched.
  const raw=model.detect(source);
  if(raw.landmarks.length!==1)return null;
  const pose=mappedPhotoPose(raw.landmarks[0],source.width,source.height,fallback);
  if(!pose||!clean)return pose;
  const cutter=await loadSegmenter();let alpha=null;
  cutter.segment(source,result=>{
    // This pinned model labels its single confidence plane 'selfie'.
    const masks=result.confidenceMasks, labels=cutter.getLabels();
    const index=labels.findIndex(label=>/^(selfie|person)$/i.test(label));
    const mask=index>=0?masks?.[index]:null;
    if(mask)alpha=cutoutAlpha(mask.getAsFloat32Array(),mask.width,mask.height,source.width,source.height,pose.points);
  });
  return {...pose,alpha};
}
