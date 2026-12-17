// MediaPipe sides are anatomical. The sprite rig uses the sides seen in the photo.
const sides = [
  {s:11,e:13,w:15,h:23,k:25,a:27,t:31},
  {s:12,e:14,w:16,h:24,k:26,a:28,t:32},
];
const large = new Set(['s','h','k','a']);
const copy = p=>({x:p.x,y:p.y});
const inside = p=> p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
  p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1;
const good = (p,min)=>inside(p) && (p.visibility ?? 1)>=min && (p.presence ?? 1)>=min;
export function mappedPhotoPose(landmarks,width,height,fallback) {
  if(!Array.isArray(landmarks)||landmarks.length<33||width<1||height<1) return null;
  if(!good(landmarks[0],.30) || sides.some(side=>[...large].some(k=>!good(landmarks[side[k]],.43)))) return null;
  const left = landmarks[11].x <= landmarks[12].x ? 0 : 1;
  const map = [['l',sides[left]], ['r',sides[1-left]]];
  const scale = p=>({x:Math.min(width-1,p.x*width),y:Math.min(height-1,p.y*height)});
  const torso = (landmarks[23].y + landmarks[24].y - landmarks[11].y - landmarks[12].y)/2;
  if (torso<.09 || landmarks[0].y>=Math.min(landmarks[11].y,landmarks[12].y)) return null;
  const points={}; let detected=0;
  for(const [side,indices] of map) {
    const hip=landmarks[indices.h], knee=landmarks[indices.k], ankle=landmarks[indices.a];
    if(knee.y-hip.y < torso*.24 || ankle.y-knee.y < torso*.21) return null;
    for(const [k,i] of Object.entries(indices)){
      const key=side+k;
      if(good(landmarks[i],k==='t'?.45:.52)||large.has(k)) {
        points[key]=scale(landmarks[i]); detected++;
      } else if(fallback?.[key]) {
        if(k==='t'&&fallback[side+'a']&&points[side+'a']){
          const a=points[side+'a'], prior=fallback[side+'a'], foot=fallback[key];
          points[key]={x:Math.min(width-1,Math.max(0,a.x+foot.x-prior.x)),y:Math.min(height-1,Math.max(0,a.y+foot.y-prior.y))};
        }else points[key]=copy(fallback[key]);
      } else return null;
    }
  }
  // Do not call a pose automatic if the model only recovered the main torso.
  return detected>=11 ? {points,detected} : null;
}
