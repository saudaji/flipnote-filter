'use strict';

// STAMP — sello postal calcográfico. Tres capas con origen distinto:
//   grabado    líneas talladas a buril: paralelas, onduladas a mano, que engordan con la
//              sombra, se cruzan en los oscuros y se rompen en rayas cortas en las luces
//   impresión  la tinta rellena el surco: bordes más o menos blandos, velo de plancha,
//              masas llenas cuando hay mucha carga
//   papel      fibra, tono y grano fijos al soporte; el blanco se reserva sin tinta
// La trama es una pantalla de líneas calculada una vez por tamaño: no se mueve con la
// escena y se define en proporción al cuadro, así que una foto en alta conserva la
// misma escala que el visor.
//   ENGR   la plancha: línea fina y limpia, cruzado en sombras, contorno marcado
//   INK    estampa cargada: línea gruesa y rugosa, masas de tinta, velo de plancha
//   ISSUE  el sello emitido: trama fina de ondas paralelas, papel con más tono y dentado
const STAMP_PALETTES = {
  POSTAL: { paper:[234,226,204], fiber:[214,201,176], ink:[58,116,74], deep:[26,63,37], accent:[145,164,111], second:[176,56,40] },
  COBALT: { paper:[238,232,221], fiber:[219,206,190], ink:[56,93,154], deep:[24,44,92], accent:[145,171,212], second:[192,126,26] },
  SEPIA:  { paper:[229,216,194], fiber:[207,190,163], ink:[91,66,45], deep:[44,28,19], accent:[151,118,84], second:[132,38,30] },
  OXIDE:  { paper:[238,221,194], fiber:[215,196,169], ink:[154,83,35], deep:[92,44,18], accent:[214,154,86], second:[38,76,96] },
  NOIR:   { paper:[239,233,223], fiber:[217,208,197], ink:[50,49,45], deep:[16,16,14], accent:[131,126,118], second:[166,30,34] },
};
// v136 (estampillas): las teclas del sello eligen un juego de franjas (estampilla.js); con el grabado
// clásico (STAMP_BURIL_CLASICO), cada juego usa una de las paletas de siempre.
Object.assign(STAMP_PALETTES, { ARCOIRIS: STAMP_PALETTES.POSTAL, ATARDECER: STAMP_PALETTES.OXIDE, MAR: STAMP_PALETTES.COBALT, NEON: STAMP_PALETTES.NOIR, OTONO: STAMP_PALETTES.SEPIA });
// El grabado a buril de antes (con su marco grabado, su tinta y su emisión). Desde v136 las tres
// variantes de sello son estampillas del género de las etiquetas de cinta (estampilla.js); con esto en
// true vuelve el grabado.
const STAMP_BURIL_CLASICO = false;
let _stampClasico = STAMP_BURIL_CLASICO;   // (solo pruebas: flipStamp.clasico(true))
// lines: líneas principales por alto de imagen · angle/cross/third: dirección de cada pantalla (rad)
// crossAt/thirdAt: sombra a partir de la cual aparece cada cruzado · c1: grosor máximo de la línea
// solid: sombra que se llena de tinta · wobble/wave: pulso de la mano y ondas paralelas
// rough: rotura de la línea fina · soft: nitidez del borde · plate: velo de plancha · contour: perfilado
const STAMP_VARIANTS = {
  ENGR:  { lines:104, angle:-0.26, cross:0.98, third:-1.15, crossAt:0.44, thirdAt:0.72, c1:0.74, solid:2, wobble:0.28, wave:0, rough:30, soft:1, plate:0, contour:1 },
  INK:   { lines:62, angle:0.14, cross:-0.9, third:0, crossAt:0.58, thirdAt:2, c1:0.86, solid:0.8, wobble:0.5, wave:0, rough:54, soft:0.55, plate:12, contour:1.5 },
  ISSUE: { lines:128, angle:0, cross:1.5708, third:0.78, crossAt:0.5, thirdAt:0.8, c1:0.62, solid:2, wobble:0.1, wave:0.42, rough:22, soft:0.9, plate:5, contour:0.6 },
};
const STAMP_GRID_W = 256;
const STAMP_WORK_SCALE = 0.75;
// Márgenes de la ventana de imagen en unidades de sello (u = lado corto / 100): cada diseño
// reserva arriba y abajo el sitio de su rótulo y su valor.
const STAMP_LAYOUT = {
  ENGR:  { l: 9.2, r: 9.2, t: 14.2, b: 13.2 },
  INK:   { l: 8.6, r: 8.6, t: 15.0, b: 12.8 },
  ISSUE: { l: 7.2, r: 7.2, t: 13.8, b: 12.6 },
};

function _getStampCaptureSampleDims() {
  return { sampleW: DSI_W, sampleH: DSI_H };
}
function _getStampPalette() {
  return STAMP_PALETTES[stampPaletteMode] || STAMP_PALETTES.POSTAL;
}
function _stampHash(x, y, seed) {
  let n = Math.imul(x + 11 ^ seed, 0x2c1b3c6d) ^ Math.imul(y + 23 ^ (seed >>> 5), 0x297a2d39);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
// Ruido suave por interpolación bilineal de una retícula de valores.
function _stampSmooth(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = _stampHash(xi, yi, seed), b = _stampHash(xi + 1, yi, seed);
  const c = _stampHash(xi, yi + 1, seed), d = _stampHash(xi + 1, yi + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

const _stampScreenCache = new Map();
// Tres pantallas de líneas: 0 en el eje de cada línea, 255 a media separación.
function _stampScreens(key, variant, workW, workH, imageH, engrave, seed) {
  const id = [key, workW, workH, imageH, engrave, seed].join(':');
  let screens = _stampScreenCache.get(id);
  if (screens) return screens;
  if (_stampScreenCache.size > 6) _stampScreenCache.clear();
  const pitch = imageH / (variant.lines * (0.72 + engrave * 0.56));
  const make = (angle, spacing, salt, rough) => {
    const out = new Uint8Array(workW * workH);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let y = 0, p = 0; y < workH; y++) {
      for (let x = 0; x < workW; x++, p++) {
        const along = (x * cos + y * sin) / spacing, across = (-x * sin + y * cos) / spacing;
        // Pulso de la mano: cada línea se desvía despacio; en ISSUE todas ondulan a la vez.
        let q = across + (_stampSmooth(along / 9, across / 5, seed + salt) - 0.5) * variant.wobble * 2;
        if (variant.wave) q += Math.sin(along / 3.4) * variant.wave * 0.5;
        const frac = q - Math.floor(q);
        let s = Math.abs(2 * frac - 1) * 255;
        // La línea fina se rompe en rayas cortas: el buril no deja un trazo continuo en las luces.
        s += (_stampSmooth(along * 1.7, Math.floor(q) * 3.1, seed + salt + 7) - 0.35) * rough;
        out[p] = s < 0 ? 0 : s > 255 ? 255 : s;
      }
    }
    return out;
  };
  screens = {
    pitch,
    s1: make(variant.angle, pitch, 1, variant.rough),
    s2: make(variant.cross, pitch * 1.12, 2, variant.rough * 0.6),
    s3: make(variant.third, pitch * 1.05, 3, variant.rough * 0.5),
  };
  _stampScreenCache.set(id, screens);
  return screens;
}

const _stampPaperCache = new Map();
// Cuánto marcan el tono irregular y el grano del papel.
function _stampPaperStrength(amount, variantKey) {
  return (variantKey === 'ISSUE' ? 1.5 : 1) * (0.35 + amount * 1.3);
}
// La hoja con sus fibras cortas, aún sin tono ni grano (las dos rutas parten de este mismo dibujo).
function _stampPaperFibers(palette, workW, workH, amount, variantKey, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = workW; canvas.height = workH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = 'rgb(' + palette.paper.join(',') + ')';
  ctx.fillRect(0, 0, workW, workH);
  const strength = _stampPaperStrength(amount, variantKey);
  ctx.strokeStyle = 'rgba(' + palette.fiber.join(',') + ',' + Math.min(0.9, 0.34 * strength).toFixed(3) + ')';
  ctx.lineWidth = Math.max(0.6, workH / 900);
  ctx.lineCap = 'round';
  const fibers = Math.round(260 * (0.4 + amount));
  for (let k = 0; k < fibers; k++) {
    const x = _stampHash(k, 1, seed) * workW, y = _stampHash(k, 2, seed) * workH;
    const angle = _stampHash(k, 3, seed) * Math.PI, length = (0.012 + _stampHash(k, 4, seed) * 0.03) * workH;
    const bend = (_stampHash(k, 5, seed) - 0.5) * length * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(angle) * length * 0.5 - Math.sin(angle) * bend, y + Math.sin(angle) * length * 0.5 + Math.cos(angle) * bend,
      x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  return { canvas, ctx };
}
// Papel fijo al soporte: tono irregular, grano y fibras cortas en coordenadas del cuadro.
function _stampPaper(paletteKey, palette, workW, workH, amount, variantKey, seed) {
  const id = [paletteKey, workW, workH, amount, variantKey, seed].join(':');
  let paper = _stampPaperCache.get(id);
  if (paper) return paper;
  if (_stampPaperCache.size > 6) _stampPaperCache.clear();
  const { canvas, ctx } = _stampPaperFibers(palette, workW, workH, amount, variantKey, seed);
  const strength = _stampPaperStrength(amount, variantKey);
  const image = ctx.getImageData(0, 0, workW, workH);
  canvas.width = 0; canvas.height = 0;
  const data = image.data;
  const tone = 5 * strength, grain = 2.2 * strength;
  for (let y = 0, i = 0; y < workH; y++) {
    for (let x = 0; x < workW; x++, i += 4) {
      const shade = (_stampSmooth(x / workH * 7, y / workH * 7, seed + 91) - 0.5) * tone + (_stampHash(x, y, seed + 17) - 0.5) * grain;
      data[i] += shade; data[i + 1] += shade; data[i + 2] += shade * 1.15;
    }
  }
  paper = new Uint32Array(image.data.buffer.slice(0));
  _stampPaperCache.set(id, paper);
  return paper;
}

// ── El sello como objeto (sellos/etiqueta) ──────────────────────────────────────────────
// Un sello de verdad no es una imagen plana: es un papel viejo con tinta gastada, cortado por un
// dentado y puesto sobre la mesa. Esto lo comparten los sellos de PRINT (aquí abajo) y la ETIQUETA de
// EDIT (etiqueta.js). Todo se dibuja UNA vez por tamaño y ajustes, en unidades del sello (u = lado
// corto del sello / 100) y con su propia semilla: la foto en alta sale como el visor y en video nada
// hierve de un cuadro a otro (el papel y el desgaste van quietos, pegados al sello). Dos capas:
//   «encima» (se compone normal): la mesa oscura con la sombra del sello y el dentado; dentro del
//            papel, lo impreso que pida quien llama, la tinta que saltó (motas, polvillo de las zonas
//            gastadas, rayones, grietas, el pliegue) y el matasellos, con su tinta desigual;
//   «pátina» (se compone multiplicando): el amarilleo, las manchas, los puntos de óxido, el cerco de
//            agua, el canto tostado y sucio, la fibra y el grano del papel.
// Sin filtros de lienzo (Safari): solo caminos, degradados, la sombra del lienzo y composición.
const STAMP_DIENTE = 5.6;                   // paso del dentado, en unidades del sello
// Palo seco grueso del sistema (el de cada aparato: no se baja ninguna letra).
const STAMP_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const FlipSello = (function () {
  const TAU = Math.PI * 2;
  const H = _stampHash, S = _stampSmooth;
  const rgb = (c, a) => a === undefined || a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(0, a).toFixed(3)})`;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const INK_POST = [30, 28, 31];             // tinta del matasellos: negro de oficina, algo azulado
  // Ruido de tres octavas, 0–1, en unidades del sello.
  function fbm(x, y, seed) {
    return S(x, y, seed) * 0.55 + S(x * 2.03 + 17.1, y * 2.03 + 5.3, seed + 7) * 0.3 + S(x * 4.11 + 3.7, y * 4.11 + 11.9, seed + 13) * 0.15;
  }
  function sheet(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }

  // ── El canto: rectángulo con el dentado ────────────────────────────────────────────────
  // El corte pasa por el centro de cada agujero: entre dos agujeros queda la punta del diente (papel
  // rasgado, con la fibra un poco rota hacia dentro) y cada agujero muerde el canto en media luna; en las
  // esquinas, un cuarto. Sin dentado, un corte recto con el filo apenas comido.
  // r: { x, y, w, h } en puntos del cuadro · o: { u, seed, perf, pitch? }
  function outline(r, o) {
    const u = o.u, s = o.seed >>> 0, path = new Path2D();
    const goal = (o.pitch || STAMP_DIENTE) * u;
    const nw = Math.max(3, Math.round(r.w / goal)), nh = Math.max(3, Math.round(r.h / goal));
    const radius = o.perf ? Math.min(r.w / nw, r.h / nh) * 0.31 : 0;
    const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    let atX = 0, atY = 0, started = false, salt = 0;
    const put = (x, y) => { if (!started) { path.moveTo(x, y); started = true; } else path.lineTo(x, y); atX = x; atY = y; };
    const torn = (bx, by, nx, ny, rough) => {
      const ax = atX, ay = atY, steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / (0.3 * u)));
      for (let k = 1; k < steps; k++) {
        const t = k / steps, j = (H(salt++, 3, s) - 0.35) * rough * u;
        put(ax + (bx - ax) * t + nx * j, ay + (by - ay) * t + ny * j);
      }
      put(bx, by);
    };
    for (let e = 0; e < 4; e++) {
      const [px, py] = corners[e], [dx, dy] = dirs[e], nx = -dy, ny = dx;   // (n: hacia dentro del papel)
      const n = e & 1 ? nh : nw, step = (e & 1 ? r.h : r.w) / n;
      if (!o.perf) {
        if (!started) put(px, py);
        const [qx, qy] = corners[(e + 1) & 3];
        torn(qx, qy, nx, ny, 0.14);
        continue;
      }
      if (!started) put(px + dx * radius, py + dy * radius);
      for (let k = 1; k <= n; k++) {
        const hx = px + dx * step * k, hy = py + dy * step * k;
        torn(hx - dx * radius, hy - dy * radius, nx, ny, 0.32);
        if (k < n) {
          const wob = 1 + (H(k, 41 + e, s) - 0.5) * 0.05;
          for (let i = 1; i <= 10; i++) {
            const t = i / 10 * Math.PI, c = Math.cos(t), sn = Math.sin(t);
            put(hx + (-dx * c + nx * sn) * radius * wob, hy + (-dy * c + ny * sn) * radius * wob);
          }
        } else {
          const [ex, ey] = dirs[(e + 1) & 3];
          for (let i = 1; i <= 6; i++) {
            const t = i / 6 * Math.PI / 2, c = Math.cos(t), sn = Math.sin(t);
            put(hx + (-dx * c + ex * sn) * radius, hy + (-dy * c + ey * sn) * radius);
          }
        }
      }
    }
    path.closePath();
    return { path, radius, pitchX: r.w / nw, pitchY: r.h / nh, nw, nh };
  }

  // ── La mesa: el fondo oscuro, la sombra del sello y el recorte ─────────────────────────
  // mesa 'solid': mesa negra opaca; 'clear': solo la sombra (el sello va encima de otra imagen).
  function table(ctx, W, H, shape, o, k) {
    const u = o.u;
    if (o.mesa === 'solid') {
      ctx.fillStyle = rgb(o.surface || [15, 14, 13]);
      ctx.fillRect(0, 0, W, H);
    }
    ctx.save();
    ctx.shadowColor = o.mesa === 'solid' ? 'rgba(0,0,0,.9)' : 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 1.6 * u * k;
    ctx.shadowOffsetX = 0.35 * u * k; ctx.shadowOffsetY = 0.6 * u * k;
    ctx.fillStyle = '#000';
    ctx.fill(shape.path);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill(shape.path);
    ctx.restore();
  }

  // El pliegue: una línea que cruza el sello (casi siempre a lo largo del lado corto).
  function crease(r, o) {
    const s = o.seed >>> 0;
    if (o.wear < 0.22 || H(1, 99, s) > 0.8) return null;
    const along = H(2, 99, s) < 0.72 ? (r.w >= r.h ? 'v' : 'h') : (r.w >= r.h ? 'h' : 'v');
    const at = 0.28 + H(3, 99, s) * 0.44, tilt = (H(4, 99, s) - 0.5) * 0.06;
    if (along === 'v') { const x = r.x + r.w * at; return { x0: x - tilt * r.h / 2, y0: r.y, x1: x + tilt * r.h / 2, y1: r.y + r.h }; }
    const y = r.y + r.h * at;
    return { x0: r.x, y0: y - tilt * r.w / 2, x1: r.x + r.w, y1: y + tilt * r.w / 2 };
  }

  // Las arrugas: curvas largas que cruzan el papel (con el desgaste; el pliegue es otra cosa).
  function wrinkles(r, o) {
    const s = (o.seed ^ 0x6a09e667) >>> 0, u = o.u, n = o.wear < 0.25 ? 0 : Math.round(1 + 4.5 * o.wear), out = [];
    for (let i = 0; i < n; i++) {
      const x = r.x + (0.1 + 0.8 * H(i, 1, s)) * r.w, y = r.y + (0.1 + 0.8 * H(i, 2, s)) * r.h, ang = H(i, 3, s) * Math.PI;
      const len = u * (14 + 34 * H(i, 4, s)), ca = Math.cos(ang), sa = Math.sin(ang), bend = (H(i, 5, s) - 0.5) * len * 0.5;
      out.push([x - ca * len / 2, y - sa * len / 2, x - sa * bend, y + ca * bend, x + ca * len / 2, y + sa * len / 2, 0.5 + 0.5 * H(i, 6, s)]);
    }
    return out;
  }
  // La tinta mordida: mira lo ya impreso (en una rejilla de unos 0,3 u) y le come los cantos y le
  // salpica motas por dentro, en color de papel. Así el desgaste muerde la letra y las franjas, no
  // solo el fondo. (Una lectura chica, una vez por sello.)
  function inkBite(ctx, over, r, o, k) {
    const u = o.u, s = (o.seed ^ 0x3c6ef372) >>> 0, w = clamp01(o.wear);
    if (w <= 0.002) return;
    const step = Math.max(0.3 * u, Math.sqrt(r.w * r.h / 220000));
    const cols = Math.max(4, Math.round(r.w / step)), rows = Math.max(4, Math.round(r.h / step));
    const c = sheet(cols, rows), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true;
    g.drawImage(over, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, cols, rows);
    const d = g.getImageData(0, 0, cols, rows).data;
    c.width = 0; c.height = 0;
    const P = o.paper, ink = new Uint8Array(cols * rows);
    for (let i = 0, p = 0; p < ink.length; i += 4, p++) {
      if (d[i + 3] < 150) continue;
      const dr = d[i] - P[0], dg = d[i + 1] - P[1], db = d[i + 2] - P[2];
      if (dr * dr + dg * dg + db * db > 3600) ink[p] = 1;
    }
    const sx = r.w / cols, sy = r.h / rows;
    const buckets = [new Path2D(), new Path2D(), new Path2D()];
    const pEdge = 0.12 + 0.42 * w, pIn = 0.008 + 0.045 * w;
    for (let y = 1, p = cols + 1; y < rows - 1; y++, p += 2) for (let x = 1; x < cols - 1; x++, p++) {
      if (!ink[p]) continue;
      const edge = !ink[p - 1] || !ink[p + 1] || !ink[p - cols] || !ink[p + cols];
      const h = H(x, y, s);
      let rr = 0;
      if (edge) {
        // (la letra chica y las rayas finas casi no se muerden: solo lo grueso pierde los cantos)
        let thick = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = p + dy * cols + dx; if (q >= 0 && q < ink.length) thick += ink[q]; }
        const thin = thick < 14;
        if (h < pEdge * (thin ? 0.12 : 1)) rr = u * (0.09 + 0.3 * Math.pow(H(x, y, s + 1), 2)) * (thin ? 0.5 : H(x, y, s + 7) < 0.012 * w ? 2.4 : 1);
      }
      else {
        const cluster = fbm(x * sx / u / 7, y * sy / u / 7, s + 5);
        if (h < pIn * (0.4 + 2.2 * Math.max(0, cluster - 0.35))) rr = u * (0.05 + 0.24 * Math.pow(H(x, y, s + 2), 3));
      }
      if (!rr) continue;
      const cx = r.x + (x + 0.5 + (H(x, y, s + 3) - 0.5)) * sx, cy = r.y + (y + 0.5 + (H(x, y, s + 4) - 0.5)) * sy;
      const b = buckets[(H(x, y, s + 6) * 3) | 0];
      b.moveTo(cx + rr, cy); b.arc(cx, cy, rr, 0, TAU);
    }
    ctx.save();
    ctx.fillStyle = rgb(o.paper);
    [0.62, 0.82, 0.97].forEach((a, i) => { ctx.globalAlpha = a; ctx.fill(buckets[i]); });
    ctx.restore();
  }

  // ── La tinta que saltó (encima, en color de papel) ─────────────────────────────────────
  // Donde la tinta ya no está se ve el papel: se pinta papel encima de lo impreso (sobre el papel
  // limpio no se nota). wear 0–1.
  function inkLoss(ctx, r, o) {
    const u = o.u, s = o.seed >>> 0, w = o.wear;
    if (w <= 0.002) return;
    const Wu = r.w / u, Hu = r.h / u, area = Wu * Hu;
    const paper = rgb(o.paper);
    const edgeD = (px, py) => Math.min(px, py, Wu - px, Hu - py);
    ctx.save();
    // 0 · tinta despareja: un velo de papel, ralo y por zonas (la tinta plana nunca queda pareja)
    {
      const cols = 96, rows = Math.max(2, Math.round(cols * Hu / Wu)), c = sheet(cols, rows), g = c.getContext('2d');
      const img = g.createImageData(cols, rows), d = img.data, lim = 0.52 - 0.12 * w;
      for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i += 4) {
        const v = fbm((x + 0.5) / cols * Wu / 6.5, (y + 0.5) / rows * Hu / 6.5, s + 43);
        d[i] = o.paper[0]; d[i + 1] = o.paper[1]; d[i + 2] = o.paper[2];
        d[i + 3] = Math.round(255 * clamp01((v - lim) * 2.4) * (0.07 + 0.3 * w));
      }
      g.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      try { ctx.imageSmoothingQuality = 'high'; } catch (_) {}
      ctx.drawImage(c, r.x, r.y, r.w, r.h);
      c.width = 0; c.height = 0;
    }
    ctx.fillStyle = paper; ctx.strokeStyle = paper; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 1 · motas sueltas, más juntas en racimos y hacia los cantos (cuatro opacidades: cuatro caminos)
    const bucket = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    const n = Math.round(area * (0.04 + 0.42 * w + 1.05 * w * w));
    for (let i = 0; i < n; i++) {
      const px = H(i, 1, s) * Wu, py = H(i, 2, s) * Hu;
      const cluster = fbm(px / 15, py / 15, s + 31), edge = Math.exp(-edgeD(px, py) / 5.5);
      const p = (0.1 + 3.4 * Math.max(0, cluster - 0.46)) * (0.55 + 2.0 * edge);
      if (H(i, 3, s) > p) continue;
      const rr = u * (0.05 + 0.4 * Math.pow(H(i, 4, s), 3));
      const x = r.x + px * u, y = r.y + py * u, b = bucket[Math.min(3, (H(i, 5, s) * 4) | 0)];
      b.moveTo(x + rr, y); b.arc(x, y, rr, 0, TAU);
      if (rr > u * 0.13) {
        const ox = (H(i, 6, s) - 0.5) * rr * 1.5, oy = (H(i, 7, s) - 0.5) * rr * 1.5;
        b.moveTo(x + ox + rr * 0.7, y + oy); b.arc(x + ox, y + oy, rr * 0.7, 0, TAU);
      }
    }
    // 2 · polvillo: donde el rodillo cargó poco, la tinta queda picada de puntitos
    const m = Math.round(area * 2.6 * w);
    const dust = new Path2D(), lim = 0.64 - 0.14 * w;
    for (let i = 0; i < m; i++) {
      const px = H(i, 11, s) * Wu, py = H(i, 12, s) * Hu;
      const worn = fbm(px / 8, py / 8, s + 57) - lim + Math.exp(-edgeD(px, py) / 3) * 0.12;
      if (worn <= 0 || H(i, 13, s) > worn * 7) continue;
      const rr = u * (0.035 + 0.07 * H(i, 14, s)), x = r.x + px * u, y = r.y + py * u;
      dust.moveTo(x + rr, y); dust.arc(x, y, rr, 0, TAU);
    }
    [0.5, 0.66, 0.82, 0.97].forEach((a, k) => { ctx.globalAlpha = a; ctx.fill(bucket[k]); });
    ctx.globalAlpha = 0.6; ctx.fill(dust);
    // 3 · rayones: trazos finos, algunos en grupo
    const scratches = Math.round(area / 1000 * (1 + 16 * w));
    for (let i = 0; i < scratches; i++) {
      const x = r.x + H(i, 21, s) * r.w, y = r.y + H(i, 22, s) * r.h;
      const ang = H(i, 23, s) < 0.5 ? (H(i, 24, s) - 0.5) * 0.7 : H(i, 24, s) * Math.PI;
      const len = u * (1.2 + 9 * Math.pow(H(i, 25, s), 2)), bend = (H(i, 26, s) - 0.5) * len * 0.3;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const copies = H(i, 27, s) < 0.3 ? 1 + ((H(i, 28, s) * 2) | 0) : 0;
      for (let c = 0; c <= copies; c++) {
        const off = c * u * (0.35 + 0.4 * H(i, 29 + c, s)), l = len * (1 - c * 0.25);
        const ox = x - sa * off, oy = y + ca * off;
        ctx.globalAlpha = 0.35 + 0.55 * H(i, 31 + c, s);
        ctx.lineWidth = u * (0.045 + 0.12 * H(i, 33 + c, s));
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.quadraticCurveTo(ox + ca * l / 2 - sa * bend, oy + sa * l / 2 + ca * bend, ox + ca * l, oy + sa * l);
        ctx.stroke();
      }
    }
    // 4 · grietas: la tinta seca se cuartea en una red fina (se ve sobre todo en la tinta llena)
    const cracks = Math.round(area / 1000 * 6 * Math.pow(w, 1.2));
    for (let i = 0; i < cracks; i++) {
      let x = r.x + H(i, 51, s) * r.w, y = r.y + H(i, 52, s) * r.h, ang = H(i, 53, s) * TAU;
      const steps = 6 + ((H(i, 54, s) * 20) | 0);
      ctx.globalAlpha = 0.45 + 0.4 * H(i, 55, s);
      ctx.lineWidth = u * (0.045 + 0.05 * H(i, 56, s));
      ctx.beginPath();
      ctx.moveTo(x, y);
      const branches = [];
      for (let k = 0; k < steps; k++) {
        ang += (H(i * 37 + k, 57, s) - 0.5) * 1.0;
        const st = u * (0.45 + 0.9 * H(i * 37 + k, 58, s));
        x += Math.cos(ang) * st; y += Math.sin(ang) * st;
        ctx.lineTo(x, y);
        if (H(i * 37 + k, 59, s) < 0.09) branches.push([x, y, ang + (H(i * 37 + k, 60, s) < 0.5 ? 1 : -1) * (0.7 + 0.5 * H(i * 37 + k, 61, s))]);
      }
      for (const [bx, by, ba] of branches) {
        let xx = bx, yy = by, a = ba;
        ctx.moveTo(xx, yy);
        for (let k = 0; k < 5; k++) { a += (H(k, 62, (bx * 7 + by) | 0) - 0.5) * 0.9; xx += Math.cos(a) * u * 0.7; yy += Math.sin(a) * u * 0.7; ctx.lineTo(xx, yy); }
      }
      ctx.stroke();
    }
    // 5 · el pliegue: la tinta se quiebra a lo largo del doblez, a tramos
    const c = crease(r, o);
    if (c) {
      const len = Math.hypot(c.x1 - c.x0, c.y1 - c.y0), ux = (c.x1 - c.x0) / len, uy = (c.y1 - c.y0) / len;
      for (let t = 0; t < len; t += 0.4 * u) {
        const v = fbm(t / u / 6, 3.3, s + 77);
        if (v < 0.42) continue;
        ctx.globalAlpha = clamp01((v - 0.42) * 3) * (0.5 + 0.5 * w);
        ctx.lineWidth = u * (0.1 + 0.3 * H((t / u) | 0, 78, s));
        const j = (H((t / u) | 0, 79, s) - 0.5) * 0.25 * u;
        ctx.beginPath();
        ctx.moveTo(c.x0 + ux * t - uy * j, c.y0 + uy * t + ux * j);
        ctx.lineTo(c.x0 + ux * (t + 0.45 * u) - uy * j, c.y0 + uy * (t + 0.45 * u) + ux * j);
        ctx.stroke();
      }
    }
    // 6 · las arrugas: el lomo de cada una coge luz y la tinta se quiebra a lo largo
    ctx.lineCap = 'round';
    for (const [x0, y0, cx, cy, x1, y1, f] of wrinkles(r, o)) {
      ctx.globalAlpha = 0.16 + 0.22 * f * w;
      ctx.strokeStyle = 'rgb(255,251,240)';
      ctx.lineWidth = u * (0.25 + 0.3 * f);
      ctx.beginPath(); ctx.moveTo(x0 - 0.3 * u, y0 - 0.3 * u); ctx.quadraticCurveTo(cx - 0.3 * u, cy - 0.3 * u, x1 - 0.3 * u, y1 - 0.3 * u); ctx.stroke();
      ctx.strokeStyle = paper;
      if (ctx.setLineDash) ctx.setLineDash([u * 0.5, u * 1.1]);
      ctx.globalAlpha = 0.5 * w;
      ctx.lineWidth = u * 0.14;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.stroke();
      if (ctx.setLineDash) ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // ── El matasellos ──────────────────────────────────────────────────────────────────────
  // pm: { kind: 'arcos' | 'ondas' | 'anillo', x, y, size (u), angle, lines? }. Se pinta en una tela
  // chica, se le come la tinta (motas y zonas flojas) y se pone encima.
  function postmark(ctx, o, k) {
    const pm = o.postmark, u = o.u, s = (o.seed ^ 0x5f3759df) >>> 0;
    const R = pm.size * u, span = R * (pm.kind === 'ondas' ? 4.2 : pm.kind === 'anillo' ? 4.6 : 2.4);
    const side = Math.ceil(span * 2 * k), c = sheet(side, side), g = c.getContext('2d');
    g.scale(k, k);
    g.translate(span, span);
    g.rotate(pm.angle || 0);
    g.strokeStyle = g.fillStyle = rgb(INK_POST);
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (pm.kind === 'arcos') {
      // tres arcos concéntricos de trazos cortos, como el rodillo de una máquina de oficina
      g.lineWidth = 0.75 * u;
      if (g.setLineDash) g.setLineDash([1.6 * u, 0.8 * u]);
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(0, 0, R * (1 + i * 0.42), Math.PI * 1.02, Math.PI * 1.5);
        g.stroke();
      }
      if (g.setLineDash) g.setLineDash([]);
    } else {
      // cinco ondas paralelas; con 'anillo', además, el fechador de doble corona a la derecha
      const rows = 5, gap = R * 0.34, len = pm.kind === 'anillo' ? R * 3.2 : R * 3.8;
      const x0 = pm.kind === 'anillo' ? -R * 4.3 : -len / 2;
      g.lineWidth = 0.42 * u;
      g.beginPath();
      for (let row = 0; row < rows; row++) {
        const y = (row - (rows - 1) / 2) * gap;
        for (let x = 0; x <= len; x += R * 0.08) {
          const py = y + Math.sin(x / (R * 0.36)) * R * 0.11;
          if (x === 0) g.moveTo(x0 + x, py); else g.lineTo(x0 + x, py);
        }
      }
      g.stroke();
      if (pm.kind === 'anillo') {
        g.lineWidth = R * 0.055;
        g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
        g.lineWidth = R * 0.03;
        g.beginPath(); g.arc(0, 0, R * 0.64, 0, TAU); g.stroke();
        const lines = pm.lines || [];
        const ring = (text, start, sign, size) => {
          g.font = `700 ${size.toFixed(2)}px ${STAMP_SANS}`;
          g.textAlign = 'center'; g.textBaseline = 'middle';
          const stepA = (size * 0.78) / (R * 0.82);
          let a = start - (sign * stepA * (text.length - 1)) / 2;
          for (const ch of text) {
            g.save(); g.rotate(a); g.translate(0, -sign * R * 0.82); if (sign < 0) g.rotate(Math.PI);
            g.fillText(ch, 0, 0); g.restore();
            a += sign * stepA;
          }
        };
        if (lines[0]) ring(lines[0], 0, 1, R * 0.16);
        if (lines[1]) ring(lines[1], Math.PI, -1, R * 0.14);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (lines[2]) { g.font = `800 ${(R * 0.24).toFixed(2)}px ${STAMP_SANS}`; g.fillText(lines[2], 0, -R * 0.1); }
        if (lines[3]) { g.font = `700 ${(R * 0.17).toFixed(2)}px ${STAMP_SANS}`; g.fillText(lines[3], 0, R * 0.22); }
      }
    }
    // la tinta del matasellos: entra floja por zonas y se le comen motas
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    const U = u * k;
    for (let i = 0; i < 8; i++) {
      const x = H(i, 3, s) * side, y = H(i, 4, s) * side, rr = U * (2 + 4 * H(i, 5, s));
      const grad = g.createRadialGradient(x, y, 0, x, y, rr);
      grad.addColorStop(0, `rgba(0,0,0,${(0.35 + 0.4 * H(i, 6, s)).toFixed(3)})`); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    const holes = new Path2D(), count = Math.round((side / U) * (side / U) * 0.9);
    for (let i = 0; i < count; i++) {
      const x = H(i, 7, s) * side, y = H(i, 8, s) * side, rr = U * (0.04 + 0.16 * Math.pow(H(i, 9, s), 2));
      holes.moveTo(x + rr, y); holes.arc(x, y, rr, 0, TAU);
    }
    g.fillStyle = '#000'; g.fill(holes);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.84;
    ctx.drawImage(c, (pm.x - span) * k, (pm.y - span) * k);
    ctx.restore();
    c.width = 0; c.height = 0;
  }

  // ── La pátina (se compone multiplicando: blanco = no cambia) ───────────────────────────
  // age 0–1: cuánto ha envejecido el papel. Todo en unidades del sello.
  function patina(ctx, r, o, shape, k) {
    const u = o.u, s = (o.seed ^ 0x2545f491) >>> 0, a = clamp01(o.age), w = clamp01(o.wear || 0);
    const Wu = r.w / u, Hu = r.h / u, area = Wu * Hu;
    // 1 · amarilleo parejo
    ctx.fillStyle = rgb(mix([255, 252, 246], [242, 228, 199], a));
    ctx.fillRect(r.x, r.y, r.w, r.h);
    // 2 · manchas de humedad: dos octavas de ruido en una tela chica, ampliada (queda suave)
    const blot = (cols, scale, lo, alpha, color, salt) => {
      const rows = Math.max(2, Math.round(cols * Hu / Wu)), c = sheet(cols, rows), g = c.getContext('2d');
      const img = g.createImageData(cols, rows), d = img.data;
      for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i += 4) {
        const v = fbm((x + 0.5) / cols * Wu / scale, (y + 0.5) / rows * Hu / scale, s + salt);
        d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2];
        d[i + 3] = Math.round(255 * clamp01((v - lo) / (1 - lo) * 1.6) * alpha);
      }
      g.putImageData(img, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      try { ctx.imageSmoothingQuality = 'high'; } catch (_) {}
      ctx.drawImage(c, r.x, r.y, r.w, r.h);
      ctx.restore();
      c.width = 0; c.height = 0;
    };
    blot(18, 30, 0.42, 0.12 + 0.4 * a, [158, 116, 66], 69);          // (manchas grandes de tono)
    blot(40, 16, 0.46, 0.14 + 0.42 * a, [168, 128, 76], 71);
    blot(120, 5.5, 0.52, 0.08 + 0.22 * a, [140, 102, 60], 73);
    blot(64, 8, 0.6, 0.05 + 0.14 * a, [118, 108, 98], 79);          // (mugre gris, de manos)
    // 3 · grano y fibra: una loseta de azar (1 punto ≈ 0,11 u) repetida
    const T = 128, tile = sheet(T, T), tg = tile.getContext('2d'), ti = tg.createImageData(T, T), td = ti.data;
    for (let i = 0, p = 0; p < T * T; p++, i += 4) {
      const v = 255 - Math.round(H(p % T, (p / T) | 0, s + 91) * (20 + 24 * a));
      td[i] = v; td[i + 1] = v - 2; td[i + 2] = v - 5; td[i + 3] = 255;
    }
    tg.putImageData(ti, 0, 0);
    const ts = 14 * u;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let y = r.y; y < r.y + r.h; y += ts) for (let x = r.x; x < r.x + r.w; x += ts) ctx.drawImage(tile, x, y, ts, ts);
    ctx.restore();
    tile.width = 0; tile.height = 0;
    ctx.save();
    ctx.lineCap = 'round';
    const fibers = Math.round(area / 30 * (0.5 + a));
    ctx.lineWidth = Math.max(0.5, 0.06 * u);
    for (let i = 0; i < fibers; i++) {
      const x = r.x + H(i, 101, s) * r.w, y = r.y + H(i, 102, s) * r.h, ang = H(i, 103, s) * Math.PI, len = u * (0.6 + 1.8 * H(i, 104, s));
      ctx.strokeStyle = rgb([150, 122, 88], 0.08 + 0.18 * H(i, 105, s));
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + (H(i, 106, s) - 0.5) * len * 0.4, y + Math.sin(ang) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.restore();
    // 4 · cerco de agua: una mancha grande con el borde más oscuro
    const tides = a < 0.15 ? 0 : 1 + (H(1, 111, s) < 0.45 ? 1 : 0);
    for (let t = 0; t < tides; t++) {
      const cx = r.x + (0.15 + 0.7 * H(t, 112, s)) * r.w, cy = r.y + (0.15 + 0.7 * H(t, 113, s)) * r.h, R = u * (9 + 16 * H(t, 114, s));
      const blob = new Path2D();
      for (let i = 0; i <= 36; i++) {
        const ang = i / 36 * TAU, rr = R * (0.62 + 0.76 * fbm(Math.cos(ang) * 2.4 + t * 9, Math.sin(ang) * 2.4, s + 115));
        if (i === 0) blob.moveTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr); else blob.lineTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
      }
      blob.closePath();
      ctx.fillStyle = rgb([186, 150, 98], 0.03 + 0.08 * a); ctx.fill(blob);
      ctx.lineWidth = 0.5 * u; ctx.strokeStyle = rgb([150, 108, 60], 0.035 + 0.09 * a); ctx.stroke(blob);
      ctx.lineWidth = 0.22 * u; ctx.strokeStyle = rgb([150, 108, 60], 0.02 + 0.06 * a);
      ctx.save(); ctx.translate(cx, cy); ctx.scale(0.86, 0.86); ctx.translate(-cx, -cy); ctx.stroke(blob); ctx.restore();
    }
    // 5 · puntos de óxido, más hacia los cantos
    const fox = Math.round(area / 200 * (0.35 + 2.2 * a));
    for (let i = 0; i < fox; i++) {
      const px = H(i, 121, s) * Wu, py = H(i, 122, s) * Hu, d = Math.min(px, py, Wu - px, Hu - py);
      if (H(i, 123, s) > 0.3 + 0.7 * Math.exp(-d / 7)) continue;
      const x = r.x + px * u, y = r.y + py * u, rr = u * (0.2 + 1.6 * Math.pow(H(i, 124, s), 3));
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      const al = 0.14 + 0.4 * H(i, 125, s);
      g.addColorStop(0, rgb([124, 80, 38], al)); g.addColorStop(0.55, rgb([140, 96, 50], al * 0.55)); g.addColorStop(1, rgb([150, 110, 60], 0));
      ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    // 6 · el canto tostado y sucio: manchones a lo largo del borde y un filo de mugre en el corte
    if (o.edge !== false) {
      const per = 2 * (r.w + r.h), stepE = 1.1 * u;
      for (let t = 0, i = 0; t < per; t += stepE, i++) {
        let x, y;
        if (t < r.w) { x = r.x + t; y = r.y; } else if (t < r.w + r.h) { x = r.x + r.w; y = r.y + t - r.w; }
        else if (t < 2 * r.w + r.h) { x = r.x + r.w - (t - r.w - r.h); y = r.y + r.h; } else { x = r.x; y = r.y + r.h - (t - 2 * r.w - r.h); }
        const v = fbm(t / u / 7, 0.5, s + 131);
        const rr = u * (1.6 + 4.6 * v), al = (0.12 + 0.5 * a) * clamp01((v - 0.18) * 1.6);
        if (al <= 0.004) continue;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
        g.addColorStop(0, rgb([128, 88, 46], al)); g.addColorStop(1, rgb([140, 100, 56], 0));
        ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
      if (shape) {
        ctx.save();
        ctx.lineWidth = 0.7 * u;
        ctx.strokeStyle = rgb([108, 76, 44], 0.3 + 0.35 * a);
        ctx.stroke(shape.path);
        ctx.restore();
      }
    }
    // 6b · grietas finas del papel, con la mugre metida (se ven en el papel limpio)
    const hair = Math.round(area / 1000 * 2.4 * a);
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < hair; i++) {
      let x = r.x + H(i, 151, s) * r.w, y = r.y + H(i, 152, s) * r.h, ang = H(i, 153, s) * TAU;
      ctx.lineWidth = u * (0.05 + 0.05 * H(i, 154, s));
      ctx.strokeStyle = rgb([112, 88, 62], 0.16 + 0.22 * H(i, 155, s));
      ctx.beginPath(); ctx.moveTo(x, y);
      const steps = 5 + ((H(i, 156, s) * 14) | 0);
      for (let k = 0; k < steps; k++) { ang += (H(i * 31 + k, 157, s) - 0.5) * 1.1; const st = u * (0.4 + 0.8 * H(i * 31 + k, 158, s)); x += Math.cos(ang) * st; y += Math.sin(ang) * st; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.restore();
    // 7 · mugre: puntitos oscuros sueltos
    const dirt = new Path2D(), nd = Math.round(area / 22 * (0.15 + a));
    for (let i = 0; i < nd; i++) {
      const x = r.x + H(i, 141, s) * r.w, y = r.y + H(i, 142, s) * r.h, rr = u * (0.03 + 0.11 * Math.pow(H(i, 143, s), 2));
      dirt.moveTo(x + rr, y); dirt.arc(x, y, rr, 0, TAU);
    }
    ctx.fillStyle = rgb([86, 64, 44], 0.42); ctx.fill(dirt);
    // 7b · las arrugas: sombra del lado de abajo
    ctx.save();
    ctx.lineCap = 'round';
    for (const [x0, y0, cx, cy, x1, y1, f] of wrinkles(r, o)) {
      ctx.strokeStyle = rgb([104, 80, 54], 0.14 + 0.2 * f * w);
      ctx.lineWidth = u * (0.22 + 0.25 * f);
      ctx.beginPath(); ctx.moveTo(x0 + 0.2 * u, y0 + 0.2 * u); ctx.quadraticCurveTo(cx + 0.2 * u, cy + 0.2 * u, x1 + 0.2 * u, y1 + 0.2 * u); ctx.stroke();
      ctx.strokeStyle = rgb([150, 122, 86], 0.06 + 0.06 * w);
      ctx.lineWidth = u * 1.8;
      ctx.beginPath(); ctx.moveTo(x0 + 0.9 * u, y0 + 0.9 * u); ctx.quadraticCurveTo(cx + 0.9 * u, cy + 0.9 * u, x1 + 0.9 * u, y1 + 0.9 * u); ctx.stroke();
    }
    ctx.restore();
    // 8 · el pliegue: sombra fina de un lado
    const c = crease(r, o);
    if (c) {
      ctx.save();
      ctx.lineWidth = 0.3 * u; ctx.strokeStyle = rgb([110, 84, 56], 0.22 + 0.25 * w);
      ctx.beginPath(); ctx.moveTo(c.x0 + 0.25 * u, c.y0 + 0.25 * u); ctx.lineTo(c.x1 + 0.25 * u, c.y1 + 0.25 * u); ctx.stroke();
      ctx.lineWidth = 1.6 * u; ctx.strokeStyle = rgb([150, 120, 80], 0.06 + 0.06 * w);
      ctx.beginPath(); ctx.moveTo(c.x0 + 0.8 * u, c.y0 + 0.8 * u); ctx.lineTo(c.x1 + 0.8 * u, c.y1 + 0.8 * u); ctx.stroke();
      ctx.restore();
    }
  }

  // ── Armar las dos capas ────────────────────────────────────────────────────────────────
  // W × H: el cuadro de salida · r: el rectángulo del papel (por el centro de los agujeros) · o:
  //   { seed, u?, wear, age, perf, mesa: 'solid'|'clear'|'none', surface?, paper, edge?,
  //     postmark?: { kind, x, y, size, angle, lines }, print?: ctx => (lo impreso, en puntos del cuadro) }
  // Las telas se hacen a lo sumo de 2048 de lado (una foto más grande las amplía).
  const MAX_SIDE = 2048;
  function build(W, H, r, o) {
    const k = Math.min(1, MAX_SIDE / Math.max(W, H));
    const tw = Math.max(1, Math.round(W * k)), th = Math.max(1, Math.round(H * k));
    const opt = Object.assign({ u: Math.min(r.w, r.h) / 100 }, o);
    const shape = outline(r, { u: opt.u, seed: opt.seed, perf: !!opt.perf, pitch: opt.pitch });
    const over = sheet(tw, th), g = over.getContext('2d');
    g.scale(k, k);
    if (opt.mesa === 'solid' || opt.mesa === 'clear') table(g, W, H, shape, opt, k);
    g.save();
    g.clip(shape.path);
    if (opt.print) { opt.print(g, shape); inkBite(g, over, r, opt, k); }
    inkLoss(g, r, opt);
    g.restore();
    if (opt.postmark) {
      g.save(); g.clip(shape.path);
      postmark(g, opt, k);
      g.restore();
    }
    const pat = sheet(tw, th), p = pat.getContext('2d');
    p.scale(k, k);
    p.save();
    p.clip(shape.path);
    patina(p, r, opt, opt.edge === false ? null : shape, k);
    p.restore();
    return { over, patina: pat, shape, W, H, k, bytes: tw * th * 8 };
  }
  // Componer: la capa de encima, normal; la pátina, multiplicando.
  function compose(ctx, item, W, H) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = 'high'; } catch (_) {}
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(item.over, 0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(item.patina, 0, 0, W, H);
    ctx.restore();
  }
  function drop(item) { if (!item) return; for (const c of [item.over, item.patina]) { c.width = 0; c.height = 0; } }
  // Una caché por quien la usa: pocas entradas (visor, foto, grabación) y lo que lleva unos segundos sin
  // pedirse se suelta (una foto grande no se queda ocupando memoria).
  function cache(limit = 3) {
    const map = new Map();
    return {
      get(key, make) {
        const now = performance.now();
        let item = map.get(key);
        if (!item) {
          while (map.size >= limit) { let old = null; for (const [kk, v] of map) if (!old || v.at < old[1].at) old = [kk, v]; drop(old[1]); map.delete(old[0]); }
          item = make();
          map.set(key, item);
        }
        item.at = now;
        for (const [kk, v] of map) if (v !== item && now - v.at > 5000) { drop(v); map.delete(kk); }
        return item;
      },
      has(key) { return map.has(key); },
      release() { for (const v of map.values()) drop(v); map.clear(); },
      get size() { return map.size; },
    };
  }
  return { outline, build, compose, cache, fbm, rgb, mix, clamp01, sheet, crease, postmark };   // (postmark: v138 · papel.js)
})();

// ── Letra de titulares (sellos/etiqueta) ────────────────────────────────────────────────
// Palo seco negra y apretada, dibujada aquí con rutas (no depende de la letra del aparato: sale igual
// en iPhone, Android y computadora). Cada letra es el eje de sus trazos, que se pintan con un trazo
// muy grueso (0,25 de la altura de mayúscula) de remate plano; lo que sobresale de la línea de base,
// de la altura de mayúscula o de la de minúscula se recorta, así las diagonales acaban en recto. Las
// esquinas agudas se biselan y la tinta se corre un poco (sombra del mismo color): remates blandos,
// como de imprenta. Unidades: altura de mayúscula = 1, línea de base = 0, y hacia arriba.
// Lo que no tiene dibujo (un signo raro) sale con la letra del sistema, engordada con un contorno.
const FlipTitular = (function () {
  const W = 0.25;                 // grosor del trazo
  const XH = 0.74;                // altura de minúscula
  const DS = -0.25;               // descendente
  // Aire de cada lado: se mide en la letra (ver metrics); SPACE es el blanco medio que se busca a cada
  // lado y DEPTH el tope de lo que cuenta un hueco (una «T» o una «c» no se van a comer a la vecina).
  // MINGAP: lo menos que puede quedar entre dos letras en cualquier fila (que el brazo de una «r» o de
  // una «F» no toque a la siguiente).
  let SPACE = 0.075, DEPTH = 0.13, MINGAP = 0.025;
  const REF = 160;
  // [ancho, y de abajo, y de arriba, ruta]. Ruta: M x y · L x y · C x1 y1 x2 y2 x y · E cx cy rx ry
  // (elipse entera) · A cx cy rx ry a0 a1 (arco en grados, sentido contrario al reloj si a1 > a0).
  const G = {
    A: [0.86, 0, 1, 'M .1 -.06 L .43 1.1 L .76 -.06 M .25 .28 L .61 .28'],
    B: [0.76, 0, 1, 'M .125 -.1 L .125 1.1 M .125 .875 L .44 .875 C .7 .875 .7 .52 .44 .52 L .125 .52 M .125 .52 L .47 .52 C .75 .52 .75 .125 .47 .125 L .125 .125'],
    C: [0.8, 0, 1, 'A .43 .5 .305 .375 42 318'],
    D: [0.8, 0, 1, 'M .125 -.1 L .125 1.1 M .125 .875 L .38 .875 C .74 .875 .74 .125 .38 .125 L .125 .125'],
    E: [0.66, 0, 1, 'M .66 .875 L .125 .875 L .125 .125 L .66 .125 M .125 .5 L .6 .5'],
    F: [0.64, 0, 1, 'M .64 .875 L .125 .875 L .125 -.1 M .125 .48 L .58 .48'],
    G: [0.84, 0, 1, 'A .43 .5 .305 .375 40 345 M .46 .42 L .735 .42 L .735 0'],
    H: [0.82, 0, 1, 'M .125 -.1 L .125 1.1 M .695 -.1 L .695 1.1 M .125 .5 L .695 .5'],
    I: [0.25, 0, 1, 'M .125 -.1 L .125 1.1'],
    J: [0.62, 0, 1, 'M .495 1.1 L .495 .36 A .31 .36 .185 .23 0 -180 L .125 .44'],
    K: [0.8, 0, 1, 'M .125 -.1 L .125 1.1 M .78 1.12 L .2 .36 M .36 .56 L .81 -.08'],
    L: [0.62, 0, 1, 'M .125 1.1 L .125 .125 L .62 .125'],
    M: [1.0, 0, 1, 'M .125 -.1 L .14 1.08 L .5 .06 L .86 1.08 L .875 -.1'],
    N: [0.84, 0, 1, 'M .125 -.1 L .125 1.1 L .715 -.1 L .715 1.1'],
    O: [0.88, 0, 1, 'E .44 .5 .315 .375'],
    P: [0.74, 0, 1, 'M .125 -.1 L .125 .875 L .43 .875 C .72 .875 .72 .42 .43 .42 L .125 .42'],
    Q: [0.88, 0, 1, 'E .44 .5 .315 .375 M .5 .3 L .86 -.08'],
    R: [0.78, 0, 1, 'M .125 -.1 L .125 .875 L .43 .875 C .72 .875 .72 .45 .43 .45 L .125 .45 M .36 .45 L .76 -.08'],
    S: [0.76, 0, 1, 'M .67 .75 C .62 .86 .51 .875 .39 .875 C .23 .875 .125 .8 .125 .69 C .125 .56 .25 .52 .39 .49 C .55 .46 .66 .42 .66 .3 C .66 .18 .55 .125 .39 .125 C .24 .125 .13 .18 .09 .29'],
    T: [0.76, 0, 1, 'M 0 .875 L .76 .875 M .38 .875 L .38 -.1'],
    U: [0.82, 0, 1, 'M .125 1.1 L .125 .4 C .125 .04 .695 .04 .695 .4 L .695 1.1'],
    V: [0.84, 0, 1, 'M .05 1.12 L .42 -.08 L .79 1.12'],
    W: [1.16, 0, 1, 'M .05 1.12 L .31 -.06 L .58 .94 L .85 -.06 L 1.11 1.12'],
    X: [0.82, 0, 1, 'M .07 1.1 L .75 -.1 M .75 1.1 L .07 -.1'],
    Y: [0.82, 0, 1, 'M .05 1.12 L .41 .46 L .77 1.12 M .41 .46 L .41 -.1'],
    Z: [0.74, 0, 1, 'M .06 .875 L .65 .875 L .09 .125 L .7 .125'],
    a: [0.7, 0, XH, 'M .14 .55 C .19 .63 .27 .615 .37 .615 C .51 .615 .58 .56 .58 .44 L .58 -.1 M .58 .36 L .35 .34 C .2 .33 .125 .27 .125 .22 C .125 .15 .19 .125 .3 .125 C .45 .125 .58 .19 .58 .3'],
    b: [0.74, 0, 1, 'M .125 1.1 L .125 0 E .37 .37 .245 .245'],
    c: [0.68, 0, XH, 'A .35 .37 .225 .245 48 312'],
    d: [0.74, 0, 1, 'M .615 1.1 L .615 0 E .37 .37 .245 .245'],
    e: [0.7, 0, XH, 'M .13 .39 L .58 .39 C .58 .56 .49 .615 .35 .615 C .2 .615 .125 .52 .125 .37 C .125 .2 .21 .125 .36 .125 C .46 .125 .53 .15 .58 .23'],
    f: [0.5, 0, 1, 'M .25 -.1 L .25 .75 C .25 .855 .32 .875 .42 .875 L .5 .875 M .01 .615 L .48 .615'],
    g: [0.74, DS, XH, 'E .36 .38 .235 .235 M .615 .74 L .615 0 C .615 -.13 .51 -.125 .37 -.125 C .25 -.125 .17 -.12 .13 -.06'],
    h: [0.74, 0, 1, 'M .125 1.1 L .125 -.1 M .125 .42 C .125 .58 .23 .615 .36 .615 C .53 .615 .59 .55 .59 .42 L .59 -.1'],
    i: [0.25, 0, 1, 'M .125 .74 L .125 -.1 M .125 .82 L .125 1.06'],
    j: [0.36, DS, 1, 'M .235 .74 L .235 -.05 C .235 -.15 .19 -.125 .1 -.125 L -.02 -.125 M .235 .82 L .235 1.06'],
    k: [0.72, 0, 1, 'M .125 1.1 L .125 -.1 M .64 .78 L .17 .28 M .33 .44 L .69 -.08'],
    l: [0.25, 0, 1, 'M .125 1.1 L .125 -.1'],
    m: [1.1, 0, XH, 'M .125 .74 L .125 -.1 M .125 .42 C .125 .58 .21 .615 .32 .615 C .47 .615 .55 .55 .55 .42 L .55 -.1 M .55 .42 C .55 .58 .63 .615 .75 .615 C .9 .615 .975 .55 .975 .42 L .975 -.1'],
    n: [0.74, 0, XH, 'M .125 .74 L .125 -.1 M .125 .42 C .125 .58 .23 .615 .36 .615 C .53 .615 .59 .55 .59 .42 L .59 -.1'],
    o: [0.74, 0, XH, 'E .37 .37 .245 .245'],
    p: [0.74, DS, XH, 'M .125 .74 L .125 -.35 E .37 .37 .245 .245'],
    q: [0.74, DS, XH, 'M .615 .74 L .615 -.35 E .37 .37 .245 .245'],
    r: [0.5, 0, XH, 'M .125 .74 L .125 -.1 M .125 .4 C .125 .56 .21 .615 .34 .615 L .48 .615'],
    s: [0.66, 0, XH, 'M .56 .51 C .52 .6 .43 .615 .33 .615 C .2 .615 .125 .56 .125 .48 C .125 .39 .21 .37 .33 .355 C .48 .335 .56 .3 .56 .22 C .56 .14 .47 .125 .34 .125 C .22 .125 .14 .15 .1 .24'],
    t: [0.5, 0, 1, 'M .25 .93 L .25 .25 C .25 .145 .31 .125 .41 .125 L .49 .125 M .01 .615 L .48 .615'],
    u: [0.74, 0, XH, 'M .125 .74 L .125 .32 C .125 .18 .21 .125 .35 .125 C .5 .125 .615 .2 .615 .33 M .615 .74 L .615 -.1'],
    v: [0.7, 0, XH, 'M .04 .8 L .35 -.06 L .66 .8'],
    w: [1.0, 0, XH, 'M .04 .8 L .27 -.05 L .5 .68 L .73 -.05 L .96 .8'],
    x: [0.7, 0, XH, 'M .06 .8 L .64 -.08 M .64 .8 L .06 -.08'],
    y: [0.7, DS, XH, 'M .04 .8 L .36 .02 M .66 .8 L .29 -.15 C .25 -.22 .19 -.25 .08 -.25'],
    z: [0.64, 0, XH, 'M .06 .615 L .55 .615 L .09 .125 L .6 .125'],
    0: [0.74, 0, 1, 'E .37 .5 .245 .375'],
    1: [0.6, 0, 1, 'M .44 -.1 L .44 1.1 M .44 .93 L .1 .72'],
    2: [0.72, 0, 1, 'M .14 .72 C .16 .85 .26 .875 .38 .875 C .53 .875 .62 .8 .62 .67 C .62 .52 .5 .45 .37 .36 L .12 .125 L .69 .125'],
    3: [0.72, 0, 1, 'M .12 .75 C .16 .86 .26 .875 .37 .875 C .53 .875 .62 .8 .62 .69 C .62 .57 .52 .51 .35 .51 M .35 .51 C .55 .51 .665 .44 .665 .31 C .665 .17 .55 .125 .38 .125 C .24 .125 .14 .16 .09 .28'],
    4: [0.74, 0, 1, 'M .53 -.1 L .53 .96 L .09 .3 L .74 .3'],
    5: [0.72, 0, 1, 'M .64 .875 L .22 .875 L .17 .5 C .26 .57 .32 .6 .41 .6 C .57 .6 .665 .49 .665 .34 C .665 .19 .55 .125 .38 .125 C .24 .125 .14 .17 .09 .28'],
    6: [0.74, 0, 1, 'E .375 .325 .25 .2 M .63 .79 C .57 .865 .49 .875 .41 .875 C .21 .875 .125 .66 .125 .42 L .125 .33'],
    7: [0.7, 0, 1, 'M .05 .875 L .67 .875 L .29 -.1'],
    8: [0.74, 0, 1, 'E .37 .7 .21 .175 E .37 .3 .25 .2'],
    9: [0.74, 0, 1, 'E .365 .675 .25 .2 M .11 .21 C .17 .135 .25 .125 .33 .125 C .53 .125 .615 .34 .615 .58 L .615 .67'],
    '-': [0.4, 0, 1, 'M .05 .42 L .35 .42'],
    '.': [0.27, 0, 1, 'M .135 0 L .135 .25'],
    ' ': [0.28, 0, 1, ''],
  };
  // Pares que se juntan más.
  const KERN = { TA: -0.08, AT: -0.08, AV: -0.07, VA: -0.07, AW: -0.05, WA: -0.05, AY: -0.07, YA: -0.07, LT: -0.08, LV: -0.07, LY: -0.07,
    To: -0.1, Ta: -0.1, Te: -0.1, Tr: -0.06, Tu: -0.06, Vo: -0.06, Va: -0.06, Ve: -0.06, Yo: -0.08, Ya: -0.08, Ye: -0.08, Fa: -0.05, Fo: -0.05,
    'T-': -0.11, '-T': -0.11, 'V-': -0.08, '-V': -0.08, 'Y-': -0.08, '-Y': -0.08, '-1': -0.13, '-7': -0.06 };
  const cache = new Map();
  function parse(src) {
    const p = new Path2D(), t = src.trim() ? src.trim().split(/\s+/) : [];
    for (let i = 0; i < t.length;) {
      const c = t[i++], n = () => parseFloat(t[i++]);
      if (c === 'M') p.moveTo(n(), n());
      else if (c === 'L') p.lineTo(n(), n());
      else if (c === 'C') p.bezierCurveTo(n(), n(), n(), n(), n(), n());
      else if (c === 'E') { const cx = n(), cy = n(), rx = n(), ry = n(); p.moveTo(cx + rx, cy); p.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); p.closePath(); }
      else if (c === 'A') { const cx = n(), cy = n(), rx = n(), ry = n(), a0 = n() * Math.PI / 180, a1 = n() * Math.PI / 180; p.moveTo(cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry); p.ellipse(cx, cy, rx, ry, 0, a0, a1, a1 < a0); }
    }
    return p;
  }
  function glyph(ch) {
    let g = cache.get(ch);
    if (g !== undefined) return g;
    const raw = G[ch];
    g = raw ? { w: raw[0], y0: raw[1], y1: raw[2], path: parse(raw[3]) } : null;
    if (g) Object.assign(g, metrics(g, ch));
    cache.set(ch, g);
    return g;
  }
  // Espaciado óptico, medido una vez por letra en la letra ya dibujada: en la franja que manda (la de
  // la minúscula en las minúsculas, la de la mayúscula en lo demás, la propia en el guion y el punto),
  // fila por fila, cuánto blanco queda entre el canto de la tinta y la tinta, con tope DEPTH; el lado
  // recibe lo que le falte para llegar a SPACE. Así un asta recta («l», «i», «n») lleva más aire que una
  // curva («o») o un lado abierto («c», «T», «r»), y el hueco que se ve entre dos letras sale parejo. Va
  // en unidades de la letra: igual a cualquier tamaño (antes el aire era el mismo para todas, y entre
  // dos astas quedaba casi nada mientras una «c» dejaba un hueco).
  function metrics(g, ch) {
    const pad = 0.5, wpx = Math.ceil((g.w + 2 * pad) * REF), hpx = Math.ceil(1.75 * REF), base = Math.round(1.4 * REF);
    const c = document.createElement('canvas'); c.width = wpx; c.height = hpx;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.translate(pad * REF, base); x.scale(REF, -REF);
    x.lineWidth = W; x.lineCap = 'butt'; x.lineJoin = 'miter'; x.miterLimit = 1.7;
    x.beginPath(); x.rect(-0.3, g.y0, g.w + 0.6, g.y1 - g.y0); x.clip();
    x.stroke(g.path);
    const d = x.getImageData(0, 0, wpx, hpx).data;
    c.width = 0; c.height = 0;
    const left = new Float32Array(hpx).fill(-1), right = new Float32Array(hpx).fill(-1);
    let inkL = Infinity, inkR = -Infinity, top = hpx, bottom = -1;
    for (let yy = 0; yy < hpx; yy++) {
      let l = -1, r = -1;
      for (let xx = 0, i = yy * wpx * 4 + 3; xx < wpx; xx++, i += 4) if (d[i] > 127) { if (l < 0) l = xx; r = xx + 1; }
      if (l < 0) continue;
      left[yy] = l; right[yy] = r;
      if (l < inkL) inkL = l; if (r > inkR) inkR = r;
      if (yy < top) top = yy; bottom = yy;
    }
    if (!isFinite(inkL)) return { shift: 0, lsb: 0, rsb: 0, adv: g.w + 2 * SPACE, pl: null, pr: null };
    let y0, y1;
    if (ch === '-' || ch === '.') { y0 = top; y1 = bottom + 1; }
    else { y0 = Math.round(base - (/[a-z]/.test(ch) ? XH : 1) * REF); y1 = base; }
    let sumL = 0, sumR = 0;
    for (let yy = y0; yy < y1; yy++) {
      sumL += left[yy] < 0 ? DEPTH : Math.min(DEPTH, (left[yy] - inkL) / REF);
      sumR += right[yy] < 0 ? DEPTH : Math.min(DEPTH, (inkR - right[yy]) / REF);
    }
    const n = Math.max(1, y1 - y0), ink = (inkR - inkL) / REF;
    // (el guion va casi pegado: es una raya a media altura, sin astas que lo aparten)
    const lsb = ch === '-' ? 0.015 : SPACE - sumL / n, rsb = ch === '-' ? 0.015 : SPACE - sumR / n;
    // los perfiles (cuánto se mete cada fila desde el canto de la tinta), para no chocar con la vecina
    const pl = new Float32Array(hpx).fill(NaN), pr = new Float32Array(hpx).fill(NaN);
    for (let yy = 0; yy < hpx; yy++) if (left[yy] >= 0) { pl[yy] = (left[yy] - inkL) / REF; pr[yy] = (inkR - right[yy]) / REF; }
    return { shift: lsb - (inkL / REF - pad), lsb, rsb, adv: lsb + ink + rsb, pl, pr };
  }
  // Lo que hay que apartar a b de a para que en ninguna fila queden a menos de MINGAP (con el hueco
  // `between` entre los cantos de tinta de las dos).
  function clash(a, b, between) {
    if (!a.pr || !b.pl) return 0;
    let min = Infinity;
    for (let y = 0; y < a.pr.length; y++) {
      const ra = a.pr[y], lb = b.pl[y];
      if (ra === ra && lb === lb) { const gap = between + ra + lb; if (gap < min) min = gap; }
    }
    return min < MINGAP ? MINGAP - min : 0;
  }
  // Las letras con acento se arman con la base y el acento (Á, é, ñ, ü…).
  function split(text) {
    const out = [];
    for (const ch of String(text).normalize('NFD')) {
      if (/[̀-ͯ]/.test(ch)) { if (out.length) out[out.length - 1].marks.push(ch); }
      else out.push({ ch, marks: [] });
    }
    return out;
  }
  const FALLBACK = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  // (la del sistema se mide y se pinta a cuerpo 100 y se escala: a cuerpos de 1 punto el navegador
  //  redondea los anchos)
  let probe = null;
  function fallbackWidth(ch) {
    probe = probe || document.createElement('canvas').getContext('2d');
    probe.font = `900 138px ${FALLBACK}`;
    return probe.measureText(ch).width / 100;
  }
  // Las letras de `text` puestas en fila, a cuerpo 1 (altura de mayúscula = 1): dónde empieza cada una
  // (x: donde se pinta su dibujo; ink0/ink1: su tinta) y el ancho total de tinta a tinta (sin el aire del
  // primer lado izquierdo ni del último derecho: así alinea con lo demás).
  function layout(text, tracking = -0.03) {
    const items = split(text), out = [];
    let pen = 0, prev = '';
    items.forEach((it, i) => {
      const g = glyph(it.ch);
      pen += KERN[prev + it.ch] || 0;
      if (i === 0) pen -= g ? g.lsb : SPACE;
      const before = out[out.length - 1];
      if (g && before && before.g) pen += clash(before.g, g, pen + g.lsb - before.ink1);
      if (g) { out.push({ it, g, x: pen + g.shift, ink0: pen + g.lsb, ink1: pen + g.adv - g.rsb }); pen += g.adv; }
      else { const cw = fallbackWidth(it.ch); out.push({ it, g: null, x: pen + SPACE, ink0: pen + SPACE, ink1: pen + SPACE + cw }); pen += cw + 2 * SPACE; }
      if (i < items.length - 1) pen += tracking;
      prev = it.ch;
    });
    const last = out[out.length - 1];
    return { glyphs: out, width: last ? last.ink1 : 0 };
  }
  // Ancho de `text` a cuerpo 1 (en altura de mayúscula = 1), con su interletra.
  function measure(text, tracking = -0.03) { return layout(text, tracking).width; }
  // Pinta `text` con la línea de base en y; size: altura de mayúscula en puntos. Devuelve el ancho.
  // o: { align, tracking, maxW (si no cabe, se angosta), soft (corrido de la tinta, 0–1) }
  function draw(ctx, text, x, y, size, color, o = {}) {
    const tracking = o.tracking ?? -0.03, lay = layout(text, tracking);
    let width = lay.width * size;
    const sx = o.maxW && width > o.maxW ? o.maxW / width : 1;
    width *= sx;
    const x0 = o.align === 'right' ? x - width : o.align === 'center' ? x - width / 2 : x;
    ctx.save();
    ctx.translate(x0, y);
    ctx.scale(size * sx, -size);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = W;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 1.7;
    if (o.soft !== 0) {
      // la tinta se corre: remates blandos (la sombra no sigue la escala: va en puntos)
      ctx.shadowColor = color;
      ctx.shadowBlur = Math.max(0.6, size * 0.035 * (o.soft ?? 1));
    }
    lay.glyphs.forEach(({ it, g, x }, i) => {
      if (o.only && !o.only(i)) return;                  // (solo pruebas: pintar unas letras sí y otras no)
      if (g) {
        ctx.save();
        ctx.translate(x, 0);
        ctx.beginPath(); ctx.rect(-0.3, g.y0, g.w + 0.6, g.y1 - g.y0); ctx.clip();
        ctx.stroke(g.path);
        ctx.restore();
        if (it.marks.length) marks(ctx, it, g, x);
      } else {
        // sin dibujo: la del sistema, engordada con un contorno del mismo color
        ctx.save();
        ctx.translate(x, 0);
        ctx.scale(0.01, -0.01);
        ctx.font = `900 138px ${FALLBACK}`;
        ctx.textBaseline = 'alphabetic';
        ctx.lineWidth = 9; ctx.lineJoin = 'round';
        ctx.strokeText(it.ch, 0, 0); ctx.fillText(it.ch, 0, 0);
        ctx.restore();
      }
    });
    ctx.restore();
    return width;
  }
  // Acentos: agudo, grave, diéresis, tilde (sobre la altura de la letra).
  function marks(ctx, it, g, pen) {
    const top = g.y1 > 0.9 ? 1.08 : XH + 0.1, cx = pen + g.w / 2;
    ctx.save();
    ctx.lineWidth = W * 0.8;
    ctx.beginPath();
    for (const m of it.marks) {
      if (m === '́') { ctx.moveTo(cx - 0.06, top); ctx.lineTo(cx + 0.12, top + 0.2); }
      else if (m === '̀') { ctx.moveTo(cx + 0.06, top); ctx.lineTo(cx - 0.12, top + 0.2); }
      else if (m === '̈') { ctx.moveTo(cx - 0.16, top); ctx.lineTo(cx - 0.16, top + 0.17); ctx.moveTo(cx + 0.16, top); ctx.lineTo(cx + 0.16, top + 0.17); }
      else if (m === '̃') { ctx.moveTo(cx - 0.24, top + 0.04); ctx.bezierCurveTo(cx - 0.12, top + 0.22, cx + 0.02, top, cx + 0.24, top + 0.16); }
    }
    ctx.stroke();
    ctx.restore();
  }
  return { draw, measure, layout, has: ch => !!G[ch], W, XH, get DEPTH() { return DEPTH; },
    // (solo pruebas: probar otro aire; borra lo medido)
    _tune(o) { if (o.SPACE != null) SPACE = o.SPACE; if (o.DEPTH != null) DEPTH = o.DEPTH; if (o.MINGAP != null) MINGAP = o.MINGAP; if (o.KERN) Object.assign(KERN, o.KERN); cache.clear(); } };
})();

// ── El sello: marco grabado y rótulos ──────────────────────────────────────────────────
// Lo que no es la imagen se dibuja una vez, dentro del papel del sello, y se compone encima en cada
// cuadro junto con el papel viejo, la tinta gastada, el dentado, la mesa y el matasellos (FlipSello):
//   ENGR  · definitivo calcográfico: cenefa de guilloché, rosetas, rótulo en reserva sobre fondo rayado
//   INK   · tipográfico a dos tintas: bloques planos con gótica calada y registro desplazado
//   ISSUE · de emisión con rótulo de etiqueta: palo seco grueso, el valor y el año arriba, renglones
//           chicos y la muestra de tintas, corrida de registro; su matasellos es el fechador
let _stampFontEpoch = 0;
// Visor y foto (y la grabación, de paso): cada entrada son dos telas del tamaño de la imagen.
const _stampObjects = FlipSello.cache(2);
// Suelta los sellos guardados (su memoria se libera ya, sin esperar al recolector).
function _stampReleaseFrames() { _stampObjects.release(); }
// Los sellos y, si la había, la gráfica de la plancha. La llama la app cuando la cámara lleva un rato
// sin usarse (no al cambiar de tamaño: la gráfica se queda).
function _stampRelease() {
  _stampReleaseFrames();
  if (typeof _stampGL !== 'undefined') _stampGL.release();
  if (typeof flipEstampilla !== 'undefined' && flipEstampilla) flipEstampilla.release();
}
if (typeof document !== 'undefined' && document.fonts && document.fonts.load) {
  const refresh = () => { _stampFontEpoch++; _stampObjects.release(); };
  Promise.all([document.fonts.load('700 24px Cinzel'), document.fonts.load('24px Canterbury')]).then(refresh, refresh);
}
const _stampRgb = (c, a = 1) => a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const STAMP_ROMAN = 'Cinzel, "Trajan Pro", "Times New Roman", Georgia, serif';
const STAMP_GOTHIC = 'Canterbury, "Old English Text MT", Georgia, serif';

function _stampText(ctx, text, x, y, size, family, fill, options = {}) {
  ctx.save();
  ctx.font = `${options.weight || 700} ${size.toFixed(2)}px ${family}`;
  ctx.textAlign = options.align || 'center';
  ctx.textBaseline = 'alphabetic';
  const spacing = (options.spacing || 0) * size;
  if (options.stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = options.strokeWidth || size * 0.09; ctx.strokeStyle = options.stroke; }
  ctx.fillStyle = fill;
  if (spacing && !('letterSpacing' in ctx)) {
    // Safari anterior a 18.4 no espacia las letras en el lienzo: se ponen una a una.
    const chars = Array.from(String(text)), widths = chars.map(ch => ctx.measureText(ch).width);
    const total = widths.reduce((sum, w) => sum + w, 0) + spacing * (chars.length - 1), align = options.align || 'center';
    let at = align === 'center' ? x - total / 2 : align === 'right' || align === 'end' ? x - total : x;
    ctx.textAlign = 'left';
    for (let i = 0; i < chars.length; i++) { if (options.stroke) ctx.strokeText(chars[i], at, y); at += widths[i] + spacing; }
    at -= total + spacing;
    for (let i = 0; i < chars.length; i++) { ctx.fillText(chars[i], at, y); at += widths[i] + spacing; }
    ctx.restore();
    return;
  }
  try { ctx.letterSpacing = spacing.toFixed(2) + 'px'; } catch (_) {}
  const cx = options.align && options.align !== 'center' ? x : x + spacing * 0.5;
  if (options.stroke) ctx.strokeText(text, cx, y);
  ctx.fillText(text, cx, y);
  ctx.restore();
}
// Fondo rayado del buril: tinta con líneas finas de papel en reserva.
function _stampRuled(ctx, x, y, w, h, ink, paper, pitch, vertical = false) {
  ctx.save();
  ctx.fillStyle = ink;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = paper;
  ctx.lineWidth = Math.max(0.6, pitch * 0.3);
  ctx.beginPath();
  if (vertical) for (let p = x + pitch * 0.5; p < x + w; p += pitch) { ctx.moveTo(p, y); ctx.lineTo(p, y + h); }
  else for (let p = y + pitch * 0.5; p < y + h; p += pitch) { ctx.moveTo(x, p); ctx.lineTo(x + w, p); }
  ctx.stroke();
  ctx.restore();
}
// Cenefa de guilloché: tres ondas entrelazadas, la cadena de un billete.
function _stampGuilloche(ctx, x0, y0, x1, y1, amplitude, wavelength, color, width) {
  const length = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / length, uy = (y1 - y0) / length;
  const waves = Math.max(2, Math.round(length / wavelength)), k = (Math.PI * 2 * waves) / length;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let strand = 0; strand < 3; strand++) {
    const phase = (strand * Math.PI * 2) / 3;
    for (let t = 0; t <= length; t += Math.max(1, wavelength / 14)) {
      const off = amplitude * Math.sin(k * t + phase);
      const px = x0 + ux * t - uy * off, py = y0 + uy * t + ux * off;
      if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
  }
  ctx.stroke();
  ctx.restore();
}
// Roseta de torno geométrico para las esquinas.
function _stampRosette(ctx, cx, cy, radius, ink, paper, width) {
  ctx.save();
  ctx.fillStyle = paper;
  ctx.beginPath(); ctx.arc(cx, cy, radius * 1.08, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const [lobes, depth, scale] of [[8, 0.2, 1], [8, -0.2, 1], [12, 0.16, 0.66], [12, -0.16, 0.66], [6, 0.26, 0.36]]) {
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * 6.2832, r = radius * scale * (1 - Math.abs(depth) + depth * Math.cos(lobes * a));
      const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
  }
  ctx.moveTo(cx + radius * 1.04, cy); ctx.arc(cx, cy, radius * 1.04, 0, 6.2832);
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.arc(cx, cy, radius * 0.1, 0, 6.2832); ctx.fill();
  ctx.restore();
}
// El sello sobre la mesa: margen alrededor del papel, en unidades del cuadro (lado corto / 100).
const STAMP_MESA = 3.4;
// El papel del sello dentro de un cuadro W × H (por el centro de los agujeros). Sin marco, el cuadro.
function _stampPaperRect(W, H, frameOn) {
  if (!frameOn) return { x: 0, y: 0, w: W, h: H };
  const m = STAMP_MESA * Math.min(W, H) / 100;
  return { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
}

// El marco de cada diseño, dibujado en el papel r (en puntos del cuadro). La ventana queda vacía:
// por ahí se ve la plancha.
function _stampFrameArt(ctx, variantKey, palette, r, seed, today) {
  ctx.save();
  ctx.translate(r.x, r.y);
  const outW = r.w, outH = r.h;
  const u = Math.min(outW, outH) / 100, L = STAMP_LAYOUT[variantKey];
  const win = { x: L.l * u, y: L.t * u, w: outW - (L.l + L.r) * u, h: outH - (L.t + L.b) * u };
  const paper = _stampRgb(palette.paper), ink = _stampRgb(palette.ink), deep = _stampRgb(palette.deep);
  const months = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  const roman = n => { let out = ''; for (const [v, r] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { out += r; n -= v; } return out; };
  const rect = (inset, width, color) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.strokeRect(inset, inset, outW - inset * 2, outH - inset * 2); };
  ctx.lineJoin = 'miter';
  if (variantKey === 'ENGR') {
    const band = 5.2 * u;
    rect(3.3 * u, 0.44 * u, deep);
    // Cenefa: fondo de líneas finas y la cadena entrelazada encima.
    for (const [x0, y0, x1, y1] of [[band, band, outW - band, band], [band, outH - band, outW - band, outH - band], [band, band, band, outH - band], [outW - band, band, outW - band, outH - band]]) {
      _stampGuilloche(ctx, x0, y0, x1, y1, 1.02 * u, 3.3 * u, ink, Math.max(0.7, 0.17 * u));
      _stampGuilloche(ctx, x0, y0, x1, y1, 0.5 * u, 1.65 * u, _stampRgb(palette.ink, 0.7), Math.max(0.5, 0.1 * u));
    }
    rect(7.0 * u, 0.22 * u, deep);
    for (const [cx, cy] of [[band, band], [outW - band, band], [band, outH - band], [outW - band, outH - band]]) _stampRosette(ctx, cx, cy, 2.55 * u, deep, paper, Math.max(0.6, 0.13 * u));
    // Columnas laterales rayadas, pegadas a la ventana.
    _stampRuled(ctx, 7.4 * u, win.y, win.x - 8.0 * u, win.h, ink, paper, 0.52 * u);
    _stampRuled(ctx, win.x + win.w + 0.6 * u, win.y, win.x - 8.0 * u, win.h, ink, paper, 0.52 * u);
    // Rótulo: letras en reserva sobre fondo rayado.
    const top = { x: 7.4 * u, y: 7.6 * u, w: outW - 14.8 * u, h: win.y - 8.5 * u };
    _stampRuled(ctx, top.x, top.y, top.w, top.h, deep, _stampRgb(palette.paper, 0.5), 0.46 * u);
    _stampText(ctx, 'FLIP', outW / 2, top.y + top.h * 0.5 + 1.75 * u, 4.9 * u, STAMP_ROMAN, paper, { spacing: 0.34, stroke: deep, strokeWidth: 0.5 * u });
    const side = Math.min(1.9 * u, top.w * 0.034);
    _stampText(ctx, 'CÁMARA', top.x + 1.6 * u, top.y + top.h * 0.5 + side * 0.36, side, STAMP_ROMAN, paper, { align: 'left', spacing: 0.22, stroke: deep, strokeWidth: 0.3 * u });
    _stampText(ctx, 'POSTAL', top.x + top.w - 1.6 * u, top.y + top.h * 0.5 + side * 0.36, side, STAMP_ROMAN, paper, { align: 'right', spacing: 0.22, stroke: deep, strokeWidth: 0.3 * u });
    // Pie: valor en dos tablillas y la leyenda entre filetes.
    const foot = { y: win.y + win.h + 0.9 * u, h: outH - 7.6 * u - (win.y + win.h + 0.9 * u) };
    for (const fx of [7.4 * u, outW - 7.4 * u - foot.h * 1.5]) {
      _stampRuled(ctx, fx, foot.y, foot.h * 1.5, foot.h, deep, _stampRgb(palette.paper, 0.5), 0.46 * u);
      _stampText(ctx, '27', fx + foot.h * 0.75, foot.y + foot.h * 0.5 + foot.h * 0.27, foot.h * 0.76, STAMP_ROMAN, paper, { stroke: deep, strokeWidth: 0.34 * u });
    }
    ctx.strokeStyle = deep; ctx.lineWidth = 0.16 * u;
    ctx.beginPath();
    for (const fy of [foot.y + 0.3 * u, foot.y + foot.h - 0.3 * u]) { ctx.moveTo(7.4 * u + foot.h * 1.5 + 1.2 * u, fy); ctx.lineTo(outW - 7.4 * u - foot.h * 1.5 - 1.2 * u, fy); }
    ctx.stroke();
    _stampText(ctx, 'CORREOS · ' + roman(today.getFullYear()), outW / 2, foot.y + foot.h * 0.5 + 0.62 * u, 1.75 * u, STAMP_ROMAN, deep, { spacing: 0.3 });
    // Filete de la ventana y cantoneras.
    ctx.strokeStyle = deep; ctx.lineWidth = 0.3 * u;
    ctx.strokeRect(win.x - 0.15 * u, win.y - 0.15 * u, win.w + 0.3 * u, win.h + 0.3 * u);
    ctx.fillStyle = deep;
    const corner = 2.6 * u;
    for (const [cx, cy, sx, sy] of [[win.x, win.y, 1, 1], [win.x + win.w, win.y, -1, 1], [win.x, win.y + win.h, 1, -1], [win.x + win.w, win.y + win.h, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + sx * corner, cy); ctx.quadraticCurveTo(cx, cy, cx, cy + sy * corner); ctx.closePath(); ctx.fill();
    }
  } else if (variantKey === 'INK') {
    // Segunda tinta: bloques planos con el registro corrido respecto a la tinta de la imagen.
    const second = palette.second || palette.accent, flat = _stampRgb(second), dx = 0.34 * u, dy = 0.24 * u;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.fillStyle = flat;
    ctx.beginPath();
    ctx.rect(3.0 * u, 3.0 * u, outW - 6.0 * u, outH - 6.0 * u);
    ctx.rect(win.x - 0.9 * u, win.y - 0.9 * u, win.w + 1.8 * u, win.h + 1.8 * u);
    ctx.fill('evenodd');
    // Gótica calada en el bloque superior, valor en discos al pie.
    const topH = win.y - 0.9 * u - 3.0 * u;
    _stampText(ctx, 'Flip Post', outW / 2, 3.0 * u + topH * 0.5 + 2.5 * u, 7.4 * u, STAMP_GOTHIC, paper, { weight: 400 });
    const footY = win.y + win.h + 0.9 * u, footH = outH - 3.0 * u - footY, disc = footH * 0.36;
    for (const cx of [3.0 * u + footH * 0.62, outW - 3.0 * u - footH * 0.62]) {
      ctx.fillStyle = paper;
      ctx.beginPath(); ctx.arc(cx, footY + footH * 0.5, disc, 0, 6.2832); ctx.fill();
      _stampText(ctx, '27', cx, footY + footH * 0.5 + disc * 0.42, disc * 1.2, STAMP_ROMAN, flat);
    }
    _stampText(ctx, 'CORREO ORDINARIO', outW / 2, footY + footH * 0.5 + 0.72 * u, 2.0 * u, STAMP_ROMAN, paper, { spacing: 0.28 });
    // Tinta tipográfica: motas de papel dentro del plano y el borde algo más cargado.
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) {
      const h1 = _stampHash(i, 3, seed), h2 = _stampHash(i, 11, seed), h3 = _stampHash(i, 23, seed);
      ctx.globalAlpha = 0.25 + h3 * 0.6;
      ctx.beginPath(); ctx.arc(h1 * outW, h2 * outH, u * (0.05 + h3 * 0.16), 0, 6.2832); ctx.fill();
    }
    ctx.restore();
    // Tinta de la llave (la de la imagen): filetes finos, en su sitio.
    ctx.strokeStyle = deep; ctx.lineWidth = 0.26 * u;
    ctx.strokeRect(win.x - 0.2 * u, win.y - 0.2 * u, win.w + 0.4 * u, win.h + 0.4 * u);
    ctx.lineWidth = 0.18 * u;
    ctx.strokeRect(2.1 * u, 2.1 * u, outW - 4.2 * u, outH - 4.2 * u);
  } else {
    // EMISIÓN, con rótulo de etiqueta de los 80: renglones chicos arriba a la izquierda; el valor (la
    // cifra grande, la «c» chica arriba) y el año a la derecha; al pie, el nombre grande, la fecha y la
    // muestra de las tintas, esta en la segunda plancha (con el registro corrido).
    const key = deep, sans = STAMP_SANS, small = 1.32 * u, right = win.x + win.w;
    ctx.strokeStyle = key; ctx.lineWidth = 0.24 * u;
    ctx.strokeRect(win.x - 0.25 * u, win.y - 0.25 * u, win.w + 0.5 * u, win.h + 0.5 * u);
    ['EMISIÓN CONMEMORATIVA', 'CORREO · CÁMARA FL-27', 'TIRAJE LIMITADO'].forEach((line, i) =>
      _stampText(ctx, line, win.x, 6.4 * u + i * 1.9 * u, small, sans, key, { align: 'left', spacing: 0.14, weight: 800 }));
    // (las cifras y el nombre, con la letra de titulares dibujada: FlipTitular)
    const cW = FlipTitular.draw(ctx, 'c', right, 7.6 * u, 2.6 * u, key, { align: 'right' });
    FlipTitular.draw(ctx, '27', right - cW - 0.3 * u, 9.9 * u, 5.0 * u, key, { align: 'right' });
    _stampText(ctx, String(today.getFullYear()), right, 12.3 * u, 1.8 * u, sans, key, { align: 'right', weight: 800, spacing: 0.06 });
    const fy = win.y + win.h;
    const tx = win.x + FlipTitular.draw(ctx, 'FLIP', win.x, fy + 7.7 * u, 4.8 * u, key) + 2.4 * u;
    ctx.fillStyle = key;
    ctx.fillRect(tx - 1.2 * u, fy + 3.0 * u, 0.24 * u, 4.8 * u);
    _stampText(ctx, 'PRIMER DÍA DE EMISIÓN', tx, fy + 4.8 * u, small, sans, key, { align: 'left', spacing: 0.14, weight: 800 });
    _stampText(ctx, `${today.getDate()} ${months[today.getMonth()]} ${today.getFullYear()} · ${roman(today.getFullYear())}`, tx, fy + 6.9 * u, small, sans, key, { align: 'left', spacing: 0.14, weight: 800 });
    const chips = [palette.second || palette.accent, palette.accent, palette.ink, palette.deep];
    ctx.save();
    ctx.translate(0.32 * u, 0.24 * u);
    chips.forEach((c, k) => { ctx.fillStyle = _stampRgb(c); ctx.fillRect(right - (chips.length - k) * 3.3 * u + 0.5 * u, fy + 4.5 * u, 2.8 * u, 1.35 * u); });
    ctx.restore();
  }
  ctx.restore();
}

// El sello entero para un cuadro de outW × outH: el marco, el papel viejo, la tinta gastada y, con
// marco, el dentado sobre la mesa y el matasellos. Sin marco queda la textura sobre la imagen entera.
// (live: el visor. Mientras se arrastra DESGASTE o PAPEL no se rehace en cada muesca: el visor sigue con
//  el último hasta que pasan 200 ms sin rehacer; la foto, en cambio, sale siempre con lo que dicen los mandos)
let _stampLastObject = null;
function _stampObject(variantKey, paletteKey, palette, outW, outH, seed, frameOn, live = false) {
  const today = new Date();
  const day = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  const wear = (typeof stampWearVal === 'number' ? stampWearVal : 50) / 100;
  const age = 0.3 + 0.7 * stampPaperVal / 100;
  const post = frameOn && (typeof stampPostmarkMode !== 'string' || stampPostmarkMode === 'ON');
  const base = [variantKey, paletteKey, outW, outH, _stampFontEpoch, day, seed, frameOn ? 1 : 0, post ? 1 : 0].join(':');
  const key = base + ':' + wear + ':' + age, last = _stampLastObject;
  if (live && last && last.base === base && last.key !== key && !_stampObjects.has(key) && performance.now() - last.at < 200 && _stampObjects.has(last.key)) return last.item;
  return _stampObjects.get(key, () => {
    const item = _stampBuildObject(variantKey, palette, outW, outH, seed, frameOn, today, wear, age, post);
    _stampLastObject = { base, key, item, at: performance.now() };
    return item;
  });
}
function _stampBuildObject(variantKey, palette, outW, outH, seed, frameOn, today, wear, age, post) {
  {
    const r = _stampPaperRect(outW, outH, frameOn), u = Math.min(r.w, r.h) / 100;
    const months = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    const o = { seed, u, wear, age, perf: frameOn, mesa: frameOn ? 'solid' : 'none', paper: palette.paper, edge: frameOn };
    if (frameOn) o.print = ctx => _stampFrameArt(ctx, variantKey, palette, r, seed, today);
    if (post) o.postmark = variantKey === 'ISSUE'
      ? { kind: 'anillo', x: r.x + r.w - 17 * u, y: r.y + 22 * u, size: 8.4, angle: -0.21, lines: ['FLIP · CORREOS', 'PRIMER DÍA', `${today.getDate()} ${months[today.getMonth()]}`, String(today.getFullYear())] }
      : { kind: 'arcos', x: r.x + r.w + 1.0 * u, y: r.y + r.h + 1.0 * u, size: 9.5, angle: 0 };
    return FlipSello.build(outW, outH, r, o);
  }
}

// ── La plancha en la gráfica (WebGL 2) ──────────────────────────────────────────────────
// En el procesador quedan la lectura de la escena en la rejilla de 256 columnas, su luminancia y los
// niveles (el histograma): poco trabajo, y los mismos bytes con gráfica o sin ella. El resto va a la
// gráfica:
//   · la sombra por punto con su memoria y los bordes, en la rejilla (si el aparato pinta en coma
//     flotante; si no, los calcula el procesador y se suben);
//   · las tres pantallas de líneas y el papel, tallados una vez por tamaño, cada uno en una textura;
//   · la plancha: con la tabla de los 256 tonos, un sombreador hace punto por punto la misma cuenta
//     entera que la ruta del procesador, a la resolución de trabajo.
// El resultado se amplía al tamaño de salida con el mismo drawImage que usa el procesador, así que
// las dos rutas dan la misma imagen y la foto en alta sale como el visor. Sin WebGL 2, si el
// sombreador no compila o si el sistema retira la gráfica, ese cuadro (o todos) va por el procesador.
let _stampForceCpu = false;                 // (solo pruebas: flipStamp.ruta('cpu'))
const _stampStats = { frames: 0, via: '', buril: false, ms: 0, msAvg: 0, msGrid: 0, msObject: 0, work: [0, 0], out: [0, 0] };
const _stampGL = (function () {
  const GUARD = 2;                          // filas y columnas de más con el borde repetido (la ampliación lee un poco fuera)
  const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
  // El azar de la ruta del procesador (_stampHash y _stampSmooth), con la misma aritmética entera.
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 fragColor;
uint u32(int v) { return uint(v + 0x40000000) - 0x40000000u; }
float hash01(int x, int y, uint seed) {
  uint n = ((u32(x + 11) ^ seed) * 0x2c1b3c6du) ^ ((u32(y + 23) ^ (seed >> 5u)) * 0x297a2d39u);
  n = (n ^ (n >> 15u)) * 0x85ebca6bu;
  n ^= n >> 13u;
  return float(n >> 8u) * (1.0 / 16777216.0);
}
float smoothN(float x, float y, uint seed) {
  float xf = floor(x), yf = floor(y), fx = x - xf, fy = y - yf;
  int xi = int(xf), yi = int(yf);
  float ux = fx * fx * (3.0 - 2.0 * fx), uy = fy * fy * (3.0 - 2.0 * fy);
  float a = hash01(xi, yi, seed), b = hash01(xi + 1, yi, seed), c = hash01(xi, yi + 1, seed), d = hash01(xi + 1, yi + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
`;
  // Talla de las tres pantallas (como _stampScreens): 0 en el eje de cada línea, 255 a media separación.
  const SCREENS = HEAD + `
uniform uint uSeed;
uniform vec3 uCos, uSin, uSpacing, uRough;
uniform float uWobble, uWave;
float screen(vec2 p, float c, float s, float spacing, uint salt, float rough) {
  float along = (p.x * c + p.y * s) / spacing, across = (-p.x * s + p.y * c) / spacing;
  // Pulso de la mano: cada línea se desvía despacio; en ISSUE todas ondulan a la vez.
  float q = across + (smoothN(along / 9.0, across / 5.0, uSeed + salt) - 0.5) * uWobble * 2.0;
  if (uWave != 0.0) q += sin(along / 3.4) * uWave * 0.5;
  float v = abs(2.0 * (q - floor(q)) - 1.0) * 255.0;
  // La línea fina se rompe en rayas cortas.
  v += (smoothN(along * 1.7, floor(q) * 3.1, uSeed + salt + 7u) - 0.35) * rough;
  return floor(clamp(v, 0.0, 255.0));
}
void main() {
  vec2 p = floor(gl_FragCoord.xy);
  fragColor = vec4(screen(p, uCos.x, uSin.x, uSpacing.x, 1u, uRough.x), screen(p, uCos.y, uSin.y, uSpacing.y, 2u, uRough.y),
    screen(p, uCos.z, uSin.z, uSpacing.z, 3u, uRough.z), 255.0) / 255.0;
}`;
  // El papel (como _stampPaper): la hoja con sus fibras, más el tono irregular y el grano.
  const PAPER = HEAD + `
uniform sampler2D uFiber;
uniform uint uSeed;
uniform float uWorkH, uTone, uGrain;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 base = floor(texelFetch(uFiber, p, 0).rgb * 255.0 + 0.5);
  float shade = (smoothN(float(p.x) / uWorkH * 7.0, float(p.y) / uWorkH * 7.0, uSeed + 91u) - 0.5) * uTone + (hash01(p.x, p.y, uSeed + 17u) - 0.5) * uGrain;
  fragColor = vec4(clamp(floor(base + vec3(shade, shade, shade * 1.15) + 0.5), 0.0, 255.0) / 255.0, 1.0);
}`;
  // Sombra por punto y bordes en la rejilla (como _stampDarkCpu): desenfoque de 3 × 3, gradiente,
  // tono local con su curva y la memoria del cuadro anterior. Escribe la sombra y los bordes en una
  // textura de dos canales en coma flotante (r: sombra, g: bordes), la misma que lee la plancha.
  const GRID = HEAD + `
uniform sampler2D uLum, uPrev;
uniform ivec2 uGrid;
uniform float uHi, uSpan, uDetail, uGain, uMemory;
float lumAt(int x, int y) { return floor(texelFetch(uLum, ivec2(x, y), 0).r * 255.0 + 0.5); }
float blurAt(int x, int y) {
  int xl = max(x - 1, 0), xr = min(x + 1, uGrid.x - 1), yu = max(y - 1, 0), yd = min(y + 1, uGrid.y - 1);
  return (lumAt(xl, yu) + lumAt(x, yu) + lumAt(xr, yu) + lumAt(xl, y) + lumAt(x, y) + lumAt(xr, y) + lumAt(xl, yd) + lumAt(x, yd) + lumAt(xr, yd)) / 9.0;
}
void main() {
  int x = int(gl_FragCoord.x), y = int(gl_FragCoord.y);
  float gx = blurAt(min(x + 1, uGrid.x - 1), y) - blurAt(max(x - 1, 0), y);
  float gy = blurAt(x, min(y + 1, uGrid.y - 1)) - blurAt(x, max(y - 1, 0));
  float local = lumAt(x, y) * (0.45 + uDetail * 0.4) + blurAt(x, y) * (0.55 - uDetail * 0.4);
  float d = (uHi - local) / uSpan;
  d = d <= 0.0 ? 0.0 : d >= 1.0 ? 255.0 : pow(d, 0.9) * 255.0;
  if (uMemory > 0.5) { float prev = texelFetch(uPrev, ivec2(x, y), 0).r, delta = d - prev; d = prev + delta * (abs(delta) > 26.0 ? 1.0 : 0.5); }
  fragColor = vec4(d, floor(min(255.0, (abs(gx) + abs(gy)) * uGain)), 0.0, 1.0);
}`;
  // La plancha entintada (como el bucle de _stampInkCpu), en el mismo orden y con los mismos redondeos.
  const MAIN = HEAD + `
uniform sampler2D uGridTex, uLut, uScreen, uPaper;
uniform ivec2 uWork, uGrid;
uniform ivec4 uWin;
uniform float uSharp, uPlate;
void main() {
  int x = min(int(gl_FragCoord.x), uWork.x - 1), y = max(uWork.y - 1 - int(gl_FragCoord.y), 0);
  ivec2 p = ivec2(x, y);
  vec3 paper = floor(texelFetch(uPaper, p, 0).rgb * 255.0 + 0.5);
  fragColor = vec4(paper / 255.0, 1.0);
  if (x < uWin.x || y < uWin.y || x >= uWin.z || y >= uWin.w) return;
  // La sombra de la rejilla, ampliada por interpolación bilineal con pesos de 0 a 255.
  float gw = float(uGrid.x), gh = float(uGrid.y);
  float gx = clamp((float(x - uWin.x) + 0.5) / float(uWin.z - uWin.x) * gw - 0.5, 0.0, gw - 1.001);
  float gy = clamp((float(y - uWin.y) + 0.5) / float(uWin.w - uWin.y) * gh - 0.5, 0.0, gh - 1.001);
  int c = int(gx), r = int(gy);
  float w = floor((gx - float(c)) * 255.0 + 0.5), wy = floor((gy - float(r)) * 255.0 + 0.5);
  vec2 g00 = texelFetch(uGridTex, ivec2(c, r), 0).rg, g10 = texelFetch(uGridTex, ivec2(c + 1, r), 0).rg;
  vec2 g01 = texelFetch(uGridTex, ivec2(c, r + 1), 0).rg, g11 = texelFetch(uGridTex, ivec2(c + 1, r + 1), 0).rg;
  float up = floor((g00.r * (255.0 - w) + g10.r * w) / 255.0), dn = floor((g01.r * (255.0 - w) + g11.r * w) / 255.0);
  float eu = floor((g00.g * (255.0 - w) + g10.g * w) / 256.0), ed = floor((g01.g * (255.0 - w) + g11.g * w) / 256.0);
  int d = int(floor((up * (255.0 - wy) + dn * wy) / 256.0)), e = int(floor((eu * (255.0 - wy) + ed * wy) / 256.0));
  vec4 t = texelFetch(uLut, ivec2(d, 0), 0);
  vec3 s = floor(texelFetch(uScreen, p, 0).rgb * 255.0 + 0.5);
  float cover = 128.0 + max(t.x - s.x, max(t.y - s.y, t.z - s.z)) * uSharp;
  // El perfilado solo carga tinta del lado oscuro del borde.
  cover = max(max(cover, floor(texelFetch(uLut, ivec2(e, 0), 0).w * float(d) / 128.0)), uPlate);
  if (cover <= 0.0) return;
  float a = min(floor(cover), 255.0);
  vec3 ink = texelFetch(uLut, ivec2(d, 1), 0).rgb;
  fragColor = vec4((paper + floor((ink - paper) * a / 256.0)) / 255.0, 1.0);
}`;

  // Fase 2 · el buril que sigue la forma (ver _stampFlow). Las tres fases llegan de la malla gruesa
  // (B-spline cúbica: la línea se curva sin quiebres); el resto, como la plancha de la fase 1.
  const MAIN2 = HEAD + `
uniform sampler2D uGridTex, uLut, uPaper, uFlow, uNoise;
uniform ivec2 uWork, uGrid;
uniform ivec4 uWin;
uniform float uSharp, uPlate, uWobble, uWave, uRough;
uniform vec2 uFlowSize, uN1, uN2, uT1;
uniform vec3 uPitch;
uniform uint uSeed;
vec4 flowAt(vec2 st) {
  vec2 i = floor(st - 0.5), f = st - 0.5 - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0, w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = w2 + w3, p0 = (i - 0.5 + w1 / g0) / uFlowSize, p1 = (i + 1.5 + w3 / g1) / uFlowSize;
  return g0.y * (g0.x * texture(uFlow, p0) + g1.x * texture(uFlow, vec2(p1.x, p0.y)))
       + g1.y * (g0.x * texture(uFlow, vec2(p0.x, p1.y)) + g1.x * texture(uFlow, p1));
}
float noiseAt(vec2 q) { return texture(uNoise, (q + 0.5) * (1.0 / 256.0)).r; }
void main() {
  int x = min(int(gl_FragCoord.x), uWork.x - 1), y = max(uWork.y - 1 - int(gl_FragCoord.y), 0);
  ivec2 p = ivec2(x, y);
  vec2 P = vec2(p);
  // Las fases, antes de cualquier rama (las derivadas piden los cuatro puntos de cada cuadrito).
  vec2 st = vec2((float(x - uWin.x) + 0.5) / float(uWin.z - uWin.x), (float(y - uWin.y) + 0.5) / float(uWin.w - uWin.y)) * uFlowSize;
  vec4 F = flowAt(st);
  float a = dot(P, uT1) / uPitch.z + F.z, ap = a * uPitch.z / uPitch.x;
  // Pulso de la mano: cada línea se desvía despacio; en ISSUE todas ondulan a la vez.
  float q1 = dot(P, uN1) / uPitch.x + F.x;
  q1 += (noiseAt(vec2(ap / 9.0, q1 / 5.0)) - 0.5) * uWobble * 2.0 + sin(ap / 3.4) * uWave * 0.5;
  float q2 = dot(P, uN2) / uPitch.y + F.y;
  q2 += (noiseAt(vec2(ap / 9.0 + 97.0, q2 / 5.0 + 41.0)) - 0.5) * uWobble * 2.0 + sin(ap / 3.4) * uWave * 0.5;
  // El borde del surco, con su nitidez de siempre aunque las líneas se junten o se abran.
  float k1 = clamp(1.0 / (uPitch.x * length(vec2(dFdx(q1), dFdy(q1))) + 1e-4), 0.5, 2.0);
  float k2 = clamp(1.0 / (uPitch.y * length(vec2(dFdx(q2), dFdy(q2))) + 1e-4), 0.5, 2.0);
  vec3 paper = floor(texelFetch(uPaper, p, 0).rgb * 255.0 + 0.5);
  fragColor = vec4(paper / 255.0, 1.0);
  if (x < uWin.x || y < uWin.y || x >= uWin.z || y >= uWin.w) return;
  float gw = float(uGrid.x), gh = float(uGrid.y);
  float gx = clamp((float(x - uWin.x) + 0.5) / float(uWin.z - uWin.x) * gw - 0.5, 0.0, gw - 1.001);
  float gy = clamp((float(y - uWin.y) + 0.5) / float(uWin.w - uWin.y) * gh - 0.5, 0.0, gh - 1.001);
  int c = int(gx), r = int(gy);
  float w = floor((gx - float(c)) * 255.0 + 0.5), wy = floor((gy - float(r)) * 255.0 + 0.5);
  vec2 g00 = texelFetch(uGridTex, ivec2(c, r), 0).rg, g10 = texelFetch(uGridTex, ivec2(c + 1, r), 0).rg;
  vec2 g01 = texelFetch(uGridTex, ivec2(c, r + 1), 0).rg, g11 = texelFetch(uGridTex, ivec2(c + 1, r + 1), 0).rg;
  float up = floor((g00.r * (255.0 - w) + g10.r * w) / 255.0), dn = floor((g01.r * (255.0 - w) + g11.r * w) / 255.0);
  float eu = floor((g00.g * (255.0 - w) + g10.g * w) / 256.0), ed = floor((g01.g * (255.0 - w) + g11.g * w) / 256.0);
  int d = int(floor((up * (255.0 - wy) + dn * wy) / 256.0)), e = int(floor((eu * (255.0 - wy) + ed * wy) / 256.0));
  vec4 t = texelFetch(uLut, ivec2(d, 0), 0);
  // Tallas (con su rebaba), contratallas en rombo y, en lo más hondo, un punto en el centro de cada
  // rombo que crece con la sombra (el blanco que queda entre las tallas se cierra sin perder el dibujo).
  float line = floor(q1);
  float c1 = abs(2.0 * fract(q1) - 1.0) * 255.0, c2 = abs(2.0 * fract(q2) - 1.0) * 255.0;
  float s1 = c1 + (noiseAt(vec2(ap * 1.7, line * 3.1)) - 0.35) * uRough * 0.4;
  float s2 = c2 + (noiseAt(vec2(ap * 1.7 + 53.0, floor(q2) * 3.1)) - 0.35) * uRough * 0.25;
  float s3 = 510.0 - c1 - c2;
  // En las luces la talla se rompe en trazos cada vez más cortos y, en lo más claro, en puntos; cada
  // línea con su propio paso, y la marca se carga en el centro: el buril entra, ahonda y sale.
  float duty = mix(0.25, 1.0, smoothstep(0.065, 0.17, float(d) / 255.0)), t1 = t.x;
  if (duty < 0.999 && t1 > 0.0) {
    float ph = a + hash01(int(line), 7, uSeed), k = floor(ph), fr = ph - k, len = duty * (0.8 + 0.4 * hash01(int(k), int(line), uSeed + 3u));
    t1 = fr < len ? t1 * pow(sin(3.14159265 * fr / len), 0.6) * pow(duty, -0.75) : -600.0;
  }
  float cover = 128.0 + max((t1 - s1) * k1, max((t.y - s2) * k2, (t.z - s3) * min(k1, k2))) * uSharp;
  cover = max(max(cover, floor(texelFetch(uLut, ivec2(e, 0), 0).w * float(d) / 128.0)), uPlate);
  if (cover <= 0.0) return;
  float alpha = min(floor(cover), 255.0);
  vec3 ink = texelFetch(uLut, ivec2(d, 1), 0).rgb;
  fragColor = vec4((paper + floor((ink - paper) * alpha / 256.0)) / 255.0, 1.0);
}`;
  // Media precisión para la malla gruesa (la gráfica la filtra sin extensiones).
  const half = (() => {
    const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
    return v => {
      f32[0] = v; const x = u32[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
      if (e <= 0) return e < -10 ? sign : sign | (((m | 0x800000) >> (1 - e)) + 0x1000) >> 13;
      return e >= 31 ? sign | 0x7c00 : sign | ((e << 10) + ((m + 0x1000) >> 13));
    };
  })();

  let canvas = null, gl = null, failed = false, lost = 0, misses = 0, res = null, maxSide = 4096, fullAt = 0, inits = 0;
  let mixed = false;                        // (solo pruebas: la rejilla en el procesador aunque la gráfica pueda)
  const baked = { screens: new Map(), paper: new Map() };     // id → { tex, at }
  // La sombra con memoria, por cada destino que pinta (visor, foto, grabación): dos texturas que se
  // turnan (la del cuadro anterior y la de este), con la sombra y los bordes.
  const slots = new Map();                                    // estado del destino → { dark: [a, b], turn, frame, at }

  function program(frag) {
    const make = (type, text) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('STAMP: ' + gl.getShaderInfoLog(shader));
      return shader;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('STAMP: ' + gl.getProgramInfoLog(prog));
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(prog, i).name; u[name] = gl.getUniformLocation(prog, name); }
    return { prog, u };
  }
  // Textura sin filtro (se lee punto a punto): las de coma flotante no admiten otro.
  function texture() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  function drop() {
    gl = null; canvas = null; res = null;
    baked.screens.clear(); baked.paper.clear(); slots.clear();
  }
  function init() {
    if (gl) return true;
    if (failed) return false;
    try {
      canvas = document.createElement('canvas');
      canvas.width = 16; canvas.height = 16;
      const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      gl = canvas.getContext('webgl2', opts);
      if (!gl) throw new Error('STAMP: sin WebGL 2');
      // Si el sistema retira la gráfica (pasa al volver de segundo plano), la siguiente vuelta la rehace;
      // mientras, el cuadro va por el procesador. (Un lienzo ya soltado no cuenta.)
      const mine = canvas;
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (mine === canvas) { lost++; drop(); } });
      const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS), tmax = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      maxSide = Math.max(512, Math.min(dims ? Math.min(dims[0], dims[1]) : 4096, tmax || 4096));
      // La sombra en la gráfica pide poder pintar en coma flotante; sin eso, la rejilla se queda en el procesador.
      const floats = !!gl.getExtension('EXT_color_buffer_float');
      res = { main: program(MAIN), screens: program(SCREENS), paper: program(PAPER), grid: floats ? program(GRID) : null,
        gridTex: texture(), lum: texture(), lut: texture(), main2: null, flow: null, noise: null, noiseSeed: -1, fbo: gl.createFramebuffer(), gridFbo: gl.createFramebuffer(), gw: 0, gh: 0, lw: 0, lh: 0, lutKey: '' };
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      inits++;
      return true;
    } catch (error) {
      console.warn(error && error.message || error);
      failed = true;
      release();
      return false;
    }
  }
  // Pinta una textura de work × alto con un programa (talla de pantallas o de papel).
  function bake(prog, w, h, setUniforms) {
    const tex = texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(tex); throw new Error('STAMP: textura de talla incompleta'); }
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.prog);
    setUniforms(prog.u);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return tex;
  }
  // Lo tallado se guarda por tamaño y ajustes; lo que lleva unos segundos sin usarse se suelta
  // (una foto grande deja texturas grandes que el visor no necesita).
  function cached(map, id, now, make) {
    let item = map.get(id);
    if (!item) {
      while (map.size >= 3) { let old = null; for (const [k, v] of map) if (!old || v.at < old[1].at) old = [k, v]; gl.deleteTexture(old[1].tex); map.delete(old[0]); }
      item = { tex: make(), at: now };
      map.set(id, item);
    }
    item.at = now;
    return item.tex;
  }
  function dropSlot(slot) { gl.deleteTexture(slot.dark[0]); gl.deleteTexture(slot.dark[1]); }
  function sweep(now) {
    for (const map of [baked.screens, baked.paper]) for (const [k, v] of map) if (now - v.at > 4000) { gl.deleteTexture(v.tex); map.delete(k); }
    for (const [k, slot] of slots) if (now - slot.at > 4000) { dropSlot(slot); slots.delete(k); }
  }
  function slotFor(state, now) {
    let slot = slots.get(state);
    if (slot && (slot.w !== state.gridW || slot.h !== state.gridH)) { dropSlot(slot); slots.delete(state); slot = null; }
    if (!slot) {
      while (slots.size >= 3) { let old = null; for (const [k, s] of slots) if (!old || s.at < old[1].at) old = [k, s]; dropSlot(old[1]); slots.delete(old[0]); }
      const plane = () => { const tex = texture(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, state.gridW, state.gridH, 0, gl.RG, gl.FLOAT, null); return tex; };
      slot = { w: state.gridW, h: state.gridH, dark: [plane(), plane()], turn: 0, frame: -1, at: now };
      slots.set(state, slot);
    }
    slot.at = now;
    return slot;
  }
  // La sombra y los bordes de este cuadro, calculados en la gráfica a partir de la luminancia de la rejilla.
  function gridPass(job, now) {
    const { state, gridW, gridH } = job;
    const slot = slotFor(state, now);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, res.lum);
    if (res.lw !== gridW || res.lh !== gridH) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gridW, gridH, 0, gl.RED, gl.UNSIGNED_BYTE, state.lum);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gridW, gridH, gl.RED, gl.UNSIGNED_BYTE, state.lum);
    res.lw = gridW; res.lh = gridH;
    const memory = slot.frame === state.frame - 1, prev = slot.dark[slot.turn], next = slot.dark[1 - slot.turn];
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.gridFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, next, 0);
    if (!slot.checked) {
      // (si este aparato no pinta ahí, la rejilla vuelve al procesador y la plancha sigue en la gráfica)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); res.grid = null; throw new Error('STAMP: rejilla incompleta'); }
      slot.checked = true;
    }
    const g = res.grid, u = g.u;
    gl.viewport(0, 0, gridW, gridH);
    gl.useProgram(g.prog);
    bind(0, res.lum, u.uLum); bind(1, prev, u.uPrev);
    gl.uniform2i(u.uGrid, gridW, gridH);
    gl.uniform1f(u.uHi, job.hi);
    gl.uniform1f(u.uSpan, job.span);
    gl.uniform1f(u.uDetail, job.detail);
    gl.uniform1f(u.uGain, job.edgeGain);
    gl.uniform1f(u.uMemory, memory ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    slot.turn = 1 - slot.turn; slot.frame = state.frame;
    return next;
  }
  function screensFor(job, now) {
    const { variant, workW, workH, y0, y1, engrave, seed } = job;
    return cached(baked.screens, [job.variantKey, workW, workH, y1 - y0, engrave, seed].join(':'), now, () => bake(res.screens, workW, workH, u => {
      const pitch = (y1 - y0) / (variant.lines * (0.72 + engrave * 0.56)), angles = [variant.angle, variant.cross, variant.third];
      gl.uniform1ui(u.uSeed, seed >>> 0);
      gl.uniform3fv(u.uCos, angles.map(Math.cos));
      gl.uniform3fv(u.uSin, angles.map(Math.sin));
      gl.uniform3f(u.uSpacing, pitch, pitch * 1.12, pitch * 1.05);
      gl.uniform3f(u.uRough, variant.rough, variant.rough * 0.6, variant.rough * 0.5);
      gl.uniform1f(u.uWobble, variant.wobble);
      gl.uniform1f(u.uWave, variant.wave || 0);
    }));
  }
  function paperFor(job, now) {
    const { palette, paletteKey, workW, workH, paperAmount, variantKey, seed } = job;
    return cached(baked.paper, [paletteKey, workW, workH, paperAmount, variantKey, seed].join(':'), now, () => {
      const fibers = _stampPaperFibers(palette, workW, workH, paperAmount, variantKey, seed);
      const sheet = texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, fibers.canvas);
      fibers.canvas.width = 0; fibers.canvas.height = 0;
      const strength = _stampPaperStrength(paperAmount, variantKey);
      try {
        return bake(res.paper, workW, workH, u => {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, sheet);
          gl.uniform1i(u.uFiber, 0);
          gl.uniform1ui(u.uSeed, seed >>> 0);
          gl.uniform1f(u.uWorkH, workH);
          gl.uniform1f(u.uTone, 5 * strength);
          gl.uniform1f(u.uGrain, 2.2 * strength);
        });
      } finally { gl.deleteTexture(sheet); }
    });
  }
  // Fase 2: la malla gruesa de las fases (filtrada) y una retícula de azar que se repite.
  function phaseTwo(job) {
    if (res.main2 === false) return null;
    if (!res.main2) {
      try { res.main2 = program(MAIN2); } catch (error) { console.warn(error && error.message || error); res.main2 = false; return null; }
      const linear = wrap => { const tex = texture(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return tex; };
      res.flow = linear(gl.CLAMP_TO_EDGE); res.noise = linear(gl.REPEAT);
    }
    const flow = job.flow, n = flow.cols * flow.rows, data = res.flowData && res.flowData.length === 4 * n ? res.flowData : (res.flowData = new Uint16Array(4 * n));
    for (let i = 0; i < n; i++) { data[4 * i] = half(flow.H[0][i]); data[4 * i + 1] = half(flow.H[1][i]); data[4 * i + 2] = half(flow.H[2][i]); data[4 * i + 3] = half(flow.strength[i]); }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, res.flow);
    if (res.flowW !== flow.cols || res.flowH !== flow.rows) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, flow.cols, flow.rows, 0, gl.RGBA, gl.HALF_FLOAT, data); res.flowW = flow.cols; res.flowH = flow.rows; }
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, flow.cols, flow.rows, gl.RGBA, gl.HALF_FLOAT, data);
    if (res.noiseSeed !== job.seed) {
      const lattice = new Uint8Array(256 * 256);
      for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 256; x++, i++) lattice[i] = Math.floor(_stampHash(x, y, job.seed + 201) * 256);
      gl.bindTexture(gl.TEXTURE_2D, res.noise);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, lattice);
      res.noiseSeed = job.seed;
    }
    return res.main2;
  }
  function bind(unit, tex, location) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(location, unit);
  }

  // ¿Puede pintar la gráfica este tamaño? Y, si puede, ¿calcula ella también la rejilla?
  // null: este cuadro va entero por el procesador.
  function plan(workW, workH) {
    if (!init() || workW + GUARD > maxSide || workH + GUARD > maxSide) return null;
    return { grid: !!res.grid && !mixed };
  }
  function draw(job, targetCtx) {
    if (!gl || !res) return false;
    const { state, workW, workH, gridW, gridH } = job;
    const needW = workW + GUARD, needH = workH + GUARD;
    try {
      const now = performance.now();
      // El lienzo crece cuando hace falta (una foto grande) y vuelve al tamaño del visor cuando lo
      // grande lleva unos segundos sin pedirse; si visor y grabación se turnan, no se rehace en cada cuadro.
      if (canvas.width < needW || canvas.height < needH) { canvas.width = Math.max(canvas.width, needW); canvas.height = Math.max(canvas.height, needH); }
      if (needW >= canvas.width * 0.8 && needH >= canvas.height * 0.8) fullAt = now;
      else if (now - fullAt > 3000) { canvas.width = needW; canvas.height = needH; fullAt = now; }
      const main2 = job.flow ? phaseTwo(job) : null;
      const screens = main2 ? null : screensFor(job, now), paper = paperFor(job, now);
      // La rejilla de este cuadro: la calcula la gráfica o se sube la del procesador (sombra en coma
      // flotante, tal cual, y bordes, en dos canales).
      let grid;
      if (job.gpuGrid) grid = gridPass(job, now);
      else {
        const n = gridW * gridH, pair = res.pair && res.pair.length === 2 * n ? res.pair : (res.pair = new Float32Array(2 * n));
        for (let i = 0, k = 0; i < n; i++, k += 2) { pair[k] = state.dark[i]; pair[k + 1] = state.edge[i]; }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, res.gridTex);
        if (res.gw !== gridW || res.gh !== gridH) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, gridW, gridH, 0, gl.RG, gl.FLOAT, pair);
        else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gridW, gridH, gl.RG, gl.FLOAT, pair);
        res.gw = gridW; res.gh = gridH;
        grid = res.gridTex;
      }
      // La tabla de tonos: umbrales de las tres pantallas y del perfilado, y el color de la tinta.
      if (res.lutKey !== job.tablesKey) {
        const lut = new Float32Array(256 * 2 * 4);
        for (let v = 0; v < 256; v++) {
          lut.set([state.t1[v], state.t2[v], state.t3[v], state.contour[v]], v * 4);
          lut.set([state.inkR[v], state.inkG[v], state.inkB[v], 0], 1024 + v * 4);
        }
        gl.bindTexture(gl.TEXTURE_2D, res.lut);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 2, 0, gl.RGBA, gl.FLOAT, lut);
        res.lutKey = job.tablesKey;
      }
      // La plancha, en la esquina inferior izquierda del lienzo, con el borde repetido alrededor.
      const main = main2 || res.main, u = main.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, needW, needH);
      gl.useProgram(main.prog);
      if (main2) {
        const f = job.flow, v = job.variant;
        bind(0, grid, u.uGridTex); bind(1, res.lut, u.uLut); bind(2, paper, u.uPaper); bind(3, res.flow, u.uFlow); bind(4, res.noise, u.uNoise);
        gl.uniform2f(u.uFlowSize, f.cols, f.rows);
        gl.uniform2f(u.uN1, Math.cos(f.base), Math.sin(f.base));
        gl.uniform2f(u.uN2, Math.cos(f.base + f.lozenge), Math.sin(f.base + f.lozenge));
        gl.uniform2f(u.uT1, Math.cos(f.a0), Math.sin(f.a0));
        gl.uniform3f(u.uPitch, f.pitch, f.pitch2, f.dash);
        gl.uniform1f(u.uWobble, v.wobble); gl.uniform1f(u.uWave, v.wave || 0); gl.uniform1f(u.uRough, v.rough);
        gl.uniform1ui(u.uSeed, job.seed >>> 0);
      } else { bind(0, grid, u.uGridTex); bind(1, res.lut, u.uLut); bind(2, screens, u.uScreen); bind(3, paper, u.uPaper); }
      gl.uniform2i(u.uWork, workW, workH);
      gl.uniform2i(u.uGrid, gridW, gridH);
      gl.uniform4i(u.uWin, job.x0, job.y0, job.x1, job.y1);
      gl.uniform1f(u.uSharp, job.sharp);
      gl.uniform1f(u.uPlate, job.variant.plate);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.activeTexture(gl.TEXTURE0);
      if (gl.isContextLost()) return false;
      _stampPresent(targetCtx, canvas, 0, canvas.height - workH, workW, workH, job.outW, job.outH);
      sweep(now);
      misses = 0;
      return true;
    } catch (error) {
      // Un tropiezo suelto: ese cuadro va por el procesador. Si se repite, la gráfica se deja.
      console.warn(error && error.message || error);
      if (++misses >= 3) { failed = true; release(); }
      return false;
    }
  }

  // Soltar la gráfica cuando la cámara deja de usarse.
  function release() {
    const old = canvas, ctx = gl;
    drop();
    if (!ctx) return;
    try { const ext = ctx.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (_) {}
    if (old) { old.width = 1; old.height = 1; }
  }
  // (solo pruebas) El sistema retira la gráfica: se pierde el contexto como al volver de segundo plano.
  function lose() {
    const ext = gl && gl.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    return true;
  }
  return {
    plan, draw, release, lose,
    mix: on => { mixed = !!on; },
    state: () => ({ ready: !!gl, failed, lost, inits, gridOnGpu: !!(res && res.grid) && !mixed, phaseTwo: !!(res && res.main2), canvas: canvas ? [canvas.width, canvas.height] : null,
      baked: [baked.screens.size, baked.paper.size], slots: slots.size }),
  };
})();
if (typeof window !== 'undefined') {
  window.flipStamp = {
    release: () => _stampRelease(),
    state: () => ({ ..._stampGL.state(), ..._stampStats, objects: _stampObjects.size }),
    lose: () => _stampGL.lose(),
    // (solo pruebas) 'cpu' fuerza la ruta del procesador; 'mixta', la plancha en la gráfica con la
    // rejilla en el procesador (lo que pasa sin coma flotante); 'gpu' vuelve a la de fábrica.
    ruta: which => { _stampForceCpu = which === 'cpu'; _stampGL.mix(which === 'mixta'); return _stampForceCpu ? 'cpu' : which === 'mixta' ? 'mixta' : 'gpu'; },
    // (solo pruebas) el buril que sigue la forma; de fábrica, lo que diga STAMP_BURIL_FORMA.
    buril: on => { _stampBuril = on === undefined ? STAMP_BURIL_FORMA : !!on; return _stampBuril; },
    // (solo pruebas) el grabado clásico en vez de la estampilla; de fábrica, STAMP_BURIL_CLASICO.
    clasico: on => { _stampClasico = on === undefined ? STAMP_BURIL_CLASICO : !!on; return _stampClasico; },
  };
}

const _stampStates = new WeakMap();
function _stampState(targetCtx, gridW, gridH, workW, workH) {
  let state = _stampStates.get(targetCtx);
  if (!state || state.gridW !== gridW || state.gridH !== gridH || state.workW !== workW || state.workH !== workH) {
    const canvas = (w, h, read) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c.getContext('2d', read ? { willReadFrequently: true } : undefined);
    };
    state = {
      gridW, gridH, workW, workH,
      // La plancha en el procesador (ink, inkImage, ink32) solo se arma si hace falta: con gráfica no se usa.
      sample: canvas(gridW, gridH, true), ink: null, inkImage: null, ink32: null,
      // (la luminancia es entera, 0–255: en un byte cabe tal cual y así se sube a la gráfica)
      lum: new Uint8Array(gridW * gridH), blur: new Float32Array(gridW * gridH), dark: new Float32Array(gridW * gridH),
      edge: new Uint8Array(gridW * gridH), hist: new Uint32Array(256),
      // Dos filas de la rejilla ya interpoladas en horizontal; el bucle solo mezcla en vertical.
      rowA: new Uint8Array(workW), rowB: new Uint8Array(workW), edgeA: new Uint8Array(workW), edgeB: new Uint8Array(workW),
      column: new Uint16Array(workW), weight: new Uint8Array(workW),
      t1: new Int16Array(256), t2: new Int16Array(256), t3: new Int16Array(256), contour: new Int16Array(256),
      inkR: new Uint8Array(256), inkG: new Uint8Array(256), inkB: new Uint8Array(256),
      // frame cuenta los cuadros pintados; darkFrame, el último cuya sombra calculó el procesador (su
      // memoria vale solo si es la del cuadro anterior: si entretanto pintó la gráfica, empieza de nuevo).
      lo: 0, hi: 255, primed: false, frame: 0, darkFrame: -1,
    };
    // Si el estado se rehace (otro tamaño), la plancha vieja del procesador se suelta ya.
    const old = _stampStates.get(targetCtx);
    if (old && old.ink) { old.ink.canvas.width = 0; old.ink.canvas.height = 0; }
    _stampStates.set(targetCtx, state);
  }
  return state;
}

function _renderStampCore(source, srcW, srcH, targetCtx, mirror, options = {}) {
  // v136: la estampilla (estampilla.js); el grabado de abajo, solo con STAMP_BURIL_CLASICO.
  if (!_stampClasico && typeof flipEstampilla !== 'undefined' && flipEstampilla) {
    flipEstampilla.render(source, srcW, srcH, targetCtx, mirror, { outW: options.outW, outH: options.outH, variant: renderVariant() });
    return;
  }
  const started = performance.now();
  const outW = Math.max(1, Math.round(options.outW || targetCtx.canvas?.width || OUT_W));
  const outH = Math.max(1, Math.round(options.outH || targetCtx.canvas?.height || OUT_H));
  const gridW = STAMP_GRID_W, gridH = Math.max(32, Math.round(STAMP_GRID_W * outH / outW));
  const workW = Math.max(64, Math.round(outW * STAMP_WORK_SCALE)), workH = Math.max(64, Math.round(outH * STAMP_WORK_SCALE));
  const state = _stampState(targetCtx, gridW, gridH, workW, workH);
  const variantKey = STAMP_VARIANTS[renderVariant()] ? renderVariant() : 'ENGR';
  const variant = STAMP_VARIANTS[variantKey];
  const palette = _getStampPalette();
  const engrave = stampEngraveVal / 100, inkAmount = stampInkVal / 100, detail = stampDetailVal / 100, paperAmount = stampPaperVal / 100;
  const seed = (_camEngineCore.sessionSeed || 0) >>> 0;
  const frameOn = stampFrameMode === 'ON';
  const layout = frameOn ? STAMP_LAYOUT[variantKey] : { l: 0, r: 0, t: 0, b: 0 };
  // (la ventana, dentro del papel del sello, que con marco deja la mesa alrededor)
  const sheet = _stampPaperRect(workW, workH, frameOn), unit = Math.min(sheet.w, sheet.h) / 100;
  const x0 = Math.round(sheet.x + layout.l * unit), y0 = Math.round(sheet.y + layout.t * unit);
  const x1 = Math.round(sheet.x + sheet.w - layout.r * unit), y1 = Math.round(sheet.y + sheet.h - layout.b * unit);

  // 1 · Escena → luminancia en la rejilla de tono.
  const pen = state.sample;
  const [sx, sy, sw, sh] = cropCoordsForDims(srcW, srcH, gridW, gridH);
  pen.save();
  pen.imageSmoothingEnabled = true;
  if (mirror) { pen.translate(gridW, 0); pen.scale(-1, 1); }
  pen.drawImage(source, sx, sy, sw, sh, 0, 0, gridW, gridH);
  pen.restore();
  const src = pen.getImageData(0, 0, gridW, gridH).data;
  const { lum, hist } = state;
  const n = gridW * gridH;
  hist.fill(0);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const l = (src[i] * 77 + src[i + 1] * 150 + src[i + 2] * 29) >> 8;
    lum[p] = l; hist[l]++;
  }
  // 2 · Niveles: el negro de la escena llega a la tinta plena; el blanco se ancla al papel.
  let acc = 0, p2 = 0, p98 = 255;
  while (p2 < 255 && (acc += hist[p2]) < n * 0.02) p2++;
  acc = 0;
  while (p98 > 0 && (acc += hist[p98]) < n * 0.02) p98--;
  const lo = p2 * 0.6, hi = p98 + (255 - p98) * 0.55;
  if (!state.primed) { state.lo = lo; state.hi = hi; }
  else { state.lo += (lo - state.lo) * 0.2; state.hi += (hi - state.hi) * 0.2; }
  const span = Math.max(72, state.hi - state.lo);
  state.primed = true;
  state.frame++;
  // 3 · Sombra por punto y bordes: en la gráfica si puede hacerlo; si no, aquí.
  const edgeGain = 1.5 + detail * 1.6;
  const plan = _stampForceCpu ? null : _stampGL.plan(workW, workH);
  const gpuGrid = !!(plan && plan.grid);
  if (!gpuGrid) _stampDarkCpu(state, detail, span, edgeGain);
  const gridMs = performance.now() - started;

  // 4 · Umbrales de la variante: cuánta tinta pide cada tono en cada pantalla y su color.
  const { t1, t2, t3, inkR, inkG, inkB, contour } = state;
  const load = 0.82 + inkAmount * 0.42;
  for (let v = 0; v < 256; v++) {
    const d = v / 255;
    // Reserva del blanco: por debajo del 6 % de sombra no se entinta nada.
    const c1 = d < 0.06 ? 0 : Math.min(variant.c1, (d - 0.06) / 0.94 * 1.2 * load);
    t1[v] = d >= variant.solid ? 600 : c1 <= 0 ? -600 : Math.round(c1 * 255);
    const c2 = d < variant.crossAt ? 0 : Math.min(0.7, (d - variant.crossAt) / (1 - variant.crossAt) * 0.75 * load);
    t2[v] = c2 <= 0 ? -600 : Math.round(c2 * 255);
    const c3 = d < variant.thirdAt ? 0 : Math.min(0.6, (d - variant.thirdAt) / (1 - variant.thirdAt) * 0.6 * load);
    t3[v] = c3 <= 0 ? -600 : Math.round(c3 * 255);
    const mix = Math.min(1, d * 1.15);
    inkR[v] = palette.ink[0] + (palette.deep[0] - palette.ink[0]) * mix;
    inkG[v] = palette.ink[1] + (palette.deep[1] - palette.ink[1]) * mix;
    inkB[v] = palette.ink[2] + (palette.deep[2] - palette.ink[2]) * mix;
    const e = (v - 70) / 90;
    contour[v] = e <= 0 ? 0 : Math.min(235, e * e * (3 - 2 * Math.min(1, e)) * 235 * variant.contour);
  }
  // Separación de las líneas principales, en puntos de trabajo (la misma con que se tallan las pantallas).
  const pitch = (y1 - y0) / (variant.lines * (0.72 + engrave * 0.56));
  const sharp = pitch * 0.5 * variant.soft;

  // 5 · Entintar la plancha: en la gráfica si la hay; si no (o si se pierde a media vuelta), aquí.
  //     Con el buril que sigue la forma (fase 2, solo en la gráfica), antes su dirección y sus fases.
  const flow = _stampBuril && plan ? _stampFlow(state, variant, x1 - x0, y1 - y0, pitch) : null;
  const job = { state, variantKey, variant, palette, paletteKey: stampPaletteMode, engrave, paperAmount, seed,
    workW, workH, gridW, gridH, x0, y0, x1, y1, sharp, outW, outH, tablesKey: [variantKey, stampPaletteMode, inkAmount].join(':'),
    gpuGrid, hi: state.hi, span, detail, edgeGain, flow };
  const viaGpu = !!plan && _stampGL.draw(job, targetCtx);
  if (!viaGpu) {
    if (gpuGrid) _stampDarkCpu(state, detail, span, edgeGain);
    _stampInkCpu(job, targetCtx);
  }
  // 6 · El sello como objeto: marco, papel viejo, tinta gastada y, con marco, dentado, mesa y matasellos.
  //     Hecho una vez por tamaño y ajustes (las dos rutas componen el mismo): aquí solo se compone.
  const objectStart = performance.now();
  FlipSello.compose(targetCtx, _stampObject(variantKey, stampPaletteMode, palette, outW, outH, seed, frameOn, !options.outW), outW, outH);
  _stampStats.msObject = performance.now() - objectStart;
  const ms = performance.now() - started;
  _stampStats.frames++;
  _stampStats.via = viaGpu ? (gpuGrid ? 'gpu' : 'gpu+rejilla') : 'cpu';
  _stampStats.buril = !!(viaGpu && flow && _stampGL.state().phaseTwo);
  _stampStats.ms = ms; _stampStats.msGrid = gridMs;
  _stampStats.msAvg = _stampStats.msAvg ? _stampStats.msAvg * 0.9 + ms * 0.1 : ms;
  _stampStats.work = [workW, workH]; _stampStats.out = [outW, outH];
}

// Sombra por punto, con memoria donde la escena no se mueve (la línea no tiembla con el ruido), y
// fuerza de los bordes, en la rejilla. La memoria es la del cuadro anterior si lo calculó también el
// procesador; si no (primer cuadro, o venía pintando la gráfica), se empieza sin ella.
function _stampDarkCpu(state, detail, span, edgeGain) {
  const { gridW, gridH, lum, blur, dark, edge: edges } = state;
  const memory = state.darkFrame === state.frame - 1;
  state.darkFrame = state.frame;
  for (let y = 0, p = 0; y < gridH; y++) {
    const up = (y > 0 ? y - 1 : y) * gridW, dn = (y < gridH - 1 ? y + 1 : y) * gridW, row = y * gridW;
    for (let x = 0; x < gridW; x++, p++) {
      const xl = x > 0 ? x - 1 : x, xr = x < gridW - 1 ? x + 1 : x;
      blur[p] = (lum[up + xl] + lum[up + x] + lum[up + xr] + lum[row + xl] + lum[p] + lum[row + xr] + lum[dn + xl] + lum[dn + x] + lum[dn + xr]) / 9;
    }
  }
  for (let y = 0, p = 0; y < gridH; y++) {
    const up = (y > 0 ? y - 1 : y) * gridW, dn = (y < gridH - 1 ? y + 1 : y) * gridW, row = y * gridW;
    for (let x = 0; x < gridW; x++, p++) {
      const gx = blur[row + (x < gridW - 1 ? x + 1 : x)] - blur[row + (x > 0 ? x - 1 : x)];
      const gy = blur[dn + x] - blur[up + x];
      const edge = (gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy);
      const local = lum[p] * (0.45 + detail * 0.4) + blur[p] * (0.55 - detail * 0.4);
      let d = (state.hi - local) / span;
      d = d <= 0 ? 0 : d >= 1 ? 255 : Math.pow(d, 0.9) * 255;
      if (memory) { const delta = d - dark[p]; d = dark[p] + delta * (delta > 26 || delta < -26 ? 1 : 0.5); }
      dark[p] = d;
      edges[p] = Math.min(255, edge * edgeGain);
    }
  }
}

// ── Fase 2 · el buril que sigue la forma (APAGADA de fábrica) ───────────────────────────
// El grabador no tira rayas rectas sobre un retrato: la talla corre a lo largo de la forma. Aquí:
//   · la dirección sale del tensor de estructura de la imagen (gradientes de la rejilla, sus
//     productos promediados y suavizados en una malla gruesa de 32 columnas, y con memoria en el
//     tiempo): la talla corre por la tangente donde la forma es clara y vuelve al ángulo de la
//     variante donde la imagen es lisa;
//   · cada familia de líneas es una fase cuyo gradiente apunta a la normal de esa dirección; la fase
//     se obtiene por mínimos cuadrados (Gauss-Seidel sobre la malla gruesa, partiendo de la del cuadro
//     anterior), así las líneas se curvan sin romperse y se juntan o se abren donde la forma lo pide;
//   · las tallas cruzan a 40° de las principales (rombo) y se cuentan con la misma fase;
//   · una tercera fase a lo largo de la línea sirve para cortarla en las luces: trazos y puntos.
// En la gráfica, el grosor del surco sigue saliendo de la tabla de tonos (como en la fase 1); en las
// sombras más hondas entra un punto en el centro de cada rombo, y el papel y el perfilado no cambian.
// Sin gráfica, el sello sigue en la fase 1.
const STAMP_BURIL_FORMA = false;
let _stampBuril = STAMP_BURIL_FORMA;        // (solo pruebas: flipStamp.buril(true), para la hoja de comparación)
const STAMP_FLOW_COLS = 32;
const STAMP_LOZENGE = 40 * Math.PI / 180;   // ángulo entre tallas y contratallas
// La dirección de la forma sobre la malla gruesa y las tres fases (principal, cruzada y a lo largo).
function _stampFlow(state, variant, spanX, spanY, pitch) {
  const { gridW, gridH, lum } = state;
  const cols = STAMP_FLOW_COLS, rows = Math.max(3, Math.round(cols * spanY / spanX)), n = cols * rows;
  const bw = gridW >> 2, bh = Math.ceil(gridH / 4);
  let flow = state.flow;
  if (!flow || flow.cols !== cols || flow.rows !== rows || flow.bw !== bw || flow.bh !== bh) {
    flow = state.flow = { cols, rows, bw, bh, block: new Float32Array(bw * bh),
      J: new Float32Array(3 * n), raw: new Float32Array(3 * n), tmp: new Float32Array(3 * n), weight: new Float32Array(n), local: new Float32Array(n), form: new Float32Array(n),
      f: new Float32Array(6 * n), H: [new Float32Array(n), new Float32Array(n), new Float32Array(n)], strength: new Float32Array(n), frame: -1,
      ex: new Float32Array(n), ey: new Float32Array(n), inv: new Float32Array(n), wx: new Float32Array(n), wy: new Float32Array(n) };
  }
  const memory = flow.frame === state.frame - 1;
  flow.frame = state.frame;
  // 1 · Medias de 4 × 4 de la rejilla y su gradiente; sus productos, promediados en cada celda.
  const { block, raw, tmp, weight, J } = flow;
  block.fill(0);
  for (let y = 0; y < gridH; y++) {
    const by = (y >> 2) * bw;
    for (let bx = 0, i = y * gridW; bx < bw; bx++, i += 4) block[by + bx] += lum[i] + lum[i + 1] + lum[i + 2] + lum[i + 3];
  }
  for (let by = 0; by < bh; by++) { const k = 1 / (4 * Math.min(4, gridH - 4 * by)); for (let bx = 0; bx < bw; bx++) block[by * bw + bx] *= k; }
  // (la dirección se mide en puntos de trabajo, que guardan la proporción de la ventana; la fuerza, en
  //  puntos de la rejilla, que no dependen del tamaño de salida: así la foto en alta se curva como el visor)
  const sx = spanX / bw, sy = spanY / bh, unit = spanX / gridW;
  raw.fill(0); weight.fill(0);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const xl = x > 0 ? x - 1 : x, xr = x < bw - 1 ? x + 1 : x, yu = y > 0 ? y - 1 : y, yd = y < bh - 1 ? y + 1 : y;
    const gx = unit * (block[y * bw + xr] - block[y * bw + xl]) / ((xr - xl) * sx || 1), gy = unit * (block[yd * bw + x] - block[yu * bw + x]) / ((yd - yu) * sy || 1);
    const c = Math.min(rows - 1, Math.floor((y + 0.5) * rows / bh)) * cols + Math.min(cols - 1, Math.floor((x + 0.5) * cols / bw));
    raw[3 * c] += gx * gx; raw[3 * c + 1] += gx * gy; raw[3 * c + 2] += gy * gy; weight[c]++;
  }
  // (la fuerza de la forma en cada celda, sin suavizar: decide dónde la talla puede curvarse)
  const { local, form } = flow;
  for (let c = 0; c < n; c++) {
    const w = weight[c] || 1; raw[3 * c] /= w; raw[3 * c + 1] /= w; raw[3 * c + 2] /= w;
    const e = Math.sqrt(raw[3 * c] + raw[3 * c + 2]);
    local[c] = memory ? local[c] + (e - local[c]) * 0.25 : e;
  }
  // 2 · Suavizado gaussiano del tensor (σ ≈ 1,6 celdas: un 5 % del ancho), separable, y memoria en el tiempo.
  const K = [1, 0.823, 0.458, 0.173, 0.044], R = K.length - 1;
  const blur = (from, to, dx, dy) => {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let a = 0, b = 0, d = 0, w = 0;
      for (let k = -R; k <= R; k++) {
        const xx = Math.max(0, Math.min(cols - 1, x + k * dx)), yy = Math.max(0, Math.min(rows - 1, y + k * dy)), i = 3 * (yy * cols + xx), kw = K[k < 0 ? -k : k];
        a += from[i] * kw; b += from[i + 1] * kw; d += from[i + 2] * kw; w += kw;
      }
      const o = 3 * (y * cols + x);
      to[o] = a / w; to[o + 1] = b / w; to[o + 2] = d / w;
    }
  };
  blur(raw, tmp, 1, 0);
  blur(tmp, raw, 0, 1);
  if (memory) for (let i = 0; i < 3 * n; i++) J[i] += (raw[i] - J[i]) * 0.25;
  else J.set(raw);
  // 3 · Normal de cada familia: la del ángulo de la variante, girada hacia la normal de la forma (la
  //     dirección del gradiente dominante) tanto como la forma es clara. Más allá de 72° de giro el
  //     efecto se apaga hasta 90°: la orientación de una línea no tiene sentido y así no hay saltos.
  const a0 = variant.angle, cross = variant.cross - variant.angle, side = Math.atan2(Math.sin(2 * cross), Math.cos(2 * cross)) >= 0 ? 1 : -1;
  const base = a0 + Math.PI / 2, lozenge = side * STAMP_LOZENGE;
  const pitch2 = pitch * 1.12, dash = pitch * 2.6;
  const { f, strength } = flow;
  const turnFull = 72 * Math.PI / 180, turnZero = Math.PI / 2;
  for (let c = 0; c < n; c++) {
    const jxx = J[3 * c], jxy = J[3 * c + 1], jyy = J[3 * c + 2];
    const tr = jxx + jyy, root = Math.sqrt((jxx - jyy) * (jxx - jyy) + 4 * jxy * jxy);
    const coherence = tr > 1e-6 ? root / tr : 0;            // (λ1 − λ2) / (λ1 + λ2)
    const energy = Math.sqrt(Math.max(0, (tr + root) / 2)); // fuerza del gradiente dominante, en tono por punto de la rejilla
    const e = Math.min(1, Math.max(0, (energy - 0.3) / 1.55));
    const s = Math.sqrt(coherence) * e * e * (3 - 2 * e);
    strength[c] = s;
    const theta = 0.5 * Math.atan2(2 * jxy, jxx - jyy);     // dirección del gradiente dominante
    let delta = theta - base; delta -= Math.PI * Math.round(delta / Math.PI);
    const ad = Math.abs(delta), fade = ad <= turnFull ? 1 : 1 - (t => t * t * (3 - 2 * t))(Math.min(1, (ad - turnFull) / (turnZero - turnFull)));
    const turn = delta * s * fade, nu = base + turn;
    // gradiente buscado de la corrección de cada fase (fase = recta de la variante + corrección)
    f[6 * c] = (Math.cos(nu) - Math.cos(base)) / pitch; f[6 * c + 1] = (Math.sin(nu) - Math.sin(base)) / pitch;
    f[6 * c + 2] = (Math.cos(nu + lozenge) - Math.cos(base + lozenge)) / pitch2; f[6 * c + 3] = (Math.sin(nu + lozenge) - Math.sin(base + lozenge)) / pitch2;
    f[6 * c + 4] = (Math.cos(nu - Math.PI / 2) - Math.cos(a0)) / dash; f[6 * c + 5] = (Math.sin(nu - Math.PI / 2) - Math.sin(a0)) / dash;
  }
  // 4 · Cada corrección por mínimos cuadrados (Gauss-Seidel con sobrerrelajación). Cada celda se ata
  //     a sus vecinas según cuánta forma tienen las dos —la figura y el fondo son dos sistemas de
  //     líneas que se encuentran en el contorno, como en la plancha— y el fondo liso se ancla a cero:
  //     sigue con su rayado recto, sin halo alrededor de la figura, y no resbala con lo que se mueve.
  const { ex, ey, inv, wx, wy } = flow;
  for (let c = 0; c < n; c++) { const g = Math.min(1, Math.max(0, (local[c] - 0.26) / 1.3)); form[c] = g * g * (3 - 2 * g); }
  for (let y = 0, c = 0; y < rows; y++) for (let x = 0; x < cols; x++, c++) {
    wx[c] = x < cols - 1 ? 0.25 + Math.min(form[c], form[c + 1]) : 0;
    wy[c] = y < rows - 1 ? 0.25 + Math.min(form[c], form[c + cols]) : 0;
  }
  for (let y = 0, c = 0; y < rows; y++) for (let x = 0; x < cols; x++, c++) {
    const anchor = 0.0005 + 3 * (1 - form[c]) ** 2;
    inv[c] = 1 / (wx[c] + (x > 0 ? wx[c - 1] : 0) + wy[c] + (y > 0 ? wy[c - cols] : 0) + anchor);
  }
  // (sin memoria —la foto, o el primer cuadro— se parte de cero y se itera más, con más relajación)
  const hx = spanX / cols, hy = spanY / rows, omega = memory ? 1.5 : 1.85, iterations = memory ? 8 : 90;
  for (let fam = 0; fam < 3; fam++) {
    const H = flow.H[fam], o = 2 * fam;
    if (!memory) H.fill(0);
    // salto buscado de la corrección entre cada celda y su vecina de la derecha (ex) y de abajo (ey)
    for (let i = 0; i < n; i++) {
      ex[i] = (i + 1) % cols ? hx * (f[6 * i + o] + f[6 * (i + 1) + o]) / 2 : 0;
      ey[i] = i + cols < n ? hy * (f[6 * i + o + 1] + f[6 * (i + cols) + o + 1]) / 2 : 0;
    }
    for (let it = 0; it < iterations; it++) {
      for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
        let sum = 0;
        if (x > 0) sum += wx[i - 1] * (H[i - 1] + ex[i - 1]);
        if (x < cols - 1) sum += wx[i] * (H[i + 1] - ex[i]);
        if (y > 0) sum += wy[i - cols] * (H[i - cols] + ey[i - cols]);
        if (y < rows - 1) sum += wy[i] * (H[i + cols] - ey[i]);
        H[i] += omega * (sum * inv[i] - H[i]);
      }
    }
  }
  return { cols, rows, H: flow.H, strength, pitch, pitch2, dash, base, lozenge, a0 };
}

// La plancha entintada en el procesador: la ruta de siempre, y el respaldo sin gráfica.
function _stampInkCpu(job, targetCtx) {
  const { state, variantKey, variant, palette, paletteKey, engrave, paperAmount, seed, workW, workH, gridW, gridH, x0, y0, x1, y1, sharp, outW, outH } = job;
  if (!state.ink) {
    const c = document.createElement('canvas');
    c.width = workW; c.height = workH;
    state.ink = c.getContext('2d');
    state.inkImage = new ImageData(workW, workH);
    state.ink32 = new Uint32Array(state.inkImage.data.buffer);
  }
  const { dark, edge: edges } = state;
  // La sombra se amplía a la resolución de trabajo por interpolación bilineal, sin canvas
  // intermedio ni lecturas: cada columna de trabajo conoce su celda y su peso.
  const { rowA, rowB, edgeA, edgeB, column, weight } = state;
  const spanX = x1 - x0, spanY = y1 - y0;
  for (let x = x0; x < x1; x++) {
    const g = Math.max(0, Math.min(gridW - 1.001, (x - x0 + 0.5) / spanX * gridW - 0.5));
    column[x] = g | 0; weight[x] = Math.round((g - (g | 0)) * 255);
  }
  const fillRow = (row, shadeOut, edgeOut) => {
    const base = row * gridW;
    for (let x = x0; x < x1; x++) {
      const c = base + column[x], w = weight[x];
      shadeOut[x] = (dark[c] * (255 - w) + dark[c + 1] * w) / 255;
      edgeOut[x] = (edges[c] * (255 - w) + edges[c + 1] * w) >> 8;
    }
  };
  let loadedRow = -2;

  // Pantallas y papel de la variante (se calculan una vez por tamaño y se guardan).
  const screens = _stampScreens(variantKey, variant, workW, workH, y1 - y0, engrave, seed);
  const paper = _stampPaper(paletteKey, palette, workW, workH, paperAmount, variantKey, seed);
  const { t1, t2, t3, inkR, inkG, inkB, contour } = state;
  const { s1, s2, s3 } = screens;
  const out = state.ink32;
  out.set(paper);
  const plate = variant.plate;
  let upper = rowA, lower = rowB, upperEdge = edgeA, lowerEdge = edgeB;
  for (let y = y0; y < y1; y++) {
    const gy = Math.max(0, Math.min(gridH - 1.001, (y - y0 + 0.5) / spanY * gridH - 0.5));
    const row = gy | 0, wy = Math.round((gy - row) * 255);
    if (row !== loadedRow) {
      // Al bajar una fila, la inferior pasa a ser la superior y solo se interpola la nueva.
      if (row === loadedRow + 1) {
        const swapShade = upper; upper = lower; lower = swapShade;
        const swapEdge = upperEdge; upperEdge = lowerEdge; lowerEdge = swapEdge;
      } else fillRow(row, upper, upperEdge);
      fillRow(row + 1, lower, lowerEdge);
      loadedRow = row;
    }
    let p = y * workW + x0;
    for (let x = x0; x < x1; x++, p++) {
      const d = (upper[x] * (255 - wy) + lower[x] * wy) >> 8;
      let m = t1[d] - s1[p];
      const m2 = t2[d] - s2[p]; if (m2 > m) m = m2;
      const m3 = t3[d] - s3[p]; if (m3 > m) m = m3;
      let cover = 128 + m * sharp;
      // El perfilado solo carga tinta del lado oscuro del borde: no engorda la forma hacia la luz.
      const line = (contour[(upperEdge[x] * (255 - wy) + lowerEdge[x] * wy) >> 8] * d) >> 7; if (line > cover) cover = line;
      if (cover < plate) cover = plate;
      if (cover <= 0) continue;
      const a = cover >= 255 ? 255 : cover | 0;
      const base = paper[p], pr = base & 255, pg = (base >> 8) & 255, pb = (base >> 16) & 255;
      out[p] = 0xff000000 | ((pb + (((inkB[d] - pb) * a) >> 8)) << 16) | ((pg + (((inkG[d] - pg) * a) >> 8)) << 8) | (pr + (((inkR[d] - pr) * a) >> 8));
    }
  }
  state.ink.putImageData(state.inkImage, 0, 0);
  _stampPresent(targetCtx, state.ink.canvas, 0, 0, workW, workH, outW, outH);
}
// La plancha (a resolución de trabajo) se amplía al tamaño de salida. Las dos rutas pasan por aquí:
// mismo filtro de ampliación, así que la gráfica y el procesador dan la misma imagen.
function _stampPresent(targetCtx, image, sx, sy, sw, sh, outW, outH) {
  targetCtx.save();
  targetCtx.globalAlpha = 1;
  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.filter = 'none';
  targetCtx.imageSmoothingEnabled = true;
  try { targetCtx.imageSmoothingQuality = 'high'; } catch (_) {}
  targetCtx.drawImage(image, sx, sy, sw, sh, 0, 0, outW, outH);
  targetCtx.restore();
}
function renderStamp(source, srcW, srcH, targetCtx, mirror, options = {}) {
  _renderStampCore(source, srcW, srcH, targetCtx, mirror, options);
}
