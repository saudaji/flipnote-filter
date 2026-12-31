'use strict';
// REVELAR: la pieza entera revelada como una sola foto, con la misma película de FILM (film.js, sus cuentas tal cual)
// o con la trama de DSI (dsi.js) con que se toman las fotos de FLIP: grano, halo y color compartidos, como si letras,
// pegatinas y recortes se hubieran impreso junto con la foto. Es una perilla de la pieza:
//   d.style.revelado = { id: 'RETRATO400' | … | 'BNNOCHE3200' | 'DSI', foto: true }   (sin el campo: como siempre)
// (con más ids —'VFD:CRT', 'COMIC:GRABADO'…— o con mandos movidos, la dibuja el motor de las cámaras: camaras.js)
// Tres repartos:
//   · LO PUESTO (de fábrica si hay una foto debajo): la película cae sobre lo que está encima de la foto (letras,
//     figuras, pegatinas, trazos): su tono, su color y su grano; y su halo, calculado con la luz de esas capas, se
//     derrama sobre la foto de alrededor. La foto se queda como está: ya viene revelada de la cámara y revelarla otra
//     vez le doblaría el grano y el contraste. Cuentas: se revela la pieza entera (F) y la foto sola (Fb, se guarda);
//     sobre lo puesto va F; fuera, la foto más lo que lo puesto le cambió a la película (F − Fb): el halo y el borde
//     del baño.
//   · TODO (de fábrica sin foto debajo; con FOTO TAMBIÉN, siempre): la pieza compuesta entera pasa por la película.
//   · SOLO LA FOTO (en: 'foto'): el filtro cae en la foto y lo de encima se queda como se puso, nítido.
// «La foto» es el fondo con imagen, la foto a sangre de una plantilla y las capas de IMAGEN de hasta abajo.
// La película va con sus mandos de fábrica (35 MM, papel NORMAL, sin empuje ni óptica) y una semilla por pieza: el grano
// no cambia de un cuadro al siguiente (el GIF y el video lo llevan quieto) y la vista y lo que se saca son lo mismo.
// DSI: la trama de la cámara (256 puntos de ancho, BAYER, las rayas de su pantalla) en las dos tintas de la pieza (de
// su fondo y su tinta: la clara de papel, la oscura de tinta); LO PUESTO va en la rejilla de la trama, sobre la foto.
const Revelado=(()=>{
  const D=Dibujo,DSI='DSI';
  // Las películas, en el orden y con los nombres de la cámara.
  const PELICULAS=[['RETRATO400','RETRATO 400'],['CALIDO200','CÁLIDO 200'],['CINE500T','CINE 500T'],['CALLE400','CALLE 400'],['AMBAR160','ÁMBAR 160'],
    ['CINE250D','CINE 250D'],['OCASO400','OCASO 400'],['VIVA50','DIAPO VIVA 50'],['REPORTAJE64','REPORTAJE 64'],['CRUZADO100','CRUZADO 100'],['PLATA200','PLATA 200'],
    ['REVES200','AL REVÉS 200'],['PURPURA400','PÚRPURA 400'],['BNFINO100','B/N FINO 100'],['BNCLASICO400','B/N CLÁSICO 400'],['BNORTO80','B/N ORTO 80'],['BNNOCHE3200','B/N NOCHE 3200']];
  const aqui=(typeof document!=='undefined'&&document.currentScript&&document.currentScript.src)||'';
  const medida={ms:0,n:0,ultimo:''};
  // ── EL MOTOR DE FILM, a demanda (en la app quizá ya está: la cámara lo cargó) ────────────────────────────────────
  let pedido=null,motor=null,avisa=null;
  const listas=new Set(),pidiendo=new Set();
  function cargaFilm(){
    if(globalThis.flipFilm?.archiveRenderer)return Promise.resolve(globalThis.flipFilm);
    // (en la app, por la misma lista que la cámara y en su orden: así FILM la encuentra ya cargada)
    if(!pedido)pedido=(typeof _flipEnsure==='function'?_flipEnsure(['film-optica.js','film-acutancia.js','film.js']):new Promise((ok,no)=>{
      const s=document.createElement('script');s.src=new URL('../film.js',aqui||location.href).href;s.onload=ok;s.onerror=()=>no(new Error('film.js'));document.head.append(s);
    })).then(()=>globalThis.flipFilm).catch(err=>{pedido=null;throw err;});
    return pedido;
  }
  const repinta=()=>{try{Lienzo.api?.repinta?.();}catch(_){}try{avisa?.();}catch(_){}};
  // Las tablas de una película se calculan en su hilo (en la vista no se espera: la pieza se revela al llegar).
  function pideTablas(id){
    if(listas.has(id)||pidiendo.has(id))return;pidiendo.add(id);
    cargaFilm().then(f=>f.ready(id,0,1,0,0)).then(()=>{listas.add(id);repinta();},err=>console.error(err)).finally(()=>pidiendo.delete(id));
  }
  // El revelador propio (su gráfica aparte: la de la cámara no se toca).
  function revelador(f){
    if(motor&&motor.f===f)return motor.r;
    try{motor={f,r:f.archiveRenderer()};return motor.r;}catch(err){console.error(err);return null;}
  }
  // Los mandos de fábrica de la cámara para esa película, con la semilla de la pieza.
  function ajustes(f,id,d){
    const ph=f.physics;
    return {stock:id,ev:0,push:0,light:0,luces:Math.round(ph.LUCES.negative*10)/10,resplandor:0,difusion:0,acutancia:0,format:ph.F35,paper:1,filter:0,toner:0,
      grain:true,live:false,mirror:false,seed:((D.semillaDe(d)%211)+211)%211*1.37};
  }
  // ── LA FOTO DE LA PIEZA ───────────────────────────────────────────────────────────────────────────────────────
  // k: cuántas capas de la pila son «la foto» (las de IMAGEN de hasta abajo; las ocultas no cortan la cuenta).
  function base(d,photo){
    let k=0;while(k<d.objects.length&&(d.objects[k].tipo==='imagen'||d.objects[k].oculta&&d.objects[k].tipo))k++;
    while(k>0&&d.objects[k-1].oculta)k--;
    const imagenes=d.objects.slice(0,k).some(o=>!o.oculta&&o.fotoId),f=d.fondo;
    const fondo=f?.tipo==='imagen'&&!!f.fotoId;
    const sangre=!D.conFondo(d)&&!!d.photoMeta&&!!(photo?.naturalWidth||photo?.width)&&['sangre','duotono'].includes(D.composition(d).mode);
    return {k,hay:imagenes||fondo||sangre};
  }
  // ── LIENZOS DE PASO ───────────────────────────────────────────────────────────────────────────────────────────
  const hojas=new Map();
  function hoja(n,w,h){
    let c=hojas.get(n);if(!c){c=document.createElement('canvas');c.__capa='revelado:'+n;hojas.set(n,c);}
    if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
    return c;
  }
  // Lo puesto: lo que va encima de la foto, sobre transparente (con los adornos del acomodo).
  function puesto(d,photo,t,k,w,h,capas){
    if(capas)return typeof capas==='function'?capas():capas;
    const L=hoja('puesto',w,h);L.__vista=false;
    D.draw(L,d,photo,t,null,null,{base:false,desde:k,acabado:false});
    return L;
  }
  // La foto sola (sin los adornos ni lo puesto), guardada mientras no cambie.
  const bases=new Map();
  function claveBase(d,photo,k,t,w,h){
    const capas=d.objects.slice(0,k),mueve=capas.some(o=>!o.oculta&&D.capaSeMueve?.(o));
    const {revelado,...estilo}=d.style,video=d.fondo?.medio==='video'?D.imagen?.(d.fondo.fotoId)?.currentTime:'';
    return w+'x'+h+'|'+(mueve?t:'')+'|'+(video||'')+'|'+JSON.stringify([d.format,d.fondo||null,capas,estilo,d.paleta||null,photo?(photo.__fotoId||photo.src?.length||photo.width||1):0,d.photoMeta?.focus||null,d.photoMeta?.aspect||null]);
  }
  function fotoSola(d,photo,k,t,w,h){
    const clave=claveBase(d,photo,k,t,w,h);let e=bases.get(clave);
    if(e){bases.delete(clave);bases.set(clave,e);return e;}   // (la más usada, al final)
    while(bases.size>=3){const [c0,e0]=bases.entries().next().value;bases.delete(c0);suelta(e0);}
    const B=document.createElement('canvas');B.width=w;B.height=h;B.__capa='revelado:base';
    D.draw(B,d,photo,t,null,null,{hasta:k,adornos:false,acabado:false});
    e={clave,B,tex:null,fb:''};bases.set(clave,e);return e;
  }
  function suelta(e){
    try{const G=mezcla;if(G&&e.tex){G.gl.deleteTexture(e.tex.B);G.gl.deleteTexture(e.tex.Fb);}}catch(_){}
    e.B.width=e.B.height=0;e.tex=null;
  }
  // ── LA MEZCLA (LO PUESTO): su gráfica, chica y aparte ──────────────────────────────────────────────────────────
  const VS=`#version 300 es
in vec2 p;out vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
  const FS=`#version 300 es
precision highp float;in vec2 v;out vec4 o;
uniform sampler2D uF,uFb,uB,uL;
void main(){
  vec3 F=texture(uF,v).rgb,Fb=texture(uFb,v).rgb,B=texture(uB,v).rgb;float m=texture(uL,v).a;
  o=vec4(mix(clamp(B+F-Fb,0.,1.),F,m),1.);
}`;
  let mezcla=null;
  function grafica(){
    if(mezcla===false)return null;if(mezcla&&!mezcla.gl.isContextLost())return mezcla;
    try{
      const cv=document.createElement('canvas'),gl=cv.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,premultipliedAlpha:false,preserveDrawingBuffer:false});
      if(!gl)throw new Error('REVELAR: sin WebGL 2');
      const sh=(t,src)=>{const x=gl.createShader(t);gl.shaderSource(x,src);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x;};
      const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.bindAttribLocation(pr,0,'p');gl.linkProgram(pr);
      if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pr));
      const q=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,q);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      const tex=()=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);for(const [a,b] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,a,b);return t;};
      gl.useProgram(pr);
      const u={};for(const n of ['uF','uFb','uB','uL'])u[n]=gl.getUniformLocation(pr,n);
      gl.uniform1i(u.uF,0);gl.uniform1i(u.uFb,1);gl.uniform1i(u.uB,2);gl.uniform1i(u.uL,3);
      cv.addEventListener('webglcontextlost',e=>{e.preventDefault();for(const e0 of bases.values())e0.tex=null;mezcla=null;});
      mezcla={cv,gl,pr,tex,F:tex(),L:tex()};
      return mezcla;
    }catch(err){console.error(err);mezcla=false;return null;}
  }
  function sube(gl,unidad,t,fuente){
    gl.activeTexture(gl.TEXTURE0+unidad);gl.bindTexture(gl.TEXTURE_2D,t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,fuente);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  }
  const pon=(c,fuente,w,h,suave=true)=>{c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='copy';c.imageSmoothingEnabled=suave;c.drawImage(fuente,0,0,w,h);c.restore();};
  // ── PELÍCULA ──────────────────────────────────────────────────────────────────────────────────────────────────
  function pelicula(c,canvas,d,photo,t,capas,sinFondo,id,entera){
    const f=globalThis.flipFilm;
    if(!f?.archiveRenderer){cargaFilm().then(repinta,err=>console.error(err));return false;}
    if(!f.physics.STOCKS[id])return false;
    // (la vista y las miniaturas no esperan a las tablas de una película nueva: se piden a su hilo y la pieza se revela al
    //  llegar; lo que se saca —y la capa de la app— sí espera: si faltan, se calculan en el acto)
    if((canvas.__vista===true||Math.max(canvas.width,canvas.height)<400)&&!listas.has(id)){pideTablas(id);return false;}
    const r=revelador(f);if(!r)return false;
    const w=canvas.width,h=canvas.height,o={...ajustes(f,id,d),w,h};
    if(sinFondo){   // (sin fondo —CAPAS de la app—: lo puesto se revela sobre un gris medio y conserva su alfa; sin halo)
      const g=hoja('gris',w,h),x=g.getContext('2d');x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='copy';x.fillStyle='#777';x.fillRect(0,0,w,h);x.globalCompositeOperation='source-over';x.drawImage(canvas,0,0);
      const F=r.develop(g,o);if(!F)return false;
      c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-atop';c.drawImage(F,0,0,w,h);c.restore();return true;
    }
    const {k,hay}=base(d,photo),todo=entera||!!d.style.revelado.foto||!hay;
    // (la foto viene de un RAW: ella se revela desde el sensor y lo puesto cae encima con la misma película)
    if(todo&&!k&&typeof CrudoFilm!=='undefined'&&CrudoFilm.suyo(d)){
      const X=CrudoFilm.revelada(d,id,ajustes(f,id,d),w,h,r,repinta);
      if(X){const S=delCrudo(d,photo,t,w,h,X);if(entera||!d.objects.some(o=>!o.oculta)){pon(c,S,w,h);return true;}return conLoPuesto(c,canvas,d,photo,t,capas,id,r,o,k,S,X.__clave);}
    }
    if(todo){const F=r.develop(canvas,o);if(!F)return false;pon(c,F,w,h);return true;}
    return conLoPuesto(c,canvas,d,photo,t,capas,id,r,o,k,null,'');
  }
  // La pieza dibujada con la foto ya revelada en lugar de la suya (su encuadre y sus AJUSTES le caen igual).
  function delCrudo(d,photo,t,w,h,X){
    const S=hoja('crudo',w,h),f=d.fondo.fotoId,im=D.fotos.get(f);D.fotos.set(f,X);
    try{D.draw(S,d,photo,t,null,null,{hasta:0,adornos:false,acabado:false});}finally{if(im)D.fotos.set(f,im);else D.fotos.delete(f);}
    return S;
  }
  // Lo puesto por la película, sobre la foto: la suya tal cual o, si se da (S), otra ya revelada.
  function conLoPuesto(c,canvas,d,photo,t,capas,id,r,o,k,S,sello){
    const w=canvas.width,h=canvas.height,cf=id+'|'+o.seed,G=grafica();if(!G)return false;
    const gl=G.gl,e=fotoSola(d,photo,k,t,w,h);
    if(!e.tex)e.tex={B:G.tex(),Fb:G.tex()},e.fb='',e.sb=null;
    if(e.sb!==sello){sube(gl,2,e.tex.B,S||e.B);e.sb=sello;}
    if(e.fb!==cf){const Fb=r.develop(e.B,o);if(!Fb)return false;sube(gl,1,e.tex.Fb,Fb);e.fb=cf;}
    const L=puesto(d,photo,t,k,w,h,capas),F=r.develop(canvas,o);if(!F)return false;
    if(G.cv.width!==w||G.cv.height!==h){G.cv.width=w;G.cv.height=h;}
    gl.useProgram(G.pr);sube(gl,0,G.F,F);sube(gl,3,G.L,L);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,e.tex.Fb);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,e.tex.B);
    gl.viewport(0,0,w,h);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    pon(c,G.cv,w,h);return true;
  }
  // ── DSI ───────────────────────────────────────────────────────────────────────────────────────────────────────
  const rgb=hex=>[1,3,5].map(i=>parseInt(String(hex).slice(i,i+2),16)||0);
  const luz=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
  function tintas(d){const p=D.paletteOf(d),a=rgb(p[1]),b=rgb(p[2]);return luz(a)>=luz(b)?{paper:a,ink:b}:{paper:b,ink:a};}
  // Como la cámara: el recorte centrado de la proporción de la trama.
  function recorte(sw0,sh0,dw,dh){const vA=sw0/sh0,cA=dw/dh;let sx=0,sy=0,sw=sw0,sh=sh0;if(vA>cA){sw=sh*cA;sx=(sw0-sw)/2;}else{sh=sw/cA;sy=(sh0-sh)/2;}return [sx,sy,sw,sh];}
  const rayas=new Map();
  function rayasDe(w,h,sh){
    const clave=w+'x'+h+':'+sh;let c=rayas.get(clave);
    if(!c){if(rayas.size>3)rayas.clear();c=document.createElement('canvas');c.width=w;c.height=h;flipDsi.rayas(c.getContext('2d'),w,h,sh);rayas.set(clave,c);}
    return c;
  }
  function dsi(c,canvas,d,photo,t,capas,sinFondo,entera){
    if(!globalThis.flipDsi)return false;
    const w=canvas.width,h=canvas.height,sw=256,sh=Math.max(64,Math.min(512,Math.round(256*h/w)&~1));
    const m=hoja('dsi',sw,sh),x=m.getContext('2d',{willReadFrequently:true}),[sx,sy,cw,ch]=recorte(w,h,sw,sh);
    x.save();x.setTransform(1,0,0,1,0,0);x.imageSmoothingEnabled=false;x.globalCompositeOperation='copy';x.drawImage(canvas,sx,sy,cw,ch,0,0,sw,sh);x.restore();
    const src=x.getImageData(0,0,sw,sh).data,out=new Uint8ClampedArray(sw*sh*4),T=flipDsi.TRAMAS[0],ti=tintas(d);
    flipDsi.trama(src,out,sw,sh,{data:T.data,n:T.n,cell:1,autoLevels:false,base:0,range:255,paper:ti.paper,ink:ti.ink});
    x.putImageData(new ImageData(out,sw,sh),0,0);
    const R=rayasDe(w,h,sh);
    if(sinFondo){c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.imageSmoothingEnabled=false;c.globalCompositeOperation='source-atop';c.drawImage(m,0,0,w,h);c.drawImage(R,0,0);c.restore();return true;}
    const {k,hay}=base(d,photo),todo=entera||!!d.style.revelado.foto||!hay;
    if(todo){pon(c,m,w,h,false);c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.drawImage(R,0,0);c.restore();return true;}
    // LO PUESTO: la trama solo donde hay algo puesto, en la rejilla de la trama (un punto entero o nada), sobre la foto
    const L=puesto(d,photo,t,k,w,h,capas),q=hoja('dsi-mascara',sw,sh),y=q.getContext('2d',{willReadFrequently:true});
    y.save();y.setTransform(1,0,0,1,0,0);y.imageSmoothingEnabled=true;y.imageSmoothingQuality='low';y.globalCompositeOperation='copy';y.drawImage(L,sx,sy,cw,ch,0,0,sw,sh);y.restore();
    const a=y.getImageData(0,0,sw,sh);for(let i=3;i<a.data.length;i+=4){const v=a.data[i]>=128?255:0;a.data[i-3]=a.data[i-2]=a.data[i-1]=0;a.data[i]=v;}y.putImageData(a,0,0);
    const z=hoja('dsi-puesto',w,h),zx=z.getContext('2d');
    pon(zx,m,w,h,false);zx.save();zx.globalCompositeOperation='source-over';zx.drawImage(R,0,0);zx.globalCompositeOperation='destination-in';zx.imageSmoothingEnabled=false;zx.drawImage(q,0,0,w,h);zx.restore();
    const e=fotoSola(d,photo,k,t,w,h);pon(c,e.B,w,h);
    c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.drawImage(z,0,0);c.restore();return true;
  }
  // ── LAS DEMÁS CÁMARAS (camaras.js) ────────────────────────────────────────────────────────────────────────────
  // (las que meten la imagen en una escena o en una estampilla no se pueden poner solo encima: van con todo)
  const ESCENAS=/^(CONSOLA:(?!B128|B32|NOCHE)|PRENSA:(ENGR|INK|ISSUE|MIA))/;
  function camara(c,canvas,d,photo,t,capas,sinFondo,entera){
    const w=canvas.width,h=canvas.height,r=d.style.revelado;
    if(sinFondo){
      const g=hoja('gris',w,h),x=g.getContext('2d');x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='copy';x.fillStyle='#777';x.fillRect(0,0,w,h);x.globalCompositeOperation='source-over';x.drawImage(canvas,0,0);
      const F=Camaras.aplica(g,d,t,canvas);if(!F)return false;
      c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-atop';c.drawImage(F,0,0,w,h);c.restore();return true;
    }
    const {k,hay}=base(d,photo),F=Camaras.aplica(canvas,d,t,canvas);if(!F)return false;
    if(entera||r.foto||!hay||ESCENAS.test(r.id)){pon(c,F,w,h);return true;}
    const z=hoja('camara-puesto',w,h),y=z.getContext('2d');pon(y,F,w,h);
    y.save();y.setTransform(1,0,0,1,0,0);y.globalCompositeOperation='destination-in';y.drawImage(puesto(d,photo,t,k,w,h,capas),0,0);y.restore();
    pon(c,fotoSola(d,photo,k,t,w,h).B,w,h);c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.drawImage(z,0,0);c.restore();return true;
  }
  // ── LA ENTRADA (Dibujo la llama al final de un dibujo entero, antes del acabado) ─────────────────────────────────
  function revela(c,canvas,d,photo,t,capas,sinFondo){
    const r=d.style.revelado;if(!r||!r.id)return false;
    if(canvas.width<2||canvas.height<2)return false;
    const t0=performance.now();let hecho=false;
    const pasa=entera=>typeof Camaras!=='undefined'&&Camaras.mia(r)?camara(c,canvas,d,photo,t,capas,sinFondo,entera)
      :r.id===DSI?dsi(c,canvas,d,photo,t,capas,sinFondo,entera):pelicula(c,canvas,d,photo,t,capas,sinFondo,r.id,entera);
    try{
      const b=r.en==='foto'&&!sinFondo?base(d,photo):null;
      if(b?.hay){   // SOLO LA FOTO: ella sola por el filtro y, encima, lo puesto tal cual
        const L=puesto(d,photo,t,b.k,canvas.width,canvas.height,capas);
        pon(c,fotoSola(d,photo,b.k,t,canvas.width,canvas.height).B,canvas.width,canvas.height);hecho=pasa(true);
        c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.drawImage(L,0,0);c.restore();
      }else hecho=pasa(false);
    }
    catch(err){console.error(err);hecho=false;}
    const ms=performance.now()-t0;medida.ms=ms;medida.n++;medida.ultimo=r.id+' '+canvas.width+'×'+canvas.height+(hecho?'':' (sin revelar)');
    return hecho;
  }
  D.revela=revela;
  const nombre=id=>id===DSI?'DSI':(PELICULAS.find(p=>p[0]===id)||[0,id])[1];
  return {PELICULAS,DSI,nombre,base,cargaFilm,pideTablas,listas,medida,revela,
    // (la app pide repintar su capa cuando llega una película: identidad-capa.js)
    alLlegar:fn=>{avisa=fn;},
    // ¿Se revela todo o solo lo puesto? (para la fila de REVELAR)
    reparto:(d,photo)=>{const r=d.style.revelado;if(!r)return '';const {hay}=base(d,photo);return r.en==='foto'&&hay?'foto':r.foto||!hay?'todo':'puesto';}};
})();
