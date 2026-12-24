// Colectores interceptados antes de navegar. Nunca se conecta a servicios reales.
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {launch,ENGINE,pickCamera,pickVariant,openFlip,cierraPrimera,openModule}=require('./lib/harness.cjs');
const base=new URL(process.env.FLIP_URL || 'http://127.0.0.1:8794');
const read=name=>fs.readFileSync(path.join(__dirname,'../docs',name),'utf8');
const release=read('sw.js').match(/const CACHE = '([^']+)'/)[1];
const uso='https://uso.invalid', fallos='https://fallos.invalid';
const marker='SELLO_PRIVADO', pass='PASE_PRIVADO';
async function setup(browser,{configured=false,pref,gpc=false,dnt=false,usaba=false,roto=false,faltaModulo=false}={}) {
  const context=await browser.newContext({viewport:{width:395,height:741},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const traffic=[],external=[],pageErrors=[];
  await context.addInitScript(cfg=>{
    if(cfg.usaba) {
      localStorage.setItem('flip.entrada.vista','1');
      localStorage.setItem('flipSettings',JSON.stringify({camFamily:'DSI',camVariant:'STD'}));
    }
    if(cfg.pref) localStorage.setItem('flip.telemetria',cfg.pref);
    if(cfg.dnt) Object.defineProperty(navigator,'doNotTrack',{value:'1'});
    if(cfg.gpc) Object.defineProperty(navigator,'globalPrivacyControl',{value:true});
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.copia=s;}}});
    window.__flipSceneCamera={scene:'roomLit',w:480,h:320,fps:30};
  },{pref,gpc,dnt,usaba});
  for(const file of ['scenes.js','lib/page-kit.js','lib/scene-camera.js','lib/silencio.js'])
    await context.addInitScript({path:path.join(__dirname,file)});
  context.on('request',req=>{
    if(!/^https?:/.test(req.url())) return;
    // (el contador de visitas va aparte de la telemetría: lo revisa contador.cjs)
    if(req.url()==='https://static.cloudflareinsights.com/beacon.min.js') return;
    if(new URL(req.url()).origin!==base.origin) external.push(req.url());
    else assert.equal(req.method(),'GET','una escritura al origen también cuenta');
  });
  await context.route(url=>url.origin!==base.origin || url.pathname.endsWith('/telemetria.js') ||
    (roto && url.pathname.endsWith('/shell.js')),async route=>{
    const req=route.request(), url=new URL(req.url());
    if(url.origin===base.origin) {
      if(req.method()!=='GET') throw Error('Petición local inesperada: '+req.method());
      if(roto && url.pathname.endsWith('/shell.js')) return route.fulfill({contentType:'application/javascript',body:'var cascara = (((;'});
      if(url.pathname.endsWith('/telemetria.js')) {
        if(faltaModulo) return route.abort();
        let code=read('telemetria.js');
        if(configured) code=code.replace("{ errores: { destino: '' }, uso: { destino: '', llave: '' } }",
          JSON.stringify({errores:{destino:'https://publica@fallos.invalid/42'},uso:{destino:uso,llave:'publica'}}));
        return route.fulfill({contentType:'application/javascript',body:code});
      }
      return route.continue();
    }
    if(![uso,fallos].includes(url.origin)) return route.abort();
    assert.equal(req.method(),'POST');
    const body=req.postData() || '';
    const obj=url.origin===uso?JSON.parse(Buffer.from(body,'base64').toString()):body.split('\n').map(JSON.parse)[2];
    traffic.push({obj,body,url:req.url(),method:req.method(),headers:req.headers()});
    return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},body:'{}'});
  });
  const page=await context.newPage();
  page.on('pageerror',e=>pageErrors.push(e.message));
  await page.goto(base.href+'?entrada='+pass+'#'+pass);
  return {context,page,traffic,external,pageErrors};
}
function enlaceGuia(p) {
  const url=new URL(p.url());url.searchParams.set('guia','1');return url.href;
}
async function abrirPrivacidad(p) {
  if(!await p.locator('#guiaPanel').isVisible())await p.goto(enlaceGuia(p));
  await p.locator('#teleAbrir').click();
}
async function cerrarPrivacidad(p) {
  await p.locator('#teleCerrar').click();
  await p.locator('#guiaPanel header button').click();
}
async function abrirCamara(p) {
  await p.locator('#btnSplashOriginal').click();
  await p.waitForFunction(()=>vid.videoWidth>0 && !cameraRequest);
  await cierraPrimera(p);
}
async function recorrer(p) {
  await abrirCamara(p);
  await p.evaluate(text=>{
    const box=document.getElementById('stampName');
    box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));
  },marker);
  await pickCamera(p,'FILM','CALIDO200');
  await pickVariant(p,'RETRATO400');
  await p.locator('#deckShutter').click();
  await p.waitForFunction(()=>document.querySelector('#deckGallery').classList.contains('has-shot'));
  await p.locator('#deckGallery').click();
  await p.waitForFunction(()=>document.querySelector('#viewerStage img')?.naturalWidth>0);
  await p.locator('#viewerClose').click();
}
function keys(obj,esperadas) {assert.deepEqual(Object.keys(obj).sort(),esperadas.split(' ').filter(Boolean).sort());}
const device='version motor motorMayor sistema sistemaMayor instalada';
const data={
  recorrido:'parada saltado',abre:'visita dias',volvio:'dias',camara:'permiso lado ancho alto',elige:'look',look:'modulo look',
  foto:'modulo look ms bytes ancho alto',video:'modulo look ms bytes ancho alto duracion',
  vio:'tipo',instalada:'',guardado:'resultado via',modulo:'modulo',ritmo:'modulo mediana p95',pase:'accion',
};
function revisa(x) {
  const b=x.obj;
  if(b.event) {
    keys(b,'api_key distinct_id event timestamp properties');
    assert.match(b.distinct_id,/^[a-f0-9]{32}$/);assert.equal(b.api_key,'publica');
    assert.ok(Number.isFinite(Date.parse(b.timestamp)));assert.ok(b.event in data);
    let propios=data[b.event];
    if(['foto','video'].includes(b.event) && b.properties.modulo==='stage') {
      propios=b.event==='foto'?'modulo bytes ancho alto':'modulo ms bytes ancho alto duracion';
    }
    keys(b.properties,device+' $geoip_disable $process_person_profile '+propios);
    assert.equal(b.properties.version,release);
    assert.equal(b.properties.$geoip_disable,true);assert.equal(b.properties.$process_person_profile,false);
    assert.equal(x.url,uso+'/i/v0/e/?compression=base64');
  } else {
    const [cab,item]=x.body.split('\n').map(JSON.parse);
    keys(cab,'event_id dsn');keys(item,'type');assert.equal(cab.event_id,b.event_id);
    assert.equal(item.type,'event');assert.equal(cab.dsn,'https://publica@fallos.invalid/42');
    assert.equal(x.url,fallos+'/api/42/envelope/');assert.equal(b.release,release);
    if(b.level==='error') {
      keys(b,'event_id timestamp platform level release exception breadcrumbs extra');
      keys(b.extra,device+' modulo tab donde cuenta'+(b.extra.look?' look':''));
      keys(b.exception,'values');keys(b.exception.values[0],'type value stacktrace');
      keys(b.exception.values[0].stacktrace,'frames');
      for(const f of b.exception.values[0].stacktrace.frames) keys(f,'filename lineno colno');
      keys(b.breadcrumbs,'values');
      for(const c of b.breadcrumbs.values){keys(c,'category message');assert.ok(c.message in data);}
    } else {
      keys(b,'event_id platform level release message extra');keys(b.extra,device+' tema errores bitacora');
      for(const e of b.extra.errores) keys(e,'donde mensaje archivo linea cuenta');
    }
  }
  assert.equal(x.method,'POST');assert.ok(!x.headers.referer && !x.headers.cookie);
  assert.doesNotMatch(JSON.stringify(b)+x.url,/data:|blob:|SELLO_PRIVADO|PASE_PRIVADO|privado\.jpg|19\.4326|Persona Privada/);
}
async function espera(fn) {
  const hasta=Date.now()+12000;
  while(!fn() && Date.now()<hasta) await new Promise(r=>setTimeout(r,50));
  assert.ok(fn(),'no llegó el paquete esperado');
}
async function falloDePagina(page,linea=77) {
  await page.evaluate(linea=>{
    const raw='Cannot read property SELLO_PRIVADO de Persona Privada: privado.jpg 19.4326 '+location.href;
    const e=new TypeError(raw);e.stack='Error\n    at secreto ('+location.href+':'+linea+':5)';
    for(let i=0;i<5;i++) dispatchEvent(new ErrorEvent('error',{error:e,message:raw,filename:location.href,lineno:linea,colno:5}));
  },linea);
}
async function local(browser,cfg) {
  const t=await setup(browser,cfg), p=t.page;
  assert.equal(await p.locator('#telePanel').isVisible(),false);
  assert.equal(await p.locator('dialog[open]').count(),0);
  assert.equal(await p.evaluate(()=>flipTelemetria.estado().activa),false);
  assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('flip.telemetria'))),[]);
  if(!cfg.configured) {
    await abrirPrivacidad(p);
    assert.equal(await p.locator('#teleActiva').isVisible(),false);
    assert.equal(await p.getByRole('button',{name:/enviar/i}).count(),0);
    await p.locator('#teleDetalle summary').click();
    const pack=await p.locator('#telePaquete').textContent();
    await p.locator('#teleEnviar').click();assert.equal(await p.evaluate(()=>copia),pack);
    await cerrarPrivacidad(p);await p.evaluate(()=>flipTelemetria.enciende());
  }
  await recorrer(p);await p.waitForTimeout(1400);
  assert.deepEqual(t.external,[]);assert.deepEqual(t.pageErrors,[]);
  assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('flip.telemetria') && k!=='flip.telemetria.fallos')),[]);
  await falloDePagina(p);
  await p.reload();
  const saved=await p.evaluate(()=>flipTelemetria.reporte().extra.errores);
  assert.deepEqual(saved.filter(e=>e.donde==='aplicación'),[{donde:'aplicación',mensaje:'Propiedad inaccesible',archivo:'index.html',linea:77,cuenta:5}]);
  assert.deepEqual(t.external,[]);await t.context.close();
}
async function arranque(browser,faltaModulo) {
  const t=await setup(browser,{roto:true,faltaModulo}),p=t.page;
  await p.waitForSelector('#flipBootFail');
  assert.ok((await p.evaluate(()=>flipDiagnostico.lee())).some(e=>e.donde==='arranque'));
  await p.locator('#flipBootReporte').click();
  await p.locator('#teleDetalle summary').click();
  const wire=await p.locator('#telePaquete').textContent();
  assert.ok(wire.includes('FLIP no pudo arrancar'));
  await p.locator('#teleEnviar').click();await p.waitForFunction(()=>window.copia);
  assert.equal(await p.evaluate(()=>copia),wire);
  await p.route('**/shell.js',r=>r.fulfill({contentType:'application/javascript',body:read('shell.js')}));
  await p.route('**/telemetria.js',r=>r.fulfill({contentType:'application/javascript',body:read('telemetria.js')}));
  await p.reload();
  const local=await p.evaluate(()=>flipTelemetria.reporte().extra.errores);
  assert.ok(local.some(e=>e.donde==='arranque' && e.mensaje==='FLIP no pudo arrancar'));
  assert.ok(local.some(e=>e.donde==='aplicación' && e.archivo==='shell.js' && e.linea>0));
  assert.equal(await p.locator('#flipBootFail').count(),0);assert.deepEqual(t.external,[]);
  await t.context.close();
}
async function escenario(browser) {
  const t=await setup(browser,{configured:true}),p=t.page;
  await abrirPrivacidad(p);await p.locator('#teleActiva').check();await cerrarPrivacidad(p);
  await abrirCamara(p);await openModule(p,'stage');await p.waitForFunction(()=>window.flipStage?.status().ok);
  await p.locator('#rigPhoto').click();
  await espera(()=>t.traffic.some(x=>x.obj.event==='foto'));
  await p.locator('#rigRec').click();await p.waitForFunction(()=>document.getElementById('stageRig').classList.contains('is-recording'));
  await p.waitForTimeout(1100);await p.locator('#rigRec').click();
  await espera(()=>t.traffic.some(x=>x.obj.event==='video'));
  for(const nombre of ['foto','video']) {
    const tomas=t.traffic.filter(x=>x.obj.event===nombre);assert.equal(tomas.length,1);
    assert.equal(tomas[0].obj.properties.modulo,'stage');assert.ok(tomas[0].obj.properties.bytes>0);
  }
  t.traffic.forEach(revisa);assert.deepEqual(t.pageErrors,[]);await t.context.close();
}
async function denegada(browser) {
  const t=await setup(browser,{configured:true}),p=t.page;
  await abrirPrivacidad(p);await p.locator('#teleActiva').check();await cerrarPrivacidad(p);
  await p.evaluate(()=>{
    window.dispositivos=navigator.mediaDevices;
    dispositivos.getUserMedia=()=>Promise.reject(new DOMException('SELLO_PRIVADO','NotAllowedError'));
  });
  await p.locator('#btnSplashOriginal').click();await p.locator('#cameraGate:not([hidden])').waitFor();
  await espera(()=>t.traffic.some(x=>x.obj.properties?.permiso==='negado'));
  t.traffic.forEach(revisa);await t.context.close();
}
async function main() {
  const handlers=[];
  const vm=require('node:vm');
  const worker=vm.createContext({URL,registration:{scope:base.href},addEventListener(name,fn){
    if(name==='fetch')handlers.push(fn);
  }});
  worker.self=worker;
  worker.importScripts=(...scripts)=>scripts.forEach(script=>vm.runInContext(read(script),worker));
  vm.runInContext(read('sw.js'),worker);
  for(const url of [uso+'/compartir',fallos+'/api/42/envelope/',base.href+'otra'])
    for(const handle of handlers) handle({request:{url,method:'POST'},respondWith:()=>assert.fail('El servicio interceptó el POST')});
  const browser=await launch();
  try {
    for(const cfg of [{},{configured:true,usaba:true},{configured:true,gpc:true},{configured:true,dnt:true}]) await local(browser,cfg);
    await arranque(browser,false);await arranque(browser,true);await denegada(browser);await escenario(browser);
    console.log('✓ Sin destino y sin permiso: 0 peticiones. Portada anterior sin aviso. Fallos locales sobreviven a recargar.');
    const t=await setup(browser,{configured:true,gpc:true}),p=t.page;
    await p.goto(enlaceGuia(p));await falloDePagina(p);
    await abrirPrivacidad(p);
    const aviso=await p.locator('#teleAviso').evaluate(el=>({texto:el.innerText,px:parseFloat(getComputedStyle(el).fontSize)}));
    assert.match(aviso.texto,/navegador y del sistema/);assert.ok(aviso.px>=16);
    await p.locator('#teleTema').selectOption('Cámara');
    await p.locator('#teleDetalle summary').click();
    const preview=await p.locator('#telePaquete').textContent();
    assert.equal(t.external.length,0);await p.locator('#teleEnviar').click();
    await espera(()=>t.traffic.length===1);assert.equal(t.traffic[0].body,preview);
    assert.ok(t.traffic[0].obj.extra.bitacora.includes('toque'));assert.equal(t.traffic[0].obj.extra.errores.length,1);
    await p.locator('#teleActiva').check();await cerrarPrivacidad(p);
    await recorrer(p);
    const eventos=n=>t.traffic.filter(x=>x.obj.event===n).map(x=>x.obj.properties);
    await espera(()=>eventos('vio').length && eventos('ritmo').length);
    assert.deepEqual(eventos('elige').map(e=>e.look),['FILM:CALIDO200','FILM:RETRATO400']);
    assert.equal(eventos('camara')[0].permiso,'concedido');assert.equal(eventos('abre')[0].visita,'primera');
    assert.equal(eventos('modulo').length,1);assert.equal(eventos('foto').length,1);
    const shot=eventos('foto')[0];assert.equal(shot.look,'FILM:RETRATO400');
    assert.ok(shot.ms>0 && shot.bytes>0 && shot.ancho>0 && shot.alto>0);
    assert.ok(eventos('guardado').some(e=>e.via==='carrete' && e.resultado==='ok'));
    assert.equal(eventos('vio')[0].tipo,'foto');
    await p.locator('#deckModeSwitch').click();await p.locator('#deckShutter').click();
    await p.waitForFunction(()=>recorder?.state==='recording');await p.waitForTimeout(850);
    await p.locator('#deckShutter').click();await espera(()=>eventos('video').length);
    const video=eventos('video')[0];
    assert.equal(video.look,shot.look);assert.ok(video.bytes>0 && video.duracion>0 && video.ms>=video.duracion);
    await p.evaluate(()=>{dispatchEvent(new Event('appinstalled'));dispatchEvent(new Event('appinstalled'));});
    await espera(()=>eventos('instalada').length);assert.equal(eventos('instalada').length,1);
    await p.waitForFunction(()=>flipTelemetria.estado().pendientes===0);
    const antesSinRed=t.external.length;
    await t.context.setOffline(true);
    await p.evaluate(()=>flipTelemetria.evento('vio',{tipo:'video'}));
    await t.context.setOffline(false);
    await p.waitForTimeout(400);assert.equal(t.external.length,antesSinRed);
    await falloDePagina(p);
    await p.evaluate(()=>{
      const rechazo=new Event('unhandledrejection');Object.defineProperty(rechazo,'reason',{value:new TypeError('SELLO_PRIVADO')});dispatchEvent(rechazo);
      for(let i=0;i<15;i++) flipTelemetria.error(new Error('SELLO_PRIVADO'),'sensor',{filename:location.href,lineno:200+i,colno:1});
      document.body.dataset.look='SELLO_PRIVADO';
      const fin=flipTelemetria.toma();fin(new Blob(['SELLO_PRIVADO']),1,1);delete document.body.dataset.look;
    });
    await espera(()=>t.traffic.filter(x=>x.obj.level==='error').length===10 && eventos('foto').length===2);
    assert.equal(eventos('foto')[1].look,'propio');
    const err=t.traffic.find(x=>x.obj.extra?.cuenta===5)?.obj;
    assert.equal(err.exception.values[0].value,'Propiedad inaccesible');assert.ok(err.breadcrumbs.values.some(c=>c.message==='foto'));
    assert.deepEqual(err.exception.values[0].stacktrace.frames[0],{filename:'index.html',lineno:77,colno:5});
    await p.evaluate(()=>{for(let j=0;j<400;j++)flipTelemetria.evento('pase',{accion:'enviar',contenido:'data:SELLO_PRIVADO'});});
    assert.ok(await p.evaluate(()=>flipTelemetria.estado().pendientes<=30));
    for(let i=0;i<7;i++){
      await p.waitForFunction(()=>flipTelemetria.estado().pendientes===0);
      await p.evaluate(()=>{for(let j=0;j<40;j++)flipTelemetria.evento('vio',{tipo:'foto'});});
    }
    await espera(()=>t.traffic.filter(x=>x.obj.event).length===200);
    await p.evaluate(()=>{
      const dia=Number(localStorage.getItem('flip.telemetria.ultimo'))-1;
      for(const k of ['inicio','ultimo']) localStorage.setItem('flip.telemetria.'+k,String(dia));
    });
    await p.reload();await espera(()=>eventos('volvio').length);
    assert.equal(eventos('abre').at(-1).visita,'regreso');assert.equal(eventos('volvio')[0].dias,1);
    const ids=t.traffic.filter(x=>x.obj.event==='abre').map(x=>x.obj.distinct_id);assert.notEqual(ids[0],ids.at(-1));
    await p.goto(enlaceGuia(p));await espera(()=>eventos('abre').length===3);assert.equal(eventos('volvio').length,1);
    await p.evaluate(()=>{
      const ultimo=Number(localStorage.getItem('flip.telemetria.ultimo'));
      localStorage.setItem('flip.telemetria.ultimo',String(ultimo-1));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await espera(()=>eventos('volvio').length===2);
    const count=t.traffic.length;
    await abrirPrivacidad(p);
    const pendientes=await p.evaluate(()=>{
      flipTelemetria.evento('vio',{tipo:'video'});const antes=flipTelemetria.estado().pendientes;
      document.getElementById('teleActiva').click();flipTelemetria.evento('vio',{tipo:'foto'});return [antes,flipTelemetria.estado().pendientes];
    });
    assert.deepEqual(pendientes,[1,0]);await p.reload();await p.waitForTimeout(1400);
    assert.equal(t.traffic.length,count);
    assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('flip.telemetria')).sort()),['flip.telemetria','flip.telemetria.fallos']);
    assert.ok(await p.evaluate(()=>flipTelemetria.reporte().extra.errores.length>0));
    assert.equal(t.external.length,t.traffic.length);assert.deepEqual(t.pageErrors,[]);t.traffic.forEach(revisa);
    await t.context.close();
    console.log('✓ Paquetes campo por campo, foto y video con look, instalación, regreso otro día, límites y revocación.');
    console.log('TELEMETRÍA PASS · '+ENGINE);
  } finally {await browser.close();}
}
async function medir() {
  const b=await launch();
  try {
    const {page,context}=await openFlip(b,{boot:false,context:{serviceWorkers:'block'},sceneCamera:{scene:'roomLit',w:480,h:320,fps:30}});
    await page.waitForLoadState('networkidle');
    const carga=()=>page.evaluate(()=> {
      const entradas=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].filter(e=>/^https?:/.test(e.name));
      return {recursos:entradas.length,bytes:entradas.reduce((n,e)=>n+e.encodedBodySize,0)};
    });
    const portada=await carga();
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(()=>vid.videoWidth>0);
    await page.waitForLoadState('networkidle');
    const camara=await carga();
    const tiempos=await page.evaluate(async()=>{
      FlipKit.select('FILM','RETRATO400');FlipKit.hold();await flipFilm.ready('RETRATO400');
      const src=FlipKit.paint('roomLit',0,{w:480,h:320}),out=document.createElement('canvas');
      out.width=480;out.height=320;
      const ctx=out.getContext('2d',{willReadFrequently:true}),ms=[];
      for(let i=0;i<120;i++){
        await new Promise(r=>requestAnimationFrame(r));
        const t=performance.now();
        renderFilm(src,480,320,ctx,false,'RETRATO400',{path:'preview',outW:480,outH:320});
        ctx.getImageData(4,4,1,1);
        if(i>=30)ms.push(performance.now()-t);
      }
      ms.sort((a,b)=>a-b);return {n:ms.length,p50:ms[45],p95:ms[85],media:ms.reduce((a,b)=>a+b,0)/ms.length};
    });console.log(JSON.stringify({motor:ENGINE,portada,camara,tiempos}));await context.close();
  } finally {await b.close();}
}
async function peso() {
  const baseDocs=process.argv[process.argv.indexOf('--peso')+1];
  assert.ok(baseDocs,'pasa la carpeta docs de la beta sin el ticket');
  const medir=require('./lib/primera-carga.cjs'), browser=await launch();
  try {
    const antes=await medir(browser,baseDocs);
    const despues=await medir(browser,path.join(__dirname,'../docs'));
    console.log(JSON.stringify({motor:ENGINE,antes,despues}));
    for(const paso of ['portada','camara']) assert.ok(despues[paso].bytes<=antes[paso].bytes*1.02,paso+' supera el 2 %');
    console.log('PESO PASS · '+ENGINE);
  } finally {await browser.close();}
}
(process.argv.includes('--peso')?peso():process.argv.includes('--medir')?medir():main()).catch(e=>{console.error(e);process.exitCode=1;});
