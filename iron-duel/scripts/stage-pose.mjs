import { copyFile, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const vendor = new URL('public/vendor/pose-v1/', root);
const pkg = new URL('node_modules/@mediapipe/tasks-vision/', root);
const modelURL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const expected = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a';
const digest = async file => {
  try { return createHash('sha256').update(await readFile(file)).digest('hex'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
};
const assets = ['vision_bundle.mjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm',
  'wasm/vision_wasm_nosimd_internal.js', 'wasm/vision_wasm_nosimd_internal.wasm'];
await mkdir(new URL('wasm/', vendor), { recursive: true });
for (const asset of assets) await copyFile(new URL(asset, pkg), new URL(asset, vendor));
const model = new URL('pose_landmarker_lite.task', vendor);
if (await digest(model) !== expected) {
  const temp = new URL('pose_landmarker_lite.task.partial', vendor);
  try {
    execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https',
      '--max-time', '55', '--retry', '2', '--output', fileURLToPath(temp), modelURL], { stdio: 'inherit' });
    if (await digest(temp) !== expected) throw Error('Pose model checksum mismatch.');
    await rename(temp, model);
  } finally { await rm(temp, { force: true }); }
}
console.log('Prepared pinned MediaPipe Pose Landmarker assets (CPU, local photo processing).');
