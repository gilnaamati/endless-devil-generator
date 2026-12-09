import {cleanNumber,rollRange} from './range-control.js';
import {ROLES,ACCENTS} from './palette.js';

const field=(label,min,max,step,unit='')=>({label,min,max,step,unit});
export const RIG_FIELDS={
 ambient:field('Ambient light',0,1,.01),master:field('Master strength',0,5,.01),
 exposure:field('Exposure',-5,5,.05,' EV'),contrast:field('Lighting contrast',.25,4,.05),
 brightness:field('Background brightness',0,100,1,'%')
};
export const SPOT_FIELDS={
 horizontal:field('Horizontal angle',-180,180,1,'°'),vertical:field('Vertical angle',-90,90,1,'°'),
 aimX:field('Aim across',-100,100,1,'%'),aimY:field('Aim height',-100,100,1,'%'),
 strength:field('Strength',0,8,.1),radius:field('Spot radius',0,100,1,'%'),feather:field('Edge feather',0,7,.1,' teeth'),
 width:field('Strip width',1,100,1,'%'),rotation:field('Strip angle',-180,180,1,'°'),
 offset:field('Strip offset',-100,100,1,'%'),softness:field('Strip softness',0,100,1,'%')
};
function fixed(value){return {min:value,value,max:value,locked:false};}
function params(values){return Object.fromEntries(Object.entries(values).map(([k,v])=>[k,fixed(v)]));}
function spot(horizontal,vertical,strength,radius,feather,extra={}){
 const {enabled=true,cutter=false,...rest}=extra;
 return {enabled,cutter,params:params({horizontal,vertical,strength,radius,feather,aimX:0,aimY:0,width:30,rotation:0,offset:0,softness:12,...rest})};
}
function ranges(params,bounds){
 for(const [key,[min,max]] of Object.entries(bounds))Object.assign(params[key],{min,max});
}
function dramaticBase(){
 return {name:'Dramatic',shadows:true,
 globals:params({ambient:.02,master:1.1,exposure:-.4,contrast:1.75,brightness:1}),
 lights:[spot(-62,40,4.8,43,1.1,{aimY:10,cutter:true,width:23,rotation:-28,offset:3}),
 spot(27,8,.2,65,4,{enabled:false}),spot(144,32,3,53,2,{aimY:4,cutter:true,width:28,rotation:-16})]};
}
export function spotlitLayer(){
 const layer={name:'Spotlit',roles:[...ACCENTS],shadows:true,
 globals:params({ambient:.06,master:1,exposure:.9,contrast:1.15}),
 lights:[spot(19,39,6.7,18,4.5,{aimY:5}),spot(-18,10,.7,52,5),spot(135,30,1,55,2,{enabled:false})]};
 ranges(layer.lights[0].params,{horizontal:[17,21],vertical:[37,41],strength:[6.6,6.8]});
 return layer;
}
function rimLayer(){
 const layer={name:'Rim Light',roles:['nearMinus'],shadows:true,
 globals:params({ambient:.01,master:1,exposure:.45,contrast:1.55}),
 lights:[spot(149,30,7.3,69,2),spot(-116,10,2.2,60,3),spot(0,0,0,50,3,{enabled:false})]};
 ranges(layer.lights[0].params,{horizontal:[141,158],vertical:[24,38],strength:[6.9,7.7]});
 return layer;
}
function rakingLayer(){
 const layer={name:'Raking Light',roles:['nearPlus','tint'],shadows:true,
 globals:params({ambient:.04,master:1,exposure:.4,contrast:1.35}),
 lights:[spot(-61,18,6,40,2,{aimY:5}),spot(28,20,.9,64,5),spot(0,0,0,50,3,{enabled:false})]};
 ranges(layer.lights[0].params,{horizontal:[-69,-53],vertical:[13,23],strength:[5.6,6.4]});
 return layer;
}
function softFillLayer(){
 const layer={name:'Soft Fill',roles:['recess'],shadows:false,
 globals:params({ambient:.08,master:1,exposure:-.15,contrast:.95}),
 lights:[spot(-43,26,1.6,72,6),spot(0,0,0,50,3,{enabled:false}),spot(0,0,0,50,3,{enabled:false})]};
 ranges(layer.globals,{ambient:[.06,.10],exposure:[-.25,-.05]});
 ranges(layer.lights[0].params,{horizontal:[-51,-35],vertical:[22,30],strength:[1.4,1.8]});
 return layer;
}
const layerFactories={'Spotlit':spotlitLayer,'Rim Light':rimLayer,'Raking Light':rakingLayer,'Soft Fill':softFillLayer};
export const LIGHTING_LAYER_NAMES=Object.keys(layerFactories);
export function createLightingLayer(name){return (Object.hasOwn(layerFactories,name)?layerFactories[name]:spotlitLayer)();}
export function dramaticSet(){
 const s=dramaticBase();
 ranges(s.globals,{ambient:[.01,.04],master:[1,1.18],exposure:[-.6,-.15],contrast:[1.55,1.85],brightness:[1,2]});
 ranges(s.lights[0].params,{horizontal:[-75,-47],vertical:[32,50],strength:[4.3,5.3],radius:[38,48],feather:[.8,1.6],
  width:[19,30],rotation:[-43,-14],offset:[-2,7],aimY:[6,14]});
 ranges(s.lights[2].params,{horizontal:[131,153],vertical:[24,41],strength:[2.5,3.4],width:[23,34],rotation:[-24,-10]});
 s.displayTitle='Dramatic + Spotlit';s.approved=true;s.layers=[spotlitLayer()];return s;
}
export function layerForRole(set,role){return set.layers.findIndex(layer=>layer.roles.includes(role))+1;}
export function assignRole(set,role,index){
 for(const layer of set.layers)layer.roles=layer.roles.filter(r=>r!==role);
 if(index>0)set.layers[index-1].roles.push(role);
}
function additionalSet(title,makeLayer){
 const set=dramaticSet(),layer=makeLayer(),roles=layer.roles.slice();
 set.displayTitle=title;set.layers.push(layer);
 for(const role of roles)assignRole(set,role,set.layers.length);
 return set;
}
function overcastDaylight(){
 const set={name:'Overcast daylight',displayTitle:'Overcast daylight',approved:true,shadows:false,layers:[],
  globals:params({ambient:.64,master:1,exposure:-.15,contrast:.55,brightness:8}),
  lights:[spot(-18,50,1.3,88,7),spot(30,8,.8,90,7),spot(155,35,.6,80,7)]};
 ranges(set.globals,{ambient:[.59,.69],contrast:[.5,.6],brightness:[5,10]});
 ranges(set.lights[0].params,{horizontal:[-30,-6],vertical:[43,57],strength:[1.1,1.5]});
 return set;
}
function windowBounce(){
 const set={name:'Window bounce',displayTitle:'Window bounce',approved:true,shadows:true,layers:[],
  globals:params({ambient:.42,master:1,exposure:-.15,contrast:.75,brightness:6}),
  lights:[spot(53,26,2.4,78,7),spot(-35,3,1.3,88,7),spot(-128,33,.6,76,6)]};
 ranges(set.globals,{ambient:[.37,.47],contrast:[.7,.8],brightness:[4,8]});
 ranges(set.lights[0].params,{horizontal:[44,62],vertical:[20,32],strength:[2.1,2.7]});
 ranges(set.lights[1].params,{strength:[1.2,1.5]});
 return set;
}
export function newLighting(){
 return {libraryVersion:3,selected:0,sets:[dramaticSet(),additionalSet('Rimmed silhouette',rimLayer),
  additionalSet('Carved relief',rakingLayer),additionalSet('Soft recesses',softFillLayer),overcastDaylight(),windowBounce()]};
}
export function activeRig(library){return library.selected===-1?library.previous:library.sets[library.selected];}
const bounded=(n,min,max)=>Math.min(max,Math.max(min,n));
function readParams(dst,src,defs){
 for(const [key,f] of Object.entries(defs)){
  const value=src?.[key],p=dst[key];
  if(!value||!p)continue;
  const read=(k,fallback)=>Number.isFinite(value[k])?cleanNumber(value[k],f):fallback;
  p.min=read('min',p.min);p.max=Math.max(p.min,read('max',p.max));
  p.value=bounded(read('value',p.value),p.min,p.max);p.locked=value.locked===true;
 }
}
function readRig(src,set){
 if(!src||typeof src!=='object')return set;
 if(typeof src.name==='string'&&src.name.trim())set.name=src.name.trim().slice(0,60);
 if(typeof src.shadows==='boolean')set.shadows=src.shadows;
 readParams(set.globals,src.globals,RIG_FIELDS);
 set.lights.forEach((s,i)=>{
  const raw=src.lights?.[i];if(!raw)return;
  if(typeof raw.enabled==='boolean')s.enabled=raw.enabled;
  if(typeof raw.cutter==='boolean')s.cutter=raw.cutter;
  readParams(s.params,raw.params,SPOT_FIELDS);
 });
 return set;
}
function readSet(src){
 const set=readRig(src,dramaticSet());
 set.approved=src?.approved!==false;
 if(Array.isArray(src?.layers)){
  const used=new Set();
  set.layers=src.layers.map(raw=>{
   const layer=readRig(raw,createLightingLayer(raw?.name));
   layer.roles=(Array.isArray(raw?.roles)?raw.roles:[]).filter(k=>{
    if(!Object.hasOwn(ROLES,k)||used.has(k))return false;
    used.add(k);return true;
   });
   return layer;
  });
 }else if(src){
  // Upgrade untouched factory bounds, retaining edited ranges, values and locks.
  if(src.name==='Dramatic'){
   const expanded=dramaticSet(),old=dramaticBase();
   const upgrade=(dst,base,next)=>{
    for(const [k,p] of Object.entries(dst)){
     if(!p.locked&&p.min===base[k].value&&p.max===base[k].value)Object.assign(p,next[k]);
    }
   };
   upgrade(set.globals,old.globals,expanded.globals);
   set.lights.forEach((l,i)=>upgrade(l.params,old.lights[i].params,expanded.lights[i].params));
  }
  const layer=spotlitLayer();layer.roles=[...new Set((Array.isArray(src.selfLit)?src.selfLit:[]).filter(k=>Object.hasOwn(ROLES,k)))];
  set.layers=layer.roles.length?[layer]:[];
 }
 set.displayTitle=(typeof src?.displayTitle==='string'&&src.displayTitle.trim())?src.displayTitle.trim().slice(0,100):[set,...set.layers].map(r=>r.name).join(' + ').slice(0,100);
 return set;
}
export function normalizeLighting(raw){
 const lib=newLighting(),saved=raw.lighting;
 if(Array.isArray(saved?.sets)&&saved.sets.length){
  // Version 1 already contains the first four looks. Keep saved indices and selections stable.
  const additions=lib.sets.slice(saved.libraryVersion>=1?4:1);lib.sets=saved.sets.map(readSet);
  if(!(saved.libraryVersion>=3)){
   for(const set of lib.sets){
    const accentLayer=set.layers.find(layer=>layer.roles.includes('accent'));
    if(accentLayer)for(const role of ['secondary','secondaryEcho']){
     if(!layerForRole(set,role))accentLayer.roles.push(role);
    }
    const p=set.globals.brightness;
    const daylight=set.name==='Overcast daylight',window=set.name==='Window bounce';
    if(!p.locked&&(daylight&&p.min===26&&p.max===32||window&&p.min===18&&p.max===23)){
     const next=daylight?overcastDaylight():windowBounce();Object.assign(p,next.globals.brightness);
    }
   }
  }
  if(saved.previous)lib.previous=readSet(saved.previous);
  if(Number.isInteger(saved.selected))lib.selected=bounded(saved.selected,lib.previous?-1:0,lib.sets.length-1);
  if(!(saved.libraryVersion>=2))lib.sets.push(...additions);
 }else if(Array.isArray(raw.lights)){
  const previous=dramaticBase();previous.name='Previous lighting';previous.displayTitle=previous.name;previous.approved=false;previous.layers=[];previous.shadows=false;
  previous.globals=params({ambient:0,master:1,exposure:0,contrast:1,brightness:10});
  const old=(p,v,f,path)=>{
   if(Number.isFinite(v))Object.assign(p,fixed(cleanNumber(v,f)));
   p.locked=Array.isArray(raw.locks)&&raw.locks.includes(path);
  };
  old(previous.globals.ambient,raw.ambient,RIG_FIELDS.ambient,'ambient');
  old(previous.globals.brightness,raw.output?.brightness,RIG_FIELDS.brightness,'output.brightness');
  previous.lights= [[-32,42,3],[125,25,2],[52,5,1]].map(([h,v,s],i)=>{
   const l=spot(h,v,s,65,3);
   for(const k of ['horizontal','vertical','strength','radius','feather'])old(l.params[k],raw.lights[i]?.[k],SPOT_FIELDS[k],'light'+i+'.'+k);
   return l;
  });
  lib.previous=previous;lib.selected=-1;
 }
 return lib;
}
export function rollLighting(lib,rng){
 const eligible=[];
 lib.sets.forEach((s,i)=>{if(s.approved!==false)eligible.push(i);});
 if(!eligible.length)return;
 lib.selected=eligible[Math.floor(rng()*eligible.length)];
 const set=activeRig(lib);
 for(const rig of [set,...set.layers]){
  for(const [key,param] of Object.entries(rig.globals))rollRange(param,RIG_FIELDS[key],rng);
  for(const light of rig.lights)for(const [key,f] of Object.entries(SPOT_FIELDS))rollRange(light.params[key],f,rng);
 }
}
