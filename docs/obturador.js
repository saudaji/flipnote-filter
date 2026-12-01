// FLIP · OBTURADOR (velocidad lenta, B y doble exposición en luz lineal para FILM).
//
// Las dos funciones comparten el mismo mecanismo físico que una cámara de película:
// acumular luz de la escena EN LINEAL (deshaciendo la curva de respuesta de la cámara que
// ya usa captura.js) ANTES de que la luz llegue a la emulsión. Todo lo demás —óptica,
// halación, curvas características, freno entre capas, grano y copia— corre una sola vez
// DESPUÉS, de modo que el movimiento se funde como luz y el grano queda nítido encima.
//
//   · Acumulador lineal en GPU (RGBA16F en el mismo contexto WebGL 2 de film.js, sin copias
//     por CPU): promedio en curso por bloques de 16 cuadros para conservar precisión en
//     sombras incluso en exposiciones B de hasta 30 s (~900 cuadros) y con memoria constante.
//   · VELOCIDAD (AUTO · 1/8 · 1/4 · 1/2 · 1 s · 2 s · B): solo en foto. Donde la pista admite
//     exposureMode:'manual' y exposureTime, alarga la exposición de cada cuadro hasta cubrir el
//     intervalo entre cuadros y baja el ISO para compensar; donde no, acumula igual y mide el
//     hueco real sin inventar desenfoque. Siempre devuelve la cámara a continuous y 0 EV.
//   · Fallo de reciprocidad (ley de Schwarzschild, valores genéricos de bibliografía por clase
//     de película: negativo de color, diapositiva y blanco y negro), solo a partir de 1 s.
//   · DOBLE: dos exposiciones sumadas en luz lineal a −1 EV cada una (mitad de luz) antes del
//     negativo. Usa takePhoto cuando exista (sin alinear entre sí) y enseña en vivo la suma de
//     la primera exposición con lo que ve la cámara para componer la segunda.
//
// De fábrica (AUTO y DOBLE apagada) no corre nada: cero costo por cuadro y salida idéntica.
(function () {
  'use strict';

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v);

  // Posiciones de la perilla VELOCIDAD (índice 0..6; 0 = AUTO de fábrica).
  const VELOCIDADES = Object.freeze([
    Object.freeze({ id: 'auto', label: 'AUTO', ms: 0, bulb: false }),
    Object.freeze({ id: '1/8',  label: '1/8',  ms: 125, bulb: false }),
    Object.freeze({ id: '1/4',  label: '1/4',  ms: 250, bulb: false }),
    Object.freeze({ id: '1/2',  label: '1/2',  ms: 500, bulb: false }),
    Object.freeze({ id: '1s',   label: '1 s',  ms: 1000, bulb: false }),
    Object.freeze({ id: '2s',   label: '2 s',  ms: 2000, bulb: false }),
    Object.freeze({ id: 'B',    label: 'B',    ms: 30000, bulb: true }),
  ]);

  const BULB_MAX_MS = 30000;
  const CHUNK_SIZE = 16;
  const MAX_STILL_SIDE = 2560;
  const DOBLE_PESO = 0.5; // −1 EV por exposición (mitad de luz cada una)

  // ── Fallo de reciprocidad (Schwarzschild, valores genéricos de bibliografía) ──
  // Por debajo de 1 s: sin cambio alguno ([1, 1, 1]).
  // A partir de 1 s: pérdida de sensibilidad por capa (en pasos EV) = −(1 − p_c) · log2(t / 0,5 s).
  //   · negativo de color: p = [0,80, 0,87, 0,85] → cae la sensibilidad y deriva hacia cian-verde
  //   · diapositiva:       p = [0,74, 0,82, 0,77] → mayor caída y deriva verde-cian más marcada
  //   · blanco y negro:    p = [0,78, 0,78, 0,78] → emulsión única de plata, pérdida neutra
  const RECIPROCIDAD = Object.freeze({
    umbralSeg: 1.0,
    refSeg: 0.5,
    exponentes: Object.freeze({
      negative: Object.freeze([0.80, 0.87, 0.85]),
      reversal: Object.freeze([0.74, 0.82, 0.77]),
      mono:     Object.freeze([0.78, 0.78, 0.78]),
    }),
  });

  function reciprocidad(kind, segundos) {
    if (!(segundos >= RECIPROCIDAD.umbralSeg)) return [1, 1, 1];
    const p = RECIPROCIDAD.exponentes[kind] || RECIPROCIDAD.exponentes.negative;
    const k = Math.log2(segundos / RECIPROCIDAD.refSeg);
    return [
      Math.max(0.05, Math.pow(2, -(1 - p[0]) * k)),
      Math.max(0.05, Math.pow(2, -(1 - p[1]) * k)),
      Math.max(0.05, Math.pow(2, -(1 - p[2]) * k)),
    ];
  }

  function reciprocidadEv(kind, segundos) {
    if (!(segundos >= RECIPROCIDAD.umbralSeg)) return [0, 0, 0];
    const p = RECIPROCIDAD.exponentes[kind] || RECIPROCIDAD.exponentes.negative;
    const k = Math.log2(segundos / RECIPROCIDAD.refSeg);
    return [
      round(-(1 - p[0]) * k, 4),
      round(-(1 - p[1]) * k, 4),
      round(-(1 - p[2]) * k, 4),
    ];
  }

  const pureApi = { VELOCIDADES, BULB_MAX_MS, DOBLE_PESO, RECIPROCIDAD, reciprocidad, reciprocidadEv };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pureApi; return; }

  const $ = id => document.getElementById(id);

  // ── Estilo del disparador abierto (sin nada sobre la imagen) ──────────────────
  const style = document.createElement('style');
  style.id = 'flipObturadorStyle';
  style.textContent = `
    #deckShutter.obturador-abierto {
      box-shadow: 0 0 0 3px #e85a3a, 0 0 18px rgba(232, 90, 58, .55) !important;
      transform: scale(.97);
    }
    @media (prefers-reduced-motion: reduce) {
      #deckShutter.obturador-abierto { transform: none; }
    }
  `;
  document.head.appendChild(style);

  // ── Sombreadores del acumulador lineal (GLSL ES 3.00, compilación diferida) ───
  const VERT = `#version 300 es
    in vec2 aPos; out vec2 vUv;
    void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;

  const CRF_FN = `
    vec3 crfOf(vec3 c) {
      vec3 t = clamp(c, 0., 1.) * (255. / 256.) + .5 / 256.;
      return vec3(texture(uCrf, vec2(t.r, .5)).r, texture(uCrf, vec2(t.g, .5)).r, texture(uCrf, vec2(t.b, .5)).r);
    }`;

  // Pasa una fuente 8-bit a luz lineal física (RGBA16F).
  const FRAG_LINEAR = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uSrc, uCrf;
    uniform vec4 uCrop; uniform float uMirror, uGain;
    ${CRF_FN}
    void main() {
      vec2 uv = uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw;
      o = vec4(crfOf(texture(uSrc, uv).rgb) * uGain, 1.);
    }`;

  // Promedio en curso: mix(uPrev, crf(uSrc) * uGain, uAlpha).
  const FRAG_ACCUM = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uPrev, uSrc, uCrf;
    uniform vec4 uCrop; uniform float uMirror, uGain, uAlpha;
    ${CRF_FN}
    void main() {
      vec2 uv = uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw;
      vec3 cur = crfOf(texture(uSrc, uv).rgb) * uGain;
      vec3 prev = texture(uPrev, vUv).rgb;
      o = vec4(mix(prev, cur, uAlpha), 1.);
    }`;

  // Combinación lineal de dos texturas RGBA16F: uA * uWa + uB * uWb.
  const FRAG_BLEND = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uA, uB;
    uniform vec3 uWa, uWb;
    void main() {
      o = vec4(texture(uA, vUv).rgb * uWa + texture(uB, vUv).rgb * uWb, 1.);
    }`;

  // Visor en vivo para DOBLE: primera exposición (lineal) + cuadro en vivo (lineal).
  const FRAG_PREVIEW_DOBLE = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uExp1, uSrc, uCrf;
    uniform vec4 uCrop; uniform float uMirror, uGain;
    uniform vec3 uW1, uW2;
    ${CRF_FN}
    void main() {
      vec2 uv = uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw;
      vec3 live = crfOf(texture(uSrc, uv).rgb) * uGain;
      o = vec4(texture(uExp1, vUv).rgb * uW1 + live * uW2, 1.);
    }`;

  // Codifica luz lineal acumulada a 8 bits gamma 2,2 solo si se usan resplandor o difusión.
  const FRAG_OPT_SRC = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uLin, uCrf;
    uniform float uProtected;
    float toFilmOne(float x) {
      float t = sqrt(clamp(x, 0., 1.)) * (255. / 256.) + .5 / 256.;
      vec4 row = texture(uCrf, vec2(t, .5));
      return (uProtected > .5 ? row.g : row.b) + max(0., x - 1.);
    }
    void main() {
      vec3 lin = texture(uLin, vUv).rgb;
      vec3 f = vec3(toFilmOne(lin.r), toFilmOne(lin.g), toFilmOne(lin.b));
      o = vec4(pow(clamp(f, 0., 1.), vec3(1. / 2.2)), 1.);
    }`;

  // ── Estado GPU por contexto WebGL 2 (compartido con film.js, sin copias) ──────
  const gpuMap = new WeakMap();
  const HALF_NAMES = ['sub0', 'sub1', 'main', 'live', 'exp1', 'out'];

  function compile(gl, frag) {
    const mk = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error('OBTURADOR sombreador: ' + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('OBTURADOR programa: ' + gl.getProgramInfoLog(p));
    }
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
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

  function gpuFor(gl) {
    let st = gpuMap.get(gl);
    if (st) return st;
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const tex = { src: makeTex(gl), optSrc: makeTex(gl) };
    const fbo = { optSrc: gl.createFramebuffer() };
    const size = { src: [0, 0], optSrc: [0, 0] };
    for (const name of HALF_NAMES) {
      tex[name] = makeTex(gl);
      fbo[name] = gl.createFramebuffer();
      size[name] = [0, 0];
    }
    st = {
      quad,
      prog: {
        linear: compile(gl, FRAG_LINEAR),
        accum: compile(gl, FRAG_ACCUM),
        blend: compile(gl, FRAG_BLEND),
        previewDoble: compile(gl, FRAG_PREVIEW_DOBLE),
        optSrc: compile(gl, FRAG_OPT_SRC),
      },
      tex, fbo, size,
      peakBytes: 0,
      curBytes: 0,
      // Estado del acumulador en curso
      accW: 0, accH: 0,
      subCur: 0, subN: 0,
      mainN: 0,
      exp1W: 0, exp1H: 0,
    };
    gpuMap.set(gl, st);
    return st;
  }

  function calcBytes(st) {
    let total = 0;
    for (const name of HALF_NAMES) total += st.size[name][0] * st.size[name][1] * 8;
    total += st.size.src[0] * st.size.src[1] * 4;
    total += st.size.optSrc[0] * st.size.optSrc[1] * 4;
    st.curBytes = total;
    if (total > st.peakBytes) st.peakBytes = total;
    return total;
  }

  function bindHalf(gl, st, name, w, h) {
    gl.bindTexture(gl.TEXTURE_2D, st.tex[name]);
    if (st.size[name][0] !== w || st.size[name][1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      st.size[name] = [w, h];
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st.tex[name], 0);
      calcBytes(st);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
    }
    gl.viewport(0, 0, w, h);
  }

  function shrinkTex(gl, st, name, is8) {
    if (!st.size[name] || (st.size[name][0] <= 1 && st.size[name][1] <= 1)) return;
    gl.bindTexture(gl.TEXTURE_2D, st.tex[name]);
    if (is8) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null);
    st.size[name] = [1, 1];
    if (st.fbo[name]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st.tex[name], 0);
    }
    calcBytes(st);
  }

  function shrinkScratch(gl) {
    const st = gl && gpuMap.get(gl);
    if (!st) return;
    for (const name of ['sub0', 'sub1', 'main', 'live', 'out']) shrinkTex(gl, st, name, false);
    shrinkTex(gl, st, 'src', true);
    shrinkTex(gl, st, 'optSrc', true);
    st.accW = st.accH = st.subN = st.mainN = st.subCur = 0;
  }

  function shrinkExp1(gl) {
    const st = gl && gpuMap.get(gl);
    if (!st) return;
    shrinkTex(gl, st, 'exp1', false);
    st.exp1W = st.exp1H = 0;
  }

  function bindQuad(gl, st) {
    gl.bindBuffer(gl.ARRAY_BUFFER, st.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);
  }

  function uploadSrc(gl, st, source, sw, sh) {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, st.tex.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    st.size.src = [sw || source.videoWidth || source.width || 0, sh || source.videoHeight || source.height || 0];
    calcBytes(st);
  }

  function resetAcc(st, w, h) {
    st.accW = w; st.accH = h;
    st.subCur = 0; st.subN = 0; st.mainN = 0;
  }

  // Suma un cuadro 8-bit al acumulador lineal (en bloques de CHUNK_SIZE cuadros).
  function pushFrame(gl, st, source, sw, sh, crop, mirror, camEv, crfTex) {
    const w = st.accW, h = st.accH;
    const gain = Math.pow(2, -(camEv || 0));
    const c = crop || [0, 0, 1, 1];
    uploadSrc(gl, st, source, sw, sh);
    bindQuad(gl, st);
    if (st.subN === 0) {
      const dst = st.subCur ? 'sub1' : 'sub0';
      bindHalf(gl, st, dst, w, h);
      const P = st.prog.linear;
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex.src); gl.uniform1i(P.u.uSrc, 1);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
      gl.uniform4f(P.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
      gl.uniform1f(P.u.uMirror, mirror ? 1 : 0);
      gl.uniform1f(P.u.uGain, gain);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      st.subN = 1;
    } else {
      const prevName = st.subCur ? 'sub1' : 'sub0';
      const nextCur = st.subCur ^ 1;
      const nextName = nextCur ? 'sub1' : 'sub0';
      bindHalf(gl, st, nextName, w, h);
      const P = st.prog.accum;
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex[prevName]); gl.uniform1i(P.u.uPrev, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex.src); gl.uniform1i(P.u.uSrc, 1);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
      gl.uniform4f(P.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
      gl.uniform1f(P.u.uMirror, mirror ? 1 : 0);
      gl.uniform1f(P.u.uGain, gain);
      gl.uniform1f(P.u.uAlpha, 1 / (st.subN + 1));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      st.subCur = nextCur;
      st.subN++;
    }
    // Cada CHUNK_SIZE cuadros fundir el bloque en «main» (evita estancamiento de float16 en B largo).
    if (st.subN >= CHUNK_SIZE) {
      flushChunk(gl, st);
    }
  }

  function flushChunk(gl, st) {
    if (!st.subN) return;
    const subName = st.subCur ? 'sub1' : 'sub0';
    const w = st.accW, h = st.accH;
    bindQuad(gl, st);
    if (st.mainN === 0) {
      // Intercambiar la textura de sub con main sin copiar píxeles.
      const tmpT = st.tex.main, tmpF = st.fbo.main, tmpS = st.size.main;
      st.tex.main = st.tex[subName]; st.fbo.main = st.fbo[subName]; st.size.main = st.size[subName];
      st.tex[subName] = tmpT; st.fbo[subName] = tmpF; st.size[subName] = tmpS;
      st.mainN = st.subN;
      st.subN = 0;
    } else {
      const freeName = st.subCur ? 'sub0' : 'sub1';
      const total = st.mainN + st.subN;
      const wa = st.mainN / total, wb = st.subN / total;
      bindHalf(gl, st, freeName, w, h);
      const P = st.prog.blend;
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex.main); gl.uniform1i(P.u.uA, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex[subName]); gl.uniform1i(P.u.uB, 1);
      gl.uniform3f(P.u.uWa, wa, wa, wa);
      gl.uniform3f(P.u.uWb, wb, wb, wb);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // Promover freeName a main.
      const tmpT = st.tex.main, tmpF = st.fbo.main, tmpS = st.size.main;
      st.tex.main = st.tex[freeName]; st.fbo.main = st.fbo[freeName]; st.size.main = st.size[freeName];
      st.tex[freeName] = tmpT; st.fbo[freeName] = tmpF; st.size[freeName] = tmpS;
      st.mainN = total;
      st.subN = 0;
    }
  }

  // Devuelve la textura RGBA16F con el promedio actual sin destruir el estado (para el visor o el cierre).
  function currentAccTex(gl, st, targetName) {
    if (!st.mainN && !st.subN) return null;
    if (!st.mainN) return st.tex[st.subCur ? 'sub1' : 'sub0'];
    if (!st.subN) return st.tex.main;
    const subName = st.subCur ? 'sub1' : 'sub0';
    const dst = targetName || 'live';
    const total = st.mainN + st.subN;
    const wa = st.mainN / total, wb = st.subN / total;
    bindQuad(gl, st);
    bindHalf(gl, st, dst, st.accW, st.accH);
    const P = st.prog.blend;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex.main); gl.uniform1i(P.u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex[subName]); gl.uniform1i(P.u.uB, 1);
    gl.uniform3f(P.u.uWa, wa, wa, wa);
    gl.uniform3f(P.u.uWb, wb, wb, wb);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return st.tex[dst];
  }

  // Guarda una textura lineal en el ranura «exp1» (primera toma de DOBLE).
  function storeLinearIntoExp1(gl, st, srcTex, w, h, gainVec) {
    const g = gainVec || [1, 1, 1];
    bindQuad(gl, st);
    bindHalf(gl, st, 'exp1', w, h);
    const P = st.prog.blend;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex); gl.uniform1i(P.u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, srcTex); gl.uniform1i(P.u.uB, 1);
    gl.uniform3f(P.u.uWa, g[0], g[1], g[2]);
    gl.uniform3f(P.u.uWb, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    st.exp1W = w; st.exp1H = h;
  }

  // Guarda una imagen 8-bit directamente linealizada en «exp1».
  function storeImageIntoExp1(gl, st, source, sw, sh, w, h, crop, mirror, camEv, crfTex) {
    const c = crop || [0, 0, 1, 1];
    uploadSrc(gl, st, source, sw, sh);
    bindQuad(gl, st);
    bindHalf(gl, st, 'exp1', w, h);
    const P = st.prog.linear;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex.src); gl.uniform1i(P.u.uSrc, 1);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
    gl.uniform4f(P.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
    gl.uniform1f(P.u.uMirror, mirror ? 1 : 0);
    gl.uniform1f(P.u.uGain, Math.pow(2, -(camEv || 0)));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    st.exp1W = w; st.exp1H = h;
  }

  // Suma lineal de exp1 y una segunda textura lineal en «out» (uA * w1 + uB * w2).
  function combineDoubleTex(gl, st, tex2, w, h, w1, w2, dstName = 'out') {
    bindQuad(gl, st);
    bindHalf(gl, st, dstName, w, h);
    const P = st.prog.blend;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex.exp1); gl.uniform1i(P.u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex2); gl.uniform1i(P.u.uB, 1);
    gl.uniform3f(P.u.uWa, w1[0], w1[1], w1[2]);
    gl.uniform3f(P.u.uWb, w2[0], w2[1], w2[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return st.tex[dstName];
  }

  // Prepara textura 8-bit temporal solo si el usuario tiene resplandor o difusión > 0.
  function prepareOpticaSrc(gl, accumTex, w, h, crfTex, isProtected) {
    const st = gpuFor(gl);
    gl.bindTexture(gl.TEXTURE_2D, st.tex.optSrc);
    if (st.size.optSrc[0] !== w || st.size.optSrc[1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      st.size.optSrc = [w, h];
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo.optSrc);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st.tex.optSrc, 0);
      calcBytes(st);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo.optSrc);
    }
    gl.viewport(0, 0, w, h);
    bindQuad(gl, st);
    const P = st.prog.optSrc;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, accumTex); gl.uniform1i(P.u.uLin, 0);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
    gl.uniform1f(P.u.uProtected, isProtected ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return st.tex.optSrc;
  }

  function release(gl) {
    if (!gl) return;
    const st = gpuMap.get(gl);
    if (!st) return;
    gpuMap.delete(gl);
    try {
      for (const k of Object.keys(st.fbo)) if (st.fbo[k]) gl.deleteFramebuffer(st.fbo[k]);
      for (const k of Object.keys(st.tex)) if (st.tex[k]) gl.deleteTexture(st.tex[k]);
      for (const k of Object.keys(st.prog)) if (st.prog[k]?.p) gl.deleteProgram(st.prog[k].p);
      if (st.quad) gl.deleteBuffer(st.quad);
    } catch (_) {}
    if (S.tienePrimera) { S.tienePrimera = false; S.exp1Sec = 0; S.exp1Prot = false; syncUI(); }
  }

  // ── Estado del módulo ─────────────────────────────────────────────────────────
  const S = {
    doble: false,
    tienePrimera: false,
    exp1Sec: 0,
    exp1Prot: false,
    exp1Recip: [1, 1, 1],
    exp1From: null,
    abierto: false,
    ocupado: false,
    abiertoDesde: 0,
    abiertoProt: false,
    abiertoKind: 'negative',
    abiertoFrames: 0,
    sesion: 0,
    cancelado: false,
    // Estado del gesto B (Bulb)
    bulbHeld: false,
    bulbResolve: null,
    bulbMuteUntil: 0,
    bulbPointerId: null,
    // Pista de cámara y restauración garantizada
    track: null,
    caps: null,
    camModified: false,
    camTrack: null,
    // Diagnóstico de la última captura
    lastShot: null,
    peakMemBytes: 0,
    activeGl: null,
  };

  // ── Helpers de entorno y cámara ───────────────────────────────────────────────
  const isFilmActive = () => (typeof camFamily !== 'undefined' && camFamily === 'FILM')
    && !window.flipPortal?.active
    && (typeof activeTab === 'undefined' || activeTab === 'cam');

  const isPhotoMode = () => typeof camMode === 'undefined' || camMode === 'foto';

  const isVariosOn = () => {
    try {
      if (window.flipFavoritos?.estado?.().varios) return true;
      const tira = $('gesTira');
      return !!(tira && tira.classList.contains('varios'));
    } catch (_) { return false; }
  };

  const supportsFloat = () => {
    try { return !!(window.flipFilm && flipFilm.admiteHorquilla()); } catch (_) { return false; }
  };

  const currentVelIdx = () => {
    try { return clamp(Math.round(window.flipFilm?.settings?.().velocidad || 0), 0, VELOCIDADES.length - 1); }
    catch (_) { return 0; }
  };

  const currentVel = () => VELOCIDADES[currentVelIdx()] || VELOCIDADES[0];

  const currentCrf = () => {
    try { return window.flipCaptura?.crf?.() || null; } catch (_) { return null; }
  };

  const currentTrack = video => {
    if (video && video.srcObject && video.srcObject.getVideoTracks) {
      const t = video.srcObject.getVideoTracks()[0];
      if (t) return t;
    }
    if (typeof stream !== 'undefined' && stream && stream.getVideoTracks) {
      return stream.getVideoTracks()[0] || null;
    }
    return S.track;
  };

  function snapStep(value, cap) {
    if (!cap) return value;
    let v = clamp(value, cap.min, cap.max);
    if (cap.step > 0) {
      v = cap.min + Math.round((v - cap.min) / cap.step) * cap.step;
      v = clamp(v, cap.min, cap.max);
    }
    return round(v, 4);
  }

  function readRange(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const min = Number(obj.min), max = Number(obj.max), step = Number(obj.step) > 0 ? Number(obj.step) : 0;
    if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) return null;
    return { min, max, step };
  }

  function readShutterCaps(track) {
    if (!track || track.readyState !== 'live' || typeof track.getCapabilities !== 'function') return null;
    try {
      const c = track.getCapabilities() || {};
      const modes = Array.isArray(c.exposureMode) ? c.exposureMode.slice() : [];
      return {
        exposureMode: modes,
        hasManual: modes.includes('manual'),
        hasContinuous: modes.includes('continuous'),
        exposureTime: readRange(c.exposureTime),
        iso: readRange(c.iso),
        exposureCompensation: readRange(c.exposureCompensation),
      };
    } catch (_) { return null; }
  }

  async function conPlazo(promesa, ms) {
    let timer;
    try {
      return await Promise.race([promesa, new Promise((_, no) => {
        timer = setTimeout(() => no(new DOMException('La cámara tardó demasiado', 'TimeoutError')), ms);
      })]);
    } finally { clearTimeout(timer); }
  }

  // Cola única por pista para no pisar la restauración con una orden tardía.
  const camQueues = new WeakMap();
  function queueTrack(track, fn) {
    if (!track) return Promise.resolve(false);
    const prev = camQueues.get(track);
    const next = prev ? prev.then(fn, fn) : fn();
    camQueues.set(track, next);
    next.finally(() => { if (camQueues.get(track) === next) camQueues.delete(track); });
    return next;
  }

  function stripExposureConstraints(actual) {
    const base = { ...(actual || {}) };
    delete base.exposureMode;
    delete base.exposureTime;
    delete base.iso;
    delete base.exposureCompensation;
    const avanzadas = ((actual && actual.advanced) || []).map(a => {
      const c = { ...a };
      delete c.exposureMode;
      delete c.exposureTime;
      delete c.iso;
      delete c.exposureCompensation;
      return c;
    }).filter(a => Object.keys(a).length);
    return { base, avanzadas };
  }

  async function entrarManual(track, frameIntervalMs) {
    const caps = readShutterCaps(track);
    if (!track || track.readyState !== 'live' || !caps || !caps.hasManual || !caps.exposureTime) {
      const s0 = track?.getSettings?.() || {};
      return {
        ok: false,
        motivo: !caps ? 'sin capacidades' : !caps.hasManual ? 'sin exposureMode manual' : 'sin exposureTime',
        exposureTimeMs: Number.isFinite(s0.exposureTime) ? s0.exposureTime / 10 : null,
        iso: Number.isFinite(s0.iso) ? s0.iso : null,
      };
    }
    return queueTrack(track, async () => {
      if (track.readyState !== 'live') return { ok: false, motivo: 'pista cerrada', exposureTimeMs: null };
      const s0 = track.getSettings?.() || {};
      const prevExp = Number(s0.exposureTime);
      const prevIso = Number(s0.iso);
      // W3C ImageCapture: exposureTime en unidades de 100 µs (1 ms = 10 unidades).
      const wantedExp = snapStep(frameIntervalMs * 10, caps.exposureTime);
      const ajuste = { exposureMode: 'manual', exposureTime: wantedExp };
      let wantedIso = null;
      if (caps.iso) {
        if (Number.isFinite(prevExp) && prevExp > 0 && Number.isFinite(prevIso) && prevIso > 0) {
          const ratio = wantedExp / prevExp;
          wantedIso = snapStep(clamp(prevIso / Math.max(1e-3, ratio), caps.iso.min, caps.iso.max), caps.iso);
        } else {
          wantedIso = caps.iso.min;
        }
        ajuste.iso = wantedIso;
      }
      const { base, avanzadas } = stripExposureConstraints(track.getConstraints?.());
      S.camModified = true;
      S.camTrack = track;
      let applied = false;
      for (const constraints of [
        { ...base, advanced: [...avanzadas, ajuste] },
        { ...base, advanced: avanzadas, ...ajuste },
      ]) {
        try {
          await conPlazo(track.applyConstraints(constraints), 800);
          const s1 = track.getSettings?.() || {};
          if (!s1.exposureMode || s1.exposureMode === 'manual') { applied = true; break; }
        } catch (_) {}
      }
      const s1 = track.getSettings?.() || {};
      const actualExp = Number.isFinite(s1.exposureTime) ? s1.exposureTime : (applied ? wantedExp : prevExp);
      const actualIso = Number.isFinite(s1.iso) ? s1.iso : (applied ? wantedIso : prevIso);
      let residualEv = 0;
      if (applied && Number.isFinite(prevExp) && prevExp > 0 && Number.isFinite(actualExp) && actualExp > 0) {
        const expRatio = actualExp / prevExp;
        const isoRatio = (Number.isFinite(prevIso) && prevIso > 0 && Number.isFinite(actualIso) && actualIso > 0) ? (actualIso / prevIso) : 1;
        const net = expRatio * isoRatio;
        if (Number.isFinite(net) && net > 0) residualEv = Math.log2(net);
      }
      return {
        ok: applied,
        motivo: applied ? null : 'la cámara rechazó exposición manual',
        wantedExpMs: round(wantedExp / 10, 2),
        exposureTimeMs: Number.isFinite(actualExp) ? round(actualExp / 10, 2) : null,
        prevExpMs: Number.isFinite(prevExp) ? round(prevExp / 10, 2) : null,
        iso: Number.isFinite(actualIso) ? round(actualIso, 1) : null,
        prevIso: Number.isFinite(prevIso) ? round(prevIso, 1) : null,
        residualEv: round(residualEv, 3),
      };
    });
  }

  function restaurarCamara(track = S.camTrack || S.track) {
    const tr = track || S.camTrack || S.track;
    const wasMod = S.camModified || (tr && tr === S.camTrack);
    S.camModified = false;
    if (tr === S.camTrack) S.camTrack = null;
    if (!tr || tr.readyState !== 'live' || typeof tr.applyConstraints !== 'function') {
      return Promise.resolve(true);
    }
    const caps = readShutterCaps(tr);
    const sNow = tr.getSettings?.() || {};
    const needReset = wasMod
      || sNow.exposureMode === 'manual'
      || (Number.isFinite(sNow.exposureCompensation) && Math.abs(sNow.exposureCompensation) > 0.01);
    if (!needReset) return Promise.resolve(true);

    return queueTrack(tr, async () => {
      if (tr.readyState !== 'live') return true;
      const { base, avanzadas } = stripExposureConstraints(tr.getConstraints?.());
      const ajuste = {};
      if (caps?.hasContinuous) ajuste.exposureMode = 'continuous';
      if (caps?.exposureCompensation) ajuste.exposureCompensation = 0;
      const intentos = Object.keys(ajuste).length
        ? [
            { ...base, advanced: [...avanzadas, ajuste] },
            { ...base, advanced: avanzadas, ...ajuste },
            { ...base, advanced: avanzadas },
          ]
        : [{ ...base, advanced: avanzadas }];
      for (const constraints of intentos) {
        try {
          await conPlazo(tr.applyConstraints(constraints), 800);
          const s = tr.getSettings?.() || {};
          const modeOk = !caps?.hasContinuous || !s.exposureMode || s.exposureMode === 'continuous';
          const evOk = !caps?.exposureCompensation || !Number.isFinite(s.exposureCompensation) || Math.abs(s.exposureCompensation) <= 0.05;
          if (modeOk && evOk) return true;
        } catch (_) {}
      }
      return false;
    });
  }

  function esperarCuadroVideo(video, ms) {
    return new Promise(ok => {
      const rvfc = video && typeof video.requestVideoFrameCallback === 'function';
      let id, done = false;
      const fin = (got, meta) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        ok({ got, meta: meta || null });
      };
      const t = setTimeout(() => {
        try { if (rvfc) video.cancelVideoFrameCallback(id); else cancelAnimationFrame(id); } catch (_) {}
        fin(false, null);
      }, Math.max(10, ms));
      id = rvfc ? video.requestVideoFrameCallback((_, meta) => fin(true, meta)) : requestAnimationFrame(() => fin(true, null));
    });
  }

  function esperarCuadroOBulb(video, ms) {
    return new Promise(ok => {
      const rvfc = video && typeof video.requestVideoFrameCallback === 'function';
      let id, done = false;
      const fin = (got, meta, released) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        if (S.bulbResolve === onRel) S.bulbResolve = null;
        ok({ got, meta: meta || null, released: !!released });
      };
      const onRel = () => {
        try { if (rvfc) video.cancelVideoFrameCallback(id); else cancelAnimationFrame(id); } catch (_) {}
        fin(false, null, true);
      };
      S.bulbResolve = onRel;
      if (!S.bulbHeld) { onRel(); return; }
      const t = setTimeout(() => {
        try { if (rvfc) video.cancelVideoFrameCallback(id); else cancelAnimationFrame(id); } catch (_) {}
        fin(false, null, false);
      }, Math.max(10, ms));
      id = rvfc ? video.requestVideoFrameCallback((_, meta) => fin(true, meta, false)) : requestAnimationFrame(() => fin(true, null, false));
    });
  }

  // Captura de alta resolución desde ImageCapture.takePhoto (para DOBLE en velocidad AUTO).
  async function tomarFotoSensor(video, matchFraming) {
    const track = currentTrack(video);
    if (typeof ImageCapture !== 'function' || !track || track.readyState !== 'live' || !video?.videoWidth) return null;
    try {
      const ic = new ImageCapture(track);
      let settings = null;
      try {
        const pc = typeof ic.getPhotoCapabilities === 'function' ? await conPlazo(ic.getPhotoCapabilities(), 250) : null;
        if (pc) {
          settings = {};
          if (Array.isArray(pc.fillLightMode) && pc.fillLightMode.includes('off')) settings.fillLightMode = 'off';
          if (pc.imageWidth?.max) settings.imageWidth = pc.imageWidth.max;
          if (pc.imageHeight?.max) settings.imageHeight = pc.imageHeight.max;
          if (!Object.keys(settings).length) settings = null;
        }
      } catch (_) { settings = null; }
      let blob = null;
      if (settings) {
        try { blob = await conPlazo(ic.takePhoto(settings), 3000); } catch (_) {}
      }
      if (!blob) blob = await conPlazo(ic.takePhoto(), 3000);
      if (!blob || !blob.size || track.readyState !== 'live') return null;
      const bmp = await createImageBitmap(blob);
      const fit = typeof matchFraming === 'function' ? matchFraming(bmp, video) : null;
      if (!fit || fit.score < 0.45) { bmp.close(); return null; }
      const k = Math.min(1, MAX_STILL_SIDE / Math.max(fit.sw, fit.sh));
      const w = Math.max(2, Math.round(fit.sw * k)), h = Math.max(2, Math.round(fit.sh * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const cx = c.getContext('2d');
      cx.imageSmoothingEnabled = true;
      try { cx.imageSmoothingQuality = 'high'; } catch (_) {}
      cx.drawImage(bmp, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, w, h);
      bmp.close();
      return { source: c, srcW: w, srcH: h, from: 'sensor', release: () => { c.width = c.height = 1; } };
    } catch (_) { return null; }
  }

  // ── UI: tecla DOBLE, insignia .ges-rafaga e indicador en el disparador ───────
  const btnDoble = $('btnFilmDoble');
  const rowKeys = $('filmCapturaKeys');

  function feelTap(event) {
    try { if (window.flipFeel?.tap) flipFeel.tap('switch', 'down', event ? event.clientX : undefined); } catch (_) {}
  }
  function readout(name, on) {
    try { if (window.flipShell?.readout) flipShell.readout(name, on ? 'SÍ' : 'NO', null); } catch (_) {}
  }

  function syncBadge() {
    const shutter = $('deckShutter');
    if (!shutter) return;
    shutter.classList.toggle('obturador-abierto', S.abierto);
    const variosArmada = !!(window.flipFavoritos?.armada?.());
    if (variosArmada) return; // VARIOS manda sobre .ges-rafaga cuando está armada
    let badge = shutter.querySelector('.ges-rafaga');
    const show = S.doble && isFilmActive() && isPhotoMode() && !isVariosOn() && supportsFloat();
    if (show) {
      if (!badge) {
        badge = document.createElement('b');
        badge.className = 'ges-rafaga';
        badge.setAttribute('aria-hidden', 'true');
        shutter.appendChild(badge);
      }
      const txt = S.tienePrimera ? '1/2' : '0/2';
      if (badge.textContent !== txt) badge.textContent = txt;
      if (badge.hidden) badge.hidden = false;
      const lbl = S.abierto ? 'Obturador abierto' : S.tienePrimera ? 'Segunda exposición (doble)' : 'Primera exposición (doble)';
      if (shutter.getAttribute('aria-label') !== lbl) shutter.setAttribute('aria-label', lbl);
    } else {
      if (badge && !variosArmada && (badge.textContent === '0/2' || badge.textContent === '1/2')) {
        badge.textContent = '';
        badge.hidden = true;
      }
      const curLbl = shutter.getAttribute('aria-label') || '';
      if (S.abierto) {
        if (curLbl !== 'Obturador abierto') shutter.setAttribute('aria-label', 'Obturador abierto');
      } else if (/^(Primera|Segunda) exposición \(doble\)$|^Obturador abierto$/.test(curLbl)) {
        shutter.setAttribute('aria-label', 'Tomar foto');
      }
    }
  }

  function syncUI() {
    const varios = isVariosOn();
    if (varios && S.doble) {
      S.doble = false;
      descartarDoble();
    }
    const okFloat = supportsFloat();
    const canDoble = okFloat && !varios;
    if (btnDoble) {
      btnDoble.hidden = !canDoble;
      btnDoble.classList.toggle('is-on', S.doble && canDoble);
      btnDoble.setAttribute('aria-pressed', String(S.doble && canDoble));
    }
    if (rowKeys) {
      const btnProt = $('btnFilmProteger'), btnFalso = $('btnFilmFalso');
      const allHidden = (!btnProt || btnProt.hidden) && (!btnFalso || btnFalso.hidden) && (!btnDoble || btnDoble.hidden);
      rowKeys.hidden = allHidden;
    }
    syncBadge();
  }

  function descartarDoble() {
    if (!S.tienePrimera) { syncBadge(); return; }
    S.tienePrimera = false;
    S.exp1Sec = 0;
    S.exp1Prot = false;
    S.exp1Recip = [1, 1, 1];
    S.exp1From = null;
    const gl = S.activeGl || window.flipFilm?.gl?.();
    if (gl) shrinkExp1(gl);
    syncBadge();
  }

  function setDoble(on, event) {
    const want = !!on && supportsFloat() && !isVariosOn() && isFilmActive() && isPhotoMode();
    if (want === S.doble) { syncUI(); return S.doble; }
    if (!want) {
      S.doble = false;
      descartarDoble();
    } else {
      S.doble = true;
    }
    syncUI();
    if (event) { feelTap(event); readout('DOBLE', S.doble); }
    return S.doble;
  }

  if (btnDoble) btnDoble.addEventListener('click', e => setDoble(!S.doble, e));

  // Observar cambios de VARIOS (#gesTira) sin tocar favoritos.js.
  function observarFavoritos() {
    const tira = $('gesTira');
    if (tira && !tira.__obtObs) {
      tira.__obtObs = true;
      new MutationObserver(() => syncUI()).observe(tira, { attributes: true, attributeFilter: ['class'] });
    }
    const shutter = $('deckShutter');
    if (shutter && !shutter.__obtObs) {
      shutter.__obtObs = true;
      new MutationObserver(() => {
        if (S.doble || S.abierto) syncBadge();
      }).observe(shutter, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    }
  }
  if (document.readyState === 'complete') setTimeout(observarFavoritos, 0);
  else addEventListener('load', () => setTimeout(observarFavoritos, 0));

  // ── Cancelación segura y ciclo de vida ────────────────────────────────────────
  function cancelar(motivo = 'cancelado') {
    const wasActive = S.ocupado || S.abierto || S.bulbHeld || S.camModified;
    S.sesion++;
    S.cancelado = true;
    S.bulbHeld = false;
    if (S.bulbResolve) { const fn = S.bulbResolve; S.bulbResolve = null; fn(); }
    S.abierto = false;
    S.ocupado = false;
    const gl = S.activeGl || window.flipFilm?.gl?.();
    if (gl) shrinkScratch(gl);
    const rest = restaurarCamara();
    if (wasActive && S.lastShot && !S.lastShot.terminado) {
      S.lastShot.cancelado = motivo;
    }
    syncUI();
    return rest;
  }

  function desactivar(motivo = 'salida') {
    const rest = cancelar(motivo);
    if (S.tienePrimera) descartarDoble();
    if (S.doble) { S.doble = false; syncUI(); }
    return rest;
  }

  function onTrack(track) {
    if (track === S.track) return;
    if (S.track) onRelease(S.track);
    S.track = track || null;
    S.caps = readShutterCaps(S.track);
    if (S.track) {
      const tr = S.track;
      tr.addEventListener('ended', () => {
        if (S.track === tr) onRelease(tr);
      }, { once: true });
    }
    syncUI();
  }

  function onRelease(oldTrackOrStream) {
    const tr = oldTrackOrStream && oldTrackOrStream.getVideoTracks
      ? oldTrackOrStream.getVideoTracks()[0]
      : (oldTrackOrStream || S.track);
    const rest = cancelar('cambio de cámara');
    if (S.tienePrimera) descartarDoble();
    if (tr === S.track) { S.track = null; S.caps = null; }
    syncUI();
    return rest;
  }

  function onCamState() {
    observarFavoritos();
    if (!isFilmActive() || !isPhotoMode()) {
      cancelar('cambio de modo');
      if (S.tienePrimera) descartarDoble();
      if (!isFilmActive() && S.doble) S.doble = false;
    } else if (typeof stream !== 'undefined' && stream?.getVideoTracks) {
      const tr = stream.getVideoTracks()[0] || null;
      if (tr && tr !== S.track) onTrack(tr);
    }
    syncUI();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      cancelar('visibilitychange');
      if (S.tienePrimera) descartarDoble();
    }
  }, true);
  for (const ev of ['pagehide', 'error', 'unhandledrejection']) {
    window.addEventListener(ev, () => cancelar(ev));
  }

  // ── Gesto B (Bulb) en #deckShutter: abierto mientras siga el dedo (tope 30 s) ──
  function bulbListo() {
    return isFilmActive()
      && isPhotoMode()
      && supportsFloat()
      && currentVel().bulb
      && !isVariosOn()
      && !S.ocupado
      && !(typeof _photoBusy !== 'undefined' && _photoBusy)
      && typeof vid !== 'undefined' && vid && vid.videoWidth > 0;
  }

  function iniciarBulb() {
    if (!bulbListo()) return false;
    S.bulbHeld = true;
    S.bulbMuteUntil = performance.now() + 1200;
    const btnCap = $('btnCapture');
    if (btnCap) btnCap.click();
    return true;
  }

  function terminarBulb() {
    if (!S.bulbHeld) return false;
    S.bulbHeld = false;
    S.bulbMuteUntil = performance.now() + 900;
    if (S.bulbResolve) { const fn = S.bulbResolve; S.bulbResolve = null; fn(); }
    return true;
  }

  addEventListener('pointerdown', e => {
    const sh = e.target && e.target.closest && e.target.closest('#deckShutter');
    if (!sh || !bulbListo()) return;
    S.bulbPointerId = e.pointerId;
    try { sh.setPointerCapture(e.pointerId); } catch (_) {}
    iniciarBulb();
  }, true);

  const soltarBulb = e => {
    if (!S.bulbHeld) return;
    if (S.bulbPointerId != null && e && e.pointerId != null && e.pointerId !== S.bulbPointerId) return;
    S.bulbPointerId = null;
    terminarBulb();
  };
  addEventListener('pointerup', soltarBulb, true);
  addEventListener('pointercancel', soltarBulb, true);
  addEventListener('lostpointercapture', soltarBulb, true);

  addEventListener('click', e => {
    if (S.bulbMuteUntil && performance.now() < S.bulbMuteUntil && e.target?.closest?.('#deckShutter')) {
      S.bulbMuteUntil = 0;
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);

  addEventListener('contextmenu', e => {
    if ((S.bulbHeld || S.abierto) && e.target?.closest?.('#deckShutter')) e.preventDefault();
  }, true);

  // ── Visor en vivo (mientras el obturador está abierto o componiendo la 2.ª de DOBLE) ──
  function activoEnVisor() {
    return (S.abierto && S.abiertoFrames > 0) || (S.doble && S.tienePrimera);
  }

  function visor(gl, source, srcW, srcH, w, h, opts) {
    if (!gl || !activoEnVisor()) return null;
    const st = gpuFor(gl);
    S.activeGl = gl;
    const crfLut = opts.crf || currentCrf();
    const crfTex = window.flipFilm?.uploadCrf?.(crfLut);
    if (!crfTex) return null;

    // 1) Obturador abierto (velocidad lenta o B): enseñar lo acumulado hasta este instante.
    if (S.abierto && S.abiertoFrames > 0) {
      const accTex = currentAccTex(gl, st, 'live');
      if (!accTex) return null;
      const secNow = (performance.now() - S.abiertoDesde) / 1000;
      const recipNow = reciprocidad(opts.kind || S.abiertoKind, secNow);
      if (S.doble && S.tienePrimera) {
        // Segunda toma de DOBLE mientras acumula: primera + acumulada actual (mitad y mitad).
        const w1 = [DOBLE_PESO * S.exp1Recip[0], DOBLE_PESO * S.exp1Recip[1], DOBLE_PESO * S.exp1Recip[2]];
        const w2 = [DOBLE_PESO * recipNow[0], DOBLE_PESO * recipNow[1], DOBLE_PESO * recipNow[2]];
        const tex = combineDoubleTex(gl, st, accTex, w, h, w1, w2, 'out');
        return { accumTex: tex, recip: [1, 1, 1], protected: S.exp1Prot || S.abiertoProt, crf: crfLut };
      }
      return { accumTex: accTex, recip: recipNow, protected: S.abiertoProt, crf: crfLut };
    }

    // 2) DOBLE con primera toma guardada, componiendo la segunda en vivo.
    if (S.doble && S.tienePrimera && st.exp1W > 0) {
      const c = opts.crop || [0, 0, 1, 1];
      uploadSrc(gl, st, source, srcW, srcH);
      bindQuad(gl, st);
      bindHalf(gl, st, 'live', w, h);
      const P = st.prog.previewDoble;
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex.exp1); gl.uniform1i(P.u.uExp1, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex.src); gl.uniform1i(P.u.uSrc, 1);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
      gl.uniform4f(P.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
      gl.uniform1f(P.u.uMirror, opts.mirror ? 1 : 0);
      gl.uniform1f(P.u.uGain, Math.pow(2, -(opts.camEv || 0)));
      gl.uniform3f(P.u.uW1, DOBLE_PESO * S.exp1Recip[0], DOBLE_PESO * S.exp1Recip[1], DOBLE_PESO * S.exp1Recip[2]);
      gl.uniform3f(P.u.uW2, DOBLE_PESO, DOBLE_PESO, DOBLE_PESO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const isProt = S.exp1Prot || Math.abs(opts.camEv || 0) > 0.005;
      return { accumTex: st.tex.live, recip: [1, 1, 1], protected: isProt, crf: crfLut };
    }
    return null;
  }

  // ── Acumulación de una exposición lenta (1/8..2 s o B) ────────────────────────
  async function acumularExposicionLenta(ctx, vel, turno) {
    const video = ctx.video;
    const gl = window.flipFilm?.gl?.();
    if (!gl || !video || !video.videoWidth || !video.videoHeight) return null;
    const st = gpuFor(gl);
    S.activeGl = gl;
    st.peakBytes = st.curBytes;

    const vw = video.videoWidth, vh = video.videoHeight;
    const [sx, sy, sw, sh] = typeof ctx.crop === 'function' ? ctx.crop(vw, vh, ctx.width, ctx.height) : [0, 0, vw, vh];
    const cropUv = [sx / vw, sy / vh, sw / vw, sh / vh];
    // Acumular a la resolución útil del vídeo recortado (sin hinchar VRAM ni pagar GPU de más).
    const accScale = Math.min(1, MAX_STILL_SIDE / Math.max(sw, sh));
    const accW = Math.max(16, Math.min(ctx.width, Math.round(sw * accScale)));
    const accH = Math.max(16, Math.min(ctx.height, Math.round(sh * accScale)));

    const track = currentTrack(video);
    const crfLut = currentCrf();
    const crfTex = window.flipFilm?.uploadCrf?.(crfLut);
    if (!crfTex) return null;

    const capActive = window.flipCaptura?.active?.() || null;
    const baseCamEv = capActive?.camEv || 0;
    const isProt = Math.abs(baseCamEv) > 0.005;
    const stockKind = window.flipFilm?.physics?.STOCKS?.[ctx.stock]?.kind || 'negative';

    const settings0 = track?.getSettings?.() || {};
    const fps = Number.isFinite(settings0.frameRate) && settings0.frameRate > 5 ? settings0.frameRate : 30;
    const frameIntervalMs = 1000 / fps;

    // 1) Intentar fijar exposureTime manual para cubrir el intervalo entre cuadros.
    const manual = await entrarManual(track, frameIntervalMs);
    if (turno !== S.sesion || S.cancelado || document.hidden || !isFilmActive()) return null;

    // Si cambió la exposición manual, esperar un cuadro de asentamiento antes de abrir el reloj.
    if (manual.ok) {
      await esperarCuadroVideo(video, Math.min(100, frameIntervalMs * 2));
      if (turno !== S.sesion || S.cancelado || document.hidden || !isFilmActive()) return null;
    }

    const camEvUsado = manual.ok ? (manual.residualEv || 0) : baseCamEv;
    const effProt = (isProt && !manual.ok) || camEvUsado < -0.1;
    resetAcc(st, accW, accH);

    S.abierto = true;
    S.abiertoDesde = performance.now();
    S.abiertoProt = effProt;
    S.abiertoKind = stockKind;
    S.abiertoFrames = 0;
    syncBadge();

    const maxMs = vel.bulb ? BULB_MAX_MS : vel.ms;
    const t0 = performance.now();
    const deadline = t0 + maxMs;
    const frameTimes = [];
    let lastFrameId = -1;
    let totalLightMs = 0;
    let expSamples = 0;
    let expSumMs = 0;

    // Si el usuario abrió B por teclado/código sin pointerdown, dejar abierto hasta terminarBulb o tope.
    if (vel.bulb && !S.bulbHeld) S.bulbHeld = true;

    const leerExpMs = () => {
      const s = track?.getSettings?.();
      if (s && Number.isFinite(s.exposureTime) && s.exposureTime > 0) return s.exposureTime / 10;
      return manual.exposureTimeMs;
    };

    try {
      while (turno === S.sesion && !S.cancelado && !document.hidden && isFilmActive() && video.videoWidth > 0) {
        const now = performance.now();
        const left = deadline - now;
        if (left <= 0 && S.abiertoFrames > 0) break;
        if (vel.bulb && !S.bulbHeld && S.abiertoFrames > 0) break;

        // Esperar el siguiente cuadro fresco de la cámara.
        const waitMs = Math.min(120, Math.max(12, left));
        const res = vel.bulb ? await esperarCuadroOBulb(video, waitMs) : await esperarCuadroVideo(video, waitMs);
        if (turno !== S.sesion || S.cancelado || document.hidden || !isFilmActive() || !video.videoWidth) return null;
        if (vel.bulb && res.released && S.abiertoFrames > 0) break;

        const fid = res.meta && Number.isFinite(res.meta.presentedFrames) && res.meta.presentedFrames > 0
          ? res.meta.presentedFrames
          : (res.meta && Number.isFinite(res.meta.mediaTime) && res.meta.mediaTime > 0 ? res.meta.mediaTime : -1);
        if (fid > 0 && fid === lastFrameId && S.abiertoFrames > 0 && performance.now() < deadline) continue;
        if (fid > 0) lastFrameId = fid;

        const tFrame = performance.now();
        pushFrame(gl, st, video, vw, vh, cropUv, !!ctx.mirror, camEvUsado, crfTex);
        S.abiertoFrames++;
        frameTimes.push(tFrame);

        const eMs = leerExpMs();
        if (Number.isFinite(eMs) && eMs > 0) {
          const dt = frameTimes.length >= 2 ? (tFrame - frameTimes[frameTimes.length - 2]) : frameIntervalMs;
          totalLightMs += Math.min(Math.max(1, dt), eMs);
          expSumMs += eMs;
          expSamples++;
        }

        if (vel.bulb && !S.bulbHeld) break;
        if (tFrame >= deadline) break;
      }

      if (turno !== S.sesion || S.cancelado || !S.abiertoFrames) return null;

      // Garantizar al menos 1 cuadro.
      const duracionMs = Math.max(1, performance.now() - t0);
      const segundos = vel.bulb ? duracionMs / 1000 : vel.ms / 1000;
      const accTex = currentAccTex(gl, st, 'out');
      const intervalos = [];
      for (let i = 1; i < frameTimes.length; i++) intervalos.push(frameTimes[i] - frameTimes[i - 1]);
      const intervaloMedioMs = intervalos.length ? intervalos.reduce((a, b) => a + b, 0) / intervalos.length : frameIntervalMs;
      const expMediaMs = expSamples ? expSumMs / expSamples : null;
      const hueco = expMediaMs != null ? round(clamp(1 - totalLightMs / duracionMs, 0, 1), 4) : null;
      const recip = reciprocidad(stockKind, segundos);
      const recipEv = reciprocidadEv(stockKind, segundos);
      S.peakMemBytes = Math.max(S.peakMemBytes, st.peakBytes);

      return {
        accTex,
        accW, accH,
        segundos: round(segundos, 3),
        duracionMs: round(duracionMs, 1),
        cuadros: S.abiertoFrames,
        intervaloMedioMs: round(intervaloMedioMs, 2),
        manualUsado: manual.ok,
        manualMotivo: manual.motivo,
        exposureTimeMs: expMediaMs != null ? round(expMediaMs, 2) : null,
        exposureTimePedidoMs: manual.wantedExpMs || null,
        iso: manual.iso,
        hueco,
        huecoNota: expMediaMs == null ? 'el navegador no informa exposureTime' : null,
        recip,
        recipEv,
        isProt: effProt,
        crfLut,
        peakGpuBytes: st.peakBytes,
      };
    } finally {
      S.abierto = false;
      S.abiertoFrames = 0;
      S.bulbHeld = false;
      S.bulbResolve = null;
      syncBadge();
      await restaurarCamara(track);
      // Si PROTEGER estaba encendida, dejarla en 0 EV como pide la regla de restauración.
      if (window.flipCaptura?.state?.().proteger && (manual.ok || Math.abs(baseCamEv) > 0.005)) {
        await window.flipCaptura.resetExposure(track);
      }
    }
  }

  // ── Captura principal (llamada desde renderCameraPhoto en index.html) ─────────
  function quiereCaptura() {
    if (!isFilmActive() || !isPhotoMode() || !supportsFloat() || isVariosOn()) return false;
    return currentVelIdx() > 0 || S.doble;
  }

  async function capturarFoto(ctx) {
    if (S.ocupado) return null;
    const gl = window.flipFilm?.gl?.();
    if (!gl || !ctx || !ctx.video || !ctx.video.videoWidth) return null;
    const st = gpuFor(gl);
    S.activeGl = gl;
    S.ocupado = true;
    S.cancelado = false;
    const turno = ++S.sesion;
    const vel = currentVel();
    const isSlow = vel.ms > 0;
    const crfLut = currentCrf();
    const crfTex = window.flipFilm?.uploadCrf?.(crfLut);
    const capActive = window.flipCaptura?.active?.() || null;
    const camEv = capActive?.camEv || 0;
    const isProt = Math.abs(camEv) > 0.005;

    try {
      // ── Caso 1: Solo VELOCIDAD lenta (sin DOBLE) ──
      if (!S.doble) {
        const exp = await acumularExposicionLenta(ctx, vel, turno);
        if (!exp || turno !== S.sesion || S.cancelado) return null;
        S.lastShot = {
          modo: vel.bulb ? 'B' : vel.id,
          terminado: true,
          ...exp,
          accTex: undefined,
          crfLut: undefined,
        };
        return {
          source: ctx.video,
          srcW: exp.accW,
          srcH: exp.accH,
          from: vel.bulb ? 'obturador-B' : 'obturador-' + vel.id,
          info: { ...S.lastShot },
          hdr: {
            accumTex: exp.accTex,
            recip: exp.recip,
            protected: exp.isProt,
            crf: exp.crfLut,
            onDone: () => shrinkScratch(gl),
          },
        };
      }

      // ── Caso 2: DOBLE exposición (combinable con VELOCIDAD lenta o AUTO) ──
      const isSecond = S.tienePrimera;
      let shotTex = null, shotW = 0, shotH = 0, shotSec = 0, shotRecip = [1, 1, 1], shotProt = isProt;
      let shotInfo = null, stillRef = null;

      if (isSlow) {
        const exp = await acumularExposicionLenta(ctx, vel, turno);
        if (!exp || turno !== S.sesion || S.cancelado) return null;
        shotTex = exp.accTex;
        shotW = exp.accW;
        shotH = exp.accH;
        shotSec = exp.segundos;
        shotRecip = exp.recip;
        shotProt = exp.isProt;
        shotInfo = exp;
      } else {
        // Velocidad AUTO en DOBLE: usar takePhoto si existe, sin alinear entre sí.
        stillRef = await tomarFotoSensor(ctx.video, ctx.matchFraming);
        if (turno !== S.sesion || S.cancelado || document.hidden || !isFilmActive()) {
          stillRef?.release?.();
          return null;
        }
        const src = stillRef ? stillRef.source : ctx.video;
        const sw0 = stillRef ? stillRef.srcW : ctx.video.videoWidth;
        const sh0 = stillRef ? stillRef.srcH : ctx.video.videoHeight;
        const [sx, sy, sw, sh] = typeof ctx.crop === 'function' ? ctx.crop(sw0, sh0, ctx.width, ctx.height) : [0, 0, sw0, sh0];
        const cropUv = [sx / sw0, sy / sh0, sw / sw0, sh / sh0];
        const k = Math.min(1, MAX_STILL_SIDE / Math.max(sw, sh));
        shotW = Math.max(16, Math.round(sw * k));
        shotH = Math.max(16, Math.round(sh * k));

        if (!isSecond) {
          // Guardar 1.ª exposición directo en exp1 (sin revelar ni guardar en carrete).
          storeImageIntoExp1(gl, st, src, sw0, sh0, shotW, shotH, cropUv, !!ctx.mirror, camEv, crfTex);
          stillRef?.release?.();
          stillRef = null;
          shrinkScratch(gl);
          S.tienePrimera = true;
          S.exp1Sec = 0;
          S.exp1Prot = isProt;
          S.exp1Recip = [1, 1, 1];
          S.exp1From = src === ctx.video ? 'video' : 'sensor';
          S.lastShot = {
            modo: 'doble-1',
            terminado: true,
            fuente: S.exp1From,
            dimensiones: [shotW, shotH],
            doblePeso: DOBLE_PESO,
          };
          syncBadge();
          return null; // NO revela ni guarda en carrete
        }

        // 2.ª exposición en AUTO: linealizar en sub0 y sumar con exp1.
        uploadSrc(gl, st, src, sw0, sh0);
        stillRef?.release?.();
        stillRef = null;
        bindQuad(gl, st);
        bindHalf(gl, st, 'sub0', shotW, shotH);
        const P = st.prog.linear;
        gl.useProgram(P.p);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex.src); gl.uniform1i(P.u.uSrc, 1);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
        gl.uniform4f(P.u.uCrop, cropUv[0], 1 - cropUv[1] - cropUv[3], cropUv[2], cropUv[3]);
        gl.uniform1f(P.u.uMirror, ctx.mirror ? 1 : 0);
        gl.uniform1f(P.u.uGain, Math.pow(2, -camEv));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        shotTex = st.tex.sub0;
        shotInfo = { fuente: src === ctx.video ? 'video' : 'sensor' };
      }

      // Si era la 1.ª exposición (en velocidad lenta): guardar en exp1 y volver sin guardar foto.
      if (!isSecond) {
        storeLinearIntoExp1(gl, st, shotTex, shotW, shotH, [1, 1, 1]);
        shrinkScratch(gl);
        S.tienePrimera = true;
        S.exp1Sec = shotSec;
        S.exp1Prot = shotProt;
        S.exp1Recip = shotRecip;
        S.exp1From = 'obturador-' + vel.id;
        S.lastShot = {
          modo: 'doble-1',
          velocidad: vel.id,
          terminado: true,
          dimensiones: [shotW, shotH],
          segundos: shotSec,
          cuadros: shotInfo?.cuadros || 1,
          hueco: shotInfo?.hueco ?? null,
          doblePeso: DOBLE_PESO,
        };
        syncBadge();
        return null;
      }

      // 2.ª exposición: sumar 0,5 * exp1 + 0,5 * shot2 en luz lineal, revelar y guardar UNA foto.
      const outW = Math.max(st.exp1W, shotW);
      const outH = Math.max(st.exp1H, shotH);
      const sameRecip = S.exp1Recip[0] === shotRecip[0] && S.exp1Recip[1] === shotRecip[1] && S.exp1Recip[2] === shotRecip[2];
      const w1 = sameRecip ? [DOBLE_PESO, DOBLE_PESO, DOBLE_PESO] : [DOBLE_PESO * S.exp1Recip[0], DOBLE_PESO * S.exp1Recip[1], DOBLE_PESO * S.exp1Recip[2]];
      const w2 = sameRecip ? [DOBLE_PESO, DOBLE_PESO, DOBLE_PESO] : [DOBLE_PESO * shotRecip[0], DOBLE_PESO * shotRecip[1], DOBLE_PESO * shotRecip[2]];
      const finalRecip = sameRecip ? shotRecip : [1, 1, 1];
      const finalTex = combineDoubleTex(gl, st, shotTex, outW, outH, w1, w2, 'live');
      const finalProt = S.exp1Prot || shotProt;
      const from1 = S.exp1From;
      const from2 = isSlow ? 'obturador-' + vel.id : shotInfo.fuente;

      S.tienePrimera = false;
      S.exp1Sec = 0;
      S.exp1Prot = false;
      S.exp1Recip = [1, 1, 1];
      S.exp1From = null;
      S.lastShot = {
        modo: 'doble',
        velocidad: vel.id,
        terminado: true,
        fuentes: [from1, from2],
        dimensiones: [outW, outH],
        doblePeso: DOBLE_PESO,
        cuadros2: shotInfo?.cuadros || 1,
        hueco2: shotInfo?.hueco ?? null,
        recip: finalRecip,
      };
      syncBadge();

      return {
        source: ctx.video,
        srcW: outW,
        srcH: outH,
        from: from1 === 'sensor' && from2 === 'sensor' ? 'doble-sensor' : 'doble',
        info: { ...S.lastShot },
        hdr: {
          accumTex: finalTex,
          recip: finalRecip,
          protected: finalProt,
          crf: crfLut,
          onDone: () => { shrinkExp1(gl); shrinkScratch(gl); },
        },
      };
    } finally {
      S.ocupado = false;
      syncBadge();
    }
  }

  // Utilidad directa de prueba para acumular un arreglo de lienzos en GPU (RGBA16F) y devolver el resultado lineal.
  function acumularEnGpu(frames, opts = {}) {
    const gl = window.flipFilm?.gl?.();
    if (!gl || !frames || !frames.length) return null;
    const st = gpuFor(gl);
    S.activeGl = gl;
    const w = opts.w || frames[0].width, h = opts.h || frames[0].height;
    const crfLut = opts.crf || currentCrf();
    const crfTex = window.flipFilm?.uploadCrf?.(crfLut);
    resetAcc(st, w, h);
    for (const f of frames) {
      pushFrame(gl, st, f, f.width, f.height, opts.crop || [0, 0, 1, 1], !!opts.mirror, opts.camEv || 0, crfTex);
    }
    const tex = currentAccTex(gl, st, 'out');
    return {
      accumTex: tex,
      w, h,
      crf: crfLut,
      peakBytes: st.peakBytes,
      curBytes: st.curBytes,
      release: () => shrinkScratch(gl),
    };
  }

  function memoriaGpu() {
    const gl = S.activeGl || window.flipFilm?.gl?.();
    const st = gl && gpuMap.get(gl);
    return {
      actualBytes: st ? st.curBytes : 0,
      picoBytes: Math.max(S.peakMemBytes, st ? st.peakBytes : 0),
      exp1Bytes: st ? st.size.exp1[0] * st.size.exp1[1] * 8 : 0,
    };
  }

  // Inicializar si ya hay pista abierta.
  try {
    if (typeof stream !== 'undefined' && stream?.getVideoTracks) {
      const tr = stream.getVideoTracks()[0] || null;
      if (tr) onTrack(tr);
    }
  } catch (_) {}
  syncUI();

  window.flipObturador = {
    ...pureApi,
    quiereCaptura,
    activoEnVisor,
    ocupado: () => S.ocupado || S.abierto,
    enLenta: () => currentVelIdx() > 0,
    visor,
    capturarFoto,
    prepareOpticaSrc,
    acumularEnGpu,
    iniciarBulb,
    terminarBulb,
    setDoble,
    descartarDoble,
    cancelar,
    desactivar,
    restaurarCamara,
    onTrack,
    onRelease,
    onCamState,
    syncUI,
    release,
    set(opts = {}) {
      if (opts.velocidad != null && window.flipFilm?.set) window.flipFilm.set({ velocidad: opts.velocidad });
      if (opts.doble != null) setDoble(!!opts.doble);
      syncUI();
      return this.state();
    },
    state: () => ({
      soportado: supportsFloat(),
      velocidad: currentVelIdx(),
      velocidadLabel: currentVel().label,
      doble: S.doble,
      doblePeso: DOBLE_PESO,
      tienePrimera: S.tienePrimera,
      abierto: S.abierto,
      ocupado: S.ocupado,
      bulb: S.bulbHeld,
      varios: isVariosOn(),
      caps: S.caps ? { ...S.caps } : null,
      camModificada: S.camModified,
      lastShot: S.lastShot ? { ...S.lastShot } : null,
      memoriaGpu: memoriaGpu(),
    }),
  };
})();
