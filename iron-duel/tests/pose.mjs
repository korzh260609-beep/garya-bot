import assert from 'node:assert/strict';
import {mappedPhotoPose} from '../public/photo-pose-mapping.mjs';

function standing(){
 const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
 const put=(i,x,y)=>points[i]={x,y,visibility:.91,presence:.95};
 put(0,.5,.105);
 for(const [sgn,indices] of [[1,[11,13,15,23,25,27,31]],[-1,[12,14,16,24,26,28,32]]]){
  const xs=[.11,.15,.23,.074,.095,.12,.143],ys=[.24,.365,.495,.515,.708,.898,.933];
  for(let k=0;k<7;k++)put(indices[k],.5+sgn*xs[k],ys[k]);
 }
 return points;
}
const standard=standing();
const a=mappedPhotoPose(standard,400,720,null);
assert.equal(a.detected,14);
assert.ok(a.points.ls.x<a.points.rs.x);
assert.ok(a.points.lw.x<a.points.ls.x);
assert.ok(a.points.lk.y<a.points.la.y);
for(const p of Object.values(a.points))assert.ok(p.x>=0&&p.x<400&&p.y>=0&&p.y<720);
const mirrored=standard.map(p=>({...p,x:1-p.x}));
const m=mappedPhotoPose(mirrored,400,720,null);
assert.ok(m.points.ls.x<m.points.rs.x&&m.points.lw.x<m.points.ls.x);
const cropped=standing();cropped[27].y=1.1;
assert.equal(mappedPhotoPose(cropped,400,720,a.points),null);
const uncertain=standing();uncertain[23].visibility=.2;
assert.equal(mappedPhotoPose(uncertain,400,720,a.points),null);
const low=standing();low[15].visibility=.2;
const partial=mappedPhotoPose(low,400,720,a.points);
assert.equal(partial.detected,13);
assert.deepEqual(partial.points.rw,a.points.rw);
const folded=standing();folded[26].y=.535;
assert.equal(mappedPhotoPose(folded,400,720,a.points),null);
console.log('PASS: local pose mapping, left/right, dimensions, cropped and low-confidence fallback.');
