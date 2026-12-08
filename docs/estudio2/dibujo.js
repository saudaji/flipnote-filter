// Coordenadas de documento independientes del visor y de la densidad de pantalla.
'use strict';
const Dibujo = (() => {
  const palettes = [
    ['ÓXIDO','#e7442c','#271d17','#ffc699','#751d1b','#fbedd1'],
    ['MAREA','#263fb7','#f5eacb','#97c9f3','#111f68','#d4f384'],
    ['PULPA','#ead8bd','#33212d','#d34461','#a98779','#f6a0ae'],
    ['MUSGO','#dbef81','#243829','#729448','#b1c064','#fffcce'],
    ['CARBÓN','#292825','#fff3cb','#ef633e','#726b57','#f5b15d'],
    ['VIOLETA','#b5a3d7','#271a38','#58457b','#dcc5bf','#efe879'],
    ['NIEBLA','#c6d8d6','#172f35','#648c8b','#4b6b7a','#f6ead4'],
    ['COBRE','#ec985f','#321e26','#935345','#f5c47b','#ffe8d3']
  ];
  // Las letras son las de flipTipos (dibujadas en casa); cada una con sus ejes de fábrica o los que aquí se fijan.
  const fonts=[['GORDA','GORDA',{}],['MÓDULO','MODULO',{}],['TITULAR','TITULAR',{}],['ESTRECHA','GORDA',{ancho:.1,peso:.82}]];
  // Los efectos de letra son los de flipEfectos (el primero deja la letra lisa).
  const effects=['LISO','MALLA','LÍNEAS','DESFASE','ESTIRAR','ESCURRIR','ENGORDAR','FLUIR'];
  const EFECTOS=[null,'malla','lineas','desfase','estirar','escurrir','engordar','fluir'];
  // Los movimientos son los de flipMovimiento que se dicen con mover, girar, escalar y los ejes de la letra.
  const motion=['QUIETO','FLOTAR','LATIR','REBOTAR','TEMBLAR','RESPIRAR'];
  const MOVS=[null,'flotar','latir','rebotar','temblar','respirar'];
  const kits=['ORBITAL','PLIEGUE','IRIS','ESTRATOS','ANILLOS','ABANICO','ONDA','PRISMA'];
  const MOTIVOS=['motivo-orbital','motivo-pliegue','motivo-iris','motivo-estratos','motivo-anillos','motivo-abanico','motivo-onda','motivo-prisma'];
  // El acabado de la pieza entera (flipEfectos «acabado»): limpio, papel o polvo.
  const ACABADOS=[null,{grano:.34,polvo:.28,papel:.72},{grano:.7,polvo:.74,papel:.24}];
  const LAZO=4;                       // segundos que dura el bucle de una pieza
  const formats=[['CARTEL','4:5',4/5],['HISTORIA','9:16',9/16],['CUADRADO','1:1',1],['PORTADA','16:9',16/9],['AVATAR','1:1',1]];
  const hash=s=>Array.from(s).reduce((n,c)=>(Math.imul(n,31)+c.codePointAt(0))>>>0,7);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const wrap=(n,len)=>(n%len+len)%len;
  const layoutNames=['DESBORDE','CAMPO','COLUMNA','BANDAS','EMBLEMA','PARTICIÓN','OBLICUA','SILENCIO'];
  const photoModes=['letras','duotono','sangre','letras','sangre','sello','duotono','sangre'];
  function identity(word,serial){
    const seed=hash(word), slot=wrap(serial,8), cycle=Math.floor(serial/8);
    // Un paso impar recorre las ocho posiciones antes de volver a la primera.
    const layout=wrap((seed>>>8)+slot*(1+2*((seed>>>13)%4)),8);
    const edition=wrap(cycle+layout+(seed>>>18),3);
    const draw=hash(word+'|'+serial), mix=Math.imul(draw^(draw>>>16),0x45d9f3b)>>>0;
    return {layout,edition,pal:wrap(seed+3*slot+cycle,8),font:wrap((seed>>>7)+slot+cycle,fonts.length),
      effect:wrap((mix>>>9),effects.length),kit:wrap((seed>>>12)+slot+3*cycle,8),motion:1+wrap(mix>>>17,motion.length-1),finish:edition};
  }
  function layers(word){
    const input=Entrada.read(word);
    return [['graphic','GRÁFICO',''],['title','TÍTULO',input.title],['date','FECHA',input.date],['time','HORA',input.time],['place','LUGAR',input.place]].map(([id,label,text])=>({id,role:id,label,text,dx:0,dy:0,scale:1,angle:0}));
  }
  // La propuesta i de una palabra (y de su foto, si la hay): la misma pieza que da la galería de la página.
  function propuesta(word,i,meta=null){
    const d={style:identity(word+(meta?.colors.join('')||''),i),format:0,locks:{},objects:layers(word),round:i,photoMeta:meta||null};
    arrange(d);return d;
  }
  // Sin fondo (CAPAS: la pieza sobre otra imagen): solo la letra y los gráficos. Fuera el fondo, las cartelas que lo
  // repiten detrás de la letra y el acabado de la pieza entera. Sin pedirlo, todo como siempre.
  let sinFondo=false;
  // La paleta de la pieza: la propia (doc.paleta, cinco colores elegidos a mano) o la predeterminada / la de su foto.
  const paletteOf=d=>Array.isArray(d.paleta)&&d.paleta.length===5?['PROPIA',...d.paleta]:d.photoMeta?Entrada.palette(d.photoMeta,d.style.pal):palettes[d.style.pal];
  // Imágenes de fondo (doc.fondo.fotoId → imagen dibujable). Las pone quien carga el proyecto (flipProyectos.prepara);
  // si falta una, se avisa una vez a `falta` (si la página lo da) y mientras tanto el fondo va liso.
  const fotos=new Map(),pedidas=new Set();
  function imagenDe(id){
    const im=fotos.get(id);if(im)return im;
    if(id&&!pedidas.has(id)){pedidas.add(id);try{api.falta?.(id);}catch(_){}}
    return null;
  }
  // La ventana de la imagen de fondo que se ve (en píxeles de la imagen), con su centro (x, y de 0 a 1) y su escala.
  function encuadre(f,iw,ih,w,h){
    const escala=clamp(f.escala||1,1,6),cubre=Math.max(w/iw,h/ih)*escala,sw=w/cubre,sh=h/cubre;
    return {sx:clamp((f.x??.5)*iw-sw/2,0,iw-sw),sy:clamp((f.y??.5)*ih-sh/2,0,ih-sh),sw,sh,cubre};
  }
  const conFondo=d=>!!d.fondo&&['liso','degradado','imagen'].includes(d.fondo.tipo);
  function fondoPropio(c,d,w,h,p){
    const f=d.fondo;
    if(f.tipo==='degradado'){
      const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,p[1]);g.addColorStop(1,f.b||p[3]);rect(c,0,0,w,h,g);return;
    }
    rect(c,0,0,w,h,p[1]);
    const im=f.tipo==='imagen'&&imagenDe(f.fotoId);
    if(im){const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,v=encuadre(f,iw,ih,w,h);c.drawImage(im,v.sx,v.sy,v.sw,v.sh,0,0,w,h);}
  }
  const margin=.055;
  // Rectángulo de la fuente que realmente se ve después de llevarla a sangre.
  function crop(meta,aspect){
    const width=Math.min(1,aspect/meta.aspect),height=Math.min(1,meta.aspect/aspect);
    return {x:clamp(meta.focus.x-width/2,0,1-width),y:clamp(meta.focus.y-height/2,0,1-height),width,height};
  }
  function quiet(box,meta,frame){
    const [cx,cy,w,h]=box, f=meta.focus;
    const x=frame.x+(cx-w/2)*frame.width,y=frame.y+(cy-h/2)*frame.height;
    const bw=w*frame.width,bh=h*frame.height;
    const dx=Math.max(0,Math.min(x+bw,f.x+f.w/2)-Math.max(x,f.x-f.w/2));
    const dy=Math.max(0,Math.min(y+bh,f.y+f.h/2)-Math.max(y,f.y-f.h/2));
    let cost=12*dx*dy/Math.min(bw*bh,f.w*f.h);
    if(meta.energy){
      for(let j=0;j<3;j++)for(let i=0;i<7;i++){
        const gx=clamp(Math.floor((x+bw*(i+.5)/7)*8),0,7);
        const gy=clamp(Math.floor((y+bh*(j+.5)/3)*8),0,7);
        cost+=meta.energy[gy*8+gx]/(255*21);
      }
    }
    return cost;
  }
  const plans=new WeakMap();
  function composition(d){
    const layout=d.style.layout, ed=d.style.edition||0, fmt=d.format;
    const wide=fmt===3,tall=fmt===1,aspect=formats[fmt][2],meta=d.photoMeta;
    const long=(d.objects.find(o=>o.role==='title')?.text||'').trim().length>9;
    const signature=[fmt,layout,ed,long].join('/');
    let cache=plans.get(meta||layoutNames);
    if(!cache){cache=new Map();plans.set(meta||layoutNames,cache);}
    if(cache.has(signature))return cache.get(signature);
    const mx=margin*Math.min(1,1/aspect),my=margin*Math.min(1,aspect);
    const mode=meta?photoModes[layout]:null, photoCrop=meta?crop(meta,aspect):null;
    const left=ed!==1, flip=x=>left?x:1-x;
    let title,graphic,angle=0,dataAngle=0;
    let foot=.92,stack=null,split=null;
    const verticalGrid=wide||(ed===2&&!tall);
    const choose=candidates=>candidates.reduce((best,b)=>quiet(b,meta,photoCrop)<quiet(best,meta,photoCrop)?b:best);
    switch(layout){
      case 0: // El borde corta las astas exteriores, nunca una palabra de una frase.
        title=[.5,[.47,.58,.37][ed],long?.89:1.105,wide?.56:tall?.55:.62];
        graphic=[flip(.78),ed===1?.16:.77,wide?.35:.62,wide?.52:.40];
        foot=ed===1?.06:.94;break;
      case 1: // El motivo es el campo. El título es una pequeña cartela sobre la trama.
        graphic=[[.32,.68,.5][ed],.46,wide?1.45:1.9,tall?1.95:1.65];
        title=[flip(.33),ed===2?.23:.73,wide?.39:.53,wide?.14:.105];
        if(meta)title=choose([title,[.33,.17,.53,.105],[.67,.74,.53,.105],[.67,.19,.53,.105]]);
        foot=title[1]>.5?.94:.88;break;
      case 2:{ // Lomo editorial + contracampo.
        const col=wide?.29:.37;
        let side=left?col/2:1-col/2;
        if(meta)side=choose([[col/2,.4,col,.8],[1-col/2,.4,col,.8]])[0];
        split=side<.5?col:1-col;
        title=[side,ed===2?.31:.25,col-2*mx,wide?.23:.22];
        stack=[side,.57,col-2*mx,.069];graphic=[side<.5?.78:.22,.49,wide?.85:1.32,1.30];break;
      }
      case 3:
        title=[.5,.45,.92,wide?.68:.74];graphic=[flip(.82),.88,.22,.13];foot=.95;break;
      case 4:{ // El contorno viaja con la palabra al editarla.
        const width=wide?.52:(ed===1?.85:.76);
        const height=Math.min(wide?.72:.59,width*aspect*(ed===1?.46:.90));
        title=[.5,ed===2?.37:.49,width,height];
        if(meta){
          const small=wide?.32:.48,sh=small*aspect*(ed===1?.48:.82);
          title=choose([[mx+small/2,my+sh/2,small,sh],[1-mx-small/2,my+sh/2,small,sh],
            [mx+small/2,.83-sh/2,small,sh],[1-mx-small/2,.83-sh/2,small,sh]]);
        }
        graphic=[flip(.84),.19,.23,.23*aspect];foot=.94;break;
      }
      case 5:{ // Tres campos asimétricos, con un sello fotográfico en el campo menor.
        split=[.55,.68,.44][ed];
        title=verticalGrid?[split/2,.42,split-2*mx,.42]:[.5,split*.49,.90,split*.71];
        graphic=verticalGrid?[(1+split)/2,.43,(1-split)*.95,.76]:[flip(.30),(1+split)/2,.60,(1-split)*.94];
        stack=verticalGrid?[split/2,.70,split-2*mx,.085]:[flip(.80),split+(1-split)*.37,.30,(1-split)*.14];
        break;
      }
      case 6:
        angle=[-.15,.14,-.26][ed];dataAngle=angle;
        title=[.5,.49,wide?.86:.92,wide?.31:.26];
        if(meta)title=choose([[.50,.28,.86,.22],[.50,.69,.86,.22],[.50,.47,.86,.22]]);
        graphic=[flip(.76),title[1]>.49?.18:.78,wide?.52:.84,.63];
        foot=title[1]>.50?.12:.87;break;
      default:{
        const width=wide?.27:.40;
        title=[flip(.31),[.36,.67,.55][ed],width,wide?.13:.09];
        if(meta)title=choose([[.27,.22,width,.095],[.73,.23,width,.095],[.27,.66,width,.095],[.73,.67,width,.095]]);
        graphic=[title[0]-width*.42,title[1]-.10,.085,.085*aspect];
        stack=[title[0],title[1]+.107,width*.70,.034];break;
      }
    }
    // El avatar y el cuadrado comparten proporción. El avatar concentra la lectura
    // dentro del círculo de perfil y conserva el encuadre a sangre fuera de él.
    const avatar=fmt===4;
    if(avatar){
      if(layout===2){
        title=[title[0],.37,title[2],.16];stack=[title[0],.55,stack[2],.052];
      }else if(layout===5){
        title[3]*=.82;graphic[2]*=.83;
      }else{
        const pocket=b=>[.5+(b[0]-.5)*.67,.47+(b[1]-.5)*.68,b[2]*.83,b[3]*.84];
        title=pocket(title);
        if(meta&&['sangre','duotono'].includes(mode))title=choose([title,[title[0],.93-title[1],title[2],title[3]]]);
        if(layout===7){graphic=[title[0]-.13,title[1]-.08,.07,.07];stack=[title[0],title[1]+.09,.21,.028];}
        else foot=title[1]>.58?.20:.82;
      }
    }
    const data={};
    for(const [i,role] of ['date','time','place'].entries()){
      if(stack)data[role]=[stack[0],stack[1]+i*stack[3],stack[2],stack[3]*.78,0];
      else{
        const x=(avatar?[.28,.5,.72]:[mx+.105,.50,1-mx-.16])[i];
        data[role]=[x,foot+(layout===6?(x-.5)*aspect*Math.tan(dataAngle):0),(avatar?[.16,.14,.23]:[.21,.22,.32])[i],Math.min(.052,.045*aspect),dataAngle];
      }
    }
    const plan={title:[...title,angle],graphic:[...graphic,layout===6?angle:0],...data,split,verticalGrid,mode,photoCrop,mx,my};
    cache.set(signature,plan);return plan;
  }
  function geometry(o,d,w,h,plan=composition(d)){
    const [x,y,aw,ah,tilt]=plan[o.role]||plan.place;
    const angle=o.angle+tilt,sin=Math.abs(Math.sin(angle)),cos=Math.abs(Math.cos(angle));
    // (una capa de plantilla «libre» ya se tomó con el dedo: sin tope contra el borde, como cualquier capa)
    const bleed=o.libre||o.role==='graphic'||(o.role==='title'&&d.style.layout===0&&aw>1);
    const ww=aw*w,hh=ah*h,f=Math.min(w,h)*.023;
    const scale=bleed?o.scale:Math.min(o.scale,(w-2*f)/(ww*cos+hh*sin),(h-2*f)/(ww*sin+hh*cos));
    const width=ww*scale,height=hh*scale,rx=(width*cos+height*sin)/2,ry=(width*sin+height*cos)/2;
    return {x:clamp((x+o.dx)*w,bleed?0:rx+f,bleed?w:w-rx-f),y:clamp((y+o.dy)*h,bleed?0:ry+f,bleed?h:h-ry-f),
      width,height,rx,ry,angle};
  }
  function arrange(d, moving){
    // Se concilian las cajas de texto al soltar, también tras el cambio de proporción.
    const w=1000,h=w/formats[d.format][2],placed=[];
    const list=d.objects.filter(o=>o.role&&o.role!=='graphic'&&o.text&&!o.libre&&!o.oculta).sort((a,b)=>Number(a.id===moving)-Number(b.id===moving));
    for(const o of list){
      let g=geometry(o,d,w,h);
      const free=b=>placed.every(a=>Math.abs(a.x-b.x)>=a.rx+b.rx+4||Math.abs(a.y-b.y)>=a.ry+b.ry+4);
      if(!free(g)){
        const start=o.dy, sx=o.dx;
        search: for(let pass=0;pass<14;pass++){
          for(let step=0;step<=32;step++) for(const sign of [-1,1]){
            o.dy=start+sign*step/32;
            for(const xx of [0,-.25,.25]){o.dx=sx+xx;g=geometry(o,d,w,h);if(free(g)) break search;}
          }
          o.scale*=.85;
        }
      }
      placed.push(g);
    }
  }
  // GRÁFICOS: los motivos de flipGraficos, en la caja centrada en el origen. La semilla es de la propuesta.
  const semillaDe=d=>((d.round||0)*7919+(d.style.kit||0)*131+17)>>>0;
  function graficos(c,k,w,h,p,t,semilla){
    flipGraficos.pinta(c,MOTIVOS[k],{},{x:-w/2,y:-h/2,w,h},p.slice(1),semilla,t);
  }
  // LETRAS: las de título son contornos de flipTipos; los datos chicos van en la letra de la piel.
  const trazos=new Map();let ejesBase=null;
  function ejesDe(font,delta){
    if(!ejesBase){ejesBase={};for(const f of flipTipos.familias())ejesBase[f.id]=Object.fromEntries(f.ejes.map(e=>[e.id,e.def]));}
    const [,familia,fijos]=fonts[font],e={...ejesBase[familia],...fijos};
    if(delta)for(const k in delta)if(k in e)e[k]=clamp(e[k]+delta[k],0,1);
    for(const k in e)e[k]=Math.round(e[k]*50)/50;
    return [familia,e];
  }
  function tipos(c,value,font,display=true,delta=null){
    if(!display){
      c.font='600 100px Chivo, Arial, sans-serif';c.textAlign='left';c.textBaseline='alphabetic';
      const fuente=c.font,m=c.measureText(value),left=m.actualBoundingBoxLeft,right=m.actualBoundingBoxRight;
      return {width:Math.max(1,left+right),height:Math.max(1,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent),
        paint(k,stroke){
          k.font=fuente;k.textAlign='left';k.textBaseline='alphabetic';
          const x=(left-right)/2,y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
          if(stroke)k.strokeText(value,x,y);else k.fillText(value,x,y);
        }};
    }
    const [familia,ejes]=ejesDe(font,delta),key=familia+'|'+JSON.stringify(ejes)+'|'+value;
    let g=trazos.get(key);
    if(!g){
      if(trazos.size>260)trazos.clear();
      const m=flipTipos.mide(value,familia,ejes,100);
      g={m,path:flipTipos.traza(value,familia,ejes,100)};trazos.set(key,g);
    }
    const m=g.m,path=g.path,width=Math.max(1,m.ancho),height=Math.max(1,m.alto);
    return {width,height,paint(k,stroke){
      k.save();k.translate(-(m.x+m.ancho/2),-(m.y+m.alto/2));
      if(stroke)k.stroke(path);else k.fill(path);k.restore();
    }};
  }
  // La letra se pinta en la pieza (lisa) o en su capa aparte, la que luego pasa por flipEfectos; SALTA: la capa
  // ya está hecha y guardada, no se vuelve a pintar.
  const SALTA={};
  function pintaLetra(c,glyph,ink,capa,perfil){
    if(capa===SALTA)return;
    const k=capa||c;
    if(capa){k.save();k.setTransform(c.getTransform());k.globalAlpha=c.globalAlpha;}
    k.lineJoin='round';
    if(perfil){
      k.save();k.globalAlpha*=.19;k.fillStyle=ink;glyph.paint(k,false);k.restore();
      k.strokeStyle=ink;k.lineWidth=2.65;glyph.paint(k,true);
    }else{k.fillStyle=ink;glyph.paint(k,false);}
    if(capa)k.restore();
  }
  // MOVIMIENTO: el estado del bucle para una capa (quieto si la pieza no se mueve).
  const QUIETO={dx:0,dy:0,escala:1,giro:0,opacidad:1,ejes:null};
  function movimiento(d,t,indice){
    const id=MOVS[d.style.motion];
    if(!id||t==null)return QUIETO;
    const e=flipMovimiento.estado(id,{},t,indice);
    return {dx:e.dx,dy:e.dy,escala:e.escala,giro:e.giro,opacidad:e.opacidad,ejes:e.ejes&&Object.keys(e.ejes).length?e.ejes:null};
  }
  // EFECTOS: dos gráficas, una para la pieza grande (el lienzo que se edita y lo que se saca) y otra para las
  // muestras chicas, para que al alternar tamaños el motor no rehaga sus telas. Cada lienzo de destino guarda la
  // textura de su capa de letra: mientras la letra no cambie no se vuelve a pintar ni a subir.
  const graficas={},capas=new Map();let serie=0;
  function grafica(w,h){
    const clase=w*h>260000?'grande':'chica';let G=graficas[clase];
    if(G&&G.gl.isContextLost()){for(const [id,x] of capas)if(x.G===G)capas.delete(id);G=graficas[clase]=undefined;}
    if(G===false)return null;
    if(!G){
      try{
        const lienzo=document.createElement('canvas'),gl=lienzo.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:false,preserveDrawingBuffer:true});
        if(!gl||!window.flipEfectos)throw 0;
        const hoja=document.createElement('canvas');
        G=graficas[clase]={lienzo,gl,motor:flipEfectos.crea(gl),hoja,tinta:hoja.getContext('2d'),entera:null};
      }catch(_){graficas[clase]=false;return null;}
    }
    if(G.lienzo.width<w||G.lienzo.height<h){G.lienzo.width=Math.max(G.lienzo.width,w);G.lienzo.height=Math.max(G.lienzo.height,h);}
    return G;
  }
  function sube(G,tex,fuente){
    const gl=G.gl;
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,fuente);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    G.motor.invalida?.(tex);
  }
  function capaDe(lienzo,G,w,h){
    const id=lienzo.__capa||(lienzo.__capa=++serie);let x=capas.get(id);
    if(!x||x.G!==G){
      if(capas.size>=64){const viejo=[...capas].sort((a,b)=>a[1].uso-b[1].uso)[0];try{viejo[1].G.motor.invalida?.(viejo[1].tex);viejo[1].G.gl.deleteTexture(viejo[1].tex);}catch(_){}capas.delete(viejo[0]);}
      x={G,tex:G.gl.createTexture(),clave:'',uso:0};capas.set(id,x);
    }
    x.uso=++serie;
    if(G.hoja.width!==w||G.hoja.height!==h){G.hoja.width=w;G.hoja.height=h;}
    return x;
  }
  // Pasa una textura por un efecto y deja el resultado en el lienzo de la gráfica (abajo a la izquierda).
  function pasa(G,tex,w,h,id,ajustes,t){
    const gl=G.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,w,h);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.disable(gl.SCISSOR_TEST);
    G.motor.aplica(tex,w,h,id,ajustes,t,null);
  }
  // El acabado de la pieza entera: se sube lo pintado y vuelve con grano, polvo y papel.
  function acabado(c,canvas,d,p,t){
    const mandos=ACABADOS[d.style.finish||0],w=canvas.width,h=canvas.height;
    if(!mandos||sinFondo)return;
    const G=grafica(w,h);if(!G)return;
    try{
      const gl=G.gl;G.entera||(G.entera=gl.createTexture());
      sube(G,G.entera,canvas);
      pasa(G,G.entera,w,h,'acabado',{...mandos,paleta:p.slice(1),semilla:semillaDe(d)},t);
      c.save();c.setTransform(1,0,0,1,0,0);c.globalCompositeOperation='copy';
      c.drawImage(G.lienzo,0,G.lienzo.height-h,w,h,0,0,w,h);c.restore();
    }catch(_){}
  }
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const light=color=>rgb(color).reduce((s,v,i)=>s+v*[.213,.715,.072][i],0);
  function contrast(bg,...colors){return colors.reduce((a,b)=>Math.abs(light(a)-light(bg))>=Math.abs(light(b)-light(bg))?a:b);}
  function photoInks(p){
    const sorted=p.slice(1).sort((a,b)=>light(a)-light(b));
    return Math.abs(light(p[1])-light(p[2]))>115?[p[1],p[2]].sort((a,b)=>light(a)-light(b)):[sorted[0],sorted.at(-1)];
  }
  // Lee la luz que queda bajo las letras, en coordenadas del recorte visible.
  function localInk(d,plan,g,p,w,h){
    const frame=plan.photoCrop,meta=d.photoMeta;
    const x=clamp(Math.floor((frame.x+g.x/w*frame.width)*8),0,7);
    const y=clamp(Math.floor((frame.y+g.y/h*frame.height)*8),0,7);
    let lum=meta.tone?.[8*y+x]??125;
    if(plan.mode==='duotono'){
      const [lo,hi]=photoInks(p).map(light);
      lum=lo+(hi-lo)*clamp((lum-12)/220,0,1);
    }
    const available=p.slice(1),best=available.reduce((a,b)=>Math.abs(light(a)-lum)>Math.abs(light(b)-lum)?a:b);
    return Math.abs(light(best)-lum)>=105?best:lum>130?'#171819':'#fff9ea';
  }
  function veil(c,w,h,ink){
    if(sinFondo)return;
    // Una transición suave conserva el detalle y termina antes del borde del cartel.
    const rgb=light(ink)>133?'12,13,16':'255,247,227';
    c.save();c.scale(w,h);
    const fade=c.createRadialGradient(0,0,0,0,0,.77);
    fade.addColorStop(0,'rgba('+rgb+',.53)');fade.addColorStop(.55,'rgba('+rgb+',.32)');fade.addColorStop(1,'rgba('+rgb+',0)');
    rect(c,-.8,-.8,1.6,1.6,fade);c.restore();
  }
  const duoCache=new WeakMap();
  function duotone(photo,p){
    const colors=photoInks(p),key=colors.join('');
    let cache=duoCache.get(photo);
    if(!cache){cache=new Map();duoCache.set(photo,cache);}
    if(cache.has(key))return cache.get(key);
    const c=document.createElement('canvas'),s=Math.min(1,1200/Math.max(photo.naturalWidth,photo.naturalHeight));
    c.width=Math.max(1,Math.round(s*photo.naturalWidth));c.height=Math.max(1,Math.round(s*photo.naturalHeight));
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(photo,0,0,c.width,c.height);
    const frame=ctx.getImageData(0,0,c.width,c.height),a=rgb(colors[0]),b=rgb(colors[1]),px=frame.data;
    const lut=Array.from({length:256},(_,i)=>a.map((v,j)=>v+(b[j]-v)*clamp((i-12)/220,0,1)));
    for(let i=0;i<px.length;i+=4){
      const tint=lut[(px[i]*54+px[i+1]*183+px[i+2]*19)>>8];
      px[i]=tint[0];px[i+1]=tint[1];px[i+2]=tint[2];
    }
    ctx.putImageData(frame,0,0);cache.set(key,c);return c;
  }
  function printPhoto(c,img,source,x,y,w,h){
    const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
    c.drawImage(img,source.x*iw,source.y*ih,source.width*iw,source.height*ih,x,y,w,h);
  }
  function photoInk(c,im,meta,width,height){
    const pat=c.createPattern(im,'no-repeat'),src=crop(meta,width/height),iw=im.naturalWidth,ih=im.naturalHeight;
    const sx=width/(iw*src.width),sy=height/(ih*src.height);
    pat.setTransform(new DOMMatrix().translate(-width/2-iw*src.x*sx,-height/2-ih*src.y*sy).scale(sx,sy));
    return pat;
  }
  function linesFor(text,width,height){
    const words=text.trim().split(/\s+/);
    if(words.length<2||text.length*height<width*1.6)return [text];
    const target=Math.min(3,words.length,Math.max(2,Math.round(Math.sqrt(text.length*height/width*.66))));
    const lines=[];let line='',remaining=text.length;
    for(const word of words){
      if(line&&lines.length<target-1&&line.length+word.length*.55>remaining/(target-lines.length)){
        lines.push(line);remaining-=line.length+1;line='';
      }
      line+=(line?' ':'')+word;
    }
    if(line)lines.push(line);return lines;
  }
  // Los renglones de una letra de plantilla: los que escribió la persona (con Intro: `renglones`) o los que acomoda
  // el título solo. Una capa con letra propia (o.font) va en esa letra aunque sea un dato chico.
  const renglonesDe=(o,w,h)=>o.renglones&&o.text.includes('\n')?o.text.split('\n').map(r=>r.trim()||' '):o.role==='title'?linesFor(o.text,w,h):[o.text];
  function lettering(c,o,d,g,p,opts={}){
    if(!o.text)return;
    const title=o.role==='title',w=g.width,h=g.height,rows=renglonesDe(o,w,h),propia=o.font!=null;
    const run=rows.map(v=>tipos(c,v,propia?o.font:d.style.font,title||propia,title?opts.ejes:null));
    const span=Math.max(...run.map(r=>r.width)),cap=Math.max(...run.map(r=>r.height));
    const rowHeight=h/(rows.length+(rows.length-1)*.18),sy=rowHeight/cap;
    const sx=w/span,stretch=opts.poster&&title&&rows.length===1;
    const xScale=stretch?sx:Math.min(sx,sy),yScale=stretch?Math.min(sy,sx*3.1):xScale;
    for(let i=0;i<rows.length;i++){
      c.save();c.translate(0,(i-(rows.length-1)/2)*rowHeight*1.18);c.scale(xScale,yScale);
      const glyph=run[i],ink=opts.photo?photoInk(c,opts.photo,d.photoMeta,glyph.width+2,glyph.height+2):opts.ink||p[2];
      pintaLetra(c,glyph,ink,title?opts.capa:null,!!opts.perfil&&!opts.photo);c.restore();
    }
  }
  function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
  function ellipse(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*Math.PI);c.fill();}
  // LOS ADORNOS del acomodo (aguada, filete, lomo, barras, raya, puntos, campos, banda): cada uno es una capa de la
  // pieza. Sin tocar se dibujan exactamente como siempre, debajo de todo; lo que la persona les cambia va en
  // doc.adornos[tipo] = {oculta, borrada, candado, dx, dy, escala, giro, opacidad, color, nombre} (doc.adornos === false:
  // ninguno, como EN BLANCO). Los `sangre` llenan de orilla a orilla: traen candado de fábrica (no se eligen al tocar
  // la pieza) hasta que se les quite en CAPAS. caja: su centro, su medida y su giro, en px.
  const SANGRE=new Set(['aguada','lomo','campo','campo2','banda']);
  function adornosDe(d,w,h,p,plan,im){
    if(d.adornos===false)return [];
    const id=d.style.layout,ed=d.style.edition||0,cf=conFondo(d),out=[];
    const caja=(x,y,ww,hh,angle=0)=>({x:x+ww/2,y:y+hh/2,width:ww,height:hh,angle});
    if(!sinFondo&&!cf&&!(im&&['sangre','duotono'].includes(plan.mode))&&id===0){
      // Tinta arrastrada, con la luz fuera de registro respecto de la palabra.
      const gx=[.11,.87,.58][ed]*w,gy=[.19,.65,.84][ed]*h;
      out.push({tipo:'aguada',nombre:'AGUADA',sinColor:true,caja:caja(0,0,w,h),pinta:c=>{
        const wash=c.createRadialGradient(gx,gy,0,gx,gy,Math.max(w,h)*.91);
        wash.addColorStop(0,p[5]);wash.addColorStop(.41,p[3]);wash.addColorStop(1,p[1]);rect(c,0,0,w,h,wash);}});
    }
    if(id===7&&!im&&ed===2){
      const x=plan.title[0]*w,y=(plan.title[1]-.16)*h,a=Math.min(w,h)*.002;
      out.push({tipo:'filete',nombre:'FILETE',caja:caja(x-.13*w,y,.26*w,a),pinta:(c,k)=>rect(c,x-.13*w,y,.26*w,a,k||p[2])});
    }
    if(id===2){
      const side=plan.title[0]<.5,x=side?0:plan.split*w,cw=(side?plan.split:1-plan.split)*w;
      if(!cf&&!sinFondo)out.push({tipo:'lomo',nombre:'LOMO',caja:caja(x,0,cw,h),pinta:(c,k)=>rect(c,x,0,cw,h,k||p[1])});   // (el lomo deja ver el fondo propio)
      const ix=x+plan.mx*w,iw=cw-2*plan.mx*w;
      out.push({tipo:'barras',nombre:'BARRAS',caja:caja(ix,h*.84,iw*(17/18)+iw*4/120,h*.085),pinta:(c,k)=>{
        for(let i=0;i<18;i++){const pos=i/18,stroke=1+((i*7+d.style.kit)%4);rect(c,ix+pos*iw,h*(.84+.02*(i%3===0)),iw*stroke/120,h*.065,k||p[2]);}}});
      out.push({tipo:'raya',nombre:'RAYA',caja:caja(ix,h*.48,iw,h*.0025),pinta:(c,k)=>rect(c,ix,h*.48,iw,h*.0025,k||p[2])});
      out.push({tipo:'puntos',nombre:'PUNTOS',caja:caja(ix+iw*.05,h*.095-iw*.07,iw*.58,iw*.14),pinta:(c,k)=>{
        for(let i=0;i<3;i++)ellipse(c,ix+iw*(.12+.22*i),h*.095,iw*.07,iw*.07,k||p[[2,3,4][i]]);}});
    }
    if(id===5&&!sinFondo){
      const s=plan.split,side=plan.graphic[0]<.5;
      const [a,b]=plan.verticalGrid?[[s*w,0,(1-s)*w,h],[0,h*.63,s*w,h*.37]]:[[0,s*h,w,(1-s)*h],[(side?.60:0)*w,s*h,.4*w,(1-s)*h]];
      out.push({tipo:'campo',nombre:'CAMPO',caja:caja(...a),pinta:(c,k)=>rect(c,...a,k||p[3])});
      out.push({tipo:'campo2',nombre:'CAMPO 2',caja:caja(...b),pinta:(c,k)=>rect(c,...b,k||p[4])});
    }
    if(id===6&&!im){
      const an=plan.title[4],cy=h*.2145;
      const gira=f=>c=>{c.save();c.translate(w*.5,h*.5);c.rotate(an);f(c);c.restore();};
      if(!sinFondo)out.push({tipo:'banda',nombre:'BANDA',caja:{x:w*.5,y:h*.5,width:w*2,height:h*.39,angle:an},pinta:(c,k)=>gira(c=>rect(c,-w,-h*.195,w*2,h*.39,k||p[3]))(c)});
      out.push({tipo:'raya6',nombre:'RAYA',caja:{x:w*.5-Math.sin(an)*cy,y:h*.5+Math.cos(an)*cy,width:w*2,height:h*.009,angle:an},pinta:(c,k)=>gira(c=>rect(c,-w,h*.21,w*2,h*.009,k||p[2]))(c)});
    }
    for(const a of out)a.sangre=SANGRE.has(a.tipo);
    return out;
  }
  // Un adorno con sus cambios: sin cambios se pinta tal cual (los mismos puntos de siempre).
  function pintaAdorno(c,a,o,w,h){
    if(o&&(o.oculta||o.borrada))return;
    const mueve=!!o&&(!!o.dx||!!o.dy||(o.escala!=null&&o.escala!==1)||!!o.giro),alfa=!!o&&o.opacidad!=null&&o.opacidad<1;
    if(!mueve&&!alfa){a.pinta(c,o?.color);return;}
    c.save();if(alfa)c.globalAlpha*=Math.max(0,o.opacidad);
    if(mueve){const b=a.caja;c.translate(b.x+(o.dx||0)*w,b.y+(o.dy||0)*h);c.rotate(o.giro||0);c.scale(o.escala||1,o.escala||1);c.translate(-b.x,-b.y);}
    a.pinta(c,o?.color);c.restore();
  }
  // El fondo (liso, degradado, imagen, foto a sangre) y encima los adornos; `filtro` dice qué adornos (dibujo por
  // partes) y `base` si va el fondo.
  function background(c,d,w,h,p,plan,im,filtro=null,base=true){
    if(base){
      if(sinFondo){}   // (sin fondo quedan solo los trazos del acomodo: filetes, lomo, puntos)
      else if(conFondo(d))fondoPropio(c,d,w,h,p);   // (el fondo elegido a mano toma el lugar de la aguada y de la foto a sangre)
      else{
        rect(c,0,0,w,h,p[1]);
        if(im&&['sangre','duotono'].includes(plan.mode))printPhoto(c,plan.mode==='duotono'?duotone(im,p):im,plan.photoCrop,0,0,w,h);
      }
    }
    const extra=d.adornos&&typeof d.adornos==='object'?d.adornos:null;
    adornosDe(d,w,h,p,plan,im).forEach((a,i)=>{if(!filtro||filtro(a,i))pintaAdorno(c,a,extra?.[a.tipo],w,h);});
  }
  function graphicLayer(c,d,g,p,plan,im,t){
    const id=d.style.layout,fase=t==null?0:t,semilla=semillaDe(d);
    if(im&&plan.mode==='sello'){
      const sw=g.width*.65,sh=g.height*.83;
      c.rotate((d.style.edition||0)===1?.061:-.049);
      rect(c,-sw*.54,-sh*.54,sw*1.08,sh*1.08,p[5]);
      printPhoto(c,im,crop(d.photoMeta,sw/sh),-sw/2,-sh/2,sw,sh);
      c.translate(sw*.44,sh*.36);graficos(c,d.style.kit,sw*.33,sw*.33,p,fase,semilla);return;
    }
    if(im&&['duotono','sangre'].includes(plan.mode)){
      if(id===2)c.globalAlpha=.14;
      else if(id===1)c.globalAlpha=.22;
      else c.globalAlpha=.52;
    }
    graficos(c,d.style.kit,g.width,g.height,p,fase,semilla);
  }
  // Una pieza con color propio (o.color) va en ese color, salga de la paleta lo que salga.
  const tinteDe=(o,p)=>o.color?[p[0],p[1],o.color,o.color,o.color,o.color]:p;
  function titleLayer(c,o,d,g,p,plan,im,cw,ch,capa=null,ejes=null){
    const id=d.style.layout,ed=d.style.edition||0,w=g.width,h=g.height;
    let ink=p[2],accent=p[3],shape=g,bg=id===0&&!im?[p[1],p[3],p[5]]:p[1];   // (el desborde va sobre una aguada de tres tonos)
    if(id===3){
      const count=ed===2?3:4,gap=h*.022,rh=(h-gap*(count-1))/count;
      for(let i=0;i<count;i++){
        const lineWidth=ed===2?w*(.64+.36*i/(count-1)):ed===1?w*(1-.07*i):w;
        const x=(ed===2?1:ed===1?-1:0)*(w-lineWidth)/2;
        c.save();c.translate(x,-h/2+rh/2+i*(rh+gap));
        const solid=i===(ed+1)%count;
        lettering(c,o,d,{width:lineWidth*(solid?1:.98),height:rh},p,{poster:true,capa,ejes,
          perfil:!solid&&i%2===0,ink:o.color||(solid||i%2===0?p[2]:p[4]),photo:!o.color&&plan.mode==='letras'&&im&&(solid||i%2!==0)?im:null});
        c.restore();
      }
      return {ink:o.color||p[2],bg:p[1]};
    }
    if(id===4){
      c.fillStyle=p[2];c.beginPath();
      if(ed===1)c.roundRect(-w/2,-h/2,w,h,h/2);
      else if(ed===2){c.moveTo(-w/2,0);c.quadraticCurveTo(0,-h,w/2,0);c.quadraticCurveTo(0,h,-w/2,0);}
      else c.ellipse(0,0,w/2,h/2,0,0,2*Math.PI);
      c.closePath();c.fill();
      if(ed===0){c.strokeStyle=p[1];c.lineWidth=Math.min(w,h)*.007;c.beginPath();c.ellipse(0,0,w*.475,h*.475,0,0,2*Math.PI);c.stroke();}
      ellipse(c,0,-h*.32,w*.014,w*.014,p[1]);ellipse(c,0,h*.32,w*.014,w*.014,p[1]);
      shape={width:w*.78,height:h*(ed===1?.56:.36)};ink=p[1];accent=p[4];bg=p[2];
    }else if(im&&[1,6,7].includes(id)){
      ink=localInk(d,plan,g,p,cw,ch);accent=contrast(ink,p[1],p[2],p[5]);
      veil(c,w*1.6,h*3.3,ink);bg=light(ink)>133?'#17181a':'#fff9ea';
    }else if(id===1){
      if(!sinFondo)rect(c,-w*.55,-h*.7,w*1.1,h*1.4,p[1]);
    }else if(id===6){
      ink=contrast(p[3],p[1],p[2],p[5]);bg=p[3];
    }
    if(o.color)ink=o.color;
    lettering(c,o,d,shape,p,{poster:id!==7,ink,accent,capa,ejes,photo:!o.color&&plan.mode==='letras'?im:null});
    return {ink,bg};
  }
  // La paleta que recibe el efecto: el fondo que la letra tiene detrás, su tinta y, de los colores de la identidad,
  // los que se leen sobre ese fondo (los que se confunden con él no entran).
  function paletaEfecto(p,bg,ink){
    const fondos=[].concat(bg),dif=c=>Math.min(...fondos.map(f=>Math.abs(light(c)-light(f))));
    const sirven=[...new Set(p.slice(1))].filter(c=>dif(c)>=64).sort((a,b)=>dif(b)-dif(a));
    if(!sirven.length)sirven.push(ink);
    const acento=sirven.find(c=>c!==ink)||sirven[0],apoyo=sirven.find(c=>c!==acento)||acento;
    return [fondos[0],ink,acento,apoyo,dif(p[5])>=64?p[5]:sirven[0]];
  }
  // Los mandos que cada efecto pide aquí: el paso de las líneas se mide en píxeles (una miniatura no aguanta las
  // mismas que un cartel) y el desfase va con el tamaño de la palabra, para que siga leyéndose.
  const MANDOS={
    lineas:(w,h,g)=>g.height<h*.16?{densidad:0,grosor:.86}:{densidad:clamp((Math.min(w,h)/4.6-92)/153,0,.65),grosor:.58},
    desfase:(w,h,g,d)=>({desfase:clamp((.028*g.height*({3:.25,4:.4}[d.style.layout]||1)/Math.min(w,h)-.005)/.085,0,1),desenfoque:.1,foco:.9}),
    escurrir:()=>({recorrido:.36}),
    fluir:()=>({largo:.64,brillo:.4})
  };
  const LEGIBLES=new Set(['malla','lineas','desfase']);
  function dataLayer(c,o,d,g,p,plan,im,canvas=null,t=null){
    if(!o.text)return;
    let ink=p[2];
    if(d.style.layout===5)ink=contrast(p[4],p[5],p[2],p[1]);
    else if(!sinFondo&&((im&&['sangre','duotono'].includes(plan.mode)&&d.style.layout!==2)||[0,1,3,6].includes(d.style.layout))){
      const glyph=tipos(c,o.text,d.style.font,false);
      const textWidth=Math.min(g.width,glyph.width*g.height/glyph.height);
      rect(c,-textWidth*.55,-g.height*.68,textWidth*1.1,g.height*1.36,p[1]);
    }
    // (un dato con efecto propio: su letra pasa por flipEfectos; la cartela de atrás no)
    const ef=canvas&&o.effect!=null?EFECTOS[o.effect]:null;
    if(ef){
      const tr=c.getTransform(),clave=JSON.stringify([o,d.style.font,ink,p,[tr.a,tr.b,tr.c,tr.d,tr.e,tr.f].map(v=>Math.round(v*100))]);
      if(conEfecto(c,canvas,o.id,clave,ef,ajustesEfecto(ef,p,p[1],o.color||ink,g.height*Math.hypot(tr.c,tr.d),canvas.width,canvas.height,d),t,k=>lettering(k,o,d,g,p,{ink:o.color||ink})))return;
    }
    lettering(c,o,d,g,p,{ink:o.color||ink});
  }
  // El título: se mueve con flipMovimiento y, si lleva efecto, su letra va a una capa que pasa por flipEfectos.
  function titulo(c,canvas,o,d,g,p,plan,im,w,h,t,indice){
    const mv=movimiento(d,t,indice),ef=EFECTOS[o.effect!=null?o.effect:d.style.effect],G=ef?grafica(w,h):null;   // (con efecto propio, el suyo)
    const mueve=()=>{c.translate(mv.dx*g.width,mv.dy*g.height);c.rotate(mv.giro);c.scale(mv.escala,mv.escala);c.globalAlpha*=mv.opacidad;};
    if(G){
      try{
        const x=capaDe(canvas,G,w,h);
        const clave=JSON.stringify([w,h,d.format,d.style.layout,d.style.edition,d.style.font,d.style.pal,p,o,mv.ejes,plan.mode,d.photoMeta?.colors,im?im.src.length:0,d.objects.length]);
        const nueva=x.clave!==clave;
        if(nueva){G.tinta.setTransform(1,0,0,1,0,0);G.tinta.clearRect(0,0,w,h);}
        const {ink,bg}=titleLayer(c,o,d,g,p,plan,im,w,h,nueva?G.tinta:SALTA,mv.ejes);
        if(nueva){sube(G,x.tex,G.hoja);x.clave=clave;}
        const paleta=LEGIBLES.has(ef)?paletaEfecto(p,bg,ink):[[].concat(bg)[0],ink,p[3],p[4],p[5]];
        pasa(G,x.tex,w,h,ef,{...(MANDOS[ef]?MANDOS[ef](w,h,g,d):null),paleta,semilla:semillaDe(d),capaId:canvas.__capa},t);
        c.setTransform(1,0,0,1,0,0);c.translate(g.x,g.y);c.rotate(g.angle);mueve();c.rotate(-g.angle);c.translate(-g.x,-g.y);
        c.drawImage(G.lienzo,0,G.lienzo.height-h,w,h,0,0,w,h);return;
      }catch(_){c.setTransform(1,0,0,1,0,0);c.translate(g.x,g.y);c.rotate(g.angle);}
    }
    mueve();titleLayer(c,o,d,g,p,plan,im,w,h,null,mv.ejes);
  }
  // t: fase del bucle de 0 a 1 (null o pieza quieta: el cuadro de reposo). opciones.sinFondo: la pieza sin su fondo,
  // sobre un lienzo transparente (ver sinFondo). Para dibujar por partes (el editor, mientras se arrastra una capa):
  // opciones.fondo false (sin fondo, lienzo limpio y transparente), opciones.desde / hasta (solo las capas de ese
  // tramo de la pila) y opciones.acabado false (sin el acabado de la pieza entera; ver acaba).
  let parte=null;
  function draw(destino,d,photo,t=0,sel=null,gesture=null,opciones=null){
    sinFondo=!!opciones?.sinFondo;parte=opciones&&(opciones.fondo===false||opciones.desde!=null||opciones.hasta!=null||opciones.acabado===false||opciones.adorno||opciones.limpia===false)?opciones:null;
    try{return dibuja(destino,d,photo,t,sel,gesture);}finally{sinFondo=false;parte=null;}
  }
  // Una capa libre (con `tipo`) la dibuja quien registró su tipo (Lienzo, lienzo.js): aquí solo se le da su lugar.
  const algunaMueve=d=>!!api.capaSeMueve&&d.objects.some(o=>o.tipo&&!o.oculta&&api.capaSeMueve(o));
  function dibuja(destino,d,photo,t,sel,gesture){
    const canvas=destino.canvas||destino,c=destino.canvas?destino:canvas.getContext('2d'),w=canvas.width,h=canvas.height,p=paletteOf(d);
    if(!MOVS[d.style.motion]&&!algunaMueve(d))t=null;
    let titulos=0;
    const plan=composition(d),foto=d.photoMeta&&photo?.naturalWidth?photo:null;
    // Con un fondo propio, la foto que iba a sangre ya no está detrás: la pieza se lee como una sin foto.
    const im=foto&&(conFondo(d)||sinFondo)&&['sangre','duotono'].includes(plan.mode)?null:foto;
    const pa=parte?.adorno,sinBase=sinFondo||parte?.fondo===false||(!!pa&&pa.modo!=='abajo');
    if(sinBase&&parte?.limpia!==false){c.save();c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,w,h);c.restore();}   // (limpia false: encima de lo que ya hay)
    c.save();
    if(pa){   // (un gesto sobre un adorno: lo de abajo de él con el fondo, él solo, o lo de encima)
      const k=adornosDe(d,w,h,p,plan,im).findIndex(a=>a.tipo===pa.tipo);
      background(c,d,w,h,p,plan,im,(a,i)=>pa.modo==='abajo'?i<k:pa.modo==='sola'?i===k:i>k,pa.modo==='abajo');
    }else if(parte?.fondo!==false)background(c,d,w,h,p,plan,im);
    const boxes=[],desde=parte?.desde??0,hasta=parte?.hasta??d.objects.length;
    for(let n=0;n<d.objects.length;n++){
      const o=d.objects[n];
      if(o.tipo){
        if(n>=desde&&n<hasta&&!o.oculta){c.save();try{api.capaLibre?.(c,o,d,w,h,t,p,sinFondo);}catch(err){console.error(err);}c.restore();}
        continue;
      }
      const g=geometry(o,d,w,h,plan);boxes.push({id:o.id,role:o.role,...g});
      if(o.role==='title')titulos++;
      if(n<desde||n>=hasta||o.oculta)continue;
      c.save();
      if(o.opacidad!=null&&o.opacidad<1)c.globalAlpha*=Math.max(0,o.opacidad);
      if(o.role==='graphic'&&d.style.layout===2){
        const left=plan.title[0]<.5;
        c.beginPath();c.rect(left?plan.split*w:0,0,(left?1-plan.split:plan.split)*w,h);c.clip();
      }
      c.translate(g.x,g.y);c.rotate(g.angle);
      if(o.role==='graphic')graphicLayer(c,d,g,tinteDe(o,p),plan,im,t);
      else if(o.role==='title')titulo(c,canvas,o,d,g,p,plan,im,w,h,t,titulos-1);
      else dataLayer(c,o,d,g,p,plan,im,canvas,t);
      c.restore();
    }
    if(parte?.acabado!==false)acabado(c,canvas,d,p,t);
    const g=boxes.find(b=>b.id===sel);
    if(g){c.save();c.translate(g.x,g.y);c.rotate(g.angle);c.strokeStyle=p[2];c.lineWidth=Math.max(1,w*.003);c.setLineDash([w*.012,w*.008]);c.strokeRect(-g.width/2,-g.height/2,g.width,g.height);c.setLineDash([]);for(const x of [-1,1])for(const y of [-1,1]){c.fillStyle=p[5];c.fillRect(x*g.width/2-w*.007,y*g.height/2-w*.007,w*.014,w*.014);}c.restore();}
    if(gesture?.guides){c.save();c.strokeStyle='#fff';c.shadowColor='#111';c.shadowBlur=2;c.lineWidth=Math.max(1,w*.0025);
      for(const line of gesture.guides){c.beginPath();c.moveTo(line[0]*w,line[1]*h);c.lineTo(line[2]*w,line[3]*h);c.stroke();}c.restore();}
    if(gesture?.lift&&g){
      const unit=w/(canvas.getBoundingClientRect().width||w),offset=48*unit,cy=clamp(g.y-offset,g.ry,h-g.ry);
      c.save();c.strokeStyle=p[2];c.beginPath();c.moveTo(g.x,cy);c.lineTo(gesture.x*w,gesture.y*h);c.stroke();
      c.translate(g.x,cy);c.rotate(g.angle);c.fillStyle=p[1];c.fillRect(-g.width/2,-g.height/2,g.width,g.height);
      c.strokeRect(-g.width/2,-g.height/2,g.width,g.height);const o=d.objects.find(item=>item.id===sel);
      if(o?.role==='title')titleLayer(c,o,d,g,p,plan,im,w,h);else if(o&&o.role!=='graphic')dataLayer(c,o,d,g,p,plan,im);c.restore();
    }
    c.restore();return boxes;
  }
  // ESCRIBIR en una letra de plantilla: dónde cae cada borde de letra de sus renglones tal como se dibujan (sin el
  // movimiento), en px del lienzo, relativo al centro de la capa y sin girar. desde: dónde empieza el renglón en o.text.
  const medidor=document.createElement('canvas').getContext('2d');
  function medidasLetra(v,font,display){
    if(!display){
      medidor.font='600 100px Chivo, Arial, sans-serif';medidor.textAlign='left';medidor.textBaseline='alphabetic';
      const m=medidor.measureText(v),l=m.actualBoundingBoxLeft,r=m.actualBoundingBoxRight,x0=(l-r)/2,bordes=[];
      for(let k=0;k<=v.length;k++)bordes.push(x0+medidor.measureText(v.slice(0,k)).width);
      return {width:Math.max(1,l+r),height:Math.max(1,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent),bordes};
    }
    const [familia,ejes]=ejesDe(font,null),m=flipTipos.mide(v,familia,ejes,100),off=-(m.x+m.ancho/2),av=m.avances||[],bordes=[];
    if(av.length===v.length){for(const a of av)bordes.push(off+a.x);const u=av[av.length-1];bordes.push(off+(u?u.x+u.avance:0));}
    else for(let k=0;k<=v.length;k++)bordes.push(off+m.x+m.ancho*k/Math.max(1,v.length));   // (letras compuestas: reparto parejo)
    return {width:Math.max(1,m.ancho),height:Math.max(1,m.alto),bordes};
  }
  function filasDeLetra(o,d,w,h){
    const plan=composition(d),g=geometry(o,d,w,h,plan),title=o.role==='title',id=d.style.layout,ed=d.style.edition||0;
    let bw=g.width,bh=g.height,ox=0,oy=0,poster=title&&id!==7;
    if(title&&id===3){const n=ed===2?3:4,gap=bh*.022,rh=(bh-gap*(n-1))/n,i=(ed+1)%n,lw=ed===2?bw*(.64+.36*i/(n-1)):ed===1?bw*(1-.07*i):bw;ox=(ed===2?1:ed===1?-1:0)*(bw-lw)/2;oy=-bh/2+rh/2+i*(rh+gap);bw=lw;bh=rh;poster=true;}
    else if(title&&id===4){bw=g.width*.78;bh=g.height*(ed===1?.56:.36);}
    const text=o.text||'',propia=o.font!=null,rows=text?renglonesDe(o,bw,bh):[' '];
    const med=rows.map(r=>medidasLetra(r,propia?o.font:d.style.font,title||propia));
    const span=Math.max(...med.map(m=>m.width)),cap=Math.max(...med.map(m=>m.height));
    const rowHeight=bh/(rows.length+(rows.length-1)*.18),sy=rowHeight/cap,sx=bw/span,stretch=poster&&rows.length===1;
    const xs=stretch?sx:Math.min(sx,sy),ys=stretch?Math.min(sy,sx*3.1):xs;
    let ptr=0;
    const filas=rows.map((r,i)=>{
      let desde=r.trim()?text.indexOf(r,ptr):-1;if(desde<0)desde=Math.min(ptr,text.length);ptr=desde+r.length;
      return {desde,largo:Math.min(r.length,text.length-desde),yc:oy+(i-(rows.length-1)/2)*rowHeight*1.18,alto:Math.max(cap*ys,8),xs:med[i].bordes.map(x=>ox+xs*x)};
    });
    return {x:g.x,y:g.y,angle:g.angle,filas};
  }
  // El acabado de la pieza sobre un lienzo ya compuesto (el editor lo pone encima de las partes mientras se arrastra).
  function acaba(destino,d,t=0){
    const canvas=destino.canvas||destino,c=destino.canvas?destino:canvas.getContext('2d');
    if(!MOVS[d.style.motion]&&!algunaMueve(d))t=null;
    acabado(c,canvas,d,paletteOf(d),t);
  }
  // Un efecto de flipEfectos sobre lo que pinta `pinta(k)` (con la transformación de c ya puesta en k), para las capas
  // libres: id es la capa (cada una guarda su textura por lienzo de destino), clave cambia cuando cambia lo pintado.
  // Devuelve false si no hay gráfica (entonces quien llama pinta liso).
  function conEfecto(c,canvas,id,clave,ef,ajustes,t,pinta){
    const w=canvas.width,h=canvas.height,G=grafica(w,h);if(!G)return false;
    try{
      const x=capaDe({__capa:(canvas.__capa||(canvas.__capa=++serie))+'|'+id},G,w,h),k=w+'x'+h+'|'+clave,nueva=x.clave!==k;
      if(nueva){
        G.tinta.setTransform(1,0,0,1,0,0);G.tinta.clearRect(0,0,w,h);
        G.tinta.save();G.tinta.setTransform(c.getTransform());pinta(G.tinta);G.tinta.restore();
        sube(G,x.tex,G.hoja);x.clave=k;
      }
      pasa(G,x.tex,w,h,ef,{...ajustes,capaId:canvas.__capa+'|'+id},t);
      c.save();c.setTransform(1,0,0,1,0,0);c.drawImage(G.lienzo,0,G.lienzo.height-h,w,h,0,0,w,h);c.restore();
      return true;
    }catch(_){return false;}
  }
  // Los mandos y la paleta que un efecto pide para una letra de alto `alto` px sobre el fondo `bg` con tinta `ink`.
  function ajustesEfecto(ef,p,bg,ink,alto,w,h,d){
    const paleta=LEGIBLES.has(ef)?paletaEfecto(p,bg,ink):[bg,ink,p[3],p[4],p[5]];
    return {...(MANDOS[ef]?MANDOS[ef](w,h,{height:alto},d):null),paleta,semilla:semillaDe(d)};
  }
  const api={palettes,fonts,effects,motion,kits,formats,identity,layers,propuesta,geometry,layoutNames,composition,paletteOf,arrange,draw,clamp,wrap,hash,LAZO,
    seMueve:d=>!!MOVS[d.style.motion]||algunaMueve(d),fotos,encuadre,falta:null,
    // (para las capas libres de lienzo.js: la imagen de un fotoId, las letras de la casa, los efectos y el acabado)
    imagen:imagenDe,ejes:ejesDe,glifo:(texto,font,delta)=>tipos(null,texto,font,true,delta),EFECTOS,conEfecto,ajustesEfecto,acaba,
    capaLibre:null,capaSeMueve:null,filasDeLetra,SANGRE,
    // (los adornos del acomodo de una pieza, sin dibujar: tipo, nombre, caja y si son a sangre; hayFoto: la de la pieza)
    adornos:(d,w,h,hayFoto=!!d.photoMeta)=>{const plan=composition(d),im=hayFoto&&!conFondo(d)||hayFoto&&!['sangre','duotono'].includes(plan.mode)?{}:null;return adornosDe(d,w,h,paletteOf(d),plan,im).map(({pinta,...a})=>a);}};
  return api;
})();
