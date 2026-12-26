'use strict';
// FOTO Y VIDEO A LA MANO. Con una foto o un video de base, sus mandos están a un toque: en el teléfono, una fila encima
// de AÑADIR (AJUSTES · PELÍCULA · CORTE · ENCUADRE); en la computadora, la columna de la derecha. Una foto puesta como
// capa lleva los mismos AJUSTES en sus pestañas. Las cuentas están en ajustes.js; aquí solo se mandan.
const Foto=(()=>{
  const doc=()=>state.doc,escritorio=matchMedia('(min-width:821px)');
  const deCapa=o=>!!o&&(o.tipo==='imagen'||o.tipo==='recorte')&&!!o.fotoId;
  // La base: la foto o el video de fondo (una textura repetida no es una foto que editar).
  function base(){const f=doc()?.fondo;return f?.tipo==='imagen'&&f.fotoId&&!f.mosaico?f:null;}
  const esVideo=()=>base()?.medio==='video';
  // A quién le tocan los AJUSTES: la foto elegida o, sin nada elegido, la base.
  function objetivo(){const o=object();return deCapa(o)?o:o?null:base();}
  const imagenDe=x=>x?D.fotos.get(x.fotoId)||P.imagenYa(x.fotoId):null;
  function pon(x,k,v){const a={...(x.ajustes||{})};if(v)a[k]=v;else delete a[k];if(Object.keys(a).length)x.ajustes=a;else delete x.ajustes;editorDirty=true;}
  // UN MANDO: nombre, valor y su raya; todo el renglón se arrastra. Con el dedo no salta (se mueve desde donde estaba);
  // con el ratón va a donde se toca. Se pega en 0; doble toque lo regresa a 0.
  function mando([k,nombre],x){
    const el=document.createElement('div');el.className='mando-foto';el.dataset.k='aj-'+k;el.tabIndex=0;el.setAttribute('role','slider');
    el.setAttribute('aria-label',nombre);el.setAttribute('aria-valuemin','-100');el.setAttribute('aria-valuemax','100');
    const n=document.createElement('span'),b=document.createElement('b'),r=document.createElement('i'),l=document.createElement('u'),p=document.createElement('em');n.textContent=nombre;r.append(l,p);el.append(n,b,r);
    let v=Math.round(+x.ajustes?.[k]||0),paso=false,g=null,toque=0;
    const pinta=()=>{const c=(v+100)/2;b.textContent=(v>0?'+':'')+v;p.style.left=c+'%';l.style.left=Math.min(50,c)+'%';l.style.width=Math.abs(c-50)+'%';el.classList.toggle('puesto',!!v);el.setAttribute('aria-valuenow',String(v));};
    const va=q=>{q=Math.round(Math.max(-100,Math.min(100,q)));if(Math.abs(q)<4)q=0;if(q===v)return;if(!paso){checkpoint();paso=true;}v=q;pon(x,k,v);pinta();};
    const fin=()=>{if(paso){paso=false;saved();marca();}};
    el.onpointerdown=e=>{
      if(e.button)return;e.preventDefault();el.setPointerCapture(e.pointerId);el.focus({preventScroll:true});const q=r.getBoundingClientRect();
      if(e.timeStamp-toque<320){toque=0;va(0);fin();return;}toque=e.timeStamp;
      g={x:e.clientX,v,w:Math.max(40,q.width),l:q.left,raton:e.pointerType==='mouse'};el.classList.add('tomado');
      if(g.raton&&e.clientY>=q.top-9)va((e.clientX-g.l)/g.w*200-100);g.v=v;g.x=e.clientX;
    };
    el.onpointermove=e=>{if(!g)return;const dx=e.clientX-g.x;if(Math.abs(dx)>3)toque=0;va(g.v+dx/g.w*200);};
    el.onpointerup=el.onpointercancel=()=>{g=null;el.classList.remove('tomado');fin();};
    el.onkeydown=e=>{const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];if(d){e.preventDefault();e.stopPropagation();const q=v+d*(e.shiftKey?10:1);if(!paso){checkpoint();paso=true;}v=Math.max(-100,Math.min(100,q));pon(x,k,v);pinta();}else if(e.key==='Backspace'||e.key==='Delete'||e.key==='0'){e.preventDefault();e.stopPropagation();va(0);fin();}};
    el.onkeyup=fin;el.onblur=fin;pinta();return el;
  }
  const T=(k,o)=>Banda.ayuda.tecla(k,o);
  // ANTES: mientras se aprieta, la foto como llegó (sin ajustes ni película). Al soltar, vuelve.
  function ponAntes(si){if(Ajustes.antes===si)return;Ajustes.antes=D.antes=si;editorDirty=true;document.body.classList.toggle('viendo-antes',si);}
  function teclaAntes(k='antes'){
    const b=T(k,{icono:'antes',texto:'ANTES',desc:'Mantén apretado para ver la foto como llegó'});
    b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);ponAntes(true);});
    for(const ev of ['pointerup','pointercancel','lostpointercapture','blur'])b.addEventListener(ev,()=>ponAntes(false));
    b.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();ponAntes(true);}});b.addEventListener('keyup',()=>ponAntes(false));
    b.addEventListener('contextmenu',e=>e.preventDefault());return b;
  }
  window.addEventListener('blur',()=>ponAntes(false));
  function auto(x=objetivo()){
    const im=imagenDe(x);if(!im){status('LA FOTO TODAVÍA NO LLEGA');return;}
    let a={};try{a=Ajustes.auto(im);}catch(err){console.error(err);}
    checkpoint();const iguales=x.__auto&&JSON.stringify(x.ajustes||{})===x.__auto;
    if(iguales||!Object.keys(a).length)delete x.ajustes;else x.ajustes=a;
    Object.defineProperty(x,'__auto',{value:JSON.stringify(a),configurable:true,writable:true,enumerable:false});
    editorDirty=true;saved();drawRail();
  }
  const esAuto=x=>!!x?.__auto&&x.__auto===JSON.stringify(x.ajustes||{});
  // (AUTO y REGRESAR dicen cómo está la foto; se refrescan al soltar un mando)
  let marca=()=>{};
  function teclasDe(x){
    const a=T('auto',{icono:'auto',texto:'AUTO',desc:'AUTO: arregla luz y color de un toque (otra vez, lo quita)',pulsada:esAuto(x),fn:()=>auto(x)});
    const r=T('regresa',{icono:'original',texto:'QUITAR',desc:'Quitar todos los ajustes',fn:()=>{checkpoint();delete x.ajustes;editorDirty=true;saved();drawRail();}});
    marca=()=>{a.setAttribute('aria-pressed',String(esAuto(x)));r.disabled=!Ajustes.activo(x.ajustes);};marca();
    return [a,r,teclaAntes()];
  }
  function rejilla(x){const el=document.createElement('div');el.className='mandos-foto';for(const c of Ajustes.CAMPOS)el.append(mando(c,x));return el;}
  // EL HISTOGRAMA de lo que se ve (rojo, verde y azul): solo en la computadora.
  const histo=document.createElement('canvas');histo.className='histograma';histo.width=512;histo.height=128;histo.setAttribute('role','img');histo.setAttribute('aria-label','Histograma de la pieza');
  const chico=document.createElement('canvas');chico.width=128;chico.height=96;chico.__capa='foto:histograma';
  let hx=null,hms=0;
  function pintaHisto(ms){
    requestAnimationFrame(pintaHisto);
    if(!histo.isConnected||ms-hms<160||document.hidden||exporting)return;hms=ms;
    hx||=chico.getContext('2d',{willReadFrequently:true});let d;try{hx.clearRect(0,0,128,96);hx.drawImage($('art'),0,0,128,96);d=hx.getImageData(0,0,128,96).data;}catch(_){return;}
    const h=[new Float32Array(128),new Float32Array(128),new Float32Array(128)];for(let i=0;i<d.length;i+=4)for(let k=0;k<3;k++)h[k][d[i+k]>>1]++;
    const g=histo.getContext('2d'),orden=[...h[0].slice(1,127),...h[1].slice(1,127),...h[2].slice(1,127)].sort((a,b)=>a-b),max=Math.max(24,orden[Math.floor(orden.length*.985)]);
    g.clearRect(0,0,512,128);const oscuro=document.body.dataset.tema==='oscuro';g.globalCompositeOperation=oscuro?'lighter':'multiply';
    (oscuro?['#c8372d','#2f9e4b','#2f62d0']:['#ef8d84','#8fd29f','#8fb0ee']).forEach((c,k)=>{g.fillStyle=c;g.beginPath();g.moveTo(0,128);for(let i=0;i<128;i++){const v=(h[k][Math.max(0,i-1)]+h[k][i]*2+h[k][Math.min(127,i+1)])/4;g.lineTo(i*4+2,128-Math.min(1,v/max)*122);}g.lineTo(512,128);g.fill();});
    g.globalCompositeOperation='source-over';
  }
  requestAnimationFrame(pintaHisto);
  // Los AJUSTES en la columna de la computadora (con su histograma) o en la hoja del teléfono.
  function columna(host,x){const c=document.createElement('div');c.className='viva teclas';c.append(...teclasDe(x));host.append(histo,c,rejilla(x));}
  // PELÍCULA: la foto (y todo lo puesto) revelada con las películas de la cámara.
  function spec(){
    const Rv=Revelado,d=doc(),act=d.style.revelado?.id||'',f=JSON.stringify([d.format,d.fondo,d.objects.length,d.style.finish]);Rv.cargaFilm().catch(()=>{});
    const espera=id=>id&&id!==Rv.DSI&&!Rv.listas.has(id);
    return {clave:'pelicula-foto',prop:'revelar',titulo:'PELÍCULA',opciones:[{id:'',nombre:'SIN'}].concat(Rv.PELICULAS.map(([id,nombre])=>({id,nombre})),[{id:Rv.DSI,nombre:'DSI'}]),actual:act,
      aplica:id=>{if(id){d.style.revelado={id,foto:true};if(id!==Rv.DSI)Rv.pideTablas(id);}else delete d.style.revelado;},
      sello:id=>'PF|'+id+'|'+f+'|'+(espera(id)?'espera':''),
      pinta:id=>c=>{
        if(espera(id)){Fichas.pieza(c,v=>{delete v.style.revelado;});return Rv.cargaFilm().then(()=>{Rv.pideTablas(id);return new Promise(ok=>{let n=0;const mira=()=>{if(Rv.listas.has(id)||++n>60)ok();else setTimeout(mira,300);};mira();});});}
        Fichas.pieza(c,v=>{if(id)v.style.revelado={id,foto:true};else delete v.style.revelado;});
      }};
  }
  // LA FILA DE LA BASE (teléfono): a un toque de la foto, sin entrar a ningún lado.
  function fila(rail){
    const f=base();if(!f)return;
    const el=document.createElement('div');el.className='viva teclas base-foto';el.setAttribute('role','toolbar');el.setAttribute('aria-label',esVideo()?'El video':'La foto');
    const abre=p=>()=>{panel=p;drawRail();};
    el.append(T('ajustes',{icono:'ajustes',texto:'AJUSTES',desc:'Luz y color',pulsada:Ajustes.activo(f.ajustes)||null,fn:abre('ajustes')}),
      T('pelicula',{icono:'revelar',texto:'PELÍCULA',desc:'Revelar con una película de la cámara',pulsada:doc().style.revelado?.foto||null,fn:abre('pelicula')}));
    if(esVideo())el.append(T('corte',{icono:'corte',texto:'CORTE',desc:'Recortar el video, su velocidad y su sonido',pulsada:f.tramo||f.vel||f.mudo?true:null,fn:abre('corte')}));
    else el.append(T('auto',{icono:'auto',texto:'AUTO',desc:'AUTO: arregla luz y color de un toque (otra vez, lo quita)',pulsada:esAuto(f)||null,fn:()=>auto(f)}));
    el.append(T('encuadrar',{icono:'encuadre',texto:'ENCUADRE',desc:'Mover y acercar dentro del formato',fn:()=>Banda.encuadra()}));
    rail.append(el);
  }
  const pestana=o=>({id:'ajustes',nombre:'AJUSTES',icono:'ajustes',desc:'Luz y color de esta foto',pulsada:()=>panel==='ajustes'||Ajustes.activo(o.ajustes),accion:()=>{panel=panel==='ajustes'?'':'ajustes';}});
  Banda.registraIcono('antes','<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M12 3v18"/><path d="M12 5h6.5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H12z" fill="currentColor" stroke="none"/>');
  Banda.registraIcono('auto','<path d="M5 19L15 9M13.5 7.5l3 3"/><path d="M17 3v4M15 5h4M7 4v3M5.5 5.5h3M19 14v3M17.5 15.5h3"/>');
  Banda.registraIcono('corte','<path d="M7 4v16M17 4v16"/><path d="M7 7h10M7 17h10" /><path d="M3.5 9.5L6 12l-2.5 2.5M20.5 9.5L18 12l2.5 2.5"/>');
  return {base,hay:()=>!!base(),esVideo,objetivo,deCapa,columna,rejilla,teclasDe,teclaAntes,ponAntes,auto,spec,fila,pestana,escritorio};
})();
