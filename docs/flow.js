// FLIP · FLOW en la gráfica (WebGL 2): glifos que se mueven con el movimiento real de la imagen.
//
// Antes FLOW no medía movimiento: un campo de distancias sobre la silueta de la persona y, en el
// procesador, un glifo por casilla con fillText (girar, guardar y restaurar por glifo). Si movías una
// mano dentro de la silueta, los glifos ni se enteraban; la estela se borraba con destination-out y
// se emborronaba sobre sí misma, y los colores se apagaban hacia el gris.
//
// Ahora, cada cuadro:
//   1 · el brillo de la cámara (logaritmo de la luz) a media resolución, con su pirámide;
//   2 · el flujo óptico, de lo grueso a lo fino en tres pasadas: cuánto se movió cada zona desde el
//       cuadro anterior (la técnica del obturador de FILM, copiada aquí: este archivo no depende de
//       film.js). Donde no hay nada que seguir no inventa movimiento; donde el brillo apenas cambió
//       (el ruido del sensor, la exposición que respira) tampoco; y un cuadro repetido (la vía rápida
//       de la cámara a veces convierte dos veces el mismo) conserva el flujo de antes y no hace avanzar;
//   3 · un glifo por casilla, como partícula: nace en el contorno de la figura (la banda del aura,
//       empujado hacia fuera) o donde algo se mueve de verdad; mientras vive avanza con el flujo
//       medido donde está (los del contorno, además, resbalan a lo largo de él) y se apaga al final
//       de su vida;
//   4 · todos los glifos en UNA llamada de dibujo, desde un atlas, sobre la estela: la estela vive en
//       luz lineal y se apaga multiplicando (los tres canales igual: el color no se ensucia) y cada
//       glifo se queda con el máximo de lo que ya había (lo quieto no se quema por acumularse);
//   5 · la composición: la cámara atenuada (DIM) y, sumados como antes, la estela con un halo tenue y
//       el relleno del interior (glifos quietos, calculados punto a punto en la misma pasada).
//
// Mandos de siempre: DENSITY (tamaño de casilla), FILL (relleno del interior), THRESH (umbral de la
// silueta), DIM (la cámara de fondo), TRAIL (la estela), S/M/L (ancho del aura), color (la tinta).
//
//   FlipFlow.frame(ctx, o)  dibuja un cuadro en ctx; false si no hay gráfica (sigue el procesador)
//     o: { source (cámara, o null en el modo de audio), sw, sh, stamp (marca del cuadro de cámara),
//          mask, dist (Float32Array mw × mh: máscara suavizada y distancia al borde), mw, mh, seq,
//          aura, ink, eff ({ density, fill, thresh, dim, trail }), trail, rms, now (ms; pruebas) }
//   FlipFlow.reset()  olvida estela, partículas y cuadro anterior
//   FlipFlow.stats()  { frames, ms, gpu }
//   FlipFlow.probe()  (pruebas) las partículas vivas: casilla, posición, edad, tipo
(function () {
  'use strict';
  const CHARS = '01アイウエオカキクケコ★◆●○';
  // Cambio de brillo (logaritmo, cuadrático medio en la ventana) desde el que se cuenta movimiento.
  const GATE = [0.1, 0.2];
  const ATLAS_CELL = 64, ATLAS_N = 4;

  const VERT = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;
  const HEAD = `#version 300 es
precision highp float; precision highp int;
in vec2 vUv; out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
  // Todo va con la Y hacia abajo, como el lienzo: la fila 0 de cada textura es la de arriba. Solo la
  // última pasada (al lienzo) da la vuelta.
  // Campo de la silueta: (distancia al borde en puntos de máscara, máscara), y el flujo en puntos de
  // lienzo por cuadro de cámara, con la energía de textura (¿hay algo que seguir?) en z.
  const FIELD = `
uniform sampler2D uField, uFlow; uniform vec4 uCoverM; uniform vec2 uMaskTexel, uCanvas; uniform float uHasMask, uHasFlow;
vec2 fieldAt(vec2 p) {
  if (uHasMask < .5) return vec2(0.);
  vec2 uv = (p - uCoverM.xy) / uCoverM.zw;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec2(0.);
  return textureLod(uField, uv, 0.).rg;
}
vec2 normalAt(vec2 p) {                                   // hacia fuera de la figura
  vec2 uv = (p - uCoverM.xy) / uCoverM.zw;
  vec2 g = vec2(textureLod(uField, uv + vec2(uMaskTexel.x, 0.), 0.).r - textureLod(uField, uv - vec2(uMaskTexel.x, 0.), 0.).r,
                textureLod(uField, uv + vec2(0., uMaskTexel.y), 0.).r - textureLod(uField, uv - vec2(0., uMaskTexel.y), 0.).r);
  float l = length(g);
  return l > 1e-4 ? -g / l : vec2(0.);
}
vec3 flowAt(vec2 p) {
  if (uHasFlow < .5) return vec3(0.);
  vec4 f = textureLod(uFlow, p / uCanvas, 0.);
  return vec3(f.xy * uCanvas, f.z);
}
`;
  const FRAG = {
    // 1 · brillo: logaritmo de la luz (lineal) en cuatro tomas, a media resolución del lienzo.
    luma: HEAD + `
uniform sampler2D uSrc; uniform vec4 uCover; uniform vec2 uCanvas, uTap;
void main() {
  vec2 pix = vUv * uCanvas;
  vec3 s = vec3(0.);
  for (int k = 0; k < 4; k++) {
    vec2 d = vec2(k & 1, k >> 1) * 2. - 1.;
    s += pow(texture(uSrc, (pix + d * uTap - uCover.xy) / uCover.zw).rgb, vec3(2.2));
  }
  o = vec4(log(.02 + dot(s, vec3(.2126, .7152, .0722) * .25)), 0., 0., 1.);
}`,
    // 2 · flujo: en una ventana de 5 × 5 se busca el desplazamiento que mejor explica el cambio de
    // brillo entre los dos cuadros (el anterior ya corrido lo que dijo la pasada más gruesa). Donde
    // no hay nada que seguir (una pared lisa) se queda con lo que traía. z: energía de textura.
    flow: HEAD + `
uniform sampler2D uNow, uPrev, uInit, uPrevFlow, uCoarse, uChange; uniform vec2 uTexel, uGate; uniform float uLod, uHasInit, uHold;
void main() {
  // ¿Es el mismo cuadro de antes? (la vía rápida de la cámara a veces convierte dos veces el mismo):
  // si en todo el cuadro nada cambió, se queda el flujo de antes.
  if (uHold > .5 && texelFetch(uChange, ivec2(0), 0).r < 1e-5) { o = texture(uPrevFlow, vUv); return; }
  vec2 f0 = uHasInit > .5 ? texture(uInit, vUv).xy : vec2(0.);
  float a = 0., b = 0., c = 0., p = 0., q = 0., change = 0.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 at = vUv + vec2(float(i), float(j)) * uTexel;
    float now = textureLod(uNow, at, uLod).r;
    float ix = .5 * (textureLod(uNow, at + vec2(uTexel.x, 0.), uLod).r - textureLod(uNow, at - vec2(uTexel.x, 0.), uLod).r);
    float iy = .5 * (textureLod(uNow, at + vec2(0., uTexel.y), uLod).r - textureLod(uNow, at - vec2(0., uTexel.y), uLod).r);
    float it = now - textureLod(uPrev, at - f0, uLod).r;
    float d0 = now - textureLod(uPrev, at, uLod).r;
    a += ix * ix; b += ix * iy; c += iy * iy; p -= ix * it; q -= iy * it; change += d0 * d0;
  }
  float energy = a + c;
  change = sqrt(change / 25.);
  a += .02; c += .02;
  vec2 d = clamp(vec2(c * p - b * q, a * q - b * p) / (a * c - b * b), -2., 2.);
  // En la pasada fina: donde el brillo apenas cambió entre los dos cuadros, ni aquí ni en la ventana
  // gruesa (el ruido del sensor, la exposición que respira), no hay movimiento que contar.
  float gate = uGate.y > 0. ? smoothstep(uGate.x, uGate.y, max(change, textureLod(uCoarse, vUv, 0.).w)) : 1.;
  o = vec4((f0 + d * uTexel) * gate, energy, change);
}`,
    // 3 · las partículas: una por casilla (la textura de estado mide columnas × filas).
    //     estado = (desplazamiento desde el centro de su casilla, edad 0…1, tipo)
    //     tipo: 0 apagada · 1…2 nació en el contorno (1 + hondura en el aura, 0 en el borde) · 3…4 nació
//     del movimiento (3 + rapidez)
    update: HEAD + FIELD + `
uniform sampler2D uState, uChange; uniform float uCell, uAura, uFresh, uDt, uFrame, uDrift, uMinSpeed, uMinEnergy;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  float fresh = uFresh * step(1e-5, texelFetch(uChange, ivec2(0), 0).r);       // (un cuadro repetido no avanza)
  vec4 s = texelFetch(uState, ij, 0);
  vec2 cell = vec2(ij), home = (cell + .5) * uCell;
  if (s.w > 0.) {
    vec2 p = home + s.xy;
    vec2 mv = flowAt(p).xy * fresh;
    if (s.w < 2.5 && uHasMask > .5) {                      // las del contorno resbalan a lo largo de él
      vec2 n = normalAt(p);
      mv += (vec2(-n.y, n.x) + n * .35) * uDrift * uDt * 30.;
    }
    s.xy += mv;
    s.z += uDt / (.8 + .8 * hash(cell * .37 + 5.1));      // vive entre 0,8 y 1,6 s
    vec2 q = home + s.xy;
    if (s.z >= 1. || q.x < -uCell || q.y < -uCell || q.x > uCanvas.x + uCell || q.y > uCanvas.y + uCell || abs(s.x) > 1500. || abs(s.y) > 1500.) s = vec4(0.);
  } else {
    float d = fieldAt(home).x;
    vec3 f = flowAt(home);
    float speed = length(f.xy);
    float pc = (uHasMask > .5 && d > 0. && d <= uAura) ? .45 : 0.;
    float pm = .7 * smoothstep(uMinSpeed, uMinSpeed * 2.5, speed) * step(uMinEnergy, f.z) * fresh;
    float roll = hash(cell + uFrame * vec2(.731, 1.37));
    vec2 jitter = (vec2(hash(cell * 1.7 + uFrame), hash(cell.yx * 2.3 + uFrame * 1.3)) - .5) * uCell * .5;
    if (roll < pc) {
      vec2 n = normalAt(home);
      s = vec4(jitter + n * (uAura - d) * .8, 0., 1. + clamp(d / uAura, 0., 1.));
    } else if (roll < pc + (1. - pc) * pm) {
      s = vec4(jitter, 0., 3. + clamp((speed - uMinSpeed) / 12., 0., 1.));
    }
  }
  o = s;
}`,
    // el mayor cambio de brillo de todo el cuadro, en la pasada gruesa (un solo punto lo recorre)
    reduce: HEAD + `
uniform sampler2D uTex; uniform ivec2 uSize;
void main() { float m = 0.; for (int y = 0; y < uSize.y; y++) for (int x = 0; x < uSize.x; x++) m = max(m, texelFetch(uTex, ivec2(x, y), 0).w); o = vec4(m); }`,
    decay: `#version 300 es
precision highp float; out vec4 o; void main() { o = vec4(0.); }`,
    glyphF: `#version 300 es
precision highp float;
uniform sampler2D uAtlas; in vec2 vAt; in vec3 vCol; out vec4 o;
void main() { o = vec4(vCol * texture(uAtlas, vAt, -.7).r, 1.); }`,
    // 5 · la composición, al lienzo (aquí se da la vuelta a la Y). La estela se suma a la imagen como
    // antes («lighter», sobre el valor de pantalla): pasar a pantalla una luz lineal es elevarla a
    // 1/2,2, y eso conserva la proporción entre canales: al apagarse, la estela no cambia de tono.
    composite: HEAD + FIELD + `
uniform sampler2D uSrc, uTrail, uAtlas; uniform vec4 uCover;
uniform float uHasSrc, uDim, uTrailGain, uGlow, uGlowLod, uFillA, uFill, uCell, uThresh, uAura, uAtlasLod;
uniform vec3 uInk, uBg; uniform int uCols, uGlyphs;
void main() {
  vec2 pix = vec2(vUv.x, 1. - vUv.y) * uCanvas;
  vec3 col;
  if (uHasSrc > .5) col = texture(uSrc, (pix - uCover.xy) / uCover.zw).rgb * uDim;
  else col = uBg * max(0., 1. - length(pix - uCanvas * .5) / (max(uCanvas.x, uCanvas.y) * .7));
  vec2 tuv = pix / uCanvas;
  vec3 light = texture(uTrail, tuv).rgb * uTrailGain;
  if (uGlow > 0.) light += textureLod(uTrail, tuv, uGlowLod).rgb * uGlow;
  col += pow(light, vec3(1. / 2.2));
  if (uFillA > 0. && uHasMask > .5) {
    vec2 cell = floor(pix / uCell);
    vec2 fd = fieldAt((cell + .5) * uCell);
    uint gi = uint(cell.y) * uint(uCols) + uint(cell.x);
    if (fd.x > uAura && fd.y >= uThresh && float((gi * 2654435761u) % 100u) < uFill) {
      uint h = (uint(cell.y + 1.) * 73856093u) ^ (uint(cell.x + 1.) * 19349663u);
      int g = int(h % uint(uGlyphs));
      vec2 a = (fract(pix / uCell) - .5) / 1.24 + .5;
      col += uInk * uFillA * textureLod(uAtlas, (vec2(g % 4, g / 4) + a) / 4., uAtlasLod).r;
    }
  }
  o = vec4(clamp(col, 0., 1.), 1.);
}`,
  };
  // 4 · los glifos: seis vértices por casilla, en una sola llamada (instancias). El glifo mira hacia
  // donde se mueve; quieto, a lo largo del contorno (como antes).
  const GLYPH_V = `#version 300 es
precision highp float; precision highp int;
` + FIELD + `
uniform sampler2D uState; uniform float uCell; uniform int uCols, uGlyphs; uniform vec3 uInkLin;
out vec2 vAt; out vec3 vCol;
const vec2 CORNER[6] = vec2[6](vec2(-1., -1.), vec2(1., -1.), vec2(-1., 1.), vec2(-1., 1.), vec2(1., -1.), vec2(1., 1.));
void main() {
  ivec2 ij = ivec2(gl_InstanceID % uCols, gl_InstanceID / uCols);
  vec4 s = texelFetch(uState, ij, 0);
  vAt = vec2(0.); vCol = vec3(0.);
  if (s.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 p = (vec2(ij) + .5) * uCell + s.xy;
  vec2 v = flowAt(p).xy, n = uHasMask > .5 ? normalAt(p) : vec2(0.);
  vec2 dir = v + vec2(-n.y, n.x) * .8;
  float l = length(dir);
  dir = l > 1e-3 ? dir / l : vec2(1., 0.);
  vec2 c = CORNER[gl_VertexID];
  vec2 q = vec2(c.x * dir.x - c.y * dir.y, c.x * dir.y + c.y * dir.x) * uCell * .62;
  vec2 at = p + q;
  gl_Position = vec4(at / uCanvas * 2. - 1., 0., 1.);
  uint h = (uint(ij.y + 1) * 73856093u) ^ (uint(ij.x + 1) * 19349663u);
  int g = int(h % uint(uGlyphs));
  vAt = (vec2(g % 4, g / 4) + (c * .5 + .5)) / 4.;
  // Como antes en el aura: en el mismo borde, blanco incandescente y a toda luz; más adentro, la tinta
  // y menos luz. Los nacidos del movimiento, en la tinta, más vivos cuanto más deprisa.
  float k = clamp(s.w >= 2.5 ? s.w - 3. : s.w - 1., 0., 1.);
  float inc = s.w >= 2.5 ? k * .35 : clamp(1. - k * 2.4, 0., 1.);
  float depth = s.w >= 2.5 ? .6 + .4 * k : pow(1. - k, 1.2);
  // (la estela guarda luz lineal: la caída de antes, que era sobre el valor de pantalla, va a la 2,2)
  vCol = mix(uInkLin, vec3(1.), inc) * pow(depth * pow(1. - clamp(s.z, 0., 1.), 1.6), 2.2);
}`;

  const G = { canvas: null, gl: null, failed: false, lost: 0, prog: {}, tex: {}, fbo: {}, size: {}, fmt: {}, quad: null, none: null, stateFloat: false,
    grid: { cols: 0, rows: 0, cell: 0, cur: 0 }, luma: { w: 0, h: 0, cur: 0, have: false, flow: false }, field: { w: 0, h: 0, seq: null, have: false },
    lastStamp: null, lastSrc: null, lastT: 0, frame: 0, frames: 0, ms: 0, idle: 0, srcSize: [0, 0] };
  const stamps = new WeakMap();

  function program(gl, vert, frag) {
    const make = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('FLOW: sombreador: ' + gl.getShaderInfoLog(sh)); return sh; };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vert)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('FLOW: programa: ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  function atlas(gl) {
    const c = document.createElement('canvas'), side = ATLAS_CELL * ATLAS_N;
    c.width = c.height = side;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, side, side);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold ' + Math.round(ATLAS_CELL * 0.8) + 'px monospace';
    const chars = Array.from((window._sfStepHelpers && window._sfStepHelpers.chars) || CHARS).slice(0, ATLAS_N * ATLAS_N);
    chars.forEach((ch, i) => x.fillText(ch, (i % ATLAS_N + 0.5) * ATLAS_CELL, ((i / ATLAS_N | 0) + 0.5) * ATLAS_CELL));
    gl.bindTexture(gl.TEXTURE_2D, G.tex.atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    G.glyphs = chars.length;
  }
  function ensureGl() {
    if (G.gl) return true;
    if (G.failed) return false;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('FLOW: sin WebGL 2');
      G.stateFloat = !!gl.getExtension('EXT_color_buffer_float');
      if (!G.stateFloat && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('FLOW: la gráfica no dibuja en coma flotante');
      G.prog = {
        luma: program(gl, VERT, FRAG.luma), flow: program(gl, VERT, FRAG.flow), reduce: program(gl, VERT, FRAG.reduce), update: program(gl, VERT, FRAG.update),
        decay: program(gl, VERT, FRAG.decay), glyph: program(gl, GLYPH_V, FRAG.glyphF), composite: program(gl, VERT, FRAG.composite),
      };
      G.quad = gl.createVertexArray();
      gl.bindVertexArray(G.quad);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      G.none = gl.createVertexArray();
      gl.bindVertexArray(null);
      const tex = (name, min, mag) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); G.tex[name] = t; G.size[name] = [0, 0]; return t; };
      tex('src', gl.LINEAR); tex('field', gl.LINEAR); tex('atlas', gl.LINEAR_MIPMAP_LINEAR); tex('dummy', gl.NEAREST, gl.NEAREST);
      tex('Y0', gl.LINEAR_MIPMAP_NEAREST); tex('Y1', gl.LINEAR_MIPMAP_NEAREST); tex('f3', gl.LINEAR); tex('f2', gl.LINEAR); tex('f1a', gl.LINEAR); tex('f1b', gl.LINEAR); tex('chg', gl.NEAREST, gl.NEAREST);
      tex('S0', gl.NEAREST, gl.NEAREST); tex('S1', gl.NEAREST, gl.NEAREST); tex('trail', gl.LINEAR_MIPMAP_LINEAR);
      for (const name of ['Y0', 'Y1', 'f3', 'f2', 'f1a', 'f1b', 'chg', 'S0', 'S1', 'trail']) G.fbo[name] = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, G.tex.dummy);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      G.canvas = canvas; G.gl = gl;
      atlas(gl);
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); G.lost++; forget(); G.gl = null; });
      return true;
    } catch (error) { console.warn(String(error && error.message || error)); G.failed = true; G.gl = null; return false; }
  }
  function forget() {
    G.grid.cols = 0; G.luma.have = G.luma.flow = false; G.luma.w = 0; G.field.have = false; G.field.seq = null; G.field.w = 0;
    G.lastStamp = null; G.lastSrc = null; G.lastT = 0; G.trailW = 0;
    for (const k in G.size) G.size[k] = [0, 0];
  }
  function release() {
    if (!G.gl) return;
    const lose = G.gl.getExtension('WEBGL_lose_context');
    forget(); G.gl = null;
    if (lose) lose.loseContext();
    if (G.canvas) { G.canvas.width = G.canvas.height = 1; G.canvas = null; }
  }
  // Un destino del tamaño pedido (se rehace solo si cambia); deja enlazado su framebuffer.
  function target(name, w, h, internal, format, type, mips) {
    const gl = G.gl;
    gl.bindTexture(gl.TEXTURE_2D, G.tex[name]);
    if (G.size[name][0] !== w || G.size[name][1] !== h || G.fmt[name] !== internal) {
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      G.size[name] = [w, h]; G.fmt[name] = internal;
      gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.tex[name], 0);
      if (format === gl.RGBA && type !== gl.UNSIGNED_BYTE) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[name]);
    gl.viewport(0, 0, w, h);
  }
  function bind(unit, name, at) { const gl = G.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, G.tex[name]); if (at) gl.uniform1i(at, unit); }
  function quad() { const gl = G.gl; gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  function ink(text) {
    const s = String(text || '#ffffff');
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
    if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255];
    const h = s.replace('#', '');
    const v = h.length === 3 ? h.split('').map(c => parseInt(c + c, 16)) : [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16));
    return v.map(c => (isFinite(c) ? c : 255) / 255);
  }
  // ¿Llegó un cuadro nuevo de la cámara? El flujo se mide entre cuadros distintos y las partículas
  // avanzan una vez por cuadro medido, no por vuelta de dibujo.
  function freshOf(o) {
    const src = o.source;
    if (!src) return false;
    let key;
    if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) {
      let st = stamps.get(src);
      if (!st) {
        st = { n: 0, live: false };
        stamps.set(src, st);
        // (se deja de escuchar cuando FLOW lleva un rato sin dibujar; se vuelve a pedir al volver)
        if (src.requestVideoFrameCallback) { const cb = (now, meta) => { st.n = (meta && meta.presentedFrames) || st.n + 1; if (performance.now() - G.lastT < 2000) src.requestVideoFrameCallback(cb); else stamps.delete(src); }; src.requestVideoFrameCallback(cb); st.live = true; }
      }
      key = st.live ? st.n : performance.now();
    } else key = o.stamp ? o.stamp : performance.now();
    const fresh = key !== G.lastStamp || src !== G.lastSrc;
    G.lastStamp = key; G.lastSrc = src;
    return fresh;
  }
  function setField(gl, P) {
    gl.uniform4f(P.u.uCoverM, G.coverM[0], G.coverM[1], G.coverM[2], G.coverM[3]);
    gl.uniform2f(P.u.uMaskTexel, 1 / Math.max(1, G.field.w), 1 / Math.max(1, G.field.h));
    gl.uniform2f(P.u.uCanvas, G.cw, G.ch);
    gl.uniform1f(P.u.uHasMask, G.hasMask ? 1 : 0);
    gl.uniform1f(P.u.uHasFlow, G.luma.flow ? 1 : 0);
  }

  function frame(ctx, o) {
    if (!o || !ensureGl()) return false;
    const started = performance.now();
    try {
      draw(ctx, o, o.now != null ? +o.now : started);
    } catch (error) {
      console.warn(String(error && error.message || error));
      G.failed = true; release();
      return false;
    }
    G.frames++; G.ms += (performance.now() - started - G.ms) * 0.1;
    clearTimeout(G.idle);
    G.idle = setTimeout(release, 4000);                    // (fuera de FLOW la gráfica se suelta)
    return true;
  }

  function draw(ctx, o, started) {
    const gl = G.gl, cw = ctx.canvas.width | 0, ch = ctx.canvas.height | 0;
    if (!cw || !ch) return;
    if (G.canvas.width !== cw || G.canvas.height !== ch) { G.canvas.width = cw; G.canvas.height = ch; }
    G.cw = cw; G.ch = ch;
    const eff = o.eff || {}, cell = Math.max(4, Math.round(eff.density || 8));
    const dt = G.lastT ? Math.min(0.1, Math.max(0, (started - G.lastT) / 1000)) : 1 / 30;
    G.lastT = started; G.frame++;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    // ── La cámara y el encuadre (cubrir, como el dibujo de siempre) ──
    const src = o.source || null;
    let cover = [0, 0, cw, ch];
    if (src) {
      const sw = o.sw || src.videoWidth || src.width, sh = o.sh || src.videoHeight || src.height;
      const va = sw / sh, ca = cw / ch;
      cover = va > ca ? [(cw - ch * va) / 2, 0, ch * va, ch] : [0, (ch - cw / va) / 2, cw, cw / va];
      bind(0, 'src');
      if (G.srcSize[0] === sw && G.srcSize[1] === sh && G.size.src[0] === sw) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); G.srcSize = [sw, sh]; G.size.src = [sw, sh]; }
    }
    G.coverM = src ? cover : [0, 0, cw, ch];

    // ── 1 y 2 · brillo y flujo (solo con un cuadro nuevo) ──
    const L = G.luma, fresh = freshOf(o);
    const lw = Math.max(16, Math.ceil(cw / 2)), lh = Math.max(16, Math.ceil(ch / 2));
    if (!src) { L.have = L.flow = false; }
    else if (fresh) {
      if (L.w !== lw || L.h !== lh || L.src !== src) { L.w = lw; L.h = lh; L.src = src; L.have = L.flow = false; }
      const now = L.cur ? 'Y1' : 'Y0', prev = L.cur ? 'Y0' : 'Y1', Pl = G.prog.luma;
      target(now, lw, lh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, true);
      gl.useProgram(Pl.p); bind(0, 'src', Pl.u.uSrc);
      gl.uniform4f(Pl.u.uCover, cover[0], cover[1], cover[2], cover[3]); gl.uniform2f(Pl.u.uCanvas, cw, ch); gl.uniform2f(Pl.u.uTap, cw / lw * 0.5, ch / lh * 0.5);
      quad();
      gl.bindTexture(gl.TEXTURE_2D, G.tex[now]); gl.generateMipmap(gl.TEXTURE_2D);
      if (L.have) {
        let init = null;
        const F = G.prog.flow, fine = L.f1 === 'f1a' ? 'f1b' : 'f1a';
        gl.useProgram(F.p);
        for (const [lod, name] of [[3, 'f3'], [2, 'f2'], [1, fine]]) {
          const tw = Math.max(2, lw >> lod), th = Math.max(2, lh >> lod), hold = lod === 1 && L.flow;
          target(name, tw, th, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
          gl.useProgram(F.p);
          bind(1, now, F.u.uNow); bind(2, prev, F.u.uPrev); bind(3, init || now, F.u.uInit);
          bind(4, hold ? L.f1 : 'dummy', F.u.uPrevFlow); bind(5, lod === 3 ? 'dummy' : 'f3', F.u.uCoarse); bind(6, lod === 1 ? 'chg' : 'dummy', F.u.uChange);
          gl.uniform1f(F.u.uHasInit, init ? 1 : 0); gl.uniform2f(F.u.uTexel, 1 / tw, 1 / th); gl.uniform1f(F.u.uLod, lod);
          gl.uniform2f(F.u.uGate, GATE[0], lod === 1 ? GATE[1] : 0); gl.uniform1f(F.u.uHold, hold ? 1 : 0);
          quad();
          if (lod === 3) {
            const R = G.prog.reduce;
            target('chg', 1, 1, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
            gl.useProgram(R.p); bind(0, 'f3', R.u.uTex); gl.uniform2i(R.u.uSize, tw, th);
            quad();
          }
          init = name;
        }
        L.f1 = fine; L.flow = true;
      }
      L.have = true; L.cur ^= 1;
    }

    // ── La silueta: se sube cuando cambia ──
    const Fd = G.field;
    G.hasMask = !!(o.mask && o.dist && o.mw && o.mh);
    if (G.hasMask && (o.seq == null || o.seq !== Fd.seq || Fd.w !== o.mw || Fd.h !== o.mh || !Fd.have)) {
      const n = o.mw * o.mh;
      if (!Fd.buf || Fd.buf.length !== n * 2) Fd.buf = new Float32Array(n * 2);
      const buf = Fd.buf, m = o.mask, d = o.dist;
      for (let i = 0, j = 0; i < n; i++, j += 2) { buf[j] = d[i] > 9000 ? 0 : d[i]; buf[j + 1] = m[i]; }
      bind(0, 'field');
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, o.mw, o.mh, 0, gl.RG, gl.FLOAT, buf);
      Fd.w = o.mw; Fd.h = o.mh; Fd.seq = o.seq == null ? null : o.seq; Fd.have = true;
    }
    const fieldTex = G.hasMask ? 'field' : 'dummy', flowTex = L.flow ? L.f1 : 'dummy';

    // ── 3 · las partículas ──
    const cols = Math.ceil(cw / cell), rows = Math.ceil(ch / cell), Gr = G.grid;
    const stIn = G.stateFloat ? gl.RGBA32F : gl.RGBA16F, stType = G.stateFloat ? gl.FLOAT : gl.HALF_FLOAT;
    if (Gr.cols !== cols || Gr.rows !== rows || Gr.cell !== cell) {
      Gr.cols = cols; Gr.rows = rows; Gr.cell = cell; Gr.cur = 0;
      for (const name of ['S0', 'S1']) { G.size[name] = [0, 0]; target(name, cols, rows, stIn, gl.RGBA, stType); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    }
    const aura = +o.aura || 12, thresh = (eff.thresh == null ? 50 : eff.thresh) / 100;
    const from = Gr.cur ? 'S1' : 'S0', to = Gr.cur ? 'S0' : 'S1', U = G.prog.update;
    target(to, cols, rows, stIn, gl.RGBA, stType);
    gl.useProgram(U.p); setField(gl, U);
    bind(0, from, U.u.uState); bind(1, fieldTex, U.u.uField); bind(2, flowTex, U.u.uFlow); bind(3, L.flow ? 'chg' : 'dummy', U.u.uChange);
    gl.uniform1f(U.u.uCell, cell); gl.uniform1f(U.u.uAura, aura); gl.uniform1f(U.u.uFresh, fresh && L.flow ? 1 : 0);
    gl.uniform1f(U.u.uDt, dt); gl.uniform1f(U.u.uFrame, G.frame % 4096); gl.uniform1f(U.u.uDrift, 0.35 * cell / 8);
    gl.uniform1f(U.u.uMinSpeed, 1.0); gl.uniform1f(U.u.uMinEnergy, 0.004);
    quad();
    Gr.cur ^= 1;

    // ── 4 · la estela y los glifos ──
    // (como antes: si la estela va o no lo dice el deslizador; cuánto dura, su valor suavizado)
    const trailK = Math.max(0, Math.min(100, eff.trail == null ? +o.trail || 0 : eff.trail)) / 100;
    const trailOn = (o.trail == null ? trailK : +o.trail) > 0;
    const glow = 0.2, mipsLod = 2;
    target('trail', cw, ch, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, true);
    if (!trailOn) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    else {
      // TRAIL de antes: cada cuadro se borraba (0,25 − 0,23 · TRAIL) de la estela. Aquí es lo mismo,
      // multiplicando la luz lineal (remain^2,2: en pantalla, «remain») y por tiempo, no por vuelta.
      const remain = 1 - (0.25 - 0.23 * trailK), k = Math.pow(remain, 2.2 * dt * 30);
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR); gl.blendColor(k, k, k, k);
      gl.useProgram(G.prog.decay.p); quad();
    }
    const inkRgb = ink(o.ink), inkLin = inkRgb.map(c => Math.pow(c, 2.2));
    const Gp = G.prog.glyph;
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(Gp.p); setField(gl, Gp);
    bind(0, Gr.cur ? 'S1' : 'S0', Gp.u.uState); bind(1, fieldTex, Gp.u.uField); bind(2, flowTex, Gp.u.uFlow); bind(3, 'atlas', Gp.u.uAtlas);
    gl.uniform1f(Gp.u.uCell, cell); gl.uniform1i(Gp.u.uCols, cols); gl.uniform1i(Gp.u.uGlyphs, G.glyphs); gl.uniform3f(Gp.u.uInkLin, inkLin[0], inkLin[1], inkLin[2]);
    gl.bindVertexArray(G.none);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, cols * rows);
    gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
    bind(0, 'trail'); gl.generateMipmap(gl.TEXTURE_2D);

    // ── 5 · al lienzo ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    const C = G.prog.composite, rms = +o.rms || 0, fill = eff.fill == null ? 35 : eff.fill;
    gl.useProgram(C.p); setField(gl, C);
    bind(0, src ? 'src' : 'dummy', C.u.uSrc); bind(1, 'trail', C.u.uTrail); bind(2, 'atlas', C.u.uAtlas); bind(3, fieldTex, C.u.uField); bind(4, flowTex, C.u.uFlow);
    gl.uniform4f(C.u.uCover, cover[0], cover[1], cover[2], cover[3]);
    gl.uniform1f(C.u.uHasSrc, src ? 1 : 0);
    gl.uniform1f(C.u.uDim, Math.max(0, Math.min(100, eff.dim == null ? 60 : eff.dim)) / 100);
    gl.uniform1f(C.u.uTrailGain, trailOn ? 0.85 : 1);
    gl.uniform1f(C.u.uGlow, glow); gl.uniform1f(C.u.uGlowLod, mipsLod);
    // relleno: el alfa de antes (glifos quietos, fuera de la estela, como antes)
    const fillA = Math.min(0.35, (0.15 + 0.07 * rms) * fill / 40);
    gl.uniform1f(C.u.uFillA, fill > 0 ? fillA : 0); gl.uniform1f(C.u.uFill, fill);
    gl.uniform1f(C.u.uCell, cell); gl.uniform1f(C.u.uThresh, thresh); gl.uniform1f(C.u.uAura, aura);
    gl.uniform1f(C.u.uAtlasLod, Math.max(0, Math.log2(ATLAS_CELL / (cell * 1.24)) - 0.7));
    gl.uniform3f(C.u.uInk, inkRgb[0], inkRgb[1], inkRgb[2]);
    const glowA = 0.08 + rms * 0.04;
    gl.uniform3f(C.u.uBg, inkRgb[0] * glowA, inkRgb[1] * glowA, inkRgb[2] * glowA);
    gl.uniform1i(C.u.uCols, cols); gl.uniform1i(C.u.uGlyphs, G.glyphs);
    quad();

    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.drawImage(G.canvas, 0, 0, cw, ch);
    ctx.restore();
  }

  function reset() {
    if (!G.gl) return;
    G.luma.have = G.luma.flow = false; G.lastStamp = null; G.lastSrc = null; G.lastT = 0; G.grid.cols = 0;
    const gl = G.gl;
    if (G.size.trail[0]) { target('trail', G.size.trail[0], G.size.trail[1], gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  // (pruebas) las partículas vivas tal como están en la gráfica
  function probe() {
    if (!G.gl || !G.grid.cols) return null;
    const gl = G.gl, Gr = G.grid, name = Gr.cur ? 'S1' : 'S0';
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[name]);
    const n = Gr.cols * Gr.rows, data = new Float32Array(n * 4);
    gl.readPixels(0, 0, Gr.cols, Gr.rows, gl.RGBA, gl.FLOAT, data);
    const out = [];
    for (let k = 0; k < n; k++) {
      const w = data[k * 4 + 3];
      if (w <= 0) continue;
      const i = k % Gr.cols, j = (k / Gr.cols) | 0;
      out.push({ k, x: (i + 0.5) * Gr.cell + data[k * 4], y: (j + 0.5) * Gr.cell + data[k * 4 + 1], age: data[k * 4 + 2], kind: w < 2.5 ? 'contorno' : 'movimiento' });
    }
    return { cols: Gr.cols, rows: Gr.rows, cell: Gr.cell, particles: out };
  }
  // (pruebas) el flujo medido en un punto del lienzo, en puntos por cuadro
  function flowAt(x, y) {
    if (!G.gl || !G.luma.flow) return null;
    const gl = G.gl, [w, h] = G.size[G.luma.f1];
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[G.luma.f1]);
    const px = new Float32Array(4);
    gl.readPixels(Math.min(w - 1, Math.floor(x / G.cw * w)), Math.min(h - 1, Math.floor(y / G.ch * h)), 1, 1, gl.RGBA, gl.FLOAT, px);
    return { dx: px[0] * G.cw, dy: px[1] * G.ch, energy: px[2], change: px[3] };
  }

  window.FlipFlow = {
    frame, reset, release, probe, flowAt,
    stats: () => ({ frames: G.frames, ms: +G.ms.toFixed(2), gpu: !!G.gl, failed: G.failed, stateFloat: G.stateFloat }),
  };
})();
// ════════════════════════════════════════════════════════════════════
// SILHOUETTE FLOW  —  isolated standalone component
// ════════════════════════════════════════════════════════════════════
{
  // ── State ──────────────────────────────────────────────────────────
  let _sfRafId         = 0;
  let flowGeneration = 0;
  let _sfActive        = false;
  let _sfColorKey      = 'palette';
  let _sfAuraKey       = 'm';
  let _sfMaskSeq       = -1;     // última máscara del detector ya incorporada
  let _sfVectors       = null;   // campo de distancias de esa máscara
  let _sfVectorsKey    = '';
  let _sfPretextCache  = null;   // {chars:[{ch,x,y}], cw, ch}
  let _sfResizeTimer   = 0;
  let _sfMode          = 'cam';  // 'cam' | 'audio'
  let _sfAudioStartT   = 0;
  let _sfFreqData      = null;
  let _sfMaskSmooth    = null;   // persistent Float32Array — temporal smoothing of the raw mask (anti-snapping)
  const _sfEff = { density: window._sfParams.density, fill: window._sfParams.fill, thresh: window._sfParams.thresh, dim: window._sfParams.dim, trail: window._sfParams.trail }; // eased param values (lerp target = SFP)

  const SF_AURA_DEPTH  = { s: 6, m: 12, l: 22 };
  const SF_COLOR_MAP   = {
    white  : '#ffffff',
    green  : '#00ff41',
    cyan   : '#00e5ff',
    orange : '#ff6d00',
  };
  const SF_CHARS       = '01アイウエオカキクケコ★◆●○';

  // ── Playground params (FLARE/DENSITY/FILL/THRESH/DIM) ────────────────
  // Live reference to the globally-declared window._sfParams (see near
  // saveSettings) so sliders below can read/write it directly and the
  // render loops pick up changes on the very next frame — no re-kick needed.
  const SFP = window._sfParams;
  function _sfFontSize() { return Math.round(_sfEff.density); }  // DENSITY = grid font size (px), eased

  // Per-frame ease of DENSITY/FILL/THRESH/DIM toward their slider targets
  // (α~0.25) — keeps slider drags and subject motion feeling fluid instead
  // of snapping frame-to-frame.
  function _sfUpdateEff() {
    const a = 0.25;
    _sfEff.density += (SFP.density - _sfEff.density) * a;
    _sfEff.fill     += (SFP.fill    - _sfEff.fill)    * a;
    _sfEff.thresh   += (SFP.thresh  - _sfEff.thresh)  * a;
    _sfEff.dim      += (SFP.dim     - _sfEff.dim)     * a;
    _sfEff.trail    += (SFP.trail   - _sfEff.trail)   * a;
  }

  // Temporal smoothing of the raw confidence/binary mask — reallocates on
  // size change. Feeds the distance field so silhouette edges glide instead
  // of jittering frame to frame.
  function _sfSmoothMask(raw, W, H, blend = 0.35) {
    const n = W * H;
    if (!_sfMaskSmooth || _sfMaskSmooth.length !== n) {
      _sfMaskSmooth = new Float32Array(raw);
      return _sfMaskSmooth;
    }
    for (let i = 0; i < n; i++) _sfMaskSmooth[i] += (raw[i] - _sfMaskSmooth[i]) * blend;
    return _sfMaskSmooth;
  }
  function _sfFont()     { return `bold ${_sfFontSize()}px monospace`; }

  // FILL progressive interior population: deterministic per-glyph hash so
  // the SAME subset of grid glyphs is "on" every frame at a given fill%
  // (no per-frame Math.random() — that would flicker). 0% → nothing lights
  // up (contour-only), 100% → every eligible interior glyph lights up.
  function _sfFillInclude(gi, fillPct) {
    if (fillPct <= 0) return false;
    if (fillPct >= 100) return true;
    return ((gi * 2654435761) >>> 0) % 100 < fillPct;
  }

  // rgb(...)/#hex → rgba(...) string helper for the glow gradient
  function _sfRGBA(color, a) {
    if (color.startsWith('rgb(')) return color.replace('rgb(', 'rgba(').replace(')', `,${a})`);
    const h = color.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16) || 0;
    const g = parseInt(h.substring(2, 4), 16) || 0;
    const b = parseInt(h.substring(4, 6), 16) || 0;
    return `rgba(${r},${g},${b},${a})`;
  }

  // Mix a rgb(...)/#hex colour toward white by t (0..1) — used near the
  // aura's inner edge for an incandescent look (no shadowBlur needed).
  function _sfMixWhite(color, t) {
    t = Math.max(0, Math.min(1, t));
    if (t <= 0) return color;
    let r, g, b;
    if (color.startsWith('rgb(')) {
      const m = color.match(/rgb\((\d+),(\d+),(\d+)\)/);
      r = m ? +m[1] : 255; g = m ? +m[2] : 255; b = m ? +m[3] : 255;
    } else {
      const h = color.replace('#', '');
      r = parseInt(h.substring(0, 2), 16) || 0;
      g = parseInt(h.substring(2, 4), 16) || 0;
      b = parseInt(h.substring(4, 6), 16) || 0;
    }
    r = Math.round(r + (255 - r) * t);
    g = Math.round(g + (255 - g) * t);
    b = Math.round(b + (255 - b) * t);
    return `rgb(${r},${g},${b})`;
  }


  // ── Elements ────────────────────────────────────────────────────────
  const sfCanvas  = document.getElementById('sflowCanvas');
  const sfBadge   = document.getElementById('sflowStatusBadge');
  const sfCtx     = sfCanvas.getContext('2d', { willReadFrequently: true });

  // ── TRAIL: persistent offscreen canvas the aura glyphs are stamped onto
  // so they leave a fading estela instead of vanishing frame-to-frame.
  // Transparent (not black) so fading via destination-out erases toward
  // nothing instead of muddying grey. Reallocated on resize.
  let _sfTrailCanvas = null;
  let _sfTrailCtx    = null;
  let _sfTrailFrame  = 0; // parity counter — throttles the micro-blur to every other frame
  function _sfEnsureTrailCanvas(W, H) {
    if (!_sfTrailCanvas) {
      _sfTrailCanvas = document.createElement('canvas');
      _sfTrailCtx    = _sfTrailCanvas.getContext('2d');
    }
    if (_sfTrailCanvas.width !== W || _sfTrailCanvas.height !== H) {
      _sfTrailCanvas.width  = W;
      _sfTrailCanvas.height = H;
    }
  }
  // Fades + softens the trail canvas in place, once per frame, BEFORE the
  // current frame's aura glyphs are stamped on top. `fade` (0..1] controls
  // how much erases per frame — higher = shorter-lived trail.
  function _sfTrailStep(fade) {
    const W = _sfTrailCanvas.width, H = _sfTrailCanvas.height;
    const tctx = _sfTrailCtx;
    tctx.save();
    tctx.globalCompositeOperation = 'destination-out';
    tctx.fillStyle = `rgba(0,0,0,${fade})`;
    tctx.fillRect(0, 0, W, H);
    tctx.restore();
    // "smooth smooth": cheap diffusion of the OLD trail (no filter:blur
    // cost) — re-stamp it over itself at a sub-pixel offset + partial
    // alpha every other frame, alternating offset sign.
    _sfTrailFrame++;
    if (_sfTrailFrame % 2 === 0) {
      const off = (_sfTrailFrame % 4 === 0) ? 0.5 : -0.5;
      tctx.save();
      tctx.globalAlpha = 0.5;
      tctx.drawImage(_sfTrailCanvas, off, off);
      tctx.restore();
    }
  }

  // ── Pretext grid (cached per canvas size) ───────────────────────────
  function _sfBuildGrid(cw, ch) {
    const fontSize = _sfFontSize();
    if (_sfPretextCache?.cw === cw && _sfPretextCache.ch === ch && _sfPretextCache.fontSize === fontSize) {
      return _sfPretextCache;
    }
    const chars = [];
    for (let y = fontSize, row = 0; y < ch; y += fontSize, row++) {
      for (let x = 0, col = 0; x < cw; x += fontSize, col++) {
        const index = ((Math.imul(row + 1, 73856093) ^ Math.imul(col + 1, 19349663)) >>> 0) % SF_CHARS.length;
        chars.push({ ch: SF_CHARS[index], x, y });
      }
    }
    _sfPretextCache = { chars, cw, ch, fontSize };
    return _sfPretextCache;
  }

  // ── Chamfer distance + Sobel normal/tangent ──────────────────────────
  let flowVectors;
  function _sfBuildVectors(mask, W, H, maxDist, threshold) {
    // threshold: 0-1 confidence cutoff for inside/outside (default 0.5).
    // Lower = more generous/inflated silhouette, higher = stricter.
    if (typeof threshold !== 'number' || !isFinite(threshold)) threshold = 0.5;
    // dist[i] = distance to nearest boundary pixel
    if (flowVectors?.dist.length !== W * H) {
      flowVectors = { dist:new Float32Array(W * H), nx:new Float32Array(W * H), ny:new Float32Array(W * H) };
    }
    const { dist, nx, ny } = flowVectors;
    const LARGE = 9999;
    dist.fill(LARGE);

    // Mark boundary: inside (mask >= threshold) pixels adjacent to outside
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i   = y * W + x;
        const val = mask[i] >= threshold ? 1 : 0;
        if (val === 0) { dist[i] = 0; continue; }
        // check 4-neighbours
        let onEdge = false;
        if (x > 0     && mask[i - 1]   < threshold) onEdge = true;
        if (x < W - 1 && mask[i + 1]   < threshold) onEdge = true;
        if (y > 0     && mask[i - W]   < threshold) onEdge = true;
        if (y < H - 1 && mask[i + W]   < threshold) onEdge = true;
        if (onEdge) dist[i] = 0;
      }
    }

    // 2-pass chamfer (distance 1 for cardinal, 1.414 for diagonal)
    // Forward pass
    for (let y = 1; y < H; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (mask[i] < threshold) continue;
        const d1 = dist[(y-1)*W + (x-1)] + 1.414;
        const d2 = dist[(y-1)*W +  x   ] + 1.0;
        const d3 = dist[(y-1)*W + (x+1)] + 1.414;
        const d4 = dist[ y   *W + (x-1)] + 1.0;
        dist[i] = Math.min(dist[i], d1, d2, d3, d4);
      }
    }
    // Backward pass
    for (let y = H - 2; y >= 0; y--) {
      for (let x = W - 2; x >= 0; x--) {
        const i = y * W + x;
        if (mask[i] < threshold) continue;
        const d1 = dist[(y+1)*W + (x+1)] + 1.414;
        const d2 = dist[(y+1)*W +  x   ] + 1.0;
        const d3 = dist[(y+1)*W + (x-1)] + 1.414;
        const d4 = dist[ y   *W + (x+1)] + 1.0;
        dist[i] = Math.min(dist[i], d1, d2, d3, d4);
      }
    }

    // Sobel on dist field → outward normal
    nx.fill(0);
    ny.fill(0);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (mask[i] < threshold || dist[i] > maxDist) continue;
        const gx =
          -dist[(y-1)*W+(x-1)] + dist[(y-1)*W+(x+1)]
          -2*dist[y*W+(x-1)]   + 2*dist[y*W+(x+1)]
          -dist[(y+1)*W+(x-1)] + dist[(y+1)*W+(x+1)];
        const gy =
          -dist[(y-1)*W+(x-1)] - 2*dist[(y-1)*W+x] - dist[(y-1)*W+(x+1)]
          +dist[(y+1)*W+(x-1)] + 2*dist[(y+1)*W+x] + dist[(y+1)*W+(x+1)];
        const len = Math.sqrt(gx*gx + gy*gy) || 1;
        nx[i] = -gx / len;  // inward → outward: negate
        ny[i] = -gy / len;
      }
    }
    return flowVectors;
  }

  // ── Badge helper ────────────────────────────────────────────────────
  function _sfBadge(txt) {
    sfBadge.textContent = txt;
    sfBadge.style.display = txt ? '' : 'none';
  }

  // ── Resize canvas to fill container ─────────────────────────────────
  function _sfResize() {
    const area  = document.getElementById('sflowArea');
    const rect  = area.getBoundingClientRect();
    const W     = Math.round(rect.width)  || window.innerWidth;
    const H     = Math.round(rect.height) || (window.innerHeight - 136);
    if (sfCanvas.width !== W || sfCanvas.height !== H) {
      sfCanvas.width  = W;
      sfCanvas.height = H;
      _sfPretextCache = null;   // invalidate grid
    }
  }

  // ── Procedural audio-driven mask ─────────────────────────────────────
  // Returns a Float32Array(maskW*maskH) of confidences, strictly 0 or 1 (no
  // in-between), in the same format _sfBuildVectors expects (>= threshold ==
  // inside), so the existing distance-field / normal / aura-glyph pipeline
  // can consume it unchanged. NOTE: because this mask is binary, THRESH
  // (10-90%) never changes the audio-mode blob's size — any cutoff strictly
  // between 0 and 1 draws the same line. THRESH's visible effect is cam mode
  // only, where MediaPipe's mask is a continuous confidence field.
  function _sfAudioMask(maskW, maskH, t) {
    const mask = new Float32Array(maskW * maskH);
    if (!extAnalyser) return mask;

    const bufLen = extAnalyser.frequencyBinCount;
    if (!_sfFreqData || _sfFreqData.length !== bufLen) _sfFreqData = new Uint8Array(bufLen);
    extAnalyser.getByteFrequencyData(_sfFreqData);

    const bandEnergy = (loFrac, hiFrac) => {
      const lo = Math.floor(loFrac * bufLen);
      const hi = Math.max(lo + 1, Math.floor(hiFrac * bufLen));
      let sum = 0, n = 0;
      for (let i = lo; i < hi && i < bufLen; i++) { sum += _sfFreqData[i]; n++; }
      return n ? (sum / n) / 255 : 0;
    };

    const bass   = bandEnergy(0,    0.08);
    const lowMid = bandEnergy(0.08, 0.25);
    const mid    = bandEnergy(0.25, 0.5);
    const high   = bandEnergy(0.5,  1.0);

    const cx = maskW / 2, cy = maskH / 2;
    const baseR = Math.min(maskW, maskH) * (0.20 + bass * 0.20); // breathes with bass
    const rot   = t * 0.4; // slow rotation

    // Radial deformation: a few harmonics driven by different frequency bands
    const h1k = 3, h1amp = lowMid * baseR * 0.35, h1ph = rot * 1.3;
    const h2k = 5, h2amp = mid    * baseR * 0.25, h2ph = rot * -0.8 + 1.0;
    const h3k = 8, h3amp = high   * baseR * 0.15, h3ph = rot * 2.1;

    for (let y = 0; y < maskH; y++) {
      const dy = y - cy;
      for (let x = 0; x < maskW; x++) {
        const dx = x - cx;
        const theta = Math.atan2(dy, dx);
        const r = baseR
          + h1amp * Math.sin(h1k * theta + h1ph)
          + h2amp * Math.sin(h2k * theta + h2ph)
          + h3amp * Math.sin(h3k * theta + h3ph);
        const rad = Math.sqrt(dx * dx + dy * dy);
        mask[y * maskW + x] = rad <= r ? 1 : 0;
      }
    }
    return mask;
  }

  // Expose the two pure data functions (no closure state, no DOM writes) so
  // FLIP_STEP_ENGINES.flowblob (EDIT pipeline) can reuse the same blob math
  // without duplicating it — see BLOQUE 5 spec.
  window._sfStepHelpers = { audioMask: _sfAudioMask, buildVectors: _sfBuildVectors, chars: SF_CHARS, auraDepth: SF_AURA_DEPTH };

  // En la gráfica (flow.js): los glifos siguen el movimiento real de la imagen. Devuelve false si no
  // hay gráfica, y entonces sigue el dibujo de siempre, en el procesador.
  function _sfGpu(source, sw, sh, stamp, mask, dist, mw, mh, seq) {
    if (!window.FlipFlow) return false;
    const pal = _sfColorKey === 'palette' ? _getPal(false) : null;
    return FlipFlow.frame(sfCtx, { source, sw, sh, stamp, mask, dist, mw, mh, seq, aura: SF_AURA_DEPTH[_sfAuraKey] || SF_AURA_DEPTH.m, ink: pal ? `rgb(${pal.ink[0]},${pal.ink[1]},${pal.ink[2]})` : (SF_COLOR_MAP[_sfColorKey] || '#ffffff'), eff: _sfEff, trail: SFP.trail, rms: FlipAudioReact.read().rms });
  }

  // ── RAF sub-loop: audio-driven render (no camera / no segmenter) ────
  async function _sfLoopAudio() {
    const CW = sfCanvas.width, CH = sfCanvas.height;
    if (!CW || !CH) return;
    if (!extAnalyser) return;

    const t = (performance.now() - _sfAudioStartT) / 1000;

    _sfUpdateEff();

    const maskW = 96;
    const maskH = Math.max(16, Math.round(maskW * CH / CW));
    const auraDepth = SF_AURA_DEPTH[_sfAuraKey] || SF_AURA_DEPTH.m;

    const maskRaw = _sfAudioMask(maskW, maskH, t);
    const maskArr = _sfSmoothMask(maskRaw, maskW, maskH);
    const { dist, nx, ny } = _sfBuildVectors(maskArr, maskW, maskH, auraDepth, _sfEff.thresh / 100);
    if (_sfGpu(null, CW, CH, 0, maskArr, dist, maskW, maskH)) return;

    // ── Colour ──────────────────────────────────────────────────────
    let inkHex;
    if (_sfColorKey === 'palette') {
      const pal = _getPal(false);
      inkHex = `rgb(${pal.ink[0]},${pal.ink[1]},${pal.ink[2]})`;
    } else {
      inkHex = SF_COLOR_MAP[_sfColorKey] || '#ffffff';
    }

    const _sfRms = FlipAudioReact.read().rms;

    // ── Clear: subtle radial glow tinted with ink colour instead of flat
    // black, breathing with rms — keeps the frame from reading as dead.
    sfCtx.save();
    const _sfGlowA = 0.08 + _sfRms * 0.04;
    const _sfGrad  = sfCtx.createRadialGradient(CW / 2, CH / 2, 0, CW / 2, CH / 2, Math.max(CW, CH) * 0.7);
    _sfGrad.addColorStop(0, _sfRGBA(inkHex, _sfGlowA));
    _sfGrad.addColorStop(1, 'rgba(0,0,0,1)');
    sfCtx.fillStyle = _sfGrad;
    sfCtx.fillRect(0, 0, CW, CH);

    // ── Build/use Pretext grid ───────────────────────────────────────
    const grid = _sfBuildGrid(CW, CH);

    // ── Render aura characters (additive light, no shadowBlur) ───────
    sfCtx.textAlign = 'center';
    sfCtx.textBaseline = 'middle';

    const _sfThresh   = _sfEff.thresh / 100;
    const _sfFillMul  = _sfEff.fill / 40;

    // TRAIL: aura/halo glyphs are stamped onto a persistent offscreen
    // canvas (source-over) so old frames linger and fade instead of the
    // aura simply replacing itself; the fill glyphs below stay direct.
    // TRAIL=0 bypasses the trail canvas entirely (auraCtx === sfCtx, same
    // as before this feature — zero extra cost).
    const _sfTrailOn = SFP.trail > 0;
    let _sfAuraCtx = sfCtx;

    sfCtx.save();
    sfCtx.globalCompositeOperation = 'lighter'; // emission — sums luminance instead of painting over

    if (_sfTrailOn) {
      _sfEnsureTrailCanvas(CW, CH);
      const _sfFade = 0.25 - 0.23 * (_sfEff.trail / 100); // lerp(0.25, 0.02, trail/100)
      _sfTrailStep(_sfFade);
      _sfAuraCtx = _sfTrailCtx;
      _sfAuraCtx.save();
      _sfAuraCtx.textAlign = 'center';
      _sfAuraCtx.textBaseline = 'middle';
      _sfAuraCtx.globalCompositeOperation = 'source-over';
    }

    // Halo base pass: same aura glyphs, oversized + very faint — cheap glow
    // footprint with no shadowBlur.
    _sfAuraCtx.font = `bold ${Math.round(_sfFontSize() * 1.4)}px monospace`;
    for (let gi = 0; gi < grid.chars.length; gi++) {
      const g = grid.chars[gi];
      const mx = Math.round((g.x / CW) * maskW) | 0;
      const my = Math.round((g.y / CH) * maskH) | 0;
      if (mx < 0 || mx >= maskW || my < 0 || my >= maskH) continue;
      const mi = my * maskW + mx;
      const d  = dist[mi];
      if (d <= 0 || d > auraDepth) continue;
      const push  = (auraDepth - d) * 0.8;
      const angle = Math.atan2(ny[mi], nx[mi]) + Math.PI / 2;
      _sfAuraCtx.save();
      _sfAuraCtx.globalAlpha = 0.06;
      _sfAuraCtx.fillStyle   = inkHex;
      _sfAuraCtx.translate(g.x + nx[mi] * push, g.y + ny[mi] * push);
      _sfAuraCtx.rotate(angle);
      _sfAuraCtx.fillText(g.ch, 0, 0);
      _sfAuraCtx.restore();
    }

    sfCtx.font = _sfFont();
    if (_sfTrailOn) _sfAuraCtx.font = sfCtx.font;
    for (let gi = 0; gi < grid.chars.length; gi++) {
      const g = grid.chars[gi];
      // Map canvas coord → mask coord (1:1 proportional, no video scale)
      const mx = Math.round((g.x / CW) * maskW) | 0;
      const my = Math.round((g.y / CH) * maskH) | 0;
      if (mx < 0 || mx >= maskW || my < 0 || my >= maskH) continue;

      const mi = my * maskW + mx;
      const d  = dist[mi];
      if (d <= 0) continue;   // outside / exactly on boundary → skip

      if (d <= auraDepth) {
        // Aura band: bright rim glyphs, pushed outward, tangent-rotated.
        // Eased falloff (gradient, not a hard cut) + incandescent shift
        // toward white near the boundary. Goes to the trail canvas (or
        // sfCtx directly when TRAIL=0) so it's what leaves the estela.
        const depthFrac = d / auraDepth;
        const alpha     = Math.pow(1 - depthFrac, 1.6);
        const push      = (auraDepth - d) * 0.8;
        const normX     = nx[mi];
        const normY     = ny[mi];
        const tx        = g.x + normX * push;
        const ty        = g.y + normY * push;
        const angle     = Math.atan2(normY, normX) + Math.PI / 2;
        const col       = _sfMixWhite(inkHex, Math.max(0, 1 - depthFrac * 1.6));

        _sfAuraCtx.save();
        _sfAuraCtx.globalAlpha = alpha;
        _sfAuraCtx.fillStyle   = col;
        _sfAuraCtx.translate(tx, ty);
        _sfAuraCtx.rotate(angle);
        _sfAuraCtx.fillText(g.ch, 0, 0);
        _sfAuraCtx.restore();
      } else if (maskArr[mi] >= _sfThresh && _sfFillInclude(gi, _sfEff.fill)) {
        // Deep interior: tenue static fill glyphs (no push, no rotation).
        // Stable per-glyph hash decides participation (see _sfFillInclude)
        // so FILL sweeps contour→sparse→full without flicker; alpha
        // clamped so 100% doesn't blow out to solid. Always direct to
        // sfCtx — the interior fill never joins the trail/estela.
        const fillAlpha = Math.min(0.35, (0.15 + 0.07 * _sfRms) * _sfFillMul);
        if (fillAlpha > 0.001) {
          sfCtx.save();
          sfCtx.globalAlpha = fillAlpha;
          sfCtx.fillStyle   = inkHex;
          sfCtx.fillText(g.ch, g.x, g.y);
          sfCtx.restore();
        }
      }
    }
    sfCtx.restore(); // composite op

    if (_sfTrailOn) {
      _sfAuraCtx.restore(); // close trail canvas save
      sfCtx.save();
      sfCtx.globalCompositeOperation = 'lighter';
      sfCtx.globalAlpha = 0.85;
      sfCtx.drawImage(_sfTrailCanvas, 0, 0);
      sfCtx.restore();
    }

    sfCtx.restore();
  }

  // ── RAF render loop ─────────────────────────────────────────────────
  // La cámara y la silueta llegan a 30 por segundo: ese es el tope. Una vuelta que no dibuja
  // (el cuadro aún no ha llegado) no cuenta y se repite al refresco siguiente.
  let _sfDrew = false;
  async function _sfLoop() {
    if (!_sfActive) return;
    const generation = flowGeneration;
    _sfDrew = false;
    try {
      await _sfDrawFrame();
    } finally {
      if (_sfActive && generation === flowGeneration) { _sfRafId = 1; scheduleFrame(_sfLoop, 0, !_sfDrew); }
    }
  }
  _sfLoop.maxFps = 30;
  async function _sfDrawFrame() {
    if (_sfMode === 'audio') { _sfDrew = true; await _sfLoopAudio(); return; }

    if (!vid.videoWidth || vid.readyState < 2) return;

    // FLOW usa la cámara de la app, no una propia: el cuadro llega por la vía rápida
    // (sensor.js) y solo si no existe se dibuja el elemento de vídeo.
    flipSensor.prime(vid);
    const fast = flipSensor.current(vid, 150);
    if (!fast && flipSensor.usable(vid) && flipSensor.pending(vid)) return;
    const camSrc = fast ? fast.canvas : vid;
    const VW = fast ? fast.width : vid.videoWidth;
    const VH = fast ? fast.height : vid.videoHeight;
    const CW = sfCanvas.width;
    const CH = sfCanvas.height;
    if (!CW || !CH) return;
    _sfDrew = true;

    // ── Silueta ──────────────────────────────────────────────────────
    // El detector compartido infiere en su worker; aquí se le ofrece el cuadro y se usa la
    // última máscara. Sin máscara todavía (cargando o sin red) se ve la cámara tal cual.
    flipSilhouette.push(camSrc, 0, 0, VW, VH, false);
    const detected = flipSilhouette.latest();
    if (!detected) {
      const [sx, sy, sw, sh] = cropCoordsForDims(VW, VH, CW, CH);
      if (!_sfGpu(camSrc, VW, VH, fast ? fast.at : 0, null)) sfCtx.drawImage(camSrc, sx, sy, sw, sh, 0, 0, CW, CH);
      const phase = flipSilhouette.status();
      if (phase.phase === 'failed') _sfBadge('FLOW — ' + phase.message);
      else if (phase.phase === 'loading') _sfBadge('FLOW — cargando el detector de siluetas…');
      return;
    }
    if (sfBadge.textContent) _sfBadge('');
    const maskW = detected.width;
    const maskH = detected.height;

    _sfUpdateEff();
    // ── Compute aura depth in mask px (scale) ───────────────────────
    const auraDepth = SF_AURA_DEPTH[_sfAuraKey] || SF_AURA_DEPTH.m;

    // El campo de distancias solo se rehace cuando llega una máscara nueva o cambia un ajuste.
    const vectorsKey = auraDepth + ':' + Math.round(_sfEff.thresh);
    if (detected.seq !== _sfMaskSeq || vectorsKey !== _sfVectorsKey || !_sfVectors) {
      if (detected.seq !== _sfMaskSeq) _sfSmoothMask(detected.data, maskW, maskH, 0.6);
      _sfMaskSeq = detected.seq;
      _sfVectorsKey = vectorsKey;
      _sfVectors = _sfBuildVectors(_sfMaskSmooth, maskW, maskH, auraDepth, _sfEff.thresh / 100);
    }
    const maskArr = _sfMaskSmooth;
    const { dist, nx, ny } = _sfVectors;
    if (_sfGpu(camSrc, VW, VH, fast ? fast.at : 0, maskArr, dist, maskW, maskH, _sfMaskSeq + ':' + _sfVectorsKey)) return;

    // ── Colour ──────────────────────────────────────────────────────
    let inkHex;
    if (_sfColorKey === 'palette') {
      const pal = _getPal(false);
      inkHex = `rgb(${pal.ink[0]},${pal.ink[1]},${pal.ink[2]})`;
    } else {
      inkHex = SF_COLOR_MAP[_sfColorKey] || '#ffffff';
    }

    // ── Clear & draw video frame ─────────────────────────────────────
    sfCtx.save();
    sfCtx.fillStyle = '#000';
    sfCtx.fillRect(0, 0, CW, CH);

    // BLOQUE 1 — sin espejo nunca: la orientación real de cámara se respeta
    // en FLOW igual que en el resto de la app (video y aura/glifos sin flip).

    // Fit video into canvas (cover)
    const vAspect = VW / VH;
    const cAspect = CW / CH;
    let dw, dh, dx, dy;
    if (vAspect > cAspect) {
      dh = CH; dw = CH * vAspect; dx = (CW - dw) / 2; dy = 0;
    } else {
      dw = CW; dh = CW / vAspect; dx = 0; dy = (CH - dh) / 2;
    }
    // Each glyph samples the same point in the full camera frame as the cover crop.
    const scaleX = maskW / dw, scaleY = maskH / dh;
    sfCtx.globalAlpha = _sfEff.dim / 100;
    sfCtx.drawImage(camSrc, dx, dy, dw, dh);
    sfCtx.globalAlpha = 1;

    // ── Build/use Pretext grid ───────────────────────────────────────
    const grid = _sfBuildGrid(CW, CH);

    // ── Render aura characters (additive light, no shadowBlur) ───────
    sfCtx.textAlign = 'center';
    sfCtx.textBaseline = 'middle';

    const _sfRms     = FlipAudioReact.read().rms;
    const _sfThresh   = _sfEff.thresh / 100;
    const _sfFillMul  = _sfEff.fill / 40;

    // TRAIL: see _sfLoopAudio for full explanation — same mechanism here.
    const _sfTrailOn = SFP.trail > 0;
    let _sfAuraCtx = sfCtx;

    sfCtx.save();
    sfCtx.globalCompositeOperation = 'lighter'; // emission — sums luminance instead of painting over

    if (_sfTrailOn) {
      _sfEnsureTrailCanvas(CW, CH);
      const _sfFade = 0.25 - 0.23 * (_sfEff.trail / 100); // lerp(0.25, 0.02, trail/100)
      _sfTrailStep(_sfFade);
      _sfAuraCtx = _sfTrailCtx;
      _sfAuraCtx.save();
      _sfAuraCtx.textAlign = 'center';
      _sfAuraCtx.textBaseline = 'middle';
      _sfAuraCtx.globalCompositeOperation = 'source-over';
    }

    // Halo base pass: same aura glyphs, oversized + very faint — cheap glow
    // footprint with no shadowBlur.
    _sfAuraCtx.font = `bold ${Math.round(_sfFontSize() * 1.4)}px monospace`;
    for (let gi = 0; gi < grid.chars.length; gi++) {
      const g = grid.chars[gi];
      const mx = Math.floor((g.x - dx) * scaleX);
      const my = Math.floor((g.y - dy) * scaleY);
      if (mx < 0 || mx >= maskW || my < 0 || my >= maskH) continue;
      const mi = my * maskW + mx;
      const d  = dist[mi];
      if (d <= 0 || d > auraDepth) continue;
      const push  = (auraDepth - d) * 0.8;
      const angle = Math.atan2(ny[mi], nx[mi]) + Math.PI / 2;
      _sfAuraCtx.save();
      _sfAuraCtx.globalAlpha = 0.06;
      _sfAuraCtx.fillStyle   = inkHex;
      _sfAuraCtx.translate(g.x + nx[mi] * push, g.y + ny[mi] * push);
      _sfAuraCtx.rotate(angle);
      _sfAuraCtx.fillText(g.ch, 0, 0);
      _sfAuraCtx.restore();
    }

    sfCtx.font = _sfFont();
    if (_sfTrailOn) _sfAuraCtx.font = sfCtx.font;
    for (let gi = 0; gi < grid.chars.length; gi++) {
      const g = grid.chars[gi];
      // Map canvas coord → mask coord
      const mx = Math.floor((g.x - dx) * scaleX);
      const my = Math.floor((g.y - dy) * scaleY);
      if (mx < 0 || mx >= maskW || my < 0 || my >= maskH) continue;

      const mi = my * maskW + mx;
      const d  = dist[mi];
      if (d <= 0) continue;   // outside / exactly on boundary → skip

      if (d <= auraDepth) {
        // Aura band: bright rim glyphs — density near boundary (d ≈ 0),
        // pushed outward, tangent-rotated. Eased falloff (gradient, not a
        // hard cut) + incandescent shift toward white near the boundary.
        // Goes to the trail canvas (or sfCtx directly when TRAIL=0).
        const depthFrac = d / auraDepth;
        const alpha     = Math.pow(1 - depthFrac, 1.6);
        const push      = (auraDepth - d) * 0.8;
        const normX     = nx[mi];
        const normY     = ny[mi];
        const tx        = g.x + normX * push;
        const ty        = g.y + normY * push;
        const angle     = Math.atan2(normY, normX) + Math.PI / 2;
        const col       = _sfMixWhite(inkHex, Math.max(0, 1 - depthFrac * 1.6));

        _sfAuraCtx.save();
        _sfAuraCtx.globalAlpha = alpha;
        _sfAuraCtx.fillStyle   = col;
        _sfAuraCtx.translate(tx, ty);
        _sfAuraCtx.rotate(angle);
        _sfAuraCtx.fillText(g.ch, 0, 0);
        _sfAuraCtx.restore();
      } else if (maskArr[mi] >= _sfThresh && _sfFillInclude(gi, _sfEff.fill)) {
        // Deep interior: tenue static fill glyphs (no push, no rotation).
        // Which glyphs participate is decided by a stable per-glyph hash
        // (see _sfFillInclude) so FILL sweeps contour→sparse→full without
        // flicker; alpha is clamped so 100% doesn't blow out to solid.
        // Always direct to sfCtx — never joins the trail/estela.
        const fillAlpha = Math.min(0.35, (0.15 + 0.07 * _sfRms) * _sfFillMul);
        if (fillAlpha > 0.001) {
          sfCtx.save();
          sfCtx.globalAlpha = fillAlpha;
          sfCtx.fillStyle   = inkHex;
          sfCtx.fillText(g.ch, g.x, g.y);
          sfCtx.restore();
        }
      }
    }
    sfCtx.restore(); // composite op

    if (_sfTrailOn) {
      _sfAuraCtx.restore(); // close trail canvas save
      sfCtx.save();
      sfCtx.globalCompositeOperation = 'lighter';
      sfCtx.globalAlpha = 0.85;
      sfCtx.drawImage(_sfTrailCanvas, 0, 0);
      sfCtx.restore();
    }

    sfCtx.restore();
  }

  // ── Start (audio-driven, no camera / no MediaPipe) ───────────────────
  function _sfStartAudioMode() {
    flowGeneration++;
    _sfMode = 'audio';
    _sfResize();
    _sfAudioStartT = performance.now();
    _sfActive = true;
    _sfBadge('');
    cancelFrame(_sfLoop);
    _sfRafId = 1; scheduleFrame(_sfLoop);
  }

  // Exposed so startExtAudio() can kick-start FLOW's audio mode when the
  // user is already on the sflow tab when they activate ext audio.
  window._sflowStartExtAudio = function() {
    if (extAudioMode && extAnalyser && !_sfActive) _sfStartAudioMode();
  };

  // ── Start camera ────────────────────────────────────────────────────
  // FLOW comparte la cámara de la app. Con una cámara propia, en Android había que cerrar una
  // y abrir otra al entrar y al salir del módulo, y la segunda apertura podía fallar.
  async function _sfStart(facing) {
    const generation = ++flowGeneration;
    if (extAudioMode && extAnalyser) { _sfStartAudioMode(); return; }
    _sfMode = 'cam';
    _sfMaskSmooth = null;
    _sfMaskSeq = -1;
    _sfVectors = null;
    _sfBadge('FLOW — iniciando cámara…');
    try {
      if (facing && facing !== facingMode) { await startCamera(facing); facingMode = facing; }
      else if (!stream) await startCamera(facingMode);
      if (generation !== flowGeneration) return;
    } catch (e) {
      if (generation !== flowGeneration) return;
      console.warn('SF cam error', e);
      // F5 — móvil: el mic convive con la cámara; solo si la cámara no está disponible se cae
      // al blob de audio del mic.
      if (extMicOnlyMode && extAnalyser) { _sfStartAudioMode(); return; }
      _sfBadge('');            // lo cuenta la puerta de cámara, que ofrece activarla o usar un archivo
      return;
    }

    // La vista previa empieza ya; el detector de siluetas se carga mientras tanto.
    flipSilhouette.start().then(ok => {
      if (generation === flowGeneration && !ok) _sfBadge('FLOW — ' + flipSilhouette.status().message);
    });

    _sfResize();
    _sfActive = true;
    _sfBadge('');
    cancelFrame(_sfLoop);
    _sfRafId = 1; scheduleFrame(_sfLoop);
  }
  // Al entrar en el módulo arranca solo; ya no hace falta pulsar CAM.
  window._sflowAutoStart = function() {
    if (!_sfActive) _sfStart();
  };
  sfCanvas.addEventListener('click', () => {
    if (flipSilhouette.status().phase === 'failed') { _sfBadge('FLOW — cargando el detector de siluetas…'); flipSilhouette.retry(); }
  });

  // Exposed so startMicOnly() can re-acquire FLOW's own camera stream when iOS
  // kills it after a second getUserMedia(audio) call (see F4 mic móvil).
  window._sflowRestartCam = function() {
    if (_sfActive && _sfMode === 'cam' && !stream) startCamera(facingMode).catch(() => {});
  };

  // ── Stop (exposed globally so switchTab can call it) ────────────────
  window._sflowStop = function _sflowStop() {
    flowGeneration++;
    _sfActive = false;
    _stopRecorderSafely(_sfRecorder);
    _sfMode = 'cam';
    cancelFrame(_sfLoop);
    _sfRafId = 0;
    // Clear canvas
    sfCtx.clearRect(0, 0, sfCanvas.width, sfCanvas.height);
    if (_sfTrailCanvas) _sfTrailCtx.clearRect(0, 0, _sfTrailCanvas.width, _sfTrailCanvas.height);
    if (window.FlipFlow) FlipFlow.reset();
    _sfBadge('');
  }

  // ── Button: CAM ─────────────────────────────────────────────────────
  document.getElementById('btnSflowCam').addEventListener('click', () => {
    if (_sfActive) {
      _sflowStop();
    } else {
      _sfStart();
    }
  });

  // ── Button: FLIP ────────────────────────────────────────────────────
  document.getElementById('btnSflowFlip').addEventListener('click', () => {
    if (_sfActive && _sfMode === 'cam') _sfStart(facingMode === 'user' ? 'environment' : 'user');
    else _toggleCamera();
  });

  // ── Color picker ────────────────────────────────────────────────────
  document.querySelectorAll('[data-sflow-color]').forEach(btn => {
    btn.addEventListener('click', () => {
      _sfColorKey = btn.dataset.sflowColor;
      document.querySelectorAll('[data-sflow-color]').forEach(b =>
        b.classList.toggle('active', b === btn));
    });
  });

  // ── Aura size picker ────────────────────────────────────────────────
  document.querySelectorAll('[data-sflow-aura]').forEach(btn => {
    btn.addEventListener('click', () => {
      _sfAuraKey = btn.dataset.sflowAura;
      document.querySelectorAll('[data-sflow-aura]').forEach(b =>
        b.classList.toggle('active', b === btn));
    });
  });

  // ── Playground sliders: DENSITY / FILL / THRESH / DIM ────────────────
  // Reads/writes SFP (== window._sfParams) live — the render loops above
  // ease toward these targets (_sfUpdateEff) each frame, no re-kick needed.
  const SF_DEFAULTS = { density: 8, fill: 40, thresh: 50, dim: 60, trail: 45 };
  let _sfSaveTimer = 0;
  function _sfSyncSliderUI(id, vid, val, suffix) {
    const e = document.getElementById(id);
    if (e) e.value = val;
    const v = document.getElementById(vid);
    if (v) v.textContent = val + suffix;
  }
  function _sfQueueSave() {
    clearTimeout(_sfSaveTimer);
    _sfSaveTimer = setTimeout(saveSettings, 300);
  }
  document.getElementById('sflowDensity').addEventListener('input', e => {
    SFP.density = +e.target.value;
    document.getElementById('vSflowDensity').textContent = SFP.density + 'px';
    _sfPretextCache = null; // invalidate grid — font size changed
    _sfQueueSave();
  });
  document.getElementById('sflowFill').addEventListener('input', e => {
    SFP.fill = +e.target.value;
    document.getElementById('vSflowFill').textContent = SFP.fill + '%';
    _sfQueueSave();
  });
  document.getElementById('sflowThresh').addEventListener('input', e => {
    SFP.thresh = +e.target.value;
    document.getElementById('vSflowThresh').textContent = SFP.thresh + '%';
    _sfQueueSave();
  });
  document.getElementById('sflowDim').addEventListener('input', e => {
    SFP.dim = +e.target.value;
    document.getElementById('vSflowDim').textContent = SFP.dim + '%';
    _sfQueueSave();
  });
  document.getElementById('sflowTrail').addEventListener('input', e => {
    SFP.trail = +e.target.value;
    document.getElementById('vSflowTrail').textContent = SFP.trail + '%';
    _sfQueueSave();
  });
  document.getElementById('btnSflowReset').addEventListener('click', () => {
    Object.assign(SFP, SF_DEFAULTS);
    _sfSyncSliderUI('sflowDensity', 'vSflowDensity', SFP.density, 'px');
    _sfSyncSliderUI('sflowFill',    'vSflowFill',    SFP.fill,    '%');
    _sfSyncSliderUI('sflowThresh',  'vSflowThresh',  SFP.thresh,  '%');
    _sfSyncSliderUI('sflowDim',     'vSflowDim',     SFP.dim,     '%');
    _sfSyncSliderUI('sflowTrail',   'vSflowTrail',   SFP.trail,   '%');
    _sfPretextCache = null;
    saveSettings();
  });

  // ── HUD layout sync: keeps #sflowArea's bottom clear of #sflowHUD ────
  // Exposed globally so switchTab() (defined earlier in the file, outside
  // this block) can call it right after toggling #sflowHUD's visibility.
  window._sfSyncHudLayout = function() {
    const hud = document.getElementById('sflowHUD');
    const h = (hud && hud.classList.contains('visible')) ? (hud.offsetHeight || 0) : 0;
    document.documentElement.style.setProperty('--sflow-hud-h', h + 'px');
  };
  // Also re-sync whenever the HUD's own height changes (row wrap on resize,
  // orientation change touch-target media query, etc).
  new ResizeObserver(() => window._sfSyncHudLayout()).observe(document.getElementById('sflowHUD'));

  // ── Photo snap ──────────────────────────────────────────────────────
  document.getElementById('btnSflowSnap').addEventListener('click', async () => {
    if (!_sfActive) { flipToast('Enciende la cámara primero.'); return; }
    flash.classList.add('on'); setTimeout(() => flash.classList.remove('on'), 120);
    await saveBlob(await _canvasToJpeg(sfCanvas), _flipName('flow', 'jpg'));
  });

  // ── Video record ────────────────────────────────────────────────────
  let _sfRecorder = null, _sfRecChunks = [], _sfRecMime = '', _sfRecTimer = null, _sfRecJob = null;
  const btnSflowRec = document.getElementById('btnSflowRec');
  const _sfRecResetUI = () => {
    clearInterval(_sfRecTimer); btnSflowRec.style.color = '';
    btnSflowRec.classList.remove('recording');
    btnSflowRec.querySelector('.btn-icon').textContent = '⏺';
    btnSflowRec.querySelector('.btn-label').textContent = 'REC';
  };
  btnSflowRec.addEventListener('click', async () => {
    if (_sfRecorder && _sfRecorder.state !== 'inactive') { _stopRecorderSafely(_sfRecorder); return; }
    if (_flipRecBusy()) return;
    if (!_sfActive) { flipToast('Enciende la cámara primero.'); return; }
    _sfRecChunks = [];
    try {
      _sfRecJob = await _createFlipRecordingJob(sfCanvas, 30, 6_000_000, {});
      _sfRecorder = _sfRecJob.recorder;
      _sfRecMime = _sfRecJob.mime;
    } catch (e) {
      if (_sfRecJob) { _sfRecJob.cleanup(); _sfRecJob = null; }
      globalThis.flipTelemetria?.error(e,'grabación'); flipToast('No se pudo empezar a grabar.'); return;
    }
    const sfJob = _sfRecJob;
    const releaseSfFinalize = _bindRecorderFinalize(_sfRecorder, {
      addChunk: chunk => _sfRecChunks.push(chunk),
      onFinalize: async () => {
        releaseSfFinalize();
        if (_sfRecJob) { _sfRecJob.cleanup(); _sfRecJob = null; }
        _sfRecorder = null;
        _sfRecResetUI();
        if (!_sfRecChunks.length) { flipToast('No se pudo guardar el video.'); return; }
        _sfRecMime = _resolveRecordedMime(_sfRecMime, _sfRecChunks);
        const blob = (typeof _flipTomaLista === 'function' ? _flipTomaLista : b => b)(new Blob(_sfRecChunks, { type: _sfRecMime }), sfJob);
        await saveBlob(blob, _flipName('flow', _videoExtFromMime(_sfRecMime)));
      }
    });
    _sfRecorder.start(250);
    let sfS = 0;
    _sfRecTimer = setInterval(() => {
      sfS++;
      const mm = String(sfS/60|0).padStart(2,'0'), ss = String(sfS%60).padStart(2,'0');
      btnSflowRec.querySelector('.btn-label').textContent = mm + ':' + ss;
      if (sfS >= 110) btnSflowRec.style.color = '#ff4444';
      if (sfS >= 120) { clearInterval(_sfRecTimer); _stopRecorderSafely(_sfRecorder); }
    }, 1000);
    btnSflowRec.classList.add('recording');
    btnSflowRec.querySelector('.btn-icon').textContent = '⏹';
  });

  // ── Resize observer ─────────────────────────────────────────────────
  new ResizeObserver(() => {
    clearTimeout(_sfResizeTimer);
    _sfResizeTimer = setTimeout(() => {
      _sfResize();
      _sfPretextCache = null;
      window._sfSyncHudLayout();
    }, 200);
  }).observe(document.getElementById('sflowArea'));
}
