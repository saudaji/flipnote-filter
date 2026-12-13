'use strict';
// MESA de SONO: presentación de escucha con pantalla despierta (simulada), reposo propio y reloj.
// Comprueba denegación, liberación, reposo (con el plazo acortado), ocultar/volver, retirada del sistema e
// interrupción del audio, ausencia de duplicados, cambio de minuto (reloj adelantado) y cero choques con la
// cámara (rest.js, barra, teclas). La música no se corta al entrar ni al salir.
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');
const { onda, entrar, elegir } = require('./lib/sono-local.cjs');

// Pantalla despierta y grafo de audio al alcance de la prueba.
function simulada() {
  const w = window.__wl = { modo: 'concede', pedidos: 0, activos: new Set(), soltados: 0, max: 0 };
  const fake = {
    async request(tipo) {
      w.pedidos++;
      if (tipo !== 'screen') throw new TypeError('tipo');
      if (w.modo === 'niega') throw new DOMException('ahorro de energía', 'NotAllowedError');
      const s = new EventTarget();
      s.type = 'screen'; s.released = false;
      s.release = async () => {
        if (s.released) return;
        s.released = true; w.activos.delete(s); w.soltados++;
        s.dispatchEvent(new Event('release'));
      };
      w.activos.add(s); w.max = Math.max(w.max, w.activos.size);
      return s;
    },
  };
  Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => fake });
  w.retirar = () => { for (const s of [...w.activos]) s.release(); };
  const AC = window.AudioContext;
  const crear = AC.prototype.createMediaElementSource;
  AC.prototype.createMediaElementSource = function (m) { window.__ctx = this; return crear.call(this, m); };
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
      sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 },
      setupContext: ctx => ctx.addInitScript(simulada),
    });
    await page.setViewportSize({ width: 741, height: 395 });
    const tecla = id => page.locator('#sonoPlayer [data-tecla="' + id + '"]');
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const mesa = async () => (await datos()).mesa;
    const wl = () => page.evaluate(() => ({ pedidos: __wl.pedidos, activos: __wl.activos.size, max: __wl.max }));
    const estado = s => page.locator('#sonoPlayer[data-transporte="' + s + '"]').waitFor({ timeout: 8000 });
    const puerta = s => page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor({ timeout: 8000 });
    const atributo = () => page.evaluate(() => document.body.getAttribute('data-sono-mesa'));
    const ocultar = v => page.evaluate(v => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    }, v);
    // Entrar a MESA: cambia el tamaño del lienzo; se espera el horneado nuevo con la hora en el reloj.
    const aMesa = async () => {
      const n = (await page.evaluate(() => flipSonoAparatos.datos())).horneados;
      await page.locator('#sonoMesa').click();
      await page.waitForFunction(n => { const d = flipSonoAparatos.datos(); return d.mesa?.elegida && d.ready && d.horneados > n && d.display === d.mesa.hora; }, n, { timeout: 15000 });
    };
    const hhmm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    // El reposo de cámara no se mete con MESA, ni MESA con él.
    const camara = () => page.evaluate(() => ({ resting: document.body.matches('.is-resting,.reposo-pronto'),
      velo: !!document.querySelector('#restVeil:not([hidden])'), atenuado: document.body.hasAttribute('data-sono-atenuado') }));
    await page.evaluate(() => Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: 1024 ** 3, usage: 0 }) }));

    // ── Una cinta de dos pistas en la casetera, sonando ──
    await entrar(page); await puerta('abierta');
    await page.waitForFunction(() => !!window.flipSonoMesa && !!flipSonoAparatos.datos().mesa);
    assert.equal(await atributo(), null, 'MESA no se abre sola');
    await elegir(page, [onda(), onda(550)]);
    await page.locator('#sonoTemporal').click(); await puerta('mano');
    await tecla('door').press('Enter'); await puerta('apoyada');
    await tecla('door').press('Enter'); await puerta('cerrada'); await estado('lista');
    await page.evaluate(() => {
      Object.assign(flipSonoMesa.cfg, { reposo: 60000, vuelta: 900 });
      window.__reloj = { desfase: 0 };
      flipSonoMesa.cfg.ahora = () => Date.now() + __reloj.desfase;
    });
    await tecla('play').click(); await estado('marcha');
    const t0 = (await datos()).tiempoAudio;

    // ── Entrar por la barra: sin barra, a toda la pantalla, la hora en el contador, la pantalla despierta ──
    const barra = await page.locator('#sonoMesa').boundingBox();
    assert.ok(barra.width >= 44 && barra.height >= 44 && barra.x + barra.width <= 741.01, 'la tecla MESA cabe en la barra');
    await aMesa();
    await page.waitForFunction(() => document.body.getAttribute('data-sono-mesa') === '' && flipSonoAparatos.datos().mesa.pantalla === 'activa');
    const mira = await page.evaluate(() => {
      const r = e => document.querySelector(e).getBoundingClientRect().toJSON();
      const canto = r('#sonoMesaCanto');
      const teclas = [...document.querySelectorAll('#sonoPlayer [data-tecla]')].filter(b => !b.hidden).map(b => ({ id: b.dataset.tecla, ...b.getBoundingClientRect().toJSON() }));
      return { barra: getComputedStyle(document.querySelector('#shellTop')).visibility, lienzo: r('#sonoCasete'), canto, teclas,
        archivos: !document.querySelector('#sonoArchivos').getClientRects().length, completa: !!document.fullscreenElement,
        foco: document.activeElement?.dataset?.tecla || document.activeElement?.id };
    });
    assert.equal(mira.barra, 'hidden', 'MESA es sin barra');
    assert.equal(mira.completa, false, 'sin imponer pantalla completa');
    assert.ok(mira.lienzo.x <= 0 && mira.lienzo.y <= 0 && mira.lienzo.right >= 741 && mira.lienzo.bottom >= 395, 'el material llega a los cuatro bordes: ' + JSON.stringify(mira.lienzo));
    assert.ok(mira.canto.top <= 2.01 && mira.canto.height >= 44, 'el canto, arriba, de 44 px');
    assert.ok(mira.teclas.length >= 5, 'las teclas del transporte siguen a la vista: ' + mira.teclas.map(t => t.id));
    for (const t of mira.teclas) {
      assert.ok(t.width >= 44 && t.height >= 44 && t.left >= -.01 && t.right <= 741.01 && t.bottom <= 395.01, 'tecla visible: ' + JSON.stringify(t));
      assert.ok(t.top >= mira.canto.bottom - .01, 'ninguna tecla bajo el canto: ' + t.id);
    }
    assert.ok(mira.archivos, '+ ARCHIVOS no sale en MESA');
    assert.equal(mira.foco, 'play', 'el foco va a la tecla de escucha');
    assert.deepEqual(await wl(), { pedidos: 1, activos: 1, max: 1 });
    assert.match((await datos()).display, /^\d\d:\d\d$/, 'hora y minuto, sin segundos');
    assert.deepEqual(await camara(), { resting: false, velo: false, atenuado: false });
    // La música siguió: mismo transporte, sin pausa.
    await page.waitForFunction(t => { const d = flipSonoAparatos.datos(); return d.estado === 'marcha' && d.tiempoAudio > t + .3; }, t0);

    // ── Sin duplicados: otra orden de entrada no pide otra pantalla ni otro canto ──
    await page.evaluate(() => { document.querySelector('#sonoMesa').click(); document.querySelector('#sonoMesa').click(); });
    await page.waitForTimeout(300);
    assert.equal((await wl()).activos, 1);
    assert.equal(await page.evaluate(() => document.querySelectorAll('#sonoMesaCanto, #sonoMesaVelo').length), 2);

    // ── Pulsar el reloj: una vuelta al tiempo de la pista y regresa a la hora ──
    await tecla('counter').click();
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.display !== d.mesa.hora; });
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.display === d.mesa.hora; }, null, { timeout: 4000 });

    // ── Ocultar: suelta la pantalla y no dibuja; al volver la pide otra vez (sigue elegida) ──
    await ocultar(true);
    await page.waitForFunction(() => __wl.activos.size === 0);
    const c0 = (await datos()).cuadros;
    await page.waitForTimeout(700);
    const oculta = await datos();
    assert.equal(oculta.cuadros, c0, 'con la pestaña oculta no se dibuja');
    assert.equal(oculta.mesa.temporizadores, 0, 'oculta: sin reloj de minuto ni de reposo');
    assert.equal(oculta.estado, 'marcha', 'oculta sigue sonando');
    await ocultar(false);
    await page.waitForFunction(() => __wl.activos.size === 1 && flipSonoAparatos.datos().mesa.pantalla === 'activa');
    assert.equal((await wl()).pedidos, 2);

    // ── El sistema la retira con la pestaña visible: lo dice el canto y un toque la pide de nuevo ──
    await page.evaluate(() => __wl.retirar());
    await page.locator('#sonoMesaPantalla').waitFor();
    assert.equal((await mesa()).pantalla, 'retirada');
    assert.match(await page.locator('#sonoMesaPantalla').innerText(), /PANTALLA/);
    await page.locator('#sonoMesaPantalla').click();
    await page.waitForFunction(() => __wl.activos.size === 1 && flipSonoAparatos.datos().mesa.pantalla === 'activa');
    assert.equal(await page.locator('#sonoMesaPantalla').isVisible(), false);
    assert.equal((await wl()).pedidos, 3);

    // ── Interrupción del audio: el transporte pausa; MESA, el reloj y la pantalla siguen ──
    await page.evaluate(() => __ctx.suspend());
    await estado('pausa');
    const interrumpida = await datos();
    assert.equal(interrumpida.mesa.elegida, true);
    assert.equal(interrumpida.display, interrumpida.mesa.hora);
    assert.equal((await wl()).activos, 1);

    // ── Reposo propio (15 min, aquí 1,5 s): atenúa también en pausa; el reloj queda con luz; un toque la
    //    devuelve SIN pulsar lo de abajo (cae sobre REPRODUCIR y no reproduce) ──
    await page.evaluate(() => { flipSonoMesa.cfg.reposo = 1500; });
    await ocultar(true); await ocultar(false);   // (el plazo se vuelve a medir al volver)
    await page.waitForFunction(() => document.body.getAttribute('data-sono-mesa') === 'atenuada', null, { timeout: 5000 });
    const dim = await page.evaluate(() => {
      const h = document.querySelector('#sonoMesaVelo i').getBoundingClientRect(), c = document.querySelector('[data-tecla="counter"]').getBoundingClientRect();
      return { velo: !!document.querySelector('#sonoMesaVelo').getClientRects().length, cubre: h.left <= c.left && h.right >= c.right && h.top <= c.top && h.bottom >= c.bottom,
        estado: flipSonoAparatos.datos().estado, wl: __wl.activos.size };
    });
    assert.deepEqual(dim, { velo: true, cubre: true, estado: 'pausa', wl: 1 }, 'atenuada en pausa, con el reloj descubierto y la pantalla pedida');
    const tq = await tecla('play').boundingBox();
    await page.mouse.click(tq.x + tq.width / 2, tq.y + tq.height / 2);
    await page.waitForFunction(() => document.body.getAttribute('data-sono-mesa') === '');
    await page.waitForTimeout(500);
    assert.equal((await datos()).estado, 'pausa', 'el toque que devuelve la luz no reproduce');
    // Con el teclado: la primera tecla sólo devuelve la luz.
    await page.waitForFunction(() => document.body.getAttribute('data-sono-mesa') === 'atenuada', null, { timeout: 5000 });
    await tecla('play').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.body.getAttribute('data-sono-mesa') === '');
    await page.waitForTimeout(300);
    assert.equal((await datos()).estado, 'pausa', 'la tecla que devuelve la luz no reproduce');
    // Atenuada y sonando: el reloj sigue y la música también.
    await tecla('play').click(); await estado('marcha');
    await page.waitForFunction(() => document.body.getAttribute('data-sono-mesa') === 'atenuada', null, { timeout: 5000 });
    const t1 = (await datos()).tiempoAudio;
    await page.waitForFunction(t => flipSonoAparatos.datos().tiempoAudio > t + .3, t1);
    await page.mouse.click(5, 200);
    await page.waitForFunction(() => document.body.getAttribute('data-sono-mesa') === '');
    await page.evaluate(() => { flipSonoMesa.cfg.reposo = 60000; });

    // ── Cambio de minuto: las cifras cambian y el conjunto se corre 1 o 2 px (reloj adelantado a :59,4) ──
    await page.evaluate(() => { const ahora = Date.now(); __reloj.desfase = Math.ceil(ahora / 60000) * 60000 - 600 - ahora; });
    await ocultar(true); await ocultar(false);   // (el reloj de minuto se vuelve a medir al volver)
    const antes = await page.evaluate(() => ({ ...flipSonoAparatos.datos(), t: flipSonoMesa.cfg.ahora(), mover: getComputedStyle(document.querySelector('#sonoPlayer')).transform }));
    assert.equal(antes.display, hhmm(antes.t));
    await page.waitForFunction(h => flipSonoAparatos.datos().display !== h, antes.display, { timeout: 3000 });
    const despues = await page.evaluate(() => ({ ...flipSonoAparatos.datos(), t: flipSonoMesa.cfg.ahora(), mover: getComputedStyle(document.querySelector('#sonoPlayer')).transform }));
    assert.equal(despues.display, hhmm(despues.t), 'la hora nueva');
    const [ax, ay] = antes.mesa.desplazamiento, [bx, by] = despues.mesa.desplazamiento;
    const paso = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    assert.ok(paso >= 1 && paso <= 2 && Math.max(Math.abs(bx), Math.abs(by)) <= 2, 'corre 1–2 px: ' + [ax, ay, bx, by]);
    assert.equal(despues.mover, 'matrix(1, 0, 0, 1, ' + bx + ', ' + by + ')');
    await page.evaluate(() => { __reloj.desfase = 0; });

    // ── Salir por el canto: vuelve la barra, se suelta la pantalla, la música sigue ──
    const s0 = (await datos()).tiempoAudio;
    await page.locator('#sonoMesaCanto').click();
    await page.waitForFunction(() => !document.body.hasAttribute('data-sono-mesa'));
    let fuera = await page.evaluate(() => ({ barra: getComputedStyle(document.querySelector('#shellTop')).visibility,
      mover: getComputedStyle(document.querySelector('#sonoPlayer')).transform, restos: document.querySelectorAll('#sonoMesaCanto,#sonoMesaVelo,#sonoMesaPantalla').length,
      foco: document.activeElement?.id, timers: flipSonoAparatos.datos().mesa.temporizadores, estado: flipSonoAparatos.datos().estado }));
    assert.deepEqual(fuera, { barra: 'visible', mover: 'none', restos: 0, foco: 'sonoMesa', timers: 0, estado: 'marcha' });
    assert.equal((await wl()).activos, 0, 'al salir se suelta');
    await page.waitForFunction(t => flipSonoAparatos.datos().tiempoAudio > t + .2, s0);
    // Fuera de MESA, ocultar y volver no pide la pantalla.
    const p0 = (await wl()).pedidos;
    await ocultar(true); await ocultar(false);
    await page.waitForTimeout(300);
    assert.equal((await wl()).pedidos, p0, 'no se pide fuera de MESA');

    // ── Salir con Escape (Atrás): primero MESA, no el lanzador ──
    await page.locator('#sonoMesa').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().mesa.pantalla === 'activa');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.body.hasAttribute('data-sono-mesa'));
    assert.equal(await page.evaluate(() => document.querySelector('#shellLauncher').classList.contains('is-open')), false);
    assert.equal((await wl()).activos, 0);

    // ── Abrir el estante desde MESA la deja (sin barra ni estante) ──
    await page.locator('#sonoMesa').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().mesa.pantalla === 'activa');
    await tecla('door').click();
    // (la casetera dibuja su caja dentro del lienzo; ya no es el diálogo)
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.listo, null, { timeout: 15000 });
    assert.equal(await page.locator('#sonoEstante').evaluate(d => d.open), false);
    assert.equal(await atributo(), null);
    assert.equal((await wl()).activos, 0);
    // Salir de MESA cambia la geometría mientras la caja se hornea: ningún dibujo se quedó sin su material.
    const caja = await datos();
    assert.deepEqual([caja.faltas, caja.materiales.abs, caja.estado], [0, 'recorte', 'marcha']);
    assert.deepEqual(errors, []);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !flipSonoAparatos.datos().estante);

    // ── Denegación: se acepta el apagado, sin aviso ni reintentos; MESA sigue con su reloj ──
    await page.evaluate(() => { __wl.modo = 'niega'; });
    const p1 = (await wl()).pedidos;
    await aMesa();
    await page.waitForFunction(() => flipSonoAparatos.datos().mesa.pantalla === 'negada');
    await page.waitForTimeout(900);
    const negada = await datos();
    assert.equal((await wl()).pedidos, p1 + 1, 'una sola solicitud');
    assert.equal(await page.locator('#sonoMesaPantalla').isVisible(), false, 'sin aviso de reintento al negarla');
    assert.equal(negada.display, negada.mesa.hora);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { __wl.modo = 'concede'; });

    // ── Diez entradas y salidas seguidas: nunca dos pantallas pedidas a la vez, ni restos ──
    for (let i = 0; i < 10; i++) {
      await page.locator('#sonoMesa').click();
      await page.waitForFunction(() => flipSonoAparatos.datos().mesa.elegida);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !flipSonoAparatos.datos().mesa.elegida);
    }
    await page.waitForTimeout(200);
    assert.deepEqual(await page.evaluate(() => ({ max: __wl.max, activos: __wl.activos.size, vivos: flipSonoMesa.vivos().instancias })), { max: 1, activos: 0, vivos: 1 });

    // ── Otro aparato (tocadiscos, la cinta va de préstamo): su reloj da la hora en MESA ──
    await page.evaluate(() => flipSonoAparatos.cambiar('tocadiscos'));
    await page.locator('#sonoPlayer[data-aparato="tocadiscos"][data-listo="si"]').waitFor({ timeout: 15000 });
    await aMesa();
    assert.equal((await datos()).estado, 'marcha', 'cambiar de aparato y entrar a MESA no corta la música');
    // Abrir el estante desde MESA en el tocadiscos (la funda abre su cajón dibujado): MESA sale, el cajón queda listo
    // sin que ningún dibujo se quede sin material, la música sigue; Escape lo cierra y se vuelve a MESA.
    await tecla('funda').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.listo, null, { timeout: 15000 });
    assert.equal(await page.locator('#sonoEstante').evaluate(d => d.open), false);
    assert.equal(await atributo(), null);
    assert.equal((await wl()).activos, 0);
    const cajon = await datos();
    assert.deepEqual([cajon.faltas, cajon.materiales.abs, cajon.estado], [0, 'recorte', 'marcha']);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !flipSonoAparatos.datos().estante);
    await aMesa();

    // ── Salir de SONO desde MESA: la cámara vuelve sin restos de MESA ──
    await page.evaluate(() => flipShell.goModule('cam'));
    await page.waitForFunction(() => document.getElementById('cameraGate').hidden && vid.videoWidth > 0, null, { timeout: 15000 });
    const cam = await page.evaluate(() => ({ mesa: document.body.hasAttribute('data-sono-mesa'), restos: document.querySelectorAll('#sonoPlayer,#sonoMesa,#sonoMesaCanto,#sonoMesaVelo').length,
      barra: getComputedStyle(document.querySelector('#shellTop')).visibility, vivos: flipSonoMesa.vivos(), wl: __wl.activos.size,
      stream: !!(typeof stream !== 'undefined' && stream) }));
    assert.deepEqual(cam, { mesa: false, restos: 0, barra: 'visible', vivos: { instancias: 0, temporizadores: 0, bloqueos: 0, acciones: 0 }, wl: 0, stream: true });
    assert.deepEqual(await camara(), { resting: false, velo: false, atenuado: false });
    // Escape en la cámara ya no pasa por MESA.
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.body.hasAttribute('data-sono-mesa')), false);
    assert.deepEqual(errors, []);
    console.log('✓ SONO · MESA: entrada, reloj, pantalla despierta (denegada, retirada, oculta), reposo, minuto, salida y cámara');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
