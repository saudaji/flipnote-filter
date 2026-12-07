'use strict';
// FLIP · LETRAS: las cinco familias de la capa TEXTO de ESTUDIO, y cómo se compone un bloque de texto.
//
// Cada familia es UN RENGLÓN de FAMILIAS: cambiar la tipografía de una es tocar su renglón y nada más.
//   · de puntos (puntos: 'pixel' | 'video'): un mapa de puntos propio, pintado a pixel exacto (cada punto es
//     un cuadro entero de la foto de salida, sin suavizado);
//   · web (css, peso, estira, ...): una tipografía de licencia abierta que viaja con la app (brand/fuentes/:
//     SERIF = Fraunces, LECTURA = Archivo, BOOM = Fredoka); se carga con document.fonts.load antes de componer.
// PÍXEL es la letra de CONSOLA · PÍXEL FINO (docs/pixelart.js): el mismo dibujo, punto por punto (la prueba
// de pixelart compara cada glifo). VIDEO es un dibujo propio: la letra de un generador de caracteres de video,
// monoespaciada, de puntos estirados medio punto a la derecha (así se engruesa sin cerrar los huecos) y con su
// sombra dura.
//
// El bloque: params de la capa TEXTO { t, f, c, al, lh, ls, may, tr } (ver estudio-tacto.js) y fs, el cuerpo
// en puntos del lienzo. medir() da su caja; pintar() lo dibuja centrado en (cx, cy) y girado r.
const flipLetras = (() => {
  // ── Las familias: un renglón cada una ──────────────────────────────────────
  //   escala   el tamaño relativo (para que las cinco se vean del mismo cuerpo con el mismo mando)
  //   linea    el paso de un renglón al siguiente, en cuerpos (web) · asc/desc: lo que sube y baja la letra
  //   redondeo un filo redondo del mismo color que engorda la letra y le redondea las esquinas (en cuerpos)
  //   nominal  se dibuja a ese cuerpo y se escala (una letra con tamaño óptico toma siempre el mismo: el de cartel)
  //   provisional  la tipografía puede cambiar por otra
  const FAMILIAS = [
    { id: 'pixel', nombre: 'PÍXEL', puntos: 'pixel', escala: 1 },
    { id: 'video', nombre: 'VIDEO', puntos: 'video', escala: 1, sombra: true },
    { id: 'serif', nombre: 'SERIF', css: "Fraunces, Georgia, 'Times New Roman', serif", peso: 900, nominal: 144, escala: 1, linea: 1.1, asc: 0.9, desc: 0.24 },
    { id: 'lectura', nombre: 'LECTURA', css: 'Archivo, system-ui, sans-serif', peso: 500, escala: 1, linea: 1.18, asc: 0.9, desc: 0.24 },
    { id: 'boom', nombre: 'BOOM', css: 'Fredoka, system-ui, sans-serif', peso: 700, escala: 1.04, linea: 1.08, asc: 0.92, desc: 0.24 },
  ];
  const POR_ID = Object.fromEntries(FAMILIAS.map(f => [f.id, f]));
  const familia = id => POR_ID[id] || null;
  const HEX = /^#[0-9a-f]{6}$/i;

  // ── PÍXEL: el dibujo de docs/pixelart.js (5 puntos de alto en mayúscula) ────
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
  Object.assign(G, {
    "•": '...|.##|.##|...|...',
    "–": '....|....|####|....|....',
    "º": '.##.|#..#|.##.|....|####',
    "ª": '.##.|...#|.###|....|####',
    "«": '....|.#.#|#.#.|.#.#|....',
    "»": '....|#.#.|.#.#|#.#.|....',
    "’": '.#|#.|..|..|..',
    "“": '.#.#|#.#.|#.#.|....|....',
    "”": '.#.#|.#.#|#.#.|....|....',
    "…": '.....|.....|.....|.....|#.#.#',
    "×": '.....|#...#|.#.#.|..#..|.#.#.|#...#',
    "€": '..##|.##.|###.|.#..|..##',
  });
  const ACENTO = { 'á': ['a', '..#.'], 'é': ['e', '..#.'], 'ó': ['o', '..#.'], 'ú': ['u', '..#.'], 'ü': ['u', '#..#'], 'ñ': ['n', '.##.'] };
  for (const [ch, [base, row]] of Object.entries(ACENTO)) { const r = G[base].split('|'); r[0] = row; G[ch] = r.join('|'); }
  G['í'] = '.#|..|#.|#.|#.';
  const ACENTO_M = { 'Á': ['A', '..#.'], 'É': ['E', '..#.'], 'Í': ['I', '.#.'], 'Ó': ['O', '..#.'], 'Ú': ['U', '..#.'], 'Ü': ['U', '#..#'], 'Ñ': ['N', '.##.'] };
  const PX = {};
  function glifoPixel(ch) {
    if (PX[ch]) return PX[ch];
    let src = G[ch], arriba = null;
    if (!src && ACENTO_M[ch]) { src = G[ACENTO_M[ch][0]]; arriba = ACENTO_M[ch][1]; }
    if (!src) return null;
    const filas = src.split('|'), w = filas[0].length, px = [];
    filas.forEach((f, y) => { for (let x = 0; x < f.length; x++) if (f[x] === '#') px.push(x, y); });
    if (arriba) for (let x = 0; x < arriba.length; x++) if (arriba[x] === '#') px.push(x, -1);
    return (PX[ch] = { w, px });
  }

  // ── VIDEO: dibujo propio de esta casa, 5 × 7 puntos en mayúscula ────────────
  // Filas 0–6: mayúscula (la minúscula de la 2 a la 6, con astas desde la 0), 7–8: descendente. Los acentos de
  // las mayúsculas, en las filas −3 y −2; los de las minúsculas, en la −1 y la 0. Al pintarse, cada punto se
  // estira medio punto a la derecha (1,5 de ancho, como en los generadores de caracteres de televisión): el
  // trazo engruesa y un hueco de un punto queda abierto. Unidad = medio punto de ancho; una fila = 2 unidades.
  const V = {
    A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.',
    C: '.###.|#...#|#....|#....|#....|#...#|.###.', D: '###..|#..#.|#...#|#...#|#...#|#..#.|###..',
    E: '#####|#....|#....|####.|#....|#....|#####', F: '#####|#....|#....|####.|#....|#....|#....',
    G: '.###.|#...#|#....|#.###|#...#|#...#|.###.', H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
    I: '.###.|..#..|..#..|..#..|..#..|..#..|.###.', J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
    K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
    M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#...#|#...#|##..#|#.#.#|#..##|#...#|#...#',
    O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '####.|#...#|#...#|####.|#....|#....|#....',
    Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#', R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
    S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
    U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.', V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
    W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#', X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
    Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
    a: '.....|.....|.###.|....#|.####|#...#|.####', b: '#....|#....|#.##.|##..#|#...#|#...#|####.',
    c: '.....|.....|.###.|#....|#....|#...#|.###.', d: '....#|....#|.##.#|#..##|#...#|#...#|.####',
    e: '.....|.....|.###.|#...#|#####|#....|.###.', f: '..##.|.#..#|.#...|###..|.#...|.#...|.#...',
    g: '.....|.....|.####|#...#|#...#|#...#|.####|....#|.###.', h: '#....|#....|#.##.|##..#|#...#|#...#|#...#',
    i: '..#..|.....|.##..|..#..|..#..|..#..|.###.', j: '...#.|.....|..##.|...#.|...#.|...#.|...#.|#..#.|.##..',
    k: '#....|#....|#..#.|#.#..|##...|#.#..|#..#.', l: '.##..|..#..|..#..|..#..|..#..|..#..|.###.',
    m: '.....|.....|##.#.|#.#.#|#.#.#|#.#.#|#.#.#', n: '.....|.....|#.##.|##..#|#...#|#...#|#...#',
    o: '.....|.....|.###.|#...#|#...#|#...#|.###.', p: '.....|.....|####.|#...#|#...#|#...#|####.|#....|#....',
    q: '.....|.....|.####|#...#|#...#|#...#|.####|....#|....#', r: '.....|.....|#.##.|##..#|#....|#....|#....',
    s: '.....|.....|.####|#....|.###.|....#|####.', t: '.#...|.#...|####.|.#...|.#...|.#..#|..##.',
    u: '.....|.....|#...#|#...#|#...#|#..##|.##.#', v: '.....|.....|#...#|#...#|#...#|.#.#.|..#..',
    w: '.....|.....|#...#|#...#|#.#.#|#.#.#|.#.#.', x: '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#',
    y: '.....|.....|#...#|#...#|#...#|#...#|.####|....#|.###.', z: '.....|.....|#####|...#.|..#..|.#...|#####',
    0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', 1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
    2: '.###.|#...#|....#|...#.|..#..|.#...|#####', 3: '####.|....#|....#|.###.|....#|....#|####.',
    4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.', 5: '#####|#....|####.|....#|....#|#...#|.###.',
    6: '..##.|.#...|#....|####.|#...#|#...#|.###.', 7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
    8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.', 9: '.###.|#...#|#...#|.####|....#|...#.|.##..',
    ' ': '.....|.....|.....|.....|.....|.....|.....', '.': '.....|.....|.....|.....|.....|.##..|.##..',
    ',': '.....|.....|.....|.....|.....|.##..|.##..|..#..|.#...', ':': '.....|.##..|.##..|.....|.##..|.##..|.....',
    ';': '.....|.##..|.##..|.....|.##..|.##..|..#..|.#...', '!': '..#..|..#..|..#..|..#..|..#..|.....|..#..',
    '¡': '..#..|.....|..#..|..#..|..#..|..#..|..#..', '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
    '¿': '..#..|.....|..#..|.#...|#....|#...#|.###.', "'": '..#..|..#..|.#...|.....|.....|.....|.....',
    '"': '.#.#.|.#.#.|.....|.....|.....|.....|.....', '-': '.....|.....|.....|.###.|.....|.....|.....',
    '—': '.....|.....|.....|#####|.....|.....|.....', '_': '.....|.....|.....|.....|.....|.....|.....|#####',
    '(': '...#.|..#..|.#...|.#...|.#...|..#..|...#.', ')': '.#...|..#..|...#.|...#.|...#.|..#..|.#...',
    '[': '.###.|.#...|.#...|.#...|.#...|.#...|.###.', ']': '.###.|...#.|...#.|...#.|...#.|...#.|.###.',
    '/': '....#|....#|...#.|..#..|.#...|#....|#....', '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
    '=': '.....|.....|#####|.....|#####|.....|.....', '*': '.....|#.#.#|.###.|#####|.###.|#.#.#|.....',
    '#': '.#.#.|.#.#.|#####|.#.#.|#####|.#.#.|.#.#.', '&': '.##..|#..#.|#.#..|.#...|#.#.#|#..#.|.##.#',
    '%': '##...|##..#|...#.|..#..|.#...|#..##|...##', '$': '..#..|.####|#.#..|.###.|..#.#|####.|..#..',
    '@': '.###.|#...#|#.###|#.#.#|#.###|#....|.####', '<': '...#.|..#..|.#...|#....|.#...|..#..|...#.',
    '>': '.#...|..#..|...#.|....#|...#.|..#..|.#...', '°': '.##..|#..#.|.##..|.....|.....|.....|.....',
    '·': '.....|.....|.....|.##..|.##..|.....|.....', '|': '..#..|..#..|..#..|..#..|..#..|..#..|..#..',
    '▶': '#....|##...|###..|####.|###..|##...|#....', '◀': '....#|...##|..###|.####|..###|...##|....#',
    '●': '.....|.###.|#####|#####|#####|.###.|.....', '■': '.....|#####|#####|#####|#####|#####|.....',
  };
  Object.assign(V, {
    "•": '.....|.....|.###.|.###.|.###.|.....|.....',
    "–": '.....|.....|.....|####.|.....|.....|.....',
    "º": '.###.|#...#|#...#|.###.|.....|#####|.....',
    "ª": '.###.|....#|.####|#...#|.####|.....|#####',
    "«": '.....|.....|..#.#|.#.#.|..#.#|.....|.....',
    "»": '.....|.....|#.#..|.#.#.|#.#..|.....|.....',
    "’": '..#..|..#..|.#...|.....|.....|.....|.....',
    "“": '..#.#|.#.#.|.#.#.|.....|.....|.....|.....',
    "”": '.#.#.|.#.#.|#.#..|.....|.....|.....|.....',
    "…": '.....|.....|.....|.....|.....|.....|#.#.#',
    "×": '.....|#...#|.#.#.|..#..|.#.#.|#...#|.....',
    "€": '..###|.#...|####.|.#...|####.|.#...|..###',
  });
  // los acentos: [arriba, abajo] (dos filas); en mayúscula van en −3 y −2, en minúscula en −1 y 0
  const AGUDO = ['...#.', '..#..'], DIERESIS = ['.....', '.#.#.'], TILDE = ['.##.#', '#..#.'];
  const VACENTO = { 'Á': ['A', AGUDO], 'É': ['E', AGUDO], 'Í': ['I', AGUDO], 'Ó': ['O', AGUDO], 'Ú': ['U', AGUDO], 'Ü': ['U', DIERESIS], 'Ñ': ['N', TILDE],
    'á': ['a', AGUDO], 'é': ['e', AGUDO], 'í': ['i', AGUDO], 'ó': ['o', AGUDO], 'ú': ['u', AGUDO], 'ü': ['u', DIERESIS], 'ñ': ['n', TILDE] };
  const VID = {};
  function glifoVideo(ch) {
    if (VID[ch]) return VID[ch];
    let src = V[ch], acento = null, fila0 = 0;
    if (!src && VACENTO[ch]) { const [b, a] = VACENTO[ch]; src = V[b]; acento = a; fila0 = b === b.toUpperCase() ? -3 : -1; }
    if (!src) return null;
    const filas = src.split('|'), puntos = [];
    filas.forEach((f, y) => { for (let x = 0; x < f.length; x++) if (f[x] === '#') puntos.push(x, y); });
    if (acento) {
      // (la i pierde su punto: el acento va en su lugar)
      for (let k = puntos.length - 2; k >= 0; k -= 2) if (puntos[k + 1] === 0 && src === V.i) puntos.splice(k, 2);
      acento.forEach((f, dy) => { for (let x = 0; x < f.length; x++) if (f[x] === '#') puntos.push(x, fila0 + dy); });
    }
    // cada punto: 3 unidades de ancho (el punto y medio más) y 2 de alto
    const set = new Set(), px = [];
    for (let k = 0; k < puntos.length; k += 2) {
      const x = puntos[k], y = puntos[k + 1];
      for (let ux = 2 * x; ux <= 2 * x + 2; ux++) for (let uy = 2 * y; uy <= 2 * y + 1; uy++) { const key = ux + ',' + uy; if (!set.has(key)) { set.add(key); px.push(ux, uy); } }
    }
    return (VID[ch] = { w: 11, px });
  }
  // Medidas de las dos letras de puntos, en sus unidades: alto de mayúscula, lo de arriba (acentos) y lo de
  // abajo (descendentes), el paso entre renglones, el aire entre letras y el tamaño de un punto.
  const METRICA = {
    pixel: { glifo: glifoPixel, cap: 5, top: -1, bottom: 6, paso: 8, aire: 1, punto: 1 },
    video: { glifo: glifoVideo, cap: 14, top: -6, bottom: 18, paso: 22, aire: 2, punto: 2 },
  };

  // ── Lo común ────────────────────────────────────────────────────────────────
  const num = (v, lo, hi, fb) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
  const ALINEA = ['izq', 'centro', 'der'], TRATA = ['liso', 'contorno', 'placa'];
  const MAX_RENGLONES = 12, MAX_LARGO = 60;
  // Los params de un bloque, con lo que falte de fábrica (lo viejo, sin f, no pasa por aquí).
  function normaliza(p) {
    const o = p || {};
    return {
      t: String(o.t || '').split('\n').slice(0, MAX_RENGLONES).map(l => l.slice(0, MAX_LARGO)).join('\n'),
      f: POR_ID[o.f] ? o.f : 'lectura',
      c: HEX.test(o.c) ? o.c.toLowerCase() : '#ffffff',
      al: ALINEA.includes(o.al) ? o.al : 'centro',
      lh: num(o.lh, 0.6, 2.4, 1),
      ls: num(o.ls, -0.1, 0.8, 0),
      may: !!o.may,
      tr: TRATA.includes(o.tr) ? o.tr : 'liso',
    };
  }
  const texto = p => { const t = String(p.t || '').normalize('NFC'); return p.may ? t.toLocaleUpperCase('es-MX') : t; };
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const luz = hex => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const claro = hex => luz(hex) > 0.6;                      // (la placa: la letra del tono contrario, como antes)
  const filo = hex => (luz(hex) < 0.25 ? '#ffffff' : '#111111');   // contorno y sombra: negro, salvo tinta muy oscura

  // ── Letra de puntos: el bloque entero en un lienzo a una unidad por cuadro ────────
  const cache = new Map();
  function bloquePuntos(fam, p, fs) {
    const M = METRICA[fam.puntos];
    const q = Math.max(1, Math.round(fs * 0.7 * (fam.escala || 1) / M.cap));
    const key = [fam.id, q, Math.round(fs * 100), p.t, p.c, p.al, p.lh, p.ls, p.may, p.tr].join('|');
    const hit = cache.get(key);
    if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
    const lines = texto(p).split('\n');
    const extra = Math.round(p.ls * fs / q), paso = Math.max(M.cap + M.punto, Math.round(M.paso * p.lh));
    const filas = lines.map(l => {
      const gs = []; let x = 0;
      for (const ch of l) { const g = M.glifo(ch); gs.push([g, x]); x += g.w + M.aire + extra; }
      return { gs, w: gs.length ? Math.max(0, x - M.aire - extra) : 0 };
    });
    const ancho = Math.max(M.punto, ...filas.map(f => f.w));
    const sombra = fam.sombra && p.tr !== 'placa' ? M.punto : 0, o = M.punto;
    const pad = p.tr === 'placa' ? Math.max(2 * M.punto, Math.round(0.4 * fs / q)) : p.tr === 'contorno' ? o + M.punto : M.punto;
    const W = ancho + 2 * pad + sombra, H = (M.bottom - M.top) + (lines.length - 1) * paso + 2 * pad + sombra;
    // la máscara de la letra (1 = tinta), en unidades
    const mask = new Uint8Array(W * H);
    filas.forEach((f, i) => {
      const x0 = pad + (p.al === 'izq' ? 0 : p.al === 'der' ? ancho - f.w : Math.floor((ancho - f.w) / 2)), y0 = pad - M.top + i * paso;
      for (const [g, gx] of f.gs) for (let k = 0; k < g.px.length; k += 2) {
        const X = x0 + gx + g.px[k], Y = y0 + g.px[k + 1];
        if (X >= 0 && Y >= 0 && X < W && Y < H) mask[Y * W + X] = 1;
      }
    });
    const tinta = p.tr === 'placa' ? (claro(p.c) ? '#141414' : '#ffffff') : p.c, oscuro = filo(p.c);
    const img = new ImageData(W, H), d = img.data;
    const pon = (i, hex) => { const [r, g, b] = rgb(hex); d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; };
    if (p.tr === 'placa') for (let i = 0; i < W * H; i++) pon(i, p.c);
    if (p.tr === 'contorno') {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (mask[y * W + x]) continue;
        let on = false;
        for (let dy = -o; dy <= o && !on; dy++) for (let dx = -o; dx <= o && !on; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && mask[Y * W + X]) on = true; }
        if (on) pon(y * W + x, oscuro);
      }
    }
    if (sombra) for (let y = H - 1; y >= sombra; y--) for (let x = W - 1; x >= sombra; x--) if (mask[(y - sombra) * W + x - sombra] && !mask[y * W + x]) pon(y * W + x, oscuro);
    for (let i = 0; i < W * H; i++) if (mask[i]) pon(i, tinta);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d').putImageData(img, 0, 0);
    const out = { canvas: c, q, w: W * q, h: H * q };
    cache.set(key, out);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    return out;
  }

  // ── Letra web ───────────────────────────────────────────────────────────────
  let medidor = null;
  function fuente(ctx, fam, px) {
    ctx.font = `${fam.peso || 400} ${px}px ${fam.css}`;
    if ('fontStretch' in ctx) ctx.fontStretch = fam.estira || 'normal';
  }
  function anchoLinea(ctx, l, px, ls) {
    if (!ls) return ctx.measureText(l).width;
    let w = 0, n = 0;
    for (const ch of l) { w += ctx.measureText(ch).width; n++; }
    return w + ls * px * Math.max(0, n - 1);
  }
  // (todo en puntos del lienzo; la letra se mide y se dibuja a su cuerpo nominal, si lo tiene, y se escala k)
  function layoutWeb(fam, p, fs, ctx) {
    const px = fs * (fam.escala || 1), lines = texto(p).split('\n'), nom = fam.nominal || px, k = px / nom;
    if (!ctx) { if (!medidor) medidor = document.createElement('canvas').getContext('2d'); ctx = medidor; }
    fuente(ctx, fam, nom);
    const ws = lines.map(l => anchoLinea(ctx, l, nom, p.ls) * k);
    const red = (fam.redondeo || 0) * px, borde = p.tr === 'contorno' ? px * 0.16 : 0;
    const pad = p.tr === 'placa' ? fs * 0.4 : fs * 0.14 + red / 2 + borde / 2;
    const adv = px * (fam.linea || 1.2) * p.lh, asc = px * (fam.asc || 0.9), desc = px * (fam.desc || 0.24);
    const ancho = Math.max(px * 0.3, ...ws);
    return { px, nom, k, lines, ws, ancho, pad, adv, asc, desc, red, borde, w: ancho + pad * 2, h: asc + desc + (lines.length - 1) * adv + pad * 2 };
  }
  function pintarWeb(ctx, fam, p, fs, cx, cy, r) {
    const L = layoutWeb(fam, p, fs, ctx);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(r || 0);
    const x0 = -L.w / 2, y0 = -L.h / 2;
    if (p.tr === 'placa') { ctx.fillStyle = p.c; redondo(ctx, x0, y0, L.w, L.h, fs * 0.3); ctx.fill(); }
    ctx.scale(L.k, L.k);
    fuente(ctx, fam, L.nom);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    const tinta = p.tr === 'placa' ? (claro(p.c) ? '#141414' : '#ffffff') : p.c;
    const linea = (l, i, fn) => {
      const w = L.ws[i], x = x0 + L.pad + (p.al === 'izq' ? 0 : p.al === 'der' ? L.ancho - w : (L.ancho - w) / 2), y = y0 + L.pad + L.asc + i * L.adv;
      if (!p.ls) { fn(l, x / L.k, y / L.k); return; }
      let xx = x / L.k;
      for (const ch of l) { fn(ch, xx, y / L.k); xx += ctx.measureText(ch).width + p.ls * L.nom; }
    };
    if (p.tr === 'contorno') {
      ctx.strokeStyle = filo(p.c); ctx.lineWidth = (L.borde * 2 + L.red) / L.k;
      L.lines.forEach((l, i) => linea(l, i, (s, x, y) => ctx.strokeText(s, x, y)));
    }
    if (L.red) { ctx.strokeStyle = tinta; ctx.lineWidth = L.red / L.k; L.lines.forEach((l, i) => linea(l, i, (s, x, y) => ctx.strokeText(s, x, y))); }
    ctx.fillStyle = tinta;
    L.lines.forEach((l, i) => linea(l, i, (s, x, y) => ctx.fillText(s, x, y)));
    ctx.restore();
  }
  function redondo(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // Coordenadas locales en cuerpos. La vista, la selección y la toma usan el mismo recorrido.
  const ejes = { lectura: { wght:[100,500,900], wdth:[62,100,125] }, serif: { wght:[100,900,900], opsz:[9,144,144] }, boom: { wght:[300,700,700] } };
  const archivos = { lectura:'archivo', serif:'fraunces', boom:'fredoka' };
  const variantes = new Map();
  function variante(p, fam) {
    if (!p.ejes || !ejes[fam.id]) return null;
    const valores = Object.entries(ejes[fam.id]).map(([k,[lo,base,hi]]) => [k, Math.round(num(p.ejes[k],lo,hi,base))]);
    const id = 'FlipCartel_' + fam.id + '_' + valores.map(v => v[1]).join('_');
    if (!variantes.has(id)) {
      const face = new FontFace(id, 'url(brand/fuentes/' + archivos[fam.id] + '.woff2)', { variationSettings: valores.map(([k,v]) => '"' + k + '" ' + v).join(', ') });
      document.fonts.add(face);
      if(variantes.size>=48){const previo=variantes.keys().next().value;document.fonts.delete(variantes.get(previo).face);variantes.delete(previo);}
      variantes.set(id, {id, face, lista:face.load().catch(() => null)});
    }
    return variantes.get(id);
  }
  function recorrido(p, largo) {
    if (Array.isArray(p.camino) && p.camino.length > 1) {
      const pt = p.camino, dist = [0];
      for (let i=1;i<pt.length;i++) dist.push(dist[i-1]+Math.hypot(pt[i][0]-pt[i-1][0],pt[i][1]-pt[i-1][1]));
      return u => {
        const d = Math.max(0, Math.min(1,u))*dist.at(-1);
        let i=1;
        while (i<pt.length-1 && dist[i]<d) i++;
        const a=pt[i-1], b=pt[i], t=(d-dist[i-1])/(dist[i]-dist[i-1] || 1);
        return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,Math.atan2(b[1]-a[1],b[0]-a[0])];
      };
    }
    const ang=num(p.curva,-360,360,0)*Math.PI/180;
    if (Math.abs(ang)<0.001) return u => [(u-.5)*largo,0,0];
    const r=Math.sign(ang)*Math.max(Math.abs(largo/ang),1.45*Math.abs(ang)/(2*Math.PI)), mid=(1+Math.cos(ang/2))/2;
    return u => { const a=(u-.5)*ang; return [r*Math.sin(a),r*(mid-Math.cos(a)),a]; };
  }
  const geometria = new Map();
  document.fonts?.addEventListener('loadingdone', () => geometria.clear());
  function componer(raw) {
    const p=normaliza(raw), fam=familia(p.f), face=variante(raw,fam);
    const key=JSON.stringify([p,raw.curva,raw.camino,raw.semilla,raw.ancho,raw.alto,raw.inclina,face?.id]);
    if (geometria.has(key)) return geometria.get(key);
    if (!medidor) medidor=document.createElement('canvas').getContext('2d');
    const font=face ? '100px '+face.id : (fam.peso || 400)+' 100px '+(fam.css || 'sans-serif');
    const fontLectura = '500 100px '+familia('lectura').css;
    const M=METRICA[fam.puntos], escala=M ? .7/M.cap : 1;
    const filas=texto(p).split('\n').map(linea => Array.from(linea,ch => {
      const puntos=M?.glifo(ch);
      medidor.font=M && !puntos ? fontLectura : font;
      return {ch,w:puntos ? puntos.w*escala : medidor.measureText(ch).width/100};
    }));
    const espacio=p.ls+(M ? M.aire*escala : 0);
    const anchos=filas.map(f => Math.max(.1,f.reduce((n,c)=>n+c.w+espacio,0)-espacio));
    const largo=Math.max(...anchos), camino=recorrido(raw,largo);
    const glyphs=[], sx=num(raw.ancho,.45,2,1), sy=num(raw.alto,.45,2,1), skew=num(raw.inclina,-.65,.65,0);
    let semilla=raw.semilla|0, ex=.1, ey=.1;
    const azar=() => {semilla=(Math.imul(semilla,1664525)+1013904223)|0; return (semilla>>>0)/4294967296;};
    filas.forEach((fila,j)=>{
      let x=p.al==='izq'?0:p.al==='der'?largo-anchos[j]:(largo-anchos[j])/2;
      for (const {ch,w} of fila) {
        const [px,py,a]=camino((x+w/2)/largo), dy=(j-(filas.length-1)/2)*1.18*p.lh;
        const r=a+(raw.semilla?(azar()-.5)*.45:0), z=raw.semilla ? .75+.46*azar():1;
        const gx=px-Math.sin(a)*dy, gy=py+Math.cos(a)*dy;
        const tile=Math.floor(azar()*5);
        glyphs.push({ch,w,x:gx,y:gy,r,z,tile});
        const hw=(w/2+.09)*z, hh=.67*z;
        const dx=Math.abs(Math.cos(r))*hw+Math.abs(Math.sin(r))*hh, dyBox=Math.abs(Math.sin(r))*hw+Math.abs(Math.cos(r))*hh;
        ex=Math.max(ex,(Math.abs(gx+skew*gy)+dx+Math.abs(skew)*dyBox)*sx); ey=Math.max(ey,(Math.abs(gy)+dyBox)*sy);
        x+=w+espacio;
      }
    });
    const out={glyphs,sx,sy,skew,font,fontLectura,M,escala,w:2*ex,h:2*ey,camino};
    if (geometria.size>=64) geometria.delete(geometria.keys().next().value);
    geometria.set(key,out); return out;
  }
  function trazarGlifo(ctx,g,L,color,borde) {
    ctx.fillStyle=ctx.strokeStyle=color;
    if (borde) ctx.lineWidth=borde;
    const gl=L.M?.glifo(g.ch);
    if (gl) {
      const u=L.escala;
      ctx.beginPath();
      for(let i=0;i<gl.px.length;i+=2) ctx.rect(-g.w/2+gl.px[i]*u,(gl.px[i+1]-L.M.cap/2)*u,u+.001,u+.001);
      if(borde) ctx.stroke(); else ctx.fill();
    } else {
      ctx.scale(.01,.01); ctx.font=L.M ? L.fontLectura : L.font; ctx.textAlign='center'; ctx.textBaseline='alphabetic';
      if (borde) {ctx.lineWidth=borde*100; ctx.strokeText(g.ch,0,35);} else ctx.fillText(g.ch,0,35);
      ctx.scale(100,100);
    }
  }
  const papeles=['#fff0bf','#ef8ca7','#d6532e','#bbd799','#282731'];
  let mascara;
  function pintarCartel(ctx,p,fs,cx,cy,r,material) {
    const L=componer(p), grosor=num(p.grosor,0,.22,.06), borde=HEX.test(p.borde)?p.borde:'#151526';
    function inicio(c) {c.save(); c.translate(cx,cy); c.rotate(r||0); c.scale(fs*L.sx,fs*L.sy); c.transform(1,0,L.skew,1,0,0); c.lineJoin='round';}
    const degradado=p.relleno==='degradado';
    const compuesto=degradado || (material && ['textura','foto','camara'].includes(p.relleno));
    let tinta=HEX.test(p.c)?p.c:'#ffffff';
    inicio(ctx);
    let m;
    if(compuesto) {
      mascara=mascara||document.createElement('canvas');
      if(mascara.width!==ctx.canvas.width || mascara.height!==ctx.canvas.height){mascara.width=ctx.canvas.width;mascara.height=ctx.canvas.height;}
      m=mascara.getContext('2d'); m.clearRect(0,0,mascara.width,mascara.height); inicio(m);
    }
    for(const g of L.glyphs) {
      if(!g.ch.trim()) continue;
      const coloca=c=>{c.save();c.translate(g.x,g.y);c.rotate(g.r);c.scale(g.z,g.z);};
      coloca(ctx);
      if(p.semilla || p.tr==='placa') {ctx.fillStyle=p.semilla?papeles[g.tile]:tinta;ctx.fillRect(-g.w/2-.04,-.54,g.w+.08,1.05);}
      if(p.sombra || p.calca) {ctx.save();ctx.translate(.08,.1);trazarGlifo(ctx,g,L,'#24202a',p.calca ? .16 : .075);trazarGlifo(ctx,g,L,'#24202a',0);ctx.restore();}
      if(p.calca || p.doble) trazarGlifo(ctx,g,L,'#fff9e9',(p.linea||p.doble||p.tr==='contorno'?grosor*2:0)+.16);
      if(p.linea || p.doble || p.tr==='contorno') trazarGlifo(ctx,g,L,borde,2*grosor);
      const col=p.semilla && p.relleno!=='degradado'?(g.tile===4?'#fff7d9':'#221823'):p.tr==='placa'?(claro(p.c)?'#161616':'#fff'):tinta;
      if(m){coloca(m);trazarGlifo(m,g,L,'#fff',0);m.restore();}
      else trazarGlifo(ctx,g,L,col,0);
      ctx.restore();
    }
    ctx.restore();
    if(m){
      m.restore();m.save();m.globalCompositeOperation='source-in';
      if(degradado){
        m.translate(cx,cy);m.rotate(r||0);
        const w=L.w*fs,h=L.h*fs;
        const grad=m.createLinearGradient(-w/2,-h/2,w/2,h/2);
        grad.addColorStop(0,tinta);grad.addColorStop(1,HEX.test(p.c2)?p.c2:'#fe6949');
        m.fillStyle=grad;m.fillRect(-w/2-fs,-h/2-fs,w+2*fs,h+2*fs);
      }else if(p.relleno==='foto'||p.relleno==='camara'){
        const w=material.videoWidth||material.naturalWidth||material.width,h=material.videoHeight||material.naturalHeight||material.height;
        const box=Math.max(1,L.w*fs),alto=Math.max(1,L.h*fs),k=Math.max(box/w,alto/h);
        m.translate(cx,cy);m.rotate(r||0);m.drawImage(material,-w*k/2,-h*k/2,w*k,h*k);
      } else {
        const pat=m.createPattern(material,'repeat'),k=fs*1.3/material.width;
        pat.setTransform(new DOMMatrix().scale(k));m.fillStyle=pat;m.fillRect(0,0,mascara.width,mascara.height);
      }
      m.restore();ctx.drawImage(mascara,0,0);
    }
  }

  // ── Lo que usa ESTUDIO ──────────────────────────────────────────────────────
  // La caja del bloque (sin girar), en puntos del lienzo. p: params ya normalizados o no.
  function usaCartel(p) {
    if(!p) return false;
    if(p.cartel) return true;
    const puntos=METRICA[p.f];
    return !!puntos && Array.from(texto(p)).some(ch=>ch!=='\n' && !puntos.glifo(ch));
  }
  function medir(p0, fs) {
    if(usaCartel(p0)){const l=componer(p0);return {w:(l.w+.2)*fs,h:(l.h+.2)*fs};}
    const p = normaliza(p0), fam = familia(p.f);
    if (fam.puntos) { const b = bloquePuntos(fam, p, fs); return { w: b.w, h: b.h }; }
    const L = layoutWeb(fam, p, fs);
    return { w: L.w, h: L.h };
  }
  // Pinta el bloque centrado en (cx, cy) y girado r. Las letras de puntos, sin giro, caen en puntos enteros.
  function pintar(ctx, p0, fs, cx, cy, r, material) {
    if(usaCartel(p0)) return pintarCartel(ctx,p0,fs,cx,cy,r,material);
    const p = normaliza(p0), fam = familia(p.f);
    if (!String(p.t).trim()) return;
    if (!fam.puntos) { pintarWeb(ctx, fam, p, fs, cx, cy, r); return; }
    const b = bloquePuntos(fam, p, fs);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (!r || Math.abs(r) < 1e-4) ctx.drawImage(b.canvas, Math.round(cx - b.w / 2), Math.round(cy - b.h / 2), b.w, b.h);
    else { ctx.translate(cx, cy); ctx.rotate(r); ctx.drawImage(b.canvas, -b.w / 2, -b.h / 2, b.w, b.h); }
    ctx.restore();
  }
  // Las tipografías web: cargarlas antes de componer (y al guardar, esperar a que estén).
  const cargas = new Map();
  function cargar(id) {
    const fam = familia(id);
    if (!fam || fam.puntos || !document.fonts || !document.fonts.load) return Promise.resolve(true);
    if (!cargas.has(fam.id)) cargas.set(fam.id, document.fonts.load(`${fam.peso || 400} 40px ${fam.css}`, 'AÁaáÑñ¿¡09').then(l => l.length > 0, () => false));
    return cargas.get(fam.id);
  }
  const lista = id => { const fam = familia(id); return !!(!fam || fam.puntos || !document.fonts || !document.fonts.check || document.fonts.check(`${fam.peso || 400} 40px ${fam.css}`, 'Aa')); };
  async function listas(ids) {
    const want = ids && ids.length ? ids : FAMILIAS.map(f => f.id);
    await Promise.all(want.map(cargar));
    return want.every(lista);
  }
  // La muestra de una familia: su nombre en su letra (para las teclas), en blanco sobre transparente.
  function muestra(id, alto) {
    const fam = familia(id), c = document.createElement('canvas');
    if (!fam) return c;
    const p = normaliza({ t: fam.nombre, f: id, c: '#ffffff' }), fs = alto / 0.75;
    const m = medir(p, fs);
    c.width = Math.ceil(m.w); c.height = Math.ceil(m.h);
    pintar(c.getContext('2d'), p, fs, c.width / 2, c.height / 2, 0);
    return c;
  }

  return {
    componer, ejes, esperarEjes: p => variante(p, familia(p.f))?.lista,
    FAMILIAS, familia, normaliza, medir, pintar, cargar, listas, lista, muestra, ALINEA, TRATA, MAX_RENGLONES, MAX_LARGO,
    // (pruebas) los glifos de las letras de puntos, en unidades, y el tamaño de unidad para un cuerpo
    glifo: (id, ch) => (id === 'video' ? glifoVideo(ch) : glifoPixel(ch)),
    unidad: (id, fs) => { const fam = familia(id); return fam && fam.puntos ? Math.max(1, Math.round(fs * 0.7 * (fam.escala || 1) / METRICA[fam.puntos].cap)) : 0; },
    metrica: id => { const fam = familia(id); return fam && fam.puntos ? Object.assign({}, METRICA[fam.puntos], { glifo: undefined }) : null; },
  };
})();
window.flipLetras = flipLetras;
