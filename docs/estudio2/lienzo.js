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
  function nombreDe(o){
    if(!o)return '';
    if(o.nombre)return MAYUS(o.nombre).slice(0,24);
    if(o.tipo==='texto'&&o.texto?.trim())return MAYUS(o.texto.trim().split('\n')[0]).slice(0,18);
    if(o.tipo==='forma')return {rect:'RECTÁNGULO',elipse:'ELIPSE',linea:'LÍNEA'}[o.figura]||'FORMA';
    if(o.tipo)return tipos.get(o.tipo)?.nombre||MAYUS(o.tipo);
    if(o.role==='title'&&o.text)return MAYUS(o.text).slice(0,18);
    return o.label||'CAPA';
  }
  // LA CAJA de una capa en px de un lienzo w × h: centro, medida (sin girar), giro y medio ancho/alto que ocupa ya girada.
  function caja(o,d,w,h){
    if(!o.tipo){const g=D.geometry(o,d,w,h);return {x:g.x,y:g.y,width:g.width,height:g.height,angle:g.angle,rx:g.rx,ry:g.ry};}
    const def=tipos.get(o.tipo),u=uDe(w,h),k=u*(o.escala||1);
    let m={w:120,h:120};try{if(def)m=def.caja(o,entorno(d,w,h))||m;}catch(_){}
    const width=Math.max(1,m.w*k),height=Math.max(1,m.h*k),a=o.giro||0,s=Math.abs(Math.sin(a)),c=Math.abs(Math.cos(a));
    return {x:o.x*w,y:o.y*h,width,height,angle:a,rx:(width*c+height*s)/2,ry:(width*s+height*c)/2};
  }
  // ¿El punto (px, py) toca la capa? minimo: medio lado mínimo en px (un dedo atina a una capa chica).
  function toca(o,d,w,h,px,py,minimo=0){
    if(o.oculta||o.candado)return false;
    if(!o.tipo&&o.role!=='graphic'&&!o.text)return false;
    const b=caja(o,d,w,h),x=px-b.x,y=py-b.y,co=Math.cos(b.angle),si=Math.sin(b.angle),lx=x*co+y*si,ly=y*co-x*si;
    if(Math.abs(lx)>Math.max(b.width/2,minimo)||Math.abs(ly)>Math.max(b.height/2,minimo))return false;
    const def=o.tipo&&tipos.get(o.tipo);
    if(def?.toca&&b.width/2>minimo&&b.height/2>minimo){const k=uDe(w,h)*(o.escala||1);try{return !!def.toca(o,lx/k,ly/k,entorno(d,w,h));}catch(_){return true;}}
    return true;
  }
  // Lo que queda bajo un punto, de la de encima a la de abajo (solo las que se pueden tomar).
  function bajo(d,w,h,px,py,minimo=0){return d.objects.slice().reverse().filter(o=>toca(o,d,w,h,px,py,minimo));}
  // MOVER, ESCALAR, GIRAR. Una de plantilla se mueve con dx, dy, scale y angle; una libre con x, y, escala y giro.
  function centro(o,d,w,h){const b=caja(o,d,w,h);return {x:b.x,y:b.y};}
  function ponCentro(o,d,w,h,cx,cy){
    if(o.tipo){o.x=cx/w;o.y=cy/h;return;}
    const plan=D.composition(d),base=plan[o.role]||plan.place;o.dx=cx/w-base[0];o.dy=cy/h-base[1];
  }
  const escalaDe=o=>o.tipo?o.escala||1:o.scale;
  const giroDe=o=>o.tipo?o.giro||0:o.angle;
  function ponEscala(o,v){if(o.tipo)o.escala=D.clamp(v,.05,40);else o.scale=D.clamp(v,.05,12);}
  function ponGiro(o,v){if(o.tipo)o.giro=v;else o.angle=v;}
  // SOLTAR una capa de plantilla: queda `libre` (ya no topa contra el borde). Si el borde no la estaba topando, sus
  // números no se tocan y se ve igual a cualquier tamaño, punto por punto. Si la topaba, su lugar y su escala de ahora
  // pasan a sus datos, medidos en el lienzo donde se toca (w × h): ahí se ve igual; a otro tamaño cuyo alto se
  // redondea distinto puede correrse una fracción de píxel en los bordes (y el gesto que la soltó la mueve enseguida).
  function suelta(o,d,w=1000,h=w/D.formats[d.format][2]){
    if(o.tipo||o.libre)return false;
    const g=D.geometry(o,d,w,h),plan=D.composition(d),base=plan[o.role]||plan.place;
    if(g.x!==(base[0]+o.dx)*w)o.dx=g.x/w-base[0];
    if(g.y!==(base[1]+o.dy)*h)o.dy=g.y/h-base[1];
    const s=g.width/(base[2]*w);if(Math.abs(s-o.scale)>1e-12*Math.max(1,Math.abs(o.scale)))o.scale=s;
    o.libre=true;
    return true;
  }
  // Dibujar una capa libre (Dibujo la llama en su lugar de la pila): su lugar, su giro, su escala y su opacidad.
  function dibujaCapa(c,o,d,w,h,t,p,sinFondo){
    const def=tipos.get(o.tipo);if(!def)return;   // (un tipo que no cargó no se dibuja, pero se queda en la pieza)
    const k=uDe(w,h)*(o.escala||1);
    c.translate(o.x*w,o.y*h);c.rotate(o.giro||0);c.scale(k,k);
    if(o.opacidad!=null&&o.opacidad<1)c.globalAlpha*=Math.max(0,o.opacidad);
    def.dibuja(c,o,t,entorno(d,w,h,sinFondo,c.canvas?.__vista===true));
  }
  D.capaLibre=dibujaCapa;
  D.capaSeMueve=o=>{const def=tipos.get(o.tipo);try{return !!def?.seMueve?.(o);}catch(_){return false;}};

  // ── TEXTO: las letras de la casa (flipTipos), en renglones, con color, letra, peso, alineación y efecto ──────────
  const medidas=new Map();
  const PESOS=[['FINA',-.3],['NORMAL',0],['GRUESA',.25]];
  function mideTexto(o){
    const letra=D.clamp(o.letra|0,0,D.fonts.length-1),peso=Number.isFinite(o.peso)?o.peso:0,texto=String(o.texto||'');
    const clave=letra+'|'+peso+'|'+texto;let m=medidas.get(clave);if(m)return m;
    if(medidas.size>300)medidas.clear();
    const [familia,ejes]=D.ejes(letra,peso?{peso}:null);
    const H=flipTipos.mide('H',familia,ejes,100),capY=H.y,capH=Math.max(1,H.alto),paso=capH*1.5;
    const filas=texto.split('\n').map(l=>{const v=l.replace(/\s+$/,'');if(!v)return {vacia:true,x:0,ancho:0};
      const mm=flipTipos.mide(v,familia,ejes,100);return {path:flipTipos.traza(v,familia,ejes,100),x:mm.x,ancho:mm.ancho,avance:mm.avance};});
    const ancho=Math.max(capH*.6,...filas.map(f=>f.ancho)),alto=capH+(filas.length-1)*paso;
    m={filas,capY,capH,paso,ancho,alto};medidas.set(clave,m);return m;
  }
  function pintaTexto(k,o,m,tinta){
    const al=o.alinea||'centro';
    k.fillStyle=tinta;
    m.filas.forEach((f,i)=>{
      if(f.vacia)return;
      const yc=-m.alto/2+m.capH/2+i*m.paso,x=al==='izq'?-m.ancho/2-f.x:al==='der'?m.ancho/2-f.x-f.ancho:-(f.x+f.ancho/2);
      k.save();k.translate(x,yc-(m.capY+m.capH/2));k.fill(f.path);k.restore();
    });
  }
  // El cursor de escribir, quieto, al final del último renglón: solo en el editor, nunca en la salida.
  function pintaCursor(k,o,m,tinta){
    const al=o.alinea||'centro',i=m.filas.length-1,f=m.filas[i],yc=-m.alto/2+m.capH/2+i*m.paso;
    const x=f.vacia?(al==='izq'?-m.ancho/2:al==='der'?m.ancho/2:0):al==='izq'?-m.ancho/2+f.ancho:al==='der'?m.ancho/2:f.ancho/2;
    k.fillStyle=tinta;k.fillRect(x+m.capH*.08,yc-m.capH*.72,Math.max(2.5,m.capH*.06),m.capH*1.44);
  }
  registra('texto',{
    nombre:'TEXTO',
    crea:(o,en)=>({texto:o.texto??'',letra:o.letra??0,peso:o.peso??0,efecto:o.efecto??0,alinea:o.alinea||'centro',color:o.color||en.paleta[1]}),
    caja(o){const m=mideTexto(o);return {w:m.ancho*1.08+16,h:m.alto+m.capH*.5};},
    dibuja(c,o,t,en){
      const m=mideTexto(o),tinta=o.color||en.paleta[1],cursor=en.vista&&Lienzo.escribiendo===o.id;
      const ef=D.EFECTOS[o.efecto|0];
      if(ef&&o.texto?.trim()){
        const canvas=c.canvas,tr=c.getTransform(),alto=m.capH*Math.hypot(tr.c,tr.d);
        const clave=JSON.stringify([o.texto,o.letra,o.peso,o.alinea,tinta,[tr.a,tr.b,tr.c,tr.d,tr.e,tr.f].map(v=>Math.round(v*100)),en.paleta]);
        const hecho=D.conEfecto(c,canvas,o.id,clave,ef,D.ajustesEfecto(ef,['',...en.paleta],en.paleta[0],tinta,alto,canvas.width,canvas.height,en.doc),t,k=>pintaTexto(k,o,m,tinta));
        if(hecho){if(cursor)pintaCursor(c,o,m,tinta);return;}
      }
      pintaTexto(c,o,m,tinta);if(cursor)pintaCursor(c,o,m,tinta);
    },
    toca(o,x,y){const m=mideTexto(o);return Math.abs(x)<=m.ancho/2+24&&Math.abs(y)<=m.alto/2+m.capH*.4;},
  });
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
    toca(o,x,y){
      const w=o.w||420,h=o.h||300;
      if(o.figura==='linea')return Math.abs(x)<=w/2+20&&Math.abs(y)<=Math.max(o.grosor||14,40)/2+20;
      if(o.figura==='elipse')return (x/(w/2+10))**2+(y/(h/2+10))**2<=1;
      return true;
    },
  });
  // ── IMAGEN: una foto del aparato como capa (su Blob en el almacén «fotos», por fotoId) ─────────────────────────
  registra('imagen',{
    nombre:'IMAGEN',
    crea:o=>{const a=o.aspecto||1,l=o.lado||640;return {fotoId:o.fotoId||null,w:a>=1?l:l*a,h:a>=1?l/a:l};},
    caja:o=>({w:o.w||640,h:o.h||640}),
    dibuja(c,o,t,en){
      const im=o.fotoId&&en.imagen(o.fotoId),w=o.w||640,h=o.h||640;
      if(im)c.drawImage(im,-w/2,-h/2,w,h);
      else if(en.vista){c.fillStyle='rgba(128,128,128,.25)';c.fillRect(-w/2,-h/2,w,h);}
    },
  });

  return {registra,registraBandeja,bandeja:()=>bandeja,tipos:()=>[...tipos.keys()],tipo:t=>tipos.get(t)||null,crea,normaliza,esLibre,nombreDe,
    caja,toca,bajo,centro,ponCentro,escalaDe,giroDe,ponEscala,ponGiro,suelta,entorno,u:uDe,mideTexto,PESOS,nuevoId,
    escribiendo:null,api:null};
})();
