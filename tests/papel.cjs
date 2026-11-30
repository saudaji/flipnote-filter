// PAPEL (docs/papel.js, v138 · prototipo): el papel de la estampilla CREMA como material. Se mide:
//   1 · el relieve existe y tiene estructura de fibra: en lo fino de la altura horneada, casillas con más dirección
//       (tensor de estructura) que un ruido sin ella y un sentido de fabricación; y es casi liso (papel de máquina
//       calandrado: menos pendiente que el papel artesanal de la 1.ª pasada, que queda detrás de PAPEL_TIPO)
//   2 · la luz: de dos lados opuestos, el papel cambia (y lo que cambia es lo que dicen sus normales); con la misma
//       luz, el mismo cuadro punto por punto
//   3 · quieto si el aparato está quieto: con el sensor de orientación temblando como el de verdad (±0,3°), los
//       cuadros del visor son idénticos; al inclinar, cambian; al parar, vuelven a quedarse quietos
//   4 · la tinta: en las plenas quedan poros (puntitos aislados); DESGASTE 0 no quita tinta; 50 y 100 quitan más,
//       en manchas mayores, y la letra hundida aguanta más que la imagen
//   5 · la foto (ALTA) sale como el visor, con la luz del momento
//   6 · cada estampilla (semilla) tiene su papel; la misma semilla, el mismo
//   7 · la llave: con 'plano', CREMA, NEGRA y SOL salen como en la versión publicada punto por punto (la app
//       servida desde git, ref FLIP_REF, por defecto origin/main); también en el laboratorio.
//   8 · lo que cuesta: horneado (repartido en el visor, de un tirón en la foto) y cada cuadro, antes y ahora
//   9 · en la computadora, el cursor sobre el visor es la lámpara; quieto o fuera del visor, nada se mueve
//  10 · las puntas de los dientes: desgarradas y suaves, con fibras que asoman; sin damero ni puntos sueltos
//  11 · el visor a la densidad del aparato con la CREMA física (y la DSI idéntica al volver)
//  12 · el SOL también lleva el papel físico: sus rayos son papel sin tinta
//   FLIP_URL=http://127.0.0.1:8760 node tests/papel.cjs [--shots carpeta]      (FLIP_ENGINE=webkit para Safari)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, saveDataUrl, URL: FLIP_URL, ENGINE } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const REPO = path.join(__dirname, '..');
const REF = process.env.FLIP_REF || 'origin/main';
const tap = (page, selector) => ENGINE === 'webkit' ? page.locator(selector).dispatchEvent('click') : page.locator(selector).click();

const KIT = () => {
  window.PapelKit = {
    set(o = {}) {
      stampPaletteMode = o.palette || 'ARCOIRIS'; stampFrameMode = o.frame || 'ON'; stampNameText = o.name || '';
      stampInkVal = o.ink ?? 58; stampPaperVal = o.paper ?? 28; stampEngraveVal = o.engrave ?? 62; stampDetailVal = o.detail ?? 54;
      stampWearVal = o.wear ?? 50; stampPostmarkMode = o.post || 'ON';
    },
    // Un cuadro de la estampilla por el camino de la foto (a la medida pedida, de un tirón).
    render(o = {}) {
      const c = document.createElement('canvas'); c.width = o.w || 1024; c.height = o.h || 768;
      const src = FlipKit.paint(o.scene || 'portrait', 0, null);
      _renderCamEngineFrame(src, src.width, src.height, c.getContext('2d'), false, { path: 'capture', family: 'PRENSA', variant: o.v || 'ENGR', now: 1e6 + (o.i || 0) * 41, outW: c.width, outH: c.height });
      return c;
    },
    luma(c) {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, L = new Float32Array(c.width * c.height);
      for (let i = 0, p = 0; p < L.length; i += 4, p++) L[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return L;
    },
    texLuma(t) { const L = new Float32Array(t.w * t.h); for (let i = 0, p = 0; p < L.length; i += 4, p++) L[p] = 0.299 * t.data[i] + 0.587 * t.data[i + 1] + 0.114 * t.data[i + 2]; return L; },
    corr(a, b, mask) {
      let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let i = 0; i < a.length; i++) { if (mask && !mask[i]) continue; n++; sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
      const ma = sa / n, mb = sb / n, va = saa / n - ma * ma, vb = sbb / n - mb * mb;
      return va * vb > 0 ? (sab / n - ma * mb) / Math.sqrt(va * vb) : 0;
    },
    same(a, b) {
      const da = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, db = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
      let diff = 0; for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2]) diff++;
      return diff;
    },
    coarse(canvas, cols, rows) {
      const w = canvas.width, h = canvas.height, L = PapelKit.luma(canvas);
      const sum = new Float64Array(cols * rows), count = new Float64Array(cols * rows);
      for (let y = 0; y < h; y++) { const row = Math.min(rows - 1, Math.floor(y * rows / h)) * cols; for (let x = 0; x < w; x++) { const k = row + Math.min(cols - 1, Math.floor(x * cols / w)); sum[k] += L[y * w + x]; count[k]++; } }
      return Array.from(sum, (v, i) => v / count[i]);
    },
    // Casillas de papel limpio (sin tinta) dentro del sello, según el albedo horneado.
    paperCells(alb, R, u, cell) {
      const W = alb.w, d = alb.data, out = [];
      for (let y0 = Math.ceil(R.y + 4 * u); y0 + cell < R.y + R.h - 4 * u; y0 += cell) for (let x0 = Math.ceil(R.x + 4 * u); x0 + cell < R.x + R.w - 4 * u; x0 += cell) {
        let ok = true;
        for (let y = y0; y < y0 + cell && ok; y += 2) for (let x = x0; x < x0 + cell; x += 2) { const i = 4 * (y * W + x); if (d[i + 3] < 250 || 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 170) { ok = false; break; } }
        if (ok) out.push([x0, y0]);
      }
      return out;
    },
    tensor(h, W, x0, y0, cell) {
      let a = 0, b = 0, c = 0;
      for (let y = y0 + 1; y < y0 + cell - 1; y++) for (let x = x0 + 1; x < x0 + cell - 1; x++) {
        const gx = h[y * W + x + 1] - h[y * W + x - 1], gy = h[(y + 1) * W + x] - h[(y - 1) * W + x];
        a += gx * gx; b += gx * gy; c += gy * gy;
      }
      const tr = a + c;
      return { coh: tr > 0 ? Math.sqrt((a - c) ** 2 + 4 * b * b) / tr : 0, ang: 0.5 * Math.atan2(2 * b, a - c), e: tr };
    },
    hash(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261; for (let i = 0; i < d.length; i += 7) h = Math.imul(h ^ d[i], 16777619); return h >>> 0; },
    small(canvas, w = 640) { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * canvas.height / canvas.width); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85); },
  };
};

// La app tal como está publicada (FLIP_REF), servida desde git sin tocar el disco.
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2', mp3: 'audio/mpeg', wav: 'audio/wav', wasm: 'application/wasm' };
async function routeRef(context) {
  const cache = new Map();
  await context.route(new RegExp('^' + FLIP_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(/|$)'), route => {
    const u = new URL(route.request().url());
    let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    let body = cache.get(rel);
    if (body === undefined) { try { body = execFileSync('git', ['-C', REPO, 'show', REF + ':docs/' + rel], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (_) { body = null; } cache.set(rel, body); }
    if (!body) return route.fulfill({ status: 404, body: 'no existe en ' + REF });
    route.fulfill({ status: 200, body, headers: { 'content-type': MIME[(rel.split('.').pop() || '').toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' } });
  });
}
// Huellas de la batería de comparación (estampillas con semilla fija), en la página que se le pase.
const BATERIA = async (page, plano) => page.evaluate(async plano => {
  await document.fonts.ready;
  if (plano && window.flipEstampilla && flipEstampilla.material) flipEstampilla.material('plano');
  const out = {};
  const fixtures = [];
  for (const v of ['ENGR', 'INK', 'ISSUE']) for (const [w, h] of [[1024, 768], [768, 1024]]) for (const wear of [0, 50, 100]) {
    fixtures.push({ name: v + ' ' + w + 'x' + h + ' d' + wear, v, w, h, wear });
  }
  for (const pliego of ['1', 'HOJA']) fixtures.push({ name: 'LAB ' + pliego, pliego, w: 840, h: 1080 });
  for (const { name, v, w, h, wear, pliego } of fixtures) {
    FlipKit.hold(0x2468ace);
    stampPaletteMode = 'ARCOIRIS'; stampFrameMode = 'ON'; stampNameText = ''; stampInkVal = 58; stampPaperVal = 28; stampEngraveVal = 62; stampWearVal = wear; stampPostmarkMode = 'ON';
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const src = FlipKit.paint('roomLit', 0, null), g = c.getContext('2d');
    if (pliego) {
      const plantillas = ['DIAGONAL', 'ESCALON', 'SOL', 'HORIZONTE', 'ESPACIO', 'PRISMA'];
      const stamps = plantillas.map((plantilla, i) => ({ ...flipEtiqueta.defaults(), plantilla, seed: 75 + i, papel: i % 2 ? 'NEGRO' : 'CREMA', foto: 'SI' }));
      flipLab.paint(g, w, h, { pliego, stamps }, src, { still: true });
    } else _renderCamEngineFrame(src, src.width, src.height, g, false, { path: 'capture', family: 'PRENSA', variant: v, now: 1e6, outW: w, outH: h });
    const d = c.getContext('2d').getImageData(0, 0, w, h).data;
    const buf = await crypto.subtle.digest('SHA-256', d.buffer);
    // (y una firma fina: la luz media de casillas de 8 × 8 puntos, para el motor que no repite bit a bit)
    const cols = w / 8, rows = h / 8, sig = new Float32Array(cols * rows);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 4 * (y * w + x); sig[((y / 8) | 0) * cols + ((x / 8) | 0)] += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 64; }
    out[name] = { h: Array.from(new Uint8Array(buf).slice(0, 8), x => x.toString(16).padStart(2, '0')).join(''), sig: Array.from(sig, x => Math.round(x * 100) / 100) };
  }
  return out;
}, plano);

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { boot: ENGINE !== 'webkit' });
    if (ENGINE === 'webkit') { await tap(page, '#btnSplashOriginal'); await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
    await page.addInitScript(KIT);
    await page.evaluate(KIT);
    await page.evaluate(async () => { await document.fonts.ready; FlipKit.hold(); PapelKit.set(); flipEstampilla.material(); flipPapel.luz('fija'); });
    const fab = await page.evaluate(() => ({ fabrica: flipEstampilla.material(), ready: (PapelKit.render(), flipPapel.state().ready), papel: flipEstampilla.state().papel }));
    assert.ok(fab.fabrica === 'fisico' && fab.ready && fab.papel === 'fisico', 'de fábrica, la CREMA lleva el papel físico, por la gráfica: ' + JSON.stringify(fab));

    // ── 1 · El relieve existe y tiene estructura de fibra ──
    const rel = await page.evaluate(() => {
      FlipKit.hold(); PapelKit.set({ wear: 0 });
      PapelKit.render({ w: 1920, h: 1440 });
      const t = flipPapel.textura('alt'), alb = flipPapel.textura('alb'), W = t.w, H = t.h, R = t.R, u = t.u;
      const h0 = new Float32Array(W * H), h = new Float32Array(W * H);
      for (let p = 0; p < h0.length; p++) h0[p] = t.data[4 * p] + t.data[4 * p + 1] / 255;
      // (las fibras viven en la escala fina —la cáscara del papel encolado, en la gruesa—: se mira la altura menos
      //  su media de 5 × 5 puntos)
      for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { let a = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) a += h0[(y + j) * W + x + i]; h[y * W + x] = h0[y * W + x] - a / 25; }
      const cell = Math.round(2.2 * u), cells = PapelKit.paperCells(alb, R, u, cell);
      // un ruido sin dirección del mismo tamaño de grano, como referencia
      const ref = new Float32Array(W * H), raw = new Float32Array(W * H);
      let s = 12345; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
      for (let p = 0; p < raw.length; p++) raw[p] = rnd();
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { let a = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) a += raw[(y + j) * W + x + i]; ref[y * W + x] = a; }
      for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { let a = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) a += ref[(y + j) * W + x + i]; raw[y * W + x] = ref[y * W + x] - a / 25; }
      ref.set(raw);
      let coh = 0, cohRef = 0, sx = 0, sy = 0, sw = 0, rx = 0, ry = 0, rw = 0, m = 0, mm = 0, n = 0;
      for (const [x0, y0] of cells) {
        const a = PapelKit.tensor(h, W, x0, y0, cell), b = PapelKit.tensor(ref, W, x0, y0, cell);
        coh += a.coh; cohRef += b.coh;
        sx += Math.cos(2 * a.ang) * a.coh; sy += Math.sin(2 * a.ang) * a.coh; sw += a.coh;
        rx += Math.cos(2 * b.ang) * b.coh; ry += Math.sin(2 * b.ang) * b.coh; rw += b.coh;
        for (let y = y0; y < y0 + cell; y++) for (let x = x0; x < x0 + cell; x++) { const v = h0[y * W + x]; m += v; mm += v * v; n++; }
      }
      const mean = m / n;
      // casi liso: la pendiente media del papel de estampilla frente al papel artesanal (el de la 1.ª pasada)
      const pendiente = () => { const t2 = flipPapel.textura('nrm'); let a = 0, k = 0; for (const [x0, y0] of cells) for (let y = y0; y < y0 + cell; y += 2) for (let x = x0; x < x0 + cell; x += 2) { const i = 4 * (y * W + x); a += Math.hypot(t2.data[i] / 127.5 - 1, t2.data[i + 1] / 127.5 - 1); k++; } return a / k; };
      const pEst = pendiente();
      flipPapel.tipo('artesanal'); PapelKit.render({ w: 1920, h: 1440 }); const pArt = pendiente(); flipPapel.tipo();
      return { celdas: cells.length, coherencia: +(coh / cells.length).toFixed(3), ruido: +(cohRef / cells.length).toFixed(3), sentido: +(Math.hypot(sx, sy) / sw).toFixed(3),
        sentidoRuido: +(Math.hypot(rx, ry) / rw).toFixed(3), std: +Math.sqrt(mm / n - mean * mean).toFixed(2), pendiente: +pEst.toFixed(3), pendienteArtesanal: +pArt.toFixed(3), u: +u.toFixed(2) };
    });
    assert.ok(rel.celdas > 60, 'hay papel limpio para medir: ' + JSON.stringify(rel));
    assert.ok(rel.std > 6, 'el papel tiene relieve (desviación de la altura, en 1/255): ' + JSON.stringify(rel));
    assert.ok(rel.coherencia > rel.ruido * 1.1, 'en lo fino es de fibras: casillas con más dirección que un ruido sin ella: ' + JSON.stringify(rel));
    assert.ok(rel.sentido > 0.12 && rel.sentido > 3 * rel.sentidoRuido, 'con un sentido de fabricación (las direcciones no se reparten parejas): ' + JSON.stringify(rel));
    assert.ok(rel.pendiente < 0.7 * rel.pendienteArtesanal, 'y casi liso: papel de máquina calandrado, no hecho a mano: ' + JSON.stringify(rel));
    step('el relieve existe, es de fibra corta orientada y casi liso (frente a un ruido sin dirección y al papel artesanal)', rel);

    // ── 2 · La luz cambia la imagen según su dirección, y lo que cambia es lo que dicen las normales ──
    const luz = await page.evaluate(() => {
      FlipKit.hold(); PapelKit.set({ wear: 50 });
      const at = (az, el) => { flipPapel.luz({ az, el }); return PapelKit.render(); };
      const A = at(225, 25), A2 = at(225, 25), B = at(45, 25);
      const nrm = flipPapel.textura('nrm'), alb = flipPapel.textura('alb'), R = nrm.R, u = nrm.u, W = nrm.w;
      const LA = [Math.cos(225 * Math.PI / 180) * Math.cos(25 * Math.PI / 180), Math.sin(225 * Math.PI / 180) * Math.cos(25 * Math.PI / 180), Math.sin(25 * Math.PI / 180)];
      const LB = [-LA[0], -LA[1], LA[2]];
      const la = PapelKit.luma(A), lb = PapelKit.luma(B), d = [], pr = [];
      let ma = 0, mb = 0, n = 0;
      for (const [x0, y0] of PapelKit.paperCells(alb, R, u, 16)) for (let y = y0; y < y0 + 16; y++) for (let x = x0; x < x0 + 16; x++) {
        const i = y * W + x, o = 4 * i, nx = nrm.data[o] / 127.5 - 1, ny = -(nrm.data[o + 1] / 127.5 - 1), nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
        const sA = Math.max(0, nx * LA[0] + ny * LA[1] + nz * LA[2]), sB = Math.max(0, nx * LB[0] + ny * LB[1] + nz * LB[2]);
        d.push(la[i] - lb[i]); pr.push(sA - sB); ma += la[i]; mb += lb[i]; n++;
      }
      let abs = 0; for (const v of d) abs += Math.abs(v);
      return { mismaLuz: PapelKit.same(A, A2), cambio: +(abs / n).toFixed(2), media: [+(ma / n).toFixed(1), +(mb / n).toFixed(1)], normales: +PapelKit.corr(Float32Array.from(d), Float32Array.from(pr)).toFixed(3), puntos: n };
    });
    assert.equal(luz.mismaLuz, 0, 'con la misma luz, el mismo cuadro punto por punto');
    assert.ok(luz.cambio > 3, 'de un lado y del contrario, el papel cambia: ' + JSON.stringify(luz));
    assert.ok(Math.abs(luz.media[0] - luz.media[1]) < 6, 'sin cambiar su nivel (la luz mueve el relieve, no la exposición): ' + JSON.stringify(luz));
    assert.ok(luz.normales > 0.5, 'y lo que cambia es lo que dicen sus normales: ' + JSON.stringify(luz));
    step('la luz: de un lado y del otro cambia el relieve; con la misma, nada', luz);

    // ── 3 · Quieto si el aparato está quieto (el visor, con el sensor como el de verdad) ──
    const q3 = await page.evaluate(async () => {
      FlipKit.hold(); PapelKit.set({ wear: 50 }); flipPapel.luz('fija');
      FlipKit.select('PRENSA', 'ENGR');
      const raf = () => new Promise(r => requestAnimationFrame(r));
      let t = 1000;
      const visor = () => FlipKit.frame('portrait', 0, 2e6);
      for (let i = 0; i < 40; i++) { await raf(); visor(); }                  // (el horneado del visor, por pasos)
      const ruido = () => (Math.random() - 0.5) * 0.6;                       // ±0,3°
      const hashes = [], cambios0 = flipPapel.luz().cambios;
      for (let i = 0; i < 30; i++) { flipPapel.sensor(50 + ruido(), ruido(), t += 16); await raf(); visor(); hashes.push(PapelKit.hash(display)); }
      const quietos = new Set(hashes.slice(2)).size, cambiosRuido = flipPapel.luz().cambios - cambios0;
      // inclinar 14° hacia un lado, en un tramo
      const tilt = [];
      for (let i = 1; i <= 8; i++) { flipPapel.sensor(50, i * 14 / 8, t += 16); await raf(); visor(); tilt.push(PapelKit.hash(display)); }
      const moving = new Set(tilt).size;
      const after = [];
      for (let i = 0; i < 60; i++) { flipPapel.sensor(50 + ruido(), 14 + ruido(), t += 16); await raf(); visor(); after.push(PapelKit.hash(display)); }
      const ult = new Set(after.slice(-15)).size;
      const dir = flipPapel.luz().dir;
      flipPapel.luz('fija');
      return { quietos, cambiosRuido, moving, ult, dir };
    });
    assert.equal(q3.quietos, 1, 'con el aparato quieto (el sensor tiembla ±0,3°), el visor no cambia ni un punto: ' + JSON.stringify(q3));
    assert.ok(q3.moving >= 4, 'al inclinar, la luz se mueve: ' + JSON.stringify(q3));
    assert.equal(q3.ult, 1, 'y al parar, vuelve a quedarse quieto: ' + JSON.stringify(q3));
    step('quieto con el aparato quieto; se mueve al inclinar; se detiene al parar', q3);

    // ── 4 · La tinta: poros en las plenas; DESGASTE 0 no quita tinta ──
    // Se mide en el material, sin la luz (un brillo de la tinta no es tinta que falta): la letra en el albedo
    // horneado; la imagen, en cuánta tinta acepta el papel en su ventana. Poro: un puntito aislado sin tinta (menos
    // de ~0,1 mm: ~0,35 u de lado), donde la plancha no llegó; con DESGASTE 0 no hay nada más. Con desgaste, la tinta
    // que estuvo (con 0) y se fue: más cuanto más, y en manchas mayores que un poro.
    const tinta = await page.evaluate(() => {
      const W = 1920, H = 1440, R = _stampPaperRect(W, H, true), u = Math.min(R.w, R.h) / 100;
      const B = flipEstampilla.windowOf('ENGR', W, H).box, poroMax = Math.PI * (0.35 * u) ** 2;
      let mask = null;
      // manchas (4-vecinos) de un conjunto de puntos: cuántas y la mayor (en puntos)
      const manchas = on => {
        const seen = new Uint8Array(on.length), st = new Int32Array(on.length);
        let n = 0, mayor = 0, grandes = 0;
        for (let i = 0; i < on.length; i++) {
          if (!on[i] || seen[i]) continue;
          let top = 0, area = 0; st[top++] = i; seen[i] = 1;
          while (top) { const p = st[--top]; area++; for (const q of [p - 1, p + 1, p - W, p + W]) if (q >= 0 && q < on.length && on[q] && !seen[q]) { seen[q] = 1; st[top++] = q; } }
          n++; mayor = Math.max(mayor, area); if (area > poroMax) grandes++;
        }
        return { manchas: n, mayor, grandes };
      };
      const medir = () => {
        PapelKit.render({ w: W, h: H });
        const alb = flipPapel.textura('alb'), mat = flipPapel.textura('mat');
        const L = PapelKit.texLuma(alb);
        if (!mask) {
          // la letra plena (columna de la izquierda, dentro del sello): negra a medio u alrededor (el punto mismo no
          // se mira: un poro es justo un punto claro dentro de la plena; las muestras de color, más claras, no cuentan)
          mask = new Uint8Array(W * H);
          const k = Math.round(0.5 * u), dark = i => L[i] < 60;
          for (let y = Math.ceil(R.y + 6 * u); y < R.y + R.h - 6 * u; y++) for (let x = Math.ceil(R.x + 6 * u); x < W * 0.4; x++) {
            const i = y * W + x;
            if (dark(i - k) && dark(i + k) && dark(i - k * W) && dark(i + k * W) && dark(i - k - k * W) && dark(i + k + k * W) && dark(i + k - k * W) && dark(i - k + k * W)) mask[i] = 1;
          }
          // la imagen: la parte de la ventana por encima de las franjas (que van encima y la reservan)
          for (let y = Math.ceil(B.y + 2 * u); y < B.y + B.h * 0.3; y++) for (let x = Math.ceil(B.x + 2 * u); x < B.x + B.w - 2 * u; x++) { const i = y * W + x; if (alb.data[4 * i + 3] > 250) mask[i] = 2; }
        }
        const vals = []; for (let i = 0; i < L.length; i++) if (mask[i] === 1) vals.push(L[i]);
        vals.sort((x, y) => x - y);
        const med = vals[vals.length >> 1], abiertoL = new Uint8Array(W * H), abiertoI = new Uint8Array(W * H);
        let nl = 0, ni = 0, al = 0, ai = 0;
        for (let i = 0; i < L.length; i++) {
          if (mask[i] === 1) { nl++; if (L[i] > med + 30) { abiertoL[i] = 1; al++; } }
          else if (mask[i] === 2) { ni++; if (mat.data[4 * i + 1] < 128) { abiertoI[i] = 1; ai++; } }
        }
        return { L, M: mat.data, letra: { n: nl, abierto: +(al / nl).toFixed(4), ...manchas(abiertoL) }, imagen: { n: ni, abierto: +(ai / ni).toFixed(4), ...manchas(abiertoI) } };
      };
      FlipKit.hold(); flipPapel.luz('fija');
      const out = { poroMax: Math.round(poroMax) }, all = {};
      for (const wear of [0, 50, 100]) { PapelKit.set({ wear }); const r = medir(); all[wear] = r; out['d' + wear] = { letra: r.letra, imagen: r.imagen }; }
      // la tinta que estuvo (con DESGASTE 0) y se fue: las planchas fijas en el albedo, la imagen en lo que acepta
      const L0 = all[0].L, M0 = all[0].M;
      for (const wear of [50, 100]) {
        const L = all[wear].L, M = all[wear].M;
        let n = 0, ida = 0, nl = 0, idl = 0, ni = 0, idi = 0;
        for (let i = 0; i < L0.length; i++) {
          if (L0[i] < 165) { n++; const g = L[i] - L0[i] > 25; if (g) ida++; if (mask[i] === 1) { nl++; if (g) idl++; } }
          if (M0[4 * i + 1] > 200) { n++; const g = M0[4 * i + 1] - M[4 * i + 1] > 100; if (g) ida++; if (mask[i] === 2) { ni++; if (g) idi++; } }
        }
        Object.assign(out['d' + wear], { seFue: +(ida / n).toFixed(4), seFueLetra: +(idl / nl).toFixed(4), seFueImagen: +(idi / ni).toFixed(4) });
      }
      PapelKit.set();
      return out;
    });
    const f0 = tinta.d0, f50 = tinta.d50, f100 = tinta.d100;
    assert.ok(f0.letra.n > 20000 && f0.imagen.n > 50000, 'hay tinta plena para medir: ' + JSON.stringify(tinta));
    assert.ok(f0.letra.abierto > 0.002 && f0.letra.abierto < 0.05 && f0.imagen.abierto > 0.001 && f0.imagen.abierto < 0.05, 'en las plenas quedan poros del papel: ' + JSON.stringify(tinta));
    assert.ok(f0.letra.grandes === 0 && f0.imagen.grandes === 0, 'DESGASTE 0: solo poros (ningún hueco mayor que ~0,1 mm): ' + JSON.stringify(tinta));
    assert.ok(f50.seFue > 0.003 && f100.seFue > f50.seFue + 0.02, 'con DESGASTE, la tinta se va, más cuanto más: ' + JSON.stringify(tinta));
    assert.ok(f100.letra.grandes + f100.imagen.grandes > 0, 'y se abre en manchas mayores que un poro: ' + JSON.stringify(tinta));
    assert.ok(f100.seFueLetra < f100.seFueImagen, 'la letra, hundida por la presión, aguanta más que lo impreso sin ella: ' + JSON.stringify(tinta));
    step('la tinta: poros en las plenas; desgaste 0 / 50 / 100 (lo que se fue, y en qué manchas)', tinta);

    // ── 10 · Las puntas de los dientes: papel desgarrado suave, sin dameros ni puntos sueltos ──
    // (en la 1.ª pasada el alfa de las fibras rotas era un umbral: escalones y puntos sueltos —damero 0,040 y 54
    //  puntos sueltos en el alfa, 75 en la imagen—; esta medida lo habría atrapado)
    const dientes = await page.evaluate(() => {
      FlipKit.hold(); PapelKit.set({ wear: 50 }); flipPapel.luz('fija');
      const W = 1920, Hh = 1440, c = PapelKit.render({ w: W, h: Hh });
      const R = _stampPaperRect(W, Hh, true), u = Math.min(R.w, R.h) / 100, shape = FlipSello.outline(R, { u, seed: _camEngineCore.sessionSeed >>> 0, perf: true });
      const alt = flipPapel.textura('alt'), A = (x, y) => alt.data[4 * (y * W + x) + 2] / 255;
      const img = c.getContext('2d').getImageData(0, 0, W, Hh).data, L = (x, y) => { const i = 4 * (y * W + x); return (0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]) / 255; };
      let chk = 0, chkL = 0, n = 0, sueltos = 0, sueltosL = 0, fibras = 0;
      const r = Math.round(1.2 * u);
      for (let k = 1; k < shape.nw - 1; k++) for (const ty of [R.y, R.y + R.h]) {
        const tx = Math.round(R.x + shape.pitchX * (k + 0.5)), cy = Math.round(ty);
        for (let y = cy - r; y < cy + r; y++) for (let x = tx - r; x < tx + r; x++) {
          chk += Math.abs(A(x, y) - A(x + 1, y) - A(x, y + 1) + A(x + 1, y + 1));
          chkL += Math.abs(L(x, y) - L(x + 1, y) - L(x, y + 1) + L(x + 1, y + 1));
          const a = A(x, y), nb = [A(x - 1, y), A(x + 1, y), A(x, y - 1), A(x, y + 1)];
          if (nb.every(v => v < a - 0.45) || nb.every(v => v > a + 0.45)) sueltos++;
          const l = L(x, y), nl = [L(x - 1, y), L(x + 1, y), L(x, y - 1), L(x, y + 1)];
          if (nl.every(v => v < l - 0.25) || nl.every(v => v > l + 0.25)) sueltosL++;
          // (fibras que asoman: papel fuera del contorno de antes)
          if (a > 0.15 && Math.abs(y - ty) > 0.2 * u && (ty === R.y ? y < ty : y > ty)) fibras++;
          n++;
        }
      }
      return { damero: +(chk / n).toFixed(4), dameroImagen: +(chkL / n).toFixed(4), sueltos, sueltosImagen: sueltosL, fibras, puntos: n };
    });
    assert.ok(dientes.damero < 0.03 && dientes.sueltos <= 5, 'el canto de las puntas es continuo (sin escalones ni puntos sueltos en el papel): ' + JSON.stringify(dientes));
    assert.ok(dientes.dameroImagen < 0.03 && dientes.sueltosImagen <= 25, 'y en la imagen tampoco: ' + JSON.stringify(dientes));
    assert.ok(dientes.fibras > 20, 'y por las puntas asoman fibras: ' + JSON.stringify(dientes));
    step('las puntas de los dientes: desgarradas, suaves, con fibras; sin damero', dientes);

    // ── 5 · La foto sale como el visor, con la luz del momento ──
    const foto = await page.evaluate(async () => {
      FlipKit.hold(); PapelKit.set({ wear: 50 });
      FlipKit.select('PRENSA', 'ENGR');
      const raf = () => new Promise(r => requestAnimationFrame(r)), out = {};
      for (const [az, el] of [[225, 30], [40, 22]]) {
        flipPapel.luz({ az, el });
        for (let i = 0; i < 40; i++) { await raf(); FlipKit.frame('portrait', 0, 3e6 + i * 41); }
        const visor = PapelKit.coarse(display, 128, 96), vm = PapelKit.luma(display).reduce((a, b) => a + b, 0) / (display.width * display.height);
        const shot = FlipKit.exportFrame('portrait', 0, 3e6 + 41 * 41, null, 'high');
        const sm = PapelKit.luma(shot).reduce((a, b) => a + b, 0) / (shot.width * shot.height);
        out[az + '°'] = { size: shot.width + 'x' + shot.height, corr: +PapelKit.corr(Float32Array.from(visor), Float32Array.from(PapelKit.coarse(shot, 128, 96))).toFixed(4), delta: +(sm - vm).toFixed(2), via: flipEstampilla.state().via, papel: flipEstampilla.state().papel };
      }
      flipPapel.luz('fija');
      return out;
    });
    for (const [k, f] of Object.entries(foto)) {
      assert.ok(f.papel === 'fisico' && f.via === 'gpu', k + ': la foto lleva el papel físico ' + JSON.stringify(f));
      assert.ok(f.corr > 0.97 && Math.abs(f.delta) < 2.5, k + ': la foto sale como el visor ' + JSON.stringify(f));
    }
    step('la foto (ALTA) sale como el visor, con la luz de ese momento', foto);

    // ── 6 · Cada estampilla tiene su papel ──
    const semillas = await page.evaluate(() => {
      PapelKit.set({ wear: 0 }); flipPapel.luz('fija');
      const relieve = seed => { FlipKit.hold(seed); PapelKit.render(); const t = flipPapel.textura('nrm'), a = flipPapel.textura('alb'); return { t, cells: PapelKit.paperCells(a, t.R, t.u, 16) }; };
      const a = relieve(111), a2 = relieve(111), b = relieve(222);
      const pick = (x, cells) => { const v = []; for (const [x0, y0] of cells.slice(0, 200)) for (let y = y0; y < y0 + 16; y++) for (let xx = x0; xx < x0 + 16; xx++) v.push(x.t.data[4 * (y * x.t.w + xx)]); return Float32Array.from(v); };
      const cells = a.cells.filter(c => b.cells.some(d => d[0] === c[0] && d[1] === c[1]));
      return { misma: +PapelKit.corr(pick(a, cells), pick(a2, cells)).toFixed(4), otra: +PapelKit.corr(pick(a, cells), pick(b, cells)).toFixed(4) };
    });
    assert.ok(semillas.misma > 0.9999, 'la misma estampilla, el mismo papel: ' + JSON.stringify(semillas));
    assert.ok(Math.abs(semillas.otra) < 0.2, 'otra estampilla, otro papel: ' + JSON.stringify(semillas));
    step('cada estampilla (semilla) su papel; la misma, el mismo', semillas);

    // ── 8 · Lo que cuesta (esta máquina, no un teléfono) ──
    const costo = await page.evaluate(async () => {
      const med = a => { a.sort((x, y) => x - y); return +a[a.length >> 1].toFixed(2); };
      const raf = () => new Promise(r => requestAnimationFrame(r));
      const src = (() => { const s = FlipKit.paint('portrait', 0, null), c = document.createElement('canvas'); c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); return c; })();
      const out = {};
      for (const mat of ['plano', 'fisico']) {
        flipEstampilla.material(mat);
        for (const [name, w, h] of [['visor', 1024, 768], ['ALTA', 1440, 1080], ['MÁXIMA', 1920, 1440]]) {
          FlipKit.hold(); PapelKit.set({ wear: 50 });
          const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d');
          const frame = i => _renderCamEngineFrame(src, src.width, src.height, ctx, false, { path: 'capture', family: 'PRENSA', variant: 'ENGR', now: 5e6 + i * 41, outW: w, outH: h });
          let t0 = performance.now(); frame(0); ctx.getImageData(0, 0, 1, 1);
          const primero = performance.now() - t0, a = [], b = [];
          for (let i = 1; i < 25; i++) { t0 = performance.now(); frame(i); a.push(performance.now() - t0); t0 = performance.now(); frame(i); ctx.getImageData(0, 0, 1, 1); b.push(performance.now() - t0); }
          out[mat + ' ' + name] = { 'armar+1er cuadro': +primero.toFixed(1), 'hilo': med(a), 'con lectura': med(b) };
        }
      }
      // el horneado del visor, por pasos: cuántos cuadros y el cuadro más largo
      flipEstampilla.material('fisico'); flipPapel.olvidar(); FlipKit.hold(0x55aa); PapelKit.set({ wear: 50 }); FlipKit.select('PRENSA', 'ENGR');
      const antes = flipPapel.state().horneado, ms = [];
      for (let i = 0; i < 30; i++) { await raf(); const t0 = performance.now(); FlipKit.frame('portrait', 0, 6e6 + i * 41); display.getContext('2d').getImageData(0, 0, 1, 1); ms.push(+(performance.now() - t0).toFixed(1)); }
      const hz = flipPapel.state().horneado;
      out['visor: horneado por pasos'] = { cuadros: hz.cuadros - antes.cuadros, 'cuadro más largo': Math.max(...ms), 'trabajo total (ms)': +hz.total.toFixed(1), geometria: +hz.geo.toFixed(1), mascaras: +hz.masks.toFixed(1), grafica: +hz.gl.toFixed(1) };
      return out;
    });
    assert.ok(costo['visor: horneado por pasos']['cuadro más largo'] < 100, 'el horneado no traba el visor (ningún cuadro de más de 100 ms): ' + JSON.stringify(costo['visor: horneado por pasos']));
    step('ms por cuadro (esta máquina, no un teléfono)', costo);

    if (shots) {
      const pics = await page.evaluate(() => { FlipKit.hold(); PapelKit.set(); const o = {}; for (const m of ['plano', 'fisico']) { flipEstampilla.material(m); o[m] = PapelKit.small(PapelKit.render()); } flipEstampilla.material(); return o; });
      for (const [k, v] of Object.entries(pics)) saveDataUrl(path.join(shots, 'papel-' + k + '.jpg'), v);
      step('capturas en ' + shots);
    }

    // ── 12 · El SOL también lleva el papel físico: los rayos del sol son papel sin tinta; la foto, como el visor ──
    const sol = await page.evaluate(async () => {
      FlipKit.hold(); PapelKit.set({ wear: 50 }); flipPapel.luz('fija');
      const W = 1920, Hh = 1440;
      PapelKit.render({ v: 'ISSUE', w: W, h: Hh, scene: 'roomLit' });
      const mat = flipPapel.textura('mat'), B = flipEstampilla.windowOf('ISSUE', W, Hh).box, cx = B.x + B.w / 2, cy = B.y + B.h / 2, r = B.w / 2;
      let enRayo = 0, nr = 0, entre = 0, ne = 0;
      for (let j = 0; j < 6; j++) {
        const y0 = cy + r * (0.04 + j * 0.16), hb = r * (0.022 + j * 0.02);
        for (let x = Math.round(cx - 0.4 * r); x < cx + 0.4 * r; x++) {
          const yr = Math.round(y0 + hb / 2), ye = Math.round(y0 - r * 0.04);
          enRayo += mat.data[4 * (yr * W + x) + 1] / 255; nr++;
          entre += mat.data[4 * (ye * W + x) + 1] / 255; ne++;
        }
      }
      return { papel: flipEstampilla.state().papel, tintaEnRayos: +(enRayo / nr).toFixed(3), tintaEntreRayos: +(entre / ne).toFixed(3) };
    });
    assert.ok(sol.papel === 'fisico' && sol.tintaEnRayos < 0.02 && sol.tintaEntreRayos > 0.6, 'el SOL físico: los rayos, papel sin tinta; entre ellos, la imagen: ' + JSON.stringify(sol));
    step('el SOL con papel físico: los rayos son papel', sol);

    // ── 11 · El visor a la densidad del aparato (solo con la CREMA de papel físico) ──
    const vis = await page.evaluate(async () => {
      const raf = () => new Promise(r => requestAnimationFrame(r));
      const huella = () => { const d = ctxD.getImageData(0, 0, display.width, display.height).data; let h = 2166136261; for (let i = 0; i < d.length; i += 3) h = Math.imul(h ^ d[i], 16777619); return h >>> 0; };
      const dsi = () => { FlipKit.hold(); FlipKit.select('DSI', 'STD'); for (let i = 0; i < 6; i++) FlipKit.frame('roomLit', 0, 1e6 + i * 125); return [display.width, display.height, huella(), ctxD.imageSmoothingEnabled]; };
      const antes = dsi();
      const visor = async on => {
        flipPapel.densidad(on); FlipKit.hold(); PapelKit.set({ wear: 50 }); FlipKit.select('PRENSA', 'ENGR');
        for (let i = 0; i < 30; i++) { await raf(); FlipKit.frame('portrait', 0, 2e6 + i * 41); }
        const ms = [];
        for (let i = 0; i < 20; i++) { await raf(); const t0 = performance.now(); FlipKit.frame('portrait', 0, 3e6 + i * 41); ctxD.getImageData(0, 0, 1, 1); ms.push(performance.now() - t0); }
        ms.sort((x, y) => x - y);
        return { tela: [display.width, display.height], ms: +ms[10].toFixed(2) };
      };
      const r = display.getBoundingClientRect(), quiere = Math.round(r.width * devicePixelRatio);
      const alta = await visor(true), baja = await visor(false);
      flipPapel.densidad('fabrica');
      const despues = dsi();
      return { css: +r.width.toFixed(1), dpr: devicePixelRatio, quiere, alta, baja, dsiIgual: JSON.stringify(antes) === JSON.stringify(despues), dsi: [antes[0], antes[1], despues[0], despues[1], despues[3]] };
    });
    assert.ok(vis.alta.tela[0] > 1024 && Math.abs(vis.alta.tela[0] - Math.min(2048, vis.quiere)) <= 16 && Math.abs(vis.alta.tela[0] / vis.alta.tela[1] - 4 / 3) < 1e-6, 'con la CREMA física, el visor va a la densidad del aparato: ' + JSON.stringify(vis));
    assert.deepEqual(vis.baja.tela, [1024, 768], 'sin ella (la llave), a 1024 × 768 como siempre');
    assert.ok(vis.dsiIgual, 'y al volver a otra cámara, la tela vuelve a su medida y la DSI sale idéntica: ' + JSON.stringify(vis));
    step('el visor a la densidad del aparato (ms por cuadro con lectura, esta máquina)', vis);

    // ── 9 · En la computadora, la luz es el cursor sobre el visor (una lámpara encima del punto) ──
    {
      const desk = await openFlip(browser, { desktop: true, boot: ENGINE !== 'webkit' });
      if (ENGINE === 'webkit') { await tap(desk.page, '#btnSplashOriginal'); await desk.page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
      await desk.page.evaluate(KIT);
      await desk.page.evaluate(async () => { await document.fonts.ready; FlipKit.hold(); PapelKit.set({ wear: 50 }); FlipKit.select('PRENSA', 'ENGR'); for (let i = 0; i < 30; i++) { await new Promise(r => requestAnimationFrame(r)); FlipKit.frame('portrait', 0, 8e6 + i * 41); } });
      const box = await desk.page.evaluate(() => { const r = display.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      const en = async (fx, fy) => {
        await desk.page.mouse.move(box.x + box.w * fx, box.y + box.h * fy, { steps: 3 });
        return desk.page.evaluate(async () => { for (let i = 0; i < 3; i++) { await new Promise(r => requestAnimationFrame(r)); FlipKit.frame('portrait', 0, 8e6); } return { luz: flipPapel.luz(), hash: PapelKit.hash(display) }; });
      };
      const a = await en(0.15, 0.2), a2 = await en(0.15, 0.2), b = await en(0.85, 0.8);
      await desk.page.mouse.move(2, 2);
      const fuera = await desk.page.evaluate(async () => { for (let i = 0; i < 3; i++) { await new Promise(r => requestAnimationFrame(r)); FlipKit.frame('portrait', 0, 8e6); } return { luz: flipPapel.luz(), hash: PapelKit.hash(display) }; });
      const cur = { modo: a.luz.modo, lampA: a.luz.lamp && a.luz.lamp.map(v => +v.toFixed(2)), lampB: b.luz.lamp && b.luz.lamp.map(v => +v.toFixed(2)), mismo: a.hash === a2.hash, cambia: a.hash !== b.hash, fueraQuieto: fuera.hash === b.hash };
      assert.ok(cur.modo === 'cursor' && Math.abs(cur.lampA[0] - 0.15) < 0.02 && Math.abs(cur.lampB[1] - 0.8) < 0.02, 'el cursor sobre el visor es la lámpara: ' + JSON.stringify(cur));
      assert.ok(cur.mismo && cur.cambia, 'con el cursor quieto, quieto; al moverlo, la luz cambia: ' + JSON.stringify(cur));
      assert.ok(cur.fueraQuieto, 'fuera del visor la luz se queda donde estaba (nada se mueve solo): ' + JSON.stringify(cur));
      assert.deepEqual(desk.errors, [], 'sin errores en la página (computadora)');
      await desk.context.close();
      step('en la computadora, el cursor sobre el visor mueve la luz; quieto o fuera, nada se mueve', cur);
    }

    // ── NEGRA: la plancha negra cubre el papel y la tinta clara deja poros dentro de las plenas ──
    const negra = await page.evaluate(() => {
      PapelKit.set({ wear: 0, post: 'OFF', name: 'IIIII' });
      flipPapel.luz({ az: 225, el: 28 });
      const a = PapelKit.render({ v: 'INK', w: 1360, h: 1800 });
      flipPapel.luz({ az: 45, el: 28 });
      const b = PapelKit.render({ v: 'INK', w: 1360, h: 1800 });
      const albedo = flipPapel.textura('alb'), nrm = flipPapel.textura('nrm');
      const l = PapelKit.texLuma(albedo), { w, h, R } = albedo;
      const da = PapelKit.luma(a), db = PapelKit.luma(b);
      let oscuras = 0, claras = 0, poros = 0, normales = 0, luz = 0;
      for (let y = Math.round(R.y + R.h * 0.08); y < R.y + R.h * 0.25; y++) for (let x = Math.round(R.x + R.w * 0.07); x < R.x + R.w * 0.83; x++) {
        const p = y * w + x, k = p * 4;
        if (l[p] < 48) oscuras++;
        if (l[p] > 180) claras++;
        if (l[p] < 172 && [p - 3, p + 3, p - 3 * w, p + 3 * w].every(i => l[i] > 182)) poros++;
        if (Math.abs(nrm.data[k] - 128) + Math.abs(nrm.data[k + 1] - 128) > 2) normales++;
        luz += Math.abs(da[p] - db[p]);
      }
      return { via: flipEstampilla.state().papel, oscuras, claras, poros, normales, luz: Math.round(luz) };
    });
    assert.ok(negra.via === 'fisico' && negra.oscuras > 20000 && negra.claras > 3000 && negra.poros > 40 && negra.normales > 10000 && negra.luz > 20000, JSON.stringify(negra));
    step('la NEGRA: campo impreso, tinta clara cubriente con poros y relieve que responde a la luz', negra);

    // ── 7 · La llave: la cámara y el laboratorio vuelven al papel de la referencia ──
    // (cada batería en una página nueva: una foto grande antes deja la gráfica de estampilla.js más grande y
    //  el cuadro siguiente ya no es idéntico bit a bit —144 puntos a ±1, de antes de esta versión—)
    assert.deepEqual(errors, [], 'sin errores en la página');
    const fresca = async (ref, plano) => {
      const ctx = await browser.newContext({ ...(ENGINE === 'webkit' ? require('./lib/harness.cjs').IPHONE : require('./lib/harness.cjs').PIXEL), serviceWorkers: 'block' });
      if (ref) await routeRef(ctx);
      if (ENGINE === 'webkit') await ctx.addInitScript(config => { window.__flipSceneCamera = config; }, { scene: 'roomLit', w: 720, h: 1280, fps: 30 });
      await ctx.addInitScript({ path: path.join(__dirname, 'scenes.js') });
      await ctx.addInitScript({ path: path.join(__dirname, 'lib', 'page-kit.js') });
      await ctx.addInitScript({ path: path.join(__dirname, 'lib', 'silencio.js') });
      if (ENGINE === 'webkit') await ctx.addInitScript({ path: path.join(__dirname, 'lib', 'scene-camera.js') });
      const pg = await ctx.newPage(), errs = [];
      pg.on('pageerror', e => errs.push(String(e && e.message || e)));
      await pg.goto(FLIP_URL);
      await tap(pg, '#btnSplashOriginal');
      await pg.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
      const out = await BATERIA(pg, plano);
      await ctx.close();
      assert.deepEqual(errs, [], 'sin errores en la página ' + (ref || 'de la copia'));
      return out;
    };
    const ahoraPlano = await fresca(null, true), ahoraFisico = await fresca(null, false), antes = await fresca(REF, true);
    // Chromium: punto por punto (la huella SHA-256 de los bytes). El motor de Safari de las pruebas no repite bit a
    // bit el mismo cuadro entre dos cargas de la página (ni la versión publicada consigo misma): ahí, la firma fina
    // (luz media de casillas de 8 × 8 puntos) con a lo sumo medio nivel de diferencia en cualquier casilla.
    const exacto = ENGINE !== 'webkit';
    const dif = (a, b) => { let m = 0; for (let i = 0; i < a.sig.length; i++) m = Math.max(m, Math.abs(a.sig[i] - b.sig[i])); return m; };
    const igual = (a, b) => exacto ? a.h === b.h : dif(a, b) <= 0.5;
    const distintos = [], fisicoIgual = [], peor = { plano: 0, fisico: Infinity };
    for (const k of Object.keys(antes)) {
      peor.plano = Math.max(peor.plano, dif(ahoraPlano[k], antes[k]));
      peor.fisico = Math.min(peor.fisico, dif(ahoraFisico[k], antes[k]));
      if (!igual(ahoraPlano[k], antes[k])) distintos.push(k);
      if (igual(ahoraFisico[k], antes[k])) fisicoIgual.push(k);
    }
    assert.deepEqual(distintos, [], 'con la llave en plano todo sale como en ' + REF);
    assert.deepEqual(fisicoIgual, [], 'el material cambia los tres diseños de cámara y el laboratorio');
    step('la llave: plano = ' + REF + (exacto ? ' punto por punto' : ' (firma de 8 × 8, ≤ 0,5 de nivel)') + ' (' + Object.keys(antes).length + ' casos)',
      { peorPlano: +peor.plano.toFixed(2), menorCambioFisico: +peor.fisico.toFixed(2) });

    console.log('PASS · papel');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
