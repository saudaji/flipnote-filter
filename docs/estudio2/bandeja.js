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
    return texto.trim()?Array.from(texto).slice(0,c.figura==='numero'?3:24).join(''):textosFabrica[c.figura];
  }
  function tocaPegatina(c,x,y,entorno,holgura=0){
    if(!globalThis.flipTipos)return false;
    if(c.figura!=='vuelta'&&c.figura!=='subraya')return Math.abs(x)<=c.w/2+holgura&&Math.abs(y)<=c.h/2+holgura;
    const path=new Path2D();path.addPath(pegatinaBase(c.figura),{a:c.w/100,d:c.h/100});
    contextoDeToque().setLineDash([]);
    return cercaDeTinta(path,x,y,true,0,holgura);
  }
  function pintaPegatina(ctx,c){
    if(!globalThis.flipTipos)return;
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
    ctx.drawImage(img,b.x-b.w/2,b.y-b.h/2,b.w,b.h);ctx.restore();
    if(c.borde){ctx.clip(p);ctx.strokeStyle=c.borde;ctx.lineWidth=c.grosor*2;ctx.stroke(p);}ctx.restore();
  }
  const boton=(nombre,fn)=>{
    const b=document.createElement('button');b.type='button';b.textContent=nombre;b.addEventListener('click',fn);
    Object.assign(b.style,{minWidth:'44px',minHeight:'44px',touchAction:'manipulation'});return b;
  };
  function regla(id,nombre,prop,min,max,step){
    return {id,nombre,abre(host,api){
      const c=api.elegida(),r=document.createElement('input');r.type='range';r.min=min;r.max=max;r.step=step;r.value=c[prop];r.setAttribute('aria-label',nombre);
      r.style.cssText='min-height:44px;min-width:120px;max-width:100%;accent-color:currentColor';let paso=false;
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
    if(!textosFabrica[c.figura])return [];
    return [{id:'texto',nombre:'TEXTO',hace(api){
      const s=nueva(api),fila=document.createElement('div'),input=document.createElement('input');
      fila.style.cssText='display:flex;align-items:center;gap:6px;min-width:0;height:48px';
      input.type='text';input.maxLength=c.figura==='numero'?3:24;
      input.value=textoPegatina(c,c.texto);input.setAttribute('aria-label','TEXTO');
      input.enterKeyHint='done';input.style.cssText='min-width:0;flex:1;height:44px';
      let paso=false;
      input.oninput=()=>{
        const valor=textoPegatina(c,input.value);
        if(valor===c.texto)return;
        if(!paso){api.paso();paso=true;}
        c.texto=valor;api.repinta();api.guarda();
      };
      input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();sale(s);}};
      fila.append(input,boton('✓ LISTO',()=>sale(s)));api.panel(fila);input.focus();input.select();
    }}];
  }
  function fotos(doc){
    const ids=new Set();
    function visita(obj){if(!obj||typeof obj!=='object')return;if(obj.fotoId)ids.add(obj.fotoId);for(const v of Object.values(obj))if(typeof v==='object')visita(v);}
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
    const caja=document.createElement('div');caja.style.cssText='display:flex;align-items:center;justify-content:space-between;height:48px;padding:0 8px;gap:12px';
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
  function insertar(s,tipo,opts){
    const api=s.api,id=opts.generador||opts.figura;
    recientes.set(tipo,id);if(tipo==='recorte')ultimaFoto.set(api.doc(),opts.fotoId);
    const c=Lienzo.crea(tipo,opts);sale(s);api.agrega(c);
  }
  function listaPrimero(tipo,lista){
    const id=recientes.get(tipo);return [...lista.filter(f=>f[0]===id),...lista.filter(f=>f[0]!==id)];
  }
  const css='.bj-hoja{box-sizing:border-box;max-height:38vh;max-height:38dvh;overflow-y:auto;overscroll-behavior:contain;background:#202020;color:#f6f6f6;padding:4px 8px 6px;font:600 11px/1.1 system-ui;min-width:0}.bj-hoja h3{font:700 10px/12px system-ui;letter-spacing:.12em;margin:4px 2px 3px;color:#ccc}.bj-fila{display:flex;gap:4px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;padding:0 0 2px}.bj-fila button{background:#303030;color:#fff;border:1px solid #525252;border-radius:4px;flex:0 0 calc((100% - 20px)/5.5);height:64px;display:grid;place-items:center;padding:2px;font:700 10px system-ui}.bj-fila button:disabled{opacity:.45}.bj-fila canvas{display:block;width:min(58px,100%);height:auto;aspect-ratio:15/14}.bj-fila button:focus-visible{outline:2px solid currentColor;outline-offset:-3px}@media(min-width:800px){.bj-hoja{max-height:68vh;padding:8px 10px}.bj-hoja h3{margin:10px 2px 5px}.bj-fila button{height:60px;flex-basis:64px}.bj-fila canvas{width:54px;height:50px}}';
  // El kit vectorial y los glifos del sello pueden tardar un cuadro en su primera llamada.
  // El obrero usa los mismos dibujantes registrados y únicamente los guiones ya presentes.
  function tallerMiniaturas(){
    const tipos=new Map();self.Lienzo={registra:(id,def)=>tipos.set(id,def),registraBandeja(){}};
    self.onmessage=({data:m})=>{
      if(m.scripts){importScripts(...m.scripts);return;}
      const cv=new OffscreenCanvas(120,112),ctx=cv.getContext('2d'),c=m.capa;
      try{
        const env={w:120,h:112,u:1,doc:null,paleta:m.paleta,imagen:()=>m.foto||null,sinFondo:false,vista:false};
        pinta(ctx,c,env,tipos.get(m.tipo));const bmp=cv.transferToImageBitmap();self.postMessage({id:m.id,bmp},[bmp]);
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
  function abre(que,api,cambio=null){
    const s=nueva(api),env=api.entorno(),doc=api.doc(),ids=fotos(doc);
    const ultima=ultimaFoto.get(doc),foto=ids.includes(ultima)?ultima:ids.at(-1);
    const root=document.createElement('section');root.className='bj-hoja';root.setAttribute('aria-label',que==='forma'?'FORMA':'IMAGEN');
    const estilo=document.createElement('style');estilo.textContent=css;root.append(estilo);
    const pendientes=new Set(),trabajo=new WeakMap(),visibles=new Set(),vuelos=new Map(),listas=new Map();
    let numero=0;
    function agenda(){if(s.viva&&pendientes.size&&!s.raf)s.raf=requestAnimationFrame(pinta);}
    function pinta(){
      s.raf=0;if(!s.viva)return;const desde=performance.now();
      for(const b of [...pendientes]){
        pendientes.delete(b);if(visibles.has(b))trabajo.get(b)?.();
        if(performance.now()-desde>=2)break;
      }agenda();
    }
    s.limpia=()=>{for(const bmp of listas.values())bmp.close();listas.clear();vuelos.clear();};
    function falla(){s.worker?.terminate();s.worker=null;for(const b of vuelos.values())pendientes.add(b);vuelos.clear();agenda();}
    if(que==='forma')s.worker=preparaTaller(s,({id,bmp})=>{
      const b=vuelos.get(id);vuelos.delete(id);if(!b||!s.viva){bmp.close();return;}
      listas.set(b,bmp);if(visibles.has(b))pendientes.add(b);agenda();
    },falla);
    s.obs=new IntersectionObserver(entries=>{if(!s.viva)return;for(const e of entries){
      if(e.isIntersecting){visibles.add(e.target);pendientes.add(e.target);}
      else{visibles.delete(e.target);pendientes.delete(e.target);}
    }agenda();},{root});
    function fila(nombre){const h=document.createElement('h3');h.textContent=nombre;const el=document.createElement('div');el.className='bj-fila';root.append(h,el);return el;}
    function mini(el,tipo,opts,nombre,act){
      const b=boton('',()=>act?act():insertar(s,tipo,opts));b.title=nombre;b.setAttribute('aria-label',nombre);
      const cv=document.createElement('canvas');cv.width=120;cv.height=112;b.append(cv);el.append(b);
      const id=++numero;
      trabajo.set(b,()=>{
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
      });s.obs.observe(b);return b;
    }
    if(que==='forma'){
      for(const [tipo,titulo,lista] of [['figura','FORMAS',formas],['grafico','GRÁFICOS',(globalThis.flipGraficos?.lista()||[]).map(g=>[g.id,g.nombre])],['pegatina','PEGATINAS',adhesivos]]){
        const el=fila(titulo);
        for(const [id,nombre] of listaPrimero(tipo,lista)){
          const opts=tipo==='grafico'?{generador:id,nombre,...(id==='umbral'&&foto?{fotoId:foto}:{})}:{figura:id};
          mini(el,tipo,opts,nombre);
        }
      }
    }else{
      const el=fila(cambio?'FIGURA':'IMAGEN');
      if(!cambio){
        const input=document.createElement('input');input.type='file';input.accept='image/*';input.hidden=true;
        input.onchange=()=>{if(input.files[0])importar(input.files[0],api,s);};el.append(boton('FOTO',()=>input.click()),input);
      }
      const idFoto=cambio?.fotoId||foto;
      for(const [id,nombre] of listaPrimero('recorte',cambio?recortes:recortes.slice(1))){
        const opts={figura:id,fotoId:idFoto,...medidasFoto(api.imagen(idFoto),id)};
        if(idFoto)mini(el,'recorte',opts,nombre,cambio?()=>{sale(s);api.cambia(()=>Object.assign(cambio,opts,{nombre}));}:null);
        else {const b=boton(nombre,()=>{});b.disabled=true;el.append(b);}
      }
      if(!cambio&&ids.length){const f=fila('FOTOS DEL PROYECTO');for(const id of [foto,...ids.filter(k=>k!==foto)])
        mini(f,'recorte',{figura:'entera',fotoId:id,...medidasFoto(api.imagen(id),'entera')},'FOTO DEL PROYECTO');}
    }
    api.panel(root);s.gestos=true;
    api.tomaGestos({abajo(){sale(s);},mueve(){},arriba(){},cancela(){}});
  }
  const tipos={
    figura:{nombre:'FIGURA',crea:creaFigura,dibuja:pintaFigura,caja,toca:tocaFigura,mandos:mandosFigura},
    grafico:{nombre:'GRÁFICO',crea:creaGrafico,dibuja:pintaGrafico,caja,mandos:()=>[
      accion('otra','OTRA',c=>{c.semilla=(c.semilla+1)>>>0;}),
      accion('colores','COLORES',c=>{const [f,...tintas]=c.colores;tintas.push(tintas.shift());c.colores=[f,...tintas];})]},
    pegatina:{nombre:'PEGATINA',crea:creaPegatina,dibuja:pintaPegatina,caja,toca:tocaPegatina,mandos:mandosPegatina},
    recorte:{nombre:'RECORTE',crea:creaRecorte,dibuja:pintaRecorte,caja,mandos:()=>[
      {id:'encuadre',nombre:'ENCUADRE',hace:encuadra},
      {id:'figura',nombre:'FIGURA',hace:api=>abre('imagen',api,api.elegida())},
      accion('borde','BORDE',(c,e)=>{c.borde=c.borde?null:colorDe(e);})]}
  };
  for(const [tipo,def] of Object.entries(tipos))Lienzo.registra(tipo,def);
  Lienzo.registraBandeja({abre,cierra});
})();
