// FLIP · AUTO 03 en la gráfica (WebGL 2): DAY y FLASH.
//
// Es el mismo revelado que el bucle de píxeles de AUTO 03 en index.html (_renderAuto03Core), paso
// por paso y con las mismas cuentas, pero hecho por la gráfica. El bucle del procesador sigue ahí
// como respaldo: sin WebGL 2, si la gráfica se pierde o si este archivo falla, AUTO 03 pinta como
// siempre. NIGHT sigue en night-vision.js (cuesta una fracción de esto y lleva estado de cuadro a
// cuadro: ganancia, obturador lento).
//
// Tres pasadas, igual que el procesador:
//   1 · revelado, a la resolución de muestreo (256 × 192 en el visor, más en la grabación): toma de
//       la cámara por vecino más cercano (como el lienzo sin suavizado), realce, lente, matriz de
//       color, curva, tinte de luces y sombras, saturación, ruido y cuánto halo deja cada punto.
//       El ruido sale de la misma función que en el procesador, con enteros de 32 bits: el grano
//       es el mismo punto por punto.
//   2 · el halo se difumina.
//   3 · ampliación al tamaño de salida y el halo encima en modo «pantalla».
// Los pasos 2 y 3 los hace el lienzo 2D en el procesador, y cada navegador los hace a su modo. Al
// arrancar se mira, una vez, cómo amplía el lienzo de este navegador, y se copia lo que hace hoy:
//   · con filtros de lienzo (Chrome): amplía con el núcleo cúbico de Mitchell (B = C = 1/3) y el
//     halo se difumina blur(px) ya ampliado. Aquí se difumina antes de ampliar, a la resolución de
//     muestreo, con una campana que da la misma anchura total.
//   · sin filtros (Safari): amplía en lineal y el halo se encoge a un tercio de «px» y se vuelve a
//     ampliar (drawBlurred en index.html); aquí, las mismas reducciones con las mismas medidas.
//
//   flipAuto03.render(fuente, anchoFuente, altoFuente, ctx2d, espejo, now, { sampleW, sampleH, outW, outH, flash, cfg })
// devuelve false si no hay gráfica (quien llama pinta con el procesador). «cfg» es el perfil de
// _getAuto03Profile(): el motor no decide nada del aspecto, solo lo ejecuta.
(function () {
  'use strict';

  // Fase 2 · lo que el aparato real hacía y el modelo de hoy no (recorte de luces por canal, color a
  // un cuarto de resolución, realce de bordes de la época y, en FLASH, el destello que alumbra lo
  // cercano y deja el fondo oscuro y cálido). APAGADA de fábrica: con false la imagen es la de hoy.
  // Solo en la gráfica: sin ella, el procesador pinta la de hoy. (flipAuto03.real la cambia en vivo
  // para la hoja de comparación; no hay mando ni aviso.)
  const APARATO = false;

  const VERT = `#version 300 es
    in vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const HEAD = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    out vec4 o;
  `;

  // Pasada 1: revelado. La fila y de la textura es la fila y de la imagen contando desde arriba.
  const DEVELOP = HEAD + `
    uniform sampler2D uSrc;
    uniform vec4 uCrop;              // recorte de la fuente: x, y, ancho, alto (en puntos de la fuente)
    uniform vec2 uSrcSize;           // medidas de la fuente que da quien llama
    uniform vec2 uSize;              // resolución de muestreo
    uniform float uMirror;
    uniform int uSeed;
    uniform vec3 uGain;              // redGain, greenGain, blueGain
    uniform vec3 uChanSat;           // redSat, greenSat, blueSat
    uniform vec4 uTone;              // shadowComp, contrast, specBoost, rolloff
    uniform vec4 uLook;              // sharpen, noise, highlightThreshold, sat
    uniform vec4 uTint;              // warmHighlights, shadowCool, blackBite, (libre)
    uniform vec2 uLens;              // centerLift, vignette
    // Fase 2 (apagada de fábrica: uReal = 0 deja el revelado de siempre, punto por punto).
    uniform int uReal;
    uniform vec2 uRealLens;          // la lente con la que se revela en la fase 2
    uniform float uNear;             // luz del destello sobre lo cercano (lineal)
    uniform vec3 uFar;               // luz que queda en el fondo: más oscura y más cálida (lineal, por canal)
    uniform sampler2D uMask;         // silueta de la persona (lo cercano), en el mismo encuadre
    uniform int uMaskOn;
    ivec2 texSize;
    vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    vec3 toSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    // Un punto de la imagen de muestreo: el punto de la fuente que cae en su centro (vecino más
    // cercano, como drawImage con imageSmoothingEnabled = false), en niveles de 0 a 255. Cuando el
    // centro cae justo en la raya entre dos puntos, el lienzo toma el de antes: por eso el 1/4096.
    vec3 sampleAt(ivec2 p) {
      p = clamp(p, ivec2(0), ivec2(uSize) - 1);
      float fx = uMirror > 0.5 ? uSize.x - float(p.x) - 0.5 : float(p.x) + 0.5;
      vec2 s = uCrop.xy + vec2(fx, float(p.y) + 0.5) * uCrop.zw / uSize;
      ivec2 t = clamp(ivec2(floor(s * vec2(texSize) / uSrcSize - 1.0 / 4096.0)), ivec2(0), texSize - 1);
      return floor(texelFetch(uSrc, t, 0).rgb * 255.0 + 0.5);
    }
    // Fase 2 · lo que llega al CCD, antes de la electrónica de la cámara:
    //   · FLASH: el destello alumbra lo cercano (la silueta, o sin ella el centro del cuadro) y el
    //     fondo se queda con la luz de la sala, más oscura y más cálida que la del destello;
    //   · el teléfono guarda las luces con un hombro suave; el CCD de entonces no: cada canal se
    //     llena por su cuenta (un cielo pasa a cian, una cara a amarillo, antes de llegar a blanco).
    //     Se deshace el hombro desde KNEE (luz lineal) y cada canal se recorta en 1.
    const float KNEE = 0.55;
    vec3 sensorAt(ivec2 p) {
      vec3 c = sampleAt(p);
      if (uReal == 0) return c;
      ivec2 q = clamp(p, ivec2(0), ivec2(uSize) - 1);
      vec2 d = (vec2(q) + 0.5) / uSize - 0.5;
      float radius = min(1.0, length(d) / 0.74);
      vec3 lin = toLin(c / 255.0);
      float near = uMaskOn == 1 ? texture(uMask, (vec2(q) + 0.5) / uSize).r : pow(1.0 - radius, 2.2);
      lin *= mix(uFar, vec3(uNear), near);
      vec3 open = KNEE - (1.0 - KNEE) * log(max(1.0 - (lin - KNEE) / (1.0 - KNEE), 1e-4));
      lin = min(mix(lin, open, step(KNEE, lin)), 1.0);
      return floor(toSrgb(lin) * 255.0 + 0.5);
    }
    // La luz entera del procesador: (r·77 + g·150 + b·29) >> 8.
    float lumOf(vec3 c) { return floor((c.r * 77.0 + c.g * 150.0 + c.b * 29.0) / 256.0); }
    // _auto03Rand, con la misma aritmética de 32 bits.
    float rnd(int x, int y, int seed) {
      uint n = ((uint(x + 1) ^ uint(seed + 11)) * 2246822519u) ^ ((uint(y + 1) ^ uint(seed + 17)) * 3266489917u);
      n = n ^ (n >> 15u);
      return float(n) / 4294967295.0;
    }
    void main() {
      texSize = textureSize(uSrc, 0);
      ivec2 p = ivec2(gl_FragCoord.xy);
      int x = p.x, y = p.y;
      vec3 c = sensorAt(p);
      float baseLum = lumOf(c) / 255.0;
      float around = lumOf(sensorAt(p + ivec2(-1, 0))) + lumOf(sensorAt(p + ivec2(1, 0))) + lumOf(sensorAt(p + ivec2(0, -1))) + lumOf(sensorAt(p + ivec2(0, 1)));
      // Realce de detalle.
      float edge = baseLum - around * 0.25 / 255.0;
      float micro = edge * 255.0 * uLook.x * (0.62 + baseLum * 0.88);
      c += micro * vec3(1.06, 0.94, 1.14);
      // Lente: punto caliente central y caída hacia las esquinas.
      vec2 d = (vec2(p) + 0.5) / uSize - 0.5;
      float radius = min(1.0, sqrt(d.x * d.x + d.y * d.y) / 0.74);
      vec2 lens = uReal == 1 ? uRealLens : uLens;
      c *= 1.0 + lens.x * pow(1.0 - radius, 2.2) - lens.y * pow(radius, 1.55);
      // Matriz de color (en este orden: el verde ya corregido entra en el azul).
      c.r = c.r * (1.018 * uGain.r) + c.b * 0.007;
      c.g = c.g * (0.988 * uGain.g) + c.b * 0.008;
      c.b = c.b * (1.032 * uGain.b) + c.g * 0.005;
      // Curva en la luz; el color la sigue.
      float sourceLum = (c.r * 77.0 + c.g * 150.0 + c.b * 29.0) / (255.0 * 256.0);
      float luma = pow(clamp(sourceLum, 0.0, 1.0), 1.0 + uTone.x);
      luma += (luma - 0.5) * uTone.y * (0.82 - abs(luma - 0.5) * 0.56);
      float hi = smoothstep(0.70, 1.0, luma);
      luma += hi * hi * uTone.z * 0.09;
      luma -= hi * uTone.w * 0.05;
      luma = clamp(luma, 0.0, 1.0);
      c *= luma / max(0.001, sourceLum);
      // Luces cálidas, sombras frías y mordida del negro.
      float shadowMask = pow(1.0 - luma, 1.15);
      c += vec3(hi * uTint.x * 18.0 - shadowMask * uTint.y * 4.8,
                hi * uTint.x * 7.0 + shadowMask * uTint.y * 1.4,
                shadowMask * uTint.y * 18.0 - hi * uTint.x * 5.2);
      float bite = uTint.z * pow(1.0 - luma, 2.15);
      c *= 1.0 - bite * vec3(0.10, 0.12, 0.16);
      // Saturación por canal; los tonos de piel, apenas contenidos.
      float satLum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
      c = satLum + (c - satLum) * uLook.w * uChanSat;
      if (c.r > c.g && c.g > c.b && c.r > 72.0 && c.g > 36.0) {
        c.r = c.r * 0.992 + satLum * 0.008;
        c.g = c.g * 1.006;
      }
      // Ruido del sensor, más fuerte en la sombra.
      float noiseAmt = uLook.y * (0.18 + (1.0 - baseLum) * 1.48);
      if (noiseAmt > 0.001) {
        float grain = (rnd(x, y, uSeed) + rnd(x + 9, y + 13, uSeed + 5)) * 0.5 - 0.5;
        float chroma = rnd(x + 17, y + 3, uSeed + 19) - 0.5;
        float lNoise = grain * noiseAmt * 34.0, cNoise = chroma * noiseAmt * 16.0;
        c += vec3(lNoise + cNoise * 0.42, lNoise * 0.92 - cNoise * 0.22, lNoise + cNoise * 0.56);
      }
      // Cuánto halo deja este punto (va en el alfa: el color del halo es el del punto).
      float maxC = max(c.r, max(c.g, c.b)) / 255.0;
      float bloomA = smoothstep(uLook.z, 1.0, maxC) * (0.38 + hi * 0.62);
      // El procesador trunca al guardar en su búfer de 8 bits.
      o = vec4(floor(clamp(c, 0.0, 255.0)) / 255.0, bloomA > 0.001 ? bloomA : 0.0);
    }`;

  // Pasada 2: difuminado separable del halo, con la luz ya multiplicada por su alfa (como la guarda
  // el lienzo). Fuera de la imagen no hay luz: el borde se apaga como con el filtro blur del lienzo.
  const BLUR = HEAD + `
    uniform sampler2D uTex;
    uniform ivec2 uDir;
    uniform int uRadius;
    uniform float uW[13];
    uniform float uPremul;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy), size = textureSize(uTex, 0);
      vec3 acc = vec3(0.0);
      for (int k = -12; k <= 12; k++) {
        if (k < -uRadius || k > uRadius) continue;
        ivec2 q = p + uDir * k;
        if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
        vec4 t = texelFetch(uTex, q, 0);
        acc += uW[k < 0 ? -k : k] * (uPremul > 0.5 ? t.rgb * t.a : t.rgb);
      }
      o = vec4(acc, 1.0);
    }`;

  // Reducción del halo como la hace drawImage con suavizado: lineal entre los cuatro puntos que
  // rodean el centro de cada punto de destino (en la primera, la luz se multiplica por su alfa).
  const SHRINK = HEAD + `
    uniform sampler2D uTex;
    uniform float uPremul;
    uniform vec2 uOut;               // medidas de destino
    vec3 at(ivec2 q, ivec2 top) { vec4 t = texelFetch(uTex, clamp(q, ivec2(0), top), 0); return uPremul > 0.5 ? t.rgb * t.a : t.rgb; }
    void main() {
      ivec2 size = textureSize(uTex, 0), top = size - 1;
      vec2 t = gl_FragCoord.xy * vec2(size) / uOut - 0.5;
      ivec2 i = ivec2(floor(t));
      vec2 f = t - floor(t);
      o = vec4(mix(mix(at(i, top), at(i + ivec2(1, 0), top), f.x), mix(at(i + ivec2(0, 1), top), at(i + ivec2(1, 1), top), f.x), f.y), 1.0);
    }`;

  // Fase 2 · la cadena de grabación de la cámara, sobre la imagen revelada (el alfa, el halo, pasa
  // tal cual):
  //   · la cinta digital de consumo guardaba el color con un cuarto de la resolución horizontal de
  //     la luz (4:1:1: una muestra de color por cada cuatro de luz, en 720 de ancho). El color de
  //     cada bloque es su media, y entre bloques se rehace en lineal, como al reproducir;
  //   · el procesado de la época realzaba los bordes (corrección de apertura): sobre la luz, más en
  //     horizontal que en vertical, sin tocar las diferencias pequeñas (el ruido) y con el sobretiro
  //     acotado.
  const VIDEO = HEAD + `
    uniform sampler2D uTex;
    uniform float uCell;             // ancho de un bloque de color, en puntos de muestreo
    uniform vec2 uPeak;              // realce horizontal y vertical
    vec3 toYcc(vec3 c) { float y = dot(c, vec3(0.299, 0.587, 0.114)); return vec3(y, (c.b - y) * 0.564, (c.r - y) * 0.713); }
    vec3 toRgb(vec3 q) { float r = q.x + q.z / 0.713, b = q.x + q.y / 0.564; return vec3(r, (q.x - 0.299 * r - 0.114 * b) / 0.587, b); }
    ivec2 top;
    vec4 at(ivec2 q) { return texelFetch(uTex, clamp(q, ivec2(0), top), 0); }
    // Color (Cb, Cr) en una posición horizontal continua, entre centros de punto.
    vec2 chromaAt(float x, int y) {
      float t = x - 0.5, i = floor(t);
      return mix(toYcc(at(ivec2(int(i), y)).rgb).yz, toYcc(at(ivec2(int(i) + 1, y)).rgb).yz, t - i);
    }
    vec2 block(float b, int y) {
      vec2 s = vec2(0.0);
      for (int k = 0; k < 4; k++) s += chromaAt((b + (float(k) + 0.5) / 4.0) * uCell, y);
      return s * 0.25;
    }
    float lumaAt(ivec2 q) { return dot(at(q).rgb, vec3(0.299, 0.587, 0.114)); }
    float cored(float v) { return sign(v) * max(abs(v) - 2.0 / 255.0, 0.0); }
    void main() {
      top = textureSize(uTex, 0) - 1;
      ivec2 p = ivec2(gl_FragCoord.xy);
      vec4 here = at(p);
      vec3 q = toYcc(here.rgb);
      float u = (float(p.x) + 0.5) / uCell - 0.5, b0 = floor(u);
      q.yz = mix(block(b0, p.y), block(b0 + 1.0, p.y), u - b0);
      float h = q.x - 0.5 * (lumaAt(p + ivec2(-1, 0)) + lumaAt(p + ivec2(1, 0)));
      float v = q.x - 0.5 * (lumaAt(p + ivec2(0, -1)) + lumaAt(p + ivec2(0, 1)));
      q.x += clamp(uPeak.x * cored(h) + uPeak.y * cored(v), -0.18, 0.18);
      o = vec4(clamp(toRgb(q), 0.0, 1.0), here.a);
    }`;

  // Pasada 3: ampliación (cúbica de Mitchell o lineal, la que use el lienzo) y halo en modo
  // «pantalla»: base + alfa · halo · (1 − base).
  const FINAL = HEAD + `
    uniform sampler2D uImg;
    uniform sampler2D uG1;
    uniform sampler2D uG2;
    uniform vec2 uOut;
    uniform vec2 uA;                 // fuerza de cada halo (globalAlpha del procesador)
    uniform int uTwo;                // FLASH lleva un segundo halo, más ancho
    uniform int uCubic;
    float near(float x) { return ((7.0 * x - 12.0) * x * x + 16.0 / 3.0) / 6.0; }
    float far(float x) { return (((-7.0 / 3.0 * x + 12.0) * x - 20.0) * x + 32.0 / 3.0) / 6.0; }
    vec4 weights(float f) { return uCubic == 1 ? vec4(far(1.0 + f), near(f), near(1.0 - f), far(2.0 - f)) : vec4(0.0, 1.0 - f, f, 0.0); }
    void main() {
      vec2 q = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
      ivec2 size = textureSize(uImg, 0);
      vec2 t = q * vec2(size) / uOut - 0.5;
      vec2 i0 = floor(t), f = t - i0;
      vec4 wx = weights(f.x), wy = weights(f.y);
      ivec2 base = ivec2(i0) - 1, top = size - 1;
      vec3 acc = vec3(0.0);
      for (int j = 0; j < 4; j++) {
        if (wy[j] == 0.0) continue;
        int yy = clamp(base.y + j, 0, top.y);
        vec3 row = wx.y * texelFetch(uImg, ivec2(clamp(base.x + 1, 0, top.x), yy), 0).rgb
                 + wx.z * texelFetch(uImg, ivec2(clamp(base.x + 2, 0, top.x), yy), 0).rgb;
        if (uCubic == 1) row += wx.x * texelFetch(uImg, ivec2(clamp(base.x, 0, top.x), yy), 0).rgb
                              + wx.w * texelFetch(uImg, ivec2(clamp(base.x + 3, 0, top.x), yy), 0).rgb;
        acc += wy[j] * row;
      }
      // Cada paso queda en 8 bits, como en el lienzo.
      vec3 c = floor(clamp(acc, 0.0, 1.0) * 255.0 + 0.5) / 255.0;
      vec2 uv = q / uOut;
      c = floor((c + uA.x * texture(uG1, uv).rgb * (1.0 - c)) * 255.0 + 0.5) / 255.0;
      if (uTwo == 1) c = c + uA.y * texture(uG2, uv).rgb * (1.0 - c);
      o = vec4(c, 1.0);
    }`;

  let canvas = null, gl = null, failed = false, lost = 0, lostAt = -1e9, res = null, used = 0, idle = 0, frames = 0;
  const last = { w: 0, h: 0, sampleW: 0, sampleH: 0, flash: false };

  function program(frag, name) {
    const make = (type, text) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('AUTO 03 (' + name + '): ' + gl.getShaderInfoLog(shader));
      return shader;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('AUTO 03 (' + name + '): ' + gl.getProgramInfoLog(prog));
    const u = {}, count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const n = gl.getActiveUniform(prog, i).name.replace(/\[0\]$/, ''); u[n] = gl.getUniformLocation(prog, n); }
    return { prog, u };
  }
  function texture(filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  function init() {
    if (gl && gl.isContextLost()) { lost++; lostAt = performance.now(); drop(); }
    if (gl) return true;
    // Si el sistema retira la gráfica (pasa al volver de segundo plano), los cuadros los pinta el
    // procesador; pasado un segundo se rehace.
    if (failed || performance.now() - lostAt < 1000) return false;
    try {
      const mine = canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('AUTO 03: sin WebGL 2');
      // (el aviso llega después: si para entonces ya hay otra gráfica, no se toca)
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (canvas === mine) { lost++; lostAt = performance.now(); drop(); } });
      res = {
        develop: program(DEVELOP, 'revelado'), blur: program(BLUR, 'halo'), shrink: program(SHRINK, 'reducción'), final: program(FINAL, 'salida'),
        video: program(VIDEO, 'grabación'),
        src: texture(gl.NEAREST), mask: texture(gl.LINEAR), maskSeq: -1, sets: new Map(), pool: new Map(),
        max: Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)),
      };
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.bindTexture(gl.TEXTURE_2D, res.mask);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
      // Sin uso durante seis segundos, la gráfica se suelta (el sistema limita cuántas hay a la vez).
      idle = setInterval(() => { if (performance.now() - used > 6000) release(); }, 2500);
      return true;
    } catch (error) {
      console.warn(error && error.message || error);
      failed = true; drop();
      return false;
    }
  }
  function drop() {
    if (idle) { clearInterval(idle); idle = 0; }
    gl = null; canvas = null; res = null;
  }

  // Texturas de una resolución de muestreo (visor y grabación se turnan: se guardan las dos).
  function setFor(w, h) {
    const key = w + 'x' + h;
    let set = res.sets.get(key);
    if (set) return set;
    if (res.sets.size >= 4) {
      const [oldKey, old] = res.sets.entries().next().value;
      for (const t of [old.img, old.tmp, old.g1, old.g2, old.rec]) gl.deleteTexture(t);
      for (const f of [old.fImg, old.fTmp, old.fG1, old.fG2, old.fRec]) gl.deleteFramebuffer(f);
      res.sets.delete(oldKey);
    }
    const target = filter => {
      const tex = texture(filter);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return [tex, fbo];
    };
    const [img, fImg] = target(gl.NEAREST), [tmp, fTmp] = target(gl.NEAREST), [g1, fG1] = target(gl.LINEAR), [g2, fG2] = target(gl.LINEAR);
    const [rec, fRec] = target(gl.NEAREST);     // (fase 2: la imagen tras la cadena de grabación)
    set = { img, fImg, tmp, fTmp, g1, fG1, g2, fG2, rec, fRec };
    res.sets.set(key, set);
    return set;
  }

  // Pesos de una campana discreta de varianza «v» (en puntos de muestreo²), de 0 al radio.
  const kernels = new Map();
  function kernel(v) {
    const key = v.toFixed(4);
    let k = kernels.get(key);
    if (k) return k;
    const w = new Float32Array(13);
    let radius = 0;
    if (v <= 0.0005) w[0] = 1;
    else if (v < 0.12) { w[0] = 1 - v; w[1] = v / 2; radius = 1; }      // tres tomas: varianza exacta
    else {
      // Campana muestreada cuya varianza discreta sea la pedida (se ajusta su anchura).
      const make = s => { const r = Math.min(12, Math.ceil(3 * s)), q = []; let sum = 0; for (let i = 0; i <= r; i++) { q[i] = Math.exp(-i * i / (2 * s * s)); sum += i ? 2 * q[i] : q[i]; } return q.map(x => x / sum); };
      const varOf = q => q.reduce((a, x, i) => a + 2 * i * i * x, 0);
      let lo = 0.2, hi = Math.sqrt(v) + 1;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (varOf(make(mid)) < v) lo = mid; else hi = mid; }
      const q = make((lo + hi) / 2);
      radius = q.length - 1;
      q.forEach((x, i) => { w[i] = x; });
    }
    k = { w, radius };
    if (kernels.size > 64) kernels.clear();
    kernels.set(key, k);
    return k;
  }
  // Cómo amplía y difumina el lienzo 2D de este navegador, que es lo que hace hoy el procesador:
  // se amplía una raya blanca sobre gris y se ve si la respuesta es la cúbica de Mitchell (con su
  // pequeño lóbulo negativo) o la lineal. Una sola vez. (La prueba amplía los dos ejes, como el
  // revelado: Chrome deja la cúbica en lineal si solo se amplía uno.)
  const mitchell = x => { x = Math.abs(x); return x < 1 ? ((7 * x - 12) * x * x + 16 / 3) / 6 : x < 2 ? (((-7 / 3 * x + 12) * x - 20) * x + 32 / 3) / 6 : 0; };
  let look = null;
  function canvasLook() {
    if (look) return look;
    let cubic = true;
    try {
      const a = document.createElement('canvas');
      a.width = 8; a.height = 8;
      const pen = a.getContext('2d'), dot = pen.createImageData(8, 8);
      for (let p = 0; p < 64; p++) { const v = p % 8 === 4 ? 255 : 64; dot.data[p * 4] = dot.data[p * 4 + 1] = dot.data[p * 4 + 2] = v; dot.data[p * 4 + 3] = 255; }
      pen.putImageData(dot, 0, 0);
      const b = document.createElement('canvas');
      b.width = 32; b.height = 32;
      const big = b.getContext('2d');
      big.imageSmoothingEnabled = true; big.imageSmoothingQuality = 'high';
      big.drawImage(a, 0, 0, 32, 32);
      const d = big.getImageData(0, 16, 32, 1).data;
      let eCubic = 0, eLinear = 0;
      for (let i = 6; i < 26; i++) {
        const t = (i + 0.5) / 4 - 0.5 - 4, v = (d[i * 4] - 64) / 191;
        eCubic += (v - mitchell(t)) ** 2; eLinear += (v - Math.max(0, 1 - Math.abs(t))) ** 2;
      }
      cubic = eCubic <= eLinear;
      a.width = a.height = b.width = b.height = 0;
    } catch (_) {}
    return (look = { cubic });
  }
  // Si el lienzo tiene filtros se pregunta en cada cuadro, a la misma función que usa drawBlurred.
  const hasFilters = () => typeof canvasHasFilters === 'function' ? canvasHasFilters() : 'filter' in CanvasRenderingContext2D.prototype;

  // Con filtros: el procesador amplía el halo (cúbica, varianza 1/9 de punto de muestreo; lineal,
  // 1/6) y luego lo difumina «px» puntos de salida; aquí se amplía en lineal: la diferencia sale del
  // difuminado previo.
  function blurVar(px, sample, out, cubic) { const s = px * sample / out; return Math.max(0, s * s + (cubic ? 1 / 9 : 1 / 6) - 1 / 6); }
  function blur(set, base, out, px, sampleW, sampleH, outW, outH, cubic) {
    const b = res.blur, u = b.u;
    gl.useProgram(b.prog);
    gl.uniform1i(u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    // horizontal: del revelado (luz por alfa) al intermedio
    let k = kernel(blurVar(px, sampleW, outW, cubic));
    gl.bindFramebuffer(gl.FRAMEBUFFER, set.fTmp);
    gl.viewport(0, 0, sampleW, sampleH);
    gl.bindTexture(gl.TEXTURE_2D, base);
    gl.uniform2i(u.uDir, 1, 0); gl.uniform1i(u.uRadius, k.radius); gl.uniform1fv(u.uW, k.w); gl.uniform1f(u.uPremul, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // vertical: del intermedio al halo
    k = kernel(blurVar(px, sampleH, outH, cubic));
    gl.bindFramebuffer(gl.FRAMEBUFFER, out === 1 ? set.fG1 : set.fG2);
    gl.bindTexture(gl.TEXTURE_2D, set.tmp);
    gl.uniform2i(u.uDir, 0, 1); gl.uniform1i(u.uRadius, k.radius); gl.uniform1fv(u.uW, k.w); gl.uniform1f(u.uPremul, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return out === 1 ? set.g1 : set.g2;
  }
  // Sin filtros: las medidas de drawBlurred (index.html). El halo se reduce a un tercio de «px» por
  // mitades y se vuelve a ampliar en lineal al dibujarlo.
  function shrinkSteps(px, fromW, fromH, outW, outH) {
    const k = Math.max(2, px * 3), w = Math.max(2, Math.round(outW / k)), h = Math.max(2, Math.round(outH / k)), steps = [];
    let cw = fromW, ch = fromH;
    while (cw > w * 2 || ch > h * 2) { const nw = Math.max(w, Math.ceil(cw / 2)), nh = Math.max(h, Math.ceil(ch / 2)); steps.push([nw, nh]); cw = nw; ch = nh; }
    if (cw !== w || ch !== h || !steps.length) steps.push([w, h]);
    return steps;
  }
  function pooled(halo, w, h) {
    const key = halo + ':' + w + 'x' + h;
    let t = res.pool.get(key);
    if (!t) {
      // (lleno: se sueltan las que no se usaron en este cuadro)
      if (res.pool.size >= 24) for (const [k, old] of res.pool) if (old.at !== frames) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fbo); res.pool.delete(k); }
      const tex = texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      res.pool.set(key, t = { tex, fbo });
    }
    t.at = frames;           // («frames» aún cuenta los cuadros anteriores: identifica este)
    return t;
  }
  function shrink(base, halo, px, sampleW, sampleH, outW, outH) {
    const s = res.shrink, u = s.u;
    gl.useProgram(s.prog);
    gl.uniform1i(u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    let from = base, premul = 1;
    for (const [w, h] of shrinkSteps(px, sampleW, sampleH, outW, outH)) {
      const to = pooled(halo, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
      gl.viewport(0, 0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, from);
      gl.uniform1f(u.uPremul, premul); gl.uniform2f(u.uOut, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      from = to.tex; premul = 0;
    }
    return from;
  }

  // Fase 2 · la luz del destello. Tres casos:
  //   · el teléfono encendió su luz de verdad: esa luz ya cae más en lo cercano y deja el fondo con
  //     la de la sala; no se pinta otro foco encima (solo la caída de un haz frontal en los bordes);
  //   · hay silueta de la persona (el detector que comparten MATRIZ, BRASA y las demás; se le ofrece
  //     el mismo encuadre que se revela): ella recibe el destello, medio diafragma más, y el fondo
  //     queda un diafragma y un tercio abajo y cálido (la sala con focos, que el balance para el
  //     destello deja en naranja); sin foco pintado, con la caída del haz;
  //   · sin silueta: el foco pintado de hoy hace de «lo cercano» y lo de fuera se oscurece y se
  //     entibia.
  // DAY no cambia la luz.
  const person = { bytes: null, seq: -1 };
  function torchOn() {
    try { const track = typeof vid !== 'undefined' && vid.srcObject && vid.srcObject.getVideoTracks()[0]; return !!(track && track.getSettings && track.getSettings().torch); }
    catch (_) { return false; }
  }
  function personMask(source, sx, sy, sw, sh, mirror) {
    if (typeof flipSilhouette === 'undefined') return false;
    flipSilhouette.start();
    flipSilhouette.push(source, sx, sy, sw, sh, mirror);
    const m = flipSilhouette.latest(1200);
    if (!m) return false;
    if (m.seq !== person.seq || res.maskSeq !== m.seq) {
      person.seq = res.maskSeq = m.seq;
      const n = m.width * m.height;
      if (!person.bytes || person.bytes.length !== n) person.bytes = new Uint8Array(n);
      for (let i = 0; i < n; i++) person.bytes[i] = Math.max(0, Math.min(255, m.data[i] * 255));
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, res.mask);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, m.width, m.height, 0, gl.RED, gl.UNSIGNED_BYTE, person.bytes);
      gl.activeTexture(gl.TEXTURE0);
    }
    return true;
  }
  const WARM = [1.10, 1.0, 0.80];
  function flashLight(flash, cfg, source, sx, sy, sw, sh, mirror) {
    const same = { near: 1, far: [1, 1, 1], lens: [cfg.centerLift, cfg.vignette], mask: false, torch: false };
    if (!flash) return same;
    if (torchOn()) return { ...same, lens: [0, 0.18], torch: true };
    if (personMask(source, sx, sy, sw, sh, mirror)) return { near: 1.45, far: WARM.map(v => v * 0.38), lens: [0, 0.18], mask: true, torch: false };
    return { near: 1, far: WARM.map(v => v * 0.62), lens: [cfg.centerLift, cfg.vignette], mask: false, torch: false };
  }

  function render(source, srcW, srcH, ctx, mirror, now, opts) {
    if (api.off) return false;
    const o = opts || {}, cfg = o.cfg;
    const sampleW = Math.max(32, o.sampleW | 0), sampleH = Math.max(32, o.sampleH | 0);
    const w = Math.max(1, Math.round(o.outW || ctx.canvas.width)), h = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    if (!cfg || !srcW || !srcH || !init()) return false;
    if (w > res.max || h > res.max) return false;
    used = performance.now();
    try {
      // El lienzo de la gráfica solo crece: visor y grabación se turnan sin rehacerlo.
      if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
      if (gl.drawingBufferWidth < canvas.width || gl.drawingBufferHeight < canvas.height) return false;   // (el navegador no dio tanto lienzo)
      const set = setFor(sampleW, sampleH), flash = !!o.flash;
      // 0 · la cámara a la gráfica
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, res.src);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      // 1 · revelado
      const [sx, sy, sw, sh] = cropCoordsForDims(srcW, srcH, sampleW, sampleH);
      const d = res.develop, u = d.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, set.fImg);
      gl.viewport(0, 0, sampleW, sampleH);
      gl.useProgram(d.prog);
      gl.uniform1i(u.uSrc, 0);
      gl.uniform4f(u.uCrop, sx, sy, sw, sh);
      gl.uniform2f(u.uSrcSize, srcW, srcH);
      gl.uniform2f(u.uSize, sampleW, sampleH);
      gl.uniform1f(u.uMirror, mirror ? 1 : 0);
      gl.uniform1i(u.uSeed, ((now / 33) | 0) + (flash ? 37 : 11));
      gl.uniform3f(u.uGain, cfg.redGain, cfg.greenGain, cfg.blueGain);
      gl.uniform3f(u.uChanSat, cfg.redSat, cfg.greenSat, cfg.blueSat);
      gl.uniform4f(u.uTone, cfg.shadowComp, cfg.contrast, cfg.specBoost, cfg.rolloff);
      gl.uniform4f(u.uLook, cfg.sharpen, cfg.noise, cfg.highlightThreshold, cfg.sat);
      gl.uniform4f(u.uTint, cfg.warmHighlights, cfg.shadowCool, cfg.blackBite, 0);
      gl.uniform2f(u.uLens, cfg.centerLift, cfg.vignette);
      const real = !!api.real, light = real ? flashLight(flash, cfg, source, sx, sy, sw, sh, mirror) : null;
      gl.uniform1i(u.uReal, real ? 1 : 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, res.mask); gl.uniform1i(u.uMask, 1); gl.activeTexture(gl.TEXTURE0);
      if (real) {
        gl.uniform2f(u.uRealLens, light.lens[0], light.lens[1]);
        gl.uniform1f(u.uNear, light.near);
        gl.uniform3fv(u.uFar, light.far);
        gl.uniform1i(u.uMaskOn, light.mask ? 1 : 0);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 1b · (fase 2) la cadena de grabación: color 4:1:1 y realce de bordes
      let base = set.img;
      if (real) {
        const v = res.video;
        gl.bindFramebuffer(gl.FRAMEBUFFER, set.fRec);
        gl.useProgram(v.prog);
        gl.bindTexture(gl.TEXTURE_2D, set.img);
        gl.uniform1i(v.u.uTex, 0);
        gl.uniform1f(v.u.uCell, Math.max(1, sampleW / 180));
        gl.uniform2f(v.u.uPeak, 0.42, 0.2);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        base = set.rec;
      }
      last.light = light && { near: light.near, far: light.far, lens: light.lens, mask: light.mask, torch: light.torch };
      // 2 · halo (FLASH: uno más ancho encima), como lo difumina el lienzo de este navegador
      const { cubic } = canvasLook(), filters = hasFilters();
      const halo = (n, px) => filters ? blur(set, base, n, px, sampleW, sampleH, w, h, cubic) : shrink(base, n, px, sampleW, sampleH, w, h);
      const g1 = halo(1, flash ? 2.4 : 1.6), g2 = flash ? halo(2, 4.2) : g1;
      // 3 · salida, en la esquina inferior izquierda del lienzo
      const f = res.final, fu = f.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.useProgram(f.prog);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, base); gl.uniform1i(fu.uImg, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, g1); gl.uniform1i(fu.uG1, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, g2); gl.uniform1i(fu.uG2, 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(fu.uOut, w, h);
      gl.uniform2f(fu.uA, 0.09 + cfg.bloom * 0.85, 0.04 + cfg.bloom * 0.35);
      gl.uniform1i(fu.uTwo, flash ? 1 : 0);
      gl.uniform1i(fu.uCubic, cubic ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
      ctx.restore();
    } catch (error) {
      // Una fuente que aún no tiene imagen, o la gráfica que se fue a media pasada: pinta el procesador.
      return false;
    }
    frames++;
    last.w = w; last.h = h; last.sampleW = sampleW; last.sampleH = sampleH; last.flash = !!o.flash; last.filters = hasFilters();
    return true;
  }

  // Soltar la gráfica cuando la cámara deja de usarse.
  function release() {
    if (!gl) return;
    const ext = gl.getExtension('WEBGL_lose_context'), old = canvas;
    drop();
    try { if (ext) ext.loseContext(); } catch (_) {}
    if (old) { old.width = 1; old.height = 1; }
  }

  const api = {
    render, release,
    // off: fuerza el procesador (pruebas y comparación).
    off: false,
    // real: la fase 2 (ver APARATO).
    real: APARATO,
    // Pruebas: la gráfica se pierde como cuando el sistema la retira.
    lose() { const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); return !!ext; },
    state: () => ({ ready: !!gl, failed, lost, frames, canvas: canvas ? [canvas.width, canvas.height] : null, look, ...last }),
  };
  window.flipAuto03 = api;
})();
