// TEXTURAS · ESCÁNER: el teléfono como escáner de texturas (docs/escaner.js), la biblioteca de texturas
// (docs/texturas.js) y sus dos usos: CLON (cuando la referencia trae una textura parecida) y ESTUDIO
// (la capa TEXTURA). Se prueba con superficies sintéticas de las que se sabe la verdad
// (tests/lib/texturas-escenas.js): un rectángulo con textura, inclinado y proyectado con una cámara de
// verdad, con la luz de un lado y la sombra del teléfono, sobre una mesa. Lo que tiene que seguir siendo verdad:
//   · LO QUE SE VE ES LO QUE SE ESCANEA (v137): sin pedirlo no busca bordes —la hoja sobre la mesa sale
//     entera, con la mesa, a la proporción de la imagen y punto por punto la imagen (correlación > 0,98)—;
//     con un recuadro sale exactamente ese recorte (> 0,98; corrido un 8 %, mucho menos);
//   · DE FRENTE con sus cuatro esquinas dadas: las afina (a menos de un 1,2 % de las de verdad), la endereza
//     a su proporción real (a menos de un 4 %) y lo que sale casa con la textura limpia (correlación del
//     detalle > 0,7; el recorte sin enderezar no pasa de 0,35);
//   · LUZ PAREJA: un papel liso con un lado claro, otro oscuro y la sombra sale parejo (la variación de
//     la luz baja más de cinco veces);
//   · SIN COSTURA: la tesela repetida no tiene salto en su borde (el salto a través del borde es como el
//     de dos vecinos del interior), y el recorte tal cual sí lo tendría;
//   · SIN SUPERFICIE: si la textura llena el cuadro (una pared), la zona es el cuadro entero (sin margen);
//   · LA BIBLIOTECA guarda, lista, da la imagen a un tamaño, renombra, borra y avisa; y parecida()
//     encuentra la textura correcta entre varias aunque la segunda foto sea de otro ángulo, con otra luz
//     y a otra distancia; y no inventa una que no está;
//   · EN LA APP: la cámara ESCÁNER enseña la cámara tal cual (sin cuadrilátero ni ficha); al disparar la
//     textura entra a la biblioteca (y no sale foto); la tira y la galería la enseñan; EDITAR la lleva
//     a ESTUDIO como su foto y ESTUDIO la recibe también como capa; la gravedad endereza AL ESCANEAR, no el visor;
//   · CLON sin biblioteca (o sin parecido) sale idéntico; con una textura parecida la usa como su grano,
//     lo enseña en una ficha que la quita, y no confunde una trama de semitono con una tela.
// v136 (ESCÁNER II):
//   · SIN BORDES, CON LA GRAVEDAD: una superficie que llena el cuadro, vista con una pose conocida y con la
//     gravedad de esa pose inyectada por la capa de sensores, sale de frente: en MESA a 15, 25 y 35° el
//     rectángulo que se guarda es un rectángulo en la superficie (esquinas a menos de 1,5° de la escuadra,
//     proporción a menos de un 3 %), también con la focal aprendida de una hoja con bordes y con ruido
//     en el sensor; en PARED corrige cabeceo y alabeo, y el giro que queda solo en una textura que se
//     repite (en una al azar no se inventa); con un cuadrilátero sin focal en las esquinas, su proporción
//     sale de la gravedad; el signo de devicemotion se resuelve contra deviceorientation;
//   · LUZ PAREJA QUE NO TIÑE: sobre textura, una sola ganancia para los tres canales (tono medio < 2°,
//     croma < 5 %, sin tinte punto por punto); fuera de textura (escritorio con cosas, sin zona) baja a 0;
//   · TESELA AL AZAR: cemento y piel de naranja salen por la mezcla que conserva el histograma (costura
//     0,95–1,05 contra sus vecinas, varianza de la banda ~1 frente a ~0,75 de una mezcla lineal, el mismo
//     histograma); las que se repiten siguen por el periodo y el corte;
//   · BARRIDO: una cámara de mentira da la vuelta a una superficie grande con giro, escala, sombra y brillo:
//     claves a < 3 puntos de su lugar, cierre < 2, escala < 1 %, los cuadros movidos fuera, y el mosaico
//     sin la sombra ni el brillo; en la app, mantener pulsado barre y al soltar guarda (sin foto suelta);
//   · LINTERNA: con la luz del teléfono (caída fuerte y brillo al centro) la luz sale pareja (< ¼ de lo
//     que había y < 6 %) y su brillo no deja mancha desteñida en una superficie con color;
//   FLIP_URL=http://127.0.0.1:8760 node tests/texturas.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, pickCamera, saveDataUrl, ENGINE } = require('./lib/harness.cjs');
const ESC = path.join(__dirname, 'lib', 'texturas-escenas.js');
const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// Las hojas de evidencia van a la carpeta de evidencia si existe (no al repositorio).
const EVID = process.env.TEXTURAS_EVIDENCIA || path.join(__dirname, '..', '..', 'alpha2-evidence', 'v137', 'escaner');
const shots = fs.existsSync(path.dirname(EVID)) ? (fs.mkdirSync(EVID, { recursive: true }), EVID) : null;
const tag = ENGINE === 'webkit' ? '-webkit' : '';

// Vistas: A (la que se guarda) y B (otra foto de la misma superficie: otro ángulo, otra luz, más lejos).
const VISTA_A = { aspecto: 1.25, cabeceo: 28, guinada: 12, giro: 6, tam: 1.1, repite: 3 };
const VISTA_B = { aspecto: 1.1, cabeceo: -20, guinada: -15, giro: -9, tam: 1.0, repite: 4, luz: 0.4, sombra: 0.2 };

// Medidas dentro de la página: correlación del detalle con la verdad y la luz que queda.
const KIT = () => {
  window.TK = {
    // la textura limpia en la geometría del rectángulo (con el 2,5 % de margen que toma el escáner)
    verdad(o, W, Hh, m) {
      const tc = document.createElement('canvas'); tc.width = W; tc.height = Hh; const tx = tc.getContext('2d', { willReadFrequently: true });
      const T = texEscenas.textura(o.tex, 512), pat = tx.createPattern(T, 'repeat');
      const su = (1 - 2 * m) * o.repite * 512 / W, sv = (1 - 2 * m) * o.repite * 512 / o.aspecto / Hh;
      tx.imageSmoothingEnabled = true;
      tx.setTransform(1 / su, 0, 0, 1 / sv, -m * o.repite * 512 / su, -m * o.repite * 512 / o.aspecto / sv);
      tx.fillStyle = pat; tx.fillRect(-W * su, -Hh * sv, 4 * W * su, 4 * Hh * sv); tx.setTransform(1, 0, 0, 1, 0, 0);
      return tc;
    },
    lum(cv, W, Hh) { const c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {} x.drawImage(cv, 0, 0, W, Hh); const d = x.getImageData(0, 0, W, Hh).data, L = new Float32Array(W * Hh); for (let i = 0; i < L.length; i++) L[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114; return L; },
    box(a, W, Hh, R) { const o = new Float32Array(a.length); for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= Hh) continue; s += a[Y * W + X]; n++; } o[y * W + x] = s / n; } return o; },
    // correlación del detalle (pasa banda), la mejor con un corrimiento de hasta 4 puntos
    ncc(cv, truth, W, Hh) {
      const bp = a => { const lo = TK.box(a, W, Hh, 1), hi = TK.box(a, W, Hh, 6); return lo.map((v, i) => v - hi[i]); };
      const A = bp(TK.lum(cv, W, Hh)), B = bp(TK.lum(truth, W, Hh));
      let best = -1;
      for (let sy = -4; sy <= 4; sy++) for (let sx = -4; sx <= 4; sx++) { let ab = 0, aa = 0, bb = 0; for (let y = 10; y < Hh - 10; y++) for (let x = 10; x < W - 10; x++) { const a = A[y * W + x], b = B[(y + sy) * W + x + sx]; ab += a * b; aa += a * a; bb += b * b; } best = Math.max(best, ab / Math.sqrt(aa * bb)); }
      return +best.toFixed(3);
    },
    // correlación directa de la luz de dos imágenes al mismo tamaño (sin corrimiento): ¿es el mismo recorte?
    // (del mismo tamaño, punto por punto: reducirlas con drawImage las emborrona distinto según de qué lienzo vengan)
    nccImg(a, b) { const same = a.width === b.width && a.height === b.height, W = same ? a.width : 256, Hh = same ? a.height : Math.max(16, Math.round(256 * a.height / a.width)), A = TK.lum(a, W, Hh), B = TK.lum(b, W, Hh); let ma = 0, mb = 0; for (let i = 0; i < A.length; i++) { ma += A[i]; mb += B[i]; } ma /= A.length; mb /= B.length; let ab = 0, aa = 0, bb = 0; for (let i = 0; i < A.length; i++) { const x = A[i] - ma, y = B[i] - mb; ab += x * y; aa += x * x; bb += y * y; } return +(ab / Math.sqrt(aa * bb)).toFixed(4); },
    // variación de la luz: el coeficiente de variación de la imagen en 8 × 8 casillas
    cv(cv) { const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {} x.drawImage(cv, 0, 0, 8, 8); const d = x.getImageData(0, 0, 8, 8).data, a = []; for (let i = 0; i < 64; i++) a.push(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114); const m = a.reduce((p, q) => p + q) / 64; return +(Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / 64) / m).toFixed(4); },
    std(cv) { const L = TK.lum(cv, Math.min(cv.width, 320), Math.round(Math.min(cv.width, 320) * cv.height / cv.width)); let s = 0, q = 0; for (const v of L) { s += v; q += v * v; } const m = s / L.length; return Math.sqrt(Math.max(0, q / L.length - m * m)); },
    // hoja «antes / escaneada / repetida 3 × 3»
    hoja(antes, rect, tile, alto) {
      const H2 = alto || 300, W1 = Math.round(H2 * antes.width / antes.height), W2 = Math.round(H2 * rect.width / rect.height), W3 = H2, gap = 10;
      const sh = document.createElement('canvas'); sh.width = W1 + W2 + W3 + 2 * gap; sh.height = H2; const x = sh.getContext('2d');
      x.fillStyle = '#16171a'; x.fillRect(0, 0, sh.width, sh.height);
      x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {}
      x.drawImage(antes, 0, 0, W1, H2); x.drawImage(rect, W1 + gap, 0, W2, H2);
      const k = (W3 / 3) / tile.width, pat = x.createPattern(tile, 'repeat');
      x.save(); x.beginPath(); x.rect(W1 + W2 + 2 * gap, 0, W3, H2); x.clip(); x.translate(W1 + W2 + 2 * gap, 0); x.scale(k, k); x.fillStyle = pat; x.fillRect(0, 0, W3 / k, H2 / k); x.restore();
      return sh.toDataURL('image/jpeg', 0.84);
    },
    blobUrl: blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); }),
    // Qué tan de frente salió: las esquinas del rectángulo guardado llevadas a la superficie (con la
    // homografía de verdad de la escena) tienen que ser un rectángulo de la misma proporción.
    // → { ang: lo más que se aparta una esquina de 90° (grados), prop: error de proporción (%) }
    geo(v, r, W, Hh) {
      const P = [];
      for (let k = 0; k < 4; k++) { const X = r.vista[2 * k] * W, Y = r.vista[2 * k + 1] * Hh, Hi = v.Hi, z = Hi[6] * X + Hi[7] * Y + Hi[8]; P.push([(Hi[0] * X + Hi[1] * Y + Hi[2]) / z * v.aspecto * v.tam, (Hi[3] * X + Hi[4] * Y + Hi[5]) / z * v.tam]); }
      let ang = 0;
      for (let k = 0; k < 4; k++) { const a = P[(k + 3) % 4], b = P[k], c = P[(k + 1) % 4], ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1]; ang = Math.max(ang, Math.abs(Math.acos((ux * vx + uy * vy) / Math.hypot(ux, uy) / Math.hypot(vx, vy)) * 180 / Math.PI - 90)); }
      const d = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]), ap = (d(0, 1) + d(3, 2)) / (d(0, 3) + d(1, 2));
      return { ang: +ang.toFixed(2), prop: +(Math.abs(ap / r.aspecto - 1) * 100).toFixed(2) };
    },
    // El color de dos imágenes del mismo recorte (OKLab): deriva del tono medio (grados; null si casi no
    // hay color), de su croma (%), y el tinte punto por punto (diferencia de tono media, pesada por croma).
    compara(c1, c0) {
      const LIN = v => Math.pow(v / 255, 2.2), lab = (r, g, b) => { const lr = LIN(r), lg = LIN(g), lb = LIN(b); const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
      const pix = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, a = pix(c1), b = pix(c0);
      let m1 = [0, 0, 0], m0 = [0, 0, 0], tint = 0, ws = 0, n = 0;
      for (let i = 0; i < a.length; i += 16) {
        const p = lab(a[i], a[i + 1], a[i + 2]), q = lab(b[i], b[i + 1], b[i + 2]); for (let c = 0; c < 3; c++) { m1[c] += p[c]; m0[c] += q[c]; } n++;
        const cq = Math.hypot(q[1], q[2]); if (cq > 0.02) { let dh = Math.abs(Math.atan2(p[2], p[1]) - Math.atan2(q[2], q[1])) * 180 / Math.PI; if (dh > 180) dh = 360 - dh; tint += dh * cq; ws += cq; }
      }
      m1 = m1.map(v => v / n); m0 = m0.map(v => v / n);
      const C1 = Math.hypot(m1[1], m1[2]), C0 = Math.hypot(m0[1], m0[2]); let dh = Math.abs(Math.atan2(m1[2], m1[1]) - Math.atan2(m0[2], m0[1])) * 180 / Math.PI; if (dh > 180) dh = 360 - dh;
      return { tono: C0 > 0.02 ? +dh.toFixed(2) : null, croma: +((C1 / Math.max(1e-4, C0) - 1) * 100).toFixed(1), dC: +Math.abs(C1 - C0).toFixed(4), C0: +C0.toFixed(3), tinte: +(tint / Math.max(1e-9, ws)).toFixed(2) };
    },
    // La tesela repetida (v136): grad = el salto a través del borde entre el de las 8 líneas paralelas de
    // cada lado (1 = no se nota); varBanda = la varianza del detalle (menos su media en 15 × 15) en la
    // banda de mezcla entre la del interior; histo = cuánto se movió el histograma de la luz respecto al
    // recorte (distancia de transporte, % del rango).
    tesMide(t, rect) {
      const { w, h } = t, lum = o => { const L = new Float32Array(o.w * o.h); for (let i = 0; i < L.length; i++) L[i] = o.data[i * 4] * 0.299 + o.data[i * 4 + 1] * 0.587 + o.data[i * 4 + 2] * 0.114; return L; }, L = lum(t);
      let edge = 0, ne = 0, nb = 0, nn = 0;
      for (let y = 0; y < h; y++) { edge += Math.abs(L[y * w + w - 1] - L[y * w]); ne++; for (let d = 1; d <= 8; d++) { nb += Math.abs(L[y * w + d] - L[y * w + d - 1]) + Math.abs(L[y * w + w - 1 - d] - L[y * w + w - d]); nn += 2; } }
      for (let x = 0; x < w; x++) { edge += Math.abs(L[(h - 1) * w + x] - L[x]); ne++; for (let d = 1; d <= 8; d++) { nb += Math.abs(L[d * w + x] - L[(d - 1) * w + x]) + Math.abs(L[(h - 1 - d) * w + x] - L[(h - d) * w + x]); nn += 2; } }
      const R = 7, T = new Float32Array(w * h), B = new Float32Array(w * h);
      for (let y = 0; y < h; y++) { let s = 0; for (let d = -R; d <= R; d++) s += L[y * w + ((d + w) % w)]; for (let x = 0; x < w; x++) { T[y * w + x] = s / (2 * R + 1); s += L[y * w + (x + R + 1) % w] - L[y * w + ((x - R) % w + w) % w]; } }
      for (let x = 0; x < w; x++) { let s = 0; for (let d = -R; d <= R; d++) s += T[((d + h) % h) * w + x]; for (let y = 0; y < h; y++) { B[y * w + x] = s / (2 * R + 1); s += T[((y + R + 1) % h) * w + x] - T[(((y - R) % h + h) % h) * w + x]; } }
      const band = i => t.banda ? t.banda[i] === 1 : ((i % w) < t.ov[0] || ((i / w) | 0) < t.ov[1]), inner = i => t.banda ? t.banda[i] === 2 : !band(i);
      let vb = 0, cb = 0, vi = 0, ci = 0;
      for (let i = 0; i < w * h; i++) { const d = L[i] - B[i]; if (band(i)) { vb += d * d; cb++; } else if (inner(i)) { vi += d * d; ci++; } }
      const cdf = a => { const H = new Float64Array(256); for (const v of a) H[Math.max(0, Math.min(255, Math.round(v)))]++; let c = 0; return H.map(v => (c += v) / a.length); };
      const ha = cdf(L), hb = cdf(lum(rect)); let w1 = 0; for (let k = 0; k < 256; k++) w1 += Math.abs(ha[k] - hb[k]);
      return { grad: +((edge / ne) / (nb / nn)).toFixed(3), varBanda: +((vb / cb) / (vi / ci)).toFixed(3), histo: +(w1 / 255 * 100).toFixed(2) };
    },
    // 3 × 3 de una tesela ({ data, w, h }) en un lienzo de lado «side»; y su mapa de contraste local
    rep3(t, side, contraste) {
      const c = document.createElement('canvas'); c.width = t.w; c.height = t.h; const im = c.getContext('2d').createImageData(t.w, t.h); im.data.set(t.data); c.getContext('2d').putImageData(im, 0, 0);
      const o = document.createElement('canvas'); o.width = o.height = side; const x = o.getContext('2d', { willReadFrequently: true }), k = side / 3 / t.w;
      x.fillStyle = x.createPattern(c, 'repeat'); x.save(); x.scale(k, k); x.fillRect(0, 0, side / k, side / k); x.restore();
      if (!contraste) return o;
      const d = x.getImageData(0, 0, side, side), L = new Float32Array(side * side); for (let i = 0; i < L.length; i++) L[i] = d.data[i * 4] * 0.299 + d.data[i * 4 + 1] * 0.587 + d.data[i * 4 + 2] * 0.114;
      const sd = new Float32Array(side * side); let m = 0;
      for (let y = 3; y < side - 3; y++) for (let xx = 3; xx < side - 3; xx++) { let s = 0, q = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const v = L[(y + dy) * side + xx + dx]; s += v; q += v * v; } const v = Math.sqrt(Math.max(0, q / 49 - (s / 49) ** 2)); sd[y * side + xx] = v; m += v; }
      m /= (side - 6) * (side - 6);
      for (let i = 0; i < L.length; i++) { const v = Math.max(0, Math.min(255, 128 * sd[i] / m)); d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; }
      x.putImageData(d, 0, 0); return o;
    },
    // hoja de varias imágenes en fila, al mismo alto, con un rótulo chico
    fila(items, alto) {
      const H2 = alto || 280, gap = 10, ws = items.map(([c]) => Math.round(H2 * c.width / c.height)), sh = document.createElement('canvas');
      sh.width = ws.reduce((s, w) => s + w, 0) + gap * (items.length - 1); sh.height = H2 + 22;
      const x = sh.getContext('2d'); x.fillStyle = '#16171a'; x.fillRect(0, 0, sh.width, sh.height); x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {}
      let at = 0; x.font = '600 13px ui-monospace, Menlo, monospace'; x.fillStyle = '#e8e8e8';
      items.forEach(([c, label], i) => { x.drawImage(c, at, 22, ws[i], H2); x.fillText(label || '', at + 4, 15); at += ws[i] + gap; });
      return sh.toDataURL('image/jpeg', 0.84);
    },
  };
};

// (con la bandeja de cámaras abierta, las teclas de la cámara esperan detrás de la ‹)
const sinBandeja = async page => { const atras = page.locator('#navCameraToggle[aria-expanded="true"]:visible'); if (await atras.count()) { await atras.evaluate(n => n.click()); await page.waitForTimeout(400); } };

(async () => {
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors, context } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
    await page.addScriptTag({ path: ESC });
    await page.addScriptTag({ path: REFS });
    await page.evaluate(KIT);
    assert.ok(await page.evaluate(() => !!(window.flipEscaner && window.flipTexturas && window.renderEscaner && CAM_FAMILIES.ESCANER)), 'ESCÁNER y la biblioteca cargan y la cámara está registrada');

    // ── 1 · Lo que se ve es lo que se escanea (v137); de frente con sus esquinas; la luz pareja ──
    const motor = await page.evaluate(([A]) => {
      const out = {};
      // papel liso con sus esquinas: la luz sola
      const liso = texEscenas.vista(1280, 960, { tex: 'liso', ...A, aspecto: 1.3 });
      const conLuz = flipEscaner.escanear(liso.canvas, { quad: liso.quad }), sinLuz = flipEscaner.escanear(liso.canvas, { quad: liso.quad, luz: 0 });
      out.liso = { antes: TK.cv(sinLuz.rect), despues: TK.cv(conLuz.rect), err: Math.max(...conLuz.quad.map((v, i) => Math.abs(v - liso.quad[i]))) };
      for (const tex of ['tela', 'grano', 'puntos', 'veta']) {
        const o = { tex, ...A }, v = texEscenas.vista(1280, 960, o), t0 = performance.now(), r = flipEscaner.escanear(v.canvas, { quad: v.quad }), ms = performance.now() - t0;
        const W = 320, Hh = Math.round(320 * r.rect.height / r.rect.width), truth = TK.verdad(o, W, Hh, 0.025);
        // el recorte sin enderezar: la caja que encierra la superficie, tal cual
        const xs = v.quad.filter((_, i) => i % 2 === 0), ys = v.quad.filter((_, i) => i % 2 === 1), bx = Math.min(...xs) * 1280, by = Math.min(...ys) * 960, bw = (Math.max(...xs) - Math.min(...xs)) * 1280, bh = (Math.max(...ys) - Math.min(...ys)) * 960;
        const raw = document.createElement('canvas'); raw.width = Math.round(bw); raw.height = Math.round(bh); raw.getContext('2d').drawImage(v.canvas, bx, by, bw, bh, 0, 0, raw.width, raw.height);
        out[tex] = {
          found: r.found, afinada: r.afinada, err: +Math.max(...r.quad.map((q, i) => Math.abs(q - v.quad[i]))).toFixed(4), aspecto: r.aspecto, verdad: o.aspecto,
          ncc: TK.ncc(r.rect, truth, W, Hh), nccCrudo: TK.ncc(raw, truth, W, Hh), costura: r.costura, periodo: r.periodo, ms: Math.round(ms), tam: [r.rect.width, r.rect.height], tesela: [r.tesela.width, r.tesela.height],
          hoja: TK.hoja(v.canvas, r.rect, r.tesela),
        };
      }
      // sin pedirlo, no busca bordes: la misma hoja sobre la mesa sale entera, con la mesa (lo que se ve)
      const v0 = texEscenas.vista(1280, 960, { tex: 'tela', ...A }), r0 = flipEscaner.escanear(v0.canvas, { luz: 0, detalle: 0 });
      out.entero = { found: r0.found, deteccion: r0.deteccion, quad: r0.quad, crop: r0.crop, tam: [r0.rect.width, r0.rect.height], aspecto: r0.aspecto, ncc: TK.nccImg(r0.rect, v0.canvas) };
      // el recuadro: exactamente ese recorte (contra el mismo recorte hecho a mano, y contra uno corrido un 8 %)
      const R = [0.18, 0.27, 0.42, 0.36], rr = flipEscaner.escanear(v0.canvas, { recuadro: R, luz: 0, detalle: 0 });
      const recorte = (fx, fy) => { const c = document.createElement('canvas'); c.width = Math.round(1280 * R[2]); c.height = Math.round(960 * R[3]); c.getContext('2d').drawImage(v0.canvas, 1280 * fx, 960 * fy, 1280 * R[2], 960 * R[3], 0, 0, c.width, c.height); return c; };
      out.recuadro = { found: rr.found, crop: rr.crop, aspecto: rr.aspecto, verdad: +((1280 * R[2]) / (960 * R[3])).toFixed(4), ncc: TK.nccImg(rr.rect, recorte(R[0], R[1])), corrido: TK.nccImg(rr.rect, recorte(R[0] + 0.08, R[1])), hoja: TK.hoja(v0.canvas, rr.rect, rr.tesela) };
      // la textura llena el cuadro (una pared): la zona es el cuadro entero
      const lleno = texEscenas.vista(1280, 960, { tex: 'grano', lleno: true, repite: 3, aspecto: 1 }), rl = flipEscaner.escanear(lleno.canvas);
      out.lleno = { found: rl.found, quad: rl.quad, w: rl.rect.width, h: rl.rect.height };
      return out;
    }, [VISTA_A]);
    assert.ok(motor.liso.err < 0.012, 'el papel liso con sus esquinas: ' + motor.liso.err);
    assert.ok(motor.liso.antes > 0.08 && motor.liso.despues < motor.liso.antes / 5, 'la luz despareja sale pareja (variación ' + motor.liso.antes + ' → ' + motor.liso.despues + ')');
    step('luz pareja', { antes: motor.liso.antes, despues: motor.liso.despues, veces: +(motor.liso.antes / motor.liso.despues).toFixed(1) });
    for (const tex of ['tela', 'grano', 'puntos']) {
      const m = motor[tex];
      assert.ok(m.found && m.err < 0.012, tex + ': con sus esquinas, las afina sin irse (error de esquina ' + m.err + ')');
      assert.ok(Math.abs(m.aspecto / m.verdad - 1) < 0.04, tex + ': su proporción real ' + m.verdad + ', midió ' + m.aspecto);
      assert.ok(m.ncc > 0.7 && m.nccCrudo < 0.35, tex + ': sale de frente (correlación con la textura limpia ' + m.ncc + '; sin enderezar ' + m.nccCrudo + ')');
      assert.ok(m.costura.tesela.salto < 1.3 && m.costura.tesela.franja < 1.6, tex + ': la tesela no tiene costura: ' + JSON.stringify(m.costura.tesela));
      assert.ok(m.costura.cruda.salto > 1.8, tex + ': (y el recorte tal cual sí la tendría: ' + m.costura.cruda.salto + ')');
    }
    // (la veta corre hacia un lado: su detalle se parece menos al de la verdad tras enderezar)
    assert.ok(motor.veta.found && motor.veta.err < 0.02 && motor.veta.ncc > 0.45 && motor.veta.costura.tesela.salto < 1.3, 'veta: ' + JSON.stringify({ err: motor.veta.err, ncc: motor.veta.ncc, costura: motor.veta.costura.tesela }));
    const ent = motor.entero, rec = motor.recuadro;
    assert.ok(!ent.found && ent.deteccion === null && ent.quad.join() === '0,0,1,0,1,1,0,1' && Math.abs(ent.aspecto / (4 / 3) - 1) < 0.01 && ent.ncc > 0.98, 'sin pedirlo no busca bordes: lo que se ve sale entero, punto por punto: ' + JSON.stringify(ent));
    assert.ok(!rec.found && Math.abs(rec.aspecto / rec.verdad - 1) < 0.01 && rec.ncc > 0.98 && rec.corrido < rec.ncc - 0.25, 'con un recuadro sale exactamente ese recorte (y no otro de al lado): ' + JSON.stringify({ ...rec, hoja: undefined }));
    assert.ok(!motor.lleno.found && motor.lleno.quad.join() === '0,0,1,0,1,1,0,1', 'si la textura llena el cuadro, la zona es el cuadro entero: ' + JSON.stringify(motor.lleno));
    step('lo que se ve es lo que se escanea; de frente con sus esquinas, a su proporción y sin costura', Object.fromEntries(['tela', 'grano', 'puntos', 'veta'].map(t => [t, { esquina: motor[t].err, prop: motor[t].aspecto + '/' + motor[t].verdad, ncc: motor[t].ncc + ' (crudo ' + motor[t].nccCrudo + ')', costura: motor[t].costura.tesela.salto + ' (cruda ' + motor[t].costura.cruda.salto + ')', ms: motor[t].ms }]).concat([['entero', { aspecto: ent.aspecto, ncc: ent.ncc }], ['recuadro', { crop: rec.crop, aspecto: rec.aspecto + '/' + rec.verdad, ncc: rec.ncc, corrido: rec.corrido }]])));
    if (shots) { for (const t of ['tela', 'grano', 'puntos', 'veta']) saveDataUrl(path.join(shots, 'hoja-' + t + tag + '.jpg'), motor[t].hoja); saveDataUrl(path.join(shots, 'hoja-recuadro' + tag + '.jpg'), rec.hoja); }

    // ── 1c · Luz pareja que no tiñe (v136) ──
    // Sobre textura: empareja sin mover el color medio (tono < 2°, croma < 5 %) ni teñir punto por punto.
    // Fuera de textura (un escritorio con cosas, sin zona hallada: el caso del teléfono) la corrección
    // baja sola hasta cero; la v135 lo teñía.
    const luz = await page.evaluate(([A]) => {
      const out = { tex: {}, no: {} }, esc = (c, o) => flipEscaner.escanear(c, { arriba: null, aprende: false, ...(o || {}) });
      const scenes = {};
      // (v137: las hojas sobre la mesa, con sus esquinas dadas —sin pedirlo no se buscan—)
      for (const tex of ['tela', 'veta', 'grano', 'puntos', 'ladrillo', 'piel', 'liso']) { const v = texEscenas.vista(1280, 960, { tex, ...A }); scenes[tex] = [v.canvas, { quad: v.quad }]; }
      // (las paredes, en la zona sin hallar de la v136 —el cuadro con un margen del 3 %—: aquí se mide la luz, no la zona)
      for (const tex of ['grano', 'piel', 'ladrillo']) scenes['pared-' + tex] = [texEscenas.vista(1280, 960, { tex, lleno: true, repite: 3, aspecto: 1 }).canvas, { detectar: false }];
      for (const [name, [c, q]] of Object.entries(scenes)) { const r1 = esc(c, q), r0 = esc(c, { ...q, luz: 0 }); out.tex[name] = { k: +r1.textura.k.toFixed(3), mal: r1.textura.mal, ...TK.compara(r1.rect, r0.rect), luz: [TK.cv(r0.rect), TK.cv(r1.rect)] }; }
      const desk = texEscenas.escritorio(1280, 960), v135 = () => { Object.assign(flipEscaner.CFG, { luzSinTinte: false, mideTextura: false }); try { return esc(desk, { detectar: false }); } finally { Object.assign(flipEscaner.CFG, { luzSinTinte: true, mideTextura: true }); } };
      const d0 = esc(desk, { detectar: false, luz: 0 }), d1 = esc(desk, { detectar: false }), dv = v135();
      flipEscaner.CFG.mideTextura = false; const dl = esc(desk, { detectar: false }); flipEscaner.CFG.mideTextura = true;
      out.no.escritorio = { k: +d1.textura.k.toFixed(3), mal: d1.textura.mal, v136: TK.compara(d1.rect, d0.rect), v135: TK.compara(dv.rect, d0.rect), soloSinTinte: TK.compara(dl.rect, d0.rect) };
      out.hoja = TK.fila([[desk, 'cámara'], [dv.rect, 'v135'], [dl.rect, 'sin tinte'], [d1.rect, 'v136']], 240);
      for (const sc of ['roomLit', 'portrait', 'cup']) { const c = document.createElement('canvas'); c.width = 1280; c.height = 960; FlipScenes.draw(c.getContext('2d'), 1280, 960, sc, 0, {}); const r = esc(c, { detectar: false }); out.no[sc] = { k: +r.textura.k.toFixed(3), mal: r.textura.mal }; }
      return out;
    }, [VISTA_A]);
    for (const [name, m] of Object.entries(luz.tex)) {
      assert.ok(m.k >= 0.95, name + ': es una textura (k ' + m.k + ', ' + m.mal + ')');
      assert.ok((m.tono == null || m.tono < 2) && (m.C0 < 0.02 ? m.dC < 0.002 : Math.abs(m.croma) < 5) && m.tinte < 1.5, name + ': la luz pareja no mueve el color: ' + JSON.stringify(m));
    }
    assert.ok(luz.tex.liso.luz[1] < luz.tex.liso.luz[0] / 5, 'y sí empareja la luz: ' + JSON.stringify(luz.tex.liso.luz));
    const desk = luz.no.escritorio;
    assert.ok(desk.k <= 0.05 && desk.v136.tinte < 1 && Math.abs(desk.v136.croma) < 2, 'un escritorio con cosas: la luz pareja baja a cero y no tiñe: ' + JSON.stringify(desk));
    assert.ok(desk.v135.tinte > 4, '(la v135 sí lo teñía: ' + JSON.stringify(desk.v135) + ')');
    for (const sc of ['roomLit', 'portrait', 'cup']) assert.ok(luz.no[sc].k <= 0.2, sc + ': no es una textura: ' + JSON.stringify(luz.no[sc]));
    step('luz pareja sin tinte', { texturas: Object.fromEntries(Object.entries(luz.tex).map(([k, m]) => [k, 'k ' + m.k + ' · tono ' + m.tono + '° · croma ' + m.croma + '% · tinte ' + m.tinte + '° · luz ' + m.luz[0] + '→' + m.luz[1]])), escritorio: { k: desk.k, tinteV135: desk.v135.tinte, tinteV136: desk.v136.tinte, croma: [desk.v135.croma, desk.v136.croma] }, otras: luz.no });
    if (shots) saveDataUrl(path.join(shots, 'luz-escritorio' + tag + '.jpg'), luz.hoja);

    // ── 1f · Luz pareja con la linterna (v136) ──
    // La luz sale del teléfono: cae fuerte del centro a las orillas y deja un brillo blanco al centro. Se
    // mide lo que queda de luz contra la misma superficie con luz pareja de verdad, y, en una superficie
    // con color (piel de naranja), que el brillo no deje una mancha desteñida.
    const lin = await page.evaluate(() => {
      const lp = (c, n) => { const x = document.createElement('canvas'); x.width = x.height = n; const g = x.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = true; try { g.imageSmoothingQuality = 'high'; } catch (_) {} g.drawImage(c, 0, 0, n, n); return g.getImageData(0, 0, n, n).data; };
      const L = d => { const a = []; for (let i = 0; i < d.length; i += 4) a.push(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114); return a; };
      const resto = (c, ref) => { const a = L(lp(c, 8)), b = L(lp(ref, 8)), q = a.map((v, i) => v / Math.max(1, b[i])), m = q.reduce((p, x) => p + x) / q.length; return +(Math.sqrt(q.reduce((p, x) => p + (x - m) ** 2, 0) / q.length) / m).toFixed(4); };
      // (saturación: (máx − mín) / máx de cada casilla de 16 × 16; centro contra orillas)
      const sat = c => { const d = lp(c, 16), s = []; for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); s.push((mx - mn) / Math.max(1, mx)); } const at = (x, y) => s[y * 16 + x]; let c0 = 0, n0 = 0, c1 = 0, n1 = 0; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const r = Math.hypot(x - 7.5, y - 7.5); if (r < 2.5) { c0 += at(x, y); n0++; } else if (r > 5) { c1 += at(x, y); n1++; } } return +((c0 / n0) / (c1 / n1)).toFixed(3); };
      const out = {};
      for (const tex of ['liso', 'naranja', 'tela', 'cemento']) {
        const base = { tex, cabeceo: 6, guinada: 4, giro: 3, tam: 3.2, aspecto: 1, z: 1.6, repite: 1.7, f: 0.8, luz: 0, sombra: 0 }, X = { arriba: [0, 0, 1], aprende: false, detectar: false };
        const vt = texEscenas.vista(720, 1280, { ...base, linterna: true }), ref = flipEscaner.escanear(texEscenas.vista(720, 1280, base).canvas, { ...X, luz: 0 }).rect;
        const r0 = flipEscaner.escanear(vt.canvas, { ...X, luz: 0, linterna: true }), r1 = flipEscaner.escanear(vt.canvas, { ...X, linterna: false }), r2 = flipEscaner.escanear(vt.canvas, { ...X, linterna: true });
        out[tex] = { antes: resto(r0.rect, ref), sinLinterna: resto(r1.rect, ref), conLinterna: resto(r2.rect, ref), k: +r2.textura.k.toFixed(2), saturacion: [sat(r1.rect), sat(r2.rect)] };
        if (tex === 'naranja') out.hoja = TK.fila([[vt.canvas, 'con linterna'], [r1.rect, 'luz de siempre'], [r2.rect, 'v136 linterna']], 300);
      }
      return out;
    });
    for (const tex of ['liso', 'naranja', 'tela', 'cemento']) assert.ok(lin[tex].conLinterna < lin[tex].antes / 4 && lin[tex].conLinterna < 0.06 && lin[tex].k >= 0.95, tex + ': con la linterna la luz sale pareja: ' + JSON.stringify(lin[tex]));
    assert.ok(lin.naranja.saturacion[1] > 0.9 && lin.naranja.saturacion[0] < 0.8, 'naranja: el brillo de la linterna no deja una mancha desteñida (saturación centro/orillas sin y con): ' + JSON.stringify(lin.naranja.saturacion));
    step('luz pareja con la linterna', Object.fromEntries(['liso', 'naranja', 'tela', 'cemento'].map(t => [t, lin[t].antes + ' → ' + lin[t].conLinterna + ' (saturación ' + lin[t].saturacion.join(' → ') + ')'])));
    if (shots) saveDataUrl(path.join(shots, 'linterna-naranja' + tag + '.jpg'), lin.hoja);

    // ── 1d · La tesela de una textura al azar (v136) ──
    // Cemento y piel de naranja (ruido homogéneo, sin repetirse dentro del recorte): la rama al azar
    // (periódica + suave y mezcla que conserva el histograma) deja la costura como el interior, no lava el
    // grano en la banda (una mezcla lineal sí: ~0,75) y no mueve el histograma. Las que se repiten, corren
    // hacia un lado o tienen elementos grandes siguen por el periodo y el corte.
    const tes = await page.evaluate(([A]) => {
      // (aquí se mide el algoritmo de la tesela, no la zona: el mismo recorte que en la v136 —la superficie hallada por
      //  sus bordes, que se sigue pudiendo pedir con { detectar: true }—; la métrica de costura es de una sola línea y
      //  depende de dónde cae el corte: con las esquinas de verdad, el motor de Safari da 1,08 en el cemento)
      const out = { azar: {}, clase: {} }, esc = (o, x) => flipEscaner.escanear(texEscenas.vista(1280, 960, { ...A, ...o }).canvas, { arriba: null, aprende: false, canvas: false, detectar: true, ...(x || {}) });
      for (const tex of ['cemento', 'naranja']) {
        const r = esc({ tex, repite: 0.87 }), rect = r.rect, t0 = performance.now(), ta = flipEscaner.teselaAzar(rect.data, rect.w, rect.h), ms = performance.now() - t0;
        const tp = flipEscaner.teselaPeriodo(rect.data, rect.w, rect.h), tl = flipEscaner.teselaAzar(rect.data, rect.w, rect.h, true);
        const r0 = esc({ tex, repite: 0.87 }, { luz: 0 }), cP = flipEscaner.costura(...(t => [t.data, t.w, t.h])(flipEscaner.teselaPeriodo(r0.rect.data, r0.rect.w, r0.rect.h))), cA = flipEscaner.costura(...(t => [t.data, t.w, t.h])(flipEscaner.teselaAzar(r0.rect.data, r0.rect.w, r0.rect.h)));
        out.azar[tex] = { rama: r.tesela.rama, clase: r.tesela.clase, v136: TK.tesMide(ta, rect), v135: TK.tesMide(tp, rect), lineal: TK.tesMide(tl, rect), escalonSinLuz: { v135: cP.franja, v136: cA.franja }, ms: Math.round(ms), tam: [rect.w, rect.h] };
        out['hoja' + tex] = TK.fila([[TK.rep3(tp, 330), 'v135 3x3'], [TK.rep3(tl, 330), 'lineal'], [TK.rep3(ta, 330), 'v136 3x3'], [TK.rep3(tl, 330, true), 'contraste lineal'], [TK.rep3(ta, 330, true), 'contraste v136']], 330);
      }
      for (const tex of ['tela', 'puntos', 'ladrillo', 'veta', 'cuadricula']) { const r = esc({ tex }); out.clase[tex] = { rama: r.tesela.rama, ...r.tesela.clase }; }
      return out;
    }, [VISTA_A]);
    for (const tex of ['cemento', 'naranja']) {
      const m = tes.azar[tex];
      assert.equal(m.rama, 'azar', tex + ': va por la rama al azar: ' + JSON.stringify(m.clase));
      assert.ok(m.v136.grad > 0.95 && m.v136.grad < 1.05 && m.v136.histo < 0.5, tex + ': la costura como el interior y el mismo histograma: ' + JSON.stringify(m.v136));
      // (la varianza de la banda tiene su propio ruido de muestreo: ±5 % en una piel con poros, medido)
      assert.ok(m.v136.varBanda > 0.95 && m.v136.varBanda < 1.07 && m.lineal.varBanda < 0.85, tex + ': la banda no se lava (una mezcla lineal sí): ' + JSON.stringify({ v136: m.v136, lineal: m.lineal }));
    }
    for (const [tex, c] of Object.entries(tes.clase)) assert.equal(c.rama, 'periodo', tex + ': se repite, corre o tiene elementos grandes: va por el periodo: ' + JSON.stringify(c));
    step('tesela al azar', { azar: Object.fromEntries(Object.entries(tes.azar).map(([k, m]) => [k, { v136: m.v136, v135: m.v135, lineal: m.lineal, escalonSinLuz: m.escalonSinLuz, ms: m.ms, tam: m.tam }])), clase: Object.fromEntries(Object.entries(tes.clase).map(([k, c]) => [k, c.rama + ' (per ' + c.periodicidad + ', coh ' + c.coherencia + ', grano ' + c.grano + ')'])) });
    if (shots) for (const tex of ['cemento', 'naranja']) saveDataUrl(path.join(shots, 'tesela-' + tex + tag + '.jpg'), tes['hoja' + tex]);

    // ── 1e · El barrido (v136) ──
    // Una cámara de mentira recorre una superficie grande que no se repite: una vuelta entera (vuelve al
    // punto de partida) con giro y escala que oscilan, la sombra del teléfono y el brillo de una lámpara
    // quietos en el cuadro, y algunos cuadros movidos. Se mide contra la verdad: dónde quedó cada clave
    // (error de lugar y de escala), el cierre de la vuelta, que los movidos no entren, y que el mosaico
    // casa con la superficie sin la sombra ni el brillo (contra la unión ingenua: la media de todos).
    const bar = await page.evaluate(async () => {
      const B = texEscenas.grande(2600), FW = 720, FH = 1280, frame = document.createElement('canvas'); frame.width = FW; frame.height = FH;
      const x = frame.getContext('2d', { willReadFrequently: true }), P = [], lap = [[700, 800], [1700, 800], [1700, 1500], [700, 1500], [700, 800]];
      for (let s = 0; s < 4; s++) { const [ax, ay] = lap[s], [bx, by] = lap[s + 1], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 22); for (let i = 0; i < n; i++) P.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n]); }
      P.push(lap[4]);
      const pose = i => { const t = i / P.length; return { c: P[i], th: 0.05 * Math.sin(4 * Math.PI * t), s: 1 + 0.03 * Math.sin(6 * Math.PI * t) }; };
      const movido = i => i % 17 === 9;                                   // (uno de cada 17: la mano se fue)
      const draw = (p, blur) => {
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, FW, FH);
        for (let k = 0; k < (blur ? 7 : 1); k++) { x.globalAlpha = blur ? 1 / (k + 1) : 1; x.setTransform(1, 0, 0, 1, 0, 0); x.translate(FW / 2 + (blur ? (k - 3) * 6 : 0), FH / 2); x.rotate(-p.th); x.scale(1 / p.s, 1 / p.s); x.translate(-p.c[0], -p.c[1]); x.drawImage(B, 0, 0); }
        x.globalAlpha = 1; x.setTransform(1, 0, 0, 1, 0, 0);
        x.globalCompositeOperation = 'multiply'; let g = x.createRadialGradient(FW / 2, FH * 0.8, 40, FW / 2, FH * 0.8, 420); g.addColorStop(0, 'rgb(110,110,110)'); g.addColorStop(1, 'rgb(255,255,255)'); x.fillStyle = g; x.fillRect(0, 0, FW, FH);
        x.globalCompositeOperation = 'screen'; g = x.createRadialGradient(FW * 0.66, FH * 0.32, 5, FW * 0.66, FH * 0.32, 90); g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, FW, FH);
        x.globalCompositeOperation = 'source-over';
      };
      const run = async media => { flipEscaner.barrido.empieza(); const t0 = performance.now(); for (let i = 0; i < P.length; i++) { draw(pose(i), movido(i)); flipEscaner.barrido.cuadro(frame, { arriba: [0, 0, 1] }); } const st = flipEscaner.barrido.estado(), ms = (performance.now() - t0) / P.length; return { st, ms, r: await flipEscaner.barrido.termina({ guardar: false, media }) }; };
      const A = await run(false), N = await run(true), r = A.r;
      // la verdad: clave → clave 0 (puntos del clave) = Z⁻¹ ∘ P₀⁻¹ ∘ P_k ∘ Z
      const C = (S, R) => ({ a: S.a * R.a - S.b * R.b, b: S.a * R.b + S.b * R.a, x: S.a * R.x - S.b * R.y + S.x, y: S.b * R.x + S.a * R.y + S.y }), I = S => { const d = S.a * S.a + S.b * S.b, a = S.a / d, b = -S.b / d; return { a, b, x: -(a * S.x - b * S.y), y: -(b * S.x + a * S.y) }; }, Pt = (S, u, v) => [S.a * u - S.b * v + S.x, S.b * u + S.a * v + S.y];
      const q = r.zona0.view, Z = { a: (q[2] - q[0]) * FW / r.poses[0].w, b: 0, x: q[0] * FW, y: q[1] * FH };
      const Pof = i => { const p = pose(i), a = p.s * Math.cos(p.th), b = p.s * Math.sin(p.th); return { a, b, x: p.c[0] - (a * FW / 2 - b * FH / 2), y: p.c[1] - (b * FW / 2 + a * FH / 2) }; };
      const n0 = r.poses[0].n - 1, keys = r.poses.map(k => { const T = C(I(Z), C(I(Pof(n0)), C(Pof(k.n - 1), Z))), c = [k.w / 2, k.h / 2], pt = Pt(T, ...c), pe = Pt(k.Mf, ...c), pc = Pt(k.M, ...c); return { n: k.n, err: Math.hypot(pe[0] - pt[0], pe[1] - pt[1]), cadena: Math.hypot(pc[0] - pt[0], pc[1] - pt[1]), escala: Math.abs(Math.hypot(k.Mf.a, k.Mf.b) / Math.hypot(T.a, T.b) - 1), movido: movido(k.n - 1) }; });
      // la superficie de verdad en el mosaico: mosaico → clave 0 → cuadro 0 → superficie
      const toMos = c => { const T = C(Pof(n0), C(Z, { a: 1 / c.escala, b: 0, x: c.origen[0], y: c.origen[1] })), Ti = I(T), t = document.createElement('canvas'); t.width = c.w; t.height = c.h; const tx = t.getContext('2d', { willReadFrequently: true }); tx.setTransform(Ti.a, Ti.b, -Ti.b, Ti.a, Ti.x, Ti.y); tx.drawImage(B, 0, 0); return t; };
      const asCanvas = c => { const o = document.createElement('canvas'); o.width = c.w; o.height = c.h; const im = o.getContext('2d').createImageData(c.w, c.h); im.data.set(c.data); o.getContext('2d').putImageData(im, 0, 0); return o; };
      // (en lo de en medio: la luz del mosaico entre la de la verdad, emborronadas; su variación = lo que quedó de sombra y brillo)
      const mide = c => {
        const mc = asCanvas(c), tc = toMos(c), W = 256, Hh = Math.round(256 * c.h / c.w), a = TK.lum(mc, W, Hh), b = TK.lum(tc, W, Hh), ba = TK.box(a, W, Hh, 6), bb = TK.box(b, W, Hh, 6);
        const vals = []; for (let y = Math.round(Hh * 0.15); y < Hh * 0.85; y++) for (let x2 = Math.round(W * 0.15); x2 < W * 0.85; x2++) if (bb[y * W + x2] > 10) vals.push(ba[y * W + x2] / bb[y * W + x2]);
        const m = vals.reduce((s, v) => s + v, 0) / vals.length, sd = Math.sqrt(vals.reduce((s, v) => s + (v - m) ** 2, 0) / vals.length);
        // (el detalle, en lo de en medio y solo donde el mosaico tiene algo: sus esquinas sin cubrir no cuentan)
        const W2 = 512, H2 = Math.round(512 * c.h / c.w), A2 = TK.lum(mc, W2, H2), B2 = TK.lum(tc, W2, H2), bp = (a2) => { const lo = TK.box(a2, W2, H2, 1), hi = TK.box(a2, W2, H2, 5); return lo.map((v, i) => v - hi[i]); }, pa = bp(A2), pb = bp(B2);
        let best = -1;
        for (let sy = -2; sy <= 2; sy++) for (let sx = -2; sx <= 2; sx++) { let ab = 0, aa = 0, bb2 = 0; for (let y = Math.round(H2 * 0.15); y < H2 * 0.85; y++) for (let x2 = Math.round(W2 * 0.15); x2 < W2 * 0.85; x2++) { if (A2[y * W2 + x2] < 4) continue; const u = pa[y * W2 + x2], v = pb[(y + sy) * W2 + x2 + sx]; ab += u * v; aa += u * u; bb2 += v * v; } best = Math.max(best, ab / Math.sqrt(aa * bb2)); }
        return { luz: +(sd / m).toFixed(4), ncc: +best.toFixed(3), mc, tc };
      };
      const mA = mide(r), mN = mide(N.r);
      const out = {
        cuadros: P.length, movidosVerdad: P.filter((_, i) => movido(i)).length, estado: A.st, msCuadro: +A.st.ms.toFixed(2), msMax: A.st.msMax, msPrueba: +A.ms.toFixed(1), msUnir: r.msUnir,
        claves: r.claves, cierres: r.cierres, tam: [r.w, r.h], clave: [r.poses[0].w, r.poses[0].h], mapaLuz: r.mapaLuz,
        errMax: +Math.max(...keys.map(k => k.err)).toFixed(2), cadenaMax: +Math.max(...keys.map(k => k.cadena)).toFixed(2), cierre: +keys[keys.length - 1].err.toFixed(2), cierreCadena: +keys[keys.length - 1].cadena.toFixed(2), escalaMax: +Math.max(...keys.map(k => k.escala)).toFixed(5), clavesMovidas: keys.filter(k => k.movido).length,
        mosaico: { luz: mA.luz, ncc: mA.ncc }, ingenua: { luz: mN.luz, ncc: mN.ncc }, memoriaMB: +(r.claves * r.poses[0].w * r.poses[0].h * 4 / 1048576 + r.w * r.h * 4 / 1048576).toFixed(1),
      };
      { const f2 = document.createElement('canvas'); f2.width = FW; f2.height = FH; draw(pose(0), false); f2.getContext('2d').drawImage(frame, 0, 0); out.hoja = TK.fila([[f2, 'un cuadro'], [mN.mc, 'media'], [mA.mc, 'v136'], [mA.tc, 'verdad']], 300); }
      return out;
    });
    assert.ok(bar.claves >= 6 && bar.tam[0] > bar.clave[0] * 1.5 && bar.tam[1] > bar.clave[1] * 1.2, 'el barrido arma una textura más grande que un cuadro: ' + JSON.stringify({ claves: bar.claves, tam: bar.tam, clave: bar.clave }));
    assert.ok(bar.errMax < 3 && bar.cierre < 2 && bar.escalaMax < 0.01, 'cada clave en su lugar (error < 3 puntos), la vuelta cierra (< 2) y sin deriva de escala (< 1 %): ' + JSON.stringify({ errMax: bar.errMax, cadenaMax: bar.cadenaMax, cierre: bar.cierre, cierreCadena: bar.cierreCadena, escalaMax: bar.escalaMax }));
    assert.ok(bar.estado.movidos >= bar.movidosVerdad * 0.7 && bar.clavesMovidas === 0, 'los cuadros movidos se descartan: ' + JSON.stringify({ movidos: bar.estado.movidos, verdad: bar.movidosVerdad, clavesMovidas: bar.clavesMovidas }));
    assert.ok(bar.mosaico.ncc > 0.8 && bar.mosaico.luz < bar.ingenua.luz * 0.6, 'el mosaico casa con la superficie y sin la sombra ni el brillo (contra la media de todos): ' + JSON.stringify({ mosaico: bar.mosaico, ingenua: bar.ingenua }));
    step('el barrido', { ...bar, hoja: undefined, estado: undefined, movidos: bar.estado.movidos, perdidos: bar.estado.perdidos });
    if (shots) saveDataUrl(path.join(shots, 'barrido' + tag + '.jpg'), bar.hoja);

    // ── 1b · Sin bordes: la gravedad (v136) ──
    // La superficie llena el cuadro (no hay cuadrilátero); la gravedad de la pose entra por la capa de
    // sensores (lecturas de mentira) y se mide en la superficie qué tan rectángulo salió lo que se guarda.
    const grav = await page.evaluate(() => {
      const W = 720, Hh = 1280, out = { mesa: {}, aprendida: {}, sinMemoria: {}, ruido: {}, pared: {}, guinada: {} };
      flipEscaner.focal.borra();
      const mesa = (tilt, f, tex) => ({ tex: tex || 'cuadricula', cabeceo: tilt * 0.8, guinada: tilt * 0.6, giro: 12, tam: 7, aspecto: 1, z: 2.2, repite: 14, f });
      const run = (o, tipo, extra) => { const v = texEscenas.vista(W, Hh, o), r = flipEscaner.escanear(v.canvas, { arriba: texEscenas.gravedad(o, tipo), aprende: false, ...(extra || {}) }); return { v, r, m: { ...TK.geo(v, r, W, Hh), modo: r.modo, found: r.found, guinada: r.guinada } }; };
      for (const tilt of [15, 25, 35]) out.mesa[tilt] = run(mesa(tilt, 0.8), 'mesa').m;
      // la cámara de verdad tiene otra focal (0,7): sin memoria se supone la típica; una hoja con bordes la enseña
      for (const tilt of [15, 25, 35]) out.sinMemoria[tilt] = run(mesa(tilt, 0.7), 'mesa').m;
      const hoja = texEscenas.vista(W, Hh, { tex: 'tela', aspecto: 1.25, cabeceo: 28, guinada: 12, giro: 6, tam: 1.1, repite: 3, f: 0.7 });
      const rq = flipEscaner.escanear(hoja.canvas, { arriba: null, quad: hoja.quad });
      out.focal = { found: rq.found, de: rq.focal, valor: flipEscaner.focal.valor() };
      for (const tilt of [15, 25, 35]) out.aprendida[tilt] = run(mesa(tilt, 0.7), 'mesa').m;
      // ruido de ±0,5° por eje en la lectura (el peor de seis sorteos)
      let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (const tilt of [15, 25, 35]) {
        const o = mesa(tilt, 0.7), v = texEscenas.vista(W, Hh, o), g = texEscenas.gravedad(o, 'mesa'), e = 0.5 * Math.PI / 180; let ang = 0, prop = 0;
        for (let k = 0; k < 6; k++) { const m = TK.geo(v, flipEscaner.escanear(v.canvas, { arriba: g.map(x => x + (rnd() - 0.5) * 2 * e), aprende: false }), W, Hh); ang = Math.max(ang, m.ang); prop = Math.max(prop, m.prop); }
        out.ruido[tilt] = { ang, prop };
      }
      // PARED: cabeceo y alabeo; el giro que queda solo con una textura que se repite
      for (const tilt of [15, 25, 35]) out.pared[tilt] = run({ tex: 'ladrillo', cabeceo: tilt, guinada: 0, giro: 9, tam: 7, aspecto: 1, z: 2.2, repite: 10, f: 0.7 }, 'pared').m;
      for (const [tex, yaw] of [['ladrillo', 12], ['ladrillo', -15], ['tela', 10], ['grano', 12]]) {
        const o = { tex, cabeceo: 22, guinada: yaw, giro: 7, tam: 7, aspecto: 1, z: 2.2, repite: 10, f: 0.7 }, v = texEscenas.vista(W, Hh, o), g = texEscenas.gravedad(o, 'pared');
        flipEscaner.CFG.gravedad = false; const antes = TK.geo(v, flipEscaner.escanear(v.canvas, { arriba: g, aprende: false }), W, Hh); flipEscaner.CFG.gravedad = true;
        const sinGiro = (() => { const r = flipEscaner.escanear(v.canvas, { arriba: g, aprende: false }); return { r, m: TK.geo(v, r, W, Hh) }; })();
        out.guinada[tex + yaw] = { ...sinGiro.m, medida: sinGiro.r.guinada, verdad: yaw };
        if (tex === 'ladrillo' && yaw === 12) out.hojaPared = TK.fila([[v.canvas, 'cámara'], [flipEscaner.escanear(v.canvas, { arriba: null, aprende: false }).rect, 'v135'], [sinGiro.r.rect, 'v136 pared']], 360);
      }
      // con un cuadrilátero cuyas esquinas no dicen la focal (y sin focal recordada): la proporción, de la gravedad
      flipEscaner.focal.borra();
      out.combina = {};
      for (const tilt of [25, 35]) {
        const o = { tex: 'tela', aspecto: 1.3, cabeceo: tilt, guinada: 0, giro: 5, tam: 1.1, z: 2.6, repite: 3, f: 0.7 }, v = texEscenas.vista(W, Hh, o);
        // (las esquinas de verdad, sin afinar: con guiñada 0 dos lados son paralelos y no dicen la focal; afinadas, un
        //  error de décimas de punto los cruza lejos y la focal que «dicen» es falsa —el motor de Safari: 7,9 %—)
        const sin = flipEscaner.escanear(v.canvas, { arriba: null, aprende: false, quad: v.quad, afinar: false }), con = flipEscaner.escanear(v.canvas, { arriba: texEscenas.gravedad(o, 'mesa'), aprende: false, quad: v.quad, afinar: false });
        out.combina[tilt] = { found: sin.found && con.found, sin: sin.focal + ' ' + +(Math.abs(sin.aspecto / 1.3 - 1) * 100).toFixed(1) + '%', con: con.focal + ' ' + +(Math.abs(con.aspecto / 1.3 - 1) * 100).toFixed(1) + '%', errSin: Math.abs(sin.aspecto / 1.3 - 1), errCon: Math.abs(con.aspecto / 1.3 - 1) };
      }
      // la hoja de MESA a 35°: la cámara, la v135 (sin sensor: el cuadro entero tal cual) y la v136
      const o35 = { ...mesa(35, 0.7), repite: 5 }, v35 = texEscenas.vista(W, Hh, o35);
      out.hojaMesa = TK.fila([[v35.canvas, 'cámara 35°'], [flipEscaner.escanear(v35.canvas, { arriba: null, aprende: false }).rect, 'v135'], [flipEscaner.escanear(v35.canvas, { arriba: texEscenas.gravedad(o35, 'mesa'), aprende: false }).rect, 'v136 mesa']], 360);
      // el signo de devicemotion: invertido (y la orientación lo desmiente) o como el estándar
      out.signo = {};
      for (const [name, s] of [['invertido', -1], ['estandar', 1]]) {
        flipEscaner.sensor.reinicia();
        const g = texEscenas.gravedad(mesa(25, 0.7), 'mesa'), beta = Math.asin(g[1]) * 180 / Math.PI, gamma = Math.atan2(-g[0], g[2]) * 180 / Math.PI;
        for (let k = 0; k < 6; k++) { flipEscaner.sensor.evento('devicemotion', { accelerationIncludingGravity: { x: s * 9.81 * g[0], y: s * 9.81 * g[1], z: s * 9.81 * g[2] } }); flipEscaner.sensor.evento('deviceorientation', { beta, gamma, alpha: 0 }); }
        const st = flipEscaner.sensor.estado();
        out.signo[name] = { signo: st.signo, err: +(Math.acos(Math.min(1, st.arriba[0] * g[0] + st.arriba[1] * g[1] + st.arriba[2] * g[2])) * 180 / Math.PI).toFixed(2) };
      }
      flipEscaner.sensor.reinicia(); flipEscaner.focal.borra();
      return out;
    });
    for (const tilt of [15, 25, 35]) {
      for (const [k, m] of [['mesa', grav.mesa[tilt]], ['focal aprendida', grav.aprendida[tilt]], ['ruido ±0,5°', grav.ruido[tilt]]]) assert.ok(m.ang < 1.5 && m.prop < 3, 'MESA ' + tilt + '° (' + k + '): de frente sin bordes (escuadra < 1,5°, proporción < 3 %): ' + JSON.stringify(m));
      assert.ok(grav.mesa[tilt].modo === 'mesa' && !grav.mesa[tilt].found, 'MESA ' + tilt + '°: sin cuadrilátero, endereza la gravedad: ' + JSON.stringify(grav.mesa[tilt]));
      assert.ok(grav.pared[tilt].modo === 'pared' && grav.pared[tilt].ang < 1.5 && grav.pared[tilt].prop < 3, 'PARED ' + tilt + '°: cabeceo y alabeo corregidos: ' + JSON.stringify(grav.pared[tilt]));
    }
    assert.ok(grav.focal.found && grav.focal.de === 'esquinas' && Math.abs(grav.focal.valor - 0.7) < 0.02, 'una hoja con bordes enseña la focal y se recuerda: ' + JSON.stringify(grav.focal));
    for (const k of ['ladrillo12', 'ladrillo-15', 'tela10']) assert.ok(grav.guinada[k].ang < 2 && Math.abs(grav.guinada[k].medida + grav.guinada[k].verdad) < 2, 'PARED con giro (' + k + '): la trama lo mide y lo deshace: ' + JSON.stringify(grav.guinada[k]));
    assert.ok(grav.guinada.grano12.medida === 0, 'PARED al azar: el giro no se inventa: ' + JSON.stringify(grav.guinada.grano12));
    for (const tilt of [25, 35]) assert.ok(grav.combina[tilt].found && grav.combina[tilt].errCon < 0.015 && grav.combina[tilt].errCon < grav.combina[tilt].errSin, 'cuadrilátero sin focal en las esquinas: su proporción sale de la gravedad: ' + JSON.stringify(grav.combina[tilt]));
    assert.ok(grav.signo.invertido.signo === -1 && grav.signo.invertido.err < 0.5 && grav.signo.estandar.signo === 1 && grav.signo.estandar.err < 0.5, 'el signo de devicemotion se resuelve contra la orientación: ' + JSON.stringify(grav.signo));
    step('sin bordes con la gravedad', { mesa: grav.mesa, sinMemoria: grav.sinMemoria, aprendida: grav.aprendida, ruido: grav.ruido, pared: grav.pared, guinada: grav.guinada, combina: Object.fromEntries(Object.entries(grav.combina).map(([k, v]) => [k, v.sin + ' → ' + v.con])), signo: grav.signo });
    if (shots) { saveDataUrl(path.join(shots, 'gravedad-mesa35' + tag + '.jpg'), grav.hojaMesa); saveDataUrl(path.join(shots, 'gravedad-pared-giro' + tag + '.jpg'), grav.hojaPared); }

    // ── 2 · La biblioteca ──
    const lib = await page.evaluate(async ([A, B]) => {
      const out = { eventos: [] };
      addEventListener('flip-texturas', e => out.eventos.push(e.detail.tipo));
      out.vacia = (await flipTexturas.list()).length;
      const ids = {};
      for (const tex of ['tela', 'veta', 'grano', 'puntos']) {
        const v = texEscenas.vista(1280, 960, { tex, ...A }), r = flipEscaner.escanear(v.canvas, { quad: v.quad });
        ids[tex] = await flipTexturas.add({ blob: await flipTexturas.encode(r.tesela), cruda: await flipTexturas.encode(r.rect), continua: true, rasgos: r.rasgos });
      }
      const list = await flipTexturas.list();
      out.lista = list.map(c => ({ id: c.id, nombre: c.nombre, w: c.w, h: c.h, continua: c.continua, rasgos: !!c.rasgos, thumb: c.thumb.length > 100 }));
      const full = await flipTexturas.get(ids.tela);
      out.get = { tipo: full.blob.type, cruda: full.cruda && full.cruda.type, size: full.blob.size };
      const bm = await flipTexturas.bitmap(ids.veta, 256);
      out.bitmap = [bm.width, bm.height];
      out.bitmapCache = (await flipTexturas.bitmap(ids.veta, 256)) === bm;
      out.renombre = await flipTexturas.rename(ids.grano, 'cemento del patio');
      out.trasRenombre = (await flipTexturas.list()).find(c => c.id === ids.grano).nombre;
      // parecida: otra foto (otro ángulo, otra luz, más lejos) de cada una
      out.parecida = {};
      for (const tex of ['tela', 'veta', 'grano', 'puntos', 'ladrillo']) {
        const v = texEscenas.vista(1280, 960, { tex, ...B }), r = flipEscaner.escanear(v.canvas, { quad: v.quad }), m = await flipTexturas.parecida(r.rasgos);
        out.parecida[tex] = m ? { id: m.id, d: m.distancia, bien: m.id === ids[tex] } : null;
      }
      await flipTexturas.remove(ids.puntos);
      out.trasBorrar = (await flipTexturas.list()).map(c => c.id);
      out.ids = ids;
      return out;
    }, [VISTA_A, VISTA_B]);
    assert.equal(lib.vacia, 0, 'la biblioteca empieza vacía');
    assert.equal(lib.lista.length, 4, 'guarda cuatro');
    assert.deepEqual(lib.lista.map(c => c.id), [lib.ids.puntos, lib.ids.grano, lib.ids.veta, lib.ids.tela], 'la más nueva primero');
    assert.ok(lib.lista.every(c => c.continua && c.rasgos && c.thumb && c.w > 200 && c.h > 150 && /^[A-Z]+ \d+$/.test(c.nombre)), 'cada una con su tamaño, sus rasgos, su miniatura y un nombre: ' + JSON.stringify(lib.lista));
    assert.ok(/^image\/(webp|png)$/.test(lib.get.tipo) && /^image\/(webp|png)$/.test(lib.get.cruda) && lib.get.size > 1000, 'la tesela y el recorte se guardan como imagen: ' + JSON.stringify(lib.get));
    assert.ok(Math.max(...lib.bitmap) === 256 && lib.bitmapCache, 'bitmap(id, 256) da la tesela a ese lado (y la segunda vez, la misma): ' + lib.bitmap);
    assert.equal(lib.trasRenombre, 'CEMENTO DEL PATIO', 'renombra');
    for (const tex of ['tela', 'veta', 'grano', 'puntos']) assert.ok(lib.parecida[tex] && lib.parecida[tex].bien, 'parecida() encuentra ' + tex + ' en otra foto: ' + JSON.stringify(lib.parecida[tex]));
    assert.equal(lib.parecida.ladrillo, null, 'y no inventa una que no está (ladrillo): ' + JSON.stringify(lib.parecida.ladrillo));
    assert.ok(!lib.trasBorrar.includes(lib.ids.puntos) && lib.trasBorrar.length === 3, 'borra');
    assert.deepEqual(lib.eventos, ['add', 'add', 'add', 'add', 'rename', 'remove'], 'avisa cada cambio (flip-texturas)');
    step('la biblioteca guarda, lista, da, renombra, borra, avisa y encuentra la parecida', { nombres: lib.lista.map(c => c.nombre), parecida: Object.fromEntries(Object.entries(lib.parecida).map(([k, v]) => [k, v ? v.d : null])) });
    // exportar: el archivo sale por la vía normal
    const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.evaluate(id => flipTexturas.exportar(id), lib.ids.tela)]);
    assert.ok(/^flip_textura_.*\.(webp|png)$/.test(descarga.suggestedFilename()), 'GUARDAR saca la textura como archivo: ' + descarga.suggestedFilename());
    step('exporta la textura', { archivo: descarga.suggestedFilename() });

    // ── 3 · En la app: la cámara ESCÁNER ──
    await page.evaluate(() => { texEscenas.instalar(); Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: { tex: 'tela', aspecto: 1.25, cabeceo: 26, guinada: 10, giro: 5, tam: 0.75, z: 2.2, repite: 3 } }); });
    await pickCamera(page, 'ESCANER');
    await page.waitForFunction(() => camFamily === 'ESCANER' && flipEscaner.state().frame > 30, null, { timeout: 20000 });
    await page.waitForTimeout(1200);
    const dets0 = await page.evaluate(() => flipEscaner.state().dets);      // (las pruebas del motor de arriba sí pidieron el cuadrilátero)
    await page.evaluate(() => { window.__escMs = []; const t = setInterval(() => window.__escMs.push(flipEscaner.state().ms), 100); setTimeout(() => clearInterval(t), 3000); });
    await page.waitForTimeout(3200);
    const visor = await page.evaluate(() => {
      const st = flipEscaner.state(), ms = window.__escMs.slice().sort((a, b) => a - b);
      return { st, ms: ms[Math.floor(ms.length / 2)], fps: typeof camFpsTarget !== 'undefined' ? camFpsTarget : null, band: !!document.querySelector('.tex-rapidas:not([hidden]), .tex-teclas:not([hidden])'), std: TK.std(display) };
    });
    // (v137: el visor enseña la cámara tal cual —sin buscar bordes, sin ficha—; lo que se ve es lo que se escanea)
    const sinFicha = await page.evaluate(() => document.querySelectorAll('.esc-ficha').length === 0);
    assert.ok(visor.st.gl && !visor.st.found && visor.st.dets === dets0 && sinFicha && visor.std > 4, 'el visor enseña la cámara tal cual, sin buscar cuadrilátero ni ficha: ' + JSON.stringify({ st: visor.st, dets0, std: visor.std, sinFicha }));
    assert.ok(visor.band, 'las teclas de la biblioteca están a la vista en ESCÁNER');
    step('ESCÁNER en el visor', { quad: visor.st.quad, msCuadro: visor.ms, msDeteccion: visor.st.detMs, hilo: visor.st.worker });
    if (shots) await page.screenshot({ path: path.join(shots, 'app-escaner' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    // (un predicado asíncrono en waitForFunction se da por bueno al instante: se cuenta con el aviso de la biblioteca)
    await page.evaluate(() => { window.__texAltas = 0; addEventListener('flip-texturas', e => { if (e.detail.tipo === 'add') window.__texAltas++; }); });
    // (v136: el disparador escanea; la textura va a la biblioteca y a la tira, y al carrete no va ninguna foto)
    const fotos = [], onFoto = d => fotos.push(d.suggestedFilename()), carreteAntes = await page.evaluate(async () => (await flipCarrete.stats()).count);
    page.on('download', onFoto);
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__texAltas === 1 && !flipEscaner.escaneando(), null, { timeout: 15000 });
    await page.waitForTimeout(600);
    page.off('download', onFoto);
    const nueva = await page.evaluate(async () => { const all = await flipTexturas.list(), c = all[0], st = flipEscaner.state(); return { ids: all.map(x => x.id), c: { id: c.id, nombre: c.nombre, w: c.w, h: c.h, continua: c.continua }, last: st.lastSave, elegida: flipTexturas.elegida(), tira: document.querySelectorAll('.tex-rapidas .tex-mini-tecla.is-on, .tex-teclas .tex-mini-tecla.is-on').length, carrete: (await flipCarrete.stats()).count }; });
    assert.equal(nueva.c.id, nueva.last.id, 'la nueva es la primera de la lista: ' + JSON.stringify(nueva));
    assert.ok(!nueva.c.continua && nueva.c.w > 100 && nueva.tira >= 1 && nueva.elegida === nueva.c.id, 'en PÁGINA (fábrica), entra entera a la biblioteca y a la tira, elegida: ' + JSON.stringify(nueva));
    assert.ok(fotos.length === 1 && nueva.carrete === carreteAntes + 1, 'en PÁGINA cae al carrete como cualquier foto: ' + JSON.stringify({ fotos, carrete: [carreteAntes, nueva.carrete] }));
    step('escanear en PÁGINA guarda entera en biblioteca y carrete', { textura: nueva.c, afinada: nueva.last, carrete: nueva.carrete });
    // la galería y el paso a ESTUDIO
    await sinBandeja(page);
    await page.locator('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]').first().click();
    await page.waitForFunction(() => { const s = document.getElementById('texGaleria'); return s && !s.hidden && s.querySelectorAll('.clon-carta').length > 0; }, null, { timeout: 5000 });
    await page.waitForTimeout(500);
    const gal = await page.evaluate(() => ({ cartas: document.querySelectorAll('#texGaleria .clon-carta').length, elegida: document.querySelector('#texGaleria .clon-carta.is-on') && document.querySelector('#texGaleria .clon-carta.is-on b').textContent }));
    if (shots) await page.screenshot({ path: path.join(shots, 'app-galeria' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    assert.ok(gal.cartas === 4 && gal.elegida === nueva.c.nombre, 'la galería tiene las cuatro y la nueva elegida: ' + JSON.stringify(gal));
    await page.locator('#texGaleria .clon-carta.is-on').click();                                   // (tocar la elegida no cambia nada)
    // (estudio-uno) EDITAR lleva la PÁGINA a ESTUDIO (su página) como la foto de un proyecto nuevo (aquí la salida se anota
    // en vez de navegar: la llegada de verdad la prueba tests/estudio-entrada.cjs); el motor de CAPAS —la página como su
    // foto y la capa TEXTURA— se sigue probando, entrando por programa con el EDITAR de antes.
    await page.evaluate(() => { window.__aEstudio = []; window.__abreEstudio = flipShell.abreEstudio; flipShell.abreEstudio = e => window.__aEstudio.push(e); });
    await page.locator('#texGaleria [data-tex="editar"]').click();
    await page.waitForFunction(() => window.__aEstudio.length === 1, null, { timeout: 8000 });
    const aEstudio = await page.evaluate(async () => { const e = window.__aEstudio[0], f = e.fotoId ? await flipProyectos.foto(e.fotoId) : null; flipShell.abreEstudio = window.__abreEstudio; return { que: e.que, nombre: e.nombre, foto: !!f && f.size > 0, galeria: !document.getElementById('texGaleria').hidden, tab: activeTab }; });
    assert.deepEqual(aEstudio, { que: 'foto', nombre: nueva.c.nombre, foto: true, galeria: false, tab: 'cam' }, 'EDITAR lleva la página a ESTUDIO como foto: ' + JSON.stringify(aEstudio));
    await page.evaluate(id => flipTexturas.editarEnCapas(id, { origen: 'galeria' }), nueva.c.id);
    await page.waitForFunction(() => activeTab === 'edit', null, { timeout: 8000 });
    await page.waitForFunction(id => editSource.type === 'photo' && window.flipEstudio && flipEstudio.estado().escaneo === id, nueva.c.id, { timeout: 8000 });
    await page.waitForTimeout(300);
    const fondo = await page.evaluate(() => ({ fuente: typeof editSource !== 'undefined' ? editSource : null, escaneo: flipEstudio.estado().escaneo, lienzo: [editCanvas.width, editCanvas.height] }));
    assert.ok(fondo.fuente.type === 'photo' && fondo.escaneo === nueva.c.id && Math.abs(fondo.lienzo[0] / fondo.lienzo[1] - nueva.c.w / nueva.c.h) < 0.05, 'EDITAR deja la página como la foto de ESTUDIO: ' + JSON.stringify(fondo));
    if (shots) await page.screenshot({ path: path.join(shots, 'app-fondo-estudio' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 72 });
    // y como capa (en relieve) con la tecla + CAPA TEXTURA de ESTUDIO (en el teléfono vive en su hoja «+»)
    await page.evaluate(() => document.getElementById('btnEditAddTextura').click());
    await page.waitForFunction(() => editSteps.some(s => s.engine === 'textura' && s.params.modo === 'relieve'), null, { timeout: 8000 });
    const estudio = await page.evaluate(id => {
      const step = editSteps.find(s => s.engine === 'textura' && s.params.modo === 'relieve');
      return { id: step.params.id, fila: [...document.querySelectorAll('#editLayersList .edit-layer-name')].map(n => n.textContent), panel: !!document.querySelector('#editLayersList .tex-capa-panel'), add: !!document.getElementById('btnEditAddTextura') && !document.getElementById('btnEditAddTextura').hidden };
    }, nueva.c.id);
    assert.ok(estudio.id === nueva.c.id && estudio.fila.some(t => t === 'TEXTURA · ' + nueva.c.nombre) && estudio.panel && estudio.add, 'ESTUDIO recibe la textura como capa (con su panel y la tecla + CAPA TEXTURA): ' + JSON.stringify(estudio));
    // la capa pinta: relieve sobre gris, tinta, fondo
    await page.waitForTimeout(400);
    const capa = await page.evaluate(async id => {
      await flipTexturas.bitmap(id, 384); await flipTexturas.bitmap(id, 512);
      const src = document.createElement('canvas'); src.width = 480; src.height = 360; const sx = src.getContext('2d'); sx.fillStyle = '#808080'; sx.fillRect(0, 0, 480, 360);
      const out = {};
      for (const modo of ['relieve', 'tinta', 'fondo']) {
        const dst = document.createElement('canvas'); dst.width = 480; dst.height = 360;
        for (let k = 0; k < 20; k++) { FLIP_STEP_ENGINES.textura.renderStep(src, dst.getContext('2d'), { id, modo, escala: 'media', fuerza: 100 }); await new Promise(r => setTimeout(r, 30)); }
        out[modo] = +TK.std(dst).toFixed(2);
      }
      return out;
    }, nueva.c.id);
    assert.ok(capa.relieve > 4 && capa.tinta > 4 && capa.fondo > 4, 'la capa TEXTURA pinta la textura en sus tres modos: ' + JSON.stringify(capa));
    step('EDITAR la lleva a ESTUDIO como su foto, y también va como capa', { fondo: fondo.fuente.type, lienzo: fondo.lienzo, capa: estudio.fila, desviacion: capa });
    await page.evaluate(() => { for (let i = editSteps.length - 1; i >= 0; i--) if (editSteps[i].engine === 'textura') editSteps.splice(i, 1); if (window._editPonFuente && editSource.type !== 'cam') window._editPonFuente({ type: 'cam' }); if (window._editRefresh) window._editRefresh(); });
    await page.locator('#shellModule').click();
    await page.locator('#shellLauncher [data-module="cam"]').click();
    await page.waitForFunction(() => activeTab === 'cam' && vid.videoWidth > 0, null, { timeout: 10000 });
    // CONTINUA (TEXTURA): la superficie ya repetida, y al escanear entra como tesela continua sin caer al carrete
    await page.evaluate(() => { camVariant = 'CONTINUA'; _applyCamState(); });
    await page.waitForTimeout(900);
    const continua = await page.evaluate(() => ({ v: camVariant, std: TK.std(display), st: flipEscaner.state().frame }));
    assert.ok(continua.v === 'CONTINUA' && continua.std > 4, 'CONTINUA pinta la superficie repetida: ' + JSON.stringify(continua));
    if (shots) await page.screenshot({ path: path.join(shots, 'app-continua' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    const cTex0 = await page.evaluate(async () => ({ c: (await flipCarrete.stats()).count, n: (await flipTexturas.list()).length }));
    await page.evaluate(() => { window.__texAltas = 0; });
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__texAltas === 1 && !flipEscaner.escaneando(), null, { timeout: 15000 });
    await page.waitForTimeout(350);
    const cTex1 = await page.evaluate(async () => { const all = await flipTexturas.list(); return { c: (await flipCarrete.stats()).count, n: all.length, top: { id: all[0].id, continua: all[0].continua } }; });
    assert.ok(cTex1.c === cTex0.c && cTex1.n === cTex0.n + 1 && cTex1.top.continua === true, 'en TEXTURA guarda tesela continua y NO cae al carrete: ' + JSON.stringify({ cTex0, cTex1 }));
    await page.evaluate(() => { camVariant = 'PLANA'; _applyCamState(); });
    await page.waitForTimeout(600);

    // ── 3b · Llena: no se pierde ninguna ──
    // Con el tope bajado a las que hay, escanear no guarda la textura y no sale ninguna; la ficha dice
    // LLENA y se abre la galería, donde borrar una deja sitio. Lo mismo si el aparato se queda sin sitio
    // antes del tope.
    await page.evaluate(() => { window.__texLlena = 0; addEventListener('flip-texturas', e => { if (e.detail.tipo === 'llena') window.__texLlena++; }); });
    const idsAntes = await page.evaluate(async () => { const l = await flipTexturas.list(); flipTexturas._tope(l.length); return l.map(c => c.id); });
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__texLlena >= 1 && !flipEscaner.escaneando(), null, { timeout: 15000 });
    await page.waitForTimeout(300);
    await sinBandeja(page);
    const llena = await page.evaluate(async () => {
      const key = [...document.querySelectorAll('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]')].find(k => k.offsetParent);
      let codigo = null;
      try { await flipTexturas.add({ blob: new Blob([new Uint8Array(64)], { type: 'image/png' }), continua: true, rasgos: null }); } catch (error) { codigo = error.code; }
      return { ids: (await flipTexturas.list()).map(c => c.id), ficha: key.textContent, clase: key.classList.contains('is-llena'), estado: await flipTexturas.estado(), codigo, emergentes: document.querySelectorAll('.flip-toast-container > *').length };
    });
    assert.deepEqual(llena.ids, idsAntes, 'llena: no desaparece ninguna y la nueva no entra');
    assert.ok(/LLENA/.test(llena.ficha) && llena.clase && llena.estado.llena, 'la ficha enseña que está llena: ' + JSON.stringify({ ficha: llena.ficha, clase: llena.clase, estado: llena.estado }));
    assert.equal(llena.codigo, 'llena', 'add() rechaza con code «llena»');
    const abierta = await page.evaluate(() => !document.getElementById('texGaleria').hidden);
    assert.ok(abierta, 'y se abre la galería, donde se borra');
    if (shots) await page.screenshot({ path: path.join(shots, 'app-llena' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    await page.keyboard.press('Escape');
    // sin sitio en el aparato antes del tope: igual, no se borra nada
    const cuota = await page.evaluate(async () => {
      flipTexturas._tope();
      const real = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function () { throw new DOMException('sin sitio', 'QuotaExceededError'); };
      let codigo = null;
      try { await flipTexturas.add({ blob: new Blob([new Uint8Array(64)], { type: 'image/png' }), continua: true, rasgos: null }); } catch (error) { codigo = error.code; }
      IDBObjectStore.prototype.add = real;
      await new Promise(r => setTimeout(r, 100));
      const key = [...document.querySelectorAll('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]')].find(k => k.offsetParent);
      return { codigo, ids: (await flipTexturas.list()).map(c => c.id), llena: (await flipTexturas.estado()).llena, ficha: key.textContent };
    });
    assert.ok(cuota.codigo === 'llena' && cuota.llena && /LLENA/.test(cuota.ficha), 'sin sitio en el aparato: llena igual: ' + JSON.stringify(cuota));
    assert.deepEqual(cuota.ids, idsAntes, 'sin sitio en el aparato: no desaparece ninguna');
    // la ficha abre la galería; borrar una ahí deja guardar otra vez
    await sinBandeja(page);
    await page.locator('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]').first().click();
    await page.waitForFunction(() => { const s = document.getElementById('texGaleria'); return s && !s.hidden; }, null, { timeout: 5000 });
    const cabeza = await page.evaluate(() => document.querySelector('#texGaleria .tex-cuenta').textContent);
    await page.locator('#texGaleria [data-tex="borrar"]').click();
    await page.locator('#texGaleria [data-tex="borrar"]').click();
    await page.waitForFunction(n => document.querySelectorAll('#texGaleria .clon-carta').length === n - 1, idsAntes.length, { timeout: 5000 });
    await page.locator('#texGaleria [data-tex="cerrar"]').click();
    await sinBandeja(page);
    const libre = await page.evaluate(async () => { const key = [...document.querySelectorAll('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]')].find(k => k.offsetParent); return { ficha: key.textContent, clase: key.classList.contains('is-llena'), llena: (await flipTexturas.estado()).llena }; });
    assert.ok(/LLENA/.test(cabeza) && !libre.clase && !libre.llena && /TEXTURAS/.test(libre.ficha), 'la galería dice que está llena y, al borrar una, la ficha vuelve: ' + JSON.stringify({ cabeza, libre }));
    step('llena: no se borra ninguna, la ficha lo enseña y la galería deja borrar', { ficha: llena.ficha, cuota: cuota.codigo, cabeza, despues: libre.ficha, emergentes: llena.emergentes });

    // ── 3c · La gravedad (v137): endereza AL ESCANEAR, no en el visor ──
    // Un muro que llena el cuadro, visto inclinado, con la gravedad de esa pose simulada: el visor sigue siendo
    // la cámara tal cual (sus cuadros, iguales con y sin sensor) y sin ficha; lo que se guarda sí sale de frente
    // (MESA: su zona ya no es el rectángulo de lo visible). Sin sensor, lo visible entero, tal cual.
    const MURO = { tex: 'ladrillo', cabeceo: 20, guinada: 16, giro: 8, tam: 7, aspecto: 1, z: 2.2, repite: 10 };
    await page.evaluate(o => { Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: o }); flipEscaner.sensor.simula(null); }, MURO);
    await page.waitForTimeout(1200);
    const pixVisor = () => page.evaluate(() => { const c = document.createElement('canvas'); c.width = 160; c.height = 120; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(display, 0, 0, 160, 120); return Array.from(x.getImageData(0, 0, 160, 120).data); });
    // (la luz pareja del visor se acerca sin brincos a la de la escena nueva: se espera a que el visor quede quieto)
    const difDe = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };
    const quieto = async () => { let a = await pixVisor(); for (let k = 0; k < 24; k++) { await page.waitForTimeout(250); const b = await pixVisor(), d = difDe(a, b); a = b; if (d <= 1) return a; } return a; };
    const visSin = await quieto();
    await page.evaluate(o => flipEscaner.sensor.simula(texEscenas.gravedad(o, 'mesa')), MURO);
    await page.waitForFunction(() => flipEscaner.state().modo === 'mesa', null, { timeout: 10000 });
    await page.waitForTimeout(700);
    const visCon = await pixVisor(), difVisor = difDe(visSin, visCon);
    if (shots) await page.screenshot({ path: path.join(shots, 'app-gravedad-visor' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 72 });
    const esRect = q => [0, 0, 1, 0, 1, 1, 0, 1].every((v, i) => Math.abs(q[i] - v) < 0.005);
    await page.evaluate(() => { window.__texAltas = 0; });
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__texAltas >= 1 && !flipEscaner.escaneando(), null, { timeout: 15000 });
    const conG = await page.evaluate(() => ({ guardo: flipEscaner.state().lastSave, ficha: document.querySelectorAll('.esc-ficha').length }));
    await page.evaluate(() => flipEscaner.sensor.simula(null));
    await page.waitForFunction(() => flipEscaner.state().modo === 'libre', null, { timeout: 5000 });
    await page.waitForTimeout(300);
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__texAltas >= 2 && !flipEscaner.escaneando(), null, { timeout: 15000 });
    const sinG = await page.evaluate(() => ({ guardo: flipEscaner.state().lastSave, visor: +(display.width / display.height).toFixed(4) }));
    assert.ok(difVisor <= 1 && conG.ficha === 0, 'la gravedad no mueve el visor (los cuadros con y sin sensor, iguales) y no hay ficha: ' + JSON.stringify({ difVisor, ficha: conG.ficha }));
    assert.ok(conG.guardo.modo === 'mesa' && !esRect(conG.guardo.vista), 'al escanear, la gravedad endereza (MESA: la zona de frente dentro de lo visible): ' + JSON.stringify(conG.guardo));
    assert.ok(sinG.guardo.modo === 'libre' && esRect(sinG.guardo.vista) && Math.abs(sinG.guardo.aspect / sinG.visor - 1) < 0.01, 'sin sensor, lo visible tal cual: ' + JSON.stringify(sinG));
    step('la gravedad endereza al escanear, no en el visor', { difVisor, conSensor: { modo: conG.guardo.modo, aspecto: conG.guardo.aspect, vista: conG.guardo.vista }, sinSensor: { modo: sinG.guardo.modo, aspecto: sinG.guardo.aspect } });
    // un escritorio con cosas en el visor: la luz pareja se apaga sola (k → 0)
    await page.evaluate(() => Object.assign(window.__flipSceneCamera, { scene: 'escritorio', freeze: 0, options: {} }));
    await page.waitForFunction(() => flipEscaner.state().k != null && flipEscaner.state().k < 0.15, null, { timeout: 8000 });
    const kDesk = await page.evaluate(() => flipEscaner.state().k);
    if (shots) await page.screenshot({ path: path.join(shots, 'app-escritorio' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    step('el visor no empareja lo que no es textura', { k: kDesk });

    // ── 3d · El barrido en la app (v136): mantener pulsado el disparador, pasar sobre la superficie, soltar ──
    await page.evaluate(() => { window.__barridoT0 = 0; Object.assign(window.__flipSceneCamera, { scene: 'barrido', freeze: null, options: { desde: [900, 1000], hasta: [1500, 1150], seg: 3 } }); flipEscaner.sensor.simula([0, 0, 1]); window.__texAltas = 0; });
    await page.waitForTimeout(700);
    const descargas = [], onDl = d => descargas.push(d.suggestedFilename());
    page.on('download', onDl);
    const disp = await page.locator('#deckShutter').boundingBox();
    await page.mouse.move(disp.x + disp.width / 2, disp.y + disp.height / 2);
    await page.mouse.down();
    await page.waitForFunction(() => flipEscaner.barrido.estado().on, null, { timeout: 4000 });
    await page.evaluate(() => { window.__barridoT0 = performance.now(); });
    await page.waitForTimeout(3400);
    const durante = await page.evaluate(() => ({ st: flipEscaner.barrido.estado(), ficha: ([...document.querySelectorAll('.esc-ficha')].filter(b => b.offsetParent).map(b => b.textContent)[0]) || '' }));
    if (shots) await page.screenshot({ path: path.join(shots, 'app-barrido' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    await page.mouse.up();
    await page.waitForFunction(() => window.__texAltas >= 1, null, { timeout: 25000 });
    await page.waitForTimeout(1500);
    page.off('download', onDl);
    const barApp = await page.evaluate(async () => { const st = flipEscaner.barrido.estado(), c = (await flipTexturas.list())[0]; return { ultimo: st.ultimo, textura: { id: c.id, w: c.w, h: c.h, nombre: c.nombre }, ficha: ([...document.querySelectorAll('.esc-ficha')].filter(b => b.offsetParent).map(b => b.textContent)[0]) || '' }; });
    await page.evaluate(() => { flipEscaner.sensor.simula(null); window.__barridoT0 = 0; });
    assert.ok(durante.st.on && durante.st.claves >= 3 && durante.ficha === '', 'mantener pulsado barre (sin ficha que cambie: la guía es lo que se juntó, en el visor): ' + JSON.stringify(durante));
    assert.ok(barApp.ultimo && barApp.ultimo.claves >= 3 && barApp.ultimo.id === barApp.textura.id && barApp.ultimo.w > 405 * 1.4, 'al soltar, la página del barrido (más grande que un cuadro) entra a la biblioteca: ' + JSON.stringify(barApp));
    assert.ok(descargas.length === 1 && /^flip_escaner_.*\.jpg$/.test(descargas[0]), 'en PÁGINA el barrido guarda la página completa al carrete (una sola foto): ' + JSON.stringify(descargas));
    step('el barrido en la app', { durante: durante.st, ficha: durante.ficha, ultimo: barApp.ultimo, textura: barApp.textura });
    // (el aviso «ResizeObserver loop…» del motor de Safari es ruido de los observadores de la banda, como en tests/gestos.cjs)
    const errs = errors.filter(e => !/ResizeObserver loop/.test(e));
    assert.deepEqual(errs, [], 'sin errores de página: ' + errs.join(' | '));
    await context.close();

    // ── 4 · CLON ──
    // Una referencia «impresa en tela»: un cartel suave multiplicado por la textura; otra, el mismo
    // cartel sin textura; y una trama de semitono (que se parece a un tejido y no lo es).
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const app = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await app.page.addScriptTag({ path: ESC });
    await app.page.addScriptTag({ path: REFS });
    await app.page.evaluate(KIT);
    await app.page.evaluate(() => {
      localStorage.removeItem('flip.clon');
      window.poster = (tex, k, scale) => {
        const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 800, 600); g.addColorStop(0, '#1d3557'); g.addColorStop(0.5, '#e63946'); g.addColorStop(1, '#f1faee'); x.fillStyle = g; x.fillRect(0, 0, 800, 600);
        x.fillStyle = '#f4a261'; x.beginPath(); x.arc(400, 300, 160, 0, 7); x.fill();
        if (tex) { const T = texEscenas.textura(tex, 512), p = x.createPattern(T, 'repeat'); x.save(); x.globalCompositeOperation = 'multiply'; x.globalAlpha = k; x.scale(scale, scale); x.fillStyle = p; x.fillRect(0, 0, 800 / scale, 600 / scale); x.restore(); }
        return c;
      };
      // pinta un look sobre la escena de prueba y devuelve sus puntos
      window.pinta = (look, n) => { const src = document.createElement('canvas'); src.width = 480; src.height = 360; FlipScenes.draw(src.getContext('2d'), 480, 360, 'roomLit', 0, {}); const out = document.createElement('canvas'); out.width = 480; out.height = 360; flipClon._render(look, src, out); return out; };
      window.puntos = c => Array.from(c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data);
    });
    const clonVacia = await app.page.evaluate(async () => {
      const ref = poster('tela', 0.6, 0.5), pura = flipClon.learn(ref);
      const look = await flipClon.adopt(ref);
      await new Promise(r => setTimeout(r, 600));
      const guardado = flipClon.looks().find(l => l.id === look.id);
      const a = puntos(pinta(guardado)), b = puntos(pinta(pura));
      let diff = 0; for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
      const strip = l => { const o = { ...l }; for (const k of ['id', 'at', 'name', 'named', 'thumb', 'fav', 'ms']) delete o[k]; return JSON.stringify(o); };
      return { textura: guardado.textura || null, igualJson: strip(guardado) === strip(JSON.parse(JSON.stringify(pura))), diff, rasgos: !!flipClon.textura.rasgos(look.id) };
    });
    assert.ok(!clonVacia.textura && clonVacia.igualJson && clonVacia.diff === 0, 'CLON sin biblioteca sale idéntico (mismo look y los mismos puntos): ' + JSON.stringify(clonVacia));
    step('CLON sin biblioteca: idéntico', clonVacia);
    const clon = await app.page.evaluate(async ([A]) => {
      const ids = {};
      for (const tex of ['tela', 'grano', 'veta']) {
        const v = texEscenas.vista(1280, 960, { tex, ...A }), r = flipEscaner.escanear(v.canvas, { quad: v.quad });
        ids[tex] = await flipTexturas.add({ blob: await flipTexturas.encode(r.tesela), continua: true, rasgos: r.rasgos });
      }
      const out = { ids };
      // la referencia impresa en tela
      const ref = poster('tela', 0.6, 0.5), pura = flipClon.learn(ref);
      const look = await flipClon.adopt(ref);
      for (let k = 0; k < 40 && !(flipClon.looks().find(l => l.id === look.id) || {}).textura; k++) await new Promise(r => setTimeout(r, 100));
      const conTex = flipClon.looks().find(l => l.id === look.id);
      out.textura = conTex.textura || null;
      out.granoCero = conTex.grain.amount === 0 && conTex.screen.type === 'none';
      out.tramaVista = pura.screen.type;
      flipClon.use(look.id);
      await new Promise(r => setTimeout(r, 400));
      out.ficha = [...document.querySelectorAll('[data-clon="textura"]')].filter(b => !b.hidden).map(b => b.textContent);
      pinta(conTex); await new Promise(r => setTimeout(r, 500));           // (el relieve se prepara la primera vez)
      const c1 = pinta(conTex), c0 = pinta(pura), a = puntos(c1), b = puntos(c0);
      let sum = 0; for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i] - b[i]);
      out.cambio = +(sum / (a.length / 4)).toFixed(2);
      // la hoja: la referencia, el look sin la textura y con ella
      out.antesDespues = (() => { const sh = document.createElement('canvas'); sh.width = 1500; sh.height = 360; const x = sh.getContext('2d'); x.fillStyle = '#16171a'; x.fillRect(0, 0, 1500, 360); x.drawImage(ref, 0, 0, 480, 360); x.drawImage(c0, 500, 0); x.drawImage(c1, 1000, 0); return sh.toDataURL('image/jpeg', 0.85); })();
      // la ficha la quita (y vuelve el grano de antes)
      const ficha = [...document.querySelectorAll('[data-clon="textura"]')].find(b => !b.hidden && b.offsetParent);
      if (ficha) ficha.click(); else flipClon.textura.quita(look.id);
      await new Promise(r => setTimeout(r, 200));
      const quitada = flipClon.looks().find(l => l.id === look.id), q = puntos(pinta(quitada));
      let back = 0; for (let i = 0; i < q.length; i++) back = Math.max(back, Math.abs(q[i] - b[i]));
      out.quitada = { textura: quitada.textura || null, grano: quitada.grain.amount, trama: quitada.screen.type, ficha: [...document.querySelectorAll('[data-clon="textura"]')].filter(b => !b.hidden).length, igualQueSin: back === 0 };
      out.tocoFicha = !!ficha;
      // otras referencias: el mismo cartel sin textura, impreso en cemento y una trama de semitono
      const liso = await flipClon.adopt(poster(null)), cemento = await flipClon.adopt(poster('grano', 0.7, 0.6)), trama = await flipClon.adopt(clonRefs.dots());
      await new Promise(r => setTimeout(r, 900));
      const get = l => flipClon.looks().find(x => x.id === l.id);
      out.liso = get(liso).textura || null;
      out.cemento = get(cemento).textura ? get(cemento).textura.id : null;
      out.trama = get(trama).textura || null;
      return out;
    }, [VISTA_A]);
    assert.ok(clon.textura && clon.textura.id === clon.ids.tela && clon.granoCero, 'CLON reconoce la tela de la referencia y la usa en vez de su grano (y de la trama que creyó ver: ' + clon.tramaVista + '): ' + JSON.stringify(clon.textura));
    assert.ok(clon.ficha.length >= 1 && clon.ficha.every(t => t.includes(clon.textura.nombre)), 'y lo enseña en una ficha con su nombre: ' + JSON.stringify(clon.ficha));
    assert.ok(clon.cambio > 1.5, 'la textura se ve en la imagen (cambio medio ' + clon.cambio + ' niveles)');
    assert.ok(!clon.quitada.textura && clon.quitada.grano === clon.textura.grano && clon.quitada.trama === clon.tramaVista && clon.quitada.ficha === 0 && clon.quitada.igualQueSin, 'la ficha la quita y el look vuelve a ser el de antes, punto por punto: ' + JSON.stringify({ quitada: clon.quitada, textura: clon.textura, trama: clon.tramaVista }));
    assert.equal(clon.liso, null, 'un cartel sin textura no se la inventa');
    assert.equal(clon.cemento, clon.ids.grano, 'un cartel impreso en cemento encuentra el cemento');
    assert.equal(clon.trama, null, 'una trama de semitono no es una tela');
    if (shots) saveDataUrl(path.join(shots, 'clon-sin-con-textura' + tag + '.jpg'), clon.antesDespues);
    step('CLON usa la textura parecida, la enseña y la quita', { textura: { nombre: clon.textura.nombre, lado: clon.textura.lado, fuerza: clon.textura.fuerza, distancia: clon.textura.distancia }, cambio: clon.cambio, fichaTocada: clon.tocoFicha });
    const errsClon = app.errors.filter(e => !/ResizeObserver loop/.test(e));
    assert.deepEqual(errsClon, [], 'sin errores de página (CLON): ' + errsClon.join(' | '));
    await app.context.close();

    console.log('\nTEXTURAS: todo en orden');
  } finally { await browser.close(); }
})().catch(error => { console.error('\n✗ ' + (error && error.stack || error)); process.exit(1); });
