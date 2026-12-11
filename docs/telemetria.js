// Destinos públicos de ingestión. Vacíos de fábrica. El diagnóstico local vive en el vigía de arranque.
(() => {
  'use strict';
  const CONFIG = { errores: { destino: '' }, uso: { destino: '', llave: '' } };
  const POR_DEFECTO = 'no';
  const VERSION = 'flipnote-filter-v167-beta'; // La prueba la coteja con CACHE del servicio.
  const KEY = 'flip.telemetria', FIRST = KEY + '.inicio', LAST = KEY + '.ultimo', INSTALLED = KEY + '.instalada';
  const modules = ['cam','up','ascii','sono','wmp','scrash','fusion','sflow','edit','stage','portal','estampillas'];
  const origins = ['arranque','aplicación','promesa','cámara','sensor','grabación','carrete','gráficos'];
  const names = ['abre','camara','modulo','look','foto','video','guardado','instalada','ritmo','pase','elige','vio','volvio','recorrido'];
  const tab = () => modules.includes(document.body?.dataset.tab) ? document.body?.dataset.tab : 'cam';
  const modulo = () => {
    const key=window.flipShell?.module(); return modules.includes(key)?key:tab();
  };
  const queue = [], crumbs = [], failures = new Map(), measured = new Set();
  const catalog = new Set(['PORTAL:ASCII','PORTAL:SONO','PORTAL:WMP']), photos = new WeakMap(), requests = new Set();
  let active = false, id = '', events = 0, errors = 0, scheduled = false, current = '', frame = 0;
  const num = x => Number.isFinite(x) ? Math.min(2147483647, Math.max(0, Math.round(x))) : 0;
  const choose = (x, items) => items.includes(x) ? x : undefined;
  function read(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function write(k,v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k,v); } catch (_) {} }
  function endpoint(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' || u.search || u.hash || u.password) return null;
      return u;
    } catch (_) { return null; }
  }
  const dsn = endpoint(CONFIG.errores.destino), host = endpoint(CONFIG.uso.destino);
  const errorURL = dsn?.username && /\/\d+$/.test(dsn.pathname)
    ? dsn.origin + dsn.pathname.replace(/\/(\d+)$/, '/api/$1/envelope/') : '';
  const useURL = host && !host.username && CONFIG.uso.llave ? new URL('i/v0/e/?compression=base64',host.origin).href : '';
  const configured = !!(errorURL || useURL);

  function device() {
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints>1);
    const engine = ios || !/Chrom(?:e|ium)\/|Firefox\//.test(ua) && /AppleWebKit\//.test(ua)
      ? ['WebKit',/AppleWebKit\/(\d+)/] : /Firefox\//.test(ua) ? ['Gecko',/Firefox\/(\d+)/] : ['Blink',/Chrom(?:e|ium)\/(\d+)/];
    const system = ios ? ['iOS',/OS (\d+)/] : /Android/.test(ua) ? ['Android',/Android (\d+)/] :
      /Windows NT/.test(ua) ? ['Windows',/Windows NT (\d+)/] : /Mac OS X/.test(ua) ? ['macOS',/Mac OS X (\d+)/] : ['otro',/$^/];
    return {version:VERSION, motor:engine[1].test(ua)?engine[0]:'otro', motorMayor:+(ua.match(engine[1])?.[1] || 0),
      sistema:system[0], sistemaMayor:+(ua.match(system[1])?.[1] || 0),
      instalada:matchMedia('(display-mode: standalone)').matches || navigator.standalone===true};
  }
  function look() {
    const estilo=document.body?.dataset.look;
    if(estilo) return catalog.has('PORTAL:'+estilo)?'PORTAL:'+estilo:'propio';
    if (!window.__flipMainReady || !['cam','portal'].includes(modulo())) return undefined;
    if (typeof camFamily==='undefined' || camFamily==='CLON') return 'propio';
    const key = camFamily + ':' + camVariant;
    return catalog.has(key) ? key : 'propio';
  }
  const context = () => ({modulo:modulo(),look:look()});
  const media = d => ({modulo:choose(d.modulo,modules) || modulo(),look:catalog.has(d.look)?d.look: d.look==='propio'?'propio':undefined});
  function fields(name,d) {
    switch(name) {
      case 'abre': return {visita:choose(d.visita,['primera','regreso']),dias:num(d.dias)};
      case 'camara': return {permiso:choose(d.permiso,['concedido','negado','sin cámara']),lado:choose(d.lado,['frontal','trasera']),ancho:num(d.ancho),alto:num(d.alto)};
      case 'recorrido': return {parada:choose(d.parada,[1,2,3,4,5]),saltado:d.saltado===true};
      case 'volvio': return {dias:num(d.dias)};
      case 'elige': return {look:media(d).look};
      case 'vio': return {tipo:choose(d.tipo,['foto','video'])};
      case 'modulo': return {modulo:media(d).modulo};
      case 'look': return media(d);
      case 'foto': case 'video': return {...media(d),ms:Number.isFinite(d.ms)?num(d.ms):undefined,bytes:num(d.bytes),ancho:num(d.ancho),alto:num(d.alto),duracion:name==='video'?num(d.duracion):undefined};
      case 'guardado': return {resultado:choose(d.resultado,['ok','falla']),via:choose(d.via,['carrete','descarga','carpeta'])};
      case 'ritmo': return {modulo:media(d).modulo,mediana:num(d.mediana),p95:num(d.p95)};
      case 'pase': return {accion:choose(d.accion,['enviar','recibir'])};
      default: return {};
    }
  }
  async function post(url,body,automatic) {
    if (!navigator.onLine || (automatic && !active)) return false;
    const controller = new AbortController();
    if (automatic) requests.add(controller);
    try {
      const reply = await fetch(url,{method:'POST',body,referrerPolicy:'no-referrer',credentials:'omit',
        redirect:'error',keepalive:automatic,signal:controller.signal});
      return reply.ok;
    } catch (_) { return false; }
    finally { requests.delete(controller); }
  }
  const envelope = payload => [JSON.stringify({event_id:payload.event_id,dsn:dsn.href}),
    '{"type":"event"}',JSON.stringify(payload)].join('\n');
  function flush() {
    scheduled=false;
    for (const item of queue.splice(0)) {
      if (!active || read(KEY)!=='si' || !navigator.onLine) continue;
      if (item.failure) {
        const f=item.failure;
        const payload={event_id:uuid(),timestamp:item.time,platform:'javascript',level:'error',release:VERSION,
          exception:{values:[{type:f.tipo,value:f.mensaje,stacktrace:{frames:f.pila.slice().reverse()}}]},
          breadcrumbs:{values:f.migas.map(message=>({message,category:'uso'}))},
          extra:{...item.device,...f.contexto,donde:f.donde,cuenta:f.cuenta}};
        void post(errorURL,envelope(payload),true);
      } else {
        const body={api_key:CONFIG.uso.llave,distinct_id:id,event:item.name,timestamp:item.time,
          properties:{...item.device,...item.data,$process_person_profile:false,$geoip_disable:true}};
        const bytes=new TextEncoder().encode(JSON.stringify(body));
        void post(useURL,btoa(String.fromCharCode(...bytes)),true);
      }
    }
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g,'');
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=bytes[6]&15|64; bytes[8]=bytes[8]&63|128;
    return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  }
  function enqueue(item) {
    if (queue.length>=30 || !navigator.onLine) return;
    queue.push({...item,device:device(),time:new Date().toISOString()});
    if (!scheduled) {
      scheduled=true;
      if (window.requestIdleCallback) requestIdleCallback(flush,{timeout:1200});
      else setTimeout(flush,250);
    }
  }
  // Sólo estos hitos permanecen en memoria hasta que la persona contesta.
  const primeros = new Map();
  let espera = configured && window.flipPrimeraSesion && !read(KEY);
  function evento(name,d={}) {
    if (!active && espera && ['camara','elige','foto','vio','recorrido'].includes(name)) {
      const datos = fields(name,d);
      const clave = name==='recorrido' ? name+datos.parada : name;
      if (!primeros.has(clave) && (name !== 'camara' || d.permiso === 'concedido')) primeros.set(clave,[name,datos]);
    }
    if (!active || !names.includes(name) || !navigator.onLine || events>=200) return;
    crumbs.push(name); if (crumbs.length>20) crumbs.shift();
    if (useURL && queue.length<30) { events++; enqueue({name,data:fields(name,d)}); }
  }
  // Los mensajes de excepción pueden interpolar texto privado. Sólo se reconoce vocabulario
  // conocido. Las pilas se reconstruyen con scripts de la aplicación y números de línea.
  const types=['Error','TypeError','ReferenceError','RangeError','SyntaxError','AbortError','InvalidStateError',
    'NotFoundError','NotAllowedError','NotReadableError','OverconstrainedError','SecurityError','QuotaExceededError','NotSupportedError','OperationError'];
  function error(err,where='aplicación',site) {
    const tipo=choose(err?.name,types) || 'Error', raw=typeof err==='string'?err:String(err?.message || '');
    const donde=choose(where,origins) || 'aplicación';
    const source=window.flipDiagnostico.sitio;
    const pila=[];
    for(const line of String(err?.stack || '').split('\n').slice(0,20)) {
      const m=line.match(/(https?:\/\/[^\s()]+?):(\d+):(\d+)\)?$/);
      const f=m && source(m[1],Number(m[2]),Number(m[3]));
      if(f) pila.push(f);
    }
    const top=site && source(site.filename,site.lineno,site.colno);
    if(top && (!pila.length || top.lineno!==pila[0].lineno || top.filename!==pila[0].filename)) pila.unshift(top);
    const first=pila[0];
    const mensaje=window.flipDiagnostico.anota(donde,raw,first,tipo);
    if(!active || !errorURL || !navigator.onLine) return;
    const key=[donde,mensaje,first?.filename,first?.lineno].join('|');
    const f={tipo,mensaje,donde,pila:pila.slice(0,10),cuenta:1,contexto:{...context(),tab:tab()},migas:crumbs.slice()};
    const sent=failures.get(key);
    if(sent) {sent.cuenta++;return;}
    if(errors>=10 || queue.length>=30) return;
    errors++;
    failures.set(key,f); enqueue({failure:f});
  }
  function enter() {
    if(!active || document.hidden || !document.getElementById('splash')?.classList.contains('hidden')) return;
    const tab=modulo();
    if(current!==tab) {
      current=tab; evento('modulo',{modulo:tab}); cancelAnimationFrame(frame); frame=0;
    }
    if(frame || !useURL || measured.has(tab)) return;
    const gaps=[]; let start=0, last=0;
    function sample(t) {
      frame=0;
      if(!active || current!==tab || document.hidden) return;
      if(last) gaps.push(t-last); else start=t;
      last=t;
      if(t-start<3000) frame=requestAnimationFrame(sample);
      else {
        gaps.sort((a,b)=>a-b); measured.add(tab);
        evento('ritmo',{modulo:tab,mediana:gaps[gaps.length>>1],p95:gaps[Math.ceil(gaps.length*.95)-1]});
      }
    }
    frame=requestAnimationFrame(sample);
  }
  function hoy() {
    const fecha=new Date();
    return Date.UTC(fecha.getFullYear(),fecha.getMonth(),fecha.getDate()) / 86400000;
  }
  function instalada() {
    if(!active || !useURL || read(INSTALLED)==='si') return;
    write(INSTALLED,'si'); evento('instalada');
  }
  function visita(apertura) {
    if(!active || !useURL || read(KEY)!=='si') return;
    const day=hoy(), previo=read(LAST);
    if(!apertura && (document.hidden || Number(previo)===day)) return;
    const inicio=Number(read(FIRST));
    const first=Number.isInteger(inicio) && inicio>0 && inicio<=day ? inicio : day;
    write(FIRST,String(first)); write(LAST,String(day));
    if(apertura) evento('abre',{visita:previo===null?'primera':'regreso',dias:day-first});
    if(previo!==null && Number(previo)<day) evento('volvio',{dias:day-first});
    if(device().instalada) instalada();
  }
  function enable(manual) {
    if(!configured || active) return;
    if(manual) write(KEY,'si');
    if(read(KEY)!=='si') return;
    id=uuid(); active=true;
    visita(true);
    if (espera) for (const [name,datos] of primeros.values()) evento(name,datos);
    primeros.clear(); espera=false;
    enter();
  }
  function disable(persist=true) {
    espera=false; primeros.clear();
    active=false; current=''; id=''; queue.length=crumbs.length=0; failures.clear();
    cancelAnimationFrame(frame);frame=0;for(const req of requests) req.abort();
    if(configured && persist) {
      write(KEY,'no');
      for(const k of [FIRST,LAST,INSTALLED,KEY+'.id']) write(k,null);
    }
  }
  function reporte(tema='') {
    const bitacora=window.flipBitacora?.texto({reporte:true}) || '';
    return {event_id:uuid(),platform:'javascript',level:'info',release:VERSION,message:'Reporte de un problema',
      extra:{...device(),tema:choose(tema,['Cámara','Video','Carrete','Arranque']) || '',
        errores:window.flipDiagnostico.lee(),bitacora}};
  }
  function preparaReporte(tema) {
    if (tema==='opinión') return {version:VERSION};
    const paquete=reporte(tema);
    const texto=errorURL?envelope(paquete):JSON.stringify(paquete,null,2);
    return {texto,enviar:errorURL?()=>post(errorURL,texto,false):null};
  }
  // Sólo se guardan tiempos y tamaños. Nunca se lee el contenido de una toma.
  function toma(familia,variante) {
    if(!active && !espera) return null;
    const owner=id, ctx=context(), start=performance.now();
    if(familia) ctx.look=catalog.has(familia+':'+variante)?familia+':'+variante:'propio';
    if(ctx.look) evento('look',ctx);
    return (blob,ancho,alto)=>{
      if(!blob || (!active && !espera) || id!==owner) return;
      const dims=photos.get(blob);
      evento('foto',{...ctx,ancho:ancho || dims?.ancho,alto:alto || dims?.alto,ms:performance.now()-start,bytes:blob.size});
      photos.delete(blob);
    };
  }
  function codificada(blob,start,ancho,alto) {if((active || espera) && blob) photos.set(blob,{...context(),start,ancho,alto,owner:id});return blob;}
  function guardando(blob, fotoStage) {
    if(active && fotoStage) {
      const salida=document.getElementById('stageCanvas');
      evento('foto',{modulo:'stage',bytes:blob.size,ancho:salida?.width,alto:salida?.height});
      return;
    }
    const f=photos.get(blob); if(!active || !f || f.owner!==id) return;
    photos.delete(blob); if(f.look) evento('look',f);
    evento('foto',{...f,ms:performance.now()-f.start,bytes:blob.size});
  }
  function grabacion(rec) {
    if(!active) return;
    const owner=id, ctx=context(), began=performance.now();
    const dims=rec.stream?.getVideoTracks()[0]?.getSettings?.() || {};
    let start=0, stop=0, bytes=0;
    rec.addEventListener('start',()=>{start=performance.now();if(id===owner && ctx.look) evento('look',ctx);},{once:true});
    rec.addEventListener('dataavailable',e=>{bytes+=e.data?.size || 0;});
    rec.addEventListener('stop',()=>{stop=performance.now();},{once:true});
    return ()=>{if(id===owner && start && stop && bytes) evento('video',{...ctx,duracion:stop-start,ms:performance.now()-began,bytes,ancho:dims.width,alto:dims.height});};
  }
  function init() {
    if(window.__flipMainReady) {
      for(const [family,def] of Object.entries(CAM_FAMILIES)) {
        if(family==='CLON') continue;
        for(const variant of def.variants) catalog.add(family+':'+variant.id);
      }
    }
    if(!configured) return;
    document.addEventListener('click',ev=>{
      if(!active) return;
      const tecla=ev.target.closest?.('[data-clon="enviar"],[data-clon="recibir"]');
      if(tecla) evento('pase',{accion:tecla.dataset.clon});
    });
    const splash=document.getElementById('splash'), observer=new MutationObserver(enter);
    observer.observe(splash,{attributes:true,attributeFilter:['class']});
    observer.observe(document.body,{attributes:true,attributeFilter:['data-tab','data-modo']});
    enter();
  }
  addEventListener('webglcontextlost',()=>error(new Error('WebGL perdido'),'gráficos'),true);
  addEventListener('appinstalled',instalada);
  addEventListener('offline',()=>{queue.length=0;});
  addEventListener('storage',e=>{if(e.key!==null && e.key!==KEY) return;
    if(e.key===null) disable(false);else if(e.key===KEY){if(e.newValue==='si') enable(false);else disable(false);}
    const toggle=document.getElementById('teleActiva'); if(toggle) toggle.checked=active;
  });
  addEventListener('pagehide',flush);
  addEventListener('pageshow',()=>visita(false));
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;flush();}else {visita(false);enter();}});
  window.flipTelemetria={evento,error,estado:()=>({activa:active,configurada:configured,pendientes:queue.length}),
    descartaInicio:()=>{espera=false;primeros.clear();},
    elegida:()=>{if(active || espera) evento('elige',{look:look()});},
    enciende:()=>enable(true),apaga:()=>disable(),reporte,preparaReporte,toma,codificada,guardando,grabacion};
  if(configured) {
    const pref=read(KEY) || POR_DEFECTO;
    if(pref==='si') enable(false);
  }
  document.addEventListener('DOMContentLoaded',init,{once:true});
})();
