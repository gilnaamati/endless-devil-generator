import {newDitherSets,activeDitherSet,loadDitherSets,rollDitherSet} from './dither-sets.js';
import {newLighting,normalizeLighting,rollLighting} from './lighting-sets.js';
import {newPalette,normalizePalette,applyPartInks,syncPaintInks,applyPalette,rollPalette,currentSet,ACCENTS} from './palette.js';
import {composeBackground,composeView} from './dither-composition.js';
// The ranges, patterns and initial lighting follow Osteon's Dither Lab.
export const INKS={
 head:['Mask shell','#4b4457','#e8d9b3'],maskPaint:['Mask paint','#413c4e','#d4c6a1'],eye:['Eyes','#151829','#cee8bf'],
 iris:['Iris','#19403f','#72dfc1'],pupil:['Pupil','#130f1d','#504457'],
 eyeAddon:['Eye surrounds','#31394a','#c2d4da'],eyeDetail:['Eye ornaments','#133c3a','#9ed99a'],
 nose:['Nose','#553443','#e8aa89'],nostrils:['Nostrils','#090710','#77647c'],
 mouth:['Mouth','#32192d','#ee6b63'],rim:['Mouth rim','#645858','#fff0c6'],
 teeth:['Teeth','#5a5365','#fff5d0'],tongue:['Tongue','#562741','#f49aac'],
 frame:['Frame','#6b542d','#ffe577'],back:['Back / hood','#171922','#977659'],
 gums:['Gums','#472536','#b87879'],hoodDecor:['Hood decorations','#393445','#c6ab94'],halo:['Halo','#67542b','#edce82'],
 surface:['Surface relief','#414553','#c6bdab'],attachments:['Attachments','#31394a','#c2d4da']
};
const range=(label,min,max,step=1,unit='')=>({label,min,max,step,unit});
const ink=label=>({label,color:true});
export const MATERIAL_FIELDS={dark:ink('Shadow ink'),light:ink('Highlight ink')};
export function effectiveMaterial(d,key){
 const set=activeDitherSet(d),{size,levels,contrast}=set.params;
 return {...d.materials[key],pattern:set.pattern,size:size.value,levels:levels.value,contrast:contrast.value};
}
export const OUTPUT_FIELDS={
 background:ink('Background colour')
};
export const EDGE_FIELDS={width:range('Stroke width',1,8,1,' px'),strength:range('Stroke strength',0,100,1,'%'),
 threshold:range('Contrast threshold',1,60,1,'%'),foldAngle:range('Minimum fold angle',10,85,1,'°')};
export const VIEW_FIELDS={yaw:range('Horizontal view',-180,180,1,'°'),pitch:range('Vertical view',-89,89,1,'°')};
export function defaultDither(){
 const d={palette:newPalette(Object.keys(INKS)),edgeLight:{enabled:true,width:1,strength:65,threshold:18,folds:false,foldAngle:47},active:false,selected:'head',rollMode:'composed',lighting:newLighting(),accent:null,patternLibrary:newDitherSets(),output:{background:'#181b19'},
  materials:Object.fromEntries(Object.entries(INKS).map(([k,[,dark,light]])=>[k,{dark,light}])),
  view:{yaw:0,pitch:0},locks:[]};
 applyPalette(d);return d;
}
function readFields(target,raw,fields){
 for(const [key,f] of Object.entries(fields)){
  const v=raw?.[key];
  if(f.color){if(/^#[a-fA-F0-9]{6}$/.test(typeof v==='string'?v:''))target[key]=v;}
  else if(f.items){if(f.items.some(([n])=>n===v))target[key]=v;}
  else if(Number.isFinite(v))target[key]=+Math.max(f.min,Math.min(f.max,Math.round(v/f.step)*f.step)).toFixed(2);
 }
}
export function normalizeDither(raw){
 const d=defaultDither();if(!raw||typeof raw!=='object')return d;
 d.palette=normalizePalette(raw.palette,Object.keys(INKS));
 if(!raw.palette){for(const [k,[,dark,light]] of Object.entries(INKS))Object.assign(d.materials[k],{dark,light});}
 readFields(d.edgeLight,raw.edgeLight,EDGE_FIELDS);
 for(const k of ['enabled','folds'])if(typeof raw.edgeLight?.[k]==='boolean')d.edgeLight[k]=raw.edgeLight[k];
 d.active=raw.active===true;
 d.rollMode=raw.rollMode==='unrestricted'?'unrestricted':'composed';
 d.lighting=normalizeLighting(raw);
 if(Object.hasOwn(INKS,raw.accent))d.accent=raw.accent;
 if(Object.hasOwn(INKS,raw.selected))d.selected=raw.selected;
 const paths=[];
 function read(target,source,defs,prefix){readFields(target,source,defs);paths.push(...Object.keys(defs).map(k=>prefix+'.'+k));}
 d.patternLibrary=loadDitherSets(raw,Object.keys(INKS));
 read(d.output,raw.output,OUTPUT_FIELDS,'output');
 read(d.view,raw.view,VIEW_FIELDS,'view');
 for(const k of Object.keys(INKS))read(d.materials[k],raw.materials?.[k],MATERIAL_FIELDS,k);
 if(Array.isArray(raw.locks))d.locks=[...new Set(raw.locks.filter(k=>paths.includes(k)&&!k.startsWith('maskPaint.')))];
 if(raw.palette&&!d.palette.manual){
  for(const key of Object.keys(INKS))if(!raw.materials?.[key])applyPartInks(d,key);
 }
 if(raw.palette?.version===2&&!d.palette.manual){
  const before=raw.palette.sets?.[d.palette.selected]?.parts;
  for(const [k,row] of Object.entries(currentSet(d.palette).parts)){
   if(before?.[k]&&before[k].role!==row.role)applyPartInks(d,k);
  }
 }
 syncPaintInks(d);
 return d;
}
export function randomizeDither(d,groups,rng,visible=Object.keys(INKS),paletteChosen=false,ditherSetChosen=false){
 const composed=d.rollMode==='composed';
 const roll=(obj,defs,prefix)=>{
  for(const [k,f] of Object.entries(defs)){
   if(d.locks.includes(prefix?prefix+'.'+k:k))continue;
   if(f.color&&composed)continue;
   if(k==='background')obj[k]='#'+Math.floor(rng()*0x1000000).toString(16).padStart(6,'0');
   else if(f.items){const list=k==='pattern'?f.items:f.items.slice(1);obj[k]=list[Math.floor(rng()*list.length)][0];}
   else obj[k]=+(f.min+f.step*Math.round(rng()*(f.max-f.min)/f.step)).toFixed(2);
  }
 };
 if(groups.includes('view')){
  if(composed)composeView(d,rng);else roll(d.view,VIEW_FIELDS,'view');
 }
 if(groups.includes('lab')){
  roll(d.output,OUTPUT_FIELDS,'output');rollDitherSet(d,rng,!ditherSetChosen);
  if(!paletteChosen)rollPalette(d,rng,visible);
  if(composed){
   composeBackground(d,rng);
   d.accent=ACCENTS.flatMap(role=>visible.filter(k=>currentSet(d.palette).parts[k]?.role===role))[0]||null;
  }else d.accent=null;
 }
 if(groups.includes('lights'))rollLighting(d.lighting,rng);
}
