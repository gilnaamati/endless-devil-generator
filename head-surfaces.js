import * as THREE from './vendor/three.module.js';
import { clipMouth, contains } from './mouth-clip.js';

const TAU = Math.PI * 2;
const mix = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

// A radial lookup shares the mask's actual outline between the shell and every fitted part.
export function maskSurface(outline, x, y, thickness, frontCurve, backCurve, relief, snout) {
  const count = 384;
  const radius = Array.from({ length: count }, (_, i) => {
    const angle = i * TAU / count;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    let nearest = Infinity;
    for (let j = 0; j < outline.length; j++) {
      const a = outline[j], b = outline[(j + 1) % outline.length];
      const sx = b.x - a.x, sy = b.y - a.y;
      const cross = dx * sy - dy * sx;
      if (Math.abs(cross) < 1e-10) continue;
      const distance = (a.x * sy - a.y * sx) / cross;
      const edge = (a.x * dy - a.y * dx) / cross;
      if (distance > 0 && edge >= -1e-8 && edge <= 1 + 1e-8) nearest = Math.min(nearest, distance);
    }
    return Number.isFinite(nearest) ? nearest : 1;
  });
  const edgeRadius = angle => {
    const index = ((angle / TAU % 1 + 1) % 1) * count;
    const i = Math.floor(index) % count;
    return mix(radius[i], radius[(i + 1) % count], index % 1);
  };
  const profile = r => (Math.sqrt(Math.max(0.035, 1 - .965 * r * r)) - Math.sqrt(.035)) / (1 - Math.sqrt(.035));
  const radiusAt = (px, py) => Math.hypot(px - x, py - y) / edgeRadius(Math.atan2(py - y, px - x));
  const frontAt = (r, px=x, py=y) => frontCurve * profile(r) + (relief ? relief(px,py,r) : 0) + (snout ? snout(px,py,r) : 0);
  const backAt = (r,px=x,py=y) => frontCurve * profile(r) + (relief ? relief(x,y,r) : 0) + (snout ? snout(px,py,r) : 0) - Math.max(thickness * .18, thickness + (frontCurve - backCurve) * profile(r));
  return {
    x, y, thickness, edgeRadius, frontAt, backAt, snout,
    front: (px, py) => frontAt(radiusAt(px, py),px,py),
    back: (px, py) => backAt(radiusAt(px, py),px,py),
    edge: (angle, inset = 1) => {
      const r = edgeRadius(angle) * inset;
      const px=x+Math.cos(angle)*r,py=y+Math.sin(angle)*r;
      return new THREE.Vector3(px,py,backAt(inset,px,py));
    },
  };
}

// Indexed lofts keep curved forms smooth with a small vertex budget.
export function loft(sections, sides, point, { reverse = false, caps = false } = {}) {
  const positions = [], uv = [], faces = [];
  const triangle = (a, b, c) => reverse ? faces.push(c, b, a) : faces.push(a, b, c);
  for (let row = 0; row <= sections; row++) {
    for (let side = 0; side < sides; side++) {
      const p = point(row / sections, side / sides * TAU);
      positions.push(p.x, p.y, p.z);
      uv.push(side / sides, row / sections);
      if (row === 0) continue;
      const a = (row - 1) * sides + side, b = (row - 1) * sides + (side + 1) % sides;
      triangle(a, b, a + sides);
      triangle(b, b + sides, a + sides);
    }
  }
  if (caps) {
    for (let side = 1; side < sides - 1; side++) {
      triangle(0, side + 1, side);
      triangle(sections * sides, sections * sides + side, sections * sides + side + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

export function maskShell(mask,sides=64) {
  const rows = mask.snout ? Array.from({length:33},(_,i)=>i/2) : [0, 2, 4, 6, 8, 10, 12, 14, 15, 16];
  const planar = [new THREE.Vector2(mask.x, mask.y)];
  const front = [mask.frontAt(0)], back = [mask.backAt(0)], triangles = [];
  for (const row of rows.slice(1)) {
    const radius = Math.sin(row * Math.PI / 32);
    const start = planar.length, previous = start - sides;
    for (let side = 0; side < sides; side++) {
      const {x, y} = mask.edge(side * TAU / sides, radius);
      planar.push(new THREE.Vector2(x, y));
      const edge = row === 16;
      const outer = mask.frontAt(radius,x,y);
      const middle = (outer + mask.backAt(radius,x,y)) / 2;
      front.push(edge ? middle : outer);
      back.push(edge ? middle : mask.backAt(radius,x,y));
      const next = (side + 1) % sides;
      if (start === 1) triangles.push([0, start + side, start + next]);
      else triangles.push(
        [previous + side, start + side, previous + next],
        [start + side, start + next, previous + next],
      );
    }
  }
  const rimStart = planar.length - sides;
  const rearIndex = i => i < rimStart ? i + planar.length : i;
  const position = [], uv = [], faces = [];
  for (const depth of [front, back]) {
    const length = depth === front ? planar.length : rimStart;
    for (let i = 0; i < length; i++) {
      const {x, y} = planar[i];
      position.push(x, y, depth[i]);
      uv.push(x, y);
    }
  }
  for (const [a, b, c] of triangles) faces.push(a, b, c, rearIndex(c), rearIndex(b), rearIndex(a));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return {geometry, planar, triangles, rearIndex, rimStart};
}

function cross2(a,b,c) {
  return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
}

function segmentsTouch(a,b,c,d,epsilon) {
  if (Math.max(a.x,b.x)+epsilon<Math.min(c.x,d.x) || Math.max(c.x,d.x)+epsilon<Math.min(a.x,b.x) ||
      Math.max(a.y,b.y)+epsilon<Math.min(c.y,d.y) || Math.max(c.y,d.y)+epsilon<Math.min(a.y,b.y)) return false;
  const side=(a,b,p)=> {
    const area=cross2(a,b,p);
    return Math.abs(area)<=epsilon*a.distanceTo(b)?0:Math.sign(area);
  };
  return side(a,b,c)*side(a,b,d)<=0 && side(c,d,a)*side(c,d,b)<=0;
}

function cleanLoop(contour,epsilon){
  const loop=[];
  for(const point of contour){
    if(!loop.length||loop.at(-1).distanceTo(point)>epsilon)loop.push(point);
  }
  if(loop.length>1&&loop[0].distanceTo(loop.at(-1))<=epsilon)loop.pop();
  return loop.filter((point,i)=>{
    const previous=loop[(i+loop.length-1)%loop.length],next=loop[(i+1)%loop.length];
    const straight=Math.abs(cross2(previous,point,next))<=epsilon*previous.distanceTo(next);
    return !straight || point.distanceToSquared(previous)+point.distanceToSquared(next)>previous.distanceToSquared(next)+epsilon**2;
  });
}

export function shellWithMouthCut(base,contour,scale) {
  const epsilon=Math.max(1e-9,scale*1e-8);
  const outline=cleanLoop(contour,scale*1e-6);
  const border=base.planar.slice(base.rimStart);
  if(outline.length<3||Math.abs(THREE.ShapeUtils.area(outline))<=epsilon**2){
    return {reason:'the mouth contour has no open area'};
  }
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length];
    for(let j=i+2;j<outline.length;j++){
      if(i===0&&j===outline.length-1)continue;
      if(segmentsTouch(a,b,outline[j],outline[(j+1)%outline.length],epsilon)){
        return {reason:'the mouth contour crosses itself'};
      }
    }
  }

  const clipped=clipMouth(border,outline,epsilon);
  if(!clipped)return {reason:'the cut boundaries could not be resolved'};
  const {shell,opening,lips}=clipped;
  if(!shell.length)return {accepted:true,consumed:true};
  if(!opening.length)return {accepted:true,disjoint:true};
  const geometry=clipShellFacets(base,outline,epsilon);
  if(!geometry)return {reason:'the cut facets could not be triangulated'};
  return {accepted:true,geometry,opening,lips};
}

// Keep both curved surfaces in the same triangulation so cut-wall edges match.
// Inserted vertices inherit position and shading from their original facet.
function clipShellFacets(base,outline,epsilon) {
  const {geometry:source,planar,triangles,rearIndex}=base;
  const {position:sourcePosition,normal:sourceNormal}=source.attributes;
  const position=[],normal=[],uv=[],faces=[],boundary=new Map(),vertices=new Map();
  const mouthBounds=new THREE.Box2().setFromPoints(outline).expandByScalar(epsilon);
  const mouthEdges=outline.map((point,i)=>new THREE.Box2().setFromPoints([point,outline[(i+1)%outline.length]]).expandByScalar(epsilon));
  const box=new THREE.Box2();
  const append=(point,indices,weights)=>{
    for(const [attribute,target] of [[sourcePosition,position],[sourceNormal,normal]]){
      for(let axis=0;axis<3;axis++){
        target.push(indices.reduce((sum,id,i)=>sum+attribute.array[id*3+axis]*weights[i],0));
      }
    }
    uv.push(point.x,point.y);
    return position.length/3-1;
  };
  const vertex=(point,indices,weights)=>{
    const x=Math.floor(point.x/epsilon),y=Math.floor(point.y/epsilon);
    for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
      const nearby=vertices.get(i+':'+j)??[];
      const found=nearby.find(entry=>point.distanceToSquared(entry.point)<=epsilon**2);
      if(found)return found;
    }
    const front=append(point,indices,weights);
    const rear=indices.map(rearIndex);
    const onRim=indices.every((id,i)=>id===rear[i]||Math.abs(weights[i])<1e-9);
    const pair={front,back:onRim?front:append(point,rear,weights),point};
    const key=x+':'+y;
    if(!vertices.has(key))vertices.set(key,[]);
    vertices.get(key).push(pair);
    return pair;
  };
  const add=(a,b,c)=>{
    if(a===b||b===c||c===a)return;
    faces.push(a.front,b.front,c.front,c.back,b.back,a.back);
    for(const [u,v] of [[a,b],[b,c],[c,a]]){
      const key=Math.min(u.front,v.front)+':'+Math.max(u.front,v.front);
      if(boundary.has(key))boundary.delete(key);
      else boundary.set(key,[u,v]);
    }
  };
  for(const facet of triangles){
    const points=facet.map(i=>planar[i]);
    box.setFromPoints(points);
    if(!box.intersectsBox(mouthBounds)||!mouthEdges.some(edge=>box.intersectsBox(edge))){
      if(!mouthBounds.containsPoint(points[0])||!contains(outline,points[0])){
        add(...points.map((point,i)=>vertex(point,[facet[i]],[1])));
      }
      continue;
    }
    const clipped=clipMouth(points,outline,epsilon,{shellOnly:true});
    if(!clipped)return null;
    const [a,b,c]=points,area=cross2(a,b,c);
    for(const {outer,holes} of clipped.shell){
      const indices=THREE.ShapeUtils.triangulateShape(outer,holes);
      const points=outer.concat(...holes);
      const mapped=points.map(point=>{
        const wb=cross2(a,point,c)/area,wc=cross2(a,b,point)/area;
        return vertex(point,facet,[1-wb-wc,wb,wc]);
      });
      for(const [u,v,w] of indices){
        const area=cross2(points[u],points[v],points[w]);
        if(area>0)add(mapped[u],mapped[v],mapped[w]);
        else if(area<0)add(mapped[u],mapped[w],mapped[v]);
      }
    }
  }
  if(!faces.length)return null;
  for(const [a,b] of boundary.values()){
    if(a.front!==a.back)faces.push(a.front,a.back,b.front);
    if(b.front!==b.back)faces.push(b.front,a.back,b.back);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(faces);
  return geometry;
}

// Simplify the lip after lifting its outline to the curved face. Open cuts
// retain both endpoints and closed cuts retain their main bends.
export function simplifyLip({points,closed}, surface, tolerance) {
  if(points.length<4)return points;
  const projected=points.map(({x,y})=>new THREE.Vector3(x,y,surface(x,y)));
  if(closed)projected.push(projected[0]);
  const keep=new Set([0,projected.length-1]);
  const line=new THREE.Line3(),nearest=new THREE.Vector3();
  const retainBends=(start,end)=>{
    line.set(projected[start],projected[end]);
    let farthest=-1,distance=tolerance**2;
    for(let i=start+1;i<end;i++){
      const error=projected[i].distanceToSquared(line.closestPointToPoint(projected[i],true,nearest));
      if(error>distance){farthest=i;distance=error;}
    }
    if(farthest===-1)return;
    keep.add(farthest);
    retainBends(start,farthest);
    retainBends(farthest,end);
  };
  if(closed){
    let opposite=1;
    for(let i=2;i<points.length;i++){
      if(projected[0].distanceToSquared(projected[i])>projected[0].distanceToSquared(projected[opposite]))opposite=i;
    }
    keep.add(opposite);
    retainBends(0,opposite);
    retainBends(opposite,points.length);
  }else retainBends(0,points.length-1);
  const simplified=points.filter((_,i)=>keep.has(i));
  return closed&&simplified.length<3?points:simplified;
}

export function triangulateRegions(regions,maxEdge,rounds=4){
  const positions=[],uvs=[],front=[];
  const epsilon=Math.max(1e-8,maxEdge*1e-5);
  for(const region of regions){
    const outer=cleanLoop(region.outer,epsilon),holes=region.holes.map(hole=>cleanLoop(hole,epsilon)).filter(hole=>hole.length>=3);
    if(outer.length<3)continue;
    const points=outer.concat(...holes);
    const offset=positions.length/3;
    const triangles=THREE.ShapeUtils.triangulateShape(outer,holes);
    for(const [a,b,c] of triangles){
      const area=cross2(points[a],points[b],points[c]);
      if(area>0)front.push(offset+a,offset+b,offset+c);
      else if(area<0)front.push(offset+a,offset+c,offset+b);
    }
    for(const point of points){positions.push(point.x,point.y,0);uvs.push(point.x,point.y);}
  }
  if(!front.length)return null;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(front);
  return refineProjection(geometry,maxEdge,rounds);
}

export function rearVolume(mask, width, height, depth, roundness, bulge) {
  return loft(12, 36, (t, a) => {
    const side = Math.cos(a), vertical = Math.sin(a);
    const seam = mask.edge(a, .98);
    const angular = t * Math.PI / 2;
    const radius = Math.max(.001, Math.cos(angular) ** clamp(1.65 - roundness, .35, 2.4));
    const transition = THREE.MathUtils.smoothstep(t, 0, .6);
    const templeWidth = width * .50 * (1 + bulge * .2) * (1 + Math.min(vertical, 0) * .16);
    const x = mix(seam.x, mask.x + side * templeWidth, transition);
    const y = mix(seam.y, mask.y + vertical * height * .48 + height * .08, transition);
    return new THREE.Vector3(mask.x + (x - mask.x) * radius, mask.y + (y - mask.y) * radius + transition * (1 - radius) * height * .13, mix(seam.z + .022, -mask.thickness, transition) - depth * Math.sin(angular));
  }, { reverse: true, caps: true });
}

export function cowlDrape(mask, width, height, length, depth, { flare, taper, folds, roundness }) {
  const chin = mask.y - height * .47;
  return loft(10, 32, (t, a) => {
    const side = Math.cos(a), front = Math.sin(a);
    const taperAtHem = 1 + (flare - taper * .5) * t;
    const fold = folds * (Math.cos(a * 7 + t * 1.7) + .42 * Math.sin(a * 11 - t * 2)) * (.35 + t * .65);
    const spread = width * mix(.285, .48, t) * taperAtHem;
    const reach = depth * mix(.35, .50 + roundness * .11, t);
    const cowlZ = -mask.thickness - depth * .40;
    const shoulder = height * (.20 - Math.max(0, front) * .22);
    const hem = chin - length * t + shoulder * (1 - t) + folds * t * Math.sin(a * 3);
    return new THREE.Vector3(mask.x + side * (spread + fold), hem, cowlZ + front * (reach + fold));
  });
}

// Triangulate once and refine large projected surfaces so interior vertices also follow curvature.
export function refineProjection(geometry, maxEdge, maxRounds = 4) {
  const attr = geometry.attributes.position;
  const positions = Array.from(attr.array);
  const uvs = Array.from(geometry.attributes.uv.array);
  let faces = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: attr.count }, (_, i) => i);
  if (attr.count < 3) return geometry;
  for (let round = 0; round < maxRounds; round++) {
    const mids = new Map(), split = [];
    const midpoint = (a, b) => {
      const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
      if (mids.has(key)) return mids.get(key);
      const index = positions.length / 3;
      for (let k = 0; k < 3; k++) positions.push((positions[a * 3 + k] + positions[b * 3 + k]) / 2);
      for (let k = 0; k < 2; k++) uvs.push((uvs[a * 2 + k] + uvs[b * 2 + k]) / 2);
      mids.set(key, index);
      return index;
    };
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i], b = faces[i + 1], c = faces[i + 2];
      const edges = [[a, b], [b, c], [c, a]];
      const lengths = edges.map(([u, v]) => Math.hypot(positions[u * 3] - positions[v * 3], positions[u * 3 + 1] - positions[v * 3 + 1]));
      const length = Math.max(...lengths);
      if (length > maxEdge) midpoint(...edges[lengths.indexOf(length)]);
    }
    if (!mids.size) break;
    const between = (a, b) => mids.get(`${Math.min(a, b)}:${Math.max(a, b)}`);
    for (let i = 0; i < faces.length; i += 3) {
      let a = faces[i], b = faces[i + 1], c = faces[i + 2];
      let ab = between(a, b), bc = between(b, c), ca = between(c, a);
      const count = Number(ab !== undefined) + Number(bc !== undefined) + Number(ca !== undefined);
      if (count === 0) split.push(a, b, c);
      else if (count === 3) split.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else {
        while (ab === undefined || (count === 2 && bc === undefined)) {
          [a, b, c] = [b, c, a];
          [ab, bc, ca] = [bc, ca, ab];
        }
        if (count === 1) split.push(a, ab, c, ab, b, c);
        else split.push(a, ab, c, ab, bc, c, ab, b, bc);
      }
    }
    faces = split;
  }
  geometry.deleteAttribute('normal');
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(faces);
  return geometry;
}

// Both surfaces are piecewise planar in head coordinates. The largest depth
// difference on an overlap occurs at a vertex of the clipped triangle.
export function mouthSeatClearance(shell,mouth,seat){
  const pos=mouth.geometry.attributes.position,index=mouth.geometry.index;
  mouth.updateMatrix();
  const vertices=Array.from({length:pos.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mouth.matrix));
  const bounds=new THREE.Box3().setFromPoints(vertices),span=bounds.getSize(new THREE.Vector3());
  if(span.x<=1e-8||span.y<=1e-8)return 0;
  const cells=20,bins=Array.from({length:cells*cells},()=>[]);
  const binX=x=>clamp(Math.floor((x-bounds.min.x)*cells/span.x),0,cells-1);
  const binY=y=>clamp(Math.floor((y-bounds.min.y)*cells/span.y),0,cells-1);
  function visitBins(a,b,c,fn){
    const left=binX(Math.min(a.x,b.x,c.x)),right=binX(Math.max(a.x,b.x,c.x));
    const bottom=binY(Math.min(a.y,b.y,c.y)),top=binY(Math.max(a.y,b.y,c.y));
    for(let y=bottom;y<=top;y++)for(let x=left;x<=right;x++)fn(bins[y*cells+x]);
  }
  for(let i=0;i<(index?.count??pos.count);i+=3){
    const a=vertices[index?index.getX(i):i],b=vertices[index?index.getX(i+1):i+1],c=vertices[index?index.getX(i+2):i+2];
    const area=cross2(a,b,c);
    if(Math.abs(area)<1e-12)continue;
    const dx=((b.z-a.z)*(c.y-a.y)-(c.z-a.z)*(b.y-a.y))/area;
    const dy=((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))/area;
    const face={points:area>0?[a,b,c]:[a,c,b],a,dx,dy,last:-1};
    visitBins(a,b,c,bin=>bin.push(face));
  }
  const sp=shell.attributes.position,si=shell.index;
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  let extra=0;
  for(let i=0;i<si.count;i+=3){
    a.fromBufferAttribute(sp,si.getX(i));b.fromBufferAttribute(sp,si.getX(i+1));c.fromBufferAttribute(sp,si.getX(i+2));
    if(Math.max(a.x,b.x,c.x)<bounds.min.x||Math.min(a.x,b.x,c.x)>bounds.max.x||
       Math.max(a.y,b.y,c.y)<bounds.min.y||Math.min(a.y,b.y,c.y)>bounds.max.y||
       Math.max(a.z,b.z,c.z)+.004<bounds.min.z+seat+extra)continue;
    visitBins(a,b,c,bin=>{
      for(const face of bin){
        if(face.last===i)continue;
        face.last=i;
        let poly=[a,b,c];
        for(let j=0;j<3&&poly.length;j++){
          const u=face.points[j],v=face.points[(j+1)%3],out=[];
          let prev=poly.at(-1),d=cross2(u,v,prev);
          for(const p of poly){
            const e=cross2(u,v,p);
            if((d<0)!==(e<0))out.push(prev.clone().lerp(p,d/(d-e)));
            if(e>=0)out.push(p);
            prev=p;d=e;
          }
          poly=out;
        }
        for(const p of poly){
          const z=face.a.z+face.dx*(p.x-face.a.x)+face.dy*(p.y-face.a.y);
          extra=Math.max(extra,p.z-z-seat+.004);
        }
      }
    });
  }
  return extra;
}

// Join the rigid lip mount to the edge of the opening where the muzzle slopes
// away. Open runs end at the mask silhouette and must not be joined across it.
export function snoutLipWall(runs,shellFront,restFront,lift,maxEdge){
  const pos=[],uv=[],faces=[];
  let deepest=0;
  for(const {points,closed} of runs){
    let last=-1;
    const column=(x,y)=>{
      const low=shellFront(x,y)-.005,high=Math.max(low,restFront(x,y)+lift-.003);
      const idx=pos.length/3;
      deepest=Math.max(deepest,high-low);
      pos.push(x,y,low,x,y,high);uv.push(x,y,x,y);
      if(last>=0)faces.push(last,idx,last+1,idx,idx+1,last+1);
      last=idx;
    };
    column(points[0].x,points[0].y);
    for(let i=0;i<points.length-(closed?0:1);i++){
      const a=points[i],b=points[(i+1)%points.length];
      const n=Math.min(64,Math.max(1,Math.ceil(a.distanceTo(b)/maxEdge)));
      for(let j=1;j<=n;j++)column(mix(a.x,b.x,j/n),mix(a.y,b.y,j/n));
    }
  }
  if(deepest<.015||!faces.length)return null;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(faces);g.computeVertexNormals();
  return g;
}
