// LOS LIENZOS DE UNA FOTO NO SE QUEDAN VIVOS. Safari de iPhone cuenta la memoria de todos los lienzos de
// la página y, cuando se pasa, los lienzos nuevos salen vacíos sin dar error. Una foto de FILM crea tres
// lienzos grandes (la toma del sensor, de hasta 12 megapíxeles; el de salida; el de paso al archivo): si
// solo los suelta el recolector de basura, unas cuantas fotos seguidas agotan esa memoria. Lo que tiene
// que seguir siendo verdad:
//   · la foto se guarda, revelada, y sale de la toma del sensor;
//   · al terminar, ningún lienzo grande creado durante el disparo conserva su tamaño;
//   · veinte fotos seguidas no dejan lienzos grandes vivos, y la última sale igual que la primera;
//   · el visor sigue pintando después (nadie dibuja desde un lienzo soltado).
//   FLIP_URL=http://127.0.0.1:8760 node tests/foto-lienzos.cjs      (también con FLIP_ENGINE=webkit)
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, pickCamera } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const GRANDE = 500000;                                               // puntos: de aquí para arriba, un lienzo «de foto»

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
    await page.evaluate(() => {
      // Una cámara de teléfono: la foto del sensor llega, es de 12 megapíxeles y trae más campo que el video.
      window.ImageCapture = class {
        constructor(track) { this.track = track; }
        async getPhotoCapabilities() { return { fillLightMode: ['off'], imageWidth: { min: 640, max: 3024, step: 1 }, imageHeight: { min: 480, max: 4032, step: 1 } }; }
        async takePhoto() {
          await new Promise(r => setTimeout(r, 120));
          const c = document.createElement('canvas'); c.__prueba = true; c.width = 3024; c.height = 4032;
          const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 3024, 4032); x.drawImage(vid, 378, 0, 2268, 4032);
          const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
          c.width = c.height = 0;
          return blob;
        }
      };
      // Todos los lienzos que se creen quedan apuntados, con el mayor tamaño que llegaron a tener.
      const creados = window.__lienzos = [];
      const crear = document.createElement.bind(document);
      document.createElement = function (tag, ...rest) {
        const el = crear(tag, ...rest);
        if (String(tag).toLowerCase() === 'canvas') creados.push({ el, tope: 0 });
        return el;
      };
      window.__vivos = desde => {
        const out = [];
        for (let i = desde; i < creados.length; i++) { const { el } = creados[i]; if (!el.__prueba && el.width * el.height >= 500000) out.push([el.width, el.height]); }
        return out;
      };
      // (la descarga de cada toma se queda en la página: la prueba la lee de ahí)
      window.__tomas = [];
      const guardar = saveBlob;
      saveBlob = async function (blob, filename) { window.__tomas.push(blob); };
      void guardar;
    });
    const medir = () => page.evaluate(async () => {
      const g = document.createElement('canvas'); g.__prueba = true; g.width = 48; g.height = 64;
      const c = g.getContext('2d', { willReadFrequently: true });
      const st = src => { c.drawImage(src, 0, 0, 48, 64); const d = c.getImageData(0, 0, 48, 64).data; let m = 0, q = 0; for (let i = 0; i < d.length; i += 4) { m += d[i] + d[i + 1] + d[i + 2]; q += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); } return { luz: Math.round(m / d.length * 4 / 3), sat: +(q / d.length * 4).toFixed(1) }; };
      const blob = window.__tomas[window.__tomas.length - 1], bmp = await createImageBitmap(blob);
      const foto = st(bmp), tam = [bmp.width, bmp.height]; bmp.close();
      return { foto, tam, visor: st(display), info: flipPhotoInfo() };
    });
    const disparar = async () => {
      const antes = await page.evaluate(() => ({ tomas: window.__tomas.length, lienzos: window.__lienzos.length }));
      await page.locator('#deckShutter').click();
      await page.waitForFunction(n => window.__tomas.length > n && !_photoBusy, antes.tomas, { timeout: 15000 });
      await sleep(120);
      return { ...(await medir()), vivos: await page.evaluate(n => window.__vivos(n), antes.lienzos), creados: await page.evaluate(n => window.__lienzos.length - n, antes.lienzos) };
    };

    // ── 1 · FILM, de la toma del sensor ──
    await pickCamera(page, 'FILM', 'BNORTO80');
    await page.waitForFunction(() => camFamily === 'FILM' && camVariant === 'BNORTO80');
    await sleep(1500);
    const una = await disparar();
    assert.equal(una.info.from, 'sensor', 'la foto sale de la toma del sensor: ' + JSON.stringify(una.info));
    assert.ok(una.foto.sat < 3 && una.foto.luz > 40, 'la foto se guarda revelada (blanco y negro): ' + JSON.stringify(una.foto));
    assert.deepEqual(una.vivos, [], 'ningún lienzo grande del disparo queda vivo');
    step('una foto de FILM desde la toma del sensor no deja lienzos grandes vivos', { foto: una.foto, sensor: una.info.sensor, lienzosCreados: una.creados });

    // ── 2 · veinte seguidas ──
    const desde = await page.evaluate(() => window.__lienzos.length);
    let ultima = null;
    for (let i = 0; i < 20; i++) ultima = await disparar();
    const vivos = await page.evaluate(n => window.__vivos(n), desde);
    assert.deepEqual(vivos, [], 'veinte fotos seguidas no dejan lienzos grandes vivos');
    assert.ok(ultima.foto.sat < 3 && Math.abs(ultima.foto.luz - una.foto.luz) < 12, 'la última sale como la primera: ' + JSON.stringify([una.foto, ultima.foto]));
    step('veinte fotos seguidas: ninguna deja lienzos grandes, y la última sale como la primera', { primera: una.foto, ultima: ultima.foto });

    // ── 3 · el visor sigue pintando, y una cámara sin toma del sensor también suelta los suyos ──
    await sleep(600);
    const visor = (await medir()).visor;
    assert.ok(visor.sat < 3 && visor.luz > 40, 'el visor de FILM sigue revelando: ' + JSON.stringify(visor));
    await pickCamera(page, 'DSI');
    await page.waitForFunction(() => camFamily === 'DSI');
    await sleep(900);
    const dsi = await disparar();
    assert.ok(dsi.foto.luz > 15, 'DSI guarda su foto: ' + JSON.stringify(dsi.foto));
    assert.deepEqual(dsi.vivos, [], 'DSI tampoco deja lienzos grandes del disparo');
    step('el visor sigue pintando y DSI suelta también los lienzos de su foto', { visorFilm: visor, dsi: dsi.foto });

    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('FOTO-LIENZOS PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
