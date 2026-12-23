import {neighborInk} from './dither-composition.js';
import {createMaskMotion,MAX_IDLE_YAW} from './mask-motion.js';
import {DitherRenderer} from './dither-renderer.js';
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import {paintFrameGradient} from './frame-transition.js';
import { buildMask } from './mask-geometry.js';
import { GROUPS, RIM_COLOR, renderParts } from './schema.js';

export function resolveNostrilPlacement(state){
 const parts=renderParts(state).filter(part=>['head','nose','nostrils'].includes(part.group));
 return buildMask(parts).nostrilPlacement;
}

export function frameBounds(box,face,aspect,limits,padding,head=face,view){
 const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 let height=Math.max(size.y,size.x/aspect,.001)*padding;
 const faceHeight=face.max.y-face.min.y;
 if(faceHeight>0){
  height=THREE.MathUtils.clamp(height,faceHeight*100/limits.max,faceHeight*100/limits.min);
 }
 const protectedBox=head.isEmpty()&&view?box:head;
 if(!protectedBox.isEmpty()){
  const top=(view?.marginTop??0)/100,bottom=(view?.marginBottom??0)/100,sides=(view?.marginSides??0)/100;
  if(view){
   const headSize=protectedBox.getSize(new THREE.Vector3());
   height=Math.max(height,headSize.y/(1-top-bottom),headSize.x/(aspect*(1-2*sides)));
  }
  // Prefer the full composition's centre until a head edge reaches its inset.
  for(const [axis,span,negative,positive] of [['y',height,bottom,top],['x',height*aspect,sides,sides]]){
   const low=protectedBox.max[axis]-span*(.5-positive),high=protectedBox.min[axis]+span*(.5-negative);
   center[axis]=low>high?(low+high)/2:THREE.MathUtils.clamp(center[axis],low,high);
  }
 }
 return {height,center};
}

export class MaskViewer {
 constructor(container,{continuous=true,previewRenderer=null,previewSize=0,onSelect=()=>{},onStatus=()=>{},onOrbit=()=>{},onDimensions=()=>{}}={}){
  this.container=container;this.onSelect=onSelect;this.onStatus=onStatus;this.root=null;this.result=null;this.selected=null;this.disposed=false;
  this.previewSize=previewSize;
  this.renderer=previewRenderer??new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(!previewRenderer){this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));this.renderer.setClearColor(0x000000,0);this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.1;container.prepend(this.renderer.domElement);}
  this.scene=new THREE.Scene();this.camera=new THREE.OrthographicCamera(-3,3,3,-3,.01,1000);this.camera.position.set(0,0,20);
  this.controls=new OrbitControls(this.camera,previewRenderer?null:this.renderer.domElement);this.controls.enableDamping=true;this.controls.dampingFactor=.075;this.controls.minZoom=.00001;this.controls.maxZoom=100000;this.controls.enablePan=true;this.controls.autoRotateSpeed=.65;this.controls.target.set(0,-.25,0);
  this.lightMount=new THREE.Group();
  this.scene.add(this.lightMount);
  const ambient=new THREE.AmbientLight(0xb8c4d2,1.15);
  const key=new THREE.DirectionalLight(0xfff0d7,3.8);key.position.set(-5,7,9);
  const fill=new THREE.DirectionalLight(0xa6c3e3,1.6);fill.position.set(5,1,6);
  const rim=new THREE.DirectionalLight(0xdac6a0,2.0);rim.position.set(-3,2,-5);
  this.maskLights=[ambient,key,fill,rim];
  this.lightMount.add(...this.maskLights,key.target,fill.target,rim.target);
  this.homeLightInverse=new THREE.Quaternion();
  this.lightRotation=new THREE.Quaternion();
  this.ditherRenderer=new DitherRenderer(this.scene);this.onDimensions=onDimensions;
  this.controls.addEventListener('end',()=>{if(this.dither?.active)onOrbit();});
  const palette={...GROUPS,pupil:{color:'#281e31'},rim:{color:RIM_COLOR}};
  this.materials=Object.fromEntries(Object.entries(palette).map(([id,g])=>[id,new THREE.MeshStandardMaterial({name:'Hexile_'+id,color:g.color,roughness:.72,metalness:.1,side:THREE.DoubleSide})]));
  for(const[id,m]of Object.entries(this.materials)){m.userData.group=id;m.userData.baseColor=m.color.clone();m.userData.shared=true;}
  this.starMaterial=new THREE.ShaderMaterial({name:'StarryInterior_RenderProjection',side:THREE.DoubleSide,uniforms:{uTime:{value:0},uSeed:{value:14823},uEnabled:{value:1}},vertexShader:`varying vec3 vWorld;void main(){vec4 wp=modelMatrix*vec4(position,1.0);vWorld=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`,fragmentShader:`precision highp float;varying vec3 vWorld;uniform float uTime;uniform float uSeed;uniform float uEnabled;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+uSeed*.013)*43758.5453);}float stars(vec2 p,float scale,float density){vec2 q=p*scale;vec2 cell=floor(q);vec2 f=fract(q);float h=hash(cell);vec2 offset=vec2(hash(cell+17.7),hash(cell+93.1))*.7+.15;float d=length(f-offset);float point=smoothstep(.062,.0,d);float halo=smoothstep(.19,.0,d)*.11;float flicker=.8+.2*sin(uTime*.4+h*18.);return step(1.-density,h)*(point+halo)*flicker;}void main(){vec2 p=vWorld.xy;float mist=sin(p.x*3.1+sin(p.y*2.7))*sin(p.y*4.4-p.x*.8)*.5+.5;vec3 dark=vec3(.003,.005,.012);vec3 nebula=vec3(.009,.013,.028)*mist;float s=stars(p,7.,.23)+stars(p+39.,19.,.06)*.58+stars(p-12.,31.,.025)*.3;vec3 color=dark+(nebula+s*vec3(.65,.77,1.))*uEnabled;gl_FragColor=vec4(color,1.);}`});
  this.starMaterial.userData={exportColor:'#070b19',shared:true};
  if(!previewRenderer){
   this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);
   this.raycaster=new THREE.Raycaster();this.pointer=new THREE.Vector2();let down=null;
   this.renderer.domElement.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};});
   this.renderer.domElement.addEventListener('pointerup',e=>{if(this.presentation||!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)return;const rect=this.renderer.domElement.getBoundingClientRect();this.pointer.set((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);const hit=this.raycaster.intersectObject(this.root||this.scene,true)[0];if(hit){let o=hit.object;while(o&&!o.userData.partId)o=o.parent;if(o?.userData.partId)this.onSelect(Array.isArray(o.material)&&o.material[hit.face?.materialIndex]?.userData.inkGroup==='maskPaint'&&o.userData.paintPartId?o.userData.paintPartId:o.userData.partId);}});
   this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.onStatus(['Graphics context lost. Save JSON and reload to restore the preview.']);});
  }
  this.motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');
  this.frame=()=>{if(this.disposed)return;this.starMaterial.uniforms.uTime.value=performance.now()/1000;if(!this.presentation)this.controls.update();if(!this.paused)this.draw();this.animation=requestAnimationFrame(this.frame);};this.resize();if(continuous)this.frame();
 }
 setPresentation(active){
  if(active===!!this.presentation)return;
  if(active){
   this.presentation={target:this.controls.target.clone(),position:this.camera.position.clone(),zoom:this.camera.zoom,height:this.frustumHeight,auto:this.controls.autoRotate};
   this.controls.autoRotate=false;this.controls.enabled=false;
   this.framePresentation();
  }else{
   const saved=this.presentation;this.presentation=null;
   this.controls.target.copy(saved.target);this.camera.position.copy(saved.position);
   this.camera.zoom=saved.zoom;this.frustumHeight=saved.height;
   this.controls.enabled=true;this.controls.autoRotate=saved.auto;
   this.camera.lookAt(saved.target);this.resize();
  }
 }
 framePresentation(){
  this.fit(true);
 }
 fit(animate=false,thumbnail){
  if(!this.root)return;
  this.camera.updateMatrixWorld(true);
  const local=new THREE.Matrix4(),point=new THREE.Vector3(),box=new THREE.Box3(),face=new THREE.Box3(),head=new THREE.Box3();
  const restYaw=this.root.rotation.y;
  for(const yaw of animate&&this.idleActive()?[-MAX_IDLE_YAW,0,MAX_IDLE_YAW]:[0]){
   this.root.rotation.y=restYaw+yaw;this.root.updateMatrixWorld(true);
   this.root.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    local.multiplyMatrices(this.camera.matrixWorldInverse,mesh.matrixWorld);
    const protect=thumbnail&&!['frame','halo','hoodDecor','attachments'].includes(mesh.userData.group);
    const p=mesh.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
     point.fromBufferAttribute(p,i).applyMatrix4(local);box.expandByPoint(point);
     if(mesh.name==='Head_Mask'&&!mesh.userData.fused)face.expandByPoint(point);
     if(protect)head.expandByPoint(point);
    }
    const originalFace=mesh.userData.framingPositions;
    if(originalFace)for(let i=0;i<originalFace.count;i++){
     face.expandByPoint(point.fromBufferAttribute(originalFace,i).applyMatrix4(local));
    }
   });
  }
  this.root.rotation.y=restYaw;this.root.updateMatrixWorld(true);
  if(box.isEmpty())return;
  const {height,center}=frameBounds(box,face,this.aspect||1,this.framing??{min:50,max:80},animate?1.025:1.25,thumbnail?head:face,thumbnail);
  center.applyMatrix4(this.camera.matrixWorld);
  const distance=Math.max(15,box.getSize(point).length()*2);
  this.camera.getWorldDirection(point);
  this.controls.target.copy(center);this.camera.position.copy(center).addScaledVector(point,-distance);
  this.camera.far=Math.max(1000,distance*4);this.camera.lookAt(center);this.camera.zoom=thumbnail?.zoom??1;
  this.frustumHeight=height;this.resize();
 }
 resize(){const w=this.previewSize||this.container.clientWidth,h=this.previewSize||this.container.clientHeight;if(!w||!h)return;if(this.previewSize)this.ditherRenderer.setPatternScale(this.dither,this.previewSize,1);else this.ditherRenderer.resize(this.renderer,w,h,this.dither);this.onDimensions(this.renderer.domElement.width,this.renderer.domElement.height);const changed=this.aspect!==w/h;this.aspect=w/h;if(changed&&this.presentation){this.framePresentation();return;}const half=this.frustumHeight?this.frustumHeight/2:3;this.camera.left=-half*this.aspect;this.camera.right=half*this.aspect;this.camera.top=half;this.camera.bottom=-half;this.camera.updateProjectionMatrix();}
 update(state,{fit=false,cacheKey}={}){
  this.framing=state.framing;
  const start=performance.now();this.starMaterial.uniforms.uSeed.value=state.appearanceSeed;
  const cached=this.recentModels?.get(cacheKey);
  const result=cached??buildMask(renderParts(state),{starMaterial:this.starMaterial,materials:this.materials,seed:state.appearanceSeed,budget:1400,shellFusion:state.shellFusion,mergeFrame:state.mergeFrame,frameTransition:state.colorTransitions?.shellToFrame,mergeNoseBase:state.mergeNoseBase,noseTransition:state.colorTransitions?.shellToNose});
  if(this.root){
   this.scene.remove(this.root);
   if(this.currentKey===undefined)this.disposeGroup(this.root);
   else{
    this.recentModels??=new Map();
    this.recentModels.delete(cacheKey);
    this.recentModels.set(this.currentKey,this.result);
    if(this.recentModels.size>5){
     const oldest=this.recentModels.keys().next().value;
     this.disposeGroup(this.recentModels.get(oldest).group);
     this.recentModels.delete(oldest);
    }
   }
  }
  this.currentKey=cacheKey;
  this.root=result.group;this.motion=null;this.result=result;this.scene.add(this.root);this.root.updateMatrixWorld(true);this.ditherRenderer.setRoot(this.root);this.setDither(state.dither);this.setViewOptions(state.view);this.select(this.selected);if(fit||!this.frustumHeight)this.fit();
  result.stats.buildMs=Math.round(performance.now()-start);this.onStatus(result.warnings,result.stats);return result;
 }
 idleActive(){return !!this.view?.idleMotion&&!this.motionPreference.matches;}
 draw(prepareCamera){
  const moving=this.root&&this.idleActive();
  if(moving){
   if(!this.motion)this.motion=createMaskMotion(this.root,this.result.facialAnchors);
   this.motion.apply(performance.now()/1000);
  }
  try{
   prepareCamera?.();
   // Keep the seed's original lighting at its home view. Orbit the lights by
   // the same camera delta so their screen directions stay fixed during a drag.
   this.lightRotation.copy(this.camera.quaternion).multiply(this.homeLightInverse);
   if (this.lightPoseDirty || 1 - Math.abs(this.lightRotation.dot(this.lightMount.quaternion)) > 1e-12) {
    this.lightMount.quaternion.copy(this.lightRotation);
    this.ditherRenderer.orientLights(this.lightRotation);
    this.lightPoseDirty=false;
   }
   this.ditherRenderer.draw(this.renderer,this.scene,this.camera,this.view?.wireframe);
  }
  finally{if(moving)this.motion.restore();}
 }
 setDither(d){
  this.dither=d;
  const {yaw,pitch}=d?.active ? d.view : {yaw:0,pitch:0};
  this.homeLightInverse.setFromEuler(new THREE.Euler(
   -THREE.MathUtils.degToRad(pitch), THREE.MathUtils.degToRad(yaw), 0, 'YXZ'
  )).invert();
  this.lightPoseDirty=true;
  for(const light of this.maskLights)light.visible=!d?.active;
  this.ditherRenderer.apply(d,this.renderer);this.resize();
 }
 getAngles(){
  const direction=this.camera.position.clone().sub(this.controls.target);
  const a=new THREE.Spherical().setFromVector3(direction);
  return {yaw:Math.round(THREE.MathUtils.radToDeg(a.theta)),pitch:Math.max(-89,Math.min(89,Math.round(90-THREE.MathUtils.radToDeg(a.phi))))};
 }
 setAngles({yaw,pitch}){
  const distance=this.camera.position.distanceTo(this.controls.target);
  this.camera.position.setFromSphericalCoords(distance,THREE.MathUtils.degToRad(90-pitch),THREE.MathUtils.degToRad(yaw)).add(this.controls.target);
  this.controls.update();
 }
 setColorTransition(kind,settings){
  const shell=this.root?.getObjectByName('Head_Mask');
  if(shell)paintFrameGradient(shell.geometry,[].concat(shell.material).find(m=>m.userData.gradientTarget===kind),settings);
 }
 setViewOptions(view){this.view=view;this.starMaterial.uniforms.uEnabled.value=view.stars?1:0;this.controls.autoRotate=!this.presentation&&!!view.autoRotate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(const[id,m]of Object.entries(this.materials)){m.color.copy(view.diagnostic?m.userData.baseColor:new THREE.Color(id==='pupil'?'#28232b':id==='back'?'#62676c':id==='teeth'?'#dad7ca':id==='tongue'?'#9c9591':'#a7aaa7'));m.wireframe=!!view.wireframe;}
  const shell=this.root?.getObjectByName('Head_Mask');
  const paint=Array.isArray(shell?.material) && shell.material.find(m=>m.userData.inkGroup==='maskPaint');
  if(paint){
   const base=shell.material[0];
   paint.color.set(neighborInk('#'+base.color.getHexString()));
   paint.userData.exportColor=paint.color.getHex();
  }
  if(this.root)this.root.traverse(o=>{if(!o.isMesh)return;for(const m of(Array.isArray(o.material)?o.material:[o.material]))if(!m.isShaderMaterial&&!m.userData.shared){m.wireframe=!!view.wireframe;
   if(m.userData.gradientTarget){
    if(m.vertexColors!==!!view.diagnostic){m.vertexColors=!!view.diagnostic;m.needsUpdate=true;}
    m.color.set(view.diagnostic?0xffffff:0xa7aaa7);
    continue;
   }
   if(!m.userData.originalColor&&m.color)m.userData.originalColor=m.color.clone();if(m.color&&m.userData.originalColor){
   const orig=m.userData.originalColor;
   if(view.diagnostic)m.color.copy(orig);
   else if(m.userData.eyeDetailTone)m.color.setScalar(.2126*orig.r+.7152*orig.g+.0722*orig.b);
   else m.color.set('#a7aaa7');
  }}});
 }
 select(id){this.selected=id;}
 cameraView(which){const target=this.controls.target.clone();const direction=which==='side'?new THREE.Vector3(1,.02,.025):which==='three'?new THREE.Vector3(.55,.16,1):new THREE.Vector3(0,0,1);this.camera.position.copy(target).addScaledVector(direction.normalize(),Math.max(20,this.frustumHeight*4));this.camera.lookAt(target);this.controls.update();this.fit();}
 image(type='image/png'){this.draw();return this.renderer.domElement.toDataURL(type,.95);}
 png(){return this.image();}
 disposeGroup(group){const geometries=new Set(),materials=new Set();group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of(Array.isArray(o.material)?o.material:[o.material]))if(!m.userData.shared)materials.add(m);});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}
 dispose(){this.disposed=true;for(const model of this.recentModels?.values()??[])this.disposeGroup(model.group);this.ditherRenderer.dispose();cancelAnimationFrame(this.animation);this.resizeObserver?.disconnect();if(this.controls.domElement)this.controls.dispose();if(this.root)this.disposeGroup(this.root);for(const m of Object.values(this.materials))m.dispose();this.starMaterial.dispose();if(!this.previewSize)this.renderer.dispose();}
}
