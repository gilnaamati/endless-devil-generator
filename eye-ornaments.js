import * as THREE from './vendor/three.module.js';
import { loft } from './head-surfaces.js';

function interpolate(a,b,t){
  return {local:a.local.clone().lerp(b.local,t),world:a.world.clone().lerp(b.world,t)};
}

function contourAtX(mount,x){
  const hits=[];
  for(let i=Number(!mount.closed);i<mount.samples.length;i++){
    const a=mount.samples[(i+mount.samples.length-1)%mount.samples.length],b=mount.samples[i];
    if((a.local.x>x)===(b.local.x>x))continue;
    hits.push(interpolate(a,b,(x-a.local.x)/(b.local.x-a.local.x)));
  }
  return hits.sort((a,b)=>a.local.y-b.local.y);
}

function widestOpening(hits){
  let span=-1,opening=[];
  for(let i=0;i+1<hits.length;i+=2){
    const height=hits[i+1].local.y-hits[i].local.y;
    if(height>span){
      span=height;
      opening=[hits[i].world,hits[i+1].world];
    }
  }
  return opening;
}

function samplePerimeter(mount,count){
  const {samples,closed}=mount,steps=closed?samples.length:samples.length-1;
  const lengths=[0];
  for(let i=0;i<steps;i++){
    lengths.push(lengths[i]+samples[i].local.distanceTo(samples[(i+1)%samples.length].local));
  }
  const loop=samples.map(sample=>sample.local);
  const reverse=closed ? THREE.ShapeUtils.area(loop)<0 : loop[0].x>loop.at(-1).x;
  let segment=0;
  return Array.from({length:count},(_,i)=>{
    const target=lengths[steps]*(i+.5)/count;
    while(segment<steps-1&&lengths[segment+1]<target)segment++;
    const a=samples[segment],b=samples[(segment+1)%samples.length];
    const sample=interpolate(a,b,(target-lengths[segment])/(lengths[segment+1]-lengths[segment]||1));
    const direction=b.local.clone().sub(a.local).normalize();
    const normal=new THREE.Vector2(direction.y,-direction.x);
    if(closed?reverse:!reverse)normal.negate();
    return {...sample,normal};
  });
}

export function buildEyeOrnaments({details,lip,hood,bare,angle,side,fieldRotation,value,radians,positive,
  add,tube,material,boundedCount}){
  const upper=lip??hood??bare;
  const inner=lip??bare;
  const low=Math.min(...upper.samples.map(point=>point.local.x));
  const high=Math.max(...upper.samples.map(point=>point.local.x));
  const yValues=inner.samples.map(point=>point.local.y);
  const rise=Math.max(...yValues)-Math.min(...yValues);
  const fit=Math.max(.025,Math.hypot(high-low,rise)/.72);
  const thicknessFit=Math.max(.025,Math.min(fit,rise/.35));
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const turned=(x,y)=>new THREE.Vector3(x*cos-y*sin,x*sin+y*cos,0);
  const alongTop=x=>contourAtX(upper,x).at(-1)?.world;
  for(const detail of details){
    const scale=positive(value(detail,'scale',1.08));
    const lift=value(detail,'projection',.24)*fit;
    const thickness=positive(value(detail,'thickness',.065))*thicknessFit;
    const sideways=side*Math.tan(THREE.MathUtils.clamp(radians(detail,'tiltSide'),-1.42,1.42));
    const lean=new THREE.Vector3(sideways*Math.cos(fieldRotation),
      sideways*Math.sin(fieldRotation)+Math.tan(THREE.MathUtils.clamp(radians(detail,'tiltUp'),-1.42,1.42)),0);
    const mat=material(detail.group);
    const bind=(mesh,first,last)=>{if(mesh)mesh.userData.eyeMount={first:first.id,last:last?.id};};
    const raised=(point,xy,z)=>point.clone().add(xy).addScaledVector(lean,z).add(new THREE.Vector3(0,0,z));

    if(detail.type==='eyebrow'){
      const span=Math.min(.91,.67*scale);
      const arch=value(detail,'arch',.35)*.48*fit;
      const curl=value(detail,'curl',.15)*fit;
      const path=Array.from({length:5},(_,i)=>{
        const t=i/4,weight=Math.sin(t*Math.PI);
        const anchor=alongTop(low+(high-low)*(.5+(t-.5)*span));
        return anchor&&raised(anchor,turned(0,(arch+curl*(t-.5)*.24)*weight),lift*weight*.52);
      });
      if(path.every(Boolean)){
        const taper=THREE.MathUtils.clamp(value(detail,'taper',.6),0,.95);
        bind(tube(detail,path,t=>thickness*(1-t*taper)*(.54+.46*Math.sin(t*Math.PI)),null,mat,'Brow'),upper,upper);
      }
    }else if(detail.type==='rings'){
      // A hood is an open arc. Closed rings follow the full lip or bare aperture.
      const count=boundedCount(detail,'count',2,20);
      const spacing=value(detail,'spacing',.1);
      const samples=samplePerimeter(inner,Math.min(inner.samples.length,48));
      const reverse=THREE.ShapeUtils.area(samples.map(sample=>sample.local))<0;
      for(let i=0;i<count;i++){
        const radius=scale*(1+i*spacing);
        const section=loft(8,samples.length,(t,phase)=>{
          const index=Math.round(phase*samples.length/(2*Math.PI))%samples.length;
          const {local,world,normal}=samples[index];
          const bevel=thickness*.18*Math.sin(t*2*Math.PI);
          const offset=turned(local.x*(radius-1)+normal.x*bevel,local.y*(radius-1)+normal.y*bevel);
          const height=(1-Math.cos(t*2*Math.PI))*.5;
          return raised(world,offset,(lift/(1+i)+thickness*.3)*height);
        },{reverse});
        bind(add(section,mat,detail,'Eye_Ring'),inner,inner);
      }
    }else if(detail.type==='cage'){
      const count=boundedCount(detail,'count',5,24);
      const span=Math.min(.89,.73*scale);
      for(let i=0;i<count;i++){
        const offset=count===1?0:(i/(count-1)-.5)*span;
        const x=low+(high-low)*(.5+offset);
        const [bottom,innerTop]=widestOpening(contourAtX(inner,x));
        const top=upper===inner?innerTop:alongTop(x);
        if(!top||!bottom)continue;
        const bow=value(detail,'curve',.2)*.57*fit+lift*.28;
        const middle=raised(top.clone().lerp(bottom,.5),turned(0,0),bow);
        bind(tube(detail,[top,middle,bottom],t=>thickness*(.36+.13*Math.abs(2*t-1)),null,mat,'Eye_Cage_Bar'),upper,inner);
      }
    }else{
      const petals=detail.type==='petals';
      const count=boundedCount(detail,'count',8,30);
      const length=positive(value(detail,'length',.22))*scale*fit;
      for(const {world,normal} of samplePerimeter(upper,count)){
        const outward=turned(normal.x,normal.y);
        const tangent=new THREE.Vector3(-outward.y,outward.x,0);
        if(petals){
          const width=positive(value(detail,'width',.08))*scale*fit;
          const shape=loft(7,8,(t,phase)=>{
            const spread=Math.max(.04,.31*(1-t)+.9*Math.sin(Math.PI*t));
            const center=raised(world,outward.clone().multiplyScalar(length*t),lift*(.36*t+.26*Math.sin(Math.PI*t)));
            return center.addScaledVector(tangent,Math.cos(phase)*width*.5*spread)
              .addScaledVector(new THREE.Vector3(0,0,1),Math.sin(phase)*thickness*.42*spread);
          },{caps:true});
          bind(add(shape,mat,detail,'Eye_Radial_Ornament'),upper);
        }else{
          const taper=THREE.MathUtils.clamp(value(detail,'taper',.9),0,.99);
          const mid=raised(world,outward.clone().multiplyScalar(length*.43),lift*.19);
          const tip=raised(world,outward.clone().multiplyScalar(length),lift*.52);
          bind(tube(detail,[world,mid,tip],thickness*.7,thickness*.7*(1-taper),mat,'Eye_Radial_Ornament'),upper);
        }
      }
    }
  }
}
