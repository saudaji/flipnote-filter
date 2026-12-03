// Mide la misma escena y el mismo recorrido en la base y en la entrega.
const {launch, openFlip, URL} = require('./lib/harness.cjs');
(async () => {
  const browser = await launch();
  try {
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
    if(await page.locator('#primeraPanel[open]').count()) await tap('[data-plantilla="PRENSA:ENGR"]');
    else {
      await tap('#deckGroups [data-nav-open="digital"]');
      await tap('#navPicker [data-nav-variants="PRENSA"]');
      await tap('#navPicker [data-nav-variant="ENGR"]');
    }
    await tap('#deckShutter');
    await page.waitForFunction(()=>document.querySelector('#deckGallery').classList.contains('has-shot'));
    await tap('#deckGallery');
    await page.waitForSelector('#viewerStage img');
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
