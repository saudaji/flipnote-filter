// Comparador congelado del diagnóstico v149. La verdad y el render se miden en la misma escena.
(() => {
  const FIT_N = 128, COLOR_FAR = 0.1, SAMPLES = 4096, WEDGES = 12;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) LIN[i] = Math.pow(i / 255, 2.2);
  function labImage(d, n) {
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const lr = LIN[d[i * 4]], lg = LIN[d[i * 4 + 1]], lb = LIN[d[i * 4 + 2]];
      const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
      const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
      const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
      out[i * 3] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
      out[i * 3 + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
      out[i * 3 + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    }
    return out;
  }
  function fft(re, im, n, start, stride) {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const a = start + i * stride, b = start + j * stride;
        let t = re[a]; re[a] = re[b]; re[b] = t;
        t = im[a]; im[a] = im[b]; im[b] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = start + (i + k) * stride, b = start + (i + k + len / 2) * stride;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  function spectrum(lum, n) {
    const re = new Float32Array(n * n), im = new Float32Array(n * n);
    let mean = 0;
    for (let i = 0; i < n * n; i++) mean += lum[i];
    mean /= n * n;
    for (let y = 0; y < n; y++) {
      const wy = 0.5 - 0.5 * Math.cos(2 * Math.PI * (y + 0.5) / n);
      for (let x = 0; x < n; x++) {
        const wx = 0.5 - 0.5 * Math.cos(2 * Math.PI * (x + 0.5) / n);
        re[y * n + x] = (lum[y * n + x] - mean) * wx * wy;
      }
    }
    for (let y = 0; y < n; y++) fft(re, im, n, y * n, 1);
    for (let x = 0; x < n; x++) fft(re, im, n, x, n);
    const pow = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) pow[i] = re[i] * re[i] + im[i] * im[i];
    return pow;
  }
  const DIRS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1], [1, 1, 1], [1, -1, 1], [1, 1, -1], [1, -1, -1]]
    .map(d => { const m = Math.hypot(d[0], d[1], d[2]); return [d[0] / m, d[1] / m, d[2] / m]; });
  const pickCache = new Map();
  function pick(count) {
    if (pickCache.has(count)) return pickCache.get(count);
    const out = new Uint32Array(SAMPLES);
    let seed = 0x2545f491;
    for (let i = 0; i < SAMPLES; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      out[i] = seed % count;
    }
    pickCache.set(count, out);
    return out;
  }
  function features(data, n, flip) {
    const lab = labImage(data, n * n), lum = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) lum[i] = lab[i * 3];
    const idx = pick(n * n), slices = [];
    for (const d of DIRS) {
      const line = new Float32Array(SAMPLES);
      for (let i = 0; i < SAMPLES; i++) { const o = idx[i] * 3; line[i] = lab[o] * d[0] + lab[o + 1] * d[1] + lab[o + 2] * d[2]; }
      slices.push(line.sort());
    }
    const pow = spectrum(lum, n), bands = new Float32Array(10), wedges = new Float32Array(WEDGES);
    for (let v = -n / 2; v < n / 2; v++) for (let u = -n / 2; u < n / 2; u++) {
      const r = Math.hypot(u, v);
      if (r < 1.5 || r >= n / 2) continue;
      const e = pow[((v + n) % n) * n + ((u + n) % n)];
      bands[Math.min(9, (Math.log2(r / 1.5) / Math.log2(n / 3) * 10) | 0)] += e;
      if (r >= 6) { let t = Math.atan2(flip ? -v : v, u); if (t < 0) t += Math.PI; wedges[Math.round(t / (Math.PI / WEDGES)) % WEDGES] += e; }
    }
    let fineE = 0, allE = 0, wedgeE = 0;
    for (let i = 0; i < 10; i++) { allE += bands[i]; if (i >= 6) fineE += bands[i]; }
    for (let i = 0; i < WEDGES; i++) wedgeE += wedges[i];
    if (wedgeE > 0) for (let i = 0; i < WEDGES; i++) wedges[i] /= wedgeE;
    let edge = 0;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) edge += Math.abs(lum[y * n + x + 1] - lum[y * n + x - 1]) + Math.abs(lum[(y + 1) * n + x] - lum[(y - 1) * n + x]);
    return { slices, bands, wedges, edge: edge / (n * n), texture: clamp(((allE > 0 ? fineE / allE : 0) - 0.05) / 0.2, 0, 1) };
  }
  function distance(a, b) {
    let color = 0, spec = 0, turn = 0;
    const tone = (() => { let t = 0; for (let i = 0; i < SAMPLES; i++) t += Math.abs(a.slices[0][i] - b.slices[0][i]); return t / SAMPLES; })();
    for (let d = 0; d < DIRS.length; d++) { let t = 0; const x = a.slices[d], y = b.slices[d]; for (let i = 0; i < SAMPLES; i++) t += Math.abs(x[i] - y[i]); color += t / SAMPLES; }
    color /= DIRS.length;
    let ea = 0, eb = 0;
    for (let i = 0; i < 10; i++) { ea += a.bands[i]; eb += b.bands[i]; }
    const floor = 0.004 * (ea + eb) / 2 + 1e-5;
    for (let i = 0; i < 10; i++) spec += Math.min(2, Math.abs(Math.log10((a.bands[i] + floor) / (b.bands[i] + floor))));
    for (let i = 0; i < WEDGES; i++) turn += Math.abs(a.wedges[i] - b.wedges[i]);
    const edge = Math.abs(a.edge - b.edge) / Math.max(0.02, a.edge, b.edge);
    const c = Math.min(1, color / COLOR_FAR), t = Math.min(1, tone * 4), s = Math.min(1, spec / 20 * 3), o = Math.min(1, turn / 2), e = Math.min(1, edge);
    const k = Math.max(a.texture, b.texture);
    return { color: c, tone: t, spec: s, turn: o, edge: e, texture: k, total: (0.56 - 0.18 * k) * c + (0.2 - 0.08 * k) * t + (0.1 + 0.06 * k) * s + 0.2 * k * o + 0.14 * e };
  }
  // Compara dos lienzos completos (verdadB vs clon(B)) usando la misma fórmula congelada:
  // recorte central 128×128 para textura/espectro/color/tonos/contornos + bloques 16×16 (o 8×8 si pixel) para lugar
  function compareCanvases(truthC, gotC, isPixel) {
    const crop128 = c => {
      const t = document.createElement('canvas'); t.width = t.height = FIT_N;
      const x = t.getContext('2d', { willReadFrequently: true });
      const s = Math.min(c.width, c.height, FIT_N);
      const sx = (c.width - s) >> 1, sy = (c.height - s) >> 1;
      x.imageSmoothingEnabled = false;
      x.drawImage(c, sx, sy, s, s, 0, 0, FIT_N, FIT_N);
      return x.getImageData(0, 0, FIT_N, FIT_N).data;
    };
    const down128 = c => {
      const t = document.createElement('canvas'); t.width = t.height = FIT_N;
      const x = t.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.drawImage(c, 0, 0, FIT_N, FIT_N);
      return x.getImageData(0, 0, FIT_N, FIT_N).data;
    };
    const fa = features(crop128(truthC), FIT_N, false);
    const fb = features(crop128(gotC), FIT_N, false);
    const d = distance(fa, fb);
    const B = isPixel ? 8 : 16, step = FIT_N / B;
    const blocks = data => {
      const lab = labImage(data, FIT_N * FIT_N), out = new Float32Array(B * B * 3);
      for (let by = 0; by < B; by++) for (let bx = 0; bx < B; bx++) {
        let L = 0, a = 0, b = 0;
        for (let y = by * step; y < (by + 1) * step; y++) for (let x = bx * step; x < (bx + 1) * step; x++) {
          const o = (y * FIT_N + x) * 3; L += lab[o]; a += lab[o + 1]; b += lab[o + 2];
        }
        const n = step * step, oi = (by * B + bx) * 3;
        out[oi] = L / n; out[oi + 1] = a / n; out[oi + 2] = b / n;
      }
      return out;
    };
    const ba = blocks(down128(truthC)), bb = blocks(down128(gotC));
    let err = 0;
    for (let i = 0; i < B * B; i++) err += Math.hypot(ba[i * 3] - bb[i * 3], ba[i * 3 + 1] - bb[i * 3 + 1], ba[i * 3 + 2] - bb[i * 3 + 2]);
    const place = Math.min(1, err / (B * B) / 0.2);
    const total = 0.72 * d.total + 0.28 * place;
    const score = Math.round(100 * Math.exp(-1.5 * total));
    return {
      nota: score,
      color: +d.color.toFixed(3),
      tone: +d.tone.toFixed(3),
      spec: +d.spec.toFixed(3),
      turn: +d.turn.toFixed(3),
      edge: +d.edge.toFixed(3),
      place: +place.toFixed(3),
      texture: +d.texture.toFixed(2),
      total: +total.toFixed(3),
    };
  }
  window.__clonFrozen = { features, distance, compareCanvases };
})();
