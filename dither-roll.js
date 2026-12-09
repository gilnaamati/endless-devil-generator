import {randomizeDither} from './dither-settings.js';
import {chooseDitherSet} from './dither-sets.js';
import {rollPalette,rollAnchor,applyPalette,schemeAt,ACCENTS} from './palette.js';

// Keep the chosen lighting and dither setup throughout the palette trials.
export function rollAppearance(dither,groups,rng,visible,viewer){
 const base=structuredClone(dither);let winner;
 if(groups.includes('lights'))randomizeDither(base,['lights'],rng);
 if(groups.includes('lab')){rollPalette(base,rng,visible);chooseDitherSet(base,rng);}
 const remaining=groups.filter(g=>g!=='lights');
 const compare=base.rollMode==='composed'&&viewer?.root&&groups.includes('lab');
 let best=-Infinity,foundBothFamilies=false;
 const alternatives=compare?base.palette.sets.map((set,index)=>({set,index})).filter(({set,index})=>
  index!==base.palette.selected&&set.approved&&visible.filter(k=>ACCENTS.includes(set.parts[k]?.role)).length>=2):[];
 // If the initial assignment cannot produce both accents in this view, try other approved assignments.
 for(let i=0;i<(compare?8+alternatives.length:1);i++){
  const candidate=structuredClone(base);
  if(i>=8){candidate.palette.selected=alternatives[i-8].index;applyPalette(candidate);}
  if(compare&&i>0&&schemeAt(candidate.palette).approved){rollAnchor(candidate.palette,rng);applyPalette(candidate);}
  if(!groups.includes('view')&&viewer)candidate.view=viewer.getAngles();
  randomizeDither(candidate,remaining,rng,visible,true,true);
  const quality=compare?viewer.ditherRenderer.assess(candidate,viewer):null;
  const hasPair=quality?.readable>=2,bothFamilies=quality?.families===2;
  const score=(quality?.score??0)+(hasPair?3:0)+(bothFamilies?1:0);
  if(bothFamilies)foundBothFamilies=true;
  if(!groups.includes('view'))candidate.view={...base.view};
  if(score>best){best=score;winner=candidate;}
  if(i>=3&&foundBothFamilies)break;
 }
 return winner;
}
