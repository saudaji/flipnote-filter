'use strict';
// ESTAMPILLAS dentro de ESTUDIO (prototipo «ESTUDIO único»). Una capa más, tipo `estampilla`, que se mueve, escala y
// gira como cualquiera. La dibuja el motor de la casa: la ETIQUETA (../etiqueta.js) sobre el sello de PRENSA
// (../stamp.js, FlipSello: papel viejo, tinta gastada, dentado y matasellos). Esos dos guiones pesan ~186 KB: se
// cargan solo cuando hacen falta (al abrir la categoría ESTAMPILLAS de PEGATINA, o al dibujar una pieza que ya trae
// una estampilla).
//   · la capa guarda sus ajustes de ETIQUETA en `e` (plantilla, paleta, papel, desgaste, matasellos, formato, borde,
//     sus textos y su semilla); sin foto impresa dentro (eso queda para la construcción).
//   · la categoría ESTAMPILLAS de la hoja PEGATINA: las 7 plantillas del laboratorio con su miniatura real y MIS
//     ESTAMPILLAS, que LEE (sin tocarla) la colección del laboratorio: localStorage['flip.estampillas.coleccion'].
//   · sus pestañas en la banda: PLANTILLA · COLOR (franjas) · PAPEL · FORMA · MOVER · MÁS, todas con miniatura.
const Estampillas=(()=>{
  const aqui=(document.currentScript&&document.currentScript.src)||location.href;
  const PLANTILLAS=[['DIAGONAL','DIAGONAL'],['CURVA','CURVA'],['ESCALON','ESCALÓN'],['SOL','SOL'],['HORIZONTE','HORIZONTE'],['ESPACIO','ESPACIO'],['PRISMA','PRISMA']];
  const PALETAS=[['ARCOIRIS','ARCOÍRIS'],['ATARDECER','OCASO'],['MAR','MAR'],['NEON','NEÓN'],['OTONO','OTOÑO']];
  const NOMBRES=['Flipcolor','Nocturna','Solaria','Marea','Valle','Aurora','Cosmos'];
  // (las mismas parejas plantilla → franjas con que el laboratorio siembra sus estampillas)
  const FRANJAS={DIAGONAL:'ARCOIRIS',CURVA:'ATARDECER',ESCALON:'OTONO',SOL:'MAR',HORIZONTE:'ARCOIRIS',ESPACIO:'NEON',PRISMA:'ATARDECER'};
  const ASPECTO={VERTICAL:.6,CUADRADO:.93,HORIZONTAL:1.62};
  // ── EL MOTOR, a demanda ────────────────────────────────────────────────────────────────────────────────────────
  let pedido=null;
  const listo=()=>typeof FlipSello!=='undefined'&&!!window.flipEtiqueta;
  function guion(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=new URL(src,aqui).href;s.onload=ok;s.onerror=()=>no(new Error(src));document.head.append(s);});}
  function motor(){
    if(listo())return Promise.resolve();
    return pedido||(pedido=(typeof FlipSello!=='undefined'?Promise.resolve():guion('../stamp.js')).then(()=>window.flipEtiqueta?null:guion('../etiqueta.js')).catch(err=>{pedido=null;throw err;}));
  }
  // ── LOS AJUSTES DE UNA ESTAMPILLA ──────────────────────────────────────────────────────────────────────────────
  function base(e={}){
    const plantilla=PLANTILLAS.some(p=>p[0]===e.plantilla)?e.plantilla:'DIAGONAL';
    return {plantilla,paleta:FRANJAS[plantilla],formato:'VERTICAL',papel:'CREMA',borde:'DIENTES',matasellos:'SI',desgaste:65,
      nombre:NOMBRES[PLANTILLAS.findIndex(p=>p[0]===plantilla)],seed:(Math.random()*0x7fffffff)>>>0,...e,foto:'NO',mesa:'IMAGEN',impresion:'TINTAS'};
  }
  // (lo que entiende el motor: lo que falte, de fábrica)
  const params=e=>window.flipEtiqueta.clamp({...e,foto:'NO',mesa:'IMAGEN'});
  // La medida en unidades de la pieza (u: 1/1000 del lado corto): el papel y un margen para el dentado y la sombra.
  function geo(e){
    const a=ASPECTO[e?.formato]||.6,largo=a>1?600:a>.9?470:560,w=a>=1?largo:largo*a,h=a>=1?largo/a:largo,m=Math.min(w,h)*.08;
    return {w,h,m,W:w+2*m,H:h+2*m};
  }
  // ── DIBUJAR ────────────────────────────────────────────────────────────────────────────────────────────────────
  // La estampilla se arma una vez por ajustes y por resolución (escalón de 2) y se guarda (pocas: cada una es grande).
  const hechas=new Map();
  function lienzoDe(e,res){
    const p=params(e),k=JSON.stringify(p)+'|'+res;let x=hechas.get(k);
    if(x){x.at=performance.now();return x.c;}
    const g=geo(e),W=Math.max(8,Math.round(g.W*res)),H=Math.max(8,Math.round(g.H*res)),c=document.createElement('canvas');c.width=W;c.height=H;
    const rect={x:Math.round(g.m*res),y:Math.round(g.m*res),w:Math.round(g.w*res),h:Math.round(g.h*res)};
    const item=window.flipEtiqueta.build(W,H,p,rect);FlipSello.compose(c.getContext('2d'),item,W,H);
    for(const t of [item.over,item.patina]){t.width=0;t.height=0;}
    hechas.set(k,{c,at:performance.now()});
    if(hechas.size>8){const viejo=[...hechas].sort((a,b)=>a[1].at-b[1].at)[0];viejo[1].c.width=0;hechas.delete(viejo[0]);}
    return c;
  }
  const escalon=ppu=>Math.max(.25,Math.min(2,2**Math.ceil(Math.log2(Math.max(.01,ppu)))));
  function dibuja(ctx,o,t,en){
    const g=geo(o.e);
    if(!listo()){
      motor().then(()=>{try{Lienzo.api?.repinta?.();}catch(_){}},()=>{});
      if(en.vista){ctx.save();ctx.strokeStyle='rgba(140,140,140,.7)';ctx.setLineDash([14,10]);ctx.lineWidth=4;ctx.strokeRect(-g.w/2,-g.h/2,g.w,g.h);ctx.restore();}
      return;
    }
    const tr=ctx.getTransform(),c=lienzoDe(o.e,escalon(Math.hypot(tr.a,tr.b)));
    ctx.imageSmoothingEnabled=true;ctx.drawImage(c,-g.W/2,-g.H/2,g.W,g.H);
  }
  Lienzo.registra('estampilla',{nombre:'ESTAMPILLA',crea:o=>({e:base(o.e||{})}),caja:o=>{const g=geo(o.e);return {w:g.W,h:g.H};},dibuja});
  // Una ficha: la estampilla con esos ajustes, entera, sobre la mesa de la pieza. Sin motor aún: lo pide (la ficha se
  // vuelve a pintar al llegar).
  function ficha(c,e,fondo){
    const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.fillStyle=fondo||'#171b12';g.fillRect(0,0,c.width,c.height);
    if(!listo()){g.strokeStyle='rgba(243,238,221,.4)';g.setLineDash([4,4]);g.lineWidth=2;const q=geo(e),k=Math.min(c.width/q.W,c.height/q.H)*.9;g.strokeRect(c.width/2-q.w*k/2,c.height/2-q.h*k/2,q.w*k,q.h*k);return motor();}
    const q=geo(e),k=Math.min(c.width/q.W,c.height/q.H)*.98,rect={x:Math.round(c.width/2-q.w*k/2),y:Math.round(c.height/2-q.h*k/2),w:Math.round(q.w*k),h:Math.round(q.h*k)};
    const item=window.flipEtiqueta.build(c.width,c.height,params(e),rect);FlipSello.compose(g,item,c.width,c.height);
    for(const t of [item.over,item.patina]){t.width=0;t.height=0;}
    return null;
  }
  // ── SUS PESTAÑAS EN LA BANDA (A: las piezas de banda.js) ──────────────────────────────────────────────────────
  function pestanas(o,A){
    const fondo=()=>Dibujo.paletteOf(state.doc)[1];
    const spec=(clave,titulo,ops,{actual=null,pulsada=null,cambio})=>()=>{
      const sello=JSON.stringify(o.e)+fondo();
      return {clave:'est-'+clave,prop:'est-'+clave,titulo,opciones:ops,actual:actual?actual():null,pulsada,repite:!actual,
        aplica:id=>{Object.assign(o.e,cambio(id));},
        sello:id=>'S|'+clave+'|'+id+'|'+sello,
        pinta:id=>c=>ficha(c,{...o.e,...cambio(id)},fondo())};
    };
    const DESGASTE=[['0','NUEVA'],['65','GASTADA'],['100','VIEJA']];
    return [
      {id:'plantilla',nombre:'PLANTILLA',icono:'plantilla',spec:spec('plantilla','PLANTILLA',PLANTILLAS.map(([id,nombre])=>({id,nombre})),{actual:()=>o.e.plantilla,cambio:id=>({plantilla:id})})},
      {id:'franjas',nombre:'COLOR',icono:'paleta',spec:spec('franjas','COLOR DE LAS FRANJAS',PALETAS.map(([id,nombre])=>({id,nombre})),{actual:()=>o.e.paleta,cambio:id=>({paleta:id,colores:null})})},
      {id:'papel',nombre:'PAPEL',icono:'papel',spec:spec('papel','PAPEL',[{id:'p:CREMA',nombre:'CREMA'},{id:'p:NEGRO',nombre:'NEGRO'},...DESGASTE.map(([v,n])=>({id:'d:'+v,nombre:n})),{id:'m',nombre:o.e.matasellos==='SI'?'SIN MATASELLOS':'CON MATASELLOS'}],
        {pulsada:id=>id==='p:'+o.e.papel||id==='d:'+(o.e.desgaste<33?'0':o.e.desgaste<83?'65':'100'),
         cambio:id=>id==='m'?{matasellos:o.e.matasellos==='SI'?'NO':'SI'}:id[0]==='p'?{papel:id.slice(2)}:{desgaste:+id.slice(2)}})},
      {id:'forma',nombre:'FORMA',icono:'figura',spec:spec('forma','FORMA',[{id:'f:VERTICAL',nombre:'VERTICAL'},{id:'f:CUADRADO',nombre:'CUADRADA'},{id:'f:HORIZONTAL',nombre:'HORIZONTAL'},{id:'b:DIENTES',nombre:'DENTADO'},{id:'b:RECTO',nombre:'RECTO'}],
        {pulsada:id=>id==='f:'+o.e.formato||id==='b:'+o.e.borde,cambio:id=>id[0]==='f'?{formato:id.slice(2)}:{borde:id.slice(2)}})},
      {id:'mover',nombre:'MOVER',icono:'mover',spec:()=>{
        const ops=Dibujo.movsCapa.map(([id,n])=>({id,nombre:n})),actual=o.mov||'quieto',s=A.firma(o);
        return {clave:'mover',prop:'mov',titulo:'MOVIMIENTO',opciones:ops,actual,aplica:id=>{if(id==='quieto')delete o.mov;else o.mov=id;},sello:id=>'M|'+id+'|'+s,
          vivo:id=>id===actual&&id!=='quieto',pinta:id=>{const vivo=id===actual&&id!=='quieto';return (c,t,ms)=>{Fichas.capa(c,o,{mov:id==='quieto'?undefined:id},vivo?((ms/1000)/Dibujo.LAZO)%1:.3);if(!vivo)Fichas.signoMov(c,id,'#f3eedd');};}};
      }},
    ];
  }
  // ── LA CATEGORÍA ESTAMPILLAS DE LA HOJA PEGATINA ───────────────────────────────────────────────────────────────
  function coleccion(){
    try{const v=JSON.parse(localStorage.getItem('flip.estampillas.coleccion')||'[]');return Array.isArray(v)?v:[];}catch(_){return [];}
  }
  function deDiseno(item){
    const d=item?.design,st=d&&Array.isArray(d.stamps)?d.stamps[Math.max(0,Math.min(d.stamps.length-1,d.sel|0))]:null;
    return st&&typeof st==='object'?{...st}:null;
  }
  const dpr=()=>Math.min(2,devicePixelRatio||1);
  function boton(el,llave,e,nombre,coloca){
    const b=document.createElement('button');b.type='button';b.className='bj-mini';b.setAttribute('aria-label','Estampilla '+nombre);b.title=nombre;
    const c=Fichas.lienzo('est-cat:'+llave,Math.round(84*dpr()),Math.round(80*dpr())),s=document.createElement('span');s.textContent=nombre;b.append(c,s);
    const fondo=Dibujo.paletteOf(state.doc)[1];
    Fichas.pide(c,'EC|'+JSON.stringify(e)+fondo,c2=>ficha(c2,e,fondo));
    b.onclick=coloca;el.append(b);return b;
  }
  function poner(e,cierra){
    const capa=Lienzo.crea('estampilla',{e:base(e)});
    cierra();Lienzo.api.agrega(capa);
  }
  function icono(cv){   // (la pestaña: una estampilla dibujada a mano, sin pedir el motor)
    const g=cv.getContext('2d'),w=cv.width,h=cv.height,sw=w*.46,sh=h*.74,x=(w-sw)/2,y=(h-sh)/2,r=Math.max(1.6,w*.028);
    g.clearRect(0,0,w,h);g.fillStyle='#ece0c7';g.fillRect(x,y,sw,sh);
    const fr=['#2c5ca6','#2e8e4a','#eebb2e','#e45e26','#c41e40'];g.save();g.beginPath();g.rect(x+sw*.12,y+sh*.1,sw*.76,sh*.6);g.clip();
    fr.forEach((c,i)=>{g.fillStyle=c;g.beginPath();g.moveTo(x+sw*(1.1-i*.22),y);g.lineTo(x+sw*(1.32-i*.22),y);g.lineTo(x+sw*(.3-i*.22),y+sh);g.lineTo(x+sw*(.08-i*.22),y+sh);g.fill();});g.restore();
    g.globalCompositeOperation='destination-out';
    for(let u=x;u<=x+sw+.1;u+=sw/6){g.beginPath();g.arc(u,y,r,0,7);g.arc(u,y+sh,r,0,7);g.fill();}
    for(let v=y;v<=y+sh+.1;v+=sh/9){g.beginPath();g.arc(x,v,r,0,7);g.arc(x+sw,v,r,0,7);g.fill();}
    g.globalCompositeOperation='source-over';
  }
  Lienzo.bandeja()?.registraCategoria?.({id:'estampillas',nombre:'ESTAMPILLAS',icono,
    llena(cuerpo,{fila,cierra,reciente}){
      const el=fila('PLANTILLAS');
      for(const [id,nombre] of PLANTILLAS){const e=base({plantilla:id,seed:0x51ed270b});boton(el,'p:'+id,e,nombre,()=>{reciente({id:'p:'+id,nombre});poner({plantilla:id},cierra);});}
      const mias=coleccion(),el2=fila('MIS ESTAMPILLAS');
      if(!mias.length){const n=document.createElement('p');n.className='bj-nota';n.textContent='Las que guardes en el laboratorio aparecen aquí.';el2.append(n);}
      for(const m of mias.slice().reverse()){const e=deDiseno(m);if(!e)continue;const nombre=String(m.nombre||e.nombre||'MÍA').toLocaleUpperCase('es').slice(0,18);
        boton(el2,'m:'+m.id,base(e),nombre,()=>{reciente({id:'m:'+m.id,nombre});poner(e,cierra);});}
    },
    reciente(el,r,s,cierra){
      if(r.id.startsWith('p:')){const id=r.id.slice(2);boton(el,'p:'+id,base({plantilla:id,seed:0x51ed270b}),r.nombre,()=>poner({plantilla:id},cierra));return;}
      const m=coleccion().find(x=>'m:'+x.id===r.id),e=m&&deDiseno(m);if(e)boton(el,r.id,base(e),r.nombre,()=>poner(e,cierra));
    }});
  return {motor,listo,pestanas,ficha,geo,base};
})();
