import * as THREE from './vendor/three.module.js';

// Sample the actual triangles in mask-local coordinates. Closed parts have a
// solid interior. Uncapped cloth remains a thin sheet around its sampled skin.
function sampleMesh(mesh, origin, step, materialIndex, budget, visit) {
  mesh.updateMatrix();
  const geometry = mesh.geometry;
  const position = geometry.attributes.position;
  const points = Array.from({length: position.count}, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrix)
      .sub(origin).divideScalar(step));
  const box = new THREE.Box3().setFromPoints(points);
  const low = box.min.clone().floor().addScalar(-1);
  const size = box.max.clone().ceil().sub(low).addScalar(3);
  const row = size.x, layer = row * size.y;
  const cells = new Uint16Array(layer * size.z);
  const triangle = new THREE.Triangle(), cellBox = new THREE.Box3();
  const indices = geometry.index;
  const progress=geometry.getAttribute('ornamentProgress');
  const sampled=progress && new Float32Array(cells.length).fill(-1);
  const nearest=progress && new Float32Array(cells.length).fill(Infinity);
  const center=new THREE.Vector3(), closest=new THREE.Vector3(), bary=new THREE.Vector3();
  const groups = Array.isArray(mesh.material) ? geometry.groups :
    [{start: 0, count: indices?.count ?? position.count, materialIndex: 0}];
  const materials = [].concat(mesh.material);
  const fallback = materialIndex(materials[0]);
  for (const group of groups) {
    const ink = materialIndex(materials[group.materialIndex]);
    for (let i = group.start; i < group.start + group.count; i += 3) {
      const a = points[indices ? indices.getX(i) : i];
      const b = points[indices ? indices.getX(i + 1) : i + 1];
      const c = points[indices ? indices.getX(i + 2) : i + 2];
      triangle.set(a, b, c);
      const pa=progress?.getX(indices ? indices.getX(i) : i);
      const pb=progress?.getX(indices ? indices.getX(i+1) : i+1);
      const pc=progress?.getX(indices ? indices.getX(i+2) : i+2);
      const x0 = Math.floor(Math.min(a.x,b.x,c.x)), x1 = Math.floor(Math.max(a.x,b.x,c.x));
      const y0 = Math.floor(Math.min(a.y,b.y,c.y)), y1 = Math.floor(Math.max(a.y,b.y,c.y));
      const z0 = Math.floor(Math.min(a.z,b.z,c.z)), z1 = Math.floor(Math.max(a.z,b.z,c.z));
      budget.checks -= (x1-x0+1)*(y1-y0+1)*(z1-z0+1);
      if (budget.checks < 0) throw new RangeError('Merge exceeds the preview work limit.');
      for (let z=z0; z<=z1; z++) for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
        cellBox.min.set(x,y,z);
        cellBox.max.set(x+1,y+1,z+1);
        if (!cellBox.intersectsTriangle(triangle)) continue;
        const id=x-low.x+(y-low.y)*row+(z-low.z)*layer;
        cells[id]=ink;
        if (progress) {
          center.set(x+.5,y+.5,z+.5);
          triangle.closestPointToPoint(center,closest);
          const distance=center.distanceToSquared(closest);
          if (distance<nearest[id] && triangle.getBarycoord(closest,bary)) {
            nearest[id]=distance;
            sampled[id]=bary.x*pa+bary.y*pb+bary.z*pc;
          }
        }
      }
    }
  }

  // Flood the empty exterior from a padded corner, taking care not to wrap rows.
  const exterior = 65535, queue = new Uint32Array(cells.length);
  let read = 0, write = 0;
  function enqueue(i) {
    if (cells[i] === 0) { cells[i] = exterior; queue[write++] = i; }
  }
  enqueue(0);
  while (read < write) {
    const i = queue[read++], x = i % row, y = Math.floor(i / row) % size.y;
    if (x > 0) enqueue(i-1);
    if (x+1 < row) enqueue(i+1);
    if (y > 0) enqueue(i-row);
    if (y+1 < size.y) enqueue(i+row);
    if (i >= layer) enqueue(i-layer);
    if (i+layer < cells.length) enqueue(i+layer);
  }
  for (let i=0; i<cells.length; i++) {
    if (cells[i] === exterior) continue;
    visit(low.x + i%row, low.y + Math.floor(i/row)%size.y, low.z + Math.floor(i/layer), cells[i] || fallback, sampled?.[i] ?? -1);
  }
}

// Relax the sampled staircase while keeping every vertex within one cell of
// the reconstructed surface. Shared indices keep material boundaries joined.
function smoothSurface(positions, indices, step) {
  const rest=Float32Array.from(positions);
  const sums=new Float32Array(rest.length), counts=new Uint32Array(rest.length/3);
  for (const index of indices) counts[index]+=2;
  for (let pass=0;pass<6;pass++) {
    sums.fill(0);
    for (let i=0;i<indices.length;i+=3) {
      for (let corner=0;corner<3;corner++) {
        const a=3*indices[i+corner], b=3*indices[i+(corner+1)%3];
        for (let k=0;k<3;k++) {
          sums[a+k]+=positions[b+k];
          sums[b+k]+=positions[a+k];
        }
      }
    }
    for (let i=0;i<positions.length;i++) {
      const mean=sums[i]/counts[Math.floor(i/3)];
      const target=.2*positions[i]+.8*mean;
      positions[i]=THREE.MathUtils.clamp(target,rest[i]-step,rest[i]+step);
    }
  }
}

// Surface nets: share one vertex per boundary cell. Each transition between
// occupied and empty samples contributes a quad on the outside of the union.
function surfaceGeometry(field, size, origin, step, materials, progress, owner, intervals) {
  const strides = [1,size.x,size.x*size.y];
  const corners = new Int32Array(8);
  // Index corner bits in x,y,z order for the 12 cube edges.
  for (let c=0;c<8;c++) corners[c]=(c&1)+((c>>1)&1)*size.x+((c>>2)&1)*strides[2];
  const vertices = new Int32Array(field.length);
  const gradients=new Map();
  for(const interval of intervals)if(interval && !gradients.has(interval.kind))gradients.set(interval.kind,{values:[],sources:[]});
  const positions = [], uv = [], faces = materials.map(() => []);
  for (let z=0;z<size.z-1;z++) for (let y=0;y<size.y-1;y++) for (let x=0;x<size.x-1;x++) {
    const i=x+y*size.x+z*strides[2];
    let mask=0;
    for (let c=0;c<8;c++) if (field[i+corners[c]]) mask |= 1<<c;
    if (!mask || mask===255) continue;
    let sx=0,sy=0,sz=0,count=0;
    for (let c=0;c<8;c++) for (let axis=0;axis<3;axis++) {
      const bit=1<<axis;
      if ((c&bit) || !(((mask>>c)^(mask>>(c|bit)))&1)) continue;
      sx+=(c&1)+(axis===0?.5:0);
      sy+=((c>>1)&1)+(axis===1?.5:0);
      sz+=((c>>2)&1)+(axis===2?.5:0);
      count++;
    }
    const px=origin.x+(x+.5+sx/count)*step, py=origin.y+(y+.5+sy/count)*step;
    for(const [kind,gradient] of gradients) {
      // Only average samples from the same ornament. Neighbouring spikes can
      // meet at very different distances along their respective centrelines.
      let source=0, sum=0, samples=0;
      for (const corner of corners) {
        const cell=i+corner;
        if (!field[cell] || progress[cell]<0 || intervals[owner[cell]]?.kind!==kind) continue;
        if (!source) source=owner[cell];
        if (source===owner[cell]) {sum+=progress[cell];samples++;}
      }
      const t=samples ? sum/samples : 0;
      if (source) {
        const interval=intervals[source];
        interval.low=Math.min(interval.low,t);
        interval.high=Math.max(interval.high,t);
      }
      gradient.sources.push(source);
      gradient.values.push(t);
    }
    vertices[i]=positions.length/3;
    positions.push(px,py,origin.z+(z+.5+sz/count)*step);

    for (let axis=0;axis<3;axis++) {
      const neighbor=field[i+strides[axis]], center=field[i];
      if (!!center===!!neighbor) continue;
      const u=strides[(axis+1)%3], v=strides[(axis+2)%3];
      const a=vertices[i], b=vertices[i-u], c=vertices[i-u-v], d=vertices[i-v];
      const bucket=faces[(center||neighbor)-1];
      if (center) bucket.push(a,b,c,a,c,d);
      else bucket.push(a,d,c,a,c,b);
    }
  }
  const geometry=new THREE.BufferGeometry(), indices=[], used=[];
  for (let i=0;i<faces.length;i++) {
    if (!faces[i].length) continue;
    geometry.addGroup(indices.length,faces[i].length,used.length);
    used.push(materials[i]);
    for (const index of faces[i]) indices.push(index);
  }
  smoothSurface(positions,indices,step);
  for (let i=0;i<positions.length/3;i++) {
    uv[2*i]=positions[3*i];
    uv[2*i+1]=positions[3*i+1];
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  for(const [kind,{values,sources}] of gradients) {
    for(let i=0;i<values.length;i++) {
      if(!sources[i])continue;
      const {low,high,start,end}=intervals[sources[i]];
      if(high>low)values[i]=start+(end-start)*(values[i]-low)/(high-low);
    }
    geometry.setAttribute(kind+'Progress',new THREE.Float32BufferAttribute(values,1));
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return {geometry,materials:used};
}

export function fuseShell(shell, backs, retainMaterials, frames=[], noseBases=[], hoodDecor=[]) {
  if (!shell) return {message:'Enable the shell to merge parts.'};
  if (!(backs.length+frames.length+noseBases.length+hoodDecor.length)) return {message:'No enabled parts to merge with the shell.'};
  const meshes=[shell,...backs,...frames,...hoodDecor,...noseBases], bounds=new THREE.Box3();
  for (const mesh of meshes) bounds.expandByObject(mesh,true);
  const span=bounds.getSize(new THREE.Vector3());
  const step=Math.max(span.x,span.y,span.z)/120;
  if (!Number.isFinite(step) || step<=0) return {message:'Merge unavailable for these dimensions.'};
  const shellSpan=new THREE.Box3().setFromObject(shell,true).getSize(new THREE.Vector3());
  if (Math.max(shellSpan.x,shellSpan.y,shellSpan.z)<step*12) {
    return {message:'Merge skipped: the shell is too small at this resolution.'};
  }
  const origin=bounds.min.clone().addScalar(-3.125*step);
  const size=span.divideScalar(step).ceil().addScalar(8);
  const layer=size.x*size.y, length=layer*size.z;
  const owner=new Uint16Array(length), ink=new Uint16Array(length);
  const progress=(frames.length || noseBases.length || hoodDecor.length) ? new Float32Array(length).fill(-1) : null;
  const intervals=[];
  const noseTag={}, hoodTag={};
  const gradientTag={}; // Allocate a rendering material only if a frame actually joins.
  const parents=meshes.map((_,i)=>i);
  function component(i) {
    while (parents[i]!==i) { parents[i]=parents[parents[i]]; i=parents[i]; }
    return i;
  }
  function connect(a,b) { parents[component(b)]=component(a); }
  const palette=[];
  function materialIndex(material) {
    const found=palette.indexOf(material);
    return found<0 ? palette.push(material) : found+1;
  }
  const base=materialIndex([].concat(shell.material)[0]);
  const frameInk=frames.length ? materialIndex(gradientTag) : 0;
  const noseInk=noseBases.length ? materialIndex(noseTag) : 0;
  const hoodInk=hoodDecor.length ? materialIndex(hoodTag) : 0;
  const lastFrame=backs.length+frames.length;
  const lastBody=lastFrame+hoodDecor.length;
  const strides=[1,size.x,layer];
  const budget={checks:12000000};
  for (let n=0;n<meshes.length;n++) {
    const isNose=n>lastBody, isFrame=n>backs.length && n<=lastFrame;
    const isDecor=n>lastFrame && !isNose;
    const isHoodGradient=isDecor && meshes[n].geometry.hasAttribute('ornamentProgress');
    const gradientKind=isNose?'nose':isFrame?'frame':isHoodGradient?'hoodDecor':null;
    if (gradientKind) {
      const values=meshes[n].geometry.getAttribute('ornamentProgress');
      let start=1,end=0;
      for (const value of values.array) {start=Math.min(start,value);end=Math.max(end,value);}
      intervals[n+1]={kind:gradientKind,start,end,low:Infinity,high:-Infinity};
    }
    sampleMesh(meshes[n],origin,step,materialIndex,budget,(x,y,z,material,t)=>{
      const i=x+y*size.x+z*layer;
      // A detached nose cannot join the face indirectly via a horn or hood.
      if(isNose && (owner[i]===1 || strides.some(d=>owner[i+d]===1 || owner[i-d]===1)))connect(n,0);
      if (owner[i]) {
        if(!isNose)connect(n,owner[i]-1);
        // Eye details are thinner than a cell. Keep their visible ink where
        // an iris, pupil or lid shares the surface of another hood eye piece.
        if (isDecor && meshes[n].material.userData.eyeDetailTone && owner[i]>lastFrame+1) ink[i]=material;
      }
      else {
        owner[i]=n+1;
        ink[i]=isNose ? noseInk : isFrame ? frameInk : isHoodGradient ? hoodInk : isDecor ? material : n && !retainMaterials ? base : material;
        if (gradientKind) progress[i]=t;
      }
    });
  }
  for (let i=0;i<length;i++) {
    if (!owner[i] || owner[i]>lastBody+1) continue;
    for (const stride of strides) {
      const other=owner[i+stride];
      if (other && other<=lastBody+1 && other!==owner[i]) connect(owner[i]-1,other-1);
    }
  }
  const connected=meshes.map((_,i)=>component(i)===component(0));
  const joined=meshes.slice(1).filter((_,i)=>connected[i+1]);
  if (!joined.length) return {message:'No shell contact at this resolution.'};
  for (let i=0;i<length;i++) if (!connected[owner[i]-1]) ink[i]=0;
  const result=surfaceGeometry(ink,size,origin,step,palette,progress,owner,intervals);
  if (!result.geometry.index.count) {result.geometry.dispose(); return {message:'No merged surface found.'};}
  const claimed=new Set(), duplicates=[];
  function makeGradient(tag,kind,part) {
    const slot=result.materials.indexOf(tag);
    if(slot<0)return null;
    const shellMaterial=[].concat(shell.material)[0];
    const material=part.material.clone();
    material.name='Hexile_Shell_to_'+({frame:'Frame',nose:'Nose',hoodDecor:'Hood_Decor'}[kind]);
    material.color.setHex(0xffffff);
    material.vertexColors=true;
    material.userData={shared:false,inkGroup:kind,gradientTarget:kind,frameGradient:kind==='frame',exportColor:0xffffff,
      shellInk:shellMaterial.userData.group ?? 'head',
      shellColor:(shellMaterial.userData.baseColor ?? shellMaterial.color).getHex(),
      frameColor:(part.material.userData.baseColor ?? part.material.color).getHex()};
    result.materials[slot]=material;
    const group=result.geometry.groups.find(g=>g.materialIndex===slot);
    const indices=result.geometry.index, vertices=new Set(), remap=new Map();
    for(let i=group.start;i<group.start+group.count;i++){
      const index=indices.getX(i);
      if(claimed.has(index) && !remap.has(index)){
        remap.set(index,result.geometry.attributes.position.count+duplicates.length);
        duplicates.push(index);
      }
      const target=remap.get(index) ?? index;
      vertices.add(target);
      if(target!==index){
        indexList ??=Array.from(indices.array);
        indexList[i]=target;
      }
    }
    for(const index of vertices)claimed.add(index);
    result.geometry.userData.gradientVertices ??={};
    result.geometry.userData.gradientVertices[kind]=Uint32Array.from(vertices);
    return material;
  }
  // Separate GPU vertices only where two independently coloured materials share
  // an edge. Positions and smooth normals across that edge remain identical.
  let indexList;
  const gradientMaterial=makeGradient(gradientTag,'frame',frames[0]);
  const noseMaterial=makeGradient(noseTag,'nose',noseBases[0]);
  const hoodMaterial=makeGradient(hoodTag,'hoodDecor',hoodDecor.find(mesh=>mesh.geometry.hasAttribute('ornamentProgress')));
  if(duplicates.length){
    for(const [key,attr] of Object.entries(result.geometry.attributes)){
      const array=new Float32Array((attr.count+duplicates.length)*attr.itemSize);
      array.set(attr.array);
      duplicates.forEach((source,i)=>array.set(attr.array.subarray(source*attr.itemSize,(source+1)*attr.itemSize),(attr.count+i)*attr.itemSize));
      result.geometry.setAttribute(key,new THREE.BufferAttribute(array,attr.itemSize));
    }
    result.geometry.setIndex(indexList);
  }
  const backCount=connected.slice(1,1+backs.length).filter(Boolean).length;
  const frameCount=connected.slice(1+backs.length,1+lastFrame).filter(Boolean).length;
  const hoodCount=connected.slice(1+lastFrame,1+lastBody).filter(Boolean).length;
  const noseCount=joined.length-backCount-frameCount-hoodCount;
  const pieces=[];
  if (backs.length) pieces.push(`${backCount} of ${backs.length} back pieces`);
  if (frames.length) pieces.push(`${frameCount} of ${frames.length} frame pieces`);
  if(hoodDecor.length)pieces.push(`${hoodCount} of ${hoodDecor.length} hood decoration pieces`);
  if(noseBases.length)pieces.push(`${noseCount} of ${noseBases.length} nose ${noseBases.length===1?"base":"bases"}`);
  return {...result,gradientMaterial,noseMaterial,hoodMaterial,joined,message:'Merged shell + '+pieces.join(' + ')};
}
