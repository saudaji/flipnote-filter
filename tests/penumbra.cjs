// PENUMBRA: video fluido con poca luz (docs/penumbra.js). La cámara simulada baja a 15 cuadros por segundo en automático,
// como un teléfono a oscuras, y en manual entrega 30; aplica las órdenes 4 cuadros después y publica valores viejos.
//   FLIP_URL=http://127.0.0.1:8760 node tests/penumbra.cjs [escenario …]
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera } = require('./lib/harness.cjs');
const RANGOS = { exposureTime: { min: .26345, max: 160000.01084, step: .1 }, iso: { min: 21, max: 5333, step: 1 } };

async function abre(browser, obturador = {}) {
  const run = await openFlip(browser, { todoCargado: true, carrete: true, context: { serviceWorkers: 'block' },
    sceneCamera: { rango: true, w: 240, h: 320, fps: 30, obturador: { manual: true, escena: 'rampa', ajustesViejos: true, retraso: 4, autoLento: 66, rangos: RANGOS, ...obturador } } });
  await cierraPrimera(run.page);
  await run.page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d', { willReadFrequently: true });
    window.P = {
      espera: ms => new Promise(r => setTimeout(r, ms)),
      async hasta(fn, ms, que) { const f = performance.now() + ms; while (!fn()) { if (performance.now() > f) throw Error('no llegó: ' + que + ' ' + JSON.stringify(flipPenumbra.state())); await P.espera(40); } },
      luz() { x.drawImage(vid, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += (d[i + 1] / 255) ** 2.2; return s / 2304; },
      ordenes: () => __flipSceneCameraState.exposicion, modo: () => (P.ordenes().at(-1) || { mode: 'continuous' }).mode,
      fps: ms => new Promise(ok => { let a = null; const f = (t, m) => { a ??= [t, m.presentedFrames]; if (t - a[0] < ms) vid.requestVideoFrameCallback(f); else ok((m.presentedFrames - a[1]) / ((t - a[0]) / 1000)); }; vid.requestVideoFrameCallback(f); }),
      video: q => { if ((camMode === 'video') !== q) document.getElementById('deckModeSwitch').click(); },
    };
    __flipSceneCameraState.exposicion = [];
  });
  return run;
}
const CASOS = {
  // poca luz: entra en VIDEO, guarda la luz, se graba sin repetidos, no salta a media toma y se suelta al volver a FOTO
  async oscuro(page) {
    const r = await page.evaluate(async () => {
      const enFoto = P.ordenes().length, antes = P.luz(), lenta = await P.fps(1000);
      P.video(true);
      await P.hasta(() => flipPenumbra.state().lista, 9000, 'lista');
      await P.espera(400);
      const luego = P.luz(), viva = await P.fps(1200);
      return { enFoto, lenta, viva, cambio: luego / antes, st: flipPenumbra.state() };
    });
    assert.equal(r.enFoto, 0, 'en FOTO no se toca la exposición');
    assert.ok(r.lenta < 18, 'la cámara simulada va lenta: ' + r.lenta);
    assert.ok(r.viva > 23, 'en manual la cámara se acelera: ' + r.viva);
    assert.ok(Math.abs(r.cambio - 1) < 0.1, 'la misma luz que el automático: ' + r.cambio);
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 15000 });
    const n = await page.evaluate(async () => { const n = P.ordenes().length; await P.espera(3000); __flipSceneCamera.obturador.ev = 0.6; await P.espera(3500); return n; });
    const isos = await page.evaluate(n => [flipPenumbra.state().puesta, P.ordenes().slice(n - 1).map(o => [o.mode, o.iso])], n);
    assert.ok(isos[0] && isos[1].length > 1, 'en la toma sigue la luz: ' + JSON.stringify(isos));
    for (let i = 1; i < isos[1].length; i++) assert.ok(isos[1][i][0] === 'manual' && Math.abs(Math.log2(isos[1][i][1] / isos[1][i - 1][1])) < 0.2, 'a pasos chicos: ' + JSON.stringify(isos[1]));
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.flipUltimaToma && !recorder, null, { timeout: 20000 });
    const t = await page.evaluate(() => flipUltimaToma);
    assert.ok(t.calcados / t.cuadros < 0.25, 'pocos cuadros repetidos: ' + JSON.stringify(t));
    const fin = await page.evaluate(async () => { P.video(false); await P.hasta(() => P.modo() === 'continuous', 3000, 'continuo al salir'); return flipPenumbra.state().fase; });
    assert.equal(fin, 'fuera');
    return { lenta: +r.lenta.toFixed(1), viva: +r.viva.toFixed(1), cambio: +r.cambio.toFixed(3), iso: r.st.iso, repetidos: +(t.calcados / t.cuadros).toFixed(2), pasosEnToma: isos[1].length - 1 };
  },
  // la toma empieza con luz y pasa a lo oscuro: entra a media toma, sin salto fuerte, y deja de repetir cuadros
  async pasaAOscuro(page) {
    await page.evaluate(async () => { P.video(true); await P.espera(2500); });
    assert.equal(await page.evaluate(() => P.ordenes().length), 0, 'con luz no toca la cámara');
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 15000 });
    const r = await page.evaluate(async () => {
      await P.espera(800); __flipSceneCamera.obturador.autoLento = 66;
      await P.espera(150); const antes = P.luz(), luces = [], t0 = performance.now();
      const fin = setInterval(() => luces.push(P.luz()), 40);
      await P.hasta(() => flipPenumbra.state().lista, 9000, 'lista en la toma');
      const tardo = Math.round(performance.now() - t0); await P.espera(500); clearInterval(fin);
      return { grabando: flipToma.activa > 0, tardo, viva: await P.fps(1200), cambio: P.luz() / antes, peor: Math.max(...luces.map(l => Math.abs(Math.log2(l / antes)))), ordenes: P.ordenes().map(o => [o.mode, Math.round(o.iso)]) };
    });
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.flipUltimaToma && !recorder, null, { timeout: 20000 });
    assert.ok(r.grabando && r.ordenes[0][0] === 'manual', 'entró con la toma en marcha: ' + JSON.stringify(r));
    assert.ok(r.viva > 23, 'la cámara se acelera: ' + r.viva);
    assert.ok(Math.abs(r.cambio - 1) < 0.16, 'termina con la misma luz: ' + r.cambio);
    assert.ok(r.tardo < 4500, 'se asienta pronto: ' + r.tardo);
    return r;
  },
  // lo mismo con el codo donde lo tiene el Pixel: el salto casi no se nota
  async pasaComoPixel(page) {
    const r = await CASOS.pasaAOscuro(page);
    assert.ok(r.peor < 0.5, 'sin salto visible: ' + r.peor);
    for (let i = 1; i < r.ordenes.length; i++) assert.ok(Math.abs(Math.log2(r.ordenes[i][1] / r.ordenes[i - 1][1])) < 0.53, 'corrige a lo más medio paso: ' + JSON.stringify(r.ordenes));
    return r;
  },
  // con luz normal, ni una orden de exposición
  async normal(page) {
    const n = await page.evaluate(async () => { P.video(true); await P.espera(3500); return [P.ordenes().length, flipPenumbra.state().fase, flipPenumbra.state().fps]; });
    assert.deepEqual(n.slice(0, 2), [0, 'mira'], 'con luz normal no toca la cámara: ' + n);
    return { fps: n[2] };
  },
  // la escena se aclara: vuelve al automático y no se queda oscura ni quemada
  async aclara(page) {
    const r = await page.evaluate(async () => {
      P.video(true); await P.hasta(() => flipPenumbra.state().lista, 9000, 'lista');
      Object.assign(__flipSceneCamera.obturador, { ev: 2, autoLento: 0 });
      await P.hasta(() => P.modo() === 'continuous', 5000, 'suelta'); const n = P.ordenes().length;
      await P.espera(3000); return [P.modo(), P.ordenes().length - n, flipPenumbra.state().fase];
    });
    assert.deepEqual(r, ['continuous', 0, 'mira']); return r;
  },
  // el ISO no alcanza: automático, sin insistir
  async noAlcanza(page) {
    const r = await page.evaluate(async () => {
      P.video(true); await P.hasta(() => P.ordenes().some(o => o.mode === 'manual'), 6000, 'intento');
      await P.hasta(() => P.modo() === 'continuous', 8000, 'suelta'); const n = P.ordenes().length;
      await P.espera(3000); return [P.modo(), P.ordenes().length - n];
    });
    assert.deepEqual(r, ['continuous', 0]); return r;
  },
  // una cámara lenta por otra causa (el manual no la acelera): se suelta y no se vuelve a probar en esa cámara
  async noAcelera(page) {
    const r = await page.evaluate(async () => {
      P.video(true); await P.hasta(() => P.ordenes().some(o => o.mode === 'manual'), 6000, 'intento');
      await P.hasta(() => P.modo() === 'continuous', 8000, 'suelta'); const n = P.ordenes().length;
      await P.espera(2500); return [P.modo(), P.ordenes().length - n, flipPenumbra.state().fase];
    });
    assert.deepEqual(r, ['continuous', 0, 'fuera']); return r;
  },
  // una cámara sin exposición manual (iPhone): todo igual que antes
  async sinManual(page) {
    const r = await page.evaluate(async () => { P.video(true); await P.espera(2500); return [P.ordenes().length, flipPenumbra.state().fase]; });
    assert.deepEqual(r, [0, 'fuera']); return r;
  },
};
const OBT = { normal: { autoLento: 0 }, pasaAOscuro: { autoLento: 0 }, pasaComoPixel: { autoLento: 0, autoIso: 10800 },   // (equivale a ISO 518 a 1/24)
  noAlcanza: { rangos: { ...RANGOS, iso: { min: 21, max: 40, step: 1 } } }, noAcelera: { siempreLento: 66 }, sinManual: { manual: false } };
(async () => {
  const quiero = process.argv.slice(2), browser = await launch();
  let mal = 0;
  try {
    for (const [nombre, caso] of Object.entries(CASOS)) {
      if (quiero.length && !quiero.includes(nombre)) continue;
      const { page, context, errors } = await abre(browser, OBT[nombre]);
      try { console.log('✓', nombre, JSON.stringify(await caso(page))); assert.deepEqual(errors, []); }
      catch (e) { mal++; console.log('✗', nombre, e.message, JSON.stringify(await page.evaluate(() => flipPenumbra.state()).catch(() => null))); }
      await context.close();
    }
  } finally { await browser.close(); }
  if (mal) process.exit(1);
  console.log('PENUMBRA PASS');
})().catch(e => { console.error(e); process.exit(1); });
