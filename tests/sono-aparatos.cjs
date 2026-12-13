// SONO · cambiar de aparato: un toque en la tecla de la máquina abre el selector dentro del estante; cada aparato
// trae su estante de seis; se recuerda el último; la música en marcha no se corta ni se duplica al cambiar; el
// aparato que deja de verse suelta su código, sus lienzos y sus teclas; al salir de SONO no queda nada vivo.
'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda, elegir, entrar } = require('./lib/sono-local.cjs');

// Cuenta lo que crean los archivos de SONO: lienzos, contextos de audio, elementos de audio y URL de objeto.
function sonda() {
  const R = window.__sono = { lienzos: [], ac: [], medios: [], urls: new Set() };
  const de = () => /sono-[a-z]+\.js/.test(new Error().stack);
  const ce = Document.prototype.createElement;
  Document.prototype.createElement = function (tag, ...a) {
    const e = ce.call(this, tag, ...a);
    if (String(tag).toLowerCase() === 'canvas' && de()) R.lienzos.push(new WeakRef(e));
    return e;
  };
  const AC = window.AudioContext;
  window.AudioContext = function (...a) { const c = new AC(...a); if (de()) R.ac.push(c); return c; };
  window.AudioContext.prototype = AC.prototype;
  const A = window.Audio;
  window.Audio = function (...a) { const m = new A(...a); if (de()) R.medios.push(new WeakRef(m)); return m; };
  window.Audio.prototype = A.prototype;
  const co = URL.createObjectURL, rv = URL.revokeObjectURL;
  URL.createObjectURL = function (b) { const u = co.call(URL, b); if (de()) R.urls.add(u); return u; };
  URL.revokeObjectURL = function (u) { R.urls.delete(u); return rv.call(URL, u); };
  R.vivo = () => {
    const lienzos = R.lienzos.map(w => w.deref()).filter(c => c && c.width * c.height > 0);
    const medios = R.medios.map(w => w.deref()).filter(Boolean);
    return { lienzos: lienzos.length, mpx: lienzos.reduce((s, c) => s + c.width * c.height, 0) / 1e6,
      contextos: R.ac.filter(c => c.state !== 'closed').length, conFuente: medios.filter(m => m.getAttribute('src')).length,
      sonando: medios.filter(m => !m.paused).length, urls: R.urls.size,
      codigo: [...document.querySelectorAll('script[data-sono-aparato]')].map(s => s.dataset.sonoAparato) };
  };
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await abrir(browser, { setupContext: c => c.addInitScript(sonda) });
    const pedidos = () => page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name)
      .filter(n => /\/sono-[a-z]+\.(js|css)/.test(n)).map(n => n.split('/').pop()));
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const vivo = () => page.evaluate(() => __sono.vivo());
    const aparato = id => page.locator('#sonoPlayer[data-aparato="' + id + '"][data-listo="si"]').waitFor({ timeout: 20000 });
    async function cambiar(id) {
      await page.locator('#sonoAparato').click();
      await page.locator('#sonoEstante .sonoAparatos').waitFor();
      await page.locator('#sonoEstante [data-aparato="' + id + '"]').click();
      await aparato(id);
    }
    // 1 · La primera vez, la casetera; sólo se pidió su archivo.
    await aparato('casetera');
    let p = await pedidos();
    assert.ok(p.includes('sono-casete.js') && !p.includes('sono-tocadiscos.js'), 'al entrar sólo se pide el aparato a la vista: ' + p);
    // La tecla de la máquina: silueta y nombre, ≥ 44 px, sin encimarse con la barra.
    const barra = await page.evaluate(() => {
      const b = document.querySelector('#sonoAparato'), r = b.getBoundingClientRect();
      const otros = [...document.querySelectorAll('#shellTop button')].filter(o => o !== b && o.getClientRects().length && getComputedStyle(o).visibility === 'visible');
      const encima = otros.filter(o => { const q = o.getBoundingClientRect(); return Math.min(r.right, q.right) > Math.max(r.left, q.left) + .01 && Math.min(r.bottom, q.bottom) > Math.max(r.top, q.top) + .01; }).map(o => o.id);
      return { w: r.width >= 44, h: r.height >= 44, label: b.getAttribute('aria-label'), svg: !!b.querySelector('svg'), encima };
    });
    assert.deepEqual(barra, { w: true, h: true, label: 'APARATO · CASETERA', svg: true, encima: [] });
    // El selector vive en el estante, con el aparato actual marcado; VOLVER no cambia nada.
    await page.locator('#sonoAparato').click();
    await page.locator('#sonoEstante .sonoAparatos').waitFor();
    // (todos los aparatos registrados, en su orden, con la casetera marcada; los que ya funcionan, presentes)
    const enSelector = await page.evaluate(() => [...document.querySelectorAll('#sonoEstante .sonoAparatos button')]
      .map(b => [b.dataset.aparato, b.getAttribute('aria-pressed')]));
    assert.deepEqual(enSelector, (await page.evaluate(() => flipSonoAparatos.aparatos)).map(id => [id, String(id === 'casetera')]));
    assert.deepEqual(enSelector[0], ['casetera', 'true']);
    for (const id of ['estereo', 'tocadiscos', 'computadora', 'muesca']) assert.ok(enSelector.some(([a, p]) => a === id && p === 'false'), id + ' en el selector');
    assert.equal(await datos().then(d => d.apagado), true, 'con el estante abierto el aparato no dibuja');
    await page.locator('#sonoVolver').click();
    await page.waitForFunction(() => !document.querySelector('#sonoEstante').open && flipSonoAparatos.datos().aparato === 'casetera');
    // 2 · Una cinta en la casetera, en marcha.
    await elegir(page, [onda()]);
    await page.locator('#sonoGuardar').click();
    await page.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    for (const s of ['apoyada', 'cerrada']) {
      await page.locator('#sonoPlayer [data-tecla="door"]').click();
      await page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor();
    }
    await page.locator('#sonoPlayer[data-transporte="lista"]').waitFor();
    await page.locator('#sonoPlayer [data-tecla="play"]').click();
    await page.locator('#sonoPlayer[data-transporte="marcha"]').waitFor();
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 1);
    const antes = await vivo();
    await page.evaluate(() => { window.__lienzo = document.querySelector('#sonoCasete'); });
    // 3 · Cambiar a tocadiscos con la música en marcha: sigue sonando, la misma salida, el mismo punto.
    const t0 = (await datos()).tiempoAudio;
    await cambiar('tocadiscos');
    const ahora = await datos();
    assert.equal(ahora.estado, 'marcha', 'la música no se corta al cambiar de aparato');
    assert.ok(ahora.tiempoAudio >= t0, 'sigue desde el mismo punto');
    assert.equal(ahora.puerta, 'surco', 'el disco entra en el nuevo aparato ya puesto');
    await page.waitForFunction(() => flipSonoAparatos.datos().palanca === 'abajo' && flipSonoAparatos.datos().brazo === 'disco');
    const tras = await vivo();
    assert.deepEqual([tras.contextos, tras.sonando, tras.conFuente, tras.urls], [1, 1, 1, 1], 'una sola salida, sin superponerse');
    assert.deepEqual(tras.codigo, ['tocadiscos'], 'el código de la casetera se soltó');
    assert.deepEqual(await page.evaluate(() => [__lienzo.width, __lienzo.height, __lienzo.isConnected,
      document.querySelectorAll('#sonoPlayer [data-tecla="door"]').length]), [0, 0, false, 0], 'sus lienzos y sus teclas también');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'DISCOS · P', 'la cinta suena como préstamo');
    p = await pedidos();
    assert.ok(p.includes('sono-tocadiscos.js'));
    // 4 · Su propio estante de seis (el cajón de discos, dibujado en el lienzo): vacío, y el préstamo dicho por su nombre.
    await page.locator('#sonoCintas').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.listo, null, { timeout: 15000 });
    const estante = await page.evaluate(() => ({ titulo: document.querySelector('[data-tecla="cierre"]').getAttribute('aria-label'),
      lugares: [...document.querySelectorAll('#sonoPlayer [data-tecla^="lugar"]:not([hidden])')].map(b => b.getAttribute('aria-label').split(' · ').slice(1).join(' · ')),
      prestamo: /PRÉSTAMO DE CASETERA 01/.test(document.querySelector('#sonoAviso').textContent) }));
    assert.deepEqual(estante, { titulo: 'CERRAR EL CAJÓN', lugares: Array(6).fill('LIBRE · ELEGIR ARCHIVOS'), prestamo: true });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => flipSonoAparatos.datos().estante === null);
    // Volver a la casetera: sigue sonando y su cinta vuelve a ser suya.
    await cambiar('casetera');
    assert.equal((await datos()).estado, 'marcha');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'CINTAS 01');
    // 5 · Diez cambios: ni lienzos ni código se acumulan; la música sigue una sola.
    const cuentas = [];
    for (let i = 0; i < 10; i++) {
      await cambiar(i % 2 ? 'casetera' : 'tocadiscos');
      const v = await vivo();
      cuentas.push([v.lienzos, v.codigo.join(), v.contextos, v.sonando]);
    }
    const casetera = cuentas.filter((_, i) => i % 2), tocadiscos = cuentas.filter((_, i) => !(i % 2));
    assert.ok(casetera.every(c => c[0] === antes.lienzos && c[1] === 'casetera'), 'casetera estable: ' + JSON.stringify(casetera) + ' ' + antes.lienzos);
    assert.ok(tocadiscos.every(c => c[0] === tocadiscos[0][0] && c[1] === 'tocadiscos'), 'tocadiscos estable: ' + JSON.stringify(tocadiscos));
    assert.ok(cuentas.every(c => c[2] === 1 && c[3] === 1), 'una sola salida en los diez cambios');
    // 6 · Se recuerda el último aparato: se sale y se vuelve a entrar a SONO, se abre el tocadiscos.
    await cambiar('tocadiscos');
    await page.locator('#sonoPlayer [data-tecla="palanca"]').click();
    await page.locator('#sonoPlayer[data-transporte="pausa"]').waitFor();
    await page.evaluate(() => flipShell.goModule('cam'));
    await page.waitForFunction(() => flipShell.module() === 'cam' && !flipSonoAparatos.datos());
    const fuera = await vivo();
    assert.deepEqual([fuera.lienzos, fuera.contextos, fuera.conFuente, fuera.urls, fuera.codigo], [0, 0, 0, 0, []], 'al salir de SONO no queda nada');
    await entrar(page);
    await aparato('tocadiscos');
    assert.equal(await page.evaluate(() => localStorage.getItem('flip.sono.aparato')), 'tocadiscos');
    // La cinta de la casetera vuelve, detenida, como préstamo en el tocadiscos.
    await page.locator('#sonoPlayer[data-puerta="surco"][data-transporte="lista"]').waitFor();
    // 7 · El estante del tocadiscos es suyo: un disco nuevo no toca la cinta 01.
    await page.locator('#sonoPlayer [data-tecla="brazo"]').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().brazo === 'descanso');
    await page.locator('#sonoPlayer [data-tecla="disco"]').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().estante?.listo, null, { timeout: 15000 });
    const [selector] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#sonoPlayer [data-tecla="lugar1"]').click()]);
    await selector.setFiles([onda(550)]);
    await page.locator('#sonoGuardar').click();
    await page.locator('#sonoPlayer[data-puerta="funda"]').waitFor();
    const ambos = await page.evaluate(async () => [(await flipSonoEstante.de('casetera').lista())[0]?.pistas[0].titulo,
      (await flipSonoEstante.de('tocadiscos').lista())[0]?.pistas[0].titulo, (await flipSonoEstante.de('tocadiscos').lista())[0]?.aparato]);
    assert.deepEqual(ambos, ['tono-330', 'tono-550', 'tocadiscos']);
    assert.deepEqual(errors, []);
    console.log('SONO · selector en el estante, estantes propios, último aparato, música sin corte y nada vivo al salir');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
