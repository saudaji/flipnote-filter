'use strict';
const Tiras=(()=>{
  const kinds=['pal','font','effect','motion'],names={pal:'Paleta',font:'Letra',effect:'Efecto',motion:'Movimiento'};
  const counts={pal:8,font:Dibujo.fonts.length,effect:Dibujo.effects.length,motion:Dibujo.motion.length};
  const desktop=matchMedia('(min-width:821px)');
  const vertical=new URLSearchParams(location.search).get('categorias')==='gesto';
  let samples=[],lastDesk=null,renderedMode='',expanded=false,cacheStamp='',formats=new Map();
  const make=(tag,cls)=>{const el=document.createElement(tag);el.className=cls;return el;};
  const label=(k,i,d)=>k==='pal'?(d.photoMeta?'Tinta '+(i+1):D.palettes[i][0]):k==='font'?D.fonts[i][0]:k==='effect'?D.effects[i]:D.motion[i];
  function lockIcon(held){return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="'+(held?'M8 10V7a4 4 0 0 1 8 0v3':'M8 10V7a4 4 0 0 1 7.5-2')+'"/></svg>';}
  function lock(k){
    let b=btn('',()=>{checkpoint();state.doc.locks[k]=!state.doc.locks[k];refresh();saved();},'Fijar '+names[k]);b.className='lock';b.dataset.lock=k;return b;
  }
  // (en el teléfono la categoría abierta es un panel de la tira de la pieza: deslizar la pista arriba o abajo pasa a otra)
  function category(k){
    if(!kinds.includes(k))return;mode=k;panel=desktop.matches?'':'pieza:'+k;drawRail();saved();
  }
  // (elegir una paleta de la tira vuelve a las predeterminadas: la propia queda en el deshacer)
  function change(k,i,take=true){
    const propia=k==='pal'&&!!state.doc.paleta;
    if(state.doc.style[k]===i&&!propia)return;
    if(take)checkpoint();state.doc.style[k]=i;if(propia)delete state.doc.paleta;state.uiCategory=k;editorDirty=true;refresh();saved();info();
  }
  // La tecla COLOR, primera de la tira de paletas: abre el color libre (sus franjas son la paleta de la pieza).
  function colorTile(){
    const tile=desktop.matches?btn('',()=>Colores.abre(),'Color libre'):make('span','');tile.className='style-tile color-tile';tile.dataset.color='1';
    const franjas=make('i','franjas');for(let j=0;j<5;j++)franjas.append(make('b',''));
    const name=make('span','');name.textContent='＋ COLOR';tile.append(franjas,name);return tile;
  }
  function track(k){
    const t=make('div','style-track');t.dataset.track=k;t.setAttribute('aria-label',names[k]);const nodes=[];
    if(k==='pal')t.append(colorTile());
    for(let i=0;i<counts[k];i++){
      const tile=desktop.matches?btn('',()=>change(k,i),label(k,i,state.doc)):make('span','');tile.className='style-tile';tile.dataset.style=k;tile.dataset.value=i;
      const c=make('canvas','');c.width=180;c.height=100;
      const name=make('span','');name.textContent=label(k,i,state.doc);tile.append(c,name);t.append(tile);nodes.push(tile);samples.push({c,k,i});
    }
    if(!desktop.matches)slider(t,names[k],counts[k],()=>state.doc.style[k],i=>change(k,i));
    let drag=null,suppress=false;
    t.onpointerdown=e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,s:t.scrollLeft,i:state.doc.style[k],saved:false,axis:'',id:e.pointerId};suppress=false;};
    t.onpointermove=e=>{
      if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.axis&&Math.max(Math.abs(dx),Math.abs(dy))>7){drag.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';t.setPointerCapture(e.pointerId);suppress=true;}
      if(drag.axis!=='x')return;
      const width=nodes[0].getBoundingClientRect().width+5;
      const i=D.clamp(drag.i-Math.round(dx/Math.max(28,width*.64)),0,counts[k]-1);
      t.scrollLeft=drag.s-dx;
      if(state.doc.style[k]!==i){if(!drag.saved){checkpoint();drag.saved=true;}change(k,i,false);}
    };
    t.onpointerup=e=>{if(!drag)return;let dy=e.clientY-drag.y;
      if(!desktop.matches&&drag.axis==='y'&&Math.abs(dy)>26)category(kinds[D.wrap(kinds.indexOf(k)+(dy<0?1:-1),4)]);
      else if(!desktop.matches&&!drag.axis){const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-style],[data-color]');if(hit&&t.contains(hit)){if(hit.dataset.color)Colores.abre();else change(k,+hit.dataset.value);}}
      drag=null;
    };
    t.onpointercancel=()=>{drag=null;};t.addEventListener('click',e=>{if(suppress){e.preventDefault();e.stopImmediatePropagation();suppress=false;}},true);
    t.addEventListener('wheel',e=>{if(t.scrollWidth>t.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();t.scrollLeft+=e.deltaY;}},{passive:false});
    return t;
  }
  function formatList(big=false){
    const box=make('section','format-box');
    const heading=make('div','row-head');const h=make('strong','');h.textContent='Juego de formatos';heading.append(h);box.append(heading);
    const list=make('div','format-list');box.append(list);
    const range=!big&&!desktop.matches;
    for(let i=0;i<(desktop.matches?5:4);i++){
      const f=D.formats[i],b=range?make('span',''):btn('',()=>selectFormat(i),'Abrir '+f[0]);b.dataset.format=i;b.className='format';
      const c=make('canvas','');c.width=Math.round(100*Math.min(1,f[2]));c.height=Math.round(c.width/f[2]);
      const text=make('b','');text.textContent=i===4?'Avatar':f[1];b.append(c,text);list.append(b);samples.push({c,k:'format',i});
    }
    if(range)scale(list,'Formato',4,()=>state.doc.format,i=>i===state.doc.format?toggle():selectFormat(i),toggle);
    return box;
  }
  // Una escala tiene un solo foco. Se puede recorrer por arrastre, por posición o con las flechas.
  function slider(el,name,count,get,apply){
    el.tabIndex=0;el.setAttribute('role','slider');el.setAttribute('aria-label',name);el.setAttribute('aria-valuemin','0');el.setAttribute('aria-valuemax',count-1);el.setAttribute('aria-valuenow',get());
    el.onkeydown=e=>{const direction={ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1}[e.key];
      if(!direction&&e.key!=='Home'&&e.key!=='End')return;
      e.preventDefault();e.stopPropagation();apply(e.key==='Home'?0:e.key==='End'?count-1:D.clamp(get()+direction,0,count-1));};
  }
  function consumeFollowupClick(){
    // Al reemplazar la tira, el toque terminado puede producir un clic sobre la nueva hoja.
    const abort=new AbortController(),opts={capture:true,signal:abort.signal};
    document.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();abort.abort();},opts);
    document.addEventListener('pointerdown',()=>abort.abort(),opts);setTimeout(()=>abort.abort(),750);
  }
  function scale(el,name,count,get,apply,hold){
    slider(el,name,count,get,apply);let start=null,timer=null,held=false;
    const index=e=>{const r=el.getBoundingClientRect();return D.clamp(Math.floor((e.clientX-r.left)*count/r.width),0,count-1);};
    el.onpointerdown=e=>{
      if(e.button!==0)return;start={x:e.clientX,y:e.clientY};held=false;el.setPointerCapture(e.pointerId);
      timer=setTimeout(()=>{if(!start)return;held=true;consumeFollowupClick();hold(index(e));},460);
    };
    el.onpointermove=e=>{if(!start)return;const i=index(e);if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>6){
      clearTimeout(timer);for(const [n,tick] of [...el.children].entries())tick.classList.toggle('hover-stop',n===i);
    }};
    el.onpointerup=e=>{if(!start)return;clearTimeout(timer);start=null;for(const tick of el.children)tick.classList.remove('hover-stop');if(!held){consumeFollowupClick();apply(index(e));}};
    el.onpointercancel=()=>{clearTimeout(timer);start=null;};
    el.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();hold(get());}});
    el.oncontextmenu=e=>e.preventDefault();
  }
  function selectFormat(i){
    if(i!==state.doc.format){
      checkpoint();state.doc.format=i;D.arrange(state.doc);editorDirty=true;
    }
    expanded=false;state.sheet=false;if(panel==='pieza:format'||panel==='')panel='';drawRail();resizeArt();info();saved();
  }
  function toggle(){expanded=!expanded;state.sheet=expanded;panel='';drawRail();saved();}
  function layout(){
    if(!state.doc)return;
    mode=kinds.includes(mode)?mode:'pal';document.body.dataset.category=mode;
    samples=[];cacheStamp='';formats.clear();
    const desk=$('desktopStrips'),mob=$('mobileTools');desk.replaceChildren();mob.replaceChildren();
    $('deskFormats').replaceChildren();$('bigFormats')?.remove();
    expanded=!!state.sheet&&desktop.matches;document.body.classList.toggle('sheet-open',expanded&&!panel);const wide=desktop.matches;
    // Teléfono: solo la pista de la categoría que se abrió en la tira de la pieza (PALETA, LETRA, EFECTO,
    // MOVIMIENTO) o la lista de formatos; con su candado (FIJAR: OTRA no la cambia) al principio.
    const abierta=!wide&&panel.startsWith('pieza:')?panel.slice(6):'';
    if(kinds.includes(abierta)){
      mode=abierta;document.body.dataset.category=mode;
      const fila=make('div','pista');if(abierta!=='motion')fila.append(lock(abierta));fila.append(track(abierta));mob.append(fila);
    }else if(abierta==='format')mob.append(formatList(true));
    const plantilla=state.doc.objects.some(o=>o.role);   // (sin capas de plantilla, letra, efecto y movimiento de la pieza no tienen a quién)
    if(wide)for(const k of kinds){
      if(k!=='pal'&&!plantilla)continue;
      const row=make('section','strip-row'),head=make('div','strip-head'),h=make('strong','');h.textContent=names[k];head.append(h);
      if(k!=='motion')head.append(lock(k));row.append(head,track(k));desk.append(row);
    }
    // (los formatos ya no van aquí: la tecla de la barra los abre, en el teléfono y en la compu)
    if(expanded&&!panel){
      const sheet=make('div','');sheet.id='bigFormats';sheet.append(formatList(true));$('stage').append(sheet);
    }
    refresh();
    for(const t of document.querySelectorAll('.style-track')){const b=t.querySelector('[aria-pressed=true]');if(b&&b.offsetLeft-t.offsetLeft>t.clientWidth-b.offsetWidth)t.scrollLeft=b.offsetLeft-t.offsetLeft-(t.clientWidth-b.offsetWidth)/2;}
  }
  function refresh(){
    const d=state.doc;if(!d)return;
    for(const t of document.querySelectorAll('.style-track[role=slider]')){t.setAttribute('aria-valuenow',d.style[t.dataset.track]);t.setAttribute('aria-valuetext',label(t.dataset.track,d.style[t.dataset.track],d));}
    for(const f of document.querySelectorAll('.format-list[role=slider]'))f.setAttribute('aria-valuetext',D.formats[d.format][0]);
    for(const b of document.querySelectorAll('[data-style]'))b.setAttribute('aria-pressed',String(d.style[b.dataset.style]===+b.dataset.value&&!(b.dataset.style==='pal'&&d.paleta)));
    const p=D.paletteOf(d);
    for(const b of document.querySelectorAll('[data-color]')){b.setAttribute('aria-pressed',String(!!d.paleta));b.querySelectorAll('.franjas b').forEach((f,j)=>{f.style.background=p[j+1];});}
    for(const b of document.querySelectorAll('[data-lock]')){
      const held=!!d.locks[b.dataset.lock];b.setAttribute('aria-pressed',String(held));b.innerHTML=lockIcon(held);b.title=(held?'Soltar ':'Fijar ')+names[b.dataset.lock];
    }
    for(const b of document.querySelectorAll('[data-format]'))b.setAttribute('aria-pressed',String(d.format===+b.dataset.format));
  }
  const temp=document.createElement('canvas');temp.width=200;temp.height=250;
  // Pinta las miniaturas que lo necesitan, de a pocas por cuadro de pantalla (tope en milisegundos): primero las que
  // quedaron viejas porque cambió la pieza, luego las que se mueven, cada una a lo más ocho veces por segundo. Las de
  // formato no se animan (cada una mide distinto y la gráfica tendría que rehacer sus telas en cada vuelta).
  // Devuelve cuántas pintó.
  let turno=0;
  function paint(t,ms=performance.now(),tope=6){
    const d=state.doc;if(!d||!samples.length)return 0;
    const stamp=JSON.stringify([d.style,d.format,d.objects,d.photoMeta,d.paleta,d.fondo,photo?photo.src.length:0]);
    if(stamp!==cacheStamp){formats.clear();cacheStamp=stamp;}
    const inicio=performance.now();let hechas=0;
    for(let n=0;n<samples.length;n++){
      const s=samples[(turno+n)%samples.length],{c,k,i}=s;
      const mueve=k!=='format'&&(k==='motion'?i:d.style.motion)>0;
      if(s.stamp===stamp&&(!mueve||ms-s.ms<120))continue;
      const r=c.getBoundingClientRect(),parent=c.closest('.style-track');
      if(r.width<1||r.height<1||r.bottom<0||r.top>innerHeight)continue;
      if(parent){let pr=parent.getBoundingClientRect();if(r.right<pr.left||r.left>pr.right)continue;}
      if(k==='format'){
        if(!formats.has(i)){let f=copy(d);f.format=i;D.arrange(f);formats.set(i,f);}D.draw(c,formats.get(i),photo,0);
      }else{
        const variant={...d,style:{...d.style,[k]:i}};if(k==='pal')delete variant.paleta;
        const ratio=D.formats[d.format][2];const res=k==='motion'&&d.photoMeta?420:272;
        if(temp.width!==res||temp.height!==Math.round(res/ratio)){temp.width=res;temp.height=Math.round(res/ratio);}
        temp.__capa='tira:'+k+':'+i;   // (cada miniatura guarda su propia capa de letra, aunque todas pasen por este lienzo)
        D.draw(temp,variant,photo,t);
        const ctx=c.getContext('2d'),p=D.paletteOf(variant);ctx.fillStyle=p[1];ctx.fillRect(0,0,c.width,c.height);
        const o=d.objects.find(v=>v.role==='title');
        if(k==='pal'||!o){
          const fit=Math.min(c.width/temp.width,c.height/temp.height),width=temp.width*fit;
          ctx.drawImage(temp,(c.width-width)*.5,0,width,temp.height*fit);
          for(let j=0;j<5;j++){ctx.fillStyle=p[j+1];ctx.fillRect(3,c.height*(.16+j*.14),7,c.height*.12);}
        }else{
          const g=D.geometry(o,variant,temp.width,temp.height),sw=Math.min(temp.width,Math.max(g.rx*2*1.16,g.ry*2*1.9)),sh=sw*c.height/c.width;
          ctx.drawImage(temp,D.clamp(g.x-sw/2,0,temp.width-sw),D.clamp(g.y-sh/2,0,Math.max(0,temp.height-sh)),sw,sh,0,0,c.width,c.height);
        }
      }
      s.stamp=stamp;s.ms=ms;hechas++;
      if(performance.now()-inicio>=tope){turno=(turno+n+1)%samples.length;break;}
    }
    return hechas;
  }
  desktop.addEventListener('change',()=>{if(state.view==='editor'){drawRail();resizeArt();}});
  return {layout,refresh,paint,toggle,selectFormat,category,kinds};
})();
