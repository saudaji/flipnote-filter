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
//     hueco real sin inventar desenfoque. Siempre devuelve la cámara a continuous y 0 EV (o, con el cuerpo en
//     manual —ISO o un tiempo rápido puestos, film-manual.js—, a su par; con ISO fijo, sin igualar al automático).
//   · Los tiempos rápidos (1/2000 … 1/15, solo con el cuerpo en manual) son un cuadro: el de la pulsación, o la
//     toma del sensor si conserva el tiempo y el ISO puestos.
//   · Fallo de reciprocidad (ley de Schwarzschild, exponentes genéricos por clase
//     de película: negativo de color, diapositiva y blanco y negro), solo a partir de 1 s.
//   · DOBLE: dos exposiciones sumadas en luz lineal a −1 EV cada una (mitad de luz) antes del
//     negativo. Usa takePhoto cuando exista (sin alinear entre sí) y enseña en vivo la suma de
//     la primera exposición con lo que ve la cámara para componer la segunda.
//
// De fábrica (AUTO y DOBLE apagada) no corre nada: no se reservan texturas del obturador.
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

  // Ley de Schwarzschild. Exponentes genéricos por capa, ajustables por clase.
  const RECIPROCIDAD = {
    negative: [0.80, 0.87, 0.85],
    reversal: [0.74, 0.82, 0.77],
    mono: [0.78, 0.78, 0.78],
  };
  function reciprocidadEv(kind, seconds) {
    if (!(seconds > 1)) return [0, 0, 0];
    return (RECIPROCIDAD[kind] || RECIPROCIDAD.negative).map(p => (p - 1) * Math.log2(seconds));
  }
  function reciprocidad(kind, seconds) { return reciprocidadEv(kind, seconds).map(ev => 2 ** ev); }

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
  const FRAG_LINEAR = (recovery = '') => `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uSrc, uCrf;
    uniform vec4 uCrop; uniform float uMirror, uGain;
    ${CRF_FN}
    ${recovery}
    void main() {
      vec2 uv = uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw;
      o = vec4(${recovery ? 'recoverLight' : ''}(crfOf(texture(uSrc, uv).rgb)) * uGain, 1.);
    }`;

  // Promedio en curso: mix(uPrev, crf(uSrc) * uGain, uAlpha).
  const FRAG_ACCUM = (recovery = '') => `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uPrev, uSrc, uCrf;
    uniform vec4 uCrop; uniform float uMirror, uGain, uAlpha;
    ${CRF_FN}
    ${recovery}
    void main() {
      vec2 uv = uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw;
      vec3 cur = ${recovery ? 'recoverLight' : ''}(crfOf(texture(uSrc, uv).rgb)) * uGain;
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

  // Si se gira el encuadre entre tomas, recortar la latente al nuevo cuadro sin estirarla.
  const FIRST_UV = `uniform vec2 uFirstScale;
    vec2 firstUv() { return (vUv - .5) * uFirstScale + .5; }`;
  const FRAG_DOUBLE = `#version 300 es
    precision highp float; in vec2 vUv; out vec4 o;
    uniform sampler2D uA, uB;
    ${FIRST_UV}
    void main() { o = ${DOBLE_PESO} * (texture(uA,firstUv()) + texture(uB,vUv)); }`;

  // Visor en vivo para DOBLE: primera exposición (lineal) + cuadro en vivo (lineal).
  const FRAG_PREVIEW_DOBLE = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uExp1, uSrc, uCrf;
    uniform vec4 uCrop; uniform float uMirror, uGain;
    ${FIRST_UV}
    ${CRF_FN}
    void main() {
      vec2 uv = uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw;
      vec3 live = crfOf(texture(uSrc, uv).rgb) * uGain;
      o = vec4(${DOBLE_PESO} * (texture(uExp1, firstUv()).rgb + live), 1.);
    }`;

  const TO_FILM = `float toFilmOne(float x) {
      float t = sqrt(clamp(x, 0., 1.)) * (255. / 256.) + .5 / 256.;
      vec4 row = texture(uCrf, vec2(t, .5));
      return (uProtected > .5 ? row.g : row.b) + max(0., x - 1.);
    }`;

  const EXPOSE_ACCUM = `#version 300 es
    precision highp float; in vec2 vUv; out vec4 o;
    uniform sampler2D uSrc, uCrf;
      uniform float uGain, uProtected, uHasLuces, uDream;
      uniform vec3 uLuces, uRecip, uFirstRecip;
      uniform sampler2D uFirst;
      ${FIRST_UV}
      uniform float uPeso, uDosTiempos;
      uniform mat3 uE;
      uniform sampler2D uOpt; uniform vec2 uOptK; uniform float uHasOpt;
      ${TO_FILM}
      void main() {
        vec3 lin = texture(uSrc, vUv).rgb * uPeso;
        vec3 enPelicula = vec3(toFilmOne(lin.r),toFilmOne(lin.g),toFilmOne(lin.b));
        if (uProtected < .5) {
          vec3 cEq = pow(clamp(enPelicula, 0., 1.), vec3(1. / 2.2));
          if (uHasLuces > .5) {
            float m = max(enPelicula.r, max(enPelicula.g, enPelicula.b));
            float pure = 1. - min(cEq.r, min(cEq.g, cEq.b)) / max(max(cEq.r, max(cEq.g, cEq.b)), 1e-6);
            float b = min(1., m + (dot(enPelicula, vec3(.2126, .7152, .0722)) - m) * uLuces.z * (1. - smoothstep(.65, .85, pure)));
            float t = b - uLuces.x;
            if (t > 0.) enPelicula *= (uLuces.x + t / max(1e-4, 1. - t / uLuces.y)) / b;
          } else if (uDream < .5) {
            float over = smoothstep(.9, 1., max(cEq.r, max(cEq.g, cEq.b)));
            enPelicula *= 1. + 7. * over * over * over;
          }
        }
        if (uHasOpt > .5) { vec3 sOpt = texture(uOpt, vUv).rgb; if (uOptK.y > 0.) sOpt = uOptK.y * sOpt * sOpt; enPelicula = enPelicula * uOptK.x + sOpt; }
        vec3 H = uE * enPelicula;
        if (uDosTiempos > .5) {
          // Repartir la exposición total por la fracción de fotones que aportó cada toma.
          // La pérdida por capa se aplica después de la sensibilidad espectral, también con tiempos distintos.
          vec3 fraction = clamp(${DOBLE_PESO} * texture(uFirst,firstUv()).rgb / max(lin,vec3(1e-8)),0.,1.);
          vec3 first = uE * (enPelicula * fraction);
          H = first * uFirstRecip + (H - first) * uRecip;
        } else H *= uRecip;
        o = vec4(max(H, 0.) * uGain, 1.);
      }`;

  // Codifica luz lineal acumulada a 8 bits gamma 2,2 solo si se usan resplandor o difusión.
  const FRAG_OPT_SRC = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uLin, uCrf;
    uniform float uProtected, uPeso;
    ${TO_FILM}
    void main() {
      vec3 lin = texture(uLin, vUv).rgb * uPeso;
      vec3 f = vec3(toFilmOne(lin.r), toFilmOne(lin.g), toFilmOne(lin.b));
      o = vec4(pow(clamp(f, 0., 1.), vec3(1. / 2.2)), 1.);
    }`;

  // ── Estado GPU por contexto WebGL 2 (compartido con film.js, sin copias) ──────
  const gpuMap = new WeakMap();
  const HALF_NAMES = ['sub0', 'sub1', 'main', 'live', 'exp1', 'out'];
  const DREAM_NAMES = ['dreamScene', 'dreamH', 'dreamV', 'dreamLights', 'dreamOut', 'dream8'];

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
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const shader = mk(type, src);
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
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
        linear: compile(gl, FRAG_LINEAR()),
        accum: compile(gl, FRAG_ACCUM()),
        blend: compile(gl, FRAG_BLEND),
        doble: compile(gl, FRAG_DOUBLE),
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
    for (const name of [...HALF_NAMES, ...DREAM_NAMES]) {
      if (st.size[name]) total += st.size[name][0] * st.size[name][1] * (name === 'dream8' ? 4 : 8);
    }
    total += st.size.src[0] * st.size.src[1] * 4;
    total += st.size.optSrc[0] * st.size.optSrc[1] * 4;
    st.curBytes = total;
    if (total > st.peakBytes) st.peakBytes = total;
    return total;
  }

  function bindHalf(gl, st, name, w, h, byte = false) {
    if (!st.tex[name]) {
      st.tex[name] = makeTex(gl);
      st.fbo[name] = gl.createFramebuffer();
      st.size[name] = [0, 0];
    }
    gl.bindTexture(gl.TEXTURE_2D, st.tex[name]);
    if (st.size[name][0] !== w || st.size[name][1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, byte ? gl.RGBA8 : gl.RGBA16F, w, h, 0, gl.RGBA, byte ? gl.UNSIGNED_BYTE : gl.HALF_FLOAT, null);
      st.size[name] = [w, h];
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st.tex[name], 0);
      calcBytes(st);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
    }
    gl.viewport(0, 0, w, h);
  }

  // Soltar el almacenamiento de píxeles y la referencia desde su framebuffer.
  // Los programas se reutilizan en el próximo disparo.
  function freePixels(gl, st, name) {
    if (!st.size[name]?.[0]) return;
    if (st.fbo[name]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.deleteTexture(st.tex[name]);
    st.tex[name] = makeTex(gl);
    st.size[name] = [0, 0];
    calcBytes(st);
  }

  function freeScratch(gl) {
    const st = gl && gpuMap.get(gl);
    if (!st) return;
    for (const name of ['sub0', 'sub1', 'main', 'live', 'out']) freePixels(gl, st, name);
    freePixels(gl, st, 'dreamScene');
    freePixels(gl, st, 'src');
    freePixels(gl, st, 'optSrc');
    st.accW = st.accH = st.subN = st.mainN = st.subCur = 0;
  }

  function freeExp1(gl) {
    const st = gl && gpuMap.get(gl);
    if (!st) return;
    freePixels(gl, st, 'exp1');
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

  function sceneProgram(gl, st, key, enhance) {
    if (!enhance) return st.prog[key];
    const name = 'dream-' + key, source = key === 'linear' ? FRAG_LINEAR : FRAG_ACCUM;
    return st.prog[name] || (st.prog[name] = compile(gl, source(dream().recovery)));
  }

  function linearFrame(gl, st, target, w, h, crop, mirror, gain, crfTex, enhance) {
    bindQuad(gl, st);
    bindHalf(gl, st, target, w, h);
    const P = sceneProgram(gl, st, 'linear', enhance);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.tex.src); gl.uniform1i(P.u.uSrc, 1);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
    gl.uniform4f(P.u.uCrop, crop[0], 1 - crop[1] - crop[3], crop[2], crop[3]);
    gl.uniform1f(P.u.uMirror, mirror ? 1 : 0);
    gl.uniform1f(P.u.uGain, gain);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return st.tex[target];
  }

  function dreamDraw(gl, st) {
    return (name, frag, w, h, textures, values = {}) => {
      const P = st.prog[name] || (st.prog[name] = compile(gl, frag));
      bindQuad(gl, st);
      bindHalf(gl, st, name, w, h, name === 'dream8');
      gl.useProgram(P.p);
      Object.entries(textures).forEach(([uniform, tex], unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(P.u[uniform], unit);
      });
      for (const [uniform, value] of Object.entries(values)) {
        if (Array.isArray(value)) gl.uniform2fv(P.u[uniform], value);
        else gl.uniform1f(P.u[uniform], value);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return st.tex[name];
    };
  }

  // Suma un cuadro 8-bit al acumulador lineal (en bloques de CHUNK_SIZE cuadros).
  function pushFrame(gl, st, source, sw, sh, crop, mirror, camEv, crfTex, enhance = false) {
    const w = st.accW, h = st.accH;
    const gain = Math.pow(2, -(camEv || 0));
    const c = crop || [0, 0, 1, 1];
    uploadSrc(gl, st, source, sw, sh);
    bindQuad(gl, st);
    if (st.subN === 0) {
      const dst = st.subCur ? 'sub1' : 'sub0';
      linearFrame(gl, st, dst, w, h, c, mirror, gain, crfTex, enhance);
      st.subN = 1;
    } else {
      const prevName = st.subCur ? 'sub1' : 'sub0';
      const nextCur = st.subCur ^ 1;
      const nextName = nextCur ? 'sub1' : 'sub0';
      bindHalf(gl, st, nextName, w, h);
      const P = sceneProgram(gl, st, 'accum', enhance);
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

  // Suma lineal de exp1 y una segunda textura lineal en «out» (uA * w1 + uB * w2).
  function combineDoubleTex(gl, st, tex2, w, h, scale, dstName) {
    bindQuad(gl, st);
    bindHalf(gl, st, dstName, w, h);
    const P = st.prog.doble;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex.exp1); gl.uniform1i(P.u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex2); gl.uniform1i(P.u.uB, 1);
    gl.uniform2fv(P.u.uFirstScale,scale);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return st.tex[dstName];
  }

  // Prepara textura 8-bit temporal solo si el usuario tiene resplandor o difusión > 0.
  function prepareOpticaSrc(gl, hdr, w, h, crfTex) {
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
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, hdr.accumTex); gl.uniform1i(P.u.uLin, 0);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crfTex); gl.uniform1i(P.u.uCrf, 3);
    gl.uniform1f(P.u.uProtected, hdr.protected ? 1 : 0);
    gl.uniform1f(P.u.uPeso, hdr.peso ?? 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return st.tex.optSrc;
  }

  function expose(gl, hdr, crf, E, lu, opt, gain) {
    const st = gpuFor(gl), X = st.prog.expose || (st.prog.expose = compile(gl, EXPOSE_ACCUM));
    bindQuad(gl,st);
    gl.useProgram(X.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hdr.accumTex); gl.uniform1i(X.u.uSrc, 1);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, crf); gl.uniform1i(X.u.uCrf, 3);
    gl.uniform1f(X.u.uGain, gain);
    gl.uniform1f(X.u.uProtected, hdr.protected ? 1 : 0);
    gl.uniform1f(X.u.uHasLuces, lu ? 1 : 0);
    gl.uniform1f(X.u.uDream, hdr.dream ? 1 : 0);
    if (lu) gl.uniform3f(X.u.uLuces, lu.k, lu.w, lu.look);
    else gl.uniform3f(X.u.uLuces, 0, 1, 0);
    const rc = hdr.recip || [1, 1, 1];
    gl.uniform3f(X.u.uRecip, rc[0], rc[1], rc[2]);
    gl.uniform1f(X.u.uPeso, hdr.peso ?? 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,hdr.firstLight || hdr.accumTex); gl.uniform1i(X.u.uFirst,2);
    gl.uniform1f(X.u.uDosTiempos,hdr.firstLight ? 1 : 0);
    if (hdr.firstLight) {
      gl.uniform3fv(X.u.uFirstRecip,hdr.firstRecip);
      gl.uniform2fv(X.u.uFirstScale,hdr.firstScale);
    }
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, opt ? opt.tex : hdr.accumTex); gl.uniform1i(X.u.uOpt, 7);
    gl.uniform1f(X.u.uHasOpt, opt ? 1 : 0); gl.uniform2f(X.u.uOptK, opt ? opt.keep : 1, opt ? opt.enc : 0);
    gl.uniformMatrix3fv(X.u.uE, false, [E[0][0], E[1][0], E[2][0], E[0][1], E[1][1], E[2][1], E[0][2], E[1][2], E[2][2]]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
    if (gl === activeGl) { activeGl = null; desactivar(); }
  }

  const S = { doble: false, primera: null, job: null, track: null, lastShot: null, peak: 0 };
  let activeGl = null, pointer = null, muteClick = false, bulbHeld = false;
  const isFilm = () => typeof camFamily !== 'undefined' && camFamily === 'FILM' && activeTab === 'cam' && !window.flipPortal?.active;
  const isPhoto = () => isFilm() && camMode === 'foto';
  const dream = () => window.flipDream;
  const dreamOn = () => !!dream()?.active();
  let dreamWasOn = false;
  function syncDream() {
    const on = dreamOn();
    if (!on && dreamWasOn) {
      const job = S.job;
      if (job?.dream) {
        job.cancelled = true;
        job.wake?.();
        dream().updateGuide(null);
      }
      const st = activeGl && gpuMap.get(activeGl);
      if (st) for (const name of DREAM_NAMES) freePixels(activeGl, st, name);
      dream().releaseClon();
    }
    dreamWasOn = on;
    dream()?.sync();
    syncBadge();
  }
  const varios = () => !!window.flipFavoritos?.estado().varios;
  const sound = () => !!window.flipEscucha?.waits();
  // El cuerpo en manual (film-manual.js): ISO o un tiempo rápido fuera de AUTO. Los tiempos rápidos van con su
  // denominador en negativo (−1000 = 1/1000 s) y son un solo cuadro: no acumulan.
  const cuerpo = () => window.flipManual || null;
  const rapida = code => Object.freeze({ id: '1/' + -code, label: '1/' + -code, ms: 0, bulb: false, rapida: true, tiempo: 10000 / -code });
  const velocidad = () => {
    const code = window.flipFilm.settings().velocidad;
    if (code < 0) return cuerpo()?.rapidas().includes(code) ? rapida(code) : VELOCIDADES[0];
    return VELOCIDADES[code] || VELOCIDADES[0];
  };
  function effectiveSpeed() {
    const v = velocidad();
    return v.bulb && !bulbHeld ? VELOCIDADES[0] : v;
  }
  function quiereCaptura() {
    return dreamOn() || isPhoto() && (S.doble || effectiveSpeed().ms > 0 || !!cuerpo()?.activo()) && !varios() && flipFilm.admiteHorquilla();
  }
  const btnDoble = $('btnFilmDoble');
  function syncBadge() {
    const sh = $('deckShutter');
    if (!sh) return;
    sh.classList.toggle('obturador-abierto', !!S.job?.open);
    if (window.flipFavoritos?.armada()) return;
    let badge = sh.querySelector('.ges-rafaga');
    if (S.doble && !dreamOn()) {
      if (!badge) { badge = document.createElement('b'); badge.className = 'ges-rafaga'; badge.setAttribute('aria-hidden','true'); sh.appendChild(badge); }
      const value = S.primera ? '1/2' : '0/2';
      if (badge.textContent !== value) badge.textContent = value;
      if (badge.hidden) badge.hidden = false;
    } else if (badge && /^(0|1)\/2$/.test(badge.textContent)) { badge.textContent = ''; badge.hidden = true; }
  }
  function syncUI() {
    const available = isPhoto() && flipFilm.admiteHorquilla();
    if (S.doble && (!available || varios())) desactivar();
    btnDoble.hidden = !available || varios();
    btnDoble.classList.toggle('is-on', S.doble);
    btnDoble.setAttribute('aria-pressed', String(S.doble));
    const input = $('filmVelocidad');
    // (AUTO, luego los tiempos rápidos si el cuerpo los admite, luego 1/8…B; con AL GOLPE, sin B)
    const orden = [0, ...(cuerpo()?.rapidas() || []), 1, 2, 3, 4, 5, ...(available && sound() ? [] : [6])];
    if (orden.some(v => v < 0)) {
      input.min = String(Math.min(...orden)); input.max = String(Math.max(...orden)); input.dataset.orden = orden.join(',');
    } else {
      if (input.dataset.orden != null) { delete input.dataset.orden; input.min = '0'; }
      input.max = available && sound() ? 5 : 6;
    }
    window.flipFilm?.syncUI();
    input.closest('.film-ctrl-row').hidden = !available;
    syncDream();
  }
  function setDoble(on) {
    if (!on) desactivar();
    else if (isPhoto() && !varios() && flipFilm.admiteHorquilla()) S.doble = true;
    syncUI();
    return S.doble;
  }
  btnDoble.addEventListener('click', () => setDoble(!S.doble));
  function montaObservadores() {
    const watch = (node, fn, opts) => { if (node) new MutationObserver(fn).observe(node, opts); };
    watch($('gesTira'), syncUI, { attributes: true, attributeFilter: ['class'] });
    for (const id of ['escuchaOn','escuchaGolpe']) watch($(id), syncUI, { attributes: true, attributeFilter: ['aria-pressed'] });
    watch($('deckShutter'), () => { if (S.doble) syncBadge(); }, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  if (document.readyState === 'complete') montaObservadores();
  else window.addEventListener('load', montaObservadores, { once: true });

  function stopBulb() {
    bulbHeld = false;
    if (S.job?.vel.bulb) { S.job.closedAt = performance.now(); S.job.wake?.(); }
  }
  addEventListener('pointerdown', e => {
    const sh = e.target.closest?.('#deckShutter');
    if (!sh || !e.isPrimary || e.button !== 0) return;
    muteClick = false;
    if (dreamOn() || !isPhoto() || !velocidad().bulb || sound() || varios() || _photoBusy || !vid.videoWidth || !flipFilm.admiteHorquilla()) return;
    pointer = e.pointerId; bulbHeld = muteClick = true;
    try { sh.setPointerCapture(pointer); } catch (_) {}
    $('btnCapture').click();
  }, true);
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(ev, e => {
    if (e.pointerId === pointer) { pointer = null; stopBulb(); }
  }, true);
  addEventListener('click', e => {
    if (muteClick && e.detail && e.target.closest?.('#deckShutter')) {
      muteClick = false; e.stopImmediatePropagation(); e.preventDefault();
    }
  }, true);
  addEventListener('contextmenu', e => { if (bulbHeld && e.target.closest?.('#deckShutter')) e.preventDefault(); }, true);

  function discard() {
    S.primera = null;
    if (activeGl) { freeExp1(activeGl); freeScratch(activeGl); }
    syncBadge();
  }
  function desactivar() {
    const job = S.job;
    if (S.doble) {
      S.doble = false;
      btnDoble.classList.remove('is-on'); btnDoble.setAttribute('aria-pressed','false');
    }
    if (job) { job.cancelled = true; job.wake?.(); }
    if (job?.dream) dream()?.updateGuide(null);
    stopBulb(); discard();
    // (el cuerpo decide por su cuenta si sigue en manual: al salir de FILM u ocultarse, vuelve a continuo)
    cuerpo()?.sync();
    return job?.restore?.();
  }
  function onTrack(track) {
    if (track !== S.track) { if (S.track) desactivar(); S.track = track; }
    cuerpo()?.onTrack(track);
  }
  function onRelease(track) {
    const manual = cuerpo()?.onRelease(track);
    if (track !== S.track) return manual;
    S.track = null;
    const lenta = desactivar();
    return manual ? Promise.allSettled([lenta, manual]) : lenta;
  }
  function onCamState() {
    const job = S.job, stock = S.primera?.stock || job?.ctx.stock;
    if (job?.dream) {
      if (!valid(job)) { job.cancelled = true; job.wake?.(); dream().updateGuide(null); }
    } else if (!isPhoto() || (stock && stock !== camVariant)) desactivar();
    syncUI();
    cuerpo()?.sync();
  }

  // Órdenes de exposición en la misma cola que la medición y la horquilla.
  // Si una orden se cuelga, una pista detenida impide que se aplique tarde tras la restauración.
  function ajusteAplicado(actual, ajuste) {
    // Algunas pistas aplican ambas órdenes pero publican «none» en manual.
    const manualSinNombre = ajuste.exposureMode === 'manual' && actual.exposureMode === 'none' &&
      Math.abs(actual.exposureTime - ajuste.exposureTime) <= Math.max(1, ajuste.exposureTime * .03) &&
      (ajuste.iso == null || Math.abs(actual.iso - ajuste.iso) <= Math.max(1, ajuste.iso * .03));
    const modo = actual.exposureMode === ajuste.exposureMode || manualSinNombre;
    return modo && (!('exposureCompensation' in ajuste) || Math.abs(actual.exposureCompensation || 0) < .05);
  }
  async function apply(track, ajuste) {
    const clean = value => {
      const copy = { ...value };
      for (const k of ['exposureTime','exposureMode','iso','exposureCompensation']) delete copy[k];
      return copy;
    };
    const base = clean(track.getConstraints?.());
    const advanced = (base.advanced || []).map(clean).filter(a => Object.keys(a).length);
    for (const constraints of [{ ...base, advanced: [...advanced, ajuste] }, { ...base, advanced, ...ajuste }]) {
      let timer;
      try {
        await Promise.race([track.applyConstraints(constraints), new Promise((_, fail) => {
          timer = setTimeout(() => fail(new DOMException('Tiempo de cámara agotado', 'TimeoutError')), 800);
        })]);
        const actual = track.getSettings();
        if (ajusteAplicado(actual, ajuste)) return true;
      } catch (err) {
        if (err.name === 'TimeoutError') { track.stop(); break; }
      } finally { clearTimeout(timer); }
    }
    return false;
  }
  function snap(value, range) {
    const v = range.step > 0 ? range.min + Math.round((value - range.min) / range.step) * range.step : value;
    return clamp(v, range.min, range.max);
  }
  // Muestrear puntos del encuadre sin mezclar códigos gamma. Se linealiza cada canal
  // con la misma respuesta que usa pushFrame. Solo se lee esta miniatura al preparar la toma.
  let fotometro;
  function luzDelCuadro(job) {
    if (!fotometro) {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 48;
      fotometro = canvas.getContext('2d', {willReadFrequently:true});
      fotometro.imageSmoothingEnabled = false;
    }
    const { video } = job.ctx, w = video.videoWidth, h = video.videoHeight;
    const [x,y,cw,ch] = geometry(job.ctx,w,h).crop;
    fotometro.drawImage(video,x*w,y*h,cw*w,ch*h,0,0,64,48);
    const d = fotometro.getImageData(0,0,64,48).data, lut = job.lut;
    let sum = 0;
    for (let i=0;i<d.length;i+=4) sum += .2126*lut[d[i]] + .7152*lut[d[i+1]] + .0722*lut[d[i+2]];
    return sum / (d.length/4);
  }
  const preparando = job => valid(job) && (!job.dream || job.closedAt == null) && (!job.vel.bulb || bulbHeld);
  // Cuadros que se esperan a que una orden de exposición llegue al video. En el teléfono medido la orden se resuelve
  // en ~15 ms, pero el sensor la aplica varios cuadros después: dos cuadros «estables» justo tras pedirla siguen
  // siendo los de antes, y la toma salía hasta 3 veces más oscura de lo medido.
  const LATENCIA_CUADROS = 12;
  async function medirLuz(job, cambio, antes = null) {
    // Tras una orden: o la luz se aparta de la de antes (la orden ya llegó) y luego se asienta, o pasan
    // LATENCIA_CUADROS sin apartarse (la orden no cambiaba la luz). Sin orden: dos medidas estables.
    const deadline = performance.now() + (cambio ? Math.max(1200, Math.min(2400, job.period*(LATENCIA_CUADROS+6))) : Math.max(350, Math.min(1000, job.period*10)));
    let last = null, lastFrame, n = 0, llego = !cambio || antes === null;
    while (preparando(job) && performance.now() < deadline) {
      const frame = await nextFrame(job, Math.max(1, deadline-performance.now()));
      if (!frame || !preparando(job)) break;
      const id = frame.presentedFrames || frame.mediaTime;
      if (!Number.isFinite(id) || id === lastFrame) continue;
      lastFrame = id;
      if (++n <= (cambio ? 2 : 1)) continue;
      const light = luzDelCuadro(job);
      if (!llego) {
        if (Math.abs(light-antes) > .04*Math.max(light,antes,.001) || n > LATENCIA_CUADROS) { llego = true; last = light; }
        continue;
      }
      if (last !== null && Math.abs(light-last) <= .015*Math.max(light,last,.001)) return (last+light)/2;
      last = light;
    }
    return last;
  }
  async function manual(job) {
    const { track, period } = job;
    const caps = track.getCapabilities?.() || {};
    if (!caps.exposureMode?.includes('manual') || !caps.exposureTime || !caps.exposureMode.includes('continuous')) return 0;
    return flipCaptura.conPista(track, async () => {
      const auto = await medirLuz(job,false);
      if (auto === null || !preparando(job)) return 0;
      const before = track.getSettings(), desired = snap(period * 10, caps.exposureTime);
      const ajuste = { exposureMode: 'manual', exposureTime: desired }, isoFijo = job.isoFijo;
      job.eMs = desired / 10;
      // El ajuste anterior solo propone un primer ISO. La ganancia se decide con fotones medidos.
      // (con ISO fijo en el cuerpo, ese ISO: manual puro, sin buscar la luz del automático)
      if (isoFijo && caps.iso) ajuste.iso = snap(isoFijo, caps.iso);
      else if (caps.iso && before.iso > 0 && before.exposureTime > 0)
        ajuste.iso = snap(before.iso * before.exposureTime / desired, caps.iso);
      job.modified = true;
      job.manual = await apply(track, ajuste);
      if (!preparando(job)) return 0;
      const initial = await medirLuz(job,true,auto);
      if (initial === null) { job.cancelled = true; return 0; }
      if (!preparando(job)) return 0;
      // Volver a comprobar después de los cuadros asentados si el fabricante publicó tarde el ajuste.
      const asentado = track.getSettings();
      job.manual ||= ajusteAplicado(asentado, ajuste);
      const isoInicial = asentado.iso ?? null;
      let manual = initial;
      let isoActual = isoInicial;
      // En el pie tonal, un solo cambio proporcional de ISO puede pasarse del objetivo.
      // Dos lecturas de vuelta acercan la señal al mismo tramo de la curva antes del ajuste fino.
      for (let intento=0; intento<2 && !isoFijo && job.manual && caps.iso && isoActual>0 && auto>0; intento++) {
        const ratio = manual > 0 ? auto/manual : 4;
        const iso = snap(isoActual*clamp(ratio,.125,8),caps.iso);
        if (Math.abs(Math.log2(ratio)) <= .06 || iso === isoActual) break;
        await apply(track, {...ajuste,iso});
        if (!preparando(job)) return 0;
        manual = await medirLuz(job,true,manual);
        if (manual === null) { job.cancelled = true; return 0; }
        const siguienteIso = track.getSettings().iso;
        if (siguienteIso === isoActual) break;
        isoActual = siguienteIso;
      }
      // Una señal completamente negra o saturada no guarda detalle recuperable con ganancia.
      const sinDetalle = !isoFijo && ((manual === 0) !== (auto === 0) || (manual >= job.lut[255]*.995 && auto < manual*.90));
      if (sinDetalle) {
        if (!await apply(track,{exposureMode:'continuous'}) || await medirLuz(job,true) === null) { job.cancelled = true; return 0; }
        job.manual = false;
        job.tiempoDudoso = true;
      }
      const gain = !isoFijo && !sinDetalle && auto > 0 && manual > 0 ? auto/manual : 1;
      const actual = track.getSettings();
      job.luz = {auto, manualInicial:initial, manual, ganancia:gain,
        isoInicial, isoFinal:actual.iso ?? null, modoReportado:actual.exposureMode ?? null, respaldoContinuo:sinDetalle, isoFijo:isoFijo || null};
      return -Math.log2(gain);
    });
  }
  function restore(job) {
    if (job.restoring) return job.restoring;
    const { track } = job;
    job.restoring = (async () => {
      // Con el cuerpo en manual la pista vuelve a su par (ISO y tiempo del cuerpo), no a continuo.
      if (track.readyState === 'live' && cuerpo()?.retoma(track)) {
        if (job.modified) await cuerpo().reponer(track);
        return;
      }
      if (job.modified && track.readyState === 'live') {
        const ajuste = { exposureMode: 'continuous' };
        if (track.getCapabilities?.().exposureCompensation) ajuste.exposureCompensation = 0;
        await flipCaptura.conPista(track, async () => {
          if (track.readyState === 'live' && !await apply(track, ajuste)) track.stop();
        });
      }
      if (track.readyState === 'live' && flipCaptura.active()?.camEv !== undefined) await flipCaptura.resetExposure(track);
    })();
    return job.restoring;
  }
  // Un timeout y un dedo levantado despiertan la espera sin fabricar un cuadro.
  function nextFrame(job, ms) {
    const v = job.ctx.video;
    return new Promise(resolve => {
      const native = !!v.requestVideoFrameCallback;
      let handle, timer;
      const end = meta => {
        job.wake = null;
        clearTimeout(timer);
        if (native) v.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle);
        resolve(meta);
      };
      job.wake = () => end(null);
      timer = setTimeout(job.wake, ms);
      handle = native ? v.requestVideoFrameCallback((_, meta) => end(meta)) :
        requestAnimationFrame(() => end({ presentedFrames: v.getVideoPlaybackQuality?.()?.totalVideoFrames, mediaTime: v.currentTime }));
    });
  }
  function geometry(ctx, sw, sh) {
    let [x,y,w,h] = ctx.crop(sw, sh, ctx.width, ctx.height);
    const zoom = window.flipGestos?.zoom();
    if (zoom && zoom.digital > 1.0005) {
      w /= zoom.digital; h /= zoom.digital;
      x = clamp(zoom.c[0]*sw-w/2,0,sw-w); y = clamp(zoom.c[1]*sh-h/2,0,sh-h);
    }
    const k = Math.min(1, MAX_STILL_SIDE / Math.max(w,h));
    return { w: Math.max(1,Math.round(w*k)), h: Math.max(1,Math.round(h*k)), crop: [x/sw,y/sh,w/sw,h/sh] };
  }
  const valid = job => !job.cancelled && (job.dream ? dreamOn() && camFamily === job.family : isPhoto()) &&
    !document.hidden && job.track.readyState === 'live' &&
    job.ctx.video.srcObject?.getVideoTracks()[0] === job.track && job.ctx.stock === camVariant;
  function elapsed(job) {
    return Math.min(job.vel.ms, Math.max(0,(job.closedAt ?? performance.now()) - job.start));
  }
  async function slow(job, gl, st) {
    const {ctx, vel, track} = job, v = ctx.video;
    const ev = job.ev + (preparando(job) ? await manual(job) : 0);
    if (!valid(job) || (vel.bulb && !bulbHeld)) return null;
    const g = geometry(ctx, v.videoWidth, v.videoHeight);
    resetAcc(st,g.w,g.h);
    job.start = performance.now(); job.open = true; syncBadge();
    let lastId, lastMedia, lastDisplay, intervals = 0, lightMs = 0, expMs = 0, samples = 0;
    if (job.dream) {
      // La exposición incluye el cuadro visible al abrir, incluso al cortar de inmediato.
      pushFrame(gl, st, v, v.videoWidth, v.videoHeight, g.crop, ctx.mirror, ev, job.crfTex, true);
      job.frames++;
    }
    while (valid(job) && elapsed(job) < vel.ms && !(vel.bulb && !bulbHeld) && !(job.dream && job.closedAt != null)) {
      const meta = await nextFrame(job, Math.min(180, Math.max(1,vel.ms - elapsed(job))));
      if (!meta || !valid(job) || (vel.bulb && !bulbHeld)) continue;
      const id = meta.presentedFrames || meta.mediaTime;
      if (id === lastId || !Number.isFinite(id)) continue;
      lastId = id;
      // Algunas pistas de lienzo publican mediaTime = 0 para todos los cuadros.
      const media = meta.mediaTime * 1000, display = meta.presentationTime ?? performance.now();
      const dt = lastDisplay == null ? job.period : media > lastMedia ? media-lastMedia : Math.max(0,display-lastDisplay);
      if (lastDisplay != null) intervals += dt;
      lastMedia = media; lastDisplay = display;
      const e = job.tiempoDudoso ? NaN : track.getSettings().exposureTime / 10;
      if (e > 0) { lightMs += Math.min(dt,e); expMs += e; samples++; }
      pushFrame(gl,st,v,v.videoWidth,v.videoHeight,g.crop,ctx.mirror,ev,job.crfTex,!!job.dream);
      job.frames++;
    }
    const duration = elapsed(job);
    job.open = false; syncBadge();
    if (job.dream) dream().updateGuide(null);
    if (!valid(job) || !job.frames) return null;
    const info = { segundos: duration / 1000, cuadros: job.frames, manualUsado: !!job.manual, luz: job.luz ?? null,
      intervaloMedioMs: job.frames > 1 ? round(intervals/(job.frames-1)) : null,
      exposureTimeMs: samples ? round(expMs/samples) : null, iso: track.getSettings().iso ?? null,
      hueco: samples === job.frames ? round(clamp(1-lightMs/duration,0,1),4) : null };
    let tex = currentAccTex(gl,st,S.primera && !job.dream ? 'out' : 'live');
    // Con ISO fijo es manual puro: la película recibe la luz de todo el tiempo abierto, no la de un cuadro.
    // Cada cuadro expuso job.eMs; el acumulador guarda su promedio, así que la suma es el promedio × tiempo / eMs.
    const escala = escalaFija(job, duration);
    if (escala !== 1) { tex = escalar(gl,st,tex,escala); info.escala = round(escala); }
    return { ...g, tex, info, recip: job.dream ? [1, 1, 1] : reciprocidad(job.kind,info.segundos),
      from: (job.dream ? 'dreamcam-' : 'obturador-') + vel.id };
  }
  const escalaFija = (job, ms) => job.isoFijo && job.manual && job.eMs > 0 ? Math.max(1, ms / job.eMs) : 1;
  // Copia una textura lineal multiplicada por k en una ranura del acumulador que ya no hace falta.
  function escalar(gl, st, tex, k) {
    const dst = ['sub0', 'sub1', 'main'].find(name => st.tex[name] !== tex);
    bindQuad(gl, st);
    bindHalf(gl, st, dst, st.accW, st.accH);
    const P = st.prog.blend;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u.uB, 1);
    gl.uniform3f(P.u.uWa, k, k, k);
    gl.uniform3f(P.u.uWb, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return st.tex[dst];
  }
  // Cuerpo en manual y un solo cuadro: el de la pulsación entra al acumulador en el acto, sin preparar nada. Si la
  // toma del sensor conserva el tiempo y el ISO puestos (lo dice su ficha), la sustituye; si no, queda el del video.
  async function directaManual(job, gl, st) {
    const { ctx } = job, v = ctx.video, manual = cuerpo();
    // (si el cuerpo está volviendo a entrar al manual, el video enseña por un instante el automático: se espera)
    await manual.asentado?.();
    if (!valid(job)) return null;
    const g = geometry(ctx, v.videoWidth, v.videoHeight);
    resetAcc(st, g.w, g.h);
    pushFrame(gl, st, v, v.videoWidth, v.videoHeight, g.crop, ctx.mirror, job.ev, job.crfTex);
    const msVideo = performance.now() - job.t0, luzVisor = manual.luz(), pedido = manual.par();
    const info = { cuadros: 1, fuente: 'video', msCaptura: round(msVideo, 1), tiempoPedido: pedido?.exposureTime ?? null,
      isoPedido: pedido?.iso ?? null, luzVisor: round(luzVisor, 5), luzFoto: round(luzVisor, 5), objetivo: manual.objetivo() };
    let shot = { ...g, tex: currentAccTex(gl, st), recip: [1, 1, 1], from: 'video', info };
    const toma = pedido ? await manual.tomaSensor(ctx, job.track, pedido) : null;
    // (qué dijo la toma del sensor: su ficha, si conservó el par y cuánto tardó; «no»: esta pista ya no la pide)
    const sensor = manual.state();
    Object.assign(info, { sensor: pedido ? sensor.sensor : null, tomaSensor: sensor.tomaSensor });
    if (!valid(job)) { if (toma) toma.source.width = toma.source.height = 1; return null; }
    if (toma) {
      const gs = geometry(ctx, toma.srcW, toma.srcH);
      // (lo que se vio es lo que sale: la toma se lleva a la luz del visor, como mucho medio paso)
      const ajuste = toma.luz > 0 && luzVisor > 0 ? clamp(Math.log2(toma.luz / luzVisor), -.5, .5) : 0;
      resetAcc(st, gs.w, gs.h);
      pushFrame(gl, st, toma.source, toma.srcW, toma.srcH, gs.crop, ctx.mirror, job.ev + (Math.abs(ajuste) > .06 ? ajuste : 0), job.crfTex);
      toma.source.width = toma.source.height = 1;
      Object.assign(info, { fuente: 'sensor', msCaptura: round(toma.ms, 1), luzFoto: round(toma.luz, 5), ajusteEv: round(ajuste, 3) });
      shot = { ...gs, tex: currentAccTex(gl, st), recip: [1, 1, 1], from: 'sensor', info };
    }
    return shot;
  }
  function firstScale(st,w,h) {
    const ratio = (w/h) / (st.exp1W/st.exp1H);
    return [Math.min(1,ratio), Math.min(1,1/ratio)];
  }
  function blend(gl, st, shot, w, h, dst) {
    const scale = firstScale(st,w,h);
    const hdr = { accumTex: combineDoubleTex(gl,st,shot.tex,w,h,scale,dst), firstScale: scale, recip: shot.recip };
    if (S.primera.recip.some((v,i) => v !== shot.recip[i])) {
      hdr.firstLight = st.tex.exp1;
      hdr.firstRecip = S.primera.recip;
    }
    return hdr;
  }
  async function capturarFoto(ctx) {
    if (S.job) return null;
    const track = ctx.video.srcObject?.getVideoTracks()[0], gl = flipFilm.gl();
    if (!track || !gl) return null;
    const st = gpuFor(gl);
    activeGl = gl; st.peakBytes = st.curBytes;
    const controls = dreamOn() ? dream().settings() : null;
    const job = S.job = { ctx, track, family: camFamily, dream: controls, vel: controls?.sweep || effectiveSpeed(),
      period: 1000/(track.getSettings().frameRate || 30),
      kind: flipFilm.physics.STOCKS[ctx.stock]?.kind || 'negative', frames: 0, t0: performance.now(),
      enManual: !!cuerpo()?.activo(), isoFijo: controls ? 0 : cuerpo()?.isoFijo() || 0 };
    job.restore = () => restore(job);
    if (controls) dream().updateGuide(job);
    let owned = false;
    try {
      const directa = job.enManual && !job.vel.ms;
      if (!directa) await flipCaptura.prepararObturador(track);
      if (!valid(job)) return null;
      job.ev = flipCaptura.active()?.camEv || 0;
      const lut = flipCaptura.crf();
      job.lut = lut;
      job.crfTex = flipFilm.uploadCrf(lut);
      let shot;
      if (job.vel.ms) {
        shot = await slow(job,gl,st);
      } else if (directa) {
        shot = await directaManual(job,gl,st);
      } else {
        const still = await ctx.sensorStill();
        if (!valid(job)) return null;
        const source = still?.source || ctx.video;
        const sw = still?.srcW || ctx.video.videoWidth, sh = still?.srcH || ctx.video.videoHeight;
        const g = geometry(ctx,sw,sh);
        resetAcc(st,g.w,g.h);
        pushFrame(gl,st,source,sw,sh,g.crop,ctx.mirror,job.ev,job.crfTex);
        if (still) source.width = source.height = 1;
        shot = { ...g, tex: currentAccTex(gl,st), recip: [1,1,1], from: still ? 'sensor' : 'video', info: { cuadros: 1 } };
      }
      await restore(job);
      if (!shot || !valid(job)) return null;
      const protectedLight = Math.abs(job.ev) > .005;
      let hdr = { accumTex: shot.tex, recip: shot.recip }, from = shot.from;
      S.lastShot = { modo: job.vel.id, ...shot.info, dimensiones: [shot.w,shot.h], recip: shot.recip, fuente: from };
      if (controls) {
        hdr.accumTex = dream().optics(gl, shot.tex, shot.w, shot.h, controls, dreamDraw(gl, st));
        hdr.dream = true;
      } else if (S.doble) {
        if (!S.primera) {
          storeLinearIntoExp1(gl,st,shot.tex,shot.w,shot.h);
          S.primera = { recip: shot.recip, protected: protectedLight, from, stock: ctx.stock };
          S.lastShot.modo = 'doble-1';
          return null;
        }
        const scale = firstScale(st,shot.w,shot.h);
        const w = Math.max(shot.w, Math.round(st.exp1W*scale[0]));
        const h = Math.max(shot.h, Math.round(st.exp1H*scale[1]));
        hdr = blend(gl,st,shot,w,h,'live');
        shot.w = w; shot.h = h; S.lastShot.dimensiones = [w,h];
        hdr.protected = S.primera.protected;
        S.lastShot.fuentes = [S.primera.from,from]; S.lastShot.modo = 'doble';
        from = S.lastShot.fuentes.every(f => f === 'sensor') ? 'doble-sensor' : 'doble';
        S.primera = null;
      }
      hdr.protected ||= protectedLight;
      hdr.crf = lut;
      hdr.onDone = () => {
        if (!controls) freeExp1(gl);
        freeScratch(gl);
      };
      owned = true;
      return { source: ctx.video, srcW: shot.w, srcH: shot.h, from, hdr };
    } finally {
      await restore(job);
      if (!owned) freeScratch(gl);
      S.peak = Math.max(S.peak,st.peakBytes);
      S.job = null; syncBadge();
      if (controls) dream().updateGuide(null);
    }
  }
  function activoEnVisor() {
    return dreamOn() ? camFamily === 'FILM' && !flipCaptura.active()?.falsoColor : !!(S.job?.open && S.job.frames || S.primera);
  }
  function visor(gl, source, sw, sh, w, h, opts) {
    const st = gpuFor(gl), job = S.job;
    const hdr = { crf: flipCaptura.crf(), protected: !!S.primera?.protected || Math.abs(job?.ev || opts.camEv || 0) > .005 };
    if (dreamOn()) {
      activeGl = gl;
      const accumulating = job?.dream && job.open && job.frames;
      const ev = accumulating ? job.ev : opts.camEv || 0;
      let linear;
      if (accumulating) linear = currentAccTex(gl, st, 'live');
      else {
        const crf = flipFilm.uploadCrf(hdr.crf);
        uploadSrc(gl, st, source, sw, sh);
        linear = linearFrame(gl, st, 'dreamScene', w, h, opts.crop, opts.mirror, 2 ** -ev, crf, true);
      }
      hdr.protected = Math.abs(ev) > .005;
      hdr.dream = true;
      hdr.accumTex = dream().optics(gl, linear, w, h, job?.dream || dream().settings(), dreamDraw(gl, st));
      return hdr;
    }
    if (job?.open && job.frames) {
      const tex = currentAccTex(gl,st,'live'), recip = reciprocidad(job.kind,elapsed(job)/1000);
      return Object.assign(hdr,S.primera ? blend(gl,st,{tex,recip},w,h,'out') : {accumTex:tex,recip,peso:(S.doble ? DOBLE_PESO : 1) * escalaFija(job,elapsed(job))});
    }
    if (!S.primera) return null;
    const P = st.prog.previewDoble, c = opts.crop;
    const crf = flipFilm.uploadCrf(hdr.crf);
    uploadSrc(gl,st,source,sw,sh); bindQuad(gl,st); bindHalf(gl,st,'live',w,h);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,st.tex.exp1); gl.uniform1i(P.u.uExp1,0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,st.tex.src); gl.uniform1i(P.u.uSrc,1);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,crf); gl.uniform1i(P.u.uCrf,3);
    gl.uniform4f(P.u.uCrop,c[0],1-c[1]-c[3],c[2],c[3]); gl.uniform1f(P.u.uMirror,opts.mirror ? 1 : 0);
    gl.uniform1f(P.u.uGain,2 ** -(opts.camEv || 0));
    const scale = firstScale(st,w,h);
    gl.uniform2fv(P.u.uFirstScale,scale);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    return { ...hdr, accumTex: st.tex.live, recip: [1,1,1], firstLight: st.tex.exp1, firstRecip: S.primera.recip, firstScale: scale };
  }

  function clonDream(frame) {
    const { options, profile, source, srcW, srcH, targetCtx, mirror } = frame;
    const captured = options.hdr?.dream && options.hdr;
    if (!captured && (frame.path !== 'preview' || !options.own || !dreamOn() || flipCaptura.active()?.falsoColor ||
        camFamily !== 'CLON' || profile.variant !== camVariant)) return null;
    const gl = flipFilm.gl();
    if (!gl) return null;
    const st = gpuFor(gl);
    if (captured) return dream().clonSource(gl, captured.accumTex, srcW, srcH, dreamDraw(gl, st));
    const canvas = targetCtx.canvas, scale = Math.min(1, 640 / Math.max(canvas.width, canvas.height));
    const w = Math.max(2, Math.round(canvas.width * scale)), h = Math.max(2, Math.round(canvas.height * scale));
    const crop = cropCoordsForDims(srcW, srcH, w, h).map((v, i) => v / (i % 2 ? srcH : srcW));
    const hdr = visor(gl, source, srcW, srcH, w, h, { crop, mirror, camEv: flipCaptura.active()?.camEv });
    return dream().clonSource(gl, hdr.accumTex, w, h, dreamDraw(gl, st));
  }

  function cortaDream() {
    const job = S.job;
    if (!job?.dream || job.closedAt != null) return;
    job.closedAt = performance.now();
    job.wake?.();
  }

  window.flipObturador = { ...pureApi, quiereCaptura, capturarFoto, activoEnVisor, visor, prepareOpticaSrc, expose, release,
    clonDream, cortaDream, syncDream,
    onTrack, onRelease, onCamState, desactivar, setDoble, impideReposo: () => !!(S.job || S.primera), ocupado: () => !!S.job,
    syncUI, aplicar: apply, ajusteAplicado, LATENCIA_CUADROS,
    enLenta: () => dreamOn() || isPhoto() && effectiveSpeed().ms > 0 && !varios() && flipFilm.admiteHorquilla(),
    state() {
      const st = activeGl && gpuMap.get(activeGl);
      return { doble: S.doble, tienePrimera: !!S.primera, abierto: !!S.job?.open, cuadros: S.job?.frames || 0, lastShot: S.lastShot,
        memoriaGpu: { actualBytes: st?.curBytes || 0, picoBytes: Math.max(S.peak,st?.peakBytes || 0), exp1Bytes: S.primera ? st.exp1W*st.exp1H*8 : 0 } };
    }
  };
  // Al cargarse a demanda, CAPTURA puede haber registrado ya la pista y no repetir el aviso.
  if (typeof stream !== 'undefined' && stream) onTrack(stream.getVideoTracks()[0] || null);
})();
