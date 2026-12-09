import {ink,neighborInk} from './dither-composition.js';

export const ROLES={base:'Base',nearMinus:'Neighbor −',nearPlus:'Neighbor +',recess:'Recess',accent:'Accent',echo:'Accent neighbor',tint:'Accent tint',secondary:'Second accent',secondaryEcho:'Second accent neighbor'};
export const SECONDARY_ACCENTS=['secondary','secondaryEcho'];
export const ACCENTS=['accent','echo','tint',...SECONDARY_ACCENTS];
export const MAX_CHROMA=.30;
export const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export const wrap=n=>((n%360)+360)%360;
export const signed=n=>wrap(n+180)-180;
const number=(n,f,min,max)=>Number.isFinite(n)?clamp(n,min,max):f;
const title=(s,f)=>typeof s==='string'&&s.trim()?s.trim().slice(0,60):f;
const rounded=n=>+n.toFixed(5);
const index=(n,length)=>Number.isInteger(n)&&n>=0&&n<length?n:0;
const keys=Object.keys(ROLES);
const analogous=[[0,.10,27,73],[-26,.085,23,65],[28,.085,32,78],[6,.045,12,43],[175,.17,28,79],[151,.135,20,61],[175,.045,48,93]];
const split=[[0,.11,24,76],[-16,.08,24,67],[18,.09,32,74],[0,.045,12,43],[150,.17,28,79],[-150,.14,24,69],[-150,.055,52,93]];
function recipe(name,values,second,min=.065,max=.145){
 const [angle,chroma,shadow,highlight]=second;
 values=[...values,second,[signed(angle+23),chroma*.78,shadow+5,highlight+5]];
 const base=values[0][1],roles={};
 for(const [i,key] of keys.entries()){
  const [angle,chroma,shadow,highlight,shadowHue=0,highlightHue=0]=values[i];
  roles[key]={angle,bias:0,follow:rounded(chroma/base),shadow,highlight,shadowHue,highlightHue};
 }
 return {name,approved:true,min,max,roles};
}
export const BUILTINS=[
 recipe('Analogous + contrasting accent',analogous,[-94,.18,29,69]),
 recipe('Monochrome + contrasting accent',[[0,.105,25,72],[0,.055,17,54],[0,.075,36,82],[0,.035,10,42],[180,.17,29,79],[180,.115,19,60],[180,.04,48,93]],[-92,.13,11,45]),
 recipe('Split complementary',split,[-80,.19,32,72]),
 recipe('Triadic',[[0,.13,24,76],[-15,.08,22,63],[18,.10,32,76],[0,.04,12,42],[120,.16,28,78],[-120,.15,26,74],[120,.06,47,94]],[-120,.18,12,48]),
 recipe('Weathered metal + enamel',[[0,.04,23,66],[-18,.023,28,75],[24,.035,38,84],[8,.017,13,39],[130,.17,27,74],[148,.13,25,64],[130,.055,46,91]],[-105,.16,18,55],.027,.055),
 recipe('Warm shadow / cool highlight',analogous.map(([a,c,s,h],i)=>[a,c,s,h,i<4?-28:22,i<4?18:-16]),[-92,.18,34,73]),
 recipe('Two accent families',[[0,.10,23,69],[-16,.065,24,59],[18,.08,34,72],[0,.035,12,39],[150,.18,29,76],[-150,.078,40,82],[-150,.038,55,94]],[-100,.19,18,56])
];
export const THEORIES={
 'Evenly spaced':keys.map((_,i)=>Math.round(i*360/keys.length)),
 'Complementary':[0,0,0,0,180,180,180,90,110],
 'Analogous':[0,-30,30,-15,60,-60,15,-75,-100],
 'Split complementary':[0,-15,15,0,150,-150,150,-150,-128],
 'Triadic':[0,-12,12,0,120,-120,120,-120,-98],
 'Square':[0,-8,8,90,180,-90,180,-90,-70],
 'Monochromatic':keys.map(()=>0)
};
const defaults={maskPaint:'nearMinus',gums:'echo',halo:'nearPlus',hoodDecor:'nearMinus',eye:'accent',iris:'secondary',pupil:'recess',mouth:'echo',teeth:'tint',nostrils:'recess',back:'recess',frame:'nearMinus',rim:'nearPlus',attachments:'nearMinus',surface:'nearPlus',eyeAddon:'nearMinus',eyeDetail:'nearPlus'};
function roleSet(parts,name,changes={}){
 return {name,approved:true,parts:Object.fromEntries(parts.map(k=>[k,{role:changes[k]||defaults[k]||'base',hue:0,chroma:0}]))};
}
const secondaryAssignments=[
 {tongue:'secondary',eyeAddon:'secondaryEcho'},
 {rim:'secondary',tongue:'secondaryEcho',eyeDetail:'secondary'},
 {eyeDetail:'secondary',teeth:'secondaryEcho',attachments:'secondary'},
 {nose:'secondary',tongue:'secondary',rim:'secondaryEcho'}
];
export function newPalette(parts){
 return {version:3,scheme:0,selected:0,hue:115,chroma:.10,manual:false,schemes:structuredClone(BUILTINS),saved:[],
 sets:[roleSet(parts,'Eyes, mouth & teeth',secondaryAssignments[0]),roleSet(parts,'Eyes & mouth rim',secondaryAssignments[1]),
 roleSet(parts,'Crown & frame',{eye:'nearMinus',mouth:'recess',teeth:'nearPlus',frame:'accent',attachments:'echo',eyeDetail:'echo',...secondaryAssignments[2]}),
 roleSet(parts,'Surface relief',{eye:'recess',mouth:'recess',teeth:'nearPlus',surface:'accent',nose:'echo',eyeAddon:'tint',...secondaryAssignments[3]})]};
}
export const schemeAt=p=>p.schemes[p.scheme];
export const currentSet=p=>p.sets[p.selected];
export function uniqueName(list,stem){
 const names=new Set(list.map(s=>s.name));let name=stem;
 for(let i=2;names.has(name);i++)name=stem.slice(0,54)+' '+i;
 return name;
}
export function addScheme(p,start){
 let s;
 if(Object.hasOwn(THEORIES,start)){
  s=structuredClone(BUILTINS[0]);keys.forEach((k,i)=>{s.roles[k].angle=signed(THEORIES[start][i]);});s.name=start;
 }else{s=structuredClone(p.schemes[index(start,p.schemes.length)]);s.name=s.name.slice(0,50)+' copy';}
 s.name=uniqueName(p.schemes,s.name);s.approved=false;p.scheme=p.schemes.push(s)-1;
}
export function addRoleSet(p,duplicate){
 const s=structuredClone(currentSet(p));
 if(!duplicate)for(const k of Object.keys(s.parts))s.parts[k]={role:'base',hue:0,chroma:0};
 if(!duplicate&&s.parts.maskPaint)s.parts.maskPaint.role=defaults.maskPaint;
 s.name=uniqueName(p.sets,duplicate?s.name.slice(0,50)+' copy':'New role set');s.approved=false;p.selected=p.sets.push(s)-1;
}
export function rolePoint(p,key,offset){
 const r=schemeAt(p).roles[key];
 const c=clamp(r.bias+p.chroma*r.follow,0,MAX_CHROMA);
 return {hue:wrap(p.hue+r.angle+(offset?.hue||0)),chroma:clamp(c*(1+(offset?.chroma||0)/100),0,MAX_CHROMA)};
}
export function moveRole(p,key,hue,chroma){
 const h=wrap(hue),c=rounded(clamp(chroma,0,MAX_CHROMA));
 if(key==='base'){p.hue=h;p.chroma=c;return;}
 const r=schemeAt(p).roles[key];r.angle=signed(h-p.hue);r.bias=rounded(c-p.chroma*r.follow);
}
export function roleInks(p,key,offset){
 const point=rolePoint(p,key,offset),r=schemeAt(p).roles[key];
 return [ink(r.shadow/100,point.chroma,point.hue+r.shadowHue),ink(r.highlight/100,point.chroma,point.hue+r.highlightHue)];
}
// Role assignments use the existing scheme families. Every shell role has at
// least one distinct neighbour; the base has the two wheel neighbours.
const paintNeighbors={
 base:['nearMinus','nearPlus'],nearMinus:['base','recess'],nearPlus:['base','recess'],
 recess:['nearMinus','nearPlus'],accent:['echo','tint'],echo:['accent','tint'],tint:['accent','echo'],
 secondary:['secondaryEcho'],secondaryEcho:['secondary']
};
export function paintRoleChoices(set){return paintNeighbors[set.parts.head?.role]??paintNeighbors.base;}
function alignPaintRole(set){
 const row=set.parts.maskPaint;if(!row)return;
 const allowed=paintRoleChoices(set);
 if(!allowed.includes(row.role))row.role=allowed[0];
}
export function syncPaintInks(d){
 const set=currentSet(d.palette),row=set.parts.maskPaint;
 if(!row||!d.materials.head||!d.materials.maskPaint)return;
 alignPaintRole(set);
 const [dark,light]=roleInks(d.palette,row.role,row);
 const direction=row.role===paintRoleChoices(set)[1]?1:-1;
 d.materials.maskPaint.dark=neighborInk(d.materials.head.dark,dark,direction);
 d.materials.maskPaint.light=neighborInk(d.materials.head.light,light,direction);
}
export function applyPartInks(d,key){
 if(key==='maskPaint'){syncPaintInks(d);return;}
 const row=currentSet(d.palette).parts[key];
 const [dark,light]=roleInks(d.palette,row.role,row);
 if(!d.locks.includes(key+'.dark'))d.materials[key].dark=dark;
 if(!d.locks.includes(key+'.light'))d.materials[key].light=light;
 if(key==='head')syncPaintInks(d);
}
export function applyPalette(d){
 for(const key of Object.keys(currentSet(d.palette).parts))if(key!=='maskPaint')applyPartInks(d,key);
 d.palette.manual=false;
}
export function rollPartRole(d,key,rng){
 const set=currentSet(d.palette),row=set.parts[key];
 const choices=(key==='maskPaint'?paintRoleChoices(set):keys).filter(k=>k!==row.role);
 if(choices.length)row.role=choices[Math.floor(rng()*choices.length)];
 applyPartInks(d,key);
}
export function rollAnchor(p,rng){
 const s=schemeAt(p);p.hue=Math.floor(rng()*360);p.chroma=rounded(s.min+rng()*(s.max-s.min));
}
function pickApproved(list,rng,exclude){
 const choices=list.map((s,i)=>s.approved&&i!==exclude?i:-1).filter(i=>i>=0);
 return choices.length?choices[Math.floor(rng()*choices.length)]:null;
}
export function rollPaletteComponent(d,component,rng){
 const p=d.palette,schemes=component==='scheme',list=schemes?p.schemes:p.sets;
 const field=schemes?'scheme':'selected';
 const i=pickApproved(list,rng,p[field]);
 if(i===null)return;
 p[field]=i;applyPalette(d);
}
export function rollPalette(d,rng,visible=Object.keys(d.materials)){
 const p=d.palette,scheme=pickApproved(p.schemes,rng);
 if(scheme!==null){p.scheme=scheme;rollAnchor(p,rng);}
 // Prefer approved assignments that put at least two accents on the current geometry.
 const eligible=p.sets.map(s=>({approved:s.approved&&visible.filter(k=>ACCENTS.includes(s.parts[k]?.role)).length>=2}));
 const set=pickApproved(eligible.some(s=>s.approved)?eligible:p.sets,rng);
 if(set!==null)p.selected=set;
 if(scheme!==null||set!==null)applyPalette(d);
}
function extendAccentFamily(s){
 const origin=s.roles.accent.angle;
 const distance=angle=>Math.min(...['base','echo','tint'].map(k=>Math.abs(signed(angle-s.roles[k].angle))));
 const clockwise=signed(origin+110),counter=signed(origin-110);
 s.roles.secondary.angle=distance(clockwise)>=distance(counter)?clockwise:counter;
 s.roles.secondaryEcho.angle=signed(s.roles.secondary.angle+23);
}
function readScheme(src,fallback){
 const s=structuredClone(fallback);s.name=title(src?.name,s.name);s.approved=src?.approved!==false;
 s.min=number(src?.min,s.min,0,MAX_CHROMA);s.max=number(src?.max,Math.max(s.min,s.max),s.min,MAX_CHROMA);
 for(const [k,r] of Object.entries(s.roles)){
  const v=src?.roles?.[k];if(!v)continue;
  if(k!=='base'){
   r.angle=number(v.angle,r.angle,-180,180);r.follow=number(v.follow,r.follow,0,12);r.bias=number(v.bias,r.bias,-3.6,.30);
  }
  r.shadow=number(v.shadow,r.shadow,1,79);r.highlight=number(v.highlight,Math.max(r.highlight,r.shadow+20),r.shadow+20,99);
  r.shadowHue=number(v.shadowHue,r.shadowHue,-180,180);r.highlightHue=number(v.highlightHue,r.highlightHue,-180,180);
 }
 return s;
}
export function normalizePalette(raw,parts){
 const p=newPalette(parts);if(!raw||typeof raw!=='object'){p.manual=true;return p;}
 const modern=raw.version>=2;
 const factory=p.sets;
 const legacyRoles=[{}, {rim:'echo'}, {eyeDetail:'echo',attachments:'echo',teeth:'nearPlus'}, {nose:'echo'}];
 p.hue=number(raw.hue,p.hue,0,360)%360;p.manual=raw.manual===true;
 if(Array.isArray(raw.sets)&&raw.sets.length){
  p.sets=raw.sets.map((v,i)=>{
   const s=roleSet(parts,title(v?.name,'Role set '+(i+1)));s.approved=v?.approved!==false;
   for(const [k,row] of Object.entries(s.parts)){
    const old=v?.parts?.[k];if(!old)continue;
    if(Object.hasOwn(ROLES,old.role))row.role=old.role;
    row.hue=number(old.hue,0,-180,180);row.chroma=number(old.chroma,0,-100,100);
    // Upgrade only unedited factory rows. Custom role sets remain user-authored.
    if(raw.version===2&&s.name===factory[i]?.name&&secondaryAssignments[i]?.[k]&&
     row.role===(legacyRoles[i][k]||defaults[k]||'base')&&!row.hue&&!row.chroma)row.role=factory[i].parts[k].role;
   }
   alignPaintRole(s);
   if(s.parts.iris&&!v?.parts?.iris&&s.parts.iris.role===s.parts.eye?.role)s.parts.iris.role='accent';
   return s;
  });p.selected=index(raw.selected,p.sets.length);
 }
 if(modern){
  if(Array.isArray(raw.schemes)&&raw.schemes.length)p.schemes=raw.schemes.map((v,i)=>{
   const factory=BUILTINS.find(s=>s.name===v?.name),s=readScheme(v,factory||BUILTINS[i]||BUILTINS[0]);
   if(!factory&&!v?.roles?.secondary)extendAccentFamily(s);
   return s;
  });
  p.scheme=index(raw.scheme,p.schemes.length);p.chroma=number(raw.chroma,.10,0,MAX_CHROMA);
  if(Array.isArray(raw.saved))p.saved=raw.saved.map(v=>({name:title(v?.name,'Mask palette'),scheme:index(v?.scheme,p.schemes.length),set:index(v?.set,p.sets.length),hue:number(v?.hue,0,0,359.99999),chroma:number(v?.chroma,.1,0,MAX_CHROMA)}));
 }else{
  // Old presets coupled a scheme, per-part mapping and hue. Keep each combination recallable.
  const legacy=new Map([[0,[0,.10,0]],[1,[1,.105,0]],[7,[2,.11,0]],[8,[3,.13,0]]]);
  for(const [i,v] of (Array.isArray(raw.custom)?raw.custom:[]).entries()){
   if(!v?.roles)continue;
   const sourceAngle=number(v.roles.base?.angle,0,-180,180),c=number(v.roles.base?.chroma,.1,0,MAX_CHROMA);
   const s=readScheme(v,BUILTINS[0]);s.approved=false;
   for(const [k,r] of Object.entries(s.roles)){
    if(k==='base')continue;
    r.angle=signed(number(v.roles[k]?.angle,r.angle,-180,180)-sourceAngle);
    r.bias=rounded(number(v.roles[k]?.chroma,.1,0,MAX_CHROMA)-c*r.follow);
   }
   if(!v.roles.secondary)extendAccentFamily(s);
   legacy.set(i+2,[p.schemes.push(s)-1,c,sourceAngle]);
  }
  for(const [i,set] of (Array.isArray(raw.sets)?raw.sets:[]).entries()){
   const [scheme,chroma,angle]=legacy.get(set?.scheme)||legacy.get(0);
   const hue=wrap(number(i===p.selected?raw.hue:set?.hue,p.hue,0,359)+angle);
   p.saved.push({name:p.sets[i].name,scheme,set:i,hue,chroma});
   if(i===p.selected)Object.assign(p,{scheme,chroma,hue});
  }
 }
 return p;
}
