'use strict';
// ESTAMPILLAS dentro de ESTUDIO. Una capa más, tipo `estampilla`, que se mueve, escala y gira como cualquiera, y que
// hace todo lo que hace el laboratorio de ESTAMPILLAS (menos la cámara en vivo y el video, que se quedan en CÁMARA ›
// PRINT). La dibuja el motor de la casa: la ETIQUETA (../etiqueta.js) sobre el sello de PRENSA (../stamp.js,
// FlipSello: papel viejo, tinta gastada, dentado y matasellos); la foto se imprime en las tintas de la estampilla con
// ../estampilla.js (gráfica; sin ella, el procesador a menos resolución). Los tres se cargan solo cuando hacen falta.
//
// LA CAPA (formato del documento; lo del prototipo no cambia, todo lo demás se añade):
//   e        los ajustes de ETIQUETA de la estampilla (la primera del pliego): plantilla, paleta, colores, formato,
//            papel, borde, matasellos, desgaste, los siete textos, semilla, foto (SI|NO), ventana (AUTO|RECUADRO|
//            FONDO|DISCO), impresion, mesa y, nuevo, `fotoId`: su foto en flip-estudio2/fotos (el proyecto la conserva)
//   pliego   (nuevo) '2' | '3' | '4' | 'HOJA' (seis con el dentado común); sin él, una sola
//   mas      (nuevo) las otras estampillas del pliego, con los mismos ajustes que `e` (hasta cinco; las que sobran al
//            achicar el pliego se guardan, como en el laboratorio)
//   sel      (nuevo) cuál del pliego se edita (sin él, la primera)
//   Un diseño del laboratorio ({pliego, sel, stamps}) es [e, ...mas] con su pliego y su sel.
//
// SUS PESTAÑAS (banda.js): PLANTILLA · TEXTOS · COLOR · IMAGEN · PAPEL, y en MÁS: PLIEGO · FORMA · MOVER · GUARDAR.
// Cada opción se enseña dibujada con su resultado. Doble toque sobre la estampilla: sus textos, con el teclado en el
// que se tocó. En un pliego, tocar una estampilla la elige; en ORDEN se arrastra una sobre otra para cambiarlas.
// GUARDAR: en MIS ESTAMPILLAS (la colección del laboratorio, solo se le añade) y USAR EN CÁMARA (PRINT · TUYA).
// Estampilla.entra(diseño) pone un diseño del laboratorio en el proyecto abierto.
const Estampillas=(()=>{
  const aqui=(document.currentScript&&document.currentScript.src)||location.href;
  const PLANTILLAS=[['DIAGONAL','DIAGONAL'],['CURVA','CURVA'],['ESCALON','ESCALÓN'],['SOL','SOL'],['HORIZONTE','HORIZONTE'],['ESPACIO','ESPACIO'],['PRISMA','PRISMA']];
  const PALETAS=[['ARCOIRIS','ARCOÍRIS'],['ATARDECER','OCASO'],['MAR','MAR'],['NEON','NEÓN'],['OTONO','OTOÑO']];
  const NOMBRES=['Flipcolor','Nocturna','Solaria','Marea','Valle','Aurora','Cosmos'];
  // (las mismas parejas plantilla → franjas con que el laboratorio siembra sus estampillas)
  const FRANJAS={DIAGONAL:'ARCOIRIS',CURVA:'ATARDECER',ESCALON:'OTONO',SOL:'MAR',HORIZONTE:'ARCOIRIS',ESPACIO:'NEON',PRISMA:'ATARDECER'};
  const ASPECTO={VERTICAL:.6,CUADRADO:.93,HORIZONTAL:1.62};
  const PLIEGOS=[['1','UNA'],['2','DOS'],['3','TRES'],['4','CUATRO'],['HOJA','HOJA DE SEIS']];
  const IMAGEN=[['RECUADRO','RECUADRO'],['FONDO','DE FONDO'],['DISCO','DENTRO'],['NO','SIN IMAGEN']];
  const TEXTOS=[['nombre','NOMBRE',18,1],['numero','NÚMERO',10,1],['valor','VALOR',6,1],['anio','AÑO',6,1],['arriba','ARRIBA',26,4],['renglones','RENGLONES',26,4],['lema','LEMA',22,3]];
  // (los juegos de franjas y los textos de fábrica de etiqueta.js, para dibujar sin pedir el motor)
  const COLORES={ARCOIRIS:['#2c5ca6','#2e8e4a','#eebb2e','#e45e26','#c41e40'],ATARDECER:['#f6c432','#f08024','#de3e2e','#b82068'],
    MAR:['#52ced6','#2498cc','#1e60ac','#183a78'],NEON:['#f046aa','#b840ce','#7c38c0','#4e30a0'],OTONO:['#f0b634','#e27828','#c43e2a','#7e242c']};
  const FABRICA={nombre:'Flipcolor',numero:'T-120',valor:'27c',arriba:'CINTA DE VIDEO\nGRADO SUPERIOR\nBAJO RUIDO\nCOLOR BRILLANTE',
    renglones:'ALTA FIDELIDAD\nSONIDO ESTÉREO\n2-4-6 HORAS\nTRES VELOCIDADES',lema:'MÁS COLOR\nPARA TUS\nRECUERDOS'};
  // (las de un pliego nuevo, como el laboratorio: otra plantilla, otras franjas, otro nombre y número)
  const LAB_NOMBRES=['Flipcolor','Nocturna','Solaria','Marea','Valle','Aurora','Cosmos','Prisma'];
  const LAB_NUMEROS=['T-120','E-180','V-240','T-60','E-120','T-90','V-180','T-30'];
  const COLE='flip.estampillas.coleccion',CAMARA='flip.estampillas.camara',ENTRA_CAMARA='flip.camara.entra';
  const MUESTRA='~muestra';   // (la foto de muestra de las fichas de IMAGEN, cuando la estampilla aún no lleva foto)
  const dpr=()=>Math.min(2,devicePixelRatio||1);
  const repinta=()=>{try{Lienzo.api?.repinta?.();}catch(_){}};
  const cuenta={hechas:0,enVista:0,salidas:[],aviso:''};   // (lo que miden las pruebas)

  // ── EL MOTOR, a demanda ────────────────────────────────────────────────────────────────────────────────────────
  let pedido=null,pedidoTintas=null;
  const listo=()=>typeof FlipSello!=='undefined'&&!!window.flipEtiqueta;
  const conTintas=()=>listo()&&!!window.flipEstampilla;
  function guion(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=new URL(src,aqui).href;s.onload=ok;s.onerror=()=>no(new Error(src));document.head.append(s);});}
  function motor(){
    if(listo())return Promise.resolve();
    return pedido||(pedido=(typeof FlipSello!=='undefined'?Promise.resolve():guion('../stamp.js')).then(()=>window.flipEtiqueta?null:guion('../etiqueta.js')).catch(err=>{pedido=null;throw err;}));
  }
  // La imprenta de la foto (../estampilla.js): solo cuando una estampilla lleva foto.
  function tintas(){
    if(conTintas())return Promise.resolve();
    return pedidoTintas||(pedidoTintas=motor().then(()=>window.flipEstampilla?null:guion('../estampilla.js')).catch(err=>{pedidoTintas=null;throw err;}));
  }
  // Sin gráfica, estampilla.js imprime por el procesador (las mismas tintas, a menos resolución): se dice una vez.
  function avisaSinGrafica(){
    if(cuenta.aviso)return;
    let st=null;try{st=window.flipEstampilla?.state?.();}catch(_){}
    if(st&&st.failed){cuenta.aviso='sin-grafica';try{status('NO SE PUDO USAR LA GRÁFICA · LA FOTO VA EN TINTAS APROXIMADAS');}catch(_){}}
  }

  // ── EL NÚCLEO DEL DIBUJO: sin nada de la página (lo usa también el taller de fichas, en otro hilo) ─────────────────
  // Dónde va cada estampilla y cómo se pinta la capa entera; las fotos las da `fuera.fotoDe(ajustes)`.
  function nucleo(fuera){
    const ASPECTO={VERTICAL:.6,CUADRADO:.93,HORIZONTAL:1.62};
    const cuantas=o=>o?.pliego==='HOJA'?6:Math.max(1,Math.min(4,(+o?.pliego)|0||1));
    const stampsDe=o=>[o.e,...(Array.isArray(o.mas)?o.mas:[])].filter(s=>s&&typeof s==='object');
    // (las que se ven; en la HOJA, todas del formato de la primera: van pegadas)
    function enUso(o){const l=stampsDe(o).slice(0,cuantas(o)),f=o.pliego==='HOJA'?l[0]?.formato:null;return f?l.map(s=>s.formato===f?s:{...s,formato:f}):l;}
    // ── DÓNDE VA CADA ESTAMPILLA (en unidades de la pieza: u = 1/1000 del lado corto) ────────────────────────────────
    function medida(f){const a=ASPECTO[f]||.6,largo=a>1?600:a>.9?470:560;return {w:a>=1?largo:largo*a,h:a>=1?largo/a:largo,a};}
    // Una sola: el papel y un margen para el dentado y la sombra (como en el prototipo).
    function geo(e){const s=medida(e?.formato),m=Math.min(s.w,s.h)*.08;return {w:s.w,h:s.h,m,W:s.w+2*m,H:s.h+2*m};}
    // El pliego: en fila (en columna si son apaisadas), cuatro en cuadro, tres con la apaisada abajo a lo ancho, y la HOJA
    // de seis pegadas (tres por dos; dos por tres si son apaisadas). El lado mayor, a lo más 760 u.
    function plano(o){
      const st=enUso(o),n=st.length;
      if(n<=1){const g=geo(st[0]);return {W:g.W,H:g.H,m:g.m,rects:[{x:g.m,y:g.m,w:g.w,h:g.h}],hoja:null};}
      let rects,hoja=null;
      if(o.pliego==='HOJA'){
        const s=medida(st[0].formato),cols=s.a<=1.2?3:2,filas=6/cols;rects=[];
        for(let r=0;r<filas;r++)for(let c=0;c<cols;c++)rects.push({x:c*s.w,y:r*s.h,w:s.w,h:s.h});
        hoja={x:0,y:0,w:cols*s.w,h:filas*s.h,cols,filas};
      }else{
        const S=st.map(p=>medida(p.formato)),gap=.08*Math.min(S[0].w,S[0].h),hz=p=>p.formato==='HORIZONTAL';
        const fit=(c,s)=>{let w=c.w,h=w/s.a;if(h>c.h){h=c.h;w=h*s.a;}return {x:c.x+(c.w-w)/2,y:c.y+(c.h-h)/2,w,h};};
        if(n===3&&hz(st[2])&&!hz(st[0])&&!hz(st[1])){
          const wt=Math.max(S[0].w,S[1].w),h1=wt/Math.min(S[0].a,S[1].a),wb=2*wt+gap,h2=wb/S[2].a;
          rects=[fit({x:0,y:0,w:wt,h:h1},S[0]),fit({x:wt+gap,y:0,w:wt,h:h1},S[1]),fit({x:0,y:h1+gap,w:wb,h:h2},S[2])];
        }else if(n===4){
          const cw=Math.max(...S.map(s=>s.w)),ch=Math.max(...S.map(s=>s.h));
          rects=S.map((s,i)=>fit({x:(i%2)*(cw+gap),y:((i/2)|0)*(ch+gap),w:cw,h:ch},s));
        }else if(S[0].a<=1.2){const ch=Math.max(...S.map(s=>s.h));let x=0;rects=S.map(s=>{const r=fit({x,y:0,w:s.w,h:ch},s);x+=s.w+gap;return r;});}
        else{const cw=Math.max(...S.map(s=>s.w));let y=0;rects=S.map(s=>{const r=fit({x:0,y,w:cw,h:s.h},s);y+=s.h+gap;return r;});}
      }
      const x0=Math.min(...rects.map(r=>r.x)),y0=Math.min(...rects.map(r=>r.y)),x1=Math.max(...rects.map(r=>r.x+r.w)),y1=Math.max(...rects.map(r=>r.y+r.h));
      const k=Math.min(1,760/Math.max(x1-x0,y1-y0)),R=rects.map(r=>({x:(r.x-x0)*k,y:(r.y-y0)*k,w:r.w*k,h:r.h*k})),m=.08*Math.min(R[0].w,R[0].h);
      for(const r of R){r.x+=m;r.y+=m;}
      if(hoja)hoja={...hoja,x:m,y:m,w:hoja.w*k,h:hoja.h*k};
      return {W:(x1-x0)*k+2*m,H:(y1-y0)*k+2*m,m,rects:R,hoja};
    }
    let muestra=null;
    function imagenMuestra(){   // (un paisaje dibujado: cielo, sol, montes; para ver dónde va la foto antes de tenerla)
      if(muestra)return muestra;
      const c=document.createElement('canvas');c.width=320;c.height=240;const g=c.getContext('2d');
      const cielo=g.createLinearGradient(0,0,0,240);cielo.addColorStop(0,'#5d93d6');cielo.addColorStop(.55,'#f3d9a4');cielo.addColorStop(1,'#e9a35d');
      g.fillStyle=cielo;g.fillRect(0,0,320,240);g.fillStyle='#fff3c4';g.beginPath();g.arc(214,92,34,0,7);g.fill();
      g.fillStyle='#55603e';g.beginPath();g.moveTo(0,170);g.lineTo(70,112);g.lineTo(128,160);g.lineTo(196,98);g.lineTo(320,176);g.lineTo(320,240);g.lineTo(0,240);g.fill();
      g.fillStyle='#232a1c';g.beginPath();g.moveTo(0,210);g.quadraticCurveTo(110,170,190,206);g.quadraticCurveTo(260,236,320,204);g.lineTo(320,240);g.lineTo(0,240);g.fill();
      return muestra=c;
    }
    // Lo que entiende el motor: lo que falte, de fábrica; sin foto lista, sin foto (el papel entero).
    const pintaParams=(e,im)=>window.flipEtiqueta.clamp({...e,mesa:'IMAGEN',impresion:'TINTAS',foto:e.foto==='SI'&&im?'SI':'NO'});
    // ── DIBUJAR ────────────────────────────────────────────────────────────────────────────────────────────────────
    // La capa entera a `res` px por unidad, con su esquina de arriba en (x0, y0) de g.
    function pintaEn(g,o,res,x0=0,y0=0){
      const P=plano(o),st=enUso(o),E=window.flipEtiqueta;
      const W=Math.max(8,Math.round(P.W*res)),H=Math.max(8,Math.round(P.H*res));
      g.save();g.translate(x0,y0);
      try{
        if(st.length<=1){   // (una sola: como el prototipo, más la foto impresa bajo lo impreso)
          const e=st[0],im=fotoDe(e),p=pintaParams(e,im),R=P.rects[0];
          const rect={x:Math.round(R.x*res),y:Math.round(R.y*res),w:Math.round(R.w*res),h:Math.round(R.h*res)};
          const item=E.build(W,H,p,rect);
          if(im&&item.window){g.save();g.clip(item.shape.path);window.flipEstampilla.printLabel(g,im,p,item.window,false,false);g.restore();avisaSinGrafica();}
          FlipSello.compose(g,item,W,H);
          for(const t of [item.over,item.patina]){t.width=0;t.height=0;}
          return;
        }
        const R=P.rects.map(r=>({x:r.x*res,y:r.y*res,w:r.w*res,h:r.h*res})),ims=st.map(fotoDe);
        const lote=ims.filter(Boolean).length>1&&window.flipEstampilla?.lote;
        if(lote)window.flipEstampilla.lote(true);
        try{
          if(P.hoja){
            // la hoja: el papel común con su dentado por fuera, encima las estampillas sin dentado propio y, entre una y
            // otra, las líneas de agujeros al paso del dentado de fuera (agujeros de verdad: se ve lo de abajo)
            const S={x:P.hoja.x*res,y:P.hoja.y*res,w:P.hoja.w*res,h:P.hoja.h*res},R0=R[0],u=Math.min(R0.w,R0.h)/100,seed=st[0].seed>>>0,wear=(Number.isFinite(st[0].desgaste)?st[0].desgaste:65)/100;
            const hoja=FlipSello.build(W,H,S,{seed,u,wear,age:.22+.78*wear,perf:true,mesa:'clear',paper:[236,224,199],edge:true});
            g.drawImage(hoja.over,0,0,W,H);
            R.forEach((r,i)=>E.drawStamp(g,ims[i],pintaParams(st[i],ims[i]),r,{perf:false,mesa:'none',edge:false},false,false));
            g.globalCompositeOperation='multiply';g.drawImage(hoja.patina,0,0,W,H);
            const goal=5.6*u,nw=Math.max(3,Math.round(S.w/goal)),nh=Math.max(3,Math.round(S.h/goal)),sx=S.w/nw,sy=S.h/nh,rad=Math.min(sx,sy)*.31;
            g.globalCompositeOperation='destination-out';g.beginPath();
            for(let c=1;c<P.hoja.cols;c++){const x=S.x+c*R0.w;for(let k=0;k<=nh;k++){g.moveTo(x+rad,S.y+k*sy);g.arc(x,S.y+k*sy,rad,0,Math.PI*2);}}
            for(let r=1;r<P.hoja.filas;r++){const y=S.y+r*R0.h;for(let k=0;k<=nw;k++){g.moveTo(S.x+k*sx+rad,y);g.arc(S.x+k*sx,y,rad,0,Math.PI*2);}}
            g.fill();g.globalCompositeOperation='source-over';
            for(const t of [hoja.over,hoja.patina]){t.width=0;t.height=0;}
          }else R.forEach((r,i)=>E.drawStamp(g,ims[i],pintaParams(st[i],ims[i]),r,null,false,false));
          if(ims.some(Boolean))avisaSinGrafica();
        }finally{if(lote)window.flipEstampilla.lote(false);}
      }finally{g.restore();}
    }
    const fotoDe=e=>fuera.fotoDe(e),avisaSinGrafica=()=>fuera.aviso?.();
    return {cuantas,stampsDe,enUso,medida,geo,plano,pintaParams,pintaEn,imagenMuestra};
  }
  const {cuantas,stampsDe,enUso,medida,geo,plano,pintaParams,pintaEn,imagenMuestra}=nucleo({fotoDe:e=>fotoDe(e),aviso:()=>avisaSinGrafica()});

  // ── LOS AJUSTES DE UNA ESTAMPILLA Y DE SU PLIEGO ───────────────────────────────────────────────────────────────
  const anio=()=>String(new Date().getFullYear());
  function base(e={}){
    const plantilla=PLANTILLAS.some(p=>p[0]===e.plantilla)?e.plantilla:'DIAGONAL';
    return {plantilla,paleta:FRANJAS[plantilla],formato:'VERTICAL',papel:'CREMA',borde:'DIENTES',matasellos:'SI',desgaste:65,
      nombre:NOMBRES[PLANTILLAS.findIndex(p=>p[0]===plantilla)],numero:FABRICA.numero,valor:FABRICA.valor,anio:anio(),
      arriba:FABRICA.arriba,renglones:FABRICA.renglones,lema:FABRICA.lema,foto:'SI',ventana:'AUTO',
      seed:(Math.random()*0x7fffffff)>>>0,...e,mesa:'IMAGEN',impresion:'TINTAS'};
  }
  // La i-ésima de un pliego nuevo (como stampOf del laboratorio); con la foto y el formato de la que se editaba.
  function nueva(i,desde){
    const e=base({plantilla:PLANTILLAS[[0,1,3,2,5,4,6][i%7]][0],paleta:PALETAS[[0,1,2,4,0,1,3][i%7]][0],nombre:LAB_NOMBRES[i%8],numero:LAB_NUMEROS[i%8],
      seed:(0x51ed270b+i*0x9e3779b1)>>>0,formato:desde?.formato||'VERTICAL',...(i%4===1?{papel:'NEGRO'}:{})});
    if(desde?.fotoId&&desde.foto==='SI'){e.fotoId=desde.fotoId;e.foto='SI';e.ventana='AUTO';}
    return e;
  }
  const selDe=o=>Math.max(0,Math.min(cuantas(o)-1,o.sel|0));
  const actual=o=>stampsDe(o)[selDe(o)]||o.e;
  function ponStamps(o,l){o.e=l[0];if(l.length>1)o.mas=l.slice(1,6);else delete o.mas;}
  function asegura(o){
    const l=stampsDe(o),n=cuantas(o),de=actual(o);
    while(l.length<n)l.push(nueva(l.length,de));
    if(o.pliego==='HOJA'){const f=de.formato;l.forEach(s=>{s.formato=f;});}
    ponStamps(o,l);
    if(o.sel!=null){const s=selDe(o);if(s)o.sel=s;else delete o.sel;}
  }
  // Cambiar la que se edita (en la HOJA, el formato es el de todas).
  function aplicaSel(o,cambio){
    Object.assign(actual(o),cambio);
    if(o.pliego==='HOJA'&&'formato' in cambio)for(const s of stampsDe(o))s.formato=cambio.formato;
  }
  function cambiaCon(o,cambio){
    const p=actual(o);if(Object.keys(cambio).every(k=>JSON.stringify(p[k])===JSON.stringify(cambio[k])))return;
    Lienzo.api.paso();aplicaSel(o,cambio);Lienzo.api.repinta();Lienzo.api.guarda();drawRail();
  }
  const redondo=p=>p.plantilla==='SOL'||p.plantilla==='HORIZONTE'||p.plantilla==='ESPACIO';
  // Dónde va la imagen de verdad (AUTO: el disco, el fondo negro o el recuadro; el disco, solo si lo hay).
  function donde(p){
    const oscuro=p.papel==='NEGRO'||p.plantilla==='ESPACIO'||p.plantilla==='PRISMA';
    const w=p.ventana&&p.ventana!=='AUTO'?p.ventana:redondo(p)?'DISCO':oscuro?'FONDO':'RECUADRO';
    return w==='DISCO'&&!redondo(p)?'RECUADRO':w;
  }
  const coloresDe=p=>(Array.isArray(p?.colores)&&p.colores.length===(COLORES[p.paleta]||COLORES.ARCOIRIS).length?p.colores:(COLORES[p?.paleta]||COLORES.ARCOIRIS));
  // Un diseño del laboratorio ({pliego, sel, stamps}) como capa; null si no se entiende.
  function desdeDiseno(d){
    if(!d||typeof d!=='object'||!Array.isArray(d.stamps))return null;
    const l=d.stamps.slice(0,6).filter(s=>s&&typeof s==='object').map(s=>({...s,mesa:'IMAGEN',impresion:'TINTAS'}));
    if(!l.length)return null;
    const o={e:l[0]};if(l.length>1)o.mas=l.slice(1);
    if(PLIEGOS.some(x=>x[0]===d.pliego)&&d.pliego!=='1')o.pliego=d.pliego;
    if(d.sel|0)o.sel=d.sel|0;
    asegura(o);return o;
  }
  // La capa como diseño del laboratorio (la forma de flip.estampillas.lab, con mesa negra como allá).
  function aDiseno(o){
    const E=window.flipEtiqueta;
    return {pliego:o.pliego||'1',sel:selDe(o),stamps:stampsDe(o).slice(0,6).map(s=>E.clamp({...s,mesa:'NEGRA',impresion:'TINTAS'}))};
  }

  // ── LA FOTO DE CADA ESTAMPILLA ─────────────────────────────────────────────────────────────────────────────────
  const cargando=new Map();
  let esperas=null;   // (mientras se pinta una ficha: lo que aún no llega; la ficha se vuelve a pintar al llegar)
  function espera(pr){if(esperas)esperas.push(pr);pr.then(repinta,()=>{});}
  function fotoDe(e){
    if(!e||e.foto!=='SI'||!e.fotoId)return null;
    if(!conTintas()){espera(tintas());return null;}
    if(e.fotoId===MUESTRA)return imagenMuestra();
    const im=Dibujo.imagen(e.fotoId);if(im)return im;
    let pr=cargando.get(e.fotoId);
    if(!pr){pr=flipProyectos.imagen(e.fotoId).finally(()=>cargando.delete(e.fotoId));cargando.set(e.fotoId,pr);}
    espera(pr);return null;
  }
  const fotoLista=e=>!!(e&&e.foto==='SI'&&e.fotoId&&conTintas()&&(e.fotoId===MUESTRA||Dibujo.imagen(e.fotoId)));

  // La capa se arma una vez por diseño y por resolución y se guarda: moverla o escalarla no la vuelve a armar. En el
  // editor, por escalones de 2 (con el gesto en curso, o mientras se escribe o se arrastra un mando, sigue la de antes y
  // se rehace al soltar: a lo más una por cada 90 ms). En la salida, a la resolución de salida (no una miniatura
  // estirada).
  const hechas=new Map(),vistas=new Map();
  const llaveDe=o=>JSON.stringify([o.pliego||'1',enUso(o).map(e=>[e,fotoLista(e)])]);
  function lienzoDe(o,res){
    const k=llaveDe(o)+'|'+res,x=hechas.get(k);
    if(x){x.at=performance.now();return x.c;}
    const P=plano(o),c=document.createElement('canvas');c.width=Math.max(8,Math.round(P.W*res));c.height=Math.max(8,Math.round(P.H*res));
    pintaEn(c.getContext('2d'),o,res);cuenta.hechas++;
    hechas.set(k,{c,at:performance.now()});
    while(hechas.size>8){let viejo=null;for(const e of hechas)if(!viejo||e[1].at<viejo[1].at)viejo=e;const enUsoAun=[...vistas.values()].some(v=>v.c===viejo[1].c);if(!enUsoAun)suelta(viejo[1].c);hechas.delete(viejo[0]);}
    return c;
  }
  function suelta(c){if(typeof c.close==='function')c.close();else{c.width=0;c.height=0;}}
  const escalon=(ppu,P)=>Math.max(.25,Math.min(2**Math.ceil(Math.log2(Math.max(.01,ppu))),ppu<=2?2:4,2048/Math.max(P.W,P.H)));
  // (en la salida, a su medida; chica —fichas, miniaturas— por medios escalones: el movimiento no la rehace a cada cuadro)
  const salida=(ppu,P)=>Math.max(.05,Math.min(ppu>=.5?Math.ceil(ppu*32)/32:2**(Math.ceil(Math.log2(Math.max(.01,ppu))*2)/2),4096/Math.max(P.W,P.H)));
  const enGesto=()=>{try{return !!Gestos.enGesto?.();}catch(_){return false;}};
  let reloj=0;
  function luego(){clearTimeout(reloj);reloj=setTimeout(repinta,100);}
  function dibuja(ctx,o,t,en){
    const P=plano(o);
    if(!listo()){
      motor().then(repinta,()=>{});
      if(en.vista){ctx.save();ctx.strokeStyle='rgba(140,140,140,.7)';ctx.setLineDash([14,10]);ctx.lineWidth=4;for(const r of P.rects)ctx.strokeRect(r.x-P.W/2,r.y-P.H/2,r.w,r.h);ctx.restore();}
      return;
    }
    const tr=ctx.getTransform(),ppu=Math.hypot(tr.a,tr.b);let c;
    if(en.vista){
      const res=escalon(ppu,P),k=llaveDe(o)+'|'+res,v=vistas.get(o.id);
      if(!hechas.has(k)&&v&&v.c.width&&(enGesto()||performance.now()-v.hecha<90)){c=v.c;luego();}
      else{const nueva=!hechas.has(k);c=lienzoDe(o,res);if(nueva)cuenta.enVista++;vistas.set(o.id,{c,hecha:nueva?performance.now():(v?.hecha||0)});}
    }else{
      // (chica —una ficha, una miniatura, un cuadro de la que se mueve—: si ya hay una armada parecida, esa)
      const res=salida(ppu,P),l=llaveDe(o)+'|';
      if(ppu<.5)for(const [k,x] of hechas){const r=+k.slice(l.length);if(k.startsWith(l)&&r>=ppu*.7&&r<=ppu*2.5){c=x.c;x.at=performance.now();break;}}
      if(!c)c=lienzoDe(o,res);
      cuenta.salidas=[{res,ppu,w:c.width,h:c.height},...cuenta.salidas.slice(0,7)];
    }
    // (en el editor, como el prototipo; en la salida ya va a su medida)
    ctx.save();ctx.imageSmoothingEnabled=true;if(!en.vista)try{ctx.imageSmoothingQuality='high';}catch(_){}
    ctx.drawImage(c,-P.W/2,-P.H/2,P.W,P.H);ctx.restore();
    // (en el editor, en un pliego elegido: cuál se edita, con un filete; en lo que sale, nada)
    if(en.vista&&typeof selected!=='undefined'&&selected===o.id&&cuantas(o)>1){
      const r=P.rects[selDe(o)],lw=2*dpr()/Math.max(.01,ppu),x=r.x-P.W/2-3*lw,y=r.y-P.H/2-3*lw,w=r.w+6*lw,h=r.h+6*lw;
      ctx.save();ctx.setLineDash([5*lw,3.5*lw]);ctx.lineWidth=3*lw;ctx.strokeStyle='rgba(0,0,0,.55)';ctx.strokeRect(x,y,w,h);ctx.lineWidth=1.5*lw;ctx.strokeStyle='#fff6e4';ctx.strokeRect(x,y,w,h);ctx.restore();
    }
  }
  // Lo que debe estar antes de dibujar o sacar una pieza que la trae (lo pide flipProyectos.prepara al abrirla).
  function prepara(o){
    return motor().then(()=>{
      const ids=[...new Set(stampsDe(o).filter(e=>e.foto==='SI'&&e.fotoId&&e.fotoId!==MUESTRA).map(e=>e.fotoId))];
      if(ids.length)return Promise.all([tintas(),...ids.map(id=>flipProyectos.imagen(id))]);
    }).catch(()=>{});
  }

  // ── EL TALLER DE FICHAS: armar una estampilla cuesta 15–30 ms (el desgaste y la pátina); las fichas se arman en otro
  // hilo (un obrero con stamp.js, etiqueta.js y estampilla.js sobre lienzos fuera de pantalla) y aquí solo se ponen: la
  // vuelta de Fichas no pasa de unos pocos ms. Sin obrero (o si falla), aquí mismo, de una por vuelta.
  function obrero(){
    const lienzo=()=>new OffscreenCanvas(1,1);
    self.window=self;
    self.document={createElement:lienzo,readyState:'complete',addEventListener(){},removeEventListener(){},getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],head:{appendChild(){},append(){}},body:null,fonts:null};
    if(typeof CanvasRenderingContext2D==='undefined'&&typeof OffscreenCanvasRenderingContext2D!=='undefined')self.CanvasRenderingContext2D=OffscreenCanvasRenderingContext2D;
    const fotos=new Map();let N=null;
    self.onmessage=({data:m})=>{
      if(m.guiones){
        try{importScripts(...m.guiones);N=nucleo({fotoDe:e=>!e||e.foto!=='SI'||!e.fotoId?null:e.fotoId===MUESTRA?N.imagenMuestra():fotos.get(e.fotoId)||null});
          if(!self.flipEtiqueta||!self.flipEstampilla)throw new Error('sin motor');self.postMessage({listo:true});}
        catch(err){self.postMessage({falla:String(err&&err.message||err)});}
        return;
      }
      if(m.foto){fotos.set(m.foto.id,m.foto.bmp);return;}
      try{
        const P=N.plano(m.capa);let c,g;
        if(m.tipo==='ficha'){
          c=new OffscreenCanvas(m.w,m.h);g=c.getContext('2d');g.fillStyle=m.fondo;g.fillRect(0,0,m.w,m.h);
          const k=Math.min(m.w/P.W,m.h/P.H)*.98;N.pintaEn(g,m.capa,k,(m.w-P.W*k)/2,(m.h-P.H*k)/2);
        }else{c=new OffscreenCanvas(Math.max(8,Math.round(P.W*m.res)),Math.max(8,Math.round(P.H*m.res)));g=c.getContext('2d');N.pintaEn(g,m.capa,m.res);}
        const bmp=c.transferToImageBitmap();self.postMessage({id:m.id,bmp},[bmp]);
      }catch(err){self.postMessage({id:m.id,falla:String(err&&err.message||err)});}
    };
  }
  const taller={w:null,estado:'',pend:new Map(),n:0,fotos:new Set(),listo:null,hechas:0};
  const hechasTaller=new WeakMap();
  function arrancaTaller(){
    if(taller.estado)return taller.listo;
    if(!globalThis.Worker||!globalThis.OffscreenCanvas||!globalThis.createImageBitmap){taller.estado='no';return taller.listo=Promise.resolve(false);}
    taller.estado='arranca';
    return taller.listo=new Promise(ok=>{
      const url=URL.createObjectURL(new Blob(['"use strict";const MUESTRA='+JSON.stringify(MUESTRA)+';const nucleo='+nucleo.toString()+';('+obrero.toString()+')();'],{type:'text/javascript'}));
      let w;try{w=new Worker(url);}catch(_){taller.estado='no';ok(false);return;}finally{setTimeout(()=>URL.revokeObjectURL(url),10000);}
      taller.w=w;
      const falla=()=>{if(taller.estado==='no')return;taller.estado='no';try{w.terminate();}catch(_){}for(const p of taller.pend.values())p.no(new Error('taller'));taller.pend.clear();ok(false);};
      w.onerror=falla;
      w.onmessage=({data:m})=>{
        if(m.listo){taller.estado='listo';ok(true);return;}
        if(m.id==null){falla();return;}
        const p=taller.pend.get(m.id);taller.pend.delete(m.id);if(!p)return;
        if(m.bmp){taller.hechas++;p.ok(m.bmp);}else p.no(new Error(m.falla||'taller'));
      };
      w.postMessage({guiones:['../stamp.js','../etiqueta.js','../estampilla.js'].map(x=>new URL(x,aqui).href)});
    });
  }
  // (lo que viaja al obrero: solo los ajustes de la capa)
  const limpia=o=>JSON.parse(JSON.stringify({e:o.e,mas:o.mas,pliego:o.pliego,sel:o.sel}));
  async function encarga(trabajo){
    for(const e of [trabajo.capa.e,...(trabajo.capa.mas||[])]){
      if(!e||e.foto!=='SI'||!e.fotoId||e.fotoId===MUESTRA||taller.fotos.has(e.fotoId))continue;
      const im=Dibujo.imagen(e.fotoId)||await flipProyectos.imagen(e.fotoId);if(!im)continue;
      const bmp=await createImageBitmap(im);if(taller.estado!=='listo'){bmp.close();throw new Error('taller');}
      taller.w.postMessage({foto:{id:e.fotoId,bmp}},[bmp]);taller.fotos.add(e.fotoId);
    }
    const id=++taller.n;
    return new Promise((ok,no)=>{taller.pend.set(id,{ok,no});taller.w.postMessage({...trabajo,id});});
  }
  // Una capa entera armada en el obrero, a res px por unidad, al caché (las fichas de MOVER la dibujan de ahí).
  const calentando=new Map();
  function calienta(o,res){
    const k=llaveDe(o)+'|'+res;
    if(hechas.has(k))return null;
    if(taller.estado!=='listo')return taller.estado==='arranca'?taller.listo:(arrancaTaller(),taller.estado==='arranca'?taller.listo:null);
    let pr=calentando.get(k);
    if(!pr){pr=encarga({tipo:'capa',capa:limpia(o),res}).then(bmp=>{if(!hechas.has(k))hechas.set(k,{c:bmp,at:performance.now()});else bmp.close();},()=>{}).finally(()=>calentando.delete(k));calentando.set(k,pr);}
    return pr;
  }

  // ── FICHAS: la estampilla con un cambio, entera, sobre la mesa de la pieza ─────────────────────────────────────────
  // (sin motor, sin tintas o sin la foto aún: devuelve la promesa; Fichas la vuelve a pintar al llegar)
  function fichaDe(c,o,fondo){
    // (con el taller: lo hace en otro hilo y aquí solo se pone; al llegar, Fichas la vuelve a pedir y ya está)
    const sello=c.__quiere,lista=hechasTaller.get(c);
    if(lista&&lista.sello===sello){hechasTaller.delete(c);const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='copy';g.drawImage(lista.bmp,0,0);g.globalCompositeOperation='source-over';lista.bmp.close();return null;}
    if(sello!=null&&c.__sinTaller!==sello){
      if(!taller.estado)arrancaTaller();
      if(taller.estado==='arranca')return taller.listo;
      if(taller.estado==='listo')return encarga({tipo:'ficha',w:c.width,h:c.height,fondo:fondo||'#171b12',capa:limpia(o)}).then(bmp=>{hechasTaller.get(c)?.bmp.close();hechasTaller.set(c,{sello,bmp});},()=>{c.__sinTaller=sello;});
    }
    const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.fillStyle=fondo||'#171b12';g.fillRect(0,0,c.width,c.height);
    const P=plano(o),k=Math.min(c.width/P.W,c.height/P.H)*.98,x0=(c.width-P.W*k)/2,y0=(c.height-P.H*k)/2;
    if(!listo()){g.strokeStyle='rgba(243,238,221,.4)';g.setLineDash([4,4]);g.lineWidth=2;for(const r of P.rects)g.strokeRect(x0+r.x*k,y0+r.y*k,r.w*k,r.h*k);return motor();}
    esperas=[];
    try{pintaEn(g,o,k,x0,y0);}finally{const l=esperas;esperas=null;if(l.length)return Promise.all(l).catch(()=>{});}
    return null;
  }
  // La que se edita, sola, con un cambio (las fichas de sus pestañas); con muestra, la foto de muestra si no tiene.
  function soloSel(o,cambio=null,conMuestra=false){
    const e={...actual(o),...(cambio||{})};
    if(o.pliego==='HOJA'&&!(cambio&&'formato' in cambio))e.formato=enUso(o)[0].formato;
    if(conMuestra&&e.foto==='SI'&&!e.fotoId)e.fotoId=MUESTRA;
    return {e};
  }
  // El pliego, dibujado a mano (las fichas de PLIEGO, sin armar seis estampillas): el papel, sus franjas y el dentado.
  function esquema(c,q,fondo){
    const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.fillStyle=fondo;g.fillRect(0,0,c.width,c.height);
    const P=plano(q),st=enUso(q),k=Math.min(c.width/P.W,c.height/P.H)*.94,x0=(c.width-P.W*k)/2,y0=(c.height-P.H*k)/2;
    P.rects.forEach((r,i)=>{
      const e=st[i],x=x0+r.x*k,y=y0+r.y*k,w=r.w*k,h=r.h*k,oscuro=e.papel==='NEGRO'||e.plantilla==='ESPACIO'||e.plantilla==='PRISMA',cols=coloresDe(e);
      g.fillStyle=oscuro?'#1b1917':'#ece0c7';g.fillRect(x,y,w,h);
      g.save();g.beginPath();g.rect(x+w*.12,y+h*.1,w*.76,h*.56);g.clip();
      const n=cols.length,b=(w+h)/n*.5;cols.forEach((col,j)=>{g.fillStyle=col;g.beginPath();const s=x-h+j*b*1.25;g.moveTo(s+h,y);g.lineTo(s+h+b,y);g.lineTo(s+b,y+h);g.lineTo(s,y+h);g.fill();});
      g.restore();g.fillStyle=oscuro?'#ece0c7':'#1e1b19';g.fillRect(x+w*.12,y+h*.74,w*.5,Math.max(1,h*.06));
    });
    const agujero=(x,y,rr)=>{g.moveTo(x+rr,y);g.arc(x,y,rr,0,7);};
    g.fillStyle=fondo;g.beginPath();
    const borde=(x,y,w,h)=>{const p=Math.max(3,Math.min(w,h)/6),rr=p*.3;for(let u=x;u<=x+w+.1;u+=w/Math.round(w/p)){agujero(u,y,rr);agujero(u,y+h,rr);}for(let v=y;v<=y+h+.1;v+=h/Math.round(h/p)){agujero(x,v,rr);agujero(x+w,v,rr);}};
    if(P.hoja){const S=P.hoja,X=x0+S.x*k,Y=y0+S.y*k,W=S.w*k,H=S.h*k,cw=W/S.cols,ch=H/S.filas;borde(X,Y,W,H);
      const p=Math.max(3,Math.min(cw,ch)/6),rr=p*.3;for(let c2=1;c2<S.cols;c2++)for(let v=Y;v<=Y+H+.1;v+=H/Math.round(H/p))agujero(X+c2*cw,v,rr);for(let r2=1;r2<S.filas;r2++)for(let u=X;u<=X+W+.1;u+=W/Math.round(W/p))agujero(u,Y+r2*ch,rr);}
    else P.rects.forEach((r,i)=>{if(st[i].borde!=='RECTO')borde(x0+r.x*k,y0+r.y*k,r.w*k,r.h*k);});
    g.fill();
    return null;
  }
  // La capa con otro pliego (para su ficha), sin tocar la de verdad.
  function conPliego(o,v){const q=structuredClone({e:o.e,mas:o.mas,pliego:o.pliego,sel:o.sel});if(v==='1')delete q.pliego;else q.pliego=v;asegura(q);return q;}

  // ── LA FOTO: del aparato o del proyecto ────────────────────────────────────────────────────────────────────────
  let entrada=null,destino=null;
  function eligeFoto(o){
    if(!entrada){entrada=document.createElement('input');entrada.type='file';entrada.accept='image/*';entrada.hidden=true;entrada.dataset.k='est-entrada';
      entrada.onchange=()=>{const f=entrada.files[0];entrada.value='';procesa(f);};document.body.append(entrada);}
    destino={id:o.id,i:selDe(o)};tintas().catch(()=>{});entrada.click();
  }
  async function procesa(file){
    const dest=destino;destino=null;if(!file||!dest)return;
    if(!file.type?.startsWith('image/')){status('ELIGE UNA IMAGEN');return;}
    const url=URL.createObjectURL(file);
    try{
      const im=new Image();im.src=url;await im.decode();
      const k=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));c.getContext('2d').drawImage(im,0,0,c.width,c.height);
      const blob=await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('foto')),'image/jpeg',.86));c.width=0;c.height=0;
      const id=await flipProyectos.guardaFoto(blob);await flipProyectos.imagen(id);await tintas().catch(()=>{});
      const o=state.view==='editor'?Lienzo.capaPorId(state.doc,dest.id):null;if(!o)return;
      ponFoto(o,id,dest.i);
    }catch(err){console.error(err);status('NO SE PUDO LEER LA FOTO');}
    finally{URL.revokeObjectURL(url);}
  }
  function ponFoto(o,id,i=selDe(o)){
    const s=stampsDe(o)[i]||actual(o);
    Lienzo.api.paso();s.fotoId=id;if(s.foto!=='SI'){s.foto='SI';s.ventana='AUTO';}
    Lienzo.api.repinta();Lienzo.api.guarda();drawRail();
  }
  // Las fotos que ya tiene el proyecto (fondo, capas, otras estampillas, la de la plantilla).
  function fotosDelProyecto(){
    const ids=new Set();JSON.stringify(state.doc||null,(k,x)=>{if(k==='fotoId'&&typeof x==='string'&&x&&x!==MUESTRA)ids.add(x);return x;});
    if(state.fotoId)ids.add(state.fotoId);return [...ids];
  }
  function abreFotos(o,A){if(fotosDelProyecto().length)A.abreHoja('mando:fotos');else eligeFoto(o);}

  // ── LA COLECCIÓN Y LA CÁMARA ───────────────────────────────────────────────────────────────────────────────────
  function coleccion(){try{const v=JSON.parse(localStorage.getItem(COLE)||'[]');return Array.isArray(v)?v:[];}catch(_){return [];}}
  function avisa(txt){
    const a=document.getElementById('aviso');if(!a)return;
    a.replaceChildren();const s=document.createElement('span');s.textContent=txt;a.append(s);a.hidden=false;
    clearTimeout(avisa.reloj);avisa.reloj=setTimeout(()=>{a.hidden=true;},2800);
  }
  // GUARDAR EN MIS ESTAMPILLAS: se AÑADE al principio (como el laboratorio), sin volver a escribir las que había: su
  // texto se queda tal cual, byte a byte. Si la colección no se puede leer, no se toca; si no hay espacio, se avisa.
  async function guardaEnColeccion(o){
    await motor();
    const d=aDiseno(o),item={id:'e'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),t:Date.now(),nombre:d.stamps[0].nombre,design:d};
    let crudo=null;try{crudo=localStorage.getItem(COLE);}catch(_){}
    let lista=[];if(crudo!=null){try{lista=JSON.parse(crudo);}catch(_){lista=null;}}
    if(!Array.isArray(lista)){status('NO SE GUARDÓ · MIS ESTAMPILLAS NO SE PUEDEN LEER');return false;}
    // (una lista que se leyó empieza con «[»: lo nuevo va justo después y el resto del texto se queda igual)
    const t=crudo==null?'':crudo.trim(),nuevo=JSON.stringify(item),texto=lista.length?'['+nuevo+','+t.slice(1):'['+nuevo+']';
    try{localStorage.setItem(COLE,texto);}catch(_){status('NO SE GUARDÓ · SIN ESPACIO EN EL APARATO');return false;}
    avisa('EN MIS ESTAMPILLAS');return item;
  }
  // USAR EN CÁMARA (CONTRATO §2): el diseño a PRINT · TUYA y de vuelta a la app, con el proyecto guardado.
  async function aCamara(o){
    await motor();
    try{localStorage.setItem(CAMARA,JSON.stringify(aDiseno(o)));sessionStorage.setItem(ENTRA_CAMARA,'{"que":"print-tuya"}');}
    catch(_){status('NO SE GUARDÓ · SIN ESPACIO EN EL APARATO');return false;}
    try{saved();await persiste();}catch(_){}
    location.href='../';return true;
  }

  // ── PONER UNA EN LA PIEZA ──────────────────────────────────────────────────────────────────────────────────────
  // (la escala que la deja dentro de la pieza, con aire: a lo más el 80 % de cada lado)
  function ajustaA(capa,doc){
    const P=plano(capa),a=Dibujo.formats[doc.format][2],w=a>=1?1000*a:1000,h=a>=1?1000:1000/a,k=Math.min(1,.8*w/P.W,.8*h/P.H);
    if(k<1)capa.escala=k;
  }
  // Estampilla.entra(diseño): la capa con ese diseño (formato de flip.estampillas.lab) en el proyecto abierto, al
  // centro y elegida, con un paso de DESHACER. Devuelve la capa (o null: sin proyecto abierto o sin diseño).
  function entra(design){
    if(typeof state==='undefined'||state.view!=='editor'||!state.doc||!Lienzo.api)return null;
    const o=desdeDiseno(design);if(!o)return null;
    const capa=Lienzo.crea('estampilla',{diseno:design},state.doc);ajustaA(capa,state.doc);
    prepara(capa).then(repinta);
    return Lienzo.api.agrega(capa);
  }
  function poner(opts,cierra){
    const capa=Lienzo.crea('estampilla',opts);ajustaA(capa,state.doc);
    cierra();prepara(capa).then(repinta);Lienzo.api.agrega(capa);
  }

  // ── LAS HOJAS (banda.js las abre con abreHoja('mando:…')) ───────────────────────────────────────────────────────
  // TEXTOS: los siete, con lo que dicen ahora; escribir cambia la estampilla en vivo (un paso de DESHACER por campo).
  // Con el teclado abierto solo queda el campo que se escribe: la estampilla sigue a la vista.
  let campoFoco=null;
  const valorDe=(p,k)=>typeof p[k]==='string'?p[k]:k==='anio'?anio():(window.flipEtiqueta?.defaults()[k]??FABRICA[k]??'');
  function hojaTextos(cuerpo,o){
    const caja=document.createElement('div');caja.className='est-textos';
    let tomado=false,relojG=0;
    const hoja=()=>caja.closest('.hoja2');
    for(const [k,nombre,max,lineas] of TEXTOS){
      const w=document.createElement('label');w.className='est-campo'+(lineas>1?' ancho':'');w.dataset.campo=k;
      const s=document.createElement('span');s.textContent=nombre;
      const el=document.createElement(lineas>1?'textarea':'input');
      if(lineas>1)el.rows=lineas;else{el.type='text';el.maxLength=max;el.enterKeyHint='done';}
      el.value=valorDe(actual(o),k);el.spellcheck=false;el.autocomplete='off';el.setAttribute('autocapitalize',lineas>1?'characters':'off');
      el.dataset.k='est-'+k;el.setAttribute('aria-label',nombre);
      el.addEventListener('focus',()=>{hoja()?.classList.add('est-escribe');for(const x of caja.children)x.classList.toggle('en',x===w);});
      el.addEventListener('blur',()=>setTimeout(()=>{
        if(caja.contains(document.activeElement))return;
        hoja()?.classList.remove('est-escribe');for(const x of caja.children)x.classList.remove('en');
        if(tomado){tomado=false;clearTimeout(relojG);Lienzo.api.guarda();}
      },0));
      el.addEventListener('input',()=>{
        const p=actual(o);if(!p)return;
        if(!tomado){Lienzo.api.paso();tomado=true;}
        let v=el.value;if(lineas>1)v=v.toUpperCase();
        p[k]=v.split('\n').slice(0,lineas).map(l=>l.slice(0,max)).join('\n');
        Lienzo.api.repinta();clearTimeout(relojG);relojG=setTimeout(()=>Lienzo.api.guarda(),400);
      });
      el.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&lineas===1){ev.preventDefault();el.blur();}else if(ev.key==='Escape')el.blur();});
      w.append(s,el);caja.append(w);
    }
    cuerpo.append(caja);
    if(campoFoco){
      const el=caja.querySelector('[data-k="est-'+campoFoco+'"]');campoFoco=null;
      // (la hoja se pone en la página al volver de aquí: el foco, en cuanto está; y otra vez al soltar el dedo, para que
      // el teclado abra en todos los teléfonos)
      if(el){focoPendiente=el;queueMicrotask(()=>{if(el.isConnected&&document.activeElement!==el){el.focus({preventScroll:true});try{el.setSelectionRange(el.value.length,el.value.length);}catch(_){}}});}
    }
  }
  // COLOR DE CADA FRANJA: cuál (su muestra) y su color con la fila de color de la casa (tintas, espectro, fino).
  let franjaK=0;
  function hojaFranjas(cuerpo,o,A){
    const p=actual(o),cols=coloresDe(p);franjaK=Math.min(franjaK,cols.length-1);
    const fila=document.createElement('div');fila.className='est-franjas';
    cols.forEach((hex,k)=>{const b=A.tecla('franja-'+k,{desc:'Franja '+(k+1)+' · '+hex.toUpperCase(),pulsada:k===franjaK,cls:'est-franja',fn:()=>{franjaK=k;drawRail();}});b.style.setProperty('--c',hex);fila.append(b);});
    if(p.colores)fila.append(A.tecla('fabrica',{icono:'original',texto:'DE FÁBRICA',desc:'Las franjas de fábrica de este juego',fn:()=>cambiaCon(o,{colores:null})}));
    const caja=document.createElement('div');caja.className='est-hoja';cuerpo.append(fila,caja);
    A.filaColor(caja,{titulo:'FRANJA '+(franjaK+1),lee:()=>coloresDe(actual(o))[franjaK],pon:hex=>{const q=actual(o),c2=coloresDe(q).slice();c2[franjaK]=hex;q.colores=c2;}});
  }
  // FOTO DE LA ESTAMPILLA: elegir una del aparato, o una de las del proyecto (cada una ya impresa en sus tintas).
  function hojaFotos(cuerpo,o,A){
    const fondo=Dibujo.paletteOf(state.doc)[1],p=actual(o),rej=document.createElement('div');rej.className='rejilla';rej.setAttribute('role','listbox');rej.setAttribute('aria-label','Fotos');
    const mas=A.ficha('foto-nueva',{llave:'est-foto-nueva',sello:'+',tam:'g',nombre:'ELEGIR FOTO',desc:'Elegir una foto del aparato',fn:()=>eligeFoto(o),
      pinta:c=>{const g=c.getContext('2d');g.fillStyle=getComputedStyle(document.body).getPropertyValue('--key')||'#2d3324';g.fillRect(0,0,c.width,c.height);g.strokeStyle='#f3eedd';g.lineWidth=c.width*.035;g.lineCap='round';const x=c.width/2,y=c.height/2,r=c.height*.22;g.beginPath();g.moveTo(x-r,y);g.lineTo(x+r,y);g.moveTo(x,y-r);g.lineTo(x,y+r);g.stroke();}});
    rej.append(mas);
    fotosDelProyecto().forEach((id,i)=>{
      const cambio={foto:'SI',fotoId:id,ventana:p.foto==='SI'?(p.ventana||'AUTO'):'AUTO'};
      rej.append(A.ficha('foto-'+id,{llave:'est-foto:'+id,sello:'FO|'+id+'|'+JSON.stringify(p)+fondo+'|'+(Dibujo.imagen(id)?1:0)+(conTintas()?1:0),tam:'g',nombre:'FOTO '+(i+1),
        desc:'Foto '+(i+1)+' del proyecto',pulsada:p.foto==='SI'&&p.fotoId===id,pinta:c=>fichaDe(c,soloSel(o,cambio),fondo),fn:()=>cambiaCon(o,cambio)}));
    });
    cuerpo.append(rej);
  }
  // ORDEN DEL PLIEGO: el pliego grande; tocar una la elige, arrastrarla sobre otra las cambia de lugar.
  function hojaOrden(cuerpo,o){
    const caja=document.createElement('div');caja.className='est-orden';
    const c=document.createElement('canvas');c.dataset.k='est-orden';c.setAttribute('role','img');c.setAttribute('aria-label','El pliego: toca una estampilla para elegirla; arrástrala sobre otra para cambiarlas de lugar');
    const nota=document.createElement('p');nota.className='est-nota';nota.textContent='Toca una para editarla · arrástrala sobre otra para cambiarlas';
    caja.append(c,nota);cuerpo.append(caja);
    let geo=null,arrastre=null;
    function pinta(){
      const css=Math.max(120,cuerpo.clientWidth-16||300),P=plano(o),alto=Math.min(300,css*P.H/P.W),k=Math.min(css/P.W,alto/P.H),cw=Math.round(P.W*k),ch=Math.round(P.H*k);
      c.style.width=cw+'px';c.style.height=ch+'px';const d=dpr();if(c.width!==Math.round(cw*d)||c.height!==Math.round(ch*d)){c.width=Math.round(cw*d);c.height=Math.round(ch*d);}
      geo={P,k:c.width/P.W};const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,c.width,c.height);
      if(!listo()){motor().then(pinta,()=>{});return;}
      const src=lienzoDe(o,Math.min(2,geo.k*1.01));g.drawImage(src,0,0,c.width,c.height);
      const marca=(r,color,dash)=>{const K=geo.k,l=2*d;g.save();g.setLineDash(dash?[6*d,4*d]:[]);g.lineWidth=l*1.5;g.strokeStyle=color;g.strokeRect(r.x*K-2*l,r.y*K-2*l,r.w*K+4*l,r.h*K+4*l);g.restore();};
      marca(P.rects[selDe(o)],'#fff6e4',true);
      if(arrastre&&arrastre.movido){
        if(arrastre.a>=0&&arrastre.a!==arrastre.i)marca(P.rects[arrastre.a],'#00c86e',false);
        const r=P.rects[arrastre.i],K=geo.k,w=r.w*K*.86,h=r.h*K*.86;g.globalAlpha=.92;
        g.drawImage(src,r.x*src.width/P.W,r.y*src.height/P.H,r.w*src.width/P.W,r.h*src.height/P.H,arrastre.x-w/2,arrastre.y-h/2,w,h);g.globalAlpha=1;
      }
    }
    const en=ev=>{const b=c.getBoundingClientRect();return {x:(ev.clientX-b.left)*c.width/b.width,y:(ev.clientY-b.top)*c.height/b.height};};
    const cual=p=>geo?geo.P.rects.findIndex(r=>p.x>=r.x*geo.k&&p.x<=(r.x+r.w)*geo.k&&p.y>=r.y*geo.k&&p.y<=(r.y+r.h)*geo.k):-1;
    c.addEventListener('pointerdown',ev=>{ev.preventDefault();const p=en(ev),i=cual(p);if(i<0)return;c.setPointerCapture(ev.pointerId);arrastre={i,x0:p.x,y0:p.y,x:p.x,y:p.y,a:-1,movido:false};});
    c.addEventListener('pointermove',ev=>{if(!arrastre)return;const p=en(ev);arrastre.x=p.x;arrastre.y=p.y;if(!arrastre.movido&&Math.hypot(p.x-arrastre.x0,p.y-arrastre.y0)>8*dpr())arrastre.movido=true;if(arrastre.movido){arrastre.a=cual(p);pinta();}});
    const suelta=ev=>{
      const a=arrastre;arrastre=null;if(!a)return;
      if(a.movido){
        if(a.a>=0&&a.a!==a.i){Lienzo.api.paso();const l=stampsDe(o),s=l[a.i];l[a.i]=l[a.a];l[a.a]=s;ponStamps(o,l);if(a.a)o.sel=a.a;else delete o.sel;Lienzo.api.repinta();Lienzo.api.guarda();drawRail();}
        else pinta();
        return;
      }
      if(ev.type==='pointerup'&&a.i!==selDe(o)){if(a.i)o.sel=a.i;else delete o.sel;Lienzo.api.repinta();Lienzo.api.guarda();drawRail();}   // (elegir no es un cambio: sin paso)
    };
    c.addEventListener('pointerup',suelta);c.addEventListener('pointercancel',suelta);
    requestAnimationFrame(pinta);
  }

  // ── SUS PESTAÑAS EN LA BANDA (A: las piezas de banda.js) ──────────────────────────────────────────────────────
  // Una tecla con su dibujo y su rótulo al lado (TEXTOS, GUARDAR).
  function teclaFicha(A,k,{llave,sello,pinta,texto,desc,fn,pulsada=null}){
    const b=document.createElement('button');b.type='button';b.className='est-tecla';b.dataset.k=k;b.setAttribute('aria-label',desc);b.title=desc;
    if(pulsada!=null)b.setAttribute('aria-pressed',String(!!pulsada));
    const c=Fichas.lienzo('est:'+llave,Math.round(44*dpr()),Math.round(44*dpr())),s=document.createElement('span');s.textContent=texto;b.append(c,s);
    Fichas.pide(c,sello,pinta);b.onclick=fn;
    b.addEventListener('pointerdown',e=>{if(typeof writing!=='undefined'&&writing)e.preventDefault();});
    return b;
  }
  function pestanas(o,A){
    iconos(A.ICONOS);estilo();
    const fondo=()=>Dibujo.paletteOf(state.doc)[1];
    const firmaSel=()=>JSON.stringify(soloSel(o))+'|'+fondo()+'|'+(conTintas()?1:0)+(fotoLista(actual(o))?1:0);
    const spec=(clave,titulo,ops,{actual:act=null,pulsada=null,prop=null,cambio,extra=null,conMuestra=false,aplica=null})=>()=>{
      const sello=firmaSel();
      return {clave:'est-'+clave,prop,titulo,opciones:ops,actual:act?act():null,pulsada,repite:!act,
        aplica:id=>{aplicaSel(o,cambio(id));aplica?.(id);},
        sello:id=>'S|'+clave+'|'+id+'|'+sello,
        pinta:id=>c=>fichaDe(c,soloSel(o,cambio(id),conMuestra),fondo()),
        extra};
    };
    const p=()=>actual(o);
    const imagenOps=()=>IMAGEN.filter(([id])=>id!=='DISCO'||redondo(p())).map(([id,nombre])=>({id,nombre}));
    return [
      {id:'plantilla',nombre:'PLANTILLA',icono:'plantilla',spec:spec('plantilla','PLANTILLA',PLANTILLAS.map(([id,nombre])=>({id,nombre})),{actual:()=>p().plantilla,prop:'est-plantilla',cambio:id=>({plantilla:id})})},
      {id:'textos',nombre:'TEXTOS',icono:'texto',alTocar:()=>abreTextos(null),fila:rail=>{
        const fila=A.div('viva est-ancha');
        fila.append(teclaFicha(A,'escribir',{llave:'textos',sello:'T|'+firmaSel(),pinta:c=>fichaDe(c,soloSel(o),fondo()),texto:'ESCRIBIR LOS TEXTOS',desc:'Escribir los textos de la estampilla',fn:()=>abreTextos(null)}));
        rail.append(fila);}},
      {id:'franjas',nombre:'COLOR',icono:'paleta',spec:spec('franjas','COLOR DE LAS FRANJAS',PALETAS.map(([id,nombre])=>({id,nombre})),{actual:()=>p().colores?null:p().paleta,cambio:id=>({paleta:id,colores:null}),
        extra:()=>{const cols=coloresDe(p());return [A.ficha('franjas',{llave:'est-cada-franja',sello:'CF|'+cols.join(),desc:'El color de cada franja',fn:()=>A.abreHoja('mando:franjas'),
          pinta:c=>{const g=c.getContext('2d'),w=c.width/cols.length;cols.forEach((col,j)=>{g.fillStyle=col;g.fillRect(Math.floor(j*w),0,Math.ceil(w)+1,c.height);});}})];}})},
      {id:'imagen',nombre:'IMAGEN',icono:'foto',spec:()=>{
        const s=spec('imagen','IMAGEN',imagenOps(),{conMuestra:true,cambio:id=>id==='NO'?{foto:'NO'}:{foto:'SI',ventana:id},
          aplica:id=>{if(id!=='NO'&&!p().fotoId)abreFotos(o,A);},
          extra:()=>{const q=p(),im=q.fotoId&&Dibujo.imagen(q.fotoId);
            if(!q.fotoId)return [A.tecla('foto',{icono:'foto',texto:'FOTO',desc:'Elegir la foto de la estampilla',fn:()=>abreFotos(o,A),cls:'est-foto'})];
            return [A.ficha('foto',{llave:'est-su-foto',sello:'SF|'+q.fotoId+'|'+(im?1:0),desc:'La foto de la estampilla · cambiarla',fn:()=>abreFotos(o,A),
              pinta:c=>{const g=c.getContext('2d'),img=Dibujo.imagen(q.fotoId);g.fillStyle='#2d3324';g.fillRect(0,0,c.width,c.height);
                if(!img)return flipProyectos.imagen(q.fotoId);
                const k=Math.max(c.width/img.naturalWidth,c.height/img.naturalHeight);g.drawImage(img,(c.width-img.naturalWidth*k)/2,(c.height-img.naturalHeight*k)/2,img.naturalWidth*k,img.naturalHeight*k);return null;}})];}})();
        s.pulsada=id=>id==='NO'?p().foto!=='SI':p().foto==='SI'&&donde(p())===id;s.repite=true;s.actual=null;return s;}},
      {id:'papel',nombre:'PAPEL',icono:'papel',fila:rail=>{
        const fila=A.div('viva est-papel'),q=p(),f=firmaSel();
        for(const [v,nombre] of [['CREMA','CREMA'],['NEGRO','NEGRO']])
          fila.append(A.ficha('papel-'+v,{llave:'est-papel:'+v,sello:'P|'+v+'|'+f,pinta:c=>fichaDe(c,soloSel(o,{papel:v}),fondo()),desc:'Papel '+nombre.toLowerCase(),pulsada:q.papel===v,fn:()=>cambiaCon(o,{papel:v})}));
        const si=q.matasellos!=='NO';
        fila.append(A.ficha('matasellos',{llave:'est-matasellos',sello:'M|'+f,pinta:c=>fichaDe(c,soloSel(o),fondo()),pulsada:si,
          desc:si?'Matasellos: sí · tocar: sin matasellos':'Matasellos: no · tocar: con matasellos',fn:()=>cambiaCon(o,{matasellos:si?'NO':'SI'})}));
        fila.append(A.deslizador({nombre:'Desgaste del papel',min:0,max:100,valor:Number.isFinite(q.desgaste)?q.desgaste:65,imanes:[0,65,100],texto:String,pon:x=>{aplicaSel(o,{desgaste:x});}}));
        rail.append(fila);}},
      {id:'pliego',nombre:'PLIEGO',icono:'pliego',fila:rail=>{
        const fila=A.div('viva est-pliego'),act=o.pliego||'1',firma=JSON.stringify(stampsDe(o).map(s=>[s.papel,s.plantilla,s.paleta,s.colores,s.formato,s.borde]))+fondo();
        for(const [v,nombre] of PLIEGOS)
          fila.append(A.ficha('pliego-'+v,{llave:'est-pliego:'+v,sello:'PL|'+v+'|'+firma,pinta:c=>esquema(c,conPliego(o,v),fondo()),desc:'Pliego · '+nombre,pulsada:act===v,fn:()=>cambiaPliego(o,v)}));
        if(cuantas(o)>1)fila.append(A.tecla('orden',{icono:'orden',desc:'Elegir y cambiar de lugar las estampillas del pliego',fn:()=>A.abreHoja('mando:orden')}));
        rail.append(fila);}},
      {id:'forma',nombre:'FORMA',icono:'figura',spec:spec('forma','FORMA',[{id:'f:VERTICAL',nombre:'VERTICAL'},{id:'f:CUADRADO',nombre:'CUADRADA'},{id:'f:HORIZONTAL',nombre:'HORIZONTAL'},{id:'b:DIENTES',nombre:'DENTADO'},{id:'b:RECTO',nombre:'RECTO'}],
        {pulsada:id=>id==='f:'+p().formato||id==='b:'+(p().borde||'DIENTES'),cambio:id=>id[0]==='f'?{formato:id.slice(2)}:{borde:id.slice(2)}})},
      {id:'mover',nombre:'MOVER',icono:'mover',spec:()=>{
        const ops=Dibujo.movsCapa.map(([id,n])=>({id,nombre:n})),act=o.mov||'quieto',s=A.firma(o);
        return {clave:'mover',prop:'mov',titulo:'MOVIMIENTO',opciones:ops,actual:act,aplica:id=>{if(id==='quieto')delete o.mov;else o.mov=id;},sello:id=>'M|'+id+'|'+s,
          vivo:id=>id===act&&id!=='quieto',pinta:id=>{const vivo=id===act&&id!=='quieto';return (c,t,ms)=>{
            // (la medida a la que Fichas.capa la va a pedir: si el obrero aún no la arma, se espera)
            const P=plano(o),espera=listo()?calienta(o,salida(Math.min(c.width*.78/P.W,c.height*.64/P.H),P)):motor();if(espera)return espera;
            Fichas.capa(c,o,{mov:id==='quieto'?undefined:id},vivo?((ms/1000)/Dibujo.LAZO)%1:.3);if(!vivo)Fichas.signoMov(c,id,'#f3eedd');return null;};}};
      }},
      {id:'guardar',nombre:'GUARDAR',icono:'guardar',fila:rail=>{
        const fila=A.div('viva est-ancha'),f=firmaSel();
        const b=teclaFicha(A,'guardar-mias',{llave:'guardar',sello:'G|'+JSON.stringify(o.e)+JSON.stringify(o.mas||null)+(o.pliego||'')+fondo(),pinta:c=>fichaDe(c,o,fondo()),texto:'GUARDAR EN MIS ESTAMPILLAS',
          desc:'Guardar este diseño en MIS ESTAMPILLAS',fn:async()=>{const ok=await guardaEnColeccion(o);if(ok&&b.isConnected){b.setAttribute('aria-pressed','true');b.querySelector('span').textContent='GUARDADA EN MIS ESTAMPILLAS';}}});
        fila.append(b,A.tecla('a-camara',{icono:'camara',texto:'USAR EN CÁMARA',desc:'Usar este diseño en la cámara (PRINT · TUYA)',fn:()=>aCamara(o),cls:'est-camara'}));
        void f;rail.append(fila);}},
    ];
  }
  function cambiaPliego(o,v){
    if((o.pliego||'1')===v)return;
    Lienzo.api.paso();if(v==='1')delete o.pliego;else o.pliego=v;asegura(o);
    // (si el pliego ya no cabe en la pieza, se achica: nunca crece)
    const a=Dibujo.formats[state.doc.format][2],P=plano(o),w=a>=1?1000*a:1000,h=a>=1?1000:1000/a,k=Math.min(.95*w/P.W,.95*h/P.H);
    if((o.escala||1)>k)o.escala=k;
    Lienzo.api.repinta();Lienzo.api.guarda();drawRail();
  }
  function abreTextos(campo){campoFoco=campo;try{Banda.ayuda.abreHoja('mando:textos');}catch(err){console.error(err);}}
  const mandos=o=>{const A=()=>Banda.ayuda;return [
    {id:'textos',nombre:'TEXTOS DE LA ESTAMPILLA',abre:cuerpo=>hojaTextos(cuerpo,o)},
    {id:'franjas',nombre:'COLOR DE CADA FRANJA',abre:cuerpo=>hojaFranjas(cuerpo,o,A())},
    {id:'fotos',nombre:'FOTO DE LA ESTAMPILLA',abre:cuerpo=>hojaFotos(cuerpo,o,A())},
    {id:'orden',nombre:'ORDEN DEL PLIEGO',abre:cuerpo=>hojaOrden(cuerpo,o)},
  ];};
  Lienzo.registra('estampilla',{nombre:'ESTAMPILLA',
    crea:o=>(o.diseno&&desdeDiseno(o.diseno))||{e:base(o.e||{})},
    caja:o=>{const P=plano(o);return {w:P.W,h:P.H};},dibuja,mandos,prepara});

  // ── EN LA PIEZA: tocar elige la del pliego; doble toque, sus textos ────────────────────────────────────────────
  let focoPendiente=null;
  (function enganchaArte(){
    const art=document.getElementById('art');if(!art)return;
    let abajo=null,ultimo=null;
    art.addEventListener('pointerdown',e=>{abajo=e.isPrimary?{x:e.clientX,y:e.clientY,t:performance.now(),id:e.pointerId}:null;},{passive:true});
    art.addEventListener('pointerup',e=>{
      const a=abajo;abajo=null;
      if(!a||a.id!==e.pointerId||Math.hypot(e.clientX-a.x,e.clientY-a.y)>10||performance.now()-a.t>450){ultimo=null;return;}
      if(typeof state==='undefined'||state.view!=='editor'||writing)return;
      const o=object();if(!o||o.tipo!=='estampilla'||!listo()){ultimo=null;return;}
      const r=art.getBoundingClientRect(),loc=Lienzo.api.aLocal(o,{px:(e.clientX-r.left)*art.width/r.width,py:(e.clientY-r.top)*art.height/r.height});
      const P=plano(o),x=loc.x+P.W/2,y=loc.y+P.H/2,i=P.rects.findIndex(q=>x>=q.x&&x<=q.x+q.w&&y>=q.y&&y<=q.y+q.h);
      if(i<0){ultimo=null;return;}
      if(cuantas(o)>1&&i!==selDe(o)){if(i)o.sel=i;else delete o.sel;Lienzo.api.repinta();Lienzo.api.guarda();drawRail();}
      const ahora=performance.now(),doble=ultimo&&ultimo.id===o.id&&ahora-ultimo.t<380&&Math.hypot(e.clientX-ultimo.x,e.clientY-ultimo.y)<30;
      if(!doble){ultimo={id:o.id,t:ahora,x:e.clientX,y:e.clientY};return;}
      ultimo=null;
      const R=P.rects[i],cajas=window.flipEtiqueta.hitBoxes(enUso(o)[i],R);
      const campo=Object.keys(cajas).find(k=>{const b=cajas[k];return x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;})||'nombre';
      abreTextos(campo);
    });
    art.addEventListener('touchend',()=>{const el=focoPendiente;focoPendiente=null;if(el&&el.isConnected&&document.activeElement!==el)el.focus({preventScroll:true});},{passive:true});
  })();

  // ── LA CATEGORÍA ESTAMPILLAS DE LA HOJA PEGATINA ───────────────────────────────────────────────────────────────
  function boton(el,llave,o,nombre,coloca){
    const b=document.createElement('button');b.type='button';b.className='bj-mini';b.setAttribute('aria-label','Estampilla '+nombre);b.title=nombre;
    const c=Fichas.lienzo('est-cat:'+llave,Math.round(84*dpr()),Math.round(80*dpr())),s=document.createElement('span');s.textContent=nombre;b.append(c,s);
    const fondo=Dibujo.paletteOf(state.doc)[1];
    Fichas.pide(c,'EC|'+JSON.stringify(o)+fondo,c2=>fichaDe(c2,o,fondo));
    b.onclick=coloca;el.append(b);return b;
  }
  const nombreDe=(m,o)=>String(m.nombre||o.e.nombre||'MÍA').toLocaleUpperCase('es').slice(0,18);
  function icono(cv){   // (la pestaña: una estampilla dibujada a mano, sin pedir el motor)
    const g=cv.getContext('2d'),w=cv.width,h=cv.height,sw=w*.46,sh=h*.74,x=(w-sw)/2,y=(h-sh)/2,r=Math.max(1.6,w*.028);
    g.clearRect(0,0,w,h);g.fillStyle='#ece0c7';g.fillRect(x,y,sw,sh);
    const fr=COLORES.ARCOIRIS;g.save();g.beginPath();g.rect(x+sw*.12,y+sh*.1,sw*.76,sh*.6);g.clip();
    fr.forEach((c,i)=>{g.fillStyle=c;g.beginPath();g.moveTo(x+sw*(1.1-i*.22),y);g.lineTo(x+sw*(1.32-i*.22),y);g.lineTo(x+sw*(.3-i*.22),y+sh);g.lineTo(x+sw*(.08-i*.22),y+sh);g.fill();});g.restore();
    g.globalCompositeOperation='destination-out';
    for(let u=x;u<=x+sw+.1;u+=sw/6){g.beginPath();g.arc(u,y,r,0,7);g.arc(u,y+sh,r,0,7);g.fill();}
    for(let v=y;v<=y+sh+.1;v+=sh/9){g.beginPath();g.arc(x,v,r,0,7);g.arc(x+sw,v,r,0,7);g.fill();}
    g.globalCompositeOperation='source-over';
  }
  Lienzo.bandeja()?.registraCategoria?.({id:'estampillas',nombre:'ESTAMPILLAS',icono,
    llena(cuerpo,{fila,cierra,reciente}){
      const el=fila('PLANTILLAS');
      for(const [id,nombre] of PLANTILLAS)boton(el,'p:'+id,{e:base({plantilla:id,seed:0x51ed270b})},nombre,()=>{reciente({id:'p:'+id,nombre});poner({e:{plantilla:id}},cierra);});
      // MIS ESTAMPILLAS: la colección guardada (la del laboratorio), la más nueva primero; un pliego entra entero
      const mias=coleccion(),el2=fila('MIS ESTAMPILLAS');
      if(!mias.length){const n=document.createElement('p');n.className='bj-nota';n.textContent='Las que guardes (MÁS › GUARDAR) aparecen aquí.';el2.append(n);}
      for(const m of mias){const o=desdeDiseno(m?.design);if(!o)continue;const nombre=nombreDe(m,o);
        boton(el2,'m:'+m.id,o,nombre,()=>{reciente({id:'m:'+m.id,nombre});poner({diseno:m.design},cierra);});}
    },
    reciente(el,r,s,cierra){
      if(r.id.startsWith('p:')){const id=r.id.slice(2);boton(el,'p:'+id,{e:base({plantilla:id,seed:0x51ed270b})},r.nombre,()=>poner({e:{plantilla:id}},cierra));return;}
      const m=coleccion().find(x=>'m:'+x.id===r.id),o=m&&desdeDiseno(m.design);if(o)boton(el,r.id,o,r.nombre,()=>poner({diseno:m.design},cierra));
    }});

  // ── ICONOS Y ESTILO PROPIOS (trazo simple, como los de banda.js) ───────────────────────────────────────────────
  function iconos(I){
    if(I.pliego)return;
    const T='fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
    const svg=p=>'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" '+T+'>'+p+'</svg>';
    I.pliego=svg('<rect x="3.5" y="3.5" width="7.5" height="7.5" rx=".8" stroke-dasharray="1.4 1.6"/><rect x="13" y="3.5" width="7.5" height="7.5" rx=".8" stroke-dasharray="1.4 1.6"/><rect x="3.5" y="13" width="7.5" height="7.5" rx=".8" stroke-dasharray="1.4 1.6"/><rect x="13" y="13" width="7.5" height="7.5" rx=".8" stroke-dasharray="1.4 1.6"/>');
    I.guardar=svg('<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/><path d="M12 7.5v6M9 10.5h6"/>');
    I.camara=svg('<path d="M3.5 8.5h3.5l2-2.5h6l2 2.5h3.5v10.5h-17z"/><circle cx="12" cy="13.5" r="3.4"/>');
    I.orden=svg('<path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>');
  }
  function estilo(){
    if(document.getElementById('estampillasEstilo'))return;
    const s=document.createElement('style');s.id='estampillasEstilo';
    s.textContent=`
#rail .viva>button.est-tecla{flex:1 1 0;flex-direction:row;justify-content:flex-start;gap:8px;padding:0 10px 0 6px;text-align:left;min-width:0}
#rail .viva>button.est-tecla canvas{flex:none;width:44px;height:44px;border-radius:6px;pointer-events:none}
#rail .viva>button.est-tecla span{white-space:normal;line-height:1.15;font-size:10.5px;text-align:left}
#rail .viva>button.est-tecla[aria-pressed=true]{background:var(--banda-tecla2);color:var(--banda-tinta)}
#rail .viva>button.est-camara{flex:1 1 0;flex-direction:row;gap:8px}
#rail .viva>button.est-foto{flex:0 0 56px}
.est-franjas{display:flex;flex-wrap:wrap;gap:6px;padding:2px 0 8px}
.est-franjas button{min-width:44px;min-height:44px;border-radius:10px;border:0;padding:0 10px;background:var(--banda-tecla2);color:var(--banda-tinta);font:700 10.5px/1 Chivo,system-ui,sans-serif;display:inline-flex;align-items:center;gap:4px}
.est-franjas button.est-franja{width:44px;padding:0;background:var(--c);box-shadow:inset 0 0 0 1px #0003}
.est-franjas button.est-franja[aria-pressed=true]{box-shadow:0 0 0 2px var(--hoja-fondo),0 0 0 4px var(--banda-activa)}
.est-hoja .viva{display:flex;gap:4px;height:52px;align-items:stretch;position:relative}
.est-hoja .viva>button{flex:0 0 44px;min-width:44px;min-height:44px;border:0;border-radius:10px;background:var(--banda-tecla2);color:var(--banda-tinta);display:grid;place-items:center;padding:0}
.est-hoja .viva>button.muestra2{background:transparent;position:relative}
.est-textos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:2px 0 10px}
.est-campo{display:flex;flex-direction:column;gap:3px;min-width:0}
.est-campo.ancho{grid-column:1/-1}
.est-campo>span{font:700 10px/12px Chivo,system-ui,sans-serif;letter-spacing:.1em;color:var(--banda-suave)}
.est-campo input,.est-campo textarea{box-sizing:border-box;width:100%;min-height:44px;padding:9px 10px;border-radius:10px;border:1px solid var(--banda-borde);background:var(--banda-tecla);color:var(--banda-tinta);font:650 16px/1.25 Chivo,system-ui,sans-serif;resize:none;outline:none;margin:0}
.est-campo input:focus,.est-campo textarea:focus{border-color:var(--banda-activa)}
.hoja2.est-escribe .est-campo:not(.en){display:none}
.hoja2.est-escribe .est-textos{grid-template-columns:1fr}
.est-orden{padding:2px 0 10px;display:flex;flex-direction:column;align-items:center}
.est-orden canvas{display:block;border-radius:12px;touch-action:none;background:var(--banda-tecla);cursor:grab}
.est-nota{font-size:12px;color:var(--banda-suave);margin:6px 2px 0;line-height:1.3;text-align:center}`;
    document.head.append(s);
  }

  return {motor,tintas,listo,pestanas,ficha:fichaDe,geo,plano,base,entra,diseno:aDiseno,desdeDiseno,guardaEnColeccion,
    estado:()=>({...cuenta,salidas:cuenta.salidas.slice(),cache:hechas.size,taller:taller.estado,delTaller:taller.hechas,tintas:conTintas(),grafica:window.flipEstampilla?.state?.()||null})};
})();
// El contrato con la app y con el resto de la página (CONTRATO §1): Estampilla.entra(diseño) → capa | null.
const Estampilla=Object.freeze({entra:(diseno)=>Estampillas.entra(diseno),listo:()=>Estampillas.motor()});
window.Estampilla=Estampilla;
