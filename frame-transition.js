import * as THREE from './vendor/three.module.js';

// Controls are percentages of each ornament's own root-to-tip length.
export const FRAME_TRANSITION_FIELDS = {
  length: {label:'Gradient length', unit:'%', step:1, min:1, max:100, initial:55, range:[10,100]},
  offset: {label:'Gradient offset', unit:'%', step:1, min:0, max:99, initial:0, range:[0,80]},
};

export function frameTransitionSettings(saved) {
  const result={};
  for (const [key,field] of Object.entries(FRAME_TRANSITION_FIELDS)) {
    const raw=saved?.[key];
    const bounded=(n,fallback)=>Number.isFinite(n) ? THREE.MathUtils.clamp(Math.round(n),field.min,field.max) : fallback;
    const min=bounded(raw?.min,field.range[0]);
    const max=Math.max(min,bounded(raw?.max,field.range[1]));
    result[key]={min,max,value:THREE.MathUtils.clamp(bounded(raw?.value,field.initial),min,max),locked:raw?.locked===true};
  }
  return result;
}

export function paintFrameGradient(geometry,material,settings) {
  const kind=material?.userData.gradientTarget;
  const progress=kind && geometry.getAttribute(kind+'Progress');
  if (!progress) return;
  const start=settings.offset.value/100, end=Math.min(1,start+settings.length.value/100);
  const from=new THREE.Color(material.userData.shellColor), to=new THREE.Color(material.userData.frameColor);
  const color=new THREE.Color();
  const colors=geometry.getAttribute('color') ?? new THREE.BufferAttribute(new Float32Array(progress.count*3),3);
  const blend=geometry.getAttribute('frameBlend') ?? new THREE.BufferAttribute(new Float32Array(progress.count),1);
  for (const i of geometry.userData.gradientVertices[kind]) {
    const t=THREE.MathUtils.smoothstep(progress.getX(i),start,end);
    color.lerpColors(from,to,t);
    colors.setXYZ(i,color.r,color.g,color.b);
    blend.setX(i,t);
  }
  geometry.setAttribute('color',colors);
  geometry.setAttribute('frameBlend',blend);
  colors.needsUpdate=true;
  blend.needsUpdate=true;
}
