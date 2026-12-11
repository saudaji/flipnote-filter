// TRAZO · dibujar dentro de ESTUDIO (CAPAS) con las texturas de las cámaras.
//   1 · «+ CAPA TRAZO» añade la capa con su panel abierto y el dedo dibuja sobre el visor (punteros de verdad)
//   2 · cada pincel, medido en píxeles (cuadro fijo sobre negro):
//       NEÓN hilo fino con halo que vibra · PUNTOS puntos sueltos · TRAMA rejilla de puntos del paso de la
//       trama, borde ralo, resplandor y dos tonos · SECO renglones horizontales rotos · CUADROS cuadritos que
//       cambian de color · VENTANA recorta la imagen de abajo
//   3 · bucle: el cuadro t y el t + 2,4 s son el mismo; t + 300 ms ya es otro
//   4 · DESHACER, BORRAR, MOVER, FONDO NEGRO, apagar la capa y orden de capas (▲▼) junto a una capa CAM
//   5 · texturas guardadas (una biblioteca de mentira): su tecla aparece y la forma se llena repitiéndola
//   6 · la foto y el video de ESTUDIO llevan el dibujo (y el marco de MOVER no); costo por cuadro
//   7 · al recargar vuelven la capa y sus trazos
//   FLIP_URL=http://127.0.0.1:8760 node tests/trazo.cjs [carpeta]      (FLIP_ENGINE=webkit para Safari)
//   TRAZO_EVIDENCIA=<carpeta> guarda además el collage de prueba (tres cuadros), su bucle y la captura del panel.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, openModule, entraCapas, probe, saveDataUrl, ENGINE } = require('./lib/harness.cjs');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-trazo-')));
fs.mkdirSync(out, { recursive: true });
const evid = process.env.TRAZO_EVIDENCIA ? path.resolve(process.env.TRAZO_EVIDENCIA) : '';
if (evid) fs.mkdirSync(evid, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const tap = (page, selector) => ENGINE === 'webkit' ? page.locator(selector).first().dispatchEvent('click') : page.locator(selector).first().click();
async function open(browser) {
  const opened = await openFlip(browser, { boot: ENGINE !== 'webkit' });
  if (ENGINE === 'webkit') {
    await tap(opened.page, '#btnSplashOriginal');
    await opened.page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  }
  return opened;
}
async function module(page, key) {
  if (key === 'edit') return entraCapas(page);   // (estudio-uno: CAPAS sin tecla en MODOS; se entra por programa)
  if (ENGINE !== 'webkit') return openModule(page, key);
  await tap(page, '#shellModule');
  await tap(page, '#shellLauncher [data-module="' + key + '"]');
}
async function download(page, action, name) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), action()]);
  const target = path.join(out, name + path.extname(file.suggestedFilename()));
  await file.saveAs(target);
  return target;
}
// Un trazo con el ratón sobre el visor; los puntos van en fracciones del lienzo visible.
async function drag(page, pts) {
  const box = await page.locator('#editCanvas').boundingBox();
  const at = ([fx, fy]) => [box.x + fx * box.width, box.y + fy * box.height];
  const [x0, y0] = at(pts[0]);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const p of pts.slice(1)) { const [x, y] = at(p); await page.mouse.move(x, y, { steps: 2 }); }
  await page.mouse.up();
  await page.waitForTimeout(80);
}
const oval = (cx, cy, rx, ry, n = 28) => Array.from({ length: n + 1 }, (_, i) => [cx + rx * Math.cos(i / n * Math.PI * 2), cy + ry * Math.sin(i / n * Math.PI * 2)]);
const pill = (tz, v) => `.trazo-panel [data-tz="${tz}"]` + (v != null ? `[data-v="${v}"]` : '');
const trazoId = page => page.evaluate(() => { const s = editSteps.find(x => x.engine === 'trazo'); return s && s.params.id; });
const count = (page, id) => page.evaluate(i => flipTrazo.strokes(i).length, id);

// El collage de prueba (composición propia; técnica de la referencia), en lados cortos con el centro en 0,0.
const COLLAGE = `(() => {
  const C = { verde: 0, lima: 1, amarillo: 2, naranja: 3, rojo: 4, rosa: 5, violeta: 6, azul: 7, cian: 8, blanco: 9 };
  const ring = (cx, cy, rx, ry, n, close) => { const p = []; for (let i = 0; i <= n; i++) { if (i === n && !close) break; const a = i / n * Math.PI * 2; p.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); } return p; };
  const wobble = (pts, amp, seed) => pts.map((v, i) => v + Math.sin(i * 1.7 + seed) * amp * Math.cos(i * 0.37 + seed * 2));
  const line = (x0, y0, x1, y1, n, amp, seed) => { const p = []; for (let i = 0; i <= n; i++) { const t = i / n; p.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(t * 9 + seed) * amp); } return p; };
  const star = (cx, cy, r) => { const p = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * 2, rr = i % 2 ? r * 0.45 : r; p.push(cx + Math.cos(a) * rr * (1 + Math.sin(i * 3) * 0.08), cy + Math.sin(a) * rr); } return p; };
  const S = [];
  // horizonte: hilos finos
  S.push({ b: 'neon', c: C.violeta, z: 1, p: line(-0.52, 0.10, 0.52, 0.03, 40, 0.012, 1) });
  S.push({ b: 'neon', c: C.rojo, z: 1, p: line(-0.52, 0.21, 0.52, 0.24, 40, 0.006, 4) });
  S.push({ b: 'neon', c: C.rosa, z: 1, p: line(-0.52, -0.04, 0.2, 0.0, 30, 0.01, 2) });
  // el sol punteado con sus cuentas y sus renglones de pincel seco
  S.push({ b: 'puntos', c: C.lima, z: 1, p: wobble(ring(0.25, -0.27, 0.14, 0.14, 60, true), 0.004, 3) });
  S.push({ b: 'puntos', c: C.naranja, z: 3, f: true, p: ring(0.25, -0.27, 0.112, 0.112, 40, false) });
  for (const [y, x1] of [[-0.31, 0.31], [-0.27, 0.27], [-0.23, 0.33]]) S.push({ b: 'seco', c: C.verde, z: 1, p: line(0.17, y, x1, y + 0.004, 6, 0.002, y * 50) });
  // manchas de trama con su tallo
  const blob = (cx, cy, rx, ry, c, stem) => {
    S.push({ b: 'trama', c, z: 4, f: true, p: wobble(ring(cx, cy, rx, ry, 30, false), 0.008, cx * 10) });
    if (stem) S.push({ b: 'seco', c: C.naranja, z: 1, p: line(cx, cy + ry * 0.8, cx + 0.004, cy + ry + stem, 8, 0.003, cy) });
  };
  blob(-0.31, -0.25, 0.07, 0.15, C.cian, 0.10);
  blob(-0.10, -0.17, 0.06, 0.135, C.azul, 0.09);
  blob(0.40, -0.02, 0.055, 0.12, C.rojo, 0.07);
  blob(-0.33, 0.31, 0.075, 0.11, C.rojo, 0);
  blob(-0.13, 0.33, 0.065, 0.1, C.violeta, 0);
  // ventanas de pincel seco
  const box = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
  S.push({ b: 'seco', c: C.rojo, z: 3, f: true, p: box(-0.02, -0.47, 0.085, 0.055) });
  S.push({ b: 'seco', c: C.azul, z: 3, f: true, p: box(0.075, -0.47, 0.07, 0.055) });
  S.push({ b: 'seco', c: C.verde, z: 3, f: true, p: box(-0.02, -0.405, 0.085, 0.05) });
  S.push({ b: 'seco', c: C.cian, z: 3, f: true, p: box(0.075, -0.405, 0.07, 0.05) });
  // estrellas a línea fina
  S.push({ b: 'neon', c: C.lima, z: 1, p: star(0.43, -0.42, 0.045) });
  S.push({ b: 'neon', c: C.cian, z: 1, p: star(0.06, -0.06, 0.028) });
  // un gato sentado a línea, sobre una loma rayada
  S.push({ b: 'neon', c: C.rosa, z: 2, f: true, p: [0.08, 0.47, 0.13, 0.38, 0.22, 0.34, 0.33, 0.36, 0.42, 0.42, 0.46, 0.47] });
  S.push({ b: 'neon', c: C.naranja, z: 2, p: [0.22, 0.36, 0.215, 0.27, 0.225, 0.22, 0.21, 0.19, 0.215, 0.15, 0.235, 0.17, 0.255, 0.17, 0.275, 0.15, 0.28, 0.19,
    0.265, 0.22, 0.285, 0.27, 0.29, 0.36, 0.33, 0.35, 0.37, 0.31, 0.36, 0.27] });
  // filas de cuadritos en los bordes
  S.push({ b: 'cuadros', c: C.verde, z: 5, p: line(-0.47, 0.1, -0.47, 0.47, 10, 0, 0) });
  S.push({ b: 'cuadros', c: C.azul, z: 5, p: line(-0.41, 0.47, -0.2, 0.47, 6, 0, 0) });
  S.push({ b: 'cuadros', c: C.rosa, z: 4, p: line(0.22, -0.475, 0.47, -0.475, 8, 0, 0) });
  // pasto de pincel seco y marcas chicas
  for (let i = 0; i < 9; i++) { const x = -0.25 + i * 0.045; S.push({ b: 'seco', c: i % 3 ? C.verde : C.lima, z: 1, p: line(x, 0.44, x + 0.006, 0.4 - (i % 4) * 0.012, 4, 0.002, i) }); }
  for (const [x, y, c] of [[-0.18, -0.38, C.violeta], [0.0, -0.28, C.rosa], [0.32, -0.12, C.lima], [-0.42, -0.08, C.azul], [0.14, 0.12, C.amarillo], [-0.2, 0.15, C.cian]]) S.push({ b: 'neon', c, z: 1, p: [x, y] });
  for (const [x, y, c] of [[0.1, -0.2, C.amarillo], [-0.45, -0.45, C.naranja], [0.47, 0.14, C.verde], [0.02, 0.2, C.rojo]]) S.push({ b: 'puntos', c, z: 3, p: [x, y] });
  return S;
})()`;

(async () => {
  const browser = await launch();
  let { context, page, errors } = await open(browser);

  // 1 · CAPAS con una capa TRAZO nueva, panel abierto, y el dedo dibuja.
  await module(page, 'edit');
  await page.waitForFunction(() => activeTab === 'edit' && editRunning, null, { timeout: 10000 });
  await page.evaluate(() => { editSteps.length = 0; window._editTrazoRefresh(); });
  // (v136 · ESTUDIO al tacto: en el teléfono las teclas de añadir viven en la hoja de «+», y dibujar es a
  //  pantalla completa con las herramientas abajo. La prueba toca lo mismo por donde ahora está.)
  if (await page.evaluate(() => window.flipEstudio && flipEstudio.estado().movil)) await tap(page, '#estudioMas');
  await tap(page, '#btnEditAddTrazo');
  await page.waitForSelector('.trazo-panel', { state: 'visible', timeout: 5000 });
  const id = await trazoId(page);
  const added = await page.evaluate(() => ({ steps: editSteps.map(s => s.engine), open: _editExpandedPanel && _editExpandedPanel.kind, armed: flipTrazo.state().armed, label: document.querySelector('#editLayersList .edit-layer-name').textContent }));
  assert.deepEqual(added.steps, ['trazo'], 'la capa TRAZO entra en la cadena');
  assert.equal(added.open, 'trazo', 'su panel queda abierto');
  assert.equal(added.armed, id, 'con el panel abierto el visor dibuja');
  await page.waitForTimeout(300);
  await drag(page, [[0.12, 0.2], [0.25, 0.3], [0.35, 0.18], [0.48, 0.32], [0.6, 0.2]]);                 // NEÓN
  await tap(page, pill('pincel', 'trama'));
  await drag(page, oval(0.35, 0.65, 0.12, 0.16));                                                        // TRAMA cerrada → relleno
  await tap(page, pill('pincel', 'cuadros'));
  await drag(page, [[0.8, 0.8], [0.8, 0.8]]);                                                            // un toque: un cuadrito
  await tap(page, pill('pincel', 'seco'));
  await tap(page, pill('tinta', 4));
  await drag(page, [[0.6, 0.55], [0.7, 0.56], [0.85, 0.54]]);                                            // SECO
  const drawn = await page.evaluate(i => flipTrazo.strokes(i), id);
  assert.deepEqual(drawn.map(s => s.b), ['neon', 'trama', 'cuadros', 'seco'], 'cada trazo con su pincel: ' + JSON.stringify(drawn.map(s => s.b)));
  assert.ok(drawn[1].f && !drawn[0].f, 'TRAMA rellena la forma; NEÓN es línea');
  assert.equal(drawn[2].n, 1, 'un toque con CUADROS deja un cuadrito');
  assert.equal(drawn[3].c, 4, 'el color elegido');
  if (evid) await page.screenshot({ path: path.join(evid, 'ui-estudio-trazo.png'), scale: 'css' });
  step('CAPAS: + CAPA TRAZO abre su panel y el dedo dibuja', { capa: added.label, trazos: drawn.map(s => s.b + (s.f ? '·relleno' : '')) });

  // 2 · Cada pincel medido en un cuadro fijo de 600 × 600 sobre negro (u = 1,5 px).
  const m = await page.evaluate(() => {
    const W = 600, H = 600, LID = '__medida';
    const src = document.createElement('canvas'); src.width = W; src.height = H;
    const sx = src.getContext('2d');
    for (let y = 0; y < H; y += 20) for (let x = 0; x < W; x += 20) { sx.fillStyle = `rgb(${(x * 7) % 255},${(y * 5) % 255},${((x + y) * 3) % 255})`; sx.fillRect(x, y, 20, 20); }
    const shot = (strokes, t = 1000, fondo = true) => {
      flipTrazo.clear(LID);
      for (const s of strokes) flipTrazo.add(LID, s);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      FLIP_STEP_ENGINES.trazo.renderStep(src, ctx, { id: LID, fondo }, null, t);
      return ctx.getImageData(0, 0, W, H).data;
    };
    const L = (d, x, y) => { const i = (y * W + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    const hue = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? (g - b) / d % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
    const res = {};
    // NEÓN: un hilo de un píxel del dibujo (c px), duro (sin grises de suavizado), en la rejilla, casi sin
    // halo, con algún corte, y que se corre entre dos dibujos del pulso; al tope del grosor, halo de letrero
    {
      const c = flipTrazo.pitch(W, H);
      const line = z => ({ b: 'neon', c: 8, z, s: 7, p: Array.from({ length: 31 }, (_, k) => [-0.3 + k * 0.02, 0]).flat() });
      const d = shot([line(3)]);
      let peak = 0; for (let y = 260; y < 340; y++) for (let x = 140; x < 460; x++) peak = Math.max(peak, L(d, x, y));
      let core = 0, gaps = 0, mid = 0, lit = 0, blocks = 0, full = 0;
      for (let x = 150; x < 450; x++) {
        let on = 0;
        for (let y = 260; y < 340; y++) { const v = L(d, x, y); if (v > peak * 0.5) on++; if (v > 30) { lit++; if (v <= peak * 0.5) mid++; } }
        if (on) core = Math.max(core, on); else gaps++;
      }
      for (let y = 260; y < 340; y += c) for (let x = 150; x < 450; x += c) {
        let n = 0; for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) if (L(d, x + i, y + j) > peak * 0.5) n++;
        if (n) { blocks++; if (n === c * c) full++; }
      }
      const e = shot([line(3)], 1100); let moved = 0, any = 0;
      for (let y = 260; y < 340; y++) for (let x = 140; x < 460; x++) { const a = L(d, x, y) > peak * 0.5, b = L(e, x, y) > peak * 0.5; if (a || b) { any++; if (a !== b) moved++; } }
      const wide = dd => { let n = 0; for (let y = 240; y < 360; y++) if (L(dd, 300, y) > 15) n++; return n; };
      res.neon = { c, core, soft: +(mid / lit).toFixed(3), grid: +(full / blocks).toFixed(3), gaps, boil: +(moved / any).toFixed(3), halo3: wide(d), halo10: wide(shot([line(10)])) };
    }
    // PUNTOS: puntos separados a lo largo de una línea
    {
      const d = shot([{ b: 'puntos', c: 2, z: 3, s: 11, p: [-0.3, 0, 0.3, 0] }]);
      const row = Array.from({ length: 400 }, (_, k) => Math.max(L(d, 100 + k, 300), L(d, 100 + k, 299), L(d, 100 + k, 301)));
      const peak = Math.max(...row); let runs = 0, on = false, lows = 0;
      // (un punto apagado del todo por su titileo aún enciende el umbral del 30 %; entre punto y punto baja del 20 %)
      for (const v of row) { if (!on && v > peak * 0.3) { runs++; on = true; } else if (on && v < peak * 0.2) { on = false; lows++; } }
      res.puntos = { runs, lows, expect: Math.round(360 / ((2.1 + 3 * 1.45) / 400 * 600)) };
    }
    // TRAMA: círculo relleno en la rejilla del dibujo. Por dentro lleno, sin hueco entre celdas, luminoso y
    // saturado; hacia el borde, tramado ordenado (celdas que alternan); resplandor fuera; dos tonos dentro
    {
      const c = flipTrazo.pitch(W, H), R = 150, d = shot([{ b: 'trama', c: 8, z: 4, f: true, s: 3, p: Array.from({ length: 64 }, (_, i) => [Math.cos(i / 32 * Math.PI) * 0.25, Math.sin(i / 32 * Math.PI) * 0.25]).flat() }]);
      const at = (x, y) => (y * W + x) * 4, cell = (x, y) => L(d, x * c + (c >> 1), y * c + (c >> 1));
      let inN = 0, inOn = 0, lum = 0, sat = 0, edgeN = 0, edgeOn = 0, flips = 0;
      for (let y = 1; y < H / c - 1; y++) for (let x = 1; x < W / c - 1; x++) {
        const r = Math.hypot(x * c + c / 2 - 300, y * c + c / 2 - 300) / R, v = cell(x, y);
        if (r < 0.6) {
          inN++; if (v > 40) inOn++; lum += v;
          const i = at(x * c + (c >> 1), y * c + (c >> 1)), mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); sat += mx ? (mx - mn) / mx : 0;
        } else if (r > 0.95 && r < 1.15) { edgeN++; const on = v > 80; if (on) edgeOn++; if (on !== (cell(x + 1, y) > 80)) flips++; }   // (una celda encendida pasa de 100; el resplandor solo, no)
      }
      let px = 0, dark = 0; for (let y = 240; y < 360; y++) for (let x = 240; x < 360; x++) { px++; if (L(d, x, y) < 25) dark++; }
      let halo = 0, hn = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const r = Math.hypot(x - 300, y - 300) / R; if (r > 1.25 && r < 1.32) { halo += L(d, x, y); hn++; } }
      // (el tono medio en teselas de 24 px dentro de la mancha: ¿cuánto se separan?)
      const hs = []; for (let ty = 180; ty < 420; ty += 24) for (let tx = 180; tx < 420; tx += 24) { if (Math.hypot(tx + 12 - 300, ty + 12 - 300) > R * 0.8) continue;
        let r = 0, g = 0, b = 0, n = 0; for (let y = ty; y < ty + 24; y++) for (let x = tx; x < tx + 24; x++) { const i = at(x, y); if (L(d, x, y) > 60) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } }
        if (n > 20) hs.push(hue(r / n, g / n, b / n)); }
      res.trama = { c, inner: +(inOn / inN).toFixed(3), dark: +(dark / px).toFixed(3), lum: Math.round(lum / inN), sat: +(sat / inN).toFixed(2), edge: +(edgeOn / edgeN).toFixed(2), flips: +(flips / edgeN).toFixed(2), halo: +(halo / hn).toFixed(1), tones: Math.round(Math.max(...hs) - Math.min(...hs)) };
    }
    // SECO: brochazo grueso. El rayado apenas asoma (los renglones apagados casi igual que los demás), el
    // borde de arriba sale roto e irregular, lleva dos tonos y cada celda del dibujo es de un solo color
    {
      const c = flipTrazo.pitch(W, H), d = shot([{ b: 'seco', c: 7, z: 6, s: 5, p: [-0.3, 0, 0.3, 0] }]);
      let onS = 0, onN = 0, offS = 0, offN = 0;
      for (let y = 292; y < 308; y++) for (let x = 150; x < 450; x++) { const v = L(d, x, y); if (v < 40) continue; if (Math.floor(y / c) % 3 === 2) { offS += v; offN++; } else { onS += v; onN++; } }
      const tops = []; for (let x = 160; x < 440; x += c) { let y = 262; while (y < 300 && L(d, x, y) < 50) y++; tops.push(y); }
      const mean = tops.reduce((a, b) => a + b, 0) / tops.length, sd = Math.sqrt(tops.reduce((a, b) => a + (b - mean) ** 2, 0) / tops.length);
      const hs = []; for (let tx = 150; tx < 450; tx += 20) { let r = 0, g = 0, b = 0, n = 0; for (let y = 292; y < 308; y++) for (let x = tx; x < tx + 20; x++) { const i = (y * W + x) * 4; if (L(d, x, y) > 50) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } } if (n > 30) hs.push(hue(r / n, g / n, b / n)); }
      let cells = 0, flat = 0;
      for (let y = 292; y < 308; y += c) for (let x = 150; x < 450; x += c) { if (L(d, x, y) < 50) continue; cells++; let mx = 0, mn = 255; for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const v = L(d, x - x % c + i, y - y % c + j); mx = Math.max(mx, v); mn = Math.min(mn, v); } if (mx - mn < 16) flat++; }
      res.seco = { c, rows: +((offS / offN) / (onS / onN)).toFixed(2), edgeSd: +sd.toFixed(1), tones: Math.round(Math.max(...hs) - Math.min(...hs)), grid: +(flat / cells).toFixed(2) };
    }
    // CUADROS: cuadritos planos (un solo color por cuadrito, sin rejilla ni marco), con hueco negro entre
    // ellos, de colores que corren por la fila y cambian con el paso
    {
      const c = flipTrazo.pitch(W, H), st = [{ b: 'cuadros', c: 0, z: 4, s: 9, p: [-0.3, 0, 0.3, 0] }];
      const scan = d => { const sq = []; let run = null;
        for (let x = 100; x < 500; x++) { const i = (300 * W + x) * 4, v = L(d, x, 300);
          if (v > 40) { if (!run) run = { x0: x, cols: [] }; run.cols.push([d[i], d[i + 1], d[i + 2]]); }
          else { if (run) { run.x1 = x; sq.push(run); run = null; } } }
        return sq; };
      const da = shot(st, 1000), a = scan(da), b = scan(shot(st, 1300));
      let flat = 0, gapLum = 0, gapN = 0;
      for (const r of a) { const f0 = r.cols[0]; if (r.cols.every(q => Math.abs(q[0] - f0[0]) + Math.abs(q[1] - f0[1]) + Math.abs(q[2] - f0[2]) <= 3)) flat++; }
      for (let k = 0; k + 1 < a.length; k++) for (let x = a[k].x1; x < a[k + 1].x0; x++) { gapLum += L(da, x, 300); gapN++; }
      const hues = a.map(r => hue(...r.cols[r.cols.length >> 1])), hb = b.map(r => hue(...r.cols[r.cols.length >> 1]));
      res.cuadros = { c, squares: a.length, side: a.length ? a[0].x1 - a[0].x0 : 0, flat: +(flat / a.length).toFixed(2), gap: +(gapLum / Math.max(1, gapN)).toFixed(1),
        spread: Math.round(Math.max(...hues) - Math.min(...hues)), changed: hues.filter((h, i) => hb[i] != null && Math.abs(h - hb[i]) > 6).length, of: Math.min(hues.length, hb.length) };
    }
    // VENTANA: dentro, la imagen de abajo; fuera, el negro de la capa
    {
      const d = shot([{ b: 'ventana', c: 9, z: 2, p: Array.from({ length: 48 }, (_, i) => [Math.cos(i / 24 * Math.PI) * 0.2, Math.sin(i / 24 * Math.PI) * 0.2]).flat() }]);
      const sd = sx.getImageData(0, 0, W, H).data;
      let same = 0, n = 0, outside = 0, on = 0;
      for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const r = Math.hypot(x - 300, y - 300); const i = (y * W + x) * 4;
        if (r < 100) { n++; if (Math.abs(d[i] - sd[i]) + Math.abs(d[i + 1] - sd[i + 1]) + Math.abs(d[i + 2] - sd[i + 2]) < 12) same++; }
        else if (r > 140) { on++; outside += L(d, x, y); } }
      res.ventana = { inside: +(same / n).toFixed(3), outside: +(outside / on).toFixed(2) };
    }
    flipTrazo.clear(LID);
    return res;
  });
  assert.ok(m.neon.core <= 3 * m.neon.c && m.neon.soft < 0.12 && m.neon.grid > 0.95, 'NEÓN: un píxel del dibujo, duro y en su rejilla ' + JSON.stringify(m.neon));
  assert.ok(m.neon.halo3 <= m.neon.core + 4 * m.neon.c, 'NEÓN: casi sin halo de fábrica ' + JSON.stringify(m.neon));
  assert.ok(m.neon.halo10 >= m.neon.halo3 + 6 * m.neon.c, 'NEÓN: al tope del grosor, halo de letrero ' + JSON.stringify(m.neon));
  assert.ok(m.neon.gaps >= 1 && m.neon.boil > 0.1, 'NEÓN: con cortes y pulso que tiembla ' + JSON.stringify(m.neon));
  assert.ok(Math.abs(m.puntos.runs - m.puntos.expect) <= Math.max(3, m.puntos.expect * 0.2) && m.puntos.lows >= m.puntos.runs - 2, 'PUNTOS: puntos sueltos ' + JSON.stringify(m.puntos));
  assert.ok(m.trama.inner > 0.97 && m.trama.dark < 0.02, 'TRAMA: llena por dentro y sin hueco entre celdas ' + JSON.stringify(m.trama));
  assert.ok(m.trama.lum > 120 && m.trama.sat > 0.45, 'TRAMA: núcleo luminoso y saturado ' + JSON.stringify(m.trama));
  assert.ok(m.trama.edge > 0.1 && m.trama.edge < 0.85 && m.trama.flips > 0.2, 'TRAMA: el borde se deshace en tramado ' + JSON.stringify(m.trama));
  assert.ok(m.trama.halo > 1.5 && m.trama.tones > 18, 'TRAMA: resplandor detrás y dos tonos dentro ' + JSON.stringify(m.trama));
  assert.ok(m.seco.rows > 0.7, 'SECO: el rayado apenas asoma ' + JSON.stringify(m.seco));
  assert.ok(m.seco.edgeSd > m.seco.c * 0.6 && m.seco.tones > 12 && m.seco.grid > 0.85, 'SECO: mancha de borde roto, dos tonos, píxel duro ' + JSON.stringify(m.seco));
  assert.ok(m.cuadros.squares >= 8 && m.cuadros.flat > 0.95 && m.cuadros.gap < 3, 'CUADROS: planos y separados ' + JSON.stringify(m.cuadros));
  assert.ok(m.cuadros.spread > 25 && m.cuadros.changed >= m.cuadros.of * 0.5, 'CUADROS: de colores que cambian en el bucle ' + JSON.stringify(m.cuadros));
  assert.ok(m.ventana.inside > 0.95 && m.ventana.outside < 4, 'VENTANA: recorta la imagen sobre negro ' + JSON.stringify(m.ventana));
  step('cada pincel con su estructura medida', m);

  // 3 · Bucle: el collage entero a t, t + 2,4 s (igual) y t + 300 ms (otro); costo por cuadro a 640 × 480.
  const loop = await page.evaluate(async collage => {
    const LID = '__bucle', strokes = eval(collage);
    flipTrazo.clear(LID); for (const s of strokes) flipTrazo.add(LID, s);
    const frame = (t, W = 640, H = 480) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
      FLIP_STEP_ENGINES.trazo.renderStep(c, x, { id: LID, fondo: true }, null, t); return { c, d: x.getImageData(0, 0, W, H).data }; };
    const diff = (a, b) => { let n = 0, mx = 0; for (let i = 0; i < a.length; i += 4) { const v = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); if (v > 6) n++; mx = Math.max(mx, v); } return { frac: n / (a.length / 4), max: mx }; };
    const a = frame(5000), b = frame(5000 + flipTrazo.LOOP), c = frame(5300);
    const lit = (() => { let n = 0; for (let i = 0; i < a.d.length; i += 4) if (a.d[i] + a.d[i + 1] + a.d[i + 2] > 60) n++; return n / (a.d.length / 4); })();
    const times = [];
    for (let k = 0; k < 40; k++) { const t0 = performance.now(); frame(7000 + k * 41.7); times.push(performance.now() - t0); }
    times.sort((x, y) => x - y);
    flipTrazo.clear(LID);
    return { strokes: strokes.length, same: diff(a.d, b.d), next: diff(a.d, c.d), lit: +lit.toFixed(3), ms: { median: +times[20].toFixed(2), p90: +times[36].toFixed(2) } };
  }, COLLAGE);
  assert.ok(loop.same.max === 0, 'el cuadro t y el t + 2,4 s son el mismo: ' + JSON.stringify(loop.same));
  assert.ok(loop.next.frac > 0.003, 'a los 300 ms el dibujo ya cambió: ' + JSON.stringify(loop.next));
  assert.ok(loop.lit > 0.05, 'el collage pinta: ' + loop.lit);
  step('vida en bucle de 2,4 s; costo del collage a 640 × 480', loop);
  if (evid) {
    const frames = await page.evaluate(async collage => {
      const LID = '__evid', strokes = eval(collage); flipTrazo.clear(LID); for (const s of strokes) flipTrazo.add(LID, s);
      const out = [];
      for (let k = 0; k < 72; k++) { const c = document.createElement('canvas'); c.width = 600; c.height = 600; const x = c.getContext('2d');
        FLIP_STEP_ENGINES.trazo.renderStep(c, x, { id: LID, fondo: true }, null, 10000 + k * 100 / 3); out.push(c.toDataURL('image/png')); }
      flipTrazo.clear(LID); return out;
    }, COLLAGE);
    const dir = path.join(evid, 'collage-cuadros');
    fs.mkdirSync(dir, { recursive: true });
    frames.forEach((url, k) => saveDataUrl(path.join(dir, 'f_' + String(k).padStart(4, '0') + '.png'), url));
    step('evidencia: 72 cuadros del collage (un bucle a 30 cuadros/s)', { dir });
  }

  // 4 · DESHACER, BORRAR, MOVER, FONDO NEGRO, apagar la capa, orden de capas.
  // (v136: DESHACER es el global de ESTUDIO, siempre a la vista sobre el lienzo —el del panel de TRAZO ya no se
  //  enseña en el teléfono—, y MOVER es tocar el trazo y arrastrarlo: LISTO deja de dibujar y el trazo se elige
  //  con el dedo. Lo que se comprueba es lo mismo: qué quita y qué devuelve, que se arrastra el trazo tocado,
  //  que pasa al frente y que queda elegido.)
  const movil = await page.evaluate(() => flipEstudio.estado().movil);
  const DESHACER = '#estudioDeshacer';
  await tap(page, DESHACER);
  assert.equal(await count(page, id), 3, 'DESHACER quita el último trazo');
  await tap(page, pill('borrar'));
  assert.equal(await count(page, id), 0, 'BORRAR sin trazo elegido vacía la capa');
  await tap(page, DESHACER);
  assert.equal(await count(page, id), 3, 'DESHACER devuelve la capa entera');
  await tap(page, movil ? '#estudioDibujar' : pill('mover'));   // LISTO (teléfono) · MOVER (computadora, como siempre)
  await page.waitForTimeout(400);                                // (sin las herramientas, el lienzo crece: se le deja asentarse)
  const before = (await page.evaluate(i => flipTrazo.strokes(i), id)).find(s => s.b === 'trama');
  await drag(page, [[0.35, 0.65], [0.42, 0.62], [0.5, 0.6]]);
  const moved = await page.evaluate(i => ({ list: flipTrazo.strokes(i), sel: flipEstudio.estado().movil ? (flipEstudio.estado().obj || {}).sid : flipTrazo.state().sel }), id);
  const after = moved.list.find(s => s.b === 'trama');
  assert.ok(after.dx > before.dx + 0.05, 'MOVER arrastra el trazo tocado: ' + JSON.stringify({ before: before.dx, after: after.dx }));
  assert.equal(moved.list[moved.list.length - 1].b, 'trama', 'lo movido pasa al frente');
  assert.equal(moved.sel, after.id, 'queda elegido');
  await tap(page, DESHACER);
  assert.equal((await page.evaluate(i => flipTrazo.strokes(i), id)).find(s => s.b === 'trama').dx, before.dx, 'DESHACER devuelve el trazo a su sitio');
  // (v137: en el teléfono FONDO NEGRO ya no está entre las herramientas de dibujar —el fondo de color liso es el
  //  FONDO de ESTUDIO—: es una ficha de la hoja de la capa de dibujo, que se abre tocando su miniatura)
  if (movil) {
    await tap(page, '#estudioTira .es-tile[data-i="0"]');
    await page.waitForSelector('#editLayersList [data-es-ac="fondonegro"][data-i="0"]', { state: 'visible', timeout: 5000 });
    await tap(page, '#editLayersList [data-es-ac="fondonegro"][data-i="0"]');
  } else {
    await tap(page, pill('mover'));   // suelta MOVER
    await page.waitForSelector(pill('fondo'), { state: 'visible', timeout: 5000 });
    await tap(page, pill('fondo'));
  }
  await page.waitForTimeout(400);
  const black = await page.evaluate(() => ({ fondo: editSteps.find(s => s.engine === 'trazo').params.fondo, corner: FlipKit.stats(editCanvas, [0, 0, 0.06, 0.06]) }));
  assert.ok(black.fondo === true && black.corner.r + black.corner.g + black.corner.b < 30, 'FONDO NEGRO: la capa pinta sobre negro ' + JSON.stringify(black));
  if (evid) await page.screenshot({ path: path.join(evid, 'ui-fondo-negro.png'), scale: 'css' });
  // (apagada la capa, el dedo ya no dibuja)
  // (v136: en el teléfono las teclas de la capa son la cabeza de su hoja; abrir otra capa es tocar su miniatura en
  //  la tira. v137: sin pantalla completa al dibujar, la hoja de la capa ya está abierta.)
  await tap(page, '#editLayersList [data-act="bypass"][data-i="0"]');
  await drag(page, [[0.2, 0.8], [0.3, 0.85], [0.4, 0.8]]);
  assert.equal(await count(page, id), 3, 'con la capa apagada el visor no dibuja');
  await tap(page, '#editLayersList [data-act="bypass"][data-i="0"]');
  // orden: una capa CAM debajo y luego encima del dibujo
  if (movil) await tap(page, '#estudioMas');
  await tap(page, '#btnEditAddCam');
  await tap(page, '#editLayersList [data-act="up"][data-i="1"]');
  const order = await page.evaluate(() => editSteps.map(s => s.engine));
  assert.deepEqual(order, ['cam', 'trazo'], 'la capa TRAZO se ordena con las demás');
  // (v137, teléfono: tocar la miniatura de la capa de dibujo la elige; su hoja ofrece DIBUJAR; LISTO deja de dibujar)
  if (movil) await tap(page, '#estudioTira .es-tile[data-i="1"]');
  await tap(page, '#editLayersList [data-act="trazotoggle"][data-i="1"]');
  await page.waitForSelector('.trazo-panel', { state: 'visible', timeout: 5000 });
  if (movil) { await tap(page, '#estudioDibujar'); await tap(page, '#estudioTira .es-tile[data-i="0"]'); }
  await tap(page, '#editLayersList [data-act="remove"][data-i="0"]');
  if (movil) await tap(page, '#estudioTira .es-tile[data-i="0"]');
  await tap(page, '#editLayersList [data-act="trazotoggle"][data-i="0"]');
  await page.waitForSelector('.trazo-panel', { state: 'visible', timeout: 5000 });
  step('DESHACER, BORRAR, MOVER, FONDO NEGRO, apagar y ordenar', { orden: order, movido: +(after.dx - before.dx).toFixed(3) });

  // 5 · Texturas guardadas: una biblioteca de mentira con una textura de cuadros de dos colores.
  await page.evaluate(() => {
    const tile = document.createElement('canvas'); tile.width = tile.height = 64;
    const x = tile.getContext('2d');
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = (i + j) & 1 ? '#f04020' : '#20d0f0'; x.fillRect(i * 8, j * 8, 8, 8); }
    window.flipTexturas = {
      list: async () => [{ id: 'prueba-1', nombre: 'damero', fecha: Date.now(), w: 64, h: 64, continua: true, rasgos: {} }],
      bitmap: async (id, lado) => createImageBitmap(tile, { resizeWidth: lado, resizeHeight: lado }),
      get: async id => ({ id }),
    };
    window.dispatchEvent(new Event('flip-texturas'));
  });
  await page.waitForSelector(pill('textura', 'prueba-1'), { state: 'visible', timeout: 5000 });
  await page.waitForFunction(() => flipTrazo.textures().loaded.includes('prueba-1'), null, { timeout: 5000 });
  await tap(page, pill('textura', 'prueba-1'));
  await drag(page, oval(0.55, 0.74, 0.1, 0.1));   // (abajo: arriba a la derecha hay teclas de otras funciones sobre el visor)
  const tex = await page.evaluate(i => { const list = flipTrazo.strokes(i); return list[list.length - 1]; }, id);
  assert.ok(tex.b === 'tex' && tex.tx === 'prueba-1' && tex.f, 'la forma se pinta con la textura guardada: ' + JSON.stringify(tex));
  const texLook = await page.evaluate(() => {
    const LID = '__tex'; flipTrazo.clear(LID);
    flipTrazo.add(LID, { b: 'tex', tx: 'prueba-1', f: true, z: 3, p: [-0.3, -0.3, 0.3, -0.3, 0.3, 0.3, -0.3, 0.3] });
    const c = document.createElement('canvas'); c.width = 600; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true });
    FLIP_STEP_ENGINES.trazo.renderStep(c, x, { id: LID, fondo: true }, null, 1000);
    const d = x.getImageData(150, 150, 300, 300).data; let red = 0, cyan = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { n++; if (d[i] > 150 && d[i + 2] < 120) red++; else if (d[i + 2] > 150 && d[i] < 120) cyan++; }
    flipTrazo.clear(LID);
    return { red: +(red / n).toFixed(2), cyan: +(cyan / n).toFixed(2) };
  });
  assert.ok(texLook.red > 0.3 && texLook.cyan > 0.3, 'el relleno repite la textura: ' + JSON.stringify(texLook));
  step('texturas guardadas como pincel y relleno', { tecla: 'prueba-1', relleno: texLook });

  // 6 · La foto y el video de ESTUDIO llevan el dibujo. (MOVER con un trazo elegido: su marco no sale en la toma.)
  // (v136, teléfono: LISTO, el trazo se elige tocándolo —su contorno es de la página, no del lienzo—. v137: LISTO
  //  ya deja el disparador a la vista.)
  await tap(page, movil ? '#estudioDibujar' : pill('mover'));
  await page.waitForTimeout(400);
  await drag(page, [[0.35, 0.65], [0.35, 0.65]]);
  const selected = await page.evaluate(() => flipEstudio.estado().movil ? (flipEstudio.estado().obj || {}).sid : flipTrazo.state().sel);
  assert.ok(selected, 'hay un trazo elegido');
  await page.evaluate(() => flipTrazo.resetStats());
  await page.waitForTimeout(1500);
  const live = await page.evaluate(() => flipTrazo.stats());
  const photo = await download(page, () => tap(page, '#deckShutter'), 'trazo-foto');
  const pic = await page.evaluate(async ({ b64 }) => {
    const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
    const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0);
    const view = document.createElement('canvas'); view.width = editCanvas.width; view.height = editCanvas.height; view.getContext('2d').drawImage(editCanvas, 0, 0);
    const nat = _editSourceDims(), want = _estudioMedida(nat.w, nat.h, 'foto');
    return { w: bm.width, h: bm.height, want, corr: FlipKit.correlation(FlipKit.luma(c, null, [48, 36]), FlipKit.luma(view, null, [48, 36])), corner: FlipKit.stats(c, [0, 0, 0.05, 0.05]), lit: FlipKit.stats(c, [0, 0, 1, 1]) };
  }, { b64: fs.readFileSync(photo).toString('base64') });
  assert.deepEqual([pic.w, pic.h], [pic.want.w, pic.want.h], 'la foto sale a la medida de la fuente');
  assert.ok(pic.corr > 0.8, 'la foto es el dibujo de la vista: ' + pic.corr);
  assert.ok(pic.corner.r + pic.corner.g + pic.corner.b < 30, 'sobre el fondo negro de la capa (sin el marco de MOVER)');
  await tap(page, '#deckModeSwitch');
  await page.waitForTimeout(300);
  await tap(page, '#deckShutter');
  await page.waitForFunction(() => _editRecDims && editCanvas.width === _editRecDims.w, null, { timeout: 10000 });
  await page.waitForTimeout(2800);
  const clip = await download(page, () => tap(page, '#deckShutter'), 'trazo-video');
  const info = probe(clip), v = info.streams.find(s => s.codec_type === 'video');
  assert.ok(+info.format.duration > 1.5 && v.width > 0, 'el video se guarda: ' + JSON.stringify({ d: info.format.duration, w: v.width, h: v.height }));
  const frames = [0.4, 0.7].map((t, k) => { const f = path.join(out, 'vf' + k + '.png'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', String(t), '-i', clip, '-frames:v', '1', '-vf', 'scale=160:-2', f]); return fs.readFileSync(f); });
  assert.ok(Buffer.compare(frames[0], frames[1]) !== 0, 'el video lleva la vida del dibujo (dos cuadros distintos)');
  await page.waitForFunction(() => !_editRecDims, null, { timeout: 10000 });
  await tap(page, '#deckModeSwitch');
  step('foto y video de ESTUDIO con el dibujo', { foto: pic.w + 'x' + pic.h, igualVista: +pic.corr.toFixed(3), video: v.width + 'x' + v.height, s: +(+info.format.duration).toFixed(2), vista: live });

  // 7 · Se guarda: al volver, la capa y sus trazos siguen ahí.
  const kept = await count(page, id);
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); delete window.flipTexturas; });
  assert.deepEqual(errors, [], 'sin errores de página');
  await page.reload();
  await tap(page, '#btnSplashOriginal');
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  await module(page, 'edit');
  await page.waitForFunction(() => activeTab === 'edit' && editRunning, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  const back = await page.evaluate(i => ({ steps: editSteps.map(s => s.engine + ':' + (s.params && s.params.id || '')), n: flipTrazo.strokes(i).length, fondo: (editSteps.find(s => s.engine === 'trazo') || { params: {} }).params.fondo }), id);
  assert.ok(back.steps.includes('trazo:' + id), 'la capa TRAZO vuelve: ' + JSON.stringify(back.steps));
  assert.equal(back.n, kept, 'con todos sus trazos');
  assert.equal(back.fondo, true, 'y su fondo negro');
  step('se guarda en el aparato', { capas: back.steps, trazos: back.n });
  assert.deepEqual(errors, [], 'sin errores de página');
  await browser.close();
  console.log('trazo OK · ' + ENGINE + ' · ' + out);
})().catch(error => { console.error(error); process.exit(1); });
