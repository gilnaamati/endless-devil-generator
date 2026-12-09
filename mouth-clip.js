import * as THREE from './vendor/three.module.js';

const clamp=THREE.MathUtils.clamp;

export function contains(loop,point){
  let inside=false;
  for(let i=0,j=loop.length-1;i<loop.length;j=i++){
    const a=loop[i],b=loop[j];
    if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}

function buildEdges(loop){
  return loop.map((a,i)=>{
    const b=loop[(i+1)%loop.length];
    return {a,b,direction:b.clone().sub(a),cuts:[0,1]};
  });
}

function splitAtCrossings(first,second,epsilon){
  for(const a of first)for(const b of second){
    if(Math.max(a.a.x,a.b.x)+epsilon<Math.min(b.a.x,b.b.x)||Math.max(b.a.x,b.b.x)+epsilon<Math.min(a.a.x,a.b.x)||
      Math.max(a.a.y,a.b.y)+epsilon<Math.min(b.a.y,b.b.y)||Math.max(b.a.y,b.b.y)+epsilon<Math.min(a.a.y,a.b.y))continue;
    const offset=b.a.clone().sub(a.a);
    const denominator=a.direction.cross(b.direction);
    const lengthA=a.direction.length(),lengthB=b.direction.length();
    const marginA=epsilon/lengthA,marginB=epsilon/lengthB;
    if(Math.abs(denominator)>epsilon*Math.min(lengthA,lengthB)){
      const t=offset.cross(b.direction)/denominator,u=offset.cross(a.direction)/denominator;
      if(t>=-marginA&&t<=1+marginA&&u>=-marginB&&u<=1+marginB){
        a.cuts.push(clamp(t,0,1));b.cuts.push(clamp(u,0,1));
      }
    }else if(Math.abs(offset.cross(a.direction))<=epsilon*lengthA){
      for(const [edge,other,margin] of [[a,b,marginA],[b,a,marginB]]){
        for(const point of [other.a,other.b]){
          const t=point.clone().sub(edge.a).dot(edge.direction)/edge.direction.lengthSq();
          if(t>=-margin&&t<=1+margin)edge.cuts.push(clamp(t,0,1));
        }
      }
    }
  }
}

function planarRegions(segments,points,epsilon){
  const outbound=new Map(),edges=new Map();
  for(const [a,b] of segments){
    const key=a+':'+b;
    if(edges.has(key))continue;
    const edge={a,b,used:false};
    edges.set(key,edge);
    if(!outbound.has(a))outbound.set(a,[]);
    outbound.get(a).push(edge);
  }
  const boundaries=[];
  for(const edge of edges.values()){
    if(edge.used)continue;
    const indices=[];
    let current=edge;
    do{
      current.used=true;
      indices.push(current.a);
      const node=points[current.b];
      const incoming=Math.atan2(points[current.a].y-node.y,points[current.a].x-node.x);
      const clockwise=next=>{
        const outgoing=Math.atan2(points[next.b].y-node.y,points[next.b].x-node.x);
        return (incoming-outgoing+2*Math.PI)%(2*Math.PI);
      };
      const next=(outbound.get(current.b)??[]).find(candidate=>!candidate.used||candidate===edge);
      if(!next)return null;
      current=(outbound.get(current.b)??[]).reduce((best,candidate)=>
        (!candidate.used||candidate===edge)&&clockwise(candidate)<clockwise(best)?candidate:best,next);
    }while(current!==edge);
    const loop=indices.map(index=>points[index]);
    const area=THREE.ShapeUtils.area(loop);
    if(loop.length>=3&&Math.abs(area)>epsilon**2)boundaries.push({loop,area});
  }
  const regions=boundaries.filter(loop=>loop.area>0).map(({loop,area})=>({outer:loop,area,holes:[]}));
  for(const hole of boundaries.filter(loop=>loop.area<0)){
    const parent=regions.filter(region=>contains(region.outer,hole.loop[0])).sort((a,b)=>a.area-b.area)[0];
    if(!parent)return null;
    parent.holes.push(hole.loop);
  }
  return regions;
}

/** Split both outlines at shared intersections, then trace the boundaries of each result. */
export function clipMouth(border,mouth,epsilon,{shellOnly=false}={}){
  const maskEdges=buildEdges(border),mouthEdges=buildEdges(mouth);
  splitAtCrossings(maskEdges,mouthEdges,epsilon);
  const points=[],buckets=new Map();
  const pointId=point=>{
    const x=Math.floor(point.x/epsilon),y=Math.floor(point.y/epsilon);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const nearby=buckets.get((x+i)+':'+(y+j))??[];
      for(const index of nearby)if(point.distanceTo(points[index])<=epsilon)return index;
    }
    const index=points.length;
    const key=x+':'+y;
    if(!buckets.has(key))buckets.set(key,[]);
    points.push(point);buckets.get(key).push(index);
    return index;
  };
  const subtract=[],overlap=[],lipRuns=[];
  let run=[];
  const flushRun=()=>{if(run.length>1)lipRuns.push(run);run=[];};
  for(const [edges,isMouth] of [[maskEdges,false],[mouthEdges,true]]){
    for(const edge of edges){
      const cuts=edge.cuts.sort((a,b)=>a-b);
      const direction=edge.direction.clone().normalize();
      const normal=new THREE.Vector2(-direction.y,direction.x).multiplyScalar(epsilon*.6);
      let aId=pointId(edge.a);
      for(const cut of cuts.slice(1)){
        const bId=pointId(edge.a.clone().addScaledVector(edge.direction,cut));
        if(aId===bId)continue;
        const midpoint=points[aId].clone().lerp(points[bId],.5);
        const left=midpoint.clone().add(normal),right=midpoint.clone().sub(normal);
        const maskLeft=contains(border,left),maskRight=contains(border,right);
        const mouthLeft=contains(mouth,left),mouthRight=contains(mouth,right);
        const record=(target,onLeft,onRight)=>{
          if(onLeft!==onRight)target.push(onLeft?[aId,bId]:[bId,aId]);
        };
        record(subtract,maskLeft&&!mouthLeft,maskRight&&!mouthRight);
        if(!shellOnly){
          record(overlap,maskLeft&&mouthLeft,maskRight&&mouthRight);
          if(isMouth){
            if(maskLeft&&maskRight){
              if(!run.length)run.push(aId);
              run.push(bId);
            }else flushRun();
          }
        }
        aId=bId;
      }
    }
  }
  flushRun();
  if(lipRuns.length>1&&lipRuns.at(-1).at(-1)===lipRuns[0][0]){
    lipRuns[0]=[...lipRuns.pop().slice(0,-1),...lipRuns[0]];
  }
  const shell=planarRegions(subtract,points,epsilon);
  if(shellOnly)return shell?{shell}:null;
  const opening=planarRegions(overlap,points,epsilon);
  if(!shell||!opening)return null;
  const lips=lipRuns.map(indices=>{
    const closed=indices[0]===indices.at(-1);
    return {closed,points:(closed?indices.slice(0,-1):indices).map(index=>points[index])};
  });
  return {shell,opening,lips};
}
