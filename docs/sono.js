// FLIP · SONO y WMP en la gráfica (WebGL 2), y el oído de los dos.
//
//   · OÍDO. El analizador da 1024 franjas de igual ancho (23,4 Hz a 48 kHz): repartidas así, los
//     graves de 20 a 250 Hz caben en 11 de las 256 barras de FIRE. bands() las reparte como el oído,
//     en bandas de ancho logarítmico de 30 Hz a 16 kHz (cada octava, el mismo ancho). Donde la banda
//     es más estrecha que una franja (bajo ~900 Hz con 256 bandas) se interpola la curva del espectro
//     (en dB, cúbica) en su centro; donde abarca varias franjas, se toma la más alta. Un tono puro
//     marca su altura real en cualquier banda.
//   · X-Y. analytic() saca la señal y su copia girada 90° (transformada de Hilbert con la FFT de los
//     2048 puntos): un tono dibuja un círculo, dos tonos una roseta. En SONO es un trazo de tinta en
//     el centro del campo y de él nacen las ondas del centro (en silencio el trazo se encoge a un punto
//     y el campo queda como siempre).
//   · SONO en la gráfica: el campo (con los anillos del espectro: graves al centro, agudos al borde),
//     la trama, el color, la mezcla con LEGACY o ASCII, el SCOPE y el giro de color (TONO) se pintan
//     en el sombreador: lo que se ve es lo que guardan la foto y el video.
//   · WMP en la gráfica: cada visualización con primitivas (cápsulas, barras, columnas, elipses) en
//     una memoria de luz lineal de media precisión; el resplandor de cada trazo sale de su distancia
//     al trazo (no del lienzo), la estela se apaga en luz lineal hasta negro de verdad y la niebla va
//     detrás del dibujo, sin velarlo.
//
//   flipSono.bands(freq, sr, fft, n, f0?, f1?) → Float32Array(n) de 0 a 1 (la escala del byte)
//   flipSono.logBins(freq, sr, fft, n) → Uint8Array(freq.length): las n bandas al principio
//   flipSono.hear(audio, freq, sr, fft) → añade bands (64) y el tono dominante en escala de octavas
//   flipSono.analytic(time) → { re, im } (Float32Array del largo de la señal)
//   flipSono.sono(ctx2d, opciones) / flipSono.wmp(ctx2d, opciones) → false sin gráfica
//   flipSono.fieldCPU(campo, W, H, audio, t) → el campo nuevo en el procesador (respaldo)
//   flipSono.hueBaked() → el último cuadro de SONO ya lleva el giro de color dentro
(function () {
  'use strict';
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ════════════════════════════════════════════════════════════════════
  // 1 · Bandas logarítmicas
  // ════════════════════════════════════════════════════════════════════
  const plans = new Map();
  function planOf(n, sr, fft, f0, f1) {
    const key = n + '|' + sr + '|' + fft + '|' + f0 + '|' + f1;
    let p = plans.get(key);
    if (p) return p;
    const K = fft >> 1, hz = sr / fft, ratio = f1 / f0;
    p = { n, center: new Float32Array(n), lo: new Int32Array(n), hi: new Int32Array(n), fc: new Float32Array(n), K };
    for (let j = 0; j < n; j++) {
      const e0 = f0 * Math.pow(ratio, j / n), e1 = f0 * Math.pow(ratio, (j + 1) / n);
      p.fc[j] = Math.sqrt(e0 * e1);
      p.center[j] = p.fc[j] / hz;
      p.lo[j] = Math.ceil(e0 / hz);                  // franjas cuyo centro cae dentro de la banda
      p.hi[j] = Math.min(K - 1, Math.ceil(e1 / hz) - 1);
    }
    if (plans.size > 24) plans.clear();
    plans.set(key, p);
    return p;
  }
  // Interpolación cúbica (Catmull-Rom) del espectro en dB en una franja fraccionaria.
  function interp(d, x, K) {
    const i = Math.floor(x), t = x - i;
    const y0 = d[Math.max(0, i - 1)], y1 = d[Math.min(K - 1, i)], y2 = d[Math.min(K - 1, i + 1)], y3 = d[Math.min(K - 1, i + 2)];
    return 0.5 * (2 * y1 + (y2 - y0) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t * t + (3 * y1 - y0 - 3 * y2 + y3) * t * t * t);
  }
  function bands(freq, sr, fft, n, f0 = 30, f1 = 16000, out) {
    const p = planOf(n, sr || 48000, fft || freq.length * 2, f0, f1);
    out = out && out.length === n ? out : new Float32Array(n);
    const K = Math.min(p.K, freq.length), nyq = (sr || 48000) / 2;
    for (let j = 0; j < n; j++) {
      if (p.fc[j] >= nyq || p.center[j] >= K - 1) { out[j] = 0; continue; }
      let v = interp(freq, p.center[j], K);
      for (let k = p.lo[j]; k <= p.hi[j]; k++) if (freq[k] > v) v = freq[k];
      out[j] = clamp(v / 255, 0, 1);
    }
    return out;
  }
  // La misma escala que el analizador (bytes), con las n bandas al principio: para el respaldo en el
  // procesador, que lee el espectro por índice.
  const logViews = new Map();
  function logBins(freq, sr, fft, n, f1 = 16000) {
    const m = Math.min(freq.length, Math.ceil(n * 1.2)), key = n + '|' + f1;
    let v = logViews.get(key);
    if (!v || v.out.length !== freq.length) { v = { out: new Uint8Array(freq.length), b: new Float32Array(m) }; logViews.set(key, v); }
    // (un 20 % más allá de las n bandas, siguiendo la misma escala: OCEAN lee sus capas corridas)
    bands(freq, sr, fft, m, 30, 30 * Math.pow(f1 / 30, m / n), v.b);
    for (let i = 0; i < m; i++) v.out[i] = Math.round(v.b[i] * 255);
    v.out.fill(0, m);
    return v.out;
  }
  // Máximo de una banda con interpolación parabólica: posición fraccionaria del pico.
  function peakOf(b) {
    let k = 0;
    for (let i = 1; i < b.length; i++) if (b[i] > b[k]) k = i;
    if (k > 0 && k < b.length - 1) {
      const a = b[k - 1], c = b[k + 1], m = b[k], den = a - 2 * m + c;
      if (den < 0) return k + clamp(0.5 * (a - c) / den, -0.5, 0.5);
    }
    return k;
  }
  // Lo que SONO necesita del espectro: 64 bandas y el tono dominante en octavas (40 Hz–4 kHz).
  const hearBuf = new Float32Array(64);
  function hear(audio, freq, sr, fft) {
    const b = audio.bands = bands(freq, sr, fft, 64, 30, 16000, hearBuf);
    const p = planOf(64, sr || 48000, fft || freq.length * 2, 30, 16000);
    let k = -1;
    for (let j = 0; j < 64; j++) if (p.fc[j] >= 40 && p.fc[j] <= 4000 && (k < 0 || b[j] > b[k])) k = j;
    audio.domHz = k >= 0 && b[k] > 0.05 ? p.fc[k] : 0;
    if (audio.domHz) audio.pitchNorm = clamp(Math.log(audio.domHz / 40) / Math.log(100), 0, 1);
    audio.sampleRate = sr || 48000;
    return audio;
  }

  // ════════════════════════════════════════════════════════════════════
  // 2 · Señal analítica (Hilbert por FFT) y el trazo X-Y
  // ════════════════════════════════════════════════════════════════════
  const ffts = new Map();
  function fftOf(N) {
    let f = ffts.get(N);
    if (f) return f;
    const bits = Math.round(Math.log2(N)), rev = new Uint32Array(N), cs = new Float32Array(N / 2), sn = new Float32Array(N / 2);
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    for (let k = 0; k < N / 2; k++) { cs[k] = Math.cos(2 * Math.PI * k / N); sn[k] = Math.sin(2 * Math.PI * k / N); }
    f = { N, rev, cs, sn, re: new Float32Array(N), im: new Float32Array(N) };
    ffts.set(N, f);
    return f;
  }
  function fft(f, inverse) {
    const { N, rev, cs, sn, re, im } = f;
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) {
        for (let j = 0; j < half; j++) {
          const k = j * step, wr = cs[k], wi = inverse ? sn[k] : -sn[k];
          const a = i + j, b = a + half;
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
  }
  function analytic(time) {
    const N = time.length;
    if (N < 64 || (N & (N - 1))) return null;
    const f = fftOf(N), { re, im } = f;
    for (let i = 0; i < N; i++) { re[i] = (time[i] - 128) / 128; im[i] = 0; }
    fft(f, false);
    for (let k = 1; k < N / 2; k++) { re[k] *= 2; im[k] *= 2; }
    for (let k = N / 2 + 1; k < N; k++) { re[k] = 0; im[k] = 0; }
    fft(f, true);
    for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
    return f;
  }
  // 128 puntos del trazo X-Y en píxeles del campo, del centro de la ventana (lejos del borde circular
  // de la FFT); el paso sigue al tono dominante: unas 32 muestras por vuelta.
  const CURVE_N = 128, CURVE_GAIN = 1.6;
  const curveBuf = new Float32Array(CURVE_N * 2);
  function curveOf(audio, W, H) {
    const time = audio && audio.timeData;
    const z = time ? analytic(time) : null;
    if (!z) return 0;
    const N = time.length, sr = audio.sampleRate || 48000, f = audio.domHz || 220;
    const stride = clamp(Math.round(sr / (f * 32)), 1, Math.max(1, Math.floor(N / 2 / CURVE_N)));
    const start = Math.max(0, (N >> 1) - (CURVE_N >> 1) * stride);
    const R = Math.min(W, H) * 0.5, cx = W / 2, cy = H / 2;
    let peak = 0;
    for (let k = 0; k < CURVE_N; k++) {
      const i = start + k * stride, x = z.re[i], y = z.im[i];
      peak = Math.max(peak, Math.abs(x), Math.abs(y));
      curveBuf[k * 2] = cx + clamp(x * CURVE_GAIN, -0.92, 0.92) * R;
      curveBuf[k * 2 + 1] = cy - clamp(y * CURVE_GAIN, -0.92, 0.92) * R;
    }
    return peak > 0.02 ? CURVE_N : 0;
  }

  // ════════════════════════════════════════════════════════════════════
  // 3 · El campo de SONO (el mismo en la gráfica y en el procesador)
  // ════════════════════════════════════════════════════════════════════
  const ringBuf = new Float32Array(64);
  function fieldParams(audio, t, W, H) {
    const a = audio || {};
    const P = {
      t, W, H,
      sf: 0.035 + (a.pitchNorm || 0.1) * 0.13,
      ampScale: 0.25 + (a.amp || 0) * 0.75,
      km: 0.5 + Math.min(1, (a.midE || 0) * 2),
      kt: 0.5 + Math.min(1, (a.trebE || 0) * 2.5),
      kb: 0.5 + Math.min(1, (a.bassE || 0) * 2),
      blow: a.blowStr || 0,
      rmax: Math.hypot(W / 2, H / 2),
      rings: ringBuf,
    };
    const b = a.bands;
    for (let j = 0; j < 64; j++) ringBuf[j] = b ? smooth(0.35, 0.85, b[j]) : 0;
    return P;
  }
  function ringAt(P, r) {
    const x = clamp(r, 0, 1) * 63, i = Math.floor(x), f = x - i;
    return P.rings[i] + (P.rings[Math.min(63, i + 1)] - P.rings[i]) * f;
  }
  // Valor del campo en (x, y) con la distancia al trazo dc (sin trazo: la distancia al centro).
  function fieldValue(P, x, y, dc) {
    const dx = x - P.W / 2, dy = y - P.H / 2, dist = Math.sqrt(dx * dx + dy * dy), t = P.t, sf = P.sf;
    let v = Math.sin(x * sf + t * 2) * Math.sin(y * sf * 0.75 + t * 1.4) * P.km;
    v += Math.sin((x + y) * sf * 0.8 - t * 1.9) * 0.55 * P.kt;
    v += Math.sin((dc === undefined ? dist : dc) * sf * 1.3 - t * 2.6) * 0.4 * P.kb;
    v += ringAt(P, dist / P.rmax) * Math.sin(dist * 0.9 - t * 3.4) * 0.9;
    if (P.blow > 0.02) v += Math.sin(dist * 0.28 - t * 4.5) * P.blow * 1.8;
    return clamp((v + 2.8) / 5.6 * P.ampScale, 0, 1);
  }
  // Respaldo en el procesador: el campo entero y el trazo X-Y en tinta (valor 0).
  let cpuField = null;
  function fieldCPU(field, W, H, audio, t) {
    if (!field || field.length !== W * H) field = cpuField = (cpuField && cpuField.length === W * H ? cpuField : new Float32Array(W * H));
    const P = fieldParams(audio, t, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) field[y * W + x] = fieldValue(P, x, y);
    const n = curveOf(audio, W, H);
    for (let k = 0; k + 1 < n; k++) {
      const x0 = curveBuf[k * 2], y0 = curveBuf[k * 2 + 1], x1 = curveBuf[k * 2 + 2], y1 = curveBuf[k * 2 + 3];
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let s = 0; s <= steps; s++) {
        const px = Math.round(x0 + (x1 - x0) * s / steps), py = Math.round(y0 + (y1 - y0) * s / steps);
        if (px >= 0 && py >= 0 && px < W && py < H) field[py * W + px] = 0;
      }
    }
    return field;
  }

  // ════════════════════════════════════════════════════════════════════
  // 4 · Gráfica: contexto, programas, primitivas
  // ════════════════════════════════════════════════════════════════════
  const V_FULL = `#version 300 es
in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const HEAD = `#version 300 es
precision highp float; precision highp int;
out vec4 o;
`;
  // Primitivas por instancia. Coordenadas en píxeles del lienzo (y hacia abajo).
  //   tipo 0 cápsula desigual (a→b, radios ra→rb, color A→B)   1 barra de fuego   2 columna de agua
  //   3 elipse   4 disco con degradado radial (A al centro, B al 45 %, nada al borde)   5 gota central de ALCHEMY
  const V_PRIM = `#version 300 es
in vec2 aCorner; in vec4 iAB; in vec4 iR; in vec4 iCA; in vec4 iCB;
uniform vec2 uRes;
out vec2 vP; flat out vec4 vAB; flat out vec4 vR; flat out vec4 vCA; flat out vec4 vCB;
void main(){
  float kind = iR.z, g = iR.w * 1.5 + 1.5;
  vec2 lo, hi;
  if (kind < 0.5) { float r = max(iR.x, iR.y) + g; lo = min(iAB.xy, iAB.zw) - r; hi = max(iAB.xy, iAB.zw) + r; }
  else if (kind < 1.5) { lo = vec2(iAB.x - 1.0, iAB.y - 1.0); hi = vec2(iAB.z + 1.0, iAB.w); }
  else if (kind < 2.5) { lo = vec2(iAB.x, min(iAB.y, iAB.w) - 1.0); hi = vec2(iAB.z, uRes.y); }
  else if (kind < 4.5) { vec2 r = iR.xy + g; lo = iAB.xy - r; hi = iAB.xy + r; }
  else { float r = iAB.z + 30.0 + g; lo = iAB.xy - r; hi = iAB.xy + r; }
  vec2 p = mix(lo, hi, aCorner);
  vP = p; vAB = iAB; vR = iR; vCA = iCA; vCB = iCB;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;
  const F_PRIM = HEAD + `
in vec2 vP; flat in vec4 vAB; flat in vec4 vR; flat in vec4 vCA; flat in vec4 vCB;
uniform vec2 uRes;
uniform int uMode;     // 0 gamma premultiplicado · 1 luz lineal premultiplicada · 2 luz lineal codificada (para MAX)
uniform float uHalo;   // fuerza del resplandor
vec3 hsla(float h, float s, float l){ vec3 k = mod(vec3(0.0, 8.0, 4.0) + h / 30.0, 12.0); float a = s * min(l, 1.0 - l); return l - a * clamp(min(k - 3.0, 9.0 - k), -1.0, 1.0); }
float halo(float d, float b, float w){ if (b <= 0.0 || d <= 0.0) return 0.0; float s = b * 0.5; return uHalo * 0.5 * min(1.0, w / (1.25 * s)) * exp(-d * d / (2.0 * s * s)); }
vec3 enc(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 dec(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
void main(){
  float kind = vR.z; vec4 col; float a;
  if (kind < 0.5) {
    vec2 pa = vP - vAB.xy, ba = vAB.zw - vAB.xy; float L2 = dot(ba, ba);
    float h = L2 > 1e-6 ? clamp(dot(pa, ba) / L2, 0.0, 1.0) : 0.0;
    float r = mix(vR.x, vR.y, h), d = length(pa - ba * h) - r;
    float cov = clamp(0.5 - d, 0.0, 1.0);
    col = mix(vCA, vCB, h);
    a = col.a * (cov + (1.0 - cov) * halo(d, vR.w, 2.0 * r));
  } else if (kind < 1.5) {
    float topY = vAB.y, bw = vAB.z - vAB.x + 1.0;
    float cx = clamp(min(vP.x - vAB.x, vAB.z - vP.x) + 0.5, 0.0, 1.0), cy = clamp(vP.y - topY + 0.5, 0.0, 1.0);
    float t = clamp((vP.y - topY) / max(1.0, vAB.w - topY), 0.0, 1.0), raw = vR.x;
    vec3 c0 = hsla(20.0 + floor(raw * 30.0), 1.0, (50.0 + floor(raw * 30.0)) / 100.0), c1 = hsla(30.0, 1.0, 0.45), c2 = hsla(10.0, 1.0, 0.30), c3 = hsla(0.0, 0.8, 0.10);
    vec3 c = t < 0.4 ? mix(c0, c1, t / 0.4) : t < 0.75 ? mix(c1, c2, (t - 0.4) / 0.35) : mix(c2, c3, (t - 0.75) / 0.25);
    float u = (vP.x - vAB.x) / bw;
    c = mix(c, vec3(0.0), 0.55 * clamp(1.0 - u / 0.18, 0.0, 1.0));
    c = mix(c, vec3(1.0, 1.0, 200.0 / 255.0), 0.45 * clamp((u - 0.82) / 0.18, 0.0, 1.0));
    col = vec4(c, 1.0); a = cx * cy;
  } else if (kind < 2.5) {
    float f = clamp((vP.x - vAB.x) / max(1e-3, vAB.z - vAB.x), 0.0, 1.0), top = mix(vAB.y, vAB.w, f);
    float cov = clamp(vP.y - top + 0.5, 0.0, 1.0);
    float t = clamp((vP.y - vR.x) / max(1.0, uRes.y - vR.x), 0.0, 1.0);
    col = mix(vCA, vCB, t); a = col.a * cov;
  } else if (kind < 3.5) {
    vec2 q = (vP - vAB.xy) / vR.xy; float d = (length(q) - 1.0) * min(vR.x, vR.y);
    float cov = clamp(0.5 - d, 0.0, 1.0);
    col = vCA; a = col.a * (cov + (1.0 - cov) * halo(d, vR.w, 2.0 * min(vR.x, vR.y)));
  } else if (kind < 4.5) {
    float u = length(vP - vAB.xy) / vR.x;
    col = u < 0.45 ? mix(vCA, vCB, u / 0.45) : mix(vCB, vec4(vCB.rgb, 0.0), clamp((u - 0.45) / 0.55, 0.0, 1.0));
    a = u < 1.0 ? col.a : 0.0;
  } else {
    // ALCHEMY: la gota central que se derrite (radio por ángulo) con su degradado radial y su brillo.
    vec2 q = vP - vAB.xy; float baseR = vAB.z, t = vAB.w, bass = vR.x, mid = vR.y;
    float ang = atan(q.y, q.x);
    float rr = baseR + sin(t * 2.1 + ang * 3.0) * bass * 16.0 + sin(t * 3.7 + ang * 5.0) * mid * 10.0;
    float d = length(q) - rr, cov = clamp(0.5 - d, 0.0, 1.0);
    float g = clamp(length(q - vec2(0.0, -baseR * 0.25)) / (baseR * 1.2), 0.0, 1.0);
    float hb = mod(t * 30.0, 360.0);
    vec4 s0 = vec4(hsla(floor(hb), 1.0, 0.80), 0.95), s1 = vec4(hsla(floor(mod(hb + 60.0, 360.0)), 1.0, 0.50), 0.85), s2 = vec4(hsla(floor(mod(hb + 120.0, 360.0)), 0.8, 0.25), 0.7);
    vec4 fill = g < 0.55 ? mix(s0, s1, g / 0.55) : mix(s1, s2, (g - 0.55) / 0.45);
    vec3 glow = hsla(floor(mod(t * 45.0, 360.0)), 1.0, 0.70);
    float hal = halo(d, 18.0, 2.0 * baseR);
    col = vec4(mix(glow, fill.rgb, cov), 1.0); a = fill.a * cov + (1.0 - cov) * hal;
  }
  if (a <= 0.0) discard;
  vec3 c = col.rgb;
  if (uMode == 0) o = vec4(c * a, a);
  else if (uMode == 1) o = vec4(dec(c) * a, a);
  else o = vec4(enc(dec(c) * a), a);
}`;
  const F_ZERO = HEAD + 'void main(){ o = vec4(0.0); }';

  function compile(gl, vs, fs) {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error('sombreador: ' + log); }
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('programa: ' + gl.getProgramInfoLog(prog));
    const u = {}, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(prog, i), name = info.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(prog, name); }
    const at = {}, na = gl.getProgramParameter(prog, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < na; i++) { const info = gl.getActiveAttrib(prog, i); at[info.name] = gl.getAttribLocation(prog, info.name); }
    return { prog, u, at };
  }

  const MAXI = 14000, STRIDE = 16;
  function createEngine(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const E = { gl, canvas, lost: false, w, h, n: 0, batches: [], data: new Float32Array(MAXI * STRIDE), tex: [] };
    canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); E.lost = true; });
    E.floatOK = !!gl.getExtension('EXT_color_buffer_float');
    E.full = compile(gl, V_FULL, F_ZERO);
    E.prim = compile(gl, V_PRIM, F_PRIM);
    E.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, E.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    E.vaoFull = gl.createVertexArray();
    gl.bindVertexArray(E.vaoFull);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // (todos los programas de pantalla completa leen aPos en la entrada 0)
    E.corner = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, E.corner);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    E.inst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, E.inst);
    gl.bufferData(gl.ARRAY_BUFFER, E.data.byteLength, gl.DYNAMIC_DRAW);
    E.vaoPrim = gl.createVertexArray();
    gl.bindVertexArray(E.vaoPrim);
    const A = E.prim.at;
    gl.bindBuffer(gl.ARRAY_BUFFER, E.corner);
    gl.enableVertexAttribArray(A.aCorner); gl.vertexAttribPointer(A.aCorner, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, E.inst);
    for (const name of ['iAB', 'iR', 'iCA', 'iCB']) { gl.enableVertexAttribArray(A[name]); gl.vertexAttribDivisor(A[name], 1); }
    gl.bindVertexArray(null);
    return E;
  }
  function bindFullProgram(E, p) {
    const gl = E.gl;
    gl.useProgram(p.prog);
    gl.bindVertexArray(E.vaoFull);
    if (p.at.aPos !== undefined && p.at.aPos !== 0) { gl.bindBuffer(gl.ARRAY_BUFFER, E.quad); gl.enableVertexAttribArray(p.at.aPos); gl.vertexAttribPointer(p.at.aPos, 2, gl.FLOAT, false, 0, 0); }
  }
  const drawFull = E => E.gl.drawArrays(E.gl.TRIANGLE_STRIP, 0, 4);
  function makeTex(E, w, h, internal, format, type, filter) {
    const gl = E.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    E.tex.push(t);
    return t;
  }
  function makeTarget(E, w, h, wantFloat) {
    const gl = E.gl;
    let tex = null, fb = gl.createFramebuffer(), lin = false;
    if (wantFloat && E.floatOK) {
      tex = makeTex(E, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      lin = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    if (!lin) {
      tex = makeTex(E, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, w, h, lin };
  }
  function bindTarget(E, t) {
    const gl = E.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : E.w, t ? t.h : E.h);
  }
  // Primitivas: se apuntan en un búfer y se dibujan por tandas (cada tanda con su mezcla).
  function begin(E) { E.n = 0; E.batches.length = 0; }
  function batch(E, blend) {
    const last = E.batches[E.batches.length - 1];
    if (last && last.blend === blend && last.end === E.n) return;
    E.batches.push({ start: E.n, end: E.n, blend });
  }
  function put(E, ax, ay, bx, by, ra, rb, kind, glow, r1, g1, b1, a1, r2, g2, b2, a2) {
    if (E.n >= MAXI) return;
    const d = E.data, i = E.n * STRIDE;
    d[i] = ax; d[i + 1] = ay; d[i + 2] = bx; d[i + 3] = by; d[i + 4] = ra; d[i + 5] = rb; d[i + 6] = kind; d[i + 7] = glow;
    d[i + 8] = r1; d[i + 9] = g1; d[i + 10] = b1; d[i + 11] = a1; d[i + 12] = r2; d[i + 13] = g2; d[i + 14] = b2; d[i + 15] = a2;
    E.n++;
    E.batches[E.batches.length - 1].end = E.n;
  }
  // Polilínea de cápsulas (pts: [x0, y0, x1, y1, …]) con un color (0–1) y su resplandor.
  function polyline(E, pts, count, closed, width, glow, r, g, b, a) {
    const n = Math.min(closed ? count : count - 1, MAXI - E.n), d = E.data, h = width / 2;
    let i = E.n * STRIDE;
    for (let k = 0; k < n; k++, i += STRIDE) {
      const j = k + 1 < count ? k + 1 : 0;
      d[i] = pts[k * 2]; d[i + 1] = pts[k * 2 + 1]; d[i + 2] = pts[j * 2]; d[i + 3] = pts[j * 2 + 1];
      d[i + 4] = h; d[i + 5] = h; d[i + 6] = 0; d[i + 7] = glow;
      d[i + 8] = r; d[i + 9] = g; d[i + 10] = b; d[i + 11] = a; d[i + 12] = r; d[i + 13] = g; d[i + 14] = b; d[i + 15] = a;
    }
    E.n += Math.max(0, n);
    E.batches[E.batches.length - 1].end = E.n;
  }
  function flush(E, target, mode) {
    const gl = E.gl, p = E.prim;
    if (!E.n) return;
    bindTarget(E, target);
    gl.useProgram(p.prog);
    gl.uniform2f(p.u.uRes, E.w, E.h);
    gl.uniform1i(p.u.uMode, mode);
    // En luz lineal el resplandor del lienzo (que es alfa en sRGB) equivale a unas tres décimas.
    gl.uniform1f(p.u.uHalo, mode === 0 ? 1 : 0.3);
    gl.bindVertexArray(E.vaoPrim);
    gl.bindBuffer(gl.ARRAY_BUFFER, E.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, E.data, 0, E.n * STRIDE);
    gl.enable(gl.BLEND);
    const A = p.at, bytes = STRIDE * 4;
    for (const bt of E.batches) {
      const count = bt.end - bt.start;
      if (!count) continue;
      const off = bt.start * bytes;
      gl.vertexAttribPointer(A.iAB, 4, gl.FLOAT, false, bytes, off);
      gl.vertexAttribPointer(A.iR, 4, gl.FLOAT, false, bytes, off + 16);
      gl.vertexAttribPointer(A.iCA, 4, gl.FLOAT, false, bytes, off + 32);
      gl.vertexAttribPointer(A.iCB, 4, gl.FLOAT, false, bytes, off + 48);
      if (bt.blend === 'max') { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); }
      else { gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    E.drawn = (E.drawn || 0) + E.n;
    begin(E);
  }
  function dropEngine(E) {
    if (!E) return;
    const gl = E.gl;
    try { for (const t of E.tex) gl.deleteTexture(t); } catch (_) {}
    try { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (_) {}
    E.canvas.width = 1; E.canvas.height = 1;
  }
  const rgb = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  function hsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [f(0), f(8), f(4)];
  }
  // La matriz del giro de color de CSS (hue-rotate), la misma que drawHued en index.html.
  function hueRows(deg) {
    const c = Math.cos(deg * Math.PI / 180), n = Math.sin(deg * Math.PI / 180);
    return [0.213 + c * 0.787 - n * 0.213, 0.715 - c * 0.715 - n * 0.715, 0.072 - c * 0.072 + n * 0.928,
      0.213 - c * 0.213 + n * 0.143, 0.715 + c * 0.285 + n * 0.140, 0.072 - c * 0.072 - n * 0.283,
      0.213 - c * 0.213 - n * 0.787, 0.715 - c * 0.715 + n * 0.715, 0.072 + c * 0.928 + n * 0.072];
  }

  const stats = { sono: { gl: false, frames: 0, ms: 0, failed: 0, lost: 0, floatOK: null }, wmp: { gl: false, frames: 0, ms: 0, failed: 0, lost: 0, lin: null, instances: 0 } };
  const debug = { off: false, trace: true };
  const avg = (s, ms) => { s.ms = s.frames ? s.ms + (ms - s.ms) * 0.1 : ms; s.frames++; };

  // ════════════════════════════════════════════════════════════════════
  // 5 · SONO
  // ════════════════════════════════════════════════════════════════════
  const SONO_COMMON = HEAD + `
uniform sampler2D uField, uBayer, uAtlas;
uniform vec2 uOut, uSize;
uniform vec3 uInk, uPaper, uE;
uniform float uChaos, uT;
uniform vec4 uCell;    // ancho y alto de celda, columnas, filas
uniform vec4 uGlyph;   // ancho y alto de casilla del atlas, casillas por fila, letras
uniform vec3 uH0, uH1, uH2;
float fieldAt(int x, int yDown){ vec4 t = texelFetch(uField, ivec2(x, int(uSize.y) - 1 - yDown), 0); return t.r + t.g / 255.0; }
vec3 hsl05(float h){ vec3 k = mod(vec3(0.0, 8.0, 4.0) + h * 12.0, 12.0); return 0.5 - 0.5 * clamp(min(k - 3.0, 9.0 - k), -1.0, 1.0); }
vec3 chaosC(vec3 base, float hue01){
  if (uChaos <= 0.0) return base;
  float cm = min(1.0, uChaos * 2.0), ch = max(0.0, uChaos * 2.0 - 1.0);
  return clamp(base * (1.0 - cm) + min(vec3(1.0), uE * 2.5) * (cm - ch) + hsl05(hue01) * ch, 0.0, 1.0);
}
vec3 hueRot(vec3 c){ return clamp(vec3(dot(uH0, c), dot(uH1, c), dot(uH2, c)), 0.0, 1.0); }
vec2 outPx(){ return vec2(floor(gl_FragCoord.x), uOut.y - 1.0 - floor(gl_FragCoord.y)); }
ivec2 dsiOf(vec2 px){ return ivec2(min(floor(px * uSize / uOut), uSize - 1.0)); }
vec3 legacyAt(ivec2 q){
  float g = fieldAt(q.x, q.y) * 255.0;
  return chaosC(g < 128.0 ? uInk : uPaper, mod(float(q.x) * 7.0 + float(q.y) * 13.0 + uT * 55.0, 360.0) / 360.0);
}
vec3 asciiAt(vec2 px){
  float c = floor(px.x / uCell.x), r = floor(px.y / uCell.y);
  float sFW = uSize.x / uCell.z, sFH = uSize.y / uCell.w;
  int x0 = int(floor(c * sFW)), x1 = int(min(ceil((c + 1.0) * sFW), uSize.x));
  int y0 = int(floor(r * sFH)), y1 = int(min(ceil((r + 1.0) * sFH), uSize.y));
  float s = 0.0, n = 0.0;
  for (int j = 0; j < 8; j++) { int yy = y0 + j; if (yy >= y1) break;
    for (int i = 0; i < 8; i++) { int xx = x0 + i; if (xx >= x1) break; s += fieldAt(xx, yy); n += 1.0; } }
  float v = n > 0.0 ? s / n : 0.0;
  int nch = int(uGlyph.w), ci = min(int(floor(v * uGlyph.w)), nch - 1);
  if (ci < 2) return vec3(0.0);
  vec2 local = px - vec2(c * uCell.x, r * uCell.y);
  int per = int(uGlyph.z), gw = int(uGlyph.x), gh = int(uGlyph.y);
  int lx = int(local.x), ly = int(local.y);
  if (lx >= gw || ly >= gh) return vec3(0.0);
  float a = texelFetch(uAtlas, ivec2((ci % per) * gw + lx, (ci / per) * gh + ly), 0).r;
  vec3 col = uChaos < 0.01 ? uInk : chaosC(uInk, mod(c * 11.0 + r * 17.0 + uT * 35.0, 360.0) / 360.0);
  return col * a;
}
`;
  // 1 · El campo, en píxeles del campo (y hacia abajo). Se guarda en dos bytes (alto y bajo).
  const F_FIELD = HEAD + `
uniform vec2 uSize;
uniform float uT, uSf, uAmpScale, uKm, uKt, uKb, uBlow, uRmax, uWarp, uInk;
uniform vec4 uRings[16];
uniform vec4 uCurve[${CURVE_N / 2}];
uniform int uCurveN;
uniform sampler2D uWave; uniform float uWaveN;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); return length(pa - ba * h); }
float rg(int i){ return uRings[i >> 2][i & 3]; }
float ring(float r){ float x = clamp(r, 0.0, 1.0) * 63.0; int i = int(floor(x)); float f = x - float(i); return mix(rg(i), rg(min(i + 1, 63)), f); }
vec2 cp(int k){ vec4 v = uCurve[k >> 1]; return (k & 1) == 0 ? v.xy : v.zw; }
void main(){
  float x = floor(gl_FragCoord.x), y = uSize.y - 1.0 - floor(gl_FragCoord.y);
  if (uWarp > 0.0) {
    int si = min(int(uWaveN) - 1, int(floor(x / uSize.x * uWaveN)));
    float wv = (texelFetch(uWave, ivec2(si, 0), 0).r * 255.0 - 128.0) / 128.0;
    float dy = floor(wv * uSize.y * 0.22 * uWarp + 0.5);
    y = clamp(y - dy, 0.0, uSize.y - 1.0);
  }
  vec2 p = vec2(x, y), c = uSize * 0.5;
  float dist = length(p - c), dc = dist;
  if (uCurveN > 1) { dc = 1e9; for (int i = 0; i < ${CURVE_N - 1}; i++) { if (i >= uCurveN - 1) break; dc = min(dc, seg(p, cp(i), cp(i + 1))); } }
  float v = sin(x * uSf + uT * 2.0) * sin(y * uSf * 0.75 + uT * 1.4) * uKm;
  v += sin((x + y) * uSf * 0.8 - uT * 1.9) * 0.55 * uKt;
  v += sin(dc * uSf * 1.3 - uT * 2.6) * 0.4 * uKb;
  v += ring(dist / uRmax) * sin(dist * 0.9 - uT * 3.4) * 0.9;
  if (uBlow > 0.02) v += sin(dist * 0.28 - uT * 4.5) * uBlow * 1.8;
  float f = clamp((v + 2.8) / 5.6 * uAmpScale, 0.0, 1.0);
  if (uCurveN > 1 && uInk > 0.5) f *= smoothstep(0.35, 1.25, dc);
  float hi = floor(f * 255.0);
  o = vec4(hi / 255.0, f * 255.0 - hi, 0.0, 1.0);
}`;
  // 2a · SONO: trama FLIP con sus líneas, encima LEGACY o ASCII según la mezcla, y el giro de color.
  const F_SONO = SONO_COMMON + `
uniform float uMix; uniform int uBlend; uniform int uScale;
void main(){
  vec2 px = outPx(); ivec2 q = dsiOf(px);
  float g = fieldAt(q.x, q.y) * 255.0;
  vec3 base = vec3(0.0);
  if (uMix < 0.99) {
    float th = texelFetch(uBayer, ivec2(q.x & 7, q.y & 7), 0).r * 255.0;
    vec3 c = chaosC(g < th ? uInk : uPaper, mod(float(q.x) * 7.0 + float(q.y) * 13.0 + uT * 55.0, 360.0) / 360.0);
    int yo = int(px.y);
    base = c * ((yo % uScale) == 0 ? 0.35 : ((yo & 1) == 1 ? 0.8 : 1.0));
  }
  vec3 c = base;
  if (uMix > 0.01) c = mix(base, uBlend == 0 ? legacyAt(q) : asciiAt(px), uMix);
  o = vec4(hueRot(c), 1.0);
}`;
  // 2b · SCOPE: la estela de antes, la capa del osciloscopio (trazo, retícula y líneas) y el campo encima.
  const F_SCOPE = SONO_COMMON + `
uniform sampler2D uPrev, uTrace;
uniform float uFade, uScopeN, uSonoN; uniform int uBlend; uniform vec2 uGrid;
void main(){
  vec2 px = outPx(); ivec2 fc = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(uPrev, fc, 0).rgb * uFade;
  if (uScopeN > 0.01) {
    vec3 s = texelFetch(uTrace, fc, 0).rgb;
    vec2 ctr = px + 0.5, ln = floor(ctr / uGrid + 0.5) * uGrid;
    float cov = max(clamp(1.0 - abs(ctr.x - ln.x), 0.0, 1.0), clamp(1.0 - abs(ctr.y - ln.y), 0.0, 1.0));
    s = max(s, vec3(0.0, 34.0 / 255.0, 0.0) * cov);
    if ((int(px.y) & 1) == 0) s *= 0.82;
    c = mix(c, s, uScopeN);
  }
  if (uSonoN > 0.01) c = mix(c, uBlend == 0 ? legacyAt(dsiOf(px)) : asciiAt(px), uSonoN);
  o = vec4(c, 1.0);
}`;
  const F_SHOW = SONO_COMMON + `
uniform sampler2D uSrc;
void main(){ o = vec4(hueRot(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0).rgb), 1.0); }`;

  let SE = null;            // el motor de SONO
  let sonoBaked = false;
  function sonoEngine(OW, OH) {
    if (SE && (SE.lost || SE.w !== OW || SE.h !== OH)) { if (SE.lost) stats.sono.lost++; dropEngine(SE); SE = null; }
    if (SE) return SE;
    if (stats.sono.failed > 2) return null;
    try {
      const E = createEngine(OW, OH);
      if (!E) { stats.sono.failed = 9; return null; }
      const gl = E.gl;
      E.field = compile(gl, V_FULL, F_FIELD);
      E.sono = compile(gl, V_FULL, F_SONO);
      E.scope = compile(gl, V_FULL, F_SCOPE);
      E.show = compile(gl, V_FULL, F_SHOW);
      E.FW = 256; E.FH = Math.max(32, Math.round(256 * OH / OW));
      E.fieldT = makeTarget(E, E.FW, E.FH, false);
      E.traceT = makeTarget(E, OW, OH, false);
      E.pp = [makeTarget(E, OW, OH, false), makeTarget(E, OW, OH, false)];
      E.ppi = 0;
      E.bayer = makeTex(E, 8, 8, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
      E.wave = makeTex(E, 2048, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
      E.atlas = makeTex(E, 1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
      E.atlasKey = '';
      for (const t of E.pp) { bindTarget(E, t); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      stats.sono.floatOK = E.floatOK;
      SE = E;
      return E;
    } catch (error) {
      stats.sono.failed++; stats.sono.error = String(error && error.message || error);
      return null;
    }
  }
  function sonoAtlas(E, grad, OW, OH) {
    const cols = 80, rows = Math.round(cols * OH / OW), cW = OW / cols, cH = OH / rows;
    const key = grad + '|' + OW + 'x' + OH;
    if (E.atlasKey === key) return E.atlasInfo;
    const fontSize = Math.max(4, Math.floor(cH * 0.92)), gw = Math.ceil(cW) + 1, gh = Math.ceil(cH) + 1, per = 16;
    const c = document.createElement('canvas');
    c.width = gw * per; c.height = gh * Math.ceil(grad.length / per);
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#fff'; x.font = `bold ${fontSize}px monospace`; x.textBaseline = 'top';
    for (let i = 0; i < grad.length; i++) x.fillText(grad[i], (i % per) * gw, Math.floor(i / per) * gh);
    const gl = E.gl;
    gl.bindTexture(gl.TEXTURE_2D, E.atlas);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    E.atlasKey = key;
    E.atlasInfo = { cW, cH, cols, rows, gw, gh, per, n: grad.length };
    return E.atlasInfo;
  }
  function sonoCommonUniforms(E, p, o, A) {
    const gl = E.gl, u = p.u, pal = o.pal || { ink: [0, 0, 0], paper: [255, 255, 255] }, au = o.audio || {};
    gl.uniform2f(u.uOut, E.w, E.h);
    gl.uniform2f(u.uSize, E.FW, E.FH);
    gl.uniform3f(u.uInk, pal.ink[0] / 255, pal.ink[1] / 255, pal.ink[2] / 255);
    gl.uniform3f(u.uPaper, pal.paper[0] / 255, pal.paper[1] / 255, pal.paper[2] / 255);
    gl.uniform3f(u.uE, au.bassE || 0, au.midE || 0, au.trebE || 0);
    gl.uniform1f(u.uChaos, o.chaos || 0);
    gl.uniform1f(u.uT, o.t || 0);
    gl.uniform4f(u.uCell, A.cW, A.cH, A.cols, A.rows);
    gl.uniform4f(u.uGlyph, A.gw, A.gh, A.per, A.n);
    const m = hueRows(o.hue || 0);
    gl.uniform3f(u.uH0, m[0], m[1], m[2]); gl.uniform3f(u.uH1, m[3], m[4], m[5]); gl.uniform3f(u.uH2, m[6], m[7], m[8]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, E.fieldT.tex); gl.uniform1i(u.uField, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, E.bayer); gl.uniform1i(u.uBayer, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, E.atlas); gl.uniform1i(u.uAtlas, 2);
  }
  const waveBuf = new Uint8Array(2048);
  const tracePts = new Float32Array(2048 * 2);
  function sono(ctx, o) {
    sonoBaked = false;
    if (debug.off || !ctx || !o) return false;
    const started = performance.now();
    const cv = ctx.canvas, OW = cv.width, OH = cv.height;
    const E = sonoEngine(OW, OH);
    if (!E) return false;
    const gl = E.gl, au = o.audio || {}, FW = E.FW, FH = E.FH;
    const A = sonoAtlas(E, o.grad || ' .:-=+*#@', OW, OH);
    if (o.bayer && !E.bayerSet) {
      gl.bindTexture(gl.TEXTURE_2D, E.bayer); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 8, 8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(o.bayer));
      E.bayerSet = true;
    }
    const scope = o.preset === 1, mix = o.mix || 0, scopeN = 1 - mix, sonoN = mix;
    const warp = scope && sonoN > 0.01 ? scopeN * 0.75 : 0;
    const time = au.timeData;
    if (time) {
      const n = Math.min(2048, time.length);
      for (let i = 0; i < 2048; i++) waveBuf[i] = time[Math.min(n - 1, Math.floor(i * n / 2048))];
      gl.bindTexture(gl.TEXTURE_2D, E.wave); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, 1, gl.RED, gl.UNSIGNED_BYTE, waveBuf);
    }
    // 1 · Campo (en SCOPE puro no hace falta).
    const P = fieldParams(au, o.t || 0, FW, FH);
    const needField = !scope || sonoN > 0.01;
    const cn = debug.trace && needField ? curveOf(au, FW, FH) : 0;
    E.lastCurve = cn;
    let u;
    if (needField) {
    bindTarget(E, E.fieldT);
    bindFullProgram(E, E.field);
    u = E.field.u;
    gl.uniform2f(u.uSize, FW, FH);
    gl.uniform1f(u.uT, P.t); gl.uniform1f(u.uSf, P.sf); gl.uniform1f(u.uAmpScale, P.ampScale);
    gl.uniform1f(u.uKm, P.km); gl.uniform1f(u.uKt, P.kt); gl.uniform1f(u.uKb, P.kb); gl.uniform1f(u.uBlow, P.blow);
    gl.uniform1f(u.uRmax, P.rmax); gl.uniform1f(u.uWarp, warp); gl.uniform1f(u.uInk, 1);
    gl.uniform4fv(u.uRings, P.rings);
    gl.uniform4fv(u.uCurve, curveBuf);
    gl.uniform1i(u.uCurveN, cn);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, E.wave); gl.uniform1i(u.uWave, 0);
    gl.uniform1f(u.uWaveN, 2048);
    drawFull(E);
    }
    if (!scope) {
      // 2a · SONO directo a la pantalla de la gráfica.
      bindTarget(E, null);
      bindFullProgram(E, E.sono);
      sonoCommonUniforms(E, E.sono, o, A);
      u = E.sono.u;
      gl.uniform1f(u.uMix, mix);
      gl.uniform1i(u.uBlend, o.blend === 'ascii' ? 1 : 0);
      gl.uniform1i(u.uScale, Math.max(1, Math.round(OW / FW)));
      drawFull(E);
    } else {
      // 2b · El trazo del osciloscopio (cápsulas por distancia, unidas con MAX), con el ruido del campo.
      bindTarget(E, E.traceT);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      if (scopeN > 0.01 && time) {
        const len = time.length, step = OW / len, ampMod = 1 + sonoN * (au.amp || 0) * 4, noiseStr = sonoN * 0.85;
        const n = Math.min(len, 2048);
        for (let i = 0; i < n; i++) {
          const v = ((time[i] - 128) / 128) * ampMod, baseY = OH / 2 + v * OH / 2 * 0.82;
          let y = baseY;
          if (noiseStr > 0.02) {
            const fx = Math.min(FW - 1, Math.floor(i / len * FW)), fy = Math.min(FH - 1, Math.floor(clamp(baseY / OH, 0, 1) * FH));
            y += (fieldValue(P, fx, fy) - 0.5) * noiseStr * OH * 0.55;
          }
          tracePts[i * 2] = i * step; tracePts[i * 2 + 1] = y;
        }
        begin(E); batch(E, 'max');
        const blended = noiseStr > 0.02;
        polyline(E, tracePts, n, false, blended ? 1.5 + noiseStr * 1.5 : 2, blended ? 8 + noiseStr * 18 : 8, 0, 1, 65 / 255, 1);
        flush(E, E.traceT, 2);
      }
      const prev = E.pp[E.ppi], next = E.pp[1 - E.ppi];
      bindTarget(E, next);
      bindFullProgram(E, E.scope);
      sonoCommonUniforms(E, E.scope, o, A);
      u = E.scope.u;
      gl.uniform1f(u.uFade, mix > 0.02 && mix < 0.98 ? 1 - (0.10 + mix * 0.12) : 0);
      gl.uniform1f(u.uScopeN, scopeN); gl.uniform1f(u.uSonoN, sonoN);
      gl.uniform1i(u.uBlend, o.blend === 'ascii' ? 1 : 0);
      gl.uniform2f(u.uGrid, OW / 8, OH / 6);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, prev.tex); gl.uniform1i(u.uPrev, 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, E.traceT.tex); gl.uniform1i(u.uTrace, 4);
      drawFull(E);
      E.ppi = 1 - E.ppi;
      bindTarget(E, null);
      bindFullProgram(E, E.show);
      sonoCommonUniforms(E, E.show, o, A);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, next.tex); gl.uniform1i(E.show.u.uSrc, 3);
      drawFull(E);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.drawImage(E.canvas, 0, 0, OW, OH);
    ctx.restore();
    if (E.lost) return false;
    sonoBaked = true;
    stats.sono.gl = true;
    avg(stats.sono, performance.now() - started);
    return true;
  }

  // ════════════════════════════════════════════════════════════════════
  // 6 · WMP
  // ════════════════════════════════════════════════════════════════════
  const F_WMP = HEAD + `
uniform sampler2D uF; uniform vec2 uRes; uniform vec3 uFog; uniform vec4 uIdle; uniform int uLin, uScope;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 enc(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 dec(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 shoulder(vec3 x){ const float k = 0.78; return mix(x, k + (1.0 - k) * (1.0 - exp(-(x - k) / (1.0 - k))), step(vec3(k), x)); }
float lineCov(float c, float stepv){ float l = floor(c / stepv + 0.5) * stepv; return clamp(1.0 - abs(c - l), 0.0, 1.0); }
void main(){
  vec2 px = vec2(floor(gl_FragCoord.x), uRes.y - 1.0 - floor(gl_FragCoord.y)), ctr = px + 0.5;
  vec4 F = texelFetch(uF, ivec2(gl_FragCoord.xy), 0);
  // Detrás del dibujo: la retícula de SCOPE, la niebla del preajuste y el pulso de reposo (en sRGB, como el lienzo).
  vec3 bg = vec3(0.0);
  if (uScope == 1) {
    float g = max(lineCov(ctr.x, 80.0), lineCov(ctr.y, 48.0));
    bg = vec3(0.0, 34.0 / 255.0, 0.0) * g;
    bg = max(bg, vec3(0.0, 68.0 / 255.0, 0.0) * clamp(1.0 - abs(ctr.y - uRes.y * 0.5), 0.0, 1.0));
  }
  float r = length(ctr - vec2(0.5 * uRes.x, 0.55 * uRes.y));
  float u = clamp((r - 0.04 * uRes.y) / (0.82 * uRes.x - 0.04 * uRes.y), 0.0, 1.0);
  vec4 f0 = vec4(uFog, 0.45), f1 = vec4(uFog, 0.22), f2 = vec4(floor(uFog * 255.0 / 2.0) / 255.0, 0.12), f3 = vec4(0.0, 0.0, 0.0, 0.04);
  vec4 fog = u < 0.35 ? mix(f0, f1, u / 0.35) : u < 0.65 ? mix(f1, f2, (u - 0.35) / 0.30) : mix(f2, f3, (u - 0.65) / 0.35);
  bg = bg * (1.0 - fog.a) + fog.rgb * fog.a;
  if (uIdle.w > 0.0) { float ia = uIdle.w * clamp(1.0 - length(ctr - 0.5 * uRes) / (uRes.y * 0.55), 0.0, 1.0); bg = bg * (1.0 - ia) + uIdle.rgb * ia; }
  vec3 c;
  if (uLin == 1) c = enc(shoulder(F.rgb + dec(bg) * (1.0 - F.a)));
  else c = F.rgb + bg * (1.0 - F.a);
  if (uScope == 1 && (int(px.y) & 1) == 0) c *= 0.82;
  c += (hash(px) - 0.5) / 255.0;
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
  const WMP_FOG = [[0, 30, 6], [45, 12, 0], [0, 12, 45], [22, 0, 45]];
  const LINE_C = [[0, 255, 65], [255, 160, 0], [80, 200, 255], [0, 255, 200]];
  let WE = null;
  const peaks = new Float32Array(512), hold = new Int32Array(512);
  const W_ = { lastPreset: -1, random: false };
  const bufs = {};
  const bandsN = (o, n) => (bufs[n] = bands(o.freq, o.sr, o.fft, n, 30, 16000, bufs[n]));
  const pts = new Float32Array(4096 * 2);
  function wmpEngine(W, H) {
    if (WE && (WE.lost || WE.w !== W || WE.h !== H)) { if (WE.lost) stats.wmp.lost++; dropEngine(WE); WE = null; }
    if (WE) return WE;
    if (stats.wmp.failed > 2) return null;
    try {
      const E = createEngine(W, H);
      if (!E) { stats.wmp.failed = 9; return null; }
      E.comp = compile(E.gl, V_FULL, F_WMP);
      E.F = makeTarget(E, W, H, true);
      bindTarget(E, E.F); E.gl.clearColor(0, 0, 0, 0); E.gl.clear(E.gl.COLOR_BUFFER_BIT);
      stats.wmp.lin = E.F.lin;
      WE = E;
      return E;
    } catch (error) {
      stats.wmp.failed++; stats.wmp.error = String(error && error.message || error);
      return null;
    }
  }
  // Apaga lo que ya hay en la memoria: k = lo que queda (0 = borrar). En luz lineal, el mismo apagado
  // que el velo negro del lienzo (que trabaja en sRGB): k^2,2.
  function fade(E, k) {
    const gl = E.gl;
    bindTarget(E, E.F);
    if (k <= 0.002) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    if (E.F.lin) k = Math.pow(k, 2.2);
    if (k >= 0.999) return;
    bindFullProgram(E, E.full);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
    gl.blendColor(k, k, k, k); gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
    drawFull(E);
    gl.disable(gl.BLEND);
  }
  const trailK = n => 1 - (1 - n * 0.94);   // el velo de wmpTrailClear: alfa 1 − n·0,94 → queda n·0,94

  function geomBin(preset, i, N, amp, angle, W, H) {
    const cx = W / 2, cy = H / 2, ti = i / N;
    switch (preset) {
      case 0: return [ti * W, H * 0.5 - amp * H * 0.38, 1.5 + amp * 2, 0, Math.min(255, 100 + amp * 155) | 0, 65];
      case 1: { const heat = Math.min(1, amp * 1.3); return [ti * W + (W / N) * 0.5, H - amp * H * 0.85 * 0.5, Math.max(2, (W / N) * 0.45), 255, (heat < 0.5 ? heat * 2 * 200 : Math.min(255, 200 + (heat * 2 - 1) * 55)) | 0, heat > 0.8 ? ((heat - 0.8) * 5 * 200) | 0 : 0]; }
      case 2: return [ti * W, H * 0.65 - amp * H * 0.5, 2, 0, Math.min(255, 80 + amp * 120) | 0, Math.min(255, 160 + amp * 95) | 0];
      default: { const a = ti * Math.PI * 2 + angle, r = 55 + amp * 170, c = hsl((ti * 360 + angle * 57) % 360, 1, 0.45 + amp * 0.35); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2 + amp * 5, c[0] * 255 | 0, c[1] * 255 | 0, c[2] * 255 | 0]; }
    }
  }
  function geomWave(preset, ti, v, angle, W, H) {
    switch (preset) {
      case 0: return [ti * W, H * 0.5 + v * H * 0.35];
      case 1: return [ti * W, H * 0.45 + v * H * 0.28];
      case 2: return [ti * W, H * 0.52 + v * H * 0.22];
      default: { const a = ti * Math.PI * 2 - angle * 1.5, r = 72 + v * 55; return [W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r]; }
    }
  }
  function drawMorph(E, o, fromP, toP, tb) {
    const W = E.w, H = E.h, t = tb, ease = (x => x * x * (3 - 2 * x))(clamp(t, 0, 1)), angle = o.t, sens = o.sens;
    const N = o.lite ? 100 : 200, B = bandsN(o, N), lerp = (a, b, k) => a + (b - a) * k;
    batch(E, 'max');
    for (let i = 0; i < N; i++) {
      const amp = B[i] * sens;
      if (amp < 0.015) continue;
      const f = geomBin(fromP, i, N, amp, angle, W, H), g = geomBin(toP, i, N, amp, angle, W, H);
      const x = lerp(f[0], g[0], ease), y = lerp(f[1], g[1], ease), r = Math.max(0.5, lerp(f[2], g[2], ease));
      const cr = lerp(f[3], g[3], ease) / 255, cg = lerp(f[4], g[4], ease) / 255, cb = lerp(f[5], g[5], ease) / 255;
      put(E, x, y, x, y, r, r, 0, o.lite ? 0 : 4, cr, cg, cb, 0.3 + amp * 0.7, cr, cg, cb, 0.3 + amp * 0.7);
    }
    const time = o.time, wS = o.lite ? 100 : 200, sStep = Math.max(1, Math.floor(time.length / wS));
    const lc = LINE_C[fromP].map((c, k) => lerp(c, LINE_C[toP][k], ease) / 255);
    for (let i = 0; i < wS; i++) {
      const v = ((time[Math.min(time.length - 1, i * sStep)] - 128) / 128) * sens, ti = i / wS;
      const f = geomWave(fromP, ti, v, angle, W, H), g = geomWave(toP, ti, v, angle, W, H);
      pts[i * 2] = lerp(f[0], g[0], ease); pts[i * 2 + 1] = lerp(f[1], g[1], ease);
    }
    polyline(E, pts, wS, false, 1.5, 8, lc[0], lc[1], lc[2], 0.85);
  }
  function drawScope(E, o) {
    const W = E.w, H = E.h, time = o.time, n = Math.min(time.length, 4096), step = W / time.length;
    for (let i = 0; i < n; i++) { pts[i * 2] = i * step; pts[i * 2 + 1] = H / 2 + ((time[i] - 128) / 128) * o.sens * H / 2 * 0.82; }
    batch(E, 'max');
    polyline(E, pts, n, false, 1.5, 6, 0, 1, 65 / 255, 1);
  }
  function drawFire(E, o) {
    const W = E.w, H = E.h, numBars = 256, barW = W / numBars, t = o.t, sens = o.sens, B = bandsN(o, numBars);
    batch(E, 'over');
    for (let i = 0; i < numBars; i++) {
      const raw = B[i], barH = Math.min(H, raw * sens * H);
      if (barH > peaks[i]) { peaks[i] = barH; hold[i] = 28; }
      else if (hold[i] > 0) hold[i]--;
      else peaks[i] = Math.max(0, peaks[i] - 2.2);
      if (barH < 1) continue;
      const x = i * barW, y0 = H - barH;
      const adj0 = B[Math.max(0, i - 2)] * sens, adj1 = B[Math.min(numBars - 1, i + 2)] * sens;
      const topY = y0 + Math.sin(t * 4.1 + i * 0.35) * adj0 * 14 + Math.sin(t * 6.7 + i * 0.21) * adj1 * 8 + Math.sin(t * 2.3 + i * 0.58) * raw * 6;
      put(E, x, topY, x + barW - 1, H, raw, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0);
      if (raw > 0.25) {
        const tongueH = raw * sens * H * 0.18, mx = x + barW / 2;
        put(E, mx, topY, mx, topY - tongueH, barW * 0.36, barW * 0.08, 0, 0, 1, 80 / 255, 0, raw * 0.5, 1, 1, 180 / 255, raw * 0.7);
      }
    }
    for (let i = 0; i < numBars; i++) {
      if (peaks[i] < 6) continue;
      const r = barW * 0.9;
      put(E, i * barW + barW / 2, H - peaks[i] - 2, 0, 0, r, r * 0.55, 3, 6, 1, 220 / 255, 80 / 255, 0.85, 0, 0, 0, 0);
    }
  }
  const OCEAN = [
    { offset: 80, scale: 0.45, op: 0.28, c: [0, 80, 255], shift: 0 },
    { offset: 40, scale: 0.60, op: 0.40, c: [0, 120, 230], shift: 30 },
    { offset: 0, scale: 0.80, op: 0.55, c: [0, 160, 220], shift: 60 },
  ];
  const lyrPts = new Float32Array(300 * 2), colPts = new Float32Array(301 * 2);
  function drawOcean(E, o) {
    // 300 bandas de 30 Hz a 7 kHz (el alcance de antes) y 60 más por encima para las capas corridas.
    const W = E.w, H = E.h, t = o.t, sens = o.sens, numBins = 300;
    const B = bufs.ocean = bands(o.freq, o.sr, o.fft, 360, 30, 30 * Math.pow(7000 / 30, 1.2), bufs.ocean);
    for (const L of OCEAN) {
      let waveY0 = H;
      for (let i = 0; i < numBins; i++) {
        const raw = B[i + L.shift];
        const und = Math.sin(t * 1.8 + i * 0.04 + L.offset * 0.01) * raw * 28 + Math.sin(t * 3.2 + i * 0.09) * 12;
        const x = (i / numBins) * W, y = H - Math.min(H * 0.75, raw * sens * H * L.scale + und) + L.offset;
        lyrPts[i * 2] = x; lyrPts[i * 2 + 1] = y; if (y < waveY0) waveY0 = y;
      }
      // El borde de la ola pasa por los puntos medios (como las curvas del lienzo).
      colPts[0] = lyrPts[0]; colPts[1] = lyrPts[1];
      for (let i = 1; i < numBins; i++) { colPts[i * 2] = (lyrPts[i * 2 - 2] + lyrPts[i * 2]) / 2; colPts[i * 2 + 1] = (lyrPts[i * 2 - 1] + lyrPts[i * 2 + 1]) / 2; }
      colPts[numBins * 2] = W; colPts[numBins * 2 + 1] = colPts[numBins * 2 - 1];
      batch(E, 'over');
      for (let i = 0; i < numBins; i++) put(E, colPts[i * 2], colPts[i * 2 + 1], colPts[i * 2 + 2], colPts[i * 2 + 3], waveY0, 0, 2, 0, L.c[0] / 255, L.c[1] / 255, L.c[2] / 255, L.op, 0, 10 / 255, 50 / 255, L.op * 0.35);
      batch(E, 'max');
      for (let i = 0; i < numBins; i++) { pts[i * 2] = lyrPts[i * 2]; pts[i * 2 + 1] = lyrPts[i * 2 + 1] - 2; }
      polyline(E, pts, numBins, false, 1.5, 5, 180 / 255, 230 / 255, 1, L.op + 0.15);
      if (L.offset === 0) {
        batch(E, 'over');
        for (let i = 2; i < numBins - 2; i++) {
          const px = lyrPts[i * 2], py = lyrPts[i * 2 + 1], prev = lyrPts[i * 2 - 1], next = lyrPts[i * 2 + 3];
          if (!(py < prev && py < next && py < H * 0.65)) continue;
          const drip = (prev + next) / 2 - py;
          if (drip < 6) continue;
          const len = Math.min(60, drip * 1.8);
          put(E, px, py + 4, px, py + len, 3.2, 0.8, 0, 0, 100 / 255, 200 / 255, 1, 0.6, 0, 80 / 255, 160 / 255, 0);
        }
      }
    }
    const time = o.time, n = Math.min(time.length, 1024), step = W / n, k = time.length / n;
    for (let i = 0; i < n; i++) {
      const j = Math.floor(i * k), v = ((time[j] - 128) / 128) * sens;
      pts[i * 2] = i * step; pts[i * 2 + 1] = H * 0.48 + v * H * 0.22 + Math.sin(t * 2.5 + j * 0.015) * 8;
    }
    batch(E, 'max');
    polyline(E, pts, n, false, 1.2, 6, 200 / 255, 240 / 255, 1, 0.8);
  }
  function rangeMean(o, lo, hi) {
    const B = bandsN(o, 64), p = planOf(64, o.sr || 48000, o.fft || o.freq.length * 2, 30, 16000);
    let s = 0, n = 0;
    for (let j = 0; j < 64; j++) if (p.fc[j] >= lo && p.fc[j] <= hi) { s += B[j]; n++; }
    return n ? s / n : 0;
  }
  function drawAlchemy(E, o) {
    const W = E.w, H = E.h, t = o.t, sens = o.sens, cx = W / 2, cy = H / 2;
    const bassAmp = Math.min(1, rangeMean(o, 30, 90) * sens), midAmp = Math.min(1, rangeMean(o, 180, 400) * sens);
    const baseR = 55 + bassAmp * 50;
    batch(E, 'over');
    put(E, cx, cy, 0, 0, baseR * 2.2, baseR * 2.2, 4, 0, 200 / 255, 50 / 255, 1, bassAmp * 0.85, 80 / 255, 0, 180 / 255, bassAmp * 0.3);
    put(E, cx, cy, baseR, t, bassAmp, midAmp, 5, 18, 0, 0, 0, 0, 0, 0, 0, 0);
    // Brazos: seis bandas de una octava, de 40 Hz a 2,5 kHz.
    const arms = bands(o.freq, o.sr, o.fft, 6, 40, 2500, bufs.arms);
    bufs.arms = arms;
    batch(E, 'max');
    for (let a = 0; a < 6; a++) {
      const ang = (a / 6) * Math.PI * 2 + t * 0.6, amp = arms[a] * sens;
      if (amp < 0.08) continue;
      const armLen = baseR * 0.6 + amp * 140, hue = ((a / 6) * 360 + t * 55) % 360, bw = 8 + amp * 22;
      const s = Math.sin(ang), c = Math.cos(ang), at = y => [cx - s * y, cy + c * y];
      const c0 = hsl(hue | 0, 1, 0.75), c1 = hsl((hue + 30) % 360 | 0, 0.9, 0.5), c2 = hsl((hue + 60) % 360 | 0, 0.8, 0.3);
      const p0 = at(baseR), p1 = at(baseR + armLen * 0.3), p2 = at(baseR + armLen);
      const m = 0.5, a0 = amp * 0.9, a1 = amp * 0.6, am = a0 + (a1 - a0) * m;
      const cm = [c0[0] + (c1[0] - c0[0]) * m, c0[1] + (c1[1] - c0[1]) * m, c0[2] + (c1[2] - c0[2]) * m];
      put(E, p0[0], p0[1], p1[0], p1[1], 1.5, bw * 0.75, 0, 10, c0[0], c0[1], c0[2], a0, cm[0], cm[1], cm[2], am);
      put(E, p1[0], p1[1], p2[0], p2[1], bw * 0.75, 0.8, 0, 10, cm[0], cm[1], cm[2], am, c2[0], c2[1], c2[2], 0);
      if (amp > 0.3) {
        const dLen = amp * 45 * Math.abs(Math.sin(t * 2.8 + a)), q = at(baseR + armLen + dLen);
        const d0 = hsl(hue | 0, 1, 0.7), d1 = hsl(hue | 0, 0.8, 0.3);
        put(E, p2[0], p2[1], q[0], q[1], bw * 0.25, 0.6, 0, 0, d0[0], d0[1], d0[2], amp * 0.7, d1[0], d1[1], d1[2], 0);
      }
    }
    for (let d = 0; d < 3; d++) {
      const dAng = Math.PI * 0.5 + (d - 1) * 0.35 + Math.sin(t * 1.4 + d) * 0.2;
      const dLen = bassAmp * (50 + d * 20) * Math.abs(Math.sin(t * 1.9 + d * 1.3));
      if (dLen < 4) continue;
      const hue = (t * 40 + d * 60) % 360 | 0, h0 = hsl(hue, 1, 0.65), h1 = hsl(hue, 0.8, 0.3);
      put(E, cx + Math.cos(dAng) * (baseR - 5), cy + Math.sin(dAng) * (baseR - 5), cx + Math.cos(dAng) * (baseR + dLen), cy + Math.sin(dAng) * (baseR + dLen), 4, 0.8, 0, 0, h0[0], h0[1], h0[2], bassAmp * 0.8, h1[0], h1[1], h1[2], 0);
    }
    const time = o.time, samples = 128, sStep = Math.floor(time.length / samples), rot = -t * 1.5, cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i < samples; i++) {
      const v = ((time[i * sStep] - 128) / 128) * sens, ang = (i / samples) * Math.PI * 2, r = 72 + v * 55;
      const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      pts[i * 2] = cx + x * cr - y * sr; pts[i * 2 + 1] = cy + x * sr + y * cr;
    }
    polyline(E, pts, samples, true, 1.2, 5, 0, 1, 190 / 255, 0.6);
  }
  function wmp(ctx, o) {
    if (debug.off || !ctx || !o || !o.freq || !o.time) return false;
    const started = performance.now();
    const W = ctx.canvas.width, H = ctx.canvas.height;
    const E = wmpEngine(W, H);
    if (!E) return false;
    const gl = E.gl, random = !!o.slots;
    // Un preajuste nuevo empieza en negro (como _setWmpPreset); en RANDOM la estela se hereda.
    if (!random && o.preset !== W_.lastPreset) { peaks.fill(0); hold.fill(0); fade(E, 0); }
    W_.lastPreset = o.preset;
    begin(E);
    let fog = WMP_FOG[o.preset] || WMP_FOG[0], scopeBg = 0;
    if (random) {
      fade(E, trailK(o.trails * 0.55));
      const s = o.slots[o.slots.length - 1];
      if (s) { const a = WMP_FOG[s.from] || fog, b = WMP_FOG[s.to] || fog, k = clamp(s.blend, 0, 1); fog = [0, 1, 2].map(i => (a[i] + (b[i] - a[i]) * k) | 0); }
      if (!o.slots.length) drawMorph(E, o, o.preset, o.preset, 0);
      else for (const slot of o.slots) drawMorph(E, o, slot.from, slot.to, slot.blend);
    } else {
      switch (o.preset) {
        case 0: fade(E, 0); drawScope(E, o); scopeBg = 1; break;
        case 1: fade(E, 0); drawFire(E, o); break;
        case 2: fade(E, trailK(o.trails)); drawOcean(E, o); break;
        default: fade(E, trailK(o.trails)); drawAlchemy(E, o); break;
      }
    }
    stats.wmp.instances = E.n;
    flush(E, E.F, E.F.lin ? 1 : 0);
    // Cuadro final: memoria + fondo, curva suave en los altos, sRGB.
    bindTarget(E, null);
    bindFullProgram(E, E.comp);
    const u = E.comp.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, E.F.tex); gl.uniform1i(u.uF, 0);
    gl.uniform2f(u.uRes, W, H);
    gl.uniform3f(u.uFog, fog[0] / 255, fog[1] / 255, fog[2] / 255);
    const idleFog = WMP_FOG[o.preset] || WMP_FOG[0], pulse = 0.45 + 0.55 * Math.abs(Math.sin(o.t * 0.4));
    gl.uniform4f(u.uIdle, Math.min(255, idleFog[0] * 5) / 255, Math.min(255, idleFog[1] * 5) / 255, Math.min(255, idleFog[2] * 5) / 255, o.rms < 0.018 ? 0.18 * pulse : 0);
    gl.uniform1i(u.uLin, E.F.lin ? 1 : 0);
    gl.uniform1i(u.uScope, scopeBg);
    drawFull(E);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.shadowBlur = 0;
    ctx.drawImage(E.canvas, 0, 0, W, H);
    ctx.restore();
    if (E.lost) return false;
    stats.wmp.gl = true;
    avg(stats.wmp, performance.now() - started);
    return true;
  }

  // Soltar la gráfica al salir del módulo.
  function release(which) {
    if ((which === 'sono' || which === 'all') && SE) { dropEngine(SE); SE = null; sonoBaked = false; }
    if ((which === 'wmp' || which === 'all') && WE) { dropEngine(WE); WE = null; W_.lastPreset = -1; }
  }

  window.flipSono = {
    bands, logBins, peakOf, hear, analytic, fieldCPU, fieldValue, fieldParams, sono, wmp, release, debug,
    plan: (n, sr, fft, f0 = 30, f1 = 16000) => planOf(n, sr, fft, f0, f1),
    curve: (audio, W, H) => { const n = curveOf(audio, W, H); return { n, pts: Array.from(curveBuf.subarray(0, n * 2)) }; },
    hueBaked: () => sonoBaked,
    state: () => ({ sono: { ...stats.sono, ms: +stats.sono.ms.toFixed(3), alive: !!SE, curve: SE ? SE.lastCurve : 0 }, wmp: { ...stats.wmp, ms: +stats.wmp.ms.toFixed(3), alive: !!WE } }),
  };
})();
// ── Audio field generation ────────────────────────────────────────────
let sonoField, sonoColumns, sonoDiagonals;
function generateSonoField(amp, pitchNorm, blowStr, t, audio) {
  if (!sonoColumns || sonoColumns.length !== DSI_W || sonoField.length !== DSI_W * DSI_H) {
    sonoField = new Float32Array(DSI_W * DSI_H);
    sonoColumns = new Float64Array(DSI_W);
    sonoDiagonals = new Float64Array(DSI_W + DSI_H - 1);
  }
  const field = sonoField;
  // Sin gráfica, el mismo campo que pinta sono.js (espectro y trazo X-Y), en el procesador.
  if (audio && window.flipSono) return flipSono.fieldCPU(field, DSI_W, DSI_H, audio, t);
  const sf = 0.035 + pitchNorm * 0.13;    // spatial freq
  const cx = DSI_W / 2, cy = DSI_H / 2;
  const ampScale = 0.25 + amp * 0.75;
  for (let x = 0; x < DSI_W; x++) sonoColumns[x] = Math.sin(x * sf + t * 2);
  for (let i = 0; i < sonoDiagonals.length; i++) sonoDiagonals[i] = Math.sin(i * sf * 0.8 - t * 1.9) * 0.55;

  for (let y = 0; y < DSI_H; y++) {
    const rowWave = Math.sin(y * sf * 0.75 + t * 1.4);
    for (let x = 0; x < DSI_W; x++) {
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Layered sine wave interference
      let v = sonoColumns[x] * rowWave;
      v +=    sonoDiagonals[x + y];
      v +=    Math.sin(dist * sf * 1.3         - t * 2.6) * 0.4;

      // Blow: concentric expanding rings
      if (blowStr > 0.02) {
        v += Math.sin(dist * 0.28 - t * 4.5) * blowStr * 1.8;
      }

      // Normalize ~(-3,3) → (0,1) modulated by amplitude
      field[y * DSI_W + x] = Math.max(0, Math.min(1, (v + 2.8) / 5.6 * ampScale));
    }
  }
  return field;
}

// ── Dos tintas a partir del campo de sonido ──────────────────────────────────
function renderSonoFlip(field, audio, chaosN) {
  const p = _getPal(false);
  const [PR, PG, PB] = p.paper, [IR, IG, IB] = p.ink;
  const { bassE, midE, trebE } = audio;

  for (let y = 0; y < DSI_H; y++) {
    const row8 = (y & 7) << 3;
    for (let x = 0; x < DSI_W; x++) {
      const i4  = (y * DSI_W + x) << 2;
      const gray = field[y * DSI_W + x] * 255;
      const isInk = gray < BAYER8[row8 + (x & 7)];
      let r = isInk ? IR : PR, g = isInk ? IG : PG, b = isInk ? IB : PB;

      if (chaosN > 0) {
        const chaosMid = Math.min(1, chaosN * 2);
        const chaosHi  = Math.max(0, chaosN * 2 - 1);
        const fR = Math.min(255, bassE * 255 * 2.5);
        const fG = Math.min(255, midE  * 255 * 2.5);
        const fB = Math.min(255, trebE * 255 * 2.5);
        const hue = ((x * 7 + y * 13 + sonoT * 55) % 360) / 360;
        const [hr, hg, hb] = hslToRgb(hue, 1, 0.5);
        r = r * (1 - chaosMid) + fR * (chaosMid - chaosHi) + hr * chaosHi;
        g = g * (1 - chaosMid) + fG * (chaosMid - chaosHi) + hg * chaosHi;
        b = b * (1 - chaosMid) + fB * (chaosMid - chaosHi) + hb * chaosHi;
        r = Math.max(0, Math.min(255, r | 0));
        g = Math.max(0, Math.min(255, g | 0));
        b = Math.max(0, Math.min(255, b | 0));
      }
      lowBuf[i4] = r; lowBuf[i4+1] = g; lowBuf[i4+2] = b; lowBuf[i4+3] = 255;
    }
  }
  ctxS.putImageData(new ImageData(lowBuf, DSI_W, DSI_H), 0, 0);
  ctxSonoFlip.drawImage(small, 0, 0, OUT_W, OUT_H);
  ctxSonoFlip.drawImage(scanCvs, 0, 0);
}

// ── Warp a sono field vertically using the scope waveform ─────────────
function warpFieldByWave(field, timeData, strength) {
  const result = new Float32Array(DSI_W * DSI_H);
  const sLen = timeData.length;
  for (let y = 0; y < DSI_H; y++) {
    for (let x = 0; x < DSI_W; x++) {
      const si = Math.min(sLen - 1, Math.floor(x / DSI_W * sLen));
      const wv = (timeData[si] - 128) / 128; // –1..1
      const dy = Math.round(wv * DSI_H * 0.22 * strength);
      const sy = Math.max(0, Math.min(DSI_H - 1, y - dy));
      result[y * DSI_W + x] = field[sy * DSI_W + x];
    }
  }
  return result;
}

// ── SCOPE render → sonoScopeCvs (offscreen, for blend support) ────────
function renderSonoScope(timeData, sens) {
  const cx = ctxSonoScope;
  cx.imageSmoothingEnabled = false;
  cx.fillStyle = '#000';
  cx.fillRect(0, 0, OUT_W, OUT_H);
  // Grid
  cx.strokeStyle = '#002200'; cx.lineWidth = 1;
  for (let x = 0; x <= OUT_W; x += OUT_W / 8)  { cx.beginPath(); cx.moveTo(x, 0); cx.lineTo(x, OUT_H); cx.stroke(); }
  for (let y = 0; y <= OUT_H; y += OUT_H / 6)  { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(OUT_W, y); cx.stroke(); }
  // Waveform
  const step = OUT_W / timeData.length;
  cx.strokeStyle = '#00ff41'; cx.lineWidth = 2;
  cx.shadowColor = '#00ff41'; cx.shadowBlur = 8;
  cx.beginPath();
  for (let i = 0; i < timeData.length; i++) {
    const v = ((timeData[i] - 128) / 128) * sens;
    const y = OUT_H / 2 + v * OUT_H / 2 * 0.82;
    i === 0 ? cx.moveTo(0, y) : cx.lineTo(i * step, y);
  }
  cx.stroke(); cx.shadowBlur = 0;
  // Scanlines
  cx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < OUT_H; y += 2) cx.fillRect(0, y, OUT_W, 1);
}

// ── SCOPE render with SONO organic noise on the waveform line ─────────
// sonoField: the current sono field Float32Array (DSI_W×DSI_H)
// noiseStr: 0=no noise, 1=full noise
function renderSonoScopeBlended(timeData, sens, sonoField, noiseStr) {
  const cx = ctxSonoScope;
  cx.imageSmoothingEnabled = false;
  cx.fillStyle = '#000';
  cx.fillRect(0, 0, OUT_W, OUT_H);
  // Grid
  cx.strokeStyle = '#002200'; cx.lineWidth = 1;
  for (let x = 0; x <= OUT_W; x += OUT_W / 8)  { cx.beginPath(); cx.moveTo(x, 0); cx.lineTo(x, OUT_H); cx.stroke(); }
  for (let y = 0; y <= OUT_H; y += OUT_H / 6)  { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(OUT_W, y); cx.stroke(); }
  // Waveform with SONO-field noise baked into the line
  const step = OUT_W / timeData.length;
  const glowStr = 8 + noiseStr * 18;
  cx.strokeStyle = '#00ff41'; cx.lineWidth = 1.5 + noiseStr * 1.5;
  cx.shadowColor = '#00ff41'; cx.shadowBlur = glowStr;
  cx.beginPath();
  for (let i = 0; i < timeData.length; i++) {
    const v = ((timeData[i] - 128) / 128) * sens;
    const baseY = OUT_H / 2 + v * OUT_H / 2 * 0.82;
    // Sample sono field to add organic squiggle
    const fx = Math.min(DSI_W - 1, Math.floor(i / timeData.length * DSI_W));
    const normY = Math.max(0, Math.min(1, (baseY / OUT_H)));
    const fy = Math.min(DSI_H - 1, Math.floor(normY * DSI_H));
    const sv = sonoField[fy * DSI_W + fx]; // 0..1
    const noise = (sv - 0.5) * noiseStr * OUT_H * 0.55;
    const y = baseY + noise;
    i === 0 ? cx.moveTo(0, y) : cx.lineTo(i * step, y);
  }
  cx.stroke(); cx.shadowBlur = 0;
  // Scanlines
  cx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < OUT_H; y += 2) cx.fillRect(0, y, OUT_W, 1);
}

// ── Convert scope canvas → dos tintas clásico (hard threshold) ──────────
function renderScopeToLegacy() {
  ctxS.imageSmoothingEnabled = false;
  ctxS.drawImage(sonoScopeCvs, 0, 0, DSI_W, DSI_H);
  const { data: src } = ctxS.getImageData(0, 0, DSI_W, DSI_H);
  const p = _getPal(false);
  const [PR, PG, PB] = p.paper, [IR, IG, IB] = p.ink;
  for (let i = 0; i < DSI_W * DSI_H; i++) {
    const i4 = i << 2;
    const gray = (src[i4] * 77 + src[i4+1] * 150 + src[i4+2] * 29) >> 8;
    const isInk = gray < 128;
    lowBuf[i4]   = isInk ? IR : PR;
    lowBuf[i4+1] = isInk ? IG : PG;
    lowBuf[i4+2] = isInk ? IB : PB;
    lowBuf[i4+3] = 255;
  }
  ctxS.putImageData(new ImageData(lowBuf, DSI_W, DSI_H), 0, 0);
  ctxSonoLeg.imageSmoothingEnabled = false;
  ctxSonoLeg.drawImage(small, 0, 0, OUT_W, OUT_H);
}

// ── Convert scope canvas → ASCII (derive field from pixel luminance) ──
function renderScopeToAscii() {
  ctxS.imageSmoothingEnabled = false;
  ctxS.drawImage(sonoScopeCvs, 0, 0, DSI_W, DSI_H);
  const { data: src } = ctxS.getImageData(0, 0, DSI_W, DSI_H);
  const field = new Float32Array(DSI_W * DSI_H);
  for (let i = 0; i < DSI_W * DSI_H; i++) {
    const i4 = i << 2;
    field[i] = (src[i4] * 77 + src[i4+1] * 150 + src[i4+2] * 29) / (255 * 256);
  }
  renderSonoAscii(field, { bassE:0, midE:0, trebE:0 }, sonoChaosVal / 100);
}

// ── Dos tintas clásico (umbral fijo, sin trama) ─────────────
function renderSonoLegacy(field, audio, chaosN) {
  const p = _getPal(false);
  const [PR, PG, PB] = p.paper, [IR, IG, IB] = p.ink;
  const { bassE, midE, trebE } = audio;

  for (let y = 0; y < DSI_H; y++) {
    for (let x = 0; x < DSI_W; x++) {
      const i4  = (y * DSI_W + x) << 2;
      const gray = field[y * DSI_W + x] * 255;
      const isInk = gray < 128; // hard threshold, no dithering
      let r = isInk ? IR : PR, g = isInk ? IG : PG, b = isInk ? IB : PB;

      if (chaosN > 0) {
        const chaosMid = Math.min(1, chaosN * 2);
        const chaosHi  = Math.max(0, chaosN * 2 - 1);
        const fR = Math.min(255, bassE * 255 * 2.5);
        const fG = Math.min(255, midE  * 255 * 2.5);
        const fB = Math.min(255, trebE * 255 * 2.5);
        const hue = ((x * 7 + y * 13 + sonoT * 55) % 360) / 360;
        const [hr, hg, hb] = hslToRgb(hue, 1, 0.5);
        r = r * (1 - chaosMid) + fR * (chaosMid - chaosHi) + hr * chaosHi;
        g = g * (1 - chaosMid) + fG * (chaosMid - chaosHi) + hg * chaosHi;
        b = b * (1 - chaosMid) + fB * (chaosMid - chaosHi) + hb * chaosHi;
        r = Math.max(0, Math.min(255, r | 0));
        g = Math.max(0, Math.min(255, g | 0));
        b = Math.max(0, Math.min(255, b | 0));
      }
      lowBuf[i4] = r; lowBuf[i4+1] = g; lowBuf[i4+2] = b; lowBuf[i4+3] = 255;
    }
  }
  ctxS.putImageData(new ImageData(lowBuf, DSI_W, DSI_H), 0, 0);
  ctxSonoLeg.drawImage(small, 0, 0, OUT_W, OUT_H);
  // No scanlines for legacy pure pixel art look
}

// ── ASCII render from sono field ──────────────────────────────────────
function renderSonoAscii(field, audio, chaosN) {
  const p = _getPal(false);
  const { bassE, midE, trebE } = audio;
  const grad  = ASCII_GRADIENTS.normal;
  const nChars= grad.length;
  const cols  = 80;
  const rows  = Math.round(cols * OUT_H / OUT_W);
  const cW    = OUT_W / cols;
  const cH    = OUT_H / rows;
  const sFW   = DSI_W / cols;
  const sFH   = DSI_H / rows;

  ctxSonoAsc.fillStyle = '#000';
  ctxSonoAsc.fillRect(0, 0, OUT_W, OUT_H);
  const fontSize = Math.max(4, Math.floor(cH * 0.92));
  ctxSonoAsc.font = `bold ${fontSize}px monospace`;
  ctxSonoAsc.textBaseline = 'top';
  ctxSonoAsc.imageSmoothingEnabled = false;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0, cnt = 0;
      const x0 = Math.floor(c * sFW),  x1 = Math.min(Math.ceil((c+1)*sFW), DSI_W);
      const y0 = Math.floor(r * sFH),  y1 = Math.min(Math.ceil((r+1)*sFH), DSI_H);
      for (let py = y0; py < y1; py++)
        for (let px = x0; px < x1; px++)
          sum += field[py * DSI_W + px], cnt++;
      const v  = cnt ? sum / cnt : 0;
      const ci = Math.min(Math.floor(v * nChars), nChars - 1);
      if (ci < 2) continue;
      const ch = grad[ci];

      if (chaosN < 0.01) {
        ctxSonoAsc.fillStyle = `rgb(${p.ink})`;
      } else {
        const chaosMid = Math.min(1, chaosN * 2);
        const chaosHi  = Math.max(0, chaosN * 2 - 1);
        const fR = Math.min(255, bassE * 255 * 2.5);
        const fG = Math.min(255, midE  * 255 * 2.5);
        const fB = Math.min(255, trebE * 255 * 2.5);
        const hue = ((c * 11 + r * 17 + sonoT * 35) % 360) / 360;
        const [hr, hg, hb] = hslToRgb(hue, 1, 0.5);
        let cr = p.ink[0], cg = p.ink[1], cb = p.ink[2];
        cr = cr*(1-chaosMid) + fR*(chaosMid-chaosHi) + hr*chaosHi;
        cg = cg*(1-chaosMid) + fG*(chaosMid-chaosHi) + hg*chaosHi;
        cb = cb*(1-chaosMid) + fB*(chaosMid-chaosHi) + hb*chaosHi;
        ctxSonoAsc.fillStyle = `rgb(${cr|0},${cg|0},${cb|0})`;
      }
      ctxSonoAsc.fillText(ch, c * cW, r * cH);
    }
  }
}

// ── Format mm:ss ──────────────────────────────────────────────────────
function fmtTime(s) {
  if (!isFinite(s)) return '0:00';
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m + ':' + String(ss).padStart(2, '0');
}

// ── SONO render loop ──────────────────────────────────────────────────
function sonoLoop(ts) {
  if (!sonoRunning) return;
  if (sonoLastRAF) sonoT += (ts - sonoLastRAF) / 1000;
  sonoLastRAF = ts;

  const audio  = analyzeAudio();
  const chaosN = sonoChaosVal / 100;
  const mixN   = sonoMixVal   / 100;
  const sens   = 1.0;

  // Update SONO file progress bar
  if (sonoFileLoaded && sonoAudioEl.src) {
    const cur = sonoAudioEl.currentTime, dur = sonoAudioEl.duration;
    document.getElementById('sonoProgFill').style.width = (isFinite(dur) && dur > 0 ? (cur / dur) * 100 : 0) + '%';
    document.getElementById('sonoProgTime').textContent = fmtTime(cur);
    document.getElementById('sonoProgDur').textContent  = fmtTime(dur);
  }

  ctxSono.globalAlpha = 1;

  // La gráfica (sono.js) pinta el cuadro entero, giro de color incluido; sin ella, el procesador.
  const gpuDrawn = !!(window.flipSono && flipSono.sono(ctxSono, { preset: sonoPreset, mix: mixN, chaos: chaosN, hue: sonoHueDeg(), blend: sonoBlendMode, audio, t: sonoT, pal: _getPal(false), bayer: BAYER8, grad: ASCII_GRADIENTS.normal }));
  if (gpuDrawn) { /* ya está en el lienzo */ } else if (sonoPreset === 1) {
    // ── SCOPE ↔ SONO DUAL MODE ─────────────────────────────────────────
    // sonoMixVal slider: 0=pure scope  50=both interact  100=pure sono
    const scopeN = 1.0 - mixN;  // scope weight
    const sonoN  = mixN;         // sono weight

    // Shared trail: both signals leave ghosting in the same canvas
    if (mixN > 0.02 && mixN < 0.98) {
      const fadeA = 0.10 + mixN * 0.12; // very soft — 0.10 at scope-heavy, 0.22 at sono-heavy
      ctxSono.fillStyle = `rgba(0,0,0,${fadeA.toFixed(2)})`;
      ctxSono.fillRect(0, 0, OUT_W, OUT_H);
    } else {
      ctxSono.fillStyle = '#000';
      ctxSono.fillRect(0, 0, OUT_W, OUT_H);
    }

    // Generate sono field (shared between both render paths)
    const rawField = generateSonoField(audio.amp, audio.pitchNorm, audio.blowStr, sonoT, audio);

    // SCOPE LINE — boosted amplitude + sono organic noise on the line
    if (scopeN > 0.01) {
      const ampMod  = 1.0 + sonoN * audio.amp * 4.0;
      const noiseStr = sonoN * 0.85; // how much sono field warps the scope line
      if (noiseStr > 0.02) {
        renderSonoScopeBlended(audio.timeData, sens * ampMod, rawField, noiseStr);
      } else {
        renderSonoScope(audio.timeData, sens * ampMod);
      }
      ctxSono.globalAlpha = scopeN;
      ctxSono.drawImage(sonoScopeCvs, 0, 0);
      ctxSono.globalAlpha = 1;
    }

    // SONO FIELD — geometry displaced by scope waveform
    if (sonoN > 0.01) {
      const warpStr = scopeN * 0.75; // how much scope waveform bends the sono field
      const field = warpStr > 0.02 ? warpFieldByWave(rawField, audio.timeData, warpStr) : rawField;
      if (sonoBlendMode === 'flip') {
        renderSonoLegacy(field, audio, chaosN);
        ctxSono.globalAlpha = sonoN;
        ctxSono.drawImage(sonoLegCvs, 0, 0);
      } else {
        renderSonoAscii(field, audio, chaosN);
        ctxSono.globalAlpha = sonoN;
        ctxSono.drawImage(sonoAscCvs, 0, 0);
      }
      ctxSono.globalAlpha = 1;
    }
  } else {
    // SONO mode
    const field = generateSonoField(audio.amp, audio.pitchNorm, audio.blowStr, sonoT, audio);

    // Base layer: SONO visualization always rendered first
    if (mixN < 0.99) {
      renderSonoFlip(field, audio, chaosN);
      ctxSono.globalAlpha = 1;
      ctxSono.drawImage(sonoFlipCvs, 0, 0);
    } else {
      ctxSono.fillStyle = '#000';
      ctxSono.fillRect(0, 0, OUT_W, OUT_H);
    }

    // Blend layer on top
    if (mixN > 0.01) {
      if (sonoBlendMode === 'flip') {
        renderSonoLegacy(field, audio, chaosN);
        ctxSono.globalAlpha = mixN;
        ctxSono.drawImage(sonoLegCvs, 0, 0);
        ctxSono.globalAlpha = 1;
      } else {
        renderSonoAscii(field, audio, chaosN);
        ctxSono.globalAlpha = mixN;
        ctxSono.drawImage(sonoAscCvs, 0, 0);
        ctxSono.globalAlpha = 1;
      }
    }
  }
  // El filtro de la pantalla gira solo lo que el cuadro no trae girado (y solo se toca si cambia).
  const hueLeft = sonoHueLeft();
  if (hueLeft !== sonoLoop._hue) { sonoLoop._hue = hueLeft; sonoCvs.style.filter = hueLeft > 0 ? `hue-rotate(${hueLeft}deg)` : ''; }

  // Amp dot
  // El piloto sube por escalones y solo se toca cuando cambia: escribirle un color distinto en
  // cada cuadro obligaba a recalcular estilos y repintar 60 o 120 veces por segundo.
  const step = Math.round(Math.min(1, audio.amp * 2) * 6);
  if (step !== sonoLoop._lamp && ts - (sonoLoop._lampT || 0) > 70) {
    sonoLoop._lamp = step; sonoLoop._lampT = ts;
    const lum = Math.round(step * 42.5);
    const dot  = document.getElementById('sonoAmpDot');
    dot.style.background  = `rgb(${lum},${lum >> 1},0)`;
    dot.style.boxShadow   = lum > 60 ? `0 0 ${lum >> 2}px rgba(255,${lum>>1},0,.7)` : 'none';
  }

  scheduleFrame(sonoLoop);
}
