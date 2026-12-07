// FLIP · Herramienta de auditoría y prototipo de grano — métricas físicas y espectrales.
// Módulo puro (navegador y Node), sin dependencias externas.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.GranoMetricas = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BANDAS = [[2, 3], [3, 4], [4, 6], [6, 8], [8, 12], [12, 16], [16, 24], [24, 32]];
  const BANDAS_CUADRO = [[32, 64], [64, 128], [128, 256], [256, 512], [512, 1024]];
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function rgbToOklab(r8, g8, b8, out, o) {
    const r = LIN[r8], g = LIN[g8], b = LIN[b8];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.0883024619 * 0 + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[o] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    out[o + 1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    out[o + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  }

  function fft1d(re, im, n, off, step, inv) {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const a = off + i * step, b = off + j * step;
        let t = re[a]; re[a] = re[b]; re[b] = t;
        t = im[a]; im[a] = im[b]; im[b] = t;
      }
    }
    const dir = inv ? 2 * Math.PI : -2 * Math.PI;
    for (let len = 2; len <= n; len <<= 1) {
      const ang = dir / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = off + (i + k) * step, b = off + (i + k + len / 2) * step;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inv) {
      for (let i = 0; i < n; i++) {
        re[off + i * step] /= n;
        im[off + i * step] /= n;
      }
    }
  }

  function fft2d(re, im, n, inv) {
    for (let y = 0; y < n; y++) fft1d(re, im, n, y * n, 1, inv);
    for (let x = 0; x < n; x++) fft1d(re, im, n, x, n, inv);
  }

  // Extrae un parche n×n desde RGBA (width × height) en (x0, y0).
  function extraerParche(rgba, width, height, x0, y0, n) {
    const nn = n * n;
    const R = new Float64Array(nn), G = new Float64Array(nn), B = new Float64Array(nn);
    const Y = new Float64Array(nn), L = new Float64Array(nn), A = new Float64Array(nn), Bb = new Float64Array(nn);
    const tmp = new Float64Array(3);
    for (let y = 0; y < n; y++) {
      const sy = Math.min(height - 1, Math.max(0, y0 + y));
      for (let x = 0; x < n; x++) {
        const sx = Math.min(width - 1, Math.max(0, x0 + x));
        const p = (sy * width + sx) * 4, i = y * n + x;
        const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
        R[i] = r / 255; G[i] = g / 255; B[i] = b / 255;
        Y[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        rgbToOklab(r, g, b, tmp, 0);
        L[i] = tmp[0]; A[i] = tmp[1]; Bb[i] = tmp[2];
      }
    }
    return { R, G, B, Y, L, A, Bb, n };
  }

  // Residuo pasa-altas de 8 vecinos en un plano n×n.
  function residuo8(v, n) {
    const out = new Float64Array((n - 2) * (n - 2));
    let k = 0;
    for (let y = 1; y < n - 1; y++) {
      for (let x = 1; x < n - 1; x++) {
        const i = y * n + x;
        out[k++] = v[i] - (v[i - 1] + v[i + 1] + v[i - n] + v[i + n] +
          v[i - n - 1] + v[i - n + 1] + v[i + n - 1] + v[i + n + 1]) / 8;
      }
    }
    return out;
  }

  // Estadísticas de forma sobre un residuo: RMS (×1000), MAD-sigma (×1000), pico (RMS/MAD), curtosis, sesgo.
  function formaResiduo(r) {
    const mLen = r.length;
    let m = 0;
    for (let i = 0; i < mLen; i++) m += r[i];
    m /= mLen;
    let s2 = 0, s3 = 0, s4 = 0;
    const ab = new Float64Array(mLen);
    for (let i = 0; i < mLen; i++) {
      const q = r[i] - m, q2 = q * q;
      s2 += q2; s3 += q2 * q; s4 += q2 * q2;
      ab[i] = Math.abs(q);
    }
    s2 /= mLen; s3 /= mLen; s4 /= mLen;
    ab.sort();
    const sd = Math.sqrt(s2);
    const mad = 1.4826 * ab[mLen >> 1];
    return {
      rms: +(1000 * sd).toFixed(2),
      mad: +(1000 * mad).toFixed(2),
      pico: mad > 1e-9 ? +(sd / mad).toFixed(2) : 0,
      curt: s2 > 1e-12 ? +(s4 / (s2 * s2)).toFixed(2) : 0,
      sesgo: s2 > 1e-12 ? +(s3 / Math.pow(s2, 1.5)).toFixed(2) : 0,
    };
  }

  function corrPearson(a, b) {
    const n = a.length;
    let ma = 0, mb = 0;
    for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    let sab = 0, sa = 0, sb = 0;
    for (let i = 0; i < n; i++) {
      const da = a[i] - ma, db = b[i] - mb;
      sab += da * db; sa += da * da; sb += db * db;
    }
    const den = Math.sqrt(sa * sb);
    return den > 1e-12 ? sab / den : 1;
  }

  // Potencia radial (Wiener NPS), isotropía, picos periódicos y autocorrelación.
  function analizarEspectro(v, n, frameWidth) {
    const nn = n * n;
    let mean = 0;
    for (let i = 0; i < nn; i++) mean += v[i];
    mean /= nn;
    const re = new Float64Array(nn), im = new Float64Array(nn);
    const hann = i => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
    for (let y = 0; y < n; y++) {
      const wy = hann(y);
      for (let x = 0; x < n; x++) {
        re[y * n + x] = (v[y * n + x] - mean) * wy * hann(x);
      }
    }
    fft2d(re, im, n, false);

    const ePx = BANDAS.map(() => 0);
    const eCuadro = BANDAS_CUADRO.map(() => 0);
    const W = frameWidth || n;
    let axialSum = 0, axialCnt = 0, diagSum = 0, diagCnt = 0;
    let numPer = 0, denPer = 0; // centroide espectral en ciclos/px para f en [n/16, n/2]
    const pow2d = new Float64Array(nn);
    const maxR = Math.floor(n * 0.48);
    const radialBuckets = Array.from({ length: maxR + 1 }, () => []);

    for (let y = 0; y < n; y++) {
      const fy = y < n / 2 ? y : y - n;
      for (let x = 0; x < n; x++) {
        const fx = x < n / 2 ? x : x - n;
        const f = Math.hypot(fx, fy);
        const idx = y * n + x;
        const p = re[idx] * re[idx] + im[idx] * im[idx];
        pow2d[idx] = p;
        if (f < 1) continue;
        const per = n / f;
        for (let b = 0; b < BANDAS.length; b++) {
          if (per >= BANDAS[b][0] && per < BANDAS[b][1]) ePx[b] += p;
        }
        const fFrame = f * (W / n);
        for (let b = 0; b < BANDAS_CUADRO.length; b++) {
          if (fFrame >= BANDAS_CUADRO[b][0] && fFrame < BANDAS_CUADRO[b][1]) eCuadro[b] += p;
        }
        if (per >= 2 && per <= 16) {
          numPer += p * (f / n);
          denPer += p;
        }
        const ri = Math.round(f);
        if (ri >= 10 && ri <= maxR) {
          radialBuckets[ri].push(p);
          const ang = Math.abs(Math.atan2(Math.abs(fy), Math.abs(fx))); // 0..pi/2
          if (ang < 0.175 || ang > Math.PI / 2 - 0.175) { axialSum += p; axialCnt++; }
          else if (Math.abs(ang - Math.PI / 4) < 0.175) { diagSum += p; diagCnt++; }
        }
      }
    }

    const norm = nn * nn * 0.140625; // Hann 2D: mean(w^2)^2 = 0.375^2
    const espPx = ePx.map(p => +(1000 * Math.sqrt(p / norm)).toFixed(2));
    const espCuadro = eCuadro.map(p => +(1000 * Math.sqrt(p / norm)).toFixed(2));
    const totalGrainRms = +(1000 * Math.sqrt(denPer / norm)).toFixed(2);
    const fCentroide = denPer > 0 ? numPer / denPer : 0; // ciclos/px
    const periodoEffPx = fCentroide > 0 ? +(1 / fCentroide).toFixed(2) : 0;
    const periodoFracPermil = periodoEffPx > 0 ? +(1000 * periodoEffPx / W).toFixed(3) : 0;

    // Anisotropía axial vs diagonal y picos periódicos normalizados por anillo radial
    const aniso = (axialCnt && diagCnt && diagSum > 0)
      ? +((axialSum / axialCnt) / (diagSum / diagCnt)).toFixed(2) : 1;
    const ringMed = new Float64Array(maxR + 1);
    for (let r = 10; r <= maxR; r++) {
      const a = radialBuckets[r];
      if (a.length >= 8) { a.sort((x, y) => x - y); ringMed[r] = a[a.length >> 1]; }
    }
    let picoPeriodico = 0, picoAt = [0, 0];
    for (let y = 0; y < n; y++) {
      const fy = y < n / 2 ? y : y - n;
      for (let x = 0; x < n; x++) {
        const fx = x < n / 2 ? x : x - n;
        const ri = Math.round(Math.hypot(fx, fy));
        if (ri < 10 || ri > maxR || ringMed[ri] <= 1e-12) continue;
        const ratio = pow2d[y * n + x] / ringMed[ri];
        if (ratio > picoPeriodico) { picoPeriodico = ratio; picoAt = [fx, fy]; }
      }
    }
    picoPeriodico = +picoPeriodico.toFixed(1);

    // Autocorrelación 2D (sobre residuo sin bajas frecuencias: f >= 8) para detectar mosaicos/rejilla
    const acRe = new Float64Array(nn), acIm = new Float64Array(nn);
    for (let y = 0; y < n; y++) {
      const fy = y < n / 2 ? y : y - n;
      for (let x = 0; x < n; x++) {
        const fx = x < n / 2 ? x : x - n;
        const f = Math.hypot(fx, fy);
        acRe[y * n + x] = f >= 8 ? pow2d[y * n + x] : 0;
      }
    }
    fft2d(acRe, acIm, n, true);
    const ac0 = acRe[0] || 1e-12;
    let acMax = 0, acMaxAt = [0, 0];
    const maxLag = Math.min(64, n >> 1);
    for (let dy = -maxLag; dy <= maxLag; dy++) {
      for (let dx = -maxLag; dx <= maxLag; dx++) {
        if (Math.hypot(dx, dy) < 6) continue;
        const ix = ((dy + n) % n) * n + ((dx + n) % n);
        const val = Math.abs(acRe[ix] / ac0);
        if (val > acMax) { acMax = val; acMaxAt = [dx, dy]; }
      }
    }

    return {
      espPx,
      espCuadro,
      totalGrainRms,
      periodoEffPx,
      periodoFracPermil,
      aniso,
      picoPeriodico,
      picoAt,
      acMax: +acMax.toFixed(3),
      acMaxAt,
    };
  }

  // Encuentra el recorte n×n más liso (menor rango macro) con luma media en [0.22, 0.82].
  function zonaLisa(rgba, width, height, n = 256) {
    if (width <= n || height <= n) {
      return { x: Math.max(0, (width - n) >> 1), y: Math.max(0, (height - n) >> 1), r: 0, mean: 0.5 };
    }
    const step = 16;
    const sw = Math.floor(width / step), sh = Math.floor(height / step);
    const grid = new Float64Array(sw * sh);
    for (let gy = 0; gy < sh; gy++) {
      for (let gx = 0; gx < sw; gx++) {
        let s = 0, cnt = 0;
        for (let y = gy * step; y < (gy + 1) * step; y += 2) {
          for (let x = gx * step; x < (gx + 1) * step; x += 2) {
            const p = (y * width + x) * 4;
            s += (rgba[p] + rgba[p + 1] + rgba[p + 2]) / 765;
            cnt++;
          }
        }
        grid[gy * sw + gx] = s / Math.max(1, cnt);
      }
    }
    const cells = Math.max(1, Math.floor(n / step));
    let best = null;
    for (let y0 = 0; y0 + cells <= sh; y0 += 2) {
      for (let x0 = 0; x0 + cells <= sw; x0 += 2) {
        let mn = 1e9, mx = -1e9, sm = 0;
        for (let y = 0; y < cells; y++) {
          for (let x = 0; x < cells; x++) {
            const v = grid[(y0 + y) * sw + (x0 + x)];
            if (v < mn) mn = v;
            if (v > mx) mx = v;
            sm += v;
          }
        }
        const mean = sm / (cells * cells);
        if (mean < 0.22 || mean > 0.82) continue;
        if (!best || mx - mn < best.r) best = { r: +(mx - mn).toFixed(3), x: x0 * step, y: y0 * step, mean: +mean.toFixed(2) };
      }
    }
    return best || { x: (width - n) >> 1, y: (height - n) >> 1, r: -1, mean: 0.5 };
  }

  // Medición completa de un parche n×n (por defecto 256×256).
  function medirParche(rgba, width, height, x0, y0, n = 256, frameWidth = width) {
    const p = extraerParche(rgba, width, height, x0, y0, n);
    const rY = residuo8(p.Y, n);
    const rR = residuo8(p.R, n), rG = residuo8(p.G, n), rB = residuo8(p.B, n);
    const rL = residuo8(p.L, n), rA = residuo8(p.A, n), rBb = residuo8(p.Bb, n);

    const forma = formaResiduo(rY);
    const esp = analizarEspectro(p.Y, n, frameWidth);

    const rRG = +corrPearson(rR, rG).toFixed(2);
    const rGB = +corrPearson(rG, rB).toFixed(2);
    const rRB = +corrPearson(rR, rB).toFixed(2);
    const rRGB = +((rRG + rGB + rRB) / 3).toFixed(2);

    const rmsL = formaResiduo(rL).rms;
    const rmsA = formaResiduo(rA).rms;
    const rmsB = formaResiduo(rBb).rms;
    const cromaPct = rmsL > 1e-6 ? +(100 * Math.hypot(rmsA, rmsB) / rmsL).toFixed(1) : 0;
    const cromaRG = rmsL > 1e-6 ? +(100 * rmsA / rmsL).toFixed(1) : 0;
    const cromaBY = rmsL > 1e-6 ? +(100 * rmsB / rmsL).toFixed(1) : 0;

    // Color en escala 2 px (2x2 promediado): inmune al submuestreo de croma 4:2:0 en JPEG
    const h2 = n >> 1;
    const down2 = src => {
      const dst = new Float64Array(h2 * h2);
      for (let y = 0; y < h2; y++) for (let x = 0; x < h2; x++) {
        dst[y * h2 + x] = 0.25 * (src[2 * y * n + 2 * x] + src[2 * y * n + 2 * x + 1] +
          src[(2 * y + 1) * n + 2 * x] + src[(2 * y + 1) * n + 2 * x + 1]);
      }
      return dst;
    };
    const rR2 = residuo8(down2(p.R), h2), rG2 = residuo8(down2(p.G), h2), rB2 = residuo8(down2(p.B), h2);
    const rL2 = residuo8(down2(p.L), h2), rA2 = residuo8(down2(p.A), h2), rBb2 = residuo8(down2(p.Bb), h2);
    const rRGB2 = +((corrPearson(rR2, rG2) + corrPearson(rG2, rB2) + corrPearson(rR2, rB2)) / 3).toFixed(2);
    const rmsL2 = formaResiduo(rL2).rms;
    const croma2Pct = rmsL2 > 1e-6 ? +(100 * Math.hypot(formaResiduo(rA2).rms, formaResiduo(rBb2).rms) / rmsL2).toFixed(1) : 0;

    // Luma media del parche
    let lumaMean = 0;
    for (let i = 0; i < p.Y.length; i++) lumaMean += p.Y[i];
    lumaMean /= p.Y.length;

    return {
      lumaMean: +lumaMean.toFixed(3),
      forma,
      esp,
      color: { rRG, rGB, rRB, rRGB, cromaPct, cromaRG, cromaBY, rRGB2, croma2Pct },
    };
  }

  // ── Detectores de trampas para CLON (Punto 4) ─────────────────────────────────────────────────
  // Analiza una imagen RGBA completa y devuelve diagnósticos de:
  //   1. Bloques JPEG 8×8 (salto en fronteras múltiplo de 8 vs interior)
  //   2. Reescalado / baja resolución nativa (frecuencia de corte espectral)
  //   3. Foto de pantalla / muaré (picos espectrales estrechos + desfase RGB)
  //   4. Desenfoque / curvatura (caída del residuo al restar plano cuadrático en 4 escalas)
  function diagnosticarTrampas(rgba, width, height) {
    const n = Math.min(256, Math.floor(Math.min(width, height) / 16) * 16);
    const x0 = Math.max(0, (width - n) >> 1), y0 = Math.max(0, (height - n) >> 1);
    const p = extraerParche(rgba, width, height, x0, y0, n);
    const Y = p.Y;

    // 1. Prueba JPEG 8×8: razón de salto medio en fronteras x%8==0 (y%8==0) contra interior
    let bndSum = 0, bndCnt = 0, intSum = 0, intCnt = 0;
    for (let y = 1; y < n - 1; y++) {
      for (let x = 1; x < n - 1; x++) {
        const dx = Math.abs(Y[y * n + x] - Y[y * n + x - 1]);
        const dy = Math.abs(Y[y * n + x] - Y[(y - 1) * n + x]);
        if (dx < 0.08) {
          if ((x0 + x) % 8 === 0) { bndSum += dx; bndCnt++; }
          else { intSum += dx; intCnt++; }
        }
        if (dy < 0.08) {
          if ((y0 + y) % 8 === 0) { bndSum += dy; bndCnt++; }
          else { intSum += dy; intCnt++; }
        }
      }
    }
    const jpegRatio = (bndCnt > 32 && intCnt > 32 && intSum > 0)
      ? +((bndSum / bndCnt) / (intSum / intCnt)).toFixed(3) : 1;

    // 2. Espectro por octavas para detectar corte de reescalado y picos de muaré
    const esp = analizarEspectro(Y, n, width);
    // Caída de alta frecuencia (2-3 px) respecto a medias (4-8 px): en reescalado x2+, 2-3 px cae en picada
    const hf = esp.espPx[0];
    const mf = Math.max(esp.espPx[2], esp.espPx[3], 1e-6);
    const hfDrop = +(hf / mf).toFixed(2); // < 0.45 delata reescalado / filtro pasabajas fuerte

    // 3. Curvatura por desenfoque vs grano real en escala gruesa (k=2 y k=3):
    // En la escala 4× reducida (n/4), compara el residuo lineal (Laplaciano 8 vecinos) contra el
    // residuo cuadrático (biharmónico / diferencia de 2o orden): una curva suave de desenfoque tiene
    // Laplaciano grande pero biharmónico diminuto; un grano real conserva energía en el biharmónico.
    const downsample = (src, m) => {
      const h = m >> 1, dst = new Float64Array(h * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
        dst[y * h + x] = 0.25 * (src[2 * y * m + 2 * x] + src[2 * y * m + 2 * x + 1] +
          src[(2 * y + 1) * m + 2 * x] + src[(2 * y + 1) * m + 2 * x + 1]);
      }
      return dst;
    };
    const y2 = downsample(Y, n), y4 = downsample(y2, n >> 1), y8 = downsample(y4, n >> 2);
    const m8 = n >> 3;
    const lap8 = [], bih8 = [];
    for (let y = 2; y < m8 - 2; y++) {
      for (let x = 2; x < m8 - 2; x++) {
        const i = y * m8 + x;
        const g1 = Math.abs(y8[i + 1] - y8[i - 1]) + Math.abs(y8[i + m8] - y8[i - m8]);
        if (g1 > 0.08) continue;
        const l = y8[i] - 0.25 * (y8[i - 1] + y8[i + 1] + y8[i - m8] + y8[i + m8]);
        // Diferencia de 4o orden (inmune a rampas y parábolas de desenfoque): [1, -4, 6, -4, 1]/6
        const bx = (y8[i - 2] - 4 * y8[i - 1] + 6 * y8[i] - 4 * y8[i + 1] + y8[i + 2]) / 6;
        const by = (y8[i - 2 * m8] - 4 * y8[i - m8] + 6 * y8[i] - 4 * y8[i + m8] + y8[i + 2 * m8]) / 6;
        lap8.push(Math.abs(l));
        bih8.push(Math.abs(0.5 * (bx + by)));
      }
    }
    lap8.sort((a, b) => a - b); bih8.sort((a, b) => a - b);
    const lap8Med = lap8.length > 16 ? 1.4826 * lap8[lap8.length >> 1] : 0;
    const bih8Med = bih8.length > 16 ? 1.4826 * bih8[bih8.length >> 1] : 0;
    const curvRatio = lap8Med > 1e-6 ? +(bih8Med / lap8Med).toFixed(2) : 1;

    // 4. Foto de pantalla: segunda diferencia (inmune a degradados suaves) de (R-B) horizontal vs vertical
    let hRB = 0, vRB = 0, cntSub = 0;
    for (let y = 1; y < n - 1; y++) {
      for (let x = 1; x < n - 1; x++) {
        const i = y * n + x;
        const c0 = p.R[i] - p.B[i];
        const dxh = Math.abs(2 * c0 - (p.R[i - 1] - p.B[i - 1]) - (p.R[i + 1] - p.B[i + 1]));
        const dyv = Math.abs(2 * c0 - (p.R[i - n] - p.B[i - n]) - (p.R[i + n] - p.B[i + n]));
        if (dxh < 0.15 && dyv < 0.15) { hRB += dxh; vRB += dyv; cntSub++; }
      }
    }
    const subpixelAniso = cntSub > 100 && vRB > 1e-6 ? +(hRB / vRB).toFixed(2) : 1;

    return {
      jpegRatio,
      esJpegBloques: jpegRatio > 1.12,
      hfDrop,
      esReescalada: hfDrop < 0.45,
      picoPeriodico: esp.picoPeriodico,
      subpixelAniso,
      esPantallaMoire: esp.picoPeriodico > 30 || Math.abs(subpixelAniso - 1) > 0.25,
      curvRatio,
      esCurvaturaDesenfoque: lap8Med > 0.008 && curvRatio < 0.72,
      aniso: esp.aniso,
    };
  }

  return {
    BANDAS,
    BANDAS_CUADRO,
    extraerParche,
    residuo8,
    formaResiduo,
    analizarEspectro,
    zonaLisa,
    medirParche,
    diagnosticarTrampas,
  };
});
