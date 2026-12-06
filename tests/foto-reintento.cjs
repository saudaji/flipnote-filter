// SI LA FOTO DE FILM FALLA, NO SE PIERDE NI CUELGA LA APP. En un teléfono con poco margen de memoria la foto
// de FILM puede salir en blanco (Safari pasado su tope de lienzos), perder la gráfica a medio revelar o
// tronar con una excepción; y la página puede morir a media foto. Lo que tiene que seguir siendo verdad:
//   1 · lienzo que no entrega: la foto llega al carrete, reintentada un escalón más chica y revelada como FILM
//       (en 4:3 el reintento da el doble de imagen que el visor: va primero); la siguiente sale ya a tamaño
//       seguro (del cuadro de vídeo, sin la toma del sensor, ALTA como mucho);
//   2 · la gráfica se pierde a media foto: la foto llega igual (reintento), y FILM sigue revelando después;
//   3 · la gráfica se pierde mientras se rehace: FILM no se da por muerto, vuelve sola en segundos;
//   4 · el revelado lanza una excepción: la foto llega igual (reintento);
//   5 · la página murió a media foto (quedó la marca de «foto en curso»): al volver, la foto sale a tamaño seguro;
//   6 · en vertical (9:16) el visor ya es casi tan grande como el reintento: la foto sale del visor, el instante exacto;
//   en todos, el disparador vuelve a responder y la foto siguiente también llega.
//   FLIP_URL=http://127.0.0.1:8792 node tests/foto-reintento.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, pickCamera, cierraPrimera, URL } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const ESCENA = { scene: 'roomLit', w: 720, h: 1280, fps: 30 };

// Un teléfono: su toma del sensor es de 12 megapíxeles (3024 × 4032) y llega.
async function preparar(page) {
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 3024; c.height = 4032;
    const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 3024, 4032); x.drawImage(vid, 378, 0, 2268, 4032);
    const toma = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
    c.width = c.height = 0;
    window.ImageCapture = class {
      constructor(track) { this.track = track; }
      async getPhotoCapabilities() { return { fillLightMode: ['off'], imageWidth: { min: 640, max: 3024, step: 1 }, imageHeight: { min: 480, max: 4032, step: 1 } }; }
      async takePhoto() { await new Promise(r => setTimeout(r, 80)); return toma; }
    };
    flipAudioSettings.resolution = 'max';                        // (en 4:3, el formato de fábrica: 1920 × 1440)
    window.__muestra = source => {
      const c = document.createElement('canvas'); c.width = 32; c.height = 24;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(source, 0, 0, 32, 24);
      const d = x.getImageData(0, 0, 32, 24).data; let l = 0, s = 0;
      for (let i = 0; i < d.length; i += 4) { l += .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; s += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); }
      c.width = c.height = 0;
      return { luz: +(l / 768).toFixed(1), sat: +(s / 768).toFixed(1) };
    };
  });
}
// Dispara como una persona y espera a que la toma esté en el carrete. Devuelve la foto y por dónde salió.
async function disparar(page, etiqueta) {
  const antes = await page.evaluate(async () => (await flipCarrete.list()).length);
  await page.evaluate(() => { window.__visor = window.__muestra(display); });
  await page.locator('#deckShutter').click();
  const limite = Date.now() + 30000;
  while (!(await page.evaluate(async n => !_photoBusy && (await flipCarrete.list()).length > n, antes))) {
    if (Date.now() > limite) throw Error(etiqueta + ': la foto no llegó al carrete ' + JSON.stringify(await page.evaluate(() => ({ info: flipPhotoInfo(), ocupado: _photoBusy, bitacora: window.flipBitacora?.fotos?.().slice(-1) }))));
    await page.waitForTimeout(80);
  }
  return page.evaluate(async () => {
    const [card] = await flipCarrete.list(), { blob } = await flipCarrete.get(card.id), bmp = await createImageBitmap(blob);
    const r = { tam: [bmp.width, bmp.height], foto: window.__muestra(bmp), visor: window.__visor, info: flipPhotoInfo(), ultima: window.flipBitacora?.fotos?.().slice(-1)[0], segura: localStorage.getItem('flip.foto.segura'), enCurso: localStorage.getItem('flip.foto.curso') };
    bmp.close();
    return r;
  });
}
const revelada = (r, etiqueta) => {
  assert.ok(r.foto.luz > 25 && Math.abs(r.foto.luz - r.visor.luz) < 30, etiqueta + ': la foto sale revelada, con la luz del visor ' + JSON.stringify(r));
  assert.equal(r.enCurso, null, etiqueta + ': la marca de «foto en curso» se quita al terminar');
};
const limpia = page => page.evaluate(() => { localStorage.removeItem('flip.foto.segura'); });

(async () => {
  const browser = await launch();
  try {
    const { page, errors, context } = await openFlip(browser, { carrete: true, sceneCamera: ESCENA });
    await cierraPrimera(page);
    await preparar(page);
    await pickCamera(page, 'FILM', 'RETRATO400');
    await page.waitForFunction(() => camFamily === 'FILM' && camVariant === 'RETRATO400' && flipFilm.state().gl);
    await page.waitForTimeout(900);

    // ── 0 · sin fallos: sale de la toma del sensor, a MÁXIMA ──
    const normal = await disparar(page, 'normal');
    revelada(normal, 'normal');
    assert.equal(normal.info.from, 'sensor', 'sin fallos, la foto sale de la toma del sensor: ' + JSON.stringify(normal.info));
    assert.deepEqual(normal.tam, [1920, 1440], 'a MÁXIMA');
    assert.equal(normal.segura, null, 'sin fallos no se marca nada');
    step('sin fallos: de la toma del sensor, a MÁXIMA, sin marcas', { tam: normal.tam, foto: normal.foto });

    // ── 1 · el lienzo de salida no entrega (en blanco, sin error) ──
    await page.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      window.__fallaLienzo = 1;
      CanvasRenderingContext2D.prototype.drawImage = function (...a) {
        if (window.__fallaLienzo && this.canvas.width * this.canvas.height > 2500000) return;      // (en blanco, como Safari pasado su tope)
        return draw.apply(this, a);
      };
      const encode = _canvasToJpeg;
      _canvasToJpeg = function (...a) { const out = encode.apply(this, a); window.__fallaLienzo = 0; return out; };
    });
    const blanco = await disparar(page, 'lienzo en blanco');
    revelada(blanco, 'lienzo en blanco');
    assert.equal(blanco.info.from, 'reintento', 'la foto se reintenta: ' + JSON.stringify(blanco.info));
    assert.deepEqual(blanco.tam, [1440, 1080], 'el reintento va un escalón más chico (ALTA)');
    assert.ok(blanco.ultima?.red && /negro|plano/i.test(blanco.ultima.motivo), 'la bitácora apunta el rescate: ' + JSON.stringify(blanco.ultima));
    assert.ok(blanco.segura, 'queda la marca de fallo previo');
    const siguiente = await disparar(page, 'después del fallo');
    revelada(siguiente, 'después del fallo');
    assert.equal(siguiente.info.from, 'video', 'después de un fallo, sin la toma del sensor: ' + JSON.stringify(siguiente.info));
    assert.deepEqual(siguiente.tam, [1440, 1080], 'y a ALTA aunque pida MÁXIMA');
    assert.match(siguiente.ultima.motivo || '', /tamaño seguro/, 'la bitácora dice por qué');
    step('lienzo en blanco: la foto llega reintentada a ALTA; la siguiente, a tamaño seguro', { blanco: [blanco.info.from, blanco.tam], siguiente: [siguiente.info.from, siguiente.tam] });

    // ── 2 · la gráfica se pierde a media foto ──
    await limpia(page);
    await page.evaluate(() => {
      const gl = flipFilm.gl(), draw = gl.drawArrays.bind(gl);
      let n = 0;
      gl.drawArrays = (...a) => { if (gl.canvas.width * gl.canvas.height > 2500000 && ++n === 4) gl.getExtension('WEBGL_lose_context').loseContext(); return draw(...a); };
    });
    const perdida = await disparar(page, 'gráfica perdida');
    revelada(perdida, 'gráfica perdida');
    assert.equal(perdida.info.from, 'reintento', 'la foto se reintenta con una gráfica nueva: ' + JSON.stringify(perdida.info));
    await page.waitForTimeout(1200);
    const vivo = await page.evaluate(() => { const s = flipFilm.state(); return { gl: s.gl, failed: s.failed, lost: s.lost, frame: s.frame }; });
    await page.waitForTimeout(600);
    const vivo2 = await page.evaluate(() => flipFilm.state().frame);
    assert.ok(vivo.gl && !vivo.failed && vivo.lost >= 1 && vivo2 > vivo.frame, 'FILM sigue revelando en el visor: ' + JSON.stringify([vivo, vivo2]));
    step('gráfica perdida a media foto: la foto llega y FILM sigue revelando', { camino: perdida.info.from, tam: perdida.tam, film: vivo });

    // ── 3 · la gráfica se pierde otra vez mientras se rehace ──
    await limpia(page);
    await page.evaluate(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      window.__rehechas = 0;
      HTMLCanvasElement.prototype.getContext = function (type, ...a) {
        const ctx = get.call(this, type, ...a);
        if (type === 'webgl2' && ctx && window.__perderAlRehacer) {
          window.__perderAlRehacer = false; window.__rehechas++;
          const compile = ctx.compileShader.bind(ctx);
          ctx.compileShader = sh => { ctx.getExtension('WEBGL_lose_context').loseContext(); return compile(sh); };
        }
        return ctx;
      };
      window.__perderAlRehacer = true;
      flipFilm.gl().getExtension('WEBGL_lose_context').loseContext();
    });
    await page.waitForFunction(() => window.__rehechas === 1, null, { timeout: 5000 });
    await page.waitForFunction(() => { const s = flipFilm.state(); return s.gl && !s.failed; }, null, { timeout: 6000 });
    const rehecha = await page.evaluate(() => ({ failed: flipFilm.state().failed, lost: flipFilm.state().lost }));
    const despues = await disparar(page, 'tras rehacer la gráfica');
    revelada(despues, 'tras rehacer la gráfica');
    assert.ok(['sensor', 'video'].includes(despues.info.from), 'y la foto se revela en FILM: ' + JSON.stringify(despues.info));
    step('gráfica perdida mientras se rehace: FILM vuelve solo y la foto sale', { film: rehecha, camino: despues.info.from });

    // ── 4 · el revelado lanza una excepción ──
    await limpia(page);
    await page.evaluate(() => {
      const film = window.renderFilm;
      let una = true;
      window.renderFilm = function (...a) { if (una && a[6]?.path === 'capture') { una = false; throw new Error('prueba: el revelado tronó'); } return film.apply(this, a); };
    });
    const excepcion = await disparar(page, 'excepción');
    revelada(excepcion, 'excepción');
    assert.equal(excepcion.info.from, 'reintento', 'la foto se reintenta: ' + JSON.stringify(excepcion.info));
    assert.match(excepcion.ultima.motivo || '', /tronó/, 'la bitácora apunta el motivo');
    const otra = await disparar(page, 'después de la excepción');
    revelada(otra, 'después de la excepción');
    step('excepción en el revelado: la foto llega y el disparador sigue', { camino: excepcion.info.from, tam: excepcion.tam, otra: otra.info.from });
    assert.deepEqual(errors, [], 'sin errores de página');

    // ── 5 · la página murió a media foto ──
    // (la marca la deja una página que ya no está: se pone desde otra pestaña del mismo sitio, sin la app)
    await limpia(page);
    await page.close();
    const otraPestana = await context.newPage();
    await otraPestana.goto(URL + '/manifest.json');
    await otraPestana.evaluate(() => localStorage.setItem('flip.foto.curso', String(Date.now() - 4000)));
    const nueva = await context.newPage();
    const errores2 = [];
    nueva.on('pageerror', e => errores2.push(String(e && e.message || e)));
    await nueva.goto(URL);
    await nueva.locator('#btnSplashOriginal').click();
    await nueva.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    await cierraPrimera(nueva);
    await preparar(nueva);
    const marca = await nueva.evaluate(() => ({ curso: localStorage.getItem('flip.foto.curso'), segura: JSON.parse(localStorage.getItem('flip.foto.segura') || 'null') }));
    assert.ok(marca.curso === null && /media foto/.test(marca.segura?.motivo || ''), 'al abrir, la marca de foto a medias se vuelve fallo previo: ' + JSON.stringify(marca));
    await pickCamera(nueva, 'FILM', 'RETRATO400');
    await nueva.waitForFunction(() => camFamily === 'FILM' && flipFilm.state().gl);
    await nueva.waitForTimeout(900);
    const tras = await disparar(nueva, 'tras morir a media foto');
    revelada(tras, 'tras morir a media foto');
    assert.equal(tras.info.from, 'video', 'sale sin la toma del sensor: ' + JSON.stringify(tras.info));
    assert.deepEqual(tras.tam, [1440, 1080], 'y a ALTA');
    step('la página murió a media foto: al volver, la foto de FILM sale a tamaño seguro', { camino: tras.info.from, tam: tras.tam });

    // ── 6 · en vertical, el visor primero ──
    await nueva.evaluate(() => {
      localStorage.removeItem('flip.foto.segura');
      applyCamAspect(9, 16);
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      window.__fallaLienzo = 1;
      CanvasRenderingContext2D.prototype.drawImage = function (...a) {
        if (window.__fallaLienzo && this.canvas.width * this.canvas.height > 2500000) return;
        return draw.apply(this, a);
      };
      const encode = _canvasToJpeg;
      _canvasToJpeg = function (...a) { const out = encode.apply(this, a); window.__fallaLienzo = 0; return out; };
    });
    await nueva.waitForTimeout(600);
    const vertical = await disparar(nueva, 'vertical');
    revelada(vertical, 'vertical');
    assert.equal(vertical.info.from, 'visor', 'en vertical el rescate sale del visor: ' + JSON.stringify(vertical.info));
    assert.deepEqual(vertical.tam, [1024, 1816], 'al tamaño del visor');
    assert.deepEqual(errores2, [], 'sin errores de página');
    step('en vertical: el rescate sale del visor, el instante exacto', { camino: vertical.info.from, tam: vertical.tam });
    console.log('FOTO-REINTENTO PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
