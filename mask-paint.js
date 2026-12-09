import * as THREE from './vendor/three.module.js';

const point=(x,y)=>new THREE.Vector2(x,y);
const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);

// Build convex tiles in the shell's original front-plane UV coordinates.
// Both inks partition the same facets, including already-cut mouth boundaries.
function paintTiles(type,v,bounds){
 const size=bounds.getSize(point()),center=bounds.getCenter(point());
 const short=Math.min(size.x,size.y),extent=Math.hypot(size.x,size.y);
 const tiles=[];
 const tile=(points,ink)=>{
  tiles.push({points,ink:ink&1,bounds:new THREE.Box2().setFromPoints(points)});
 };
 const length=(percent,unit)=>Math.max(extent/90,unit*percent/100);
 if(type==='grid'||type==='stripes'){
  const angle=(v.rotation??0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const xSpan=Math.abs(c)*size.x+Math.abs(s)*size.y,ySpan=Math.abs(s)*size.x+Math.abs(c)*size.y;
  const w=type==='grid'?length(v.blockWidth??25,short):length(v.bandWidth??22,xSpan);
  const h=type==='grid'?length(v.blockHeight??25,short):ySpan;
  const at=(x,y)=>point(center.x+c*x-s*y,center.y+s*x+c*y);
  const nx=Math.ceil(xSpan/(2*w)),ny=Math.ceil(ySpan/(2*h));
  for(let i=-nx;i<nx;i++){
   // A stripe crosses the entire other axis, with a colour boundary at x=0.
   const rows=type==='stripes'?1:ny*2;
   for(let j=0;j<rows;j++){
    const row=j-ny,y=type==='stripes'?-h:row*h,top=type==='stripes'?h:y+h;
    tile([at(i*w,y),at((i+1)*w,y),at((i+1)*w,top),at(i*w,top)],type==='stripes'?i:i+row);
   }
  }
 }else{
  center.x+=size.x*THREE.MathUtils.clamp(v.centerX??0,-400,400)/200;
  center.y+=size.y*THREE.MathUtils.clamp(v.centerY??0,-400,400)/200;
  const width=length(v.bandWidth??14,short);
  const radius=Math.hypot(Math.max(center.x-bounds.min.x,bounds.max.x-center.x),
    Math.max(center.y-bounds.min.y,bounds.max.y-center.y));
  // Even sector count makes both spiral bands meet exactly at the seam.
  const sectors=64,count=Math.ceil(radius/(width*Math.cos(Math.PI/sectors)))+1;
  for(let i=0;i<sectors;i++){
   const a=i*2*Math.PI/sectors,b=(i+1)*2*Math.PI/sectors;
   const shift=type==='spiral'?2*i/sectors:0,next=type==='spiral'?2*(i+1)/sectors:0;
   const at=(n,angle,offset)=>{
    const r=width*Math.max(0,n+offset);
    return point(center.x+r*Math.cos(angle),center.y+r*Math.sin(angle));
   };
   for(let k=type==='spiral'?-2:0;k<count;k++){
    if(k+1+next<=0)continue;
    const points=[at(k,a,shift),at(k+1,a,shift),at(k+1,b,next),at(k,b,next)];
    tile(points,k);
   }
  }
 }
 return tiles;
}

function clip(polygon,edges){
 for(let j=0;j<edges.length;j++){
  const a=edges[j],b=edges[(j+1)%edges.length];
  if(a.equals(b))continue;
  const out=[];
  let prev=polygon.at(-1),d=cross(a,b,prev);
  for(const p of polygon){
   const e=cross(a,b,p);
   if((d<0)!==(e<0))out.push(prev.clone().lerp(p,d/(d-e)));
   if(e>=0)out.push(p);
   prev=p;d=e;
  }
  if(out.length<3)return [];
  polygon=out;
 }
 return polygon;
}

export function paintMaskShell(source,type,values={}){
 const {position,normal,uv}=source.attributes;
 const points=Array.from({length:uv.count},(_,i)=>point(uv.getX(i),uv.getY(i)));
 const bounds=new THREE.Box2().setFromPoints(points),tiles=paintTiles(type,values,bounds);
 const positions=Array.from(position.array),normals=Array.from(normal.array),uvs=Array.from(uv.array);
 const faces=[[],[]],box=new THREE.Box2(),indices=source.index.array;
 for(let i=0;i<indices.length;i+=3){
  const ids=[indices[i],indices[i+1],indices[i+2]];
  const tri=ids.map(id=>points[id]),[a,b,c]=tri,area=cross(a,b,c);
  if(area<=0){faces[0].push(...ids);continue;} // Rear or cut wall.
  box.setFromPoints(tri);
  const vertex=p=>{
   const original=tri.indexOf(p);
   if(original>=0)return ids[original];
   const wb=cross(a,p,c)/area,wc=cross(a,b,p)/area,wa=1-wb-wc;
   const id=positions.length/3;
   for(const [src,dest] of [[position.array,positions],[normal.array,normals]]){
    for(let k=0;k<3;k++)dest.push(wa*src[ids[0]*3+k]+wb*src[ids[1]*3+k]+wc*src[ids[2]*3+k]);
   }
   uvs.push(p.x,p.y);return id;
  };
  for(const tile of tiles){
   if(!tile.bounds.intersectsBox(box))continue;
   const poly=clip(tri,tile.points);
   if(poly.length<3)continue;
   const mapped=poly.map(vertex);
   for(let k=1;k+1<poly.length;k++){
    if(cross(poly[0],poly[k],poly[k+1])>area*1e-12)faces[tile.ink].push(mapped[0],mapped[k],mapped[k+1]);
   }
  }
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
 geometry.setIndex(faces[0].concat(faces[1]));
 geometry.addGroup(0,faces[0].length,0);
 geometry.addGroup(faces[0].length,faces[1].length,1);
 return geometry;
}
