'use strict';
// PAPEL (v138 · prototipo): el papel de la estampilla CREMA como MATERIAL, no como filtro.
// Antes el papel era un dibujo plano (un color, rayitas de fibra, grano) y el desgaste una capa de motas
// encima: nada respondía a la luz y la tinta no sabía que había papel debajo. Aquí el papel es una
// superficie con relieve y la luz se calcula en cada cuadro:
//   · relieve: fibras de celulosa de verdad (tiras curvas con su sección, con un sentido de fabricación
//     y cruces), nubes de formación (las fibras se juntan en flóculos), la marca muy fina de la tela,
//     el micrograno; todo en unidades del sello, así que la foto en alta tiene más detalle y el mismo papel
//   · la tinta es una capa física: cada plancha con su registro y su densidad desigual, más delgada en lo
//     alto de las fibras y sin llegar a los valles hondos (poros), se corre un poco a lo largo de la fibra,
//     la letra se hunde en el papel por la presión, y las tintas que se pisan mezclan como pigmento
//     (Kubelka–Munk de una constante por canal, en luz lineal); la imagen de la cámara pasa por la misma tinta
//   · el grosor: el canto tiene bisel (coge luz de un lado y sombra del otro), las puntas de los dientes
//     sueltan fibras rotas y el sello arroja una sombra de contacto que sigue a la luz
//   · el desgaste es consecuencia: la tinta se va primero de las fibras altas y de los cantos, el pliegue
//     dobla el relieve y quiebra la tinta a lo largo, el amarilleo entra desde los cantos y las manchas de
//     óxido tienen su núcleo y su halo. En DESGASTE 0, papel nuevo
//   · la luz: la inclinación del aparato (la gravedad, sin pedir permisos nuevos), el cursor sobre el visor
//     en la computadora, o una fija de lado. Con el aparato quieto la imagen está quieta (zona muerta)
// Lo quieto se hornea una vez por estampilla, tamaño y ajustes (WebGL 1, en texturas); en cada cuadro solo
// la pasada de luz con la imagen impresa. Sin gráfica (o si se pierde), la estampilla sale con el papel
// plano de siempre (estampilla.js). La llave: PAPEL_FISICO (y, para pruebas, flipEstampilla.material()).
const PAPEL_FISICO = true;
// El tipo de papel: 'estampilla' (de fábrica) es papel de máquina, encolado y calandrado —fibra corta, fina, muy
// densa y enmarañada, casi liso: con luz de lado, una microrrugosidad pareja de cáscara de huevo—; 'artesanal' es
// el de la primera pasada (fibras largas y relieve alto, como papel hecho a mano). No está en la interfaz.
const PAPEL_TIPO = 'estampilla';
const flipPapel = (function () {
  if (typeof document === 'undefined' || typeof FlipSello === 'undefined') return null;
  let material = PAPEL_FISICO ? 'fisico' : 'plano';
  const DISENOS = { CREMA: true, SOL: true, NEGRA: true, LAB: true };
  // Los dos papeles. fibras: poblaciones (n por u², largo L, ancho W en u, tramos S, alto H, rizo por tramo);
  // orden: cuántas siguen el sentido de fabricación y cuánto se apartan; alto: pesos de la altura (fibras de
  // encima, fibras fuera de foco, fieltro, hoyuelos, grano, cáscara, formación, base); relieve: u por unidad de
  // altura; borroso: radio (u) de la capa de fibras fuera de foco.
  const PAPELES = {
    estampilla: {
      fibras: [{ n: 2.8, L: [0.8, 2.6], W: [0.035, 0.075], S: 4, H: [0.25, 0.6], rizo: 0.32 },
        { n: 1.6, L: [0.3, 0.9], W: [0.03, 0.06], S: 2, H: [0.2, 0.5], rizo: 0.45 }],
      orden: [0.5, 0.55], alto: [0.13, 0.26, 0.008, 0.03, 0.03, 0.26, 0.015, 0.26], relieve: 0.11, borroso: 0.1,
    },
    artesanal: {
      fibras: [{ n: 1.3, L: [2.2, 7.5], W: [0.07, 0.14], S: 5, H: [0.3, 0.75], rizo: 0.1 },
        { n: 2.8, L: [0.7, 2.4], W: [0.045, 0.095], S: 3, H: [0.25, 0.6], rizo: 0.1 }],
      orden: [0.62, 0.38], alto: [0.24, 0.56, 0.03, 0.09, 0.045, 0, 0.04, 0.2], relieve: 0.17, borroso: 0.16,
    },
  };
  let tipo = PAPELES[PAPEL_TIPO] ? PAPEL_TIPO : 'estampilla';
  const now = () => performance.now();
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const norm3 = v => { const k = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / k, v[1] / k, v[2] / k]; };
  const toLin = c => c.map(v => Math.pow(v / 255, 2.2));

  // ── Azar con semilla ──────────────────────────────────────────────────────────────────────
  function prng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x9e3779b9) | 0;
      let t = Math.imul(s ^ (s >>> 16), 0x85ebca6b);
      t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
      return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
    };
  }

  // ══ LA LUZ ═══════════════════════════════════════════════════════════════════════════════
  // Hacia la lámpara, en ejes de la imagen (x a la derecha, y hacia abajo, z saliendo del papel). Sin
  // sensor ni cursor, arriba a la izquierda y baja (30°): luz rasante que dibuja el relieve.
  const LUZ_FIJA = norm3([-0.66, -0.56, 0.5]);
  const LUZ = {
    modo: 'fija',                 // 'fija' | 'sensor' | 'cursor' | 'prueba'
    dir: LUZ_FIJA.slice(), meta: LUZ_FIJA.slice(), at: 0,
    ojo: [0, 0, 1], ojoMeta: [0, 0, 1],     // hacia quien mira (el ojo no se mueve: al inclinar, gira como la luz)
    lamp: null,                   // cursor: [fx, fy] en fracciones del visor
    up: null, upUsed: null, upAt: 0, events: 0, cambios: 0,
    activa: 0,                    // la última vez que se pintó con papel físico
    oyendo: false,
  };
  // La postura de referencia (el teléfono como se suele sostener: 50° desde plano) y la ganancia.
  const UP_REF = norm3([0, 0.766, 0.643]);
  const GANANCIA = 1.8, GIRO_MAX = 50 * Math.PI / 180, ZONA_MUERTA = 0.7 * Math.PI / 180, SUAVE = 0.08;
  // Girar v por el giro mínimo que lleva a a b, multiplicado por la ganancia (con tope suave).
  function girar(v, a, b) {
    const ax = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const s = Math.hypot(ax[0], ax[1], ax[2]), c = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
    let th = Math.atan2(s, c);
    if (s < 1e-6 || th < 1e-6) return v.slice();
    th = GIRO_MAX * Math.tanh(th * GANANCIA / GIRO_MAX);
    const k = [ax[0] / s, ax[1] / s, ax[2] / s], ct = Math.cos(th), st = Math.sin(th), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    const kv = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
    return [0, 1, 2].map(i => v[i] * ct + kv[i] * st + k[i] * d * (1 - ct));
  }
  // La luz que corresponde a una postura (arriba, en ejes de la pantalla con y hacia arriba).
  function luzDePostura(up) {
    const l0 = [LUZ_FIJA[0], -LUZ_FIJA[1], LUZ_FIJA[2]];          // (a ejes con y hacia arriba)
    let l = girar(l0, UP_REF, up);
    if (l[2] < 0.14) { const h = Math.hypot(l[0], l[1]) || 1, z = 0.14, k = Math.sqrt(1 - z * z) / h; l = [l[0] * k, l[1] * k, z]; }
    return norm3([l[0], -l[1], l[2]]);
  }
  function screenAngle() {
    if (typeof window.orientation === 'number') return window.orientation;
    try { if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle; } catch (_) {}
    return 0;
  }
  // Una lectura de orientación (grados). Se suaviza; la luz solo cambia si la postura se aparta más que la
  // zona muerta de la que dio la luz de ahora: el pulso de la mano y el ruido del sensor no mueven nada.
  function leer(beta, gamma, t) {
    if (beta == null || gamma == null || LUZ.modo === 'prueba' || LUZ.modo === 'cursor') return;
    const b = beta * Math.PI / 180, g = gamma * Math.PI / 180;
    const dev = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
    const a = screenAngle() * Math.PI / 180;
    const up = norm3([dev[0] * Math.cos(a) - dev[1] * Math.sin(a), dev[0] * Math.sin(a) + dev[1] * Math.cos(a), dev[2]]);
    LUZ.events++;
    if (!LUZ.up || t - LUZ.upAt > 500) LUZ.up = up;
    else { const k = 1 - Math.exp(-Math.max(0.001, (t - LUZ.upAt) / 1000) / SUAVE); LUZ.up = norm3(LUZ.up.map((x, i) => x + (up[i] - x) * k)); }
    LUZ.upAt = t;
    const used = LUZ.upUsed, d = used ? Math.acos(clamp(used[0] * LUZ.up[0] + used[1] * LUZ.up[1] + used[2] * LUZ.up[2], -1, 1)) : Infinity;
    if (d < ZONA_MUERTA) return;
    LUZ.upUsed = LUZ.up.slice();
    LUZ.meta = luzDePostura(LUZ.upUsed);
    const o = girar([0, 0, 1], UP_REF, LUZ.upUsed);
    LUZ.ojoMeta = norm3([o[0], -o[1], Math.max(0.2, o[2])]);
    LUZ.cambios++;
    if (LUZ.modo === 'fija') { LUZ.modo = 'sensor'; LUZ.dir = LUZ.meta.slice(); LUZ.ojo = LUZ.ojoMeta.slice(); }
  }
  // El paso de la luz hacia su meta (solo en el visor; la foto toma la luz de ese momento). Se detiene: a
  // menos de ~0,3°, la luz ES la meta y los cuadros vuelven a ser idénticos (en ~0,3 s tras parar).
  function pasoLuz(t) {
    const dt = LUZ.at ? Math.min(0.1, (t - LUZ.at) / 1000) : 0;
    LUZ.at = t;
    if (LUZ.modo !== 'sensor') return;
    const d = LUZ.dir, m = LUZ.meta, o = LUZ.ojo, om = LUZ.ojoMeta;
    if (Math.abs(d[0] - m[0]) + Math.abs(d[1] - m[1]) + Math.abs(d[2] - m[2]) + Math.abs(o[0] - om[0]) + Math.abs(o[1] - om[1]) + Math.abs(o[2] - om[2]) < 6e-3) { LUZ.dir = m.slice(); LUZ.ojo = om.slice(); return; }
    const k = 1 - Math.exp(-dt / 0.06);
    LUZ.dir = norm3(d.map((x, i) => x + (m[i] - x) * k));
    LUZ.ojo = norm3(o.map((x, i) => x + (om[i] - x) * k));
  }
  function onOrientation(e) { leer(e && e.beta, e && e.gamma, now()); }
  function oir(on) {
    if (on === LUZ.oyendo || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    LUZ.oyendo = on;
    if (on) window.addEventListener('deviceorientation', onOrientation, { passive: true });
    else window.removeEventListener('deviceorientation', onOrientation);
  }
  // iPhone: el permiso de orientación solo se puede pedir dentro de un toque. Como hace ESCÁNER, se pide en
  // el toque con que se elige la CREMA o se dispara con ella puesta; si ya se dio (otra cámara lo pidió),
  // no vuelve a salir nada.
  let permiso = '';
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') permiso = 'pedir';
  function pedirPermiso() {
    if (permiso !== 'pedir') return;
    permiso = 'pidiendo';
    try {
      DeviceOrientationEvent.requestPermission().then(r => { permiso = r === 'granted' ? 'si' : 'no'; if (permiso === 'si') { oir(false); oir(true); } }, () => { permiso = 'no'; });
    } catch (_) { permiso = 'no'; }
  }
  // El cursor sobre el visor (solo ratón: en el teléfono, los dedos son de los gestos de la cámara): la
  // lámpara está encima del punto, a media altura del visor.
  function onPointer(e) {
    if (!e || e.pointerType !== 'mouse' || LUZ.modo === 'prueba' || typeof display === 'undefined' || !display) return;
    if (now() - LUZ.activa > 3000) return;
    const thumbnail = e.target && e.target.closest && e.target.closest('#labColeGrid canvas');
    const visor = thumbnail || (document.body.classList.contains('lab-estampillas') ? document.getElementById('labCanvas') : display);
    if (!visor) return;
    const r = visor.getBoundingClientRect();
    if (!(r.width > 0) || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    LUZ.modo = 'cursor';
    LUZ.lamp = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  if (typeof addEventListener === 'function') {
    addEventListener('pointermove', onPointer, { passive: true });
    const onTap = e => {
      if (permiso !== 'pedir') return;
      const t = e.target && e.target.closest ? e.target : null;
      const prensa = typeof camFamily !== 'undefined' && camFamily === 'PRENSA';
      if (material === 'fisico' && t && (t.closest('#labEstampillas, [data-module="estampillas"], [data-variant="ENGR"], [data-variant="INK"], [data-variant="ISSUE"], [data-variant="MIA"]') || (t.closest('#deckShutter, #btnCapture') && prensa))) pedirPermiso();
    };
    addEventListener('click', onTap, true);
    addEventListener('touchend', onTap, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden) oir(false); });
  }
  // La luz para un cuadro W × H, en ejes de la gráfica (y hacia arriba): dirección (w = 0) o lámpara en
  // puntos del cuadro (w = 1).
  function luzPara(W, H, pose) {
    if (pose.modo === 'cursor' && pose.lamp) return [pose.lamp[0] * W, (1 - pose.lamp[1]) * H, 0.55 * Math.min(W, H), 1];
    const d = pose.dir;
    return [d[0], -d[1], d[2], 0];
  }

  // ══ LA GRÁFICA ═══════════════════════════════════════════════════════════════════════════
  const G = { canvas: null, gl: null, failed: false, lost: 0, inits: 0, progs: {}, quad: null, src: null, pal: null, palKey: '', grande: 0 };
  const HEAD = `precision highp float;
uniform vec2 uSize; uniform vec4 uRect; uniform float uU;
vec2 imgOf() { return vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y); }
vec2 uvCv(vec2 img) { return img / uSize; }
float hash(vec2 p) { p = fract(p * vec2(0.1373, 0.1817) + vec2(0.31, 0.77)); p += dot(p, p.yx + 23.41); return fract((p.x + 0.13) * p.y * 1.731); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
vec3 lin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 srgb(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
vec3 ks(vec3 r) { r = clamp(r, 0.003, 0.997); return (1.0 - r) * (1.0 - r) / (2.0 * r); }
vec3 rk(vec3 k) { return 1.0 + k - sqrt(k * k + 2.0 * k); }
`;
  const VS_QUAD = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  // ── 1 · Fibras: tiras curvas con su sección, sumadas (altura en R; su sentido, en G y B) ──
  const VS_FIB = `precision highp float;
attribute vec2 p; attribute vec4 aA; attribute vec4 aB;
uniform vec2 uSize; uniform vec2 uOrigin; uniform float uU;
varying float vX; varying float vR; varying float vH; varying vec2 vO;
void main() {
  vec2 n = aA.xy * 2.0 - 1.0; float side = aA.z * 2.0 - 1.0;
  float r = aA.w * 0.25 * uU;                        // medio ancho de la fibra, en puntos
  float re = max(r, 0.55) + 0.55;                    // (y lo que se dibuja: un poco más, para el borde suave)
  vec2 px = uOrigin + p * uU + n * side * re;
  vX = side * re; vR = re; vH = aB.x * min(1.0, r / 0.55); vO = aB.yz;
  gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, 0.0, 1.0);
}`;
  const FS_FIB = `precision highp float;
varying float vX; varying float vR; varying float vH; varying vec2 vO;
void main() {
  float t = abs(vX) / vR;
  float prof = exp(-t * t * 3.2);
  float v = vH * prof * 0.3;
  gl_FragColor = vec4(v, v * vO.x, v * vO.y, v);
}`;
  // ── 2a · La llave y la forma, suavizadas (R: el rehundido de la letra; G: el canto del papel) ──
  const FS_KEY = HEAD + `
uniform sampler2D uMaskA;
void main() {
  vec2 cv = uvCv(imgOf());
  float kb = 0.0, sb = 0.0, ws = 0.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 o = vec2(float(i), float(j));
    float wt = exp(-dot(o, o) * 0.32);
    vec4 m = texture2D(uMaskA, cv + o * 0.075 * uU / uSize);
    kb += m.r * wt; sb += m.g * wt; ws += wt;
  }
  gl_FragColor = vec4(kb / ws, sb / ws, 0.0, 1.0);
}`;
  // ── 2b · Altura (16 bits en RG), el papel con sus fibras sueltas (B) y la forma suave (A) ──
  const FS_ALT = HEAD + `
uniform sampler2D uFib, uMaskA, uFields, uLow, uKey;
uniform vec4 uField; uniform vec4 uHoles; uniform vec4 uCrease; uniform vec3 uCreaseK; uniform float uPress, uSeed, uBorroso;
uniform vec4 uAltoA, uAltoB;    // pesos: fibras, fuera de foco, fieltro, hoyuelos · grano, cáscara, formación, base
// (una octava de ruido solo cuenta si cabe en los puntos de esta tela: sin aliasing en el visor)
float lod(float f) { return 1.0 - smoothstep(0.22 * uU, 0.45 * uU, f); }
float holeDist(vec2 p) {
  if (uHoles.w < 0.5) return 1e5;
  vec2 r0 = uRect.xy, r1 = uRect.xy + uRect.zw;
  float kx = clamp(floor((p.x - r0.x) / uHoles.x + 0.5), 0.0, floor(uRect.z / uHoles.x + 0.5));
  float ky = clamp(floor((p.y - r0.y) / uHoles.y + 0.5), 0.0, floor(uRect.w / uHoles.y + 0.5));
  float cx = r0.x + kx * uHoles.x, cy = r0.y + ky * uHoles.y;
  return min(min(length(p - vec2(cx, r0.y)), length(p - vec2(cx, r1.y))), min(length(p - vec2(r0.x, cy)), length(p - vec2(r1.x, cy))));
}
void main() {
  vec2 img = imgOf(), uv = gl_FragCoord.xy / uSize, cv = uvCv(img);
  vec2 q = (img - uRect.xy) / uU;
  vec4 fib = texture2D(uFib, uv);
  vec4 fld = texture2D(uFields, (q - uField.xy) / uField.zw);
  float F = fld.r;
  // la tela: el fieltro deja hoyuelos finos y desiguales, apenas ordenados en sarga (paso ~1 u, 0,25 mm)
  vec2 w = q + 0.8 * vec2(vnoise(q * 0.45 + uSeed), vnoise(q * 0.45 + 37.0 + uSeed)) - 0.4;
  float twill = sin((w.x + w.y) * 6.2832 / 1.07) * sin((w.x - w.y) * 6.2832 / 0.93);
  float felt = twill * (0.35 + 0.65 * vnoise(q * 1.7 + 5.0)) * vnoise(q * 0.9 + 19.0);
  // (y sus hoyuelos, sin dirección: rompen los lomos largos que dejarían solas las fibras)
  float pits = vnoise(q * 2.1 + 3.0 + uSeed) * 0.6 + vnoise(q * 4.3 + 9.0) * 0.4;
  // el micrograno: hasta el punto del aparato, sin pasar de él
  float gs = max(0.06, 1.15 / uU);
  float grain = vnoise(q / gs + uSeed * 3.1) * 0.6 + vnoise(q / (gs * 2.3) + 11.0) * 0.4;
  // la cáscara de huevo: lomitas redondas y parejas de 0,1 a 0,5 mm (el papel encolado y calandrado)
  float egg = 0.0, ew = 0.0;
  for (int o = 0; o < 4; o++) { float f = 1.9 * pow(2.05, float(o)), wo = pow(0.62, float(o)); float n = vnoise(q * f + vec2(float(o) * 7.31, float(o) * 3.17) + uSeed); egg += wo * lod(f) * n * n * (3.0 - 2.0 * n); ew += wo; }
  egg /= ew;
  // el rehundido de la letra (la llave se imprimió a presión), el canto suave del papel y el fieltro de
  // fibras de abajo (las mismas fibras, fuera de foco: no quedan huecos lisos entre las de encima): 5 × 5 tomas
  vec4 ks2 = texture2D(uKey, uv);
  float kb = ks2.r, sb = ks2.g, fb = 0.0, wsum = 0.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 o = vec2(float(i), float(j));
    float wt = exp(-dot(o, o) * 0.32);
    fb += texture2D(uFib, uv + o * uBorroso * uU / uSize).r * wt; wsum += wt;
  }
  fb /= wsum;
  // (el papel se calandró: la formación casi no levanta; se nota en cuántas fibras hay, no en lomas)
  float h = uAltoB.w + uAltoB.z * F + uAltoA.x * fib.r + uAltoA.y * fb + uAltoA.z * felt + uAltoA.w * pits + uAltoB.x * grain + uAltoB.y * egg;
  h -= uPress * kb;
  // el pliegue: un lomo (o un valle) con su filo, y el papel inclinado a los dos lados
  if (uCreaseK.x > 0.5) {
    vec2 a = uCrease.xy, b = uCrease.zw, ab = b - a;
    float d = abs((img.x - a.x) * ab.y - (img.y - a.y) * ab.x) / length(ab) / uU;
    h += uCreaseK.y * (0.06 * max(0.0, 1.0 - d / 5.0) + 0.3 * exp(-d / 0.13));
  }
  // el canto: el contorno suavizado (el dentado se perforó, la punta del diente se desgarró) y, encima, las
  // fibras: empujan el canto hacia fuera donde las hay y lo comen donde no; en las puntas de los dientes asoman
  // más y más lejos. Todo continuo (nada de umbrales: sin píxeles sueltos ni dameros)
  float tip = uHoles.w > 1.5 ? 0.0 : uHoles.w * smoothstep(uHoles.z * 1.05, uHoles.z * 1.7, holeDist(img));
  float low = texture2D(uLow, cv).r;
  float fringe = (fb * 0.6 + fib.r * 0.4 - 0.16) * (0.35 + 0.9 * tip) * uHoles.w;
  float edgeA = smoothstep(0.3, 0.7, sb + fringe);
  float far = tip * smoothstep(0.03, 0.4, low) * clamp((fib.r * 0.7 + fb * 0.3 - 0.035) * 11.0, 0.0, 1.0) * (1.0 - edgeA);
  float alpha = uHoles.w > 0.5 ? max(edgeA, far * 0.92) : texture2D(uMaskA, cv).g;
  h = clamp(mix(0.22 + 0.5 * fib.r, h, smoothstep(0.0, 0.9, sb)), 0.0, 0.996);
  float hi = floor(h * 255.0) / 255.0;
  gl_FragColor = vec4(hi, fract(h * 255.0), alpha, sb);
}`;
  // ── 3 · Normales, oclusión y picos ──
  const FS_NRM = HEAD + `
uniform sampler2D uHt, uKey; uniform float uHS, uRim, uPress; uniform vec4 uCrease; uniform vec3 uCreaseK;
float hAt(vec2 uv) { vec4 t = texture2D(uHt, uv); return t.r + t.g / 255.0; }
// (la altura del papel sin el rehundido: los poros y los picos son del papel, no de la presión de la letra)
float hT(vec2 uv) { return hAt(uv) + uPress * texture2D(uKey, uv).r; }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize, px = 1.0 / uSize;
  vec4 c = texture2D(uHt, uv);
  float h = c.r + c.g / 255.0;
  vec2 dh = vec2(hAt(uv + vec2(px.x, 0.0)) - hAt(uv - vec2(px.x, 0.0)), hAt(uv + vec2(0.0, px.y)) - hAt(uv - vec2(0.0, px.y)));
  vec2 da = vec2(texture2D(uHt, uv + vec2(px.x, 0.0)).a - texture2D(uHt, uv - vec2(px.x, 0.0)).a, texture2D(uHt, uv + vec2(0.0, px.y)).a - texture2D(uHt, uv - vec2(0.0, px.y)).a);
  vec2 g = dh * 0.5 * uU * uHS + da * 0.5 * uU * uRim;
  // el pliegue: el papel queda en tejado a los dos lados del doblez (2–4°, hasta unas 6 u)
  if (uCreaseK.x > 0.5) {
    vec2 ab = normalize(uCrease.zw - uCrease.xy), nl = vec2(-ab.y, ab.x);
    float sd = dot(imgOf() - uCrease.xy, nl) / uU;
    vec2 gi = -uCreaseK.y * 0.12 * sign(sd) * exp(-abs(sd) / 6.0) * nl * c.a;
    g += vec2(gi.x, -gi.y);
  }
  vec3 n = normalize(vec3(-g, 1.0));
  // cerca: un anillo a 0,3 u (valles y picos frente a su vecindad)
  float r = 0.3 * uU, avg = 0.0;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854 + 0.39; avg += hT(uv + vec2(cos(a), sin(a)) * r * px); }
  avg /= 8.0;
  float d = hT(uv) - avg;
  float ao = c.a < 0.5 ? 1.0 : clamp(1.0 - max(0.0, -d) * 2.2, 0.55, 1.0);   // (las fibras sueltas sobre la mesa no son un valle)
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, ao, clamp(0.5 + d * 2.5, 0.0, 1.0));
}`;
  // ── 4 · Albedo (uMode 0) y material (uMode 1) ──
  const OPAQUE = `vec3 opaqueInk(vec3 under, vec3 ink, float area, float thickness) {
  float cover = (1.0 - exp(-4.0 * max(thickness, 0.0))) * clamp(area, 0.0, 1.0);
  return mix(under, ink, cover);
}
`;
  const FS_ALB = HEAD + OPAQUE + `
uniform sampler2D uMaskA, uMaskB, uMaskC, uMaskD, uNrm, uHt, uFib, uFields, uLow, uKey;
uniform vec4 uField; uniform float uMode, uAge, uWear, uSeed, uPress, uNegra, uLab;
uniform vec3 uPaper0, uPaper, uInkK, uInk0, uInk1, uInk2, uInk3, uInk4, uInkP, uFieldInk;
uniform vec4 uRegA, uRegB, uRegC; uniform vec4 uCrease; uniform vec3 uCreaseK; uniform vec2 uLowSize;
vec3 inkKS(vec3 c) { return max(ks(c) - ks(uPaper0), 0.0); }
// una capa de tinta: area cubierta a, espesor t (Kubelka–Munk sobre lo que ya hay, y por area)
vec3 layer(vec3 r, vec3 k, float a, float t) { return mix(r, rk(ks(r) + k * t), clamp(a, 0.0, 1.0)); }
float inkEdge(float m, float soft4, float side, float rag, float along) {
  float s = 0.5 * (m + soft4 * 0.25);
  return max(clamp((s - 0.5) * 2.2 + 0.5 + rag, 0.0, 1.0) * step(0.004, m + soft4), 0.55 * side * along);
}
vec2 fiberDir(vec2 uv) { vec4 f = texture2D(uFib, uv); if (f.r < 0.02) return vec2(0.0); vec2 c = vec2(f.g, f.b) / f.r * 2.0 - 1.0; float a = 0.5 * atan(c.y, c.x); return vec2(cos(a), sin(a)); }
void main() {
  vec2 img = imgOf(), uv = gl_FragCoord.xy / uSize, cv = uvCv(img), px = 1.0 / uSize;
  vec2 q = (img - uRect.xy) / uU;
  vec4 s0 = texture2D(uNrm, uv), ht = texture2D(uHt, uv), fld = texture2D(uFields, (q - uField.xy) / uField.zw);
  float peak = (s0.a - 0.5) * 2.0, alpha = ht.b;
  vec4 maps = texture2D(uMaskC, cv), fox = texture2D(uMaskD, cv);
  float stock = floor(maps.g * 255.0 + 0.5);
  float dark = uLab > 0.5 ? step(128.0, stock) : uNegra;
  float wear = uLab > 0.5 ? mod(stock, 128.0) / 127.0 : uWear;
  float damage = min(1.0, wear * 2.0);
  float field = uLab > 0.5 ? maps.r : fox.b * uNegra;
  float fibH = texture2D(uFib, uv).r;
  // la tinta se corre un poco a lo largo de la fibra que pasa por aquí
  vec2 fd = fiberDir(uv) * 0.16 * uU * px * step(0.18, fibH);
  float dEdge = max(0.0, min(min(q.x, uRect.z / uU - q.x), min(q.y, uRect.w / uU - q.y)));
  // el papel: su tono (PAPER), el amarilleo que entra desde los cantos y por lo expuesto, la mugre en los
  // valles y cerca del canto, las manchas de óxido
  float yel = damage * uAge * (0.85 * exp(-dEdge / 4.5) * (0.55 + 0.9 * fld.a) + 0.35 * fld.a);
  vec3 P = uPaper * mix(vec3(1.0), vec3(0.975, 0.915, 0.79), clamp(yel, 0.0, 1.0));
  float valley = clamp(-peak, 0.0, 1.0);
  P *= 1.0 - damage * uAge * (0.05 + 0.12 * exp(-dEdge / 2.5)) * valley;
  P *= 0.975 + 0.05 * smoothstep(0.1, 0.6, fibH);
  P *= mix(vec3(1.0), vec3(0.58, 0.40, 0.25), fox.r);
  P *= mix(vec3(1.0), vec3(0.95, 0.88, 0.76), fox.g);
  // el pliegue: la fibra se rompe en el filo (una línea más clara)
  float creaseD = 1e3;
  if (uCreaseK.x > 0.5) { vec2 a = uCrease.xy, b = uCrease.zw, ab = b - a; creaseD = abs((img.x - a.x) * ab.y - (img.y - a.y) * ab.x) / length(ab) / uU; }
  P *= 1.0 + 0.1 * uCreaseK.z * exp(-creaseD / 0.1);
  // cuánta tinta toma el papel aquí: más delgada en lo alto de las fibras; los valles hondos no la reciben
  float mott = fld.g;
  float thick = 1.0 - 0.2 * smoothstep(0.3, 0.9, peak);
  // (los poros: los valles entre fibras a los que la plancha no llega; su forma es la del valle)
  // (los poros: los hoyos de la cáscara —sus dos octavas gruesas, las mismas a cualquier tamaño de tela: la foto
  //  tiene los poros del visor— donde la plancha no llega; ~1 % de una plena, de 0,05 a 0,1 mm, con un velo de tinta)
  float c0 = vnoise(q * 1.9 + uSeed), c1 = vnoise(q * 3.895 + vec2(7.31, 3.17) + uSeed);
  float hoyo = (1.0 - c0 * c0 * (3.0 - 2.0 * c0)) * 0.55 + (1.0 - c1 * c1 * (3.0 - 2.0 * c1)) * 0.45;
  float pore = 0.8 * smoothstep(0.9, 0.97, hoyo + 0.14 * (vnoise(q * 7.7 + uSeed + 3.0) - 0.5));
  float area = 1.0 - pore;
  // el desgaste: se va primero de lo que está más alto —los flóculos gruesos y, dentro, las fibras de
  // encima—, de los cantos y de las zonas rozadas (a manchones); primero adelgaza la tinta y luego la abre
  float rub = smoothstep(0.25, 0.85, fld.b);
  float expo = clamp(0.32 * rub + 0.42 * exp(-dEdge / 3.5) + 0.22 * smoothstep(0.4, 0.85, fld.r), 0.0, 1.0);
  // (la letra quedó hundida por la presión: lo que roza la alcanza menos)
  expo -= 0.22 * texture2D(uKey, uv).r * step(0.001, uPress);
  // (el frente del roce no es una curva lisa: lo deciden las fibras de encima y el grano)
  expo += 0.3 * peak + 0.14 * (vnoise(q * 3.1 + uSeed) - 0.5) + 0.12 * (fibH - 0.3);
  float thr = 1.0 - 0.72 * wear;
  float ab = wear > 0.001 ? smoothstep(thr, thr + 0.2, expo) : 0.0;
  float thin = wear > 0.001 ? smoothstep(thr - 0.25, thr + 0.05, expo) : 0.0;
  // (lo rozado no queda blanco: la tinta adelgaza y en lo más gastado asoma la fibra, aún teñida)
  thick *= (1.0 - 0.45 * thin) * (1.0 - 0.6 * ab);
  // y se quiebra a lo largo del pliegue, a tramos
  float crack = uCreaseK.x > 0.5 ? (1.0 - smoothstep(0.06, 0.22, creaseD)) * step(0.45, vnoise(vec2(dot(q, normalize(uCrease.zw - uCrease.xy)) * 1.7, 3.0) + uSeed)) * wear : 0.0;
  area *= (1.0 - 0.7 * ab * ab) * (1.0 - crack);
  // las planchas: llave (R de A), cinco colores (B y C), el matasellos (B de C); cada una con su registro. El
  // canto de la tinta sigue al papel (llega más lejos en lo alto, se retira en los valles) y se corre por la fibra.
  vec2 e1 = vec2(0.12 * uU * px.x, 0.0), e2 = vec2(0.0, 0.12 * uU * px.y);
  float rag = 0.3 * peak + 0.12 * (vnoise(q * 6.0 + uSeed) - 0.5), along = step(0.18, fibH);
  #define PL(T, CH, REG) inkEdge(texture2D(T, cv + REG).CH, texture2D(T, cv + REG + e1).CH + texture2D(T, cv + REG - e1).CH + texture2D(T, cv + REG + e2).CH + texture2D(T, cv + REG - e2).CH, max(texture2D(T, cv + REG + fd).CH, texture2D(T, cv + REG - fd).CH), rag, along)
  #define RIM(T, CH, REG) clamp((texture2D(T, cv + REG).CH - 0.25 * (texture2D(T, cv + REG + 1.4 * e1).CH + texture2D(T, cv + REG - 1.4 * e1).CH + texture2D(T, cv + REG + 1.4 * e2).CH + texture2D(T, cv + REG - 1.4 * e2).CH)) * 2.5, 0.0, 1.0)
  float mk = PL(uMaskA, r, uRegA.xy * px);
  vec3 r = layer(P, inkKS(uFieldInk), field * mix(1.0, area, 0.18), 1.5 * thick);
  float coverage = 0.0, gloss = 0.0;
  float fino = (vnoise(q * 4.3 + uSeed + 21.0) * 0.6 + vnoise(q * 9.1 + uSeed + 5.0) * 0.4) - 0.5;
  thick *= 1.0 + 0.16 * fino;
  float mp = maps.b;
  float rk_ = RIM(uMaskA, r, uRegA.xy * px);
  if (uLab > 0.5) {
    vec4 art = texture2D(uMaskB, cv);
    vec3 pigment = lin(art.rgb);
    float rim = RIM(uMaskB, a, vec2(0.0));
    float inkT = thick * (0.9 + 0.2 * mott) * (1.0 + 0.22 * rim);
    r = dark > 0.5 ? opaqueInk(r, pigment, art.a * area, inkT) : layer(r, inkKS(pigment), art.a * area, inkT);
    coverage = max(art.a, mk);
    gloss = coverage * area * thick;
  } else {
  float m0 = PL(uMaskB, r, uRegA.zw * px), m1 = PL(uMaskB, g, uRegB.xy * px), m2 = PL(uMaskB, b, uRegB.zw * px);
  float m3 = PL(uMaskC, r, uRegC.xy * px), m4 = PL(uMaskC, g, uRegC.zw * px);
  // el tendido: la plancha aprieta y la tinta se carga un pelín junto al canto, por dentro (0,1–0,2 u); y en lo
  // pleno no cubre igual: un moteado fino (0,1–0,4 mm) y de poca amplitud
  float r0 = RIM(uMaskB, r, uRegA.zw * px), r1 = RIM(uMaskB, g, uRegB.xy * px), r2 = RIM(uMaskB, b, uRegB.zw * px);
  float r3 = RIM(uMaskC, r, uRegC.xy * px), r4 = RIM(uMaskC, g, uRegC.zw * px);
  float d0 = 0.86 + 0.28 * mott, d1 = 0.86 + 0.28 * fract(mott * 3.7 + 0.3), d2 = 0.86 + 0.28 * fract(mott * 5.3 + 0.6);
  r = dark > 0.5 ? opaqueInk(r, uInk0, m0 * area, thick * d0 * (1.0 + 0.22 * r0)) : layer(r, inkKS(uInk0), m0 * area, thick * d0 * (1.0 + 0.22 * r0));
  r = dark > 0.5 ? opaqueInk(r, uInk1, m1 * area, thick * d1 * (1.0 + 0.22 * r1)) : layer(r, inkKS(uInk1), m1 * area, thick * d1 * (1.0 + 0.22 * r1));
  r = dark > 0.5 ? opaqueInk(r, uInk2, m2 * area, thick * d2 * (1.0 + 0.22 * r2)) : layer(r, inkKS(uInk2), m2 * area, thick * d2 * (1.0 + 0.22 * r2));
  r = dark > 0.5 ? opaqueInk(r, uInk3, m3 * area, thick * d1 * (1.0 + 0.22 * r3)) : layer(r, inkKS(uInk3), m3 * area, thick * d1 * (1.0 + 0.22 * r3));
  r = dark > 0.5 ? opaqueInk(r, uInk4, m4 * area, thick * d0 * (1.0 + 0.22 * r4)) : layer(r, inkKS(uInk4), m4 * area, thick * d0 * (1.0 + 0.22 * r4));
  gloss = (m0 + m1 + m2 + m3 + m4) * area * thick;
  }
  float keyT = thick * (0.95 + 0.12 * mott) * (1.0 + 0.3 * rk_);
  r = dark > 0.5 ? opaqueInk(r, uPaper0, mk * area, keyT) : layer(r, inkKS(uInkK), mk * area, keyT);
  r = layer(r, inkKS(uInkP), min(1.0, mp / 0.84) * mix(1.0, area, 0.5), 1.1 + 0.4 * fld.b);
  if (uMode < 0.5) { gl_FragColor = vec4(srgb(r), alpha); return; }
  // material: espesor y área de la tinta de la imagen, dónde se imprime (la ventana, salvo bajo las franjas
  // — con su reserva de 0,1 u—), el brillo de la tinta y la forma del sello para su sombra
  float knock = coverage;
  if (uLab < 0.5) {
  vec4 ka = texture2D(uMaskB, cv), kc = maps;
  knock = min(ka.r + ka.g + ka.b + kc.r + kc.g, 1.0);
  for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708; vec2 o = vec2(cos(a), sin(a)) * 0.1 * uU * px;
    vec4 b1 = texture2D(uMaskB, cv + o), c1 = texture2D(uMaskC, cv + o);
    knock = min(knock, min(b1.r + b1.g + b1.b + c1.r + c1.g, 1.0)); }
  if (uNegra > 0.5) knock = max(knock, mk);
  }
  float win = area * texture2D(uMaskA, cv).b * (1.0 - knock) * alpha;
  if (uLab < 0.5) win *= 1.0 - fox.b * (1.0 - uNegra);
  // Seis ventanas identificadas en el canal de cobertura, con 31 niveles de borde y de poros.
  if (uLab > 0.5 && win > 0.002) {
    float slot = clamp(floor(fox.b * 255.0 / 40.0 + 0.5) - 1.0, 0.0, 5.0);
    win = (slot * 40.0 + ceil(win * 31.0)) / 255.0;
  }
  gloss = clamp(gloss + mk * area * thick + 0.6 * mp + 0.16 * field * thick, 0.0, 1.0);
  float low = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) low += texture2D(uLow, cv + vec2(float(i), float(j)) * 0.7 / uLowSize).r;
  gl_FragColor = vec4(thick * (0.86 + 0.28 * fract(mott * 2.3 + 0.45)) * (1.0 + 0.1 * fino), win, gloss, low / 9.0);
}`;
  // ── 5 · Cada cuadro: la imagen impresa en su tinta y la luz ──
  const FS_LUZ = HEAD + OPAQUE + `
uniform sampler2D uS0, uS1, uS2, uHt, uSrc, uPal;
uniform vec4 uLight; uniform vec3 uTable, uPaper0, uView; uniform float uHS, uT;
uniform vec4 uBox, uCrop; uniform vec2 uTexel, uImgReg; uniform float uMirror, uLo, uHi, uGamma, uDetail, uN, uCell, uDither, uTinta0;
uniform float uLab, uPhoto, uNegra;
uniform vec4 uBoxes[6], uCrops[6], uLevels[6], uImage[6];
float L1(vec2 q) { return dot(texture2D(uSrc, q).rgb, vec3(0.299, 0.587, 0.114)); }
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float hAt(vec2 uv) { vec4 t = texture2D(uHt, uv); return t.r + t.g / 255.0; }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize, img = imgOf();
  vec4 s0 = texture2D(uS0, uv), s1 = texture2D(uS1, uv), s2 = texture2D(uS2, uv);
  vec3 L = uLight.w > 0.5 ? normalize(uLight.xyz - vec3(gl_FragCoord.xy, 0.0)) : uLight.xyz;
  // la mesa, con la sombra del sello (hacia el lado contrario a la luz) y su sombra de contacto
  vec2 so = L.xy / max(L.z, 0.22) * uT;
  float occ = texture2D(uS2, (gl_FragCoord.xy + so) / uSize).a;
  vec3 col = lin(uTable) * (1.0 - 0.82 * occ) * (1.0 - 0.3 * s2.a);
  float a = s1.a;
  if (a > 0.001) {
    vec3 alb = lin(s1.rgb);
    float gloss = s2.b;
    float peak = (s0.a - 0.5) * 2.0;
    if (uPhoto > 0.5 && s2.g > 0.002) {
      vec4 box = uBox, crop = uCrop, levels = vec4(uLo, uHi, uGamma, uDetail);
      vec4 image = vec4(uN, uCell, uTinta0, uNegra);
      float row = 0.0, cover = s2.g;
      if (uLab > 0.5) {
        float packedWin = floor(s2.g * 255.0 + 0.5);
        float slot = floor(packedWin / 40.0);
        for (int i = 0; i < 6; i++) {
          if (abs(slot - float(i)) < 0.5) {
            box = uBoxes[i]; crop = uCrops[i]; levels = uLevels[i]; image = uImage[i];
          }
        }
        row = slot;
        cover = mod(packedWin, 40.0) / 31.0;
      }
      // La irregularidad de la plancha oscura puede rebasar el rectángulo de la foto: allí solo va tinta fija.
      if (uLab < 0.5 && uNegra > 0.5 && (any(lessThan(img, box.xy - 1.0)) || any(greaterThan(img, box.xy + box.zw + 1.0)))) cover = 0.0;
      // la imagen: la misma cuenta de tintas planas y trama que la estampilla plana, sobre este papel
      vec2 lq = clamp((img - box.xy + uImgReg) / box.zw, 0.0, 1.0);
      if (uMirror > 0.5) lq.x = 1.0 - lq.x;
      vec2 suv = crop.xy + lq * crop.zw, r = uTexel * 3.0;
      float l = L1(suv);
      float b = (L1(suv + vec2(r.x, 0.0)) + L1(suv - vec2(r.x, 0.0)) + L1(suv + vec2(0.0, r.y)) + L1(suv - vec2(0.0, r.y))
        + L1(suv + r) + L1(suv - r) + L1(suv + vec2(r.x, -r.y)) + L1(suv + vec2(-r.x, r.y))) * 0.125;
      // En un fondo oscuro, la escena cede junto al rótulo como en la composición de ETIQUETA.
      if (abs(image.w) > 1.5 && abs(image.w) < 2.5) {
        float f = clamp((image.w > 0.0 ? lq.y : (img.x - box.x) / box.z) / 0.61, 0.0, 1.0);
        float veil = f < 0.5 ? mix(0.95, 0.75, f * 2.0) : 1.5 * (1.0 - f);
        l = mix(l, 0.087, veil); b = mix(b, 0.087, veil);
      }
      float t = clamp((l + (l - b) * levels.w - levels.x) / max(0.05, levels.y - levels.x), 0.0, 1.0);
      float d = 1.0 - pow(t, levels.z);
      // entre una tinta plana y la siguiente, puntos de trama de verdad: una retícula a 45° (paso: dos celdas de la
      // trama de la estampilla, en unidades del sello), con ganancia de punto y el canto del punto movido por el
      // papel y por la tinta que se corre; suavizado en el borde del punto (no discos alineados a los píxeles). En
      // un tono pleno —papel o una tinta— no hay puntos sueltos.
      float kd = d * (image.x - 1.0);
      float k0 = clamp(floor(kd), 0.0, image.x - 1.0), f = clamp(kd - k0, 0.0, 1.0);
      float fg = clamp(f + 0.24 * f * (1.0 - f), 0.0, 1.0);
      vec2 sp = (gl_FragCoord.xy + uImgReg * vec2(1.0, -1.0)) / (2.0 * image.y);
      sp = vec2(sp.x + sp.y, sp.y - sp.x) * 0.70711;
      float spot = 0.04 + 0.92 * (0.5 - 0.25 * (cos(6.2832 * sp.x) + cos(6.2832 * sp.y)));
      spot += 0.1 * peak + 0.1 * (vnoise(img / uU * 9.0 + 11.0) - 0.5);
      float aa = 0.4 / image.y;
      float c = smoothstep(-aa, aa, fg - spot) * smoothstep(0.0, 0.05, f);
      c = max(c, smoothstep(0.95, 1.0, f));
      vec3 inkA = lin(texture2D(uPal, vec2((k0 + 0.5) / 8.0, (row + 0.5) / 6.0)).rgb), inkB = lin(texture2D(uPal, vec2((min(k0 + 1.0, image.x - 1.0) + 0.5) / 8.0, (row + 0.5) / 6.0)).rgb);
      float onA = max(step(0.5, k0), image.z);   // (la tinta 0 es el papel en la CREMA; en el SOL, el amarillo)
      float onB = 1.0;
      if (abs(image.w) > 0.5 && abs(image.w) < 2.5) {
        onA *= 1.0 - step(image.x - 1.5, k0);
        onB = 1.0 - step(image.x - 2.5, k0);
      }
      vec3 albA = mix(alb, rk(ks(alb) + max(ks(inkA) - ks(uPaper0), 0.0) * s2.r), clamp(cover * onA, 0.0, 1.0));
      vec3 albB = mix(alb, rk(ks(alb) + max(ks(inkB) - ks(uPaper0), 0.0) * s2.r), clamp(cover * onB, 0.0, 1.0));
      if (abs(image.w) > 0.5) {
        albA = opaqueInk(alb, inkA, cover * onA, s2.r);
        albB = opaqueInk(alb, inkB, cover * onB, s2.r);
      }
      alb = mix(albA, albB, c);
      gloss = clamp(gloss + 0.55 * cover * s2.r * mix(onA, onB, c), 0.0, 1.0);
    }
    vec3 N = vec3(s0.xy * 2.0 - 1.0, 0.0); N.z = sqrt(max(0.05, 1.0 - dot(N.xy, N.xy)));
    // la tinta llena las rugosidades: su superficie es algo más lisa
    N = normalize(mix(N, vec3(0.0, 0.0, 1.0), 0.45 * gloss));
    float diff = max(dot(N, L), 0.0);
    float shade = min(0.3 + 0.7 * diff / max(L.z, 0.36), 1.22);   // (el canto que da a la luz brilla, sin quemarse a blanco)
    // microsombras: las fibras altas tapan la luz rasante
    vec2 ld = L.xy; float ll = length(ld);
    if (ll > 0.05) {
      ld /= ll; float tanE = L.z / ll, h0 = hAt(uv), sh = 0.0;
      for (int i = 1; i <= 5; i++) { float s = float(i) * 0.07 * uU; float dz = (hAt(uv + ld * s / uSize) - h0) * uHS * uU - s * tanE; sh = max(sh, clamp(dz / (0.025 * uU), 0.0, 1.0)); }
      shade *= 1.0 - 0.45 * sh;
    }
    // el brillo: el papel es mate (un velo ancho y débil); la tinta, satinada. Con el aparato, la luz y el ojo
    // giran juntos respecto al papel: el brillo de la tinta se corre al inclinar
    vec3 Hh = normalize(L + uView);
    float spec = (0.018 + 0.13 * gloss) * pow(max(dot(N, Hh), 0.0), mix(6.0, 22.0, gloss)) * step(0.0, dot(N, L));
    vec3 paper = alb * shade * s0.b + vec3(spec);
    col = mix(col, paper, a);
  }
  gl_FragColor = vec4(srgb(col), 1.0);
}`;

  // La gráfica: el contexto y los programas. Con KHR_parallel_shader_compile, los programas se compilan sin
  // trabar el visor (se pregunta en cada cuadro si ya están: 'compila' mientras tanto); sin ella, o en una foto,
  // se espera.
  function init(block) {
    if (G.gl) { if (G.gl.isContextLost()) return false; return G.ready ? true : comprobar(block); }
    if (G.failed) return false;
    try {
      const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 16;
      const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('PAPEL: sin WebGL');
      const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
      if (!hp || hp.precision < 16) throw new Error('PAPEL: sin precisión alta');
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G.canvas === canvas) { G.lost++; drop(true); } });
      G.canvas = canvas; G.gl = gl; G.ready = false; G.t0 = now(); G.esperas = 0;
      G.ext = gl.getExtension('KHR_parallel_shader_compile');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const prog = (name, vs, fs, attrs) => {
        const pr = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
        gl.attachShader(pr, v); gl.attachShader(pr, f);
        attrs.forEach((a, i) => gl.bindAttribLocation(pr, i, a));
        gl.linkProgram(pr);
        return { name, pr, v, f };
      };
      G.raw = [prog('fib', VS_FIB, FS_FIB, ['p', 'aA', 'aB']), prog('key', VS_QUAD, FS_KEY, ['p']), prog('alt', VS_QUAD, FS_ALT, ['p']), prog('nrm', VS_QUAD, FS_NRM, ['p']),
        prog('alb', VS_QUAD, FS_ALB, ['p']), prog('luz', VS_QUAD, FS_LUZ, ['p'])];
      return comprobar(block);
    } catch (error) {
      console.warn(error && error.message || error);
      G.failed = true; drop(false);
      return false;
    }
  }
  function comprobar(block) {
    const gl = G.gl;
    try {
      if (!block && G.ext) for (const r of G.raw) if (!gl.getProgramParameter(r.pr, G.ext.COMPLETION_STATUS_KHR)) return 'compila';
      G.progs = {};
      for (const r of G.raw) {
        if (!gl.getProgramParameter(r.pr, gl.LINK_STATUS)) {
          const why = gl.getShaderInfoLog(r.f) || gl.getShaderInfoLog(r.v) || gl.getProgramInfoLog(r.pr);
          throw new Error('PAPEL: ' + r.name + ': ' + why);
        }
        const loc = {}, pr = r.pr;
        G.progs[r.name] = { pr, u: n => (n in loc ? loc[n] : (loc[n] = gl.getUniformLocation(pr, n))) };
      }
      G.raw = null;
      G.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, G.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      G.src = texture(gl.LINEAR, 1, 1); G.pal = texture(gl.NEAREST, 8, 6); G.palKey = ''; G.source = null;
      G.inits++; G.ready = true; G.msInit = now() - G.t0;
      return true;
    } catch (error) {
      console.warn(error && error.message || error);
      G.failed = true; drop(false);
      return false;
    }
  }
  function texture(filter, w, h, data) {
    const gl = G.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data || null);
    return t;
  }
  function fromCanvas(c, filter) {
    const gl = G.gl, t = texture(filter || gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    return t;
  }
  // ── El banco: telas de la gráfica y lienzos ya creados, para el horneado que sigue ──
  // En un teléfono, crear una tela del tamaño del visor cuesta de 15 a 30 ms, y un lienzo, de 7 a 17; cada horneado
  // pide seis y cinco. Lo que se suelta (solo medidas de visor) se guarda un rato y el siguiente horneado lo reusa:
  // toda pasada escribe la tela entera, así que lo que traía no cuenta.
  const BANCO = { telas: [], lienzos: [], buenas: { gl: null, medidas: new Set() } };
  let VEL = 1, VEL_MEDIDA = false;
  const PUNTOS_REF = 1860000;           // el visor de un teléfono (1024 × 1816): a esa medida van los pesos de los pasos
  const BANCO_PUNTOS = 2400000, BANCO_TELAS = 8, BANCO_LIENZOS = 6, BANCO_TELAS_MS = 20000, BANCO_LIENZOS_MS = 5000;
  const REINICIA = typeof CanvasRenderingContext2D !== 'undefined' && typeof CanvasRenderingContext2D.prototype.reset === 'function';
  const telasEnBanco = (w, h) => BANCO.telas.reduce((n, e) => n + (e.x.w === w && e.x.h === h ? 1 : 0), 0);
  const lienzosEnBanco = (w, h) => BANCO.lienzos.reduce((n, e) => n + (e.c.width === w && e.c.height === h ? 1 : 0), 0);
  // (sinEspera: a medio horneado del visor. Comprobar la tela espera a que la gráfica acabe todo lo que tiene
  //  encolado —las máscaras recién dibujadas: 50 a 170 ms en un teléfono—, así que ahí no se comprueba si una tela
  //  igual, de la misma medida, ya salió bien en esta gráfica.)
  function nuevaTela(w, h, filter, sinEspera) {
    const t0 = now();
    const gl = G.gl, t = texture(filter, w, h), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const medida = w + 'x' + h;
    if (sinEspera && BANCO.buenas.gl === gl && BANCO.buenas.medidas.has(medida)) return { t, f, w, h };
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('PAPEL: sin tela de gráfica');
    if (BANCO.buenas.gl !== gl) BANCO.buenas = { gl, medidas: new Set() };
    BANCO.buenas.medidas.add(medida);
    // (comprobar la tela espera a la gráfica: lo que tarda dice qué tan rápida es en este aparato —1 = el teléfono
    //  de referencia—, y con eso se ajustan los pesos de los pasos: una computadora hornea en tres cuadros)
    if (w * h >= 500000) { const v = clamp((now() - t0) / (16 * w * h / PUNTOS_REF), 0.12, 1.5); VEL = VEL_MEDIDA ? VEL * 0.6 + v * 0.4 : v; VEL_MEDIDA = true; }
    return { t, f, w, h };
  }
  function target(w, h, filter, sinEspera) {
    const i = BANCO.telas.findIndex(e => e.x.w === w && e.x.h === h);
    if (i < 0) return nuevaTela(w, h, filter, sinEspera);
    const gl = G.gl, x = BANCO.telas.splice(i, 1)[0].x;
    gl.bindTexture(gl.TEXTURE_2D, x.t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    return x;
  }
  function borrarTela(x) { G.gl.deleteFramebuffer(x.f); G.gl.deleteTexture(x.t); }
  function freeTarget(x) {
    if (!x || !G.gl) return;
    if (x.w * x.h > BANCO_PUNTOS) { borrarTela(x); return; }
    if (BANCO.telas.length >= BANCO_TELAS) borrarTela(BANCO.telas.shift().x);
    BANCO.telas.push({ x, at: now() });
  }
  function soltarLienzo(c) {
    if (!c || !c.width) return;
    if (!REINICIA || c.width * c.height > BANCO_PUNTOS || c.width * c.height < 200000) { c.width = 0; c.height = 0; return; }
    if (BANCO.lienzos.length >= BANCO_LIENZOS) { const v = BANCO.lienzos.shift().c; v.width = 0; v.height = 0; }
    BANCO.lienzos.push({ c, at: now() });
  }
  // (lost: la gráfica ya no existe; sus telas se fueron con ella)
  function vaciarBanco(lost) {
    if (!lost && G.gl) for (const e of BANCO.telas) borrarTela(e.x);
    BANCO.telas.length = 0;
    for (const e of BANCO.lienzos) { e.c.width = 0; e.c.height = 0; }
    BANCO.lienzos.length = 0;
  }
  function barrerBanco(t) {
    for (let i = BANCO.telas.length - 1; i >= 0; i--) if (t - BANCO.telas[i].at > BANCO_TELAS_MS) borrarTela(BANCO.telas.splice(i, 1)[0].x);
    for (let i = BANCO.lienzos.length - 1; i >= 0; i--) if (t - BANCO.lienzos[i].at > BANCO_LIENZOS_MS) { const c = BANCO.lienzos.splice(i, 1)[0].c; c.width = 0; c.height = 0; }
  }
  // Una franja de una pasada (de abajo arriba): la misma pasada, repartida en varios cuadros del visor.
  function franja(w, h, i, n) { const gl = G.gl, y0 = Math.round(h * i / n), y1 = Math.round(h * (i + 1) / n); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, w, y1 - y0); }
  function quadPass(prog, fb, w, h, set) {
    const gl = G.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb ? fb.f : null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(prog.pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
    let unit = 0;
    const api = {
      f: (n, ...v) => { const l = prog.u(n); if (l) gl['uniform' + v.length + 'f'](l, ...v); },
      a: (n, v) => { const l = prog.u(n + '[0]'); if (l) gl.uniform4fv(l, v); },
      t: (n, tex) => { const l = prog.u(n); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); if (l) gl.uniform1i(l, unit); unit++; },
    };
    set(api);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // Suelta todo lo de la gráfica (lost: el sistema se la llevó; se rehace al pintar).
  function drop(lost) {
    abandonar();
    for (const b of bakes.values()) freeBake(b, lost);
    bakes.clear(); last = null;
    for (const g of geos.values()) { g.vbo = null; g.vboPos = null; }
    vaciarBanco(lost);
    const gl = G.gl;
    if (gl && !lost) { try { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } catch (_) {} }
    if (G.canvas) { G.canvas.width = 1; G.canvas.height = 1; }
    G.gl = null; G.canvas = null; G.progs = {}; G.raw = null; G.ready = false; G.quad = null; G.src = null; G.source = null; G.pal = null; G.palKey = '';
  }

  // ══ LO QUIETO ════════════════════════════════════════════════════════════════════════════
  // ── Fibras y campos lentos, por semilla y formato (no dependen del tamaño ni del desgaste) ──
  const geos = new Map();
  const MARGEN = 1.6;                    // u: las fibras siguen un poco fuera del canto (las rotas)
  // (por pasos: en el visor se reparte entre cuadros; ver armarPasos)
  function* geometriaPasos(seed, Wu, Hu, density, tm) {
    const PT = PAPELES[tipo], key = tipo + ':' + (seed >>> 0) + ':' + Wu.toFixed(2) + ':' + Hu.toFixed(2) + ':' + density;
    let g = geos.get(key);
    if (g) { g.at = now(); return g; }
    let t0 = now(), ms = 0;
    const pausa = () => { ms += now() - t0; tm.geo += now() - t0; };
    // campos lentos (1 muestra por u): formación (R), densidad de la tinta (G), zonas rozadas (B), exposición (A)
    const x0 = -MARGEN - 1, y0 = -MARGEN - 1, fw = Math.ceil(Wu + 2 * MARGEN + 2), fh = Math.ceil(Hu + 2 * MARGEN + 2);
    const fields = new Uint8Array(fw * fh * 4), F = new Float32Array(fw * fh);
    const s = seed >>> 0, fbm = FlipSello.fbm, ra = _stampHash(3, 521, s) * Math.PI, rc = Math.cos(ra), rs = Math.sin(ra);
    for (let y = 0, i = 0; y < fh; y++) {
      if (y && now() - t0 >= 4) { pausa(); yield; t0 = now(); }
      for (let x = 0; x < fw; x++, i++) {
        const X = x0 + x, Y = y0 + y;
        // flóculos: dos escalas (de 1 a 4 mm), con contraste
        const f = clamp((fbm(X / 4.2, Y / 4.2, s + 501) * 0.65 + fbm(X / 1.6, Y / 1.6, s + 503) * 0.35 - 0.5) * 2.4 + 0.5, 0, 1);
        F[i] = f;
        fields[i * 4] = Math.round(f * 255);
        fields[i * 4 + 1] = Math.round(clamp((fbm(X / 2.6, Y / 2.6, s + 511) - 0.5) * 2.2 + 0.5, 0, 1) * 255);
        // (el roce de las manos: a vetas largas en una dirección, no en nubes redondas)
        fields[i * 4 + 2] = Math.round(clamp((fbm((X * rc + Y * rs) / 16, (Y * rc - X * rs) / 3.2, s + 521) - 0.5) * 2.6 + 0.5, 0, 1) * 255);
        fields[i * 4 + 3] = Math.round(clamp((fbm(X / 13, Y / 13, s + 531) - 0.5) * 2.4 + 0.5, 0, 1) * 255);
      }
    }
    const formation = (X, Y) => {
      const fx = clamp(X - x0, 0, fw - 1.001), fy = clamp(Y - y0, 0, fh - 1.001), ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, k = iy * fw + ix;
      return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + fw] * (1 - tx) + F[k + fw + 1] * tx) * ty;
    };
    pausa(); yield; t0 = now();
    // las fibras: largas (las que se ven) y cortas (el fieltro de abajo). Sentido de fabricación por semilla.
    const rnd = prng(s ^ 0x51ed270b);
    const gauss = () => { const a = Math.max(1e-9, rnd()), b = rnd(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); };
    const md = (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.3;
    const AX = -MARGEN, AY = -MARGEN, AW = Wu + 2 * MARGEN, AH = Hu + 2 * MARGEN, area = AW * AH;
    // (un fieltro denso: ninguna fibra sola manda)
    const kinds = PT.fibras.map(k => Object.assign({}, k, { n: Math.round(area * k.n * density) }));
    let maxV = 0;
    for (const k of kinds) maxV += k.n * (2 * (k.S + 1) + 2);
    const pos = new Float32Array(maxV * 2), att = new Uint8Array(maxV * 8);
    let v = 0;
    const put = (x, y, nx, ny, side, w, h, ang) => {
      pos[v * 2] = x; pos[v * 2 + 1] = y;
      const o = v * 8;
      att[o] = Math.round((nx * 0.5 + 0.5) * 255); att[o + 1] = Math.round((ny * 0.5 + 0.5) * 255); att[o + 2] = side > 0 ? 255 : 0;
      att[o + 3] = Math.min(255, Math.round(w / 0.5 * 255));
      att[o + 4] = Math.round(h * 255); att[o + 5] = Math.round((Math.cos(2 * ang) * 0.5 + 0.5) * 255); att[o + 6] = Math.round((Math.sin(2 * ang) * 0.5 + 0.5) * 255);
      v++;
    };
    const P = [], A = [], cortes = [0];
    let count = 0, tick = 0;
    for (const k of kinds) {
      for (let i = 0; i < k.n; i++) {
        if ((++tick & 255) === 0 && now() - t0 >= 4) { pausa(); yield; t0 = now(); }
        const cx = AX + rnd() * AW, cy = AY + rnd() * AH;
        if (rnd() > 0.32 + 0.85 * formation(cx, cy)) continue;
        const L = k.L[0] + (k.L[1] - k.L[0]) * Math.pow(rnd(), 1.6);
        const W = k.W[0] + (k.W[1] - k.W[0]) * rnd();
        const Hh = rnd() < 0.03 ? 1 : k.H[0] + (k.H[1] - k.H[0]) * rnd();
        let th = rnd() < PT.orden[0] ? md + gauss() * PT.orden[1] : rnd() * Math.PI;
        // la línea media: un paseo del ángulo, con algún codo
        const S = k.S, seg = L / S;
        P.length = 0; A.length = 0;
        let x = 0, y = 0, a = th;
        P.push([0, 0]);
        for (let j = 0; j < S; j++) {
          a += gauss() * k.rizo + (rnd() < 0.04 ? (rnd() - 0.5) * 0.9 : 0);
          A.push(a);
          x += Math.cos(a) * seg; y += Math.sin(a) * seg;
          P.push([x, y]);
        }
        const mx = x / 2, my = y / 2;
        // tira: primer punto repetido, pares a un lado y al otro, último repetido (las tiras se unen sin área)
        for (let j = 0; j <= S; j++) {
          const ta = j === 0 ? A[0] : j === S ? A[S - 1] : (A[j - 1] + A[j]) / 2, nx = -Math.sin(ta), ny = Math.cos(ta);
          const t = j / S, w = W * (0.3 + 0.7 * Math.pow(Math.sin(Math.PI * clamp(t, 0.04, 0.96)), 0.45));
          const px = cx + P[j][0] - mx, py = cy + P[j][1] - my;
          if (j === 0) put(px, py, nx, ny, -1, w, Hh, ta);
          put(px, py, nx, ny, -1, w, Hh, ta);
          put(px, py, nx, ny, 1, w, Hh, ta);
          if (j === S) put(px, py, nx, ny, 1, w, Hh, ta);
        }
        count++;
        if (v - cortes[cortes.length - 1] > 160000) cortes.push(v);
      }
    }
    if (cortes[cortes.length - 1] !== v) cortes.push(v);
    pausa();
    g = { key, fields: { data: fields, w: fw, h: fh, x0, y0 }, pos: pos.subarray(0, v * 2), att: att.subarray(0, v * 8), n: v, cortes, fibras: count, vbo: null, at: now(), ms };
    if (geos.size >= 3) { let old = null; for (const [kk, vv] of geos) if (!old || vv.at < old[1].at) old = [kk, vv]; if (old[1].vbo && G.gl) { G.gl.deleteBuffer(old[1].vbo.pos); G.gl.deleteBuffer(old[1].vbo.att); old[1].vbo = null; } geos.delete(old[0]); }
    geos.set(key, g);
    return g;
  }
  function correr(it) { let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  // (en dos pasos: las posiciones y los atributos son ~10 MB de subida en un teléfono)
  function subePos(g) {
    if (g.vbo || g.vboPos) return;
    const gl = G.gl, pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pos); gl.bufferData(gl.ARRAY_BUFFER, g.pos, gl.STATIC_DRAW);
    g.vboPos = pos;
  }
  function vboOf(g) {
    if (g.vbo) return g.vbo;
    subePos(g);
    const gl = G.gl, att = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, att); gl.bufferData(gl.ARRAY_BUFFER, g.att, gl.STATIC_DRAW);
    g.vbo = { pos: g.vboPos, att }; g.vboPos = null;
    return g.vbo;
  }

  // ── Las planchas, como máscaras (una tinta por canal), y las manchas ──
  const KEY = (r, g, b) => [r, g, b];
  const BLACK = [0, 0, 0];
  function lienzo(W, H) {
    const i = BANCO.lienzos.findIndex(e => e.c.width === W && e.c.height === H);
    if (i >= 0) { const c = BANCO.lienzos.splice(i, 1)[0].c; c.getContext('2d').reset(); return c; }
    const c = document.createElement('canvas'); c.width = W; c.height = H; return c;
  }
  // Por pasos, y cada paso avisa antes lo que pesa (ver PESO_CUADRO): un lienzo, una plancha, el matasellos…
  function* mascarasPasos(job, shape, wear, age, tm) {
    const { W, H, R, u, p, frameOn } = job;
    let t0 = now();
    const kp = W * H / PUNTOS_REF;
    function* corte(ms) { tm.masks += now() - t0; yield ms * kp; t0 = now(); }
    const out = { A: null, B: null, C: null, D: null, low: null, win: null };
    let done = false;
    try {
      for (const k of ['A', 'B', 'C', 'D']) { yield* corte(lienzosEnBanco(W, H) ? 2 : 9); out[k] = lienzo(W, H); }
      const ga = out.A.getContext('2d'), gb = out.B.getContext('2d'), gc = out.C.getContext('2d'), gd = out.D.getContext('2d');
      for (const g of job.plates ? [ga, gc, gd] : [ga, gb, gc, gd]) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      const cols = n => p.cols.map((_, i) => n[i] || BLACK);
      if (job.plates) out.windows = yield* job.plates({ ga, gb, gc, gd });
      else if (frameOn && job.compose) { yield* corte(10); out.win = job.compose(ga, { PAPER: BLACK, INK: KEY(255, 0, 0), FIELD: BLACK, cols: cols([]), llave: true, color: false }); }
      else { const q = new Path2D(); q.rect(0, 0, W, H); out.win = { path: q, box: { x: 0, y: 0, w: W, h: H } }; }
      yield* corte(8);
      ga.save(); ga.globalCompositeOperation = 'lighter';
      ga.fillStyle = 'rgb(0,255,0)'; if (shape) ga.fill(shape.path, job.shape ? 'evenodd' : 'nonzero'); else ga.fillRect(0, 0, W, H);
      if (out.win) { ga.fillStyle = 'rgb(0,0,255)'; ga.fill(out.win.path); }
      ga.restore();
      // la forma del sello en chico (para su sombra): una muestra cada 0,9 u
      const k = 1 / (0.9 * u), lw = Math.max(8, Math.round(W * k)), lh = Math.max(8, Math.round(H * k));
      out.low = lienzo(lw, lh);
      const gl2 = out.low.getContext('2d');
      gl2.fillStyle = '#000'; gl2.fillRect(0, 0, lw, lh);
      gl2.scale(lw / W, lh / H); gl2.fillStyle = '#fff';
      if (shape && frameOn) gl2.fill(shape.path, job.shape ? 'evenodd' : 'nonzero'); else gl2.fillRect(0, 0, W, H);
      yield* corte(5);
      // los rayos del sol: papel sin tinta sobre la imagen (canal B de D; la ventana los reserva)
      if (job.field) {
        gd.save(); gd.globalCompositeOperation = 'lighter'; gd.fillStyle = '#00f'; job.field(gd, out.win); gd.restore();
      }
      if (out.win && out.win.sol && window.flipEtiqueta && flipEtiqueta.kit) {
        gd.save(); gd.globalCompositeOperation = 'lighter'; flipEtiqueta.kit.sunGaps(gd, out.win.sol, [0, 0, 255]); gd.restore();
      }
      // las franjas, un color por canal (B: los tres primeros; C: los otros dos)
      if (frameOn && job.compose) {
        yield* corte(8);
        job.compose(gb, { PAPER: BLACK, INK: BLACK, FIELD: BLACK, cols: cols([KEY(255, 0, 0), KEY(0, 255, 0), KEY(0, 0, 255)]), llave: false, color: true });
        yield* corte(10);
        job.compose(gc, { PAPER: BLACK, INK: BLACK, FIELD: BLACK, cols: cols([BLACK, BLACK, BLACK, KEY(255, 0, 0), KEY(0, 255, 0)]), llave: false, color: true });
      }
      // el matasellos (su tinta ya viene desigual, con sus motas), al canal azul de C
      if (job.postmark) {
        yield* corte(25);
        const t = lienzo(W, H), tg = t.getContext('2d');
        FlipSello.postmark(tg, { postmark: job.postmark, u, seed: job.seed }, 1);
        tg.globalCompositeOperation = 'source-in'; tg.fillStyle = 'rgb(0,0,255)'; tg.fillRect(0, 0, W, H);
        gc.save(); gc.globalCompositeOperation = 'lighter'; gc.drawImage(t, 0, 0); gc.restore();
        soltarLienzo(t);
      }
      // las manchas de óxido (foxing): núcleo (R) y halo (G); del tamaño de las de verdad (de 0,05 a 1,5 mm),
      // casi todas chicas, más hacia los cantos y en racimos; solo con desgaste
      const dmg = clamp(wear / 0.5, 0, 1) * age;
      if (dmg > 0.01) yield* corte(10);
      if (dmg > 0.01) {
        const s = (job.seed ^ 0x2545f491) >>> 0, H2 = _stampHash, Wu = R.w / u, Hu = R.h / u;
        const n = Math.round(Wu * Hu / 26 * dmg);
        gd.save(); gd.globalCompositeOperation = 'lighter';
        for (let i = 0; i < n; i++) {
          const px = H2(i, 1, s) * Wu, py = H2(i, 2, s) * Hu, de = Math.min(px, py, Wu - px, Hu - py);
          const cl = FlipSello.fbm(px / 11, py / 11, s + 3);
          if (H2(i, 3, s) > (0.12 + 0.88 * Math.exp(-de / 9)) * (0.35 + 1.3 * Math.max(0, cl - 0.38))) continue;
          const r = u * (0.1 + 2.4 * Math.pow(H2(i, 4, s), 3.2)), x = R.x + px * u, y = R.y + py * u, al = 0.25 + 0.6 * H2(i, 5, s);
          // el halo: amplio y desigual
          for (let kk = 0; kk < 2; kk++) {
            const hx = x + (H2(i, 10 + kk, s) - 0.5) * r * 1.4, hy = y + (H2(i, 12 + kk, s) - 0.5) * r * 1.4, hr = r * (2.2 + 1.6 * H2(i, 14 + kk, s));
            const gr = gd.createRadialGradient(hx, hy, 0, hx, hy, hr);
            gr.addColorStop(0, `rgba(0,255,0,${(0.45 * al).toFixed(3)})`); gr.addColorStop(0.6, `rgba(0,255,0,${(0.18 * al).toFixed(3)})`); gr.addColorStop(1, 'rgba(0,255,0,0)');
            gd.fillStyle = gr; gd.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
          }
          // el núcleo: chico, oscuro, de borde irregular (tres gotas)
          for (let kk = 0; kk < 3; kk++) {
            const cx = x + (H2(i, 20 + kk, s) - 0.5) * r * 0.7, cy = y + (H2(i, 23 + kk, s) - 0.5) * r * 0.7, cr = r * (0.35 + 0.45 * H2(i, 26 + kk, s));
            const gr = gd.createRadialGradient(cx, cy, 0, cx, cy, cr);
            gr.addColorStop(0, `rgba(255,0,0,${(0.55 * al).toFixed(3)})`); gr.addColorStop(0.7, `rgba(255,0,0,${(0.3 * al).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,0,0,0)');
            gd.fillStyle = gr; gd.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
          }
        }
        gd.restore();
      }
      tm.masks += now() - t0;
      done = true;
      return out;
    } finally { if (!done) soltarLienzos(out); }
  }
  function soltarLienzos(M) { for (const k of ['A', 'B', 'C', 'D', 'low']) { soltarLienzo(M[k]); M[k] = null; } }

  // ── Hornear: de las máscaras y las fibras a las cuatro texturas que usa cada cuadro ──
  // Por pasos (un generador): en el visor se avanza unos milisegundos por cuadro, sin trabarlo; en una foto
  // o en la grabación, de un tirón.
  const bakes = new Map();
  let last = null, usado = null;
  const pending = new Map();
  const T = { geo: 0, masks: 0, gl: 0, total: 0, n: 0, pasos: 0, cuadros: 0, pasoMax: 0 };
  function abandonar(lane) {
    for (const [name, p] of pending) {
      if (lane && name !== lane) continue;
      pending.delete(name);
      try { p.it.return(); } catch (_) {}
    }
  }
  function freeBake(b, lost) {
    if (!b || !b.tex) return;
    if (!lost && G.gl) for (const t of Object.values(b.tex)) freeTarget(t);
    b.tex = null;
  }
  function* armarPasos(job) {
    const gl = G.gl, { W, H, R, u, p, frameOn, seed } = job, tm = { geo: 0, masks: 0, gl: 0 };
    const wear = clamp(p.wear, 0, 1), age = clamp(p.age, 0, 1);
    const vivo = () => { if (G.gl !== gl || gl.isContextLost()) throw new Error('PAPEL: se fue la gráfica a medio horneado'); };
    const kp = W * H / PUNTOS_REF, nueva = 16 * kp;
    // Mientras el procesador calcula la geometría la gráfica está libre: se le piden ya las telas y los lienzos del
    // horneado, una cosa por cuadro del visor, y quedan en el banco para cuando toquen.
    const faltan = [];
    if (W * H <= BANCO_PUNTOS) {
      for (let i = telasEnBanco(W, H); i < 6; i++) faltan.push(() => BANCO.telas.push({ x: nuevaTela(W, H, gl.LINEAR), at: now() }));
      if (REINICIA) for (let i = lienzosEnBanco(W, H); i < (job.postmark ? 5 : 4); i++) faltan.push(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d'); BANCO.lienzos.push({ c, at: now() }); });
    }
    let cuadro = T.cuadros;
    const gi = geometriaPasos(seed, R.w / u, R.h / u, job.density || 1, tm);
    let gr = gi.next();
    while (!gr.done) {
      if (faltan.length && T.cuadros !== cuadro && G.gl === gl && !gl.isContextLost()) { cuadro = T.cuadros; faltan.shift()(); }
      yield;
      gr = gi.next();
    }
    const geo = gr.value;
    yield;
    const shape = job.shape ? job.shape() : frameOn ? FlipSello.outline(R, { u, seed, perf: true }) : null;
    const M = yield* mascarasPasos(job, shape, wear, age, tm);
    const tex = {}, tmp = [], masks = [];
    let ok = false, t0 = 0;
    try {
      function* corte(ms) { tm.gl += now() - t0; yield ms; t0 = now(); vivo(); }
      const tela = function* (filter) { yield* corte(telasEnBanco(W, H) ? 1 : nueva); return target(W, H, filter, !!(job.live || job.incremental)); };
      yield;
      t0 = now();
      vivo();
      // 1 · fibras (la geometría sube una vez por semilla y formato)
      if (!geo.vbo) { const kv = geo.n / 650000; yield* corte(10 * kv); subePos(geo); yield* corte(14 * kv); vboOf(geo); }
      const fib = yield* tela(gl.LINEAR); tmp.push(fib);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fib.f);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      // (por tandas de fibras: cada tanda empieza en el primer punto de una fibra, la tira sigue entera)
      for (let c = 1; c < geo.cortes.length; c++) {
        yield* corte(2);
        const pf = G.progs.fib, vb = vboOf(geo);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fib.f); gl.viewport(0, 0, W, H);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(pf.pr);
        gl.uniform2f(pf.u('uSize'), W, H); gl.uniform2f(pf.u('uOrigin'), R.x, R.y); gl.uniform1f(pf.u('uU'), u);
        gl.bindBuffer(gl.ARRAY_BUFFER, vb.pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, vb.att);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 8, 0);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 8, 4);
        gl.drawArrays(gl.TRIANGLE_STRIP, geo.cortes[c - 1], geo.cortes[c] - geo.cortes[c - 1]);
        gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
        gl.flush();
      }
      // 2 · máscaras y campos (una subida por paso)
      yield* corte(7 * kp);
      const tA = fromCanvas(M.A), tL = fromCanvas(M.low), tF = texture(gl.LINEAR, geo.fields.w, geo.fields.h, geo.fields.data);
      masks.push(tA, tL, tF);
      yield* corte(7 * kp);
      const tB = fromCanvas(M.B); masks.push(tB);
      yield* corte(7 * kp);
      const tC = fromCanvas(M.C); masks.push(tC);
      yield* corte(7 * kp);
      const tD = fromCanvas(M.D); masks.push(tD);
      soltarLienzos(M);
      // (los campos van de muestra en muestra: la textura cubre de x0 a x0 + w - 1; se corrige medio texel)
      const fr = [geo.fields.x0 - 0.5, geo.fields.y0 - 0.5, geo.fields.w, geo.fields.h];
      const crease = FlipSello.crease(R, { seed, wear });
      const cr = crease ? [crease.x0, crease.y0, crease.x1, crease.y1] : [0, 0, 1, 1];
      const hr = _stampHash(5, 99, seed >>> 0) < 0.5 ? 1 : -1;
      const creaseK = crease ? [1, hr * (0.6 + 0.6 * wear), wear] : [0, 0, 0];
      const common = s => { s.f('uSize', W, H); s.f('uRect', R.x, R.y, R.w, R.h); s.f('uU', u); };
      const seedF = ((seed >>> 0) % 997) * 0.731;
      // 3 · la llave y la forma suavizadas, y la altura
      const key = yield* tela(gl.LINEAR); tmp.push(key);
      yield* corte(4 * kp);
      quadPass(G.progs.key, key, W, H, s => { common(s); s.t('uMaskA', tA); });
      const alt = tex.alt = yield* tela(gl.NEAREST);
      yield* corte(8 * kp);
      quadPass(G.progs.alt, alt, W, H, s => {
        common(s); s.t('uFib', fib.t); s.t('uMaskA', tA); s.t('uFields', tF); s.t('uLow', tL); s.t('uKey', key.t);
        s.f('uField', ...fr); s.f('uSeed', seedF);
        s.f('uHoles', shape && shape.pitchX || 1, shape && shape.pitchY || 1, shape && shape.radius || 0, job.shape ? 2 : shape ? 1 : 0);
        s.f('uCrease', ...cr); s.f('uCreaseK', ...creaseK);
        s.f('uPress', frameOn ? 0.16 : 0);
        const A = PAPELES[tipo].alto; s.f('uAltoA', A[0], A[1], A[2], A[3]); s.f('uAltoB', A[4], A[5], A[6], A[7]); s.f('uBorroso', PAPELES[tipo].borroso);
      });
      gl.flush();
      // 4 · normales
      const nrm = tex.nrm = yield* tela(gl.LINEAR);
      yield* corte(6 * kp);
      quadPass(G.progs.nrm, nrm, W, H, s => { common(s); s.t('uHt', alt.t); s.t('uKey', key.t); s.f('uPress', frameOn ? 0.16 : 0); s.f('uHS', PAPELES[tipo].relieve); s.f('uRim', frameOn ? CANTO : 0); s.f('uCrease', ...cr); s.f('uCreaseK', ...creaseK); });
      gl.flush();
      // 5 · albedo y material
      const k = (window.flipEtiqueta && flipEtiqueta.kit) || {};
      const PAPER0 = toLin(k.PAPER || [236, 224, 199]), INK = toLin(k.INK || [30, 27, 25]);
      // (PAPER: el tono del papel nuevo, del crema al marfil hondo)
      const tone = 1 - 0.06 * clamp((age - 0.3) / 0.7, 0, 1);
      const PAPER = [PAPER0[0] * tone, PAPER0[1] * tone * 0.99, PAPER0[2] * tone * 0.96];
      const cols = p.cols.map(toLin), ink = i => cols[i] || PAPER0;
      const reg = i => { const a = _stampHash(i, 71, seed >>> 0) * 6.283, r = (0.04 + 0.08 * _stampHash(i, 72, seed >>> 0)) * u; return [Math.cos(a) * r, Math.sin(a) * r]; };
      const lowSize = [Math.max(8, Math.round(W / (0.9 * u))), Math.max(8, Math.round(H / (0.9 * u)))];
      const albSet = mode => s => {
        common(s);
        s.t('uMaskA', tA); s.t('uMaskB', tB); s.t('uMaskC', tC); s.t('uMaskD', tD); s.t('uNrm', nrm.t); s.t('uHt', alt.t); s.t('uFib', fib.t); s.t('uFields', tF); s.t('uLow', tL); s.t('uKey', key.t); s.f('uPress', frameOn ? 0.16 : 0);
        s.f('uField', ...fr); s.f('uMode', mode); s.f('uAge', age); s.f('uWear', wear); s.f('uSeed', seedF); s.f('uLab', job.plates ? 1 : 0); s.f('uNegra', job.negra ? 1 : 0); s.f('uFieldInk', ...toLin(k.FIELD || [24, 22, 21]));
        s.f('uPaper0', ...PAPER0); s.f('uPaper', ...PAPER); s.f('uInkK', ...INK);
        s.f('uInk0', ...ink(0)); s.f('uInk1', ...ink(1)); s.f('uInk2', ...ink(2)); s.f('uInk3', ...ink(3)); s.f('uInk4', ...ink(4)); s.f('uInkP', ...toLin([30, 28, 31]));
        s.f('uRegA', 0, 0, ...reg(0)); s.f('uRegB', ...reg(1), ...reg(2)); s.f('uRegC', ...reg(3), ...reg(4));
        s.f('uCrease', ...cr); s.f('uCreaseK', ...creaseK); s.f('uLowSize', ...lowSize);
      };
      // (la pasada más cara: por franjas, cada una en su cuadro del visor)
      tex.alb = yield* tela(gl.LINEAR);
      for (let i = 0; i < 4; i++) { yield* corte(12 * kp); franja(W, H, i, 4); quadPass(G.progs.alb, tex.alb, W, H, albSet(0)); gl.disable(gl.SCISSOR_TEST); gl.flush(); }
      tex.mat = yield* tela(job.plates ? gl.NEAREST : gl.LINEAR);
      for (let i = 0; i < 2; i++) { yield* corte(9 * kp); franja(W, H, i, 2); quadPass(G.progs.alb, tex.mat, W, H, albSet(1)); gl.disable(gl.SCISSOR_TEST); gl.flush(); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      tm.gl += now() - t0;
      ok = true;
    } finally {
      // (al terminar, al fallar o si se abandona a medias: lo provisional se suelta)
      if (G.gl === gl) { for (const t of masks) gl.deleteTexture(t); for (const x of tmp) freeTarget(x); if (!ok) for (const t of Object.values(tex)) freeTarget(t); }
      soltarLienzos(M);
    }
    T.geo = tm.geo; T.masks = tm.masks; T.gl = tm.gl; T.total = tm.geo + tm.masks + tm.gl; T.n++;
    return { tex, win: M.win, windows: M.windows, R, u, W, H, frameOn, thumb: job.thumb, relieve: PAPELES[tipo].relieve, bytes: W * H * 16, at: now() };
  }
  // u de relieve por unidad de altura (una fibra queda con pendientes de ~0,2–0,3: papel calandrado) ·
  // inclinación del bisel del canto
  const CANTO = 0.65;
  const PRESUPUESTO = 7;                // ms de horneado por cuadro del visor
  const PRESUPUESTO_SOLO = 20;          // … y cuando el visor no tiene qué pintar mientras tanto (la primera vez)
  // Lo que un cuadro del visor le encola a la gráfica, en ms de un teléfono a PUNTOS_REF. Cada paso avisa lo que
  // pesa ANTES de hacerlo (yield peso): si con él el cuadro se pasa, se deja para el siguiente. Sin esto los pasos
  // de la gráfica, que no le cuestan nada al procesador, se juntaban todos en un cuadro y la trababan 100–200 ms.
  const PESO_CUADRO = 22;

  // ══ UN CUADRO ════════════════════════════════════════════════════════════════════════════
  const stats = { frames: 0, ms: 0, msAvg: 0, via: '' };
  function keyOf(job) {
    const p = job.p;
    if (job.key) return [tipo, p.diseno, job.W, job.H, job.key].join(':');
    return [tipo, p.diseno, job.W, job.H, job.frameOn ? 1 : 0, job.seed >>> 0, p.juego, p.post ? 1 : 0, job.year, p.textos.nombre, p.wear, p.age, p.cols.map(c => c.join(',')).join('|')].join(':');
  }
  function sweep(t, keep) {
    for (const [k, b] of bakes) if (b !== keep && t - b.used > 5000) { freeBake(b); bakes.delete(k); }
    barrerBanco(t);
    if (bakes.size <= 3) return;
    const removeOldest = (thumb, limit) => {
      const list = [...bakes.entries()].filter(([, b]) => !!b.thumb === thumb);
      list.sort(([, a], [, b]) => b.used - a.used);
      for (const [k, b] of list.slice(limit)) if (b !== keep) { freeBake(b); bakes.delete(k); }
    };
    removeOldest(false, 3);
    removeOldest(true, 12);
  }
  // job: { source, srcW, srcH, ctx, mirror, W, H, p, frameOn, seed, live, year, R, u, compose, postmark, quant }
  function render(job) {
    if (material !== 'fisico' || !DISENOS[job.p.diseno]) return false;
    if (G.gl && G.gl.isContextLost()) return 'perdida';
    // (la compilación en paralelo se espera unos cuadros; si quien pinta no suelta el hilo —una ráfaga de
    //  cuadros seguidos—, o no acaba en ~250 ms, se termina ahí)
    let listo = init(!job.live && !job.incremental);
    if (listo === 'compila' && (++G.esperas > 6 || now() - G.t0 > 250)) listo = init(true);
    if (!listo) return false;
    if (listo === 'compila') { LUZ.activa = now(); return 'espera'; }
    G.esperas = 0;
    const t0 = now(), gl = G.gl;
    if (job.live && !job.thumb) LUZ.activa = t0;
    if (job.live && !job.thumb) { oir(true); pasoLuz(t0); }
    const key = keyOf(job);
    let b = bakes.get(key);
    const lane = job.thumb ? 'coleccion' : job.incremental ? job.ctx : 'visor';
    let pend = pending.get(lane);
    try {
      if (!b) {
        const base = [job.p.diseno, job.W, job.H, job.frameOn ? 1 : 0, job.seed >>> 0, job.base].join(':');
        if (!job.live && !job.incremental) {
          // CÁMARA: foto o grabación, de un tirón (si el visor lo estaba horneando, se termina ese)
          if (pend && pend.key === key) { pending.delete(lane); b = correr(pend.it); } else b = correr(armarPasos(job));
          bakes.set(key, b); last = { key, base, b };
        } else {
          // el visor: unos milisegundos por cuadro; mientras, el horneado anterior de este tamaño (al mover un
          // mando) o, la primera vez, el cuadro que ya estaba. Lo que esté a medias se termina antes de empezar otro.
          if (pend && pend.base !== base) { abandonar(lane); pend = null; }
          if (!pend) { pend = { key, base, it: armarPasos(job) }; pending.set(lane, pend); }
          const t1 = now();
          const hay = !job.incremental && last && last.base === base && bakes.get(last.key) === last.b;
          const presupuesto = hay || job.thumb || job.incremental ? PRESUPUESTO : PRESUPUESTO_SOLO;
          let r, peso = pend.debe || 0;
          pend.debe = 0;
          do {
            const t2 = now(); r = pend.it.next(); T.pasos++; T.pasoMax = Math.max(T.pasoMax, now() - t2);
            const w = r.done ? 0 : (+r.value || 0) * VEL;
            if (w > 0) { if (peso > 0 && peso + w > PESO_CUADRO) { pend.debe = w; break; } peso += w; }
          } while (!r.done && now() - t1 < presupuesto);
          T.cuadros++;
          if (r.done) { bakes.set(pend.key, r.value); last = { key: pend.key, base: pend.base, b: r.value }; pending.delete(lane); }
          b = bakes.get(key) || (!job.incremental && last && last.base === base && bakes.get(last.key) === last.b ? last.b : null);
          if (!b) return 'espera';
        }
      }
      b.used = t0; usado = b;
      sweep(t0, b);
      const c = G.canvas, W = job.outW || job.W, H = job.outH || job.H;
      const sx = W / b.W, sy = H / b.H, u = b.u * Math.min(sx, sy);
      // La tela de salida solo crece (y vuelve a su medida tras un rato de foto grande).
      if (c.width < W || c.height < H) { c.width = Math.max(c.width, W); c.height = Math.max(c.height, H); G.grande = 0; }
      else if (!job.thumb && c.width * c.height > 2.5 * W * H && (++G.grande > 90 || (job.live && !G.live))) { c.width = W; c.height = H; G.grande = 0; }
      if (!job.thumb) G.live = job.live;
      const sw = job.srcW || 1, sh = job.srcH || 1;
      const k = (window.flipEtiqueta && flipEtiqueta.kit) || {}, P0 = k.PAPER || [236, 224, 199];
      const PAPER0 = toLin(P0), lab = !!b.windows;
      const windows = b.windows || [b.win];
      const inks0 = ink => Math.abs(ink[0] - P0[0]) + Math.abs(ink[1] - P0[1]) + Math.abs(ink[2] - P0[2]) > 3 ? 1 : 0;
      const qs = job.source ? windows.map((win, i) => win && job.quant(win, b.R, i)) : [];
      const photo = qs.some(Boolean);
      const vecs = { uBoxes: [], uCrops: [], uLevels: [], uImage: [] };
      for (let i = 0; i < (lab ? 6 : 1); i++) {
        const win = windows[i], cfg = qs[i];
        const B = win ? win.box : b.R;
        vecs.uBoxes.push(B.x * sx, B.y * sy, B.w * sx, B.h * sy);
        const crop = cfg ? cfg.crop : { sx: 0, sy: 0, sw, sh };
        vecs.uCrops.push(crop.sx / sw, crop.sy / sh, crop.sw / sw, crop.sh / sh);
        const q = cfg && cfg.q;
        vecs.uLevels.push(q ? q.lo : 0, q ? q.hi : 1, q ? q.gamma : 1, q ? q.detail : 0);
        vecs.uImage.push(q ? q.inks.length : 1, q ? q.cell * Math.min(sx, sy) : 1, q ? inks0(q.inks[0]) : 0, cfg ? cfg.opaque || 0 : 0);
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.src);
      if (photo && (!job.still || G.source !== job.source)) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, job.source);
        G.source = job.source;
      }
      gl.bindTexture(gl.TEXTURE_2D, G.pal);
      if (photo) {
        const pk = qs.map(x => x ? x.q.inks.map(c => c.join(',')).join('|') : '-').join('/');
        if (pk !== G.palKey) {
          const data = new Uint8Array(8 * 6 * 4);
          qs.forEach((cfg, row) => { if (cfg) cfg.q.inks.forEach((ink, i) => data.set([...ink, 255], (row * 8 + i) * 4)); });
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 8, 6, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
          G.palKey = pk;
        }
      }
      const pose = job.pose || LUZ;
      quadPass(G.progs.luz, null, W, H, s => {
        s.f('uSize', W, H); s.f('uRect', b.R.x * sx, b.R.y * sy, b.R.w * sx, b.R.h * sy); s.f('uU', u);
        s.t('uS0', b.tex.nrm.t); s.t('uS1', b.tex.alb.t); s.t('uS2', b.tex.mat.t); s.t('uHt', b.tex.alt.t); s.t('uSrc', G.src); s.t('uPal', G.pal);
        s.f('uLight', ...luzPara(W, H, pose)); s.f('uView', pose.ojo[0], -pose.ojo[1], pose.ojo[2]); s.f('uTable', ...(lab ? [11, 10, 9] : [15, 14, 13]).map(v => v / 255));
        s.f('uPaper0', ...PAPER0); s.f('uHS', b.relieve); s.f('uT', 0.45 * u);
        s.f('uLab', lab ? 1 : 0); s.f('uPhoto', photo ? 1 : 0);
        if (lab) for (const [name, data] of Object.entries(vecs)) s.a(name, data);
        else {
          s.f('uBox', ...vecs.uBoxes); s.f('uCrop', ...vecs.uCrops);
          const [lo, hi, gamma, detail] = vecs.uLevels, [n, cell, tinta0, opaque] = vecs.uImage;
          s.f('uLo', lo); s.f('uHi', hi); s.f('uGamma', gamma); s.f('uDetail', detail);
          s.f('uN', n); s.f('uCell', cell); s.f('uTinta0', tinta0); s.f('uNegra', opaque);
        }
        s.f('uTexel', 1 / sw, 1 / sh); s.f('uImgReg', -0.09 * u, 0.06 * u);
        s.f('uMirror', job.mirror ? 1 : 0);
      });
      if (gl.isContextLost()) return 'perdida';
      const ctx = job.ctx;
      ctx.save();
      const dw = job.dstW || W, dh = job.dstH || H;
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.imageSmoothingEnabled = dw !== W || dh !== H;
      ctx.drawImage(c, 0, c.height - H, W, H, 0, 0, dw, dh);
      ctx.restore();
    } catch (error) {
      console.warn(error && error.message || error);
      abandonar(lane);
      return false;
    }
    const ms = now() - t0;
    stats.frames++; stats.ms = ms; stats.msAvg = stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms; stats.via = job.plates ? 'laboratorio' : 'gpu';
    return true;
  }

  // ══ EL VISOR A LA DENSIDAD DEL APARATO ═══════════════════════════════════════════════════
  // El visor se pinta a OUT_W × OUT_H (1024 de ancho) y el navegador lo agranda a la pantalla (×1,31 en un
  // teléfono de densidad 3,4): la fibra fina solo existía en la foto. Con la CREMA de papel físico en el visor de
  // CÁMARA, la tela del visor toma la medida en puntos del aparato de lo que ocupa en pantalla (misma proporción
  // exacta, a lo sumo 2048 de ancho; nunca menos que OUT_W); con cualquier otra cosa, vuelve a OUT_W × OUT_H. Su
  // tamaño en pantalla no cambia (lo fija relayout con estilo). La imagen de la cámara sigue entrando a su
  // resolución de siempre; lo que gana puntos es lo quieto (papel, tinta, luz). Se engancha como gestos.js: envuelve
  // _renderCamEngineFrame (va antes que el recorte del zoom, que lee la medida de la tela).
  const VISOR_DENSIDAD = true, VISOR_MAX = 2048;
  const VISOR = { on: VISOR_DENSIDAD, grande: false, w: 0, h: 0, cambios: 0 };
  function visorQuiere(targetCtx, options) {
    if (!VISOR.on || material !== 'fisico' || G.failed) return false;
    if (!options || options.path !== 'preview' || options.outW || targetCtx.canvas !== display) return false;
    const fam = options.family || (typeof camFamily !== 'undefined' ? camFamily : ''), v = options.variant || (typeof camVariant !== 'undefined' ? camVariant : '');
    if (fam !== 'PRENSA' || !window.flipEstampilla || !(v === 'MIA' || DISENOS[flipEstampilla.diseno(v)])) return false;
    if (typeof activeTab !== 'undefined' && activeTab !== 'cam') return false;
    if ((window.flipPortal && flipPortal.active) || (window.flipLab && flipLab.active)) return false;
    if (typeof _stampClasico !== 'undefined' && _stampClasico) return false;
    return true;
  }
  function medidaVisor() {
    const gcd = (a, b) => b ? gcd(b, a % b) : a, g = gcd(OUT_W, OUT_H) || 1, bw = OUT_W / g, bh = OUT_H / g;
    const r = display.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const want = clamp(Math.round(r.width * dpr), OUT_W, VISOR_MAX), k = Math.max(1, Math.round(want / bw));
    return { w: bw * k, h: bh * k };
  }
  function ajustaVisor(targetCtx, options) {
    if (typeof display === 'undefined' || !display || !targetCtx || targetCtx.canvas !== display) return;
    let w = OUT_W, h = OUT_H;
    const papel = visorQuiere(targetCtx, options);
    if (papel) ({ w, h } = medidaVisor());
    else if (!VISOR.grande) return;
    if (display.width === w && display.height === h) return;
    // Redimensionar borra el visor. El papel puede seguir horneándose durante varios cuadros.
    let anterior;
    if (papel && display.width && display.height) {
      anterior = document.createElement('canvas');
      anterior.width = display.width;
      anterior.height = display.height;
      anterior.getContext('2d').drawImage(display, 0, 0);
    }
    const smooth = targetCtx.imageSmoothingEnabled, quality = targetCtx.imageSmoothingQuality;
    display.width = w; display.height = h;
    targetCtx.imageSmoothingEnabled = smooth; try { if (quality) targetCtx.imageSmoothingQuality = quality; } catch (_) {}
    if (anterior) targetCtx.drawImage(anterior, 0, 0, w, h);
    VISOR.grande = w !== OUT_W || h !== OUT_H; VISOR.w = w; VISOR.h = h; VISOR.cambios++;
  }
  function envolver() {
    if (typeof _renderCamEngineFrame !== 'function' || _renderCamEngineFrame.papel) return;
    const motor = _renderCamEngineFrame;
    const envuelto = function (source, srcW, srcH, targetCtx, mirror, options) {
      try { ajustaVisor(targetCtx, options); } catch (_) {}
      return motor.apply(this, arguments);
    };
    envuelto.papel = true;
    _renderCamEngineFrame = envuelto;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', envolver, { once: true });
  else envolver();

  // ══ PARA PRUEBAS Y PARA COMPARAR ═════════════════════════════════════════════════════════
  function leerTextura(which, rect) {
    const b = usado;
    if (!b || !b.tex || !G.gl) return null;
    const gl = G.gl, t = b.tex[which];
    if (!t) return null;
    const [x, y, w, h] = rect || [0, 0, b.W, b.H];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
    const out = new Uint8Array(w * h * 4);
    gl.readPixels(x, b.H - y - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // (filas de arriba abajo, como un lienzo)
    const flip = new Uint8Array(w * h * 4);
    for (let r = 0; r < h; r++) flip.set(out.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4);
    return { w, h, data: flip, W: b.W, H: b.H, R: b.R, u: b.u };
  }
  window.flipPapel = {
    render,
    cerrarColeccion: () => abandonar('coleccion'),
    activo: diseno => material === 'fisico' && !!DISENOS[diseno],
    material: m => { if (m === 'fisico' || m === 'plano') { material = m; } else if (m === undefined) { /* consulta */ } else material = PAPEL_FISICO ? 'fisico' : 'plano'; return material; },
    // (pruebas) la luz: { az, el } en grados (az 0 = desde la derecha, 90 = desde abajo, en la imagen),
    // [x, y, z], 'fija' para volver a la de fábrica, o nada para preguntar
    luz: spec => {
      if (spec === 'fija' || spec === null) { LUZ.modo = 'fija'; LUZ.dir = LUZ_FIJA.slice(); LUZ.meta = LUZ_FIJA.slice(); LUZ.ojo = [0, 0, 1]; LUZ.ojoMeta = [0, 0, 1]; LUZ.lamp = null; LUZ.upUsed = null; LUZ.up = null; }
      else if (Array.isArray(spec)) { LUZ.modo = 'prueba'; LUZ.dir = norm3(spec); LUZ.meta = LUZ.dir.slice(); LUZ.ojo = [0, 0, 1]; LUZ.ojoMeta = [0, 0, 1]; }
      else if (spec && typeof spec === 'object') {
        const az = spec.az * Math.PI / 180, el = spec.el * Math.PI / 180;
        LUZ.modo = 'prueba'; LUZ.dir = norm3([Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)]); LUZ.meta = LUZ.dir.slice(); LUZ.ojo = [0, 0, 1]; LUZ.ojoMeta = [0, 0, 1];
      }
      return { modo: LUZ.modo, dir: LUZ.dir.map(v => +v.toFixed(5)), meta: LUZ.meta.map(v => +v.toFixed(5)), ojo: LUZ.ojo.map(v => +v.toFixed(5)), lamp: LUZ.lamp, events: LUZ.events, cambios: LUZ.cambios, oyendo: LUZ.oyendo, permiso };
    },
    // (solo pruebas y hojas) el tipo de papel: 'estampilla' (de fábrica) o 'artesanal'; sin nada, el de fábrica
    tipo: t => { const n = PAPELES[t] ? t : PAPELES[PAPEL_TIPO] ? PAPEL_TIPO : 'estampilla'; if (n !== tipo) { tipo = n; abandonar(); for (const b of bakes.values()) freeBake(b); bakes.clear(); last = null; usado = null; } return tipo; },
    // (solo pruebas) el visor a la densidad del aparato (de fábrica, VISOR_DENSIDAD); sin nada, pregunta
    densidad: on => { if (on !== undefined) VISOR.on = on === 'fabrica' ? VISOR_DENSIDAD : !!on; return { on: VISOR.on, grande: VISOR.grande, w: VISOR.w, h: VISOR.h, cambios: VISOR.cambios }; },
    // (pruebas) una lectura del sensor de orientación, como la daría el aparato (beta, gamma en grados)
    sensor: (beta, gamma, t) => { if (LUZ.modo === 'prueba') LUZ.modo = 'fija'; leer(beta, gamma, t == null ? now() : t); return LUZ.meta.slice(); },
    paso: t => pasoLuz(t == null ? now() : t),
    // (pruebas) una textura del último horneado: 'alt' (altura en R + G/255), 'nrm', 'alb', 'mat'
    textura: (which, rect) => leerTextura(which, rect),
    state: () => ({ ...stats, material, ready: !!G.gl && !!G.ready, msInit: G.msInit, paralelo: !!G.ext, failed: G.failed, lost: G.lost, inits: G.inits, bakes: bakes.size, horneado: { ...T }, banco: { telas: BANCO.telas.length, lienzos: BANCO.lienzos.length, velocidad: +VEL.toFixed(2) },
      geo: last && geos.size ? Array.from(geos.values()).map(g => ({ fibras: g.fibras, vertices: g.n, ms: +g.ms.toFixed(1) })) : [], luz: { modo: LUZ.modo, dir: LUZ.dir.slice() } }),
    // (la cámara lleva un rato sin usarse: se suelta todo, también la gráfica; al volver se rehace por pasos)
    // (la geometría más reciente se queda —son números, no gráfica—: al volver no hay que rehacerla)
    release: () => { drop(false); usado = null; let g = null; for (const v of geos.values()) if (!g || v.at > g.at) g = v; geos.clear(); if (g) geos.set(g.key, g); G.failed = false; },
    lose: () => { const e = G.gl && G.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); return !!e; },
    olvidar: () => { abandonar(); for (const b of bakes.values()) freeBake(b); bakes.clear(); last = null; geos.clear(); vaciarBanco(false); },
  };
  return window.flipPapel;
})();
