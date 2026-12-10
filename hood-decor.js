import * as THREE from './vendor/three.module.js';
import {FINGER_POSITIONS,FINGER_INDICES} from './finger-mesh.js';
import {hoodEyeGeometry} from './halo-eye-assets.js';
import {seeded} from './schema.js';

function finger(bend){
 const pos=new THREE.Float32BufferAttribute(FINGER_POSITIONS.slice(),3);
 for(let i=0;i<pos.count;i++){
  const y=pos.getY(i),z=pos.getZ(i);
  let by=y,bz=z;
  // Bend the distal joint first in its own local frame, then the proximal joint.
  for(const [joint,share] of [[.625,.4],[.264,.6]]){
   const a=bend*share*THREE.MathUtils.smoothstep(y,joint-.055,joint+.055),dy=by-joint;
   by=joint+dy*Math.cos(a)-bz*Math.sin(a);bz=dy*Math.sin(a)+bz*Math.cos(a);
  }
  pos.setY(i,by);pos.setZ(i,bz);
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',pos);g.setIndex(new THREE.Uint16BufferAttribute(FINGER_INDICES,1));g.computeVertexNormals();return g;
}
// Horizontal sections follow the full height of the actual back, including detached
// strands or vertebrae. For each bearing take the outermost surface at that height.
function backSections(meshes){
 const faces=[],bounds=new THREE.Box3();
 for(const mesh of meshes){
  mesh.updateMatrixWorld(true);
  const g=mesh.geometry,pos=g.attributes.position,index=g.index,vertices=[];
  for(let i=0;i<pos.count;i++){
   const v=new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
   vertices.push(v);bounds.expandByPoint(v);
  }
  for(let i=0;i<(index?.count??pos.count);i+=3){
   const a=vertices[index?index.getX(i):i],b=vertices[index?index.getX(i+1):i+1],c=vertices[index?index.getX(i+2):i+2];
   const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y);
   if(hi>lo)faces.push({corners:[a,b,c],normal:THREE.Triangle.getNormal(a,b,c,new THREE.Vector3()),lo,hi});
  }
 }
 const cache=new Map();
 function section(y){
  if(cache.has(y))return cache.get(y);
  const segments=[],box=new THREE.Box3();
  for(const {corners,normal,lo,hi} of faces){
   if(y<lo||y>=hi)continue;
   const ends=[];
   for(let i=0;i<3;i++){
    const a=corners[i],b=corners[(i+1)%3];if((a.y>y)===(b.y>y))continue;
    ends.push(a.clone().lerp(b,(y-a.y)/(b.y-a.y)));
   }
   if(ends.length===2){segments.push({a:ends[0],b:ends[1],normal});for(const v of ends)box.expandByPoint(v);}
  }
  const slice={segments,center:box.getCenter(new THREE.Vector3())};cache.set(y,slice);return slice;
 }
 function mount(az,y){
  let slice=section(y);
  if(!slice.segments.length){
   // A requested height can land between vertebrae. Snap to the closest real section.
   if(!faces.length)return null;
   let closest=Infinity,at=y;
   for(const f of faces){
    const t=THREE.MathUtils.clamp(y,f.lo+(f.hi-f.lo)*.001,f.hi-(f.hi-f.lo)*.001);
    if(Math.abs(t-y)<closest){at=t;closest=Math.abs(t-y);}
   }
   slice=section(at);
  }
  const dx=Math.sin(az),dz=Math.cos(az),{center}=slice;
  let distance=-Infinity,hit=null,nearest=null,cosine=-Infinity;
  for(const {a,b,normal} of slice.segments){
   const ax=a.x-center.x,az0=a.z-center.z,bx=b.x-a.x,bz=b.z-a.z,det=dx*bz-dz*bx;
   if(Math.abs(det)>1e-10){
    const t=(ax*bz-az0*bx)/det,u=(ax*dz-az0*dx)/det;
    if(t>=0&&t>distance&&u>=0&&u<=1){distance=t;hit={point:a.clone().lerp(b,u),normal};}
   }
   if(!hit)for(const p of [a,b]){
    const x=p.x-center.x,z=p.z-center.z,c=(x*dx+z*dz)/(Math.hypot(x,z)||1);
    if(c>cosine){cosine=c;nearest={point:p,normal};}
   }
  }
  const n=hit||nearest;if(!n)return null;
  const normal=n.normal.clone();if(normal.x*dx+normal.z*dz<0)normal.negate();
  return {point:n.point,normal,az,y};
 }
 // Equal angles bunch up where a drape is thin or flares sharply. Measure the
 // accessible contour, then space the ornaments by distance along it.
 const contours=new Map();
 function mountAtFraction(u,y,gap){
  if(!contours.has(y)){
   const samples=[];
   for(let i=0;i<=64;i++){
    const az=gap*.5+i/64*(2*Math.PI-gap),node=mount(az,y);
    if(!node)continue;
    const prev=samples[samples.length-1];
    samples.push({node,length:prev?prev.length+node.point.distanceTo(prev.node.point):0});
   }
   contours.set(y,samples);
  }
  const samples=contours.get(y);
  if(!samples.length)return null;
  const target=u*samples[samples.length-1].length;
  let i=1;while(i<samples.length-1&&samples[i].length<target)i++;
  const a=samples[i-1],b=samples[i];
  if(!b)return a.node;
  const t=(target-a.length)/(b.length-a.length||1);
  return mount(THREE.MathUtils.lerp(a.node.az,b.node.az,t),y);
 }
 return {bounds,mount,mountAtFraction};
}
export function addHoodDecor({part,surfaces,seed,add,material,tube,value,variableTube}){
 if(!surfaces.length)return;
 const rng=seeded((part.placementSeed??seed)^0x3e554aa),count=THREE.MathUtils.clamp(Math.round(value(part,'count',18)),1,64);
 const size=THREE.MathUtils.clamp(value(part,'size',.22),.008,2),woven=part.distribution!=='scatter';
 const {bounds,mount,mountAtFraction}=backSections(surfaces),height=bounds.max.y-bounds.min.y;
 const margin=k=>THREE.MathUtils.clamp(value(part,k,0)/100,0,.49);
 const bottom=bounds.min.y+height*margin('bottomMargin'),top=bounds.max.y-height*margin('topMargin');
 const gap=THREE.MathUtils.degToRad(THREE.MathUtils.clamp(value(part,'frontGap',0),0,350));
 const rows=Math.max(1,Math.round(Math.sqrt(count*.65))),rings=[],up=new THREE.Vector3(0,1,0);
 for(let row=0;row<rows;row++){
  const cols=Math.floor(count/rows)+(row<count%rows?1:0),ring=[];rings.push(ring);
  for(let col=0;col<cols;col++){
   // Jitter within angular and height bands so scatter still reaches each region.
   const u=(col+(woven?.5:.08+.84*rng()))/cols;
   const v=woven?(rows===1?.5:(row+.15)/(rows-1+.30)):(row+.06+.88*rng())/rows;
   const y=THREE.MathUtils.lerp(bottom,top,v);
   const node=mountAtFraction(u,y,gap);ring.push(node);if(!node)continue;
   const {point,normal}=node,origin=point.clone().addScaledVector(normal,-size*.055);
   const axis=new THREE.Quaternion().setFromUnitVectors(up,normal);
   const roll=new THREE.Quaternion().setFromAxisAngle(up,(rng()-.5)*(part.type==='eyes'?.28:Math.PI*2));axis.multiply(roll);
   const put=(geometry,mat,name,scale)=>{
    if (!mat.userData.eyeDetailTone) {
     const positions=geometry.attributes.position;
     geometry.computeBoundingBox();
     const {min,max}=geometry.boundingBox;
     const progress=Float32Array.from({length:positions.count},(_,i)=>
      part.type==='horns' ? geometry.attributes.uv.getY(i) : (positions.getY(i)-min.y)/(max.y-min.y || 1));
     geometry.setAttribute('ornamentProgress',new THREE.BufferAttribute(progress,1));
    }
    const mesh=add(geometry,mat,part,name,origin);
    if(mesh){mesh.quaternion.copy(axis);mesh.scale.setScalar(scale);}
   };
   const mat=material('hoodDecor');
   if(part.type==='fingers'){
    const bend=rng()*THREE.MathUtils.degToRad(THREE.MathUtils.clamp(value(part,'bend',75),0,160));
    put(finger(bend),mat,'Hood_Finger',size*(2.3+rng()*.65));
   }else if(part.type==='eyes'||part.type==='eyeballs'){
    for(const {geometry,tone} of hoodEyeGeometry(part.type==='eyes',rng()*2-1,rng()*2-1)){
     put(geometry,material('hoodDecor',tone),'Hood_Eye_'+tone,size);
    }
   }else if(part.type==='horns'){
    const c=value(part,'curve',.55);
    put(variableTube([[0,0,0],[.08,.8,.04],[c,1.52,.12],[c*1.9,1.95,-.14]],.43,.012,16,10),mat,'Hood_Horn',size*1.35);
   }else if(part.type==='spikes'){
    put(new THREE.ConeGeometry(.54,2.4,12).translate(0,1.2,0),mat,'Hood_Spike',size);
   }else{
    put(new THREE.SphereGeometry(1,16,8,0,2*Math.PI,0,Math.PI/2),mat,'Hood_Dome',size);
   }
  }
 }
 if(!woven)return;
 // Sample the surface between crossings so the threads follow the hood. Warp and weft
 // alternate height at each crossing, including at the ends of adjacent segments.
 const radius=Math.min(.025,size*.095);
 for(const [row,ring] of rings.entries())for(const [col,a] of ring.entries()){
  if(!a)continue;
  const next=rings[row+1],right=col+1<ring.length?ring[col+1]:gap===0&&ring.length>2?ring[0]:null;
  const below=next?.[Math.min(next.length-1,Math.floor((col+.5)*next.length/ring.length))];
  for(const [b,sign] of [[right,1],[below,-1]]){
   if(!b||a===b)continue;
   const azEnd=sign===1&&b.az<a.az?b.az+2*Math.PI:b.az;
   const parity=(row+col)%2?-1:1,points=[];
   for(let k=0;k<=8;k++){
    const t=k/8,n=k===0?a:k===8?b:mount(THREE.MathUtils.lerp(a.az,azEnd,t),THREE.MathUtils.lerp(a.y,b.y,t));
    if(n)points.push(n.point.clone().addScaledVector(n.normal,radius*(1.15+sign*parity*Math.cos(Math.PI*t))));
   }
   if(points.length>=3)tube(part,points,radius,radius,material('hoodDecor','dark'),'Hood_Weave');
  }
 }
}
