import * as THREE from './vendor/three.module.js';

// Clip evaluated triangles, so both sides of the joint follow the nose's scale,
// pose and distortion. The short overlap seats the original shaft in the union.
const BASE_END=.25, SHAFT_START=.225;

function clip(triangle,limit,keepBelow) {
  const polygon=[];
  let previous=triangle.at(-1);
  for (const vertex of triangle) {
    const inside=keepBelow ? vertex.t<=limit : vertex.t>=limit;
    const wasInside=keepBelow ? previous.t<=limit : previous.t>=limit;
    if (inside!==wasInside && vertex.t!==limit && previous.t!==limit) {
      const f=(limit-previous.t)/(vertex.t-previous.t);
      polygon.push({t:limit,p:previous.p.clone().lerp(vertex.p,f),
        n:previous.n.clone().lerp(vertex.n,f).normalize(),u:previous.u.clone().lerp(vertex.u,f)});
    }
    if (inside) polygon.push(vertex);
    previous=vertex;
  }
  return polygon;
}

function sectionGeometry(polygons,base) {
  const positions=[], normals=[], uv=[], progress=[], cutEdges=[];
  const cutAt=base ? BASE_END : SHAFT_START;
  function append(v) {
    positions.push(v.p.x,v.p.y,v.p.z);
    normals.push(v.n.x,v.n.y,v.n.z);
    uv.push(v.u.x,v.u.y);
    if(base)progress.push(THREE.MathUtils.clamp(v.t/BASE_END,0,1));
  }
  for(const polygon of polygons) {
    for(let i=1;i+1<polygon.length;i++) {
      append(polygon[0]);append(polygon[i]);append(polygon[i+1]);
    }
    for(let i=0;i<polygon.length;i++) {
      const a=polygon[i],b=polygon[(i+1)%polygon.length];
      if(a.t===cutAt && b.t===cutAt)cutEdges.push([a,b]);
    }
  }
  // Seal the voxel input and the buried end of the separate shaft. Each input is one nose body
  // (the two tube barrels are split independently).
  if(cutEdges.length) {
    const center=new THREE.Vector3();
    for(const [a,b] of cutEdges)center.add(a.p).add(b.p);
    center.divideScalar(2*cutEdges.length);
    for(const [a,b] of cutEdges) {
      const n=a.p.clone().sub(b.p).cross(center.clone().sub(b.p)).normalize();
      append({...b,n});append({...a,n});append({...a,p:center,n});
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if(base)geometry.setAttribute('ornamentProgress',new THREE.Float32BufferAttribute(progress,1));
  return geometry;
}

export function splitNoseBase(mesh,surface) {
  const g=mesh.geometry,{position,normal,uv,nosePath}=g.attributes;
  mesh.updateMatrix();
  const world=new THREE.Vector3();
  const vertices=Array.from({length:position.count},(_,i)=>{
    const p=new THREE.Vector3().fromBufferAttribute(position,i);
    world.copy(p).applyMatrix4(mesh.matrix);
    return {p,n:new THREE.Vector3().fromBufferAttribute(normal,i),u:uv?new THREE.Vector2().fromBufferAttribute(uv,i):new THREE.Vector2(),
      t:nosePath ? nosePath.getX(i) : world.z-surface(world.x,world.y)};
  });
  if(!nosePath) {
    // Bridge, disc and filter centre roots follow the curved face. Only the
    // exposed height counts towards the fade on these broad mounts.
    const tip=vertices.reduce((max,v)=>Math.max(max,v.t),0);
    if(tip<1e-6)return null;
    for(const v of vertices)v.t/=tip;
  }
  const base=[],shaft=[];
  for(let i=0;i<(g.index?.count ?? position.count);i+=3) {
    const tri=[0,1,2].map(k=>vertices[g.index ? g.index.getX(i+k) : i+k]);
    const low=clip(tri,BASE_END,true), high=clip(tri,SHAFT_START,false);
    if(low.length>=3)base.push(low);
    if(high.length>=3)shaft.push(high);
  }
  if(!base.length || !shaft.length)return null;
  const root=new THREE.Mesh(sectionGeometry(base,true),mesh.material);
  root.applyMatrix4(mesh.matrix);
  return {root,shaft:sectionGeometry(shaft,false),original:mesh};
}
