// FLIP · TESELA · TEJIDO: la imagen tejida a dos hilos sobre negro.
//
// Como un tejido de punto con dibujo o un bordado a máquina visto de cerca: la imagen se reduce a una
// rejilla de puntadas —columnas angostas en las que el hilo corre en vertical— y cada puntada es de uno
// de dos hilos (de fábrica, celeste y bermellón) o no está, y entonces se ve el fondo negro. Lo que se
// lee en la pieza y lo que hace este motor:
//   · COLUMNAS DE PUNTADA: cada puntada es una «V» de dos piernas de hilo (punto de MEDIA) o una pasada
//     horizontal sobre la urdimbre (TRAMA, la rejilla de cuadritos); el hilo es redondo (luz al centro,
//     sombra a los lados) y torcido (estrías en diagonal), con algo de pelusa;
//   · DENSIDAD, NO TRANSPARENCIA: el tono decide cuántas puntadas hay, no cuán transparentes son: cada
//     puntada está entera o no está (y la luz, además, la lleva del tono hondo del hilo al claro);
//   · BORDES DENTADOS POR COLUMNAS: el borde de una forma cae en puntadas enteras, y cada columna lee la
//     imagen un poco más arriba o más abajo que su vecina (saltos verticales irregulares);
//   · HUECOS EN REJILLA: al pie de cada «V», el ojo oscuro del punto; entre columna y columna, el rombo
//     negro; dentro de lo lleno, algún punto que falta;
//   · HILOS SUELTOS Y MOTAS en lo negro, más cerca de las formas que lejos, que cambian a saltos (el
//     tejido «respira») y se sueltan con el golpe si ESCUCHA está encendida;
//   · HALO: el hilo brilla un poco sobre el negro.
// Qué va en cada hilo (REPARTO): FIGURA (la persona en el HILO 1 y lo demás en el HILO 2, con la
// máscara del detector compartido; mientras carga o si no hay nadie, por matiz), TONO (las luces en el
// 1 y los medios en el 2) o MATIZ (lo frío en el 1 y lo cálido en el 2).
//
// Los tres colores (HILO 1, HILO 2 y FONDO) se eligen en la página COLOR de la consola, con el mismo
// selector de muestras y color libre que DSi y VFD: este archivo le añade su contexto (ver «El selector
// de color», abajo). El fondo también va tejido: negro no se ve; un crudo o un marino, sí.
//
//   renderTejido(fuente, anchoFuente, altoFuente, ctx2d, espejo, variante, opciones) → true si pintó
//   opciones: { now, path, outW, outH, own, motion, audio, puntadas (40…240 en el lado corto; 120 de
//               fábrica, la densidad medida en la pieza), punto ('MEDIA' | 'TRAMA'), reparto ('FIGURA' |
//               'TONO' | 'MATIZ'), negro, sueltos (0…1), halo (0…1; 0,25 de fábrica, sin mando: con
//               ESCUCHA lo sube el bajo), hilos ({ ink, paper, fondo } en [r, g, b]: si no se dan, los del
//               selector) }
(function () {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const VERT = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const HEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  const HASH = `
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }`;

  // 1 · ESCENA: la imagen promediada en cada puntada (9 tomas), cada columna corrida un poco en vertical,
  //     y la persona en su centro. Se mezcla con la anterior (el ruido del sensor no hace hervir el tejido).
  const SCENE = HEAD + HASH + `
    uniform sampler2D uSrc; uniform sampler2D uMask; uniform sampler2D uPrev;
    uniform vec4 uCrop; uniform vec2 uCells; uniform float uUseMask; uniform float uKeep; uniform float uSeed; uniform float uJit;
    varying vec2 vUv;
    void main() {
      vec2 cell = floor(vUv * uCells);
      float jy = (hash(vec2(cell.x * 1.37 + uSeed, 11.0)) - 0.5) * uJit;
      vec3 acc = vec3(0.0);
      for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
        vec2 f = clamp((cell + vec2(0.0, jy) + (vec2(float(i), float(j)) + 0.5) / 3.0) / uCells, 0.0, 1.0);
        acc += texture2D(uSrc, uCrop.xy + f * uCrop.zw).rgb;
      }
      float m = 0.0;
      if (uUseMask > 0.5) m = texture2D(uMask, clamp((cell + vec2(0.5, 0.5 + jy)) / uCells, 0.0, 1.0)).r;
      vec4 cur = vec4(acc / 9.0, m);
      gl_FragColor = mix(texture2D(uPrev, (cell + 0.5) / uCells), cur, uKeep);
    }`;
  // 1b · NIVEL: una sola toma de toda la escena (12 × 12 puntos): cuánto hay que subirla para que lo más
  //      claro llegue arriba (de 1 a 2,2 veces; con una luz fuerte en el cuadro, nada).
  const STATS = HEAD + HASH + `
    uniform sampler2D uScene;
    varying vec2 vUv;
    void main() {
      float mx = 0.0;
      for (int j = 0; j < 12; j++) for (int i = 0; i < 12; i++) {
        vec3 c = texture2D(uScene, (vec2(float(i), float(j)) + 0.5) / 12.0).rgb;
        mx = max(mx, mix(luma(c), max(c.r, max(c.g, c.b)), 0.5));
      }
      gl_FragColor = vec4((clamp(0.92 / max(mx, 0.2), 1.0, 2.2) - 1.0) / 2.0, mx, 0.0, 1.0);
    }`;
  // 2 · PUNTADAS: qué hilo, si está o no, su luz, y lo suelto. RGB el color ya sombreado; A, la clase:
  //     1 puntada entera, 0,6 hilo suelto, 0,3 mota, 0 nada.
  const STITCH = HEAD + HASH + `
    uniform sampler2D uScene; uniform sampler2D uStats; uniform vec2 uCells; uniform float uSeed; uniform float uTick;
    uniform float uReparto; uniform float uUseMask; uniform float uNegro; uniform float uSueltos; uniform float uBurst;
    uniform vec3 uHilo1; uniform vec3 uHilo2; uniform vec3 uFondo;
    varying vec2 vUv;
    // el hilo de lo hondo (su color al cuadrado: la sombra del celeste es marino, la del bermellón granate) a lo claro
    // (y por debajo de lo hondo, hacia el negro: en lo ralo el hilo se hunde antes de desaparecer)
    vec3 ramp(vec3 c, float t) {
      vec3 deep = c * c * 0.45, lite = mix(c, vec3(1.0), 0.14);
      return t < 0.25 ? deep * (t / 0.25) : t < 0.7 ? mix(deep, c, (t - 0.25) / 0.45) : mix(c, lite, (t - 0.7) / 0.3);
    }
    // la distribución de 0,1·u + 0,9·v (dos azares parejos) vuelta pareja: así la densidad es justo la pedida
    float even(float x) {
      if (x < 0.1) return x * x / 0.18;
      if (x < 0.9) return (x - 0.05) / 0.9;
      return 1.0 - (1.0 - x) * (1.0 - x) / 0.18;
    }
    void main() {
      vec2 cell = floor(vUv * uCells);
      vec4 s = texture2D(uScene, (cell + 0.5) / uCells);
      float L = luma(s.rgb);
      // el tono de la puntada: luz y color a medias (un rojo vivo es un hilo lleno, aunque su luma sea baja),
      // con el nivel de la escena. NEGRO es el punto negro: de fábrica muy bajo, solo lo de verdad oscuro
      // queda sin tejer; lo demás se cubre de puntadas de forma CONTINUA a lo largo de un tramo largo de
      // tonos (la luz que se deshace en puntadas cada vez más ralas y más hondas, como en la pieza)
      float gain = 1.0 + 2.0 * texture2D(uStats, vec2(0.5)).r;
      float Lv = mix(L, max(s.r, max(s.g, s.b)), 0.5) * gain;
      float c0 = 0.42 * uNegro, span = 0.24 + 0.25 * uNegro;
      float cov = pow(clamp((Lv - c0) / span, 0.0, 1.0), 1.35);             // (con un pie largo: lo ralo dura muchas pasadas)             // cuántas puntadas (en su tono hondo)
      float mxc = max(s.r, max(s.g, s.b)), sat = (mxc - min(s.r, min(s.g, s.b))) / max(mxc, 0.05);
      // cuántas de ellas en su tono claro: con la luz y, más, con el color vivo (un rojo vivo es hilo claro;
      // un azul grisáceo, hilo hondo con hebras claras)
      float lt = clamp((Lv - c0 - span * 0.75) / 0.9 + clamp(sat - 0.45, -0.1, 0.5) * 1.6 * smoothstep(0.08, 0.3, Lv), 0.0, 1.0);
      float lit = clamp((Lv - c0 * 0.6) / 0.75, 0.0, 1.0);
      // el umbral de cada puntada (fijo: no parpadea), en tramos verticales de 4 a 10 puntadas por columna:
      // lo ralo sale en hebras que suben por su columna (y se acortan donde la luz se apaga), no en confeti
      float h2 = hash(cell * 1.31 + 17.0 + uSeed), h3 = hash(cell.yx * 0.73 + 5.0 + uSeed);
      float runL = 4.0 + floor(hash(vec2(cell.x, 7.0) + uSeed) * 7.0);
      float runId = floor((cell.y + floor(hash(vec2(cell.x, 13.0) + uSeed) * runL)) / runL);
      float th = even(0.1 * hash(cell + uSeed) + 0.9 * hash(vec2(cell.x * 1.13, runId) + uSeed * 0.3)) * 0.98 + 0.01;
      // el reparto: más de cero, HILO 1 (con algo de ruido: en la frontera los hilos se trenzan puntada a puntada)
      bool figura = uReparto < 0.5 && uUseMask > 0.5;
      float score;
      if (figura) score = (s.a - 0.5) * 2.0;
      else if (uReparto > 0.5 && uReparto < 1.5) score = (Lv - c0 - span * 0.75 - 0.15) * 3.0;
      else score = ((s.b - s.r) * 3.0 + (s.g - s.r) * 0.6) / max(Lv * 2.0, 0.25) + (L - 0.5) * 0.5;   // (el matiz, aunque sea oscuro: la niebla marino es fría)
      score += (h3 - 0.5) * 0.25;
      bool one = score > 0.0;
      if (figura && !one) { cov *= 0.85; lt *= 0.85; }    // lo que no es la persona, un poco más apagado
      vec3 hilo = one ? uHilo1 : uHilo2;
      float t = cov;
      // DENSIDAD: del negro salen puntadas del hilo en su tono hondo, cada vez más y menos hundidas hasta
      // cubrirlo todo, y sobre ellas cada vez más en su tono claro. Cada puntada está entera o no está; en lo
      // ralo, además, más delgada (una hebra), y nunca falta una puntada entera dentro de lo lleno (los
      // huecos del punto son puntitos en rejilla: los pinta el dibujo)
      float on = cov > th ? 1.0 : 0.0, liteOn = lt > th ? 1.0 : 0.0;
      float sh = liteOn > 0.5 ? clamp(0.44 + 0.25 * lt + 0.2 * lit + (h2 - 0.5) * 0.12, 0.42, 1.0) : clamp(0.22 + 0.2 * cov + (h2 - 0.5) * 0.2, 0.12, 0.44);
      if (figura && !one) sh *= 0.9;
      float wide = clamp(0.55 + 0.6 * cov, 0.55, 1.0);
      vec4 o = vec4(ramp(hilo, sh), 0.75 + 0.25 * (wide - 0.55) / 0.45);   // (A: puntada, con su grosor)
      if (on < 0.5) {
        // SUELTOS: cambian a saltos (uTick) y se apiñan cerca de las formas
        float r = hash(cell + vec2(uTick * 0.613, uTick * 1.37) + uSeed * 0.5);
        float near = smoothstep(0.0, 0.3, t);
        float k = uSueltos * (1.0 + 2.0 * uBurst);
        float pH = k * (0.0015 + 0.03 * near), pM = k * (0.02 + 0.05 * near);
        float lv = 0.3 + 0.45 * hash(cell * 0.71 + vec2(uTick, 9.0));
        if (r < pH) o = vec4(ramp(hilo, lv), 0.6);
        else if (r < pH + pM) o = vec4(mix(ramp(hilo, lv), mix(uFondo, vec3(lv * 0.8), 0.55), 1.0 - near) * mix(0.55, 1.0, near), 0.3);   // (lejos de todo, una mota tenue, del color del fondo hacia el gris)
        else o = vec4(0.0);
      }
      gl_FragColor = o;
    }`;
  // 3 · HALO: las puntadas desenfocadas, en dos pasadas (horizontal y vertical), a la resolución de la rejilla.
  const BLUR = HEAD + `
    uniform sampler2D uTex; uniform vec2 uStep;
    varying vec2 vUv;
    void main() {
      vec3 a = texture2D(uTex, vUv).rgb * 0.2270;
      a += (texture2D(uTex, vUv + uStep).rgb + texture2D(uTex, vUv - uStep).rgb) * 0.1945;
      a += (texture2D(uTex, vUv + 2.0 * uStep).rgb + texture2D(uTex, vUv - 2.0 * uStep).rgb) * 0.1216;
      a += (texture2D(uTex, vUv + 3.0 * uStep).rgb + texture2D(uTex, vUv - 3.0 * uStep).rgb) * 0.0541;
      a += (texture2D(uTex, vUv + 4.0 * uStep).rgb + texture2D(uTex, vUv - 4.0 * uStep).rgb) * 0.0162;
      gl_FragColor = vec4(a, 1.0);
    }`;
  // 4 · EL TEJIDO, en el lienzo de salida: la forma de cada puntada dentro de su celda.
  const DRAW = HEAD + HASH + `
    uniform sampler2D uStitch; uniform sampler2D uGlow;
    uniform vec2 uCells; uniform vec2 uOut; uniform vec2 uCell; uniform float uPunto; uniform vec3 uFondo; uniform float uHalo; uniform float uSeed;
    varying vec2 vUv;
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    // una pierna de la V: un grano de hilo que baja de arriba (ya en la pasada de arriba) al pie (ya en la de
    // abajo), casi vertical y apenas más delgado en las puntas: las piernas de una columna se encadenan y se
    // leen como una hebra continua; n, la distancia a su eje (0 en el lomo, 1 al borde)
    float leg(vec2 q, vec2 foot, vec2 top, float hw, out float n) {
      vec2 pa = q - foot, ba = top - foot;
      float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      float r = hw * (0.8 + 0.2 * sin(3.14159 * t)), d = length(pa - ba * t);
      n = clamp(d / r, 0.0, 1.0);
      return clamp(r + 0.5 - d, 0.0, 1.0);
    }
    // MEDIA: las dos piernas de la puntada «k» (0 esta, -1 la de arriba, 1 la de abajo), con su grosor; el
    // hilo redondo, más claro en el lomo; «side», qué pierna (−1 izquierda, 1 derecha)
    void knit(vec2 q, float W, float H, float hv, float wide, out float cov, out float sh, out float side) {
      float hw = W * (0.215 + 0.02 * hv) * wide + 0.3, nl, nr;
      float cl = leg(q, vec2(0.41 * W, 1.14 * H), vec2(0.29 * W, -0.14 * H), hw, nl);
      float cr = leg(q, vec2(0.59 * W, 1.14 * H), vec2(0.71 * W, -0.14 * H), hw, nr);
      bool left = cl >= cr;
      float n = left ? nl : nr;
      side = left ? -1.0 : 1.0;
      cov = max(cl, cr);
      sh = sqrt(1.0 - n * n) * 0.82 + 0.2 * exp(-n * n * 9.0);
    }
    void main() {
      vec2 p = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
      vec2 g = p / uCell, cell = floor(g), q = (g - cell) * uCell;
      float W = uCell.x, H = uCell.y;
      vec4 st = texture2D(uStitch, (min(cell, uCells - 1.0) + 0.5) / uCells);
      float hv = hash(cell * 0.37 + uSeed);
      float cov, sh, warp = 0.0, side = 0.0, hole = 1.0;
      if (uPunto < 0.5) {
        // MEDIA: la V de esta puntada y, donde se tocan, las puntas de la de arriba y de la de abajo (las
        // columnas se encadenan sin junta); cada columna, un pelo ondulada
        float wob = (hash(vec2(cell.x, 5.0) + uSeed) - 0.5) * 0.08 * W;
        knit(q - vec2(wob, 0.0), W, H, hv, st.a > 0.7 ? 0.55 + 1.8 * (st.a - 0.75) : 1.0, cov, sh, side);
        for (int k = 0; k < 2; k++) {
          float dy = k == 0 ? -1.0 : 1.0;
          if ((dy < 0.0 && (q.y > 0.36 * H || cell.y < 0.5)) || (dy > 0.0 && (q.y < 0.64 * H || cell.y > uCells.y - 1.5))) continue;
          vec2 nc = cell + vec2(0.0, dy);
          vec4 nb = texture2D(uStitch, (min(nc, uCells - 1.0) + 0.5) / uCells);
          if (nb.a < 0.7) continue;
          float cn, sn, dn;
          knit(q - vec2(wob, dy * H), W, H, hash(nc * 0.37 + uSeed), 0.55 + 1.8 * (nb.a - 0.75), cn, sn, dn);
          if (cn > cov || (st.a < 0.7 && cn > 0.0)) { st = nb; cov = cn; sh = sn; side = dn; }
        }
        // el brillo del hilo cambia suave a lo largo de su columna (no de puntada en puntada), y se tuerce
        // en diagonal a un paso que no cae con las pasadas
        float along = vnoise(vec2(cell.x * 3.7 + side * 1.9 + uSeed, g.y * 0.42));
        sh *= (0.74 + 0.42 * along) * (0.9 + 0.1 * sin((g.y * 1.7 + side * q.x / W * 1.4) * 6.2832));
        // HUECOS DEL PUNTO: puntitos oscuros chicos entre las dos piernas, en rejilla regular (cada dos columnas
        // y cada tres pasadas, alternados), con alguna falta; solo donde el tejido va lleno
        if (st.a > 0.97 && mod(cell.x, 2.0) < 0.5 && mod(cell.y + 2.0 * mod(floor(cell.x * 0.5), 2.0), 3.0) < 0.5 && hash(cell + 91.0 + uSeed) > 0.15) {
          float e = length((q - vec2(0.5 * W + wob, 0.55 * H)) / vec2(0.08 * W + 0.35, 0.26 * H + 0.4));
          hole = mix(0.32, 1.0, smoothstep(0.75, 1.2, e));
        }
      } else {
        // TRAMA: una pasada horizontal (cuadrito redondeado) y, entre pasada y pasada, la urdimbre vertical
        vec2 c = q - 0.5 * uCell, hs = vec2(0.43 * W, 0.31 * H);
        float r = 0.26 * H;
        vec2 dq = abs(c) - hs + r;
        float d = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - r;
        cov = clamp(0.5 - d, 0.0, 1.0);
        float ny = clamp(abs(c.y) / hs.y, 0.0, 1.0);
        float fib = 0.5 + 0.5 * sin((q.x / W * 2.2 - c.y / H * 2.8 + hv) * 6.2832);
        sh = sqrt(max(0.0, 1.0 - ny * ny)) * (0.8 + 0.2 * fib);
        warp = clamp(0.11 * W + 0.5 - abs(c.x), 0.0, 1.0) * (1.0 - cov);
      }
      // el fondo también va tejido (negro no se ve)
      vec3 col = uFondo * mix(0.6, 1.0, cov * sh);
      float kind = st.a, fuzz = 0.94 + 0.12 * hash(p);
      if (kind > 0.7) {
        // entre pierna y pierna asoma el mismo hilo en sombra (en lo lleno, la raya entre columnas es del color
        // del hilo, oscura; en una puntada suelta de lo ralo, no)
        if (uPunto < 0.5) col = mix(col, st.rgb * 0.26 * hole, clamp((kind - 0.9) * 10.0, 0.0, 1.0));
        col = mix(col, st.rgb * (0.35 + 0.68 * sh) * fuzz * hole, cov);
        col = mix(col, st.rgb * 0.3, warp);
      } else if (kind > 0.45) {
        // hilo suelto: una hebra fina, casi vertical
        float x0 = (0.25 + 0.5 * hash(cell + 3.1 + uSeed)) * W, sl = (hash(cell + 7.7) - 0.5) * 0.8 * W;
        float a = clamp(0.09 * W + 0.6 - abs(q.x - x0 - (q.y / H - 0.5) * sl), 0.0, 1.0);
        col = mix(col, st.rgb * fuzz, a);
      } else if (kind > 0.15) {
        // mota: un nudito
        vec2 c0 = (vec2(hash(cell + 1.3), hash(cell + 2.9)) * 0.5 + 0.25) * uCell;
        float a = clamp(0.2 * W + 0.9 - length(q - c0), 0.0, 1.0);
        col = mix(col, st.rgb, a);
      }
      // HALO: sobre todo donde no hay hilo
      vec3 glow = texture2D(uGlow, g / uCells).rgb;
      col += glow * uHalo * (1.0 - 0.85 * cov * step(0.7, kind));
      gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
    }`;

  // ── El selector de color: muestras de fábrica (HILO 1 = ink, HILO 2 = paper, como en el resto de la app) ──
  const CTX = 'TEJIDO';
  const PRESETS = [
    { name:'CELESTE · BERMELLÓN', ink:[128, 190, 232], paper:[202, 46, 38], fondo:[0, 0, 0] },      // la pieza
    { name:'CIAN · CARMÍN', ink:[96, 214, 222], paper:[176, 22, 54], fondo:[4, 4, 10] },
    { name:'HUESO · ROJO', ink:[236, 230, 214], paper:[200, 34, 30], fondo:[0, 0, 0] },
    { name:'AMARILLO · AZUL', ink:[242, 202, 64], paper:[46, 92, 214], fondo:[0, 0, 0] },
    { name:'VERDE · NARANJA', ink:[104, 222, 146], paper:[240, 112, 36], fondo:[0, 0, 0] },
    { name:'MARINO · ROJO SOBRE CRUDO', ink:[34, 56, 128], paper:[190, 42, 40], fondo:[232, 224, 206] },
  ];
  const STORE = 'flip.tejido.hilos';
  const color = { index: 0, custom: null };
  const okRgb = c => Array.isArray(c) && c.length === 3 && c.every(v => Number.isFinite(v)) ? c.map(v => clamp(Math.round(v), 0, 255)) : null;
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && Number.isFinite(s.index)) color.index = clamp(Math.round(s.index), 0, PRESETS.length - 1);
    if (s && s.custom && okRgb(s.custom.ink) && okRgb(s.custom.paper) && okRgb(s.custom.fondo)) color.custom = { ink: okRgb(s.custom.ink), paper: okRgb(s.custom.paper), fondo: okRgb(s.custom.fondo) };
  } catch (_) {}
  const saveColor = () => { try { localStorage.setItem(STORE, JSON.stringify(color)); } catch (_) {} };
  const current = () => color.custom || PRESETS[color.index] || PRESETS[0];
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  const rgbOf = h => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  let canvas = null, gl = null, failed = false, lost = 0, res = null, maxSide = 4096, lastDraw = -1e9;
  const slots = new Map();
  const seed = 1 + Math.floor(Math.random() * 97);           // el umbral de cada puntada, distinto en cada sesión
  const stats = { frames: 0, ms: 0, msAvg: 0, variant: '', cells: [0, 0], colPx: 0, rowPx: 0, size: [0, 0], tick: 0, person: '', share: 0, reparto: '', punto: '', usePerson: false, hilos: null };

  function program(frag) {
    const make = (type, text) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('TEJIDO: ' + gl.getShaderInfoLog(shader));
      return shader;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('TEJIDO: ' + gl.getProgramInfoLog(prog));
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
  function init() {
    if (gl) return true;
    if (failed) return false;
    try {
      canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('TEJIDO: sin WebGL');
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost++; gl = null; canvas = null; res = null; slots.clear(); });
      const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS), tmax = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      maxSide = Math.max(512, Math.min(4096, dims ? Math.min(dims[0], dims[1]) : 4096, tmax || 4096));
      res = { scene: program(SCENE), stats: program(STATS), stitch: program(STITCH), blur: program(BLUR), draw: program(DRAW), src: texture(gl.LINEAR), mask: texture(gl.LINEAR), level: texture(gl.NEAREST), fbo: gl.createFramebuffer() };
      gl.bindTexture(gl.TEXTURE_2D, res.level);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.bindTexture(gl.TEXTURE_2D, res.mask);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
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
  // Cada camino (visor, foto, EDIT…) con su rejilla: la escena en vaivén (la de antes y la nueva),
  // las puntadas y el halo.
  function slotFor(key, cw, ch) {
    let slot = slots.get(key);
    const drop = s => [s.sceneA, s.sceneB, s.stitch, s.tmp, s.glow].forEach(t => gl.deleteTexture(t));
    if (slot && (slot.cw !== cw || slot.ch !== ch)) { drop(slot); slots.delete(key); slot = null; }
    if (!slot) {
      if (slots.size >= 3) { let old = null; for (const [k, s] of slots) if (!old || s.at < old[1].at) old = [k, s]; drop(old[1]); slots.delete(old[0]); }
      const make = filter => { const t = texture(filter); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t; };
      slot = { cw, ch, sceneA: make(gl.NEAREST), sceneB: make(gl.NEAREST), stitch: make(gl.NEAREST), tmp: make(gl.NEAREST), glow: make(gl.LINEAR), flip: false, at: -1e9, frames: 0, key: '' };
      slots.set(key, slot);
    }
    return slot;
  }

  // ── La persona: la máscara del detector compartido (solo con REPARTO · FIGURA) ─────────────
  const person = { bytes: null, seq: -1, phase: '', share: 0 };
  function personMask(source, sx, sy, sw, sh, mirror) {
    if (typeof flipSilhouette === 'undefined') { person.phase = 'none'; return false; }
    flipSilhouette.start();
    flipSilhouette.push(source, sx, sy, sw, sh, mirror);
    const mask = flipSilhouette.latest(1200);
    if (!mask) { const ph = flipSilhouette.status().phase; person.phase = ph === 'failed' ? 'failed' : 'loading'; return false; }
    if (mask.seq !== person.seq) {
      person.seq = mask.seq;
      const n = mask.width * mask.height;
      if (!person.bytes || person.bytes.length !== n) person.bytes = new Uint8Array(n);
      let on = 0;
      for (let i = 0; i < n; i++) { const v = mask.data[i]; person.bytes[i] = v * 255; if (v > 0.45) on++; }
      person.share = on / n;
      gl.bindTexture(gl.TEXTURE_2D, res.mask);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, mask.width, mask.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, person.bytes);
    }
    // (menos de un 1 % del cuadro no es una persona: es ruido del detector)
    person.phase = person.share > 0.01 ? 'ready' : 'nobody';
    return person.phase === 'ready';
  }
  function pass(p, target, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? res.fbo : null);
    if (target) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p.prog);
  }
  function bind(unit, tex, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); if (loc) gl.uniform1i(loc, unit); }
  const REPARTOS = ['FIGURA', 'TONO', 'MATIZ'];

  function renderTejido(source, srcW, srcH, ctx, mirror, variant, opts) {
    const o = opts || {};
    const outW = Math.max(1, Math.round(o.outW || ctx.canvas.width)), outH = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    if (!srcW || !srcH || !init()) return false;
    const started = performance.now(), now = o.now || started;
    const k = Math.min(1, maxSide / Math.max(outW, outH));
    const w = Math.max(16, Math.round(outW * k)), h = Math.max(16, Math.round(outH * k));
    // La rejilla: «puntadas» columnas en el lado corto; la puntada de MEDIA, algo más ancha que alta.
    const n = Math.round(clamp(o.puntadas == null ? 120 : o.puntadas, 40, 240));
    const trama = o.punto === 'TRAMA';
    const colPx = Math.min(w, h) / n, rowPx = colPx * (trama ? 0.8 : 0.9);
    const cw = Math.ceil(w / colPx - 1e-6), ch = Math.ceil(h / rowPx - 1e-6);
    const [sx, sy, sw, sh] = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, w, h) : [0, 0, srcW, srcH];
    const reparto = REPARTOS.includes(o.reparto) ? o.reparto : 'FIGURA';
    const audio = o.audio || null;
    // Lo suelto cambia a 8 saltos por segundo; con ESCUCHA, además, salta con cada golpe y se suelta más.
    const tick = Math.floor(now / 1000 * 8) + (audio && audio.beats != null ? audio.beats * 13 : 0);
    const burst = audio ? clamp(audio.beat || 0) : 0;
    const hilos = o.hilos && okRgb(o.hilos.ink) && okRgb(o.hilos.paper) && okRgb(o.hilos.fondo) ? o.hilos : current();
    const capture = !!(o.own && o.path === 'capture' && !o.motion);
    try {
      const key = (o.own ? 'cam' : (o.path || 'preview')) + ':' + cw + 'x' + ch;
      const slot = slotFor(key, cw, ch);
      const usePerson = reparto === 'FIGURA' && personMask(source, sx, sy, sw, sh, mirror);
      if (reparto !== 'FIGURA') person.phase = '';
      const fresh = slot.frames === 0 || started - slot.at > 450 || slot.mirror !== !!mirror || slot.key !== reparto + usePerson || capture;
      if (canvas.width < w || canvas.height < h) {
        if (capture) slot.restore = [canvas.width, canvas.height];       // (la foto agranda el lienzo un momento)
        canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, res.src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      // 1 · escena (de la anterior a la nueva)
      const prev = slot.flip ? slot.sceneB : slot.sceneA, next = slot.flip ? slot.sceneA : slot.sceneB;
      let p = res.scene;
      pass(p, next, cw, ch);
      bind(0, res.src, p.u.uSrc); bind(1, res.mask, p.u.uMask); bind(2, prev, p.u.uPrev);
      if (mirror) gl.uniform4f(p.u.uCrop, (sx + sw) / srcW, sy / srcH, -sw / srcW, sh / srcH);
      else gl.uniform4f(p.u.uCrop, sx / srcW, sy / srcH, sw / srcW, sh / srcH);
      gl.uniform2f(p.u.uCells, cw, ch); gl.uniform1f(p.u.uUseMask, usePerson ? 1 : 0); gl.uniform1f(p.u.uKeep, fresh ? 1 : 0.55);
      gl.uniform1f(p.u.uSeed, seed); gl.uniform1f(p.u.uJit, 1.6);                     // (cada columna, hasta 0,8 de puntada arriba o abajo)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      slot.flip = !slot.flip;
      // 1b · nivel
      p = res.stats;
      pass(p, res.level, 1, 1);
      bind(0, next, p.u.uScene);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 2 · puntadas
      p = res.stitch;
      pass(p, slot.stitch, cw, ch);
      bind(0, next, p.u.uScene); bind(1, res.level, p.u.uStats);
      gl.uniform2f(p.u.uCells, cw, ch); gl.uniform1f(p.u.uSeed, seed); gl.uniform1f(p.u.uTick, tick % 997);
      gl.uniform1f(p.u.uReparto, REPARTOS.indexOf(reparto)); gl.uniform1f(p.u.uUseMask, usePerson ? 1 : 0);
      gl.uniform1f(p.u.uNegro, clamp(o.negro == null ? 0.05 : o.negro)); gl.uniform1f(p.u.uSueltos, clamp(o.sueltos == null ? 0.5 : o.sueltos)); gl.uniform1f(p.u.uBurst, burst);
      gl.uniform3f(p.u.uHilo1, hilos.ink[0] / 255, hilos.ink[1] / 255, hilos.ink[2] / 255);
      gl.uniform3f(p.u.uHilo2, hilos.paper[0] / 255, hilos.paper[1] / 255, hilos.paper[2] / 255);
      gl.uniform3f(p.u.uFondo, hilos.fondo[0] / 255, hilos.fondo[1] / 255, hilos.fondo[2] / 255);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 3 · halo
      p = res.blur;
      pass(p, slot.tmp, cw, ch);
      bind(0, slot.stitch, p.u.uTex); gl.uniform2f(p.u.uStep, 1 / cw, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      pass(p, slot.glow, cw, ch);
      bind(0, slot.tmp, p.u.uTex); gl.uniform2f(p.u.uStep, 0, 1 / ch);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 4 · el tejido
      p = res.draw;
      pass(p, null, w, h);
      bind(0, slot.stitch, p.u.uStitch); bind(1, slot.glow, p.u.uGlow);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(p.u.uCells, cw, ch); gl.uniform2f(p.u.uOut, w, h); gl.uniform2f(p.u.uCell, colPx, rowPx);
      gl.uniform1f(p.u.uPunto, trama ? 1 : 0); gl.uniform1f(p.u.uSeed, seed);
      // (el halo, leve y fijo; con ESCUCHA, el bajo lo enciende)
      gl.uniform1f(p.u.uHalo, 0.6 * clamp((o.halo == null ? 0.25 : o.halo) + (audio ? 0.6 * clamp(audio.bass || 0) : 0)));
      gl.uniform3f(p.u.uFondo, hilos.fondo[0] / 255, hilos.fondo[1] / 255, hilos.fondo[2] / 255);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.save();
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, outW, outH);
      ctx.restore();
      slot.at = started; slot.frames++; slot.mirror = !!mirror; slot.key = reparto + usePerson;
      if (slot.restore) { canvas.width = slot.restore[0]; canvas.height = slot.restore[1]; slot.restore = null; }
      lastDraw = started;
      Object.assign(stats, { tick, usePerson, reparto, punto: trama ? 'TRAMA' : 'MEDIA', hilos: { ink: hex(hilos.ink), paper: hex(hilos.paper), fondo: hex(hilos.fondo) } });
    } catch (error) {
      return !!gl;
    }
    const ms = performance.now() - started;
    Object.assign(stats, { frames: stats.frames + 1, ms, msAvg: stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms, variant, cells: [cw, ch], colPx: +(colPx / k).toFixed(4), rowPx: +(rowPx / k).toFixed(4), size: [w, h], person: person.phase, share: +person.share.toFixed(3) });
    return true;
  }

  function release() {
    if (!gl) return;
    const ext = gl.getExtension('WEBGL_lose_context');
    const old = canvas;
    slots.clear();
    gl = null; canvas = null; res = null;
    try { if (ext) ext.loseContext(); } catch (_) {}
    if (old) { old.width = 1; old.height = 1; }
  }

  // ══ El selector de color ══════════════════════════════════════════════════════════════
  // La página COLOR de la consola (muestras CLR, color libre FREE y las cinco ranuras) sirve a DSi, VFD y
  // ASCII por «contexto». Aquí se le añade el de TEJIDO envolviendo esas funciones de index.html, como
  // console.js envuelve _applyCamState: con otro contexto pasan intactas. TEJIDO lleva tres colores: el
  // HILO 1 va donde las demás llevan la tinta (ink), el HILO 2 donde el papel (paper), y el FONDO en un
  // campo más del color libre que solo se ve aquí.
  const esTejido = () => typeof camFamily !== 'undefined' && camFamily === 'TESELA' && camVariant === CTX;
  const ours = context => context === CTX;
  let installed = false;
  function swatchBg(p) {
    const a = hex(p.ink), b = hex(p.paper), f = hex(p.fondo);
    return `linear-gradient(135deg, ${a} 0%, ${a} 38%, ${f} 38%, ${f} 62%, ${b} 62%, ${b} 100%)`;
  }
  function fondoField() { return document.getElementById('palFreeFondo'); }
  function setEditors(p) {
    const ink = document.getElementById('palFreeInk'), paper = document.getElementById('palFreePaper'), fondo = fondoField();
    if (ink) ink.value = hex(p.ink);
    if (paper) paper.value = hex(p.paper);
    if (fondo) fondo.value = hex(p.fondo);
  }
  function install() {
    if (installed || typeof _getCamPaletteContext !== 'function' || typeof _getPaletteList !== 'function') return;
    installed = true;
    const wrap = (name, fn) => { const orig = window[name]; if (typeof orig === 'function') window[name] = function () { return fn.apply(this, [orig].concat(Array.from(arguments))); }; };
    // el campo FONDO, junto a los dos del color libre; con tres, cada campo lleva su rótulo encima para
    // que quepan en la placa (solo en TEJIDO: la clase «tejido-tres»)
    const grid = document.querySelector('#palFreeBox .pal-free-grid');
    if (!document.getElementById('tejidoColorCss')) {
      const css = document.createElement('style');
      css.id = 'tejidoColorCss';
      css.textContent = '#palFreeBox .pal-free-grid.tejido-tres { gap: calc(6 * var(--cu, 1px)) !important; }' +
        ' #palFreeBox .pal-free-grid.tejido-tres .pal-free-field { flex: 1 1 0; min-width: 0; flex-direction: column; justify-content: center; align-items: center; gap: calc(3 * var(--cu, 1px)); padding: calc(4 * var(--cu, 1px)); }' +
        ' #palFreeBox .pal-free-grid.tejido-tres .pal-free-field span { white-space: nowrap; }';
      document.head.appendChild(css);
    }
    if (grid && !fondoField()) {
      const field = document.createElement('label');
      field.className = 'pal-free-field';
      field.id = 'palFreeFondoField';
      field.style.display = 'none';                  // (no «hidden»: la hoja de estilos le da display: flex)
      field.innerHTML = '<span>FONDO</span><input type="color" id="palFreeFondo" value="#000000" title="Color del fondo">';
      grid.appendChild(field);
      fondoField().addEventListener('input', () => { if (typeof _updateFreePal === 'function') _updateFreePal(); });
    }
    wrap('_getCamPaletteContext', orig => esTejido() ? CTX : orig());
    wrap('_getPaletteList', (orig, context) => ours(context) ? PRESETS : orig(context));
    wrap('_getPaletteCustom', (orig, context) => ours(context) ? color.custom : orig(context));
    wrap('_setPaletteCustom', (orig, context, pal) => {
      if (!ours(context)) return orig(context, pal);
      const f = fondoField();
      color.custom = pal ? { ink: okRgb(pal.ink) || current().ink, paper: okRgb(pal.paper) || current().paper, fondo: okRgb(pal.fondo) || (f ? rgbOf(f.value) : current().fondo) } : null;
      saveColor();
    });
    wrap('_getPaletteIndex', (orig, context) => ours(context) ? color.index : orig(context));
    wrap('_setPaletteIndex', (orig, context, i) => {
      if (!ours(context)) return orig(context, i);
      color.index = clamp(Math.round(i) || 0, 0, PRESETS.length - 1);
      saveColor();
      setEditors(PRESETS[color.index]);                  // (FREE parte de la muestra elegida)
    });
    wrap('_getPaletteFieldLabels', (orig, context) => ours(context) ? { ink: 'HILO 1', paper: 'HILO 2' } : orig(context));
    wrap('_syncPaletteModeUI', orig => {
      orig();
      const field = document.getElementById('palFreeFondoField'), on = ours(_getVisiblePaletteContext());
      if (field) field.style.display = on ? '' : 'none';
      if (grid) grid.classList.toggle('tejido-tres', on);
      if (on) setEditors(current());
    });
    wrap('_renderPaletteSwatches', orig => {
      orig();
      if (!ours(_getVisiblePaletteContext())) return;
      document.querySelectorAll('#palSwatches .pal-swatch').forEach((s, i) => { if (PRESETS[i]) s.style.background = swatchBg(PRESETS[i]); });
    });
    // las ranuras: las de TEJIDO guardan también el fondo
    if (typeof _activeSlotByContext === 'object' && !(CTX in _activeSlotByContext)) _activeSlotByContext[CTX] = -1;
    try {
      const raw = JSON.parse(localStorage.getItem(typeof CUSTOM_SLOTS_KEY === 'string' ? CUSTOM_SLOTS_KEY : 'flipCustomSlots') || 'null');
      if (raw && Array.isArray(raw[CTX]) && typeof customSlots === 'object') customSlots[CTX] = raw[CTX].slice(0, 5);
    } catch (_) {}
    wrap('_slotContextFromPalette', (orig, context) => ours(context) ? CTX : orig(context));
    wrap('_getCurrentEditablePair', orig => { if (!ours(_getVisiblePaletteContext())) return orig(); const c = current(); return { ink: hex(c.ink), paper: hex(c.paper), fondo: hex(c.fondo) }; });
    wrap('_loadSlotIntoEditors', (orig, slot) => { const f = fondoField(); if (slot && slot.fondo && f && ours(_getVisiblePaletteContext())) f.value = slot.fondo; return orig(slot); });
    wrap('_renderCustomSlots', orig => {
      orig();
      if (!ours(_getVisiblePaletteContext()) || typeof customSlots !== 'object' || !Array.isArray(customSlots[CTX])) return;
      document.querySelectorAll('.pcs-slot').forEach((el, i) => { const s = customSlots[CTX][i]; if (s && s.fondo) el.style.background = swatchBg({ ink: rgbOf(s.ink), paper: rgbOf(s.paper), fondo: rgbOf(s.fondo) }); });
    });
    // (si la app arrancó ya en TEJIDO, la página COLOR aparece ahora)
    if (esTejido() && typeof _syncPaletteModeUI === 'function') { try { _syncPaletteModeUI(); } catch (_) {} }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install); else install();

  window.renderTejido = renderTejido;
  window.flipTejido = {
    release,
    // suelta la gráfica si lleva «ms» sin pintar (TESELA la suelta al volver a sus baldosas)
    idle: ms => { if (gl && performance.now() - lastDraw > (ms || 0)) release(); },
    presets: PRESETS.map(p => ({ name: p.name, ink: hex(p.ink), paper: hex(p.paper), fondo: hex(p.fondo) })),
    colores: () => { const c = current(); return { index: color.index, libre: !!color.custom, ink: hex(c.ink), paper: hex(c.paper), fondo: hex(c.fondo) }; },
    state: () => ({ ready: !!gl, failed, lost, installed, slots: [...slots.keys()], ...stats, ms: +stats.ms.toFixed(2), msAvg: +stats.msAvg.toFixed(2) }),
  };
})();
