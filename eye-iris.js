import * as THREE from './vendor/three.module.js';

// Work in the eye's rotated front plane. Keep each vertex's depth so the ink
// can be clipped to the opening and sit on the same curved triangles.
export function eyeFootprint(mesh,anchor){
 const c=Math.cos(anchor.angle),s=Math.sin(anchor.angle);
 const pos=mesh.geometry.attributes.position,index=mesh.geometry.index;
 const vertices=[],bounds=new THREE.Box2();
 mesh.updateMatrix();
 for(let i=0;i<pos.count;i++){
  const p=new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrix);
  const x=p.x-anchor.x,y=p.y-anchor.y;
  p.set(c*x+s*y,c*y-s*x,p.z);
  vertices.push(p);bounds.expandByPoint(p);
 }
 const triangles=[];
 let area=0;
 for(let i=0;i<(index?.count??pos.count);i+=3){
  const [a,b,d]=[0,1,2].map(j=>vertices[index?index.getX(i+j):i+j]);
  const twice=(b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x);
  if(!twice)continue;
  area+=Math.abs(twice)*.5;
  triangles.push(twice>0?[a,b,d]:[a,d,b]);
 }
 return {anchor,c,s,triangles,area,bounds,width:bounds.max.x-bounds.min.x,height:bounds.max.y-bounds.min.y};
}

function unitOutline(type){
 if(type==='diamond')return [[.5,0],[0,.5],[-.5,0],[0,-.5]];
 if(type==='cat'){
  const points=[];
  for(let i=0;i<16;i++){const t=i/8-1;points.push([.5*(1-t*t),t*.5]);}
  for(let i=0;i<16;i++){const t=1-i/8;points.push([-.5*(1-t*t),t*.5]);}
  return points;
 }
 return Array.from({length:40},(_,i)=>[.5*Math.cos(i*Math.PI/20),.5*Math.sin(i*Math.PI/20)]);
}

export function irisProfile(eye,type,v){
 const outline=unitOutline(type).map(([x,y])=>new THREE.Vector2(x,y));
 const area=Math.max(0,v.areaPercent)*.01*eye.area;
 const ratio=type==='circle'?1:eye.width/eye.height*(type==='cat'?.45:1)*
   Math.max(.001,v.widthWeight)/Math.max(.001,v.heightWeight);
 const square=area/THREE.ShapeUtils.area(outline);
 let width=Math.sqrt(square*ratio),height=Math.sqrt(square/ratio);
 if(width>eye.width&&height>eye.height){
  const scale=Math.max(eye.width/width,eye.height/height);
  width*=scale;height*=scale;
 }
 const center=eye.bounds.getCenter(new THREE.Vector2());
 center.x+=eye.width*v.offsetX/200;center.y+=eye.height*v.offsetY/200;
 return {outline,width,height,center};
}

// The aperture can be non-indexed. Share normals across coincident vertices
// before clipping so small iris polygons do not reveal its triangulation.
function apertureNormals(eye){
 const shared=new Map(),vertices=new Map(),ab=new THREE.Vector3(),ac=new THREE.Vector3();
 for(const [a,b,c] of eye.triangles){
  const normal=ab.subVectors(b,a).cross(ac.subVectors(c,a));
  for(const p of [a,b,c]){
   let n=vertices.get(p);
   if(!n){
    const key=[p.x,p.y,p.z].join('/');
    n=shared.get(key)??new THREE.Vector3();
    vertices.set(p,n);shared.set(key,n);
   }
   n.add(normal);
  }
 }
 for(const n of shared.values())n.normalize();
 return vertices;
}

// Clip each aperture triangle against the convex ink outline. Interpolating z
// at crossings preserves the eye surface even on thin crescents and slits.
export function irisGeometry(eye,profile,width,height,lift){
 if(!(width>0&&height>0))return null;
 const {outline,center}=profile;
 const points=outline.map(p=>new THREE.Vector2(center.x+width*p.x,center.y+height*p.y));
 const edges=points.map((a,i)=>{const b=points[(i+1)%points.length];return {a,dx:b.x-a.x,dy:b.y-a.y};});
 const positions=[],uv=[],normals=[];
 const vertexNormals=eye.normals??=apertureNormals(eye);
 const normal=new THREE.Vector3();
 for(const triangle of eye.triangles){
  if(triangle.every(p=>p.x<center.x-width/2)||triangle.every(p=>p.x>center.x+width/2)||
     triangle.every(p=>p.y<center.y-height/2)||triangle.every(p=>p.y>center.y+height/2))continue;
  let polygon=triangle;
  for(const {a,dx,dy} of edges){
   if(!polygon.length)break;
   let prev=polygon[polygon.length-1],prevSide=dx*(prev.y-a.y)-dy*(prev.x-a.x);
   const next=[];
   for(const p of polygon){
    const side=dx*(p.y-a.y)-dy*(p.x-a.x);
    if((side<0)!==(prevSide<0))next.push(prev.clone().lerp(p,prevSide/(prevSide-side)));
    if(side>=0)next.push(p);
    prev=p;prevSide=side;
   }
   polygon=next;
  }
  if(polygon.length<3)continue;
  const [a,b,d]=triangle;
  const bx=b.x-a.x,by=b.y-a.y,dx=d.x-a.x,dy=d.y-a.y,det=bx*dy-by*dx;
  const [na,nb,nd]=triangle.map(p=>vertexNormals.get(p));
  for(let i=1;i<polygon.length-1;i++){
   for(const p of [polygon[0],polygon[i],polygon[i+1]]){
    positions.push(eye.anchor.x+p.x*eye.c-p.y*eye.s,eye.anchor.y+p.x*eye.s+p.y*eye.c,p.z+lift);
    const u=((p.x-a.x)*dy-(p.y-a.y)*dx)/det,v=(bx*(p.y-a.y)-by*(p.x-a.x))/det;
    normal.copy(na).multiplyScalar(1-u-v).addScaledVector(nb,u).addScaledVector(nd,v).normalize();
    normals.push(normal.x*eye.c-normal.y*eye.s,normal.x*eye.s+normal.y*eye.c,normal.z);
    uv.push(.5+(p.x-center.x)/width,.5+(p.y-center.y)/height);
   }
  }
 }
 if(!positions.length)return null;
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 return geometry;
}
