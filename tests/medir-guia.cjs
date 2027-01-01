// Mide la misma escena y el mismo recorrido en la base y en la entrega.
const {launch, openFlip, cierraPrimera, URL} = require('./lib/harness.cjs');
const assert=require('node:assert/strict');
async function medirEntrada(browser, width, height) {
  const {page,context}=await openFlip(browser,{
    url:URL, boot:false, carrete:true, context:{viewport:{width,height},serviceWorkers:'block'}
  });
  try {
    await page.locator('#btnSplashOriginal').tap();await cierraPrimera(page);
    await page.locator('#shellModule').tap();await page.locator('.guia-enlaces .guia-entrada').tap();
    await page.evaluate(()=>document.fonts.ready);
    const lista=page.locator('.guia-lista');
    const indice=lista.getByRole('navigation');
    const grupos=await indice.getByRole('button').allTextContents();
    assert.equal(grupos[0],'Lo nuevo');
    const fichas=await page.evaluate(()=>flipInventario.fichas());
    const nombres=[...new Set(fichas.filter(f=>!f.nueva).map(f=>f.grupo))];
    assert.deepEqual(grupos.slice(1).sort(),nombres.sort());
    assert.equal(await lista.locator('[data-probar]').count(),fichas.filter(f=>f.nueva).length);
    await page.waitForFunction(()=>[...document.querySelectorAll('.guia-lista img')].every(i=>i.complete && i.naturalWidth));
    const alto=await lista.evaluate(n=>({contenido:n.scrollHeight,visible:n.clientHeight,ancho:n.scrollWidth,caja:n.clientWidth}));
    assert.ok(alto.visible>0 && alto.contenido<=2*alto.visible,JSON.stringify({width,height,alto}));
    assert.ok(alto.ancho<=alto.caja,'Desborde horizontal');
    for(const nombre of nombres){
      await indice.getByRole('button',{name:nombre,exact:true}).tap();
      const ids=fichas.filter(f=>f.grupo===nombre && !f.nueva).map(f=>f.id);
      const visibles=()=>lista.locator('[data-probar]').evaluateAll(ns=>ns.map(n=>n.dataset.probar));
      assert.deepEqual(await visibles(),ids.slice(0,4));
      if(ids.length>4){
        await lista.getByRole('button',{name:'Ver todas ('+ids.length+')',exact:true}).tap();
        assert.deepEqual(await visibles(),ids);
        await lista.getByRole('button',{name:'Ver menos',exact:true}).tap();
        assert.deepEqual(await visibles(),ids.slice(0,4));
      }
    }
    // Una actualización también puede traer muchas novedades de golpe.
    await page.evaluate(()=>localStorage.setItem('flip.guia.catalogo',JSON.stringify(
      flipInventario.fichas().map(f=>f.id).slice(8))));
    await page.reload();
    await page.locator('#btnSplashOriginal').tap();await cierraPrimera(page);
    await page.locator('#shellModule').tap();await page.locator('.guia-enlaces .guia-entrada').tap();
    assert.equal(await lista.locator('h3').first().textContent(),'Lo nuevo');
    assert.equal(await lista.locator('[data-probar]').count(),4);
    const actualizado=await lista.evaluate(n=>n.scrollHeight/n.clientHeight);
    assert.ok(actualizado<=2.25,   // (SOBRIO, el de fábrica, lleva la letra más grande: 2.21 desde la v179)
      'Entrada tras actualizar: '+actualizado);
    await lista.getByRole('button',{name:/Ver todas/}).tap();
    assert.ok(await lista.locator('[data-probar]').count()>4);
    console.log(width+' × '+height+' · '+alto.contenido+'/'+alto.visible+' px · '+(alto.contenido/alto.visible).toFixed(2)+' pantallas');
  } finally { await context.close(); }
}

(async () => {
  const browser = await launch();
  try {
    // La base histórica carece de guía. Sólo se omite su geometría al pedir la comparación de carga.
    if(!process.argv.includes('--solo-carga')){
      for(const [w,h] of [[395,821],[360,640]])await medirEntrada(browser,w,h);
    }
    const {page} = await openFlip(browser, {url:URL, boot:false, carrete:true,
      sceneCamera:{scene:'roomLit',w:640,h:480,freeze:2}, context:{serviceWorkers:'block'}});
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForLoadState('networkidle');
    const bytes = await page.evaluate(()=>[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].reduce((n,r)=>n+r.encodedBodySize,0));
    await page.locator('#btnSplashOriginal').tap();
    await page.waitForFunction(()=>vid.videoWidth>0 && !cameraRequest);
    let taps=0;
    const tap = async selector=>{await page.locator(selector).first().tap(); taps++;};
    const begin=Date.now();
    if(await page.locator('#recorrido').isVisible()) {
      await page.locator('#recorrido').getByRole('button',{name:'Saltar'}).tap();taps++;
      await tap('#shellModule');await page.getByRole('button',{name:'Plantillas',exact:true}).tap();taps++;
      await tap('[data-plantilla="PRENSA:ENGR"]');
    }
    else {
      if(await page.locator('[data-nav-all]').count()){
        await tap('[data-strip-family="PRENSA"]');
        await tap('[data-nav-open="variants"]');
      }else{
        await tap('#deckGroups [data-nav-open="digital"]');
        await tap('#navPicker [data-nav-variants="PRENSA"]');
      }
      await tap('#navPicker [data-nav-variant="ENGR"]');
    }
    await tap('#deckShutter');
    await page.waitForFunction(()=>document.querySelector('#deckGallery').classList.contains('has-shot'));
    await tap('#deckGallery');
    await page.waitForFunction(()=>document.querySelector('#viewerStage img')?.naturalWidth>0);
    const ms=Date.now()-begin;
    await page.locator('#viewerClose').tap();
    await page.evaluate(()=>{
      flipRest.config({idle:1e9}); _setCamFamily('DSI','STD');
      const draw=_renderCamEngineFrame; window.samples=[];
      _renderCamEngineFrame=function(...args){const t=performance.now();const r=draw.apply(this,args);
        if(args[5]?.path==='preview')samples.push(performance.now()-t);return r;};
    });
    await page.waitForFunction(()=>samples.length>=100,null,{timeout:30000});
    const cost=await page.evaluate(()=>samples.slice(-100).sort((a,b)=>a-b).filter((_,i)=>[49,94].includes(i)));
    console.log(JSON.stringify({bytes,taps,ms,renderMs:cost}));
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
