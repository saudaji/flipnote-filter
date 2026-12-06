// FLIP · VFD en la gráfica (WebGL 2): STD, THRML, CRT, NEÓN y POLVO.
//
// Es la misma familia que pinta el procesador en index.html (_renderVfdCore), con las mismas decisiones
// de cada aparato (niveles automáticos por percentiles con inercia, bandas, contornos, tramas), pero la
// luz se trata como luz: se decodifica a lineal al entrar, se mezcla, difumina, enmascara y suma en
// lineal (texturas de coma flotante cuando la gráfica las admite) y se codifica a sRGB al final, con un
// tramado de ±1/255 contra las bandas. El procesador sigue de respaldo: sin WebGL 2, si la gráfica se
// pierde o si la fuente aún no tiene imagen, pinta él. REACCIÓN no pasa por aquí (reaccion.js).
//
//   · CRT    un televisor de tubo detrás de un colorizador. El colorizador (el de siempre) da una señal
//            de vídeo; esa señal se codifica en compuesto con su subportadora de verdad (cuatro muestras
//            por ciclo, 188 ciclos por línea visible, fase que se invierte en cada línea y en cada
//            cuadro) y se decodifica como un aparato barato: trampa de luma imperfecta (el puntillado
//            que repta sobre lo saturado) y croma con poco ancho de banda que llega tarde. Luego el tubo:
//            el cañón pasa la señal a luz (potencia 2,4), cada línea es un haz gaussiano que engorda con
//            la corriente (fino con surco negro en las sombras, ancho y cerrado en las luces), integrado
//            sobre cada punto de la pantalla; el vidrio curvo dobla la trama y separa los tres haces
//            hacia las esquinas; la rejilla de apertura (franjas de fósforo rojo, verde y azul, y sus dos
//            hilos tensores) multiplica en lineal; el resplandor del vidrio solo nace de lo muy claro.
//   · STD    pantalla fluorescente de vacío: las bandas de la paleta con la trama ordenada en luz lineal,
//            la malla hexagonal de la rejilla delante del fósforo, los filamentos tensados que la cruzan
//            (sombra fina y un rojo apagadísimo en lo negro) y el halo del fósforo en lineal.
//   · THRML  cámara térmica de microbolómetro: la escena se reduce a la rejilla del sensor (120 puntos
//            de lado corto) con el desenfoque de su lente, la temperatura sale de la luz y de la piel,
//            lleva el ruido de patrón fijo por columnas y filas (que crece y se corrige cada 20 s, como
//            tras el obturador de calibración) y ruido temporal, y se pinta con una paleta continua.
//   · NEÓN   las mismas líneas en zigzag, polvo y contornos; el halo y la saturación del núcleo en
//            lineal, con hombro por canal: el núcleo se va a blanco sin recorte y el negro queda negro.
//   · POLVO  motas redondas repartidas al azar (una por celda, desplazada), de 0,8 a 2,2 puntos de visor,
//            que se encienden según la luz; sin halo, y el negro es cero.
//
//   flipVfd.render(fuente, anchoFuente, altoFuente, ctx2d, espejo, variante, { now, sampleW, sampleH, outW, outH, pal })
// devuelve false si no pinta (quien llama pinta con el procesador). Variantes: STD, THRML, CRT, NEON, DUST.
(function () {
  'use strict';
  const VARIANTS = new Set(['STD', 'THRML', 'CRT', 'NEON', 'DUST']);

  // ── Tablas de color: las mismas paradas que el procesador (index.html) ──
  const ramp = (stops, n = 256) => {
    const table = new Uint8Array(n * 4);
    for (let i = 0, k = 0; i < n; i++) {
      const f = i / (n - 1);
      while (k < stops.length - 2 && f > stops[k + 1][0]) k++;
      const a = stops[k], b = stops[k + 1], t = Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0] || 1)));
      for (let c = 0; c < 3; c++) table[4 * i + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * t);
      table[4 * i + 3] = 255;
    }
    return table;
  };
  const CRT_FILL = ramp([
    [0, 0, 0, 0], [0.10, 0, 86, 104], [0.22, 18, 54, 255], [0.30, 18, 54, 255], [0.33, 130, 255, 236], [0.36, 50, 36, 255],
    [0.47, 96, 24, 255], [0.495, 40, 255, 150], [0.52, 116, 20, 255], [0.62, 166, 16, 255],
    [0.66, 176, 14, 255], [0.69, 226, 255, 54], [0.72, 255, 0, 226],
    [0.84, 255, 26, 168], [0.88, 255, 26, 168], [0.905, 255, 208, 62], [0.93, 255, 0, 191], [1, 255, 0, 191],
  ]);
  const CRT_HUES = (() => {
    const table = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      const h = i / 256 * 6, x = Math.round(255 * (1 - Math.abs(h % 2 - 1)));
      const c = h < 1 ? [255, x, 0] : h < 2 ? [x, 255, 0] : h < 3 ? [0, 255, x] : h < 4 ? [0, x, 255] : h < 5 ? [x, 0, 255] : [255, 0, x];
      table.set([c[0], c[1], c[2], 255], 4 * i);
    }
    return table;
  })();
  const NEON_FILL = ramp([[0, 74, 22, 255], [0.2, 206, 34, 255], [0.4, 255, 64, 160], [0.6, 255, 132, 64], [0.8, 255, 206, 66], [1, 198, 255, 86]]);
  const DUST_FILL = ramp([[0, 24, 40, 190], [0.3, 40, 96, 255], [0.52, 44, 196, 190], [0.68, 150, 220, 110], [0.8, 250, 196, 70], [1, 255, 150, 60]]);
  // Térmica: los siete colores de siempre, puestos donde caía el centro de cada banda e interpolados en
  // OKLab (paleta continua de 256 muestras: sin escalones).
  const THERM_LUT = (() => {
    const cols = [[2, 5, 12], [18, 28, 82], [8, 102, 154], [64, 176, 212], [246, 210, 84], [255, 118, 24], [255, 245, 234]];
    const at = [12, 41, 77, 122, 173, 216, 245].map(v => v / 255);
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const enc = v => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); };
    const toLab = ([r, g, b]) => {
      const R = lin(r), G = lin(g), B = lin(b);
      const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
      return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
    };
    const fromLab = ([L, a, b]) => {
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
      return [enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), enc(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
    };
    const labs = cols.map(toLab), table = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      const f = i / 255;
      let k = 0;
      while (k < at.length - 2 && f > at[k + 1]) k++;
      const t = Math.max(0, Math.min(1, (f - at[k]) / (at[k + 1] - at[k])));
      table.set([...fromLab(labs[k].map((v, c) => v + (labs[k + 1][c] - v) * t)), 255], 4 * i);
    }
    return table;
  })();
  // La trama 8 × 8 de STD (la misma del procesador).
  const B8 = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

  // El azar de los cuadros (la misma función que el procesador): mismo instante, mismo cuadro.
  function noise(x, y, f) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(f, 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

  // ── Sombreadores ──
  const VERT = `#version 300 es
    in vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
  // HALF: hay texturas de coma flotante en las que se puede pintar. Si no, la luz lineal se guarda en
  // 8 bits con raíz (put/get) y la señal de vídeo con un margen por debajo de cero y por encima de uno.
  const head = half => `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    #define HALF ${half ? 1 : 0}
    out vec4 o;
    vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    vec3 toSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    #if HALF
    vec3 put(vec3 c) { return c; }
    vec3 get(vec3 c) { return c; }
    vec3 putS(vec3 c) { return c; }
    vec3 getS(vec3 c) { return c; }
    #else
    vec3 put(vec3 c) { return sqrt(clamp(c * 0.25, 0.0, 1.0)); }
    vec3 get(vec3 c) { return c * c * 4.0; }
    vec3 putS(vec3 c) { return clamp((c + 0.3) / 1.7, 0.0, 1.0); }
    vec3 getS(vec3 c) { return c * 1.7 - 0.3; }
    #endif
    uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
    float rnd(int a, int b, int c) { return float(pcg(uint(a) ^ pcg(uint(b) ^ pcg(uint(c) + 0x9E3779B9u)))) * (1.0 / 4294967296.0); }
    // Tramado final de ±1/255 (triangular, fijo en la pantalla): sin bandas en los degradados oscuros.
    vec3 dither(vec2 p) { ivec2 q = ivec2(p); return vec3((rnd(q.x, q.y, 1) + rnd(q.y, q.x, 2) - 1.0) / 255.0); }
    // Hombro por canal: lineal hasta 0,62 y luego se acerca a 1 sin recortar (la luz que se pasa
    // satura su canal y el color se aclara, como un fósforo o un sensor saturados).
    vec3 shoulder(vec3 c) { vec3 k = vec3(0.62); return mix(c, k + (1.0 - k) * (1.0 - exp(-(c - k) / (1.0 - k))), step(k, c)); }
  `;

  // 1 · MUESTRA: la cámara recortada (y espejada) a la rejilla de muestreo, en luz lineal, promediando
  //     cuatro tomas por celda. En alfa, la luma de vídeo Y' (con los pesos de siempre: 77, 150, 29).
  const SAMPLE = h => head(h) + `
    uniform sampler2D uSrc; uniform vec4 uCrop; uniform vec2 uG; uniform vec2 uStep;
    void main() {
      vec2 f = gl_FragCoord.xy / uG;
      vec2 uv = uCrop.xy + f * uCrop.zw;
      vec3 c = toLin(texture(uSrc, uv + uStep * vec2(-0.25, -0.25)).rgb) + toLin(texture(uSrc, uv + uStep * vec2(0.25, -0.25)).rgb)
             + toLin(texture(uSrc, uv + uStep * vec2(-0.25, 0.25)).rgb) + toLin(texture(uSrc, uv + uStep * vec2(0.25, 0.25)).rgb);
      c *= 0.25;
      o = vec4(put(c), dot(toSrgb(c), vec3(77.0, 150.0, 29.0) / 256.0));
    }`;
  // 2 · NIVELES: una de cada «paso» muestras de un canal, cuatro por texel (para leerlas sin esperar).
  const LEVEL = h => head(h) + `
    uniform sampler2D uTex; uniform ivec2 uSize; uniform int uStride; uniform int uCh;
    float at(int x, int y) {
      if (x >= uSize.x || y >= uSize.y) return 0.0;
      vec4 v = texelFetch(uTex, ivec2(x, y), 0);
      return uCh == 0 ? v.r : uCh == 3 ? v.a : v.g;
    }
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      int x = p.x * 4 * uStride, y = p.y * uStride;
      o = vec4(at(x, y), at(x + uStride, y), at(x + 2 * uStride, y), at(x + 3 * uStride, y));
    }`;
  // Reducción (cuatro tomas en lineal) y desenfoque gaussiano separable (9 tomas en 5 lecturas).
  // uMode 1: la entrada es la señal de vídeo decodificada del CRT; sale la luz del cañón por encima de
  // la rodilla (el resplandor del vidrio nace solo de lo muy claro: sin velo en lo demás).
  const DOWN = h => head(h) + `
    uniform sampler2D uTex; uniform vec2 uSize; uniform vec2 uStep; uniform int uMode; uniform vec2 uKnee;
    vec3 tap(vec2 uv) {
      vec3 v = texture(uTex, uv).rgb;
      if (uMode == 1) { vec3 l = pow(clamp(getS(v), 0.0, 1.3), vec3(2.4)); return l * smoothstep(uKnee.x, uKnee.y, max(l.r, max(l.g, l.b))); }
      return get(v);
    }
    void main() {
      vec2 uv = gl_FragCoord.xy / uSize;
      vec3 c = tap(uv + uStep * vec2(-0.25, -0.25)) + tap(uv + uStep * vec2(0.25, -0.25)) + tap(uv + uStep * vec2(-0.25, 0.25)) + tap(uv + uStep * vec2(0.25, 0.25));
      o = vec4(put(c * 0.25), 1.0);
    }`;
  const BLUR = h => head(h) + `
    uniform sampler2D uTex; uniform vec2 uSize; uniform vec2 uStep;
    void main() {
      vec2 uv = gl_FragCoord.xy / uSize;
      vec3 c = get(texture(uTex, uv).rgb) * 0.227027;
      c += (get(texture(uTex, uv + uStep * 1.384615).rgb) + get(texture(uTex, uv - uStep * 1.384615).rgb)) * 0.316216;
      c += (get(texture(uTex, uv + uStep * 3.230769).rgb) + get(texture(uTex, uv - uStep * 3.230769).rgb)) * 0.070270;
      o = vec4(put(c), 1.0);
    }`;
  // Lo común de las variantes que leen la luma de la muestra (en unidades de 0 a 255, como el procesador).
  const LUMA = `
    uniform sampler2D uGrid; uniform ivec2 uG;
    float L(int x, int y) { return texelFetch(uGrid, ivec2(clamp(x, 0, uG.x - 1), clamp(y, 0, uG.y - 1)), 0).a * 255.0; }
  `;

  // ── CRT ──
  // 3 · SEÑAL: el colorizador, a la resolución de muestreo. Es el del procesador punto por punto
  //     (relleno por la luz, contornos en arcoíris por la orientación, punteado de los bordes flojos,
  //     tramos de croma que saltan, desgarro del sincronismo), pero da una señal de vídeo: lo negro es
  //     cero (sin haz no hay luz; la nieve y las chispas van en el compuesto).
  const CRT_SIGNAL = h => head(h) + LUMA + `
    uniform sampler2D uFill; uniform sampler2D uHue;
    uniform vec4 uLv;       // medio, alto, ganancia, reptar
    uniform vec4 uLv2;      // 1/(alto - medio), 1/quemado, deriva del tono
    uniform ivec4 uT;       // cuadro, cada tres cuadros, cada cuatro cuadros
    uniform ivec3 uTear;    // primera línea, última, cuánto se corre
    uniform vec4 uTest;     // (solo pruebas) señal uniforme (r, g, b) dentro de uTestBox, negro fuera; uTest.x < 0: apagada
    uniform vec4 uTestBox;
    void main() {
      int x = int(gl_FragCoord.x), y = int(gl_FragCoord.y);
      if (uTest.x >= 0.0) {
        vec2 f = (vec2(x, y) + 0.5) / vec2(uG);
        bool inBox = f.x >= uTestBox.x && f.y >= uTestBox.y && f.x < uTestBox.z && f.y < uTestBox.w;
        o = vec4(putS(inBox ? uTest.xyz : vec3(0.0)), 1.0);
        return;
      }
      int shove = (y >= uTear.x && y < uTear.y) ? uTear.z : (rnd(7, y, uT.x) < 0.035 ? 1 : 0);
      int sx = max(x - shove, 0);
      float l = L(sx, y), gx = L(sx + 1, y) - l, gy = L(sx, y + 1) - l;
      float e = (abs(gx) + abs(gy)) * uLv.z;
      // un tramo de croma que salta: empieza en un tramo de 8 puntos y sigue a cara o cruz
      bool skip = false;
      int b0 = x >> 3;
      for (int k = 4; k >= 0; k--) { float r = rnd(b0 - k, y >> 1, uT.z); skip = r < (skip ? 0.5 : 0.014); }
      vec3 c = vec3(0.0);
      if (l > uLv.x) {
        float f = l >= uLv.y ? 1.0 : (l - uLv.x) * uLv2.x;
        float at = floor(f * 255.0 + uLv.w * f * (1.0 - f));
        if (skip) at += 72.0;
        at = mod(at, 256.0);
        float v = f < 0.2 ? f * 5.0 : 1.0;
        c = texelFetch(uFill, ivec2(int(at), 0), 0).rgb * 255.0 * v;
        if (l > uLv.y) {                                        // luces: rosa quemado
          float burn = min(1.0, (l - uLv.y) * uLv2.y), s = burn < 0.2 ? burn * 5.0 : 1.0;
          c.g += s * (49.0 + 56.0 * burn); c.b += s * (23.0 + 15.0 * burn);
        }
      }
      if (e > 20.0) {                                           // contorno en arcoíris
        float o2 = e >= 76.0 ? 1.0 : (e - 20.0) / 56.0;
        if ((o2 > 0.6 || (y & 1) == 0) && rnd(x, y + 7919, uT.y + 13) < 0.14 + 0.86 * o2 * o2) {
          int hh = int(mod(floor(atan(gy, gx) * 81.49 + l * 0.5 + uLv2.z), 256.0));
          vec3 hue = texelFetch(uHue, ivec2(hh, 0), 0).rgb * 255.0;
          c = max(c, hue * (0.5 + 0.5 * o2) + 34.0 * o2);
        }
      }
      o = vec4(putS(c / 255.0), 1.0);
    }`;
  // 4 · COMPUESTO: la señal se codifica en NTSC (Y + I·cos φ + Q·sin φ, cuatro muestras por ciclo de
  //     subportadora, fase invertida en cada línea y en cada cuadro), con nieve y alguna chispa, y se
  //     decodifica como un aparato barato: la trampa de luma no es exacta (deja el puntillado de la
  //     subportadora sobre lo saturado) y la croma se demodula en un ciclo, tres muestras y media atrás
  //     (llega tarde y corrida a la derecha, algo más de un punto de la muestra).
  const CRT_COMPOSITE = h => head(h) + `
    uniform sampler2D uSig; uniform ivec2 uG; uniform int uCW; uniform int uFrame; uniform vec3 uNoise;   // trampa, nieve, chispas
    void main() {
      int x = int(gl_FragCoord.x), y = int(gl_FragCoord.y);
      float v = (float(y) + 0.5) / float(uG.y), sgn = ((y + uFrame) & 1) == 0 ? 1.0 : -1.0;
      float a = uNoise.x;
      float Yd = 0.0, Id = 0.0, Qd = 0.0;
      for (int k = -7; k <= 2; k++) {
        int n = x + k;
        vec3 s = getS(texture(uSig, vec2((float(n) + 0.5) / float(uCW), v)).rgb);
        float Y = dot(s, vec3(0.299, 0.587, 0.114)), I = dot(s, vec3(0.596, -0.274, -0.322)), Q = dot(s, vec3(0.211, -0.523, 0.312));
        int ph = n & 3;
        float cs = (ph == 0 ? 1.0 : ph == 2 ? -1.0 : 0.0) * sgn, sn = (ph == 1 ? 1.0 : ph == 3 ? -1.0 : 0.0) * sgn;
        float C = Y + I * cs + Q * sn;
        C += uNoise.y * (rnd(n, y, uFrame) + rnd(y + 911, n, uFrame) - 1.0);
        if (rnd(n, y + 4099, uFrame) < uNoise.z) C += 0.75;
        C = clamp(C, -0.3, 1.33);
        if (k >= -2) {
          int j = k < 0 ? -k : k;
          Yd += C * mix(j == 0 ? 0.25 : j == 1 ? 0.25 : 0.125, j == 0 ? 0.5 : j == 1 ? 0.25 : 0.0, a);
        }
        if (k >= -5 && k <= -2) { Id += C * cs; Qd += C * sn; }
      }
      Id *= 0.5; Qd *= 0.5;
      vec3 rgb = vec3(Yd + 0.956 * Id + 0.621 * Qd, Yd - 0.272 * Id - 0.647 * Qd, Yd - 1.106 * Id + 1.703 * Qd);
      o = vec4(putS(rgb), 1.0);
    }`;
  // 5 · TUBO, a la resolución de salida.
  const CRT_TUBE = h => head(h) + `
    uniform sampler2D uSig; uniform sampler2D uGlowA; uniform sampler2D uGlowB;
    uniform vec2 uOut; uniform float uRows;
    uniform vec2 uCurve;       // curvatura del vidrio en x e y
    uniform vec2 uConv;        // separación radial de los haces rojo y azul
    uniform vec2 uBeam;        // σ del haz en sombra y cuánto crece con la luz (en pasos de línea)
    uniform vec3 uMask;        // ancho de franja (puntos), fuga a los otros dos fósforos, ganancia
    uniform vec2 uGlow;        // cuánto resplandor fino y ancho
    uniform vec3 uHum;         // arriba de la barra de zumbido, alto, cuánto
    uniform float uWire;       // grueso de los hilos tensores (puntos)
    float erf1(float x) { float x2 = x * x, ax = 0.147 * x2; return sign(x) * sqrt(1.0 - exp(-x2 * (1.27323954 + ax) / (1.0 + ax))); }
    // luz de un canal en el punto: las tres líneas más cercanas, cada una un haz gaussiano cuya σ crece
    // con la corriente, integrado sobre el alto del punto (hp, en pasos de línea).
    float beam(int ch, vec2 r, float hp) {
      float yl = r.y * uRows - 0.5, k0 = floor(yl + 0.5), acc = 0.0;
      for (int j = -1; j <= 1; j++) {
        float k = k0 + float(j);
        if (k < 0.0 || k > uRows - 1.0) continue;
        vec3 s = getS(texture(uSig, vec2(r.x, (k + 0.5) / uRows)).rgb);
        float Lc = pow(clamp(ch == 0 ? s.r : ch == 1 ? s.g : s.b, 0.0, 1.25), 2.4);
        float sg = uBeam.x + uBeam.y * pow(Lc, 0.8), d = yl - k;
        acc += Lc * (erf1((d + 0.5 * hp) / (sg * 1.41421356)) - erf1((d - 0.5 * hp) / (sg * 1.41421356))) * 0.5 / hp;
      }
      return acc;
    }
    void main() {
      vec2 px = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y), uv = px / uOut, c = uv * 2.0 - 1.0;
      vec2 rc = c * (1.0 + uCurve * c.yx * c.yx);               // el vidrio curvo dobla la trama
      float rr = dot(c, c);
      vec2 rG = rc * 0.5 + 0.5, rR = rc * (1.0 + uConv.x * rr) * 0.5 + 0.5, rB = rc * (1.0 + uConv.y * rr) * 0.5 + 0.5;
      float hp = uRows / uOut.y;
      vec3 col = vec3(beam(0, rR, hp), beam(1, rG, hp), beam(2, rB, hp));
      // rejilla de apertura: franjas verticales de fósforo, fijas en el vidrio
      int stripe = int(mod(floor(px.x / uMask.x), 3.0));
      vec3 m = vec3(stripe == 0 ? 1.0 : uMask.y, stripe == 1 ? 1.0 : uMask.y, stripe == 2 ? 1.0 : uMask.y);
      col *= m * uMask.z;
      float w1 = abs(px.y - uOut.y / 3.0), w2 = abs(px.y - uOut.y * 2.0 / 3.0);
      col *= 1.0 - 0.45 * clamp(uWire + 0.5 - min(w1, w2), 0.0, 1.0);
      col += get(texture(uGlowA, rG).rgb) * uGlow.x + get(texture(uGlowB, rG).rgb) * uGlow.y;
      float t = (px.y - uHum.x) / uHum.y;
      col *= 1.0 + uHum.z * max(0.0, 1.0 - abs(2.0 * t - 1.0));
      col *= 1.0 - 0.32 * smoothstep(0.35, 1.45, rr);           // el tubo cae hacia las esquinas
      vec2 e = uOut * 0.5 * (1.0 - abs(rc));                     // fuera de la trama, el negro del marco
      col *= clamp(min(e.x, e.y) * 0.8, 0.0, 1.0);
      o = vec4(toSrgb(shoulder(col)) + dither(px), 1.0);
    }`;

  // ── NEÓN ──
  const NEON_EMIT = h => head(h) + LUMA + `
    uniform sampler2D uFill; uniform vec4 uLv; uniform ivec2 uT; uniform float uHot;   // bajo, alto, 1/(alto-bajo), ganancia · cuadro, reptar
    void main() {
      int x = int(gl_FragCoord.x), y = int(gl_FragCoord.y);
      float l = L(x, y), gx = L(x + 1, y) - l, gy = L(x, y + 1) - l, e = (abs(gx) + abs(gy)) * uLv.w;
      float dice = rnd(x, y + 17, uT.x);
      vec3 c = vec3(0.0);
      if (l > uLv.x) {
        float f = l >= uLv.y ? 1.0 : (l - uLv.x) * uLv.z;
        int zx = x % 6, line = (y + (zx < 3 ? zx : 5 - zx) + uT.y) % 3;      // zigzag: 0 1 2 2 1 0
        bool lit = f < 0.28 ? dice < f * 1.9 : ((f > 0.66 ? line != 1 : line == 0) && dice > 0.045);
        if (lit) c = toLin(texelFetch(uFill, ivec2(int(f * 255.0), 0), 0).rgb * (0.6 + 0.4 * f)) * (1.0 + uHot * f * f);
      }
      if (e > 24.0) {                                            // contorno: violeta con el corazón casi blanco
        float q = e >= 88.0 ? 1.0 : (e - 24.0) / 64.0, v = 0.45 + 0.55 * q;
        if (q > 0.5 || dice < 0.2 + 0.8 * q) c = max(c, toLin(vec3(150.0 + 105.0 * q, 60.0 + 170.0 * q * q, 255.0) * v / 255.0) * (1.0 + uHot * q * q));
      }
      o = vec4(put(c), 1.0);
    }`;
  const NEON_OUT = h => head(h) + `
    uniform sampler2D uEmit; uniform sampler2D uG0; uniform sampler2D uG1; uniform sampler2D uG2;
    uniform vec2 uOut; uniform ivec2 uG; uniform vec3 uAmt; uniform vec3 uTint; uniform vec2 uVig;
    void main() {
      vec2 px = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y), uv = px / uOut;
      ivec2 cell = min(ivec2(uv * vec2(uG)), uG - 1);               // los puntos se ven como puntos
      vec3 col = get(texelFetch(uEmit, cell, 0).rgb);
      col += get(texture(uG0, uv).rgb) * uAmt.x + get(texture(uG1, uv).rgb) * uAmt.y + get(texture(uG2, uv).rgb) * uAmt.z * uTint;
      col = shoulder(col);
      float g = clamp((length(px - uOut * 0.5) - uVig.x) / (uVig.y - uVig.x), 0.0, 1.0);
      col *= pow(1.0 - 0.5 * g, 2.2);                             // la viñeta de siempre (negro al 50 % en el borde)
      o = vec4(toSrgb(col) + dither(px) * step(1e-6, max(col.r, max(col.g, col.b))), 1.0);
    }`;

  // ── POLVO ──
  const DUST_PREP = h => head(h) + LUMA + `
    uniform vec4 uLv; uniform int uFrame;   // bajo, alto, 1/(alto-bajo), ganancia
    void main() {
      int x = int(gl_FragCoord.x), y = int(gl_FragCoord.y);
      float l = L(x, y), gx = L(x + 1, y) - l, gy = L(x, y + 1) - l, e = (abs(gx) + abs(gy)) * uLv.w;
      float f = l > uLv.x ? (l >= uLv.y ? 1.0 : (l - uLv.x) * uLv.z) : 0.0;
      float q = e > 30.0 ? (e >= 110.0 ? 1.0 : (e - 30.0) / 80.0) : 0.0;
      float fleck = (q > 0.0 && q <= 0.45 && rnd(x, y + 23, uFrame) < 0.25) ? 1.0 : 0.0;
      o = vec4(f, q, fleck, 1.0);
    }`;
  const DUST_OUT = h => head(h) + `
    uniform sampler2D uPrep; uniform sampler2D uFill; uniform vec2 uOut; uniform ivec2 uG; uniform int uFrame;
    void main() {
      vec2 px = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
      float cs = uOut.x / float(uG.x), M = 0.75 * cs;               // punto de la muestra y celda de mota (3 puntos de visor)
      vec2 mc = floor(px / M);
      vec3 col = vec3(0.0);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        ivec2 m = ivec2(mc) + ivec2(i, j);
        vec2 ctr = (vec2(m) + 0.5 + (vec2(rnd(m.x, m.y, 31), rnd(m.y, m.x, 37)) - 0.5) * 0.7) * M;
        float r = (0.2 + 0.35 * rnd(m.x, m.y, 41)) * cs;            // 0,8 a 2,2 puntos de visor
        float dist = length(px - ctr);
        if (dist > r + 0.5) continue;
        ivec2 cell = clamp(ivec2(ctr / cs), ivec2(0), uG - 1);
        float f = texelFetch(uPrep, cell, 0).r;
        // el umbral de cada mota tiembla un poco de un cuadro a otro (titila apenas)
        float th = rnd(m.x, m.y, 43) + (rnd(m.x, m.y, uFrame) - 0.5) * 0.14;
        if (f > 0.0 && (f > 0.82 || f * f * 0.9 > th)) col = max(col, toLin(texelFetch(uFill, ivec2(int(f * 255.0), 0), 0).rgb) * clamp(r + 0.5 - dist, 0.0, 1.0));
      }
      ivec2 cell = clamp(ivec2(px / cs), ivec2(0), uG - 1);
      vec4 p = texelFetch(uPrep, cell, 0);
      if (p.g > 0.45) { float v = 0.55 + 0.45 * p.g; col = toLin(vec3(1.0, (196.0 + 40.0 * p.g) / 255.0, (206.0 + 36.0 * p.g) / 255.0) * v); }   // borde: hilo casi blanco
      else if (p.b > 0.5 && col.b < 0.58) col = toLin(vec3(46.0, 96.0, 255.0) / 255.0);                                                  // borde flojo: fleco azul
      o = vec4(toSrgb(col), 1.0);
    }`;

  // ── STD ──
  // Bandas de la paleta con la trama 8 × 8 en luz lineal: entre dos bandas, la proporción de puntos de
  // la de arriba es la de la luz (no la del valor codificado), como lo haría un fósforo por pulsos.
  const STD_DOTS = h => head(h) + `
    uniform sampler2D uGrid; uniform vec3 uCols[6]; uniform float uAt[6]; uniform float uB8[64];
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      float x = toLin(vec3(texelFetch(uGrid, p, 0).a)).r;
      float th = (uB8[((p.y & 7) << 3) | (p.x & 7)] + 0.5) / 64.0;
      int band = 0;
      for (int k = 0; k < 5; k++) {
        if (x >= uAt[k + 1]) { band = k + 1; continue; }
        if (x > uAt[k] && (x - uAt[k]) / (uAt[k + 1] - uAt[k]) > th) band = k + 1;
        break;
      }
      o = vec4(put(uCols[band]), 1.0);
    }`;
  const STD_OUT = h => head(h) + `
    uniform sampler2D uDots; uniform sampler2D uG0; uniform sampler2D uG1;
    uniform vec2 uOut; uniform ivec2 uG; uniform vec2 uAmt; uniform vec4 uMesh; uniform vec4 uFil; uniform vec2 uVig;
    // distancia al borde de la celda hexagonal (en unidades de celda)
    float hexEdge(vec2 p) {
      const vec2 s = vec2(1.0, 1.7320508);
      vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
      vec4 h = vec4(p - hc.xy * s, p - (hc.zw + 0.5) * s);
      vec2 q = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
      q = abs(q);
      return 0.5 - max(dot(q, s * 0.5), q.x);
    }
    void main() {
      vec2 px = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y), uv = px / uOut;
      float cs = uOut.x / float(uG.x);
      ivec2 cell = min(ivec2(uv * vec2(uG)), uG - 1);
      vec3 col = get(texelFetch(uDots, cell, 0).rgb);
      col += get(texture(uG0, uv).rgb) * uAmt.x + get(texture(uG1, uv).rgb) * uAmt.y;     // halo del fósforo y del vidrio
      // la malla de la rejilla, delante del fósforo: hilos opacos con borde suavizado al punto
      float d = hexEdge(px / (uMesh.x * cs)) * uMesh.x * cs;
      col *= 1.0 - uMesh.z * clamp(uMesh.y * cs * 0.5 + 0.5 - d, 0.0, 1.0);
      // los filamentos: hilos horizontales tensados, cada uFil.x filas de la muestra
      float fy = mod(px.y / cs + uFil.x * 0.5, uFil.x) - uFil.x * 0.5, wire = clamp(uFil.y * cs * 0.5 + 0.5 - abs(fy * cs), 0.0, 1.0);
      col = col * (1.0 - uFil.z * wire) + vec3(1.0, 0.24, 0.045) * uFil.w * wire;
      float g = clamp((length(px - uOut * 0.5) - uVig.x) / (uVig.y - uVig.x), 0.0, 1.0);
      col *= pow(1.0 - 0.65 * g, 2.2);                          // la viñeta de siempre (negro al 65 % en el borde)
      o = vec4(toSrgb(col) + dither(px), 1.0);
    }`;

  // ── THRML ──
  // Sensor: la escena a la rejilla del microbolómetro con el desenfoque de la lente (3 × 3 tomas, σ de
  // unos 0,7 puntos del sensor). La temperatura: la luz más la piel (por su croma), y encima el patrón
  // fijo por columnas y filas y el ruido temporal, sumados al escalar de temperatura antes de la paleta.
  const THERM = h => head(h) + `
    uniform sampler2D uGrid; uniform vec2 uTS; uniform vec3 uFpn; uniform int uFrame;   // columnas, filas, ruido temporal
    float gauss(int a, int b) { return (rnd(a, b, 5) + rnd(b, a, 6) + rnd(a + b, a, 7) - 1.5) * 2.0; }   // media 0, σ ≈ 1
    float temp(vec2 uv) {
      vec3 lin = get(texture(uGrid, uv).rgb), s = toSrgb(lin);
      float Y = dot(s, vec3(0.299, 0.587, 0.114));
      float cb = 0.5 - 0.168736 * s.r - 0.331264 * s.g + 0.5 * s.b, cr = 0.5 + 0.5 * s.r - 0.418688 * s.g - 0.081312 * s.b;
      float skin = smoothstep(0.29, 0.33, cb) * (1.0 - smoothstep(0.47, 0.51, cb)) * smoothstep(0.51, 0.55, cr) * (1.0 - smoothstep(0.67, 0.71, cr)) * smoothstep(0.12, 0.28, Y);
      return 0.72 * Y + 0.38 * skin;
    }
    void main() {
      vec2 uv = gl_FragCoord.xy / uTS, st = 0.75 / uTS;
      float t = 0.0, wsum = 0.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        float w = (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0);
        t += w * temp(uv + vec2(float(i), float(j)) * st); wsum += w;
      }
      ivec2 p = ivec2(gl_FragCoord.xy);
      t = t / wsum + uFpn.x * gauss(p.x, 9001) + uFpn.y * gauss(9002, p.y) + uFpn.z * gauss(p.x + 31 * p.y, uFrame);
      o = vec4(t, 0.0, 0.0, 1.0);
    }`;
  const THERM_OUT = h => head(h) + `
    uniform sampler2D uTherm; uniform sampler2D uLut; uniform vec2 uOut; uniform vec2 uTS; uniform vec3 uAgc; uniform vec2 uVig; uniform float uLine;
    // ampliación con la B-spline cúbica en cuatro lecturas lineales: continua, sin escalones ni rombos
    float bspline(vec2 uv) {
      vec2 st = uv * uTS - 0.5, i = floor(st), f = st - i;
      vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
      vec2 w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
      vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 0.5 + w1 / g0) / uTS, h1 = (i + 1.5 + w3 / g1) / uTS;
      return g0.y * (g0.x * texture(uTherm, h0).r + g1.x * texture(uTherm, vec2(h1.x, h0.y)).r)
           + g1.y * (g0.x * texture(uTherm, vec2(h0.x, h1.y)).r + g1.x * texture(uTherm, h1).r);
    }
    void main() {
      vec2 px = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y), uv = px / uOut;
      float T = bspline(uv);
      // control automático: estira el rango de la escena; con poco contraste estira menos (no amplifica ruido)
      float t = clamp(mix(T, (T - uAgc.x) / max(uAgc.y - uAgc.x, 1e-3), uAgc.z), 0.0, 1.0);
      float idx = 0.86 * t + 0.063 * smoothstep(0.66, 0.76, t);
      vec3 c = texture(uLut, vec2(idx * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).rgb;
      // retícula 8 × 6 (blanco al 3 %) y viñeta suave, como encima de la imagen de siempre
      vec2 cellW = uOut / vec2(8.0, 6.0), dl = abs(px - floor(px / cellW + 0.5) * cellW);
      c = mix(c, vec3(1.0), 0.03 * clamp(uLine * 0.5 + 0.5 - min(dl.x, dl.y), 0.0, 1.0));
      float g = clamp((length(px - uOut * 0.5) - uVig.x) / (uVig.y - uVig.x), 0.0, 1.0);
      o = vec4(c * (1.0 - 0.24 * g) + dither(px), 1.0);
    }`;

  // ── Gráfica ──
  let canvas = null, gl = null, res = null, failed = false, lost = 0, lostAt = -1e9, used = 0, idle = 0, frames = 0;
  const need = { w: 0, h: 0, pw: 0, ph: 0, at: -1e9 };
  const stats = { variant: '', ms: 0, msAvg: 0, size: [0, 0], grid: [0, 0], half: false, readback: '', composite: 0, sensor: [0, 0] };
  const levelState = {};            // por variante: medio/alto/ganancia (o rango térmico) con su inercia
  const levelData = {};             // última lectura de niveles por clase: { hist, at }

  // Compilar sin esperar: con la extensión de compilación en paralelo, mientras la gráfica compila los
  // programas de una variante, ese cuadro lo pinta el procesador (sin tirón al cambiar de variante).
  function program(frag, name) {
    const make = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
    const prog = gl.createProgram(), vs = make(gl.VERTEX_SHADER, VERT), fs = make(gl.FRAGMENT_SHADER, frag(res.half));
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    return { prog, vs, fs, name, u: null, at: performance.now() };
  }
  function ready(p) {
    if (p.u) return true;
    // (como mucho 300 ms: pasado eso se espera a la gráfica, así nunca se queda en el procesador)
    if (res.parallel && performance.now() - p.at < 300 && !gl.getProgramParameter(p.prog, res.parallel.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS)) {
      const log = gl.getShaderInfoLog(p.fs) || gl.getShaderInfoLog(p.vs) || gl.getProgramInfoLog(p.prog);
      throw new Error('VFD ' + p.name + ': ' + log);
    }
    const u = {}, count = gl.getProgramParameter(p.prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const n = gl.getActiveUniform(p.prog, i).name.replace(/\[0\]$/, ''); u[n] = gl.getUniformLocation(p.prog, n); }
    p.u = u;
    return true;
  }
  const SOURCES = { SAMPLE, LEVEL, DOWN, BLUR, CRT_SIGNAL, CRT_COMPOSITE, CRT_TUBE, NEON_EMIT, NEON_OUT, DUST_PREP, DUST_OUT, STD_DOTS, STD_OUT, THERM, THERM_OUT };
  const NEEDS = {
    CRT: ['SAMPLE', 'LEVEL', 'DOWN', 'BLUR', 'CRT_SIGNAL', 'CRT_COMPOSITE', 'CRT_TUBE'],
    NEON: ['SAMPLE', 'LEVEL', 'DOWN', 'BLUR', 'NEON_EMIT', 'NEON_OUT'],
    DUST: ['SAMPLE', 'LEVEL', 'DUST_PREP', 'DUST_OUT'],
    STD: ['SAMPLE', 'DOWN', 'BLUR', 'STD_DOTS', 'STD_OUT'],
    THRML: ['SAMPLE', 'LEVEL', 'THERM', 'THERM_OUT'],
  };
  // Los programas de cada variante se compilan la primera vez que se usan.
  function programsFor(variant) {
    for (const name of NEEDS[variant]) if (!res.prog[name]) res.prog[name] = program(SOURCES[name], name);
    let all = true;
    for (const name of NEEDS[variant]) if (!ready(res.prog[name])) all = false;
    return all ? res.prog : null;
  }
  function lut(bytes) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bytes.length / 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    return tex;
  }
  function init() {
    if (gl && gl.isContextLost()) { lost++; lostAt = performance.now(); drop(); }
    if (gl) return true;
    // Si el sistema retira la gráfica (pasa al volver de segundo plano), pinta el procesador; pasado
    // un segundo se rehace.
    if (failed || performance.now() - lostAt < 1000) return false;
    try {
      const mine = canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('VFD: sin WebGL 2');
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (canvas === mine) { lost++; lostAt = performance.now(); drop(); } });
      const half = !!gl.getExtension('EXT_color_buffer_float');
      res = {
        half, prog: {}, parallel: gl.getExtension('KHR_parallel_shader_compile'), sets: new Map(), fbo: gl.createFramebuffer(), src: null,
        lut: { crtFill: lut(CRT_FILL), crtHue: lut(CRT_HUES), neon: lut(NEON_FILL), dust: lut(DUST_FILL), therm: lut(THERM_LUT) },
        pbo: gl.createBuffer(), pboBytes: 0, sync: null, syncKind: '', syncN: 0, syncRow: 0, syncAt: 0,
        max: Math.max(512, Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS))),
      };
      res.src = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, res.src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
      // Con compilación en paralelo se piden ya los programas de las cinco variantes (no cuesta al hilo):
      // cambiar de variante dentro de VFD no espera a la gráfica.
      if (res.parallel) for (const name of Object.keys(SOURCES)) res.prog[name] = program(SOURCES[name], name);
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
    for (const k of Object.keys(levelData)) delete levelData[k];
  }

  // Texturas de una rejilla de muestreo (visor, foto y vídeo comparten rejilla: se guardan dos como mucho).
  function setFor(W, H) {
    const key = W + 'x' + H;
    let set = res.sets.get(key);
    if (!set) {
      if (res.sets.size >= 2) { const [oldKey, old] = res.sets.entries().next().value; for (const t of Object.values(old.tex)) gl.deleteTexture(t.tex); res.sets.delete(oldKey); }
      set = { W, H, tex: {} };
      res.sets.set(key, set);
    }
    return set;
  }
  // Una textura con nombre, medida y formato: 'f' luz lineal o señal (coma flotante si se puede), '8' bytes.
  function tex(set, name, w, h, kind, filter) {
    let t = set.tex[name];
    if (t && t.w === w && t.h === h) return t.tex;
    if (t) gl.deleteTexture(t.tex);
    const handle = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, handle);
    const lin = filter !== 'nearest';
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, lin ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, lin ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (kind === 'f' && res.half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    set.tex[name] = { tex: handle, w, h };
    return handle;
  }
  function pass(p, target, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? res.fbo : null);
    if (target) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p.prog);
    return p.u;
  }
  function bind(unit, t, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); if (loc) gl.uniform1i(loc, unit); }
  const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // Reducir (a la mitad, con cuatro tomas en lineal) y difuminar dos veces: un nivel de resplandor.
  function glowLevel(set, P, name, from, fw, fh, w, h, mode, knee, spread) {
    const a = tex(set, name + 'a', w, h, 'f'), b = spread ? tex(set, name + 'b', w, h, 'f') : null;
    let u = pass(P.DOWN, a, w, h);
    bind(0, from, u.uTex);
    gl.uniform2f(u.uSize, w, h); gl.uniform2f(u.uStep, 1 / w, 1 / h); gl.uniform1i(u.uMode, mode); gl.uniform2fv(u.uKnee, knee || [0, 0]);
    draw();
    if (spread) for (const [src, dst, sx, sy] of [[a, b, spread, 0], [b, a, 0, spread]]) {
      u = pass(P.BLUR, dst, w, h);
      bind(0, src, u.uTex);
      gl.uniform2f(u.uSize, w, h); gl.uniform2f(u.uStep, sx / w, sy / h);
      draw();
    }
    return a;
  }

  // ── Niveles: lectura sin esperar ──
  // Se pinta una muestra rala del canal que decide (la luma, o la temperatura) en una textura chica y
  // se pide a la gráfica en un búfer con una valla; se recoge en un cuadro siguiente, cuando la valla
  // dice que está. Al arrancar, tras un salto de tiempo o si la última lectura es vieja, se lee en el
  // momento (eso sí espera a la gráfica: solo esa vez).
  function readLevels(set, P, kind, from, fw, fh, ch, now, fresh) {
    const stride = 2, cols = Math.ceil(fw / stride), lw = Math.ceil(cols / 4), lh = Math.ceil(fh / stride);
    const target = tex(set, 'level', lw, lh, '8', 'nearest');
    const u = pass(P.LEVEL, target, lw, lh);
    bind(0, from, u.uTex);
    gl.uniform2i(u.uSize, fw, fh); gl.uniform1i(u.uStride, stride); gl.uniform1i(u.uCh, ch);
    draw();
    const bytes = lw * lh * 4;
    // ¿llegó la lectura pedida antes?
    if (res.sync) {
      const done = gl.getSyncParameter(res.sync, gl.SYNC_STATUS) === gl.SIGNALED;
      if (done) {
        gl.deleteSync(res.sync); res.sync = null;
        if (res.syncKind === kind && res.syncN === res.pboBytes) {
          const data = new Uint8Array(res.pboBytes);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, res.pbo);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          levelData[kind] = { hist: histogram(data, res.syncRow, res.syncCols), at: res.syncAt };
        }
      }
    }
    const last = levelData[kind];
    if (fresh || !last || now - last.at > 300 || now < last.at) {
      const data = new Uint8Array(bytes);
      gl.readPixels(0, 0, lw, lh, gl.RGBA, gl.UNSIGNED_BYTE, data);
      levelData[kind] = { hist: histogram(data, lw * 4, cols), at: now };
      stats.readback = 'en el momento';
      return levelData[kind].hist;
    }
    if (!res.sync) {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, res.pbo);
      if (res.pboBytes !== bytes) { gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ); res.pboBytes = bytes; }
      gl.readPixels(0, 0, lw, lh, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      res.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      res.syncKind = kind; res.syncN = bytes; res.syncRow = lw * 4; res.syncCols = cols; res.syncAt = now;
      gl.flush();
    }
    stats.readback = 'sin esperar';
    return last.hist;
  }
  function histogram(data, row, cols) {
    const hist = new Uint32Array(256);
    let total = 0;
    for (let y = 0; y * row < data.length; y++) for (let x = 0; x < cols; x++) { hist[data[y * row + x]]++; total++; }
    return { hist, total };
  }
  function percentiles(h, qs) {
    const out = qs.map(() => -1);
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += h.hist[v];
      for (let i = 0; i < qs.length; i++) if (out[i] < 0 && acc >= h.total * qs[i]) out[i] = v;
    }
    return out.map(v => v < 0 ? 255 : v);
  }
  // Inercia medida en tiempo: un objeto que entra no hace parpadear el resto; un corte de escena (o
  // más de 0,9 s sin cuadros) reajusta de golpe. El mismo estado para visor, foto y vídeo.
  function follow(name, want, now, jump) {
    let s = levelState[name];
    const dt = s ? now - s.at : -1;
    if (!s || dt < 0 || dt > 900 || Object.keys(jump).some(k => Math.abs(s[k] - want[k]) > jump[k])) s = levelState[name] = { ...want, at: now };
    else { const k = 1 - Math.exp(-dt / 240); for (const key of Object.keys(want)) s[key] += (want[key] - s[key]) * k; s.at = now; }
    return s;
  }
  const isFresh = (name, now) => { const s = levelState[name]; return !s || now - s.at > 900 || now < s.at; };

  // ── Las variantes ──
  function renderCrt(set, P, grid, W, H, w, h, now, test) {
    const hist = readLevels(set, P, 'luma', grid, W, H, 3, now, isFresh('CRT', now));
    const [p2, p70, p92, p98] = percentiles(hist, [0.02, 0.70, 0.92, 0.98]);
    const wantMid = Math.max(70, Math.min(196, p70)), wantHi = Math.max(wantMid + 34, Math.min(242, p92));
    const lv = follow('CRT', { mid: wantMid, hi: wantHi, gain: Math.min(2, 190 / Math.max(60, p98 - p2)) }, now, { mid: 60, hi: 60 });
    const frame = Math.floor(now / 33.4), slow = Math.floor(now / 100), slot = Math.floor(now / 170);
    const tearOn = noise(1, 2, slot) < 0.07, tearTop = tearOn ? Math.floor(noise(3, 4, slot) * H) : -1;
    const tearEnd = tearOn ? tearTop + 4 + Math.floor(noise(5, 6, slot) * 16) : -1, tearBy = 2 + Math.floor(noise(7, 8, slot) * 5);
    // señal
    const sig = tex(set, 'crtSig', W, H, 'f');
    let u = pass(P.CRT_SIGNAL, sig, W, H);
    bind(0, grid, u.uGrid); bind(1, res.lut.crtFill, u.uFill); bind(2, res.lut.crtHue, u.uHue);
    gl.uniform2i(u.uG, W, H);
    gl.uniform4f(u.uLv, lv.mid, lv.hi, lv.gain, 36 * Math.sin(now / 1700));
    gl.uniform4f(u.uLv2, 1 / (lv.hi - lv.mid), 1 / Math.max(10, (255 - lv.hi) * 0.6), (now * 0.03) % 256, 0);
    gl.uniform4i(u.uT, frame, slow, frame >> 2, 0);
    gl.uniform3i(u.uTear, test ? -1 : tearTop, test ? -1 : tearEnd, tearBy);
    gl.uniform4f(u.uTest, test ? test.level[0] : -1, test ? test.level[1] : 0, test ? test.level[2] : 0, 0);
    gl.uniform4fv(u.uTestBox, test && test.box ? test.box : [0, 0, 1, 1]);
    draw();
    // compuesto: 188 ciclos de subportadora por línea visible, cuatro muestras por ciclo
    const CW = 4 * Math.round(W * 188 / 256);
    const comp = tex(set, 'crtComp', CW, H, 'f');
    u = pass(P.CRT_COMPOSITE, comp, CW, H);
    bind(0, sig, u.uSig);
    gl.uniform2i(u.uG, W, H); gl.uniform1i(u.uCW, CW); gl.uniform1i(u.uFrame, frame);
    gl.uniform3f(u.uNoise, 0.25, test ? 0 : 0.05, test ? 0 : 1 / 6000);
    draw();
    stats.composite = CW;
    // resplandor del vidrio: de la luz por encima de la rodilla, a media y a cuarto de la muestra
    const gA = glowLevel(set, P, 'crtGlowA', comp, CW, H, Math.max(8, W >> 1), Math.max(8, H >> 1), 1, [0.3, 0.75], 1.0);
    const gB = glowLevel(set, P, 'crtGlowB', gA, W >> 1, H >> 1, Math.max(4, W >> 2), Math.max(4, H >> 2), 0, null, 1.6);
    // tubo
    u = pass(P.CRT_TUBE, null, w, h);
    bind(0, comp, u.uSig); bind(1, gA, u.uGlowA); bind(2, gB, u.uGlowB);
    gl.uniform2f(u.uOut, w, h); gl.uniform1f(u.uRows, H);
    gl.uniform2f(u.uCurve, 0.045, 0.06);
    gl.uniform2f(u.uConv, 0.0037, -0.0033);
    gl.uniform2f(u.uBeam, 0.11, 0.32);
    const stripe = Math.max(1, Math.round(w / 512)), leak = 0.22;
    gl.uniform3f(u.uMask, stripe, leak, 3 / (1 + 2 * leak));
    gl.uniform2f(u.uGlow, 0.07, 0.04);
    gl.uniform3f(u.uHum, ((now * 0.00009) % 1.4 - 0.2) * h, h * 0.16, 0.06);
    gl.uniform1f(u.uWire, Math.max(1, w / 1024) * 0.8);
    draw();
    return lv;
  }
  function renderNeon(set, P, grid, W, H, w, h, now) {
    const hist = readLevels(set, P, 'luma', grid, W, H, 3, now, isFresh('NEON', now));
    const [p2, p58, p97] = percentiles(hist, [0.02, 0.58, 0.97]);
    const wantLo = Math.max(44, Math.min(204, p58 + 8)), wantHi = Math.max(wantLo + 40, Math.min(250, p97));
    const lv = follow('NEON', { lo: wantLo, hi: wantHi, gain: Math.min(2, 190 / Math.max(60, p97 - p2)) }, now, { lo: 60 });
    const emit = tex(set, 'neonEmit', W, H, 'f', 'linear');
    let u = pass(P.NEON_EMIT, emit, W, H);
    bind(0, grid, u.uGrid); bind(1, res.lut.neon, u.uFill);
    gl.uniform2i(u.uG, W, H);
    gl.uniform4f(u.uLv, lv.lo, lv.hi, 1 / (lv.hi - lv.lo), lv.gain);
    gl.uniform2i(u.uT, Math.floor(now / 66.7), Math.floor(now / 190));
    gl.uniform1f(u.uHot, 1.6);
    draw();
    // el halo: la misma cadena de reducciones a la mitad que el procesador (sin más desenfoque), en lineal
    const g0 = glowLevel(set, P, 'neonG0', emit, W, H, W >> 1, H >> 1, 0, null, 0);
    const g1 = glowLevel(set, P, 'neonG1', g0, W >> 1, H >> 1, W >> 2, H >> 2, 0, null, 0);
    const g2 = glowLevel(set, P, 'neonG2', g1, W >> 2, H >> 2, Math.max(4, W >> 3), Math.max(4, H >> 3), 0, null, 0);
    u = pass(P.NEON_OUT, null, w, h);
    bind(0, emit, u.uEmit); bind(1, g0, u.uG0); bind(2, g1, u.uG1); bind(3, g2, u.uG2);
    gl.uniform2f(u.uOut, w, h); gl.uniform2i(u.uG, W, H);
    gl.uniform3f(u.uAmt, 0.16, 0.16, 0.30);
    gl.uniform3f(u.uTint, 1, toLin(84), toLin(240));          // el halo ancho, teñido de magenta
    gl.uniform2f(u.uVig, Math.min(w, h) * 0.4, Math.hypot(w, h) * 0.58);
    draw();
    return lv;
  }
  function renderDust(set, P, grid, W, H, w, h, now) {
    const hist = readLevels(set, P, 'luma', grid, W, H, 3, now, isFresh('DUST', now));
    const [p2, p50, p98] = percentiles(hist, [0.02, 0.5, 0.98]);
    const wantLo = Math.max(36, Math.min(190, p50)), wantHi = Math.max(wantLo + 48, Math.min(252, p98));
    const lv = follow('DUST', { lo: wantLo, hi: wantHi, gain: Math.min(2, 190 / Math.max(60, p98 - p2)) }, now, { lo: 60 });
    const frame = Math.floor(now / 83.4);
    const prep = tex(set, 'dustPrep', W, H, '8', 'nearest');
    let u = pass(P.DUST_PREP, prep, W, H);
    bind(0, grid, u.uGrid);
    gl.uniform2i(u.uG, W, H);
    gl.uniform4f(u.uLv, lv.lo, lv.hi, 1 / (lv.hi - lv.lo), lv.gain);
    gl.uniform1i(u.uFrame, frame);
    draw();
    u = pass(P.DUST_OUT, null, w, h);
    bind(0, prep, u.uPrep); bind(1, res.lut.dust, u.uFill);
    gl.uniform2f(u.uOut, w, h); gl.uniform2i(u.uG, W, H); gl.uniform1i(u.uFrame, frame);
    draw();
    return lv;
  }
  function stdColors(pal) {
    const core = pal.ink, accent = pal.paper, off = [0, 4, 8];
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    return [[0, 3, 6], mix(off, core, 0.22), mix(off, core, 0.48), mix(off, core, 0.92), mix(core, accent, 0.60), mix(accent, [255, 245, 214], 0.28)];
  }
  function renderStd(set, P, grid, W, H, w, h, now, pal) {
    const dots = tex(set, 'stdDots', W, H, 'f', 'linear');
    let u = pass(P.STD_DOTS, dots, W, H);
    bind(0, grid, u.uGrid);
    gl.uniform3fv(u.uCols, stdColors(pal).flatMap(c => c.map(toLin)));
    // dónde cae cada color: el centro de su banda de siempre (en luma codificada), pasado a lineal
    gl.uniform1fv(u.uAt, [0, 71, 130, 185, 222.5, 255].map(toLin));
    gl.uniform1fv(u.uB8, B8);
    draw();
    const g0 = glowLevel(set, P, 'stdG0', dots, W, H, W, H, 0, null, 0.55);
    const g1 = glowLevel(set, P, 'stdG1', dots, W, H, W >> 1, H >> 1, 0, null, 1.0);
    u = pass(P.STD_OUT, null, w, h);
    bind(0, dots, u.uDots); bind(1, g0, u.uG0); bind(2, g1, u.uG1);
    gl.uniform2f(u.uOut, w, h); gl.uniform2i(u.uG, W, H);
    gl.uniform2f(u.uAmt, 0.10, 0.16);
    gl.uniform4f(u.uMesh, 1.4, 0.10, 0.85, 0);                 // celda de 1,4 puntos de muestra, hilo de 0,10, casi opaco
    gl.uniform4f(u.uFil, 48, 0.22, 0.7, 0.006);                // cada 48 filas, 0,22 de grueso, sombra, brillo
    gl.uniform2f(u.uVig, h * 0.20, h * 0.80);
    draw();
    return null;
  }
  function renderThermal(set, P, grid, W, H, w, h, now) {
    const TW = W >= H ? Math.round(120 * W / H) : 120, TH = W >= H ? 120 : Math.round(120 * H / W);
    stats.sensor = [TW, TH];
    const therm = tex(set, 'therm', TW, TH, 'f', 'linear');
    // el patrón fijo crece entre calibraciones y cae al 25 % tras cada una (cada 20 s)
    const phase = (((now % 20000) + 20000) % 20000) / 20000, drift = 0.25 + 0.75 * phase * phase * (3 - 2 * phase);
    let u = pass(P.THERM, therm, TW, TH);
    bind(0, grid, u.uGrid);
    gl.uniform2f(u.uTS, TW, TH);
    gl.uniform3f(u.uFpn, 0.012 * drift, 0.006 * drift, 0.007);
    gl.uniform1i(u.uFrame, Math.floor(now / 33.4));
    draw();
    const hist = readLevels(set, P, 'therm', therm, TW, TH, 0, now, isFresh('THRML', now));
    const [p1, p99] = percentiles(hist, [0.01, 0.99]);
    const lv = follow('THRML', { lo: p1 / 255, hi: p99 / 255 }, now, { lo: 48 / 255, hi: 48 / 255 });
    u = pass(P.THERM_OUT, null, w, h);
    bind(0, therm, u.uTherm); bind(1, res.lut.therm, u.uLut);
    gl.uniform2f(u.uOut, w, h); gl.uniform2f(u.uTS, TW, TH);
    gl.uniform3f(u.uAgc, lv.lo, lv.hi, Math.min(1, (lv.hi - lv.lo) / 0.22));
    gl.uniform2f(u.uVig, h * 0.24, h * 0.86);
    gl.uniform1f(u.uLine, Math.max(1, w / 1024));
    draw();
    return lv;
  }

  function render(source, srcW, srcH, ctx, mirror, variant, opts) {
    if (api.off || !VARIANTS.has(variant)) return false;
    const o = opts || {};
    const outW = Math.max(1, Math.round(o.outW || ctx.canvas.width)), outH = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    const W = Math.max(32, o.sampleW | 0 || 256), H = Math.max(32, o.sampleH | 0 || 192);
    if (!srcW || !srcH || !init()) return false;
    const started = performance.now(), now = o.now == null ? started : o.now;
    used = started;
    // Tamaño del dibujo: el de salida, con el tope de la gráfica (una foto enorme se pinta al tope y se estira).
    const k = Math.min(1, res.max / Math.max(outW, outH));
    const w = Math.max(16, Math.round(outW * k)), h = Math.max(16, Math.round(outH * k));
    let lv = null;
    try {
      const P = programsFor(variant);
      if (!P) return false;
      // El lienzo crece para una foto grande y vuelve a la medida de siempre cuando lleva dos segundos sin hacer falta.
      // (se recuerda la medida más grande pedida en dos ventanas de dos segundos: grabando vídeo no se rehace)
      if (started - need.at > 2000 || started < need.at) { need.pw = need.w; need.ph = need.h; need.w = 0; need.h = 0; need.at = started; }
      need.w = Math.max(need.w, w); need.h = Math.max(need.h, h);
      const keepW = Math.max(need.w, need.pw), keepH = Math.max(need.h, need.ph);
      if (canvas.width < w || canvas.height < h) _growCameraSurface(canvas, w, h);
      else if (canvas.width > keepW || canvas.height > keepH) { canvas.width = keepW; canvas.height = keepH; }
      const set = setFor(W, H);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, res.src);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      // 1 · muestra (el mismo recorte que el procesador)
      const [sx, sy, sw, sh] = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, W, H) : [0, 0, srcW, srcH];
      const grid = tex(set, 'grid', W, H, 'f', 'linear');
      const u = pass(P.SAMPLE, grid, W, H);
      bind(0, res.src, u.uSrc);
      if (mirror) gl.uniform4f(u.uCrop, (sx + sw) / srcW, sy / srcH, -sw / srcW, sh / srcH);
      else gl.uniform4f(u.uCrop, sx / srcW, sy / srcH, sw / srcW, sh / srcH);
      gl.uniform2f(u.uG, W, H); gl.uniform2f(u.uStep, (mirror ? -sw : sw) / srcW / W, sh / srcH / H);
      draw();
      if (variant === 'CRT') lv = renderCrt(set, P, grid, W, H, w, h, now, o.test || null);
      else if (variant === 'NEON') lv = renderNeon(set, P, grid, W, H, w, h, now);
      else if (variant === 'DUST') lv = renderDust(set, P, grid, W, H, w, h, now);
      else if (variant === 'THRML') lv = renderThermal(set, P, grid, W, H, w, h, now);
      else lv = renderStd(set, P, grid, W, H, w, h, now, o.pal || { ink: [0, 232, 208], paper: [255, 164, 48] });
      if (gl.isContextLost()) return false;
      ctx.save();
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, outW, outH);
      ctx.restore();
      ctx.imageSmoothingEnabled = false;
    } catch (error) {
      // Una fuente que aún no tiene imagen, o la gráfica que se fue a media pasada: pinta el procesador.
      if (gl && /VFD /.test(error && error.message)) { console.warn(error.message); failed = true; release(); }
      return false;
    }
    frames++;
    const ms = performance.now() - started;
    Object.assign(stats, { variant, ms, msAvg: stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms, size: [w, h], grid: [W, H], half: res.half, levels: lv ? Object.fromEntries(Object.entries(lv).map(([key, v]) => [key, +(+v).toFixed(3)])) : null });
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
    // off: fuerza el procesador (pruebas y hojas de comparación; no hay mando).
    off: false,
    variants: [...VARIANTS],
    // Pruebas: qué temperatura (0 a 1, posición en la paleta) enseña un color de THRML.
    thermIndex(r, g, b) { let best = 0, bd = 1e9; for (let i = 0; i < 256; i++) { const d = (THERM_LUT[4 * i] - r) ** 2 + (THERM_LUT[4 * i + 1] - g) ** 2 + (THERM_LUT[4 * i + 2] - b) ** 2; if (d < bd) { bd = d; best = i; } } return best / 255; },
    // Pruebas: la gráfica se pierde como cuando el sistema la retira.
    lose() { const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); return !!ext; },
    state: () => ({ ready: !!gl, failed, lost, frames, canvas: canvas ? [canvas.width, canvas.height] : null, ...stats, ms: +stats.ms.toFixed(2), msAvg: +stats.msAvg.toFixed(2) }),
  };
  window.flipVfd = api;
})();
// ════════════════════════════════════════════════════════════════════
// VFD RENDER — emisivo editable + THRML termográfico
// ════════════════════════════════════════════════════════════════════
const VFD_B8 = [
   0,  32,   8,  40,   2,  34,  10,  42,
  48,  16,  56,  24,  50,  18,  58,  26,
  12,  44,   4,  36,  14,  46,   6,  38,
  60,  28,  52,  20,  62,  30,  54,  22,
   3,  35,  11,  43,   1,  33,   9,  41,
  51,  19,  59,  27,  49,  17,  57,  25,
  15,  47,   7,  39,  13,  45,   5,  37,
  63,  31,  55,  23,  61,  29,  53,  21,
].map(v => v * 4);
const THRML_COLS = [
  [  2,   5,  12],
  [ 18,  28,  82],
  [  8, 102, 154],
  [ 64, 176, 212],
  [246, 210,  84],
  [255, 118,  24],
  [255, 245, 234],
];

let _vfdCvs = document.createElement('canvas');
let _vfdCtx = _vfdCvs.getContext('2d');
let _vfdThermalCvs = document.createElement('canvas');
let _vfdThermalCtx = _vfdThermalCvs.getContext('2d');
const _vfdRenderTargetCache = new Map();
const _vfdOverlayCache = new Map();
const _vfdThermalOverlayCache = new Map();

function _buildVFDOverlay() {
  _vfdCvs.width  = OUT_W;
  _vfdCvs.height = OUT_H;
  _vfdCtx.clearRect(0, 0, OUT_W, OUT_H);
  _vfdCtx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 1; y < OUT_H; y += 2) _vfdCtx.fillRect(0, y, OUT_W, 1);
  const vg = _vfdCtx.createRadialGradient(
    OUT_W / 2, OUT_H / 2, OUT_H * 0.20,
    OUT_W / 2, OUT_H / 2, OUT_H * 0.80
  );
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.65)');
  _vfdCtx.fillStyle = vg;
  _vfdCtx.fillRect(0, 0, OUT_W, OUT_H);
}
function _buildVfdThermalOverlay() {
  _vfdThermalCvs.width  = OUT_W;
  _vfdThermalCvs.height = OUT_H;
  _vfdThermalCtx.clearRect(0, 0, OUT_W, OUT_H);
  _vfdThermalCtx.strokeStyle = 'rgba(255,255,255,0.03)';
  _vfdThermalCtx.lineWidth = 1;
  for (let x = 0; x <= OUT_W; x += OUT_W / 8) {
    _vfdThermalCtx.beginPath();
    _vfdThermalCtx.moveTo(x, 0);
    _vfdThermalCtx.lineTo(x, OUT_H);
    _vfdThermalCtx.stroke();
  }
  for (let y = 0; y <= OUT_H; y += OUT_H / 6) {
    _vfdThermalCtx.beginPath();
    _vfdThermalCtx.moveTo(0, y);
    _vfdThermalCtx.lineTo(OUT_W, y);
    _vfdThermalCtx.stroke();
  }
  const vg = _vfdThermalCtx.createRadialGradient(
    OUT_W / 2, OUT_H / 2, OUT_H * 0.24,
    OUT_W / 2, OUT_H / 2, OUT_H * 0.86
  );
  vg.addColorStop(0, 'rgba(255,255,255,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.24)');
  _vfdThermalCtx.fillStyle = vg;
  _vfdThermalCtx.fillRect(0, 0, OUT_W, OUT_H);
}
function _getVfdStdCols() {
  const pal = vfdCustomPal || VFD_PALETTES[vfdActivePal] || VFD_PALETTES[0];
  const core = pal.ink;
  const accent = pal.paper;
  const off = [0, 4, 8];
  return [
    [0, 3, 6],
    _mixRGB(off, core, 0.22),
    _mixRGB(off, core, 0.48),
    _mixRGB(off, core, 0.92),
    _mixRGB(core, accent, 0.60),
    _mixRGB(accent, [255, 245, 214], 0.28),
  ];
}
_buildVFDOverlay();
_buildVfdThermalOverlay();
_camLayerSets.vfd = { used: 0, parked: false, canvases: () => [_vfdCvs, _vfdThermalCvs], build: () => { _buildVFDOverlay(); _buildVfdThermalOverlay(); },
  drop: () => { _dropCanvasCache(_vfdOverlayCache); _dropCanvasCache(_vfdThermalOverlayCache); if (typeof _vfdCrtGlow !== 'undefined' && _vfdCrtGlow) for (const glow of _vfdCrtGlow) { glow.canvas.width = 0; glow.canvas.height = 0; } } };
// PRENSA pinta en la gráfica: al dejar de usarse suelta su contexto (el sistema limita cuántos hay).
_camLayerSets.press = { used: 0, parked: false, canvases: () => [], build: () => {}, drop: () => { if (window.flipPress) flipPress.release(); } };
_camLayerSets.film = { used: 0, parked: false, canvases: () => [], build: () => {}, drop: () => { if (window.flipFilm) flipFilm.release(); } };
_camLayerSets.clon = { used: 0, parked: false, canvases: () => [], build: () => {}, drop: () => { if (window.flipClon) flipClon.release(); } };
_camLayerSets.consola = { used: 0, parked: false, canvases: () => [], build: () => {}, drop: () => { if (window.flipConsola) flipConsola.release(); } };
// Las cámaras nuevas, igual: cada una suelta su gráfica (window.flipMatriz.release(), etc.) a los seis segundos sin uso.
for (const [renderer, api] of [['matriz', 'flipMatriz'], ['tesela', 'flipTesela'], ['chispa', 'flipChispa'], ['brasa', 'flipBrasa'], ['cuarto', 'flipCuarto'], ['gusano', 'flipGusano'], ['espectro', 'flipEspectro'], ['pixel', 'flipPixel']]) {
  _camLayerSets[renderer] = { used: 0, parked: false, canvases: () => [], build: () => {}, drop: () => { const m = window[api]; if (m && typeof m.release === 'function') m.release(); } };
}
_camLayerSets.escaner = { used: 0, parked: false, canvases: () => [], build: () => {}, drop: () => { if (window.flipEscaner) flipEscaner.release(); } };   // texturas
_camLayerSets.stamp = { used: 0, parked: false, canvases: () => [], build: () => {}, drop: () => { if (typeof _stampRelease === 'function') _stampRelease(); } };
_camLayerSets.oscam = { used: 0, parked: false, canvases: () => [], build: () => {},
  drop: () => { if (typeof releaseOpticalScopes === 'function') releaseOpticalScopes(); } };
_camLayerSets.dsi = { used: 0, parked: false, canvases: () => [], build: () => {},
  drop: () => { _dropCanvasCache(_dsiScanCache); _dropCanvasCache(_dsiRenderTargetCache); } };
_camLayerSets.auto03 = { used: 0, parked: false, canvases: () => [], build: () => {},
  drop: () => { _dropCanvasCache(_auto03RenderTargetCache); _dropCanvasCache(_auto03BloomTargetCache); } };
// Suelta las cachés de lienzos a tamaño de foto (no tocan los del visor, que son de tamaño fijo).
function _dropCaptureCaches() {
  for (const cache of [_dsiScanCache, _dsiRenderTargetCache, _dlpScanCache, _dlpRenderTargetCache,
    _caskiaRenderTargetCache, _caskiaOverlayCache, _caskiaEInkOverlayCache,
    _vfdRenderTargetCache, _vfdOverlayCache, _vfdThermalOverlayCache, _softCanvases]) _dropCanvasCache(cache);
  if (typeof _auto03RenderTargetCache !== 'undefined') _dropCanvasCache(_auto03RenderTargetCache);
  if (typeof _auto03BloomTargetCache !== 'undefined') _dropCanvasCache(_auto03BloomTargetCache);
}

function _getVfdRenderTarget(sampleW, sampleH) {
  if (sampleW === DSI_W && sampleH === DSI_H) return { canvas: small, ctx: ctxS, buffer: lowBuf };
  const key = `${sampleW}x${sampleH}`;
  let target = _vfdRenderTargetCache.get(key);
  if (!target) {
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d', { willReadFrequently:true });
    ctx.imageSmoothingEnabled = false;
    target = { canvas, ctx, buffer: new Uint8ClampedArray(sampleW * sampleH * 4) };
    _vfdRenderTargetCache.set(key, target);
  }
  return target;
}
function _getVfdOverlayCanvas(outW, outH) {
  if (outW === OUT_W && outH === OUT_H) return _vfdCvs;
  const key = `${outW}x${outH}`;
  let canvas = _vfdOverlayCache.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, outW, outH);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    const pitch = outH / (OUT_H / 2);
    for (let k = 0; k * pitch < outH; k++) ctx.fillRect(0, (k + 0.5) * pitch, outW, pitch / 2);
    const vg = ctx.createRadialGradient(outW / 2, outH / 2, outH * 0.20, outW / 2, outH / 2, outH * 0.80);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, outW, outH);
    _vfdOverlayCache.set(key, canvas);
  }
  return canvas;
}
function _getVfdThermalOverlayCanvas(outW, outH) {
  if (outW === OUT_W && outH === OUT_H) return _vfdThermalCvs;
  const key = `${outW}x${outH}`;
  let canvas = _vfdThermalOverlayCache.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, outW, outH);
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= outW; x += outW / 8) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, outH); ctx.stroke();
    }
    for (let y = 0; y <= outH; y += outH / 6) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(outW, y); ctx.stroke();
    }
    const vg = ctx.createRadialGradient(outW / 2, outH / 2, outH * 0.24, outW / 2, outH / 2, outH * 0.86);
    vg.addColorStop(0, 'rgba(255,255,255,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, outW, outH);
    _vfdThermalOverlayCache.set(key, canvas);
  }
  return canvas;
}
function _getVfdCaptureSampleDims() {
  return { sampleW: DSI_W, sampleH: DSI_H };
}
const thermalRanges = new WeakMap();
// ── VFD · CRT: un televisor de tubo con colorizador ─────────────────────────────────────
// Referencia: una cámara metida en un televisor de tubo a través de un colorizador analógico.
// El colorizador solo mira la luminancia: lo oscuro y lo plano se hunden en negro; los contornos
// salen en arcoíris (el tono sale de hacia dónde mira el borde, así cambia a lo largo de la línea)
// y los flojos, punteados; lo claro se rellena con un tono que gira muy deprisa con la luz, y lo
// más claro se quema en rosa con las rayas de la subportadora. La croma llega tarde y se corre a
// la derecha. Encima va el tubo: rejilla de fósforo, líneas de barrido, resplandor, zumbido y viñeta.
// Todo es continuo en la luz y el azar va atado al reloj del cuadro: la foto sale igual que el visor.
let _vfdCrtLevel = null;
const _vfdCrtMaskCache = new Map();
const _vfdCrtHist = new Uint32Array(256);
let _vfdCrtGlow = null, _vfdCrtHaze = null;
const VFD_CRT_HUES = (() => {
  const table = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const h = i / 256 * 6, x = Math.round(255 * (1 - Math.abs(h % 2 - 1)));
    const c = h < 1 ? [255, x, 0] : h < 2 ? [x, 255, 0] : h < 3 ? [0, 255, x] : h < 4 ? [0, x, 255] : h < 5 ? [x, 0, 255] : [255, 0, x];
    table[3 * i] = c[0]; table[3 * i + 1] = c[1]; table[3 * i + 2] = c[2];
  }
  return table;
})();
// El relleno: del negro al rosa por los fríos (verde azulado, azul, violeta, magenta), con cuatro
// franjas finas de otro color que dibujan curvas de nivel dentro de las zonas lisas.
const VFD_CRT_FILL = (() => {
  const stops = [
    [0, 0, 0, 0], [0.10, 0, 86, 104], [0.22, 18, 54, 255], [0.30, 18, 54, 255], [0.33, 130, 255, 236], [0.36, 50, 36, 255],
    [0.47, 96, 24, 255], [0.495, 40, 255, 150], [0.52, 116, 20, 255], [0.62, 166, 16, 255],
    [0.66, 176, 14, 255], [0.69, 226, 255, 54], [0.72, 255, 0, 226],
    [0.84, 255, 26, 168], [0.88, 255, 26, 168], [0.905, 255, 208, 62], [0.93, 255, 0, 191], [1, 255, 0, 191],
  ];
  const table = new Uint8Array(256 * 3);
  for (let i = 0, k = 0; i < 256; i++) {
    const f = i / 255;
    while (k < stops.length - 2 && f > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1], t = Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0] || 1)));
    for (let c = 0; c < 3; c++) table[3 * i + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * t);
  }
  return table;
})();
function _vfdCrtNoise(x, y, f) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(f, 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// La máscara del tubo: franjas de fósforo rojo, verde y azul y una línea de barrido por fila de
// la señal. Es una celda mínima que se repite como patrón (estirada en alto hasta casar con las
// filas): no hace falta un lienzo del tamaño de la foto.
function _getVfdCrtMask(outW, outH, rows) {
  const pitch = Math.max(3, 3 * Math.round(outW / 510)), tall = Math.max(2, Math.round(outH / rows));
  const key = pitch + 'x' + tall;
  let mask = _vfdCrtMaskCache.get(key);
  if (mask) return mask;
  if (_vfdCrtMaskCache.size >= 6) _vfdCrtMaskCache.clear();
  const band = pitch / 3;
  const cell = document.createElement('canvas');
  cell.width = pitch; cell.height = tall;
  const c = cell.getContext('2d');
  ['rgb(255,112,112)', 'rgb(112,255,112)', 'rgb(112,112,255)'].forEach((color, i) => { c.fillStyle = color; c.fillRect(i * band, 0, band, tall); });
  for (let row = 0; row < tall; row++) {                                     // el haz: más luz en el centro de la línea
    const beam = 0.4 + 0.6 * Math.pow(Math.sin(Math.PI * (row + 0.5) / tall), 0.8);
    c.fillStyle = 'rgba(0,0,0,' + (1 - beam).toFixed(3) + ')';
    c.fillRect(0, row, pitch, 1);
  }
  mask = { cell, tall, patterns: new WeakMap() };
  _vfdCrtMaskCache.set(key, mask);
  return mask;
}
function _renderVfdCrt(lum, sampleW, sampleH, renderTarget, targetCtx, outW, outH, now) {
  const out = renderTarget.buffer, n = sampleW * sampleH;
  // Niveles por percentiles del cuadro, como el control automático del aparato: con cualquier
  // exposición hay algo quemado en rosa y algo en color. Un solo estado para visor, foto y vídeo,
  // con inercia medida en tiempo: un objeto que entra no hace parpadear el resto.
  const hist = _vfdCrtHist;
  hist.fill(0);
  for (let i = 0; i < n; i += 3) hist[lum[i]]++;
  const total = Math.ceil(n / 3);
  let acc = 0, p2 = -1, p70 = -1, p92 = -1, p98 = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (p2 < 0 && acc >= total * 0.02) p2 = v;
    if (p70 < 0 && acc >= total * 0.70) p70 = v;
    if (p92 < 0 && acc >= total * 0.92) p92 = v;
    if (acc >= total * 0.98) { p98 = v; break; }
  }
  const wantMid = Math.max(70, Math.min(196, p70));
  const wantHi = Math.max(wantMid + 34, Math.min(242, p92));
  const wantGain = Math.min(2, 190 / Math.max(60, p98 - p2));
  let level = _vfdCrtLevel;
  const dt = level ? now - level.at : -1;
  if (!level || dt < 0 || dt > 900 || Math.abs(level.mid - wantMid) > 60 || Math.abs(level.hi - wantHi) > 60) {
    level = _vfdCrtLevel = { mid: wantMid, hi: wantHi, gain: wantGain, at: now };
  } else {
    const k = 1 - Math.exp(-dt / 240);
    level.mid += (wantMid - level.mid) * k; level.hi += (wantHi - level.hi) * k; level.gain += (wantGain - level.gain) * k;
    level.at = now;
  }
  const mid = level.mid, hi = level.hi, gain = level.gain;
  const invSpan = 1 / (hi - mid), invBurn = 1 / Math.max(10, (255 - hi) * 0.6);
  const E0 = 20, invE = 1 / 56;
  // Manchas de pureza del tubo: un velo rojizo y verdoso muy tenue en lo oscuro.
  if (!_vfdCrtHaze || _vfdCrtHaze.w !== sampleW || _vfdCrtHaze.h !== sampleH) {
    _vfdCrtHaze = { w: sampleW, h: sampleH, x: new Float32Array(sampleW), y: new Float32Array(sampleH) };
    for (let x = 0; x < sampleW; x++) _vfdCrtHaze.x[x] = 0.5 + 0.5 * Math.sin(x / sampleW * 5.1 + 0.7);
    for (let y = 0; y < sampleH; y++) _vfdCrtHaze.y[y] = 0.5 + 0.5 * Math.sin(y / sampleH * 3.9 + 2.1);
  }
  const hazeX = _vfdCrtHaze.x, hazeY = _vfdCrtHaze.y, hues = VFD_CRT_HUES, fill = VFD_CRT_FILL;
  const frame = Math.floor(now / 33.4), slow = Math.floor(now / 100), drift = (now * 0.03) % 256;
  const crawl = 36 * Math.sin(now / 1700);                                     // las franjas del relleno reptan
  // De vez en cuando el sincronismo se va: una banda de líneas se corre unos puntos durante un instante.
  const slot = Math.floor(now / 170);
  const tearOn = _vfdCrtNoise(1, 2, slot) < 0.07;
  const tearTop = tearOn ? Math.floor(_vfdCrtNoise(3, 4, slot) * sampleH) : -1;
  const tearEnd = tearOn ? tearTop + 4 + Math.floor(_vfdCrtNoise(5, 6, slot) * 16) : -1;
  const tearBy = 2 + Math.floor(_vfdCrtNoise(7, 8, slot) * 5);
  for (let y = 0; y < sampleH; y++) {
    const row = y * sampleW, even = !(y & 1);
    const shove = y >= tearTop && y < tearEnd ? tearBy : _vfdCrtNoise(7, y, frame) < 0.035 ? 1 : 0;
    const down = y < sampleH - 1 ? sampleW : 0;
    // Dos series de azar por línea: la nieve cambia en cada cuadro; el punteado, cada tres.
    let snow = (_vfdCrtNoise(11, y, frame) * 4294967296) | 0;
    let dots = (_vfdCrtNoise(13, y, slow) * 4294967296) | 0;
    let cr = 0, cb = 0, skip = false;
    for (let x = 0; x < sampleW; x++) {
      snow = (Math.imul(snow, 1664525) + 1013904223) | 0;
      dots = (Math.imul(dots, 22695477) + 1) | 0;
      if (!(x & 7)) skip = _vfdCrtNoise(x >> 3, y >> 1, frame >> 2) < (skip ? 0.5 : 0.014);   // un tramo de croma que salta
      const sx = x > shove ? x - shove : 0, idx = row + sx, L = lum[idx];
      const gx = lum[idx + (sx < sampleW - 1 ? 1 : 0)] - L, gy = lum[idx + down] - L;
      const e = ((gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy)) * gain;
      let r = 0, g = 0, b = 0;
      if (L > mid) {                                                         // relleno: el color sale de la luz
        const f = L >= hi ? 1 : (L - mid) * invSpan;
        let at = (f * 255 + crawl * f * (1 - f)) | 0;                        // el reptar se anula en los dos extremos: sin saltos
        if (skip) at += 72;
        at = (at > 255 ? at - 256 : at) * 3;
        const v = f < 0.2 ? f * 5 : 1;
        r = fill[at] * v; g = fill[at + 1] * v; b = fill[at + 2] * v;
        if (L > hi) {                                                        // luces: rosa quemado, con las rayas de la subportadora
          const burn = Math.min(1, (L - hi) * invBurn), s = burn < 0.2 ? burn * 5 : 1;
          if (x & 1) { g += s * (6 + 34 * burn); b += s * 10 * burn; }
          else { g += s * (92 + 78 * burn); b += s * (36 + 20 * burn); }
        }
      }
      if (e > E0) {                                                          // contorno en arcoíris
        const o = e >= E0 + 56 ? 1 : (e - E0) * invE;
        // Los bordes flojos solo prenden en una línea de cada dos y con huecos: salen punteados.
        if ((o > 0.6 || even) && (dots >>> 8) < (0.14 + 0.86 * o * o) * 16777216) {
          // El tono sale de la orientación del borde (el doble del ángulo): los dos lados de un trazo fino comparten color.
          const h3 = (((Math.atan2(gy, gx) * 81.49 + L * 0.5 + drift) | 0) & 255) * 3;
          const v = 0.5 + 0.5 * o, white = 34 * o;
          const er = hues[h3] * v + white, eg = hues[h3 + 1] * v + white, eb = hues[h3 + 2] * v + white;
          if (er > r) r = er; if (eg > g) g = eg; if (eb > b) b = eb;
        }
      }
      if (r + g + b < 20) {                                                  // negro de tubo, con su nieve y su velo
        const grain = (snow >>> 24) * 0.035, veil = hazeX[x] * hazeY[y];
        r = 3 + grain + veil * 24; g = 4 + grain * 0.8 + (1 - veil) * 8; b = 5 + grain + veil * 3;
        if ((snow & 0x7ff00) === 0) { const h3 = ((snow >>> 20) & 255) * 3; r = hues[h3] * 0.7; g = hues[h3 + 1] * 0.7; b = hues[h3 + 2] * 0.7; }   // una chispa suelta
      }
      // La croma llega tarde: la luminancia se queda en su sitio y el color se corre a la derecha.
      const Y = (r * 77 + g * 150 + b * 29) / 256;
      cr += (r - Y - cr) * 0.5; cb += (b - Y - cb) * 0.5;
      const o4 = (row + x) << 2;
      out[o4] = Y + cr; out[o4 + 1] = Y - 0.509 * cr - 0.194 * cb; out[o4 + 2] = Y + cb; out[o4 + 3] = 255;
    }
  }
  renderTarget.ctx.putImageData(new ImageData(out, sampleW, sampleH), 0, 0);
  // El tubo. El resplandor sale de una cadena de reducciones a la mitad: no depende de ctx.filter.
  if (!_vfdCrtGlow) _vfdCrtGlow = [0, 1, 2].map(() => { const canvas = document.createElement('canvas'); return { canvas, ctx: canvas.getContext('2d') }; });
  let from = renderTarget.canvas;
  for (let i = 0; i < 3; i++) {
    const glow = _vfdCrtGlow[i], w = Math.max(4, sampleW >> (i + 1)), h = Math.max(4, sampleH >> (i + 1));
    if (glow.canvas.width !== w || glow.canvas.height !== h) { glow.canvas.width = w; glow.canvas.height = h; }
    glow.ctx.globalCompositeOperation = 'copy';
    glow.ctx.imageSmoothingEnabled = true;
    glow.ctx.drawImage(from, 0, 0, w, h);
    from = glow.canvas;
  }
  const mask = _getVfdCrtMask(outW, outH, sampleH), ctx = targetCtx;
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(renderTarget.canvas, 0, 0, outW, outH);
  ctx.globalCompositeOperation = 'multiply';                                  // rejilla de fósforo y líneas de barrido
  let pattern = mask.patterns.get(ctx);
  if (!pattern) { pattern = ctx.createPattern(mask.cell, 'repeat'); mask.patterns.set(ctx, pattern); }
  if (pattern.setTransform) pattern.setTransform(new DOMMatrix([1, 0, 0, outH / (sampleH * mask.tall), 0, 0]));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, outW, outH);
  ctx.globalCompositeOperation = 'lighter';                                   // el fósforo se desborda
  ctx.globalAlpha = 0.3;
  ctx.drawImage(renderTarget.canvas, 0, 0, outW, outH);
  ctx.globalAlpha = 0.34;
  ctx.drawImage(_vfdCrtGlow[0].canvas, 0, 0, outW, outH);
  ctx.globalAlpha = 0.3;
  ctx.drawImage(_vfdCrtGlow[2].canvas, 0, 0, outW, outH);
  // La barra de zumbido: una franja algo más clara que baja despacio.
  const bar = ((now * 0.00009) % 1.4 - 0.2) * outH, tall = outH * 0.16;
  const hum = ctx.createLinearGradient(0, bar, 0, bar + tall);
  hum.addColorStop(0, 'rgba(210,225,255,0)'); hum.addColorStop(0.5, 'rgba(210,225,255,.05)'); hum.addColorStop(1, 'rgba(210,225,255,0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = hum;
  ctx.fillRect(0, bar, outW, tall);
  // El cristal curvo: las esquinas se apagan.
  ctx.globalCompositeOperation = 'source-over';
  const shade = ctx.createRadialGradient(outW / 2, outH / 2, Math.min(outW, outH) * 0.36, outW / 2, outH / 2, Math.hypot(outW, outH) * 0.56);
  shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.66)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, outW, outH);
  ctx.restore();
  targetCtx.imageSmoothingEnabled = false;
}
// ── VFD · NEÓN: fósforo sobre negro ─────────────────────────────────────────────────────
// Un tubo que solo enciende lo que tiene luz. El fondo es negro; lo iluminado se dibuja con líneas de
// barrido en zigzag (puntos que se ven), del violeta en la penumbra al naranja y al lima en lo más
// claro; la penumbra es polvo de puntos sueltos; los contornos van en violeta con el corazón casi
// blanco; y todo desborda en un halo magenta. Mismos niveles automáticos que CRT (por percentiles
// del cuadro, con inercia), en su propio estado.
const VFD_NEON_FILL = (() => {
  const stops = [[0, 74, 22, 255], [0.2, 206, 34, 255], [0.4, 255, 64, 160], [0.6, 255, 132, 64], [0.8, 255, 206, 66], [1, 198, 255, 86]];
  const table = new Uint8Array(256 * 3);
  for (let i = 0, k = 0; i < 256; i++) {
    const f = i / 255;
    while (k < stops.length - 2 && f > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1], t = Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0] || 1)));
    for (let c = 0; c < 3; c++) table[3 * i + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * t);
  }
  return table;
})();
let _vfdNeonLevel = null;
function _renderVfdNeon(lum, sampleW, sampleH, renderTarget, targetCtx, outW, outH, now) {
  const out = renderTarget.buffer, n = sampleW * sampleH, hist = _vfdCrtHist, fill = VFD_NEON_FILL;
  hist.fill(0);
  for (let i = 0; i < n; i += 3) hist[lum[i]]++;
  const total = Math.ceil(n / 3);
  let acc = 0, p2 = -1, p58 = -1, p97 = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (p2 < 0 && acc >= total * 0.02) p2 = v;
    if (p58 < 0 && acc >= total * 0.58) p58 = v;
    if (acc >= total * 0.97) { p97 = v; break; }
  }
  // Se enciende lo que pasa de «algo más que la mitad del cuadro»: siempre queda fondo negro.
  const wantLo = Math.max(44, Math.min(204, p58 + 8)), wantHi = Math.max(wantLo + 40, Math.min(250, p97));
  const wantGain = Math.min(2, 190 / Math.max(60, p97 - p2));
  let level = _vfdNeonLevel;
  const dt = level ? now - level.at : -1;
  if (!level || dt < 0 || dt > 900 || Math.abs(level.lo - wantLo) > 60) level = _vfdNeonLevel = { lo: wantLo, hi: wantHi, gain: wantGain, at: now };
  else { const k = 1 - Math.exp(-dt / 240); level.lo += (wantLo - level.lo) * k; level.hi += (wantHi - level.hi) * k; level.gain += (wantGain - level.gain) * k; level.at = now; }
  const lo = level.lo, hi = level.hi, inv = 1 / (hi - lo), gain = level.gain;
  const frame = Math.floor(now / 66.7), crawl = Math.floor(now / 190);          // las líneas bajan despacio; el polvo titila
  for (let y = 0; y < sampleH; y++) {
    const row = y * sampleW, down = y < sampleH - 1 ? sampleW : 0;
    let rnd = (_vfdCrtNoise(17, y, frame) * 4294967296) | 0;
    for (let x = 0; x < sampleW; x++) {
      rnd = (Math.imul(rnd, 1664525) + 1013904223) | 0;
      const idx = row + x, L = lum[idx], dice = rnd >>> 8;
      const gx = lum[idx + (x < sampleW - 1 ? 1 : 0)] - L, gy = lum[idx + down] - L;
      const e = ((gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy)) * gain;
      let r = 0, g = 0, b = 0;
      if (L > lo) {
        const f = L >= hi ? 1 : (L - lo) * inv;
        const zx = x % 6, line = (y + (zx < 3 ? zx : 5 - zx) + crawl) % 3;      // zigzag: 0 1 2 2 1 0
        // Lo más encendido lleva dos de cada tres líneas; el resto, una; la penumbra, solo polvo.
        const lit = f < 0.28 ? dice < f * 1.9 * 16777216 : (f > 0.66 ? line !== 1 : line === 0) && dice > 0.045 * 16777216;
        if (lit) { const at = ((f * 255) | 0) * 3, v = 0.6 + 0.4 * f; r = fill[at] * v; g = fill[at + 1] * v; b = fill[at + 2] * v; }
      }
      if (e > 24) {                                                            // contorno: violeta, con el corazón casi blanco
        const o = e >= 88 ? 1 : (e - 24) / 64, v = 0.45 + 0.55 * o;
        const er = (150 + 105 * o) * v, eg = (60 + 170 * o * o) * v, eb = 255 * v;
        if (o > 0.5 || dice < (0.2 + 0.8 * o) * 16777216) { if (er > r) r = er; if (eg > g) g = eg; if (eb > b) b = eb; }
      }
      const o4 = idx << 2;
      out[o4] = r; out[o4 + 1] = g; out[o4 + 2] = b; out[o4 + 3] = 255;
    }
  }
  renderTarget.ctx.putImageData(new ImageData(out, sampleW, sampleH), 0, 0);
  // El halo: la misma cadena de reducciones que CRT; la más ancha se tiñe de magenta.
  if (!_vfdCrtGlow) _vfdCrtGlow = [0, 1, 2].map(() => { const canvas = document.createElement('canvas'); return { canvas, ctx: canvas.getContext('2d') }; });
  let from = renderTarget.canvas;
  for (let i = 0; i < 3; i++) {
    const glow = _vfdCrtGlow[i], w = Math.max(4, sampleW >> (i + 1)), h = Math.max(4, sampleH >> (i + 1));
    if (glow.canvas.width !== w || glow.canvas.height !== h) { glow.canvas.width = w; glow.canvas.height = h; }
    glow.ctx.globalCompositeOperation = 'copy';
    glow.ctx.imageSmoothingEnabled = true;
    glow.ctx.drawImage(from, 0, 0, w, h);
    from = glow.canvas;
  }
  const wide = _vfdCrtGlow[2];
  wide.ctx.globalCompositeOperation = 'multiply';
  wide.ctx.fillStyle = 'rgb(255,84,240)';
  wide.ctx.fillRect(0, 0, wide.canvas.width, wide.canvas.height);
  const ctx = targetCtx;
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.imageSmoothingEnabled = false;                                           // los puntos se ven como puntos
  ctx.drawImage(renderTarget.canvas, 0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5; ctx.drawImage(_vfdCrtGlow[0].canvas, 0, 0, outW, outH);
  ctx.globalAlpha = 0.6; ctx.drawImage(_vfdCrtGlow[1].canvas, 0, 0, outW, outH);
  ctx.globalAlpha = 1; ctx.drawImage(wide.canvas, 0, 0, outW, outH);
  ctx.globalCompositeOperation = 'source-over';
  const shade = ctx.createRadialGradient(outW / 2, outH / 2, Math.min(outW, outH) * 0.4, outW / 2, outH / 2, Math.hypot(outW, outH) * 0.58);
  shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, outW, outH);
  ctx.restore();
  targetCtx.imageSmoothingEnabled = false;
}
// ── VFD · POLVO: polvo de fósforo sobre negro ───────────────────────────────────────────
// Casi todo es negro. La luz no se pinta: se espolvorea. Cada zona iluminada es una nube de puntos
// sueltos (tramado ordenado, más denso cuanta más luz) que va del azul al verde azulado; lo más
// claro se cierra en manchas naranjas; y los bordes son un hilo fino casi blanco con un fleco azul.
// Sin halo: los puntos son nítidos. Titila apenas (el umbral del tramado tiembla de cuadro a cuadro).
const VFD_DUST_FILL = (() => {
  const stops = [[0, 24, 40, 190], [0.3, 40, 96, 255], [0.52, 44, 196, 190], [0.68, 150, 220, 110], [0.8, 250, 196, 70], [1, 255, 150, 60]];
  const table = new Uint8Array(256 * 3);
  for (let i = 0, k = 0; i < 256; i++) {
    const f = i / 255;
    while (k < stops.length - 2 && f > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1], t = Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0] || 1)));
    for (let c = 0; c < 3; c++) table[3 * i + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * t);
  }
  return table;
})();
const VFD_DUST_BAYER = Uint8Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);
let _vfdDustLevel = null;
function _renderVfdDust(lum, sampleW, sampleH, renderTarget, targetCtx, outW, outH, now) {
  const out = renderTarget.buffer, n = sampleW * sampleH, hist = _vfdCrtHist, fill = VFD_DUST_FILL, bayer = VFD_DUST_BAYER;
  hist.fill(0);
  for (let i = 0; i < n; i += 3) hist[lum[i]]++;
  const total = Math.ceil(n / 3);
  let acc = 0, p2 = -1, p50 = -1, p98 = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (p2 < 0 && acc >= total * 0.02) p2 = v;
    if (p50 < 0 && acc >= total * 0.5) p50 = v;
    if (acc >= total * 0.98) { p98 = v; break; }
  }
  const wantLo = Math.max(36, Math.min(190, p50)), wantHi = Math.max(wantLo + 48, Math.min(252, p98));
  const wantGain = Math.min(2, 190 / Math.max(60, p98 - p2));
  let level = _vfdDustLevel;
  const dt = level ? now - level.at : -1;
  if (!level || dt < 0 || dt > 900 || Math.abs(level.lo - wantLo) > 60) level = _vfdDustLevel = { lo: wantLo, hi: wantHi, gain: wantGain, at: now };
  else { const k = 1 - Math.exp(-dt / 240); level.lo += (wantLo - level.lo) * k; level.hi += (wantHi - level.hi) * k; level.gain += (wantGain - level.gain) * k; level.at = now; }
  const lo = level.lo, inv = 1 / (level.hi - lo), gain = level.gain;
  const frame = Math.floor(now / 83.4);
  for (let y = 0; y < sampleH; y++) {
    const row = y * sampleW, down = y < sampleH - 1 ? sampleW : 0, by = (y & 3) << 2;
    let rnd = (_vfdCrtNoise(23, y, frame) * 4294967296) | 0;
    for (let x = 0; x < sampleW; x++) {
      rnd = (Math.imul(rnd, 1664525) + 1013904223) | 0;
      const idx = row + x, L = lum[idx];
      const gx = lum[idx + (x < sampleW - 1 ? 1 : 0)] - L, gy = lum[idx + down] - L;
      const e = ((gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy)) * gain;
      let r = 0, g = 0, b = 0;
      if (L > lo) {
        const f = L >= level.hi ? 1 : (L - lo) * inv;
        // polvo: se enciende si la luz supera el umbral del tramado (que tiembla un poco); lo más claro, siempre
        const th = (bayer[by + (x & 3)] + ((rnd >>> 28) - 8) * 0.14 + 0.5) / 16;
        if (f > 0.82 || f * f * 0.9 > th) { const at = ((f * 255) | 0) * 3; r = fill[at]; g = fill[at + 1]; b = fill[at + 2]; }
      }
      if (e > 30) {                                                            // borde: hilo casi blanco; el borde flojo, fleco azul punteado
        const o = e >= 110 ? 1 : (e - 30) / 80;
        if (o > 0.45) { const v = 0.55 + 0.45 * o; r = 255 * v; g = (196 + 40 * o) * v; b = (206 + 36 * o) * v; }
        else if (((rnd >>> 8) & 3) === 0 && b < 200) { r = 46; g = 96; b = 255; }
      }
      const o4 = idx << 2;
      out[o4] = r; out[o4 + 1] = g; out[o4 + 2] = b; out[o4 + 3] = 255;
    }
  }
  renderTarget.ctx.putImageData(new ImageData(out, sampleW, sampleH), 0, 0);
  const ctx = targetCtx;
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.imageSmoothingEnabled = false;                                           // cada punto, un punto
  ctx.drawImage(renderTarget.canvas, 0, 0, outW, outH);
  ctx.restore();
  targetCtx.imageSmoothingEnabled = false;
}
function _renderVfdCore(source, srcW, srcH, targetCtx, mirror, options = {}) {
  const sampleW = Math.max(32, options.sampleW || DSI_W);
  const sampleH = Math.max(32, options.sampleH || DSI_H);
  const outW = Math.max(1, Math.round(options.outW || targetCtx.canvas?.width || OUT_W));
  const outH = Math.max(1, Math.round(options.outH || targetCtx.canvas?.height || OUT_H));
  // STD, THRML, CRT, NEÓN y POLVO en la gráfica (vfd.js) si la hay; si no, el procesador de aquí abajo.
  if (window.flipVfd && flipVfd.render(source, srcW, srcH, targetCtx, mirror, renderVariant(), { now: options.now ?? performance.now(), sampleW, sampleH, outW, outH, pal: vfdCustomPal || VFD_PALETTES[vfdActivePal] || VFD_PALETTES[0] })) return;
  const renderTarget = _getVfdRenderTarget(sampleW, sampleH);
  const sampleCtx = renderTarget.ctx;
  const outBuf = renderTarget.buffer;
  const [sx, sy, sw, sh] = cropCoordsForDims(srcW, srcH, sampleW, sampleH);
  sampleCtx.save();
  sampleCtx.clearRect(0, 0, sampleW, sampleH);
  if (mirror) { sampleCtx.translate(sampleW, 0); sampleCtx.scale(-1, 1); }
  sampleCtx.drawImage(source, sx, sy, sw, sh, 0, 0, sampleW, sampleH);
  sampleCtx.restore();
  const { data: src } = sampleCtx.getImageData(0, 0, sampleW, sampleH);
  const lum = _fillCamLumBuf(src, sampleW, sampleH);

  if (renderVariant() === 'CRT') {
    _renderVfdCrt(lum, sampleW, sampleH, renderTarget, targetCtx, outW, outH, options.now ?? performance.now());
    return;
  }
  if (renderVariant() === 'NEON') {
    _renderVfdNeon(lum, sampleW, sampleH, renderTarget, targetCtx, outW, outH, options.now ?? performance.now());
    return;
  }
  if (renderVariant() === 'DUST') {
    _renderVfdDust(lum, sampleW, sampleH, renderTarget, targetCtx, outW, outH, options.now ?? performance.now());
    return;
  }
  if (renderVariant() === 'REAC' && window.renderReaccion) {                      // docs/reaccion.js
    renderReaccion(lum, sampleW, sampleH, renderTarget, targetCtx, outW, outH, options.now ?? performance.now());
    return;
  }
  if (renderVariant() === 'THRML') {
    let minG = 255, maxG = 0;
    for (let i = 0; i < lum.length; i++) {
      if (lum[i] < minG) minG = lum[i];
      if (lum[i] > maxG) maxG = lum[i];
    }
    // Autorrango con inercia, como el de una cámara térmica: un objeto que entra no hace parpadear el resto.
    let span = thermalRanges.get(targetCtx);
    // Un corte de escena reajusta de golpe; los cambios graduales se siguen con inercia.
    if (!span || Math.abs(minG - span.min) > 48 || Math.abs(maxG - span.max) > 48) thermalRanges.set(targetCtx, span = { min: minG, max: maxG });
    span.min += (minG - span.min) * 0.18; span.max += (maxG - span.max) * 0.18;
    minG = span.min; maxG = span.max;
    const range = maxG - minG || 1;
    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        const idx = y * sampleW + x;
        const i = idx << 2;
        const norm = lum[idx] + (Math.min(1, range/56)) * ((lum[idx] - minG) * 255 / range - lum[idx]);
        const left = x ? lum[idx - 1] : lum[idx];
        const up = y ? lum[idx - sampleW] : lum[idx];
        const edge = (Math.abs(lum[idx] - left) + Math.abs(lum[idx] - up)) * 0.52;
        let therm = norm * 0.86 + edge * 1.05;
        if (norm > 180) therm += 16;
        therm = Math.max(0, Math.min(255, therm));
        let band;
        if      (therm < 24) band = 0;
        else if (therm < 58) band = 1;
        else if (therm < 96) band = 2;
        else if (therm < 148) band = 3;
        else if (therm < 198) band = 4;
        else if (therm < 234) band = 5;
        else                  band = 6;
        if (edge > 42 && band < THRML_COLS.length - 1) band += 1;
        const c = THRML_COLS[Math.min(THRML_COLS.length - 1, band)];
        outBuf[i] = c[0]; outBuf[i + 1] = c[1]; outBuf[i + 2] = c[2]; outBuf[i + 3] = 255;
      }
    }
    sampleCtx.putImageData(new ImageData(outBuf, sampleW, sampleH), 0, 0);
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.drawImage(renderTarget.canvas, 0, 0, outW, outH);
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'screen';
    targetCtx.globalAlpha = 0.08;
    drawBlurred(targetCtx, renderTarget.canvas, 1, outW, outH);
    targetCtx.restore();
    targetCtx.drawImage(_getVfdThermalOverlayCanvas(outW, outH), 0, 0, outW, outH);
    return;
  }

  const cols = _getVfdStdCols();
  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = y * sampleW + x;
      const i = idx << 2;
      const bayer = VFD_B8[((y & 7) << 3) | (x & 7)];
      const ditLum = Math.max(0, Math.min(255, lum[idx] + (bayer >> 2) - 32));
      let band;
      if      (ditLum < 42) band = 0;
      else if (ditLum < 100) band = 1;
      else if (ditLum < 160) band = 2;
      else if (ditLum < 210) band = 3;
      else if (ditLum < 235) band = 4;
      else                   band = 5;
      const c = cols[band];
      outBuf[i] = c[0]; outBuf[i + 1] = c[1]; outBuf[i + 2] = c[2]; outBuf[i + 3] = 255;
    }
  }
  sampleCtx.putImageData(new ImageData(outBuf, sampleW, sampleH), 0, 0);
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(renderTarget.canvas, 0, 0, outW, outH);
  targetCtx.save();
  targetCtx.globalCompositeOperation = 'screen';
  targetCtx.globalAlpha = 0.34;
  drawBlurred(targetCtx, renderTarget.canvas, 4, outW, outH);
  targetCtx.globalAlpha = 0.16;
  drawBlurred(targetCtx, renderTarget.canvas, 1.6, outW, outH);
  targetCtx.globalAlpha = 1;
  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.restore();
  targetCtx.drawImage(_getVfdOverlayCanvas(outW, outH), 0, 0, outW, outH);
}
function renderVFD(source, srcW, srcH, targetCtx, mirror, now) {
  _renderVfdCore(source, srcW, srcH, targetCtx, mirror, { now });
}
