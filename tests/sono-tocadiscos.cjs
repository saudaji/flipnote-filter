// SONO · tocadiscos: ritual completo (funda → eje → brazo al primer surco → palanca) por toque y por teclado;
// el brazo es la posición real del audio (radio del surco ↔ tiempo, brazo de 189 constante, ±0,25 s tras buscar);
// arrastrar el brazo o los surcos busca y Escape cancela; fin en el surco interior sin regreso; reposo a oscuras
// sin cuadros periódicos; teclas ≥ 44 px sin encimarse en cuatro tamaños; vertical con la funda bajo el plato;
// la sesión restaurada vuelve al tocadiscos con el disco puesto y detenido.
'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda, elegir } = require('./lib/sono-local.cjs');

// Geometría del diseño: eje del plato (357,165), pivote (578,96), brazo 189, surco 138 → 56.
const C = [357, 165], PIV = [578, 96], L = 189, D = Math.hypot(221, 69);
const radio = p => 138 - 82 * p;
// Dirección desde el pivote hacia la punta para una fracción del disco (intersección inferior).
const direccion = p => Math.atan2(69, -221) - Math.acos((D * D + L * L - radio(p) ** 2) / (2 * D * L));
const ultimo = c => c.addInitScript(() => { try { localStorage.setItem('flip.sono.aparato', 'tocadiscos'); } catch (_) {} });

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await abrir(browser, { setupContext: ultimo });
    const tecla = id => page.locator('#sonoPlayer [data-tecla="' + id + '"]');
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const puerta = s => page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor({ timeout: 8000 });
    const estado = s => page.locator('#sonoPlayer[data-transporte="' + s + '"]').waitFor({ timeout: 8000 });
    const foco = () => page.evaluate(() => document.activeElement?.dataset.tecla || document.activeElement?.id);
    // Punto CSS de unas coordenadas del dibujo.
    const punto = ([x, y]) => page.evaluate(([x, y]) => {
      const m = flipSonoAparatos.datos().marco, r = document.querySelector('#sonoTocadiscos').getBoundingClientRect();
      return [r.left + m[0] + x * m[2], r.top + m[1] + y * m[2]];
    }, [x, y]);
    // El brazo quieto sobre el tiempo que muestra el dibujo, con su largo de siempre.
    const brazoEn = () => page.waitForFunction(n => {
      const d = flipSonoAparatos.datos();
      if (!d.duracion || d.brazo !== 'disco') return false;
      const p = (d.indice + d.tiempo / d.duracion) / n;
      return Math.abs(d.radio - (138 - 82 * p)) < 1 && Math.abs(d.pivote - 189) < 1;
    }, 2, { timeout: 6000 });
    assert.equal((await datos()).aparato, 'tocadiscos', 'SONO abre el último aparato');
    await puerta('vacio');
    assert.deepEqual(await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name)
      .filter(n => /sono-(casete|tocadiscos)\.js/.test(n)).map(n => n.split('/').pop())), ['sono-tocadiscos.js']);
    assert.equal(await foco(), 'sonoArchivos');
    assert.equal((await datos()).brazo, 'descanso');
    // ── Ritual por teclado: dos pistas en un disco ──
    await elegir(page, [onda(), onda(550)]);
    await page.locator('#sonoGuardar').click();
    await puerta('funda');
    assert.equal(await foco(), 'funda');
    assert.equal(await tecla('funda').getAttribute('aria-label'), 'PONER EL DISCO EN EL EJE');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'PONER EN EL EJE');
    // Escape antes de asentar devuelve el disco a su lomo; se vuelve a tomar del estante: el cajón de discos dibujado
    // dentro del lienzo (antes, el diálogo común). Por teclado: Intro en su funda la levanta, Intro otra vez al plato.
    const cajon = () => page.waitForFunction(() => flipSonoAparatos.datos().estante?.listo, null, { timeout: 15000 });
    const levantado = n => page.waitForFunction(n => flipSonoAparatos.datos().estante?.levantado === n, n, { timeout: 8000 });
    await page.keyboard.press('Escape');
    await puerta('vacio');
    await page.locator('#sonoCintas').click();
    await cajon();
    assert.equal(await page.locator('#sonoEstante').evaluate(d => d.open), false, 'el cajón no es el diálogo');
    assert.equal(await foco(), 'lugar1');
    await page.keyboard.press('Enter'); await levantado(1);
    assert.equal(await foco(), 'mano');
    await page.keyboard.press('Enter');
    await puerta('funda');
    assert.equal((await datos()).estante, null);
    await page.keyboard.press('Enter');
    await puerta('eje');
    assert.equal(await foco(), 'brazo');
    await page.keyboard.press('Enter');
    await puerta('surco'); await estado('lista');
    await brazoEn();
    assert.ok(Math.abs((await datos()).radio - 138) < 1, 'el brazo en el primer surco');
    assert.equal(await foco(), 'palanca');
    assert.equal((await datos()).palanca, 'arriba');
    await page.keyboard.press('Enter');
    await estado('marcha');
    await page.waitForFunction(() => flipSonoAparatos.datos().palanca === 'abajo');
    // El plato llega a 33⅓ por tiempo transcurrido.
    await page.waitForFunction(() => Math.abs(flipSonoAparatos.datos().omega - 2 * Math.PI * 5 / 9) < .05, null, { timeout: 5000 });
    const g0 = (await datos()).giro;
    await page.waitForTimeout(300);
    assert.notEqual((await datos()).giro, g0, 'la etiqueta gira');
    // ── Brazo ↔ posición ──
    await tecla('brazo').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 9.5);
    await brazoEn();
    await tecla('palanca').click(); await estado('pausa');
    await page.waitForFunction(() => flipSonoAparatos.datos().palanca === 'arriba' && flipSonoAparatos.datos().omega === 0, null, { timeout: 5000 });
    // Toque en los surcos: la punta va a ese radio y el audio a ese tiempo.
    let [x, y] = await punto([C[0], C[1] + radio(6 / 48)]);
    await page.mouse.click(x, y);
    await page.waitForFunction(() => Math.abs(flipSonoAparatos.datos().tiempoAudio - 6) < .25);
    await brazoEn();
    // Arrastre de los surcos con Escape: el brazo vuelve a su surco y el tiempo no cambia.
    [x, y] = await punto([C[0], C[1] + radio(18 / 48)]);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 8, y, { steps: 3 });   // (a lo largo del surco: el radio casi no cambia)
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempo > 15);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await brazoEn();
    assert.ok(Math.abs((await datos()).tiempoAudio - 6) < .25, 'cancelar conserva la posición');
    // Arrastre del brazo desde su pivote hasta la mitad de la primera pista (12 s).
    const caja = await tecla('brazo').boundingBox();
    const th = direccion(12 / 48);
    const [ax, ay] = await punto([PIV[0] + 120 * Math.cos(th), PIV[1] + 120 * Math.sin(th)]);
    await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2); await page.mouse.down();
    await page.mouse.move(ax, ay, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => Math.abs(flipSonoAparatos.datos().tiempoAudio - 12) < .25);
    await brazoEn();
    // ── Teclas a la vista, ≥ 44 px, sin encimarse, en cuatro tamaños; vertical con la funda bajo el plato ──
    const visibles = () => page.evaluate(() => {
      // Las diez teclas del cajón existen ocultas (display:none) mientras el cajón está cerrado.
      const elementos = [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden]), #sonoNav button, #sonoAparato, #shellModule')];
      const mal = [];
      for (const [i, b] of elementos.entries()) {
        const a = b.getBoundingClientRect(), id = b.id || b.dataset.tecla;
        const centro = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2);
        if (a.width < 44 || a.height < 44 || a.left < 0 || a.right > innerWidth + .01 || a.top < 0 || a.bottom > innerHeight + .01 ||
            !b.contains(centro) || b.disabled || getComputedStyle(b).visibility !== 'visible') mal.push([id, a.toJSON()]);
        for (const otro of elementos.slice(i + 1)) {
          const r = otro.getBoundingClientRect();
          if (Math.min(a.right, r.right) > Math.max(a.left, r.left) + .01 && Math.min(a.bottom, r.bottom) > Math.max(a.top, r.top) + .01) mal.push([id, otro.id || otro.dataset.tecla]);
        }
      }
      const f = document.querySelector('[data-tecla="funda"]').getBoundingClientRect(), d = document.querySelector('[data-tecla="disco"]').getBoundingClientRect();
      return { n: elementos.length, mal, fundaAbajo: f.top >= d.bottom - .01 };
    });
    for (const [width, height] of [[741, 395], [1280, 800], [395, 741], [360, 640]]) {
      const n = (await datos()).horneados;
      await page.setViewportSize({ width, height });
      await page.waitForFunction(n => { const d = flipSonoAparatos.datos(); return d.ready && d.horneados > n; }, n, { timeout: 20000 });
      const v = await visibles();
      assert.deepEqual([v.n, v.mal], [12, []], width + 'x' + height + ' ' + JSON.stringify(v.mal));
      assert.equal(v.fundaAbajo, width < height, 'en vertical la funda va bajo el plato: ' + width + 'x' + height);
      await brazoEn();
    }
    await page.setViewportSize({ width: 741, height: 395 });
    await page.waitForFunction(() => flipSonoAparatos.datos().ready);
    // ── Pista siguiente sola, fin en el surco interior sin regreso del brazo ──
    await tecla('brazo').focus(); await page.keyboard.press('End');
    await tecla('palanca').click(); await estado('marcha');
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 1 && flipSonoAparatos.datos().estado === 'marcha', null, { timeout: 8000 });
    await brazoEn();
    assert.ok((await datos()).radio <= 97 + 1, 'la segunda pista vive en la segunda banda');
    await tecla('brazo').focus(); await page.keyboard.press('End');
    await estado('fin');
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return Math.abs(d.radio - 56) < 1 && d.brazo === 'disco' && d.palanca === 'arriba' && /^\d\d:\d\d$/.test(d.display); }, null, { timeout: 6000 });
    // ── Reposo: brazo al descanso, a oscuras con sus propias luces, sin cuadros periódicos ──
    await tecla('brazo').click();
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.brazo === 'descanso' && d.detenido && d.omega === 0 && Math.abs(d.angulo + .49) < .002; }, null, { timeout: 6000 });
    await page.waitForTimeout(300);
    const r0 = (await datos()).cuadros;
    await page.waitForTimeout(1200);
    assert.equal((await datos()).cuadros, r0, 'en reposo no se dibuja por cuadro');
    await page.evaluate(() => document.body.setAttribute('data-sono-atenuado', ''));
    await page.waitForFunction(() => flipSonoAparatos.datos().apagado);
    await page.evaluate(() => document.body.removeAttribute('data-sono-atenuado'));
    // Quitar el disco: con el brazo en su descanso, un toque en el borde lo devuelve al estante (el cajón).
    assert.equal(await tecla('disco').getAttribute('aria-label'), 'QUITAR EL DISCO');
    await tecla('disco').click();
    await cajon();
    // Cambiar el tamaño de la ventana con el cajón abierto (girar el teléfono): plato y cajón se hornean otra vez sin
    // que ningún dibujo se quede sin su material, y el cajón vuelve listo.
    for (const [width, height] of [[1280, 800], [741, 395]]) {
      const h0 = (await datos()).estante.horneados;
      await page.setViewportSize({ width, height });
      await page.waitForFunction(h0 => { const e = flipSonoAparatos.datos().estante; return e?.listo && e.horneados > h0; }, h0, { timeout: 20000 });
    }
    const giro = await datos();
    assert.deepEqual([giro.faltas, giro.materiales], [0, { wood: null, metal: null, abs: 'recorte', cloth: null }]);
    assert.deepEqual(errors, []);
    const fundas = await page.evaluate(() => [...document.querySelectorAll('#sonoPlayer [data-tecla^="lugar"]:not([hidden])')]
      .map(b => { const r = b.getBoundingClientRect(); return [r.width >= 44 && r.height >= 44, b.getAttribute('aria-label')]; }));
    assert.equal(fundas.length, 6);
    assert.ok(fundas.every(f => f[0]), 'fundas ≥ 44 px');
    assert.match(fundas[0][1], /^DISCO 01 · .+ · 2 PISTAS · TOMAR$/);
    assert.match(fundas[1][1], /^LUGAR 02 · LIBRE · ELEGIR ARCHIVOS$/);
    assert.deepEqual(await page.evaluate(() => ['funda', 'disco', 'brazo', 'palanca'].map(id => document.querySelector('[data-tecla="' + id + '"]').hidden)), [true, true, true, true]);
    // Flechas: abajo en su carril, a la derecha al otro carril.
    await tecla('lugar1').focus(); await page.keyboard.press('ArrowDown');
    assert.equal(await foco(), 'lugar2');
    await page.keyboard.press('ArrowRight');
    assert.equal(await foco(), 'lugar5');
    // Un lugar vacío elige archivos para ESE lugar; el disco nuevo llega a la funda junto al plato.
    const [nuevo] = await Promise.all([page.waitForEvent('filechooser'), tecla('lugar2').click()]);
    await nuevo.setFiles([onda(440)]);
    await page.locator('#sonoGuardar').click();
    await puerta('funda');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'PONER EN EL EJE');
    await page.keyboard.press('Escape'); await puerta('vacio');
    // Soltar: sacada de su carril y soltada sobre su franja, la funda vuelve; un toque la levanta, otro la devuelve.
    await page.locator('#sonoCintas').click(); await cajon();
    const f1 = await tecla('lugar1').boundingBox(), fx = f1.x + f1.width / 2, fy = f1.y + f1.height / 2;
    await page.mouse.move(fx, fy); await page.mouse.down();
    await page.mouse.move(fx + 80, fy + 60, { steps: 5 });
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.arrastre?.sobre === false);
    await page.mouse.move(fx, fy, { steps: 5 });
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.arrastre?.sobre === true);
    await page.mouse.up();
    await levantado(0);
    await tecla('lugar1').click(); await levantado(1);
    await tecla('lugar1').click(); await levantado(0);
    // Los tiradores cierran el cajón.
    await tecla('cierre').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().estante === null);
    await puerta('vacio');
    // Y por arrastre hasta el plato: la funda 1 soltada fuera de su carril.
    await page.locator('#sonoCintas').click(); await cajon();
    await page.mouse.move(fx, fy); await page.mouse.down();
    await page.mouse.move(fx + 260, fy + 40, { steps: 6 });
    await page.mouse.up();
    await puerta('funda');
    assert.deepEqual(errors, []);
    // ── Sesión restaurada: el tocadiscos, el disco puesto, el brazo en su surco, detenido ──
    const r = await abrir(browser, { setupContext: async c => { await ultimo(c); await c.addInitScript(() => { window.__flipSesionPrueba = true; }); } });
    const vp = r.page;
    await elegir(vp, [onda()]);
    await vp.locator('#sonoGuardar').click();
    await vp.locator('#sonoPlayer[data-puerta="funda"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="funda"]').click();
    await vp.locator('#sonoPlayer[data-puerta="eje"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="brazo"]').click();
    await vp.locator('#sonoPlayer[data-puerta="surco"][data-transporte="lista"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="palanca"]').click();
    await vp.locator('#sonoPlayer[data-transporte="marcha"]').waitFor();
    await vp.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 1.5);
    await vp.evaluate(() => flipSesion.guarda());
    await vp.reload();
    await vp.locator('#sonoPlayer[data-aparato="tocadiscos"][data-listo="si"][data-puerta="surco"][data-transporte="lista"]').waitFor({ timeout: 15000 });
    await vp.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.brazo === 'disco' && d.radio < 137 && d.detenido && d.palanca === 'arriba'; }, null, { timeout: 6000 });
    assert.deepEqual(await vp.evaluate(() => [flipShell.module(), document.querySelector('#shellModuleName').textContent,
      document.querySelector('#sonoArea').classList.contains('visible')]), ['sono', 'SONO', false]);
    assert.deepEqual(r.errors, []);
    console.log('SONO · tocadiscos: ritual, brazo ↔ tiempo, arrastre y cancelación, fin, reposo, cuatro tamaños y sesión');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
