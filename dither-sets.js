import {cleanNumber,rollRange} from './range-control.js';

export const PATTERNS=['Ordered','Halftone','Noise'];
const sizes=[0,96,128,160,240,320,480,640,800,1024,1280,1600,1920,2048];
const field=(label,min,max,unit='')=>({label,min,max,step:1,unit});
const resolution=(label,auto)=>({...field(label,0,sizes.length-1),options:sizes.map(n=>n?n+' px':auto)});
export const GRADING_FIELDS={
 gradeExposure:{...field('Exposure',-5,5,' EV'),step:0.1},
 gradeBrightness:field('Brightness',-100,100,'%'),gradeContrast:field('Contrast',-100,100,'%'),
 gradeSaturation:field('Saturation',-100,100,'%'),gradeHue:field('Hue shift',-180,180,'°')
};
export const DITHER_FIELDS={
 size:field('Cell size',1,10,' px'),levels:field('Tone levels',2,8),contrast:field('Dither contrast',35,220,'%'),
 resolution:resolution('Render resolution','Native'),patternResolution:resolution('Pattern resolution','Display'),...GRADING_FIELDS
};
const param=(min,value,max)=>({min,value,max,locked:false});
function standardSet(){
 return {name:'Classic dither',approved:true,pattern:0,allowed:[0,1,2],patternLocked:false,
  params:{size:param(1,3,4),levels:param(3,3,5),contrast:param(85,100,135),
   resolution:param(0,0,sizes.indexOf(1024)),patternResolution:param(0,0,sizes.indexOf(800)),
   ...Object.fromEntries(Object.entries(GRADING_FIELDS).map(([key,f])=>[key,param(f.min*.2,0,f.max*.2)]))}};
}
export function newDitherSets(){return {selected:0,sets:[standardSet()]};}
export function activeDitherSet(d){return d.patternLibrary.sets[d.patternLibrary.selected];}
export function renderSize(d,key){return sizes[activeDitherSet(d).params[key].value];}
export function chooseDitherSet(d,rng){
 const lib=d.patternLibrary,eligible=lib.sets.map((set,index)=>set.approved?index:-1).filter(i=>i>=0);
 if(!eligible.length)return;
 lib.selected=eligible[Math.floor(rng()*eligible.length)];
}
export function rollDitherSet(d,rng,choose=true){
 if(choose)chooseDitherSet(d,rng);
 const set=activeDitherSet(d);
 if(!set.approved)return;
 if(!set.patternLocked&&set.allowed.length)set.pattern=set.allowed[Math.floor(rng()*set.allowed.length)];
 for(const [key,f] of Object.entries(DITHER_FIELDS))rollRange(set.params[key],f,rng);
}
function normalizeSet(raw){
 const set=standardSet();
 if(typeof raw?.name==='string'&&raw.name.trim())set.name=raw.name.trim().slice(0,60);
 set.approved=raw?.approved!==false;
 if(PATTERNS[raw?.pattern]&&Number.isInteger(raw.pattern))set.pattern=raw.pattern;
 if(Array.isArray(raw?.allowed))set.allowed=PATTERNS.map((_,i)=>i).filter(i=>raw.allowed.includes(i));
 set.patternLocked=raw?.patternLocked===true;
 for(const [key,f] of Object.entries(DITHER_FIELDS)){
  const src=raw?.params?.[key],p=set.params[key];
  if(!src)continue;
  for(const k of ['min','max','value'])if(Number.isFinite(src[k]))p[k]=cleanNumber(src[k],f);
  p.max=Math.max(p.min,p.max);p.value=Math.min(p.max,Math.max(p.min,p.value));p.locked=src.locked===true;
 }
 return set;
}
export function loadDitherSets(raw,parts){
 const lib=raw.patternLibrary;
 if(Array.isArray(lib?.sets)&&lib.sets.length){
  const sets=lib.sets.map(normalizeSet);
  return {sets,selected:Number.isInteger(lib.selected)&&sets[lib.selected]?lib.selected:0};
 }
 const library=newDitherSets(),set=library.sets[0],locks=Array.isArray(raw.locks)?raw.locks:[];
 function legacyCommon(key){
  const valid=v=>key==='pattern'?(Number.isInteger(v)&&PATTERNS[v]?v:undefined):
   (Number.isFinite(v)?cleanNumber(v,DITHER_FIELDS[key]):undefined);
  const shared=valid(raw.common?.[key]);if(shared!==undefined)return shared;
  const counts=new Map();
  for(const part of parts){
   const v=valid(raw.materials?.[part]?.[key]);
   if(v!==undefined)counts.set(v,(counts.get(v)||0)+1);
  }
  return [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a))[0];
 }
 set.pattern=legacyCommon('pattern')??set.pattern;
 set.patternLocked=locks.includes('common.pattern');
 for(const [key,f] of Object.entries(DITHER_FIELDS)){
  const p=set.params[key],v=f.options?sizes.indexOf(raw.output?.[key]):legacyCommon(key);
  if(Number.isFinite(v)&&v>=0){p.value=v;p.min=Math.min(p.min,v);p.max=Math.max(p.max,v);}
  p.locked=locks.includes((f.options?'output.':'common.')+key);
 }
 return library;
}
