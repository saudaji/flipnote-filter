// SONO · Muesca: el estante es la guía de seis fichas (sin diálogo): «+ ARCHIVOS» sobre el primer lugar vacío, se
// elige ahí por toque, por flechas y por arrastre; ritual completo (tomar → la mordida sobre la guía → deslizar
// hasta el retén → tecla central; empujar para soltar) por toque, arrastre y teclado; la pantalla con hora, pista,
// tiempo y doce columnas movidas por la música real (un tono enciende su banda y el silencio grabado la apaga);
// anterior, siguiente y mantener para buscar; el aro gira el volumen (arrastre circular y teclado); reposo a
// oscuras sin cuadros periódicos; teclas ≥ 44 px sin encimarse en cuatro tamaños, guía abajo en vertical; al
// cambiar de aparato suelta sus lienzos; la sesión restaurada vuelve con la ficha asentada y a oscuras.
'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda } = require('./lib/sono-local.cjs');

const ultimo = c => c.addInitScript(() => { try { localStorage.setItem('flip.sono.aparato', 'muesca'); } catch (_) {} });

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await abrir(browser, { setupContext: ultimo });
    const tecla = id => page.locator('#sonoPlayer [data-tecla="' + id + '"]');
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const puerta = s => page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor({ timeout: 8000 });
    const estado = s => page.locator('#sonoPlayer[data-transporte="' + s + '"]').waitFor({ timeout: 8000 });
    const quieta = s => page.waitForFunction(s => flipSonoAparatos.datos().ranura === s, s, { timeout: 6000 });
    const foco = () => page.evaluate(() => document.activeElement?.dataset.tecla || document.activeElement?.id);
    // Punto CSS de unas coordenadas del lector (las de la lámina).
    const punto = ([x, y]) => page.evaluate(([x, y]) => {
      const d = flipSonoAparatos.datos(), r = document.querySelector('#sonoMuesca').getBoundingClientRect();
      const [l, t, k] = d.marco, [dx, dy, s] = d.maquina;
      return [r.left + l + (dx + x * s) * k, r.top + t + (dy + y * s) * k];
    }, [x, y]);
    const lugar = async n => (await datos()).lugares[n];
    async function guardar(archivos, abrirSelector) {
      const [selector] = await Promise.all([page.waitForEvent('filechooser'), abrirSelector()]);
      await selector.setFiles(archivos);
      await page.locator('#sonoGuardar').waitFor({ timeout: 15000 });
      await page.locator('#sonoGuardar').click();
    }
    assert.equal((await datos()).aparato, 'muesca', 'SONO abre el último aparato');
    await puerta('libre');
    await page.waitForFunction(() => flipSonoAparatos.datos().fichasListas);
    assert.deepEqual(await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name)
      .filter(n => /sono-(casete|tocadiscos|muesca)\.js/.test(n)).map(n => n.split('/').pop())), ['sono-muesca.js']);
    assert.equal(await foco(), 'sonoArchivos');
    // ── El estante es la guía: seis fichas, «+ ARCHIVOS» sobre la etiqueta del primer lugar vacío ──
    assert.deepEqual((await datos()).abanico, [1, 2, 3, 4, 5, 6]);
    const sobre = await page.evaluate(() => {
      const a = document.querySelector('#sonoArchivos').getBoundingClientRect(), g = document.querySelector('[data-tecla="guia"]').getBoundingClientRect();
      const [x, y] = flipSonoAparatos.datos().lugares[1];
      return { dentro: a.left >= g.left && a.right <= g.right && a.top >= g.top && a.bottom <= g.bottom, ficha: Math.hypot(a.x + a.width / 2 - x, a.y + a.height / 2 - y) < 2 };
    });
    assert.deepEqual(sobre, { dentro: true, ficha: true }, '«+ ARCHIVOS» sobre la ficha 01');
    assert.equal(await page.locator('#sonoEstante').evaluate(d => d.open), false);
    // ── Dos pistas en la ficha 01: queda con la mordida sobre la guía de la ranura ──
    await guardar([onda(), onda(550)], () => page.locator('#sonoArchivos').click());
    await puerta('guia'); await quieta('guia');
    assert.equal(await foco(), 'ficha');
    assert.equal(await tecla('ficha').getAttribute('aria-label'), 'DESLIZAR LA FICHA EN LA RANURA');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'DESLIZAR FICHA');
    assert.deepEqual((await datos()).abanico, [2, 3, 4, 5, 6], 'la tomada deja la guía');
    // Escape la devuelve a la guía; se vuelve a tomar en la guía misma por teclado (sin diálogo).
    await page.keyboard.press('Escape');
    await puerta('libre');
    assert.deepEqual((await datos()).abanico, [1, 2, 3, 4, 5, 6]);
    await tecla('guia').focus();
    await page.keyboard.press('End');
    assert.equal((await datos()).cursor, 6);
    assert.match(await tecla('guia').getAttribute('aria-label'), /^FICHAS · 06 · VACÍA/);
    await page.keyboard.press('Home');
    assert.equal((await datos()).elegida, 1, 'la elegida levanta su lomo');
    assert.match(await tecla('guia').getAttribute('aria-label'), /^FICHAS · 01 · TONO-330 · 2 PISTAS/);
    await page.keyboard.press('Enter');
    await puerta('guia');
    assert.equal(await page.locator('#sonoEstante').evaluate(d => d.open), false, 'el estante no es un diálogo');
    // Deslizar por teclado: asienta, suena el retén, la tecla central toma el foco.
    assert.equal(await foco(), 'ficha');
    await page.keyboard.press('Enter');
    await puerta('reten'); await estado('lista'); await quieta('asentada');
    assert.equal(await foco(), 'play');
    // Empujar el lomo la suelta; un toque la vuelve a asentar.
    await tecla('ficha').click();
    await puerta('guia'); await quieta('guia');
    assert.equal((await datos()).estado, 'vacia');
    await tecla('ficha').click();
    await puerta('reten'); await estado('lista'); await quieta('asentada');
    // Arrastre: desde la guía hacia abajo hasta el retén.
    await tecla('ficha').click(); await puerta('guia'); await quieta('guia');
    let [x, y] = await punto([370, 40]);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x, y + 30, { steps: 6 });
    await page.waitForFunction(() => flipSonoAparatos.datos().ranura === 'arrastre');
    await page.mouse.move(x, y + 55, { steps: 4 });
    await page.mouse.up();
    await puerta('reten'); await estado('lista'); await quieta('asentada');
    // ── Música real: el tono de 330 Hz enciende su banda; el silencio grabado (6–12 s) la apaga ──
    await page.keyboard.press('Tab');
    await tecla('play').click();
    await estado('marcha');
    await page.waitForFunction(() => { const b = flipSonoAparatos.datos().barras; return b[4] > .4 && b.indexOf(Math.max(...b)) === 4; }, null, { timeout: 6000 });
    assert.equal(await tecla('play').getAttribute('aria-pressed'), 'true');
    await tecla('next').focus(); await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 7 && flipSonoAparatos.datos().estado === 'marcha');
    await page.waitForFunction(() => flipSonoAparatos.datos().barras.every(b => b === 0), null, { timeout: 4000 });
    const t0 = (await datos()).cuadros;
    await page.waitForTimeout(400);
    assert.ok((await datos()).cuadros > t0 + 5, 'sonando se pinta por cuadro aunque el medidor esté en silencio');
    // ── Siguiente: la segunda pista (550 Hz) enciende la banda de al lado y sigue sonando ──
    await tecla('next').click();
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.indice === 1 && d.estado === 'marcha'; }, null, { timeout: 8000 });
    await page.waitForFunction(() => { const b = flipSonoAparatos.datos().barras; return b.indexOf(Math.max(...b)) === 5 && b[5] > .4; }, null, { timeout: 6000 });
    // Mantener SIGUIENTE busca dentro de la pista; soltar confirma.
    const antes = (await datos()).tiempoAudio;
    const kn = await tecla('next').boundingBox();
    await page.mouse.move(kn.x + kn.width / 2, kn.y + kn.height / 2); await page.mouse.down();
    await page.waitForTimeout(500);
    await page.mouse.up();
    await page.waitForFunction(a => flipSonoAparatos.datos().tiempoAudio > a + 5 && flipSonoAparatos.datos().indice === 1, antes, { timeout: 5000 });
    // Anterior con más de 3 s vuelve al principio de la pista; otra vez, a la pista anterior.
    await tecla('prev').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio < 2 && flipSonoAparatos.datos().indice === 1);
    await tecla('prev').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 0 && flipSonoAparatos.datos().estado === 'marcha', null, { timeout: 8000 });
    // ── El aro es el volumen: flechas y giro con el dedo (sentido del reloj sube) ──
    await tecla('volume').focus();
    const v0 = (await datos()).volumen;
    await page.keyboard.press('ArrowDown');
    assert.ok(Math.abs((await datos()).volumen - (v0 - .05)) < .001);
    await page.keyboard.press('Home');
    assert.equal((await datos()).volumen, 0);
    const [cx, cy] = await punto([585, 204]);
    const r = (await punto([585 + 90, 204]))[0] - cx;
    const enAro = a => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    await page.mouse.move(...enAro(-1.2)); await page.mouse.down();
    for (let i = 1; i <= 15; i++) await page.mouse.move(...enAro(-1.2 + i * .1));
    await page.mouse.up();
    const v1 = (await datos()).volumen;
    assert.ok(Math.abs(v1 - 1.5 / (1.5 * Math.PI)) < .03, 'giro de 1,5 rad en el sentido del reloj → ' + v1);
    await page.waitForFunction(v => Math.abs(flipSonoAparatos.datos().angulo - (v - .5) * 1.5 * Math.PI) < 1e-6, v1);
    // ── Pausa, y mantener la tecla central para parar: reposo a oscuras sin cuadros periódicos ──
    await tecla('play').click(); await estado('pausa');
    const kp = await tecla('play').boundingBox();
    await page.mouse.move(kp.x + kp.width / 2, kp.y + kp.height / 2); await page.mouse.down();
    await page.waitForTimeout(800);
    await page.mouse.up();
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.noche && d.detenido && d.estado === 'lista' && /^\d\d:\d\d$/.test(d.display); }, null, { timeout: 6000 });
    await page.waitForTimeout(500);
    const c0 = (await datos()).cuadros;
    await page.waitForTimeout(1200);
    assert.equal((await datos()).cuadros, c0, 'en reposo no se dibuja por cuadro');
    // Tocar la pantalla la despierta sin reproducir; Fin en la tecla central vuelve a pararla.
    await tecla('counter').click();
    await page.waitForFunction(() => !flipSonoAparatos.datos().noche && flipSonoAparatos.datos().estado === 'lista');
    await tecla('play').focus(); await page.keyboard.press('End');
    await page.waitForFunction(() => flipSonoAparatos.datos().noche);
    await page.evaluate(() => document.body.setAttribute('data-sono-atenuado', ''));
    await page.waitForFunction(() => flipSonoAparatos.datos().apagado);
    await page.evaluate(() => document.body.removeAttribute('data-sono-atenuado'));
    // ── Un lugar vacío de la guía elige archivos para ESE lugar, sin abrir el estante ──
    const [x3, y3] = await lugar(3);
    const [sel3] = await Promise.all([page.waitForEvent('filechooser'), page.mouse.click(x3, y3)]);
    await sel3.setFiles([onda(440)]);
    await page.locator('#sonoGuardar').click();
    await puerta('guia');
    assert.deepEqual(await page.evaluate(async () => (await flipSonoEstante.de('muesca').lista()).map(c => c?.lugar || 0)), [1, 0, 3, 0, 0, 0]);
    assert.equal((await datos()).abanico.join(), '1,2,4,5,6', 'la 03 en la mano, la 01 de vuelta en la guía');
    // ── Arrastre desde la guía hasta la ranura: toma y asienta ──
    await page.waitForFunction(() => flipSonoAparatos.datos().lugares[1]);
    const [x1, y1] = await lugar(1);
    const [rx, ry] = await punto([370, 70]);
    await page.mouse.move(x1, y1); await page.mouse.down();
    await page.mouse.move(x1 + 20, y1 - 10, { steps: 4 });
    await page.mouse.move(rx, ry, { steps: 10 });
    await page.mouse.up();
    await puerta('reten'); await estado('lista');
    assert.equal(await page.evaluate(() => document.querySelector('#sonoCintas').getAttribute('aria-label')), 'FICHAS · tono-330 · 1 DE 2');
    await quieta('asentada');
    // ── Teclas visibles, ≥ 44 px, sin encimarse, en cuatro tamaños; vertical con la guía abajo ──
    const visibles = () => page.evaluate(() => {
      const elementos = [...document.querySelectorAll('#sonoPlayer [data-tecla], #sonoNav button, #sonoAparato, #shellModule')];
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
      const g = document.querySelector('[data-tecla="guia"]').getBoundingClientRect(), p = document.querySelector('[data-tecla="play"]').getBoundingClientRect();
      return { n: elementos.length, mal, guiaAbajo: g.top >= p.bottom - .01, guiaIzquierda: g.right <= p.left + .01 };
    });
    for (const [width, height] of [[741, 395], [1280, 800], [395, 741], [360, 640]]) {
      const n = (await datos()).horneados;
      await page.setViewportSize({ width, height });
      await page.waitForFunction(n => { const d = flipSonoAparatos.datos(); return d.ready && d.horneados > n; }, n, { timeout: 20000 });
      const v = await visibles();
      assert.deepEqual([v.n, v.mal], [13, []], width + 'x' + height + ' ' + JSON.stringify(v.mal));
      assert.equal(v.guiaAbajo, width < height, 'en vertical la guía va bajo el lector: ' + width + 'x' + height);
      assert.equal(v.guiaIzquierda, width > height, 'en horizontal la guía va a la izquierda: ' + width + 'x' + height);
    }
    await page.setViewportSize({ width: 741, height: 395 });
    await page.waitForFunction(() => flipSonoAparatos.datos().ready);
    // ── Fin del soporte: a oscuras con la hora, sin regreso automático ──
    await tecla('next').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 1);
    await tecla('play').click(); await estado('marcha');
    await tecla('next').focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 20);
    await estado('fin');
    await page.waitForFunction(() => flipSonoAparatos.datos().noche);
    assert.deepEqual(errors, []);
    // ── Cambiar de aparato suelta sus lienzos y sus teclas; volver lo trae con la ficha puesta ──
    await page.evaluate(() => { window.__lienzo = document.querySelector('#sonoMuesca'); });
    await page.locator('#sonoAparato').click();
    await page.locator('#sonoEstante [data-aparato="casetera"]').click();
    await page.locator('#sonoPlayer[data-aparato="casetera"][data-listo="si"]').waitFor({ timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => [__lienzo.width, __lienzo.height, __lienzo.isConnected,
      document.querySelectorAll('#sonoPlayer [data-tecla="guia"]').length, [...document.querySelectorAll('script[data-sono-aparato]')].map(s => s.dataset.sonoAparato)]),
      [0, 0, false, 0, ['casetera']]);
    await page.locator('#sonoAparato').click();
    await page.locator('#sonoEstante [data-aparato="muesca"]').click();
    await page.locator('#sonoPlayer[data-aparato="muesca"][data-listo="si"][data-puerta="reten"]').waitFor({ timeout: 20000 });
    assert.deepEqual(errors, []);
    // ── Sesión restaurada: la Muesca, la ficha asentada, a oscuras con la hora ──
    const s = await abrir(browser, { setupContext: async c => { await ultimo(c); await c.addInitScript(() => { window.__flipSesionPrueba = true; }); } });
    const vp = s.page;
    const [selv] = await Promise.all([vp.waitForEvent('filechooser'), vp.locator('#sonoArchivos').click()]);
    await selv.setFiles([onda()]);
    await vp.locator('#sonoGuardar').click();
    await vp.locator('#sonoPlayer[data-puerta="guia"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="ficha"]').click();
    await vp.locator('#sonoPlayer[data-puerta="reten"][data-transporte="lista"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="play"]').click();
    await vp.locator('#sonoPlayer[data-transporte="marcha"]').waitFor();
    await vp.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 1.5);
    await vp.evaluate(() => flipSesion.guarda());
    await vp.reload();
    await vp.locator('#sonoPlayer[data-aparato="muesca"][data-listo="si"][data-puerta="reten"][data-transporte="lista"]').waitFor({ timeout: 15000 });
    await vp.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.ranura === 'asentada' && d.detenido && d.noche && d.tiempoAudio > 1; }, null, { timeout: 6000 });
    assert.deepEqual(await vp.evaluate(() => [flipShell.module(), document.querySelector('#shellModuleName').textContent]), ['sono', 'SONO']);
    assert.deepEqual(s.errors, []);
    console.log('SONO · Muesca: guía sin diálogo, ritual por toque, arrastre y teclado, medidor real, aro, reposo, cuatro tamaños, cambio y sesión');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
