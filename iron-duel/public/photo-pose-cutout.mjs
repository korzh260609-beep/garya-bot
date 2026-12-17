// Keep only the person component connected to the torso. Preserve source RGB.
export function cutoutAlpha(raw, mw, mh, w, h, p) {
  if (!raw || raw.length !== mw*mh || !mw || !mh || !w || !h || !p) return null;
  const sample = new Float32Array(w*h);
  for (let y=0; y<h; y++) {
    const v=Math.max(0,Math.min(mh-1,(y+.5)*mh/h-.5)), a=Math.floor(v), b=Math.min(a+1,mh-1), dy=v-a;
    for(let x=0; x<w; x++) {
      const u=Math.max(0,Math.min(mw-1,(x+.5)*mw/w-.5)), c=Math.floor(u), d=Math.min(c+1,mw-1), dx=u-c;
      sample[y*w+x]=(raw[a*mw+c]*(1-dx)+raw[a*mw+d]*dx)*(1-dy)+(raw[b*mw+c]*(1-dx)+raw[b*mw+d]*dx)*dy;
    }
  }
  const torsoX=Math.round((p.ls.x+p.rs.x+p.lh.x+p.rh.x)/4), torsoY=Math.round((p.ls.y+p.rs.y+p.lh.y+p.rh.y)/4);
  if(torsoX<0||torsoX>=w||torsoY<0||torsoY>=h||!(sample[torsoY*w+torsoX]>=.65))return null;
  const seen=new Uint8Array(w*h), queue=new Int32Array(w*h), alpha=new Uint8ClampedArray(w*h);
  let start=0,end=0;
  const offer=i=>{if(!seen[i]&&sample[i]>=.47){seen[i]=1;queue[end++]=i;}};
  offer(torsoY*w+torsoX);
  while(start<end){
    const i=queue[start++],x=i%w,y=(i/w)|0;
    alpha[i]=Math.round(255*Math.min(1,(sample[i]-.42)/.34));
    if(x>0)offer(i-1);
    if(x<w-1)offer(i+1);
    if(y>0)offer(i-w);
    if(y<h-1)offer(i+w);
  }
  if(end<w*h*.025||end>w*h*.83)return null;
  const span=(p.la.y+p.ra.y-p.ls.y-p.rs.y)/2, r=Math.max(2,Math.round(span*.04));
  // Do not silently accept a mask that drops a hand or lower leg.
  for(const k of ['lw','rw','la','ra']){
    const cx=Math.round(p[k].x),cy=Math.round(p[k].y);let on=false;
    for(let yy=Math.max(0,cy-r);yy<=Math.min(h-1,cy+r)&&!on;yy++)
      for(let xx=Math.max(0,cx-r);xx<=Math.min(w-1,cx+r);xx++)
        if(alpha[yy*w+xx]>100){on=true;break;}
    if(!on)return null;
  }
  return alpha;
}
