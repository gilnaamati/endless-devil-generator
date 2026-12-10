import {faceBands,sculptFaceOutline,cheekRelief,snoutRelief} from './face-contours.js';
import {neighborInk} from './dither-composition.js';
import {paintMaskShell} from './mask-paint.js';
import {eyeFootprint,irisProfile,irisGeometry} from './eye-iris.js';
import {addHoodDecor} from './hood-decor.js';
import {haloGeometry} from './halo-eye-assets.js';
import {frameTransitionSettings,paintFrameGradient} from './frame-transition.js';
import {splitNoseBase} from './nose-base.js';
import {fuseShell} from './shell-fusion.js';
import * as THREE from './vendor/three.module.js';
import { addDetails } from './details-geometry.js';
import { addNostrils } from './nostril-geometry.js';
import { buildEyeOrnaments } from './eye-ornaments.js';
import { snoutLipWall, mouthSeatClearance, maskSurface, maskShell, shellWithMouthCut, simplifyLip, triangulateRegions, rearVolume, cowlDrape, loft, refineProjection } from './head-surfaces.js';
import { skull, vertebra } from './anatomy-meshes.js';
import { mouthFamily, seeded } from './schema.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const positive = (x, fallback = .1) => Math.max(.0005, Math.abs(Number.isFinite(x) ? x : fallback));
const eyeTones={sclera:0xe9ddd2,iris:0x44877c,pupil:0x15151a,lid:0xb48076,lash:0x302728,glint:0xfff9eb};
const defaultColors = {maskPaint:0x889694,gums:0xa65d6a,halo:0xceaf63,hoodDecor:0xa48765,head:0x9caaa8,eye:0x121522,iris:0x46a59c,pupil:0x281e31,eyeAddon:0xd9bb7c,nose:0xa8bec4,nostrils:0x111422,mouth:0x798c8c,rim:0xc2a17a,teeth:0xeee4c6,toothShape:0xeee4c6,tongue:0xbf8199,frame:0x9b947e,back:0x53656b,surface:0x665a40,attachments:0xb3a180};

function value(part, key, fallback, aliases = []) {
  const values = part?.values || {};
  for (const name of [key, ...aliases]) {
    const raw = values[name];
    const n = typeof raw === 'object' && raw !== null ? raw.value : raw;
    if (Number.isFinite(Number(n)) && n !== '' && n !== null && n !== undefined) return Number(n);
  }
  return fallback;
}
function radians(part, key = 'rotation', fallback = 0) { return (value(part,key,fallback)%360) * Math.PI / 180; }
function polygonArea(points) { return points.reduce((a,p,i)=>{const q=points[(i+1)%points.length];return a+p.x*q.y-q.x*p.y;},0)*.5; }
function asShape(points) {
  const shape = new THREE.Shape();
  if (!points.length) return shape;
  shape.moveTo(points[0].x,points[0].y);
  for(let i=1;i<points.length;i++) shape.lineTo(points[i].x,points[i].y);
  shape.closePath();
  return shape;
}
function polygon(points) { return points.map(p=>new THREE.Vector2(...p)); }
function ellipsePoints(w,h,n=40) { return Array.from({length:n},(_,i)=>new THREE.Vector2(Math.cos(i/n*TAU)*w/2,Math.sin(i/n*TAU)*h/2)); }
function roundedRect(w,h,r) {
  r=clamp(Math.abs(r),0,Math.min(w,h)/2);
  if(r<.00001)return polygon([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]);
  const result=[];
  for(let corner=0;corner<4;corner++) {
    const cx=corner===0||corner===3?w/2-r:-w/2+r;
    const cy=corner<2?h/2-r:-h/2+r;
    for(let i=0;i<6;i++) {const a=corner*Math.PI/2+i/5*Math.PI/2;result.push(new THREE.Vector2(cx+r*Math.cos(a),cy+r*Math.sin(a)));}
  }
  return result;
}
function rotate2(p,a) { return new THREE.Vector2(p.x*Math.cos(a)-p.y*Math.sin(a),p.x*Math.sin(a)+p.y*Math.cos(a)); }
function smoothContour(points, n=56) {
  if(points.length<4) return points;
  const c=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p.x,p.y,0)),true,'centripetal');
  return c.getPoints(n).slice(0,-1).map(p=>new THREE.Vector2(p.x,p.y));
}
function softenPolygon(points, amount=0) {
  const cut=clamp(amount,0,.98)*.45;
  if(cut<.0001)return points;
  const out=[];
  for(let i=0;i<points.length;i++){
    const p=points[i],a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length];
    const enter=p.clone().lerp(a,cut),exit=p.clone().lerp(b,cut);
    for(let j=0;j<=7;j++){const t=j/7;out.push(new THREE.Vector2((1-t)**2*enter.x+2*(1-t)*t*p.x+t*t*exit.x,(1-t)**2*enter.y+2*(1-t)*t*p.y+t*t*exit.y));}
  }
  return out;
}
function superEllipse(w,h,roundness=1,n=64) {
  const power=mix(.18,1,clamp(roundness,0,1));
  return Array.from({length:n},(_,i)=>{const a=i/n*TAU,c=Math.cos(a),s=Math.sin(a);return new THREE.Vector2(Math.sign(c)*Math.abs(c)**power*w*.5,Math.sign(s)*Math.abs(s)**power*h*.5);});
}
function ringGeometry(points, width, depth, roundness=1, taper=0, closed=true) {
  const N=points.length, C=8, pos=[],uv=[],indices=[];
  const signed=polygonArea(points)<0?-1:1;
  width=positive(width);depth=positive(depth);
  const exponent=mix(.18,1,clamp(roundness,0,1));
  for(let i=0;i<N;i++) {
    const p=points[i],a=points[closed?(i+N-1)%N:Math.max(i-1,0)],b=points[closed?(i+1)%N:Math.min(i+1,N-1)];
    const t=new THREE.Vector2().subVectors(b,a).normalize();
    const n=new THREE.Vector2(t.y,-t.x).multiplyScalar(signed);
    for(let j=0;j<C;j++) {
      const th=j/C*TAU, c=Math.sign(Math.cos(th))*Math.abs(Math.cos(th))**exponent,s=Math.sign(Math.sin(th))*Math.abs(Math.sin(th))**exponent;
      const u=c*width*.5*(1-clamp(taper,-2,2)*(s+1)*.25);
      pos.push(p.x+n.x*u,p.y+n.y*u,(s+1)*depth*.5);
      uv.push(i/N,j/C);
    }
  }
  for(let i=0;i<(closed?N:N-1);i++)for(let j=0;j<C;j++) {const a=i*C+j,b=((i+1)%N)*C+j,c=((i+1)%N)*C+(j+1)%C,d=i*C+(j+1)%C;indices.push(a,b,d,b,c,d);}
  if(!closed)for(let j=1;j<C-1;j++){
    const last=(N-1)*C;
    indices.push(0,j,j+1,last,last+j+1,last+j);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
function variableTube(points, radius, tipRadius=radius, segments=32, radial=10) {
  const curve = new THREE.CatmullRomCurve3(points.map(p=>p.isVector3?p:new THREE.Vector3(...p)),false,'centripetal');
  const frames=curve.computeFrenetFrames(segments,false),pos=[],uv=[],idx=[];
  for(let i=0;i<=segments;i++) {
    const t=i/segments,p=curve.getPointAt(t), r=typeof radius==='function'?radius(t):mix(radius,tipRadius,t);
    for(let j=0;j<=radial;j++){const a=j/radial*TAU,n=frames.normals[i],b=frames.binormals[i];pos.push(p.x+r*(Math.cos(a)*n.x+Math.sin(a)*b.x),p.y+r*(Math.cos(a)*n.y+Math.sin(a)*b.y),p.z+r*(Math.cos(a)*n.z+Math.sin(a)*b.z));uv.push(j/radial,t);}
  }
  for(let i=0;i<segments;i++)for(let j=0;j<radial;j++){const a=i*(radial+1)+j,b=(i+1)*(radial+1)+j;idx.push(a,b,a+1,b,b+1,a+1);}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(idx);geometry.computeVertexNormals();return geometry;
}

// Sample rows on the same outline used for the aperture and rim.
function outlineEdges(points,width){
  const cache=new Map();
  const at=t=>{
    if(cache.has(t))return cache.get(t);
    const x=(t-.5)*width;
    let highest=-Infinity,lowest=Infinity;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      if(x<Math.min(a.x,b.x)||x>Math.max(a.x,b.x))continue;
      if(a.x===b.x){
        highest=Math.max(highest,a.y,b.y);lowest=Math.min(lowest,a.y,b.y);
      }else{
        const y=mix(a.y,b.y,(x-a.x)/(b.x-a.x));
        highest=Math.max(highest,y);lowest=Math.min(lowest,y);
      }
    }
    const pair=Number.isFinite(highest)?[highest,lowest]:[0,0];
    cache.set(t,pair);
    return pair;
  };
  return [t=>at(t)[0],t=>at(t)[1]];
}

/** Shared contour builder for eye and mouth shapes; numeric input is never written back. */
export function makeContour(type, width, height, values={}) {
  const w=positive(width),h=positive(height),v=(k,d)=>Number.isFinite(Number(values[k]))?Number(values[k]):d;
  const family=mouthFamily(type);
  let points=[],upper,lower,profileWidth=w;
  const arch=t=>Math.max(0,Math.sin(Math.PI*clamp(t,0,1)));
  if(['band','curvedBand','crescentBand'].includes(type)) {
    const bend=v('curve',v('curvature',v('upperCurve',v('topCurve',.8)))), thickness=positive(v('thickness',v('bandThickness',h*.35)));
    const n=48, center=Array.from({length:n+1},(_,i)=>new THREE.Vector2(-w/2+i/n*w,bend*h*Math.sin(Math.PI*i/n)));
    const top=[],bottom=[],tangents=[];
    for(let i=0;i<=n;i++){const t=new THREE.Vector2().subVectors(center[Math.min(n,i+1)],center[Math.max(0,i-1)]).normalize();tangents.push(t);const normal=new THREE.Vector2(-t.y,t.x);top.push(center[i].clone().addScaledVector(normal,thickness/2));bottom.push(center[i].clone().addScaledVector(normal,-thickness/2));}
    points.push(...top);
    const round=clamp(v('endRoundness',v('endRounding',v('tipRoundness',1))),0,1),e=center[n],te=tangents[n];
    for(let i=1;i<12;i++){const a=i/12*Math.PI;points.push(e.clone().addScaledVector(new THREE.Vector2(-te.y,te.x),Math.cos(a)*thickness/2).addScaledVector(te,Math.sin(a)*thickness/2*round));}
    points.push(...bottom.reverse());
    const s=center[0],ts=tangents[0];
    for(let i=1;i<12;i++){const a=i/12*Math.PI;points.push(s.clone().addScaledVector(new THREE.Vector2(ts.y,-ts.x),Math.cos(a)*thickness/2).addScaledVector(ts,-Math.sin(a)*thickness/2*round));}
    upper=t=>center[Math.round(clamp(t,0,1)*n)].y+thickness/2;
    lower=t=>center[Math.round(clamp(t,0,1)*n)].y-thickness/2;
  } else if(family==='crescent') {
    const grin=type==='grin';
    const topCurve=v('upperCurve',v('topCurve',grin?-.12:.9)),bottomCurve=v('lowerCurve',v('bottomCurve',grin?-.65:.7));
    const topPower=positive(v('upperFullness',v('topFullness',grin?.7:1))),bottomPower=positive(v('lowerFullness',v('bottomFullness',grin?.7:1)));
    const notch=v('notchDepth',v('notch',0)),nw=positive(v('notchWidth',.22));
    const r=clamp(v('endRoundness',v('endRounding',v('tipRoundness',.35))),0,1)*Math.min(w,h)*.22;
    upper=t=>r+h*topCurve*arch(t)**topPower;
    lower=t=>-r+h*bottomCurve*arch(t)**bottomPower+h*notch*Math.exp(-(((t-.5)/nw)**2))*arch(t);
    for(let i=0;i<=48;i++){const t=i/48;points.push(new THREE.Vector2(-w/2+r+(w-2*r)*t,upper(t)));}
    if(r>0)for(let i=1;i<12;i++){const a=Math.PI/2-i/12*Math.PI;points.push(new THREE.Vector2(w/2-r+Math.cos(a)*r,Math.sin(a)*r));}
    for(let i=48;i>=0;i--){const t=i/48;points.push(new THREE.Vector2(-w/2+r+(w-2*r)*t,lower(t)));}
    if(r>0)for(let i=1;i<12;i++){const a=-Math.PI/2-i/12*Math.PI;points.push(new THREE.Vector2(-w/2+r+Math.cos(a)*r,Math.sin(a)*r));}
  } else if(['square','rectangle'].includes(type)) {
    points=roundedRect(w,h,v('roundness',v('cornerRoundness',v('cornerRadius',.1)))*Math.min(w,h));
    [upper,lower]=outlineEdges(points,w);
  } else if(['slit','horizontalSlit','verticalSlit'].includes(type)) {
    points=roundedRect(w,h,Math.min(w,h)*v('endRoundness',v('endRounding',.5)));
    const taper=v('taper',0);
    for(const p of points)if(type==='verticalSlit')p.x*=1-taper*(Math.abs(p.y)/(h*.5))**2;else p.y*=1-taper*(Math.abs(p.x)/(w*.5))**2;
    upper=t=>h/2;lower=t=>-h/2;
  } else if(type==='diamond') {
    points=softenPolygon(polygon([[0,h/2],[w/2,0],[0,-h/2],[-w/2,0]]),v('roundness',0));
    upper=t=>h/2*(1-Math.abs(2*t-1));lower=t=>-upper(t);
  } else if(type==='triangle') {
    points=softenPolygon(polygon([[-w/2,-h/2],[w/2,-h/2],[0,h/2]]),v('roundness',0));
    upper=t=>h/2-h*Math.abs(2*t-1);lower=()=>-h/2;
  } else if(type==='teardrop') {
    const sharp=v('sharpness',.8);
    points=smoothContour(polygon([[0,h/2],[w*(.35+.15*sharp),h*(.2-.3*sharp)],[w*.35,-h*.4],[0,-h/2],[-w*.35,-h*.4],[-w*(.35+.15*sharp),h*(.2-.3*sharp)]]));
    upper=t=>h/2*arch(t);lower=t=>-h/2*arch(t);
  } else if(type==='flower') {
    const count=Math.max(2,Math.min(24,Math.round(v('lobes',v('lobeCount',5))))),depth=v('amplitude',v('lobeDepth',.2));
    points=Array.from({length:96},(_,i)=>{const a=i/96*TAU,r=1+depth*Math.cos(count*a);return new THREE.Vector2(Math.cos(a)*w*.5*r,Math.sin(a)*h*.5*r);});
    upper=t=>h/2*arch(t);lower=t=>-upper(t);
  } else if(['almond','seam','lips'].includes(type)) {
    const closed=type==='seam'||type==='lips';
    const curve=v('curve',v('curvature',0)), fullness=positive(v('fullness',type==='almond'?mix(.3,1.5,v('sharpness',.7)):.65));
    upper=t=>h*(closed?.06:.5)*arch(t)**fullness*(1-(type==='lips'?v('pinch',0):0)*Math.exp(-(((t-.5)/.2)**2)))+curve*h*arch(t);
    lower=t=>-h*(closed?.06:.5)*arch(t)**fullness*(1-(type==='lips'?v('pinch',0):0)*Math.exp(-(((t-.5)/.2)**2)))+curve*h*arch(t);
    for(let i=0;i<=48;i++){const t=i/48;points.push(new THREE.Vector2(-w/2+t*w,upper(t)));}
    for(let i=48;i>=0;i--){const t=i/48;points.push(new THREE.Vector2(-w/2+t*w,lower(t)));}
  } else {
    const roundness=v('roundness',1),drop=v('jawDrop',0),taper=v('taper',0),aspect=family==='round'?v('aspect',1):1;
    points=superEllipse(w*aspect,h,roundness).map(p=>new THREE.Vector2(p.x*(1-taper*Math.max(0,-p.y/h)),p.y-(p.y<0?drop*Math.abs(p.y)/h:0)));
    if(family==='round'){
      profileWidth=Math.max(...points.map(p=>Math.abs(p.x)))*2;
      [upper,lower]=outlineEdges(points,profileWidth);
    }else{
      upper=t=>h/2*Math.sqrt(Math.max(0,1-(2*t-1)**2));
      lower=t=>-upper(t)-drop*arch(t);
    }
  }
  return {points,upper,lower,width:profileWidth,height:h,type,closed:['seam','lips'].includes(type)};
}

function pointInRoundedRect(x,y,w,h,r) {
  x=Math.abs(x);y=Math.abs(y);r=clamp(r,0,Math.min(w,h)/2);
  if(x>w/2||y>h/2)return false;
  if(x<=w/2-r||y<=h/2-r)return true;
  return (x-(w/2-r))**2+(y-(h/2-r))**2<=r*r+1e-8;
}

/** Deterministic bounded layout; returns whole unscaled footprints only. */
export function packEyes(contour, areaWidth, areaHeight, radius, margin, rotation=0, limit=1200,stagger=true,{scatter=0,seed=1}={}) {
  const w=positive(areaWidth),h=positive(areaHeight),gap=Math.max(0,margin);
  const points=contour.points.map(p=>rotate2(p,rotation));
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));
  const width=maxX-minX,height=maxY-minY;
  const jitter=clamp(scatter,0,Math.max(width,height,gap)*.8);
  // Reserve a little room. Check each move so a dense field can still use most of its space.
  const stepX=positive(width+gap+jitter*.9),stepY=positive(height+gap+jitter*.9);
  let best=[],iterations=0,capped=false;
  const maxChecks=Math.max(2000,Math.min(18000,limit*12));
  const circular=contour.type==='circle'&&Math.abs(contour.width-contour.height)<.00001;
  const modes=stagger&&circular?[false,true]:[false];
  for(const hex of modes)for(const phase of [[0,0],[.5,0],[0,.5],[.5,.5]]) {
    const list=[];
    let row=0;const actualY=stepY*(hex?Math.sqrt(3)/2:1);
    for(let y=-h/2-minY+phase[1]*actualY;y<=h/2-maxY+1e-8;y+=actualY,row++) {
      for(let x=-w/2-minX+(phase[0]+(hex&&row%2?.5:0))*stepX;x<=w/2-maxX+1e-8;x+=stepX) {
        if(++iterations>maxChecks||list.length>=limit){capped=true;break;}
        if(points.every(p=>pointInRoundedRect(x+p.x,y+p.y,w,h,radius)))list.push(new THREE.Vector2(x,y));
      }
      if(iterations>maxChecks||list.length>=limit)break;
    }
    if(list.length>best.length)best=list;
    if(iterations>maxChecks)break;
  }
  if(jitter>0){
    const rng=seeded(seed);
    const minDistanceSq=(Math.max(width,height)+gap)**2-1e-10;
    for(let i=0;i<best.length;i++){
      const center=best[i];
      for(let attempt=0;attempt<10;attempt++){
        const angle=rng()*TAU,distance=jitter*Math.sqrt(rng());
        const x=center.x+Math.cos(angle)*distance,y=center.y+Math.sin(angle)*distance;
        const clear=best.every((p,j)=>{
          if(i===j)return true;
          const dx=Math.abs(p.x-x),dy=Math.abs(p.y-y);
          return circular?dx*dx+dy*dy>=minDistanceSq:dx>=width+gap||dy>=height+gap;
        });
        if(clear&&points.every(p=>pointInRoundedRect(x+p.x,y+p.y,w,h,radius))){
          best[i]=new THREE.Vector2(x,y);
          break;
        }
      }
    }
  }
  return {positions:best,capped};
}

function distortMeshes(meshes,parts,layout,toothShape,seed) {
  const fields=new Map(parts.map(part=>[part.id,[
    Math.max(0,value(part,'distortionStrength',0)),
    Math.max(0,value(part,'distortionFrequency',0)),
  ]]));
  const mouth=parts.find(part=>part.group==='mouth');
  const rimField=[value(mouth,'rimDistortionStrength',0),value(mouth,'rimDistortionFrequency',0)];
  const rng=seeded(seed^0x57f7a425);
  const phases=Array.from({length:6},()=>rng()*TAU);
  const inverse=new THREE.Matrix4(),point=new THREE.Vector3(),offset=new THREE.Vector3();
  for(const mesh of meshes){
    const {partId,group,eyeMount}=mesh.userData;
    const control=['eye','eyeAddon','eyeDetail'].includes(group)?layout:group==='teeth'?toothShape:null;
    const layers=[mesh.name==='Mouth_Rim'?rimField:fields.get(partId),fields.get(control?.id),fields.get(eyeMount?.first),fields.get(eyeMount?.last)];
    for(let i=0;i<layers.length;i++)if(!(layers[i]?.[0]>0&&layers[i]?.[1]>0))layers[i]=null;
    if(!layers.some(Boolean))continue;
    mesh.updateMatrix();
    inverse.copy(mesh.matrix).invert();
    const vertices=mesh.geometry.attributes.position;
    const uv=mesh.geometry.attributes.uv;
    const weights=[1,1,0,0];
    for(let i=0;i<vertices.count;i++){
      point.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrix);
      offset.set(0,0,0);
      if(eyeMount){
        const t=uv.getY(i);
        weights[2]=1-THREE.MathUtils.smoothstep(t,.03,.46);
        weights[3]=eyeMount.last?THREE.MathUtils.smoothstep(t,.54,.97):0;
        weights[0]=1-weights[2]-weights[3];
      }
      for(let layer=0;layer<layers.length;layer++){
        const field=layers[layer];
        if(!field||!weights[layer])continue;
        const [amplitude,frequency]=field,strength=amplitude*weights[layer];
        const x=point.x*frequency,y=point.y*frequency,z=point.z*frequency;
        // A shared smooth field keeps adjacent parts coherent at matching settings.
        offset.x+=strength*(.68*Math.sin(x*.77+y*1.63+z*.91+phases[0])+.32*Math.sin(x*2.19-y*1.23+z*2.53+phases[1]));
        offset.y+=strength*(.68*Math.sin(-x*1.33+y*.97+z*1.73+phases[2])+.32*Math.sin(x*2.17+y*2.14-z*1.93+phases[3]));
        offset.z+=strength*(.68*Math.sin(x*1.55-y*.89+z*1.31+phases[4])+.32*Math.sin(-x*2.27+y*2.51+z*1.53+phases[5]));
      }
      point.add(offset).applyMatrix4(inverse);
      vertices.setXYZ(i,point.x,point.y,point.z);
    }
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }
}

function arrangeEyes(eye,layout,maxMeshes,seed,warnings){
    const totalSize=Math.max(.002,value(layout,'totalSize',1));
    const size=positive(value(eye,'size',.48)), ew=positive(value(eye,'width',size*value(eye,'aspect',1))),eh=positive(value(eye,'height',size));
    const contour=makeContour(eye.type,ew,eh,eye.values);
    const rot=radians(eye),fieldRotation=radians(layout);
    const ex=value(eye,'x',0,['offsetX']),ey=value(eye,'y',.45,['offsetY']);
    let placements=[];
    if(layout.type==='many') {
      const aw=positive(value(layout,'width',1.8,['areaWidth'])),ah=positive(value(layout,'height',.9,['areaHeight']));
      const footprint=totalSize===1?contour:{
        ...contour,
        width:ew*totalSize,
        height:eh*totalSize,
        points:contour.points.map(point=>point.clone().multiplyScalar(totalSize)),
      };
      const packed=packEyes(footprint,aw,ah,value(layout,'cornerRadius',.16,['cornerRoundness']),value(layout,'margin',.08),rot,Math.max(10,Math.floor(maxMeshes*.35)),value(layout,'stagger',1)>.5,{scatter:value(layout,'scatter',0),seed});
      placements=packed.positions.map(p=>{const q=rotate2(p,fieldRotation);return{x:q.x+ex,y:q.y+ey,rot:rot+fieldRotation,side:Math.sign(p.x)};});
      if(packed.capped)warnings.push('Many eyes: bounded packing budget reached; the preview keeps complete eyes at the requested size.');
      if(!placements.length)warnings.push('No complete eye fits inside the selected many-eye area at this size and margin.');
    } else if(layout.type==='single') placements=[{x:ex,y:ey,rot:rot+fieldRotation,side:1}];
    else {const spacing=value(layout,'spacing',1.07,['pairSpacing']);placements=[-1,1].map(side=>{const q=rotate2(new THREE.Vector2(side*spacing*.5,0),fieldRotation);return{x:ex+q.x,y:ey+q.y,rot:side===-1?rot+fieldRotation:-rot+fieldRotation,side:side*Math.sign(spacing)};});}
    return {placements,totalSize,ew,eh,contour,fieldRotation};
}

export function buildMask(parts,{starMaterial,materials={},seed=1234,budget=1800,shellFusion='off',mergeFrame=false,frameTransition,mergeNoseBase=false,noseTransition}={}) {
  const warnings=[],stats={eyes:0,teeth:0,meshes:0,triangles:0};
  const root=new THREE.Group();root.name='Hexile_Titan_Mask';root.userData.generator='Hexile Titan Mask Lab';
  const active=(parts||[]).filter(p=>p&&p.enabled!==false&&p.type!=='none').filter(p=>{
    const unsafe=Object.entries(p.values||{}).filter(([key,n])=>!/(count|density|ribs|vents|branches|strands|lobes|tiers|rotation|slant|angle)/i.test(key)&&(!Number.isFinite(Number(n))||Math.abs(Number(n))>1e7));
    if(unsafe.length){warnings.push(`${p.group}: ${unsafe.map(([key])=>key).join(', ')} exceeds the numerical preview envelope; this part is omitted and its settings are unchanged.`);return false;}
    return true;
  });
  const first=(group)=>active.find(p=>p.group===group);
  const all=(group)=>active.filter(p=>p.group===group);
  const matCache=new Map();
  const maxMeshes=Math.max(100,Math.min(10000,Math.floor(budget)||1800));
  let budgetWarned=false;
  const material=(group,variant='')=>{
    const key=group+variant;if(matCache.has(key))return matCache.get(key);
    let m=materials[group];
    if(!m?.isMaterial)m=new THREE.MeshStandardMaterial({color:typeof m==='number'?m:defaultColors[group]??0xa9aaa0,roughness:.8,metalness:.08,side:THREE.DoubleSide});
    if(variant==='dark'){m=m.clone();m.userData.shared=false;m.color.multiplyScalar(.32);}
    if(variant==='light'){m=m.clone();m.userData.shared=false;m.color.lerp(new THREE.Color(0xffffff),.25);}
    if(group==='hoodDecor'&&Object.hasOwn(eyeTones,variant)){
      m=m.clone();m.userData.shared=false;m.color.setHex(eyeTones[variant]);
      m.userData.eyeDetailTone=true;
      m.userData.inkGroup=({sclera:'teeth',glint:'teeth',iris:'eye',pupil:'nostrils',lash:'nostrils',lid:'hoodDecor'})[variant];
    }
    if(['gums','iris','pupil','maskPaint'].includes(group))m.userData.inkGroup=group;
    m.name='Hexile_'+group+(variant?'_'+variant:'');m.userData.exportColor=m.color?.getHex()??defaultColors[group];matCache.set(key,m);return m;
  };
  const stars=starMaterial||new THREE.MeshBasicMaterial({color:0x080c1a,side:THREE.DoubleSide});
  stars.name='Hexile_Starry_Interior';stars.userData.exportColor=0x080c1a;
  const add=(geometry,mat,part,name,position)=>{
    if(stats.meshes>=maxMeshes){geometry.dispose();if(!budgetWarned){warnings.push(`Preview budget reached (${maxMeshes} meshes). Reduce repeated-part density or increase the preview budget.`);budgetWarned=true;}return null;}
    const mesh=new THREE.Mesh(geometry,mat);mesh.name=name||`${part?.group||'part'}_${part?.type||''}`;mesh.userData.partId=part?.id;mesh.userData.group=part?.group;mesh.userData.type=part?.type;
    if(position)mesh.position.copy(position);
    root.add(mesh);stats.meshes++;return mesh;
  };
  const headPart=first('head')||{id:'head',group:'head',type:'face',values:{}};
  const hw=positive(value(headPart,'width',2.55)),hh=positive(value(headPart,'height',3.3)),hd=positive(value(headPart,'thickness',.18));
  const frontCurve=value(headPart,'frontCurve',1.0),backCurve=value(headPart,'backCurve',.87);
  const asym=value(headPart,'asymmetry',0);
  const headX=0,headY=0;
  let mask;
  const surface=(x,y)=>mask.front(x,y);
  const depthShift=(part,x,y)=>{
    const depth=value(part,'zOffset',0),step=.004;
    if(!depth)return new THREE.Vector3();
    const dx=(surface(x+step,y)-surface(x-step,y))/(2*step),dy=(surface(x,y+step)-surface(x,y-step))/(2*step);
    return new THREE.Vector3(-dx,-dy,1).normalize().multiplyScalar(depth);
  };
  const p2world=(p,x=0,y=0,z=.01,rot=0)=>{const q=rotate2(p,rot);q.x+=x;q.y+=y;return new THREE.Vector3(q.x,q.y,surface(q.x,q.y)+z);};
  const warp=(g,x=0,y=0,z=.01,rot=0)=>{
    const attr=g.attributes.position;
    for(let i=0;i<attr.count;i++){const q=p2world(new THREE.Vector2(attr.getX(i),attr.getY(i)),x,y,z,rot);attr.setXYZ(i,q.x,q.y,q.z+attr.getZ(i));}
    g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
  };
  const patch=(contour,part,x,y,z=.02,rot=0,mat=stars,name)=>{
    const g=new THREE.ShapeGeometry(asShape(contour.points),8);
    refineProjection(g,Math.min(hw,hh)*.075);
    return add(warp(g,x,y,z,rot),mat,part,name);
  };
  const plate=(points,part,x,y,z,depth,mat,name,rot=0,bevel=.015)=>{
    const g=new THREE.ExtrudeGeometry(asShape(points),{depth:positive(depth),bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,steps:1,curveSegments:12});
    return add(warp(g,x,y,z,rot),mat,part,name);
  };
  const ring=(points,part,x,y,z,width,depth,roundness=1,taper=0,mat,rot=0,name)=>{
    const g=ringGeometry(points,width,depth,roundness,taper);
    return add(warp(g,x,y,z,rot),mat||material(part.group),part,name);
  };
  const sphere=(part,x,y,z,rx,ry=rx,rz=rx,mat,name)=>{
    const mesh=add(new THREE.SphereGeometry(1,14,9),mat||material(part.group),part,name,new THREE.Vector3(x,y,z));if(mesh)mesh.scale.set(positive(rx),positive(ry),positive(rz));return mesh;
  };
  const tube=(part,points,radius,tipRadius,mat,name)=>add(variableTube(points,radius,tipRadius,points.length<=2?3:12,7),mat||material(part.group),part,name);
  const boundedCount=(part,key,def,max,aliases=[])=>{
    const wanted=Math.max(0,Math.round(value(part,key,def,aliases)));
    if(wanted>max)warnings.push(`${part.group}: requested ${wanted} ${key}; preview draws ${max} to keep editing responsive.`);
    return Math.min(wanted,max);
  };

  // The head is a complete shallow solid, with an intentionally curved mask surface.
  let hp;
  switch(headPart.type) {
    case 'cloth':{
      const flare=value(headPart,'cheek',.15);
      hp=smoothContour(polygon([[0,hh*.52],[hw*.31,hh*.46],[hw*.44,hh*.22],[hw*(.48+flare*.12),-hh*.08],[hw*.39,-hh*.39],[hw*.08,-hh*.51],[-hw*.36,-hh*.41],[-hw*(.50+flare*.12),-hh*.08],[-hw*.46,hh*.27],[-hw*.23,hh*.49]]));
      break;
    }
    case 'round':case 'oval':{const forehead=value(headPart,'forehead',.1);hp=ellipsePoints(hw,hh).map(p=>new THREE.Vector2(p.x*(1+forehead*p.y/hh*.6),p.y));break;}
    case 'almond':case 'leaf':{const sharp=value(headPart,'sharpness',.8),wide=value(headPart,'widestPoint',.15);hp=smoothContour(polygon([[0,hh/2],[hw*(.5-sharp*.09),hh*wide],[hw*(.46-sharp*.1),-hh*.22],[0,-hh/2],[-hw*(.46-sharp*.1),-hh*.22],[-hw*(.5-sharp*.09),hh*wide]]));break;}
    case 'rectangle':case 'square':hp=roundedRect(hw,hh,value(headPart,'roundness',.12,['cornerRoundness','cornerRadius'])*Math.min(hw,hh));break;
    case 'triangle':hp=softenPolygon(polygon([[0,hh/2],[hw/2,-hh/2],[-hw/2,-hh/2]]),value(headPart,'roundness',0));if(value(headPart,'direction',0)>.5)hp=hp.map(p=>p.multiplyScalar(-1));break;
    case 'diamond':{const wy=value(headPart,'widestPoint',.1);hp=softenPolygon(polygon([[0,hh/2],[hw/2,hh*wy],[0,-hh/2],[-hw/2,hh*wy]]),value(headPart,'roundness',0));break;}
    case 'pear':{const bal=value(headPart,'balance',.65);hp=smoothContour(polygon([[0,hh/2],[hw*(.55-bal*.4),hh*.35],[hw*.34,0],[hw*(.25+bal*.4),-hh*.3],[0,-hh/2],[-hw*(.25+bal*.4),-hh*.3],[-hw*.34,0],[-hw*(.55-bal*.4),hh*.35]]));break;}
    case 'shield':{const shoulder=value(headPart,'shoulder',.85),taper=value(headPart,'taper',.65);hp=smoothContour(polygon([[-hw*.5*shoulder,hh*.45],[hw*.5*shoulder,hh*.45],[hw*(.5-taper*.2),-hh*.1],[0,-hh*.5],[-hw*(.5-taper*.2),-hh*.1]]));break;}
    case 'skull':{const temple=value(headPart,'temple',.2),cheek=value(headPart,'cheek',.22),jaw=value(headPart,'jaw',.35);hp=smoothContour(polygon([[0,hh*.5],[hw*.42,hh*.38],[hw*(.5-temple*.1),hh*.05],[hw*(.3+cheek*.2),-hh*.16],[hw*.2,-hh*.25],[hw*.22,-hh*(.25+jaw*.6)],[0,-hh*(.3+jaw*.6)],[-hw*.22,-hh*(.25+jaw*.6)],[-hw*.2,-hh*.25],[-hw*(.3+cheek*.2),-hh*.16],[-hw*(.5-temple*.1),hh*.05],[-hw*.42,hh*.38]]));break;}
    case 'scalloped':case 'lobed':{const count=Math.max(3,Math.min(24,Math.round(value(headPart,'count',6,['lobes','lobeCount'])))),d=value(headPart,'amplitude',.12,['lobeDepth']),power=mix(.25,2,value(headPart,'roundness',.7));hp=Array.from({length:96},(_,i)=>{const a=i/96*TAU,wave=Math.cos(count*a),r=1+d*Math.sign(wave)*Math.abs(wave)**power;return new THREE.Vector2(Math.cos(a)*hw/2*r,Math.sin(a)*hh/2*r);});break;}
    default:{const jaw=value(headPart,'jaw',.7,['jawWidth']),chin=value(headPart,'chin',.12,['chinLength']),cheek=value(headPart,'cheek',.12,['cheekProjection']);hp=smoothContour(polygon([[0,hh*.5],[hw*.35,hh*.43],[hw*.48,hh*.15],[hw*(.42+cheek*.1),-hh*.08],[hw*.3*jaw,-hh*.37],[0,-hh*(.5+chin*.1)],[-hw*.3*jaw,-hh*.37],[-hw*(.42+cheek*.1),-hh*.08],[-hw*.48,hh*.15],[-hw*.35,hh*.43]]));}
  }
  if(asym)for(const p of hp)p.x+=asym*Math.sin(p.y/hh*Math.PI)*hw*.15;
  mask=maskSurface(hp,headX,headY,hd,frontCurve,backCurve);
  const mouth=first('mouth'),teeth=first('teeth'),toothShape=first('toothShape'),tongue=first('tongue');
  const showRim=mouth?.rimEnabled===true;
  const rimThickness=positive(value(mouth,'rimThickness',.108));
  const mouthX=value(mouth,'x',0),mouthY=value(mouth,'y',-.75),mouthRotation=radians(mouth);
  const mouthContour=mouth && makeContour(mouth.type,positive(value(mouth,'width',1.4)),positive(value(mouth,'height',.55)),mouth.values);
  const mouthOutline=mouthContour ? mouthContour.points.map(point => {
    const p = rotate2(point,mouthRotation);
    return new THREE.Vector2(p.x+mouthX,p.y+mouthY);
  }) : [];
  const eye=first('eye'),layout=first('layout')||{values:{}};
  const eyeField=eye?arrangeEyes(eye,layout,maxMeshes,seed,warnings):null;
  let sculpted=false,cheeks;
  if(first('head')&&(value(headPart,'cheekExtension',0)>0||value(headPart,'jawExtension',0)>0)){
    const eyeCentres=(eyeField?.placements??[]).map(({x,y})=>{
      const shift=depthShift(eye,x,y);
      return {x:x+shift.x,y:y+shift.y};
    });
    const shift=depthShift(mouth,mouthX,mouthY);
    const lip=mouthOutline.map(p=>new THREE.Vector2(p.x+shift.x,p.y+shift.y));
    const bands=faceBands(hp,eyeCentres,lip,mouthY+shift.y,value(first('nose'),'x',0),hh,headPart.values,headPart.cheekType);
    if(bands.some(side=>side.length)){
      hp=sculptFaceOutline(hp,bands,hw*.5);
      cheeks=cheekRelief(bands,hw*.5);
      mask=maskSurface(hp,headX,headY,hd,frontCurve,backCurve,cheeks);
      sculpted=true;
    }
  }
  const noseSlot=(parts||[]).find(p=>p.group==='nose');
  const noseAnchorY=value(noseSlot,'y',.02)+depthShift(first('nose'),value(noseSlot,'x',0),value(noseSlot,'y',.02)).y;
  const snout=first('head')&&snoutRelief(hp,noseAnchorY,headPart.values,mouth?mouthY:undefined);
  const mouthShift=depthShift(mouth,mouthX,mouthY);
  const lipOutline=mouthOutline.map(p=>new THREE.Vector2(p.x+mouthShift.x,p.y+mouthShift.y));
  const lipBox=new THREE.Box2().setFromPoints(lipOutline);
  const blend=Math.max(.08,Math.min(hw,hh)*.14);
  const depth=value(headPart,'snoutProjection',0);
  const lipSeat=mouth&&snout?depth*.92:0;
  const chin=Math.min(...hp.map(p=>p.y));
  const lipDistance=(x,y)=>Math.hypot(Math.max(0,lipBox.min.x-x,x-lipBox.max.x),Math.max(0,lipBox.min.y-y,y-lipBox.max.y));
  // Give the rigid oral assembly a continuous seat. The outer rim stays joined
  // to the back, and the upper transition leaves the brow on the original shell.
  const snoutTop=noseAnchorY+value(headPart,'snoutStart',0);
  const noseFit=first('nose'),noseFitX=value(noseFit,'x',0);
  const noseRadius=Math.min(hw*.25,Math.max(hw*.085,value(noseFit,'width',.4)*value(noseFit,'size',1)*.52));
  const bridgeHeight=Math.max(.04,Math.min(hh*.18,(snoutTop-chin)*.32));
  const muzzle=snout&&((x,y,r)=>{
    let shape=snout(x,y,r);
    if(noseFit&&r<1&&y<snoutTop){
      // A soft bridge supports the underside of a rigid nose on the longer jaws.
      const across=(x-noseFitX)/noseRadius,along=(snoutTop-y)/bridgeHeight-1;
      const dome=Math.max(0,1-across*across-along*along);
      shape=Math.max(shape,depth*.62*dome*dome*THREE.MathUtils.smoothstep(1-r,0,.14));
    }
    if(!mouth||r>=1)return shape;
    const support=(1-THREE.MathUtils.smoothstep(lipDistance(x,y),0,blend))*
      THREE.MathUtils.smoothstep(1-r,0,.14)*THREE.MathUtils.smoothstep(y-chin,0,blend)*
      (1-THREE.MathUtils.smoothstep(y,snoutTop,snoutTop+blend));
    return mix(shape,lipSeat,support);
  });
  const shellMask=muzzle?maskSurface(hp,headX,headY,hd,frontCurve,backCurve,cheeks,muzzle):mask;
  const cutRequested=mouth&&(snout||(mouth.cutThrough&&!mouthContour.closed));
  const shell=first('head')?maskShell(shellMask,sculpted?160:snout?112:64):null;
  const headMesh=shell?add(shell.geometry,material(headPart.type==='cloth'?'back':'head'),headPart,'Head_Mask'):null;
  if(headMesh){
    const vertices=headMesh.geometry.attributes.position;
    const rest=snout&&mouth?vertices.array.slice():null;
    distortMeshes([headMesh],[headPart],null,null,seed);
    if(rest){
      // Keep noise from moving a cut facet back across the aperture.
      for(let i=0;i<vertices.count;i++){
        const j=i*3,weight=THREE.MathUtils.smoothstep(lipDistance(rest[j],rest[j+1]),blend*.25,blend);
        for(let k=0;k<3;k++)vertices.array[j+k]=mix(rest[j+k],vertices.array[j+k],weight);
      }
      headMesh.geometry.computeVertexNormals();
    }
  }
  let opening=cutRequested&&headMesh?shellWithMouthCut(shell,lipOutline,Math.min(hw,hh)):null;
  if(snout&&opening&&!opening.accepted){
    // Crossing lip curves still need an aperture. Cut their outer envelope.
    const sorted=lipOutline.slice().sort((a,b)=>a.x-b.x||a.y-b.y);
    const chain=points=>{
      const hull=[];
      for(const p of points){
        while(hull.length>=2){
          const a=hull.at(-2),b=hull.at(-1);
          if((b.x-a.x)*(p.y-a.y)>(b.y-a.y)*(p.x-a.x))break;
          hull.pop();
        }
        hull.push(p);
      }
      hull.pop();return hull;
    };
    opening=shellWithMouthCut(shell,chain(sorted).concat(chain(sorted.reverse())),Math.min(hw,hh));
  }
  const mouthCut=!!opening?.accepted;
  if(cutRequested&&!mouthCut)warnings.push('Mouth cut skipped: '+(opening?.reason??'enable the Mask shell')+'.');
  if(opening?.consumed)warnings.push('The mouth cut covers the entire mask shell.');
  if(opening?.disjoint)warnings.push('The mouth does not overlap the mask shell.');
  if(opening?.geometry||opening?.consumed){
    shell.geometry.dispose();
    if(opening.consumed){root.remove(headMesh);stats.meshes--;}
    else headMesh.geometry=opening.geometry;
  }

  // Back masses deliberately extend below the face rather than ending at the jaw.
  for(const back of all('back')) {
    const w=positive(value(back,'width',hw*1.12));
    const l=positive(value(back,'length',hh*1.23));
    const d=positive(value(back,'depth',1.45));
    const roundness=value(back,'roundness',.8);
    const x=headX,y=headY,mat=material('back'),z=-hd-d*.88;
    const top=hh*.54+y,bottom=top-l;
    const bulge=value(back,'bulge',value(back,'volume',.2));
    const isSkull=back.type==='skull';
    const isHood=back.type==='hood';
    const anatomy=(source,name,position,scale,material)=>{
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(source.positions,3));
      geometry.setIndex(source.indices);
      geometry.computeVertexNormals();
      const mesh=add(geometry,material,back,name,new THREE.Vector3(...position));
      if(mesh)mesh.scale.set(...scale);
    };
    if(isSkull){
      // A short interior flange joins the anatomical cranium to the mask perimeter.
      add(rearVolume(mask,w,hh,.22,roundness,bulge),mat,back,'Skull_Mask_Mount');
      anatomy(skull,'CC0_Skull',[x,y+hh*.035,-hd-d*.4],[w*(.87+bulge*.27),hh*.97,d*(1.63+roundness*.37)],mat);
      const count=boundedCount(back,'count',6,32);
      const spacing=positive(value(back,'spacing',.22)),size=positive(value(back,'size',.25));
      const base=bottom+hh*.43;
      const spineZ=-hd-d*.54;
      if(count){
        const fall=(count-1)*spacing;
        tube(back,[[x,base+size*1.6,spineZ+.12],[x,base,spineZ],
          [x,base-fall,spineZ-fall*.14]],size*.35,size*.25,material('back','dark'),'Spine_Connection');
      }
      for(let i=0;i<count;i++){
        const shrink=1-i/(count*3),cy=base-i*spacing;
        anatomy(vertebra,'CC0_Vertebra',[x,cy,spineZ-i*spacing*.14],
          [size*2.35*shrink,Math.max(size*.7,spacing*.85),size*1.64*shrink],material('back','light'));
      }
    }else if(!isHood){
      add(rearVolume(mask,w,hh,d,roundness,bulge),mat,back,'Rear_Head');
    }
    if(isHood){
      const opening=positive(value(back,'opening',.94));
      const folds=positive(value(back,'folds',.085));
      const point=value(back,'point',.12), flare=value(back,'flare',.4),taper=value(back,'taper',.1);
      const cowl=loft(15,48,(t,angle)=>{
        const along=t*Math.PI/2,shrink=Math.max(.001,Math.cos(along)**clamp(1.38-roundness,.35,2.1));
        const seam=mask.edge(angle,opening);
        const cos=Math.cos(angle),sin=Math.sin(angle);
        const fold=folds*(Math.sin(angle*7+t*3)+.34*Math.cos(angle*11-t*2));
        const rimFlare=.012 + THREE.MathUtils.smoothstep(t,0,.24)*(.15+fold);
        const crest=point*Math.max(0,sin)**5;
        return new THREE.Vector3(x+(seam.x-x)*shrink+cos*(rimFlare+flare*.12*t)*shrink,
          y+(seam.y-y+sin*rimFlare+crest*THREE.MathUtils.smoothstep(t,0,.14))*shrink+t*hh*.1,
          mix(seam.z+.018+fold*t*.28,-hd-d-.045,Math.sin(along)));
      },{reverse:true});
      add(cowl,mat,back,'Hood_Cowl');
      add(cowlDrape(mask,w,hh,Math.max(.09,l-hh*.9),d,{flare,taper,folds,roundness}),mat,back,'Hood_Drape');
    } else if(['cranium','flayed','smooth'].includes(back.type)) {
      const relief=positive(value(back,'relief',.1));
      const nw=positive(value(back,'neckWidth',w*.49)),nt=value(back,'neckTaper',.2),neckLength=Math.max(.12,l-hh*.64);
      const geometry=new THREE.CylinderGeometry(nw*.5,positive(nw*.5*(1-nt)),neckLength,12,2);
      geometry.scale(1,1,.85);
      const pa=geometry.attributes.position;
      if(back.type==='flayed'){
        const cut=Math.tan(radians(back,'cutAngle',10));
        for(let i=0;i<pa.count;i++){
          const f=clamp(-pa.getY(i)/neckLength+.5,0,1);
          pa.setY(i,pa.getY(i)+pa.getX(i)*cut*f*f);
        }
        geometry.computeVertexNormals();
      }
      add(geometry,mat,back,'Neck',new THREE.Vector3(x,bottom+neckLength*.5,z+d*.35));
      if(back.type==='flayed'){
        const count=boundedCount(back,'count',8,60),tendonLength=positive(value(back,'tendonLength',1));
        for(let i=0;i<count;i++){
          const f=count<2?.5:i/(count-1),sx=x+(f-.5)*w*.55;
          tube(back,[[sx,top-l*.25,z+d*.9],[mix(sx,x,.3),bottom+tendonLength*.6,z+d*(.9+relief)],[mix(sx,x,.45),bottom-tendonLength*.25,z+d*.65]],relief*.3,relief*.06,material('back','light'),'Tendon');
        }
      }
    } else if(!isSkull&&['wig','dreads','dreadlocks','mane','roots','tendons'].includes(back.type)) {
      const volume=value(back,'volume',.25),isMane=back.type==='mane',isRoots=['roots','tendons'].includes(back.type);
      const count=boundedCount(back,'count',back.type==='wig'?22:isMane?26:18,160,['strandCount','tuftCount']);
      const thick=positive(value(back,'thickness',w/(count+8)*.55));
      const curl=value(back,'curl',value(back,'wave',.15)),spread=value(back,'spread',value(back,'flare',.25)),taper=value(back,'taper',isRoots?.85:.2);
      const branches=isRoots?boundedCount(back,'branches',2,8):0;
      for(let i=0;i<count;i++){
        const t=count<2?.5:i/(count-1),side=t<.5?-1:1,a=Math.PI*.1+t*Math.PI*.8,sx=x-Math.cos(a)*w*.5,sy=top-Math.sin(a)*l*.12;
        const ex=x+(t-.5)*w*(1+spread),ey=bottom+Math.abs(t-.5)*l*.18;
        if(isMane){const ma=i/Math.max(1,count)*TAU,tuft=positive(value(back,'tuftLength',.5)),bx=x+Math.cos(ma)*w*.45,by=y+Math.sin(ma)*l*.4; tube(back,[[bx,by,z+d*.35],[bx+Math.cos(ma)*tuft*.5-curl*Math.sin(ma),by+Math.sin(ma)*tuft*.5,z+d*.5],[bx+Math.cos(ma)*tuft*(1+spread),by+Math.sin(ma)*tuft*(1+spread),z+d*.2]],thick*1.8,thick*.025,mat,'Mane_Tuft');}
        else{
          tube(back,[[sx,sy,z+d*.4],[sx+side*curl*.3,sy-l*.35,z+d*.7],[ex-side*curl*.3,ey+l*.2,z+d*.5],[ex,ey,z+d*.3]],thick,positive(thick*(1-clamp(taper,0,1)*.98)),mat,'Rear_Strand');
          for(let j=0;j<branches;j++){const f=(j+1)/(branches+1),bx=mix(sx,ex,f),by=mix(sy,ey,f);tube(back,[[bx,by,z+d*.5],[bx+side*w*.08,by-l*.07,z+d*.35],[bx+side*w*.17,by-l*.2,z+d*.2]],thick*.5,thick*.015,mat,'Root_Branch');}
        }
      }
    } else if(back.type==='feathers') {
      const count=boundedCount(back,'count',24,100,['featherCount']),fw=positive(value(back,'featherWidth',.2)),overlap=value(back,'overlap',.3),flare=value(back,'flare',.35);
      for(let i=0;i<count;i++){const t=count<2?.5:i/(count-1),a=Math.PI*.08+t*Math.PI*.84,sx=x-Math.cos(a)*w*(.5-overlap*.13),sy=top-l*.2;const feather=makeContour('almond',fw,l*(.6+overlap*.2));const mesh=add(new THREE.ExtrudeGeometry(asShape(feather.points),{depth:Math.max(.015,d*.065),bevelEnabled:false}),mat,back,'Rear_Feather',new THREE.Vector3(sx,sy-l*.28,z+d*.5+(i%3)*d*.025));if(mesh)mesh.rotation.z=(t-.5)*(1+flare*2);}
    } else if(!isSkull) {
      const count=Math.max(1,boundedCount(back,'count',12,40,['foldCount'])),foldDepth=positive(value(back,'foldDepth',.1)),flare=value(back,'flare',.3),scallop=value(back,'scallop',.12);
      const veil=loft(10,32,(t,angle)=>{
        const drape=Math.cos(angle),side=Math.sin(angle);
        const r=w*(.40+t*flare*.27),fold=foldDepth*Math.cos(angle*count+t*1.35+.3)*(t*.8+.2);
        const px=x+drape*(r+fold);
        const py=mix(y+hh*(.25+.21*side),bottom+scallop*Math.cos(angle*count+t*1.35+.3),t);
        return new THREE.Vector3(px,py,-hd-d*(.50+side*(.36+t*.15))+fold);
      });
      add(veil,mat,back,'Rear_Veil');
    }

    const surfaces=root.children.filter(m=>m.userData.partId===back.id);
    distortMeshes(surfaces,[back],null,null,seed);
    const decor=first('hoodDecor');
    if(decor)addHoodDecor({part:decor,surfaces,seed,add,material,tube,value,variableTube});
  }

  // Facial apertures use a distinct star material: a render-level portal, not fake mesh depth.
  const eyeAnchors=new Map();
  const addons=all('eyeAddon'),details=all('eyeDetail');
  if(eye){
    const {placements,totalSize,ew,eh,contour,fieldRotation}=eyeField;
    for(const entry of placements) {
      const {x,y,rot:a,side}=entry;
      const eyeStart=root.children.length;
      patch(contour,eye,x,y,.018,a,stars,'Eye_Star_Interior');stats.eyes++;
      let lip,hood;
      for(const addon of addons) {
        const start=root.children.length;
        let frontMesh,frontSamples,browPath;
        const az=Math.max(0,value(addon,'projection',.24));
        const sideways=side*Math.tan(clamp(radians(addon,'tiltSide'),-1.42,1.42));
        const tiltX=sideways*Math.cos(fieldRotation);
        const tiltY=Math.tan(clamp(radians(addon,'tiltUp'),-1.42,1.42))+sideways*Math.sin(fieldRotation);
        const tilt=point=>{
          const extension=Math.max(0,point.z-surface(point.x,point.y)-.008);
          point.x+=tiltX*extension;point.y+=tiltY*extension;
          return point;
        };
        const scale=value(addon,'scale',1.12),ap=contour.points.map(p=>new THREE.Vector2(p.x*scale*(addon.type==='socket'?value(addon,'width',1):1),p.y*scale*(addon.type==='socket'?value(addon,'height',1):1))),th=positive(value(addon,addon.type==='tube'?'wall':'thickness',.045,['wallThickness','rimThickness']));
        if(['rim','tubes','tube','socket'].includes(addon.type)) {
          const lipScale=1+(addon.type==='tube'?value(addon,'flare',0):0);
          const edgeBevel=value(addon,'bevel',.65);
          const thickness=th*(.8+scale*.25);
          const levels=[[1,0,0],[1,.85,0],[lipScale,1,1],[lipScale,0,1],[1,0,0]];
          const points=contour.points;
          const rx=ew*.5,ry=eh*.5;
          const sides=Math.min(points.length,48);
          frontSamples=[];
          const g=loft(4,sides,(t,angle)=>{
            const index=Math.round(angle/TAU*sides)*points.length/sides;
            const i=Math.floor(index)%points.length;
            const point=points[i].clone().lerp(points[(i+1)%points.length],index%1);
            const [shapeScale,outer,front]=levels[Math.round(t*4)];
            const socketX=addon.type==='socket'?value(addon,'width',1):1;
            const socketY=addon.type==='socket'?value(addon,'height',1):1;
            const bulge=front?Math.max(.73,scale):1;
            const flareX=outer?thickness/Math.max(.025,rx):0;
            const flareY=outer?thickness/Math.max(.025,ry):0;
            point.x*=shapeScale*(1+(bulge*socketX-1)*front)+flareX;
            point.y*=shapeScale*(1+(bulge*socketY-1)*front)+flareY;
            const z=.008+(front?Math.max(.002,az)*(1-outer*.13*edgeBevel):0);
            if(t===.75&&details.length)frontSamples.push(point.clone());
            return p2world(point,x,y,z,a);
          });
          frontMesh=add(g,material(addon.group),addon,'Eye_Surround');
          if(addon.type==='tube')ring(ap,addon,x,y,.005,value(addon,'thickness',.05),.025,.6,0,material(addon.group),a,'Tube_Base_Collar');
          if(addon.type==='socket')ring(ap.map(p=>p.clone().multiplyScalar(1.17)),addon,x,y,.012,th*1.8,.025,.5,0,material(addon.group),a,'Socket_Rim');
        } else if(['brow','hood','browHood'].includes(addon.type)) {
          const arch=value(addon,'arch',.3),span=ew*scale*.7,over=value(addon,'overhang',.12);
          const curl=value(addon,'curl',0),pts=[p2world(new THREE.Vector2(-span,eh*.3+curl*.3),x,y,.04,a),p2world(new THREE.Vector2(-span*.7,eh*.45+curl),x,y,.08+over+az,a),p2world(new THREE.Vector2(0,eh*.6+arch),x,y,.08+over+az,a),p2world(new THREE.Vector2(span,eh*.35),x,y,.04,a)];
          if(tube(addon,pts,th*1.2,th*(1-value(addon,'taper',.65)),material(addon.group),'Brow'))browPath=pts;
        }
        if(tiltX||tiltY){
          const point=new THREE.Vector3();
          for(const mesh of root.children.slice(start)){
            const positions=mesh.geometry.attributes.position;
            for(let i=0;i<positions.count;i++){
              tilt(point.fromBufferAttribute(positions,i));
              positions.setXY(i,point.x,point.y);
            }
            mesh.geometry.computeVertexNormals();
            mesh.geometry.computeBoundingSphere();
            mesh.geometry.computeBoundingBox();
          }
        }
        if(details.length&&frontMesh&&(!lip||az>=lip.depth)){
          const position=frontMesh.geometry.attributes.position;
          const sides=frontSamples.length;
          lip={id:addon.id,depth:az,closed:true,samples:frontSamples.map((local,i)=>({
            local,
            world:new THREE.Vector3().fromBufferAttribute(position,3*sides+i)
              .lerp(new THREE.Vector3().fromBufferAttribute(position,2*sides+i),.42),
          }))};
        }
        if(details.length&&browPath&&(!hood||az>=hood.depth)){
          const curve=new THREE.CatmullRomCurve3(browPath,false,'centripetal');
          hood={id:addon.id,depth:az,closed:false,samples:curve.getSpacedPoints(12).map(point=>({
            local:rotate2(new THREE.Vector2(point.x-x,point.y-y),-a),world:tilt(point),
          }))};
        }
      }
      if(details.length){
        const bare={id:eye.id,closed:true,samples:contour.points.map(local=>({local,world:p2world(local,x,y,.018,a)}))};
        buildEyeOrnaments({details,lip,hood,bare,angle:a,side,fieldRotation,value,radians,positive,add,tube,material,boundedCount});
      }
      const shift=depthShift(eye,x,y);
      const anchor={x:x+shift.x,y:y+shift.y,angle:a,width:ew*totalSize};
      for(const mesh of root.children.slice(eyeStart)){
        eyeAnchors.set(mesh,anchor);
        if(totalSize!==1){
          const vertices=mesh.geometry.attributes.position;
          for(let i=0;i<vertices.count;i++){
            const px=vertices.getX(i),py=vertices.getY(i);
            const sx=x+(px-x)*totalSize,sy=y+(py-y)*totalSize;
            // Scale lift relative to the shell so the rim still sits on the curved face.
            const lift=vertices.getZ(i)-surface(px,py);
            vertices.setXYZ(i,sx,sy,surface(sx,sy)+lift*totalSize);
          }
          mesh.geometry.computeVertexNormals();
          mesh.geometry.computeBoundingSphere();
          mesh.geometry.computeBoundingBox();
        }
        mesh.position.add(shift);
      }
    }
  }

  const nose=first('nose'),nostrils=first('nostrils');
  const noseStart=root.children.length;
  const primaryNoses=[];
  function noseBody(mesh,pathAt) {
    if(!mergeNoseBase || !mesh)return;
    primaryNoses.push(mesh);
    if(pathAt){
      const g=mesh.geometry;
      const path=Float32Array.from({length:g.attributes.position.count},(_,i)=>pathAt(g,i));
      g.setAttribute('nosePath',new THREE.BufferAttribute(path,1));
    }
  }
  const noseX=value(nose,'x',0),noseY=value(nose,'y',.02);
  const noseScale=Math.max(.002,value(nose,'size',1));
  const noseAnchor=new THREE.Vector3(noseX,noseY,surface(noseX,noseY));
  if(nose&&nose.type!=='none') {
    const x=noseX,y=noseY,w=positive(value(nose,'width',.35)),l=positive(value(nose,'length',.7)),pr=value(nose,'projection',.55),z=noseAnchor.z-.018,mat=material('nose');
    const droop=value(nose,'curve',value(nose,'bend',value(nose,'droop',value(nose,'hook',.5)))),bulb=value(nose,'tipBulge',value(nose,'bulb',value(nose,'bulge',1.15)),['bulbSize']),taper=value(nose,'taper',.5);
    if(['skull','skullHoles','holes'].includes(nose.type)) {
      // A skull nose has aperture surfaces without a solid projection.
    } else if(nose.type==='pig') {
      const flare=value(nose,'flare',.25),points=superEllipse(w*(1+flare*.5),l,value(nose,'discRoundness',.7));
      const g=new THREE.ExtrudeGeometry(asShape(points),{depth:positive(pr),bevelEnabled:true,bevelSize:.02,bevelThickness:.02,bevelSegments:2});
      noseBody(add(g,mat,nose,'Pig_Snout',new THREE.Vector3(x,y,z)));
    } else if(nose.type==='pinocchio') {
      const start=new THREE.Vector3(x,y+l*.18,surface(x,y+l*.18)-.018),end=new THREE.Vector3(x,y-l*.18+value(nose,'upturn',0)*l,z+pr),dir=end.clone().sub(start);
      const mesh=add(new THREE.CylinderGeometry(w*.5*(1-clamp(taper,0,.98)),w*.5,dir.length(),18),mat,nose,'Pinocchio_Nose',start.clone().addScaledVector(dir,.5));noseBody(mesh,(g,i)=>.5+g.attributes.position.getY(i)/Math.max(dir.length(),1e-8));if(mesh)mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());
      const radius=w*.5*(1-clamp(taper,0,.98)),round=value(nose,'tipRoundness',.45);
      sphere(nose,end.x,end.y,end.z,radius,radius,radius*round,mat,'Pinocchio_Tip');
    } else if(['blade','bridge','wedge','human'].includes(nose.type)) {
      const sharp=value(nose,'sharpness',.85);
      const bridge=loft(10,18,(t,a)=>{
        const breadth=Math.sin(Math.PI*t)**.52*w*.5*(1-taper*(1-t));
        const px=x+Math.cos(a)*breadth, py=y+l*(.58-t);
        const brow=Math.max(0,Math.sin(a));
        const lift=positive(pr)*Math.sin(Math.PI*t)**.72*(.27+.79*t)*brow**clamp(.65+sharp*1.6,.15,4);
        return new THREE.Vector3(px,py,surface(px,py)+lift-.012);
      },{caps:true,reverse:true});
      noseBody(add(bridge,mat,nose,'Nose_Bridge'));
    } else if(['respirator','filters'].includes(nose.type)) {
      const filter=positive(value(nose,'filterSize',w*.58)),spacing=value(nose,'filterSpacing',w*1.6);
      const bulge=positive(value(nose,'bulge',.2));
      noseBody(sphere(nose,x,y,z+pr*.15,w*(.48+bulge*.22),l*.44,Math.abs(pr)*(.42+bulge*.2),mat,'Respirator_Centre'));
      for(const side of (Math.abs(spacing)<.02?[0]:[-1,1])){
        const filterX=x+side*spacing*.5,filterY=y+side*.04;
        const filterDepth=positive(pr*.57),filterFront=z+pr*.63+filterDepth*.5;
        const casing=new THREE.CylinderGeometry(filter,filter*.86,filterDepth,20);
        casing.rotateX(Math.PI/2);
        add(casing,mat,nose,'Respirator_Filter',new THREE.Vector3(filterX,filterY,filterFront-filterDepth*.5));
        const rim=new THREE.TorusGeometry(filter*.88,filter*.08,6,24);
        add(rim,material('nose','light'),nose,'Filter_Rim',new THREE.Vector3(filterX,filterY,filterFront+.006));
        const grille=new THREE.CircleGeometry(filter*.82,24);
        add(grille,material('nose','dark'),nose,'Filter_Grille',new THREE.Vector3(filterX,filterY,filterFront+.004));
        const count=boundedCount(nose,'vents',7,24),positions=[],indices=[];
        for(let i=0;i<count*3;i++){
          const angle=i*2.399963,reach=filter*.70*Math.sqrt((i+.5)/(count*3));
          const px=Math.cos(angle)*reach,py=Math.sin(angle)*reach,base=positions.length/3,spot=filter*.046;
          for(let j=0;j<6;j++){const a=j*Math.PI/3;positions.push(px+Math.cos(a)*spot,py+Math.sin(a)*spot,0);}
          for(let j=1;j<5;j++)indices.push(base,base+j,base+j+1);
        }
        const perforations=new THREE.BufferGeometry();
        perforations.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
        perforations.setIndex(indices);perforations.computeVertexNormals();
        add(perforations,mat,nose,'Filter_Pores',new THREE.Vector3(filterX,filterY,filterFront+.009));
      }
    } else if(['twinTubes','tubes'].includes(nose.type)) {
      const spacing=value(nose,'spacing',w*.9),flare=value(nose,'flare',.1),wall=value(nose,'wall',.06);
      for(const side of [-1,1]){const cx=x+side*spacing*.5;const g=new THREE.CylinderGeometry(w*(.31+flare*.15),w*.24,positive(pr),20);g.rotateX(Math.PI/2);g.scale(1,l/(w*(.62+flare*.3)),1);noseBody(add(g,mat,nose,'Nostril_Tube',new THREE.Vector3(cx,y,z+pr*.5)));const points=ellipsePoints(Math.max(.01,w*(.62+flare*.3)-wall*2),Math.max(.01,l-wall*2));add(new THREE.ShapeGeometry(asShape(points)),stars,nose,'Tube_Aperture',new THREE.Vector3(cx,y,z+pr+.003));}
    } else if(nose.type==='muzzle') {
      const flare=value(nose,'flare',.35),bridge=value(nose,'bridge',.15);
      const points=roundedRect(w*(1+flare),l,.14*Math.min(w,l));
      noseBody(add(new THREE.ExtrudeGeometry(asShape(points),{depth:positive(pr),bevelEnabled:true,bevelSize:.035+bridge*.08,bevelThickness:.03,bevelSegments:2}),mat,nose,'Broad_Muzzle',new THREE.Vector3(x,y,z)));
    } else {
      const gonzo=nose.type==='gonzo',hose=['hose','trunk'].includes(nose.type),reference=['reference','profile'].includes(nose.type),hook=['hook','hooked','theatrical'].includes(nose.type);
      const sweep=reference?value(nose,'sweep',.4):0,undercut=reference?value(nose,'undercut',.35):0;
      const path=[[x,y+l*.4,surface(x,y+l*.4)-.018],[x,y+l*(.22+sweep*.18),z+pr*(.35+sweep*.1)],[x,y-l*.08-droop*l*.12,z+pr*.8],[x,y-l*(.15+droop*.4-undercut*.12),z+pr]];
      if(hose)path.push([x+value(nose,'curl',.3)*l,y-l*.85,z+pr*.7]);
      const tipScale=hook?(nose.type==='theatrical'?value(nose,'tip',.15)/Math.max(w,.01):1-value(nose,'tip',.7)*.8):1;
      const baseR=w*(gonzo?.36:.4),rr=t=>positive(baseR*(1+(gonzo||reference||nose.type==='bulbous'?bulb*.75:0)*Math.sin(t*Math.PI*.75))*(1-(hook?1-clamp(tipScale,.06,1):hose?clamp(taper,0,.95):0)*t));
      noseBody(tube(nose,path,rr,null,mat,'Nose_'+nose.type),(g,i)=>g.attributes.uv.getY(i));
      const end=path[path.length-1],radius=rr(1);
      sphere(nose,...end,radius,radius*(gonzo?1.06:1),radius*(gonzo?1.2:1),mat,'Nose_Tip');
      if(hose){const ribs=boundedCount(nose,'ribs',14,70,['ribCount']),curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p)));for(let i=1;i<ribs;i++){const t=i/ribs,q=curve.getPoint(t),tangent=curve.getTangent(t),g=new THREE.TorusGeometry(rr(t)*1.03,Math.max(.004,w*.025),6,14);const m=add(g,material('nose','light'),nose,'Hose_Rib',q);if(m)m.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),tangent);}}
    }
    if (!nostrils && ['skull','skullHoles','holes'].includes(nose.type)) {
      for (const side of [-1,1]) {
        patch(makeContour('teardrop',w*.35,l*.45),nose,x+side*value(nose,'spacing',w*.5)*.5,y,.03+pr*.03,side*radians(nose,'slant',15),stars,'Skull_Nostril');
      }
    }
  }
  const noseMeshes = root.children.slice(noseStart).filter(object => object.isMesh);
  if(noseScale!==1)for(const mesh of noseMeshes){
    mesh.position.sub(noseAnchor).multiplyScalar(noseScale).add(noseAnchor);
    mesh.scale.multiplyScalar(noseScale);
  }
  const nostrilPlacement = addNostrils({nostrils,nose,noseMeshes,maskPresent:!!first('head'),maskSurface:surface,mouthOutline,
    mouthPadding:showRim?rimThickness*.5:.02,
    makeContour,asShape,ringGeometry,add,material,stars,value,radians,warnings});
  if (nose) {
    const shift=depthShift(nose,noseX,noseY);
    const matrix = new THREE.Matrix4().makeTranslation(noseX+shift.x,noseY+shift.y,shift.z)
      .multiply(new THREE.Matrix4().makeRotationZ(radians(nose)))
      .multiply(new THREE.Matrix4().makeTranslation(-noseX,-noseY,0));
    for (const object of root.children.slice(noseStart)) {
      if (object.userData.placement !== 'face') object.applyMatrix4(matrix);
    }
  }

  if(mouth) {
    // Build the whole mouth on its original surface before seating it on the muzzle.
    const x=mouthX,y=mouthY;
    const rot=mouthRotation,projection=value(mouth,'projection',.025,['extrusion']);
    const contour=mouthContour,{width:w,height:h}=contour;
    const lipExtension=showRim?Math.max(.028,positive(value(mouth,'rimProjection',.16))):.13;
    const rimRoundness=value(mouth,'rimRoundness',.65),rimTaper=value(mouth,'rimTaper',.25);
    const nearLip=.013+projection+lipExtension;
    const apertureZ=.013+projection;
    const intersects=Array.from({length:31},(_,i)=>i/30).some(t=>contour.upper(t)<contour.lower(t)-.0001);
    if(intersects)warnings.push('Mouth: upper and lower boundaries cross. Reduce the notch or adjust the two curves.');
    const cutBacking=(px,py)=>snout?surface(px,py)+.012:mask.back(px,py)-.02;
    if(mouthCut&&opening.geometry){
      const rear=triangulateRegions(opening.opening,Math.min(hw,hh)*(snout ? .025 : .18),snout?9:2);
      if(rear){
        const vertices=rear.attributes.position;
        for(let i=0;i<vertices.count;i++)vertices.setZ(i,cutBacking(vertices.getX(i),vertices.getY(i)));
        rear.computeVertexNormals();
        add(rear,stars,mouth,'Mouth_Star_Interior');
      }
      const cutRings=(lift,width,depth,roundness,taper,name,mat)=>{
        for(const run of opening.lips){
          const points=simplifyLip(run,surface,Math.min(hw*.002,hh*.002,w*.01,h*.01,width*.12));
          const geometry=ringGeometry(points,width,depth,roundness,taper,run.closed);
          if(snout)refineProjection(geometry,Math.min(hw,hh)*.025,7);
          const vertices=geometry.attributes.position;
          for(let i=0;i<vertices.count;i++){
            const dx=vertices.getX(i)-mask.x,dy=vertices.getY(i)-mask.y;
            const radius=mask.edgeRadius(Math.atan2(dy,dx));
            const scale=Math.min(1,radius/(Math.hypot(dx,dy)||1));
            const px=mask.x+dx*scale,py=mask.y+dy*scale;
            vertices.setXYZ(i,px,py,surface(px,py)+lift+vertices.getZ(i));
          }
          geometry.computeVertexNormals();
          add(geometry,mat,mouth,name);
        }
      };
      const extension=projection+mouthShift.z;
      if(extension>.005){
        cutRings(-.003,Math.max(.015,Math.min(w,h)*.08),extension,.82,0,'Mouth_Open_Collar',material('mouth'));
      }
      if(showRim)cutRings(.012+extension,rimThickness,lipExtension,rimRoundness,rimTaper,'Mouth_Rim',material('rim'));
    }
    const mouthStart=root.children.length;
    if(!contour.closed&&(!mouthCut||(snout&&!opening.geometry))) {
      const body=contour.points.map(p=>p.clone().multiplyScalar(1.035));
      if(projection>.005)plate(body,mouth,x,y,.004,projection,material('mouth'),'Mouth_Base',rot,.008);
      patch(contour,mouth,x,y,apertureZ,rot,stars,'Mouth_Star_Interior');
    } else if(contour.closed) {
      const seam=[];for(let i=0;i<=48;i++){const t=i/48;seam.push(p2world(new THREE.Vector2(-w/2+t*w,(contour.upper(t)+contour.lower(t))*.5),x,y,.025+projection,rot));}
      tube(mouth,seam,positive(value(mouth,'lineThickness',h*.04)),positive(value(mouth,'lineThickness',h*.04)),material('mouth','dark'),'Closed_Mouth_Seam');
      if(mouth.type==='lips')ring(contour.points,mouth,x,y,.02+projection,value(mouth,'fullness',.07,['lipFullness']),.05,1,0,material('mouth'),rot,'Closed_Lips');
    }
    if(showRim&&!mouthCut)ring(contour.points,mouth,x,y,.012+projection,rimThickness,lipExtension,rimRoundness,rimTaper,material('rim'),rot,'Mouth_Rim');
    const tongueWidth=positive(value(tongue,'width',.38));
    const tongueX=clamp(value(tongue,'offsetX',0,['x']),-w*.45,w*.45);
    let lowerToothTop=-Infinity,lowerToothFront=-Infinity;
    if(teeth) {
      const density=Math.max(0,value(teeth,'density',8)),countWanted=Math.round(w*density),count=Math.min(100,Math.max(1,countWanted));
      const upperOn=value(teeth,'upper',1,['upperRow'])>=.5,lowerOn=value(teeth,'lower',1,['lowerRow'])>=.5;
      const length=positive(value(teeth,'length',.18)),width=positive(value(teeth,'width',w/(count+1)*.76)),depth=positive(value(teeth,'depth',.06)),roundness=value(toothShape||teeth,'roundness',toothShape?.type==='round'?1:.1,['cornerRoundness']);
      const shape=toothShape?.type||'square',taper=value(toothShape||teeth,'taper',['pointed','sharp'].includes(shape)?.95:0),abstraction=clamp(value(teeth,'abstraction',0),0,1);
      const inset=value(teeth,'inset',.025),variation=value(teeth,'variation',0);
      for(const upperRow of [true,false]) {
        if(upperRow?!upperOn:!lowerOn)continue;
        const samples=[];let arcLength=0;
        for(let j=0;j<=96;j++){const t=.025+.95*j/96,xx=-w/2+w*t,yy=upperRow?contour.upper(t):contour.lower(t);if(j)arcLength+=Math.hypot(xx-samples[j-1].x,yy-samples[j-1].y);samples.push({x:xx,y:yy,t,length:arcLength});}
        const wanted=Math.floor(arcLength*density),rowCount=Math.min(100,wanted);
        const embed=teeth.gums?clamp(value(teeth,'gumEmbed',35)/100,0,.98):0;
        const bloat=clamp(value(teeth,'gumBloat',.38),0,2);
        const gumAdvance=teeth.gums?positive(value(teeth,'gumThickness',.085))*(1+.45*bloat):0;
        if(gumAdvance&&rowCount){
          const dir=upperRow?-1:1;
          // Swelling adds volume towards the back. The front stays below every tooth surface.
          const gumFront=apertureZ+.022,gumDepth=.013+gumAdvance*(.08+bloat*.24);
          const gum=loft(96,16,(u,angle)=>{
            const p=samples[Math.round(u*96)],c=Math.cos(angle),s=Math.sin(angle);
            const scallop=.06*Math.cos(2*Math.PI*p.length/arcLength*rowCount);
            const across=gumAdvance*(.5+.5*Math.sign(c)*Math.abs(c)**.45)*(1+scallop);
            const local=new THREE.Vector2(p.x,p.y+dir*(inset+across));
            return p2world(local,x,y,gumFront-gumDepth*(1-Math.sign(s)*Math.abs(s)**.45),rot);
          },{caps:true,reverse:upperRow});
          add(gum,material('gums'),teeth,upperRow?'Upper_Gum':'Lower_Gum');
        }
        if(wanted>100)warnings.push(`Teeth: ${wanted} teeth requested on a row; preview draws 100 at the requested size.`);
        if(width>arcLength/(rowCount||1))warnings.push('Tooth width exceeds the available spacing; teeth may overlap. Reduce tooth width or density.');
        for(let i=0;i<rowCount;i++) {
          const target=(i+.5)/rowCount*arcLength;let j=1;while(j<samples.length-1&&samples[j].length<target)j++;
          const a=samples[j-1],b=samples[j],f=(target-a.length)/(b.length-a.length||1),t=mix(a.t,b.t,f),xx=mix(a.x,b.x,f),edge=mix(a.y,b.y,f),dir=upperRow?-1:1,edgeAngle=Math.atan2(b.y-a.y,b.x-a.x),toothRotation=rot+edgeAngle,toothStart=root.children.length;
          const len=length*(upperRow?1:value(teeth,'lowerLength',.8))*(1+variation*Math.sin(i*17.31+seed)*.35),tw=width*(1+variation*Math.cos(i*13.7+seed)*.25);
          let toothPoints;
          if(shape==='round')toothPoints=superEllipse(tw,len,mix(.65,1,clamp(roundness,0,1)),16);
          else if(['pointed','sharp'].includes(shape)){
            const tipWidth=tw*(1-clamp(taper,0,1))*.16;
            toothPoints=softenPolygon(polygon([[-tw/2,0],[tw/2,0],[tipWidth,dir*len],[-tipWidth,dir*len]]),roundness);
          }
          else toothPoints=roundedRect(tw,len,clamp(roundness,0,1)*Math.min(tw,len)*.5);
          if(shape==='round'||shape==='square'||shape==='roundedSquare')for(const p of toothPoints)p.y+=dir*len*.5;
          for(const p of toothPoints){const progress=clamp(Math.abs(p.y)/len,0,1);if(!['pointed','sharp'].includes(shape))p.x*=1-clamp(taper,0,1)*progress;p.x+=value(toothShape,'curvature',0)*len*progress*progress;if(abstraction>0)p.y*=1-abstraction*.7;}
          const overlap=Math.min(gumAdvance*.85,len*(1-abstraction*.7)*embed);
          const cy=edge+dir*(inset+gumAdvance-overlap),zoff=apertureZ+(teeth.gums?.044:.004);
          const clearanceToLip=Math.max(.004,nearLip-zoff-.015);
          const toothDepth=Math.min(depth,clearanceToLip*.72);
          const bevel=Math.min(tw*.12,.008,clearanceToLip*.15);
          if(teeth.type==='outline'||teeth.type==='drawn')ring(toothPoints,teeth,x+xx*Math.cos(rot)-cy*Math.sin(rot),y+xx*Math.sin(rot)+cy*Math.cos(rot),zoff,positive(value(teeth,'stroke',.018,['strokeWidth'])),Math.min(.01,clearanceToLip),1,0,material('teeth'),toothRotation,'Outlined_Tooth');
          else if(teeth.type==='paint'||teeth.type==='painted')patch({points:toothPoints},teeth,x+xx*Math.cos(rot)-cy*Math.sin(rot),y+xx*Math.sin(rot)+cy*Math.cos(rot),zoff+.002,toothRotation,material('teeth'),'Painted_Tooth');
          else if(teeth.type==='carved') {
            const carve=positive(value(teeth,'carveDepth',depth));
            patch({points:toothPoints},teeth,x+xx*Math.cos(rot)-cy*Math.sin(rot),y+xx*Math.sin(rot)+cy*Math.cos(rot),zoff+.002,toothRotation,material('teeth','dark'),'Carved_Tooth_Inset');
            ring(toothPoints,teeth,x+xx*Math.cos(rot)-cy*Math.sin(rot),y+xx*Math.sin(rot)+cy*Math.cos(rot),zoff+.003,Math.min(.035,carve*.12),Math.min(clearanceToLip*.68,carve*.15),.3,0,material('teeth','light'),toothRotation,'Carved_Tooth_Edge');
          } else plate(toothPoints,teeth,x+xx*Math.cos(rot)-cy*Math.sin(rot),y+xx*Math.sin(rot)+cy*Math.cos(rot),zoff,toothDepth,material('teeth'),'Solid_Tooth',toothRotation,bevel);
          for(const object of root.children.slice(toothStart)){
            object.userData.teethRow=upperRow?'upper':'lower';
            object.userData.mouthLocal={x:xx,y:cy};
            if(!tongue||upperRow)continue;
            const pos=object.geometry.attributes.position;
            let left=Infinity,right=-Infinity,top=-Infinity,front=-Infinity;
            for(let v=0;v<pos.count;v++){
              const dx=pos.getX(v)-x,dy=pos.getY(v)-y;
              const lateral=dx*Math.cos(rot)+dy*Math.sin(rot);
              left=Math.min(left,lateral);right=Math.max(right,lateral);
              top=Math.max(top,dy*Math.cos(rot)-dx*Math.sin(rot));
              front=Math.max(front,pos.getZ(v));
            }
            if(left<=tongueX+tongueWidth*.5&&right>=tongueX-tongueWidth*.5){
              lowerToothTop=Math.max(lowerToothTop,top);
              lowerToothFront=Math.max(lowerToothFront,front);
            }
          }
          stats.teeth++;
        }
      }
    }
    if(tongue) {
      const tw=tongueWidth,tl=positive(value(tongue,'length',.8)),th=positive(value(tongue,'thickness',.065));
      const curl=Math.max(0,value(tongue,'curl',.3)),clearance=positive(value(tongue,'clearance',.045));
      const tx=tongueX,ty=value(tongue,'offsetY',0,['y']),tz=value(tongue,'projection',0,['z']);
      const t=.5+tx/w,lower=contour.lower(t),upper=contour.upper(t);
      const rootY=contour.closed?(lower+upper)*.5:clamp(
        Math.max(mix(lower,upper,.35)+ty,lowerToothTop+Math.min(tl*.18,h*.16)),
        mix(lower,upper,.08),mix(lower,upper,.92));
      const rootPoint=p2world(new THREE.Vector2(tx,rootY),x,y,apertureZ,rot);
      // The cut mouth has a recessed backing fixed to the shell. Its siblings receive
      // mouthShift below, so convert the backing depth to their coordinate system.
      const rootSurface=!contour.closed&&mouthCut&&opening.geometry
        ?cutBacking(rootPoint.x+mouthShift.x,rootPoint.y+mouthShift.y)-mouthShift.z
        :rootPoint.z+(contour.closed?.012:0);
      const bevel=Math.min(th*.3,.025);
      const rootDepth=rootSurface-th*.7;
      const lip=p2world(new THREE.Vector2(tx,lower),x,y,apertureZ,rot);
      const exitDepth=Math.max(rootDepth,lip.z+(showRim?lipExtension:0)+bevel,lowerToothFront+clearance+bevel);
      const firstObstacle=Math.max(lower,lowerToothTop);
      const riseLength=clamp(rootY-firstObstacle,Math.min(tl*.08,.05),tl*.65);
      const tongueDepth=f=>{
        const progress=Math.min(1,f*tl/riseLength);
        const rise=progress*(2-progress);
        // Keep the root inside the mouth. Additional projection bends the free end.
        return mix(rootDepth,exitDepth,rise)+Math.max(0,tz+curl*tl*.45)*f*f;
      };
      const tonguePoints=tongue.type==='triangle'?softenPolygon(polygon([[-tw/2,0],[tw/2,0],[0,-tl]]),value(tongue,'roundness',.1)):tongue.type==='round'||tongue.type==='oval'?superEllipse(tw,tl,.35+.65*value(tongue,'roundness',.7),40).map(p=>new THREE.Vector2(p.x,p.y-tl*.5)):roundedRect(tw,tl,clamp(value(tongue,'roundness',.7,['cornerRoundness']),0,1)*Math.min(tw,tl)*.5).map(p=>new THREE.Vector2(p.x,p.y-tl*.5));
      const topY=Math.max(...tonguePoints.map(p=>p.y));
      for(const point of tonguePoints)point.y-=topY;
      const blank=new THREE.ExtrudeGeometry(asShape(tonguePoints),{depth:th,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2});
      const g=refineProjection(blank,tl/16);
      const pa=g.attributes.position;
      const taper=clamp(value(tongue,'taper',.15),0,.99);
      for(let i=0;i<pa.count;i++) {
        const localY=pa.getY(i),f=clamp(-localY/tl,0,1);
        const point=rotate2(new THREE.Vector2(pa.getX(i)*(1-taper*f)+tx,rootY+localY),rot);
        pa.setXYZ(i,x+point.x,y+point.y,tongueDepth(f)+pa.getZ(i));
      }
      g.computeVertexNormals();add(g,material('tongue'),tongue,'Tongue');
      const groove=value(tongue,'groove',0);
      if(groove>0){
        const line=[];
        for(let i=2;i<=25;i++){
          const f=i/28,point=rotate2(new THREE.Vector2(tx,rootY-tl*f),rot);
          line.push([x+point.x,y+point.y,tongueDepth(f)+th+bevel]);
        }
        tube(tongue,line,groove*.4,groove*.2,material('tongue','dark'),'Tongue_Groove');
      }
      if(tw>w*.9)warnings.push('Tongue is wider than most of the opening; use the manual offset or reduce tongue width if it intersects the rim.');
    }
    for(const mesh of root.children.slice(mouthStart))mesh.position.add(mouthShift);
  }

  const haloMounts=[];
  for(const halo of all('halo')){
    const radius=Math.max(hw,hh)*.5*positive(value(halo,'radius',1.22));
    const above=halo.haloPlacement==='above',angle=radians(halo,'tilt',4)+(above?Math.PI*5/12:0);
    const meshes=[];
    for(const {geometry} of haloGeometry(halo.type,radius,positive(value(halo,'thickness',.032)),boundedCount(halo,'count',24,64))){
      const m=add(geometry,material('halo'),halo,'Halo_'+halo.type);
      if(m){m.rotation.x=angle;meshes.push(m);}
    }
    if(meshes.length)haloMounts.push({halo,above,meshes});
  }
  for(const frame of all('frame')) {
    const scale=positive(value(frame,'scale',1.13));
    const stretch=positive(value(frame,'width',1));
    const rotation=radians(frame),pitch=radians(frame,'pitch',-8);
    const length=positive(value(frame,'length',value(frame,'amplitude',.5)))*scale;
    const width=positive(value(frame,'baseWidth',value(frame,'thickness',.15)))*scale;
    const mat=material('frame');
    const count=boundedCount(frame,'count',14,96);
    function markProgress(mesh,at) {
      if (!mergeFrame || !mesh) return;
      const geometry=mesh.geometry;
      const values=Float32Array.from({length:geometry.attributes.position.count},(_,i)=>at(i,geometry));
      geometry.setAttribute('ornamentProgress',new THREE.BufferAttribute(values,1));
    }
    function frameTube(path,radius,tipRadius,material,name,start=0) {
      const mesh=tube(frame,path,radius,tipRadius,material,name);
      markProgress(mesh,(i,g)=>start+(1-start)*g.attributes.uv.getY(i));
    }
    const anchor=(angle)=>{
      const p=mask.edge(angle,.93);
      p.z=mask.snout?mix(p.z,mask.frontAt(.93,p.x,p.y),.32):mix(mask.backAt(.93),mask.frontAt(.93),.32);
      return p;
    };
    const along=(origin,angle,distance,side=0)=>new THREE.Vector3(
      origin.x+Math.cos(angle)*distance*stretch-Math.sin(angle)*side,
      origin.y+Math.sin(angle)*distance+Math.cos(angle)*side,
      origin.z+Math.sin(pitch)*distance);
    if(['horns','antlers'].includes(frame.type)){
      const spread=value(frame,'spread',.7),curve=value(frame,'curve',.55);
      const taper=value(frame,'taper',.95);
      for(const side of [-1,1]){
        const angle=(side===1?.79:Math.PI-.79)+rotation;
        const base=anchor(angle);
        const direction=angle+side*mix(.36,-.28,spread);
        const first=along(base,direction,length*.35,side*length*curve*.12);
        const elbow=along(base,direction,length*.72,side*length*curve*.32);
        const tip=along(base,direction,length,side*length*curve*.57);
        const path=[base,first,elbow,tip];
        frameTube(path,width,Math.max(.003,width*(1-taper)),mat,'Frame_Horn');
        if(frame.type==='antlers'){
          const branches=boundedCount(frame,'branches',4,16);
          const stem=new THREE.CatmullRomCurve3(path);
          for(let i=0;i<branches;i++){
            const attachment=.25+.55*(i+1)/(branches+1);
            const branchBase=stem.getPoint(attachment);
            const arc=stem.getLengths(), sample=attachment*(arc.length-1), index=Math.floor(sample);
            const pathFraction=mix(arc[index],arc[index+1],sample-index)/arc.at(-1);
            frameTube([branchBase,along(branchBase,direction-side*.85,length*.22,side*.1),along(branchBase,direction-side*1.03,length*(.26+spread*.21))],width*.38,Math.max(.002,width*(1-taper)*.5),mat,'Antler_Branch',pathFraction);
          }
        }
      }
    }else if(frame.type==='crown'){
      const tiers=boundedCount(frame,'tiers',3,10),flare=value(frame,'flare',.55);
      const step=positive(value(frame,'stepHeight',.18))*scale,fan=value(frame,'fanCurve',.65);
      for(let tier=0;tier<tiers;tier++){
        const vertices=[],faces=[],segments=28;
        for(let i=0;i<=segments;i++){
          const angle=rotation+mix(Math.PI*.12,Math.PI*.88,i/segments),base=anchor(angle);
          const height=step*(tier+1)*(.55+flare+Math.sin(i/segments*Math.PI)**Math.max(.2,2-fan*1.65));
          const tip=along(base,angle,height);
          tip.z-=tier*.019;
          vertices.push(base.x,base.y,base.z-tier*.02,tip.x,tip.y,tip.z);
          if(i){const j=(i-1)*2;faces.push(j,j+1,j+2,j+1,j+3,j+2);}
        }
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
        geometry.setIndex(faces);geometry.computeVertexNormals();
        markProgress(add(geometry,tier%2?material('frame','light'):mat,frame,'Fan_Crown_Tier'),i=>i%2);
      }
    }else{
      for(let i=0;i<count;i++){
        const angle=i*TAU/count+rotation;
        const base=anchor(angle),tip=along(base,angle,length);
        if(frame.type==='star'||frame.type==='spikes'){
          const isSpike=frame.type==='spikes';
          const radius=isSpike?width:width*.78;
          const taper=isSpike?clamp(value(frame,'taper',.96),.1,1):.99;
          const sweptTip=along(base,angle,length,isSpike?value(frame,'sweep',.12)*length:0);
          const geometry=new THREE.CylinderGeometry(radius*(1-taper),radius,sweptTip.distanceTo(base),isSpike?5:3,1);
          if(!isSpike)geometry.scale(1,1,.28);
          const mesh=add(geometry,mat,frame,isSpike?'Frame_Spike':'Star_Point',base.clone().lerp(sweptTip,.5));
          markProgress(mesh,(i,g)=>.5+g.attributes.position.getY(i)/sweptTip.distanceTo(base));
          if(mesh)mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),sweptTip.clone().sub(base).normalize());
        }else if(frame.type==='dreads'){
          const curl=value(frame,'curl',.2),spread=value(frame,'spread',.4);
          const end=along(base,angle,spread*length*.4);
          end.y-=length;
          const midway=base.clone().lerp(end,.45);midway.x+=curl*Math.sin(angle);midway.z+=curl*.2;
          frameTube([base,midway,end],width*.53,width*.34,mat,'Frame_Dreadlock');
        }else if(frame.type==='petals'){
          const radius=positive(value(frame,'petalWidth',.22))*scale*.5;
          const sharpness=value(frame,'sharpness',.4);
          frameTube([base,base.clone().lerp(tip,.5),tip],t=>Math.max(.002,radius*(.17+.83*Math.sin(Math.PI*t)**Math.max(.15,.55+sharpness))),0,mat,'Frame_Petal');
        }else if(frame.type==='bone'){
          const curve=value(frame,'curve',.25);
          frameTube([base,along(base,angle,length*.5,curve),tip],width*.52,width*.33,mat,'Halo_Bone');
          markProgress(sphere(frame,tip.x,tip.y,tip.z,width*.69,width*.69,width*.47,mat,'Bone_End'),()=>1);
        }else{
          const curl=value(frame,'curl',value(frame,'waviness',.1));
          const flames=frame.type==='flames',waves=frame.type==='waves';
          const midA=along(base,angle,length*.32,curl*.55);
          const midB=along(base,angle,length*.71,-curl*(flames||waves?.5:.2));
          const taper=flames?value(frame,'taper',.9):.78;
          frameTube([base,midA,midB,tip],width*.55,Math.max(.002,width*.55*(1-taper)),mat,flames?'Frame_Flame':waves?'Frame_Wave':'Sun_Ray');
        }
      }
    }
  }

  // Detail layers have a separate builder so each slot shares the same budgets and surface mapping.
  addDetails({all,value,positive,clamp,radians,rotate2,smoothContour,polygon,ellipsePoints,roundedRect,makeContour,material,stars,add,plate,patch,ring,sphere,tube,boundedCount,p2world,surface,hw,hh,seed});
  distortMeshes(root.children.filter(mesh=>mesh!==headMesh&&mesh.userData.group!=='back'&&!(snout&&mesh.name==='Mouth_Star_Interior')),active,layout,toothShape,seed);
  const iris=first('iris');
  if(iris){
    const v=iris.values;
    for(const opening of root.children.filter(m=>m.name==='Eye_Star_Interior')){
      const anchor=eyeAnchors.get(opening),footprint=eyeFootprint(opening,anchor);
      if(footprint.area<=Math.max(0,v.areaThreshold)||!footprint.width||!footprint.height)continue;
      const profile=irisProfile(footprint,iris.type,v);
      const attach=(group,name,width,height,lift)=>{
        const geometry=irisGeometry(footprint,profile,width,height,lift);
        if(!geometry)return null;
        const mesh=add(geometry,material(group),iris,name);
        if(mesh)eyeAnchors.set(mesh,anchor);
        return mesh;
      };
      if(attach('iris','Eye_Iris',profile.width,profile.height,.0015)){
        attach('pupil','Eye_Pupil',profile.width*clamp(v.pupilWidth/100,0,1),profile.height*clamp(v.pupilHeight/100,0,1),.003);
      }
    }
  }
  if(snout){
    // Resolve in head-local space after shape generation and distortion. Features
    // on one mount share a translation, including the iris and its ornaments.
    const mounts=new Map(),noseMount={},oralMount={};
    for(const mesh of root.children){
      const g=mesh.userData.group;
      if(['head','frame','back','halo','hoodDecor'].includes(g))continue;
      let key=eyeAnchors.get(mesh)??mesh;
      if(['mouth','teeth','tongue'].includes(g))key=oralMount;
      if(g==='nose')key=noseMount;
      if(g==='nostrils')key=mesh.userData.placement==='face'?'nostril'+mesh.userData.nostrilSide:noseMount;
      if(!mounts.has(key))mounts.set(key,[]);
      mounts.get(key).push(mesh);
    }
    const p=new THREE.Vector3();
    for(const [key,meshes] of mounts){
      let lift=key===oralMount?lipSeat:0;
      if(key===oralMount&&headMesh?.parent){
        const backing=meshes.find(mesh=>mesh.name==='Mouth_Star_Interior')??meshes.find(mesh=>mesh.name==='Closed_Mouth_Seam');
        if(backing)lift+=mouthSeatClearance(headMesh.geometry,backing,lift);
      }
      if(key!==oralMount)for(const mesh of meshes){
        mesh.updateMatrix();
        const pos=mesh.geometry.attributes.position;
        for(let i=0;i<pos.count;i++){
          p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrix);
          const base=surface(p.x,p.y);
          lift=Math.max(lift,shellMask.front(p.x,p.y)-Math.max(base,p.z));
        }
      }
      for(const mesh of meshes)mesh.position.z+=lift;
      if(key===oralMount&&opening?.lips){
        const wall=snoutLipWall(opening.lips,shellMask.front,surface,lift,Math.min(hw,hh)*.035);
        if(wall)add(wall,material(headPart.type==='cloth'?'back':'head'),headPart,'Snout_Lip_Wall');
      }
    }
  }
  const paint=first('maskPaint');
  if(paint&&headMesh?.parent){
    const base=headMesh.geometry;
    headMesh.geometry=paintMaskShell(base,paint.type,paint.values);
    const baseHex='#'+headMesh.material.color.getHexString();
    const paintMat=material('maskPaint');
    paintMat.color.set(neighborInk(baseHex));
    paintMat.userData.exportColor=paintMat.color.getHex();
    paintMat.userData.baseColor=paintMat.color.clone();
    headMesh.material=[headMesh.material,paintMat];
    headMesh.userData.paintPartId=paint.id;
    base.dispose();
  }

  if(haloMounts.length){
    const headBounds=new THREE.Box3();
    for(const m of root.children)if(m===headMesh||m.userData.group==='back')headBounds.expandByObject(m,true);
    if(headBounds.isEmpty())headBounds.set(new THREE.Vector3(-hw/2,-hh/2,-hd),new THREE.Vector3(hw/2,hh/2,0));
    const center=headBounds.getCenter(new THREE.Vector3());
    for(const {halo,above,meshes} of haloMounts){
      const bounds=new THREE.Box3();
      for(const m of meshes)bounds.expandByObject(m,true);
      const height=value(halo,above?'angelDistance':'saintOffset',.32,['height'])*hh*.5;
      const rearward=value(halo,above?'angelOffset':'saintDistance',.6,['offset']);
      const y=above?headBounds.max.y+height-bounds.min.y:height;
      const z=above?center.z-rearward:headBounds.min.z-rearward-bounds.max.z;
      for(const m of meshes)m.position.set(center.x,y,z);
    }
  }

  if (shellFusion !== 'off') {
    const backs=root.children.filter(mesh=>mesh.userData.group==='back');
    const noseSections=[];
    try {
      if(headMesh?.parent)for(const mesh of primaryNoses){
        const section=splitNoseBase(mesh,shellMask.front);
        if(section)noseSections.push(section);
      }
      const framePieces=mergeFrame ? root.children.filter(mesh=>mesh.userData.group==='frame') : [];
      const hoodDecor=root.children.filter(mesh=>mesh.userData.group==='hoodDecor');
      const fuse=decor=>fuseShell(headMesh?.parent && headMesh,backs,shellFusion==='original',framePieces,noseSections.map(s=>s.root),decor);
      let result;
      try {
        result=fuse(hoodDecor);
      } catch(error) {
        if (!(error instanceof RangeError) || !hoodDecor.length) throw error;
        result=fuse([]);
        warnings.push('Hood decorations kept separate: '+error.message);
      }
      if(result.hoodMaterial)paintFrameGradient(result.geometry,result.hoodMaterial,frameTransition ?? frameTransitionSettings());
      if (result.gradientMaterial) {
        paintFrameGradient(result.geometry,result.gradientMaterial,frameTransition ?? frameTransitionSettings());
      }
      if(result.noseMaterial)paintFrameGradient(result.geometry,result.noseMaterial,noseTransition ?? frameTransitionSettings());
      stats.fusion=result.message;
      if(mergeNoseBase && !noseSections.length && headMesh?.parent)stats.fusion=backs.length || framePieces.length || hoodDecor.length ? stats.fusion+' · No solid nose base' : 'No solid nose base';
      if (result.joined) {
        const oldMaterials=new Set(result.joined.flatMap(mesh=>[].concat(mesh.material)));
        headMesh.userData.framingPositions=headMesh.geometry.attributes.position;
        headMesh.geometry.dispose();
        headMesh.geometry=result.geometry;
        headMesh.material=result.materials.length===1 ? result.materials[0] : result.materials;
        headMesh.userData.fused=true;
        for(const section of noseSections)if(result.joined.includes(section.root)){
          section.original.geometry.dispose();
          section.original.geometry=section.shaft;
        }
        for (const mesh of result.joined.filter(m=>m.parent===root)) {
          root.remove(mesh);
          mesh.geometry.dispose();
        }
        stats.meshes-=result.joined.length-noseSections.filter(s=>result.joined.includes(s.root)).length;
        const used=new Set(root.children.flatMap(mesh=>[].concat(mesh.material)));
        for (const m of oldMaterials) if (!used.has(m) && !m.userData.shared) m.dispose();
      }
    } catch (error) {
      stats.fusion='Merge skipped';
      warnings.push(error.message);
    } finally {
      for(const section of noseSections){
        section.root.geometry.dispose();
        if(section.original.geometry!==section.shaft)section.shaft.dispose();
      }
    }
  }

  // Finite geometry is essential when users expand numerical ranges aggressively.
  root.position.set(value(headPart,'x',0),value(headPart,'y',0),0);
  root.rotation.z=radians(headPart);
  root.updateMatrixWorld(true);
  const invalid=[];
  root.traverse(object=>{if(!object.isMesh)return;const pa=object.geometry.attributes.position;let valid=true;for(let i=0;i<pa.array.length;i++)if(!Number.isFinite(pa.array[i])){valid=false;break;}if(!valid)invalid.push(object);else stats.triangles+=(object.geometry.index?.count||pa.count)/3;});
  for(const object of invalid){object.removeFromParent();object.geometry.dispose();stats.meshes--;warnings.push(`${object.name}: invalid geometry was omitted. Check zero or extreme dimensions.`);}
  if(root.children.length===0)warnings.push('No visible mask geometry is enabled.');
  const facialAnchors={eyes:eyeAnchors,surface:shellMask.front,mountSurface:surface,mouth:mouth?{x:mouthX+mouthShift.x,y:mouthY+mouthShift.y,
    angle:mouthRotation,width:mouthContour.width,height:mouthContour.height,cut:mouthCut}:null};
  return {group:root,warnings:[...new Set(warnings)],stats,nostrilPlacement,facialAnchors};
}
