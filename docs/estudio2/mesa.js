'use strict';
// LA MESA: ESTUDIO en la computadora. Herramientas a la izquierda (AÑADIR, siempre), la pieza al centro, y a la derecha lo
// que se edita arriba y las CAPAS abajo, siempre a la vista. Con un video de base, su pista bajo la pieza.
// Aquí vive lo que solo tiene la mesa: acercar y recorrer (⌘ rueda o pellizco; dos dedos; espacio y arrastrar), las teclas
// de una letra y la hoja de atajos. En el teléfono este módulo no hace nada.
const Mesa=(()=>{
  const $=id=>document.getElementById(id);   // (estudio.js, con el suyo, carga después)
  const ancho=matchMedia('(min-width:821px)'),es=()=>ancho.matches,LIM=[.1,8];
  let x=0,y=0,espacio=null,mano=null;
  const div=(id,padre,antes=null)=>{const e=document.createElement('div');e.id=id;padre.insertBefore(e,antes);return e;};
  const bench=document.querySelector('.bench'),barra=document.querySelector('.barra'),desk=$('desk'),stage=$('stage');
  const fila=div('mesaFila',bench,$('mobileTools')),pista=div('mesaPista',bench,$('mobileTools')),capas=div('mesaCapas',desk,desk.querySelector('.keys')),vista=document.createElement('div');
  vista.id='mesaVista';barra.insertBefore(vista,$('out'));
  const T=(k,o)=>Banda.ayuda.tecla(k,o);
  const pct=T('vista-100',{texto:'100%',desc:'Encajar la pieza en la mesa (⌘0)',fn:()=>encaja()});
  vista.append(T('vista-menos',{texto:'−',desc:'Alejar (⌘−)',fn:()=>acerca(1/1.25)}),pct,T('vista-mas',{texto:'+',desc:'Acercar (⌘+)',fn:()=>acerca(1.25)}),Foto.teclaAntes('mesa-antes'),T('atajos',{texto:'?',desc:'Atajos del teclado (?)',fn:()=>atajos()}));
  // Dónde queda la pieza al acercarla. Encajada va al centro; acercada, no se deja ir de la mesa.
  function lugar(w,h){
    if(!es()||zoom<=1.001){x=0;y=0;}else{const mx=Math.max(0,(w-stage.clientWidth)/2+80),my=Math.max(0,(h-stage.clientHeight)/2+80);x=D.clamp(x,-mx,mx);y=D.clamp(y,-my,my);}
    const a=$('art');a.style.position='relative';a.style.left=x+'px';a.style.top=y+'px';pct.querySelector('span').textContent=Math.round(zoom*100)+'%';
  }
  // Acercar dejando quieto el punto (cx, cy) de la pantalla.
  function acerca(k,cx=null,cy=null){
    const z=D.clamp(zoom*k,...LIM),q=z/zoom,r=stage.getBoundingClientRect();if(q===1)return;
    const px=(cx??r.left+r.width/2)-r.left-r.width/2,py=(cy??r.top+r.height/2)-r.top-r.height/2;
    x=px-(px-x)*q;y=py-(py-y)*q;zoom=z;resizeArt();
  }
  function encaja(){zoom=1;x=0;y=0;resizeArt();}
  function corre(dx,dy){if(zoom<=1.001)return;x-=dx;y-=dy;resizeArt();}
  // La rueda (la pide gestos.js cuando no es de una herramienta): ⌘ o pellizco acerca; Alt escala la capa y Mayús la gira
  // (gestos.js); sola, recorre. Una rueda de ratón de verdad, con la pieza encajada, acerca como siempre.
  function rueda(e){
    if(!es())return false;
    if(e.ctrlKey||e.metaKey){acerca(Math.exp(-D.clamp(e.deltaY,-60,60)*(e.ctrlKey&&!e.metaKey?.012:.006)),e.clientX,e.clientY);return true;}
    if(e.altKey||e.shiftKey&&object())return false;
    // (encajada no hay nada que recorrer: la rueda sobre la pieza escala la capa elegida, como siempre)
    if(zoom<=1.001&&object()&&e.target===$('art'))return false;
    if(zoom<=1.001&&!e.deltaX&&Math.abs(e.deltaY)>=60){acerca(e.deltaY<0?1.12:1/1.12,e.clientX,e.clientY);return true;}
    corre(e.shiftKey?e.deltaY:e.deltaX,e.shiftKey?0:e.deltaY);return true;
  }
  stage.addEventListener('wheel',e=>{if(e.target===$('art')||!es())return;e.preventDefault();rueda(e);},{passive:false});
  // Recorrer con la mano: espacio y arrastrar, o el botón de en medio.
  stage.addEventListener('pointerdown',e=>{
    if(!es()||Gestos.tomado()&&!espacio||!(espacio||e.button===1))return;
    e.preventDefault();e.stopPropagation();mano={x:e.clientX,y:e.clientY};if(espacio)espacio.usado=true;stage.setPointerCapture(e.pointerId);document.body.classList.add('con-mano');
  },true);
  stage.addEventListener('pointermove',e=>{if(!mano)return;e.stopPropagation();corre(mano.x-e.clientX,mano.y-e.clientY);mano={x:e.clientX,y:e.clientY};},true);
  for(const ev of ['pointerup','pointercancel'])stage.addEventListener(ev,e=>{if(!mano)return;e.stopPropagation();mano=null;if(!espacio)document.body.classList.remove('con-mano');},true);
  // LAS TECLAS. [tecla, qué hace, función]; la hoja de atajos se escribe de aquí: lo que dice es lo que hay.
  const anade=k=>()=>document.querySelector('#rail .anadir [data-k='+k+']')?.click();
  const GRUPOS=[
    ['HERRAMIENTAS',[['T','Texto',anade('texto')],['G','Pegatina, figura o gráfico',anade('pegatina')],['I','Foto como capa',anade('foto')],['B','Pincel',anade('pincel')],['F','Fondo',anade('fondo')],['P','La pieza entera',anade('pieza')],['V','Soltar lo elegido',()=>{Riel.sueltaHerramienta();selected=null;panel='';Banda.limpiaModo();info();drawRail();editorDirty=true;}]]],
    ['FOTO Y VIDEO',[['A','Ajustes de luz y color',()=>Banda.columna('ajustes')],['L','Película',()=>Banda.columna('pelicula')],['C','Encuadre',()=>Banda.columna('encuadre')],['U','Auto',()=>Foto.objetivo()&&Foto.auto()],['\\','Ver el antes (apretada)',null],['Espacio','Correr o parar el video',null]]],
    ['CAPAS',[['[','Una atrás',()=>{const o=object();if(o&&!o.adorno)Riel.ordena(o,-1);}],[']','Una adelante',()=>{const o=object();if(o&&!o.adorno)Riel.ordena(o,1);}],['⌘ D','Duplicar',null],['⌘ C · ⌘ V','Copiar y pegar',null],['← ↑ ↓ →','Mover (Mayús: 10)',null],['Supr','Borrar',null],['Intro','Escribir en el texto',null]]],
    ['VISTA',[['⌘ rueda','Acercar donde apuntas',null],['Espacio + arrastrar','Recorrer la pieza',null],['⌘ 0','Encajar',null],['⌘ + · ⌘ −','Acercar y alejar',null],['Rueda · Alt rueda','Escalar la capa elegida',null],['Mayús rueda','Girar la capa',null]]],
    ['ARCHIVO',[['⌘ O','Abrir foto, RAW o video',null],['⌘ S','Sacar',null],['⌘ Z · ⇧ ⌘ Z','Deshacer y rehacer',null]]],
  ];
  const letras=new Map(GRUPOS.flatMap(g=>g[1]).filter(a=>a[2]).map(a=>[a[0].toLowerCase(),a[2]]));
  const enCampo=e=>e.target.matches?.('input,textarea,select,[contenteditable=true]');
  window.addEventListener('keydown',e=>{
    if(!es()||state.view!=='editor')return;const hoja=$('hojaAtajos');
    if(e.key==='Escape'&&hoja){e.preventDefault();e.stopImmediatePropagation();hoja.remove();return;}
    if(enCampo(e)||writing)return;const cmd=e.metaKey||e.ctrlKey,k=e.key.toLowerCase();
    if(cmd){
      const f={'0':encaja,'+':()=>acerca(1.25),'=':()=>acerca(1.25),'-':()=>acerca(1/1.25),'s':()=>sacar(false)}[k];
      if(f){e.preventDefault();f();}return;
    }
    if(e.altKey)return;
    if(e.key===' '){
      if(Gestos.tomado()||e.target.closest?.('button,[role=slider]'))return;
      e.preventDefault();if(!e.repeat&&!espacio){espacio={usado:false};document.body.classList.add('con-mano');}return;
    }
    if(e.key==='\\'){e.preventDefault();Foto.ponAntes(true);return;}
    if(e.key==='?'){e.preventDefault();atajos();return;}
    if(e.repeat)return;const f=letras.get(k);if(f){e.preventDefault();f();}
  });
  window.addEventListener('keyup',e=>{
    if(e.key==='\\')Foto.ponAntes(false);
    if(e.key===' '&&espacio){const usado=espacio.usado;espacio=null;if(!mano)document.body.classList.remove('con-mano');if(!usado&&Foto.esVideo()){VideoFondo.pista.pausa();drawRail();}}
  });
  window.addEventListener('blur',()=>{espacio=null;mano=null;document.body.classList.remove('con-mano');});
  function atajos(){
    const ya=$('hojaAtajos');if(ya){ya.remove();return;}
    const f=document.createElement('div'),c=document.createElement('div'),h=document.createElement('header'),t=document.createElement('strong');f.id='hojaAtajos';c.setAttribute('role','dialog');c.setAttribute('aria-label','Atajos del teclado');t.textContent='ATAJOS';
    const x=T('atajos-cerrar',{icono:'listo',desc:'Cerrar',fn:()=>f.remove()});h.append(t,x);c.append(h);
    for(const [n,l] of GRUPOS){const s=document.createElement('section'),b=document.createElement('h3');b.textContent=n;s.append(b);for(const [k,q] of l){const p=document.createElement('p'),d=document.createElement('kbd'),z=document.createElement('span');d.textContent=k;z.textContent=q;p.append(z,d);s.append(p);}c.append(s);}
    f.append(c);f.onpointerdown=e=>{if(e.target===f)f.remove();};document.body.append(f);x.focus();
  }
  // Lo fijo de la derecha y la pista: se rehacen con la banda (riel.js · pinta). La lista conserva por dónde iba.
  function pinta(){
    if(!es()||state.view!=='editor'){capas.replaceChildren();pista.replaceChildren();return;}
    const baja=capas.querySelector('.pila')?.scrollTop||0,cab=document.createElement('div'),t=document.createElement('strong');cab.className='hoja-cabeza';t.textContent='CAPAS · '+state.doc.objects.length;
    cab.append(t,T('juego',{icono:'juego',texto:'JUEGO',desc:'Sacar la pieza en los cinco formatos',fn:()=>sacar(true)}));capas.replaceChildren(cab);Pila.pinta(capas);
    const l=capas.querySelector('.pila');if(l)l.scrollTop=baja;
    pista.replaceChildren(...(Foto.esVideo()&&VideoFondo.pista.vivo()?[Pista.hazla()]:[]));
  }
  ancho.addEventListener('change',()=>{encaja();if(state.view==='editor'){Banda.limpiaModo();panel='';drawRail();}});
  return {es,lugar,acerca,encaja,rueda,pinta,atajos,fila:()=>fila};
})();
