// FILM · el grano de las películas de color (v153): nubes ancladas a la película.
//   · la foto MÁXIMA, reducida al tamaño del visor, lleva el grano del visor (antes, casi el doble);
//   · ampliada, la foto no enseña rejilla ni columnas repetidas (antes, un pico de cientos);
//   · el color del grano va a la escala de la nube: no es confeti punto por punto;
//   · una película rápida sigue siendo la de más grano;
//   · el blanco y negro (v172): en la foto, su plata va anclada al cuadro: reducida, lleva el grano del visor.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');

function medir() {
  const gris = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = 'rgb(118,118,118)'; x.fillRect(0, 0, w, h); return c; };
  const copia = (cv, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(cv, 0, 0); return c; };
  const luma = (d, p) => 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
  // cuánto se mueve la luz y cuánto el color en el parche central de 256 puntos
  const stat = (c) => {
    const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, n = 256, x0 = (w - n) >> 1, y0 = (h - n) >> 1, N = n * n;
    let sy = 0, syy = 0, sc = 0; const m = [0, 0, 0];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const p = ((y0 + y) * w + x0 + x) * 4, l = luma(d, p); sy += l; syy += l * l; for (let k = 0; k < 3; k++) { const v = d[p + k] - l; m[k] += v; sc += v * v; } }
    const my = sy / N;
    return { luz: Math.sqrt(Math.max(0, syy / N - my * my)), color: Math.sqrt(Math.max(0, (sc - (m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) / N) / (3 * N))) };
  };
  // rejilla: el salto medio entre vecinos, por columna y por fila, no debe repetirse con un periodo fijo
  // (pico del espectro de ese perfil sobre su mediana; un grano sin malla da del orden de 10)
  const rejilla = (c) => {
    const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, n = 512, x0 = (w - n) >> 1, y0 = (h - n) >> 1, px = new Float64Array(n), py = new Float64Array(n);
    for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) { const p = ((y0 + y) * w + x0 + x) * 4, a = luma(d, p); px[x] += Math.abs(a - luma(d, p - 4)); py[y] += Math.abs(a - luma(d, p - w * 4)); }
    const pico = arr => { const m = n - 2; let mean = 0; for (let i = 1; i <= m; i++) mean += arr[i]; mean /= m; const pow = []; let best = 0;
      for (let k = 6; k <= (m >> 1); k++) { let re = 0, im = 0; const wk = 2 * Math.PI * k / m; for (let i = 0; i < m; i++) { const v = (arr[i + 1] - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (m - 1))); re += v * Math.cos(wk * i); im -= v * Math.sin(wk * i); } const p = re * re + im * im; pow.push(p); if (p > best) best = p; }
      pow.sort((a, b) => a - b); return best / (pow[pow.length >> 1] || 1e-12); };
    return Math.max(pico(px), pico(py));
  };
  const out = {};
  for (const [stock, format] of [['RETRATO400', 3], ['RETRATO400', 2], ['CINE500T', 3], ['CALIDO200', 2], ['VIVA50', 3], ['BNORTO80', 3], ['BNFINO100', 3], ['BNCLASICO400', 3], ['BNNOCHE3200', 3], ['BNORTO80', 2], ['BNORTO80', 4], ['BNNOCHE3200', 5]]) {
    const rev = (w, h, live) => copia(flipFilm.develop(gris(w, h), { stock, format, live, paper: 1, ev: 0, push: 0, grain: true, seed: 7.31 }), w, h);
    const visor = rev(1024, 768, true), foto = rev(2560, 1920, false);
    const red = document.createElement('canvas'); red.width = 1024; red.height = 768; const rx = red.getContext('2d'); rx.imageSmoothingQuality = 'high'; rx.drawImage(foto, 0, 0, 1024, 768);
    const v = stat(visor), r = stat(red), f = stat(foto);
    out[stock + '·' + format] = { visor: +v.luz.toFixed(2), reducida: +r.luz.toFixed(2), razon: +(r.luz / v.luz).toFixed(2), colorFoto: +(f.color / f.luz).toFixed(2), rejilla: +rejilla(foto).toFixed(1) };
  }
  return out;
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 640, h: 480, fps: 15 } });
    for (const s of ['RETRATO400', 'CINE500T', 'CALIDO200', 'VIVA50', 'BNORTO80', 'BNFINO100', 'BNCLASICO400', 'BNNOCHE3200']) await page.evaluate(k => flipFilm.ready(k), s);
    const m = await page.evaluate(medir);
    console.log('✓ medido', JSON.stringify(m));
    const color = Object.keys(m).filter(k => !k.startsWith('BN'));
    for (const k of color) {
      assert.ok(m[k].razon > 0.8 && m[k].razon < 1.25, k + ': la foto MÁXIMA reducida lleva el grano del visor: ' + JSON.stringify(m[k]));
      assert.ok(m[k].rejilla < 60, k + ': la foto ampliada no enseña rejilla: ' + JSON.stringify(m[k]));
      assert.ok(m[k].visor > 1, k + ': el grano se ve en el visor: ' + JSON.stringify(m[k]));
    }
    for (const k of ['RETRATO400·3', 'CINE500T·3', 'CALIDO200·2']) assert.ok(m[k].colorFoto < 0.45, k + ': el grano mueve más la luz que el color también en la foto: ' + JSON.stringify(m[k]));
    assert.ok(m['CINE500T·3'].visor > m['RETRATO400·3'].visor * 1.12, 'la de cine rápida sigue siendo la de más grano: ' + [m['RETRATO400·3'].visor, m['CINE500T·3'].visor]);
    assert.ok(m['RETRATO400·2'].visor > m['RETRATO400·3'].visor, 'en medio cuadro, más grano que en 35 MM');
    // el blanco y negro: en la foto, la plata anclada al cuadro (antes, la foto reducida traía 1,85 veces el grano
    // del visor y una rejilla de cientos); el visor conserva su grano de siempre. En los cuatro formatos grandes.
    for (const k of Object.keys(m).filter(k => k.startsWith('BN'))) {
      assert.ok(m[k].razon > 0.8 && m[k].razon < 1.25, k + ': la foto MÁXIMA reducida lleva el grano del visor: ' + JSON.stringify(m[k]));
      assert.ok(m[k].rejilla < 60, k + ': la foto ampliada no enseña rejilla: ' + JSON.stringify(m[k]));
      assert.ok(m[k].colorFoto < 0.02, k + ': el grano de plata no tiene color: ' + JSON.stringify(m[k]));
    }
    assert.ok(m['BNORTO80·2'].visor > m['BNORTO80·3'].visor * 1.2 && m['BNORTO80·3'].visor > m['BNORTO80·4'].visor * 1.2, 'en blanco y negro, cuanto más chico el formato, más grano: ' + ['BNORTO80·2', 'BNORTO80·3', 'BNORTO80·4'].map(k => m[k].visor));
    assert.ok(m['BNNOCHE3200·3'].visor > m['BNCLASICO400·3'].visor * 1.3 && m['BNCLASICO400·3'].visor > m['BNORTO80·3'].visor * 1.3 && m['BNORTO80·3'].visor > m['BNFINO100·3'].visor, 'cada película de blanco y negro conserva su grano: ' + ['BNNOCHE3200·3', 'BNCLASICO400·3', 'BNORTO80·3', 'BNFINO100·3'].map(k => m[k].visor));
    const progs = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 64, 48); return [!!flipFilm.develop(c, { stock: 'BNNOCHE3200', grain: true, seed: 1 }), !!flipFilm.develop(c, { stock: 'RETRATO400', grain: true, seed: 1 })]; });
    assert.deepEqual(progs, [true, true], 'las dos versiones del paso final revelan');
    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('✓ el grano mide lo mismo en visor y foto, sin rejilla, en color y en blanco y negro');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
