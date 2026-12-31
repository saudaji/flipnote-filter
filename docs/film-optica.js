// FLIP · FILM — la óptica delante de la película: resplandor del objetivo y filtro difusor.
//
// Antes de que la luz llegue a la emulsión (etapa A de film.js) pasa por el vidrio:
//   · DIFUSIÓN (0…10, de fábrica 0): un filtro difusor delante del objetivo. Parte del haz cruza el
//     vidrio limpio sin desviarse (los bordes conservan su sitio y su filo: no es un desenfoque) y el
//     resto se dispersa en un cono de escala media, bajando el microcontraste y abriendo las luces en
//     un cojín suave sin faldas lejanas ni velo en las sombras.
//   · RESPLANDOR (0…10, de fábrica 0): la función de dispersión de punto de un objetivo real (núcleo
//     estrecho de aberración esférica + faldas medias y anchas de dispersión entre lentes) más un velo
//     global muy leve proporcional a la luz media de todo el cuadro (el reflejo en el barrilete).
//
// Las dos operan en luz lineal de la escena, en blanco neutro (las tres componentes por igual) y
// conservando la energía: toda luz que va al halo o al velo sale del haz directo ((1 − s) · L + S = L
// en media). Así un gris liso sin luces no se mueve ni medio escalón aunque el mando vaya al tope, y en
// una escena real solo florecen las luces de verdad (que en lineal brillan decenas de veces más que los
// medios tonos), dejando quietas las sombras a valores bajos. Después, en la etapa B de film.js, la
// halación rebota en el soporte y tiñe de rojo el borde pegado a la luz; más afuera queda la falda
// neutra de la lente: los dos fenómenos conviven y se distinguen a simple vista.
//
// Escala y formato: los anchos van en fracción del lado mayor del cuadro (visor, foto y vídeo dan el
// mismo aspecto). En una cámara real la focal crece con el formato para cubrir el mismo campo, lo que
// cancela en primer orden el cambio de tamaño de película; queda un efecto físico de segundo orden:
// los objetivos de cine chico trabajan muy abiertos y con muchos grupos (más aberración y reflejos
// relativos al cuadrito), mientras que en formato grande se cierra el diafragma y los esquemas son
// simples (resplandor ∝ (36 / mm)^0,22). El filtro difusor desvía por difracción en sus microgotas un
// ángulo casi fijo por campo visual, con apenas una leve modulación de pupila ((36 / mm)^0,08).
//
// Corre en WebGL 1 (y dentro del contexto WebGL 2 de FILM sin copias), con pirámide separable a
// resolución reducida (media precisión flotante o RGBA de 8 bits codificado en raíz si el aparato no
// da destinos flotantes) y alternativa en CPU / Canvas 2D sin ctx.filter. Con ambos mandos en 0 no
// corre ninguna pasada: costo cero y salida idéntica punto por punto.
(function () {
  'use strict';
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  const MAX = 10;
  const DE_FABRICA = { resplandor: 0, difusion: 0 };
  const FORMATS_MM = [5.8, 12.4, 24, 36, 70, 127];
  const ENC_TOP = 8.0;                                // tope de luz lineal al empaquetar en 8 bits sin destinos flotantes

  // Pesos por escala de la pirámide [s1: núcleo, s2: media-corta, s3: media-ancha, s4: falda ancha]; suman 1.
  const W_RESP  = [0.24, 0.22, 0.30, 0.24];
  const W_DIF   = [0.15, 0.65, 0.20, 0.00];
  const W_CROSS = [0.06, 0.30, 0.40, 0.24];           // paso sucesivo difusor → lente (la convolución ensancha un escalón)
  const BASE_SIGMAS = [0.0045, 0.013, 0.034, 0.082];  // en fracción del lado mayor, en 35 mm

  function params(resplandor, difusion, format) {
    const r = clamp(+resplandor || 0, 0, MAX) / MAX;
    const d = clamp(+difusion || 0, 0, MAX) / MAX;
    if (!(r > 0) && !(d > 0)) return null;
    const mm = format && typeof format === 'object' && format.mm ? format.mm : FORMATS_MM[clamp(format == null ? 3 : format | 0, 0, FORMATS_MM.length - 1)];
    const rScale = Math.pow(36 / mm, 0.22);
    const dScale = Math.pow(36 / mm, 0.08);
    const scale = r > 0 && d > 0 ? (r * rScale + d * dScale) / (r + d) : r > 0 ? rScale : dScale;
    const sigmas = BASE_SIGMAS.map(s => s * scale);
    const alpha = r > 0 ? 0.36 * Math.pow(r, 1.2) : 0;
    const beta  = r > 0 ? 0.010 * r * r : 0;
    const delta = d > 0 ? 0.34 * Math.pow(d, 1.15) : 0;
    const keep = (1 - alpha - beta) * (1 - delta);
    const weights = [0, 1, 2, 3].map(i => (1 - alpha - beta) * delta * W_DIF[i] + alpha * (1 - delta) * W_RESP[i] + alpha * delta * W_CROSS[i]);
    const veil = beta;
    return {
      resplandor: +(r * MAX).toFixed(4),
      difusion: +(d * MAX).toFixed(4),
      mm, rScale, dScale, scale, sigmas,
      alpha, beta, delta, keep, weights, veil,
      wide: weights[3] > 1e-6 || veil > 1e-6,
    };
  }

  // Reconstrucción de la luz lineal de escena desde un punto sRGB/gamma-2,2 [0…1] de la cámara
  // (idéntica a la entrada de la etapa A de film.js, con o sin LUCES).
  const srgbLight = c => c <= .04045 ? Math.max(0, c) / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const legacyLight = c => Math.pow(Math.max(0, c), 2.2);
  function sceneLinear(c0, c1, c2, lu, options) {
    const read = options?.entrada ? srgbLight : legacyLight;
    let r = read(c0), g = read(c1), b = read(c2);
    if (options?.entrada && options.protegida) return [r, g, b];
    if (lu) {
      const m = Math.max(r, g, b), mc = Math.max(c0, c1, c2), nc = Math.min(c0, c1, c2);
      const pure = mc > 1e-6 ? 1 - nc / mc : 0;
      const br = Math.min(1, m + (0.2126 * r + 0.7152 * g + 0.0722 * b - m) * lu.look * (1 - smooth(0.65, 0.85, pure)));
      const t = br - lu.k;
      if (options?.foco && lu.foco && !options.protegida && br > lu.foco[0]) {
        const B = lu.k + t / (1 - t / lu.w), a = B - lu.foco[1], z = 24 * a / (lu.foco[2] + 11 * a);
        const f = (B + (lu.foco[3] - B) * z * z) / br;
        r *= f; g *= f; b *= f;
      } else if (t > 0) { const f = (lu.k + t / Math.max(1e-4, 1 - t / lu.w)) / br; r *= f; g *= f; b *= f; }
    } else {
      const over = smooth(0.9, 1.0, Math.max(c0, c1, c2));
      const f = 1 + 7 * over * over * over;
      r *= f; g *= f; b *= f;
    }
    return [r, g, b];
  }

  // ── Referencia en CPU y alternativa sin WebGL (sin ctx.filter) ──────────────────────────────────
  // Desenfoque gaussiano 1D separable con frontera reflejada de media muestra: conserva al 100 % tanto
  // un gris uniforme como la suma total de energía del cuadro, incluso con luces pegadas a la orilla.
  function reflectIx(i, n) {
    while (i < 0 || i >= n) i = i < 0 ? -1 - i : 2 * n - 1 - i;
    return i;
  }
  function gaussianKernel(sigma) {
    const s = Math.max(0.35, sigma), rad = clamp(Math.ceil(s * 3.1), 1, 24);
    const w = new Float64Array(2 * rad + 1);
    let sum = 0;
    for (let i = -rad; i <= rad; i++) { const v = Math.exp(-(i * i) / (2 * s * s)); w[i + rad] = v; sum += v; }
    for (let i = 0; i < w.length; i++) w[i] /= sum;
    return { w, rad };
  }
  function blur2D(src, w, h, sigX, sigY) {
    const kx = gaussianKernel(sigX), ky = gaussianKernel(sigY);
    const tmp = new Float32Array(w * h * 3), out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sr = 0, sg = 0, sb = 0;
        for (let k = -kx.rad; k <= kx.rad; k++) {
          const wk = kx.w[k + kx.rad], o = (row + reflectIx(x + k, w)) * 3;
          sr += wk * src[o]; sg += wk * src[o + 1]; sb += wk * src[o + 2];
        }
        const d = (row + x) * 3; tmp[d] = sr; tmp[d + 1] = sg; tmp[d + 2] = sb;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sr = 0, sg = 0, sb = 0;
        for (let k = -ky.rad; k <= ky.rad; k++) {
          const wk = ky.w[k + ky.rad], o = (reflectIx(y + k, h) * w + x) * 3;
          sr += wk * tmp[o]; sg += wk * tmp[o + 1]; sb += wk * tmp[o + 2];
        }
        const d = (y * w + x) * 3; out[d] = sr; out[d + 1] = sg; out[d + 2] = sb;
      }
    }
    return out;
  }
  function downsample2x(src, sw, sh) {
    const dw = Math.max(2, sw >> 1), dh = Math.max(2, sh >> 1), out = new Float32Array(dw * dh * 3);
    for (let y = 0; y < dh; y++) {
      const y0 = Math.min(sh - 1, Math.floor((y + 0.25) * sh / dh)), y1 = Math.min(sh - 1, Math.floor((y + 0.75) * sh / dh));
      for (let x = 0; x < dw; x++) {
        const x0 = Math.min(sw - 1, Math.floor((x + 0.25) * sw / dw)), x1 = Math.min(sw - 1, Math.floor((x + 0.75) * sw / dw));
        const a = (y0 * sw + x0) * 3, b = (y0 * sw + x1) * 3, c = (y1 * sw + x0) * 3, d = (y1 * sw + x1) * 3, o = (y * dw + x) * 3;
        out[o] = 0.25 * (src[a] + src[b] + src[c] + src[d]);
        out[o + 1] = 0.25 * (src[a + 1] + src[b + 1] + src[c + 1] + src[d + 1]);
        out[o + 2] = 0.25 * (src[a + 2] + src[b + 2] + src[c + 2] + src[d + 2]);
      }
    }
    return { data: out, w: dw, h: dh };
  }
  function sampleBilinear(buf, bw, bh, u, v, dst, o, weight) {
    const fx = clamp(u * bw - 0.5, 0, bw - 1), fy = clamp(v * bh - 0.5, 0, bh - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0, w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
    const a = (y0 * bw + x0) * 3, b = (y0 * bw + x1) * 3, c = (y1 * bw + x0) * 3, d = (y1 * bw + x1) * 3;
    dst[o] += weight * (w00 * buf[a] + w10 * buf[b] + w01 * buf[c] + w11 * buf[d]);
    dst[o + 1] += weight * (w00 * buf[a + 1] + w10 * buf[b + 1] + w01 * buf[c + 1] + w11 * buf[d + 1]);
    dst[o + 2] += weight * (w00 * buf[a + 2] + w10 * buf[b + 2] + w01 * buf[c + 2] + w11 * buf[d + 2]);
  }
  // Aplica la óptica a una matriz RGB lineal (Float32Array de w * h * 3) en CPU.
  function applyLinear(lin, w, h, options = {}) {
    const p = params(options.resplandor, options.difusion, options.format);
    if (!p) return new Float32Array(lin);
    const M = Math.max(w, h), shift1 = Math.max(1, Math.floor(Math.log2(Math.max(2, p.sigmas[0] * M / 2.2))));
    let cur = { data: lin, w, h };
    for (let s = 0; s < shift1; s++) cur = downsample2x(cur.data, cur.w, cur.h);
    const levels = [];
    let prevSig = 0;
    const count = p.wide ? 4 : 3;
    for (let i = 0; i < count; i++) {
      if (i > 0) cur = downsample2x(cur.data, cur.w, cur.h);
      const targetPx = p.sigmas[i] * M, stepPx = Math.sqrt(Math.max(0.25, targetPx * targetPx - prevSig * prevSig));
      cur = { data: blur2D(cur.data, cur.w, cur.h, stepPx * cur.w / w, stepPx * cur.h / h), w: cur.w, h: cur.h };
      levels.push(cur);
      prevSig = targetPx;
    }
    let mr = 0, mg = 0, mb = 0;
    if (p.veil > 0) {
      const last = levels[levels.length - 1], n = last.w * last.h;
      for (let i = 0; i < n * 3; i += 3) { mr += last.data[i]; mg += last.data[i + 1]; mb += last.data[i + 2]; }
      mr /= n; mg /= n; mb /= n;
    }
    // Combinar las escalas en el nivel L1 y luego interpolar a resolución completa (igual que en GPU)
    const L1 = levels[0], comb = new Float32Array(L1.w * L1.h * 3);
    for (let y = 0; y < L1.h; y++) {
      const v = (y + 0.5) / L1.h;
      for (let x = 0; x < L1.w; x++) {
        const u = (x + 0.5) / L1.w, o = (y * L1.w + x) * 3;
        comb[o] = p.weights[0] * L1.data[o] + p.veil * mr;
        comb[o + 1] = p.weights[0] * L1.data[o + 1] + p.veil * mg;
        comb[o + 2] = p.weights[0] * L1.data[o + 2] + p.veil * mb;
        for (let i = 1; i < count; i++) {
          if (p.weights[i] > 0) sampleBilinear(levels[i].data, levels[i].w, levels[i].h, u, v, comb, o, p.weights[i]);
        }
      }
    }
    const out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w, o = (y * w + x) * 3;
        out[o] = p.keep * lin[o]; out[o + 1] = p.keep * lin[o + 1]; out[o + 2] = p.keep * lin[o + 2];
        sampleBilinear(comb, L1.w, L1.h, u, v, out, o, 1);
      }
    }
    return out;
  }

  const api = { MAX, DE_FABRICA, FORMATS_MM, ENC_TOP, W_RESP, W_DIF, BASE_SIGMAS, params, sceneLinear, applyLinear };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ══ MOTOR EN LA GRÁFICA (WebGL 1 / WebGL 2) + ALTERNATIVA 2D ═══════════════════════════════════
  // Sombreadores en GLSL ES 1.00 puro: compilan igual en WebGL 1 (Safari, aparatos sin WebGL 2) y
  // dentro del contexto WebGL 2 de FILM sin cambiar de versión ni copiar píxeles por la CPU.
  const VERT = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const COMMON = `
    precision highp float;
    varying vec2 vUv;
    uniform float uEnc;
    vec2 refl(vec2 u) { u = abs(u); return 1.0 - abs(u - 1.0); }
    vec3 dec(vec3 c) { return uEnc > 0.0 ? uEnc * c * c : c; }
    vec4 enc(vec3 c) { vec3 p = max(c, vec3(0.0)); return vec4(uEnc > 0.0 ? sqrt(min(p / uEnc, vec3(1.0))) : p, 1.0); }`;
  const EXTRACT_HEAD = COMMON + `
    uniform sampler2D uSrc; uniform vec4 uCrop; uniform vec2 uSub; uniform float uMirror;`;
  const EXTRACT_PLAIN = EXTRACT_HEAD + `
    vec3 linAt(vec2 uv) {
      vec2 q = clamp(uv, 0.0, 1.0);
      vec3 c = texture2D(uSrc, uCrop.xy + vec2(uMirror > 0.5 ? 1.0 - q.x : q.x, q.y) * uCrop.zw).rgb;
      vec3 lin = pow(max(c, vec3(0.0)), vec3(2.2));
      float over = smoothstep(0.9, 1.0, max(c.r, max(c.g, c.b)));
      return lin * (1.0 + 7.0 * over * over * over);
    }
    void main() {
      vec2 d = uSub * 0.25;
      vec3 s = 0.25 * (linAt(vUv + vec2(-d.x, -d.y)) + linAt(vUv + vec2(d.x, -d.y)) + linAt(vUv + vec2(-d.x, d.y)) + linAt(vUv + vec2(d.x, d.y)));
      gl_FragColor = enc(s);
    }`;
  const EXTRACT_LUCES = EXTRACT_HEAD + `
    uniform vec3 uLuces;
    vec3 linAt(vec2 uv) {
      vec2 q = clamp(uv, 0.0, 1.0);
      vec3 c = texture2D(uSrc, uCrop.xy + vec2(uMirror > 0.5 ? 1.0 - q.x : q.x, q.y) * uCrop.zw).rgb;
      vec3 lin = pow(max(c, vec3(0.0)), vec3(2.2));
      float m = max(lin.r, max(lin.g, lin.b));
      float pure = 1.0 - min(c.r, min(c.g, c.b)) / max(max(c.r, max(c.g, c.b)), 1e-6);
      float b = min(1.0, m + (dot(lin, vec3(0.2126, 0.7152, 0.0722)) - m) * uLuces.z * (1.0 - smoothstep(0.65, 0.85, pure)));
      float t = b - uLuces.x;
      if (t > 0.0) lin *= (uLuces.x + t / max(1e-4, 1.0 - t / uLuces.y)) / b;
      return lin;
    }
    void main() {
      vec2 d = uSub * 0.25;
      vec3 s = 0.25 * (linAt(vUv + vec2(-d.x, -d.y)) + linAt(vUv + vec2(d.x, -d.y)) + linAt(vUv + vec2(-d.x, d.y)) + linAt(vUv + vec2(d.x, d.y)));
      gl_FragColor = enc(s);
    }`;
  const DOWN = COMMON + `
    uniform sampler2D uTex; uniform vec2 uSub;
    void main() {
      vec2 d = uSub * 0.25;
      vec3 s = 0.25 * (dec(texture2D(uTex, refl(vUv + vec2(-d.x, -d.y))).rgb) + dec(texture2D(uTex, refl(vUv + vec2(d.x, -d.y))).rgb)
                     + dec(texture2D(uTex, refl(vUv + vec2(-d.x, d.y))).rgb)  + dec(texture2D(uTex, refl(vUv + vec2(d.x, d.y))).rgb));
      gl_FragColor = enc(s);
    }`;
  // Desenfoque gaussiano 1D separable con frontera reflejada (hasta σ ≈ 4,8 puntos sin truncamiento).
  const BLUR = COMMON + `
    uniform sampler2D uTex; uniform vec2 uStep; uniform float uSigma;
    void main() {
      vec3 sum = vec3(0.0); float total = 0.0, inv2 = -0.5 / max(0.12, uSigma * uSigma);
      for (int i = -14; i <= 14; i++) {
        float fi = float(i), w = exp(fi * fi * inv2);
        sum += w * dec(texture2D(uTex, refl(vUv + fi * uStep)).rgb);
        total += w;
      }
      gl_FragColor = enc(sum / total);
    }`;
  // Media global exacta del cuadro en una pasada de 1 × 1 (sin leer la GPU desde la CPU).
  const MEAN = COMMON + `
    uniform sampler2D uTex; uniform vec2 uGrid;
    void main() {
      vec3 sum = vec3(0.0); float n = 0.0;
      for (int y = 0; y < 32; y++) {
        if (float(y) >= uGrid.y) break;
        for (int x = 0; x < 32; x++) {
          if (float(x) >= uGrid.x) break;
          sum += dec(texture2D(uTex, (vec2(float(x), float(y)) + 0.5) / uGrid).rgb);
          n += 1.0;
        }
      }
      gl_FragColor = enc(sum / max(1.0, n));
    }`;
  // Suma de las escalas con suavizado de 4 lecturas en las más gruesas (sin costuras bilineales).
  const COMBINE = COMMON + `
    uniform sampler2D uS1, uS2, uS3, uS4, uVm;
    uniform vec4 uW; uniform float uVeil;
    uniform vec2 uD2, uD3, uD4;
    vec3 tent(sampler2D t, vec2 uv, vec2 d) {
      return 0.25 * (dec(texture2D(t, refl(uv + vec2(-d.x, -d.y))).rgb) + dec(texture2D(t, refl(uv + vec2(d.x, -d.y))).rgb)
                   + dec(texture2D(t, refl(uv + vec2(-d.x, d.y))).rgb)  + dec(texture2D(t, refl(uv + vec2(d.x, d.y))).rgb));
    }
    void main() {
      vec3 s = uW.x * dec(texture2D(uS1, vUv).rgb);
      if (uW.y > 0.0) s += uW.y * tent(uS2, vUv, uD2);
      if (uW.z > 0.0) s += uW.z * tent(uS3, vUv, uD3);
      if (uW.w > 0.0) s += uW.w * tent(uS4, vUv, uD4);
      if (uVeil > 0.0) s += uVeil * dec(texture2D(uVm, vec2(0.5)).rgb);
      gl_FragColor = enc(s);
    }`;
  // Composición autónoma (para probar o usar en WebGL 1 puro fuera de film.js, y para medir luz lineal en GPU).
  const STANDALONE = EXTRACT_HEAD + `
    uniform sampler2D uOpt; uniform vec2 uOptK; uniform float uPack16, uSrgb;
    uniform vec3 uLuces; uniform float uHasLuces;
    vec3 linFull(vec2 uv) {
      vec3 c = texture2D(uSrc, uCrop.xy + vec2(uMirror > 0.5 ? 1.0 - uv.x : uv.x, uv.y) * uCrop.zw).rgb;
      vec3 lin = pow(max(c, vec3(0.0)), vec3(2.2));
      if (uHasLuces > 0.5) {
        float m = max(lin.r, max(lin.g, lin.b));
        float pure = 1.0 - min(c.r, min(c.g, c.b)) / max(max(c.r, max(c.g, c.b)), 1e-6);
        float b = min(1.0, m + (dot(lin, vec3(0.2126, 0.7152, 0.0722)) - m) * uLuces.z * (1.0 - smoothstep(0.65, 0.85, pure)));
        float t = b - uLuces.x;
        if (t > 0.0) lin *= (uLuces.x + t / max(1e-4, 1.0 - t / uLuces.y)) / b;
      } else {
        float over = smoothstep(0.9, 1.0, max(c.r, max(c.g, c.b)));
        lin *= 1.0 + 7.0 * over * over * over;
      }
      return lin;
    }
    void main() {
      vec3 lin = linFull(vUv);
      if (uOptK.x < 0.999999) {
        vec3 s = texture2D(uOpt, vUv).rgb;
        if (uOptK.y > 0.0) s = uOptK.y * s * s;
        lin = lin * uOptK.x + s;
      }
      if (uPack16 > 0.5) {
        // Empaquetado lineal de luminancia + rojo/azul para lectura exacta de 16 bits en cualquier navegador (incluido Safari/WebKit)
        float y = clamp(dot(lin, vec3(0.2126, 0.7152, 0.0722)) / ${ENC_TOP.toFixed(1)}, 0.0, 1.0) * 65535.0;
        float hi = floor(y / 256.0), lo = floor(y - hi * 256.0 + 0.5);
        gl_FragColor = vec4(hi / 255.0, lo / 255.0, clamp(lin.r / ${ENC_TOP.toFixed(1)}, 0.0, 1.0), clamp(lin.b / ${ENC_TOP.toFixed(1)}, 0.0, 1.0));
        return;
      }
      if (uSrgb > 0.5) {
        vec3 n = clamp(lin, 0.0, 1.0);
        gl_FragColor = vec4(pow(n, vec3(1.0 / 2.2)), 1.0);
        return;
      }
      gl_FragColor = enc(lin);
    }`;

  const states = new WeakMap();
  const NAMES = ['p0', 'p1', 't1', 's1', 'p2', 't2', 's2', 'p3', 't3', 's3', 'p4', 't4', 's4', 'pm', 'vm', 'opt'];

  function compile(gl, frag) {
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('FILM óptica: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('FILM óptica: ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }

  function makeTex(gl) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  // Detecta el mejor destino renderizable con filtrado lineal (WebGL 2 media precisión → WebGL 1 media precisión → RGBA8 codificado).
  function probeFormat(gl, force8Bit) {
    if (!force8Bit) {
      const isGl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      const candidates = [];
      if (isGl2 && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) {
        candidates.push({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, enc: 0, backend: 'webgl2-half' });
      }
      if (!isGl2) {
        const hf = gl.getExtension('OES_texture_half_float'), hfl = gl.getExtension('OES_texture_half_float_linear');
        if (hf && hfl) {
          gl.getExtension('EXT_color_buffer_half_float');
          candidates.push({ internal: gl.RGBA, format: gl.RGBA, type: hf.HALF_FLOAT_OES, enc: 0, backend: 'webgl1-half' });
        }
      }
      for (const c of candidates) {
        const tex = makeTex(gl), fbo = gl.createFramebuffer();
        let ok = false;
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, c.internal, 4, 4, 0, c.format, c.type, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
        } catch (_) { ok = false; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(fbo); gl.deleteTexture(tex);
        if (ok) return c;
      }
    }
    return { internal: gl.RGBA, format: gl.RGBA, type: gl.UNSIGNED_BYTE, enc: ENC_TOP, backend: 'webgl-8bit' };
  }

  function stateFor(gl, force8Bit) {
    let st = states.get(gl);
    if (st && (force8Bit ? st.fmt.enc > 0 : true)) return st;
    if (st) release(gl);
    const fmt = probeFormat(gl, !!force8Bit);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const prog = {
      extract: compile(gl, EXTRACT_PLAIN),
      extractLuces: compile(gl, EXTRACT_LUCES),
      down: compile(gl, DOWN),
      blur: compile(gl, BLUR),
      mean: compile(gl, MEAN),
      combine: compile(gl, COMBINE),
    };
    const tex = {}, fbo = {}, size = {};
    for (const name of NAMES) { tex[name] = makeTex(gl); fbo[name] = gl.createFramebuffer(); size[name] = [0, 0]; }
    st = { fmt, quad, prog, tex, fbo, size };
    states.set(gl, st);
    return st;
  }

  function release(gl) {
    if (!gl) return;
    const st = states.get(gl);
    if (!st) return;
    states.delete(gl);
    try {
      for (const name of NAMES) { if (st.fbo[name]) gl.deleteFramebuffer(st.fbo[name]); if (st.tex[name]) gl.deleteTexture(st.tex[name]); }
      if (st.srcTex) gl.deleteTexture(st.srcTex);
      for (const k of Object.keys(st.prog)) if (st.prog[k] && st.prog[k].p) gl.deleteProgram(st.prog[k].p);
      if (st.quad) gl.deleteBuffer(st.quad);
    } catch (_) {}
  }

  function bindTarget(gl, st, name, w, h) {
    gl.bindTexture(gl.TEXTURE_2D, st.tex[name]);
    if (st.size[name][0] !== w || st.size[name][1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, st.fmt.internal, w, h, 0, st.fmt.format, st.fmt.type, null);
      st.size[name] = [w, h];
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st.tex[name], 0);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
    }
    gl.viewport(0, 0, w, h);
  }

  // Corre las pasadas reducidas en «gl» leyendo «srcTex» (con el mismo recorte y espejo que film.js) y
  // devuelve { tex, keep, enc, passes, backend, size } listo para sumarse en la entrada de la etapa A.
  // Con ambos mandos en 0 no toca WebGL y devuelve null (costo 0).
  function run(gl, srcTex, w, h, options = {}) {
    const p = params(options.resplandor, options.difusion, options.format);
    if (!p) return null;
    const st = stateFor(gl, options.force8Bit);
    const enc = st.fmt.enc;
    gl.bindBuffer(gl.ARRAY_BUFFER, st.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);

    let passes = 0;
    const bindTex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
    const draw = () => { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); passes++; };
    const down = (from, to, dw, dh) => {
      bindTarget(gl, st, to, dw, dh);
      const P = st.prog.down; gl.useProgram(P.p);
      gl.uniform1f(P.u.uEnc, enc);
      bindTex(1, st.tex[from], P.u.uTex);
      gl.uniform2f(P.u.uSub, 1 / dw, 1 / dh);
      draw();
    };
    const blur = (from, tmp, to, bw, bh, sigPx) => {
      const sx = Math.max(0.35, sigPx * bw / w), sy = Math.max(0.35, sigPx * bh / h);
      const P = st.prog.blur; gl.useProgram(P.p); gl.uniform1f(P.u.uEnc, enc);
      bindTarget(gl, st, tmp, bw, bh);
      bindTex(1, st.tex[from], P.u.uTex);
      gl.uniform2f(P.u.uStep, 1 / bw, 0); gl.uniform1f(P.u.uSigma, sx);
      draw();
      bindTarget(gl, st, to, bw, bh);
      bindTex(1, st.tex[tmp], P.u.uTex);
      gl.uniform2f(P.u.uStep, 0, 1 / bh); gl.uniform1f(P.u.uSigma, sy);
      draw();
    };

    const M = Math.max(w, h);
    const shift1 = clamp(Math.floor(Math.log2(Math.max(2, p.sigmas[0] * M / 2.2))), 1, 3);
    const hw = Math.max(2, Math.ceil(w / 2)), hh = Math.max(2, Math.ceil(h / 2));
    const first = shift1 === 1 ? 'p1' : 'p0';

    // 0a · extraer luz lineal de escena a la mitad (4 muestras exactas por celda: toca todos los puntos)
    const lu = options.luces || null;
    let X = lu ? st.prog.extractLuces : st.prog.extract;
    // Solo FILM pide sRGB. Las tomas acumuladas ya llegan recodificadas
    // en potencia 2,2 y la protegida conserva sus luces sin ampliarlas.
    const foco = options.foco && lu?.foco && !options.protegida;
    if (options.entrada || foco) {
      const id = (options.protegida ? 'protected' : lu ? (options.entrada ? 'srgbLuces' : 'luces') : 'srgb') + (foco ? 'Foco' : '');
      if (!st.prog[id]) {
        let src = lu && !options.protegida ? EXTRACT_LUCES : EXTRACT_PLAIN;
        if (foco) src = src.replace('uniform vec3 uLuces;', 'uniform vec3 uLuces; uniform vec4 uFoco;')
          .replace('if (t > 0.0) lin *=', `if (b > uFoco.x) {
        float B = uLuces.x + t / (1. - t / uLuces.y), a = B - uFoco.y;
        float z = 24. * a / (uFoco.z + 11. * a);
        lin *= (B + (uFoco.w - B) * z * z) / b;
      } else if (t > 0.0) lin *=`);
        if (options.entrada) src = src.replace('pow(max(c, vec3(0.0)), vec3(2.2))',
          'mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c))');
        if (options.protegida) src = src.replace('return lin * (1.0 + 7.0 * over * over * over);', 'return lin;');
        st.prog[id] = compile(gl, src);
      }
      X = st.prog[id];
    }
    const c = options.crop || [0, 0, 1, 1];
    bindTarget(gl, st, first, hw, hh);
    gl.useProgram(X.p);
    gl.uniform1f(X.u.uEnc, enc);
    bindTex(1, srcTex, X.u.uSrc);
    gl.uniform4f(X.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
    gl.uniform2f(X.u.uSub, 1 / hw, 1 / hh);
    gl.uniform1f(X.u.uMirror, options.mirror ? 1 : 0);
    if (lu && X.u.uLuces) gl.uniform3f(X.u.uLuces, lu.k, lu.w, lu.look);
    if (foco) gl.uniform4fv(X.u.uFoco, lu.foco);
    draw();

    let curW = hw, curH = hh, prev = first;
    for (let s = 1; s < shift1; s++) {
      curW = Math.max(2, Math.ceil(curW / 2)); curH = Math.max(2, Math.ceil(curH / 2));
      const next = s === shift1 - 1 ? 'p1' : (s & 1 ? 't1' : 'p0');
      down(prev, next, curW, curH);
      prev = next;
    }
    const w1 = curW, h1 = curH;

    // 0b · cascada gaussiana separable (cada escala reutiliza el desenfoque de la anterior)
    const s1Px = p.sigmas[0] * M;
    blur('p1', 't1', 's1', w1, h1, s1Px);

    const w2 = Math.max(2, Math.ceil(w1 / 2)), h2 = Math.max(2, Math.ceil(h1 / 2));
    const s2Px = p.sigmas[1] * M;
    down('s1', 'p2', w2, h2);
    blur('p2', 't2', 's2', w2, h2, Math.sqrt(Math.max(0.25, s2Px * s2Px - s1Px * s1Px)));

    const w3 = Math.max(2, Math.ceil(w2 / 2)), h3 = Math.max(2, Math.ceil(h2 / 2));
    const s3Px = p.sigmas[2] * M;
    down('s2', 'p3', w3, h3);
    blur('p3', 't3', 's3', w3, h3, Math.sqrt(Math.max(0.25, s3Px * s3Px - s2Px * s2Px)));

    let w4 = w3, h4 = h3;
    if (p.wide) {
      w4 = Math.max(2, Math.ceil(w3 / 2)); h4 = Math.max(2, Math.ceil(h3 / 2));
      const s4Px = p.sigmas[3] * M;
      down('s3', 'p4', w4, h4);
      blur('p4', 't4', 's4', w4, h4, Math.sqrt(Math.max(0.25, s4Px * s4Px - s3Px * s3Px)));
      if (p.veil > 0) {
        let mw = w4, mh = h4, mSrc = 's4';
        while (mw > 32 || mh > 32) {
          const nw = Math.max(2, Math.ceil(mw / 2)), nh = Math.max(2, Math.ceil(mh / 2));
          const mDst = mSrc === 'pm' ? 't4' : 'pm';
          down(mSrc, mDst, nw, nh);
          mw = nw; mh = nh; mSrc = mDst;
        }
        bindTarget(gl, st, 'vm', 1, 1);
        const PM = st.prog.mean; gl.useProgram(PM.p); gl.uniform1f(PM.u.uEnc, enc);
        bindTex(1, st.tex[mSrc], PM.u.uTex);
        gl.uniform2f(PM.u.uGrid, mw, mh);
        draw();
      }
    }

    // 0c · reunir el campo dispersado en una sola textura reducida para que la etapa A solo lea una vez
    bindTarget(gl, st, 'opt', w1, h1);
    const C = st.prog.combine; gl.useProgram(C.p); gl.uniform1f(C.u.uEnc, enc);
    bindTex(1, st.tex.s1, C.u.uS1);
    bindTex(2, st.tex.s2, C.u.uS2);
    bindTex(3, st.tex.s3, C.u.uS3);
    bindTex(5, p.wide ? st.tex.s4 : st.tex.s3, C.u.uS4);
    bindTex(6, p.wide && p.veil > 0 ? st.tex.vm : st.tex.s3, C.u.uVm);
    gl.uniform4f(C.u.uW, p.weights[0], p.weights[1], p.weights[2], p.wide ? p.weights[3] : 0);
    gl.uniform1f(C.u.uVeil, p.wide ? p.veil : 0);
    gl.uniform2f(C.u.uD2, 0.35 / w2, 0.35 / h2);
    gl.uniform2f(C.u.uD3, 0.35 / w3, 0.35 / h3);
    gl.uniform2f(C.u.uD4, 0.35 / w4, 0.35 / h4);
    draw();

    return { tex: st.tex.opt, keep: p.keep, enc, passes, backend: st.fmt.backend, size: [w1, h1], params: p };
  }

  // ── Camino autónomo WebGL 1 y alternativa 2D para Safari / aparatos sin WebGL ───────────────────
  const own = { canvas: null, gl: null, failed: false, fallbackCanvas: null };
  function ensureWebGL1() {
    if (own.gl) return own.gl;
    if (own.failed) return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('sin WebGL 1');
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); release(gl); if (own.gl === gl) { own.gl = null; own.canvas = null; } });
      own.canvas = canvas; own.gl = gl;
      return gl;
    } catch (_) { own.failed = true; own.gl = null; return null; }
  }

  // Alternativa pura en Canvas 2D + arreglos flotantes (sin WebGL y sin ctx.filter).
  function renderFallback(source, w, h, options = {}) {
    const out = own.fallbackCanvas || (own.fallbackCanvas = document.createElement('canvas'));
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.filter = 'none';
    const c = options.crop || [0, 0, 1, 1], sx = c[0] * (source.width || w), sy = c[1] * (source.height || h), sw = c[2] * (source.width || w), sh = c[3] * (source.height || h);
    ctx.save();
    if (options.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    ctx.restore();
    const p = params(options.resplandor, options.difusion, options.format);
    if (!p && !options.linearOut) return { canvas: out, backend: 'fallback-2d', passes: 0, linear: null };
    const im = ctx.getImageData(0, 0, w, h), d = im.data, n = w * h, lin = new Float32Array(n * 3), lu = options.luces || null;
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
      const s = sceneLinear(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, lu);
      lin[j] = s[0]; lin[j + 1] = s[1]; lin[j + 2] = s[2];
    }
    const after = p ? applyLinear(lin, w, h, options) : lin;
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
      d[i]     = Math.round(255 * Math.pow(clamp(after[j], 0, 1), 1 / 2.2));
      d[i + 1] = Math.round(255 * Math.pow(clamp(after[j + 1], 0, 1), 1 / 2.2));
      d[i + 2] = Math.round(255 * Math.pow(clamp(after[j + 2], 0, 1), 1 / 2.2));
      d[i + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    return { canvas: out, backend: 'fallback-2d', passes: p ? (p.wide ? 12 : 9) : 0, linear: options.linearOut ? after : null };
  }

  // Revela solo la etapa óptica sobre un contexto WebGL 1 propio (o cae a la alternativa 2D si no hay WebGL).
  function renderStandalone(source, w, h, options = {}) {
    if (options.forceFallback) return renderFallback(source, w, h, options);
    const gl = ensureWebGL1();
    if (!gl) return renderFallback(source, w, h, options);
    if (own.canvas.width !== w || own.canvas.height !== h) { own.canvas.width = w; own.canvas.height = h; }
    const st = stateFor(gl, options.force8Bit);
    if (!st.srcTex) st.srcTex = makeTex(gl);
    if (!st.prog.standalone) st.prog.standalone = compile(gl, STANDALONE);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const opt = run(gl, st.srcTex, w, h, options);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const P = st.prog.standalone, c = options.crop || [0, 0, 1, 1], lu = options.luces || null;
    gl.useProgram(P.p);
    gl.uniform1f(P.u.uEnc, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.srcTex); gl.uniform1i(P.u.uSrc, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, opt ? opt.tex : st.srcTex); gl.uniform1i(P.u.uOpt, 2);
    gl.uniform4f(P.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
    gl.uniform1f(P.u.uMirror, options.mirror ? 1 : 0);
    gl.uniform2f(P.u.uOptK, opt ? opt.keep : 1, opt ? opt.enc : 0);
    gl.uniform1f(P.u.uPack16, options.pack16 ? 1 : 0);
    gl.uniform1f(P.u.uSrgb, options.pack16 ? 0 : 1);
    gl.uniform1f(P.u.uHasLuces, lu ? 1 : 0);
    if (lu) gl.uniform3f(P.u.uLuces, lu.k, lu.w, lu.look);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    let linear = null;
    if (options.pack16) {
      const raw = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      linear = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        const srcRow = (h - 1 - y) * w * 4, dstRow = y * w;
        for (let x = 0; x < w; x++) {
          const o = srcRow + x * 4;
          linear[dstRow + x] = ENC_TOP * ((raw[o] * 256 + raw[o + 1]) / 65535);
        }
      }
    }
    return { canvas: own.canvas, backend: opt ? opt.backend : st.fmt.backend, passes: opt ? opt.passes : 0, linear };
  }

  globalThis.flipFilmOptica = {
    ...api,
    run,
    release,
    renderStandalone,
    renderFallback,
    releaseStandalone() { if (own.gl) { const g = own.gl; own.gl = null; release(g); const lose = g.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } if (own.canvas) { own.canvas.width = own.canvas.height = 1; own.canvas = null; } },
  };
})();
