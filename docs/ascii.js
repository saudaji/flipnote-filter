// FLIP · ASCII en la gráfica: el carácter de cada celda se elige por la FORMA de lo que hay debajo.
//
// La celda de la imagen se parte en 3 × 3 sub-celdas, cada una promediada en luz lineal, y se compara
// con la forma de cada carácter del juego elegido medida en esas mismas nueve sub-celdas. Un borde
// diagonal sale con / o \, uno horizontal con _ o -, una curva con paréntesis; donde la celda es pareja
// gana el carácter más parejo de esa densidad. La densidad de cada sub-celda pasa por la misma cadena
// de siempre (ajustes de imagen, nitidez, bordes, niveles automáticos, curva o umbral) y se lleva a
// cobertura de tinta con el orden del propio juego: una zona lisa da la misma luz que antes.
//
// La elección se hace en el procesador, que es barato (unas pocas comparaciones por celda, podadas
// por densidad), para que el texto que se exporta sea, por construcción, el mismo que se ve. La
// gráfica (WebGL 2) solo pinta: un atlas con los caracteres del juego, rasterizados con la fuente que
// ya usa la app, y una pasada que pone en cada celda el suyo. Ya no hay un fillText por carácter.
//
//   flipAscii.ready()                          → true si el cuadro lo pinta la gráfica
//   flipAscii.render(px, ancho, alto, cols, paraSubir)
//                                              → el texto pintado, o null (sin WebGL 2, en el modo CODE
//                                                o si algo falló: entonces pinta el procesador)
//   flipAscii.release()                        → suelta el contexto (solo, a los seis segundos sin uso)
//
// Lee el estado de ASCII de la app (ac*Val, ASCII_GRADIENTS, _getAsciiClassicColors, asciiPixelLum,
// ctxAscii, OUT_W/OUT_H…) en el momento de pintar; no guarda ajustes propios.
(function () {
  'use strict';
  const SUB = 3, D = SUB * SUB;          // sub-celdas por lado y por celda
  const MEASURE = 48;                    // alto (px) con el que se mide la forma de cada carácter
  const IDLE_MS = 6000;
  const PREVIEW_FLOOR = 160;             // columnas que el visor pinta en vivo en cualquier teléfono
  const CONTRAST = 2;                    // refuerzo de la diferencia entre sub-celdas de una celda
  const FLAT = 0.04;                     // por debajo de esta diferencia la celda cuenta como pareja
  const LIGHT = 1;                       // peso de acertar la densidad media frente a la forma
  const FLAT_LEVELS = 1023;

  // sRGB ↔ lineal (IEC 61966-2-1).
  const toLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const toGam = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  // gris de la app (0…255, a dieciseisavos) → lineal
  const LIN = new Float64Array(4097);
  for (let i = 0; i <= 4096; i++) LIN[i] = toLin(Math.min(255, i / 16) / 255);
  // lineal (0…1, en 4095 pasos) → gris en cuartos de nivel (0…1020)
  const ENCQ = new Uint16Array(4096);
  for (let i = 0; i < 4096; i++) ENCQ[i] = Math.min(1020, Math.round(toGam(i / 4095) * 255 * 4));

  const VS = `#version 300 es
    void main() {
      vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
      gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
    }`;
  // Cada píxel de salida busca su celda, su carácter y la cobertura del carácter en el atlas (con
  // filtro lineal: las celdas caen en posiciones fraccionarias, como con fillText). Tinta sobre papel
  // se mezcla como en el lienzo 2D, para que el visor, la foto y el video se vean como antes.
  const FS = `#version 300 es
    precision highp float;
    uniform sampler2D uCells; uniform sampler2D uAtlas;
    uniform vec2 uOut; uniform vec2 uOrigin; uniform vec2 uCell; uniform vec2 uGrid;
    uniform vec2 uStride; uniform vec2 uGlyph; uniform float uPerRow; uniform vec2 uAtlasSize;
    uniform vec3 uInk; uniform vec3 uPaper; uniform float uPerCell;
    out vec4 outColor;
    void main() {
      vec2 p = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
      vec2 q = p - uOrigin;
      vec3 col = uPaper;
      if (q.x >= 0.0 && q.y >= 0.0 && q.x < uCell.x * uGrid.x && q.y < uCell.y * uGrid.y) {
        vec2 cell = min(floor(q / uCell), uGrid - 1.0);
        vec4 c = texelFetch(uCells, ivec2(cell), 0);
        float slot = floor(c.a * 255.0 + 0.5);
        if (slot < 254.5) {
          vec2 local = clamp(q - cell * uCell, vec2(0.0), uGlyph);
          vec2 tile = vec2(mod(slot, uPerRow), floor(slot / uPerRow));
          float cov = texture(uAtlas, (tile * uStride + 1.0 + local) / uAtlasSize).r;
          col = mix(col, uPerCell > 0.5 ? c.rgb : uInk, cov);
        }
      }
      outColor = vec4(col, 1.0);
    }`;

  let canvas = null, gl = null, prog = null, loc = null, texCells = null, texAtlas = null;
  let fails = 0, lastUse = 0, idleTimer = 0;
  let cellsW = 0, cellsH = 0, cellBytes = null, rowCodes = new Uint16Array(0);
  let atlasKey = '', atlas = null;       // { perRow, stride:[w,h], glyph:[w,h], size:[w,h], cov }
  const shapeCache = new Map();          // familia + caracteres → formas medidas
  const setCache = new Map();            // familia + gradiente → juego listo para buscar
  let setSerial = 0;
  let sat = null, gray = null, tmp = null;
  let gridKey = '', GX0, GFX, GY0, GFY, GRID = null;
  let toneKey = '';
  const TONE = new Float32Array(1021), LUMQ = new Float32Array(1021);
  const T9 = new Float32Array(D);
  const fontWait = new Set();

  function release() {
    if (gl) {
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
    canvas = null; gl = null; prog = null; loc = null; texCells = null; texAtlas = null;
    cellsW = cellsH = 0; atlasKey = ''; atlas = null;
    if (idleTimer) { clearInterval(idleTimer); idleTimer = 0; }
  }

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    return s;
  }

  function ensureGL(w, h) {
    if (gl && !gl.isContextLost()) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      return true;
    }
    release();
    if (fails >= 3 || typeof WebGL2RenderingContext === 'undefined') return false;
    try {
      canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
      if (!gl) throw new Error('sin WebGL 2');
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; });
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'programa');
      loc = {};
      for (const n of ['uCells', 'uAtlas', 'uOut', 'uOrigin', 'uCell', 'uGrid', 'uStride', 'uGlyph', 'uPerRow', 'uAtlasSize', 'uInk', 'uPaper', 'uPerCell']) loc[n] = gl.getUniformLocation(prog, n);
      const tex = filter => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      };
      texCells = tex(gl.NEAREST);
      texAtlas = tex(gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      return true;
    } catch (err) {
      fails++;
      api.error = String(err && err.message || err);
      release();
      return false;
    }
  }

  // ── Forma de cada carácter: cobertura de tinta en 3 × 3 sub-celdas de la caja del carácter (su
  //    avance por el alto de la celda: en el visor el carácter va centrado en su celda, que es más
  //    ancha), normalizada por sub-celda con el máximo del juego: «toda la tinta que cabe ahí» vale 1.
  function measureShapes(chars, family) {
    const key = family + '\u0000' + chars.join('');
    const hit = shapeCache.get(key);
    if (hit) return hit;
    const S = MEASURE, cvs = document.createElement('canvas');
    cvs.width = S; cvs.height = S;
    const c2 = cvs.getContext('2d', { willReadFrequently: true });
    c2.font = `bold ${Math.floor(S * 0.92)}px ${family}`;
    c2.textBaseline = 'top';
    const n = chars.length, raw = new Float64Array(n * D);
    const advs = chars.map(ch => c2.measureText(ch).width);
    const box = Math.max(4, Math.min(S, Math.max(...advs))), bx = (S - box) / 2;
    const subOf = new Int8Array(S * S), count = new Float64Array(D);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const col = Math.floor((x + 0.5 - bx) * SUB / box);
      const k = col >= 0 && col < SUB ? ((y * SUB / S) | 0) * SUB + col : -1;
      subOf[y * S + x] = k;
      if (k >= 0) count[k]++;
    }
    for (let g = 0; g < n; g++) {
      c2.fillStyle = '#000'; c2.fillRect(0, 0, S, S);
      c2.fillStyle = '#fff';
      c2.fillText(chars[g], (S - advs[g]) / 2, 0);
      const data = c2.getImageData(0, 0, S, S).data;
      for (let i = 0; i < S * S; i++) if (subOf[i] >= 0) raw[g * D + subOf[i]] += data[i * 4] / 255;
      for (let i = 0; i < D; i++) raw[g * D + i] /= Math.max(1, count[i]);
    }
    const top = new Float64Array(D);
    for (let g = 0; g < n; g++) for (let i = 0; i < D; i++) top[i] = Math.max(top[i], raw[g * D + i]);
    const feat = new Float32Array(n * D), mean = new Float32Array(n);
    for (let g = 0; g < n; g++) {
      let m = 0;
      for (let i = 0; i < D; i++) { const v = raw[g * D + i] / Math.max(top[i], 1e-3); feat[g * D + i] = v; m += v; }
      mean[g] = m / D;
    }
    const out = { feat, mean };
    shapeCache.set(key, out);
    return out;
  }

  // Juego de candidatos: los caracteres del gradiente (sin repetir) y, si el juego trae / pero no \,
  // su espejo: sin él, una de las dos diagonales no tendría con qué dibujarse.
  function glyphSet(grad, family) {
    const ck = family + '\u0000' + grad;
    const hit = setCache.get(ck);
    if (hit) return hit;
    const order = [], seen = new Map();
    for (let i = 0; i < grad.length; i++) if (!seen.has(grad[i])) { seen.set(grad[i], i); order.push(grad[i]); }
    if (seen.has('/') && !seen.has('\\')) { seen.set('\\', seen.get('/')); order.push('\\'); }
    const n = order.length;
    if (n > 254) return null;
    const shapes = measureShapes(order, family);
    // Orden por densidad media (para podar la búsqueda) y la curva de tono del juego: la cobertura
    // que tenía el carácter que el gradiente ponía a cada densidad.
    const idx = [...Array(n).keys()].sort((a, b) => shapes.mean[a] - shapes.mean[b]);
    const feat = new Float32Array(n * D), mean = new Float32Array(n), code = new Uint16Array(n), rank = new Uint16Array(n), slot = new Uint8Array(n);
    idx.forEach((g, k) => {
      for (let i = 0; i < D; i++) feat[k * D + i] = shapes.feat[g * D + i];
      mean[k] = shapes.mean[g]; code[k] = order[g].charCodeAt(0); rank[k] = seen.get(order[g]); slot[k] = g;
    });
    const gradMeans = [];
    for (let i = 0; i < grad.length; i++) gradMeans.push(shapes.mean[order.indexOf(grad[i])]);
    const rising = gradMeans[gradMeans.length - 1] >= gradMeans[0];
    const tone = gradMeans.slice().sort((a, b) => a - b);
    // Celda pareja: su carácter depende solo de la densidad; se resuelve una vez por nivel.
    const flat = new Uint8Array(FLAT_LEVELS + 1);
    for (let q = 0; q <= FLAT_LEVELS; q++) {
      const v = q / FLAT_LEVELS;
      let best = Infinity, bi = 0;
      for (let k = 0; k < n; k++) {
        const dm = v - mean[k];
        let d = LIGHT * D * dm * dm;
        for (let i = 0; i < D; i++) { const e = v - feat[k * D + i]; d += e * e; }
        if (d < best) { best = d; bi = k; }
      }
      flat[q] = bi;
    }
    const out = { id: ++setSerial, chars: order, n, feat, mean, code, rank, slot, tone, rising, flat };
    setCache.set(ck, out);
    return out;
  }

  // ── Atlas a tamaño de celda: mismo cuerpo de letra que el procesador (92 % del alto de la celda),
  //    cada carácter centrado en su casilla, con un píxel vacío alrededor.
  function ensureAtlas(set, family, cw, ch) {
    const fontPx = Math.max(4, Math.floor(ch * 0.92));
    const tw = Math.ceil(cw), th = Math.ceil(ch);
    const key = [family, fontPx, cw.toFixed(3), ch.toFixed(3), set.id].join('\u0000');
    if (key === atlasKey && atlas) return true;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const sw = tw + 2, sh = th + 2;
    const perRow = Math.max(1, Math.min(set.n, Math.floor(Math.min(max, 4096) / sw)));
    const W = perRow * sw, H = Math.ceil(set.n / perRow) * sh;
    if (W > max || H > max) return false;
    const cvs = document.createElement('canvas');
    cvs.width = W; cvs.height = H;
    const c2 = cvs.getContext('2d', { willReadFrequently: true });
    c2.fillStyle = '#000'; c2.fillRect(0, 0, W, H);
    c2.font = `bold ${fontPx}px ${family}`;
    c2.textBaseline = 'top';
    c2.fillStyle = '#fff';
    for (let g = 0; g < set.n; g++) {
      const ox = (g % perRow) * sw + 1, oy = Math.floor(g / perRow) * sh + 1;
      c2.save();
      c2.beginPath(); c2.rect(ox, oy, tw, th); c2.clip();
      c2.fillText(set.chars[g], ox + (cw - c2.measureText(set.chars[g]).width) / 2, oy);
      c2.restore();
    }
    const data = c2.getImageData(0, 0, W, H).data, cov = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) cov[i] = data[i * 4];
    gl.bindTexture(gl.TEXTURE_2D, texAtlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, cov);
    atlas = { perRow, stride: [sw, sh], glyph: [tw, th], size: [W, H], cov };
    atlasKey = key;
    return true;
  }

  // Si la fuente aún no llegó, se pinta con la de reserva y, cuando llega, se rehacen formas y atlas.
  function fontReady(family) {
    if (!document.fonts || !document.fonts.check) return;
    const f = `bold 16px ${family}`;
    let ok = true;
    try { ok = document.fonts.check(f); } catch (_) { return; }
    if (!ok && !fontWait.has(f)) {
      fontWait.add(f);
      document.fonts.load(f).then(() => {
        atlasKey = '';
        for (const m of [shapeCache, setCache]) for (const k of [...m.keys()]) if (k.startsWith(family + '\u0000')) m.delete(k);
      }).catch(() => {});
    }
  }

  function adjustmentsOff() {
    return acBrightVal === 100 && acContrastVal === 100 && acHueVal === 0 && acSatVal === 100 && !(acSepiaVal > 0) && !(acInvertVal > 0) && !(acGrayVal > 0);
  }

  // Gris de la app por píxel (los mismos ajustes, nitidez y bordes que el procesador), su mínimo y
  // máximo (niveles automáticos) y la tabla de áreas sumadas de su luz LINEAL.
  function prepare(px, SW, SH) {
    const N = SW * SH, W1 = SW + 1;
    if (!gray || gray.length !== N) { gray = new Float32Array(N); tmp = new Float32Array(N); sat = new Float64Array(W1 * (SH + 1)); }
    const sharp = acSharpOn && acSharpVal > 0, edges = acEdgeOn && acEdgeVal > 0;
    if (!sharp && !edges && adjustmentsOff()) {
      // lo de siempre en una sola vuelta: gris entero de la app, niveles y luz lineal acumulada
      let minG = 255, maxG = 0;
      for (let y = 0, p = 0; y < SH; y++) {
        let row = 0;
        const a = y * W1 + 1, b = a + W1;
        for (let x = 0; x < SW; x++, p += 4) {
          const g = (px[p] * 77 + px[p + 1] * 150 + px[p + 2] * 29) >> 8;
          if (g < minG) minG = g;
          if (g > maxG) maxG = g;
          row += LIN[g << 4];
          sat[b + x] = sat[a + x] + row;
        }
      }
      return { minG, maxG };
    }
    if (adjustmentsOff()) {
      for (let i = 0, p = 0; i < N; i++, p += 4) gray[i] = (px[p] * 77 + px[p + 1] * 150 + px[p + 2] * 29) >> 8;
    } else {
      for (let i = 0, p = 0; i < N; i++, p += 4) gray[i] = asciiPixelLum(px[p], px[p + 1], px[p + 2]);
    }
    if (sharp) {
      const s = acSharpVal * 0.03;
      tmp.set(gray);
      for (let y = 1; y < SH - 1; y++) for (let x = 1; x < SW - 1; x++) {
        const i = y * SW + x;
        const lap = tmp[i] * 4 - tmp[i - 1] - tmp[i + 1] - tmp[i - SW] - tmp[i + SW];
        gray[i] = Math.max(0, Math.min(255, tmp[i] + s * lap));
      }
    }
    if (edges) {
      const ef = acEdgeVal / 5;
      tmp.set(gray);
      for (let y = 1; y < SH - 1; y++) for (let x = 1; x < SW - 1; x++) {
        const i = y * SW + x;
        const gx = -tmp[(y - 1) * SW + (x - 1)] - 2 * tmp[y * SW + (x - 1)] - tmp[(y + 1) * SW + (x - 1)]
                 + tmp[(y - 1) * SW + (x + 1)] + 2 * tmp[y * SW + (x + 1)] + tmp[(y + 1) * SW + (x + 1)];
        const gy = -tmp[(y - 1) * SW + (x - 1)] - 2 * tmp[(y - 1) * SW + x] - tmp[(y - 1) * SW + (x + 1)]
                 + tmp[(y + 1) * SW + (x - 1)] + 2 * tmp[(y + 1) * SW + x] + tmp[(y + 1) * SW + (x + 1)];
        const edge = Math.min(255, Math.sqrt(gx * gx + gy * gy) / 4);
        gray[i] = Math.max(0, Math.min(255, tmp[i] * (1 - ef) + edge * ef));
      }
    }
    let minG = 255, maxG = 0;
    for (let y = 0; y < SH; y++) {
      let row = 0;
      const a = y * W1 + 1, b = a + W1, o = y * SW;
      for (let x = 0; x < SW; x++) {
        const g = gray[o + x];
        if (g < minG) minG = g;
        if (g > maxG) maxG = g;
        row += LIN[(g * 16 + 0.5) | 0];
        sat[b + x] = sat[a + x] + row;
      }
    }
    return { minG, maxG };
  }

  // Esquinas de la rejilla de sub-celdas en la muestra (en píxeles, fraccionarias) y la integral de
  // luz lineal en cada una, leída de la tabla de áreas sumadas con interpolación bilineal: cada
  // sub-celda promedia exactamente su área, aunque mida píxel y medio o menos de uno.
  function corners(cols, rows, SW, SH) {
    const key = cols + 'x' + rows + '@' + SW + 'x' + SH;
    if (key !== gridKey) {
      const axis = (n, size) => {
        const i0 = new Int32Array(n + 1), f = new Float64Array(n + 1);
        for (let j = 0; j <= n; j++) { const x = Math.min(size, j * size / n); i0[j] = Math.min(size - 1, Math.floor(x)); f[j] = x - i0[j]; }
        return [i0, f];
      };
      [GX0, GFX] = axis(cols * SUB, SW);
      [GY0, GFY] = axis(rows * SUB, SH);
      GRID = new Float64Array((cols * SUB + 1) * (rows * SUB + 1));
      gridKey = key;
    }
    const W1 = SW + 1, nx = cols * SUB + 1, ny = rows * SUB + 1;
    for (let i = 0; i < ny; i++) {
      const fy = GFY[i], ra = GY0[i] * W1, rb = ra + W1, o = i * nx;
      for (let j = 0; j < nx; j++) {
        const x = GX0[j], fx = GFX[j];
        const top = sat[ra + x] + (sat[ra + x + 1] - sat[ra + x]) * fx;
        const bot = sat[rb + x] + (sat[rb + x + 1] - sat[rb + x]) * fx;
        GRID[o + j] = top + (bot - top) * fy;
      }
    }
  }

  // Luz de una sub-celda (en cuartos de nivel de gris) → cobertura buscada, y la luz que la app le
  // daba a la celda (para los colores del modo CHARS). Misma curva y mismo umbral de siempre.
  function tone(set, minG, maxG, invertMap) {
    const key = minG + '|' + maxG + '|' + acThreshOn + '|' + acThreshVal + '|' + invertMap + '|' + set.id;
    if (key === toneKey) return;
    const rng = maxG - minG || 1, n = set.tone.length;
    for (let q = 0; q <= 1020; q++) {
      const g = q / 4;
      let lum;
      if (acThreshOn) lum = g < acThreshVal ? 0 : 255;
      else {
        const t = Math.max(0, Math.min(1, (g - minG) / rng));
        const s1 = 0.5 - 0.5 * Math.cos(Math.PI * t);
        lum = (0.5 - 0.5 * Math.cos(Math.PI * s1)) * 255;
      }
      const dens = invertMap ? lum / 255 : 1 - lum / 255;
      const pos = (set.rising ? dens : 1 - dens) * (n - 1);
      const i0 = Math.min(n - 1, Math.floor(pos)), f = pos - i0;
      TONE[q] = set.tone[i0] * (1 - f) + set.tone[Math.min(n - 1, i0 + 1)] * f;
      LUMQ[q] = lum;
    }
    toneKey = key;
  }

  const rgbOf = s => { const m = String(s).match(/[\d.]+/g) || [0, 0, 0]; return [+m[0] / 255, +m[1] / 255, +m[2] / 255]; };
  const hexOf = h => { const v = parseInt(String(h).slice(1), 16); return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };

  function ready() {
    return !api.off && fails < 3 && typeof WebGL2RenderingContext !== 'undefined' && pySubMode !== 'code';
  }

  function render(px, SW, SH, colsOverride, forUpload) {
    if (!ready()) return null;
    try {
      const t0 = performance.now();
      const cols = Math.max(1, Math.round(colsOverride || (asciiRecordingHighQuality ? asciiCols : Math.min(asciiCols, Math.max(ASCII_PREVIEW_MAX, PREVIEW_FLOOR)))));
      const frame = acFrameVal, fw = OUT_W - 2 * frame, fh = OUT_H - 2 * frame;
      if (fw < 1 || fh < 1) return null;
      const rows = Math.max(1, Math.round(cols * fh / fw));
      const cw = fw / cols, ch = fh / rows;
      if (!ensureGL(OUT_W, OUT_H)) return null;
      const family = asciiFont || 'monospace';
      fontReady(family);
      const set = glyphSet(ASCII_GRADIENTS[acGradientVal] || ASCII_GRADIENTS.normal, family);
      if (!set || !ensureAtlas(set, family, cw, ch)) return null;
      const colors = _getAsciiClassicColors(forUpload || false);
      const py = pySubMode === 'chars' ? PY_PALETTES[pyPalIdx] : null;
      const { minG, maxG } = prepare(px, SW, SH);
      corners(cols, rows, SW, SH);
      tone(set, minG, maxG, colors.invertMap);

      const nCells = cols * rows;
      if (!cellBytes || cellBytes.length < nCells * 4) cellBytes = new Uint8Array(nCells * 4);
      if (rowCodes.length !== cols) rowCodes = new Uint16Array(cols);
      const n = set.n, F = set.feat, M = set.mean, space = acSpaceVal, chaosN = chaosVal / 100;
      const nx = cols * SUB + 1, inv = (cols * SUB) * (rows * SUB) / (SW * SH);
      const wm = LIGHT * D, bound = D + wm;
      const lines = new Array(rows);
      let shaped = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // nueve sub-celdas en luz lineal → cobertura buscada en cada una
          let mt = 0, lin = 0, lo = 1e9, hi = -1e9;
          for (let a = 0; a < SUB; a++) {
            const o0 = (r * SUB + a) * nx + c * SUB, o1 = o0 + nx;
            for (let b = 0; b < SUB; b++) {
              const m = Math.max(0, (GRID[o1 + b + 1] - GRID[o0 + b + 1] - GRID[o1 + b] + GRID[o0 + b]) * inv);
              lin += m;
              const t = TONE[ENCQ[(Math.min(1, m) * 4095 + 0.5) | 0]];
              T9[a * SUB + b] = t; mt += t;
              if (t < lo) lo = t;
              if (t > hi) hi = t;
            }
          }
          mt /= D;
          let bi;
          if (hi - lo <= FLAT) {
            bi = set.flat[(Math.min(1, mt) * FLAT_LEVELS + 0.5) | 0];
          } else {
            shaped++;
            // Refuerzo: la diferencia entre sub-celdas se estira alrededor de la media de la celda.
            // La que cruza un borde se decide por un lado y por el otro, y así gana el carácter con
            // esa forma y no uno gris de densidad media.
            let m2 = 0;
            for (let i = 0; i < D; i++) { const v = Math.max(0, mt + (T9[i] - mt) * CONTRAST); T9[i] = v; m2 += v; }
            mt = m2 / D;
            // El carácter más cercano en nueve dimensiones (más un término por acertar la luz),
            // buscando hacia arriba y hacia abajo desde su densidad: como ‖t − g‖² ≥ 9 · (media t −
            // media g)², en cuanto la diferencia de densidad sola ya pierde, el resto de ese lado sobra.
            let lo2 = 0, hi2 = n - 1;
            while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (M[mid] < mt) lo2 = mid + 1; else hi2 = mid; }
            let best = Infinity, up = lo2, dn = lo2 - 1;
            bi = lo2;
            for (;;) {
              let moved = false;
              if (up < n) {
                const dm = M[up] - mt;
                if (bound * dm * dm < best) {
                  const o = up * D;
                  let d = wm * dm * dm;
                  for (let i = 0; i < D; i++) { const e = T9[i] - F[o + i]; d += e * e; }
                  if (d < best) { best = d; bi = up; }
                  up++; moved = true;
                } else up = n;
              }
              if (dn >= 0) {
                const dm = M[dn] - mt;
                if (bound * dm * dm < best) {
                  const o = dn * D;
                  let d = wm * dm * dm;
                  for (let i = 0; i < D; i++) { const e = T9[i] - F[o + i]; d += e * e; }
                  if (d < best) { best = d; bi = dn; }
                  dn--; moved = true;
                } else dn = -1;
              }
              if (!moved) break;
            }
          }
          // Densidad de espacio: los caracteres de los primeros puestos del gradiente no se pintan, y
          // en el texto quedan como espacio: lo exportado es lo que se ve.
          const k = (r * cols + c) * 4;
          if (set.rank[bi] < space) {
            cellBytes[k + 3] = 255; rowCodes[c] = 32;
          } else {
            cellBytes[k + 3] = set.slot[bi]; rowCodes[c] = set.code[bi];
            if (py) {
              const lumN = LUMQ[ENCQ[(Math.min(1, lin / D) * 4095 + 0.5) | 0]] / 255;
              const pal = py.chars, tN = lumN * (1 - chaosN) + Math.random() * chaosN;
              const col = pal[Math.min(pal.length - 1, Math.floor(tN * pal.length))];
              cellBytes[k] = col[0]; cellBytes[k + 1] = col[1]; cellBytes[k + 2] = col[2];
            }
          }
        }
        lines[r] = String.fromCharCode.apply(null, rowCodes);
      }

      // ── Pintar ──
      gl.viewport(0, 0, OUT_W, OUT_H);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texCells);
      if (cellsW !== cols || cellsH !== rows) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, cellBytes, 0);
        cellsW = cols; cellsH = rows;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, cellBytes, 0);
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texAtlas);
      gl.uniform1i(loc.uCells, 0); gl.uniform1i(loc.uAtlas, 1);
      gl.uniform2f(loc.uOut, OUT_W, OUT_H);
      gl.uniform2f(loc.uOrigin, frame, frame);
      gl.uniform2f(loc.uCell, cw, ch);
      gl.uniform2f(loc.uGrid, cols, rows);
      gl.uniform2f(loc.uStride, atlas.stride[0], atlas.stride[1]);
      gl.uniform2f(loc.uGlyph, atlas.glyph[0], atlas.glyph[1]);
      gl.uniform1f(loc.uPerRow, atlas.perRow);
      gl.uniform2f(loc.uAtlasSize, atlas.size[0], atlas.size[1]);
      gl.uniform3fv(loc.uInk, rgbOf(colors.ink));
      gl.uniform3fv(loc.uPaper, py ? hexOf(py.bg) : rgbOf(colors.paper));
      gl.uniform1f(loc.uPerCell, py ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (gl.isContextLost()) return null;
      ctxAscii.drawImage(canvas, 0, 0);

      lastUse = performance.now();
      api.last = { cols, rows, cw, ch, shaped, glyphs: n, ms: +(lastUse - t0).toFixed(2) };
      if (!idleTimer) idleTimer = setInterval(() => { if (performance.now() - lastUse > IDLE_MS) release(); }, 2000);
      return lines.join('\n');
    } catch (err) {
      fails++;
      api.error = String(err && err.message || err);
      return null;
    }
  }

  // Para las pruebas: el juego del motor y su atlas tal como se pintó por última vez.
  function inspect() {
    const set = glyphSet(ASCII_GRADIENTS[acGradientVal] || ASCII_GRADIENTS.normal, asciiFont || 'monospace');
    return { chars: set ? set.chars.join('') : '', atlas: atlas && { perRow: atlas.perRow, stride: atlas.stride, glyph: atlas.glyph, size: atlas.size, cov: atlas.cov } };
  }

  const api = { ready, render, release, inspect, off: false, last: null, error: '' };
  window.flipAscii = api;
})();
// ════════════════════════════════════════════════════════════════════
// ASCII CAPTURE & SHARE
// ════════════════════════════════════════════════════════════════════
document.getElementById('btnAsciiCapture').addEventListener('click', async () => {
  if (asciiCamMode === 'foto') {
    // Take photo — re-render at full quality if live preview was capped
    flash.classList.add('on'); setTimeout(() => flash.classList.remove('on'), 120);
    if (asciiSubMode === 'typo' && asciiCols > TYPO_PREVIEW_MAX) {
      const { data: _px } = ctxAS.getImageData(0, 0, 512, 384);
      _renderTypoSync(_px, 512, 384, asciiCols, false);
    } else if (asciiCols > ASCII_PREVIEW_MAX) {
      // Sync render at full asciiCols using last-sampled ctxAS frame
      const { data: _px } = ctxAS.getImageData(0, 0, 512, 384);
      _renderASCIISync(_px, 512, 384, asciiCols);
    }
    await saveBlob(await _canvasToJpeg(asciiCvs), _flipName('ascii', 'jpg'));
  } else {
    // Toggle video recording
    const asciiCapBtn = document.getElementById('btnAsciiCapture');
    if (!asciiRecorder || asciiRecorder.state === 'inactive') {
      if (_flipRecBusy()) return;
      asciiRecChunks = [];
      asciiRecordingHighQuality = true;
      _asciiAdaptiveFpsCap = 0;
      _asciiFpsHist = [];
      _asciiLastFT = 0;
      let asciiRecordingJob = null;
      try {
        asciiRecordingJob = await _createFlipRecordingJob(asciiCvs, 30, 6_000_000, _getAsciiRecordingOptions());
        asciiRecorder = asciiRecordingJob.recorder;
        asciiRecMime = asciiRecordingJob.mime;
      } catch (e) {
        asciiRecordingHighQuality = false;
        if (asciiRecordingJob) asciiRecordingJob.cleanup();
        globalThis.flipTelemetria?.error(e,'grabación'); flipToast('No se pudo empezar a grabar.');
        return;
      }
      let asciiRecTimer = null;
      const asciiJob = asciiRecordingJob;
      const releaseAsciiFinalize = _bindRecorderFinalize(asciiRecorder, {
        addChunk: chunk => asciiRecChunks.push(chunk),
        onFinalize: async () => {
          releaseAsciiFinalize();
          asciiRecordingHighQuality = false;
          if (asciiRecordingJob) { asciiRecordingJob.cleanup(); asciiRecordingJob = null; }
          asciiRecorder = null;
          clearInterval(asciiRecTimer); asciiCapBtn.style.color = '';
          asciiCapBtn.classList.remove('recording'); _syncAsciiCaptureVisual(false);
          if (!asciiRecChunks.length) { flipToast('No se pudo guardar el video.'); return; }
          asciiRecMime = _resolveRecordedMime(asciiRecMime, asciiRecChunks);
          const ext = _videoExtFromMime(asciiRecMime);
          const blob = (typeof _flipTomaLista === 'function' ? _flipTomaLista : b => b)(new Blob(asciiRecChunks, { type: asciiRecMime }), asciiJob);
          await saveBlob(blob, _flipName('ascii', ext));
        }
      });
      asciiRecorder.start(250);
      let asciiS = 0;
      asciiRecTimer = setInterval(() => {
        asciiS++;
        const mm=String(asciiS/60|0).padStart(2,'0'), ss=String(asciiS%60).padStart(2,'0');
        asciiCapBtn.querySelector('.btn-icon').textContent = mm+':'+ss;
        if (asciiS >= 110) asciiCapBtn.style.color = '#ff4444';
        _syncActiveNavButton('ascii', 'btnAsciiCapture', 1, 'STOP');
        if (asciiS >= 120) { clearInterval(asciiRecTimer); asciiRecordingHighQuality = false; _stopRecorderSafely(asciiRecorder); }
      }, 1000);
      asciiCapBtn.classList.add('recording'); _syncAsciiCaptureVisual(true);
    } else {
      asciiRecordingHighQuality = false;
      _stopRecorderSafely(asciiRecorder);
    }
  }
});
document.getElementById('btnAsciiShare').addEventListener('click', async () => {
  await _shareOrDownload(await canvasToBlob(ctxAscii), _flipName('ascii', 'png'));
});
// ════════════════════════════════════════════════════════════════════
// ASCII SETTINGS PANEL
// ════════════════════════════════════════════════════════════════════
function bindSlider(id, valId, suffix, getter, setter) {
  const el = document.getElementById(id);
  const vEl= document.getElementById(valId);
  el.addEventListener('input', () => {
    const v = getter(el.value);
    vEl.textContent = v + suffix;
    setter(v); asciiSettingsChanged();
  });
}

bindSlider('acChars',   'vChars',   '',   v=>parseInt(v),              v=>{_setAsciiModeCols(v); _syncAsciiColsUI();});
bindSlider('acSpace',   'vSpace',   '',   v=>parseInt(v),              v=>{acSpaceVal=v;});
bindSlider('acFrame',   'vFrame',   'px', v=>parseInt(v),              v=>{acFrameVal=v;});
bindSlider('acBright',  'vBright',  '%',  v=>parseInt(v),              v=>{acBrightVal=v;});
bindSlider('acContrast','vContrast','%',  v=>parseInt(v),              v=>{acContrastVal=v;});
bindSlider('acSat',     'vSat',     '%',  v=>parseInt(v),              v=>{acSatVal=v;});
bindSlider('acHue',     'vHue',     '°',  v=>parseInt(v),              v=>{acHueVal=v;});
bindSlider('acGray',    'vGray',    '%',  v=>parseInt(v),              v=>{acGrayVal=v;});
bindSlider('acSepia',   'vSepia',   '%',  v=>parseInt(v),              v=>{acSepiaVal=v;});
bindSlider('acInvert',  'vInvert',  '%',  v=>parseInt(v),              v=>{acInvertVal=v;});
bindSlider('acThresh',  'vThresh',  '',   v=>parseInt(v),              v=>{acThreshVal=v;});
bindSlider('acSharp',   'vSharp',   '',   v=>parseInt(v),              v=>{acSharpVal=v;});
bindSlider('acEdge',    'vEdge',    '',   v=>(parseInt(v)/10).toFixed(1), v=>{acEdgeVal=parseFloat(v);});

document.getElementById('acGradient').addEventListener('change',e=>{acGradientVal=e.target.value;asciiSettingsChanged();});
document.getElementById('acQuality' ).addEventListener('change',e=>{acQualityVal=e.target.value;asciiSettingsChanged();});
document.getElementById('btnAsciiModeClassic').addEventListener('click', () => {
  asciiTypoCols = asciiSubMode === 'typo' ? asciiCols : asciiTypoCols;
  asciiSubMode = 'classic';
  asciiCols = asciiClassicCols;
  _writeAsciiPresetPreference(asciiSubMode);
  _resetTypoTransient(false);
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
});
document.getElementById('btnAsciiModeTypo').addEventListener('click', () => {
  asciiClassicCols = asciiSubMode === 'classic' ? asciiCols : asciiClassicCols;
  asciiSubMode = 'typo';
  asciiCols = asciiTypoCols;
  _writeAsciiPresetPreference(asciiSubMode);
  _syncTypoCamUI();
  _attachTypoInteractionHandlers();
  _ensureTypoCamInit(true).then(ok => {
    if (!ok) {
      asciiSubMode = 'classic';
      asciiCols = asciiClassicCols;
      _writeAsciiPresetPreference(asciiSubMode);
      _syncTypoCamUI();
      flipToast('La tipografía no cargó: va el ASCII clásico.');
    }
    asciiSettingsChanged();
    saveSettings();
  }).catch(() => {
    asciiSubMode = 'classic';
    asciiCols = asciiClassicCols;
    _writeAsciiPresetPreference(asciiSubMode);
    _syncTypoCamUI();
    saveSettings();
  });
});
document.querySelectorAll('[data-typo-font]').forEach(btn => btn.addEventListener('click', () => {
  typoFontPreset = btn.dataset.typoFont;
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
}));
document.querySelectorAll('[data-typo-palette]').forEach(btn => btn.addEventListener('click', () => {
  typoPaletteKey = btn.dataset.typoPalette;
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
}));
document.querySelectorAll('[data-typo-color]').forEach(btn => btn.addEventListener('click', () => {
  typoColorMode = btn.dataset.typoColor;
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
}));
document.querySelectorAll('[data-typo-ink]').forEach(btn => btn.addEventListener('click', () => {
  typoInkKey = btn.dataset.typoInk;
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
}));
document.querySelectorAll('[data-typo-paper]').forEach(btn => btn.addEventListener('click', () => {
  typoPaperKey = btn.dataset.typoPaper;
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
}));
document.querySelectorAll('[data-ascii-ink]').forEach(btn => btn.addEventListener('click', () => {
  asciiInkKey = btn.dataset.asciiInk;
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
}));
document.querySelectorAll('[data-ascii-paper]').forEach(btn => btn.addEventListener('click', () => {
  asciiPaperKey = btn.dataset.asciiPaper;
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
}));
document.getElementById('typoInkPicker')?.addEventListener('input', e => {
  typoInkCustom = e.target.value;
  typoInkKey = 'custom';
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
});
document.getElementById('typoPaperPicker')?.addEventListener('input', e => {
  typoPaperCustom = e.target.value;
  typoPaperKey = 'custom';
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
});
document.getElementById('asciiInkPicker')?.addEventListener('input', e => {
  asciiInkCustom = e.target.value;
  asciiInkKey = 'custom';
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
});
document.getElementById('asciiPaperPicker')?.addEventListener('input', e => {
  asciiPaperCustom = e.target.value;
  asciiPaperKey = 'custom';
  _syncTypoCamUI();
  asciiSettingsChanged();
  saveSettings();
});
bindSlider('typoField', 'vTypoField', 'px', v=>parseInt(v), v=>{
  typoFieldVal = v;
  _syncTypoFieldValue();
  if (asciiStaticSrc) _commitTypoInteractionFrame();
});
document.getElementById('btnTypoStickerTray').addEventListener('click', () => {
  typoStickerTrayOpen = !typoStickerTrayOpen;
  _syncTypoCamUI();
});
const btnTypoGyro = document.getElementById('btnTypoGyro');
if (btnTypoGyro) btnTypoGyro.addEventListener('click', async () => {
  await _setTypoGyroEnabled(!typoGyroEnabled);
  saveSettings();
});
const btnTypoAstro = document.getElementById('btnTypoAstro');
if (btnTypoAstro) btnTypoAstro.addEventListener('click', () => {
  _setTypoAstroEnabled(!typoAstroEnabled);
  saveSettings();
});
const typoGyroEl = document.getElementById('typoGyro');
if (typoGyroEl) {
  typoGyroEl.addEventListener('input', e => {
    typoGyroStrength = Math.max(10, Math.min(150, Math.round(parseFloat(e.target.value) || 60)));
    _syncTypoCamUI();
    saveSettings();
  });
}
document.querySelectorAll('[data-sticker-tool]').forEach(btn => btn.addEventListener('click', () => {
  const tool = btn.dataset.stickerTool;
  if (tool === 'photo') {
    stickerState.activeTool = null;
    openPhotoStickerPicker();
    return;
  }
  if (_isStickerShapeTool(tool)) {
    stickerState.lastShape = tool;
    stickerState.photoMaskShape = tool;
  }
  stickerState.activeTool = tool === 'move' ? null : (stickerState.activeTool === tool ? null : tool);
  if (!stickerState.activeTool) stickerState.selectedSticker = null;
  _syncTypoCamUI();
  if (asciiStaticSrc) _commitTypoInteractionFrame();
}));
const btnTypoDeleteSticker = document.getElementById('btnTypoDeleteSticker');
if (btnTypoDeleteSticker) btnTypoDeleteSticker.addEventListener('click', () => {
  _removeTypoSticker(stickerState.selectedSticker);   // (textos v137: sin aviso que confirma el toque)
});

const typoPhotoThreshEl = document.getElementById('typoPhotoThresh');
if (typoPhotoThreshEl) {
  typoPhotoThreshEl.addEventListener('input', async e => {
    typoPhotoThreshold = Math.max(40, Math.min(220, Math.round(parseFloat(e.target.value) || 128)));
    _syncTypoCamUI();
    const sticker = stickerState.selectedSticker;
    if (!sticker || sticker.shape !== 'photo') return;
    try {
      await _refreshPhotoSticker(sticker, typoPhotoThreshold);
      if (asciiStaticSrc) _commitTypoInteractionFrame();
      saveSettings();
    } catch (_) {
      flipToast('No se pudo recortar la foto.');
    }
  });
}
const btnAsciiDefaultQuick = document.getElementById('btnAsciiDefaultQuick');
if (btnAsciiDefaultQuick) btnAsciiDefaultQuick.addEventListener('click', () => document.getElementById('btnAsciiDefault')?.click());
document.querySelectorAll('[data-ascii-pane-btn]').forEach(btn => btn.addEventListener('click', () => _setAsciiEditorPane(btn.dataset.asciiPaneBtn)));
_syncAsciiEditorPane();
const btnAsciiResetQuick = document.getElementById('btnAsciiResetQuick');
if (btnAsciiResetQuick) btnAsciiResetQuick.addEventListener('click', () => document.getElementById('acReset')?.click());
_attachTypoInteractionHandlers();

function bindCheckbox(cbId, sliderId, setter) {
  const cb=document.getElementById(cbId), sl=document.getElementById(sliderId);
  cb.addEventListener('change',()=>{setter(cb.checked);sl.disabled=!cb.checked;asciiSettingsChanged();});
}
bindCheckbox('cbThresh','acThresh',v=>{acThreshOn=v;});
bindCheckbox('cbSharp', 'acSharp', v=>{acSharpOn=v;});
bindCheckbox('cbEdge',  'acEdge',  v=>{acEdgeOn=v;});

// Pythonization — mode buttons (OFF / CHARS / CODE)
const _pyModeBtns = ['btnPyOff','btnPyChars','btnPyCode'];
const _pyModeVals = ['off','chars','code'];
_pyModeBtns.forEach((bid, idx) => {
  document.getElementById(bid).addEventListener('click', () => {
    pySubMode = _pyModeVals[idx];
    _pyModeBtns.forEach((b,j) => document.getElementById(b).classList.toggle('active', j === idx));
    document.getElementById('pyControls').classList.toggle('visible', pySubMode !== 'off');
    asciiSettingsChanged();
  });
});
// Pythonization — palette buttons (PY / SPY / IDE)
const _pyPalBtns = ['btnPyPal0','btnPyPal1','btnPyPal2'];
_pyPalBtns.forEach((bid, idx) => {
  document.getElementById(bid).addEventListener('click', () => {
    pyPalIdx = idx;
    _pyPalBtns.forEach((b,j) => document.getElementById(b).classList.toggle('active', j === idx));
    asciiSettingsChanged();
  });
});
bindSlider('acChaos', 'vChaos', '', v=>parseInt(v), v=>{chaosVal=v;});

// Action buttons
document.getElementById('acCopy').addEventListener('click', () => {
  asciiCvs.toBlob(async blob => {
    try {
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      const btn=document.getElementById('acCopy'), orig=btn.textContent;
      btn.textContent='✓ COPIED'; setTimeout(()=>btn.textContent=orig, 1500);
    } catch(_) { flipToast('No se pudo copiar: guárdala como imagen.'); }
  });
});
document.getElementById('acTxt').addEventListener('click', () => {
  if (!lastAsciiText) return;
  saveBlob(new Blob([lastAsciiText],{type:'text/plain'}), _flipName('ascii', 'txt'));
});
document.getElementById('acPng').addEventListener('click', async () => {
  flash.classList.add('on'); setTimeout(()=>flash.classList.remove('on'),120);
  await saveBlob(await canvasToBlob(ctxAscii), _flipName('ascii', 'png'));
});
document.getElementById('acReset').addEventListener('click', () => {
  const defs={acChars:100,acSpace:1,acFrame:0,acBright:100,acContrast:100,acSat:100,acHue:0,acGray:0,acSepia:0,acInvert:0,acThresh:128,acSharp:9,acEdge:10};
  const lbls={acChars:['vChars',''],acSpace:['vSpace',''],acFrame:['vFrame','px'],acBright:['vBright','%'],acContrast:['vContrast','%'],acSat:['vSat','%'],acHue:['vHue','°'],acGray:['vGray','%'],acSepia:['vSepia','%'],acInvert:['vInvert','%'],acThresh:['vThresh',''],acSharp:['vSharp',''],acEdge:['vEdge','']};
  Object.entries(defs).forEach(([id,val])=>{
    const el=document.getElementById(id);if(!el)return;
    el.value=val;
    const[lblId,suffix]=lbls[id];
    document.getElementById(lblId).textContent=(id==='acEdge'?(val/10).toFixed(1):val)+suffix;
  });
  asciiClassicCols=100;asciiTypoCols=_getAsciiDefaultCols('typo');asciiSubMode='classic';asciiCols=asciiClassicCols;acSpaceVal=1;acFrameVal=0;acBrightVal=100;acContrastVal=100;
  acSatVal=100;acHueVal=0;acGrayVal=0;acSepiaVal=0;acInvertVal=0;
  acThreshVal=128;acSharpVal=9;acEdgeVal=1.0;
  acThreshOn=false;acSharpOn=false;acEdgeOn=false;
  acGradientVal='normal';acQualityVal='none';
  document.getElementById('cbThresh').checked=false;document.getElementById('acThresh').disabled=true;
  document.getElementById('cbSharp' ).checked=false;document.getElementById('acSharp' ).disabled=true;
  document.getElementById('cbEdge'  ).checked=false;document.getElementById('acEdge'  ).disabled=true;
  document.getElementById('acGradient').value='normal';
  document.getElementById('acQuality' ).value='none';
  typoFontPreset='sans'; typoPaletteKey='classic'; typoColorMode='tint'; typoInkKey='auto'; typoPaperKey='auto'; asciiInkKey='auto'; asciiPaperKey='auto'; typoInkCustom='#F4F1E8'; typoPaperCustom='#0A0A0A'; asciiInkCustom='#F4F1E8'; asciiPaperCustom='#0A0A0A'; _resetTypoState({ clearStickers:true, closeTray:true, clearSelection:true }); _syncTypoCamUI();
  // Reset Smooth Mode
  _asciiSmoothMode=false;
  // Reset pythonization
  pySubMode='off'; pyPalIdx=0; chaosVal=0;
  _pyModeBtns.forEach((b,i)=>document.getElementById(b).classList.toggle('active',i===0));
  _pyPalBtns.forEach((b,i)=>document.getElementById(b).classList.toggle('active',i===0));
  document.getElementById('pyControls').classList.remove('visible');
  document.getElementById('acChaos').value=0; document.getElementById('vChaos').textContent='0';
  _asciiAdaptiveFpsCap = 0;
  _asciiFpsHist = [];
  _asciiLastFT = 0;
  asciiSettingsChanged();
  saveSettings();
});
