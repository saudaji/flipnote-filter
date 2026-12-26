'use strict';
// GESTOS del lienzo (la vara son las historias): tocar elige, arrastrar mueve, dos dedos en cualquier parte escalan y
// giran la elegida, tocar un texto elegido escribe ahí mismo (el cursor donde se toca), tocar en vacío suelta (o, sin
// nada elegido, escribe un texto nuevo), arrastrar hacia abajo hasta el bote borra. Con ratón: asas en las esquinas,
// asa de giro, rueda sobre la elegida. Con un panel abierto, tocar la pieza lo cierra.
// Mientras dura un gesto la pieza no se vuelve a hacer: la capa que se mueve ya está dibujada aparte y solo se
// transforma (debajo y encima, quietas); al soltar se dibuja todo de nuevo, fino.
// Sobre la imagen solo hay algo mientras hace falta: el marco y las asas con una capa elegida, el cursor al escribir,
// las guías y el bote mientras dura el gesto. Todo eso vive en #capaUI (encima del lienzo, sin tocarse) y no sale en
// la pieza.
const Gestos=(()=>{
  const art=document.getElementById('art'),stage=document.getElementById('stage'),NS='http://www.w3.org/2000/svg';   // (estudio.js, con $, carga después)
  art.__vista=true;   // (lo que solo se ve en el editor se dibuja en este lienzo)
  art.__fantasmas=true;   // (DETRÁS: con VER, lo tapado se tiñe solo aquí)
  const ui=document.createElementNS(NS,'svg');ui.id='capaUI';ui.setAttribute('aria-hidden','true');stage.append(ui);
  const bote=document.createElement('div');bote.id='bote';bote.hidden=true;bote.setAttribute('aria-hidden','true');
  bote.innerHTML='<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 7V4.5h4V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg>';
  stage.append(bote);
  // El campo que recibe el teclado: invisible, sin cortar renglones (sus renglones son los del texto), encima de la capa.
  const campo=document.createElement('textarea');campo.id='escritura';campo.rows=1;campo.maxLength=600;campo.autocomplete='off';campo.spellcheck=false;campo.wrap='off';
  campo.setAttribute('autocapitalize','sentences');campo.setAttribute('aria-label','Texto de la capa');stage.append(campo);
  const puntos=new Map(),fino=matchMedia('(hover:hover) and (pointer:fine)');
  let g=null,ultimoToque=null,toma=null,partes=null,raton=fino.matches,escrito=null,toqueEscrito=null,pideFoco=false,corrido=0;
  const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),dir=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
  const esTexto=o=>!!o&&(o.tipo==='texto'||(!!o.role&&o.role!=='graphic'));
  const doc=()=>state.doc;
  // Un puntero en px del lienzo (y en px de pantalla, para el bote). k: px del lienzo por px de pantalla.
  function at(e){
    const r=art.getBoundingClientRect(),k=art.width/Math.max(1,r.width);
    return {x:(e.clientX-r.left)*k,y:(e.clientY-r.top)*k,cx:e.clientX,cy:e.clientY,k,w:art.width,h:art.height};
  }
  const capaEn=id=>Lienzo.capaPorId(doc(),id);
  // ── PINTAR: la pieza entera, o (con un gesto en curso) sus tres partes compuestas ─────────────────────────────
  const hojas={};
  function hoja(n){
    let c=hojas[n];if(!c){c=hojas[n]=document.createElement('canvas');c.__vista=true;c.__capa='libre:'+n;}
    if(c.width!==art.width||c.height!==art.height){c.width=art.width;c.height=art.height;}
    return c;
  }
  function preparaPartes(id,t){
    const d=doc(),o=capaEn(id);if(!o)return null;
    const abajo=hoja('abajo'),sola=hoja('sola'),encima=hoja('encima');
    if(o.adorno){   // (un adorno: lo de abajo de él con el fondo, él solo, y lo de encima con todas las capas)
      const a={tipo:o.adorno};
      D.draw(abajo,d,photo,t,null,null,{adorno:{...a,modo:'abajo'},hasta:0,acabado:false});
      D.draw(sola,d,photo,t,null,null,{adorno:{...a,modo:'sola'},hasta:0,acabado:false});
      D.draw(encima,d,photo,t,null,null,{adorno:{...a,modo:'encima'},acabado:false});
    }else{
      const i=d.objects.indexOf(o);if(i<0)return null;
      D.draw(abajo,d,photo,t,null,null,{hasta:i,acabado:false});
      // (con DETRÁS la capa se guarda sin su máscara: la máscara se queda quieta en la pieza mientras la capa se mueve)
      Lienzo.sinMascara=o.detras?o.id:null;
      try{D.draw(sola,d,photo,t,null,null,{fondo:false,desde:i,hasta:i+1,acabado:false});}finally{Lienzo.sinMascara=null;}
      D.draw(encima,d,photo,t,null,null,{fondo:false,desde:i+1,acabado:false});
      // (REVELAR, LO PUESTO: lo puesto entre la foto y la capa, para saber dónde cae la película)
      if(d.style.revelado&&typeof Revelado!=='undefined'){const k=Revelado.base(d,photo).k;if(k<=i){const L=hoja('abajoPuesto');D.draw(L,d,photo,t,null,null,{base:false,desde:k,hasta:i,acabado:false});return {id,t,c0:Lienzo.caja(o,d,art.width,art.height),abajo,sola,encima,abajoPuesto:L};}}
    }
    return {id,t,c0:Lienzo.caja(o,d,art.width,art.height),abajo,sola,encima};
  }
  function compone(){
    const P=partes,o=capaEn(P.id),x=art.getContext('2d'),d=doc();
    if(!o){partes=null;return false;}
    const c1=Lienzo.caja(o,d,art.width,art.height),k=c1.width/Math.max(1e-6,P.c0.width)*(g?.encoge||1);
    // la capa ya dibujada, movida, girada y escalada (con DETRÁS, su máscara quieta en la pieza encima)
    const M=o.detras&&Lienzo.mascara?Lienzo.mascara(o,d,art.width,art.height,photo):null;
    const movida=(y,alfa)=>{
      const q=M?hoja('movida'):null,z=q?q.getContext('2d'):y;
      if(q){z.setTransform(1,0,0,1,0,0);z.globalCompositeOperation='copy';z.globalAlpha=1;z.clearRect(0,0,q.width,q.height);z.globalCompositeOperation='source-over';}
      z.save();z.globalAlpha=q?1:alfa;z.translate(c1.x,c1.y);z.rotate(c1.angle-P.c0.angle);z.scale(k,k);z.translate(-P.c0.x,-P.c0.y);z.drawImage(P.sola,0,0);z.restore();
      if(q){z.globalCompositeOperation='destination-out';z.drawImage(M,0,0);z.globalCompositeOperation='source-over';y.save();y.setTransform(1,0,0,1,0,0);y.globalAlpha=alfa;y.drawImage(q,0,0);y.restore();}
    };
    x.save();x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='copy';x.drawImage(P.abajo,0,0);x.globalCompositeOperation='source-over';
    movida(x,g?.sobreBote?.6:1);
    x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.drawImage(P.encima,0,0);x.restore();
    // (REVELAR: la película sobre lo ya compuesto; lo puesto, de las partes: lo de en medio, la capa movida y lo de encima)
    const puesto=P.abajoPuesto?()=>{const L=hoja('puesto'),y=L.getContext('2d');y.setTransform(1,0,0,1,0,0);y.globalCompositeOperation='copy';y.drawImage(P.abajoPuesto,0,0);y.globalCompositeOperation='source-over';movida(y,1);y.drawImage(P.encima,0,0);return L;}:null;
    if(d.style.finish||d.style.revelado)D.acaba(art,d,P.t,puesto,photo);
    return true;
  }
  // Con una herramienta tomada (el pincel, el encuadre), solo cambia la capa elegida: lo de abajo y lo de encima se
  // dibujan una vez y cada cuadro rehace únicamente esa capa (con su trazo vivo) y la compone entre las dos.
  let viva=null;
  function pintaViva(t){
    const o=toma&&capaEn(selected),d=doc();if(!o||o.adorno)return false;
    const i=d.objects.indexOf(o);if(i<0)return false;
    const clave=o.id+'|'+i+'|'+d.objects.length+'|'+art.width+'x'+art.height+'|'+(photo?.src?.length||0);
    const rev=!!d.style.revelado&&typeof Revelado!=='undefined',kb=rev?Revelado.base(d,photo).k:0;
    if(viva?.clave!==clave+'|'+rev+kb){
      const abajo=hoja('abajo'),encima=hoja('encima');listas=null;
      D.draw(abajo,d,photo,t,null,null,{hasta:i,acabado:false});D.draw(encima,d,photo,t,null,null,{fondo:false,desde:i+1,acabado:false});
      let abajoPuesto=null;if(rev&&kb<=i){abajoPuesto=hoja('abajoPuesto');D.draw(abajoPuesto,d,photo,t,null,null,{base:false,desde:kb,hasta:i,acabado:false});}
      viva={clave:clave+'|'+rev+kb,abajo,encima,abajoPuesto};
    }
    // (la capa se pinta directo sobre lo de abajo: su luz se suma a la pieza igual que en el dibujo entero)
    const x=art.getContext('2d');
    x.save();x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='copy';x.drawImage(viva.abajo,0,0);x.restore();
    D.draw(art,d,photo,t,null,null,{fondo:false,desde:i,hasta:i+1,acabado:false,limpia:false});
    x.save();x.setTransform(1,0,0,1,0,0);x.drawImage(viva.encima,0,0);x.restore();
    // (REVELAR: lo puesto de las partes; la capa viva, sola, en su hoja)
    const puesto=viva.abajoPuesto?()=>{const L=hoja('puesto'),y=L.getContext('2d');y.setTransform(1,0,0,1,0,0);y.globalCompositeOperation='copy';y.drawImage(viva.abajoPuesto,0,0);y.globalCompositeOperation='source-over';
      D.draw(L,d,photo,t,null,null,{fondo:false,desde:i,hasta:i+1,acabado:false,limpia:false});y.drawImage(viva.encima,0,0);return L;}:null;
    if(d.style.finish||d.style.revelado)D.acaba(art,d,t,puesto,photo);
    return true;
  }
  let faseVista=0,pintor=null;
  function pinta(t){
    faseVista=t;
    // (un fondo que cambia cuadro a cuadro —el video, video.js— pinta él la pieza: su cuadro y encima las capas ya
    //  dibujadas; lo alistado para un gesto llevaría un cuadro viejo del fondo, así que no se alista)
    if(!(partes&&compone())&&!pintaViva(t)){if(pintor?.(art,t))listas=null;else{D.draw(art,doc(),photo,t);adelanta();}}
    marco();
  }
  // ── EL MARCO, LAS ASAS, LAS GUÍAS Y EL CURSOR (en #capaUI, del tamaño del lienzo en pantalla) ───────────────────
  const poli=(pts,cls)=>'<polygon class="'+cls+'" points="'+pts.map(p=>p.join(',')).join(' ')+'"/>';
  function marco(){
    const d=doc();if(!d||art.hidden){ui.replaceChildren();return;}
    const W=art.width,H=art.height,r=art.getBoundingClientRect(),s=stage.getBoundingClientRect();
    ui.style.left=(r.left-s.left)+'px';ui.style.top=(r.top-s.top)+'px';ui.style.width=r.width+'px';ui.style.height=r.height+'px';
    ui.setAttribute('viewBox','0 0 '+W+' '+H);
    const k=W/Math.max(1,r.width),partesSvg=[],o=object();
    const linea=(x1,y1,x2,y2,cls)=>partesSvg.push('<line class="'+cls+'" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"/>');
    if(o&&!o.oculta&&!toma&&!(g?.sobreBote)&&!((g?.encoge||1)<1)){   // (con una herramienta tomada, ni marco ni asas)
      const b=Lienzo.caja(o,d,W,H),co=Math.cos(b.angle),si=Math.sin(b.angle),pad=4*k;
      const esq=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,c])=>[b.x+a*(b.width/2+pad)*co-c*(b.height/2+pad)*si,b.y+a*(b.width/2+pad)*si+c*(b.height/2+pad)*co]);
      if(!writing)partesSvg.push(poli(esq,'sombra'),poli(esq,'marco'));
      if(raton&&!writing&&!g&&!Lienzo.conCandado(o)){
        const top=[b.x+(b.height/2+pad)*si,b.y-(b.height/2+pad)*co],knob=[b.x+(b.height/2+pad+26*k)*si,b.y-(b.height/2+pad+26*k)*co];
        linea(top[0],top[1],knob[0],knob[1],'sombra');linea(top[0],top[1],knob[0],knob[1],'marco');
        partesSvg.push('<circle class="asa" cx="'+knob[0]+'" cy="'+knob[1]+'" r="'+6*k+'"/>');
        for(const p of esq)partesSvg.push('<rect class="asa" x="'+(p[0]-5*k)+'" y="'+(p[1]-5*k)+'" width="'+10*k+'" height="'+10*k+'"/>');
      }
    }
    for(const l of g?.guias||[]){linea(l[0],l[1],l[2],l[3],'guia-sombra');linea(l[0],l[1],l[2],l[3],'guia');}
    let alto=null;
    if(writing)alto=cursorSvg(partesSvg,k);
    ui.innerHTML=partesSvg.join('');
    if(writing){colocaCampo();sobreTeclado(alto,r,k);}
    else if(corrido){corrido=0;stage.style.transform='';}
  }
  // Dónde quedan las asas de la elegida (px del lienzo): las cuatro esquinas y la de giro.
  function asaEn(p){
    const o=object();if(!o||!raton||Lienzo.conCandado(o))return null;
    const b=Lienzo.caja(o,doc(),art.width,art.height),co=Math.cos(b.angle),si=Math.sin(b.angle),pad=4*p.k,r=12*p.k;
    const knob={x:b.x+(b.height/2+pad+26*p.k)*si,y:b.y-(b.height/2+pad+26*p.k)*co};
    if(gap(p,knob)<=r)return 'giro';
    for(const [a,c] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const q={x:b.x+a*(b.width/2+pad)*co-c*(b.height/2+pad)*si,y:b.y+a*(b.width/2+pad)*si+c*(b.height/2+pad)*co};if(gap(p,q)<=r)return 'escala';}
    return null;
  }
  // ── EL BOTE: aparece cuando el arrastre baja a la mitad de abajo; la capa se encoge al acercarse ────────────────
  function boteAl(p){
    const s=stage.getBoundingClientRect(),abajo=p.cy>s.top+s.height/2;
    bote.hidden=!abajo;if(!abajo){g.sobreBote=false;g.encoge=1;bote.classList.remove('encima');return;}
    const r=bote.getBoundingClientRect(),d=Math.hypot(p.cx-(r.left+r.width/2),p.cy-(r.top+r.height/2));
    g.sobreBote=d<=Math.max(44,r.width*.9);g.encoge=D.clamp(d/150,.28,1);bote.classList.toggle('encima',g.sobreBote);
  }
  // ── EMPEZAR A TOCAR UNA CAPA: el paso de deshacer, soltarla de la plantilla y dejarla dibujada aparte ───────────
  function toma1(gs){
    if(gs.tomada)return;gs.tomada=true;
    const clave=claveDe(gs.id),t0=performance.now();
    partes=listas&&listas.clave===clave?listas.partes:preparaPartes(gs.id,faseVista);listas=null;
    medida.prep=performance.now()-t0;
    checkpoint();const o=capaEn(gs.id);if(o)Lienzo.suelta(o,doc(),art.width,art.height);
  }
  // Las partes de la elegida se dejan hechas en un rato libre (mientras nada cambia) o al apoyar el dedo, para que
  // ningún cuadro del arrastre las pague.
  let listas=null,pendiente=0;const medida={prep:0,alistar:0};
  const claveDe=id=>id+'|'+art.width+'x'+art.height+'|'+(photo?.src?.length||0)+'|'+JSON.stringify(doc());
  const enRato=window.requestIdleCallback?f=>requestIdleCallback(f,{timeout:500}):f=>setTimeout(f,160);
  function alistar(id){
    const o=capaEn(id);if(!o||Lienzo.conCandado(o))return;
    const clave=claveDe(id);if(listas?.clave===clave)return;
    const t0=performance.now(),P=preparaPartes(id,faseVista);if(P)listas={clave,partes:P};medida.alistar=performance.now()-t0;
  }
  function adelanta(){
    if(pendiente||!selected||g||writing||toma)return;
    const o=capaEn(selected);if(!o||Lienzo.conCandado(o))return;
    pendiente=1;
    enRato(()=>{
      pendiente=0;if(!selected||g||writing||toma||state.view!=='editor')return;
      const clave=claveDe(selected);if(listas?.clave===clave)return;
      const P=preparaPartes(selected,faseVista);if(P)listas={clave,partes:P};
    });
  }
  function arranca(o,p){   // estado de partida de un gesto sobre una capa
    const c=Lienzo.caja(o,doc(),art.width,art.height);
    return {id:o.id,c0:{x:c.x,y:c.y},esc0:Lienzo.escalaDe(o),giro0:Lienzo.giroDe(o),ancho0:c.width,p0:p};
  }
  function iman(o,cx,cy,umbral){
    const d=doc(),b=Lienzo.caja(o,d,art.width,art.height),m=Imanes.centro(d,art.width,art.height,o.id,cx,cy,b.rx,b.ry,umbral);
    if(m.firma&&m.firma!==g.firma&&g.touch)navigator.vibrate?.(9);
    g.firma=m.firma;return m;
  }
  // Con un panel abierto (color, letra, capas, la pieza…), tocar la pieza lo cierra y nada más.
  const panelAbierto=()=>!!panel&&!['write','reel','modulo'].includes(panel)&&!Banda.encuadrando();
  // ── LOS PUNTEROS ──────────────────────────────────────────────────────────────────────────────────────────────
  function aModulo(e,p){return {x:p.x/art.width,y:p.y/art.height,px:p.x,py:p.y,presion:e.pressure||.5,tipo:e.pointerType,id:e.pointerId};}
  art.addEventListener('pointerdown',e=>{
    if(e.button!==0&&!(e.button===1&&toma?.botonMedio))return;   // (el botón de en medio, solo a la herramienta que lo pida)
    e.preventDefault();raton=e.pointerType==='mouse'||(e.pointerType==='pen'&&fino.matches);
    if(!writing)art.focus({preventScroll:true});   // (escribiendo, el foco se queda en el campo: el teclado no se cierra)
    art.setPointerCapture(e.pointerId);
    const p=at(e);puntos.set(e.pointerId,p);
    if(toma){if(puntos.size===1||toma.dosDedos)try{toma.abajo?.(aModulo(e,p),e);}catch(err){console.error(err);}return;}
    if(Banda.encuadrando()&&!(Mesa.es()&&Lienzo.bajo(doc(),art.width,art.height,p.x,p.y,0).length)){encuadreAbajo(p);return;}
    if(writing){if(puntos.size===1)escritoAbajo(p);return;}
    if(puntos.size===1&&panelAbierto()){panel='';drawRail();info();g={hecho:true};return;}
    if(puntos.size===2){
      if(g?.hecho)return;
      const [a,b]=[...puntos.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      let o=object();if(Lienzo.conCandado(o)||o?.oculta)o=null;
      if(!o)o=Lienzo.bajo(doc(),art.width,art.height,a.x,a.y,22*p.k)[0]||Lienzo.bajo(doc(),art.width,art.height,mid.x,mid.y,22*p.k)[0]||null;
      if(!o){g={hecho:true};return;}
      if(selected!==o.id){selected=o.id;info();drawRail();}
      const prev=g&&g.id===o.id?g:null;
      g={...arranca(o,a),pellizco:{dist:Math.max(2,gap(a,b)),ang:dir(a,b),mid},tomada:prev?.tomada,firma:prev?.firma,touch:e.pointerType==='touch'};
      if(g.tomada){partes=partes||preparaPartes(o.id,faseVista);}
      bote.hidden=true;ultimoToque=null;editorDirty=true;return;
    }
    if(puntos.size>2)return;
    const asa=selected&&e.pointerType!=='touch'?asaEn(p):null;
    if(asa){const o=object();g={...arranca(o,p),asa,touch:false};const c=g.c0;g.dist0=Math.max(1,gap(p,c));g.ang0=dir(c,p);ultimoToque=null;alistar(o.id);return;}
    const hits=Lienzo.bajo(doc(),art.width,art.height,p.x,p.y,22*p.k).map(o=>o.id);
    const otraVez=ultimoToque&&gap(ultimoToque.p,p)<18*p.k&&hits.includes(selected);
    const elegida=otraVez?selected:hits.includes(selected)&&!e.shiftKey?selected:hits[0];
    if(!elegida){g={vacio:true,p,conSel:!!selected,touch:e.pointerType==='touch'};return;}
    const antes=selected;
    if(selected!==elegida){selected=elegida;info();drawRail();}
    g={...arranca(capaEn(elegida),p),hits,otraVez,yaElegida:antes===elegida,touch:e.pointerType==='touch',movida:false};
    alistar(elegida);   // (al apoyar el dedo, no al moverlo: ningún cuadro del arrastre paga las partes)
    editorDirty=true;
  });
  art.addEventListener('pointermove',e=>{
    if(!puntos.has(e.pointerId)){if(toma){toma.flota?.(e);return;}if(!g&&e.pointerType==='mouse'&&!writing)cursor(at(e));return;}   // (sin botón, a la herramienta: su aro)
    const p=at(e);puntos.set(e.pointerId,p);
    if(toma){if(puntos.size===1||toma.dosDedos)try{toma.mueve?.(aModulo(e,p),e);}catch(err){console.error(err);}return;}
    if(!g||g.hecho)return;
    if(g.escribiendo){escritoMueve(p);return;}
    if(g.encuadre){encuadreMueve(g,p);return;}
    if(g.vacio)return;
    const o=capaEn(g.id);if(!o)return;
    if(g.pellizco){
      if(puntos.size!==2)return;
      const [a,b]=[...puntos.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      toma1(g);
      Lienzo.ponEscala(o,g.esc0*gap(a,b)/g.pellizco.dist);
      const gi=Imanes.giro(g.giro0+dir(a,b)-g.pellizco.ang);Lienzo.ponGiro(o,gi.a);
      const m=iman(o,g.c0.x+mid.x-g.pellizco.mid.x,g.c0.y+mid.y-g.pellizco.mid.y,6*p.k);
      Lienzo.ponCentro(o,doc(),art.width,art.height,m.x,m.y);
      g.guias=m.guias.concat(gi.pegado?[guiaGiro(o,gi.a)]:[]);g.movida=true;editorDirty=true;return;
    }
    if(puntos.size!==1)return;
    if(g.asa){
      if(gap(p,g.p0)<2*p.k&&!g.movida)return;
      toma1(g);g.movida=true;
      if(g.asa==='escala')Lienzo.ponEscala(o,g.esc0*gap(p,g.c0)/g.dist0);
      else{const gi=Imanes.giro(g.giro0+dir(g.c0,p)-g.ang0);Lienzo.ponGiro(o,gi.a);g.guias=gi.pegado?[guiaGiro(o,gi.a)]:[];}
      editorDirty=true;return;
    }
    const dx=p.x-g.p0.x,dy=p.y-g.p0.y;
    if(!g.movida&&Math.hypot(dx,dy)<(g.touch?8:4)*p.k)return;
    if(Lienzo.conCandado(o))return;
    toma1(g);g.movida=true;boteAl(p);
    const m=iman(o,g.c0.x+dx,g.c0.y+dy,6*p.k);
    Lienzo.ponCentro(o,doc(),art.width,art.height,m.x,m.y);g.guias=g.sobreBote?[]:m.guias;editorDirty=true;
  });
  function guiaGiro(o,a){   // una línea por el centro de la capa con el giro al que se pegó
    const b=Lienzo.caja(o,doc(),art.width,art.height),l=Math.max(b.width,b.height)*.75,c=Math.cos(a),s=Math.sin(a);
    return [b.x-c*l,b.y-s*l,b.x+c*l,b.y+s*l];
  }
  function fin(e,cancelado){
    if(!puntos.has(e.pointerId))return;
    const p=at(e);puntos.delete(e.pointerId);
    if(toma){if(!puntos.size||toma.dosDedos)try{(cancelado?toma.cancela:toma.arriba)?.call(toma,aModulo(e,p),e);}catch(err){console.error(err);}return;}
    const gs=g;if(!gs)return;
    if(gs.encuadre){encuadreFin(gs,p);return;}
    if(puntos.size)return;   // (el gesto termina cuando se levanta el último dedo)
    g=null;bote.hidden=true;bote.classList.remove('encima');
    if(gs.escribiendo){toqueEscrito={p,t:performance.now(),i:gs.ancla};return;}
    if(gs.hecho){editorDirty=true;return;}
    if(cancelado){
      if(gs.tomada){state=previous.pop()||state;updateUndo();}
      partes=null;editorDirty=true;ultimoToque=null;return;
    }
    if(gs.vacio){
      const dx=p.x-gs.p.x,dy=p.y-gs.p.y,lado=Math.max(52*p.k,art.width*.22);
      if(Math.abs(dx)>lado&&Math.abs(dx)>3*Math.abs(dy)&&doc().objects.some(o=>o.role)){proposal(dx<0?1:-1);return;}
      if(Math.hypot(dx,dy)>10*p.k)return;
      if(gs.conSel){selected=null;info();drawRail();editorDirty=true;return;}
      if(Banda.sueltaModo())return;   // (con FONDO o PIEZA abiertos, tocar vacío vuelve a AÑADIR)
      textoNuevo(p.x/art.width,p.y/art.height);return;
    }
    if(gs.movida){
      partes=null;
      if(gs.sobreBote){
        Lienzo.quitaDe(doc(),capaEn(gs.id));selected=null;
        info();drawRail();status('BORRADO');
      }
      saved();editorDirty=true;ultimoToque=null;return;
    }
    if(gs.asa||gs.pellizco){partes=null;editorDirty=true;return;}
    // Un toque sobre una capa: si es un texto ya elegido (o con doble toque), se escribe ahí, con el cursor donde se tocó.
    const o=capaEn(gs.id),doble=ultimoToque&&gs.otraVez&&performance.now()-ultimoToque.t<320;
    if(esTexto(o)&&(doble||gs.yaElegida)){ultimoToque=null;escribe(o.id,{en:p});return;}
    if(gs.yaElegida&&gs.hits.length>1){selected=gs.hits[(gs.hits.indexOf(selected)+1)%gs.hits.length];info();drawRail();}
    ultimoToque={p,t:performance.now()};editorDirty=true;
  }
  art.addEventListener('pointerup',e=>fin(e,false));
  art.addEventListener('pointercancel',e=>fin(e,true));
  art.addEventListener('contextmenu',e=>e.preventDefault());
  art.addEventListener('pointerleave',e=>{if(toma&&!puntos.has(e.pointerId))toma.fuera?.(e);});
  // (en el teléfono, el foco también se pide al terminar el toque mismo: así abre el teclado en todos)
  art.addEventListener('touchend',()=>{if(pideFoco){pideFoco=false;if(writing&&document.activeElement!==campo)campo.focus({preventScroll:true});}},{passive:true});
  // (un toque en el escenario, fuera de la pieza: cierra el panel, termina de escribir o suelta la selección)
  stage.addEventListener('pointerdown',e=>{
    if(e.target!==stage)return;
    if(toma){if(Riel.hojaAbierta()){Riel.sueltaHerramienta();drawRail();}return;}   // (fuera de la pieza, una hoja de módulo se cierra)
    if(writing){termina();return;}
    if(panelAbierto()){panel='';drawRail();info();return;}
    if(selected){selected=null;info();drawRail();editorDirty=true;}else Banda.sueltaModo();
  });
  function cursor(p){
    const o=object();let c='default';
    const asa=selected?asaEn(p):null;
    if(asa)c=asa==='giro'?'grab':'nwse-resize';
    else if(Lienzo.bajo(doc(),art.width,art.height,p.x,p.y,0).length)c='move';
    else if(!o)c='text';
    if(art.style.cursor!==c)art.style.cursor=c;
  }
  // La rueda sobre la elegida la escala (con Mayús la gira); en otro lado acerca o aleja la vista. Con una herramienta
  // que la pida (DETRÁS), es suya.
  let rueda=0;
  art.addEventListener('wheel',e=>{
    e.preventDefault();if(!toma?.rueda&&Mesa.rueda(e))return;if(toma?.rueda){try{toma.rueda(e);}catch(err){console.error(err);}return;}
    const p=at(e),o=object();
    if(Banda.encuadrando()){
      if(!rueda)checkpoint();clearTimeout(rueda);rueda=setTimeout(()=>{rueda=0;saved();},250);
      state.doc.fondo.escala=D.clamp((state.doc.fondo.escala||1)*(e.deltaY<0?1.06:1/1.06),1,4);editorDirty=true;return;
    }
    if(o&&!Lienzo.conCandado(o)&&(e.shiftKey||e.altKey||Lienzo.toca(o,doc(),art.width,art.height,p.x,p.y,0))){
      if(!rueda){checkpoint();Lienzo.suelta(o,doc(),art.width,art.height);}
      clearTimeout(rueda);rueda=setTimeout(()=>{rueda=0;saved();},250);
      if(e.shiftKey)Lienzo.ponGiro(o,Lienzo.giroDe(o)+Math.sign(e.deltaY||e.deltaX)*.05);
      else Lienzo.ponEscala(o,Lienzo.escalaDe(o)*(e.deltaY<0?1.05:1/1.05));
      editorDirty=true;
    }else{zoom=D.clamp(zoom*(e.deltaY<0?1.1:.91),.5,2.2);resizeArt();}
  },{passive:false});
  // ── ENCUADRE de la foto de fondo (con FONDO › FOTO abierto: un dedo la mueve, dos la acercan) ─────────────────
  function encuadreAbajo(p){
    const f=state.doc.fondo,recorded=!!g?.recorded;
    if(puntos.size===2){const [a,b]=[...puntos.values()];g={encuadre:true,recorded,pinch:{dist:Math.max(2,gap(a,b)),escala:f.escala||1}};}
    else if(puntos.size===1)g={encuadre:true,p,x:f.x??.5,y:f.y??.5,recorded:false};
  }
  function encuadreMueve(gs,p){
    const f=state.doc.fondo,im=D.fotos.get(f?.fotoId);if(!im)return;
    if(gs.pinch){
      if(puntos.size!==2)return;
      const [a,b]=[...puntos.values()];if(!gs.recorded){checkpoint();gs.recorded=true;}f.escala=D.clamp(gs.pinch.escala*gap(a,b)/gs.pinch.dist,1,4);editorDirty=true;return;
    }
    if(!gs.recorded&&gap(p,gs.p)<3*p.k)return;
    if(!gs.recorded){checkpoint();gs.recorded=true;}
    const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,v=D.encuadre(f,iw,ih,p.w,p.h);
    f.x=D.clamp(gs.x-(p.x-gs.p.x)/v.cubre/iw,v.sw/2/iw,1-v.sw/2/iw);f.y=D.clamp(gs.y-(p.y-gs.p.y)/v.cubre/ih,v.sh/2/ih,1-v.sh/2/ih);editorDirty=true;
  }
  function encuadreFin(gs,p){
    if(puntos.size===1){const [q]=[...puntos.values()],f=state.doc.fondo;g={encuadre:true,p:q,x:f.x??.5,y:f.y??.5,recorded:gs.recorded};return;}
    if(!puntos.size){g=null;if(gs.recorded){saved();drawRail();}}
  }
  // ── ESCRIBIR en el lienzo ─────────────────────────────────────────────────────────────────────────────────────
  // El texto cambia en su lugar mientras se teclea. El campo que recibe el teclado es invisible; su cursor y lo
  // seleccionado se dibujan sobre la pieza (quietos, sin parpadear). Tocar el texto pone el cursor ahí, arrastrar
  // selecciona, doble toque elige una palabra; flechas, Inicio/Fin, Supr y Mayús+flechas son las del campo. Intro:
  // renglón nuevo.
  function textoNuevo(x,y){
    const c=Lienzo.crea('texto',{},doc());c.x=x;c.y=y;
    Riel.agrega(c,{escribir:true,nueva:true});
  }
  const filasDe=o=>o.tipo==='texto'?Lienzo.filasDeTexto(o,doc(),art.width,art.height):D.filasDeLetra(o,doc(),art.width,art.height);
  // De un índice del campo a su renglón y su borde de letra.
  function lugarDe(F,i){
    for(let r=0;r<F.filas.length;r++){const f=F.filas[r];if(i<=f.desde+f.largo||r===F.filas.length-1)return {f,j:D.clamp(i-f.desde,0,f.xs.length-1)};}
    return {f:F.filas[0],j:0};
  }
  const aLienzo=(F,x,y)=>{const c=Math.cos(F.angle),s=Math.sin(F.angle);return [F.x+x*c-y*s,F.y+x*s+y*c];};
  // Del punto tocado (px del lienzo) al índice del campo más cercano.
  function indiceEn(o,p){
    const F=filasDe(o),dx=p.x-F.x,dy=p.y-F.y,c=Math.cos(-F.angle),s=Math.sin(-F.angle),lx=dx*c-dy*s,ly=dx*s+dy*c;
    let f=F.filas[0],dmin=Infinity;for(const x of F.filas){const d=Math.abs(ly-x.yc);if(d<dmin){dmin=d;f=x;}}
    let j=0,jmin=Infinity;f.xs.forEach((x,k)=>{const d=Math.abs(lx-x);if(d<jmin){jmin=d;j=k;}});
    return Math.min(campo.value.length,f.desde+j);
  }
  function cursorSvg(partesSvg,k){
    const o=capaEn(escrito?.id);if(!o)return null;
    const F=filasDe(o),a=campo.selectionStart,b=campo.selectionEnd;
    if(a!==b)for(const f of F.filas){
      const i0=Math.max(a,f.desde),i1=Math.min(b,f.desde+f.largo);if(i1<=i0)continue;
      const x0=f.xs[D.clamp(i0-f.desde,0,f.xs.length-1)],x1=f.xs[D.clamp(i1-f.desde,0,f.xs.length-1)];
      partesSvg.push(poli([aLienzo(F,x0,f.yc-f.alto/2),aLienzo(F,x1,f.yc-f.alto/2),aLienzo(F,x1,f.yc+f.alto/2),aLienzo(F,x0,f.yc+f.alto/2)],'seleccion'));
    }
    const {f,j}=lugarDe(F,campo.selectionDirection==='backward'?a:b),x=f.xs[j],p1=aLienzo(F,x,f.yc-f.alto/2),p2=aLienzo(F,x,f.yc+f.alto/2);
    partesSvg.push('<line class="cursor-sombra" x1="'+p1[0]+'" y1="'+p1[1]+'" x2="'+p2[0]+'" y2="'+p2[1]+'"/><line class="cursor" x1="'+p1[0]+'" y1="'+p1[1]+'" x2="'+p2[0]+'" y2="'+p2[1]+'"/>');
    return Math.max(p1[1],p2[1]);
  }
  // Con el teclado abierto, la pieza se corre hacia arriba lo que haga falta para que el renglón se vea encima.
  function sobreTeclado(alto,r,k){
    if(alto==null)return;
    const v=window.visualViewport,baja=(v?v.offsetTop+v.height:innerHeight)-14,y=r.top+alto/k;
    let nuevo=corrido;
    if(y>baja)nuevo=corrido+(y-baja);else if(corrido&&y<baja-24)nuevo=Math.max(0,corrido-(baja-24-y));
    if(Math.abs(nuevo-corrido)>.5){corrido=nuevo;stage.style.transform=corrido?'translateY('+(-corrido)+'px)':'';}
  }
  // (escrito es de este módulo: estos avisos pueden llegar al cargar, antes de que exista estudio.js)
  window.visualViewport?.addEventListener('resize',()=>{if(escrito)marco();});
  window.visualViewport?.addEventListener('scroll',()=>{if(escrito)marco();});
  function colocaCampo(){
    const o=capaEn(escrito?.id);if(!o)return;
    const r=art.getBoundingClientRect(),s=stage.getBoundingClientRect(),k=r.width/art.width,b=Lienzo.caja(o,doc(),art.width,art.height);
    const w=Math.max(60,Math.min(r.width,b.width*k)),h=Math.max(28,Math.min(r.height,b.height*k));
    campo.style.left=Math.max(0,r.left-s.left+b.x*k-w/2)+'px';campo.style.top=Math.max(0,r.top-s.top+b.y*k-h/2)+'px';campo.style.width=w+'px';campo.style.height=h+'px';
  }
  // Escribir en una capa. El foco va al campo aquí mismo, dentro del toque (si no, el teclado no abre en el iPhone).
  function escribe(id,{nueva=false,en=null}={}){
    const o=capaEn(id);if(!esTexto(o))return;
    if(writing&&escrito?.id!==id)termina();
    selected=id;writing=true;panel='write';escrito={id,nueva,tomado:nueva};
    Lienzo.escribiendo=id;campo.value=o.tipo?o.texto||'':o.text||'';
    campo.setAttribute('aria-label','Texto · '+Lienzo.nombreDe(o));
    document.body.classList.add('escribiendo');
    colocaCampo();campo.focus({preventScroll:true});pideFoco=true;
    const i=en?indiceEn(o,en):campo.value.length;campo.setSelectionRange(i,i);
    info();drawRail();editorDirty=true;
  }
  // Tocar (o arrastrar) dentro del texto que se escribe: cursor ahí, o selección; doble toque: la palabra.
  function escritoAbajo(p){
    const o=capaEn(escrito?.id);
    if(!o||!Lienzo.toca(o,doc(),art.width,art.height,p.x,p.y,22*p.k)&&!(o.tipo==='texto'&&tocaLibre(o,p))){termina();g={hecho:true};return;}
    const i=indiceEn(o,p),t=toqueEscrito,doble=t&&performance.now()-t.t<350&&gap(t.p,p)<24*p.k;
    if(doble){palabra(i);g={hecho:true};toqueEscrito=null;}
    else{campo.setSelectionRange(i,i);g={escribiendo:true,ancla:i};}
    if(document.activeElement!==campo)campo.focus({preventScroll:true});
    marco();
  }
  const tocaLibre=(o,p)=>{const b=Lienzo.caja(o,doc(),art.width,art.height);return Math.abs(p.x-b.x)<=b.width/2+24*p.k&&Math.abs(p.y-b.y)<=b.height/2+24*p.k;};
  function escritoMueve(p){
    const o=capaEn(escrito?.id);if(!o)return;
    const i=indiceEn(o,p),a=g.ancla;campo.setSelectionRange(Math.min(a,i),Math.max(a,i),i<a?'backward':'forward');marco();
  }
  function palabra(i){
    const v=campo.value,es=ch=>/[\p{L}\p{N}]/u.test(ch||'');let a=i,b=i;
    if(!es(v[a])&&es(v[a-1]))a--,b--;
    while(a>0&&es(v[a-1]))a--;while(b<v.length&&es(v[b]))b++;
    campo.setSelectionRange(a,Math.max(a,b));
  }
  campo.addEventListener('input',()=>{
    const o=capaEn(escrito?.id);if(!o)return;
    if(!escrito.tomado){checkpoint();escrito.tomado=true;}
    if(o.tipo){o.texto=campo.value;}
    else{
      const v=campo.value;
      if(v.includes('\n')){o.text=v;o.renglones=true;}   // (Intro: renglones propios, como se escribieron)
      else{
        o.text=v;delete o.renglones;
        if(o.role==='title'){   // (en el título, la fecha, la hora y el lugar se van a su sitio, como siempre)
          const d=doc(),leido=Entrada.read(o.text);
          if(leido.date||leido.time){o.text=leido.title;
            for(const role of ['date','time','place'])if(leido[role]){let x=d.objects.find(v=>v.role===role);if(!x){x=D.layers(v).find(v=>v.role===role);d.objects.push(x);}x.text=leido[role];}
          }
        }
      }
    }
    editorDirty=true;saved();info();
  });
  campo.addEventListener('keydown',e=>{
    if(e.key==='Escape'||(e.key==='Enter'&&(e.metaKey||e.ctrlKey))){e.preventDefault();termina();}
    e.stopPropagation();
  });
  for(const ev of ['select','keyup'])campo.addEventListener(ev,()=>{if(escrito)marco();});
  document.addEventListener('selectionchange',()=>{if(escrito&&document.activeElement===campo)marco();});
  campo.addEventListener('blur',()=>{setTimeout(()=>{if(writing&&document.activeElement!==campo&&!document.activeElement?.closest?.('#rail'))termina();},0);});
  // Terminar de escribir. Un texto libre que quedó vacío se va (y, si era nuevo, sin dejar paso en el deshacer).
  function termina(){
    if(!writing)return;
    const e=escrito,o=capaEn(e?.id);
    writing=false;escrito=null;Lienzo.escribiendo=null;document.body.classList.remove('escribiendo');pideFoco=false;
    if(document.activeElement===campo)campo.blur();
    if(panel==='write')panel='';
    if(o?.tipo==='texto'&&!String(o.texto||'').trim()){
      if(e.nueva){state=previous.pop()||state;updateUndo();}
      else doc().objects=doc().objects.filter(x=>x!==o);
      selected=null;saved();
    }
    corrido=0;stage.style.transform='';
    info();drawRail();editorDirty=true;
  }
  // ── LA HERRAMIENTA DE UN MÓDULO (PINCEL…): mientras la tenga, los punteros del lienzo son suyos ───────────────
  function tomaGestos(m){toma=m||null;g=null;partes=null;viva=null;if(writing)termina();document.body.classList.toggle('herramienta',!!toma);editorDirty=true;}
  function sueltaGestos(){toma=null;viva=null;document.body.classList.remove('herramienta');editorDirty=true;}
  // Todo a cero (deshacer, salir del editor): sin gesto, sin escribir, sin partes.
  function reinicia(){
    if(writing){writing=false;escrito=null;Lienzo.escribiendo=null;document.body.classList.remove('escribiendo');if(document.activeElement===campo)campo.blur();}
    g=null;partes=null;listas=null;viva=null;puntos.clear();bote.hidden=true;ultimoToque=null;corrido=0;stage.style.transform='';
  }
  return {pinta,marco,escribe,termina,textoNuevo,tomaGestos,sueltaGestos,tomado:()=>!!toma,reinicia,enGesto:()=>!!g&&!g.hecho,
    pintor:f=>{pintor=typeof f==='function'?f:null;},   // (pintor(art, t) → true si pintó él la pieza: video.js)
    aPunto:aModulo,estado:()=>({gesto:g?{...g,hits:undefined}:null,partes:!!partes,escribiendo:escrito?.id||null,toma:!!toma,prep:+medida.prep.toFixed(1),alistar:+medida.alistar.toFixed(1),listas:!!listas,corrido})};
})();
