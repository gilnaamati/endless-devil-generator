import * as THREE from './vendor/three.module.js';

// Five degrees each way about the authored pose.
export const MAX_IDLE_YAW=Math.PI/36;

export function createMaskMotion(root,{eyes,mouth,surface,mountSurface=surface}){
 const targets=[],restYaw=root.rotation.y;
 const point=new THREE.Vector3(),v=new THREE.Vector3();
 for(const mesh of root.children){
  const eye=eyes.get(mesh);
  const isShell=mesh.userData.group==='head';
  if(!eye&&!(mouth&&(['mouth','teeth','tongue'].includes(mesh.userData.group)||(mouth.cut&&isShell))))continue;
  const anchor=eye||mouth,cos=Math.cos(anchor.angle),sin=Math.sin(anchor.angle);
  const position=mesh.geometry.attributes.position,rest=position.array.slice();
  const indices=[],move=[],squeeze=[];
  mesh.updateMatrix();
  const toLocal=new THREE.Matrix3().setFromMatrix4(mesh.matrix).invert();
  for(let i=0;i<position.count;i++){
   point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrix);
   const dx=point.x-anchor.x,dy=point.y-anchor.y;
   const x=dx*cos+dy*sin,y=dy*cos-dx*sin;
   let lateral=0,vertical=0,blink=0;
   if(eye){
    lateral=Math.min(.025,eye.width*.037);
    blink=-y*.13;
   }else{
    // One displacement field keeps the cut lip, gums, teeth and tongue attached.
    const rx=Math.max(.025,mouth.width/2),ry=Math.max(.025,mouth.height/2);
    const reach=Math.max(Math.abs(x)/rx,Math.abs(y)/ry);
    const weight=isShell?1-THREE.MathUtils.smoothstep(reach,1.08,1.6):1;
    vertical=-weight*Math.min(.042,Math.max(.006,ry*.12))*
      (.22+.78*THREE.MathUtils.smoothstep(-y/ry,-.8,.85))*
      (1-.52*THREE.MathUtils.smoothstep(Math.abs(x)/rx,.3,1));
   }
   if(!lateral&&!vertical&&!blink)continue;
   indices.push(i*3);
   // Follow the curvature under the moving feature to keep thin painted parts visible.
   const toOffset=(lx,ly,output)=>{
    const ax=lx*cos-ly*sin,ay=lx*sin+ly*cos;
    const follow=isShell?surface:mountSurface;
    const dz=follow(point.x+ax,point.y+ay)-follow(point.x,point.y);
    v.set(ax,ay,dz).applyMatrix3(toLocal);output.push(v.x,v.y,v.z);
   };
   toOffset(lateral,vertical,move);
   if(eye)toOffset(0,blink,squeeze);
  }
  if(indices.length)targets.push({position,rest,indices:new Uint32Array(indices),move:new Float32Array(move),squeeze:eye?new Float32Array(squeeze):null});
 }
 function apply(time){
  root.rotation.y=restYaw+MAX_IDLE_YAW*(.8*Math.sin(time*.49)+.2*Math.sin(time*.83));
  const gaze=.75*Math.sin(time*1.03)+.25*Math.sin(time*2.17);
  const blink=Math.pow(.5-.5*Math.cos(time*1.34),21);
  const jaw=.72*Math.sin(time*1.37)+.28*Math.sin(time*2.23);
  for(const {position,rest,indices,move,squeeze} of targets){
   const amount=squeeze?gaze:jaw;
   for(let j=0;j<indices.length;j++){
    const i=indices[j],k=j*3;
    for(let n=0;n<3;n++)position.array[i+n]=rest[i+n]+amount*move[k+n]+(squeeze?blink*squeeze[k+n]:0);
   }
   position.needsUpdate=true;
  }
 }
 function restore(){
  root.rotation.y=restYaw;
  for(const {position,rest} of targets){position.array.set(rest);position.needsUpdate=true;}
  root.updateMatrixWorld(true);
 }
 return {apply,restore};
}
