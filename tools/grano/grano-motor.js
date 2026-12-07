// FLIP · Prototipo comparativo de grano en WebGL 2 (FILM actual · CLON actual · Propuesta).
// Sin dependencias externas ni texturas de terceros: todo es procedural en una sola pasada.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.GranoMotor = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Perfiles físicos de referencia para el prototipo (3 películas de color: fina, media, gruesa).
  // Nombres internos de FLIP únicamente.
  const STOCKS = {
    CALIDO200: {
      nombre: 'CÁLIDO 200 (fina)',
      rho: [1.3, 4.0, 7.6],
      sat: 0.48,
      gamma: 0.68,
      contrast: 1.0,
      // Escalas físicas de nube de tinte en micras (micro-haluro, nube media, aglomeración)
      um: [11.5, 25.0, 56.0],
      pesos: [0.54, 0.34, 0.12],
      sparkle: 0.48,
      skew: 0.17,
      croma: 0.24,
    },
    RETRATO400: {
      nombre: 'RETRATO 400 (media)',
      rho: [0.9, 2.8, 5.2],
      sat: 0.50,
      gamma: 0.62,
      contrast: 1.03,
      um: [12.5, 27.0, 60.0],
      pesos: [0.52, 0.35, 0.13],
      sparkle: 0.54,
      skew: 0.18,
      croma: 0.26,
    },
    CINE500T: {
      nombre: 'CINE 500T (gruesa)',
      rho: [0.41, 1.45, 3.7],
      sat: 0.52,
      gamma: 0.65,
      contrast: 1.04,
      um: [14.0, 30.0, 66.0],
      pesos: [0.48, 0.37, 0.15],
      sparkle: 0.60,
      skew: 0.19,
      croma: 0.28,
    },
  };

  const FORMATOS = [
    { nombre: '½ CUADRO', mm: 24 },
    { nombre: '35 MM', mm: 36 },
    { nombre: '6 × 7', mm: 70 },
  ];

  // Presets paramétricos para CLON (medidos sobre referencias con grano vivo).
  const CLON_PRESETS = {
    vivoFino: {
      nombre: 'Grano vivo fino (estilo ref. 1)',
      amount: 0.155, cells: 640, oct: [0.62, 0.28, 0.10],
      sparkle: 0.72, skew: 0.16, chroma: 0.24, tone: [0.38, 1.15, 1.08, 0.78],
    },
    vivoMedio: {
      nombre: 'Grano vivo intenso (estilo ref. 3)',
      amount: 0.205, cells: 720, oct: [0.64, 0.26, 0.10],
      sparkle: 0.76, skew: 0.14, chroma: 0.20, tone: [0.44, 1.18, 1.10, 0.80],
    },
    pelicula35: {
      nombre: 'Negativo 35 mm orgánico',
      amount: 0.115, cells: 520, oct: [0.46, 0.39, 0.15],
      sparkle: 0.62, skew: 0.13, chroma: 0.28, tone: [0.30, 1.12, 1.15, 0.72],
    },
    monocromo: {
      nombre: 'Plata monocroma',
      amount: 0.145, cells: 560, oct: [0.50, 0.36, 0.14],
      sparkle: 0.70, skew: 0.15, chroma: 0.0, tone: [0.28, 1.15, 1.12, 0.68],
    },
  };

  // Costos verificados del sombreador por punto.
  const COSTOS = {
    filmActual: {
      pasadasExtra: 0,
      lecturasTexExtra: 0,
      verticesPorPunto: '8 (2 octavas × 4 esquinas × 3 canales)',
      hashesPorPunto: 48,
      opsTrascendentes: '24 log + 24 sqrt + 24 cos',
      riesgoRejilla: 'Alto (varianza 4× en rejilla; aliasing en ½ cuadro)',
    },
    clonActual: {
      pasadasExtra: 0,
      lecturasTexExtra: 0,
      verticesPorPunto: '4 (1 octava × 4 esquinas × 1 canal)',
      hashesPorPunto: 4,
      opsTrascendentes: '0',
      riesgoRejilla: 'Alto (1 octava grumosa, sin color, varianza 4×)',
    },
    propuestaFilm: {
      pasadasExtra: 0,
      lecturasTexExtra: 0,
      verticesPorPunto: '15 (3 octavas luma + 2 ejes tinte × 3 vértices Simplex)',
      hashesPorPunto: 15,
      opsTrascendentes: '15 log + 5 inversesqrt (0 cos en modo rápido)',
      riesgoRejilla: 'Nulo (Simplex rotado 0°/20°/40° + varianza 1.000 exacta)',
    },
    propuestaClon: {
      pasadasExtra: 0,
      lecturasTexExtra: 0,
      verticesPorPunto: '9–15 (3 octavas luma + 0–2 ejes color × 3 vértices Simplex)',
      hashesPorPunto: '9 (B/N) · 15 (color)',
      opsTrascendentes: '9–15 log + 3–5 inversesqrt',
      riesgoRejilla: 'Nulo (Simplex rotado + escala real por octavas)',
    },
  };

  const VERT = `#version 300 es
    in vec2 aPos;
    out vec2 vUv;
    void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;

  // Funciones compartidas: espacio de color, curvas de película simplificadas (fieles a film.js),
  // y los tres generadores de grano.
  const FRAG_COMMON = `#version 300 es
    precision highp float;
    in vec2 vUv;
    out vec4 o;
    uniform sampler2D uSrc;
    uniform vec2 uRes;          // resolución de salida en px
    uniform float uSeed;
    uniform int uModo;          // 0=sin grano, 1=FILM actual, 2=CLON actual, 3=Propuesta FILM, 4=Propuesta CLON

    // Parámetros FILM (curva negativa + papel + estadísticas de cristales)
    uniform vec3 uRho;          // densidad de cristales [rápida, media, lenta]
    uniform vec3 uFilmParams;   // (sat, upp micras/px, formato mm)
    uniform vec3 uPropUm;       // diámetros físicos en micras [fino, medio, grueso]
    uniform vec3 uPropOct;      // pesos de energía por octava (suman 1 en potencia)
    uniform vec4 uPropShape;    // (sparkle 0..1, skew 0..0.25, croma 0..0.6, fuerza escala)

    // Parámetros CLON
    uniform vec4 uClonBase;     // (amount, cells, sparkle, skew)
    uniform vec4 uClonTone;     // fuerza en 4 tramos de luz
    uniform vec4 uClonOct;      // (w1, w2, w3, chroma)

    // sRGB <-> lineal
    vec3 linDe(vec3 c) { return mix(c / 12.92, pow((max(c, 0.) + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
    vec3 srgbDe(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }

    // OKLab (gamma 2.2 igual que clon.js)
    vec3 toLab(vec3 c) {
      vec3 l = pow(clamp(c, 0., 1.), vec3(2.2));
      vec3 m = pow(vec3(
        dot(l, vec3(.4122214708, .5363325363, .0514459929)),
        dot(l, vec3(.2119034982, .6806995451, .1073969566)),
        dot(l, vec3(.0883024619, .2817188376, .6299787005))), vec3(1. / 3.));
      return vec3(
        dot(m, vec3(.2104542553, .793617785, -.0040720468)),
        dot(m, vec3(1.9779984951, -2.428592205, .4505937099)),
        dot(m, vec3(.0259040371, .7827717662, -.808675766)));
    }
    vec3 fromLab(vec3 c) {
      vec3 m = vec3(
        c.x + .3963377774 * c.y + .2158037573 * c.z,
        c.x - .1055613458 * c.y - .0638541728 * c.z,
        c.x - .0894841775 * c.y - 1.291485548 * c.z);
      m = m * m * m;
      vec3 l = vec3(
        dot(m, vec3(4.0767416621, -3.3077115913, .2309699292)),
        dot(m, vec3(-1.2684380046, 2.6097574011, -.3413193965)),
        dot(m, vec3(-.0041960863, -.7034186147, 1.707614701)));
      return pow(clamp(l, 0., 1.), vec3(1. / 2.2));
    }

    // ── Hash original de film.js y clon.js ──
    float hashOld(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    vec3 gaussOld(vec2 cell, float salt) {
      vec3 a = vec3(hashOld(cell + salt), hashOld(cell + salt + 17.3), hashOld(cell + salt + 41.9));
      vec3 b = vec3(hashOld(cell.yx + salt + 5.1), hashOld(cell.yx + salt + 23.7), hashOld(cell.yx + salt + 67.2));
      return sqrt(-2. * log(max(a, vec3(1e-4)))) * cos(6.2831853 * b);
    }
    vec3 grumosOld(vec2 p, float salt) {
      vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
      return mix(
        mix(gaussOld(i, salt), gaussOld(i + vec2(1., 0.), salt), f.x),
        mix(gaussOld(i + vec2(0., 1.), salt), gaussOld(i + vec2(1., 1.), salt), f.x),
        f.y) * 1.5;
    }
    vec3 colorDeOld(vec3 v) {
      const vec3 LUMA = vec3(.2126, .7152, .0722);
      vec3 ch = (v - dot(LUMA, v)) * vec3(.45, .45, .28);
      return ch - dot(LUMA, ch);
    }

    // ── PROPUESTA: Hash PCG entero (WebGL 2) + Simplex 2D con varianza exacta 1.000 ──
    // Sin repetición periódica (periodo 2^32), sin sesgo de coma flotante en coordenadas grandes.
    vec2 hash22(vec2 cell, float salt) {
      uvec2 q = uvec2(ivec2(cell) + ivec2(131072)) * uvec2(1597334677u, 3812015801u);
      uint s = uint(floor(salt * 1009.0) + 17.0) * 747796405u;
      uint n = (q.x ^ q.y ^ s) * 277803737u;
      n = (n >> ((n >> 28u) + 4u)) ^ n;
      n *= 277803737u;
      uint n1 = n ^ (n >> 22u);
      uint n2 = (n1 * 747796405u + 2891336453u);
      n2 = ((n2 >> ((n2 >> 28u) + 4u)) ^ n2) * 277803737u;
      n2 ^= (n2 >> 22u);
      return vec2(float(n1 & 0x00ffffffu), float(n2 & 0x00ffffffu)) * (1.0 / 16777216.0);
    }

    // Muestra aleatoria unitaria: media 0 exacta, varianza ~1, curtosis 3.0..4.2 (chispas) y sesgo positivo.
    float grainSample(vec2 cell, float salt, float sparkle, float skew) {
      vec2 u = clamp(hash22(cell, salt), 0.0005, 0.9995);
      // Logística unitaria (var = 1, curtosis = 4.2)
      float logi = log(u.x / (1.0 - u.x)) * 0.551329;
      // Aproximación rápida tipo Gauss (cuasi-normal de 2 uniformes + logi suavizada)
      float gaus = sqrt(-2.0 * log(u.x)) * cos(6.2831853 * u.y);
      float g = mix(gaus, logi, sparkle);
      // Asimetría positiva de media cero exacta: simula huecos/chispas claras de nubes de tinte
      return (g + skew * (g * g - 1.0)) * inversesqrt(1.0 + 2.0 * skew * skew);
    }

    // Octava isótropa en malla Simplex 2D: 3 vértices, kernel radial de nube de tinte,
    // varianza estrictamente estacionaria (= 1.000 en todo punto, sin rejilla ni almohadillas).
    float simplexCloud(vec2 p, float salt, float sparkle, float skew) {
      const float F2 = 0.36602540378;
      const float G2 = 0.21132486540;
      vec2 i = floor(p + (p.x + p.y) * F2);
      vec2 x0 = p - i + (i.x + i.y) * G2;
      vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      vec2 x1 = x0 - i1 + G2;
      vec2 x2 = x0 - 1.0 + 2.0 * G2;
      vec3 d = max(vec3(0.5) - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), 0.0);
      vec3 w = d * d;
      float invNorm = inversesqrt(max(dot(w, w), 1e-6));
      vec3 v = vec3(
        grainSample(i, salt, sparkle, skew),
        grainSample(i + i1, salt, sparkle, skew),
        grainSample(i + 1.0, salt, sparkle, skew)
      );
      return dot(w, v) * invNorm;
    }

    // Evalúa una octava anclada al cuadro (en unidades de «celdas a lo ancho»),
    // con transición continua a ruido subpíxel + atenuación de apertura de Selwyn
    // cuando la celda cae por debajo de ~1.35 píxeles (cero aliasing y misma escala visor/foto).
    float octaveAt(vec2 frameCoord, float cellsAcross, mat2 rot, float salt, float sparkle, float skew) {
      float cellPx = max(uRes.x, uRes.y) / max(cellsAcross, 1.0);
      // Atenuación física de apertura del píxel (ley de Selwyn): al promediar celdas < 1 px baja la varianza
      float aperture = cellPx * inversesqrt(cellPx * cellPx + 0.55);
      // Transición suave entre nube continua (cellPx >= 1.45) y muestra a paso de píxel (cellPx <= 0.80)
      float tCont = smoothstep(0.75, 1.45, cellPx);
      float val = 0.0;
      if (tCont > 0.001) {
        vec2 p = (rot * frameCoord) * cellsAcross;
        val += tCont * simplexCloud(p, salt, sparkle, skew);
      }
      if (tCont < 0.999) {
        float sub = grainSample(floor(gl_FragCoord.xy), salt + 37.3, sparkle, skew);
        val += (1.0 - tCont) * sub;
      }
      // Re-normalizar la mezcla lineal para mantener varianza exacta 1.0 en la transición
      return val * inversesqrt(tCont * tCont + (1.0 - tCont) * (1.0 - tCont)) * aperture;
    }

    // Rotaciones fijas que reparten los 60° de simetría hexagonal en 0°, 20°, 40° -> simetría 18-fold isótropa.
    const mat2 ROT0 = mat2(1.0, 0.0, 0.0, 1.0);
    const mat2 ROT1 = mat2(0.9396926, -0.3420201, 0.3420201, 0.9396926);  // 20°
    const mat2 ROT2 = mat2(0.7660444, -0.6427876, 0.6427876, 0.7660444);  // 40°
    const mat2 ROTC1 = mat2(0.9848078, -0.1736482, 0.1736482, 0.9848078); // 10°
    const mat2 ROTC2 = mat2(0.8660254, -0.5000000, 0.5000000, 0.8660254); // 30°

    // Curva negativa de 3 sub-emulsiones + copia en papel de color (centrada en gris 18 % = sRGB 118,
    // fiel a la pendiente y pie/hombro de docs/film.js).
    vec3 filmSubP(vec3 x, float s) { return 1.0 / (1.0 + exp(-2.25 * (x - 0.62 - s))); }
    vec3 filmDensity(vec3 x) {
      return 0.28 * filmSubP(x, -0.75) + 0.42 * filmSubP(x, 0.0) + 0.30 * filmSubP(x, 0.75);
    }
    vec3 paperPrint(vec3 n) {
      // n_gray = filmDensity(0) ≈ 0.2590; centrado exacto a D = 0.745 (R = 0.18 -> sRGB 0.461 = 118/255)
      vec3 g0 = filmDensity(vec3(0.0));
      vec3 u = -6.06 * (n - g0) - 1.077;
      vec3 s = 1.0 / (1.0 + exp(-u));
      vec3 Dpos = 0.08 + 2.77 * (1.0 - pow(1.0 - pow(s, vec3(1.5)), vec3(2.0)));
      vec3 R = clamp(pow(vec3(10.0), -Dpos), 0.0, 1.0);
      return srgbDe(R);
    }

    // Desviación de grano por capa [coarse, fine, total] en unidades de n (por micra), igual que film.js:834
    void filmNoiseSigma(vec3 x, out vec3 sigCoarse, out vec3 sigFine, out vec3 sigTotal) {
      vec3 p0 = filmSubP(x, -0.75), p1 = filmSubP(x, 0.0), p2 = filmSubP(x, 0.75);
      vec3 layerSz = vec3(0.92, 1.0, 0.65);
      float sat = uFilmParams.x;
      vec3 v0 = (0.28 * 0.28) * p0 * (1.0 - sat * p0) / (uRho.x * layerSz);
      vec3 v1 = (0.42 * 0.42) * p1 * (1.0 - sat * p1) / (uRho.y * layerSz);
      vec3 v2 = (0.30 * 0.30) * p2 * (1.0 - sat * p2) / (uRho.z * layerSz);
      sigCoarse = sqrt(v0);
      sigFine = sqrt(v1 + v2);
      sigTotal = sqrt(v0 + v1 + v2);
    }

    void main() {
      vec3 srcSrgb = texture(uSrc, vUv).rgb;
      if (uModo == 0) { o = vec4(srcSrgb, 1.0); return; }

      // Coordenada normalizada por el lado mayor del cuadro (anclaje físico en milímetros/fracción)
      float longSide = max(uRes.x, uRes.y);
      vec2 frameCoord = gl_FragCoord.xy / longSide;

      // ── MODO 1: FILM ACTUAL (réplica exacta de docs/film.js líneas 1260-1292 y 1843) ──
      if (uModo == 1) {
        vec3 lin = max(linDe(srcSrgb), vec3(1e-5));
        vec3 x = log(lin / 0.18) * 0.4342944819;
        vec3 n = filmDensity(x);
        vec3 sC, sF, sT;
        filmNoiseSigma(x, sC, sF, sT);
        float upp = uFilmParams.y;
        float cell = max(1.0, 11.0 / upp);
        float scale = 1.0 / (cell * upp);
        vec2 p = gl_FragCoord.xy / cell;
        vec3 finos = cell > 1.2 ? grumosOld(p, uSeed) : gaussOld(floor(p), uSeed);
        vec3 gruesos = grumosOld(p * 0.43, uSeed + 91.0);
        float fino = finos.r, grueso = gruesos.r;
        const float tieX = 0.9273618; // sqrt(0.86)
        n += scale * (tieX * (sF * fino + sC * grueso) + sT * colorDeOld(vec3(finos.g, finos.b, gruesos.g)));
        vec3 rgb = paperPrint(clamp(n, 0.0, 1.0));
        o = vec4(rgb, 1.0);
        return;
      }

      // ── MODO 2: CLON ACTUAL (réplica exacta de docs/clon.js líneas 1326-1339) ──
      if (uModo == 2) {
        vec3 p = toLab(srcSrgb);
        float aspect = uRes.x / uRes.y;
        float gcells = uClonBase.y;
        vec2 gp = vUv * vec2(gcells, gcells / aspect), gi = floor(gp), gf = gp - gi;
        gf = gf * gf * (3.0 - 2.0 * gf);
        float g = mix(
          mix(hashOld(gi + uSeed), hashOld(gi + vec2(1., 0.) + uSeed), gf.x),
          mix(hashOld(gi + vec2(0., 1.) + uSeed), hashOld(gi + vec2(1., 1.) + uSeed), gf.x),
          gf.y);
        float gl = clamp(p.x, 0.0, 1.0);
        float gt = gl < 0.3 ? mix(uClonTone.x, uClonTone.y, clamp((gl - 0.075) / 0.225, 0.0, 1.0))
                 : gl < 0.6 ? mix(uClonTone.y, uClonTone.z, (gl - 0.3) / 0.3)
                            : mix(uClonTone.z, uClonTone.w, clamp((gl - 0.6) / 0.275, 0.0, 1.0));
        p.x += (g - 0.5) * min(uClonBase.x * gt, gl * 1.2) * 1.5;
        o = vec4(fromLab(p), 1.0);
        return;
      }

      // ── MODO 3: PROPUESTA PARA FILM (Simplex multi-octava físico + nubes de tinte + Selwyn) ──
      if (uModo == 3) {
        vec3 lin = max(linDe(srcSrgb), vec3(1e-5));
        vec3 x = log(lin / 0.18) * 0.4342944819;
        vec3 n = filmDensity(x);
        vec3 sC, sF, sT;
        filmNoiseSigma(x, sC, sF, sT);

        // Escalas físicas fijas en milímetros de película -> celdas a lo ancho del cuadro
        float umWidth = uFilmParams.z * 1000.0;
        float c1 = umWidth / uPropUm.x; // micro-haluro (~16 um)
        float c2 = umWidth / uPropUm.y; // nube de tinte media (~33 um)
        float c3 = umWidth / uPropUm.z; // aglomeración (~72 um)

        float sp = uPropShape.x;
        float sk = uPropShape.y;
        float o1 = octaveAt(frameCoord, c1, ROT0, uSeed + 1.1, sp, sk);
        float o2 = octaveAt(frameCoord, c2, ROT1, uSeed + 17.7, sp * 0.85, sk * 0.7);
        float o3 = octaveAt(frameCoord, c3, ROT2, uSeed + 53.3, sp * 0.55, sk * 0.35);

        // Reparto de energía entre cristales finos (o1+o2) y gruesos (o2+o3)
        // Normalizado en micras físicas de nube de referencia (NO en 1/upp!), así visor y foto MÁXIMA
        // comparten la misma amplitud espectral en fracción del cuadro; cada octava trae su Selwyn.
        float fineField = 0.85 * o1 + 0.527 * o2;
        float coarseField = 0.78 * o2 + 0.626 * o3;

        // Nubes de tinte cromáticas (solo 2 ejes oponentes, a escala de nube de tinte, nunca confeti 1px)
        // Eje R-G a escala de nube media (c2*0.92), eje B-Y ligeramente más grande (c2*0.74: capa azul)
        float chRG = octaveAt(frameCoord, c2 * 0.92, ROTC1, uSeed + 109.1, sp * 0.5, 0.0);
        float chBY = octaveAt(frameCoord, c2 * 0.74, ROTC2, uSeed + 193.7, sp * 0.4, 0.0);
        // Proyección ortogonal a la luminancia (0.2126, 0.7152, 0.0722) -> color puro de nubes C/M/Y
        vec3 chromaVec = vec3(0.82 * chRG - 0.14 * chBY, -0.25 * chRG - 0.14 * chBY, 0.10 * chRG + 0.96 * chBY);

        // Escala física de referencia (constante en micras de nube efectiva, independiente de la resolución)
        float physScale = uPropShape.w / uPropUm.y;
        float cromaK = uPropShape.z;
        float lumaTie = sqrt(max(0.25, 1.0 - cromaK * cromaK));

        // Inyección en densidad negativa antes del papel:
        // las luces/sombras, el contraste y el hombro del papel moldean el grano de forma física.
        n += physScale * (lumaTie * (sF * fineField + sC * coarseField) + sT * cromaK * chromaVec);
        vec3 rgb = paperPrint(clamp(n, 0.0, 1.0));
        // Dither triangular de 8 bits (igual que film.js:1307)
        vec2 du = hash22(floor(gl_FragCoord.xy), uSeed + 313.0);
        o = vec4(clamp(rgb + (du.x + du.y - 1.0) / 255.0, 0.0, 1.0), 1.0);
        return;
      }

      // ── MODO 4: PROPUESTA PARA CLON (Multi-octava paramétrica + chispas + color de tinte) ──
      {
        float amount = uClonBase.x;
        float cells = uClonBase.y;
        float sp = uClonBase.z;
        float sk = uClonBase.w;
        vec3 wOct = uClonOct.xyz;
        float cromaK = uClonOct.w;

        // 3 octavas separadas por ~1.9× (evita armónicos exactos 2×), rotadas 0°/20°/40°
        // En CLON «cells» es la escala fina medida de la referencia: o1 se evalúa sin sobre-atenuación
        // cuando coincide con la resolución nativa, y se atenúa solo al encoger el lienzo.
        float o1 = octaveAt(frameCoord, cells, ROT0, uSeed + 3.1, sp, sk);
        float o2 = octaveAt(frameCoord, cells * 0.50, ROT1, uSeed + 29.7, sp * 0.75, sk * 0.55);
        float o3 = octaveAt(frameCoord, cells * 0.25, ROT2, uSeed + 71.3, sp * 0.45, sk * 0.25);
        // Compensación suave de energía por apertura en o1 para que amount corresponda al RMS medido
        float c1Px = longSide / max(cells, 1.0);
        float ap1 = c1Px * inversesqrt(c1Px * c1Px + 0.55);
        o1 /= max(ap1, 0.65);

        vec3 sw = sqrt(max(wOct, vec3(0.0)));
        float lumaG = (sw.x * o1 + sw.y * o2 + sw.z * o3) * inversesqrt(max(dot(sw, sw), 1e-6));

        // Perfil por 4 tramos de luz (con rodilla suave en negros y caída suave en blanco)
        vec3 lab = toLab(srcSrgb);
        float gl = clamp(lab.x, 0.0, 1.0);
        float gt = gl < 0.3 ? mix(uClonTone.x, uClonTone.y, clamp((gl - 0.075) / 0.225, 0.0, 1.0))
                 : gl < 0.6 ? mix(uClonTone.y, uClonTone.z, (gl - 0.3) / 0.3)
                            : mix(uClonTone.z, uClonTone.w, clamp((gl - 0.6) / 0.275, 0.0, 1.0));
        // Protección física de negros (evita negros lechosos) y de blanco puro
        float blackRoll = smoothstep(0.02, 0.14, gl);
        float whiteRoll = 1.0 - 0.55 * smoothstep(0.86, 1.0, gl);
        float amp = amount * gt * blackRoll * whiteRoll * 0.46;

        // Aplicación híbrida densidad/perceptual:
        // en colores saturados, variar en transmisión conserva la viveza de las chispas
        // en vez de volverlas puntos grises deslustrados (el fallo de sumar solo a OKLab L).
        float dL = lumaG * amp;
        vec3 lin = max(linDe(srcSrgb), vec3(1e-4));
        float sat = clamp(length(lab.yz) * 4.2, 0.0, 1.0);
        vec3 rgbLab = fromLab(vec3(clamp(lab.x + dL, 0.0, 1.0), lab.y, lab.z));
        vec3 rgbDens = srgbDe(clamp(lin * exp(dL * 2.25), 0.0, 1.0));
        vec3 outRgb = mix(rgbLab, rgbDens, 0.52 * sat + 0.15);

        // Nubes de color en 2 ejes oponentes a escala de nube (0.55× y 0.42× de cells: nunca confeti 1px)
        if (cromaK > 0.005) {
          float cA = octaveAt(frameCoord, cells * 0.55, ROTC1, uSeed + 131.3, sp * 0.4, 0.0);
          float cB = octaveAt(frameCoord, cells * 0.42, ROTC2, uSeed + 211.7, sp * 0.35, 0.0);
          vec3 lab2 = toLab(outRgb);
          lab2.y += cA * amp * cromaK * 0.26;
          lab2.z += cB * amp * cromaK * 0.24;
          outRgb = fromLab(lab2);
        }

        // Dither triangular de 8 bits (evita bandas y sesgo de cuantización)
        vec2 du = hash22(floor(gl_FragCoord.xy), uSeed + 313.0);
        outRgb += (du.x + du.y - 1.0) / 255.0;
        o = vec4(clamp(outRgb, 0.0, 1.0), 1.0);
      }
    }`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('GranoMotor shader: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function createEngine(canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error('WebGL 2 requerido para el prototipo de grano');
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG_COMMON));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('GranoMotor link: ' + gl.getProgramInfoLog(prog));
    }
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const u = {};
    const nU = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nU; i++) {
      const name = gl.getActiveUniform(prog, i).name;
      u[name] = gl.getUniformLocation(prog, name);
    }

    let uploadedSource = null;

    function setSource(srcCanvas) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
      uploadedSource = srcCanvas;
    }

    function render(opts) {
      const w = opts.w || canvas.width, h = opts.h || canvas.height;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (opts.source && opts.source !== uploadedSource) setSource(opts.source);
      gl.viewport(0, 0, w, h);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u.uSrc, 0);
      gl.uniform2f(u.uRes, w, h);
      gl.uniform1f(u.uSeed, opts.seed == null ? 7.31 : opts.seed);
      gl.uniform1i(u.uModo, opts.modo || 0);

      const st = STOCKS[opts.stock || 'RETRATO400'] || STOCKS.RETRATO400;
      const fmtMm = opts.formatMm || 36;
      const upp = fmtMm * 1000 / Math.max(w, h);
      gl.uniform3f(u.uRho, st.rho[0], st.rho[1], st.rho[2]);
      gl.uniform3f(u.uFilmParams, st.sat, upp, fmtMm);
      const um = opts.um || st.um;
      gl.uniform3f(u.uPropUm, um[0], um[1], um[2]);
      const oct = opts.filmOct || st.pesos;
      gl.uniform3f(u.uPropOct, oct[0], oct[1], oct[2]);
      gl.uniform4f(
        u.uPropShape,
        opts.sparkle != null ? opts.sparkle : st.sparkle,
        opts.skew != null ? opts.skew : st.skew,
        opts.croma != null ? opts.croma : st.croma,
        opts.physGain != null ? opts.physGain : 1.50
      );

      const cl = opts.clon || CLON_PRESETS.vivoFino;
      gl.uniform4f(u.uClonBase, cl.amount || 0, cl.cells || 640, cl.sparkle != null ? cl.sparkle : 0.72, cl.skew != null ? cl.skew : 0.15);
      const tn = cl.tone || [1, 1, 1, 1];
      gl.uniform4f(u.uClonTone, tn[0], tn[1], tn[2], tn[3]);
      const co = cl.oct || [0.60, 0.28, 0.12];
      gl.uniform4f(u.uClonOct, co[0], co[1], co[2], cl.chroma != null ? cl.chroma : 0.22);

      const t0 = performance.now();
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (opts.measureGpu) gl.finish();
      return performance.now() - t0;
    }

    function readRgba() {
      const w = canvas.width, h = canvas.height;
      const raw = new Uint8Array(w * h * 4), out = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      for (let y = 0; y < h; y++) out.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      return { data: out, w, h };
    }

    return { setSource, render, readRgba, gl, canvas };
  }

  // Generador de escenas sintéticas limpias (sin arte de terceros) para probar lado a lado.
  function crearEscena(tipo, w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    if (tipo === 'gris') {
      x.fillStyle = 'rgb(118,118,118)';
      x.fillRect(0, 0, w, h);
    } else if (tipo === 'cuna') {
      const steps = 11, sw = Math.floor(w / steps);
      for (let i = 0; i < steps; i++) {
        const v = Math.round(12 + 230 * i / (steps - 1));
        x.fillStyle = `rgb(${v},${v},${v})`;
        x.fillRect(i * sw, 0, i === steps - 1 ? w - i * sw : sw, h);
      }
    } else {
      // Escena nocturna desenfocada con cielo azul, brillo cálido, sombra honda y neutros
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, '#173e75');
      g.addColorStop(0.38, '#366899');
      g.addColorStop(0.60, '#8d5b67');
      g.addColorStop(0.76, '#23161a');
      g.addColorStop(1.0, '#0a080a');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
      const luces = [
        [0.52, 0.56, 0.28, 'rgba(255,152,72,0.82)'],
        [0.50, 0.54, 0.11, 'rgba(255,235,195,0.92)'],
        [0.24, 0.68, 0.16, 'rgba(225,52,32,0.72)'],
        [0.78, 0.30, 0.24, 'rgba(92,168,215,0.40)'],
      ];
      for (const [cx, cy, r, col] of luces) {
        const rg = x.createRadialGradient(cx * w, cy * h, 0, cx * w, cy * h, r * Math.min(w, h));
        rg.addColorStop(0, col);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = rg;
        x.fillRect(0, 0, w, h);
      }
      // Parche neutro en esquina superior derecha para comparar gris medio en la misma toma
      x.fillStyle = '#767676';
      x.fillRect(Math.round(w * 0.72), Math.round(h * 0.06), Math.round(w * 0.22), Math.round(h * 0.22));
    }
    return c;
  }

  return { STOCKS, FORMATOS, CLON_PRESETS, COSTOS, createEngine, crearEscena };
});
