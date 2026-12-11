'use strict';
// COLOR fino: el selector hecho a mano (saturación con luz en el cuadro, tono en la barra, al dedo o con las flechas),
// el número HEX y el selector del sistema de apoyo. Lo usa la banda (la hoja del color fino) y, fuera de la página, la
// capa IDENTIDAD de CAPAS en la app (identidad-capa.js carga este archivo solo). Y MIS PALETAS: las paletas guardadas
// como «mías» para usarlas en otros proyectos (★ en PIEZA › TINTAS).
const Colores=(()=>{
  const LLAVE='flip.estudio2.paletas',TOPE_MIAS=12;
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
  const limita=v=>Math.max(0,Math.min(1,v));
  function arrastre(el,fn,ini,fin){
    const mueve=e=>{const r=el.getBoundingClientRect();fn(limita((e.clientX-r.left)/r.width),limita((e.clientY-r.top)/r.height));};
    el.onpointerdown=e=>{
      if(e.button!==0)return;e.preventDefault();el.setPointerCapture(e.pointerId);
      if(document.activeElement!==el){document.activeElement?.blur?.();el.focus({preventScroll:true});}   // (el HEX que se tecleaba cierra su paso)
      ini();mueve(e);
    };
    el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))mueve(e);};
    el.onpointerup=el.onpointercancel=()=>fin();
  }
  function teclas(el,fn,ini,fin,luego){
    el.onkeydown=e=>{const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;
      e.preventDefault();e.stopPropagation();ini();fn(...k);luego();};
    el.onkeyup=e=>{if(e.key.startsWith('Arrow'))fin();};el.onblur=fin;
  }
  // El selector suelto. alCambiar(hex) a cada movimiento; alSoltar() al terminar un arrastre, un tecleo o el selector
  // del sistema. Devuelve {caja, pon(hex)}: pon cambia el color que enseña sin avisar.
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
      sv.setAttribute('aria-valuetext','saturación '+Math.round(v[1]*100)+' %, luz '+Math.round(v[2]*100)+' %');tono.setAttribute('aria-valuetext',Math.round(v[0])+' grados');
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
  // ── MIS PALETAS (localStorage flip.estudio2.paletas: hasta 12 juegos de cinco tintas) ───────────────────────────
  const mias=()=>{try{const v=JSON.parse(localStorage.getItem(LLAVE)||'[]');return Array.isArray(v)?v.filter(m=>Array.isArray(m)&&m.length===5&&m.every(hexValido)).slice(0,TOPE_MIAS):[];}catch(_){return [];}};
  const guardada=p=>mias().some(m=>m.join()===p.join());
  // Guarda la paleta como mía o, si ya estaba, la quita. Devuelve el aviso que se enseña.
  function alterna(p){
    let lista=mias();const ya=lista.some(m=>m.join()===p.join());
    if(ya)lista=lista.filter(m=>m.join()!==p.join());
    else{if(lista.length>=TOPE_MIAS)return TOPE_MIAS+' / '+TOPE_MIAS+' PALETAS · QUITA UNA PARA GUARDAR OTRA';lista.unshift(p.slice());}
    try{localStorage.setItem(LLAVE,JSON.stringify(lista));}catch(_){}
    return (ya?'PALETA QUITADA · ':'PALETA GUARDADA · ')+lista.length+' / '+TOPE_MIAS;
  }
  return {suelto,mias,guardada,alterna};
})();
