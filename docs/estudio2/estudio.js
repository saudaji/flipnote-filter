'use strict';
const $=id=>document.getElementById(id), D=Dibujo, P=flipProyectos;
const key='flip.estudio2.borrador', llaveInicio='flip.estudio2.inicio', copy=v=>structuredClone(v);
const names={pal:'PALETA',font:'LETRA',effect:'EFECTO',motion:'MOVIMIENTO',layout:'ACOMODO',format:'FORMATO',kit:'GRÁFICO'};
const choices={pal:D.palettes.map(a=>a[0]),font:D.fonts.map(a=>a[0]),effect:D.effects,motion:D.motion,layout:D.layoutNames,format:D.formats.map(a=>a[0]+' '+a[1]),kit:D.kits};
// Dos estados: el del inicio (el generador de propuestas) y el del proyecto abierto en el editor. `state` es el que
// se ve; cada uno lleva su propio deshacer. Los proyectos viven en el aparato (flipProyectos) y aquí, en `proyectos`.
let inicio={view:'home',word:'UMBRAL',fotoId:null,meta:null,library:{},galleryX:0},state=inicio;
let photo=null,selected=null,mode='pal',panel='',zoom=1,destinoFoto='foto';
let reelFile=0,reelURL=null;
let previous=[],future=[],pictures=[],boxes=[],editorDirty=true,gesture=null,writing=false,exporting=false,game=null,gameIndex=0,reel=[],lastTap=null;
let copiedObject=null,readRevision=0,ingestRevision=0,histInicio={previous:[],future:[]},listo=false,ultimo=null;
const proyectos=new Map();
function status(s){$('status').textContent=s;}
const lugar=()=>P.modo()==='memoria'?'SIN ARCHIVO · SOLO QUEDA EL ÚLTIMO':null;
const tituloDe=(doc,word)=>(doc?.objects?.find(o=>o.role==='title')?.text||word||'PIEZA').trim()||'PIEZA';
// GUARDAR. Cada cambio llama a saved(); se guarda medio segundo después del último (y al salir del editor, al
// cambiar de página o al ocultarse): el inicio en localStorage (es chico) y el proyecto con su miniatura en el aparato.
let relojGuardar=0,sucio=false,cola=Promise.resolve();
function saved(){sucio=true;clearTimeout(relojGuardar);relojGuardar=setTimeout(persiste,500);}
function registroDe(s){
  const viejo=proyectos.get(s.id),ahora=Date.now();
  const r=copy({id:s.id,v:1,nombre:viejo?.nombrado?viejo.nombre:tituloDe(s.doc,s.word),nombrado:!!viejo?.nombrado,creado:viejo?.creado||ahora,cambiado:ahora,
    doc:s.doc,fotoId:s.fotoId||null,word:s.word,meta:s.meta||null,pick:s.pick||0,versions:s.versions||[],pos:s.pos||0,sheet:!!s.sheet,aux:s.aux||null,uiCategory:s.uiCategory||null,
    ui:{mode,selected,zoom,view:panel==='reel'?'reel':'',reelId:reel[gameIndex]?.id,reelFile},pasado:previous.slice(-12),futuro:future.slice(-12)});
  r.mini=viejo?.mini||null;return r;
}
function guardaInicio(){
  const v={v:3,word:inicio.word,fotoId:inicio.fotoId||null,meta:inicio.meta||null,library:inicio.library||{},galleryX:inicio.galleryX||0,
    vista:state.view,abierto:state.view==='editor'?state.id:null};
  try{localStorage.setItem(llaveInicio,JSON.stringify(v));}catch(_){}
}
function persiste(){
  clearTimeout(relojGuardar);relojGuardar=0;
  if(!listo)return cola;
  guardaInicio();
  if(state.view==='editor'&&state.id&&sucio){
    const rec=registroDe(state);proyectos.set(rec.id,rec);ultimo=rec.id;cabecera();
    let mini=null;try{mini=hazMini(rec.doc,photo);}catch(_){}
    cola=cola.then(async()=>{
      if(mini)rec.mini=await mini.catch(()=>rec.mini);
      await P.guarda(rec);
      if(state.view==='proyectos')pintaMini(rec);
    }).catch(err=>{
      console.error(err);
      if(err?.codigo==='TOPE'){proyectos.delete(rec.id);cabecera();status(P.TOPE+' / '+P.TOPE+' · BORRA UNO');}
      else status('NO SE GUARDÓ · SIN ESPACIO');
    });
  }
  sucio=false;
  if(P.modo()==='memoria')cola=cola.then(guardaLocal).catch(()=>{});
  return cola;
}
// Sin IndexedDB (navegación privada de algunos navegadores) se guarda como antes: el inicio y el último proyecto,
// con sus fotos en texto, en localStorage.
const textos=new Map();
async function comoTexto(id){
  if(!id)return null;if(textos.has(id))return textos.get(id);
  const b=await P.foto(id);if(!b)return null;
  const t=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(b);});
  textos.set(id,t);return t;
}
async function guardaLocal(){
  const rec=proyectos.get(state.view==='editor'?state.id:ultimo),fotos={};
  for(const id of [inicio.fotoId,rec?.fotoId,rec?.doc?.fondo?.fotoId])if(id)fotos[id]=await comoTexto(id);
  let ini=null;try{ini=JSON.parse(localStorage.getItem(llaveInicio));}catch(_){}
  const v={v:3,inicio:ini,proyecto:rec?{...rec,mini:null,pasado:[],futuro:[]}:null,fotos};
  try{localStorage.setItem(key,JSON.stringify(v));}catch(_){status('SIN ESPACIO · SESIÓN ABIERTA');}
}
// La miniatura de un proyecto: la pieza quieta, chica, en un solo lienzo que se reutiliza.
const miniLienzo=document.createElement('canvas');miniLienzo.__capa='proyecto:miniatura';
function hazMini(doc,foto){
  const w=280,h=Math.round(w/D.formats[doc.format][2]);
  if(miniLienzo.width!==w||miniLienzo.height!==h){miniLienzo.width=w;miniLienzo.height=h;}
  D.draw(miniLienzo,doc,foto,0);
  return new Promise((ok,no)=>miniLienzo.toBlob(b=>b?ok(b):no(new Error('miniatura')),'image/jpeg',.82));
}
function checkpoint(){previous.push(copy(state));if(previous.length>45)previous.shift();future=[];updateUndo();}
function updateUndo(){$('undo').disabled=!previous.length;$('homeUndo').disabled=!previous.length;}
function undo(redo=false){
  const from=redo?future:previous,to=redo?previous:future;if(!from.length)return;
  const color=panel==='color';
  to.push(copy(state));state=from.pop();if(state.view!=='editor')inicio=state;
  selected=null;panel=color&&state.view==='editor'?'color':'';writing=false;gesture=null;lastTap=null;show();loadPhoto();saved();status(redo?'REHECHO':'DESHECHO');
}
function seedOf(){return state.word+(state.meta?.colors.join('')||'');}
function create(i){return D.propuesta(state.word,i,state.meta);}
// La foto del estado que se ve (la del inicio o la del proyecto), ya decodificada si se vio antes.
function loadPhoto(){
  const rev=++readRevision,id=state.fotoId||null;
  if(id&&photo?.__fotoId===id)return;
  photo=P.imagenYa(id);editorDirty=true;for(const q of pictures)q.ms=null;
  if(photo||!id){alMeta();return;}
  P.imagen(id).then(im=>{if(rev!==readRevision||!im)return;photo=im;alMeta();editorDirty=true;for(const q of pictures)q.ms=null;});
}
function alMeta(){
  if(!photo||state.meta)return;
  state.meta=Entrada.photo(photo);if(state.doc)state.doc.photoMeta=state.meta;if(state.view==='home')buildGallery();
}
// Una imagen del aparato: la foto de las propuestas o de la pieza, o (destino «fondo») la imagen de fondo de la pieza.
async function ingest(file,destino='foto'){
  if(!file?.type?.startsWith('image/')){status('ELIGE UNA IMAGEN');return;}
  const rev=++ingestRevision,fondo=destino==='fondo'&&state.view==='editor',url=URL.createObjectURL(file);status('ABRIENDO FOTO');
  try{
    const im=new Image();im.src=url;await im.decode();if(rev!==ingestRevision)return;
    const c=document.createElement('canvas'),r=Math.min(1,(fondo?1600:900)/Math.max(im.width,im.height));
    c.width=Math.max(1,Math.round(im.width*r));c.height=Math.max(1,Math.round(im.height*r));c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    const blob=await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('foto')),'image/jpeg',fondo?.85:.76));c.width=0;c.height=0;
    const id=await P.guardaFoto(blob),img=await P.imagen(id);
    if(!img)throw new Error('foto');if(rev!==ingestRevision)return;
    if(fondo){
      checkpoint();state.doc.fondo={...(state.doc.fondo||{}),tipo:'imagen',fotoId:id,x:.5,y:.5,escala:1};
      editorDirty=true;saved();drawRail();status('FONDO LISTO');return;
    }
    const meta=Entrada.photo(img);checkpoint();state.meta=meta;state.fotoId=id;
    if(state.view!=='editor')state.library={};
    if(state.doc){state.doc.photoMeta=meta;state.doc.sourceWord=undefined;state.versions=[];state.pos=0;D.arrange(state.doc);}
    photo=img;editorDirty=true;saved();show();status('FOTO LISTA');
  }catch{status('NO SE PUDO LEER LA FOTO');}finally{URL.revokeObjectURL(url);}
}
function btn(label,fn,desc=label){
  const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-label',desc);b.title=desc;b.onclick=fn;return b;
}
const homeUndo=btn('↶',()=>undo(),'Deshacer');homeUndo.id='homeUndo';document.querySelector('.entry').prepend(homeUndo);
$('file').onchange=e=>{if(e.target.files.length)ingest(e.target.files[0],destinoFoto);destinoFoto='foto';e.target.value='';};
$('pick').onclick=()=>{destinoFoto='foto';$('file').click();};
$('seed').onfocus=()=>{$('seed').select();};
let inputBase=null;
$('seed').onbeforeinput=()=>{if(inputBase===null){checkpoint();inputBase=state.word;}};
$('seed').onblur=()=>{inputBase=null;};
$('seed').oninput=e=>{state.word=e.target.value;buildGallery();saved();};
$('seed').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
// PROYECTOS. Abrir una propuesta crea un proyecto; la propuesta que ya se abrió con esta palabra y esta foto
// vuelve a su proyecto. El editor tiene su propio deshacer (el del proyecto, que se guarda con él).
function estadoDe(rec){
  const r=copy({...rec,mini:null});
  return {id:r.id,view:'editor',word:r.word,fotoId:r.fotoId||null,meta:r.meta||null,doc:r.doc,pick:r.pick||0,versions:r.versions||[],pos:r.pos||0,
    sheet:!!r.sheet,aux:r.aux||undefined,uiCategory:r.uiCategory||undefined,ui:r.ui||null,pasado:r.pasado||[],futuro:r.futuro||[]};
}
function entra(s){
  if(state.view!=='editor')histInicio={previous,future};
  previous=s.pasado||[];future=s.futuro||[];delete s.pasado;delete s.futuro;
  state=s;state.view='editor';ultimo=s.id;
  mode=s.ui?.mode||'pal';selected=s.ui?.selected||null;zoom=s.ui?.zoom||1;panel='';writing=false;gesture=null;lastTap=null;
  show();loadPhoto();guardaInicio();
}
async function abreProyecto(id){
  const rec=proyectos.get(id);if(!rec)return;
  if(state.view==='editor'){if(state.id===id)return;persiste();}
  await P.prepara(rec).catch(()=>{});   // (con su foto y su fondo listos, la pieza no aparece primero sin ellos)
  if(proyectos.get(id)!==rec&&!proyectos.has(id))return;
  entra(estadoDe(proyectos.get(id)));
}
function sale(vista){
  if(state.view==='editor'){persiste();if(reelURL){URL.revokeObjectURL(reelURL);reelURL=null;}$('reelPreview')?.remove();}
  writing=false;panel='';selected=null;gesture=null;
  if(state!==inicio){state=inicio;({previous,future}=histInicio);}
  inicio.view=vista;show();loadPhoto();guardaInicio();
}
const irA=vista=>{if(state.view===vista)return;sale(vista);};
function avisaTope(){
  const n=P.TOPE;if(state.view!=='proyectos')sale('proyectos');
  status(n+' / '+n+' · BORRA UNO');   // (corto: en el teléfono cabe entero junto al botón)
}
function openCard(i){
  const link=inicio.library?.[i],rec=link&&link.word===inicio.word&&proyectos.get(link.proyecto);
  if(rec&&(rec.fotoId||null)===(inicio.fotoId||null)){abreProyecto(rec.id);return;}
  if(proyectos.size>=P.TOPE){avisaTope();return;}
  const d=create(i);d.sourceWord=inicio.word;
  const s={id:P.nuevoId(),view:'editor',word:inicio.word,fotoId:inicio.fotoId||null,meta:inicio.meta||null,doc:d,pick:i,versions:[],pos:0,sheet:false,ui:null};
  inicio.library||={};inicio.library[i]={word:inicio.word,proyecto:s.id};
  entra(s);sucio=true;persiste();
}
// Las tarjetas se arman una vez; al cambiar la palabra o la foto solo cambian de propuesta. No se dibujan aquí: quedan
// pendientes y el bucle las pinta de a pocas por cuadro, para que escribir no espere a ocho dibujos por letra.
function buildGallery(){
  const host=$('gallery'),pos=host.scrollLeft||state.galleryX||0,hechas=pictures.length===8&&pictures.every(q=>q.c.isConnected);
  if(!hechas){host.replaceChildren();pictures=[];}
  for(let page=0;page<2;page++){
    const div=hechas?null:document.createElement('section');if(div){div.className='page';host.append(div);}
    for(let j=0;j<4;j++){
      const i=page*4+j,link=state.library?.[i],rec=link?.word===state.word&&proyectos.get(link.proyecto);
      const d=rec&&(rec.fotoId||null)===(state.fotoId||null)?rec.doc:create(i);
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
// MIS PROYECTOS: la galería de lo guardado, el más reciente primero. Tocar uno lo retoma; «⋯» da sus acciones abajo.
let elegido=null,renombrando=false,borrado=null,haciendoMinis=false;
const urlsMini=new Map(),meses=['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
const ordenados=()=>[...proyectos.values()].sort((a,b)=>(b.cambiado||0)-(a.cambiado||0));
function urlMini(p){
  if(!p.mini)return '';
  let e=urlsMini.get(p.id);
  if(!e||e.blob!==p.mini){if(e)URL.revokeObjectURL(e.url);e={blob:p.mini,url:URL.createObjectURL(p.mini)};urlsMini.set(p.id,e);}
  return e.url;
}
function fechaCorta(ms){
  const f=new Date(ms),hoy=new Date(),dos=n=>String(n).padStart(2,'0');
  if(f.toDateString()===hoy.toDateString())return 'HOY '+dos(f.getHours())+':'+dos(f.getMinutes());
  return f.getDate()+' '+meses[f.getMonth()]+(f.getFullYear()!==hoy.getFullYear()?' '+f.getFullYear():'');
}
function cabecera(){
  const n=proyectos.size,b=$('verProyectos'),casi=n>=P.TOPE-5;
  b.hidden=!n&&state.view!=='proyectos';$('cuenta').textContent=casi?n+' / '+P.TOPE:String(n);b.classList.toggle('casi',casi);
  b.setAttribute('aria-current',state.view==='proyectos'?'page':'false');
}
function pintaProyectos(){
  const host=$('lista'),lista=ordenados(),n=lista.length;host.replaceChildren();
  const nuevo=btn('',()=>{if(proyectos.size>=P.TOPE){avisaTope();return;}irA('home');},'Nueva identidad');
  nuevo.className='proyecto nuevo';nuevo.classList.toggle('lleno',n>=P.TOPE);nuevo.innerHTML='<span class="cruz" aria-hidden="true">＋</span><span class="pie"><b>NUEVA</b></span>';host.append(nuevo);
  for(const p of lista){
    const card=document.createElement('div');card.className='proyecto';card.dataset.id=p.id;card.classList.toggle('elegido',p.id===elegido);
    const abre=btn('',()=>abreProyecto(p.id),'Abrir '+p.nombre);abre.className='abre';
    const img=new Image();img.alt='';img.decoding='async';if(p.mini)img.src=urlMini(p);abre.append(img);
    const pie=document.createElement('div');pie.className='pie';
    const texto=document.createElement('span'),b=document.createElement('b'),fecha=document.createElement('small');
    b.textContent=p.nombre;fecha.textContent=fechaCorta(p.cambiado||p.creado);texto.append(b,fecha);
    const mas=btn('⋯',()=>elige(p.id),'Acciones de '+p.nombre);mas.className='mas';mas.setAttribute('aria-pressed',String(p.id===elegido));
    pie.append(texto,mas);card.append(abre,pie);host.append(card);
  }
  const tope=$('tope');tope.textContent=n+' / '+P.TOPE;tope.classList.toggle('casi',n>=P.TOPE-5);tope.classList.toggle('lleno',n>=P.TOPE);
  pintaAcciones();asegurarMinis();
}
function pintaMini(p){const img=document.querySelector('#lista [data-id="'+CSS.escape(p.id)+'"] img');if(img&&p.mini)img.src=urlMini(p);}
// Las miniaturas que falten (proyectos que llegaron del borrador de antes) se hacen de a una por cuadro.
async function asegurarMinis(){
  if(haciendoMinis)return;haciendoMinis=true;
  try{
    for(const p of ordenados()){
      if(p.mini||proyectos.get(p.id)!==p)continue;
      const {foto}=await P.prepara(p).catch(()=>({foto:null}));
      await new Promise(ok=>requestAnimationFrame(ok));
      try{p.mini=await hazMini(p.doc,foto);if(proyectos.get(p.id)===p)await P.guarda(p);}catch(_){}
      pintaMini(p);
    }
  }finally{haciendoMinis=false;}
}
function elige(id){
  elegido=elegido===id?null:id;renombrando=false;
  for(const card of document.querySelectorAll('#lista .proyecto[data-id]')){const si=card.dataset.id===elegido;card.classList.toggle('elegido',si);card.querySelector('.mas').setAttribute('aria-pressed',String(si));}
  pintaAcciones();
}
function pintaAcciones(){
  const bar=$('acciones');bar.replaceChildren();
  if(borrado){
    const aviso=document.createElement('span');aviso.className='aviso';aviso.textContent='«'+borrado.rec.nombre+'» BORRADO';
    bar.append(aviso,btn('↶ DESHACER',deshazBorrado,'Deshacer el borrado'));bar.hidden=false;return;
  }
  const p=elegido&&proyectos.get(elegido);bar.hidden=!p;if(!p)return;
  if(renombrando){
    const field=document.createElement('input');field.value=p.nombre;field.maxLength=60;field.autocomplete='off';field.setAttribute('aria-label','Nombre del proyecto');
    field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();renombra(p.id,field.value);}else if(e.key==='Escape'){renombrando=false;pintaAcciones();}};
    field.onblur=()=>renombra(p.id,field.value);
    const listoB=btn('LISTO',()=>renombra(p.id,field.value));listoB.onpointerdown=e=>e.preventDefault();
    bar.append(field,listoB);field.focus({preventScroll:true});field.select();return;
  }
  bar.append(btn('×',()=>elige(null),'Cerrar las acciones'),btn('RENOMBRAR',()=>{renombrando=true;pintaAcciones();},'Renombrar '+p.nombre),
    btn('DUPLICAR',()=>duplicaProyecto(p.id),'Duplicar '+p.nombre),btn('BORRAR',()=>borraProyecto(p.id),'Borrar '+p.nombre));
}
function renombra(id,texto){
  if(!renombrando)return;renombrando=false;
  const p=proyectos.get(id);if(!p){pintaAcciones();return;}
  const limpio=texto.replace(/\s+/g,' ').trim().slice(0,60);
  p.nombrado=!!limpio;p.nombre=limpio||tituloDe(p.doc,p.word);elegido=null;
  P.guarda(p).catch(()=>status('NO SE GUARDÓ'));pintaProyectos();status('NOMBRE · '+p.nombre);
}
async function duplicaProyecto(id){
  if(proyectos.size>=P.TOPE){avisaTope();return;}
  try{
    await cola;const otro=await P.duplica(id);if(!otro)return;
    proyectos.set(otro.id,otro);elegido=otro.id;pintaProyectos();cabecera();$('lista').scrollTop=0;status('DUPLICADO · '+otro.nombre);
  }catch(e){if(e?.codigo==='TOPE')avisaTope();else status('NO SE PUDO DUPLICAR');}
}
function borraProyecto(id){
  const rec=proyectos.get(id);if(!rec)return;
  if(borrado)clearTimeout(borrado.reloj);
  const enlaces=Object.entries(inicio.library||{}).filter(([,l])=>l?.proyecto===id);
  for(const [i] of enlaces)delete inicio.library[i];
  proyectos.delete(id);elegido=null;renombrando=false;
  borrado={rec,enlaces,reloj:setTimeout(()=>{borrado=null;pintaAcciones();},6000)};
  P.borra(id).catch(()=>{});guardaInicio();pintaProyectos();cabecera();status('«'+rec.nombre+'» BORRADO');
}
function deshazBorrado(){
  if(!borrado)return;const {rec,enlaces}=borrado;clearTimeout(borrado.reloj);borrado=null;
  proyectos.set(rec.id,rec);for(const [i,l] of enlaces)inicio.library[i]=l;
  P.guarda(rec).catch(()=>status('NO SE GUARDÓ'));guardaInicio();pintaProyectos();cabecera();status('DE VUELTA · '+rec.nombre);
}
$('verProyectos').onclick=()=>irA('proyectos');
function show(){
  if(state.view==='editor'&&!state.doc)state.view='home';
  const v=state.view;$('home').hidden=v!=='home';$('proyectos').hidden=v!=='proyectos';$('editor').hidden=v!=='editor';
  $('seed').value=inicio.word;updateUndo();cabecera();
  if(v==='home'){buildGallery();$('gallery').onscroll();status(lugar()||'ARCHIVO LOCAL');}
  else if(v==='proyectos'){pintaProyectos();status(lugar()||'ARCHIVO LOCAL');}
  else{status(lugar()||'GUARDADO EN EL APARATO');drawRail();resizeArt();info();}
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
  Colores.alElegir();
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
        const t0=performance.now();
        boxes=D.draw(art,state.doc,photo,t,selected,gesture);
        paso=D.clamp(paso*.8+.2*2.4*(performance.now()-t0),85,400);lastFrame=ms;editorDirty=false;
      }else Tiras.paint(t,ms);
    }else if(state.view==='home'){
      const host=$('gallery'),page=Math.floor(host.scrollLeft/Math.max(1,host.clientWidth));
      const todas=matchMedia('(min-width:821px)').matches||host.scrollLeft%host.clientWidth>1,t0=performance.now();
      for(let n=0;n<pictures.length;n++){
        const k=(ronda+n)%pictures.length,q=pictures[k];
        if(q.ms!=null&&(!(todas||Math.floor(k/4)===page)||ms-q.ms<85))continue;   // (las que no se ven se pintan una vez, para que al deslizar ya estén)
        D.draw(q.c,{...q.d,format:0},photo,t);q.ms=ms;
        if(performance.now()-t0>=7){ronda=(k+1)%pictures.length;break;}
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
  Tiras.layout();$('deskColor').replaceChildren();
  if(panel==='color'){Colores.pinta(rail,matchMedia('(min-width:821px)').matches?$('deskColor'):$('mobileTools'));return;}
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
    let commands=[['ABRIR EN CAPAS',abrirEnCapas],['ACOMODO',()=>{state.aux='layout';panel='aux';drawRail();}],['GRÁFICO',()=>{state.aux='kit';panel='aux';drawRail();}],['FORMATOS',()=>{panel='';Tiras.toggle();}]];
    commands.push(['ESCRIBIR',()=>{if(!object()||object().role==='graphic')selected=d.objects.find(o=>o.role==='title')?.id;write();}],['PROFUNDIDAD',()=>{if(!object())selected=d.objects[0]?.id;panel='depth';drawRail();info();}],['COLOR',()=>Colores.abre()],['FOTO',()=>{destinoFoto='foto';$('file').click();}],['CARRETE',openReel],['JUEGO COMPLETO',()=>sacar(true)],['REHACER',()=>undo(true)],['DUPLICAR',duplicate]);
    rail.append(btn('‹',closePanel,'Volver a estilos'),menu(commands));return;
  }
}
function write(){const o=object();if(!o||o.role==='graphic')return;writing=true;panel='write';info();drawRail();}
function depth(by){
  const list=state.doc.objects,i=list.findIndex(o=>o.id===selected),j=D.clamp(i+by,0,list.length-1);if(i<0||i===j)return;
  checkpoint();list.splice(j,0,list.splice(i,1)[0]);saved();info();editorDirty=true;
}
$('back').onclick=()=>sale('home');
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
    if(!d.locks.pal)delete d.paleta;   // (la paleta propia se queda solo si la paleta está fija)
    D.arrange(d);state.doc=d;versions.push(copy(d));
  }
  state.pos=dest;selected=null;panel='';lastTap=null;editorDirty=true;drawRail();info();saved();
}
$('other').onclick=()=>proposal(1,true);
$('formatSheet').onclick=Tiras.toggle;
$('aCapas').onclick=abrirEnCapas;
$('selection').onclick=()=>{panel=panel==='menu'?'':'menu';drawRail();};
async function openReel(){try{reel=await Carrete.all();gameIndex=0;reelFile=0;panel='reel';drawRail();}catch{status('CARRETE NO DISPONIBLE');}}
// Al carrete de FLIP, abierto en esta toma (sesion.js lo lee al volver). La sesión de la app se refresca para que
// vuelva a donde estaba, sin portada, aunque aquí haya pasado un buen rato.
async function verEnCarrete(f){
  try{sessionStorage.setItem('flip.carrete.ver',String(f.id));const s=JSON.parse(localStorage.getItem('flip.sesion')||'null');if(s&&typeof s==='object'){s.t=Date.now();localStorage.setItem('flip.sesion',JSON.stringify(s));}}catch(_){}
  sucio=true;await persiste();location.href='../';
}
// La pieza a ESTUDIO › CAPAS de FLIP, como una capa más (identidad-capa.js la pone o la enfoca al llegar; sesion.js
// lleva a CAPAS). Se guarda antes de irse.
async function abrirEnCapas(){
  if(state.view!=='editor'||!state.id)return;
  try{
    sessionStorage.setItem('flip.capas.identidad',state.id);
    let s=null;try{s=JSON.parse(localStorage.getItem('flip.sesion')||'null');}catch(_){}
    localStorage.setItem('flip.sesion',JSON.stringify({...(s&&typeof s==='object'?s:{}),v:s?.v||1,t:Date.now(),modulo:'edit'}));
  }catch(_){}
  sucio=true;await persiste();location.href='../';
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
  if(Colores.encuadrando()){   // (con la imagen de fondo en el color: un dedo la mueve, dos la acercan)
    const f=state.doc.fondo,recorded=!!gesture?.recorded;
    if(points.size===2){const [a,b]=[...points.values()];gesture={encuadre:true,recorded,pinch:{dist:Math.max(2,gap(a,b)),escala:f.escala||1}};}
    else if(points.size===1)gesture={encuadre:true,p,x:f.x??.5,y:f.y??.5,recorded:false};
    return;
  }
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
  if(g.encuadre){encuadra(g,p);return;}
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
  if(g.encuadre){
    if(points.size===1){const [q]=[...points.values()],f=state.doc.fondo;gesture={encuadre:true,p:q,x:f.x??.5,y:f.y??.5,recorded:g.recorded};return;}
    if(!points.size){gesture=null;if(g.recorded){saved();const r=document.querySelector('.encuadre input[type=range]');if(r)r.value=String(state.doc.fondo?.escala||1);}}
    return;
  }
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
  if(Colores.encuadrando()){
    if(!wheelCount)checkpoint();clearTimeout(wheelCount);wheelCount=setTimeout(()=>{wheelCount=0;},250);
    state.doc.fondo.escala=D.clamp((state.doc.fondo.escala||1)*(e.deltaY<0?1.06:1/1.06),1,4);saved();editorDirty=true;return;
  }
  if(o&&(e.altKey||e.shiftKey)){
    if(!wheelCount)checkpoint();clearTimeout(wheelCount);wheelCount=setTimeout(()=>{wheelCount=0;},250);
    if(e.shiftKey)o.angle+=Math.sign(e.deltaY)*.06;else o.scale=D.clamp(o.scale*(e.deltaY<0?1.05:.95),.12,3);
    D.arrange(state.doc,selected);saved();editorDirty=true;
  }else{zoom=D.clamp(zoom*(e.deltaY<0?1.1:.91),.5,2.2);resizeArt();}
},{passive:false});let wheelCount=0;
function encuadra(g,p){
  const f=state.doc.fondo,im=D.fotos.get(f?.fotoId);if(!im)return;
  if(g.pinch){
    if(points.size!==2)return;
    const [a,b]=[...points.values()];recordGesture(g);f.escala=D.clamp(g.pinch.escala*gap(a,b)/g.pinch.dist,1,4);editorDirty=true;return;
  }
  if(!g.recorded&&gap(p,g.p)<3)return;
  recordGesture(g);
  const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,v=D.encuadre(f,iw,ih,p.w,p.h);
  f.x=D.clamp(g.x-(p.x-g.p.x)/v.cubre/iw,v.sw/2/iw,1-v.sw/2/iw);f.y=D.clamp(g.y-(p.y-g.p.y)/v.cubre/ih,v.sh/2/ih,1-v.sh/2/ih);editorDirty=true;
}
function duplicate(source=object()){
  if(!source)return;if(state.doc.objects.length>=12){status('12 OBJETOS EN LA MUESTRA');return;}
  checkpoint();const o=copy(source);o.id=crypto.randomUUID?.()||String(Date.now());o.dx+=.045;o.dy+=.05;
  state.doc.objects.push(o);selected=o.id;D.arrange(state.doc,selected);saved();closePanel();editorDirty=true;
}
window.addEventListener('keydown',e=>{
  const cmd=e.metaKey||e.ctrlKey,input=e.target.matches('input,textarea');if(input)return;
  if(cmd&&e.key.toLowerCase()==='z'&&state.view==='proyectos'){e.preventDefault();if(!e.shiftKey)deshazBorrado();return;}   // (en la lista solo se deshace un borrado)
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
  if(image){e.preventDefault();if(state.view!=='proyectos')ingest(image.getAsFile());return;}
  if(e.target.matches('input,textarea')||state.view!=='editor')return;
  if(copiedObject&&e.clipboardData.getData('application/x-estudio-objeto')===copiedObject.id){e.preventDefault();duplicate(copiedObject);}
});
window.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});window.addEventListener('drop',e=>{e.preventDefault();if(state.view!=='proyectos')ingest(e.dataTransfer.files[0]);});
window.addEventListener('pagehide',()=>{persiste();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)persiste();});
// Una imagen de fondo que Dibujo pide y aún no está: se carga y la pieza (y las tarjetas) se vuelven a pintar.
D.falta=id=>{P.imagen(id).then(im=>{if(!im)return;editorDirty=true;for(const q of pictures)q.ms=null;});};
const leeJSON=k=>{try{return JSON.parse(localStorage.getItem(k));}catch(_){return null;}};
// El borrador único de antes (localStorage, fotos en texto) pasa a proyectos: el que estaba abierto y las otras
// propuestas que se habían abierto con él. Sin IndexedDB, el borrador nuevo guarda el último proyecto así mismo.
async function migra(b){
  const fotoDe=async src=>{if(!src)return null;try{return await P.guardaFoto(await (await fetch(src)).blob());}catch(_){return null;}};
  if(b?.v===3){
    for(const [id,src] of Object.entries(b.fotos||{}))if(src)try{await P.guardaFoto(await (await fetch(src)).blob(),id);}catch(_){}
    if(b.proyecto?.doc)await P.guarda(b.proyecto).catch(()=>{});
    return b.inicio||null;
  }
  const s=b?.v===2&&Array.isArray(b.photos)&&b.now?{...b.now,photo:b.photos[b.now.photo]||''}:b;
  if(!s||s.word==null)return null;
  const fotoId=await fotoDe(s.photo),ahora=Date.now(),hechos=[];
  const out={v:3,word:s.word,fotoId,meta:s.meta||null,library:{},galleryX:s.galleryX||0,vista:'home',abierto:null};
  const nuevo=(doc,word,pick,versions,pos,extra={})=>({id:P.nuevoId(),v:1,nombre:tituloDe(doc,word),nombrado:false,creado:ahora-hechos.length,cambiado:ahora-hechos.length,
    doc,fotoId,word,meta:s.meta||null,pick,versions:versions||[],pos:pos||0,sheet:!!extra.sheet,aux:extra.aux||null,uiCategory:extra.uiCategory||null,ui:extra.ui||null,pasado:[],futuro:[],mini:null});
  if(s.doc&&Array.isArray(s.doc.objects)){
    const p=nuevo(s.doc,s.doc.sourceWord??s.word,s.pick||0,s.versions,s.pos,s);hechos.push(p);
    if(s.view==='editor'){out.vista='editor';out.abierto=p.id;}
    if(s.doc.sourceWord===s.word)out.library[p.pick]={word:s.word,proyecto:p.id};
  }
  for(const [i,e] of Object.entries(s.library||{})){
    if(!e?.doc||!Array.isArray(e.doc.objects)||hechos.some(h=>h.pick===+i&&h.word===e.word))continue;
    const p=nuevo(e.doc,e.word??s.word,+i,e.versions,e.pos);hechos.push(p);
    if(e.word===s.word&&!out.library[i])out.library[i]={word:s.word,proyecto:p.id};
  }
  for(const p of hechos.slice(0,P.TOPE))await P.guarda(p);
  return out;
}
async function arranca(){
  await P.inicia();
  let guardado=leeJSON(llaveInicio);
  const viejo=leeJSON(key);
  if(viejo){
    try{const m=await migra(viejo);if(m)guardado={...m,galleryX:guardado?.galleryX??m.galleryX};if(P.modo()==='idb')localStorage.removeItem(key);}
    catch(err){console.error(err);}
  }
  for(const p of await P.lista().catch(()=>[]))proyectos.set(p.id,p);
  const g=guardado&&typeof guardado.word==='string'?guardado:{};
  Object.assign(inicio,{word:g.word??inicio.word,fotoId:g.fotoId||null,meta:g.meta||null,library:g.library&&typeof g.library==='object'?g.library:{},galleryX:g.galleryX||0});
  if(inicio.fotoId&&!(await P.imagen(inicio.fotoId))){inicio.fotoId=null;inicio.meta=null;}
  listo=true;
  // (EDITAR A FONDO desde una capa de CAPAS: se abre ese proyecto)
  let pedido=null;try{pedido=sessionStorage.getItem('flip.estudio2.abrir');sessionStorage.removeItem('flip.estudio2.abrir');}catch(_){}
  const abierto=proyectos.get(pedido)||g.vista==='editor'&&proyectos.get(g.abierto);
  if(abierto)await abreProyecto(abierto.id);
  else{inicio.view=g.vista==='proyectos'&&proyectos.size?'proyectos':'home';show();loadPhoto();}
  delete document.body.dataset.cargando;
  requestAnimationFrame(animate);
  if(P.modo()==='idb')P.limpia([inicio.fotoId]).catch(()=>{});
  const rememberedReel=state.view==='editor'&&state.ui?.view==='reel'?{...state.ui}:null;
  if(rememberedReel)Carrete.all().then(items=>{const i=items.findIndex(g=>g.id===rememberedReel.reelId);
    if(i>=0&&state.view==='editor'){reel=items;gameIndex=i;reelFile=rememberedReel.reelFile||0;panel='reel';drawRail();}
  }).catch(()=>{});
}
arranca();
