'use strict';
// LIENZO: la pieza como una pila de capas. Es el modelo (sin página): lo usan el editor de IDENTIDAD y la capa
// IDENTIDAD de CAPAS en la app (identidad-capa.js), así que al cargar solo registra y no toca el DOM.
//
//   La pila es doc.objects (la 0 abajo, la última encima). Hay dos clases de capa:
//     · de plantilla (con `role`: graphic, title, date, time, place): las de una propuesta; su lugar sale del acomodo
//       (Dibujo.geometry) más dx, dy, scale y angle. Con `libre` (se tomaron con el dedo) ya no topan contra el borde.
//     · libres (con `tipo`): texto, forma, imagen y lo que registren otros módulos (pincel, bandeja).
//   Campos de toda capa libre: id, tipo, x, y (su centro, en fracción del ancho y del alto), escala, giro (radianes),
//   opacidad, oculta, candado, nombre, color. Unidad local u = 1/1000 del lado corto de la pieza; cada tipo dibuja y
//   mide en u, centrado en el origen. El contrato entero: CONTRATO-LIENZO.md (fuera del repositorio, en la evidencia).
const Lienzo=(()=>{
  const D=Dibujo,tipos=new Map();let bandeja=null;
  const MAYUS=s=>String(s||'').toLocaleUpperCase('es');
  const nuevoId=()=>'c-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
  const uDe=(w,h)=>Math.min(w,h)/1000;
  // El entorno de una llamada a un tipo: la medida del destino, la paleta de la pieza y sus imágenes.
  function entorno(d,w,h,sinFondo=false,vista=false){
    return {w,h,u:uDe(w,h),doc:d,paleta:D.paletteOf(d).slice(1),imagen:id=>D.imagen(id),sinFondo,vista};
  }
  function registra(tipo,def){
    if(!tipo||typeof def?.dibuja!=='function'||typeof def.caja!=='function')throw new Error('Lienzo.registra: '+tipo+' pide dibuja y caja');
    tipos.set(tipo,def);
  }
  function registraBandeja(b){bandeja=b||null;}
  // Una capa nueva de un tipo (sin los campos comunes: los pone agrega, o normaliza).
  function crea(tipo,opts={},d=null){
    const def=tipos.get(tipo);if(!def)throw new Error('Lienzo: tipo desconocido '+tipo);
    d=d||Lienzo.api?.doc?.()||null;   // (sin pieza dada, la que está abierta en el editor, si hay)
    const en=d?entorno(d,1000,1000/D.formats[d.format][2]):{w:1000,h:1000,u:1,doc:null,paleta:['#f3eedd','#171b12','#e7442c','#263fb7','#dbef81'],imagen:()=>null,sinFondo:false,vista:false};
    return {...(def.crea?def.crea(opts,en):{}),tipo};
  }
  function normaliza(o){
    if(!o.id)o.id=nuevoId();
    if(!Number.isFinite(o.x))o.x=.5;if(!Number.isFinite(o.y))o.y=.5;
    if(!Number.isFinite(o.escala)||o.escala<=0)o.escala=1;if(!Number.isFinite(o.giro))o.giro=0;
    return o;
  }
  const esLibre=o=>!!o?.tipo;
  // LOS ADORNOS de la plantilla son capas también (Dibujo los dibuja debajo de todo). Su capa es su entrada en
  // doc.adornos (se crea la primera vez que se toca: sin cambios, se ve igual). id: 'adorno:' + su tipo.
  const ADORNO='adorno:';
  function adornoDe(d,o,w,h){return D.adornos(d,w,h,hayFoto(d)).find(a=>a.tipo===o.adorno)||null;}
  let hayFoto=d=>!!d.photoMeta;   // (el editor la da: la foto de la pieza ya cargada)
  function adorno(d,tipo){
    if(!d||d.adornos===false)return null;
    if(!d.adornos||typeof d.adornos!=='object')d.adornos={};
    return d.adornos[tipo]||(d.adornos[tipo]={id:ADORNO+tipo,adorno:tipo});
  }
  // Los adornos que tiene la pieza ahora (sin los borrados), cada uno con su capa (sin crearla si no la tiene).
  function adornos(d,w=1000,h=w/D.formats[d.format][2]){
    if(!d||d.adornos===false)return [];
    const extra=d.adornos&&typeof d.adornos==='object'?d.adornos:{};
    return D.adornos(d,w,h,hayFoto(d)).map(a=>({a,o:extra[a.tipo]||{id:ADORNO+a.tipo,adorno:a.tipo}})).filter(x=>!x.o.borrada);
  }
  // Una capa por su id: las de la pila y los adornos (que se crean al pedirlos).
  function capaPorId(d,id){
    if(!d||!id)return null;
    if(String(id).startsWith(ADORNO)){const t=id.slice(ADORNO.length);return D.adornos(d,1000,1000,hayFoto(d)).some(a=>a.tipo===t)?adorno(d,t):null;}
    return d.objects.find(o=>o.id===id)||null;
  }
  // El candado: el que se puso, o el de fábrica de un adorno a sangre.
  const conCandado=o=>!!o&&(o.adorno?(o.candado!=null?!!o.candado:D.SANGRE.has(o.adorno)):!!o.candado);
  function ponCandado(o,v){if(o.adorno)o.candado=!!v;else if(v)o.candado=true;else delete o.candado;}
  // Quitar una capa de la pieza: un adorno queda borrado (con DESHACER lo devuelve el paso de siempre).
  function quitaDe(d,o){if(!o)return;if(o.adorno)o.borrada=true;else d.objects=d.objects.filter(x=>x!==o);}
  function nombreDe(o){
    if(!o)return '';
    if(o.nombre)return MAYUS(o.nombre).slice(0,24);
    if(o.adorno)return ({aguada:'AGUADA',filete:'FILETE',lomo:'LOMO',barras:'BARRAS',raya:'RAYA',puntos:'PUNTOS',campo:'CAMPO',campo2:'CAMPO 2',banda:'BANDA',raya6:'RAYA'})[o.adorno]||'ADORNO';
    if(o.tipo==='texto'&&o.texto?.trim())return MAYUS(o.texto.trim().split('\n')[0]).slice(0,18);
    if(o.tipo==='forma')return {rect:'RECTÁNGULO',elipse:'ELIPSE',linea:'LÍNEA'}[o.figura]||'FORMA';
    if(o.tipo)return tipos.get(o.tipo)?.nombre||MAYUS(o.tipo);
    if(o.role==='title'&&o.text)return MAYUS(o.text).slice(0,18);
    return o.label||'CAPA';
  }
  // LA CAJA de una capa en px de un lienzo w × h: centro, medida (sin girar), giro y medio ancho/alto que ocupa ya girada.
  function caja(o,d,w,h){
    if(o.adorno){
      const a=adornoDe(d,o,w,h),b=a?a.caja:{x:w/2,y:h/2,width:1,height:1,angle:0},k=o.escala||1;
      const width=b.width*k,height=b.height*k,an=b.angle+(o.giro||0),si=Math.abs(Math.sin(an)),co=Math.abs(Math.cos(an));
      return {x:b.x+(o.dx||0)*w,y:b.y+(o.dy||0)*h,width,height,angle:an,rx:(width*co+height*si)/2,ry:(width*si+height*co)/2};
    }
    if(!o.tipo){const g=D.geometry(o,d,w,h);return {x:g.x,y:g.y,width:g.width,height:g.height,angle:g.angle,rx:g.rx,ry:g.ry};}
    const def=tipos.get(o.tipo),u=uDe(w,h),k=u*(o.escala||1);
    let m={w:120,h:120};try{if(def)m=def.caja(o,entorno(d,w,h))||m;}catch(_){}
    const width=Math.max(1,m.w*k),height=Math.max(1,m.h*k),a=o.giro||0,s=Math.abs(Math.sin(a)),c=Math.abs(Math.cos(a));
    return {x:o.x*w,y:o.y*h,width,height,angle:a,rx:(width*c+height*s)/2,ry:(width*s+height*c)/2};
  }
  // ¿El punto (px, py) toca la capa? minimo: medio lado mínimo en px (un dedo atina a una capa chica).
  function toca(o,d,w,h,px,py,minimo=0){
    if(o.oculta||o.borrada||conCandado(o))return false;
    if(!o.tipo&&!o.adorno&&o.role!=='graphic'&&!o.text)return false;
    const b=caja(o,d,w,h),x=px-b.x,y=py-b.y,co=Math.cos(b.angle),si=Math.sin(b.angle),lx=x*co+y*si,ly=y*co-x*si;
    if(Math.abs(lx)>Math.max(b.width/2,minimo)||Math.abs(ly)>Math.max(b.height/2,minimo))return false;
    // (si el tipo sabe dónde tiene tinta, se le pregunta siempre; holgura: la tolerancia del dedo en u locales)
    const def=o.tipo&&tipos.get(o.tipo);
    if(def?.toca){const k=uDe(w,h)*(o.escala||1);try{return !!def.toca(o,lx/k,ly/k,entorno(d,w,h),minimo/k);}catch(_){return true;}}
    return true;
  }
  // Lo que queda bajo un punto, de la de encima a la de abajo (solo las que se pueden tomar).
  function bajo(d,w,h,px,py,minimo=0){
    const ad=adornos(d,w,h).reverse().map(x=>x.o).filter(o=>toca(o,d,w,h,px,py,minimo)).map(o=>adorno(d,o.adorno));   // (los adornos, debajo de todo)
    return d.objects.slice().reverse().filter(o=>toca(o,d,w,h,px,py,minimo)).concat(ad);
  }
  // MOVER, ESCALAR, GIRAR. Una de plantilla se mueve con dx, dy, scale y angle; una libre con x, y, escala y giro.
  function centro(o,d,w,h){const b=caja(o,d,w,h);return {x:b.x,y:b.y};}
  function ponCentro(o,d,w,h,cx,cy){
    if(o.adorno){const a=adornoDe(d,o,w,h);if(a){o.dx=(cx-a.caja.x)/w;o.dy=(cy-a.caja.y)/h;}return;}
    if(o.tipo){o.x=cx/w;o.y=cy/h;return;}
    const plan=D.composition(d),base=plan[o.role]||plan.place;o.dx=cx/w-base[0];o.dy=cy/h-base[1];
  }
  const escalaDe=o=>o.tipo||o.adorno?o.escala||1:o.scale;
  const giroDe=o=>o.tipo||o.adorno?o.giro||0:o.angle;
  function ponEscala(o,v){if(o.tipo||o.adorno)o.escala=D.clamp(v,.05,40);else o.scale=D.clamp(v,.05,12);}
  function ponGiro(o,v){if(o.tipo||o.adorno)o.giro=v;else o.angle=v;}
  // SOLTAR una capa de plantilla: queda `libre` (ya no topa contra el borde). Si el borde no la estaba topando, sus
  // números no se tocan y se ve igual a cualquier tamaño, punto por punto. Si la topaba, su lugar y su escala de ahora
  // pasan a sus datos, medidos en el lienzo donde se toca (w × h): ahí se ve igual; a otro tamaño cuyo alto se
  // redondea distinto puede correrse una fracción de píxel en los bordes (y el gesto que la soltó la mueve enseguida).
  function suelta(o,d,w=1000,h=w/D.formats[d.format][2]){
    if(o.tipo||o.adorno||o.libre)return false;
    const g=D.geometry(o,d,w,h),plan=D.composition(d),base=plan[o.role]||plan.place;
    if(g.x!==(base[0]+o.dx)*w)o.dx=g.x/w-base[0];
    if(g.y!==(base[1]+o.dy)*h)o.dy=g.y/h-base[1];
    const s=g.width/(base[2]*w);if(Math.abs(s-o.scale)>1e-12*Math.max(1,Math.abs(o.scale)))o.scale=s;
    o.libre=true;
    return true;
  }
  // Dibujar una capa libre (Dibujo la llama en su lugar de la pila): su lugar, su giro, su escala y su opacidad.
  // Con movimiento propio (`mov`) o grano (`grano`, en las que lo admiten) se dibuja aquí con ellos; el texto los lleva
  // él mismo. Sin esos campos, como siempre.
  const CON_GRANO=new Set(['texto','forma','figura','pegatina']);
  // DETRÁS (detras.js): una capa con `detras` se dibuja aparte, en un lienzo del tamaño del destino, y se le quita lo
  // tapado (la máscara vive en la pieza, no en la capa: no se mueve con ella). Mientras se pinta su DETRÁS
  // (Lienzo.fantasma) el editor muestra la pieza como va a salir; con VER (Lienzo.ver), la capa entera y lo tapado
  // teñido de rojo encima, como la máscara rápida de siempre. Sin ese campo o sin el módulo, como siempre.
  const TINTE='#ff1f3d';
  const apartes=new Map();let serieAparte=0;
  function aparte(c){
    const W=c.canvas.width,H=c.canvas.height,clave=W+'x'+H;let k=apartes.get(clave);
    if(!k){if(apartes.size>3)apartes.clear();k=document.createElement('canvas');k.width=W;k.height=H;apartes.set(clave,k);}
    if(!c.canvas.__capa)c.canvas.__capa='aparte:'+(++serieAparte);
    k.__capa=c.canvas.__capa;k.__vista=c.canvas.__vista===true;return k;
  }
  function dibujaCapa(c,o,d,w,h,t,p,sinFondo){
    const M=(o.detras||Lienzo.fantasma===o.id)&&Lienzo.mascara&&Lienzo.sinMascara!==o.id&&c.canvas?.width?Lienzo.mascara(o,d,c.canvas.width,c.canvas.height,D.fotoEnCurso()):null;
    if(!M){dibujaCruda(c,o,d,w,h,t,p,sinFondo);return;}
    const k=aparte(c),x=k.getContext('2d');
    x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.globalCompositeOperation='source-over';x.clearRect(0,0,k.width,k.height);
    x.save();x.setTransform(c.getTransform());x.globalAlpha=c.globalAlpha;dibujaCruda(x,o,d,w,h,t,p,sinFondo);x.restore();
    c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;
    if(Lienzo.ver===o.id&&c.canvas.__fantasmas===true){   // (VER: la capa entera y lo tapado teñido, a la mitad)
      c.drawImage(k,0,0);x.globalCompositeOperation='copy';x.drawImage(M,0,0,k.width,k.height);
      x.globalCompositeOperation='source-in';x.fillStyle=TINTE;x.fillRect(0,0,k.width,k.height);x.globalCompositeOperation='source-over';
      c.globalAlpha=.5;c.drawImage(k,0,0);c.restore();return;
    }
    x.globalCompositeOperation='destination-out';x.drawImage(M,0,0,k.width,k.height);x.globalCompositeOperation='source-over';
    c.drawImage(k,0,0);c.restore();
  }
  function dibujaCruda(c,o,d,w,h,t,p,sinFondo){
    const def=tipos.get(o.tipo);if(!def)return;   // (un tipo que no cargó no se dibuja, pero se queda en la pieza)
    const k=uDe(w,h)*(o.escala||1);
    c.translate(o.x*w,o.y*h);c.rotate(o.giro||0);c.scale(k,k);
    if(o.opacidad!=null&&o.opacidad<1)c.globalAlpha*=Math.max(0,o.opacidad);
    const en=entorno(d,w,h,sinFondo,c.canvas?.__vista===true),mueve=D.movPropio(o),grano=o.grano>0&&CON_GRANO.has(o.tipo);
    if(o.tipo==='texto'||!(mueve||grano)){def.dibuja(c,o,t,en);return;}
    const e=mueve?D.estadoMov(o.mov,t,0):null;let m={w:120,h:120};try{m=def.caja(o,en)||m;}catch(_){}
    if(grano&&c.canvas?.width){
      const canvas=c.canvas,tr=c.getTransform(),vivo=(()=>{try{return !!def.seMueve?.(o);}catch(_){return false;}})();
      const clave=JSON.stringify([o,[tr.a,tr.b,tr.c,tr.d,tr.e,tr.f].map(v=>Math.round(v*100)),vivo?t:null,en.paleta]);
      const G=D.porGrafica(c,canvas,'g|'+o.id,clave,x=>def.dibuja(x,o,t,en),[D.pasoGrano(o,d)],t);
      if(G){D.conMov(c,e,m.w,m.h,x=>D.ponGrafica(x,G,canvas.width,canvas.height,tr));return;}
    }
    D.conMov(c,e,m.w,m.h,x=>def.dibuja(x,o,t,en));
  }
  D.capaLibre=dibujaCapa;
  D.capaSeMueve=o=>{if(D.movPropio(o))return true;const def=tipos.get(o.tipo);try{return !!def?.seMueve?.(o);}catch(_){return false;}};

  // ── TEXTO: las letras de la casa (flipTipos), en renglones, con color, letra, peso, alineación y efecto ──────────
  // Campos nuevos (una capa sin ellos se dibuja como siempre, punto por punto): `letra` puede ser el id de una familia
  // de flipTipos (las de la casa siguen siendo su índice), `cursiva` (si la familia tiene ese eje), `mov` (movimiento
  // propio), `curva` (−100…100: arco hacia arriba o hacia abajo; ±100 = círculo; cada renglón en su arco, todos con
  // el mismo centro), `grano` (0…1) y `granoTam` (0…1, el tamaño del grano de la foto de abajo al nacer). El efecto es
  // un índice de Dibujo.efectosCapa (VHS y PÍXEL van después de los de la pieza).
  const medidas=new Map();
  const PESOS=[['FINA',-.3],['NORMAL',0],['GRUESA',.25]];
  const q50=v=>Math.round(v*50)/50;
  // Una familia diferida (cuando existan: `lista` falso y `carga()` → promesa) se pide una vez y, mientras llega, la
  // capa va en la primera de la casa.
  const pedidas=new Set();
  function familiaLista(id){
    const f=flipTipos.familias().find(x=>x.id===id);if(!f)return false;
    if(f.lista===false&&typeof f.carga==='function'){
      if(!pedidas.has(id)){pedidas.add(id);Promise.resolve().then(()=>f.carga()).then(()=>{medidas.clear();Lienzo.api?.repinta?.();},()=>{}).finally(()=>pedidas.delete(id));}
      return false;
    }
    return f.lista!==false;
  }
  // La familia y los ejes de una capa de texto: con su peso, su cursiva y lo que el movimiento le sume al peso.
  function letraDe(o,masPeso=0){
    const peso=Number.isFinite(o.peso)?o.peso:0,cual=typeof o.letra==='string'&&familiaLista(o.letra)?o.letra:D.clamp(typeof o.letra==='string'?0:o.letra|0,0,D.fonts.length-1);
    const p=peso+masPeso,[familia,ejes]=D.ejes(cual,p?{peso:p}:null);
    if(o.cursiva&&'cursiva' in ejes)ejes.cursiva=1;
    return [familia,ejes,cual];
  }
  // mov: lo que el movimiento le cambia a la letra en este cuadro ({clave, peso} o {clave, ola: [por letra]}).
  function mideTexto(o,mov=null){
    const peso=Number.isFinite(o.peso)?o.peso:0,texto=String(o.texto||''),letra=typeof o.letra==='string'?o.letra:D.clamp(o.letra|0,0,D.fonts.length-1);
    const clave=letra+'|'+peso+'|'+texto+(o.cursiva?'|c':'')+(mov?'|'+mov.clave:'');let m=medidas.get(clave);if(m)return m;
    if(medidas.size>300)medidas.clear();
    const [familia,ejes]=letraDe(o),[,ejesMov]=mov?.peso?letraDe(o,mov.peso):[0,ejes];
    const porLetra=mov?.ola?(i=>({...ejes,peso:D.clamp(q50((ejes.peso??.7)+(mov.ola[i]||0)),0,1)})):null;
    const H=flipTipos.mide('H',familia,ejes,100),capY=H.y,capH=Math.max(1,H.alto),paso=capH*1.5;
    const filas=texto.split('\n').map(l=>{const v=l.replace(/\s+$/,'');if(!v)return {vacia:true,x:0,ancho:0};
      const ej=porLetra?(i=>porLetra(i)):ejesMov,mm=flipTipos.mide(v,familia,ej,100),av=mm.avances||[],bordes=[];
      if(av.length===v.length){for(const a of av)bordes.push(a.x);const u=av[av.length-1];bordes.push(u?u.x+u.avance:0);}else for(let j=0;j<=v.length;j++)bordes.push(mm.x+mm.ancho*j/Math.max(1,v.length));
      return {path:flipTipos.traza(v,familia,ej,100),x:mm.x,ancho:mm.ancho,avance:mm.avance,bordes,v,av,ej};});
    const ancho=Math.max(capH*.6,...filas.map(f=>f.ancho)),alto=capH+(filas.length-1)*paso;
    m={filas,capY,capH,paso,ancho,alto,familia};medidas.set(clave,m);return m;
  }
  function pintaTexto(k,o,m,tinta,curva=0){
    if(curva){pintaArco(k,o,m,tinta,curva);return;}
    const al=o.alinea||'centro';
    k.fillStyle=tinta;
    m.filas.forEach((f,i)=>{
      if(f.vacia)return;
      const yc=-m.alto/2+m.capH/2+i*m.paso,x=al==='izq'?-m.ancho/2-f.x:al==='der'?m.ancho/2-f.x-f.ancho:-(f.x+f.ancho/2);
      k.save();k.translate(x,yc-(m.capY+m.capH/2));k.fill(f.path);k.restore();
    });
  }
  // CURVA: cada letra rígida, sobre su arco (la letra sigue siendo su contorno). Un renglón de largo L con curva c
  // recorre 2π·|c|/100 de un círculo de radio R = L / ese ángulo (±100: el círculo entero); con varios renglones todos
  // comparten el centro y cada uno va a su radio (los de afuera, más grandes): el que más vuelta da recorre ese ángulo y
  // los demás menos, sin encimarse. Positivo: arco hacia arriba (el centro queda abajo). El dibujo se centra en su caja.
  const curvaDe=o=>Lienzo.escribiendo===o.id?0:D.clamp(Math.round(+o.curva||0),-100,100);
  function letrasDe(f,m){
    if(f.letras)return f.letras;
    const pz=flipTipos.piezas(f.v,m.familia,f.ej,100),porIndice=new Map();
    for(const q of pz){let x=porIndice.get(q.indice);if(!x){x=new Path2D();porIndice.set(q.indice,x);}x.addPath(q.path);}
    f.letras=f.av.map((a,i)=>({path:porIndice.get(i)||null,cx:a.x+a.avance/2,ancho:a.avance}));
    return f.letras;
  }
  function arcoDe(o,m,curva){
    const al=o.alinea||'centro',clave=curva+'|'+al;m.arcos||(m.arcos=new Map());
    let a=m.arcos.get(clave);if(a)return a;
    // (el radio de referencia: el que hace que el renglón que más vuelta da recorra justo ese ángulo; los demás, menos)
    const s=Math.sign(curva),th=2*Math.PI*Math.abs(curva)/100,letras=[];
    let R0=Math.max(m.ancho,1)/th;
    m.filas.forEach((f,i)=>{if(!f.vacia)R0=Math.max(R0,Math.max(f.ancho,1)/th+s*(-m.alto/2+m.capH/2+i*m.paso));});
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    m.filas.forEach((f,i)=>{
      if(f.vacia)return;
      const yc=-m.alto/2+m.capH/2+i*m.paso,x=al==='izq'?-m.ancho/2-f.x:al==='der'?m.ancho/2-f.x-f.ancho:-(f.x+f.ancho/2);
      const R=Math.max(m.capH*.75,R0-s*yc);
      for(const l of letrasDe(f,m)){
        const fi=(x+l.cx)/R,px=R*Math.sin(fi),py=s*(R0-R*Math.cos(fi)),g=s*fi,co=Math.cos(g),si=Math.sin(g),hw=l.ancho/2,hh=m.capH/2;
        for(const [u,v] of [[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]]){const X=px+u*co-v*si,Y=py+u*si+v*co;x0=Math.min(x0,X);x1=Math.max(x1,X);y0=Math.min(y0,Y);y1=Math.max(y1,Y);}
        if(l.path)letras.push({path:l.path,cx:l.cx,px,py,g});
      }
    });
    if(x0===Infinity){x0=y0=-1;x1=y1=1;}
    a={letras,cx:(x0+x1)/2,cy:(y0+y1)/2,w:x1-x0,h:y1-y0};
    if(m.arcos.size>40)m.arcos.clear();m.arcos.set(clave,a);return a;
  }
  function pintaArco(k,o,m,tinta,curva){
    const a=arcoDe(o,m,curva);k.fillStyle=tinta;
    for(const l of a.letras){k.save();k.translate(l.px-a.cx,l.py-a.cy);k.rotate(l.g);k.translate(-l.cx,-(m.capY+m.capH/2));k.fill(l.path);k.restore();}
  }
  // La medida de la capa (sin escala): la recta o la del arco.
  function cajaTexto(o,m=mideTexto(o)){
    const c=curvaDe(o);
    if(c){const a=arcoDe(o,m,c);return {w:a.w*1.08+16,h:a.h+m.capH*.5,arco:a};}
    return {w:m.ancho*1.08+16,h:m.alto+m.capH*.5};
  }
  // ¿La capa trae algo de lo nuevo? Sin nada, se dibuja por el camino de siempre (idéntico a como estaba).
  const textoNuevo=o=>o.mov!=null||!!(+o.curva)||o.grano>0||!!o.cursiva||typeof o.letra==='string'||(o.efecto|0)>=D.effects.length;
  // Lo que el movimiento le cambia a la letra en un cuadro: RESPIRAR, el peso de todas; OLA, el de cada letra.
  function movLetra(o,e,t){
    if(!e)return null;
    if(o.mov==='ola'){
      const n=Math.min(80,String(o.texto||'').length),ola=[];
      for(let i=0;i<n;i++)ola.push(Math.round((flipMovimiento.estado('ola',{},t,i).ejes.peso||0)*25)/25);
      return {clave:'ola:'+ola.join(','),ola};
    }
    const p=e.ejes?.peso;return p?{clave:'p:'+q50(p),peso:q50(p)}:null;
  }
  function dibujaTexto(c,o,t,en){
    const e=D.estadoMov(o.mov,t,0),mov=movLetra(o,e,t),m=mideTexto(o,mov),base=mov?mideTexto(o):m,tinta=o.color||en.paleta[1],curva=curvaDe(o);
    const caja=cajaTexto(o,base),W=caja.arco?caja.arco.w:m.ancho,H=caja.arco?caja.arco.h:m.alto,pinta=k=>pintaTexto(k,o,m,tinta,curva);
    const ef=D.EFECTOS_CAPA[o.efecto|0];
    if((ef||o.grano>0)&&o.texto?.trim()&&c.canvas?.width){
      const canvas=c.canvas,tr=c.getTransform(),alto=m.capH*Math.hypot(tr.c,tr.d),pasadas=[];
      if(ef){const aj=D.ajustesEfecto(ef,['',...en.paleta],en.paleta[0],tinta,alto,canvas.width,canvas.height,en.doc);if(D.EN_CAJA.has(ef))Object.assign(aj,{caja:D.cajaUV(c,W,H,canvas.width,canvas.height),alto});pasadas.push({ef,ajustes:aj});}
      if(o.grano>0)pasadas.push(D.pasoGrano(o,en.doc,alto));
      const clave=JSON.stringify([o.texto,letraDe(o)[2],o.peso,o.cursiva,o.alinea,curva,mov?.clave||'',tinta,[tr.a,tr.b,tr.c,tr.d,tr.e,tr.f].map(v=>Math.round(v*100)),en.paleta,o.efecto|0,o.grano,o.granoTam]);
      const G=D.porGrafica(c,canvas,o.id,clave,pinta,pasadas,t);
      if(G){
        // (PÍXEL: lo hecho se mueve de bloque en bloque, sin girar ni escalar, y sin suavizar: sigue siendo píxel)
        const bl=ef==='pixel'?Math.max(2,Math.floor(alto*(1/22+.45*(1/8-1/22))+.5))/Math.max(1e-6,Math.hypot(tr.c,tr.d)):0,rej=bl?enRejilla(e,W,H,bl):e;
        D.conMov(c,rej,W,H,k=>{if(bl)k.imageSmoothingEnabled=false;D.ponGrafica(k,G,canvas.width,canvas.height,tr);});return;
      }
    }
    D.conMov(c,e,W,H,pinta);
  }
  // Un estado de movimiento llevado a la rejilla de bloques (bl en unidades de la capa): sin giro ni escala.
  function enRejilla(e,W,H,bl){
    if(!e)return e;
    const r=s=>({...s,giro:0,escala:1,dx:Math.round(s.dx*W/bl)*bl/W,dy:Math.round(s.dy*H/bl)*bl/H});
    return {...r(e),ecos:(e.ecos||[]).map(r)};
  }
  // ESCRIBIR: dónde cae cada borde de letra de un texto libre (para poner el cursor donde se toca y dibujarlo encima,
  // fuera de la pieza), en px del lienzo relativos al centro de la capa y sin girar. Igual que Dibujo.filasDeLetra.
  // (escribiendo, el texto va recto: la curva vuelve al dar LISTO)
  function filasDeTexto(o,d,w,h){
    const m=mideTexto(o),al=o.alinea||'centro',k=uDe(w,h)*(o.escala||1),texto=String(o.texto||'');
    let desde=0;
    const filas=m.filas.map((f,i)=>{
      const yc=-m.alto/2+m.capH/2+i*m.paso,largo=texto.split('\n')[i]?.length||0;
      const x0=f.vacia?(al==='izq'?-m.ancho/2:al==='der'?m.ancho/2:0):al==='izq'?-m.ancho/2-f.x:al==='der'?m.ancho/2-f.x-f.ancho:-(f.x+f.ancho/2);
      const bordes=f.vacia?[x0]:f.bordes.map(b=>x0+b);
      while(bordes.length<largo+1)bordes.push(bordes[bordes.length-1]);   // (espacios del final: se quedan al cierre)
      const r={desde,largo,yc:yc*k,alto:m.capH*1.3*k,xs:bordes.map(b=>b*k)};desde+=largo+1;return r;
    });
    return {x:o.x*w,y:o.y*h,angle:o.giro||0,filas};
  }
  registra('texto',{
    nombre:'TEXTO',
    crea:(o,en)=>({texto:o.texto??'',letra:o.letra??0,peso:o.peso??0,efecto:o.efecto??0,alinea:o.alinea||'centro',color:o.color||en.paleta[1]}),
    caja(o){const c=cajaTexto(o);return {w:c.w,h:c.h};},
    dibuja(c,o,t,en){
      if(textoNuevo(o)){dibujaTexto(c,o,t,en);return;}
      const m=mideTexto(o),tinta=o.color||en.paleta[1];
      const ef=D.EFECTOS[o.efecto|0];
      if(ef&&o.texto?.trim()){
        const canvas=c.canvas,tr=c.getTransform(),alto=m.capH*Math.hypot(tr.c,tr.d);
        const clave=JSON.stringify([o.texto,letraDe(o)[2],o.peso,o.alinea,tinta,[tr.a,tr.b,tr.c,tr.d,tr.e,tr.f].map(v=>Math.round(v*100)),en.paleta]);
        const hecho=D.conEfecto(c,canvas,o.id,clave,ef,D.ajustesEfecto(ef,['',...en.paleta],en.paleta[0],tinta,alto,canvas.width,canvas.height,en.doc),t,k=>pintaTexto(k,o,m,tinta));
        if(hecho)return;
      }
      pintaTexto(c,o,m,tinta);
    },
    toca(o,x,y,en,holgura=0){const m=mideTexto(o),c=cajaTexto(o,m),hx=Math.max((c.arco?c.arco.w:m.ancho)/2+24,holgura),hy=Math.max((c.arco?c.arco.h:m.alto)/2+m.capH*.4,holgura);return Math.abs(x)<=hx&&Math.abs(y)<=hy;},
    seMueve:o=>D.movPropio(o)||D.EFECTOS_CAPA[o.efecto|0]==='casete',
  });
  // ── GRANO AL NACER: el de la foto que queda bajo un texto nuevo (x, y: fracciones de la pieza) ──────────────────
  // Solo si hay una foto debajo (la imagen de fondo, la foto a sangre de la plantilla o una capa con foto que lo
  // cubra); si no, null (nace en 0). Cuánto: se dibuja lo de abajo a 1080 de ancho, sin el acabado de la pieza (ese
  // también le cae a la letra), y en una franja de medio ancho se mide la luz en alta frecuencia por bloques de 16 px
  // (lo que queda al quitar el promedio de 7 × 7); el grano es el piso: el 40 % de bloques más lisos, donde la foto no
  // tiene dibujo, solo grano (ahí el grano se ve menos que en los medios tonos: se le da 1,6 veces). De qué tamaño: el de un punto de la foto como se ve en la pieza (el grano de una foto
  // vive en sus puntos; agrandada, se agranda con ella). La tabla dice cuánto da el grano de capa a cantidad 1 en cada
  // tamaño (medido con este mismo medidor sobre un gris medio).
  const TAM_SIGMA=[[0,.0428],[.1,.0525],[.2,.0635],[.3,.074],[.4,.0842],[.5,.0892],[.6,.0902],[.7,.0841],[.8,.0761],[.9,.0631],[1,.0454]];
  const interpola=(tabla,x)=>{if(x<=tabla[0][0])return tabla[0][1];for(let i=1;i<tabla.length;i++)if(x<=tabla[i][0]){const u=(x-tabla[i-1][0])/(tabla[i][0]-tabla[i-1][0]);return tabla[i-1][1]+u*(tabla[i][1]-tabla[i-1][1]);}return tabla[tabla.length-1][1];};
  // La foto bajo el punto y cuántos px de la pieza a 1080 mide uno de sus puntos (null: no hay foto).
  function fotoBajo(d,foto,x,y,hasta){
    const W=1080,H=W/D.formats[d.format][2],natural=im=>Math.max(1,im.naturalWidth||im.width||1);
    const fondo=d.fondo?.tipo==='imagen'&&d.fondo.fotoId&&D.fotos.get(d.fondo.fotoId);
    let s=null;
    if(fondo)s=D.encuadre(d.fondo,natural(fondo),fondo.naturalHeight||fondo.height||1,W,H).cubre;
    const propio=['liso','degradado','imagen'].includes(d.fondo?.tipo);
    if(!propio&&d.photoMeta&&foto?.naturalWidth){const plan=D.composition(d);if(['sangre','duotono'].includes(plan.mode))s=W/(plan.photoCrop.width*natural(foto));}
    for(let i=0;i<Math.min(hasta,d.objects.length);i++){
      const o=d.objects[i];if(!o.tipo||o.oculta||!JSON.stringify(o).includes('"fotoId":"'))continue;
      const b=caja(o,d,W,H),dx=x*W-b.x,dy=y*H-b.y,co=Math.cos(b.angle),si=Math.sin(b.angle);
      if(Math.abs(dx*co+dy*si)>b.width/2||Math.abs(dy*co-dx*si)>b.height/2)continue;
      const im=o.fotoId&&D.imagen(o.fotoId);s=im?b.width/natural(im)*(o.encuadre?.zoom||1):1;
    }
    return s;
  }
  // El medidor (también lo usa la prueba con el grano propio): σ del residuo en el piso de la imagen.
  function mideGrano(Y,rw,rh){
    const r=3,I=new Float64Array((rw+1)*(rh+1));
    for(let y=0;y<rh;y++){let f=0;for(let x=0;x<rw;x++){f+=Y[y*rw+x];I[(y+1)*(rw+1)+x+1]=I[y*(rw+1)+x+1]+f;}}
    const B=16,bloques=[];
    for(let by=r;by+B<=rh-r;by+=B)for(let bx=r;bx+B<=rw-r;bx+=B){
      let s=0,s2=0,n=0;
      for(let y=by;y<by+B;y++)for(let x=bx;x<bx+B;x++){
        const a=(y-r)*(rw+1)+(x-r),b=(y-r)*(rw+1)+(x+r+1),c=(y+r+1)*(rw+1)+(x-r),e=(y+r+1)*(rw+1)+(x+r+1);
        const v=Y[y*rw+x]-(I[e]-I[b]-I[c]+I[a])/49;s+=v;s2+=v*v;n++;
      }
      bloques.push(Math.sqrt(Math.max(0,s2/n-(s/n)**2)));
    }
    if(!bloques.length)return null;
    bloques.sort((p,q)=>p-q);const piso=bloques.slice(0,Math.max(1,Math.round(bloques.length*.4)));
    return {s3:piso.reduce((t,v)=>t+v,0)/piso.length};
  }
  function granoBajo(d,foto,x,y,hasta=d.objects.length){
    const s=d&&fotoBajo(d,foto,x,y,hasta);if(!s)return null;
    const W=1080,H=Math.round(W/D.formats[d.format][2]),cv=document.createElement('canvas');cv.width=W;cv.height=H;cv.__capa='grano:medida';
    D.draw(cv,d,foto,0,null,null,{hasta,acabado:false});
    const rw=Math.round(W*.5),rh=Math.max(48,Math.round(Math.min(H*.12,W*.16)));
    const x0=D.clamp(Math.round(x*W-rw/2),0,W-rw),y0=D.clamp(Math.round(y*H-rh/2),0,H-rh);
    const px=cv.getContext('2d',{willReadFrequently:true}).getImageData(x0,y0,rw,rh).data;cv.width=0;cv.height=0;
    const Y=new Float32Array(rw*rh);for(let i=0;i<Y.length;i++)Y[i]=(.2126*px[4*i]+.7152*px[4*i+1]+.0722*px[4*i+2])/255;
    const m=mideGrano(Y,rw,rh);if(!m||m.s3<.004)return null;
    // (el tamaño: el mando de flipEfectos es 0,85 · 14^tam px a 1080; su octava más fina mide 0,46 de eso: se le
    // pide que mida un punto y fracción de la foto, como se ve el grano de una foto)
    const tam=D.clamp(Math.log(Math.max(.85,2.6*s)/.85)/Math.log(14),0,1),grano=D.clamp(1.6*m.s3/interpola(TAM_SIGMA,tam),0,1);
    return grano<.02?null:{grano:Math.round(grano*100)/100,tam:Math.round(tam*100)/100,medida:{s3:m.s3,punto:s}};
  }
  // ── FORMA: rectángulo, elipse o línea, con relleno y contorno ─────────────────────────────────────────────────
  registra('forma',{
    nombre:'FORMA',
    crea:(o,en)=>{const f=o.figura||'rect';return {figura:f,w:o.w||(f==='linea'?520:420),h:o.h||(f==='elipse'?420:300),
      color:o.color!==undefined?o.color:(f==='linea'?en.paleta[1]:en.paleta[2]),contorno:o.contorno!==undefined?o.contorno:null,grosor:o.grosor||(f==='linea'?14:10)};},
    caja:o=>o.figura==='linea'?{w:o.w||520,h:Math.max(o.grosor||14,40)}:{w:o.w||420,h:o.h||300},
    dibuja(c,o){
      const w=o.w||420,h=o.h||300,g=o.grosor||10;
      c.beginPath();
      if(o.figura==='linea'){c.moveTo(-w/2,0);c.lineTo(w/2,0);c.lineCap='round';c.lineWidth=g;c.strokeStyle=o.color||o.contorno||'#171b12';c.stroke();return;}   // (la línea va en su color)
      if(o.figura==='elipse')c.ellipse(0,0,w/2,h/2,0,0,2*Math.PI);else c.rect(-w/2,-h/2,w,h);
      if(o.color){c.fillStyle=o.color;c.fill();}
      if(o.contorno){
        c.beginPath();   // (el contorno va por dentro: la forma no crece al engrosarlo)
        if(o.figura==='elipse')c.ellipse(0,0,Math.max(.5,w/2-g/2),Math.max(.5,h/2-g/2),0,0,2*Math.PI);else c.rect(-w/2+g/2,-h/2+g/2,Math.max(1,w-g),Math.max(1,h-g));
        c.lineWidth=g;c.strokeStyle=o.contorno;c.lineJoin='miter';c.stroke();
      }
    },
    toca(o,x,y,en,holgura=0){
      const w=o.w||420,h=o.h||300,m=Math.max(10,holgura);
      if(o.figura==='linea')return Math.abs(x)<=w/2+Math.max(20,holgura)&&Math.abs(y)<=Math.max(o.grosor||14,40)/2+Math.max(20,holgura);
      if(o.figura==='elipse')return (x/(w/2+m))**2+(y/(h/2+m))**2<=1;
      return Math.abs(x)<=Math.max(w/2,holgura)&&Math.abs(y)<=Math.max(h/2,holgura);
    },
  });
  // ── IMAGEN: una foto del aparato como capa (su Blob en el almacén «fotos», por fotoId) ─────────────────────────
  registra('imagen',{
    nombre:'IMAGEN',
    crea:o=>{const a=o.aspecto||1,l=o.lado||640;return {fotoId:o.fotoId||null,w:a>=1?l:l*a,h:a>=1?l/a:l};},
    caja:o=>({w:o.w||640,h:o.h||640}),
    dibuja(c,o,t,en){
      const im=o.fotoId&&en.imagen(o.fotoId),w=o.w||640,h=o.h||640;
      if(im){if(!D.ajusta?.(c,im,0,0,im.naturalWidth||im.width,im.naturalHeight||im.height,-w/2,-h/2,w,h,o.ajustes))c.drawImage(im,-w/2,-h/2,w,h);}
      else if(en.vista){c.fillStyle='rgba(128,128,128,.25)';c.fillRect(-w/2,-h/2,w,h);}
    },
  });

  return {registra,registraBandeja,bandeja:()=>bandeja,tipos:()=>[...tipos.keys()],tipo:t=>tipos.get(t)||null,crea,normaliza,esLibre,nombreDe,
    caja,toca,bajo,centro,ponCentro,escalaDe,giroDe,ponEscala,ponGiro,suelta,entorno,u:uDe,mideTexto,filasDeTexto,PESOS,nuevoId,CON_GRANO,familiaLista,granoBajo,mideGrano,prepara:o=>tipos.get(o?.tipo)?.prepara?.(o),
    adorno,adornos,capaPorId,conCandado,ponCandado,quitaDe,fotoEs:f=>{hayFoto=f;},
    escribiendo:null,api:null,
    // (DETRÁS: detras.js pone mascara(capa, doc, w, h, foto) → lienzo w × h con alfa = lo tapado; sinMascara: el id de
    // la capa que se dibuja sin ella —el editor la pone después, quieta en la pieza—; fantasma: la que se está pintando;
    // ver: la que se ve entera con lo tapado teñido)
    mascara:null,sinMascara:null,fantasma:null,ver:null};
})();
