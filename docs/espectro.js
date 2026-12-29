// FLIP · ESPECTRO: el colorizador de video de antes, sobre la cámara.
//
// Lo claro de la imagen se vuelve curvas de nivel gordas de arcoíris completo sobre negro total: la
// luz decide el matiz y lo recorre varias veces (2,5 vueltas de fábrica), en escalones; lo que no
// pasa la clave de luz queda negro. Y ese color no se pinta: se manda por una señal de video
// compuesto, como salía del colorizador hacia la cinta y la tele, y lo que se ve es lo que la tele
// saca de esa señal.
//   · LÍNEAS   la imagen va en líneas de barrido gordas (un 1/84 del lado corto: 16 px en una
//              imagen de 1344), cada una con su color, y la luz en líneas finas (un tercio).
//   · CROMA    el colorizador decide el matiz en lóbulos de un 1/40 del lado corto (34 px en 1344):
//              cada lóbulo cae en un escalón de la paleta.
//   · LA SEÑAL cada línea gorda es una línea de video: la luz más el color montado en una
//              subportadora (un 1/168 del lado corto: 8 px en 1344, muestreada a cuatro por ciclo),
//              cuya fase se invierte de una línea a la siguiente y de un cuadro al siguiente. La tele
//              la separa como las de antes, sin peine: una trampa a la frecuencia de la subportadora
//              para la luz y un pasabanda para el color, que luego se demodula en sus dos ejes con
//              anchos de banda distintos (el naranja–cian, ancho; el verde–morado, angosto, casi tres
//              veces más lento), con filtros que solo miran hacia atrás, como los analógicos. De ahí
//              salen solos:
//                – el arcoíris sobre rayas finas: la luz que cae cerca de la subportadora se lee como
//                  color (y cambia de signo línea a línea y cuadro a cuadro);
//                – los puntos que caminan: la trampa no alcanza a quitar la subportadora donde el
//                  color cambia de golpe, y esos puntos se invierten en cada línea y en cada cuadro
//                  (en el color plano queda un rastro tenue: las rayitas finas);
//                – el sobreimpulso hacia la derecha en cada escalón de luz, y el color corrido a la
//                  derecha del borde (llega más tarde que la luz).
//              La señal va en gamma, como la de verdad: el colorizador y la tele trabajan con la
//              tensión de video, no con luz lineal.
//   · CORRIMIENTO  cada línea se corre un poco en horizontal, y las luces se arrastran a la derecha.
// Para que cualquier escena use el círculo de color entero, la luz se NORMALIZA dentro de lo que
// pasa la clave (percentiles del cuadro, seguidos en el tiempo) y se le suma su propio detalle de
// baja frecuencia: una cara o una pared casi planas también dan varias bandas. Todas las medidas van
// en fracciones del lado corto, y la señal tiene siempre las mismas muestras por línea: la foto
// (también la toma del sensor, de hasta 4096 de lado) sale como el visor.
//
//   renderEspectro(fuente, anchoFuente, altoFuente, ctx2d, espejo, variante, opciones) → false sin gráfica
//   variante: 'STD'
//   opciones (de 0 a 1): vueltas (0,5 → 2,5 vueltas de arcoíris), clave (0,3: la luz por debajo, a
//     negro), croma (0,6: ancho del lóbulo y lo que deja pasar la trampa de la subportadora), ciclo
//     (0,3: lo que gira el arcoíris por segundo); now, path, outW, outH, audio: { bass, mid, treble, beat }.
//   Sonido: los graves aceleran el giro (las curvas corren por la superficie), los medios suben las
//     vueltas, los agudos ensanchan el croma y el golpe abre la clave un instante.
(function () {
  'use strict';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const FABRICA = { vueltas: 0.5, clave: 0.3, croma: 0.6, ciclo: 0.3 };
  const PASOS = 14;                 // escalones de matiz por vuelta
  // El arcoíris en sus escalones, limpio y saturado: rojos, naranjas, amarillos y verdes tan vivos
  // como el cian y el morado (en la referencia, la compresión los lava; el colorizador no).
  const PALETA = ['#F2352E', '#FF7A1A', '#F5D21A', '#A8F01C', '#34F02A', '#1CF08A', '#1CF0D8', '#26D0F5', '#3AA6F5', '#4A68F2', '#7A4AF2', '#B44AF2', '#E44AD8', '#F2468E'];
  // Las medidas de la referencia, en fracciones del lado corto (la referencia mide 1344 de ancho).
  const LINEA = 16 / 1344, LOBULO = 34 / 1344, SUBP = 8 / 1344;

  // ── La tele: los filtros de la señal, en muestras (cuatro por ciclo de subportadora) ──────────
  // Ventana de cada muestra decodificada: de 20 muestras atrás a 3 adelante.
  const W0 = 20, WN = 24, off = i => i - W0;
  const trap5 = o => [1, 2, 2, 2, 1][o + 2] / 8 || 0;            // la trampa corta: cero justo en la subportadora y en su doble
  function filters() {
    const L = new Float64Array(WN), B = new Float64Array(WN), GI = new Float64Array(WN), GQ = new Float64Array(WN);
    // pasabanda causal a la subportadora (10 muestras hacia atrás, ventana de Hann), sin continua y con
    // ganancia 1 en la subportadora: lo que la trampa larga quita; donde el color cambia de golpe tarda
    // en seguirlo, y ahí la luz se queda con los puntos
    for (let i = 0; i < WN; i++) { const t = -off(i); if (t >= 0 && t < 10) B[i] = (0.5 - 0.5 * Math.cos(2 * Math.PI * (t + 1) / 11)) * Math.cos(Math.PI / 2 * off(i)); }
    let dc = 0, gain = 0;
    for (let i = 0; i < WN; i++) if (-off(i) >= 0 && -off(i) < 10) dc += B[i] / 10;
    for (let i = 0; i < WN; i++) if (-off(i) >= 0 && -off(i) < 10) B[i] -= dc;
    for (let i = 0; i < WN; i++) gain += B[i] * Math.cos(Math.PI / 2 * off(i));
    for (let i = 0; i < WN; i++) B[i] /= gain;
    // luz: la trampa corta, y un pico que la realza contra su propio retraso de 3 muestras (el
    // sobreimpulso, solo hacia la derecha)
    for (let i = 0; i < WN; i++) L[i] = trap5(off(i)) + 0.15 * (trap5(off(i)) - trap5(off(i) + 3));
    // color: filtros que solo miran hacia atrás (subida rápida, cola lenta), de dos en dos muestras
    // para que cada par lleve una de cada eje. Naranja–cian: 8 muestras, retrasado 5 para llegar a la
    // vez que el verde–morado: 19 muestras.
    const shape = (G, len, tau, alpha, shift) => {
      const g = new Float64Array(WN); let s = 0;
      for (let i = 0; i < WN; i++) { const t = shift - off(i); if (t >= 0 && t < len) { g[i] = Math.pow(t + 1, alpha) * Math.exp(-(t + 1) / tau); s += g[i]; } }
      for (let i = 0; i < WN; i++) G[i] = 0.5 * g[i] / s + (i > 0 ? 0.5 * g[i - 1] / s : 0);
    };
    shape(GI, 8, 1.6, 1, -5);
    shape(GQ, 19, 3.5, 1.2, 0);
    return { L, B, GI, GQ };
  }
  const F = filters();
  const lit = x => (Math.abs(x) < 5e-6 ? 0 : x).toFixed(6);
  const sum = (w, of, from = 0, to = WN) => { const t = []; for (let i = from; i < to; i++) { const v = of(i); if (Math.abs(w[i]) > 5e-6) t.push(lit(w[i]) + ' * ' + v); } return t.join(' + ') || '0.0'; };

  const VERT = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  // Convención de las texturas intermedias: v = 0 es la línea de ARRIBA (así escribe una pasada a
  // textura con vUv y así llega la fuente sin voltear).
  const HEAD = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
  // 1 · Las líneas finas: una fila por línea de luz y una columna por muestra de la señal, con la luz
  //     media de lo que cubre (más lecturas cuanto más grande es la fuente: la toma del sensor no se
  //     salta su detalle fino, que la señal convertiría en color).
  const LINES = HEAD + `
uniform sampler2D uSrc; uniform vec4 uCrop; uniform vec2 uStep; uniform vec2 uTaps;
vec3 S(vec2 uv) { return texture2D(uSrc, uCrop.xy + clamp(uv, 0.0, 1.0) * uCrop.zw).rgb; }
void main() {
  float l = 0.0;
  for (int j = 0; j < 12; j++) {
    if (float(j) >= uTaps.y) break;
    for (int i = 0; i < 8; i++) {
      if (float(i) >= uTaps.x) break;
      l += luma(S(vUv + vec2(((float(i) + 0.5) / uTaps.x - 0.5) * uStep.x, ((float(j) + 0.5) / uTaps.y - 0.5) * uStep.y)));
    }
  }
  gl_FragColor = vec4(vec3(l / (uTaps.x * uTaps.y)), 1.0);
}`;
  // 2 · La luz de baja frecuencia (para el detalle propio): reducir con filtro, dos veces.
  const DOWN = HEAD + `
uniform sampler2D uTex; uniform vec2 uStep;
void main() {
  float l = texture2D(uTex, vUv + uStep * vec2(-0.25, -0.25)).r + texture2D(uTex, vUv + uStep * vec2(0.25, -0.25)).r
          + texture2D(uTex, vUv + uStep * vec2(-0.25, 0.25)).r + texture2D(uTex, vUv + uStep * vec2(0.25, 0.25)).r;
  gl_FragColor = vec4(vec3(l * 0.25), 1.0);
}`;
  // 3 · El croma, en lóbulos: la luz media del lóbulo, normalizada dentro de lo que pasa la clave,
  //     con su detalle de baja frecuencia sumado → matiz = vueltas × luz + giro, en escalones. Se
  //     guarda como vector de color (coseno, seno) para que el filtro lo estire entre lóbulos.
  const CHROMA = HEAD + `
uniform sampler2D uLines; uniform sampler2D uLow;
uniform float uTaps, uKey, uLo, uHi, uDetail, uTurns, uPhase, uNoise, uSeed, uTexture; uniform vec2 uSize;
void main() {
  float l = 0.0;
  for (int i = 0; i < 8; i++) l += texture2D(uLines, vec2(vUv.x + (float(i) - 3.5) * uTaps, vUv.y)).r;
  l *= 0.125;
  float low = texture2D(uLow, vUv).r;
  float n = (l - uLo) / max(uHi - uLo, 0.04) + uDetail * (l - low) / max(uHi - uLo, 0.04);
  // textura propia de la luz (fija, más fina que el lóbulo) y ruido de cinta por lóbulo: las
  // fronteras entre escalones salen dentadas, con ladrillos de uno y otro lado
  vec2 tp = vUv * uSize * vec2(2.0, 1.0), ti = floor(tp), tf = fract(tp);
  float vn = mix(mix(hash12(ti), hash12(ti + vec2(1.0, 0.0)), tf.x), mix(hash12(ti + vec2(0.0, 1.0)), hash12(ti + vec2(1.0, 1.0)), tf.x), tf.y);
  n += uTexture * (vn - 0.5);
  n += uNoise * (hash12(floor(vUv * uSize) + uSeed) - 0.5);
  float h = fract(n * uTurns + uPhase);
  h = floor(h * ${PASOS}.0 + 0.5) / ${PASOS}.0;
  float a = 6.2831853 * h;
  float on = smoothstep(uKey - 0.02, uKey + 0.02, l);
  gl_FragColor = vec4(0.5 + 0.5 * on * cos(a), 0.5 + 0.5 * on * sin(a), on, 1.0);
}`;
  // 4 · El colorizador y la señal: en cada muestra de cada línea gorda, el color que saca el
  //     colorizador (la paleta del lóbulo, apagada bajo la clave de su línea fina del medio; las luces
  //     se arrastran a la derecha)
  //     se pasa a luz y dos ejes de color, y se monta en la subportadora: cuatro muestras por ciclo,
  //     con la fase invertida en cada línea y en cada cuadro. La tensión va en dos bytes (de -0,5 a
  //     1,5) y cada texel lleva dos muestras seguidas.
  const ENCODE = HEAD + `
uniform sampler2D uLines; uniform sampler2D uChroma; uniform sampler2D uSrc;
uniform vec2 uSize; uniform vec4 uCrop; uniform float uNf, uKey, uSmear, uFrame, uDirect;
uniform vec3 uPal[${PASOS}];
vec3 palAt(float k) {
  vec3 c = uPal[0];
  for (int i = 1; i < ${PASOS}; i++) if (abs(float(i) - k) < 0.5) c = uPal[i];
  return c;
}
vec3 pal(float h) {
  float x = fract(h) * ${PASOS}.0, k = floor(x), f = x - k;
  return mix(palAt(k), palAt(mod(k + 1.0, ${PASOS}.0)), smoothstep(0.3, 0.7, f));
}
vec2 signal(float n, float row) {
  float u = (n + 0.5) / uSize.x, yc = (row + 0.5) / uSize.y, yf = (3.0 * row + 1.5) / uNf;
  vec3 rgb;
  if (uDirect > 0.5) rgb = texture2D(uSrc, uCrop.xy + vec2(u, yc) * uCrop.zw).rgb;
  else {
    float l = texture2D(uLines, vec2(u, yf)).r;
    float ls = max(l, max(0.82 * texture2D(uLines, vec2(u - uSmear, yf)).r, 0.6 * texture2D(uLines, vec2(u - 2.0 * uSmear, yf)).r));
    float on = smoothstep(uKey - 0.015, uKey + 0.015, ls);
    vec3 c = texture2D(uChroma, vec2(u, yc)).rgb;
    vec2 v = c.rg * 2.0 - 1.0;
    // al salir de la figura el croma se apaga antes que la luz (el lóbulo es ancho): el borde se lava
    // hacia el blanco, como en la cinta; dentro, saturación a tope
    vec3 col = length(v) < 0.05 ? vec3(0.86) : mix(vec3(0.86), pal(atan(v.y, v.x) / 6.2831853), smoothstep(0.02, 0.25, c.b));
    rgb = col * on;
  }
  float Y = luma(rgb), I = dot(rgb, vec3(0.5959, -0.2746, -0.3213)), Q = dot(rgb, vec3(0.2115, -0.5227, 0.3112));
  float s = mod(row + uFrame, 2.0) < 0.5 ? 1.0 : -1.0, k = mod(n, 4.0);
  float V = Y + s * (k < 0.5 ? I : k < 1.5 ? Q : k < 2.5 ? -I : -Q);
  float p = clamp((V + 0.5) * 0.5, 0.0, 1.0) * 255.0;
  return vec2(floor(p) / 255.0, fract(p));
}
void main() {
  vec2 cell = floor(vUv * vec2(uSize.x * 0.5, uSize.y));
  gl_FragColor = vec4(signal(2.0 * cell.x, cell.y), signal(2.0 * cell.x + 1.0, cell.y));
}`;
  // 5 · La tele: cada muestra con las 20 anteriores y las 3 siguientes de su línea (fuera de la línea,
  //     el negro del borrado). Luz = trampa corta + pico + lo que la trampa deja pasar (uTrap, en el
  //     color plano) + lo que la trampa larga no alcanza a quitar donde el color cambia (uEdge). Color
  //     = pasabanda (la señal menos la trampa corta), demodulado con la fase de su línea y filtrado en
  //     sus dos ejes con anchos de banda distintos.
  const DECODE = HEAD + `
uniform sampler2D uComp; uniform vec2 uSize; uniform float uFrame, uTrap, uEdge;
// (dos muestras por texel: la par en rojo y verde, la impar en azul y alfa)
vec4 T(float t, float row) { return texture2D(uComp, vec2((t + 0.5) / (uSize.x * 0.5), row)); }
float E(vec4 t) { return (t.r + t.g / 255.0) * 2.0 - 0.5; }
float O(vec4 t) { return (t.b + t.a / 255.0) * 2.0 - 0.5; }
float inside(float m) { return m < -0.5 || m > uSize.x - 0.5 ? 0.0 : 1.0; }
void main() {
  vec2 cell = floor(vUv * uSize);
  float n = cell.x, row = (cell.y + 0.5) / uSize.y;
  float s = mod(cell.y + uFrame, 2.0) < 0.5 ? 1.0 : -1.0;
  float odd = mod(n, 2.0), base = floor((n - ${W0}.0) * 0.5);
  float p0 = mod(n - ${W0}.0, 4.0);
  vec4 RC = p0 < 0.5 ? vec4(1.0, 0.0, -1.0, 0.0) : p0 < 1.5 ? vec4(0.0, -1.0, 0.0, 1.0) : p0 < 2.5 ? vec4(-1.0, 0.0, 1.0, 0.0) : vec4(0.0, 1.0, 0.0, -1.0);
  vec4 RS = p0 < 0.5 ? vec4(0.0, 1.0, 0.0, -1.0) : p0 < 1.5 ? vec4(1.0, 0.0, -1.0, 0.0) : p0 < 2.5 ? vec4(0.0, -1.0, 0.0, 1.0) : vec4(-1.0, 0.0, 1.0, 0.0);
${Array.from({ length: WN / 2 + 1 }, (_, k) => `  vec4 t${k} = T(base + ${k}.0, row);`).join('\n')}
${Array.from({ length: WN }, (_, i) => `  float v${i} = inside(n + ${off(i).toFixed(1)}) * mix(${i % 2 ? `O(t${(i - 1) / 2})` : `E(t${i / 2})`}, ${i % 2 ? `E(t${(i + 1) / 2})` : `O(t${i / 2})`}, odd);`).join('\n')}
${Array.from({ length: WN - 4 }, (_, k) => { const i = k + 2; return `  float c${i} = v${i} - (v${i - 2} + 2.0 * (v${i - 1} + v${i} + v${i + 1}) + v${i + 2}) * 0.125;`; }).join('\n')}
  float band = ${sum(F.B, i => 'v' + i)};
  float Y = ${sum(F.L, i => 'v' + i)} + uTrap * c${W0} + uEdge * (c${W0} - band);
  float I = 2.0 * s * (${sum(F.GI, i => 'c' + i + ' * RC.' + 'xyzw'[i % 4], 2, WN - 2)});
  float Q = 2.0 * s * (${sum(F.GQ, i => 'c' + i + ' * RS.' + 'xyzw'[i % 4], 2, WN - 2)});
  gl_FragColor = vec4(clamp(vec3(Y + 0.956 * I + 0.619 * Q, Y - 0.272 * I - 0.647 * Q, Y - 1.106 * I + 1.703 * Q), 0.0, 1.0), 1.0);
}`;
  // 6 · El cuadro: línea a línea, con su corrimiento; lo que dio la tele, con la clave encima (lo que no
  //     pasa la clave queda en negro total: ni el sobreimpulso ni el color corrido lo levantan) y un
  //     poco de oscuro en el borde de cada línea gorda.
  const FINAL = HEAD + `
uniform sampler2D uLines; uniform sampler2D uDec;
uniform vec2 uRes; uniform float uLp, uNf, uNl, uKey, uJit, uT, uSmear, uSeed, uComb, uGate;
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  float line = floor(px.y / uLp);
  float fine = floor(px.y / uLp * 3.0);
  // corrimiento por línea: un temblor que cambia 12 veces por segundo, y de vez en cuando una
  // línea que se va más lejos
  float j = (hash12(vec2(line, uSeed)) - 0.5) * 2.0;
  float far = step(0.985, hash12(vec2(line * 1.7, uSeed + 3.1)));
  // y el peine de las dos mitades del cuadro entrelazado: una línea sí y otra no se corren al revés
  // (los bordes de las bandas salen en zigzag)
  float comb = (mod(line, 2.0) - 0.5) * uComb * (0.7 + 0.3 * sin(uT * 1.3 + line * 0.07));
  float x = px.x + uJit * (j + far * 2.5 * sign(j)) + comb;
  float u = x / uRes.x;
  float yf = (fine + 0.5) / uNf;
  float l = texture2D(uLines, vec2(u, yf)).r;
  float ls = max(l, max(0.82 * texture2D(uLines, vec2(u - uSmear, yf)).r, 0.6 * texture2D(uLines, vec2(u - 2.0 * uSmear, yf)).r));
  float on = uGate > 0.5 ? smoothstep(uKey - 0.015, uKey + 0.015, ls) : 1.0;
  // lo que dio la tele va por líneas gordas y solo se funde con la vecina en el borde de abajo
  float fy = fract(px.y / uLp);
  vec3 col = mix(texture2D(uDec, vec2(u, (line + 0.5) / uNl)).rgb, texture2D(uDec, vec2(u, (line + 1.5) / uNl)).rgb, uGate * smoothstep(0.75, 1.0, fy) * 0.5);
  float gap = 1.0 - 0.05 * uGate * smoothstep(0.8, 1.0, fy);
  gl_FragColor = vec4(col * on * gap, 1.0);
}`;

  const PAL = new Float32Array(PALETA.flatMap(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255)));
  let canvas = null, gl = null, failed = false, lost = 0, res = null, maxSide = 4096, maxTex = 4096;
  const S = { last: null, t: 0, phase: 0, giro: 0, previewReal: -1e9, beat: 0, fps: 0, lo: null, hi: null, frame: 0 };
  const stats = { frames: 0, ms: 0, size: [0, 0], lineas: [0, 0], muestras: 0, lobulo: 0, linea: 0, subportadora: 0, lo: 0, hi: 0, clave: 0, vueltas: 0, cuadro: 0 };
  const SC = { canvas: null, ctx: null, at: -1e9 };
  const BIG = { canvas: null };

  function program(frag) {
    const make = (type, text) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('ESPECTRO: ' + gl.getShaderInfoLog(shader));
      return shader;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('ESPECTRO: ' + gl.getProgramInfoLog(prog));
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(prog, i).name; u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, name); }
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
  function target(w, h, filter) {
    const t = { tex: texture(filter || gl.LINEAR), fbo: gl.createFramebuffer(), w, h };
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return t;
  }
  function sized(key, w, h, filter) {
    const t = res.targets[key];
    if (t && t.w === w && t.h === h) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    return (res.targets[key] = target(w, h, filter));
  }
  function init() {
    if (gl) return true;
    if (failed) return false;
    try {
      canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('ESPECTRO: sin WebGL');
      // Si el sistema retira la gráfica (al volver de segundo plano), la siguiente vuelta la rehace.
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost++; gl = null; canvas = null; res = null; });
      const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS), tmax = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      maxTex = Math.max(1024, tmax || 4096);
      maxSide = Math.max(512, Math.min(4096, dims ? Math.min(dims[0], dims[1]) : 4096, maxTex));
      res = { lines: program(LINES), down: program(DOWN), chroma: program(CHROMA), encode: program(ENCODE), decode: program(DECODE), final: program(FINAL), src: texture(gl.LINEAR), targets: {} };
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      return true;
    } catch (error) {
      console.warn(error && error.message || error);
      failed = true; gl = null; canvas = null; res = null;
      return false;
    }
  }

  // ── La normalización ─────────────────────────────────────────────────────────────────────
  // Cada 100 ms el cuadro se reduce a 64 puntos de lado y se mira la luz de lo que pasa la clave: el
  // 4 % más oscuro y el 3 % más claro marcan el rango que recorre el arcoíris. Se sigue en el tiempo
  // (un cuarto de segundo) para que no bombee.
  function sceneRange(source, crop, key, now, cold) {
    if (!cold && SC.range && now >= SC.at && now - SC.at < 100) return SC.range;
    const [sx, sy, sw, sh] = crop, long = 64;
    const pw = sw >= sh ? long : Math.max(8, Math.round(long * sw / sh)), ph = sw >= sh ? Math.max(8, Math.round(long * sh / sw)) : long;
    if (!SC.canvas) { SC.canvas = document.createElement('canvas'); SC.ctx = SC.canvas.getContext('2d', { willReadFrequently: true }); }
    if (SC.canvas.width !== pw || SC.canvas.height !== ph) { SC.canvas.width = pw; SC.canvas.height = ph; }
    let d;
    try { SC.ctx.drawImage(source, sx, sy, sw, sh, 0, 0, pw, ph); d = SC.ctx.getImageData(0, 0, pw, ph).data; } catch (_) { return SC.range || [key, 1]; }
    const L = [];
    for (let i = 0; i < pw * ph; i++) { const l = (0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2]) / 255; if (l > key) L.push(l); }
    let lo = key, hi = Math.min(1, key + 0.3);
    if (L.length > 8) { L.sort((a, b) => a - b); lo = Math.max(key, L[Math.floor(0.04 * (L.length - 1))]); hi = L[Math.floor(0.97 * (L.length - 1))]; }
    if (hi - lo < 0.06) hi = Math.min(1.2, lo + 0.06);          // (un cuadro de una sola luz: el rango mínimo)
    SC.at = now;
    SC.range = [lo, hi];
    return SC.range;
  }

  function audioOf(o, dt) {
    const a = o.audio || null;
    const bass = a ? clamp(num(a.bass, 0)) : 0, mid = a ? clamp(num(a.mid, 0)) : 0, treble = a ? clamp(num(a.treble, num(a.high, 0))) : 0;
    const hit = a ? (typeof a.beat === 'number' ? clamp(a.beat) : a.beat ? 1 : 0) : 0;
    S.beat = Math.max(S.beat * Math.exp(-dt / 0.16), hit);
    return { bass, mid, treble, beat: S.beat };
  }

  // Una fuente más grande de lo que la gráfica acepta (la toma del sensor en un aparato chico) se
  // reduce antes de subirla; el recorte va en fracciones, así que no cambia.
  function upload(source, srcW, srcH) {
    let src = source, w = srcW, h = srcH;
    if (Math.max(srcW, srcH) > maxTex) {
      const k = maxTex / Math.max(srcW, srcH);
      w = Math.max(1, Math.floor(srcW * k)); h = Math.max(1, Math.floor(srcH * k));
      if (!BIG.canvas) BIG.canvas = document.createElement('canvas');
      BIG.canvas.width = w; BIG.canvas.height = h;
      const g = BIG.canvas.getContext('2d');
      g.imageSmoothingEnabled = true; try { g.imageSmoothingQuality = 'high'; } catch (_) {}
      g.drawImage(source, 0, 0, w, h);
      src = BIG.canvas;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, res.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (src === BIG.canvas) { BIG.canvas.width = 1; BIG.canvas.height = 1; }
    return [w, h];
  }

  // Pinta un cuadro. direct: la fuente tal cual por la señal (sin colorizar, sin clave ni corrimiento):
  // para medir la tele.
  function frame(source, srcW, srcH, ctx, mirror, o, direct) {
    const OW = Math.max(1, Math.round(o.outW || ctx.canvas.width)), OH = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    if (!OW || !OH || !srcW || !srcH || !init()) return false;
    const started = performance.now(), now = num(o.now, started);
    const path = o.path === 'capture' ? 'capture' : 'preview';
    // Reloj: el visor manda (la foto sale con el arcoíris y la fase de la señal del instante; la
    // grabación solo avanza si no hay visor). El giro se acumula, así que los graves lo aceleran sin saltos.
    let dt = S.last == null ? 0 : (now - S.last) / 1000;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.25);
    const lead = !direct && (path === 'preview' || started - S.previewReal > 500);
    if (lead) { S.last = now; S.frame = (S.frame + 1) % 1000000; }
    if (path === 'preview' && !direct) { if (dt > 0) S.fps = S.fps ? S.fps * 0.9 + 0.1 / dt : 1 / dt; S.previewReal = started; }
    const au = audioOf(o, lead ? dt : 0);
    const vueltas = clamp(num(o.vueltas, FABRICA.vueltas)), clave = clamp(num(o.clave, FABRICA.clave));
    const croma = clamp(num(o.croma, FABRICA.croma)), ciclo = clamp(num(o.ciclo, FABRICA.ciclo));
    const speed = (0.03 + 0.55 * ciclo) * (1 + 2 * au.bass);       // vueltas de arcoíris por segundo
    if (lead) { S.phase = (S.phase + dt * speed) % 1; S.giro += dt * speed; S.t += dt; }
    if (S.last == null || S.phase == null) S.phase = 0;
    const turns = 1 + 3 * clamp(vueltas + 0.3 * au.mid);           // 2,5 de fábrica
    const key = clamp(0.06 + 0.7 * clave - 0.12 * au.beat, 0.02, 0.95);
    const cr = clamp(croma + 0.3 * au.treble);
    const parity = direct ? (o.cuadro | 0) & 1 : S.frame & 1;

    // (una salida más grande de lo que la gráfica pinta de una vez se pinta reducida y se estira:
    //  todas las medidas van en fracciones del lado corto)
    const kk = Math.min(1, maxSide / Math.max(OW, OH));
    const W = Math.max(16, Math.round(OW * kk)), H = Math.max(16, Math.round(OH * kk));
    const short = Math.min(W, H);
    const Lp = Math.max(2, short * LINEA);                  // alto de la línea, en píxeles de salida
    const nl = Math.max(4, Math.ceil(H / Lp));                   // líneas de croma
    const nf = nl * 3;                                            // líneas de luz (finas): las líneas de la señal
    const psc = Math.max(2, short * SUBP);                  // periodo de la subportadora, px
    const ns = 4 * Math.max(4, Math.ceil(W / psc));               // muestras de la señal por línea (cuatro por ciclo, ciclos enteros)
    const lobe = Math.max(4, short * LOBULO * (0.55 + 0.75 * cr));   // ancho del lóbulo de croma, px
    const cw = Math.max(4, Math.ceil(W / lobe));                  // un texel de croma por lóbulo
    const crop = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, W, H) : [0, 0, srcW, srcH];
    const [sx, sy, sw, sh] = crop;
    const cropU = mirror ? [(sx + sw) / srcW, sy / srcH, -sw / srcW, sh / srcH] : [sx / srcW, sy / srcH, sw / srcW, sh / srcH];
    let texW, texH;
    try { [texW, texH] = upload(source, srcW, srcH); } catch (error) {
      return !!gl;                                                 // una fuente sin imagen todavía: el siguiente cuadro
    }
    // el rango de la luz (lo mide el visor; la foto usa el del visor si está vivo)
    const cold = S.lo == null;
    // (grabando video, el rango de la luz se queda el del arranque de la toma)
    if (!direct && (path === 'preview' || !S.lo || started - S.previewReal > 500) && (cold || !(globalThis.flipToma && globalThis.flipToma.activa > 0))) {
      const [lo, hi] = sceneRange(source, crop, key, now, cold);
      const k = cold ? 1 : 1 - Math.exp(-dt / 0.25);
      S.lo = cold ? lo : S.lo + (lo - S.lo) * k;
      S.hi = cold ? hi : S.hi + (hi - S.hi) * k;
    }
    const lo = Math.max(key, S.lo || key), hi = Math.max(lo + 0.06, S.hi || 0);

    const de = o.path === 'capture' && o.motion ? 'toma-' : '';     // (grabando, visor y toma tienen cada uno sus texturas)
    const lines = sized(de + 'lines', ns, nf);
    const lw4 = Math.max(4, Math.ceil(ns / 6)), nl4 = Math.max(2, Math.ceil(nf / 9));
    const lw16 = Math.max(2, Math.ceil(lw4 / 5)), nl16 = Math.max(2, Math.ceil(nl4 / 3));
    const low1 = sized(de + 'low1', lw4, nl4), low2 = sized(de + 'low2', lw16, nl16);
    const chroma = sized(de + 'chroma', cw, nl);
    const comp = sized(de + 'comp', ns / 2, nl, gl.NEAREST);           // (dos muestras por texel, cada una en dos bytes: sin mezclar texeles)
    const dec = sized(de + 'dec', ns, nl);
    let restore = null;
    if (canvas.width < W || canvas.height < H) {
      // (la foto grande no se queda ocupando memoria; la toma de video sí: volver atrás en cada cuadro para el hilo)
      if (path === 'capture' && !o.motion) restore = [canvas.width, canvas.height];
      canvas.width = Math.max(canvas.width, W); canvas.height = Math.max(canvas.height, H);
    }
    const pass = (p, t, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : w, t ? t.h : h); gl.useProgram(p.prog); return p.u; };
    const bind = (unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };
    const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    let u;
    // 1 · Líneas finas (con tantas lecturas como puntos de la fuente caben en cada una).
    u = pass(res.lines, lines);
    bind(0, res.src, u.uSrc);
    gl.uniform4fv(u.uCrop, cropU);
    gl.uniform2f(u.uStep, 1 / ns, 1 / nf);
    gl.uniform2f(u.uTaps, clamp(Math.ceil(sw * texW / srcW / ns - 0.05), 2, 8), clamp(Math.ceil(sh * texH / srcH / nf - 0.05), 3, 12));
    draw();
    if (!direct) {
      // 2 · Luz de baja frecuencia.
      u = pass(res.down, low1); bind(0, lines.tex, u.uTex); gl.uniform2f(u.uStep, 1 / lw4, 1 / nl4); draw();
      u = pass(res.down, low2); bind(0, low1.tex, u.uTex); gl.uniform2f(u.uStep, 1 / lw16, 1 / nl16); draw();
      // 3 · Croma en lóbulos.
      u = pass(res.chroma, chroma);
      bind(0, lines.tex, u.uLines); bind(1, low2.tex, u.uLow);
      gl.uniform1f(u.uTaps, 1 / cw / 8);
      gl.uniform1f(u.uKey, key);
      gl.uniform1f(u.uLo, lo); gl.uniform1f(u.uHi, hi);
      gl.uniform1f(u.uDetail, 0.9);
      gl.uniform1f(u.uTurns, turns);
      gl.uniform1f(u.uPhase, S.phase);
      gl.uniform1f(u.uNoise, 0.02 * (0.5 + cr));
      gl.uniform1f(u.uTexture, 0.05);
      gl.uniform1f(u.uSeed, Math.floor(S.t * 12) % 1000);
      gl.uniform2f(u.uSize, cw, nl);
      draw();
    }
    // 4 · El colorizador, montado en la señal.
    u = pass(res.encode, comp);
    bind(0, lines.tex, u.uLines); bind(1, chroma.tex, u.uChroma); bind(2, res.src, u.uSrc);
    gl.uniform2f(u.uSize, ns, nl);
    gl.uniform4fv(u.uCrop, cropU);
    gl.uniform1f(u.uNf, nf);
    gl.uniform1f(u.uKey, key);
    gl.uniform1f(u.uSmear, short * 0.006 / W);
    gl.uniform1f(u.uFrame, parity);
    gl.uniform1f(u.uDirect, direct ? 1 : 0);
    gl.uniform3fv(u.uPal, PAL);
    draw();
    // 5 · La tele. CROMA abre la trampa (más rayitas en el color plano y más puntos en sus bordes).
    u = pass(res.decode, dec);
    bind(0, comp.tex, u.uComp);
    gl.uniform2f(u.uSize, ns, nl);
    gl.uniform1f(u.uFrame, parity);
    gl.uniform1f(u.uTrap, 0.04 + 0.13 * cr);
    gl.uniform1f(u.uEdge, 0.2 + 0.5 * cr);
    draw();
    // 6 · El cuadro.
    u = pass(res.final, null, W, H);
    bind(0, lines.tex, u.uLines); bind(1, dec.tex, u.uDec);
    gl.uniform2f(u.uRes, W, H);
    gl.uniform1f(u.uLp, Lp); gl.uniform1f(u.uNf, nf); gl.uniform1f(u.uNl, nl);
    gl.uniform1f(u.uKey, key);
    gl.uniform1f(u.uJit, direct ? 0 : short * 0.0022 * (0.4 + cr));
    gl.uniform1f(u.uSeed, Math.floor(S.t * 12) % 1000);
    gl.uniform1f(u.uT, S.t);
    gl.uniform1f(u.uComb, direct ? 0 : short * 0.026 * (0.5 + cr));
    gl.uniform1f(u.uSmear, short * 0.006 / W);
    gl.uniform1f(u.uGate, direct ? 0 : 1);
    draw();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, OW, OH);
    ctx.restore();
    if (restore) { canvas.width = restore[0]; canvas.height = restore[1]; }
    const k1 = 1 / kk;
    Object.assign(stats, { frames: stats.frames + 1, ms: performance.now() - started, size: [OW, OH], lineas: [ns, nl], muestras: ns, lobulo: +(lobe * k1).toFixed(2), linea: +(Lp * k1).toFixed(2), subportadora: +(psc * k1).toFixed(2), lo: +lo.toFixed(3), hi: +hi.toFixed(3), clave: +key.toFixed(3), vueltas: +turns.toFixed(2), fase: +S.phase.toFixed(4), giro: +S.giro.toFixed(4), cuadro: parity, fuente: [texW, texH] });
    return true;
  }

  function renderEspectro(source, srcW, srcH, ctx, mirror, variant, options) {
    return frame(source, srcW, srcH, ctx, mirror, options || {}, false);
  }

  // Soltar la gráfica cuando la cámara deja de usarse.
  function release() {
    // (el rango de luz y el reloj se olvidan siempre, también si la gráfica ya se había perdido)
    S.lo = S.hi = null; S.last = null; SC.range = null;
    if (!gl) return;
    const ext = gl.getExtension('WEBGL_lose_context');
    const old = canvas;
    gl = null; canvas = null; res = null;
    try { if (ext) ext.loseContext(); } catch (_) {}
    if (old) { old.width = 1; old.height = 1; }
  }

  window.renderEspectro = renderEspectro;
  window.flipEspectro = {
    FABRICA, PASOS, PALETA: PALETA.slice(), release,
    // (el motor de ESTUDIO: una imagen quieta se dibuja siempre desde el mismo instante)
    reinicia() { Object.assign(S, { last: null, t: 0, phase: 0, giro: 0, beat: 0, lo: null, hi: null, frame: 0 }); SC.at = -1e9; SC.range = null; },
    // Para las pruebas: una imagen tal cual por la señal compuesta y la tele, sin colorizar (opciones:
    // outW, outH, croma, cuadro: 0 o 1, la paridad de la fase).
    compuesta: (source, srcW, srcH, ctx, options) => frame(source, srcW, srcH, ctx, false, options || {}, true),
    state: () => ({ gl: !!gl, failed, lost, canvas: canvas ? [canvas.width, canvas.height] : null, fps: +S.fps.toFixed(1), beat: +S.beat.toFixed(3), ...stats, ms: +stats.ms.toFixed(2) }),
  };
})();
