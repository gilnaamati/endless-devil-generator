import * as THREE from './vendor/three.module.js';

// A single eye anchors both sides. A packed field uses its lowest centre on each side.
export function faceBands(outline,eyes,mouthOutline,mouthY,noseX,height,values,cheekType='cheek'){
 const chin=Math.min(...outline.map(p=>p.y));
 const fraction=(n,fallback)=>THREE.MathUtils.clamp((n??fallback)/100,0,1);
 return [-1,1].map(side=>{
  const localEyes=eyes.filter(e=>side*(e.x-noseX)>=0);
  const anchors=localEyes.length?localEyes:eyes;
  const eyeY=anchors.length?Math.min(...anchors.map(e=>e.y)):height*.15;
  const localMouth=mouthOutline.filter(p=>side*(p.x-noseX)>=0);
  const lip=localMouth.length?localMouth:mouthOutline;
  const lowerLip=lip.length?Math.min(...lip.map(p=>p.y)):-height*.25;
  const jawGap=lowerLip-chin;
  const top=eyeY+(values.cheekEyeOffset??-.28),bottom=mouthY+(values.cheekMouthOffset??.19);
  const bands=[];
  if(values.cheekExtension>0&&top>bottom){
   const naturalPeak=cheekType==='cheekbone'?.32:.5;
   // The two attachment points stay put when the flesh lifts or sags.
   const peak=THREE.MathUtils.clamp(naturalPeak-(values.cheekLift??0)/(top-bottom),.06,.94);
   bands.push({type:cheekType,top,bottom,peak,width:fraction(values.cheekExtension,0),sharpness:fraction(values.cheekSharpness,50)});
  }
  if(values.jawExtension>0&&jawGap>0)bands.push({type:'jaw',top:lowerLip-jawGap*.04,bottom:chin+jawGap*.06,width:fraction(values.jawExtension,0),sharpness:fraction(values.jawSharpness,50)});
  return bands;
 });
}

function bandWeight(y,band){
 const t=(band.top-y)/(band.top-band.bottom);
 if(t<=0||t>=1)return 0;
 if(band.type==='jaw'){
  const triangular=1-Math.abs(2*t-1);
  return THREE.MathUtils.lerp(Math.sin(Math.PI*t)**1.35,triangular**1.6,band.sharpness);
 }
 const ramp=t<=band.peak?t/band.peak:(1-t)/(1-band.peak);
 if(band.type==='cheekbone')return ramp**(1+band.sharpness*.85);
 // An elliptical cross-section keeps volume either side of the widest point.
 // Ease the last part into the shell so the cap has no crease at its roots.
 const ellipse=ramp*(2-ramp);
 return ellipse**(.55+.65*band.sharpness)*THREE.MathUtils.smoothstep(ramp,0,.24);
}

// Add fullness between the nose and the silhouette. Both the shell mesh and
// fitted details sample this surface. The rim stays joined to the rear shell.
export function cheekRelief(bands,halfWidth){
 const cheeks=bands.map(side=>side.find(b=>b.type!=='jaw'));
 if(!cheeks.some(Boolean))return;
 return (x,y,r)=>{
  const cheek=cheeks[x<0?0:1];
  if(!cheek||r>=1)return 0;
  const width=bandWeight(y,cheek);
  if(!width)return 0;
  const lateral=Math.abs(x)/halfWidth;
  if(cheek.type==='cheekbone'){
   const d=(lateral-(.48+.18*width))/(.12+.22*width);
   if(Math.abs(d)>=1)return 0;
   return halfWidth*cheek.width*width*(1-d*d)**2*Math.min(1,(1-r)*8);
  }
  // The footprint narrows towards both anchors, like a dome seen from the front.
  const d=(lateral-.76)/.55;
  const dome=Math.max(0,width*width-d*d);
  return halfWidth*cheek.width*1.35*dome**1.25*THREE.MathUtils.smoothstep(1-r,0,.22);
 };
}

export function sculptFaceOutline(outline,bands,halfWidth){
 const result=[];
 const levels=bands.map(side=>side.flatMap(b=>{
  const ys=Array.from({length:17},(_,i)=>b.bottom+(b.top-b.bottom)*i/16);
  if(b.peak!==undefined)ys.push(b.top-b.peak*(b.top-b.bottom));
  return ys;
 }));
 for(let i=0;i<outline.length;i++){
  const a=outline[i],b=outline[(i+1)%outline.length],dy=b.y-a.y,dx=b.x-a.x;
  const stops=[0];
  for(let side=0;side<2;side++)for(const y of levels[side]){
   const t=(y-a.y)/dy;
   if(t>0&&t<1&&((a.x+dx*t<0)?0:1)===side)stops.push(t);
  }
  if(a.x*b.x<0)stops.push(-a.x/dx);
  stops.sort((p,q)=>p-q);
  for(const [j,t] of stops.entries()){
   if(j&&t-stops[j-1]<1e-8)continue;
   const x=a.x+dx*t,y=a.y+dy*t;
   let push=0;
   for(const band of bands[x<0?0:1])push+=band.width*bandWeight(y,band);
   // Fade into the centreline at pointed chins and tips.
   const lateral=THREE.MathUtils.clamp(x/(halfWidth*.30),-1,1);
   result.push(new THREE.Vector2(x+lateral*halfWidth*push,y));
  }
 }
 return result;
}

// Nested elliptical slices describe the muzzle from the shell to its tip.
// Sample their envelope as a depth field so the mouth can follow the same skin.
export function snoutRelief(outline,noseY,v,mouthY){
 const depth=v.snoutProjection??0;
 if(!(depth>0))return;
 const box=new THREE.Box2().setFromPoints(outline);
 const halfWidth=(box.max.x-box.min.x)*.5*THREE.MathUtils.clamp((v.snoutWidth??70)/100,0,1);
 const top=Math.min(box.max.y,noseY+(v.snoutStart??0)),halfHeight=(top-box.min.y)*.5;
 if(halfWidth<=1e-5||halfHeight<=1e-5)return;
 const mid=top-halfHeight,centerX=(box.max.x+box.min.x)*.5;
 const taper=THREE.MathUtils.clamp((v.snoutTaper??55)/100,0,1);
 const onset=THREE.MathUtils.clamp((v.snoutTaperStart??30)/100,0,1);
 const hook=THREE.MathUtils.degToRad(THREE.MathUtils.clamp(v.snoutHook??0,-65,65));
 const aim=THREE.MathUtils.clamp(((mouthY??mid)-mid)/halfHeight,-.72,.72);
 const bend=THREE.MathUtils.clamp(Math.tan(hook)*depth*.5/halfHeight,-.48,.48)*(1-Math.abs(aim));
 const slices=Array.from({length:65},(_,i)=>{
  const t=(1-Math.cos(Math.PI*i/64))*.5;
  const narrowing=onset<1?THREE.MathUtils.smoothstep(t,onset,1)*taper:0;
  const cap=Math.sqrt(1-t**6),blend=1-.18*Math.sqrt(t);
  const w=Math.max(.0001,cap*blend*(1-.83*narrowing));
  const h=Math.max(.0001,cap*blend*(1-.66*narrowing-.23*t));
  // Sweeping the centres as the slices shrink keeps the hooked tip rounded.
  return {t,xScale:1/(w*w),yScale:1/(h*h),lift:(aim+bend*(1-h))*(1-h)};
 });
 return (x,y,r)=>{
  const dx=(x-centerX)/halfWidth,dy=(y-mid)/halfHeight,xx=dx*dx;
  if(r>=1||xx+dy*dy>=1)return 0;
  const distance=i=>{
   const slice=slices[i],off=dy-slice.lift;
   return xx*slice.xScale+off*off*slice.yScale;
  };
  let lo=0,hi=64;
  while(hi-lo>1){const i=(lo+hi)>>1;if(distance(i)<=1)lo=i;else hi=i;}
  const a=distance(lo),b=distance(hi);
  const t=THREE.MathUtils.lerp(slices[lo].t,slices[hi].t,THREE.MathUtils.clamp((1-a)/Math.max(1e-12,b-a),0,1));
  return depth*t*THREE.MathUtils.smoothstep(1-r,0,.12);
 };
}
