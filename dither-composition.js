// Convert OKLCH to sRGB, reducing chroma until the colour fits the display gamut.
function linearRGB(L,C,h){
 const a=C*Math.cos(h*Math.PI/180),b=C*Math.sin(h*Math.PI/180);
 const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
 return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s];
}
export function ink(L,C,h){
 let rgb=linearRGB(L,C,h);
 while(rgb.some(v=>v<0||v>1)){C*=.9;rgb=linearRGB(L,C,h);}
 return '#'+rgb.map(v=>Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)).toString(16).padStart(2,'0')).join('');
}
// Read the actual displayed ink, including manually edited and locked shell colours.
function readInk(hex){
 const [r,g,b]=hex.slice(1).match(/../g).map(pair=>{
  const n=parseInt(pair,16)/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
 });
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
 const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
 const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 const a=1.9779984951*l-2.428592205*m+.4505937099*s;
 const blue=.0259040371*l+.7827717662*m-.808675766*s;
 return {L:.2104542553*l+.793617785*m-.0040720468*s,C:Math.hypot(a,blue),h:Math.atan2(blue,a)*180/Math.PI};
}
export function neighborInk(shell,target=shell,direction=-1){
 const from=readInk(shell),to=readInk(target);
 const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
 const delta=(to.h-from.h+540)%360-180;
 const hue=from.h+(to.C<.006?0:limit(delta,-28,28));
 const chroma=limit(to.C,from.C*.75,from.C*1.15);
 const diff=to.L-from.L;
 let step=(Math.abs(diff)<.015?direction:Math.sign(diff))*limit(Math.abs(diff),.065,.105);
 if(from.L+step<.025||from.L+step>.975)step=-step;
 return ink(limit(from.L+step,.015,.985),chroma,hue);
}
const between=(rng,low,high)=>low+(high-low)*rng();
function setFree(d,obj,path,key,value){if(!d.locks.includes(path?path+'.'+key:key))obj[key]=value;}
export function composeView(d,rng){
 setFree(d,d.view,'view','yaw',Math.round(between(rng,-50,50)));
 setFree(d,d.view,'view','pitch',Math.round(between(rng,-16,24)));
}
export function composeBackground(d,rng){
 const background=ink(between(rng,.13,.21),.024,d.palette.hue+20);
 setFree(d,d.output,'output','background',background);
}

// Alpha carries a material ID in the scoring target only. Compare the silhouette
// to the actual backdrop and the accent to adjacent materials in the final inks.
export function measureThumbnail(pixels,w,h,accentIds,secondaryIds=[]){
 let area=0,edges=0,separation=0,bright=0;
 const accents=new Map(accentIds.map(id=>[id,{area:0,edges:0,contrast:0}]));
 const perceptualGap=(r,g,b)=>Math.sqrt(.2126*r*r+.7152*g*g+.0722*b*b);
 const histogram=new Uint32Array(16);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,id=pixels[i+3];
  if(!id)continue;
  area++;
  const luma=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
  if(luma>180)bright++;
  const part=accents.get(id);if(part)part.area++;
  histogram[Math.min(15,Math.floor(luma/16))]++;
  for(const delta of [-4,4,-4*w,4*w]){
   const j=i+delta;
   if(j<0||j>=pixels.length||(delta===-4&&x===0)||(delta===4&&x===w-1))continue;
   const other=pixels[j+3];
   if(other===id)continue;
   const r=pixels[i]-pixels[j],g=pixels[i+1]-pixels[j+1],b=pixels[i+2]-pixels[j+2];
   const contrast=Math.min(1,perceptualGap(r,g,b)/85);
   if(!other){edges++;separation+=contrast;}
   else if(part){
    // Average across the boundary to reduce single-pixel dither noise.
    const a=i-delta,beyond=j+delta,horizontal=Math.abs(delta)===4;
    const interior=!horizontal||(delta===4?x>0&&x<w-2:x>1&&x<w-1);
    const near=interior&&pixels[a+3]===id?a:i,far=interior&&pixels[beyond+3]===other?beyond:j;
    const gap=perceptualGap((r+pixels[near]-pixels[far])/2,(g+pixels[near+1]-pixels[far+1])/2,(b+pixels[near+2]-pixels[far+2])/2);
    part.edges++;part.contrast+=gap;
   }
  }
 }
 if(!area)return {score:-1,readable:0,brightFraction:0,gaps:[],families:0};
 let entropy=0;
 for(const n of histogram)if(n){const p=n/area;entropy-=p*Math.log2(p);}
 const parts=[...accents].filter(([,p])=>p.area>=Math.max(4,area*.0015)&&p.edges>=4)
  .map(([id,p])=>({gap:p.contrast/p.edges,secondary:secondaryIds.includes(id)}));
 const gaps=parts.map(p=>p.gap).sort((a,b)=>b-a);
 const distinct=parts.filter(p=>p.gap>=30),readable=distinct.length,families=new Set(distinct.map(p=>p.secondary)).size;
 const second=Math.min(1,(gaps[1]||0)/75);
 const brightFraction=bright/area;
 const score=.35*separation/Math.max(1,edges)+.20*Math.min(1,entropy/3)+.25*Math.min(1,(gaps[0]||0)/75)+
  .40*second+.50*Math.min(2,readable)+.30*families-Math.max(0,brightFraction-.5);
 return {score,readable,brightFraction,gaps,families};
}
