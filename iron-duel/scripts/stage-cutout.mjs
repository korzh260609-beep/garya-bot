import {copyFile,mkdir,readFile,rename,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const dir=new URL('../public/vendor/cutout-v1/',import.meta.url);
const pkg=new URL('../node_modules/@mediapipe/tasks-vision/',import.meta.url);
await mkdir(new URL('wasm/',dir),{recursive:true});
for(const p of ['vision_bundle.mjs','wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm','wasm/vision_wasm_nosimd_internal.js','wasm/vision_wasm_nosimd_internal.wasm'])
 await copyFile(new URL(p,pkg),new URL(p,dir));
const model=new URL('selfie_segmenter.tflite',dir), tmp=new URL('selfie_segmenter.partial',dir);
const checksum='191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b';
const hash=async f=>createHash('sha256').update(await readFile(f)).digest('hex');
if(await hash(model).catch(()=>null)!==checksum){
 try{
  execFileSync('curl',['-fsSL','--proto','=https','--max-time','45','--retry','2','-o',fileURLToPath(tmp),'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite'],{stdio:'inherit'});
  if(await hash(tmp)!==checksum)throw Error('Unexpected person mask model checksum');
  await rename(tmp,model);
 }finally{await rm(tmp,{force:true});}
}
console.log('Prepared the pinned CPU person mask model; no pose detector.');
