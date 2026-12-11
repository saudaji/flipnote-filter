// La sesión (docs/sesion.js): salir sin querer no cuesta nada. Al volver dentro del plazo FLIP regresa a donde
// estaba —módulo, cámara y variante (con el look de CLON), lado, consola, ajustes, formato— sin portada; pasado
// el plazo, la portada de siempre. Una instantánea rota o de otra versión no rompe el arranque; un enlace de look
// manda sobre la instantánea; ocultarse guarda; atrás da un paso sin descargar la página; el documento de
// ESTUDIO vuelve con flipEstudio.vuelca/carga (aquí, un doble); una toma de video que se cierra al ocultarse
// entra al carrete al instante.
//   FLIP_URL=http://127.0.0.1:8760 node tests/sesion.cjs
// (Con el navegador manejado por pruebas la vuelta está apagada —las demás pruebas recargan y tocan la
//  portada—: esta la pide con window.__flipSesionPrueba.)
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, openModule, entraCapas, pickCamera, URL } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const pide = ctx => ctx.addInitScript(() => { window.__flipSesionPrueba = true; });
const abrir = (browser, extra = {}) => openFlip(browser, { todoCargado: true, setupContext: pide, ...extra });

const estado = page => page.evaluate(() => ({
  portada: !document.getElementById('splash').classList.contains('hidden'),
  modulo: flipShell.module(), familia: camFamily, variante: camVariant, lado: facingMode, consola: camEditOpen,
  formato: _getCurrentAspectId(), camara: vid.videoWidth > 0, arranco: window.__flipBoot.state().done,
}));
const ocultar = page => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
});
const mostrar = page => page.evaluate(() => { delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
const listo = page => page.waitForFunction(() => window.flipSesion && (!document.getElementById('splash').classList.contains('hidden') || vid.videoWidth > 0 || !['cam', 'ascii'].includes(flipShell.module())), null, { timeout: 15000 });
const instantanea = page => page.evaluate(() => JSON.parse(localStorage.getItem('flip.sesion') || 'null'));
// Escribe una instantánea a mano y recarga (la página que se va ya no la reescribe: se pone en el último momento).
async function recargaCon(page, valor) {
  await page.evaluate(v => {
    const pon = () => localStorage.setItem('flip.sesion', typeof v === 'string' ? v : JSON.stringify(v));
    addEventListener('pagehide', e => { e.stopImmediatePropagation(); pon(); }, true);
    document.addEventListener('visibilitychange', e => { e.stopImmediatePropagation(); pon(); }, true);
    pon();
  }, valor);
  await page.reload();
  await page.waitForFunction(() => window.flipSesion, null, { timeout: 15000 });
  await page.waitForTimeout(800);
}

async function vuelve(browser) {
  const { context, page, errors } = await abrir(browser, { boot: false });
  // El primer arranque y uno sin instantánea: la portada de siempre.
  assert.equal(await page.evaluate(() => !document.getElementById('splash').classList.contains('hidden')), true, 'sin instantánea, la portada');
  assert.equal(await instantanea(page), null, 'en la portada no se guarda nada');
  await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  // CLON con un look propio, de frente, formato 1:1 y la consola abierta.
  await pickCamera(page, 'CLON');
  await page.waitForFunction(() => window.flipClon && flipClon.learn, null, { timeout: 15000 });
  const look = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 320, 240); g.addColorStop(0, '#1d3b6e'); g.addColorStop(0.5, '#e0a040'); g.addColorStop(1, '#b8324a');
    x.fillStyle = g; x.fillRect(0, 0, 320, 240);
    const l = flipClon.keep(flipClon.learn(c)); flipClon.use(l.id); return l.id;
  });
  await page.evaluate(() => { flipAudioSettings.aspectRatio = '1:1'; applyCamAspect(1, 1); saveFlipAudioSettings(); });
  await page.waitForFunction(() => !cameraRequest && vid.videoWidth > 0, null, { timeout: 8000 });
  await page.evaluate(() => _toggleCamera());   // (la cámara de frente)
  await page.waitForFunction(() => facingMode === 'user' && !cameraRequest, null, { timeout: 8000 });
  await page.evaluate(() => _toggleCamEdit(true));
  await page.waitForTimeout(400);
  const antes = await estado(page);
  await ocultar(page);
  const guardada = await instantanea(page);
  assert.equal(guardada.modulo, 'cam'); assert.equal(guardada.lado, 'user'); assert.equal(guardada.consola, 1);
  await page.reload();
  await listo(page);
  await page.waitForFunction(() => vid.videoWidth > 0 && camEditOpen, null, { timeout: 15000 });
  const despues = await estado(page);
  assert.deepEqual({ ...despues, camara: true }, { ...antes, camara: true }, 'recarga: mismo sitio (cámara, look, lado, consola, formato)');
  assert.equal(despues.portada, false, 'sin portada');
  assert.equal(despues.familia, 'CLON'); assert.equal(despues.variante, look, 'el look de CLON');
  step('recarga dentro del plazo: CLON con su look, de frente, 1:1 y la consola abierta, sin portada', { look, lado: despues.lado, formato: despues.formato });
  // Un módulo: ASCII → recarga → ASCII (con la cámara que estaba debajo)
  await page.evaluate(() => _toggleCamEdit(false));
  await openModule(page, 'ascii');
  await page.waitForTimeout(700);
  await page.reload();
  await listo(page);
  await page.waitForFunction(() => flipShell.module() === 'ascii' && vid.videoWidth > 0, null, { timeout: 15000 });
  const ascii = await estado(page);
  assert.equal(ascii.portada, false); assert.equal(ascii.familia, 'CLON'); assert.equal(ascii.variante, look);
  step('recarga en ASCII: vuelve a ASCII con la cámara encendida', { modulo: ascii.modulo });
  // Ocultarse guarda en el acto (sin esperar al retardo de después de un toque).
  await page.evaluate(() => flipShell.goModule('sono'));
  await ocultar(page);
  assert.equal((await instantanea(page)).modulo, 'sono', 'visibilitychange → hidden guarda');
  await mostrar(page);
  step('ocultarse guarda en el acto');
  // Cerrar la app y abrirla otra vez (otra pestaña u otra ventana: desde su icono) es empezar: la portada.
  // Lo guardado no se pierde: la instantánea sigue ahí y la cámara, sus ajustes y la piel vuelven como siempre.
  await page.close();
  const otra = await context.newPage();
  otra.on('pageerror', error => errors.push(String(error && error.message || error)));
  await otra.goto(URL);
  await otra.waitForFunction(() => window.flipShell && document.readyState === 'complete', null, { timeout: 15000 });
  assert.equal(await otra.evaluate(() => !document.getElementById('splash').classList.contains('hidden')), true, 'abrir de nuevo: sale la portada');
  assert.equal(await otra.evaluate(() => window.flipSesionVuelve), null, 'abrir de nuevo: no se vuelve a la sesión');
  // …y dentro de esa misma pestaña, recargar ya vuelve a donde se estaba
  await otra.reload();
  await listo(otra);
  await otra.waitForFunction(() => flipShell.module() === 'sono', null, { timeout: 15000 });
  assert.equal((await estado(otra)).portada, false);
  step('cerrar y volver a abrir: la portada; recargar en la misma pestaña: SONO, sin portada');
  assert.deepEqual(errors, []);
  await context.close();
}

async function plazoYRotas(browser) {
  const { context, page, errors } = await abrir(browser);
  await openModule(page, 'ascii');
  await page.waitForTimeout(700);
  const plazo = await page.evaluate(() => flipSesion.PLAZO);
  const base = await instantanea(page);
  // Pasado el plazo: la portada de siempre, y desde ella se entra como siempre.
  await recargaCon(page, { ...base, t: Date.now() - plazo - 60000 });
  let e = await estado(page);
  assert.equal(e.portada, true, 'pasado el plazo, la portada'); assert.equal(e.modulo, 'cam');
  await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  // Justo dentro del plazo: vuelve.
  await recargaCon(page, { ...base, t: Date.now() - plazo + 60000 });
  await page.waitForFunction(() => flipShell.module() === 'ascii', null, { timeout: 15000 });
  assert.equal((await estado(page)).portada, false, 'dentro del plazo, sin portada');
  step('plazo', { minutos: plazo / 60000 });
  // Rotas, de otra versión, del futuro, de un módulo que no existe: nada se rompe.
  for (const [nombre, valor, portada, modulo] of [
    ['texto roto', '{roto', true, 'cam'], ['otra versión', { ...base, v: 99, t: Date.now() }, true, 'cam'],
    ['del futuro', { ...base, t: Date.now() + 3600000 }, true, 'cam'], ['sin módulo', { v: 1, t: Date.now() }, true, 'cam'],
    ['módulo inventado', { ...base, modulo: 'inventado', t: Date.now() }, false, 'cam'],
    ['campos raros', { ...base, t: Date.now(), lado: 'arriba', zoom: 'mucho', consola: 'x', familia: 'NADA' }, false, 'ascii'],
  ]) {
    await recargaCon(page, valor);
    e = await estado(page);
    assert.equal(e.arranco, true, nombre + ': arranca');
    assert.equal(e.portada, portada, nombre + ': portada ' + portada);
    if (!portada) await page.waitForFunction(m => flipShell.module() === m && vid.videoWidth > 0, modulo, { timeout: 15000 });
    else { await page.locator('#btnSplashOriginal').click(); await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
    assert.equal(await page.evaluate(() => flipShell.module()), modulo, nombre + ': módulo');
    assert.ok(['user', 'environment'].includes(await page.evaluate(() => facingMode)), nombre + ': lado válido');
  }
  assert.deepEqual(errors, []);
  step('instantánea rota, de otra versión, del futuro o con campos raros: arranca sin errores');
  await context.close();
}

async function enlace(browser) {
  const { context, page, errors } = await abrir(browser);
  await pickCamera(page, 'CLON');
  await page.waitForFunction(() => window.flipClon && flipClon.learn, null, { timeout: 15000 });
  const hash = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d');
    x.fillStyle = '#2a6f4e'; x.fillRect(0, 0, 200, 100); x.fillStyle = '#f2c14e'; x.fillRect(0, 100, 200, 100);
    const l = flipClon.keep(flipClon.learn(c)); const link = flipClon.pass.link(l.id);
    return link.slice(link.indexOf('#'));
  });
  await pickCamera(page, 'DSI');
  await openModule(page, 'ascii');
  await page.waitForTimeout(700);
  assert.equal((await instantanea(page)).modulo, 'ascii');
  await page.goto('about:blank');
  await page.goto(URL + '/' + hash);
  await page.waitForFunction(() => window.flipSesion, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  assert.equal((await estado(page)).portada, true, 'con un enlace de look, la portada de siempre (manda el enlace)');
  await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(() => camFamily === 'CLON' && vid.videoWidth > 0, null, { timeout: 20000 });
  assert.equal(await page.evaluate(() => flipShell.module()), 'cam', 'el enlace lleva a CLON en la cámara, no a ASCII');
  assert.deepEqual(errors, []);
  step('el enlace de look manda sobre la instantánea', { familia: 'CLON' });
  await context.close();
}

async function atras(browser) {
  const { context, page, errors } = await abrir(browser, { url: URL + '/hola/', boot: false });
  await page.goto(URL + '/');
  await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  await page.evaluate(() => { window.__marca = 1; });
  const largo = await page.evaluate(() => history.length);
  const sigue = () => page.evaluate(() => window.__marca === 1).catch(() => false);
  const atrasYa = async () => { await page.goBack({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(500); };
  // El lanzador abierto → atrás lo cierra
  await page.locator('#shellModule').click();
  await page.waitForFunction(() => document.getElementById('shellLauncher').classList.contains('is-open'));
  await atrasYa();
  assert.ok(await sigue(), 'atrás con el lanzador abierto no descarga la página');
  assert.equal(await page.evaluate(() => document.getElementById('shellLauncher').classList.contains('is-open')), false, 'atrás cierra el lanzador');
  // La consola de parámetros → atrás la cierra
  await page.evaluate(() => _toggleCamEdit(true));
  await page.waitForTimeout(300);
  await atrasYa();
  assert.ok(await sigue(), 'atrás con la consola no descarga');
  assert.equal(await page.evaluate(() => camEditOpen), false, 'atrás cierra la consola');
  // Un módulo → atrás vuelve a la cámara
  await openModule(page, 'ascii');
  await page.waitForTimeout(500);
  await atrasYa();
  assert.ok(await sigue(), 'atrás en ASCII no descarga');
  assert.equal(await page.evaluate(() => flipShell.module()), 'cam', 'atrás en ASCII vuelve a la cámara');
  // La hoja de variantes (un diálogo) → atrás la cierra
  await page.locator('[data-nav-open="variants"]').first().click({ timeout: 3000 }).catch(() => {});
  const hoja = await page.evaluate(() => !!document.getElementById('navPicker')?.open);
  if (hoja) {
    await atrasYa();
    assert.ok(await sigue(), 'atrás con la hoja no descarga');
    assert.equal(await page.evaluate(() => document.getElementById('navPicker').open), false, 'atrás cierra la hoja de variantes');
  }
  // Abrir y cerrar 10 veces con sus propias teclas: el historial no crece
  for (let i = 0; i < 10; i++) {
    await page.locator('#shellModule').click();
    await page.locator('#launcherClose').click();
  }
  await page.waitForTimeout(400);
  const crecio = (await page.evaluate(() => history.length)) - largo;
  assert.ok(crecio <= 1, 'el historial crece a lo más una entrada: ' + crecio);
  // En la raíz, atrás sale como siempre
  await atrasYa();
  assert.ok(/\/hola\/$/.test(page.url()), 'en la raíz, atrás sale de FLIP: ' + page.url());
  assert.deepEqual(errors, []);
  step('atrás: lanzador, consola, módulo y hoja dan un paso sin descargar; el historial no crece; en la raíz sale', { crecio, hoja });
  await context.close();
}

async function estudio(browser) {
  // El doble de ESTUDIO: vuelca un objeto con sus capas y una imagen; carga lo deja a la vista de la prueba.
  const doble = ctx => ctx.addInitScript(() => {
    window.__flipSesionPrueba = true;
    let real;
    Object.defineProperty(window, 'flipEstudio', { configurable: true, get: () => real, set: v => {
      real = v;
      v.vuelca = () => ({ v: 1, capas: editSteps.map(s => ({ engine: s.engine, t: s.params && s.params.t })), fondo: new Blob([new Uint8Array(48000)], { type: 'image/jpeg' }) });
      v.carga = o => { window.__flipEstudioCargado = { capas: o.capas, fondo: o.fondo instanceof Blob ? o.fondo.size : null }; return Promise.resolve(true); };
    } });
  });
  const { context, page, errors } = await openFlip(browser, { todoCargado: true, setupContext: doble });
  await entraCapas(page);   // (estudio-uno: CAPAS sin tecla en MODOS; se entra por programa)
  await page.waitForFunction(() => window.flipEstudio && activeTab === 'edit', null, { timeout: 15000 });
  await page.evaluate(() => flipEstudio.addTexto('HOLA'));
  await page.waitForTimeout(900);
  const volcado = await page.evaluate(() => flipEstudio.vuelca().capas);
  await ocultar(page);
  await page.waitForTimeout(400);
  await page.reload();
  // (estudio-uno) Una sesión guardada en CAPAS vuelve a la cámara (CAPAS ya no tiene puerta); su documento no se toca
  // y, si se vuelve a entrar a CAPAS en el plazo, carga recibe lo que dio vuelca.
  await page.waitForFunction(() => window.flipSesion && vid.videoWidth > 0, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const vuelta = await page.evaluate(() => ({ modulo: flipShell.module(), portada: !document.getElementById('splash').classList.contains('hidden'), cargado: window.__flipEstudioCargado || null }));
  assert.equal(vuelta.portada, false); assert.equal(vuelta.modulo, 'cam', 'vuelve a la cámara');
  assert.equal(vuelta.cargado, null, 'sin entrar a CAPAS su documento no se repone');
  await entraCapas(page);
  await page.waitForFunction(() => window.__flipEstudioCargado, null, { timeout: 15000 });
  vuelta.cargado = await page.evaluate(() => window.__flipEstudioCargado);
  assert.deepEqual(vuelta.cargado, { capas: volcado, fondo: 48000 }, 'carga recibe lo que dio vuelca (con su imagen)');
  assert.deepEqual(errors, []);
  step('ESTUDIO: la sesión en CAPAS vuelve a la cámara; al entrar a CAPAS, el volcado vuelve con su imagen (doble)', vuelta.cargado);
  await context.close();
}

// Y con el ESTUDIO de verdad (su propio vuelca/carga): un texto escrito vuelve tras recargar, en ESTUDIO.
async function estudioReal(browser) {
  const { context, page, errors } = await openFlip(browser, { todoCargado: true, setupContext: ctx => ctx.addInitScript(() => { window.__flipSesionPrueba = true; }) });
  await entraCapas(page);   // (estudio-uno: CAPAS sin tecla en MODOS; se entra por programa)
  await page.waitForFunction(() => window.flipEstudio && typeof flipEstudio.vuelca === 'function' && activeTab === 'edit', null, { timeout: 15000 });
  await page.evaluate(() => flipEstudio.addTexto('HOLA'));
  await page.waitForTimeout(900);
  const textos = () => page.evaluate(() => { const d = flipEstudio.vuelca(); return d ? d.steps.filter(s => s.engine === 'texto').map(s => s.params && s.params.t) : null; });
  const antes = await textos();
  assert.ok(antes && antes.includes('HOLA'), 'el volcado de ESTUDIO trae el texto: ' + JSON.stringify(antes));
  await ocultar(page);
  await page.waitForTimeout(600);
  await page.reload();
  // (estudio-uno) la sesión en CAPAS vuelve a la cámara; el texto sigue en su documento al volver a entrar a CAPAS
  await page.waitForFunction(() => window.flipSesion && vid.videoWidth > 0, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const vuelta = await page.evaluate(() => ({ modulo: flipShell.module(), portada: !document.getElementById('splash').classList.contains('hidden') }));
  assert.equal(vuelta.portada, false); assert.equal(vuelta.modulo, 'cam', 'vuelve a la cámara');
  await entraCapas(page);
  await page.waitForFunction(() => window.flipEstudio && typeof flipEstudio.vuelca === 'function' && flipShell.module() === 'edit', null, { timeout: 15000 });
  await page.waitForFunction(() => { const d = flipEstudio.vuelca(); return d && d.steps.some(s => s.engine === 'texto' && s.params && s.params.t === 'HOLA'); }, null, { timeout: 15000 });
  assert.deepEqual(await textos(), antes, 'los textos son los mismos');
  assert.deepEqual(errors, []);
  step('ESTUDIO de verdad: tras recargar, la cámara; el texto escrito sigue en CAPAS', { textos: antes });
  await context.close();
}

async function grabacion(browser) {
  const { context, page, errors } = await abrir(browser);
  const cuenta = () => page.evaluate(() => flipCarrete.stats().then(s => s.count));
  const n0 = await cuenta();
  await page.locator('#deckModeSwitch').click();
  await page.locator('#deckShutter').click();
  await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 8000 });
  await page.waitForTimeout(1500);
  const bajada = page.waitForEvent('download', { timeout: 15000 });
  await ocultar(page);
  for (let i = 0; i < 40 && (await cuenta()) <= n0; i++) await page.waitForTimeout(250);   // (sin predicado asíncrono)
  const oculta = await page.evaluate(() => flipCarrete.list().then(l => ({ video: l[0].video, size: l[0].size, saved: l[0].saved })));
  assert.ok(oculta.size > 1000, 'la toma está en el carrete con la app oculta');
  await page.waitForTimeout(300);
  await mostrar(page);
  const file = await bajada;
  assert.ok(file, 'y sale del teléfono al volver');
  assert.deepEqual(errors, []);
  step('una toma que se cierra al ocultarse entra al carrete al instante y sale al volver', { bytes: oculta.size, nombre: file.suggestedFilename() });
  await context.close();
}

(async () => {
  const browser = await launch();
  try {
    for (const prueba of [vuelve, plazoYRotas, enlace, atras, estudio, estudioReal, grabacion]) await prueba(browser);
    console.log('sesion: todo bien');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
