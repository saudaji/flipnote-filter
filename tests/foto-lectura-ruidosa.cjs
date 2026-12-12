// LA FOTO SALE AUNQUE EL NAVEGADOR META RUIDO AL LEER EL LIENZO.
// Hay navegadores que meten ruido a las lecturas del lienzo para borrar la huella digital (Brave lo hace de
// fábrica): lo que regresa getImageData trae el último bit de R, G o B cambiado, también en una lectura de
// un solo punto. FLIP comprueba, antes de cada foto, que el lienzo de la foto existe de verdad pintando un
// punto blanco y leyéndolo; si exigía leer exactamente 255, con ese ruido ningún tamaño «cabía», el rescate
// fallaba igual y la foto se perdía sin aviso (solo se veía el destello del disparador).
// Aquí el ruido es propio y lo más duro posible: TODA lectura llega con el último bit de R, G y B volteado
// (el blanco se lee 254). Lo que tiene que ser verdad:
//   · el ruido está puesto;
//   · DSi (del cuadro de video) y PRENSA y FILM (de la toma del sensor) guardan su foto, sin rescate;
//   · la foto no sale negra ni plana.
//   FLIP_URL=http://127.0.0.1:8760 node tests/foto-lectura-ruidosa.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, pickCamera } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Envoltorio de getImageData: voltea el último bit de R, G y B de cada punto leído (el alfa no se toca).
function lecturaRuidosa() {
  for (const Ctx of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) {
    if (!Ctx) continue;
    const leer = Ctx.prototype.getImageData;
    Ctx.prototype.getImageData = function (...args) {
      const img = leer.apply(this, args), d = img.data;
      for (let i = 0; i < d.length; i += 4) { d[i] ^= 1; d[i + 1] ^= 1; d[i + 2] ^= 1; }
      return img;
    };
  }
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
      sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 },
      setupContext: context => context.addInitScript(lecturaRuidosa),
    });
    await page.evaluate(() => {
      // una cámara de teléfono: la toma del sensor llega, con algo más de campo que el video
      window.ImageCapture = class {
        constructor(track) { this.track = track; }
        async getPhotoCapabilities() { return { fillLightMode: ['off'], imageWidth: { min: 640, max: 1512, step: 1 }, imageHeight: { min: 480, max: 2016, step: 1 } }; }
        async takePhoto() {
          const c = document.createElement('canvas'); c.width = 1512; c.height = 2016;
          const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 1512, 2016); x.drawImage(vid, 189, 0, 1134, 2016);
          const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
          c.width = c.height = 0;
          return blob;
        }
      };
      window.__tomas = [];
      saveBlob = async blob => { window.__tomas.push(blob); };
      window.__disparos = [];
      const anota = window.flipBitacora?.foto;
      if (window.flipBitacora) window.flipBitacora.foto = shot => { window.__disparos.push({ camino: shot.camino, motivo: shot.motivo || '', red: shot.red }); return anota?.call(window.flipBitacora, shot); };
    });
    const blanco = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = c.height = 1;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1, 1);
      return Array.from(x.getImageData(0, 0, 1, 1).data);
    });
    assert.deepEqual(blanco, [254, 254, 254, 255], 'la lectura ruidosa está puesta: ' + blanco);
    step('lectura ruidosa puesta: el blanco de 1 × 1 se lee', blanco);

    const disparar = async () => {
      const n = await page.evaluate(() => ({ tomas: window.__tomas.length, disparos: window.__disparos.length }));
      await page.locator('#deckShutter').click();
      await page.waitForFunction(n => window.__disparos.length > n && !_photoBusy, n.disparos, { timeout: 20000 });
      await sleep(150);
      return page.evaluate(async n => {
        const disparo = window.__disparos[window.__disparos.length - 1], blob = window.__tomas.length > n ? window.__tomas[window.__tomas.length - 1] : null;
        if (!blob) return { guardada: false, disparo };
        const bmp = await createImageBitmap(blob), g = document.createElement('canvas'); g.width = 48; g.height = 64;
        const c = g.getContext('2d'); c.drawImage(bmp, 0, 0, 48, 64);
        const d = c.getImageData(0, 0, 48, 64).data; let m = 0, q = 0;
        for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; m += l; q += l * l; }
        const k = d.length / 4, luz = m / k, contraste = Math.sqrt(Math.max(0, q / k - luz * luz));
        const out = { guardada: true, tam: [bmp.width, bmp.height], luz: Math.round(luz), contraste: +contraste.toFixed(1), info: flipPhotoInfo(), disparo };
        bmp.close();
        return out;
      }, n.tomas);
    };

    const casos = [['DSI', 'STD', null], ['PRENSA', 'CMYK', 'sensor'], ['FILM', 'BNORTO80', 'sensor']];
    for (const [familia, variante, desde] of casos) {
      await pickCamera(page, familia, variante);
      await page.waitForFunction(f => camFamily === f, familia);
      await sleep(1200);
      const r = await disparar();
      assert.ok(r.guardada, familia + ': la foto se guarda (' + JSON.stringify(r.disparo) + ')');
      assert.ok(!r.disparo.red, familia + ': sin rescate (' + JSON.stringify(r.disparo) + ')');
      assert.ok(r.luz > 12 && r.contraste > 4, familia + ': la foto no sale negra ni plana ' + JSON.stringify(r));
      if (desde) assert.equal(r.info.from, desde, familia + ': la foto sale de la toma del sensor ' + JSON.stringify(r.info));
      step(familia + ' guarda su foto con la lectura ruidosa', { tam: r.tam, luz: r.luz, contraste: r.contraste, desde: r.info?.from });
    }
    assert.deepEqual(errors, [], 'sin errores de página');
    step('sin errores de página');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('✗', error.message || error); process.exit(1); });
