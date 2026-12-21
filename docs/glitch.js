// FLIP · GLITCH en la gráfica (WebGL 2): fallas con la física de la señal.
//
// Antes, en el procesador: corrimientos de juguete (sen(y), rojo y azul separados), confeti de
// colores al azar (CHAOS) y ruido blanco sumado (GRAIN) que levantaba el negro. Ahora la imagen
// recorre lo que recorre un vídeo de verdad, y cada mando estropea la parte que dice su nombre:
//
//   cámara ─► 1 · DECODIFICADOR SIN CUADRO CLAVE (ARRASTRE, DRIP): por macrobloques de 16 × 16, lo
//                 que se perdió no se renueva: se rehace con la imagen ANTERIOR desplazada por los
//                 vectores de movimiento medidos (flujo óptico de lo grueso a lo fino, la técnica del
//                 obturador de FILM copiada aquí) más una parte del residuo. Lo viejo se arrastra con
//                 lo que se mueve. ARRASTRE pierde cuadros clave enteros; DRIP además deja caer lo
//                 viejo, cada columna de bloques a su paso. Un golpe de audio también tira el cuadro.
//          ─► 2 · BLOQUES DE 8 × 8 (CRUSH, CHAOS): transformada del coseno por bloques en Y, Cb, Cr,
//                 como un JPEG o un MPEG. CRUSH cuantiza con las tablas de siempre (la calidad baja
//                 con la perilla; el DC se cuantiza hacia abajo: lo oscuro se aplasta a negro).
//                 CHAOS mete errores de transmisión: un DC que se desvía y, como el DC va en
//                 diferencias, arrastra el color de todos los bloques que siguen en la fila; detrás
//                 del error, bloques con la textura revuelta. Lo decodificado es la referencia del
//                 cuadro siguiente: los errores también se arrastran.
//          ─► 3 · CINTA (WAVE, CHROMA, HUE, CHISPA, GRAIN): el sincronismo horizontal que oscila y
//                 tiembla línea a línea (lo que se corre deja ver el borrado, negro); el color
//                 retrasado respecto al brillo y con poco ancho de banda; la fase del color girada;
//                 pérdidas de portadora: un pico blanco, el compensador que repite la línea de
//                 arriba sin color y la cola del demodulador; el ruido de la cinta, alargado en
//                 horizontal y proporcional a la señal: el negro sigue negro.
//          ─► 4 · PANTALLA (NEON, paletas, TRAMA RGB): igual que antes.
//
//   FlipGlitch.render(src, dstCtx, w, h, t, audioMod, P)  dibuja; false si no hay gráfica (o nada que
//     hacer): entonces sigue _applyScrash, la ruta del procesador. P como en _applyScrash (sin P, los
//     deslizadores de GLITCH); P.palette ('none' | 'py' | 'spy' | 'ide') o la paleta global.
//   FlipGlitch.reset() · stats() · release()
(function () {
  'use strict';
  const PALETTES = {
    py: [[55, 118, 171], [255, 212, 59]],
    spy: [[30, 30, 46], [166, 227, 161], [243, 139, 168], [249, 226, 175], [137, 220, 235], [137, 180, 250], [205, 214, 244]],
    ide: [[30, 30, 30], [106, 153, 85], [86, 156, 214], [206, 145, 120], [220, 220, 170], [197, 134, 192], [212, 212, 212]],
  };
  // Tablas de cuantización de siempre (luma y croma), en orden de filas: Q[v · 8 + u].
  const QL = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
  const QC = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99];

  const VERT = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;
  // (todo con la Y hacia abajo, como el lienzo; solo la última pasada da la vuelta)
  const HEAD = `#version 300 es
precision highp float; precision highp int;
in vec2 vUv; out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
const float PI = 3.14159265;
float cb(int k) { return k == 0 ? .35355339 : .5; }
`;
  const FRAG = {
    luma: HEAD + `
uniform sampler2D uSrc; uniform vec2 uTap;
void main() {
  vec3 s = vec3(0.);
  for (int k = 0; k < 4; k++) s += pow(texture(uSrc, vUv + (vec2(k & 1, k >> 1) * 2. - 1.) * uTap).rgb, vec3(2.2));
  o = vec4(log(.02 + dot(s, vec3(.2126, .7152, .0722) * .25)), 0., 0., 1.);
}`,
    flow: HEAD + `
uniform sampler2D uNow, uPrev, uInit; uniform vec2 uTexel, uGate; uniform float uLod, uHasInit;
void main() {
  vec2 f0 = uHasInit > .5 ? texture(uInit, vUv).xy : vec2(0.);
  float a = 0., b = 0., c = 0., p = 0., q = 0., change = 0.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 at = vUv + vec2(float(i), float(j)) * uTexel;
    float now = textureLod(uNow, at, uLod).r;
    float ix = .5 * (textureLod(uNow, at + vec2(uTexel.x, 0.), uLod).r - textureLod(uNow, at - vec2(uTexel.x, 0.), uLod).r);
    float iy = .5 * (textureLod(uNow, at + vec2(0., uTexel.y), uLod).r - textureLod(uNow, at - vec2(0., uTexel.y), uLod).r);
    float it = now - textureLod(uPrev, at - f0, uLod).r, d0 = now - textureLod(uPrev, at, uLod).r;
    a += ix * ix; b += ix * iy; c += iy * iy; p -= ix * it; q -= iy * it; change += d0 * d0;
  }
  a += .02; c += .02;
  vec2 d = clamp(vec2(c * p - b * q, a * q - b * p) / (a * c - b * b), -2., 2.);
  // (en la pasada fina, sin cambio de brillo de verdad no hay vector: el ruido del sensor no arrastra)
  float gate = uGate.y > 0. ? smoothstep(uGate.x, uGate.y, sqrt(change / 25.)) : 1.;
  o = vec4((f0 + d * uTexel) * gate, 0., 1.);
}`,
    // 1 · el decodificador sin cuadro clave. Vectores enteros por macrobloque (sin medio punto: el
    // arrastre sale nítido, en bloques, y no se emborrona cuadro tras cuadro).
    decode: HEAD + `
uniform sampler2D uCur, uHist, uPrevCam, uFlow; uniform ivec2 uSize; uniform float uMosh, uGlobal, uT, uDrip, uResid, uHasFlow;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec2 mb = floor(vec2(px) / 16.), size = vec2(uSize);
  vec2 mv = uHasFlow > .5 ? texture(uFlow, (mb + .5) * 16. / size).xy * size : vec2(0.);
  mv.y += uDrip * (1. + 3. * hash(vec2(mb.x, 7.)));
  ivec2 imv = ivec2(floor(mv + .5));
  float epoch = floor(uT * 2.5 + hash(mb + 3.7) * 4.);
  float lost = max(step(hash(mb + epoch * 17.31), uMosh), uGlobal);
  vec3 cur = texelFetch(uCur, px, 0).rgb;
  ivec2 from = clamp(px - imv, ivec2(0), uSize - 1);
  vec3 pred = texelFetch(uHist, from, 0).rgb + (cur - texelFetch(uPrevCam, from, 0).rgb) * uResid;
  o = vec4(mix(cur, clamp(pred, 0., 1.), lost), 1.);
}`,
    // 2 · la transformada por bloques de 8 × 8, separable: filas y columnas, ida y vuelta.
    dctRow: HEAD + `
uniform sampler2D uTex; uniform ivec2 uSize;
vec3 ycc(vec3 c) { return vec3(dot(c, vec3(.299, .587, .114)) - .5, dot(c, vec3(-.168736, -.331264, .5)), dot(c, vec3(.5, -.418688, -.081312))); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); int b = px.x & ~7, u = px.x & 7;
  vec3 s = vec3(0.);
  for (int k = 0; k < 8; k++) s += ycc(texelFetch(uTex, ivec2(min(b + k, uSize.x - 1), px.y), 0).rgb) * cos(float((2 * k + 1) * u) * PI / 16.);
  o = vec4(s * cb(u), 1.);
}`,
    dctCol: HEAD + `
uniform sampler2D uTex; uniform ivec2 uSize;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); int b = px.y & ~7, v = px.y & 7;
  vec3 s = vec3(0.);
  for (int k = 0; k < 8; k++) s += texelFetch(uTex, ivec2(px.x, min(b + k, uSize.y - 1)), 0).rgb * cos(float((2 * k + 1) * v) * PI / 16.);
  o = vec4(s * cb(v), 1.);
}`,
    // La vuelta por columnas lee cada coeficiente ya cuantizado y, si toca, estropeado.
    idctCol: HEAD + `
uniform sampler2D uTex; uniform ivec2 uSize; uniform float uQ, uBlack, uChaos, uTick, uBpr; uniform float uQL[64], uQC[64];
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); ivec2 blk = px >> 3; int u = px.x & 7, j = px.y & 7;
  // Errores de esta fila de bloques: hasta tres, cada uno en una columna de bloques.
  vec3 dcOff = vec3(0.); float garble = 0.; vec2 perm = vec2(0.); float spike = 0.; int su = 0, sv = 0;
  if (uChaos > 0.) {
    for (int k = 0; k < 3; k++) {
      vec2 hk = vec2(float(blk.y) * 3. + float(k), uTick);
      if (hash(hk) >= uChaos) continue;
      float ex = floor(hash(hk + 13.7) * uBpr), bx = float(blk.x);
      if (bx < ex) continue;
      dcOff += (vec3(hash(hk + 1.1), hash(hk + 2.2), hash(hk + 3.3)) * 2. - 1.) * vec3(1.4, 2., 2.);
      float span = 1. + floor(hash(hk + 4.4) * 6.);
      if (bx - ex < span) { garble = 1.; perm = floor(vec2(hash(hk + 5.5), hash(hk + 6.6)) * 7.) + 1.; }
      if (bx == ex) { spike = (hash(hk + 7.7) * 2. - 1.) * 2.5; su = 1 + int(hash(hk + 8.8) * 7.); sv = int(hash(hk + 9.9) * 8.); }
    }
  }
  // Con poca calidad, un bloque oscuro se queda en negro plano (el DC por debajo del umbral muerto):
  // el negro aplastado de los vídeos con pocos datos. Todo el bloque decide con su DC.
  bool black = uQ > 0. && (texelFetch(uTex, blk << 3, 0).x + dcOff.x) / 8. + .5 < uBlack;
  vec3 s = vec3(0.);
  for (int v = 0; v < 8; v++) {
    if (black) { if (v == 0 && u == 0) s.x += -4. * cb(0); continue; }
    int cu = u, cv = v; float sg = 1.;
    if (garble > 0. && (u != 0 || v != 0)) { cu = (u + int(perm.x)) & 7; cv = (v + int(perm.y)) & 7; if (cu == 0 && cv == 0) cu = 1; sg = hash(vec2(float(u * 8 + v), uTick + float(blk.x))) < .5 ? -1. : 1.; }
    vec3 F = texelFetch(uTex, (blk << 3) + ivec2(cu, cv), 0).rgb * sg;
    if (u == 0 && v == 0) F += dcOff;
    if (u == su && v == sv) F.x += spike;
    if (uQ > 0.) {
      int qi = v * 8 + u;
      float ql = uQL[qi] * uQ, qc = uQC[qi] * uQ;
      F.x = (u == 0 && v == 0) ? floor(F.x / ql) * ql : floor(F.x / ql + .5) * ql;    // (el DC, hacia abajo)
      F.yz = floor(F.yz / qc + .5) * qc;
    }
    s += F * cb(v) * cos(float((2 * j + 1) * v) * PI / 16.);
  }
  o = vec4(s, 1.);
}`,
    idctRow: HEAD + `
uniform sampler2D uTex; uniform ivec2 uSize;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); int b = px.x & ~7, i = px.x & 7;
  vec3 s = vec3(0.);
  for (int u = 0; u < 8; u++) s += texelFetch(uTex, ivec2(min(b + u, uSize.x - 1), px.y), 0).rgb * cb(u) * cos(float((2 * i + 1) * u) * PI / 16.);
  float Y = s.x + .5;
  o = vec4(clamp(vec3(Y + 1.402 * s.z, Y - .344136 * s.y - .714136 * s.z, Y + 1.772 * s.y), 0., 1.), 1.);
}`,
    // 3 y 4 · la cinta y la pantalla, al lienzo.
    tape: HEAD + `
uniform sampler2D uDec; uniform vec2 uSize;
uniform float uWave, uAnimT, uExtra, uCOff, uHueC, uHueS, uSpark, uGrain, uNeon, uRgb, uTick, uTick2, uFrame; uniform int uPalN; uniform vec3 uPal[8];
const vec3 LUMA = vec3(.299, .587, .114);
const float B4[16] = float[16](8., 136., 40., 168., 200., 72., 232., 104., 56., 184., 24., 152., 248., 120., 216., 88.);
vec3 at(float x, float y) { return (x < 0. || x >= uSize.x || y < 0.) ? vec3(0.) : texelFetch(uDec, ivec2(x, y), 0).rgb; }
vec2 iq(vec3 c) { return vec2(dot(c, vec3(.596, -.274, -.322)), dot(c, vec3(.211, -.523, .312))); }
float vnoise(float x, float y, float s, float seed) { float g = x / s, f = fract(g); return mix(hash(vec2(floor(g), y + seed)), hash(vec2(floor(g) + 1., y + seed)), f * f * (3. - 2. * f)); }
void main() {
  vec2 px = vec2(vUv.x, 1. - vUv.y) * uSize;
  float x = floor(px.x), y = floor(px.y), sx = x;
  if (uWave > 0.) {                                          // sincronismo: la línea entera se corre
    float wv = sin(y * .06 + uAnimT) * uWave;
    if (uExtra > .5) { wv += sin(y * .102 + uAnimT * 1.7 + 1.3) * uWave * .6; wv += sin(y * .138 + uAnimT * 2.3 + 2.6) * uWave * .35; }
    wv += (hash(vec2(y, uTick)) - .5) * uWave * .15;
    sx = x + floor(wv + .5);
  }
  vec3 c0 = at(sx, y);
  float Y = dot(c0, LUMA);
  vec2 C = iq(c0);
  if (uCOff > 0.) {                                          // el color, retrasado y con poco ancho de banda
    float b = max(1., uCOff / 3.), cx = sx - uCOff;
    C = (iq(at(cx - b, y)) + iq(at(cx, y)) + iq(at(cx + b, y))) / 3.;
  }
  C = vec2(C.x * uHueC - C.y * uHueS, C.x * uHueS + C.y * uHueC);   // la fase del color
  if (uSpark > 0.) {                                         // pérdida de portadora en la línea
    float t2 = uTick2;
    if (hash(vec2(y * 1.37 + 11., t2)) < uSpark * .05) {
      float x0 = floor(hash(vec2(y + 3.1, t2 * 1.7)) * uSize.x);
      float len = 4. + floor(hash(vec2(y + 5.7, t2 * 2.3)) * (12. + 90. * uSpark));
      float tail = 6. + len * (.5 + hash(vec2(y + 9.2, t2)));
      float d = x - x0;
      if (d >= 0. && d < len) {
        // sin portadora el demodulador da blanco; si el compensador la tapa (una de cada tres), repite
        // la línea de arriba (1H), sin color, y solo queda el pico del principio
        bool held = hash(vec2(y + 12.3, t2)) < .33;
        Y = (held && d >= 3.) ? dot(at(sx, y - 1.), LUMA) * .92 : 1.;
        C = vec2(0.);
      } else if (d >= len && d < len + tail) {
        float k = exp(-(d - len) / (tail * .3));              // la cola: el demodulador tarda en volver
        Y = mix(Y, 1., .6 * k); C *= 1. - k;
      }
    }
  }
  if (uGrain > 0.) {                                         // ruido de cinta: proporcional a la señal
    float knee = smoothstep(.03, .2, Y);
    Y += (vnoise(x, y, 3., uFrame) - .5) * .3 * uGrain * knee;
    C += (vec2(vnoise(x, y, 12., uFrame + 51.), vnoise(x, y, 12., uFrame + 97.)) - .5) * .12 * uGrain * knee;
  }
  C *= clamp(Y * 6., 0., 1.);                                // (en el negro no queda color)
  vec3 c = clamp(vec3(Y + .956 * C.x + .621 * C.y, Y - .272 * C.x - .647 * C.y, Y - 1.106 * C.x + 1.703 * C.y), 0., 1.);
  c = floor(c * 255. + .5);
  if (uNeon > 0.) {
    float lum = floor((c.r * 77. + c.g * 150. + c.b * 29.) / 256.), n = uNeon;
    if (lum < 85.) c = vec3(c.r + (204. - c.r) * n, c.g * (1. - n), c.b + (255. - c.b) * n);
    else if (lum < 170.) c = vec3(c.r * (1. - n), c.g + (255. - c.g) * n, c.b * (1. - n));
    else c = vec3(c.r + (255. - c.r) * n, c.g + (119. - c.g) * n, c.b * (1. - n));
    c = floor(c);
  }
  if (uPalN > 0) {
    vec3 best = uPal[0]; float bd = 1e9;
    for (int i = 0; i < 8; i++) { if (i >= uPalN) break; vec3 d = c - uPal[i]; float e = dot(d, d); if (e < bd) { bd = e; best = uPal[i]; } }
    c = best;
  }
  if (uRgb > 0.) {
    int cx = int(x / 3.), cy = int(y) >> 1;
    float tr = B4[((cy & 3) << 2) | (cx & 3)], tg = B4[((cy & 3) << 2) | ((cx + 1) & 3)], tb = B4[(((cy + 1) & 3) << 2) | (cx & 3)];
    c = floor(c + (vec3(c.r > tr ? 255. : 0., c.g > tg ? 255. : 0., c.b > tb ? 255. : 0.) - c) * uRgb);
  }
  o = vec4(c / 255., 1.);
}`,
  };

  const G = { canvas: null, gl: null, failed: false, lost: 0, prog: {}, tex: {}, fbo: {}, size: {}, quad: null,
    w: 0, h: 0, cam: 0, hist: 0, haveCam: false, haveHist: false, lumaHave: false, flowHave: false, last: 0, burst: 0, frames: 0, ms: 0, idle: 0, tick: 0 };

  function program(gl, frag) {
    const make = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('GLITCH: sombreador: ' + gl.getShaderInfoLog(sh)); return sh; };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('GLITCH: programa: ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  function ensureGl() {
    if (G.gl) return true;
    if (G.failed) return false;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('GLITCH: sin WebGL 2');
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('GLITCH: la gráfica no dibuja en coma flotante');
      G.prog = {};
      for (const name of Object.keys(FRAG)) G.prog[name] = program(gl, FRAG[name]);
      G.quad = gl.createVertexArray();
      gl.bindVertexArray(G.quad);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = (name, min) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); G.tex[name] = t; G.size[name] = [0, 0]; G.fbo[name] = gl.createFramebuffer(); };
      for (const name of ['cam0', 'cam1', 'hist0', 'hist1', 'dec', 'row', 'coef', 'col']) tex(name, gl.NEAREST);
      tex('Y0', gl.LINEAR_MIPMAP_NEAREST); tex('Y1', gl.LINEAR_MIPMAP_NEAREST); tex('f3', gl.LINEAR); tex('f2', gl.LINEAR); tex('f1', gl.LINEAR);
      G.canvas = canvas; G.gl = gl;
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); G.lost++; G.gl = null; forget(); });
      return true;
    } catch (error) { console.warn(String(error && error.message || error)); G.failed = true; G.gl = null; return false; }
  }
  function forget() { G.haveCam = G.haveHist = G.lumaHave = G.flowHave = false; G.w = G.h = 0; for (const k in G.size) G.size[k] = [0, 0]; }
  function release() {
    if (!G.gl) return;
    const lose = G.gl.getExtension('WEBGL_lose_context');
    forget(); G.gl = null;
    if (lose) lose.loseContext();
    if (G.canvas) { G.canvas.width = G.canvas.height = 1; G.canvas = null; }
  }
  function target(name, w, h, internal, format, type, mips) {
    const gl = G.gl;
    gl.bindTexture(gl.TEXTURE_2D, G.tex[name]);
    if (G.size[name][0] !== w || G.size[name][1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      G.size[name] = [w, h];
      gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.tex[name], 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[name]);
    gl.viewport(0, 0, w, h);
  }
  const rgba8 = (name, w, h) => target(name, w, h, G.gl.RGBA8, G.gl.RGBA, G.gl.UNSIGNED_BYTE);
  const rgba16 = (name, w, h, mips) => target(name, w, h, G.gl.RGBA16F, G.gl.RGBA, G.gl.HALF_FLOAT, mips);
  function bind(unit, name, at) { const gl = G.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, G.tex[name]); if (at) gl.uniform1i(at, unit); }
  function use(name) { G.gl.useProgram(G.prog[name].p); return G.prog[name].u; }
  function quad() { const gl = G.gl; gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  // Los deslizadores de GLITCH, como los lee _applyScrash cuando no le pasan P.
  function paramsNow() {
    /* global scrChromaVal, scrDripVal, scrNeonVal, scrWaveVal, scrCrushVal, scrHueVal, scrGrainVal, scrChaosVal, scrSmearVal, scrSparkVal, scrRgbVal, scrAudioReactVal, scrAnimateOn, scrSpeedVal */
    return { chroma: scrChromaVal, drip: scrDripVal, neon: scrNeonVal, wave: scrWaveVal, crush: scrCrushVal, hue: scrHueVal, grain: scrGrainVal, chaos: scrChaosVal,
      smear: scrSmearVal, spark: scrSparkVal, rgb: scrRgbVal, audioReact: scrAudioReactVal, animate: scrAnimateOn, speed: scrSpeedVal };
  }
  const clamp01 = v => Math.max(0, Math.min(1, +v || 0));

  function render(src, dstCtx, w, h, t, audioMod, given) {
    const P = given || paramsNow();
    const palKey = P.palette != null ? P.palette : (typeof scrPyPal !== 'undefined' ? scrPyPal : 'none');
    const pal = PALETTES[palKey] || null;
    // El audio, como en _applyScrash: graves → WAVE, medios y golpe → CHROMA, agudos → giro de HUE y
    // GRAIN, y cada golpe sube DRIP y CHAOS (aquí: tira el cuadro clave y mete errores en los bloques).
    let chromaEff = +P.chroma || 0, waveEff = +P.wave || 0, grainEff = +P.grain || 0, dripEff = +P.drip || 0, chaosEff = +P.chaos || 0, hueSpeedExtra = 0, A = null;
    if (audioMod && typeof FlipAudioReact !== 'undefined') {
      A = FlipAudioReact.read();
      const I = (P.audioReact == null ? 100 : +P.audioReact) / 100;
      waveEff = Math.min(40, waveEff + A.bass * 22 * I);
      chromaEff = Math.min(50, chromaEff + (A.mid + A.transient) * 28 * I);
      grainEff = Math.min(100, grainEff + A.treble * 45 * I);
      hueSpeedExtra = A.treble * 90 * I;
      if (A.transient > 0.45) G.burst = 1;
      dripEff = Math.min(100, dripEff + G.burst * 35 * I);
      chaosEff = Math.min(100, chaosEff + G.burst * 30 * I);
      G.burst *= 0.82;
    } else G.burst = 0;
    const speed = +P.speed || 5, animT = t * speed * 0.02;
    const cOff = P.animate ? ((Math.sin(animT * 1.3) * 0.5 + 0.5) * chromaEff) | 0 : chromaEff | 0;
    const waveAmp = P.animate ? (Math.sin(animT * 0.8) * 0.5 + 0.5) * waveEff : waveEff;
    const hueEff = (+P.hue || 0) + hueSpeedExtra * t;
    const smearT = clamp01(P.smear / 100), dripT = clamp01(dripEff / 100), crushT = clamp01(P.crush / 100), chaosT = clamp01(chaosEff / 100);
    const sparkT = clamp01(P.spark / 100), rgbT = clamp01(P.rgb / 100), neonT = clamp01(P.neon / 100), grainT = clamp01(grainEff / 100);
    const mosh = smearT > 0 || dripT > 0, dct = crushT > 0 || chaosT > 0;
    if (!(cOff || waveAmp || crushT || neonT || dripT || hueEff || grainT || chaosT || smearT || sparkT || rgbT) && !pal) { G.haveHist = false; return false; }
    if (!ensureGl()) return false;
    const started = performance.now();
    try {
      const gl = G.gl;
      w = Math.max(8, w | 0); h = Math.max(8, h | 0);
      if (G.canvas.width !== w || G.canvas.height !== h) { G.canvas.width = w; G.canvas.height = h; }
      if (G.w !== w || G.h !== h || started - G.last > 500) { G.w = w; G.h = h; G.haveCam = G.haveHist = G.lumaHave = G.flowHave = false; }
      G.last = started;
      gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      // la cámara (dos, la de ahora y la de antes: el residuo del decodificador)
      const camNow = G.cam ? 'cam1' : 'cam0', camPrev = G.cam ? 'cam0' : 'cam1';
      bind(0, camNow);
      if (G.size[camNow][0] === w && G.size[camNow][1] === h) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src); G.size[camNow] = [w, h]; gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[camNow]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.tex[camNow], 0); }
      const haveCamPrev = G.haveCam;
      // 1 · vectores de movimiento (solo si algo se arrastra)
      if (mosh) {
        const lw = Math.max(16, w >> 1), lh = Math.max(16, h >> 1), now = G.cam ? 'Y1' : 'Y0', prev = G.cam ? 'Y0' : 'Y1';
        rgba16(now, lw, lh, true);
        let u = use('luma'); bind(0, camNow, u.uSrc); gl.uniform2f(u.uTap, 0.5 / w, 0.5 / h); quad();
        gl.bindTexture(gl.TEXTURE_2D, G.tex[now]); gl.generateMipmap(gl.TEXTURE_2D);
        if (G.lumaHave) {
          let init = null;
          u = use('flow');
          for (const [lod, name] of [[3, 'f3'], [2, 'f2'], [1, 'f1']]) {
            const tw = Math.max(2, lw >> lod), th = Math.max(2, lh >> lod);
            rgba16(name, tw, th);
            bind(1, now, u.uNow); bind(2, prev, u.uPrev); bind(3, init || now, u.uInit);
            gl.uniform1f(u.uHasInit, init ? 1 : 0); gl.uniform2f(u.uTexel, 1 / tw, 1 / th); gl.uniform1f(u.uLod, lod);
            gl.uniform2f(u.uGate, 0.1, lod === 1 ? 0.2 : 0);
            quad();
            init = name;
          }
          G.flowHave = true;
        }
        G.lumaHave = true;
      } else G.lumaHave = G.flowHave = false;
      // el decodificador
      const histIn = G.hist ? 'hist1' : 'hist0', histOut = G.hist ? 'hist0' : 'hist1';
      let decoded = camNow;
      if (mosh && G.haveHist && haveCamPrev) {
        const out = dct ? 'dec' : histOut;
        rgba8(out, w, h);
        const u = use('decode');
        bind(0, camNow, u.uCur); bind(1, histIn, u.uHist); bind(2, camPrev, u.uPrevCam); bind(3, G.flowHave ? 'f1' : camNow, u.uFlow);
        gl.uniform2i(u.uSize, w, h);
        gl.uniform1f(u.uMosh, 1 - (1 - 0.85 * smearT) * (1 - 0.85 * dripT));
        // ARRASTRE: a ratos se pierde el cuadro clave entero; un golpe de audio, también
        const tSeg = Math.floor(t * 0.7), keyLost = smearT > 0 && hash1(tSeg * 12.9898) < smearT * 0.85;
        gl.uniform1f(u.uGlobal, keyLost || G.burst > 0.25 ? 1 : 0);
        gl.uniform1f(u.uT, t); gl.uniform1f(u.uDrip, 1.5 * dripT); gl.uniform1f(u.uResid, 0.12); gl.uniform1f(u.uHasFlow, G.flowHave ? 1 : 0);
        quad();
        decoded = out;
      } else if (mosh && !dct) {
        rgba8(histOut, w, h);                                // (primer cuadro: la referencia es la imagen tal cual)
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, G.fbo[camNow]); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, G.fbo[histOut]);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        decoded = histOut;
      }
      // 2 · bloques de 8 × 8
      if (dct) {
        let u = use('dctRow'); rgba16('row', w, h); bind(0, decoded, u.uTex); gl.uniform2i(u.uSize, w, h); quad();
        u = use('dctCol'); rgba16('coef', w, h); bind(0, 'row', u.uTex); gl.uniform2i(u.uSize, w, h); quad();
        u = use('idctCol'); rgba16('col', w, h); bind(0, 'coef', u.uTex); gl.uniform2i(u.uSize, w, h);
        // CRUSH → calidad, con la escala de siempre de las tablas: 5 ≈ calidad 65 (apenas), 30 ≈ 40,
        // 50 ≈ 24 (bloques a la vista), 90 ≈ 3 (bloques planos), 100 = 1 (dos o tres tonos por bloque)
        const q = 1 + 69 * Math.pow(1 - crushT, 1.6), S = crushT > 0 ? (q < 50 ? 5000 / q : 200 - 2 * q) / 100 : 0;
        gl.uniform1f(u.uQ, S / 255); gl.uniform1f(u.uBlack, 0.5 * crushT);
        gl.uniform1fv(u.uQL, QL); gl.uniform1fv(u.uQC, QC);
        gl.uniform1f(u.uChaos, chaosT * 0.08); gl.uniform1f(u.uTick, Math.floor(t * 10) % 997); gl.uniform1f(u.uBpr, Math.ceil(w / 8));
        quad();
        const out = mosh ? histOut : 'dec';
        u = use('idctRow'); rgba8(out, w, h); bind(0, 'col', u.uTex); gl.uniform2i(u.uSize, w, h); quad();
        decoded = out;
      }
      G.haveHist = mosh;
      if (mosh) G.hist ^= 1;
      G.haveCam = true; G.cam ^= 1;
      // 3 y 4 · la cinta y la pantalla
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      const u = use('tape');
      bind(0, decoded, u.uDec);
      gl.uniform2f(u.uSize, w, h);
      gl.uniform1f(u.uWave, waveAmp); gl.uniform1f(u.uAnimT, animT); gl.uniform1f(u.uExtra, A && A.bass > 0.6 ? 1 : 0);
      gl.uniform1f(u.uCOff, cOff);
      const rad = hueEff * Math.PI / 180;
      gl.uniform1f(u.uHueC, Math.cos(rad)); gl.uniform1f(u.uHueS, Math.sin(rad));
      gl.uniform1f(u.uSpark, sparkT); gl.uniform1f(u.uGrain, grainT); gl.uniform1f(u.uNeon, neonT); gl.uniform1f(u.uRgb, rgbT);
      G.tick++;
      // (los sorteos por cuadro y el ruido de cinta daban la vuelta a los 997/1009 cuadros: 33 s a 30 por segundo,
      //  un bucle dentro de una toma larga. Con periodos primos de ~4000, más de dos minutos; lo de antes de la
      //  vuelta, idéntico)
      gl.uniform1f(u.uTick, Math.floor(t * 30) % 3989); gl.uniform1f(u.uTick2, Math.floor(t * 15) % 3989); gl.uniform1f(u.uFrame, G.tick % 4093);
      gl.uniform1i(u.uPalN, pal ? pal.length : 0);
      if (pal) { const flat = new Float32Array(24); pal.forEach((c, i) => flat.set(c, i * 3)); gl.uniform3fv(u.uPal, flat); }
      quad();
      dstCtx.save();
      dstCtx.globalAlpha = 1; dstCtx.globalCompositeOperation = 'source-over'; dstCtx.filter = 'none';
      dstCtx.drawImage(G.canvas, 0, 0, w, h);
      dstCtx.restore();
    } catch (error) {
      console.warn(String(error && error.message || error));
      G.failed = true; release();
      return false;
    }
    G.frames++; G.ms += (performance.now() - started - G.ms) * 0.1;
    clearTimeout(G.idle);
    G.idle = setTimeout(release, 4000);                    // (fuera de GLITCH la gráfica se suelta)
    return true;
  }
  function hash1(n) { const s = Math.sin(n) * 43758.5453; return s - Math.floor(s); }

  window.FlipGlitch = {
    render,
    reset() { G.haveCam = G.haveHist = G.lumaHave = G.flowHave = false; G.burst = 0; },
    release,
    stats: () => ({ frames: G.frames, ms: +G.ms.toFixed(2), gpu: !!G.gl, failed: G.failed }),
  };
})();
// _renderScrashAudioSource (audio-only source painting) and the camera branch of _scrashLoop
// (so a live camera feed can ALSO be modulated by _applyScrash's audioMod when ext audio runs
// alongside the camera).
function _scrashComputeBands(freqData, timeData) {
  const freqN = freqData.length;
  const bassEnd = Math.max(1, Math.floor(freqN * 0.08));
  const midEnd  = Math.max(bassEnd + 1, Math.floor(freqN * 0.35));
  let bassE = 0, midE = 0, trebE = 0;
  for (let i = 0;       i < bassEnd; i++) bassE += freqData[i];
  for (let i = bassEnd; i < midEnd;  i++) midE  += freqData[i];
  for (let i = midEnd;  i < freqN;   i++) trebE += freqData[i];
  bassE = Math.min(1, (bassE / (bassEnd * 255)) * 3);
  midE  = Math.min(1, (midE  / ((midEnd - bassEnd) * 255)) * 3);
  trebE = Math.min(1, (trebE / ((freqN - midEnd) * 255)) * 3);
  let rms = 0;
  for (let i = 0; i < timeData.length; i++) { const v = (timeData[i] - 128) / 128; rms += v * v; }
  rms = Math.min(1, Math.sqrt(rms / timeData.length) * 3);
  return { bassE, midE, trebE, rms };
}
function _scrashReadAudioBands(an) {
  const { freqData, timeData } = sampleAudio(an);
  return _scrashComputeBands(freqData, timeData);
}

// EXT AUDIO / MIC: paints an audio-reactive source image into _ctxScrTmp when there's no camera
// frame. Field of stacked horizontal wave bands fills the WHOLE frame (not just the edges), a
// full-width time-domain waveform overlay, radial fade+zoom persistence (trails flow inward
// instead of scrolling off one side), and a transient flash. Returns band energies so
// _applyScrash can additively modulate a few params.
function _renderScrashAudioSource(w, h, t) {
  const an = extAnalyser;
  const freqN = an.frequencyBinCount;
  const { freqData, timeData } = sampleAudio(an);

  const { bassE, midE, trebE, rms } = _scrashComputeBands(freqData, timeData);
  const react = (typeof FlipAudioReact !== 'undefined') ? FlipAudioReact.read() : null;
  const transient = react ? react.transient : 0;

  if (_scrAudioBuf.width !== w || _scrAudioBuf.height !== h) {
    _scrAudioBuf.width = w; _scrAudioBuf.height = h;
  }

  // 1) Persistence: fade to black, then zoom the previous buffer slightly toward center so
  //    trails flow inward and fill the middle instead of scrolling off one side.
  _ctxScrAudioBuf.globalCompositeOperation = 'source-over';
  const zw = w * 0.99, zh = h * 0.99; // draw buffer onto itself at 99% scale, centered → inward drift
  _ctxScrAudioBuf.drawImage(_scrAudioBuf, (w - zw) / 2, (h - zh) / 2, zw, zh);
  _ctxScrAudioBuf.fillStyle = 'rgba(5,3,10,0.12)';
  _ctxScrAudioBuf.fillRect(0, 0, w, h);

  // 2) Field of stacked horizontal wave bands spanning the FULL width — bass in the central
  //    bands (wide, slow, tall amplitude), mids at mid frequency, treble as fine ripple.
  const bandCount = 6;
  const bandGap = h / (bandCount + 1);
  for (let bi = 0; bi < bandCount; bi++) {
    const cy = bandGap * (bi + 1);
    // distance from the vertical center (0 at middle band(s), 1 at outer bands)
    const distFromCenter = Math.abs((bi + 0.5) / bandCount - 0.5) * 2;
    const bassWeight = 1 - distFromCenter;      // graves dominan bandas centrales
    const trebWeight = distFromCenter;          // agudos dominan bandas externas
    const ampBase = h * 0.045 * (0.5 + bassE * bassWeight * 1.6 + midE * 0.4 + trebE * trebWeight * 0.3);
    const hue = (bi / bandCount) * 300 + t * 14 + bassE * 40;
    const sat = 70 + rms * 30;
    const light = 45 + (bassE * bassWeight + trebE * trebWeight) * 20;
    const alpha = 0.55 + rms * 0.35;
    _ctxScrAudioBuf.strokeStyle = `hsla(${hue % 360},${sat}%,${light}%,${alpha})`;
    _ctxScrAudioBuf.lineWidth = Math.max(2, 2 + bassE * bassWeight * 6 + rms * 3);
    _ctxScrAudioBuf.beginPath();
    const freqSlow  = 0.6 + midE * 1.2;
    const freqMed   = 2 + midE * 3;
    const freqFast  = 6 + trebE * 14;
    const phase     = t * (0.6 + bassE * 1.2) + bi * 0.9;
    const cols = 64;
    for (let c = 0; c <= cols; c++) {
      const nx = c / cols;
      const x = nx * w;
      const y = cy
        + Math.sin(nx * Math.PI * 2 * freqSlow + phase) * ampBase
        + Math.sin(nx * Math.PI * 2 * freqMed + phase * 1.7) * ampBase * 0.35 * (0.3 + midE)
        + Math.sin(nx * Math.PI * 2 * freqFast + phase * 2.3) * ampBase * 0.18 * (0.2 + trebE);
      if (c === 0) _ctxScrAudioBuf.moveTo(x, y); else _ctxScrAudioBuf.lineTo(x, y);
    }
    _ctxScrAudioBuf.stroke();
  }

  // 3) Time-domain waveform overlay, stretched across the full width, centered vertically.
  _ctxScrAudioBuf.strokeStyle = `hsla(${(t * 40) % 360},90%,${72 - trebE * 20}%,0.9)`;
  _ctxScrAudioBuf.lineWidth = Math.max(2, 2 + rms * 3);
  _ctxScrAudioBuf.beginPath();
  const step = Math.max(1, Math.ceil(timeData.length / w));
  let n = 0;
  for (let i = 0; i < timeData.length; i += step, n++) {
    const x = (n / Math.ceil(timeData.length / step)) * w;
    const y = h / 2 + ((timeData[i] - 128) / 128) * (h / 2) * (0.5 + midE * 0.5);
    if (n === 0) _ctxScrAudioBuf.moveTo(x, y); else _ctxScrAudioBuf.lineTo(x, y);
  }
  _ctxScrAudioBuf.stroke();

  // 4) Transient flash — a brief radial glow so hits/beats read visually across the frame.
  if (transient > 0.5) {
    const flashHue = (bassE > trebE ? 20 : 200) + midE * 60;
    const flashAlpha = Math.min(0.25, (transient - 0.5) * 0.5);
    const grad = _ctxScrAudioBuf.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.65);
    grad.addColorStop(0, `hsla(${flashHue},90%,65%,${flashAlpha})`);
    grad.addColorStop(1, 'hsla(0,0%,0%,0)');
    _ctxScrAudioBuf.fillStyle = grad;
    _ctxScrAudioBuf.fillRect(0, 0, w, h);
  }

  _ctxScrTmp.clearRect(0, 0, w, h);
  _ctxScrTmp.drawImage(_scrAudioBuf, 0, 0);

  return { bassE, midE, trebE, rms };
}

function _scrashLoop(t) {
  if (!scrashRunning) { _scrRafId = null; return; }
  if (_scrStartT === null) _scrStartT = t;
  const elapsed = (t - _scrStartT) / 1000;
  const SW = scrashCvs.width, SH = scrashCvs.height;

  if (vid.videoWidth) {
    // Draw video fitting the canvas (letterbox — show full image, no crop)
    const cam = camSourceForEngines();
    const vA = cam.w / cam.h, cA = SW / SH;
    let dx=0, dy=0, dw=SW, dh=SH;
    if (vA > cA) { dh = SW / vA; dy = (SH - dh) / 2; }
    else          { dw = SH * vA; dx = (SW - dw) / 2; }
    _ctxScrTmp.fillStyle='#000'; _ctxScrTmp.fillRect(0,0,SW,SH);
    _ctxScrTmp.drawImage(cam.source, dx, dy, dw, dh);
    // Camera + ext audio simultaneously: also feed audioMod so the live feed reacts to the music.
    // F4: incluye extMicOnlyMode — mic móvil modula GLITCH sin apagar la cámara.
    const camAudioMod = ((extAudioMode || extMicOnlyMode) && extAnalyser) ? _scrashReadAudioBands(extAnalyser) : undefined;
    // En la gráfica (glitch.js) si la hay; si no, el procesador de siempre.
    if (!(window.FlipGlitch && FlipGlitch.render(_scrTmp, ctxScrash, SW, SH, elapsed, camAudioMod))) _applyScrash(_ctxScrTmp, ctxScrash, SW, SH, elapsed, camAudioMod);
  } else if ((extAudioMode || extMicOnlyMode) && extAnalyser) {
    const audioMod = _renderScrashAudioSource(SW, SH, elapsed);
    if (!(window.FlipGlitch && FlipGlitch.render(_scrTmp, ctxScrash, SW, SH, elapsed, audioMod))) _applyScrash(_ctxScrTmp, ctxScrash, SW, SH, elapsed, audioMod);
  }

  _scrRafId = 1; scheduleFrame(_scrashLoop);
}
// La cámara da 30 cuadros por segundo y el efecto depende del tiempo, no del número de vueltas:
// dibujar 60 o 120 veces era repetir trabajo.
_scrashLoop.maxFps = 30;
