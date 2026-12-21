// FLIP · CASKIA y DLPHN en la gráfica (WebGL 2).
//
// Cuatro pantallas que no emiten como un monitor y que el bucle del procesador (index.html) pintaba
// punto a punto con aproximaciones. Aquí cada una se pinta como el aparato:
//   · CASKIA STD:   LCD reflectivo monocromo de consola de bolsillo. La imagen se calcula a la
//                   matriz de la pantalla (160 × 144 puntos repartidos al formato): un solo tono por
//                   celda, entre celdas el hueco claro sin electrodo. El cristal está unos décimos de
//                   milímetro por encima del reflector: cada punto encendido proyecta su sombra,
//                   corrida hacia abajo a la derecha (la luz viene de arriba a la izquierda). El
//                   cristal se oscurece rápido (≈75 ms) y se aclara despacio (≈260 ms): al moverse
//                   deja estela oscura.
//   · CASKIA, tinta: papel electrónico: contraste de 15:1 (papel gris claro, tinta gris muy oscura),
//                   16 grises. No decae como un fósforo: se actualiza a pulsos (≈220 ms) y entre
//                   pulso y pulso no cambia nada. Cada transición deja un resto de lo anterior
//                   (más al aclarar que al oscurecer); cuando el resto se acumula, la pantalla se
//                   limpia con un destello (imagen invertida, papel, imagen limpia). El grano es de
//                   microcápsula: manchas redondas sin dirección ni periodo, y multiplica el papel
//                   (no levanta el negro).
//   · CASKIA, reloj: pantalla de reloj-televisor de 1982: 31 920 puntos rectangulares (152 × 210 en su
//                   formato de 2:3; al cambiar de formato se conservan los puntos y su forma) y 10
//                   grises analógicos, sin trama digital: lo que rompe los escalones es el ruido de la
//                   señal de vídeo (la perilla DITHER). El cristal se aclara antes que oscurecerse.
//   · DLPHN:        pantalla OEL pasiva de autoestéreo: 4 bandas de luz, sin el desenfoque que corría
//                   la imagen hacia abajo a la derecha ni el ruido de rayas diagonales; las líneas van
//                   al paso de las filas de la pantalla (las mismas en el visor y en la foto) y una
//                   fila muy encendida baja de brillo (la pista de la fila no da más corriente).
//
// Todo lo que tiene memoria (la respuesta lenta del cristal, el fantasma de la tinta) vive a la
// resolución de la matriz, no a la de salida: la foto y el vídeo se pintan desde el mismo estado
// que el visor, a su tamaño, con la misma geometría relativa. Por eso salen como el visor.
//
// El bucle del procesador sigue en index.html como respaldo: sin WebGL 2, si la gráfica se pierde o
// si este archivo falla, CASKIA y DLPHN pintan como antes.
//
//   flipCaskia.render(frame)  → false si no pinta (quien llama usa el procesador)
//   flipCaskia.drawsCapture() → true si la foto y el vídeo de CASKIA salen de aquí
(function () {
  'use strict';

  // ── Sombreadores ──
  const VERT = `#version 300 es
    in vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
  // (la fila y de toda textura es la fila de la imagen contando desde arriba)
  const HEAD = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    out vec4 o;
    uint mixu(uint x) { x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
    float h2(ivec2 p, uint s) { return float(mixu((uint(p.x) * 0x9E3779B1u) ^ mixu(uint(p.y) ^ (s * 0x85EBCA77u))) >> 8u) / 16777216.0; }
    vec2 pack16(float v) { v = floor(clamp(v, 0.0, 1.0) * 65535.0 + 0.5); float hi = floor(v / 256.0); return vec2(hi, v - hi * 256.0) / 255.0; }
    float unpack16(vec4 c) { return (floor(c.r * 255.0 + 0.5) * 256.0 + floor(c.g * 255.0 + 0.5)) / 65535.0; }
    vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    // Hueco entre celdas: fracción g del paso, centrada en cada borde. Qué parte de un punto de
    // salida de ancho pw (en celdas), centrado en t, cae en el hueco.
    float gapCum(float t, float g) { float s = t + 0.5 * g; return floor(s) * g + min(fract(s), g); }
    float gapCov(float t, float pw, float g) { return (gapCum(t + 0.5 * pw, g) - gapCum(t - 0.5 * pw, g)) / pw; }
    // Punto de salida en coordenadas de imagen (desde arriba), centro del punto.
    uniform vec2 uOut;
    vec2 outPx() { return vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y); }
  `;

  // Entrada: la cámara promediada sobre lo que cubre cada celda (la luma de siempre, en sRGB).
  const INPUT = HEAD + `
    uniform sampler2D uSrc;
    uniform vec4 uCrop;          // recorte de la fuente: x, y, ancho, alto (puntos de la fuente)
    uniform vec2 uSrcSize, uGrid;
    uniform float uMirror, uSpread;
    uniform int uTaps;
    void main() {
      vec2 cell = floor(gl_FragCoord.xy) + 0.5;
      float sum = 0.0;
      for (int j = 0; j < 8; j++) { if (j >= uTaps) break;
        for (int i = 0; i < 8; i++) { if (i >= uTaps) break;
          vec2 q = cell + ((vec2(i, j) + 0.5) / float(uTaps) - 0.5) * uSpread;
          float u = clamp(q.x / uGrid.x, 0.0, 1.0);
          if (uMirror > 0.5) u = 1.0 - u;
          vec2 sp = uCrop.xy + vec2(u, clamp(q.y / uGrid.y, 0.0, 1.0)) * uCrop.zw;
          sum += dot(texture(uSrc, sp / uSrcSize).rgb, vec3(77.0, 150.0, 29.0) / 256.0);
        } }
      o = vec4(pack16(sum / float(uTaps * uTaps)), 0.0, 1.0);
    }`;

  // ── CASKIA STD ──
  // Estado del cristal (oscuridad 0..1) con respuesta asimétrica. 16 bits en dos canales: con 8 el
  // final de una caída lenta se queda atascado a unos niveles de su destino.
  const STD_STATE = HEAD + `
    uniform sampler2D uIn, uPrev;
    uniform float uFOn, uFOff, uFresh;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      float t = 1.0 - unpack16(texelFetch(uIn, p, 0));
      float d = unpack16(texelFetch(uPrev, p, 0));
      if (uFresh > 0.5) d = t;
      else {
        float s = (t - d) * (t > d ? uFOn : uFOff), m = 1.0 / 4096.0;
        if (abs(t - d) <= m) s = t - d; else if (abs(s) < m) s = sign(t - d) * m;
        d += s;
      }
      o = vec4(pack16(d), 0.0, 1.0);
    }`;
  // Cuatro tonos con la trama ordenada de 4 × 4 de siempre, pero entre celdas: cada celda un tono.
  const STD_LC = HEAD + `
    uniform sampler2D uState;
    const float B4[16] = float[16](0.0, 136.0, 34.0, 170.0, 204.0, 68.0, 238.0, 102.0, 51.0, 187.0, 17.0, 153.0, 255.0, 119.0, 221.0, 85.0);
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      float lum = (1.0 - unpack16(texelFetch(uState, p, 0))) * 255.0;
      float dl = clamp(lum + floor(B4[((p.y & 3) << 2) | (p.x & 3)] / 4.0) - 32.0, 0.0, 255.0);
      float band = dl > 192.0 ? 0.0 : dl > 128.0 ? 1.0 : dl > 64.0 ? 2.0 : 3.0;
      o = vec4(band / 3.0, 0.0, 0.0, 1.0);
    }`;
  const STD_SHOW = HEAD + `
    uniform sampler2D uLc;          // tono de cada celda (0 claro … 1 oscuro); lineal para la sombra
    uniform vec2 uGrid, uOff;
    uniform vec3 uPal[4];           // los cuatro tonos, en luz lineal
    uniform float uShadow, uGap;
    void main() {
      vec2 px = outPx(), q = px / uOut * uGrid, pw = uGrid / uOut;
      ivec2 c = clamp(ivec2(floor(q)), ivec2(0), ivec2(uGrid) - 1);
      int band = int(texelFetch(uLc, c, 0).r * 3.0 + 0.5);
      vec3 T = uPal[band] / uPal[0];
      // el hueco entre celdas no tiene electrodo: siempre claro
      float gx = gapCov(q.x, pw.x, uGap), gy = gapCov(q.y, pw.y, uGap);
      float gap = 1.0 - (1.0 - gx) * (1.0 - gy);
      vec3 lc = mix(T, vec3(1.0), gap);
      // la sombra del cristal sobre el reflector: el tono de las celdas de arriba a la izquierda,
      // suavizado una celda (el reflector está a unas décimas de celda de profundidad)
      float s = texture(uLc, (q - uOff) / uGrid).r * (1.0 - uGap);
      vec2 r = (px / uOut - 0.5) * vec2(uOut.x / uOut.y, 1.0);
      float vig = 1.0 - 0.06 * smoothstep(0.35, 0.95, length(r));
      o = vec4(toSrgb(uPal[0] * lc * (1.0 - uShadow * s) * vig), 1.0);
    }`;

  // ── CASKIA, reloj-televisor ──
  const RELOJ_STATE = HEAD + `
    uniform sampler2D uIn, uPrev;
    uniform vec4 uScene;            // mínimo, recorrido, reflectividad, contraste
    uniform float uFOn, uFOff, uFresh, uNoise;
    uniform int uFrame;
    float lum(ivec2 p) { return unpack16(texelFetch(uIn, clamp(p, ivec2(0), textureSize(uIn, 0) - 1), 0)); }
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      float l = lum(p);
      float edge = (abs(l - lum(p - ivec2(1, 0))) + abs(l - lum(p + ivec2(1, 0))) + abs(l - lum(p - ivec2(0, 1))) + abs(l - lum(p + ivec2(0, 1)))) * 0.25;
      float base = (l - uScene.x) / uScene.y, k = uScene.w;
      float v = 0.5 + (base - 0.5) * (0.62 + k * 0.34) + edge * (0.02 + k * 0.06);
      v = 0.5 + (v - 0.5) * uScene.z;
      v -= max(0.0, v - 0.74) * 0.10;
      // ruido de la señal de vídeo: lo único que rompe los escalones de gris
      v = clamp(v + (h2(p, uint(uFrame) * 7919u + 1u) + h2(p, uint(uFrame) * 104729u + 7u) - 1.0) * uNoise, 0.0, 1.0);
      float d = unpack16(texelFetch(uPrev, p, 0));
      if (uFresh > 0.5) d = v;
      else {
        float s = (v - d) * (v > d ? uFOn : uFOff), m = 1.0 / 4096.0;
        if (abs(v - d) <= m) s = v - d; else if (abs(s) < m) s = sign(v - d) * m;
        d += s;
      }
      o = vec4(pack16(d), 0.0, 1.0);
    }`;
  const RELOJ_STATS = HEAD + `
    uniform sampler2D uIn;
    void main() {
      ivec2 b = ivec2(gl_FragCoord.xy) * 4, size = textureSize(uIn, 0);
      float lo = 1.0, hi = 0.0, sum = 0.0, n = 0.0;
      for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
        ivec2 p = b + ivec2(i, j);
        if (p.x >= size.x || p.y >= size.y) continue;
        float l = unpack16(texelFetch(uIn, p, 0));
        lo = min(lo, l); hi = max(hi, l); sum += l; n += 1.0;
      }
      o = vec4(lo, hi, sum / max(n, 1.0), 1.0);
    }`;
  const RELOJ_LC = HEAD + `
    uniform sampler2D uState;
    void main() {
      float d = unpack16(texelFetch(uState, ivec2(gl_FragCoord.xy), 0));
      o = vec4(floor(clamp(0.03 + (1.0 - d) * 0.94, 0.0, 1.0) * 9.0 + 0.5) / 9.0, 0.0, 0.0, 1.0);
    }`;
  const RELOJ_SHOW = HEAD + `
    uniform sampler2D uLc;
    uniform vec2 uGrid;
    uniform vec3 uPal[10];
    uniform float uEdge, uGap;
    void main() {
      vec2 px = outPx(), q = px / uOut * uGrid, pw = uGrid / uOut;
      // cada punto, un nivel; el borde entre dos, tan suave como pide SOFT (y nunca menos de un punto de salida)
      vec2 w = max(pw, vec2(uEdge)), i = floor(q - 0.5), f = q - 0.5 - i;
      vec2 fs = clamp((f - 0.5) / w + 0.5, 0.0, 1.0);
      fs = fs * fs * (3.0 - 2.0 * fs);
      float lv = texture(uLc, (i + 0.5 + fs) / uGrid).r * 9.0;
      int a = int(floor(lv));
      vec3 c = mix(uPal[a], uPal[min(a + 1, 9)], lv - float(a));
      // entre electrodos se ve el silicio, algo más oscuro
      c *= 1.0 - 0.16 * gapCov(q.x, pw.x, uGap) - 0.11 * gapCov(q.y, pw.y, uGap);
      // brillo del sustrato metálico: un reflejo en diagonal y la caída hacia el borde
      vec2 uv = px / uOut;
      c *= 1.05 - 0.10 * clamp(dot(uv, vec2(0.5)), 0.0, 1.0);
      vec2 r = (uv - vec2(0.48, 0.42)) * vec2(uOut.x / uOut.y, 1.0);
      c *= 1.0 - 0.09 * clamp((length(r) - 0.18) / 0.64, 0.0, 1.0);
      o = vec4(toSrgb(c), 1.0);
    }`;

  // ── CASKIA, tinta electrónica ──
  // El grano no cambia de un cuadro a otro: se pinta una vez por tamaño de salida.
  const EINK_GRAIN = HEAD + `
    uniform float uRef, uGrainA, uRimA;
    // Cápsulas repartidas al azar (proceso de Poisson: en cada casilla, 0 a 4 con media 1,5, cada una
    // en cualquier punto): sin red debajo, el grano no tiene periodo ni dirección.
    float capsule(vec2 q, out float id) {
      vec2 ip = floor(q), fp = q - ip; float d1 = 8.0, d2 = 8.0; id = 0.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        ivec2 c = ivec2(ip) + ivec2(i, j);
        float u = h2(c, 5u);
        int n = u < 0.2231 ? 0 : u < 0.5578 ? 1 : u < 0.8088 ? 2 : u < 0.9344 ? 3 : 4;
        for (int k = 0; k < 4; k++) { if (k >= n) break;
          vec2 r = vec2(i, j) + vec2(h2(c, uint(11 + 2 * k)), h2(c, uint(12 + 2 * k))) - fp;
          float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; id = h2(c, uint(37 + k)); } else if (d < d2) d2 = d;
        }
      }
      return sqrt(d2) - sqrt(d1);
    }
    void main() {
      // microcápsulas de unos dos puntos del visor (la foto, a su escala): manchas redondas; cada una
      // refleja un poco distinto y el borde entre dos es algo más oscuro. Multiplica, con media 1
      // (0,2979 es la media del borde): el negro sigue negro.
      float id, e = capsule(outPx() * uRef / 2.69, id);
      float rim = 1.0 - smoothstep(0.0, 0.1796, e);
      o = vec4((1.0 + (id - 0.5) * uGrainA + (0.2979 - rim) * uRimA - 0.9) / 0.2, 0.0, 0.0, 1.0);
    }`;
  const EINK_SHOW = HEAD + `
    uniform sampler2D uDisp, uGrain;  // nivel de cada punto (0 papel … 1 tinta), con su fantasma; grano
    uniform vec2 uSize;
    uniform vec3 uPal[16];
    void main() {
      vec2 px = outPx();
      ivec2 c = clamp(ivec2(floor(px / uOut * uSize)), ivec2(0), ivec2(uSize) - 1);
      float lv = texelFetch(uDisp, c, 0).r * 15.0;
      int a = int(floor(lv));
      vec3 col = mix(uPal[a], uPal[min(a + 1, 15)], lv - float(a));
      col *= 0.9 + 0.2 * texelFetch(uGrain, ivec2(gl_FragCoord.xy), 0).r;
      vec2 r = (px / uOut - 0.5) * vec2(uOut.x / uOut.y, 1.0);
      col *= 1.0 - 0.07 * smoothstep(0.30, 0.95, length(r));
      o = vec4(toSrgb(col), 1.0);
    }`;

  // ── DLPHN ──
  const DLP_BAND = HEAD + `
    uniform sampler2D uIn;
    uniform float uContrast;
    float lum(ivec2 p) { float l = floor(unpack16(texelFetch(uIn, clamp(p, ivec2(0), textureSize(uIn, 0) - 1), 0)) * 255.0); return clamp(floor((l - 128.0) * uContrast + 128.0), 0.0, 255.0); }
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      float l = lum(p), le = lum(p - ivec2(1, 0)), ri = lum(p + ivec2(1, 0)), up = lum(p - ivec2(0, 1)), dn = lum(p + ivec2(0, 1));
      // el detalle, a los dos lados (antes solo el de la izquierda y el de arriba: corría la imagen)
      float detail = 0.5 * (abs(l - le) + abs(l - ri)) + 0.5 * (abs(l - up) + abs(l - dn));
      // ruido fijo por punto, sin periodo ni dirección
      float dl = clamp(l + (h2(p, 977u) - 0.5) * (4.0 + min(10.0, detail * 0.06)), 0.0, 255.0);
      float band = dl < 64.0 ? 0.0 : dl < 128.0 ? 1.0 : dl < 192.0 ? 2.0 : 3.0;
      o = vec4(band / 3.0, 0.0, 0.0, 1.0);
    }`;
  // Carga de cada fila: la luz media que pide (relativa a la banda más brillante).
  const DLP_ROW = HEAD + `
    uniform sampler2D uBand;
    uniform vec4 uLoad;             // luz de cada banda, relativa a la más brillante
    void main() {
      int y = int(gl_FragCoord.y), w = textureSize(uBand, 0).x;
      float s = 0.0;
      for (int x = 0; x < 2048; x++) { if (x >= w) break; s += uLoad[int(texelFetch(uBand, ivec2(x, y), 0).r * 3.0 + 0.5)]; }
      o = vec4(s / float(w), 0.0, 0.0, 1.0);
    }`;
  // Cada punto con su color y el brillo que le deja su fila (en sRGB, como el lienzo de antes).
  const DLP_LIT = HEAD + `
    uniform sampler2D uBand, uRow;
    uniform vec3 uPal[4];           // las cuatro bandas, en luz lineal
    uniform float uCross, uMeanLoad;
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy);
      float g = (1.0 + uCross * uMeanLoad) / (1.0 + uCross * texelFetch(uRow, ivec2(0, c.y), 0).r);
      o = vec4(toSrgb(uPal[int(texelFetch(uBand, c, 0).r * 3.0 + 0.5)] * g), 1.0);
    }`;
  // Resplandor: la imagen de puntos difuminada uSigma puntos de la matriz, igual hacia todos lados
  // (cada punto es un cuadrado; su luz, una campana). Se calcula al doble de la matriz y se amplía.
  const DLP_GLOW = HEAD + `
    uniform sampler2D uLit;
    uniform float uSigma;
    float erf_(float x) { float s = sign(x); x = abs(x); float t = 1.0 / (1.0 + 0.3275911 * x);
      return s * (1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x)); }
    void main() {
      vec2 t = gl_FragCoord.xy * 0.5;
      ivec2 c = ivec2(floor(t)), size = textureSize(uLit, 0);
      float k = 1.0 / (uSigma * 1.41421356), wx[5], wy[5];
      for (int i = 0; i < 5; i++) {
        float x0 = float(c.x - 2 + i), y0 = float(c.y - 2 + i);
        wx[i] = 0.5 * (erf_((x0 + 1.0 - t.x) * k) - erf_((x0 - t.x) * k));
        wy[i] = 0.5 * (erf_((y0 + 1.0 - t.y) * k) - erf_((y0 - t.y) * k));
      }
      vec3 g = vec3(0.0);
      for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) g += texelFetch(uLit, clamp(c + ivec2(i - 2, j - 2), ivec2(0), size - 1), 0).rgb * (wx[i] * wy[j]);
      o = vec4(g, 1.0);
    }`;
  const DLP_SHOW = HEAD + `
    uniform sampler2D uLit, uGlowTex;
    uniform vec2 uSize;
    uniform float uGlow, uSharp, uLine, uLineGap;
    void main() {
      vec2 px = outPx(), t = px / uOut * uSize, pw = uSize / uOut;
      vec3 base = texelFetch(uLit, clamp(ivec2(floor(t)), ivec2(0), ivec2(uSize) - 1), 0).rgb;
      vec3 glow = texture(uGlowTex, t / uSize).rgb;
      // como el lienzo de antes: el resplandor en modo «pantalla» sobre los puntos (en sRGB)
      vec3 col = 1.0 - (1.0 - base) * (1.0 - uGlow * glow);
      col = 1.0 - (1.0 - col) * (1.0 - uSharp * base);
      // entre fila y fila, la máscara negra: una raya por fila de la pantalla, en el visor y en la foto
      col *= 1.0 - uLine * gapCov(t.y, pw.y, uLineGap);
      vec2 r = (px - 0.5 * uOut) / uOut.x;
      col *= 1.0 - 0.55 * clamp((length(r) - 0.3) / 0.42, 0.0, 1.0);
      o = vec4(col, 1.0);
    }`;

  // ── Color ──
  const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const linRGB = c => [toLin(c[0]), toLin(c[1]), toLin(c[2])];
  const Y = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const DLP_COLS = {
    STD: { AQUA: [[0, 13, 13], [0, 42, 68], [0, 119, 153], [0, 229, 204]], WARM: [[10, 4, 0], [80, 22, 0], [200, 70, 0], [255, 148, 12]] },
    LGCY: { AQUA: [[0, 6, 18], [10, 30, 70], [60, 110, 180], [178, 210, 255]], WARM: [[10, 6, 0], [60, 28, 4], [160, 82, 18], [220, 175, 100]] },
  };
  // Papel electrónico: papel gris claro y tinta gris muy oscura, 15:1 en luz. Los grises de en medio
  // siguen la curva del papel de antes (cinco tonos de referencia, algo cálidos).
  const EINK_PAPER = [214, 212, 202], EINK_INK = [61, 59, 56];
  const EINK_GRAYS = (() => {
    const old = [[216, 214, 204], [196, 193, 183], [162, 158, 148], [106, 102, 96], [52, 50, 47]];
    const anchors = old.map(c => c.map((v, i) => EINK_INK[i] + (v - old[4][i]) / (old[0][i] - old[4][i]) * (EINK_PAPER[i] - EINK_INK[i])));
    return Array.from({ length: 16 }, (_, k) => {
      const at = k / 15 * 4, lo = Math.min(3, Math.floor(at)), t = at - lo;
      return anchors[lo].map((v, c) => v + (anchors[lo + 1][c] - v) * t);
    });
  })();
  const EINK_LIN = EINK_GRAYS.map(linRGB);
  // pulse: cada cuánto se actualiza; flash: cada fase de la limpieza; ghost*: qué resto deja cada
  // transición (en niveles por nivel); keep: cuánto del resto anterior sobrevive a otra transición;
  // la limpieza llega tras «every» pulsos que cambiaron algo (como un lector, cada tantas páginas) si
  // queda resto, o antes si el resto medio pasa de «clean» durante «dirty» pulsos seguidos; nunca antes
  // de «gap» ms desde la última. Con la escena quieta no hay pulsos que cambien nada ni destellos.
  const EINK = { pulse: 220, flash: 120, ghostLight: 0.14, ghostDark: 0.05, keep: 0.6, clean: 0.03, dirty: 8, every: 20, gap: 4000, hyst: 0.35 };
  // Matrices (puntos totales y forma del punto) de las dos LCD.
  const STD_BUDGET = 160 * 144;
  // CASKIA STD se queda en el procesador (28-nov-2026, tras verla el dueño en su teléfono: «la luz la
  // agarra perfecto pero las sombras o siluetas no las define»). La matriz de 160 × 144 dejaba la
  // imagen con menos de la mitad de puntos de lado a lado que antes (en vertical, 114 columnas contra
  // 256), el hueco claro entre celdas levantaba todo lo oscuro y la sombra sobre el reflector se comía
  // el canto de las siluetas. Lo de la gráfica se queda escrito para retomarlo con esa vara.
  const STD_EN_GRAFICA = false;
  const RELOJ_BUDGET = 152 * 210, RELOJ_PIXEL = (16.8 / 152) / (25.2 / 210);   // 0,921 : 1

  const mixu = x => { x >>>= 0; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); x ^= x >>> 16; return x >>> 0; };
  const h2 = (x, y, s) => (mixu((Math.imul(x >>> 0, 0x9E3779B1) ^ mixu((y >>> 0) ^ Math.imul(s, 0x85EBCA77))) >>> 0) >>> 8) / 16777216;

  // ── Gráfica ──
  let gl = null, canvas = null, res = null, failed = false, lost = 0, lostAt = -1e9, idle = 0, used = 0, frames = 0;
  const last = {};
  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('CASKIA: ' + gl.getShaderInfoLog(sh));
    return sh;
  }
  function program(frag) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('CASKIA: ' + gl.getProgramInfoLog(prog));
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(prog, i).name; u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, name); }
    return { prog, u };
  }
  const PROGRAMS = { input: INPUT, stdState: STD_STATE, stdLc: STD_LC, stdShow: STD_SHOW, relojState: RELOJ_STATE, relojStats: RELOJ_STATS, relojLc: RELOJ_LC, relojShow: RELOJ_SHOW, einkGrain: EINK_GRAIN, einkShow: EINK_SHOW, dlpBand: DLP_BAND, dlpRow: DLP_ROW, dlpLit: DLP_LIT, dlpGlow: DLP_GLOW, dlpShow: DLP_SHOW };
  function prog(name) { return res.progs[name] || (res.progs[name] = program(PROGRAMS[name])); }
  function texture(filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  function target(w, h, filter) {
    const tex = texture(filter || gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }
  function freeTarget(t) { if (t) { gl.deleteTexture(t.tex); if (t.fbo) gl.deleteFramebuffer(t.fbo); } }
  function init() {
    if (gl && gl.isContextLost()) { lost++; lostAt = performance.now(); drop(); }
    if (gl) return true;
    if (failed || performance.now() - lostAt < 1000) return false;
    try {
      const mine = canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('CASKIA: sin WebGL 2');
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (canvas === mine) { lost++; lostAt = performance.now(); drop(); } });
      res = { progs: {}, src: texture(gl.LINEAR), slots: new Map(), max: Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)) };
      prog('input');
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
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
  }
  function pass(p, out, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fbo : null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p.prog);
    if (p.u.uOut) gl.uniform2f(p.u.uOut, w, h);
  }
  function bind(unit, tex, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); }
  const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // ── Estado por pantalla: el del visor y, si hace falta, uno propio para la grabación ──
  // (el del visor, uno por pantalla; los de grabación, PORTAL o STAGE, uno por tamaño; ocho en total como mucho)
  function slotFor(kind, path, w, h, make) {
    const key = kind + ':' + path + (path === 'preview' ? '' : ':' + w + 'x' + h);
    let s = res.slots.get(key);
    if (s && (s.w !== w || s.h !== h)) { freeSlot(s); res.slots.delete(key); s = null; }
    if (!s) {
      if (res.slots.size >= 8) for (const [k, old] of res.slots) if (!k.endsWith(':preview')) { freeSlot(old); res.slots.delete(k); break; }
      s = make(); s.kind = kind; s.w = w; s.h = h; s.last = -1; s.stepped = -1e9; res.slots.set(key, s);
    }
    return s;
  }
  function freeSlot(s) {
    for (const k of Object.keys(s)) { const v = s[k]; if (v && v.fbo) freeTarget(v); else if (Array.isArray(v)) v.forEach(t => t && t.fbo && freeTarget(t)); }
    if (s.disp) gl.deleteTexture(s.disp);
    if (s.clean) gl.deleteTexture(s.clean);
    if (s.fence) gl.deleteSync(s.fence);
    if (s.pbo) gl.deleteBuffer(s.pbo);
  }
  // dt desde el cuadro anterior de esta pantalla; negativo si hay que empezar de cero.
  function stepDt(s, now) { const dt = s.last >= 0 && now > s.last && now - s.last <= 500 ? now - s.last : (s.last >= 0 && now === s.last ? 0 : -1); s.last = now; return dt; }

  // Matriz de una pantalla de «budget» puntos de forma «aspect» (ancho/alto del punto) en un cuadro w × h.
  function matrix(budget, pixelAspect, w, h) {
    const cols = Math.max(16, Math.round(Math.sqrt(budget * (w / h) / pixelAspect)));
    return [cols, Math.max(16, Math.round(budget / cols))];
  }
  // La cámara a la gráfica y promediada a la matriz.
  function input(frame, out, cols, rows, spread) {
    const { srcW, srcH } = frame;
    const [sx, sy, sw, sh] = cropCoordsForDims(srcW, srcH, cols, rows);
    const p = prog('input'), u = p.u;
    pass(p, out, cols, rows);
    bind(0, res.src, u.uSrc);
    gl.uniform4f(u.uCrop, sx, sy, sw, sh);
    gl.uniform2f(u.uSrcSize, srcW, srcH);
    gl.uniform2f(u.uGrid, cols, rows);
    gl.uniform1f(u.uMirror, frame.mirror ? 1 : 0);
    gl.uniform1f(u.uSpread, spread || 1);
    gl.uniform1i(u.uTaps, Math.max(1, Math.min(8, Math.ceil(sw / cols * (spread || 1) / 2))));
    draw();
  }
  function upload(frame) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, res.src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame.source);
  }
  // Lecturas al procesador. Sin esperar a la gráfica: se piden en un cuadro y se recogen en el
  // siguiente. Para la escala del reloj (sigue a la escena con inercia y no nota un cuadro de retraso)
  // y la tinta (la entrada de un pulso puede ser la del cuadro de antes). Si no llegó (o en un bucle sin
  // respiro), se lee ya. «width»: 1 = luma de 16 bits por punto; 3 = mínimo, máximo y media de 8 bits.
  function unpackInto(out, d, n, width) {
    if (width === 1) for (let i = 0, p = 0; i < n; i++, p += 4) out[i] = (d[p] * 256 + d[p + 1]) / 65535;
    else for (let i = 0, p = 0; i < n; i++, p += 4) { out[i * 3] = d[p] / 255; out[i * 3 + 1] = d[p + 1] / 255; out[i * 3 + 2] = d[p + 2] / 255; }
  }
  function queueRead(s, t, now) {
    if (s.fence) return;
    const n = t.w * t.h;
    if (!s.pbo) s.pbo = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.pbo);
    if (s.pboSize !== n * 4) { gl.bufferData(gl.PIXEL_PACK_BUFFER, n * 4, gl.STREAM_READ); s.pboSize = n * 4; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    s.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); s.fenceAt = now;
    gl.flush();
  }
  function readSoon(s, t, now, queue, width) {
    const n = t.w * t.h;
    if (!res.read || res.read.length < n * 4) res.read = new Uint8Array(n * 4);
    if (!s.readOut || s.readOut.length !== n * width) { s.readOut = new Float32Array(n * width); s.readAt = -1e9; }
    if (s.fence && gl.getSyncParameter(s.fence, gl.SYNC_STATUS) === gl.SIGNALED) {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, res.read, 0, n * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(s.fence); s.fence = null;
      unpackInto(s.readOut, res.read, n, width);
      s.readAt = s.fenceAt;
    }
    if (now - s.readAt > 100 || s.readAt > now) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, res.read);
      unpackInto(s.readOut, res.read, n, width);
      s.readAt = now;
    }
    if (queue) queueRead(s, t, now);
    return s.readOut;
  }

  // ── CASKIA STD ──
  function stepStd(frame, s, now) {
    const dt = stepDt(s, now);
    input(frame, s.inp, s.cols, s.rows, 1);
    const p = prog('stdState'), u = p.u, from = s.state[s.flip], to = s.state[1 - s.flip];
    pass(p, to, s.cols, s.rows);
    bind(0, s.inp.tex, u.uIn); bind(1, from.tex, u.uPrev);
    gl.uniform1f(u.uFOn, dt > 0 ? 1 - Math.exp(-dt / 75) : 0);
    gl.uniform1f(u.uFOff, dt > 0 ? 1 - Math.exp(-dt / 260) : 0);
    gl.uniform1f(u.uFresh, dt < 0 ? 1 : 0);
    draw();
    s.flip = 1 - s.flip;
    const lc = prog('stdLc');
    pass(lc, s.lc, s.cols, s.rows);
    bind(0, to.tex, lc.u.uState);
    draw();
  }
  function showStd(s, w, h) {
    const p = prog('stdShow'), u = p.u;
    pass(p, null, w, h);
    bind(0, s.lc.tex, u.uLc);
    gl.uniform2f(u.uGrid, s.cols, s.rows);
    gl.uniform2f(u.uOff, 0.55, 0.70);
    gl.uniform3fv(u.uPal, new Float32Array(CASKIA_LCD_COLS.flatMap(linRGB)));
    gl.uniform1f(u.uShadow, 0.30);
    gl.uniform1f(u.uGap, 0.11);
    draw();
  }

  // ── CASKIA, reloj-televisor ──
  function relojPalette(ambient) {
    const six = _getCaskiaSeikoPalette();
    return Array.from({ length: 10 }, (_, k) => {
      const at = k / 9 * 5, lo = Math.min(4, Math.floor(at)), t = at - lo;
      return linRGB(six[lo].map((v, c) => Math.max(0, Math.min(255, (v + (six[lo + 1][c] - v) * t) * ambient))));
    });
  }
  function stepReloj(frame, s, now) {
    const dt = stepDt(s, now);
    const soft = caskiaSeikoSoftnessVal / 100, ghost = caskiaSeikoGhostVal / 100, noise = caskiaSeikoDitherVal / 100, contrast = caskiaSeikoContrastVal / 100;
    input(frame, s.inp, s.cols, s.rows, 1 + 2.5 * (0.03 + soft * 0.30));
    // La escala sigue a la escena con inercia: lo que entra en cuadro no hace bombear el resto.
    // (mínimo, máximo y media de cada bloque de 4 × 4 puntos en la gráfica; aquí, solo los bloques)
    const sp = prog('relojStats');
    pass(sp, s.stats, s.stats.w, s.stats.h);
    bind(0, s.inp.tex, sp.u.uIn);
    draw();
    const st = readSoon(s, s.stats, now, true, 3);
    let lo = 1, hi = 0, sum = 0;
    for (let i = 0; i < st.length; i += 3) { if (st[i] < lo) lo = st[i]; if (st[i + 1] > hi) hi = st[i + 1]; sum += st[i + 2]; }
    const mean = sum / (st.length / 3 || 1);
    if (dt < 0 || !s.range) s.range = { min: lo, max: hi, mean };
    else if (globalThis.flipToma && globalThis.flipToma.activa > 0) { /* grabando: el rango del arranque de la toma */ }
    else { const f = 1 - Math.exp(-dt / 450); s.range.min += (lo - s.range.min) * f; s.range.max += (hi - s.range.max) * f; s.range.mean += (mean - s.range.mean) * f; }
    s.mean = mean;
    const p = prog('relojState'), u = p.u, from = s.state[s.flip], to = s.state[1 - s.flip];
    pass(p, to, s.cols, s.rows);
    bind(0, s.inp.tex, u.uIn); bind(1, from.tex, u.uPrev);
    // (CONTRAST al máximo llega a los diez grises; de fábrica, el gris lavado de siempre)
    gl.uniform4f(u.uScene, s.range.min, Math.max(0.11, s.range.max - s.range.min), 0.62 + mean * 0.24 + contrast * contrast * 0.30, contrast);
    // el cristal se aclara con tensión (rápido) y se oscurece al soltarla (despacio); GHOST alarga los dos
    const tOff = 60 + ghost * 700, tOn = tOff * 0.43;
    gl.uniform1f(u.uFOn, dt > 0 ? 1 - Math.exp(-dt / tOn) : 0);
    gl.uniform1f(u.uFOff, dt > 0 ? 1 - Math.exp(-dt / tOff) : 0);
    gl.uniform1f(u.uFresh, dt < 0 ? 1 : 0);
    gl.uniform1f(u.uNoise, 0.004 + noise * 0.03);
    gl.uniform1i(u.uFrame, (now / 16.67) | 0);
    draw();
    s.flip = 1 - s.flip;
    const lc = prog('relojLc');
    pass(lc, s.lc, s.cols, s.rows);
    bind(0, to.tex, lc.u.uState);
    draw();
    s.pal = relojPalette(0.82 + mean * 0.16);
  }
  function showReloj(s, w, h) {
    const p = prog('relojShow'), u = p.u;
    pass(p, null, w, h);
    bind(0, s.lc.tex, u.uLc);
    gl.uniform2f(u.uGrid, s.cols, s.rows);
    gl.uniform3fv(u.uPal, new Float32Array(s.pal.flat()));
    gl.uniform1f(u.uEdge, 0.05 + (caskiaSeikoSoftnessVal / 100) * 0.55);
    gl.uniform1f(u.uGap, 0.10);
    draw();
  }

  // ── CASKIA, tinta electrónica (la forma de onda se decide en el procesador: cada pulso, 49 000 puntos) ──
  function einkTarget(s, l) {
    const W = s.cols, H = s.rows, t = s.target;
    let minG = 255, maxG = 0;
    for (let i = 0; i < l.length; i++) { const v = l[i] * 255; if (v < minG) minG = v; if (v > maxG) maxG = v; }
    const range = maxG - minG || 1, stretch = Math.min(1, range / 56);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, v = l[i] * 255;
      const le = l[x ? i - 1 : i] * 255, ri = l[x < W - 1 ? i + 1 : i] * 255, up = l[y ? i - W : i] * 255, dn = l[y < H - 1 ? i + W : i] * 255;
      const base = v + stretch * ((v - minG) * 255 / range - v);
      const edge = 0.21 * (Math.abs(v - le) + Math.abs(v - ri)) + 0.14 * (Math.abs(v - up) + Math.abs(v - dn));
      const dry = Math.max(0, Math.min(255, 255 * Math.pow(Math.max(0, base) / 255, 1.08) + edge));
      // 16 niveles con un ruido fijo por punto que rompe los escalones (sin trama ni periodo)
      t[i] = (dry + (h2(x, y, 4243) - 0.5) * 7) * 16 / 256;     // continuo: 0 tinta … 16 papel
    }
  }
  function einkPulse(s, now, clean) {
    const n = s.cols * s.rows, t = s.target, shown = s.shown, ghost = s.ghost, disp = s.dispBytes;
    let changed = 0, g = 0;
    for (let i = 0; i < n; i++) {
      const c = t[i], cur = shown[i];
      // histéresis: un punto no cambia de nivel por el ruido del sensor
      let lv = cur;
      if (clean || c < 15 - cur - EINK.hyst || c >= 16 - cur + EINK.hyst || cur < 0) lv = 15 - Math.max(0, Math.min(15, Math.floor(c)));
      if (clean) ghost[i] = 0;
      else if (lv !== cur && cur >= 0) {
        ghost[i] = ghost[i] * EINK.keep + (lv < cur ? (cur - lv) * EINK.ghostLight : -(lv - cur) * EINK.ghostDark);
        changed++;
      }
      shown[i] = lv;
      g += Math.abs(ghost[i]);
      disp[i] = Math.round(Math.max(0, Math.min(15, lv + ghost[i])) / 15 * 255);
    }
    s.ghostMean = g / n / 15;
    s.pulses++; s.lastPulse = now; s.changed = changed;
    return disp;
  }
  function uploadDisp(s, bytes, tex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex || s.disp);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, s.cols, s.rows, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
  }
  function stepEink(frame, s, now) {
    const dt = stepDt(s, now);
    const read = () => { input(frame, s.inp, s.cols, s.rows, 1); einkTarget(s, readSoon(s, s.inp, now, false, 1)); };
    if (dt < 0) {
      read(); s.shown.fill(-1); s.ghost.fill(0);
      uploadDisp(s, einkPulse(s, now, true)); uploadDisp(s, s.dispBytes, s.clean);
      s.flash = 0; s.lastClean = now; s.dirty = 0; s.updates = 0;
      return;
    }
    if (s.flash) {
      if (now < s.flashUntil) return;
      if (s.flash === 1) {                               // de la imagen invertida, al papel
        s.flash = 2; s.flashUntil = now + EINK.flash;
        s.tmpBytes.fill(0); uploadDisp(s, s.tmpBytes);
        return;
      }
      s.flash = 0; read();                               // y la imagen, limpia
      uploadDisp(s, einkPulse(s, now, true)); uploadDisp(s, s.dispBytes, s.clean);
      s.cleanups++; s.lastClean = now; s.dirty = 0; s.updates = 0;
      return;
    }
    if (now - s.lastPulse < EINK.pulse) {
      // (el cuadro de antes del pulso pide la imagen; el pulso la recoge sin esperar a la gráfica)
      if (now - s.lastPulse >= EINK.pulse - 45) { input(frame, s.inp, s.cols, s.rows, 1); queueRead(s, s.inp, now); }
      return;
    }
    read();
    const disp = einkPulse(s, now, false);
    uploadDisp(s, disp); uploadDisp(s, disp, s.clean);
    // el resto acumulado se limpia con un destello: la imagen invertida, el papel y la imagen limpia
    s.dirty = s.ghostMean > EINK.clean ? (s.dirty || 0) + 1 : 0;
    if (s.changed > disp.length * 0.002) s.updates = (s.updates || 0) + 1;
    if ((s.dirty >= EINK.dirty || (s.updates >= EINK.every && s.ghostMean > 0.004)) && now - s.lastClean > EINK.gap) {
      for (let i = 0; i < disp.length; i++) s.tmpBytes[i] = 255 - disp[i];
      uploadDisp(s, s.tmpBytes);
      s.flash = 1; s.flashUntil = now + EINK.flash;
    }
  }
  // El grano de un tamaño de salida (se guardan dos: visor y grabación).
  function grainFor(cols, w, h) {
    const key = cols + ':' + w + 'x' + h;
    res.grain = res.grain || new Map();
    let g = res.grain.get(key);
    if (g) return g;
    if (res.grain.size >= 2) { const [k0, g0] = res.grain.entries().next().value; freeTarget(g0); res.grain.delete(k0); }
    g = target(w, h);
    const p = prog('einkGrain'), u = p.u;
    pass(p, g, w, h);
    gl.uniform1f(u.uRef, cols * 4 / w);                 // la escala del grano: la del visor
    gl.uniform1f(u.uGrainA, 0.05);
    gl.uniform1f(u.uRimA, 0.06);
    draw();
    res.grain.set(key, g);
    return g;
  }
  function showEink(s, w, h, useClean) {
    const g = grainFor(s.cols, w, h);
    const p = prog('einkShow'), u = p.u;
    pass(p, null, w, h);
    bind(0, useClean ? s.clean : s.disp, u.uDisp);
    bind(1, g.tex, u.uGrain);
    gl.uniform2f(u.uSize, s.cols, s.rows);
    gl.uniform3fv(u.uPal, new Float32Array(EINK_LIN.flat()));
    draw();
  }

  // ── DLPHN ──
  // Puntos de la matriz de 256 columnas para un cuadro w × h: los del visor si tiene su forma (así la
  // foto lleva las mismas filas que el visor), y si no (PORTAL, STAGE), los que le tocan.
  function frameDims(w, h) {
    if (Math.abs((w / h) / (DSI_W / DSI_H) - 1) < 0.02) return [DSI_W, DSI_H];
    return [256, Math.max(32, Math.round(256 * h / w))];
  }
  function renderDolphin(frame, w, h) {
    const lgcy = frame.profile.variant === 'LGCY';
    const [cols, rows] = frameDims(w, h);
    const s = slotFor('dlp', frame.path, cols, rows, () => ({ inp: target(cols, rows), band: target(cols, rows), row: target(1, rows), lit: target(cols, rows), glow: target(cols * 2, rows * 2, gl.LINEAR) }));
    upload(frame);
    input(frame, s.inp, cols, rows, 1);
    const b = prog('dlpBand');
    pass(b, s.band, cols, rows);
    bind(0, s.inp.tex, b.u.uIn);
    gl.uniform1f(b.u.uContrast, dlpContrastVal / 100);
    draw();
    const pal = (DLP_COLS[lgcy ? 'LGCY' : 'STD'][dlpColorMode === 'WARM' ? 'WARM' : 'AQUA']).map(linRGB);
    const load = pal.map(c => Y(c) / Y(pal[3]));
    const r = prog('dlpRow');
    pass(r, s.row, 1, rows);
    bind(0, s.band.tex, r.u.uBand);
    gl.uniform4f(r.u.uLoad, load[0], load[1], load[2], load[3]);
    draw();
    const l = prog('dlpLit');
    pass(l, s.lit, cols, rows);
    bind(0, s.band.tex, l.u.uBand); bind(1, s.row.tex, l.u.uRow);
    gl.uniform3fv(l.u.uPal, new Float32Array(pal.flat()));
    // una fila llena baja ≈9 % frente a una casi vacía; la carga media de una escena no cambia el brillo
    gl.uniform1f(l.u.uCross, 0.10);
    gl.uniform1f(l.u.uMeanLoad, 0.25);
    draw();
    const gp = prog('dlpGlow');
    pass(gp, s.glow, cols * 2, rows * 2);
    bind(0, s.lit.tex, gp.u.uLit);
    gl.uniform1f(gp.u.uSigma, lgcy ? 0.375 : 0.75);
    draw();
    const p = prog('dlpShow'), u = p.u;
    pass(p, null, w, h);
    bind(0, s.lit.tex, u.uLit); bind(1, s.glow.tex, u.uGlowTex);
    gl.uniform2f(u.uSize, cols, rows);
    // resplandor de antes (3 puntos del visor; LGCY 1,5), ahora medido en puntos de la matriz
    const glow = (lgcy ? dlpResonanceVal * 0.7 : dlpResonanceVal) / 100;
    gl.uniform1f(u.uGlow, glow > 0.01 ? glow : 0);
    gl.uniform1f(u.uSharp, lgcy ? 0.08 : 0);
    gl.uniform1f(u.uLine, 0.5);
    gl.uniform1f(u.uLineGap, 0.30);
    draw();
    last.dlp = { cols, rows, w, h };
  }

  // ── Entrada ──
  function render(frame) {
    if (api.off || !frame || !frame.profile) return false;
    const family = frame.profile.family, variant = frame.profile.variant, ctx = frame.targetCtx, o = frame.options || {};
    const capture = frame.path === 'capture';
    const w = Math.max(1, Math.round(capture && o.outW || ctx.canvas.width)), h = Math.max(1, Math.round(capture && o.outH || ctx.canvas.height));
    if (!frame.srcW || !frame.srcH || !init()) return false;
    if (w > res.max || h > res.max) return false;
    used = performance.now();
    const now = frame.now;
    try {
      _growCameraSurface(canvas, w, h);
      if (gl.drawingBufferWidth < canvas.width || gl.drawingBufferHeight < canvas.height) return false;
      if (family === 'DLPHN') renderDolphin(frame, w, h);
      else if (family === 'CASKIA') {
        const kind = variant === 'SEIKO' ? 'reloj' : variant === 'E-INK' ? 'eink' : 'std';
        if (kind === 'std' && !STD_EN_GRAFICA) return false;
        const [fw, fh] = frameDims(w, h);
        const [cols, rows] = kind === 'reloj' ? matrix(RELOJ_BUDGET, RELOJ_PIXEL, fw, fh) : kind === 'std' ? matrix(STD_BUDGET, 1, fw, fh) : [fw, fh];
        // La foto y el vídeo salen del mismo estado que el visor si el visor lo está pintando ahora;
        // si no (PORTAL, STAGE), con uno propio.
        let s = res.slots.get(kind + ':preview');
        const reuse = capture && s && s.cols === cols && s.rows === rows && used - s.stepped < 400;
        if (!reuse) {
          s = slotFor(kind, capture ? 'capture' : 'preview', cols, rows, () => {
            const slot = { cols, rows, inp: target(cols, rows), flip: 0 };
            if (kind === 'eink') {
              const n = cols * rows;
              Object.assign(slot, { target: new Float32Array(n), shown: new Int16Array(n).fill(-1), ghost: new Float32Array(n), dispBytes: new Uint8Array(n), tmpBytes: new Uint8Array(n), disp: texture(gl.NEAREST), clean: texture(gl.NEAREST), pulses: 0, cleanups: 0, lastPulse: -1e9, lastClean: -1e9, flash: 0, ghostMean: 0 });
            } else {
              slot.state = [target(cols, rows), target(cols, rows)];
              slot.lc = target(cols, rows, gl.LINEAR);
              if (kind === 'reloj') slot.stats = target(Math.ceil(cols / 4), Math.ceil(rows / 4));
            }
            return slot;
          });
          upload(frame);
          if (kind === 'std') stepStd(frame, s, now);
          else if (kind === 'reloj') stepReloj(frame, s, now);
          else stepEink(frame, s, now);
          s.stepped = used;
        }
        if (kind === 'std') showStd(s, w, h);
        else if (kind === 'reloj') showReloj(s, w, h);
        else showEink(s, w, h, capture && !o.motion && s.flash);   // (una foto no sale a media limpieza)
        last[kind] = { cols, rows, w, h, reuse: !!reuse, path: frame.path };
        if (!capture) last.preview = { kind, at: used };
        else last.capture = { kind, cols, rows, w, h, reuse: !!reuse, motion: !!o.motion };
      } else return false;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
      ctx.restore();
    } catch (error) {
      // Una fuente que aún no tiene imagen, o la gráfica que se fue a media pasada: pinta el procesador.
      return false;
    }
    frames++;
    return true;
  }
  // ¿La foto y el vídeo de CASKIA se pintan aquí? (si no, la grabación copia el visor, como antes)
  function drawsCapture() {
    return !api.off && !!gl && !!last.preview && performance.now() - last.preview.at < 1000;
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
    render, drawsCapture, release,
    // off: fuerza el procesador (pruebas y comparación).
    off: false,
    lose() { const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); return !!ext; },
    state() {
      const e = res && res.slots.get('eink:preview');
      return {
        ...last,
        ready: !!gl, failed, lost, frames, canvas: canvas ? [canvas.width, canvas.height] : null,
        cells: last.std ? [last.std.cols, last.std.rows] : null,
        relojGrid: last.reloj ? [last.reloj.cols, last.reloj.rows] : null,
        eink: e ? { ...last.eink, pulses: e.pulses, cleanups: e.cleanups, flash: e.flash, ghostMean: +e.ghostMean.toFixed(4), changed: e.changed } : last.eink || null,
        paperLin: Y(EINK_LIN[0]), inkLin: Y(EINK_LIN[15]),
      };
    },
  };
  window.flipCaskia = api;
})();
