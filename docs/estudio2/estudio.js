'use strict';
const $=id=>document.getElementById(id), D=Dibujo, P=flipProyectos;
const key='flip.estudio2.borrador', llaveInicio='flip.estudio2.inicio', copy=v=>structuredClone(v);
// Dos estados: el del inicio (la portada: NUEVO, MIS PROYECTOS y las PLANTILLAS) y el del proyecto abierto en el
// editor. `state` es el que se ve; cada uno lleva su propio deshacer. Los proyectos viven en el aparato (flipProyectos)
// y aquí, en `proyectos`.
let inicio={view:'home',word:'UMBRAL',fotoId:null,meta:null,library:{},galleryX:0},state=inicio;
let photo=null,selected=null,panel='',zoom=1,destinoFoto='foto';
let reelFile=0,reelURL=null;
let previous=[],future=[],pictures=[],boxes=[],editorDirty=true,gesture=null,writing=false,exporting=false,game=null,gameIndex=0,reel=[],lastTap=null;
let copiedObject=null,readRevision=0,ingestRevision=0,histInicio={previous:[],future:[]},listo=false,ultimo=null;
const proyectos=new Map();
// La línea de estado (fuera del editor). Dentro del editor no hay línea fija: solo un aviso cuando algo falla, al sacar
// y al borrar (con DESHACER a la mano).
let relojAviso=0;
function status(s){
  $('status').textContent=s;
  if(state?.view!=='editor')return;
  const borrado=/^BORRADO/.test(s);
  if(!borrado&&!/NO SE|SIN ESPACIO|SIN ARCHIVO|BORRA UNA|BORRA UNO|QUITA UNA|LLENO|SACANDO|EN EL CARRETE|ELIGE UNA|TODAVÍA|NO ABRE|RAW|SIN ESPACIO/.test(s))return;
  const a=$('aviso');a.replaceChildren();const t=document.createElement('span');t.textContent=borrado?'BORRADO':s;a.append(t);
  if(borrado){const b=btn('↶ DESHACER',()=>{ocultaAviso();undo();},'Deshacer el borrado');b.id='avisoDeshacer';a.append(b);}
  // (SACAR es un toque: el aviso dice dónde quedó y VER abre lo sacado; dura lo bastante para tocarlo)
  const enCarrete=/^EN EL CARRETE/.test(s);
  if(enCarrete){t.textContent='EN EL CARRETE';const v=btn('VER ›',()=>{ocultaAviso();openReel();},'Ver lo sacado');v.id='avisoVer';a.append(v);}
  a.hidden=false;document.body.classList.add('con-aviso');clearTimeout(relojAviso);relojAviso=setTimeout(ocultaAviso,borrado?6000:/SACANDO/.test(s)?20000:enCarrete?6000:2800);
}
// (el aviso va en su propio renglón, entre la pieza y la banda: no tapa la pieza ni ninguna tecla)
function ocultaAviso(){$('aviso').hidden=true;document.body.classList.remove('con-aviso');}
const lugar=()=>P.modo()==='memoria'?'SIN ARCHIVO · SOLO QUEDA EL ÚLTIMO':null;
const tituloDe=(doc,word)=>(doc?.objects?.find(o=>o.role==='title'&&!o.oculta)?.text||doc?.objects?.find(o=>o.tipo==='texto'&&o.texto?.trim())?.texto.trim().split('\n')[0]||word||'PIEZA').trim()||'PIEZA';
// GUARDAR. Cada cambio llama a saved(); se guarda medio segundo después del último (y al salir del editor, al
// cambiar de página o al ocultarse): el inicio en localStorage (es chico) y el proyecto con su miniatura en el aparato.
let relojGuardar=0,sucio=false,cola=Promise.resolve();
function saved(){sucio=true;clearTimeout(relojGuardar);relojGuardar=setTimeout(persiste,500);}
function registroDe(s){
  const viejo=proyectos.get(s.id),ahora=Date.now();
  const r=copy({id:s.id,v:1,nombre:viejo?.nombrado?viejo.nombre:tituloDe(s.doc,s.word),nombrado:!!viejo?.nombrado,creado:viejo?.creado||ahora,cambiado:ahora,
    doc:s.doc,fotoId:s.fotoId||null,word:s.word,meta:s.meta||null,pick:s.pick||0,versions:s.versions||[],pos:s.pos||0,sheet:!!s.sheet,aux:s.aux||null,uiCategory:s.uiCategory||null,
    ui:{selected,zoom,view:panel==='reel'?'reel':'',reelId:reel[gameIndex]?.id,reelFile},pasado:previous.slice(-12),futuro:future.slice(-12)});
  r.mini=viejo?.mini||null;return r;
}
function guardaInicio(){
  const v={v:3,word:inicio.word,fotoId:inicio.fotoId||null,meta:inicio.meta||null,library:inicio.library||{},galleryX:inicio.galleryX||0,
    vista:state.view,abierto:state.view==='editor'?state.id:null,t:Date.now()};
  try{localStorage.setItem(llaveInicio,JSON.stringify(v));}catch(_){}
}
let enVuelo=null;   // la última pieza mandada a guardar que la base aún no confirma
function persiste(urgente){
  clearTimeout(relojGuardar);relojGuardar=0;
  if(!listo)return cola;
  guardaInicio();
  if(state.view==='editor'&&state.id&&sucio){
    const rec=registroDe(state);proyectos.set(rec.id,rec);ultimo=rec.id;enVuelo=rec;
    let mini=null;try{mini=hazMini(rec.doc,photo);}catch(_){}
    cola=cola.then(async()=>{
      if(mini)rec.mini=await mini.catch(()=>rec.mini);
      await P.guarda(rec);
      if(enVuelo===rec)enVuelo=null;
      if(state.view!=='editor')pintaMini(rec);
    }).catch(err=>{
      console.error(err);if(enVuelo===rec)enVuelo=null;
      if(err?.codigo==='TOPE'){proyectos.delete(rec.id);status(P.TOPE+' / '+P.TOPE+' · BORRA UNO');}
      else status('NO SE GUARDÓ · SIN ESPACIO');
    });
  }
  sucio=false;
  // La página se cierra o se oculta y la última pieza mandada a guardar todavía no está en la base (la escritura de
  // siempre espera a la miniatura y pregunta antes de escribir: dos vueltas que ya no llegan). Se escribe en el acto,
  // con la miniatura que tenía; si la página sigue viva, la de siempre llega después con la nueva.
  if(urgente===true&&enVuelo)P.guardaYa(enVuelo,proyectos.size<=P.TOPE);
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
function updateUndo(){$('undo').disabled=!previous.length;$('homeUndo').disabled=!previous.length;$('redo').disabled=!future.length;}
function undo(redo=false){
  if(writing)Gestos.termina();
  const from=redo?future:previous,to=redo?previous:future;if(!from.length)return;
  const capas=panel==='capas';
  Riel.sueltaHerramienta();Gestos.reinicia();
  to.push(copy(state));state=from.pop();if(state.view!=='editor')inicio=state;
  selected=null;panel=state.view==='editor'&&capas?'capas':'';writing=false;gesture=null;lastTap=null;show();loadPhoto();saved();status(redo?'REHECHO':'DESHECHO');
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
  // (un video para el fondo lo recibe video.js: Fondo.archivo, CONTRATO §7)
  if(destino==='fondo'&&file?.type?.startsWith('video/')&&state.view==='editor'&&typeof Fondo!=='undefined'&&typeof Fondo?.archivo==='function'){Fondo.archivo(file);return;}
  if(flipCrudo.es(file)){const jpg=await deCrudo(file);if(jpg)await ingest(jpg,destino);return;}
  if(!file?.type?.startsWith('image/')){status('ELIGE UNA IMAGEN');return;}
  const rev=++ingestRevision,fondo=destino==='fondo'&&state.view==='editor',capa=destino==='capa'&&state.view==='editor',url=URL.createObjectURL(file);status('ABRIENDO FOTO');
  try{
    const im=new Image();im.src=url;await im.decode();if(rev!==ingestRevision)return;
    const c=document.createElement('canvas'),r=Math.min(1,(fondo?4096:capa?1600:900)/Math.max(im.width,im.height));
    c.width=Math.max(1,Math.round(im.width*r));c.height=Math.max(1,Math.round(im.height*r));c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    const png=capa&&/png|webp|gif/.test(file.type);   // (una imagen con transparencia la conserva como capa)
    const tal=fondo&&/^image\/(jpeg|png|webp)$/.test(file.type)&&Math.max(im.width,im.height)<=4096;   // (FONDO: la foto tal cual hasta 4096, sin lienzo de por medio: SACAR › MÁXIMO la saca a su medida. salida-grande.js)
    const blob=tal?file:await flipCrudo.comprime(c,png?'image/png':'image/jpeg',fondo||capa?.85:.76);c.width=0;c.height=0;
    const id=await P.guardaFoto(blob),img=await P.imagen(id);
    if(!img)throw new Error('foto');if(rev!==ingestRevision)return;
    if(capa){   // IMAGEN: la foto como una capa más, al centro y elegida
      Riel.agrega(Lienzo.crea('imagen',{fotoId:id,aspecto:(img.naturalWidth||1)/(img.naturalHeight||1)},state.doc));status('IMAGEN LISTA');return;
    }
    if(fondo){
      checkpoint();state.doc.fondo={...(state.doc.fondo||{}),tipo:'imagen',fotoId:id,x:.5,y:.5,escala:1};
      editorDirty=true;saved();drawRail();status('FONDO LISTO');return;
    }
    const meta=Entrada.photo(img);checkpoint();state.meta=meta;state.fotoId=id;
    if(state.view!=='editor')state.library={};
    if(state.doc){state.doc.photoMeta=meta;state.doc.sourceWord=undefined;state.versions=[];state.pos=0;D.arrange(state.doc);}
    photo=img;editorDirty=true;saved();show();status('FOTO LISTA');
  }catch{status(noAbre(file));}finally{URL.revokeObjectURL(url);}
}
// LA PUERTA DE FUERA: una foto, un RAW o un video que no se tomó con FLIP (el botón de la portada, soltarlo, pegarlo o
// ⌘O). En la portada abre un proyecto a su proporción, con su nombre y para salir a su tamaño; con una pieza vacía
// abierta, la llena; con una pieza empezada, la foto entra como capa y el video como fondo. Varios a la vez: el primero
// es la base y los demás, capas.
const noAbre=f=>/\.(heic|heif)$/i.test(f?.name||'')||/hei[cf]/.test(f?.type||'')?'ESTE NAVEGADOR NO ABRE HEIC · PÁSALA A JPEG':'NO SE PUDO LEER LA FOTO';
const esVideoDe=f=>!!f&&(f.type?.startsWith('video/')||!f.type&&/\.(mp4|mov|m4v|webm)$/i.test(f.name||''));
async function deCrudo(file){
  status('ABRIENDO RAW');
  try{const r=await flipCrudo.abre(file);avisoCrudo='RAW · SU FOTO DE '+r.w+' × '+r.h;return new File([r.blob],file.name.replace(/\.[^.]+$/,'.jpg'),{type:'image/jpeg'});}
  catch(err){console.error(err);status(err?.codigo==='SIN_VISTA'?'ESTE RAW NO TRAE SU FOTO ADENTRO · PÁSALO A JPEG O TIFF':'NO SE PUDO LEER EL RAW');return null;}
}
let avisoCrudo='';
function nombraDe(file){
  const t=String(file?.name||'').replace(/\.[^.]+$/,'').replace(/[_\s]+/g,' ').trim().slice(0,60);if(!t||state.view!=='editor')return;
  const r={...registroDe(state),nombre:t,nombrado:true};proyectos.set(r.id,r);info();sucio=true;persiste();
}
const baseLibre=()=>state.view==='editor'&&!!state.doc&&!state.doc.objects.length&&!state.doc.fondo?.fotoId;
async function abreBase(file){
  let crudo=null;
  if(flipCrudo.es(file)){
    status('ABRIENDO RAW');crudo=await CrudoFilm.abre(file);
    if(crudo){avisoCrudo='RAW · PONLE UNA PELÍCULA Y SE REVELA DESDE EL SENSOR';file=new File([crudo.foto],file.name.replace(/\.[^.]+$/,'.jpg'),{type:'image/jpeg'});}
    else{file=await deCrudo(file);if(!file)return false;}
  }
  if(esVideoDe(file)){
    if(state.view==='editor'&&!baseLibre()){await Fondo.archivo(file);return true;}
    return await Fondo.archivo(file,{nueva:true});
  }
  if(!file?.type?.startsWith('image/')&&!/\.(jpe?g|png|webp|avif|gif|tiff?|heic|heif|bmp)$/i.test(file?.name||'')){status('ELIGE UNA FOTO O UN VIDEO');return false;}
  const rev=++ingestRevision,url=URL.createObjectURL(file);status('ABRIENDO FOTO');
  try{
    const im=new Image();im.src=url;await im.decode();if(rev!==ingestRevision)return false;
    const lado=Math.max(im.naturalWidth,im.naturalHeight);let blob=file;
    if(lado>4096||!/^image\/(jpeg|png|webp)$/.test(file.type)){
      const k=Math.min(1,4096/lado),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);
      const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(im,0,0,c.width,c.height);blob=await flipCrudo.comprime(c);c.width=0;c.height=0;
    }
    const id=await P.guardaFoto(blob),img=await P.imagen(id);if(!img)throw new Error('foto');if(rev!==ingestRevision)return false;
    const d=docEnBlanco();d.format=D.formatoPara(img.naturalWidth/img.naturalHeight,true);d.fondo={tipo:'imagen',fotoId:id,x:.5,y:.5,escala:1,...(crudo?{crudo:{fotoId:crudo.id,ev:crudo.ev}}:{})};
    if(SalidaGrande.medida(d))d.salida='max';
    if(baseLibre()){checkpoint();state.doc=d;selected=null;resizeArt();info();editorDirty=true;saved();drawRail();}
    else if(!enBlanco(d))return true;
    nombraDe(file);if(avisoCrudo){status(avisoCrudo);avisoCrudo='';}
    return true;
  }catch(err){console.error(err);status(noAbre(file));return false;}finally{URL.revokeObjectURL(url);}
}
async function abreDeFuera(files){
  const l=[...files].filter(Boolean);if(!l.length)return;
  let i=0;if(state.view!=='editor'||baseLibre()||esVideoDe(l[0])){if(!await abreBase(l[0]))return;i=1;}
  for(;i<l.length;i++){if(state.view!=='editor')return;if(esVideoDe(l[i]))continue;await ingest(l[i],'capa');}
}
function pideArchivo(){destinoFoto='abre';$('file').click();}
function btn(label,fn,desc=label){
  const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-label',desc);b.title=desc;b.onclick=fn;return b;
}
const homeUndo=btn('↶',()=>undo(),'Deshacer');homeUndo.id='homeUndo';document.querySelector('.entry').prepend(homeUndo);
$('file').onchange=e=>{if(e.target.files.length){if(destinoFoto==='abre')abreDeFuera([...e.target.files]);else ingest(e.target.files[0],destinoFoto);}destinoFoto='foto';e.target.value='';};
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
  selected=s.ui?.selected||null;zoom=1;panel='';writing=false;gesture=null;lastTap=null;
  if(selected&&!s.doc?.objects?.some(o=>o.id===selected))selected=null;
  Riel.sueltaHerramienta();Gestos.reinicia();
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
  if(state.view==='editor'){if(writing)Gestos.termina();Riel.sueltaHerramienta();Gestos.reinicia();persiste();if(reelURL){URL.revokeObjectURL(reelURL);reelURL=null;}$('reelPreview')?.remove();}
  writing=false;panel='';selected=null;gesture=null;
  if(state!==inicio){state=inicio;({previous,future}=histInicio);}
  inicio.view=vista;show();loadPhoto();guardaInicio();
}
function avisaTope(){
  const n=P.TOPE;if(state.view==='editor')sale('home');
  status(n+' / '+n+' · BORRA UNO');   // (corto: en el teléfono cabe entero junto al botón)
}
// EN BLANCO: un lienzo vacío con su fondo (papel), sin plantilla ni adornos; el primer toque escribe.
function docEnBlanco(){
  const d={style:{...D.identity('EN BLANCO',0),layout:7,edition:0,effect:0,motion:0,finish:0},format:0,locks:{},objects:[],round:0,photoMeta:null,
    paleta:['#f3eedd','#171b12','#e7442c','#263fb7','#dbef81'],fondo:{tipo:'liso'},adornos:false};
  return d;
}
function enBlanco(doc=docEnBlanco()){
  if(proyectos.size>=P.TOPE){avisaTope();return false;}
  const s={id:P.nuevoId(),view:'editor',word:'',fotoId:null,meta:null,doc,pick:0,versions:[],pos:0,sheet:false,ui:null};
  entra(s);sucio=true;persiste();return true;
}
// LA ENTRADA POR CONTRATO (CONTRATO §1): {que:'proyecto',id} · {que:'foto',fotoId,nombre?,medio?} · {que:'estampilla',
// design} · {que:'textura',id}. Devuelve true si dejó algo abierto. Lo que aún no sabe hacer la página (el video, la
// textura) pasa por su enganche (Fondo.video, Fondo.textura) si alguien lo registró; si no, queda la pieza en blanco.
async function atiende(p){
  try{
    if(p.que==='proyecto'){if(!proyectos.has(p.id))return false;await abreProyecto(p.id);return true;}
    const nombra=n=>{const t=String(n||'').replace(/\s+/g,' ').trim().slice(0,60);if(t){const r={...registroDe(state),nombre:t,nombrado:true};proyectos.set(r.id,r);info();}sucio=true;persiste();};
    if(p.que==='foto'&&p.medio==='video'){
      if(!enBlanco())return true;
      // (el video queda anotado en el proyecto: así la limpieza de fotos no lo borra mientras llega quien lo use)
      state.aux={...(state.aux||{}),video:{fotoId:p.fotoId,medio:'video'}};nombra(p.nombre);
      if(typeof Fondo!=='undefined'&&typeof Fondo?.video==='function')await Fondo.video(p.fotoId);
      else status('EL VIDEO TODAVÍA NO · PIEZA EN BLANCO');
      return true;
    }
    if(p.que==='foto'){
      const im=await P.imagen(p.fotoId);if(!im){status('NO SE ENCONTRÓ LA FOTO');return false;}
      const a=(im.naturalWidth||1)/(im.naturalHeight||1),d=docEnBlanco();
      d.format=D.formatoPara(a,true);   // (el formato más cercano a la foto, también los de cámara: entra sin recorte)
      d.fondo={tipo:'imagen',fotoId:p.fotoId,x:.5,y:.5,escala:1};
      if(!enBlanco(d))return true;nombra(p.nombre);return true;
    }
    if(p.que==='estampilla'){
      if(!enBlanco())return true;
      // (Estampilla.entra pone la capa en el proyecto abierto, elegida; antes, su motor listo)
      const design=p.design||{},E=typeof Estampilla!=='undefined'?Estampilla:null;
      if(E?.entra){try{await E.listo?.();}catch(err){console.error(err);}if(!E.entra(design))status('NO SE PUDO ABRIR LA ESTAMPILLA');return true;}
      const sel=Array.isArray(design.stamps)?design.stamps[Math.max(0,Math.min(design.stamps.length-1,design.sel|0))]:null;
      if(sel)Riel.agrega(Lienzo.crea('estampilla',{e:{...sel}},state.doc),{sinPaso:true});
      return true;
    }
    if(p.que==='textura'){
      if(!enBlanco())return true;
      if(typeof Fondo!=='undefined'&&typeof Fondo?.textura==='function')await Fondo.textura(p.id);
      else status('LA TEXTURA TODAVÍA NO · PIEZA EN BLANCO');
      return true;
    }
  }catch(err){console.error(err);status('NO SE PUDO ABRIR LO PEDIDO');}
  return false;
}
$('enBlanco').onclick=()=>enBlanco();
$('abrirFuera').onclick=()=>pideArchivo();
// (sin «accept»: es lo que hace que Android abra los archivos y no la galería)
$('abrirRaw').onclick=async()=>{
  // (el selector directo: solo archivos RAW, sin que Android pregunte antes si cámara o archivos)
  if(typeof showOpenFilePicker==='function'){
    try{const l=await showOpenFilePicker({multiple:true,types:[{description:'RAW',accept:{'image/x-adobe-dng':['.dng']}}]});await abreDeFuera(await Promise.all(l.map(h=>h.getFile())));return;}
    catch(err){if(err?.name==='AbortError')return;console.error(err);}
  }
  $('fileRaw').click();
};
$('fileRaw').onchange=e=>{const l=[...e.target.files];e.target.value='';if(l.length)abreDeFuera(l);};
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
function pintaProyectos(){
  const host=$('lista'),lista=ordenados(),n=lista.length;host.replaceChildren();
  $('tituloProyectos').hidden=!n;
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
    proyectos.set(otro.id,otro);elegido=otro.id;pintaProyectos();$('lista').scrollTop=0;status('DUPLICADO · '+otro.nombre);
  }catch(e){if(e?.codigo==='TOPE')avisaTope();else status('NO SE PUDO DUPLICAR');}
}
function borraProyecto(id){
  const rec=proyectos.get(id);if(!rec)return;
  if(borrado)clearTimeout(borrado.reloj);
  const enlaces=Object.entries(inicio.library||{}).filter(([,l])=>l?.proyecto===id);
  for(const [i] of enlaces)delete inicio.library[i];
  proyectos.delete(id);elegido=null;renombrando=false;
  borrado={rec,enlaces,reloj:setTimeout(()=>{borrado=null;pintaAcciones();},6000)};
  P.borra(id).catch(()=>{});guardaInicio();pintaProyectos();status('«'+rec.nombre+'» BORRADO');
}
function deshazBorrado(){
  if(!borrado)return;const {rec,enlaces}=borrado;clearTimeout(borrado.reloj);borrado=null;
  proyectos.set(rec.id,rec);for(const [i,l] of enlaces)inicio.library[i]=l;
  P.guarda(rec).catch(()=>status('NO SE GUARDÓ'));guardaInicio();pintaProyectos();status('DE VUELTA · '+rec.nombre);
}
function show(){
  if(state.view==='editor'&&!state.doc)state.view='home';
  const v=state.view;$('home').hidden=v!=='home';$('editor').hidden=v!=='editor';
  document.body.classList.toggle('en-editor',v==='editor');   // (antes de medir: dentro del editor no hay cabecera ni márgenes)
  $('seed').value=inicio.word;updateUndo();
  if(v==='home'){buildGallery();$('gallery').onscroll();pintaProyectos();status(lugar()||'ARCHIVO LOCAL');}
  else{$('status').textContent=lugar()||'GUARDADO EN EL APARATO';drawRail();resizeArt();info();}
  if(v!=='editor')ocultaAviso();
  editorDirty=true;
}
// El nombre del proyecto en la barra (el que se le puso, o el de su título).
const nombreDoc=()=>{const p=proyectos.get(state.id),d=state.doc;return p?.nombrado?p.nombre:tituloDe(d,state.word||(d?.objects.some(o=>o.role)?'':'EN BLANCO'));};
function info(){
  const d=state.doc;if(!d)return;
  if(!$('nombreDoc'))$('docTitle').textContent=nombreDoc();
  $('formato').textContent=D.formats[d.format][1];$('formato').setAttribute('aria-label','Formato de la pieza · '+D.formats[d.format][0]+' '+D.formats[d.format][1]);
}
// Tocar el nombre lo renombra ahí mismo (Intro o fuera: listo; Esc: como estaba). Vacío: vuelve al de su título.
$('docTitle').onclick=()=>{
  if(state.view!=='editor'||$('nombreDoc'))return;
  const b=$('docTitle'),f=document.createElement('input');f.id='nombreDoc';f.value=nombreDoc();f.maxLength=60;f.autocomplete='off';f.setAttribute('aria-label','Nombre del proyecto');
  let hecho=false;
  const listo=guarda=>{
    if(hecho)return;hecho=true;
    if(guarda){const p=proyectos.get(state.id),limpio=f.value.replace(/\s+/g,' ').trim().slice(0,60);if(p){p.nombrado=!!limpio;p.nombre=limpio||tituloDe(state.doc,state.word);sucio=true;persiste();}}
    f.remove();b.hidden=false;info();
  };
  f.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();listo(true);}else if(e.key==='Escape'){e.preventDefault();listo(false);}e.stopPropagation();};
  f.onblur=()=>listo(true);
  b.hidden=true;b.after(f);f.focus();f.select();
};
function resizeArt(){
  if(state.view!=='editor')return;
  const stage=$('stage'),c=$('art'),aspect=D.formats[state.doc.format][2];
  let width=Math.max(1,Math.min(stage.clientWidth-16,(stage.clientHeight-8)*aspect))*zoom,h=width/aspect;   // (todo el ancho menos 8 px por lado)
  // (acercada, la pieza se dibuja con más puntos, hasta un tope: acercar enseña detalle, no traba)
  const ratio=Math.min(2,devicePixelRatio||1,Math.max(1,Mesa.es()?3000:4096)/Math.max(width,h));
  c.style.width=width+'px';c.style.height=h+'px';if(c.width!==Math.round(width*ratio)||c.height!==Math.round(h*ratio)){c.width=Math.max(1,Math.round(width*ratio));c.height=Math.max(1,Math.round(h*ratio));}
  Mesa.lugar(width,h);editorDirty=true;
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
// LATIDOS: un módulo cuyo dibujo cambia cuadro a cuadro aunque la pieza esté quieta (un fondo de video) pide que la
// pieza se repinte a `cps` mientras esté a la vista (Lienzo.api.latido(clave, cps); con 0 lo suelta). ENGANCHES.md.
const latidos=new Map();
function latido(clave,cps){if(cps>0)latidos.set(clave,Math.min(60,cps));else latidos.delete(clave);}
function animate(ms){
  if(!document.hidden&&!exporting){
    const t=(ms%(D.LAZO*1000))/(D.LAZO*1000);
    if(state.view==='editor'){
      const late=latidos.size?1000/Math.max(...latidos.values())-2:Infinity,mueve=D.seMueve(state.doc)||latidos.size>0;
      if(!art.hidden&&(editorDirty||(mueve&&!Gestos.enGesto()&&ms-lastFrame>=Math.min(paso,late)))){
        const t0=performance.now();
        Gestos.pinta(t);
        paso=D.clamp(paso*.8+.2*2.4*(performance.now()-t0),85,400);lastFrame=ms;editorDirty=false;
      }else Fichas.paint(t,ms);   // (las fichas de la banda, de a pocas: fichas.js)
    }else if(state.view==='home'){
      const host=$('gallery'),page=Math.floor(host.scrollLeft/Math.max(1,host.clientWidth));
      const todas=matchMedia('(min-width:821px)').matches||host.scrollWidth<=host.clientWidth+2||host.scrollLeft%host.clientWidth>1,t0=performance.now();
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
const object=()=>Lienzo.capaPorId(state.doc,selected);   // (también un adorno de la plantilla)
function closePanel(){if(writing)Gestos.termina();panel='';drawRail();info();}
// Todo lo de abajo del lienzo (riel, tira y panel) se vuelve a armar: riel.js.
function drawRail(){
  Riel.ajusta();
  if(panel!=='reel'){$('reelPreview')?.remove();art.hidden=false;if(reelURL){URL.revokeObjectURL(reelURL);reelURL=null;}}
  Riel.pinta();
}
// CARRETE: lo recién sacado, a la vista en el escenario (se desliza para ver los otros archivos).
function pintaCarrete(rail){
  $('reelPreview')?.remove();art.hidden=false;if(reelURL){URL.revokeObjectURL(reelURL);reelURL=null;}
  const count=reel.length, g=reel[gameIndex];rail.append(btn('‹',closePanel,'Volver a estilos'));
  if(!count){const note=document.createElement('span');note.className='scrub';note.textContent='CARRETE VACÍO';rail.append(note);return;}
  const file=g.files[reelFile%g.files.length];reelURL=URL.createObjectURL(file.blob);
  const preview=document.createElement('div');preview.id='reelPreview';
  const media=document.createElement(file.blob.type.startsWith('video/')?'video':'img');media.src=reelURL;
  if(media.tagName==='VIDEO'){media.muted=true;media.loop=true;media.autoplay=true;media.playsInline=true;}else media.alt=file.name;
  preview.append(media);$('stage').append(preview);art.hidden=true;
  let startX=null;preview.onpointerdown=e=>{startX=e.clientX;preview.setPointerCapture(e.pointerId);};
  preview.onpointerup=e=>{if(startX===null)return;reelFile=D.wrap(reelFile+(e.clientX-startX>24?-1:1),g.files.length);drawRail();};
  rail.append(btn((gameIndex+1)+' / '+count+' · '+g.files.length+' ARCH.',()=>{gameIndex=(gameIndex+1)%count;reelFile=0;drawRail();status(reel[gameIndex].title);},'Siguiente juego'),btn('CARRETE ›',()=>verEnCarrete(file),'Ver en el carrete de FLIP'));
  status('CARRETE · '+g.title);
}
function write(){const o=object();if(o&&(o.tipo==='texto'||(o.role&&o.role!=='graphic')))Gestos.escribe(o.id);}
$('back').onclick=()=>sale('home');   // (‹: a la portada: NUEVO, MIS PROYECTOS y PLANTILLAS)
$('formato').onclick=()=>Riel.abre('formato');   // (FORMATO a un toque: la fila de formatos)
Banda.arma();   // (la cabecera contextual con sus iconos; SACAR es un toque)
$('undo').onclick=()=>undo();
$('redo').onclick=()=>undo(true);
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
async function openReel(){try{reel=await Carrete.all();gameIndex=0;reelFile=0;panel='reel';drawRail();}catch{status('CARRETE NO DISPONIBLE');}}
// Al carrete de FLIP, abierto en esta toma (sesion.js lo lee al volver). La sesión de la app se refresca para que
// vuelva a donde estaba, sin portada, aunque aquí haya pasado un buen rato.
async function verEnCarrete(f){
  try{sessionStorage.setItem('flip.carrete.ver',String(f.id));const s=JSON.parse(localStorage.getItem('flip.sesion')||'null');if(s&&typeof s==='object'){s.t=Date.now();localStorage.setItem('flip.sesion',JSON.stringify(s));}}catch(_){}
  sucio=true;await persiste();location.href='../';
}
async function sacar(juego=false){
  if(exporting)return;exporting=true;$('out').setAttribute('aria-busy','true');
  const snapshot=copy(state.doc),im=photo;
  try{if(writing)Gestos.termina();game=await Carrete.make(snapshot,im,status,juego);status('EN EL CARRETE · '+game.files.length+(game.files.length===1?' ARCHIVO':' ARCHIVOS'));}
  catch(err){if(err?.name==='AbortError')status('NO SE SACÓ NADA · CANCELADO');else{console.error(err);status('NO SE GUARDÓ · REINTENTA');}}finally{exporting=false;$('out').removeAttribute('aria-busy');editorDirty=true;}
}
const art=$('art');
Lienzo.fotoEs(d=>!!d.photoMeta&&!!photo?.naturalWidth);   // (los adornos de una plantilla con foto dependen de la foto ya cargada)
// DUPLICAR: la copia queda encima, un poco corrida, y elegida.
function duplicate(source=object()){
  if(!source||source.adorno||state.view!=='editor')return;if(state.doc.objects.length>=60){status('60 CAPAS · BORRA UNA');return;}
  if(writing)Gestos.termina();
  checkpoint();const o=copy(source);o.id=Lienzo.nuevoId();delete o.candado;
  if(o.tipo){o.x+=.045;o.y+=.05;}else{if(!o.libre)Lienzo.suelta(o,state.doc,art.width,art.height);o.dx+=.045;o.dy+=.05;}
  const i=state.doc.objects.findIndex(a=>a.id===source.id);state.doc.objects.splice(i<0?state.doc.objects.length:i+1,0,o);
  selected=o.id;saved();if(panel.startsWith('capa:'))panel='';drawRail();info();editorDirty=true;
}
// EL TECLADO (compu): Supr borra, flechas mueven (Mayús: paso largo), Intro escribe, Esc suelta; ⌘Z, ⇧⌘Z, ⌘D, ⌘C/⌘V.
window.addEventListener('keydown',e=>{
  const cmd=e.metaKey||e.ctrlKey,input=e.target.matches('input,textarea');if(input)return;
  if(cmd&&e.key.toLowerCase()==='z'&&state.view==='home'&&borrado){e.preventDefault();if(!e.shiftKey)deshazBorrado();return;}   // (en la portada, recién borrado un proyecto, ⌘Z lo devuelve)
  if(cmd&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);return;}
  if(cmd&&e.key.toLowerCase()==='y'&&state.view==='editor'){e.preventDefault();undo(true);return;}
  if(cmd&&e.key.toLowerCase()==='o'){e.preventDefault();pideArchivo();return;}
  if(state.view!=='editor')return;const o=object();
  if(cmd&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();return;}
  if(e.key==='Escape'){if(Gestos.tomado()){Riel.sueltaHerramienta();drawRail();}else if(panel)closePanel();else if(o){selected=null;info();drawRail();editorDirty=true;}else if(!Banda.sueltaModo())$('back').click();return;}
  if(!o||e.target.closest?.('#rail,#riel,#desk,#mobileTools'))return;
  if(e.key==='Enter'){e.preventDefault();write();return;}
  if(['Delete','Backspace'].includes(e.key)){e.preventDefault();if(!Lienzo.conCandado(o))Riel.quita(o.id);return;}
  if(e.key.startsWith('Arrow')&&!Lienzo.conCandado(o)){
    e.preventDefault();checkpoint();Lienzo.suelta(o,state.doc,art.width,art.height);
    const r=art.getBoundingClientRect(),k=art.width/Math.max(1,r.width),step=(e.shiftKey?10:1)*k,b=Lienzo.centro(o,state.doc,art.width,art.height);
    Lienzo.ponCentro(o,state.doc,art.width,art.height,b.x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),b.y+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')));
    saved();editorDirty=true;
  }
});
window.addEventListener('copy',e=>{if(state.view!=='editor'||!object()||object().adorno||e.target.matches('input,textarea'))return;
  copiedObject=copy(object());e.clipboardData.setData('text/plain',copiedObject.text||copiedObject.texto||Lienzo.nombreDe(copiedObject));e.clipboardData.setData('application/x-estudio-objeto',copiedObject.id);e.preventDefault();});
window.addEventListener('paste',e=>{
  const items=[...(e.clipboardData?.items||[])],image=items.find(i=>i.type.startsWith('image/'));
  if(image){e.preventDefault();abreDeFuera([image.getAsFile()]);return;}   // (en el editor, una imagen pegada es una capa)
  if(e.target.matches('input,textarea')||state.view!=='editor')return;
  if(copiedObject&&e.clipboardData.getData('application/x-estudio-objeto')===copiedObject.id){e.preventDefault();duplicate(copiedObject);}
});
window.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});window.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('soltando');if(e.dataTransfer.files.length)abreDeFuera(e.dataTransfer.files);});
window.addEventListener('dragenter',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))document.body.classList.add('soltando');});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('soltando');});
window.addEventListener('pagehide',()=>{persiste(true);});
document.addEventListener('visibilitychange',()=>{if(document.hidden)persiste(true);});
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
  // La app pide algo al entrar (CONTRATO §1): un recado de un solo uso que se lee y se borra.
  let pedido=null,viejo2=null;
  try{const v=sessionStorage.getItem('flip.estudio2.entra');sessionStorage.removeItem('flip.estudio2.entra');pedido=v?JSON.parse(v):null;}catch(_){}
  try{viejo2=sessionStorage.getItem('flip.estudio2.abrir');sessionStorage.removeItem('flip.estudio2.abrir');}catch(_){}
  if(!pedido&&viejo2)pedido={que:'proyecto',id:viejo2};   // (la llave de antes: EDITAR A FONDO desde una capa de CAPAS)
  if(!(pedido&&await atiende(pedido))){
    const abierto=g.vista==='editor'&&Date.now()-(g.t||Date.now())<30*60e3&&proyectos.get(g.abierto);   // (la última vez, hace menos de 30 min: directo a él)
    if(abierto)await abreProyecto(abierto.id);
    else{inicio.view='home';show();loadPhoto();}
  }
  delete document.body.dataset.cargando;
  requestAnimationFrame(animate);
  // (la limpieza de fotos va después de guardar el proyecto del encargo, y respeta su foto aunque aún no se haya
  //  guardado: la app la dejó en la base para este encargo)
  if(P.modo()==='idb')persiste().catch(()=>{}).then(()=>P.limpia([inicio.fotoId,pedido?.fotoId])).catch(()=>{});
  const rememberedReel=state.view==='editor'&&state.ui?.view==='reel'?{...state.ui}:null;
  if(rememberedReel)Carrete.all().then(items=>{const i=items.findIndex(g=>g.id===rememberedReel.reelId);
    if(i>=0&&state.view==='editor'){reel=items;gameIndex=i;reelFile=rememberedReel.reelFile||0;panel='reel';drawRail();}
  }).catch(()=>{});
}
arranca();
