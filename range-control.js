export function cleanNumber(value,f){
 return +Math.min(f.max,Math.max(f.min,Math.round(value/f.step)*f.step)).toFixed(4);
}
export function rollRange(p,field,rng){
 if(p.locked||p.min===p.max)return;
 const steps=Math.round((p.max-p.min)/field.step);
 p.value=cleanNumber(p.min+Math.floor(rng()*(steps+1))*field.step,field);
}

export function addRangeControl(parent,f,getParam,changeParam,remember){
  const row=document.createElement('div');row.className='parameter';
  const heading=document.createElement('div');heading.className='param-title';
  const title=document.createElement('span');title.className='param-label';title.textContent=f.label;
  const wrap=document.createElement('div');wrap.className='param-value-wrap';
  const entry=()=>document.createElement(f.options?'select':'input');
  const value=entry(),lock=document.createElement('input'),unit=document.createElement('span');
  unit.textContent=f.unit;unit.className='param-unit';lock.type='checkbox';lock.title='Lock '+f.label;lock.setAttribute('aria-label',lock.title);
  wrap.append(value,unit,lock);heading.append(title,wrap);
  const slider=document.createElement('input');slider.type='range';slider.step=f.step;slider.setAttribute('aria-label',f.label);
  const bounds=document.createElement('div');bounds.className='param-bounds';
  const min=entry(),max=entry();
  for(const [label,c] of [['MIN',min],['MAX',max]]){
   const el=document.createElement('label');el.append(label,c);bounds.append(el);
  }
  const roll=document.createElement('button');roll.textContent='⤨';roll.className='param-random';roll.setAttribute('aria-label','Randomise '+f.label);bounds.append(roll);
  row.append(heading,slider,bounds);parent.append(row);
  lock.onchange=()=>changeParam(p=>{p.locked=lock.checked;});
  roll.onclick=()=>changeParam(p=>rollRange(p,f,Math.random),{randomised:true});
  let recorded=false;
  function change(fn){if(!recorded){remember();recorded=true;}changeParam(fn,{undo:false});}
  slider.oninput=()=>change(p=>{p.value=cleanNumber(Number(slider.value),f);});
  slider.onchange=slider.onblur=()=>{recorded=false;};
  for(const [type,c] of [['value',value],['minimum',min],['maximum',max]]){
   if(f.options)f.options.forEach((name,index)=>c.add(new Option(name,index)));
   else {c.type='number';c.min=f.min;c.max=f.max;c.step=f.step;}c.setAttribute('aria-label',f.label+' '+type);
   const commit=()=>{
    const input=f.options?Number(c.value):c.valueAsNumber;if(!Number.isFinite(input))return;
    const v=cleanNumber(input,f),p=getParam();
    if(type==='minimum'&&v>p.max||type==='maximum'&&v<p.min)return;
    const k=type==='minimum'?'min':type==='maximum'?'max':'value';
    if(v===p[k])return;
    change(p=>{
     if(k==='value'&&p.min===p.max){p.min=p.max=v;}
     p[k]=v;p.value=Math.min(p.max,Math.max(p.min,p.value));
    });
   };
   c.onchange=commit;c.onkeydown=e=>{if(e.key==='Enter'){commit();c.blur();}};
   c.onblur=()=>{commit();recorded=false;c.value=getParam()[type==='minimum'?'min':type==='maximum'?'max':'value'];};
  }
  return ()=>{
   const p=getParam();row.hidden=!p;if(!p)return;
   for(const [c,k] of [[value,'value'],[min,'min'],[max,'max']])if(document.activeElement!==c)c.value=p[k];
   if(f.options)slider.setAttribute('aria-valuetext',f.options[p.value]);
   slider.min=p.min;slider.max=p.max;slider.value=p.value;slider.disabled=p.min===p.max;
   slider.style.setProperty('--progress',100*(p.value-p.min)/(p.max-p.min||1)+'%');
   lock.checked=p.locked;roll.disabled=p.locked||p.min===p.max;
  };
}
