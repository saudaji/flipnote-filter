// COMIC en la cámara (v153): el motor de docs/comic.js conectado como familia, hermana de PRINT.
//   · está registrada: botón, cinco estilos, dos perillas, foto con la toma del sensor;
//   · cada estilo pinta distinto, con sus tintas, y el mismo cuadro da siempre el mismo dibujo;
//   · el espejo voltea la imagen, las perillas la cambian y la foto grande lleva el dibujo del visor;
//   · la gráfica vuelve al tamaño del visor después de la foto, se suelta y se rehace;
//   · en la app: el visor pinta con COMIC sin caer a AUTO 03 y sin errores de página.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, pickCamera } = require('./lib/harness.cjs');

function medir() {
  const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  // una escena con detalle y sin simetría: pared con degradado, ventana clara, figura con cara y una franja de color
  const escena = (w, h) => { const c = lienzo(w, h), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#d8d2c4'); g.addColorStop(1, '#4a4640'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#f4f1e6'; x.fillRect(w * .06, h * .1, w * .22, h * .3); x.fillStyle = '#1b1a1d'; x.fillRect(w * .165, h * .1, w * .01, h * .3);
    x.fillStyle = '#201a18'; x.beginPath(); x.ellipse(w * .62, h * .42, w * .15, h * .27, 0, 0, 7); x.fill();
    x.fillStyle = '#d9a583'; x.beginPath(); x.ellipse(w * .62, h * .46, w * .11, h * .21, 0, 0, 7); x.fill();
    x.fillStyle = '#15110f'; for (const dx of [-.045, .045]) { x.beginPath(); x.ellipse(w * (.62 + dx), h * .42, w * .012, h * .018, 0, 0, 7); x.fill(); }
    x.strokeStyle = '#6b2f2a'; x.lineWidth = Math.max(2, w * .005); x.beginPath(); x.arc(w * .62, h * .52, w * .04, .2 * Math.PI, .8 * Math.PI); x.stroke();
    x.fillStyle = '#243a7a'; x.beginPath(); x.ellipse(w * .62, h * 1.02, w * .3, h * .3, 0, 0, 7); x.fill();
    x.fillStyle = '#c8281e'; x.fillRect(w * .86, h * .55, w * .08, h * .3); x.fillStyle = '#e8c93a'; x.fillRect(w * .88, h * .6, w * .04, h * .06);
    return c; };
  const src = escena(1280, 720);
  const pinta = (v, w, h, o, espejo, fuente) => { const c = lienzo(w, h), f = fuente || src; const ok = renderComic(f, f.width, f.height, c.getContext('2d', { willReadFrequently: true }), !!espejo, v, Object.assign({ outW: w, outH: h, path: 'preview' }, o || {})); return ok ? c : null; };
  const px = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  const chico = (c, flip) => { const m = lienzo(48, 36), x = m.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; if (flip) { x.translate(48, 0); x.scale(-1, 1); } x.drawImage(c, 0, 0, 48, 36); return m; };
  const dif = (a, b) => { const p = px(a), q = px(b); let s = 0; for (let i = 0; i < p.length; i += 4) s += Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]); return +(s / (p.length / 4 * 3)).toFixed(2); };
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  // qué parte de la imagen cae cerca de una de las tintas del estilo (o del papel)
  const enTintas = (c, v) => { const e = flipComic.estilo(v), pal = [...e.tintas, e.acento, e.papel.color].filter(Boolean).map(hex), p = px(c); let n = 0;
    for (let i = 0; i < p.length; i += 4) { let best = 1e9; for (const k of pal) { const d = Math.abs(p[i] - k[0]) + Math.abs(p[i + 1] - k[1]) + Math.abs(p[i + 2] - k[2]); if (d < best) best = d; } if (best < 96) n++; } return +(n / (p.length / 4)).toFixed(3); };
  const W = 640, H = 480, out = {}, V = flipComic.VARIANTES, img = {};
  for (const v of V) img[v] = pinta(v, W, H);
  out.pinta = V.map(v => !!img[v]);
  out.distintos = []; for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) out.distintos.push(dif(img[V[i]], img[V[j]]));
  out.repite = V.map(v => dif(img[v], pinta(v, W, H)));
  out.tintas = Object.fromEntries(V.filter(v => flipComic.estilo(v).modo === 'TINTA').map(v => [v, enTintas(img[v], v)]));
  const esp = pinta('GRABADO', W, H, null, true);
  out.espejo = { volteada: dif(chico(esp, true), chico(img.GRABADO)), sinVoltear: dif(chico(esp), chico(img.GRABADO)) };
  out.sombra = dif(pinta('GRABADO', W, H, { sombra: 0 }), pinta('GRABADO', W, H, { sombra: 1 }));
  out.trama = dif(pinta('SERIGRAFIA', W, H, { trama: 0 }), pinta('SERIGRAFIA', W, H, { trama: 1 }));
  out.fabrica = dif(pinta('ECLIPSE', W, H, { sombra: .5, trama: .5 }), img.ECLIPSE);
  // la foto: cuatro veces el visor, y la gráfica vuelve a su tamaño
  pinta('GRABADO', W, H);
  const foto = pinta('GRABADO', 2560, 1920, { path: 'capture' });
  out.foto = { pinta: !!foto, lienzo: flipComic.state().canvas, comoElVisor: foto ? dif(chico(foto), chico(img.GRABADO)) : null };
  // la toma del sensor, más grande que el cuadro de video y de pie
  const sensor = pinta('SERIGRAFIA', 720, 960, { path: 'capture' }, false, escena(2304, 3072));
  out.sensor = { pinta: !!sensor, entrada: flipComic.state().entrada };
  const antes = flipComic.state().gl; flipComic.release(); const suelta = flipComic.state().gl; const otra = !!pinta('BOCETO', 320, 240);
  out.suelta = [antes, suelta, otra, flipComic.state().gl];
  out.desconocida = !!pinta('NO-EXISTE', 320, 240);
  return out;
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    const reg = await page.evaluate(() => ({ variantes: CAM_FAMILIES.COMIC.variants.map(v => v.id).sort(), motor: flipComic.VARIANTES.slice().sort(), fn: typeof renderComic, perillas: FX_CAM_CTRLS.COMIC.map(c => c.id),
      sensor: SENSOR_STILL_FAMILIES.has('COMIC'), boton: !!document.querySelector('.cam-fam-btn[data-family="COMIC"]'), motorDe: CAMERA_ENGINE_RENDERERS.COMIC, modos: flipComic.MODOS }));
    assert.deepEqual(reg.variantes, reg.motor, 'los estilos de la cámara son los del motor');
    assert.equal(reg.variantes.length, 5);
    assert.deepEqual(reg.perillas, ['sombra', 'trama']);
    assert.ok(reg.fn === 'function' && reg.sensor && reg.boton && reg.motorDe === 'comic', 'COMIC está registrada: ' + JSON.stringify(reg));
    console.log('✓ registrada', JSON.stringify(reg));

    const m = await page.evaluate(medir);
    console.log('✓ medido', JSON.stringify(m));
    assert.ok(m.pinta.every(Boolean), 'los cinco estilos pintan');
    assert.ok(Math.min(...m.distintos) > 8, 'cada estilo pinta distinto: ' + m.distintos);
    assert.ok(Math.max(...m.repite) < 0.5, 'el mismo cuadro da el mismo dibujo (nada se mueve solo): ' + m.repite);
    for (const [v, f] of Object.entries(m.tintas)) assert.ok(f > 0.9, v + ': la imagen sale en las tintas del estilo: ' + f);
    // (el rayado va anclado a la pantalla, así que la imagen espejada no es idéntica punto por punto a la volteada)
    assert.ok(m.espejo.volteada < 20 && m.espejo.sinVoltear > m.espejo.volteada * 3, 'el espejo voltea la imagen: ' + JSON.stringify(m.espejo));
    assert.ok(m.sombra > 1 && m.trama > 1, 'las perillas cambian el dibujo: ' + [m.sombra, m.trama]);
    assert.ok(m.fabrica < 0.5, 'las perillas en 50 dejan el estilo como viene: ' + m.fabrica);
    assert.ok(m.foto.pinta && m.foto.comoElVisor < 10, 'la foto grande lleva el dibujo del visor: ' + JSON.stringify(m.foto));
    assert.ok(m.foto.lienzo[0] <= 640 && m.foto.lienzo[1] <= 480, 'la gráfica no se queda con el tamaño de la foto: ' + JSON.stringify(m.foto));
    assert.ok(m.sensor.pinta && m.sensor.entrada[0] <= 720 && m.sensor.entrada[1] <= 960, 'pinta la toma del sensor recortada a la salida: ' + JSON.stringify(m.sensor));
    assert.deepEqual(m.suelta, [true, false, true, true], 'suelta la gráfica y la rehace');
    assert.ok(m.desconocida, 'un estilo desconocido pinta el de fábrica');

    // en la app: el visor con COMIC
    for (const v of ['GRABADO', 'BOCETO']) {
      await pickCamera(page, 'COMIC', v);
      const f0 = await page.evaluate(() => flipComic.state().frames);
      await page.waitForFunction(([v, f0]) => camFamily === 'COMIC' && camVariant === v && flipComic.state().frames > f0 + 6 && flipComic.state().variante === v, [v, f0], { timeout: 20000 });
    }
    const app = await page.evaluate(() => { const d = display.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, display.width, display.height).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 40) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l < lo) lo = l; if (l > hi) hi = l; }
      return { st: flipComic.state(), rango: [Math.round(lo), Math.round(hi)], cayo: typeof _fxCamFailed === 'object' ? _fxCamFailed.renderComic || null : null }; });
    assert.ok(app.st.gl && !app.st.failed && app.rango[1] - app.rango[0] > 60 && !app.cayo, 'el visor pinta con COMIC: ' + JSON.stringify(app));
    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('✓ en la app: visor con COMIC', JSON.stringify(app));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
