'use strict';
// RIEL: la LÓGICA del editor y el reparto de lo de abajo. Aquí no se dibuja ninguna tecla de la banda (eso es banda.js):
// aquí se agrega, se quita, se elige, se ordena y se alinea; se toma y se suelta una herramienta (el pincel, DETRÁS, la
// hoja de PEGATINA o de FOTO); se abre o se cierra un panel; y vive el API de los módulos (Lienzo.api, CONTRATO-LIENZO).
// La frontera con banda.js es lo que exporta `Riel` (abajo): banda.js solo llama eso.
//   pinta() decide quién ocupa la fila de abajo: el carrete, la fila o la hoja de un módulo, la banda de un módulo
//   (el pincel), o la banda de siempre (banda.js).
const Riel=(()=>{
  const escritorio=matchMedia('(min-width:821px)');
  const host=()=>escritorio.matches?$('deskPanel'):$('mobileTools');
  let moduloPanel=null,moduloBanda=null,herramienta=null,bandejaQue='';
  const doc=()=>state.doc;
  // (¿hay tomas en el carrete? se pregunta al cargar: FOTO sin nada que enseñar abre el selector de una vez)
  let hayTomas=true;if(typeof flipCarrete!=='undefined')Promise.resolve().then(()=>flipCarrete.list()).then(l=>{hayTomas=l.some(c=>!c.video);},()=>{});
  // ── AGREGAR, QUITAR, ELEGIR ───────────────────────────────────────────────────────────────────────────────────
  // sinPaso: sin paso de DESHACER (un módulo que lo da él mismo antes de su primer cambio, como el pincel).
  function agrega(capa,{escribir=false,nueva=false,elegir=true,sinPaso=false}={}){
    if(state.view!=='editor'||!doc())return null;
    if(doc().objects.length>=60){status('60 CAPAS · BORRA UNA');return null;}
    Gestos.termina();Lienzo.normaliza(capa);
    // Un texto que nace sobre una foto toma el grano de esa foto (medido bajo él); sobre un fondo liso, ninguno.
    if(capa.tipo==='texto'&&capa.grano==null){try{const g=Lienzo.granoBajo(doc(),photo,capa.x,capa.y);if(g){capa.grano=g.grano;capa.granoTam=g.tam;}}catch(err){console.error(err);}}
    if(!sinPaso)checkpoint();
    doc().objects.push(capa);if(elegir)selected=capa.id;
    if(panel!=='modulo')panel='';
    editorDirty=true;saved();info();drawRail();
    if(escribir)Gestos.escribe(capa.id,{nueva:true});
    return capa;
  }
  function quita(id,{sinPaso=false}={}){
    const o=Lienzo.capaPorId(doc(),id);if(!o)return;
    if(!sinPaso)checkpoint();Lienzo.quitaDe(doc(),o);if(selected===id)selected=null;
    editorDirty=true;saved();info();drawRail();if(!sinPaso)status('BORRADO');   // (sin paso no hay nada que deshacer: sin aviso)
  }
  function elige(id){
    if(writing)Gestos.termina();
    selected=id&&Lienzo.capaPorId(doc(),id)?id:null;
    editorDirty=true;info();drawRail();
  }
  // (otra tecla deja la herramienta que estuviera tomada, como el pincel)
  function agregaTexto(){sueltaHerramienta();const c=Lienzo.crea('texto',{},doc());agrega(c,{escribir:true,nueva:true});}
  // (PEGATINA y FOTO abren la hoja de la bandeja; otra vez la misma tecla, la cierra)
  function abreBandeja(b,que){
    const misma=panel==='modulo'&&bandejaQue===que;sueltaHerramienta();
    if(misma){drawRail();return;}
    bandejaQue=que;try{b.abre(que,Lienzo.api);}catch(err){console.error(err);bandejaQue='';}
  }
  function agregaForma(){
    const b=Lienzo.bandeja();if(b){abreBandeja(b,'forma');return;}sueltaHerramienta();
    agrega(Lienzo.crea('forma',{figura:'rect'},doc()));
  }
  function agregaImagen(){
    const b=Lienzo.bandeja();if(b){abreBandeja(b,'imagen');return;}sueltaHerramienta();
    destinoFoto='capa';$('file').click();
  }
  // ── HERRAMIENTAS (un módulo que toma los gestos del lienzo: el pincel, DETRÁS, el encuadre de una foto) ─────────
  function usaTecla(def,tipo){
    if(writing)Gestos.termina();
    sueltaHerramienta();herramienta=def;
    try{if(def.alTecla)def.alTecla(Lienzo.api);else agrega(Lienzo.crea(tipo,{},doc()));}catch(err){console.error(err);status('NO SE PUDO');}
    drawRail();
  }
  function sueltaHerramienta(){
    const h=herramienta;herramienta=null;cierraModulo();
    if(Gestos.tomado())Gestos.sueltaGestos();
    if(panel==='modulo')panel='';
    try{h?.alSalir?.();}catch(err){console.error(err);}
  }
  // Listo con la herramienta: de vuelta a AÑADIR, para seguir agregando.
  function listoHerramienta(){sueltaHerramienta();selected=null;info();drawRail();editorDirty=true;}
  // El panel o la banda de un módulo se van: a la bandeja se le avisa.
  function cierraModulo(){bandejaQue='';moduloBanda=null;if(!moduloPanel)return;moduloPanel=null;try{Lienzo.bandeja()?.cierra?.();}catch(err){console.error(err);}}
  // Abrir (o, si ya está, cerrar) un panel de la cabecera: 'capas', 'formato'. Deja la herramienta que estuviera tomada.
  function abre(p){
    if(writing&&p!=='write')Gestos.termina();if(panel==='modulo'||moduloBanda||herramienta)sueltaHerramienta();
    panel=panel===p?'':p;drawRail();info();
  }
  function ponCandado(o){checkpoint();Lienzo.ponCandado(o,!Lienzo.conCandado(o));saved();drawRail();editorDirty=true;}
  // ── LETRAS ────────────────────────────────────────────────────────────────────────────────────────────────────
  // Las letras que se le dan a una capa: las de la casa (por su índice, como siempre) y, después, cada familia que
  // flipTipos.familias() traiga y la casa no tenga (por su id). Una diferida se pide al elegirla (ver Lienzo).
  function letrasCapa(){
    const casa=new Set(D.fonts.map(f=>f[1])),out=D.fonts.map((f,i)=>({nombre:f[0],valor:i,familia:f[1]}));
    let fams=[];try{fams=flipTipos.familias();}catch(_){}
    for(const f of fams)if(!casa.has(f.id))out.push({nombre:String(f.nombre||f.id).toLocaleUpperCase('es'),valor:f.id,familia:f.id});
    return out;
  }
  const familiaDe=v=>{try{return flipTipos.familias().find(f=>f.id===(typeof v==='string'?v:D.fonts[D.clamp(v|0,0,D.fonts.length-1)][1]))||null;}catch(_){return null;}};
  // ── ACOMODAR ──────────────────────────────────────────────────────────────────────────────────────────────────
  // ALINEAR en la pieza: su caja (ya girada) contra los márgenes o el centro.
  function alinea(o,eje,lado){
    const d=doc(),w=art.width,h=art.height,b=Lienzo.caja(o,d,w,h),m=Math.min(w,h)*.055;
    checkpoint();Lienzo.suelta(o,d,w,h);
    let x=b.x,y=b.y;
    if(eje==='x')x=lado<0?m+b.rx:lado>0?w-m-b.rx:w/2;else y=lado<0?m+b.ry:lado>0?h-m-b.ry:h/2;
    Lienzo.ponCentro(o,d,w,h,x,y);editorDirty=true;saved();
  }
  function ordena(o,paso){
    const l=doc().objects,i=l.indexOf(o),j=D.clamp(paso===Infinity?l.length-1:paso===-Infinity?0:i+paso,0,l.length-1);
    if(i<0||i===j)return;checkpoint();l.splice(j,0,l.splice(i,1)[0]);editorDirty=true;saved();info();drawRail();
  }
  // FORMATO de la pieza (CARTEL, HISTORIA, CUADRADO, PORTADA, AVATAR): un paso de deshacer; la pieza se reacomoda.
  function formato(i){
    if(i!==doc().format){checkpoint();doc().format=i;D.arrange(doc());editorDirty=true;}
    if(panel==='formato')panel='';drawRail();resizeArt();info();saved();
  }
  // ── TODO JUNTO: lo llama drawRail (cualquier cambio de selección, panel o pieza) ─────────────────────────────────
  // El panel abierto tiene que ser de lo que está elegido: el de una capa se cierra al soltarla.
  function ajusta(){
    if(!object()&&panel.startsWith('mando:'))panel='';
    // (en la compu, sin nada elegido, la columna enseña lo de la PIEZA: su color fino se queda abierto)
    if(!object()&&!Banda.modo()&&!moduloBanda&&(panel==='todas'||panel==='fino'&&!escritorio.matches))panel='';
  }
  function pinta(){
    const rail=$('rail');rail.replaceChildren();rail.hidden=false;rail.className='';
    $('deskPanel').replaceChildren();$('mobileTools').replaceChildren();
    if(object())Banda.limpiaModo();   // (una capa elegida manda sobre FONDO y PIEZA)
    document.body.dataset.panel=panel.split(':')[0]||'';
    document.body.classList.toggle('con-panel',!!panel&&!['write','reel'].includes(panel));
    document.body.classList.toggle('con-base',Foto.hay());
    $('verCapas').setAttribute('aria-pressed',String(panel==='capas'));
    $('formato')?.setAttribute('aria-pressed',String(panel==='formato'));
    Banda.cabecera();Mesa.fila().replaceChildren();Mesa.fila().className='';
    // (en la computadora la banda es la barra de herramientas y siempre enseña AÑADIR; las filas de un módulo van bajo la pieza)
    const mesa=escritorio.matches,pie=mesa?Mesa.fila():rail;
    if(mesa){Banda.anade(rail,moduloBanda?.clave==='pincel'?'pincel':bandejaQue==='forma'?'pegatina':bandejaQue==='imagen'?'foto':Banda.modo());Mesa.pinta();}
    if(panel==='reel'){pintaCarrete(pie);return;}
    // La banda de un módulo (el pincel): sus pestañas y su fila viva, como las de una capa.
    if(moduloBanda){Banda.pinta(rail,host(),moduloBanda);return;}
    // El panel de un módulo: si es una fila (DETRÁS, el encuadre, un campo) ES la fila de abajo, con ✓ LISTO si tiene
    // tomados los gestos y no trae el suyo (por su letrero o por su dato «…listo»); si es una hoja (PEGATINA o FOTO),
    // ocupa la banda, como las hojas de la banda.
    if(panel==='modulo'&&moduloPanel&&enFila(pie,moduloPanel)){
      if(Gestos.tomado()&&![...moduloPanel.querySelectorAll('button')].some(b=>/LISTO/.test(b.textContent)||/listo$/.test(b.dataset.k||'')))
        pie.prepend(Banda.listo(listoHerramienta));
      pie.classList.add('con-modulo');return;
    }
    if(panel==='modulo'&&moduloPanel){
      host().append(moduloPanel);
      if(!mesa)rail.hidden=true;
      return;
    }
    if(Gestos.tomado()||panel==='modulo'){Banda.herramienta(pie,herramienta?.nombre||'HERRAMIENTA',listoHerramienta);return;}
    Banda.pinta(rail,host());
  }
  // ¿El panel del módulo cabe en la fila de abajo? Se mide una vez por panel (una fila mide 60 px o menos).
  function enFila(rail,el){
    if(el.__fila==null){rail.append(el);const h=el.getBoundingClientRect().height;if(h>0)el.__fila=h<=60;else{el.remove();return false;}el.remove();}
    if(el.__fila){el.classList.add('modulo-en-fila');rail.append(el);}
    return el.__fila;
  }
  // ── EL API para los módulos (CONTRATO-LIENZO.md) ─────────────────────────────────────────────────────────────
  Lienzo.api={
    doc:()=>doc(),elegida:()=>object()||null,capa:id=>Lienzo.capaPorId(doc(),id),
    agrega:(capa,op={})=>agrega(capa,op),elige,quita:(id,op={})=>quita(id,op),
    paso:()=>checkpoint(),repinta:()=>{editorDirty=true;},guarda:()=>saved(),
    cambia:fn=>{checkpoint();fn();editorDirty=true;saved();},
    tomaGestos:m=>{Gestos.tomaGestos(m);panel=panel==='modulo'?panel:'modulo';drawRail();},
    sueltaGestos:()=>{Gestos.sueltaGestos();if(panel==='modulo'&&!moduloPanel&&!moduloBanda)panel='';drawRail();},
    aLocal(capa,p){
      const b=Lienzo.caja(capa,doc(),art.width,art.height),k=Lienzo.u(art.width,art.height)*(capa.escala||1),x=p.px-b.x,y=p.py-b.y,co=Math.cos(b.angle),si=Math.sin(b.angle);
      return {x:(x*co+y*si)/k,y:(y*co-x*si)/k};
    },
    panel:el=>{moduloPanel=el||null;if(el){moduloBanda=null;panel='modulo';}else{bandejaQue='';if(panel==='modulo'&&!moduloBanda)panel='';}drawRail();},
    // La banda de un módulo: {clave, titulo, pestanas:[…], listo()} con las mismas pestañas que una capa (ENGANCHES.md).
    banda:desc=>{moduloBanda=desc||null;if(desc){moduloPanel=null;panel='modulo';}else if(panel==='modulo'&&!moduloPanel)panel='';drawRail();},
    selectorColor:o=>Colores.suelto(o),guardaBlob:b=>P.guardaFoto(b),imagen:id=>D.imagen(id),estado:s=>status(s),
    entorno:()=>Lienzo.entorno(doc(),art.width,art.height,false,true),
    // (un dibujo que cambia cuadro a cuadro, como un fondo de video: la pieza se repinta a cps mientras lo pida)
    latido:(clave,cps)=>latido(clave,cps),
    hayTomas:()=>hayTomas,
  };
  // (una hoja de módulo abierta encima de la fila: la bandeja)
  const hojaAbierta=()=>panel==='modulo'&&!!moduloPanel&&moduloPanel.__fila===false;
  return {pinta,ajusta,agrega,quita,elige,ordena,alinea,formato,abre,candado:ponCandado,agregaTexto,agregaForma,agregaImagen,
    usaTecla,sueltaHerramienta,listoHerramienta,letrasCapa,familiaDe,hojaAbierta};
})();
