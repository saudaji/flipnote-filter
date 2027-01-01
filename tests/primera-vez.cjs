// Prueba con cámara de escena y destinos de prueba interceptados en memoria.
const assert=require('node:assert/strict'), path=require('node:path'), fs=require('node:fs');
const {launch,URL:base,ENGINE,PIXEL,IPHONE,cierraPrimera}=require('./lib/harness.cjs');
const origen=new URL(base).origin;
async function abrir(browser,{piel='interfaz',anterior=false,negar=false,correo=false,medir=true,estilo=''}={}){
 const context=await browser.newContext({...ENGINE==='webkit'?IPHONE:PIXEL,serviceWorkers:'block'});
 await context.addInitScript(({anterior,negar,estilo})=>{
   if(estilo)localStorage.setItem('flip.estilo',estilo);
   if(anterior)localStorage.setItem('flipSettings',JSON.stringify({camFamily:'AUTO03',camVariant:'DAY'}));
   window.__flipSceneCamera={scene:'roomLit',w:640,h:480,freeze:2,deny:negar?100:0};
 },{anterior,negar,estilo});
 for(const file of ['scenes.js','lib/scene-camera.js','lib/silencio.js',...estilo==='base'?['lib/sin-estilo.js']:[]])await context.addInitScript({path:path.join(__dirname,file)});
 const requests=[],events=[],errors=[];
 context.on('request',r=>{if(r.url()!=='https://static.cloudflareinsights.com/beacon.min.js'&&/^https?:/.test(r.url())&&(new URL(r.url()).origin!==origen || r.method()!=='GET'))requests.push(r.url());});
 await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==origen){
     if(u.hostname==='uso.invalid'){
       events.push(JSON.parse(Buffer.from(route.request().postData(),'base64').toString()));
       return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},body:'{}'});
     }
     return route.abort();
   }
   const file=path.basename(u.pathname);
   if(file==='telemetria.js'||(file==='primera-vez.js'&&correo)){
     let body=fs.readFileSync(path.join(__dirname,'../docs',file),'utf8');
     body=body.replace("uso: { destino: '', llave: '' }","uso: { destino: 'https://uso.invalid', llave: 'prueba' }")
       .replace("const CORREO_OPINION = '';","const CORREO_OPINION = 'opinion@example.invalid';");
     return route.fulfill({contentType:'text/javascript',body});
   }
   return route.continue();
 });
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
 await p.goto(base+(medir?'/?medir=1':'/'));await p.evaluate(v=>flipPiel.set(v),piel);
 const captura=async etapa=>{
   if(!process.env.FLIP_CAPTURAS)return;
   const dir=path.join(process.env.FLIP_CAPTURAS,ENGINE,piel);fs.mkdirSync(dir,{recursive:true});
   if(etapa==='04-foto-guardada' || etapa==='06-variantes')
     await p.waitForFunction(()=>!document.getElementById('osdHint').classList.contains('is-on'));
   await p.waitForTimeout(350);await p.screenshot({animations:'disabled',path:path.join(dir,etapa+'.png'),scale:'css'});
 };
 return {p,context,requests,events,errors,captura};
}
async function esperarTomas(p,numero) {
 const fin=Date.now()+12000;
 while(Date.now()<fin){
   if(await p.evaluate(async n=>(await flipCarrete.list()).length===n,numero))return;
   await p.waitForTimeout(60);
 }
 assert.fail('El carrete no guardó '+numero+' tomas');
}
async function sesion(browser,piel,acepta){
 const {p,context,requests,events,errors,captura}=await abrir(browser,{piel,correo:acepta});
 try{
  await captura('01-portada');
  await p.locator('#btnSplashOriginal').tap();await cierraPrimera(p);await p.locator('#shellModule').tap();
  await p.getByRole('button',{name:'Plantillas',exact:true}).tap();await p.waitForSelector('#primeraPanel[open]');await captura('02-plantillas');
  assert.equal(await p.locator('[data-plantilla]').count(),4);
  await p.locator('[data-plantilla="PRENSA:ENGR"]').tap();
  // La escena elegida tiene tintas rojas. Espera a verlas en el visor antes de disparar.
  await p.waitForFunction(()=>{
    const visor=document.getElementById('display');
    const muestra=document.createElement('canvas');muestra.width=32;muestra.height=24;
    const ctx=muestra.getContext('2d');ctx.drawImage(visor,0,0,32,24);
    const pix=ctx.getImageData(0,0,32,24).data;
    let rojos=0;
    for(let i=0;i<pix.length;i+=4)if(pix[i]>pix[i+1]+35)rojos++;
    return rojos>50;
  });
  await captura('03-camara');
  assert.deepEqual(await p.evaluate(()=>[camFamily,camVariant]),['PRENSA','ENGR']);
  await p.evaluate(()=>{const e=new Event('beforeinstallprompt');e.prompt=()=>{window.instalaciones=(window.instalaciones||0)+1;};dispatchEvent(e);});
  await p.locator('#deckShutter').tap();await p.waitForFunction(()=>document.querySelector('#deckGallery').classList.contains('has-shot'));
  await esperarTomas(p,1);await captura('04-foto-guardada');
  await p.locator('#deckGallery').tap();await p.waitForFunction(()=>document.querySelector('#viewerStage img')?.naturalWidth>0);await p.locator('#guiaConsentimiento').waitFor({state:'visible'});await captura('05-carrete');
  assert.deepEqual(requests,[]);
  const medida=await p.evaluate(()=>flipMedirPrimera.resultados.foto);assert.equal(medida.toques,6);
  await p.locator('#guiaConsentimiento').getByRole('button',{name:acepta?'Sí, compartir':'No, gracias'}).tap();
  await p.locator('#viewerClose').tap();await captura('06-variantes');
  await p.locator('#shellModule').tap();
  const enlace=p.locator('.guia-opinion a');
  assert.equal(await enlace.count(),acepta?1:0);
  if(acepta){
    const mail=new URL(await enlace.getAttribute('href'));
    assert.equal(decodeURIComponent(mail.pathname),'opinion@example.invalid');
    assert.equal(mail.searchParams.get('body'),await p.locator('.guia-opinion small').textContent());
    assert.match(mail.searchParams.get('body'),/^Versión: [^\n]+\nModelo: [^\n]+$/);
  }
  await p.locator('.guia-enlaces .guia-entrada').tap();await p.locator('input[type=search][placeholder="Buscar en la guía"]').fill('púrpura');
  const card=p.locator('[data-probar="FILM:PURPURA400"]');await card.tap();await p.waitForFunction(()=>camVariant==='PURPURA400');
  await p.locator('#shellModule').tap();await p.locator('.guia-enlaces .guia-entrada').tap();
  assert.match(await card.textContent(),/Probar de nuevo/);assert.equal(await p.locator('.guia-nueva').count(),0);
  const buscador=p.locator('#guiaPanel input[type=search]');
  for(const [palabra,id] of [['neón','VFD:NEON'],['periódico','PRENSA:DIARIO']]){
    await buscador.fill(palabra);await p.locator('[data-probar="'+id+'"]').tap();
    if(id!=='PRENSA:DIARIO'){await p.locator('#shellModule').tap();await p.locator('.guia-enlaces .guia-entrada').tap();}
  }
  const tres=await p.evaluate(()=>flipMedirPrimera.resultados.guia);assert.equal(tres.fichas.length,3);
  await p.locator('#deckShutter').tap();await esperarTomas(p,2);
  await p.locator('#deckGallery').tap();await p.waitForSelector('#guiaInstalar:not([hidden])');await p.locator('#guiaInstalar').tap();
  assert.equal(await p.evaluate(()=>window.instalaciones),1);await p.locator('#viewerClose').tap();
  await p.locator('#deckGallery').tap();await p.waitForFunction(()=>document.querySelector('#viewerStage img')?.naturalWidth>0);
  assert.equal(await p.locator('#guiaInstalar').isVisible(),false);
  await p.reload();await p.locator('#btnSplashOriginal').tap();await p.waitForFunction(()=>vid.videoWidth>0 && !cameraRequest);
  assert.equal(await p.locator('#primeraPanel').isVisible(),false);
  await p.locator('#deckGallery').tap();await p.waitForFunction(()=>document.querySelector('#viewerStage img')?.naturalWidth>0);
  assert.equal(await p.locator('#guiaConsentimiento').isVisible(),false);
  await p.waitForTimeout(1300);
  if(acepta){
    assert.deepEqual(events.filter(e=>e.event==='recorrido').map(e=>[e.properties.parada,e.properties.saltado]),[[1,true]]);
    const embudo=events.map(e=>e.event).filter(e=>['abre','camara','elige','foto','vio'].includes(e));
    assert.deepEqual(embudo.slice(0,5),['abre','camara','elige','foto','vio']);
    assert.equal(events.find(e=>e.event==='elige').properties.look,'PRENSA:ENGR');
    await p.evaluate(()=>{const k='flip.telemetria.ultimo';localStorage.setItem(k,String(Number(localStorage.getItem(k))-1));dispatchEvent(new Event('pageshow'));});
    await p.waitForTimeout(1400);assert.ok(events.some(e=>e.event==='volvio'));
  } else assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);console.log(piel,JSON.stringify({foto:medida,tres}),acepta?'embudo completo':'0 peticiones');
 }finally{await context.close();}
}
async function comprobarHojas(browser,piel,tema){
 // (que todas las hojas se vistan igual es regla de la capa base; con estilo cada sección lleva su cartel)
 const {p,context}=await abrir(browser,{piel,medir:false,estilo:'base'});
 try{
  await p.setViewportSize({width:395,height:821});
  await p.evaluate(t=>flipRollo.setTheme(t),tema);
  assert.deepEqual(await p.evaluate(()=>[document.body.dataset.piel,document.body.dataset.tema]),[piel,tema]);
  await p.evaluate(()=>document.fonts.ready);
  const aspecto=n=>{
    const s=getComputedStyle(n);
    return [s.backgroundColor,s.backgroundImage,s.color,s.font,s.border,s.borderRadius,s.boxShadow];
  };
  await p.locator('#btnSplashOriginal').tap();await cierraPrimera(p);
  await p.locator('#shellModule').tap();await p.locator('.guia-enlaces .guia-entrada').tap();await p.locator('#teleAbrir').tap();
  await p.locator('#telePanel').getByRole('button',{name:'Respaldo',exact:true}).tap();
  const referencia=await p.locator('#mudanzaPanel').evaluate(aspecto);
  const tecla=await p.locator('#mudanzaArchivo').evaluate(aspecto);
  const titulo=await p.locator('#mudanzaTitulo').evaluate(n=>getComputedStyle(n).font);
  await p.locator('#mudanzaCerrar').tap();
  async function hoja(id,nombre,boton){
    const panel=p.locator('#'+id);
    await panel.waitFor({state:'visible'});
    assert.deepEqual(await panel.evaluate(aspecto),referencia,piel+' '+tema+' '+nombre);
    assert.equal(await panel.locator('h2').evaluate(n=>getComputedStyle(n).font),titulo,nombre);
    assert.deepEqual(await panel.locator(boton).first().evaluate(aspecto),tecla,nombre+' tecla');
    if(process.env.FLIP_HOJAS){
      await panel.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
      await p.screenshot({path:path.join(process.env.FLIP_HOJAS,piel+'-'+tema+'-'+nombre+'.png'),animations:'disabled',scale:'css'});
    }
  }
  await hoja('guiaPanel','guia','header button');
  await p.locator('#guiaPanel header button').tap();await p.locator('#shellModule').tap();
  await p.getByRole('button',{name:'Plantillas',exact:true}).tap();
  await hoja('primeraPanel','plantillas','[data-plantilla]');
  await p.locator('[data-plantilla="PRENSA:ENGR"]').tap();
  await p.locator('#deckShutter').tap();await esperarTomas(p,1);
  await p.locator('#deckGallery').tap();
  await hoja('guiaConsentimiento','medicion','button');
  console.log('Hojas iguales · '+piel+' '+tema);
 }finally{await context.close();}
}

(async()=>{
 const browser=await launch();
 try {
  const link=await abrir(browser);
  await link.p.evaluate(()=>localStorage.setItem('flip.guia.catalogo',JSON.stringify(flipInventario.fichas().map(f=>f.id).filter(id=>id!=='VFD:CRT'))));
  await link.p.goto(base+'/?guia=1');await link.p.waitForSelector('#guiaPanel[open]');
  assert.equal(await link.p.locator('.guia-lista h3').first().textContent(),'Lo nuevo');
  assert.equal(await link.p.locator('.guia-tarjetas').first().locator('[data-probar="VFD:CRT"]').count(),1);
  await link.p.reload();assert.equal(await link.p.locator('#guiaPanel').isVisible(),false);await link.context.close();
  await sesion(browser,'interfaz',true);await sesion(browser,'objeto',false);
  for(const cfg of [{anterior:true},{negar:true}]){
   const {p,context,requests}=await abrir(browser,cfg);await p.locator('#btnSplashOriginal').tap();
   if(cfg.negar){await p.locator('#entradaAlternas').waitFor();assert.equal(await p.locator('#btnSplashArchivo').isVisible(),true);}
   else await p.waitForFunction(()=>vid.videoWidth>0 && !cameraRequest);
   assert.equal(await p.locator('#primeraPanel').isVisible(),false);assert.deepEqual(requests,[]);await context.close();
  }
  for(const piel of ['interfaz','objeto'])for(const tema of ['principal','oscuro'])await comprobarHojas(browser,piel,tema);
  console.log('PRIMERA VEZ PASS');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
