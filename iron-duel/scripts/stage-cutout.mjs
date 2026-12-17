import {copyFile,mkdir,readFile,rename,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const dir=new URL('../public/vendor/cutout-v1/',import.meta.url);
const pkg=new URL('../node_modules/@mediapipe/tasks-vision/',import.meta.url);
await mkdir(new URL('wasm/',dir),{recursive:true});
for(const p of ['vision_bundle.mjs','wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm','wasm/vision_wasm_nosimd_internal.js','wasm/vision_wasm_nosimd_internal.wasm'])
 await copyFile(new URL(p,pkg),new URL(p,dir));
const models=[
 {name:'selfie_segmenter.tflite',sha:'191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',url:'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite'},
 {name:'selfie_multiclass_256x256.tflite',sha:'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0',url:'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite'}
];
const hash=async f=>createHash('sha256').update(await readFile(f)).digest('hex');
for(const {name,sha,url} of models){
 const model=new URL(name,dir),tmp=new URL(name+'.partial',dir);
 if(await hash(model).catch(()=>null)===sha)continue;
 try{
  execFileSync('curl',['-fsSL','--proto','=https','--max-time','70','--retry','2','-o',fileURLToPath(tmp),url],{stdio:'inherit'});
  if(await hash(tmp)!==sha)throw Error('Unexpected person mask model checksum: '+name);
  await rename(tmp,model);
 }finally{await rm(tmp,{force:true});}
}
console.log('Prepared both pinned CPU masks; no pose detector.');
