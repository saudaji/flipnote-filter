// PÍXEL FINO, la variante de VIRTUAL que hace píxel art de detalle con su lámina, y su GIF. Con escenas
// dibujadas aquí (un paisaje desde la boca de un túnel, un degradado a negro, un borde duro), pasadas
// por el motor en un lienzo propio, se comprueba con números:
//   · rejilla: cada punto de la pieza sale como un bloque parejo (240 de lado corto de fábrica);
//   · paleta corta y de la escena: los colores de la salida son los de la paleta, entre 8 y 32;
//   · tramado ORDENADO: en el degradado hay puntos sueltos y dameros, y caen en pocas casillas de la
//     matriz de 4 × 4 (no al azar); sin TRAMA casi no quedan; un borde duro sale limpio, sin tramado;
//   · estable: con ruido de sensor en cada cuadro, casi ningún punto cambia y la paleta no se mueve;
//   · lámina: bandas negras, tira de código con sus barras sobre blanco, renglón vertical y los dos
//     renglones de abajo; una FIRMA es una línea de un punto (de la rejilla fina) y el GOTEO escurre
//     gotas que se mueven;
//   · en la app: la variante se elige como una persona, sus teclas salen en la banda, tocar el texto
//     lo deja escribir, arrastrar mueve y sacar del cuadro quita, FIRMA dibuja con el dedo;
//   · salidas: la foto (píxel parejo), el video (y su tope de 10 s), el GIF de verdad (GIF89a en
//     bucle, paleta corta, la medida de la rejilla fina), que cae al carrete y se corta solo a los 10 s;
//   · un archivo: ARCHIVO abre el selector y deja en EDIT una capa PÍXEL FINO; con una foto y GOTEO,
//     el GIF dura una vuelta de las gotas; con un video, el video entero (hasta dar la vuelta);
//   · sin errores de página, y lo que cuesta un cuadro.
//   FLIP_URL=http://127.0.0.1:8760 node tests/pixelart.cjs [--shots carpeta]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, pickCamera, pickVariant, ENGINE, saveDataUrl } = require('./lib/harness.cjs');
const flipGif = require('../docs/gif.js');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-pixel-'));
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// En la página: las escenas y las medidas.
const KIT = () => {
  const hsh = (x, y) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = v => v * v * (3 - 2 * v); const a = hsh(xi, yi), b = hsh(xi + 1, yi), c = hsh(xi, yi + 1), d = hsh(xi + 1, yi + 1); return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy); };
  const paint = {
    // un paisaje visto desde la boca de un túnel: cielo con nubes, montes, follaje, agua, arena
    paisaje(g, w, h, t = 0) {
      let r = 7; const rnd = () => (r = (Math.imul(r, 1664525) + 1013904223) | 0, (r >>> 8) / 16777216);
      const S = Math.min(w, h), cx = w * 0.46, cy = h * 0.4, R = S * 0.36;
      g.fillStyle = '#1a2224'; g.fillRect(0, 0, w, h);
      let gr = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 2.1);
      gr.addColorStop(0, 'rgba(70,120,124,0.95)'); gr.addColorStop(0.35, 'rgba(38,70,74,0.7)'); gr.addColorStop(1, 'rgba(10,14,15,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.save(); g.beginPath(); g.ellipse(cx, cy, R, R * 1.05, 0, 0, 7); g.clip();
      gr = g.createLinearGradient(0, cy - R, 0, cy + R * 0.2); gr.addColorStop(0, '#a8dbe8'); gr.addColorStop(1, '#eef9f7');
      g.fillStyle = gr; g.fillRect(cx - R, cy - R * 1.1, 2 * R, 2.2 * R);
      for (let i = 0; i < 14; i++) { const x = cx - R + rnd() * 2 * R, y = cy - R * 0.9 + rnd() * R * 0.6, rr = R * (0.08 + 0.15 * rnd()); const c = g.createRadialGradient(x, y, 0, x, y, rr); c.addColorStop(0, 'rgba(255,255,255,0.55)'); c.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = c; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); }
      const ridge = (base, amp, fq, c0, c1, seed) => { g.beginPath(); g.moveTo(cx - R, cy + R); for (let x = cx - R; x <= cx + R; x += 2) { const u = (x - cx) / R; g.lineTo(x, base - amp * (0.55 * Math.sin(u * fq + seed) + 0.45 * vn(u * 3 + seed, seed))); } g.lineTo(cx + R, cy + R); g.closePath(); const c = g.createLinearGradient(0, base - amp, 0, base + amp * 0.6); c.addColorStop(0, c0); c.addColorStop(1, c1); g.fillStyle = c; g.fill(); };
      ridge(cy + R * 0.12, R * 0.32, 2.3, '#6aa7b8', '#3d7f92', 1.3);
      ridge(cy + R * 0.25, R * 0.22, 3.1, '#3f9a68', '#25603e', 4.1);
      for (let i = 0; i < 2600; i++) { const x = cx - R + rnd() * 2 * R, y = cy + R * 0.1 + rnd() * R * 0.42, v = rnd(); g.fillStyle = v < 0.5 ? '#1f5233' : v < 0.85 ? '#3b8450' : '#8fd07a'; g.fillRect(x, y, 1 + rnd() * 2.5, 1 + rnd() * 2); }
      gr = g.createLinearGradient(0, cy + R * 0.5, 0, cy + R * 0.66); gr.addColorStop(0, '#8fd0c6'); gr.addColorStop(1, '#4f9f98'); g.fillStyle = gr; g.fillRect(cx - R, cy + R * 0.5, 2 * R, R * 0.17);
      gr = g.createLinearGradient(0, cy + R * 0.66, 0, cy + R * 1.05); gr.addColorStop(0, '#d9c49a'); gr.addColorStop(1, '#8c7652'); g.fillStyle = gr; g.fillRect(cx - R, cy + R * 0.66, 2 * R, R * 0.4);
      for (let i = 0; i < 1400; i++) { g.fillStyle = rnd() < 0.5 ? '#6f5b3d' : '#efe0bb'; g.fillRect(cx - R + rnd() * 2 * R, cy + R * 0.66 + rnd() * R * 0.4, 1 + rnd() * 2, 1 + rnd() * 2); }
      for (let i = 0; i < 520; i++) { const a = rnd(), x = cx - R * (0.95 - 0.35 * rnd() * rnd()), y = cy - R * 0.35 + rnd() * R * 0.95, rr = S * (0.006 + 0.016 * rnd()); g.fillStyle = a < 0.55 ? '#143823' : a < 0.85 ? '#24563a' : '#a9dc8c'; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); }
      if (t) { const x = cx - R + ((t * 0.12) % 1) * 2 * R; g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(x, cy - R * 0.6, R * 0.16, R * 0.07, 0, 0, 7); g.fill(); }
      g.restore();
    },
    // luz que se apaga hacia lo negro (arriba) y un cielo (abajo)
    degradado(g, w, h) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      let gr = g.createRadialGradient(w * 0.5, h * 0.32, w * 0.06, w * 0.5, h * 0.32, w * 0.55);
      gr.addColorStop(0, '#d8f4f2'); gr.addColorStop(0.25, '#5fa3a8'); gr.addColorStop(0.6, '#1f4448'); gr.addColorStop(1, '#050808');
      g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.65);
      gr = g.createLinearGradient(0, h * 0.65, 0, h); gr.addColorStop(0, '#9fd8ea'); gr.addColorStop(1, '#f2fbf8');
      g.fillStyle = gr; g.fillRect(0, h * 0.65, w, h * 0.35);
    },
    // follaje fino: textura de hojas más chica que un punto de la pieza (cuatro verdes, punto a punto,
    // sin suavizado: sale igual en todos los motores). Sin agrupar, eso es sal y pimienta.
    follaje(g, w, h) {
      const im = g.createImageData(w, h), d = im.data, C = [[12, 26, 16], [36, 84, 40], [90, 160, 66], [180, 226, 120]];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 0.6 * vn(x / 3.2, y / 3.2) + 0.4 * vn(x / 11, y / 11), k = v < 0.35 ? 0 : v < 0.5 ? 1 : v < 0.65 ? 2 : 3, i = (y * w + x) * 4; d[i] = C[k][0]; d[i + 1] = C[k][1]; d[i + 2] = C[k][2]; d[i + 3] = 255; }
      g.putImageData(im, 0, 0);
    },
    // dos colores planos y un borde diagonal duro
    borde(g, w, h) {
      g.fillStyle = '#20345a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8a050'; g.beginPath(); g.moveTo(w * 0.3, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w * 0.6, h); g.closePath(); g.fill();
    },
  };
  function scene(name, w, h, t) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint[name](c.getContext('2d'), w, h, t); return c; }
  const px = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  // pinta n cuadros seguidos (el reloj avanza 40 ms) en un lienzo W × H
  function run(src, W, H, { frames = 4, opts = {}, start = 1000, out = null, noise = 0 } = {}) {
    const o = out || document.createElement('canvas'); o.width = W; o.height = H;
    const ctx = o.getContext('2d', { willReadFrequently: true });
    let s = src;
    for (let i = 0; i < frames; i++) {
      if (noise) {
        s = document.createElement('canvas'); s.width = src.width; s.height = src.height;
        const g = s.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0);
        const im = g.getImageData(0, 0, s.width, s.height), d = im.data;
        for (let k = 0; k < d.length; k += 4) { const n = (hsh(k, (start + i * 40) * 7919) - 0.5) * 2 * noise; d[k] += n; d[k + 1] += (hsh(k + 1, start) - 0.5) * 2 * noise; d[k + 2] += n; }
        g.putImageData(im, 0, 0);
      }
      renderPixel(s, s.width, s.height, ctx, false, 'PIXEL', { now: start + i * 40, path: 'preview', ...opts });
    }
    return o;
  }
  // la pieza: un color por bloque k × k (el del centro)
  function art(c, k) {
    const d = px(c), W = Math.floor(c.width / k), H = Math.floor(c.height / k), a = new Uint32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((y * k + (k >> 1)) * c.width + x * k + (k >> 1)) * 4; a[y * W + x] = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; }
    return { a, W, H };
  }
  // qué parte de los bloques k × k es de un solo color (en x0..x1 de columnas de bloque)
  function parejos(c, k, x0 = 0, x1 = Infinity) {
    const d = px(c), W = Math.floor(c.width / k), H = Math.floor(c.height / k);
    let ok = 0, n = 0;
    for (let by = 0; by < H; by++) for (let bx = Math.max(0, x0); bx < Math.min(W, x1); bx++) {
      const i0 = ((by * k) * c.width + bx * k) * 4;
      let igual = true;
      for (let y = 0; y < k && igual; y++) for (let x = 0; x < k; x++) { const i = ((by * k + y) * c.width + bx * k + x) * 4; if (d[i] !== d[i0] || d[i + 1] !== d[i0 + 1] || d[i + 2] !== d[i0 + 2]) { igual = false; break; } }
      ok += igual; n++;
    }
    return ok / Math.max(1, n);
  }
  // puntos sueltos (sus cuatro vecinos, iguales entre sí y distintos de él) y dameros (a b / b a)
  // el tramado: damero (a b / b a), su regularidad (con cada par de tonos, el mismo tono cae siempre en
  // la misma casilla del damero: está puesto en la rejilla, no al azar) y puntos sueltos de verdad (los
  // ocho vecinos de otro color: eso es trama de 25 %, no damero)
  function tramado(A, x0, x1, y0, y1) {
    const { a, W } = A, par = new Map();
    let dameros = 0, sueltos = 0, n = 0;
    for (let y = Math.max(1, y0); y < y1 - 1; y++) for (let x = Math.max(1, x0); x < x1 - 1; x++) {
      const c = a[y * W + x], e = a[y * W + x + 1], s = a[(y + 1) * W + x], se = a[(y + 1) * W + x + 1];
      n++;
      if (c !== e && c === se && e === s) {
        dameros++;
        const k = Math.min(c, e) + ':' + Math.max(c, e), p = ((x + y) & 1) ^ (c < e ? 0 : 1), v = par.get(k) || [0, 0];
        v[p]++; par.set(k, v);
      }
      const o = a[y * W + x - 1];
      if (o !== c && [a[y * W + x + 1], a[(y - 1) * W + x], a[(y + 1) * W + x], a[(y - 1) * W + x - 1], a[(y - 1) * W + x + 1], a[(y + 1) * W + x - 1], a[(y + 1) * W + x + 1]].every(v => v === o)) sueltos++;
    }
    let reg = 0, tot = 0;
    for (const [p0, p1] of par.values()) { reg += Math.max(p0, p1); tot += p0 + p1; }
    return { dameros: dameros / Math.max(1, n), regular: reg / Math.max(1, tot), sueltos: sueltos / Math.max(1, n) };
  }
  // huérfanos (un punto de otro color que sus cuatro vecinos, iguales entre sí) y tamaño medio de las
  // manchas (puntos vecinos del mismo color)
  function manchas(A) {
    const { a, W, H } = A, visto = new Uint8Array(a.length);
    let huerf = 0, n = 0, comps = 0, menudos = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const c = a[y * W + x], l = a[y * W + x - 1]; n++; if (l !== c && l === a[y * W + x + 1] && l === a[(y - 1) * W + x] && l === a[(y + 1) * W + x]) huerf++; }
    for (let i = 0; i < a.length; i++) {
      if (visto[i]) continue;
      comps++; const pila = [i]; visto[i] = 1; let tam = 0;
      while (pila.length) { const j = pila.pop(), x = j % W, y = (j - x) / W; tam++; for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1]) if (k >= 0 && !visto[k] && a[k] === a[j]) { visto[k] = 1; pila.push(k); } }
      if (tam <= 2) menudos += tam;
    }
    return { huerfanos: huerf / Math.max(1, n), mancha: a.length / comps, menudos: menudos / a.length };
  }
  const hex = v => '#' + v.toString(16).padStart(6, '0');
  window.PK = { scene, run, px, art, parejos, tramado, manchas, hex };
};

async function shot(page, canvasExpr, name) {
  if (!shots) return;
  const url = await page.evaluate(expr => (0, eval)(expr).toDataURL('image/png'), canvasExpr);
  saveDataUrl(path.join(shots, name + '.png'), url);
}

(async () => {
  const browser = await launch();
  const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
  await page.evaluate(KIT);
  // la cámara de la prueba ve el paisaje (se mueve una nube: el visor tiene algo vivo)
  await page.evaluate(() => { const real = FlipScenes.draw; FlipScenes.draw = (ctx, w, h, name, t, o) => (name === 'roomLit' ? (() => { const c = PK.scene('paisaje', w, h, t); ctx.drawImage(c, 0, 0); })() : real(ctx, w, h, name, t, o)); });
  await page.evaluate(() => { flipPixel._borraTrazos(); flipPixel._lamina({ on: true, gif: false, modo: null, texto: { s: null, x: null, y: null, oculto: false }, codigo: { s: null, x: null, y: null, oculto: false } }); });

  // ── 1 · El motor: rejilla, paleta, tramado, bordes, estabilidad ──
  const motor = await page.evaluate(() => {
    flipPixel._lamina({ on: false });
    flipPixel.release();
    const src = PK.scene('paisaje', 720, 960);
    const out = PK.run(src, 960, 1280, { frames: 4 });
    window.__pkOut = out;
    const st = flipPixel.state();
    const parejo = PK.parejos(out, 4);
    // colores de la salida frente a la paleta
    const d = PK.px(out), usados = new Set();
    for (let i = 0; i < d.length; i += 4) usados.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    const pal = new Set(st.paleta.map(([r, g, b]) => (r << 16) | (g << 8) | b));
    const fuera = [...usados].filter(c => !pal.has(c)).length;
    // el degradado: tramado ordenado, y sin TRAMA casi nada
    flipPixel.release();
    const grad = PK.scene('degradado', 600, 800);
    const conT = PK.run(grad, 960, 1280, { frames: 3 }), A = PK.art(conT, 4);
    const t1 = PK.tramado(A, 0, A.W, 0, Math.round(A.H * 0.65));
    window.__pkGrad = conT;
    const sinT = PK.run(grad, 960, 1280, { frames: 3, opts: { trama: 0 } }), B = PK.art(sinT, 4);
    const t0 = PK.tramado(B, 0, B.W, 0, Math.round(B.H * 0.65));
    const alta = PK.run(grad, 960, 1280, { frames: 3, opts: { trama: 1 } }), C = PK.art(alta, 4);
    const tA = PK.tramado(C, 0, C.W, 0, Math.round(C.H * 0.65));
    // follaje: racimos y sin huérfanos, frente al mismo motor sin agrupar ni limpiar
    flipPixel.release();
    const hojas = PK.scene('follaje', 720, 960);
    const conR = PK.manchas(PK.art(PK.run(hojas, 960, 1280, { frames: 3 }), 4));
    window.__pkFollaje = PK.run(hojas, 960, 1280, { frames: 1, start: 1200 });
    flipPixel.release();
    const sinR = PK.manchas(PK.art(PK.run(hojas, 960, 1280, { frames: 3, opts: { _racimo: 0, _limpia: 0 } }), 4));
    // el borde duro: cada fila cruza una vez, con dos colores
    flipPixel.release();
    const borde = PK.run(PK.scene('borde', 600, 800), 960, 1280, { frames: 3 }), E = PK.art(borde, 4);
    let cambios = 0, filas = 0;
    const cuenta = new Map();
    for (let y = 0; y < E.H; y++) { let c = 0; for (let x = 1; x < E.W; x++) if (E.a[y * E.W + x] !== E.a[y * E.W + x - 1]) c++; cambios += c; filas++; }
    for (const v of E.a) cuenta.set(v, (cuenta.get(v) || 0) + 1);
    const dos = [...cuenta.values()].sort((p, q) => q - p).slice(0, 2).reduce((s, v) => s + v, 0) / E.a.length;
    window.__pkBorde = borde;
    // estable: ruido de sensor en cada cuadro
    flipPixel.release();
    const ruido = document.createElement('canvas'), A2 = [];
    const cambiosPal0 = flipPixel.state().cambiosPaleta;
    for (let i = 0; i < 10; i++) { PK.run(src, 960, 1280, { frames: 1, start: 5000 + i * 40, out: ruido, noise: 5, opts: {} }); A2.push(PK.art(ruido, 4).a); }
    let mov = 0;
    for (let i = 4; i < A2.length; i++) { let c = 0; for (let k = 0; k < A2[i].length; k++) if (A2[i][k] !== A2[i - 1][k]) c++; mov += c / A2[i].length; }
    const cambiosPal = flipPixel.state().cambiosPaleta - cambiosPal0;
    flipPixel._lamina({ on: true });
    return { art: st.art, K: st.K, parejo, usados: usados.size, fuera, t1, t0, tA, conR, sinR, cambiosFila: cambios / filas, dos, mov: mov / (A2.length - 4), cambiosPal };
  });
  assert.deepEqual(motor.art, [240, 320], 'la pieza mide 240 × 320 de fábrica');
  assert.ok(motor.parejo > 0.995, 'cada punto de la pieza es un bloque parejo de 4 × 4: ' + motor.parejo);
  assert.ok(motor.K >= 8 && motor.K <= 32 && motor.fuera === 0 && motor.usados <= motor.K, 'paleta corta de la escena: ' + JSON.stringify({ K: motor.K, usados: motor.usados, fuera: motor.fuera }));
  assert.ok(motor.t1.dameros > 0.01 && motor.t1.dameros < 0.35, 'en el degradado, franjas cortas de damero y lo demás liso: ' + JSON.stringify(motor.t1));
  assert.ok(motor.t1.regular > 0.9, 'damero ordenado, puesto en la rejilla: ' + motor.t1.regular);
  assert.ok(motor.t1.sueltos < 0.002, 'de fábrica solo damero (sin trama de 25 %): ' + motor.t1.sueltos);
  assert.ok(motor.tA.sueltos > 0.004, 'con TRAMA alta, también 25 y 75 %: ' + motor.tA.sueltos);
  assert.ok(motor.t0.dameros < 0.002, 'sin TRAMA no queda damero: ' + motor.t0.dameros);
  assert.ok(motor.conR.huerfanos < 0.01 && motor.conR.huerfanos < motor.sinR.huerfanos * 0.5, 'el follaje sin puntos huérfanos: ' + JSON.stringify([motor.conR, motor.sinR]));
  assert.ok(motor.conR.menudos < motor.sinR.menudos * 0.75 && motor.conR.mancha > motor.sinR.mancha * 1.3, 'la textura fina sale en racimos (manchas de varios puntos), no en sal y pimienta: ' + JSON.stringify([motor.conR, motor.sinR]));
  assert.ok(motor.cambiosFila <= 1.25 && motor.dos > 0.97, 'el borde duro sale limpio, sin tramado: ' + JSON.stringify({ cambiosFila: motor.cambiosFila, dos: motor.dos }));
  assert.ok(motor.mov < 0.03 && motor.cambiosPal <= 1, 'con ruido de sensor no hierve: ' + JSON.stringify({ mov: motor.mov, cambiosPal: motor.cambiosPal }));
  step('el motor: rejilla, paleta de la escena, damero corto y ordenado, racimos sin huérfanos, bordes limpios, estable', { K: motor.K, parejo: +motor.parejo.toFixed(4), dameros: +motor.t1.dameros.toFixed(3), regular: +motor.t1.regular.toFixed(3), sueltos: [+motor.t1.sueltos.toFixed(4), +motor.tA.sueltos.toFixed(4)], huerfanos: [+motor.conR.huerfanos.toFixed(4), +motor.sinR.huerfanos.toFixed(4)], menudos: [+motor.conR.menudos.toFixed(3), +motor.sinR.menudos.toFixed(3)], mancha: [+motor.conR.mancha.toFixed(2), +motor.sinR.mancha.toFixed(2)], cambiosFila: +motor.cambiosFila.toFixed(2), mov: +motor.mov.toFixed(4) });
  await shot(page, 'window.__pkOut', '01-motor-paisaje');
  await shot(page, 'window.__pkGrad', '02-motor-degradado');
  await shot(page, 'window.__pkFollaje', '02b-motor-follaje');

  // ── 2 · La lámina: bandas, código, renglones, firma de un punto y gotas que se mueven ──
  const lamina = await page.evaluate(() => {
    flipPixel.release();
    flipPixel._borraTrazos();
    flipPixel._lamina({ on: true });
    const src = PK.scene('paisaje', 720, 960);
    const out = PK.run(src, 960, 1280, { frames: 3 });
    const st = flipPixel.state(), R = st.lamina.rects, d = PK.px(out), W = out.width, k = 2;   // 2 px de salida por punto fino
    const es = (x, y, c) => { const i = (y * W + x) * 4; return d[i] === c[0] && d[i + 1] === c[1] && d[i + 2] === c[2]; };
    const N = [11, 12, 14], B = [244, 244, 240];
    // bandas: lo de los lados es tinta negra
    const bw = st.banda * 4;
    let negro = 0, n = 0;
    for (let y = 0; y < out.height; y += 3) for (const x of [2, bw - 3, W - 3, W - bw + 2]) { n++; negro += es(x, y, N); }
    // la tira: blanco a la izquierda, barras a la derecha
    const [cx, cy, cw, ch] = R.codigo.map(v => v * k);
    const sw = Math.max(18, Math.round(st.fina[0] * 0.072)) * k, sx = cx + cw - sw;
    let blancoIzq = 0, nb = 0, saltos = 0;
    for (let y = cy + 2; y < cy + ch - 2; y++) { nb++; blancoIzq += es(sx + Math.round(sw * 0.15), y, B); }
    let prev = null;
    for (let y = cy; y < cy + ch; y++) { const v = es(sx + Math.round(sw * 0.8), y, N); if (prev !== null && v !== prev) saltos++; prev = v; }
    // renglón vertical: tinta blanca a la izquierda de la tira
    let vert = 0;
    for (let y = cy; y < cy + ch; y++) for (let x = cx; x < sx - 4; x++) vert += es(x, y, B);
    // renglones de abajo
    const [tx, ty, tw, th] = R.texto.map(v => v * k);
    let letra = 0;
    for (let y = ty; y < ty + th; y++) for (let x = tx; x < tx + tw; x++) letra += es(x, y, B);
    // una firma horizontal: una línea de un punto fino (2 px de salida de alto)
    flipPixel._trazo('firma', [0.3, 0.5, 0.6, 0.5]);
    const out2 = PK.run(src, 960, 1280, { frames: 1, start: 2000 }), d2 = PK.px(out2);
    const colX = Math.round(0.45 * W);
    let alto = 0;
    for (let y = 0; y < out2.height; y++) { const i = (y * W + colX) * 4; if (d2[i] === 244 && d2[i + 1] === 244 && d2[i + 2] === 240 && y > out2.height * 0.4 && y < out2.height * 0.6) alto++; }
    // el goteo: hilos oscuros que bajan y cambian con el tiempo
    flipPixel._borraTrazos();
    flipPixel._trazo('goteo', [0.25, 0.3, 0.7, 0.32]);
    const g1 = PK.px(PK.run(src, 960, 1280, { frames: 1, start: 3000 })), g2 = PK.px(PK.run(src, 960, 1280, { frames: 1, start: 4400 }));
    const st2 = flipPixel.state();
    let distinto = 0, oscuro = 0;
    const y0 = Math.round(out.height * 0.33), y1 = Math.round(out.height * 0.5);
    for (let y = y0; y < y1; y++) for (let x = Math.round(W * 0.2); x < Math.round(W * 0.75); x++) { const i = (y * W + x) * 4; const a = g1[i] === 11 && g1[i + 1] === 12, b = g2[i] === 11 && g2[i + 1] === 12; oscuro += a; if (a !== b) distinto++; }
    window.__pkLamina = out;
    flipPixel._borraTrazos();
    return { negro: negro / n, blancoIzq: blancoIzq / nb, saltos, vert, letra, alto, gotas: st2.lamina.gotas, oscuro, distinto, rects: R, fina: st.fina };
  });
  assert.ok(lamina.negro > 0.995, 'bandas negras a los lados: ' + lamina.negro);
  assert.ok(lamina.blancoIzq > 0.97 && lamina.saltos >= 60, 'la tira del código: blanco a la izquierda y barras: ' + JSON.stringify([lamina.blancoIzq, lamina.saltos]));
  assert.ok(lamina.vert > 200 && lamina.letra > 300, 'renglón vertical y renglones de abajo, en tinta blanca: ' + JSON.stringify([lamina.vert, lamina.letra]));
  assert.equal(lamina.alto, 2, 'la firma es una línea de un punto fino (2 px de salida)');
  assert.ok(lamina.gotas > 10 && lamina.oscuro > 100 && lamina.distinto > 20, 'el goteo escurre gotas que se mueven: ' + JSON.stringify([lamina.gotas, lamina.oscuro, lamina.distinto]));
  step('la lámina: bandas, código con barras, renglones, firma de un punto, gotas vivas', { saltos: lamina.saltos, gotas: lamina.gotas, fina: lamina.fina });
  await shot(page, 'window.__pkLamina', '03-lamina');

  // ── 3 · En la app: se elige como una persona; sus teclas; escribir, mover, quitar, dibujar ──
  await pickCamera(page, 'CONSOLA');
  await pickVariant(page, 'PIXEL');
  await page.waitForFunction(() => flipPixel.state().frames > 10 && flipPixel.state().path === 'preview', null, { timeout: 15000 });
  const app = await page.evaluate(() => ({
    renderer: _getCamEngineProfile('CONSOLA', 'PIXEL').renderer, key: _fxCamKey('CONSOLA', 'PIXEL'), modo: _getCamEditMode(),
    teclas: [...document.querySelectorAll('.pixel-rapidas button')].filter(b => b.offsetParent).map(b => b.dataset.pixel),
    otraNo: _fxCamKey('CONSOLA', 'B128'), sliders: [...document.querySelectorAll('#fxEditPanel [data-fx="PIXEL"]')].map(r => r.dataset.fxId),
  }));
  assert.deepEqual([app.renderer, app.key, app.modo], ['pixel', 'PIXEL', 'fx'], 'la variante pinta con su motor y sus mandos');
  assert.notEqual(app.otraNo, 'PIXEL', 'las otras de VIRTUAL no toman sus mandos');
  assert.deepEqual(app.sliders, ['pixel', 'colores', 'trama'], 'tres mandos: píxel, colores, trama');
  if (await page.locator('.si-banda-cabeza').count()) assert.deepEqual(app.teclas, ['firma', 'gif', 'archivo'], 'sus teclas en la banda: FIRMA, GIF, ARCHIVO');
  // tocar el texto de abajo: se escribe ahí mismo
  const aPantalla = async (fx, fy) => page.evaluate(([fx, fy]) => { const r = display.getBoundingClientRect(), F = flipPixel.state().fina; return [r.left + (fx + 0.5) / F[0] * r.width, r.top + (fy + 0.5) / F[1] * r.height]; }, [fx, fy]);
  const rects = () => page.evaluate(() => flipPixel.state().lamina.rects);
  let R = await rects();
  let [px, py] = await aPantalla(R.texto[0] + 6, R.texto[1] + 3);
  assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [px, py]), 'display', 'el texto se toca sobre el visor');
  await page.mouse.click(px, py);
  await page.waitForSelector('textarea.pixel-editor', { timeout: 3000 });
  await page.fill('textarea.pixel-editor', 'hola desde el túnel');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const escrito = await page.evaluate(() => ({ t: flipPixel.state().lamina.texto, abierto: !!document.querySelector('textarea.pixel-editor') }));
  assert.deepEqual(escrito, { t: 'hola desde el túnel', abierto: false }, 'tocar el texto lo deja escribir ahí mismo');
  // arrastrar el código lo mueve; sacar el texto del cuadro lo quita; LÁMINA lo devuelve
  R = await rects();
  [px, py] = await aPantalla(R.codigo[0] + R.codigo[2] - 6, R.codigo[1] + 20);
  await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move(px - 40, py + 30, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  const R2 = await rects();
  assert.ok(R2.codigo[0] < R.codigo[0] - 20 && R2.codigo[1] > R.codigo[1] + 15, 'arrastrar el código lo mueve: ' + JSON.stringify([R.codigo, R2.codigo]));
  [px, py] = await aPantalla(R2.texto[0] + 6, R2.texto[1] + 3);
  const fondo = await page.evaluate(() => display.getBoundingClientRect().bottom);
  await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move(px, fondo + 120, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(200);
  assert.equal((await rects()).texto, undefined, 'sacarlo del cuadro lo quita');
  await page.evaluate(() => { flipPixel.acciones.lamina(); flipPixel.acciones.lamina(); });
  await page.waitForTimeout(200);
  assert.ok((await rects()).texto, 'LÁMINA lo devuelve');
  // las tintas: el texto y la firma, con el selector de color (en el cajón de la piel INTERFAZ)
  if (await page.locator('.si-pixel [data-pixel="tinta-texto"] input').count()) {
    await page.locator('.si-abrir').click();
    await page.locator('.si-pixel [data-pixel="tinta-texto"] input').fill('#ff3b30');
    await page.locator('.si-pixel [data-pixel="tinta-firma"] input').fill('#00e5ff');
    await page.locator('.si-abrir').click();
    const tintas = await page.evaluate(() => {
      const L = flipPixel._lamina(), out = PK.run(PK.scene('paisaje', 720, 960), 960, 1280, { frames: 1, start: 7000 }), d = PK.px(out), R = flipPixel.state().lamina.rects.texto.map(v => v * 2);
      let rojo = 0; for (let y = R[1]; y < R[1] + R[3]; y++) for (let x = R[0]; x < R[0] + R[2]; x++) { const i = (y * out.width + x) * 4; if (d[i] === 255 && d[i + 1] === 59 && d[i + 2] === 48) rojo++; }
      return { texto: L.tintaTexto, firma: L.tintaFirma, rojo, muestra: document.querySelector('.si-pixel [data-pixel="tinta-texto"] i').style.background };
    });
    assert.ok(tintas.texto === '#ff3b30' && tintas.firma === '#00e5ff' && tintas.rojo > 100, 'el texto y la firma, cada uno con su tinta elegida: ' + JSON.stringify(tintas));
    await page.evaluate(() => flipPixel._lamina({ tintaTexto: '#f4f4f0', tintaFirma: '#f4f4f0' }));
    step('tintas del texto y de la firma con el selector de color', { texto: tintas.texto, firma: tintas.firma });
  }
  // FIRMA: el dedo dibuja una firma; otra vuelta, GOTEO; otra, nada
  await page.locator('.pixel-rapidas [data-pixel="firma"]').click();
  assert.equal(await page.evaluate(() => flipPixel.state().lamina.modo), 'firma');
  const box = await page.evaluate(() => { const r = display.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  await page.mouse.move(box[0] + box[2] * 0.2, box[1] + box[3] * 0.8); await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(box[0] + box[2] * (0.2 + i * 0.02), box[1] + box[3] * (0.8 - Math.sin(i) * 0.04));
  await page.mouse.up();
  await page.waitForTimeout(200);
  const dibujo = await page.evaluate(() => ({ grupos: flipPixel.state().lamina.grupos, r: flipPixel.state().lamina.rects.grupos[0] }));
  assert.ok(dibujo.grupos === 1 && dibujo.r && dibujo.r[2] > 40, 'FIRMA dibuja con el dedo: ' + JSON.stringify(dibujo));
  await page.locator('.pixel-rapidas [data-pixel="firma"]').click();
  await page.locator('.pixel-rapidas [data-pixel="firma"]').click();
  assert.equal(await page.evaluate(() => flipPixel.state().lamina.modo), null);
  if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(shots, '04-app.png'), scale: 'css' }); }
  step('en la app: su motor, sus mandos y teclas; escribir, mover, quitar y dibujar sobre el visor', { teclas: app.teclas, sliders: app.sliders });

  // ── 4 · Salidas: foto, video (tope de 10 s), GIF (al carrete; se corta solo a los 10 s) ──
  await page.evaluate(() => { window.__tomas = []; window._downloadBlob = function (blob, name) { window.__tomas.push({ blob, name }); }; });
  const toma = async (n = 1, ms = 25000) => { await page.waitForFunction(k => window.__tomas.length >= k, n, { timeout: ms }); };
  await page.locator('#deckShutter').click();
  await toma(1);
  const foto = await page.evaluate(async () => {
    const { blob, name } = window.__tomas[0], bmp = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    // píxel parejo: casi todo punto es igual a su vecino de la derecha (cada punto de la pieza ocupa varios)
    let igual = 0, n = 0;
    for (let y = 0; y < c.height; y += 7) for (let x = 0; x < c.width - 1; x += 3) { const i = (y * c.width + x) * 4; n++; if (Math.abs(d[i] - d[i + 4]) + Math.abs(d[i + 1] - d[i + 5]) + Math.abs(d[i + 2] - d[i + 6]) < 18) igual++; }
    return { name, w: bmp.width, h: bmp.height, igual: igual / n, type: blob.type };
  });
  assert.ok(/\.jpg$/.test(foto.name) && foto.w >= 640 && foto.igual > 0.8, 'la foto sale con el píxel parejo: ' + JSON.stringify(foto));
  const tope = await page.evaluate(() => [flipPixel.tope('cam'), String(startRecTimer).includes('flipPixel.tope')]);
  assert.deepEqual(tope, [10, true], 'el video de esta variante se corta a los 10 s');
  let video = null;
  if (await page.evaluate(() => typeof MediaRecorder === 'function' && typeof display.captureStream === 'function')) {
    await page.locator('#deckModeSwitch').click();
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 10000 });
    await page.waitForTimeout(2200);
    await page.locator('#deckShutter').click();
    await toma(2);
    const v = await page.evaluate(() => { const { blob, name } = window.__tomas[1]; return { name, size: blob.size }; });
    const bytes = await page.evaluate(async () => Array.from(new Uint8Array(await window.__tomas[1].blob.arrayBuffer())));
    const file = path.join(tmp, v.name);
    fs.writeFileSync(file, Buffer.from(bytes));
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=width,height', '-of', 'json', file]).toString());
    video = { name: v.name, size: v.size, dur: +Number(info.format.duration).toFixed(2), w: info.streams[0].width, h: info.streams[0].height };
    assert.ok(video.dur > 1.4 && video.dur < 3.6 && video.size > 10000, 'el video se guarda por la vía de siempre: ' + JSON.stringify(video));
    await page.locator('#deckModeSwitch').click();
    await page.waitForFunction(() => camMode === 'foto');
  }
  // GIF: la tecla GIF y el disparador; otra vez el disparador para terminar
  await page.locator('.pixel-rapidas [data-pixel="gif"]').click();
  const n0 = await page.evaluate(() => window.__tomas.length);
  await page.locator('#deckShutter').click();
  await page.waitForFunction(() => flipPixel.state().gif.on, null, { timeout: 5000 });
  const grabando = await page.evaluate(() => document.getElementById('btnCapture').classList.contains('recording'));
  await page.waitForTimeout(1600);
  await page.locator('#deckShutter').click();
  await toma(n0 + 1);
  const gifCam = await page.evaluate(async n => { const { blob, name } = window.__tomas[n]; return { name, type: blob.type, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())), st: flipPixel.state() }; }, n0);
  const g = flipGif.lee(Uint8Array.from(gifCam.bytes));
  fs.writeFileSync(path.join(tmp, 'cam.gif'), Buffer.from(gifCam.bytes));
  assert.ok(grabando, 'mientras graba, el disparador lo dice');
  assert.ok(/\.gif$/.test(gifCam.name) && gifCam.type === 'image/gif', 'sale un GIF: ' + gifCam.name);
  assert.ok(g && !g.roto && g.bucle && g.cuadros >= 8, 'GIF89a en bucle, con sus cuadros: ' + JSON.stringify(g && { cuadros: g.cuadros, bucle: g.bucle }));
  assert.deepEqual([g.w, g.h], gifCam.st.fina, 'a la medida de la rejilla fina');
  assert.ok(g.tabla <= 64, 'paleta corta: ' + g.tabla);
  // los colores del GIF (descodificado por ffmpeg) son los de la paleta y las tintas
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(tmp, 'cam.gif'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const colores = new Set();
  for (let i = 0; i < raw.length; i += 3) colores.add((raw[i] << 16) | (raw[i + 1] << 8) | raw[i + 2]);
  assert.ok(colores.size <= gifCam.st.K + 2 && colores.size >= 8, 'el GIF lleva la paleta corta de la escena: ' + colores.size);
  const enCarrete = await page.evaluate(async () => (await flipCarrete.list()).filter(c => c.type === 'image/gif').length);
  assert.ok(enCarrete >= 1, 'el GIF cae al carrete');
  // el tope: solo, a los 10 s
  const n1 = await page.evaluate(() => window.__tomas.length);
  await page.locator('#deckShutter').click();
  await page.waitForFunction(() => flipPixel.state().gif.on, null, { timeout: 5000 });
  await page.waitForTimeout(10900);
  await toma(n1 + 1, 15000);
  const largo = await page.evaluate(async n => { const { blob } = window.__tomas[n]; return Array.from(new Uint8Array(await blob.arrayBuffer())); }, n1);
  const g10 = flipGif.lee(Uint8Array.from(largo)), dur10 = g10.retardos.reduce((s, v) => s + v, 0) / 100;
  assert.ok(dur10 > 9 && dur10 < 10.6, 'el GIF se corta solo a los 10 s: ' + dur10);
  await page.locator('.pixel-rapidas [data-pixel="gif"]').click();
  step('salidas: foto parejo, video por su vía (tope 10 s), GIF en bucle con su paleta, al carrete, cortado a los 10 s', { foto: [foto.w, foto.h], video, gif: { cuadros: g.cuadros, w: g.w, h: g.h, colores: colores.size, kb: Math.round(gifCam.bytes.length / 1024) }, gif10: { cuadros: g10.cuadros, s: dur10, kb: Math.round(largo.length / 1024) } });

  // ── 5 · Un archivo: ARCHIVO → EDIT con su capa; GIF de una foto (una vuelta de gotas) y de un video ──
  const png = path.join(tmp, 'paisaje.png');
  fs.writeFileSync(png, Buffer.from((await page.evaluate(() => PK.scene('paisaje', 900, 1200).toDataURL('image/png'))).split(',')[1], 'base64'));
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.locator('.pixel-rapidas [data-pixel="archivo"]').click()]);
  await chooser.setFiles(png);
  await page.waitForFunction(() => activeTab === 'edit' && editSource.type === 'photo', null, { timeout: 10000 });
  const f0 = await page.evaluate(() => flipPixel.state().frames);
  await page.waitForFunction(f => flipPixel.state().frames > f + 5, f0, { timeout: 10000 });
  const edit = await page.evaluate(() => ({ capas: editSteps.map(s => [s.engine, s.family, s.variant]), teclas: !document.querySelector('.pixel-edit').hidden, activa: flipPixel.enEdit() }));
  assert.deepEqual(edit, { capas: [['cam', 'CONSOLA', 'PIXEL']], teclas: true, activa: true }, 'con EDIT de fábrica, ARCHIVO deja una sola capa PÍXEL FINO con sus teclas');
  if (shots) await page.screenshot({ path: path.join(shots, '05-edit-foto.png'), scale: 'css' });
  await page.evaluate(() => flipPixel._trazo('goteo', [0.3, 0.2, 0.62, 0.24]));
  await page.locator('.pixel-edit [data-pixel="gif"]').click();
  const n2 = await page.evaluate(() => window.__tomas.length);
  await page.locator('#deckShutter').click();
  await toma(n2 + 1, 15000);
  const gf = await page.evaluate(async n => Array.from(new Uint8Array(await window.__tomas[n].blob.arrayBuffer())), n2);
  const gFoto = flipGif.lee(Uint8Array.from(gf)), durFoto = gFoto.retardos.reduce((s, v) => s + v, 0) / 100;
  fs.writeFileSync(path.join(tmp, 'foto.gif'), Buffer.from(gf));
  if (shots) fs.copyFileSync(path.join(tmp, 'foto.gif'), path.join(shots, '06-edit-foto-goteo.gif'));
  assert.ok(gFoto.cuadros >= 20 && durFoto > 2.6 && durFoto < 3.4, 'con una foto y GOTEO, el GIF es una vuelta de las gotas (3 s): ' + JSON.stringify({ cuadros: gFoto.cuadros, s: durFoto }));
  // un video de 3 s: el GIF lo toma entero, desde el principio, hasta que da la vuelta
  const mp4 = path.join(tmp, 'nube.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-i', png, '-t', '3', '-vf', "scale=480:640,crop=480:640:'mod(t*60,40)':0,format=yuv420p", '-r', '24', '-c:v', 'libx264', mp4]);
  await page.setInputFiles('#editFileInput', mp4);
  await page.waitForFunction(() => editSource.type === 'video' && editVideoEl.videoWidth > 0, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const n3 = await page.evaluate(() => window.__tomas.length);
  await page.locator('#deckShutter').click();
  await toma(n3 + 1, 15000);
  const gv = await page.evaluate(async n => Array.from(new Uint8Array(await window.__tomas[n].blob.arrayBuffer())), n3);
  const gVid = flipGif.lee(Uint8Array.from(gv)), durVid = gVid.retardos.reduce((s, v) => s + v, 0) / 100;
  assert.ok(durVid > 2.2 && durVid < 3.8, 'con un video, el GIF es el video entero (3 s), en bucle: ' + JSON.stringify({ cuadros: gVid.cuadros, s: durVid }));
  await page.evaluate(() => { flipPixel._borraTrazos(); flipPixel._lamina({ gif: false }); });
  step('un archivo: ARCHIVO → EDIT con su capa; GIF de una foto con gotas y de un video', { foto: { cuadros: gFoto.cuadros, s: durFoto, kb: Math.round(gf.length / 1024) }, video: { cuadros: gVid.cuadros, s: durVid } });
  // con la capa TRAZO de ESTUDIO abierta encima, el visor es suyo: las teclas de la lámina se apartan y,
  // aunque FIRMA esté puesta, el dedo dibuja en TRAZO y no en la lámina
  if (await page.locator('#btnEditAddTrazo').count()) {
    await page.evaluate(() => flipPixel.acciones.firma());
    await page.locator('#btnEditAddTrazo').click();
    await page.waitForTimeout(300);
    const conTrazo = await page.evaluate(() => ({ armada: !!flipTrazo.state().armed, teclas: !document.querySelector('.pixel-edit').hidden, grupos: flipPixel.state().lamina.grupos }));
    const eb = await page.evaluate(() => { const r = editCanvas.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    await page.mouse.move(eb[0] + eb[2] * 0.3, eb[1] + eb[3] * 0.5); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(eb[0] + eb[2] * (0.3 + i * 0.04), eb[1] + eb[3] * 0.5);
    await page.mouse.up();
    await page.waitForTimeout(200);
    const tras = await page.evaluate(() => ({ grupos: flipPixel.state().lamina.grupos, trazo: flipTrazo.state().layers.reduce((s, l) => s + l.strokes, 0) }));
    assert.ok(conTrazo.armada && !conTrazo.teclas, 'con el panel de TRAZO abierto, las teclas de la lámina no tapan el lienzo: ' + JSON.stringify(conTrazo));
    assert.ok(tras.grupos === conTrazo.grupos && tras.trazo >= 1, 'y el dedo es de TRAZO, no de la lámina: ' + JSON.stringify(tras));
    await page.evaluate(() => { flipPixel._lamina({ modo: null }); });
    step('convive con la capa TRAZO de ESTUDIO: con su panel abierto, el dedo y la esquina son suyos', { trazos: tras.trazo });
  }
  // ARCHIVO no borra lo armado: con capas puestas, reutiliza la suya; si no la hay, la añade encima
  const capasAntes = await page.evaluate(() => editSteps.map(s => s.engine + (s.family ? ':' + s.variant : '')));
  let [ch2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.evaluate(() => flipPixel.acciones.archivo())]);
  await ch2.setFiles(png);
  await page.waitForTimeout(400);
  const reutiliza = await page.evaluate(() => editSteps.map(s => s.engine + (s.family ? ':' + s.variant : '')));
  assert.deepEqual(reutiliza, capasAntes, 'con su capa ya puesta, ARCHIVO la reutiliza y no toca las demás: ' + JSON.stringify(reutiliza));
  // se quita la capa PÍXEL FINO (como una persona, con su ✕) y queda otra: ARCHIVO la pone encima
  const iPix = capasAntes.indexOf('cam:PIXEL');
  if (iPix >= 0 && capasAntes.length > 1) {
    await page.locator(`#editLayersList [data-act="remove"][data-i="${iPix}"]`).click();
    const quedan = await page.evaluate(() => editSteps.map(s => s.engine + (s.family ? ':' + s.variant : '')));
    [ch2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.evaluate(() => flipPixel.acciones.archivo())]);
    await ch2.setFiles(png);
    await page.waitForTimeout(400);
    const encima = await page.evaluate(() => editSteps.map(s => s.engine + (s.family ? ':' + s.variant : '')));
    assert.deepEqual(encima, [...quedan, 'cam:PIXEL'], 'sin la suya, ARCHIVO la añade encima de lo armado: ' + JSON.stringify([quedan, encima]));
    step('ARCHIVO no borra lo armado en EDIT: reutiliza su capa o la añade encima', { antes: capasAntes, despues: encima });
  }

  // ── 6 · Lo que cuesta un cuadro (visor de 1024 × 1364, con la paleta al día) ──
  const costo = await page.evaluate(() => {
    const src = PK.scene('paisaje', 720, 1280), out = document.createElement('canvas'); out.width = 1024; out.height = 1364;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < 5; i++) { renderPixel(src, 720, 1280, ctx, false, 'PIXEL', { now: 9000 + i * 40, path: 'preview' }); ctx.getImageData(0, 0, 1, 1); }
    const T = [];
    for (let i = 0; i < 40; i++) { const t0 = performance.now(); renderPixel(src, 720, 1280, ctx, false, 'PIXEL', { now: 10000 + i * 40, path: 'preview' }); ctx.getImageData(0, 0, 1, 1); T.push(performance.now() - t0); }
    T.sort((a, b) => a - b);
    return { mediana: +T[20].toFixed(2), p90: +T[36].toFixed(2) };
  });
  step('costo por cuadro', costo);

  assert.deepEqual(errors, [], 'sin errores de página');
  console.log('PIXELART OK · ' + ENGINE + ' · ' + JSON.stringify(costo));
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch(error => { console.error(error); process.exit(1); });
