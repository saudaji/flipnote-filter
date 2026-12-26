'use strict';
(() => {
  const formas = [
    ['rect','RECTÁNGULO',390,220], ['redondo','REDONDEADO'], ['pildora','PÍLDORA',420,175],
    ['circulo','CÍRCULO'], ['elipse','ELIPSE',410,220], ['luna','MEDIA LUNA'], ['arco','ARCO',320,375],
    ['triangulo','TRIÁNGULO'], ['rombo','ROMBO'], ['hexagono','HEXÁGONO'],
    ['estrella4','ESTRELLA 4'], ['estrella5','ESTRELLA 5'], ['estrella8','ESTRELLA 8'],
    ['destello','DESTELLO'], ['cruz','CRUZ'], ['flecha','FLECHA',410,240], ['curva','FLECHA CURVA',380,270],
    ['linea','LÍNEA',420,18], ['puntos','LÍNEA PUNTEADA',420,18], ['onda','ONDA',410,120],
    ['zigzag','ZIGZAG',410,120], ['marco','MARCO',355,275], ['globo','GLOBO',340,265], ['corazon','CORAZÓN'], ['gota','GOTA',265,340]
  ];
  const adhesivos = [
    ['asterisco','ASTERISCO'], ['chispas','DESTELLOS'], ['sello','SELLO'], ['cinta','CINTA',410,155],
    ['etiqueta','ETIQUETA',385,215], ['subraya','SUBRAYADO',425,115], ['vuelta','CÍRCULO A MANO',380,285],
    ['tache','TACHE'], ['paloma','PALOMITA',350,280], ['senal','FLECHA A MANO',420,200],
    ['abre','¡'], ['cierra','!'], ['rayada','ESTRELLA RAYADA'], ['sol','SOL'], ['ojo','OJO',400,245],
    ['rayo','RAYO',255,360], ['burbuja','BURBUJA',350,280], ['numero','NUMERAL'], ['barras','CÓDIGO',375,210],
    ['banderin','BANDERÍN',390,245]
  ];
  // Retirar aquí solo quita la tecla. Las capas guardadas conservan su figura y su dibujante.
  const fueraDeBandeja=new Set(['cinta','subraya','vuelta','tache','senal','sello','barras']);
  const troqueladas = [
    ['vinil-orbita','ÓRBITA',345,269,'orbita'], ['vinil-flor','FLOR',280,280,'flor'],
    ['vinil-cometa','COMETA',330,245,'cometa'], ['vinil-lente','LENTE',345,215,'lente'],
    ['vinil-espejo','ESPEJO',255,297,'espejo'], ['vinil-onda','ONDA',350,218,'onda'],
    ['vinil-prisma','PRISMA',290,264,'prisma'], ['vinil-medallon','MEDALLÓN',265,265,'medallon'],
    ['vinil-nudo','NUDO',310,257,'nudo'], ['vinil-destello','DESTELLO',300,290,'destello']
  ];
  const rotuladas = [
    ['precio','PRECIO',365,235,'precio','39.00','TITULAR'], ['boleto','BOLETO',422,224,'boleto','ADMISIÓN','VERTICAL'],
    ['fecha-hoy','FECHA',396,200,'fecha','', 'VERTICAL'], ['hora-hoy','HORA',300,200,'hora','', 'SENAL'],
    ['cinta-rotulo','CINTA DE RÓTULO',420,150,'cinta','TOMA 01','CLARA'],
    ['matasellos','MATASELLOS',380,246,'matasellos','MÉXICO','GARGOLA'],
    ['gafete','GAFETE',316,287,'gafete','INVITADA','CLARA'], ['vitrina','VITRINA',375,260,'vitrina','Abierto','MODA',1]
  ];
  const papeleria = [
    ['papel-cinta','CINTA RASGADA',430,130,'cinta'], ['papel-nota','NOTA RASGADA',380,282,'nota'],
    ['papel-clip','CLIP',190,280,'clip'], ['papel-tachuela','TACHUELA',195,220,'tachuela'],
    ['papel-corte','MARCAS DE CORTE',365,284,'corte'], ['papel-registro','REGISTRO',283,283,'registro'],
    ['papel-esquinas','ESQUINAS DE FOTO',370,292,'esquinas'], ['papel-contactos','TIRA DE CONTACTOS',450,208,'contactos'],
    ['papel-timbre','PERFORADO DE TIMBRE',290,326,'timbre'], ['papel-barras','CÓDIGO DE BARRAS',390,197,'barras'],
    ['papel-entrada','MARGEN DE BOLETO',404,220,'margen'], ['papel-cuadricula','PAPEL CUADRICULADO',336,276,'cuadricula']
  ];
  const marcador = [
    ['pulso-subraya','SUBRAYADO',440,132,'subraya'], ['pulso-circulo','CÍRCULO A MANO',350,300,'circulo'],
    ['pulso-flecha','FLECHA A MANO',410,235,'flecha'], ['pulso-estrella','ESTRELLA A MANO',310,285,'estrella'],
    ['pulso-tache','TACHE',300,290,'tache'], ['pulso-garabato','GARABATO',370,280,'garabato']
  ];
  const nuevasPegatinas = Object.fromEntries([['vinil',troqueladas],['rotulo',rotuladas],['papel',papeleria],['trazo',marcador]].flatMap(([grupo,lista]) =>
    lista.map(([id,nombre,w,h,estilo,texto,letra,cursiva])=>[id,{grupo,nombre,w,h,estilo,texto,letra,cursiva}])));
  const recortes = [['entera','ENTERA'],['circulo','CÍRCULO'],['pildora','PÍLDORA'],['arco','ARCO'],
    ['estrella5','ESTRELLA'],['diagonal','DIAGONAL'],['paspartu','PASPARTÚ'],['instantanea','INSTANTÁNEA'],['rasgada','RASGADA']];
  const tau = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi,v));
  const caja = c => ({w:c.w,h:c.h});
  const abiertas = new Set(['linea','puntos','onda','zigzag']);
  const tinta = '#222222';
  function radio(n,interior,exterior=49,angulo=-Math.PI/2) {
    const p=new Path2D();
    for(let i=0;i<n*2;i++){
      const a=angulo+i*Math.PI/n, r=i%2?interior:exterior;
      if(i) p.lineTo(Math.cos(a)*r,Math.sin(a)*r);
      else p.moveTo(Math.cos(a)*r,Math.sin(a)*r);
    }
    p.closePath();return p;
  }
  const rutas = {
    luna:'M32 -45 C-12 -69 -58 -27 -48 15 C-39 55 9 61 43 29 C-7 43 -23 -19 32 -45Z',
    arco:'M-50 50V0 A50 50 0 0 1 50 0V50Z', triangulo:'M0 -50L50 50H-50Z',
    rombo:'M0 -50L50 0 0 50 -50 0Z',hexagono:'M-25 -50H25L50 0 25 50H-25L-50 0Z',
    destello:'M2 -50 Q5 -9 49 -1 Q7 5 -2 50 Q-5 8 -50 1 Q-8 -7 2 -50Z',
    cruz:'M-16 -50H16V-16H50V16H16V50H-16V16H-50V-16H-16Z',
    flecha:'M-50 -15H2V-50L50 0 2 50V15H-50Z',
    curva:'M-50 47 Q-51 -15 0 -25 L-2 -49 50 -16 7 22 5 -1 Q-31 2 -50 47Z',
    linea:'M-48 0H48', puntos:'M-48 0H48', onda:'M-49 0Q-37 -90 -24 0T1 0T26 0T49 0',
    zigzag:'M-49 33L-32 -38 -15 35 2 -37 19 35 36 -37 49 31',
    marco:'M-50 -50H50V50H-50ZM-38 -36V36H38V-36Z',
    globo:'M-36 -48H35Q50 -48 50 -30V18Q50 31 32 31H-4L-32 50 -25 31H-35Q-50 31 -50 14V-29Q-50 -48 -36 -48Z',
    corazon:'M0 48C-15 34 -50 10 -50 -15C-50 -48 -17 -58 0 -32C20 -58 50 -48 50 -16C50 9 15 34 0 48Z',
    gota:'M4 -50C-6 -24 -49 7 -46 22C-40 62 40 57 46 22C50 0 19 -26 4 -50Z',
    diagonal:'M-50 -20L50 -50V21L-50 50Z',
    rasgada:'M-50 -40L-43 -44 -37 -41 -27 -47 -18 -43 -9 -48 1 -43 10 -49 18 -44 28 -48 37 -42 50 -46V43L42 40 31 46 21 42 12 49 3 44 -6 47 -16 43 -26 48 -35 41 -44 45 -50 42Z'
  };
  const geometrias = new Map();
  function forma(c) {
    const {figura:id,w,h} = c, key=[id,w,h,c.redondeo,c.puntas].join('/');
    if(geometrias.has(key)) return geometrias.get(key);
    let p = new Path2D();
    if(id==='circulo'||id==='elipse') p.ellipse(0,0,50,50,0,0,tau);
    else if(id.startsWith('estrella')) p=radio(c.puntas || Number(id.slice(8)) || 5, id==='estrella4'?14:23);
    else if(id==='pildora'||id==='redondo') {
      const r=id==='pildora'?Math.min(w,h)/2:Math.min(w,h)*(c.redondeo??.24);
      p.roundRect(-50,-50,100,100,{x:r*100/w,y:r*100/h});
    } else if(rutas[id]) p=new Path2D(rutas[id]);
    else p.rect(-50,-50,100,100);
    const q=new Path2D(); q.addPath(p,{a:w/100,d:h/100});
    if(geometrias.size>=256) geometrias.clear();geometrias.set(key,q);return q;
  }
  function ficha(lista,id){return lista.find(f=>f[0]===id)||lista[0];}
  function base(lista,id){
    const [figura,nombre,w=320,h=320]=ficha(lista,id);
    return {figura,nombre,w,h};
  }
  const colorDe=e=>e?.paleta?.[1]||tinta;
  function creaFigura(o={},e){
    const c=base(formas,o.figura), color=colorDe(e), linea=abiertas.has(c.figura);
    return {...c,color:linea?null:color,contorno:linea?color:null,grosor:linea?12:8,
      redondeo:.24,puntas:c.figura.startsWith('estrella')?Number(c.figura.slice(8)):5,...o};
  }
  function linea(ctx,c){
    ctx.lineWidth=c.grosor;ctx.lineJoin='round';ctx.lineCap='round';
    ctx.setLineDash(c.figura==='puntos'?[.1,c.grosor*2.1]:[]);
  }
  function pintaFigura(ctx,c){
    const p=forma(c);
    if(c.color&&!abiertas.has(c.figura)){ctx.fillStyle=c.color;ctx.fill(p,'evenodd');}
    if(c.contorno||abiertas.has(c.figura)&&c.color){linea(ctx,c);ctx.strokeStyle=c.contorno||c.color;ctx.stroke(p);}
  }
  let contextoToque;
  function contextoDeToque(){
    return contextoToque ||= new OffscreenCanvas(1,1).getContext('2d');
  }
  function cercaDeTinta(path,x,y,relleno,grosor,holgura){
    const ctx=contextoDeToque();
    if(relleno&&ctx.isPointInPath(path,x,y,'evenodd'))return true;
    const ancho=grosor+2*Math.max(0,holgura);
    if(ancho<=0)return false;
    ctx.lineWidth=ancho;ctx.lineJoin='round';ctx.lineCap='round';
    return ctx.isPointInStroke(path,x,y);
  }
  function tocaFigura(c,x,y,entorno,holgura=0){
    const abierta=abiertas.has(c.figura),relleno=!!c.color&&!abierta,trazo=!!c.contorno||abierta&&!!c.color;
    if(!relleno&&!trazo)return false;
    linea(contextoDeToque(),c);
    return cercaDeTinta(forma(c),x,y,relleno,trazo?c.grosor:0,holgura);
  }
  // Siluetas cortadas a mano. Los huecos dejan pasar el color de la pieza.
  const cortes={
    asterisco:'M-11 -47L7 -49 9 -18 33 -38 45 -23 19 -5 48 4 41 23 12 13 22 44 1 49 -6 18 -25 44 -41 32 -21 6 -48 0 -43 -21 -15 -12Z',
    chispas:'M-12 -39Q-12 -6 17 1Q-11 3 -23 41Q-21 10 -48 3Q-20 0 -12 -39ZM32 -46Q31 -28 47 -22Q31 -21 25 -2Q25 -19 10 -23Q26 -26 32 -46ZM35 18L39 28 49 31 39 35 35 46 32 36 21 33 31 29Z',
    cinta:'M-49 -28L-43 -35 -48 -44 46 -49 42 -33 49 -25 43 -10 49 3 42 15 48 29 41 41 -47 49 -41 30 -48 21 -42 8 -49 -4 -43 -16Z M-39 -25L25 -36 -30 -21ZM-29 32L39 18 12 27Z',
    etiqueta:'M-49 -3L-25 -47 45 -41 49 36 -22 49Z M-30 -1A5 8 0 1 0 -20 -1A5 8 0 1 0 -30 -1Z M-8 -17L33 -22 34 -15 -8 -10Z M-8 -2L21 -6 21 -2 -8 3Z',
    subraya:'M-49 4Q-16 -45 46 -34L50 -21Q-4 -17 -43 23ZM-32 28Q5 -3 45 1L41 13Q10 10 -32 39Z',
    vuelta:'M39 -32C12 -66 -49 -38 -49 8C-47 60 27 57 45 15C63 -27 19 -53 -18 -33C13 -43 46 -22 36 7C23 44 -36 46 -41 13C-48 -19 -3 -51 39 -32Z',
    tache:'M-42 -33L-30 -45 -1 -13 32 -48 44 -35 11 -2 42 33 27 46 -4 11 -35 45 -48 30 -16 0Z M-30 -25L-6 -4 -18 -12Z',
    paloma:'M-47 -1L-37 -11 -15 12Q6 -16 45 -49L50 -38Q13 5 -11 47L-23 42Z',
    senal:'M-49 29Q-25 -31 22 -22L13 -45 49 -13 23 30 25 -5Q-13 -11 -45 42Z',
    abre:'M3 -49L26 -43 17 -26 -6 -29Z M-8 -17L15 -13 7 49 -29 39Z',
    cierra:'M-8 -49L27 -39 10 17 -10 13Z M-14 24L8 29 3 48 -20 42Z',
    ojo:'M-50 4Q-9 -67 49 -8Q15 56 -39 26ZM-35 3Q-10 -32 30 -12Q4 32 -35 3Z',
    rayo:'M-8 -50L43 -46 12 -7 45 -9 -30 50 -9 12 -43 18Z M-2 -38L22 -35 1 -31Z',
    burbuja:'M-46 -20Q-36 -53 5 -43Q38 -47 47 -17Q59 14 26 28L30 48 3 31Q-35 40 -45 13Q-50 -1 -46 -20Z M-27 -5L-17 -7 -16 4 -26 6Z M-6 -8L4 -10 5 1 -5 3Z M15 -11L25 -13 26 -2 17 0Z',
    banderin:'M-45 -49L49 -24 -19 22 -35 14 -30 48 -39 48Z M-33 -34L26 -21 -32 -25Z M-29 -3L-13 4 6 -11Z'
  };
  const sellos = new Map();
  function textoPropio(ctx,txt,x,y,ancho,alto){
    const t=globalThis.flipTipos;if(!t||!txt)return;
    const m=t.mide(txt,'TITULAR',{},100), k=Math.min(ancho/Math.max(1,m.ancho),alto/Math.max(1,m.alto));
    ctx.save();ctx.translate(x-(m.x+m.ancho/2)*k,y-(m.y+m.alto/2)*k);ctx.scale(k,k);
    ctx.fill(t.traza(txt,'TITULAR',{},100));ctx.restore();
  }
  function disco(p,x,y,r){p.moveTo(x+r,y);p.arc(x,y,r,0,tau);}
  function pegatinaBase(id){
    if(sellos.has(id))return sellos.get(id);
    let p=new Path2D(cortes[id]||'');
    if(id==='sello'){p=radio(32,44,49);disco(p,0,0,41);disco(p,0,0,22);disco(p,0,0,18);p.addPath(radio(4,5,15));}
    if(id==='numero'){p=radio(18,44,48);disco(p,0,0,38);disco(p,0,0,35);disco(p,0,0,32);}
    if(id==='ojo'){disco(p,-1,-2,13);disco(p,2,-6,4);}
    if(id==='rayada'){
      p=radio(5,24);const bandas=new Path2D();
      for(let y=-45;y<46;y+=10){bandas.moveTo(-55,y);bandas.lineTo(55,y-20);bandas.lineTo(55,y-16);bandas.lineTo(-55,y+4);bandas.closePath();}
      sellos.set('bandas',bandas);
    }
    if(id==='sol'){p=radio(14,31,49);disco(p,0,0,25);disco(p,0,0,20);disco(p,4,-3,12);}
    if(id==='barras'){
      let x=-45,i=0;while(x<43){const w=[1,4,2,5,1,2,3][i%7];p.rect(x,-40+(i%3)*1.6,w,65+(i%5===0?12:0));x+=w+[2,1,3][i%3];i++;}
      p.rect(-44,43,56,2);p.rect(21,42,21,3);
    }
    sellos.set(id,p);return p;
  }
  const textosFabrica={sello:'HECHO A MANO · ',numero:'07'};
  function textoPegatina(c,valor){
    const texto=String(valor??'').replace(/[\r\n]+/g,' ');
    return texto.trim()?Array.from(texto).slice(0,c.figura==='numero'?3:24).join(''):(c.textoInicial??textosFabrica[c.figura]);
  }

  const vinilos = {
    flor:'M0-37C10-56 34-46 31-27C53-34 57-7 39 2C57 13 42 37 23 30C20 55-5 52-11 33C-31 51-48 35-39 16C-59 5-53-16-32-19C-36-42-16-53 0-37Z',
    cometa:'M-46 30L-18 6-37-8-12-14 14-43 21-21 48-31 34-6 42 19 18 15-6 42-10 22Z',
    destello:'M-8-44C0-18 11-9 44-11C15 2 7 6 12 37C-2 17-11 9-41 13C-17 2-15-12-8-44Z M34-42L37-34 46-31 37-26 34-17 30-26 21-30 29-35Z'
  };
  const adornosVinil={
    flor:'M-18 0C-19-29 24-26 22 0C21 25-17 30-18 0Z', cometa:'M-11 14L14-18 19-7 33-13 20 3',
    medallon:'M-25-17L23-23 29 13-24 22Z', destello:'M-18 4L-3-2 0-18 5 0 20-2 7 5 9 17Z'
  };
  const troqueles=new Map(), cintaRota='M-44-35L-38-48-29-42-24-49-15-43-7-47 3-43 10-46 23-42 31-48 39-43 46-49 44-34 49-24 43-13 48-3 44 8 49 20 43 32 48 43 37 47 27 42 19 48 10 43-2 47-14 43-23 48-31 43-45 48-40 35-46 26-41 14-48 4-41-8-49-20Z';
  const segmentosTrazo={
    subraya:[[[-44,18],[-10,-12],[25,-22],[44,-15]],[[-27,35],[5,13],[29,11]]],
    circulo:[[[19,-36],[-8,-42],[-38,-19],[-41,11],[-20,33],[11,40],[37,25],[42,-4],[27,-29],[3,-32]]],
    flecha:[[[-42,32],[-25,1],[5,-18],[37,-11]],[[21,-34],[43,-12],[22,13]]],
    estrella:[[[4,-41],[14,-12],[42,-15],[24,6],[31,34],[5,18],[-17,40],[-14,12],[-43,-2],[-14,-11],[4,-41]]],
    tache:[[[-34,-35],[-17,-19],[9,11],[38,35]],[[34,-41],[13,-20],[-11,11],[-40,34]]],
    garabato:[[[-43,17],[-20,-28],[2,-24],[-19,23],[-4,28],[31,-19],[44,-15],[26,29],[43,31]]]
  };
  function azarPegatina(n){return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
  function pluma(estilo,semilla){
    const clave=`${estilo}:${semilla}`, existente=troqueles.get(clave);if(existente)return existente;
    const p=new Path2D(),r=azarPegatina((semilla+117)*3701);
    for(const original of segmentosTrazo[estilo]){
      const puntos=original.map(([x,y])=>[x+(r()-.5)*5,y+(r()-.5)*6]), a=[],b=[];
      const presión=.9+r()*.26, fase=r()*tau, n=(puntos.length-1)*7;
      for(let i=0;i<=n;i++){
        const j=Math.min(puntos.length-2,Math.floor(i/7)), t=i/7-j;
        const [p0,p1,p2,p3]=[puntos[Math.max(0,j-1)],puntos[j],puntos[j+1],puntos[Math.min(puntos.length-1,j+2)]];
        const pos=d=>.5*(2*p1[d]+(p2[d]-p0[d])*t+(2*p0[d]-5*p1[d]+4*p2[d]-p3[d])*t*t+(-p0[d]+3*p1[d]-3*p2[d]+p3[d])*t*t*t);
        const dx=p2[0]-p1[0],dy=p2[1]-p1[1], k=1/(Math.hypot(dx,dy)||1);
        const w=(1.4+Math.sin(Math.PI*i/n)**.6*(4+2*Math.sin(fase+i*.23)))*presión;
        const x=pos(0),y=pos(1);a.push([x-dy*k*w,y+dx*k*w]);b.push([x+dy*k*w,y-dx*k*w]);
      }
      p.moveTo(...a[0]);for(const [x,y] of [...a.slice(1),...b.reverse()])p.lineTo(x,y);p.closePath();
    }
    troqueles.set(clave,p);return p;
  }
  const rellena=(ctx,p,tinta)=>{ctx.fillStyle=tinta;ctx.fill(p,'evenodd');};
  const recta=(x,y,w,h,r=0)=>{const p=new Path2D();p.roundRect(x,y,w,h,r);return p;};
  function trazoFino(ctx,p,tinta,w=1.5){ctx.strokeStyle=tinta;ctx.lineWidth=w;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(p);}

  function rgbPegatina(color){
    const hex=/^#([\da-f]{3}|[\da-f]{6})$/i.exec(color)?.[1];
    if(!hex)return [38,34,32];
    const n=parseInt(hex.length===3?hex.replace(/./g,v=>v+v):hex,16);
    return [n>>16,n>>8&255,n&255];
  }
  function mezclaPegatina(a,b,t){
    const rgb=rgbPegatina(b);
    return '#'+rgbPegatina(a).map((v,i)=>Math.round(v+(rgb[i]-v)*t).toString(16).padStart(2,'0')).join('');
  }
  function luzPegatina(color){
    const [r,g,b]=rgbPegatina(color).map(v=>{const n=v/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});
    return .2126*r+.7152*g+.0722*b;
  }
  function tintaLegible(tinta,papel){
    const fondo=luzPegatina(papel), contraste=color=>{const l=luzPegatina(color);return (Math.max(fondo,l)+.05)/(Math.min(fondo,l)+.05);};
    if(contraste(tinta)>=4.5)return tinta;
    const polo=fondo>.18?'#100e17':'#fffefa';
    for(const t of [.35,.55,.75,.92]){const color=mezclaPegatina(tinta,polo,t);if(contraste(color)>=4.5)return color;}
    return polo;
  }
  function papelConOrilla(ctx,p,papel){
    const claro=luzPegatina(papel)>.35, perfil=mezclaPegatina(papel,claro?'#342d35':'#e9e2d9',claro?.39:.56);
    ctx.save();ctx.translate(.8,2.4);ctx.globalAlpha*=claro?.27:.46;rellena(ctx,p,'#120e17');trazoFino(ctx,p,'#120e17',1.9);ctx.restore();
    rellena(ctx,p,papel);trazoFino(ctx,p,perfil,1.15);
  }

  const siluetasVinil={
    orbita:'M-43 12Q-36 4-27 0A29 29 0 0 1 25-25Q45-31 47-19Q49-8 29 4A29 29 0 0 1-21 26Q-44 35-46 25Q-48 19-43 12Z',
    lente:'M-42-21H-25L-17-35H13L24-21H35Q43-21 43-12V25Q43 36 34 36H-35Q-44 36-44 26V-12Q-44-21-42-21Z',
    espejo:'M-31-18C-31-35-18-44 0-44C18-44 31-35 31-18C31 1 20 11 10 14L9 35Q9 43 0 43Q-9 43-9 35L-10 14C-20 11-31 1-31-18Z',
    onda:'M-44 32Q-33 12-20-13Q-3-44 24-41Q38-40 45-29Q48-20 40-19Q32-30 21-23Q12-16 18-5Q24 6 36 4L45 8V31Q20 40-4 32Q-26 40-44 32Z',
    prisma:'M-43-16L-29-36H29L43-16L0 43Z',
    nudo:'M-8-11C-26-19-45-37-45-19L-44 10C-44 18-32 17-20 14L-25 40-11 33 0 43 9 16 20 39 26 30 37 33 27 12C38 15 45 12 45 3V-20C45-37 25-23 8-11Q0-19-8-11Z'
  };
  function bandasVinil(ctx,c1,c2,c3){
    const brillo=ctx.createLinearGradient(-31,-32,27,32);
    for(const [t,c] of [[0,c1],[.25,c2],[.44,c3],[.57,c1],[.81,c2],[1,c3]])brillo.addColorStop(t,c);
    return brillo;
  }
  function elipseVinil(x,y,rx,ry=rx){const p=new Path2D();p.ellipse(x,y,rx,ry,0,0,tau);return p;}
  function tramaVinil(ctx,ruta,tinta){
    ctx.save();ctx.clip(ruta);ctx.globalAlpha*=.39;
    const p=new Path2D();
    for(let y=-36;y<40;y+=4.8)for(let x=-45;x<46;x+=4.8)disco(p,x+(Math.round(y/4.8)&1)*2.4,y,1.1);
    rellena(ctx,p,tinta);ctx.restore();
  }
  function vinilConSujeto(ctx,c,estilo,a,b,papel){
    let p=troqueles.get(estilo);
    if(!p){p=new Path2D(siluetasVinil[estilo]);troqueles.set(estilo,p);}
    const forma=new Path2D(), mínimo=Math.min(c.w,c.h), borde='#fffaf1';
    forma.addPath(p,{a:c.w/100,d:c.h/100});
    ctx.save();
    ctx.save();ctx.translate(mínimo*.007,mínimo*.029);ctx.globalAlpha*=.37;
    rellena(ctx,forma,'#18131f');trazoFino(ctx,forma,'#18131f',mínimo*.086);ctx.restore();
    trazoFino(ctx,forma,borde,mínimo*.089);rellena(ctx,forma,borde);
    ctx.save();ctx.scale(c.w/100,c.h/100);ctx.clip(p);
    const noche=mezclaPegatina(a,'#101522',.71), clara=mezclaPegatina(b,papel,.67), metal=mezclaPegatina(b,'#b8d2dd',.57);
    if(estilo==='orbita'){
      rellena(ctx,p,bandasVinil(ctx,metal,clara,b));
      rellena(ctx,elipseVinil(0,-5,27,30),bandasVinil(ctx,mezclaPegatina(a,'#191529',.18),b,clara));
      const anillo=new Path2D('M-42 23C-33 31 35 3 42-19C38-9 5 9-15 18C-29 24-39 27-42 23Z');
      rellena(ctx,anillo,bandasVinil(ctx,clara,metal,borde));
      trazoFino(ctx,new Path2D('M-39 18C-22 22 19 3 38-15'),noche,1.6);
      const cráteres=new Path2D();for(const [x,y,r] of [[-10,-19,3],[8,4,4],[-16,1,1.5],[10,-24,1.8]])disco(cráteres,x,y,r);
      ctx.globalAlpha*=.32;rellena(ctx,cráteres,noche);
    }else if(estilo==='lente'){
      rellena(ctx,p,bandasVinil(ctx,metal,clara,a));
      rellena(ctx,recta(-42,-9,84,29),noche);
      rellena(ctx,recta(-35,-18,13,7,1.7),clara);rellena(ctx,recta(19,-18,14,7,1.7),borde);
      rellena(ctx,elipseVinil(0,5,23,25),bandasVinil(ctx,clara,metal,borde));
      rellena(ctx,elipseVinil(0,5,17,19),noche);
      rellena(ctx,elipseVinil(0,5,11,13),bandasVinil(ctx,a,metal,noche));
      trazoFino(ctx,new Path2D('M-7-1Q-4-7 3-5'),borde,1.9);
    }else if(estilo==='espejo'){
      rellena(ctx,p,bandasVinil(ctx,noche,metal,clara));
      rellena(ctx,elipseVinil(0,-17,25,23),bandasVinil(ctx,metal,'#fbfff8',mezclaPegatina(a,metal,.5)));
      trazoFino(ctx,elipseVinil(0,-17,23,21),noche,1.5);
      trazoFino(ctx,new Path2D('M-12-18L-1-27M0-15L10-22M0 23V35'),borde,2.5);
    }else if(estilo==='onda'){
      rellena(ctx,p,mezclaPegatina(a,metal,.32));
      const agua=new Path2D('M-43 30Q-20 24-16 4Q-15 12 3 17Q17 22 28 16Q38 13 45 14V32Q22 39-3 32Q-25 39-43 30Z');
      rellena(ctx,agua,noche);tramaVinil(ctx,agua,clara);
      rellena(ctx,new Path2D('M-14-18Q4-45 25-40Q39-39 45-28Q46-19 39-19Q32-20 29-25Q23-30 15-25Q8-30-1-19Q-5-15-14-18Z'),borde);
      trazoFino(ctx,new Path2D('M-29 22Q-20 11-16-3M-4 20Q11 31 29 22'),metal,2.5);
    }else if(estilo==='prisma'){
      rellena(ctx,p,bandasVinil(ctx,metal,clara,mezclaPegatina(a,b,.35)));
      rellena(ctx,new Path2D('M-43-16H-18L0 43Z M18-16H43L0 43Z'),mezclaPegatina(a,noche,.24));
      rellena(ctx,new Path2D('M-29-36H-12L-18-16Z M12-36H29L18-16Z'),borde);
      trazoFino(ctx,new Path2D('M-43-16H43M-12-36L-18-16 0 43 18-16 12-36M-18-16L0-34 18-16'),clara,1.7);
    }else{
      rellena(ctx,p,b);tramaVinil(ctx,new Path2D('M-43-17Q-28-30-7-9Q-16 0-42 8Z M13 1Q29-25 45-20V9Q28 14 13 1Z'),clara);
      rellena(ctx,new Path2D('M-17 8Q-33 14-44 10L-38 3Q-22-5-10-4Z M11 7Q24-1 43 7L38 13Q25 16 11 7Z M-16 17L-24 36-10 28Z M14 16L26 31 20 20Z'),noche);
      rellena(ctx,recta(-12,-13,24,28,7),mezclaPegatina(a,papel,.35));
      trazoFino(ctx,new Path2D('M-6-7Q1-11 7-7M-34-14Q-27-14-18-9M31-16L21-9'),clara,2.4);
    }
    ctx.restore();ctx.restore();
  }
  function vinil(ctx,estilo,a,b,papel){
    if(!troqueles.has(estilo))troqueles.set(estilo,estilo==='medallon'?radio(21,38,43):new Path2D(vinilos[estilo]));
    const p=troqueles.get(estilo);
    ctx.save();ctx.translate(1.8,3.1);ctx.globalAlpha*=.24;trazoFino(ctx,p,a,10);rellena(ctx,p,a);ctx.restore();
    trazoFino(ctx,p,papel,9);rellena(ctx,p,papel);rellena(ctx,p,a);
    ctx.save();ctx.clip(p,'evenodd');
    const marca=new Path2D(adornosVinil[estilo]);
    if(['flor','medallon','destello'].includes(estilo))rellena(ctx,marca,b);
    else trazoFino(ctx,marca,b,3);
    ctx.globalAlpha*=.44;const brillo=ctx.createLinearGradient(-34,-32,35,17);
    brillo.addColorStop(.24,'transparent');brillo.addColorStop(.52,papel);brillo.addColorStop(.72,'transparent');
    ctx.fillStyle=brillo;ctx.fillRect(-49,-49,98,98);ctx.restore();
  }
  function perfora(p,x,y,w,h,paso=9,r=2){
    for(let u=x;u<=x+w;u+=paso){disco(p,u,y,r);disco(p,u,y+h,r);}
    for(let v=y+paso;v<y+h;v+=paso){disco(p,x,v,r);disco(p,x+w,v,r);}
    return p;
  }
  function barrasImpresas(ctx,a,x,y,h,semilla){
    const p=new Path2D(),rand=azarPegatina(semilla+642);
    for(let v=0;v<74;){const w=1+Math.floor(rand()*3);p.rect(x+v,y,w,h-(v%11===0?0:4));v+=w+(rand()<.7?1:2);}
    rellena(ctx,p,a);
  }
  function papelPegatina(ctx,estilo,a,b,papel,semilla){
    const p=new Path2D(), líneas=new Path2D();
    if(estilo==='cinta'||estilo==='nota'){
      const recorte=new Path2D(cintaRota);ctx.save();if(estilo==='cinta')ctx.globalAlpha*=.58;
      if(estilo==='cinta')rellena(ctx,recorte,b);else papelConOrilla(ctx,recorte,papel);
      ctx.clip(recorte);ctx.globalAlpha*=.37;
      for(let i=-47;i<48;i+=estilo==='cinta'?9:13){líneas.moveTo(-49,i);líneas.lineTo(49,i-2);}
      trazoFino(ctx,líneas,a,1.1);ctx.restore();return;
    }
    if(estilo==='clip'){
      const clip=new Path2D('M10 29L10-23C10-44-24-47-28-22L-28 29C-28 54 25 56 25 22L25-13C25-29-4-31-4-9L-4 27');
      trazoFino(ctx,clip,a,9);ctx.translate(-.7,-1);trazoFino(ctx,clip,b,5);trazoFino(ctx,clip,papel,1);return;
    }
    if(estilo==='tachuela'){
      trazoFino(ctx,new Path2D('M-2-9L-23 41 0 18'),a,5);p.ellipse(-23,34,17,3,-.3,0,tau);rellena(ctx,p,b);
      rellena(ctx,new Path2D('M-22-13C-31-40 21-52 30-28L30-15C29 10-23 10-22-13Z'),a);
      rellena(ctx,new Path2D('M-24-19C-28-43 18-49 27-29C26-10-13-5-24-19Z'),b);
      trazoFino(ctx,new Path2D('M-16-24Q-9-36 10-34'),papel,3);return;
    }
    if(estilo==='corte'||estilo==='esquinas'){
      for(const x of [-1,1])for(const y of [-1,1]){
        const q=new Path2D();q.moveTo(x*42,y*19);q.lineTo(x*42,y*40);q.lineTo(x*18,y*40);
        if(estilo==='esquinas'){q.lineTo(x*41,y*18);q.closePath();rellena(ctx,q,b);trazoFino(ctx,q,a,1.8);}else trazoFino(ctx,q,a,2.7);
      }return;
    }
    if(estilo==='registro'){
      for(const r of [28,17,7])disco(p,0,0,r);trazoFino(ctx,p,a,1.8);
      líneas.moveTo(-43,0);líneas.lineTo(43,0);líneas.moveTo(0,-43);líneas.lineTo(0,43);trazoFino(ctx,líneas,b,2);return;
    }
    if(estilo==='contactos'||estilo==='margen'){
      const banda=recta(-47,-37,94,74,3);
      if(estilo==='contactos')for(let i=0;i<3;i++)banda.rect(-39+i*27,-20,22,41);
      else {banda.rect(-29,-26,58,52);for(let i=-27;i<32;i+=9){disco(banda,-38,i,2.2);disco(banda,38,i,2.2);}}
      for(let i=-39;i<41;i+=6)for(const y of [-32,27])banda.roundRect(i,y,3,4,1);
      if(estilo==='contactos')rellena(ctx,banda,a);
      else{
        papelConOrilla(ctx,banda,papel);
        trazoFino(ctx,new Path2D('M-29-30H29M-29 30H29'),b,1.4);
      }return;
    }
    if(estilo==='timbre'){
      papelConOrilla(ctx,perfora(recta(-40,-42,80,84,3),-40,-42,80,84),papel);
      trazoFino(ctx,recta(-30,-31,60,62,2),a,1.8);trazoFino(ctx,recta(-26,-27,52,54,2),b,1);return;
    }
    papelConOrilla(ctx,recta(-46,-39,92,78,3),papel);
    if(estilo==='barras'){barrasImpresas(ctx,tintaLegible(a,papel),-37,-27,44,semilla);trazoFino(ctx,new Path2D('M-35 28H-14M-9 28H9M14 28H35'),b,1.2);return;}
    for(let i=-36;i<=36;i+=9){líneas.moveTo(i,-36);líneas.lineTo(i,35);líneas.moveTo(-42,i);líneas.lineTo(42,i);}
    trazoFino(ctx,líneas,b,.7);trazoFino(ctx,new Path2D('M-26-37V37'),a,1.6);
  }
  const promesasTipografía=new Map(),rótulos=new Map();
  function preparaPegatina(c){
    const id=nuevasPegatinas[c.figura]?.letra;
    if(!id)return;
    const f=globalThis.flipTipos?.familias().find(v=>v.id===id);
    if(!f||f.lista)return;
    if(!promesasTipografía.has(id))promesasTipografía.set(id,f.carga().finally(()=>promesasTipografía.delete(id)));
    return promesasTipografía.get(id);
  }
  function letrasPegatina(ctx,texto,id,cursiva,x,y,w,h,tinta){
    const tipos=globalThis.flipTipos;if(!tipos||!texto)return;
    const f=tipos.familias().find(v=>v.id===id), familia=f?.lista?id:'TITULAR', llave=[familia,cursiva,texto].join('/');
    let dato=rótulos.get(llave);
    if(!dato){const ejes={cursiva:cursiva||0},m=tipos.mide(texto,familia,ejes,100);
      dato={m,path:tipos.traza(texto,familia,ejes,100)};if(rótulos.size>=128)rótulos.delete(rótulos.keys().next().value);rótulos.set(llave,dato);}
    const {m,path}=dato,k=Math.min(w/Math.max(1,m.ancho),h/Math.max(1,m.alto));
    ctx.save();ctx.translate(x-(m.x+m.ancho/2)*k,y-(m.y+m.alto/2)*k);ctx.scale(k,k);ctx.fillStyle=tinta;ctx.fill(path);ctx.restore();
  }
  function rotulo(ctx,f,c,a,b,papel){
    const estilo=f.estilo, texto=textoPegatina(c,c.texto);
    let x=0,y=0,w=77,h=43,tinta=tintaLegible(a,papel);
    if(estilo==='precio'){
      const q=new Path2D('M-47-1L-24-41H42Q47-41 47-35V35Q47 41 42 41H-24Z');disco(q,-33,0,5.3);papelConOrilla(ctx,q,papel);
      trazoFino(ctx,new Path2D('M-20-30H37M-20 31H37'),b,1.25);x=9;w=67;h=51;
    }else if(estilo==='boleto'){
      const q=new Path2D('M-42-42H42Q47-42 47-37V-7A7 7 0 0 0 47 7V37Q47 42 42 42H-42Q-47 42-47 37V7A7 7 0 0 0-47-7V-37Q-47-42-42-42Z');
      papelConOrilla(ctx,q,papel);
      ctx.setLineDash([2,2]);trazoFino(ctx,new Path2D('M-37 19H37'),b,1.5);ctx.setLineDash([]);
      barrasImpresas(ctx,b,-36,25,8,3);y=-8;w=77;h=39;
    }else if(estilo==='fecha'||estilo==='hora'){
      papelConOrilla(ctx,recta(-46,-41,92,82,7),papel);trazoFino(ctx,new Path2D('M-40-11H40'),b,1.35);
      letrasPegatina(ctx,f.nombre,'TITULAR',0,0,-25,40,11,tinta);y=12;h=40;w=80;
    }else if(estilo==='cinta'){
      papelConOrilla(ctx,new Path2D(cintaRota),a);trazoFino(ctx,new Path2D('M-41-36H40M-40 37H43'),b,1.45);
      tinta=tintaLegible(papel,a);w=81;h=56;
    }else if(estilo==='matasellos'){
      const aro=new Path2D();disco(aro,-13,0,35);disco(aro,-13,0,40);trazoFino(ctx,aro,b,1.5);
      for(const n of [-14,-5,4,13])trazoFino(ctx,new Path2D(`M23 ${n}Q34 ${n-6} 46 ${n}`),b,1.7);
      x=-13;w=70;h=37;tinta=a;
    }else if(estilo==='gafete'){
      const q=recta(-44,-46,88,92,5);q.roundRect(-10,-39,20,5,2);papelConOrilla(ctx,q,papel);
      rellena(ctx,recta(-39,-27,78,9,2),b);trazoFino(ctx,new Path2D('M-32 32H32M-32 37H18'),b,1.2);y=7;w=77;h=45;
    }else{
      papelConOrilla(ctx,recta(-45,-41,90,82,13),papel);trazoFino(ctx,recta(-40,-36,80,72,10),b,1.4);
      const p=radio(4,1.8,5.5);ctx.save();ctx.translate(0,-24);rellena(ctx,p,tinta);ctx.restore();y=8;w=73;h=46;
    }
    letrasPegatina(ctx,texto,f.letra,f.cursiva,x,y,w,h,tinta);
  }
  function nuevaTintaPegatina(ctx,c,f,e){
    const pal=e?.paleta||[], a=c.color||pal[1]||tinta, b=c.color2||pal[2]||'#9b522e', papel=c.borde||pal[0]||'#f5ede0';
    if(f.grupo==='vinil'&&Object.hasOwn(siluetasVinil,f.estilo)){vinilConSujeto(ctx,c,f.estilo,a,b,papel);return;}
    ctx.save();ctx.scale(c.w/100,c.h/100);
    if(f.grupo==='vinil')vinil(ctx,f.estilo,a,b,papel);
    else if(f.grupo==='papel')papelPegatina(ctx,f.estilo,a,b,papel,c.semilla||0);
    else if(f.grupo==='trazo')rellena(ctx,pluma(f.estilo,((c.semilla||0)%3+3)%3),a);
    else rotulo(ctx,f,c,a,b,papel);
    ctx.restore();
  }
  function fechaPegatina(estilo){
    const ahora=new Date();
    if(estilo==='hora')return new Intl.DateTimeFormat('es-MX',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ahora);
    const meses=['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
    return `${ahora.getDate()} ${meses[ahora.getMonth()]} ${ahora.getFullYear()}`;
  }
  function tocaPegatina(c,x,y,entorno,holgura=0){
    if(!globalThis.flipTipos)return false;
    const f=nuevasPegatinas[c.figura];
    if(f?.grupo==='trazo'){
      const path=new Path2D();path.addPath(pluma(f.estilo,((c.semilla||0)%3+3)%3),{a:c.w/100,d:c.h/100});
      contextoDeToque().setLineDash([]);
      return cercaDeTinta(path,x,y,true,0,holgura);
    }
    if(c.figura!=='vuelta'&&c.figura!=='subraya')return Math.abs(x)<=c.w/2+holgura&&Math.abs(y)<=c.h/2+holgura;
    const path=new Path2D();path.addPath(pegatinaBase(c.figura),{a:c.w/100,d:c.h/100});
    contextoDeToque().setLineDash([]);
    return cercaDeTinta(path,x,y,true,0,holgura);
  }
  function pintaPegatina(ctx,c,t,e){
    if(!globalThis.flipTipos)return;
    const f=nuevasPegatinas[c.figura];
    if(f){
      if(f.letra && e?.vista && Lienzo.api){const pendiente=preparaPegatina(c);if(pendiente&&!pendiente.repinta){pendiente.repinta=true;pendiente.then(()=>Lienzo.api?.repinta?.(),()=>{});}}
      nuevaTintaPegatina(ctx,c,f,e);return;
    }
    const id=c.figura;ctx.save();ctx.scale(c.w/100,c.h/100);ctx.fillStyle=c.color||tinta;
    const p=pegatinaBase(id);
    if(id==='rayada'){ctx.clip(p);ctx.fill(sellos.get('bandas'));ctx.lineWidth=7;ctx.strokeStyle=ctx.fillStyle;ctx.stroke(p);}
    else ctx.fill(p,'evenodd');
    if(id==='numero')textoPropio(ctx,textoPegatina(c,c.texto),0,0,44,40);
    if(id==='sello'){
      const chars=Array.from(textoPegatina(c,c.texto));
      chars.forEach((ch,i)=>{ctx.save();ctx.rotate(i*tau/chars.length);textoPropio(ctx,ch,0,-31,Math.min(13,160/chars.length),12);ctx.restore();});
    }ctx.restore();
  }
  function creaPegatina(o={},e){
    const f=nuevasPegatinas[o.figura];
    if(f){
      const pal=e?.paleta||[], capa={figura:o.figura,nombre:f.nombre,w:f.w,h:f.h,color:colorDe(e),semilla:0,...o};
      if(f.grupo!=='trazo'){capa.color2=o.color2??pal[2]??'#9b522e';capa.borde=o.borde??pal[0]??'#f5ede0';}
      if(f.grupo==='rotulo'){
        capa.textoInicial=o.textoInicial??(f.texto||fechaPegatina(f.estilo));
        capa.texto=textoPegatina(capa,o.texto);
      }
      return capa;
    }
    const c=base(adhesivos,o.figura);
    const capa={...c,color:colorDe(e),...o};
    if(textosFabrica[c.figura])capa.texto=textoPegatina(c,o.texto);
    return capa;
  }
  function creaGrafico(o={},e){
    return {generador:'reticula',semilla:37,colores:[...(e?.paleta||['#f4efe1',tinta,'#b22a12','#374d42','#ffffff'])],w:390,h:315,...o};
  }
  function pintaGrafico(ctx,c,t,e){
    const kit=globalThis.flipGraficos;if(!kit)return;
    const box={x:-c.w/2,y:-c.h/2,w:c.w,h:c.h};
    const ajustes={tinta2:'apoyo',texto:c.generador==='texto-reparto'?'AIRE LIBRE':'LIBRE',grosor:2.5};
    if(c.generador==='umbral'&&c.fotoId){ajustes.fuente=e.imagen(c.fotoId);ajustes.fuenteCaja=box;}
    if(c.generador==='texto-reparto')ajustes.forma=1;
    kit.pinta(ctx,c.generador,ajustes,box,c.colores,c.semilla,t);
  }
  function medidasFoto(img,id){
    const w=img?.naturalWidth||img?.width||480,h=img?.naturalHeight||img?.height||360;
    const aspecto={entera:w/h,circulo:1,pildora:1.85,arco:.84,estrella5:1,diagonal:1.45,paspartu:1.25,instantanea:.85,rasgada:1.32}[id]||1;
    return {w:430*Math.min(1,aspecto),h:430/Math.max(1,aspecto)};
  }
  function creaRecorte(o={}){
    const id=o.figura||'entera';
    return {figura:id,nombre:ficha(recortes,id)[1],fotoId:null,...medidasFoto(null,id),encuadre:{x:0,y:0,zoom:1},borde:null,grosor:6,...o};
  }
  function ventana(c){
    if(c.figura==='instantanea')return {w:c.w*.86,h:c.h*.72,y:-c.h*.075};
    if(c.figura==='paspartu')return {w:c.w*.78,h:c.h*.75,y:0};
    return {w:c.w,h:c.h,y:0};
  }
  function cobertura(c,img){
    const v=ventana(c),iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
    const k=Math.max(v.w/iw,v.h/ih)*clamp(c.encuadre.zoom,1,8);
    const w=iw*k,h=ih*k;
    return {w,h,x:clamp(c.encuadre.x*c.w,(v.w-w)/2,(w-v.w)/2),y:clamp(c.encuadre.y*c.h,(v.h-h)/2,(h-v.h)/2)};
  }
  function pintaRecorte(ctx,c,t,e){
    const img=e.imagen(c.fotoId);if(!img)return;
    const v=ventana(c),p=forma(c),papel=c.figura==='instantanea'||c.figura==='paspartu';
    ctx.save();
    const b=cobertura(c,img);
    if(e.vista&&!e.sinFondo&&sesion?.recorte===c){
      ctx.save();ctx.globalAlpha*=.28;
      const exterior=new Path2D();
      exterior.rect(b.x-b.w/2,v.y+b.y-b.h/2,b.w,b.h);
      exterior.addPath(p);ctx.clip(exterior,'evenodd');
      ctx.drawImage(img,b.x-b.w/2,v.y+b.y-b.h/2,b.w,b.h);ctx.restore();
    }
    if(papel){ctx.fillStyle=c.borde||'#f4edde';ctx.fill(p);}
    ctx.save();ctx.clip(p);ctx.translate(0,v.y);ctx.beginPath();ctx.rect(-v.w/2,-v.h/2,v.w,v.h);ctx.clip();
    if(!(typeof Dibujo!=='undefined'&&Dibujo.ajusta?.(ctx,img,0,0,img.naturalWidth||img.width,img.naturalHeight||img.height,b.x-b.w/2,b.y-b.h/2,b.w,b.h,c.ajustes)))ctx.drawImage(img,b.x-b.w/2,b.y-b.h/2,b.w,b.h);ctx.restore();
    if(c.borde){ctx.clip(p);ctx.strokeStyle=c.borde;ctx.lineWidth=c.grosor*2;ctx.stroke(p);}ctx.restore();
  }
  const boton=(nombre,fn)=>{
    const b=document.createElement('button');b.type='button';b.className='bj-boton';b.textContent=nombre;b.addEventListener('click',fn);return b;
  };
  function regla(id,nombre,prop,min,max,step){
    return {id,nombre,regla:{prop,min:+min,max:+max,step:+step},abre(host,api){
      const c=api.elegida(),r=document.createElement('input');r.type='range';r.min=min;r.max=max;r.step=step;r.value=c[prop];r.setAttribute('aria-label',nombre);
      r.className='bj-regla';let paso=false;
      r.oninput=()=>{if(!paso){api.paso();paso=true;}c[prop]=Number(r.value);api.repinta();};
      r.onchange=()=>{paso=false;api.guarda();};host.append(r);
    }};
  }
  function accion(id,nombre,fn){return {id,nombre,hace:api=>{const c=api.elegida();if(c)api.cambia(()=>fn(c,api.entorno()));}};}
  function mandosFigura(c){
    const m=[];
    if(!abiertas.has(c.figura))m.push(accion('relleno','RELLENO',(c,e)=>{c.color=c.color?null:colorDe(e);}));
    m.push(accion('contorno','CONTORNO',(c,e)=>{c.contorno=c.contorno?null:c.color||colorDe(e);}),regla('grosor','GROSOR','grosor',1,42,1));
    if(c.figura==='redondo')m.push(regla('redondeo','REDONDEO','redondeo',0,.5,.01));
    if(c.figura.startsWith('estrella'))m.push(regla('puntas','PUNTAS','puntas',3,18,1));return m;
  }
  function mandosPegatina(c){
    const f=nuevasPegatinas[c.figura], mandos=[];
    if(f?.grupo==='trazo')mandos.push(accion('otra','OTRA',c=>{c.semilla=((c.semilla||0)+1)%3;}));
    if(f&&f.grupo!=='trazo')for(const [id,nombre] of [['color2','TINTA 2'],['borde','PAPEL']]){
      mandos.push({id,nombre,color:id,abre(host,api){
        let paso=false;
        const sel=api.selectorColor({nombre,color:c[id],alCambiar(hex){if(!paso){api.paso();paso=true;}c[id]=hex;api.repinta();},
          alSoltar(){paso=false;api.guarda();}});
        host.append(sel.caja);
      }});
    }
    if(!textosFabrica[c.figura]&&f?.grupo!=='rotulo')return mandos;
    mandos.unshift({id:'texto',nombre:'TEXTO',hace(api){
      const s=nueva(api),fila=document.createElement('div'),input=document.createElement('input');
      fila.className='bj-texto';
      input.type='text';input.maxLength=c.figura==='numero'?3:24;
      input.value=textoPegatina(c,c.texto);input.setAttribute('aria-label','TEXTO');
      input.enterKeyHint='done';input.className='bj-campo';
      let paso=false;
      input.oninput=()=>{
        const valor=textoPegatina(c,input.value);
        if(valor===c.texto)return;
        if(!paso){api.paso();paso=true;}
        c.texto=valor;api.repinta();api.guarda();
      };
      input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();sale(s);}};
      fila.append(input,boton('✓ LISTO',()=>sale(s)));api.panel(fila);input.focus();input.select();
    }});
    return mandos;
  }
  function fotos(doc){
    const ids=new Set();
    function visita(obj){if(!obj||typeof obj!=='object')return;if(obj.fotoId&&obj.medio!=='video')ids.add(obj.fotoId);for(const v of Object.values(obj))if(typeof v==='object')visita(v);}   // (un fondo de video no es una foto de capa)
    visita(doc);return [...ids];
  }
  const recientes=new Map(), ultimaFoto=new WeakMap();
  let sesion=null;
  function cierra(){
    const s=sesion;if(!s)return;sesion=null;s.viva=false;s.obs?.disconnect();s.worker?.terminate();s.limpia?.();cancelAnimationFrame(s.raf);
    if(s.gestos)s.api.sueltaGestos();
    if(s.recorte){s.termina?.();s.api.repinta();}
  }
  function sale(s){if(sesion!==s)return;cierra();s.api.panel(null);}
  function nueva(api){cierra();return sesion={api,viva:true,raf:0,gestos:false};}
  function encuadra(api){
    const c=api.elegida(),img=api.imagen(c.fotoId);if(!img)return;
    const s=nueva(api), puntos=new Map();let inicio,modificado=false;
    const centro=()=>{const [a,b=a]=puntos.values();return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};};
    const fija=()=>{if(puntos.size)inicio={...centro(),...{enc:{...c.encuadre},base:cobertura(c,img)}};};
    let toque=null,anterior=null;
    s.recorte=c;
    s.termina=()=>{if(modificado)api.guarda();modificado=false;};
    function fin(p,e){
      const local=api.aLocal(c,p);
      if(toque&&e.timeStamp-toque.t<=320&&Math.hypot(e.clientX-toque.x,e.clientY-toque.y)<=8&&
        contextoDeToque().isPointInPath(forma(c),local.x,local.y)){
        if(anterior&&e.timeStamp-anterior.t<=350&&Math.hypot(e.clientX-anterior.x,e.clientY-anterior.y)<=16){
          if(c.encuadre.x||c.encuadre.y||c.encuadre.zoom!==1)api.cambia(()=>{c.encuadre={x:0,y:0,zoom:1};});
          anterior=null;
        }else anterior={t:e.timeStamp,x:e.clientX,y:e.clientY};
      }else anterior=null;
      toque=null;puntos.delete(p.id);if(puntos.size)fija();else s.termina();
    }
    const caja=document.createElement('div');caja.className='bj-encuadre';
    const tag=document.createElement('strong');tag.textContent='ENCUADRE';caja.append(tag,boton('✓ LISTO',()=>sale(s)));
    api.panel(caja);s.gestos=true;api.repinta();
    api.tomaGestos({dosDedos:true,abajo(p,e){
      if(puntos.size>=2)return;
      puntos.set(p.id,api.aLocal(c,p));fija();
      toque=puntos.size===1?{t:e.timeStamp,x:e.clientX,y:e.clientY}:null;
      if(!toque)anterior=null;
    },
      mueve(p,e){if(!puntos.has(p.id))return;
        if(toque&&Math.hypot(e.clientX-toque.x,e.clientY-toque.y)<=4)return;
        toque=null;anterior=null;puntos.set(p.id,api.aLocal(c,p));const pos=centro();
        if(!modificado){api.paso();modificado=true;}
        const z=clamp(inicio.enc.zoom*(inicio.d>0?pos.d/inicio.d:1),1,8), k=z/inicio.enc.zoom;
        const v=ventana(c);
        c.encuadre={zoom:z,x:(pos.x-(inicio.x-inicio.base.x)*k)/c.w,
          y:(pos.y-v.y-(inicio.y-v.y-inicio.base.y)*k)/c.h};
        const b=cobertura(c,img);c.encuadre.x=b.x/c.w;c.encuadre.y=b.y/c.h;api.repinta();},
      arriba:fin,cancela(){puntos.clear();toque=null;anterior=null;s.termina();}});
  }
  async function importar(file,api,s){
    let img,url;
    try{
      url=URL.createObjectURL(file);img=new Image();img.src=url;await img.decode();
      const k=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
      const raster=document.createElement('canvas');raster.width=Math.max(1,Math.round(img.naturalWidth*k));raster.height=Math.max(1,Math.round(img.naturalHeight*k));
      raster.getContext('2d').drawImage(img,0,0,raster.width,raster.height);
      const blob=await new Promise(resolve=>raster.toBlob(resolve,file.type==='image/jpeg'?'image/jpeg':'image/png',.9));
      if(!s.viva||!blob)return;const fotoId=await api.guardaBlob(blob);if(!s.viva)return;
      insertar(s,'recorte',{fotoId,figura:'entera',...medidasFoto(img,'entera')});
    }catch{if(s.viva)api.estado('NO SE PUDO ABRIR LA FOTO');}
    finally{if(url)URL.revokeObjectURL(url);}
  }
  function insertar(s,tipo,opts,nombre=''){
    const api=s.api,id=opts.generador||opts.figura;
    recientes.set(tipo,id);if(tipo==='recorte')ultimaFoto.set(api.doc(),opts.fotoId);
    else try{ponReciente({tipo,id,nombre:nombre||opts.nombre||id});}catch(_){}
    const c=Lienzo.crea(tipo,opts);sale(s);api.agrega(c);
    if(tipo==='pegatina')preparaPegatina(c)?.then(()=>api.repinta(),()=>{});
  }
  function listaPrimero(tipo,lista){
    const id=recientes.get(tipo);return [...lista.filter(f=>f[0]===id),...lista.filter(f=>f[0]!==id)];
  }
  // El kit vectorial y los glifos del sello pueden tardar un cuadro en su primera llamada.
  // El obrero usa los mismos dibujantes registrados y únicamente los guiones ya presentes.
  function tallerMiniaturas(){
    const tipos=new Map();self.Lienzo={registra:(id,def)=>tipos.set(id,def),registraBandeja(){}};
    self.onmessage=async({data:m})=>{
      if(m.scripts){
        const tiposJS=m.scripts.find(src=>new URL(src).pathname.endsWith('/tipos.js'));
        if(tiposJS){
          const pide=self.fetch.bind(self);
          self.fetch=(ruta,opts)=>pide(typeof ruta==='string'&&ruta.startsWith('tipos/')?new URL(ruta,tiposJS):ruta,opts);
        }
        importScripts(...m.scripts);return;
      }
      const cv=new OffscreenCanvas(120,112),ctx=cv.getContext('2d'),c=m.capa;
      try{
        const env={w:120,h:112,u:1,doc:null,paleta:m.paleta,imagen:()=>m.foto||null,sinFondo:false,vista:false};
        const def=tipos.get(m.tipo);
        try{await def.prepara?.(c);}catch{} // Aun sin red queda la versión de sistema del rótulo.
        pinta(ctx,c,env,def);const bmp=cv.transferToImageBitmap();self.postMessage({id:m.id,bmp},[bmp]);
      }finally{m.foto?.close();}
    };
  }
  function dibujaMini(ctx,c,env,def){
    const k=Math.min(114/c.w,106/c.h);
    ctx.save();ctx.fillStyle=env.paleta[0];ctx.fillRect(0,0,120,112);
    ctx.translate(60,56);ctx.scale(k,k);def.dibuja(ctx,c,null,env);ctx.restore();
  }
  function preparaTaller(s,recibe,falla){
    if(!globalThis.Worker||!globalThis.OffscreenCanvas)return null;
    const sources=[...document.scripts].map(el=>el.src).filter(Boolean);
    const scripts=['tipos.js','graficos.js','bandeja.js'].map(name=>sources.find(src=>new URL(src).pathname.endsWith('/'+name))).filter(Boolean);
    if(!scripts.some(src=>new URL(src).pathname.endsWith('/bandeja.js')))return null;
    const url=URL.createObjectURL(new Blob(['const pinta=',dibujaMini.toString(),';(',tallerMiniaturas.toString(),')();'],{type:'text/javascript'}));
    try{const worker=new Worker(url);worker.onmessage=e=>recibe(e.data);worker.onerror=falla;worker.postMessage({scripts});return worker;}
    catch{return null;}finally{URL.revokeObjectURL(url);}
  }
  // ── LA HOJA ───────────────────────────────────────────────────────────────────────────────────────────────────
  // PEGATINA: con tope de alto, rejilla de 4 con miniatura real, RECIENTES arriba y las categorías como pestañas que se
  // enseñan con una pieza suya y su rótulo (FORMAS, GRÁFICOS, VINIL, RÓTULOS, PAPEL, MARCADOR, SIGNOS y las que se
  // registren desde afuera: ESTAMPILLAS). Tocar una la pone al centro de la pieza, elegida, y la hoja se cierra.
  // Solo se desplaza hacia abajo. FOTO: la misma rejilla (elegir una foto, sus recortes, las fotos del proyecto y las
  // de cada FUENTE registrada desde afuera: el carrete, el escáner…). Sus estilos: bandeja.css.
  const LLAVE_RECIENTES='flip.estudio2.recientes.pegatinas',extras=[],fuentesReg=[];
  let catAbierta='formas';
  const leeRecientes=()=>{try{const v=JSON.parse(localStorage.getItem(LLAVE_RECIENTES)||'[]');return Array.isArray(v)?v:[];}catch(_){return [];}};
  function ponReciente(r){
    const l=leeRecientes().filter(x=>!(x.tipo===r.tipo&&x.id===r.id));l.unshift(r);
    try{localStorage.setItem(LLAVE_RECIENTES,JSON.stringify(l.slice(0,8)));}catch(_){}
  }
  const CATS=[
    ['formas','FORMAS','figura',()=>formas],['graficos','GRÁFICOS','grafico',()=>(globalThis.flipGraficos?.lista()||[]).map(g=>[g.id,g.nombre])],
    ['vinil','VINIL','pegatina',()=>troqueladas],['rotulos','RÓTULOS','pegatina',()=>rotuladas],['papel','PAPEL','pegatina',()=>papeleria],
    ['marcador','MARCADOR','pegatina',()=>marcador],['signos','SIGNOS','pegatina',()=>adhesivos.filter(([id])=>!fueraDeBandeja.has(id))]
  ];
  function abre(que,api,cambio=null){
    const s=nueva(api),env=api.entorno(),doc=api.doc(),ids=fotos(doc);
    const ultima=ultimaFoto.get(doc),foto=ids.includes(ultima)?ultima:ids.at(-1);
    const root=document.createElement('section');root.className='bj-hoja bj-rejilla hoja2';root.setAttribute('aria-label',que==='forma'?'PEGATINA':'FOTO');
    const pendientes=new Set(),trabajo=new WeakMap(),visibles=new Set(),vuelos=new Map(),listas=new Map();
    let numero=0;
    function agenda(){if(s.viva&&pendientes.size&&!s.raf)s.raf=requestAnimationFrame(pinta);}
    function pinta(){
      s.raf=0;if(!s.viva)return;const desde=performance.now();
      for(const b of [...pendientes]){
        pendientes.delete(b);if(visibles.has(b)&&b.isConnected)trabajo.get(b)?.();
        if(performance.now()-desde>=4)break;
      }agenda();
    }
    s.limpia=()=>{for(const bmp of listas.values())bmp.close();listas.clear();vuelos.clear();};
    function falla(){s.worker?.terminate();s.worker=null;for(const b of vuelos.values())pendientes.add(b);vuelos.clear();agenda();}
    if(que==='forma')s.worker=preparaTaller(s,({id,bmp})=>{
      const b=vuelos.get(id);vuelos.delete(id);if(!b||!s.viva||!b.isConnected){bmp.close();return;}
      listas.set(b,bmp);if(visibles.has(b))pendientes.add(b);agenda();
    },falla);
    s.obs=new IntersectionObserver(entries=>{if(!s.viva)return;for(const e of entries){
      if(e.isIntersecting){visibles.add(e.target);pendientes.add(e.target);}
      else{visibles.delete(e.target);pendientes.delete(e.target);}
    }agenda();},{root});
    // la cabeza: el nombre de lo que se ve y ✓ (arrastrarla hacia abajo también cierra)
    const cab=document.createElement('div');cab.className='hoja-cabeza';
    const asa=document.createElement('div');asa.className='asa-hoja';asa.setAttribute('aria-hidden','true');
    const titulo=document.createElement('strong');
    const listo=boton('',()=>sale(s));listo.className='cerrar';listo.dataset.k='cerrar';listo.setAttribute('aria-label','Listo: cerrar la hoja');listo.title='Listo';
    listo.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    cab.append(asa,titulo,listo);root.append(cab);
    let y0=null;
    cab.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;y0=e.clientY;cab.setPointerCapture(e.pointerId);});
    cab.addEventListener('pointermove',e=>{if(y0!=null){const dy=Math.max(0,e.clientY-y0);root.style.transform=dy?'translateY('+dy+'px)':'';}});
    cab.addEventListener('pointerup',e=>{if(y0==null)return;const dy=e.clientY-y0;y0=null;root.style.transform='';if(dy>48)sale(s);});
    cab.addEventListener('pointercancel',()=>{y0=null;root.style.transform='';});
    const cuerpo=document.createElement('div');cuerpo.className='bj-cuerpo';
    function fila(nombre,cls=''){const h=document.createElement('h3');h.textContent=nombre;const el=document.createElement('div');el.className='bj-fila'+(cls?' '+cls:'');cuerpo.append(h,el);return el;}
    // (la miniatura de b: la pinta el obrero si puede, o aquí; b puede ser una ficha o una pestaña de categoría)
    function pintor(b,tipo,opts){
      let cv;const id=++numero;
      trabajo.set(b,()=>{
        if(!cv){cv=document.createElement('canvas');cv.width=120;cv.height=112;b.prepend(cv);}
        const bmp=listas.get(b),ctx=cv.getContext('2d');
        if(bmp){ctx.drawImage(bmp,0,0);bmp.close();listas.delete(b);}
        else{
          const c=Lienzo.crea(tipo,opts);
          if(s.worker&&(tipo==='grafico'&&!opts.fotoId||tipo==='pegatina')){
            if(!vuelos.has(id)){vuelos.set(id,b);s.worker.postMessage({id,tipo,capa:c,paleta:env.paleta});}return;
          }
          if(tipo==='recorte'&&opts.fotoId&&!env.imagen(opts.fotoId)){pendientes.add(b);return;}
          dibujaMini(ctx,c,env,tipos[tipo]);
        }
        s.obs.unobserve(b);visibles.delete(b);trabajo.delete(b);
      });s.obs.observe(b);
    }
    function mini(el,tipo,opts,nombre,act,conNombre=true){
      const b=boton('',()=>act?act():insertar(s,tipo,opts,nombre));b.title=nombre;b.setAttribute('aria-label',nombre);b.className='bj-mini';
      el.append(b);
      if(conNombre){const n=document.createElement('span');n.textContent=nombre;b.append(n);}
      pintor(b,tipo,opts);return b;
    }
    const optsDe=(tipo,id,nombre)=>tipo==='grafico'?{generador:id,nombre,...(id==='umbral'&&foto?{fotoId:foto}:{})}:{figura:id};
    if(que==='forma'){
      const cats=CATS.map(([id,nombre,tipo,lista])=>({id,nombre,tipo,lista})).concat(extras);
      if(!cats.some(c=>c.id===catAbierta))catAbierta='formas';
      const pestanas=document.createElement('div');pestanas.className='bj-cats';pestanas.setAttribute('role','tablist');pestanas.setAttribute('aria-label','Categorías');
      // (RECIENTES va arriba al abrir la hoja; al elegir una categoría, la hoja enseña esa categoría desde arriba)
      const llena=(conRecientes=true)=>{
        for(const b of cuerpo.querySelectorAll('button')){s.obs.unobserve(b);pendientes.delete(b);visibles.delete(b);}
        cuerpo.replaceChildren();cuerpo.scrollTop=0;
        const cat=cats.find(c=>c.id===catAbierta);titulo.textContent='PEGATINA · '+cat.nombre;
        for(const b of pestanas.children){const on=b.dataset.cat===catAbierta;b.setAttribute('aria-selected',String(on));}
        const rec=conRecientes?leeRecientes().slice(0,5):[];
        if(rec.length){
          const el=fila('RECIENTES','recientes');
          for(const r of rec){
            if(r.tipo==='externa'){const ex=extras.find(c=>c.id===r.cat);if(ex)ex.reciente?.(el,r,s,()=>sale(s));continue;}
            mini(el,r.tipo,optsDe(r.tipo,r.id,r.nombre),r.nombre||r.id,null,false);
          }
        }
        if(cat.llena){cat.llena(cuerpo,{fila,cierra:()=>sale(s),reciente:r=>ponReciente({...r,tipo:'externa',cat:cat.id})});return;}
        const el=fila(cat.nombre);
        for(const [id,nombre] of cat.lista())mini(el,cat.tipo,optsDe(cat.tipo,id,nombre),nombre);
      };
      for(const c of cats){
        const b=boton('',()=>{if(catAbierta===c.id)return;catAbierta=c.id;llena(false);});b.className='bj-cat';b.dataset.cat=c.id;b.setAttribute('role','tab');
        b.setAttribute('aria-label',c.nombre);b.title=c.nombre;
        const n=document.createElement('span');n.textContent=c.nombre;b.append(n);
        if(c.icono){const cv=document.createElement('canvas');cv.width=72;cv.height=60;b.prepend(cv);try{c.icono(cv);}catch(err){console.error(err);}}
        else{const [id0,nombre0]=c.lista()[0]||[];if(id0)pintor(b,c.tipo,optsDe(c.tipo,id0,nombre0));}
        pestanas.append(b);
      }
      root.append(pestanas,cuerpo);llena();
    }else{
      titulo.textContent=cambio?'FIGURA DE LA FOTO':'FOTO';
      const el=fila(cambio?'FIGURA':'ELEGIR');
      if(!cambio){
        const input=document.createElement('input');input.type='file';input.accept='image/*'+(globalThis.flipCrudo?flipCrudo.ACEPTA:'');input.hidden=true;
        input.onchange=()=>{if(input.files[0])importar(input.files[0],api,s);};
        const b=boton('',()=>input.click());b.className='bj-mini bj-nueva';b.dataset.k='elegir-foto';b.setAttribute('aria-label','Elegir una foto del aparato');
        b.innerHTML='<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>ELEGIR FOTO</span>';
        el.append(b,input);
      }
      const idFoto=cambio?.fotoId||foto;
      if(idFoto)for(const [id,nombre] of listaPrimero('recorte',cambio?recortes:recortes.slice(1))){
        const opts={figura:id,fotoId:idFoto,...medidasFoto(api.imagen(idFoto),id)};
        mini(el,'recorte',opts,nombre,cambio?()=>{sale(s);api.cambia(()=>Object.assign(cambio,opts,{nombre}));}:null);
      }
      if(!cambio&&ids.length){const f=fila('FOTOS DEL PROYECTO');for(const id of [foto,...ids.filter(k=>k!==foto)])
        mini(f,'recorte',{figura:'entera',fotoId:id,...medidasFoto(api.imagen(id),'entera')},'FOTO DEL PROYECTO');}
      // (las fuentes de afuera: cada una su fila; tocar una la trae como foto nueva, igual que elegirla del aparato)
      if(!cambio)for(const fu of fuentesReg){
        const f=fila(fu.nombre);
        // (una capa de FOTO es una imagen: lo que trae `medio` —un video— no va aquí; sin nada que enseñar, sin renglón)
        Promise.resolve().then(()=>fu.lista()).then(lista=>{if(!s.viva)return;const items=(lista||[]).filter(it=>!it?.medio);if(!items.length){f.previousElementSibling?.remove();f.remove();return;}for(const it of items){
          const b=boton('',async()=>{try{const blob=await it.blob();if(blob&&s.viva)await importar(blob,api,s);}catch{if(s.viva)api.estado('NO SE PUDO ABRIR LA FOTO');}});
          b.className='bj-mini';b.setAttribute('aria-label',it.nombre||fu.nombre);b.title=it.nombre||fu.nombre;
          const cv=document.createElement('canvas');cv.width=120;cv.height=112;const n=document.createElement('span');n.textContent=it.nombre||'';b.append(cv,n);f.append(b);
          try{it.pinta?.(cv);}catch(err){console.error(err);}
        }},err=>console.error(err));
      }
      root.append(cuerpo);
    }
    api.panel(root);s.gestos=true;
    api.tomaGestos({abajo(){sale(s);},mueve(){},arriba(){},cancela(){}});
    // (FOTO sin nada que enseñar todavía —ni fotos en la pieza ni en el carrete—: el selector se abre de una vez)
    if(que==='imagen'&&!cambio&&!foto&&!ids.length&&!api.hayTomas?.())root.querySelector('input[type=file]')?.click();
  }
  // (una categoría de afuera: {id, nombre, icono(lienzo), llena(cuerpo, {fila, cierra, reciente}), reciente(el, r, s, cierra)})
  function registraCategoria(c){if(!extras.some(x=>x.id===c.id))extras.push(c);}
  // (una FUENTE de fotos de afuera: {id, nombre, lista() → [{id, nombre, pinta(lienzo), blob() → Blob, medio?}]}; la leen la
  //  hoja de FOTO y FONDO › FOTO. ENGANCHES.md)
  function registraFuente(f){if(!f||typeof f.lista!=='function')throw new Error('registraFuente pide lista');const i=fuentesReg.findIndex(x=>x.id===f.id);if(i>=0)fuentesReg.splice(i,1);fuentesReg.push(f);}
  const tipos={
    figura:{nombre:'FIGURA',crea:creaFigura,dibuja:pintaFigura,caja,toca:tocaFigura,mandos:mandosFigura},
    grafico:{nombre:'GRÁFICO',crea:creaGrafico,dibuja:pintaGrafico,caja,mandos:()=>[
      accion('otra','OTRA',c=>{c.semilla=(c.semilla+1)>>>0;}),
      accion('colores','COLORES',c=>{const [f,...tintas]=c.colores;tintas.push(tintas.shift());c.colores=[f,...tintas];})]},
    pegatina:{nombre:'PEGATINA',crea:creaPegatina,dibuja:pintaPegatina,caja,toca:tocaPegatina,mandos:mandosPegatina,prepara:preparaPegatina},
    recorte:{nombre:'RECORTE',crea:creaRecorte,dibuja:pintaRecorte,caja,mandos:()=>[
      {id:'encuadre',nombre:'ENCUADRE',hace:encuadra},
      {id:'figura',nombre:'FIGURA',hace:api=>abre('imagen',api,api.elegida())},
      accion('borde','BORDE',(c,e)=>{c.borde=c.borde?null:colorDe(e);})]}
  };
  for(const [tipo,def] of Object.entries(tipos))Lienzo.registra(tipo,def);
  // (la banda dibuja FIGURA del recorte con este catálogo)
  Lienzo.registraBandeja({abre,cierra,registraCategoria,registraFuente,fuentes:()=>fuentesReg.slice(),catalogo:{recortes,medidasFoto,formas,troqueladas,rotuladas,papeleria,marcador}});
})();
