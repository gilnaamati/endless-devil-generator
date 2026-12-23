import {activeDitherSet} from './dither-sets.js';
import * as THREE from './vendor/three.module.js';

// Work in screen space, after all role-specific light passes have finished.
export class AdaptiveEdges{
 constructor(keys){
  const target=space=>new THREE.WebGLRenderTarget(1,1,{colorSpace:space,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  this.colour=target(THREE.SRGBColorSpace);this.normals=target(THREE.NoColorSpace);
  this.normalMaterial=new THREE.MeshNormalMaterial({side:THREE.DoubleSide});
  const inks=()=>Array.from({length:keys.length},()=>new THREE.Color());
  const uniforms={colour:{value:this.colour.texture},normals:{value:this.normals.texture},pixel:{value:new THREE.Vector2()},
   width:{value:1},strength:{value:.65},threshold:{value:.18},folds:{value:false},foldCos:{value:.7},tagged:{value:false},
   grade:{value:new THREE.Vector4()},exposureGain:{value:1},gradeActive:{value:false},dark:{value:inks()},light:{value:inks()}};
  this.keys=keys;this.uniforms=uniforms;this.scene=new THREE.Scene();this.camera=new THREE.Camera();
  this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,toneMapped:false,
   vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:`
    varying vec2 st;uniform sampler2D colour,normals;uniform vec2 pixel;
    uniform float width,strength,threshold,foldCos;uniform bool folds,tagged;
    uniform vec3 dark[${keys.length}],light[${keys.length}];
    vec3 perceptual(vec3 c){return sqrt(max(c,vec3(0.)));}
    float gap(vec3 a,vec3 b){vec3 d=perceptual(a)-perceptual(b);return sqrt(dot(d*d,vec3(.2126,.7152,.0722)));}
    vec3 normalAt(vec2 uv){return normalize(texture2D(normals,uv).rgb*2.-1.);}
    uniform vec4 grade;uniform float exposureGain;uniform bool gradeActive;
    vec3 gradeColor(vec3 linearRGB){
     vec3 rgb=sRGBTransferOETF(vec4(max(linearRGB,vec3(0.))*exposureGain,1.)).rgb;
     float hi=max(max(rgb.r,rgb.g),rgb.b),lo=min(min(rgb.r,rgb.g),rgb.b),chroma=hi-lo;
     if(grade.w!=0.&&chroma>0.00001){
      float h=hi==rgb.r?(rgb.g-rgb.b)/chroma:hi==rgb.g?2.+(rgb.b-rgb.r)/chroma:4.+(rgb.r-rgb.g)/chroma;
      vec3 wheel=abs(mod(h+grade.w/60.+vec3(0.,4.,2.),6.)-3.)-1.;
      rgb=vec3(lo)+chroma*clamp(wheel,0.,1.);
     }
     rgb=mix(vec3(dot(rgb,vec3(.2126,.7152,.0722))),rgb,1.+grade.z);
     rgb=(rgb-.5)*(1.+grade.y)+.5;
     rgb=mix(rgb,vec3(step(0.,grade.x)),abs(grade.x));
     return sRGBTransferEOTF(vec4(clamp(rgb,0.,1.),1.)).rgb;
    }
    void main(){
     vec4 here=texture2D(colour,st);
     if(here.a==0.){gl_FragColor=vec4(0.);return;}
     int id=int(floor(here.a*255.+.5))-1;vec3 result=here.rgb;
     if(strength>0.&&id>=0&&id<${keys.length}){
      float best=0.;vec3 ink=here.rgb;vec3 normal=folds?normalAt(st):vec3(0.);
      for(int i=0;i<8;i++){
       float angle=float(i)*.78539816;vec2 offset=vec2(cos(angle),sin(angle))*pixel*width;
       vec2 there=st+offset;vec4 other=texture2D(colour,there);
       bool boundary=abs(other.a-here.a)>.002;
       if(!boundary&&(!folds||dot(normal,normalAt(there))>=foldCos))continue;
       float fade=1.-smoothstep(.15*threshold,threshold,gap(here.rgb,other.rgb));
       float dg=gap(dark[id],other.rgb),lg=gap(light[id],other.rgb);
       float weight=fade*smoothstep(.01,.13,max(dg,lg)-gap(here.rgb,other.rgb));
       if(weight>best){best=weight;ink=lg>dg?light[id]:dark[id];}
      }
      result=mix(result,ink,best*strength);
     }
     gl_FragColor=vec4(gradeActive?gradeColor(result):result,tagged?here.a:1.);
     #include <colorspace_fragment>
    }`}));
  this.quad.frustumCulled=false;this.scene.add(this.quad);
 }
 configure(d,edgesActive,gradeActive){
  const u=this.uniforms,e=d.edgeLight;
  const p=activeDitherSet(d).params;
  u.gradeActive.value=gradeActive;
  u.exposureGain.value=2**(p.gradeExposure?.value??0);
  u.grade.value.set((p.gradeBrightness?.value??0)/100,(p.gradeContrast?.value??0)/100,(p.gradeSaturation?.value??0)/100,p.gradeHue?.value??0);
  u.strength.value=0;u.folds.value=false;
  if(!edgesActive)return;
  u.width.value=e.width;u.strength.value=e.strength/100;u.threshold.value=e.threshold/100;
  u.folds.value=e.folds;u.foldCos.value=Math.cos(e.foldAngle*Math.PI/180);
  this.keys.forEach((k,i)=>{u.dark.value[i].set(d.materials[k].dark);u.light.value[i].set(d.materials[k].light);});
 }
 draw(renderer,scene,camera,paint,tagged){
  const target=renderer.getRenderTarget(),size=renderer.getDrawingBufferSize(new THREE.Vector2());
  const w=target?.width||size.x,h=target?.height||size.y;
  this.colour.setSize(w,h);this.uniforms.pixel.value.set(1/w,1/h);this.uniforms.tagged.value=tagged;
  const previous=scene.overrideMaterial,background=scene.background,auto=renderer.autoClear;
  try{
   renderer.setRenderTarget(this.colour);paint();
   if(this.uniforms.folds.value){
    this.normals.setSize(w,h);renderer.setRenderTarget(this.normals);scene.overrideMaterial=this.normalMaterial;
    renderer.autoClear=true;renderer.render(scene,camera);scene.overrideMaterial=previous;
   }
   renderer.setRenderTarget(target);renderer.autoClear=false;renderer.render(this.scene,this.camera);
  }finally{renderer.autoClear=auto;scene.overrideMaterial=previous;scene.background=background;renderer.setRenderTarget(target);}
 }
 dispose(){
  this.colour.dispose();this.normals.dispose();this.normalMaterial.dispose();this.quad.geometry.dispose();this.quad.material.dispose();
 }
}
