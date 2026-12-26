// v175 · Los mandos nuevos de la cámara y la luz de la foto:
//   1 · la foto queda a la luz del visor aunque la toma del sensor llegue varios pasos más clara (Samsung M51 en FILM);
//   2 · el rayito: un toque prende la luz del teléfono, otro la apaga; el zoom no la apaga; sin luz, no sale;
//   3 · el gran angular dentro del zoom: por el sensor, por otra cámara con nombre y por otra cámara sin nombre;
//   4 · Apariencia: una hoja con todas las opciones, desde la cabecera de Modos.
//   FLIP_URL=http://127.0.0.1:8760 node tests/mandos-camara.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, pickCamera } = require('./lib/harness.cjs');
const paso = (t, d) => console.log('✓ ' + t + (d ? ' · ' + JSON.stringify(d) : ''));
const ESCENA = { scene: 'roomLit', w: 720, h: 1280, fps: 30 };

// Un teléfono de mentira: varias cámaras sobre la escena. Cada una enseña «campo» veces lo que la principal.
function telefono(cfg) {
  window.__tel = { cfg, pedidos: [], ordenes: [], abiertas: 0 };
  const md = navigator.mediaDevices, pide = md.getUserMedia.bind(md);
  md.enumerateDevices = async () => cfg.camaras.map(c => ({ kind: 'videoinput', deviceId: c.id, label: c.label, groupId: '' }));
  md.getUserMedia = async c => {
    if (!c.video) return pide(c);
    const id = c.video.deviceId && c.video.deviceId.exact, cam = id ? cfg.camaras.find(x => x.id === id) : cfg.camaras.find(x => x.lado === (c.video.facingMode || 'environment'));
    if (!cam) throw new DOMException('no', 'OverconstrainedError');
    __tel.pedidos.push(cam.id);
    const base = await pide({ video: true, audio: false }), v = document.createElement('video'); v.muted = true; v.srcObject = base; await v.play();
    const cv = document.createElement('canvas'); cv.width = 720; cv.height = 1280; const x = cv.getContext('2d');
    const pinta = () => { const f = cam.campo || 1; x.fillStyle = '#7a6a58'; x.fillRect(0, 0, 720, 1280); x.drawImage(v, 360 - 360 / f, 640 - 640 / f, 720 / f, 1280 / f); }; pinta();
    const reloj = setInterval(pinta, 33), s = cv.captureStream(30), t = s.getVideoTracks()[0], para = t.stop.bind(t), st = { torch: false, zoom: 1 };
    let puesto = c.video;
    t.stop = () => { clearInterval(reloj); st.torch = false; para(); };
    t.getSettings = () => ({ deviceId: cam.id, facingMode: cam.lado, width: 720, height: 1280, ...st });
    t.getCapabilities = () => ({ deviceId: cam.id, facingMode: [cam.lado], ...(cam.torch ? { torch: true } : {}), ...(cam.zoom ? { zoom: cam.zoom } : {}) });
    t.getConstraints = () => JSON.parse(JSON.stringify(puesto));
    // (como Chrome: lo pedido sustituye a TODO lo anterior; lo que no se repite vuelve a su valor)
    t.applyConstraints = async n => { puesto = n || {}; const todo = Object.assign({}, ...(puesto.advanced || [])); st.torch = !!todo.torch; st.zoom = todo.zoom || 1; __tel.ordenes.push({ ...todo, ancho: !!puesto.width }); };
    return s;
  };
}
async function conTelefono(browser, camaras, mas = {}) {
  const r = await openFlip(browser, { sceneCamera: ESCENA, estilo: null, boot: false, ...mas, context: { viewport: { width: 395, height: 821 }, ...(mas.context || {}) } });
  await r.page.evaluate(telefono, { camaras });
  await r.page.locator('#btnSplashOriginal').click();
  await r.page.waitForFunction(() => vid.videoWidth > 0 && window.flipLente);
  await r.page.waitForTimeout(700);
  return r;
}
const caja = (page, sel) => page.evaluate(sel => { const n = document.querySelector(sel), r = n.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const z = page => page.evaluate(() => +flipGestos.zoom().z.toFixed(2));
const lente = page => page.evaluate(() => flipLente.estado());
const tecla = (page, id) => page.locator('#' + id);

(async () => {
  const browser = await launch();
  try {
    // ── 1 · la luz de la foto ──
    {
      const { page, errors, context } = await openFlip(browser, { sceneCamera: ESCENA, estilo: null });
      await pickCamera(page, 'FILM');
      await page.waitForFunction(() => camFamily === 'FILM' && flipFilm.state().frame > 3, null, { timeout: 20000 });
      // La escena, de noche: el visor y el cuadro de vídeo oscuros; la toma, como la da el teléfono, más clara.
      const r = await page.evaluate(async () => {
        const luma = s => { const c = document.createElement('canvas'); c.width = 48; c.height = 64; const x = c.getContext('2d'); x.drawImage(s, 0, 0, 48, 64); const d = x.getImageData(0, 0, 48, 64).data; let m = 0; for (let i = 0; i < d.length; i += 4) m += .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]; return m / 3072; };
        const salidas = [];
        for (const pasos of [-1, 0, 1, 2, 3, 5]) {
          const k = Math.pow(2, pasos / 2.2);
          window.ImageCapture = class { constructor(t) { this.track = t; } async takePhoto() { const c = document.createElement('canvas'); c.width = 1800; c.height = 2400; const x = c.getContext('2d'); x.filter = 'brightness(' + k + ')'; x.drawImage(vid, 225, 0, 1350, 2400); return new Promise(o => c.toBlob(o, 'image/jpeg', .92)); } };
          _sensorCapture = null;
          const visor = luma(display), foto = luma(await createImageBitmap(await renderCameraPhoto())), i = flipPhotoInfo();
          salidas.push({ pasos, visor: +visor.toFixed(1), foto: +foto.toFixed(1), de: i.from, luz: i.light, why: i.why });
        }
        return salidas;
      });
      for (const s of r) assert.ok(Math.abs(s.foto - s.visor) < 12, 'la foto, a la luz del visor: ' + JSON.stringify(s));
      assert.ok(r.filter(s => Math.abs(s.pasos) <= 1).every(s => s.de === 'sensor'), 'con poca diferencia sigue saliendo de la toma del sensor');
      assert.equal(r.at(-1).de, 'video', 'con la toma quemada, del cuadro de vídeo');
      assert.deepEqual(errors, []);
      paso('la foto de FILM queda a la luz del visor', r);
      await context.close();
    }

    // ── 2 · el rayito ──
    {
      const { page, errors, context } = await conTelefono(browser, [{ id: 'a', label: 'camera 0, facing back', lado: 'environment', torch: true, zoom: { min: 0.5, max: 8, step: 0.1 } }, { id: 'f', label: 'camera 1, facing front', lado: 'user' }]);
      const k = tecla(page, 'camLuzKey');
      await k.waitFor();
      const [a, b, img] = [await caja(page, '#camLuzKey'), await caja(page, '#camZoomKey'), await caja(page, '#display')];
      for (const c of [a, b]) assert.ok(c.w >= 44 && c.h >= 44 && c.r <= 395 && c.b <= img.t, 'tecla de 44, dentro y fuera de la imagen: ' + JSON.stringify([c, img]));
      assert.ok(a.l >= b.r || b.l >= a.r, 'sin encimarse');
      const luz = () => page.evaluate(() => stream.getVideoTracks()[0].getSettings().torch);
      await k.click(); await page.waitForFunction(() => stream.getVideoTracks()[0].getSettings().torch);
      assert.equal(await k.getAttribute('aria-pressed'), 'true');
      await tecla(page, 'camZoomKey').click(); await page.waitForTimeout(500);
      assert.equal(await z(page), 0.5, 'el gran angular del propio sensor');
      assert.ok(Math.abs(await page.evaluate(() => stream.getVideoTracks()[0].getSettings().zoom) - 0.5) < 0.01);
      assert.equal(await luz(), true, 'mover el zoom no apaga la luz');
      assert.ok(await page.evaluate(() => __tel.ordenes.every(o => o.ancho)), 'ni olvida el tamaño del cuadro');
      await tecla(page, 'camZoomKey').click(); await page.waitForTimeout(500); assert.equal(await z(page), 2);
      await tecla(page, 'camZoomKey').click(); await page.waitForTimeout(500); assert.equal(await z(page), 1);
      await k.click(); await page.waitForFunction(() => !stream.getVideoTracks()[0].getSettings().torch);
      assert.equal(await k.getAttribute('aria-pressed'), 'false');
      await k.click(); await page.waitForTimeout(200);
      await page.evaluate(() => _toggleCamera()); await page.waitForFunction(() => facingMode === 'user'); await page.waitForTimeout(300);
      assert.ok(await k.isHidden(), 'la frontal no tiene luz: el rayito no sale');
      await page.evaluate(() => _toggleCamera()); await page.waitForFunction(() => facingMode === 'environment'); await page.waitForTimeout(300);
      assert.ok(await k.isVisible() && await k.getAttribute('aria-pressed') === 'false', 'al volver, apagado');
      // acostado: en la columna del disparador
      await page.setViewportSize({ width: 821, height: 395 }); await page.waitForTimeout(700);
      const col = await page.evaluate(() => ['camLuzKey', 'deckGallery', 'deckModeSwitch', 'deckShutter', 'deckAdjust', 'deckFlip', 'camZoomKey'].map(i => { const r = document.getElementById(i).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.width)]; }));
      for (let i = 0; i < 7; i++) assert.ok(col[i][1] - col[i][0] >= 43 && col[i][2] >= 43 && (!i || col[i][0] >= col[i - 1][1]) && col[i][1] <= 395, 'acostado, siete teclas en orden: ' + JSON.stringify(col));
      await page.setViewportSize({ width: 740, height: 340 }); await page.waitForTimeout(500);
      assert.ok(await k.isVisible() && await tecla(page, 'camZoomKey').isHidden(), 'en pantallas bajitas queda la luz');
      assert.deepEqual(errors, []);
      paso('el rayito prende y apaga la luz; el zoom no la toca', { columna: col });
      await context.close();
    }
    {
      const { page, context } = await conTelefono(browser, [{ id: 'a', label: 'Cámara', lado: 'environment' }]);
      assert.ok(await tecla(page, 'camLuzKey').isHidden(), 'sin luz en la cámara, sin tecla');
      await tecla(page, 'camZoomKey').click(); await page.waitForTimeout(400);
      assert.equal(await z(page), 2, 'y sin gran angular, de 1× a 2×');
      await context.close();
    }

    // ── 3 · el gran angular en otra cámara ──
    for (const [nombre, camaras, dice] of [
      ['con nombre (iPhone)', [{ id: 'a', label: 'Cámara trasera', lado: 'environment', torch: true }, { id: 'u', label: 'Cámara ultra gran angular trasera', lado: 'environment', campo: 2, torch: true }], true],
      ['sin nombre (Android)', [{ id: 'a', label: 'camera 0, facing back', lado: 'environment', torch: true }, { id: 't', label: 'camera 3, facing back', lado: 'environment', campo: 0.5 }, { id: 'u', label: 'camera 2, facing back', lado: 'environment', campo: 1.8, torch: true }], false],
    ]) {
      const { page, errors, context } = await conTelefono(browser, camaras);
      await tecla(page, 'camLuzKey').click();
      await tecla(page, 'camZoomKey').click();
      await page.waitForFunction(() => flipLente.estado().enAncho && !flipLente.estado().ocupada, null, { timeout: 15000 });
      await page.waitForTimeout(500);
      const e = await lente(page);
      assert.equal(e.ancho.id, 'u', nombre + ': encontró la suya');
      assert.ok(Math.abs(e.ancho.f - (dice ? 0.5 : 1 / 1.8)) < 0.06, nombre + ': cuánto abre: ' + JSON.stringify(e));
      assert.ok(Math.abs(await z(page) - e.ancho.f) < 0.02, nombre + ': en su zoom');
      if (dice) assert.equal(await page.evaluate(() => flipLuz.on() && stream.getVideoTracks()[0].getSettings().torch), true, nombre + ': la luz sigue al cambiar de lente');
      // con los dedos: de abierto a 1× vuelve a la principal, sin saltos de zoom
      await page.evaluate(() => flipGestos.zoom(0.8)); await page.waitForTimeout(500);
      assert.ok((await lente(page)).enAncho, 'a 0,8× sigue en el gran angular, recortado');
      assert.ok(await page.evaluate(() => flipGestos.zoom().digital > 1.3));
      await page.evaluate(() => flipGestos.zoom(1.5)); await page.waitForFunction(() => !flipLente.estado().enAncho && !flipLente.estado().ocupada); await page.waitForTimeout(300);
      assert.equal(await z(page), 1.5);
      // grabando no se cambia de cámara
      await page.evaluate(() => { document.body.classList.add('is-recording'); flipGestos.zoom(0.5); }); await page.waitForTimeout(500);
      assert.ok(!(await lente(page)).enAncho && await z(page) === 1, 'grabando, el zoom se queda en 1×');
      await page.evaluate(() => document.body.classList.remove('is-recording'));
      assert.deepEqual(errors, []);
      paso('gran angular en otra cámara, ' + nombre, e.ancho);
      await context.close();
    }
    {
      const { page, context } = await conTelefono(browser, [{ id: 'a', label: 'camera 0, facing back', lado: 'environment' }, { id: 't', label: 'camera 2, facing back', lado: 'environment', campo: 0.5 }]);
      await tecla(page, 'camZoomKey').click();
      await page.waitForFunction(() => flipLente.estado().no && !flipLente.estado().ocupada, null, { timeout: 15000 });
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => stream.getVideoTracks()[0].getSettings().deviceId), 'a', 'si ninguna es, vuelve a la principal');
      await tecla(page, 'camZoomKey').click(); await page.waitForTimeout(400);
      assert.equal(await z(page), 2, 'y ya no lo ofrece');
      paso('sin gran angular para el navegador: lo dice una vez y sigue');
      await context.close();
    }

    // ── 4 · Apariencia ──
    for (const [estilo, ancho] of [['sobrio', 395], ['confeti', 360], ['clasico', 395], ['clasico', 360]]) {
      const { page, errors, context } = await openFlip(browser, { sceneCamera: ESCENA, estilo, context: { viewport: { width: ancho, height: 741 } } });
      await page.locator('#shellModule').click(); await page.waitForTimeout(400);
      const cabeza = await page.evaluate(() => [...document.querySelectorAll('#launcherClose, .guia-enlaces button, #shellSettings')].map(n => { const r = n.getBoundingClientRect(); return { t: n.getAttribute('aria-label') || n.textContent, l: r.left, r: r.right, w: r.width, h: r.height }; }));
      cabeza.sort((a, b) => a.l - b.l).forEach((c, i) => assert.ok(c.w >= 43.5 && c.h >= 43.5 && c.l >= 0 && c.r <= ancho && (!i || c.l >= cabeza[i - 1].r - 0.5), estilo + ' ' + ancho + ': cabecera ' + JSON.stringify(cabeza)));
      await page.locator('#aparienciaAbrir').click(); await page.waitForTimeout(350);
      const pon = async (que, valor) => { await page.locator(`[data-apariencia="${que}"][data-valor="${valor}"]`).click(); await page.waitForTimeout(120); assert.equal(await page.locator(`[data-apariencia="${que}"][data-valor="${valor}"]`).getAttribute('aria-pressed'), 'true'); assert.equal(await page.locator(`[data-apariencia="${que}"][aria-pressed="true"]`).count(), 1); };
      await pon('tema', 'oscuro'); await pon('grano', 'no'); await pon('paleta', 'anil'); await pon('piel', 'objeto');
      assert.ok(await page.locator('#apariencia-paleta').isHidden(), 'OBJETO no tiene paletas');
      await pon('piel', 'interfaz'); await pon('estilo', 'clasico'); await pon('estilo', 'confeti'); await pon('estilo', 'sobrio');
      const g = await page.evaluate(() => ['flip.rollo.carcasa', 'flip.rollo.grano', 'flip.paleta', 'flip.piel', 'flip.estilo'].map(k => localStorage.getItem(k)));
      assert.deepEqual(g, ['oscuro', 'no', 'anil', 'interfaz', 'sobrio'], 'y queda guardado');
      const corta = await page.evaluate(() => [...document.querySelectorAll('#aparienciaPanel button')].filter(b => b.offsetWidth && (b.scrollWidth > b.clientWidth + 1 || b.offsetHeight < 44)).map(b => b.textContent));
      assert.deepEqual(corta, [], 'sin textos cortados');
      assert.deepEqual(errors, []);
      await context.close();
    }
    paso('Apariencia: cinco ajustes a la vista, en los tres estilos');
    console.log('PASS · mandos de la cámara');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
