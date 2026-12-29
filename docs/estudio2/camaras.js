'use strict';
// TODAS LAS CÁMARAS DE FLIP EN ESTUDIO. La película y la trama DSI de siempre las revela revelado.js con sus propias
// cuentas; las demás (AUTO 03, VFD, PRINT, COMIC, VIRTUAL, MATRIZ…) corren tal cual son en la cámara, en un documento
// aparte que no se ve (archivo/camaras.js, el mismo motor de «procesar un archivo»), que presta su dibujo.
// En la pieza (campo de siempre, `d.style.revelado`, con más ids):
//   { id: 'VFD:CRT', m: { <mando>: <valor> }, look: {…}, foto: true, en: 'foto' }
//     id    la cámara y su variante; una película (RETRATO400…) y DSI conservan el suyo
//     m     solo los mandos que se movieron de fábrica (colores incluidos: 'color' lleva sus tintas)
//     look  el look de CLON completo, para que el proyecto no dependa de que siga guardado en la cámara
//     en    'foto': solo la foto pasa por el filtro; lo que va encima se queda nítido (ver revelado.js)
// El motor arranca la primera vez que se le pide y ya no se va mientras ESTUDIO esté abierto.
const Camaras=(()=>{
  const D=Dibujo,aqui=(typeof document!=='undefined'&&document.currentScript&&document.currentScript.src)||location.href,TOPE=4096;
  let api=null,abriendo=null,catalogo=null,avisa=null;
  const traidas=new Set(),pidiendo=new Map(),prestados=new Map(),medida={ms:0,n:0,ultimo:''};
  const repinta=()=>{try{Lienzo.api?.repinta?.();}catch(_){}try{avisa?.();}catch(_){}};
  const lee=k=>{try{return localStorage.getItem(k);}catch(_){return null;}};
  function abre(){
    if(api)return Promise.resolve(api);
    return abriendo||(abriendo=new Promise((ok,no)=>{
      const f=document.createElement('iframe'),t0=Date.now();
      f.hidden=true;f.title='Motor de cámaras';f.dataset.archivoMotor='estudio';f.setAttribute('aria-hidden','true');f.tabIndex=-1;
      f.allow="camera 'none'; microphone 'none'; accelerometer 'none'; gyroscope 'none'";
      // (de lo guardado en la app solo pasa la estampilla propia: PRINT · TUYA)
      f.archivoAjustes=Object.fromEntries(['flip.estampillas.lab','flip.estampillas.camara'].map(k=>[k,lee(k)]).filter(x=>x[1]!=null));f.archivoSemilla=1;
      f.src=new URL('../index.html',aqui).href;
      const mira=setInterval(()=>{
        const m=f.contentWindow?.flipArchivoMotor;
        if(m?.familias){clearInterval(mira);api=m;catalogo=m.familias();m.alRecortar(repinta);ok(m);}
        else if(Date.now()-t0>30000){clearInterval(mira);f.remove();no(new Error('Las cámaras no cargaron'));}
      },30);
      document.body.append(f);
    }).catch(err=>{abriendo=null;throw err;}));
  }
  // ── QUÉ LLEVA LA PIEZA ────────────────────────────────────────────────────────────────────────────────────────
  // {cam, va} de un id: 'VFD:CRT', una película (cámara FILM) o DSI (la STD en las tintas de la pieza).
  function parte(id){
    if(!id)return null;if(id==='DSI')return {cam:'DSI',va:'STD'};
    const i=id.indexOf(':');return i<0?{cam:'FILM',va:id}:{cam:id.slice(0,i),va:id.slice(i+1)};
  }
  const idDe=(cam,va)=>cam==='FILM'?va:cam==='DSI'&&va==='STD'?'DSI':cam+':'+va;
  const movido=r=>!!r?.m&&Object.keys(r.m).length>0;
  // ¿La dibuja el motor? (la película y DSI sin mover ningún mando siguen por el camino de siempre)
  const mia=r=>!!r?.id&&(r.id.includes(':')||movido(r));
  // Los looks que se hicieron con CLON en este aparato.
  function looks(){try{const v=JSON.parse(lee('flip.clon')||'[]');return Array.isArray(v)?v.filter(l=>l&&l.v===1&&l.id&&Array.isArray(l.palette)):[];}catch(_){return [];}}
  const limpio=l=>{const {thumb,_tex,textura,...q}=l;return q;};
  // Lo que hay que guardar para poner esa cámara (conserva a qué se aplica).
  function para(id,antes,m){
    const p=parte(id),r={id};if(m&&Object.keys(m).length)r.m=m;
    if(p?.cam==='CLON'){const l=looks().find(x=>x.id===p.va)||(antes?.look?.id===p.va?antes.look:null);if(l)r.look=limpio(l);}
    if(antes?.foto)r.foto=true;if(antes?.en)r.en=antes.en;
    return r;
  }
  const rgb=h=>[1,3,5].map(i=>parseInt(String(h).slice(i,i+2),16)||0),luz=h=>{const c=rgb(h);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
  // Las tintas de la pieza, como las usa DSI: la oscura de tinta y la clara de papel.
  function tintasPieza(d){const p=D.paletteOf(d);return luz(p[1])>=luz(p[2])?p[2]+p[1]:p[1]+p[2];}
  function valores(r,d){const m={...(r.m||{})};if(parte(r.id).cam==='DSI'&&!m.color)m.color=tintasPieza(d).toLowerCase();return m;}
  // ── TENERLA LISTA ─────────────────────────────────────────────────────────────────────────────────────────────
  const llave=r=>{const p=parte(r.id);return p.cam+(p.cam==='CLON'||p.cam==='FILM'?':'+p.va:'');};
  const lista=r=>!!api&&traidas.has(llave(r));
  function pide(r,d){
    const k=llave(r);if(lista(r))return Promise.resolve(api);if(pidiendo.has(k))return pidiendo.get(k);
    const p=(async()=>{
      const m=await abre(),q=parte(r.id);await m.trae(q.cam);
      if(q.cam==='CLON'&&r.look&&prestados.get(q.va)!==JSON.stringify(r.look)){m.presta(structuredClone(r.look));prestados.set(q.va,JSON.stringify(r.look));}
      if(q.cam==='FILM'){if(m.elige(q.cam,q.va,valores(r,d)))await m.lista();}
      traidas.add(k);return m;
    })().finally(()=>pidiendo.delete(k));
    pidiendo.set(k,p);return p;
  }
  // Antes de sacar la pieza: lo que se guarda no puede salir sin su filtro.
  // (y si la cámara recorta a la persona, se dibuja una vez en chico para que el recorte ya esté)
  async function prepara(d,photo){
    const r=d?.style?.revelado;if(!mia(r))return;const m=await pide(r,d);
    if(d.fondo?.medio==='video')return;
    const c=document.createElement('canvas');c.width=640;c.height=Math.round(640/D.formats[d.format][2]);D.draw(c,d,photo,0);await m.quieta();c.width=c.height=0;
  }
  // ── DIBUJAR ───────────────────────────────────────────────────────────────────────────────────────────────────
  // El resultado de pasar `fuente` por el filtro de la pieza: un lienzo prestado (se copia en el acto) o null si aún no
  // está listo (se pide, y la pieza se repinta al llegar). La vista y lo que sale usan las mismas cuentas; mientras se
  // arrastra un mando va un solo cuadro y, al soltar, el revelado completo.
  const paso=document.createElement('canvas');paso.__capa='camaras:paso';
  let ultima=0,luego=0;
  function aplica(fuente,d,t,destino){
    const r=d.style.revelado,q=parte(r.id);
    if(!lista(r)){pide(r,d).then(repinta,err=>console.error(err));return null;}
    const t0=performance.now();
    if(!api.elige(q.cam,q.va,valores(r,d)))return null;
    const vista=destino.__vista===true,ficha=!vista&&Math.max(destino.width,destino.height)<400,w0=fuente.width,h0=fuente.height,mayor=Math.max(w0,h0);
    // (una ficha es muy chica para que se vea la trama: se dibuja más grande y se encoge)
    const k=ficha?Math.max(1,440/mayor):Math.min(1,TOPE/mayor);let w=w0,h=h0,f=fuente;
    if(k!==1){w=Math.max(2,Math.round(w0*k));h=Math.max(2,Math.round(h0*k));if(paso.width!==w||paso.height!==h){paso.width=w;paso.height=h;}const x=paso.getContext('2d');x.imageSmoothingQuality='high';x.globalCompositeOperation='copy';x.drawImage(fuente,0,0,w,h);f=paso;}
    const s=D.semillaDe(d),corre=!ficha&&(d.fondo?.medio==='video'||D.seMueve(d));let out;
    // (el sello de fecha de AUTO 03 y el reloj de VIRTUAL dicen la hora de verdad)
    const sello=Date.now();
    if(corre)out=api.cuadro(f,w,h,s,1000+performance.now(),vista?'vista':'sale',sello);
    else{
      const rapida=vista&&t0-ultima<140&&api.cuadros()>1;
      out=api.revela(f,w,h,s,{rapida,sello});
      if(rapida){clearTimeout(luego);luego=setTimeout(repinta,170);}
      if(vista)ultima=performance.now();
    }
    medida.ms=performance.now()-t0;medida.n++;medida.ultimo=r.id+' '+w+'×'+h;
    return out;
  }
  // Los mandos de la cámara puesta, con lo que lleva la pieza (null si aún no está lista).
  function mandos(r,d){
    if(!lista(r)){pide(r,d).then(()=>{try{drawRail();}catch(_){}},err=>console.error(err));return null;}
    const q=parte(r.id);if(!api.elige(q.cam,q.va,valores(r,d)))return [];
    const base=api.deFabrica();
    // (ANCLAJE amarra los destellos al movimiento: en una foto quieta no hay de qué)
    const quieta=d.fondo?.medio!=='video';
    return structuredClone(api.mandos()).filter(e=>!(quieta&&e.label==='ANCLAJE')).map(e=>({...e,fabrica:base[e.id]}));
  }
  const nombre=id=>{
    const q=parte(id);if(!q)return '';const c=catalogo?.find(x=>x.id===q.cam);
    if(q.cam==='CLON')return looks().find(l=>l.id===q.va)?.name||state.doc?.style.revelado?.look?.name||'CLON';
    if(q.cam==='FILM')return Revelado.nombre(q.va);
    const v=c?.variantes.find(x=>x.id===q.va);return (c?.nombre||q.cam)+(v&&c.variantes.length>1?' · '+v.nombre:'');
  };
  return {abre,parte,idDe,mia,movido,para,looks,lista,pide,prepara,aplica,mandos,nombre,medida,tintasPieza,catalogo:()=>catalogo,alLlegar:fn=>{avisa=fn;}};
})();
