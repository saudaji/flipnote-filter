// FLIP · PÍXEL FINO (variante de VIRTUAL; la clave de la familia sigue siendo CONSOLA).
//
// Cualquier imagen —la cámara, o una foto o un video abiertos en EDIT— hecha píxel art de detalle, con
// su lámina encima, y que sale también como GIF de verdad. No es un mosaico: es lo que haría a mano
// quien dibuja en píxel.
//   · REJILLA FINA: la pieza mide unos cientos de puntos de lado (240 de lado corto de fábrica). Cada
//     punto es el promedio de lo que cae en él (tantas lecturas como puntos de la fuente le tocan).
//   · RACIMOS, NO SAL Y PIMIENTA: donde la imagen es textura de verdad (follaje, grava), cada punto toma
//     el color del cuadrante más parejo de su vecindad (Kuwahara): salen manchas de varios puntos con
//     forma, de dos a cuatro tonos. Lo demás se limpia con los vecinos que se le parecen (el grano de
//     una pared se va; el degradado y los bordes se quedan); un borde duro queda de un punto; una línea
//     de un punto (una rama) se respeta. Tras la paleta, un punto suelto de otro color que sus cuatro
//     vecinos se funde con ellos, salvo que sea un brillo fuerte.
//   · PALETA CORTA Y PROPIA DE LA ESCENA: hasta 32 colores de fábrica sacados de la imagen por k-medias
//     en un espacio de color perceptual, sin dos tonos pegados (así una rampa tiene pocos escalones) y
//     con el más oscuro y el más claro llevados a los extremos de la escena. Salen las rampas por zona.
//     Es ESTABLE: solo cambia si la escena cambia de verdad (más de un 12 % mejor), a medias y sin
//     cambiar qué color es cuál; con otra fuente (otra foto o video en EDIT, la otra cámara) se rehace
//     de cero; mientras se graba un GIF no se toca.
//   · TRAMADO POCO Y SELECTIVO: cada punto se queda con el color más cercano, salvo en lo liso que cae a
//     medias entre dos tonos vecinos de una rampa: ahí UNA franja corta de damero (50 %), siempre con la
//     misma fase. Con TRAMA alta (más de 0,75), también 25 y 75 %. Nunca en bordes ni en textura. En el
//     visor y en el video, lo que duda se queda como estaba (histéresis) y el ruido se limpia en el
//     tiempo: no hierve.
//   · LA LÁMINA (de fábrica encendida), en una rejilla el doble de fina que la del píxel, como en una
//     lámina de verdad: bandas negras a los lados, una tira de código de barras arriba a la derecha
//     que sale del renglón de texto vertical que lleva a su lado, dos renglones de letra diminuta abajo
//     (fuente de mapa de bits dibujada aquí, con acentos y eñe) y lo que dibujes con el dedo: FIRMA,
//     línea de un punto, o GOTEO, línea oscura de la que escurren gotas de un punto que bajan en bucle.
//     El texto y la firma llevan la tinta que se elija (blanco de fábrica). Todo se mueve arrastrándolo
//     y se quita sacándolo del cuadro; tocar un texto lo edita ahí.
//   · SALIDA: foto (ampliada con píxel parejo: múltiplo entero y un suavizado de un punto), video por la
//     vía de siempre (con tope de 10 s en esta variante) y GIF (gif.js): la tecla GIF hace que el
//     disparador grabe un bucle de hasta 10 s con la paleta corta de la escena, que cae al carrete.
//
//   renderPixel(fuente, anchoFuente, altoFuente, ctx2d, espejo, variante, opciones) → false sin gráfica
//   opciones: pixel (1–8: el lado corto de la pieza es 1200 / (pixel + 2); 3 = 240), colores (8–48),
//     trama (0–1); now, path, outW, outH, motion, own.
(function () {
  'use strict';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const FABRICA = { pixel: 3, colores: 32, trama: 0.6 };
  const VARIANTE = 'PIXEL', FAMILIA = 'CONSOLA';
  const MAXPAL = 64;                       // colores que caben en la tabla de la gráfica
  const CW = 1.5;                          // peso del color frente a la luz al medir distancias
  const BANDA = 0.1;                       // ancho de cada banda negra, en fracción del ancho
  const T_GOTEO = 3;                       // segundos de una vuelta de las gotas (el GIF de una foto dura eso)
  const GIF_MS = 80, GIF_TOPE = 10000;     // un cuadro de GIF cada 80 ms (12,5 por segundo), 10 s como mucho
  const TINTA_B = [244, 244, 240], TINTA_N = [11, 12, 14];
  const LADO = p => Math.round(1200 / (clamp(Math.round(num(p, FABRICA.pixel)), 1, 8) + 2));
  // ── Afinado de la conversión (v136, tras auditar una propuesta externa con las fotos reales): cada
  //    cambio grande se apaga aquí, sin tocar nada más.
  const CRESTAS = true;     // ramas finas: cresta o valle de un punto en la reducción, sin codos dobles ni cortes
  const SOMBRAS = 0.6;      // curva base/detalle: abre los oscuros de en medio (0 = apagada); negro y blanco, en su sitio; los rojos, naranjas y magentas no se aclaran
  const ESTILO = true;      // color que se pinta: en verdes y verde-amarillos, tope de croma, sombra más fría y luz más cálida; los demás colores, tal cual
  const PINCEL = 0.12;      // en lo liso, el contorno entre dos tonos ondula en vez de ir recto (0 = recto)
  // racimos con pesos suaves (no saltan de cuadrante de un cuadro al siguiente): APAGADO. Medido con el video
  // del jardín baja poco el parpadeo en lo quieto (1,27 → 1,13 % de puntos por cuadro) y en un borde duro en
  // diagonal mezcla los dos lados (deja tres colores de en medio en las esquinas de la escalera).
  const KUW_SUAVE = false;
  const AF = { crestas: CRESTAS, sombras: SOMBRAS, estilo: ESTILO, pincel: PINCEL, kuwSuave: KUW_SUAVE };

  // ══ La letra: mapa de bits propio, 5 puntos de alto en mayúscula ═════════════════════════════════
  // Filas 0–4: alto de mayúscula (minúscula de la 1 a la 4), fila 5: descendente. Los acentos de las
  // mayúsculas van en una fila más arriba (−1). Cada glifo: filas separadas por «|», «#» = tinta.
  const G = {
    A: '.##.|#..#|####|#..#|#..#', B: '###.|#..#|###.|#..#|###.', C: '.###|#...|#...|#...|.###', D: '###.|#..#|#..#|#..#|###.',
    E: '####|#...|###.|#...|####', F: '####|#...|###.|#...|#...', G: '.###|#...|#.##|#..#|.###', H: '#..#|#..#|####|#..#|#..#',
    I: '###|.#.|.#.|.#.|###', J: '...#|...#|...#|#..#|.##.', K: '#..#|#.#.|##..|#.#.|#..#', L: '#...|#...|#...|#...|####',
    M: '#...#|##.##|#.#.#|#...#|#...#', N: '#..#|##.#|#.##|#..#|#..#', O: '.##.|#..#|#..#|#..#|.##.', P: '###.|#..#|###.|#...|#...',
    Q: '.##.|#..#|#..#|#.#.|.#.#', R: '###.|#..#|###.|#.#.|#..#', S: '.###|#...|.##.|...#|###.', T: '###|.#.|.#.|.#.|.#.',
    U: '#..#|#..#|#..#|#..#|.##.', V: '#...#|#...#|.#.#.|.#.#.|..#..', W: '#...#|#...#|#.#.#|##.##|#...#', X: '#..#|#..#|.##.|#..#|#..#',
    Y: '#.#|#.#|.#.|.#.|.#.', Z: '####|...#|.##.|#...|####',
    a: '....|.###|#..#|#..#|.###', b: '#...|###.|#..#|#..#|###.', c: '....|.###|#...|#...|.###', d: '...#|.###|#..#|#..#|.###',
    e: '....|.##.|####|#...|.###', f: '.##|#..|###|#..|#..', g: '....|.###|#..#|.###|...#|###.', h: '#...|###.|#..#|#..#|#..#',
    i: '#|.|#|#|#', j: '..#|...|..#|..#|..#|##.', k: '#...|#..#|#.#.|###.|#..#', l: '#.|#.|#.|#.|.#',
    m: '.....|####.|#.#.#|#.#.#|#.#.#', n: '....|###.|#..#|#..#|#..#', o: '....|.##.|#..#|#..#|.##.', p: '....|###.|#..#|###.|#...|#...',
    q: '....|.###|#..#|.###|...#|...#', r: '...|#.#|##.|#..|#..', s: '....|.###|##..|..##|###.', t: '.#.|###|.#.|.#.|..#',
    u: '....|#..#|#..#|#..#|.###', v: '...|#.#|#.#|#.#|.#.', w: '.....|#...#|#.#.#|#.#.#|.#.#.', x: '....|#..#|.##.|.##.|#..#',
    y: '....|#..#|#..#|.###|...#|###.', z: '....|####|..#.|.#..|####',
    0: '.##.|#.##|##.#|#..#|.##.', 1: '.#.|##.|.#.|.#.|###', 2: '###.|...#|.##.|#...|####', 3: '###.|...#|.##.|...#|###.',
    4: '#..#|#..#|####|...#|...#', 5: '####|#...|###.|...#|###.', 6: '.##.|#...|###.|#..#|.##.', 7: '####|...#|..#.|.#..|.#..',
    8: '.##.|#..#|.##.|#..#|.##.', 9: '.##.|#..#|.###|...#|.##.',
    ' ': '..|..|..|..|..', '.': '.|.|.|.|#', ',': '..|..|..|..|.#|#.', ':': '.|#|.|#|.', ';': '..|.#|..|.#|#.',
    '!': '#|#|#|.|#', '¡': '#|.|#|#|#', '?': '###.|...#|.##.|....|.#..', '¿': '..#.|....|.##.|#...|.###',
    "'": '#|#|.|.|.', '"': '#.#|#.#|...|...|...', '-': '...|...|###|...|...', '_': '....|....|....|....|....|####',
    '(': '.#|#.|#.|#.|.#', ')': '#.|.#|.#|.#|#.', '/': '..#|..#|.#.|#..|#..', '+': '...|.#.|###|.#.|...',
    '=': '...|###|...|###|...', '*': '#.#|.#.|#.#|...|...', '#': '.#.#.|#####|.#.#.|#####|.#.#.', '&': '.#..|#.#.|.#..|#.#.|.#.#',
    '%': '#.#|..#|.#.|#..|#.#', '$': '.###|##..|.##.|..##|###.', '·': '.|.|#|.|.', '|': '#|#|#|#|#', '<': '..#|.#.|#..|.#.|..#',
    '>': '#..|.#.|..#|.#.|#..', '[': '##|#.|#.|#.|##', ']': '##|.#|.#|.#|##', '°': '.#.|#.#|.#.|...|...', '@': '.###.|#.###|#.#.#|#.##.|.###.',
    '—': '.....|.....|#####|.....|.....',
  };
  // minúsculas acentuadas: el acento en la fila 0 (encima del ojo de la letra)
  const ACENTO = { 'á': ['a', '..#.'], 'é': ['e', '..#.'], 'ó': ['o', '..#.'], 'ú': ['u', '..#.'], 'ü': ['u', '#..#'], 'ñ': ['n', '.##.'] };
  for (const [ch, [base, row]] of Object.entries(ACENTO)) { const r = G[base].split('|'); r[0] = row; G[ch] = r.join('|'); }
  G['í'] = '.#|..|#.|#.|#.';
  // mayúsculas acentuadas: el acento en la fila −1
  const ACENTO_M = { 'Á': ['A', '..#.'], 'É': ['E', '..#.'], 'Í': ['I', '.#.'], 'Ó': ['O', '..#.'], 'Ú': ['U', '..#.'], 'Ü': ['U', '#..#'], 'Ñ': ['N', '.##.'] };
  const GLIFOS = {};
  function glifo(ch) {
    if (GLIFOS[ch]) return GLIFOS[ch];
    let src = G[ch], arriba = null;
    if (!src && ACENTO_M[ch]) { src = G[ACENTO_M[ch][0]]; arriba = ACENTO_M[ch][1]; }
    if (!src) {
      const base = ch.normalize ? ch.normalize('NFD').replace(/[̀-ͯ]/g, '') : ch;
      src = G[base] || G[base.toUpperCase()] || G['?'];
    }
    const filas = src.split('|'), w = filas[0].length, px = [];
    filas.forEach((f, y) => { for (let x = 0; x < f.length; x++) if (f[x] === '#') px.push(x, y); });
    if (arriba) for (let x = 0; x < arriba.length; x++) if (arriba[x] === '#') px.push(x, -1);
    return (GLIFOS[ch] = { w, px });
  }
  const anchoTexto = s => { let w = 0; for (const ch of s) w += glifo(ch).w + 1; return Math.max(0, w - 1); };
  const ALTO_LINEA = 8;                     // de la fila −1 a la 5, y un punto de aire

  // ══ Color: sRGB ↔ Oklab (en la CPU, para la paleta) ══════════════════════════════════════════════
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function aLab(r, g, b, out, o) {
    const R = LIN[r], Gc = LIN[g], B = LIN[b];
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * Gc + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * Gc + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * Gc + 0.6299787005 * B);
    out[o] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    out[o + 1] = CW * (1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s);
    out[o + 2] = CW * (0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
  }
  const aByte = v => { const c = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055; return Math.round(clamp(c) * 255); };
  function aRgb(L, a, b, out, o) {
    a /= CW; b /= CW;
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
    out[o] = aByte(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
    out[o + 1] = aByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
    out[o + 2] = aByte(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
  }

  // ══ La paleta: k-medias en Oklab, estable ════════════════════════════════════════════════════════
  const PAL = { K: 0, pedido: 0, fuente: undefined, tlo: null, thi: null, lab: new Float32Array(3 * MAXPAL), rgb: new Uint8Array(3 * MAXPAL), at: -1e9, frozen: false, version: 0, cambios: 0 };
  const MUESTRAS = 3600;
  let muestras = new Float32Array(3 * MUESTRAS), nMuestras = 0;
  const pesos = new Float32Array(MUESTRAS);      // lo que es borde cuenta menos (y no pide color propio)
  // Lee las muestras de la imagen ya preparada (RGBA de la gráfica; en alfa, cuánto borde), solo dentro del recuadro.
  function tomaMuestras(buf) {
    const n = Math.min(MUESTRAS, buf.length / 4);
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      aLab(buf[p], buf[p + 1], buf[p + 2], muestras, i * 3);
      pesos[i] = 1 - 0.8 * buf[p + 3] / 255;
    }
    nMuestras = n;
    return n;
  }
  // El negro y el blanco de la escena para la curva de SOMBRAS: los percentiles 2 y 98 de la luz (Oklab) de
  // la reducción, en «toe» (luz percibida en lo oscuro).
  const tK1 = 0.206, tK2 = 0.03, tK3 = (1 + tK1) / (1 + tK2);
  const toeJS = L => 0.5 * (tK3 * L - tK1 + Math.sqrt((tK3 * L - tK1) ** 2 + 4 * tK2 * tK3 * L));
  const _lab = new Float32Array(3);
  function extremosLuz(buf) {
    const Ls = [];
    for (let i = 0; i < buf.length; i += 4) {
      aLab(buf[i], buf[i + 1], buf[i + 2], _lab, 0);
      Ls.push(_lab[0]);
    }
    Ls.sort((a, b) => a - b);
    const lo = Ls[Math.floor(Ls.length * 0.02)] || 0, hi = Ls[Math.floor(Ls.length * 0.98)] || 1;
    return [toeJS(lo), toeJS(Math.max(hi, lo + 0.05))];
  }
  function error(C, K) {
    const S = muestras, n = nMuestras;
    let e = 0;
    for (let i = 0; i < n; i++) {
      const L = S[i * 3], a = S[i * 3 + 1], b = S[i * 3 + 2];
      let best = 1e9;
      for (let j = 0; j < K; j++) { const dl = L - C[j * 3], da = a - C[j * 3 + 1], db = b - C[j * 3 + 2], d = dl * dl + da * da + db * db; if (d < best) best = d; }
      e += best;
    }
    return e / Math.max(1, n);
  }
  function siembra(K) {
    // k-medias++ con semilla fija: la misma escena da la misma paleta
    const S = muestras, n = nMuestras, C = new Float32Array(3 * K), D = new Float32Array(n);
    let r = 12345;
    const azar = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const primero = Math.floor(n / 2);
    C.set(S.subarray(primero * 3, primero * 3 + 3), 0);
    for (let i = 0; i < n; i++) { const dl = S[i * 3] - C[0], da = S[i * 3 + 1] - C[1], db = S[i * 3 + 2] - C[2]; D[i] = dl * dl + da * da + db * db; }
    for (let j = 1; j < K; j++) {
      let total = 0;
      for (let i = 0; i < n; i++) total += D[i];
      let t = azar() * total, pick = n - 1;
      for (let i = 0; i < n; i++) { t -= D[i]; if (t <= 0) { pick = i; break; } }
      C.set(S.subarray(pick * 3, pick * 3 + 3), j * 3);
      for (let i = 0; i < n; i++) { const dl = S[i * 3] - C[j * 3], da = S[i * 3 + 1] - C[j * 3 + 1], db = S[i * 3 + 2] - C[j * 3 + 2], d = dl * dl + da * da + db * db; if (d < D[i]) D[i] = d; }
    }
    return C;
  }
  // Los colores de una rampa no van pegados: el píxel art salta de un tono al siguiente y el tramado
  // hace el resto. Dos colores a menos de SEPARA se funden en uno; un color se añade (hasta el máximo
  // pedido) solo donde algo de la escena queda a más de AÑADE de todos (un rojo pequeño, un brillo).
  const SEPARA = 0.055, AÑADE = 0.09, CAMBIO_ESCENA = 0.06 * 0.06;
  function kmedias(Kmax, inicio, K0, vueltas) {
    const S = muestras, n = nMuestras;
    let K = inicio ? K0 : Kmax;
    const C = new Float32Array(3 * Kmax);
    if (inicio) C.set(inicio.subarray(0, 3 * K)); else C.set(siembra(Kmax));
    const suma = new Float64Array(3 * Kmax), cuenta = new Float64Array(Kmax);
    for (let it = 0; it < vueltas; it++) {
      suma.fill(0); cuenta.fill(0);
      let peor = 0, peorD = -1;
      for (let i = 0; i < n; i++) {
        const L = S[i * 3], a = S[i * 3 + 1], b = S[i * 3 + 2];
        let best = 1e9, bj = 0;
        for (let j = 0; j < K; j++) { const dl = L - C[j * 3], da = a - C[j * 3 + 1], db = b - C[j * 3 + 2], d = dl * dl + da * da + db * db; if (d < best) { best = d; bj = j; } }
        const p = pesos[i];
        suma[bj * 3] += p * L; suma[bj * 3 + 1] += p * a; suma[bj * 3 + 2] += p * b; cuenta[bj] += p;
        if (best > peorD && p > 0.6) { peorD = best; peor = i; }
      }
      // (un color sin nadie se va)
      let k = 0;
      for (let j = 0; j < K; j++) {
        if (!cuenta[j]) continue;
        C[k * 3] = suma[j * 3] / cuenta[j]; C[k * 3 + 1] = suma[j * 3 + 1] / cuenta[j]; C[k * 3 + 2] = suma[j * 3 + 2] / cuenta[j]; cuenta[k] = cuenta[j]; k++;
      }
      K = k;
      // los que quedan pegados se funden (por peso)
      for (;;) {
        let bi = -1, bj = -1, bd = SEPARA * SEPARA;
        for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) { const dl = C[i * 3] - C[j * 3], da = C[i * 3 + 1] - C[j * 3 + 1], db = C[i * 3 + 2] - C[j * 3 + 2], d = dl * dl + da * da + db * db; if (d < bd) { bd = d; bi = i; bj = j; } }
        if (bi < 0) break;
        const wi = cuenta[bi], wj = cuenta[bj], w = Math.max(1, wi + wj);
        for (let c = 0; c < 3; c++) C[bi * 3 + c] = (C[bi * 3 + c] * wi + C[bj * 3 + c] * wj) / w;
        cuenta[bi] = wi + wj;
        C.copyWithin(bj * 3, (K - 1) * 3, K * 3); cuenta[bj] = cuenta[K - 1]; K--;
      }
      if (K < Kmax && peorD > AÑADE * AÑADE) { C.set(S.subarray(peor * 3, peor * 3 + 3), K * 3); cuenta[K] = 1; K++; }
    }
    extremos(C, K);
    return { C: C.subarray(0, 3 * K), K };
  }
  // El más oscuro y el más claro, a los extremos de la escena (el 2 % de cada lado): el promedio de un
  // grupo lava los negros y los blancos, y el píxel art vive de ese contraste.
  function extremos(C, K) {
    const S = muestras, n = nMuestras;
    if (n < 50) return;
    const Ls = new Float32Array(n);
    for (let i = 0; i < n; i++) Ls[i] = S[i * 3];
    const orden = Array.from(Ls).sort((a, b) => a - b), lo = orden[Math.floor(n * 0.02)], hi = orden[Math.floor(n * 0.98)];
    const prom = (test) => { let L = 0, a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) if (test(Ls[i])) { L += S[i * 3]; a += S[i * 3 + 1]; b += S[i * 3 + 2]; c++; } return c ? [L / c, a / c, b / c] : null; };
    let jo = 0, jc = 0;
    for (let j = 1; j < K; j++) { if (C[j * 3] < C[jo * 3]) jo = j; if (C[j * 3] > C[jc * 3]) jc = j; }
    const osc = prom(L => L <= lo), cla = prom(L => L >= hi);
    if (osc && osc[0] < C[jo * 3]) C.set(osc, jo * 3);
    if (cla && cla[0] > C[jc * 3] && jc !== jo) C.set(cla, jc * 3);
  }
  // ESTILO: la búsqueda usa el color de la escena (fila de búsqueda de la tabla: qué color es cada punto no
  // cambia), pero lo que se PINTA lleva la mano de quien dibuja (fila de salida). En los verdes y
  // verde-amarillos (el verde de clorofila de una foto al sol se vuelve neón): croma con tope suave, la
  // sombra un poco más fría (girando por el lado del cian) y la luz un poco más cálida. Lo demás que tiene
  // color se pinta tal cual. En lo neutro (una pared), un empujón leve en el plano de color, que no tiñe
  // de salmón: frío en la sombra, cálido en la luz.
  const R2D = 180 / Math.PI;
  const difH = (a, b) => ((b - a + 540) % 360) - 180;
  function estiliza(L, a, b, out, o) {
    a /= CW; b /= CW;
    const C = Math.hypot(a, b), h = (Math.atan2(b, a) * R2D + 360) % 360;
    const tS = Math.pow(clamp((0.58 - L) / 0.45), 1.15), tL = Math.pow(clamp((L - 0.5) / 0.45), 1.15);
    const frio = h >= 40 && h <= 280 ? 280 - h : -(((h - 280) + 360) % 360);
    const calido = Math.abs(difH(h, 102)) < 60 ? difH(h, 102) : 0;
    // (solo en verdes y verde-amarillos —lo que era neón—: rojos, naranjas, magentas y azules conservan su
    //  croma y su tono, también en la sombra: un rojo en sombra es rojo oscuro, no vino rosado)
    const sv = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
    const wG = sv(60, 85, h) * (1 - sv(170, 195, h));
    const dh = wG * (Math.sign(frio) * Math.min(10, 0.32 * tS * Math.abs(frio)) + Math.max(-5, Math.min(5, 0.36 * tL * calido)));
    const h2 = (h + dh + 360) % 360, wv = Math.exp(-0.5 * (difH(h2, 135) / 25) ** 2), tope = 0.32 - (0.32 - 0.25) * wv;
    const C2 = C + (tope * Math.tanh(C / tope) - C) * wG, ap = C2 * Math.cos(h2 / R2D), bp = C2 * Math.sin(h2 / R2D);
    const ac = a + 0.012 * (tS * Math.cos(280 / R2D) + tL * Math.cos(102 / R2D)), bc = b + 0.012 * (tS * Math.sin(280 / R2D) + tL * Math.sin(102 / R2D));
    const wP = clamp((C - 0.025) / 0.04), wp = wP * wP * (3 - 2 * wP);
    aRgb(L, CW * (wp * ap + (1 - wp) * ac), CW * (wp * bp + (1 - wp) * bc), out, o);
  }
  function ponPaleta(C, K) {
    PAL.K = K;
    PAL.lab.fill(0); PAL.lab.set(C.subarray(0, 3 * K));
    PAL.rgb.fill(0);
    for (let j = 0; j < K; j++) (AF.estilo ? estiliza : aRgb)(C[j * 3], C[j * 3 + 1], C[j * 3 + 2], PAL.rgb, j * 3);
    PAL.version++;
  }
  // Pone al día la paleta con las muestras (Kmax: los colores pedidos; caben menos si la escena no da
  // para más sin pegarlos). frio: desde cero. Devuelve si cambió.
  function actualizaPaleta(Kmax, frio) {
    if (!nMuestras) return false;
    if (frio || PAL.pedido !== Kmax) { const r = kmedias(Kmax, null, 0, 12); ponPaleta(r.C, r.K); PAL.pedido = Kmax; PAL.cambios++; return true; }
    const e0 = error(PAL.lab, PAL.K);
    // otra escena del todo (la paleta puesta le queda lejos): de cero, no a pasitos
    if (e0 > CAMBIO_ESCENA) { const r = kmedias(Kmax, null, 0, 12); ponPaleta(r.C, r.K); PAL.cambios++; return true; }
    const r = kmedias(Kmax, PAL.lab, PAL.K, 2), e1 = error(r.C, r.K);
    if (e0 > e1 * 1.12 + 1e-6) {
      // a medias: la escena cambió, pero el color nuevo llega en dos o tres vueltas, no de golpe (los
      // que siguen en su sitio se acercan; si cambió cuántos hay, se toma la nueva tal cual)
      if (r.K === PAL.K) for (let i = 0; i < 3 * r.K; i++) r.C[i] = PAL.lab[i] + (r.C[i] - PAL.lab[i]) * 0.5;
      ponPaleta(r.C, r.K); PAL.cambios++;
      return true;
    }
    return false;
  }

  // ══ La gráfica ═══════════════════════════════════════════════════════════════════════════════════
  const VERT = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const HEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 vUv;\n';
  // 1 · Reducción: el promedio de lo que cae en cada punto (y, en el visor, limpieza de ruido en el tiempo).
  const DOWN = HEAD + `
    uniform sampler2D uSrc, uPrev; uniform vec4 uCrop; uniform vec2 uBox, uArt, uTaps; uniform float uKeep, uCresta;
    float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    vec3 lin(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    vec3 gam(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    vec3 aLab(vec3 c){ c = lin(c);
      vec3 q = pow(max(vec3(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b), 0.0), vec3(1.0 / 3.0));
      return vec3(0.2104542553 * q.x + 0.7936177850 * q.y - 0.0040720468 * q.z, 1.9779984951 * q.x - 2.4285922050 * q.y + 0.4505937099 * q.z, 0.0259040371 * q.x + 0.7827717662 * q.y - 0.8086757660 * q.z); }
    vec3 deLab(vec3 o){
      vec3 q = vec3(o.x + 0.3963377774 * o.y + 0.2158037573 * o.z, o.x - 0.1055613458 * o.y - 0.0638541728 * o.z, o.x - 0.0894841775 * o.y - 1.2914855480 * o.z); q = q * q * q;
      return gam(vec3(4.0767416621 * q.x - 3.3077115913 * q.y + 0.2309699292 * q.z, -1.2684380046 * q.x + 2.6097574011 * q.y - 0.3413193965 * q.z, -0.0041960863 * q.x - 0.7034186147 * q.y + 1.7076147010 * q.z)); }
    vec3 muestra(vec2 p, vec2 o){ return texture2D(uSrc, uCrop.xy + clamp(p + o, 0.0, 1.0) * uCrop.zw).rgb; }
    // Una rama de menos de un punto: en un corte de cinco muestras (−1, −0,38, 0, +0,38, +1 celdas), un
    // valle (o una cresta) con los dos lados más claros (o más oscuros) —un borde de dos zonas no lo es—,
    // y su centro dentro de esta celda (parábola por las tres de en medio). x: si es; y: cuánto; z: puntaje.
    vec4 corte(vec3 cm2, vec3 cm1, vec3 c0, vec3 cp1, vec3 cp2, out vec3 col){
      float y0 = lu(cm2), y1 = lu(cm1), y2 = lu(c0), y3 = lu(cp1), y4 = lu(cp2);
      float vmin = y2, iD = 2.0; vec3 cD = c0;
      if (y1 < vmin && y1 <= y3) { vmin = y1; iD = 1.0; cD = cm1; } else if (y3 < vmin) { vmin = y3; iD = 3.0; cD = cp1; }
      // (los lados: todo lo que queda a cada lado del extremo, el centro incluido)
      float izqD = iD == 1.0 ? y0 : iD == 3.0 ? max(max(y0, y1), y2) : max(y0, y1);
      float derD = iD == 1.0 ? max(y2, max(y3, y4)) : iD == 3.0 ? y4 : max(y3, y4);
      float promD = min(izqD - vmin, derD - vmin);
      float vmax = y2, iB = 2.0; vec3 cB = c0;
      if (y1 > vmax && y1 >= y3) { vmax = y1; iB = 1.0; cB = cm1; } else if (y3 > vmax) { vmax = y3; iB = 3.0; cB = cp1; }
      float izqB = iB == 1.0 ? y0 : iB == 3.0 ? min(min(y0, y1), y2) : min(y0, y1);
      float derB = iB == 1.0 ? min(y2, min(y3, y4)) : iB == 3.0 ? y4 : min(y3, y4);
      float promB = min(vmax - izqB, vmax - derB);
      bool osc = promD >= promB;
      float prom = osc ? promD : promB, i = osc ? iD : iB;
      col = osc ? cD : cB;
      if (prom < 0.095) return vec4(0.0);
      float xc = i == 1.0 ? -0.38 : i == 3.0 ? 0.38 : 0.0, xl = i == 1.0 ? -1.0 : i == 3.0 ? 0.0 : -0.38, xr = i == 1.0 ? 0.0 : i == 3.0 ? 1.0 : 0.38;
      float yl = i == 1.0 ? y0 : i == 3.0 ? y2 : y1, yc = osc ? vmin : vmax, yr = i == 1.0 ? y2 : i == 3.0 ? y4 : y3;
      float dl = xl - xc, dr = xr - xc, num = dr * dr * (yl - yc) - dl * dl * (yr - yc), den = 2.0 * (dr * (yl - yc) - dl * (yr - yc));
      float pos = xc + (abs(den) > 1e-5 ? clamp(num / den, -0.62, 0.62) : 0.0);
      return vec4(abs(pos) <= 0.53 ? 1.0 : 0.0, prom, prom * max(0.1, 1.0 - 0.65 * abs(pos)), osc ? -1.0 : 1.0);
    }
    void main(){
      float bw = uBox.y - uBox.x;
      vec2 p = vec2(clamp((vUv.x - uBox.x) / bw, 0.0, 1.0), 1.0 - vUv.y);
      vec2 cell = vec2(1.0 / (bw * uArt.x), 1.0 / uArt.y);
      vec3 acc = vec3(0.0);
      for (int j = 0; j < 6; j++) { if (float(j) >= uTaps.y) break;
        for (int i = 0; i < 6; i++) { if (float(i) >= uTaps.x) break;
          vec2 o = (vec2(float(i), float(j)) + 0.5) / uTaps - 0.5;
          vec2 q = clamp(p + o * cell, 0.0, 1.0);
          acc += texture2D(uSrc, uCrop.xy + q * uCrop.zw).rgb;
        } }
      vec3 c = acc / (uTaps.x * uTaps.y);
      float cresta = 0.0;
      if (uCresta > 0.5) {
        vec3 c0 = muestra(p, vec2(0.0)), ey, ex;
        vec4 ry = corte(muestra(p, vec2(0.0, -cell.y)), muestra(p, vec2(0.0, -0.38 * cell.y)), c0, muestra(p, vec2(0.0, 0.38 * cell.y)), muestra(p, vec2(0.0, cell.y)), ey);
        vec4 rx = corte(muestra(p, vec2(-cell.x, 0.0)), muestra(p, vec2(-0.38 * cell.x, 0.0)), c0, muestra(p, vec2(0.38 * cell.x, 0.0)), muestra(p, vec2(cell.x, 0.0)), ex);
        bool y = ry.y >= rx.y; vec4 r = y ? ry : rx;
        // (sobre un fondo parejo: de las cuatro muestras lejanas —una celda a cada lado—, las dos más claras
        //  (o más oscuras, si es cresta clara) se parecen; en la textura de una hoja, no)
        float f0 = lu(muestra(p, vec2(-cell.x, 0.0))), f1 = lu(muestra(p, vec2(cell.x, 0.0))), f2 = lu(muestra(p, vec2(0.0, -cell.y))), f3 = lu(muestra(p, vec2(0.0, cell.y)));
        float hi1 = max(max(f0, f1), max(f2, f3)), lo1 = min(min(f0, f1), min(f2, f3));
        float hi2 = max(min(max(f0, f1), max(f2, f3)), max(min(f0, f1), min(f2, f3)));
        float lo2 = min(max(min(f0, f1), min(f2, f3)), min(max(f0, f1), max(f2, f3)));
        if (r.x > 0.5 && (r.w < 0.0 ? hi1 - hi2 : lo2 - lo1) > 0.07) r.x = 0.0;
        if (r.x > 0.5) {
          // el color de la rama, sin el fondo que el promedio le mezcla (la luz, corregida por el puntaje)
          vec3 lab = aLab(y ? ey : ex);
          lab.x = clamp(lab.x + r.w * 0.42 * r.z, 0.08, 0.97);
          c = deLab(lab);
          cresta = 0.5 + 0.5 * clamp(r.z / 0.18, 0.02, 1.0);
        }
      }
      if (uKeep > 0.0) {
        vec3 pv = texture2D(uPrev, vUv).rgb, d = abs(c - pv);
        float k = uKeep * (1.0 - smoothstep(0.035, 0.11, max(d.r, max(d.g, d.b))));
        c = mix(c, pv, k);
      }
      // (en alfa: 0 si no es rama; más de 0,5 si lo es, y cuánto)
      gl_FragColor = vec4(c, cresta);
    }`;
  // 2 · RACIMOS: donde la imagen es textura de verdad (follaje, grava: los cuatro cuadrantes de 3 × 3
  //     alrededor del punto son disparejos), cada punto toma el promedio del cuadrante más parejo
  //     (filtro de Kuwahara): la textura se vuelve manchas de varios puntos con forma y borde, no sal y
  //     pimienta. En lo demás, el punto toma el promedio de sus vecinos que se le parecen (un filtro
  //     sigma: el grano de una pared y el ruido se van, el degradado y los bordes se quedan) y, en un
  //     borde duro, el lado al que más se parece. Una línea de un punto (una rama, el filo de una hoja)
  //     se queda tal cual. Luego un poco más de color y contraste. En alfa: cuánto NO se debe tramar
  //     ahí (borde, textura o línea), de 0 a 1.
  const DETAIL = HEAD + `
    uniform sampler2D uA; uniform vec2 uTex; uniform float uSat, uCon, uSnap, uRacimo, uVer, uKuwSuave, uSombras, uTlo, uThi;
    const float K1 = 0.206, K2 = 0.03, K3 = 1.17087379;   // la curva «toe» de Oklab (luz percibida en lo oscuro)
    float toe(float L){ float u = K3 * L - K1; return 0.5 * (u + sqrt(u * u + 4.0 * K2 * K3 * L)); }
    float toeInv(float r){ return (r * r + K1 * r) / (K3 * (r + K2)); }
    float lOk(vec3 c){ float y = dot(mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)), vec3(0.2126, 0.7152, 0.0722)); return pow(max(y, 0.0), 1.0 / 3.0); }
    vec3 lin3(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    vec3 gam3(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    vec3 aLab(vec3 c){ c = lin3(c);
      vec3 q = pow(max(vec3(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b), 0.0), vec3(1.0 / 3.0));
      return vec3(0.2104542553 * q.x + 0.7936177850 * q.y - 0.0040720468 * q.z, 1.9779984951 * q.x - 2.4285922050 * q.y + 0.4505937099 * q.z, 0.0259040371 * q.x + 0.7827717662 * q.y - 0.8086757660 * q.z); }
    vec3 deLab(vec3 o){
      vec3 q = vec3(o.x + 0.3963377774 * o.y + 0.2158037573 * o.z, o.x - 0.1055613458 * o.y - 0.0638541728 * o.z, o.x - 0.0894841775 * o.y - 1.2914855480 * o.z); q = q * q * q;
      return gam3(vec3(4.0767416621 * q.x - 3.3077115913 * q.y + 0.2309699292 * q.z, -1.2684380046 * q.x + 2.6097574011 * q.y - 0.3413193965 * q.z, -0.0041960863 * q.x - 0.7034186147 * q.y + 1.7076147010 * q.z)); }
    float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main(){
      vec4 c4 = texture2D(uA, vUv);
      vec3 c = c4.rgb;
      // ramas (de la reducción): un punto de rama en un codo en L (dos vecinos de cruz que se tocan en
      // diagonal) sobra si quitarlo no corta la rama (cruces ≤ 1) y no es punta; de dos que se disputan
      // la esquina se va el de menor puntaje (empate: por su lugar). Se queda el color del fondo de cruz.
      float an = texture2D(uA, vUv + vec2(0.0, uTex.y)).a, as_ = texture2D(uA, vUv - vec2(0.0, uTex.y)).a;
      float ae = texture2D(uA, vUv + vec2(uTex.x, 0.0)).a, aw = texture2D(uA, vUv - vec2(uTex.x, 0.0)).a;
      float ane = texture2D(uA, vUv + uTex).a, asw = texture2D(uA, vUv - uTex).a, anw = texture2D(uA, vUv + vec2(-uTex.x, uTex.y)).a, ase = texture2D(uA, vUv + vec2(uTex.x, -uTex.y)).a;
      float rama = step(0.5, c4.a);
      if (rama > 0.5) {
        float qn = step(0.5, an), qs = step(0.5, as_), qe = step(0.5, ae), qw = step(0.5, aw), qne = step(0.5, ane), qsw = step(0.5, asw), qnw = step(0.5, anw), qse = step(0.5, ase);
        bool codo = (qn > 0.5 && qe > 0.5 && qsw < 0.5) || (qe > 0.5 && qs > 0.5 && qnw < 0.5) || (qs > 0.5 && qw > 0.5 && qne < 0.5) || (qw > 0.5 && qn > 0.5 && qse < 0.5);
        if (codo && qn + qne + qe + qse + qs + qsw + qw + qnw > 1.5) {
          float r0 = qn, r1 = max(qne, min(qn, qe)), r2 = qe, r3 = max(qse, min(qe, qs)), r4 = qs, r5 = max(qsw, min(qs, qw)), r6 = qw, r7 = max(qnw, min(qw, qn));
          float cr = step(r0, 0.5) * step(0.5, r1) + step(r1, 0.5) * step(0.5, r2) + step(r2, 0.5) * step(0.5, r3) + step(r3, 0.5) * step(0.5, r4)
                   + step(r4, 0.5) * step(0.5, r5) + step(r5, 0.5) * step(0.5, r6) + step(r6, 0.5) * step(0.5, r7) + step(r7, 0.5) * step(0.5, r0);
          vec2 px = floor(vUv / uTex);
          float yo = c4.a + 1e-4 * mod(px.x * 7.0 + px.y * 13.0, 19.0), mn = 10.0;
          if (qn > 0.5) mn = min(mn, an + 1e-4 * mod(px.x * 7.0 + (px.y + 1.0) * 13.0, 19.0));
          if (qs > 0.5) mn = min(mn, as_ + 1e-4 * mod(px.x * 7.0 + (px.y - 1.0) * 13.0, 19.0));
          if (qe > 0.5) mn = min(mn, ae + 1e-4 * mod((px.x + 1.0) * 7.0 + px.y * 13.0, 19.0));
          if (qw > 0.5) mn = min(mn, aw + 1e-4 * mod((px.x - 1.0) * 7.0 + px.y * 13.0, 19.0));
          if (cr < 1.5 && yo <= mn) {
            vec3 f = vec3(0.0); float nf = 0.0;
            if (qn < 0.5) { f += texture2D(uA, vUv + vec2(0.0, uTex.y)).rgb; nf += 1.0; }
            if (qs < 0.5) { f += texture2D(uA, vUv - vec2(0.0, uTex.y)).rgb; nf += 1.0; }
            if (qe < 0.5) { f += texture2D(uA, vUv + vec2(uTex.x, 0.0)).rgb; nf += 1.0; }
            if (qw < 0.5) { f += texture2D(uA, vUv - vec2(uTex.x, 0.0)).rgb; nf += 1.0; }
            if (nf > 0.5) c = f / nf;
            rama = 0.0;
          }
        }
      }
      float lc0 = lu(c);
      vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0), sig = vec3(0.0);
      float s0 = 0.0, s1 = 0.0, s2 = 0.0, s3 = 0.0, q0 = 0.0, q1 = 0.0, q2 = 0.0, q3 = 0.0, ns = 0.0;
      vec3 n = c, s = c, e = c, w = c, ne = c, nw = c, se = c, sw = c;
      float nr = 0.0, fs = 0.0, fq = 0.0, fn = 0.0, quita = 0.0; vec3 fc = vec3(0.0);
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
        vec4 p4 = texture2D(uA, vUv + vec2(float(i), float(j)) * uTex);
        vec3 p = p4.rgb;
        float l = lu(p), l2 = l * l;
        if (p4.a < 0.5) { fs += l; fq += l2; fn += 1.0; fc += p; } else nr += 1.0;   // (el fondo: lo que no es rama)
        if (abs(l - lc0) < 0.075) { sig += p; ns += 1.0; }
        if (i <= 0 && j <= 0) { m0 += p; s0 += l; q0 += l2; }
        if (i >= 0 && j <= 0) { m1 += p; s1 += l; q1 += l2; }
        if (i <= 0 && j >= 0) { m2 += p; s2 += l; q2 += l2; }
        if (i >= 0 && j >= 0) { m3 += p; s3 += l; q3 += l2; }
        if (i == 0 && j == 1) n = p; if (i == 0 && j == -1) s = p; if (i == 1 && j == 0) e = p; if (i == -1 && j == 0) w = p;
        if (i == 1 && j == 1) ne = p; if (i == -1 && j == 1) nw = p; if (i == 1 && j == -1) se = p; if (i == -1 && j == -1) sw = p;
      }
      float v0 = q0 / 9.0 - (s0 / 9.0) * (s0 / 9.0), v1 = q1 / 9.0 - (s1 / 9.0) * (s1 / 9.0);
      float v2 = q2 / 9.0 - (s2 / 9.0) * (s2 / 9.0), v3 = q3 / 9.0 - (s3 / 9.0) * (s3 / 9.0);
      vec3 kw = m0; float vm = v0;
      if (v1 < vm) { vm = v1; kw = m1; } if (v2 < vm) { vm = v2; kw = m2; } if (v3 < vm) { vm = v3; kw = m3; }
      kw /= 9.0;
      if (uKuwSuave > 0.5) {
        // pesos suaves (Kuwahara anisótropo, q = 8): cada cuadrante pesa por lo parejo que es, sin ganador
        float w0 = 1.0 / (max(v0, 0.0) + 0.0006), w1 = 1.0 / (max(v1, 0.0) + 0.0006), w2 = 1.0 / (max(v2, 0.0) + 0.0006), w3 = 1.0 / (max(v3, 0.0) + 0.0006);
        w0 *= w0; w0 *= w0; w1 *= w1; w1 *= w1; w2 *= w2; w2 *= w2; w3 *= w3; w3 *= w3;
        kw = (w0 * m0 + w1 * m1 + w2 * m2 + w3 * m3) / (9.0 * (w0 + w1 + w2 + w3));
      }
      // textura de verdad: hasta el cuadrante más parejo es disparejo (junto a un solo borde, no)
      float racimo = uRacimo * smoothstep(0.03, 0.065, sqrt(max(vm, 0.0)));
      float t1 = 0.07, t2 = 0.12, linea = 0.0;
      if (abs(lu(w) - lc0) < t1 && abs(lu(e) - lc0) < t1 && abs(lu(n) - lc0) > t2 && abs(lu(s) - lc0) > t2) linea = 1.0;
      if (abs(lu(n) - lc0) < t1 && abs(lu(s) - lc0) < t1 && abs(lu(w) - lc0) > t2 && abs(lu(e) - lc0) > t2) linea = 1.0;
      if (abs(lu(nw) - lc0) < t1 && abs(lu(se) - lc0) < t1 && abs(lu(ne) - lc0) > t2 && abs(lu(sw) - lc0) > t2) linea = 1.0;
      if (abs(lu(ne) - lc0) < t1 && abs(lu(sw) - lc0) < t1 && abs(lu(nw) - lc0) > t2 && abs(lu(se) - lc0) > t2) linea = 1.0;
      // una rama es una línea: uno a tres vecinos de rama y pocas alrededor; un punto de rama suelto, o un
      // nido de ellas (lo que da la textura fina de una hoja), no lo es: ahí mandan los racimos
      float anillo = step(0.5, an) + step(0.5, as_) + step(0.5, ae) + step(0.5, aw) + step(0.5, ane) + step(0.5, asw) + step(0.5, anw) + step(0.5, ase);
      float fondo = fn > 0.5 ? sqrt(max(fq / fn - (fs / fn) * (fs / fn), 0.0)) : 1.0;
      // (y en medio de una línea: dos vecinos de rama más o menos opuestos —a 135° o más—; los trozos de rama
      //  que da una textura no siguen ninguna dirección)
      float pe = step(0.5, ae), pne = step(0.5, ane), pn = step(0.5, an), pnw = step(0.5, anw), pw = step(0.5, aw), psw = step(0.5, asw), ps = step(0.5, as_), pse = step(0.5, ase);
      float sigue = pe * max(max(pnw, pw), psw) + pne * max(max(pw, psw), ps) + pn * max(max(psw, ps), pse) + pnw * max(ps, pse) + pw * pse;
      if (rama > 0.5 && (anillo < 0.5 || sigue < 0.5 || nr > 10.5 || fondo > 0.12)) {
        // (no era rama: el punto vuelve al color de su fondo, no al extremo que la reducción le puso)
        rama = 0.0;
        if (fn > 0.5) { c = fc / fn; quita = 1.0; }
      }
      linea = max(linea, rama);                       // (una rama de la reducción se queda tal cual)
      racimo *= 1.0 - linea;
      vec3 sh = quita > 0.5 ? c : mix(sig / max(ns, 1.0), c, linea);
      float gx = (lu(ne) + 2.0 * lu(e) + lu(se)) - (lu(nw) + 2.0 * lu(w) + lu(sw));
      float gy = (lu(nw) + 2.0 * lu(n) + lu(ne)) - (lu(sw) + 2.0 * lu(s) + lu(se));
      float edge = clamp(length(vec2(gx, gy)) * 1.2, 0.0, 1.0), borde = smoothstep(0.22, 0.55, edge);
      // en un borde de lo liso, el punto se va con el lado al que más se parece
      vec3 d1 = n, d2 = n; float l1 = lu(n), l2 = l1;
      if (lu(s) < l1) { d1 = s; l1 = lu(s); } if (lu(s) > l2) { d2 = s; l2 = lu(s); }
      if (lu(e) < l1) { d1 = e; l1 = lu(e); } if (lu(e) > l2) { d2 = e; l2 = lu(e); }
      if (lu(w) < l1) { d1 = w; l1 = lu(w); } if (lu(w) > l2) { d2 = w; l2 = lu(w); }
      float lc = lu(c);
      float decide = clamp(abs((lc - l1) - (l2 - lc)) / max(l2 - l1, 1e-3) * 4.0, 0.0, 1.0);
      sh = mix(sh, lc - l1 < l2 - lc ? d1 : d2, uSnap * decide * borde * (1.0 - racimo) * (1.0 - linea));
      sh = mix(sh, kw, racimo);
      float l = lu(sh);
      sh = mix(vec3(l), sh, uSat);
      sh = clamp((sh - 0.5) * uCon + 0.5, 0.0, 1.0);
      if (uSombras > 0.0) {
        // SOMBRAS: base (bilateral en cruz de radio 2) y detalle; la base pasa por una curva que abre los
        // oscuros de en medio (luz percibida, «toe»), con el negro y el blanco de la escena en su sitio; el
        // detalle se refuerza en la sombra y la croma ahogada del oscuro se recupera un poco
        vec3 lab = aLab(sh);
        float L = lab.x, wsum = 2.0, bsum = 2.0 * L;
        for (int k = 0; k < 8; k++) {
          vec2 o = k == 0 ? vec2(0.0, 1.0) : k == 1 ? vec2(0.0, -1.0) : k == 2 ? vec2(1.0, 0.0) : k == 3 ? vec2(-1.0, 0.0) : k == 4 ? vec2(0.0, 2.0) : k == 5 ? vec2(0.0, -2.0) : k == 6 ? vec2(2.0, 0.0) : vec2(-2.0, 0.0);
          float v = lOk(texture2D(uA, vUv + o * uTex).rgb), d = v - L, w = exp(-(d * d) / 0.0392);
          wsum += w; bsum += w * v;
        }
        float Lb = bsum / wsum, det = L - Lb;
        float x = clamp((toe(clamp(Lb, 0.0, 1.0)) - uTlo) / max(1e-4, uThi - uTlo), 0.0, 1.0);
        float xl = x * (1.0 + uSombras) / (1.0 + uSombras * x);
        float ws = clamp(1.0 - x / 0.45, 0.0, 1.0);
        float C = length(lab.yz);
        // (los rojos, naranjas y magentas con color de verdad no pasan por la curva: aclarados se vuelven coral
        //  o vino rosado; un rojo en sombra es rojo oscuro)
        float hh = degrees(atan(lab.z, lab.y)); if (hh < 0.0) hh += 360.0;
        float wR = clamp((1.0 - smoothstep(55.0, 75.0, hh)) + smoothstep(290.0, 310.0, hh), 0.0, 1.0) * smoothstep(0.04, 0.08, C);
        vec2 ab0 = lab.yz;
        if (L < 0.30 && C > 0.005) lab.yz *= min(0.11, C * min(2.4, 0.25 / max(0.07, L))) / C;
        // (a una rama no se le refuerza el detalle: ya viene con su oscuro; reforzado, se despega del resto)
        float Lc = clamp(toeInv(uTlo + (uThi - uTlo) * xl) + (rama > 0.5 ? 1.0 : 1.0 + 0.85 * ws * ws) * det, 0.0, 0.98);
        lab.x = mix(Lc, L, wR); lab.yz = mix(lab.yz, ab0, wR);
        sh = deLab(lab);
      }
      float noTramar = max(max(borde, racimo), linea);
      // (en alfa: 1 exacto si es una rama —ni se trama ni la limpieza la toca—; si no, cuánto no tramar)
      gl_FragColor = vec4(sh, rama > 0.5 ? 1.0 : min(noTramar, 0.99));
      if (uVer > 0.5) gl_FragColor = vec4(borde, racimo, linea, noTramar);   // (para afinar: qué es cada zona)
    }`;
  // 3 · La paleta y el tramado. Cada punto se queda con el color más cercano de la paleta, salvo en lo
  //     liso que cae a medias entre dos tonos VECINOS de una rampa: ahí una franja corta de damero
  //     (50 %). Con TRAMA alta, también 25 y 75 %. Ni en bordes ni en textura. En alfa, el número de
  //     color (+128 si ese punto es de una franja tramada: la limpieza no lo toca).
  const QUANT = HEAD + `
    uniform sampler2D uB, uPal, uPrev; uniform float uN, uDither, uHyst, uGap, uContra, uNiveles, uPincel;
    vec3 lin(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    vec3 oklab(vec3 c){
      c = lin(c);
      float l = pow(max(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 0.0), 1.0 / 3.0);
      float m = pow(max(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 0.0), 1.0 / 3.0);
      float s = pow(max(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 0.0), 1.0 / 3.0);
      return vec3(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        ${CW.toFixed(3)} * (1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s),
        ${CW.toFixed(3)} * (0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s));
    }
    vec3 entrada(float i){ vec3 t = texture2D(uPal, vec2((i + 0.5) / 64.0, 0.25)).rgb; return vec3(t.r, ${CW.toFixed(3)} * (t.g - 0.5), ${CW.toFixed(3)} * (t.b - 0.5)); }
    void main(){
      vec4 b = texture2D(uB, vUv);
      vec3 lab = oklab(b.rgb);
      float d1 = 1e9, d2 = 1e9, i1 = 0.0, i2 = 0.0; vec3 p1 = vec3(0.0), p2 = vec3(0.0);
      for (int i = 0; i < 64; i++) { if (float(i) >= uN) break;
        vec3 p = entrada(float(i)), dd = lab - p; float d = dot(dd, dd);
        if (d < d1) { d2 = d1; i2 = i1; p2 = p1; d1 = d; i1 = float(i); p1 = p; }
        else if (d < d2) { d2 = d; i2 = float(i); p2 = p; }
      }
      // (el par, siempre en el mismo orden —el de menor número primero—: así el damero entre dos tonos
      //  tiene una sola fase en toda la franja, aunque cambie cuál de los dos queda más cerca)
      if (i1 > i2) { float ti = i1; i1 = i2; i2 = ti; vec3 tp = p1; p1 = p2; p2 = tp; }
      vec3 e = p2 - p1; float ee = max(dot(e, e), 1e-8);
      float t0 = clamp(dot(lab - p1, e) / ee, 0.0, 1.0);
      // PINCEL: en lo liso, un campo suave y fijo empuja el umbral entre los dos tonos: el contorno ondula
      // como lo pondría una mano, en vez de seguir la recta que deja la luz de una pared
      if (uPincel > 0.0 && b.a < 0.5) {
        vec2 w = floor(gl_FragCoord.xy);
        t0 = clamp(t0 + uPincel * (0.085 * sin(0.42 * w.x + 1.3 * cos(0.37 * w.y)) + 0.045 * cos(0.71 * w.y - 0.53 * w.x)) / 0.13, 0.0, 1.0);
      }
      bool trama = uDither > 0.0 && sqrt(ee) < uGap && b.a < 0.5;
      float pick, duda, banda = 0.0;
      if (trama) {
        // la franja: solo lo que cae cerca de la mitad entre los dos tonos (uContra la estrecha)
        float tc = clamp((t0 - 0.5) * uContra + 0.5, 0.0, 1.0), t = floor(tc * uNiveles + 0.5) / uNiveles;
        vec2 f = mod(floor(gl_FragCoord.xy), 2.0);
        float thr = (mod(f.x * 2.0 + f.y * 3.0, 4.0) + 0.5) / 4.0;     // matriz de 2 × 2: damero al 50 %
        pick = t > thr ? 1.0 : 0.0;
        banda = t > 0.0 && t < 1.0 ? 1.0 : 0.0;
        duda = abs(fract(tc * uNiveles) - 0.5) / uNiveles / uContra;
      } else { pick = t0 > 0.5 ? 1.0 : 0.0; duda = abs(t0 - 0.5); }
      // histéresis: lo que duda (cerca de un umbral) se queda como estaba en el cuadro anterior
      if (uHyst > 0.0 && duda < uHyst) {
        float pi = mod(floor(texture2D(uPrev, vUv).a * 255.0 + 0.5), 128.0);
        if (pi == i1) pick = 0.0; else if (pi == i2) pick = 1.0;
      }
      float idx = pick > 0.5 ? i2 : i1;
      if (b.a > 0.995) banda = 1.0;                  // (una rama no la toca la limpieza)
      gl_FragColor = vec4(texture2D(uPal, vec2((idx + 0.5) / 64.0, 0.75)).rgb, (idx + 128.0 * banda) / 255.0);
    }`;
  // 3b · Limpieza: un punto solo, de otro color que sus cuatro vecinos (iguales entre sí), se funde
  //      con ellos; no si es de una franja tramada, ni si es un brillo fuerte (un destello se queda).
  const CLEAN = HEAD + `
    uniform sampler2D uQ, uPal; uniform vec2 uTex; uniform float uOn, uDiag;
    float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    float ix(vec2 o){ return mod(floor(texture2D(uQ, vUv + o * uTex).a * 255.0 + 0.5), 128.0); }
    void main(){
      vec4 q = texture2D(uQ, vUv);
      float a = floor(q.a * 255.0 + 0.5), i0 = mod(a, 128.0);
      vec4 o = vec4(q.rgb, i0 / 255.0);
      if (uOn > 0.0 && a < 128.0) {
        float n = ix(vec2(0.0, 1.0)), s = ix(vec2(0.0, -1.0)), e = ix(vec2(1.0, 0.0)), w = ix(vec2(-1.0, 0.0));
        // (un punto en medio de una diagonal de su mismo color es parte de una línea: se queda)
        float dg = uDiag > 0.5 && ((ix(vec2(1.0, 1.0)) == i0 && ix(vec2(-1.0, -1.0)) == i0) || (ix(vec2(-1.0, 1.0)) == i0 && ix(vec2(1.0, -1.0)) == i0)) ? 1.0 : 0.0;
        if (n == s && s == e && e == w && n != i0 && dg < 0.5) {
          vec3 rn = texture2D(uPal, vec2((n + 0.5) / 64.0, 0.75)).rgb;
          if (lu(q.rgb) - lu(rn) < 0.2) o = vec4(rn, n / 255.0);
        }
      }
      gl_FragColor = o;
    }`;
  // 4 · La lámina, en la rejilla fina: tintas, bandas, y debajo el píxel (cada punto de la pieza, 2 × 2).
  //     1 papel del código, 2 tinta oscura (barras, goteo, bandas), 3 tinta del texto, 4 tinta de la firma.
  const COMPOSE = HEAD + `
    uniform sampler2D uQ, uOver; uniform vec2 uBand; uniform vec3 uInkW, uInkK, uInkT, uInkF;
    void main(){
      float o = floor(texture2D(uOver, vec2(vUv.x, 1.0 - vUv.y)).r * 255.0 + 0.5);
      vec3 c = o > 3.5 ? uInkF : o > 2.5 ? uInkT : o > 1.5 ? uInkK : o > 0.5 ? uInkW : (vUv.x < uBand.x || vUv.x > uBand.y) ? uInkK : texture2D(uQ, vUv).rgb;
      gl_FragColor = vec4(c, 1.0);
    }`;
  // 5 · Ampliación con píxel parejo (para la foto y el video): múltiplo entero y un punto de suavizado.
  const SHARP = HEAD + `
    uniform sampler2D uF; uniform vec2 uSize, uScale;
    void main(){
      vec2 tx = vUv * uSize, tf = floor(tx), cd = fract(tx) - 0.5, rr = max(0.5 - 0.5 / uScale, 0.0);
      vec2 f = (cd - clamp(cd, -rr, rr)) * max(uScale, vec2(1.0)) + 0.5;
      gl_FragColor = texture2D(uF, (tf + f) / uSize);
    }`;

  // Empaca los mismos texeles que ya elegía el muestreo de CPU, en el mismo orden.
  const MUESTRA = `
    precision highp float;
    uniform sampler2D uSource;
    uniform vec2 uSize, uStart;
    uniform float uStep;
    void main() {
      vec2 p = uStart + floor(gl_FragCoord.xy) * uStep;
      gl_FragColor = texture2D(uSource, (p + 0.5) / uSize);
    }`;

  let canvas = null, gl = null, failed = false, lost = 0, res = null, maxSide = 4096, maxTex = 4096;
  const soltados = new WeakSet();
  let slots = {};
  const stats = { frames: 0, ms: 0, msGl: 0, msPal: 0, art: [0, 0], fina: [0, 0], out: [0, 0], banda: 0, taps: [0, 0], path: '', error: '' };
  function program(fs) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('PÍXEL: ' + gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('PÍXEL: ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i), name = info.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { prog: p, u };
  }
  function texture(filter, wrap) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap || gl.CLAMP_TO_EDGE);
    return t;
  }
  function target(w, h, filter) {
    const tex = texture(filter || gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, w, h };
  }
  const borra = t => { if (t && gl) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); } };
  function soltarSlot(s) { if (!s) return; [s.A[0], s.A[1], s.B, s.R, s.Q[0], s.Q[1], s.F].forEach(borra); }
  function drop() { gl = null; canvas = null; res = null; slots = {}; PAL.subida = -1; MASK.subida = -1; }
  function init() {
    if (gl) return true;
    if (failed) return false;
    try {
      canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('PÍXEL: sin WebGL');
      const mio = canvas;
      // (si el sistema retira la gráfica, la vuelta siguiente la rehace; la que soltamos nosotros, no avisa)
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (soltados.has(mio)) return; lost++; drop(); });
      const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS), tmax = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      maxTex = Math.max(1024, tmax || 4096);
      maxSide = Math.max(512, Math.min(4096, dims ? Math.min(dims[0], dims[1]) : 4096, maxTex));
      res = { down: program(DOWN), detail: program(DETAIL), quant: program(QUANT), clean: program(CLEAN), compose: program(COMPOSE), sharp: program(SHARP), muestra: program(MUESTRA), src: texture(gl.LINEAR), pal: texture(gl.NEAREST), over: texture(gl.NEAREST) };
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      PAL.subida = -1; MASK.subida = -1;
      return true;
    } catch (error) {
      console.warn(error && error.message || error);
      failed = true; gl = null; canvas = null; res = null;
      return false;
    }
  }
  // Los lienzos de trabajo de cada camino (visor o toma), a la medida de la pieza.
  function slot(path, W, H, fine) {
    let s = slots[path];
    if (s && (s.W !== W || s.H !== H)) { soltarSlot(s); s = null; }
    if (!s) s = slots[path] = { W, H, A: [target(W, H), target(W, H)], B: target(W, H), R: target(W, H), Q: [target(W, H), target(W, H)], F: null, k: 0, n: 0, last: -1e9 };
    if (fine && !s.F) s.F = target(2 * W, 2 * H, gl.LINEAR);
    return s;
  }
  const BIG = {};
  function upload(source, srcW, srcH, crop, boxW, H) {
    // Una fuente mucho más grande que la pieza (la toma del sensor, una foto de 12 Mpx) se reduce antes
    // de subirla, con el suavizado bueno del lienzo: a cuatro puntos de fuente por punto de pieza.
    let src = source, w = srcW, h = srcH, c = crop;
    const sobra = Math.min(crop[2] / boxW, crop[3] / H);
    if (sobra > 6 || Math.max(srcW, srcH) > maxTex) {
      const k = Math.min(1, Math.max(4 / sobra, 0.01), maxTex / Math.max(srcW, srcH));
      w = Math.max(1, Math.round(crop[2] * k)); h = Math.max(1, Math.round(crop[3] * k));
      if (!BIG.canvas) { BIG.canvas = document.createElement('canvas'); }
      BIG.canvas.width = w; BIG.canvas.height = h;
      const g = BIG.canvas.getContext('2d');
      g.imageSmoothingEnabled = true; try { g.imageSmoothingQuality = 'high'; } catch (_) {}
      g.drawImage(source, crop[0], crop[1], crop[2], crop[3], 0, 0, w, h);
      src = BIG.canvas; c = [0, 0, w, h];
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, res.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (src === BIG.canvas) { BIG.canvas.width = 1; BIG.canvas.height = 1; }
    return { w: src === BIG.canvas ? w : srcW, h: src === BIG.canvas ? h : srcH, crop: c };
  }
  function subePaleta() {
    if (PAL.subida === PAL.version) return;
    const d = new Uint8Array(64 * 2 * 4);
    for (let j = 0; j < PAL.K; j++) {
      const L = PAL.lab[j * 3], a = PAL.lab[j * 3 + 1] / CW, b = PAL.lab[j * 3 + 2] / CW;
      d[j * 4] = Math.round(clamp(L) * 255); d[j * 4 + 1] = Math.round(clamp(a + 0.5) * 255); d[j * 4 + 2] = Math.round(clamp(b + 0.5) * 255); d[j * 4 + 3] = 255;
      const o = (64 + j) * 4; d[o] = PAL.rgb[j * 3]; d[o + 1] = PAL.rgb[j * 3 + 1]; d[o + 2] = PAL.rgb[j * 3 + 2]; d[o + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, res.pal);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 64, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    PAL.subida = PAL.version;
  }

  // ══ La lámina ════════════════════════════════════════════════════════════════════════════════════
  // Lo que va encima de la imagen, en coordenadas de 0 a 1 del cuadro (sirve igual en el visor, la
  // foto, otro formato o EDIT). Se guarda: la firma y los textos siguen ahí la próxima vez.
  const CLAVE = 'flip.pixel.lamina';
  const L = {
    on: true,                                   // bandas + código + renglones
    gif: false,                                 // el disparador graba GIF
    texto: { s: null, x: null, y: null, oculto: false },      // s: null = el de fábrica (frase + fecha)
    codigo: { s: null, x: null, y: null, oculto: false },     // s: null = el de fábrica
    grupos: [],                                 // [{ tipo: 'firma'|'goteo', trazos: [[x, y, x, y…]], dx, dy, semilla }]
    modo: null,                                 // null | 'firma' | 'goteo': el dedo dibuja (FIRMA puesta)
    pluma: 'firma',                             // con qué se firma la próxima vez: 'firma' (línea) | 'goteo'
    tintaTexto: '#f4f4f0', tintaFirma: '#f4f4f0',   // las tintas que se eligen (blanco de fábrica)
    version: 1,
  };
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    if (g && typeof g === 'object') {
      if (typeof g.on === 'boolean') L.on = g.on;
      if (typeof g.gif === 'boolean') L.gif = g.gif;
      if (g.pluma === 'goteo') L.pluma = 'goteo';
      for (const k of ['tintaTexto', 'tintaFirma']) if (typeof g[k] === 'string' && /^#[0-9a-f]{6}$/i.test(g[k])) L[k] = g[k].toLowerCase();
      for (const k of ['texto', 'codigo']) if (g[k] && typeof g[k] === 'object') {
        const e = g[k];
        L[k] = { s: typeof e.s === 'string' ? e.s.slice(0, 200) : null, x: typeof e.x === 'number' ? e.x : null, y: typeof e.y === 'number' ? e.y : null, oculto: !!e.oculto };
      }
      if (Array.isArray(g.grupos)) L.grupos = g.grupos.filter(x => x && Array.isArray(x.trazos) && (x.tipo === 'firma' || x.tipo === 'goteo')).slice(0, 24)
        .map(x => ({ tipo: x.tipo, trazos: x.trazos.filter(Array.isArray).slice(0, 200).map(t => t.filter(v => typeof v === 'number').slice(0, 4000)), dx: +x.dx || 0, dy: +x.dy || 0, semilla: +x.semilla || 1 }));
    }
  } catch (_) {}
  let guardaTimer = 0;
  function guarda() {
    L.version++;
    clearTimeout(guardaTimer);
    guardaTimer = setTimeout(() => {
      try { localStorage.setItem(CLAVE, JSON.stringify({ on: L.on, gif: L.gif, pluma: L.pluma, texto: L.texto, codigo: L.codigo, grupos: L.grupos, tintaTexto: L.tintaTexto, tintaFirma: L.tintaFirma })); } catch (_) {}
    }, 250);
  }
  const dos = n => String(n).padStart(2, '0');
  const tinta = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const v = m ? parseInt(m[1], 16) : 0xf4f4f0; return [v >> 16, (v >> 8) & 255, v & 255]; };
  function fecha(corta) {
    const d = new Date();
    return corta ? dos(d.getDate()) + dos(d.getMonth() + 1) + dos(d.getFullYear() % 100) : dos(d.getDate()) + '·' + dos(d.getMonth() + 1) + '·' + d.getFullYear() + '  ' + dos(d.getHours()) + ':' + dos(d.getMinutes());
  }
  const textoDe = () => L.texto.s != null ? L.texto.s : 'lo que viste, píxel por píxel.\n' + fecha(false);
  const codigoDe = () => L.codigo.s != null ? L.codigo.s : 'FLIP · ' + fecha(true) + ' · PÍXEL FINO';
  // Parte el texto en dos renglones como mucho, por palabras, a lo que quepa.
  function renglones(s, ancho) {
    const out = [];
    for (const parrafo of String(s).split('\n')) {
      let linea = '';
      for (const palabra of parrafo.split(/\s+/)) {
        if (!palabra) continue;
        const prueba = linea ? linea + ' ' + palabra : palabra;
        if (anchoTexto(prueba) <= ancho || !linea) linea = prueba;
        else { out.push(linea); linea = palabra; }
      }
      out.push(linea);
    }
    return out.filter((l, i) => l || i === 0).slice(0, 2).map(l => { while (l && anchoTexto(l) > ancho) l = l.slice(0, -1); return l; });
  }
  // El código de barras sale del texto: guardas a los lados y, por letra, tres barras y tres espacios
  // de 1 a 4 módulos que suman 11 (el reparto lo decide la letra y su lugar).
  function barras(s) {
    const m = [1, 1, 0, 1, 0, 0, 1, 1, 0];
    let h = 2166136261;
    for (const ch of s) {
      h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0;
      const w = [1, 1, 1, 1, 1, 1];
      let extra = 5, r = h;
      while (extra > 0) { const i = r % 6; r = Math.floor(r / 6) + 7919 * extra; if (w[i] < 4) { w[i]++; extra--; } }
      w.forEach((n, i) => { for (let k = 0; k < n; k++) m.push(i % 2 ? 0 : 1); });
    }
    m.push(0, 1, 1, 0, 1, 0, 1, 1);
    return m;
  }
  // El trazo a mano, punto a punto en la rejilla fina, sin los codos dobles que deja el dedo.
  function linea(x0, y0, x1, y1, put) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let i = 0; i < 8192; i++) {
      put(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  function puntosDe(trazo, FW, FH, dx, dy) {
    const pts = [];
    let last = null;
    for (let i = 0; i + 1 < trazo.length; i += 2) {
      const x = Math.round((trazo[i] + dx) * FW - 0.5), y = Math.round((trazo[i + 1] + dy) * FH - 0.5);
      if (!last) { pts.push([x, y]); last = [x, y]; continue; }
      linea(last[0], last[1], x, y, (px, py) => { const p = pts[pts.length - 1]; if (!p || p[0] !== px || p[1] !== py) pts.push([px, py]); });
      last = [x, y];
    }
    // (píxel perfecto: un codo en L de tres puntos pierde el del medio)
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      if (a && c && (a[0] === b[0] || a[1] === b[1]) && (c[0] === b[0] || c[1] === b[1]) && Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1) continue;
      out.push(b);
    }
    return out;
  }
  const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
  const MASK = { FW: 0, FH: 0, data: null, version: -1, tick: -1, minuto: '', subida: -1, rects: {}, banda: 0, gotas: 0 };
  // Dónde va cada cosa de fábrica (dentro del recuadro de la imagen, como en una lámina).
  function caja(FW) { const b = L.on ? 2 * Math.round(FW / 2 * BANDA) : 0; return { x0: b, x1: FW - b, b }; }
  function dibujaLamina(FW, FH, t) {
    const tick = Math.floor(t * 1000 / GIF_MS), minuto = fecha(false);
    const hayGotas = L.grupos.some(g => g.tipo === 'goteo');
    if (MASK.FW === FW && MASK.FH === FH && MASK.version === L.version && (!hayGotas || MASK.tick === tick) && MASK.minuto === minuto) return false;
    if (MASK.FW !== FW || MASK.FH !== FH || !MASK.data) { MASK.data = new Uint8Array(FW * FH); MASK.FW = FW; MASK.FH = FH; }
    const D = MASK.data;
    D.fill(0);
    const put = (x, y, v) => { if (x >= 0 && y >= 0 && x < FW && y < FH) D[y * FW + x] = v; };
    const bx = caja(FW);
    MASK.banda = bx.b;
    const rects = {};
    const texto = (s, x, y, v, vertical) => {
      for (const ch of s) {
        const g = glifo(ch);
        for (let i = 0; i < g.px.length; i += 2) {
          const gx = g.px[i], gy = g.px[i + 1] + 1;
          if (vertical) put(x + (ALTO_LINEA - 2 - gy), y + gx, v); else put(x + gx, y + gy, v);
        }
        if (vertical) y += g.w + 1; else x += g.w + 1;
      }
    };
    if (L.on) {
      // la tira del código y su renglón vertical, arriba a la derecha, pegados a la banda
      if (!L.codigo.oculto) {
        const s = codigoDe(), m = barras(s);
        const sw = Math.max(18, Math.round(FW * 0.072)), maxH = Math.round(FH * 0.45) - 8;
        const mh = clamp(Math.floor(maxH / m.length), 1, 3), sh = Math.min(maxH, m.length * mh) + 8;
        const gw = anchoTexto(s), th = Math.min(gw, sh);
        const ancho = sw + 3 + (ALTO_LINEA - 1);
        const x = L.codigo.x != null ? Math.round(L.codigo.x * FW) : bx.x1 - ancho;
        const y = L.codigo.y != null ? Math.round(L.codigo.y * FH) : Math.round(FH * 0.012);
        const sx = x + ancho - sw;
        for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) put(sx + xx, y + yy, 1);
        const b0 = sx + Math.round(sw * 0.4);
        for (let i = 0; i < m.length && 4 + (i + 1) * mh <= sh - 4; i++) if (m[i]) for (let k = 0; k < mh; k++) for (let xx = b0; xx < sx + sw; xx++) put(xx, y + 4 + i * mh + k, 2);
        texto(s, x, y + 1, 3, true);
        rects.codigo = [x, y, ancho, Math.max(sh, th + 2)];
      }
      if (!L.texto.oculto) {
        const ancho = bx.x1 - bx.x0 - Math.round(FW * 0.06);
        const ls = renglones(textoDe(), ancho);
        const alto = ls.length * ALTO_LINEA;
        const x = L.texto.x != null ? Math.round(L.texto.x * FW) : bx.x0 + Math.round(FW * 0.03);
        const y = L.texto.y != null ? Math.round(L.texto.y * FH) : FH - Math.round(FH * 0.022) - alto;
        ls.forEach((l, i) => texto(l, x, y + i * ALTO_LINEA, 3));
        rects.texto = [x, y, Math.max(8, ...ls.map(anchoTexto)), alto];
      }
    }
    // lo dibujado a mano (las gotas, en bucle de T_GOTEO segundos)
    rects.grupos = [];
    let gotas = 0;
    L.grupos.forEach((g, gi) => {
      const v = g.tipo === 'goteo' ? 2 : 4;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      g.trazos.forEach((tr, ti) => {
        const pts = puntosDe(tr, FW, FH, g.dx, g.dy);
        pts.forEach(([x, y], i) => {
          put(x, y, v);
          if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
          if (g.tipo !== 'goteo') return;
          // de casi cada par de puntos del trazo escurre una gota: un hilo de un punto que crece despacio
          // hacia abajo (unos cortos, algunos muy largos) con la gota, de dos puntos de ancho, en la
          // punta; al final de su vuelta la gota se suelta y cae, y el hilo vuelve a empezar
          const h0 = hash(g.semilla * 977 + ti, i);
          if (i % 2 || h0 > 0.62) return;
          const largo = Math.round(FH * (0.02 + 0.2 * hash(i, g.semilla + ti * 13) ** 2.2));
          const fase = (t / T_GOTEO + hash(ti + 5, i * 7 + g.semilla)) % 1;
          const l = Math.round(largo * (0.3 + 0.7 * Math.min(1, fase / 0.8)));
          for (let k = 1; k <= l; k++) put(x, y + k, 2);
          if (fase < 0.8) { put(x + 1, y + l, 2); put(x, y + l + 1, 2); put(x + 1, y + l + 1, 2); if (y + l + 1 > y1) y1 = y + l + 1; }
          else {
            // la gota suelta, cayendo
            const caida = y + l + 3 + Math.round((fase - 0.8) / 0.2 * FH * 0.06);
            put(x, caida, 2); put(x + 1, caida, 2); put(x, caida + 1, 2); put(x + 1, caida + 1, 2);
            if (caida + 1 > y1) y1 = caida + 1;
          }
          gotas++;
        });
      });
      rects.grupos[gi] = x1 >= x0 ? [x0, y0, x1 - x0 + 1, y1 - y0 + 1] : null;
    });
    MASK.rects = rects; MASK.version = L.version; MASK.tick = tick; MASK.minuto = minuto; MASK.gotas = gotas;
    MASK.dibujada = (MASK.dibujada || 0) + 1;
    return true;
  }

  // ══ El cuadro ════════════════════════════════════════════════════════════════════════════════════
  const LEE = { buf: null };
  function leeTarget(t) {
    const n = t.w * t.h * 4;
    if (!LEE.buf || LEE.buf.length !== n) LEE.buf = new Uint8Array(n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, LEE.buf);
    return LEE.buf;
  }
  const pass = (p, t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); gl.useProgram(p.prog); return p.u; };
  const bind = (unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };
  const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  function leeMuestras(t, x0, x1, cap, key) {
    const paso = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * t.h / cap)));
    const y0 = paso >> 1, sx = x0 + y0;
    const w = Math.ceil((x1 - sx) / paso), h = Math.ceil((t.h - y0) / paso);
    let grid = res[key];
    if (!grid || grid.w !== w || grid.h !== h) {
      borra(grid);
      grid = res[key] = target(w, h);
    }
    const u = pass(res.muestra, grid);
    bind(0, t.tex, u.uSource);
    gl.uniform2f(u.uSize, t.w, t.h);
    gl.uniform2f(u.uStart, sx, y0);
    gl.uniform1f(u.uStep, paso);
    draw();
    return leeTarget(grid);
  }
  let ultimoVisor = -1e9;
  // Qué se está pintando: la foto o el video de EDIT, o el flujo de la cámara (si cambia, otra paleta).
  function fuenteId(o) {
    try {
      if (!o.own && typeof editSource !== 'undefined' && tab() === 'edit') {
        if (editSource.type === 'photo') return typeof _editPhotoImg !== 'undefined' ? _editPhotoImg : 'foto';
        if (editSource.type === 'video') { const v = document.getElementById('editVideoEl'); return v ? v.currentSrc : 'video'; }
        return editSource.type;
      }
      return typeof vid !== 'undefined' ? vid.srcObject : null;
    } catch (_) { return null; }
  }
  function frame(source, srcW, srcH, ctx, mirror, o) {
    const OW = Math.max(1, Math.round(o.outW || ctx.canvas.width)), OH = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    if (!srcW || !srcH || !init()) return false;
    const started = performance.now(), now = num(o.now, started);
    const path = o.path === 'capture' ? 'capture' : 'preview';
    const foto = path === 'capture' && !o.motion;
    if (path === 'preview') ultimoVisor = started;
    const S = LADO(o.pixel), K = clamp(Math.round(num(o.colores, FABRICA.colores)), 4, MAXPAL - 4), trama = clamp(num(o.trama, FABRICA.trama));
    let W, H;
    if (OW <= OH) { W = S; H = Math.round(S * OH / OW); } else { H = S; W = Math.round(S * OW / OH); }
    W = clamp(W, 16, 1024); H = clamp(H, 16, 1024);
    const FW = 2 * W, FH = 2 * H;
    const bA = L.on ? Math.round(W * BANDA) : 0, boxW = W - 2 * bA;
    try {
      const s = slot(path, W, H, path === 'capture');
      // memoria en el tiempo: solo en el visor y el video, y si no hubo un hueco largo
      const seguido = !foto && s.n > 0 && started - s.last < 400;
      s.last = started; s.n++;
      const crop = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, boxW, H) : [0, 0, srcW, srcH];
      const up = upload(source, srcW, srcH, crop, boxW, H);
      const [cx, cy, cw, ch] = up.crop;
      const cropU = mirror ? [(cx + cw) / up.w, cy / up.h, -cw / up.w, ch / up.h] : [cx / up.w, cy / up.h, cw / up.w, ch / up.h];
      const taps = [clamp(Math.ceil(cw / boxW - 0.05), 1, 6), clamp(Math.ceil(ch / H - 0.05), 1, 6)];
      const k = s.k, A = s.A[k], Ap = s.A[1 - k], Q = s.Q[k], Qp = s.Q[1 - k];
      let u;
      // 1 · reducción
      u = pass(res.down, A);
      bind(0, res.src, u.uSrc); bind(1, Ap.tex, u.uPrev);
      gl.uniform4fv(u.uCrop, cropU);
      gl.uniform2f(u.uBox, bA / W, (W - bA) / W);
      gl.uniform2f(u.uArt, W, H);
      gl.uniform2f(u.uTaps, taps[0], taps[1]);
      gl.uniform1f(u.uKeep, seguido ? 0.6 : 0);
      gl.uniform1f(u.uCresta, AF.crestas ? 1 : 0);
      draw();
      // la paleta: de la escena, al arrancar, cada 300 ms en el visor (si no hay GIF grabándose) y,
      // en la foto, afinada para esa toma
      // (tras un hueco, o con otro reloj —otra fuente, otro módulo—, la escena puede ser otra: se mira ya)
      // (grabando video, como con el GIF: la paleta y las SOMBRAS del arranque de la toma)
      const tomaQuieta = !!(globalThis.flipToma && globalThis.flipToma.activa > 0) && !!PAL.K;
      const tocaPal = !PAL.frozen && !tomaQuieta && (path === 'preview' || started - ultimoVisor > 500) && (now - PAL.at > 300 || now < PAL.at || !seguido);
      // (otra fuente —otra foto o video en EDIT, la otra cámara—: su paleta, de cero)
      const fid = path === 'preview' ? fuenteId(o) : PAL.fuente, nueva = fid !== PAL.fuente && !PAL.frozen;
      if (nueva) PAL.fuente = fid;
      const repasa = PAL.pedido !== K || foto || tocaPal || !PAL.K || nueva;
      // SOMBRAS: el negro y el blanco de la escena (2 y 98 % de la luz, en «toe»), de la reducción misma, al
      // ritmo de la paleta; se siguen en el tiempo (sin bombear) y no se tocan mientras se graba un GIF
      let tlo = PAL.tlo, thi = PAL.thi;
      if (AF.sombras && (repasa || tlo == null)) {
        const [a2, b2] = extremosLuz(leeMuestras(A, bA, W - bA, 3000, 'muestraLuz'));
        if (foto || nueva || tlo == null) { tlo = a2; thi = b2; }
        else if (!PAL.frozen && !tomaQuieta) { tlo += (a2 - tlo) * 0.3; thi += (b2 - thi) * 0.3; }
        if (!foto) { PAL.tlo = tlo; PAL.thi = thi; }
      }
      // 2 · detalle
      u = pass(res.detail, s.B);
      bind(0, A.tex, u.uA);
      gl.uniform2f(u.uTex, 1 / W, 1 / H);
      gl.uniform1f(u.uSat, 1.12); gl.uniform1f(u.uCon, 1.04); gl.uniform1f(u.uSnap, 0.9); gl.uniform1f(u.uRacimo, o._racimo === 0 ? 0 : 1); gl.uniform1f(u.uVer, o._ver ? 1 : 0);
      gl.uniform1f(u.uKuwSuave, AF.kuwSuave ? 1 : 0);
      gl.uniform1f(u.uSombras, AF.sombras && tlo != null ? AF.sombras : 0);
      gl.uniform1f(u.uTlo, tlo == null ? 0 : tlo); gl.uniform1f(u.uThi, thi == null ? 1 : thi);
      draw();
      const t0 = performance.now();
      let palFoto = null;
      if (repasa) {
        tomaMuestras(leeMuestras(s.B, bA, W - bA, MUESTRAS, 'muestraPaleta'));
        if (nueva && PAL.K) { actualizaPaleta(K, true); PAL.at = now; }
        else if (foto && PAL.pedido === K && PAL.K && !PAL.frozen) {
          palFoto = { lab: Float32Array.from(PAL.lab), rgb: Uint8Array.from(PAL.rgb), K: PAL.K };
          const r = kmedias(K, PAL.lab, PAL.K, 4);
          ponPaleta(r.C, r.K);
        } else if (!PAL.frozen || PAL.pedido !== K || !PAL.K) {
          actualizaPaleta(K, PAL.pedido !== K || !PAL.K);
          PAL.at = now;
        }
      }
      stats.msPal = performance.now() - t0;
      subePaleta();
      // 3 · paleta y tramado: de fábrica, solo damero (50 %) en una franja corta entre tonos vecinos; con
      //     TRAMA alta (más de 0,75), también 25 y 75 % y una franja más ancha
      u = pass(res.quant, s.R);
      bind(0, s.B.tex, u.uB); bind(1, res.pal, u.uPal); bind(3, Qp.tex, u.uPrev);
      gl.uniform1f(u.uN, PAL.K);
      gl.uniform1f(u.uDither, trama);
      // (si cambió la TRAMA, todo se decide de nuevo: lo que dudaba no se queda con la trama de antes)
      gl.uniform1f(u.uHyst, seguido && s.trama === trama ? 0.05 : 0);
      s.trama = trama;
      gl.uniform1f(u.uGap, 0.15);
      gl.uniform1f(u.uPincel, AF.pincel);
      const alta = trama > 0.75;
      gl.uniform1f(u.uNiveles, alta ? 4 : 2);
      // (ancho de media franja, en fracción del salto entre los dos tonos: 0,03 + 0,1·TRAMA/0,75 → 0,11 de fábrica)
      gl.uniform1f(u.uContra, alta ? 1.6 - 0.6 * (trama - 0.75) / 0.25 : 0.25 / (0.03 + 0.1 * trama / 0.75));
      draw();
      // 3b · limpieza de puntos sueltos
      u = pass(res.clean, Q);
      bind(0, s.R.tex, u.uQ); bind(1, res.pal, u.uPal);
      gl.uniform2f(u.uTex, 1 / W, 1 / H);
      gl.uniform1f(u.uOn, o._limpia === 0 ? 0 : 1);   // (_racimo y _limpia: 0 solo para las pruebas)
      gl.uniform1f(u.uDiag, AF.crestas ? 1 : 0);
      draw();
      // 4 · la lámina encima, en la rejilla fina
      const tSeg = (GIF.on && GIF.foto ? now - GIF.t0 : now) / 1000;
      dibujaLamina(FW, FH, tSeg);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, res.over);
      if (MASK.subida !== MASK.dibujada || MASK.subidaW !== FW || MASK.subidaH !== FH) {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, FW, FH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, MASK.data);
        MASK.subida = MASK.dibujada; MASK.subidaW = FW; MASK.subidaH = FH;
      }
      const grande = path === 'capture';
      let restore = null;
      // (una salida más grande de lo que la gráfica pinta de una vez se pinta a lo que quepa y se estira)
      const kk = grande ? Math.min(1, maxSide / Math.max(OW, OH)) : 1;
      const CWd = grande ? Math.max(1, Math.round(OW * kk)) : FW, CHd = grande ? Math.max(1, Math.round(OH * kk)) : FH;
      if (canvas.width !== CWd || canvas.height !== CHd) {
        if (grande && (canvas.width < CWd || canvas.height < CHd)) restore = [canvas.width, canvas.height];
        canvas.width = CWd; canvas.height = CHd;
      }
      u = pass(res.compose, grande ? s.F : null);
      bind(0, o._ver ? s.B.tex : Q.tex, u.uQ); bind(1, res.over, u.uOver);
      gl.uniform2f(u.uBand, bA / W, (W - bA) / W);
      gl.uniform3f(u.uInkW, TINTA_B[0] / 255, TINTA_B[1] / 255, TINTA_B[2] / 255);
      gl.uniform3f(u.uInkK, TINTA_N[0] / 255, TINTA_N[1] / 255, TINTA_N[2] / 255);
      const tT = tinta(L.tintaTexto), tF = tinta(L.tintaFirma);
      gl.uniform3f(u.uInkT, tT[0] / 255, tT[1] / 255, tT[2] / 255);
      gl.uniform3f(u.uInkF, tF[0] / 255, tF[1] / 255, tF[2] / 255);
      draw();
      if (grande) {
        // 5 · ampliado parejo a la medida de la toma
        u = pass(res.sharp, null);
        bind(0, s.F.tex, u.uF);
        gl.uniform2f(u.uSize, FW, FH);
        gl.uniform2f(u.uScale, CWd / FW, CHd / FH);
        draw();
      }
      stats.msGl = performance.now() - started;
      // GIF: el cuadro en índices (de la gráfica) y la lámina (de aquí), en la rejilla fina
      if (GIF.on && !foto && path === 'preview' && (GIF.donde === 'cam' ? !!o.own : !o.own)) gifCuadro(Q, W, H, FW, FH, bA, now);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      // (en el visor, ampliado sin suavizar; si el visor es más chico que la pieza —EDIT—, suavizado)
      ctx.imageSmoothingEnabled = grande || OW < FW;
      if (ctx.imageSmoothingEnabled) try { ctx.imageSmoothingQuality = 'high'; } catch (_) {}
      ctx.drawImage(canvas, 0, 0, CWd, CHd, 0, 0, OW, OH);
      ctx.restore();
      if (restore) { canvas.width = restore[0]; canvas.height = restore[1]; }
      if (palFoto) { PAL.lab.set(palFoto.lab); PAL.rgb.set(palFoto.rgb); PAL.K = palFoto.K; PAL.version++; }
      s.k ^= 1;
      Object.assign(stats, { frames: stats.frames + 1, ms: performance.now() - started, art: [W, H], fina: [FW, FH], out: [OW, OH], banda: bA, taps, path: foto ? 'foto' : path, K: PAL.K, fuente: [up.w, up.h], error: '' });
      return true;
    } catch (error) {
      stats.error = String(error && (error.stack || error.message) || error);
      if (!gl || gl.isContextLost()) return false;
      return true;                              // (una fuente sin imagen todavía: el cuadro siguiente)
    }
  }

  function renderPixel(source, srcW, srcH, ctx, mirror, variant, options) {
    return frame(source, srcW, srcH, ctx, mirror, options || {});
  }

  // ══ GIF ══════════════════════════════════════════════════════════════════════════════════════════
  // El disparador, con la tecla GIF puesta, graba un bucle: en CÁMARA hasta que se vuelve a pulsar o a
  // los 10 s; en EDIT con un video, el video desde el principio (10 s como mucho); con una foto, una
  // vuelta de las gotas (si no hay gotas, un solo cuadro). Paleta congelada mientras graba.
  const GIF = { on: false, donde: '', t0: 0, last: 0, cuadros: 0, enc: null, w: 0, h: 0, K: 0, pend: null, foto: false, video: null, vt: 0, timer: 0, ultimo: null, armando: false };
  function gifEmpieza(donde) {
    if (GIF.on || GIF.armando || !window.flipGif) return false;
    Object.assign(GIF, { on: true, donde, t0: performance.now(), last: -1e9, cuadros: 0, enc: null, pend: null, w: 0, h: 0, foto: false, video: null, vt: 0 });
    PAL.frozen = true;
    if (donde === 'edit' && typeof editSource !== 'undefined') {
      const v = document.getElementById('editVideoEl');
      if (editSource.type === 'video' && v && v.videoWidth) { GIF.video = v; try { v.currentTime = 0; v.play().catch(() => {}); } catch (_) {} }
      else if (editSource.type === 'photo') GIF.foto = true;
    }
    clearTimeout(GIF.timer);
    GIF.timer = setTimeout(() => gifTermina(), GIF_TOPE + 120);
    pintaGrabando(true);
    return true;
  }
  function gifCuadro(Q, W, H, FW, FH, bA, now) {
    if (now - GIF.last < GIF_MS - 6) return;
    if (GIF.w && (GIF.w !== FW || GIF.h !== FH)) { gifTermina(); return; }    // (cambió la medida: lo grabado se queda)
    if (GIF.video) {
      const t = GIF.video.currentTime;
      if (GIF.cuadros > 2 && t + 0.05 < GIF.vt) { gifTermina(); return; }      // (el video dio la vuelta: bucle cerrado)
      GIF.vt = t;
    }
    if (!GIF.enc) {
      // la paleta de la escena y las cuatro tintas de la lámina (papel, oscura, texto, firma), y un hueco transparente
      const K = PAL.K, pal = new Uint8Array(3 * (K + 5));
      pal.set(PAL.rgb.subarray(0, 3 * K)); pal.set(TINTA_B, 3 * K); pal.set(TINTA_N, 3 * (K + 1)); pal.set(tinta(L.tintaTexto), 3 * (K + 2)); pal.set(tinta(L.tintaFirma), 3 * (K + 3));
      const opc = { transparente: K + 4 };
      GIF.enc = (window.flipGif.trabajador && window.flipGif.trabajador(FW, FH, pal, opc)) || (() => { const g = window.flipGif.nuevo(FW, FH, pal, opc); return { cuadro: (px, cs) => g.cuadro(px, cs), fin: () => Promise.resolve(new Blob([g.fin()], { type: 'image/gif' })), cancelar() {} }; })();
      GIF.w = FW; GIF.h = FH; GIF.K = K;
    }
    const buf = leeTarget(Q), D = MASK.data, K = GIF.K, px = new Uint8Array(FW * FH), b0 = 2 * bA, b1 = FW - 2 * bA;
    for (let y = 0; y < FH; y++) {
      const fila = (H - 1 - (y >> 1)) * W, r = y * FW;
      for (let x = 0; x < FW; x++) {
        const m = D[r + x];
        px[r + x] = m ? K + m - 1 : (x < b0 || x >= b1) ? K + 1 : Math.min(K - 1, buf[(fila + (x >> 1)) * 4 + 3] & 127);
      }
    }
    if (GIF.pend) GIF.enc.cuadro(GIF.pend.px, Math.max(2, Math.round((now - GIF.pend.t) / 10)));
    GIF.pend = { px, t: now };
    GIF.last = now; GIF.cuadros++;
    // una foto: con gotas, una vuelta entera; sin nada que se mueva, un solo cuadro
    if (GIF.foto && (MASK.gotas ? now - GIF.t0 >= T_GOTEO * 1000 - GIF_MS / 2 : true)) { gifTermina(); return; }
    if (now - GIF.t0 >= GIF_TOPE) gifTermina();
  }
  async function gifTermina(cancelado) {
    if (!GIF.on) return null;
    GIF.on = false;
    clearTimeout(GIF.timer);
    PAL.frozen = false;
    const enc = GIF.enc, pend = GIF.pend, donde = GIF.donde;
    GIF.enc = null; GIF.pend = null;
    pintaGrabando(false);
    if (!enc || cancelado) { if (enc) enc.cancelar(); return null; }
    if (pend) enc.cuadro(pend.px, GIF.foto && GIF.cuadros === 1 ? 100 : Math.round(GIF_MS / 10));
    GIF.armando = true;
    try {
      const blob = await enc.fin();
      GIF.ultimo = { size: blob.size, cuadros: GIF.cuadros, w: GIF.w, h: GIF.h, colores: GIF.K + 4, donde, blob };
      if (typeof saveBlob === 'function') await saveBlob(blob, typeof _flipName === 'function' ? _flipName(donde === 'edit' ? 'edit' : 'cam', 'gif') : 'flip_' + Date.now() + '.gif');
      return blob;
    } catch (error) {
      if (typeof flipToast === 'function') flipToast('No se pudo armar el GIF.');
      return null;
    } finally { GIF.armando = false; }
  }
  // El disparador muestra que graba (como un video), y el tiempo.
  let relojGif = 0;
  function pintaGrabando(on) {
    const btn = document.getElementById(GIF.donde === 'edit' ? 'btnEditRec' : 'btnCapture');
    clearInterval(relojGif);
    if (!btn) return;
    const icono = btn.querySelector('.btn-icon'), rotulo = btn.querySelector('.btn-label');
    if (on) {
      btn.classList.add('recording');
      const pinta = () => {
        const s = Math.floor((performance.now() - GIF.t0) / 1000), txt = '00:' + dos(Math.min(10, s));
        if (GIF.donde === 'edit') { if (rotulo) rotulo.textContent = txt; if (icono) icono.textContent = '⏹'; } else if (icono) icono.textContent = txt;
      };
      pinta();
      relojGif = setInterval(pinta, 250);
    } else {
      btn.classList.remove('recording');
      if (GIF.donde === 'edit') { if (icono) icono.textContent = '⏺'; if (rotulo) rotulo.textContent = 'REC'; }
      else if (typeof _syncCamCaptureVisual === 'function') _syncCamCaptureVisual(false);
    }
  }

  // ══ Dónde está puesta ════════════════════════════════════════════════════════════════════════════
  const enCam = () => typeof camFamily !== 'undefined' && camFamily === FAMILIA && typeof camVariant !== 'undefined' && camVariant === VARIANTE;
  const tab = () => { try { return typeof activeTab !== 'undefined' ? activeTab : 'cam'; } catch (_) { return 'cam'; } };
  function enEdit() {
    if (typeof editSteps === 'undefined' || !Array.isArray(editSteps)) return false;
    return editSteps.some(s => {
      if (!s || !s.on || s.engine !== 'cam') return false;
      const fam = s.family || camFamily, v = s.variant || (s.family ? null : camVariant);
      return fam === FAMILIA && v === VARIANTE;
    });
  }
  const activa = () => (tab() === 'cam' && enCam()) || (tab() === 'edit' && enEdit());

  // ══ La mano: dibujar, elegir, mover, quitar y escribir sobre la imagen ═══════════════════════════
  // Sobre el visor de CÁMARA (#display) o el lienzo de EDIT (#editCanvas), y solo con PÍXEL FINO en
  // pantalla. FIRMANDO (tecla FIRMA, que pasa a LISTO), el dedo dibuja; si no, solo se toma el dedo que
  // cae sobre algo de la lámina: tocar una firma la ELIGE (contorno y su ✕), tocar el texto o el código
  // lo deja escribir ahí mismo con el teclado (con su tinta y su ✕ al lado) y arrastrar cualquiera lo
  // mueve (fuera del cuadro, se quita). Lo que se quita deja un ↶ en su sitio unos segundos. Lo demás
  // sigue a quien escuche debajo (las pegatinas de CÁMARA, la capa TRAZO de ESTUDIO, los gestos del
  // visor). Con el panel de la capa TRAZO abierto, el visor de EDIT es de esa capa: aquí no se toca nada.
  // Nada de esto se pinta en la imagen: el contorno, la ✕ y el ↶ son de la pantalla y se van solos.
  let mano = null, editor = null, sel = null, vuelve = null, tragado = null, enBarra = false;
  const VUELVE_MS = 5000;
  const lienzo = () => document.getElementById(tab() === 'edit' ? 'editCanvas' : 'display');
  // Una caja de la rejilla fina, en la pantalla: [x, y, ancho, alto] (con un poco de aire alrededor).
  function aPantalla(R, aire = 0) {
    const el = lienzo();
    if (!el || !R || !MASK.FW) return null;
    const r = el.getBoundingClientRect(), sx = r.width / MASK.FW, sy = r.height / MASK.FH;
    return [r.left + R[0] * sx - aire, r.top + R[1] * sy - aire, R[2] * sx + 2 * aire, R[3] * sy + 2 * aire];
  }
  // DESHACER: una foto de la lámina antes de cada trazo y de cada cosa que se quita, mueve o reescribe
  // (firmas, texto y código; no las tintas ni las teclas). Vive en la memoria: no sobrevive a recargar.
  const HIST = [];
  const fotoLamina = () => JSON.stringify({ grupos: L.grupos.map(g => ({ tipo: g.tipo, trazos: g.trazos, dx: g.dx, dy: g.dy, semilla: g.semilla })), texto: L.texto, codigo: L.codigo });
  function recuerda() { HIST.push(fotoLamina()); if (HIST.length > 80) HIST.shift(); return HIST.length; }
  function deshaz() {
    if (editor) cierraEditor(true);
    const s = HIST.pop();
    if (!s) return false;
    const o = JSON.parse(s);
    L.grupos = o.grupos; L.texto = o.texto; L.codigo = o.codigo;
    sel = null; vuelve = null;
    guarda(); pinta(); sigue();
    return true;
  }
  // Quitar lo elegido (una firma, el texto o el código) de un toque, sin preguntar: en su sitio queda ↶.
  function quita(obj) {
    if (!obj) return false;
    const R = MASK.rects || {}, caja = aPantalla(obj.tipo === 'grupo' ? (R.grupos || [])[obj.i] : R[obj.tipo]);
    if (editor) cierraEditor(true);
    if (obj.tipo === 'grupo' ? !L.grupos[obj.i] : L[obj.tipo].oculto) return false;
    recuerda();
    if (obj.tipo === 'grupo') L.grupos.splice(obj.i, 1); else L[obj.tipo].oculto = true;
    sel = null;
    vuelve = caja ? { caja, hasta: performance.now() + VUELVE_MS } : null;
    guarda(); pinta(); sigue();
    return true;
  }
  function aCuadro(e, el) { const r = el.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r }; }
  function toca(p) {
    if (!MASK.FW) return null;
    const x = p.x * MASK.FW, y = p.y * MASK.FH, pad = Math.max(6, MASK.FW * 0.025);
    const dentro = r => r && x >= r[0] - pad && x <= r[0] + r[2] + pad && y >= r[1] - pad && y <= r[1] + r[3] + pad;
    const R = MASK.rects || {};
    for (let i = (R.grupos || []).length - 1; i >= 0; i--) if (dentro(R.grupos[i])) return { tipo: 'grupo', i };
    if (dentro(R.texto)) return { tipo: 'texto' };
    if (dentro(R.codigo)) return { tipo: 'codigo' };
    return null;
  }
  const trazoAbierto = () => { try { return !!(window.flipTrazo && flipTrazo.state && flipTrazo.state().armed); } catch (_) { return false; } };
  function onDown(e) {
    // (el toque que cierra el teclado no hace nada más: ni elige, ni dibuja, ni pasa a los gestos)
    if (tragado === e) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (e.button > 0 || !activa() || editor) return;
    const el = lienzo();
    if (!el || e.currentTarget !== el || (el.id === 'editCanvas' && trazoAbierto())) return;
    const p = aCuadro(e, el);
    if (L.modo) {
      recuerda();
      const g = L.grupos[L.grupos.length - 1];
      let grupo = g && g.tipo === L.modo && g.abierto ? g : null;
      if (!grupo) { L.grupos.forEach(x => { x.abierto = false; }); grupo = { tipo: L.modo, trazos: [], dx: 0, dy: 0, semilla: 1 + Math.floor(Math.random() * 9999), abierto: true }; L.grupos.push(grupo); if (L.grupos.length > 24) L.grupos.shift(); }
      grupo.trazos.push([+p.x.toFixed(4), +p.y.toFixed(4)]);
      mano = { tipo: 'dibuja', id: e.pointerId, grupo, el, hist: true };
    } else {
      const hit = toca(p);
      if (!hit) { if (sel) { sel = null; sigue(); } return; }
      const R = MASK.rects, r = hit.tipo === 'grupo' ? R.grupos[hit.i] : R[hit.tipo];
      mano = { tipo: 'mueve', hit, id: e.pointerId, x0: p.x, y0: p.y, el, movido: false, hist: false, cx: (r[0] + r[2] / 2) / MASK.FW, cy: (r[1] + r[3] / 2) / MASK.FH, ox: r[0] / MASK.FW, oy: r[1] / MASK.FH,
        gdx: hit.tipo === 'grupo' ? L.grupos[hit.i].dx : 0, gdy: hit.tipo === 'grupo' ? L.grupos[hit.i].dy : 0 };
    }
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault(); e.stopImmediatePropagation();
  }
  function onMove(e) {
    if (!mano || e.pointerId !== mano.id) return;
    const p = aCuadro(e, mano.el);
    if (mano.tipo === 'dibuja') {
      const tr = mano.grupo.trazos[mano.grupo.trazos.length - 1];
      const lx = tr[tr.length - 2], ly = tr[tr.length - 1];
      if (Math.abs(p.x - lx) * MASK.FW >= 1 || Math.abs(p.y - ly) * MASK.FH >= 1) { tr.push(+p.x.toFixed(4), +p.y.toFixed(4)); L.version++; }
    } else {
      const dx = p.x - mano.x0, dy = p.y - mano.y0;
      if (!mano.movido && Math.hypot(dx * p.r.width, dy * p.r.height) < 6) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (!mano.movido) {
        mano.movido = true;
        if (!mano.hist) { recuerda(); mano.hist = true; }
        // (lo que se arrastra queda elegido: el contorno lo sigue)
        sel = mano.hit.tipo === 'grupo' ? { tipo: 'grupo', i: mano.hit.i } : null;
        sigue();
      }
      const snapX = v => Math.round(v * MASK.FW / 2) * 2 / MASK.FW, snapY = v => Math.round(v * MASK.FH / 2) * 2 / MASK.FH;
      if (mano.hit.tipo === 'grupo') { const g = L.grupos[mano.hit.i]; g.dx = snapX(mano.gdx + dx); g.dy = snapY(mano.gdy + dy); }
      else { const el = L[mano.hit.tipo]; el.x = snapX(mano.ox + dx); el.y = snapY(mano.oy + dy); }
      L.version++;
    }
    e.preventDefault(); e.stopImmediatePropagation();
  }
  function onUp(e) {
    if (!mano || e.pointerId !== mano.id) return;
    const m = mano;
    mano = null;
    e.preventDefault(); e.stopImmediatePropagation();
    if (m.tipo === 'dibuja') { const tr = m.grupo.trazos[m.grupo.trazos.length - 1]; if (tr.length < 4) tr.push(tr[0] + 0.5 / Math.max(1, MASK.FW), tr[1]); guarda(); pinta(); return; }
    if (!m.movido) {
      // tocar una firma la elige (contorno y su ✕); tocar el texto o el código lo deja escribir ahí mismo
      if (m.hit.tipo === 'grupo') { sel = { tipo: 'grupo', i: m.hit.i }; vuelve = null; sigue(); }
      else abreEditor(m.hit.tipo);
      return;
    }
    // fuera del cuadro (su centro), se quita: en su sitio (lo más cerca, dentro del cuadro) queda ↶
    const p = aCuadro(e, m.el), cx = m.cx + (p.x - m.x0), cy = m.cy + (p.y - m.y0);
    if (cx < 0 || cx > 1 || cy < 0 || cy > 1) {
      const R = MASK.rects || {}, caja = aPantalla(m.hit.tipo === 'grupo' ? (R.grupos || [])[m.hit.i] : R[m.hit.tipo]);
      if (m.hit.tipo === 'grupo') L.grupos.splice(m.hit.i, 1);
      else { const el = L[m.hit.tipo]; el.oculto = true; el.x = el.y = null; }
      sel = null;
      vuelve = caja ? { caja, hasta: performance.now() + VUELVE_MS } : null;
    }
    guarda(); pinta(); sigue();
  }
  // Escribir ahí mismo: un campo invisible sobre el texto; lo que se escribe sale ya en la letra de la
  // lámina. Al lado, su tinta y su ✕. Intro o tocar fuera lo deja; Esc lo devuelve como estaba; vacío,
  // se quita (TEXTO lo devuelve). El de fábrica se abre todo elegido: lo que se escriba lo sustituye.
  function abreEditor(cual, foto) {
    const el = lienzo();
    if (!el || !MASK.rects[cual]) return false;
    sel = null; vuelve = null;
    const ta = document.createElement('textarea');
    ta.className = 'pixel-editor';
    ta.setAttribute('aria-label', cual === 'texto' ? 'Texto de la lámina' : 'Texto del código');
    ta.setAttribute('enterkeyhint', 'done');
    ta.value = cual === 'texto' ? textoDe() : codigoDe();
    Object.assign(ta.style, { position: 'fixed', zIndex: 60, left: '0px', top: '0px', width: '80px', height: '28px',
      background: 'transparent', color: 'transparent', caretColor: '#fff', border: '1px dashed rgba(255,255,255,.75)', boxShadow: '0 0 0 1px rgba(9,10,11,.35)', borderRadius: '2px', outline: 'none', resize: 'none',
      font: '16px/1.2 monospace', padding: '2px', overflow: 'hidden', touchAction: 'manipulation', boxSizing: 'border-box' });
    const fabrica = L[cual].s == null;
    editor = { ta, cual, antes: L[cual].s, n0: foto || recuerda(), reaparece: !!foto };
    ta.addEventListener('input', () => { L[cual].s = ta.value.slice(0, 200); L.version++; });
    ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (cual === 'codigo' || !ev.shiftKey)) { ev.preventDefault(); cierraEditor(true); } else if (ev.key === 'Escape') { ev.preventDefault(); cierraEditor(false); } });
    // (soltar el campo —la tecla «Listo» del teclado del iPhone— lo deja escrito; no si el dedo fue a su tinta)
    ta.addEventListener('blur', () => setTimeout(() => { if (editor && editor.ta === ta && !enBarra) cierraEditor(true); }, 0));
    document.body.appendChild(ta);
    colocaEditor();
    ta.focus();
    try { if (fabrica) ta.select(); else ta.setSelectionRange(ta.value.length, ta.value.length); } catch (_) {}
    sigue();
    return true;
  }
  function cierraEditor(vale) {
    const ed = editor;
    if (!ed) return;
    editor = null;
    const { ta, cual } = ed;
    if (!vale) { L[cual].s = ed.antes; if (ed.reaparece) L[cual].oculto = true; }
    else if (!ta.value.trim()) { L[cual].oculto = true; L[cual].s = null; L[cual].x = L[cual].y = null; }
    // (si nada cambió, la foto para deshacer que se tomó al abrir sobra)
    if (HIST.length === ed.n0 && HIST[ed.n0 - 1] === fotoLamina()) HIST.pop();
    ta.remove();
    L.version++; guarda(); pinta(); sigue();
  }
  // La caja del campo, sobre lo que se escribe (el código, que va en vertical, se escribe en horizontal:
  // un renglón que sale de su esquina). Sigue al texto mientras crece.
  function colocaEditor() {
    const el = lienzo(), R = MASK.rects[editor.cual];
    if (!el || !R) return null;
    const r = el.getBoundingClientRect(), sx = r.width / MASK.FW, sy = r.height / MASK.FH, cod = editor.cual === 'codigo';
    const w = cod ? Math.min(r.width * 0.75, 280) : Math.max(80, Math.min(r.width, R[2] * sx + 8)), h = Math.max(28, cod ? 28 : R[3] * sy + 8);
    const x = Math.round(clamp(cod ? r.left + (R[0] + R[2]) * sx - w : r.left + R[0] * sx - 4, Math.max(0, r.left), Math.max(0, r.right - w)));
    const y = Math.round(clamp(r.top + R[1] * sy - 4, Math.max(0, r.top), Math.max(0, r.bottom - h)));
    const st = editor.ta.style, pon = (k, v) => { if (st[k] !== v) st[k] = v; };
    pon('left', x + 'px'); pon('top', y + 'px'); pon('width', Math.round(w) + 'px'); pon('height', Math.round(h) + 'px');
    return [x, y, w, h];
  }
  // Lo que está elegido, en la pantalla: el contorno de la firma, y la barrita de al lado (✕, la tinta del
  // texto, o ↶ en el sitio de lo que se acaba de quitar). Se pone al día con cada cuadro mientras haya algo.
  let capa = null, contorno = null, barra = null, bQuita = null, bVuelve = null, bTinta = null;
  function posiciona() {
    if (!capa) return false;
    const el = lienzo(), ok = activa() && el;
    let caja = null, cont = null, que = '';
    if (editor && ok) {
      caja = colocaEditor(); que = caja ? 'editor' : '';
      // (todo elegido —lo que se escriba lo sustituye—: la caja se llena un poco, como una selección)
      const ta = editor.ta, todo = ta.value.length > 0 && ta.selectionStart === 0 && ta.selectionEnd === ta.value.length;
      if (ta.classList.contains('todo') !== todo) ta.classList.toggle('todo', todo);
    }
    else if (sel && ok && !L.modo) { caja = aPantalla((MASK.rects.grupos || [])[sel.i], 4); if (caja) { cont = caja; que = 'sel'; } else sel = null; }
    else if (vuelve && ok && performance.now() < vuelve.hasta) { caja = vuelve.caja; que = 'vuelve'; }
    else vuelve = null;
    if (!ok) sel = null;
    const pon = (n, k, v) => { if (n.style[k] !== v) n.style[k] = v; };
    if (contorno.hidden !== !cont) contorno.hidden = !cont;
    if (cont) { pon(contorno, 'left', Math.round(cont[0]) + 'px'); pon(contorno, 'top', Math.round(cont[1]) + 'px'); pon(contorno, 'width', Math.round(cont[2]) + 'px'); pon(contorno, 'height', Math.round(cont[3]) + 'px'); }
    if (barra.hidden !== !que) barra.hidden = !que;
    if (!que) return false;
    if (bQuita.hidden !== (que === 'vuelve')) bQuita.hidden = que === 'vuelve';
    if (bVuelve.hidden !== (que !== 'vuelve')) bVuelve.hidden = que !== 'vuelve';
    if (bTinta.hidden !== (que !== 'editor')) bTinta.hidden = que !== 'editor';
    bQuita.setAttribute('aria-label', que === 'sel' ? 'Quitar la firma' : editor && editor.cual === 'codigo' ? 'Quitar el código' : 'Quitar el texto');
    const r = el.getBoundingClientRect(), bw = barra.offsetWidth || 34, bh = barra.offsetHeight || 34, m = 4;
    let x, y;
    if (que === 'editor') {
      // (encima del campo, a su derecha; si no cabe arriba, debajo: nunca encima de lo que se escribe)
      x = caja[0] + caja[2] - bw; y = caja[1] - bh - 6;
      if (y < r.top + m) y = caja[1] + caja[3] + 6;
    } else { x = caja[0] + caja[2] - bw / 2; y = caja[1] - bh / 2; }      // (en la esquina de arriba a la derecha)
    x = clamp(x, r.left + m, Math.max(r.left + m, r.right - bw - m)); y = clamp(y, r.top + m, Math.max(r.top + m, r.bottom - bh - m));
    pon(barra, 'left', Math.round(x) + 'px'); pon(barra, 'top', Math.round(y) + 'px');
    return true;
  }
  let rafSel = 0;
  function paso() { rafSel = 0; if (posiciona()) rafSel = requestAnimationFrame(paso); }
  function sigue() { posiciona(); if (!rafSel) rafSel = requestAnimationFrame(paso); }
  // Tocar fuera de lo elegido lo suelta; fuera del campo, lo deja escrito (y ese toque no hace nada más).
  function fuera(e) {
    const t = e.target;
    enBarra = !!(capa && capa.contains(t));
    if (enBarra) return;
    if (editor && t === editor.ta) return;
    let cambio = false;
    if (editor) { cierraEditor(true); tragado = e; cambio = true; }
    if (vuelve) { vuelve = null; cambio = true; }
    if (sel && t !== lienzo()) { sel = null; cambio = true; }
    if (cambio) sigue();
  }
  function montaCapa() {
    if (capa || !document.body) return;
    capa = document.createElement('div');
    capa.className = 'pixel-capa';
    capa.innerHTML = '<div class="pixel-contorno" hidden></div><div class="pixel-barra" role="group" aria-label="Lo elegido de la lámina" hidden></div>';
    contorno = capa.firstChild; barra = capa.lastChild;
    const mini = (que, icono, rotulo) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pixel-mini'; b.dataset.pixel = que; b.innerHTML = icono; b.setAttribute('aria-label', rotulo);
      // (sin quitarle el foco al campo: el teclado del teléfono no se cierra por tocar aquí)
      b.addEventListener('pointerdown', ev => ev.preventDefault());
      return b;
    };
    bTinta = selectorTinta('tintaTexto', 'pixel-mini', '');
    bTinta.dataset.pixel = 'tinta-editor';
    bQuita = mini('quita', ICONO.quita, 'Quitar');
    bVuelve = mini('vuelve', ICONO.deshacer, 'Deshacer');
    bQuita.addEventListener('click', ev => { ev.stopPropagation(); acciones.quita(); });
    bVuelve.addEventListener('click', ev => { ev.stopPropagation(); vuelve = null; deshaz(); });
    barra.append(bTinta, bQuita, bVuelve);
    document.body.appendChild(capa);
    addEventListener('pointerdown', fuera, true);
    addEventListener('resize', () => sigue());
  }
  // (en el propio lienzo y antes que sus demás oyentes: si el dedo es de la lámina, no les llega)
  function escucha(el) {
    if (!el || el.__pixelMano) return;
    el.__pixelMano = true;
    el.addEventListener('pointerdown', onDown, true);
    el.addEventListener('pointermove', onMove, true);
    el.addEventListener('pointerup', onUp, true);
    el.addEventListener('pointercancel', onUp, true);
  }

  // ══ Las teclas ═══════════════════════════════════════════════════════════════════════════════════
  // Fuera de la imagen, en la zona de teclas de la variante. Dos juegos que se turnan en el mismo sitio:
  //   · de siempre: GIF, (ARCHIVO, LÁMINA), TEXTO (abre el teclado sobre el texto) y FIRMA (a firmar);
  //   · firmando: BORRAR (todas las firmas, sin preguntar: ↶ las devuelve), (GOTEO, la pluma que gotea,
  //     y su tinta), ↶ (el último trazo) y LISTO, que es la misma tecla FIRMA, en el mismo sitio, encendida.
  // INTERFAZ: en la banda junto a la variante, GIF · TEXTO · FIRMA y, firmando, BORRAR · ↶ · LISTO (más no
  // caben sin cortar el nombre de la variante); en el cajón, LÁMINA, ARCHIVO, GOTEO y las dos tintas.
  // OBJETO: teclas del aparato bajo las variantes, las dos tandas enteras (con LÁMINA, y la tinta de la
  // firma mientras se firma). EDIT: junto a su lienzo, solo con una capa PÍXEL FINO y sin el panel de la
  // capa TRAZO abierto.
  const ICO = d => '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const ICONO = {
    texto: ICO('<path d="M2.5 3.5h8M6.5 3.5v9"/><path d="M12.8 7v6.2"/>'),
    firma: ICO('<path d="M1.6 11.6c1.5-3.6 2.5-6.4 3.6-6 1.2.5-1.3 5.5.3 5.3 1.3-.2 2-3.9 3.3-3.6 1 .3-.3 2.6.7 2.8.8.2 1.8-1.1 2.9-1.6"/><path d="M1.8 14h12.4" stroke-width="1.2" opacity=".55"/>'),
    listo: ICO('<path d="M3 8.6l3.2 3.1L13 4.8"/>'),
    deshacer: ICO('<path d="M5.6 3.4L2.6 6.4l3 3"/><path d="M3.1 6.4h6.4a3.6 3.6 0 0 1 0 7.2H7.2"/>'),
    quita: ICO('<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>'),
  };
  const ROTULO = { texto: 'TEXTO', firma: 'FIRMA', gif: 'GIF', archivo: 'ARCHIVO', lamina: 'LÁMINA', goteo: 'GOTEO', borrar: 'BORRAR', deshacer: '' };
  // (TEXTO abre el teclado aunque la lámina esté apagada o el texto quitado: lo vuelve a poner, y el de
  //  fábrica se abre todo elegido para que lo escrito lo sustituya)
  function ponTexto() {
    if (editor) { editor.ta.focus(); return; }
    let foto = 0;
    if (!L.on || L.texto.oculto) { foto = recuerda(); L.on = true; L.texto.oculto = false; L.version++; guarda(); }
    if (MASK.FW) dibujaLamina(MASK.FW, MASK.FH, performance.now() / 1000);
    if (!abreEditor('texto', foto) && foto) HIST.pop();
    pinta();
  }
  const acciones = {
    texto() { ponTexto(); },
    // FIRMA ↔ LISTO: empieza a firmar con la pluma de la vez pasada; LISTO deja de firmar
    firma() { if (editor) cierraEditor(true); L.modo = L.modo ? null : L.pluma === 'goteo' ? 'goteo' : 'firma'; L.grupos.forEach(g => { g.abierto = false; }); sel = null; vuelve = null; pinta(); sigue(); },
    goteo() { L.pluma = L.pluma === 'goteo' ? 'firma' : 'goteo'; if (L.modo) { L.modo = L.pluma; L.grupos.forEach(g => { g.abierto = false; }); } guarda(); pinta(); },
    deshacer() { deshaz(); },
    borrar() { if (!L.grupos.length) return; if (editor) cierraEditor(true); recuerda(); L.grupos = []; sel = null; guarda(); pinta(); sigue(); },
    quita() { return quita(editor ? { tipo: editor.cual } : sel); },
    gif() { if (GIF.on) return; L.gif = !L.gif; guarda(); pinta(); },
    lamina() { L.on = !L.on; if (L.on) { for (const k of ['texto', 'codigo']) if (L[k].oculto) { L[k].oculto = false; L[k].x = L[k].y = null; } } guarda(); pinta(); },
    archivo() { abreArchivo(); },
  };
  // ARCHIVO: la capa PÍXEL FINO en EDIT sin borrar lo que haya armado (index.html, _editCapaCam) y el selector.
  function abreArchivo() {
    // (desde el cajón de la piel INTERFAZ: se cierra, como al elegir una variante; se va a EDIT)
    if (document.body.classList.contains('banda-abierta')) { const ab = document.querySelector('.si-abrir'); if (ab) ab.click(); }
    const ok = typeof window._editCapaCam === 'function' ? window._editCapaCam(FAMILIA, VARIANTE) : true;
    if (ok === false && typeof flipToast === 'function') flipToast('CAPAS está lleno: quita una capa para PÍXEL FINO.');
    if (typeof window._editOpenFile === 'function') window._editOpenFile();
  }
  const teclas = [];                                   // { el, que, juego: 'siempre' | 'firmando' | undefined (las dos) }
  let banda = null, fila = null, aparato = null, sobreEdit = null, tocoEdit = false;
  function pinta() {
    const cam = tab() === 'cam' && enCam(), ed = tab() === 'edit' && enEdit(), ajeno = ed && trazoAbierto();
    if (GIF.on && !(GIF.donde === 'cam' ? cam : ed)) gifTermina();      // (se cambió de cámara o de módulo: lo grabado se guarda)
    if (editor && !(cam || (ed && !ajeno))) cierraEditor(true);
    // (las teclas sobre EDIT llevan su «display» en línea: «hidden» solo no las quita, hay que apagarlo también)
    const ver = (el, on) => { if (el && el.hidden === on) el.hidden = !on; if (el && el === sobreEdit && el.style.display !== (on ? 'flex' : 'none')) el.style.display = on ? 'flex' : 'none'; };
    ver(banda, cam); ver(fila, cam); ver(aparato, cam); ver(sobreEdit, ed && !ajeno);
    if (banda && cam) setTimeout(() => { if (tab() === 'cam' && enCam() && !document.body.classList.contains('con-rapidas')) document.body.classList.add('con-rapidas'); }, 0);
    const firmando = !!L.modo && (cam || (ed && !ajeno));
    if (document.body.classList.contains('pixel-firmando') !== firmando) document.body.classList.toggle('pixel-firmando', firmando);
    // (solo lo que cambia: quien mira estos nodos no debe recibir cambios que no lo son)
    const pon = (el, attr, v) => { if (el.getAttribute(attr) !== v) el.setAttribute(attr, v); };
    const enMarcha = !!L.modo;
    for (const t of teclas) {
      const { el, que } = t, va = t.juego ? (t.juego === 'firmando') === enMarcha : true;
      if (el.hidden === va) el.hidden = !va;
      if (que === 'tinta') continue;
      const on = que === 'firma' ? enMarcha : que === 'gif' ? L.gif : que === 'lamina' ? L.on : que === 'goteo' ? L.pluma === 'goteo' : false;
      if (el.classList.contains('is-on') !== on) el.classList.toggle('is-on', on);
      if (['firma', 'gif', 'lamina', 'goteo'].includes(que)) pon(el, 'aria-pressed', String(on));
      if (que === 'firma') {
        const v = enMarcha ? 'listo' : 'firma';
        if (el.dataset.cara !== v) { el.dataset.cara = v; el.innerHTML = ICONO[v] + '<span>' + (enMarcha ? 'LISTO' : 'FIRMA') + '</span>'; el.setAttribute('aria-label', enMarcha ? 'Listo: dejar de firmar' : 'Firmar con el dedo'); }
      }
      if (que === 'deshacer' && el.disabled !== !HIST.length) el.disabled = !HIST.length;
      if (que === 'borrar' && el.disabled !== !L.grupos.length) el.disabled = !L.grupos.length;
    }
    // (en la piel OBJETO la letra de la fila se ajusta a cuántas teclas lleva, como la de las variantes)
    if (aparato) { const n = String([...aparato.children].filter(c => !c.hidden).length); if (aparato.dataset.count !== n) aparato.dataset.count = n; }
    for (const { el, cual, input } of selectores) {
      const v = L[cual];
      if (input.value !== v) input.value = v;
      const i = el.querySelector('i');
      if (i.style.background !== v) i.style.background = v;
    }
    const d = document.getElementById('display'), e = document.getElementById('editCanvas');
    // (con la variante puesta, el dedo sobre el visor de CÁMARA es de la lámina: sin desplazar ni zoom;
    //  en EDIT solo mientras FIRMA dibuja, y nunca con la capa TRAZO abierta, que pone el suyo)
    if (d && d.style.touchAction !== (cam ? 'none' : '')) d.style.touchAction = cam ? 'none' : '';
    const quiere = ed && !!L.modo && !ajeno;
    if (e && quiere && e.style.touchAction !== 'none') { e.style.touchAction = 'none'; tocoEdit = true; }
    else if (e && !quiere && tocoEdit && !ajeno) { e.style.touchAction = ''; tocoEdit = false; }
    else if (ajeno) tocoEdit = false;
    if (sobreEdit && ed && !ajeno) colocaEdit();
    sigue();
  }
  // La tinta del texto y la de la firma, con el selector de color del sistema (como «color libre» de
  // ASCII): la tecla lleva la muestra y el selector va dentro, encima de toda la tecla.
  const selectores = [];
  function selectorTinta(cual, clase, rotulo) {
    const b = document.createElement('label');
    b.className = clase + ' pixel-tinta'; b.dataset.pixel = cual === 'tintaTexto' ? 'tinta-texto' : 'tinta-firma';
    Object.assign(b.style, { position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', overflow: 'hidden' });
    b.innerHTML = '<i aria-hidden="true" style="display:inline-block;width:14px;height:14px;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.35)"></i>' + (rotulo ? '<span>' + rotulo + '</span>' : '') +
      '<input type="color" style="position:absolute;inset:0;width:100%;height:100%;opacity:0.001;border:0;padding:0;cursor:pointer">';
    const input = b.querySelector('input');
    input.setAttribute('aria-label', cual === 'tintaTexto' ? 'Color del texto de la lámina' : 'Color de la firma');
    input.addEventListener('input', () => { L[cual] = input.value.toLowerCase(); L.version++; pinta(); });
    input.addEventListener('change', () => { L[cual] = input.value.toLowerCase(); guarda(); pinta(); });
    input.addEventListener('click', ev => ev.stopPropagation());
    selectores.push({ el: b, cual, input });
    return b;
  }
  function tecla(que, clase, juego) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = clase; b.dataset.pixel = que;
    b.innerHTML = (ICONO[que] || '') + (ROTULO[que] ? '<span>' + ROTULO[que] + '</span>' : '');
    if (que === 'deshacer') b.setAttribute('aria-label', 'Deshacer el último trazo');
    if (que === 'texto') b.setAttribute('aria-label', 'Escribir el texto de la lámina');
    b.addEventListener('click', ev => { ev.stopPropagation(); acciones[que](); });
    teclas.push({ el: b, que, juego });
    return b;
  }
  // (una muestra de tinta que solo sale con uno de los dos juegos)
  function tintaDe(cual, clase, juego) { const b = selectorTinta(cual, clase, ''); teclas.push({ el: b, que: 'tinta', juego }); return b; }
  // Los dos juegos, en el orden de la fila: FIRMA y LISTO caen en el mismo sitio (el último).
  const juegos = (clase, siempre, firmando) => [...siempre.map(q => q === 'tinta-firma' ? tintaDe('tintaFirma', clase, 'siempre') : tecla(q, clase, 'siempre')),
    ...firmando.map(q => q === 'tinta-firma' ? tintaDe('tintaFirma', clase, 'firmando') : tecla(q, clase, 'firmando')), tecla('firma', clase)];
  // EDIT: las teclas, en columna junto al lienzo y fuera de la imagen si hay sitio (a su derecha, en la
  // computadora); si no, dentro de su borde de abajo a la derecha (en el teléfono el lienzo llega a los dos
  // lados): ahí no tapan ni el texto de la lámina, abajo a la izquierda, ni el código, arriba.
  function colocaEdit() {
    const area = document.getElementById('editArea'), c = document.getElementById('editCanvas');
    if (!area || !c) return;
    // (las cuentas, desde la caja que de verdad las contiene; el sitio libre, el del área de EDIT)
    const op = sobreEdit.offsetParent || area, o = op.getBoundingClientRect(), a = area.getBoundingClientRect(), r = c.getBoundingClientRect(), w = sobreEdit.offsetWidth, h = sobreEdit.offsetHeight;
    if (!r.width || !w) return;
    const st = sobreEdit.style, pon = (k, v) => { if (st[k] !== v) st[k] = v; };
    const libre = a.right - r.right;
    let x, y;
    if (libre >= w + 16) { x = r.right + 10; y = r.bottom - h; }
    else { x = r.right - w - 8; y = r.bottom - h - 8; }
    x -= o.left - op.clientLeft + 0; y -= o.top - op.clientTop + 0;
    pon('left', Math.round(Math.max(0, x)) + 'px'); pon('top', Math.round(Math.max(0, y)) + 'px'); pon('right', 'auto');
  }
  // Lo propio de estas teclas y de lo elegido (lo demás lo ponen las clases de cada piel).
  function estilo() {
    if (document.getElementById('pixelCss')) return;
    const css = document.createElement('style');
    css.id = 'pixelCss';
    css.textContent = `
:is(.pixel-rapidas, .pixel-teclas, .pixel-edit, .pixel-barra) [hidden], .pixel-capa [hidden] { display: none !important; }
:is(.pixel-rapidas, .pixel-teclas, .pixel-edit, .pixel-barra) svg { width: 15px; height: 15px; flex: none; display: block; }
body[data-piel="interfaz"] .pixel-rapidas .si-chip { padding: 0 9px !important; gap: 5px; }
body[data-piel="interfaz"] .pixel-rapidas [data-pixel="deshacer"] { min-width: 44px; justify-content: center; }
body[data-piel="interfaz"] .pixel-rapidas .si-chip:disabled { opacity: .38 !important; }
.pixel-teclas .hw-keycap { gap: 5px !important; white-space: nowrap; }
.pixel-teclas .hw-keycap:disabled { opacity: .45; }
.pixel-capa { position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 61; pointer-events: none; }
.pixel-contorno { position: fixed; box-sizing: border-box; border: 1.5px dashed rgba(244, 241, 234, .95); border-radius: 3px; box-shadow: 0 0 0 1px rgba(9, 10, 11, .5), inset 0 0 0 1px rgba(9, 10, 11, .3); pointer-events: none; }
.pixel-barra { position: fixed; display: flex; gap: 6px; pointer-events: auto; }
.pixel-mini { box-sizing: border-box; position: relative; min-width: 34px; height: 34px; padding: 0; border: 0; border-radius: 17px; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  background: rgba(9, 10, 11, .62); color: #F4F1EA; font: 800 11px/1 var(--si-fuente, var(--font-ui, system-ui, sans-serif)); letter-spacing: .04em; cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.pixel-mini::after { content: ''; position: absolute; inset: -5px; }
.pixel-mini:disabled { opacity: .38; cursor: default; }
.pixel-mini:active:not(:disabled) { transform: scale(.94); }
.pixel-mini.is-on { background: var(--si-acento, #008048); color: var(--si-sobre-acento, #fff5e4); }
.pixel-mini.pixel-ancha { height: 36px; padding: 0 11px; }
.pixel-mini.pixel-ancha[data-pixel="deshacer"], .pixel-mini.pixel-tinta { padding: 0; width: 36px; }
.pixel-mini i { border-radius: 50% !important; }
.pixel-tinta i { flex: none; }
.pixel-editor::selection { background: transparent; color: transparent; }
.pixel-editor.todo { background: rgba(244, 241, 234, .2) !important; }
body[data-piel="interfaz"] .pixel-mini:not(.is-on) { background: var(--si-visor-pildora, rgba(9, 10, 11, .62)); }
body.pixel-firmando:is([data-tab="cam"]) #display, body.pixel-firmando[data-tab="edit"] #editCanvas { cursor: crosshair; }
`;
    document.head.appendChild(css);
  }
  function monta() {
    if (banda || !document.body) return;
    montaCapa();
    const cabeza = document.querySelector('.si-banda-cabeza');
    if (cabeza) {
      banda = document.createElement('div');
      banda.className = 'si-rapidas pixel-rapidas'; banda.setAttribute('role', 'group'); banda.setAttribute('aria-label', 'Lámina de PÍXEL FINO');
      banda.append(...juegos('hw si-chip', ['gif', 'texto'], ['borrar', 'deshacer']));
      cabeza.insertBefore(banda, cabeza.querySelector('.si-abrir'));
    }
    const cajon = document.getElementById('siCajon');
    if (cajon) {
      fila = document.createElement('div');
      fila.className = 'si-cajon-fila si-pixel';
      fila.innerHTML = '<small>PÍXEL FINO</small><div class="si-filtros"></div>';
      fila.lastChild.append(tecla('lamina', 'hw si-chip'), tecla('archivo', 'hw si-chip'), tecla('goteo', 'hw si-chip'), selectorTinta('tintaTexto', 'hw si-chip', 'TEXTO'), selectorTinta('tintaFirma', 'hw si-chip', 'FIRMA'));
      cajon.insertBefore(fila, cajon.querySelector(':scope > .grano'));
    }
    const tira = document.querySelector('#camDeck .deck-groups') || document.querySelector('#camDeck .deck-looks');
    if (tira) {
      aparato = document.createElement('div');
      aparato.className = 'deck-variants reaccion-teclas pixel-teclas'; aparato.setAttribute('role', 'group'); aparato.setAttribute('aria-label', 'Lámina de PÍXEL FINO');
      aparato.append(...juegos('hw hw-keycap', ['gif', 'archivo', 'lamina', 'texto'], ['borrar', 'goteo', 'tinta-firma', 'deshacer']));
      tira.before(aparato);
    }
    const area = document.getElementById('editArea');
    if (area) {
      sobreEdit = document.createElement('div');
      sobreEdit.className = 'pixel-edit'; sobreEdit.setAttribute('role', 'group'); sobreEdit.setAttribute('aria-label', 'Lámina de PÍXEL FINO');
      // (una columna: abajo a la derecha no tapa ni el texto —abajo a la izquierda— ni el código —arriba—)
      Object.assign(sobreEdit.style, { position: 'absolute', top: '8px', right: '8px', zIndex: 5, display: 'none', gap: '6px', flexDirection: 'column', alignItems: 'stretch' });
      sobreEdit.append(...juegos('pixel-mini pixel-ancha', ['gif', 'lamina', 'texto'], ['borrar', 'goteo', 'tinta-firma', 'deshacer']));
      if (getComputedStyle(area).position === 'static') area.style.position = 'relative';
      area.appendChild(sobreEdit);
      // (el lienzo cambia de medida con la fuente y con la ventana: las teclas lo siguen, un cuadro después)
      let cola = 0;
      const recoloca = () => { if (!cola) cola = requestAnimationFrame(() => { cola = 0; if (tab() === 'edit' && sobreEdit.style.display !== 'none') colocaEdit(); }); };
      addEventListener('resize', recoloca);
      const lz = document.getElementById('editCanvas');
      if (lz && typeof ResizeObserver === 'function') { new ResizeObserver(recoloca).observe(lz); new ResizeObserver(recoloca).observe(area); }
    }
    estilo();
    escucha(document.getElementById('display'));
    escucha(document.getElementById('editCanvas'));
    const repinta = () => queueMicrotask(pinta);
    for (const id of ['deckLooks', 'deckVariants']) { const n = document.getElementById(id); if (n) new MutationObserver(repinta).observe(n, { subtree: true, attributes: true, attributeFilter: ['class'] }); }
    new MutationObserver(repinta).observe(document.body, { attributes: true, attributeFilter: ['data-tab', 'class'] });
    // (las capas de EDIT se rehacen enteras al cambiar: basta con mirar sus hijos)
    const lista = document.getElementById('editLayersList');
    if (lista) new MutationObserver(repinta).observe(lista, { childList: true });
    // un video de EDIT con esta capa da vueltas de 10 s como mucho
    const v = document.getElementById('editVideoEl');
    if (v) v.addEventListener('timeupdate', () => { if (!GIF.on && enEdit() && v.currentTime > GIF_TOPE / 1000) { try { v.currentTime = 0; } catch (_) {} } });
    pinta();
  }
  if (document.readyState === 'complete') monta(); else addEventListener('load', monta);

  // Soltar la gráfica cuando la cámara deja de usarse (la paleta se queda: al volver, sale igual).
  function release() {
    if (GIF.on) gifTermina();
    if (!gl) return;
    const ext = gl.getExtension('WEBGL_lose_context'), old = canvas;
    soltados.add(old);
    drop();
    try { if (ext) ext.loseContext(); } catch (_) {}
    if (old) { old.width = 1; old.height = 1; }
  }

  window.renderPixel = renderPixel;
  window.flipPixel = {
    FABRICA, VARIANTE, release,
    // El disparador (CÁMARA o EDIT) con la tecla GIF puesta: empieza o termina el GIF. true si lo atendió.
    disparo(donde) {
      if (!L.gif) return false;
      if (donde === 'cam' ? !enCam() : !enEdit()) return false;
      if (GIF.on) { gifTermina(); return true; }
      // (un video que ya se está grabando se detiene por su camino de siempre)
      if (donde === 'cam' && typeof recorder !== 'undefined' && recorder && recorder.state !== 'inactive') return false;
      if (donde === 'edit') { const rec = document.getElementById('btnEditRec'); if (rec && rec.classList.contains('recording')) return false; }
      if (GIF.armando) return true;
      if (typeof _flipRecBusy === 'function' && _flipRecBusy()) return true;
      gifEmpieza(donde);
      return true;
    },
    // Segundos que dura como mucho un video de esta variante (null si no está puesta).
    tope(donde) { return (donde === 'edit' ? enEdit() : enCam()) ? GIF_TOPE / 1000 : null; },
    activa, enEdit, enCam,
    acciones,
    // gestos: un segundo dedo en el visor es un pellizco (zoom). Lo que el primer dedo empezaba se deshace
    // sin más: el trazo a medias se quita y lo que se movía vuelve a su sitio (ni editor ni guardado).
    cancelaMano() {
      const m = mano;
      if (!m) return false;
      mano = null;
      try { if (m.el && m.el.releasePointerCapture) m.el.releasePointerCapture(m.id); } catch (_) {}
      if (m.tipo === 'dibuja') { m.grupo.trazos.pop(); if (!m.grupo.trazos.length) L.grupos = L.grupos.filter(g => g !== m.grupo); }
      else if (m.movido) { if (m.hit.tipo === 'grupo') { const g = L.grupos[m.hit.i]; if (g) { g.dx = m.gdx; g.dy = m.gdy; } } else { const e = L[m.hit.tipo]; if (e) { e.x = m.ox; e.y = m.oy; } } }
      if (m.hist) HIST.pop();                   // (y su foto para deshacer, que ya no hace falta)
      L.version++;
      pinta();
      return true;
    },
    state: () => ({
      gl: !!gl, failed, lost, ...stats, ms: +stats.ms.toFixed(2), msGl: +stats.msGl.toFixed(2), msPal: +stats.msPal.toFixed(2),
      K: PAL.K, paleta: Array.from({ length: PAL.K }, (_, j) => [PAL.rgb[j * 3], PAL.rgb[j * 3 + 1], PAL.rgb[j * 3 + 2]]), cambiosPaleta: PAL.cambios, congelada: PAL.frozen,
      lamina: { on: L.on, gif: L.gif, modo: L.modo, pluma: L.pluma, grupos: L.grupos.length, rects: MASK.rects, gotas: MASK.gotas, texto: textoDe(), codigo: codigoDe(),
        textoPuesto: L.on && !L.texto.oculto, version: L.version, deshacer: HIST.length, elegida: sel ? sel.i : null, escribiendo: editor ? editor.cual : null, vuelve: !!vuelve },
      gif: { on: GIF.on, cuadros: GIF.cuadros, armando: GIF.armando, ultimo: GIF.ultimo ? { ...GIF.ultimo, blob: undefined } : null },
    }),
    // Para las pruebas: la lámina a mano, un trazo, y el último GIF.
    _lamina(patch) { if (patch) { Object.assign(L, patch); guarda(); pinta(); } return { ...L }; },
    _trazo(tipo, puntos) { L.grupos.push({ tipo, trazos: [puntos.slice()], dx: 0, dy: 0, semilla: 7 }); guarda(); },
    _borraTrazos() { L.grupos = []; HIST.length = 0; sel = null; vuelve = null; if (editor) cierraEditor(false); guarda(); pinta(); },
    _ultimoGif: () => GIF.ultimo && GIF.ultimo.blob,
    _gif: { empieza: gifEmpieza, termina: gifTermina },
    _glifo: glifo, _anchoTexto: anchoTexto,
    // Para las pruebas y las hojas de antes/después: los ajustes de la conversión (CRESTAS, SOMBRAS,
    // ESTILO, PINCEL, KUW_SUAVE), uno a uno; sin argumento, los de fábrica.
    _afina(p) { Object.assign(AF, p || { crestas: CRESTAS, sombras: SOMBRAS, estilo: ESTILO, pincel: PINCEL, kuwSuave: KUW_SUAVE }); PAL.K = 0; PAL.pedido = 0; PAL.tlo = PAL.thi = null; return { ...AF }; },
  };
})();
