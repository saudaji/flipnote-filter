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
  const PAL = { K: 0, pedido: 0, fuente: undefined, lab: new Float32Array(3 * MAXPAL), rgb: new Uint8Array(3 * MAXPAL), at: -1e9, frozen: false, version: 0, cambios: 0 };
  const MUESTRAS = 3600;
  let muestras = new Float32Array(3 * MUESTRAS), nMuestras = 0;
  const pesos = new Float32Array(MUESTRAS);      // lo que es borde cuenta menos (y no pide color propio)
  // Lee las muestras de la imagen ya preparada (RGBA de la gráfica; en alfa, cuánto borde), solo dentro del recuadro.
  function tomaMuestras(buf, W, H, x0, x1) {
    const cuenta = (x1 - x0) * H, paso = Math.max(1, Math.floor(Math.sqrt(cuenta / MUESTRAS)));
    let n = 0;
    for (let y = (paso >> 1); y < H && n < MUESTRAS; y += paso) {
      for (let x = x0 + (paso >> 1); x < x1 && n < MUESTRAS; x += paso) { const i = (y * W + x) * 4; aLab(buf[i], buf[i + 1], buf[i + 2], muestras, n * 3); pesos[n] = 1 - 0.8 * buf[i + 3] / 255; n++; }
    }
    nMuestras = n;
    return n;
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
  function ponPaleta(C, K) {
    PAL.K = K;
    PAL.lab.fill(0); PAL.lab.set(C.subarray(0, 3 * K));
    PAL.rgb.fill(0);
    for (let j = 0; j < K; j++) aRgb(C[j * 3], C[j * 3 + 1], C[j * 3 + 2], PAL.rgb, j * 3);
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
    uniform sampler2D uSrc, uPrev; uniform vec4 uCrop; uniform vec2 uBox, uArt, uTaps; uniform float uKeep;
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
      if (uKeep > 0.0) {
        vec3 pv = texture2D(uPrev, vUv).rgb, d = abs(c - pv);
        float k = uKeep * (1.0 - smoothstep(0.035, 0.11, max(d.r, max(d.g, d.b))));
        c = mix(c, pv, k);
      }
      gl_FragColor = vec4(c, 1.0);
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
    uniform sampler2D uA; uniform vec2 uTex; uniform float uSat, uCon, uSnap, uRacimo, uVer;
    float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main(){
      vec3 c = texture2D(uA, vUv).rgb;
      float lc0 = lu(c);
      vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0), sig = vec3(0.0);
      float s0 = 0.0, s1 = 0.0, s2 = 0.0, s3 = 0.0, q0 = 0.0, q1 = 0.0, q2 = 0.0, q3 = 0.0, ns = 0.0;
      vec3 n = c, s = c, e = c, w = c, ne = c, nw = c, se = c, sw = c;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
        vec3 p = texture2D(uA, vUv + vec2(float(i), float(j)) * uTex).rgb;
        float l = lu(p), l2 = l * l;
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
      // textura de verdad: hasta el cuadrante más parejo es disparejo (junto a un solo borde, no)
      float racimo = uRacimo * smoothstep(0.03, 0.065, sqrt(max(vm, 0.0)));
      float t1 = 0.07, t2 = 0.12, linea = 0.0;
      if (abs(lu(w) - lc0) < t1 && abs(lu(e) - lc0) < t1 && abs(lu(n) - lc0) > t2 && abs(lu(s) - lc0) > t2) linea = 1.0;
      if (abs(lu(n) - lc0) < t1 && abs(lu(s) - lc0) < t1 && abs(lu(w) - lc0) > t2 && abs(lu(e) - lc0) > t2) linea = 1.0;
      if (abs(lu(nw) - lc0) < t1 && abs(lu(se) - lc0) < t1 && abs(lu(ne) - lc0) > t2 && abs(lu(sw) - lc0) > t2) linea = 1.0;
      if (abs(lu(ne) - lc0) < t1 && abs(lu(sw) - lc0) < t1 && abs(lu(nw) - lc0) > t2 && abs(lu(se) - lc0) > t2) linea = 1.0;
      racimo *= 1.0 - linea;
      vec3 sh = mix(sig / max(ns, 1.0), c, linea);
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
      sh = (sh - 0.5) * uCon + 0.5;
      float noTramar = max(max(borde, racimo), linea);
      gl_FragColor = vec4(clamp(sh, 0.0, 1.0), noTramar);
      if (uVer > 0.5) gl_FragColor = vec4(borde, racimo, linea, noTramar);   // (para afinar: qué es cada zona)
    }`;
  // 3 · La paleta y el tramado. Cada punto se queda con el color más cercano de la paleta, salvo en lo
  //     liso que cae a medias entre dos tonos VECINOS de una rampa: ahí una franja corta de damero
  //     (50 %). Con TRAMA alta, también 25 y 75 %. Ni en bordes ni en textura. En alfa, el número de
  //     color (+128 si ese punto es de una franja tramada: la limpieza no lo toca).
  const QUANT = HEAD + `
    uniform sampler2D uB, uPal, uPrev; uniform float uN, uDither, uHyst, uGap, uContra, uNiveles;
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
      gl_FragColor = vec4(texture2D(uPal, vec2((idx + 0.5) / 64.0, 0.75)).rgb, (idx + 128.0 * banda) / 255.0);
    }`;
  // 3b · Limpieza: un punto solo, de otro color que sus cuatro vecinos (iguales entre sí), se funde
  //      con ellos; no si es de una franja tramada, ni si es un brillo fuerte (un destello se queda).
  const CLEAN = HEAD + `
    uniform sampler2D uQ, uPal; uniform vec2 uTex; uniform float uOn;
    float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    float ix(vec2 o){ return mod(floor(texture2D(uQ, vUv + o * uTex).a * 255.0 + 0.5), 128.0); }
    void main(){
      vec4 q = texture2D(uQ, vUv);
      float a = floor(q.a * 255.0 + 0.5), i0 = mod(a, 128.0);
      vec4 o = vec4(q.rgb, i0 / 255.0);
      if (uOn > 0.0 && a < 128.0) {
        float n = ix(vec2(0.0, 1.0)), s = ix(vec2(0.0, -1.0)), e = ix(vec2(1.0, 0.0)), w = ix(vec2(-1.0, 0.0));
        if (n == s && s == e && e == w && n != i0) {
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
      res = { down: program(DOWN), detail: program(DETAIL), quant: program(QUANT), clean: program(CLEAN), compose: program(COMPOSE), sharp: program(SHARP), src: texture(gl.LINEAR), pal: texture(gl.NEAREST), over: texture(gl.NEAREST) };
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
    modo: null,                                 // null | 'firma' | 'goteo': el dedo dibuja
    tintaTexto: '#f4f4f0', tintaFirma: '#f4f4f0',   // las tintas que se eligen (blanco de fábrica)
    version: 1,
  };
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    if (g && typeof g === 'object') {
      if (typeof g.on === 'boolean') L.on = g.on;
      if (typeof g.gif === 'boolean') L.gif = g.gif;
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
      try { localStorage.setItem(CLAVE, JSON.stringify({ on: L.on, gif: L.gif, texto: L.texto, codigo: L.codigo, grupos: L.grupos, tintaTexto: L.tintaTexto, tintaFirma: L.tintaFirma })); } catch (_) {}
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
      const pass = (p, t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); gl.useProgram(p.prog); return p.u; };
      const bind = (unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };
      const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
      draw();
      // 2 · detalle
      u = pass(res.detail, s.B);
      bind(0, A.tex, u.uA);
      gl.uniform2f(u.uTex, 1 / W, 1 / H);
      gl.uniform1f(u.uSat, 1.12); gl.uniform1f(u.uCon, 1.04); gl.uniform1f(u.uSnap, 0.9); gl.uniform1f(u.uRacimo, o._racimo === 0 ? 0 : 1); gl.uniform1f(u.uVer, o._ver ? 1 : 0);
      draw();
      // la paleta: de la escena, al arrancar, cada 300 ms en el visor (si no hay GIF grabándose) y,
      // en la foto, afinada para esa toma
      const t0 = performance.now();
      let palFoto = null;
      // (tras un hueco, o con otro reloj —otra fuente, otro módulo—, la escena puede ser otra: se mira ya)
      const tocaPal = !PAL.frozen && (path === 'preview' || started - ultimoVisor > 500) && (now - PAL.at > 300 || now < PAL.at || !seguido);
      // (otra fuente —otra foto o video en EDIT, la otra cámara—: su paleta, de cero)
      const fid = path === 'preview' ? fuenteId(o) : PAL.fuente, nueva = fid !== PAL.fuente && !PAL.frozen;
      if (nueva) PAL.fuente = fid;
      if (PAL.pedido !== K || foto || tocaPal || !PAL.K || nueva) {
        const buf = leeTarget(s.B);
        tomaMuestras(buf, W, H, bA, W - bA);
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

  // ══ La mano: dibujar, mover, quitar y escribir sobre la imagen ═══════════════════════════════════
  // Sobre el visor de CÁMARA (#display) o el lienzo de EDIT (#editCanvas), y solo con PÍXEL FINO en
  // pantalla. Con la tecla FIRMA puesta, el dedo dibuja; si no, solo se toma el dedo que cae sobre algo
  // de la lámina: arrastrar un texto, el código o una firma los mueve (fuera del cuadro, se quitan) y
  // tocar un texto lo deja escribir ahí mismo, con el teclado del teléfono. Lo demás sigue a quien
  // escuche debajo (las pegatinas de CÁMARA, la capa TRAZO de ESTUDIO). Con el panel de la capa TRAZO
  // abierto, el visor de EDIT es de esa capa: aquí no se toca nada.
  let mano = null, editor = null;
  const lienzo = () => document.getElementById(tab() === 'edit' ? 'editCanvas' : 'display');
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
    if (e.button > 0 || !activa() || editor) return;
    const el = lienzo();
    if (!el || e.currentTarget !== el || (el.id === 'editCanvas' && trazoAbierto())) return;
    const p = aCuadro(e, el);
    if (L.modo) {
      const g = L.grupos[L.grupos.length - 1];
      let grupo = g && g.tipo === L.modo && g.abierto ? g : null;
      if (!grupo) { L.grupos.forEach(x => { x.abierto = false; }); grupo = { tipo: L.modo, trazos: [], dx: 0, dy: 0, semilla: 1 + Math.floor(Math.random() * 9999), abierto: true }; L.grupos.push(grupo); if (L.grupos.length > 24) L.grupos.shift(); }
      grupo.trazos.push([+p.x.toFixed(4), +p.y.toFixed(4)]);
      mano = { tipo: 'dibuja', id: e.pointerId, grupo, el };
    } else {
      const hit = toca(p);
      if (!hit) return;
      const R = MASK.rects, r = hit.tipo === 'grupo' ? R.grupos[hit.i] : R[hit.tipo];
      mano = { tipo: 'mueve', hit, id: e.pointerId, x0: p.x, y0: p.y, el, movido: false, cx: (r[0] + r[2] / 2) / MASK.FW, cy: (r[1] + r[3] / 2) / MASK.FH, ox: r[0] / MASK.FW, oy: r[1] / MASK.FH,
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
      mano.movido = true;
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
    if (m.tipo === 'dibuja') { const tr = m.grupo.trazos[m.grupo.trazos.length - 1]; if (tr.length < 4) tr.push(tr[0] + 0.5 / Math.max(1, MASK.FW), tr[1]); guarda(); return; }
    if (!m.movido) { if (m.hit.tipo !== 'grupo') abreEditor(m.hit.tipo); return; }
    // fuera del cuadro (su centro), se quita
    const p = aCuadro(e, m.el), cx = m.cx + (p.x - m.x0), cy = m.cy + (p.y - m.y0);
    if (cx < 0 || cx > 1 || cy < 0 || cy > 1) {
      if (m.hit.tipo === 'grupo') L.grupos.splice(m.hit.i, 1);
      else { const el = L[m.hit.tipo]; el.oculto = true; el.x = el.y = null; }
    }
    guarda();
  }
  // Escribir ahí mismo: un campo invisible sobre el texto; lo que se escribe sale ya en la letra de la
  // lámina. Intro o tocar fuera lo deja; vacío, se quita.
  function abreEditor(cual) {
    const el = lienzo();
    if (!el || !MASK.rects[cual]) return;
    const r = el.getBoundingClientRect(), R = MASK.rects[cual];
    const ta = document.createElement('textarea');
    ta.className = 'pixel-editor';
    ta.setAttribute('aria-label', cual === 'texto' ? 'Texto de la lámina' : 'Texto del código');
    ta.value = cual === 'texto' ? textoDe() : codigoDe();
    const sx = r.width / MASK.FW, sy = r.height / MASK.FH;
    // (el del código, que va en vertical, se escribe en horizontal: un renglón que sale de su esquina)
    const ew = cual === 'codigo' ? Math.min(r.width * 0.75, 280) : Math.max(80, Math.min(r.width, R[2] * sx + 8));
    const ex = cual === 'codigo' ? r.left + (R[0] + R[2]) * sx - ew : r.left + R[0] * sx - 4;
    Object.assign(ta.style, { position: 'fixed', zIndex: 60, left: Math.max(0, ex) + 'px', top: Math.max(0, r.top + R[1] * sy - 4) + 'px',
      width: ew + 'px', height: Math.max(28, cual === 'codigo' ? 28 : R[3] * sy + 8) + 'px',
      background: 'transparent', color: 'transparent', caretColor: '#fff', border: '1px dashed rgba(255,255,255,.55)', borderRadius: '2px', outline: 'none', resize: 'none',
      font: '16px/1.2 monospace', padding: '2px', overflow: 'hidden', touchAction: 'manipulation' });
    const antes = L[cual].s;
    const pon = () => { L[cual].s = ta.value.slice(0, 200); L.version++; };
    ta.addEventListener('input', pon);
    let cerrado = false;
    const cierra = (vale) => {
      if (cerrado) return; cerrado = true;
      if (!vale) L[cual].s = antes;
      else if (!ta.value.trim()) { L[cual].oculto = true; L[cual].s = null; L[cual].x = L[cual].y = null; }
      editor = null; ta.remove(); guarda();
    };
    ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (cual === 'codigo' || !ev.shiftKey)) { ev.preventDefault(); cierra(true); } else if (ev.key === 'Escape') cierra(false); });
    ta.addEventListener('blur', () => cierra(true));
    document.body.appendChild(ta);
    editor = ta;
    ta.focus();
    try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (_) {}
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
  // INTERFAZ: en la banda junto a la variante, FIRMA (apagada → línea → GOTEO), GIF y ARCHIVO; en el
  // cajón, LÁMINA. OBJETO: las mismas, teclas del aparato bajo las variantes. EDIT: FIRMA, GIF y LÁMINA
  // en la esquina de su lienzo, solo con una capa PÍXEL FINO y sin el panel de la capa TRAZO abierto.
  const MODOS = [null, 'firma', 'goteo'];
  const acciones = {
    firma() { L.modo = MODOS[(MODOS.indexOf(L.modo) + 1) % MODOS.length]; L.grupos.forEach(g => { g.abierto = false; }); pinta(); },
    gif() { if (GIF.on) return; L.gif = !L.gif; guarda(); pinta(); },
    lamina() { L.on = !L.on; if (L.on) { for (const k of ['texto', 'codigo']) if (L[k].oculto) { L[k].oculto = false; L[k].x = L[k].y = null; } } guarda(); pinta(); },
    archivo() { abreArchivo(); },
  };
  // ARCHIVO: la capa PÍXEL FINO en EDIT sin borrar lo que haya armado (index.html, _editCapaCam) y el selector.
  function abreArchivo() {
    const ok = typeof window._editCapaCam === 'function' ? window._editCapaCam(FAMILIA, VARIANTE) : true;
    if (ok === false && typeof flipToast === 'function') flipToast('CAPAS está lleno: quita una capa para PÍXEL FINO.');
    if (typeof window._editOpenFile === 'function') window._editOpenFile();
  }
  const teclas = [];                                   // { el, que }
  let banda = null, fila = null, aparato = null, sobreEdit = null, tocoEdit = false;
  function pinta() {
    const cam = tab() === 'cam' && enCam(), ed = tab() === 'edit' && enEdit(), ajeno = ed && trazoAbierto();
    if (GIF.on && !(GIF.donde === 'cam' ? cam : ed)) gifTermina();      // (se cambió de cámara o de módulo: lo grabado se guarda)
    const ver = (el, on) => { if (el && el.hidden === on) el.hidden = !on; };
    ver(banda, cam); ver(fila, cam); ver(aparato, cam); ver(sobreEdit, ed && !ajeno);
    if (banda && cam) setTimeout(() => { if (tab() === 'cam' && enCam() && !document.body.classList.contains('con-rapidas')) document.body.classList.add('con-rapidas'); }, 0);
    // (solo lo que cambia: quien mira estos nodos no debe recibir cambios que no lo son)
    const pon = (el, attr, v) => { if (el.getAttribute(attr) !== v) el.setAttribute(attr, v); };
    for (const { el, que, largo } of teclas) {
      const on = que === 'firma' ? !!L.modo : que === 'gif' ? L.gif : que === 'lamina' ? L.on : false;
      if (el.classList.contains('is-on') !== on) el.classList.toggle('is-on', on);
      if (que !== 'archivo') pon(el, 'aria-pressed', String(on));
      const txt = que !== 'firma' ? null : largo ? 'FIRMA: ' + (L.modo === 'goteo' ? 'GOTEO' : L.modo ? 'LÍNEA' : 'NO') : L.modo === 'goteo' ? 'GOTEO' : 'FIRMA';
      if (txt && el.textContent !== txt) el.textContent = txt;
    }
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
  }
  // La tinta del texto y la de la firma, con el selector de color del sistema (como «color libre» de
  // ASCII): la tecla lleva la muestra y el selector va dentro, encima de toda la tecla.
  const selectores = [];
  function selectorTinta(cual, clase, rotulo) {
    const b = document.createElement('label');
    b.className = clase + ' pixel-tinta'; b.dataset.pixel = cual === 'tintaTexto' ? 'tinta-texto' : 'tinta-firma';
    Object.assign(b.style, { position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '6px', overflow: 'hidden' });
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
  function tecla(que, clase, texto, largo) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = clase; b.dataset.pixel = que; b.textContent = texto;
    b.addEventListener('click', ev => { ev.stopPropagation(); acciones[que](); });
    teclas.push({ el: b, que, largo });
    return b;
  }
  function monta() {
    if (banda || !document.body) return;
    const cabeza = document.querySelector('.si-banda-cabeza');
    if (cabeza) {
      banda = document.createElement('div');
      banda.className = 'si-rapidas pixel-rapidas'; banda.setAttribute('role', 'group'); banda.setAttribute('aria-label', 'Lámina de PÍXEL FINO');
      banda.append(tecla('firma', 'hw si-chip', 'FIRMA'), tecla('gif', 'hw si-chip', 'GIF'), tecla('archivo', 'hw si-chip', 'ARCHIVO'));
      cabeza.insertBefore(banda, cabeza.querySelector('.si-abrir'));
    }
    const cajon = document.getElementById('siCajon');
    if (cajon) {
      fila = document.createElement('div');
      fila.className = 'si-cajon-fila si-pixel';
      fila.innerHTML = '<small>PÍXEL FINO</small><div class="si-filtros"></div>';
      fila.lastChild.append(tecla('lamina', 'hw si-chip', 'LÁMINA'), selectorTinta('tintaTexto', 'hw si-chip', 'TEXTO'), selectorTinta('tintaFirma', 'hw si-chip', 'FIRMA'));
      cajon.insertBefore(fila, cajon.querySelector(':scope > .grano'));
    }
    const tira = document.querySelector('#camDeck .deck-groups') || document.querySelector('#camDeck .deck-looks');
    if (tira) {
      aparato = document.createElement('div');
      aparato.className = 'deck-variants reaccion-teclas pixel-teclas'; aparato.setAttribute('role', 'group'); aparato.setAttribute('aria-label', 'Lámina de PÍXEL FINO');
      aparato.append(tecla('firma', 'hw hw-keycap', 'FIRMA: NO', true), tecla('gif', 'hw hw-keycap', 'GIF'), tecla('lamina', 'hw hw-keycap', 'LÁMINA'), tecla('archivo', 'hw hw-keycap', 'ARCHIVO'),
        selectorTinta('tintaTexto', 'hw hw-keycap', 'TEXTO'), selectorTinta('tintaFirma', 'hw hw-keycap', 'FIRMA'));
      tira.before(aparato);
    }
    const area = document.getElementById('editArea');
    if (area) {
      sobreEdit = document.createElement('div');
      sobreEdit.className = 'si-rapidas pixel-edit'; sobreEdit.setAttribute('role', 'group'); sobreEdit.setAttribute('aria-label', 'Lámina de PÍXEL FINO');
      Object.assign(sobreEdit.style, { position: 'absolute', top: '8px', right: '8px', zIndex: 5, display: 'flex', gap: '6px' });
      // (la muestra de la firma, junto a FIRMA; la del texto, «Aa», junto a LÁMINA)
      sobreEdit.append(tecla('firma', 'hw si-chip', 'FIRMA'), selectorTinta('tintaFirma', 'hw si-chip', ''), tecla('gif', 'hw si-chip', 'GIF'), tecla('lamina', 'hw si-chip', 'LÁMINA'), selectorTinta('tintaTexto', 'hw si-chip', 'Aa'));
      if (getComputedStyle(area).position === 'static') area.style.position = 'relative';
      area.appendChild(sobreEdit);
    }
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
    state: () => ({
      gl: !!gl, failed, lost, ...stats, ms: +stats.ms.toFixed(2), msGl: +stats.msGl.toFixed(2), msPal: +stats.msPal.toFixed(2),
      K: PAL.K, paleta: Array.from({ length: PAL.K }, (_, j) => [PAL.rgb[j * 3], PAL.rgb[j * 3 + 1], PAL.rgb[j * 3 + 2]]), cambiosPaleta: PAL.cambios, congelada: PAL.frozen,
      lamina: { on: L.on, gif: L.gif, modo: L.modo, grupos: L.grupos.length, rects: MASK.rects, gotas: MASK.gotas, texto: textoDe(), codigo: codigoDe() },
      gif: { on: GIF.on, cuadros: GIF.cuadros, armando: GIF.armando, ultimo: GIF.ultimo ? { ...GIF.ultimo, blob: undefined } : null },
    }),
    // Para las pruebas: la lámina a mano, un trazo, y el último GIF.
    _lamina(patch) { if (patch) { Object.assign(L, patch); guarda(); pinta(); } return { ...L }; },
    _trazo(tipo, puntos) { L.grupos.push({ tipo, trazos: [puntos.slice()], dx: 0, dy: 0, semilla: 7 }); guarda(); },
    _borraTrazos() { L.grupos = []; guarda(); },
    _ultimoGif: () => GIF.ultimo && GIF.ultimo.blob,
    _gif: { empieza: gifEmpieza, termina: gifTermina },
    _glifo: glifo, _anchoTexto: anchoTexto,
  };
})();
