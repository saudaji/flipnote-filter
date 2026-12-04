// Instalación real del servicio, corte de red y primera foto en una página nueva.
const assert=require('node:assert/strict'), path=require('node:path');
const {launch,URL:base,PIXEL,IPHONE,ENGINE,cierraPrimera}=require('./lib/harness.cjs');
(async()=>{
 const browser=await launch();
 try {
  const ctx=await browser.newContext({...ENGINE==='webkit'?IPHONE:PIXEL});
  await ctx.addInitScript(()=>{window.__flipSceneCamera={scene:'roomLit',w:640,h:480,freeze:2};});
  for(const f of ['scenes.js','lib/scene-camera.js','lib/silencio.js'])await ctx.addInitScript({path:path.join(__dirname,f)});
  const page=await ctx.newPage();
  await page.goto(base);await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:90000});
  const sizes=await page.evaluate(async()=>{
    const cache=await caches.open((await caches.keys()).find(k=>k.startsWith('flipnote-filter-')));
    const archivos=[...new Set(['./primera-vez.js','./guia.js',...flipInventario.fichas().map(f=>f.imagen)])];
    const guardados=await Promise.all(archivos.map(async f=>{
      const r=await cache.match(f);if(!r)throw Error('Falta en la instalación: '+f);
      return {f,bytes:(await r.blob()).size};
    }));
    return {archivos:archivos.length,nuevos:guardados.filter(x=>!x.f.startsWith('./body/')).reduce((n,x)=>n+x.bytes,0)};
  });
  assert.ok(sizes.nuevos<=600000,JSON.stringify(sizes));await page.evaluate(()=>localStorage.clear());
  await ctx.setOffline(true);await page.reload();
  await page.locator('#btnSplashOriginal').tap();await cierraPrimera(page);await page.locator('#shellModule').tap();
  await page.getByRole('button',{name:'Plantillas',exact:true}).tap();await page.waitForSelector('#primeraPanel[open]');
  await page.waitForFunction(()=>[...document.querySelectorAll('#primeraPanel img')].every(n=>n.naturalWidth>0));
  await page.locator('[data-plantilla="PRENSA:ENGR"]').tap();await page.locator('#deckShutter').tap();
  await page.waitForFunction(async()=> (await flipCarrete.list()).length===1);
  await page.locator('#deckGallery.has-shot').tap();await page.waitForFunction(()=>document.querySelector('#viewerStage img')?.naturalWidth>0);
  await page.locator('#viewerClose').tap();await page.locator('#shellModule').tap();await page.locator('.guia-enlaces .guia-entrada').tap();
  await page.getByRole('searchbox',{name:'Buscar en la guía'}).fill('Viva 50');
  await page.locator('[data-probar="FILM:VIVA50"]').tap();await page.waitForFunction(()=>camFamily==='FILM' && camVariant==='VIVA50');
  console.log('SIN RED PASS · '+JSON.stringify(sizes));await ctx.close();
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
