import {frameTransitionSettings} from './frame-transition.js';
import {defaultDither,normalizeDither} from './dither-settings.js';
import { MOON_ORACLE } from './moon-oracle-preset.js';
import { GRINNING_SUN } from './grinning-sun-preset.js';

export const VERSION = 16;
export const NOSTRIL_PLACEMENTS = Object.freeze({
  base: 'Nose base',
  front: 'Front of nose',
  sides: 'Outward sides',
  face: 'Face below nose',
});
export const RANDOM_MODES = Object.freeze({
  all: 'Type + values',
  parameters: 'Values only',
  skip: 'Skip',
});
const p = (label, value, min, max, step = .01, unit = '') => ({label,value,min,max,step,unit});
export const THUMBNAIL_FIELDS={
 yaw:p('Horizontal angle',25.5,-180,180,.5,'°'),
 pitch:p('Vertical angle',-12,-89,89,.5,'°'),
 marginTop:p('Top margin',4,0,45,.5,'%'),
 marginBottom:p('Bottom margin',4,0,45,.5,'%'),
 marginSides:p('Side margins',4,0,45,.5,'%'),
};
export function thumbnailView(framing){
 return Object.fromEntries(Object.entries(THUMBNAIL_FIELDS).map(([key,def])=>{
  const n=framing?.[key];
  return [key,Number.isFinite(n)?Math.max(def.min,Math.min(def.max,n)):def.value];
 }));
}
const commonPose = (y=0) => ({x:p('Horizontal offset',0,-.35,.35),y:p('Vertical offset',y,y-.3,y+.3),rotation:p('Rotation',0,-12,12,1,'°')});
const eyeParams={size:p('Size',.49,.25,.68),...commonPose(.48)};
const eyeWide={aspect:p('Width / height',1.45,.8,2.4)};
const crescent={topCurve:p('Upper edge bend',.55,.45,1.1),bottomCurve:p('Lower edge bend',.15,-.7,.25),topFullness:p('Upper edge fullness',.55,.2,.65),bottomFullness:p('Lower edge fullness',.55,.5,.9),endRoundness:p('End rounding',.15,0,1),notch:p('Lower central notch',0,-.2,.15),notchWidth:p('Notch width',.32,.1,.7)};
const shapedOpening=(roundness=1,jawDrop=0,taper=0)=>({
 aspect:p('Width multiplier',1,.6,1.4,.01,'×'),
 roundness:p('Boxy to oval',roundness,.3,1),
 jawDrop:p('Jaw drop',jawDrop,0,.4),
 taper:p('Lower edge taper',taper,-.35,.5),
});
export const MOUTH_PROFILES={
 round:{label:'Shaped opening',types:['round','gape','fanged']},
 crescent:{label:'Crescent opening',types:['crescent','grin']},
};
export const mouthFamily=type=>Object.keys(MOUTH_PROFILES).find(family=>MOUTH_PROFILES[family].types.includes(type))??type;

const LEGACY_RIM_PARAMS={
 thickness:'rimThickness',projection:'rimProjection',taper:'rimTaper',roundness:'rimRoundness',
 distortionStrength:'rimDistortionStrength',distortionFrequency:'rimDistortionFrequency',
};
export const RIM_PARAMETERS={
 rimThickness:p('Rim thickness',.108,.035,.19),
 rimProjection:p('Rim extension',.16,.045,.36),
 rimTaper:p('Rim forward taper',.25,-.2,.8),
 rimRoundness:p('Rim boxy to round',.65,0,1),
 rimDistortionStrength:p('Rim distortion strength',.016,.005,.045,.001),
 rimDistortionFrequency:p('Rim distortion frequency',2.2,.9,4.2,.1),
};
export const RIM_COLOR='#b47e62';
const eyeSurroundParams={scale:p('Outer opening scale',1.08,.95,1.4),projection:p('Eye extension',.24,.08,.52),thickness:p('Thickness',.065,.025,.13),tiltUp:p('Extrusion tilt up',8,-30,35,1,'°'),tiltSide:p('Extrusion tilt sideways',0,-32,32,1,'°')};
const eyeOrnamentParams={
 scale:{...eyeSurroundParams.scale,label:'Ornament scale'},
 projection:{...eyeSurroundParams.projection,label:'Forward lift'},
 thickness:{...eyeSurroundParams.thickness,label:'Ornament thickness'},
 tiltUp:{...eyeSurroundParams.tiltUp,label:'Tip tilt up'},
 tiltSide:{...eyeSurroundParams.tiltSide,label:'Tip tilt sideways'},
};
const choices=(entries)=>Object.fromEntries(entries.map(([id,label,params={}])=>[id,{label,params}]));
export const GUM_PARAMETERS={
 gumThickness:p('Gum thickness',.085,.045,.15),gumEmbed:p('Tooth embedded',35,10,60,1,'%'),gumBloat:p('Gum swelling',.38,0,1)
};
const paintRotation=p('Pattern rotation',0,-90,90,1,'°');
const radialPaint={
 centerX:p('Start point · horizontal',0,-65,65,1,'%'),
 centerY:p('Start point · vertical',0,-65,65,1,'%'),
 bandWidth:p('Band width',13,6,24,1,'%')
};
export const CHEEK_PARAMETERS={
 cheekEyeOffset:p('Start from eye centre',-.28,-.48,.08),cheekMouthOffset:p('End from mouth centre',.19,-.12,.35),
 cheekLift:p('Vertical offset of bulge',0,-.25,.25),
 cheekExtension:p('Cheek sideways extension',0,0,32,1,'%'),cheekSharpness:p('Cheek sharpness',50,0,100,1,'%'),
};
const DEFAULT_SNOUT_CHANCES={short:20,long:10};
function readSnoutChances(saved){
 const percent=(v,fallback)=>Number.isFinite(v)?Math.max(0,Math.min(100,Math.round(v))):fallback;
 const short=percent(saved?.short,DEFAULT_SNOUT_CHANCES.short);
 return {short,long:Math.min(100-short,percent(saved?.long,DEFAULT_SNOUT_CHANCES.long))};
}
export const JAW_PARAMETERS={
 jawExtension:p('Jaw sideways extension',0,0,26,1,'%'),jawSharpness:p('Jaw sharpness',50,0,100,1,'%'),
 snoutProjection:p('Snout forward reach',0,0,2.4),snoutWidth:p('Snout width · % of mask',70,50,90,1,'%'),
 snoutStart:p('Start above / below nose',0,-.18,.18),snoutTaper:p('Snout taper',40,15,68,1,'%'),
 snoutTaperStart:p('Taper starts at % of reach',38,18,65,1,'%'),snoutHook:p('Tip hook · down / up',0,-14,14,1,'°')
};
const haloPosition = {
 angelDistance:p('Distance from head',.32,-.45,.72,.01,'× ½ head height'),
 angelOffset:p('Rearward offset',.6,.3,1.1),
 saintDistance:p('Distance from head',.6,.3,1.1),
 saintOffset:p('Vertical offset',.32,-.45,.72,.01,'× ½ head height'),
};
export function haloPositionKey(group,key){return group==='halo'&&Object.hasOwn(haloPosition,key);}
export function activePositionKey(part,key){
 return !haloPositionKey(part.group,key)||key.startsWith(part.haloPlacement==='above'?'angel':'saint');
}
function shapeVariations(group,variations){
 if(group!=='halo')return variations;
 return Object.fromEntries(Object.entries(variations).filter(([key])=>!haloPositionKey(group,key)));
}

export const GROUPS={
 head:{label:'Mask shell',section:'Mask & surrounds',hint:'The mask has a curved front and back with its own rim thickness. The jaw spans the lower lip to the chin. Sideways extension is a percentage of half the shell width. Sharpness runs from rounded to pointed.',color:'#a9a79c',base:{width:p('Width',2.55,2.0,3.15),height:p('Height',3.3,2.7,4.0),thickness:p('Shell thickness',.18,.08,.28),frontCurve:p('Front curvature',1.02,.76,1.42),backCurve:p('Back curvature',.78,.44,.98),asymmetry:p('Asymmetry',0,-.1,.1),...commonPose(),...CHEEK_PARAMETERS,...JAW_PARAMETERS},choices:choices([
  ['oval','Round / oval',{forehead:p('Forehead bulge',.1,0,.3)}],['cloth','Cloth hood face',{cheek:p('Cheek fullness',.15,0,.4)}],['face','Face',{jaw:p('Jaw width',.65,.45,.95),cheek:p('Cheek projection',.15,0,.35),chin:p('Chin length',.2,.05,.35)}],['almond','Almond / leaf',{sharpness:p('Tip sharpness',.8,.3,1),widestPoint:p('Widest-point height',.15,-.3,.4)}],['rectangle','Square / rectangle',{roundness:p('Corner rounding',.18,0,.8)}],['triangle','Triangle',{roundness:p('Corner rounding',.08,0,.35),direction:p('Point direction',0,0,1,1)}],['diamond','Diamond',{widestPoint:p('Widest-point height',.2,-.25,.4),roundness:p('Corner rounding',.08,0,.3)}],['pear','Pear',{balance:p('Upper / lower fullness',.65,.3,.85)}],['shield','Shield',{shoulder:p('Shoulder width',.85,.65,1.1),taper:p('Chin taper',.65,.3,.95)}],['skull','Skull',{temple:p('Temple pinch',.2,0,.4),cheek:p('Cheek flare',.22,.05,.4),jaw:p('Jaw length',.35,.15,.5)}],['scalloped','Lobed / scalloped',{count:p('Lobes',6,4,10,1),amplitude:p('Lobe depth',.12,.03,.3),roundness:p('Lobe rounding',.7,.2,1)}]
 ])},
 maskPaint:{label:'Mask paint',section:'Mask & surrounds',color:'#959388',
  hint:'Paint follows the front of the shell. Grid and radial widths are percentages of its shorter dimension. Radial centres use ±100% at the edges. Stripe width uses the span across the stripes: 50% or more splits the face in two.',
  base:{},choices:choices([['none','None'],
   ['grid','Checker grid',{blockWidth:p('Block width',25,10,48,1,'%'),blockHeight:p('Block height',25,10,48,1,'%'),rotation:paintRotation}],
   ['stripes','Stripes',{bandWidth:p('Stripe width',22,9,65,1,'%'),rotation:paintRotation}],
   ['spiral','Spiral',radialPaint],['concentric','Concentric circles',radialPaint]])},
 eye:{label:'Eye shape',section:'Eyes',hint:'One eye template. Layout makes a mirrored pair, one eye, or a packed field.',color:'#8caea6',base:eyeParams,choices:choices([
  ['circle','Circular'],['almond','Almond',{...eyeWide,sharpness:p('Tip sharpness',.7,.2,1)}],['diamond','Diamond',{...eyeWide,roundness:p('Corner rounding',.05,0,.5)}],['square','Square',{...eyeWide,roundness:p('Corner rounding',.1,0,.8)}],['slit','Horizontal slit',{aspect:p('Width / height',3.5,2,6),taper:p('End taper',.2,0,.8)}],['verticalSlit','Vertical slit',{aspect:p('Width / height',.2,.1,.45),taper:p('End taper',.2,0,.8)}],['crescent','Crescent · two edges',{...eyeWide,...crescent}],['band','Crescent · thick line',{...eyeWide,curve:p('Bend',.6,-1.2,1.2),thickness:p('Line thickness',.23,.1,.5),endRoundness:p('End rounding',1,0,1)}],['triangle','Triangle',{...eyeWide,roundness:p('Corner rounding',.05,0,.4)}],['teardrop','Teardrop',{aspect:p('Width / height',.7,.4,1.3),sharpness:p('Point sharpness',.8,.2,1)}],['flower','Lobed / flower',{lobes:p('Lobes',5,3,9,1),amplitude:p('Lobe depth',.2,.08,.4)}]
 ])},
 layout:{label:'Eye layout',section:'Eyes',hint:'Total size scales each eye and its surrounds. Many eyes fits whole openings in the area at the chosen size and margin.',color:'#8caea6',base:{totalSize:p('Total size',1,.5,1.8,.01,'×'),rotation:p('Field rotation',0,-12,12,1,'°')},choices:choices([
  ['pair','Mirrored pair',{spacing:p('Pair spacing',1.05,.65,1.5)}],['single','Single eye'],['many','Many eyes',{width:p('Area width',1.85,1.1,2.4),height:p('Area height',1.1,.65,1.65),cornerRadius:p('Area corner rounding',.18,0,.45),margin:p('Eye-to-eye margin',.09,.03,.18),stagger:p('Staggered rows',1,0,1,1),scatter:p('Position scatter',.045,0,.14)}]
 ])},
 iris:{label:'Iris',section:'Eyes',color:'#46a59c',
  hint:'Minimum eye area uses the filled opening in squared mask units. Iris area is measured before clipping. At ±100% offset the centre reaches an edge. Width and height weights stretch the ellipse, cat’s eye and diamond. A circle stays round.',
  base:{areaThreshold:p('Minimum eye area',.051,.046,.056,.001,' units²'),areaPercent:p('Iris area / eye area',52,24,80,1,'%'),
    widthWeight:p('Width weight',1,.35,2.4,.01,'×'),heightWeight:p('Height weight',1,.35,2.4,.01,'×'),
    offsetX:p('Horizontal centre offset',0,-120,120,1,'%'),offsetY:p('Vertical centre offset',0,-120,120,1,'%'),
    pupilWidth:p('Pupil width / iris width',50,20,80,1,'%'),pupilHeight:p('Pupil height / iris height',50,20,80,1,'%')},
  choices:choices([['circle','Circle'],['ellipse','Ellipse'],['cat','Cat’s eye'],['diamond','Diamond']])},
 eyeAddon:{label:'Eye surrounds',section:'Eyes',repeatable:true,hint:'Surrounds are fixed to the eye. Tilt the extrusion up or sideways while the base stays attached.',color:'#667d9a',base:{...eyeSurroundParams},choices:choices([
  ['rim','Raised rim',{bevel:p('Bevel',.5,0,1)}],['tube','Projecting tubes',{flare:p('Flare',.15,-.1,.5),wall:p('Wall thickness',.08,.03,.15)}],['socket','Enclosing sockets',{width:p('Socket width',1.1,.9,1.4),height:p('Socket height',1.1,.9,1.5)}],['browHood','Overhanging brow hood',{arch:p('Arch',.3,-.25,.7),overhang:p('Overhang',.15,.05,.3)} ]
 ])},
 eyeDetail:{label:'Eye ornaments',section:'Eyes',repeatable:true,hint:'Ornaments mount on the foremost full rim or brow hood. Without a surround, they follow the bare opening. Lift and tilt move the ornament between or beyond its mounts.',color:'#8295af',base:{...eyeOrnamentParams},choices:choices([
  ['eyebrow','Sculpted eyebrow',{arch:p('Arch',.35,-.4,.8),curl:p('Outer curl',.15,0,.55),taper:p('Taper',.6,.2,1)}],['cage','Eye cage / grille',{count:p('Bars',4,2,7,1),curve:p('Bar curvature',.2,0,.5)}],['petals','Petal surround',{count:p('Petals',7,4,12,1),length:p('Petal length',.18,.08,.4),width:p('Petal width',.08,.04,.2)}],['spikes','Radial spikes',{count:p('Spikes',9,5,16,1),length:p('Spike length',.22,.08,.45),taper:p('Taper',.9,.4,1)}],['rings','Concentric rings',{count:p('Ring count',2,1,4,1),spacing:p('Ring spacing',.1,.04,.2)}]
 ])},
 nose:{label:'Nose',section:'Mouth & nose',hint:'Nostril controls live in their own module. Gonzo, pig and Pinocchio are recognisable presets with independent shapes.',color:'#b58a67',base:{width:p('Width',.4,.25,.65),length:p('Length',.72,.35,1.1),projection:p('Forward projection',.55,.25,.95),...commonPose(-.05)},choices:choices([
  ['theatrical','Theatrical',{hook:p('Downward hook',.3,0,.7),tip:p('Tip size',.15,.06,.3)}],['gonzo','Gonzo',{curve:p('Tube droop',.55,.15,.95),tipBulge:p('Rounded tip bulge',1.05,.8,1.4)}],['bulbous','Bulbous',{bulb:p('Bulb size',.4,.2,.65),droop:p('Droop',.2,0,.6)}],['blade','Vertical blade',{sharpness:p('Edge sharpness',.85,.3,1),taper:p('Bridge taper',.25,0,.6)}],['skull','Skull nostrils',{spacing:p('Hole spacing',.18,.1,.35),slant:p('Hole slant',20,0,45,1,'°')}],['hook','Hooked',{hook:p('Hook angle',.65,.2,1),tip:p('Tip sharpness',.7,.2,1)}],['muzzle','Broad muzzle',{flare:p('End flare',.35,0,.75),bridge:p('Bridge height',.15,0,.4)}],['respirator','Respirator',{filterSize:p('Filter size',.23,.12,.4),filterSpacing:p('Filter spacing',.6,.35,.95),vents:p('Vents',7,3,12,1),bulge:p('Centre bulge',.2,.05,.5)}],['hose','Corrugated hose',{curl:p('Curl',.6,.1,1.2),ribs:p('Rib count',14,7,24,1),taper:p('Taper',.2,0,.6)}],['twinTubes','Twin tubes',{spacing:p('Tube spacing',.3,.15,.5),flare:p('Flare',.1,0,.4),wall:p('Wall thickness',.06,.02,.12)}],['pig','Pig snout',{discRoundness:p('Snout rounding',.7,.3,1),flare:p('Snout flare',.25,0,.6)}],['pinocchio','Pinocchio',{taper:p('Tip taper',.6,.2,.95),tipRoundness:p('Tip rounding',.45,.1,1)}],['reference','Reference-profile',{sweep:p('Bridge sweep',.4,-.2,.8),bend:p('Tip bend',.6,.2,1),bulge:p('Tip bulge',.35,.1,.65),undercut:p('Underside concavity',.35,0,.7)}],['none','No nose']
 ])},
 nostrils:{label:'Nostrils',section:'Mouth & nose',hint:'Choose a nostril shape and where it sits. If the nose cannot support both nostrils at the selected position, the pair switches to Face below nose.',color:'#3c4653',base:{size:p('Nostril size',.09,.04,.16),aspect:p('Width / height',.7,.35,1.4),spacing:p('Nostril spacing',.23,.12,.42),flare:p('Nostril flare',.035,0,.1),slant:p('Nostril slant',15,-30,45,1,'°'),offset:p('Vertical offset',-.08,-.25,.2),depth:p('Opening depth',.04,0,.12)},choices:choices([['oval','Oval'],['circle','Circular'],['slit','Slit'],['triangle','Triangular'],['ball','Hollow ball',{bulb:p('Ball fullness',1,.65,1.8)}],['pod','Hollow pod',{bulb:p('Pod fullness',1.14,.65,1.8)}]])},
 mouth:{label:'Mouth opening',section:'Mouth & nose',hint:'Mouth projection moves the whole assembly. Rim extension adds depth to the outline. Closed mouths can still have a tongue.',color:'#a48886',base:{width:p('Width',1.49,.85,1.95),height:p('Height',.76,.35,1.05),projection:p('Mouth projection',.035,0,.22),...commonPose(-.78),...RIM_PARAMETERS},choices:choices([
  ['seam','Closed seam',{curve:p('Smile / frown',.35,-.6,.6),lineThickness:p('Seam thickness',.035,.015,.08)}],
  ['lips','Closed lips',{fullness:p('Lip fullness',.15,.05,.3),pinch:p('Central pinch',.3,0,.65),curve:p('Smile / frown',.2,-.5,.5)}],
  ['round','Oval',shapedOpening()],
  ['gape','Dropped jaw',shapedOpening(.7,.15)],
  ['fanged','Tapered jaw',shapedOpening(.6,0,.15)],
  ['rectangle','Rectangular opening',{roundness:p('Corner rounding',.25,0,1)}],
  ['crescent','Crescent',{...crescent,topCurve:p('Upper edge bend',.68,.45,1.1),bottomCurve:p('Lower edge bend',-.18,-.7,.25)}],
  ['grin','Grin',{...crescent,topCurve:p('Upper edge bend',-.12,-.15,.45),bottomCurve:p('Lower edge bend',-.65,-1.1,-.25),topFullness:p('Upper edge fullness',.7,.65,.85),bottomFullness:p('Lower edge fullness',.7,.55,.72),endRoundness:p('End rounding',.25,0,.8),notch:p('Lower central notch',0,-.3,.08),notchWidth:p('Notch width',.22,.1,.7)}],
  ['band','Crescent · thick line',{curve:p('Bend',-.55,-1.2,1.2),thickness:p('Line thickness',.28,.1,.7),endRoundness:p('End rounding',1,0,1)}]
 ])},
 teeth:{label:'Teeth / marks',section:'Mouth & nose',hint:'Density determines spacing along the mouth edge. Count is derived. Representation is independent of tooth form and abstraction.',color:'#d2c8a9',base:{...GUM_PARAMETERS,density:p('Teeth per unit',5.75,3,12,.25),width:p('Tooth width',.105,.055,.15),length:p('Tooth length',.13,.08,.3),lowerLength:p('Lower length multiplier',.8,.4,1.2),upper:p('Upper row',1,0,1,1),lower:p('Lower row',1,0,1,1),abstraction:p('Abstract / symbolic',0,0,1),variation:p('Shape variation',.06,0,.3),inset:p('Row inset',.03,0,.12)},choices:choices([['solid','Solid teeth',{depth:p('Solid depth',.07,.02,.16)}],['paint','Painted teeth'],['outline','Drawn / outlined',{stroke:p('Outline thickness',.018,.008,.04)}],['carved','Carved marks',{depth:p('Carving depth',.07,.02,.16)}]])},
 toothShape:{label:'Tooth form',section:'Mouth & nose',hint:'Presets plus continuous taper and corner rounding. Rounded squares do not require a separate teeth system.',color:'#d2c8a9',base:{taper:p('Point / taper',.25,0,1),roundness:p('Corner rounding',.2,0,1),curvature:p('Tooth curvature',0,-.3,.3)},choices:choices([['square','Square',{taper:p('Point / taper',0,0,.4),roundness:p('Corner rounding',0,0,.5)}],['round','Round',{taper:p('Point / taper',.1,0,.5),roundness:p('Corner rounding',1,.5,1)}],['roundedSquare','Rounded square',{taper:p('Point / taper',.1,0,.4),roundness:p('Corner rounding',.35,.1,.8)}],['sharp','Sharp',{taper:p('Point / taper',.95,.65,1),roundness:p('Corner rounding',.05,0,.3)}]])},
 tongue:{label:'Tongue',section:'Mouth & nose',hint:'Rooted inside the mouth. Automatic clearance lifts it over the lower teeth without contact. In a closed mouth it passes through the upper teeth, as requested.',color:'#aa6e78',base:{width:p('Width',.38,.2,.62),length:p('Length',.85,.4,1.4),thickness:p('Thickness',.1,.04,.22),curl:p('Outward bend',.45,0,.85),taper:p('Tip taper',.15,0,.8),roundness:p('Corner rounding',.65,0,1),clearance:p('Lower-teeth clearance',.08,.04,.16),offsetX:p('Sideways offset',0,-.25,.25),offsetY:p('Root height offset',0,-.1,.3),projection:p('Extra forward offset',0,0,.35),groove:p('Centre groove',.015,0,.04)},choices:choices([['round','Rounded tongue'],['triangle','Triangular tongue',{taper:p('Tip taper',.95,.6,1),roundness:p('Corner rounding',.1,0,.4)}],['rectangle','Rounded rectangular tongue',{taper:p('Tip taper',.05,0,.3),roundness:p('Corner rounding',.3,0,.7)}],['none','No tongue']])},
 frame:{label:'Frame',section:'Mask & surrounds',repeatable:true,hint:'Every ornament starts on the mask edge and follows its outline. Layer horns, spikes and crowns.',color:'#6c8199',base:{scale:p('Ornament scale',1.16,.8,1.48),width:p('Sideways spread',1,.8,1.35),pitch:p('Depth tilt',-8,-40,30,1,'°'),rotation:p('Rotation around mask',0,-25,25,1,'°')},choices:choices([
  ['star','Star points',{count:p('Points',10,6,16,1),length:p('Point length',.69,.25,1.05),baseWidth:p('Point base width',.16,.07,.29)}],['spikes','Spikes',{count:p('Spikes',11,5,21,1),length:p('Spike length',.72,.3,1.15),thickness:p('Spike base radius',.11,.04,.22),taper:p('Tip taper',.96,.6,1),sweep:p('Side sweep',.12,-.38,.38)}],['sun','Sun rays',{count:p('Rays',20,12,32,1),length:p('Ray length',.5,.2,.9),thickness:p('Ray thickness',.055,.025,.12),curl:p('Ray curl',.1,-.25,.25)}],['horns','Paired horns',{length:p('Horn length',1.05,.55,1.6),spread:p('Horn spread',.7,.35,1.2),curve:p('Horn curvature',.6,.2,1),taper:p('Horn taper',.95,.6,1)}],['antlers','Antlers',{length:p('Main length',1.1,.6,1.6),branches:p('Branches',4,2,6,1),spread:p('Branch spread',.55,.25,.9),taper:p('Taper',.9,.6,1)}],['waves','Wave crest',{count:p('Waves',9,5,14,1),amplitude:p('Wave amplitude',.35,.15,.6),curl:p('Curl',.5,.15,.85),thickness:p('Thickness',.1,.05,.2)}],['dreads','Dreadlock fringe',{count:p('Strands',14,8,24,1),length:p('Strand length',1.5,.7,2.4),thickness:p('Strand thickness',.11,.06,.2),curl:p('Curl',.2,0,.6),spread:p('Spread',.4,.15,.8)}],['petals','Petal crown',{count:p('Petals',11,6,18,1),length:p('Petal length',.5,.25,.85),petalWidth:p('Petal width',.22,.1,.4),sharpness:p('Pointedness',.4,0,1)}],['crown','Stepped / fan crown',{tiers:p('Tiers',3,1,5,1),stepHeight:p('Step height',.18,.08,.35),flare:p('Side flare',.55,.2,.95),fanCurve:p('Fan curvature',.65,.2,1)}],['bone','Bone halo',{count:p('Ribs',16,8,24,1),length:p('Rib length',.55,.25,.95),curve:p('Rib curvature',.25,0,.6),thickness:p('Thickness',.07,.035,.15)}],['flames','Flame / thorn halo',{count:p('Points',12,7,20,1),length:p('Flame length',.6,.25,1),waviness:p('Waviness',.3,.1,.7),taper:p('Tip taper',.9,.5,1)}]
 ])},
 back:{label:'Back / hood',section:'Mask & surrounds',hint:'A separate head volume fits the rear rim of the mask. Thickness and roundness shape the cranium in profile.',color:'#525e71',base:{width:p('Rear width',2.77,2.4,3.3),length:p('Head and drape length',4.05,3.45,4.85),depth:p('Rear thickness',1.47,1.2,1.82),roundness:p('Rear roundness',.82,.38,1.22)},choices:choices([
  ['hood','Hood',{opening:p('Face opening',.95,.85,1),point:p('Crown point',.09,0,.36),folds:p('Fold depth',.072,.025,.15),flare:p('Shoulder flare',.42,.14,.64),taper:p('Hem taper',.1,-.2,.5)}],['cranium','Cranium + neck',{bulge:p('Crown bulge',.25,.1,.5),neckWidth:p('Neck width',.6,.35,.95),neckTaper:p('Neck taper',.2,0,.5)}],['skull','Skull + vertebrae',{bulge:p('Skull bulge',.2,.05,.4),count:p('Vertebrae',6,3,10,1),spacing:p('Vertebra spacing',.22,.12,.35),size:p('Vertebra size',.25,.15,.4)}],['flayed','Skinless head / neck',{relief:p('Muscle relief',.1,.04,.2),count:p('Tendons',8,4,14,1),tendonLength:p('Tendon length',1,.4,1.8),cutAngle:p('Neck cut angle',10,-25,25,1,'°')}],['wig','Heavy wig',{volume:p('Crown volume',.35,.15,.65),spread:p('Side spread',.4,.15,.75),taper:p('End taper',.2,0,.6),wave:p('Wave',.15,0,.45)}],['dreads','Dreadlock curtain',{count:p('Strands',24,12,40,1),thickness:p('Strand thickness',.13,.07,.22),curl:p('Curl',.2,0,.5),spread:p('Spread',.35,.1,.75)}],['mane','Shaggy mane',{count:p('Tufts',26,14,42,1),tuftLength:p('Tuft length',.5,.2,.9),flare:p('Flare',.3,.1,.6),curl:p('Curl',.15,0,.4)}],['veil','Veil / cloth fall',{count:p('Folds',12,6,20,1),foldDepth:p('Fold depth',.1,.03,.2),flare:p('Side flare',.3,.1,.65),scallop:p('Hem scalloping',.12,0,.35)}],['feathers','Feather mantle',{count:p('Feathers',24,12,40,1),featherWidth:p('Feather width',.2,.1,.35),overlap:p('Overlap',.3,.1,.65),flare:p('Flare',.35,.1,.7)}],['roots','Root / tendon fall',{count:p('Strands',18,10,32,1),branches:p('Branches',2,0,4,1),curl:p('Curl',.3,.1,.7),taper:p('Taper',.85,.5,1)}]
 ])},
 hoodDecor:{label:'Hood decorations',section:'Mask & surrounds',hint:'Ornaments attach to the back surface. Choose a woven lattice or scattered placement.',color:'#a48765',
 base:{count:p('Ornaments',18,8,28,1),size:p('Ornament size',.22,.08,.42),topMargin:p('Crown margin',0,0,15,1,'%'),bottomMargin:p('Hem margin',0,0,15,1,'%'),frontGap:p('Front opening gap',0,0,45,1,'°')},choices:choices([
 ['none','No decorations'],['spikes','Spikes'],['domes','Half-spheres'],['eyeballs','Eyeball domes'],['fingers','Fingers',{bend:p('Maximum finger bend',75,15,120,1,'°')}],
 ['eyes','Lidded eyes with lashes'],['horns','Horns',{curve:p('Horn curvature',.55,.18,.9)}]])},
 halo:{label:'Halo',section:'Mask & surrounds',hint:'Place the halo upright behind the head or horizontally above the crown.',color:'#ceaf63',
 base:{radius:p('Halo size',1.22,.35,1.6,.01,'× head'),thickness:p('Band thickness',.032,.018,.055),...haloPosition,tilt:p('Halo tilt',4,-18,18,1,'°')},
 choices:choices([['none','No halo'],['ring','Simple ring'],['wire','Barbed wire',{count:p('Barb pairs',18,12,30,1)}],['thorns','Thorns',{count:p('Thorn clusters',26,16,36,1)}],['leaves','Leaves',{count:p('Leaf pairs',24,16,34,1)}]])},
 surface:{label:'Surface / relief',section:'Details',repeatable:true,hint:'Optional surface layers. Combine relief, carved lines and patterned panels.',color:'#c1ac89',base:{scale:p('Scale',1,.6,1.4),projection:p('Relief / recess',.035,-.08,.15),...commonPose()},choices:choices([
  ['ridge','Central ridge / T-bridge',{width:p('Ridge width',.12,.05,.25),span:p('Brow span',1.4,.7,2),taper:p('Taper',.25,0,.7)}],['cheeks','Cheek planes',{spacing:p('Pair spacing',1.35,1,1.8),bulge:p('Bulge',.12,.04,.3),sharpness:p('Edge sharpness',.7,.2,1),hollow:p('Hollow depth',.04,0,.15)}],['wrinkles','Expression folds',{count:p('Folds',4,2,7,1),depth:p('Fold depth',.035,.015,.1),curve:p('Fold curvature',.25,.05,.5),spacing:p('Fold spacing',.1,.05,.2)}],['grooves','Incised / raised grooves',{count:p('Grooves',9,4,16,1),depth:p('Depth',.035,.01,.1),spacing:p('Spacing',.18,.1,.3),curve:p('Curvature',.15,0,.4)}],['dots','Perforations / studs',{count:p('Count',48,20,90,1),size:p('Size',.035,.015,.07),spacing:p('Spacing',.18,.1,.3),relief:p('Recess / projection',-.015,-.06,.08)}],['panels','Angular panels / inlays',{count:p('Panels',6,2,12,1),border:p('Border width',.025,.01,.07),relief:p('Relief depth',.02,-.05,.08),angle:p('Panel angle',35,0,80,1,'°')}],['rings','Concentric motifs',{count:p('Rings',3,1,6,1),spacing:p('Ring spacing',.16,.08,.3),thickness:p('Line width',.025,.01,.06),stretch:p('Oval stretch',1.4,.8,2)}],['bands','Bands / stripes',{count:p('Bands',6,3,12,1),width:p('Band width',.04,.02,.12),spacing:p('Spacing',.16,.08,.3),curve:p('Curvature',.25,0,.5)}],['cracks','Cracks / chips',{count:p('Cracks',7,3,14,1),width:p('Crack width',.018,.008,.045),branches:p('Branches',2,0,4,1),chip:p('Chip size',.08,.02,.18)}],['grain','Wood / fibrous grain',{count:p('Lines',20,10,35,1),wave:p('Waviness',.1,.03,.25),knot:p('Knot size',.13,.05,.3),depth:p('Relief depth',.015,.005,.05)}]
 ])},
 attachments:{label:'Attachments',section:'Details',repeatable:true,hint:'Add independent instances. Tongue is controlled in its own dedicated module.',color:'#8f9b87',base:{scale:p('Scale',1,.6,1.4),projection:p('Forward projection',.15,.05,.4),paired:p('Mirrored pair',1,0,1,1),...commonPose()},choices:choices([
  ['ears','Ears / side fins',{y:p('Vertical offset',.15,-.3,.6),length:p('Length',.7,.35,1.2),width:p('Width',.35,.18,.65),roundness:p('Rounding',.4,.1,.8),angle:p('Outward angle',25,-10,60,1,'°')}],['rings','Rings / discs',{y:p('Vertical offset',-.7,-1.3,0),count:p('Count',2,1,6,1),diameter:p('Diameter',.35,.18,.6),thickness:p('Thickness',.06,.025,.12),hole:p('Hole size',.7,0,.9)}],['tusks','Tusks / cheek fangs',{spacing:p('Pair spacing',1.5,1,2),length:p('Length',.7,.35,1.2),curve:p('Curve',.4,.1,.8),taper:p('Taper',.95,.7,1)}],['beads','Bead / tooth fringe',{paired:p('Mirrored pair',0,0,1,1),y:p('Vertical offset',-1.6,-2.2,-1),count:p('Count',15,8,25,1),spacing:p('Spacing',.15,.08,.25),length:p('Length',.28,.12,.5),taper:p('Taper',.3,0,.8)}],['tassels','Tassels / straw bundles',{paired:p('Mirrored pair',0,0,1,1),y:p('Vertical offset',-1.6,-2.2,-1),count:p('Bundles',8,4,14,1),strands:p('Strands per bundle',6,3,10,1),length:p('Length',1,.5,1.8),spread:p('Spread',.15,.05,.3),curl:p('Curl',.12,0,.35)}],['lacing','Lacing / cords',{count:p('Crossings',8,4,14,1),thickness:p('Cord thickness',.025,.01,.06),spacing:p('Spacing',.16,.08,.3),slack:p('Slack',.1,0,.3)}],['tufts','Hair tufts / moustache',{y:p('Vertical offset',-.6,-1.2,0),count:p('Strands',12,6,20,1),length:p('Length',.5,.2,.9),spread:p('Spread',.25,.1,.5),curl:p('Curl',.4,.1,.8),thickness:p('Thickness',.035,.015,.07)}],['chains','Hanging chains',{y:p('Vertical offset',-.65,-1.3,0),count:p('Links',8,4,14,1),size:p('Link size',.15,.08,.25),width:p('Link width',.025,.01,.05),sag:p('Sag',.2,.05,.5)}],['plates','Cheek plates',{y:p('Vertical offset',-.35,-.8,.2),width:p('Plate width',.4,.2,.7),height:p('Plate height',.6,.3,.95),spacing:p('Pair spacing',1.45,1,1.9),roundness:p('Corner rounding',.1,0,.4)}]
 ])}
};
export const GROUP_ORDER=Object.keys(GROUPS);
export const SECTION_ORDER=['Eyes','Mouth & nose','Mask & surrounds','Details'];
for (const group of GROUP_ORDER) {
 if(group==='iris'||group==='maskPaint')continue;
 const base = GROUPS[group].base;
 base.distortionStrength = p('Distortion strength',.016,.005,.045,.001);
 base.distortionFrequency = p('Distortion frequency',2.2,.9,4.2,.1);
 if (['eye','nose','mouth'].includes(group)) base.zOffset = p('Z offset',0,-.18,.18);
 if (group === 'nose') base.size = p('Overall nose scale',1,.75,1.3,.01,'×');
}
const checkedGroup = group => {
 if (!Object.hasOwn(GROUPS,group)) throw new Error('Unknown group: '+group);
 return GROUPS[group];
};
const makeParameter = (value,min,max) => ({value,min,max,locked:false});
const defaultParameter = def => makeParameter(def.value,def.min,def.max);
export function definitions(group,type){
 const g=checkedGroup(group);
 return {...g.base,...g.choices[type]?.params};
}
export function typeDefinitions(group,type){
 const g=checkedGroup(group);
 return Object.fromEntries(Object.entries(g.choices[type].params).filter(([key])=>!Object.hasOwn(g.base,key)));
}
export function variationValue(part,key){
 const common=part.params[key].value;
 const change=part.variations[key]?.value??0;
 // +d grows a dimension by (1 + d/common), and -d divides by the same factor.
 if(change<0&&common>0&&usesRatioVariation(part,key))return common/(1-change/common);
 return common+change;
}
export function usesRatioVariation(part,key){
 const def=GROUPS[part.group].base[key];
 return def&&def.min>=0&&(def.step<1||def.max>1)&&!part.variations[key]?.linear;
}
export function createPart(group,type=Object.keys(GROUPS[group].choices)[0],id=group){
 const defs=definitions(group,type);
 return {id,group,type,enabled:true,randomMode:'all',...(group==='head'?{cheekType:'cheek',snoutChances:{...DEFAULT_SNOUT_CHANCES}}:{}),...(group==='nostrils'?{placement:'base'}:{}),...(group==='hoodDecor'?{distribution:'woven',placementSeed:null}:{}),...(group==='halo'?{haloPlacement:'behind'}:{}),...(group==='teeth'?{gums:false,gumChance:40}:{}),...(group==='mouth'?{cutThrough:false,rimEnabled:true,randomizeRim:true}:{}),
  params:Object.fromEntries(Object.entries(defs).map(([k,d])=>[k,defaultParameter(d)])),
  variations:Object.fromEntries(Object.keys(GROUPS[group].base).map(key=>[key,makeParameter(0,0,0)])),
  typeStates:{}};
}
export function selectType(part,type,rangeProfile){
 if(!GROUPS[part.group]?.choices[type])throw new Error('Unknown choice');
 if(part.type===type)return;
 const {base}=GROUPS[part.group];
 const specific=typeDefinitions(part.group,part.type);
 part.typeStates[part.type]=structuredClone({
  params:Object.fromEntries(Object.keys(specific).map(key=>[key,part.params[key]])),
  variations:shapeVariations(part.group,part.variations),
 });
 const next=createPart(part.group,type);
 const saved=part.typeStates[type];
 part.params={
  ...Object.fromEntries(Object.keys(base).map(key=>[key,part.params[key]])),
  ...patchParameters(Object.fromEntries(Object.keys(typeDefinitions(part.group,type)).map(key=>[key,next.params[key]])),saved?.params),
 };
 const variations=patchParameters(next.variations,saved?.variations);
 if(part.group==='halo')for(const key of Object.keys(haloPosition))variations[key]=part.variations[key];
 part.variations=variations;
 part.type=type;
 if(rangeProfile)applyPartRanges(part,rangeProfile);
}
export function values(part){return Object.fromEntries(Object.keys(part.params).filter(key=>activePositionKey(part,key)).map(key=>[key,variationValue(part,key)]));}
export function renderParts(state){return state.parts.map(part=>({id:part.id,group:part.group,type:part.type,enabled:part.enabled,placement:part.placement,cheekType:part.cheekType,cutThrough:part.cutThrough,rimEnabled:part.rimEnabled,gums:part.gums,distribution:part.distribution,placementSeed:part.placementSeed,haloPlacement:part.haloPlacement,values:values(part)}));}

function rangeBucket(profile,group,type,scope,create=false,layer){
 let ranges=profile[group]??(create?(profile[group]={}):null);
 if(!ranges)return;
 if(layer){
  const layers=ranges.layers??(create?(ranges.layers={}):null);
  if(!layers)return;
  const id='layer:'+layer;
  ranges=layers[id]??(create?(layers[id]={}):null);
  if(!ranges)return;
 }
 if(scope==='common'||scope==='placementVariation')return ranges[scope]??(create?(ranges[scope]={}):undefined);
 const choices=ranges.types??(create?(ranges.types={}):null);
 if(!choices)return;
 const choice=choices[type]??(create?(choices[type]={}):null);
 if(choice)return choice[scope]??(create?(choice[scope]={}):undefined);
}

function rangeLayer(part){
 return GROUPS[part.group].repeatable&&part.id!==part.group?part.id:undefined;
}

export function applyPartRanges(part,profile){
 const {group,type}=part;
 const layer=rangeLayer(part);
 for(const [scope,parameters] of [
  ['common',part.params],['specific',part.params],['variation',part.variations],['placementVariation',part.variations],
 ]){
  const shared=rangeBucket(profile,group,type,scope);
  const overrides=layer&&rangeBucket(profile,group,type,scope,false,layer);
  for(const [key,range] of Object.entries({...shared,...overrides})){
   Object.assign(parameters[key],range);
  }
 }
}

export function changeRange(state,part,scope,key,min,max){
 if(scope==='variation'&&haloPositionKey(part.group,key))scope='placementVariation';
 rangeBucket(state.rangeProfile,part.group,part.type,scope,true,rangeLayer(part))[key]={min,max};
 for(const layer of state.parts)if(layer.group===part.group)applyPartRanges(layer,state.rangeProfile);
}

function readRangeProfile(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid lab ranges.');
 const profile={};
 const read=(group,type,scope,source,definitions,layer)=>{
  for(const key of Object.keys(definitions)){
   if(!source||!Object.hasOwn(source,key))continue;
   const range=source[key];
   if(!Number.isFinite(range?.min)||!Number.isFinite(range?.max)||range.min>range.max){
    throw new Error('Invalid range for '+GROUPS[group].label+' / '+definitions[key].label+'.');
   }
   rangeBucket(profile,group,type,scope,true,layer)[key]={min:range.min,max:range.max};
  }
 };
 for(const [group,config] of Object.entries(GROUPS)){
  const ranges=raw[group];
  if(!ranges)continue;
  const readGroup=(source,layer)=>{
   read(group,null,'common',source.common,config.base,layer);
   if(group==='halo')read(group,null,'placementVariation',source.placementVariation,haloPosition,layer);
   for(const type of Object.keys(config.choices)){
    const choice=source.types?.[type];
    if(!choice)continue;
    read(group,type,'specific',choice.specific,typeDefinitions(group,type),layer);
    read(group,type,'variation',choice.variation,shapeVariations(group,config.base),layer);
   }
  };
  readGroup(ranges);
  if(config.repeatable){
   for(const [id,source] of Object.entries(ranges.layers??{})){
    if(id.startsWith('layer:')&&id.length>6&&source)readGroup(source,id.slice(6));
   }
  }
 }
 return profile;
}

function recoverPartRanges(profile,part,input,legacy){
 const {group,type}=part;
 const {base}=GROUPS[group];
 const layer=rangeLayer(part);
 const capture=(type,scope,current,saved,defaults)=>{
  for(const key of Object.keys(defaults)){
   if(!Object.hasOwn(saved??{},key)||!current?.[key])continue;
   const {min,max}=current[key],def=defaults[key];
   const inherited=layer&&rangeBucket(profile,group,type,scope)?.[key];
   const [initialMin,initialMax]=inherited?[inherited.min,inherited.max]:scope==='variation'?[0,0]:[def.min,def.max];
   if(min===initialMin&&max===initialMax)continue;
   const bucketScope=scope==='variation'&&haloPositionKey(group,key)?'placementVariation':scope;
   const scoped=rangeBucket(profile,group,type,bucketScope,true,layer);
   scoped[key]??={min,max};
  }
 };
 const defs=definitions(group,type);
 capture(type,'common',part.params,input.params,Object.fromEntries(Object.keys(base).map(key=>[key,defs[key]])));
 capture(type,'specific',part.params,input.params,typeDefinitions(group,type));
 capture(type,'variation',part.variations,input.variations,base);
 for(const [savedType,saved] of Object.entries(input.typeStates??{})){
  if(savedType===type||!Object.hasOwn(GROUPS[group].choices,savedType))continue;
  const memory=part.typeStates[savedType];
  capture(savedType,'specific',memory?.params,legacy?saved:saved?.params,typeDefinitions(group,savedType));
  capture(savedType,'variation',memory?.variations,legacy?saved:saved?.variations,base);
 }
}

export function createState(){
 const types={head:'face',maskPaint:'none',eye:'crescent',iris:'ellipse',layout:'pair',eyeAddon:'rim',eyeDetail:'eyebrow',nose:'blade',nostrils:'oval',mouth:'crescent',teeth:'solid',toothShape:'roundedSquare',tongue:'round',frame:'spikes',back:'hood',hoodDecor:'none',halo:'none',surface:'ridge',attachments:'rings'};
 const state={shellFusion:'shell',mergeFrame:true,mergeNoseBase:true,colorTransitions:{shellToFrame:frameTransitionSettings(),shellToNose:frameTransitionSettings()},framing:{min:50,max:80,...thumbnailView()},playback:{enabled:true,minSeconds:5,maxSeconds:15},dither:defaultDither(),schemaVersion:VERSION,name:'Moon oracle',seed:14823,appearanceSeed:14823,parts:GROUP_ORDER.map(group=>createPart(group,types[group])),rangeProfile:{},excludedChoices:{},excludedNostrilPlacements:[],view:{diagnostic:true,stars:true,wireframe:false,autoRotate:false,idleMotion:true,transparent:false}};
 state.parts.find(p=>p.group==='eyeDetail').enabled=false;
 state.parts.find(p=>p.group==='tongue').enabled=false;
 state.parts.find(p=>p.group==='nostrils').enabled=false;
 state.parts.find(p=>p.group==='surface').enabled=false;
 state.parts.find(p=>p.group==='attachments').enabled=false;
 return state;
}
export function seeded(seed){let a=(Number(seed)||1)>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function randomizableValues(part,scope) {
 if(part.type==='none')return [];
 const base=GROUPS[part.group].base,defs=definitions(part.group,part.type);
 const allowed=([key,param])=>
  activePositionKey(part,key)&&(!Object.hasOwn(RIM_PARAMETERS,key)||(part.rimEnabled&&part.randomizeRim))&&canRandomizeParameter(param);
 const inputs=Object.entries(part.params)
  .filter(([key])=>scope==='both'||Object.hasOwn(base,key)===(scope==='common'))
  .filter(allowed).map(([key,param])=>[param,defs[key]]);
 for(const entry of Object.entries(part.variations)){
  const [key,param]=entry;
  const variationScope=haloPositionKey(part.group,key)?'common':'type';
  if((scope==='both'||scope===variationScope)&&allowed(entry))inputs.push([param,base[key]]);
 }
 return inputs;
}
function randomChoices(part,excluded){
  return Object.keys(GROUPS[part.group].choices).filter(type=>!excluded.includes(type));
}
function eligibleNostrilPlacements(excluded){
 return Object.keys(NOSTRIL_PLACEMENTS).filter(placement=>!excluded.includes(placement));
}
export function randomizeNostrilPlacement(part,rng,excluded=[]){
 if(part.group!=='nostrils'||!part.enabled)return;
 const eligible=eligibleNostrilPlacements(excluded);
 if(eligible.length)part.placement=eligible.length===1?eligible[0]:eligible[Math.floor(rng()*eligible.length)];
}
function chooseType(part,choices,rng){
 const pick=list=>list.length===1?list[0]:list[Math.floor(rng()*list.length)];
 if(part.group!=='mouth')return pick(choices);
 const families={};
 for(const type of choices)(families[mouthFamily(type)]??=[]).push(type);
 return pick(pick(Object.values(families)));
}
export function canRandomizePart(part, mode = part.randomMode, scope = 'both', excluded = [], excludedPlacements = []) {
  if (!part.enabled || mode === 'skip') return false;
  if (mode === 'all') {
    const choices=randomChoices(part,excluded);
    if(!choices.length)return false;
    if(choices.some(type=>type!==part.type))return true;
    if(['head','hoodDecor','halo'].includes(part.group)&&part.type!=='none')return true;
    if(part.group==='nostrils'&&eligibleNostrilPlacements(excludedPlacements).some(id=>id!==part.placement))return true;
  }
  if(part.group==='teeth'&&scope==='both'&&(part.gumChance>0&&!part.gums||part.gumChance<100&&part.gums))return true;
  return randomizableValues(part,scope).length>0;
}

export function canRandomizeParameter(param){
 return !param.locked&&(param.min<param.max||param.value!==param.min);
}
export function randomizeParameter(param,definition,rng) {
  if(!canRandomizeParameter(param))return;
  const {min,max}=param;
  if(min===max){param.value=min;return;}
  const sample=min+rng()*(max-min);
  const value=definition.step>=1?Math.round(sample):+sample.toFixed(5);
  param.value=Math.max(min,Math.min(max,value));
}
export function randomizePart(part, rng, mode = part.randomMode, scope = 'both', rangeProfile, excluded = [], excludedPlacements = []) {
  if (!canRandomizePart(part, mode, scope, excluded, excludedPlacements)) return false;
  if (mode === 'all') {
    const choices=randomChoices(part,excluded);
    const type=chooseType(part,choices,rng);
    if (type !== part.type) selectType(part, type, rangeProfile);
    if(part.group==='head')part.cheekType=rng()<.5?'cheek':'cheekbone';
    if(part.group==='halo'&&part.type!=='none')part.haloPlacement=rng()<.5?'behind':'above';
    if(part.group==='hoodDecor'&&part.type!=='none')part.distribution=rng()<.5?'scatter':'woven';
    if(part.group==='nostrils')randomizeNostrilPlacement(part,rng,excludedPlacements);
  }
  if(part.group==='hoodDecor'&&part.type!=='none'&&scope==='both')part.placementSeed=Math.floor(rng()*0x100000000);
  if(part.group==='teeth'&&scope==='both')part.gums=rng()*100<part.gumChance;
  for (const [param,def] of randomizableValues(part,scope)){
    if(part.group==='head'&&param===part.params.snoutProjection&&param.min===0&&param.max>0){
      const {short,long}=part.snoutChances??DEFAULT_SNOUT_CHANCES;
      const none=100-short-long,startLong=100-long;
      const u=rng()*100,width=param.max===JAW_PARAMETERS.snoutProjection.max?variationValue(part,'width'):param.max/.61;
      let reach=0;
      if(long&&u>=startLong)reach=width*(.40+.21*(u-startLong)/long);
      else if(short&&u>=none)reach=width*(.19+.13*(u-none)/short);
      param.value=+Math.max(param.min,Math.min(param.max,reach)).toFixed(5);
    }else randomizeParameter(param,def,rng);
  }
  return true;
}

export function randomizeMask(state, rng, section) {
  for (const part of state.parts) {
    if(section&&GROUPS[part.group].section!==section)continue;
    randomizePart(part, rng, part.randomMode, 'both', state.rangeProfile, state.excludedChoices?.[part.group],state.excludedNostrilPlacements);
  }
}

export function serializeState(state){return JSON.stringify({...state,schemaVersion:VERSION},null,2);}
function patchParameters(current, saved) {
  const result = structuredClone(current);
  for (const [key, previous] of Object.entries(current)) {
    if (!saved || !Object.hasOwn(saved, key)) continue;
    const input = saved[key];
    if (!input || typeof input !== 'object') throw new Error('Invalid parameter in preset.');
    const next = {...previous};
    for (const field of ['value', 'min', 'max']) {
      if (!Object.hasOwn(input, field)) continue;
      if (!Number.isFinite(input[field])) throw new Error('Non-finite parameter in preset.');
      next[field] = input[field];
    }
    if (next.min > next.max) throw new Error('Minimum exceeds maximum.');
    if (typeof input.locked === 'boolean') next.locked = input.locked;
    if (typeof input.linear === 'boolean') next.linear = input.linear;
    result[key] = next;
  }
  return result;
}

function splitEyeSurrounds(raw,baseState){
 const core=GROUPS.eyeAddon.choices,ornaments=GROUPS.eyeDetail.choices;
 const detailId=id=>id==='eyeAddon'?'eyeDetail':id.startsWith('eyeAddon-')?'eyeDetail'+id.slice(8):'eyeDetail-'+id;
 const earlier=raw.schemaVersion<5;
 const parts=raw.parts.flatMap(part=>{
  if(part?.group!=='eyeAddon')return [part];
  if(!Object.hasOwn(core,part.type)&&!Object.hasOwn(ornaments,part.type)&&!['eyelids','lids'].includes(part.type))return [part];
  const memories=part.typeStates??{};
  const id=String(part.id||'eyeAddon');
  const record=(group,id,choices,active)=>{
   const typeStates=Object.fromEntries(Object.entries(memories).filter(([type])=>Object.hasOwn(choices,type)));
   if(active)return {...part,group,id,typeStates};
   if(baseState?.parts.some(existing=>existing.id===id&&existing.group===group&&existing.enabled)){
    return null;
   }
   const type=Object.keys(typeStates)[0]??Object.keys(choices)[0];
   const saved=typeStates[type];
   const common=Object.fromEntries(Object.entries(part.params??{}).filter(([key])=>Object.hasOwn(GROUPS[group].base,key)));
   return {id,group,type,enabled:false,randomMode:part.randomMode,
    params:{...common,...(earlier?saved:saved?.params)},variations:saved?.variations,typeStates};
  };
  const decoration=Object.hasOwn(ornaments,part.type);
  const surrounds=record('eyeAddon',id,core,Object.hasOwn(core,part.type));
  const details=decoration||Object.keys(memories).some(type=>Object.hasOwn(ornaments,type))
    ?record('eyeDetail',detailId(id),ornaments,decoration):null;
  return [surrounds,details].filter(Boolean);
 });
 const source=raw.rangeProfile?.eyeAddon;
 if(!source)return {...raw,parts};
 const splitRanges=(ranges,choices)=>{
  const types=Object.fromEntries(Object.entries(ranges.types??{}).filter(([type])=>Object.hasOwn(choices,type)));
  return {common:ranges.common,types};
 };
 const splitLayers=(choices,convert)=>Object.fromEntries(Object.entries(source.layers??{}).map(([id,ranges])=>
  [convert&&id.startsWith('layer:')?'layer:'+detailId(id.slice(6)):id,splitRanges(ranges,choices)]));
 return {...raw,parts,rangeProfile:{...raw.rangeProfile,
  eyeAddon:{...splitRanges(source,core),layers:splitLayers(core,false)},
  eyeDetail:{...splitRanges(source,ornaments),layers:splitLayers(ornaments,true)},
 }};
}

// Versions 7 and 8 already have separate surround and ornament layers.
function moveEyeRings(input){
 const raw=structuredClone(input);
 const {parts,rangeProfile,excludedChoices}=raw;
 const ids=new Set(parts.map(part=>part?.id??part?.group));
 const targets=new Map();
 function ornamentId(id){
  return id==='eyeAddon'?'eyeDetail':id.startsWith('eyeAddon-')?'eyeDetail'+id.slice(8):'eyeDetail-'+id;
 }
 for(const part of parts.slice()){
  if(part?.group!=='eyeAddon')continue;
  const active=part.type==='rings',memory=part.typeStates?.rings;
  if(!active&&!memory)continue;
  const id=part.id??part.group;
  let target=ornamentId(id);
  const existing=parts.find(layer=>layer?.group==='eyeDetail'&&layer.id===target);
  if(!active&&existing){
   (existing.typeStates??={}).rings=memory;
  }else{
   // A selected ring and an existing eyebrow are independent layers.
   const preferred=target;
   for(let suffix=1;ids.has(target);suffix++)target=preferred+'-rings-'+suffix;
   ids.add(target);
   const common=Object.fromEntries(Object.entries(part.params??{}).filter(([key])=>Object.hasOwn(GROUPS.eyeAddon.base,key)));
   parts.push({...part,id:target,group:'eyeDetail',type:'rings',enabled:active&&part.enabled!==false,
    params:active?part.params:{...common,...memory.params},variations:active?part.variations:memory.variations,
    typeStates:memory?{rings:memory}:{}});
   if(active){
    const type=Object.keys(part.typeStates??{}).find(key=>Object.hasOwn(GROUPS.eyeAddon.choices,key))??'rim';
    const saved=part.typeStates?.[type];
    Object.assign(part,{type,enabled:false,params:{...common,...saved?.params},variations:saved?.variations});
   }
  }
  if(part.typeStates)delete part.typeStates.rings;
  targets.set(id,target);
 }
 const source=rangeProfile?.eyeAddon;
 if(source){
  const dest=rangeProfile.eyeDetail??={};
  if(source.types?.rings)(dest.types??={}).rings=source.types.rings;
  const layerRanges=(id)=>source.layers?.['layer:'+id];
  const layerIds=new Set([...targets.keys(),...Object.keys(source.layers??{}).filter(key=>key.startsWith('layer:')).map(key=>key.slice(6))]);
  for(const id of layerIds){
   const target=targets.get(id)??ornamentId(id),layer=layerRanges(id);
   if(target==='eyeDetail'||(!targets.has(id)&&!layer?.types?.rings))continue;
   const layers=dest.layers??={};
   const bucket=layers['layer:'+target]??={};
   // Moved active rings own a layer; retain its shared surround bounds as well.
   if(parts.some(part=>part?.id===target&&part.type==='rings')){
    bucket.common={...source.common,...layer?.common,...bucket.common};
   }
   if(layer?.types?.rings)(bucket.types??={}).rings=layer.types.rings;
  }
 }
 if(excludedChoices?.eyeAddon?.includes('rings')){
  excludedChoices.eyeDetail=[...new Set([...(excludedChoices.eyeDetail??[]),'rings'])];
 }
 return raw;
}

function preserveNegativeOffsets(variations,saved){
 for(const [key,param] of Object.entries(variations)){
  if(saved?.[key]&&(param.value<0||param.min<0))param.linear=true;
 }
 return variations;
}

function mergeMouthRim(raw,baseState){
 const rims=raw.parts.filter(part=>part?.group==='rim');
 const rimRanges=raw.rangeProfile?.rim;
 if(!rims.length&&!rimRanges)return raw;
 if(rims.length>1)throw new Error('Duplicate primary module: rim');
 const rim=rims[0];
 if(rim&&rim.type!=='rim')throw new Error('Unknown mouth rim choice in preset.');
 const remap=source=>Object.fromEntries(Object.entries(LEGACY_RIM_PARAMS)
  .filter(([key])=>Object.hasOwn(source??{},key)).map(([key,next])=>[next,source[key]]));
 let parts=raw.parts.filter(part=>part?.group!=='rim');
 if(rim){
  const base=baseState?.parts.find(part=>part.group==='mouth');
  if(!parts.some(part=>part?.group==='mouth')){
   parts.push({group:'mouth',id:base?.id??'mouth',type:base?.type??'crescent',
    ...(raw.schemaVersion>=5?{typeStates:base?.typeStates}:null)});
  }
  const legacy=raw.schemaVersion<5;
  const variations=legacy?{}:remap(rim.variations);
  const hasChanges=Object.values(variations).some(param=>param?.value!==0||param?.min!==0||param?.max!==0||param?.locked);
  const randomMode=rim.randomMode??(legacy&&rim.locked?'skip':'all');
  const excluded=raw.excludedChoices?.rim;
  const excludedFromRolls=Array.isArray(excluded)&&excluded.includes('rim');
  parts=parts.map(part=>{
   if(part?.group!=='mouth')return part;
   const typeStates={...part.typeStates};
   if(!legacy&&Object.keys(variations).length){
    for(const type of Object.keys(GROUPS.mouth.choices)){
     if(!hasChanges&&!typeStates[type]&&!base?.typeStates[type])continue;
     const memory=typeStates[type];
     typeStates[type]={...memory,variations:{...memory?.variations,...variations}};
    }
   }
   return {...part,params:{...part.params,...remap(rim.params)},typeStates,
    variations:{...part.variations,...variations},
    ...(typeof rim.enabled==='boolean'?{rimEnabled:rim.enabled}:null),
    randomizeRim:randomMode!=='skip'&&(randomMode!=='all'||!excludedFromRolls)};
  });
 }
 if(!rimRanges)return {...raw,parts};
 const rangeProfile={...raw.rangeProfile};
 delete rangeProfile.rim;
 const mouth=rangeProfile.mouth??{};
 const variation=remap(rimRanges.types?.rim?.variation);
 const types={...mouth.types};
 if(Object.keys(variation).length){
  for(const type of Object.keys(GROUPS.mouth.choices)){
   types[type]={...types[type],variation:{...types[type]?.variation,...variation}};
  }
 }
 rangeProfile.mouth={...mouth,common:{...mouth.common,...remap(rimRanges.common)},types};
 return {...raw,parts,rangeProfile};
}

// A v9 save used percentages of the free space between the eye and lip edges.
// Use its saved facial dimensions to estimate equivalent centre-relative offsets.
function migrateCheekDistances(raw){
 const head=raw.parts.find(p=>p?.group==='head');
 if(!head||(!head.params?.cheekStart&&!head.params?.cheekEnd))return raw;
 raw=structuredClone(raw);
 const part=group=>raw.parts.find(p=>p?.group===group);
 const param=(group,key,fallback)=>{
  const p=part(group);
  return p?.params?.[key]?variationValue(p,key):fallback;
 };
 const eyeY=param('eye','y',.48),mouthY=param('mouth','y',-.75);
 const eyeHalf=Math.abs(param('eye','height',param('eye','size',.49))*param('layout','totalSize',1))*.5;
 const lipHalf=Math.abs(param('mouth','height',.55))*.5;
 const gap=Math.max(0,eyeY-eyeHalf-mouthY-lipHalf);
 const shell=part('head');
 const convert=(bucket,oldKey,newKey,offset,delta=false)=>{
  const previous=bucket?.[oldKey];
  if(!previous)return;
  const base=shell.params[oldKey]?.value??0;
  const distance=n=>{
   // Earlier per-type negative variations used a ratio against the common value.
   const v=delta&&n<0&&base>0&&!previous.linear?n/(1-n/base):n;
   return +(offset-v*gap/100).toFixed(6);
  };
  const migrated={...previous};
  if(Number.isFinite(previous.value))migrated.value=distance(previous.value);
  if(Number.isFinite(previous.min)&&Number.isFinite(previous.max)){
   migrated.min=distance(previous.max);migrated.max=distance(previous.min);
  }
  bucket[newKey]=migrated;
 };
 for(const [oldKey,newKey,offset] of [
  ['cheekStart','cheekEyeOffset',-eyeHalf],['cheekEnd','cheekMouthOffset',lipHalf+gap],
 ]){
  convert(shell.params,oldKey,newKey,offset);
  convert(raw.rangeProfile?.head?.common,oldKey,newKey,offset);
  convert(shell.variations,oldKey,newKey,0,true);
  for(const memory of Object.values(shell.typeStates??{}))convert(memory.variations,oldKey,newKey,0,true);
  for(const choice of Object.values(raw.rangeProfile?.head?.types??{}))convert(choice.variation,oldKey,newKey,0,true);
 }
 return raw;
}

// Older halos used vertical height and rearward offset for both mounts.
function migrateHaloPosition(raw){
 const migrated=structuredClone(raw);
 const part=migrated.parts.find(p=>p?.group==='halo');
 const ranges=migrated.rangeProfile?.halo;
 const copyAxes=(target,source)=>{
  if(!target||!source)return;
  for(const [oldKey,keys] of [['height',['angelDistance','saintOffset']],['offset',['angelOffset','saintDistance']]]){
   if(!Object.hasOwn(source,oldKey))continue;
   for(const key of keys)target[key]=structuredClone(source[oldKey]);
  }
 };
 copyAxes(part?.params,part?.params);
 copyAxes(part?.variations,part?.variations);
 copyAxes(ranges?.common,ranges?.common);
 const adjustments=ranges?.types?.[part?.type]?.variation;
 if(adjustments){ranges.placementVariation={};copyAxes(ranges.placementVariation,adjustments);}
 return migrated;
}
export function normalizeState(raw, baseState, {recoverRanges=true}={}) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.parts)) {
    throw new Error('This is not a Titan Mask Lab JSON preset.');
  }
  if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1 || raw.schemaVersion > VERSION) {
    throw new Error('Unsupported preset version.');
  }
  if (raw.parts.length > 100) throw new Error('Preset has too many part instances (100 maximum per file).');
  if(raw.schemaVersion<10)raw=migrateCheekDistances(raw);
  if(raw.schemaVersion<12)raw=migrateHaloPosition(raw);
  const legacy = raw.schemaVersion < 5;
  const oldVariations=raw.schemaVersion<7;
  if(oldVariations)raw=splitEyeSurrounds(raw,baseState);
  else if(raw.schemaVersion<9)raw=moveEyeRings(raw);
  if(raw.schemaVersion<8)raw=mergeMouthRim(raw,baseState);
  const state = baseState ? structuredClone(baseState) : createState();
  state.schemaVersion = VERSION;
  const framing=state.framing??={min:50,max:80};
  for(const key of ['min','max'])if(Number.isFinite(raw.framing?.[key]))framing[key]=Math.max(1,Math.min(100,raw.framing[key]));
  framing.max=Math.max(framing.min,framing.max);
  Object.assign(framing,thumbnailView({...framing,...raw.framing}));
  state.mergeFrame=typeof raw.mergeFrame==='boolean' ? raw.mergeFrame : state.mergeFrame ?? true;
  state.mergeNoseBase=typeof raw.mergeNoseBase==='boolean' ? raw.mergeNoseBase : state.mergeNoseBase ?? true;
  state.colorTransitions=Object.fromEntries(['shellToFrame','shellToNose'].map(key=>
    [key,frameTransitionSettings(raw.colorTransitions?.[key] ?? state.colorTransitions?.[key])]));
  state.shellFusion=['shell','original','off'].includes(raw.shellFusion) ? raw.shellFusion : state.shellFusion;
  state.dither=normalizeDither(raw.dither);
  const hasRangeProfile = raw.schemaVersion >= 6 && Object.hasOwn(raw,'rangeProfile');
  state.rangeProfile = hasRangeProfile ? readRangeProfile(raw.rangeProfile) : state.rangeProfile ?? {};
  state.excludedChoices??={};
  if(Object.hasOwn(raw,'excludedChoices')){
    state.excludedChoices={};
    for(const group of GROUP_ORDER){
      const saved=raw.excludedChoices?.[group];
      if(!Array.isArray(saved))continue;
      const known=Object.keys(GROUPS[group].choices).filter(type=>saved.includes(type));
      if(known.length)state.excludedChoices[group]=known;
    }
  }
  state.excludedNostrilPlacements??=[];
  if(Array.isArray(raw.excludedNostrilPlacements)){
    state.excludedNostrilPlacements=Object.keys(NOSTRIL_PLACEMENTS).filter(id=>raw.excludedNostrilPlacements.includes(id));
  }
  if (typeof raw.name === 'string') state.name = raw.name.slice(0, 120);
  if (Number.isFinite(raw.seed)) state.seed = Math.trunc(raw.seed) >>> 0;
  if (Number.isFinite(raw.appearanceSeed)) state.appearanceSeed = Math.trunc(raw.appearanceSeed) >>> 0;
  else if (!baseState && raw.schemaVersion < 3 && Number.isFinite(raw.seed)) state.appearanceSeed = state.seed;
  const playback=state.playback??={enabled:true,minSeconds:5,maxSeconds:15};
  for(const key of ['minSeconds','maxSeconds']){
    if(Number.isFinite(raw.playback?.[key]))playback[key]=Math.max(1,Math.min(3600,Math.round(raw.playback[key])));
  }
  playback.maxSeconds=Math.max(playback.minSeconds,playback.maxSeconds);
  if(typeof raw.playback?.enabled==='boolean')playback.enabled=raw.playback.enabled;
  for (const key of Object.keys(state.view)) {
    if (typeof raw.view?.[key] === 'boolean') state.view[key] = raw.view[key];
  }

  // An old preset overlays the fields it actually stored. Current snapshots
  // restore the saved layer list, and new settings fall back to the current ones.
  const baseParts = state.parts;
  state.parts = [];
  const ids = new Set(), groups = new Set(), matched = new Set();
  for (const input of raw.parts) {
    if (!input || !Object.hasOwn(GROUPS, input.group) || !Object.hasOwn(GROUPS[input.group].choices, input.type)) {
      throw new Error('Unknown part or choice in preset.');
    }
    const group = input.group, id = String(input.id || group), repeatable = GROUPS[group].repeatable;
    if (ids.has(id)) throw new Error('Duplicate part ID.');
    if (!repeatable && groups.has(group)) throw new Error('Duplicate primary module: ' + group);
    ids.add(id);
    groups.add(group);
    const previous = baseParts.find(part => part.group === group && (!repeatable || part.id === id));
    if (previous) matched.add(previous);
    const part = previous ? structuredClone(previous) : createPart(group, input.type, id);
    part.id = id;
    if (part.type !== input.type) selectType(part, input.type);
    if (typeof input.enabled === 'boolean') part.enabled = input.enabled;
    if (Object.hasOwn(RANDOM_MODES, input.randomMode)) part.randomMode = input.randomMode;
    else if (raw.schemaVersion < 3 && (typeof input.locked === 'boolean' || typeof input.choiceLocked === 'boolean')) {
      part.randomMode = input.locked ? 'skip' : input.choiceLocked ? 'parameters' : 'all';
    }
    if (group === 'nostrils' && Object.hasOwn(NOSTRIL_PLACEMENTS, input.placement)) part.placement = input.placement;
    if(group==='teeth'){
      if(typeof input.gums==='boolean')part.gums=input.gums;
      if(Number.isFinite(input.gumChance))part.gumChance=Math.max(0,Math.min(100,input.gumChance));
    }
    if(group==='head'){
      part.snoutChances=readSnoutChances(input.snoutChances);
      if(['cheek','cheekbone'].includes(input.cheekType))part.cheekType=input.cheekType;
    }
    if(group==='halo')part.haloPlacement=input.haloPlacement==='above'?'above':'behind';
    if(group==='hoodDecor'&&Number.isInteger(input.placementSeed))part.placementSeed=input.placementSeed>>>0;
    if(group==='hoodDecor'&&['woven','scatter'].includes(input.distribution))part.distribution=input.distribution;
    if(group==='mouth'){
      for(const key of ['cutThrough','rimEnabled','randomizeRim']){
        if(typeof input[key]==='boolean')part[key]=input[key];
      }
    }
    // Older files stored shared and type-only values in one flat record.
    // Keep controls introduced in this version at their current values.
    const savedParams = legacy ? Object.fromEntries(Object.entries(input.params??{}).filter(([key])=>
      !['distortionStrength','distortionFrequency','zOffset','scatter'].includes(key) && !(group==='nose'&&key==='size'))) : input.params;
    part.params = patchParameters(part.params, savedParams);
    if (!legacy) part.variations = patchParameters(part.variations,input.variations);
    if(oldVariations)preserveNegativeOffsets(part.variations,input.variations);

    const memories = legacy || (group==='mouth'&&raw.schemaVersion<8) ? part.typeStates : {};
    for (const [type, saved] of Object.entries(input.typeStates ?? {})) {
      if (!Object.hasOwn(GROUPS[group].choices, type)) continue;
      const defaults=createPart(group,type);
      const fallback=part.typeStates[type]??{
        params:Object.fromEntries(Object.keys(typeDefinitions(group,type)).map(key=>[key,defaults.params[key]])),
        variations:defaults.variations,
      };
      const variations={...fallback.variations};
      if(legacy){
        // A legacy memory's absolute value becomes a delta from the imported common value.
        for(const [key,param] of Object.entries(saved??{})){
          if(!Object.hasOwn(variations,key)||!Object.hasOwn(savedParams,key)||
            !['value','min','max'].every(field=>Number.isFinite(param?.[field])))continue;
          const current=variations[key];
          if(current.min!==0||current.max!==0||current.locked)continue;
          if(param.value===part.params[key].value&&param.min===part.params[key].min&&param.max===part.params[key].max)continue;
          const common=part.params[key].value;
          variations[key]=makeParameter(param.value-common,param.min-common,param.max-common);
          variations[key].locked=param.locked===true;
        }
      }
      const local=patchParameters(fallback.variations,legacy?variations:saved?.variations);
      if(oldVariations)preserveNegativeOffsets(local,legacy?variations:saved?.variations);
      memories[type] = {params:patchParameters(fallback.params,legacy?saved:saved?.params),variations:shapeVariations(group,local)};
    }
    if(group==='head'&&raw.schemaVersion<13&&!input.params?.snoutProjection){
      // Loading an older mask over a projected jaw must restore its original face.
      part.params.snoutProjection.value=0;
      part.variations.snoutProjection.value=0;
      for(const saved of Object.values(memories)){
        if(saved.variations?.snoutProjection)saved.variations.snoutProjection.value=0;
      }
    }
    part.typeStates = memories;
    if(recoverRanges&&!hasRangeProfile)recoverPartRanges(state.rangeProfile,part,input,legacy);
    state.parts.push(part);
  }
  for (const part of baseParts) {
    if (matched.has(part) || ids.has(part.id)) continue;
    if (legacy || !groups.has(part.group)) {
      state.parts.push(part);
      if (!legacy) groups.add(part.group);
    }
  }
  if (state.parts.length > 100) throw new Error('This load would exceed the 100-part editing budget.');
  if(raw.schemaVersion<11){
    const halo=state.parts.find(p=>p.group==='halo');
    for(const key of ['angelDistance','saintOffset'])for(const range of [halo?.params[key],state.rangeProfile.halo?.common?.[key]]){
      if(range?.min===.08&&range.max===.72)range.min=-.45;
    }
  }
  if(raw.schemaVersion===13){
    const head=state.parts.find(p=>p.group==='head');
    const oldDefaults={snoutWidth:[25,100],snoutTaper:[0,95],snoutTaperStart:[5,80],snoutHook:[-25,25]};
    for(const [key,[min,max]] of Object.entries(oldDefaults)){
      const range=head?.params[key],def=JAW_PARAMETERS[key];
      if(range&&!range.locked&&!state.rangeProfile.head?.common?.[key]&&range.min===min&&range.max===max){
        range.min=def.min;range.max=def.max;
      }
    }
  }
  for(const part of state.parts)applyPartRanges(part,state.rangeProfile);
  return state;
}
const set=(state,group,type,params={},enabled=true)=>{
 const part=state.parts.find(p=>p.group===group);
 if(type&&part.type!==type){
  selectType(part,type);
  for(const [key,def] of Object.entries(GROUPS[group].choices[type].params)){
   if(Object.hasOwn(GROUPS[group].base,key))part.params[key]=defaultParameter(def);
  }
 }
 part.enabled=enabled;
 for(const [key,v] of Object.entries(params)){
  if(!part.params[key])continue;
  const param=part.params[key];
  param.value=v;param.min=Math.min(param.min,v);param.max=Math.max(param.max,v);
 }
};
export const PRESETS=[
 {id:'oracle',name:'Moon oracle',note:'Saved mask · seed 14859'},
 {id:'sun',name:'Grinning sun',note:'Saved mask · seed 17182'},
 {id:'many',name:'Many-eyed sentinel',note:'Packed eyes · perforated face'},
 {id:'hood',name:'Hooded witness',note:'Deep cowl · hanging tongue'},
 {id:'gonzo',name:'Gonzo idol',note:'Curved tube · carved grin'},
 {id:'pig',name:'Boar effigy',note:'Pig snout · tusks'},
 {id:'filter',name:'Filter cowl',note:'Round goggles · filter · flared cloth'}
];
export function preset(id,rangeProfile,excludedChoices,excludedNostrilPlacements){
 const state=builtInPreset(id);
 if(rangeProfile)state.rangeProfile=structuredClone(rangeProfile);
 if(excludedChoices)state.excludedChoices=structuredClone(excludedChoices);
 if(excludedNostrilPlacements)state.excludedNostrilPlacements=[...excludedNostrilPlacements];
 for(const part of state.parts)applyPartRanges(part,state.rangeProfile);
 return state;
}
function builtInPreset(id){
 if(id==='oracle')return normalizeState(MOON_ORACLE,createState(),{recoverRanges:false});
 if(id==='sun')return normalizeState(GRINNING_SUN);
 const s=createState();s.name=PRESETS.find(p=>p.id===id)?.name||'Moon oracle';
 if(id==='filter'){set(s,'head','cloth',{width:2.24,height:3.0,thickness:.105,frontCurve:.98,backCurve:.76,rotation:-9});set(s,'eye','circle',{size:.53,y:.56});set(s,'layout','pair',{spacing:.94});set(s,'eyeAddon','tube',{projection:.24,tiltUp:0,scale:1.04,flare:.025,wall:.06});set(s,'nose','respirator',{width:.95,length:.82,projection:.52,y:-.39,filterSize:.37,filterSpacing:0,bulge:.32});set(s,'mouth',null,{},false);s.parts.find(part=>part.group==='mouth').rimEnabled=false;set(s,'teeth',null,{},false);set(s,'frame',null,{},false);set(s,'back','hood',{width:2.67,length:3.91,opening:.96,point:.06,folds:.09,flare:.51});}
 if(id==='many'){set(s,'head','almond',{width:2.5,height:3.7});set(s,'eye','circle',{size:.15,y:.55});set(s,'layout','many',{width:1.72,height:1.45,cornerRadius:.3,margin:.095});set(s,'eyeAddon','rim',{thickness:.022});set(s,'nose','blade',{width:.15,length:.65});set(s,'mouth','round',{width:.54,height:.6,y:-1.1});set(s,'teeth',null,{},false);set(s,'frame','horns',{length:.7});set(s,'back','dreads',{count:24,length:4.7});}
 if(id==='hood'){set(s,'head','shield',{width:2.25,height:3.3});set(s,'eye','slit',{size:.22,aspect:3,y:.52});set(s,'nose','reference',{width:.33,length:.85,projection:.6});set(s,'nostrils','oval',{size:.07},true);set(s,'mouth','gape',{width:.9,height:.8,y:-.88});set(s,'teeth','solid',{density:6,length:.12});set(s,'tongue','round',{length:1.2,width:.34,curl:.6},true);set(s,'frame',null,{},false);set(s,'back','hood',{width:2.9,length:4.05,point:.18,folds:.1});}
 if(id==='gonzo'){set(s,'head','rectangle',{roundness:.35,width:2.6,height:3.2});set(s,'eye','circle',{size:.39,y:.62});set(s,'nose','gonzo',{width:.36,length:.9,projection:1.4,curve:.55});set(s,'nostrils',null,{},false);set(s,'mouth','grin',{width:1.6,height:.55,y:-1.05});set(s,'teeth','carved',{density:7,depth:.07,abstraction:.65});set(s,'toothShape','roundedSquare');set(s,'frame','crown',{tiers:3});set(s,'back','wig');}
 if(id==='pig'){set(s,'head','skull',{width:2.75,height:3.45});set(s,'eye','diamond',{size:.38,rotation:-12});set(s,'nose','pig',{width:.65,length:.43,projection:.7,y:-.05});set(s,'nostrils','oval',{size:.12,spacing:.26,flare:.04},true);s.parts.find(part=>part.group==='nostrils').placement='front';set(s,'mouth','grin',{width:1.35,height:.65,y:-1});set(s,'teeth','solid',{density:5,length:.18});set(s,'toothShape','sharp');set(s,'frame','horns',{length:.9,spread:.85});set(s,'back','mane',{width:3.3,length:4.3});set(s,'attachments','tusks',{length:.7,y:-.65},true);}
 return s;
}
