// FLIP · COMIC: motor de ilustración entintada en WebGL 2.
//
// Hermano de PRINT (press.js), diseñado para ilustración gráfica: cómic alternativo,
// grabado en madera, serigrafía, fotocopia, punteado orientado y pintura granular (SKETCH).
//
// Contrato público (window.flipComic):
//   MODOS: ['TINTA', 'SKETCH']
//   ajustes(modo)                               → copia nueva con los valores de fábrica del modo
//   crea(gl)                                    → motor sobre un contexto WebGL 2 ajeno (no crea el suyo)
//     motor.dibuja(textura, ancho, alto, ajustes, destino)
//       · textura : WebGLTexture de entrada (RGB/RGBA)
//       · ancho, alto : dimensiones en píxeles de salida (visor o foto)
//       · ajustes : modo, tintas (2..4 colores en TINTA), colores (3..12 en SKETCH),
//                   acento (color o null), sombreado ('rayado' | 'punteado' | 'tramado'),
//                   tamano (fracción del ancho), detalle (0..1), papel ({ color, moteado }),
//                   semilla (entero), contorno (0..1, opcional), sombras (0..1, opcional),
//                   acentoArea (0.003..0.12, opcional).
//       · destino : WebGLFramebuffer de salida o null (canvas principal)
//     motor.suelta()                            → libera todas las texturas, FBOs, programas y búferes
//
// Garantía de estado WebGL 2 (para compartir contexto con cámara y CLON):
//   Tanto crea(gl) como dibuja(...) guardan al entrar y restauran en finally:
//     FRAMEBUFFER_BINDING, VIEWPORT, CURRENT_PROGRAM, VERTEX_ARRAY_BINDING,
//     ARRAY_BUFFER_BINDING, ACTIVE_TEXTURE, TEXTURE_BINDING_2D en unidades 0..3,
//     BLEND, DEPTH_TEST, SCISSOR_TEST, CULL_FACE, COLOR_WRITEMASK y UNPACK_ALIGNMENT.
//
// Arquitectura (6 pasadas en WebGL 2, análisis desacoplado de la resolución de salida):
//   1 · prepTensor    (Aw × Ah, Aw ≤ 512): reducción con filtro de caja y tensor de estructura (Scharr).
//   2 · smoothTensor  (Aw × Ah, H + V)   : suavizado gaussiano y doble ángulo (cos 2θ, sin 2θ, anisotropía).
//   3 · kuwahara      (Aw × Ah)          : Kuwahara anisótropo de 4 sectores con piso anti-ruido de sensor.
//   4 · fdog          (Aw × Ah, N + T)   : XDoG en la normal + LIC a lo largo de la tangente.
//   5 · stats         (24 × 18)          : percentiles de luz, umbral de acento y paleta SKETCH (8..12 colores).
//   6 · finalComic    (ancho × alto)     : separación OKLab, sombreado invariante al tamaño y papel.
(function (root) {
  'use strict';

  const MODOS = ['TINTA', 'SKETCH'];
  const MAX_ANALYSIS_W = 512;
  const MAX_INKS = 12;
  const STAT_W = 24;
  const STAT_H = 18;
  const BN_SIZE = 64;

  // ── Utilidades de color (sRGB <-> lineal <-> OKLab) ──
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const toLin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const toSrgb = c => {
    const x = clamp(c, 0, 1);
    return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  };

  function parseColor(input, fallback) {
    if (input == null || input === false || input === '') return fallback ? parseColor(fallback, null) : null;
    if (Array.isArray(input) && input.length >= 3) {
      const mx = Math.max(input[0], input[1], input[2]);
      const sc = mx > 1.001 ? 1 / 255 : 1;
      return [clamp(input[0] * sc, 0, 1), clamp(input[1] * sc, 0, 1), clamp(input[2] * sc, 0, 1)];
    }
    if (typeof input === 'string') {
      let s = input.trim();
      if (s[0] === '#') s = s.slice(1);
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      if (/^[0-9a-fA-F]{6}$/.test(s)) {
        return [
          parseInt(s.slice(0, 2), 16) / 255,
          parseInt(s.slice(2, 4), 16) / 255,
          parseInt(s.slice(4, 6), 16) / 255,
        ];
      }
      const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
      if (m) return [clamp(+m[1] / 255, 0, 1), clamp(+m[2] / 255, 0, 1), clamp(+m[3] / 255, 0, 1)];
    }
    return fallback ? parseColor(fallback, null) : [0, 0, 0];
  }

  function rgbToOklab(rgb) {
    const lr = toLin(rgb[0]), lg = toLin(rgb[1]), lb = toLin(rgb[2]);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
  }

  function oklabToRgb(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
    return [
      toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    ];
  }

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ── Generador toroidal de ruido azul (Void-and-Cluster de Ulichney, 64×64, ~3 ms) ──
  let cachedBlueNoise = null;
  function getBlueNoiseData() {
    if (cachedBlueNoise) return cachedBlueNoise;
    const N = BN_SIZE;
    const NN = N * N;
    const rng = mulberry32(0x51a7b3c9);
    const R = 4;
    const sigma = 1.5;
    const K = 2 * R + 1;
    const kern = new Float32Array(K * K);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        kern[(dy + R) * K + (dx + R)] = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
      }
    }

    const mask = new Uint8Array(NN);
    const energy = new Float32Array(NN);
    const rowMaxVal = new Float32Array(N);
    const rowMaxX = new Int16Array(N);
    const rowMinVal = new Float32Array(N);
    const rowMinX = new Int16Array(N);

    function recomputeRow(y) {
      const off = y * N;
      let mx = -1e9, mxi = -1, mn = 1e9, mni = -1;
      for (let x = 0; x < N; x++) {
        const v = energy[off + x];
        if (mask[off + x]) {
          if (v > mx) { mx = v; mxi = x; }
        } else {
          if (v < mn) { mn = v; mni = x; }
        }
      }
      rowMaxVal[y] = mx; rowMaxX[y] = mxi;
      rowMinVal[y] = mn; rowMinX[y] = mni;
    }

    function addPoint(px, py, sign) {
      mask[py * N + px] = sign > 0 ? 1 : 0;
      for (let dy = -R; dy <= R; dy++) {
        const y = (py + dy + N) & (N - 1);
        const yOff = y * N;
        const kOff = (dy + R) * K;
        for (let dx = -R; dx <= R; dx++) {
          const x = (px + dx + N) & (N - 1);
          energy[yOff + x] += sign * kern[kOff + (dx + R)];
        }
        recomputeRow(y);
      }
    }

    function findCluster() {
      let mx = -1e9, bx = 0, by = 0;
      for (let y = 0; y < N; y++) {
        if (rowMaxX[y] >= 0 && rowMaxVal[y] > mx) { mx = rowMaxVal[y]; bx = rowMaxX[y]; by = y; }
      }
      return [bx, by];
    }
    function findVoid() {
      let mn = 1e9, bx = 0, by = 0;
      for (let y = 0; y < N; y++) {
        if (rowMinX[y] >= 0 && rowMinVal[y] < mn) { mn = rowMinVal[y]; bx = rowMinX[y]; by = y; }
      }
      return [bx, by];
    }

    for (let y = 0; y < N; y++) recomputeRow(y);

    const initCount = Math.round(NN * 0.1);
    let placed = 0;
    while (placed < initCount) {
      const idx = (rng() * NN) | 0;
      if (!mask[idx]) {
        addPoint(idx & (N - 1), idx >> 6, 1);
        placed++;
      }
    }
    for (let iter = 0; iter < 180; iter++) {
      const [cx, cy] = findCluster();
      addPoint(cx, cy, -1);
      const [vx, vy] = findVoid();
      addPoint(vx, vy, 1);
      if (cx === vx && cy === vy) break;
    }

    const protoMask = new Uint8Array(mask);
    const protoEnergy = new Float32Array(energy);
    const rank = new Int32Array(NN);

    for (let r = initCount - 1; r >= 0; r--) {
      const [cx, cy] = findCluster();
      addPoint(cx, cy, -1);
      rank[cy * N + cx] = r;
    }

    mask.set(protoMask);
    energy.set(protoEnergy);
    for (let y = 0; y < N; y++) recomputeRow(y);

    const half = NN >> 1;
    for (let r = initCount; r < half; r++) {
      const [vx, vy] = findVoid();
      addPoint(vx, vy, 1);
      rank[vy * N + vx] = r;
    }

    energy.fill(0);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (!mask[y * N + x]) {
          for (let dy = -R; dy <= R; dy++) {
            const yy = (y + dy + N) & (N - 1);
            const kOff = (dy + R) * K;
            for (let dx = -R; dx <= R; dx++) {
              energy[yy * N + ((x + dx + N) & (N - 1))] += kern[kOff + (dx + R)];
            }
          }
        }
      }
    }
    for (let i = 0; i < NN; i++) mask[i] = mask[i] ? 0 : 1;
    for (let y = 0; y < N; y++) recomputeRow(y);
    for (let r = half; r < NN; r++) {
      const [cx, cy] = findCluster();
      addPoint(cx, cy, -1);
      rank[cy * N + cx] = r;
    }

    const out = new Uint8Array(NN * 4);
    for (let i = 0; i < NN; i++) {
      const v = clamp(Math.floor((rank[i] + 0.5) * 256 / NN), 0, 255);
      const x = i & (N - 1), y = i >> 6;
      const i2 = (((y + 23) & (N - 1)) << 6) | ((x + 37) & (N - 1));
      const v2 = clamp(Math.floor((rank[i2] + 0.5) * 256 / NN), 0, 255);
      const i3 = (((y + 47) & (N - 1)) << 6) | ((x + 13) & (N - 1));
      const v3 = clamp(Math.floor((rank[i3] + 0.5) * 256 / NN), 0, 255);
      out[i * 4] = v;
      out[i * 4 + 1] = v2;
      out[i * 4 + 2] = v3;
      out[i * 4 + 3] = (rng() * 256) | 0;
    }
    cachedBlueNoise = out;
    return out;
  }

  // ── Ajustes de fábrica ──
  function ajustes(modo) {
    const m = modo === 'SKETCH' ? 'SKETCH' : 'TINTA';
    if (m === 'SKETCH') {
      return {
        modo: 'SKETCH',
        tintas: ['#0e0f12', '#2f446b', '#d96e75', '#87bdd6', '#edd15b'],
        colores: 10,
        acento: null,
        sombreado: 'punteado',
        tamano: 0.0065,
        detalle: 0.50,
        contorno: 0.0,
        sombras: 0.32,
        acentoArea: 0.02,
        papel: { color: '#dde5ea', moteado: 0.08 },
        semilla: 1337,
      };
    }
    return {
      modo: 'TINTA',
      tintas: ['#0c090a', '#df2d1f'],
      colores: 3,
      acento: '#f6d43c',
      sombreado: 'rayado',
      tamano: 0.0076,
      detalle: 0.48,
      contorno: 0.78,
      sombras: 0.52,
      acentoArea: 0.02,
      papel: { color: '#e5ddd0', moteado: 0.28 },
      semilla: 1337,
    };
  }

  function normalizeAjustes(raw) {
    const mode = raw && raw.modo === 'SKETCH' ? 'SKETCH' : 'TINTA';
    const def = ajustes(mode);
    const a = Object.assign({}, def, raw || {});
    a.modo = mode;
    const rawInks = Array.isArray(a.tintas) && a.tintas.length >= 2 ? a.tintas.slice(0, 4) : def.tintas;
    const parsedInks = rawInks.map(c => parseColor(c, '#111111')).map(rgb => ({ rgb, lab: rgbToOklab(rgb) }));
    parsedInks.sort((u, v) => u.lab[0] - v.lab[0]);
    a._inks = parsedInks;
    a._accentRgb = a.acento ? parseColor(a.acento, null) : null;
    a._accentLab = a._accentRgb ? rgbToOklab(a._accentRgb) : null;
    a.sombreado = (a.sombreado === 'rayado' || a.sombreado === 'punteado' || a.sombreado === 'tramado')
      ? a.sombreado : def.sombreado;
    a.tamano = clamp(Number.isFinite(+a.tamano) ? +a.tamano : def.tamano, 0.0012, 0.03);
    a.detalle = clamp(Number.isFinite(+a.detalle) ? +a.detalle : def.detalle, 0, 1);
    a.contorno = clamp(Number.isFinite(+a.contorno) ? +a.contorno : def.contorno, 0, 1);
    a.sombras = clamp(Number.isFinite(+a.sombras) ? +a.sombras : def.sombras, 0, 1);
    a.acentoArea = clamp(Number.isFinite(+a.acentoArea) ? +a.acentoArea : def.acentoArea, 0.003, 0.12);
    a.colores = Math.round(clamp(Number.isFinite(+a.colores) ? +a.colores : def.colores, 2, MAX_INKS));
    const pap = (a.papel && typeof a.papel === 'object') ? a.papel : def.papel;
    a._paperRgb = parseColor(pap.color, def.papel.color);
    a._moteado = clamp(Number.isFinite(+pap.moteado) ? +pap.moteado : def.papel.moteado, 0, 1);
    a.semilla = Number.isFinite(+a.semilla) ? (+a.semilla | 0) : def.semilla;
    return a;
  }

  // ── Calibración determinista sobre miniatura 24×18 (estable ante ruido de sensor) ──
  function analyzeThumb(rgba, count, adj) {
    const labs = new Array(count);
    const lums = new Float32Array(count);
    const sals = new Float32Array(count);
    const chromas = new Float32Array(count);
    let sumA = 0, sumB = 0;

    for (let i = 0; i < count; i++) {
      // FRAG_THUMB ya promedia 16×36 = 576 píxeles por celda: lectura continua sin saltos de cuantización
      const r = rgba[i * 4] / 255;
      const g = rgba[i * 4 + 1] / 255;
      const b = rgba[i * 4 + 2] / 255;
      const sal = rgba[i * 4 + 3] / 255;
      const lab = rgbToOklab([r, g, b]);
      labs[i] = lab;
      lums[i] = lab[0];
      sals[i] = sal;
      chromas[i] = Math.hypot(lab[1], lab[2]);
      sumA += lab[1];
      sumB += lab[2];
    }

    const sortedL = Float32Array.from(lums).sort();
    const sortedS = Float32Array.from(sals).sort();
    const sortedC = Float32Array.from(chromas).sort();
    const p = (arr, q) => arr[clamp(Math.floor(q * (arr.length - 1)), 0, arr.length - 1)];

    const lLo = p(sortedL, 0.06);
    const lMid = p(sortedL, 0.50);
    const lHi = Math.max(lLo + 0.14, p(sortedL, 0.95));
    const cP85 = Math.max(0.045, p(sortedC, 0.85));
    const meanA = sumA / count;
    const meanB = sumB / count;

    const salQ = p(sortedS, 1 - adj.acentoArea);
    const salPeak = p(sortedS, 0.995);
    const salThresh = Math.max(0.28, salQ, salPeak * 0.72);

    let sketchInks = null;
    let sketchStep = 0.14;
    if (adj.modo === 'SKETCH') {
      const K = clamp(adj.colores, 2, MAX_INKS);
      // Tinta 0: negro profundo de masa oscura (con leve matiz de las sombras de la escena)
      let darkR = 0, darkG = 0, darkB = 0, darkN = 0;
      const darkCut = p(sortedL, 0.22);
      for (let i = 0; i < count; i++) {
        if (lums[i] <= darkCut) {
          darkR += rgba[i * 4] / 255;
          darkG += rgba[i * 4 + 1] / 255;
          darkB += rgba[i * 4 + 2] / 255;
          darkN++;
        }
      }
      const dBase = darkN > 0 ? [darkR / darkN, darkG / darkN, darkB / darkN] : [0.04, 0.04, 0.05];
      const darkInkRgb = [
        clamp(dBase[0] * 0.26 + 0.032, 0.02, 0.09),
        clamp(dBase[1] * 0.26 + 0.032, 0.02, 0.09),
        clamp(dBase[2] * 0.28 + 0.038, 0.02, 0.10),
      ];
      const darkLab = rgbToOklab(darkInkRgb);

      // Agrupa píxeles no oscuros en K-1 tintas (8..12 en total): conserva luces altas, tonos medios
      // y todos los acentos saturados vivos de la escena.
      const pool = [];
      const weights = [];
      const floorL = Math.max(0.14, lLo + 0.05 * (lHi - lLo));
      for (let i = 0; i < count; i++) {
        if (lums[i] >= floorL) {
          pool.push(labs[i]);
          weights.push(1.0 + 7.5 * chromas[i]);
        }
      }
      const kColor = Math.max(1, K - 1);
      const centers = [];
      if (pool.length === 0) {
        centers.push([0.75, 0, 0]);
      } else {
        // Inicialización determinista por Median-Cut guiado por VARIANZA ponderada en OKLab
        // (usa momentos de toda la población, nunca extremos aislados -> estable bajo ruido ISO alto)
        let boxes = [pool.map((lab, idx) => ({ lab, w: weights[idx] }))];
        while (boxes.length < kColor) {
          let splitIdx = -1, bestScore = -1, bestAxis = 0;
          for (let b = 0; b < boxes.length; b++) {
            const items = boxes[b];
            if (items.length < 4) continue;
            let m0 = 0, m1 = 0, m2 = 0, wTot = 0;
            for (let i = 0; i < items.length; i++) {
              const l = items[i].lab, w = items[i].w;
              m0 += l[0] * w; m1 += l[1] * w; m2 += l[2] * w; wTot += w;
            }
            if (wTot <= 0) continue;
            m0 /= wTot; m1 /= wTot; m2 /= wTot;
            let v0 = 0, v1 = 0, v2 = 0;
            for (let i = 0; i < items.length; i++) {
              const l = items[i].lab, w = items[i].w;
              v0 += w * (l[0] - m0) * (l[0] - m0);
              v1 += w * (l[1] - m1) * (l[1] - m1) * 4.5;
              v2 += w * (l[2] - m2) * (l[2] - m2) * 4.5;
            }
            let axis = 0, bestV = v0;
            if (v1 > bestV) { axis = 1; bestV = v1; }
            if (v2 > bestV) { axis = 2; bestV = v2; }
            if (bestV > bestScore && bestV > 1e-6) {
              bestScore = bestV; splitIdx = b; bestAxis = axis;
            }
          }
          if (splitIdx < 0) break;
          const box = boxes.splice(splitIdx, 1)[0];
          box.sort((u, v) => u.lab[bestAxis] - v.lab[bestAxis]);
          let halfW = 0;
          for (let i = 0; i < box.length; i++) halfW += box[i].w;
          halfW *= 0.5;
          let acc = 0, cut = 1;
          for (let i = 0; i < box.length - 1; i++) {
            acc += box[i].w;
            if (acc >= halfW) { cut = Math.max(1, i + 1); break; }
          }
          boxes.push(box.slice(0, cut), box.slice(cut));
        }
        for (let b = 0; b < boxes.length; b++) {
          let sl = 0, sa = 0, sb = 0, sw = 0;
          for (let i = 0; i < boxes[b].length; i++) {
            const it = boxes[b][i];
            sl += it.lab[0] * it.w; sa += it.lab[1] * it.w; sb += it.lab[2] * it.w; sw += it.w;
          }
          centers.push(sw > 0 ? [sl / sw, sa / sw, sb / sw] : [0.5, 0, 0]);
        }

        // 8 iteraciones de k-means determinista en OKLab (converge estable sin saltos de paleta)
        const nC = centers.length;
        const accL = new Float32Array(nC);
        const accA = new Float32Array(nC);
        const accB = new Float32Array(nC);
        const accW = new Float32Array(nC);
        for (let it = 0; it < 8; it++) {
          accL.fill(0); accA.fill(0); accB.fill(0); accW.fill(0);
          for (let i = 0; i < pool.length; i++) {
            const s = pool[i], w = weights[i];
            let bi = 0, bd = 1e9;
            for (let j = 0; j < nC; j++) {
              const ct = centers[j];
              const d = (s[0] - ct[0]) ** 2 + 3.2 * ((s[1] - ct[1]) ** 2 + (s[2] - ct[2]) ** 2);
              if (d < bd) { bd = d; bi = j; }
            }
            accL[bi] += s[0] * w; accA[bi] += s[1] * w; accB[bi] += s[2] * w; accW[bi] += w;
          }
          for (let j = 0; j < nC; j++) {
            if (accW[j] > 0) {
              centers[j][0] = accL[j] / accW[j];
              centers[j][1] = accA[j] / accW[j];
              centers[j][2] = accB[j] / accW[j];
            }
          }
        }
      }

      // Realce vivo en colores saturados sin teñir neutros/luces claras
      const boosted = centers.map(ct => {
        const C = Math.hypot(ct[1], ct[2]);
        const boost = C > 0.04 ? 1.32 : 1.05;
        const L = clamp(ct[0] * 1.03 + 0.015, 0.22, 0.96);
        const rgb = oklabToRgb(L, ct[1] * boost, ct[2] * boost);
        return { rgb, lab: rgbToOklab(rgb) };
      });
      boosted.sort((u, v) => u.lab[0] - v.lab[0]);
      sketchInks = [{ rgb: darkInkRgb, lab: darkLab }].concat(boosted);

      // Escalón medio en OKLab entre tintas vecinas: el ruido azul usa amplitud ≥ 1 escalón
      // para disolver por completo cualquier banda plana en nube de puntos.
      let nnSum = 0;
      for (let i = 0; i < sketchInks.length; i++) {
        let md = 1e9;
        for (let j = 0; j < sketchInks.length; j++) {
          if (i === j) continue;
          const a = sketchInks[i].lab, b = sketchInks[j].lab;
          const d = Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.4, (a[2] - b[2]) * 1.4);
          if (d < md) md = d;
        }
        nnSum += md;
      }
      sketchStep = clamp(nnSum / Math.max(1, sketchInks.length), 0.11, 0.24);
    }

    return { lLo, lMid, lHi, cP85, meanA, meanB, salThresh, sketchInks, sketchStep };
  }

  // ── Código GLSL ES 3.00 ──
  const VERT_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  const GLSL_COMMON = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

vec3 toLin(vec3 c) {
  return mix(c * (1.0 / 12.92), pow((c + 0.055) * (1.0 / 1.055), vec3(2.4)), step(0.04045, c));
}
vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 rgbToOklab(vec3 c) {
  vec3 lin = toLin(clamp(c, 0.0, 1.0));
  float l = pow(max(0.0, 0.4122214708 * lin.r + 0.5363325363 * lin.g + 0.0514459929 * lin.b), 1.0 / 3.0);
  float m = pow(max(0.0, 0.2119034982 * lin.r + 0.6806995451 * lin.g + 0.1073969566 * lin.b), 1.0 / 3.0);
  float s = pow(max(0.0, 0.0883024619 * lin.r + 0.2817188376 * lin.g + 0.6299787005 * lin.b), 1.0 / 3.0);
  return vec3(
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  );
}
float lumaPerceptual(vec3 c) {
  vec3 lin = toLin(clamp(c, 0.0, 1.0));
  float y = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  return pow(max(0.0, y), 1.0 / 3.0);
}
`;

  // Pasada 1: pre-suavizado 3×3 anti-ruido de sensor + tensor de estructura (Scharr)
  const FRAG_PREP = GLSL_COMMON + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uBoxOff;
uniform float uIsFloat;

vec3 sampleClean(vec2 uv) {
  vec2 d = vec2(max(uBoxOff, uTexel.x * 0.75), max(uBoxOff, uTexel.y * 0.75));
  return 0.25 * (
    texture(uSrc, uv + vec2(-d.x, -d.y)).rgb +
    texture(uSrc, uv + vec2( d.x, -d.y)).rgb +
    texture(uSrc, uv + vec2(-d.x,  d.y)).rgb +
    texture(uSrc, uv + vec2( d.x,  d.y)).rgb
  );
}

void main() {
  vec3 c00 = sampleClean(vUv + vec2(-uTexel.x, -uTexel.y));
  vec3 c10 = sampleClean(vUv + vec2(      0.0, -uTexel.y));
  vec3 c20 = sampleClean(vUv + vec2( uTexel.x, -uTexel.y));
  vec3 c01 = sampleClean(vUv + vec2(-uTexel.x,       0.0));
  vec3 c11 = sampleClean(vUv);
  vec3 c21 = sampleClean(vUv + vec2( uTexel.x,       0.0));
  vec3 c02 = sampleClean(vUv + vec2(-uTexel.x,  uTexel.y));
  vec3 c12 = sampleClean(vUv + vec2(      0.0,  uTexel.y));
  vec3 c22 = sampleClean(vUv + vec2( uTexel.x,  uTexel.y));

  vec3 gx = (3.0 * c20 + 10.0 * c21 + 3.0 * c22 - 3.0 * c00 - 10.0 * c01 - 3.0 * c02) * (1.0 / 32.0);
  vec3 gy = (3.0 * c02 + 10.0 * c12 + 3.0 * c22 - 3.0 * c00 - 10.0 * c10 - 3.0 * c20) * (1.0 / 32.0);

  float E = dot(gx, gx);
  float G = dot(gy, gy);
  float F = dot(gx, gy);
  float L = lumaPerceptual(c11);

  if (uIsFloat > 0.5) {
    outColor = vec4(E, G, F, L);
  } else {
    outColor = vec4(clamp(E * 10.0, 0.0, 1.0), clamp(G * 10.0, 0.0, 1.0), clamp(F * 10.0 + 0.5, 0.0, 1.0), L);
  }
}`;

  // Pasada 2: suavizado separable del tensor + doble ángulo compuerta anti-ruido
  const FRAG_TENSOR_BLUR = GLSL_COMMON + `
uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uFinal;
uniform float uIsFloat;

void main() {
  const float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec4 acc = vec4(0.0);
  for (int i = -4; i <= 4; i++) {
    float wi = w[abs(i)];
    vec4 s = texture(uTex, vUv + uDir * float(i));
    if (uIsFloat < 0.5) s.z = s.z - 0.5;
    acc += s * wi;
  }

  if (uFinal < 0.5) {
    if (uIsFloat < 0.5) acc.z = clamp(acc.z + 0.5, 0.0, 1.0);
    outColor = acc;
    return;
  }

  float E = max(0.0, acc.x);
  float G = max(0.0, acc.y);
  float F = acc.z;
  float tr = E + G;
  float diff = E - G;
  float disc = sqrt(max(0.0, diff * diff + 4.0 * F * F));
  float lam1 = 0.5 * (tr + disc);
  float lam2 = 0.5 * (tr - disc);
  // Compuerta por energía real del borde: el ruido ISO alto en zonas oscuras no gira el flujo
  float trReal = uIsFloat > 0.5 ? tr : tr * 0.1;
  float magGate = smoothstep(0.0012, 0.0085, trReal);
  float aniso = ((lam1 - lam2) / (lam1 + lam2 + 1e-5)) * magGate;

  vec2 t = vec2(F, lam2 - E);
  float tLen = length(t);
  t = tLen > 1e-6 ? (t / tLen) : vec2(0.0, 1.0);

  vec2 d2 = mix(vec2(-1.0, 0.0), vec2(t.x * t.x - t.y * t.y, 2.0 * t.x * t.y), magGate);
  outColor = vec4(d2 * 0.5 + 0.5, clamp(aniso, 0.0, 1.0), acc.w);
}`;

  // Pasada 3: Kuwahara anisótropo de 4 sectores con pre-filtro anti-ruido de sensor (estabilidad < 3%)
  const FRAG_KUWAHARA = GLSL_COMMON + `
uniform sampler2D uSrc;
uniform sampler2D uFlow;
uniform vec2 uTexel;
uniform float uRadius;
uniform vec3 uAccentLab;
uniform float uHasAccent;

vec3 tapBox(vec2 uv) {
  vec2 d = uTexel * 0.55;
  return 0.25 * (
    texture(uSrc, uv + vec2(-d.x, -d.y)).rgb +
    texture(uSrc, uv + vec2( d.x, -d.y)).rgb +
    texture(uSrc, uv + vec2(-d.x,  d.y)).rgb +
    texture(uSrc, uv + vec2( d.x,  d.y)).rgb
  );
}

void main() {
  vec4 fl = texture(uFlow, vUv);
  vec2 d2 = fl.xy * 2.0 - 1.0;
  float ang = 0.5 * atan(d2.y, d2.x);
  vec2 tang = vec2(cos(ang), sin(ang));
  vec2 norm = vec2(-tang.y, tang.x);
  float aniso = fl.z;

  float aScale = 1.0 + 1.05 * aniso;
  vec2 stepT = tang * uTexel * (uRadius * aScale * 0.5);
  vec2 stepN = norm * uTexel * (uRadius / aScale * 0.5);

  vec3 m[4];
  vec3 s2[4];
  for (int q = 0; q < 4; q++) {
    float sx = (q == 0 || q == 3) ? 1.0 : -1.0;
    float sy = (q == 0 || q == 1) ? 1.0 : -1.0;
    vec3 sum = vec3(0.0);
    vec3 sq = vec3(0.0);
    for (int iy = 0; iy <= 2; iy++) {
      for (int ix = 0; ix <= 2; ix++) {
        vec2 off = stepT * (sx * float(ix)) + stepN * (sy * float(iy));
        vec3 c = tapBox(vUv + off);
        sum += c;
        sq += c * c;
      }
    }
    m[q] = sum * (1.0 / 9.0);
    s2[q] = max(vec3(0.0), sq * (1.0 / 9.0) - m[q] * m[q]);
  }

  // Piso de varianza 0.018: anula el ruido ISO alto en áreas uniformes y mantiene bordes limpios
  vec3 colSum = vec3(0.0);
  float wSum = 0.0;
  for (int q = 0; q < 4; q++) {
    float v = dot(s2[q], vec3(0.299, 0.587, 0.114));
    float w = 1.0 / (1e-4 + pow(v + 0.018, 4.0));
    colSum += m[q] * w;
    wSum += w;
  }
  vec3 sim = colSum / max(wSum, 1e-6);

  vec3 lab = rgbToOklab(sim);
  float chroma = length(lab.yz);
  vec3 avgAll = 0.25 * (m[0] + m[1] + m[2] + m[3]);
  vec3 labAvg = rgbToOklab(avgAll);
  float localPop = max(0.0, lab.x - labAvg.x) + 1.4 * max(0.0, chroma - length(labAvg.yz));

  float hueAffinity = 1.0;
  if (uHasAccent > 0.5) {
    float accC = length(uAccentLab.yz);
    if (accC > 0.03 && chroma > 0.025) {
      float cosH = dot(lab.yz, uAccentLab.yz) / (chroma * accC + 1e-5);
      hueAffinity = 0.55 + 0.75 * smoothstep(-0.15, 0.85, cosH);
    } else if (accC > 0.03) {
      hueAffinity = 0.55;
    }
  }
  float sal = clamp((chroma * 2.5 + localPop * 1.15 + lab.x * lab.x * 0.24) * hueAffinity, 0.0, 1.0);
  outColor = vec4(sim, sal);
}`;

  // Pasada 4a: XDoG en la dirección normal
  const FRAG_FDOG_NORM = GLSL_COMMON + `
uniform sampler2D uSim;
uniform sampler2D uFlow;
uniform vec2 uTexel;
uniform float uSigmaE;

void main() {
  vec4 fl = texture(uFlow, vUv);
  vec2 d2 = fl.xy * 2.0 - 1.0;
  float ang = 0.5 * atan(d2.y, d2.x);
  vec2 norm = vec2(-sin(ang), cos(ang));

  float sig1 = uSigmaE;
  float sig2 = uSigmaE * 1.85;
  float sum1 = 0.0, w1 = 0.0;
  float sum2 = 0.0, w2 = 0.0;
  vec3 labC = rgbToOklab(texture(uSim, vUv).rgb);
  float colEdge = 0.0;

  for (int i = -4; i <= 4; i++) {
    float d = float(i);
    vec3 rgb = texture(uSim, vUv + norm * uTexel * d).rgb;
    float L = lumaPerceptual(rgb);
    float g1 = exp(-(d * d) / (2.0 * sig1 * sig1));
    float g2 = exp(-(d * d) / (2.0 * sig2 * sig2));
    sum1 += L * g1; w1 += g1;
    sum2 += L * g2; w2 += g2;
    if (abs(i) == 1) {
      vec3 labN = rgbToOklab(rgb);
      colEdge += length(labN.yz - labC.yz);
    }
  }

  float L1 = sum1 / w1;
  float L2 = sum2 / w2;
  float dog = (L2 - L1) * 7.5 + max(0.0, colEdge - 0.05) * 1.8;
  float edge = clamp(dog, 0.0, 1.0);
  float sal = texture(uSim, vUv).a;
  outColor = vec4(edge, labC.x, L2, sal);
}`;

  // Pasada 4b: LIC a lo largo de la tangente
  const FRAG_FDOG_TANG = GLSL_COMMON + `
uniform sampler2D uEdge;
uniform sampler2D uFlow;
uniform vec2 uTexel;

vec2 tangentAt(vec2 uv) {
  vec2 d2 = texture(uFlow, uv).xy * 2.0 - 1.0;
  float ang = 0.5 * atan(d2.y, d2.x);
  return vec2(cos(ang), sin(ang));
}

void main() {
  vec4 c0 = texture(uEdge, vUv);
  float edgeAcc = c0.x * 0.28;
  float wAcc = 0.28;
  float salAcc = c0.w * 0.28;

  for (int dir = -1; dir <= 1; dir += 2) {
    vec2 pos = vUv;
    vec2 prevT = tangentAt(pos) * float(dir);
    for (int s = 1; s <= 3; s++) {
      vec2 curT = tangentAt(pos);
      if (dot(curT, prevT) < 0.0) curT = -curT;
      pos += curT * uTexel * 1.15;
      prevT = curT;
      float w = exp(-float(s * s) * 0.28);
      vec4 tap = texture(uEdge, pos);
      edgeAcc += tap.x * w;
      salAcc += tap.w * w;
      wAcc += w;
    }
  }

  float edge = edgeAcc / wAcc;
  float inkLine = smoothstep(0.18, 0.46, edge);
  outColor = vec4(inkLine, c0.y, c0.z, salAcc / wAcc);
}`;

  // Pasada 5: miniatura 24×18 con promedio de caja 4×4 por celda (cero aliasing de ruido de sensor)
  const FRAG_THUMB = GLSL_COMMON + `
uniform sampler2D uSim;
uniform sampler2D uInk;
void main() {
  vec2 cell = vec2(1.0 / 24.0, 1.0 / 18.0);
  vec3 rgbAcc = vec3(0.0);
  float salAcc = 0.0;
  for (int iy = 0; iy < 4; iy++) {
    for (int ix = 0; ix < 4; ix++) {
      vec2 off = vec2((float(ix) - 1.5) * 0.24, (float(iy) - 1.5) * 0.24) * cell;
      vec2 u = clamp(vUv + off, 0.0, 1.0);
      rgbAcc += texture(uSim, u).rgb;
      salAcc += texture(uInk, u).w;
    }
  }
  outColor = vec4(rgbAcc * (1.0 / 16.0), salAcc * (1.0 / 16.0));
}`;

  // Pasada 6: entintado final a resolución completa
  const FRAG_FINAL = GLSL_COMMON + `
uniform sampler2D uSim;
uniform sampler2D uInk;
uniform sampler2D uFlow;
uniform sampler2D uBlueNoise;

uniform vec2 uRes;
uniform int uMode;          // 0 = TINTA, 1 = SKETCH
uniform int uShade;         // 0 = rayado, 1 = punteado, 2 = tramado
uniform int uInkCount;      // 2..12
uniform vec3 uInksRgb[12];
uniform vec3 uInksLab[12];
uniform int uHasAccent;
uniform vec3 uAccentRgb;
uniform vec3 uAccentLab;

uniform float uTamano;      // fracción del ancho de la imagen
uniform float uDetalle;
uniform float uContorno;
uniform float uSombras;
uniform vec3 uPaperRgb;
uniform float uMoteado;
uniform float uSeed;
uniform float uSketchStep;  // escalón medio OKLab entre tintas vecinas en SKETCH

uniform vec4 uSceneL;       // (lLo, lMid, lHi, cP85)
uniform vec3 uSceneC;       // (meanA, meanB, salThresh)

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Matriz de Bayer 8×8 analítica en enteros
float bayer8(ivec2 c) {
  int x = c.x & 7;
  int y = c.y & 7;
  int v = 0;
  int xr = x ^ y;
  v |= ((xr & 1) << 5) | ((y & 1) << 4);
  v |= (((xr >> 1) & 1) << 3) | (((y >> 1) & 1) << 2);
  v |= (((xr >> 2) & 1) << 1) | ((y >> 2) & 1);
  return (float(v) + 0.5) / 64.0;
}

// Promedio regional del tensor en doble ángulo: fija la dirección por zona sin ruido ni huellas dactilares
vec3 regionFlow(vec2 uv, float rad) {
  vec4 f0 = texture(uFlow, uv);
  vec4 f1 = texture(uFlow, uv + vec2( rad, 0.0));
  vec4 f2 = texture(uFlow, uv + vec2(-rad, 0.0));
  vec4 f3 = texture(uFlow, uv + vec2(0.0,  rad));
  vec4 f4 = texture(uFlow, uv + vec2(0.0, -rad));
  vec2 d2 = ((f0.xy + f1.xy + f2.xy + f3.xy + f4.xy) * 0.2) * 2.0 - 1.0;
  float an = (f0.z + f1.z + f2.z + f3.z + f4.z) * 0.2;
  return vec3(d2, an);
}

// ── 1. TRAMADO (Ref 5): trama ordenada gruesa de fotocopia/risografía ──
float shadeTramado(vec2 p, float tone, vec2 seedOff) {
  float s = max(uTamano, 0.0012);
  vec2 cellCoord = p / s;
  ivec2 cell = ivec2(floor(cellCoord));
  float b = bayer8(cell + ivec2(int(seedOff.x * 61.0), int(seedOff.y * 59.0)));
  float drift = (valueNoise(vec2(cellCoord.x * 0.42, cellCoord.y * 0.18) + seedOff * 13.0) - 0.5) * 0.20
              + (hash12(vec2(cell) + seedOff * 17.0) - 0.5) * 0.10;
  float thresh = clamp(b + drift, 0.02, 0.98);
  return step(thresh, tone);
}

// ── 2. PUNTEADO ORIENTADO (Ref 8 y Ref 9): puntos finos alargados 1:2 en la tangente ──
// Filtro direccional de 3 tomas sobre el ruido azul anclado a p: alarga cada punto 1:2 a lo largo
// de la tangente continua del flujo (espirales y pliegues) SIN rotar desde el origen (cero hervido en video).
float stippleOrientedField(vec2 p, float s, vec2 flowD2, float aniso, vec2 seedOff) {
  float tile = s * 64.0;
  float ang = 0.5 * atan(flowD2.y, flowD2.x);
  vec2 tang = vec2(cos(ang), sin(ang));
  // Alargamiento 1:2 a lo largo de la tangente donde hay dirección; casi redondo en zonas planas
  float reach = s * mix(0.25, 0.95, smoothstep(0.10, 0.45, aniso));

  vec2 uv0 = p / tile + seedOff;
  vec2 uvP = (p + tang * reach) / tile + seedOff;
  vec2 uvM = (p - tang * reach) / tile + seedOff;
  float bn1 = 0.42 * texture(uBlueNoise, uv0).r
            + 0.29 * texture(uBlueNoise, uvP).r
            + 0.29 * texture(uBlueNoise, uvM).r;

  mat2 rot = mat2(0.7986355, -0.6018150, 0.6018150, 0.7986355);
  vec2 uv20 = (rot * p) / (tile * 0.59) + seedOff.yx * 1.37;
  vec2 uv2P = (rot * (p + tang * reach * 0.7)) / (tile * 0.59) + seedOff.yx * 1.37;
  float bn2 = 0.60 * texture(uBlueNoise, uv20).g + 0.40 * texture(uBlueNoise, uv2P).g;

  float f = bn1 * 0.68 + bn2 * 0.32;
  // Recupera contraste nítido tras el filtro direccional (trazos finos separados, sin laberintos)
  return clamp((f - 0.5) * 1.62 + 0.5, 0.01, 0.99);
}

float shadePunteado(vec2 p, float tone, vec2 flowD2, float aniso, vec2 seedOff) {
  float f = stippleOrientedField(p, max(uTamano, 0.0012), flowD2, aniso, seedOff);
  return step(f, tone);
}

// ── 3. RAYADO DE GRABADO (Ref 7): rayas rectas, cortas y paralelas fijadas por región ──
// Fija un único ángulo entre 6 discretos (cada 30°) por zona sin mezclarlos: cero huellas dactilares.
float woodcutStraight(vec2 p, float ang, float s, vec2 seedOff, float tone) {
  float ca = cos(ang), sa = sin(ang);
  vec2 q = vec2(ca * p.x + sa * p.y, -sa * p.x + ca * p.y);
  // q.x corre a lo largo de la raya recta; q.y corre perpendicular entre rayas paralelas
  float uPar = q.x / s;
  float uPerp = q.y / s;

  // Mínimo temblor de gubia (0.06 vs 0.42 anterior): rayas rectas y firmes de grabado
  float microHand = (valueNoise(vec2(uPar * 0.18, uPerp * 0.25) + seedOff * 7.0) - 0.5) * 0.08;
  float yLine = uPerp + microHand;
  float lineId = floor(yLine);
  float f = fract(yLine);
  float distCenter = abs(f - 0.5) * 2.0; // 0 centro de la raya negra, 1 centro de la tinta clara

  // Cortes en rayas cortas (longitud ~5-8 periodos) que se alargan y engordan en la sombra
  float segNoise = valueNoise(vec2(uPar * 0.20 + lineId * 2.31, lineId * 0.73) + seedOff * 11.0);
  float idOff = (hash12(vec2(lineId, floor(ang * 10.0)) + seedOff * 31.0) - 0.5) * 0.14;
  float bite = (valueNoise(vec2(uPar * 1.7, yLine * 2.2) + seedOff * 23.0) - 0.5) * 0.10;

  // En sombra (tone bajo): la raya engorda; en luz media (tone alto): se acorta y adelgaza
  float breakUp = (segNoise - 0.45) * (0.18 + 0.52 * tone);
  return clamp(distCenter + idOff + breakUp + bite, 0.0, 1.0);
}

float shadeRayado(vec2 p, float tone, vec2 regFlowD2, float regAniso, vec2 seedOff) {
  float s = max(uTamano, 0.0020);
  // En zonas sin dirección fuerte, grabado vertical clásico (muro de Ref 7)
  vec2 vertD2 = vec2(-1.0, 0.0);
  vec2 useD2 = mix(vertD2, regFlowD2, smoothstep(0.14, 0.42, regAniso));
  float ang = 0.5 * atan(useD2.y, useD2.x);

  // 6 ángulos fijos por región (cada 30°), SIN mezclar ángulos vecinos
  const float STEP_ANG = 0.52359878; // PI / 6
  float aFixed = floor(ang / STEP_ANG + 0.5) * STEP_ANG;

  float hMain = woodcutStraight(p, aFixed, s, seedOff, tone);

  // Entramado cruzado recto (+90°) solo en sombras profundas
  float hCross = woodcutStraight(p, aFixed + 1.5707963, s * 1.08, seedOff + vec2(0.71, 0.29), tone);
  float crossMask = smoothstep(0.36, 0.12, tone);
  float hComb = mix(hMain, min(hMain, hCross + 0.15), crossMask * 0.75);

  return step(1.0 - tone, hComb);
}

float evalShade(vec2 p, float tone, vec2 flowD2, float aniso, vec2 regD2, float regAniso, vec2 seedOff) {
  if (uShade == 0) return shadeRayado(p, tone, regD2, regAniso, seedOff);
  if (uShade == 2) return shadeTramado(p, tone, seedOff);
  return shadePunteado(p, tone, flowD2, aniso, seedOff);
}

void main() {
  vec2 seedOff = vec2(
    fract(sin(uSeed * 12.9898 + 1.234) * 43758.5453),
    fract(sin(uSeed * 78.233 + 5.678) * 24634.6345)
  );
  vec2 p = vUv * vec2(1.0, uRes.y / uRes.x);

  // En tramado (Ref 5), cuantización leve para borde roto de fotocopia
  vec2 sampleUv = vUv;
  if (uMode == 0 && uShade == 2) {
    float snapS = uTamano * 0.65;
    vec2 cellP = (floor(p / snapS) + 0.5) * snapS;
    vec2 jitterUv = (vec2(hash12(floor(p / snapS) + seedOff), hash12(floor(p / snapS) + seedOff + 7.1)) - 0.5) * snapS * 0.55;
    sampleUv = clamp((cellP + jitterUv) / vec2(1.0, uRes.y / uRes.x), 0.0, 1.0);
  }

  vec4 simTap = texture(uSim, sampleUv);
  vec4 inkTap = texture(uInk, sampleUv);
  vec4 flTap = texture(uFlow, vUv);
  vec3 regFl = regionFlow(vUv, 0.018);

  vec3 simRgb = simTap.rgb;
  vec3 lab = rgbToOklab(simRgb);
  float inkLine = inkTap.x;
  float Lbroad = inkTap.z;
  float salience = inkTap.w;

  vec2 flowD2 = regFl.xy;
  float aniso = regFl.z;
  vec2 regD2 = regFl.xy;
  float regAniso = regFl.z;

  float lLo = uSceneL.x;
  float lHi = uSceneL.z;
  float lNorm = clamp((lab.x - lLo) / max(0.14, lHi - lLo), 0.0, 1.0);
  float localBoost = clamp((lab.x - Lbroad) * 1.35, -0.13, 0.13);
  float lWork = clamp(lNorm + localBoost * (0.35 + 0.35 * uDetalle), 0.0, 1.0);

  vec3 outRgb = uInksRgb[0];
  bool isDark = true;

  if (uMode == 0) {
    // ── MODO TINTA (2 a 4 tintas planas + acento opcional) ──
    float blackCut = mix(0.08, 0.38, uSombras);
    float solidCut = (uShade == 1) ? mix(0.84, 0.96, uSombras * 0.5 + 0.25) : mix(0.74, 0.92, uSombras * 0.55 + 0.2);
    float tone = smoothstep(blackCut, solidCut, lWork);

    float edgeNoise = (valueNoise(p / max(uTamano, 0.002) * 0.9 + seedOff * 5.0) - 0.5) * 0.20;
    float contourCut = smoothstep(0.28, 0.62, inkLine * (0.7 + 0.7 * uContorno) + edgeNoise * 0.45);
    float inkPresence = clamp(tone - contourCut * uContorno * 0.92, 0.0, 1.0);

    int bestK = 1;
    int secondK = 1;
    float bestD = 1e9;
    float secondD = 1e9;

    if (uInkCount > 2) {
      // Croma suavizada en 5 tomas para que el ruido cromático ISO alto no alterne entre tintas
      vec3 cSoft = 0.40 * simRgb
        + 0.15 * texture(uSim, sampleUv + vec2( 0.005, 0.0)).rgb
        + 0.15 * texture(uSim, sampleUv + vec2(-0.005, 0.0)).rgb
        + 0.15 * texture(uSim, sampleUv + vec2(0.0,  0.005)).rgb
        + 0.15 * texture(uSim, sampleUv + vec2(0.0, -0.005)).rgb;
      vec3 labChrom = rgbToOklab(cSoft);
      vec2 abRel = (labChrom.yz - 0.45 * uSceneC.xy) / max(0.055, uSceneL.w * 0.95);
      float cRel = length(abRel);
      vec2 hRel = cRel > 0.02 ? (abRel / cRel) : vec2(0.0);

      float minLInk = uInksLab[1].x;
      float maxLInk = uInksLab[uInkCount - 1].x;
      float spanLInk = max(0.08, maxLInk - minLInk);

      for (int k = 1; k < 4; k++) {
        if (k >= uInkCount) break;
        vec3 il = uInksLab[k];
        float ic = length(il.yz);
        float ilNorm = (il.x - minLInk) / spanLInk;
        float dChrom;
        if (ic < 0.032) {
          dChrom = cRel * 0.95;
        } else {
          vec2 ih = il.yz / ic;
          float hueDist = 1.0 - dot(hRel, ih);
          float cWeight = smoothstep(0.08, 0.55, cRel);
          dChrom = mix(0.65, hueDist * 0.65 + abs(cRel - min(1.1, ic * 6.0)) * 0.25, cWeight);
        }
        float dLight = abs(lWork - mix(0.25, 0.85, ilNorm)) * 0.55;
        float d = dChrom + dLight;
        if (d < bestD) {
          secondD = bestD; secondK = bestK;
          bestD = d; bestK = k;
        } else if (d < secondD) {
          secondD = d; secondK = k;
        }
      }
    }

    vec3 colorInk = uInksRgb[bestK];
    if (uInkCount > 2 && secondK != bestK) {
      float margin = clamp((secondD - bestD) / (secondD + bestD + 1e-4), 0.0, 1.0);
      float bandT = smoothstep(0.0, 0.26, margin);
      if (bandT < 0.999) {
        float mixPick = evalShade(p + vec2(0.13, 0.29), 0.5 + 0.5 * bandT, flowD2, aniso, regD2, regAniso, seedOff + vec2(0.19, 0.43));
        colorInk = mixPick > 0.5 ? uInksRgb[bestK] : uInksRgb[secondK];
      }
    }

    float lit;
    if (inkPresence <= 0.03) {
      lit = 0.0;
    } else if (inkPresence >= 0.97) {
      lit = 1.0;
    } else {
      lit = evalShade(p, inkPresence, flowD2, aniso, regD2, regAniso, seedOff);
    }

    if (contourCut > 0.72 && uContorno > 0.25) lit = 0.0;

    outRgb = lit > 0.5 ? colorInk : uInksRgb[0];
    isDark = (lit <= 0.5);

    if (uHasAccent == 1) {
      float accMargin = (salience - uSceneC.z) / max(0.05, 1.0 - uSceneC.z);
      if (accMargin > 0.0 && contourCut < 0.65 && lWork > 0.24) {
        float accProb = smoothstep(0.0, 0.22, accMargin);
        float accHit = (accProb > 0.94) ? 1.0 : evalShade(p + vec2(0.41, 0.17), accProb, flowD2, aniso, regD2, regAniso, seedOff + vec2(0.53, 0.11));
        if (accHit > 0.5) {
          float spatter = (uShade == 1 && uMoteado > 0.12)
            ? step(0.05 * uMoteado, stippleOrientedField(p * 1.35, max(uTamano * 0.8, 0.0018), flowD2, 0.0, seedOff + vec2(0.77, 0.21)))
            : 1.0;
          outRgb = spatter > 0.5 ? uAccentRgb : uInksRgb[0];
          isDark = (spatter <= 0.5);
        }
      }
    }
  } else {
    // ── MODO SKETCH (Ref 6): pintura suave continua disuelta por grano grueso de color ──
    // (a) Ninguna banda plana: ruido azul pre-cuantización con amplitud ≥ 1 escalón entre tintas
    // (b) Grano vivo dentro de CADA masa (puntos del vecino más claro y más oscuro, ~0.0065W)
    // (c) Sin línea de tinta: bordes suaves disueltos en nube de puntos, sombras de borde roto
    // (d) Paleta de 8 a 12 colores de la escena con saturados vivos.

    // Suavizado 3×3 del color base para fundir bordes duros y anular ruido ISO alto antes del grano
    float blurR = max(0.0085, uTamano * 1.75);
    vec3 softRgb = (
      texture(uSim, vUv + vec2(-blurR, -blurR)).rgb +
      texture(uSim, vUv + vec2(   0.0, -blurR)).rgb * 2.0 +
      texture(uSim, vUv + vec2( blurR, -blurR)).rgb +
      texture(uSim, vUv + vec2(-blurR,    0.0)).rgb * 2.0 +
      simRgb * 4.0 +
      texture(uSim, vUv + vec2( blurR,    0.0)).rgb * 2.0 +
      texture(uSim, vUv + vec2(-blurR,  blurR)).rgb +
      texture(uSim, vUv + vec2(   0.0,  blurR)).rgb * 2.0 +
      texture(uSim, vUv + vec2( blurR,  blurR)).rgb
    ) * (1.0 / 16.0);
    vec3 softLab = rgbToOklab(softRgb);

    // Contraste suave de sombras (sombras caen a masa negra, luces y medios se mantienen vivos)
    float sLift = mix(-0.04, -0.14, uSombras);
    float shadowPull = smoothstep(mix(0.30, 0.52, uSombras), 0.06, lWork);
    vec3 targetLab = vec3(
      clamp(mix(softLab.x + sLift * 0.35, uInksLab[0].x, shadowPull * 0.85), 0.02, 0.98),
      softLab.y * (1.0 - shadowPull * 0.65) * 1.18,
      softLab.z * (1.0 - shadowPull * 0.65) * 1.18
    );

    // Grano grueso de color (tamaño ~uTamano ≈ 0.0065W) con tres canales de ruido azul toroidal:
    // usa muestreo por celda de grano + octava fina para puntos táctiles sin repetición.
    float gScale = max(uTamano, 0.0020);
    // Cada texel del ruido azul 64×64 mide ~0.55·gScale -> punto típico ~0.0065W
    float tile = gScale * 36.0;
    vec2 uvG1 = p / tile + seedOff;
    mat2 rot1 = mat2(0.7986355, -0.6018150, 0.6018150, 0.7986355);
    mat2 rot2 = mat2(0.5446390,  0.8386706, -0.8386706, 0.5446390);
    vec2 uvG2 = (rot1 * p) / (tile * 0.61) + seedOff.yx * 1.43;
    vec2 uvG3 = (rot2 * p) / (tile * 0.37) + seedOff * 2.71;

    // Ruido azul en luminancia (amplitud ≥ 1.15 escalones entre tintas -> NINGUNA banda plana)
    float bnL = texture(uBlueNoise, uvG1).r * 0.68 + texture(uBlueNoise, uvG2).g * 0.32;
    float bnA = texture(uBlueNoise, uvG2).r * 0.65 + texture(uBlueNoise, uvG3).b * 0.35;
    float bnB = texture(uBlueNoise, uvG3).g * 0.65 + texture(uBlueNoise, uvG1).b * 0.35;
    float bnSpark = texture(uBlueNoise, uvG2 * 1.35).a;

    // Estira a rango completo [-1, +1] para que cada masa salpique hacia su vecino más claro y más oscuro
    float nL = clamp((bnL - 0.5) * 2.5, -1.0, 1.0);
    float nA = clamp((bnA - 0.5) * 2.3, -1.0, 1.0);
    float nB = clamp((bnB - 0.5) * 2.3, -1.0, 1.0);

    // Amplitud mínima de 1,35 escalones en luz + salpicadura cromática proporcional
    float ampL = max(0.16, uSketchStep * 1.38);
    float ampC = max(0.032, uSketchStep * 0.26);
    vec3 ditheredLab = targetLab + vec3(nL * ampL, nA * ampC, nB * ampC);

    // En masas negras muy profundas, pequeños puntos claros dispersos (como nieve/polvo en Ref 6)
    if (shadowPull > 0.78 && bnSpark > 0.986) {
      ditheredLab.x = max(ditheredLab.x, uInksLab[uInkCount - 1].x * 0.82);
    }

    // Selección estricta de la tinta más cercana en OKLab (solo salen los 8..12 colores de la paleta)
    int bestK = 0;
    float bestD = 1e9;
    float cPix = length(targetLab.yz);
    for (int k = 0; k < 12; k++) {
      if (k >= uInkCount) break;
      vec3 ik = uInksLab[k];
      vec3 diff = ditheredLab - ik;
      float cInk = length(ik.yz);
      // Evita que masas casi neutras (nieve/cielo claro) salten a una tinta muy saturada de otro matiz
      float satPen = max(0.0, cInk - cPix - 0.04) * 1.15;
      float d = sqrt(diff.x * diff.x + 2.4 * (diff.y * diff.y + diff.z * diff.z)) + satPen;
      if (d < bestD) {
        bestD = d;
        bestK = k;
      }
    }

    outRgb = uInksRgb[bestK];
    isDark = (bestK == 0);

    // Contorno opcional solo si el llamador lo sube explícitamente (en fábrica SKETCH contorno = 0)
    if (uContorno > 0.05) {
      float optLine = smoothstep(0.34, 0.66, inkLine * uContorno * 1.2);
      if (optLine > 0.65) {
        outRgb = uInksRgb[0];
        isDark = true;
      }
    }

    if (uHasAccent == 1 && salience > uSceneC.z) {
      outRgb = uAccentRgb;
      isDark = false;
    }
  }

  // ── Papel y tinta: moteado físico fino de poro y rodillo ──
  if (uMoteado > 0.001) {
    vec2 gUv1 = p / (0.0016 * 64.0) + seedOff * 3.1;
    vec2 gUv2 = (mat2(0.8, -0.6, 0.6, 0.8) * p) / (0.00095 * 64.0) + seedOff.yx * 5.7;
    float tooth1 = texture(uBlueNoise, gUv1).a;
    float tooth2 = texture(uBlueNoise, gUv2).r;
    float roller = valueNoise(p * 28.0 + seedOff * 19.0);
    float pore = fract(tooth1 * 1.31 + tooth2 * 0.73);

    if (isDark) {
      float cut = 1.0 - uMoteado * (0.09 + 0.11 * roller);
      float speck = smoothstep(cut, min(0.999, cut + 0.05), pore);
      float fineTooth = (tooth2 - 0.5) * uMoteado * 0.14;
      outRgb = mix(clamp(outRgb + fineTooth, 0.0, 1.0), uPaperRgb, speck * clamp(uMoteado * 1.35, 0.0, 0.88));
    } else {
      float cut = 1.0 - uMoteado * 0.05;
      float speck = smoothstep(cut, min(0.999, cut + 0.04), pore);
      float fineTooth = (tooth2 - 0.5) * uMoteado * 0.085;
      outRgb = mix(clamp(outRgb + fineTooth, 0.0, 1.0), uPaperRgb, speck * uMoteado * 0.36);
    }
  }

  outColor = vec4(clamp(outRgb, 0.0, 1.0), 1.0);
}`;

  // ── Preservación completa de estado WebGL 2 en contextos ajenos ──
  function saveGLState(gl) {
    const activeTex = gl.getParameter(gl.ACTIVE_TEXTURE);
    const tex2d = [null, null, null, null];
    for (let u = 0; u < 4; u++) {
      gl.activeTexture(gl.TEXTURE0 + u);
      tex2d[u] = gl.getParameter(gl.TEXTURE_BINDING_2D);
    }
    gl.activeTexture(activeTex);
    return {
      fbo: gl.getParameter(gl.FRAMEBUFFER_BINDING),
      viewport: gl.getParameter(gl.VIEWPORT),
      prog: gl.getParameter(gl.CURRENT_PROGRAM),
      vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING),
      vbo: gl.getParameter(gl.ARRAY_BUFFER_BINDING),
      activeTex,
      tex2d,
      blend: gl.isEnabled(gl.BLEND),
      depth: gl.isEnabled(gl.DEPTH_TEST),
      scissor: gl.isEnabled(gl.SCISSOR_TEST),
      cull: gl.isEnabled(gl.CULL_FACE),
      colorMask: gl.getParameter(gl.COLOR_WRITEMASK),
      unpackAlign: gl.getParameter(gl.UNPACK_ALIGNMENT),
    };
  }

  function restoreGLState(gl, st) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo);
    gl.viewport(st.viewport[0], st.viewport[1], st.viewport[2], st.viewport[3]);
    gl.useProgram(st.prog);
    gl.bindVertexArray(st.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.vbo);
    for (let u = 0; u < 4; u++) {
      gl.activeTexture(gl.TEXTURE0 + u);
      gl.bindTexture(gl.TEXTURE_2D, st.tex2d[u]);
    }
    gl.activeTexture(st.activeTex);
    if (st.blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
    if (st.depth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    if (st.scissor) gl.enable(gl.SCISSOR_TEST); else gl.disable(gl.SCISSOR_TEST);
    if (st.cull) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
    gl.colorMask(st.colorMask[0], st.colorMask[1], st.colorMask[2], st.colorMask[3]);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, st.unpackAlign);
  }

  // ── Utilidades WebGL 2 ──
  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('COMIC shader error: ' + log);
    }
    return sh;
  }

  function makeProgram(gl, fragSrc) {
    const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error('COMIC link error: ' + log);
    }
    const locs = Object.create(null);
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (info) {
        const name = info.name.replace(/\[0\]$/, '');
        locs[name] = gl.getUniformLocation(prog, info.name);
      }
    }
    return { prog, locs };
  }

  function makeTexture(gl, w, h, internalFormat, format, type, filter, wrap, data) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, data || null);
    return tex;
  }

  function makeFbo(gl, w, h, useFloat) {
    const intFmt = useFloat ? gl.RGBA16F : gl.RGBA8;
    const type = useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const tex = makeTexture(gl, w, h, intFmt, gl.RGBA, type, gl.LINEAR, gl.CLAMP_TO_EDGE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (!ok) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return null;
    }
    return { fbo, tex, w, h, isFloat: !!useFloat };
  }

  // ── Creación del motor sobre un contexto WebGL 2 existente ──
  function crea(gl) {
    if (!gl || typeof gl.createVertexArray !== 'function') {
      throw new Error('COMIC requiere un contexto WebGL 2');
    }

    const saved = saveGLState(gl);
    let supportsHalfFloat = false;
    let progs, vao, vbo, texBlueNoise, fboStat;

    try {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      try {
        const extF = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
        const extLin = gl.getExtension('OES_texture_float_linear') || gl.getExtension('OES_texture_half_float_linear');
        if (extF && extLin) {
          const probe = makeFbo(gl, 4, 4, true);
          if (probe) {
            supportsHalfFloat = true;
            gl.deleteFramebuffer(probe.fbo);
            gl.deleteTexture(probe.tex);
          }
        }
      } catch (_) {
        supportsHalfFloat = false;
      }

      progs = {
        prep: makeProgram(gl, FRAG_PREP),
        blur: makeProgram(gl, FRAG_TENSOR_BLUR),
        kuw: makeProgram(gl, FRAG_KUWAHARA),
        dogN: makeProgram(gl, FRAG_FDOG_NORM),
        dogT: makeProgram(gl, FRAG_FDOG_TANG),
        thumb: makeProgram(gl, FRAG_THUMB),
        final: makeProgram(gl, FRAG_FINAL),
      };

      vao = gl.createVertexArray();
      vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      const bnData = getBlueNoiseData();
      texBlueNoise = makeTexture(
        gl, BN_SIZE, BN_SIZE, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE,
        gl.LINEAR, gl.REPEAT, bnData
      );
      fboStat = makeFbo(gl, STAT_W, STAT_H, false);
    } finally {
      restoreGLState(gl, saved);
    }

    const statBuf = new Uint8Array(STAT_W * STAT_H * 4);
    const prevStatBuf = new Uint8Array(STAT_W * STAT_H * 4);
    let prevStats = null;
    let prevStatsKey = '';
    let aw = 0, ah = 0;
    let fboA = null, fboB = null, fboFlow = null, fboSim = null, fboInk = null;
    let released = false;

    function dropAnalysisFbos() {
      const list = [fboA, fboB, fboFlow, fboSim, fboInk];
      for (let i = 0; i < list.length; i++) {
        if (list[i]) {
          gl.deleteFramebuffer(list[i].fbo);
          gl.deleteTexture(list[i].tex);
        }
      }
      fboA = fboB = fboFlow = fboSim = fboInk = null;
      aw = ah = 0;
    }

    function ensureAnalysisFbos(w, h) {
      const targetW = Math.max(64, Math.min(w, MAX_ANALYSIS_W));
      const targetH = Math.max(64, Math.round(targetW * h / Math.max(1, w)));
      if (targetW === aw && targetH === ah && fboA) return;
      dropAnalysisFbos();
      aw = targetW;
      ah = targetH;
      fboA = makeFbo(gl, aw, ah, supportsHalfFloat);
      fboB = makeFbo(gl, aw, ah, supportsHalfFloat);
      fboFlow = makeFbo(gl, aw, ah, false);
      fboSim = makeFbo(gl, aw, ah, false);
      fboInk = makeFbo(gl, aw, ah, false);
      if (!fboA || !fboB) {
        supportsHalfFloat = false;
        dropAnalysisFbos();
        aw = targetW;
        ah = targetH;
        fboA = makeFbo(gl, aw, ah, false);
        fboB = makeFbo(gl, aw, ah, false);
        fboFlow = makeFbo(gl, aw, ah, false);
        fboSim = makeFbo(gl, aw, ah, false);
        fboInk = makeFbo(gl, aw, ah, false);
      }
    }

    function bindTex(unit, tex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    }

    function drawQuad() {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const uInksRgbFlat = new Float32Array(MAX_INKS * 3);
    const uInksLabFlat = new Float32Array(MAX_INKS * 3);

    function dibuja(textura, ancho, alto, rawAjustes, destino) {
      if (released) throw new Error('COMIC: el motor ya fue liberado con suelta()');
      const w = Math.max(1, ancho | 0);
      const h = Math.max(1, alto | 0);
      const adj = normalizeAjustes(rawAjustes);

      const st = saveGLState(gl);
      try {
        ensureAnalysisFbos(w, h);

        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.CULL_FACE);
        gl.colorMask(true, true, true, true);
        gl.bindVertexArray(vao);

        const tx = 1 / aw, ty = 1 / ah;
        const isF = fboA.isFloat ? 1.0 : 0.0;

        // ── Pasada 1: Tensor de estructura (Scharr) ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboA.fbo);
        gl.viewport(0, 0, aw, ah);
        gl.useProgram(progs.prep.prog);
        bindTex(0, textura);
        gl.uniform1i(progs.prep.locs.uSrc, 0);
        gl.uniform2f(progs.prep.locs.uTexel, tx, ty);
        gl.uniform1f(progs.prep.locs.uBoxOff, w > aw * 1.3 ? 0.45 / aw : 0.0);
        gl.uniform1f(progs.prep.locs.uIsFloat, isF);
        drawQuad();

        // ── Pasada 2a: Suavizado horizontal del tensor ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboB.fbo);
        gl.useProgram(progs.blur.prog);
        bindTex(0, fboA.tex);
        gl.uniform1i(progs.blur.locs.uTex, 0);
        gl.uniform2f(progs.blur.locs.uDir, tx * 1.25, 0.0);
        gl.uniform1f(progs.blur.locs.uFinal, 0.0);
        gl.uniform1f(progs.blur.locs.uIsFloat, isF);
        drawQuad();

        // ── Pasada 2b: Suavizado vertical + doble ángulo ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboFlow.fbo);
        bindTex(0, fboB.tex);
        gl.uniform2f(progs.blur.locs.uDir, 0.0, ty * 1.25);
        gl.uniform1f(progs.blur.locs.uFinal, 1.0);
        drawQuad();

        // ── Pasada 3: Kuwahara anisótropo de 4 sectores ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboSim.fbo);
        gl.useProgram(progs.kuw.prog);
        bindTex(0, textura);
        bindTex(1, fboFlow.tex);
        gl.uniform1i(progs.kuw.locs.uSrc, 0);
        gl.uniform1i(progs.kuw.locs.uFlow, 1);
        gl.uniform2f(progs.kuw.locs.uTexel, tx, ty);
        gl.uniform1f(progs.kuw.locs.uRadius, 4.4 - 2.4 * adj.detalle);
        if (adj._accentLab) {
          gl.uniform3f(progs.kuw.locs.uAccentLab, adj._accentLab[0], adj._accentLab[1], adj._accentLab[2]);
          gl.uniform1f(progs.kuw.locs.uHasAccent, 1.0);
        } else {
          gl.uniform3f(progs.kuw.locs.uAccentLab, 0, 0, 0);
          gl.uniform1f(progs.kuw.locs.uHasAccent, 0.0);
        }
        drawQuad();

        // ── Pasada 4a: XDoG en la normal ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboB.fbo);
        gl.useProgram(progs.dogN.prog);
        bindTex(0, fboSim.tex);
        bindTex(1, fboFlow.tex);
        gl.uniform1i(progs.dogN.locs.uSim, 0);
        gl.uniform1i(progs.dogN.locs.uFlow, 1);
        gl.uniform2f(progs.dogN.locs.uTexel, tx, ty);
        gl.uniform1f(progs.dogN.locs.uSigmaE, 1.35 - 0.50 * adj.detalle);
        drawQuad();

        // ── Pasada 4b: LIC a lo largo de la tangente ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboInk.fbo);
        gl.useProgram(progs.dogT.prog);
        bindTex(0, fboB.tex);
        bindTex(1, fboFlow.tex);
        gl.uniform1i(progs.dogT.locs.uEdge, 0);
        gl.uniform1i(progs.dogT.locs.uFlow, 1);
        gl.uniform2f(progs.dogT.locs.uTexel, tx, ty);
        drawQuad();

        // ── Pasada 5: Miniatura 24×18 y calibración determinista ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboStat.fbo);
        gl.viewport(0, 0, STAT_W, STAT_H);
        gl.useProgram(progs.thumb.prog);
        bindTex(0, fboSim.tex);
        bindTex(1, fboInk.tex);
        gl.uniform1i(progs.thumb.locs.uSim, 0);
        gl.uniform1i(progs.thumb.locs.uInk, 1);
        drawQuad();
        gl.readPixels(0, 0, STAT_W, STAT_H, gl.RGBA, gl.UNSIGNED_BYTE, statBuf);

        // Histéresis de escena en video vivo: si la miniatura 24×18 cambió menos de 0,02 en media
        // (escena quieta con ruido de sensor distinto), conserva la calibración/paleta para evitar bombeo.
        const statsKey = adj.modo + '|' + adj.colores + '|' + adj.acentoArea + '|' + adj.semilla + '|' + (adj.acento || '');
        let stats = null;
        if (prevStats && prevStatsKey === statsKey) {
          let diffSum = 0;
          for (let i = 0; i < statBuf.length; i++) diffSum += Math.abs(statBuf[i] - prevStatBuf[i]);
          if (diffSum / (statBuf.length * 255) < 0.022) {
            stats = prevStats;
          }
        }
        if (!stats) {
          stats = analyzeThumb(statBuf, STAT_W * STAT_H, adj);
          prevStatBuf.set(statBuf);
          prevStats = stats;
          prevStatsKey = statsKey;
        }
        const activeInks = adj.modo === 'SKETCH' ? stats.sketchInks : adj._inks;
        const inkCount = Math.min(MAX_INKS, activeInks.length);
        for (let i = 0; i < inkCount; i++) {
          uInksRgbFlat[i * 3] = activeInks[i].rgb[0];
          uInksRgbFlat[i * 3 + 1] = activeInks[i].rgb[1];
          uInksRgbFlat[i * 3 + 2] = activeInks[i].rgb[2];
          uInksLabFlat[i * 3] = activeInks[i].lab[0];
          uInksLabFlat[i * 3 + 1] = activeInks[i].lab[1];
          uInksLabFlat[i * 3 + 2] = activeInks[i].lab[2];
        }

        // ── Pasada 6: Entintado final a resolución completa ──
        gl.bindFramebuffer(gl.FRAMEBUFFER, destino || null);
        gl.viewport(0, 0, w, h);
        gl.useProgram(progs.final.prog);
        const L = progs.final.locs;
        bindTex(0, fboSim.tex);
        bindTex(1, fboInk.tex);
        bindTex(2, fboFlow.tex);
        bindTex(3, texBlueNoise);
        gl.uniform1i(L.uSim, 0);
        gl.uniform1i(L.uInk, 1);
        gl.uniform1i(L.uFlow, 2);
        gl.uniform1i(L.uBlueNoise, 3);

        gl.uniform2f(L.uRes, w, h);
        gl.uniform1i(L.uMode, adj.modo === 'SKETCH' ? 1 : 0);
        gl.uniform1i(L.uShade, adj.sombreado === 'rayado' ? 0 : adj.sombreado === 'tramado' ? 2 : 1);
        gl.uniform1i(L.uInkCount, inkCount);
        gl.uniform3fv(L.uInksRgb, uInksRgbFlat);
        gl.uniform3fv(L.uInksLab, uInksLabFlat);

        if (adj._accentRgb && adj._accentLab) {
          gl.uniform1i(L.uHasAccent, 1);
          gl.uniform3f(L.uAccentRgb, adj._accentRgb[0], adj._accentRgb[1], adj._accentRgb[2]);
          gl.uniform3f(L.uAccentLab, adj._accentLab[0], adj._accentLab[1], adj._accentLab[2]);
        } else {
          gl.uniform1i(L.uHasAccent, 0);
          gl.uniform3f(L.uAccentRgb, 0, 0, 0);
          gl.uniform3f(L.uAccentLab, 0, 0, 0);
        }

        gl.uniform1f(L.uTamano, adj.tamano);
        gl.uniform1f(L.uDetalle, adj.detalle);
        gl.uniform1f(L.uContorno, adj.contorno);
        gl.uniform1f(L.uSombras, adj.sombras);
        gl.uniform3f(L.uPaperRgb, adj._paperRgb[0], adj._paperRgb[1], adj._paperRgb[2]);
        gl.uniform1f(L.uMoteado, adj._moteado);
        gl.uniform1f(L.uSeed, adj.semilla);
        gl.uniform1f(L.uSketchStep, stats.sketchStep);

        gl.uniform4f(L.uSceneL, stats.lLo, stats.lMid, stats.lHi, stats.cP85);
        gl.uniform3f(L.uSceneC, stats.meanA, stats.meanB, stats.salThresh);

        drawQuad();
      } finally {
        restoreGLState(gl, st);
      }
    }

    function suelta() {
      if (released) return;
      released = true;
      dropAnalysisFbos();
      if (fboStat) {
        gl.deleteFramebuffer(fboStat.fbo);
        gl.deleteTexture(fboStat.tex);
      }
      gl.deleteTexture(texBlueNoise);
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(vbo);
      const keys = Object.keys(progs);
      for (let i = 0; i < keys.length; i++) {
        gl.deleteProgram(progs[keys[i]].prog);
      }
    }

    return { dibuja, suelta };
  }

  root.flipComic = { MODOS, ajustes, crea };
})(typeof window !== 'undefined' ? window : globalThis);

// ── La cámara COMIC (v153): el motor de arriba conectado al visor y a la foto de FLIP ──
//
// Contrato de «cámara nueva» (el del monolito):
//   renderComic(fuente, anchoFuente, altoFuente, ctx2d, espejo, variante, opciones) → true si pintó
//     variante: una de flipComic.VARIANTES (FOTOCOPIA, BOCETO, GRABADO, ECLIPSE, SERIGRAFIA)
//     opciones: outW, outH, path y las perillas, de 0 a 1, que parten del estilo (0,5 = el estilo tal cual):
//       sombra (cuánta masa oscura) y trama (el tamaño del rayado o del punto); trazo (cuánta línea de tinta)
//       se acepta, pero la cámara no lo enseña: sobre una foto apenas se nota.
//   flipComic.release() suelta la gráfica cuando la cámara deja de usarse.
// La imagen no se mueve sola: el mismo cuadro da el mismo dibujo (la semilla es del estilo), y el tamaño de
// la trama va en fracciones del ancho, así que la foto lleva el dibujo del visor.
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined' || !window.flipComic) return;
  const base = window.flipComic;
  const ESTILOS = {
    FOTOCOPIA: { modo: 'TINTA', tintas: ['#242e1f', '#567ab4', '#37af3d'], acento: '#ef3e51', sombreado: 'tramado', tamano: 0.0036, detalle: 0.42, contorno: 0.38, sombras: 0.62, acentoArea: 0.015, papel: { color: '#d7ddd2', moteado: 0.06 }, semilla: 105 },
    BOCETO: { modo: 'SKETCH', colores: 10, tintas: ['#0e0f12', '#2f446b', '#d96e75', '#87bdd6', '#edd15b'], acento: null, sombreado: 'punteado', tamano: 0.0065, detalle: 0.50, contorno: 0.0, sombras: 0.30, acentoArea: 0.02, papel: { color: '#dce6ec', moteado: 0.06 }, semilla: 106 },
    GRABADO: { modo: 'TINTA', tintas: ['#0b080a', '#df2d1f'], acento: '#f6d43c', sombreado: 'rayado', tamano: 0.0076, detalle: 0.48, contorno: 0.78, sombras: 0.54, acentoArea: 0.016, papel: { color: '#e6ded2', moteado: 0.28 }, semilla: 107 },
    ECLIPSE: { modo: 'TINTA', tintas: ['#100e13', '#7c7b7e', '#7638b5'], acento: null, sombreado: 'punteado', tamano: 0.0024, detalle: 0.52, contorno: 0.76, sombras: 0.70, acentoArea: 0.015, papel: { color: '#dad6de', moteado: 0.24 }, semilla: 108 },
    SERIGRAFIA: { modo: 'TINTA', tintas: ['#131316', '#355829', '#5230b2'], acento: '#e4cb52', sombreado: 'punteado', tamano: 0.0030, detalle: 0.46, contorno: 0.68, sombras: 0.62, acentoArea: 0.024, papel: { color: '#ddd8ce', moteado: 0.18 }, semilla: 109 },
  };
  const VARIANTES = Object.keys(ESTILOS);
  const FABRICA = { trazo: 0.5, sombra: 0.5, trama: 0.5 };
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const num = (v, d) => (v == null || v === '' || !Number.isFinite(+v) ? d : +v);

  let canvas = null, gl = null, motor = null, paso = null, failed = false, lost = 0, maxSide = 4096, maxTex = 4096;
  const BIG = { canvas: null };
  const stats = { frames: 0, ms: 0, size: null, entrada: null, variante: null };

  // El estilo con las perillas puestas (0,5 lo deja como viene).
  function ajustesDe(variante, o) {
    const e = ESTILOS[variante] || ESTILOS.GRABADO, opt = o || {};
    const a = Object.assign({}, e, { tintas: e.tintas.slice(), papel: Object.assign({}, e.papel) });
    a.contorno = clamp(e.contorno + (clamp(num(opt.trazo, FABRICA.trazo)) - 0.5) * 0.9);
    a.sombras = clamp(e.sombras + (clamp(num(opt.sombra, FABRICA.sombra)) - 0.5) * 0.9);
    a.tamano = e.tamano * Math.pow(2, (clamp(num(opt.trama, FABRICA.trama)) - 0.5) * 2);
    return a;
  }

  const VERT = '#version 300 es\nin vec2 aPos; out vec2 vUv; void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }';
  // (la entrada del motor va con la primera fila abajo: aquí se recorta, se espeja y se voltea de una vez)
  const FRAG = '#version 300 es\nprecision highp float; uniform sampler2D uSrc; uniform vec4 uCrop; in vec2 vUv; out vec4 o;\n' +
    'void main() { o = vec4(texture(uSrc, uCrop.xy + vec2(vUv.x, 1. - vUv.y) * uCrop.zw).rgb, 1.); }';

  function init() {
    if (gl) return true;
    if (failed) return false;
    let c = null, g = null;
    try {
      c = document.createElement('canvas'); c.width = 16; c.height = 16;
      g = c.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
      if (!g) { failed = true; return false; }
      const m = base.crea(g);
      const sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error('COMIC: ' + g.getShaderInfoLog(s)); return s; };
      const prog = g.createProgram(); g.attachShader(prog, sh(g.VERTEX_SHADER, VERT)); g.attachShader(prog, sh(g.FRAGMENT_SHADER, FRAG));
      g.bindAttribLocation(prog, 0, 'aPos'); g.linkProgram(prog);
      if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error('COMIC: ' + g.getProgramInfoLog(prog));
      const vao = g.createVertexArray(), vbo = g.createBuffer();
      g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, vbo);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      g.bindVertexArray(null); g.bindBuffer(g.ARRAY_BUFFER, null);
      const tex = () => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); return t; };
      const src = tex(), ent = tex(), fbo = g.createFramebuffer();
      g.bindTexture(g.TEXTURE_2D, null);
      maxTex = g.getParameter(g.MAX_TEXTURE_SIZE) || 4096;
      const dims = g.getParameter(g.MAX_VIEWPORT_DIMS);
      maxSide = Math.max(512, Math.min(4096, dims ? Math.min(dims[0], dims[1]) : 4096, maxTex));
      c.addEventListener('webglcontextlost', event => { event.preventDefault(); if (canvas !== c) return; lost++; gl = null; canvas = null; motor = null; paso = null; });
      canvas = c; gl = g; motor = m;
      paso = { prog, vao, vbo, src, ent, fbo, uSrc: g.getUniformLocation(prog, 'uSrc'), uCrop: g.getUniformLocation(prog, 'uCrop'), w: 0, h: 0 };
      return true;
    } catch (error) {
      failed = true;
      try { const ext = g && g.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (_) {}
      if (c) { c.width = 1; c.height = 1; }
      throw error;
    }
  }

  // Una fuente más grande de lo que la gráfica acepta (la toma del sensor en un aparato chico) se
  // reduce antes de subirla; el recorte va en fracciones, así que no cambia.
  function sube(source, srcW, srcH) {
    let src = source, w = srcW, h = srcH;
    if (Math.max(srcW, srcH) > maxTex) {
      const k = maxTex / Math.max(srcW, srcH);
      w = Math.max(1, Math.floor(srcW * k)); h = Math.max(1, Math.floor(srcH * k));
      if (!BIG.canvas) BIG.canvas = document.createElement('canvas');
      BIG.canvas.width = w; BIG.canvas.height = h;
      const g2 = BIG.canvas.getContext('2d');
      g2.imageSmoothingEnabled = true; try { g2.imageSmoothingQuality = 'high'; } catch (_) {}
      g2.drawImage(source, 0, 0, w, h);
      src = BIG.canvas;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, paso.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (src === BIG.canvas) { BIG.canvas.width = 1; BIG.canvas.height = 1; }
    return [w, h];
  }

  function renderComic(source, srcW, srcH, ctx, mirror, variant, options) {
    const o = options || {};
    const OW = Math.max(1, Math.round(o.outW || ctx.canvas.width)), OH = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    if (!OW || !OH || !srcW || !srcH || !init()) return false;
    const started = performance.now();
    // (una salida más grande de lo que la gráfica pinta de una vez se pinta reducida y se estira)
    const kk = Math.min(1, maxSide / Math.max(OW, OH));
    const W = Math.max(16, Math.round(OW * kk)), H = Math.max(16, Math.round(OH * kk));
    const [sx, sy, sw, sh] = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, W, H) : [0, 0, srcW, srcH];
    let texW, texH;
    try { [texW, texH] = sube(source, srcW, srcH); } catch (error) {
      return !!gl;                                                 // una fuente sin imagen todavía: el siguiente cuadro
    }
    // la entrada del motor: el recorte del cuadro, nunca más grande que la salida
    const EW = Math.max(16, Math.min(W, Math.round(sw * texW / srcW))), EH = Math.max(16, Math.min(H, Math.round(sh * texH / srcH)));
    gl.bindTexture(gl.TEXTURE_2D, paso.ent);
    if (paso.w !== EW || paso.h !== EH) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, EW, EH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); paso.w = EW; paso.h = EH; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, paso.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, paso.ent, 0);
    gl.viewport(0, 0, EW, EH);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true);
    gl.useProgram(paso.prog); gl.bindVertexArray(paso.vao);
    gl.bindTexture(gl.TEXTURE_2D, paso.src);
    gl.uniform1i(paso.uSrc, 0);
    if (mirror) gl.uniform4f(paso.uCrop, (sx + sw) / srcW, sy / srcH, -sw / srcW, sh / srcH);
    else gl.uniform4f(paso.uCrop, sx / srcW, sy / srcH, sw / srcW, sh / srcH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
    // (la foto pide un lienzo grande: se pinta, se copia y la gráfica vuelve al tamaño del visor)
    const antes = o.path === 'capture' && (canvas.width !== W || canvas.height !== H) && canvas.width > 16 ? [canvas.width, canvas.height] : null;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    motor.dibuja(paso.ent, W, H, ajustesDe(variant, o), null);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(canvas, 0, 0, W, H, 0, 0, OW, OH);
    ctx.restore();
    if (antes && canvas) { canvas.width = antes[0]; canvas.height = antes[1]; }
    stats.frames++; stats.ms = performance.now() - started; stats.size = [OW, OH]; stats.entrada = [EW, EH]; stats.variante = ESTILOS[variant] ? variant : 'GRABADO';
    return true;
  }

  // Soltar la gráfica cuando la cámara deja de usarse.
  function release() {
    if (!gl) return;
    const g = gl, old = canvas, m = motor;
    gl = null; canvas = null; motor = null; paso = null;
    try { m.suelta(); } catch (_) {}
    try { const ext = g.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (_) {}
    if (old) { old.width = 1; old.height = 1; }
  }

  window.renderComic = renderComic;
  Object.assign(base, {
    VARIANTES, FABRICA, renderComic, release,
    estilo: (variante, opciones) => ajustesDe(variante, opciones),
    state: () => ({ gl: !!gl, failed, lost, canvas: canvas ? [canvas.width, canvas.height] : null, ...stats, ms: +stats.ms.toFixed(2) }),
  });
})();
