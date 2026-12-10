// FILM · cuerpo manual: ISO a mano y velocidades rápidas (film-manual.js), con la cámara simulada de escena.
// La pista simulada declara los rangos de un teléfono (exposureTime 0,26–160000, iso 21–5333), aplica las órdenes
// cuatro cuadros después de resolverlas y publica en getSettings() lo pedido en manual («none») y valores viejos en
// automático. La luz del cuadro es proporcional a tiempo × ISO; la «gota» deja una estela de velocidad × tiempo.
//   node tests/cuerpo-manual.cjs [escenario …]          (FLIP_ENGINE=webkit para el motor de Safari)
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');
const log = (name, result) => console.log('✓', name, JSON.stringify(result));
// (los rangos y la rejilla del teléfono medido: el tiempo va en pasos de 0,1 desde 0,26345, así que 1/1000 es 9,96345)
const RANGOS = { exposureTime: { min: .26345, max: 160000.01084, step: .1 }, iso: { min: 21, max: 5333, step: 1 } };
const casi = (a, b, tol = .01) => Math.abs(a / b - 1) <= tol;

async function prepare(browser, { w = 320, h = 240, escena = 'rampa', obturador = {}, camara = {}, almacen = null } = {}) {
  const sceneCamera = { rango: true, w, h, fps: 30, fotoMs: 60, ...camara,
    obturador: { manual: true, escena, ajustesViejos: true, retraso: 4, exif: true, tomaPegada: true, rangos: RANGOS, ...obturador } };
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const run = await openFlip(browser, { todoCargado: true, carrete: true, boot: !almacen, sceneCamera, context: { serviceWorkers: 'block', viewport: { width: 395, height: 821 } } });
  if (almacen) {
    await run.page.evaluate(a => { for (const [k, v] of Object.entries(a)) localStorage.setItem(k, v); }, almacen);
    await run.page.reload();
    await run.page.locator('#btnSplashOriginal').click();
    await run.page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  }
  await run.page.evaluate(async ({ w, h }) => {
    FlipKit.select('FILM', 'RETRATO400'); FlipKit.hold();
    await flipFilm.ready('RETRATO400');
    flipObturador.onCamState();
    const wait = ms => new Promise(ok => setTimeout(ok, ms));
    const until = async (fn, ms = 5000, what = '') => {
      const end = performance.now() + ms;
      while (!await fn()) { if (performance.now() > end) { const e = flipManual.state(); throw Error('Tiempo agotado: ' + (what || fn) + ' · ' + JSON.stringify({ en: e.enManual, tomando: e.tomando, afinando: e.afinando, rebotando: e.rebotando, rebotes: e.rebotes, tiempoToma: e.tiempoToma, par: e.par, toma: e.tomaSensor, log: e.log.slice(-4) })); } await wait(20); }
    };
    const track = () => vid.srcObject.getVideoTracks()[0];
    const cfg = () => __flipSceneCamera.obturador;
    const exp = () => __flipSceneCameraState.exposicion;
    const st = () => flipManual.state();
    const frame = () => new Promise(ok => vid.requestVideoFrameCallback(() => ok()));
    const c = document.createElement('canvas'); c.width = 64; c.height = 48;
    const cx = c.getContext('2d', { willReadFrequently: true });
    // La luz lineal del cuadro de la cámara (la que ve el visor), promediada en n cuadros.
    async function luz(n = 4) {
      let s = 0;
      for (let i = 0; i < n; i++) {
        await frame();
        cx.drawImage(vid, 0, 0, 64, 48);
        const d = cx.getImageData(0, 0, 64, 48).data, lut = flipCaptura.crf();
        let m = 0;
        for (let k = 0; k < d.length; k += 4) m += .2126 * lut[d[k]] + .7152 * lut[d[k + 1]] + .0722 * lut[d[k + 2]];
        s += m / (d.length / 4);
      }
      return s / n;
    }
    // El cuerpo asentado: en manual, sin afinar y sin órdenes en los últimos 700 ms.
    // (y sin rebote pendiente: la toma del sensor ya tiene el tiempo puesto, o esta pista ya no la pide)
    const asentado = (ms = 6000) => until(() => { const s = st(); return s.enManual && !s.tomando && !s.afinando && !s.rebotando && (s.tomaSensor === 'no' || s.tiempoToma === s.par?.exposureTime) && (!s.log.length || performance.now() - s.log.at(-1).t > 700); }, ms, 'cuerpo asentado');
    const dims = _getFlipRecordDimensions;
    _getFlipRecordDimensions = (canvas, o) => (o?.photo ? { width: w, height: h } : dims(canvas, o));
    async function foto() {
      const blob = await cameraPhoto();
      if (!blob) return null;
      const bmp = await createImageBitmap(blob), k = document.createElement('canvas');
      k.width = w; k.height = h;
      const kx = k.getContext('2d', { willReadFrequently: true });
      kx.drawImage(bmp, 0, 0); bmp.close();
      return kx.getImageData(0, 0, w, h).data;
    }
    const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
    // Largo de la estela de la gota en la foto: su fila menos la del fondo de encima, a media altura del pico.
    function estela(p) {
      const y0 = Math.round(h * .35), fila = y => Array.from({ length: w }, (_, x) => (p[4 * ((y - 1) * w + x) + 1] + p[4 * (y * w + x) + 1] + p[4 * ((y + 1) * w + x) + 1]) / 3);
      const gota = fila(y0), fondo = fila(y0 - 9), d = gota.map((v, x) => v - fondo[x]);
      const pico = Math.max(...d), umbral = pico * .5, i = d.indexOf(pico);
      let a = i, b = i;
      while (a > 0 && d[a - 1] > umbral) a--;
      while (b < w - 1 && d[b + 1] > umbral) b++;
      return { largo: b - a + 1, fondo: +median(fondo).toFixed(1), pico: +pico.toFixed(1) };
    }
    const knob = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    const continuo = t => { const s = t.getSettings(); return s.exposureMode === 'continuous' && Math.abs(s.exposureCompensation || 0) < .05; };
    window.m = { wait, until, track, cfg, exp, st, luz, asentado, foto, estela, median, knob, continuo, w, h };
  }, { w, h });
  return run;
}

// 1 · Sin soporte (pista sin exposición manual, o el motor de Safari): ni ISO ni tiempos rápidos; lo guardado
//     antes (1–6) abre en el mismo tiempo. Con soporte, lo guardado también.
async function sinSoporte(browser) {
  const casos = [];
  for (const [nombre, camara] of [['sin manual', { obturador: { manual: false } }], ['con manual', {}]]) {
    const run = await prepare(browser, { ...camara, almacen: { 'flip.film': JSON.stringify({ v: 2, velocidad: 3 }) } });
    try {
      const out = await run.page.evaluate(async () => {
        const v = document.getElementById('filmVelocidad'), iso = document.getElementById('filmIso');
        const leer = () => ({ texto: document.getElementById('vFilmVelocidad').textContent, valor: flipFilm.settings().velocidad,
          min: v.min, max: v.max, orden: v.dataset.orden || null, isoOculta: iso.closest('.film-ctrl-row').hidden, velOculta: v.closest('.film-ctrl-row').hidden });
        const guardado = leer();
        // (un favorito o un look guardado antes de este cambio trae «filmVelocidad: '4'»: 1 s)
        flipFavoritos.ponerAjustes({ r: { filmVelocidad: '4' } });
        const favorito = leer();
        flipFilm.set({ velocidad: -1000 });
        const rapida = { ...leer(), efectiva: flipObturador.quiereCaptura(), cuerpo: flipManual.activo() };
        flipFilm.set({ velocidad: 0 });
        return { guardado, favorito, rapida, soporte: flipManual.state().soporte };
      });
      casos.push([nombre, out]);
      assert.deepEqual(run.errors, []);
    } finally { await run.context.close(); }
  }
  for (const [nombre, out] of casos) {
    log('Sin soporte / guardado de antes · ' + nombre, out);
    assert.equal(out.guardado.texto, '1/2'); assert.equal(out.guardado.valor, 3);
    assert.equal(out.favorito.texto, '1 s'); assert.equal(out.favorito.valor, 4);
    if (nombre === 'sin manual') {
      assert.equal(out.soporte, false); assert.equal(out.guardado.isoOculta, true);
      assert.deepEqual([out.guardado.min, out.guardado.max, out.guardado.orden], ['0', '6', null]);
      // un tiempo rápido guardado en otro teléfono, aquí es AUTO
      assert.equal(out.rapida.texto, 'AUTO'); assert.equal(out.rapida.efectiva, false); assert.equal(out.rapida.cuerpo, false);
    } else {
      assert.equal(out.soporte, true); assert.equal(out.guardado.isoOculta, false);
      assert.equal(out.guardado.orden, '0,-2000,-1000,-500,-250,-125,-60,-30,-15,1,2,3,4,5,6');
      assert.equal(out.rapida.texto, '1/1000'); assert.equal(out.rapida.cuerpo, true);
    }
  }
}
// Con la cámara de siempre de cada motor (en el de Safari, la de escena: sin controles de exposición).
async function safari(browser) {
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const run = await openFlip(browser, { todoCargado: true, boot: false, context: { serviceWorkers: 'block' } });
  try {
    await run.page.evaluate(() => localStorage.setItem('flip.film', JSON.stringify({ v: 2, velocidad: 5 })));
    await run.page.reload(); await run.page.locator('#btnSplashOriginal').click();
    await run.page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    const out = await run.page.evaluate(async () => {
      FlipKit.select('FILM', 'RETRATO400'); FlipKit.hold(); await flipFilm.ready('RETRATO400'); flipObturador.onCamState();
      const v = document.getElementById('filmVelocidad');
      return { texto: document.getElementById('vFilmVelocidad').textContent, min: v.min, max: v.max, orden: v.dataset.orden || null,
        iso: document.getElementById('filmIso').closest('.film-ctrl-row').hidden, soporte: flipManual.state().soporte,
        exposicion: !!vid.srcObject.getVideoTracks()[0].getCapabilities?.().exposureTime };
    });
    log('Cámara sin controles · ' + ENGINE, out);
    // (la cámara falsa de Chromium publica exposureTime pero no el modo manual: tampoco hay soporte)
    const { exposicion, ...resto } = out;
    assert.deepEqual(resto, { texto: '2 s', min: '0', max: '6', orden: null, iso: true, soporte: false });
    if (ENGINE === 'webkit') assert.equal(exposicion, false);
    assert.deepEqual(run.errors, []);
  } finally { await run.context.close(); }
}

// De fábrica no corre nada: ninguna orden, ningún fotómetro. Y el orden de las filas.
async function fabrica(page) {
  const out = await page.evaluate(async () => {
    await m.wait(1500);
    const fab = { exposicion: m.exp().length, ordenes: m.st().ordenes, medidorMs: m.st().medidorMs, manual: m.st().enManual };
    const filas = [...document.querySelectorAll('#filmEditPanel > .film-ctrl-row')].slice(0, 4).map(r => r.querySelector('.film-lbl').textContent);
    _toggleCamEdit(true); await m.wait(400); flipConsole.section('film-body'); await m.wait(250);
    const cuerpo = [...document.querySelectorAll('#filmEditPanel .cs-slot:not([hidden])')].filter(el => el.offsetWidth).map(el => el.querySelector('.film-lbl').textContent);
    // La perilla recorre AUTO, los rápidos y luego los lentos.
    const vel = flipConsole.knob('filmVelocidad'), iso = flipConsole.knob('filmIso'), pasos = [];
    const tecla = (k, key) => k.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    vel.focus(); tecla(vel, 'ArrowUp'); pasos.push(document.getElementById('vFilmVelocidad').textContent);
    tecla(vel, 'ArrowUp'); pasos.push(document.getElementById('vFilmVelocidad').textContent);
    tecla(vel, 'End'); pasos.push(document.getElementById('vFilmVelocidad').textContent);
    tecla(vel, 'Home'); pasos.push(document.getElementById('vFilmVelocidad').textContent);
    iso.focus(); tecla(iso, 'ArrowUp'); pasos.push(document.getElementById('vFilmIso').textContent);
    tecla(iso, 'End'); pasos.push(document.getElementById('vFilmIso').textContent);
    tecla(iso, 'Home'); pasos.push(document.getElementById('vFilmIso').textContent);
    // Con los rótulos más largos (1/2000 y 3200), todo cabe en su perilla y nada pisa la fila de teclas.
    m.knob('filmVelocidad', -2000); m.knob('filmIso', 3200); await m.wait(150);
    const slots = [...document.querySelectorAll('#filmEditPanel .cs-chip')];
    const keys = [...document.querySelectorAll('#filmCapturaKeys button:not([hidden])')].map(b => b.getBoundingClientRect());
    const cabe = slots.flatMap(slot => [...slot.querySelectorAll('.cs-name,.cs-number')]).every(el => {
      const rg = document.createRange(); rg.selectNodeContents(el);
      const t = rg.getBoundingClientRect(), box = el.closest('.cs-chip').getBoundingClientRect();
      return rg.getClientRects().length === 1 && t.left >= box.left - 1 && t.right <= box.right + 1 && t.bottom <= box.bottom + 1;
    });
    const encima = slots.some(slot => {
      const r = slot.getBoundingClientRect();
      return keys.some(k => r.left < k.right - 1 && r.right > k.left + 1 && r.top < k.bottom - 1 && r.bottom > k.top + 1);
    });
    const rotulos = [document.getElementById('vFilmIso').textContent, document.getElementById('vFilmVelocidad').textContent];
    m.knob('filmVelocidad', 0); m.knob('filmIso', 0);
    _toggleCamEdit(false);
    await m.wait(300);
    return { fab, filas, cuerpo, pasos, rotulos, cabe, encima, manual: m.st().enManual, continuo: m.continuo(m.track()) };
  });
  log('De fábrica no corre nada · filas y perillas', out);
  assert.deepEqual(out.fab, { exposicion: 0, ordenes: 0, medidorMs: 0, manual: false });
  assert.deepEqual(out.filas, ['EXPOSICIÓN', 'ISO', 'VELOCIDAD', 'ENFOQUE']);
  assert.deepEqual(out.cuerpo, ['ISO', 'VELOCIDAD', 'ACUTANCIA']);
  assert.deepEqual(out.pasos, ['1/2000', '1/1000', 'B', 'AUTO', '25', '3200', 'AUTO']);
  assert.deepEqual([out.rotulos, out.cabe, out.encima], [['3200', '1/2000'], true, false]);
  // (las vueltas de la perilla pasan por 1/2000 y 25: tomar y soltar el mando deja la pista en continuo)
  assert.equal(out.manual, false); assert.equal(out.continuo, true);
}

// 2 · Tiempo fijo + ISO AUTO: la luz del visor queda con la del automático; al duplicar la luz de la escena vuelve en
//     menos de 2 s, sin oscilar.
//     (con ISO fijo el tiempo cambia y el cuerpo rebota por el automático: el simulado no se adapta a la escena, así
//     que ahí se cuenta la primera vez que la luz vuelve a estar dentro)
async function tiempoFijo(page, libre = 'iso') {
  const out = await page.evaluate(async libre => {
    const auto = await m.luz(6);
    if (libre === 'iso') m.knob('filmVelocidad', -250); else m.knob('filmIso', 400);
    await m.asentado();
    const quieta = m.exp().length;
    await m.wait(1500);
    const quietaOrdenes = m.exp().length - quieta;
    const visor = await m.luz(6), antes = m.exp().length, par = m.st().par;
    m.cfg().ev = 1;
    const t0 = performance.now(), serie = [];
    let dentro = null, primera = null;
    while (performance.now() - t0 < 3000) {
      const l = await m.luz(2), dEv = Math.log2(l / auto), t = Math.round(performance.now() - t0);
      serie.push([t, +dEv.toFixed(3)]);
      if (Math.abs(dEv) <= .15) { if (dentro == null) dentro = t; if (primera == null) primera = t; } else dentro = null;
    }
    const nuevas = m.exp().slice(antes);
    return { auto: +auto.toFixed(4), visorEv: +Math.log2(visor / auto).toFixed(3), par, quietaOrdenes, dentroMs: libre === 'iso' ? dentro : primera, final: serie.at(-1)[1],
      ordenes: m.st().log.filter(o => o.t >= t0 && o.motivo === 'fotometro').map(o => [Math.round(o.t - t0), o.exposureTime, o.iso]), todas: nuevas.length, rebotes: m.st().rebotes, maxTiempo: Math.max(...m.exp().map(o => o.mode === 'manual' ? o.time : 0)) };
  }, libre);
  const nombre = libre === 'iso' ? 'Tiempo fijo 1/250 + ISO AUTO' : 'ISO fijo 400 + tiempo AUTO';
  log(nombre, out);
  assert.ok(Math.abs(out.visorEv) <= .15, 'visor frente al automático');
  assert.equal(out.quietaOrdenes, 0, 'escena quieta: ninguna orden');
  assert.ok(out.dentroMs != null && out.dentroMs < 2000, 'vuelve dentro de ±0,15 pasos en menos de 2 s');
  assert.ok(out.ordenes.length >= 1 && out.ordenes.length <= 3, 'órdenes tras duplicar la luz');
  const mando = out.ordenes.map(o => (libre === 'iso' ? o[2] : o[1]));
  assert.ok(mando.every((v, i) => !i || v <= mando[i - 1]), 'sin oscilar: el mando libre solo baja');
  if (libre === 'iso') { assert.ok(out.ordenes.every(o => casi(o[1], 40)), 'el tiempo no se mueve'); assert.equal(out.rebotes, 0, 'sin cambiar de tiempo no hay rebote'); }
  else { assert.ok(out.ordenes.every(o => o[2] === 400), 'el ISO no se mueve'); assert.ok(out.maxTiempo <= 10000 / 30 + .1, 'nunca más de un cuadro'); }
}
// 3 · ISO fijo + tiempo AUTO, y el tope: con poca luz el tiempo se queda en 1/30 sin más órdenes.
async function isoFijo(page) {
  await tiempoFijo(page, 'tiempo');
  const tope = await page.evaluate(async () => {
    m.cfg().ev = -3;
    await m.wait(2500);
    const antes = m.exp().length;
    await m.wait(1500);
    return { tiempo: m.st().par.exposureTime, iso: m.st().par.iso, nuevas: m.exp().length - antes };
  });
  log('ISO fijo, poca luz: el tiempo se queda en el tope', tope);
  assert.ok(Math.abs(tope.tiempo - 10000 / 30) < .1); assert.equal(tope.iso, 400); assert.equal(tope.nuevas, 0);
}
// 4 · Los dos fijos: la pista recibe exactamente ese par y la luz de la escena no provoca órdenes.
async function dosFijos(page) {
  const out = await page.evaluate(async () => {
    m.knob('filmIso', 400); m.knob('filmVelocidad', -500);
    await m.until(() => m.st().enManual && m.exp().length && Math.abs(m.exp().at(-1).time - 20) < .1 && m.exp().at(-1).iso === 400, 4000, 'par puesto');
    await m.asentado(); await m.wait(300);
    const antes = m.exp().length, settings = m.track().getSettings();
    m.cfg().ev = 1.5; await m.wait(1500); m.cfg().ev = -2; await m.wait(1500);
    const despues = m.exp().slice(antes);
    return { ultimo: m.exp()[antes - 1], nuevas: despues.length, reportado: [settings.exposureMode, settings.exposureTime, settings.iso], ordenesCuerpo: m.st().log.filter(o => o.motivo === 'fotometro').length };
  });
  log('Los dos fijos: manual puro', out);
  assert.equal(out.ultimo.mode, 'manual'); assert.ok(casi(out.ultimo.time, 20)); assert.equal(out.ultimo.iso, 400);
  assert.equal(out.reportado[0], 'none'); assert.ok(casi(out.reportado[1], 20)); assert.equal(out.reportado[2], 400); assert.equal(out.nuevas, 0); assert.equal(out.ordenesCuerpo, 0);
}

// 5 · La estela de la gota en la FOTO: 1/1000 contra 1/30 (treinta y tantas veces más larga). Con una toma del
//     sensor que no respeta el manual, la foto sale del cuadro del video y la estela sigue siendo la de 1/1000.
async function estela(page) {
  const out = await page.evaluate(async () => {
    flipFilm.set({ grain: false });
    m.cfg().inicio = performance.now();
    const tomar = async code => {
      m.knob('filmVelocidad', code); await m.asentado();
      const p = await m.foto();
      return { ...m.estela(p), fuente: flipObturador.state().lastShot.fuente, pedido: flipObturador.state().lastShot.tiempoPedido, toma: __flipSceneCameraState.tomas.at(-1) };
    };
    const r1000 = await tomar(-1000), r30 = await tomar(-30);
    m.cfg().fotoAuto = true;
    const auto1000 = await tomar(-1000), sensor = flipManual.state().sensor;
    m.cfg().fotoAuto = false;
    return { r1000, r30, auto1000, sensor };
  });
  // (a media altura, la estela de una gota de 4 px que corre dx mide dx: el largo esperado es velocidad × tiempo)
  const v = 12000, e1000 = v / 1000, e30 = v / 30, ratio = out.r30.largo / out.r1000.largo;
  log('Estela en la foto, 1/1000 frente a 1/30', { ...out, esperado: [e1000, e30], ratio: +ratio.toFixed(1) });
  assert.equal(out.r1000.fuente, 'sensor'); assert.ok(casi(out.r1000.toma.time, 10));
  assert.ok(Math.abs(out.r1000.largo - e1000) <= 4, 'largo a 1/1000');
  assert.ok(Math.abs(out.r30.largo - e30) <= 12, 'largo a 1/30');
  assert.ok(ratio >= 25 && ratio <= 42, 'treinta y tantas veces más larga (33 ± 25 %)');
  assert.equal(out.auto1000.fuente, 'video'); assert.equal(out.sensor.conserva, false);
  assert.ok(Math.abs(out.auto1000.largo - out.r1000.largo) <= 4, 'del video, la estela de 1/1000');
}

// 5b · La toma del sensor solo adopta un tiempo nuevo si la pista entra al manual desde continuo (medido en teléfono; el
//      ISO sí lo sigue). Al cambiar de tiempo dentro del manual, la foto inmediata sale del cuadro del video; cuando la
//      perilla se queda quieta el cuerpo rebota por continuo y la siguiente ya es la toma del sensor con el tiempo nuevo.
async function pegada(page) {
  const out = await page.evaluate(async () => {
    const toma = () => __flipSceneCameraState.tomas.at(-1), n = () => __flipSceneCameraState.tomas.length, last = () => flipObturador.state().lastShot;
    m.knob('filmIso', 400); m.knob('filmVelocidad', -1000); await m.asentado();
    await m.foto();
    const a = { fuente: last().fuente, tiempo: toma().time, rebotes: m.st().rebotes };
    m.knob('filmVelocidad', -250);
    await m.until(() => m.exp().at(-1)?.mode === 'manual' && Math.abs(m.exp().at(-1).time - 40) < .1, 3000, 'orden de 1/250');
    const antes = n();
    await m.foto();
    const b = { fuente: last().fuente, pendiente: !!last().sensor?.pendiente, tomasPedidas: n() - antes };
    await m.asentado();
    await m.foto();
    const c = { fuente: last().fuente, tiempo: toma().time, rebotes: m.st().rebotes, modo: m.exp().at(-1).mode, par: m.st().par };
    m.knob('filmIso', 800); await m.asentado(); await m.wait(900);
    await m.foto();
    const d = { fuente: last().fuente, tiempo: toma().time, iso: toma().iso, rebotes: m.st().rebotes };
    return { a, b, c, d };
  });
  log('Cambio de tiempo dentro del manual: rebote y toma', out);
  assert.equal(out.a.fuente, 'sensor'); assert.ok(casi(out.a.tiempo, 10)); assert.equal(out.a.rebotes, 0, 'los dos mandos puestos antes de entrar: sin rebote');
  assert.deepEqual(out.b, { fuente: 'video', pendiente: true, tomasPedidas: 0 }, 'antes del rebote: el cuadro del video, sin pedir la toma');
  assert.equal(out.c.fuente, 'sensor'); assert.ok(casi(out.c.tiempo, 40), 'tras el rebote la toma sale a 1/250');
  assert.equal(out.c.rebotes, 1); assert.equal(out.c.modo, 'manual'); assert.ok(casi(out.c.par.exposureTime, 40));
  assert.equal(out.d.fuente, 'sensor'); assert.ok(casi(out.d.tiempo, 40)); assert.equal(out.d.iso, 800); assert.equal(out.d.rebotes, 1, 'el ISO no necesita rebote');
}

// 6 · De la pulsación a la foto con el cuerpo en manual: no más que en AUTO + 50 ms.
async function latencia(page) {
  const out = await page.evaluate(async () => {
    const vueltas = async n => { const ms = []; for (let i = 0; i < n; i++) { const t = performance.now(); if (!await cameraPhoto()) throw Error('sin foto'); ms.push(performance.now() - t); await m.wait(250); } return ms; };
    const auto = await vueltas(4), fuenteAuto = flipPhotoInfo().from;
    m.knob('filmIso', 400); m.knob('filmVelocidad', -500); await m.until(() => m.st().enManual, 4000); await m.wait(600);
    const manual = await vueltas(4), shot = flipObturador.state().lastShot;
    m.cfg().fotoAuto = true;
    const video = await vueltas(4), shotVideo = flipObturador.state().lastShot;
    m.cfg().fotoAuto = false;
    return { auto: auto.map(Math.round), manual: manual.map(Math.round), video: video.map(Math.round), fuenteAuto,
      sensor: [shot.fuente, shot.msCaptura], video0: [shotVideo.fuente, shotVideo.msCaptura] };
  });
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  log('Pulsación → foto (ms)', { ...out, mediana: { auto: med(out.auto), manual: med(out.manual), video: med(out.video) } });
  assert.equal(out.fuenteAuto, 'sensor'); assert.equal(out.sensor[0], 'sensor'); assert.equal(out.video0[0], 'video');
  assert.ok(med(out.manual) <= med(out.auto) + 50, 'manual (toma del sensor) ≤ AUTO + 50 ms');
  assert.ok(med(out.video) <= med(out.auto) + 50, 'manual (cuadro del video) ≤ AUTO + 50 ms');
  assert.ok(out.video0[1] < 40, 'el cuadro de la pulsación se toma en el acto');
}

// 7 · Salidas: FILM → otra cámara, FOTO → VIDEO, cambiar de cámara, ocultar la página, soltar la pista. Cada una
//     deja la pista en continuo y compensación 0; al volver se repone el par.
async function salidas(page) {
  const out = await page.evaluate(async () => {
    m.knob('filmIso', 400);
    const puesto = async () => {
      await m.until(() => m.st().enManual && m.track().getSettings().exposureMode === 'none' && m.track().getSettings().iso === 400, 5000, 'par repuesto');
      return m.track().id;
    };
    const ocultar = on => {
      if (on) { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, value: true }); }
      else { delete document.visibilityState; delete document.hidden; }
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const salidas = {
      film: [() => FlipKit.select('DSI', 'STD'), () => { FlipKit.select('FILM', 'RETRATO400'); FlipKit.hold(); }],
      video: [() => document.getElementById('btnRecord').click(), () => document.getElementById('btnRecord').click()],
      camara: [() => startCamera('user'), () => startCamera('environment')],
      oculta: [() => ocultar(true), () => ocultar(false)],
      pista: [() => m.track().dispatchEvent(new Event('ended')), () => flipCaptura.onCamState()],
    };
    const res = {};
    await puesto();
    for (const [nombre, [salir, volver]] of Object.entries(salidas)) {
      const pista = m.track();
      await salir();
      await m.until(() => m.continuo(pista), 3000, 'continuo tras ' + nombre);
      const s = pista.getSettings();
      res[nombre] = { salida: [s.exposureMode, s.exposureCompensation, pista.readyState] };
      await m.wait(300);
      await volver();
      await m.until(() => vid.videoWidth > 0 && camMode === 'foto' && camFamily === 'FILM', 5000, 'volver de ' + nombre);
      res[nombre].vuelta = (await puesto()) === pista.id ? 'misma pista' : 'pista nueva';
    }
    return res;
  });
  log('Salidas y vueltas', out);
  for (const [nombre, r] of Object.entries(out)) assert.deepEqual(r.salida.slice(0, 2), ['continuous', 0], nombre);
}
// 8 · Lento con ISO fijo: usa ese ISO; al cerrar, la pista queda en el estado del cuerpo (manual, no continuo).
async function lento(page) {
  const out = await page.evaluate(async () => {
    m.knob('filmIso', 400); await m.asentado();
    const cuerpo = m.st().par;
    m.knob('filmVelocidad', 3);
    const antes = m.exp().length;
    if (!await m.foto()) throw Error('sin foto');
    const shot = flipObturador.state().lastShot, durante = m.exp().slice(antes);
    await m.wait(300);
    const s = m.track().getSettings();
    return { cuerpo, modo: shot.modo, iso: shot.iso, isoFijo: shot.luz?.isoFijo, escala: shot.escala, manual: shot.manualUsado,
      durante: durante.map(o => [o.mode, o.time, o.iso]), final: [s.exposureMode, s.exposureTime, s.iso], enManual: m.st().enManual };
  });
  log('Lento 1/2 con ISO 400', out);
  assert.equal(out.modo, '1/2'); assert.equal(out.iso, 400); assert.equal(out.isoFijo, 400); assert.equal(out.manual, true);
  assert.ok(out.durante.some(o => o[0] === 'manual' && o[2] === 400 && o[1] > 300), 'abre con ese ISO y un cuadro de tiempo');
  assert.ok(Math.abs(out.escala - 500 / (10000 / 30 / 10)) < 1.5, 'manual puro: la luz de medio segundo');
  assert.deepEqual(out.final, ['none', out.cuerpo.exposureTime, 400]); assert.equal(out.enManual, true);
}
// 9 · PROTEGER y FLASH se apartan con el cuerpo en manual y vuelven al soltarlo; DOBLE funciona.
async function teclas(page) {
  const out = await page.evaluate(async () => {
    const ver = () => ({ proteger: !document.getElementById('btnFilmProteger').hidden, flash: !document.getElementById('btnFilmFlash').hidden,
      protegerOn: flipCaptura.state().proteger, flashOn: flipFilmCuerpo.state().flash });
    await m.until(() => !document.getElementById('btnFilmFlash').hidden, 3000, 'FLASH a la vista');
    document.getElementById('btnFilmProteger').click(); document.getElementById('btnFilmFlash').click();
    const antes = ver();
    m.knob('filmIso', 400); await m.until(() => m.st().enManual, 4000);
    const manual = ver();
    m.knob('filmIso', 0); await m.until(() => !m.st().enManual && m.continuo(m.track()), 4000);
    const despues = ver();
    m.knob('filmIso', 800); await m.asentado();
    document.getElementById('btnFilmDoble').click();
    const primera = await cameraPhoto(), segunda = await cameraPhoto(), shot = flipObturador.state().lastShot;
    document.getElementById('btnFilmDoble').click();
    return { antes, manual, despues, doble: [primera === null, !!segunda, shot.modo, shot.fuentes] };
  });
  log('PROTEGER, FLASH y DOBLE', out);
  assert.deepEqual(out.antes, { proteger: true, flash: true, protegerOn: true, flashOn: true });
  assert.deepEqual(out.manual, { proteger: false, flash: false, protegerOn: false, flashOn: false });
  assert.deepEqual(out.despues, { proteger: true, flash: true, protegerOn: false, flashOn: false });
  assert.deepEqual(out.doble.slice(0, 3), [true, true, 'doble']);
}

// Una orden que se cuelga detiene la pista (el mismo criterio que el obturador lento): nada se aplica tarde.
async function colgada(page) {
  const out = await page.evaluate(async () => {
    const pista = m.track();
    m.knob('filmIso', 400);
    await m.until(() => pista.readyState === 'ended', 4000, 'pista detenida');
    return { pista: pista.readyState, soporte: m.st().soporte };
  });
  log('Orden colgada', out);
  assert.equal(out.pista, 'ended');
}

async function main() {
  const browser = await launch();
  try {
    const select = process.argv.slice(2), all = !select.length;
    const want = name => all || select.includes(name);
    if (want('sinSoporte')) await sinSoporte(browser);
    if (want('safari')) await safari(browser);
    const escenarios = {
      fabrica: [fabrica, {}], tiempoFijo: [tiempoFijo, {}], isoFijo: [isoFijo, {}], dosFijos: [dosFijos, {}],
      estela: [estela, { w: 480, h: 272, escena: 'gota', obturador: { vel: 12000 } }], pegada: [pegada, {}],
      latencia: [latencia, { camara: { fotoMs: 200 } }], salidas: [salidas, {}], lento: [lento, {}],
      teclas: [teclas, { camara: { torch: true } }], colgada: [colgada, { obturador: { cuelga: true } }],
    };
    for (const [name, [fn, opts]] of Object.entries(escenarios)) {
      if (!want(name)) continue;
      const run = await prepare(browser, opts);
      try {
        await run.page.evaluate(() => m.wait(200));
        await fn(run.page);
        assert.deepEqual(run.errors, []);
      } finally { await run.context.close(); }
    }
    console.log('CUERPO MANUAL PASS · ' + ENGINE);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
