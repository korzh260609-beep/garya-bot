import { mappedPhotoPose } from './photo-pose-mapping.mjs';

let detectorPromise;
const vendor = new URL('./vendor/pose-v1/', import.meta.url);
function loadDetector(){
  if(!detectorPromise) {
    detectorPromise=(async()=>{
      const {FilesetResolver, PoseLandmarker} = await import(new URL('vision_bundle.mjs',vendor).href);
      const files=await FilesetResolver.forVisionTasks(new URL('wasm/',vendor).href.replace(/\/$/,''));
      return PoseLandmarker.createFromOptions(files,{
        baseOptions:{modelAssetPath:new URL('pose_landmarker_lite.task',vendor).href,delegate:'CPU'},
        runningMode:'IMAGE',numPoses:2,outputSegmentationMasks:false,
        minPoseDetectionConfidence:.45,minPosePresenceConfidence:.45
      });
    })().catch(error=>{detectorPromise=null;throw error;});
  }
  return detectorPromise;
}

export async function detectPhotoPose(source,fallback){
  const detector=await loadDetector();
  // Image pixels are passed to the local WASM model only.
  const result=detector.detect(source);
  if(result.landmarks.length!==1)return null;
  return mappedPhotoPose(result.landmarks[0],source.width,source.height,fallback);
}
