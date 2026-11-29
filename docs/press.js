// FLIP · PRENSA: semitono de imprenta.
//
// La imagen se separa en planchas de tinta y cada plancha se tira con su trama de puntos girada:
// cian a 15°, magenta a 75°, amarillo a 0° y negro a 45°, que juntas hacen la roseta de una
// revista vista de cerca. Tres tiradas:
//   · CMYK    cuatricromía sobre papel estucado.
//   · DIARIO  una sola tinta negra, trama gruesa, papel prensa.
//   · RISO    dos tintas planas que se pisan (duplicadora de fanzine).
// Todo se hace en la gráfica, en dos pasadas:
//   1 · la cámara se reduce a unas dos muestras y media por punto (así el punto lo dibuja el tono y
//       no el ruido del sensor), se pasa a luz lineal y ahí mismo se separa: cada píxel de esta
//       imagen chica guarda cuánta tinta lleva cada plancha. Separar a esta resolución cuesta poco,
//       y por eso la separación puede ser la de verdad: un modelo de la imprenta que se invierte.
//   2 · un sombreador pinta papel y tinta a la resolución de salida.
// El modelo es el de Neugebauer con las coberturas de Demichel: con tramas giradas, cada pedazo de
// papel queda limpio o bajo una de las combinaciones de tintas (16 en cuatricromía), y lo que el
// ojo ve de lejos es la media, en luz, de esas combinaciones según su área. En cuatricromía, los
// colores de las combinaciones salen de la caracterización de la norma de offset en estucado
// (ISO 12647-2), relativos al papel.
// Encima va la ganancia óptica (Yule-Nielsen): parte de la luz que entra por el papel limpio viaja
// por dentro de la hoja y sale junto a un punto, filtrada por su tinta. Se pinta así: cada píxel
// recibe la luz filtrada por la tinta de su sitio y, en parte, por la del punto vecino difuminado
// hasta donde llega esa luz; el papel pegado a cada punto se tiñe, el centro de un hueco grande
// queda limpio y el tono sale más oscuro de lo que dice el área. El papel prensa, poroso, la
// esparce más lejos que el estucado. La tabla del punto descuenta esa ganancia —medida sobre este
// mismo punto, con la misma fórmula del sombreador— igual que la curva de compensación de una
// prensa calibrada; la separación trabaja con la cobertura que se ve. La ganancia mecánica (el
// punto que se aplasta al imprimir) queda compensada del mismo modo: a esta escala mide fracciones
// de píxel y no se dibuja.
// El punto es «euclídeo»: redondo en las luces, damero a medio tono y agujero redondo en las
// sombras.
//
//   renderPress(fuente, anchoFuente, altoFuente, ctx2d, espejo, variante, { dot, ink, paper, register, pair })
// devuelve false si no hay gráfica (quien llama pinta otra cosa).
(function () {
  'use strict';

  // ── Color ──
  const toLin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  const LUM = [0.2126, 0.7152, 0.0722];
  const lum = v => LUM[0] * v[0] + LUM[1] * v[1] + LUM[2] * v[2];
  // CIELAB (D50) a sRGB lineal, con adaptación de Bradford a D65.
  function labToLin([L, a, b]) {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const f = t => t * t * t > 0.008856 ? t * t * t : (t - 16 / 116) / 7.787;
    const X = 0.96422 * f(fx), Y = f(fy), Z = 0.82521 * f(fz);
    const X2 = 0.9555766 * X - 0.0230393 * Y + 0.0631636 * Z, Y2 = -0.0282895 * X + 1.0099416 * Y + 0.0210077 * Z, Z2 = 0.0122982 * X - 0.0204830 * Y + 1.3299098 * Z;
    return [3.2404542 * X2 - 1.5371385 * Y2 - 0.4985314 * Z2, -0.9692660 * X2 + 1.8760108 * Y2 + 0.0415560 * Z2, 0.0556434 * X2 - 0.2040259 * Y2 + 1.0572252 * Z2];
  }

  // ── Papel ──
  // sigma: hasta dónde llega la luz que viaja por dentro de la hoja, en fracción de celda.
  // w: qué parte de la luz viaja así (el resto sale por donde entró).
  // t: transmisión de una tinta típica de la tirada, con la que se mide la ganancia para la tabla.
  // Con esto la ganancia óptica al 50 % sale de unos 3 puntos en estucado, 5 en papel prensa y 4 en
  // el de duplicadora (la ganancia total de la norma, con la mecánica, es de 14 y 26 puntos).
  const PAPER = [
    { sigma: 0.2, w: 0.5, t: 0.1 },              // CMYK: estucado
    { sigma: 0.3, w: 0.6, t: 0 },                // DIARIO: papel prensa (t: la de su negro, abajo)
    { sigma: 0.25, w: 0.5, t: 0.15 },            // RISO: papel de duplicadora, sin estucar
  ];

  // ── Cuatricromía en estucado ──
  // Sólidos y sobreimpresiones de la norma (L*, a*, b* en D50, fondo blanco). Fuera de la gama de
  // la pantalla (el cian no cabe en sRGB) se recorta al canal más bajo que se puede mostrar.
  const OFFSET = { paper: [95, 0, -2], C: [55, -37, -50], M: [48, 74, -3], Y: [89, -5, 93], K: [16, 0, 0], CM: [24, 22, -46], CY: [50, -65, 27], MY: [47, 68, 48], CMY: [23, 0, 0] };
  const SURFACE = 0.01;            // lo que refleja la propia película de tinta: por eso el negro rico se queda en densidad ≈ 1,9
  const TAC = 3.5;                 // tinta total máxima en estucado, en pliego (350 %)
  const GCR = [0.12, 1.1];         // el negro entra a partir de este gris (fracción del recorrido de densidad) y con esta curva
  const offset = (() => {
    const paper = labToLin(OFFSET.paper);
    const rel = k => labToLin(OFFSET[k]).map((v, i) => Math.min(1, Math.max(0.002, v / paper[i])));
    const K = rel('K');
    // Esquinas del cubo de Demichel en orden c + 2m + 4y; con negro encima, la misma esquina por el negro.
    const P = [[1, 1, 1], rel('C'), rel('M'), rel('CM'), rel('Y'), rel('CY'), rel('MY'), rel('CMY')];
    const PK = P.map(p => p.map((v, i) => SURFACE + (1 - SURFACE) * v * (K[i] - SURFACE) / (1 - SURFACE)));
    return { P, PK, Q: P.map(p => p.map(Math.sqrt)), QK: PK.map(p => p.map(Math.sqrt)) };
  })();
  // Reflectancia media, relativa al papel, de unas coberturas [c, m, y, k] (las que se ven).
  function offsetForward([c, m, y, k]) {
    const { P, PK } = offset, mx = (a, b, t) => a + (b - a) * t;
    return [0, 1, 2].map(ch => {
      const q = P.map((p, j) => mx(p[ch], PK[j][ch], k));
      return mx(mx(mx(q[0], q[1], c), mx(q[2], q[3], c), m), mx(mx(q[4], q[5], c), mx(q[6], q[7], c), m), y);
    });
  }
  // Negro rico: K 100 + C 90 M 80 Y 80, justo el tope de tinta (densidad 1,94; el negro solo da 1,62).
  // Es lo más oscuro que se tira: el negro de la cámara va ahí.
  const RICH = offsetForward([0.9, 0.8, 0.8, 1]);
  // Negro de rotativa en papel prensa: densidad ≈ 1,45 (refleja un 3,5 % de lo que refleja el papel),
  // apenas cálido. Un negro de periódico de verdad se queda en 1,0–1,2; aquí se carga un poco más
  // para que una sombra llena siga leyéndose como tinta llena.
  const NEWS_K = [0.037, 0.035, 0.033];
  PAPER[1].t = Math.sqrt(lum(NEWS_K));

  const f6 = v => (Math.abs(v) < 1e-7 ? 0 : v).toFixed(6);
  const vec3 = v => 'vec3(' + v.map(f6).join(', ') + ')';
  const consts = (name, list) => list.map((v, i) => 'const vec3 ' + name + i + ' = ' + vec3(v) + ';').join('\n');
  const args = name => [0, 1, 2, 3, 4, 5, 6, 7].map(i => name + i).join(', ');

  const VERT = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const HEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
    + 'const vec3 LUM = ' + vec3(LUM) + ';\n'
    + 'vec3 toLin(vec3 c) { return mix(c * (1.0 / 12.92), pow((c + 0.055) * (1.0 / 1.055), vec3(2.4)), step(0.04045, c)); }\n'
    + 'vec3 toSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }\n'
    + 'vec3 tri(vec3 p0, vec3 p1, vec3 p2, vec3 p3, vec3 p4, vec3 p5, vec3 p6, vec3 p7, vec3 x) {'
    + ' return mix(mix(mix(p0, p1, x.x), mix(p2, p3, x.x), x.y), mix(mix(p4, p5, x.x), mix(p6, p7, x.x), x.y), x.z); }\n';

  // Pasada 1: recorte, espejo, reducción con cuatro tomas en luz lineal y separación.
  const DOWN = mode => HEAD + '#define MODE ' + mode + '\n' + (mode === 0 ? [
    consts('P', offset.P), consts('PK', offset.PK),
    'const vec3 BLACK = ' + vec3(RICH) + ';',
    'const float DMAX = ' + f6(-Math.log(Math.max(...RICH))) + ', TAC = ' + f6(TAC) + ', G0 = ' + f6(GCR[0]) + ', GP = ' + f6(GCR[1]) + ';',
    // El cubo de Demichel en unas coberturas (c, m, y), con sus derivadas respecto de cada una.
    `void tri3(vec3 p0, vec3 p1, vec3 p2, vec3 p3, vec3 p4, vec3 p5, vec3 p6, vec3 p7, vec3 x, out vec3 v, out vec3 dc, out vec3 dm, out vec3 dy) {
      vec3 a = mix(p0, p1, x.x), b = mix(p2, p3, x.x), d = mix(p4, p5, x.x), e = mix(p6, p7, x.x);
      vec3 f = mix(a, b, x.y), g = mix(d, e, x.y);
      v = mix(f, g, x.z); dy = g - f; dm = mix(b - a, e - d, x.z);
      dc = mix(mix(p1 - p0, p3 - p2, x.y), mix(p5 - p4, p7 - p6, x.y), x.z);
    }
    // Separación: el negro según la componente gris (GCR) y cian, magenta y amarillo por Newton
    // sobre el logaritmo de la reflectancia que da el modelo, hasta igualar la de la cámara.
    vec4 separate(vec3 t) {
      vec3 r = BLACK + (1.0 - BLACK) * t;          // el negro de la cámara va al negro rico (compensación de punto negro)
      vec3 lr = log(r);
      float g = min(-lr.x, min(-lr.y, -lr.z)) / DMAX;
      float k = pow(clamp((g - G0) / (1.0 - G0), 0.0, 1.0), GP);
      vec3 p0 = mix(P0, PK0, k), p1 = mix(P1, PK1, k), p2 = mix(P2, PK2, k), p3 = mix(P3, PK3, k), p4 = mix(P4, PK4, k), p5 = mix(P5, PK5, k), p6 = mix(P6, PK6, k), p7 = mix(P7, PK7, k);
      vec3 x = clamp(1.0 - r, 0.0, 1.0);
      for (int i = 0; i < 5; i++) {
        vec3 v, dc, dm, dy;
        tri3(p0, p1, p2, p3, p4, p5, p6, p7, x, v, dc, dm, dy);
        vec3 inv = 1.0 / max(v, 1e-5), F = log(max(v, 1e-5)) - lr, a1 = dc * inv, a2 = dm * inv, a3 = dy * inv;
        vec3 c23 = cross(a2, a3);
        float det = dot(a1, c23);
        if (abs(det) > 1e-6) x = clamp(x - vec3(dot(F, c23), dot(a1, cross(F, a3)), dot(a1, cross(a2, F))) / det, 0.0, 1.0);
      }
      float cmy = x.x + x.y + x.z;
      if (cmy + k > TAC) x *= (TAC - k) / cmy;
      return vec4(x, k);
    }`].join('\n') : mode === 1
    // Una tinta: el gris de la cámara, llevado al recorrido que tiene el negro en papel prensa
    // (reflectancia SK + (1 − SK)·Y), pide una cobertura de exactamente 1 − Y.
    ? 'vec4 separate(vec3 t) { return vec4(1.0 - dot(t, LUM), 0.0, 0.0, 1.0); }' : [
    'uniform vec3 uDA; uniform vec3 uDB; uniform vec2 uSe; uniform vec2 uKnee;',
    'const vec3 WT = vec3(0.3, 0.55, 0.15);',
    // Dos tintas: mínimos cuadrados no negativos en densidad (Beer-Lambert), con más peso donde el
    // ojo ve el tono; luego cada fracción de densidad se pasa a cobertura.
    `vec4 separate(vec3 t) {
      t = max(t, 0.004);
      vec3 D = -log(t);
      // Lo más oscuro que dan las dos tintas juntas: más allá, el tono se comprime en vez de cortarse.
      float dt = -log(dot(t, LUM));
      if (dt > uKnee.x + 0.02) { float span = max(uKnee.y - uKnee.x, 0.01); D *= (uKnee.x + span * (1.0 - exp(-(dt - uKnee.x) / span))) / dt; }
      D = min(D, 3.506558);                        // ninguna tinta pasa de esa densidad (refleja un 3 %) en un canal
      vec3 wa = WT * uDA, wb = WT * uDB;
      float aa = dot(wa, uDA), ab = dot(wa, uDB), bb = dot(wb, uDB), ad = dot(wa, D), bd = dot(wb, D);
      vec2 c[8];
      c[0] = vec2(0.0); c[1] = vec2(1.0, 0.0); c[2] = vec2(0.0, 1.0); c[3] = vec2(1.0, 1.0);
      c[4] = vec2(clamp(ad / aa, 0.0, 1.0), 0.0); c[5] = vec2(0.0, clamp(bd / bb, 0.0, 1.0));
      c[6] = vec2(clamp((ad - ab) / aa, 0.0, 1.0), 1.0); c[7] = vec2(1.0, clamp((bd - ab) / bb, 0.0, 1.0));
      float det = aa * bb - ab * ab;
      vec2 best = det > 1e-6 ? clamp(vec2(bb * ad - ab * bd, aa * bd - ab * ad) / det, 0.0, 1.0) : vec2(0.0);
      float be = best.x * best.x * aa + 2.0 * best.x * best.y * ab + best.y * best.y * bb - 2.0 * (best.x * ad + best.y * bd);
      for (int i = 0; i < 8; i++) {
        vec2 s = c[i];
        float e = s.x * s.x * aa + 2.0 * s.x * s.y * ab + s.y * s.y * bb - 2.0 * (s.x * ad + s.y * bd);
        if (e < be - 1e-6) { be = e; best = s; }
      }
      // Cobertura de cada tinta sola que da su densidad pedida (tinta S en una fracción x: S^x).
      return vec4((1.0 - pow(uSe, best)) / (1.0 - uSe), 0.0, 1.0);
    }`].join('\n')) + `
    uniform sampler2D uSrc; uniform vec4 uCrop; uniform vec2 uStep; varying vec2 vUv;
    void main() {
      vec2 uv = uCrop.xy + vUv * uCrop.zw;
      vec3 c = toLin(texture2D(uSrc, uv + uStep * vec2(-0.25, -0.25)).rgb) + toLin(texture2D(uSrc, uv + uStep * vec2(0.25, -0.25)).rgb)
             + toLin(texture2D(uSrc, uv + uStep * vec2(-0.25, 0.25)).rgb) + toLin(texture2D(uSrc, uv + uStep * vec2(0.25, 0.25)).rgb);
      gl_FragColor = separate(clamp(c * 0.25, 0.0, 1.0));
    }`;

  const rot = deg => { const a = deg * Math.PI / 180; return 'vec2(' + Math.cos(a).toFixed(6) + ', ' + Math.sin(a).toFixed(6) + ')'; };
  // Pasada 2: papel y planchas.
  const PRINT = mode => HEAD + '#define MODE ' + mode + '\n'
    + 'const float SIGMA = ' + f6(PAPER[mode].sigma) + ', CAP = ' + f6(Math.PI * PAPER[mode].sigma ** 2) + ', W = ' + f6(PAPER[mode].w) + ', ROW = ' + f6((mode + 0.5) / 3) + ';\n'
    + (mode === 0 ? [consts('P', offset.P), consts('Q', offset.Q), consts('QK', offset.QK),
      'const vec3 KOVER = ' + vec3(offset.PK[0].map(v => (v - SURFACE) / (1 - SURFACE))) + '; const float SURF = ' + f6(SURFACE) + ';'].join('\n')
      : mode === 1 ? 'const vec3 SK = ' + vec3(NEWS_K) + ';'
      : 'uniform vec3 uSA; uniform vec3 uSB; uniform vec3 uSAB;') + `
    uniform sampler2D uImg; uniform sampler2D uLut; uniform sampler2D uFibre;
    uniform vec2 uRes; uniform float uCell; uniform float uGamma; uniform float uReg; uniform float uUnit;
    uniform vec3 uPaper; uniform vec3 uGrain;
    vec4 img(vec2 p) { return texture2D(uImg, clamp(p / uRes, 0.0, 1.0)); }
    // Cuánta tinta deja una plancha en este píxel (0 papel, 1 tinta) y, en el segundo número, cuánta
    // ve la luz que viaja por dentro de la hoja: el punto, más un halo que se apaga a SIGMA de celda.
    vec2 plate(vec2 p, vec2 cs, float amount, float rough) {
      amount = pow(clamp(amount, 0.0, 1.0), uGamma);
      vec2 q = vec2(cs.x * p.x + cs.y * p.y, cs.x * p.y - cs.y * p.x) * (6.2831853 / uCell);
      vec2 w = cos(q);
      float spot = 0.5 + 0.25 * (w.x + w.y);
      vec4 lut = texture2D(uLut, vec2(amount * 0.99609375 + 0.001953125, ROW));   // umbral y área de verdad del punto
      // Sin tinta o tinta llena: umbral bien fuera del punto (si no, el borde suavizado deja
      // motas en el centro de cada celda o agujeritos en un sólido).
      float th = amount <= 0.0 ? 2.0 : amount >= 1.0 ? -1.0 : lut.r * 1.02 - 0.01, area = lut.a;
      th += rough * clamp(area * 12.0, 0.0, 1.0) * clamp((1.0 - area) * 12.0, 0.0, 1.0);
      float d = (spot - th) / max(1.5707963 / uCell * sqrt(max(2.0 - dot(w, w), 0.0)), 1e-4);   // distancia al borde, en píxeles
      float ink = clamp(0.5 + d / 1.25, 0.0, 1.0);
      float halo = smoothstep(-SIGMA * uCell, SIGMA * uCell, d);
      // Un punto más chico que lo que recorre la luz no tiñe más de lo que tiene de tinta (ni un agujero aclara más).
      halo = area < 0.5 ? halo * min(1.0, area / CAP) : 1.0 - (1.0 - halo) * min(1.0, (1.0 - area) / CAP);
      return vec2(ink, max(ink, halo));
    }
    void main() {
      vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
      vec2 g = p / uUnit;
      // Papel: fibras sueltas (a media unidad por texel) y la «formación», las nubes de pasta de la
      // hoja, a escala de milímetros. Las dos oscurecen o aclaran el papel por multiplicación, así
      // que bajo la tinta apenas se notan: el negro sigue negro.
      float fib = texture2D(uFibre, g * (1.0 / 256.0)).r - 0.5;
      float cloud = texture2D(uFibre, g * (1.0 / 1536.0) + vec2(0.31, 0.67)).a - 0.5;
      vec3 paper = uPaper * (1.0 + uGrain.x * fib + uGrain.y * cloud);
      // La tinta corre por la fibra: el borde del punto sigue la hoja.
      float rough = (fib + 0.6 * cloud) * uGrain.z;
      // Entintado desigual a lo largo del pliego y moteado donde la hoja chupa más: grosor de la
      // película de tinta, que cambia la densidad (no el área del punto).
      float load = 1.0 + 0.04 * sin(g.x * 0.011 + sin(g.y * 0.017) * 2.0) + 1.6 * uGrain.y * cloud;
      vec3 Pp, Ts;
    #if MODE == 0
      vec2 pc = p + uReg * vec2(-1.0, -0.45), pm = p + uReg * vec2(0.85, 0.5), py = p + uReg * vec2(0.15, -0.8);
      vec2 c = plate(pc, ${rot(15)}, img(pc).x, rough), m = plate(pm, ${rot(75)}, img(pm).y, rough);
      vec2 y = plate(py, ${rot(0)}, img(py).z, rough), k = plate(p, ${rot(45)}, img(p).w, rough);
      // La combinación de tintas que cae en este píxel, y la que ve la luz que llega de alrededor.
      Pp = tri(${args('P')}, vec3(c.x, m.x, y.x));
      Pp = mix(Pp, SURF + (1.0 - SURF) * KOVER * Pp, k.x);
      vec3 soft = vec3(c.y, m.y, y.y);
      Ts = mix(tri(${args('Q')}, soft), tri(${args('QK')}, soft), k.y);
    #elif MODE == 1
      vec2 k = plate(p, ${rot(45)}, img(p).x, rough * 1.4);
      Pp = mix(vec3(1.0), SK, k.x);
      Ts = mix(vec3(1.0), sqrt(SK), k.y);
    #else
      vec2 pa = p + (uReg + 0.7 * uUnit) * vec2(-1.0, -0.45), pb = p + (uReg + 0.7 * uUnit) * vec2(0.85, 0.5);
      vec2 a = plate(pa, ${rot(15)}, img(pa).x, rough * 1.6), b = plate(pb, ${rot(75)}, img(pb).y, rough * 1.6);
      Pp = mix(mix(vec3(1.0), uSA, a.x), mix(uSB, uSAB, a.x), b.x);
      Ts = mix(mix(vec3(1.0), sqrt(uSA), a.y), mix(sqrt(uSB), sqrt(uSAB), a.y), b.y);
    #endif
      // La luz entra y sale: pasa una vez por la tinta de su sitio y otra por la de donde sale, que
      // para la parte que viajó por dentro de la hoja es la del alrededor.
      vec3 T = sqrt(Pp);
      T *= mix(vec3(1.0), T, load - 1.0);          // más o menos película de tinta: T^load, a primer orden
      gl_FragColor = vec4(toSrgb(paper * T * mix(T, Ts, W)), 1.0);
    }`;

  const MODES = { CMYK: 0, DIARIO: 1, RISO: 2 };
  // Pares de tinta de RISO: la oscura dibuja, la viva colorea. Cada color es el de la tinta a
  // tinta llena sobre papel blanco.
  const PAIRS = [
    { id: 'AZUL·ROSA', a: [0.0, 0.47, 0.75], b: [1.0, 0.28, 0.69] },
    { id: 'NEGRO·ROJO', a: [0.12, 0.11, 0.11], b: [1.0, 0.36, 0.33] },
    { id: 'VERDE·NARANJA', a: [0.0, 0.42, 0.47], b: [1.0, 0.46, 0.18] },
    { id: 'LILA·AMARILLO', a: [0.40, 0.29, 0.62], b: [1.0, 0.89, 0.0] },
  ];
  // Lo que el sombreador necesita de cada par: sólidos relativos, densidades y la rodilla del tono.
  const TRAP = 0.92;               // la segunda tinta agarra algo menos sobre la primera, fresca
  const risoInks = pair => {
    const SA = pair.a.map(toLin).map(v => Math.max(v, 0.004)), SB = pair.b.map(toLin).map(v => Math.max(v, 0.004));
    const SAB = SA.map((v, i) => v * Math.pow(SB[i], TRAP));
    const DA = SA.map(v => -Math.log(Math.max(v, 0.03))), DB = SB.map(v => -Math.log(Math.max(v, 0.03)));
    const WT = [0.3, 0.55, 0.15], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return { SA, SB, SAB, DA, DB, Se: [Math.exp(-dot(WT, DA)), Math.exp(-dot(WT, DB))], knee: [Math.max(-Math.log(lum(SA)), -Math.log(lum(SB))), -Math.log(lum(SAB))] };
  };
  const RISO_INKS = PAIRS.map(risoInks);

  let canvas = null, gl = null, failed = false, lost = 0, res = null, lutCache = null, fibreCache = null;
  const last = { mode: '', w: 0, h: 0, cell: 0, fw: 0, fh: 0 };

  // La tabla del punto, una fila por papel: para cada cobertura que se quiere ver, el umbral de la
  // función de punto y el área que de verdad lleva tinta. Se mide pintando una celda con la misma
  // fórmula del sombreador (borde suavizado de 1,25 px en una celda de 9 px, halo de la luz
  // esparcida) y viendo cuánto oscurece cada área; luego se invierte.
  function lutBytes() {
    if (lutCache) return lutCache;
    const n = 48, N = n * n, spot = new Float32Array(N), grad = new Float32Array(N);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const cx = Math.cos(2 * Math.PI * (x + 0.5) / n), cy = Math.cos(2 * Math.PI * (y + 0.5) / n);
      spot[y * n + x] = 0.5 + 0.25 * (cx + cy);
      grad[y * n + x] = Math.PI / 2 * Math.sqrt(Math.max(2 - cx * cx - cy * cy, 0));   // por celda
    }
    const sorted = Float32Array.from(spot).sort();
    const thOf = a => a <= 0 ? 2 : a >= 1 ? -1 : sorted[Math.min(N - 1, Math.max(0, Math.round((1 - a) * (N - 1))))];
    const smooth = (e, x) => { const s = Math.min(1, Math.max(0, (x + e) / (2 * e))); return s * s * (3 - 2 * s); };
    const out = new Uint8Array(256 * 3 * 2), cell = 9, steps = 160;
    PAPER.forEach(({ sigma, w, t }, row) => {
      const S = t * t, cap = Math.PI * sigma * sigma, seen = new Float64Array(steps + 1);
      for (let k = 0; k <= steps; k++) {
        const a = k / steps, th = thOf(a);
        let sum = 0;
        for (let i = 0; i < N; i++) {
          const d = (spot[i] - th) / Math.max(grad[i], 1e-4 * cell);     // en celdas
          const ink = Math.min(1, Math.max(0, 0.5 + d * cell / 1.25));
          let halo = smooth(sigma, d);
          halo = a < 0.5 ? halo * Math.min(1, a / cap) : 1 - (1 - halo) * Math.min(1, (1 - a) / cap);
          const T = Math.sqrt(1 - ink * (1 - S)), Ts = 1 - Math.max(ink, halo) * (1 - t);
          sum += T * ((1 - w) * T + w * Ts);
        }
        seen[k] = Math.min(1, Math.max(0, (1 - sum / N) / (1 - S)));
        if (k > 0 && seen[k] < seen[k - 1]) seen[k] = seen[k - 1];
      }
      for (let i = 0; i < 256; i++) {
        const want = i / 255;
        let k = 0; while (k < steps && seen[k + 1] < want) k++;
        const a = i === 0 ? 0 : i === 255 ? 1 : k >= steps ? 1 : (k + Math.min(1, Math.max(0, (want - seen[k]) / Math.max(seen[k + 1] - seen[k], 1e-6)))) / steps;
        const o = 2 * (row * 256 + i);
        out[o] = Math.round(Math.max(0, Math.min(1, (thOf(a) + 0.01) / 1.02)) * 255);
        out[o + 1] = Math.round(a * 255);
      }
    });
    lutCache = out;
    return out;
  }
  // La hoja: 512 × 512 texeles que se repiten. En el primer canal, fibras de pasta (tramos cortos,
  // apenas curvos, casi todos en el sentido de la máquina, unos más claros y otros más oscuros);
  // en el segundo, la formación: nubes alargadas en ese mismo sentido. Se hace una sola vez, con
  // semilla fija.
  function fibreBytes() {
    if (fibreCache) return fibreCache;
    const n = 512, fine = new Float32Array(n * n), cloud = new Float32Array(n * n);
    let s = 0x9E3779B1;
    const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const c0 = new Int32Array(n), c1 = new Int32Array(n), sx = new Float32Array(n);
    for (const [cx, cy, amp] of [[4, 8, 1], [8, 16, 0.6], [16, 32, 0.35]]) {
      const lat = new Float32Array(cx * cy);
      for (let i = 0; i < lat.length; i++) lat[i] = rnd() - 0.5;
      for (let x = 0; x < n; x++) { const fx = x / n * cx, x0 = Math.floor(fx), tx = fx - x0; c0[x] = x0 % cx; c1[x] = (x0 + 1) % cx; sx[x] = tx * tx * (3 - 2 * tx); }
      for (let y = 0; y < n; y++) {
        const fy = y / n * cy, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % cy) * cx, r1 = ((y0 + 1) % cy) * cx, row = y * n;
        for (let x = 0; x < n; x++) {
          const a = lat[r0 + c0[x]], b = lat[r0 + c1[x]], c = lat[r1 + c0[x]], d = lat[r1 + c1[x]], t = sx[x];
          cloud[row + x] += amp * (a + (b - a) * t + (c - a + (a - b - c + d) * t) * sy);
        }
      }
    }
    for (let f = 0; f < 5000; f++) {
      let x = rnd() * n, y = rnd() * n, ang = (rnd() - 0.5) * 0.9 + (rnd() < 0.1 ? Math.PI / 2 : 0);
      const len = 4 + 36 * rnd() * rnd(), bend = (rnd() - 0.5) * 0.04, tone = rnd() < 0.55 ? -(0.5 + 0.5 * rnd()) : 0.3 + 0.5 * rnd();
      const sigma = 0.35 + 0.45 * rnd(), k = 0.5 / (sigma * sigma);
      for (let t = 0; t < len; t += 0.6) {
        const taper = Math.sin(Math.PI * t / len) * tone;
        const ix = Math.floor(x), iy = Math.floor(y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const px = ix + dx, py = iy + dy, ddx = px + 0.5 - x, ddy = py + 0.5 - y, q = k * (ddx * ddx + ddy * ddy);
          // campana de la fibra: ≈ e^(−q), sin llamar a exp
          fine[((py + n) % n) * n + ((px + n) % n)] += taper / (1 + q * (1 + q * (0.5 + q * 0.1667)));
        }
        x += Math.cos(ang) * 0.6; y += Math.sin(ang) * 0.6; ang += bend;
      }
    }
    const spread = a => { let m = 0, v = 0; for (let i = 0; i < a.length; i++) m += a[i]; m /= a.length; for (let i = 0; i < a.length; i++) v += (a[i] - m) * (a[i] - m); return [m, Math.sqrt(v / a.length) || 1]; };
    const [mf, sf] = spread(fine), [mc, sc] = spread(cloud);
    const out = new Uint8Array(n * n * 2);
    for (let i = 0; i < n * n; i++) {
      out[2 * i] = Math.max(0, Math.min(255, Math.round(128 + 42 * (fine[i] - mf) / sf)));
      out[2 * i + 1] = Math.max(0, Math.min(255, Math.round(128 + 42 * (cloud[i] - mc) / sc)));
    }
    fibreCache = out;
    return out;
  }
  function program(frag) {
    const make = (type, text) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('PRENSA: ' + gl.getShaderInfoLog(shader));
      return shader;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('PRENSA: ' + gl.getProgramInfoLog(prog));
    const uniforms = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(prog, i).name; uniforms[name] = gl.getUniformLocation(prog, name); }
    return { prog, u: uniforms };
  }
  function texture(filter, wrap) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap || gl.CLAMP_TO_EDGE);
    return tex;
  }
  function init() {
    if (gl) return true;
    if (failed) return false;
    try {
      canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('PRENSA: sin WebGL');
      // Si el sistema retira la gráfica (pasa al volver de segundo plano), la siguiente vuelta la rehace.
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost++; gl = null; canvas = null; res = null; });
      // Los programas de cada tirada se compilan la primera vez que se usan.
      res = { down: [], print: [],
        src: texture(gl.LINEAR), small: texture(gl.LINEAR), lut: texture(gl.LINEAR), fibre: texture(gl.LINEAR_MIPMAP_NEAREST, gl.REPEAT), fbo: gl.createFramebuffer(), fw: 0, fh: 0 };
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.bindTexture(gl.TEXTURE_2D, res.lut);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, 256, 3, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, lutBytes());
      gl.bindTexture(gl.TEXTURE_2D, res.fibre);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, 512, 512, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, fibreBytes());
      gl.generateMipmap(gl.TEXTURE_2D);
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

  // Tamaño del punto: ancho de celda como fracción del ancho de la imagen (igual en visor y en foto).
  const cellFor = (dot, variant, w) => Math.max(3, (3 + Math.max(1, Math.min(10, dot)) * 1.3) * (variant === 'DIARIO' ? 1.35 : 1) * w / 720);
  // TINTA: más tinta, punto más gordo (la curva de la plancha); a medio recorrido, la que pide la separación.
  const inkGamma = ink => { const v = Math.max(0, Math.min(100, ink)); return v <= 50 ? 1.5 - v / 100 : 1 - (v - 50) / 125; };
  // Papel: el estucado nuevo, amarillento con los años; el de periódico, más gris.
  const paperFor = (mode, age) => [[0.965, 0.885], [0.955, 0.83], [0.93, 0.70]].map(([a, b], i) => toLin((a + (b - a) * age) * (mode === 1 ? [0.97, 0.965, 0.955][i] : 1)));

  function renderPress(source, srcW, srcH, ctx, mirror, variant, opts) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    if (!w || !h || !srcW || !srcH || !init()) return false;
    const o = opts || {};
    const mode = MODES[variant] === undefined ? 0 : MODES[variant];
    const cell = cellFor(o.dot === undefined ? 3 : o.dot, variant, w);
    // El lienzo de la gráfica solo crece: visor y grabación se turnan sin rehacerlo.
    if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
    const fw = Math.max(48, Math.min(1024, Math.round(w / cell * 2.5))), fh = Math.max(48, Math.min(1024, Math.round(h / cell * 2.5)));
    const ink = RISO_INKS[o.pair | 0] || RISO_INKS[0];
    if (!res.down[mode]) {
      try { res.down[mode] = program(DOWN(mode)); res.print[mode] = program(PRINT(mode)); }
      catch (error) { console.warn(error && error.message || error); failed = true; release(); return false; }
    }
    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, res.src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (res.fw !== fw || res.fh !== fh) {
        gl.bindTexture(gl.TEXTURE_2D, res.small);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, res.small, 0);
        res.fw = fw; res.fh = fh;
      }
      // 1 · Reducir y separar.
      const [sx, sy, sw, sh] = cropCoordsForDims(srcW, srcH, w, h);
      const down = res.down[mode], du = down.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
      gl.viewport(0, 0, fw, fh);
      gl.useProgram(down.prog);
      gl.bindTexture(gl.TEXTURE_2D, res.src);
      gl.uniform1i(du.uSrc, 0);
      if (mirror) gl.uniform4f(du.uCrop, (sx + sw) / srcW, sy / srcH, -sw / srcW, sh / srcH);
      else gl.uniform4f(du.uCrop, sx / srcW, sy / srcH, sw / srcW, sh / srcH);
      gl.uniform2f(du.uStep, sw / srcW / fw, sh / srcH / fh);
      if (du.uDA) { gl.uniform3fv(du.uDA, ink.DA); gl.uniform3fv(du.uDB, ink.DB); gl.uniform2fv(du.uSe, ink.Se); gl.uniform2fv(du.uKnee, ink.knee); }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 2 · Imprimir, en la esquina inferior izquierda del lienzo.
      const print = res.print[mode], u = print.u, age = Math.max(0, Math.min(100, o.paper === undefined ? 35 : o.paper)) / 100;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.useProgram(print.prog);
      gl.bindTexture(gl.TEXTURE_2D, res.small);
      gl.uniform1i(u.uImg, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, res.lut);
      gl.uniform1i(u.uLut, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, res.fibre);
      gl.uniform1i(u.uFibre, 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(u.uRes, w, h);
      gl.uniform1f(u.uCell, cell);
      gl.uniform1f(u.uGamma, inkGamma(o.ink === undefined ? 50 : o.ink));
      gl.uniform1f(u.uReg, Math.max(0, Math.min(100, o.register || 0)) / 100 * 0.012 * w);
      gl.uniform1f(u.uUnit, w / 720);
      gl.uniform3fv(u.uPaper, paperFor(mode, age));
      // Fibra, formación y lo que la fibra mueve el borde del punto: el estucado las tapa casi
      // del todo; el papel prensa y el de duplicadora, sin capa, las enseñan.
      const bare = mode === 0 ? 1 : mode === 1 ? 1.5 : 1.35;
      gl.uniform3f(u.uGrain, (0.018 + 0.04 * age) * bare, (0.012 + 0.026 * age) * bare, 0.05 + 0.09 * age);
      if (u.uSA) { gl.uniform3fv(u.uSA, ink.SA); gl.uniform3fv(u.uSB, ink.SB); gl.uniform3fv(u.uSAB, ink.SAB); }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
    } catch (error) {
      // Una fuente que aún no tiene imagen: este cuadro no se pinta, el siguiente sí.
      return !!gl;
    }
    last.mode = variant; last.w = w; last.h = h; last.cell = cell; last.fw = fw; last.fh = fh;
    return true;
  }

  // Soltar la gráfica cuando la cámara deja de usarse.
  function release() {
    if (!gl) return;
    const ext = gl.getExtension('WEBGL_lose_context');
    const old = canvas;
    gl = null; canvas = null; res = null;
    try { if (ext) ext.loseContext(); } catch (_) {}
    if (old) { old.width = 1; old.height = 1; }
  }

  window.renderPress = renderPress;
  window.flipPress = {
    PAIRS, release,
    cell: cellFor,
    state: () => ({ ready: !!gl, failed, lost, canvas: canvas ? [canvas.width, canvas.height] : null, ...last }),
  };
})();
