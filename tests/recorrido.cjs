'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch,openFlip,URL:base, aReposo, esperaBanda }=require('./lib/harness.cjs');
async function repetir(p){
  if(!await p.locator('#guiaPanel').isVisible()){
    if(!await p.locator('#shellLauncher').isVisible())await p.locator('#shellModule').tap();
    await p.locator('.guia-enlaces .guia-entrada').tap();
  }
  await p.getByRole('button',{name:'Ver el recorrido',exact:true}).tap();
}
async function sesion(browser,piel,width,height){
  const {context,page:p,errors}=await openFlip(browser,{boot:false,carrete:true,
    sceneCamera:{scene:'roomLit',w:640,h:480,freeze:2},context:{viewport:{width,height},serviceWorkers:'block'}});
  try{
    await p.evaluate(s=>flipPiel.set(s),piel);
    const nota=p.locator('#recorrido');
    const captura=async(nombre)=>{
      if(!process.env.FLIP_CAPTURAS || width!==395)return;
      fs.mkdirSync(process.env.FLIP_CAPTURAS,{recursive:true});
      await p.screenshot({path:path.join(process.env.FLIP_CAPTURAS,piel+'-'+nombre+'.png'),scale:'css'});
    };
    await p.evaluate(()=>document.fonts.ready);await captura('0-portada');
    await p.locator('#btnSplashOriginal').tap();
    await nota.waitFor();assert.equal(await p.locator('#primeraPanel').isVisible(),false);
    const inicio=Date.now();
    for(let i=1;i<=5;i++){
      await p.locator('#recorrido[data-paso="'+i+'"]').waitFor();
      assert.ok(await p.locator('.recorrido-mando').isVisible());
      const frase=await nota.locator('p').innerText();assert.ok(frase.trim().split(/\s+/).length<=14,frase);
      assert.ok(await nota.getByRole('button',{name:'Siguiente'}).isVisible());
      assert.ok(await nota.getByRole('button',{name:'Saltar'}).isVisible());
      assert.ok(await nota.evaluate(n=>[n,...n.querySelectorAll('p,strong,button:not([hidden])')].every(e=>{
        const r=e.getBoundingClientRect();return r.top>=0 && r.left>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 && e.scrollWidth<=e.clientWidth+1;
      })));
      await captura(String(i));
      await p.locator('.recorrido-mando').tap();
      if(i===1)await p.waitForFunction(()=>document.querySelector('#deckGallery').classList.contains('has-shot'));
      if(i===3)await p.waitForFunction(()=>camFamily==='CLON');
    }
    const ms=Date.now()-inicio;assert.ok(ms<30000,ms+' ms');
    console.log(piel+' '+width+' × '+height+' · cinco mandos en '+ms+' ms');
    assert.ok(await p.locator('#guiaPanel').isVisible());
    assert.equal(await p.evaluate(()=>localStorage.getItem('flip.primera.vista')),'1');
    await p.reload();await p.locator('#btnSplashOriginal').tap();await p.waitForFunction(()=>vid.videoWidth>0 && !cameraRequest);
    assert.equal(await nota.isVisible(),false);
    await repetir(p);await nota.getByRole('button',{name:'Saltar'}).tap();
    assert.equal(await nota.isVisible(),false);
    await repetir(p);
    for(let i=0;i<2;i++)await nota.getByRole('button',{name:'Siguiente'}).tap();
    await nota.getByRole('button',{name:'Probar ahora'}).tap();
    await p.waitForFunction(()=>camFamily==='CLON' && CAM_FAMILIES.CLON.grupo==='custom');
    await aReposo(p);
    await esperaBanda(p);
    await require('./lib/harness.cjs').aOpciones(p,'[data-clon="abrir"]',l=>l.tap());
    for(const selector of ['[data-clon="copiar"]','[data-clon="abrir"]','.ref-tecla','[data-clon="galeria"]']){
      assert.ok(await p.locator(selector+':visible').count(),selector);
    }
    assert.equal(await nota.isVisible(),false);assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
async function interrumpir(browser){
  const opt={boot:false,carrete:true,sceneCamera:{scene:'roomLit',w:640,h:480},context:{serviceWorkers:'block'}};
  const {page,context}=await openFlip(browser,opt);
  try{
    const entrar=()=>page.locator('#btnSplashOriginal').tap();
    await entrar();await page.locator('#recorrido').waitFor();
    await page.reload();await entrar();
    await page.locator('#recorrido').getByRole('button',{name:'Saltar'}).tap();
    await page.reload();await entrar();
    await page.waitForFunction(()=>vid.videoWidth>0 && !cameraRequest);
    assert.equal(await page.locator('#recorrido').isVisible(),false);
  }finally{await context.close();}
  for(const sufijo of ['?compartida=0','#enlace']){
    const {page,context}=await openFlip(browser,{...opt,url:base+'/'+sufijo});
    try{
      await page.locator('#btnSplashOriginal').tap();
      await page.waitForFunction(()=>vid.videoWidth>0 && !cameraRequest);
      assert.equal(await page.locator('#recorrido').isVisible(),false);
      if(sufijo.startsWith('?'))assert.equal(await page.evaluate(()=>camFamily),'CLON');
    }finally{await context.close();}
  }
}
(async()=>{const browser=await launch();try{
  for(const piel of ['interfaz','objeto'])for(const [w,h] of [[395,741],[360,640]])await sesion(browser,piel,w,h);
  await interrumpir(browser);console.log('RECORRIDO PASS');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
