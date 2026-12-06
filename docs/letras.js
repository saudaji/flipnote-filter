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
  const ACENTO = { 'á': ['a', '..#.'], 'é': ['e', '..#.'], 'ó': ['o', '..#.'], 'ú': ['u', '..#.'], 'ü': ['u', '#..#'], 'ñ': ['n', '.##.'] };
  for (const [ch, [base, row]] of Object.entries(ACENTO)) { const r = G[base].split('|'); r[0] = row; G[ch] = r.join('|'); }
  G['í'] = '.#|..|#.|#.|#.';
  const ACENTO_M = { 'Á': ['A', '..#.'], 'É': ['E', '..#.'], 'Í': ['I', '.#.'], 'Ó': ['O', '..#.'], 'Ú': ['U', '..#.'], 'Ü': ['U', '#..#'], 'Ñ': ['N', '.##.'] };
  const PX = {};
  function glifoPixel(ch) {
    if (PX[ch]) return PX[ch];
    let src = G[ch], arriba = null;
    if (!src && ACENTO_M[ch]) { src = G[ACENTO_M[ch][0]]; arriba = ACENTO_M[ch][1]; }
    if (!src) {
      const base = ch.normalize ? ch.normalize('NFD').replace(/[̀-ͯ]/g, '') : ch;
      src = G[base] || G[base.toUpperCase()] || G['?'];
    }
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
  // los acentos: [arriba, abajo] (dos filas); en mayúscula van en −3 y −2, en minúscula en −1 y 0
  const AGUDO = ['...#.', '..#..'], DIERESIS = ['.....', '.#.#.'], TILDE = ['.##.#', '#..#.'];
  const VACENTO = { 'Á': ['A', AGUDO], 'É': ['E', AGUDO], 'Í': ['I', AGUDO], 'Ó': ['O', AGUDO], 'Ú': ['U', AGUDO], 'Ü': ['U', DIERESIS], 'Ñ': ['N', TILDE],
    'á': ['a', AGUDO], 'é': ['e', AGUDO], 'í': ['i', AGUDO], 'ó': ['o', AGUDO], 'ú': ['u', AGUDO], 'ü': ['u', DIERESIS], 'ñ': ['n', TILDE] };
  const VID = {};
  function glifoVideo(ch) {
    if (VID[ch]) return VID[ch];
    let src = V[ch], acento = null, fila0 = 0;
    if (!src && VACENTO[ch]) { const [b, a] = VACENTO[ch]; src = V[b]; acento = a; fila0 = b === b.toUpperCase() ? -3 : -1; }
    if (!src) {
      const base = ch.normalize ? ch.normalize('NFD').replace(/[̀-ͯ]/g, '') : ch;
      src = V[base] || V[base.toUpperCase()] || V['?'];
    }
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
  const texto = p => { const t = String(p.t || ''); return p.may ? t.toLocaleUpperCase('es-MX') : t; };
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

  // ── Lo que usa ESTUDIO ──────────────────────────────────────────────────────
  // La caja del bloque (sin girar), en puntos del lienzo. p: params ya normalizados o no.
  function medir(p0, fs) {
    const p = normaliza(p0), fam = familia(p.f);
    if (fam.puntos) { const b = bloquePuntos(fam, p, fs); return { w: b.w, h: b.h }; }
    const L = layoutWeb(fam, p, fs);
    return { w: L.w, h: L.h };
  }
  // Pinta el bloque centrado en (cx, cy) y girado r. Las letras de puntos, sin giro, caen en puntos enteros.
  function pintar(ctx, p0, fs, cx, cy, r) {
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
    FAMILIAS, familia, normaliza, medir, pintar, cargar, listas, lista, muestra, ALINEA, TRATA, MAX_RENGLONES, MAX_LARGO,
    // (pruebas) los glifos de las letras de puntos, en unidades, y el tamaño de unidad para un cuerpo
    glifo: (id, ch) => (id === 'video' ? glifoVideo(ch) : glifoPixel(ch)),
    unidad: (id, fs) => { const fam = familia(id); return fam && fam.puntos ? Math.max(1, Math.round(fs * 0.7 * (fam.escala || 1) / METRICA[fam.puntos].cap)) : 0; },
    metrica: id => { const fam = familia(id); return fam && fam.puntos ? Object.assign({}, METRICA[fam.puntos], { glifo: undefined }) : null; },
  };
})();
window.flipLetras = flipLetras;
