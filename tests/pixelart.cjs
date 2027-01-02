// PÍXEL FINO, la variante de VIRTUAL que hace píxel art de detalle con su lámina, y su GIF. Con escenas
// dibujadas aquí (un paisaje desde la boca de un túnel, un degradado a negro, un borde duro), pasadas
// por el motor en un lienzo propio, se comprueba con números:
//   · rejilla: cada punto de la pieza sale como un bloque parejo (240 de lado corto de fábrica);
//   · paleta corta y de la escena: los colores de la salida son los de la paleta, entre 8 y 32;
//   · tramado poco y ORDENADO: en el degradado, franjas cortas de damero puestas en la rejilla; sin TRAMA
//     nada; con TRAMA alta, también 25 y 75 %; un borde duro sale limpio; la textura fina, en racimos;
//   · la conversión afinada (v136): ramas finas a cualquier ángulo enteras y de un punto (carta de líneas),
//     sombras de en medio con más escalones sin perder contraste, verdes sin neón y la búsqueda de color
//     intacta, y en una pared lisa el contorno entre tonos menos recto (cada ajuste, frente a apagarlo);
//   · estable: con ruido de sensor en cada cuadro, casi ningún punto cambia y la paleta no se mueve;
//   · lámina: bandas negras, tira de código con sus barras sobre blanco, renglón vertical y los dos
//     renglones de abajo; una FIRMA es una línea de un punto (de la rejilla fina) y el GOTEO escurre
//     gotas que se mueven;
//   · en la app: la variante se elige como una persona, sus teclas salen en la banda, tocar el texto
//     lo deja escribir, arrastrar mueve y sacar del cuadro quita, FIRMA dibuja con el dedo;
//   · las tareas de la lámina como una persona, a toques en el teléfono (395 × 741 y 395 × 821, las dos
//     pieles) y con ratón en la computadora: poner, cambiar y quitar el texto; firmar, deshacer un trazo,
//     quitar una firma (tocarla la elige: contorno y ✕), quitar todas y deshacerlo; cada una en dos
//     toques o menos, sin nada encimado ni cortado; el pellizco del visor deshace el trazo a medias; lo
//     elegido no se pinta en la imagen;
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
const { launch, openFlip, pickCamera, pickVariant, ENGINE, saveDataUrl, aLaVista, touch } = require('./lib/harness.cjs');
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
      // (y un pájaro oscuro que cruza el cielo, siempre dentro del túnel y lejos del código: la nube clara cae
      //  a menudo en los mismos colores que el cielo y el GIF de la cámara salía de un cuadro según la hora)
      if (t) { const x = cx - R * 0.5 + ((t * 0.3) % 1) * R; g.fillStyle = '#143823'; g.beginPath(); g.ellipse(x, cy - R * 0.3, R * 0.07, R * 0.035, 0, 0, 7); g.fill(); }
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
    // carta de ramas: líneas oscuras sobre cielo a cinco ángulos y tres grosores (puntos de la fuente; la
    // pieza va a 4 puntos de fuente por punto), con un tronco del mismo oscuro para que la paleta lo tenga
    carta(g, w, h) {
      g.fillStyle = '#d4dfe9'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#3d2b1f'; g.fillRect(0, 0, 60, h);
      const ang = [15, 26.6, 35, 45, 63.4], gros = [1.65, 2.04, 3.2], L = [];
      g.strokeStyle = '#3d2b1f'; g.lineCap = 'butt';
      gros.forEach((gr, gi) => ang.forEach((a, ai) => {
        const cx = 60 + (ai + 0.5) * (w - 60) / ang.length, cy = (gi + 0.5) * h / gros.length, len = Math.min((w - 60) / ang.length, h / gros.length) * 0.8;
        const dx = Math.cos(a * Math.PI / 180), dy = -Math.sin(a * Math.PI / 180);
        g.lineWidth = gr; g.beginPath(); g.moveTo(cx - dx * len / 2, cy - dy * len / 2); g.lineTo(cx + dx * len / 2, cy + dy * len / 2); g.stroke();
        L.push({ cx, cy, dx, dy, len, g: gr });
      }));
      window.__carta = L;
    },
    // sombras bajo sol duro: pared clara al sol, una franja de penumbra con escalones de luz suaves (follaje
    // a la sombra, con textura leve) y abajo negro cortado, como lo deja la cámara
    sombras(g, w, h) {
      const im = g.createImageData(w, h), d = im.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, f = y / h;
        let c;
        if (f < 0.35) c = [205, 200, 186];
        else if (f < 0.75) { const k = (f - 0.35) / 0.4, v = 70 - 48 * k + 6 * (vn(x / 7, y / 7) - 0.5); c = [v * 0.85, v, v * 0.7]; }
        else c = [23, 26, 23];
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    },
    // verde de clorofila al sol (casi neón) y una pared, para ver el tope de croma
    neon(g, w, h) {
      g.fillStyle = '#c8c0b0'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { g.fillStyle = ['#7cff10', '#5ae000', '#a8ff30', '#3cb000', '#9cf000', '#2c8a00'][i]; g.fillRect(w * 0.1 + i * w * 0.13, h * 0.2, w * 0.12, h * 0.6); }
    },
    // pared lisa con manchas suaves y la luz que la cruza en diagonal
    pared(g, w, h) {
      const im = g.createImageData(w, h), d = im.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = 120 + 90 * (x + y) / (w + h) + 14 * (vn(x / 40, y / 40) - 0.5); d[i] = v; d[i + 1] = v * 0.97; d[i + 2] = v * 0.9; d[i + 3] = 255; }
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
  // ramas de la carta: por rama, qué parte del eje queda cubierta (un punto oscuro a ≤ 1), en cuántos trozos
  // 8-conexos y qué parte de sus puntos forma codos dobles (bloques de 2 × 2 con 3 o más)
  function ramas(A, k) {
    const { a, W, H } = A, oscuro = new Uint8Array(a.length);
    for (let p = 0; p < a.length; p++) { const v = a[p]; oscuro[p] = (0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) < 140 ? 1 : 0; }
    return window.__carta.map(l => {
      const cx = l.cx / k, cy = l.cy / k, half = l.len / 2 / k;
      let cub = 0, ne = 0;
      for (let t = -half + 1; t <= half - 1; t += 0.5) { const x = cx + t * l.dx - 0.5, y = cy + t * l.dy - 0.5; ne++; let ok = 0; for (let j = -1; j <= 1 && !ok; j++) for (let i = -1; i <= 1 && !ok; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X >= 0 && Y >= 0 && X < W && Y < H && oscuro[Y * W + X]) ok = 1; } cub += ok; }
      const cerca = (x, y) => Math.abs(-(x + 0.5 - cx) * l.dy + (y + 0.5 - cy) * l.dx) <= 2.5 && Math.abs((x + 0.5 - cx) * l.dx + (y + 0.5 - cy) * l.dy) <= half + 1;
      const x0 = Math.floor(cx - half - 2), x1 = Math.ceil(cx + half + 2), y0 = Math.max(0, Math.floor(cy - half - 2)), y1 = Math.min(H, Math.ceil(cy + half + 2));
      const visto = new Uint8Array(a.length); let trozos = 0, pts = 0, codos = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = y * W + x; if (!oscuro[p] || !cerca(x, y)) continue;
        pts++; if (x + 1 < W && y + 1 < H && oscuro[p] + oscuro[p + 1] + oscuro[p + W] + oscuro[p + W + 1] >= 3) codos++;
        if (visto[p]) continue; trozos++; const pila = [p]; visto[p] = 1;
        while (pila.length) { const q = pila.pop(), qx = q % W, qy = (q - qx) / W; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = qx + i, Y = qy + j; if (X < x0 || Y < y0 || X >= x1 || Y >= y1) continue; const r = Y * W + X; if (oscuro[r] && !visto[r] && cerca(X, Y)) { visto[r] = 1; pila.push(r); } } }
      }
      return { g: l.g, cobertura: cub / ne, trozos, codos: codos / Math.max(1, pts) };
    });
  }
  // colores efectivos (2^entropía) de los puntos en una franja de filas, y la luz media (lineal) de otra
  function efectivos(A, y0, y1) { const { a, W } = A, m = new Map(); let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { const v = a[y * W + x]; m.set(v, (m.get(v) || 0) + 1); n++; } let Hh = 0; for (const c of m.values()) { const q = c / n; Hh -= q * Math.log2(q); } return Math.pow(2, Hh); }
  function luzMedia(A, y0, y1) { const { a, W } = A, f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { const v = a[y * W + x]; s += 0.2126 * f(v >> 16) + 0.7152 * f((v >> 8) & 255) + 0.0722 * f(v & 255); n++; } return s / n; }
  // croma Oklab mayor de los colores verdes de la salida
  function cromaVerde(A) { const { a } = A; let mx = 0; const L = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; for (const v of new Set(a)) { const r = L(v >> 16), g = L((v >> 8) & 255), b = L(v & 255); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s2 = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); const A2 = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s2, B2 = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s2, h = (Math.atan2(B2, A2) * 180 / Math.PI + 360) % 360; if (h > 100 && h < 170) mx = Math.max(mx, Math.hypot(A2, B2)); } return mx; }
  // la misma partición: cada color de una salida corresponde a uno solo de la otra, y al revés
  function mismaParticion(A, B) { const f = new Map(), g = new Map(); for (let p = 0; p < A.a.length; p++) { const x = A.a[p], y = B.a[p]; if (f.has(x) && f.get(x) !== y) return false; if (g.has(y) && g.get(y) !== x) return false; f.set(x, y); g.set(y, x); } return true; }
  // contorno recto entre tonos: parte del contorno (entre puntos de distinto color) que va en tramos
  // horizontales o verticales de 6 o más
  function rectos(A) { const { a, W, H } = A; let tot = 0, rec = 0; for (let y = 0; y < H - 1; y++) { let run = 0; for (let x = 0; x <= W; x++) { const on = x < W && a[y * W + x] !== a[(y + 1) * W + x]; if (on) { tot++; run++; } else { if (run >= 6) rec += run; run = 0; } } } for (let x = 0; x < W - 1; x++) { let run = 0; for (let y = 0; y <= H; y++) { const on = y < H && a[y * W + x] !== a[y * W + x + 1]; if (on) { tot++; run++; } else { if (run >= 6) rec += run; run = 0; } } } return { rectos: rec / Math.max(1, tot), contorno: tot }; }
  window.PK = { scene, run, px, art, parejos, tramado, manchas, ramas, efectivos, luzMedia, cromaVerde, mismaParticion, rectos, hex };
};

// Deslizamientos que cada tarea necesita para traer sus teclas a la vista, medidos en cada pantalla con
// Chromium. (El iPhone del motor de Safari todavía no tiene su medida: sin ella la prueba lo dice.)
const SIN_DESLIZAR = { cambiarTexto: 0, quitarTexto: 0, ponerTexto: 0, vaciarTexto: 0, firmar: 0, deshacerTrazo: 0,
  terminar: 0, quitarFirma: 0, devolverFirma: 0, quitarTodas: 0, deshacerTodas: 0 };
const TOPE_DESLIZAMIENTOS = {
  '395 × 741': { ...SIN_DESLIZAR, goteo: 1 },
  '395 × 821 · OBJETO': { ...SIN_DESLIZAR, cambiarTexto: 2, firmar: 1, quitarTodas: 2, deshacerTodas: 2 },
  '1280 × 800 · INTERFAZ': { ...SIN_DESLIZAR, goteo: 1 },
};
// ── Las tareas de la lámina como una persona ──
// Toques de verdad en el teléfono con Chromium (por el protocolo del navegador: pasan por touch-action y
// captura); ratón en la computadora y con el motor de Safari. Cada tarea cuenta sus toques.
function persona(page, tel) {
  let cdp = null;
  const K = { n: 0 };
  K.deslizamientos = 0;
  K.tapAt = async (x, y) => {
    K.n++;
    if (tel && ENGINE === 'webkit') {
      await touch(page, 'touchStart', { x, y });
      await touch(page, 'touchEnd', { x, y });
    } else if (tel) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await page.waitForTimeout(220);
  };
  K.tap = async sel => {
    const l = page.locator(sel).filter({ visible: true }).first();
    // (v181: las teclas de PÍXEL FINO que no caben van detrás de «opciones»; su toque también cuenta)
    const opciones = page.locator('#cameraOptionsOpen');
    if (!await l.count() && await opciones.isVisible()) { const o = await opciones.boundingBox(); await K.tapAt(o.x + o.width / 2, o.y + o.height / 2); }
    assert.ok(await l.count(), 'a la vista para tocarla: ' + sel);
    await aLaVista(page, l, { onSwipe: () => K.deslizamientos++ });
    const b = await l.boundingBox();
    // (lo que se ve es lo que se toca: nada encima de la tecla)
    assert.ok(await page.evaluate(([x, y, s]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest(s); }, [b.x + b.width / 2, b.y + b.height / 2, sel]), 'nada tapa ' + sel);
    await K.tapAt(b.x + b.width / 2, b.y + b.height / 2);
  };
  K.drag = async pts => {
    if (tel && ENGINE === 'chromium') {
      cdp = cdp || await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
      for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 4; k++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ax + (bx - ax) * k / 4, y: ay + (by - ay) * k / 4, id: 1 }] }); await page.waitForTimeout(10); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down();
      for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 4 });
      await page.mouse.up();
    }
    await page.waitForTimeout(220);
  };
  // (dos dedos en el visor a media firma: el segundo es un pellizco del zoom)
  K.pellizcoAMedias = async (a, b) => {
    cdp = cdp || await page.context().newCDPSession(page);
    const pt = (p, id) => ({ x: p[0], y: p[1], id });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(a, 1)] });
    for (let k = 1; k <= 3; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt([a[0] + 6 * k, a[1] + 3 * k], 1)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt([a[0] + 18, a[1] + 9], 1), pt(b, 2)] });
    for (let k = 1; k <= 4; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt([a[0] + 18 - 8 * k, a[1] + 9], 1), pt([b[0] + 8 * k, b[1]], 2)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
  };
  K.cuenta = async fn => { const n0 = K.n; await fn(); return K.n - n0; };
  return K;
}
// Teclas de la lámina, la variante, la barrita de lo elegido y las fichas del visor: ninguna se cruza con
// otra ni sale cortada (el nombre de la variante tampoco).
const ENCIMADOS = () => {
  // Una ficha desplazada sólo ocupa la porción que se ve dentro de su tira.
  const expuesto = el => {
    const r = el.getBoundingClientRect(), tira = el.closest('[data-cam-tira]');
    if (!tira) return r;
    const t = tira.getBoundingClientRect(), left = Math.max(r.left,t.left), right = Math.min(r.right,t.right);
    return { left, right, width: Math.max(0,right-left), top: r.top, bottom: r.bottom, height: r.height };
  };
  const vis = el => { if (!el || el.closest('[hidden]')) return false; const r = expuesto(el), s = getComputedStyle(el); if (!(r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight)) return false;
    // (v137: lo que una hoja abierta tapa por completo —el riel del visor bajo el cajón— no está a la vista)
    const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
    return !top || top === el || el.contains(top) || top.contains(el); };
  const R = [...document.querySelectorAll('[data-pixel], #navRail button, .pixel-barra .pixel-mini, #gesCuadro, #deckShutter')].filter(vis).map(e => ({ e, r: expuesto(e), n: e.dataset.pixel || e.id || e.className.split(' ')[0] }));
  const cruces = [], cortes = [];
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i].r, b = R[j].r;
    if (R[i].e.contains(R[j].e) || R[j].e.contains(R[i].e)) continue;
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) cruces.push(R[i].n + '×' + R[j].n);
  }
  for (const { e, n, r } of R) {
    for (const t of e.querySelectorAll('span, b, small')) if (vis(t) && t.scrollWidth > t.clientWidth + 1) cortes.push(n + ': ' + t.textContent);
    if (r.left < -1 || r.right > innerWidth + 1) cortes.push(n + ' se sale de la pantalla');
  }
  const v = document.querySelector('#navRail [data-nav-open="variants"] span');
  if (v && vis(v) && v.scrollWidth > v.clientWidth + 1) cortes.push('el nombre de la variante: ' + v.textContent);
  return cruces.concat(cortes);
};
async function tareas(page, { tel, piel, donde }) {
  const K = persona(page, tel), toques = {}, deslizamientos = {}, encimados = {};
  // Cada tarea cuenta sus toques y los deslizamientos con que trae sus teclas a la vista.
  const tarea = async (k, fn) => { const d0 = K.deslizamientos; toques[k] = await K.cuenta(fn); deslizamientos[k] = K.deslizamientos - d0; };
  const L = () => page.evaluate(() => flipPixel.state().lamina);
  const caja = () => page.evaluate(() => { const r = display.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const fino = (R, fx, fy) => page.evaluate(([R, fx, fy]) => { const r = display.getBoundingClientRect(), F = flipPixel.state().fina; return [r.left + (R[0] + R[2] * fx) / F[0] * r.width, r.top + (R[1] + R[3] * fy) / F[1] * r.height]; }, [R, fx, fy]);
  const mide = async k => { encimados[k] = await page.evaluate(ENCIMADOS); assert.deepEqual(encimados[k], [], donde + ' · ' + k + ': nada encimado ni cortado'); };
  await page.evaluate(() => { flipPixel._borraTrazos(); flipPixel._lamina({ on: true, modo: null, pluma: 'firma', gif: false, texto: { s: null, x: null, y: null, oculto: false }, codigo: { s: null, x: null, y: null, oculto: false } }); });
  await page.waitForTimeout(300);
  await mide('en reposo');
  // cambiar el texto de fábrica: TEXTO abre el teclado sobre él, todo elegido; lo escrito lo sustituye
  await tarea('cambiarTexto', () => K.tap('[data-pixel="texto"]'));
  const abierto = await page.evaluate(() => { const t = document.activeElement; return { cual: flipPixel.state().lamina.escribiendo, foco: t && t.classList.contains('pixel-editor'), todo: t && t.selectionStart === 0 && t.selectionEnd === t.value.length }; });
  assert.deepEqual(abierto, { cual: 'texto', foco: true, todo: true }, 'TEXTO abre el teclado sobre el texto, con todo elegido');
  await mide('escribiendo');
  await page.keyboard.type('hola desde el túnel');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  assert.equal((await L()).texto, 'hola desde el túnel', 'lo escrito sustituye al de fábrica');
  // quitar el texto: tocarlo en la imagen lo edita y enseña su ✕; la ✕ lo quita y en su sitio queda ↶
  let [x, y] = await fino((await L()).rects.texto, 0.2, 0.5);
  await tarea('quitarTexto', async () => { await K.tapAt(x, y); assert.equal((await L()).escribiendo, 'texto', 'tocar el texto lo edita'); await K.tap('.pixel-barra [data-pixel="quita"]'); });
  let l = await L();
  assert.ok(!l.textoPuesto && l.vuelve && !l.escribiendo, 'la ✕ quita el texto y deja ↶: ' + JSON.stringify(l));
  // (y se recuerda)
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flip.pixel.lamina')).texto.oculto), true, 'quitar el texto se recuerda');
  // poner el texto: la misma tecla TEXTO lo devuelve (el suyo, caret al final) y abre el teclado
  await tarea('ponerTexto', () => K.tap('[data-pixel="texto"]'));
  l = await L();
  assert.ok(l.textoPuesto && l.escribiendo === 'texto' && l.texto === 'hola desde el túnel', 'TEXTO lo vuelve a poner: ' + JSON.stringify(l));
  await page.keyboard.press('End'); await page.keyboard.type('!'); await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  assert.equal((await L()).texto, 'hola desde el túnel!', 'y se sigue escribiendo donde estaba');
  // quitarlo vaciándolo; TEXTO devuelve el de fábrica
  [x, y] = await fino((await L()).rects.texto, 0.2, 0.5);
  await tarea('vaciarTexto', () => K.tapAt(x, y));
  await page.evaluate(() => { const t = document.activeElement; t.select(); });
  await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  assert.ok(!(await L()).textoPuesto, 'vaciado, se quita');
  await K.tap('[data-pixel="texto"]'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  assert.ok(!(await L()).textoPuesto, 'Esc lo deja como estaba (quitado)');
  // firmar: FIRMA pasa a LISTO (encendida, en el mismo sitio) y salen BORRAR y ↶; dos trazos son una firma
  const sitio = () => page.locator('[data-pixel="firma"]').filter({ visible: true }).first().boundingBox();
  let dedo;
  await tarea('firmar', async () => {
    await aLaVista(page, '[data-pixel="firma"]', { onSwipe: () => K.deslizamientos++ });
    const fb = await sitio();
    dedo = [fb.x + fb.width / 2, fb.y + fb.height / 2];
    await K.tap('[data-pixel="firma"]');
  });
  l = await L();
  const fir = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-pixel="firma"]')].find(e => e.offsetParent); return { txt: b.textContent.trim(), on: b.classList.contains('is-on'), ver: [...document.querySelectorAll('[data-pixel]')].filter(e => e.offsetParent && e.closest('.pixel-rapidas, .pixel-teclas')).map(e => e.dataset.pixel) }; });
  assert.ok(l.modo === 'firma' && fir.on && fir.txt === 'LISTO' && fir.ver.includes('deshacer') && fir.ver.includes('borrar') && !fir.ver.includes('texto'), 'firmando se ve: LISTO encendida, BORRAR y ↶: ' + JSON.stringify(fir));
  const lb = await sitio();
  assert.ok(dedo[0] >= lb.x && dedo[0] <= lb.x + lb.width && dedo[1] >= lb.y && dedo[1] <= lb.y + lb.height, 'LISTO cae bajo el dedo que tocó FIRMA: ' + JSON.stringify([dedo, lb]));
  await mide('firmando');
  const b = await caja();
  await K.drag([[b[0] + b[2] * 0.2, b[1] + b[3] * 0.6], [b[0] + b[2] * 0.3, b[1] + b[3] * 0.52], [b[0] + b[2] * 0.42, b[1] + b[3] * 0.64], [b[0] + b[2] * 0.52, b[1] + b[3] * 0.56]]);
  await K.drag([[b[0] + b[2] * 0.24, b[1] + b[3] * 0.7], [b[0] + b[2] * 0.54, b[1] + b[3] * 0.68]]);
  assert.deepEqual(await page.evaluate(() => flipPixel._lamina().grupos.map(g => g.trazos.length)), [2], 'dos trazos, una firma');
  if (tel && ENGINE === 'chromium') {
    // un segundo dedo a media firma es el zoom del visor: el trazo a medias se deshace (y su ↶ también)
    const h0 = (await L()).deshacer;
    await K.pellizcoAMedias([b[0] + b[2] * 0.3, b[1] + b[3] * 0.3], [b[0] + b[2] * 0.7, b[1] + b[3] * 0.35]);
    assert.deepEqual([await page.evaluate(() => flipPixel._lamina().grupos.map(g => g.trazos.length)), (await L()).deshacer], [[2], h0], 'el pellizco deshace el trazo a medias, sin dejar rastro en ↶');
  }
  await tarea('deshacerTrazo', () => K.tap('[data-pixel="deshacer"]'));
  assert.deepEqual(await page.evaluate(() => flipPixel._lamina().grupos.map(g => g.trazos.length)), [1], '↶ quita solo el último trazo');
  await tarea('terminar', () => K.tap('[data-pixel="firma"]'));
  assert.equal((await L()).modo, null, 'LISTO deja de firmar');
  // quitar una firma: tocarla la elige (contorno y ✕); la ✕ la quita; ↶, en su sitio, la devuelve
  [x, y] = await fino((await L()).rects.grupos[0], 0.5, 0.5);
  await tarea('quitarFirma', async () => {
    await K.tapAt(x, y);
    const e = await page.evaluate(() => ({ elegida: flipPixel.state().lamina.elegida, contorno: !document.querySelector('.pixel-contorno').hidden }));
    assert.deepEqual(e, { elegida: 0, contorno: true }, 'tocar la firma la elige');
    await mide('firma elegida');
    await K.tap('.pixel-barra [data-pixel="quita"]');
  });
  l = await L();
  assert.ok(l.grupos === 0 && l.vuelve, 'la ✕ quita la firma y deja ↶: ' + JSON.stringify(l));
  await tarea('devolverFirma', () => K.tap('.pixel-barra [data-pixel="vuelve"]'));
  assert.equal((await L()).grupos, 1, '↶ la devuelve');
  // lo elegido no se pinta en la imagen (la lámina no cambia al elegir ni al soltar); tocar fuera la suelta
  const v0 = (await L()).version;
  await K.tapAt(x, y);
  assert.deepEqual([(await L()).elegida, (await L()).version], [0, v0], 'elegir no toca la lámina');
  await K.tapAt(b[0] + b[2] * 0.85, b[1] + b[3] * 0.85);
  assert.deepEqual([(await L()).elegida, (await L()).version], [null, v0], 'tocar fuera la suelta, y la lámina sigue igual');
  // quitar todas: FIRMA → BORRAR, sin preguntar; ↶ las devuelve
  await page.evaluate(() => flipPixel._trazo('goteo', [0.6, 0.3, 0.75, 0.35, 0.8, 0.28]));
  await page.waitForTimeout(150);
  await tarea('quitarTodas', async () => { await K.tap('[data-pixel="firma"]'); await K.tap('[data-pixel="borrar"]'); });
  assert.equal((await L()).grupos, 0, 'BORRAR las quita todas');
  assert.ok(await page.locator('[data-pixel="borrar"]').filter({ visible: true }).first().isDisabled(), 'sin firmas, BORRAR se apaga');
  await tarea('deshacerTodas', () => K.tap('[data-pixel="deshacer"]'));
  assert.equal((await L()).grupos, 2, '↶ las devuelve');
  await K.tap('[data-pixel="firma"]');
  // la pluma que gotea (en el cajón en INTERFAZ, en la fila mientras se firma en OBJETO): se recuerda
  if (piel === 'objeto') { await K.tap('[data-pixel="firma"]'); await K.tap('[data-pixel="goteo"]'); assert.equal((await L()).modo, 'goteo', 'GOTEO: se firma goteando'); await K.tap('[data-pixel="goteo"]'); await K.tap('[data-pixel="firma"]'); }
  else if (await page.locator('#navRail [data-nav-open="variants"]').isVisible()) {
    await tarea('goteo', async () => {
      await K.tap('#navRail [data-nav-open="variants"]');
      await mide('cajón abierto');
      await K.tap('.si-pixel [data-pixel="goteo"]');
    });
    assert.equal((await L()).pluma, 'goteo', 'GOTEO en el cajón: la próxima firma gotea');
    await K.tap('.si-pixel [data-pixel="goteo"]');
    // (barrido de medida, después de la tarea: cada tecla del cajón, entera en su sitio de la tira)
    for (const key of await page.locator('#navPicker[open] .si-pixel [data-pixel]:visible').all()) {
      const name = await key.getAttribute('data-pixel');
      await aLaVista(page, '#navPicker[open] .si-pixel [data-pixel="' + name + '"]');
      await mide('cajón abierto · ' + name);
    }
    await page.keyboard.press('Escape');
  }
  for (const [k, v] of Object.entries(toques)) assert.ok(v <= 3, donde + ' · ' + k + ': tres toques o menos, contando «opciones» (' + v + ')');
  // Deslizamientos por tarea, con el tope medido en cada pantalla.
  assert.ok(TOPE_DESLIZAMIENTOS[donde], donde + ' · sin tope de deslizamientos medido');
  assert.deepEqual(Object.keys(deslizamientos), Object.keys(TOPE_DESLIZAMIENTOS[donde]), donde + ' · tareas medidas');
  for (const [k, v] of Object.entries(deslizamientos)) assert.ok(v <= TOPE_DESLIZAMIENTOS[donde][k], donde + ' · ' + k + ': ' + v + ' deslizamientos (tope ' + TOPE_DESLIZAMIENTOS[donde][k] + ')');
  await page.waitForTimeout(400);      // (que el toque libre de antes no se junte con otro en un doble toque del visor)
  // (lo que la prueba deja como estaba: sin firmas y el visor a 1×, por si un toque libre cayó en él)
  const z = await page.evaluate(() => { flipPixel._borraTrazos(); const z = window.flipGestos && flipGestos.estado ? flipGestos.estado().z : 1; if (window.flipGestos && flipGestos.zoom) flipGestos.zoom(1); return z; });
  toques.zoomAlFinal = +Number(z).toFixed(2);
  return { ...toques, deslizamientos };
}

async function shot(page, canvasExpr, name) {
  if (!shots) return;
  const url = await page.evaluate(expr => (0, eval)(expr).toDataURL('image/png'), canvasExpr);
  saveDataUrl(path.join(shots, name + '.png'), url);
}

(async () => {
  const browser = await launch();
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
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
  // (v136: con CRESTAS y SOMBRAS la textura más fina que un punto queda algo menos agrupada que en v135 —ver
  //  informe—; el listón es que siga claramente por encima de no agrupar)
  assert.ok(motor.conR.menudos < motor.sinR.menudos * 0.75 && motor.conR.mancha > motor.sinR.mancha * 1.2, 'la textura fina sale en racimos (manchas de varios puntos), no en sal y pimienta: ' + JSON.stringify([motor.conR, motor.sinR]));
  assert.ok(motor.cambiosFila <= 1.25 && motor.dos > 0.97, 'el borde duro sale limpio, sin tramado: ' + JSON.stringify({ cambiosFila: motor.cambiosFila, dos: motor.dos }));
  assert.ok(motor.mov < 0.03 && motor.cambiosPal <= 1, 'con ruido de sensor no hierve: ' + JSON.stringify({ mov: motor.mov, cambiosPal: motor.cambiosPal }));
  step('el motor: rejilla, paleta de la escena, damero corto y ordenado, racimos sin huérfanos, bordes limpios, estable', { K: motor.K, parejo: +motor.parejo.toFixed(4), dameros: +motor.t1.dameros.toFixed(3), regular: +motor.t1.regular.toFixed(3), sueltos: [+motor.t1.sueltos.toFixed(4), +motor.tA.sueltos.toFixed(4)], huerfanos: [+motor.conR.huerfanos.toFixed(4), +motor.sinR.huerfanos.toFixed(4)], menudos: [+motor.conR.menudos.toFixed(3), +motor.sinR.menudos.toFixed(3)], mancha: [+motor.conR.mancha.toFixed(2), +motor.sinR.mancha.toFixed(2)], cambiosFila: +motor.cambiosFila.toFixed(2), mov: +motor.mov.toFixed(4) });
  await shot(page, 'window.__pkOut', '01-motor-paisaje');
  await shot(page, 'window.__pkGrad', '02-motor-degradado');
  await shot(page, 'window.__pkFollaje', '02b-motor-follaje');

  // ── 1b · La conversión afinada: cada ajuste frente a apagarlo ──
  const afina = await page.evaluate(() => {
    const corre = (escena, w, h, ajuste, opts = {}) => { flipPixel._afina(ajuste); flipPixel.release(); const o = PK.run(PK.scene(escena, w, h), 960, 1280, { frames: 3, opts }); flipPixel._afina(); return PK.art(o, 4); };
    flipPixel._lamina({ on: false });
    // ramas: la carta con CRESTAS y sin ellas
    const con = PK.ramas(corre('carta', 960, 1280, null), 4), sin = PK.ramas(corre('carta', 960, 1280, { crestas: false }), 4);
    const prom = (r, k) => r.reduce((s, x) => s + x[k], 0) / r.length;
    window.__pkCarta = PK.run(PK.scene('carta', 960, 1280), 960, 1280, { frames: 3 });
    // sombras: escalones en la penumbra y contraste sol / sombra, con SOMBRAS y sin ellas
    const sC = corre('sombras', 720, 960, null), sS = corre('sombras', 720, 960, { sombras: 0 });
    const filas = f => Math.round(320 * f);
    const sombra = A => ({ escalones: PK.efectivos(A, filas(0.4), filas(0.72)), contraste: (PK.luzMedia(A, 0, filas(0.3)) - PK.luzMedia(A, filas(0.8), 320)) / (PK.luzMedia(A, 0, filas(0.3)) + PK.luzMedia(A, filas(0.8), 320)) });
    // verdes: con ESTILO el neón baja y la búsqueda de color no cambia (misma partición en colores)
    const eC = corre('neon', 720, 960, null), eS = corre('neon', 720, 960, { estilo: false });
    // pared: con PINCEL, menos contorno recto
    // (sin tramado: se mide el contorno entre tonos lisos, no los bordes del damero)
    const pC = corre('pared', 720, 960, null, { trama: 0 }), pS = corre('pared', 720, 960, { pincel: 0 }, { trama: 0 });
    flipPixel._lamina({ on: true });
    return {
      ramas: { con: { cobertura: prom(con, 'cobertura'), trozos: prom(con, 'trozos'), codos: prom(con, 'codos'), min: Math.min(...con.map(x => x.cobertura)) }, sin: { cobertura: prom(sin, 'cobertura'), trozos: prom(sin, 'trozos') } },
      sombras: { con: sombra(sC), sin: sombra(sS) },
      verdes: { con: PK.cromaVerde(eC), sin: PK.cromaVerde(eS), misma: PK.mismaParticion(eC, eS) },
      pared: { con: PK.rectos(pC), sin: PK.rectos(pS) },
    };
  });
  assert.ok(afina.ramas.con.min >= 0.85 && afina.ramas.con.trozos <= 1.4 && afina.ramas.con.codos <= 0.06, 'las ramas finas, enteras y de un punto, a todos los ángulos: ' + JSON.stringify(afina.ramas));
  assert.ok(afina.ramas.con.cobertura > afina.ramas.sin.cobertura + 0.3, 'y sin CRESTAS se pierden: ' + JSON.stringify(afina.ramas));
  assert.ok(afina.sombras.con.escalones >= afina.sombras.sin.escalones * 1.25, 'SOMBRAS: más escalones en la penumbra: ' + JSON.stringify(afina.sombras));
  assert.ok(afina.sombras.con.contraste >= afina.sombras.sin.contraste * 0.85, 'sin lavar la imagen (contraste sol / sombra, menos de 15 % abajo): ' + JSON.stringify(afina.sombras));
  assert.ok(afina.verdes.con < 0.21 && afina.verdes.sin > afina.verdes.con + 0.03 && afina.verdes.misma, 'ESTILO: el verde neón baja y qué color es cada punto no cambia: ' + JSON.stringify(afina.verdes));
  assert.ok(afina.pared.con.rectos < afina.pared.sin.rectos * 0.8, 'PINCEL: en la pared lisa, menos contorno recto: ' + JSON.stringify(afina.pared));
  step('la conversión afinada: ramas enteras, sombras con escalones sin lavar, verdes sin neón, pared sin rectas', { ramas: { cobertura: [+afina.ramas.con.cobertura.toFixed(2), +afina.ramas.sin.cobertura.toFixed(2)], trozos: +afina.ramas.con.trozos.toFixed(2), codos: +afina.ramas.con.codos.toFixed(3) }, sombras: [+afina.sombras.con.escalones.toFixed(2), +afina.sombras.sin.escalones.toFixed(2), +afina.sombras.con.contraste.toFixed(3), +afina.sombras.sin.contraste.toFixed(3)], verdes: [+afina.verdes.con.toFixed(3), +afina.verdes.sin.toFixed(3)], pared: [+afina.pared.con.rectos.toFixed(3), +afina.pared.sin.rectos.toFixed(3)] });
  await shot(page, 'window.__pkCarta', '02c-carta-ramas');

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
  if (await page.locator('.si-banda-cabeza').count()) assert.deepEqual(app.teclas, ['gif', 'texto', 'firma'], 'sus teclas en la banda: GIF, TEXTO, FIRMA');
  // tocar el texto de abajo: se escribe ahí mismo
  const aPantalla = async (fx, fy) => page.evaluate(([fx, fy]) => { const r = display.getBoundingClientRect(), F = flipPixel.state().fina; return [r.left + (fx + 0.5) / F[0] * r.width, r.top + (fy + 0.5) / F[1] * r.height]; }, [fx, fy]);
  const rects = () => page.evaluate(() => flipPixel.state().lamina.rects);
  let R = await rects();
  let [px, py] = await aPantalla(R.texto[0] + 6, R.texto[1] + 3);
  // Al elegir la variante, la banda de la cabeza tarda unos 50 ms en asentarse y tapa ese punto del visor:
  // nadie toca tan rápido. Se espera (hasta 2 s) a que el visor quede despejado y se vuelve a medir el punto.
  // (La lámina también se vuelve a leer: hasta el primer cuadro del visor, el estado guarda la de los dibujos
  //  de laboratorio de arriba —otro tamaño—, y con ella el punto cae fuera del visor.)
  for (const desde = Date.now(); Date.now() - desde < 2000;) {
    R = await rects();
    [px, py] = await aPantalla(R.texto[0] + 6, R.texto[1] + 3);
    if (await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) || {}).id === 'display', [px, py])) break;
    await page.waitForTimeout(50);
  }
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
    await page.locator('#navRail [data-nav-open="variants"]').click();
    await page.locator('.si-pixel [data-pixel="tinta-texto"] input').fill('#ff3b30');
    await page.locator('.si-pixel [data-pixel="tinta-firma"] input').fill('#00e5ff');
    await page.keyboard.press('Escape');
    const tintas = await page.evaluate(() => {
      const L = flipPixel._lamina(), out = PK.run(PK.scene('paisaje', 720, 960), 960, 1280, { frames: 1, start: 7000 }), d = PK.px(out), R = flipPixel.state().lamina.rects.texto.map(v => v * 2);
      let rojo = 0; for (let y = R[1]; y < R[1] + R[3]; y++) for (let x = R[0]; x < R[0] + R[2]; x++) { const i = (y * out.width + x) * 4; if (d[i] === 255 && d[i + 1] === 59 && d[i + 2] === 48) rojo++; }
      return { texto: L.tintaTexto, firma: L.tintaFirma, rojo, muestra: document.querySelector('.si-pixel [data-pixel="tinta-texto"] i').style.background };
    });
    assert.ok(tintas.texto === '#ff3b30' && tintas.firma === '#00e5ff' && tintas.rojo > 100, 'el texto y la firma, cada uno con su tinta elegida: ' + JSON.stringify(tintas));
    await page.evaluate(() => flipPixel._lamina({ tintaTexto: '#f4f4f0', tintaFirma: '#f4f4f0' }));
    step('tintas del texto y de la firma con el selector de color', { texto: tintas.texto, firma: tintas.firma });
  }
  // FIRMA: el dedo dibuja una firma; la misma tecla (LISTO) deja de firmar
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
  assert.equal(await page.evaluate(() => flipPixel.state().lamina.modo), null, 'LISTO deja de firmar');
  if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(shots, '04-app.png'), scale: 'css' }); }
  step('en la app: su motor, sus mandos y teclas; escribir, mover, quitar y dibujar sobre el visor', { teclas: app.teclas, sliders: app.sliders });

  // ── 3b · Las tareas de la lámina como una persona, aquí (el teléfono de la batería, a toques; en 7, el
  //        teléfono de verdad con la piel OBJETO y la computadora con ratón) ──
  const tel741 = await tareas(page, { tel: true, piel: 'interfaz', donde: ENGINE === 'webkit' ? 'iPhone' : '395 × 741' });
  step('las tareas de la lámina como una persona: poner, cambiar y quitar el texto; firmar, ↶ un trazo, quitar una firma, quitar todas y ↶; dos toques o menos, nada encimado', { [ENGINE === 'webkit' ? 'iPhone' : '395 × 741']: tel741 });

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
  // (con la máquina cargada el visor va más lento: se espera a tener cuadros, no un tiempo fijo)
  await page.waitForTimeout(1600);
  await page.waitForFunction(() => flipPixel.state().gif.cuadros >= 10, null, { timeout: 8000 });
  await page.locator('#deckShutter').click();
  await toma(n0 + 1);
  const gifCam = await page.evaluate(async n => { const { blob, name } = window.__tomas[n]; return { name, type: blob.type, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())), st: flipPixel.state() }; }, n0);
  const g = flipGif.lee(Uint8Array.from(gifCam.bytes));
  fs.writeFileSync(path.join(tmp, 'cam.gif'), Buffer.from(gifCam.bytes));
  assert.ok(grabando, 'mientras graba, el disparador lo dice');
  assert.ok(/\.gif$/.test(gifCam.name) && gifCam.type === 'image/gif', 'sale un GIF: ' + gifCam.name);
  // (un cuadro igual al anterior no se repite: alarga al anterior; por eso se mide lo que dura, no cuántos son)
  const durCam = g ? g.retardos.reduce((s, v) => s + v, 0) / 100 : 0;
  assert.ok(g && !g.roto && g.bucle && g.cuadros >= 2 && durCam >= 1.2, 'GIF89a en bucle, con sus cuadros y lo que duró: ' + JSON.stringify(g && { cuadros: g.cuadros, bucle: g.bucle, s: durCam }));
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
  // (ARCHIVO: en la piel INTERFAZ, en el cajón, junto a LÁMINA; en la piel OBJETO, en su fila)
  let archivoKey = page.locator('.pixel-teclas [data-pixel="archivo"]');
  if (!(await archivoKey.isVisible())) { await page.locator('#navRail [data-nav-open="variants"]').click(); archivoKey = page.locator('.si-pixel [data-pixel="archivo"]'); }
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), archivoKey.click()]);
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

  // ── 7 · Las tareas de la lámina en el teléfono de verdad (piel OBJETO) y en la computadora (al final: abrir
  //        otra página deja la de la prueba en segundo plano y su cámara deja de moverse) ──
  const otros = {};
  for (const T of [{ donde: '395 × 821 · OBJETO', tel: true, piel: 'objeto', vp: { width: 395, height: 821 } }, { donde: '1280 × 800 · INTERFAZ', tel: false, piel: 'interfaz', vp: { width: 1280, height: 800 } }]) {
    const ctx = T.tel ? { viewport: T.vp } : { viewport: T.vp, isMobile: false, hasTouch: false, deviceScaleFactor: 1 };
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const o = await openFlip(browser, { todoCargado: true, desktop: !T.tel, context: ctx, piel: T.piel, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
    await pickCamera(o.page, 'CONSOLA');
    await pickVariant(o.page, 'PIXEL');
    await o.page.waitForFunction(() => flipPixel.state().frames > 6, null, { timeout: 15000 });
    otros[T.donde] = await tareas(o.page, T);
    if (shots) await o.page.screenshot({ path: path.join(shots, '04b-' + T.piel + '-' + T.vp.width + '.png'), scale: 'css' });
    // (el aviso «ResizeObserver loop…» del motor de Safari es ruido de los observadores de la banda, como en tests/gestos.cjs)
    assert.deepEqual(o.errors.filter(e => !/ResizeObserver loop/.test(e)), [], T.donde + ': sin errores de página');
    await o.context.close();
  }
  step('las mismas tareas en 395 × 821 con la piel OBJETO y en 1280 × 800 con ratón', otros);
  await page.bringToFront();
  await page.waitForTimeout(400);

  // ── 8 · Con ESTUDIO: la capa TRAZO encima y ARCHIVO sin borrar lo armado ──
  // con la capa TRAZO de ESTUDIO abierta encima, el visor es suyo: las teclas de la lámina se apartan y,
  // aunque FIRMA esté puesta, el dedo dibuja en TRAZO y no en la lámina
  if (await page.locator('#btnEditAddTrazo').count()) {
    await page.evaluate(() => flipPixel.acciones.firma());
    // (v136 · ESTUDIO al tacto: en el teléfono las teclas de añadir viven en la hoja de «+»)
    if (await page.evaluate(() => window.flipEstudio && flipEstudio.estado().movil)) await page.locator('#estudioMas').click();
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
    // (v136 · ESTUDIO al tacto: en el teléfono se sale de dibujar con SALIR y la ✕ de una capa sube al tocar su miniatura)
    if (await page.evaluate(() => !!(window.flipEstudio && flipEstudio.estado().pleno))) { await page.locator('#estudioSalir').click(); await page.waitForTimeout(250); }
    // (v137 · estudio: dibujar ya no es a pantalla completa; se deja de dibujar con LISTO, la misma tecla de DIBUJAR)
    if (await page.evaluate(() => !!(window.flipEstudio && flipEstudio.estado().dibujando && flipEstudio.estado().movil))) { await page.locator('#estudioDibujar').click(); await page.waitForTimeout(250); }
    const quitar = page.locator(`#editLayersList [data-act="remove"][data-i="${iPix}"]`);
    if (!(await quitar.isVisible())) await page.locator(`#estudioTira .es-tile[data-i="${iPix}"]`).click();
    await quitar.click();
    const quedan = await page.evaluate(() => editSteps.map(s => s.engine + (s.family ? ':' + s.variant : '')));
    [ch2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.evaluate(() => flipPixel.acciones.archivo())]);
    await ch2.setFiles(png);
    await page.waitForTimeout(400);
    const encima = await page.evaluate(() => editSteps.map(s => s.engine + (s.family ? ':' + s.variant : '')));
    assert.deepEqual(encima, [...quedan, 'cam:PIXEL'], 'sin la suya, ARCHIVO la añade encima de lo armado: ' + JSON.stringify([quedan, encima]));
    step('ARCHIVO no borra lo armado en EDIT: reutiliza su capa o la añade encima', { antes: capasAntes, despues: encima });
  }

  assert.deepEqual(errors.filter(e => !/ResizeObserver loop/.test(e)), [], 'sin errores de página');
  console.log('PIXELART OK · ' + ENGINE + ' · ' + JSON.stringify(costo));
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch(error => { console.error(error); process.exit(1); });
