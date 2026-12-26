'use strict';
// BANDA (ESTUDIO único: fila viva + hoja completa). Lo que va arriba y abajo de la pieza; la lógica vive en riel.js.
//   · CABECERA (una fila, contextual): sin nada elegido ‹ · nombre · FORMATO · ↶ ↷ · CAPAS · SACAR; con una capa elegida
//     ✓ · BORRAR · DUPLICAR · ADELANTE · ATRÁS · CAPAS · ↶ ↷ (ocho teclas de 44 px: caben a 360). CAPAS siempre está:
//     mandar al fondo es CAPAS + arrastrar la asa. El CANDADO va en la pila de CAPAS.
//   · BANDA DE ABAJO, dos estados y nunca más de dos filas:
//       nada elegido → AÑADIR: TEXTO · PEGATINA · FOTO · PINCEL · FONDO · PIEZA (una fila, sin desplazamiento);
//       capa elegida → abajo sus PESTAÑAS (máximo 6, lo demás en MÁS) y arriba la FILA VIVA de la pestaña abierta:
//       fichas con el RESULTADO dibujado, la actual y las recientes primero, y ▦ TODAS al final, que abre la HOJA
//       completa (rejilla, solo hacia abajo; tocar aplica en vivo y la hoja se queda para comparar).
//   · FONDO, PIEZA y las herramientas con banda (el PINCEL) se editan como si fueran una capa: sus pestañas y su fila.
//   · Las HOJAS tienen tope de alto: la pieza nunca baja del 47 % del alto de la ventana (44 % en ventanas bajas).
// En la computadora (≥ 821 px) la disposición es la de siempre (pieza + columna #desk): la hoja completa de la pestaña
// abierta va a la columna, siempre a la vista; sin nada elegido, la columna enseña lo de la PIEZA.
// ENGANCHES (ENGANCHES.md): Banda.registraPestana (una pestaña nueva en una capa, en FONDO, en PIEZA), Banda.registraIcono
// y, para fotos de otras fuentes, Lienzo.bandeja().registraFuente (las lee FONDO › FOTO y la hoja de FOTO).
const Banda=(()=>{
  const escritorio=matchMedia('(min-width:821px)');
  const dpr=()=>Math.min(2,devicePixelRatio||1);
  let modo='';                 // '' | 'fondo' | 'pieza' (la pieza entera o su fondo, editados como una capa)
  let pestana='',dueno='';     // la pestaña abierta y de quién es (al cambiar de capa vuelve a la primera)
  let pestanaPieza='';         // (la de la columna de la compu sin nada elegido)
  let sub=null;                // una fila dentro de la pestaña: un deslizador, EN LA PIEZA, una pestaña de MÁS…
  let pestanaEscritura='letra',formaCual='tam';
  let colorActivo=null,specActivo=null,finoCs=null;
  const ordenes=new Map(),registradas=[];
  // ── ICONOS (trazo simple, propios) ────────────────────────────────────────────────────────────────────────────
  const T='fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  const I=p=>'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" '+T+'>'+p+'</svg>';
  const ICONOS={
    listo:I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    volver:I('<path d="M15 5l-7 7 7 7"/>'),
    borrar:I('<path d="M4 7h16M10 7V4.5h4V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>'),
    duplicar:I('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V5.5A1.5 1.5 0 0 0 14 4H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"/>'),
    adelante:I('<rect x="4" y="9" width="11" height="11" rx="1.5" opacity=".45"/><rect x="9" y="4" width="11" height="11" rx="1.5" fill="currentColor" fill-opacity=".25"/><path d="M14.5 13V7.5M12 10l2.5-2.5L17 10"/>'),
    atras:I('<rect x="4" y="4" width="11" height="11" rx="1.5" opacity=".45"/><rect x="9" y="9" width="11" height="11" rx="1.5" fill="currentColor" fill-opacity=".25"/><path d="M14.5 11.5V17M12 14.5l2.5 2.5 2.5-2.5"/>'),
    candado:I('<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
    abierto:I('<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>'),
    deshacer:I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    rehacer:I('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    capas:I('<path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z"/><path d="M3.5 12l8.5 4.5 8.5-4.5"/><path d="M3.5 16l8.5 4.5 8.5-4.5"/>'),
    sacar:I('<path d="M12 3.5v11M7.5 10L12 14.5l4.5-4.5"/><path d="M4 15.5v3A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-3"/>'),
    texto:I('<path d="M5 7V4.5h14V7M12 4.5V20M9 20h6"/>'),
    pegatina:I('<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7.5L13.5 20H6a2 2 0 0 1-2-2z"/><path d="M20 13.5h-4.5a2 2 0 0 0-2 2V20"/><path d="M8.5 10.5h.01M15.5 10.5h.01" stroke-width="2.6"/>'),
    foto:I('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8"/>'),
    pincel:I('<path d="M14.5 4.5l5 5L10 19l-5.5 1 1-5.5z"/><path d="M12.5 6.5l5 5"/>'),
    fondo:I('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 11l7-7M4 17l13-13M8 20l12-12M14 20l6-6"/>'),
    pieza:I('<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M8 15.5l3-3 2 2 3-3.5"/><circle cx="9.5" cy="8" r="1.3"/>'),
    letra:I('<path d="M3 19L8 5.5 13 19M5 14.5h6"/><path d="M20.5 19v-5.5a3 3 0 0 0-5.6-1.4M20.5 15c-3.6 0-5.7.9-5.7 2.3a1.8 1.8 0 0 0 3.4.6"/>'),
    color:I('<path d="M12 3.5c3 4 6 7 6 10.5a6 6 0 0 1-12 0c0-3.5 3-6.5 6-10.5z"/>'),
    efecto:I('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.2 6.2l2.6 2.6M15.2 15.2l2.6 2.6M6.2 17.8l2.6-2.6M15.2 8.8l2.6-2.6"/>'),
    tamano:I('<path d="M5 19L19 5M19 5h-5.5M19 5v5.5M5 19h5.5M5 19v-5.5"/>'),
    curva:I('<path d="M3.5 17c3-8 14-8 17 0"/><path d="M7 19.5h10" opacity=".45"/>'),
    mover:I('<path d="M3.5 12H11M5 8h4.5M5 16h4.5"/><circle cx="16.5" cy="12" r="4"/>'),
    mas:I('<circle cx="6" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18" cy="12" r="1.2" fill="currentColor"/>'),
    todas:I('<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>'),
    opacidad:I('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'),
    grano:I('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h.01M12 9h.01M16 8h.01M9 12h.01M14 13h.01M8 16h.01M12 16h.01M16 16h.01" stroke-width="2.4"/>'),
    detras:I('<rect x="3.5" y="8.5" width="11" height="11" rx="1.5"/><path d="M9.5 8.5V5.5A1.5 1.5 0 0 1 11 4h7.5A1.5 1.5 0 0 1 20 5.5V13a1.5 1.5 0 0 1-1.5 1.5h-4"/>'),
    alinear:I('<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6" rx=".8"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/>'),
    alIzq:I('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>'),
    alCentro:I('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>'),
    alDer:I('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>'),
    plantilla:I('<path d="M6 3.5h12v17H6z" stroke-dasharray="1.6 2.2"/><path d="M9 15.5l6-7"/>'),
    papel:I('<path d="M6 3.5h8.5l3.5 3.5v13.5H6z"/><path d="M14.5 3.5V7H18"/>'),
    liso:I('<rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor" fill-opacity=".85"/>'),
    hueco:I('<rect x="4" y="4" width="16" height="16" rx="2"/>'),
    degradado:I('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v16M12 4v16" opacity=".75"/><path d="M15.5 4v16" opacity=".4"/>'),
    encuadre:I('<path d="M7 3v14h14M3 7h14v14"/>'),
    figura:I('<circle cx="9" cy="9" r="5"/><rect x="11" y="11" width="9" height="9" rx="1"/>'),
    borde:I('<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="7.5" y="7.5" width="9" height="9" rx="1"/>'),
    revelar:I('<rect x="4" y="3.5" width="16" height="17" rx="1.5"/><path d="M7.5 3.5v17M16.5 3.5v17M4 8h3.5M4 12h3.5M4 16h3.5M16.5 8H20M16.5 12H20M16.5 16H20"/>'),
    acabado:I('<path d="M4.5 19.5l4-4M14 4l6 6-8 8-6-6z"/>'),
    acomodo:I('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 11h16M11 11v9"/>'),
    grafico:I('<circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v15M4.5 12h15"/>'),
    juego:I('<rect x="3" y="7" width="8" height="10" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/>'),
    paleta:I('<circle cx="8" cy="8.5" r="2.6"/><circle cx="15.5" cy="8" r="2.6"/><circle cx="16.5" cy="15.5" r="2.6"/><circle cx="8.5" cy="16" r="2.6"/>'),
    tintas:I('<path d="M4 20h16"/><path d="M6.5 16.5V9M10.5 16.5V5.5M14.5 16.5v-5M18.5 16.5V8" stroke-width="3"/>'),
    original:I('<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4"/>'),
    fino:I('<path d="M5 6h14M5 12h14M5 18h14"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="7" cy="18" r="2" fill="currentColor"/>'),
    otra:I('<path d="M4 8h12l-3-3M20 16H8l3 3"/>'),
    nuevo:I('<path d="M12 5v14M5 12h14"/>'),
    ajustes:I('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    peso:I('<path d="M5 19L10 5h4l5 14M7.5 13h9" stroke-width="2.8"/>'),
    cursiva:I('<path d="M10 4.5h7M7 19.5h7M14 4.5l-4 15"/>'),
    sin:I('<circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11"/>'),
    estrella:I('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>'),
    estrellaLlena:I('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="currentColor"/>'),
    fijar:I('<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>'),
    grosor:I('<path d="M4 7h16" stroke-width="1.2"/><path d="M4 12h16" stroke-width="2.6"/><path d="M4 17.5h16" stroke-width="4.4"/>'),
  };
  const registraIcono=(nombre,trazos)=>{ICONOS[nombre]=I(trazos);};
  // ── PIEZAS DE LA INTERFAZ ─────────────────────────────────────────────────────────────────────────────────────
  const div=(cls,attrs={})=>{const el=document.createElement('div');el.className=cls;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
  // (escribiendo, tocar una tecla no le quita el foco al texto: el teclado no se cierra)
  const sinRobarFoco=el=>{el.addEventListener('pointerdown',e=>{if(writing)e.preventDefault();});return el;};
  function tecla(k,{icono=null,texto='',desc='',fn,pulsada=null,cls='',deshabilitada=false}={}){
    const b=document.createElement('button');b.type='button';b.dataset.k=k;if(cls)b.className=cls;
    if(icono&&ICONOS[icono])b.insertAdjacentHTML('beforeend',ICONOS[icono]);
    if(texto){const s=document.createElement('span');s.textContent=texto;b.append(s);}
    const d=desc||texto||k;b.setAttribute('aria-label',d);b.title=d;
    if(pulsada!=null)b.setAttribute('aria-pressed',String(!!pulsada));
    if(deshabilitada)b.disabled=true;
    b.onclick=fn||null;return sinRobarFoco(b);
  }
  // Una ficha: su lienzo (de Fichas, por llave) con el resultado dibujado. tam 'f' (fila viva), 'g' (hoja) o 'r' (las
  // recientes de la hoja: mismo tamaño, su propio lienzo).
  const MEDIDAS={f:[64,56],g:[88,54],r:[88,54]};
  function ficha(k,{llave,sello,pinta,desc,pulsada=false,fn,nombre=null,vivo=false,tam='f'}){
    const b=document.createElement('button');b.type='button';b.className='ficha';b.dataset.k=k;
    b.setAttribute('aria-label',desc);b.title=desc;b.setAttribute('aria-pressed',String(!!pulsada));
    const [w,h]=MEDIDAS[tam]||MEDIDAS.f,c=Fichas.lienzo(tam+':'+llave,Math.round(w*dpr()),Math.round(h*dpr()));
    b.append(c);
    if(nombre){const s=document.createElement('span');s.textContent=nombre;b.append(s);}
    Fichas.pide(c,sello,pinta,{vivo});
    b.onclick=fn;return sinRobarFoco(b);
  }
  const estilo=n=>getComputedStyle(document.body).getPropertyValue(n).trim();
  // La ficha de «elegir una foto»: un ＋ con la tinta y la tecla de la piel.
  const pintaMas=c=>{const g=c.getContext('2d');g.fillStyle=estilo('--key')||'#2d3324';g.fillRect(0,0,c.width,c.height);g.strokeStyle=estilo('--ink')||'#f3eedd';g.lineWidth=c.width*.04;g.lineCap='round';const x=c.width/2,y=c.height/2,r=c.height*.2;g.beginPath();g.moveTo(x-r,y);g.lineTo(x+r,y);g.moveTo(x,y-r);g.lineTo(x,y+r);g.stroke();};
  // ── LO RECIENTE (por propiedad: letra, efecto, movimiento…) ─────────────────────────────────────────────────────
  const LLAVE_RECIENTES='flip.estudio2.recientes';
  let recientes=null;
  function leeRecientes(){if(!recientes){try{recientes=JSON.parse(localStorage.getItem(LLAVE_RECIENTES))||{};}catch(_){recientes={};}}return recientes;}
  function reciente(prop,id){
    if(!prop||id==null)return;const r=leeRecientes(),l=(r[prop]||[]).filter(x=>x!==id);l.unshift(id);r[prop]=l.slice(0,8);
    try{localStorage.setItem(LLAVE_RECIENTES,JSON.stringify(r));}catch(_){}
  }
  // ── LA FILA VIVA DE FICHAS ─────────────────────────────────────────────────────────────────────────────────────
  // spec: {clave, prop, titulo, opciones:[{id,nombre}], actual, aplica(id), sello(id), pinta(id) → (c,t,ms), vivo?(id),
  //        pulsada?(id), repite?, sinPaso?, cabeza?() → teclas para la hoja, extra?() → teclas al final de la fila}
  // El orden de la fila se fija al abrirla (la actual y las recientes primero) y no se mueve mientras se toca.
  function ordenDe(spec,n){
    const llave=spec.clave+'|'+(selected||modo)+'|'+n;let o=ordenes.get(llave);
    const ids=new Set(spec.opciones.map(x=>x.id));
    if(o&&o.every(id=>ids.has(id))&&(spec.actual==null||!ids.has(spec.actual)||o.includes(spec.actual)))return o;
    const lista=[];const pon=id=>{if(id!=null&&ids.has(id)&&!lista.includes(id))lista.push(id);};
    pon(spec.actual);for(const id of leeRecientes()[spec.prop]||[])pon(id);for(const x of spec.opciones)pon(x.id);
    o=lista.slice(0,n);ordenes.set(llave,o);return o;
  }
  function aplicaDe(spec,id){
    if(spec.actual===id&&!spec.repite)return;
    if(!spec.sinPaso)checkpoint();
    try{spec.aplica(id);}catch(err){console.error(err);}
    reciente(spec.prop,id);editorDirty=true;saved();info();drawRail();
  }
  function fichaDe(spec,id,tam){
    const op=spec.opciones.find(x=>x.id===id);if(!op)return null;
    const vivo=!!spec.vivo?.(id);
    return ficha('op-'+id,{llave:spec.clave+':'+id+(vivo?':vivo':''),sello:spec.sello(id),pinta:spec.pinta(id),desc:spec.titulo+' · '+op.nombre,
      pulsada:spec.pulsada?spec.pulsada(id):spec.actual===id,fn:()=>aplicaDe(spec,id),nombre:tam==='f'?null:op.nombre,vivo,tam});
  }
  const anchoDe=el=>{const r=el.getBoundingClientRect();return r.width>40?r.width:Math.min(innerWidth,520)-16;};
  const cabenEn=rail=>Math.max(3,Math.min(6,Math.floor((anchoDe(rail)-16+4)/(52+4))));
  function filaFichas(rail,spec,antes=[]){
    specActivo=spec;
    // (en la mesa la rejilla entera ya está abajo: aquí solo van las teclas de más, como volver o el color fino)
    if(escritorio.matches){const t=[...antes,...(spec.extra?.()||[])];if(t.length){const f=div('viva teclas');f.append(...t);rail.append(f);}return;}
    const fila=div('viva fichas');for(const a of antes)fila.append(a);
    const extra=spec.extra?.()||[];
    const libres=cabenEn(rail)-antes.length-extra.length;
    const caben=spec.opciones.length<=libres;
    const n=caben?spec.opciones.length:Math.max(2,libres-1);
    for(const id of ordenDe(spec,n)){const f=fichaDe(spec,id,'f');if(f)fila.append(f);}
    if(!caben)fila.append(tecla('todas',{icono:'todas',texto:'TODAS',desc:'Ver todas: '+spec.titulo+' ('+spec.opciones.length+')',fn:()=>abreHoja('todas'),cls:'todas'}));
    for(const e of extra)fila.append(e);
    rail.append(fila);
  }
  // ── DESLIZADOR (riel ancho, pulgar ≥ 44 px con su valor, imán en los valores naturales) ─────────────────────────
  // sinPaso: no da paso de deshacer (lo da el módulo, como el pincel).
  function deslizador({nombre,min,max,valor,texto,pon,imanes=[],paso=1,sinPaso=false}){
    const caja=div('deslizador2',{role:'slider',tabindex:'0','aria-label':nombre,'aria-valuemin':String(min),'aria-valuemax':String(max)});
    const riel=div('riel'),lleno=div('lleno'),pulgar=div('pulgar');riel.append(lleno);caja.append(riel,pulgar);
    for(const m of imanes){const t=div('iman');t.style.left='calc(22px + (100% - 44px) * '+((m-min)/(max-min))+')';caja.append(t);}
    let v=valor,tomado=false;
    const pinta=()=>{const f=(v-min)/(max-min);pulgar.style.left='calc((100% - 44px) * '+f+')';lleno.style.width=(f*100)+'%';pulgar.textContent=texto(v);caja.setAttribute('aria-valuenow',String(v));caja.setAttribute('aria-valuetext',texto(v));};
    const pone=x=>{
      let n=Math.round(x/paso)*paso;for(const m of imanes)if(Math.abs(n-m)<=(max-min)*.03)n=m;
      n=Math.max(min,Math.min(max,n));if(n===v)return;v=n;
      if(!tomado){if(!sinPaso)checkpoint();tomado=true;}pon(v);editorDirty=true;pinta();
    };
    const suelta=()=>{if(tomado){tomado=false;saved();}};
    caja.onpointerdown=e=>{e.preventDefault();caja.setPointerCapture(e.pointerId);caja.classList.add('tomado');mueve(e);};
    const mueve=e=>{const r=caja.getBoundingClientRect();pone(min+(max-min)*Math.max(0,Math.min(1,(e.clientX-r.left-22)/Math.max(1,r.width-44))));};
    caja.onpointermove=e=>{if(caja.hasPointerCapture(e.pointerId))mueve(e);};
    caja.onpointerup=caja.onpointercancel=()=>{caja.classList.remove('tomado');suelta();};
    caja.onkeydown=e=>{const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];if(!d)return;e.preventDefault();pone(v+d*paso*(e.shiftKey?10:1));};
    caja.onkeyup=suelta;caja.onblur=suelta;
    pinta();return sinRobarFoco(caja);
  }
  // ── COLOR: las cinco tintas de la pieza, el espectro de un gesto y el selector fino ──────────────────────────────
  function hsvHex(h,s,v){const f=n=>{const k=(n+h/60)%6;return Math.round((v-v*s*Math.max(0,Math.min(k,4-k,1)))*255);};return '#'+[f(5),f(3),f(1)].map(x=>x.toString(16).padStart(2,'0')).join('');}
  function tonoDe(hex){const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),M=Math.max(r,g,b),m=Math.min(r,g,b),c=M-m;if(!c)return null;return ((M===r?(g-b)/c:M===g?(b-r)/c+2:(r-g)/c+4)*60+360)%360;}
  const paso=cs=>{if(!cs.sinPaso)checkpoint();};
  function espectro(cs){
    const e=div('espectro',{role:'slider',tabindex:'0','aria-label':'Color libre · arrastra (arriba más claro, abajo más oscuro)','aria-valuemin':'0','aria-valuemax':'360'});
    const marca=div('marca');e.append(marca);
    let tomado=false,inicio=null,h=tonoDe(cs.lee()||'#000000')??0;
    const ponMarca=()=>{marca.style.left=(h/360*100)+'%';e.setAttribute('aria-valuenow',String(Math.round(h)));};ponMarca();
    const aplica=hex=>{if(!tomado){paso(cs);tomado=true;}cs.pon(hex);editorDirty=true;e.style.setProperty('--c',hex);};
    e.onpointerdown=ev=>{
      ev.preventDefault();e.setPointerCapture(ev.pointerId);e.classList.add('abierto');
      inicio={y:ev.clientY,r:(e.parentElement||e).getBoundingClientRect()};mueve(ev);
    };
    const mueve=ev=>{
      const r=inicio.r,x=Math.max(0,Math.min(1,(ev.clientX-r.left)/Math.max(1,r.width))),dy=Math.max(-1,Math.min(1,(inicio.y-ev.clientY)/110));
      h=Math.min(359.9,x*360);ponMarca();aplica(hsvHex(h,dy>0?1-dy*.88:1,dy<0?1+dy*.85:1));
    };
    e.onpointermove=ev=>{if(e.hasPointerCapture(ev.pointerId))mueve(ev);};
    e.onpointerup=e.onpointercancel=()=>{e.classList.remove('abierto');if(tomado){tomado=false;saved();drawRail();}};
    e.onkeydown=ev=>{const d={ArrowLeft:-1,ArrowRight:1}[ev.key];if(!d)return;ev.preventDefault();h=(h+d*10+360)%360;ponMarca();aplica(hsvHex(h,1,1));};
    e.onkeyup=()=>{if(tomado){tomado=false;saved();}};
    return sinRobarFoco(e);
  }
  function muestra(k,hex,{desc,pulsada,fn}){
    const b=tecla(k,{desc,fn,pulsada,cls:'muestra2'});b.style.setProperty('--c',hex||'transparent');if(!hex)b.classList.add('sin');return b;
  }
  // cs: {titulo, lee() → hex, pon(hex), quita?(), sinPaso?} — la fila de color de lo que se edita.
  function filaColor(rail,cs,antes=[]){
    colorActivo=cs;specActivo=null;
    const fila=div('viva color');for(const a of antes)fila.append(a);
    const tintas=Dibujo.paletteOf(state.doc).slice(1),act=(cs.lee()||'').toLowerCase();
    const cambia=fn=>{paso(cs);fn();editorDirty=true;saved();drawRail();};
    if(cs.quita)fila.append(muestra('sin',null,{desc:'Sin '+cs.titulo.toLowerCase(),pulsada:!cs.lee(),fn:()=>cambia(()=>cs.quita())}));
    tintas.forEach((hex,i)=>fila.append(muestra('tinta-'+i,hex,{desc:cs.titulo+' · tinta '+(i+1)+' de la pieza '+hex.toUpperCase(),pulsada:act===hex.toLowerCase(),fn:()=>{if(act!==hex.toLowerCase())cambia(()=>cs.pon(hex));}})));
    const libre=act&&!tintas.some(t=>t.toLowerCase()===act);
    const e=espectro(cs);if(libre){e.classList.add('propio');e.style.setProperty('--c',act);}fila.append(e);
    fila.append(tecla('fino',{icono:'fino',desc:cs.titulo+' fino: tono, luz y HEX',fn:()=>abreFino(cs)}));
    rail.append(fila);
  }
  // ── LAS PESTAÑAS DE CADA COSA ──────────────────────────────────────────────────────────────────────────────────
  // Una pestaña: {id, nombre, icono, spec?() → fila de fichas | fila?(rail) → su fila | accion?() → tecla que actúa,
  //               pulsada?(), deshabilitada?(), alTocar?()}
  const doc=()=>state.doc;
  const ES_TEXTO=o=>o.tipo==='texto'||(!!o.role&&o.role!=='graphic');
  const conColor=o=>o.adorno?!Dibujo.adornos(doc(),10,10).find(a=>a.tipo===o.adorno)?.sinColor:!o.tipo||['texto','forma'].includes(o.tipo)||('color' in o&&o.tipo!=='trazo');
  const tintaTexto=o=>o.color||Dibujo.paletteOf(doc())[2];
  const muestraDe=o=>{const t=String(o.texto??o.text??'').trim().split('\n')[0].replace(/\s+/g,' ');const a=Array.from(t).slice(0,5).join('').trim();return a||'Aa';};
  // La firma de una capa para el sello de sus fichas (sin su lugar: moverla no repinta las fichas).
  const firma=o=>{const {x,y,escala,giro,dx,dy,scale,angle,...resto}=o;return JSON.stringify(resto)+Dibujo.paletteOf(doc()).join();};
  const firmaPieza=()=>JSON.stringify([doc().style,doc().format,doc().objects,doc().paleta,doc().fondo,photo?photo.src.length:0]);
  function capaCon(o,campo,valor){return c=>{Fichas.capa(c,o,{[campo]:valor});};}
  // (una capa de plantilla se ve dentro de la pieza: la ficha es la pieza entera con ese cambio)
  function piezaCon(o,cambio){return (c)=>Fichas.pieza(c,v=>{const q=v.objects.find(x=>x.id===o.id);if(q)cambio(q,v);});}
  function tabLetra(o){
    const libre=o.tipo==='texto';
    return {id:'letra',nombre:'LETRA',icono:'letra',spec:()=>{
      const letras=Riel.letrasCapa(),pal=Dibujo.paletteOf(doc()),texto=muestraDe(o),tinta=libre?tintaTexto(o):(o.color||pal[2]),fondo=Fichas.fondoPara(tinta,pal[1]);
      const ops=(libre?[]:[{id:'pieza',nombre:'DE LA PIEZA',valor:doc().style.font}]).concat(letras.map(l=>({id:String(l.valor),nombre:l.nombre,valor:l.valor})));
      const actual=libre?String(typeof o.letra==='string'?o.letra:(o.letra|0)):(o.font==null?'pieza':String(o.font));
      const peso=libre?(o.peso||0):0,cursiva=libre&&!!o.cursiva;
      return {clave:'letra',prop:'letra',titulo:'LETRA',opciones:ops,actual,
        aplica:id=>{const op=ops.find(x=>x.id===id);
          if(libre){o.letra=op.valor;if(!Riel.familiaDe(o.letra)?.ejes?.some(e=>e.id==='cursiva'))delete o.cursiva;}
          else if(id==='pieza')delete o.font;else o.font=op.valor;},
        sello:id=>['L',id,texto,tinta,fondo,peso,cursiva].join('|'),
        pinta:id=>c=>{const op=ops.find(x=>x.id===id);return Fichas.letra(c,{texto,valor:op.valor,peso,cursiva,tinta,fondo,nombre:op.nombre});},
        cabeza:libre?()=>teclasPeso(o,tinta,fondo):null};
    }};
  }
  // PESO y CURSIVA: teclas que ciclan y dibujan su estado («Aa» en ese peso, derecha o inclinada).
  function teclasPeso(o,tinta,fondo){
    const out=[],P=Lienzo.PESOS,i=Math.max(0,P.findIndex(x=>x[1]===(o.peso||0))),sig=P[(i+1)%P.length];
    out.push(ficha('peso',{llave:'peso:'+i,sello:['P',i,o.letra,tinta,fondo].join('|'),pinta:c=>Fichas.letra(c,{texto:'Aa',valor:o.letra??0,peso:P[i][1],tinta,fondo,nombre:'Aa'}),
      desc:'Peso: '+P[i][0]+' · tocar: '+sig[0],fn:()=>{checkpoint();o.peso=sig[1];if(!o.peso)delete o.peso;editorDirty=true;saved();drawRail();}}));
    if(Riel.familiaDe(o.letra??0)?.ejes?.some(e=>e.id==='cursiva'))
      out.push(ficha('cursiva',{llave:'cursiva:'+!!o.cursiva,sello:['C',!!o.cursiva,o.letra,o.peso,tinta,fondo].join('|'),pinta:c=>Fichas.letra(c,{texto:'Aa',valor:o.letra??0,peso:o.peso||0,cursiva:!!o.cursiva,tinta,fondo,nombre:'Aa'}),
        desc:o.cursiva?'Cursiva · tocar: derecha':'Derecha · tocar: cursiva',pulsada:!!o.cursiva,fn:()=>{checkpoint();if(o.cursiva)delete o.cursiva;else o.cursiva=true;editorDirty=true;saved();drawRail();}}));
    return out;
  }
  function tabColor(o,campo='color',{nombre='COLOR',icono='color',quita=false,defecto=null}={}){
    return {id:'color-'+campo,nombre,icono,fila:rail=>filaColor(rail,{titulo:nombre,
      lee:()=>o[campo]||(defecto?defecto():campo==='color'&&ES_TEXTO(o)?tintaTexto(o):null),
      pon:hex=>{o[campo]=hex;},quita:quita?()=>{o[campo]=null;}:null})};
  }
  function tabEfecto(o){
    const libre=o.tipo==='texto';
    return {id:'efecto',nombre:'EFECTO',icono:'efecto',spec:()=>{
      const ops=(libre?[]:[{id:'pieza',nombre:'DE LA PIEZA'}]).concat(Dibujo.efectosCapa.map((n,i)=>({id:String(i),nombre:n})));
      const actual=libre?String(o.efecto|0):(o.effect==null?'pieza':String(o.effect)),f=firma(o);
      return {clave:'efecto',prop:'efecto',titulo:'EFECTO',opciones:ops,actual,
        aplica:id=>{if(libre)o.efecto=+id;else if(id==='pieza')delete o.effect;else o.effect=+id;},
        sello:id=>'E|'+id+'|'+f,
        pinta:id=>libre?(c=>Fichas.capa(c,o,{efecto:+id},.3,{corto:true})):piezaCon(o,q=>{if(id==='pieza')delete q.effect;else q.effect=+id;})};
    }};
  }
  function tabMover(o){
    const libre=!!o.tipo;
    return {id:'mover',nombre:'MOVER',icono:'mover',spec:()=>{
      const ops=(libre?[]:[{id:'pieza',nombre:'DE LA PIEZA'}]).concat(Dibujo.movsCapa.map(([id,n])=>({id,nombre:n})));
      const actual=libre?(o.mov||'quieto'):(o.mov==null?'pieza':o.mov),f=firma(o);
      const fase=(ms,vivo)=>vivo?((ms/1000)/Dibujo.LAZO)%1:.3,vivo=id=>id===actual&&id!=='quieto'&&id!=='pieza';
      return {clave:'mover',prop:'mov',titulo:'MOVIMIENTO',opciones:ops,actual,
        aplica:id=>{if(id==='pieza'||(libre&&id==='quieto'))delete o.mov;else o.mov=id;},
        sello:id=>'M|'+id+'|'+f,vivo,
        pinta:id=>libre?(c,t,ms)=>{Fichas.capa(c,o,{mov:id==='quieto'?undefined:id},fase(ms,vivo(id)),{corto:false});if(!vivo(id))Fichas.signoMov(c,id,tintaTexto(o));}
          :(c,t,ms)=>Fichas.pieza(c,v=>{const q=v.objects.find(x=>x.id===o.id);if(q){if(id==='pieza')delete q.mov;else q.mov=id;}},fase(ms,vivo(id)))};
    }};
  }
  // FORMA del texto: TAMAÑO o CURVA en un riel ancho, y la alineación que cicla dibujando su estado.
  function tabFormaTexto(o){
    return {id:'forma',nombre:'FORMA',icono:'tamano',fila:rail=>{
      const fila=div('viva forma');
      fila.append(tecla('tam',{icono:'tamano',desc:'Tamaño',pulsada:formaCual==='tam',fn:()=>{formaCual='tam';drawRail();}}),
        tecla('curva',{icono:'curva',desc:'Curva',pulsada:formaCual==='curva',fn:()=>{formaCual='curva';drawRail();}}));
      if(formaCual==='curva'&&o.tipo==='texto')fila.append(deslizador({nombre:'Curva del texto',min:-100,max:100,valor:Math.round(+o.curva||0),imanes:[0],texto:x=>(x>0?'+':x<0?'−':'')+Math.abs(x),pon:x=>{if(x)o.curva=x;else delete o.curva;}}));
      else fila.append(deslizador({nombre:'Tamaño del texto',min:10,max:400,valor:Math.round(Lienzo.escalaDe(o)*100),imanes:[100],texto:x=>x+'%',pon:x=>Lienzo.ponEscala(o,x/100)}));
      if(o.tipo==='texto')fila.append(teclaAlinea(o));
      rail.append(fila);
    }};
  }
  function teclaAlinea(o){
    const al=o.alinea||'centro',sig={izq:'centro',centro:'der',der:'izq'}[al],nom={izq:'izquierda',centro:'centro',der:'derecha'};
    return tecla('alinea',{icono:{izq:'alIzq',centro:'alCentro',der:'alDer'}[al],desc:'Alineación: '+nom[al]+' · tocar: '+nom[sig],fn:()=>{checkpoint();o.alinea=sig;editorDirty=true;saved();drawRail();}});
  }
  // MÁS: lo de toda capa (opacidad, grano, detrás, en la pieza) y lo que no cupo en las pestañas. (El CANDADO va en la
  // pila de CAPAS: aquí no cabría junto a cuatro pestañas de más a 360 px.)
  function tabMas(o,extra=[]){
    return {id:'mas',nombre:'MÁS',icono:'mas',extra,fila:rail=>{
      const fila=div('viva teclas');
      fila.append(tecla('opacidad',{icono:'opacidad',texto:Math.round((o.opacidad??1)*100)+' %',desc:'Opacidad',fn:()=>abreSub('opacidad')}));
      if(ES_TEXTO(o)||Lienzo.CON_GRANO.has(o.tipo))fila.append(tecla('grano',{icono:'grano',texto:'GRANO',desc:'Grano de la capa · '+Math.round((+o.grano||0)*100),fn:()=>abreSub('grano')}));
      if(o.tipo&&typeof Detras!=='undefined')fila.append(tecla('detras',{icono:'detras',texto:'DETRÁS',desc:'Detrás: la foto pasa por delante de la capa',fn:()=>Riel.usaTecla(Detras.def)}));
      fila.append(tecla('enpieza',{icono:'alinear',texto:'ACOMODAR',desc:'Acomodar en la pieza',fn:()=>abreSub('enpieza')}));
      for(const t of extra)fila.append(tecla('tab-'+t.id,{icono:t.icono,texto:t.nombre,desc:t.nombre,fn:()=>abreSub('tab:'+t.id)}));
      rail.append(fila);
    }};
  }
  function tabMandos(o,mandos){
    const def=Lienzo.tipo(o.tipo);
    return {id:'mandos',nombre:def?.nombre||'AJUSTES',icono:'ajustes',fila:rail=>{
      const fila=div('viva teclas');
      for(const m of mandos){
        if(m.regla){const r=m.regla,v=+o[r.prop];fila.append(tecla('mando-'+m.id,{icono:'tamano',texto:m.nombre+' '+(r.step<1?v.toFixed(2):Math.round(v)),desc:m.nombre,fn:()=>abreSub('regla:'+m.id)}));}
        else if(m.abre)fila.append(tecla('mando-'+m.id,{icono:'ajustes',texto:m.nombre,desc:m.nombre,fn:()=>abreHoja('mando:'+m.id)}));
        else fila.append(tecla('mando-'+m.id,{icono:m.id==='otra'?'otra':m.id==='texto'?'texto':m.id==='relleno'?'liso':m.id==='contorno'?'borde':'ajustes',texto:m.nombre,desc:m.nombre,
          pulsada:m.id==='relleno'?!!o.color:m.id==='contorno'?!!o.contorno:null,fn:()=>{try{m.hace?.(Lienzo.api);}catch(err){console.error(err);}drawRail();}}));
      }
      rail.append(fila);
    }};
  }
  const mandosDe=o=>{try{return Lienzo.tipo(o.tipo)?.mandos?.(o,Lienzo.api)||[];}catch(err){console.error(err);return [];}};
  // FIGURA de la capa FORMA de antes (rectángulo, elipse, línea) y su CONTORNO.
  function tabFiguraForma(o){
    return {id:'figura',nombre:'FIGURA',icono:'figura',spec:()=>{
      const ops=[['rect','RECTÁNGULO'],['elipse','ELIPSE'],['linea','LÍNEA']].map(([id,nombre])=>({id,nombre})),f=firma(o);
      return {clave:'figura-forma',prop:'figura',titulo:'FIGURA',opciones:ops,actual:o.figura,
        aplica:id=>{o.figura=id;if(!o.color)o.color=Dibujo.paletteOf(doc())[id==='linea'?2:3];if(id==='linea')o.grosor=Math.max(o.grosor||10,14);else if(!o.h)o.h=300;},
        sello:id=>'F|'+id+'|'+f,pinta:id=>capaCon(o,'figura',id)};
    }};
  }
  function tabContorno(o){
    return {id:'contorno',nombre:'CONTORNO',icono:'borde',fila:rail=>filaColor(rail,{titulo:'CONTORNO',lee:()=>o.contorno||null,pon:hex=>{o.contorno=hex;},quita:()=>{o.contorno=null;}},
      [tecla('grosor',{icono:'grosor',desc:'Grosor del contorno',fn:()=>abreSub('grosor-forma')})])};
  }
  // GRÁFICO (capa): el generador, la variante (semilla) y el orden de sus colores, todo con la capa dibujada.
  function tabsGrafico(o){
    const f=()=>firma(o),gens=()=>(globalThis.flipGraficos?.lista()||[]).map(g=>({id:g.id,nombre:g.nombre}));
    return [
      {id:'generador',nombre:'GRÁFICO',icono:'grafico',spec:()=>({clave:'generador',prop:'generador',titulo:'GRÁFICO',opciones:gens(),actual:o.generador,
        aplica:id=>{o.generador=id;},sello:id=>'G|'+id+'|'+f(),pinta:id=>capaCon(o,'generador',id)})},
      {id:'variante',nombre:'OTRA',icono:'otra',spec:()=>{const s=o.semilla>>>0,ops=[0,1,2,3,4,5,6,7].map(k=>({id:String((s+k)>>>0),nombre:k?'VARIANTE '+(k+1):'ESTA'}));
        return {clave:'variante',prop:null,titulo:'VARIANTE',opciones:ops,actual:String(s),aplica:id=>{o.semilla=+id>>>0;},sello:id=>'V|'+id+'|'+f(),pinta:id=>capaCon(o,'semilla',+id>>>0)};}},
      {id:'colores',nombre:'COLORES',icono:'paleta',spec:()=>{const base=o.colores||[];const rot=k=>{const [a,...t]=base;const r=t.slice(k).concat(t.slice(0,k));return [a,...r];};
        const ops=[0,1,2,3].map(k=>({id:String(k),nombre:k?'ORDEN '+(k+1):'ESTE'}));
        return {clave:'colores',prop:null,titulo:'COLORES',opciones:ops,actual:'0',aplica:id=>{o.colores=rot(+id);},sello:id=>'K|'+id+'|'+f(),pinta:id=>capaCon(o,'colores',rot(+id))};}},
    ];
  }
  function tabsRecorte(o){
    const cat=Lienzo.bandeja()?.catalogo;
    return [
      {id:'encuadre',nombre:'ENCUADRE',icono:'encuadre',fila:rail=>{
        const fila=div('viva forma'),m=mandosDe(o).find(x=>x.id==='encuadre');
        fila.append(tecla('ajustar',{icono:'encuadre',texto:'AJUSTAR',desc:'Ajustar el encuadre con el dedo',fn:()=>{try{m?.hace?.(Lienzo.api);}catch(err){console.error(err);}}}));
        fila.append(deslizador({nombre:'Acercar la foto',min:100,max:400,valor:Math.round((o.encuadre?.zoom||1)*100),imanes:[100],texto:x=>x+'%',pon:x=>{o.encuadre={...(o.encuadre||{x:0,y:0}),zoom:x/100};}}));
        rail.append(fila);}},
      {id:'figura',nombre:'FIGURA',icono:'figura',spec:()=>{
        const ops=(cat?.recortes||[]).map(([id,nombre])=>({id,nombre})),f=firma(o),img=Dibujo.imagen(o.fotoId);
        const medidas=id=>cat?cat.medidasFoto(img,id):{};
        return {clave:'recorte',prop:'recorte',titulo:'FIGURA',opciones:ops,actual:o.figura,
          aplica:id=>{Object.assign(o,{figura:id,nombre:ops.find(x=>x.id===id).nombre,...medidas(id)});},
          sello:id=>'R|'+id+'|'+f,pinta:id=>c=>Fichas.capa(c,o,{figura:id,...medidas(id)})};
      }},
      tabColor(o,'borde',{nombre:'BORDE',icono:'borde',quita:true,defecto:()=>null}),
    ];
  }
  // Las pestañas registradas desde afuera (ENGANCHES.md): las que valen para `donde`.
  function deFuera(donde,o){
    const out=[];
    for(const r of registradas){try{if(r.donde===donde||(typeof r.donde==='function'&&r.donde(o||null,donde))){const t=r.crea(o||null,ayuda);if(t)out.push(...[].concat(t));}}catch(err){console.error(err);}}
    return out;
  }
  function contextoCapa(o){
    const t=[];const clave=o.tipo||(o.adorno?'adorno':o.role==='graphic'?'grafico-plantilla':'plantilla');
    if(o.tipo==='texto')t.push(tabLetra(o),tabColor(o),tabEfecto(o),tabFormaTexto(o),tabMover(o));
    else if(ES_TEXTO(o))t.push(tabLetra(o),tabColor(o),tabEfecto(o),tabMover(o),tabFormaTexto(o));
    else if(o.role==='graphic')t.push(tabPiezaEstilo('kit','GRÁFICO','grafico',Dibujo.kits),tabColor(o));
    else if(o.adorno){if(conColor(o))t.push(tabColor(o));}
    else if(o.tipo==='estampilla'&&typeof Estampillas!=='undefined')t.push(...Estampillas.pestanas(o,ayuda));
    else if(o.tipo==='recorte')t.push(...tabsRecorte(o).slice(0,2),Foto.pestana(o),...tabsRecorte(o).slice(2),tabMover(o));
    else if(o.tipo==='trazo'){const def=Lienzo.tipo('trazo');t.push({id:'pincel',nombre:'PINCEL',icono:'pincel',fila:rail=>{const fila=div('viva teclas');fila.append(tecla('seguir',{icono:'pincel',texto:'SEGUIR DIBUJANDO',desc:'Seguir dibujando en esta capa',fn:()=>Riel.usaTecla(def,'trazo')}));rail.append(fila);}},tabMover(o));}
    else if(o.tipo==='forma')t.push(tabColor(o),tabFiguraForma(o),tabContorno(o),tabMover(o));
    else if(o.tipo==='grafico')t.push(...tabsGrafico(o),tabMover(o));
    else{
      if(conColor(o))t.push(tabColor(o));
      const mandos=mandosDe(o);
      for(const m of mandos.filter(m=>m.color))t.push(tabColor(o,m.color,{nombre:m.nombre,icono:m.color==='borde'?'papel':'color'}));
      const otros=mandos.filter(m=>!m.color);if(otros.length)t.push(tabMandos(o,otros));
      if(Foto.deCapa(o))t.push(Foto.pestana(o));
      if(o.tipo)t.push(tabMover(o));
    }
    t.push(...deFuera('capa',o));
    return {clave,titulo:Lienzo.nombreDe(o),pestanas:conMas(t,extra=>tabMas(o,extra))};
  }
  // Máximo seis pestañas a la vista: la última es MÁS y se lleva lo que no cupo.
  function conMas(t,mas){
    if(t.length<=5)return t.concat(mas([]));
    return t.slice(0,5).concat(mas(t.slice(5)));
  }
  // ── FONDO y PIEZA (como si fueran una capa) ──────────────────────────────────────────────────────────────────
  function ponTinta(d,i,hex){if(!Array.isArray(d.paleta))d.paleta=Dibujo.paletteOf(d).slice(1);d.paleta[i]=hex;}
  function fotosDe(d){const ids=[];const visita=x=>{if(!x||typeof x!=='object')return;if(typeof x.fotoId==='string')ids.push(x.fotoId);for(const v of Object.values(x))if(v&&typeof v==='object')visita(v);};visita(d);if(state.fotoId)ids.push(state.fotoId);return ids;}
  // (el fondo puede no ser una imagen fija: un fondo con `medio` —video— lo conserva si se vuelve a elegir el mismo)
  const fondoDe=(d,id,extra={})=>({tipo:'imagen',fotoId:id,x:.5,y:.5,escala:1,...(d.fondo?.fotoId===id&&d.fondo.medio?{medio:d.fondo.medio}:{}),...extra});
  function ponFondoFoto(id,extra={}){checkpoint();doc().fondo=fondoDe(doc(),id,extra);editorDirty=true;saved();drawRail();}
  // Las fotos de las fuentes registradas (Lienzo.bandeja().registraFuente): se piden una vez por apertura de FONDO.
  const deFuentes=new Map();
  function fuentes(){
    const out=[];
    for(const f of Lienzo.bandeja()?.fuentes?.()||[]){
      let e=deFuentes.get(f.id);
      if(!e){e={items:[]};deFuentes.set(f.id,e);Promise.resolve().then(()=>f.lista()).then(items=>{e.items=Array.isArray(items)?items:[];if(modo==='fondo')drawRail();},err=>console.error(err));}
      for(const it of e.items)out.push({f,it});
    }
    return out;
  }
  async function deFuente(f,it){
    try{const b=await it.blob();if(!b)throw new Error('sin foto');const id=await P.guardaFoto(b);if(!it.medio)await P.imagen(id);ponFondoFoto(id,it.medio?{medio:it.medio}:{});}
    catch(err){console.error(err);status('NO SE PUDO ABRIR LA FOTO');}
  }
  function contextoFondo(){
    const d=doc(),plantilla=d.objects.some(o=>o.role),t=[];
    t.push({id:'liso',nombre:'LISO',icono:'liso',fila:rail=>filaColor(rail,{titulo:'FONDO',lee:()=>Dibujo.paletteOf(d)[1],pon:hex=>{d.fondo={...(d.fondo||{}),tipo:'liso'};ponTinta(d,0,hex);}})});
    t.push({id:'degradado',nombre:'DEGRADADO',icono:'degradado',spec:()=>{
      const p=Dibujo.paletteOf(d),ops=[2,3,4,5].map(i=>({id:p[i],nombre:'HACIA LA TINTA '+i}));
      if(d.fondo?.tipo==='degradado'&&d.fondo.b&&!ops.some(x=>x.id===d.fondo.b))ops.unshift({id:d.fondo.b,nombre:'EL DE AHORA'});
      const f=firmaPieza();
      return {clave:'degradado',prop:null,titulo:'DEGRADADO',opciones:ops,actual:d.fondo?.tipo==='degradado'?d.fondo.b:null,
        aplica:id=>{d.fondo={...(d.fondo||{}),tipo:'degradado',b:id};},sello:id=>'D|'+id+'|'+f,
        pinta:id=>c=>Fichas.pieza(c,v=>{v.fondo={...(v.fondo||{}),tipo:'degradado',b:id};}),
        extra:()=>d.fondo?.tipo==='degradado'?[tecla('fino',{icono:'fino',desc:'El segundo color del degradado, fino',fn:()=>abreFino({titulo:'FONDO 2',lee:()=>d.fondo.b,pon:hex=>{d.fondo.b=hex;}})})]:[]};
    }});
    // (sin fotos en el proyecto ni en las fuentes, FOTO no tiene nada que enseñar todavía: abre de una vez el selector)
    t.push({id:'foto',nombre:'FOTO',icono:'foto',alTocar:()=>{if(!fotosDe(d).length&&!fuentes().length){destinoFoto='fondo';$('file').click();}},spec:()=>{
      const ids=[...new Set(fotosDe(d))],f=firmaPieza(),de=fuentes();
      const ops=[{id:'+',nombre:'ELEGIR UNA FOTO'}].concat(ids.map((id,i)=>({id,nombre:'FOTO '+(i+1)})),de.map(({f:fu,it})=>({id:'f:'+fu.id+':'+it.id,nombre:it.nombre||fu.nombre,fu,it})));
      const es=d.fondo?.tipo==='imagen'?d.fondo.fotoId:null;
      return {clave:'fondo-foto',prop:null,titulo:'FOTO DE FONDO',opciones:ops,actual:es,repite:true,sinPaso:true,
        aplica:id=>{
          if(id==='+'){destinoFoto='fondo';$('file').click();return;}
          const op=ops.find(x=>x.id===id);if(op?.fu){deFuente(op.fu,op.it);return;}
          ponFondoFoto(id);
        },
        sello:id=>'FF|'+id+'|'+(id==='+'?estilo('--key'):f),
        pinta:id=>{const op=ops.find(x=>x.id===id);if(id==='+')return pintaMas;if(op?.fu)return c=>op.it.pinta?.(c);return c=>Fichas.pieza(c,v=>{v.fondo=fondoDe(d,id);});},
        extra:()=>d.fondo?.tipo==='imagen'?[tecla('escala',{icono:'tamano',desc:'Escala de la foto de fondo',fn:()=>abreSub('escala-fondo')})]:[]};
    }});
    if(plantilla||d.fondo)t.push({id:'original',nombre:plantilla?'ORIGINAL':'SIN FONDO',icono:'original',spec:()=>{
      const f=firmaPieza();
      return {clave:'fondo-original',prop:null,titulo:'FONDO',opciones:[{id:'orig',nombre:plantilla?'EL DEL ACOMODO':'EL DE LA PALETA'}],actual:d.fondo?null:'orig',
        aplica:()=>{delete d.fondo;},sello:()=>'O|'+f,pinta:()=>c=>Fichas.pieza(c,v=>{delete v.fondo;})};
    }});
    t.push(...deFuera('fondo'));
    return {clave:'fondo',titulo:'FONDO',pestanas:t.length>6?conMas(t,extra=>({id:'mas',nombre:'MÁS',icono:'mas',extra,fila:rail=>{const fila=div('viva teclas');for(const x of extra)fila.append(tecla('tab-'+x.id,{icono:x.icono,texto:x.nombre,desc:x.nombre,fn:()=>abreSub('tab:'+x.id)}));rail.append(fila);}})):t};
  }
  // FIJAR: lo fijo no cambia con OTRA (la propuesta siguiente de la plantilla). Tecla que cicla.
  const teclaFijar=(k,nombre)=>{const d=doc(),f=!!d.locks?.[k];return tecla('fijar',{icono:f?'candado':'fijar',desc:(f?'Fijo: ':'Fijar: ')+nombre+' (OTRA no lo cambia) · tocar: '+(f?'soltar':'fijar'),pulsada:f,fn:()=>{checkpoint();d.locks[k]=!d.locks[k];saved();drawRail();}});};
  function tabPiezaEstilo(k,nombre,icono,lista,arregla=null){
    return {id:'pieza-'+k,nombre,icono,spec:()=>{
      const d=doc(),f=firmaPieza(),ops=lista.map((n,i)=>({id:String(i),nombre:Array.isArray(n)?n[0]:n}));
      return {clave:'pieza-'+k,prop:'pieza-'+k,titulo:nombre,opciones:ops,actual:String(d.style[k]|0),
        aplica:id=>{d.style[k]=+id;if(arregla)arregla(d);},sello:id=>k+'|'+id+'|'+f,
        pinta:id=>c=>Fichas.pieza(c,v=>{v.style[k]=+id;if(arregla)arregla(v);}),
        extra:['layout','font','effect'].includes(k)&&d.objects.some(o=>o.role)?()=>[teclaFijar(k,nombre)]:null};
    }};
  }
  function tabPaleta(){
    return {id:'paleta',nombre:'PALETA',icono:'paleta',spec:()=>{
      const d=doc(),f=firmaPieza(),mias=Colores.mias();
      const ops=Dibujo.palettes.map((p,i)=>({id:'p'+i,nombre:d.photoMeta?'PALETA '+(i+1):p[0]})).concat(mias.map((m,i)=>({id:'m'+i,nombre:'MÍA '+(i+1),m})));
      const clave=Array.isArray(d.paleta)?d.paleta.join():'';const mia=ops.find(x=>x.m&&x.m.join()===clave);
      return {clave:'paleta',prop:'paleta',titulo:'PALETA',opciones:ops,actual:Array.isArray(d.paleta)?(mia?.id||null):'p'+d.style.pal,
        aplica:id=>{const op=ops.find(x=>x.id===id);if(op.m)d.paleta=op.m.slice();else{delete d.paleta;d.style.pal=+id.slice(1);}},
        sello:id=>'PA|'+id+'|'+f,
        pinta:id=>c=>Fichas.pieza(c,v=>{const op=ops.find(x=>x.id===id);if(op.m)v.paleta=op.m.slice();else{delete v.paleta;v.style.pal=+id.slice(1);}}),
        extra:d.objects.some(o=>o.role)?()=>[teclaFijar('pal','la paleta')]:null};
    }};
  }
  // TINTAS: las cinco tintas de la pieza (cada una a su color fino) y ★ para guardarla como mía.
  const NOMBRES_TINTA=['FONDO','LETRA','ACENTO 1','ACENTO 2','ACENTO 3'];
  function tabTintas(){
    return {id:'tintas',nombre:'TINTAS',icono:'tintas',fila:rail=>{
      const d=doc(),p=Dibujo.paletteOf(d).slice(1),fila=div('viva color'),ya=Colores.guardada(p);
      fila.append(tecla('mia',{icono:ya?'estrellaLlena':'estrella',desc:ya?'Quitar de mis paletas':'Guardar la paleta como mía',pulsada:ya,fn:()=>{status(Colores.alterna(Dibujo.paletteOf(doc()).slice(1)));drawRail();}}));
      p.forEach((hex,i)=>fila.append(muestra('tinta-'+i,hex,{desc:'Tinta '+NOMBRES_TINTA[i]+' '+hex.toUpperCase()+' · cambiarla',pulsada:false,
        fn:()=>abreFino({titulo:NOMBRES_TINTA[i],lee:()=>Dibujo.paletteOf(doc())[i+1],pon:hex=>ponTinta(doc(),i,hex)})})));
      rail.append(fila);
    }};
  }
  function tabRevelar(){
    return {id:'revelar',nombre:'REVELAR',icono:'revelar',spec:()=>{
      const d=doc(),Rv=Revelado,f=firmaPieza(),act=d.style.revelado?.id||'';Rv.cargaFilm().catch(()=>{});
      const ops=[{id:'',nombre:'SIN'}].concat(Rv.PELICULAS.map(([id,n])=>({id,nombre:n})),[{id:Rv.DSI,nombre:'DSI'}]);
      return {clave:'revelar',prop:'revelar',titulo:'REVELAR',opciones:ops,actual:act,
        aplica:id=>{if(id){d.style.revelado={...(d.style.revelado||{}),id};if(id!==Rv.DSI)Rv.pideTablas(id);}else delete d.style.revelado;},
        sello:id=>'RV|'+id+'|'+f+'|'+(id&&id!==Rv.DSI&&!Rv.listas.has(id)?'espera':''),
        pinta:id=>c=>{
          if(id&&id!==Rv.DSI&&!Rv.listas.has(id)){
            Fichas.pieza(c,v=>{delete v.style.revelado;});
            return Rv.cargaFilm().then(()=>{Rv.pideTablas(id);return new Promise(ok=>{let n=0;const mira=()=>{if(Rv.listas.has(id)||++n>60)ok();else setTimeout(mira,300);};mira();});});
          }
          Fichas.pieza(c,v=>{if(id)v.style.revelado={id};else delete v.style.revelado;});
        },
        // (con una foto debajo se revela LO PUESTO; FOTO TAMBIÉN pasa también la foto por la película)
        extra:act&&Rv.base(d,photo).hay?()=>[tecla('rev-foto',{icono:'foto',texto:'FOTO',desc:'FOTO TAMBIÉN: la foto también pasa por la película',pulsada:!!d.style.revelado?.foto,
          fn:()=>{checkpoint();const r={...d.style.revelado};if(r.foto)delete r.foto;else r.foto=true;d.style.revelado=r;editorDirty=true;saved();drawRail();}})]:null};
    }};
  }
  function tabPiezaMas(extra){
    const d=doc(),plantilla=d.objects.some(o=>o.role);
    return {id:'mas',nombre:'MÁS',icono:'mas',extra,fila:rail=>{
      const fila=div('viva teclas');
      fila.append(tecla('juego',{icono:'juego',texto:'JUEGO',desc:'Sacar la pieza en los cinco formatos al carrete',fn:()=>sacar(true)}));
      if(plantilla)fila.append(tecla('foto',{icono:'foto',texto:'FOTO',desc:'La foto de la plantilla',fn:()=>{destinoFoto='foto';$('file').click();}}),
        tecla('otra',{icono:'otra',texto:'OTRA',desc:'Otra propuesta de la plantilla',fn:()=>proposal(1,true)}));
      for(const t of extra)fila.append(tecla('tab-'+t.id,{icono:t.icono,texto:t.nombre,desc:t.nombre,fn:()=>abreSub('tab:'+t.id)}));
      rail.append(fila);
    }};
  }
  function contextoPieza(){
    const d=doc(),plantilla=d.objects.some(o=>o.role),t=[tabPaleta(),tabTintas()];
    if(plantilla)t.push(tabPiezaEstilo('layout','ACOMODO','acomodo',Dibujo.layoutNames,v=>Dibujo.arrange(v)),tabPiezaEstilo('font','LETRA','letra',Dibujo.fonts),
      tabPiezaEstilo('effect','EFECTO','efecto',Dibujo.effects),tabPiezaEstilo('motion','MOVER','mover',Dibujo.motion),tabPiezaEstilo('kit','GRÁFICO','grafico',Dibujo.kits));
    if(typeof Revelado!=='undefined')t.push(tabRevelar());
    t.push(tabPiezaEstilo('finish','ACABADO','acabado',['LIMPIO','PAPEL','POLVO']),...deFuera('pieza'));
    return {clave:'pieza',titulo:'PIEZA',pestanas:conMas(t,tabPiezaMas)};
  }
  // ── LO QUE SE EDITA AHORA ─────────────────────────────────────────────────────────────────────────────────────
  function contexto(){
    const o=object();
    if(o)return contextoCapa(o);
    if(modo==='fondo')return contextoFondo();
    if(modo==='pieza')return contextoPieza();
    return null;
  }
  const duenoDe=mod=>{if(mod)return 'modulo:'+mod.clave;const o=object();return o?'capa:'+o.id:modo?'modo:'+modo:'';};
  function pestanaDe(ctx,actual=pestana){
    let p=ctx.pestanas.find(x=>x.id===actual&&!x.accion);
    if(!p){
      p=ctx.pestanas.find(x=>!x.accion)||ctx.pestanas[0];
      if(ctx.clave==='fondo'){const f=doc().fondo?.tipo;p=ctx.pestanas.find(x=>x.id===(f==='imagen'?'foto':f==='degradado'?'degradado':'liso'))||p;}
    }
    return p;
  }
  const todasLasPestanas=ctx=>ctx.pestanas.flatMap(p=>[p,...(p.extra||[])]);
  // ── ABRIR Y CERRAR ─────────────────────────────────────────────────────────────────────────────────────────────
  function abreSub(s){sub=s;drawRail();}
  function abreHoja(h){if(writing)Gestos.termina();panel=h;drawRail();}
  function abreFino(cs){finoCs=cs;abreHoja('fino');}
  function cierraHoja(){panel=moduloActual?'modulo':'';drawRail();}
  function ponModo(m){if(writing)Gestos.termina();Riel.sueltaHerramienta();selected=null;modo=m;pestana='';sub=null;panel='';deFuentes.clear();info();drawRail();editorDirty=true;}
  let moduloActual=null;
  // ── PINTAR ─────────────────────────────────────────────────────────────────────────────────────────────────────
  // Lo llama riel.js (Riel.pinta): la banda de siempre o, con `mod`, la de un módulo (el pincel).
  function pinta(rail,host,mod=null){
    moduloActual=mod;
    const d=duenoDe(mod);
    if(d!==dueno){dueno=d;pestana='';sub=null;if(['todas','fino'].includes(panel)||panel.startsWith('mando:'))panel=mod?'modulo':'';}
    colorActivo=null;specActivo=null;
    // (en la mesa, lo de una capa va entero en la columna: sus pestañas, su fila y su rejilla)
    const mesa=escritorio.matches,cima=mesa?div('mesa-cima'):rail;
    if(!mesa)rail.classList.add('banda');
    if(writing&&!mod){if(mesa)host.append(cima);escritura(cima);if(mesa&&specActivo)panelEscritorio(host);return;}
    // (una herramienta con banda también recibe las pestañas registradas para ella: donde 'modulo:<clave>')
    const ctx=mod?{...mod,pestanas:mod.pestanas.concat(deFuera('modulo:'+mod.clave,object()))}:contexto();
    if(!ctx){
      if(mesa){
        if(['capas','ajustes','pelicula','corte'].includes(panel))panel='';
        if(panel==='formato'||panel==='fino')hoja(rail,host);
        else if(Foto.hay()){columnaFoto(host);if(columnaDe==='pieza')columnaPieza(host);}
        else columnaPieza(host);
        return;
      }
      if(['capas','formato','ajustes','pelicula','corte'].includes(panel))hoja(rail,host);
      else Foto.fila(rail);
      anade(rail);return;
    }
    const p=pestanaDe(ctx);pestana=p.id;
    // la fila viva (o la de dentro: un deslizador, ACOMODAR, una pestaña de MÁS)
    if(mesa){host.append(cima);if(panel==='capas'||panel==='todas')panel=mod?'modulo':'';cima.append(cabezaMesa(ctx));cima.append(pestanas(ctx,p,id=>{pestana=id;sub=null;if(!mod)panel='';drawRail();},!!sub&&sub.startsWith('tab:')));}
    if(sub)filaSub(cima,ctx,p);
    else if(p.spec)filaFichas(cima,p.spec());
    else p.fila(cima);
    if(!mesa)cima.append(pestanas(ctx,p,id=>{pestana=id;sub=null;drawRail();},!!sub&&sub.startsWith('tab:')));
    if(['todas','fino','capas','formato','ajustes'].includes(panel)||panel.startsWith('mando:'))hoja(rail,host);
    else if(escritorio.matches)panelEscritorio(host);
  }
  // La fila de pestañas: icono y rótulo corto; una pestaña de acción (RELLENO) actúa y enseña su estado; ✓ al final si
  // lo que se edita tiene su «listo» (una herramienta).
  function pestanas(ctx,p,elige,enSub=false){
    const tabs=div('pestanas',{role:'tablist','aria-label':'Propiedades · '+ctx.titulo});
    for(const t of ctx.pestanas){
      if(t.accion){tabs.append(tecla('tab-'+t.id,{icono:typeof t.icono==='function'?t.icono():t.icono,texto:t.nombre,desc:t.desc||t.nombre,pulsada:t.pulsada?.()??null,deshabilitada:!!t.deshabilitada?.(),fn:()=>{try{t.accion();}catch(err){console.error(err);}drawRail();}}));continue;}
      const b=tecla('tab-'+t.id,{icono:t.icono,texto:t.nombre,desc:t.nombre,fn:()=>{try{t.alTocar?.();}catch(err){console.error(err);}if(p.id===t.id&&!sub)return;elige(t.id);}});
      b.setAttribute('role','tab');b.setAttribute('aria-selected',String(t.id===p.id&&!enSub));tabs.append(b);
    }
    if(ctx.listo)tabs.append(tecla('listo',{icono:'listo',texto:'LISTO',desc:'✓ LISTO',fn:()=>ctx.listo(),cls:'listo'}));
    return tabs;
  }
  function filaSub(rail,ctx,p){
    const o=object(),d=doc(),volver=tecla('volver',{icono:'volver',desc:'Volver',fn:()=>{sub=null;drawRail();},cls:'volver'});
    if(sub.startsWith('tab:')){
      const t=todasLasPestanas(ctx).find(x=>x.id===sub.slice(4));
      if(!t){sub=null;if(p.spec)filaFichas(rail,p.spec());else p.fila(rail);return;}
      if(t.spec)filaFichas(rail,t.spec(),[volver]);else{const tmp=div('');t.fila(tmp);const f=tmp.firstChild;if(f){f.prepend(volver);rail.append(f);}}
      return;
    }
    const fila=div('viva forma');fila.append(volver);
    if(sub==='opacidad'&&o)fila.append(deslizador({nombre:'Opacidad de la capa',min:0,max:100,valor:Math.round((o.opacidad??1)*100),imanes:[100],texto:x=>x+'%',pon:x=>{o.opacidad=x/100;if(o.opacidad>=1)delete o.opacidad;}}));
    else if(sub==='grano'&&o)fila.append(deslizador({nombre:'Grano de la capa',min:0,max:100,valor:Math.round((+o.grano||0)*100),imanes:[0],texto:String,pon:x=>{if(x>0)o.grano=x/100;else delete o.grano;}}));
    else if(sub==='grosor-forma'&&o)fila.append(deslizador({nombre:'Grosor del contorno',min:2,max:200,valor:Math.round(o.grosor||10),imanes:[10],texto:String,pon:x=>{o.grosor=x;if(!o.contorno)o.contorno=Dibujo.paletteOf(d)[2];}}));
    else if(sub==='enpieza'&&o){for(const [eje,lado,ic,desc] of [['x',-1,'⇤','A la izquierda de la pieza'],['x',0,'↔','Al centro, a lo ancho'],['x',1,'⇥','A la derecha de la pieza'],['y',-1,'⤒','Arriba'],['y',0,'↕','En medio, a lo alto'],['y',1,'⤓','Abajo']]){const b=tecla('pieza-'+eje+lado,{texto:ic,desc,fn:()=>Riel.alinea(o,eje,lado)});b.classList.add('glifo');fila.append(b);}}
    else if(sub.startsWith('regla:')&&o){const m=mandosDe(o).find(x=>'regla:'+x.id===sub),r=m?.regla;if(r){const k=r.step<1?100:1;fila.append(deslizador({nombre:m.nombre,min:r.min*k,max:r.max*k,valor:Math.round(+o[r.prop]*k),texto:x=>String(k>1?(x/k).toFixed(2):x),pon:x=>{o[r.prop]=x/k;}}));}}
    else if(sub==='escala-fondo'&&d.fondo?.tipo==='imagen')fila.append(deslizador({nombre:'Escala de la foto de fondo',min:100,max:400,valor:Math.round((d.fondo.escala||1)*100),imanes:[100],texto:x=>x+'%',pon:x=>{d.fondo.escala=x/100;}}));
    else{sub=null;if(p.spec)filaFichas(rail,p.spec());else p.fila(rail);return;}
    rail.append(fila);
  }
  // AÑADIR: seis teclas, una fila, sin desplazamiento. `abierta`: la tecla cuya hoja está abierta (en la compu la hoja
  // va en la columna y AÑADIR sigue a la vista: otra vez la misma tecla la cierra).
  function anade(rail,abierta=''){
    rail.classList.add('banda');
    const fila=div('anadir',{role:'toolbar','aria-label':'Añadir a la pieza'}),trazo=Lienzo.tipo('trazo');
    fila.append(tecla('texto',{icono:'texto',texto:'TEXTO',desc:'Añadir un texto',fn:()=>Riel.agregaTexto()}),
      tecla('pegatina',{icono:'pegatina',texto:'PEGATINA',desc:'Añadir una pegatina, figura, gráfico o estampilla',pulsada:abierta?abierta==='pegatina':null,fn:()=>Riel.agregaForma()}),
      tecla('foto',{icono:'foto',texto:'FOTO',desc:'Añadir una foto',pulsada:abierta?abierta==='foto':null,fn:()=>Riel.agregaImagen()}));
    if(trazo)fila.append(tecla('pincel',{icono:'pincel',texto:'PINCEL',desc:'Dibujar a mano',pulsada:abierta?abierta==='pincel':null,fn:()=>Riel.usaTecla(trazo,'trazo')}));
    fila.append(tecla('fondo',{icono:'fondo',texto:'FONDO',desc:'El fondo de la pieza',pulsada:abierta?abierta==='fondo':null,fn:()=>ponModo('fondo')}),
      tecla('pieza',{icono:'pieza',texto:'PIEZA',desc:'La pieza entera: paleta, tintas, película, acabado',pulsada:abierta?abierta==='pieza':null,fn:()=>ponModo('pieza')}));
    rail.append(fila);
  }
  // Una herramienta que tomó los gestos sin traer su fila (el encuadre de antes): su nombre y ✓ LISTO.
  function herramienta(rail,nombre,listo){
    rail.classList.add('banda');
    const fila=div('pestanas herramienta'),n=document.createElement('strong');n.textContent=nombre;
    fila.append(n,tecla('listo-modulo',{icono:'listo',texto:'LISTO',desc:'✓ LISTO',fn:listo,cls:'listo'}));rail.append(fila);
  }
  const listo=fn=>tecla('listo-modulo',{icono:'listo',desc:'✓ LISTO',fn,cls:'listo'});
  // ESCRIBIENDO: arriba del teclado, la fila viva de LETRA (o de COLOR) y abajo LETRA · COLOR · alineación · ✓.
  function escritura(rail){
    const o=object();if(!o){rail.append(tecla('listo',{icono:'listo',texto:'LISTO',desc:'✓ LISTO',fn:()=>Gestos.termina()}));return;}
    if(pestanaEscritura==='color')filaColor(rail,{titulo:'COLOR',lee:()=>tintaTexto(o),pon:hex=>{o.color=hex;}});
    else{const s=tabLetra(o).spec();s.clave='letra-escribiendo';filaFichasSinHoja(rail,s);}
    const tabs=div('pestanas escribiendo');
    for(const [id,nombre,icono] of [['letra','LETRA','letra'],['color','COLOR','color']]){
      const b=tecla('tab-'+id,{icono,texto:nombre,desc:nombre,fn:()=>{pestanaEscritura=id;drawRail();}});b.setAttribute('role','tab');b.setAttribute('aria-selected',String(pestanaEscritura===id));tabs.append(b);
    }
    if(o.tipo==='texto')tabs.append(teclaAlinea(o));
    tabs.append(tecla('listo',{icono:'listo',texto:'LISTO',desc:'✓ LISTO',fn:()=>Gestos.termina(),cls:'listo'}));
    rail.append(tabs);
  }
  function filaFichasSinHoja(rail,spec){
    if(escritorio.matches){specActivo=spec;return;}
    const fila=div('viva fichas');
    for(const id of ordenDe(spec,cabenEn(rail))){const f=fichaDe(spec,id,'f');if(f)fila.append(f);}
    rail.append(fila);
  }
  // ── LAS HOJAS (con tope de alto: la pieza entera sigue a la vista y no baja del 47 %; dentro, solo hacia abajo) ──
  function cabezaHoja(titulo,extra=[]){
    const cab=div('hoja-cabeza'),t=document.createElement('strong');t.textContent=titulo;
    const asa=div('asa-hoja',{'aria-hidden':'true'});cab.append(asa,t);for(const e of extra)cab.append(e);
    cab.append(tecla('cerrar',{icono:'listo',desc:'Listo: cerrar la hoja',fn:cierraHoja,cls:'cerrar'}));
    arrastraParaCerrar(cab,()=>cab.parentElement,cierraHoja);
    return cab;
  }
  // (arrastrar la cabeza de una hoja hacia abajo la cierra)
  function arrastraParaCerrar(cab,hojaDe,cierra){
    let y0=null;
    cab.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;y0=e.clientY;cab.setPointerCapture(e.pointerId);});
    cab.addEventListener('pointermove',e=>{if(y0==null)return;const dy=Math.max(0,e.clientY-y0);hojaDe().style.transform=dy?'translateY('+dy+'px)':'';});
    cab.addEventListener('pointerup',e=>{if(y0==null)return;const dy=e.clientY-y0;y0=null;hojaDe().style.transform='';if(dy>48)cierra();});
    cab.addEventListener('pointercancel',()=>{y0=null;hojaDe().style.transform='';});
  }
  // La rejilla de una lista, sin desplazamiento lateral. Una lista larga (más de las que caben en la hoja: 24) lleva
  // RECIENTES arriba; las cortas caben enteras y lo reciente ya va primero en la fila viva.
  function rejillaDe(s,el){
    const rec=(leeRecientes()[s.prop]||[]).filter(id=>s.opciones.some(x=>x.id===id)).slice(0,6);
    if(rec.length&&s.opciones.length>24){
      const t=document.createElement('h3');t.textContent='RECIENTES';const r=div('rejilla recientes',{'aria-label':'Recientes · '+s.titulo});
      for(const id of rec){const f=fichaDe(s,id,'r');if(f){f.dataset.k='rec-'+id;r.append(f);}}
      el.append(t,r);
    }
    const rej=div('rejilla',{role:'listbox','aria-label':s.titulo});
    for(const x of s.opciones){const f=fichaDe(s,x.id,'g');if(f)rej.append(f);}
    el.append(rej);
  }
  function rejillaFormatos(el){
      const d=doc(),lista=[0,1,2,3].concat(d.objects.some(o=>o.role)?[4]:[],Foto.hay()||d.format>4?[5,6,7,8]:[]),f=firmaPieza(),rej=div('rejilla formatos'+(lista.length>5?' muchos':''));
      for(const i of lista){
        const [nom,prop]=Dibujo.formats[i],asp=Dibujo.formats[i][2],w=92;
        const b=document.createElement('button');b.type='button';b.className='ficha formato';b.dataset.k='formato-'+i;b.setAttribute('aria-pressed',String(d.format===i));b.setAttribute('aria-label','Formato '+nom+' '+prop);b.title=nom+' '+prop;
        const c=Fichas.lienzo('formato:'+i,Math.round(w*dpr()),Math.round(Math.max(24,w/asp)*dpr()));c.style.aspectRatio=String(asp);
        const s=document.createElement('span');s.textContent=nom+' '+prop;b.append(c,s);
        Fichas.pide(c,'FO|'+i+'|'+f,c2=>Fichas.pieza(c2,v=>{v.format=i;if(i!==d.format)Dibujo.arrange(v);}));
        b.onclick=()=>Riel.formato(i);rej.append(sinRobarFoco(b));
      }
      el.append(rej);
  }
  function hoja(rail,host){
    const el=div('hoja2'),ctx=moduloActual||contexto();el.dataset.hoja=panel;
    if(panel==='todas'&&specActivo){
      const s=specActivo;el.append(cabezaHoja(s.titulo+' · '+s.opciones.length,s.cabeza?.()||[]));
      const cuerpo=div('cuerpo-hoja');rejillaDe(s,cuerpo);el.append(cuerpo);
    }else if(panel==='fino'&&finoCs){
      const cs=finoCs;let tomado=false;
      el.append(cabezaHoja(cs.titulo));
      const cuerpo=div('cuerpo-hoja');
      const sel=Colores.suelto({color:cs.lee()||'#000000',nombre:cs.titulo,alCambiar:hex=>{if(!tomado){paso(cs);tomado=true;}cs.pon(hex);editorDirty=true;},alSoltar:()=>{tomado=false;saved();}});
      cuerpo.append(sel.caja);
      // MIS PALETAS: los colores de las paletas guardadas, a un toque (las guarda ★ en PIEZA › TINTAS)
      const mias=Colores.mias();
      if(mias.length){
        const caja=div('mias-hoja'),t=document.createElement('h3');t.textContent='MIS PALETAS';caja.append(t);
        mias.forEach((m,i)=>{const f=div('viva color');m.forEach((hex,j)=>f.append(muestra('mia-'+i+'-'+j,hex,{desc:'Mi paleta '+(i+1)+' · '+hex.toUpperCase(),pulsada:(cs.lee()||'').toLowerCase()===hex.toLowerCase(),fn:()=>{paso(cs);cs.pon(hex);editorDirty=true;saved();drawRail();}})));caja.append(f);});
        cuerpo.append(caja);
      }
      el.append(cuerpo);
    }else if(panel==='capas'){
      el.append(cabezaHoja('CAPAS · '+doc().objects.length,[tecla('juego',{icono:'juego',texto:'JUEGO',desc:'Sacar la pieza en los cinco formatos',fn:()=>{panel='';drawRail();sacar(true);}})]));
      const cuerpo=div('cuerpo-hoja');Pila.pinta(cuerpo);el.append(cuerpo);
    }else if(panel==='formato'){
      el.append(cabezaHoja('FORMATO'));
      rejillaFormatos(el);
    }else if(panel==='ajustes'&&Foto.objetivo()){
      const x=Foto.objetivo();el.classList.add('hoja-ajustes');el.append(cabezaHoja('AJUSTES',escritorio.matches?[]:Foto.teclasDe(x)));
      const cuerpo=div('cuerpo-hoja');if(escritorio.matches)Foto.columna(cuerpo,x);else cuerpo.append(Foto.rejilla(x));el.append(cuerpo);
    }else if(panel==='pelicula'&&Foto.hay()){
      const s=Foto.spec();el.append(cabezaHoja('PELÍCULA',[Foto.teclaAntes()]));const cuerpo=div('cuerpo-hoja');rejillaDe(s,cuerpo);el.append(cuerpo);
    }else if(panel==='corte'&&Foto.esVideo()){
      el.append(cabezaHoja('CORTE'));const cuerpo=div('cuerpo-hoja');cuerpo.append(Pista.hazla());el.append(cuerpo);
    }else if(panel.startsWith('mando:')&&object()){
      const o=object(),m=mandosDe(o).find(x=>'mando:'+x.id===panel);
      el.append(cabezaHoja(m?.nombre||'AJUSTE'));const cuerpo=div('cuerpo-hoja');try{m?.abre?.(cuerpo,Lienzo.api);}catch(err){console.error(err);}el.append(cuerpo);
    }else{panel=moduloActual?'modulo':'';if(ctx&&escritorio.matches)panelEscritorio(host);return;}
    if(!escritorio.matches)rail.hidden=true;   // (la hoja ocupa la banda: arriba la pieza, abajo la hoja)
    host.append(el);
    if(panel==='todas')requestAnimationFrame(()=>{const on=el.querySelector('.rejilla:not(.recientes) [aria-pressed=true]');on?.scrollIntoView({block:'nearest'});});
  }
  // En la computadora: la hoja completa de la pestaña abierta, siempre a la vista en la columna.
  function panelEscritorio(host){
    if(specActivo){
      const s=specActivo,el=div('hoja2 fija'),cab=div('hoja-cabeza'),t=document.createElement('strong');t.textContent=s.titulo+' · '+s.opciones.length;cab.append(t,...(s.cabeza?.()||[]));
      el.append(cab);rejillaDe(s,el);host.append(el);
    }else if(colorActivo){
      const cs=colorActivo,el=div('hoja2 fija');let tomado=false;const cab=div('hoja-cabeza'),t=document.createElement('strong');t.textContent=cs.titulo;cab.append(t);el.append(cab);
      el.append(Colores.suelto({color:cs.lee()||'#000000',nombre:cs.titulo,alCambiar:hex=>{if(!tomado){paso(cs);tomado=true;}cs.pon(hex);editorDirty=true;},alSoltar:()=>{tomado=false;saved();}}).caja);host.append(el);
    }
  }
  // La cabeza de la columna con una capa elegida: qué es, y ✓ para soltarla (los demás mandos van en la barra).
  function cabezaMesa(ctx){const c=div('hoja-cabeza'),t=document.createElement('strong');t.textContent=ctx.titulo;c.append(t);return c;}
  // En la computadora, con una foto o un video de base y nada elegido: AJUSTES · PELÍCULA · ENCUADRE · PIEZA.
  let columnaDe='ajustes';
  function columna(c){Riel.sueltaHerramienta();selected=null;modo='';sub=null;panel='';if(c)columnaDe=c;else if(columnaDe==='pieza')columnaDe='ajustes';info();drawRail();editorDirty=true;}
  function columnaFoto(host){
    const tabs=div('pestanas columna segmentos',{role:'tablist','aria-label':Foto.esVideo()?'El video':'La foto'});
    for(const [id,nombre,icono] of [['ajustes','AJUSTES','ajustes'],['pelicula','PELÍCULA','revelar'],['encuadre','ENCUADRE','encuadre'],['pieza','PIEZA','pieza']]){
      const b=tecla('col-'+id,{icono,texto:nombre,desc:nombre,fn:()=>columna(id)});b.setAttribute('role','tab');b.setAttribute('aria-selected',String(columnaDe===id));tabs.append(b);
    }
    host.append(tabs);const el=div('hoja2 fija columna-foto');
    if(columnaDe==='ajustes')Foto.columna(el,Foto.base());
    else if(columnaDe==='pelicula')rejillaDe(Foto.spec(),el);
    else if(columnaDe==='encuadre'){
      const f=Foto.base(),fila=div('viva forma'),t=document.createElement('p');t.className='nota-mesa';t.textContent='Arrastra la imagen para acomodarla.';
      fila.append(deslizador({nombre:'Acercar',min:100,max:400,valor:Math.round((f.escala||1)*100),imanes:[100],texto:x=>x+'%',pon:x=>{f.escala=x/100;}}));el.append(fila,t);rejillaFormatos(el);
    }else return;
    host.append(el);
  }
  function encuadra(){ponModo('fondo');pestana='foto';dueno=duenoDe(null);sub='escala-fondo';drawRail();}
  // En la computadora, sin nada elegido: la columna enseña lo de la PIEZA (sus pestañas y su rejilla), como antes las
  // tiras de paleta, letra, efecto y movimiento.
  function columnaPieza(host){
    const ctx=contextoPieza(),p=pestanaDe(ctx,pestanaPieza),el=div('hoja2 fija pieza-columna');pestanaPieza=p.id;
    const cab=div('hoja-cabeza'),t=document.createElement('strong');t.textContent='PIEZA';cab.append(t);el.append(cab);
    const tabs=pestanas(ctx,p,id=>{pestanaPieza=id;drawRail();});tabs.classList.add('columna');el.append(tabs);
    const tmp=div('cuerpo-columna');
    if(p.spec){const s=p.spec();specActivo=s;const extra=s.extra?.()||[];if(extra.length){const f=div('viva teclas');f.append(...extra);tmp.append(f);}rejillaDe(s,tmp);specActivo=null;}
    else p.fila(tmp);
    el.append(tmp);host.append(el);colorActivo=null;
  }
  // ── LA CABECERA ────────────────────────────────────────────────────────────────────────────────────────────────
  function cabecera(){
    const o=object(),b=document.body,conCapa=!!o&&!writing,conModo=!o&&!!modo&&!writing;
    b.classList.toggle('con-capa',conCapa);b.classList.toggle('con-modo',conModo);b.dataset.modo=conModo?modo:'';
    if(conModo)$('modoNombre').textContent=modo==='fondo'?'FONDO':'PIEZA';
    if(!conCapa)return;
    const l=doc().objects,i=l.indexOf(o),candado=Lienzo.conCandado(o),libre=!o.adorno;
    $('borrarCapa').disabled=candado;$('duplicarCapa').disabled=!libre;
    $('adelanteCapa').disabled=!libre||i<0||i>=l.length-1;$('atrasCapa').disabled=!libre||i<=0;
  }
  function arma(){
    const pon=(id,icono,fn)=>{const b=$(id);if(!b)return;if(icono)b.innerHTML=ICONOS[icono];if(fn)b.onclick=fn;};
    pon('soltarCapa','listo',()=>{if(writing)Gestos.termina();Riel.sueltaHerramienta();selected=null;panel='';info();drawRail();editorDirty=true;});
    pon('borrarCapa','borrar',()=>{const o=object();if(o&&!Lienzo.conCandado(o)){Riel.sueltaHerramienta();Riel.quita(o.id);}});
    pon('duplicarCapa','duplicar',()=>{Riel.sueltaHerramienta();duplicate();});
    pon('adelanteCapa','adelante',()=>{const o=object();if(o)Riel.ordena(o,1);});
    pon('atrasCapa','atras',()=>{const o=object();if(o)Riel.ordena(o,-1);});
    pon('soltarModo','listo',()=>{modo='';panel='';sub=null;drawRail();});
    pon('juegoPieza','juego',()=>sacar(true));
    pon('undo','deshacer');pon('redo','rehacer');pon('back','volver');
    const capas=$('verCapas');if(capas){capas.innerHTML=ICONOS.capas;capas.setAttribute('aria-label','CAPAS: la pila de la pieza');capas.title='CAPAS';capas.onclick=()=>Riel.abre('capas');}
    const out=$('out');if(out){out.innerHTML=ICONOS.sacar+'<span>SACAR</span>';out.setAttribute('aria-label','Sacar la pieza al carrete');out.title='Sacar al carrete';out.onclick=()=>sacar(false);}
  }
  // (tocar la pieza en vacío con FONDO o PIEZA abiertos: primero se vuelve a AÑADIR, como soltar una capa)
  function sueltaModo(){if(!modo||selected)return false;modo='';sub=null;panel='';drawRail();return true;}
  function limpiaModo(){modo='';}
  // ¿Se encuadra la foto de fondo con el dedo? (FONDO › FOTO abierto, sin capa elegida, con una foto puesta)
  const encuadrando=()=>escritorio.matches&&!modo&&!selected&&!panel&&columnaDe==='encuadre'&&Foto.hay()&&!Gestos.tomado()||modo==='fondo'&&!selected&&pestana==='foto'&&doc()?.fondo?.tipo==='imagen'&&!!doc().fondo.fotoId;
  let relojEscritura=0;
  document.getElementById('escritura')?.addEventListener('input',()=>{clearTimeout(relojEscritura);relojEscritura=setTimeout(()=>{if(writing)drawRail();},450);});
  // ── ENGANCHES ──────────────────────────────────────────────────────────────────────────────────────────────────
  // registraPestana({id, donde:'capa'|'fondo'|'pieza'|'modulo:pincel'| (o,donde)=>bool, crea:(o, ayuda) → pestaña | [pestañas] | null})
  function registraPestana(r){if(!r||typeof r.crea!=='function')throw new Error('Banda.registraPestana pide crea');const i=registradas.findIndex(x=>x.id===r.id);if(i>=0)registradas.splice(i,1);registradas.push(r);}
  const ayuda={tecla,ficha,filaFichas,filaColor,deslizador,abreSub,abreHoja,abreFino,firma,firmaPieza,ICONOS,div,dpr,capaCon,piezaCon};
  return {columna,encuadra,pinta,anade,cabecera,arma,ponModo,sueltaModo,limpiaModo,encuadrando,herramienta,listo,registraPestana,registraIcono,
    modo:()=>modo,ayuda,ICONOS};
})();
