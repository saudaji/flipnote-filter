// Banco de referencias para CLON (ticket 44 · Parte C):
// 43 estilos sintéticos dibujados 100% por código (sin arte de terceros), repartidos en 12 familias.
// Cada referencia tiene:
//   - receta conocida (pinta cualquier escena → verdad exacta en escena A y en otra escena B)
//   - versión «limpia» y versión «fotografiada» (perspectiva, otra luz, reflejo, desenfoque, ruido, JPEG)
// Requiere tests/lib/clon-estilos.js cargado antes (reutiliza scenes: retrato, cuarto, exterior, playa).
(function () {
  'use strict';
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lin = v => Math.pow(clamp(v, 0, 255) / 255, 2.2);
  const enc = v => Math.round(255 * Math.pow(clamp(v, 0, 1), 1 / 2.2));
  const hueGap = (x, y) => { let t = Math.abs(x - y) % (2 * Math.PI); return t > Math.PI ? 2 * Math.PI - t : t; };

  function toLab(r, g, b) {
    const lr = lin(r), lg = lin(g), lb = lin(b);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  function toLin(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }
  function blurPlane(plane, n, sigma) {
    if (sigma < 0.3) return plane;
    const r = Math.max(1, Math.round(Math.sqrt(sigma * sigma * 4 + 1) / 2 - 0.5));
    const tmp = new Float32Array(n * n);
    let src = plane;
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < n; y++) {
        let s = 0;
        for (let x = -r; x <= r; x++) s += src[y * n + clamp(x, 0, n - 1)];
        for (let x = 0; x < n; x++) {
          tmp[y * n + x] = s / (2 * r + 1);
          s += src[y * n + clamp(x + r + 1, 0, n - 1)] - src[y * n + clamp(x - r, 0, n - 1)];
        }
      }
      const out = new Float32Array(n * n);
      for (let x = 0; x < n; x++) {
        let s = 0;
        for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, n - 1) * n + x];
        for (let y = 0; y < n; y++) {
          out[y * n + x] = s / (2 * r + 1);
          s += tmp[clamp(y + r + 1, 0, n - 1) * n + x] - tmp[clamp(y - r, 0, n - 1) * n + x];
        }
      }
      src = out;
    }
    return src;
  }

  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const makeCanvas = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  const stops = (list, t) => {
    let k = 0;
    while (k < list.length - 2 && t > list[k + 1][0]) k++;
    const A = list[k], B = list[k + 1], u = clamp((t - A[0]) / (B[0] - A[0]), 0, 1);
    return [mix(A[1], B[1], u), mix(A[2], B[2], u), mix(A[3], B[3], u)];
  };

  // Renderizador independiente de recetas (JS puro sobre píxeles; cubre todas las 12 familias)
  function renderRecipe(scene, recipe) {
    const n = scene.width, N = n * n;
    const srcD = scene.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data;

    // 1. Píxel art (paleta cuantizada en celdas con Bayer opcional)
    if (recipe.pixel) {
      const { cells, pal, bayer } = recipe.pixel;
      const out = makeCanvas(n), ox = out.getContext('2d', { willReadFrequently: true }), im = ox.createImageData(n, n), d = im.data;
      const palLab = pal.map(c => toLab(c[0], c[1], c[2]));
      const b = n / cells;
      // Cuantiza escena por bloque
      const cellL = new Float32Array(cells * cells);
      const cellA = new Float32Array(cells * cells);
      const cellB = new Float32Array(cells * cells);
      const cnt = new Int32Array(cells * cells);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const cx = Math.min(cells - 1, Math.floor(x / b)), cy = Math.min(cells - 1, Math.floor(y / b)), ci = cy * cells + cx;
        const o = (y * n + x) * 4, p = toLab(srcD[o], srcD[o + 1], srcD[o + 2]);
        cellL[ci] += p[0]; cellA[ci] += p[1]; cellB[ci] += p[2]; cnt[ci]++;
      }
      for (let i = 0; i < cells * cells; i++) if (cnt[i]) { cellL[i] /= cnt[i]; cellA[i] /= cnt[i]; cellB[i] /= cnt[i]; }
      // Mapea L con quantiles simples de la escena para que cualquier escena use toda la paleta
      const sorted = Float32Array.from(cellL).sort();
      const loL = sorted[Math.floor(sorted.length * 0.04)], hiL = sorted[Math.floor(sorted.length * 0.96)] || 1;
      const picked = new Uint8Array(cells * cells);
      for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
        const ci = cy * cells + cx;
        const t = clamp((cellL[ci] - loL) / Math.max(0.05, hiL - loL), 0, 1);
        if (bayer) {
          const u = t * (pal.length - 1);
          const idx = Math.min(pal.length - 2, Math.floor(u));
          const f = u - idx;
          picked[ci] = f > (BAYER[(cy & 3) * 4 + (cx & 3)] + 0.5) / 16 ? idx + 1 : idx;
        } else {
          // tinta más cercana en L + matiz suave
          const targetL = t;
          let best = 0, bd = 1e9;
          for (let k = 0; k < pal.length; k++) {
            const dist = (palLab[k][0] - targetL) ** 2 * 2 + (palLab[k][1] - cellA[ci]) ** 2 * 0.5 + (palLab[k][2] - cellB[ci]) ** 2 * 0.5;
            if (dist < bd) { bd = dist; best = k; }
          }
          picked[ci] = best;
        }
      }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const cx = Math.min(cells - 1, Math.floor(x / b)), cy = Math.min(cells - 1, Math.floor(y / b));
        const rgb = pal[picked[cy * cells + cx]], o = (y * n + x) * 4;
        d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = 255;
      }
      ox.putImageData(im, 0, 0);
      return out;
    }

    // 2. Trama de puntos o líneas (2 tintas sobre papel)
    if (recipe.halftone) {
      const { type, cells, deg, ink, paper } = recipe.halftone;
      const out = makeCanvas(n), ox = out.getContext('2d', { willReadFrequently: true }), im = ox.createImageData(n, n), d = im.data;
      const Ls = new Float32Array(N);
      for (let i = 0; i < N; i++) Ls[i] = toLab(srcD[i * 4], srcD[i * 4 + 1], srcD[i * 4 + 2])[0];
      const sorted = Float32Array.from(Ls).sort();
      const loL = sorted[Math.floor(N * 0.03)], hiL = sorted[Math.floor(N * 0.97)] || 1;
      const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x, u = x / n, v = y / n;
        const t = clamp((Ls[i] - loL) / Math.max(0.05, hiL - loL), 0, 1);
        let wave;
        if (type === 'dot') {
          const r1 = (ca * u + sa * v) * cells * 2 * Math.PI;
          const r2 = (-sa * u + ca * v) * cells * 2 * Math.PI;
          wave = 0.5 + 0.25 * (Math.cos(r1) + Math.cos(r2));
        } else {
          const r1 = (ca * u + sa * v) * cells * 2 * Math.PI;
          wave = 0.5 + 0.5 * Math.cos(r1);
        }
        const rgb = t < wave ? ink : paper;
        d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255;
      }
      ox.putImageData(im, 0, 0);
      return out;
    }

    // 3. Ilustración de tintas planas + contorno (o cartel a pocas tintas)
    if (recipe.poster) {
      const { inks, outline, thresh, edgeWidth } = recipe.poster;
      const out = makeCanvas(n), ox = out.getContext('2d', { willReadFrequently: true }), im = ox.createImageData(n, n), d = im.data;
      const Ls = new Float32Array(N);
      for (let i = 0; i < N; i++) Ls[i] = toLab(srcD[i * 4], srcD[i * 4 + 1], srcD[i * 4 + 2])[0];
      const Lsm = blurPlane(Ls, n, 1.2);
      const sorted = Float32Array.from(Lsm).sort();
      const loL = sorted[Math.floor(N * 0.03)], hiL = sorted[Math.floor(N * 0.97)] || 1;
      const bands = new Uint8Array(N);
      const K = inks.length;
      const cuts = thresh || Array.from({ length: K - 1 }, (_, i) => (i + 1) / K);
      for (let i = 0; i < N; i++) {
        const t = clamp((Lsm[i] - loL) / Math.max(0.05, hiL - loL), 0, 1);
        let b = 0;
        while (b < cuts.length && t >= cuts[b]) b++;
        bands[i] = b;
      }
      const rad = edgeWidth || 1;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x;
        let isEdge = false;
        if (outline) {
          const b0 = bands[i];
          for (let dy = -rad; dy <= rad && !isEdge; dy++) for (let dx = -rad; dx <= rad; dx++) {
            const xx = clamp(x + dx, 0, n - 1), yy = clamp(y + dy, 0, n - 1);
            if (bands[yy * n + xx] !== b0) { isEdge = true; break; }
          }
        }
        const rgb = isEdge ? outline : inks[bands[i]];
        d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255;
      }
      ox.putImageData(im, 0, 0);
      return out;
    }

    // 4. Recetas continuas / CMYK / película / neón / B&N / aberración — delega a clonEstilos.styled
    return window.clonEstilos.styled(scene, recipe);
  }

  // Simulador determinista de referencia «fotografiada» con teléfono:
  // perspectiva (homografía real), giro, luz desigual, reflejo especular, desenfoque, ruido de sensor y JPEG.
  async function fotografiar(canvas, spec = {}) {
    const w = canvas.width, h = canvas.height;
    let c = canvas;

    // 1. Perspectiva / giro (homografía real hacia un rectángulo ligeramente inclinado recortado al interior)
    if (spec.persp || spec.rot) {
      const n = document.createElement('canvas'); n.width = w; n.height = h;
      const x = n.getContext('2d', { willReadFrequently: true });
      const sd = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
      const im = x.createImageData(w, h), od = im.data;
      const p = spec.persp || 0; // p.ej. 0.06
      const a = (spec.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      const zoom = 1 / (1 + Math.abs(p) * 1.4 + Math.abs(sa) * 1.1);
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
        let nx = (xx / w - 0.5) * 2, ny = (y / h - 0.5) * 2;
        // aplica proyección inversa suave
        const denom = 1 + p * 0.65 * nx + p * 0.85 * ny;
        const px = (nx / denom) * zoom, py = (ny / denom) * zoom;
        const rx = px * ca - py * sa, ry = px * sa + py * ca;
        const sx = clamp((rx * 0.5 + 0.5) * (w - 1), 0, w - 1.001);
        const sy = clamp((ry * 0.5 + 0.5) * (h - 1), 0, h - 1.001);
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
        const o00 = (y0 * w + x0) * 4, o10 = o00 + 4, o01 = o00 + w * 4, o11 = o01 + 4;
        const oi = (y * w + xx) * 4;
        for (let ch = 0; ch < 3; ch++) {
          od[oi + ch] = Math.round(
            sd[o00 + ch] * (1 - fx) * (1 - fy) + sd[o10 + ch] * fx * (1 - fy) +
            sd[o01 + ch] * (1 - fx) * fy + sd[o11 + ch] * fx * fy
          );
        }
        od[oi + 3] = 255;
      }
      x.putImageData(im, 0, 0);
      c = n;
    }

    // 2. Reescalado no entero (como fotografiar una pantalla/píxel art)
    if (spec.size) {
      const n = document.createElement('canvas'); n.width = spec.size; n.height = spec.size;
      const x = n.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.drawImage(c, 0, 0, spec.size, spec.size);
      c = n;
    }

    // 3. Desenfoque óptico
    if (spec.blur) {
      const n = document.createElement('canvas'); n.width = c.width; n.height = c.height;
      const x = n.getContext('2d', { willReadFrequently: true });
      x.filter = `blur(${spec.blur}px)`;
      x.drawImage(c, 0, 0);
      x.filter = 'none';
      c = n;
    }

    // 4. Luz desigual + reflejo + ruido de sensor
    if (spec.light || spec.glare || spec.noise) {
      const n = document.createElement('canvas'); n.width = c.width; n.height = c.height;
      const x = n.getContext('2d', { willReadFrequently: true });
      x.drawImage(c, 0, 0);
      const im = x.getImageData(0, 0, n.width, n.height), d = im.data, W = n.width, H = n.height;
      let seed = spec.seed || 97;
      const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
      const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;
      for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
        const u = xx / W, v = y / H, i = (y * W + xx) * 4;
        const gain = spec.light ? spec.light[0] + (spec.light[1] - spec.light[0]) * (0.55 * u + 0.45 * v) : 1;
        const flare = spec.glare ? 140 * Math.exp(-(((u - 0.66) ** 2 + (v - 0.32) ** 2) / 0.011)) : 0;
        const tint = spec.warm ? [1.05, 1.0, 0.91] : [1, 1, 1];
        for (let k = 0; k < 3; k++) {
          d[i + k] = clamp(Math.round(d[i + k] * gain * tint[k] + flare + (spec.noise ? gauss() * spec.noise : 0)), 0, 255);
        }
      }
      x.putImageData(im, 0, 0);
      c = n;
    }

    // 5. Compresión JPEG real
    if (spec.jpeg) {
      const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', spec.jpeg));
      const bmp = await createImageBitmap(blob);
      const n = document.createElement('canvas'); n.width = bmp.width; n.height = bmp.height;
      n.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0);
      bmp.close();
      c = n;
    }
    return c;
  }

  // ── 43 referencias en 12 familias ───────────────────────────────────────────
  const BANCO = [
    // 1. Cartel a pocas tintas (4)
    { id: 'cartel-3t', familia: 'cartel', A: 'retrato', B: 'cuarto',
      recipe: { poster: { inks: [[32, 42, 68], [224, 78, 52], [244, 224, 174]] } },
      foto: { persp: 0.05, light: [0.68, 1.15], noise: 5 } },
    { id: 'cartel-riso-4t', familia: 'cartel', A: 'exterior', B: 'playa',
      recipe: { poster: { inks: [[24, 34, 86], [28, 132, 114], [238, 112, 86], [248, 236, 206]] } },
      foto: { light: [0.62, 1.16], glare: true, jpeg: 0.65 } },
    { id: 'cartel-bauhaus-2t', familia: 'cartel', A: 'cuarto', B: 'retrato',
      recipe: { poster: { inks: [[26, 24, 28], [238, 198, 52]], thresh: [0.46] } },
      foto: { persp: 0.06, rot: 2.5, blur: 0.7, noise: 6 } },
    { id: 'cartel-seri-5t', familia: 'cartel', A: 'playa', B: 'exterior',
      recipe: { poster: { inks: [[28, 22, 54], [122, 44, 98], [218, 86, 62], [242, 178, 72], [248, 242, 226]] } },
      foto: { light: [0.65, 1.12], blur: 0.6, jpeg: 0.55 } },

    // 2. Duotono (4)
    { id: 'duo-azul-oro', familia: 'duotono', A: 'retrato', B: 'cuarto',
      recipe: { color: L => stops([[0, 0.22, -0.01, -0.14], [0.5, 0.54, 0.02, -0.02], [1, 0.90, 0.01, 0.16]], L) },
      foto: { light: [0.65, 1.15], jpeg: 0.5 } },
    { id: 'duo-cianotipo', familia: 'duotono', A: 'exterior', B: 'playa',
      recipe: { color: L => stops([[0, 0.28, -0.01, -0.11], [0.5, 0.52, -0.03, -0.10], [1, 0.95, 0.0, 0.045]], L), grain: [0.03, 1.5] },
      foto: { persp: 0.05, light: [0.68, 1.14], noise: 5 } },
    { id: 'duo-sepia', familia: 'duotono', A: 'cuarto', B: 'retrato',
      recipe: { color: L => stops([[0, 0.18, 0.03, 0.03], [0.55, 0.58, 0.04, 0.08], [1, 0.94, 0.01, 0.04]], L) },
      foto: { glare: true, light: [0.7, 1.12], noise: 5 } },
    { id: 'duo-magenta', familia: 'duotono', A: 'playa', B: 'exterior',
      recipe: { color: L => stops([[0, 0.14, 0.05, -0.04], [0.5, 0.56, 0.19, -0.02], [1, 0.94, 0.04, 0.01]], L) },
      foto: { rot: 2, blur: 0.6, jpeg: 0.45, noise: 6 } },

    // 3. Trama de puntos (4)
    { id: 'puntos-rosa-40', familia: 'puntos', A: 'retrato', B: 'cuarto',
      recipe: { halftone: { type: 'dot', cells: 40, deg: 30, ink: [222, 54, 114], paper: [246, 238, 218] } },
      foto: { light: [0.64, 1.16], blur: 0.7, noise: 5 } },
    { id: 'puntos-azul-60', familia: 'puntos', A: 'exterior', B: 'playa',
      recipe: { halftone: { type: 'dot', cells: 56, deg: 45, ink: [26, 62, 148], paper: [242, 240, 232] } },
      foto: { rot: 2.5, blur: 0.7, jpeg: 0.55 } },
    { id: 'puntos-negro-32', familia: 'puntos', A: 'cuarto', B: 'retrato',
      recipe: { halftone: { type: 'dot', cells: 32, deg: 15, ink: [24, 24, 28], paper: [242, 234, 212] } },
      foto: { persp: 0.05, light: [0.66, 1.15], glare: true } },
    { id: 'puntos-verde-48', familia: 'puntos', A: 'playa', B: 'exterior',
      recipe: { halftone: { type: 'dot', cells: 48, deg: 0, ink: [26, 118, 72], paper: [248, 244, 224] } },
      foto: { rot: 2, light: [0.7, 1.12], noise: 6, jpeg: 0.6 } },

    // 4. Trama de líneas (3)
    { id: 'lineas-horiz-50', familia: 'lineas', A: 'retrato', B: 'cuarto',
      recipe: { halftone: { type: 'line', cells: 50, deg: 90, ink: [24, 44, 110], paper: [242, 239, 228] } },
      foto: { blur: 0.7, noise: 6 } },
    { id: 'lineas-vert-42', familia: 'lineas', A: 'exterior', B: 'playa',
      recipe: { halftone: { type: 'line', cells: 42, deg: 0, ink: [28, 26, 26], paper: [246, 242, 232] } },
      foto: { rot: 2, light: [0.66, 1.15], noise: 5 } },
    { id: 'lineas-diag-38', familia: 'lineas', A: 'cuarto', B: 'retrato',
      recipe: { halftone: { type: 'line', cells: 38, deg: 45, ink: [188, 42, 46], paper: [246, 238, 222] } },
      foto: { persp: 0.04, blur: 0.6, jpeg: 0.55 } },

    // 5. Cuatro tintas de imprenta / CMYK (3)
    { id: 'cmyk-revista-48', familia: 'imprenta', A: 'exterior', B: 'retrato',
      recipe: { color: (L, w, a, b) => [0.06 + 0.9 * L, a * 1.05, b * 1.05],
        print: { cells: 48, angles: [15, 75, 0, 45], inks: [[0, 158, 224], [226, 0, 122], [255, 236, 0], [26, 24, 28]], paper: [248, 244, 234] } },
      foto: { light: [0.68, 1.14], blur: 0.6, noise: 5 } },
    { id: 'cmyk-diario-36', familia: 'imprenta', A: 'playa', B: 'cuarto',
      recipe: { color: (L, w, a, b) => [0.12 + 0.8 * L, a * 0.82, b * 0.82],
        print: { cells: 36, angles: [15, 75, 0, 45], inks: [[18, 148, 206], [214, 34, 118], [244, 220, 32], [38, 36, 36]], paper: [236, 228, 206] } },
      foto: { persp: 0.04, light: [0.66, 1.14], jpeg: 0.6 } },
    { id: 'cmyk-vivo-56', familia: 'imprenta', A: 'retrato', B: 'exterior',
      recipe: { color: (L, w, a, b) => [0.04 + 0.92 * L, a * 1.15, b * 1.15],
        print: { cells: 56, angles: [15, 75, 0, 45], inks: [[0, 162, 232], [232, 0, 128], [255, 240, 0], [20, 20, 24]], paper: [252, 250, 246] } },
      foto: { rot: 2, glare: true, noise: 5 } },

    // 6. Píxel art (4)
    { id: 'pixel-bayer-40', familia: 'pixel', A: 'retrato', B: 'cuarto',
      recipe: { pixel: { cells: 40, bayer: true, pal: [[20, 28, 54], [30, 122, 124], [214, 168, 96], [246, 238, 210]] } },
      foto: { size: 356, blur: 0.6 } },
    { id: 'pixel-fino-64', familia: 'pixel', A: 'exterior', B: 'playa',
      recipe: { pixel: { cells: 64, bayer: false, pal: [[22, 24, 38], [52, 82, 138], [66, 148, 86], [204, 102, 74], [238, 198, 92], [246, 242, 232]] } },
      foto: { rot: 2, noise: 5 } },
    { id: 'pixel-calido-32', familia: 'pixel', A: 'cuarto', B: 'retrato',
      recipe: { pixel: { cells: 32, bayer: true, pal: [[34, 18, 26], [136, 48, 52], [226, 134, 68], [248, 232, 178]] } },
      foto: { light: [0.68, 1.14], blur: 0.7, jpeg: 0.55 } },
    { id: 'pixel-gb-48', familia: 'pixel', A: 'playa', B: 'exterior',
      recipe: { pixel: { cells: 48, bayer: true, pal: [[16, 56, 24], [52, 104, 52], [142, 176, 82], [206, 224, 150]] } },
      foto: { persp: 0.04, rot: 2, noise: 5 } },

    // 7. Película con grano y halación (4)
    { id: 'film-500t', familia: 'pelicula', A: 'retrato', B: 'cuarto',
      recipe: {
        color: (L, w, a, b) => { const v = clamp((L - 0.22) / 0.74, 0, 1), t = v * v * (3 - 2 * v) * 0.45 + v * 0.55; return [t, a * 0.85 + 0.01 * t, b * 0.85 + 0.025 * t - 0.014 * (1 - t)]; },
        glow: [[0.9, 0.32, 0.08], 0.022, 0.42],
        grain: [0.055, 1.5, L => smooth(0.02, 0.32, L) * (1 - 0.45 * smooth(0.65, 1, L))],
      },
      foto: { light: [0.7, 1.12], jpeg: 0.55 } },
    { id: 'film-calido-400', familia: 'pelicula', A: 'exterior', B: 'playa',
      recipe: {
        color: (L, w, a, b) => [0.07 + 0.88 * L, a * 0.92 + 0.014, b * 0.95 + 0.026],
        glow: [[0.55, 0.35, 0.14], 0.026, 0.52],
        grain: [0.045, 2.0, L => smooth(0.05, 0.3, L)],
      },
      foto: { persp: 0.04, light: [0.68, 1.14], noise: 4 } },
    { id: 'film-noche-3200', familia: 'pelicula', A: 'cuarto', B: 'retrato',
      recipe: {
        color: (L, w, a, b) => [0.04 + 0.92 * Math.pow(L, 1.15), a * 0.78 - 0.008, b * 0.78 - 0.012 + 0.028 * L],
        glow: [[0.85, 0.5, 0.15], 0.03, 0.38],
        grain: [0.08, 2.5, L => 0.4 + 0.6 * smooth(0.1, 0.5, L)],
      },
      foto: { glare: true, noise: 5, jpeg: 0.5 } },
    { id: 'film-diapo-50', familia: 'pelicula', A: 'playa', B: 'exterior',
      recipe: {
        color: (L, w, a, b) => { const t = clamp(L * L * (3 - 2 * L) * 0.4 + L * 0.6, 0, 1); return [t, a * 1.22, b * 1.22]; },
        glow: [[0.35, 0.35, 0.35], 0.018, 0.62],
        grain: [0.028, 1.2],
      },
      foto: { light: [0.66, 1.15], blur: 0.5 } },

    // 8. Neón sobre negro (3)
    { id: 'neon-cian-rosa', familia: 'neon', A: 'retrato', B: 'cuarto',
      recipe: {
        color: (L, w) => { const v = smooth(0.42, 0.9, L); return [v * mix(0.84, 0.72, w), v * mix(-0.13, 0.23, w), v * mix(-0.09, -0.04, w)]; },
        glow: [0.7, 0.03, 0.12],
      },
      foto: { light: [0.72, 1.12], noise: 5, jpeg: 0.55 } },
    { id: 'neon-lima', familia: 'neon', A: 'cuarto', B: 'retrato',
      recipe: {
        color: (L, w) => { const v = smooth(0.45, 0.9, L); return [v * 0.86, v * mix(-0.18, -0.10, w), v * mix(0.16, 0.04, w)]; },
        glow: [[0.35, 0.85, 0.25], 0.032, 0.12],
      },
      foto: { persp: 0.05, blur: 0.6, noise: 5 } },
    { id: 'neon-vapor', familia: 'neon', A: 'exterior', B: 'playa',
      recipe: {
        color: (L, w) => { const v = smooth(0.4, 0.88, L); return [v * mix(0.68, 0.82, w), v * mix(0.14, 0.19, w), v * mix(-0.16, 0.14, w)]; },
        glow: [0.65, 0.028, 0.14],
      },
      foto: { glare: true, jpeg: 0.5 } },

    // 9. Foto con dominante (4)
    { id: 'dom-verde', familia: 'dominante', A: 'retrato', B: 'cuarto',
      recipe: { color: (L, w) => [0.12 + 0.8 * L, mix(-0.07, 0.02, w), mix(-0.01, 0.07, w)], grain: [0.03, 1.5] },
      foto: { light: [0.64, 1.15], jpeg: 0.45 } },
    { id: 'dom-dorada', familia: 'dominante', A: 'exterior', B: 'playa',
      recipe: { color: (L, w, a, b) => [0.08 + 0.86 * L, a * 0.85 + 0.024, b * 0.85 + 0.055] },
      foto: { persp: 0.05, light: [0.68, 1.14], noise: 5 } },
    { id: 'dom-cielo-azul', familia: 'dominante', A: 'exterior', B: 'playa',
      recipe: {
        color: (L, w, a, b) => {
          const C = Math.hypot(a, b), h = Math.atan2(b, a);
          const blue = smooth(0.02, 0.07, C) * Math.exp(-((hueGap(h, -1.75) / 0.6) ** 2));
          const skin = smooth(0.02, 0.06, C) * Math.exp(-((hueGap(h, 0.95) / 0.35) ** 2));
          return [clamp(L - 0.22 * blue + 0.12 * skin, 0, 1), a * (1 + 0.15 * blue) + 0.01 * skin, b * (1 + 0.15 * blue) + 0.015 * skin];
        },
      },
      foto: { light: [0.68, 1.14], jpeg: 0.55 } },
    { id: 'dom-claridad', familia: 'dominante', A: 'exterior', B: 'retrato',
      recipe: { color: (L, w, a, b) => [0.05 + 0.9 * L, a * 0.88 + 0.01, b * 0.88 - 0.015], clarity: [0.95, 0.012] },
      foto: { light: [0.7, 1.12], noise: 5, jpeg: 0.6 } },

    // 10. Blanco y negro duro (3)
    { id: 'bn-duro', familia: 'bn', A: 'retrato', B: 'cuarto',
      recipe: { color: L => { const t = clamp((L - 0.24) / 0.54, 0, 1); return [t * t * (3 - 2 * t), 0, 0]; }, grain: [0.032, 1.5] },
      foto: { light: [0.64, 1.15], noise: 6 } },
    { id: 'bn-orto', familia: 'bn', A: 'exterior', B: 'playa',
      recipe: {
        color: (L, w, a, b) => {
          const C = Math.hypot(a, b), h = Math.atan2(b, a);
          const red = smooth(0.02, 0.07, C) * Math.exp(-((hueGap(h, 0.5) / 0.55) ** 2));
          const blue = smooth(0.02, 0.07, C) * Math.exp(-((hueGap(h, -1.75) / 0.6) ** 2));
          const t = clamp((L - 0.22 * red + 0.14 * blue - 0.16) / 0.68, 0, 1);
          return [t, 0, 0];
        },
      },
      foto: { persp: 0.04, glare: true, jpeg: 0.55 } },
    { id: 'bn-alto-contraste', familia: 'bn', A: 'cuarto', B: 'retrato',
      recipe: { color: L => [smooth(0.32, 0.66, L), 0, 0] },
      foto: { rot: 2, light: [0.68, 1.14], blur: 0.6, noise: 6 } },

    // 11. Ilustración de tintas planas con contorno (4)
    { id: 'ilus-comic-4t', familia: 'ilustracion', A: 'retrato', B: 'cuarto',
      recipe: { poster: { inks: [[38, 110, 168], [236, 84, 52], [248, 206, 70], [250, 244, 232]], outline: [16, 16, 20], edgeWidth: 1 } },
      foto: { light: [0.64, 1.15], noise: 5 } },
    { id: 'ilus-linea-clara', familia: 'ilustracion', A: 'exterior', B: 'playa',
      recipe: { poster: { inks: [[48, 86, 128], [86, 152, 92], [228, 164, 118], [242, 214, 108], [248, 246, 238]], outline: [22, 20, 24], edgeWidth: 1 } },
      foto: { persp: 0.04, light: [0.68, 1.14], jpeg: 0.6 } },
    { id: 'ilus-grabado-3t', familia: 'ilustracion', A: 'cuarto', B: 'retrato',
      recipe: { poster: { inks: [[52, 68, 56], [192, 132, 74], [242, 232, 206]], outline: [18, 18, 16], edgeWidth: 2 } },
      foto: { blur: 0.7, noise: 6, glare: true } },
    { id: 'ilus-pop-4t', familia: 'ilustracion', A: 'playa', B: 'exterior',
      recipe: { poster: { inks: [[42, 34, 134], [226, 44, 122], [252, 216, 36], [92, 214, 218]], outline: [14, 14, 18], edgeWidth: 2 } },
      foto: { rot: 2, light: [0.66, 1.14], jpeg: 0.55 } },

    // 12. Filo de color de lente / aberración cromática (3)
    { id: 'lente-ca-neutra', familia: 'aberracion', A: 'exterior', B: 'cuarto',
      recipe: { color: (L, w, a, b) => [0.04 + 0.92 * L, a, b], ca: 2.5 / 384 },
      foto: { light: [0.7, 1.12], jpeg: 0.6 } },
    { id: 'lente-ca-calida', familia: 'aberracion', A: 'retrato', B: 'playa',
      recipe: { color: (L, w, a, b) => [0.06 + 0.88 * L, a * 0.95 + 0.015, b * 0.95 + 0.025], ca: 3.2 / 384 },
      foto: { persp: 0.04, noise: 5 } },
    { id: 'lente-ca-dura', familia: 'aberracion', A: 'cuarto', B: 'exterior',
      recipe: { color: (L, w, a, b) => [smooth(0.08, 0.94, L), a * 1.08, b * 1.08], ca: 2.0 / 384 },
      foto: { light: [0.68, 1.14], blur: 0.4, noise: 4 } },
  ];

  window.clonBanco = {
    lista: BANCO,
    render: renderRecipe,
    fotografiar,
    escena(nombre, n = 384) { return window.clonEstilos.scenes[nombre](n); },
    async preparar(item, opts = {}) {
      const n = opts.size || 384;
      const scA = window.clonEstilos.scenes[item.A](n);
      const scB = window.clonEstilos.scenes[item.B](n);
      const refLimpia = renderRecipe(scA, item.recipe);
      const verdadB = renderRecipe(scB, item.recipe);
      const refFoto = opts.foto ? await fotografiar(refLimpia, item.foto) : null;
      return { scA, scB, refLimpia, verdadB, refFoto };
    },
  };
})();
