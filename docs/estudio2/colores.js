'use strict';
// COLOR: cualquier color para la pieza. Las cinco tintas de su paleta (la primera es el fondo), el color propio de
// la pieza elegida y el fondo entero: el del acomodo, liso, degradado de dos colores o una imagen propia con su
// encuadre. Selector hecho a mano (tono, y saturación con luz, al dedo) más el número HEX; el selector del sistema
// va de apoyo. Una paleta se puede guardar como «mía» para usarla en otros proyectos.
const Colores=(()=>{
  const LLAVE='flip.estudio2.paletas',TOPE_MIAS=12,NOMBRES=['FONDO','LETRA','ACENTO 1','ACENTO 2','ACENTO 3'];
  let objetivo='p0',hsv=[0,0,0],tomado=false,vista=null,partes={};
  const div=(cls)=>{const el=document.createElement('div');el.className=cls;return el;};
  const hexValido=s=>{let v=String(s).trim().replace(/^#/,'');if(/^[0-9a-f]{3}$/i.test(v))v=v.replace(/./g,c=>c+c);return /^[0-9a-f]{6}$/i.test(v)?'#'+v.toLowerCase():null;};
  const aRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const aHex=rgb=>'#'+rgb.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
  function aHsv([r,g,b]){
    r/=255;g/=255;b/=255;const M=Math.max(r,g,b),m=Math.min(r,g,b),c=M-m;let h=0;
    if(c)h=((M===r?(g-b)/c:M===g?(b-r)/c+2:(r-g)/c+4)*60+360)%360;
    return [h,M?c/M:0,M];
  }
  function deHsv([h,s,v]){const f=n=>{const k=(n+h/60)%6;return (v-v*s*Math.max(0,Math.min(k,4-k,1)))*255;};return [f(5),f(3),f(1)];}
  const pieza=()=>object();
  const leeMias=()=>{try{const v=JSON.parse(localStorage.getItem(LLAVE)||'[]');return Array.isArray(v)?v.filter(m=>Array.isArray(m)&&m.length===5&&m.every(hexValido)).slice(0,TOPE_MIAS):[];}catch(_){return [];}};
  function objetivos(){
    const d=state.doc,p=D.paletteOf(d),o=pieza(),out=NOMBRES.map((nombre,i)=>({id:'p'+i,nombre,color:p[i+1]}));
    if(d.fondo?.tipo==='degradado')out.splice(1,0,{id:'fondo2',nombre:'FONDO 2',color:d.fondo.b||p[3]});
    if(o)out.push({id:'pieza',nombre:typeof Lienzo==='object'?Lienzo.nombreDe(o):o.label,color:o.color||p[2],propio:!!o.color});
    return out;
  }
  const actual=()=>objetivos().find(t=>t.id===objetivo)||objetivos()[0];
  function pon(hex){
    const d=state.doc;
    if(objetivo==='pieza'){const o=pieza();if(o)o.color=hex;}
    else if(objetivo==='fondo2'){if(d.fondo)d.fondo.b=hex;}
    else{if(!Array.isArray(d.paleta))d.paleta=D.paletteOf(d).slice(1);d.paleta[+objetivo.slice(1)]=hex;}
    editorDirty=true;
  }
  // Un arrastre, un tecleo o un ajuste del selector del sistema es un solo paso del deshacer.
  function toma(){if(!tomado){checkpoint();tomado=true;}}
  function suelta(){if(tomado){tomado=false;saved();Tiras.refresh();estrella();}}
  // La estrella y las paletas mías marcan si la paleta de ahora ya está guardada.
  function estrella(){
    const clave=D.paletteOf(state.doc).slice(1).join(),b=partes.estrella;if(!b||!b.isConnected)return;
    const guardada=leeMias().some(m=>m.join()===clave);b.textContent=guardada?'★':'☆';b.setAttribute('aria-pressed',String(guardada));
    b.setAttribute('aria-label',guardada?'Quitar de mis paletas':'Guardar la paleta como mía');b.title=b.getAttribute('aria-label');
    for(const m of b.parentElement.querySelectorAll('.mia'))m.setAttribute('aria-pressed',String(m.dataset.clave===clave));
  }
  function abre(){
    if(writing)Gestos.termina();
    objetivo=pieza()?'pieza':'p0';vista=selected;panel='color';drawRail();info();
  }
  function cierra(){panel='';drawRail();info();}
  // Al elegir otra pieza con el color abierto, el color va a esa pieza (y vuelve a la paleta si no hay ninguna).
  function alElegir(){
    if(panel!=='color'||vista===selected)return;
    vista=selected;objetivo=pieza()?'pieza':objetivo==='pieza'?'p0':objetivo;drawRail();
  }
  const encuadrando=()=>panel==='color'&&objetivo==='p0'&&state.doc?.fondo?.tipo==='imagen'&&!!state.doc.fondo.fotoId;
  function pinta(rail,host){
    vista=selected;partes={};
    const lista=objetivos();if(!lista.some(t=>t.id===objetivo))objetivo='p0';
    const fila=div('muestras');fila.setAttribute('role','tablist');fila.setAttribute('aria-label','Colores de la pieza');
    for(const t of lista){
      const b=btn('',()=>{if(objetivo!==t.id){objetivo=t.id;drawRail();}},'Color · '+t.nombre);b.className='muestra';b.dataset.objetivo=t.id;
      b.setAttribute('role','tab');b.setAttribute('aria-selected',String(t.id===objetivo));b.style.setProperty('--c',t.color);
      if(t.id==='pieza')b.classList.add('de-pieza');fila.append(b);
    }
    rail.append(btn('‹',cierra,'Volver a estilos'),fila);
    const caja=document.createElement('section');caja.className='colores';caja.setAttribute('aria-label','Color');
    if(objetivo==='p0')caja.append(filaFondo());
    caja.append(encuadrando()?filaEncuadre():selector(),filaHex());
    host.append(caja);sincroniza(true);
  }
  function filaFondo(){
    const f=state.doc.fondo,fila=div('modos');
    for(const [tipo,nombre] of [['','ORIGINAL'],['liso','LISO'],['degradado','DEGRADADO'],['imagen','IMAGEN']]){
      const b=btn(nombre,()=>fondo(tipo),'Fondo '+nombre.toLowerCase());b.setAttribute('aria-pressed',String((f?.tipo||'')===tipo));fila.append(b);
    }
    return fila;
  }
  function fondo(tipo){
    const d=state.doc,f=d.fondo;
    if((f?.tipo||'')===tipo)return;
    if(tipo==='imagen'&&!f?.fotoId){eligeImagen();return;}
    checkpoint();
    if(!tipo)delete d.fondo;else d.fondo={...(f||{}),tipo,b:f?.b||D.paletteOf(d)[3]};
    editorDirty=true;saved();drawRail();Tiras.refresh();
  }
  function eligeImagen(){destinoFoto='fondo';$('file').click();}
  function filaEncuadre(){
    const f=state.doc.fondo,fila=div('encuadre');
    const r=document.createElement('input');r.type='range';r.min='1';r.max='4';r.step='0.01';r.value=String(f.escala||1);r.setAttribute('aria-label','Escala de la imagen de fondo');
    r.oninput=()=>{toma();state.doc.fondo.escala=+r.value;editorDirty=true;};r.onchange=suelta;partes.escala=r;
    const paso=k=>()=>{checkpoint();state.doc.fondo.escala=D.clamp((state.doc.fondo.escala||1)*(k>0?1.15:1/1.15),1,4);r.value=String(state.doc.fondo.escala);editorDirty=true;saved();};
    fila.append(btn('CAMBIAR',eligeImagen,'Cambiar la imagen de fondo'),btn('−',paso(-1),'Alejar la imagen'),r,btn('＋',paso(1),'Acercar la imagen'),
      btn('QUITAR',()=>{checkpoint();delete state.doc.fondo;editorDirty=true;saved();drawRail();},'Quitar la imagen de fondo'));
    return fila;
  }
  // Saturación con luz en el cuadro y tono en la barra; se arrastran con el dedo o se mueven con las flechas.
  function selector(){
    const fila=div('selector'),sv=div('sv'),lienzo=document.createElement('canvas'),punto=div('punto'),tono=div('tono'),marca=div('marca');
    lienzo.width=192;lienzo.height=96;sv.append(lienzo,punto);tono.append(marca);
    const nombra=(el,nombre)=>{el.tabIndex=0;el.setAttribute('role','slider');el.setAttribute('aria-label',nombre);el.setAttribute('aria-valuemin','0');el.setAttribute('aria-valuemax','100');};
    nombra(sv,'Saturación y luz');nombra(tono,'Tono');
    arrastre(sv,(x,y)=>{hsv[1]=x;hsv[2]=1-y;aplica();});
    arrastre(tono,(x,y)=>{hsv[0]=Math.min(359.9,y*360);aplica();});
    teclas(sv,(dx,dy)=>{hsv[1]=D.clamp(hsv[1]+dx*.02,0,1);hsv[2]=D.clamp(hsv[2]-dy*.02,0,1);});
    teclas(tono,(dx,dy)=>{hsv[0]=D.wrap(hsv[0]+(dy||dx)*3,360);});
    Object.assign(partes,{lienzo,punto,marca,sv,tono});fila.append(sv,tono);return fila;
  }
  const limita=v=>Math.max(0,Math.min(1,v));
  function arrastre(el,fn,ini=toma,fin=suelta){
    const mueve=e=>{const r=el.getBoundingClientRect();fn(limita((e.clientX-r.left)/r.width),limita((e.clientY-r.top)/r.height));};
    el.onpointerdown=e=>{
      if(e.button!==0)return;e.preventDefault();el.setPointerCapture(e.pointerId);
      if(document.activeElement!==el){document.activeElement?.blur?.();el.focus({preventScroll:true});}   // (el HEX que se tecleaba cierra su paso)
      ini();mueve(e);
    };
    el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))mueve(e);};
    el.onpointerup=el.onpointercancel=()=>fin();
  }
  function teclas(el,fn,ini=toma,fin=suelta,luego=aplica){
    el.onkeydown=e=>{const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;
      e.preventDefault();e.stopPropagation();ini();fn(...k);luego();};
    el.onkeyup=e=>{if(e.key.startsWith('Arrow'))fin();};el.onblur=fin;
  }
  // El mismo selector, suelto (sin la página): para editar un color desde fuera del editor (la capa IDENTIDAD de
  // CAPAS). alCambiar(hex) a cada movimiento; alSoltar() al terminar un arrastre, un tecleo o el selector del
  // sistema. Devuelve {caja, pon(hex)}: pon cambia el color que enseña sin avisar.
  function suelto({color='#000000',nombre='COLOR',alCambiar=()=>{},alSoltar=()=>{}}={}){
    let v=aHsv(aRgb(hexValido(color)||'#000000')),tomado=false;
    const caja=div('colores'),fila=div('selector'),sv=div('sv'),lienzo=document.createElement('canvas'),punto=div('punto'),tono=div('tono'),marca=div('marca');
    lienzo.width=192;lienzo.height=96;sv.append(lienzo,punto);tono.append(marca);
    for(const [el,n] of [[sv,'Saturación y luz'],[tono,'Tono']]){el.tabIndex=0;el.setAttribute('role','slider');el.setAttribute('aria-label',n);el.setAttribute('aria-valuemin','0');el.setAttribute('aria-valuemax','100');}
    const hex=div('hex'),rotulo=document.createElement('strong'),campo=document.createElement('input'),nativo=document.createElement('input');
    rotulo.textContent=nombre;campo.className='campo-hex';campo.maxLength=7;campo.spellcheck=false;campo.autocomplete='off';campo.setAttribute('aria-label','Color '+nombre+' en HEX');
    nativo.type='color';nativo.className='nativo';nativo.setAttribute('aria-label','Selector de color del sistema');
    hex.append(rotulo,campo,nativo);fila.append(sv,tono);caja.append(fila,hex);
    const ini=()=>{tomado=true;},fin=()=>{if(tomado){tomado=false;alSoltar();}};
    function pinta(leer,h0){
      if(leer){const n=aHsv(aRgb(h0));if(n[1]===0||n[2]===0)n[0]=v[0];if(n[2]===0)n[1]=v[1];v=n;}
      const h=leer?h0:aHex(deHsv(v));
      if(document.activeElement!==campo)campo.value=h.toUpperCase();nativo.value=h;
      if(lienzo.__tono!==v[0]){
        const c=lienzo.getContext('2d'),w=lienzo.width,hh=lienzo.height;lienzo.__tono=v[0];
        c.fillStyle='hsl('+v[0]+',100%,50%)';c.fillRect(0,0,w,hh);
        let g=c.createLinearGradient(0,0,w,0);g.addColorStop(0,'#fff');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(0,0,w,hh);
        g=c.createLinearGradient(0,0,0,hh);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'#000');c.fillStyle=g;c.fillRect(0,0,w,hh);
      }
      punto.style.left=v[1]*100+'%';punto.style.top=(1-v[2])*100+'%';punto.style.background=h;marca.style.top=v[0]/3.6+'%';
      sv.setAttribute('aria-valuenow',String(Math.round(v[1]*100)));tono.setAttribute('aria-valuenow',String(Math.round(v[0]/3.6)));
      return h;
    }
    const mueve=()=>alCambiar(pinta(false));
    arrastre(sv,(x,y)=>{v[1]=x;v[2]=1-y;mueve();},ini,fin);
    arrastre(tono,(x,y)=>{v[0]=Math.min(359.9,y*360);mueve();},ini,fin);
    teclas(sv,(dx,dy)=>{v[1]=limita(v[1]+dx*.02);v[2]=limita(v[2]-dy*.02);},ini,fin,mueve);
    teclas(tono,(dx,dy)=>{v[0]=((v[0]+(dy||dx)*3)%360+360)%360;},ini,fin,mueve);
    campo.oninput=()=>{const h=hexValido(campo.value);if(h){ini();alCambiar(pinta(true,h));}};
    campo.onblur=()=>{fin();campo.value=aHex(deHsv(v)).toUpperCase();};
    campo.onkeydown=e=>{if(e.key==='Enter')campo.blur();};
    nativo.oninput=()=>{ini();alCambiar(pinta(true,nativo.value));};nativo.onchange=fin;
    pinta(true,hexValido(color)||'#000000');
    return {caja,pon:h=>{const x=hexValido(h);if(x)pinta(true,x);}};
  }
  function aplica(){pon(aHex(deHsv(hsv)));sincroniza(false);}
  function filaHex(){
    const fila=div('hex'),t=actual(),nombre=document.createElement('strong');nombre.textContent=t.nombre;
    const campo=document.createElement('input');campo.className='campo-hex';campo.maxLength=7;campo.spellcheck=false;campo.autocomplete='off';campo.setAttribute('aria-label','Color '+t.nombre+' en HEX');
    campo.oninput=()=>{const h=hexValido(campo.value);if(h){toma();pon(h);sincroniza(true);}};
    campo.onblur=()=>{suelta();campo.value=actual().color.toUpperCase();};
    campo.onkeydown=e=>{if(e.key==='Enter')campo.blur();};
    const nativo=document.createElement('input');nativo.type='color';nativo.className='nativo';nativo.setAttribute('aria-label','Selector de color del sistema');
    nativo.oninput=()=>{toma();pon(nativo.value);sincroniza(true);};nativo.onchange=suelta;
    Object.assign(partes,{nombre,campo,nativo});fila.append(nombre,campo,nativo);
    if(objetivo==='pieza'){if(t.propio)fila.append(btn('SIN COLOR',()=>{checkpoint();delete pieza().color;editorDirty=true;saved();drawRail();},'Quitar el color propio de la pieza'));}
    else fila.append(mias());
    return fila;
  }
  function mias(){
    const lista=leeMias(),propia=D.paletteOf(state.doc).slice(1),clave=propia.join(),guardada=lista.some(m=>m.join()===clave),caja=div('mias');
    const boton=btn(guardada?'★':'☆',alterna,guardada?'Quitar de mis paletas':'Guardar la paleta como mía');boton.setAttribute('aria-pressed',String(guardada));caja.append(boton);partes.estrella=boton;
    for(const m of lista){
      const b=btn('',()=>{checkpoint();state.doc.paleta=m.slice();editorDirty=true;saved();drawRail();Tiras.refresh();},'Usar mi paleta '+m.join(' '));b.className='mia';b.dataset.clave=m.join();
      b.style.background='linear-gradient(90deg,'+m.map((c,i)=>c+' '+i*20+'% '+(i+1)*20+'%').join(',')+')';b.setAttribute('aria-pressed',String(m.join()===clave));caja.append(b);
    }
    return caja;
  }
  // (la paleta se lee al tocar: pudo cambiar desde que se pintó la estrella)
  function alterna(){
    let lista=leeMias();const propia=D.paletteOf(state.doc).slice(1),guardada=lista.some(m=>m.join()===propia.join());
    if(guardada)lista=lista.filter(m=>m.join()!==propia.join());
    else{if(lista.length>=TOPE_MIAS){status(TOPE_MIAS+' / '+TOPE_MIAS+' PALETAS · QUITA UNA PARA GUARDAR OTRA');return;}lista.unshift(propia.slice());}
    try{localStorage.setItem(LLAVE,JSON.stringify(lista));}catch(_){}
    status(guardada?'PALETA QUITADA · '+lista.length+' / '+TOPE_MIAS:'PALETA GUARDADA · '+lista.length+' / '+TOPE_MIAS);drawRail();
  }
  // Pone el selector al día: con `leer` toma el color del objetivo (el tono se conserva en grises y negros).
  function sincroniza(leer){
    const t=actual();if(!t)return;
    if(leer){const n=aHsv(aRgb(t.color));if(n[1]===0||n[2]===0)n[0]=hsv[0];if(n[2]===0)n[1]=hsv[1];hsv=n;}
    const hex=leer?t.color:aHex(deHsv(hsv));
    for(const b of document.querySelectorAll('#rail .muestra'))if(b.dataset.objetivo===objetivo)b.style.setProperty('--c',hex);
    const {lienzo,punto,marca,campo,nativo,sv,tono}=partes;
    if(campo&&document.activeElement!==campo)campo.value=hex.toUpperCase();
    if(nativo)nativo.value=hex;
    if(lienzo){
      if(lienzo.__tono!==hsv[0]){
        const c=lienzo.getContext('2d'),w=lienzo.width,h=lienzo.height;lienzo.__tono=hsv[0];
        c.fillStyle='hsl('+hsv[0]+',100%,50%)';c.fillRect(0,0,w,h);
        let g=c.createLinearGradient(0,0,w,0);g.addColorStop(0,'#fff');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(0,0,w,h);
        g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'#000');c.fillStyle=g;c.fillRect(0,0,w,h);
      }
      punto.style.left=hsv[1]*100+'%';punto.style.top=(1-hsv[2])*100+'%';punto.style.background=hex;
      marca.style.top=hsv[0]/3.6+'%';
      sv.setAttribute('aria-valuenow',String(Math.round(hsv[1]*100)));sv.setAttribute('aria-valuetext','saturación '+Math.round(hsv[1]*100)+' %, luz '+Math.round(hsv[2]*100)+' %');
      tono.setAttribute('aria-valuenow',String(Math.round(hsv[0]/3.6)));tono.setAttribute('aria-valuetext',Math.round(hsv[0])+' grados');
    }
  }
  return {abre,cierra,pinta,alElegir,encuadrando,objetivo:()=>objetivo,hexValido,suelto};
})();
