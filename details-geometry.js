import * as THREE from './vendor/three.module.js';

/** Optional details use the same curved surface, budgets and part metadata as the face. */
export function addDetails(ctx){
 const {all,value,positive,clamp,radians,rotate2,smoothContour,polygon,ellipsePoints,roundedRect,makeContour,material,stars,add,plate,patch,ring,sphere,tube,boundedCount,p2world,surface,hw,hh,seed}=ctx;
 const TAU=Math.PI*2;
 for(const part of all('surface')){
  const s=positive(value(part,'scale',1)),x=value(part,'x',0),y=value(part,'y',0),rotation=radians(part),projection=value(part,'projection',.035),mat=material('surface'),depth=value(part,'depth',.035);
  const count=boundedCount(part,'count',8,250);
  const pos=(xx,yy,z=.025)=>p2world(new THREE.Vector2(xx*s,yy*s),x,y,z+projection,rotation);
  const line=(points,r=.012,end=r,m=mat,name='Surface_Line')=>tube(part,points.map(p=>pos(p[0],p[1],p[2]??.025)),positive(r*s),positive(end*s),m,name);
  const scaled=points=>points.map(p=>p.clone().multiplyScalar(s));
  if(part.type==='ridge'){
   const span=value(part,'span',1.4),w=positive(value(part,'width',.12)),t=value(part,'taper',.25);
   plate(scaled(polygon([[-span/2,.7],[span/2,.7],[span/2,.55],[w/2,.57],[w*(1-t)/2,-.6],[-w*(1-t)/2,-.6],[-w/2,.57],[-span/2,.55]])),part,x,y,.016+projection,Math.max(.006,Math.abs(projection)),projection<0?material('surface','dark'):mat,'Central_Ridge',rotation,.01);
  }else if(part.type==='cheeks'){
   const spacing=value(part,'spacing',1.35),bulge=value(part,'bulge',.12),sharp=value(part,'sharpness',.7),hollow=value(part,'hollow',.04);
   for(const side of[-1,1]){const c=rotate2(new THREE.Vector2(side*spacing*.5*s,-.1*s),rotation),points=scaled(polygon([[-.25,.25],[.25,.15],[.17,-.28],[-.2,-.17]]));plate(points,part,x+c.x,y+c.y,.015+projection,positive(bulge+Math.abs(projection)),mat,'Cheek_Plane',rotation,Math.max(0,1-sharp)*.05*s);if(hollow>0)patch({points:points.map(p=>p.clone().multiplyScalar(Math.min(.92,.3+hollow*2)))},part,x+c.x,y+c.y,.022+projection+Math.abs(bulge)+hollow*.1,rotation,material('surface','dark'),'Cheek_Hollow');}
  }else if(part.type==='dots'){
   const size=positive(value(part,'size',.035)),spacing=positive(value(part,'spacing',.18)),columns=Math.max(1,Math.ceil(Math.sqrt(count))),relief=value(part,'relief',-.015);
   for(let i=0;i<count;i++){const q=pos((i%columns-(columns-1)/2)*spacing,(Math.floor(i/columns)-(Math.ceil(count/columns)-1)/2)*spacing);if(relief<0){patch(makeContour('circle',size*2*s,size*2*s),part,q.x,q.y,.03+projection+Math.abs(relief)*.025,rotation,stars,'Surface_Perforation');ring(ellipsePoints(size*2*s,size*2*s),part,q.x,q.y,.032+projection,size*.1*s,Math.max(.003,Math.abs(relief)*.2),1,0,material('surface','dark'),rotation,'Perforation_Edge');}else sphere(part,q.x,q.y,q.z,size*s,size*s,Math.max(.003,size*.2+relief)*s,mat,'Surface_Stud');}
  }else if(part.type==='rings'){
   const spacing=positive(value(part,'spacing',.16)),thickness=positive(value(part,'thickness',.025)),stretch=positive(value(part,'stretch',1.4));
   for(let i=0;i<count;i++)ring(ellipsePoints((.32+i*spacing*2)*s*stretch,(.32+i*spacing*2)*s),part,x,y,.025+projection,thickness*s,Math.max(.006,Math.abs(projection)*.5),1,0,mat,rotation,'Concentric_Surface_Ring');
  }else if(part.type==='panels'){
   const columns=Math.max(1,Math.ceil(Math.sqrt(count))),sz=.4*s,border=positive(value(part,'border',.025)),relief=value(part,'relief',.02),angle=radians(part,'angle',35);
   for(let i=0;i<count;i++){const q=rotate2(new THREE.Vector2((i%columns-(columns-1)/2)*sz*1.1,(Math.floor(i/columns)-(Math.ceil(count/columns)-1)/2)*sz*1.1),rotation),points=polygon([[-sz/2,-sz/2],[sz/2,-sz/2],[sz/2,sz/2]]),m=relief<0?material('surface','dark'):i%2?material('surface','light'):mat;plate(points,part,x+q.x,y+q.y,.02+projection,Math.max(.004,Math.abs(relief)),m,'Surface_Inlay',rotation+angle,.002);ring(points,part,x+q.x,y+q.y,.025+projection+Math.abs(relief),border*s,.009,.1,0,material('surface','dark'),rotation+angle,'Inlay_Border');}
  }else if(part.type==='cracks'){
   const width=positive(value(part,'width',.018)),branches=boundedCount(part,'branches',2,12),chip=positive(value(part,'chip',.08));
   for(let i=0;i<count;i++){const cx=Math.sin(i*17.53+seed)*hw*.32,cy=Math.cos(i*11.37+seed)*hh*.27,points=[];for(let j=0;j<=8;j++)points.push([cx+Math.sin(j*2.7+i)*.07,cy+(j/8-.5)*.8]);line(points,width/2,width*.2,material('surface','dark'),'Surface_Crack');for(let j=0;j<branches;j++){const k=1+Math.floor((j+1)/(branches+1)*6),q=points[k],side=j%2?1:-1;line([q,[q[0]+side*chip*1.8,q[1]+chip],[q[0]+side*chip*2.5,q[1]+chip*1.7]],width*.35,width*.12,material('surface','dark'),'Crack_Branch');}const q=points[4],at=pos(q[0],q[1]);patch({points:scaled(polygon([[-chip*.5,0],[chip*.45,chip*.8],[chip*.25,-chip*.4]]))},part,at.x,at.y,.027+projection,rotation,material('surface','dark'),'Surface_Chip');}
  }else if(part.type==='grain'){
   const wave=value(part,'wave',.1),knot=positive(value(part,'knot',.13)),spacing=hw*.75/Math.max(1,count),thick=Math.max(.002,Math.abs(depth)*.18);
   for(let i=0;i<count;i++){const off=(i-(count-1)/2)*spacing,points=[];for(let j=0;j<=40;j++){const yy=(j/40-.5)*hh*.8,repel=Math.exp(-(((yy-.1)/Math.max(.001,knot*2))**2))*Math.sign(off||1)*knot*.8;points.push([off+Math.sin(j/40*TAU*1.3+i*.3)*wave+repel,yy,.026+Math.abs(depth)*.1]);}line(points,thick,thick,material('surface','dark'),'Fibrous_Grain');}const c=pos(0,.1);ring(ellipsePoints(knot*s,knot*1.7*s),part,c.x,c.y,.028+projection,thick*s,Math.max(.003,Math.abs(depth)*.12),1,0,material('surface','dark'),rotation,'Grain_Knot');
  }else{
   const spacing=value(part,'spacing',.15),width=positive(value(part,'width',part.type==='bands'?.04:.008+Math.abs(depth)*.15)),curve=value(part,'curve',.15);
   for(let i=0;i<count;i++){const off=(i-(count-1)/2)*spacing,points=[];for(let j=0;j<=32;j++){const t=j/32;let xx=(t-.5)*hw*.7,yy=off+curve*Math.sin(t*Math.PI);if(part.type==='grooves')[xx,yy]=[off+curve*Math.sin(t*Math.PI),(t-.5)*hh*.75];points.push([xx,yy,.028+Math.abs(depth)*.15]);}line(points,width*.5,width*.5,projection<0?material('surface','dark'):mat,'Surface_'+part.type);}
  }
 }
 for(const part of all('attachments')){
  const s=positive(value(part,'scale',1)),x=value(part,'x',0),y=value(part,'y',0),projection=value(part,'projection',.15),rotation=radians(part),mat=material('attachments'),w=positive(value(part,'width',.25))*s,length=positive(value(part,'length',.6))*s;
  const spread=value(part,'spacing',part.type==='tufts'?hw*.25:hw*1.02),sides=value(part,'paired',1)>.5?[-1,1]:[0];
  for(const side of sides){
   const anchor=rotate2(new THREE.Vector2(side*spread*.5,0),rotation),ax=x+anchor.x,ay=y+anchor.y;
   const pos=(xx,yy,z=0)=>{const q=rotate2(new THREE.Vector2(xx,yy),rotation);return new THREE.Vector3(ax+q.x,ay+q.y,surface(ax+q.x,ay+q.y)+projection+z);};
   const line=(points,r=.012,end=r,name='Attachment_Line')=>tube(part,points.map(p=>pos(...p)),positive(r),positive(end),mat,name);
   if(part.type==='ears'){
    const roundness=value(part,'roundness',.4),angle=radians(part,'angle',25),sign=side||1,raw=polygon([[-w*.3,-length*.5],[w*.5,-length*.15],[w*.4,length*.5],[-w*.5,length*.2]]).map(p=>new THREE.Vector2(p.x*sign,p.y)),contour=roundness>0?smoothContour(raw,Math.max(12,Math.round(16+roundness*64))):raw;
    plate(contour.map(p=>new THREE.Vector2(p.x*(1+roundness*.15),p.y*(1-roundness*.15))),part,ax,ay,projection,.06*s,mat,'Ear',rotation+sign*angle,Math.min(w,length)*roundness*.08);
   }else if(part.type==='rings'){
    const hole=value(part,'hole',.7),d=positive(value(part,'diameter',.35))*s,th=positive(value(part,'thickness',.06))*s,n=boundedCount(part,'count',2,60);
    for(let i=0;i<n;i++){const q=pos(0,-i*d*.95);if(hole>.01){const outer=d*.5,inner=outer*clamp(hole,0,.98),minor=(outer-inner)*.5,mesh=add(new THREE.TorusGeometry((outer+inner)*.5,Math.max(.0005,minor),8,28),mat,part,'Attachment_Ring',q);if(mesh){mesh.rotation.z=rotation;mesh.scale.z=th/(2*Math.max(.0005,minor));}}else sphere(part,q.x,q.y,q.z,d*.5,d*.5,th*.5,mat,'Attachment_Disc');}
   }else if(part.type==='tusks'){
    const curve=value(part,'curve',.4),taper=value(part,'taper',.95),sign=side||1;line([[0,0],[sign*length*curve,-length*.45,.1],[-sign*length*curve*.4,-length,.3]],w*.35,Math.max(.001,w*.35*(1-taper)),'Attachment_Tusk');
   }else if(part.type==='tufts'){
    const n=boundedCount(part,'count',12,60),fan=value(part,'spread',.25)*s,curl=value(part,'curl',.4),thick=positive(value(part,'thickness',.035))*s,sign=side||1;
    for(let i=0;i<n;i++){const f=i/(n-1||1);line([[0,0],[sign*length*.5,-fan*f,.04],[sign*length,fan*(f-.5)+curl*length*.6],[sign*length*(1-curl*.35),fan*(f-.5)+curl*length,.02]],thick*.5,thick*.08,'Hair_Tuft');}
   }else if(part.type==='chains'){
    const n=boundedCount(part,'count',8,70),size=positive(value(part,'size',.15))*s,width=positive(value(part,'width',.025))*s,sag=value(part,'sag',.2)*s;
    for(let i=0;i<n;i++){const f=i/Math.max(1,n-1),q=pos(Math.sin(f*Math.PI)*sag*(side||1),-i*size*.85),mesh=add(new THREE.TorusGeometry(size*.45,width,7,18),mat,part,'Chain_Link',q);if(mesh){mesh.scale.y=1.3;mesh.rotation.z=rotation;if(i%2)mesh.rotation.y=Math.PI/2;}}
   }else if(part.type==='beads'){
    const n=boundedCount(part,'count',15,100),spacing=positive(value(part,'spacing',.15))*s,taper=value(part,'taper',.3);
    for(let i=0;i<n;i++){const xx=(i-(n-1)/2)*spacing;line([[xx,0],[xx,-length*.24]],.008*s,.008*s,'Fringe_Cord');line([[xx,-length*.24],[xx,-length*.6],[xx,-length]],Math.min(spacing*.26,.08*s),Math.max(.001,Math.min(spacing*.26,.08*s)*(1-taper)),'Fringe_Bead');}
   }else if(part.type==='lacing'){
    const n=boundedCount(part,'count',8,60),spacing=positive(value(part,'spacing',.16))*s,thick=positive(value(part,'thickness',.025))*s,slack=value(part,'slack',.1)*s;
    for(let i=0;i<n;i++){const yy=-i*spacing;line([[-w*.5,yy],[0,yy-spacing*.5-slack,slack],[w*.5,yy-spacing]],thick*.5,thick*.5,'Lace');line([[w*.5,yy],[0,yy-spacing*.5+slack,slack],[-w*.5,yy-spacing]],thick*.5,thick*.5,'Lace');}
   }else if(part.type==='plates'){
    const h=positive(value(part,'height',.6))*s,r=value(part,'roundness',.1);plate(roundedRect(w,h,Math.min(w,h)*clamp(r,0,1)*.5),part,ax,ay,projection,.06*s,mat,'Attachment_Cheek_Plate',rotation,.012*s);
   }else if(part.type==='tassels'){
    const bundles=boundedCount(part,'count',8,40),n=boundedCount(part,'strands',6,35),fan=value(part,'spread',.15)*s,curl=value(part,'curl',.12)*s;
    for(let b=0;b<bundles;b++){const bx=(b-(bundles-1)/2)*.14*s;for(let i=0;i<n;i++){const off=(i/(n-1||1)-.5)*fan;line([[bx,0],[bx+off-curl,-length*.5,.03],[bx+off*1.6+curl,-length]],.008*s,.003*s,'Tassel_Strand');}}
   }
  }
 }
}
