'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, openModule } = require('./lib/harness.cjs');

async function comprobarCaja(page) {
  const fuera = await page.locator('#splash').evaluate(s => {
    const visibles = [...s.querySelectorAll('button, p, .entrada-invitacion, .rollo-vivo')].filter(n => n.getClientRects().length);
    return visibles.filter(n => {
      const r = n.getBoundingClientRect();
      return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
    }).map(n => n.id || n.className).concat(s.scrollHeight > s.clientHeight + 1 ? ['scroll'] : []);
  });
  assert.deepEqual(fuera, []);
}
(async () => {
  const browser = await launch();
  try {
    for (const error of ['NotAllowedError','NotFoundError']) {
      const {page,context,errors} = await openFlip(browser,{boot:false});
      await page.evaluate(name => {
        window.dispositivos = navigator.mediaDevices;
        dispositivos.getUserMedia = async () => { throw new DOMException('',name); };
      },error);
      const flip = page.getByRole('button',{name:'Toca a flip para entrar',exact:true});
      assert.deepEqual(await page.locator('#splash button:visible').evaluateAll(ns=>ns.map(n=>n.id)),['btnSplashOriginal']);
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await flip.locator('.rollo-vivo').evaluate(n=>n.getAnimations({subtree:true}).length),0);
      assert.equal(await flip.locator('.rv-verde path').getAttribute('fill'),'#7DDB8B');
      assert.equal(await flip.locator('.rv-verde,.rv-azul,.rv-mandarina').count(),3);
      for (const [width,height] of [[360,640],[395,741],[395,821],[1280,800]]) {
        await page.setViewportSize({width,height});
        for(const piel of ['interfaz','objeto']) for(const tema of ['principal','oscuro']) {
          await page.evaluate(([p,t])=>{flipPiel.set(p);flipRollo.setTheme(t);},[piel,tema]);
          await comprobarCaja(page);
        }
      }
      await page.keyboard.press('Tab');
      assert.equal(await flip.evaluate(b=>b===document.activeElement),true);
      await page.keyboard.press(error==='NotAllowedError'?'Enter':'Space');
      await page.locator('#entradaAlternas').waitFor();
      assert.match(await page.locator('#entradaEstado').innerText(),error==='NotAllowedError'?/bloqueada/i:/sin cámara/i);
      for (const [width,height] of [[360,640],[395,741],[395,821],[1280,800]]) {
        await page.setViewportSize({width,height});
        for(const piel of ['interfaz','objeto'])for(const tema of ['principal','oscuro']){
          await page.evaluate(([p,t])=>{flipPiel.set(p);flipRollo.setTheme(t);},[piel,tema]);await comprobarCaja(page);
        }
      }
      assert.deepEqual(await page.locator('#entradaAlternas button:visible').allTextContents().then(a=>a.map(x=>x.trim())),['MÚSICA','FOTO O VIDEO','FLIP STAGE']);
      assert.deepEqual(errors,[]); await context.close();
    }
    const {page,context,errors}=await openFlip(browser,{boot:false,sceneCamera:{scene:'roomLit',w:640,h:480}});
    await page.locator('#btnSplashOriginal .rv-verde').evaluate(n=>{if(!n.closest('button'))throw Error('La marca no pertenece al botón');});
    await page.locator('#btnSplashOriginal').tap();
    await page.waitForFunction(()=>vid.videoWidth>0 && document.querySelector('#splash').classList.contains('hidden'));
    // (estudio-uno) La foto o el video del aparato van a ESTUDIO (su página): su selector acepta video, como antes el de CAPAS.
    const [file]=await Promise.all([page.waitForEvent('filechooser'),page.evaluate(()=>flipShell.abreEstudioFoto())]);
    assert.match(await file.element().getAttribute('accept'),/video/);
    assert.match(await file.element().getAttribute('accept'),/image/);
    assert.deepEqual(errors,[]);await context.close();console.log('ENTRADA PASS');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
