'use strict';
// Mandos de pantalla bloqueada (Media Session) de SONO, con la sesión de medios simulada: acciones admitidas y
// rechazadas, las mismas órdenes que el aparato, estado y posición sólo confirmados (siempre finitos),
// título de la persona sin carátula, y nada registrado al expulsar, al salir ni con el soporte vacío.
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');
const { onda, entrar, elegir } = require('./lib/sono-local.cjs');

function simulada() {
  const m = window.__ms = { admite: null, manejadores: {}, llamadas: [], posiciones: [], invalidas: [], metadata: null, estado: 'none' };
  const fake = {
    setActionHandler(accion, fn) {
      // Con qué duración se registra cada una (la búsqueda absoluta sólo con duración válida).
      m.llamadas.push([accion, !!fn, window.flipSonoAparatos?.datos()?.duracion ?? null]);
      if (m.admite && !m.admite.includes(accion)) throw new TypeError('acción no admitida: ' + accion);
      if (fn) m.manejadores[accion] = fn; else delete m.manejadores[accion];
    },
    setPositionState(p) {
      if (p === undefined) { m.posiciones.push(null); return; }
      const rate = p.playbackRate ?? 1;
      if (!(Number.isFinite(p.duration) && p.duration > 0 && Number.isFinite(p.position) && p.position >= 0 &&
            p.position <= p.duration && Number.isFinite(rate) && rate !== 0)) { m.invalidas.push(p); throw new TypeError('posición'); }
      m.posiciones.push({ ...p });
    },
    get metadata() { return m.metadata; }, set metadata(v) { m.metadata = v; },
    get playbackState() { return m.estado; }, set playbackState(v) { m.estado = v; },
  };
  Object.defineProperty(Navigator.prototype, 'mediaSession', { configurable: true, get: () => fake });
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
    const estado = s => page.locator('#sonoPlayer[data-transporte="' + s + '"]').waitFor({ timeout: 8000 });
    const puerta = s => page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor({ timeout: 8000 });
    const ms = () => page.evaluate(() => ({ acciones: Object.keys(__ms.manejadores).sort(), estado: __ms.estado,
      meta: __ms.metadata && { title: __ms.metadata.title, artist: __ms.metadata.artist, album: __ms.metadata.album, artwork: [...(__ms.metadata.artwork || [])] },
      invalidas: __ms.invalidas.length, ultima: __ms.posiciones[__ms.posiciones.length - 1] }));
    const accion = (a, d = {}) => page.evaluate(([a, d]) => __ms.manejadores[a]({ action: a, ...d }), [a, d]);
    const tiempoCerca = (t, tol = .6) => page.waitForFunction(([t, tol]) => Math.abs(flipSonoAparatos.datos().tiempoAudio - t) < tol, [t, tol], { timeout: 6000 });
    async function cinta() {
      await elegir(page, [onda(), onda(550)]);
      await page.locator('#sonoTemporal').click(); await puerta('mano');
      await tecla('door').press('Enter'); await puerta('apoyada');
      await tecla('door').press('Enter'); await puerta('cerrada'); await estado('lista');
    }
    await page.evaluate(() => Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: 1024 ** 3, usage: 0 }) }));

    // ── Primera sesión: el navegador no admite la búsqueda absoluta ──
    await page.evaluate(() => { __ms.admite = ['play', 'pause', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward']; });
    await entrar(page); await puerta('abierta');
    await page.waitForFunction(() => !!flipSonoAparatos.datos().mesa);
    assert.deepEqual((await ms()).acciones, [], 'sin soporte, ningún mando');
    await cinta();
    await page.waitForFunction(() => Object.keys(__ms.manejadores).length === 5);
    let s = await ms();
    assert.deepEqual(s.acciones, ['nexttrack', 'pause', 'play', 'seekbackward', 'seekforward'], 'en la primera pista no hay anterior');
    assert.deepEqual((await datos()).mesa.rechazadas, ['seekto'], 'la que no admite se omite');
    assert.deepEqual(s.meta, { title: 'tono-330', artist: 'tono-330', album: 'tono-330', artwork: [] }, 'el título de la persona, sin carátula');
    assert.equal(s.estado, 'paused');
    // Reproducir desde la pantalla bloqueada: el mismo transporte y las mismas teclas.
    await accion('play'); await estado('marcha');
    await page.waitForFunction(() => __ms.estado === 'playing');
    assert.equal(await tecla('play').getAttribute('aria-pressed'), 'true');
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 1.2);
    // Avance por el desplazamiento pedido; retroceso sin desplazamiento: 10 s.
    const a0 = (await datos()).tiempoAudio;
    await accion('seekforward', { seekOffset: 5 });
    await tiempoCerca(a0 + 5);
    const a1 = (await datos()).tiempoAudio;
    await accion('seekbackward');
    await tiempoCerca(Math.max(0, a1 - 10));
    await accion('seekforward', { seekOffset: 9 });
    const a2 = (await datos()).tiempoAudio;
    await accion('seekbackward', { seekOffset: 3 });
    await tiempoCerca(a2 - 3);
    await accion('pause'); await estado('pausa');
    await page.waitForFunction(() => __ms.estado === 'paused');
    s = await ms();
    assert.ok(Math.abs(s.ultima.position - (await datos()).tiempoAudio) < .3 && s.ultima.duration === 24, 'posición confirmada en pausa: ' + JSON.stringify(s.ultima));
    // Siguiente y anterior, dentro del soporte (sin pasar a otro).
    await accion('nexttrack');
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 1 && __ms.manejadores.previoustrack && !__ms.manejadores.nexttrack);
    assert.equal((await ms()).meta.title, 'tono-550');
    await page.waitForFunction(() => ['lista','pausa'].includes(flipSonoAparatos.datos().estado));
    await accion('previoustrack');
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 0 && !__ms.manejadores.previoustrack && __ms.manejadores.nexttrack);
    assert.equal((await datos()).estado === 'marcha', false, 'cambiar de pista en pausa no reproduce');
    // En MESA los mismos mandos (MESA no es dueña del audio).
    await page.locator('#sonoMesa').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().mesa.elegida);
    await accion('play'); await estado('marcha');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !flipSonoAparatos.datos().mesa.elegida);
    assert.equal((await datos()).estado, 'marcha', 'salir de MESA no corta la música');
    // Cambiar de aparato: el mismo dueño del audio, los mismos mandos.
    const antes = (await ms()).acciones;
    await page.evaluate(() => flipSonoAparatos.cambiar('tocadiscos'));
    await page.locator('#sonoPlayer[data-aparato="tocadiscos"][data-listo="si"]').waitFor({ timeout: 15000 });
    assert.deepEqual((await ms()).acciones, antes);
    assert.equal((await datos()).estado, 'marcha');
    await page.evaluate(() => flipSonoAparatos.cambiar('casetera'));
    await page.locator('#sonoPlayer[data-aparato="casetera"][data-listo="si"]').waitFor({ timeout: 15000 });
    // Expulsar retira todo.
    await tecla('eject').click();
    await page.waitForFunction(() => Object.keys(__ms.manejadores).length === 0);
    s = await ms();
    assert.deepEqual([s.acciones, s.estado, s.meta, s.ultima], [[], 'none', null, null], 'al expulsar no queda nada');
    await page.locator('#sonoVolver').click().catch(() => {});

    // ── Segunda sesión (otra entrada a SONO): ahora con búsqueda absoluta, sólo con duración válida ──
    await page.evaluate(() => { __ms.admite = null; __ms.llamadas.length = 0; });
    await page.evaluate(() => flipShell.goModule('cam'));
    await page.waitForFunction(() => !document.querySelector('#sonoPlayer'));
    await entrar(page);
    await cinta();
    await page.waitForFunction(() => !!__ms.manejadores.seekto);
    const registros = await page.evaluate(() => __ms.llamadas.filter(([a, si]) => a === 'seekto' && si).map(l => l[2]));
    assert.ok(registros.length >= 1 && registros.every(d => d > 0), 'la búsqueda absoluta sólo con duración válida: ' + registros);
    await accion('seekto', { seekTime: 3 }); await tiempoCerca(3, .3);
    await accion('seekto', { seekTime: NaN }); await page.waitForTimeout(200); await tiempoCerca(3, .3);
    await accion('seekto', { seekTime: 999 });
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 23);
    await accion('play'); await estado('marcha');
    // Salir de SONO (cambiar de dueño o terminar): nada queda registrado.
    await page.evaluate(() => flipShell.goModule('cam'));
    await page.waitForFunction(() => !document.querySelector('#sonoPlayer'));
    s = await ms();
    assert.deepEqual([s.acciones, s.estado, s.meta], [[], 'none', null], 'al salir no queda nada');
    assert.deepEqual(await page.evaluate(() => flipSonoMesa.vivos()), { instancias: 0, temporizadores: 0, bloqueos: 0, acciones: 0 });
    // Ni una posición no finita en toda la prueba (la simulada las rechaza y las cuenta).
    assert.equal(s.invalidas, 0, 'posiciones siempre finitas');
    assert.ok(await page.evaluate(() => __ms.posiciones.filter(Boolean).length) > 4);
    assert.deepEqual(errors, []);
    console.log('✓ SONO · mandos de bloqueo: admitidas y rechazadas, mismo transporte, posición finita, retiro al expulsar y al salir');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
