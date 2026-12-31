// FLIP · FILM — emulación fotoquímica con base física.
//
// Una película no es un filtro de color: se EXPONE y se REVELA. Aquí la imagen recorre lo mismo que
// en un rollo y una ampliadora, y de ahí salen juntos el color, el contraste, el grano y el halo:
//
//   escena (RGB lineal) ─► 0 · óptica (film-optica.js): filtro difusor y resplandor del objetivo,
//                              en luz lineal neutra y conservando la energía (en 0, no corre)
//                        ─► A · exposición de cada capa (la luz, vista por la sensibilidad espectral
//                              de la película, bajo la luz de la escena —LUZ—; todo lo espectral se
//                              integra antes, una vez)
//                        ─► B · halación: la luz que rebota en la base vuelve, sobre todo a la capa roja
//                              (en luz lineal y antes de las curvas: solo florecen las luces de verdad;
//                              en color, en anillo: la reflexión total en el soporte de cada formato)
//                        ─► C · revelado: curva característica por capa (suma de tres sub-emulsiones)
//                              y acopladores DIR (cada capa frena a sus vecinas y a su alrededor)
//                        ─► C2 · el baño: el revelador se gasta donde hay mucho que revelar y eso alcanza
//                              a lo de al lado (décimas de milímetro): el contraste local, el relieve
//                        ─► D · grano: estadística de los cristales que forman la imagen (depende de la
//                              densidad y del formato; nadie le pone «cantidad»). Los cristales gruesos
//                              mandan en lo poco expuesto y los finos se suman después; en color, las
//                              capas comparten casi todo su grano y cada una añade sus nubes de tinte
//                        ─► E · copia: la ampliadora centra el negativo y el papel lo vuelve positivo
//                              (una diapositiva se mira a contraluz; el blanco y negro va a su papel,
//                              que se puede virar; un negativo de color también puede ir a una copia
//                              de proyección —SALA—)
//                        ─► F · el papel por dentro: la luz camina bajo los tintes de la copia (en foto)
//
// El mapa CALIBRACION elige el perfil normal de cada película, también en favoritos y looks.
// RETRATO, CÁLIDO, CALLE, ÁMBAR, FINO y CLÁSICO usan las emulsiones medidas de v138.
// Para pruebas, flipFilm.calibracion('fabrica' | 'v138') fuerza un juego en esta página.
// 'normal' restaura el mapa. Las películas sin variante usan siempre su emulsión original.
//
// Este archivo tiene dos mitades: la física (pura, sin navegador: se prueba con Node) y el revelado
// en WebGL 2 con la cámara de FLIP.
(function () {
  'use strict';
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const PRINT_EDGE = 2560;
  const PAPER_WALK = 0.00055;  // radio de la difusión por lado de la imagen
  // FILM 83, encendido en la app y en sus hilos. Apagado en Node (herramientas de calibración) o con
  // globalThis.FLIP_FILM83 = false antes de cargar. Cada llave se puede alternar con el motor ya caliente. Sin persistencia.
  const ON83 = typeof globalThis.FLIP_FILM83 === 'boolean' ? globalThis.FLIP_FILM83 : !(typeof module !== 'undefined' && module.exports);
  const F83 = Object.seal({ entrada: ON83, grano: ON83, escaner: ON83, curvas: ON83, tablas: ON83, hombro: ON83, halo: ON83, foco: ON83, dir: ON83, objetivo: ON83, gama: ON83, matiz: ON83, falda: ON83, lut: ON83, video: ON83, positiva: ON83, horquilla: ON83 });

  // Identidad interna de una tabla que puede terminar de prepararse
  // después de cambiar las llaves. El hilo y la caché usan la misma foto.
  const TABLE_FLAGS = Symbol('tabla');
  // ══ LA FÍSICA ══════════════════════════════════════════════════════════════════════════════════
  const physics = (() => {
    // El espectro visible, cada 5 nm.
    const L0 = 380, STEP = 5, N = 69;                              // 380 … 720 nm
    const LAM = Float64Array.from({ length: N }, (_, i) => L0 + i * STEP);
    const spec = fn => {
      if (!F83.tablas) return Float64Array.from(LAM, fn);
      // La cuadrícula es fija. Recorrerla en el mismo orden evita crear
      // un iterador y una lista de 69 números para cada punto de la copia.
      const a = new Float64Array(N);
      for (let i = 0; i < N; i++) a[i] = fn(LAM[i], i);
      return a;
    };
    // Gaussiana de dos anchos (uno a cada lado del pico).
    const lobe = (x, mu, s1, s2) => { const t = (x - mu) / (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t); };
    const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    // Funciones de igualación de color CIE 1931 (ajuste analítico de Wyman, Sloan y Shirley, 2013).
    const CMF = [
      spec(l => 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2)),
      spec(l => 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1)),
      spec(l => 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8)),
    ];
    const dot = (a, b, c) => { let s = 0; if (c) for (let i = 0; i < N; i++) s += a[i] * b[i] * c[i]; else for (let i = 0; i < N; i++) s += a[i] * b[i]; return s; };
    // Luz de un cuerpo negro (Planck) a T kelvin, con la misma luminancia sea cual sea T: al comparar
    // dos luces solo cuenta su color.
    const planck = T => { const raw = spec(l => { const x = l * 1e-9; return 1e-30 / (Math.pow(x, 5) * (Math.exp(0.014388 / (x * T)) - 1)); }), y = dot(raw, CMF[1]); return raw.map(v => v / y); };
    const XYZ2RGB = [[3.2404542, -1.5371385, -0.4985314], [-0.9692660, 1.8760108, 0.0415560], [0.0556434, -0.2040259, 1.0572252]];
    const mul3 = (m, v) => [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
    const inv3 = m => {
      const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
      const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
      return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
    };
    const mulM = (a, b) => a.map(row => [0, 1, 2].map(j => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
    // Un espectro, visto: RGB lineal de pantalla con el blanco de «white» (un espectro de luz) en (1, 1, 1).
    const viewer = white => {
      const w = mul3(XYZ2RGB, [dot(white, CMF[0]), dot(white, CMF[1]), dot(white, CMF[2])]);
      return light => { const c = mul3(XYZ2RGB, [dot(light, CMF[0]), dot(light, CMF[1]), dot(light, CMF[2])]); return [c[0] / w[0], c[1] / w[1], c[2] / w[2]]; };
    };

    // ── De RGB a espectro ──
    // Una cámara RGB ya perdió el espectro; se reconstruye uno PLAUSIBLE: tres bases suaves que suman
    // uno (el blanco es un espectro plano) y que, vistas, devuelven exactamente el color de partida.
    // Es lineal, así que la exposición de cada capa es una matriz de 3 × 3 (sin tablas por punto).
    const D65 = planck(6504), sB = spec(l => 1 / (1 + Math.exp((l - 492) / 11))), sR = spec(l => 1 / (1 + Math.exp(-(l - 588) / 11)));
    const BASES = [sR, spec((l, i) => 1 - sB[i] - sR[i]), sB];        // rojo, verde, azul
    const see65 = viewer(D65);
    const seen = BASES.map(b => see65(spec((l, i) => b[i] * D65[i])));  // el color de cada base, bajo luz de día
    const TO_BASES = inv3([[seen[0][0], seen[1][0], seen[2][0]], [seen[0][1], seen[1][1], seen[2][1]], [seen[0][2], seen[1][2], seen[2][2]]]);
    const upsample = rgb => { const w = mul3(TO_BASES, rgb); return spec((l, i) => w[0] * BASES[0][i] + w[1] * BASES[1][i] + w[2] * BASES[2][i]); };

    // ── Piezas con las que se describe una emulsión ──
    // Sensibilidad espectral de una capa: log10 S = A − (λ − λ0)² / 2σ², con un σ a cada lado.
    // «lea»: la capa está debajo del filtro amarillo y casi no ve el azul.
    const sens = (l0, sl, sr, A = 0, lea = false) => spec(l => Math.pow(10, A - Math.pow(l - l0, 2) / (2 * Math.pow(l < l0 ? sl : sr, 2)) - (lea ? 2.2 * (1 - smooth(470, 505, l)) : 0)));
    // Densidad espectral de un tinte: su pico y sus absorciones de más (las que la máscara naranja corrige).
    const dye = (lp, w, extra = []) => spec(l => Math.exp(-Math.pow(l - lp, 2) / (2 * w * w)) + extra.reduce((s, [l2, w2, a2]) => s + a2 * Math.exp(-Math.pow(l - l2, 2) / (2 * w2 * w2)), 0));

    // ── Las películas (parámetros de arranque) ──
    // Orden de capas en todo el archivo: [roja, verde, azul] = la que ve el rojo (tinte cian), el verde
    // (magenta) y el azul (amarillo).
    //
    // Hay tres clases de película, y cada una acaba de un modo distinto:
    //   · «negative»: negativo de color con máscara naranja; se copia en papel de color;
    //   · «reversal»: diapositiva; la propia película es el positivo y se mira a contraluz (sin papel:
    //     no hay quien corrija la exposición, así que EXPOSICIÓN aquí sí aclara y oscurece);
    //   · «mono»: negativo de plata, una sola emulsión; se copia en papel de blanco y negro, que se
    //     puede virar, y admite un filtro de color delante del objetivo.
    // Lo «experimental» no son efectos encima: son cosas que se le hacen a una película de verdad, y se
    // calculan igual que se hacen —
    //   · «unmasked» + «cross»: una diapositiva revelada como negativo (proceso cruzado): sin máscara y
    //     con las capas de contraste distinto, las luces y las sombras se tiñen al revés una de otra;
    //   · «silver»: saltarse el blanqueo: la plata se queda con el tinte (más contraste, menos color);
    //   · «shoot»: cargar el rollo al revés: la luz entra por la base naranja y llega primero a la capa roja;
    //   · «swap»: una película cuyas capas forman el tinte de otra (colores cambiados de sitio).
    const NEG_EXTRA = [[[440, 30, 0.14], [540, 35, 0.18]], [[435, 26, 0.22]], []];
    const tintesDe = delta => [dye(665 + delta[0], 48, NEG_EXTRA[0]), dye(542 + delta[1], 30, NEG_EXTRA[1]), dye(442 + delta[2], 34)];
    const NEG_DYES = tintesDe([0, 0, 0]);
    // La máscara naranja: el acoplador de cada capa es de color —absorbe justo donde su tinte absorbe de
    // más— y se gasta al formarse el tinte. Así la absorción de más queda casi constante (el velo
    // naranja) en vez de ensuciar los colores. «MASK» es qué parte de esa absorción alcanza a cancelar.
    const NEG_MASK = NEG_EXTRA.map(extra => dye(0, 1, extra)), MASK = 0.92;
    // Los tintes de una diapositiva: sin máscara que los limpie, cada uno absorbe un poco donde no debe.
    const SLIDE_DYES = [dye(652, 46, [[545, 40, 0.09], [440, 30, 0.05]]), dye(546, 31, [[440, 28, 0.15], [650, 40, 0.03]]), dye(446, 34, [[545, 40, 0.03]])];
    const SUB = { share: [0.28, 0.42, 0.30], shift: [-0.75, 0, 0.75] };       // sub-emulsión rápida, media y lenta
    const x3 = v => [v, v, v];
    // El freno entre capas (DIR) de la película de retrato, ajustado contra una carta de colores; las
    // demás lo toman escalado: «k» multiplica lo que cada capa frena a las otras (el color), y «self» es
    // lo que una capa se frena a sí misma en su contorno (el borde marcado).
    const DIR0 = [[0.14, 0.26, 0], [0.72, 0.14, 0.41], [0, 0.42, 0.12]];
    const dirOf = (k, self) => DIR0.map((row, c) => row.map((v, j) => (c === j ? (self == null ? v : self) : Math.min(0.95, v * k))));
    // Una sensibilidad a la que se le resta (o suma) un lóbulo: la cuarta capa de algunos negativos
    // —sensible al cian, frena a la roja— hace justo eso: la capa roja «ve en negativo» el verde azulado.
    const lobed = (s, l0, w, a) => spec((l, i) => s[i] + a * Math.exp(-Math.pow(l - l0, 2) / (2 * w * w)));
    // Una emulsión de plata: de dónde a dónde ve («from» lo corta el vidrio; «to», su sensibilización).
    const silverSens = (to, soft, blue = 0.3) => spec(l => smooth(372, 408, l) * (1 - smooth(to - soft, to + soft, l)) * (1 - 0.22 * lobe(l, 505, 24, 24)) * (1 + blue * lobe(l, 438, 30, 30)));
    // Rollo cargado al revés: la luz atraviesa la base (naranja: se come el azul y parte del verde) y
    // llega a las capas roja y verde sin el filtro amarillo que las protegía del azul; la capa azul
    // queda debajo de todo, detrás de ese filtro, casi a oscuras.
    const BASE_T = spec(l => Math.pow(10, -(0.18 + 0.60 * (1 - smooth(530, 600, l)) + 0.32 * (1 - smooth(450, 510, l)))));
    const YELLOW_T = spec(l => Math.pow(10, -1.5 * (1 - smooth(468, 520, l))));
    const NATIVE_BLUE = spec(l => 0.28 * (1 - smooth(440, 500, l)));          // la sensibilidad propia de la plata al azul
    const flipped = s => [spec((l, i) => (s[0][i] + NATIVE_BLUE[i]) * BASE_T[i]), spec((l, i) => (s[1][i] + NATIVE_BLUE[i]) * BASE_T[i]), spec((l, i) => s[2][i] * BASE_T[i] * YELLOW_T[i] * 0.6)];
    const STOCKS = {
      // ── negativos de color ──
      RETRATO400: {
        name: 'RETRATO 400', kind: 'negative', balance: 5500,
        sens: [sens(642, 36, 18, -0.04, true), sens(548, 34, 24, 0, true), sens(445, 32, 24, 0.05)],
        dmin: [0.22, 0.58, 0.88], dmax: [2.05, 2.55, 2.95], gamma: [0.58, 0.62, 0.66], gray: -0.62,
        dir: DIR0, dirRadius: 18,
        halation: { radius: 210, k: [0.035, 0.008, 0.001] },
        grain: { rho: [0.9, 2.8, 5.2], sat: 0.5 }, scatter: 4.1, edge: 0.20, contrast: 1.03,
      },
      CALIDO200: {
        name: 'CÁLIDO 200', kind: 'negative', balance: 5500,
        sens: [sens(645, 32, 16, 0.02, true), sens(546, 30, 22, 0, true), sens(442, 30, 22, 0.08)],
        dmin: [0.24, 0.62, 0.94], dmax: [2.20, 2.75, 3.15], gamma: [0.66, 0.70, 0.74], gray: -0.55,
        dir: [[0.16, 0.21, 0], [0.72, 0.16, 0.45], [0, 0.57, 0.15]], dirRadius: 20,
        halation: { radius: 220, k: [0.045, 0.010, 0.002] },
        grain: { rho: [1.3, 4.0, 7.6], sat: 0.48 }, scatter: 3.4, edge: 0.20,
        warm: 0.035,                                                   // su copia tira a cálida: un punto más de luz azul en la ampliadora (más tinte amarillo en el papel)
      },
      CINE500T: {
        name: 'CINE 500T', kind: 'negative', balance: 3200, process: 'cine',
        sens: [sens(646, 35, 18, -0.18, true), sens(546, 32, 24, 0.08, true), sens(445, 30, 24, 0.42)],
        dmin: [0.20, 0.56, 0.86], dmax: [1.95, 2.40, 2.75], gamma: [0.62, 0.65, 0.68], gray: -0.66,
        dir: [[0.14, 0.20, 0], [0.72, 0.14, 0.43], [0, 0.37, 0.12]], dirRadius: 18,
        halation: { radius: 235, k: [0.28, 0.07, 0.01], ah: 'none' },
        grain: { rho: [0.41, 1.45, 3.7], sat: 0.52 }, scatter: 4.9, edge: 0.20, contrast: 1.04,
      },
      // Negativo de calle con cuarta capa: tonos duros, verdes que tiran al cian, rojos hondos; las
      // sombras se enfrían y las luces se calientan (las capas no llevan el mismo contraste).
      CALLE400: {
        name: 'CALLE 400', kind: 'negative', balance: 5500,
        sens: [lobed(sens(644, 34, 17, -0.02, true), 508, 20, -0.16), sens(541, 30, 22, 0, true), sens(447, 30, 24, 0.06)],
        dmin: [0.24, 0.60, 0.92], dmax: [2.15, 2.70, 3.05], gamma: [0.68, 0.70, 0.70], gray: -0.52,
        dir: dirOf(0.8), dirRadius: 20,
        halation: { radius: 215, k: [0.04, 0.009, 0.001] },
        grain: { rho: [0.6, 1.9, 3.8], sat: 0.48 }, scatter: 4.1, edge: 0.24,
        contrast: 1.07, cross: [1.09, 0.94, 1.0], paper: { toe: 1.75, shoulder: 1.8 },
      },
      // Negativo de álbum: la copia que se guardó treinta años. Luces ámbar, sombras con color.
      AMBAR160: {
        name: 'ÁMBAR 160', kind: 'negative', balance: 5500,
        sens: [sens(640, 36, 18, 0, true), sens(550, 34, 24, 0, true), sens(444, 32, 24, 0.04)],
        dmin: [0.22, 0.58, 0.88], dmax: [2.10, 2.60, 3.00], gamma: [0.60, 0.63, 0.64], gray: -0.60,
        dir: dirOf(1.2), dirRadius: 18,
        halation: { radius: 210, k: [0.04, 0.009, 0.001] },
        grain: { rho: [1.1, 3.2, 6.0], sat: 0.5 }, scatter: 3.4, edge: 0.14,
        cross: [1.05, 1.0, 0.76], cast: [-0.008, 0.004, 0.022], paper: { toe: 1.35, shoulder: 1.45 },
      },
      // Negativo de cine para luz de día: poco contraste, poco color, sombras largas, una gota de magenta.
      CINE250D: {
        name: 'CINE 250D', kind: 'negative', balance: 5500, process: 'cine',
        sens: [sens(644, 35, 18, -0.02, true), sens(546, 32, 24, 0, true), sens(445, 30, 24, 0.05)],
        dmin: [0.20, 0.56, 0.86], dmax: [1.95, 2.40, 2.75], gamma: [0.54, 0.56, 0.58], gray: -0.68,
        dir: dirOf(0.62), dirRadius: 18,
        halation: { radius: 230, k: [0.11, 0.028, 0.004], ah: 'partial' },
        grain: { rho: [0.58, 1.9, 4.35], sat: 0.52 }, scatter: 4.1, edge: 0.20,
        contrast: 0.94, cast: [0, 0.010, -0.004], paper: { toe: 1.25, shoulder: 1.7 },
      },
      // Negativo de la casa para luz de día, sin dominante de ampliadora.
      OCASO400: {
        name: 'OCASO 400', kind: 'negative', balance: 5500, process: 'cine',
        sens: [sens(644, 35, 18, -0.02, true), sens(546, 32, 24, 0, true), sens(445, 30, 24, 0.05)],
        dmin: [0.20, 0.56, 0.86], dmax: [1.95, 2.40, 2.75], gamma: [0.54, 0.56, 0.58], gray: -0.68,
        dir: dirOf(0.62), dirRadius: 18,
        halation: { radius: 230, k: [0.11, 0.028, 0.004], ah: 'partial' },
        grain: { rho: [0.08352, 0.0912, 0.2088], sat: 0.32, nube: [4, 26, 30], csf: [0.45, 0.17] }, scatter: 4.1, edge: 0.20,
        contrast: 1.02, paper: { toe: 1.25, shoulder: 1.7 },
        polvo: 4,                                                      // (su POLVO de fábrica: las demás salen limpias, 0)
      },
      // ── diapositivas ──
      // Diapositiva de paisaje: color a tope, negros hondos, los azules con una gota de magenta.
      VIVA50: {
        name: 'DIAPO VIVA 50', kind: 'reversal', balance: 5500,
        sens: [lobed(sens(646, 30, 16, 0, true), 448, 22, 0.035), sens(546, 28, 20, 0, true), sens(444, 28, 22, 0.02)],
        dmin: x3(0), dmax: x3(3.5), gamma: x3(1.5), gray: 0.30,
        dir: [[0.05, 0.036, 0], [0.237, 0.05, 0.094], [0.104, 0.027, 0.05]], dirRadius: 16,
        halation: { radius: 200, k: [0.02, 0.005, 0.001] },
        grain: { rho: [1.0, 3.0, 5.3], sat: 0.5 }, scatter: 3.0, edge: 0.05,
        sub: { share: [0.26, 0.44, 0.30], shift: [-0.32, 0, 0.34] },
      },
      // Diapositiva de reportero: color contenido, sombras duras, cielos hondos sin magenta.
      REPORTAJE64: {
        name: 'REPORTAJE 64', kind: 'reversal', balance: 5500,
        sens: [lobed(sens(640, 34, 17, 0, true), 492, 22, -0.14), sens(548, 30, 22, 0, true), sens(446, 30, 22, 0)],
        dmin: x3(0), dmax: x3(3.6), gamma: x3(1.36), gray: 0.24,
        dir: [[0.05, 0.028, -0.138], [0.016, 0.05, -0.046], [-0.037, 0.042, 0.05]], dirRadius: 16,
        halation: { radius: 200, k: [0.02, 0.005, 0.001] },
        grain: { rho: [0.55, 1.6, 3.0], sat: 0.5 }, scatter: 3.0, edge: 0.05,
        sub: { share: [0.34, 0.42, 0.24], shift: [-0.30, 0, 0.36] }, tint: [0.985, 1, 1.03],
      },
      // ── experimentales ──
      // Diapositiva revelada como negativo: contraste alto, luces verde-amarillas y sombras azules.
      CRUZADO100: {
        name: 'CRUZADO 100', kind: 'negative', balance: 5500, unmasked: true,
        sens: [sens(646, 30, 16, 0, true), sens(546, 28, 20, 0, true), sens(444, 28, 22, 0.02)],
        dmin: [0.18, 0.22, 0.30], dmax: [2.6, 2.8, 3.0], gamma: [0.80, 0.84, 0.80], gray: -0.46,
        dir: dirOf(1.25), dirRadius: 18,
        halation: { radius: 200, k: [0.03, 0.007, 0.001], ah: 'partial' },
        grain: { rho: [1.0, 3.0, 5.6], sat: 0.5, csf: [0.55, 0.35] }, scatter: 3.0, edge: 0.24,
        cross: [0.95, 1.16, 0.60], cast: [0.006, -0.02, 0.012], paper: { toe: 1.8, shoulder: 1.8 },
        luces: { hue: 0 },                                             // (su matiz cambia con la luz a propósito —luces verde-amarillas—: LUCES no lo fija)
      },
      // Negativo sin blanquear: la plata se queda en la película. Metálico, duro, casi sin color.
      PLATA200: {
        name: 'PLATA 200', kind: 'negative', balance: 5500,
        sens: [sens(644, 35, 18, -0.02, true), sens(546, 32, 24, 0, true), sens(445, 30, 24, 0.05)],
        dmin: [0.22, 0.58, 0.88], dmax: [2.05, 2.55, 2.95], gamma: [0.60, 0.63, 0.66], gray: -0.60,
        dir: dirOf(1.0), dirRadius: 18,
        halation: { radius: 215, k: [0.05, 0.012, 0.002], ah: 'partial' },
        grain: { rho: [0.6, 1.85, 3.7], sat: 0.45, csf: [0.85, 0.65] }, scatter: 4.1, edge: 0.24,
        silver: 0.95, contrast: 1.24, cast: [0.005, 0, -0.006], paper: { toe: 1.7, shoulder: 1.8 },
      },
      // El rollo cargado al revés: todo en rojos, naranjas y amarillos.
      REVES200: {
        name: 'AL REVÉS 200', kind: 'negative', balance: 5500,
        sens: [sens(642, 36, 18, -0.04, true), sens(548, 34, 24, 0, true), sens(445, 32, 24, 0.05)],
        shoot: { sens: flipped([sens(642, 36, 18, -0.04), sens(548, 34, 24, 0), sens(445, 32, 24, 0.05)]), ev: 0.55 },
        dmin: [0.22, 0.58, 0.88], dmax: [2.05, 2.55, 2.95], gamma: [0.62, 0.66, 0.70], gray: -0.62,
        dir: dirOf(0.7), dirRadius: 18,
        halation: { radius: 210, k: [0.03, 0.03, 0.02] },
        grain: { rho: [0.6, 1.9, 3.6], sat: 0.5, csf: [0.55, 0.35] }, scatter: 4.1, edge: 0.20,
        luces: { hue: 0 },                                             // (del rojo al amarillo según la luz: es su carácter; LUCES no fija el matiz)
      },
      // Película de colores cambiados: la capa del verde forma el tinte de la del azul, y al revés.
      // El follaje sale púrpura; el cielo, verde agua; los amarillos, rosa. El rojo se queda.
      PURPURA400: {
        name: 'PÚRPURA 400', kind: 'negative', balance: 5500, swap: [0, 2, 1],
        sens: [sens(642, 36, 18, -0.04, true), sens(548, 34, 24, 0, true), sens(445, 32, 24, 0.05)],
        dmin: [0.22, 0.58, 0.88], dmax: [2.05, 2.55, 2.95], gamma: [0.62, 0.64, 0.64], gray: -0.60,
        dir: dirOf(0.9), dirRadius: 18,
        halation: { radius: 210, k: [0.04, 0.009, 0.001] },
        grain: { rho: [0.7, 2.2, 4.2], sat: 0.5, csf: [0.55, 0.35] }, scatter: 4.1, edge: 0.20,
      },
      // ── blanco y negro ──
      // Grano finísimo; no ve del todo el rojo (los labios y la piel ganan cuerpo). Sombras suaves y con
      // detalle, y de los medios a las luces, dura.
      BNFINO100: {
        name: 'B/N FINO 100', kind: 'mono', balance: 5500,
        sens: x3(silverSens(632, 16, 0.2)),
        dmin: x3(0.26), dmax: x3(2.25), gamma: x3(0.62), gray: -0.64,
        dir: dirOf(0, 0.28), dirRadius: 13,
        halation: { radius: 190, k: x3(0.012) },
        grain: { rho: [3.4, 10.0, 18.0], sat: 0.5 }, scatter: 2.3,
        paper: { toe: 1.75, shoulder: 1.4 },
      },
      // La de reportero de toda la vida: ve todos los colores, grano con carácter, pie largo.
      BNCLASICO400: {
        name: 'B/N CLÁSICO 400', kind: 'mono', balance: 5500,
        sens: x3(silverSens(655, 18)),
        dmin: x3(0.30), dmax: x3(2.35), gamma: x3(0.64), gray: -0.58,
        dir: dirOf(0, 0.36), dirRadius: 16,
        halation: { radius: 215, k: x3(0.03) },
        grain: { rho: [0.34, 1.0, 2.0], sat: 0.45 }, scatter: 4.7,
        paper: { toe: 1.5, shoulder: 1.9 },
      },
      // Ortocromática: ciega al rojo. Labios y pecas oscuros, cielos blancos, mucho contraste.
      BNORTO80: {
        name: 'B/N ORTO 80', kind: 'mono', balance: 5500,
        sens: x3(silverSens(578, 14, 0.45)),
        dmin: x3(0.24), dmax: x3(2.40), gamma: x3(0.72), gray: -0.56,
        dir: dirOf(0, 0.32), dirRadius: 13,
        halation: { radius: 190, k: x3(0.02) },
        grain: { rho: [2.2, 6.5, 12.0], sat: 0.5 }, scatter: 2.3,
        contrast: 1.08, paper: { toe: 1.6, shoulder: 2.0 },
      },
      // La de noche: rapidísima, grano como arena, sin capa antihalo (las luces se abren en un velo).
      BNNOCHE3200: {
        name: 'B/N NOCHE 3200', kind: 'mono', balance: 3200,
        sens: x3(silverSens(672, 20, 0.15)),
        dmin: x3(0.36), dmax: x3(2.20), gamma: x3(0.60), gray: -0.50,
        dir: dirOf(0, 0.3), dirRadius: 18,
        halation: { radius: 240, k: x3(0.2) },
        grain: { rho: [0.085, 0.26, 0.55], sat: 0.4, calm: { below: 8, by: 2.3 } }, scatter: 6.7,   // «calm»: en un cuadro de menos de 8 mm lleva 2,3 veces más cristales (nunca hubo una película así de rápida en SÚPER 8: sería una tormenta)
        contrast: 1.1, paper: { toe: 1.6, shoulder: 1.9 },
      },
    };
    // Perfil normal por película. Cada tabla se prepara una vez y las variantes comparten el
    // mismo recorrido que la fábrica en la cámara, el hilo de copia y el densitómetro.
    const CALIBRACION = Object.freeze({
      RETRATO400: 'v138',
      CALIDO200: 'v138',
      CINE500T: 'fabrica',
      CALLE400: 'v138',
      AMBAR160: 'v138',
      CINE250D: 'fabrica',
      OCASO400: 'fabrica',                                           // (de la casa: sin ficha; su perfil es el de fábrica)
      VIVA50: 'fabrica',
      REPORTAJE64: 'fabrica',
      CRUZADO100: 'fabrica',
      PLATA200: 'fabrica',
      REVES200: 'fabrica',
      PURPURA400: 'fabrica',
      BNFINO100: 'v138',
      BNCLASICO400: 'v138',
      BNORTO80: 'fabrica',
      BNNOCHE3200: 'fabrica',
    });
    const ajustesV138 = {
      AMBAR160: {
        gray: -0.3675,
        gamma: [0.66875, 0.83375, 0.62],
        dmax: [2.37890625, 3.03359375, 3.440625],
        desfase: [0.0328125, 0, 0.4284375],
        baseD: [0.0625, 0.076875, 0],
        tinteNm: [20.3515625, -3.4765625, 5.625],
        bandas: [[-15, 1.072491551, 1.14313774, 0], [0, 1.059626025, 1.178989133, 0], [20, 0.3474764484, 0.6775348778, -61]],
        sigmaCapas: [5.354017861, 2.796875002, 3.287554827],
      },
      BNCLASICO400: {
        gray: 0.09152832031,
        gamma: [0.6841699219, 0.6841699219, 0.6841699219],
        dmax: [2.370288086, 2.370288086, 2.370288086],
        dmin: [0.2008789063, 0.2008789063, 0.2008789063],
      },
      BNFINO100: {
        gray: 0.0875,
        gamma: [0.848125, 0.848125, 0.848125],
        dmax: [2.320605469, 2.320605469, 2.320605469],
        dmin: [0, 0, 0],
      },
      CALIDO200: {
        gray: -0.319375,
        gamma: [0.665, 0.61125, 0.681875],
        dmax: [2.269140625, 2.955078125, 3.188671875],
        desfase: [-0.0646875, 0, 0.01875],
        baseD: [0.118125, 0.0259375, 0.169375],
        tinteNm: [10.2734375, -2.5, 13.73046875],
      },
      CALLE400: {
        gray: -0.3953125,
        gamma: [0.648125, 0.575, 0.59],
        dmax: [2.4640625, 2.820703125, 3.21875],
        desfase: [0.04875, 0, 0.3346875],
        baseD: [0.1328125, 0.0615625, 0.1446875],
        tinteNm: [17.67578125, 4.21875, 17.8125],
        bandas: [[5, 0.7998905265, 1.216901871, 0], [5, 0.9842278866, 1.598444466, 0], [25, 0.7471823055, 0.4340545587, -61]],
      },
      CINE250D: {
        gray: -0.58625,
        gamma: [0.73, 0.4, 0.73],
        dmax: [1.8984375, 2.71875, 2.6],
        desfase: [-0.5625, 0, -0.5175],
        baseD: [0.13125, 0, 0.16375],
      },
      CINE500T: {
        gray: -1.01625,
        gamma: [0.6225, 0.4, 0.595],
        dmax: [1.903125, 2.9296875, 2.5765625],
        desfase: [-0.8, 0, -0.748125],
        baseD: [0.1125, 0, 0.02625],
      },
      PLATA200: {
        gray: 0.0075,
        gamma: [0.575, 0.47125, 0.5775],
        dmax: [1.421875, 2.45390625, 2.5328125],
        desfase: [-0.2728125, 0, -0.07125],
        baseD: [0.138125, 0, 0.036875],
        factorGrano: 8,
      },
      PURPURA400: {
        gray: -0.0225,
        gamma: [0.68375, 0.83, 1.01625],
        dmax: [2.06171875, 2.8640625, 3.80546875],
        desfase: [-0.0525, 0, 0.06],
        baseD: [0.0475, 0, 0],
        tinteNm: [13.1640625, 2.734375, 16.71875],
        factorGrano: 6.51171875,
      },
      REPORTAJE64: {
        gray: 0.549375,
        gamma: [1.3175, 1.4975, 1.35375],
        gananciaDiapo: [1.161218532, 0.8995091534, 0.7974064081],
        desfase: [0.06375, 0, -0.075],
        baseD: [0.1975, 0.216875, 0.2175],
        factorGrano: 3.55078125,
      },
      RETRATO400: {
        gray: -0.5703125,
        gamma: [0.56375, 0.664375, 0.825625],
        dmax: [2.299609375, 2.790234375, 3.5453125],
        desfase: [0.0571875, 0, -0.0853125],
        baseD: [0.0521875, 0.0075, 0],
        tinteNm: [16.23046875, -9.53125, 7.05078125],
        bandas: [[10, 1.497744316, 0.6839666032, 0], [0, 0.9801886682, 1.547655062, 0], [-45, 0.3624153293, 0.6966753966, 65]],
        sigmaCapas: [4.804887824, 3.071977461, 2.602647571],
      },
    };
    function desplaza(curva, lambda) {
      const pos = (lambda - L0) / STEP;
      if (pos < 0 || pos > N - 1) return 0;
      const i = Math.floor(pos);
      return curva[i] + (pos - i) * (curva[Math.min(N - 1, i + 1)] - curva[i]);
    }
    function bandasDe(stock, bandas) {
      return stock.sens.map((curva, c) => {
        const pico = LAM[curva.indexOf(Math.max(...curva))], [delta, izq, der, meseta = 0] = bandas[c];
        return spec(l => {
          const d = l - pico - delta, inicio = Math.min(0, meseta), fin = Math.max(0, meseta);
          if (meseta && d >= inicio && d <= fin) {
            const t = d/meseta;
            return desplaza(curva, pico) * (1 - 0.012*t - 0.045*Math.sin(Math.PI*t)**2);
          }
          const cola = (meseta > 0 && d > fin) || (meseta < 0 && d < inicio);
          return (cola ? 0.988 : 1) * desplaza(curva, pico + (d < 0 ? (d-inicio)/izq : (d-fin)/der));
        });
      });
    }
    function perfilDe(key, modo = 'normal') {
      if (modo === 'normal') modo = CALIBRACION[key] || 'fabrica';
      if (modo !== 'fabrica' && modo !== 'v138') throw Error('Calibración desconocida');
      return modo === 'v138' && Object.hasOwn(ajustesV138, key) ? perfilesV138[key] : STOCKS[key];
    }
    const perfilesV138 = Object.fromEntries(Object.entries(ajustesV138).map(([key, ajuste]) => {
      const stock = { ...STOCKS[key], ...ajuste };
      if (ajuste.bandas) stock.sens = bandasDe(STOCKS[key], ajuste.bandas);
      if (ajuste.factorGrano) stock.grain = { ...stock.grain, rho: stock.grain.rho.map(r => r * ajuste.factorGrano) };
      return [key, stock];
    }));

    // El soporte de la copia de color (contraste normal). Es un material de mucha densidad —el negro
    // de una copia de cine, no el de un papel mate—: con 2,25 de densidad máxima el negro de la escena
    // se quedaba en gris oscuro (L* 15) y toda la imagen parecía tener un velo; con 2,85 baja a L* 7,
    // donde lo dejan las de blanco y negro. El hombro corto hace que las sombras lleguen a ese negro.
    const PAPER = {
      sens: [sens(692, 26, 20, -0.2), sens(545, 24, 18, 0), sens(472, 22, 18, 0.25)],
      dyes: [dye(658, 44, [[540, 34, 0.11]]), dye(550, 30, [[435, 25, 0.12]]), dye(445, 36)],
      dmin: 0.08, dmax: [2.85, 2.90, 2.80], gamma: [2.15, 2.25, 2.10],
      toe: 1.5, shoulder: 2.0,                                         // qué tan cortos son el pie y el hombro de su curva (1 = logística pura)
    };
    // El papel de blanco y negro (plata sobre fibra).
    const BW_PAPER = { dmin: 0.05, dmax: 2.15, gamma: 2.2, toe: 1.5, shoulder: 1.4 };
    const PAPERS = [{ name: 'SUAVE', grade: 0.84 }, { name: 'NORMAL', grade: 1 }, { name: 'DURO', grade: 1.2 }, { name: 'SALA', grade: 1, cine: true }];
    // La copia de proyección (PAPEL · SALA, solo negativos de color): el negativo se copia sobre una
    // película positiva y se mira proyectado. Lo que la distingue de una copia en papel no es aplastar
    // las sombras —si se multiplica el contraste de la película por el de un positivo de proyección
    // (2,03 de gamma de sistema, lo que pide una sala a oscuras) en una pantalla de día, −2 pasos caen a
    // casi negro—, sino: sensibilidades estrechas en la copiadora (el rojo, corrido a 698 nm para leer
    // el cian del negativo sin el magenta); tintes de proyección sin máscara, con absorciones de más (el
    // cian se come algo de verde y de azul: azules y sombras al cian petróleo; el magenta, algo de azul:
    // rojos densos, piel dorada); un hombro largo con mucha densidad máxima; la luz de un arco de xenón y
    // la luz parásita de la sala. El contraste de sistema es casi el de la copia en papel: las sombras
    // quedan abiertas y bajan a un negro de terciopelo.
    const SALA = {
      sens: [sens(698, 20, 16, -0.15), sens(548, 20, 17, 0), sens(468, 20, 17, 0.22)],
      dyes: [dye(646, 46, [[536, 36, 0.15], [440, 30, 0.07]]), dye(544, 29, [[438, 26, 0.18], [648, 38, 0.025]]), dye(444, 34, [[530, 32, 0.035]])],
      dmin: [0.055, 0.062, 0.078], dmax: [3.38, 3.32, 3.20], gamma: [2.42, 2.48, 2.38], toe: 1.65, shoulder: 0.88, flare: 0.0032,
      split: [1.03, 1.00, 0.965],                                      // la capa roja del positivo, un pelo más dura: luces crema, sombras pizarra
      tint: [1.00, 0.996, 0.978],                                      // el arco: el blanco de la pantalla, apenas crema
    };
    // Los formatos, del más pequeño al más grande: el ancho del cuadro, en milímetros. En los dos de cine
    // chico («small») el cuadro es tan pequeño que una nube de tinte ya ocupa varios puntos de la imagen:
    // ahí el grano no se sortea como estadística, se dibuja cristal a cristal, y la emulsión —que
    // dispersa la luz unas micras— ya quita nitidez.
    // «base»: el soporte de cada formato, su grueso en micras y su índice de refracción (acetato en el
    // cine y en el rollo —más delgado en el de 120, que lleva papel detrás—, poliéster en la placa).
    // De él sale el anillo de la halación (ver HALO, más abajo).
    const FORMATS = [{ name: 'SÚPER 8', mm: 5.8, small: true, base: { um: 127, n: 1.48 } }, { name: 'SÚPER 16', mm: 12.4, small: true, base: { um: 127, n: 1.48 } }, { name: '½ CUADRO', mm: 24, base: { um: 135, n: 1.48 } }, { name: '35 MM', mm: 36, base: { um: 135, n: 1.48 } }, { name: '6 × 7', mm: 70, base: { um: 105, n: 1.48 } }, { name: '4 × 5', mm: 127, base: { um: 178, n: 1.65, pet: true } }];
    const F35 = 3;                                                   // el formato de fábrica
    // El radio (en micras) de la nube que deja cada cristal revelado: los gruesos (la sub-emulsión
    // rápida) y los finos. Y cuánto dispersa la luz cada clase de emulsión (la desviación de su mancha,
    // en micras; en color la capa roja, que va al fondo, es la que más, y la azul, arriba, la que menos).
    const CLOUD = { coarse: 8.3, fine: 5.5 };
    // La halación de una película de color: la luz que atraviesa la emulsión entra en el soporte; la que
    // va casi derecha casi no vuelve (un 4 % rebota en el aire), pero la que va inclinada más allá del
    // ángulo crítico rebota entera (reflexión total) y vuelve a la capa roja a partir de una distancia
    // fija: r = 2 · grueso / √(n² − 1). Alrededor de una luz chica queda un ANILLO, no una mancha.
    // Se arma con los dos desenfoques que ya había: el ancho («outer» veces el estrecho) menos una parte
    // del estrecho. Esa parte tiene un tope (0,962 / outer² deja en el centro solo el rebote del 4 %;
    // con más, el centro sería negativo), y la cresta cae justo en r. Integra lo mismo que antes: no
    // inventa luz. «ring»: qué tanto de ese tope según la capa antihalo — sin ella (la película de cine
    // lavada), entero; con una capa parcial, tres cuartos; con la capa teñida entre emulsión y soporte,
    // la mitad. Con el doble de ancho (lo justo para un solo rebote) el halo pegado a una luz grande se
    // quedaba corto; con dos y medio la luz que vuelve a rebotar alarga la cola como en la película.
    // El blanco y negro conserva su halo de siempre (mancha y cola). En la placa de poliéster, que guía
    // más la luz, el halo de las que no llevan capa teñida pesa un cuarto más.
    const HALO = { outer: 2.5, ring: { none: 1, partial: 0.75, ahu: 0.5 }, pet: 1.25 };
    const ringOf = film => (film.mono ? 0 : HALO.ring[film.stock.halation.ah || 'ahu'] * 0.962 / (HALO.outer * HALO.outer));
    const tirOf = format => 2 * format.base.um / Math.sqrt(format.base.n * format.base.n - 1);
    // el σ del desenfoque de dentro (en micras) que deja la cresta del anillo justo en r
    const innerOf = format => { const q = HALO.outer, a = Math.log(0.962 * q * q) / (q * q - 1); return tirOf(format) / (q * Math.sqrt(2 * a)); };
    // F6 · Luz difusa en el soporte, por cada banda. Los k son los del
    // perfil. La absorción efectiva que les corresponde depende de una
    // hipótesis angular: radiancia interna constante (p(µ) = 2µ).
    const RINGS = [[.55, 4, .5], [.94, 8, 0], [1.24, 20, .5], [1.68, 16, 0],
      [2.46, 12, .5], [4.1, 8, 0], [Infinity, 4, .5]];
    function fresnel(n, mu) {
      const t = 1 - n * n * (1 - mu * mu);
      if (t <= 0) return 1;
      const v = Math.sqrt(t);
      const s = (n * mu - v) / (n * mu + v), p = (mu - n * v) / (mu + n * v);
      return .5 * (s * s + p * p);
    }
    const rayCache = new WeakMap();
    function haloBase(film, format) {
      const saved = rayCache.get(film);
      if (saved?.format === format) return saved;
      const { n, um } = format.base, rho = fresnel(n, 1), critical = Math.sqrt(1 - 1 / (n * n));
      const halo = film.stock.halation, pet = format.base.pet && halo.ah && halo.ah !== 'ahu';
      const k = halo.k.map(x => pet ? x * HALO.pet : x), R = tirOf(format);
      // Dos cuadraturas separadas en el ángulo crítico. Un trayecto de
      // ida y vuelta recorre 2d/µ. La suma de retornos es geométrica.
      const M = 64, count = 2 * M, mu = new Float64Array(count), weight = mu.slice(), F = mu.slice();
      for (let i = 0; i < count; i++) {
        const t = (i % M + .5) / M, range = i < M ? critical : 1 - critical;
        mu[i] = i < M ? t * range : critical + t * t * range;
        weight[i] = 2 * mu[i] * range * (i < M ? 1 : 2 * t) / M;
        F[i] = fresnel(n, mu[i]);
      }
      const tau = k.map(amount => {
        let lo = 0, hi = 16;
        for (let it = 0; it < 24; it++) {
          let energy = 0;
          const v = (lo + hi) / 2;
          for (let i = 0; i < count; i++) {
            const z = F[i] * Math.exp(-v / mu[i]);
            energy += weight[i] * (1 - rho) * z / (1 - rho * z);
          }
          if (energy < amount) hi = v; else lo = v;
        }
        return (lo + hi) / 2;
      });
      const bins = RINGS.map(() => [0, 0, 0]), radii = RINGS.map(() => 0);
      // Separar las fronteras de los anillos antes de integrar. Contar
      // rayos a posteriori deja saltos de una muestra en la energía.
      const interval = (lo, hi, j, a, scale, g) => {
        if (hi <= lo) return;
        for (let i = 0; i < 16; i++) {
          const t = (i + .5) / 16, curved = lo === critical;
          const u = lo + (hi - lo) * (curved ? t * t : t);
          const du = (hi - lo) * (curved ? 2 * t : 1) / 16;
          const p = 2 * u * du * scale * fresnel(n, u) ** j;
          const r = a * Math.sqrt(1 - u * u) / u;
          for (let c = 0; c < 3; c++) {
            const mass = p * Math.exp(-j * tau[c] / u);
            bins[g][c] += mass;
            radii[g] += r * mass;
          }
        }
      };
      for (let j = 1, scale = 1 - rho; j <= 8; j++, scale *= rho) {
        const a = 2 * um * j / R;
        let hi = 1;
        for (let g = 0; g < RINGS.length; g++) {
          const lo = a / Math.hypot(a, RINGS[g][0]);
          interval(lo, Math.min(hi, critical), j, a, scale, g);
          interval(Math.max(lo, critical), hi, j, a, scale, g);
          hi = lo;
        }
      }
      const total = k.map((_, c) => bins.reduce((s, b) => s + b[c], 0));
      for (let i = 0; i < bins.length; i++) {
        radii[i] /= Math.max(1e-30, bins[i][0] + bins[i][1] + bins[i][2]);
        for (let c = 0; c < 3; c++) bins[i][c] /= total[c];
      }
      const base = { format, R, k, tau, radii, bins };
      rayCache.set(film, base);
      return base;
    }
    // Una posición para las tres capas, con energía propia en cada una.
    // Tamaño de huella cercano a la separación angular, en la pirámide de H.
    function haloOf(film, format, width, height) {
      const base = haloBase(film, format), { k, bins, radii } = base;
      if (base.last?.width === width && base.last.height === height) return base.last;
      const R = base.R * Math.max(width, height) / (format.mm * 1000);
      const level = clamp(Math.round(Math.log2(R / 3)), 0, 6);
      const coord = new Float32Array(3 * 72), weights = new Float32Array(3 * bins.length);
      for (let g = 0, j = 0; g < bins.length; g++) {
        const [, count, phase] = RINGS[g], r = R * radii[g], step = 2 * Math.PI / count;
        const lod = Math.max(level, Math.round(Math.log2(r * step)));
        for (let c = 0; c < 3; c++) weights[3*g+c] = bins[g][c] / count;
        for (let i = 0; i < count; i++) {
          coord[j++] = r * Math.cos((i + phase) * step) / width;
          coord[j++] = r * Math.sin((i + phase) * step) / height;
          coord[j++] = lod;
        }
      }
      return base.last = { width, height, level, coord, weights, k, R };
    }
    const SCATTER = { negative: 3.6, reversal: 3.0, mono: 2.6 }, SCATTER_LAYER = [1.25, 1, 0.8];     // (cada película puede traer la suya: «scatter»)
    // De ½ CUADRO en adelante, en color: la mancha del objetivo de cada formato (micras; difracción y
    // aberraciones de uno típico) y la de la emulsión, capa por capa (la roja, al fondo, casi el doble de
    // ancha que la azul), sumadas en cuadratura. Solo se dibuja si alguna pasa de 0,38 puntos (en el
    // visor casi nunca; en una foto de 35 mm, sí): por debajo no se ve y no se paga.
    const LENS = [6.2, 4.2, 4.5, 4.2, 6.3, 8.5], SCATTER_BIG = [1.42, 1, 0.75], SCATTER_MIN = 0.38;   // (la ley de «se dibuja si se ve» la usa también el papel)
    const spreadOf = (film, fmt, upp) => {
      if (film.mono || fmt < 2) return null;
      const s = film.stock.scatter || SCATTER[film.stock.kind], sig = SCATTER_BIG.map((f,c) => Math.hypot(LENS[fmt], film.stock.sigmaCapas ? film.stock.sigmaCapas[c] : s * f) / upp);
      return Math.max(sig[0], sig[1], sig[2]) >= SCATTER_MIN ? sig : null;
    };
    // Compacta, focal de una diagonal. En las cuatro ventanillas grandes
    // se suma la dispersión de cada capa a la mancha central. Fuera del eje
    // el radio y la diferencia de aumento crecen con el cuadrado del campo.
    function lensOf(film, fmt, w, h) {
      if (film.mono || fmt < 2) return null;
      const size = Math.max(w, h), step = Math.max(1, size / 2560);
      const side = size / step, u = 1000 * FORMATS[fmt].mm / side;
      const s = film.stock.scatter || SCATTER[film.stock.kind];
      const base = SCATTER_BIG.map((f,c) => (LENS[fmt] ** 2 + (film.stock.sigmaCapas?.[c] ?? s * f) ** 2) / (u * u));
      const off = .00023 * side, ca = .00018 / step;
      const maxQ = Math.max(...base) + off * off + (.5 * ca * size) ** 2;
      // En 6×7 y 4×5 basta el soporte bilineal de un solo 3×3. Una
      // lectura a 1+δ tiene segundo momento 1+3δ en la malla de píxeles.
      const span = fmt < 4 ? 1 : 1 + Math.max(0, maxQ / .48 - 1) / 3;
      return { base, step, off, ca, span, wide: fmt < 4 && maxQ > .30 };
    }
    // El alcance del baño (micras): hasta dónde llega el revelador gastado en una máquina con agitación
    // (negativo de color) y en un proceso de diapositiva. Con 260, en SÚPER 8 era un halo de 46 puntos.
    // (La fuerza —«edge» de cada película— va algo por encima de la de un revelado de máquina: con la
    //  justa, a tamaño de visor el relieve no se alcanzaba a ver. Es una decisión de gusto.)
    const BATH = { negative: 95, reversal: 65 };
    // Caja de m muestras y reconstrucción bilineal: m²/4 puntos² por eje.
    // El prefiltro [1,2,1]/4 aporta otro medio punto². Completar la varianza
    // con los 15 pesos reales o mezclar con la densidad local si sobra.
    const diffusionCache = new WeakMap();
    function diffusionOf(film, upp) {
      const hit = diffusionCache.get(film);
      if (hit?.upp === upp) return hit.plan;
      const kernel = r => {
        if (r * r <= 1.5) return { r, m: 2, sigma: 0, mix: r * r / 1.5, pre: true };
        const m = 2 << clamp(Math.ceil(Math.log2(r / 5)), 0, 6);
        const v = (r * r - .5) / (m * m) - .25;
        let lo = 0, hi = 5;
        for (let j = 0; j < 24; j++) {
          const s = (lo + hi) / 2;
          let den = 1, num = 0;
          for (let i = 1; i <= 7; i++) {
            const w = 2 * Math.exp(-i * i / (2 * s * s));
            den += w; num += w * i * i;
          }
          if (num < v * den) lo = s; else hi = s;
        }
        return { r, m, sigma: (lo + hi) / 2, mix: 1, pre: true };
      };
      const { stock } = film;
      const plan = [kernel(stock.dirRadius / upp), kernel((stock.edgeRadius || BATH[stock.kind] || 95) / upp)];
      diffusionCache.set(film, { upp, plan });
      return plan;
    }
    // Cuántos cristales por micra² tiene cada capa respecto a la verde (la azul los lleva más grandes y
    // menos numerosos; la roja, algo más grandes).
    const layerSize = (film, c) => (film.mono ? 1 : c === 2 ? 0.65 : c === 0 ? 0.92 : 1);
    // Filtros de color delante del objetivo (blanco y negro): qué deja pasar cada uno. El fotómetro
    // compensa la luz que quitan: un gris se queda donde estaba y los colores cambian de tono.
    const cutOn = (at, soft, floor = 0.01) => spec(l => floor + (1 - floor) / (1 + Math.exp(-(l - at) / soft)));
    const FILTERS = [
      { name: 'SIN', t: null },
      { name: 'AMARILLO', t: cutOn(495, 7, 0.02) },
      { name: 'NARANJA', t: cutOn(550, 7) },
      { name: 'ROJO', t: cutOn(598, 7) },
      { name: 'VERDE', t: spec(l => 0.02 + 0.6 * lobe(l, 538, 26, 34)) },
    ];
    // Virados: en qué se convierte la plata de la copia. «lo» es el color de las densidades bajas (las
    // luces) y «hi» el de las altas (las sombras): cuánto absorbe en rojo, verde y azul por unidad de
    // densidad. Un virador no ataca igual lo claro que lo oscuro: de ahí el tono partido.
    // La luz de la escena (solo color). La película está equilibrada para una luz («balance»); con otra,
    // cada capa recibe de más o de menos y la copia sale con el color de esa luz (la ampliadora se
    // ajusta al gris de la película, no al de la escena: una copia «a luces únicas»). AUTO es la luz
    // para la que está hecha la película. El tubo fluorescente no es un cuerpo negro: sobre su fondo
    // continuo lleva las rayas del mercurio (436, 546 y 578 nm), y la del verde es la que manda.
    const FLUOR = (() => {
      const raw = spec(l => { const x = l * 1e-9, cont = 1e-30 / (Math.pow(x, 5) * (Math.exp(0.014388 / (x * 4150)) - 1)); return cont * (1 + 0.55 * lobe(l, 436, 3.5, 3.5) + 0.95 * lobe(l, 546, 3.5, 3.5) + 0.45 * lobe(l, 578, 4, 4)); });
      const y = dot(raw, CMF[1]);
      return raw.map(v => v / y);
    })();
    const LIGHTS = [{ name: 'AUTO', spd: null }, { name: 'TUNGSTENO', spd: planck(3200) }, { name: 'FLUOR', spd: FLUOR }, { name: 'DÍA', spd: planck(5500) }, { name: 'SOMBRA', spd: planck(7500) }];
    const TONERS = [
      { name: 'NEUTRO', lo: [1, 1, 1], hi: [1, 1, 1], base: [1, 1, 1], dmax: 1 },
      { name: 'CÁLIDO', lo: [0.88, 1, 1.24], hi: [0.96, 1, 1.09], base: [1, 0.985, 0.945], dmax: 0.98 },
      { name: 'SELENIO', lo: [1.0, 1.0, 0.98], hi: [0.89, 1.07, 0.97], base: [1, 0.995, 0.975], dmax: 1.08 },
      { name: 'SEPIA', lo: [0.66, 1, 1.62], hi: [0.84, 1, 1.3], base: [1, 0.985, 0.94], dmax: 0.86 },
      { name: 'CIANOTIPO', lo: [1.55, 0.86, 0.34], hi: [1.3, 0.98, 0.56], base: [1, 0.995, 0.965], dmax: 0.92 },
    ];

    // El empuje no le hace lo mismo a las tres capas de una película de color (el blanco y negro sigue
    // con su empuje parejo). Por paso de empuje:
    //   · negativo («color»; el de cine, «cine», revela más largo y aún más desigual): la capa roja y la
    //     verde ganan más contraste que la azul, y el velo sube más en la azul, la de arriba y la de
    //     cristales más grandes. Al copiar, el gris medio sigue gris pero las capas no se re-igualan del
    //     todo: las sombras se enfrían (verde azulado) y las luces se calientan (melocotón) — «cross»;
    //   · diapositiva: el primer revelador, más largo, gasta haluro antes del baño de color y la densidad
    //     máxima cae, más en la capa roja: los negros se abren hacia el ciruela azulado.
    const PUSH = {
      color: { gamma: [0.15, 0.17, 0.12], fog: [0.020, 0.040, 0.075], cross: [0.035, 0.045, -0.055] },
      cine: { gamma: [0.19, 0.20, 0.11], fog: [0.025, 0.045, 0.065], cross: [0.045, 0.055, -0.065] },
      reversal: { dmax: [-0.21, -0.15, -0.10] },
    };
    const pushOf = stock => (stock.kind === 'mono' ? null : PUSH[stock.kind === 'reversal' ? 'reversal' : stock.process || 'color']);

    // ── La curva característica de una capa: densidad contra log10 de la exposición ──
    // Tres sub-emulsiones logísticas; «k» se busca para dar la gamma pedida. En un negativo, la gamma es
    // la pendiente en el centro de la curva. En una diapositiva (que es su propio positivo) es el
    // contraste de la imagen en el gris medio: lo que de verdad se ve.
    function layerCurve(dmin, dmax, gamma, centre, sub = SUB, reversal = false) {
      const range = dmax - dmin, parts = k => x => { let s = 0; for (let j = 0; j < 3; j++) s += sub.share[j] / (1 + Math.exp(-k * (x - centre - sub.shift[j]))); return s; };
      const measure = reversal
        ? k => { const f = parts(k); return 0.70 * (f(0.02) - f(-0.02)) / 0.04 / Math.max(1e-4, 1 - f(0)); }
        : k => { const f = parts(k); return range * (f(centre + 0.02) - f(centre - 0.02)) / 0.04; };
      let lo = 0.4, hi = 14;
      for (let it = 0; it < 40; it++) { const k = 0.5 * (lo + hi); if (measure(k) < gamma) lo = k; else hi = k; }
      const k = 0.5 * (lo + hi);
      return {
        k, centre, dmin, range,
        D: x => dmin + range * parts(k)(x),
        // qué parte de cada sub-emulsión se revela (para el grano)
        p: x => sub.shift.map(s => 1 / (1 + Math.exp(-k * (x - centre - s)))),
      };
    }

    // Carga de tinte en D espectral. La derivada es el producto de
    // dos sigmoides: gamma * sig((x-t)/a) * sig((s-t-u)/b).
    // El pie y el hombro tienen escalas distintas en log10 H.
    const soft = (x, w) => Math.max(0, x) + w * Math.log1p(Math.exp(-Math.abs(x)/w));
    function curveLaw([dmin, t, gamma, a, s, b]) {
      const L = s - t, area = soft(L, b), range = gamma * area;
      const D = x => {
        const u = soft(x - t, a);
        const y = u < L ? u + soft(-L,b) - soft(u-L,b) : area - soft(L-u,b);
        return dmin + gamma * y;
      };
      return { dmin, range, D };
    }
    // La base B(λ) incluye ya la máscara sin exponer. Al revelar se
    // reemplaza el acoplador por el tinte, con absorción neta T−M.
    const curveDyes = (reversal, tintes) => reversal ? SLIDE_DYES :
      tintes.map((t, c) => t.map((v, i) => v - MASK * NEG_MASK[c][i]));

    // Perfil óptico normal. En orden B (D de soporte), intersección del
    // pie, pendiente asintótica (D/logH), ancho de pie, intersección del
    // hombro y ancho de hombro (las cuatro abscisas en log10 H).
    const WEDGE = {
      RETRATO400: [
        [0.217583, -1.195532, 0.74834, 0.170277, 2.293745, 0.158211],
        [0.660647, -1.192191, 0.699857, 0.16992, 2.290052, 0.143498],
        [0.882426, -1.412566, 0.656637, 0.129992, 2.220996, 0.253582],
      ],
      CALIDO200: [
        [0.249924, -1.193707, 0.68602, 0.191509, 1.569357, 0.233175],
        [0.665499, -1.248207, 0.611197, 0.203599, 1.727131, 0.306368],
        [0.985185, -1.098734, 0.7903, 0.16638, 1.484387, 0.7],
      ],
      CALLE400: [
        [0.278142, -1.272813, 0.714848, 0.208829, 2.246155, 0.224544],
        [0.702987, -1.393154, 0.547594, 0.146481, 2.146037, 0.290562],
        [0.99371, -1.27742, 0.686488, 0.216822, 2.213408, 0.236035],
      ],
      CINE500T: [
        [0.182934, -1.479405, 0.53121, 0.25406, 2.138691, 0.354909],
        [0.59861, -1.430211, 0.616791, 0.248141, 2.247921, 0.301894],
        [0.852306, -1.43755, 0.620384, 0.230598, 2.192984, 0.344399],
      ],
      CINE250D: [
        [0.169188, -1.480215, 0.532953, 0.254635, 2.124037, 0.376432],
        [0.593158, -1.418217, 0.616328, 0.251382, 2.236848, 0.278025],
        [0.858483, -1.427231, 0.618598, 0.226342, 2.177488, 0.345569],
      ],
      VIVA50: [
        [0.138191, -1.244106, 2.487706, 0.0847, 0.169979, 0.284645],
        [0.152904, -1.400227, 2.779822, 0.156169, -0.1, 0.315743],
        [0.103683, -1.374946, 2.256917, 0.120502, -0.007672, 0.362199],
      ],
      BNCLASICO400: [
        [0.279546, -1.205065, 0.642054, 0.249542, 2.224035, 0.199945],
      ],
    };
    const hasWedge = (key, stock) => Object.hasOwn(WEDGE, key) && stock === perfilDe(key);
    function measuredCurve(params, original, sub, push, reversal, how, c) {
      const law = curveLaw(params), shift = (reversal ? .30103 : .18) * push;
      const stretch = 1 + (how?.gamma ? how.gamma[c] : .16) * push;
      const dmin = law.dmin + (reversal ? 0 : (how ? how.fog[c] : .03) * Math.max(0, push));
      const range = law.range + (reversal ? how.dmax[c] * Math.max(0, push) : 0);
      const D = x => dmin + (law.D((x + shift) * stretch) - law.dmin) * (range / law.range);
      // La curva medida fija la suma; se mantiene la proporción entre
      // subcapas del perfil anterior a igualdad de cobertura. Solo al
      // tabular. El logit de la media acota las tres inversas.
      const p = x => {
        const n = (D(x) - dmin) / range;
        if (n <= 0 || n >= 1) return x3(clamp(n, 0, 1));
        const t = original.centre + Math.log(n / (1-n)) / original.k;
        const target = original.dmin + n * original.range;
        let a = t + Math.min(...sub.shift), b = t + Math.max(...sub.shift);
        for (let i = 0; i < 25; i++) {
          const m = (a+b) / 2;
          if (original.D(m) < target) a = m; else b = m;
        }
        return original.p((a+b) / 2);
      };
      const [ , t, , a, s, b] = params, area = soft(s-t,b);
      const inv = (v, w) => v + w * Math.log(-Math.expm1(-v/w));
      const exposure = n => {
        if (n <= 0) return X0;
        if (n >= 1) return X1;
        const u = s - t - inv((1-n)*area, b);
        return u > 0 ? clamp((t + inv(u,a))/stretch - shift, X0, X1) : X0;
      };
      return { dmin, range, D, p, exposure };
    }
    function measuredMaterial(reversal, tintes, curves) {
      const base = spec((l, i) => BASES.reduce((s, a, c) => s + a[i]*curves[c].dmin, 0));
      const dye = curveDyes(reversal, tintes).map((b, c) => b.map(x => x * curves[c].range));
      const transmission = n => spec((l, i) => {
        let d = base[i];
        for (let c = 0; c < 3; c++) d += dye[c][i] * (reversal ? 1 - n[c] : n[c]);
        return Math.pow(10, -d);
      });
      return { base, dye, transmission };
    }

    // ── Preparar una película: todo lo que el revelado necesita, ya integrado ──
    // options: { push: −1…2 (empuje), scene: kelvin de la luz de la escena (por defecto, la de la
    //            película), light: 0…4 (la perilla LUZ; solo en color, y manda sobre «scene»),
    //            filter: 0…4 (filtro de color; solo en blanco y negro) }
    function prepare(key, options = {}, stock = perfilDe(key, options.calibracion)) {
      if (!stock) throw new Error('FILM: no conozco la película ' + key);
      const push = clamp(options.push || 0, -1, 2), mono = stock.kind === 'mono', reversal = stock.kind === 'reversal';
      const filter = mono ? clamp(Math.round(options.filter || 0), 0, FILTERS.length - 1) : 0, glass = FILTERS[filter].t;
      const lamp = mono ? 0 : clamp(Math.round(options.light || 0), 0, LIGHTS.length - 1);
      const light = lamp ? LIGHTS[lamp].spd : planck(options.scene || stock.balance), ref = planck(stock.balance);
      const lit = glass ? spec((l, i) => light[i] * glass[i]) : light, shoot = stock.shoot;
      // A · la matriz de exposición: lo que cada capa recibe de cada primario, con el blanco en (1, 1, 1)
      // bajo la luz para la que la película está equilibrada (y a través del filtro, si lo lleva).
      // Un rollo cargado al revés se mide como si estuviera al derecho: de ahí sale su color.
      const expose = stock.sens.map((s, c) => { const white = glass ? dot(ref, glass, s) : dot(ref, s), boost = shoot ? Math.pow(2, shoot.ev || 0) : 1; return BASES.map(b => boost * dot(b, lit, shoot ? shoot.sens[c] : s) / white); });
      const E = mulM(expose, TO_BASES);
      // C · las curvas. El empuje (revelar de más una película expuesta de menos) sube la pendiente,
      // gana sensibilidad (toda la que se le pide, en diapositiva; parte, en negativo: el resto lo pone
      // la copia) y levanta el velo.
      const centre = -stock.gray - (reversal ? 0.30103 : 0.18) * push;    // log10 H del centro de la curva, con el gris medio en 0
      const how = pushOf(stock);
      const original = [0, 1, 2].map(c => layerCurve(stock.dmin[c] + (reversal ? 0 : (how ? how.fog[c] : 0.03) * Math.max(0, push)), stock.dmax[c] + (reversal ? how.dmax[c] * Math.max(0, push) : 0), stock.gamma[c] * (1 + (how && how.gamma ? how.gamma[c] : 0.16) * push), stock.desfase ? centre + stock.desfase[c] : centre, stock.sub || SUB, reversal));
      const wedge = (options[TABLE_FLAGS] || F83).curvas && hasWedge(key, stock) && WEDGE[key];
      const curves = wedge ? original.map((cv, c) => measuredCurve(wedge[mono ? 0 : c], cv, stock.sub || SUB, push, reversal, how, c)) : original;
      // El gris medio expuesto con «ev» pasos de más o de menos, y empujado: su densidad en cada capa.
      const grayAt = ev => curves.map(cv => cv.D(0.30103 * (ev - push)));
      // Lo que la ampliadora corrige al copiar un negativo expuesto de más o de menos (en una
      // diapositiva no hay copia: nada).
      const shiftAt = ev => (reversal ? [0, 0, 0] : grayAt(ev).map((d, c) => (d - grayAt(0)[c]) / curves[c].range));
      const baseExtra = stock.baseD && spec((l, i) => BASES.reduce((d, b, c) => d + stock.baseD[c] * b[i], 0));
      const tintes = stock.tinteNm ? tintesDe(stock.tinteNm) : NEG_DYES;
      const film = { key, stock, push, filter, light: lamp, mono, reversal, E, curves, grayAt, shiftAt, baseExtra, tintes };
      if (wedge) film.curve83 = mono ? {} : measuredMaterial(reversal, tintes, curves);
      if (wedge && !mono) film.curve83.knee = Math.max(...original.map(c => (c.D(.30103 * (1 - push)) - c.dmin) / c.range));
      return film;
    }

    // ── La copia: de la película a la imagen, como tabla ──
    // Para cada terna de densidades (por encima de su mínimo, de 0 a 1 de su recorrido), el color que
    // se acaba viendo. Cada clase de película llega por su camino.
    // La curva de un papel: una logística con el pie acortado (el papel real pasa de blanco a gris en
    // poco recorrido; con una logística pura el blanco de la escena se quedaba en gris claro). Su
    // pendiente (la «gamma» del papel) se mide donde se trabaja: en el gris medio («target»).
    function paperCurve(range, gamma, toe, shoulder, target) {
      const shape = (kk, x) => range * (1 - Math.pow(1 - Math.pow(1 / (1 + Math.exp(-kk * x)), toe), shoulder));
      const slopeAtGray = kk => { let a = -6, b = 6; for (let i = 0; i < 50; i++) { const m = 0.5 * (a + b); if (shape(kk, m) < target) a = m; else b = m; } const x = 0.5 * (a + b); return (shape(kk, x + 0.01) - shape(kk, x - 0.01)) / 0.02; };
      let lo = 0.5, hi = 20;
      for (let i = 0; i < 40; i++) { const kk = 0.5 * (lo + hi); if (slopeAtGray(kk) < gamma) lo = kk; else hi = kk; }
      const kk = 0.5 * (lo + hi);
      return x => shape(kk, x);
    }
    // El contraste que debe tener la copia de un negativo: el de la película —su gamma— por el del
    // papel, algo rebajado por la luz parásita (las densidades de la ficha ya incluyen la máscara).
    const crossOf = film => { const how = pushOf(film.stock), s = film.stock.cross; if (!s && !film.push) return null; return [0, 1, 2].map(k => (s ? s[k] : 1) * (film.push && how.cross ? 1 + how.cross[k] * film.push : 1)); };
    const copyContrast = (film, pgamma) => 0.92 * (1 + 0.16 * film.push) * (film.stock.gamma[0] + film.stock.gamma[1] + film.stock.gamma[2]) / 3 * pgamma * (film.stock.contrast || 1);

    // Negativo de color: su transmisión espectral (tintes + máscara naranja, que se gasta al formarse
    // el tinte, + la plata si no se blanqueó), la luz de la ampliadora a través de él, la exposición de
    // cada capa del papel, la curva del papel, sus tintes, y lo que refleja bajo luz de día. Las luces
    // de la ampliadora se ajustan para que el gris medio del negativo salga gris medio en el papel.
    // Densidad espectral relativa al cero del cabezal. Los flancos de los filtros se solapan:
    // cian absorbe rojo, magenta verde y amarillo azul. La suma vale uno en toda λ, de modo que
    // tres CC iguales son densidad neutra. 10 CC = 0,10 D en la banda plena de cada filtro.
    const HEAD_RED = spec(l => smooth(565, 625, l)), HEAD_GREEN = spec(l => smooth(485, 530, l));
    function copyLamp(lamp, { cyan = 0, magenta = 0, yellow = 0, copy = 0 } = {}) {
      if (!cyan && !magenta && !yellow && !copy) return lamp;
      // COPIA cambia el tiempo (2^pasos) al exponer el papel o el positivo. EXPOSICIÓN alimenta
      // la curva del negativo, antes del grano y del centrado automático de la ampliadora.
      const logLight = copy * Math.log10(2) - yellow / 100;
      const green = (magenta - yellow) / 100, red = (cyan - magenta) / 100;
      return lamp.map((v, i) => v * Math.pow(10, logLight - green * HEAD_GREEN[i] - red * HEAD_RED[i]));
    }
    function negativePrint(film, grade, controls) {
      const { stock, curves } = film, lamp = planck(3200), see = viewer(D65), pgamma = PAPER.gamma.map(g => g * grade), form = stock.paper || PAPER;
      const target = 0.745 - PAPER.dmin;                                 // el gris medio en el papel refleja el 18 %
      const paper = [0, 1, 2].map(k => paperCurve(PAPER.dmax[k] - PAPER.dmin, pgamma[k], form.toe, form.shoulder, target));
      const dyeOf = stock.swap || [0, 1, 2], mask = stock.unmasked ? 0 : MASK, silver = stock.silver || 0;
      const grayN = film.grayAt(0).map((d, c) => (d - curves[c].dmin) / curves[c].range);
      const white = see(spec((l, i) => D65[i]));                          // el papel sin tinte es el blanco de pantalla
      // «gain»: cuánto pesa cada tinte del negativo para el papel (su densidad de copia, que no es la de
      // la ficha). «offset»: las luces de la ampliadora. Se ajustan los dos para que la escala de grises
      // de la escena salga gris en el papel de punta a punta, con el gris medio en el 18 %.
      const gain = [1, 1, 1], offset = [0, 0, 0];
      let base = [1, 1, 1], copyLight = lamp;
      const transmit = (n, factor) => spec((l, i) => {                              // n: densidad de cada capa, de 0 a 1 de su recorrido
        let d = film.baseExtra ? 0.06 + film.baseExtra[i] : 0.06, ag = 0;
        for (let c = 0; c < 3; c++) { const q = dyeOf[c]; d += curves[c].range * factor[q] * (n[c] * film.tintes[q][i] + mask * (1 - n[c]) * NEG_MASK[q][i]); ag += curves[c].range * n[c]; }
        return Math.pow(10, -d - silver * ag / 3);
      });
      const through = film.curve83?.transmission || (n => transmit(n, gain));
      const print = nn => {
        const T = through(nn), dens = [0, 1, 2].map(k => paper[k]((film.curve83 ? gain[k] : 1) * Math.log10(dot(copyLight, T, PAPER.sens[k]) / base[k]) + offset[k]));
        const rgb = see(spec((l, i) => D65[i] * Math.pow(10, -(dens[0] * PAPER.dyes[0][i] + dens[1] * PAPER.dyes[1][i] + dens[2] * PAPER.dyes[2][i]))));
        return [rgb[0] / white[0], rgb[1] / white[1], rgb[2] / white[2]];
      };
      const nAt = ev => film.grayAt(ev).map((d, c) => (d - curves[c].dmin) / curves[c].range);
      const lo = nAt(-1), hi = nAt(1), contrast = copyContrast(film, (pgamma[0] + pgamma[1] + pgamma[2]) / 3);
      const centre = () => { base = PAPER.sens.map(sn => dot(lamp, through(grayN), sn)); const g = print(grayN); for (let k = 0; k < 3; k++) offset[k] += 0.6 * Math.log10(Math.max(1e-4, g[k]) / 0.18) / pgamma[k]; };   // más luz en una capa del papel → más tinte → menos de ese color en la copia
      for (let it = 0; it < 90; it++) {
        centre();
        if (it % 2) {
          const a = print(lo), z = print(hi);
          for (let k = 0; k < 3; k++) { const slope = Math.log10(Math.max(1e-4, z[k]) / Math.max(1e-4, a[k])) / 0.60206; gain[k] = clamp(gain[k] * Math.pow(contrast / Math.max(0.05, slope), 0.5), 0.25, 4); }
        }
      }
      // Capas con contraste distinto (proceso cruzado, película vieja, empuje): el gris medio sigue gris,
      // pero hacia las luces y hacia las sombras cada capa se va por su lado.
      const cross = crossOf(film);
      if (cross) { for (let k = 0; k < 3; k++) gain[k] *= cross[k]; for (let it = 0; it < 40; it++) centre(); }
      if (stock.warm) offset[2] += stock.warm;
      if (stock.cast) for (let k = 0; k < 3; k++) offset[k] += stock.cast[k];
      // Se filtra después de centrar el gris, para que el ajuste manual llegue a la copia.
      copyLight = copyLamp(lamp, controls);
      return { print, grayN, gain, offset, through, transmission: film.curve83?.transmission || (n => transmit(n, [1, 1, 1])) };
    }

    // Copia opcional por lectura del negativo. Tres bandas instrumentales
    // hipotéticas, no las sensibilidades del papel. La base se mide con el
    // mismo iluminante y se resta en densidad, antes de mezclar canales.
    const SCAN = PAPERS.length;
    function scanPrint(film, controls) {
      const ref = negativePrint(film, 1, controls), grayN = ref.grayN;
      const bands = [650, 545, 450].map(nm => spec(l => lobe(l, nm, 15, 15)));
      const norm = bands.map(b => b.reduce((a, x) => a + x, 0));
      const read = n => {
        const spectrum = ref.transmission(n);
        return bands.map((band, i) => dot(band, spectrum) / norm[i]);
      };
      const base = read([0, 0, 0]);
      const density = n => read(n).map((v, i) => Math.log10(base[i] / v));
      // Inversión matricial en torno al gris de la cuña, en densidad
      // relativa al soporte. Una banda de ancho finito se aparta de esta
      // tangente en los extremos, a diferencia de un lector monocromático.
      const center = density(grayN), J = [[], [], []];
      for (let j = 0; j < 3; j++) {
        const lo = grayN.slice(), hi = grayN.slice();
        lo[j] -= 1e-4; hi[j] += 1e-4;
        const a = density(lo), z = density(hi);
        for (let i = 0; i < 3; i++) J[i][j] = (z[i] - a[i]) / 2e-4;
      }
      const matrix = inv3(J);
      const delta = n => mul3(matrix, density(n).map((v, i) => v - center[i]));
      const lower = delta([0,0,0]), upper = delta([1,1,1]);
      const levels = n => delta(n).map((v, i) => {
        const d = v < 0 ? lower[i] : upper[i];
        const residual = (v < 0 ? 0 : 1) - grayN[i] - d;
        return grayN[i] + v + residual * (v/d)**2;
      });
      // Perfil del laboratorio. Carta virtual de tintes de densidad conocida,
      // sin cartas de cámara ni ajustes por película. Curvas y cruces de
      // canales en √RGB. Solo se usa durante la construcción de la LUT 3D.
      const N = 13, grid = new Float32Array(N ** 3 * 3);
      for (let k = 0; k < N**3; k++) {
        const n = [k%N, Math.floor(k/N)%N, Math.floor(k/(N*N))].map(t => t/(N-1));
        const color = ref.print(n);
        for (let i = 0; i < 3; i++) grid[3*k+i] = Math.sqrt(Math.max(0, color[i]));
      }
      const weights = v => {
        const x = clamp(v, 0, 1) * (N - 1), k = Math.min(N - 2, Math.floor(x)), f = x - k;
        const a = -.5*f*(1-f)**2, b = -.5*f*f*(1-f);
        const w = [a, 1-f-2*a+b, f+a-2*b, b];
        // En los extremos prolongar linealmente los dos primeros puntos.
        if (k === 0) { w[1] += 2*a; w[2] -= a; w[0] = 0; }
        if (k === N-2) { w[2] += 2*b; w[1] -= b; w[3] = 0; }
        return { k, w };
      };
      const print = n => {
        const [r, g, b] = levels(n).map(weights);
        let R = 0, G = 0, B = 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
          const w = b.w[j] * g.w[i];
          if (w === 0) continue;
          let p = 3 * (((b.k+j-1)*N + g.k+i-1)*N + r.k-1);
          for (let h = 0; h < 4; h++, p += 3) {
            const t = w * r.w[h];
            if (t !== 0) { R += t*grid[p]; G += t*grid[p+1]; B += t*grid[p+2]; }
          }
        }
        return [R, G, B].map(x => Math.max(0, x)**2);
      };
      // El lector no tiene el velo de reflexión del papel. Reservar un
      // código a cada lado para el tramado y dejar valor y derivada del
      // gris intactos. Los mandos manuales no vuelven a fijar el cero.
      const guide = controls && (controls.cyan || controls.magenta || controls.yellow || controls.copy) ? negativePrint(film, 1) : ref;
      const Y = c => .2126*c[0] + .7152*c[1] + .0722*c[2];
      // Un gris de escena puede caer fuera del eje de la cuña de prueba
      // (por ejemplo a través del dorso del negativo).
      const pivot = develop(film, null, [.18, .18, .18], 0, 0).n;
      const mid = Y(guide.print(pivot)), black = Y(guide.print([0,0,0])), white = Y(guide.print([1,1,1]));
      const low = srgbLight(1/255), high = srgbLight(254/255);
      const laboratory = n => {
        const c = print(n), y = Y(c);
        const top = y > mid, edge = top ? white : black, end = top ? high : low;
        const t = Math.min(1, (y - mid) / (edge - mid));
        const scale = y < black ? low / black : 1 + (end - edge) * t*t / y;
        return c.map(v => v * scale);
      };
      return { print: laboratory, grayN, base, density, matrix, levels };
    }
    // Segunda diferencia centrada en √RGB. El paso h evita una inversión
    // de contraste en la esquina de Nyquist incluso en formatos chicos.
    function scanKernel(upp) {
      const sigma = 3.6, radius = 10, amount = .16; // µm, µm, fracción
      const h = Math.max(1, Math.ceil(2.2 * sigma / upp)), k = 2 * h;
      return { h, k, b: (1 + amount) * sigma ** 2 / (2 * (h * upp) ** 2),
        a: amount * (sigma ** 2 + radius ** 2) / (2 * (k * upp) ** 2) };
    }

    // La copia de proyección: el negativo, a través de la copiadora, sobre el positivo; y el positivo,
    // proyectado con xenón. Se centra igual que una copia en papel (el gris medio al 18 %, la escala de
    // grises gris) con el contraste de sistema de la copia en papel.
    function cinePrint(film, controls) {
      const { stock, curves } = film, lamp = planck(3200), xenon = planck(5900), see = viewer(D65), pgamma = SALA.gamma;
      const target = 0.745 - SALA.dmin[1];
      const paper = [0, 1, 2].map(k => paperCurve(SALA.dmax[k] - SALA.dmin[k], pgamma[k], SALA.toe, SALA.shoulder, target));
      const dyeOf = stock.swap || [0, 1, 2], mask = stock.unmasked ? 0 : MASK, silver = stock.silver || 0;
      const grayN = film.grayAt(0).map((d, c) => (d - curves[c].dmin) / curves[c].range);
      const gate = see(spec((l, i) => xenon[i] * Math.pow(10, -(SALA.dmin[0] * SALA.dyes[0][i] + SALA.dmin[1] * SALA.dyes[1][i] + SALA.dmin[2] * SALA.dyes[2][i]))));   // la ventanilla sin película: el blanco
      const gain = [1, 1, 1], offset = [0, 0, 0];
      let base = [1, 1, 1], copyLight = lamp;
      // (la plata que no se blanqueó dispersa el haz de la copiadora más que los tintes: pesa un 28 % más)
      const through = film.curve83?.transmission || (n => spec((l, i) => {
        let d = film.baseExtra ? 0.06 + film.baseExtra[i] : 0.06, ag = 0;
        for (let c = 0; c < 3; c++) { const q = dyeOf[c]; d += curves[c].range * gain[q] * (n[c] * film.tintes[q][i] + mask * (1 - n[c]) * NEG_MASK[q][i]); ag += curves[c].range * n[c]; }
        return Math.pow(10, -d - 1.28 * silver * ag / 3);
      }));
      const print = nn => {
        const T = through(nn), dens = [0, 1, 2].map(k => SALA.dmin[k] + paper[k]((film.curve83 ? gain[k] : 1) * Math.log10(dot(copyLight, T, SALA.sens[k]) / base[k]) + offset[k]));
        const shown = see(spec((l, i) => xenon[i] * Math.pow(10, -(dens[0] * SALA.dyes[0][i] + dens[1] * SALA.dyes[1][i] + dens[2] * SALA.dyes[2][i]))));
        return [0, 1, 2].map(k => (shown[k] / gate[k] * SALA.tint[k] + SALA.flare) / (1 + SALA.flare));
      };
      const nAt = ev => film.grayAt(ev).map((d, c) => (d - curves[c].dmin) / curves[c].range);
      // (el contraste de sistema, un pelo más que el de la copia en papel: 0,90 × 2,32 en vez de 0,92 × 2,17)
      const lo = nAt(-1), hi = nAt(1), contrast = 0.90 * (1 + 0.16 * film.push) * (stock.gamma[0] + stock.gamma[1] + stock.gamma[2]) / 3 * 2.32 * (stock.contrast || 1);
      const centre = () => { base = SALA.sens.map(sn => dot(lamp, through(grayN), sn)); const g = print(grayN); for (let k = 0; k < 3; k++) offset[k] += 0.6 * Math.log10(Math.max(1e-4, g[k]) / 0.18) / pgamma[k]; };
      for (let it = 0; it < 90; it++) {
        centre();
        if (it % 2) {
          const a = print(lo), z = print(hi);
          for (let k = 0; k < 3; k++) { const slope = Math.log10(Math.max(1e-4, z[k]) / Math.max(1e-4, a[k])) / 0.60206; gain[k] = clamp(gain[k] * Math.pow(contrast / Math.max(0.05, slope), 0.5), 0.25, 4); }
        }
      }
      const cross = crossOf(film);
      for (let k = 0; k < 3; k++) gain[k] *= (cross ? cross[k] : 1) * SALA.split[k];
      for (let it = 0; it < 40; it++) centre();
      if (stock.warm) offset[2] += stock.warm;
      if (stock.cast) for (let k = 0; k < 3; k++) offset[k] += stock.cast[k];
      copyLight = copyLamp(lamp, controls);
      return { print, grayN, gain, offset };
    }

    // Diapositiva: lo que no se reveló en el primer baño es lo que acaba formando tinte (cuanta más
    // luz, menos tinte), y se mira a contraluz. La cantidad de cada tinte es la que deja gris el gris.
    const clearSlide = .03;
    const charge = x => x + clearSlide * Math.expm1(-x / clearSlide);
    const fullSlide = charge(1);
    // El cubo de diapositiva se muestrea en carga de tinte o, con cuña,
    // más cerca del extremo de densidad donde se comprime la exposición.
    // En negativo el extremo sensible es el pie: g(n) crece como
    // una potencia fraccionaria. Muestrear en √n dobla el exponente.
    const gridOf = (film, on) => film.reversal ? (film.curve83 ? 'root' : on ? 'dye' : '')
      : film.curve83 && !film.mono ? 'toe' : '';
    const printAxis = (n, grid) => grid === 'toe' ? Math.sqrt(n) : grid === 'root' ? 1 - Math.sqrt(1 - n)
      : grid ? 1 - charge(1 - n) / fullSlide : n;
    function densityAxis(t, grid) {
      if (!grid || t === 0 || t === 1) return t;
      if (grid === 'root') return t * (2 - t);
      if (grid === 'toe') return t * t;
      let lo = 0, hi = 1;
      for (let i = 0; i < 46; i++) {
        const m = (lo + hi) / 2;
        if (printAxis(m, grid) < t) lo = m; else hi = m;
      }
      return (lo + hi) / 2;
    }
    const packDensity = n => n / (1.001 - n);
    const unpackDensity = r => 1.001 * r / (1 + r);
    function slidePrint(film, smooth = F83.hombro) {
      // («clear»: con luz de sobra la película queda limpia del todo; una logística nunca llega)
      const { stock, curves } = film, see = viewer(D65), gain = [1, 1, 1], dyeOf = stock.swap || [0, 1, 2], flare = 0.003, clear = 0.03;
      // El revelado no se detiene con pendiente finita en el blanco.
      // Integrar 1 − exp(−x/clear) y anclar carga nula y carga total.
      const through = film.curve83 ? n => film.curve83.transmission(n).map((v,i) => v * D65[i])
        : n => {
          const dye = smooth && n.map(v => charge(1 - v) / fullSlide);
          return spec((l, i) => {
            let d = film.baseExtra ? film.baseExtra[i] : 0;
            for (let c = 0; c < 3; c++) {
              const q = dyeOf[c], w = smooth ? dye[c] : Math.max(0, (1 - n[c] - clear) / (1 - clear));
              d += curves[c].range * gain[q] * w * SLIDE_DYES[q][i];
            }
            return D65[i] * Math.pow(10, -d);
          });
        };
      const white = see(through([1, 1, 1]));
      const print = n => { const c = see(through(n)); return [0, 1, 2].map(k => (c[k] / white[k] + flare) / (1 + flare)); };
      const grayN = film.grayAt(0).map((d, c) => (d - curves[c].dmin) / curves[c].range);
      if (film.curve83) return { print, grayN, gain, through, offset: [0, 0, 0] };
      if (stock.gananciaDiapo) {
        // Una diapositiva medida conserva su carga de tinte al variar la exposición del gris.
        for (let k = 0; k < 3; k++) gain[k] = stock.gananciaDiapo[k];
      } else {
        for (let it = 0; it < 80; it++) { const g = print(grayN); for (let k = 0; k < 3; k++) gain[k] = clamp(gain[k] * Math.pow(0.745 / Math.max(0.02, -Math.log10(Math.max(1e-4, g[k]))), 0.8), 0.1, 4); }
        if (stock.tint) for (let k = 0; k < 3; k++) gain[k] *= stock.tint[k];
      }
      return { print, grayN, gain, through, offset: [0, 0, 0] };
    }

    // Blanco y negro: el negativo de plata es neutro; el papel lo vuelve positivo y el virado le da color.
    function monoPrint(film, grade, toner) {
      const { stock, curves } = film, cv = curves[0], tone = TONERS[clamp(Math.round(toner || 0), 0, TONERS.length - 1)], form = stock.paper || BW_PAPER;
      const nAt = ev => film.grayAt(ev).map((d, c) => (d - curves[c].dmin) / curves[c].range);
      const grayN = nAt(0);
      if (film.curve83) {
        // Igual luz, mismo papel de referencia. El negativo mantiene
        // su escala de densidad medida, incluso al aplicar DIR y grano.
        const old = prepare(film.key, { push: film.push, [TABLE_FLAGS]: {} }, stock);
        const ref = monoPrint(old, grade, toner), prev = old.curves[0];
        const matched = n => {
          const a = (n[0] + n[1] + n[2]) / 3;
          return ref.print(x3(a <= 0 ? 0 : a >= 1 ? 1 : (prev.D(cv.exposure(a)) - prev.dmin) / prev.range));
        };
        return { ...ref, print: matched, grayN };
      }
      const pgamma = BW_PAPER.gamma * grade, range = BW_PAPER.dmax * tone.dmax - BW_PAPER.dmin, paper = paperCurve(range, pgamma, form.toe, form.shoulder, 0.745 - BW_PAPER.dmin);
      const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      let gain = 1, offset = 0;
      const print = n => {
        const D = paper(-cv.range * gain * (n[0] + n[1] + n[2]) / 3 + offset), t = D / range;
        return [0, 1, 2].map(k => tone.base[k] * Math.pow(10, -D * (tone.lo[k] + (tone.hi[k] - tone.lo[k]) * t)));
      };
      const lo = nAt(-1), hi = nAt(1), contrast = copyContrast(film, pgamma);
      for (let it = 0; it < 90; it++) {
        offset += 0.6 * Math.log10(Math.max(1e-4, lum(print(grayN))) / 0.18) / pgamma;
        if (it % 2) { const slope = Math.log10(Math.max(1e-4, lum(print(hi))) / Math.max(1e-4, lum(print(lo)))) / 0.60206; gain = clamp(gain * Math.pow(contrast / Math.max(0.05, slope), 0.5), 0.25, 4); }
      }
      return { print, grayN, gain: x3(gain), offset: x3(offset) };
    }

    // En la tabla de copia, recuperar la separación de color que se pierde en el pie
    // de la curva. Fuerza adicional sobre el color de la sombra. 0 deja la tabla
    // anterior, 0.95–1.25 es el intervalo de ajuste. No añade operaciones al sombreador.
    const SHADOW_CHROMA = 1.10;
    function shadowPrint(film, print, encF) {
      if (film.mono || !SHADOW_CHROMA) return print;

      // CIELAB D65 de la copia lineal. El eje gris depende de las tres curvas, el empuje,
      // el papel y el cabezal. Tres densidades iguales no representan siempre un gris.
      const yOf = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const f = t => t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29;
      const inv = t => t > 6 / 29 ? t * t * t : (108 / 841) * (t - 4 / 29);
      const lab = ([r, g, b], y) => {
        const fy = f(y);
        const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
        const fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
        return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
      };
      const endL = 25, endY = inv((endL + 16) / 116);
      const black = print([0, 0, 0]), axis = [lab(black, yOf(black))];
      for (let ev = -16; ev <= 8 && axis[axis.length - 1][0] < endL; ev += 0.25) {
        const n = film.grayAt(ev).map((d, k) => (d - film.curves[k].dmin) / film.curves[k].range);
        const c = print(n), p = lab(c, yOf(c));
        if (p[0] > axis[axis.length - 1][0]) axis.push(p);
      }
      if (axis.length < 2) return print;

      // Al agotar un canal, acortar el vector entero sin recortar por componente.
      const fit = (rgb, delta) => {
        let s = 1;
        for (let k = 0; k < 3; k++) {
          if (delta[k] < 0) s = Math.min(s, -rgb[k] / delta[k]);
          if (delta[k] > 0) s = Math.min(s, (1 - rgb[k]) / delta[k]);
        }
        return rgb.map((v, k) => v + s * delta[k]);
      };
      const linF = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      return n => {
        const rgb = print(n), y = yOf(rgb);
        if (y >= endY || y <= 0 || Math.min(...rgb) < 0 || Math.max(...rgb) > 1) return rgb;
        const [L, a, b] = lab(rgb, y);
        const weight = smooth(0, 3, L - axis[0][0]) * (1 - smooth(19, endL, L));
        if (!weight) return rgb;
        let i = 1;
        while (i < axis.length - 1 && axis[i][0] < L) i++;
        const lo = axis[i - 1], hi = axis[i], t = clamp((L - lo[0]) / (hi[0] - lo[0]), 0, 1);
        let da = a - (lo[1] + t * (hi[1] - lo[1]));
        let db = b - (lo[2] + t * (hi[2] - lo[2]));

        // Cerca del gris ampliar solo la desviación respecto de la cuña. Con señal
        // suficiente, proyectarla sobre el matiz impreso para evitar giros de piel.
        // Limitar la proyección al color presente y dar menos a lo ya saturado.
        const c2 = a * a + b * b, lock = smooth(5, 11, Math.hypot(da, db));
        const radial = clamp((a * da + b * db) / Math.max(1, c2), 0, 1);
        da += lock * (a * radial - da);
        db += lock * (b * radial - db);
        const gain = SHADOW_CHROMA * weight / (1 + c2 / (19 * 19));
        const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
        const dx = 0.95047 * (inv(fx + gain * da / 500) - inv(fx));
        const dz = 1.08883 * (inv(fz - gain * db / 200) - inv(fz));
        // Lab propone el color a L* constante. Como la tabla se interpola en sRGB,
        // quitar de la variación su luma codificada para anclar también el negro.
        const base = rgb.map(encF), target = fit(rgb, mul3(XYZ2RGB, [dx, 0, dz])).map(encF);
        const shift = yOf(target) - yOf(base);
        return fit(base, target.map((v, k) => v - base[k] - shift)).map(linF);
      };
    }

    // Un número de 0 a 1, en media precisión flotante (16 bits: 10 de mantisa), redondeado al más cercano.
    const toHalf = (() => {
      const f = new Float32Array(1), u = new Uint32Array(f.buffer);
      return v => {
        if (!(v > 6.103515625e-5)) return v > 0 ? Math.round(v / 5.960464477539063e-8) : 0;   // (subnormales)
        f[0] = Math.min(v, 65504); const x = u[0], m = x & 0x7fffff, rest = m & 0x1fff;
        let h = ((((x >>> 23) & 0xff) - 112) << 10) | (m >>> 13);
        if (rest > 0x1000 || (rest === 0x1000 && (h & 1))) h++;
        return h;
      };
    })();
    const fromHalf = h => h < 1024 ? h * 2 ** -24 : (1024 + (h & 1023)) * 2 ** ((h >> 10) - 25);
    // F1 · En pantalla leemos sRGB. El factor de la película ancla el gris de
    // la toma anterior sin confundir la sensibilidad con la luz de la escena.
    const srgbLight = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    const codeLight = c => F83.entrada ? srgbLight(c) : c ** 2.2;
    const grayGain = (118 / 255) ** 2.2 / srgbLight(118 / 255);
    const cameraGain = () => F83.entrada ? grayGain : 1;

    // El pie de la copia recibió su color en la escala de exposición previa.
    // Conservar a*, b* a igual código, con la luz de la nueva lectura.
    // Escalar el RGB no conserva el matiz si X,Y,Z cruzan el pie de Lab.
    const printY = c => .2126729*c[0] + .7151522*c[1] + .072175*c[2];
    const codeOf = v => v <= .0031308 ? 12.92*v : 1.055*v**(1/2.4) - .055;
    function confidence(c) {
      const codes = c.map(v => 255*codeOf(v)), mean = (codes[0]+codes[1]+codes[2])/3;
      const T = codes.reduce((s,v) => s+(v-mean)**2, 0);
      return T/(T+1/6);  // 2/12 códigos² tras quitar el eje gris
    }
    function matchLight(c, Y) {
      const f = v => v > 216/24389 ? Math.cbrt(v) : v*841/108 + 4/29;
      const inv = v => v > 6/29 ? v*v*v : (v-4/29)*108/841;
      const [r,g,b] = c, a = f(printY(c)), t = f(Y);
      const X = (.4124564*r + .3575761*g + .1804375*b) / .95047;
      const Z = (.0193339*r + .1191920*g + .9503041*b) / 1.08883;
      const w = confidence(c);
      const out = mul3(XYZ2RGB, [.95047*inv(t+w*(f(X)-a)), Y, 1.08883*inv(t+w*(f(Z)-a))]);
      const room = Math.min(...out.map(v => v < 0 ? Y/(Y-v) : v > 1 ? (1-Y)/(v-Y) : 1));
      return out.map(v => clamp(Y+room*(v-Y), 0, 1));
    }
    function toeWhite(E, ev, push) {
      const gain = 2**(ev-push)*grayGain/.18;
      return E.map(r => 1/Math.max(1e-6, gain*(r[0]+r[1]+r[2])));
    }
    function toeColor(film, H, xe, ev, print, sample, reference, projected) {
      if (!F83.entrada || film.stock.kind !== 'negative') return print;
      const white = toeWhite(film.E, ev, film.push), l = H.map((h,i) => h*white[i]);
      // Como en LUCES, una corona casi monocromática no es una sombra
      // de cámara. No reinterpretar la luz que se añadió en el soporte.
      const M = Math.max(...l), pure = 1-(Math.max(0, Math.min(...l))/Math.max(M, 1e-9))**(1/2.2);
      const weight = (1-smooth(.09, .18, M))*(1-smooth(.65, .85, pure));
      const Y = clamp(printY(print), 0, 1);
      if (!projected && weight < 1) {
        const w = confidence(print);
        print = print.map(v => Y+w*(v-Y));
      }
      if (!(weight > 0)) return print;
      // El baño y el DIR ya están en xe. Conservar su incremento local.
      const shift = film.shiftAt(ev);
      const n = l.map((v,i) => {
        const dx = Math.log10(Math.max(1e-6, codeOf(v)**2.2 / Math.max(1e-9, grayGain*v)));
        return clamp(sample(xe[i]+dx, i)-shift[i], 0, 1);
      });
      const src = reference(n).map(v => clamp(v, 0, 1));
      const target = matchLight(src, Y);
      return print.map((v,i) => v+weight*(target[i]-v));
    }

    // R conserva la respuesta física para sumar exposiciones. G y B vuelven
    // de esa luz al dominio de la toma a EV cero: sRGB(inversa CRF(luz)).
    // El obturador y la horquilla leen a paso constante en raíz de luz.
    function cameraTable(src, out) {
      const inv = new Float64Array(256), pos = new Float64Array(256);
      for (let i = 0, k = 1; i < 256; i++) {
        const x = (i / 255) ** 2;
        while (k < 255 && src[k] < x) k++;
        inv[i] = srgbLight((k - 1 + (x - src[k - 1]) / (src[k] - src[k - 1])) / 255);
        const h = toHalf(src[i]);
        const stored = fromHalf(h);
        pos[i] = 255 * Math.sqrt(stored);
      }
      // En los codos de la CRF hay dos interpolaciones. Proyectar el residuo
      // sobre los dos vecinos realmente leídos, sin invertir ninguna pendiente.
      for (let it = 0; it < 4; it++) for (let j = 1; j < 255; j++) {
        const i = it % 2 ? 255 - j : j, k = Math.min(254, Math.floor(pos[i]));
        const b = pos[i] - k, a = 1 - b;
        const d = .5 * (srgbLight(i / 255) - a * inv[k] - b * inv[k + 1]) / (a * a + b * b);
        if (k) inv[k] = clamp(inv[k] + a * d, inv[k - 1], inv[k + 1]);
        if (k < 254) inv[k + 1] = clamp(inv[k + 1] + b * d, inv[k], inv[k + 2]);
      }
      for (let i = 0; i < 256; i++) {
        out[4*i] = src[i];
        out[4*i+1] = out[4*i+2] = inv[i];
        out[4*i+3] = 1;
      }
    }

    // La luz que llegó a la plata ya está en el negativo. La copia de
    // laboratorio, calibrada antes con c^2.2, conserva su pie en la nueva
    // escala. El virado lee esa misma densidad. No se vuelve a exponer.
    function silverToe(film, print) {
      const cv = film.curves[0], scale = .18 * 2**film.push / grayGain;
      const stop = Math.log10(.09 / scale), end = (cv.D(stop) - cv.dmin) / cv.range;
      return n => {
        const a = (n[0] + n[1] + n[2]) / 3;
        if (a <= 0 || a >= end) return print(n);
        // Inversa de la densidad centrada. Solo al preparar las muestras
        // de la tabla, sin lecturas adicionales en la gráfica.
        let lo = -12, hi = stop;
        const d = cv.dmin + a * cv.range;
        for (let i = 0; i < 36; i++) {
          const mid = (lo + hi) / 2;
          if (cv.D(mid) < d) lo = mid; else hi = mid;
        }
        const x = (lo + hi) / 2, L = scale * 10**x;
        const dx = Math.log10(codeOf(L)**2.2 / (grayGain * L));
        const ref = x + (1 - smooth(.045, .09, L)) * dx;
        return print(x3((cv.D(ref) - cv.dmin) / cv.range));
      };
    }

    // Nivel de laboratorio después de la copia, para todos los grados y virados de FILM.
    // Fijar Y del negro en el tramo lineal de sRGB y conservar el tinte y el gris medio.
    function labBlack(copy) {
      const black = 7 / (255 * 12.92);   // 5–10 códigos sRGB
      const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      const floor = lum(copy([0, 0, 0])), slope = (black - floor) / (0.18 - floor);
      return n => {
        const c = copy(n), y = lum(c);
        if (y >= 0.18) return c;
        const k = 1 + slope * (0.18 - y) / y;
        return [k * c[0], k * c[1], k * c[2]];
      };
    }

    // Acabado de la casa. Se calcula una sola vez en el positivo lineal, al hornear la tabla.
    // SUAVE y NORMAL abren el pie. DURO conserva una pendiente incluso en la silueta.
    function ocasoPrint(copy, grade) {
      const hard = grade > 1, toe = grade < 1 ? 0.35 : 0.85;
      const f = v => v > 216 / 24389 ? Math.cbrt(v) : (841 / 108) * v + 4 / 29;
      const inv = v => v > 6 / 29 ? v * v * v : (108 / 841) * (v - 4 / 29);
      return n => {
        const [r, g, b] = copy(n);
        const fy = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
        const L = 116 * fy - 16;
        const a = 500 * (f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047) - fy);
        const z = 200 * (fy - f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883));
        const low = 1 - smooth(7, 25, L), high = smooth(50, 84, L) * (1 - smooth(84, 100, L));
        const foot = hard ? 1 - 0.93 * low : 1;
        const light = foot * L + (hard ? 1.3 * high : toe * low - 3.5 * high);

        // CIELAB D65. Sin giro en el eje gris ni en los extremos de exposición.
        const C = Math.hypot(a, z), h = (Math.atan2(z, a) * 180 / Math.PI + 360) % 360;
        const m = smooth(4, 17, C) * smooth(7, 20, L) * (1 - smooth(81, 97, L));
        const cold = smooth(183, 227, h) * (1 - smooth(268, 323, h));
        const u = (h + 55) % 360, warm = smooth(0, 62, u) * (1 - smooth(96, 144, u));
        const dark = 1 - smooth(38, 54, L), sun = smooth(34, 65, L);
        // Color de piel y nube se solapan. Reservar el giro grande a los rojos
        // muy saturados y conservar el refuerzo de croma del cálido en las luces.
        const red = Math.max(smooth(44, 62, C), smooth(25, 36, C) * (1 - smooth(76, 90, u)));
        const turn = 5 + red * (6 + 15 * sun);
        const angle = m * ((5 + 4 * dark) * cold - turn * warm) * Math.PI / 180;
        const gain = foot * (1 + m * (cold * (0.13 + 0.08 * dark) + warm * (-0.02 + 0.26 * sun)));
        const cs = Math.cos(angle), sn = Math.sin(angle), t = (light + 16) / 116;
        const x = 0.95047 * inv(t + gain * (a * cs - z * sn) / 500);
        const y = inv(t), zz = 1.08883 * inv(t - gain * (a * sn + z * cs) / 200);

        // Hacia el neutro de igual Y. La norma sexta con un 1 adicional domina
        // a cada excursión relativa y evita un quiebre al tocar la frontera.
        const rgb = mul3(XYZ2RGB, [x, y, zz]);
        if (y <= 0 || y >= 1) return x3(clamp(y, 0, 1));
        let sum = 1;
        for (const v of rgb) {
          const q = (v - y) / (v < y ? y : 1 - y);
          sum += q ** 6;
        }
        const scale = sum ** (-1 / 6);
        return rgb.map(v => clamp(y + scale * (v - y), 0, 1));
      };
    }

    // «grade»: el grado del papel (su contraste): 1 es el normal; menos, suave; más, duro (una
    // diapositiva no lleva papel). «toner»: el virado de la copia en blanco y negro.
    // «half»: la tabla del color va sin redondear a 8 bits (en media precisión flotante, como sRGB): con
    // ocho bits, cada esquina de la tabla ya se llevaba hasta medio escalón y en un degradado gris los
    // tres canales caían en escalones distintos (un temblor de tinte de un cuarto de escalón). El blanco
    // y negro sigue con la suya de siempre.
    // «cine»: la copia de proyección. «cyan», «magenta», «yellow»: el cabezal en CC. «copy»: pasos
    // de exposición de la copia. Los cuatro mandos aplican solo a los negativos de color.
    // Separación de color del laboratorio. Determinar la exposición
    // correspondiente a una densidad del nuevo negativo y conservar la
    // cromaticidad del perfil normal en ella. La luminancia, el grano y la
    // estructura espacial se forman con el material nuevo. Solo al tabular.
    function corresponding(film, previous) {
      const dir = film.stock.dir;
      // xᵢ + ∑ⱼ DIRᵢⱼ Dⱼ(xᵢ) = xeᵢ + ∑ⱼ DIRᵢⱼ Dⱼ(xⱼ).
      // El miembro izquierdo es estrictamente creciente. Se tabula su
      // inversa en el dominio de exposición de la gráfica.
      const N = 2048, at = i => X0 + (X1-X0)*i/N;
      const index = x => clamp((x-X0)*N/(X1-X0), 0, N);
      const sample = (a, x) => {
        const i = Math.min(N-1, Math.floor(x));
        return a[i] + (a[i+1]-a[i])*(x-i);
      };
      const table = curves => curves.map(cv => Float64Array.from({length: N+1}, (_, i) => cv.D(at(i)) - cv.dmin));
      const old = table(previous.curves), now = table(film.curves);
      const invert = values => {
        const lo = values[0], step = (values[N]-lo)/N;
        let k = 0;
        const inv = Float64Array.from({length: N+1}, (_, i) => {
          const x = lo + step*i;
          while (k < N-1 && values[k+1] < x) k++;
          return k + (x-values[k])/(values[k+1]-values[k]);
        });
        return x => sample(inv, clamp((x-lo)/step, 0, N));
      };
      const solve = dir.map((row, c) => invert(Float64Array.from({length: N+1}, (_, i) =>
        at(i) + row[(c+1)%3]*now[(c+1)%3][i] + row[(c+2)%3]*now[(c+2)%3][i])));
      return n => {
        const xe = n.map((v,c) => film.curves[c].exposure(v)), x = xe.map(index);
        for (let it = 0; it < 10; it++) {
          let error = 0;
          for (let h = 0; h < 3; h++) {
            const i = (3-h)%3, j = (i+1)%3, k = (i+2)%3;
            const v = solve[i](xe[i] + dir[i][j]*sample(now[j],x[j]) + dir[i][k]*sample(now[k],x[k]));
            error += Math.abs(v-x[i]); x[i] = v;
          }
          if (error < .0001) break;
        }
        return x.map((t,i) => {
          let v = at(t);
          for (let j = 0; j < 3; j++) if (i !== j) v -= dir[i][j]*(sample(old[j],x[j]) - sample(old[j],t));
          return sample(old[i], index(v))/previous.curves[i].range;
        });
      };
    }
    function matchWedge(film, make, print, switches, cine) {
      const previous = prepare(film.key, { push: film.push, [TABLE_FLAGS]: {} }, film.stock);
      const map = corresponding(film, previous);
      const Y = c => .2126*c[0] + .7152*c[1] + .0722*c[2];
      let projection = Y;
      if (film.reversal) {
        const ref = make(previous);
        // La diapositiva no se centra en la ampliadora. Perfilar la luz
        // de observación por una cuña a pasos enteros y los dos extremos.
        // Se adapta cada primario antes de integrar la luminancia visible.
        const wedge = (f, read) => [x3(0), ...[-2,-1,0,1,2].map(ev => f.grayAt(ev)
          .map((d,i) => (d-f.curves[i].dmin)/f.curves[i].range)), x3(1)].map(n => read(n));
        const src = wedge(film, print), dst = wedge(previous, ref.print);
        const curves = [0,1,2].map(c => {
          const x = src.map(p => p[c]), y = dst.map(p => p[c]);
          const d = x.slice(1).map((v,i) => Math.max(0, y[i+1]-y[i])/(v-x[i]));
          // Media armónica: cada tangente está entre cero y el doble
          // de cada secante vecina. Los tramos son monótonos y C¹.
          const m = x.map((_,i) => i === 0 ? d[0] : i === d.length ? d[i-1]
            : 2*d[i-1]*d[i] / (d[i-1]+d[i] || 1));
          return v => {
            if (v < x[0]) return y[0] * Math.max(0, v/x[0]);
            let i = 0;
            while (i < d.length-1 && v > x[i+1]) i++;
            const h = x[i+1]-x[i], t = clamp((v-x[i])/h, 0, 1);
            return y[i] + t*h*(m[i]+t*(3*d[i]-2*m[i]-m[i+1]+t*(m[i]+m[i+1]-2*d[i])));
          };
        });
        const light = v => Y(v.map((x,i) => curves[i](x)));
        if (switches.positiva && switches.hombro) {
          // Perfil del iluminador entre el gris y el blanco de la cuña.
          // El máximo de la corrección queda en t=16/40. Al estrechar
          // la zona se preserva el contraste entre −1 y +1 pasos reales.
          // En la raíz derecha de la segunda derivada la pendiente es .70.
          const s = 16/40, q = s + Math.sqrt(s*(1-s)/39);
          const bump = t => (t/s)**16 * ((1-t)/(1-s))**24;
          const a = .30*q*(1-q) / ((40*q-16)*bump(q));
          projection = v => {
            const y = light(v);
            return y > .18 && y < 1 ? y + .82*a*bump((y-.18)/.82) : y;
          };
        } else projection = light;
      } else if (switches.positiva && cine) {
        // Perfil del proyector bajo −1 EV. Se mide con la copiadora
        // centrada, sin volver a equilibrarla al mover los filtros.
        const neutral = cine.copy || cine.cyan || cine.magenta || cine.yellow ? cinePrint(film, {}).print : print;
        const patch = (f, show, ev) => Y(show(f.grayAt(ev).map((d,i) => (d-f.curves[i].dmin)/f.curves[i].range)));
        const b = Y(neutral(x3(0))), e = patch(film, neutral, -1);
        const z = patch(film, neutral, -2), target = patch(previous, cinePrint(previous, {}).print, -2);
        if (b < z && z < target && target < e) {
          // g(u) = 1 − (1−u)/(1+a·u(1−u)), creciente, g′(1)=1.
          const x = (z-b)/(e-b), a = (target-z)/((e-target)*x*(1-x));
          projection = v => {
            const y = Y(v), u = (y-b)/(e-b);
            return u > 0 && u < 1 ? e - (e-y)/(1+a*u*(1-u)) : y;
          };
        }
      }
      return { map, previous, light: n => projection(print(n)) };
    }

    // Transportar la corrección de altas luces en coordenadas de exposición
    // equivalentes. Restar el mismo incremento de n a capas de distinta
    // pendiente giraba las pieles. La luz procede de la cuña física, el
    // color de la respuesta habitual a la exposición correspondiente.
    function projectColor(p, read, knee, strength) {
      const n = p.slice(0, 3), over = Math.max(...n) - knee;
      let c = read(n).map(v => clamp(v, 0, 1));
      if (strength > 0 && over > 0) c = keepHue(c, read(n.map(v => Math.max(0, v-over))).map(v => clamp(v, 0, 1)), strength);
      const Y = .2126*c[0] + .7152*c[1] + .0722*c[2];
      // Dos dimensiones cromáticas en la copia a 8 bits: 2/12 códigos²
      // de incertidumbre de cuantización. Conservar la luz al proyectar.
      const code = c.map(v => 255 * (v <= .0031308 ? 12.92*v : 1.055*Math.pow(v, 1/2.4)-.055));
      const m = (code[0]+code[1]+code[2])/3, T = code.reduce((t, v) => t+(v-m)**2, 0);
      const w = T/(T+1/6);
      c = c.map(v => Y + w*(v-Y));
      const scale = Math.min(p[3]*p[3] / Math.max(1e-9, Y), 1 / Math.max(1e-9, ...c));
      return c.map(v => v * scale);
    }
    function projectionTable(film, size, grade, toner, opts, made, image, grid83) {
      const reference = printTable(image.previous, size, grade, toner,
        { ...opts, [TABLE_FLAGS]: { escaner: (opts[TABLE_FLAGS] || F83).escaner } });
      const coord = new Uint16Array(4*size**3), knee = film.curve83.knee;
      // La inversa se hace singular en el velo, por debajo del primer
      // nodo no nulo de la rejilla. Anclar allí solo la cromaticidad.
      const base = film.reversal && image.map([0,0,0]);
      const link = n => {
        const p = image.map(n);
        if (base && Math.max(...n) < clearSlide) {
          const w = smooth(0, clearSlide, Math.hypot(n[0], n[1], n[2]));
          for (let i = 0; i < 3; i++) p[i] = base[i] + w * (p[i] - base[i]);
        }
        return [...p, Math.sqrt(clamp(image.light(n), 0, 1))];
      };
      const axis = Array.from({length: size}, (_,i) => densityAxis(i / (size-1), grid83));
      for (let b = 0, i = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
        const p = link([axis[r],axis[g],axis[b]]);
        for (let j = 0; j < 4; j++) coord[i++] = toHalf(p[j]);
      }
      const project = (n, strength) => projectColor(link(n), reference.print, knee, strength);
      return { size, half: reference.half, data: reference.data, coord, grid83, project, print: n => project(n, 0),
        printRef: n => reference.print(link(n).slice(0,3)),
        grayN: made.grayN, gain: made.gain, offset: made.offset };
    }

    function printTable(film, size = 32, grade = 1, toner = 0, opts = {}) {
      const switches = opts[TABLE_FLAGS] || F83;
      const grid83 = gridOf(film, switches.hombro);
      const make = film => film.mono ? monoPrint(film, grade, toner) : film.reversal ? slidePrint(film, !!switches.hombro) : switches.escaner && opts.escaner ? scanPrint(film, opts) : opts.cine ? cinePrint(film, opts) : negativePrint(film, grade, opts);
      const made = make(film);
      const image = made.print;
      if (film.curve83 && !film.mono) {
        const cine = opts.cine && !(switches.escaner && opts.escaner) ? opts : null;
        return projectionTable(film, size, grade, toner, opts, made, matchWedge(film, make, image, switches, cine), grid83);
      }
      const half = !!opts.half && !film.mono, out = half ? new Uint16Array(size * size * size * 4) : new Uint8Array(size * size * size * 4), n = [0, 0, 0];
      const encF = v => (v <= 0 ? 0 : v >= 1 ? 1 : v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
      const lab = film.mono && (film.key === 'BNFINO100' || film.key === 'BNCLASICO400' || film.key === 'BNORTO80' || film.key === 'BNNOCHE3200');
      const copy = lab ? labBlack(switches.entrada ? silverToe(film, image) : image) : shadowPrint(film, image, encF);
      const print = film.key === 'OCASO400' && !opts.cine ? ocasoPrint(copy, grade) : copy;
      const enc = half ? v => toHalf(encF(v)) : v => Math.round(255 * encF(v)), one = half ? toHalf(1) : 255;
      // monoPrint depende solo de la suma de las tres densidades. A lado 32 bastan 94 muestras.
      const ramp = lab && Array.from({ length: 3 * size - 2 }, (_, i) => {
        const x = i / (3 * (size - 1));
        return print([x, x, x]).map(enc);
      });
      const axis = Array.from({ length: size }, (_,i) => densityAxis(i / (size - 1), grid83));
      for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
        const o = 4 * ((b * size + g) * size + r);
        if (ramp) {
          const c = ramp[b + g + r];
          out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = one;
          continue;
        }
        n[0] = axis[r]; n[1] = axis[g]; n[2] = axis[b];
        const rgb = print(n);
        out[o] = enc(rgb[0]); out[o + 1] = enc(rgb[1]); out[o + 2] = enc(rgb[2]); out[o + 3] = one;
      }
      return { size, half, data: out, print, ...(grid83 ? { grid83 } : {}), grayN: made.grayN, gain: made.gain, offset: made.offset };
    }

    // ── Tablas de una dimensión para el sombreador ──
    // Para log10 H entre X0 y X1 (con el gris medio en 0): la densidad de cada capa (de 0 a 1 de su
    // recorrido) y la desviación de su grano, por micra de lado del punto: la de toda la capa
    // («noise») y, aparte, la de sus cristales gruesos («coarse»: la sub-emulsión rápida) y la de los
    // finos («fine»: la media y la lenta).
    const X0 = -4, X1 = 3.5, XN = 1024;
    function curveTable(film) {
      const { stock, curves, push, reversal } = film, sub = stock.sub || SUB;
      const out = new Float32Array(XN * 4), noise = new Float32Array(XN * 4), coarse = new Float32Array(XN * 4), fine = new Float32Array(XN * 4);
      const qFast = new Float32Array(XN * 4), qMid = new Float32Array(XN * 4);     // qué parte de los cristales gruesos y de los finos forma imagen
      for (let i = 0; i < XN; i++) {
        const x = X0 + (X1 - X0) * i / (XN - 1);
        for (let c = 0; c < 3; c++) {
          const cv = curves[c];
          out[i * 4 + c] = (cv.D(x) - cv.dmin) / cv.range;
          // Grano: los cristales que forman la imagen siguen una ley de Poisson (su varianza es su
          // media), frenada por el solape de las nubes de tinte. En un negativo la imagen la forman los
          // cristales REVELADOS; en una diapositiva, los que el primer baño NO reveló (por eso donde
          // queda limpia —los blancos— no hay grano: ahí no queda nada que forme tinte).
          // La capa azul lleva cristales más grandes y menos numerosos; la roja, algo más grandes.
          // Empujar agranda el grano.
          const p = cv.p(x), size = layerSize(film, c), boost = 1 + 0.8 * Math.max(0, push);
          const part = j => { const q = reversal ? 1 - p[j] : p[j]; return Math.pow(cv.range * sub.share[j], 2) * q * (1 - stock.grain.sat * q) / (stock.grain.rho[j] * size) * boost; };
          const fast = part(0), rest = part(1) + part(2);
          noise[i * 4 + c] = Math.sqrt(fast + rest) / cv.range;                                        // en unidades de «n» (0…1 del recorrido), por micra
          coarse[i * 4 + c] = Math.sqrt(fast) / cv.range; fine[i * 4 + c] = Math.sqrt(rest) / cv.range;
          qFast[i * 4 + c] = reversal ? 1 - p[0] : p[0]; qMid[i * 4 + c] = reversal ? 1 - p[1] : p[1];
        }
        out[i * 4 + 3] = 1; noise[i * 4 + 3] = 1; coarse[i * 4 + 3] = 1; fine[i * 4 + 3] = 1; qFast[i * 4 + 3] = 1; qMid[i * 4 + 3] = 1;
      }
      return { x0: X0, x1: X1, n: XN, density: out, noise, coarse, fine, qFast, qMid };
    }
    // F2 · Discos de Poisson por subemulsión. Un cristal ocupa a = 1/ρ μm².
    // La probabilidad de quedar libre es 1−q = exp(−λa). Los cumulantes
    // integrados sobre una apertura cuadrada son polinomios de borde en
    // d=√a/u. Las filas son los coeficientes de 1, −d, d² para orden 2 y 3,
    // divididos por q(1−q). Cuadratura reproducible, no un ajuste a fotos:
    // node tools/calibra/geometria83.cjs --serie (Chebyshev, λa en 0…10).
    const DISCS = [
      [0.356943, -0.4399854, 0.1688669, -0.037743805, 0.00060501256, 0.0030279609, -0.0011091732, 0.00010613088, 0.000065118061, -0.000031656178, 0.0000046828792, 0.0000013194764, -8.7291691e-7, 1.9213264e-7],
      [0.2023548, -0.28737289, 0.12651816, -0.033649289, 0.0026761416, 0.0019534497, -0.00092766038, 0.00014204, 0.000036480514, -0.000025314691, 0.0000051694607, 5.797707e-7, -6.698449e-7, 1.8572877e-7],
      [0.029324307, -0.04419786, 0.021013971, -0.0061835729, 0.00072113671, 0.00027463513, -0.00016244386, 0.000031200075, 0.0000042359109, -0.000004290709, 0.0000010548264, 3.8611906e-8, -1.099976e-7, 3.5510845e-8],
      [-0.025907297, -0.049817967, 0.20461168, -0.26748097, 0.22819716, -0.14774569, 0.077189194, -0.03352367, 0.012273363, -0.0038031739, 0.00099483581, -0.00021888821, 0.000041115799, -0.0000069527399],
      [-0.046841411, -0.0041386826, 0.1758425, -0.26752068, 0.24697976, -0.16932154, 0.092707369, -0.04194295, 0.015934859, -0.0051100137, 0.0013795329, -0.00031158457, 0.000059161655, -0.0000097650383],
      [-0.01752891, 0.010600629, 0.035976763, -0.06514692, 0.064685574, -0.046615815, 0.026578926, -0.012460002, 0.0048905874, -0.0016172989, 0.00044957174, -0.00010423965, 0.000020110742, -0.000003279471],
    ];
    function discTerm(i, t) {
      const row = DISCS[i];
      let a = 0, b = 0;
      for (let j = row.length - 1; j > 0; j--) {
        const next = 2 * t * a - b + row[j];
        b = a; a = next;
      }
      return row[0] + t * a - b;
    }
    function discMoments(q, d) {
      const t = Math.min(1, -Math.log1p(-q) * .2 - 1), s = d * d * q * (1 - q);
      const v0 = discTerm(0, t), v1 = discTerm(1, t), v2 = discTerm(2, t);
      return {
        variance: s * (v0 - d * (v1 - d * v2)),
        axial: s * d * (.25 * v1 - .5 * d * v2),
        third: s * d * d * (discTerm(3, t) - d * (discTerm(4, t) - d * discTerm(5, t))),
      };
    }
    // Diámetro de lectura de 48 μm, D visual neta 1. Las fichas sin
    // esta medición conservan el área nominal (ver rms83.cjs).
    const grainArea = film => film.key === 'VIVA50' ? (film.curve83 ? 1.420677 : 1.809074) : 1;
    function coverage(film, c, x, upp, scale = grainArea(film)) {
      const { stock, curves, reversal, push } = film, weights = (stock.sub || SUB).share;
      const area = scale * (1 + .8 * Math.max(0, push)) / layerSize(film, c);
      const p = curves[c].p(x);
      let variance = 0, third = 0, axial = 0, average = 0;
      for (let j = 0; j < 3; j++) {
        const d = Math.sqrt(area / stock.grain.rho[j]) / upp, w = weights[j];
        const q = reversal ? 1 - p[j] : p[j], m = discMoments(q, d);
        variance += w * w * m.variance;
        third += w * w * w * m.third;
        axial += w * w * m.axial;
        average += w * p[j];
      }
      const sd = Math.sqrt(variance);
      const skew = (reversal ? -third : third) / Math.max(1e-24, sd * variance);
      // Si Z es normal, √(1−2b²)Z + b(Z²−1) tiene varianza 1 y sesgo 6b−4b³.
      const b = Math.SQRT2 * Math.sin(Math.asin(clamp(skew / Math.SQRT2 / 2, -1, 1)) / 3);
      const r = clamp(axial / Math.max(1e-24, variance * (1 - 2 * b * b)), 0, .49);
      const neighbor = 2 * r / (1 + Math.sqrt(1 - 4 * r * r));
      return { average, sd, skew, b, neighbor };
    }
    // El borde físico 0…1 sesga la distribución si quedan pocos cristales.
    // Integrar el polinomio ya recortado contra la normal estándar. Newton
    // impone los tres primeros momentos solo al construir la tabla.
    let quadrature;
    function boundedGrain({ average, sd, skew, b, neighbor }) {
      let a = Math.sqrt(Math.max(0, 1 - 2 * b * b)), c = 0;
      const lo = -average / sd, hi = (1 - average) / sd, room = Math.min(-lo, hi);
      if (room < 4 && room >= .6) {
        if (!quadrature) quadrature = Float64Array.from({length: 64}, (_, i) => Math.exp(-.5 * ((i - 31.5) * .18) ** 2) * .18 / Math.sqrt(2 * Math.PI));
        for (let it = 0; it < 7; it++) {
          let m = 0, v = 0, s = 0, p0 = 0, p1 = 0, p2 = 0, q0 = 0, q1 = 0, q2 = 0, r0 = 0, r1 = 0, r2 = 0;
          for (let i = 0; i < 64; i++) {
            const z = (i - 31.5) * .18, k = z*z - 1, y = clamp(c + a*z + b*k, lo, hi);
            const p = quadrature[i], q = p*y, r = q*y;
            m += q; v += r; s += r*y;
            if (y === lo || y === hi) continue;
            p0 += p; p1 += p*z; p2 += p*k;
            q0 += q; q1 += q*z; q2 += q*k;
            r0 += r; r1 += r*z; r2 += r*k;
          }
          if (Math.abs(m) + Math.abs(v - 1) + Math.abs(s - skew) < .0001) break;
          const g = q1*r2 - q2*r1, h = q2*r0 - q0*r2, j = q0*r1 - q1*r0;
          const det = p0*g + p1*h + p2*j, V = (1 - v) / 2, S = (skew - s) / 3;
          if (Math.abs(det) < 1e-8) { a = -1; break; }
          c += (-m*g + V*(r1*p2 - r2*p1) + S*(p1*q2 - p2*q1)) / det;
          a += (-m*h + V*(r2*p0 - r0*p2) + S*(p2*q0 - p0*q2)) / det;
          b += (-m*j + V*(r0*p1 - r1*p0) + S*(p0*q1 - p1*q0)) / det;
        }
      }
      if (room >= .6 && a > 0 && a < 4 && Math.abs(b) < 1 && Math.abs(c) < 4)
        return [sd*a, sd*b, sd*c, 1 + neighbor];
      // Límite de ocupación rara: dos estados, −1/t y t, con el mismo
      // sesgo t−1/t. Inversa aproximada de la cola normal para el sorteo.
      if (!(sd > 0)) return [0, 0, 0, 1];
      const t = (Math.hypot(skew, 2) + Math.abs(skew)) / 2;
      const z = Math.sqrt(2 * Math.log1p(t*t));
      const cut = z - (2.515517 + z*(.802853 + z*.010328)) / (1 + z*(1.432788 + z*(.189269 + .001308*z)));
      return skew > 0 ? [-sd/t, sd*t, cut, -1 - neighbor] : [-sd*t, sd/t, -cut, -1 - neighbor];
    }
    // La entrada de esta tabla es la cobertura formada (incluido el
    // borde), no la exposición. La malla cuadrática resuelve los extremos
    // incluso cuando logH para esa cobertura queda fuera de la tabla de D.
    const grainGrid = new WeakMap();
    function coverageExposure(cv, i) {
      const t = i / (XN - 1), n = t < .5 ? 2*t*t : 1 - 2*(1-t)*(1-t);
      const target = cv.dmin + cv.range * n;
      let lo = -32, hi = 32;
      for (let k = 0; k < 26; k++) {
        const x = (lo + hi) / 2;
        if (cv.D(x) < target) lo = x; else hi = x;
      }
      return (lo + hi) / 2;
    }
    function coverageTable(film, upp, reader = false) {
      if (!grainGrid.has(film)) grainGrid.set(film, film.curves.map(cv =>
        Float32Array.from({length: XN}, (_, i) => coverageExposure(cv, i))));
      const grid = grainGrid.get(film), data = new Float32Array(XN * 3 * 4);
      for (let c = 0; c < 3; c++) for (let i = 0; i < XN; i++) {
        const p = coverage(film, c, grid[c][i], upp);
        data.set(reader ? [p.sd,p.b,0,1] : boundedGrain(p), 4 * (c * XN + i));
      }
      return data;
    }

    // La copia se lee sobre una trama a tamaño de foto. Un cambio de
    // tamaño modifica su apertura, no el tamaño de los discos del negativo.
    // K es la MTF de pequeña señal de la última pasada en forma espacial.
    function readKernel(path, width, um, t) {
      const scan = path === 'scan' && scanKernel(um/width);
      const R = scan ? scan.k : path === 'paper' ? Math.ceil(width*PAPER_WALK) : 0;
      const N = 2*R+2, A = new Float64Array(N*N);
      function put(x,y,w) {
        // Polinomio de covarianza de la celda y fracción bilineal.
        w /= 1+t*t;
        for (let j=Math.floor(y); j<=Math.ceil(y); j++) for (let i=Math.floor(x); i<=Math.ceil(x); i++) {
          const p = (j+R)*N+i+R, a = w*(1-Math.abs(x-i))*(1-Math.abs(y-j));
          A[p]+=a; A[p+1]+=t*a; A[p+N]+=t*a; A[p+N+1]+=t*t*a;
        }
      }
      if (scan) {
        const {h,k,b,a} = scan;
        put(0,0,1-4*b+4*a);
        for (const j of [-1,1]) {
          put(h*j,0,b); put(0,h*j,b); put(k*j,0,-a); put(0,k*j,-a);
        }
      } else if (R) {
        // √R·(K∗√R) linealizado es (I+K)/2.
        const d = width*PAPER_WALK;
        put(0,0,.68);
        for (const j of [-1,1]) {
          put(d*j,0,.055); put(0,d*j,.055);
          for (const k of [-1,1]) put(.7071*d*j,.7071*d*k,.025);
        }
      } else put(0,0,1);
      function cov(x,y) {
        let v=0;
        for (let j=0; j<N-y; j++) for (let i=0; i<N-x; i++) v+=A[j*N+i]*A[(j+y)*N+i+x];
        return v;
      }
      const v = cov(0,0);
      return {N,A,cov,v,r:cov(1,0)/v};
    }
    function reducedGrain({N,A}) {
      // 5:2, las dos fases del visor de 1024. La MTF es simétrica.
      const n=N+1, a=new Float64Array(n*n), b=new Float64Array(n*n);
      for (let j=0; j<N; j++) for (let i=0; i<N; i++) for (let y=0; y<2; y++) {
        const p=(j+y)*n+i, z=A[j*N+i]*(y ? .75 : .25);
        a[p]+=.25*z; a[p+1]+=.75*z; b[p]+=.75*z; b[p+1]+=.25*z;
      }
      let v=0,c=0;
      for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
        const p=j*n+i;
        v+=a[p]*a[p]+b[p]*b[p];
        if (i>=3) c+=a[p]*b[p-3];
        if (i>=2) c+=b[p]*a[p-2];
      }
      return {v:v*.5,r:c/v};
    }
    // Solape de dos lecturas desplazadas una distancia d en pasos de
    // copia. Interpolar la autocovarianza limitada a Nyquist (Wiener).
    // El núcleo es simétrico en los ejes: dos direcciones bastan aquí.
    function grainOverlap({N,cov,v},d) {
      const sinc = x => Math.abs(x)<1e-8 ? 1 : Math.sin(Math.PI*x)/(Math.PI*x);
      const axis = (i,x) => i ? sinc(x+i)+sinc(x-i) : sinc(x);
      const h = d*Math.SQRT1_2;
      let s=0;
      for (let i=0; i<N; i++) {
        s+=cov(i,0)*axis(i,d);
        for (let j=0; j<N; j++) s+=cov(i,j)*axis(i,h)*axis(j,h);
      }
      return clamp(.5*s/v,0,1);
    }
    // Las cuatro celdas que se van a redondear tienen la covarianza
    // de la foto. En base de Hadamard sus desviaciones son a,b,b,c.
    // Una reflexión alinea el primer sorteo con la suma 9:3:3:1.
    function grainPhases({v,cov}, reduced) {
      const x=cov(1,0), y=cov(1,1);
      const a=Math.sqrt(v+2*x+y), b=Math.sqrt(v-y), c=Math.sqrt(v-2*x+y);
      const h=[a/2+Math.sqrt(reduced.v),b/4,b/4,c/8];
      const dot=(p,q) => p.reduce((s,x,i)=>s+x*q[i],0);
      const reflect=p => {
        const w=2*dot(p,h)/dot(h,h);
        return h.map((u,i)=>w*u-p[i]);
      };
      return [...reflect([0,b,0,c]),...reflect([0,0,b,c]),...reflect([0,b,b,0])];
    }
    let spot = .5;
    function colorGrain(dose) {
      if (Number.isFinite(dose)) spot = clamp(dose,0,1);
      return spot;
    }
    function grainReader(film, format, width, path, filtered) {
      const um = format.mm*1000, u = um/PRINT_EDGE;
      const t0 = film.E.reduce((s,e,i) => s+coverage(film,i,Math.log10(e[0]+e[1]+e[2]),u).neighbor,0)/3;
      const photo = readKernel(path,PRINT_EDGE,um,t0), small = reducedGrain(photo);
      // Distancia RMS entre dos centros libres en media celda. En OCASO
      // solo, la dosis decide la separación de las tres lecturas.
      const d = (film.key==='OCASO400' ? spot : 1)/Math.sqrt(12);
      const r = grainOverlap(photo,d), theta = Math.sqrt(3*(1-r)/(1+2*r));
      // Sumar las varianzas espaciales de aperturas equivalentes.
      const x = Math.max(0, ((PRINT_EDGE/width)**2-1)/((PRINT_EDGE/1024)**2-1));
      const v = 1/((1-x)/photo.v+x/small.v);
      const f = clamp((v-small.v)/(photo.v-small.v),0,1);
      const rho = small.r+(photo.r-small.r)*f;
      let t = rho/(.5+Math.sqrt(.25-rho*rho)), sd = Math.sqrt(v);
      if (filtered) {
        // La pasada de papel o escáner aún se va a ejecutar.
        if (width===PRINT_EDGE) { t=t0; sd=1; }
        else {
          let a=-.4,b=.9;
          for (let i=0; i<12; i++) {
            const t=(a+b)/2;
            if (readKernel(path,width,um,t).r<rho) a=t; else b=t;
          }
          t=(a+b)/2;
          sd/=Math.sqrt(readKernel(path,width,um,t).v);
        }
      }
      return {u,t,sd,theta,r,rho,v,steps:f,phase:grainPhases(photo,small)};
    }

    // Cuánto del grano comparten las tres capas de una película de color (de 0 a 1 de su varianza).
    // En una película de verdad cada capa tiene sus cristales y su grano es independiente: de cerca,
    // confeti de colores. A tamaño de pantalla eso se lee como ruido de sensor y como un velo claro,
    // no como grano. Las nuestras atan casi todo el grano entre capas —grano de luminancia, como el de
    // la plata— y dejan lo propio de cada capa como color.
    const TIE = 0.86;
    const tieOf = stock => (stock.kind === 'mono' ? 1 : stock.grain.tie == null ? TIE : stock.grain.tie);
    // Lo propio de cada capa es el color del grano, y va a la MISMA escala que el grano (una nube de
    // tinte mide de 2 a 8 micras; en manchas anchas se volvía un moteado pastel, y sin bajar de fuerza
    // con el tamaño, como manda la estadística). El ojo distingue mucho peor el color fino que la luz
    // fina, y el azul-amarillo peor que el rojo-verde: lo que queda de cada eje, [rojo-verde,
    // azul-amarillo]. (Auditoría de Neon; referencia: la sensibilidad al contraste de color de Mullen, 1985.)
    const CSF = { negative: [0.45, 0.28], reversal: [0.58, 0.36], mono: [0, 0] };
    const csfOf = stock => stock.grain.csf || CSF[stock.kind];
    // (v153) Las nubes del grano de color en los formatos grandes. Tres tamaños, en micras de película: el
    // cristal suelto, la nube de tinte y la aglomeración; una película rápida (menos cristales, mayores) las
    // lleva más grandes, con más cristales que destacan («chispa») y más cargadas a lo claro («sesgo»).
    // «fuerza» pone el grano del visor de 35 MM donde estaba; «grueso» y «color», cuánto de cada parte;
    // «apertura», cuánto promedia un punto las nubes que le caben (con 1,3, la foto reducida al tamaño del
    // visor mide lo que el visor); «um», la nube de referencia: la fuerza baja con la raíz del tamaño de
    // la nube y no con el tamaño entero, para que una película rápida siga siendo la de más grano.
    const NUBE = { fuerza: 1.78, grueso: 1, color: 1, apertura: 1.3, um: 27 };
    const cloudOf = stock => {
      // Lados fino, medio y grueso en µm, o estimación a partir de la capa rápida.
      const { nube, rho } = stock.grain;
      const m = nube ? nube[1] : clamp(26.6 * Math.pow(rho[0], -0.158), 22, 32);
      return { um: nube || [0.463 * m, m, 2.22 * m], chispa: 0.48 + 0.024 * (m - 25), sesgo: 0.17 + 0.004 * (m - 25) };
    };

    // ── LUCES (solo color): las luces que la cámara ya recortó, y cómo ruedan hacia el blanco ──
    // Lo que llega de la cámara ya pasó por su propio hombro: lo más claro viene apretado contra el
    // 255. Antes se suponía que todo lo que pasaba del 90 % en su canal MAYOR era un foco: los tres
    // canales se multiplicaban hasta por ocho en ese último 10 %. En una mejilla con luz dura el rojo
    // llega al tope mucho antes que el verde y el azul, y la piel entera brincaba tres pasos: de piel a
    // blanco del papel en una franja, con borde duro y sin color (medido: la piel de 234 a 249 en el
    // rojo pasaba de L 0,80 a L 0,98 y su croma de 0,059 a 0,010). Con LUCES puestas:
    //   · la ampliación se reparte en un hombro largo (el inverso de uno racional: pendiente 1 en la
    //     rodilla y ocho veces en el 255), y se mide por la LUZ del punto, no por su canal mayor: la
    //     piel que recortó el rojo sigue siendo piel; lo blanco de verdad (los tres canales arriba) sigue
    //     llegando a ocho veces —y sigue sangrando su halo—. El mismo factor a los tres canales: el
    //     matiz que dio la cámara no se toca;
    //   · el papel aprieta cada capa por su lado al acercarse a su blanco (la roja primero) y la piel
    //     clara se iba al amarillo: más allá de un paso sobre el gris, el punto conserva la luz y la
    //     pureza que da la copia, pero con el matiz que la misma película le da un poco más abajo.
    // «value» va de 0 (las luces duras de antes, tal cual) a 1 (el hombro más largo). El blanco y
    // negro no lo lleva: su copia sale como siempre. Una diapositiva no tiene copia que se trague la
    // luz de más (pasa a transparente en cuanto le sobra): en ella la ampliación empieza más arriba.
    const LUCES = { negative: 0.7, reversal: 0.7, mono: 0 }, LUCES_KNEE = { negative: [0.79, 0.40], reversal: [0.79, 0.60] }, LUCES_TOP = 8;
    const slideRange = film => F83.positiva && F83.hombro && film.reversal && film.curve83;
    const lucesOf = (film, value) => {
      const L = film.mono ? 0 : clamp(value == null ? LUCES[film.stock.kind] : +value || 0, 0, 1);
      if (!(L > 0)) return null;
      // Conservar la exposición de fábrica de la diapositiva medida.
      // El recorrido por encima de ella abre el último paso de cámara,
      // con la misma tangente al arrancar la extensión.
      const kn = LUCES_KNEE[film.stock.kind], top = LUCES.reversal;
      const extra = slideRange(film) && L > top ? (kn[1] - .5) * ((L-top)/(1-top))**2 : 0;
      const k = kn[0] + (kn[1] - kn[0]) * L - extra, w = (1 - k) / (1 - (1 - k) / (LUCES_TOP - k));
      const knee = film.curve83?.knee ?? Math.max(...film.grayAt(1).map((d, c) => (d - film.curves[c].dmin) / film.curves[c].range));   // (un paso sobre el gris, en la tabla de copia)
      const lu = { L, k, w, look: Math.min(1, 1.5 * L), hue: L * (film.stock.luces && film.stock.luces.hue != null ? film.stock.luces.hue : 1), knee };
      // Compartir las dos lecturas con la óptica, fuera de los datos serializables.
      if (F83.foco) Object.defineProperty(lu, 'lamp', { value: { gain: lampOf, source: lampSource } });
      if (F83.foco && film.stock.kind === 'negative') {
        // Remuestrear el tramo superior en el brillo reconstruido B.
        // u = (B − A)/(8 − A), F = B + (8 − B)·(24u/(21 + 11u))².
        // F'(A) = 1 y F'(B) ≥ 7/16. Al repartir el último paso de luz
        // preservamos la pendiente de la copia cerca del blanco.
        const s = (2 + k) / 3, d = 1 - (s - k) / w, start = k + (s - k) / d;
        lu.foco = [s, start, 21 * (LUCES_TOP - start), LUCES_TOP];
      }
      return lu;
    };
    // cuánto se amplía un punto (RGB lineal tal como lo leyó la cámara)
    // (un color muy puro que la cámara recortó —un neón, una luz de color— sí se mide por su canal mayor:
    //  la piel o un foco cálido rondan 0,4 de pureza; un neón, 0,8 o más. Así la luz de color sigue
    //  sangrando su halo, y la piel no)
    // La luz de banda ancha la determina Y. En los vértices del cubo,
    // una o dos bandas pueden recortarse sin que Y llegue al blanco.
    // Separar la componente primaria, secundaria y neutra del código.
    function lampOf(lu, rgb, code) {
      const M = Math.max(...rgb);
      if (M <= lu.k) return 1;
      const Y = .2126*rgb[0] + .7152*rgb[1] + .0722*rgb[2];
      const b = Math.min(1, M + (Y-M)*lu.look);
      const gain = gainOf(lu, b);
      const c = code || rgb.map(v => Math.max(0, v)**(1/2.2));
      const hi = Math.max(...c), lo = Math.min(...c), mid = c[0]+c[1]+c[2]-hi-lo;
      const p = ((hi-mid)**2 + (mid-lo)**2) / Math.max(1e-12, hi*hi);
      const weight = lu.look * smooth(0, 1, p*p*p);
      if (!weight) return gain;
      // La continuación en EV arranca sin salto de pendiente ni curvatura
      // y llega al tope de tres pasos con tangente horizontal.
      const u = (Math.min(1,M)-lu.k)/(1-lu.k);
      return 2**(Math.log2(gain)*(1-weight) + weight*3*u*u*u*(4-3*u));
    }
    function gainOf(lu, b) {
      const t = b-lu.k;
      if (lu.foco && b > lu.foco[0]) {
        const B = lu.k + t / (1 - t / lu.w), a = B - lu.foco[1], z = 24 * a / (lu.foco[2] + 11 * a);
        return (B + (lu.foco[3] - B) * z * z) / b;
      }
      return t > 0 ? (lu.k + t / Math.max(1e-4, 1 - t / lu.w)) / b : 1;
    }
    const liftOf = (lu, rgb, code) => {
      if (lu.lamp) return lu.lamp.gain(lu, rgb, code);
      const M = Math.max(rgb[0], rgb[1], rgb[2]), pure = code ? 1 - Math.min(...code) / Math.max(1e-6, ...code) : M > 0 ? 1 - Math.pow(Math.min(rgb[0], rgb[1], rgb[2]) / M, 1 / 2.2) : 0, by = lu.look * (1 - smooth(0.65, 0.85, pure));
      const b = Math.min(1, M + (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] - M) * by);
      return gainOf(lu, b);
    };
    // El matiz en el hombro de la copia, en Oklab: la luz y la pureza de «out», el matiz de «ref»
    // (la misma película, más abajo). Si con ese matiz el color se sale de lo que una pantalla enseña,
    // cede lo justo hacia «out» (que siempre cabe): un naranja que ya toca el borde —el rollo al revés—
    // no se deslava por esto.
    const oklabOf = c => { const q = [0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2], 0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2], 0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]].map(v => Math.cbrt(Math.max(0, v))); return [0.2104542553 * q[0] + 0.7936177850 * q[1] - 0.0040720468 * q[2], 1.9779984951 * q[0] - 2.4285922050 * q[1] + 0.4505937099 * q[2], 0.0259040371 * q[0] + 0.7827717662 * q[1] - 0.8086757660 * q[2]]; };
    const rgbOfLab = ([L, a, b]) => { const q = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.2914855480 * b].map(v => v * v * v); return [4.0767416621 * q[0] - 3.3077115913 * q[1] + 0.2309699292 * q[2], -1.2684380046 * q[0] + 2.6097574011 * q[1] - 0.3413193965 * q[2], -0.0041960863 * q[0] - 0.7034186147 * q[1] + 1.7076147010 * q[2]]; };
    // F5 · Una capa por sí sola puede superar la rodilla sin que haya
    // una luz alta. En tal caso la referencia baja pierde las otras dos
    // capas. Ponderar su uso por la exposición conjunta respecto del gris
    // que centrará la ampliadora. En diapositiva no hay recentrado por EV.
    const hueScale = (film, ev) => 2**(film.push - (film.reversal ? 0 : ev));
    function hueOf(film, H, ev, lu) {
      const strength = lu?.hue || 0;
      if (!F83.matiz || !strength || film.key === 'OCASO400') return strength;
      const y = .2126*H[0] + .7152*H[1] + .0722*H[2];
      return strength * smooth(0, 2, y*hueScale(film, ev));
    }
    // F10 · Si o ya está en el borde, intersectar el rayo o→c con el
    // cubo cambia de todo a nada al rozar una cara. Penalizar el exceso en
    // luz con unidad el cambio RMS pedido. Para Δ=c−o y s de 0 a 1 minimizar
    // ⟨Δ²⟩(1−s)² + Σ dist(oᵢ+sΔᵢ,[0,1])². Empezando en 1, solo se pueden
    // desactivar caras. Hay tres y la raíz por tramo es lineal.
    function inGamut(c, o) {
      if (c.every(v => v >= 0 && v <= 1)) return c;
      const d = c.map((v,i) => v-o[i]), q = (d[0]*d[0]+d[1]*d[1]+d[2]*d[2])/3;
      let s = 1;
      for (let j = 0; j < 3; j++) {
        let a = q, b = q;
        for (let i = 0; i < 3; i++) {
          const v = o[i]+s*d[i];
          if (v < 0 || v > 1) {
            a += d[i]*d[i];
            b += d[i]*((v < 0 ? 0 : 1)-o[i]);
          }
        }
        if (b >= s*a) break;
        s = b/a;
      }
      return o.map((v,i) => clamp(v+s*d[i], 0, 1));
    }
    function keepHue(out, ref, strength, gamut = F83.gama) {
      const lo = oklabOf(out), lr = oklabOf(ref), co = Math.hypot(lo[1], lo[2]), cr = Math.hypot(lr[1], lr[2]);
      if (cr < 1e-4) return out;
      const w = strength * Math.min(1, cr / 0.01);
      const c = rgbOfLab([lo[0], lo[1] + (lr[1] / cr * co - lo[1]) * w, lo[2] + (lr[2] / cr * co - lo[2]) * w]), o = out.map(v => clamp(v, 0, 1));
      if (gamut) return inGamut(c, o);
      let s = 1;
      for (let k = 0; k < 3; k++) { if (c[k] > 1) s = Math.min(s, (1 - o[k]) / Math.max(1e-6, c[k] - o[k])); else if (c[k] < 0) s = Math.min(s, o[k] / Math.max(1e-6, o[k] - c[k])); }
      return o.map((v, k) => v + (c[k] - v) * s);
    }

    // La LUT de salida se muestrea a partir del revelado puntual. La
    // gráfica interpola n en 1024 nodos y el positivo en código sRGB,
    // antes de aplicar el matiz. Evaluar en su lugar la ley continua
    // mueve los bordes de gama aunque los nodos sean los mismos.
    const copies = new WeakMap();
    function pointCopy(film, table) {
      const entry = copies.get(table);
      if (entry?.film === film) return entry;
      const { size, grid83, data, coord, half } = table;
      const row = curveTable(film).density;
      for (let i = 0; i < row.length; i++) {
        row[i] = fromHalf(toHalf(grid83 ? Math.fround(packDensity(row[i])) : row[i]));
      }
      const density = (x, c) => {
        const t = clamp((x-X0)/(X1-X0), 0, 1) * (XN-1), k = Math.min(XN-2, Math.floor(t)), j = 4*k+c;
        const n = row[j] + (t-k)*(row[j+4]-row[j]);
        return grid83 ? unpackDensity(n) : n;
      };
      const volume = (src, grid, link) => {
        const a = Float32Array.from(src, half || link ? fromHalf : v => v/255);
        const axis = v => printAxis(clamp(v, 0, 1), grid) * (size-1);
        const low = v => Math.min(size-2, Math.floor(v));
        return n => {
          const [u,v,w] = n.map(axis), i = low(u), j = low(v), k = low(w);
          const x = u-i, y = v-j, z = w-k, p = 4*(i+size*(j+size*k));
          const out = link ? [0,0,0,0] : [0,0,0];
          for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) {
            const t = p + 4*size*(g+size*b), f = (b ? z : 1-z) * (g ? y : 1-y);
            for (let c = 0; c < out.length; c++) out[c] += f*(a[t+c]+x*(a[t+c+4]-a[t+c]));
          }
          return link ? out : out.map(srgbLight);
        };
      };
      const print = volume(data, coord ? '' : grid83, false);
      const result = { film, density, print };
      if (coord) {
        const link = volume(coord, grid83, true);
        result.project = (n, strength) => projectColor(link(n), print, film.curve83.knee, strength);
        result.printRef = n => print(link(n).slice(0,3));
      }
      copies.set(table, result);
      return result;
    }

    // El revelado de UN punto, en JavaScript y sin atajos: la referencia contra la que se mide el
    // sombreador. rgb lineal con el gris medio en 0,18. Devuelve densidades y la imagen (RGB lineal).
    // «luces»: de 0 a 1 (ver LUCES); sin decirla, la de fábrica de esa película.
    function developCode(film, table, code, ev = 0, luces) {
      const sample = F83.lut && table?.size === 32 && table.data && (table.half || film.mono);
      return develop(film, sample ? pointCopy(film, table) : table, code.map(codeLight), ev, luces, code);
    }
    // En plata no hay LUCES. La hipótesis de blanco recortado pide
    // que las tres bandas entren en el último paso de luz a la vez.
    const silverLift = rgb => 1 + 7 * smooth(.5,1,rgb[0]) * smooth(.5,1,rgb[1]) * smooth(.5,1,rgb[2]);
    function develop(film, table, rgb, ev = 0, luces, code) {
      const lu = lucesOf(film, luces);
      const lift = lu ? liftOf(lu, rgb, code) : !code ? 1 : F83.foco && film.mono ? silverLift(rgb)
        : 1 + 7 * smooth(.9, 1, Math.max(...code)) ** 3;
      const gain = Math.pow(2, ev - film.push) / 0.18 * lift * (code ? cameraGain() : 1), H = mul3(film.E, rgb).map(v => Math.max(1e-6, v * gain));
      const x = H.map(v => Math.log10(v));
      // El freno entre capas. La curva de la ficha de cada capa ya trae el freno de un gris (las tres
      // capas con la misma exposición que ella); lo que se añade es la diferencia: cuánto más (o menos)
      // inhibidor sueltan las otras capas por estar expuestas distinto. Por eso un gris no cambia y
      // un color gana pureza.
      const sampled = code && F83.lut && table?.density;
      const d = sampled ? (j, v) => sampled(v,j)*film.curves[j].range
        : (j, v) => film.curves[j].D(v) - film.curves[j].dmin;
      const eff = x.map((v, c) => v - film.stock.dir[c].reduce((s, m, j) => s + m * (d(j, x[j]) - d(j, v)), 0));
      const D = eff.map((v, c) => sampled ? film.curves[c].dmin+d(c,v) : film.curves[c].D(v));
      const shift = film.shiftAt(ev);
      const n = D.map((d, c) => clamp((d - film.curves[c].dmin) / film.curves[c].range - shift[c], 0, 1));
      const strength = hueOf(film, H, ev, lu);
      let print = table?.project ? table.project(n, strength) : table ? table.print(n) : null;
      if (!table?.project && print && strength > 0) {
        const over = Math.max(...n) - lu.knee;
        if (over > 0) print = keepHue(print, table.print(n.map(v => Math.max(0, v - over))), strength, F83.gama && film.key !== 'OCASO400');
      }
      if (code && print && F83.entrada && !film.mono && !film.reversal) {
        const sample = (v,i) => d(i,v) / film.curves[i].range;
        print = toeColor(film, H, eff, ev, print, sample, table.printRef || table.print, table.project);
      }
      return { H, D, n, lift, print };
    }

    return { F83, silverLift, grainReader, colorGrain, toeWhite, toeColor, matchLight, projectColor, lensOf, diffusionOf, RINGS, fresnel, haloBase, haloOf, printAxis, densityAxis, gridOf, packDensity, unpackDensity, corresponding, hasWedge, curveLaw, curveDyes, BASES, SCAN, scanPrint, scanKernel, discMoments, coverage, coverageTable, coverageExposure, boundedGrain, grainArea, codeLight, cameraGain, cameraTable, developCode, CALIBRACION, perfilDe, bandasDe, negativePrint, cinePrint, slidePrint, monoPrint, NEG_DYES, SLIDE_DYES, toHalf, LAM, STOCKS, PAPER, PAPERS, FORMATS, F35, CLOUD, HALO, ringOf, tirOf, innerOf, SCATTER, SCATTER_LAYER, LENS, SCATTER_BIG, SCATTER_MIN, spreadOf, BATH, layerSize, FILTERS, LIGHTS, TONERS, SUB, X0, X1, XN, TIE, tieOf, CSF, csfOf, NUBE, cloudOf, LUCES, lucesOf, liftOf, keepHue, inGamut, hueOf, hueScale, prepare, printTable, curveTable, develop, upsample, planck, viewer, D65, clamp };
  })();

  function tableOptions(id) {
    const [fields, marks = ''] = id.split('@');
    const [key, push, paper, filter, toner, calibracion = 'fabrica', cyan = 0, magenta = 0, yellow = 0, copy = 0] = fields.split(':');
    const escaner = +paper === physics.SCAN;
    const { grade, cine } = physics.PAPERS[escaner ? 1 : +paper];
    return { [TABLE_FLAGS]: { escaner, entrada: marks.includes('E'), positiva: marks.includes('P'), curvas: marks.includes('C'), tablas: marks.includes('T'), hombro: marks.includes('H') }, key, escaner, push: +push, filter: +filter, toner: +toner, calibracion, grade, cine, half: true, cyan: +cyan, magenta: +magenta, yellow: +yellow, copy: +copy };
  }
  function printData(film, options) {
    const { data, coord } = physics.printTable(film, 32, options.grade, options.toner, options);
    return coord ? { data, coord } : { data };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = physics; return; }
  const archiveWorker = typeof window === 'undefined' && self.flipFilmArchiveWorker;
  globalThis.flipFilmPhysics = physics;
  // Este mismo archivo, cargado como hilo aparte, solo calcula la tabla de copia (es lo único lento:
  // medio segundo largo en un teléfono) para que cambiar de película no detenga la cámara.
  if (typeof window === 'undefined' && !archiveWorker) {
    self.onmessage = event => {
      const id = event.data, options = tableOptions(id);
      F83.tablas = options[TABLE_FLAGS].tablas;
      const result = printData(physics.prepare(options.key, options), options);
      self.postMessage({ id, ...result }, result.coord ? [result.data.buffer, result.coord.buffer] : [result.data.buffer]);
    };
    return;
  }

  // ══ EL REVELADO, EN LA GPU ═════════════════════════════════════════════════════════════════════
  // Once pasadas por cuadro (WebGL 2, con destinos de media precisión flotante):
  //   1 · exponer: la cámara, a luz lineal, por la matriz de la película            (tamaño completo)
  //       (en color, con LUCES: lo que la cámara ya recortó, en un hombro largo; ver LUCES en la física)
  //   2 · halación: esa exposición, desenfocada al radio del rebote en la base      (reducida; 4 pasadas)
  //   3 · primer revelado: densidad de cada capa                                    (a la mitad)
  //   4 · el inhibidor se difunde unas micras                                       (a la mitad; 2 pasadas)
  //   4b · el baño: la misma densidad a décimas de milímetro (películas de color)   (reducida; 2 pasadas)
  //   5 · revelado final (con el freno de las capas vecinas y el del baño), grano, ampliadora y soporte
  // En modo vídeo, entre el 1 y el 2 va el obturador (1a): una pasada mide el brillo, tres estiman
  // cuánto se movió cada zona desde el cuadro anterior, y otra reparte la exposición a lo largo de ese
  // movimiento (once lecturas por punto).
  // En cine chico (SÚPER 8 y SÚPER 16) hay dos pasadas más (1b: la emulsión dispersa la luz) y el grano
  // del paso 5 deja de sortearse como estadística: se dibuja cristal a cristal (hasta 63 huecos por punto,
  // cada uno con su cuenta de Poisson) y con su aglomeración. De ½ CUADRO en adelante, en color, esas dos
  // pasadas de dispersión van solo cuando la mancha pasa de 0,38 puntos (en una foto, no en el visor).
  // En la foto de un negativo de color copiado en papel, una pasada más (6: el papel por dentro).
  // El último paso hace por cada punto: 5 lecturas en coma flotante, 21 de las tablas de la película,
  // unos 80 sorteos para el grano (dos tamaños de cristal y las nubes de tinte de cada capa) y la tabla
  // de copia en 3D. En el visor son 786 000 puntos, 24 granos distintos por segundo.
  // Si el teléfono no da destinos flotantes, queda el paso 5 solo, sin halación ni difusión.
  const $ = id => document.getElementById(id);
  // (el hilo de las tablas es este mismo archivo, pedido desde donde se cargó: la página de la cámara o la de ESTUDIO)
  const SELF = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || './film.js';
  const KEY = 'flip.film', NFMT = physics.FORMATS.length - 1;
  const VERT = `#version 300 es
    in vec2 aPos; out vec2 vUv;
    void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;
  // POLVO · motas e hilos sobre el negativo al copiarlo (film-polvo.js entrega la cobertura, 0…1, de cada punto
  // de la foto). Donde tapan, la ampliadora no deja pasar luz y se ve el fondo de la copia: el blanco de ESE papel
  // y ESE virado en un negativo (la tabla de copia en su extremo denso, uPolvoN = 1), el negro en una diapositiva
  // (uPolvoN = 0). Se mezcla en luz, no en códigos. Solo en la foto, nítido, encima del grano y debajo del último
  // tramado. Con POLVO en 0 se usa el programa de siempre: ni una lectura más.
  const POLVO_GLSL = `
    uniform highp sampler2D uPolvo; uniform float uPolvoN;
    vec3 polvoLin(vec3 c) { return mix(c / 12.92, pow((max(c, 0.) + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
    vec3 polvoSrgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
  `;
  const PREFIX = `#version 300 es
    precision highp float; precision highp sampler3D;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uCurves; uniform vec2 uX;                    // tablas de la película; uX = (x0, 1/(x1 − x0))
    vec3 lookup(vec3 x, float row) { vec3 t = clamp((x - uX.x) * uX.y, 0., 1.) * (1023. / 1024.) + .5 / 1024.; return vec3(texture(uCurves, vec2(t.r, row)).r, texture(uCurves, vec2(t.g, row)).g, texture(uCurves, vec2(t.b, row)).b); }
    // (filas de la tabla: densidad, grano, grano grueso, grano fino, y qué parte de los cristales gruesos y de los finos forma imagen)
    const float DENSITY = 1. / 12., NOISE = 3. / 12., COARSE = 5. / 12., FINE = 7. / 12., QFAST = 9. / 12., QMID = 11. / 12.;
    vec3 curve(vec3 x) { return lookup(x, DENSITY); }
    vec3 curveAt(float x) { return texture(uCurves, vec2(clamp((x - uX.x) * uX.y, 0., 1.) * (1023. / 1024.) + .5 / 1024., DENSITY)).rgb; }   // las tres capas con una misma exposición
    vec3 log10v(vec3 v) { return log(max(v, vec3(1e-6))) * .4342944819; }
    `;
  const HEAD = PREFIX + `float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;
  // F8 · No trasladar la misma trama al sumar un tiempo a las dos coordenadas.
  // Un contador por cuadro, independiente de los bits del sitio y de la capa.
  const MOVIE = PREFIX + `precision highp int;
    uniform uint uFrame83;
    float hash(vec2 p) {
      uvec2 q = floatBitsToUint(p);
      q ^= q >> 16u;
      uint h = ((q.x * 1597334677u) ^ (q.y * 3812015801u) ^ uFrame83) * 277803737u;
      h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
      return float((h ^ (h >> 22u)) & 0x00ffffffu) * (1. / 16777216.);
    }`;
  // Reflexión en los dos bordes: una fuente en la última columna no se
  // repite hasta el infinito. El muestreo empieza en el nivel de salida.
  const RAYS = HEAD + `
    uniform sampler2D uH;
    uniform vec3 uCoord[72], uEnergy[7];
    void main() {
      vec3 sum = vec3(0.);
      ${physics.RINGS.map(([, count], g) => {
        const from = physics.RINGS.slice(0, g).reduce((s, a) => s + a[1], 0);
        return `{
          vec3 v = vec3(0.);
          for (int j = ${from}; j < ${from + count}; j++) {
            vec3 a = uCoord[j];
            vec2 uv = 1. - abs(1. - mod(vUv + a.xy, 2.));
            v += textureLod(uH, uv, a.z).rgb;
          }
          sum += uEnergy[${g}] * v;
        }`;
      }).join('\n')}
      o = vec4(sum, 1.);
    }`;
  // Traslado del matiz de la copia sin tocar la luz ni el negativo.
  const MATCH_LIGHT = `
      const vec3 Y83 = vec3(.2126729, .7151522, .072175);
      const vec3 X83 = vec3(.4124564, .3575761, .1804375)/.95047;
      const vec3 Z83 = vec3(.0193339, .1191920, .9503041)/1.08883;
      float confidence(vec3 code) {
        vec3 residual = 255. * (code - dot(code, vec3(1./3.)));
        float T = dot(residual,residual);
        return T/(T+1./6.);
      }
      vec4 labComponents(vec3 c, float Y) {
        vec4 v = vec4(dot(c, vec3(.4124564, .3575761, .1804375))/.95047,
                      dot(c, Y83), dot(c, vec3(.0193339, .1191920, .9503041))/1.08883, Y);
        return mix(v*(841./108.) + 4./29., pow(max(v, 0.), vec4(1./3.)), step(216./24389., v));
      }
      vec3 printComponents(vec2 t, float Y) {
        vec2 xz = vec2(.95047,1.08883) * mix((t-4./29.)*(108./841.), t*t*t, step(6./29.,t));
        vec3 result = mat3(3.2404542,-.9692660,.0556434, -1.5371385,1.8760108,-.2040259,
                            -.4985314,.0415560,1.0572252)*vec3(xz.x,Y,xz.y);
        vec3 room = mix(vec3(Y),vec3(1.-Y),step(vec3(Y),result))/max(abs(result-Y),vec3(1.e-8));
        float k = min(1., min(room.r,min(room.g,room.b)));
        return clamp(Y+k*(result-Y),0.,1.);
      }
      vec3 matchLight(vec3 code, float Y) {
        vec4 f = labComponents(linDe(code), Y);
        return printComponents(f.w + confidence(code)*(f.xz-f.y), Y);
      }`;
  // F6 · En el pie, conservar en la copia la luz de la falda sobre el
  // negro. Solo su parte neutra en exceso del campo uniforme: sobre un
  // plano S=(1−κ)L; con fondo negro y sin retorno de película S=L.
  const FLARE = project => `
        {
          vec3 S = texture(uFlare, vUv).rgb;
          if (uFlareK.y > 0.) S *= S * uFlareK.y;
          vec3 L = H * uFlareWhite;
          float a = min(S.r,min(S.g,S.b))/max(1.e-8,max(L.r,max(L.g,L.b)));
          float t = uFlareK.z * smoothstep(1.-uFlareK.x, 1., a)
                    * (1.-smoothstep(0.,1.,max(H.r,max(H.g,H.b))));
          if (t > 0.) {
            vec3 light = linDe(rgb);
            const vec3 w = vec3(.2126,.7152,.0722);
            float y = dot(w,light);
            ${project ? `vec4 base = textureLod(uLink,vec3(0.),0.);
            float black = base.a * base.a;
            float old = dot(w,linDe(textureLod(uPrint,base.rgb*uPrintAt.x+uPrintAt.y,0.).rgb));
            // La difusión del papel opera en amplitud, √Y. Restar el
            // nivel de cada negro antes de comparar el aporte de luz.
            float root = sqrt(y);
            float amp = root + t*max(0., (sqrt(Y)-sqrt(old)) - (root-base.a));
            float aim = amp*amp;`
              : `float black = dot(w,linDe(textureLod(uPrint,vec3(0.),0.).rgb));
            float aim = y;`}
            light = mix(light,vec3(y),t*max(0.,1.-black/max(1.e-9,y)));
            rgb = srgbDe(light*min(aim/max(y,1.e-9),1./max(1.e-9,max(light.r,max(light.g,light.b)))));
          }
        }`;
  // F10 · Sesgo de la copia en cine chico. Para la componente común
  // de los cristales, dos nodos a ±σ reproducen la media y la varianza.
  // Las dos interpolaciones de grumos1 dejan σ = 1.5·26/35 = 39/35.
  const SMALL_PAPER = `
      float projectedRoot(vec3 n) {
        return texture(uLink, printAxis(clamp(n - uShift, 0., 1.)) * uPrintAt.x + uPrintAt.y).a;
      }
      float paperBias(vec3 center, vec3 qf, vec3 sig, vec3 coarse, vec3 fine) {
        vec3 clump = smoothstep(.06, .32, qf) * (39./35. * uClump.y);
        vec3 b = 1.10 * sig * sig;
        vec3 m = center - b * (1. - center);
        vec3 d = (1. + b) * uTie.x * sqrt(coarse*coarse * (uCry.w*uCry.w + clump*clump) + fine*fine * (uCryF.z*uCryF.z));
        float c = projectedRoot(center), a = projectedRoot(m-d), z = projectedRoot(m+d);
        // La tabla lleva √Y. Pasar su segunda diferencia al código
        // sRGB, proporcional a (√Y)^(5/6) en esta zona del papel.
        float k = .5*(a+z) - c - (z-a)*(z-a)/(48.*max(c,1.e-6));
        return max(0.,k) * (1. - smoothstep(.09,.18,c*c));
      }`;

  const TOE_COLOR = project => `
        vec3 l = H * uWhite;
        float M = max(l.r,max(l.g,l.b));
        float pure = 1. - pow(max(0.,min(l.r,min(l.g,l.b))) / max(M,1.e-9),1./2.2);
        float weight = (1. - smoothstep(.09,.18,M))*(1. - smoothstep(.65,.85,pure));
        vec3 outLin = linDe(rgb);
        float printY = dot(Y83,outLin);
        ${project ? '' : 'outLin = mix(vec3(printY),outLin,confidence(rgb));'}
        if (weight > 0.) {
          vec3 dx = log10v(pow(max(srgbDe(l),0.),vec3(2.2)) / max(uGain83*l, vec3(1.e-9)));
          vec3 q = clamp(n - cleanN + curve(xe + dx) - uShift, 0., 1.);
          ${project ? 'q = texture(uLink, printAxis(q) * uPrintAt.x + uPrintAt.y).rgb;' : ''}
          vec3 ref = texture(uPrint, q * uPrintAt.x + uPrintAt.y).rgb;
          outLin = mix(outLin, matchLight(ref, printY), weight);
        }
        rgb = srgbDe(outLin);`;

  const EXPOSE = `
    uniform sampler2D uSrc; uniform vec4 uCrop; uniform float uMirror, uGain; uniform mat3 uE;
    vec3 exposure(vec2 uv) {
      vec3 c = texture(uSrc, uCrop.xy + vec2(uMirror > .5 ? 1. - uv.x : uv.x, uv.y) * uCrop.zw).rgb;
      vec3 lin = pow(c, vec3(2.2));
      // La cámara del teléfono ya recortó sus luces: lo que llega quemado se supone más brillante de
      // lo que dice (hasta ocho veces: un foco lo es cien), para que la halación tenga de dónde sangrar.
      float over = smoothstep(.9, 1., max(c.r, max(c.g, c.b)));
      lin *= 1. + 7. * over * over * over;
      return max(uE * lin, 0.) * uGain;
    }`;
  // …y con LUCES (solo color; ver LUCES en la física): la ampliación en un hombro largo, medida por la
  // luz del punto. Es otro programa, no una rama del de arriba: con la rama, el compilador de la
  // gráfica reordenaba las cuentas de siempre y un caso de blanco y negro cambiaba un escalón.
  // uLuces = (rodilla, ancho del hombro, cuánto se mide por la luz y no por el canal mayor).
  const EXPOSE_LUCES = EXPOSE.replace('uniform mat3 uE;', 'uniform mat3 uE; uniform vec3 uLuces;').replace(`      float over = smoothstep(.9, 1., max(c.r, max(c.g, c.b)));
      lin *= 1. + 7. * over * over * over;`, `      float m = max(lin.r, max(lin.g, lin.b)), pure = 1. - min(c.r, min(c.g, c.b)) / max(max(c.r, max(c.g, c.b)), 1e-6);
      float b = min(1., m + (dot(lin, vec3(.2126, .7152, .0722)) - m) * uLuces.z * (1. - smoothstep(.65, .85, pure))), t = b - uLuces.x;
      if (t > 0.) lin *= (uLuces.x + t / max(1e-4, 1. - t / uLuces.y)) / b;`);
  // …y con la óptica delante de la película (film-optica.js): otro programa que se compila solo si se usa.
  const withOpt = s => s.replace('uniform mat3 uE;', 'uniform mat3 uE; uniform sampler2D uOpt; uniform vec2 uOptK;').replace('      return max(uE * lin, 0.) * uGain;', '      vec3 sOpt = texture(uOpt, uv).rgb; if (uOptK.y > 0.) sOpt = uOptK.y * sOpt * sOpt; lin = lin * uOptK.x + sOpt;\n      return max(uE * lin, 0.) * uGain;');
  // El mismo lector de altas luces para el negativo, la diapositiva
  // y la extracción de resplandor de la óptica.
  function lampSource(src, lu) {
    if (lu.foco) src = src.replace('uniform vec3 uLuces;', 'uniform vec3 uLuces; uniform vec4 uFoco;');
    const start = src.indexOf('float m = max(lin.r'), end = src.indexOf(' / b;', start);
    if (start < 0 || end < 0) throw Error('FILM: falta la lectura de luces');
    return src.slice(0, start) + `float m = max(lin.r,max(lin.g,lin.b));
      if (m > uLuces.x) {
        float b = min(1.,mix(m,dot(lin,vec3(.2126,.7152,.0722)),uLuces.z));
        float t = b-uLuces.x, gain = 1.;
        ${lu.foco ? `if (b > uFoco.x) {
          float B = uLuces.x + t / (1. - t / uLuces.y), a = B - uFoco.y;
          float z = 24. * a / (uFoco.z + 11. * a);
          gain = (B + (uFoco.w - B) * z * z) / b;
        } else ` : ''}if (t > 0.) gain = (uLuces.x + t / (1. - t / uLuces.y)) / b;
        float hi = max(c.r,max(c.g,c.b)), lo = min(c.r,min(c.g,c.b));
        float mid = c.r+c.g+c.b-hi-lo;
        vec2 bands = vec2(hi-mid,mid-lo)/hi;
        float p = dot(bands,bands), w = uLuces.z * smoothstep(0.,1.,p*p*p);
        float u = (m-uLuces.x)/(1.-uLuces.x);
        lin *= exp2(mix(log2(gain),3.*u*u*u*(4.-3.*u),w));
      }` + src.slice(end+5);
  }
  // Especializar solo las variantes de exposición directa. Con la llave
  // apagada el compilador recibe literalmente el programa anterior.
  const silverLamp = {
    gain: physics.silverLift,
    source: src => src.replace(/float over = smoothstep\([^;]+;/, 'vec3 over = smoothstep(.5, 1., lin);')
      .replace('over * over * over', 'over.r * over.g * over.b'),
  };
  function inputSource(src, lu, white) {
    if (F83.entrada) src = src.replace('pow(c, vec3(2.2))',
      'mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c))');
    if (white) src = white.source(src);
    if (lu?.lamp) src = lampSource(src, lu);
    return src;
  }
  // Las tres pasadas que leen densidad deben interpretar la misma fila.
  // Únicamente la última pasa por el cubo de copia.
  function gridSource(src, grid) {
    if (!grid) return src;
    const coord = grid === 'toe' ? 'return sqrt(n);' : grid === 'root' ? 'return 1. - sqrt(1. - n);'
      : 'vec3 x = 1. - n; return 1. - (x + .03 * (exp(-x / .03) - 1.)) / .97;';
    return src.replace('vec3 curve(vec3 x)', 'vec3 packedCurve(vec3 x)')
      .replace('vec3 curveAt(float x)', 'vec3 packedAt(float x)')
      .replace('vec3 log10v(vec3 v)', `vec3 decodeN(vec3 r) { return 1.001 * r / (1. + r); }
    vec3 curve(vec3 x) { return decodeN(packedCurve(x)); }
    vec3 curveAt(float x) { return decodeN(packedAt(x)); }
    vec3 printAxis(vec3 n) { ${coord} }
    vec3 log10v(vec3 v)`)
      .replaceAll('clamp(n - uShift, 0., 1.) * uPrintAt', 'printAxis(clamp(n - uShift, 0., 1.)) * uPrintAt')
      .replaceAll('max(np - over, 0.) * uPrintAt', 'printAxis(max(np - over, 0.)) * uPrintAt');
  }
  // B · el halo: en blanco y negro, la mancha y su cola (uRing = 0); en color, el anillo del rebote en
  // el soporte: el desenfoque ancho menos uRing del estrecho (ver HALO en la física).
  const HALATION = `
    uniform sampler2D uHalo, uWide; uniform float uRing;
    vec3 halo() { vec3 a = texture(uHalo, vUv).rgb, b = texture(uWide, vUv).rgb; return uRing > 0. ? max((b - uRing * a) / (1. - uRing), 0.) : mix(a, b, .3); }`;
  // Tras compensar/fundir en luz física, volver al revelado de referencia a EV cero.
  // La segunda columna de la LUT está tabulada en sqrt(luz) para resolver las sombras.
  const TO_FILM = `
      float filmLight(float x) {
        float t=sqrt(clamp(x,0.,1.))*(255./256.)+.5/256.;
        return texture(uCrf,vec2(t,.5)).g + max(0.,x-1.);
      }
      vec3 toFilm(vec3 x) { return vec3(filmLight(x.r),filmLight(x.g),filmLight(x.b)); }`;
  // El pie de la cámara a EV cero puede ocultar señal que sí midió la
  // exposición larga. Prolongar la secante de la copia hasta el origen,
  // solo para la luz aportada por la clara, ya registrada y enmascarada.
  function bracketToe(hdr) {
    if (!F83.entrada || !F83.horquilla || !hdr.bright || !(hdr.gainBright > 0 && hdr.gainBright < 1)) return null;
    const g = G.crfRef, end = physics.codeLight(96/255), scale = end / g[96];
    // Una CRF sRGB ya da esa misma luz. Exigir compresión observable
    // (más de un paso de mantisa de media precisión) bajo el ancla.
    for (let i = 1; i < 96; i++) if (scale * g[i] > (1 + 1/1024) * physics.codeLight(i/255)) {
      const t = Math.min(1, -Math.log2(hdr.gainBright));
      return [scale, end, t*t*(3-2*t)];
    }
    return null;
  }
  const bracketSource = src => src
    .replace('uniform float uMirror, uGain, uGainDark', 'uniform vec3 uToe; uniform float uMirror, uGain, uGainDark')
    .replace('vec3 lin = crfOf(cD)', 'vec3 longer = vec3(0.); vec3 lin = crfOf(cD)')
    .replace('lin = mix(lin, linB, wB);', 'longer = wB * linB; lin = mix(lin, linB, wB);')
    .replace('vec3 enPelicula = toFilm(lin);', `vec3 enPelicula = toFilm(lin);
        vec3 toe = min(longer * uToe.x, uToe.y);
        enPelicula += uToe.z * max(vec3(0.), toe - enPelicula);`);

  // (v153) El grano de las películas de color, en los formatos grandes. Va en su propia versión del paso
  // final (las de blanco y negro siguen en la de siempre, letra por letra). Cada tamaño de nube se sortea en
  // una malla de triángulos —sin esquinas que se noten— con la varianza igual en todo punto, y se ancla a
  // la película: mide lo mismo en el visor que en la foto. Cuando la nube es más chica que un punto, el
  // punto ve el promedio de las que le caben (su fuerza baja como baja en un microdensitómetro).
  // «chispa» afila el sorteo (más cristales sueltos que destacan) y «sesgo» lo carga hacia lo claro.
  const GRANO_COLOR = timed => `
      uniform vec3 uGrainPx; uniform vec4 uGrainShape; uniform vec2 uGrainMix;   // lado de la nube fina, media y gruesa, en puntos; (chispa, sesgo, fuerza, apertura); (lo grueso, el color)
      vec2 gnSorteo(vec2 cell, float salt) {
        uvec2 q = uvec2(ivec2(cell) + ivec2(131072)) * uvec2(1597334677u, 3812015801u);
        uint s = uint(floor(salt * 1009.) + 17.) * 747796405u, n = (q.x ^ q.y ^ s${timed ? ' ^ uFrame83' : ''}) * 277803737u;
        n = (n >> ((n >> 28u) + 4u)) ^ n; n *= 277803737u;
        uint a = n ^ (n >> 22u), b = a * 747796405u + 2891336453u;
        b = ((b >> ((b >> 28u) + 4u)) ^ b) * 277803737u; b ^= (b >> 22u);
        return vec2(float(a & 0x00ffffffu), float(b & 0x00ffffffu)) * (1. / 16777216.);
      }
      float gnMuestra(vec2 cell, float salt, float chispa, float sesgo) {
        vec2 u = clamp(gnSorteo(cell, salt), .0005, .9995);
        float g = mix(sqrt(-2. * log(u.x)) * cos(6.2831853 * u.y), log(u.x / (1. - u.x)) * .551329, chispa);
        return (g + sesgo * (g * g - 1.)) * inversesqrt(1. + 2. * sesgo * sesgo);
      }
      float gnNube(vec2 p, float salt, float chispa, float sesgo) {
        const float F2 = .36602540378, G2 = .21132486540;
        vec2 i = floor(p + (p.x + p.y) * F2), x0 = p - i + (i.x + i.y) * G2;
        vec2 i1 = x0.x > x0.y ? vec2(1., 0.) : vec2(0., 1.), x1 = x0 - i1 + G2, x2 = x0 - 1. + 2. * G2;
        vec3 d = max(vec3(.5) - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), 0.), w = d * d;
        return dot(w, vec3(gnMuestra(i, salt, chispa, sesgo), gnMuestra(i + i1, salt, chispa, sesgo), gnMuestra(i + 1., salt, chispa, sesgo))) * inversesqrt(max(dot(w, w), 1e-6));
      }
      float gnCapa(float lado, mat2 giro, float salt, float chispa, float sesgo) {
        float t = smoothstep(.75, 1.45, lado), v = 0.;
        if (t > .001) v += t * gnNube(giro * gl_FragCoord.xy / lado, salt, chispa, sesgo);
        if (t < .999) v += (1. - t) * gnMuestra(floor(gl_FragCoord.xy), salt + 37.3, chispa, sesgo);
        return v * inversesqrt(t * t + (1. - t) * (1. - t)) * lado * inversesqrt(lado * lado + uGrainShape.w);
      }`;
  // Plata en foto completa. El retículo triangular de gnNube tiene área 1/√3
  // por sitio. Dividir p por la raíz cuarta de 3 fija el área física en a².
  const silverNoise = read => read ? 'vec3(germParam(n.r,0).x)' : 'lookup(xe, NOISE)';
  const GRANO_PLATA = read => `vec2 q = p * .759835686;
          float fino = gnNube(mat2(.92387953, .38268343, -.38268343, .92387953) * q, uSeed, 0., 0.);
          float grueso = gnNube(mat2(.92387953, -.38268343, .38268343, .92387953) * q * .43, uSeed + 91., 0., 0.);
          n += ${silverNoise(read)} * uNoise.z * (.8 * fino + .6 * grueso + uSilverMean);`;
  // F2 · Una variación por capa y por sitio. Separamos los dos uniformes
  // de 16 bits de cada contador. Las cuatro lecturas vecinas comparten los
  // sitios de borde, con autocorrelación axial t/(1+t²) y varianza 1.
  const GERM_NORMAL = `
      precision highp int;
      uniform highp uint uGermSeed;
      vec3 germNormal(uvec2 p) {
        uint h = (p.x * 1597334677u) ^ (p.y * 3812015801u) ^ (uGermSeed * 747796405u);
        uvec3 a = (uvec3(h) ^ uvec3(107993u, 210533u, 363887u)) * 277803737u;
        a = ((a >> ((a >> 28u) + 4u)) ^ a) * 277803737u;
        a ^= a >> 22u;
        vec3 u = (vec3(a & 65535u) + .5) / 65536.;
        vec3 v = (vec3(a >> 16u) + .5) / 65536.;
        return sqrt(-2. * log(u)) * cos(6.283185307 * v);
      }`;
  const GERM = GERM_NORMAL + `
      uniform highp sampler2D uGerm;
      uniform vec3 uRadius;
      vec4 germParam(float n, int layer) {
        float a = sqrt(.5 * max(0., min(n, 1.-n)));
        float i = (n < .5 ? a : 1.-a) * 1023.;
        vec4 v = texture(uGerm, vec2((i+.5)/1024., (float(layer)+.5)/3.));
        // Entre los dos regímenes los coeficientes no son interpolables.
        if (abs(v.w) < 1.) v = texelFetch(uGerm, ivec2(int(i+.5),layer),0);
        return v;
      }
      vec3 germNoise(vec3 n) {
        vec4 r = germParam(n.r, 0), g = germParam(n.g, 1), b = germParam(n.b, 2);
        vec3 tag = vec3(r.w, g.w, b.w), t = abs(tag) - 1.;
        uvec2 p = uvec2(gl_FragCoord.xy);
        vec3 z = (germNormal(p) + t * (germNormal(p+uvec2(1,0)) + germNormal(p+uvec2(0,1))
                 + t*germNormal(p+uvec2(1,1)))) / (1. + t*t);
        vec3 A = vec3(r.x,g.x,b.x), B = vec3(r.y,g.y,b.y), C = vec3(r.z,g.z,b.z);
        return mix(mix(A, B, step(C, z)), A*z + B*(z*z-1.) + C, step(0., tag));
      }`;
  // Segmento circular que sobresale de una celda. La cuadratura de un
  // nodo conserva ∫α e ∫α², con α la fracción del disco en la celda vecina.
  // Usar el mismo desplazamiento local del DIR a ambos lados de la frontera.
  const SILVER_EDGE = `
      float silverFree(vec2 d, float shiftH) {
        float h = textureLod(uH, vUv + d, 0.).r;
        float n = curveAt(shiftH + log(max(h,1.e-6)) * .4342944819).r;
        return pow(max(1.-n,1.e-6),.32093891);
      }
      vec3 germEdge(vec3 n, vec3 xe) {
        vec2 d = 1./uRes;
        float free0 = max(1.-n.r,1.e-6);
        float shiftH = xe.r - log(max(textureLod(uH, vUv, 0.).r,1.e-6)) * .4342944819;
        float neighbors = silverFree(vec2(d.x,0.), shiftH) + silverFree(vec2(-d.x,0.), shiftH)
                        + silverFree(vec2(0.,d.y), shiftH) + silverFree(vec2(0.,-d.y), shiftH);
        return vec3(uRadius.r * .66120556 * (4.*free0 - pow(free0,.67906109)*neighbors));
      }`;
  const GERM_EDGE = `
      vec3 neighborFree(vec2 d, vec3 shiftH) {
        vec3 h = textureLod(uH, vUv + d, 0.).rgb;
        vec3 n = curve(shiftH + log10v(h));
        return pow(max(mix(1.-n, n, step(uRadius, vec3(0.))), 1.e-6), vec3(.32093891));
      }
      vec3 germEdge(vec3 n, vec3 xe) {
        vec2 d = 1./uRes;
        vec3 free0 = max(mix(1.-n, n, step(uRadius, vec3(0.))), 1.e-6);
        vec3 shiftH = xe - log10v(textureLod(uH, vUv, 0.).rgb);
        vec3 neighbors = neighborFree(vec2(d.x,0.), shiftH) + neighborFree(vec2(-d.x,0.), shiftH)
                       + neighborFree(vec2(0.,d.y), shiftH) + neighborFree(vec2(0.,-d.y), shiftH);
        return uRadius * .66120556 * (4.*free0 - pow(free0, vec3(.67906109))*neighbors);
      }`;
  // Repetir el último escalón digital de la reducción sin leer píxeles
  // vecinos. Necesario cuando la señal óptica es menor que un código.
  const READ_DITHER = `
      uniform float uSteps;
      vec3 code8(vec3 x, vec2 p) {
        return floor(x+hash(p)+hash(p.yx+19.7)-.5);
      }
      vec3 readDither(vec3 rgb, float seed, mat3 h) {
        vec2 p = gl_FragCoord.xy + seed;
        vec3 x = rgb*255.;
        if (hash(p+11.7)<uSteps) return code8(x,p)/255.;
        // Las cuatro fases se centran en x con las masas 9:3:3:1.
        // Cuantizar antes de integrar. Saturar solo la lectura final.
        x += h*vec3(3.,3.,1.)/16.;
        vec3 a = code8(x,p), b = code8(x-h[0],p+31.);
        vec3 c = code8(x-h[1],p+71.), d = code8(x-h[2],p+97.);
        return floor((9.*a+3.*(b+c)+d)/16.+.5)/255.;
      }`;
  // El modo 1 conserva las tres ocupaciones de F2-a. Para observar la
  // copia, leer a través de la apertura el modo común y los dos oponentes.
  // El negativo y la cuantización usan exactamente los mismos contadores.
  // Si se intercala la MTF, guardar solo la escala en A del paso de copia.
  const GRAIN_SITE = `
        uvec2 p = uvec2(gl_FragCoord.xy);
        float t = uRead.x, norm = 1./(1.+t*t);
        vec3 A = germNormal(p), B = germNormal(p+uvec2(1,0));
        vec3 C = germNormal(p+uvec2(0,1)), D = germNormal(p+uvec2(1,1));
        vec3 z = (A + t*(B+C+t*D))*norm;`;
  const PHASE_MODES = `
      uniform vec3 uRead;  // vecino, desviación, separación de color
      uniform mat3x4 uPhases;
      mat3 phases;
      vec3 phaseColor(vec3 z) {
        return dot(z, vec3(.57735027)) + uRead.z*(z-dot(vec3(.2126729,.7151522,.072175),z));
      }
      float phaseGain;`;
  const PHASE_MATRIX = `mat4x3(phaseColor(z),
          norm*phaseColor(B-t*A+t*(D-t*C)), norm*phaseColor(C-t*A+t*(D-t*B)),
          norm*phaseColor(D-t*(B+C-t*A))) * uPhases`;
  const PRINT_GRAIN = project => `
${PHASE_MODES}
      float filmLight(vec3 n) {
        vec4 a = texture(${project ? 'uLink' : 'uPrint'}, clamp(n - uShift, 0., 1.) * uPrintAt.x + uPrintAt.y);
        float y = ${project ? 'a.a*a.a' : 'dot(Y83, linDe(a.rgb))'};
        return y > 216./24389. ? pow(y, 1./3.) : y*(841./108.)+4./29.;
      }
      vec3 readGrain(vec3 code, vec3 n) {
        vec2 r = germParam(n.r,0).xy, g = germParam(n.g,1).xy, b = germParam(n.b,2).xy;
        vec3 sd = vec3(r.x,g.x,b.x);
        float s = .5 * (filmLight(n+sd) - filmLight(n-sd));
        ${GRAIN_SITE}
        // El tercer cumulante de la suma normalizada lleva 1/(3√3).
        float a = (r.y+g.y+b.y)*.19245009, q = dot(z,vec3(.57735027));
        float zL = sqrt(max(0.,1.-2.*a*a))*q+a*(q*q-1.);
        vec3 f = labComponents(linDe(code),0.).xyz;
        // Los tres modos ortogonales a z solo cambian la fase de 8 bits.
        float slope = 1.31875*sqrt(sqrt(f.y));
        if (f.y<6./29.) {
          float L = (f.y-4./29.)*(108./841.);
          slope = (108./841.)*(L <= .0031308 ? 12.92 : (1.055/2.4)*pow(L,-7./12.));
        }
        phaseGain = 255.*s*slope;
        phases = phaseGain*${PHASE_MATRIX};
        float room = max(0.,min(f.y-4./29.,1.-f.y));
        float y = f.y+uRead.y*clamp(s*zL,-room,room);
        vec2 diff = vec2(dot(X83-Y83,z),dot(Z83-Y83,z));
        vec2 xz = (f.xz-f.y)+y+s*uRead.y*uRead.z*diff;
        float Y = y > 6./29. ? y*y*y : (y-4./29.)*(108./841.);
        return srgbDe(printComponents(xz,Y));
      }`;
  const germSample = `
          vec3 deltaN = germNoise(n);
          n = clamp(n + (uMono>.5 ? deltaN.rrr : deltaN), 0., 1.);`;
  const FRAG = {
    expose: HEAD + EXPOSE + `void main() { o = vec4(exposure(vUv), 1.); }`,
    exposeLuces: HEAD + EXPOSE_LUCES + `void main() { o = vec4(exposure(vUv), 1.); }`,
    exposeOpt: HEAD + withOpt(EXPOSE) + `void main() { o = vec4(exposure(vUv), 1.); }`,
    exposeLucesOpt: HEAD + withOpt(EXPOSE_LUCES) + `void main() { o = vec4(exposure(vUv), 1.); }`,
    // Horquilla en luz lineal (captura.js): funde la toma protegida (luces) y la clara (sombras) en RGBA16F.
    exposeHdr: HEAD + `
      uniform sampler2D uSrc, uSrc2, uCrf, uMask, uRazon; uniform float uHasMask, uHasRazon; uniform vec4 uCrop; uniform vec2 uShiftUv;
      uniform float uMirror, uGain, uGainDark, uGainBright, uHasBright; uniform mat3 uE;
      uniform sampler2D uOpt; uniform vec2 uOptK; uniform float uHasOpt;
      ${TO_FILM}
      vec3 crfOf(vec3 c) {
        vec3 t = clamp(c, 0., 1.) * (255. / 256.) + .5 / 256.;
        return vec3(texture(uCrf, vec2(t.r, .5)).r, texture(uCrf, vec2(t.g, .5)).r, texture(uCrf, vec2(t.b, .5)).r);
      }
      void main() {
        vec2 uvD = uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw;
        vec3 cD = texture(uSrc, uvD).rgb;
        vec3 lin = crfOf(cD) * uGainDark;
        if (uHasBright > .5) {
          vec2 uvB = uvD + uShiftUv;
          if (uvB.x >= 0. && uvB.x <= 1. && uvB.y >= 0. && uvB.y <= 1.) {
            vec3 cB = texture(uSrc2, uvB).rgb;
            // (con campo de razón: la clara se iguala zona por zona, como la reveló el teléfono)
            vec3 linB = crfOf(cB) * (uHasRazon > .5 ? uGainDark / exp2(texture(uRazon, vec2(uvD.x, 1. - uvD.y)).rgb * 8. - 4.) : vec3(uGainBright));
            float wB = 1. - smoothstep(.68, .90, max(cB.r, max(cB.g, cB.b)));
            if (uHasMask > .5) wB *= texture(uMask,vec2(uvD.x,1.-uvD.y)).r;
            lin = mix(lin, linB, wB);
          }
        }
        vec3 enPelicula = toFilm(lin);
        // (la óptica delante de la película se midió sobre la toma oscura: se devuelve a su luz con la misma ganancia)
        if (uHasOpt > .5) { vec3 sOpt = texture(uOpt, vUv).rgb; if (uOptK.y > 0.) sOpt = uOptK.y * sOpt * sOpt; enPelicula = enPelicula * uOptK.x + sOpt * uGainDark; }
        o = vec4(max(uE * enPelicula, 0.) * uGain, 1.);
      }`,
    // Falso color (captura.js): vista de inspección de la luz que entra a la película (solo visor).
    falseColor: HEAD + `
      uniform sampler2D uSrc, uCrf; uniform vec4 uCrop; uniform float uMirror, uCamGain;
      ${TO_FILM}
      vec3 linDe(vec3 c) {
        vec3 t = c * (255. / 256.) + .5 / 256.;
        return vec3(texture(uCrf, vec2(t.r,.5)).r,texture(uCrf,vec2(t.g,.5)).r,texture(uCrf,vec2(t.b,.5)).r);
      }
      void main() {
        vec3 c = texture(uSrc, uCrop.xy + vec2(uMirror > .5 ? 1. - vUv.x : vUv.x, vUv.y) * uCrop.zw).rgb;
        float rawM = max(c.r, max(c.g, c.b));
        float Y = dot(toFilm(linDe(c) * uCamGain), vec3(.2126, .7152, .0722));
        vec3 col = vec3(pow(clamp(Y, 0., 1.), 1. / 2.2) * .78 + .08);
        if (rawM >= .985) col = vec3(.88, .18, .16);
        else if (rawM >= .90 || Y >= .72) col = vec3(.92, .68, .16);
        else if (Y >= .145 && Y <= .225) col = vec3(.32, .68, .44);
        else if (Y <= .015 || rawM <= .06) col = vec3(.22, .34, .68);
        o = vec4(col, 1.);
      }`,
    blur: HEAD + `
      uniform sampler2D uTex; uniform vec2 uStep; uniform float uLod; uniform vec3 uSigma;      // (un ancho por capa)
      void main() {
        vec3 sum = vec3(0.), total = vec3(0.);
        for (int i = -7; i <= 7; i++) { vec3 w = exp(-float(i * i) / (2. * uSigma * uSigma)); sum += w * textureLod(uTex, vUv + float(i) * uStep, uLod).rgb; total += w; }
        o = vec4(sum / total, 1.);
      }`,
    // El obturador (vídeo). Una cámara de cine deja pasar la luz 1/48 de segundo por cuadro: lo que se
    // mueve deja estela. El teléfono expone en milésimas y cada cuadro sale congelado. Aquí se mide
    // cuánto se movió cada zona entre el cuadro anterior y este (tres pasadas, de lo grueso a lo fino)
    // y la exposición se reparte a lo largo de ese camino, en luz lineal y antes de las curvas: una luz
    // que se mueve deja su rastro, como en la película.
    luma: HEAD + `
      uniform sampler2D uTex; uniform vec2 uStep;
      void main() {
        vec3 s = texture(uTex, vUv - uStep).rgb + texture(uTex, vUv + vec2(uStep.x, -uStep.y)).rgb + texture(uTex, vUv + vec2(-uStep.x, uStep.y)).rgb + texture(uTex, vUv + uStep).rgb;
        o = vec4(vec3(log(.02 + dot(s, vec3(1. / 12.)))), 1.);
      }`,
    // Cuánto se movió cada zona: en una ventana de 5 × 5 se busca el desplazamiento que mejor explica el
    // cambio de brillo entre los dos cuadros (el anterior, ya corrido lo que dijo la pasada más gruesa).
    // Donde no hay nada que seguir —una pared lisa— no inventa movimiento: se queda con lo que traía.
    flow: HEAD + `
      uniform sampler2D uNow, uPrev, uInit; uniform vec2 uTexel; uniform float uLod, uHasInit;
      void main() {
        vec2 f0 = uHasInit > .5 ? texture(uInit, vUv).xy : vec2(0.);
        float a = 0., b = 0., c = 0., p = 0., q = 0.;
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
          vec2 at = vUv + vec2(float(i), float(j)) * uTexel;
          float ix = .5 * (textureLod(uNow, at + vec2(uTexel.x, 0.), uLod).r - textureLod(uNow, at - vec2(uTexel.x, 0.), uLod).r);
          float iy = .5 * (textureLod(uNow, at + vec2(0., uTexel.y), uLod).r - textureLod(uNow, at - vec2(0., uTexel.y), uLod).r);
          float it = textureLod(uNow, at, uLod).r - textureLod(uPrev, at - f0, uLod).r;
          a += ix * ix; b += ix * iy; c += iy * iy; p -= ix * it; q -= iy * it;
        }
        a += .02; c += .02;
        vec2 d = clamp(vec2(c * p - b * q, a * q - b * p) / (a * c - b * b), -2., 2.);
        o = vec4(f0 + d * uTexel, 0., 1.);
      }`,
    shutter: HEAD + `
      uniform sampler2D uTex, uFlow; uniform float uAmount, uSeed;
      void main() {
        vec2 f = texture(uFlow, vUv).xy * uAmount; float len = length(f);
        if (len > .08) f *= .08 / len;                                 // (una estela nunca cruza más del 8 % del cuadro)
        float jitter = hash(gl_FragCoord.xy + uSeed);
        vec3 sum = vec3(0.);
        for (int i = 0; i < 11; i++) sum += texture(uTex, vUv + f * ((float(i) + jitter) / 11. - .5)).rgb;
        o = vec4(sum / 11., 1.);
      }`,
    // El mismo obturador, abierto en el instante exacto de un cuadro de cine. La cámara entrega 30
    // cuadros por segundo y el cine 24: el instante de cada cuadro de cine cae entre dos de la cámara.
    // El cuadro de la cámara se corre ENTERO, lo que se movió el conjunto («uGlobal», un solo vector para
    // todo el cuadro; «uLead»: qué parte del paso entre los dos cuadros) y ahí se abre el obturador. Antes
    // cada punto se corría con su propio flujo: donde el flujo se equivoca —el canto de lo que se mueve,
    // lo liso— la imagen se deformaba por secciones, un bamboleo que se notaba al fijarse. Corrida
    // entera no puede deformarse: un barrido de cámara queda a paso parejo y lo que se mueve dentro del
    // cuadro lleva la hora del cuadro de la cámara, con su estela.
    shutterAt: HEAD + `
      uniform sampler2D uTex, uFlow, uGlobal; uniform float uAmount, uSeed, uLead;
      void main() {
        vec2 f = texture(uFlow, vUv).xy * uAmount, at = texture(uGlobal, vec2(.5)).xy * uLead; float len = length(f), far = length(at);
        if (len > .08) f *= .08 / len;                                 // (una estela nunca cruza más del 8 % del cuadro)
        if (far > .012) at *= .012 / far;                              // (ni el corrimiento, más del 1,2 %: lo que se ve de orilla repetida)
        float jitter = hash(gl_FragCoord.xy + uSeed);
        vec3 sum = vec3(0.);
        for (int i = 0; i < 11; i++) sum += texture(uTex, vUv - at + f * ((float(i) + jitter) / 11. - .5)).rgb;
        o = vec4(sum / 11., 1.);
      }`,
    // El movimiento del conjunto: un solo vector. Si casi todo el cuadro se mueve a la vez y hacia el
    // mismo lado (la cámara barre), es la media de lo que se mueve; si se mueve solo una parte (alguien
    // que pasa, una mano) o cada cosa por su lado, es cero. Entra y sale suave, sin saltos.
    conjunto: HEAD + `
      uniform sampler2D uFlow;
      void main() {
        vec2 sum = vec2(0.); float mag = 0., n = 0.;
        for (int y = 0; y < 6; y++) for (int x = 0; x < 8; x++) {
          vec2 f = texture(uFlow, (vec2(float(x), float(y)) + .5) / vec2(8., 6.)).xy; float l = length(f);
          if (l > .0012) { sum += f; mag += l; n += 1.; }
        }
        float share = n / 48., agree = n > 0. ? length(sum) / max(mag, 1e-6) : 0.;
        vec2 g = n > 0. ? sum / n : vec2(0.);
        o = vec4(g * smoothstep(.4, .6, share) * smoothstep(.75, .92, agree), 0., 1.);
      }`,
    first: HEAD + HALATION + `
      uniform sampler2D uH; uniform vec3 uK;
      void main() { o = vec4(curve(log10v(mix(textureLod(uH, vUv, 1.).rgb, halo(), uK))), 1.); }`,
    final: (simple, luces, opt, adj, grano, plata, polvo, germs, diffuse, project, toe, reader, resized, silver, gamut, tone, flare, timed, smallPaper) => (timed ? MOVIE : HEAD) + (simple ? (opt ? withOpt(luces ? EXPOSE_LUCES : EXPOSE) : (luces ? EXPOSE_LUCES : EXPOSE)) : HALATION + 'uniform sampler2D uH, uSpread, uBath; uniform float uEdge;') + (adj?.uniforms || '') + (diffuse ? 'uniform vec2 uDiffusion;' : '') + (polvo ? POLVO_GLSL : '') + `
      uniform sampler3D uPrint;${project ? ' uniform sampler3D uLink;' : ''} uniform vec3 uK, uRange, uShift, uNoise;   // uNoise = (¿grano?, lado del grumo en puntos, 1/lado en micras)
      uniform vec2 uSeeds;   // x: tramado de salida, y: grano del negativo
      uniform vec3 uDirR, uDirG, uDirB; uniform float uMode, uMono, uDither, uHalfOut; uniform vec2 uRes, uTie, uCsf, uPrintAt;   // uPrintAt: cómo leer la tabla de copia de N lados ((N − 1)/N, 1/2N)   // uTie.x = raíz de lo que comparten las capas; uCsf = cuánto color fino queda (rojo-verde, azul-amarillo)
      // El color del grano: lo que cada capa tiene de propio, sin su parte de luz (esa ya la lleva el grano compartido).
      vec3 colorDe(vec3 v) { const vec3 LUMA = vec3(.2126, .7152, .0722); vec3 ch = (v - dot(LUMA, v)) * vec3(uCsf.x, uCsf.x, uCsf.y); return ch - dot(LUMA, ch); }
      // Cine chico: los cristales, uno por uno. uCry = (radio de la nube gruesa en puntos, nubes por celda,
      // signo, fuerza); uCryF = lo mismo para la fina (radio, nubes por celda, fuerza); uMc y uMf = cuántos
      // cristales caben en una celda de cada capa si todos forman imagen. Con uCry.x en 0, apagado.
      uniform vec4 uCry; uniform vec3 uCryF, uMc, uMf; uniform vec2 uClump;   // uClump = (escala del grumo, fuerza): la aglomeración de los cristales
      // Cuántos cristales forman imagen en un hueco, cuando se esperan «m»: una ley de Poisson, sorteada
      // con el número «u» del hueco (el mismo para las tres capas: comparten cristal). Hasta cuatro se
      // cuentan uno a uno; con más, ya da igual contarlos que estimarlos.
      vec3 conteo(vec3 m, float u) {
        float z = log(u / (1. - u)) * .5513;
        vec3 many = max(vec3(0.), floor(m + sqrt(m) * z + .5));
        if (min(m.r, min(m.g, m.b)) >= 4.) return many;                 // (lo denso no paga la cuenta uno a uno)
        vec3 pr = exp(-m), cdf = pr, k = vec3(0.);
        for (int i = 1; i <= 10; i++) { k += step(cdf, vec3(u)); pr *= m / float(i); cdf += pr; }
        return mix(k, many, step(4., m));
      }
      // La película, vista de cerca: el plano se reparte en celdas del tamaño de una nube; cada celda
      // tiene unos huecos con sitio fijo (sorteado), y en cada hueco hay tantos cristales como dicte la
      // exposición de ESTE punto. Cada cristal deja una nube redonda. Donde llegó poca luz se ven sueltos;
      // donde llegó mucha, se enciman. Devuelve cuánto se aparta de su media (en lo denso, desviación 1).
      vec3 cristales(vec2 frag, float radius, float slots, vec3 perCell, vec3 q, float salt) {
        vec2 p = frag / radius, cell = floor(p);
        vec3 full = max(perCell * q, vec3(1e-4)), m = full / slots, sum = vec3(0.);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = cell + vec2(float(i), float(j));
          for (float s = 0.; s < slots; s += 1.) {
            vec2 at = c + vec2(hash(c + salt + s * 7.31), hash(c.yx + salt + 3.7 + s * 5.17)) - p;
            float r2 = dot(at, at);
            // (lo que cuenta es cuánto se aparta cada hueco de lo esperado: así el sitio de los huecos,
            //  que es fijo, no añade un moteado propio cuando hay muchos cristales en cada uno)
            if (r2 < 1.) { float k = 1. - r2; sum += (conteo(m, clamp(hash(c * 1.37 + salt + 11.3 + s * 3.91), 1e-4, .9999)) - m) * k * k; }
          }
        }
        return sum / sqrt(full * .6283185);
      }
      vec3 gauss(vec2 cell, float salt) {
        vec3 a = vec3(hash(cell + salt), hash(cell + salt + 17.3), hash(cell + salt + 41.9)), b = vec3(hash(cell.yx + salt + 5.1), hash(cell.yx + salt + 23.7), hash(cell.yx + salt + 67.2));
        return sqrt(-2. * log(max(a, vec3(1e-4)))) * cos(6.2831853 * b);
      }
      // ruido en grumos: el valor de cada esquina de la celda, mezclado con suavidad (1,5 devuelve la fuerza que la mezcla quita)
      vec3 grumos(vec2 p, float salt) {
        vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
        return mix(mix(gauss(i, salt), gauss(i + vec2(1., 0.), salt), f.x), mix(gauss(i + vec2(0., 1.), salt), gauss(i + vec2(1., 1.), salt), f.x), f.y) * 1.5;
      }
      // (lo mismo, un solo canal —el primero de «gauss»—: un tercio de la cuenta)
      float gauss1(vec2 cell, float salt) { return sqrt(-2. * log(max(hash(cell + salt), 1e-4))) * cos(6.2831853 * hash(cell.yx + salt + 5.1)); }
      float grumos1(vec2 p, float salt) {
        vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
        return mix(mix(gauss1(i, salt), gauss1(i + vec2(1., 0.), salt), f.x), mix(gauss1(i + vec2(0., 1.), salt), gauss1(i + vec2(1., 1.), salt), f.x), f.y) * 1.5;
      }
      ${germs ? GERM + (simple ? '' : silver ? SILVER_EDGE : GERM_EDGE) + (silver && plata ? GRANO_COLOR(timed) : '') : grano || plata ? GRANO_COLOR(timed) : ''}${plata ? 'uniform float uSilverMean;' : ''}
      // LUCES: el matiz en el hombro de la copia (ver «keepHue» en la física). uMatiz = (fuerza, rodilla en la tabla).
      uniform vec2 uMatiz;${tone ? ' uniform float uHueScale;' : ''}
      vec3 linDe(vec3 c) { return mix(c / 12.92, pow((max(c, 0.) + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
      vec3 srgbDe(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      ${flare ? 'uniform highp sampler2D uFlare; uniform vec3 uFlareK, uFlareWhite;' : ''}${toe ? 'uniform vec3 uWhite; uniform float uGain83;' : ''}${smallPaper ? SMALL_PAPER : ''}${toe || reader ? MATCH_LIGHT : ''}${reader ? PRINT_GRAIN(project) : ''}${resized ? READ_DITHER : ''}vec3 oklab(vec3 c) {
        vec3 q = pow(max(vec3(dot(c, vec3(.4122214708, .5363325363, .0514459929)), dot(c, vec3(.2119034982, .6806995451, .1073969566)), dot(c, vec3(.0883024619, .2817188376, .6299787005))), 0.), vec3(1. / 3.));
        return vec3(dot(q, vec3(.2104542553, .7936177850, -.0040720468)), dot(q, vec3(1.9779984951, -2.4285922050, .4505937099)), dot(q, vec3(.0259040371, .7827717662, -.8086757660)));
      }
      vec3 rgbDeLab(vec3 l) {
        vec3 q = vec3(dot(l, vec3(1., .3963377774, .2158037573)), dot(l, vec3(1., -.1055613458, -.0638541728)), dot(l, vec3(1., -.0894841775, -1.2914855480))); q = q * q * q;
        return vec3(dot(q, vec3(4.0767416621, -3.3077115913, .2309699292)), dot(q, vec3(-1.2684380046, 2.6097574011, -.3413193965)), dot(q, vec3(-.0041960863, -.7034186147, 1.7076147010)));
      }
      vec3 conMatiz(vec3 outS, vec3 refS, float strength) {
        vec3 o = clamp(linDe(outS), 0., 1.), lo = oklab(o), lr = oklab(linDe(refS));
        float co = length(lo.yz), cr = length(lr.yz);
        if (cr < 1e-4) return outS;
        vec3 c = rgbDeLab(vec3(lo.x, mix(lo.yz, lr.yz / cr * co, strength * min(1., cr / .01))));
${gamut ? `        vec3 d = c-o;
        if (all(equal(c,clamp(c,0.,1.)))) return srgbDe(c);
        float q = dot(d,d)/3., s = 1.;
        for (int j = 0; j < 3; j++) {
          vec3 v = o+s*d, edge = clamp(v,0.,1.);
          vec3 p = d*sign(abs(v-edge));
          s = min(s,(q+dot(p,edge-o))/max(1.e-20,q+dot(p,p)));
        }
        return srgbDe(clamp(o+s*d,0.,1.));` : `        // (si se sale de lo que la pantalla enseña, cede lo justo hacia «o», que siempre cabe)
        vec3 room = mix(o / max(o - c, 1e-6), (1. - o) / max(c - o, 1e-6), step(1., c));
        vec3 lim = mix(vec3(1.), room, min(step(1., c) + step(c, vec3(0.)), 1.));
        float s = min(1., min(lim.r, min(lim.g, lim.b)));
        return srgbDe(o + (c - o) * s);`}
      }
      void main() {
        ${simple ? 'vec3 H = exposure(vUv);' : 'vec3 H = mix(texture(uH, vUv).rgb, halo(), uK);'}
        vec3 x = log10v(H);
        // C · el freno entre capas: cada capa suelta inhibidor según su densidad y frena a las vecinas. La
        // curva de la ficha de una capa ya trae el freno de un gris (las tres capas expuestas como ella);
        // se añade la diferencia con ese gris. Un gris no cambia; un color gana pureza; y como el
        // inhibidor se difunde unas micras, los bordes se marcan.
        ${silver && !simple ? `// En plata E y las curvas son tres copias. El DIR es diagonal.
        float local = curveAt(x.r).r * uRange.r;
        float spread = texture(uSpread, vUv).r * uRange.r;
        vec3 xe = vec3(x.r - uDirR.r * (spread - local));` : diffuse ? `vec3 dr = curveAt(x.r), dg = curveAt(x.g), db = curveAt(x.b);
        vec3 localD = vec3(dr.r, dg.g, db.b);
        vec3 spread = mix(localD, texture(uSpread, vUv).rgb, uDiffusion.x) * uRange;
        vec3 bath = mix(localD, texture(uBath, vUv).rgb, uDiffusion.y) * uRange;
        vec3 xe = x - vec3(dot(uDirR, spread - dr * uRange), dot(uDirG, spread - dg * uRange), dot(uDirB, spread - db * uRange));
        xe -= uEdge * dot(bath - spread, vec3(1. / 3.));` : `vec3 spread = ${simple ? 'curve(x)' : 'texture(uSpread, vUv).rgb'} * uRange;
        vec3 xe = x - vec3(dot(uDirR, spread - curveAt(x.r) * uRange), dot(uDirG, spread - curveAt(x.g) * uRange), dot(uDirB, spread - curveAt(x.b) * uRange));
        ${simple ? '' : `// C2 · el baño: donde se revela mucho, el revelador se gasta y suelta bromuro, y eso alcanza a lo que
        // tiene al lado (décimas de milímetro). Junto a una zona densa se revela menos; junto a una clara, más.
        // Es el contraste local de la película —el relieve—, y una zona lisa no cambia.
        xe -= uEdge * dot(texture(uBath, vUv).rgb * uRange - spread, vec3(1. / 3.));`}`}
        ${silver && !simple ? 'vec3 n = vec3(curveAt(xe.r).r);' : 'vec3 n = curve(xe);'}${toe ? ' vec3 cleanN = n;' : ''}
        if (uMode > 1.5) { o = vec4(clamp((x + 3.) / 6., 0., 1.), 1.); return; }       // (pruebas: la exposición)
        ${adj ? 'n += adyacencia();' : ''}${smallPaper ? ' vec3 centerN = n; float bias = 0.;' : ''}
        // D · el grano: dos tamaños de grumo; su fuerza sale de la tabla (cristales revelados) y del formato
        if (uNoise.x > .5) {
          ${germs && !simple ? 'n += germEdge(n, xe);' : ''}${reader ? '' : germs && !silver ? germSample : `float uSeed = uSeeds.y;
          vec2 p = gl_FragCoord.xy / uNoise.y;
          ${plata ? GRANO_PLATA(silver) : `${grano ? '' : `vec3 finos = uNoise.y > 1.2 ? grumos(p, uSeed) : gauss(floor(p), uSeed), gruesos = grumos(p * .43, uSeed + 91.);
          float fino = finos.r, grueso = gruesos.r;`}
          if (uCry.x > 0.) {
            // Cine chico: los cristales gruesos y los finos, uno por uno (compartidos por las capas); en
            // color, además, el color propio de cada capa, a la escala del grano. En una diapositiva lo
            // que forma imagen es lo que NO se reveló: el signo va al revés.
            // Los cristales no se reparten parejo: se aglomeran a la escala del grumo de los formatos grandes
            // (unas 26 micras). Donde casi no llegó luz no hay de qué aglomerarse (quedan los cristales
            // sueltos); en los medios, esa aglomeración es la misma que en ½ CUADRO: así el grano grueso no
            // baja al achicar el cuadro.
            vec3 qf = lookup(xe, QFAST);
            ${smallPaper ? 'vec3 coarse = lookup(xe, COARSE), fine = lookup(xe, FINE);\n            ' : ''}vec3 grain = ${smallPaper ? 'coarse' : 'lookup(xe, COARSE)'} * (uCry.w * cristales(gl_FragCoord.xy, uCry.x, uCry.y, uMc, qf, uSeed + 91.) + smoothstep(.06, .32, qf) * uClump.y * grumos1(gl_FragCoord.xy * uClump.x, uSeed + 251.))
                       + ${smallPaper ? 'fine' : 'lookup(xe, FINE)'} * uCryF.z * cristales(gl_FragCoord.xy, uCryF.x, uCryF.y, uMf, lookup(xe, QMID), uSeed);
            n += uCry.z * uTie.x * grain;
            if (uMono < .5) {
              vec3 sig = uNoise.z * lookup(xe, NOISE);
              n += sig * colorDe(grumos(p, uSeed + 173.));
              // (el papel no responde parejo: el brillo crece más hacia lo claro que lo que baja hacia lo
              //  oscuro, y un grano simétrico en el negativo levantaría la media de las sombras; se descuenta)
              if (uCry.z > 0.) n -= 1.10 * sig * sig * (1. - n);${smallPaper ? '\n              bias = paperBias(centerN, qf, sig, coarse, fine);' : ''}
            }
          }
          ${grano ? `else {
            // Color (v153): el mismo reparto de siempre —lo fino con la fuerza de los cristales finos, lo
            // grueso con la de los gruesos, compartido por las tres capas, y encima el color propio de cada
            // capa—, pero dibujado en nubes del tamaño que tienen en la película: tres tamaños, cada uno
            // con su malla girada, y lo que cada punto alcanza a ver de cada uno. Los giros van a 7,5° más
            // un múltiplo de 15°: la malla de triángulos tiene seis direcciones y, a otros ángulos, el grano
            // pesa más a lo largo de los ejes de la imagen que en las diagonales (o al revés).
            float sp = uGrainShape.x, sk = uGrainShape.y;
            float o1 = gnCapa(uGrainPx.x, mat2(.9914449, -.1305262, .1305262, .9914449), uSeed + 1.1, sp, sk);
            float o2 = gnCapa(uGrainPx.y, mat2(.9238795, -.3826834, .3826834, .9238795), uSeed + 17.7, sp * .85, sk * .7);
            float o3 = gnCapa(uGrainPx.z, mat2(.7933533, -.6087614, .6087614, .7933533), uSeed + 53.3, sp * .55, sk * .35);
            // (el color, a la escala de la nube y no punto por punto; la capa azul, con las nubes mayores)
            vec3 tinte = vec3(gnCapa(uGrainPx.y * 1.087, mat2(.6087614, -.7933533, .7933533, .6087614), uSeed + 109.1, sp * .5, 0.),
                              gnCapa(uGrainPx.y * 1.087, mat2(.9914449, -.1305262, .1305262, .9914449), uSeed + 151.3, sp * .5, 0.),
                              gnCapa(uGrainPx.y * 1.351, mat2(.7933533, -.6087614, .6087614, .7933533), uSeed + 193.7, sp * .4, 0.));
            n += uGrainShape.z * (uTie.x * (lookup(xe, FINE) * (.85 * o1 + .527 * o2) + uGrainMix.x * lookup(xe, COARSE) * (.78 * o2 + .626 * o3)) + uGrainMix.y * lookup(xe, NOISE) * colorDe(tinte));
          }` : `else if (uMono > .5) n += ${silverNoise(silver)} * uNoise.z * (.8 * fino + .6 * grueso);   // una sola emulsión: un solo grano
          else {
            // Color: el grano es el de la plata —el mismo dibujo que en blanco y negro—, compartido por
            // las tres capas, y cada tamaño lleva la fuerza de SUS cristales: los gruesos (la sub-emulsión
            // rápida, la única que se revela con poca luz) mandan en lo poco expuesto, y los finos se suman
            // al subir la exposición. Encima, el color: lo que cada capa tiene de propio (los otros dos
            // canales de esos mismos sorteos), a la misma escala que el grano y rebajado como lo ve el ojo.
            n += uNoise.z * (uTie.x * (lookup(xe, FINE) * fino + lookup(xe, COARSE) * grueso) + lookup(xe, NOISE) * colorDe(vec3(finos.g, finos.b, gruesos.g)));   // (sorteos que el grano compartido no usa; la capa azul, con el dibujo grueso: sus cristales son los mayores)
          }`}`}`}
        }
        if (uMode > .5) { o = vec4(clamp(n, 0., 1.), 1.); return; }                    // (pruebas: el negativo)
        ${tone ? 'float dose = uMatiz.x * smoothstep(0., 2., uHueScale * dot(H, vec3(.2126,.7152,.0722)));\n        ' : ''}// E · la ampliadora centra el negativo (uShift) y el papel lo vuelve positivo
        ${project ? `vec4 link = texture(uLink, clamp(n - uShift, 0., 1.) * uPrintAt.x + uPrintAt.y);${smallPaper ? `
        // Restar el sesgo en luz de copia sin cruzar el negro del papel.
        float room = max(0., link.a - texture(uLink, vec3(uPrintAt.y)).a);
        link.a -= bias * room / max(1.e-8, room+bias);` : ''}
        vec3 rgb = texture(uPrint, link.rgb * uPrintAt.x + uPrintAt.y).rgb;
        float over = max(link.r, max(link.g, link.b)) - uMatiz.y;
        if (${tone ? 'dose' : 'uMatiz.x'} > 0. && over > 0.) rgb = conMatiz(rgb, texture(uPrint, max(link.rgb - over, 0.) * uPrintAt.x + uPrintAt.y).rgb, ${tone ? 'dose' : 'uMatiz.x'});
        vec3 v = linDe(rgb);
        float Y = dot(v, vec3(.2126, .7152, .0722));
        vec3 residual = 255. * (rgb - dot(rgb, vec3(1./3.)));
        float T = dot(residual, residual);
        v = mix(vec3(Y), v, T / (T + 1./6.));
        float gain = min(link.a * link.a / max(1.e-9, Y), 1. / max(1.e-9, max(v.r, max(v.g, v.b))));
        rgb = srgbDe(v * gain);` : `vec3 rgb = texture(uPrint, clamp(n - uShift, 0., 1.) * uPrintAt.x + uPrintAt.y).rgb;
        if (${tone ? 'dose' : 'uMatiz.x'} > 0.) {
          // (LUCES: pasado un paso sobre el gris, el matiz de la misma película un poco más abajo)
          vec3 np = clamp(n - uShift, 0., 1.); float over = max(np.r, max(np.g, np.b)) - uMatiz.y;
          if (over > 0.) rgb = conMatiz(rgb, texture(uPrint, max(np - over, 0.) * uPrintAt.x + uPrintAt.y).rgb, ${tone ? 'dose' : 'uMatiz.x'});
        }`}
        ${toe ? TOE_COLOR(project) : ''}${flare ? FLARE(project) : ''}${reader ? 'rgb = readGrain(rgb, n);' : ''}// (copia en papel de color: sale la mitad de su paso por los tintes, √R, para que la pasada del papel haga el resto)
        if (uHalfOut > .5) { o = vec4(sqrt(mix(rgb / 12.92, pow((max(rgb, 0.) + .055) / 1.055, vec3(2.4)), step(.04045, rgb))), ${reader ? 'phaseGain' : '1.'}); return; }
        ${polvo ? `// POLVO (sin pasada de papel): la mota tapa el negativo y ahí se ve el fondo de la copia, mezclado en luz
        { float ap = texture(uPolvo, vec2(vUv.x, 1. - vUv.y)).r; if (ap > 0.) rgb = polvoSrgb(mix(polvoLin(rgb), polvoLin(texture(uPrint, vec3(uPolvoN) * uPrintAt.x + uPrintAt.y).rgb), ap)); }` : ''}
        // el último escalón de 8 bits se reparte con ruido: en blanco y negro, uno parejo de un escalón de
        // ancho; en color (cuya tabla ya no va redondeada), uno triangular de dos, que no deja ni el sesgo
        // ni el vaivén de la varianza entre escalones
        ${resized ? 'o = vec4(readDither(rgb,uSeeds.x,phases), 1.);' : 'o = vec4(rgb + (uDither > .5 ? hash(gl_FragCoord.xy + uSeeds.x) + hash(gl_FragCoord.yx + uSeeds.x + 19.7) - 1. : hash(gl_FragCoord.xy + uSeeds.x) - .5) / 255., 1.);'}
      }`,
  };

  // Óptica en luz, antes del retorno del soporte. En cada eje la masa
  // en ±1 es q = varianza + media², como mínimo |media|. Hasta .30
  // cabe en un solo 3×3. Por encima, dos convoluciones centradas recogen
  // el exceso sin invertir el contraste en Nyquist. Mismo límite en .30.
  const COMPACT = wide => HEAD + `
    uniform sampler2D uTex;
    uniform vec3 uBase; uniform vec4 uField;
    uniform vec2 uAxis;
    vec3 at(vec2 d) { return texture(uTex, vUv + d).rgb; }
    void main() {
      vec2 size = vec2(textureSize(uTex, 0)), p = (vUv - .5) * size;
      float t = dot(p,p) / dot(size,size), rho2 = 4. * t;
      // Compensación de campo de tercer orden en sin²θ. El producto
      // de cos⁴θ por (1+2u+3u²+4u³) conserva .99328 en la esquina.
      float u = t / (1. + t), u2 = u * u;
      float light = 1. - (5. - 4. * u) * u2 * u2;
      float s = uField.x * rho2;
      vec2 d = (uField.z * uField.w) / size;
      vec3 variance = uBase + s * s, shift = vec3(1.,0.,-1.) * (uField.y * rho2);
      ${wide ? `vec3 mu = shift * dot(p, uAxis), q = max(variance + mu * mu, abs(mu));
      vec3 x = max(q - .30, 0.), y = max(q - .50, 0.);
      vec3 more = (x * x - y * y) * 2.5;
      vec3 m = q - more, a = .5 * (m - mu), b = 1. - m, c = .5 * (m + mu);
      vec3 r = .25 * more, g = 1. - 2. * r, A = r * r, B = 2. * r * g, C = g * g + 2. * A;
      vec2 h = d * uAxis;
      vec3 v = a*A*at(-3.*h) + (a*B+b*A)*at(-2.*h) + (a*C+b*B+c*A)*at(-h)
        + ((a+c)*B+b*C)*at(vec2(0.)) + (c*C+b*B+a*A)*at(h) + (c*B+b*A)*at(2.*h) + c*A*at(3.*h);
      o = vec4(v * mix(1., light, uAxis.y), 1.);` : `vec3 mx = shift * p.x, my = shift * p.y;
      float m2 = 3. * uField.w - 2.;
      vec3 qx = (variance + mx * mx) / m2, qy = (variance + my * my) / m2;
      mx /= uField.w; my /= uField.w;
      qx = max(qx, abs(mx)); qy = max(qy, abs(my));
      vec3 l = .5 * (qx - mx), c = 1. - qx, r = .5 * (qx + mx);
      vec2 x = vec2(d.x, 0.), y = vec2(0., d.y);
      vec3 v = .5 * (qy - my) * (l*at(-x-y) + c*at(-y) + r*at(x-y))
        + (1. - qy) * (l*at(-x) + c*at(vec2(0.)) + r*at(x))
        + .5 * (qy + my) * (l*at(-x+y) + c*at(y) + r*at(x+y));
      o = vec4(v * light, 1.);`}
    }`;

  // Reducir el alias antes de promediar por parejas. Cada eje recibe
  // [1,3,3,1]/8 directamente con dos lecturas bilineales. El halo ya viene
  // filtrado a la escala del soporte.
  const FIRST_FILTER = HEAD + HALATION + `
    uniform sampler2D uH; uniform vec3 uK;
    void main() {
      vec2 a = .75 / vec2(textureSize(uH, 0)), b = vec2(a.x, -a.y);
      vec3 h = .25 * (textureLod(uH, vUv + a, 0.).rgb + textureLod(uH, vUv - a, 0.).rgb
                    + textureLod(uH, vUv + b, 0.).rgb + textureLod(uH, vUv - b, 0.).rgb);
      o = vec4(curve(log10v(mix(h, halo(), uK))), 1.);
    }`;

  // F · el papel por dentro (copias en papel de los negativos de color). La luz entra por la cara de la
  // copia, cruza los tintes, camina por la capa blanca del papel décimas de milímetro y vuelve a salir,
  // cruzando otra vez los tintes, pero un poco más allá: lo que se ve es √R aquí por √R promediado
  // alrededor (Yule-Nielsen). Una zona lisa no cambia (√R · √R = R); junto a un borde oscuro la luz que
  // entra por lo claro queda atrapada bajo el tinte (el negro se asienta, aterciopelado), y un grano
  // claro sobre una sombra queda envuelto en ella (no brilla suelto). Nueve lecturas en un anillo del
  // ancho del recorrido; ahí se codifica la imagen y se reparte el último escalón (ruido triangular).
  // Una diapositiva se mira a contraluz y la copia de sala se proyecta: ninguna lleva papel. Como la
  // dispersión de los formatos grandes, solo se dibuja cuando se ve (σ de 0,38 puntos o más, por eje), y
  // solo en la foto: en el visor (1024 puntos) el recorrido no llega a medio punto, y en el vídeo (1280)
  // apenas lo roza; ahí no se paga la pasada.
  const PAPER = (polvo, scan = false, resized = false, timed = false) => (timed ? MOVIE : HEAD) + (resized ? READ_DITHER : '') + (resized && scan ? GERM_NORMAL + PHASE_MODES : '') + (polvo ? POLVO_GLSL + 'uniform sampler3D uPrint; uniform vec2 uPrintAt;' : '') + `
    uniform sampler2D uTex; uniform vec2 uD1, uD2; uniform float uSeed;${scan ? `
    uniform vec2 uKernel;
    vec3 crossDiff(vec2 d, vec3 v) {
      return texture(uTex, vUv + vec2(d.x,0.)).rgb + texture(uTex, vUv - vec2(d.x,0.)).rgb
           + texture(uTex, vUv + vec2(0.,d.y)).rgb + texture(uTex, vUv - vec2(0.,d.y)).rgb - 4.*v;
    }` : ''}
    void main() {
      vec3 t0 = texture(uTex, vUv).rgb;
      ${scan ? `vec3 level = clamp(t0 + uKernel.x * crossDiff(uD1, t0) - uKernel.y * crossDiff(uD2, t0), 0., 1.);
      vec3 lin = level * level;` : `vec3 around = t0 * .36 + (texture(uTex, vUv + vec2(uD1.x, 0.)).rgb + texture(uTex, vUv - vec2(uD1.x, 0.)).rgb + texture(uTex, vUv + vec2(0., uD1.y)).rgb + texture(uTex, vUv - vec2(0., uD1.y)).rgb) * .11
                  + (texture(uTex, vUv + uD2).rgb + texture(uTex, vUv - uD2).rgb + texture(uTex, vUv + vec2(uD2.x, -uD2.y)).rgb + texture(uTex, vUv - vec2(uD2.x, -uD2.y)).rgb) * .05;
      vec3 lin = t0 * around;`}
      ${polvo ? `{ float ap = texture(uPolvo, vec2(vUv.x, 1. - vUv.y)).r; if (ap > 0.) lin = mix(lin, polvoLin(texture(uPrint, vec3(uPolvoN) * uPrintAt.x + uPrintAt.y).rgb), ap); }` : ''}
      vec3 srgb = mix(12.92 * lin, 1.055 * pow(max(lin, 0.), vec3(1. / 2.4)) - .055, step(.0031308, lin));
      ${resized && scan ? `${GRAIN_SITE}
      phases = texture(uTex, vUv).a*${PHASE_MATRIX};
      o = vec4(readDither(srgb,uSeed,phases), 1.);` : resized ? 'o = vec4(readDither(srgb,uSeed,mat3(0.)), 1.);' : 'o = vec4(srgb + (hash(gl_FragCoord.xy + uSeed) + hash(gl_FragCoord.yx + uSeed + 19.7) - 1.) / 255., 1.);'}
    }`;
  FRAG.paper = PAPER(false);
  const NO_OPTICA = Object.freeze({ active: false, passes: 0 });
  const gpuState = () => ({ canvas: null, gl: null, float: false, prog: {}, tex: {}, fbo: {}, size: {}, failed: false, lost: 0, film: null, crfRef: null, optica: NO_OPTICA, motion: { w: 0, h: 0, cur: 0, have: false, flow: false } });
  let G = gpuState();
  function program(gl, frag) {
    const make = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('FILM: sombreador: ' + gl.getShaderInfoLog(sh)); return sh; };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('FILM: programa: ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  // (una gráfica que se pierde no es una que falta: si el contexto se pierde mientras se prepara o a media
  //  pasada —memoria del teléfono—, FILM no se da por muerto en la sesión; se rehace en la siguiente)
  const perdida = gl => !!(gl && gl.isContextLost && gl.isContextLost());
  function ensureGl(urgent) {
    if (G.gl) return true;
    if (G.failed) return false;
    if (!urgent && G.retryAt && performance.now() < G.retryAt) return false;      // (el visor no lo reintenta en cada cuadro)
    let gl = null;
    try {
      const state = G, canvas = archiveWorker ? new OffscreenCanvas(16, 16) : document.createElement('canvas');
      canvas.width = canvas.height = 16;
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('FILM: sin WebGL 2');
      G.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
      G.prog = G.float ? { expose: program(gl, FRAG.expose), exposeLuces: program(gl, FRAG.exposeLuces), blur: program(gl, FRAG.blur), luma: program(gl, FRAG.luma), flow: program(gl, FRAG.flow), shutter: program(gl, FRAG.shutter), shutterAt: program(gl, FRAG.shutterAt), conjunto: program(gl, FRAG.conjunto), first: program(gl, FRAG.first), final: program(gl, FRAG.final(false)), paper: program(gl, FRAG.paper) } : { final: program(gl, FRAG.final(true)) };
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = (target, filter) => { const t = gl.createTexture(); gl.bindTexture(target, t); gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE); return t; };
      G.tex = { src: tex(gl.TEXTURE_2D, gl.LINEAR), src2: tex(gl.TEXTURE_2D, gl.LINEAR), crf: tex(gl.TEXTURE_2D, gl.LINEAR), curves: tex(gl.TEXTURE_2D, gl.LINEAR), print: tex(gl.TEXTURE_3D, gl.LINEAR) };
      for (const name of ['H', 'H0', 'Hm', 's1', 'a', 'b', 'c', 'wide', 'first', 'd', 'spread', 'e', 'bath', 'Y0', 'Y1', 'f3', 'f2', 'f1', 'fg']) { G.tex[name] = tex(gl.TEXTURE_2D, name === 'H' || name === 'first' || name === 'Y0' || name === 'Y1' ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR); G.fbo[name] = gl.createFramebuffer(); G.size[name] = [0, 0]; }
      const lostGl = gl;
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); globalThis.flipFilmOptica?.release(lostGl); globalThis.flipObturador?.release?.(lostGl); state.lost++; if (state.gl && state.gl !== lostGl) return; state.gl = null; state.film = null; state.crfRef = null; state.optica = NO_OPTICA; state.motion.have = state.motion.flow = false; state.motion.w = 0; if (state === G) globalThis.flipCaptura?.desactivar(); });
      G.canvas = canvas; G.gl = gl;
      G.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
      return true;
    } catch (error) {
      console.warn(String(error && error.message || error));
      if (perdida(gl)) { G.gl = null; G.retryAt = performance.now() + 1500; return false; }
      G.failed = true; G.gl = null; return false;
    }
  }
  // Tras una foto, los destinos que rehízo a su tamaño se dejan en un punto: los que el visor usa los rehace a
  // su tamaño en su siguiente cuadro (lo haría igual: no son de su tamaño), y los que solo usa la foto (H0, s1…)
  // no se quedan ocupando decenas de MB mientras se mira por el visor.
  function recortar() {
    const gl = G.gl, names = G.foto;
    G.foto = null;
    if (!gl || !names || perdida(gl)) return;
    gl.activeTexture(gl.TEXTURE1);
    for (const name of names) { gl.bindTexture(gl.TEXTURE_2D, G.tex[name]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null); G.size[name] = [1, 1]; }
  }
  // Tras una excepción del revelado: si la gráfica se perdió, se suelta para rehacerla (y la foto lo dice,
  // para reintentarse); si no, FILM queda sin gráfica en esta sesión, como siempre.
  function fallo(error, still, capMod) {
    console.warn(String(error && error.message || error));
    if (perdida(G.gl)) {
      G.gl = null; G.film = null; G.crfRef = null; G.optica = NO_OPTICA; G.motion.have = G.motion.flow = false; G.motion.w = 0;
      if (still) throw new Error('FILM: se perdió la gráfica');
      return false;
    }
    G.failed = true; capMod?.desactivar(); return false;
  }
  function releaseGpu(state) {
    if (state.gl) { globalThis.flipFilmOptica?.release(state.gl); globalThis.flipObturador?.release?.(state.gl); }
    const lose = state.gl && state.gl.getExtension('WEBGL_lose_context');
    state.gl = null; state.film = null; state.crfRef = null; state.optica = NO_OPTICA; state.motion.have = state.motion.flow = false; state.motion.w = 0;
    if (lose) lose.loseContext();
    if (state.canvas) { state.canvas.width = state.canvas.height = 1; state.canvas = null; }
  }
  function release() {
    if (!G.gl) return;
    releaseGpu(G);
    if (S.reel) { S.reel.width = S.reel.height = 1; S.reel = null; }
    S.video = null;
  }
  // Un destino flotante del tamaño pedido (se rehace solo si cambia).
  function target(name, w, h, mips) {
    const gl = G.gl;
    gl.bindTexture(gl.TEXTURE_2D, G.tex[name]);
    if (G.size[name][0] !== w || G.size[name][1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      G.size[name] = [w, h];
      if (G.foto) G.foto.add(name);
      gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[name]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.tex[name], 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo[name]);
    gl.viewport(0, 0, w, h);
  }
  // Las tablas de una película (curvas, grano y copia), calculadas una vez y subidas a la GPU.
  // La tabla de copia se pide al hilo aparte; si no lo hay (o falla), se calcula aquí mismo.
  const made = new Map(), waiting = new Map();
  let worker = null, workerDead = false, calibracion = 'normal';
  function put(id, data) {
    const options = tableOptions(id), { key, push, filter } = options, prev = made.get(G.film);
    const stock = physics.perfilDe(key, options.calibracion);
    const sameNegative = prev && prev.film.key === key && prev.film.push === push && prev.film.filter === filter && prev.film.stock === stock && !!prev.film.curve83 === options[TABLE_FLAGS].curvas;
    const film = sameNegative ? prev.film : physics.prepare(key, options, stock);
    const curves = sameNegative ? prev.curves : physics.curveTable(film);
    made.set(id, { id, film, curves, grid: physics.gridOf(film, options[TABLE_FLAGS].hombro), escaner: options.escaner, print: { size: 32, half: !film.mono, ...(data || printData(film, options)) } });
    if (made.size > 24) made.delete(made.keys().next().value);
    return made.get(id);
  }
  function finish(id, data) {
    const set = made.get(id) || put(id, data), wait = waiting.get(id);
    if (wait) { waiting.delete(id); wait.done(set); }
  }
  // Un pedido pendiente del visor basta: al girar una perilla, la última posición va primero.
  // Las tablas pedidas con «ready» o adelantadas para otras películas guardan su turno.
  const queue = [];
  let busy = '', view = '';
  function pump() {
    if (busy) return;
    while (view || queue.length) {
      const id = view || queue.shift();
      if (!view && !waiting.has(id)) continue;
      view = '';
      if (made.has(id) || !worker) { finish(id, null); continue; }
      busy = id;
      worker.postMessage(id);
      return;
    }
  }
  function workerFailed() {
    if (worker) worker.terminate();
    workerDead = true; worker = null;
    if (busy) finish(busy, null);
    busy = '';
    pump();
  }
  function ask(id, urgent) {
    let promise;
    if (urgent) {
      view = '';
      if (busy === id) return;
    } else {
      if (made.has(id)) return Promise.resolve(made.get(id));
      if (waiting.has(id)) return waiting.get(id).promise;
      let done;
      promise = new Promise(ok => { done = ok; });
      waiting.set(id, { promise, done });
      if (busy === id) return promise;
    }
    // (el blanco y negro es una sola curva: se calcula en el acto)
    if (physics.STOCKS[id.split(':', 1)[0]].kind === 'mono') { finish(id, null); return promise; }
    if (urgent) view = id; else queue.push(id);
    try {
      if (!worker && !workerDead) {
        worker = new Worker(SELF);
        worker.onmessage = event => { busy = ''; finish(event.data.id, event.data); pump(); };
        worker.onerror = workerFailed;
      }
      pump();
    } catch (_) { workerFailed(); }
    return promise;
  }
  // El sexto campo es el perfil efectivo y los cuatro siguientes son los mandos de copia.
  // Para el perfil de fábrica sin ajustes de copia se conserva el identificador corto.
  const papersOf = kind => (kind === 'negative' ? physics.PAPERS.length - 1 : 2);
  const profileId = (key, stock) => stock === physics.STOCKS[key] ? 'fabrica' : 'v138';
  const idOf = (key, push, paper, filter, toner, printKey, modo = calibracion) => {
    const stock = physics.perfilDe(key, modo), { kind } = stock, mono = kind === 'mono';
    // Índice reservado solo en la API. Las cuatro copias anteriores no cambian.
    const p = F83.escaner && paper === physics.SCAN ? (kind === 'negative' ? paper : 1)
      : kind === 'reversal' ? 1 : Math.min(paper, papersOf(kind));
    const id = [key, push, p, mono ? filter | 0 : 0, mono ? toner | 0 : 0].join(':');
    const profile = profileId(key, stock), copy = kind === 'negative' ? printKey || '' : '';
    const name = profile === 'fabrica' && !copy ? id : id + ':' + profile + copy;
    const marks = (F83.curvas && physics.hasWedge(key, stock) ? 'C' : '') + (F83.tablas ? 'T' : '') + (F83.hombro && kind === 'reversal' ? 'H' : '') + (F83.entrada && mono ? 'E' : '');
    const positive = F83.positiva && marks.includes('C') &&
      (marks.includes('H') || (kind === 'negative' && physics.PAPERS[p]?.cine));
    return marks ? name + '@' + marks + (positive ? 'P' : '') : name;
  };
  // Deja en la GPU las tablas de esa película. Si aún se están calculando: con «sync» las calcula en el
  // acto; sin él, devuelve la película que ya estaba cargada (o nada, si no había ninguna).
  function loadFilm(key, push, paper, filter, toner, printKey, sync, modo) {
    const gl = G.gl, id = idOf(key, push, paper, filter, toner, printKey, modo);
    if (!sync && view !== id) view = '';
    if (G.film === id && made.has(id)) return made.get(id);
    if (!made.has(id)) {
      if (sync) finish(id, null);
      else { if (view !== id) ask(id, true); if (!made.has(id)) return G.film && made.get(G.film) || null; }
    }
    const set = made.get(id), prev = made.get(G.film);
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (!prev || prev.curves !== set.curves || !!prev.grid !== !!set.grid) {
      const rows = new Float32Array(physics.XN * 4 * 6);
      [set.curves.density, set.curves.noise, set.curves.coarse, set.curves.fine, set.curves.qFast, set.curves.qMid].forEach((row, i) => rows.set(row, physics.XN * 4 * i));
      // Media precisión en la razón conserva también el detalle de 1−n.
      if (set.grid) for (let j = 0; j < physics.XN * 4; j++) rows[j] = physics.packDensity(rows[j]);
      gl.bindTexture(gl.TEXTURE_2D, G.tex.curves);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, physics.XN, 6, 0, gl.RGBA, gl.FLOAT, rows);
    }
    gl.bindTexture(gl.TEXTURE_3D, G.tex.print);
    if (set.print.half) gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, set.print.size, set.print.size, set.print.size, 0, gl.RGBA, gl.HALF_FLOAT, set.print.data);
    else gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, set.print.size, set.print.size, set.print.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, set.print.data);
    if (set.print.coord) {
      if (!G.tex.coord) {
        G.tex.coord = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_3D, G.tex.coord);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE);
      } else gl.bindTexture(gl.TEXTURE_3D, G.tex.coord);
      const n = set.print.size;
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.HALF_FLOAT, set.print.coord);
    }
    G.film = id;
    return set;
  }
  // La luz de la escena solo cambia la matriz de exposición (las tablas son las mismas): se calcula
  // al girar la perilla, una vez por película y luz.
  const lit = new Map();
  function exposureFor(film, light) {
    if (!light || film.mono) return film.E;
    const id = film.key + ':' + profileId(film.key, film.stock) + ':' + film.push + ':' + light;
    if (!lit.has(id)) { lit.set(id, physics.prepare(film.key, { push: film.push, light }, film.stock).E); if (lit.size > 32) lit.delete(lit.keys().next().value); }
    return lit.get(id);
  }
  // LUCES: sus números para el sombreador, una vez por película, empuje y posición.
  const shoulders = new Map();
  function lucesFor(film, value) {
    if (film.mono) return null;
    const id = film.key + ':' + profileId(film.key, film.stock) + ':' + film.push + ':' + value + (film.curve83 ? '@C' : '') + (F83.foco ? 'F' : '')
      + (film.curve83 && film.reversal && F83.hombro && F83.positiva ? 'P' : '');
    if (!shoulders.has(id)) { shoulders.set(id, physics.lucesOf(film, value)); if (shoulders.size > 64) shoulders.delete(shoulders.keys().next().value); }
    return shoulders.get(id);
  }
  // Abertura física de plata, media geométrica de los pasos de 35 mm a 1280 y 1024.
  const SILVER_LIMIT = 28.125, SILVER_UM = Math.sqrt(SILVER_LIMIT * 35.15625);
  // Esas dos medidas son de 35 MM. El visor promedia la plata con una abertura que es una fracción fija del
  // cuadro (su grano va como 1/ancho), así que la abertura de la foto se lleva a cada formato con su ancho:
  // la foto reducida trae el grano del visor en ½ CUADRO, 35 MM, 6 × 7 y 4 × 5, no solo en 35 MM.
  const silverScale = format => format.mm / 36;
  function silverPhoto(film, format, o, upp) {
    return !o.live && !o.sized && !o.shutter && o.grain !== false && !format.small && upp < SILVER_LIMIT * silverScale(format) &&
      (film.key === 'BNFINO100' || film.key === 'BNCLASICO400' || film.key === 'BNORTO80' || film.key === 'BNNOCHE3200');
  }

  // La copia curva cambia la media cuando cambia la varianza. Centrar el grano
  // en el gris de la ampliadora, una vez por foto y en unidades de su propia σ.
  function silverMean(set, upp, um) {
    const { film, curves, print } = set, { grade, toner } = tableOptions(set.id);
    const raw = physics.monoPrint(film, grade, toner);
    const end = print.size - 1, old = [], now = [];
    const code = v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
    const y = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Las ocho esquinas de la diagonal dan cuatro niveles por suma de índices.
    for (let i = 0; i <= 3 * end; i++) {
      const t = i / (3 * end), j = Math.floor(i / 3), r = i % 3;
      const k = 4 * ((j * print.size + j + (r > 1 ? 1 : 0)) * print.size + j + (r > 0 ? 1 : 0));
      old.push(y(...raw.print([t, t, t]).map(code)));
      now.push(y(print.data[k], print.data[k + 1], print.data[k + 2]));
    }
    const sample = (table, n) => {
      const x = clamp(n, 0, 1) * end, j = Math.min(end - 1, Math.floor(x)), i = j * 3, f = x - j, g = 1 - f;
      return g ** 3 * table[i] + 3 * g * f * (g * table[i + 1] + f * table[i + 2]) + f ** 3 * table[i + 3];
    };
    // El gris del 18 % entra en sRGB de ocho bits y exposure lo eleva a 2,2.
    const ev = Math.log2((code(0.18) / 255) ** 2.2 / 0.18);
    const gray = (film.grayAt(ev)[0] - film.curves[0].dmin) / film.curves[0].range;
    const row = Math.round((0.30103 * (ev - film.push) - curves.x0) * (curves.n - 1) / (curves.x1 - curves.x0));
    const b = curves.noise[4 * row], cell = Math.max(1, 11 / upp), v = (1.5 * 26 / 35) ** 2;
    // Dos nodos para la varianza anterior según la fase de la celda. 26/35 y
    // 2917/5005 son los momentos de (1-s)²+s², con s = smoothstep en un eje.
    const mean = 0.64 * (cell > 1.2 ? v : 1) + 0.36 * v;
    const sd = Math.sqrt(((cell > 1.2 ? 0.64 ** 2 : 0) + 0.36 ** 2) * (1.5 ** 4 * (2917 / 5005) ** 2 - v * v));
    const lo = b * Math.sqrt(mean - sd) / (cell * upp), hi = b * Math.sqrt(mean + sd) / (cell * upp);
    // Un paso de Newton. Para z normal, la derivada de E[T(z+m)] en 0 es E[z T(z)].
    let delta = 0, slope = 0;
    for (let i = -40; i <= 40; i++) {
      const z = i / 8, w = Math.exp(-0.5 * z * z), value = sample(now, gray + z * b / um);
      delta += w * (0.5 * (sample(old, gray + z * lo) + sample(old, gray + z * hi)) - value);
      slope += w * z * value;
    }
    return slope > 0 ? delta / slope : 0;
  }

  // Tabla 1D de la curva inversa de la cámara (estimada por aparato o sRGB de respaldo; solo si PROTEGER/horquilla están activas).
  let srgbCrf = null;
  function uploadCrf(gl, lut) {
    const valid = lut && lut.length === 256 && (!F83.entrada || (lut[0] === 0 && lut[255] === 1 &&
      Array.prototype.every.call(lut, (v, i) => Number.isFinite(v) && (!i || v > lut[i - 1]))));
    const src = valid ? lut : (srgbCrf || (srgbCrf = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); })));
    if (G.crfRef === src && G.crfEntrada === F83.entrada) return;
    const rgba = new Float32Array(256 * 4);
    if (F83.entrada) physics.cameraTable(src, rgba);
    else for (let i=0, code=1;i<256;i++) {
      const x=(i/255)**2;
      while (code<255 && src[code]<x) code++;
      const frac=(x-src[code-1])/(src[code]-src[code-1]);
      rgba[4*i]=src[i];
      const c=code-1+frac, original=(c/255)**2.2;
      // Prolongar las sombras recuperadas bajo el pie del procesado del teléfono.
      const t=Math.min(1,c/96), blend=t*t*(3-2*t);
      rgba[4*i+1]=original*blend + x*((96/255)**2.2/src[96])*(1-blend);
      rgba[4*i+2]=original;
      rgba[4*i+3]=1;
    }
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, G.tex.crf);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 1, 0, gl.RGBA, gl.FLOAT, rgba);
    G.crfRef = src; G.crfEntrada = F83.entrada;
  }
  // Las semillas de un cuadro de cine (grabando): del número del cuadro, por la sucesión de Weyl (m × un
  // irracional, su parte decimal), en el mismo intervalo de semillas de siempre (211 × 1,37). Antes daban
  // la vuelta: a los 211 cuadros (8,8 s) el tramado y el grano de las de blanco y negro, a los 4093 el
  // del color. Los vecinos caen lejos, pero los sorteos cuantizados pueden coincidir (F8).
  const SEED_SPAN = 211 * 1.37;
  const weyl = (m, a) => { const r = (m * a) % 1; return (r < 0 ? r + 1 : r) * SEED_SPAN; };
  const cineSeed = m => weyl(m, 0.6180339887498949), cineGrainSeed = m => weyl(m, 0.41421356237309515);

  // Revela «source» y lo deja en el lienzo del motor (w × h).
  //   o: { stock, ev, push, light (0…4), format (0…5), live (vista previa: menos huecos por celda al dibujar cristales), shutter ({ fresh, amount }: el obturador de cine, en vídeo), paper (0…3; 3 = SALA), filter (0…4), toner (0…4), printKey (cabezal y copia), grain, mirror, crop [x, y, w, h] en 0…1, seed, mode (0 copia, 1 negativo, 2 exposición) }
  // POLVO: la máscara de la foto, a su tamaño (un byte por punto), en la unidad 9. Solo la foto fija: ni el visor
  // ni el vídeo ni las vistas técnicas. Devuelve si hay polvo que dibujar.
  const NPOLVO = 10;
  function polvoTexture(gl, o, w, h, format, cineFrame) {
    const nivel = o.live || o.mode || o.measure || o.shutter || o.sized || cineFrame != null ? 0 : clamp(Math.round(+o.polvo || 0), 0, NPOLVO);
    if (!nivel || !globalThis.flipFilmPolvo) return false;
    const field = globalThis.flipFilmPolvo.campo({ seed: o.polvoSeed == null ? o.seed || 0 : +o.polvoSeed || 0, w, h, nivel, mm: format.mm });
    if (!field) return false;
    const unidad = gl.getParameter(gl.ACTIVE_TEXTURE);                 // (los destinos se atan a la unidad activa: se deja como estaba)
    gl.activeTexture(gl.TEXTURE9);
    if (!G.tex.polvo) {
      G.tex.polvo = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, G.tex.polvo);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else gl.bindTexture(gl.TEXTURE_2D, G.tex.polvo);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, field.data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.activeTexture(unidad);
    return true;
  }
  // No hay una pasada más. Los tres vectores de la capa se leen en
  // una textura de 24 KiB que se reutiliza entre cuadros de la misma toma.
  function bindGrain(gl, prog, film, upp, seed32, format, width, path, filtered, silver, curves) {
    gl.activeTexture(gl.TEXTURE10);
    if (!G.tex.germ) {
      G.tex.germ = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, G.tex.germ);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      G.germ = null;
    } else gl.bindTexture(gl.TEXTURE_2D, G.tex.germ);
    const dose = film.key === 'OCASO400' && path ? physics.colorGrain() : 0;
    const id = silver || (path && path+':'+width+':'+!!filtered+':'+dose);
    if (!G.germ || G.germ.film !== film || G.germ.upp !== upp || G.germ.id !== id) {
      const reader = path && physics.grainReader(film, format, width, path, filtered);
      const data = physics.coverageTable(film, silver || (reader ? reader.u : upp), !!(reader || silver));
      if (silver) {
        // La plata tiene una sola ocupación. Para la copia, conservar
        // el soporte en µm, el campo de textura y la ganancia en x=0.
        const i = -curves.x0*(curves.n-1)/(curves.x1-curves.x0);
        const j = Math.floor(i), a = curves.noise[4*j];
        const gray = a+(i-j)*(curves.noise[4*j+4]-a);
        const gain = gray/physics.coverage(film,0,0,silver).sd;
        for (let k=0; k<physics.XN; k++) data[4*k]*=gain;
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, physics.XN, 3, 0, gl.RGBA, gl.FLOAT, data);
      const w = (film.stock.sub || physics.SUB).share;
      const mean = w.reduce((m, v, j) => m + v / Math.sqrt(film.stock.grain.rho[j]), 0);
      const a = physics.grainArea(film) * (1 + .8 * Math.max(0, film.push));
      const radius = w.map((_, c) => (film.reversal ? -1 : 1) * mean * Math.sqrt(a / (Math.PI * physics.layerSize(film, c))) / upp);
      G.germ = { film, upp, radius, id, reader };
    }
    gl.uniform1i(prog.u.uGerm, 10);
    gl.uniform1ui(prog.u.uGermSeed, seed32);
    if (prog.u.uRadius) gl.uniform3fv(prog.u.uRadius, G.germ.radius);
    if (path) {
      const {t,sd,theta,phase} = G.germ.reader;
      gl.uniform3f(prog.u.uRead, t, sd, theta);
      if (prog.u.uPhases) gl.uniformMatrix3x4fv(prog.u.uPhases, false, phase);
      if (prog.u.uSteps) gl.uniform1f(prog.u.uSteps, G.germ.reader.steps);
    }
  }
  function develop(source, w, h, o, cineFrame) {
    const gl = G.gl;
    if (o.falseColor) {
      if (G.canvas.width !== w || G.canvas.height !== h) { G.canvas.width = w; G.canvas.height = h; }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex.src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.disable(gl.BLEND);
      const F = G.prog.falseColor || (G.prog.falseColor = program(gl, FRAG.falseColor));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
      gl.useProgram(F.p);
      gl.uniform1i(F.u.uSrc, 1);
      uploadCrf(gl,o.crf);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,G.tex.crf); gl.uniform1i(F.u.uCrf,3);
      const c = o.crop || [0, 0, 1, 1];
      gl.uniform4f(F.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
      gl.uniform1f(F.u.uMirror, o.mirror ? 1 : 0);
      gl.uniform1f(F.u.uCamGain, Math.pow(2, -(o.camEv || 0) + (o.ev || 0) - (o.push || 0)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return G.canvas;
    }
    const paperIx = F83.escaner && o.paper === physics.SCAN ? physics.SCAN : clamp(o.paper == null ? 1 : o.paper | 0, 0, physics.PAPERS.length - 1);
    const set = loadFilm(o.stock, o.push, paperIx, o.filter | 0, o.toner | 0, o.printKey, o.sync, o.calibracion);
    if (!set) return null;
    const { film } = set, stock = film.stock, E = exposureFor(film, o.light | 0), lu = lucesFor(film, o.luces);
    if (G.canvas.width !== w || G.canvas.height !== h) { G.canvas.width = w; G.canvas.height = h; }
    const format = physics.FORMATS[clamp(o.format == null ? physics.F35 : o.format | 0, 0, NFMT)], upp = format.mm * 1000 / Math.max(w, h);   // micras de película por punto
    const range = film.curves.map(c => c.range), shift = film.shiftAt(o.ev);
    const timed = F83.video && o.frame83 != null;
    const mark = timed ? (Math.imul(o.frame83, 747796405) + 2891336453) >>> 0 : 0;
    const camEv = o.camEv || 0, cameraGain = physics.cameraGain();
    const hasAccum = !!(G.float && o.hdr && o.hdr.accumTex);
    const hasHdr = !!(G.float && !hasAccum && o.hdr && o.hdr.dark), hasProt = !!(G.float && !hasAccum && !hasHdr && Math.abs(camEv) > 0.005);
    const white = F83.foco && film.mono && !hasHdr && !hasProt && !hasAccum ? silverLamp : null;
    const common = prog => {
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.tex.curves); gl.uniform1i(prog.u.uCurves, 0);
      gl.uniform2f(prog.u.uX, physics.X0, 1 / (physics.X1 - physics.X0));
    };
    const exposing = (prog, opt) => {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(prog.u.uSrc, 1);
      const c = o.crop || [0, 0, 1, 1];
      gl.uniform4f(prog.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);          // (la imagen se sube con la Y hacia arriba)
      gl.uniform1f(prog.u.uMirror, o.mirror ? 1 : 0);
      gl.uniform1f(prog.u.uGain, Math.pow(2, o.ev - film.push - (G.float ? 0 : camEv)) / 0.18 * cameraGain);
      gl.uniformMatrix3fv(prog.u.uE, false, [E[0][0], E[1][0], E[2][0], E[0][1], E[1][1], E[2][1], E[0][2], E[1][2], E[2][2]]);
      if (lu) gl.uniform3f(prog.u.uLuces, lu.k, lu.w, lu.look);
      if (lu?.foco) gl.uniform4fv(prog.u.uFoco, lu.foco);
      if (opt) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, opt.tex); gl.uniform1i(prog.u.uOpt, 7); gl.uniform2f(prog.u.uOptK, opt.keep, opt.enc); }
    };
    if (hasAccum) {
      uploadCrf(gl, o.hdr.crf);
      gl.disable(gl.BLEND);
    } else {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex.src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hasHdr ? o.hdr.dark : source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.disable(gl.BLEND);
    }
    // (la luz ya acumulada por el obturador lento llega en lineal: el afilado del teléfono se retira solo de una toma directa)
    const adj = !hasAccum && o.acutancia > 0 ? globalThis.flipFilmAcutancia : null;
    const src = adj ? adj.clean(gl, program, G.tex.src, hasHdr ? o.hdr.dark : source, o.acutancia, 'oscura') : G.tex.src;
    // (una foto: la toma ya está en la gráfica; su lienzo se suelta antes de pedir los destinos del revelado)
    if (o.foto && o.foto.soltar) o.foto.soltar();
    // 0 · la óptica delante de la película (en 0 no corre ni toca nada)
    let opt = null;
    if ((o.resplandor > 0 || o.difusion > 0) && globalThis.flipFilmOptica) {
      if (hasAccum && (o.hdr.optica || globalThis.flipObturador?.prepareOpticaSrc)) {
        const optSrc = o.hdr.optica ? o.hdr.optica() : globalThis.flipObturador.prepareOpticaSrc(gl, o.hdr, w, h, G.tex.crf);
        opt = globalThis.flipFilmOptica.run(gl, optSrc, w, h, { resplandor: o.resplandor, difusion: o.difusion, format, crop: [0, 0, 1, 1], mirror: false, luces: lu });
      } else if (!hasAccum) {
        opt = globalThis.flipFilmOptica.run(gl, src, w, h, { resplandor: o.resplandor, difusion: o.difusion, format, crop: o.crop, mirror: o.mirror, luces: lu, entrada: F83.entrada, foco: !!lu?.lamp, plata: white, protegida: hasHdr || hasProt });
      }
    }
    G.optica = opt ? { active: true, passes: opt.passes, backend: opt.backend, size: opt.size } : NO_OPTICA;
    const scan = F83.escaner && set.escaner;
    const diffusion = G.float && F83.dir && !film.mono ? physics.diffusionOf(film, upp) : null;
    let spreadTex = 'spread', bathTex = stock.edge ? 'bath' : 'spread';
    const rays = G.float && F83.halo && !film.mono ? physics.haloOf(film, format, w, h) : null;
    const ring = rays ? 0 : physics.ringOf(film), k = rays ? rays.k : ring && format.base.pet && stock.halation.ah && stock.halation.ah !== 'ahu' ? stock.halation.k.map(v => v * physics.HALO.pet) : stock.halation.k;
    if (G.float) {
      const blur = (from, to, tw, th, dx, dy, lod, sig) => { const sg = Array.isArray(sig) ? sig : [sig, sig, sig].map(v => Math.max(0.35, v)); target(to, tw, th); common(G.prog.blur); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex[from]); gl.uniform1i(G.prog.blur.u.uTex, 1); gl.uniform2f(G.prog.blur.u.uStep, dx, dy); gl.uniform1f(G.prog.blur.u.uLod, lod); gl.uniform3f(G.prog.blur.u.uSigma, sg[0], sg[1], sg[2]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      // 1 · exponer
      const shut = o.shutter || null;                                  // { fresh: ¿cuadro nuevo de la cámara?, amount: parte del intervalo con el obturador abierto }
      const fmt = physics.FORMATS.indexOf(format);
      const lens = F83.objetivo ? physics.lensOf(film, fmt, w, h) : null;
      const big = lens || physics.spreadOf(film, fmt, upp);      // (la dispersión de ½ CUADRO en adelante, si se ve)
      const inputTarget = shut || format.small || (big && !lens?.wide) ? 'H0' : 'H';
      if (hasAccum) {
        target(inputTarget, w, h);
        // (el RAW trae la luz verdadera: lleva la misma ganancia que una foto, para que la misma luz dé la misma copia, y ningún rescate de luces recortadas)
        const gan = Math.pow(2, o.ev-film.push)/.18 * cameraGain;
        if (o.hdr.expone) o.hdr.expone(E, opt, gan);
        else globalThis.flipObturador.expose(gl, o.hdr, G.tex.crf, E, lu, opt, gan);
      } else if (hasHdr || hasProt) {
        const hdr = hasHdr ? o.hdr : { lut:o.crf, gainDark:Math.pow(2,-camEv) };
        uploadCrf(gl, hdr.lut);
        let src2 = src;
        if (hdr.bright) {
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.tex.src2);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hdr.bright);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          src2 = adj ? adj.clean(gl, program, G.tex.src2, hdr.bright, o.acutancia, 'clara') : G.tex.src2;
        }
        const toe = bracketToe(hdr), name = toe ? 'exposeBracket' : 'exposeHdr';
        const X = G.prog[name] || (G.prog[name] = program(gl, toe ? bracketSource(FRAG.exposeHdr) : FRAG.exposeHdr));
        target(inputTarget, w, h); common(X);
        if (toe) gl.uniform3fv(X.u.uToe, toe);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(X.u.uSrc, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, src2); gl.uniform1i(X.u.uSrc2, 2);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, G.tex.crf); gl.uniform1i(X.u.uCrf, 3);
        gl.activeTexture(gl.TEXTURE4);
        if (hdr.mask) {
          if (!G.tex.mask) G.tex.mask=gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D,G.tex.mask);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,hdr.mask.w,hdr.mask.h,0,gl.RED,gl.UNSIGNED_BYTE,hdr.mask.data);
        } else gl.bindTexture(gl.TEXTURE_2D,G.tex.src);
        gl.uniform1i(X.u.uMask,4);
        gl.uniform1f(X.u.uHasMask,hdr.mask ? 1 : 0);
        gl.activeTexture(gl.TEXTURE5);
        if (hdr.razon) {
          if (!G.tex.razon) G.tex.razon=gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D,G.tex.razon);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,hdr.razon.w,hdr.razon.h,0,gl.RGBA,gl.UNSIGNED_BYTE,hdr.razon.data);
        } else gl.bindTexture(gl.TEXTURE_2D,G.tex.src);
        gl.uniform1i(X.u.uRazon,5);
        gl.uniform1f(X.u.uHasRazon,hdr.razon ? 1 : 0);
        const c = o.crop || [0, 0, 1, 1];
        gl.uniform4f(X.u.uCrop, c[0], 1 - c[1] - c[3], c[2], c[3]);
        gl.uniform2f(X.u.uShiftUv, hdr.dxUv || 0, hdr.dyUv || 0);
        gl.uniform1f(X.u.uMirror, o.mirror ? 1 : 0);
        gl.uniform1f(X.u.uGain, Math.pow(2, o.ev - film.push) / 0.18 * cameraGain);
        gl.uniform1f(X.u.uGainDark, hdr.gainDark || 1);
        gl.uniform1f(X.u.uGainBright, hdr.gainBright || 1);
        gl.uniform1f(X.u.uHasBright, hdr.bright ? 1 : 0);
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, opt ? opt.tex : G.tex.src); gl.uniform1i(X.u.uOpt, 7);
        gl.uniform1f(X.u.uHasOpt, opt ? 1 : 0); gl.uniform2f(X.u.uOptK, opt ? opt.keep : 1, opt ? opt.enc : 0);
        gl.uniformMatrix3fv(X.u.uE, false, [E[0][0], E[1][0], E[2][0], E[0][1], E[1][1], E[2][1], E[0][2], E[1][2], E[2][2]]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        const name = 'expose' + (lu ? 'Luces' : '') + (opt ? 'Opt' : '');
        const id = name + (F83.entrada ? 'Srgb' : '') + (white ? 'White' : lu?.foco ? 'Foco' : lu?.lamp ? 'Lamp' : '');
        const X = G.prog[id] || (G.prog[id] = program(gl, inputSource(FRAG[name], lu, white)));
        target(inputTarget, w, h); common(X); exposing(X, opt);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        // (una foto ya no vuelve a leer la fuente: su copia en la gráfica, del tamaño de la toma, se suelta
        //  antes de pedir los demás destinos; el visor la vuelve a subir en su siguiente cuadro)
        if (o.foto && !adj && !opt) { gl.bindTexture(gl.TEXTURE_2D, G.tex.src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
      }
      // 1a · el obturador (vídeo): medir el movimiento desde el cuadro anterior y repartir la exposición
      let exposed = inputTarget;
      if (shut) {
        const M = G.motion, qw = Math.max(16, w >> 2), qh = Math.max(16, h >> 2), bind = (unit, name, at) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, G.tex[name]); gl.uniform1i(at, unit); };
        if (M.w !== w || M.h !== h) { M.w = w; M.h = h; M.have = false; M.flow = false; }
        if (!M.flow) { for (const name of ['f1', 'fg']) { target(name, 2, 2); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } }      // (sin medida todavía: nada se mueve)
        if (shut.fresh || !M.have) {
          const now = M.cur ? 'Y1' : 'Y0', prev = M.cur ? 'Y0' : 'Y1';
          target(now, qw, qh); common(G.prog.luma); bind(1, 'H0', G.prog.luma.u.uTex); gl.uniform2f(G.prog.luma.u.uStep, 1 / w, 1 / h);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          gl.bindTexture(gl.TEXTURE_2D, G.tex[now]); gl.generateMipmap(gl.TEXTURE_2D);
          if (M.have) {
            let init = null;
            for (const [lod, name] of [[3, 'f3'], [2, 'f2'], [1, 'f1']]) {
              const tw = Math.max(2, qw >> lod), th = Math.max(2, qh >> lod), F = G.prog.flow;
              target(name, tw, th); common(F); bind(1, now, F.u.uNow); bind(2, prev, F.u.uPrev); bind(3, init || now, F.u.uInit);
              gl.uniform1f(F.u.uHasInit, init ? 1 : 0); gl.uniform2f(F.u.uTexel, 1 / tw, 1 / th); gl.uniform1f(F.u.uLod, lod);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
              init = name;
            }
            { const P = G.prog.conjunto; target('fg', 2, 2); common(P); bind(1, 'f1', P.u.uFlow); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }   // (el movimiento del conjunto)
            M.flow = true;
          }
          M.have = true; M.cur ^= 1;
        }
        // (grabando, el visor solo mide: el cuadro de la cámara entra al flujo y el revelado lo hace el
        //  cuadro de cine, a su hora)
        if (o.measure) return G.canvas;
        exposed = format.small || (big && !lens?.wide) ? 'Hm' : 'H';
        const lead = M.flow && shut.lead ? shut.lead : 0;
        const name = lead ? 'shutterAt' : 'shutter', id = timed ? name + 'Cine' : name;
        const U = G.prog[id] || (G.prog[id] = program(gl, MOVIE + FRAG[name].slice(HEAD.length)));
        target(exposed, w, h); common(U); bind(1, 'H0', U.u.uTex); bind(2, 'f1', U.u.uFlow);
        gl.uniform1f(U.u.uAmount, M.flow ? shut.amount || 0 : 0); gl.uniform1f(U.u.uSeed, o.seed || 0);
        if (timed) gl.uniform1ui(U.u.uFrame83, (mark ^ 0x9e3779b9) >>> 0);
        if (lead) { gl.uniform1f(U.u.uLead, lead); bind(3, 'fg', U.u.uGlobal); }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // (una foto suelta cada destino en cuanto deja de leerse en esta pasada: a MÁXIMA cada uno de tamaño
      //  entero son 28 MB. Solo después de su última lectura: la imagen no cambia)
      const suelta = (names, force = false) => { if (o.foto || force) for (const n of names) { gl.bindTexture(gl.TEXTURE_2D, G.tex[n]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null); G.size[n] = [1, 1]; } };
      // 1b · cine chico: la emulsión dispersa la luz unas micras, y aquí unas micras ya son puntos
      if (format.small) {
        const spread = (stock.scatter || physics.SCATTER[stock.kind]) / upp, by = film.mono ? [1, 1, 1] : physics.SCATTER_LAYER, sig = by.map((f,c) => Math.max(0.3, stock.sigmaCapas ? stock.sigmaCapas[c] / upp : spread * f));
        blur(exposed, 's1', w, h, 1 / w, 0, 0, sig); suelta([exposed]);
        blur('s1', 'H', w, h, 0, 1 / h, 0, sig); suelta(['s1']);
      } else if (lens) {
        const id = lens.wide ? 'compactWide' : 'compact';
        const L = G.prog[id] || (G.prog[id] = program(gl, COMPACT(lens.wide)));
        const pass = (from, to, x, y) => {
          target(to, w, h); gl.useProgram(L.p);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex[from]); gl.uniform1i(L.u.uTex, 1);
          gl.uniform3fv(L.u.uBase, lens.base); gl.uniform4f(L.u.uField, lens.off, lens.ca, lens.step, lens.span);
          if (lens.wide) gl.uniform2f(L.u.uAxis, x, y);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          if (from !== 'H') suelta([from]);
        };
        if (lens.wide) {
          // H → H0 → H. Al leer H por primera vez aún no hay pirámide.
          gl.bindTexture(gl.TEXTURE_2D, G.tex.H);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          pass('H', 'H0', 1, 0);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
          pass('H0', 'H', 0, 1);
        } else pass(exposed, 'H', 0, 1);
      } else if (big) {
        blur(exposed, 's1', w, h, 1 / w, 0, 0, big); suelta([exposed]);
        blur('s1', 'H', w, h, 0, 1 / h, 0, big); suelta(['s1']);
      }
      gl.bindTexture(gl.TEXTURE_2D, G.tex.H); gl.generateMipmap(gl.TEXTURE_2D);
      // 2 · halación: el rebote cae a «radius» micras; se desenfoca sobre una copia reducida (en color,
      // el desenfoque estrecho es el de dentro del anillo, que sale del soporte del formato)
      if (rays) {
        const B = G.prog.rays || (G.prog.rays = program(gl, RAYS));
        target('b', Math.max(1, w >> rays.level), Math.max(1, h >> rays.level));
        gl.useProgram(B.p);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex.H); gl.uniform1i(B.u.uH, 1);
        gl.uniform3fv(B.u.uCoord, rays.coord); gl.uniform3fv(B.u.uEnergy, rays.weights);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        const sigma = ring ? physics.innerOf(format) / upp : stock.halation.radius / upp * 0.6, level = clamp(Math.round(Math.log2(Math.max(1, sigma / 2.4))), 0, 6), f = 1 << level;
        const bw = Math.max(2, Math.ceil(w / f)), bh = Math.max(2, Math.ceil(h / f)), st = sigma / f;
        blur('H', 'a', bw, bh, 1 / bw, 0, level, st);
        blur('a', 'b', bw, bh, 0, 1 / bh, 0, st);
        if (ring) {
          // …y el de fuera del anillo, «outer» veces más ancho: lo que le falta al estrecho para llegar
          const more = Math.sqrt(physics.HALO.outer * physics.HALO.outer - 1) * st, gap = Math.max(1, more / 3);
          blur('b', 'c', bw, bh, gap / bw, 0, 0, [more / gap, more / gap, more / gap]);
          blur('c', 'wide', bw, bh, 0, gap / bh, 0, [more / gap, more / gap, more / gap]);
        } else {
          // …y su cola: el rebote no acaba en seco (la luz que vuelve a rebotar llega más lejos). Un segundo
          // desenfoque, más de tres veces más ancho, que se mezcla con el primero.
          const gap = Math.max(1, 3.2 * st / 3);
          blur('b', 'c', bw, bh, gap / bw, 0, 0, 3);
          blur('c', 'wide', bw, bh, 0, gap / bh, 0, 3);
        }
      }
      // 3 · primer revelado, a la mitad
      const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
      const firstKey = (diffusion ? 'firstFilter' : 'first') + (set.grid ? '83' : '');
      const first = G.prog[firstKey] || (G.prog[firstKey] = program(gl, gridSource(diffusion ? FIRST_FILTER : FRAG.first, set.grid)));
      target('first', hw, hh); common(first);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex.H); gl.uniform1i(first.u.uH, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.tex.b); gl.uniform1i(first.u.uHalo, 2);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, rays ? G.tex.b : G.tex.wide); gl.uniform1i(first.u.uWide, 5);
      gl.uniform3f(first.u.uK, k[0], k[1], k[2]); gl.uniform1f(first.u.uRing, ring);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 4 · el inhibidor se difunde unas micras (da el borde marcado de la película)
      const ds = stock.dirRadius / upp / 2;
      // El DIR sin baño consume solo LOD 0. No fabricar los niveles no leídos.
      const oneLevel = F83.grano && film.mono && !stock.edge;
      gl.bindTexture(gl.TEXTURE_2D, G.tex.first);
      if (oneLevel) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      else gl.generateMipmap(gl.TEXTURE_2D);
      if (diffusion) {
        const diffuse = ({ m, sigma }, aux, dst) => {
          if (!sigma) return 'first';
          const f = m / 2, dw = Math.max(2, Math.ceil(hw / f)), dh = Math.max(2, Math.ceil(hh / f));
          const sig = [sigma, sigma, sigma];
          blur('first', aux, dw, dh, 1 / dw, 0, Math.log2(f), sig);
          blur(aux, dst, dw, dh, 0, 1 / dh, 0, sig);
          return dst;
        };
        spreadTex = diffuse(diffusion[0], 'd', 'spread');
        bathTex = stock.edge ? diffuse(diffusion[1], 'e', 'bath') : spreadTex;
        suelta(['d', 'e', 'a', 'c', 'first', 'spread', 'bath'].filter(n => n !== spreadTex && n !== bathTex));
      } else {
        // La óptica puede reutilizar los dos auxiliares ya leídos del halo.
        const d = (lens || scan) && !rays && G.size.a[0] === hw && G.size.a[1] === hh ? 'a' : 'd';
        if (scan && d === 'a' && G.size.d[0] > 1) suelta(['d'], true);
        blur('first', d, hw, hh, 1 / hw, 0, 0, ds);
        if (oneLevel) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
        blur(d, 'spread', hw, hh, 0, 1 / hh, 0, ds);
        // 4b · el baño: la misma densidad, promediada a la distancia a la que se gasta el revelador
        if (stock.edge) {
          const reach = (stock.edgeRadius || physics.BATH[stock.kind] || 95) / upp / 2, lod = clamp(Math.round(Math.log2(Math.max(1, reach / 2.4))), 0, 6), ef = 1 << lod;
          const ew = Math.max(2, Math.ceil(hw / ef)), eh = Math.max(2, Math.ceil(hh / ef));
          const e = (lens || scan) && !rays && G.size.c[0] === ew && G.size.c[1] === eh ? 'c' : 'e';
          if (scan && e === 'c' && G.size.e[0] > 1) suelta(['e'], true);
          blur('first', e, ew, eh, 1 / ew, 0, lod, reach / ef);
          blur(e, 'bath', ew, eh, 0, 1 / eh, 0, reach / ef);
        }
        suelta(['first', 'd', 'e', 'a', 'c']);                           // (el paso final lee H, b, wide, spread y bath)
      }
    }
    // 5 · revelado final, grano, ampliadora y papel
    // (sin destinos flotantes, LUCES va en su propia versión del paso final: se compila al primer uso)
    const polvo = polvoTexture(gl, o, w, h, format, cineFrame);
    const inPaper = G.float && G.prog.paper && film.stock.kind === 'negative' && !o.mode &&
      (scan || (!physics.PAPERS[paperIx]?.cine && !o.live && 0.566 * PAPER_WALK * Math.max(w, h) >= physics.SCATTER_MIN));
    const finalKey = G.float ? 'final' : 'final' + (lu ? 'Luces' : '') + (opt ? 'Opt' : '') + (F83.entrada ? 'Srgb' : '') + (white ? 'White' : lu?.foco ? 'Foco' : lu?.lamp ? 'Lamp' : '');
    // Conservar el programa original en vivo, en formatos chicos y en fotos de paso grande.
    const germs = F83.grano && !format.small && o.grain !== false;
    const silver = germs && film.mono && !o.mode;
    const nubes = !film.mono, plata = (!germs || silver) && silverPhoto(film, format, o, upp);
    const reader = germs && nubes && !o.mode && (scan ? 'scan' : film.reversal || physics.PAPERS[paperIx]?.cine ? 'slide' : 'paper');
    const resized = reader && Math.max(w,h)<PRINT_EDGE;
    const toe = F83.entrada && !film.mono && !film.reversal;
    const highlights = film.key !== 'OCASO400' && lu?.hue > 0 && !o.mode;
    const gamut = F83.gama && highlights, tone = F83.matiz && highlights;
    const flare = F83.falda && opt && G.float && o.resplandor > 0 && !o.mode && stock.kind === 'negative'
      && film.key !== 'OCASO400' && !!(set.print.coord || rays);
    const smallPaper = F83.positiva && set.print.coord && stock.kind === 'negative' && format.small
      && o.grain !== false && !o.mode && !scan && !physics.PAPERS[paperIx]?.cine;
    const key = (adj ? finalKey + 'Adj' : finalKey) + (silver ? (plata ? 'SilverPhoto' : 'Silver') : resized && !inPaper ? 'ReadSmall' : reader ? 'Read' : germs ? 'Germ' : nubes ? 'Nubes' : plata ? 'Plata' : '') + set.grid + (diffusion ? 'Dir' : '') + (set.print.coord ? 'Link' : '') + (toe ? 'Toe' : '') + (gamut ? 'Gamut' : '') + (tone ? 'Tone' : '') + (flare ? 'Flare' : '') + (timed ? 'Cine' : '') + (smallPaper ? 'SmallPaper' : '');
    // (con pasada de papel, el polvo va en ella: el paso final es el de siempre)
    const pkey = polvo && !inPaper ? key + 'Polvo' : key;
    const P = G.prog[pkey] || (G.prog[pkey] = program(gl, gridSource(inputSource(FRAG.final(!G.float, !!lu, !!opt, adj, nubes, plata, pkey !== key, germs, diffusion, set.print.coord, toe, reader, resized && !inPaper, silver, gamut, tone, flare, timed, smallPaper), G.float ? null : lu, G.float ? null : white), set.grid)));
    let density;
    if (adj) {
      gl.activeTexture(gl.TEXTURE8);
      density = adj.target(gl, 'densidad', w, h, G.float);
      const name = 'densidad' + finalKey + (set.grid ? '83' : '');
      const D = G.prog[name] || (G.prog[name] = program(gl, gridSource(G.float ? FRAG.first.replace('vUv, 1.', 'vUv, 0.')
        : HEAD + inputSource(opt ? withOpt(lu ? EXPOSE_LUCES : EXPOSE) : lu ? EXPOSE_LUCES : EXPOSE, lu, white)
          + 'void main() { o = vec4(curve(log10v(exposure(vUv))), 1.); }', set.grid)));
      common(D);
      if (G.float) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex.H); gl.uniform1i(D.u.uH, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.tex.b); gl.uniform1i(D.u.uHalo, 2);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, rays ? G.tex.b : G.tex.wide); gl.uniform1i(D.u.uWide, 5);
        gl.uniform3f(D.u.uK, k[0], k[1], k[2]); gl.uniform1f(D.u.uRing, ring);
      } else exposing(D, opt);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (inPaper) target('H0', w, h);                                    // (H0 ya no hace falta en este cuadro: ahí va √R, para la pasada del papel)
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); }
    common(P);
    if (adj) adj.bind(gl, P, density, w, h, upp, o.acutancia, film.push);
    if (G.float) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex.H); gl.uniform1i(P.u.uH, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.tex.b); gl.uniform1i(P.u.uHalo, 2);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, rays ? G.tex.b : G.tex.wide); gl.uniform1i(P.u.uWide, 5);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, G.tex[spreadTex]); gl.uniform1i(P.u.uSpread, 3);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, G.tex[bathTex]); gl.uniform1i(P.u.uBath, 6);
      if (diffusion) gl.uniform2f(P.u.uDiffusion, diffusion[0].mix, diffusion[1].mix);
      gl.uniform1f(P.u.uEdge, stock.edge || 0); gl.uniform1f(P.u.uRing, ring);
    } else exposing(P, opt);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, G.tex.print); gl.uniform1i(P.u.uPrint, 4);
    gl.uniform3f(P.u.uK, k[0], k[1], k[2]);
    gl.uniform3f(P.u.uRange, range[0], range[1], range[2]);
    if (set.print.coord) {
      gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_3D, G.tex.coord); gl.uniform1i(P.u.uLink, 11);
    }
    if (toe) {
      gl.uniform3fv(P.u.uWhite, physics.toeWhite(E, o.ev, film.push));
      gl.uniform1f(P.u.uGain83, cameraGain);
    }
    if (flare) {
      const gain = cameraGain * 2**(o.ev - film.push) / .18 * (hasHdr ? o.hdr.gainDark || 1 : hasProt ? 2**-camEv : 1);
      const lens = o.difusion > 0 ? (1 - globalThis.flipFilmOptica.params(o.resplandor, 0, format).keep) / (1 - opt.keep) : 1;
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, opt.tex); gl.uniform1i(P.u.uFlare, 7);
      gl.uniform3f(P.u.uFlareK, opt.keep, opt.enc, lens);
      gl.uniform3fv(P.u.uFlareWhite, E.map(r => 1 / Math.max(1e-6, gain * (r[0] + r[1] + r[2]))));
    }
    gl.uniform3f(P.u.uShift, shift[0], shift[1], shift[2]);
    gl.uniform2f(P.u.uMatiz, lu ? lu.hue : 0, lu ? lu.knee : 0);
    if (tone) gl.uniform1f(P.u.uHueScale, physics.hueScale(film, o.ev));
    const d = stock.dir;
    gl.uniform3f(P.u.uDirR, d[0][0], d[0][1], d[0][2]); gl.uniform3f(P.u.uDirG, d[1][0], d[1][1], d[1][2]); gl.uniform3f(P.u.uDirB, d[2][0], d[2][1], d[2][2]);
    // La fuerza baja con el lado físico de la celda. En foto de plata se fija su área.
    const cell = plata ? SILVER_UM * silverScale(format) / upp : Math.max(1, 11 / upp), calm = stock.grain.calm && format.mm < stock.grain.calm.below ? stock.grain.calm.by : 1, soften = 1 / Math.sqrt(calm);
    gl.uniform3f(P.u.uNoise, o.grain === false ? 0 : 1, cell, soften / (cell * upp));
    if (plata) {
      const um = SILVER_UM * silverScale(format);
      if (silver && (set.center?.upp !== upp || set.center.um !== um))
        set.center = { upp, um, mean: silverMean(set, upp, um) };
      gl.uniform1f(P.u.uSilverMean, silver ? set.center.mean : silverMean(set, upp, um));
    }
    // F9 · La lectura de cobertura ya determina la correlación de color.
    // El cine chico conserva TIE y CSF. Solo en el último nivel de ahorro
    // sustituye los cristales por las nubes de los formatos grandes.
    const tier = o.live ? S.tier : 0;
    const legacyGrain = !F83.grano || (format.small && o.grain !== false);
    if (nubes && legacyGrain && (!F83.grano || tier >= 2)) {
      const nube = physics.cloudOf(stock);
      gl.uniform3f(P.u.uGrainPx, nube.um[0] / upp, nube.um[1] / upp, nube.um[2] / upp);
      gl.uniform4f(P.u.uGrainShape, nube.chispa, film.reversal ? -nube.sesgo : nube.sesgo, physics.NUBE.fuerza * soften / Math.sqrt(nube.um[1] * physics.NUBE.um), physics.NUBE.apertura);
      gl.uniform2f(P.u.uGrainMix, physics.NUBE.grueso, physics.NUBE.color);
    }
    const seed = o.seed || 0;
    const grainSeed = timed || cineFrame == null || film.mono || o.grain === false ? seed : cineGrainSeed(cineFrame);
    const seed32 = timed ? o.frame83 >>> 0 : Math.floor(grainSeed * 1048576) >>> 0;
    if (timed) gl.uniform1ui(P.u.uFrame83, mark);
    if (germs) bindGrain(gl, P, film, upp, seed32, format, Math.max(w,h), reader, inPaper, silver && cell*upp, set.curves);
    gl.uniform2f(P.u.uSeeds, seed, grainSeed); gl.uniform1f(P.u.uMode, o.mode || 0); gl.uniform1f(P.u.uMono, film.mono ? 1 : 0);
    gl.uniform1f(P.u.uDither, set.print.half ? 1 : 0); gl.uniform1f(P.u.uHalfOut, inPaper ? 1 : 0); gl.uniform2f(P.u.uPrintAt, (set.print.size - 1) / set.print.size, 0.5 / set.print.size);
    gl.uniform2f(P.u.uRes, w, h);
    if (pkey !== key) { gl.uniform1i(P.u.uPolvo, 9); gl.uniform1f(P.u.uPolvoN, film.reversal ? 0 : 1); }
    if (legacyGrain) {
      const tie = physics.tieOf(stock), csf = physics.csfOf(stock);
      gl.uniform2f(P.u.uTie, Math.sqrt(tie), Math.sqrt(1 - tie)); gl.uniform2f(P.u.uCsf, csf[0], csf[1]);
    }
    // (en la vista previa, si el teléfono no llega a 20 cuadros por segundo dibujando cristales, se le
    //  piden menos por celda y, si ni así, el grano vuelve a sortearse como en los formatos grandes; la
    //  foto los dibuja siempre)
    if (format.small && o.grain !== false && tier < 2) {
      // cristal a cristal: el radio de cada nube en puntos (nunca menos de lo que un punto puede enseñar:
      // se acerca a ese piso con suavidad, sin codo), cuántos cristales caben en una celda de ese lado, y
      // la fuerza que le toca a una nube de ese tamaño. Una película que lleva más cristales para no ser
      // una tormenta («calm») los lleva más chicos: con la misma plata, el radio baja como 1/√calm.
      // (La fuerza de cada nube: 0,80 en color, para que el grano grueso empate con el de ½ CUADRO; el
      //  blanco y negro conserva su 0,757, o la de noche en SÚPER 8 volvería a ser una tormenta.)
      const shrink = calm > 1 ? 1 / Math.sqrt(calm) : 1, cloud = film.mono ? 0.757 : 0.80, floor = (r, lo) => Math.pow(r * r * r * r + lo * lo * lo * lo, 0.25);
      const rc = floor(physics.CLOUD.coarse * shrink / upp, 1.25), rf = floor(physics.CLOUD.fine * shrink / upp, 1.25), rho = stock.grain.rho;
      const perCell = (density, r) => [0, 1, 2].map(c => calm * density * physics.layerSize(film, c) * Math.pow(r * upp, 2));
      const mc = perCell(rho[0], rc), mf = perCell(rho[1], rf);
      gl.uniform4f(P.u.uCry, rc, o.live ? 3 - tier : 4, film.reversal ? -1 : 1, soften * cloud / (rc * upp));
      gl.uniform3f(P.u.uCryF, rf, o.live ? 2 - tier : 3, soften * cloud / (rf * upp));
      gl.uniform3f(P.u.uMc, mc[0], mc[1], mc[2]); gl.uniform3f(P.u.uMf, mf[0], mf[1], mf[2]);
      gl.uniform2f(P.u.uClump, 0.43 * upp / 11, soften * (film.mono ? 0.42 : 0.72) / Math.max(11, upp));
    } else { gl.uniform4f(P.u.uCry, 0, 0, 1, 0); gl.uniform2f(P.u.uClump, 0, 0); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (inPaper) {
      // F · se recicla H0 para la difusión del papel o la MTF de lectura.
      const pass = (scan ? 'scan' : 'paper') + (polvo ? 'Polvo' : '') + (resized ? 'Read' : '') + (timed ? 'Cine' : '');
      const Q = G.prog[pass] || (G.prog[pass] = program(gl, PAPER(!!polvo, scan, resized, timed)));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.useProgram(Q.p);
      if (polvo) { gl.uniform1i(Q.u.uPolvo, 9); gl.uniform1f(Q.u.uPolvoN, 1); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, G.tex.print); gl.uniform1i(Q.u.uPrint, 4); gl.uniform2f(Q.u.uPrintAt, (set.print.size - 1) / set.print.size, 0.5 / set.print.size); }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex.H0); gl.uniform1i(Q.u.uTex, 1);
      if (scan) {
        const { h: near, k: far, b, a } = physics.scanKernel(upp);
        gl.uniform2f(Q.u.uD1, near/w, near/h); gl.uniform2f(Q.u.uD2, far/w, far/h);
        gl.uniform2f(Q.u.uKernel, b, a);
      } else {
        const d = PAPER_WALK * Math.max(w, h);
        gl.uniform2f(Q.u.uD1, d / w, d / h); gl.uniform2f(Q.u.uD2, 0.7071 * d / w, 0.7071 * d / h);
      }
      if (resized) {
        const { t, sd, theta, phase, steps } = G.germ.reader;
        gl.uniform1f(Q.u.uSteps, steps);
        if (scan) {
          gl.uniform1ui(Q.u.uGermSeed, seed32);
          gl.uniform3f(Q.u.uRead, t, sd, theta);
          gl.uniformMatrix3x4fv(Q.u.uPhases, false, phase);
        }
      }
      if (timed) gl.uniform1ui(Q.u.uFrame83, mark);
      gl.uniform1f(Q.u.uSeed, o.seed || 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (polvo) { const unidad = gl.getParameter(gl.ACTIVE_TEXTURE); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, G.tex.polvo); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, null); gl.activeTexture(unidad); }   // (la máscara es de esta foto: no se guarda)
    if (hasAccum) o.hdr.revelada = true;
    return G.canvas;
  }

  // ── La cámara FILM ──────────────────────────────────────────────────────────────────────────────
  // LUCES va de 0 a 10 en su perilla (0: las luces duras de antes; de fábrica, la de la física: 7)
  const NLU = 10, LUCES_DE_FABRICA = Math.round(physics.LUCES.negative * NLU), NOPT = 10;
  const VEL_LABELS = ['AUTO', '1/8', '1/4', '1/2', '1 s', '2 s', 'B'], NVEL = VEL_LABELS.length - 1;
  // VELOCIDAD se guarda por lo que es, no por su lugar en la perilla: 0 es AUTO y 1…6 siguen siendo 1/8…B; los
  // tiempos rápidos (solo con exposición manual en la pista, ver film-manual.js) van con su denominador en
  // negativo (−1000 = 1/1000 s). También se aceptan los nombres («1/1000», «1/2», «B»).
  const VEL_RAPIDAS = [-2000, -1000, -500, -250, -125, -60, -30, -15];
  const velocidadDe = v => {
    if (typeof v === 'string' && !/^\s*-?\d+(\.\d+)?\s*$/.test(v)) {
      const t = v.trim().toUpperCase().replace(/\s+/g, ' '), i = VEL_LABELS.findIndex(l => l.toUpperCase() === t), m = /^1\/(\d+)$/.exec(t);
      return i >= 0 ? i : m && VEL_RAPIDAS.includes(-m[1]) ? -m[1] : 0;
    }
    const n = Math.round(+v || 0);
    return VEL_RAPIDAS.includes(n) ? n : clamp(n, 0, NVEL);
  };
  const velLabel = v => (v < 0 ? '1/' + -v : VEL_LABELS[v]);
  const S = { ev: 0, push: 0, format: physics.F35, paper: 1, filter: 0, toner: 0, light: 0, luces: LUCES_DE_FABRICA, velocidad: 0, resplandor: 0, difusion: 0, acutancia: 0, polvo: {}, cyan: 0, magenta: 0, yellow: 0, copy: 0, printKey: '', grain: true, frame: 0, ms: 0, tier: 0, scale: 1, gap: 0, last: 0, slow: 0, probe: 0, video: null, reel: null, reelAt: 0, shutter: true, shut: null, clock: null, shotAt: 0, amount: 0, cine: null, flowAt: null, flowDt: 0 };
  const NF = physics.FILTERS.length - 1, NT = physics.TONERS.length - 1, NL = physics.LIGHTS.length - 1, NP = physics.PAPERS.length - 1;
  const opticalLevel = v => clamp(Math.round(+v || 0), 0, NOPT);
  const cc = v => clamp(Math.round(+v || 0), -50, 50);
  const copyValues = ({ cyan, magenta, yellow, copy }) => ({ cyan: cc(cyan), magenta: cc(magenta), yellow: cc(yellow), copy: clamp(+copy || 0, -2, 2) });
  const printKeyOf = ({ cyan, magenta, yellow, copy }) => cyan || magenta || yellow || copy ? `:${cyan}:${magenta}:${yellow}:${copy}` : '';
  function setCopy({ cyan = S.cyan, magenta = S.magenta, yellow = S.yellow, copy = S.copy }) {
    Object.assign(S, copyValues({ cyan, magenta, yellow, copy }));
    S.copy = Math.round(S.copy * 3) / 3;
  }
  // (lo guardado antes de los dos formatos de cine chico no lleva «v»: su lista empezaba en medio cuadro)
  try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved && typeof saved === 'object') { S.ev = clamp(+saved.ev || 0, -2, 2); S.push = clamp(Math.round(+saved.push || 0), -1, 2); S.format = clamp(Math.round(saved.format == null ? physics.F35 : +saved.format + (saved.v >= 2 ? 0 : 2)), 0, NFMT); S.paper = clamp(Math.round(saved.paper == null ? 1 : +saved.paper), 0, NP); S.filter = clamp(Math.round(+saved.filter || 0), 0, NF); S.toner = clamp(Math.round(+saved.toner || 0), 0, NT); S.light = clamp(Math.round(+saved.light || 0), 0, NL); S.luces = saved.luces == null ? LUCES_DE_FABRICA : clamp(Math.round(+saved.luces || 0), 0, NLU); S.velocidad = velocidadDe(saved.velocidad); S.resplandor = opticalLevel(saved.resplandor); S.difusion = opticalLevel(saved.difusion); S.acutancia = opticalLevel(saved.acutancia); S.grain = saved.grain !== false; if (saved.polvos && typeof saved.polvos === 'object') for (const [k, v] of Object.entries(saved.polvos)) if (physics.STOCKS[k]) S.polvo[k] = clamp(Math.round(+v || 0), 0, NPOLVO); setCopy(saved); } } catch (_) {}
  S.printKey = printKeyOf(S);
  // POLVO se guarda por película: cada una trae el suyo de fábrica (0 casi todas) y recuerda el que se le ponga.
  const stockNow = () => (typeof camFamily !== 'undefined' && camFamily === 'FILM' && physics.STOCKS[camVariant] ? camVariant : 'RETRATO400');
  const polvoOf = key => (S.polvo[key] != null ? S.polvo[key] : clamp(Math.round(+(physics.STOCKS[key] || {}).polvo || 0), 0, NPOLVO));
  const settings = () => ({ ev: S.ev, push: S.push, format: S.format, paper: S.paper, filter: S.filter, toner: S.toner, light: S.light, luces: S.luces, velocidad: S.velocidad, resplandor: S.resplandor, difusion: S.difusion, acutancia: S.acutancia, polvo: polvoOf(stockNow()), cyan: S.cyan, magenta: S.magenta, yellow: S.yellow, copy: S.copy, grain: S.grain });
  const save = () => { S.printKey = printKeyOf(S); try { localStorage.setItem(KEY, JSON.stringify({ v: 2, ...settings(), polvo: undefined, polvos: S.polvo })); } catch (_) {} };
  const mine = key => idOf(key, S.push, S.paper, S.filter, S.toner, S.printKey);
  // El ritmo real de la pantalla mientras FILM pinta. No se mide por los cuadros de la cámara (con poca
  // luz la cámara misma baja a 15 por segundo y eso no es culpa del revelado), sino por los de la
  // pantalla: si la gráfica no da abasto, la pantalla deja de llegar a sus cuadros. Si va por debajo
  // de 22 por segundo un buen rato, se baja un escalón: primero menos cristales por celda (cine
  // chico), luego el grano sorteado, y después se revela más pequeño.
  function pace() {
    if (S.probe) return;
    let last = 0;
    const tick = t => {
      if (performance.now() - S.last > 600) { S.probe = 0; S.gap = 0; S.slow = 0; return; }
      const d = t - last; last = t;
      if (d > 0 && d < 500) {
        S.gap += (d - S.gap) * (S.gap ? 0.1 : 1);
        S.slow = S.gap > 45 ? S.slow + 1 : 0;
        // (grabando no se baja: la calidad de la toma es la del arranque, de principio a fin; si la gráfica no
        //  da abasto se pierden cuadros —y el archivo lo apunta—, pero ninguno sale más chico ni con menos grano)
        if (globalThis.flipToma && globalThis.flipToma.activa > 0) S.slow = 0;
        if (S.slow > 90) {
          if (physics.FORMATS[S.format].small && S.grain && S.tier < 2) S.tier++; else if (S.scale > 0.6) S.scale = Math.max(0.6, S.scale * 0.8);
          S.slow = 0; S.gap = 0;
        }
      }
      S.probe = requestAnimationFrame(tick);
    };
    S.probe = requestAnimationFrame(tick);
  }
  const PHOTO_CAP = PRINT_EDGE, VIDEO_CAP = 1280, SHUTTER_MS = 1000 / 48;   // el obturador de 180° a 24 cuadros: 1/48 de segundo abierto
  // La toma de vídeo se revela a su tamaño entero (1920 de largo) si la cámara trae 1080 líneas y el aparato ha ido
  // desahogado; si no, a 1280 como siempre. Se decide al arrancar la toma y no cambia a media grabación. («tope»: lo
  // que index.html apunta de un aparato que perdió cuadros en una toma anterior.)
  const TOMA_CAP = 1920;
  const topeToma = (srcW, srcH) => (S.scale < 1 || S.tier > 0 || Math.min(srcW, srcH) < 1000 ? VIDEO_CAP : Math.min(TOMA_CAP, (globalThis.flipToma && globalThis.flipToma.tope) || TOMA_CAP));
  // El reloj de la cámara: cuándo llega un cuadro NUEVO y cuánto después del anterior. (El visor puede
  // repintar el mismo cuadro; medir movimiento entre un cuadro y él mismo daría «nada se mueve» y la
  // estela parpadearía.)
  function cameraClock(source) {
    const el = typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement ? source : (typeof vid !== 'undefined' ? vid : null);
    if (!el || typeof el.requestVideoFrameCallback !== 'function') return null;
    if (S.clock && S.clock.el === el) return S.clock;
    const clock = S.clock = { el, seq: 0, time: 0, used: 0, usedTime: 0, usedKey: null, period: 0, shown: 0, lag: 0, lags: [], hist: [] };
    const tick = (now, meta) => {
      // (el paso de la cámara: lo que tarda de un cuadro al siguiente, aunque el visor se salte alguno)
      const at = meta && meta.mediaTime ? meta.mediaTime * 1000 : now, shown = meta && meta.presentedFrames || clock.seq + 1, step = clock.seq ? (at - clock.time) / Math.max(1, shown - clock.shown) : 0;
      if (step > 5 && step < 250) clock.period += (step - clock.period) * (clock.period ? 0.2 : 1);
      // (de la hora de la cámara a la de la página: lo que tarda en llegar un cuadro. El aviso llega con
      //  el refresco de la pantalla y se retrasa a saltos: se toma uno de los menores de los últimos)
      clock.lags.push(now - at); if (clock.lags.length > 32) clock.lags.shift();
      clock.lag = clock.lags.slice().sort((a, b) => a - b)[Math.floor(clock.lags.length / 4)];
      clock.hist.push({ now, at }); if (clock.hist.length > 12) clock.hist.shift();
      clock.shown = shown; clock.seq++; clock.time = at;
      if (S.clock === clock && performance.now() - S.last < 1500) el.requestVideoFrameCallback(tick); else if (S.clock === clock) S.clock = null;
    };
    el.requestVideoFrameCallback(tick);
    return clock;
  }
  // Qué cuadro de la cámara hay en «source» y si es nuevo: { key, at (su hora en el reloj de la cámara) }.
  // Del vídeo se lee el último cuadro que avisó. En Android los motores leen la copia reducida del sensor
  // (sensor.js), que se pide un poco antes de dibujar y se rehace a su propio paso: lleva el cuadro que
  // había cuando se pidió, que puede no ser el último que avisó. Se reconoce cada copia por su hora y se
  // le pone la hora del cuadro que había avisado antes de tomar la copia, sin sumar la conversión a RGB.
  function sourceFrame(clock, source) {
    const copy = source !== clock.el && typeof flipSensor !== 'undefined' && flipSensor.current ? flipSensor.current(clock.el, 1e9) : null;
    if (!copy || copy.canvas !== source) return { key: clock.seq, at: clock.time };
    let at = null;
    const sampledAt = copy.sampledAt ?? copy.at;
    for (const h of clock.hist) if (h.now <= sampledAt) at = h.at;
    return { key: copy.at, at: at == null ? clock.time : at };
  }
  // Qué parte del intervalo entre dos cuadros estuvo «abierto» el obturador (solo en modo vídeo).
  function shutterFor(source, started) {
    if (!S.shutter || !G.float || typeof camMode === 'undefined' || camMode !== 'video') return null;
    const clock = cameraClock(source);
    let fresh = true, dt = started - S.shotAt;
    if (clock && clock.seq > 0) {
      const frame = sourceFrame(clock, source);
      // (una copia nueva del mismo cuadro de la cámara no es un cuadro nuevo)
      fresh = frame.key !== clock.usedKey && frame.at !== clock.usedTime; dt = frame.at - clock.usedTime;
      if (fresh) { clock.used = clock.seq; clock.usedKey = frame.key; clock.usedTime = frame.at; }
    }
    // Con poca luz la cámara del teléfono baja sola de 24 cuadros por segundo: ya está exponiendo cada
    // cuadro más tiempo que un obturador de cine, y la estela ya viene en la imagen. Ahí el nuestro se
    // cierra (del todo a 20 por segundo), para no duplicarla.
    const dim = clock && clock.period ? clamp((50 - clock.period) / (50 - 1000 / 24), 0, 1) : 1;
    if (fresh) { S.shotAt = started; S.amount = dt > 8 && dt < 150 ? Math.min(1.25, SHUTTER_MS / dt) * dim : 0; S.flowAt = clock && clock.seq > 0 ? clock.usedTime : null; S.flowDt = dt > 8 && dt < 150 ? dt : 0; }
    return { fresh, amount: S.amount };
  }
  // ── El rollo de cine (grabando) ──
  // El vídeo de FILM va a 24 cuadros por segundo y la cámara a 30. Un solo reloj manda: el del vídeo.
  // Cada vez que toca un cuadro se revela ese cuadro —uno, con su grano— a su hora exacta: el cuadro m
  // es el instante m/24 s (la grabación dice cuál toca; sin ella, la hora de la llamada). La cámara no
  // tiene ese cuadro (los suyos caen cada 1/30 s), así que se toma el último que llegó y se corre, entero,
  // lo que se movió el conjunto hasta ese instante (shutterAt). El visor, mientras, solo mide el flujo con cada cuadro de
  // la cámara —todos— y enseña el último cuadro de cine.
  const CINE_MS = 1000 / 24;
  function cineSlot(at) {
    let C = S.cine;
    if (!C || at - C.last > 400) C = S.cine = { m: -Infinity, last: at, hold: null, lag: null, lead: 0 };
    let m = Math.round(at / CINE_MS);
    if (m <= C.m) m = C.m + 1;                                         // (dos llamadas en el mismo hueco: el cuadro siguiente)
    C.m = m; C.last = at;
    return C;
  }
  // Qué parte del paso del flujo hay que correr el cuadro de la cámara para llegar al instante del cuadro
  // de cine. La toma va con un retraso fijo (lo que tarda en llegar un cuadro, medido al empezar, más
  // un margen): el instante pedido cae, como mucho, medio paso antes o después del último cuadro que
  // llegó, lo justo para correrlo poco. El margen se centra solo, despacio (un cuarto de milisegundo por
  // cuadro como mucho: el paso entre cuadros de cine no se nota).
  function cineLead(C) {
    const clock = S.clock;
    if (!clock || !clock.seq || !S.flowDt || S.flowAt == null) return (C.lead = 0);
    if (C.lag == null) C.lag = clock.lag;
    if (C.hold == null) C.hold = clamp(((clock.period || 1000 / 30) - (typeof framePeriod === 'number' ? framePeriod : 1000 / 60)) / 2, 0, 40);
    const off = C.m * CINE_MS - C.hold - C.lag - S.flowAt;            // ms del instante pedido al último cuadro medido
    C.hold = clamp(C.hold + clamp(0.04 * off, -0.25, 0.25), -40, 80);
    const reach = 50 / S.flowDt;                                       // (no se corre más de 50 ms)
    return (C.lead = clamp(off / S.flowDt, -reach, reach));
  }
  // ── La ventanilla (solo cine chico, solo con el rollo corriendo) ──
  // Una cámara de SÚPER 8 no tiene garfio de registro: la película baila en la ventanilla unas
  // micras de un cuadro a otro (más en vertical, que es por donde tira el garfio), y su motor sin
  // cristal no da exactamente la misma exposición a cada cuadro. Son micras y centésimas de paso,
  // medidas sobre la película: en SÚPER 8 se ven, en SÚPER 16 apenas, y de ½ CUADRO en adelante no
  // existen (ahí sería disfraz). En una foto tampoco: no corre el rollo.
  //   vaivén: deriva lenta (tensión del rollo, 0,4 y 1,1 Hz) + temblor del garfio (~9 Hz, un 30 %)
  //   pulso:  ± EV por cuadro de película (24 por segundo), cada uno parecido al anterior (ρ = 0,4)
  const GATE = { 'SÚPER 8': { x: 12, y: 18, ev: 0.04 }, 'SÚPER 16': { x: 4, y: 6, ev: 0.015 } }, GATE_OVER = 0.012, TAU = Math.PI * 2;
  function gateAt(now, format) {
    const g = GATE[format.name];
    if (!g) { S.gate = null; return null; }
    if (!S.gate || now - S.gate.at > 600) S.gate = { since: now, frame: -1, pulse: 0 };       // el rollo arranca
    const G0 = S.gate, t = now / 1000, ease = 1 - Math.exp(-(now - G0.since) / 300);           // (entra suave: el cuadro no pega un salto)
    const sway = (a, b, c, ph) => 0.5 * Math.sin(TAU * a * t + ph) + 0.2 * Math.sin(TAU * b * t + 1.3 + ph) + 0.3 * Math.sin(TAU * c * t + 2.1 * Math.sin(TAU * 0.31 * t + ph));
    const frame = Math.floor(now / (1000 / 24));
    if (frame !== G0.frame) {
      // (un número por cuadro de película, siempre el mismo para ese cuadro)
      let h = Math.imul(frame ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
      G0.pulse = 0.4 * G0.pulse + 0.9165 * ((h >>> 0) / 2147483648 - 1); G0.frame = frame;
    }
    G0.at = now;
    const um = format.mm * 1000;
    G0.now = { x: ease * g.x * sway(0.43, 1.13, 8.7, 0) / um, y: ease * g.y * sway(0.37, 0.97, 9.4, 1.9) / um, ev: ease * g.ev * clamp(G0.pulse, -2, 2) / 2, over: ease * GATE_OVER };
    return G0.now;
  }
  function renderFilm(source, srcW, srcH, ctx, mirror, variant, options) {
    const urgent = options?.path === 'capture' && !options.motion;
    if (!ensureGl(urgent)) {
      // (una foto con la gráfica perdida no sale en otro estilo: lo dice, y se reintenta)
      if (urgent && !G.failed) throw new Error('FILM: se perdió la gráfica');
      const control = window.flipCaptura;
      if (control?.active()?.camEv || control?.state().proteger) control.set({proteger:false});
      return control?.inspeccion2D(source,srcW,srcH,ctx,mirror,options,S.ev-S.push) || false;
    }
    if (!G.float && window.flipCaptura?.state().proteger) window.flipCaptura.set({proteger:false});
    if (options?.path !== 'capture' && window.flipCaptura?.enHorquilla()) return true;
    const started = performance.now(), opts = options || {};
    const outW = Math.max(1, Math.round(opts.outW || ctx.canvas.width)), outH = Math.max(1, Math.round(opts.outH || ctx.canvas.height));
    const capture = opts.path === 'capture', motion = capture && !!opts.motion;      // «motion»: un cuadro de vídeo, no una foto
    // Grabando vídeo se revela UNA vez por cuadro, al tamaño del vídeo (con tope): lo revela el cuadro
    // del vídeo, a su hora (ver «El rollo de cine»), y lo deja en el «rollo»; el visor enseña el rollo y
    // entretanto solo mide el flujo. Antes lo revelaba el visor, a su paso, y el vídeo copiaba el último:
    // con dos relojes, unos cuadros salían repetidos —con el grano quieto— y otros se perdían.
    let C = null;
    if (motion) {
      const cap = S.video && started < S.video.until ? S.video.cap : topeToma(srcW, srcH), k = Math.min(1, cap / Math.max(outW, outH));
      S.video = { cap, w: Math.max(16, Math.round(outW * k)), h: Math.max(16, Math.round(outH * k)), until: started + 400 };
      C = cineSlot(Number.isFinite(opts.now) ? opts.now : started);
    }
    const filming = !capture && S.video && started < S.video.until && Math.abs(S.video.w / S.video.h - outW / outH) < 0.02;
    if (!capture && S.video && !filming && started >= S.video.until) { S.video = null; if (S.reel) { S.reel.width = S.reel.height = 1; S.reel = null; } }
    // Resolución interna: la de la salida, con tope. La vista previa se revela a su tamaño de verdad
    // (1024 puntos): revelada más pequeña y ampliada después, el grano llegaba emborronado, hecho velo.
    const still = capture && !motion, tope = still ? PHOTO_CAP : VIDEO_CAP, scale = Math.min(1, tope / Math.max(outW, outH)) * (still ? 1 : S.scale);
    const w = filming ? Math.max(16, Math.round(S.video.w * S.scale)) : motion ? Math.max(16, Math.round(S.video.w * S.scale)) : Math.max(16, Math.round(outW * scale));
    const h = filming ? Math.max(16, Math.round(S.video.h * S.scale)) : motion ? Math.max(16, Math.round(S.video.h * S.scale)) : Math.max(16, Math.round(outH * scale));
    const [sx, sy, sw, sh] = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, w, h) : [0, 0, srcW, srcH];
    const stock = physics.STOCKS[variant] ? variant : 'RETRATO400', shut = still ? null : shutterFor(source, started);
    if (!still) S.shut = shut;
    // (el visor, grabando y con un cuadro de cine reciente en el rollo: solo mide)
    const onReel = filming && !!S.reel && started - S.reelAt < 3 * CINE_MS;
    // (la ventanilla: el cuadro se lee un pelo más adentro —para que el vaivén no enseñe el borde— y corrido.
    //  Grabando, se mueve con los cuadros de cine; el visor, al medir, la deja donde la dejó el último)
    const fmt = physics.FORMATS[S.format];
    const gate = motion ? gateAt(C.m * CINE_MS, fmt) : onReel ? (S.gate ? S.gate.now : null) : filming ? gateAt(started, fmt) : (S.gate = null), cw = sw / srcW, ch = sh / srcH;
    const crop = gate ? [sx / srcW + cw * (gate.over / 2 + gate.x), sy / srcH + ch * (gate.over / 2 + gate.y * w / h), cw * (1 - gate.over), ch * (1 - gate.over)] : [sx / srcW, sy / srcH, cw, ch];
    const how = { foto: still && opts.foto ? opts.foto : null, stock, ev: S.ev + (gate ? gate.ev : 0), push: S.push, light: S.light, luces: S.luces / NLU, resplandor: S.resplandor, difusion: S.difusion, acutancia: S.acutancia, format: S.format, paper: S.paper, filter: S.filter, toner: S.toner, printKey: S.printKey, grain: S.grain, mirror, sync: still, live: !still, shutter: shut, crop };
    // El visor libre usa el mismo reloj a 24 Hz. El visor de la toma conserva el cuadro del rollo.
    if (F83.video && !still) how.frame83 = C ? C.m : Math.floor(started / CINE_MS);
    // (cada foto, su polvo: otra tirada por disparo; el grano de la foto sigue fijo)
    if (still) { const nivel = polvoOf(stock); if (nivel > 0) { how.polvo = nivel; how.polvoSeed = Number.isFinite(opts.polvoSeed) ? opts.polvoSeed : Math.floor(Math.random() * 2147483647); } }
    // Captura extendida (captura.js): todo apagado de fábrica → cap === null y la ruta no cambia ni un bit.
    const capMod = globalThis.flipCaptura || null;
    const cap = capMod ? (!still && !opts.hdr ? capMod.tick(source, srcW, srcH, started) : (capMod.active ? capMod.active() : null)) : null;
    if (still && opts.hdr) how.hdr = opts.hdr;
    else if (!capture && !opts.hdr && G.float && globalThis.flipObturador?.activoEnVisor?.()) {
      const obt = globalThis.flipObturador.visor(G.gl, source, srcW, srcH, w, h, { crop, mirror, camEv: cap?.camEv || 0, crf: cap?.crf || capMod?.crf?.() || null, stock, kind: physics.STOCKS[stock]?.kind || 'negative' });
      if (obt) how.hdr = obt;
    } else if (cap && Math.abs(cap.camEv) > 0.005) { how.camEv = cap.camEv; how.crf = cap.crf || null; }
    // Falso color: solo en el visor (nunca en foto ni en vídeo).
    if (!capture && !how.hdr && cap && cap.falsoColor) {
      try { develop(source, w, h, { ...how, falseColor: true, camEv: cap.camEv || 0, crf:cap.crf }); }
      catch (error) { return fallo(error, false, capMod); }
      ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = true;
      ctx.drawImage(G.canvas, 0, 0, outW, outH); ctx.restore();
      S.frame++; S.ms += (performance.now() - started - S.ms) * 0.1;
      S.last = started; pace();
      return true;
    }
    if (onReel) {
      try { if (shut && (shut.fresh || !G.motion.have)) develop(source, w, h, { ...how, measure: true, seed: 0 }); }
      catch (error) { return fallo(error, false, capMod); }
      ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.imageSmoothingEnabled = true;
      ctx.drawImage(S.reel, 0, 0, outW, outH); ctx.restore();
      S.last = started; pace();
      return true;
    }
    if (C && shut) shut.lead = cineLead(C);
    let ready;
    try {
      // (la foto espera a su película; la vista previa sigue con la que hubiera mientras llega la nueva.
      //  El grano de la foto es fijo; el de la vista previa cambia 24 veces por segundo, y el del vídeo,
      //  con cada cuadro de cine)
      if (how.foto) G.foto = new Set();
      ready = develop(source, w, h, { ...how, seed: still ? 7.31 : F83.video ? 0 : C ? cineSeed(C.m) : (Math.floor(started / 42) % 211) * 1.37 }, C?.m);
    } catch (error) { G.foto = null; return fallo(error, still, capMod); }
    // (perdida a media pasada no lanza nada: el lienzo de la gráfica sale vacío. Una foto así no se entrega)
    if (still && perdida(G.gl)) return fallo(new Error('FILM: se perdió la gráfica'), true, capMod);
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
    if (ready) ctx.drawImage(G.canvas, 0, 0, outW, outH);
    else {
      // La primera película todavía se está calculando (un instante): mientras, la cámara tal cual.
      if (mirror) { ctx.translate(outW, 0); ctx.scale(-1, 1); }
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);
    }
    ctx.restore();
    if (how.foto) recortar();
    if (ready && motion) {
      // el cuadro de cine recién revelado, al rollo (de ahí lo toma el visor)
      if (!S.reel) S.reel = document.createElement('canvas');
      if (S.reel.width !== w || S.reel.height !== h) { S.reel.width = w; S.reel.height = h; }
      S.reel.getContext('2d').drawImage(G.canvas, 0, 0); S.reelAt = started;
    }
    if (ready && !S.warmed) { S.warmed = true; for (const key of Object.keys(physics.STOCKS)) ask(mine(key)); }
    if (ready) { S.frame++; S.ms += (performance.now() - started - S.ms) * 0.1; }
    if (!still) { S.last = started; pace(); }
    return true;
  }

  // Revela una imagen suelta entera. El archivo y el visor tienen contextos independientes.
  function developOne(source, options = {}) {
    if (!ensureGl()) return null;
    if (archiveWorker && options.acutancia > 0 && !globalThis.flipFilmAcutancia) importScripts('./film-acutancia.js');
    if (archiveWorker && options.polvo > 0 && !globalThis.flipFilmPolvo) importScripts('./film-polvo.js');
    const w = options.w || source.width || source.videoWidth, h = options.h || source.height || source.videoHeight;
    // El vídeo de archivo y la composición imponen dimensiones. La foto usa la fuente completa.
    return develop(source, w, h, { sized: !!(options.w || options.h),
      stock: options.stock || 'RETRATO400', calibracion: options.calibracion, ev: options.ev || 0, push: options.push || 0, light: options.light | 0, luces: options.luces, resplandor: opticalLevel(options.resplandor), difusion: opticalLevel(options.difusion), acutancia: opticalLevel(options.acutancia), format: options.format == null ? physics.F35 : options.format, live: !!options.live, shutter: options.shutter || null, paper: options.paper, filter: options.filter, toner: options.toner, printKey: printKeyOf(copyValues(options)), grain: options.grain, mirror: !!options.mirror, crop: options.crop, sync: true, seed: options.seed == null ? 7.31 : options.seed, mode: options.mode || 0, hdr: options.hdr || null, camEv: options.camEv || 0, crf: options.crf || null, falseColor: !!options.falseColor, polvo: options.polvo || 0, polvoSeed: options.polvoSeed });
  }
  if (archiveWorker) {
    self.flipFilmArchive = { develop: developOne, photoCap: PHOTO_CAP, available: () => ensureGl() && G.float };
    return;
  }

  // La película de siempre se va calculando en cuanto la app está quieta, para que entrar a FILM sea inmediato.
  setTimeout(() => { try { ask(mine(typeof camFamily !== 'undefined' && camFamily === 'FILM' && physics.STOCKS[camVariant] ? camVariant : 'RETRATO400')); } catch (_) {} }, 1800);

  // Los mandos (su panel está en la página; la consola los vuelve perillas).
  const signed = (v, digits) => (v > 0 ? '+' : v < 0 ? '-' : '') + (digits && Math.abs(v) % 1 ? Math.abs(v).toFixed(1) : String(Math.round(Math.abs(v))));
  const colorNegative = kind => kind === 'negative';
  const KNOBS = [
    ['filmEv', 'vFilmEv', () => Math.round(S.ev * 3), v => { S.ev = clamp(v / 3, -2, 2); }, v => signed(v / 3, 1)],
    ['filmPush', 'vFilmPush', () => S.push, v => { S.push = clamp(v, -1, 2); }, v => signed(v)],
    ['filmFormat', 'vFilmFormat', () => S.format, v => { S.format = clamp(v, 0, NFMT); }, v => physics.FORMATS[v].name],
    ['filmPaper', 'vFilmPaper', () => Math.min(S.paper, papersOf(kindNow())), v => { S.paper = clamp(v, 0, NP); }, v => physics.PAPERS[v].name, kind => kind !== 'reversal'],
    ['filmFilter', 'vFilmFilter', () => S.filter, v => { S.filter = clamp(v, 0, NF); }, v => physics.FILTERS[v].name, kind => kind === 'mono'],
    ['filmToner', 'vFilmToner', () => S.toner, v => { S.toner = clamp(v, 0, NT); }, v => physics.TONERS[v].name, kind => kind === 'mono'],
    ['filmLight', 'vFilmLight', () => S.light, v => { S.light = clamp(v, 0, NL); }, v => physics.LIGHTS[v].name, kind => kind !== 'mono'],
    ['filmLuces', 'vFilmLuces', () => S.luces, v => { S.luces = clamp(v, 0, NLU); }, v => String(v), kind => kind !== 'mono'],
    ['filmVelocidad', 'vFilmVelocidad', () => (S.velocidad === NVEL && globalThis.flipEscucha?.waits()) || (S.velocidad < 0 && !globalThis.flipManual?.rapidas().includes(S.velocidad)) ? 0 : S.velocidad, v => { S.velocidad = velocidadDe(v); }, velLabel, () => !!G.gl && G.float && !document.body.classList.contains('cam-video')],
    ['filmResplandor', 'vFilmResplandor', () => S.resplandor, v => { S.resplandor = clamp(v, 0, NOPT); }, v => String(v)],
    ['filmDifusion', 'vFilmDifusion', () => S.difusion, v => { S.difusion = clamp(v, 0, NOPT); }, v => String(v)],
    ['filmGrain', 'vFilmGrain', () => (S.grain ? 1 : 0), v => { S.grain = v > 0; }, v => (v ? 'SÍ' : 'NO')],
    ['filmCyan', 'vFilmCyan', () => S.cyan, v => { S.cyan = cc(v); }, signed, colorNegative],
    ['filmMagenta', 'vFilmMagenta', () => S.magenta, v => { S.magenta = cc(v); }, signed, colorNegative],
    ['filmYellow', 'vFilmYellow', () => S.yellow, v => { S.yellow = cc(v); }, signed, colorNegative],
    ['filmCopy', 'vFilmCopy', () => Math.round(S.copy * 3), v => { S.copy = clamp(v / 3, -2, 2); }, v => signed(v / 3, 1), colorNegative],
    ['filmAcutancia', 'vFilmAcutancia', () => S.acutancia, v => { S.acutancia = opticalLevel(v); }, String],
    ['filmPolvo', 'vFilmPolvo', () => polvoOf(stockNow()), v => { S.polvo[stockNow()] = clamp(v, 0, NPOLVO); }, String, () => !document.body.classList.contains('cam-video')],
  ];
  // (cada película enseña solo los mandos que le tocan: una diapositiva no lleva papel; el filtro y el
  //  virado son del blanco y negro; la luz de la escena, del color)
  function kindNow() { const stock = typeof camFamily !== 'undefined' && camFamily === 'FILM' && physics.STOCKS[camVariant]; return stock ? stock.kind : 'negative'; }
  function syncUI() {
    if (typeof camFamily !== 'undefined' && camFamily === 'CLON') return;
    const kind = kindNow(), paper = $('filmPaper'), lut = $('filmLut');
    if (paper && +paper.max !== papersOf(kind)) paper.max = String(papersOf(kind));      // (SALA, solo en los negativos de color)
    if (lut && lut.hidden !== (kind === 'mono')) lut.hidden = kind === 'mono';
    for (const [id, out, get, , text, when] of KNOBS) {
      const input = $(id), value = get(); if (!input) continue;
      if (+input.value !== value) input.value = value;
      const label = $(out), shown = text(value); if (label && label.textContent !== shown) label.textContent = shown;
      const row = input.closest('.film-ctrl-row'), hide = !!when && !when(kind);
      if (row && row.hidden !== hide) row.hidden = hide;
    }
  }
  for (const [id, , , set] of KNOBS) { const input = $(id); if (input) input.addEventListener('input', event => { if (typeof camFamily !== 'undefined' && camFamily === 'CLON') return; set(Math.round(+event.target.value)); save(); syncUI(); }); }
  syncUI();

  window.renderFilm = renderFilm;
  window.flipFilm = {
    physics, optica: globalThis.flipFilmOptica || null, release, syncUI, develop: developOne, photoCap: PHOTO_CAP,
    admiteHorquilla: () => ensureGl() && G.float,
    // (el lado mayor de textura de la gráfica de FILM, si ya la hay: 0 si aún no)
    maxTextura: () => G.maxTex || 0,
    gl: () => (ensureGl() && G.float ? G.gl : null),
    uploadCrf: lut => (ensureGl() ? (uploadCrf(G.gl, lut), G.tex.crf) : null),
    calibracion(modo) {
      if (modo === undefined) return calibracion;
      if (modo !== 'normal' && modo !== 'fabrica' && modo !== 'v138') throw Error('Calibración desconocida');
      if (modo !== calibracion) {
        calibracion = modo; G.film = null; lit.clear(); shoulders.clear();
        G.motion.have = G.motion.flow = false; S.reel = null;
      }
      return calibracion;
    },
    // Si el navegador no ofrece la gráfica en el trabajador, se presta el motor a un contexto aparte.
    archiveRenderer() {
      const state = gpuState();
      return {
        develop(source, options) {
          const camera = G;
          G = state;
          try { return developOne(source, options); } finally { G = camera; }
        },
        // (un RAW entra como luz lineal ya en esta gráfica: crudo-sensor.js la pone y develop la recibe en options.hdr)
        gl() { const camera = G; G = state; try { return ensureGl() && G.float ? G.gl : null; } finally { G = camera; } },
        close: () => releaseGpu(state),
      };
    },
    // Lee el lienzo del motor (RGBA de 8 bits, de arriba abajo).
    read() { const gl = G.gl, w = G.canvas.width, h = G.canvas.height, raw = new Uint8Array(w * h * 4), out = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw); for (let y = 0; y < h; y++) out.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); return { data: out, w, h }; },
    set(values) { if (values.ev != null) S.ev = clamp(+values.ev, -2, 2); if (values.push != null) S.push = clamp(Math.round(+values.push), -1, 2); if (values.format != null) S.format = clamp(Math.round(+values.format), 0, NFMT); if (values.paper != null) S.paper = clamp(Math.round(+values.paper), 0, NP); if (values.filter != null) S.filter = clamp(Math.round(+values.filter), 0, NF); if (values.toner != null) S.toner = clamp(Math.round(+values.toner), 0, NT); if (values.light != null) S.light = clamp(Math.round(+values.light), 0, NL); if (values.luces != null) S.luces = clamp(Math.round(+values.luces), 0, NLU); if (values.velocidad != null) S.velocidad = velocidadDe(values.velocidad); if (values.resplandor != null) S.resplandor = opticalLevel(values.resplandor); if (values.difusion != null) S.difusion = opticalLevel(values.difusion); if (values.acutancia != null) S.acutancia = opticalLevel(values.acutancia); if (values.polvo != null) S.polvo[stockNow()] = clamp(Math.round(+values.polvo || 0), 0, NPOLVO); if (values.grain != null) S.grain = !!values.grain; if (values.shutter != null) S.shutter = !!values.shutter; setCopy(values); save(); syncUI(); if (values.velocidad != null) globalThis.flipManual?.sync(); return settings(); },
    // Avisa cuando las tablas de una película están listas (por omisión, con los ajustes puestos).
    ready: (stock, push = S.push, paper = S.paper, filter = S.filter, toner = S.toner) => ask(idOf(physics.STOCKS[stock] ? stock : 'RETRATO400', push, paper, filter, toner, S.printKey)).then(() => true),
    // (pruebas) olvida el cuadro anterior del obturador
    forgetMotion() { G.motion.have = G.motion.flow = false; },
    settings,
    // Las marcas @ de F83 distinguen tablas en la caché. La película y sus ajustes conservan su identidad pública.
    state: () => ({ worker: !!worker, waiting: waiting.size + Number(!!busy && !waiting.has(busy)) + Number(!!view && !waiting.has(view)), made: made.size, gl: !!G.gl, float: G.float, failed: G.failed, lost: G.lost, frame: S.frame, ms: +S.ms.toFixed(2), film: G.film && G.film.split('@', 1)[0], optica: G.optica, size: G.canvas ? [G.canvas.width, G.canvas.height] : null, tier: S.tier, scale: S.scale, shutter: S.shutter, shuttering: !!S.shut, amount: +S.amount.toFixed(3), cameraMs: S.clock ? Math.round(S.clock.period) : 0, gap: Math.round(S.gap), gate: S.gate && S.gate.now ? { x: +S.gate.now.x.toFixed(5), y: +S.gate.now.y.toFixed(5), ev: +S.gate.now.ev.toFixed(4) } : null, filming: !!(S.video && performance.now() < S.video.until), reel: S.reel ? [S.reel.width, S.reel.height] : null, cine: S.cine ? { m: S.cine.m, lead: +(S.cine.lead || 0).toFixed(3), hold: +(S.cine.hold || 0).toFixed(1), lag: S.cine.lag == null ? null : +S.cine.lag.toFixed(1) } : null }),
  };
})();
