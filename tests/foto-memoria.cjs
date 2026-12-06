// LA FOTO DE FILM NO PIDE DE GOLPE MÁS MEMORIA DE IMAGEN DE LA QUE TOCA. Un teléfono con poco margen (iPhones
// de 2 o 3 GB) se recarga solo o pierde la gráfica si la foto pide de más. Con una sonda puesta antes que la app
// (tests/lib/sonda-memoria.js) se cuentan los bytes vivos de lienzos, búferes de la gráfica, ImageBitmap y
// texturas, y su pico desde el disparo hasta que la foto queda en el carrete. Lo que tiene que seguir siendo verdad:
//   1 · FILM a MÁXIMA desde la toma del sensor de 12 MP: el pico sobre lo que ya ocupaba el visor no pasa de
//       TOPE_SENSOR, y la copia de la toma en la gráfica no llega al pico (se suelta tras exponer);
//   2 · 2 s después de la foto no queda vivo más que antes del disparo (± TOPE_RESTO): ni la toma ni los destinos
//       del revelado a tamaño de foto;
//   3 · a tamaño seguro (fallo previo): sin la toma del sensor, a ALTA, y el pico baja de TOPE_SEGURO.
//   FLIP_URL=http://127.0.0.1:8792 node tests/foto-memoria.cjs
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, openFlip, pickCamera, cierraPrimera } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const MB = 1048576, mb = n => +(n / MB).toFixed(1);
// Topes en MB sobre lo que ya ocupaba el visor (medidos en la v151 con estos arreglos: ver el informe del ticket 47).
const TOPE_SENSOR = 140, TOPE_SEGURO = 90, TOPE_RESTO = 4;      // (medido: 103, 44 y 0; antes de los arreglos: 197, — y 40)

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
      // (todo cargado de entrada: así lo que la app carga a demanda mientras tanto no se cuenta como de la foto)
      carrete: true, todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, freeze: 2 },
      setupContext: context => context.addInitScript({ path: path.join(__dirname, 'lib', 'sonda-memoria.js') }),
    });
    await cierraPrimera(page);
    await page.evaluate(async () => {
      // La toma del sensor de un teléfono: 12 MP (3024 × 4032), con más campo que el vídeo.
      const c = document.createElement('canvas'); c.width = 3024; c.height = 4032;
      const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 3024, 4032); x.drawImage(vid, 378, 0, 2268, 4032);
      const toma = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
      c.width = c.height = 0;
      window.ImageCapture = class {
        constructor(track) { this.track = track; }
        async getPhotoCapabilities() { return { fillLightMode: ['off'], imageWidth: { min: 640, max: 3024, step: 1 }, imageHeight: { min: 480, max: 4032, step: 1 } }; }
        async takePhoto() { await new Promise(r => setTimeout(r, 80)); return toma; }
      };
      flipAudioSettings.resolution = 'max';
      applyCamAspect(9, 16);                                     // (vertical: la MÁXIMA es 1440 × 2560)
      window.__guardadas = 0;
      const guardar = saveBlob;
      saveBlob = async function (...a) { try { return await guardar.apply(this, a); } finally { window.__guardadas++; } };
    });
    const disparar = async () => {   // (dispara como una persona; mide el pico y, 2 s después, lo vivo)
      const n = await page.evaluate(() => { window.__mem.reset(); return window.__guardadas; });
      await page.locator('#deckShutter').click();
      await page.waitForFunction(k => window.__guardadas > k && !_photoBusy, n, { timeout: 30000 });
      const r = await page.evaluate(async () => {
        const pico = window.__mem.peak(); window.__mem.stop();
        const [card] = await flipCarrete.list(), { blob } = await flipCarrete.get(card.id), bmp = await createImageBitmap(blob);
        const tam = [bmp.width, bmp.height]; bmp.close();
        return { pico, tam, info: flipPhotoInfo() };
      });
      await page.waitForTimeout(2000);
      return { ...r, despues: await page.evaluate(() => window.__mem.snap(true)) };
    };
    await pickCamera(page, 'FILM', 'RETRATO400');
    await page.waitForFunction(() => camFamily === 'FILM' && flipFilm.state().gl);
    await page.waitForTimeout(1200);
    const base = await page.evaluate(() => window.__mem.snap(false).total);

    // ── 1 y 2 · MÁXIMA desde la toma del sensor ──
    await disparar();                                  // (la primera compila y prepara: se mide la segunda)
    const a = await disparar();
    assert.equal(a.info.from, 'sensor', 'la foto sale de la toma del sensor: ' + JSON.stringify(a.info));
    assert.deepEqual(a.tam, [1440, 2560], 'a MÁXIMA');
    const delta = a.pico.total - base;
    assert.ok(delta > 40 * MB, 'la sonda ve el revelado (si no, no mide nada): ' + mb(delta));
    assert.ok(delta <= TOPE_SENSOR * MB, `pico sobre el visor ${mb(delta)} MB > ${TOPE_SENSOR} MB: ` + JSON.stringify(a.pico.piezas));
    const tomaEnPico = (a.pico.piezas || []).filter(([q]) => /^textura RGBA 2268×4032/.test(q));
    assert.deepEqual(tomaEnPico, [], 'la copia de la toma en la gráfica ya no vive en el pico');
    // (lo vivo puede bajar de lo de antes —el barrido de capas suelta las de otras cámaras a los 6 s—; lo que no
    //  puede es subir, ni quedar ninguna pieza del tamaño de la foto o de la toma)
    const resto = a.despues.total - base;
    assert.ok(resto <= TOPE_RESTO * MB, `2 s después quedan ${mb(resto)} MB de más: ` + JSON.stringify(a.despues.piezas));
    const deFoto = (a.despues.piezas || []).filter(([q]) => /1440×2560|2268×4032|3024×4032/.test(q));
    assert.deepEqual(deFoto, [], 'ninguna pieza del tamaño de la foto o de la toma sigue viva');
    step('FILM a MÁXIMA desde la toma del sensor: pico acotado y nada vivo de más después', { base: mb(base), pico: mb(a.pico.total), sobreVisor: mb(delta), despues: mb(a.despues.total), piezas: a.pico.piezas.slice(0, 6) });

    // ── 3 · a tamaño seguro ──
    await page.evaluate(() => localStorage.setItem('flip.foto.segura', JSON.stringify({ t: Date.now(), motivo: 'prueba' })));
    const s = await disparar();
    assert.equal(s.info.from, 'video', 'a tamaño seguro, sin la toma del sensor: ' + JSON.stringify(s.info));
    assert.deepEqual(s.tam, [1080, 1920], 'a ALTA');
    const deltaS = s.pico.total - base;
    assert.ok(deltaS <= TOPE_SEGURO * MB, `pico a tamaño seguro ${mb(deltaS)} MB > ${TOPE_SEGURO} MB: ` + JSON.stringify(s.pico.piezas));
    assert.ok(deltaS < delta * 0.7, 'el tamaño seguro pide bastante menos que la MÁXIMA con toma: ' + [mb(deltaS), mb(delta)]);
    step('a tamaño seguro: sin toma del sensor, a ALTA, pico menor', { sobreVisor: mb(deltaS), piezas: s.pico.piezas.slice(0, 6) });

    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('FOTO-MEMORIA PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
