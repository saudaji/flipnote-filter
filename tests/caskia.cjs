// CASKIA (STD, tinta electrónica y reloj-televisor) y DLPHN en la gráfica (docs/caskia.js). Con escenas fijas y cuadros a
// 33 ms se mide lo que hace cada pantalla de verdad:
//   · STD: un solo tono por celda de la matriz; cada celda oscura proyecta su sombra sobre el
//     reflector, abajo a la derecha (y nada arriba a la izquierda); se oscurece rápido y se aclara
//     despacio (al menos 2,8 veces más lento).
//   · Tinta electrónica: contraste de papel electrónico (≈15:1) sin levantar el negro; se actualiza a pulsos
//     (entre pulso y pulso no cambia nada); cada cambio deja un fantasma que no se va solo; con
//     movimiento llega la limpieza y lo borra; el grano no tiene periodo ni dirección.
//   · Reloj-televisor de 1982: 31 920 puntos rectangulares (0,92:1), diez grises sin trama, la foto con los mismos
//     puntos que el visor, y SOFT suaviza también en Safari.
//   · DLPHN: la imagen no se corre hacia abajo a la derecha, el ruido no hace rayas diagonales, una
//     raya por fila de la pantalla (las mismas en el visor y en la foto) y una fila llena baja de brillo.
// Además: la foto de verdad (el disparador) de la tinta y del reloj sale del mismo estado que el visor, sin
// gráfica pinta el procesador, y DSI (que comparte tablas y lienzos) no cambia.
//   FLIP_URL=http://127.0.0.1:8760 node tests/caskia.cjs            (FLIP_ENGINE=webkit: Safari)
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// Medidas dentro de la página.
const KIT = `(${function () {
  const L = new Float32Array(256); for (let i = 0; i < 256; i++) { const v = i / 255; L[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
  const flat = v => mk(640, 480, x => { x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, 640, 480); });
  const lin = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, y = new Float32Array(c.width * c.height); for (let i = 0, p = 0; p < y.length; i += 4, p++) y[p] = 0.2126 * L[d[i]] + 0.7152 * L[d[i + 1]] + 0.0722 * L[d[i + 2]]; return { y, d, w: c.width, h: c.height }; };
  const mean = (g, x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) { s += g.y[y * g.w + x]; n++; } return s / Math.max(1, n); };
  const view = (src, now) => { _renderCamEngineFrame(src, src.width, src.height, ctxD, false, { path: 'preview', now }); return display; };
  const capture = (src, now, resolution) => { const d = _getFlipRecordDimensions(display, { aspectRatio: _getCurrentAspectId(), resolution }); const c = document.createElement('canvas'); c.width = d.width; c.height = d.height; _renderCamEngineFrame(src, src.width, src.height, c.getContext('2d'), false, { path: 'capture', now, resolution, outW: d.width, outH: d.height }); return c; };
  const select = (f, v) => { FlipKit.select(f, v); if (camVariant !== v) { camVariant = v; _applyCamState(); } };
  const autocorr = (f, w, h, dx, dy) => { let m = 0; for (const v of f) m += v; m /= f.length; let s = 0, z = 0, n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = f[y * w + x] - m; z += a * a; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; s += a * (f[Y * w + X] - m); n++; } return s / n / (z / f.length || 1); };
  // El pico más alto del espectro frente a la mediana de su anillo: un periodo sobresale, el ruido no.
  function ringPeak(f, n) {
    let m = 0; for (const v of f) m += v; m /= f.length;
    const cs = [], sn = []; for (let k = 0; k < n; k++) { cs[k] = Math.cos(2 * Math.PI * k / n); sn[k] = Math.sin(2 * Math.PI * k / n); }
    const r1 = new Float64Array(n * n), i1 = new Float64Array(n * n), P = new Float64Array(n * n);
    for (let y = 0; y < n; y++) for (let k = 0; k < n; k++) { let a = 0, b = 0; for (let x = 0; x < n; x++) { const v = f[y * n + x] - m, t = (k * x) % n; a += v * cs[t]; b -= v * sn[t]; } r1[y * n + k] = a; i1[y * n + k] = b; }
    for (let k = 0; k < n; k++) for (let l = 0; l < n; l++) { let a = 0, b = 0; for (let y = 0; y < n; y++) { const t = (l * y) % n; a += r1[y * n + k] * cs[t] + i1[y * n + k] * sn[t]; b += i1[y * n + k] * cs[t] - r1[y * n + k] * sn[t]; } P[l * n + k] = a * a + b * b; }
    const rad = (k, l) => Math.round(Math.hypot(k > n / 2 ? k - n : k, l > n / 2 ? l - n : l)), ring = new Map();
    for (let l = 0; l < n; l++) for (let k = 0; k < n; k++) { const r = rad(k, l); if (!ring.has(r)) ring.set(r, []); ring.get(r).push(P[l * n + k]); }
    const med = new Map(); for (const [r, a] of ring) { a.sort((x, y) => x - y); med.set(r, a[a.length >> 1] || 1e-12); }
    let peak = 0; for (let l = 0; l < n; l++) for (let k = 0; k < n; k++) { const r = rad(k, l); if (r < 3) continue; peak = Math.max(peak, P[l * n + k] / ((med.get(r - 1) + med.get(r) + (med.get(r + 1) || med.get(r))) / 3)); }
    return peak;
  }
  function period(p, lo, hi) {
    let m = 0; for (const v of p) m += v; m /= p.length; const q = p.map(v => v - m); let z = 0; for (const v of q) z += v * v; const ac = [];
    for (let lag = 0; lag <= hi + 1; lag++) { let s = 0; for (let i = 0; i + lag < q.length; i++) s += q[i] * q[i + lag]; ac[lag] = s / (q.length - lag) * q.length / (z || 1); }
    let best = lo; for (let lag = lo; lag <= hi; lag++) if (ac[lag] > ac[best]) best = lag;
    for (let lag = lo; lag < best; lag++) if (ac[lag] > ac[lag - 1] && ac[lag] >= ac[lag + 1] && ac[lag] >= 0.8 * ac[best]) { best = lag; break; }
    const a = ac[best - 1], b = ac[best], c = ac[best + 1]; return best + Math.max(-0.5, Math.min(0.5, (a - c) / (2 * (a - 2 * b + c) || 1)));
  }
  const hash = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 16777619); } return h >>> 0; };

  function std() {
    select('CASKIA', 'STD');
    let now = 1000;
    const pal = CASKIA_LCD_COLS.map(c => 0.2126 * L[c[0]] + 0.7152 * L[c[1]] + 0.0722 * L[c[2]]);
    const P = FlipKit.paint('portrait', 0, { w: 640, h: 480 });
    for (let i = 0; i < 12; i++) view(P, now += 33);
    const [cols, rows] = flipCaskia.state().cells, img = lin(display), px = img.w / cols, py = img.h / rows;
    let multi = 0, total = 0;
    for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
      let lo = 9, hi = -9;
      for (let y = Math.ceil((r + 0.25) * py); y < Math.floor((r + 0.75) * py); y++) for (let x = Math.ceil((c + 0.25) * px); x < Math.floor((c + 0.75) * px); x++) { const v = Math.log(img.y[y * img.w + x] + 0.004); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      total++; if (hi - lo > 0.6) multi++;   // (más de un escalón de tono: la sombra sola no llega)
    }
    // sombra: cuadrado negro con los bordes en bordes de celda
    const cx0 = Math.round(cols * 0.375), cx1 = Math.round(cols * 0.625), cy0 = Math.round(rows / 3), cy1 = Math.round(rows * 2 / 3), k = 640 / img.w;
    const sq = mk(640, 480, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#000'; x.fillRect(cx0 * px * k, cy0 * py * k, (cx1 - cx0) * px * k, (cy1 - cy0) * py * k); });
    for (let i = 0; i < 40; i++) view(sq, now += 33);
    const s = lin(display), X0 = cx0 * px, X1 = cx1 * px, Y0 = cy0 * py, Y1 = cy1 * py;
    const sh = (a, b) => +(1 - a / b).toFixed(3);
    const shadow = {
      right: sh(mean(s, X1, Y0 + 2 * py, X1 + px, Y1 - 2 * py), mean(s, X1 + 3 * px, Y0 + 2 * py, X1 + 4 * px, Y1 - 2 * py)),
      left: sh(mean(s, X0 - px, Y0 + 2 * py, X0, Y1 - 2 * py), mean(s, X0 - 4 * px, Y0 + 2 * py, X0 - 3 * px, Y1 - 2 * py)),
      below: sh(mean(s, X0 + 2 * px, Y1, X1 - 2 * px, Y1 + py), mean(s, X0 + 2 * px, Y1 + 3 * py, X1 - 2 * px, Y1 + 4 * py)),
      above: sh(mean(s, X0 + 2 * px, Y0 - py, X1 - 2 * px, Y0), mean(s, X0 + 2 * px, Y0 - 4 * py, X1 - 2 * px, Y0 - 3 * py)),
    };
    // respuesta: tono medio (0 claro … 3 oscuro) del centro, de blanco a negro y de vuelta
    const palG = CASKIA_LCD_COLS.map(c => c[1]);
    const band = () => { const c = lin(display); let t = 0, n = 0; for (let y = Math.round(c.h * 0.3); y < c.h * 0.7; y++) for (let x = Math.round(c.w * 0.3); x < c.w * 0.7; x++) { const g = c.d[(y * c.w + x) * 4 + 1]; let b = 0; for (let q = 1; q < 4; q++) if (Math.abs(g - palG[q]) < Math.abs(g - palG[b])) b = q; t += b; n++; } return t / n; };
    for (let i = 0; i < 40; i++) view(flat(255), now += 33);
    const a0 = band(), on = []; for (let i = 0; i < 40; i++) { view(flat(0), now += 33); on.push(band()); }
    const off = []; for (let i = 0; i < 40; i++) { view(flat(255), now += 33); off.push(band()); }
    const t50 = (seq, a, b) => { const mid = (a + b) / 2; for (let i = 0; i < seq.length; i++) if ((a > b) ? seq[i] <= mid : seq[i] >= mid) { const prev = i ? seq[i - 1] : a; return 33 * (i + (mid - prev) / ((seq[i] - prev) || 1e-9)); } return null; };
    const tOn = t50(on, a0, on[39]), tOff = t50(off, on[39], off[39]);
    return { cells: [cols, rows], multiToneCells: +(multi / total).toFixed(3), shadow, tauOn: Math.round(tOn / Math.LN2), tauOff: Math.round(tOff / Math.LN2), ratio: +(tOff / tOn).toFixed(2), range: [+a0.toFixed(2), +on[39].toFixed(2), +off[39].toFixed(2)] };
  }

  function eink() {
    select('CASKIA', 'E-INK');
    let now = 1000;
    const halves = mk(640, 480, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 320, 480); x.fillStyle = '#fff'; x.fillRect(320, 0, 320, 480); });
    for (let i = 0; i < 60; i++) view(halves, now += 33);
    const h = lin(display), black = mean(h, h.w * 0.12, h.h * 0.3, h.w * 0.38, h.h * 0.7), white = mean(h, h.w * 0.62, h.h * 0.3, h.w * 0.88, h.h * 0.7);
    const st = flipCaskia.state();
    const contrast = +(white / black).toFixed(2), blackLift = +((black - st.inkLin) / st.inkLin).toFixed(3);
    // pulsos, con una mano que se mueve
    let prev = null, changed = 0, run = 0, holds = [];
    for (let i = 0; i < 90; i++) {
      view(FlipKit.paint('handWave', i / 30, { w: 640, h: 480 }), now += 33);
      const d = ctxD.getImageData(0, 0, display.width, display.height).data;
      if (prev) { let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] !== prev[k]) n++; if (n > d.length / 4 * 0.001) { changed++; holds.push(run); run = 0; } else run++; }
      prev = d.slice();
    }
    // fantasma: un cuadrado negro que se muda de sitio
    const at = xo => mk(640, 480, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#000'; x.fillRect(xo, 170, 140, 140); });
    const A = at(90), B = at(410);
    const ghostAt = () => { const g = lin(display); return +(1 - mean(g, g.w * 110 / 640, g.h * 190 / 480, g.w * 210 / 640, g.h * 290 / 480) / mean(g, g.w * 255 / 640, g.h * 190 / 480, g.w * 385 / 640, g.h * 290 / 480)).toFixed(3); };
    // (antes, una limpieza para empezar sin resto ni cuenta)
    for (let i = 0; i < 300 && !flipCaskia.state().eink.flash; i++) view(i % 18 < 9 ? A : B, now += 33);
    for (let i = 0; i < 20; i++) view(A, now += 33);
    for (let i = 0; i < 40; i++) view(A, now += 33);
    const trace = []; for (let i = 0; i < 40; i++) { view(B, now += 33); trace.push(ghostAt()); }
    const c0 = flipCaskia.state().eink.cleanups; let cleanAt = null;
    for (let i = 0; i < 360; i++) { view(Math.floor(i / 9) % 2 ? B : A, now += 33); if (flipCaskia.state().eink.flash) { cleanAt = i * 33; break; } }
    let flashFrames = 0; for (let i = 0; i < 45; i++) { view(B, now += 33); if (flipCaskia.state().eink.flash) flashFrames++; }
    const residual = ghostAt(), cleanups = flipCaskia.state().eink.cleanups - c0;
    // con la escena quieta, diez segundos: ni pulsos que cambien nada ni destellos
    const c1 = flipCaskia.state().eink.cleanups; for (let i = 0; i < 300; i++) view(B, now += 33);
    const quietCleanups = flipCaskia.state().eink.cleanups - c1;
    // grano sobre gris liso
    for (let i = 0; i < 20; i++) view(flat(150), now += 33);
    const g = lin(display), n = 96, f = new Float32Array(n * n), x0 = (g.w - n) >> 1, y0 = (g.h - n) >> 1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[y * n + x] = g.y[(y0 + y) * g.w + x0 + x];
    return { contrast, blackLift, framesChanged: changed, meanHold: +(holds.reduce((a, b) => a + b, 0) / Math.max(1, holds.length)).toFixed(1), ghost250: trace[7], ghost1s: trace[37], cleanAt, flashFrames, cleanups, residual, quietCleanups, grainPeak: +ringPeak(f, n).toFixed(1), acH: +autocorr(f, n, n, 1, 0).toFixed(3), acV: +autocorr(f, n, n, 0, 1).toFixed(3) };
  }

  function seiko() {
    select('CASKIA', 'SEIKO');
    let now = 1000;
    const halves = mk(640, 480, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 320, 480); x.fillStyle = '#fff'; x.fillRect(320, 0, 320, 480); });
    for (let i = 0; i < 20; i++) view(halves, now += 33);
    const [cols, rows] = flipCaskia.state().relojGrid, g = lin(display), cw = g.w / cols, ch = g.h / rows;
    const prof = []; for (let x = Math.round(g.w * 0.6); x < g.w * 0.95; x++) { let s = 0; for (let y = Math.round(g.h * 0.3); y < g.h * 0.7; y++) s += g.y[y * g.w + x]; prof.push(s); }
    const pitch = period(prof, 3, 40);
    // diez grises: rampa con negro y blanco a los lados, CONTRAST al máximo
    const keep = caskiaSeikoContrastVal; caskiaSeikoContrastVal = 100;
    const ramp = mk(640, 480, x => { const gr = x.createLinearGradient(64, 0, 576, 0); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff'); x.fillStyle = gr; x.fillRect(0, 0, 640, 480); });
    for (let i = 0; i < 20; i++) view(ramp, now += 33);
    caskiaSeikoContrastVal = keep;
    const r = lin(display), vals = [];
    let vflip = 0, vn = 0;
    for (let cy = Math.ceil(rows * 0.35); cy < rows * 0.65; cy++) for (let cx = 1; cx < cols - 1; cx++) {
      const x = Math.floor((cx + 0.5) * cw), y = Math.floor((cy + 0.5) * ch), y2 = Math.floor((cy + 1.5) * ch);
      const v = r.d[(y * r.w + x) * 4 + 1]; vals.push(v);
      if (cx * cw > r.w * 0.12 && cx * cw < r.w * 0.88) { vn++; if (Math.abs(v - r.d[(y2 * r.w + x) * 4 + 1]) > 3) vflip++; }
    }
    vals.sort((a, b) => a - b);
    const groups = []; for (const v of vals) { const last = groups[groups.length - 1]; if (last && v - last.hi <= 3) { last.hi = v; last.n++; } else groups.push({ hi: v, n: 1 }); }
    const levels = groups.filter(x => x.n >= vals.length * 0.01).length;
    // la foto (al tamaño de MÁXIMA) frente al visor
    const P = FlipKit.paint('portrait', 0, { w: 640, h: 480 });
    for (let i = 0; i < 20; i++) view(P, now += 33);
    const visor = FlipKit.luma(display, null, [64, 48]), photo = capture(P, now += 33, 'max');
    const reuse = flipCaskia.state().reloj.reuse;
    const pg = lin(photo), pp = []; for (let x = Math.round(pg.w * 0.6); x < pg.w * 0.95; x++) { let s = 0; for (let y = Math.round(pg.h * 0.45); y < pg.h * 0.55; y++) s += pg.y[y * pg.w + x]; pp.push(s); }
    const corr = FlipKit.correlation(Float32Array.from(visor), FlipKit.luma(photo, null, [64, 48]));
    // SOFT: el borde entre el negro y el blanco, sin y con suavizado
    const edge = soft => { caskiaSeikoSoftnessVal = soft; for (let i = 0; i < 20; i++) view(halves, now += 33); const e = lin(display), y = Math.round(e.h / 2); let m = 0; for (let x = Math.round(e.w * 0.4); x < e.w * 0.6; x++) m = Math.max(m, Math.abs(e.y[y * e.w + x + 1] - e.y[y * e.w + x])); return m; };
    const keepSoft = caskiaSeikoSoftnessVal, hard = edge(0), soft = edge(100); caskiaSeikoSoftnessVal = keepSoft;
    return { grid: [cols, rows], pixelAspect: +(cw / ch).toFixed(3), pitch: +pitch.toFixed(2), cellsMeasured: +(g.w / pitch).toFixed(1), levels, verticalFlips: +(vflip / vn).toFixed(3), photo: [photo.width, photo.height], reuse, correlation: +corr.toFixed(4), cellsPhoto: +(pg.w / period(pp, 3, 80)).toFixed(1), softGradient: [+hard.toFixed(4), +soft.toFixed(4)] };
  }

  function dlphn(variant) {
    select('DLPHN', variant);
    let now = 1000;
    const unit = display.width / DSI_W;
    view(flat(0), now += 33); const bg = lin(display);
    view(mk(640, 480, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.fillRect(315, 235, 10, 10); }), now += 33);
    const d = lin(display); let sx = 0, sy = 0, s = 0, l = 0, r = 0;
    for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) { const e = Math.max(0, d.y[y * d.w + x] - bg.y[y * d.w + x]); sx += e * (x + 0.5); sy += e * (y + 0.5); s += e; if (x + 0.5 < d.w / 2) l += e; else r += e; }
    view(flat(128), now += 33);
    const g = lin(display), n = 96, f = new Float32Array(n * n), ox = DSI_W / 2 - n / 2, oy = DSI_H / 2 - n / 2;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[y * n + x] = g.y[Math.floor((oy + y + 0.5) * unit) * g.w + Math.floor((ox + x + 0.5) * unit)];
    const rowsPer = c => { const im = lin(c), p = []; for (let y = 0; y < im.h; y++) { let t = 0; for (let x = Math.round(im.w * 0.4); x < im.w * 0.6; x++) t += im.y[y * im.w + x]; p.push(t); } return +(period(p, 1, 40) / im.h * DSI_H).toFixed(3); };
    view(flat(255), now += 33); const linesVisor = rowsPer(display), linesPhoto = rowsPer(capture(flat(255), now += 33, 'high'));
    const bar = w => mk(640, 480, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.fillRect(320 - w * 1.25, 225, w * 2.5, 30); });
    const peak = () => { const im = lin(display); return mean(im, im.w / 2 - 3 * unit, im.h / 2 - 3 * unit, im.w / 2 + 3 * unit, im.h / 2 + 3 * unit); };
    view(bar(10), now += 33); const shortBar = peak();
    view(bar(250), now += 33); const longBar = peak();
    return { shift: [+((sx / s - d.w / 2) / unit).toFixed(3), +((sy / s - d.h / 2) / unit).toFixed(3)], rightOverLeft: +(r / l).toFixed(3), noisePeak: +ringPeak(f, n).toFixed(1), acD2: +autocorr(f, n, n, 2, 2).toFixed(3), linesVisor, linesPhoto, rowDrop: +(1 - longBar / shortBar).toFixed(3) };
  }

  function dsi() {
    const out = []; let now = 1000;
    select('DSI', 'STD');
    for (const s of ['portrait', 'roomLit']) { view(FlipKit.paint(s, 0, { w: 640, h: 480 }), now += 33); out.push(hash(display)); }
    out.push(hash(capture(FlipKit.paint('portrait', 0, { w: 640, h: 480 }), now += 33, 'high')));
    select('DSI', 'LGCY');
    view(FlipKit.paint('portrait', 0, { w: 640, h: 480 }), now += 33); out.push(hash(display));
    return out;
  }
  function warm() {
    let now = 1000;
    for (const [f, v] of [['CASKIA', 'STD'], ['CASKIA', 'E-INK'], ['CASKIA', 'SEIKO'], ['DLPHN', 'STD'], ['DLPHN', 'LGCY']]) { select(f, v); for (let i = 0; i < 6; i++) view(FlipKit.paint('roomLit', 0, { w: 640, h: 480 }), now += 33); capture(FlipKit.paint('portrait', 0, { w: 640, h: 480 }), now += 33, 'high'); }
  }
  window.CK = { std, eink, seiko, dlphn, dsi, warm, view, flat, select };
}})();`;

(async () => {
  const browser = await launch();
  try {
    // (sin tocar el disparador de la portada: con la sesión del Mac bloqueada, WebKit no acepta toques)
    // Las escenas sintéticas se dibujan por la API de CASKIA.
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 }, boot: false });
    await page.waitForSelector('#btnSplashOriginal', { state: 'attached' });
    await page.evaluate(() => document.getElementById('btnSplashOriginal').click());
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    await page.waitForTimeout(500);
    await page.addScriptTag({ content: KIT });
    await page.evaluate(() => FlipKit.hold());

    // ── 0 · DSI antes de pintar CASKIA y DLPHN ──
    const dsiCold = await page.evaluate(() => CK.dsi());

    // ── 1 · STD: lo pinta el procesador, como siempre (en la gráfica perdía definición en las sombras) ──
    const std = await page.evaluate(() => {
      const P = FlipKit.paint('portrait', 0, { w: 640, h: 480 });
      const huella = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 16777619); } return h >>> 0; };
      const pinta = off => { flipCaskia.off = off; CK.select('CASKIA', 'STD'); let now = 9000, c; for (let i = 0; i < 6; i++) c = CK.view(P, now += 33); return huella(c); };
      const sin = pinta(true), con = pinta(false);
      flipCaskia.off = false;
      // (la gráfica sí pinta las demás: una vuelta de tinta electrónica la arranca)
      CK.select('CASKIA', 'E-INK'); CK.view(P, 1);
      return { igual: sin === con, grafica: flipCaskia.state().ready };
    });
    assert.equal(std.igual, true, 'CASKIA STD sale idéntica con el motor de la gráfica cargado o sin él: la pinta el procesador');
    assert.equal(std.grafica, true, 'las demás (tinta electrónica, reloj, DLPHN) se pintan en la gráfica');
    step('STD: la pinta el procesador, punto por punto como antes', std);

    // ── 2 · Tinta electrónica ──
    const eink = await page.evaluate(() => CK.eink());
    assert.ok(eink.contrast >= 13.5 && eink.contrast <= 15.5, 'contraste de papel electrónico: ' + eink.contrast);
    assert.ok(eink.blackLift <= 0.01, 'el grano no levanta el negro: ' + eink.blackLift);
    assert.ok(eink.framesChanged <= 18 && eink.meanHold >= 4, 'a pulsos: entre pulso y pulso no cambia nada: ' + JSON.stringify(eink));
    assert.ok(eink.ghost250 > 0.02 && Math.abs(eink.ghost1s - eink.ghost250) < 0.01, 'el fantasma queda y no se va solo: ' + JSON.stringify(eink));
    assert.ok(eink.cleanAt !== null && eink.cleanAt <= 8000 && eink.flashFrames >= 3 && eink.cleanups === 1, 'con movimiento llega la limpieza: ' + JSON.stringify(eink));
    assert.ok(Math.abs(eink.residual) < 0.01, 'y tras ella no queda fantasma: ' + eink.residual);
    assert.equal(eink.quietCleanups, 0, 'con la escena quieta no hay destellos');
    assert.ok(eink.grainPeak < 25 && Math.abs(eink.acH - eink.acV) < 0.05, 'el grano no tiene periodo ni dirección: ' + JSON.stringify(eink));
    step('tinta electrónica: 15:1, a pulsos, fantasma, limpieza y grano de cápsula', eink);

    // ── 3 · Reloj-televisor ──
    const seiko = await page.evaluate(() => CK.seiko());
    const want = await page.evaluate(() => { const a = DSI_W / DSI_H, c = Math.round(Math.sqrt(31920 * a / ((16.8 / 152) / (25.2 / 210)))); return [c, Math.round(31920 / c)]; });
    assert.deepEqual(seiko.grid, want, 'la matriz: 31 920 puntos de 0,92:1 al formato del visor');
    assert.ok(Math.abs(seiko.pixelAspect - 0.921) < 0.01, 'puntos rectangulares: ' + seiko.pixelAspect);
    assert.ok(Math.abs(seiko.cellsMeasured - want[0]) < want[0] * 0.04, 'la rejilla se ve con ese paso: ' + JSON.stringify(seiko));
    assert.equal(seiko.levels, 10, 'diez grises: ' + JSON.stringify(seiko));
    assert.ok(seiko.verticalFlips < 0.03, 'sin trama digital: ' + seiko.verticalFlips);
    assert.ok(seiko.reuse && seiko.correlation > 0.98 && Math.abs(seiko.cellsPhoto - want[0]) < want[0] * 0.04, 'la foto grande sale como el visor, con los mismos puntos: ' + JSON.stringify(seiko));
    assert.ok(seiko.softGradient[1] < seiko.softGradient[0] * 0.75, 'SOFT suaviza el borde: ' + JSON.stringify(seiko.softGradient));
    step('reloj-televisor: su matriz, diez grises sin trama, la foto como el visor y SOFT', seiko);

    // ── 4 · DLPHN ──
    for (const v of ['STD', 'LGCY']) {
      const d = await page.evaluate(v => CK.dlphn(v), v);
      assert.ok(Math.abs(d.shift[0]) < 0.01 && Math.abs(d.shift[1]) < 0.01 && Math.abs(d.rightOverLeft - 1) < 0.01, v + ': la imagen no se corre: ' + JSON.stringify(d));
      assert.ok(d.noisePeak < 25 && Math.abs(d.acD2) < 0.05, v + ': el ruido no hace rayas: ' + JSON.stringify(d));
      assert.ok(Math.abs(d.linesVisor - 1) < 0.02 && Math.abs(d.linesPhoto - 1) < 0.02, v + ': una raya por fila, en el visor y en la foto: ' + JSON.stringify(d));
      assert.ok(d.rowDrop >= 0.05 && d.rowDrop <= 0.10, v + ': una fila llena baja de brillo: ' + d.rowDrop);
      step('DLPHN ' + v + ': simétrica, sin rayas, filas al paso de la pantalla y caída por fila', d);
    }

    // ── 5 · En vertical (9:16): las mismas matrices al formato, y la foto con el estado del visor ──
    const tall = await page.evaluate(() => {
      applyCamAspect(9, 16); FlipKit.hold();
      const out = {}; let now = 50000;
      for (const [f, v, k] of [['CASKIA', 'E-INK', 'eink'], ['CASKIA', 'SEIKO', 'reloj'], ['DLPHN', 'STD', 'dlp']]) {
        CK.select(f, v); for (let i = 0; i < 8; i++) CK.view(FlipKit.paint('roomLit', 0, { w: 720, h: 1280 }), now += 33);
        const st = flipCaskia.state(), grid = k === 'dlp' ? [st.dlp.cols, st.dlp.rows] : [st[k].cols, st[k].rows];
        const d = _getFlipRecordDimensions(display, { aspectRatio: _getCurrentAspectId(), resolution: 'high' }), c = document.createElement('canvas'); c.width = d.width; c.height = d.height;
        _renderCamEngineFrame(FlipKit.paint('roomLit', 0, { w: 720, h: 1280 }), 720, 1280, c.getContext('2d'), false, { path: 'capture', now, resolution: 'high', outW: d.width, outH: d.height });
        const cap = flipCaskia.state(); out[f + ' ' + v] = { visor: [display.width, display.height], grid, photo: [c.width, c.height], reuse: k === 'dlp' ? null : cap.capture.reuse, photoGrid: k === 'dlp' ? [cap.dlp.cols, cap.dlp.rows] : [cap.capture.cols, cap.capture.rows] };
      }
      applyCamAspect(4, 3); FlipKit.hold();
      return out;
    });
    const tallReloj = await page.evaluate(() => { const a = 256 / Math.max(64, Math.min(512, (Math.round(256 * 16 / 9) & ~1))), c = Math.round(Math.sqrt(31920 * a / ((16.8 / 152) / (25.2 / 210)))); return [c, Math.round(31920 / c)]; });
    assert.deepEqual(tall['CASKIA SEIKO'].grid, tallReloj, 'reloj en vertical: ' + JSON.stringify(tall));
    for (const [k, t] of Object.entries(tall)) {
      assert.deepEqual(t.photoGrid, t.grid, k + ': la foto lleva la misma matriz que el visor: ' + JSON.stringify(t));
      if (t.reuse !== null) assert.equal(t.reuse, true, k + ': y el mismo estado: ' + JSON.stringify(t));
    }
    step('en vertical, cada pantalla con su matriz y la foto con la del visor', tall);

    // ── 6 · La foto de verdad (el disparador) sale del estado del visor, a su tamaño ──
    for (const v of ['E-INK', 'SEIKO']) {
      // (el visor vuelve a andar solo, con la cámara de escena: como en la app)
      await page.evaluate(v => { CK.select('CASKIA', v); cameraRunning = true; scheduleFrame(cameraLoop); }, v);
      await page.waitForTimeout(1200);
      const visor = await page.evaluate(() => Array.from(FlipKit.luma(display, null, [64, 48])));
      const shot = await page.evaluate(async () => { const b = await cameraPhoto(); const bm = await createImageBitmap(b); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); return { size: [c.width, c.height], luma: Array.from(FlipKit.luma(c, null, [64, 48])), last: flipCaskia.state().capture, gl: flipCaskia.drawsCapture() }; });
      const corr = await page.evaluate(([a, b]) => FlipKit.correlation(Float32Array.from(a), Float32Array.from(b)), [visor, shot.luma]);
      assert.ok(shot.gl && shot.last.kind === (v === 'SEIKO' ? 'reloj' : 'eink') && shot.last.reuse && !shot.last.motion && shot.last.w === shot.size[0] && shot.last.h === shot.size[1], v + ': la foto se pinta a su tamaño desde el estado del visor: ' + JSON.stringify({ ...shot, luma: undefined }));
      assert.ok(corr > 0.9, v + ': la foto coincide con el visor: ' + corr);
      step((v === 'SEIKO' ? 'reloj-televisor' : 'tinta electrónica') + ': la foto del disparador sale como el visor', { tamaño: shot.size, coincidencia: +corr.toFixed(3) });
    }
    await page.evaluate(() => FlipKit.hold());

    // ── 7 · Sin gráfica pinta el procesador; DSI no cambia ──
    const cpu = await page.evaluate(() => {
      flipCaskia.off = true; const before = flipCaskia.state().frames, out = {}; let now = 90000;
      for (const [f, v] of [['CASKIA', 'STD'], ['CASKIA', 'E-INK'], ['CASKIA', 'SEIKO'], ['DLPHN', 'STD']]) {
        CK.select(f, v); ctxD.fillStyle = '#f0f'; ctxD.fillRect(0, 0, display.width, display.height);
        for (let i = 0; i < 4; i++) CK.view(FlipKit.paint('roomLit', 0, { w: 640, h: 480 }), now += 33);
        const d = ctxD.getImageData(display.width >> 1, display.height >> 1, 1, 1).data; out[f + ' ' + v] = !(d[0] > 240 && d[1] < 20 && d[2] > 240);
      }
      out.gl = flipCaskia.state().frames - before; flipCaskia.off = false; return out;
    });
    assert.deepEqual(cpu, { 'CASKIA STD': true, 'CASKIA E-INK': true, 'CASKIA SEIKO': true, 'DLPHN STD': true, gl: 0 }, 'sin gráfica pinta el procesador: ' + JSON.stringify(cpu));
    await page.evaluate(() => CK.warm());
    const dsiWarm = await page.evaluate(() => CK.dsi());
    assert.deepEqual(dsiWarm, dsiCold, 'DSI sale igual antes y después de pintar CASKIA y DLPHN');
    step('sin gráfica, el procesador; DSI, idéntico punto por punto', { dsi: dsiWarm.map(h => h.toString(16)) });

    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('CASKIA PASS · ' + ENGINE);
  } finally { await browser.close(); }
})().catch(error => { console.error('CASKIA FAIL\n', error); process.exit(1); });
