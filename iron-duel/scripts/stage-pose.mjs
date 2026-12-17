import { copyFile, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const vendor = new URL('public/vendor/pose-v1/', root);
const pkg = new URL('node_modules/@mediapipe/tasks-vision/', root);
const modelBase = 'https://storage.googleapis.com/mediapipe-models/';
const models = [
  ['pose_landmarker_lite.task','pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task','59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'],
  ['selfie_segmenter.tflite','image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite','191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b']
];
const digest = async file => {
  try { return createHash('sha256').update(await readFile(file)).digest('hex'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
};
const assets = ['vision_bundle.mjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm',
  'wasm/vision_wasm_nosimd_internal.js', 'wasm/vision_wasm_nosimd_internal.wasm'];
await mkdir(new URL('wasm/', vendor), { recursive: true });
for (const asset of assets) await copyFile(new URL(asset, pkg), new URL(asset, vendor));
for (const [filename,remote,expected] of models) {
const model = new URL(filename, vendor);
if (await digest(model) !== expected) {
  const temp = new URL(filename+'.partial', vendor);
  try {
    execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https',
      '--max-time', '55', '--retry', '2', '--output', fileURLToPath(temp), modelBase+remote], { stdio: 'inherit' });
    if (await digest(temp) !== expected) throw Error('Model checksum mismatch: '+filename);
    await rename(temp, model);
  } finally { await rm(temp, { force: true }); }
}
}
console.log('Prepared pinned MediaPipe pose and person-segmentation assets (CPU, local processing).');
