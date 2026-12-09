import * as THREE from './vendor/three.module.js';

const TAU=Math.PI*2;
const vector=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

// Weld each continuous surface and batch all shells of the same colour into one mesh.
class Surface {
 constructor(){this.positions=[];this.indices=[];}
 point(p){this.positions.push(p.x,p.y,p.z);return this.positions.length/3-1;}
 tri(a,b,c){this.indices.push(a,b,c);}
 quad(a,b,c,d,flip=false){
  if(flip){this.tri(a,d,b);this.tri(b,d,c);}
  else{this.tri(a,b,d);this.tri(b,c,d);}
 }
 geometry(){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
  g.setIndex(this.indices);g.computeVertexNormals();return g;
 }
}

// Sweep a round cross-section, using the previous ring's frame to avoid sudden twists.
function sweep(surface,path,radius,steps,sides,closed=false){
 const rings=[];let normal;
 const sample=t=>path(closed?(t+1)%1:clamp(t,0,1));
 const count=closed?steps:steps+1;
 for(let i=0;i<count;i++){
  const t=i/steps,p=sample(t),tangent=sample(t+.0001).sub(sample(t-.0001)).normalize();
  if(!normal||Math.abs(normal.dot(tangent))>.97){
   normal=Math.abs(tangent.z)<.85?vector(0,0,1):vector(0,1,0);
  }
  normal.addScaledVector(tangent,-normal.dot(tangent)).normalize();
  const binormal=tangent.clone().cross(normal),ring=[],r=radius(t);
  for(let j=0;j<sides;j++){
   const a=TAU*j/sides;
   ring.push(surface.point(p.clone().addScaledVector(normal,r*Math.cos(a)).addScaledVector(binormal,r*Math.sin(a))));
  }
  rings.push(ring);
 }
 for(let i=0;i<(closed?count:count-1);i++){
  const row=rings[i],next=rings[(i+1)%count];
  for(let j=0;j<sides;j++)surface.quad(row[j],row[(j+1)%sides],next[(j+1)%sides],next[j]);
 }
 if(!closed){
  const first=surface.point(sample(0)),last=surface.point(sample(1));
  for(let j=0;j<sides;j++){
   const k=(j+1)%sides;
   surface.tri(first,rings[0][k],rings[0][j]);surface.tri(last,rings[count-1][j],rings[count-1][k]);
  }
 }
}
function circlePoint(angle,r,z=0){return vector(Math.cos(angle)*r,Math.sin(angle)*r,z);}
function leaf(surface,origin,tangent,radial,length,width,side){
 const direction=tangent.clone().addScaledVector(radial,side*.73).normalize();
 const across=vector(-direction.y,direction.x,0);
 const start=surface.point(origin),rows=[];
 for(let i=1;i<8;i++){
  const t=i/8,envelope=Math.sin(Math.PI*t),p=origin.clone().addScaledVector(direction,t*length)
   .addScaledVector(radial,side*length*.18*t*t);
  p.z+=length*.10*t*t;
  const w=envelope*width*(1-.18*t);
  rows.push([surface.point(p.clone().addScaledVector(across,-w)),
   surface.point(p.clone().add(vector(0,0,w*.29))),
   surface.point(p.clone().addScaledVector(across,w)),surface.point(p.clone().add(vector(0,0,-w*.16)))]);
 }
 const end=origin.clone().addScaledVector(direction,length).addScaledVector(radial,side*length*.18);end.z+=length*.10;
 const tip=surface.point(end);
 for(let j=0;j<4;j++){
  const k=(j+1)%4;surface.tri(start,rows[0][j],rows[0][k]);
  for(let i=0;i+1<rows.length;i++)surface.quad(rows[i][k],rows[i][j],rows[i+1][j],rows[i+1][k]);
  surface.tri(tip,rows.at(-1)[k],rows.at(-1)[j]);
 }
}

export function haloGeometry(style,radius,thickness,detailCount){
 if(style==='none')return [];
 const r=Math.max(.001,radius),w=clamp(thickness,r*.005,r*.18);
 const count=clamp(Math.round(detailCount||18),3,64),s=new Surface();
 const circle=t=>circlePoint(t*TAU,r);
 if(style==='ring')return [{geometry:new THREE.TorusGeometry(r,w,10,Math.max(80,count*3))}];
 if(style==='wire'){
  const twists=Math.max(9,count);
  for(const phase of [0,Math.PI]){
   sweep(s,t=>{const a=t*TAU,b=a*twists+phase;return circlePoint(a,r+.5*w*Math.cos(b),.5*w*Math.sin(b));},
    ()=>.57*w,twists*10,6,true);
  }
  for(let i=0;i<count;i++){
   const a=(i+.3)*TAU/count,c=circlePoint(a,r),radial=circlePoint(a,1),tangent=vector(-radial.y,radial.x,0);
   sweep(s,t=>{
    const coil=t*TAU*1.65;
    return c.clone().addScaledVector(tangent,(t-.5)*3.1*w).addScaledVector(radial,w*Math.cos(coil)).add(vector(0,0,w*Math.sin(coil)));
   },()=>w*.32,18,5);
   for(const side of [-1,1]){
    const curl=side<0?0:TAU*1.65,sign=Math.cos(curl)<0?-1:1;
    const foot=c.clone().addScaledVector(tangent,side*1.55*w).addScaledVector(radial,w*Math.cos(curl)).add(vector(0,0,w*Math.sin(curl)));
    sweep(s,t=>foot.clone().addScaledVector(tangent,side*2.7*w*t).addScaledVector(radial,sign*3.1*w*t).add(vector(0,0,side*w*t)),
     t=>w*(.36-.345*t),2,5);
   }
  }
 }else if(style==='thorns'){
  const vine=t=>circlePoint(t*TAU,r+w*.38*Math.sin(t*TAU*5),w*.42*Math.sin(t*TAU*3));
  sweep(s,vine,t=>w*(.89+.12*Math.cos(t*TAU*7)),Math.max(96,count*4),8,true);
  for(let i=0;i<count;i++){
   const t=i/count,a=t*TAU,radial=circlePoint(a,1),tangent=vector(-radial.y,radial.x,0),base=vine(t);
   for(const side of [-1,1]){
    const length=clamp(w*(side>0?5.8:3.3),r*.049,r*.33)*(1+.17*Math.sin(i*2.32));
    sweep(s,u=>base.clone().addScaledVector(radial,side*length*u).addScaledVector(tangent,length*(u*.15-u*u*.74)).add(vector(0,0,w*.83*u)),
     u=>w*.95*(.018+(1-u)**1.4),8,7);
   }
  }
 }else if(style==='leaves'){
  sweep(s,circle,()=>w*.55,Math.max(80,count*4),7,true);
  const spacing=TAU*r/count,length=Math.min(r*.42,Math.max(spacing*.9,w*4));
  for(let i=0;i<count;i++){
   for(const side of [-1,1]){
    const a=TAU*(i+(side>0?.25:0))/count,radial=circlePoint(a,1),tangent=vector(-radial.y,radial.x,0);
    leaf(s,circlePoint(a,r,w*.20),tangent,radial,length,length*.22,side);
   }
  }
 }else return [];
 return [{geometry:s.geometry()}];
}

function shellZ(x,z,radius){return Math.sqrt(Math.max(0,radius*radius-x*x-z*z));}
function aperture(x,upper){
 const envelope=Math.pow(Math.max(0,1-x*x),.78);
 return (upper?.45:-.32)*envelope-.038*x*envelope;
}
function lidSurface(surface,upper){
 const rows=[],slices=28,layers=5;
 for(let i=0;i<=slices;i++){
  const x=-Math.cos(Math.PI*i/slices),span=Math.sqrt(Math.max(0,1-x*x)),lip=aperture(x,upper),row=[];
  for(let j=0;j<=layers;j++){
   const t=j/layers,z=lip*(1-t)+(upper?span:-span)*t;
   // The margin rolls forward at the lash line and falls back at the socket.
   const scale=1.043+.040*Math.sin(Math.PI*t)*(1-t);
   row.push(surface.point(vector(x*scale,shellZ(x,z,1)*scale,z*scale)));
  }
  rows.push(row);
 }
 for(let i=0;i<slices;i++)for(let j=0;j<layers;j++){
  surface.quad(rows[i][j],rows[i+1][j],rows[i+1][j+1],rows[i][j+1],upper);
 }
}
function lidPoint(x,upper){
 const z=aperture(x,upper);return vector(x,shellZ(x,z,1),z).multiplyScalar(1.043);
}
function lens(surface,axis,angularRadius,radius,inner=0){
 const cross=Math.abs(axis.x)<.85?vector(1,0,0):vector(0,0,1);
 cross.addScaledVector(axis,-cross.dot(axis)).normalize();
 const up=axis.clone().cross(cross),n=24,rows=[];
 const center=inner===0?surface.point(axis.clone().multiplyScalar(radius)):null;
 for(let i=inner===0?1:0;i<=4;i++){
  const angle=inner+(angularRadius-inner)*i/4,row=[];
  for(let j=0;j<n;j++){
   const a=j*TAU/n;
   row.push(surface.point(axis.clone().multiplyScalar(radius*Math.cos(angle))
    .addScaledVector(cross,radius*Math.sin(angle)*Math.cos(a)).addScaledVector(up,radius*Math.sin(angle)*Math.sin(a))));
  }
  rows.push(row);
 }
 for(let j=0;j<n;j++){
  const k=(j+1)%n;if(center!==null)surface.tri(center,rows[0][j],rows[0][k]);
  for(let i=0;i+1<rows.length;i++)surface.quad(rows[i][j],rows[i+1][j],rows[i+1][k],rows[i][k]);
 }
}

// +Y faces out from the hood. Signed gaze inputs in [-1,1] steer toward local X/Z.
export function hoodEyeGeometry(lidded,gazeX=0,gazeY=0){
 let x=clamp(gazeX,-1,1)*(lidded?.59:.84),z=clamp(gazeY,-1,1)*(lidded?.28:.84);
 const length=Math.hypot(x,z),limit=lidded?.65:.86;
 if(length>limit){x*=limit/length;z*=limit/length;}
 const axis=vector(x,shellZ(x,z,1),z),iris=new Surface(),pupil=new Surface(),glint=new Surface();
 lens(iris,axis,.355,1.012);lens(pupil,axis,.158,1.021);lens(pupil,axis,.376,1.017,.350);
 const highlight=axis.clone().add(vector(-.10,.04,.13)).normalize();lens(glint,highlight,.059,1.029);
 const pieces=[{tone:'sclera',geometry:new THREE.SphereGeometry(1,28,12,0,TAU,0,Math.PI/2)},
  {tone:'iris',geometry:iris.geometry()},{tone:'pupil',geometry:pupil.geometry()},{tone:'glint',geometry:glint.geometry()}];
 if(lidded){
  const lid=new Surface(),lash=new Surface();
  for(const upper of [true,false]){
   lidSurface(lid,upper);
   sweep(lid,t=>lidPoint((t*2-1)*.995,upper),t=>.008+.038*Math.sin(Math.PI*t),32,6);
   const count=upper?10:5,side=upper?1:-1;
   for(let i=0;i<count;i++){
    const u=(i+.55)/count,x=(u*2-1)*.94,base=lidPoint(x,upper);
    const length=(upper?.33:.19)*(.45+.55*Math.sin(Math.PI*u));
    sweep(lash,t=>base.clone().add(vector(length*x*.59*t,length*(.63*t-.29*t*t),side*length*(.45*t+.64*t*t))),
     t=>(upper?.025:.017)*(.04+.96*(1-t)),5,5);
   }
  }
  pieces.push({tone:'lid',geometry:lid.geometry()},{tone:'lash',geometry:lash.geometry()});
 }
 return pieces;
}
