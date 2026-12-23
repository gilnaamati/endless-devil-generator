import {AdaptiveEdges} from './adaptive-edges.js';
import {activeDitherSet,GRADING_FIELDS,renderSize} from './dither-sets.js';
import {activeRig,layerForRole} from './lighting-sets.js';
import {currentSet,ACCENTS,SECONDARY_ACCENTS} from './palette.js';
import {measureThumbnail} from './dither-composition.js';
import * as THREE from './vendor/three.module.js';
import {INKS,effectiveMaterial} from './dither-settings.js';

// Osteon's screen-space thresholds. Both resolutions refer to the canvas's long edge.
const shader= `
uniform vec3 inkShadow,inkLight;
uniform vec4 inkParams;
uniform float inkRatio,inkAmbient,inkTag;
uniform vec2 inkGrade;
float bayer2(vec2 q){return 2.*mod(q.x+q.y,2.)+mod(q.y,2.);}
float labThreshold(vec2 pixel,float method){
 if(method<.5){vec2 q=mod(pixel,4.);return (4.*bayer2(mod(q,2.))+bayer2(floor(q*.5))+.5)/16.;}
 if(method<1.5)return clamp(length(mod(pixel,4.)-1.5)/2.3,0.,1.);
 return fract(sin(dot(mod(pixel,512.),vec2(12.9898,78.233)))*43758.5453);
}
vec3 ditherInk(vec3 lighting){
 float luma=dot(lighting,vec3(.2126,.7152,.0722))*inkGrade.x;
 luma=.18*pow(max(0.,luma/.18),inkGrade.y);
 float tone=clamp((sqrt(max(0.,luma))-.42)*inkParams.z+.46,0.,1.)*(inkParams.y-1.);
 vec2 cell=floor(gl_FragCoord.xy/max(1.,inkParams.x*inkRatio));
 float level=(floor(tone)+step(labThreshold(cell,inkParams.w),fract(tone)))/(inkParams.y-1.);
 return mix(inkShadow,inkLight,clamp(level,0.,1.))*mix(smoothstep(0.,.025,luma),1.,inkAmbient);
}
`;

function taggedShader(source){
 const end=source.lastIndexOf('}');
 return source.slice(0,end)+'\nif(inkTag>0.) gl_FragColor.a=inkTag;\n'+source.slice(end);
}

export class DitherRenderer{
 constructor(scene){
  this.root=null;this.pairs=[];this.variants=new Map();
  this.center=new THREE.Vector3();this.span=3;this.tooth=.1;
  this.grade={value:new THREE.Vector2(1,1)};this.ratio={value:1};this.ambient={value:0};
  this.inks=Object.fromEntries(Object.keys(INKS).map(key=>[key,{
   inkShadow:{value:new THREE.Color()},inkLight:{value:new THREE.Color()},inkParams:{value:new THREE.Vector4()},
   inkRatio:this.ratio,inkAmbient:this.ambient,inkTag:{value:0},inkGrade:this.grade
  }]));
  this.rig=new THREE.Group();
  this.rig.visible=false;scene.add(this.rig);this.banks=[];
 }
 makeBank(){
  const group=new THREE.Group(),fill=new THREE.HemisphereLight(0xfff6e0,0x7b8072,0);
  const spotMount=new THREE.Group();
  group.add(fill,spotMount);this.rig.add(group);
  const spots=Array.from({length:3},()=>{
   const light=new THREE.SpotLight(0xfff7ea);light.decay=0;
   light.shadow.mapSize.set(512,512);light.shadow.autoUpdate=false;light.shadow.bias=-.0002;
   spotMount.add(light,light.target);return light;
  });
  return {group,fill,spots,spotMount};
 }
 material(original,key){
  const litInterior=original.isShaderMaterial&&!this.legacy;
  const id=original.uuid+'/'+key+'/'+(litInterior?'lit':'original');
  if(this.variants.has(id))return this.variants.get(id);
  const m=litInterior?new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9,side:original.side}):original.clone(),uniforms=this.inks[key];
  m.toneMapped=false;m.userData.inkPart=key;
  if(m.isShaderMaterial){
   // Share the live star time, seed and visibility with the mask editor.
   Object.assign(m.uniforms,original.uniforms,uniforms);
   m.fragmentShader=shader+taggedShader(m.fragmentShader).replace('gl_FragColor=vec4(color,1.);','gl_FragColor=vec4(ditherInk(color),1.);\n#include <colorspace_fragment>\n');
  }else{
   m.onBeforeCompile=program=>{
    Object.assign(program.uniforms,uniforms);
    if(litInterior){
     // Use the existing projected stars as surface colour, lit by the rig.
     Object.assign(program.uniforms,original.uniforms);
     program.vertexShader='varying vec3 vWorld;\n'+program.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
     const source=original.fragmentShader.split('void main(){');
     const surface=source[1].split('gl_FragColor=')[0];
     program.fragmentShader=source[0]+'\n'+program.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n{'+surface+'diffuseColor.rgb=vec3(.12)+color;}');
    }
    let inkShader=shader;
    if(original.userData.gradientTarget){
     const shell=this.inks[original.userData.shellInk] ?? this.inks.head;
     program.uniforms.rootShadow=shell.inkShadow;
     program.uniforms.rootLight=shell.inkLight;
     program.vertexShader='attribute float frameBlend; varying float vFrameBlend;\n'+program.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFrameBlend=frameBlend;');
     inkShader='uniform vec3 rootShadow,rootLight; varying float vFrameBlend;\n'+shader.replace('mix(inkShadow,inkLight,','mix(mix(rootShadow,inkShadow,vFrameBlend),mix(rootLight,inkLight,vFrameBlend),');
    }
    program.fragmentShader=inkShader+taggedShader(program.fragmentShader).replace('#include <opaque_fragment>','outgoingLight=ditherInk(outgoingLight);\n#include <opaque_fragment>');
   };
   if(original.userData.gradientTarget){m.vertexColors=false;m.color.setHex(0xffffff);}
   m.customProgramCacheKey=()=>original.userData.gradientTarget?'titan-dither-frame-gradient':litInterior?'titan-dither-star-lit':'titan-dither-standard';
  }
  this.variants.set(id,m);return m;
 }
 setRoot(root){
  this.release();this.root=root;
  const box=new THREE.Box3().setFromObject(root);
  if(!box.isEmpty()){box.getCenter(this.center);const s=box.getSize(new THREE.Vector3());this.span=Math.max(.01,s.x,s.y,s.z)*2;}
  const tooth=root.children.find(m=>m.userData.teethRow);
  this.tooth=tooth?Math.max(.005,new THREE.Box3().setFromObject(tooth).getSize(new THREE.Vector3()).x):this.span*.02;
 }
 prepare(){
  if(!this.root||this.pairs.length)return;
  this.root.traverse(mesh=>{
   if(!mesh.isMesh)return;
   mesh.castShadow=true;mesh.receiveShadow=true;
   const source=mesh.material;
   const style=m=>{
    const group=m.userData.inkGroup||(mesh.userData.fused && m.userData.group || (m.userData.group==='rim'?'rim':mesh.userData.group));
    return this.material(m,Object.hasOwn(INKS,group)?group:'head');
   };
   this.pairs.push({mesh,source,ink:Array.isArray(source)?source.map(style):style(source)});
  });
 }
 setCutter(light,p,enabled){
  if(!enabled){light.map=null;return;}
  const signature=[p.width,p.offset,p.rotation,p.softness].join('/');
  if(light.userData.stripKey!==signature){
   const n=128,bytes=new Uint8Array(n*n*4),a=p.rotation*Math.PI/180;
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=2*(x+.5)/n-1,v=2*(y+.5)/n-1;
    const dist=Math.abs(u*Math.cos(a)+v*Math.sin(a)-p.offset/100);
    const edge=Math.max(.5/n,p.width*p.softness/10000);
    const k=THREE.MathUtils.clamp((p.width/100-dist)/edge,0,1);
    const i=4*(y*n+x),shade=Math.round(255*k*k*(3-2*k));
    bytes.set([shade,shade,shade,255],i);
   }
   const map=light.userData.strip??new THREE.DataTexture(bytes,n,n);
   map.image.data=bytes;map.minFilter=map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
   light.userData.strip=map;light.userData.stripKey=signature;
  }
  light.map=light.userData.strip;
 }
 apply(d,renderer){
  this.rig.visible=!!d?.active;
  if(!this.rig.visible){if(renderer.shadowMap)renderer.shadowMap.enabled=false;renderer.setClearColor(0,0);return;}
  const rig=activeRig(d.lighting),g=rig.globals,legacy=d.lighting.selected===-1&&!rig.layers.length;
  if(this.legacy!==legacy){this.pairs=[];this.legacy=legacy;}
  this.prepare();
  this.passForPart={};
  const parts=currentSet(d.palette).parts;
  for(const key of Object.keys(d.materials)){
   const p=effectiveMaterial(d,key),u=this.inks[key];
   this.passForPart[key]=layerForRole(rig,parts[key].role);
   u.inkShadow.value.set(p.dark);u.inkLight.value.set(p.light);u.inkParams.value.set(p.size,p.levels,p.contrast/100,p.pattern);
  }
  const col=new THREE.Color(d.output.background).convertLinearToSRGB(),peak=Math.max(col.r,col.g,col.b);
  if(peak)col.multiplyScalar(g.brightness.value/(100*peak));else col.setScalar(g.brightness.value/100);
  renderer.setClearColor(col.convertSRGBToLinear(),1);
  const params=activeDitherSet(d).params;
  const gradeActive=Object.keys(GRADING_FIELDS).some(key=>!!params[key]?.value);
  const edgesActive=!!d.edgeLight?.enabled&&d.edgeLight.strength>0;
  this.postActive=renderer.isWebGLRenderer&&(edgesActive||gradeActive);
  if(this.postActive){
   this.edges??=new AdaptiveEdges(Object.keys(this.inks));
   this.edges.configure(d,edgesActive,gradeActive);
  }
  this.passes=[rig,...rig.layers];
  this.banks.forEach(bank=>{bank.group.visible=false;});
  this.passes.forEach((pass,i)=>{
   const bank=this.banks[i]??(this.banks[i]=this.makeBank());
   bank.group.visible=false;this.configureBank(bank,pass);
  });
 }
 configureBank(bank,rig){
  const g=rig.globals,master=g.master.value;
  bank.spotMount.position.copy(this.center);
  bank.fill.intensity=1.65*g.ambient.value*master;
  bank.spots.forEach((l,i)=>{
   const light=rig.lights[i],p=Object.fromEntries(Object.entries(light.params).map(([k,v])=>[k,v.value]));
   const radius=THREE.MathUtils.lerp(this.tooth,this.span,p.radius/100),distance=this.span*2;
   l.visible=light.enabled&&p.strength*master>0;l.castShadow=rig.shadows;
   l.position.setFromSphericalCoords(distance,(90-p.vertical)*Math.PI/180,p.horizontal*Math.PI/180);
   l.target.position.set(this.span*p.aimX/200,this.span*p.aimY/200,0);
   l.shadow.camera.near=Math.max(.001,this.span*.02);l.shadow.camera.far=this.span*4;
   l.shadow.normalBias=this.span*.0005;
   l.angle=Math.atan2(radius,distance);l.penumbra=1-Math.atan2(Math.max(0,radius-p.feather*this.tooth),distance)/l.angle;
   l.intensity=p.strength*master;this.setCutter(l,p,light.cutter);
   // Reuse the depth map until the model, light settings, or orbit changes.
   const shadowKey=[this.root?.uuid,l.visible,rig.shadows,p.horizontal,p.vertical,p.aimX,p.aimY,p.radius].join('/');
   if(l.userData.shadowKey!==shadowKey){l.userData.shadowKey=shadowKey;l.shadow.needsUpdate=true;}
  });
 }
 orientLights(rotation) {
  for (const {fill, spots, spotMount} of this.banks) {
   spotMount.quaternion.copy(rotation);
   fill.position.set(0, 1, 0).applyQuaternion(rotation);
   for (const light of spots) {
    light.shadow.camera.up.set(0, 1, 0).applyQuaternion(rotation);
    if (light.visible && light.castShadow) light.shadow.needsUpdate = true;
   }
  }
 }
 assess(d,viewer){
  const {renderer,scene,container}=viewer,aspect=viewer.camera.aspect||viewer.aspect||1;
  const edge=Math.min(144,renderSize(d,'resolution')||144);
  const w=Math.max(1,Math.round(edge*Math.min(1,aspect))),h=Math.max(1,Math.round(edge*Math.min(1,1/aspect)));
  this.thumbnail??=new THREE.WebGLRenderTarget(w,h,{colorSpace:THREE.SRGBColorSpace});
  this.thumbnail.setSize(w,h);
  const camera=viewer.camera.clone(),distance=camera.position.distanceTo(viewer.controls.target);
  camera.position.setFromSphericalCoords(distance,(90-d.view.pitch)*Math.PI/180,d.view.yaw*Math.PI/180).add(viewer.controls.target);
  camera.lookAt(viewer.controls.target);
  const previous=renderer.getRenderTarget(),ratio=this.ratio.value;
  const keys=Object.keys(this.inks);
  const starTime=viewer.starMaterial.uniforms.uTime,previousTime=starTime.value;
  try{
   starTime.value=0;
   renderer.setRenderTarget(this.thumbnail);
   this.apply(d,renderer);
   this.ratio.value=edge/(renderSize(d,'patternResolution')||Math.max(1,container.clientWidth,container.clientHeight));
   keys.forEach((key,i)=>{this.inks[key].inkTag.value=(i+1)/255;});
   this.draw(renderer,scene,camera,viewer.view?.wireframe);
   const pixels=new Uint8Array(w*h*4);
   renderer.readRenderTargetPixels(this.thumbnail,0,0,w,h,pixels);
   // Clear with alpha one to retain the backdrop RGB on premultiplied canvases.
   for(let i=3;i<pixels.length;i+=4)if(pixels[i]===255)pixels[i]=0;
   const rows=currentSet(d.palette).parts,accentIds=keys.flatMap((k,i)=>ACCENTS.includes(rows[k].role)?[i+1]:[]);
   const secondaryIds=accentIds.filter(id=>SECONDARY_ACCENTS.includes(rows[keys[id-1]].role));
   return measureThumbnail(pixels,w,h,accentIds,secondaryIds);
  }finally{
   starTime.value=previousTime;
   for(const u of Object.values(this.inks))u.inkTag.value=0;
   renderer.setRenderTarget(previous);this.ratio.value=ratio;this.apply(viewer.dither,renderer);
  }
 }
 resize(renderer,w,h,d){
  const longEdge=Math.max(w,h);
  const ratio=d?.active&&renderSize(d,'resolution')?(renderSize(d,'resolution')+1e-6)/longEdge:Math.min(window.devicePixelRatio||1,2);
  if(renderer.getPixelRatio()!==ratio||renderer.domElement.width!==Math.floor(w*ratio)||renderer.domElement.height!==Math.floor(h*ratio))renderer.setDrawingBufferSize(w,h,ratio);
  const c=renderer.domElement;c.style.imageRendering=d?.active?'pixelated':'auto';
  this.setPatternScale(d,Math.max(c.width,c.height),ratio);
 }
 setPatternScale(d,longEdge,ratio){
  this.ratio.value=d?.active&&renderSize(d,'patternResolution')?longEdge/renderSize(d,'patternResolution'):ratio;
 }
 draw(renderer,scene,camera,wireframe){
  if(!this.rig.visible){renderer.render(scene,camera);return;}
  if(this.postActive){
   const inks=Object.values(this.inks),tagged=inks[0].inkTag.value!==0;
   try{
    inks.forEach((u,i)=>{u.inkTag.value=(i+1)/255;});
    this.edges.draw(renderer,scene,camera,()=>this.drawLights(renderer,scene,camera,wireframe),tagged);
   }finally{if(!tagged)for(const u of inks)u.inkTag.value=0;}
   return;
  }
  this.drawLights(renderer,scene,camera,wireframe);
 }
 drawLights(renderer,scene,camera,wireframe){
  for(const m of this.variants.values())m.wireframe=!!wireframe;
  for(const p of this.pairs)p.mesh.material=p.ink;
  const autoClear=renderer.autoClear;
  try{
   for(let i=0;i<this.passes.length;i++){
    const bank=this.banks[i],rig=this.passes[i],g=rig.globals;
    if(i&&!rig.roles.length)continue;
    bank.group.visible=true;
    this.ambient.value=Math.min(1,g.ambient.value*g.master.value);
    this.grade.value.set(2**g.exposure.value,g.contrast.value);
    if(renderer.shadowMap)renderer.shadowMap.enabled=rig.shadows;
    // The base pass establishes full scene depth. Subsequent passes retain it,
    // recolouring only the visible surfaces assigned to their palette roles.
    // Every mesh remains a shadow caster, including meshes from other layers.
    for(const m of this.variants.values())m.colorWrite=i===0||this.passForPart[m.userData.inkPart]===i;
    renderer.autoClear=i===0?autoClear:false;
    renderer.render(scene,camera);bank.group.visible=false;
   }
  }finally{
   renderer.autoClear=autoClear;
   for(const bank of this.banks)bank.group.visible=false;
   for(const m of this.variants.values())m.colorWrite=true;
   for(const p of this.pairs)p.mesh.material=p.source;
  }
 }
 dispose(){
  this.edges?.dispose();this.release();for(const bank of this.banks)for(const light of bank.spots){light.userData.strip?.dispose();light.shadow.dispose();}
 }
 release(){this.thumbnail?.dispose();this.thumbnail=null;for(const m of this.variants.values())m.dispose();this.variants.clear();this.pairs=[];}
}
