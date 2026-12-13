'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');
const { onda, entrar, elegir, abrir } = require('./lib/sono-local.cjs');

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera:{scene:'roomLit',w:720,h:1280,fps:30} });
    const tecla = id => page.locator('#sonoPlayer [data-tecla="'+id+'"]');
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const estado = s => page.locator('#sonoPlayer[data-transporte="'+s+'"]').waitFor({timeout:8000});
    const puerta = s => page.locator('#sonoPlayer[data-puerta="'+s+'"]').waitFor({timeout:8000});
    const antes = await page.evaluate(() => {
      Object.defineProperty(navigator.storage,'estimate',{ configurable:true,value:async()=>({quota:1024**3,usage:0}) });
      return [!!window.flipSonoAparatos, performance.getEntriesByType('resource')
        .filter(r => /\/sono-(estante|aparatos|audio|casete)\.(css|js)/.test(r.name)).length];
    });
    assert.deepEqual(antes,[false,0]);
    await entrar(page); await puerta('abierta');
    await elegir(page, [onda()]);
    await page.locator('#sonoGuardar').waitFor();
    assert.match(await page.locator('#sonoEstante').innerText(),/512 MIB.*100 MIB/);
    await page.locator('#sonoGuardar').click(); await puerta('mano');
    const caja = await tecla('door').boundingBox();
    const x = caja.x+caja.width/2, y = caja.y+caja.height/2;
    await page.mouse.move(x,y); await page.mouse.down();
    await page.mouse.move(x,y+28,{steps:4}); await page.mouse.up();
    await puerta('apoyada');
    await tecla('door').press('Enter'); await estado('lista');
    await puerta('cerrada');
    const visibles = async () => page.evaluate(() => {
      // Las diez teclas de la caja de cintas existen ocultas (display:none) mientras la caja está cerrada.
      const elementos = [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden]), #sonoNav button, #shellModule')];
      const mal = [];
      for (const [i,b] of elementos.entries()) {
        const a = b.getBoundingClientRect(), id = b.id || b.dataset.tecla;
        const centro = document.elementFromPoint(a.x+a.width/2,a.y+a.height/2);
        if (a.width < 44 || a.height < 44 || a.left < 0 || a.right > innerWidth+.01 ||
            a.top < 0 || a.bottom > innerHeight+.01 || !b.contains(centro) || b.disabled ||
            getComputedStyle(b).visibility !== 'visible') mal.push([id,a.toJSON()]);
        for (const otro of elementos.slice(i+1)) {
          const r = otro.getBoundingClientRect();
          if (Math.min(a.right,r.right) > Math.max(a.left,r.left)+.01 &&
              Math.min(a.bottom,r.bottom) > Math.max(a.top,r.top)+.01) mal.push([id,otro.id||otro.dataset.tecla]);
        }
      }
      return [elementos.length,mal];
    });
    for (const [width,height] of [[360,640],[395,741],[1280,800],[741,395]]) {
      const n = (await datos()).horneados;
      await page.setViewportSize({width,height});
      await page.waitForFunction(n => {
        const d = flipSonoAparatos.datos();
        return d.ready && d.horneados > n && d.display != null;
      },n,{timeout:15000});
      for (const piel of ['interfaz','objeto']) for (const tema of ['principal','oscuro']) {
        await page.evaluate(([p,t]) => { flipPiel.set(p); flipRollo.setTheme(t); },[piel,tema]);
        await page.waitForFunction(([p,t]) => document.body.dataset.piel === p &&
          (document.body.dataset.tema || 'principal') === t, [piel,tema]);
        assert.deepEqual(await visibles(), [14,[]], [width,height,piel,tema].join(' '));
      }
      const n2 = (await datos()).horneados;
      await page.locator('#sonoAmpliar').click();
      await page.waitForFunction(n => flipSonoAparatos.datos().horneados > n,n2);
      assert.deepEqual(await page.locator('#sonoCasete').boundingBox(),{x:0,y:0,width,height});
      const n3 = (await datos()).horneados;
      await page.keyboard.press('Escape');
      await page.waitForFunction(n => flipSonoAparatos.datos().horneados > n,n3);
    }
    // La etiqueta de la cinta: el título real a mano, nunca más chico que el mínimo legible a 741 × 395.
    const rotulo = (await datos()).rotulos.casetera;
    assert.ok(rotulo && rotulo.texto && rotulo.ojo >= await page.evaluate(() => sonoMano.MINIMO), JSON.stringify(rotulo));
    await tecla('volume').press('ArrowDown');
    assert.equal(await tecla('volume').getAttribute('aria-valuenow'),'72');
    await tecla('ff').tap();
    await page.waitForFunction(() => flipSonoAparatos.datos().display === '00:10');
    await tecla('rew').press('Enter');
    await page.waitForFunction(() => flipSonoAparatos.datos().display === '00:00');
    // Recortes ópticos sobre el frente horizontal. El de la puerta se centra en la bobina izquierda.
    // El del contador se proyecta hacia arriba, sobre la escala del vúmetro.
    const optica = () => page.evaluate(() => {
      const frente = document.querySelector('#sonoCasete'), caja = frente.getBoundingClientRect();
      const sx = frente.width/caja.width, sy = frente.height/caja.height;
      const mini = document.createElement('canvas');
      mini.width = 96; mini.height = 52;
      const g = mini.getContext('2d');
      function muestra(id,base,x,y,w,h) {
        const b = document.querySelector('[data-tecla="'+id+'"]').getBoundingClientRect();
        const k = b.width/base;
        g.drawImage(frente,(b.left-caja.left+x*k)*sx,(b.top-caja.top+y*k)*sy,
          w*k*sx,h*k*sy,0,0,96,52);
        return Array.from(g.getImageData(0,0,96,52).data);
      }
      return { eje:muestra('door',433,109,92,48,48), escala:muestra('counter',99,10,-106,173,79) };
    });
    const diferencia = (a,b) => a.reduce((n,c,i) => n + (Math.abs(c-b[i]) > 8 ? 1 : 0),0);
    const inicial = (await datos()).horneados;
    await tecla('play').tap(); await estado('marcha');
    await page.waitForFunction(() => flipSonoAparatos.datos().beat > .3,null,{timeout:4500});
    const tono = await optica();
    await page.waitForFunction(() => {
      const d = flipSonoAparatos.datos();
      return d.tiempo > 7 && d.tiempo < 11 && d.beat === 0 && d.estado === 'marcha';
    },null,{timeout:11000});
    const silencio = await datos(), quieta = await optica();
    await page.waitForFunction(t => flipSonoAparatos.datos().tiempo > t+.25, silencio.tiempo);
    const rueda = await datos(), otra = await optica();
    assert.ok(diferencia(tono.escala,quieta.escala) > 16, 'la aguja y su luz responden al tono');
    assert.ok(diferencia(quieta.eje,otra.eje) > 16, 'se ve girar la bobina en silencio');
    assert.equal(diferencia(quieta.escala,otra.escala),0, 'la aguja y la lámpara se estabilizan');
    assert.ok(rueda.cuadros > silencio.cuadros && rueda.beat === 0 && rueda.horneados === inicial);
    await page.evaluate(() => document.body.setAttribute('data-sono-atenuado',''));
    await page.waitForFunction(() => flipSonoAparatos.datos().apagado);
    const oscuro = await datos();
    await page.waitForTimeout(400);
    assert.equal((await datos()).cuadros,oscuro.cuadros);
    await page.evaluate(() => document.body.removeAttribute('data-sono-atenuado'));
    await page.waitForFunction(t => flipSonoAparatos.datos().tiempo > t+.3,oscuro.tiempo);
    await tecla('pause').tap(); await estado('pausa');
    const tiempo = (await datos()).tiempo;
    await page.evaluate(() => { window.__anterior = document.querySelector('#sonoCasete'); });
    await page.locator('#sonoOndas').click();
    await page.locator('#sonoArea.visible').waitFor();
    assert.deepEqual(await page.evaluate(() => [__anterior.width,__anterior.height,
      !!flipSonoAparatos.datos(),document.querySelector('#shellModuleName').textContent]), [0,0,false,'ONDAS']);
    await entrar(page); await estado('lista'); await puerta('cerrada');
    await page.waitForFunction(t => Math.abs(flipSonoAparatos.datos().tiempo - t) < .2, tiempo);
    await tecla('stop').tap();
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempo === 0);
    // ── La caja de cintas: el estante dibujado dentro del lienzo (antes, el diálogo común con seis lomos) ──
    const cajaLista = () => page.waitForFunction(() => flipSonoAparatos.datos().estante?.listo, null, {timeout:15000});
    const enCaja = () => page.evaluate(() => flipSonoAparatos.datos().estante);
    const foco = () => page.evaluate(() => document.activeElement?.dataset.tecla || document.activeElement?.id);
    const levantada = n => page.waitForFunction(n => flipSonoAparatos.datos().estante?.levantado === n, n, {timeout:8000});
    const lugares = () => page.evaluate(() => [...document.querySelectorAll('#sonoPlayer [data-tecla^="lugar"]:not([hidden])')]
      .map(b => { const r = b.getBoundingClientRect(); return [b.dataset.tecla, r.width >= 44 && r.height >= 44, b.getAttribute('aria-label')]; }));
    const centro = async id => { const r = await tecla(id).boundingBox(); return [r.x + r.width/2, r.y + r.height/2]; };
    await tecla('eject').tap(); await puerta('abierta');
    await cajaLista();
    assert.equal(await page.locator('#sonoEstante').evaluate(d => d.open), false, 'la caja no es el diálogo');
    let ls = await lugares();
    assert.equal(ls.length, 6);
    assert.ok(ls.every(l => l[1]), 'cunas ≥ 44 px');
    assert.match(ls[0][2], /^CINTA 01 · .+ · 1 PISTA · TOMAR$/);
    assert.match(ls[1][2], /^LUGAR 02 · LIBRE · ELEGIR ARCHIVOS$/);
    assert.equal(await foco(), 'lugar1');
    assert.deepEqual(await page.evaluate(() => ['door','play','eject'].map(id => document.querySelector('[data-tecla="'+id+'"]').hidden)), [true,true,true]);
    // Cambiar el tamaño de la ventana con la caja abierta (girar el teléfono): frente y caja se hornean otra vez sin
    // que ningún dibujo se quede sin su material, la caja vuelve lista y el foco sigue en su cuna.
    for (const [width, height] of [[1280, 800], [741, 395]]) {
      const h0 = (await enCaja()).horneados;
      await page.setViewportSize({width, height});
      await page.waitForFunction(h0 => { const e = flipSonoAparatos.datos().estante; return e?.listo && e.horneados > h0; }, h0, {timeout:20000});
    }
    const giro = await datos();
    assert.deepEqual([giro.faltas, giro.materiales, giro.estante.lugares], [0, {abs:'recorte', metal:'recorte', cloth:null}, [1,0,0,0,0,0]]);
    assert.equal(await foco(), 'lugar1', 'el foco vuelve a su cuna');
    assert.deepEqual(errors, []);
    // Teclado: la flecha lleva a la cuna 2 (libre); Intro pide archivos para ESE lugar y la cinta nueva llega a la mano.
    await page.keyboard.press('ArrowRight');
    assert.equal(await foco(), 'lugar2');
    const [nuevo] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
    await nuevo.setFiles([onda(550)]);
    await page.locator('#sonoGuardar').click();
    await puerta('mano');
    assert.equal((await datos()).estante, null, 'la cinta en la mano cierra la caja');
    await tecla('door').tap(); await puerta('apoyada');
    await tecla('door').tap(); await estado('lista');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'CINTAS 02');
    // Desde la puerta (cinta dentro): la cuna de la 2 dice EN USO; un toque en ella vuelve a la casetera.
    await tecla('door').tap(); await cajaLista();
    assert.equal((await enCaja()).enUso, 2);
    assert.match(await tecla('lugar2').getAttribute('aria-label'), /^CINTA 02 · .+ · EN LA CASETERA · VOLVER$/);
    await tecla('lugar2').tap();
    await page.waitForFunction(() => flipSonoAparatos.datos().estante === null);
    await puerta('cerrada');
    // Tomar con un toque (a la mano, sobre la caja) y soltar en su lugar con otro.
    await page.locator('#sonoCintas').click(); await cajaLista();
    await tecla('lugar1').tap(); await levantada(1);
    assert.equal(await foco(), 'mano');
    assert.ok(await page.evaluate(() => ['mano','rotulo'].every(id => !document.querySelector('[data-tecla="'+id+'"]').hidden)));
    await tecla('lugar1').tap(); await levantada(0);
    // Arrastre: sacarla de su cuna y soltarla otra vez sobre ella la devuelve; nada cambia en la casetera.
    let [cx, cy] = await centro('lugar1');
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx + 40, cy + 120, {steps:5});
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.arrastre?.sobre === false);
    await page.mouse.move(cx, cy, {steps:5});
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.arrastre?.sobre === true);
    await page.mouse.up();
    await levantada(0);
    assert.equal((await enCaja()).arrastre, null);
    await puerta('cerrada');
    // Teclado: Intro la levanta, Escape la devuelve a su cuna y otro Escape cierra la caja (sigue sonando la 2).
    await tecla('lugar1').focus(); await page.keyboard.press('Enter'); await levantada(1);
    await page.keyboard.press('Escape'); await levantada(0);
    assert.equal(await foco(), 'lugar1');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => flipSonoAparatos.datos().estante === null);
    assert.equal(await page.locator('#sonoCintas').innerText(), 'CINTAS 02');
    // Ritual completo desde la caja por arrastre: la 1 sacada de su cuna y soltada fuera va a la mano (la 2 sale).
    await page.locator('#sonoCintas').click(); await cajaLista();
    [cx, cy] = await centro('lugar1');
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx + 120, cy + 110, {steps:6});
    await page.mouse.up();
    await puerta('mano');
    await tecla('door').tap(); await puerta('apoyada');
    await tecla('door').tap(); await estado('lista');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'CINTAS 01');
    // Y por teclado hasta la mano: Intro en la cuna, Intro en la cinta levantada.
    await tecla('eject').tap(); await cajaLista();
    await tecla('lugar1').focus(); await page.keyboard.press('Enter'); await levantada(1);
    await page.keyboard.press('Enter');
    await puerta('mano'); await tecla('door').tap(); await puerta('apoyada');
    await tecla('door').tap(); await estado('lista');
    await page.locator('#sonoEscenas').click();
    await page.waitForFunction(() => flipShell.module() === 'wmp' && !flipSonoAparatos.datos());
    // Atrás en reposo (Escape): primero MODOS, el siguiente a la cámara. Sin volver a la casetera en ciclo.
    await entrar(page); await puerta('cerrada');
    await page.keyboard.press('Escape');
    await page.locator('#shellLauncher.is-open').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => flipShell.module() === 'cam' && !flipSonoAparatos.datos() &&
      !document.querySelector('#shellLauncher').classList.contains('is-open'));
    assert.deepEqual(errors, []);
    // Sesión restaurada: vuelve la casetera con la cinta en su sitio, detenida, sin pasar por ONDAS.
    const restaurada = await abrir(browser, { setupContext: c => c.addInitScript(() => { window.__flipSesionPrueba = true; }) });
    const vp = restaurada.page;
    await elegir(vp, [onda()]);
    await vp.locator('#sonoGuardar').click();
    await vp.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    for (const p of ['apoyada','cerrada']) {
      await vp.locator('#sonoPlayer [data-tecla="door"]').click();
      await vp.locator('#sonoPlayer[data-puerta="'+p+'"]').waitFor();
    }
    await vp.locator('#sonoPlayer [data-tecla="play"]').click();
    await vp.locator('#sonoPlayer[data-transporte="marcha"]').waitFor();
    await vp.waitForFunction(() => flipSonoAparatos.datos().tiempo > .5);
    await vp.evaluate(() => flipSesion.guarda());
    await vp.reload();
    await vp.locator('#sonoPlayer[data-listo="si"][data-puerta="cerrada"][data-transporte="lista"]').waitFor({timeout:15000});
    assert.deepEqual(await vp.evaluate(() => [flipShell.module(), document.querySelector('#shellModuleName').textContent,
      flipSonoAparatos.datos().tiempo > .4, document.querySelector('#sonoArea').classList.contains('visible')]), ['sono','SONO',true,false]);
    assert.deepEqual(restaurada.errors, []);
    console.log('SONO · cuatro tamaños, dos pieles, dos temas, mecanismo, salida, atrás y sesión restaurada');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
