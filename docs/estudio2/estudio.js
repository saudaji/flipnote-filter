'use strict';
const $=id=>document.getElementById(id), D=Dibujo;
const key='flip.estudio2.borrador', copy=v=>structuredClone(v);
const names={pal:'PALETA',font:'LETRA',effect:'EFECTO',motion:'MOVIMIENTO',layout:'ACOMODO',format:'FORMATO',kit:'GRÁFICO'};
const choices={pal:D.palettes.map(a=>a[0]),font:D.fonts.map(a=>a[0]),effect:D.effects,motion:D.motion,layout:D.layoutNames,format:D.formats.map(a=>a[0]+' '+a[1]),kit:D.kits};
let state={word:'UMBRAL',photo:'',view:'home',doc:null,pick:0}, photo=null,selected=null,mode='pal',panel='',zoom=1;
let reelFile=0,reelURL=null;
let previous=[],future=[],pictures=[],boxes=[],editorDirty=true,gesture=null,writing=false,exporting=false,game=null,gameIndex=0,reel=[],lastTap=null;
let copiedObject=null,readRevision=0;
try{const loaded=JSON.parse(localStorage.getItem(key));if(loaded?.v===2&&Array.isArray(loaded.photos)){
  const unpack=s=>({...s,photo:loaded.photos[s.photo]||''});
  state=unpack(loaded.now);previous=loaded.past.map(unpack);future=loaded.future.map(unpack);
}else if(loaded?.word!=null&&['home','editor'].includes(loaded.view)&&(!loaded.doc||Array.isArray(loaded.doc.objects)))state=loaded;}catch{}
function status(s){$('status').textContent=s;}
function saved(){
  state.ui={mode,selected,zoom,view:panel==='reel'?'reel':'',reelId:reel[gameIndex]?.id,reelFile};
  const photos=[];
  const pack=s=>{let i=photos.indexOf(s.photo);if(i<0)i=photos.push(s.photo)-1;return {...s,photo:i};};
  for(const limit of [16,4,0]){
    photos.length=0;const now=pack(state);
    const payload={v:2,photos,now,past:limit?previous.slice(-limit).map(pack):[],future:limit?future.slice(-limit).map(pack):[]};
    try{localStorage.setItem(key,JSON.stringify(payload));return;}catch{}
  }
  status('SIN ESPACIO · SESIÓN ABIERTA');
}
function checkpoint(){previous.push(copy(state));if(previous.length>45)previous.shift();future=[];updateUndo();}
function updateUndo(){$('undo').disabled=!previous.length;$('homeUndo').disabled=!previous.length;}
function undo(redo=false){
  const from=redo?future:previous,to=redo?previous:future;if(!from.length)return;
  to.push(copy(state));state=from.pop();selected=null;panel='';writing=false;gesture=null;lastTap=null;show();loadPhoto();saved();status(redo?'REHECHO':'DESHECHO');
}
function seedOf(){return state.word+(state.meta?.colors.join('')||'');}
function create(i){
  const d={style:D.identity(seedOf(),i),format:0,locks:{},objects:D.layers(state.word),round:i,photoMeta:state.meta||null};
  D.arrange(d);return d;
}
function loadPhoto(){
  const rev=++readRevision;photo=null;editorDirty=true;
  if(state.photo){const im=new Image();im.onload=()=>{if(rev===readRevision){photo=im;if(!state.meta){state.meta=Entrada.photo(im);if(state.doc)state.doc.photoMeta=state.meta;if(state.view==='home')buildGallery();}
      editorDirty=true;}};im.src=state.photo;}
}
async function ingest(file){
  if(!file?.type.startsWith('image/')){status('ELIGE UNA IMAGEN');return;}
  const rev=++readRevision;const url=URL.createObjectURL(file);status('ABRIENDO FOTO');
  try{const im=new Image();im.src=url;await im.decode();if(rev!==readRevision)return;
    const c=document.createElement('canvas'),r=Math.min(1,900/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*r));c.height=Math.max(1,Math.round(im.height*r));c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    const meta=Entrada.photo(im);checkpoint();state.meta=meta;state.library={};
    if(state.doc){state.doc.photoMeta=meta;state.doc.sourceWord=undefined;state.versions=[];state.pos=0;D.arrange(state.doc);}
    state.photo=c.toDataURL('image/jpeg',.76);photo=im;editorDirty=true;saved();show();status('FOTO LISTA');
  }catch{status('NO SE PUDO LEER LA FOTO');}finally{URL.revokeObjectURL(url);}
}
function btn(label,fn,desc=label){
  const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-label',desc);b.title=desc;b.onclick=fn;return b;
}
const homeUndo=btn('↶',()=>undo(),'Deshacer');homeUndo.id='homeUndo';document.querySelector('.entry').prepend(homeUndo);
$('file').onchange=e=>{if(e.target.files.length)ingest(e.target.files[0]);e.target.value='';};
$('pick').onclick=()=>$('file').click();
$('seed').onfocus=()=>{$('seed').select();};
let inputBase=null;
$('seed').onbeforeinput=()=>{if(inputBase===null){checkpoint();inputBase=state.word;}};
$('seed').onblur=()=>{inputBase=null;};
$('seed').oninput=e=>{state.word=e.target.value;buildGallery();saved();};
$('seed').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
function park(){
  if(!state.doc)return;
  state.library||={};
  state.library[state.pick]={word:state.doc.sourceWord,doc:copy(state.doc),versions:copy(state.versions||[]),pos:state.pos||0};
}
function openCard(i){
  checkpoint();const resume=state.doc&&state.pick===i&&state.doc.sourceWord===state.word;
  if(!resume){
    park();const stored=state.library?.[i];
    if(stored&&stored.word===state.word){state.doc=copy(stored.doc);state.versions=copy(stored.versions);state.pos=stored.pos;}
    else{state.doc=create(i);state.doc.sourceWord=state.word;state.versions=[];state.pos=0;}
  }
  state.pick=i;state.view='editor';state.sheet=false;selected=null;zoom=1;panel='';mode='pal';show();saved();
}
// Las tarjetas se arman una vez; al cambiar la palabra o la foto solo cambian de propuesta. No se dibujan aquí: quedan
// pendientes y el bucle las pinta de a pocas por cuadro, para que escribir no espere a ocho dibujos por letra.
function buildGallery(){
  const host=$('gallery'),pos=host.scrollLeft||state.galleryX||0,hechas=pictures.length===8&&pictures.every(q=>q.c.isConnected);
  if(!hechas){host.replaceChildren();pictures=[];}
  for(let page=0;page<2;page++){
    const div=hechas?null:document.createElement('section');if(div){div.className='page';host.append(div);}
    for(let j=0;j<4;j++){
      const i=page*4+j,archived=state.library?.[i];
      let d;
      if(state.doc&&state.pick===i&&state.doc.sourceWord===state.word)d=state.doc;
      else if(archived?.word===state.word)d=archived.doc;
      else d=create(i);
      const nombre='Editar propuesta '+(i+1)+' · '+D.kits[d.style.kit],rotulo='<span>'+String(i+1).padStart(2,'0')+' / '+D.kits[d.style.kit]+'</span><span>↗</span>';
      if(hechas){
        const q=pictures[i],b=q.c.parentElement;q.d=d;q.ms=null;q.c.style.background=D.paletteOf(d)[1];
        b.setAttribute('aria-label',nombre);b.title=nombre;b.querySelector('.tag').innerHTML=rotulo;continue;
      }
      const b=btn('',()=>openCard(i),nombre);b.className='card';
      const c=document.createElement('canvas');c.style.background=D.paletteOf(d)[1];c.width=288;c.height=360;
      const tag=document.createElement('span');tag.className='tag';tag.innerHTML=rotulo;
      b.append(c,tag);div.append(b);pictures.push({c,d,ms:null});
    }
  }
  host.scrollLeft=pos;
}
$('gallery').onscroll=()=>{state.galleryX=$('gallery').scrollLeft;let second=$('gallery').scrollLeft>$('gallery').clientWidth*.5;$('folio').textContent=matchMedia('(min-width:821px)').matches?'01—08 / 08':second?'05—08 / 08':'01—04 / 08';$('pages').textContent=second?'○ ●':'● ○';};
function wheelScroll(el){el.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();el.scrollBy({left:Math.sign(e.deltaY)*el.clientWidth,behavior:'smooth'});}},{passive:false});}
wheelScroll($('gallery'));
function show(){
  if(!state.doc)state.view='home';
  const home=state.view==='home';$('home').hidden=!home;$('editor').hidden=home;$('seed').value=state.word;updateUndo();
  if(home){buildGallery();$('gallery').onscroll();status(state.doc?'BORRADOR LOCAL':'ARCHIVO LOCAL');}
  else{status('BORRADOR LOCAL');drawRail();resizeArt();info();}
  editorDirty=true;
}
function info(){
  const d=state.doc;if(!d)return;
  const title=d.objects.find(o=>o.role==='title')?.text||state.word||'PIEZA',fmt=D.formats[d.format];
  $('docTitle').textContent=title;$('formatName').textContent=fmt[0]+' / '+fmt[1];$('measure').textContent=fmt[1];
  const o=object();$('selection').textContent=o?'ELEGIDO · '+o.label:'PROPUESTA '+String(state.pick+1).padStart(2,'0')+' / '+D.kits[d.style.kit];
  if(!o&&state.versions?.length)$('selection').textContent=D.kits[d.style.kit]+' · '+((state.pos||0)+1)+' / '+state.versions.length;
  if(panel==='depth'&&o)$('selection').textContent=o.label+' · NIVEL '+(d.objects.indexOf(o)+1)+' DE '+d.objects.length;
  $('mobileSelection').textContent=$('selection').textContent;$('mobileFormatName').textContent=fmt[0]+' / '+fmt[1];
}
function resizeArt(){
  if(state.view!=='editor')return;
  const stage=$('stage'),c=$('art'),aspect=D.formats[state.doc.format][2];
  let width=Math.max(1,Math.min(stage.clientWidth-14,(stage.clientHeight-12)*aspect))*zoom,h=width/aspect;
  const ratio=Math.min(2,devicePixelRatio||1);
  c.style.width=width+'px';c.style.height=h+'px';if(c.width!==Math.round(width*ratio)||c.height!==Math.round(h*ratio)){c.width=Math.max(1,Math.round(width*ratio));c.height=Math.max(1,Math.round(h*ratio));}
  editorDirty=true;
}
new ResizeObserver(resizeArt).observe($('stage'));
function viewport(){
  const v=window.visualViewport;document.documentElement.style.setProperty('--vh',(v?.height||innerHeight)+'px');
  if(v&&document.activeElement instanceof HTMLTextAreaElement&&v.offsetTop)window.scrollTo(0,0);
}
window.visualViewport?.addEventListener('resize',viewport);window.addEventListener('resize',viewport);viewport();
// Un cuadro de pantalla nunca espera a más de un dibujo grande. La pieza va a doce por segundo (y de inmediato si se
// está tocando); si el aparato no puede con eso, su paso se alarga solo. Las miniaturas y las tarjetas se reparten en
// los cuadros que quedan libres, con tope de tiempo. Mientras se saca una pieza, la pantalla no dibuja: la gráfica es
// de la salida.
let lastFrame=-1000,paso=85,ronda=0;
function animate(ms){
  if(!document.hidden&&!exporting){
    const t=(ms%(D.LAZO*1000))/(D.LAZO*1000);
    if(state.view==='editor'){
      if(!art.hidden&&(editorDirty||(state.doc.style.motion&&ms-lastFrame>=paso))){
        const inicio=performance.now();
        boxes=D.draw(art,state.doc,photo,t,selected,gesture);
        paso=D.clamp(paso*.8+.2*2.4*(performance.now()-inicio),85,400);lastFrame=ms;editorDirty=false;
      }else Tiras.paint(t,ms);
    }else{
      const host=$('gallery'),page=Math.floor(host.scrollLeft/Math.max(1,host.clientWidth));
      const todas=matchMedia('(min-width:821px)').matches||host.scrollLeft%host.clientWidth>1,inicio=performance.now();
      for(let n=0;n<pictures.length;n++){
        const k=(ronda+n)%pictures.length,q=pictures[k];
        if(q.ms!=null&&(!(todas||Math.floor(k/4)===page)||ms-q.ms<85))continue;   // (las que no se ven se pintan una vez, para que al deslizar ya estén)
        D.draw(q.c,{...q.d,format:0},photo,t);q.ms=ms;
        if(performance.now()-inicio>=7){ronda=(k+1)%pictures.length;break;}
      }
      editorDirty=false;
    }
  }
  requestAnimationFrame(animate);
}
const object=()=>state.doc?.objects.find(o=>o.id===selected);
function closePanel(){panel='';writing=false;drawRail();info();}
function menu(items){
  const el=document.createElement('div');el.className='menu';
  for(const [label,fn] of items)el.append(btn(label,fn));wheelScroll(el);return el;
}
function drawRail(){
  const rail=$('rail');rail.replaceChildren();const d=state.doc;rail.hidden=!panel;
  Tiras.layout();
  $('reelPreview')?.remove();art.hidden=false;
  if(reelURL){URL.revokeObjectURL(reelURL);reelURL=null;}
  if(panel==='write'&&object()){
    const o=object(),field=document.createElement('textarea');field.rows=1;field.maxLength=180;field.value=o.text;field.setAttribute('aria-label',o.label);
    let dirty=false;field.oninput=()=>{if(!dirty){checkpoint();dirty=true;}o.text=field.value;
      if(o.role==='title'){
        const parsed=Entrada.read(field.value);
        if(parsed.date||parsed.time){o.text=parsed.title;
          for(const role of ['date','time','place'])if(parsed[role]){let target=d.objects.find(v=>v.role===role);if(!target){target=D.layers(field.value).find(v=>v.role===role);d.objects.push(target);}target.text=parsed[role];}
        }
      }
      editorDirty=true;saved();info();};
    field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();closePanel();}};
    const next=btn('SIGUIENTE',()=>{
      const texts=d.objects.filter(a=>a.role!=='graphic'),i=texts.findIndex(a=>a.id===selected);
      selected=texts[(i+1)%texts.length].id;write();
    });next.onpointerdown=e=>e.preventDefault();
    rail.append(field,next,btn('LISTO',closePanel));field.focus({preventScroll:true});field.select();return;
  }
  if(panel==='depth'){
    rail.append(btn('‹',closePanel,'Volver a estilos'),btn('↓ ATRÁS',()=>depth(-1)),btn('↑ FRENTE',()=>depth(1)));return;
  }
  if(panel==='reel'){
    const count=reel.length, g=reel[gameIndex];rail.append(btn('‹',closePanel,'Volver a estilos'));
    if(!count){const note=document.createElement('span');note.className='scrub';note.textContent='CARRETE VACÍO';rail.append(note);return;}
    const file=g.files[reelFile%g.files.length];reelURL=URL.createObjectURL(file.blob);
    const preview=document.createElement('div');preview.id='reelPreview';
    const media=document.createElement(file.blob.type.startsWith('video/')?'video':'img');media.src=reelURL;
    if(media.tagName==='VIDEO'){media.muted=true;media.loop=true;media.autoplay=true;media.playsInline=true;}else media.alt=file.name;
    preview.append(media);$('stage').append(preview);art.hidden=true;
    $('selection').textContent='CARRETE · '+file.name.toUpperCase();$('measure').textContent=(reelFile+1)+' / '+g.files.length;
    $('mobileSelection').textContent=$('selection').textContent;
    let startX=null;preview.onpointerdown=e=>{startX=e.clientX;preview.setPointerCapture(e.pointerId);};
    preview.onpointerup=e=>{if(startX===null)return;reelFile=D.wrap(reelFile+(e.clientX-startX>24?-1:1),g.files.length);drawRail();};
    rail.append(btn((gameIndex+1)+' / '+count+' · '+g.files.length+' ARCH.',()=>{gameIndex=(gameIndex+1)%count;reelFile=0;drawRail();status(reel[gameIndex].title);},'Siguiente juego'),btn('CARRETE ›',()=>verEnCarrete(file),'Ver en el carrete de FLIP'));
    status('CARRETE · '+g.title);return;
  }
  if(panel==='aux'){
    const aux=state.aux||'layout';rail.append(btn('‹',closePanel,'Volver a estilos'),menu(choices[aux].map((name,i)=>[name,()=>{checkpoint();d.style[aux]=i;D.arrange(d);closePanel();saved();editorDirty=true;}])));
    if(aux==='layout')rail.append(btn(d.locks.layout?'FIJO':'FIJAR',()=>{checkpoint();d.locks.layout=!d.locks.layout;drawRail();saved();}));return;
  }
  if(panel==='menu'){
    let commands=[['ACOMODO',()=>{state.aux='layout';panel='aux';drawRail();}],['GRÁFICO',()=>{state.aux='kit';panel='aux';drawRail();}],['FORMATOS',()=>{panel='';Tiras.toggle();}]];
    commands.push(['ESCRIBIR',()=>{if(!object()||object().role==='graphic')selected=d.objects.find(o=>o.role==='title')?.id;write();}],['PROFUNDIDAD',()=>{if(!object())selected=d.objects[0]?.id;panel='depth';drawRail();info();}],['FOTO',()=>$('file').click()],['CARRETE',openReel],['JUEGO COMPLETO',()=>sacar(true)],['REHACER',()=>undo(true)],['DUPLICAR',duplicate]);
    rail.append(btn('‹',closePanel,'Volver a estilos'),menu(commands));return;
  }
}
function write(){const o=object();if(!o||o.role==='graphic')return;writing=true;panel='write';info();drawRail();}
function depth(by){
  const list=state.doc.objects,i=list.findIndex(o=>o.id===selected),j=D.clamp(i+by,0,list.length-1);if(i<0||i===j)return;
  checkpoint();list.splice(j,0,list.splice(i,1)[0]);saved();info();editorDirty=true;
}
$('back').onclick=()=>{writing=false;panel='';state.view='home';saved();show();};
$('undo').onclick=()=>undo();
let backHeld=false,backTimeout;
$('back').addEventListener('pointerdown',()=>{backHeld=false;backTimeout=setTimeout(()=>{backHeld=true;panel='menu';drawRail();},470);});
for(const event of ['pointerup','pointercancel','pointerleave'])$('back').addEventListener(event,()=>clearTimeout(backTimeout));
$('back').addEventListener('click',e=>{if(backHeld){backHeld=false;e.stopImmediatePropagation();}},true);
function proposal(step,generate=false){
  state.versions||=[];state.pos||=0;
  if(step<0&&state.pos===0)return;
  checkpoint();const versions=state.versions;versions[state.pos]=copy(state.doc);
  const dest=generate?versions.length:state.pos+step;
  if(versions[dest])state.doc=copy(versions[dest]);
  else{
    const d=copy(state.doc);
    d.round=Math.max(d.round||0,versions.at(-1)?.round||0)+1;
    let next=D.identity(seedOf(),d.round);
    while(!d.locks.layout&&(next.layout===d.style.layout||next.layout===versions.at(-1)?.style.layout)){
      next=D.identity(seedOf(),++d.round);
    }
    for(const [k,value] of Object.entries(next)){
      const lock=k==='edition'?'layout':k;
      if(!d.locks[lock])d.style[k]=value;
    }
    D.arrange(d);state.doc=d;versions.push(copy(d));
  }
  state.pos=dest;selected=null;panel='';lastTap=null;editorDirty=true;drawRail();info();saved();
}
$('other').onclick=()=>proposal(1,true);
$('formatSheet').onclick=Tiras.toggle;
$('selection').onclick=()=>{panel=panel==='menu'?'':'menu';drawRail();};
async function openReel(){try{reel=await Carrete.all();gameIndex=0;reelFile=0;panel='reel';drawRail();}catch{status('CARRETE NO DISPONIBLE');}}
// Al carrete de FLIP, abierto en esta toma (sesion.js lo lee al volver). La sesión de la app se refresca para que
// vuelva a donde estaba, sin portada, aunque aquí haya pasado un buen rato.
function verEnCarrete(f){
  try{sessionStorage.setItem('flip.carrete.ver',String(f.id));const s=JSON.parse(localStorage.getItem('flip.sesion')||'null');if(s&&typeof s==='object'){s.t=Date.now();localStorage.setItem('flip.sesion',JSON.stringify(s));}}catch(_){}
  saved();location.href='../';
}
async function sacar(juego=false){
  if(exporting)return;exporting=true;$('out').setAttribute('aria-busy','true');
  const snapshot=copy(state.doc),im=photo;
  try{game=await Carrete.make(snapshot,im,status,juego);if(state.view==='editor'){writing=false;await openReel();}status('EN EL CARRETE · '+game.files.length+(game.files.length===1?' ARCHIVO':' ARCHIVOS'));}
  catch(err){console.error(err);status('NO SE GUARDÓ · REINTENTA');}finally{exporting=false;$('out').removeAttribute('aria-busy');editorDirty=true;}
}
$('out').onclick=()=>sacar(false);
const art=$('art'),points=new Map();
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),direction=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
function at(e){const r=art.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top,w:r.width,h:r.height};}
function hitList(p){
  const d=state.doc,sx=art.width/p.w,sy=art.height/p.h;
  return d.objects.slice().reverse().filter(o=>{
    if(o.role!=='graphic'&&!o.text)return false;
    const g=D.geometry(o,d,art.width,art.height),x=p.x*sx-g.x,y=p.y*sy-g.y,co=Math.cos(g.angle),si=Math.sin(g.angle);
    return Math.abs(x*co+y*si)<=Math.max(g.width/2,22*sx)&&Math.abs(y*co-x*si)<=Math.max(g.height/2,22*sy);
  }).map(o=>o.id);
}
function recordGesture(g){if(!g.recorded){checkpoint();g.recorded=true;}}
art.onpointerdown=e=>{
  if(e.button!==0)return;e.preventDefault();art.focus({preventScroll:true});
  const p=at(e);art.setPointerCapture(e.pointerId);points.set(e.pointerId,p);
  if(points.size===2&&gesture&&object()){
    clearTimeout(gesture.timer);const [a,b]=[...points.values()];gesture.pinch={dist:Math.max(2,gap(a,b)),angle:direction(a,b),scale:object().scale,rotation:object().angle};lastTap=null;return;
  }
  if(points.size!==1)return;
  const current=object(),box=current&&D.geometry(current,state.doc,p.w,p.h);
  if(box&&e.pointerType!=='touch'){
    const co=Math.cos(box.angle),si=Math.sin(box.angle);
    const corner=[-1,1].some(x=>[-1,1].some(y=>Math.hypot(p.x-box.x-x*box.width/2*co+y*box.height/2*si,p.y-box.y-x*box.width/2*si-y*box.height/2*co)<10));
    if(corner){const center={x:box.x,y:box.y};gesture={p,id:selected,handle:true,center,dist:Math.max(1,gap(p,center)),angle:direction(center,p),scale:current.scale,rotation:current.angle};lastTap=null;return;}
  }
  const hits=hitList(p),prev=lastTap&&gap(lastTap.p,p)<18;
  const was=selected;const picked=prev&&hits.includes(selected)?selected:hits[0];
  if(panel==='write')closePanel();
  selected=picked||null;info();editorDirty=true;
  if(!selected){gesture={p,swipe:true};lastTap=null;return;}
  const o=object(),g={p,id:selected,hits,prev,ox:o.dx,oy:o.dy,moved:false,recorded:false,held:false,wasSelected:was===picked,touch:e.pointerType==='touch'};gesture=g;
  g.timer=setTimeout(()=>{if(gesture!==g||g.moved||points.size!==1)return;g.held=true;panel='depth';drawRail();info();editorDirty=true;},430);
};
art.onpointermove=e=>{
  if(!points.has(e.pointerId)||!gesture)return;
  const p=at(e);points.set(e.pointerId,p);const g=gesture,o=object();
  if(g.swipe)return;
  if(!o)return;
  if(points.size===2&&g.pinch){
    const [a,b]=[...points.values()];recordGesture(g);o.scale=D.clamp(g.pinch.scale*gap(a,b)/g.pinch.dist,.12,3);
    o.angle=g.pinch.rotation+direction(a,b)-g.pinch.angle;g.moved=true;editorDirty=true;return;
  }
  if(points.size!==1||g.pinch)return;
  if(g.handle){if(gap(p,g.p)>2){recordGesture(g);g.moved=true;o.scale=D.clamp(g.scale*gap(p,g.center)/g.dist,.12,3);o.angle=g.rotation+direction(g.center,p)-g.angle;editorDirty=true;}return;}
  const dx=p.x-g.p.x,dy=p.y-g.p.y;if(!g.moved&&Math.hypot(dx,dy)<5)return;
  clearTimeout(g.timer);g.moved=true;
  if(g.held)return;
  recordGesture(g);const geo=D.geometry(o,state.doc,p.w,p.h),small=geo.height<44||geo.width<44;
  g.lift=g.touch&&small;g.x=p.x/p.w;g.y=p.y/p.h;
  o.dx=g.ox+dx/p.w;o.dy=g.oy+dy/p.h;alinear(o,state.doc,p.w,p.h,g);editorDirty=true;
};
function endPointer(e,cancel=false){
  if(!points.has(e.pointerId))return;
  const p=at(e),g=gesture;points.delete(e.pointerId);if(!g)return;clearTimeout(g.timer);
  if(points.size&&g.pinch)return;
  const dx=p.x-g.p.x,dy=p.y-g.p.y;
  const turn=!cancel&&!g.held&&!g.handle&&!g.pinch&&(g.swipe||!g.wasSelected)&&Math.abs(dx)>Math.max(52,p.w*.22)&&Math.abs(dx)>3*Math.abs(dy);
  if(turn){if(g.recorded){state=previous.pop()||state;updateUndo();}gesture=null;proposal(dx<0?1:-1);editorDirty=true;return;}
  if(g.swipe){gesture=null;return;}
  if(cancel){
    if(g.recorded){state=previous.pop()||state;updateUndo();}lastTap=null;
  }else if(g.handle&&!g.moved){lastTap=null;
  }else if(g.held){
    if(Math.abs(p.y-g.p.y)>18)depth(p.y<g.p.y?1:-1);lastTap=null;
  }else if(g.moved){
    if(g.pinch||g.recorded)D.arrange(state.doc,selected);saved();lastTap=null;
  }else{
    const double=g.prev&&lastTap&&performance.now()-lastTap.time<300;
    if(double&&object()?.role!=='graphic'){write();lastTap=null;}
    else{
      if(g.prev&&g.hits.length>1){selected=g.hits[(g.hits.indexOf(selected)+1)%g.hits.length];}
      lastTap={p,time:performance.now()};info();
    }
  }
  gesture=null;editorDirty=true;
}
art.onpointerup=e=>endPointer(e);art.onpointercancel=e=>endPointer(e,true);
art.oncontextmenu=e=>{e.preventDefault();const ids=hitList(at(e));if(ids.length){selected=ids.includes(selected)?selected:ids[0];panel='depth';drawRail();info();editorDirty=true;}};
art.addEventListener('wheel',e=>{
  e.preventDefault();const o=object();
  if(o&&(e.altKey||e.shiftKey)){
    if(!wheelCount)checkpoint();clearTimeout(wheelCount);wheelCount=setTimeout(()=>{wheelCount=0;},250);
    if(e.shiftKey)o.angle+=Math.sign(e.deltaY)*.06;else o.scale=D.clamp(o.scale*(e.deltaY<0?1.05:.95),.12,3);
    D.arrange(state.doc,selected);saved();editorDirty=true;
  }else{zoom=D.clamp(zoom*(e.deltaY<0?1.1:.91),.5,2.2);resizeArt();}
},{passive:false});let wheelCount=0;
function duplicate(source=object()){
  if(!source)return;if(state.doc.objects.length>=12){status('12 OBJETOS EN LA MUESTRA');return;}
  checkpoint();const o=copy(source);o.id=crypto.randomUUID?.()||String(Date.now());o.dx+=.045;o.dy+=.05;
  state.doc.objects.push(o);selected=o.id;D.arrange(state.doc,selected);saved();closePanel();editorDirty=true;
}
window.addEventListener('keydown',e=>{
  const cmd=e.metaKey||e.ctrlKey,input=e.target.matches('input,textarea');if(input)return;
  if(cmd&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);return;}
  if(state.view!=='editor')return;const o=object();
  if(cmd&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();return;}
  if(e.key==='Escape'){if(panel)closePanel();else $('back').click();return;}
  if(!o)return;
  if(e.key==='Enter'&&e.target===art){e.preventDefault();write();return;}
  if(['Delete','Backspace'].includes(e.key)){e.preventDefault();checkpoint();state.doc.objects=state.doc.objects.filter(a=>a.id!==selected);selected=null;closePanel();saved();editorDirty=true;return;}
  if(e.key.startsWith('Arrow')&&e.target===art){
    e.preventDefault();checkpoint();const step=e.shiftKey?10:1,r=art.getBoundingClientRect();
    o.dx+=step*((e.key==='ArrowRight')-(e.key==='ArrowLeft'))/r.width;
    o.dy+=step*((e.key==='ArrowDown')-(e.key==='ArrowUp'))/r.height;
    D.arrange(state.doc,selected);saved();editorDirty=true;
  }
});
window.addEventListener('copy',e=>{if(state.view!=='editor'||!object()||e.target.matches('input,textarea'))return;
  copiedObject=copy(object());e.clipboardData.setData('text/plain',copiedObject.text||copiedObject.label);e.clipboardData.setData('application/x-estudio-objeto',copiedObject.id);e.preventDefault();});
window.addEventListener('paste',e=>{
  const items=[...(e.clipboardData?.items||[])],image=items.find(i=>i.type.startsWith('image/'));
  if(image){e.preventDefault();ingest(image.getAsFile());return;}
  if(e.target.matches('input,textarea')||state.view!=='editor')return;
  if(copiedObject&&e.clipboardData.getData('application/x-estudio-objeto')===copiedObject.id){e.preventDefault();duplicate(copiedObject);}
});
window.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});window.addEventListener('drop',e=>{e.preventDefault();ingest(e.dataTransfer.files[0]);});
window.addEventListener('pagehide',saved);
mode=state.ui?.mode||'pal';selected=state.ui?.selected||null;zoom=state.ui?.zoom||1;
const rememberedReel=state.ui?.view==='reel'&&state.view==='editor'?{...state.ui}:null;
show();loadPhoto();requestAnimationFrame(animate);
if(rememberedReel)Carrete.all().then(items=>{const i=items.findIndex(g=>g.id===rememberedReel.reelId);
  if(i>=0&&state.view==='editor'){reel=items;gameIndex=i;reelFile=rememberedReel.reelFile||0;panel='reel';drawRail();}
}).catch(()=>{});
