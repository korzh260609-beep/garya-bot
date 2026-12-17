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
  function build(strict){
    const reach=new Uint8Array(w*h), queue=new Int32Array(w*h), alpha=new Uint8ClampedArray(w*h);
    const span=(p.la.y+p.ra.y-p.ls.y-p.rs.y)/2, r=Math.max(2,Math.round(span*.04));
    let start=0,end=0;
    function offer(i,depth,min){
      if(!reach[i]&&sample[i]>=min){reach[i]=depth;queue[end++]=i;}
    }
    function neighbours(i,depth,min){
      const x=i%w,y=(i/w)|0;
      if(x>0)offer(i-1,depth,min);
      if(x<w-1)offer(i+1,depth,min);
      if(y>0)offer(i-w,depth,min);
      if(y<h-1)offer(i+w,depth,min);
    }
    // Grow the high-confidence body first. A weak bridge must not pull in a
    // whole background object, even if the object itself scored strongly.
    offer(torsoY*w+torsoX,1,.65);
    while(start<end)neighbours(queue[start++],1,strict?.70:.47);
    if(end<w*h*.018)return null;
    // Restore only the near edge of that body so small contours remain smooth.
    const edge=strict?Math.max(2,Math.min(5,Math.round(span*.013))):0;
    start=0;
    while(start<end){
      const i=queue[start++],depth=reach[i];
      alpha[i]=Math.round(255*Math.min(1,(sample[i]-.42)/.34));
      if(depth<=edge)neighbours(i,depth+1,.47);
    }
    if(end<w*h*.025||end>w*h*.83)return null;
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
  // Refined contour first; preserve the earlier mask if refinement clips a limb.
  return build(true)||build(false);
}
