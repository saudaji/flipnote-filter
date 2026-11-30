// FLIP · TRAZO: dibujar con el dedo dentro de ESTUDIO (CAPAS) con las texturas de las cámaras.
//
// Es una capa más de CAPAS («+ CAPA TRAZO»): convive con las otras —se sube, se baja, se apaga y se
// quita igual que ellas— y cada trazo es un objeto suyo que se mueve, se borra y se deshace. Con la
// capa abierta (su tecla ✎) el dedo dibuja sobre el visor; cerrada, el visor vuelve a ser de las demás.
// Como es un paso de la cadena, lo que va debajo (la cámara, la foto, otras capas) se ve a través
// del dibujo, y una capa de cámara puesta encima le pasa su textura a todo.
//
// Los pinceles son texturas de las cámaras de FLIP:
//   NEÓN     el hilo de fósforo del osciloscopio (OSCAM): fino, con halo, con el pulso de la mano (el
//            trazo hierve: cuatro dibujos que se turnan) y el color que se corre a lo largo del hilo.
//            Con relleno, rayas verticales temblorosas dentro del contorno.
//   PUNTOS   las cuentas de la pantalla de puntos (MATRIZ): puntos sueltos a lo largo del trazo, de
//            tonos vecinos, que titilan. Fino es un contorno punteado; grueso, cuentas de colores.
//   TRAMA    el tramado ordenado de DSI (su matriz de Bayer de 8 × 8, leída tal cual) sobre una rejilla
//            de puntos redondos, con el resplandor de color difuminado alrededor y dos tonos que se
//            funden: la mancha de semitono. El borde titila.
//   SECO     el barrido de líneas del tubo (VFD · CRT): pincel seco con el rayado horizontal a la
//            vista y las rayas rotas, que saltan.
//   CUADROS  los diodos de la matriz: cuadritos con su rejilla de puntos, en fila o en bloque; el color
//            corre por la fila y alguno se apaga.
//   VENTANA  el portal de CÁMARA traído a ESTUDIO: la forma recorta la imagen de abajo (con lo que le
//            hayan hecho las capas anteriores) sobre el fondo negro de la capa.
// Con RELLENO el trazo se cierra y la textura llena la forma. Un toque deja una marca chica (un
// rombo, un punto, una mancha redonda, un brochazo, un cuadrito).
//
// Todo lo que se mueve da la vuelta entera en 2,4 s: el video de ESTUDIO sale en bucle.
// Canvas 2D sin ctx.filter (Safari): los difuminados se hacen reduciendo y ampliando. Las medidas
// van en «unidades» (lado corto del cuadro / 400): la foto de 4096 es la vista previa, en grande.
const flipTrazo = (() => {
  'use strict';
  const LOOP = 2400;              // ms de una vuelta de la animación
  const UNIT = 400;               // el lado corto del cuadro, en unidades
  const TAU = Math.PI * 2;
  const STORE = 'flip.trazo';
  const MAX_STROKES = 300, MAX_PTS = 600, MAX_LIVE = 2400, MIN_STEP = 0.0025, TAP = 0.012, MAX_UNDO = 100;
  const COLORS = [
    ['verde', '#29ff58'], ['lima', '#c6ff1f'], ['amarillo', '#ffd20a'], ['naranja', '#ff7417'], ['rojo', '#ff1e3c'],
    ['rosa', '#ff2ec8'], ['violeta', '#9a3cff'], ['azul', '#2e5cff'], ['cian', '#1fe2ff'], ['blanco', '#f3f1e4'],
  ];
  // El tono hermano de cada color (en grados): las manchas funden dos, los hilos se corren hacia él.
  const TWIN = [52, -40, -24, -20, -40, -40, 40, -40, -50, 0];
  // Los cuadritos de una fila recorren estos grados (ocho pasos por vuelta).
  const RAMP = [0, 20, 40, 60, 80, 60, 40, 20];
  const BRUSHES = [
    { id: 'neon', label: 'NEÓN' }, { id: 'puntos', label: 'PUNTOS' }, { id: 'trama', label: 'TRAMA' },
    { id: 'seco', label: 'SECO' }, { id: 'cuadros', label: 'CUADROS' }, { id: 'ventana', label: 'VENTANA' },
  ];
  // (más el pincel «tex»: una textura guardada de la biblioteca de texturas.js, si la hay)
  const BRUSH_IDS = new Set(BRUSHES.map(b => b.id).concat('tex'));

  // ── Utilidades ──────────────────────────────────────────────────────────────
  function hash(a, b) {
    let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1)) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, seed) {
    const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
    return hash(i, seed) * (1 - s) + hash(i + 1, seed) * s;
  }
  function vnoise2(x, y, seed) {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(i * 7919 + j, seed), b = hash((i + 1) * 7919 + j, seed), c = hash(i * 7919 + j + 1, seed), d = hash((i + 1) * 7919 + j + 1, seed);
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  }
  const round4 = v => Math.round(v * 10000) / 10000;
  function hexRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgbHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  function hslRgb(h, s, l) {
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
  }
  const HSL = COLORS.map(([, hex]) => rgbHsl(hexRgb(hex)));
  const tones = new Map();
  // Un tono de la paleta: color c, girado dh grados, aclarado dl (−1…1).
  function tone(c, dh = 0, dl = 0) {
    const key = c * 100000 + Math.round(dh + 360) * 100 + Math.round(dl * 40 + 50);
    let v = tones.get(key);
    if (v) return v;
    const [h, s, l] = HSL[c] || HSL[0];
    const [r, g, b] = hslRgb(((h + dh) % 360 + 360) % 360, s, Math.max(0, Math.min(1, l + dl)));
    v = `rgb(${r},${g},${b})`;
    if (tones.size > 6000) tones.clear();
    tones.set(key, v);
    return v;
  }
  // La matriz de umbrales de DSI (BAYER8 en index.html): se lee, nunca se toca.
  const BAYER = (() => {
    try { if (BAYER8 && BAYER8.length === 64) return BAYER8; } catch (_) {}
    const m = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      let v = 0, xx = x, yy = y ^ x;
      for (let bit = 0; bit < 3; bit++) { v = (v << 2) | ((yy & 1) << 1) | (xx & 1); xx >>= 1; yy >>= 1; }
      m[y * 8 + x] = Math.round(v * 255 / 63);
    }
    return m;
  })();

  // ── Estado ──────────────────────────────────────────────────────────────────
  const S = {
    layers: new Map(),          // id de capa → { strokes: [], undo: [] }
    brush: 'neon', color: 8, size: 3,
    fillBy: { neon: false, puntos: false, trama: true, seco: false, cuadros: false, ventana: true, tex: true },
    tex: null,                  // la textura guardada que pinta el pincel «tex»
    tool: 'dibujar',            // o 'mover'
    sel: null,                  // id del trazo elegido con MOVER
    live: null,                 // el trazo que se está dibujando
    drag: null, ptr: null,
    cost: { sum: 0, n: 0, last: 0, max: 0, strokes: 0 },
    touch: '',
  };
  let nextId = 1;
  function layer(id) {
    id = id || '_';
    let L = S.layers.get(id);
    if (!L) { L = { strokes: [], undo: [] }; S.layers.set(id, L); }
    return L;
  }
  function ensureId(step) {
    if (!step.params || typeof step.params !== 'object') step.params = {};
    if (!step.params.id) step.params.id = 't' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
    return step.params.id;
  }
  function makeStroke(o) {
    const p = Array.isArray(o.p) ? o.p.filter(v => typeof v === 'number' && isFinite(v)).map(v => Math.max(-4, Math.min(4, v))) : [];
    if (p.length & 1) p.pop();
    return {
      id: 'k' + (nextId++), b: BRUSH_IDS.has(o.b) ? o.b : 'neon', f: !!o.f,
      c: Math.max(0, Math.min(COLORS.length - 1, o.c | 0)), z: Math.max(1, Math.min(10, o.z | 0 || 3)),
      s: (o.s | 0) || ((Math.random() * 1e9) | 0), dx: +o.dx || 0, dy: +o.dy || 0, p,
      tx: o.tx != null && o.tx !== '' ? String(o.tx).slice(0, 80) : null,
    };
  }

  // ── Guardado (en su propia llave: las capas solo guardan su id y su fondo) ─────
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400);
    try { window.dispatchEvent(new Event('flip-trazo-cambio')); } catch (_) {}   // estudio: el deshacer global de ESTUDIO se entera
  }
  function saveNow() {
    try {
      let alive = null;
      try { alive = new Set(editSteps.filter(s => s && s.engine === 'trazo' && s.params && s.params.id).map(s => s.params.id)); } catch (_) {}
      const out = {};
      for (const [id, L] of S.layers) {
        if (!L.strokes.length || (alive && !alive.has(id))) continue;
        out[id] = L.strokes.map(st => Object.assign({ b: st.b, f: st.f ? 1 : 0, c: st.c, z: st.z, s: st.s, d: [round4(st.dx), round4(st.dy)], p: st.p.map(v => Math.round(v * 10000)) }, st.tx ? { tx: st.tx } : null));
      }
      localStorage.setItem(STORE, JSON.stringify({ v: 1, layers: out }));
    } catch (_) {}
  }
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!raw || raw.v !== 1 || !raw.layers) return;
      for (const [id, list] of Object.entries(raw.layers)) {
        if (!Array.isArray(list)) continue;
        const L = layer(id);
        L.strokes = list.slice(-MAX_STROKES).map(o => makeStroke({ b: o.b, f: o.f, c: o.c, z: o.z, s: o.s, tx: o.tx, dx: o.d && o.d[0], dy: o.d && o.d[1], p: Array.isArray(o.p) ? o.p.map(v => v / 10000) : [] })).filter(st => st.p.length >= 2);
      }
    } catch (_) {}
  }

  // ── Geometría (en lados cortos, con el centro del cuadro en 0,0) ──────────────
  function bboxN(st) {
    if (st._bb && st._bbN === st.p.length) return st._bb;
    const p = st.p;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { const x = p[i], y = p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    st._bbN = p.length;
    return (st._bb = [x0, y0, x1, y1]);
  }
  function lengthN(p, closed) {
    let L = 0;
    for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (closed && p.length > 4) L += Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]);
    return L;
  }
  // Puntos a distancia fija a lo largo del trazo.
  function resampleN(st, spacing, closed) {
    const key = spacing.toFixed(6) + (closed ? 'c' : 'o') + st.p.length;
    if (st._rsK === key) return st._rs;
    const p = closed && st.p.length > 4 ? st.p.concat(st.p[0], st.p[1]) : st.p;
    const out = [p[0], p[1]];
    let carry = 0;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1], seg = Math.hypot(bx - ax, by - ay);
      let d = spacing - carry;
      while (d <= seg) { const f = d / seg; out.push(ax + (bx - ax) * f, ay + (by - ay) * f); d += spacing; }
      carry = seg - (d - spacing);
    }
    st._rsK = key;
    return (st._rs = out);
  }
  function inPoly(x, y, p) {
    let inside = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function distPoly(x, y, p, closed) {
    let best = Infinity;
    const n = p.length;
    if (n === 2) return Math.hypot(x - p[0], y - p[1]);
    const last = closed ? n : n - 2;
    for (let i = 0; i < last; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[(i + 2) % n], by = p[(i + 3) % n];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)) : 0;
      best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
    return best;
  }
  // Puntos dentro de la forma: rejilla (alineada al cuadro si `aligned`) con temblor opcional.
  function insideN(st, spacing, jitter, aligned) {
    const key = spacing.toFixed(6) + ':' + jitter + ':' + (aligned ? 1 : 0) + ':' + st.p.length;
    if (st._inK === key) return st._in;
    const [x0, y0, x1, y1] = bboxN(st), out = [];
    if (st.p.length >= 6) {
      const sx = aligned ? Math.ceil(x0 / spacing) * spacing : x0 + spacing / 2;
      const sy = aligned ? Math.ceil(y0 / spacing) * spacing : y0 + spacing / 2;
      let n = 0;
      for (let y = sy; y <= y1 && out.length < 6000; y += spacing) for (let x = sx; x <= x1; x += spacing, n++) {
        const jx = jitter ? (hash(n, st.s + 7) - 0.5) * 2 * jitter * spacing : 0, jy = jitter ? (hash(n, st.s + 11) - 0.5) * 2 * jitter * spacing : 0;
        if (inPoly(x + jx, y + jy, st.p)) out.push(x + jx, y + jy);
      }
    }
    st._inK = key;
    return (st._in = out);
  }
  // Media anchura de un trazo (en lados cortos), para tocarlo con MOVER.
  function reach(st) {
    const z = st.z;
    return ({ neon: 1.5 + z * 0.5, puntos: 1 + z * 0.4, trama: (2.2 + z * 2.4) / 2 + 3, seco: (2.6 + z * 2.2) / 2, cuadros: (1.5 + z * 0.85) * UNIT / GRID / 2, ventana: 2, tex: (3 + z * 3) / 2 }[st.b] || 2) / UNIT;
  }

  // ── Del lado corto a píxeles ────────────────────────────────────────────────
  // `c`: el píxel del dibujo, en píxeles del cuadro (lado corto / 260: 2 en la vista, 3 en un video de 720,
  // 12 en una foto de 4096). NEÓN, TRAMA, SECO y CUADROS pintan en esa rejilla, a píxel duro.
  const GRID = 260;
  function geoOf(W, H) { const s = Math.min(W, H); return { W, H, s, cx: W / 2, cy: H / 2, u: s / UNIT, c: Math.max(1, Math.round(s / GRID)) }; }
  function toPx(st, g) {
    const p = st.p, n = p.length, key = g.W + 'x' + g.H + ':' + st.dx + ':' + st.dy + ':' + n;
    if (st._pxK === key) return st._px;
    const q = new Float32Array(n);
    for (let i = 0; i < n; i += 2) { q[i] = g.cx + (p[i] + st.dx) * g.s; q[i + 1] = g.cy + (p[i + 1] + st.dy) * g.s; }
    st._pxK = key;
    return (st._px = q);
  }
  function bboxPx(q) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < q.length; i += 2) { const x = q[i], y = q[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return [x0, y0, x1, y1];
  }
  function trace(ctx, q, closed) {
    ctx.beginPath();
    ctx.moveTo(q[0], q[1]);
    for (let i = 2; i < q.length; i += 2) ctx.lineTo(q[i], q[i + 1]);
    if (closed) ctx.closePath();
  }
  // El color que se corre del tono al hermano: a lo largo del trazo, o de arriba abajo en una forma.
  function sweep(ctx, st, q, dl) {
    const n = q.length;
    let x0 = q[0], y0 = q[1], x1 = q[n - 2], y1 = q[n - 1];
    if (st.f || Math.hypot(x1 - x0, y1 - y0) < 6) {
      const b = bboxPx(q), w = b[2] - b[0];
      x0 = b[0] + w * 0.3; y0 = b[1]; x1 = b[0] + w * 0.7; y1 = b[3];
    }
    if (!TWIN[st.c] || (Math.abs(x1 - x0) < 1 && Math.abs(y1 - y0) < 1)) return tone(st.c, 0, dl);
    const gr = ctx.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, tone(st.c, 0, dl));
    gr.addColorStop(1, tone(st.c, TWIN[st.c], dl));
    return gr;
  }

  // ── Lienzos de trabajo ──────────────────────────────────────────────────────
  const BUF = {};
  function buffer(slot, w, h, read) {
    let c = BUF[slot];
    if (!c) { c = BUF[slot] = document.createElement('canvas'); c._x = c.getContext('2d', read ? { willReadFrequently: true } : undefined); }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const x = c._x;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    return c;
  }
  // Tras una foto grande, los lienzos de trabajo se sueltan.
  function release() { for (const c of Object.values(BUF)) if (c.width * c.height > 1 << 20) { c.width = c.height = 1; } }
  const patterns = new WeakMap();
  function pattern(ctx, key, make) {
    let per = patterns.get(ctx);
    if (!per) patterns.set(ctx, (per = new Map()));
    let p = per.get(key);
    if (!p) { p = ctx.createPattern(make(), 'repeat'); per.set(key, p); if (per.size > 24) per.delete(per.keys().next().value); }
    return p;
  }
  // Reducir a mitades: así todos los motores promedian (Safari, de un salto grande, solo toma muestras y el
  // difuminado sale duro). `dst` ya tiene la medida final.
  let halfFlip = 0;
  function shrinkTo(src, sw, sh, dst) {
    const tw = dst.width, th = dst.height;
    let cur = src, cw = sw, ch = sh;
    while (cw >= tw * 2 && ch >= th * 2) {
      const nw = Math.max(tw, Math.round(cw / 2)), nh = Math.max(th, Math.round(ch / 2));
      const T = buffer('half' + (halfFlip ^= 1), nw, nh), tx = T._x;
      tx.clearRect(0, 0, nw, nh); tx.imageSmoothingEnabled = true; tx.imageSmoothingQuality = 'high';
      tx.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
      cur = T; cw = nw; ch = nh;
    }
    const dx = dst._x;
    dx.clearRect(0, 0, tw, th); dx.imageSmoothingEnabled = true; dx.imageSmoothingQuality = 'high';
    dx.drawImage(cur, 0, 0, cw, ch, 0, 0, tw, th);
    return dst;
  }
  // Halo de una imagen ya pintada: reducida a un cuarto y ampliada, sumando luz. `own`: en un lienzo propio
  // (para guardarlo con el trazo) en vez del de trabajo.
  function haloOf(src, w, h, own) {
    const hw = Math.max(1, Math.round(w / 4)), hh = Math.max(1, Math.round(h / 4));
    let H;
    if (own) { H = document.createElement('canvas'); H.width = hw; H.height = hh; H._x = H.getContext('2d'); }
    else H = buffer('halo', hw, hh);
    return shrinkTo(src, w, h, H);
  }
  function haloDraw(ctx, H, x, y, w, h, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha; ctx.imageSmoothingEnabled = true;
    const e = Math.max(w, h) * 0.04;
    ctx.drawImage(H, x - e, y - e, w + 2 * e, h + 2 * e);
    ctx.restore();
  }
  function halo(ctx, src, x, y, w, h, alpha) { haloDraw(ctx, haloOf(src, w, h, false), x, y, w, h, alpha); }
  // Un lienzo propio (las cachés de cada trazo).
  function own(w, h, read) { const c = document.createElement('canvas'); c.width = w; c.height = h; c._x = c.getContext('2d', read ? { willReadFrequently: true } : undefined); return c; }

  // ── Pinceles ────────────────────────────────────────────────────────────────
  function toneRgb(c, dh = 0, dl = 0) { const [h, s, l] = HSL[c] || HSL[0]; return hslRgb(((h + dh) % 360 + 360) % 360, s, Math.max(0, Math.min(1, l + dl))); }
  // Las celdas de la rejilla del dibujo por las que pasa un trazo: Bresenham de punto a punto (un píxel,
  // en escalera, sin suavizado).
  function cellsOf(q, c, closed) {
    const out = [];
    let px = Math.floor(q[0] / c), py = Math.floor(q[1] / c);
    out.push(px, py);
    const to = (x1, y1) => {
      let x0 = px, y0 = py, guard = 0;
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      while ((x0 !== x1 || y0 !== y1) && guard++ < 100000) {
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
        out.push(x0, y0);
      }
      px = x1; py = y1;
    };
    for (let i = 2; i < q.length; i += 2) to(Math.floor(q[i] / c), Math.floor(q[i + 1] / c));
    if (closed && q.length > 4) to(Math.floor(q[0] / c), Math.floor(q[1] / c));
    return out;
  }
  // Dónde cruza una vertical el contorno de una forma (en pares: entra, sale).
  function spans(q, x) {
    const ys = [], n = q.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const x0 = q[j], y0 = q[j + 1], x1 = q[i], y1 = q[i + 1];
      if ((x0 <= x) !== (x1 <= x)) ys.push(y0 + (x - x0) * (y1 - y0) / (x1 - x0));
    }
    return ys.sort((a, b) => a - b);
  }
  // NEÓN: un hilo de un píxel del dibujo, duro y dentado, con el pulso de la mano (en cada uno de los
  // cuatro dibujos del pulso los puntos se corren hasta un píxel) y algún corte; el color se corre a lo
  // largo del hilo y unos píxeles salen más apagados. Casi sin halo: el resplandor de letrero llega al
  // subir el grosor al tope (8–10). El grosor engruesa el hilo de uno a tres píxeles del dibujo.
  function boil(q, st, f, amp) {
    const n = q.length, out = new Float32Array(n), seed = (st.s | 0) + f * 7919;
    for (let i = 0, j = 0; i < n; i += 2, j++) {
      const x = j / 5;
      out[i] = q[i] + (vnoise(x, seed) - 0.5) * 2 * amp;
      out[i + 1] = q[i + 1] + (vnoise(x, seed + 31) - 0.5) * 2 * amp;
    }
    return out;
  }
  function neonCells(st, q, g, f) {
    const c = g.c, key = g.W + 'x' + g.H + ':' + st.dx + ':' + st.dy + ':' + st.p.length + ':' + st.z;
    const cache = st._nc && st._nc.key === key ? st._nc : (st._nc = { key, v: [] });
    if (cache.v[f]) return cache.v[f];
    const t = Math.min(3, 1 + Math.floor((st.z - 1) / 3)), off = Math.floor((t - 1) / 2);
    const b = q.length > 2 ? boil(q, st, f, c * 0.9) : q;
    const cells = cellsOf(b, c, st.f), n = cells.length >> 1, paths = [];
    for (let i = 0; i < 16; i++) paths.push(new Path2D());
    for (let i = 0; i < n; i++) {
      if (n > 8 && hash(i >> 1, st.s + f * 131) < 0.04) continue;          // un corte
      const bucket = Math.min(7, (i / n * 8) | 0) * 2 + (hash(i, st.s + 5) < 0.3 ? 1 : 0);
      paths[bucket].rect((cells[2 * i] - off) * c, (cells[2 * i + 1] - off) * c, c * t, c * t);
    }
    return (cache.v[f] = { paths, b, t });
  }
  // El relleno de NEÓN: rayas verticales de un píxel dentro del contorno, con un hueco que salta.
  function hatch(ctx, st, q, g, k) {
    const c = g.c, gap = st.z > 5 ? 3 : 2, bb = bboxPx(q), twin = TWIN[st.c];
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.9;
    for (let gx = Math.ceil(bb[0] / c / gap) * gap; gx * c <= bb[2]; gx += gap) {
      const ys = spans(q, gx * c + c / 2);
      ctx.fillStyle = tone(st.c, hash(gx, st.s + 3) < 0.5 ? 0 : twin, -0.08);
      for (let j = 0; j + 1 < ys.length; j += 2) {
        const a = Math.ceil(ys[j] / c), b = Math.floor(ys[j + 1] / c);
        if (b <= a) continue;
        const h = hash(gx, st.s + k.step * 13), cut = a + Math.floor((b - a) * hash(gx + 7777, st.s + k.step * 13)), hole = Math.floor((b - a) * 0.25 * h);
        if (cut > a) ctx.fillRect(gx * c, a * c, c, (cut - a) * c);
        if (b > cut + hole) ctx.fillRect(gx * c, (cut + hole) * c, c, (b - cut - hole) * c);
      }
    }
    ctx.globalAlpha = 1;
  }
  function neon(ctx, st, q, g, k) {
    const nc = neonCells(st, q, g, k.boil), c = g.c, twin = TWIN[st.c];
    if (st.f && q.length >= 6) hatch(ctx, st, nc.b, g, k);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    trace(ctx, nc.b, st.f);
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = sweep(ctx, st, nc.b, 0);
    const sign = st.z >= 8 ? (st.z - 7) / 3 : 0;
    if (sign) {   // (grosor al tope: el halo de letrero)
      ctx.globalAlpha = (0.06 + 0.06 * k.breathe) * sign; ctx.lineWidth = c * nc.t * 7; ctx.stroke();
      ctx.globalAlpha = 0.18 * sign; ctx.lineWidth = c * nc.t * 2.6; ctx.stroke();
    }
    ctx.globalAlpha = 0.06 + 0.03 * k.breathe; ctx.lineWidth = c * (nc.t + 2); ctx.stroke();   // (un velo mínimo)
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    for (let i = 0; i < 16; i++) { ctx.fillStyle = tone(st.c, twin * ((i >> 1) / 7), (i & 1) ? -0.16 : 0.05); ctx.fill(nc.paths[i]); }
  }

  // PUNTOS: cuentas sueltas de tonos vecinos que titilan.
  function dots(ctx, st, pts, g, k, r, salt) {
    const n = pts.length >> 1, white = st.c === 9;
    const col = new Array(n), tw = new Float32Array(n), xs = new Float32Array(n), ys = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const h = hash(i + salt, st.s), h2 = hash(i + salt, st.s + 1);
      xs[i] = g.cx + (pts[2 * i] + st.dx) * g.s; ys[i] = g.cy + (pts[2 * i + 1] + st.dy) * g.s;
      tw[i] = 0.62 + 0.38 * Math.sin(TAU * (k.ph * 2 + h));
      col[i] = tone(st.c, white ? 0 : (h < 0.25 ? -28 : h < 0.5 ? -13 : h < 0.75 ? 0 : 15), (h2 - 0.5) * 0.18);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      ctx.globalAlpha = 0.17 * tw[i]; ctx.fillStyle = col[i];
      ctx.beginPath(); ctx.arc(xs[i], ys[i], r * 2.6, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < n; i++) {
      ctx.globalAlpha = Math.min(1, 0.3 + 0.7 * tw[i]); ctx.fillStyle = col[i];
      if (r < 1.3) ctx.fillRect(Math.round(xs[i] - r), Math.round(ys[i] - r), Math.max(1, Math.round(2 * r)), Math.max(1, Math.round(2 * r)));
      else { ctx.beginPath(); ctx.arc(xs[i], ys[i], r, 0, TAU); ctx.fill(); }
    }
  }
  function puntos(ctx, st, q, g, k) {
    const r = Math.max(0.6, (0.42 + st.z * 0.36) * g.u), spacing = (2.1 + st.z * 1.45) / UNIT;
    if (st.p.length <= 2) { dots(ctx, st, st.p, g, k, r * 1.6, 0); return; }
    dots(ctx, st, resampleN(st, spacing, st.f), g, k, r, 0);
    if (st.f) dots(ctx, st, insideN(st, spacing * 2.6, 0.38, false), g, k, r * 1.25, 5000);
  }

  // TRAMA: la mancha de semitono. La forma se difumina y se trama con la matriz de DSI (BAYER8, leída)
  // en la rejilla del dibujo: una celda por píxel del dibujo, sin hueco entre celdas. Por dentro va llena,
  // luminosa y saturada (el centro tira a blanco); el tramado ordenado solo aparece hacia el borde, donde
  // la forma se deshace, y titila de paso a paso. Detrás, un resplandor suave que respira; dentro, dos
  // tonos que se funden. Lo que cuesta se calcula una vez por trazo y por medida, y el tramado de cada
  // uno de los ocho pasos de la vuelta la primera vez que toca: cada cuadro solo compone lienzos chicos.
  function tramaPrep(st, q, g) {
    const key = g.W + 'x' + g.H + ':' + st.dx + ':' + st.dy + ':' + st.p.length + ':' + st.z + ':' + st.c;
    if (st._tr && st._tr.key === key) return st._tr;
    const u = g.u, p = g.c;
    const bb = bboxPx(q), size = Math.max(4 * u, Math.min(bb[2] - bb[0], bb[3] - bb[1]));
    const lw = st.f ? 0 : (2.2 + st.z * 2.4) * u;
    const soft = st.f ? Math.max(2.5 * u, Math.min(size * 0.15, (6 + st.z * 1.8) * u)) : Math.max(1.6 * u, lw * 0.4);
    const m = lw / 2 + soft * 3.5 + p * 2;
    const x0 = Math.max(0, Math.floor((bb[0] - m) / p) * p), y0 = Math.max(0, Math.floor((bb[1] - m) / p) * p);
    const x1 = Math.min(Math.ceil(g.W / p) * p, Math.ceil((bb[2] + m) / p) * p), y1 = Math.min(Math.ceil(g.H / p) * p, Math.ceil((bb[3] + m) / p) * p);
    if (x1 <= x0 || y1 <= y0) return (st._tr = { key, empty: true });
    const gw = (x1 - x0) / p, gh = (y1 - y0) / p;
    // 1 · la forma, una celda por píxel del dibujo, con sus dos tonos: el degradado y manchas del hermano
    const G = own(gw, gh, true), gx = G._x;
    gx.setTransform(1 / p, 0, 0, 1 / p, -x0 / p, -y0 / p);
    gx.fillStyle = gx.strokeStyle = sweep(gx, st, q, 0);
    trace(gx, q, st.f);
    if (st.f) gx.fill(); else { gx.lineWidth = lw; gx.lineCap = gx.lineJoin = 'round'; gx.stroke(); }
    if (TWIN[st.c]) {
      gx.globalCompositeOperation = 'source-atop';
      const n = q.length >> 1, r0 = st.f ? size : lw * 1.4;
      for (let b = 0; b < 3; b++) {
        let cx, cy;
        if (st.f) { cx = bb[0] + (bb[2] - bb[0]) * (0.15 + 0.7 * hash(b, st.s + 3)); cy = bb[1] + (bb[3] - bb[1]) * (0.15 + 0.7 * hash(b, st.s + 4)); }
        else { const j = Math.floor(hash(b, st.s + 3) * n) * 2; cx = q[j]; cy = q[j + 1]; }
        const r = r0 * (0.22 + 0.2 * hash(b, st.s + 5)), gr = gx.createRadialGradient(cx, cy, 0, cx, cy, r), twin = tone(st.c, TWIN[st.c] * (b === 1 ? -0.6 : 1), 0.04);
        gr.addColorStop(0, twin); gr.addColorStop(0.4, twin); gr.addColorStop(1, 'rgba(0,0,0,0)');
        gx.globalAlpha = 0.7; gx.fillStyle = gr; gx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
      }
      gx.globalCompositeOperation = 'source-over'; gx.globalAlpha = 1;
    }
    gx.setTransform(1, 0, 0, 1, 0, 0);
    // 2 · difuminada (a mitades: sin filtros de lienzo), y otra más ancha para el resplandor y el centro
    const f = Math.max(1.2, soft / p);
    const bw = Math.max(1, Math.round(gw / f)), bh = Math.max(1, Math.round(gh / f));
    const B = shrinkTo(G, gw, gh, buffer('tb', bw, bh));
    const B2 = shrinkTo(B, bw, bh, buffer('tb2', Math.max(1, Math.round(bw / 2.5)), Math.max(1, Math.round(bh / 2.5))));
    gx.clearRect(0, 0, gw, gh); gx.imageSmoothingEnabled = true; gx.imageSmoothingQuality = 'high';
    gx.drawImage(B, 0, 0, gw, gh);
    const C = buffer('tc', gw, gh, true), cc = C._x;
    cc.clearRect(0, 0, gw, gh); cc.imageSmoothingEnabled = true; cc.drawImage(B2, 0, 0, gw, gh);
    const Hz = own(gw, gh), hz = Hz._x;
    hz.imageSmoothingEnabled = true; hz.drawImage(B2, 0, 0, gw, gh);
    // (y que se apague antes del borde de su lienzo: sin esquinas de caja)
    hz.globalCompositeOperation = 'destination-in'; hz.fillStyle = edgeFade(hz, gw, gh); hz.fillRect(0, 0, gw, gh);
    // 3 · por celda: la densidad (llena por dentro, se deshace hacia el borde) y el color del punto
    const d = gx.getImageData(0, 0, gw, gh).data, core = cc.getImageData(0, 0, gw, gh).data;
    const dens = new Uint8Array(gw * gh), rgb = new Uint8ClampedArray(gw * gh * 3), lit = new Uint8Array(gw * gh);
    const cloud = Math.max(2, 14 * u / p), seed = st.s & 4095, nx0 = (x0 - bb[0]) / p, ny0 = (y0 - bb[1]) / p;
    for (let cy = 0, k = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++, k++) {
      const i = k << 2;
      if (!d[i + 3]) continue;
      dens[k] = Math.min(255, d[i + 3] * 1.3);
      const n = vnoise2((nx0 + cx) / cloud + 50, (ny0 + cy) / cloud + 50, seed), ce = core[i + 3] / 255;
      const lift = 1 + 0.16 * n, wh = Math.min(0.22, Math.max(0, ce - 0.62) * 0.5 + Math.max(0, n - 0.8) * 0.4);
      rgb[k * 3] = d[i] * lift + (255 - d[i]) * wh; rgb[k * 3 + 1] = d[i + 1] * lift + (255 - d[i + 1]) * wh; rgb[k * 3 + 2] = d[i + 2] * lift + (255 - d[i + 2]) * wh;
      // (cuánta luz plena lleva la celda: por dentro la mancha alterna el color pleno y uno más hondo con la
      // misma matriz, como un dibujo de pocos colores; hacia el centro y en las nubes claras, más pleno)
      lit[k] = Math.min(255, 125 + 95 * ce + 70 * n);
    }
    return (st._tr = { key, p, x0, y0, x1, y1, gw, gh, Hz, dens, rgb, lit, O: new Array(8), salt: st.s & 1023 });
  }
  // El tramado ordenado de un paso (la matriz de DSI; el umbral tiembla un poco de paso a paso: el borde titila).
  function tramaDots(tr, step) {
    if (tr.O[step]) return tr.O[step];
    const { gw, gh, dens, rgb, p } = tr, O = own(gw, gh), img = O._x.createImageData(gw, gh), d = img.data;
    const ox = tr.x0 / p, oy = tr.y0 / p, salt = step * 977 + tr.salt;
    for (let cy = 0, k = 0; cy < gh; cy++) {
      const gy = oy + cy, row = (gy & 7) << 3;
      for (let cx = 0; cx < gw; cx++, k++) {
        const a = dens[k];
        if (!a) continue;
        const gxp = ox + cx;
        const th = BAYER[row | (gxp & 7)];
        if (a >= 255 || a > th * 0.92 + 8 + (hash(gxp * 4099 + gy, salt) - 0.5) * 44) {
          const i = k << 2, deep = th >= tr.lit[k] ? 0.6 : 1;
          d[i] = rgb[k * 3] * deep; d[i + 1] = rgb[k * 3 + 1] * deep; d[i + 2] = rgb[k * 3 + 2] * deep; d[i + 3] = 255;
        }
      }
    }
    O._x.putImageData(img, 0, 0);
    return (tr.O[step] = O);
  }
  // Un degradado que va a cero en los cuatro bordes (para recortar halos sin que se vea la caja).
  function edgeFade(x, w, h) {
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    const t = c.getContext('2d'), gr = t.createRadialGradient(8, 8, 0, 8, 8, 8);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.75, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    t.fillStyle = gr; t.fillRect(0, 0, 16, 16);
    const p = x.createPattern(c, 'no-repeat'), m = new DOMMatrix([w / 16, 0, 0, h / 16, 0, 0]);
    if (p.setTransform) { p.setTransform(m); return p; }
    return 'rgba(255,255,255,1)';
  }
  function trama(ctx, st, q, g, k) {
    const tr = tramaPrep(st, q, g);
    if (tr.empty) return;
    const { x0, y0, x1, y1 } = tr, W = x1 - x0, H = y1 - y0;
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.4 + 0.3 * k.breathe; ctx.drawImage(tr.Hz, x0, y0, W, H);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tramaDots(tr, k.step), x0, y0, W, H);
  }

  // SECO: brochazo corto y embarrado, en la rejilla del dibujo. La forma se rompe en los bordes a lo
  // largo (cerdas: un ruido estirado en horizontal, renglón a renglón), lleva parches de dos tonos y
  // manchas más claras y más oscuras, algún hueco de brocha seca, y el rayado horizontal apenas asoma
  // (uno de cada tres renglones, un poco más apagado). Los bordes y los huecos se mueven de paso a paso.
  function secoPrep(st, q, g) {
    const key = g.W + 'x' + g.H + ':' + st.dx + ':' + st.dy + ':' + st.p.length + ':' + st.z + ':' + st.c;
    if (st._sp && st._sp.key === key) return st._sp;
    const u = g.u, c = g.c, lw = st.f ? 0 : (2.6 + st.z * 2.2) * u;
    const bb = bboxPx(q), m = lw / 2 + 3 * c;
    const x0 = Math.max(0, Math.floor((bb[0] - m) / c) * c), y0 = Math.max(0, Math.floor((bb[1] - m) / c) * c);
    const x1 = Math.min(Math.ceil(g.W / c) * c, Math.ceil((bb[2] + m) / c) * c), y1 = Math.min(Math.ceil(g.H / c) * c, Math.ceil((bb[3] + m) / c) * c);
    if (x1 <= x0 || y1 <= y0) return (st._sp = { key, empty: true });
    const gw = (x1 - x0) / c, gh = (y1 - y0) / c;
    const G = buffer('sg', gw, gh, true), gx = G._x;
    gx.clearRect(0, 0, gw, gh);
    gx.setTransform(1 / c, 0, 0, 1 / c, -x0 / c, -y0 / c);
    gx.fillStyle = gx.strokeStyle = '#fff';
    trace(gx, q, st.f);
    if (st.f) gx.fill(); else { gx.lineWidth = lw; gx.lineCap = gx.lineJoin = 'round'; gx.stroke(); }
    gx.setTransform(1, 0, 0, 1, 0, 0);
    // (un difuminado corto: el borde pasa a ser una rampa que el ruido de las cerdas corta)
    const B = shrinkTo(G, gw, gh, buffer('sb', Math.max(1, Math.round(gw / 1.8)), Math.max(1, Math.round(gh / 1.8))));
    gx.clearRect(0, 0, gw, gh); gx.imageSmoothingEnabled = true; gx.drawImage(B, 0, 0, gw, gh);
    const d = gx.getImageData(0, 0, gw, gh).data, mask = new Float32Array(gw * gh), col = new Uint8ClampedArray(gw * gh * 3);
    const A = toneRgb(st.c, 0, 0), Z = TWIN[st.c] ? toneRgb(st.c, TWIN[st.c], 0.02) : toneRgb(st.c, 0, -0.3), seed = st.s & 4095, ox = x0 / c, oy = y0 / c;
    for (let cy = 0, k = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++, k++) {
      const a = d[(k << 2) + 3];
      if (!a) continue;
      mask[k] = a / 255;
      const X = ox + cx, Y = oy + cy, pt = vnoise2(X / 7, Y / 3.5, seed + 9), t = Math.max(0, Math.min(1, (pt - 0.38) / 0.24));
      const br = (0.7 + 0.42 * vnoise2(X / 4, Y / 1.3, seed + 21)) * (Y % 3 === 2 ? 0.86 : 1);
      col[k * 3] = (A[0] + (Z[0] - A[0]) * t) * br; col[k * 3 + 1] = (A[1] + (Z[1] - A[1]) * t) * br; col[k * 3 + 2] = (A[2] + (Z[2] - A[2]) * t) * br;
    }
    const wide = st.f ? 1 : Math.min(1, lw / c / 9);   // (un trazo fino no se deshace: se rompe menos)
    return (st._sp = { key, c, x0, y0, x1, y1, gw, gh, mask, col, seed, O: new Array(8), erode: 0.35 + 0.6 * wide, holes: 0.03 + 0.07 * wide });
  }
  function secoCells(sp, step) {
    if (sp.O[step]) return sp.O[step];
    const { gw, gh, mask, col, seed, c, erode, holes } = sp, O = own(gw, gh), img = O._x.createImageData(gw, gh), d = img.data, ox = sp.x0 / c, oy = sp.y0 / c;
    for (let cy = 0, k = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++, k++) {
      const m = mask[k];
      if (!m) continue;
      const X = ox + cx, Y = oy + cy;
      if (m + (vnoise2(X / 3.2 + step * 0.37, Y / 1.1, seed) - 0.5) * erode < 0.55) continue;   // el borde roto, a lo largo
      if (vnoise(X / 5 + step * 0.21, seed + Y * 13) < holes) continue;                         // un hueco de brocha seca
      const i = k << 2; d[i] = col[k * 3]; d[i + 1] = col[k * 3 + 1]; d[i + 2] = col[k * 3 + 2]; d[i + 3] = 255;
    }
    O._x.putImageData(img, 0, 0);
    return (sp.O[step] = O);
  }
  function seco(ctx, st, q, g, k) {
    const sp = secoPrep(st, q, g);
    if (sp.empty) return;
    const O = secoCells(sp, k.step), W = sp.x1 - sp.x0, H = sp.y1 - sp.y0;
    haloDraw(ctx, O, sp.x0, sp.y0, W, H, 0.16 + 0.1 * k.breathe);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false;
    ctx.drawImage(O, sp.x0, sp.y0, W, H);
  }

  // CUADROS: cuadritos planos de un color, en la rejilla del dibujo y separados por su hueco; el color
  // corre por la fila en cada paso y alguno se apaga.
  function cuadros(ctx, st, q, g, k) {
    const c = g.c, sideC = Math.max(1, Math.round(1.5 + st.z * 0.85)), side = sideC * c, spacing = (1.5 + st.z * 0.85) * 1.75 / GRID;
    const pts = st.p.length <= 2 ? st.p : st.f ? insideN(st, spacing, 0, true) : resampleN(st, spacing, false);
    const n = pts.length >> 1, white = st.c === 9, half = Math.floor(sideC / 2);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    for (let i = 0; i < n; i++) {
      if (n > 1 && hash(i, st.s + k.step * 977) < 0.07) continue;
      ctx.fillStyle = tone(st.c, white ? 0 : RAMP[(i + k.step) & 7], 0);
      const x = (Math.round((g.cx + (pts[2 * i] + st.dx) * g.s) / c) - half) * c, y = (Math.round((g.cy + (pts[2 * i + 1] + st.dy) * g.s) / c) - half) * c;
      ctx.fillRect(x, y, side, side);
    }
  }

  // VENTANA: recorta la imagen de abajo; un hilo del color la enmarca.
  function ventana(ctx, st, q, g, k, src) {
    if (q.length < 6) return;
    ctx.save();
    trace(ctx, q, true); ctx.clip();
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(src, 0, 0, g.W, g.H);
    ctx.restore();
    const w = Math.max(1, (0.35 + st.z * 0.12) * g.u);
    ctx.lineJoin = 'round';
    trace(ctx, q, true);
    ctx.strokeStyle = tone(st.c, 0, 0);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.18 + 0.1 * k.breathe; ctx.lineWidth = w * 6; ctx.stroke();
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.lineWidth = w; ctx.stroke();
  }

  // ── Texturas guardadas (biblioteca de texturas.js, si está: sin ella TRAZO va igual) ──
  // Cada textura se pide una vez a 512 de lado; la tesela se arma a la medida del cuadro. Las que no
  // son continuas se espejan en 2 × 2: así tampoco se les ve la costura al repetirlas.
  const TX = { list: [], bmp: new Map(), loading: new Set(), thumbs: new Map(), asked: false };
  const TX_SIDE = 512;
  const texLib = () => { const t = window.flipTexturas; return t && typeof t.list === 'function' && typeof t.bitmap === 'function' ? t : null; };
  const texInfo = id => TX.list.find(t => String(t.id) === String(id)) || null;
  async function texRefresh() {
    TX.asked = true;
    const lib = texLib();
    let list = [];
    if (lib) { try { list = await lib.list(); } catch (_) { list = []; } }
    TX.list = Array.isArray(list) ? list.filter(t => t && t.id != null).slice(0, 30) : [];
    for (const t of TX.list) texLoad(t.id);
    if (S.brush === 'tex' && !texInfo(S.tex) && !TX.bmp.has(String(S.tex))) S.brush = 'neon';
    paintPanel();
  }
  function texLoad(id) {
    id = String(id);
    const lib = texLib();
    if (!lib || TX.bmp.has(id) || TX.loading.has(id)) return;
    TX.loading.add(id);
    Promise.resolve().then(() => lib.bitmap(id, TX_SIDE))
      .then(bm => { if (bm && bm.width && bm.height) { TX.bmp.set(id, bm); TX.thumbs.delete(id); paintPanel(); } })
      .catch(() => {})
      .then(() => TX.loading.delete(id));
  }
  function texTile(id, side) {
    const bm = TX.bmp.get(String(id)), info = texInfo(id);
    const c = document.createElement('canvas');
    if (!bm) { c.width = c.height = 1; return c; }
    const w = side, h = Math.max(1, Math.round(side * bm.height / bm.width));
    if (info && info.continua) {
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(bm, 0, 0, w, h);
    } else {
      c.width = w * 2; c.height = h * 2;
      const x = c.getContext('2d');
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.setTransform(sx, 0, 0, sy, sx < 0 ? w * 2 : 0, sy < 0 ? h * 2 : 0); x.drawImage(bm, 0, 0, w, h); }
    }
    return c;
  }
  function texThumb(id) {
    id = String(id);
    if (TX.thumbs.has(id)) return TX.thumbs.get(id);
    const bm = TX.bmp.get(id);
    if (!bm) return '';
    let url = '';
    try { const c = document.createElement('canvas'); c.width = c.height = 32; c.getContext('2d').drawImage(bm, 0, 0, 32, 32); url = c.toDataURL('image/png'); } catch (_) {}
    TX.thumbs.set(id, url);
    return url;
  }
  // El pincel «tex»: el trazo (o la forma cerrada) se llena con la textura repetida, anclada al
  // cuadro, con un halo que respira. Mientras la textura no llega, el trazo se ve como NEÓN.
  function textura(ctx, st, q, g, k) {
    if (!TX.bmp.has(String(st.tx))) { texLoad(st.tx); neon(ctx, st, q, g, k); return; }
    const u = g.u, lw = st.f ? 0 : (3 + st.z * 3) * u;
    const bb = bboxPx(q), m = lw / 2 + 2;
    const x0 = Math.max(0, Math.floor(bb[0] - m)), y0 = Math.max(0, Math.floor(bb[1] - m));
    const x1 = Math.min(g.W, Math.ceil(bb[2] + m)), y1 = Math.min(g.H, Math.ceil(bb[3] + m));
    if (x1 <= x0 || y1 <= y0) return;
    const side = Math.max(16, Math.round(96 * u)), drift = Math.round(Math.sin(TAU * k.ph) * 2 * u);
    const W = x1 - x0, band = 1024;
    for (let yb = y0; yb < y1; yb += band) {
      const hb = Math.min(band, y1 - yb);
      const D = buffer('xd', W, hb), dx = D._x;
      dx.clearRect(0, 0, W, hb);
      dx.setTransform(1, 0, 0, 1, -x0, -yb);
      dx.fillStyle = dx.strokeStyle = '#fff';
      trace(dx, q, st.f);
      if (st.f) dx.fill(); else { dx.lineWidth = lw; dx.lineCap = dx.lineJoin = 'round'; dx.stroke(); }
      dx.globalCompositeOperation = 'source-in';
      dx.translate(drift, 0);
      dx.fillStyle = pattern(dx, 'tex' + st.tx + ':' + side + ':' + TX.bmp.get(String(st.tx)).width, () => texTile(st.tx, side));
      dx.fillRect(x0 - drift, yb, W, hb);
      dx.setTransform(1, 0, 0, 1, 0, 0);
      halo(ctx, D, x0, yb, W, hb, 0.14 + 0.1 * k.breathe);
      ctx.drawImage(D, x0, yb);
    }
  }

  const DRAW = { neon, puntos, trama, seco, cuadros, ventana, tex: textura };
  function drawStroke(ctx, st, g, k, src) {
    if (!st.p.length) return;
    const q = toPx(st, g);
    ctx.save();
    try { DRAW[st.b](ctx, st, q, g, k, src); }
    catch (error) { if (!drawStroke.warned) { drawStroke.warned = true; console.error('TRAZO: ' + (error && error.message || error)); } }
    finally { ctx.restore(); }
  }
  function clock(t) {
    t = +t || 0;
    const ph = ((t % LOOP) + LOOP) % LOOP / LOOP;
    return { t, ph, step: Math.floor(ph * 8) & 7, boil: Math.floor(ph * 24) & 3, breathe: 0.5 + 0.5 * Math.sin(TAU * ph) };
  }

  // ── El paso de la cadena de ESTUDIO ─────────────────────────────────────────
  // ¿Es la vista previa? (los lienzos de la vista de ESTUDIO y sin grabar: el marco de MOVER no sale en las tomas)
  function isPreview(ctx) {
    try { return (ctx.canvas === _estudioA || ctx.canvas === _estudioB) && !_editRecDims; } catch (_) { return false; }
  }
  function render(src, ctx, params, audio, t) {
    const t0 = performance.now();
    const W = ctx.canvas.width, H = ctx.canvas.height, id = (params && params.id) || '_', L = layer(id), g = geoOf(W, H), k = clock(t);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (params && params.fondo) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }
    else ctx.drawImage(src, 0, 0, W, H);
    for (const st of L.strokes) drawStroke(ctx, st, g, k, src);
    if (S.live && S.live.layer === id) drawStroke(ctx, S.live, g, k, src);
    const preview = isPreview(ctx);
    if (preview) {
      syncTouch();
      if (S.sel && armedId() === id) outline(ctx, L, g);
      const ms = performance.now() - t0, c = S.cost;
      c.last = ms; c.sum += ms; c.n++; c.max = Math.max(c.max, ms); c.strokes = L.strokes.length;
      if (c.n > 240) { c.sum = c.sum / c.n * 120; c.n = 120; }
    } else if (W * H > 4000000) release();
  }
  function outline(ctx, L, g) {
    const st = L.strokes.find(s => s.id === S.sel);
    if (!st) return;
    const b = bboxN(st), r = reach(st) + 4 / UNIT;
    const x0 = g.cx + (b[0] + st.dx - r) * g.s, y0 = g.cy + (b[1] + st.dy - r) * g.s;
    const x1 = g.cx + (b[2] + st.dx + r) * g.s, y1 = g.cy + (b[3] + st.dy + r) * g.s;
    ctx.save();
    ctx.lineWidth = Math.max(1, g.u); ctx.setLineDash([4 * g.u, 3 * g.u]);
    ctx.strokeStyle = '#fff'; ctx.globalAlpha = 0.9;
    ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(x1 - x0), Math.round(y1 - y0));
    ctx.restore();
  }

  // ── El dedo sobre el visor ──────────────────────────────────────────────────
  // Dibuja solo con la capa TRAZO abierta (su panel a la vista o la consola cerrada con él abierto).
  function armedStep() {
    try {
      if (activeTab !== 'edit') return null;
      const e = _editExpandedPanel;
      if (!e || e.kind !== 'trazo') return null;
      const s = editSteps[e.i];
      return s && s.engine === 'trazo' && s.on ? s : null;
    } catch (_) { return null; }
  }
  function armedId() { const s = armedStep(); return s ? ensureId(s) : null; }
  const canvasEl = () => document.getElementById('editCanvas');
  function syncTouch() {
    const want = armedStep() ? 'none' : '';
    if (S.touch === want) return;
    S.touch = want;
    const c = canvasEl();
    if (c) { c.style.touchAction = want; c.style.cursor = want ? 'crosshair' : ''; }
  }
  function toNorm(e) {
    const c = canvasEl(), r = c && c.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    const W = c.width, H = c.height, s = Math.min(W, H);
    const fx = (e.clientX - r.left) / r.width * W, fy = (e.clientY - r.top) / r.height * H;
    return [(fx - W / 2) / s, (fy - H / 2) / s];
  }
  function hitTest(L, at) {
    for (let i = L.strokes.length - 1; i >= 0; i--) {
      const st = L.strokes[i], x = at[0] - st.dx, y = at[1] - st.dy, tol = Math.max(0.03, reach(st)), b = bboxN(st);
      if (x < b[0] - tol || x > b[2] + tol || y < b[1] - tol || y > b[3] + tol) continue;
      if (st.f && st.p.length >= 6 && inPoly(x, y, st.p)) return st;
      if (distPoly(x, y, st.p, st.f) <= tol) return st;
    }
    return null;
  }
  // Un toque deja una marca chica; un trazo largo se aligera si trae demasiados puntos.
  function finalize(st) {
    const p = st.p, x = p[0], y = p[1], z = st.z;
    if (lengthN(p, false) < TAP) {
      const ring = (r, ry, n) => { const out = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; out.push(round4(x + Math.cos(a) * r), round4(y + Math.sin(a) * ry)); } return out; };
      if (st.b === 'neon') { const r = (2.2 + z * 1.1) / UNIT; st.p = [x, y - r, x + r * 0.72, y, x, y + r, x - r * 0.72, y].map(round4); st.f = true; }
      else if (st.b === 'trama' || st.b === 'tex') { const r = (5 + z * 3) / UNIT; st.p = ring(r, r * 1.5, 24); st.f = true; }
      else if (st.b === 'seco') { const w = (7 + z * 4) / UNIT / 2, h = (2.5 + z * 1.6) / UNIT / 2; st.p = [x - w, y - h, x + w, y - h, x + w, y + h, x - w, y + h].map(round4); st.f = true; }
      else if (st.b === 'ventana') { const r = (9 + z * 5) / UNIT; st.p = ring(r, r, 32); st.f = true; }
      else st.p = [x, y];
    } else if (p.length > MAX_PTS * 2) {
      const keep = Math.ceil(p.length / 2 / MAX_PTS), out = [];
      for (let i = 0; i < p.length; i += 2 * keep) out.push(p[i], p[i + 1]);
      out.push(p[p.length - 2], p[p.length - 1]);
      st.p = out;
    }
    if (st.b === 'ventana') st.f = true;
    st._bb = st._rsK = st._inK = st._pxK = null;
  }
  function pushUndo(L, a) { L.undo.push(a); if (L.undo.length > MAX_UNDO) L.undo.shift(); }
  function down(e) {
    const step = armedStep();
    if (!step || S.ptr != null) return;
    const at = toNorm(e);
    if (!at) return;
    e.preventDefault(); e.stopPropagation();
    try { e.target.setPointerCapture(e.pointerId); } catch (_) {}
    S.ptr = e.pointerId;
    const id = ensureId(step), L = layer(id);
    if (S.tool === 'mover') {
      const hit = hitTest(L, at);
      S.sel = hit ? hit.id : null;
      S.drag = hit ? { st: hit, id, from: [hit.dx, hit.dy], at, idx: L.strokes.indexOf(hit), moved: false } : null;
      paintPanel();
      return;
    }
    S.sel = null;
    S.live = makeStroke({ b: S.brush, f: S.brush === 'ventana' || !!S.fillBy[S.brush], c: S.color, z: S.size, tx: S.brush === 'tex' ? S.tex : null, p: [round4(at[0]), round4(at[1])] });
    S.live.layer = id;
  }
  function move(e) {
    if (S.ptr !== e.pointerId) return;
    e.preventDefault();
    if (S.drag) {
      const at = toNorm(e);
      if (!at) return;
      const d = S.drag;
      d.st.dx = round4(d.from[0] + at[0] - d.at[0]); d.st.dy = round4(d.from[1] + at[1] - d.at[1]);
      d.moved = d.moved || Math.hypot(at[0] - d.at[0], at[1] - d.at[1]) > MIN_STEP;
      return;
    }
    const st = S.live;
    if (!st) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    for (const ev of (list && list.length ? list : [e])) {
      const at = toNorm(ev), p = st.p, n = p.length;
      if (!at || n >= MAX_LIVE * 2 || Math.hypot(at[0] - p[n - 2], at[1] - p[n - 1]) < MIN_STEP) continue;
      p.push(round4(at[0]), round4(at[1]));
    }
  }
  function up(e) {
    if (S.ptr !== e.pointerId) return;
    S.ptr = null;
    try { e.target.releasePointerCapture(e.pointerId); } catch (_) {}
    if (S.drag) {
      const d = S.drag, L = layer(d.id);
      S.drag = null;
      if (d.moved) {
        // (lo que se mueve pasa al frente)
        const i = L.strokes.indexOf(d.st);
        if (i >= 0) { L.strokes.splice(i, 1); L.strokes.push(d.st); }
        pushUndo(L, { k: 'mover', st: d.st, from: d.from, idx: d.idx });
        save();
      }
      paintPanel();
      return;
    }
    const st = S.live;
    S.live = null;
    if (!st || e.type === 'pointercancel') return;
    const L = layer(st.layer);
    delete st.layer;
    finalize(st);
    L.strokes.push(st);
    if (L.strokes.length > MAX_STROKES) L.strokes.shift();
    pushUndo(L, { k: 'add', st });
    // (una ventana solo se ve sobre el fondo negro de la capa: se pone sola)
    const step = armedStep();
    if (st.b === 'ventana' && step && !step.params.fondo) { step.params.fondo = true; persistSteps(); }
    save();
    paintPanel();
  }
  function persistSteps() { try { if (window._editTrazoRefresh) window._editTrazoRefresh(); else saveSettings(); } catch (_) {} }

  function undo(id) {
    const L = layer(id), a = L.undo.pop();
    if (!a) return false;
    if (a.k === 'add') { const i = L.strokes.indexOf(a.st); if (i >= 0) L.strokes.splice(i, 1); }
    else if (a.k === 'quitar') L.strokes.splice(Math.min(a.idx, L.strokes.length), 0, a.st);
    else if (a.k === 'mover') {
      a.st.dx = a.from[0]; a.st.dy = a.from[1];
      const i = L.strokes.indexOf(a.st);
      if (i >= 0) { L.strokes.splice(i, 1); L.strokes.splice(Math.min(a.idx, L.strokes.length), 0, a.st); }
    } else if (a.k === 'vaciar') L.strokes = a.strokes.slice();
    S.sel = null;
    save();
    return true;
  }
  // BORRAR: el trazo elegido con MOVER; sin elegido, la capa entera (DESHACER lo devuelve).
  function erase(id) {
    const L = layer(id);
    if (S.sel) {
      const i = L.strokes.findIndex(s => s.id === S.sel);
      if (i >= 0) pushUndo(L, { k: 'quitar', st: L.strokes.splice(i, 1)[0], idx: i });
      S.sel = null;
    } else if (L.strokes.length) {
      pushUndo(L, { k: 'vaciar', strokes: L.strokes.slice() });
      L.strokes = [];
    }
    save();
  }

  // ── Interfaz: el panel de la capa (con las piezas de CAPAS) ──────────────────
  let panelRoot = null, panelStep = null;
  const pill = (act, value, label, on, extra = '') =>
    `<button type="button" class="edit-fam-pill${on ? ' active' : ''}" data-tz="${act}" data-v="${value}" aria-pressed="${on}"${extra}>${label}</button>`;
  function paintPanel() {
    if (!panelRoot || !panelStep) return;
    const id = ensureId(panelStep), L = layer(id), fill = S.brush === 'ventana' || !!S.fillBy[S.brush];
    panelRoot.innerHTML =
      `<div class="edit-fam-panel trazo-fila">${BRUSHES.map(b => pill('pincel', b.id, b.label, b.id === S.brush)).join('')}</div>` +
      // (las texturas guardadas, si las hay: una tecla con su muestra cada una)
      (TX.list.length ? `<div class="edit-fam-panel trazo-fila trazo-tintas trazo-texturas">${TX.list.map(t => {
        const url = texThumb(t.id), name = String(t.nombre || 'textura').replace(/[<>&"]/g, '');
        return pill('textura', String(t.id).replace(/[<>&"]/g, ''), url ? `<i style="background-image:url(${url})"></i>` : name.slice(0, 6).toUpperCase(), S.brush === 'tex' && String(S.tex) === String(t.id), ` aria-label="${name}"`);
      }).join('')}</div>` : '') +
      `<div class="edit-fam-panel trazo-fila trazo-tintas">${COLORS.map(([name, hex], i) => pill('tinta', i, `<i style="background:${hex}"></i>`, i === S.color, ` aria-label="${name}"`)).join('')}</div>` +
      `<div class="edit-mini-row full"><span class="emr-lbl">GROSOR</span><input type="range" data-tz="grosor" min="1" max="10" step="1" value="${S.size}"><span class="emr-val" data-tz-val="grosor">${S.size}</span></div>` +
      `<div class="edit-fam-panel trazo-fila">` +
        pill('relleno', 1, 'RELLENO', fill, S.brush === 'ventana' ? ' disabled' : '') +
        pill('mover', 1, 'MOVER', S.tool === 'mover') +
        pill('fondo', 1, 'FONDO NEGRO', !!panelStep.params.fondo) +
        pill('deshacer', 1, 'DESHACER', false, L.undo.length ? '' : ' disabled') +
        pill('borrar', 1, S.sel ? 'BORRAR TRAZO' : 'BORRAR', false, L.strokes.length ? '' : ' disabled') +
      `</div>`;
  }
  function onPanelClick(e) {
    const b = e.target.closest('button[data-tz]');
    if (!b || !panelStep) return;
    e.stopPropagation();
    const act = b.dataset.tz, v = b.dataset.v, id = ensureId(panelStep);
    if (act === 'pincel') { S.brush = BRUSH_IDS.has(v) && v !== 'tex' ? v : 'neon'; S.tool = 'dibujar'; S.sel = null; }
    else if (act === 'textura') { S.brush = 'tex'; S.tex = v; S.tool = 'dibujar'; S.sel = null; texLoad(v); }
    else if (act === 'tinta') { S.color = Math.max(0, Math.min(COLORS.length - 1, +v | 0)); S.tool = 'dibujar'; }
    else if (act === 'relleno') S.fillBy[S.brush] = !S.fillBy[S.brush];
    else if (act === 'mover') { S.tool = S.tool === 'mover' ? 'dibujar' : 'mover'; S.sel = null; }
    else if (act === 'fondo') { panelStep.params.fondo = !panelStep.params.fondo; persistSteps(); return; }
    else if (act === 'deshacer') undo(id);
    else if (act === 'borrar') erase(id);
    paintPanel();
  }
  function onPanelInput(e) {
    const el = e.target.closest('input[data-tz="grosor"]');
    if (!el) return;
    e.stopPropagation();
    S.size = Math.max(1, Math.min(10, +el.value | 0));
    const val = panelRoot && panelRoot.querySelector('[data-tz-val="grosor"]');
    if (val) val.textContent = S.size;
  }
  // La llama _editRenderLayers (index.html) debajo de la fila de la capa abierta.
  function panel(i, step) {
    panelStep = step;
    panelRoot = document.createElement('div');
    panelRoot.className = 'edit-ascii-panel trazo-panel';
    panelRoot.dataset.trazo = ensureId(step);
    panelRoot.addEventListener('click', onPanelClick);
    panelRoot.addEventListener('input', onPanelInput);
    if (!TX.asked && texLib()) texRefresh();
    paintPanel();
    syncTouch();
    return panelRoot;
  }
  // «+ CAPA TRAZO», junto a las otras teclas de capa.
  function addKey() {
    const row = document.querySelector('#editHUD .edit-add-row');
    if (!row || document.getElementById('btnEditAddTrazo')) return;
    const key = document.createElement('button');
    key.className = 'edit-add-btn'; key.id = 'btnEditAddTrazo'; key.type = 'button'; key.textContent = '+ CAPA TRAZO';
    key.addEventListener('click', () => {
      try {
        if (editSteps.length >= EDIT_MAX_LAYERS) return;
        const step = { engine: 'trazo', on: true, params: { fondo: false } };
        ensureId(step);
        editSteps.push(step);
        _editExpandedPanel = { i: editSteps.length - 1, kind: 'trazo' };
        S.tool = 'dibujar'; S.sel = null;
        persistSteps();
      } catch (error) { console.error('TRAZO: ' + (error && error.message || error)); }
    });
    row.appendChild(key);
    const sync = () => { try { key.disabled = editSteps.length >= EDIT_MAX_LAYERS; } catch (_) {} };
    const list = document.getElementById('editLayersList');
    if (list) new MutationObserver(() => { sync(); syncTouch(); }).observe(list, { childList: true });
    sync();
  }
  function style() {
    const css = document.createElement('style');
    css.textContent =
      '.trazo-panel .edit-fam-panel{margin:0 0 6px;border-top:1px solid var(--dark)}' +
      '.trazo-panel .trazo-tintas .edit-fam-pill{flex:1 1 0;min-width:26px;padding:0}' +
      '.trazo-panel .trazo-tintas i{display:block;width:16px;height:16px;margin:auto;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.35)}' +
      '.trazo-panel .trazo-texturas i{width:22px;height:22px;background-size:cover;image-rendering:pixelated}';
    document.head.appendChild(css);
  }

  // ── Arranque ────────────────────────────────────────────────────────────────
  load();
  try { FLIP_STEP_ENGINES.trazo = { label: 'TRAZO', renderStep: render }; } catch (_) {}
  style();
  addKey();
  window.addEventListener('flip-texturas', () => { texRefresh(); });
  if (texLib()) texRefresh();
  const c = canvasEl();
  if (c) {
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  return {
    LOOP, COLORS, BRUSHES, panel, render,
    pitch(W, H) { return Math.max(1, Math.round(Math.min(W, H) / GRID)); },   // el píxel del dibujo (px): el paso de la trama
    // (para las pruebas y las hojas de evidencia)
    stats() { const c = S.cost; return { avg: c.n ? +(c.sum / c.n).toFixed(3) : 0, last: +c.last.toFixed(3), max: +c.max.toFixed(3), frames: c.n, strokes: c.strokes }; },
    resetStats() { Object.assign(S.cost, { sum: 0, n: 0, last: 0, max: 0 }); },
    state() { return { brush: S.brush, color: S.color, size: S.size, tool: S.tool, sel: S.sel, armed: armedId(), layers: [...S.layers].map(([id, L]) => ({ id, strokes: L.strokes.length, undo: L.undo.length })) }; },
    strokes(id) { return layer(id).strokes.map(st => ({ id: st.id, b: st.b, f: st.f, c: st.c, z: st.z, tx: st.tx, dx: st.dx, dy: st.dy, n: st.p.length >> 1, bbox: bboxN(st) })); },
    textures() { return { list: TX.list.map(t => String(t.id)), loaded: [...TX.bmp.keys()] }; },
    refreshTextures: texRefresh,
    add(id, o) { const st = makeStroke(o); if (st.p.length < 2) return null; finalize(st); layer(id).strokes.push(st); pushUndo(layer(id), { k: 'add', st }); save(); return st.id; },
    clear(id) { const L = layer(id); L.strokes = []; L.undo = []; save(); },
    undo, erase, saveNow,
    // estudio: lo que ESTUDIO (estudio-tacto.js) necesita para tocar los trazos sobre el lienzo (elegir,
    // mover, escalar, girar, quitar) y para su deshacer global (foto de la capa y vuelta a ella). Las
    // coordenadas son las de los trazos: lados cortos, con el centro del cuadro en 0,0.
    tacto: {
      hit(id, x, y) { const st = hitTest(layer(id), [x, y]); return st ? st.id : null; },
      box(id, sid) {
        const st = layer(id).strokes.find(s => s.id === sid);
        if (!st) return null;
        const b = bboxN(st), r = reach(st);
        return [b[0] + st.dx - r, b[1] + st.dy - r, b[2] + st.dx + r, b[3] + st.dy + r];
      },
      pose(id, sid) { const st = layer(id).strokes.find(s => s.id === sid); return st ? { p: st.p, dx: st.dx, dy: st.dy } : null; },
      set(id, sid, o) {
        const st = layer(id).strokes.find(s => s.id === sid);
        if (!st) return false;
        if (o.p) st.p = o.p.map(round4);
        st.dx = round4(+o.dx || 0); st.dy = round4(+o.dy || 0);
        st._bb = st._bbN = st._rs = st._rsK = st._in = st._inK = st._px = st._pxK = st._nc = st._tr = st._sp = null;
        return true;
      },
      front(id, sid) { const L = layer(id), i = L.strokes.findIndex(s => s.id === sid); if (i >= 0) L.strokes.push(L.strokes.splice(i, 1)[0]); },
      quitar(id, sid) { const L = layer(id), i = L.strokes.findIndex(s => s.id === sid); if (i < 0) return false; L.strokes.splice(i, 1); if (S.sel === sid) S.sel = null; save(); return true; },
      snap(id) { return layer(id).strokes.map(st => ({ b: st.b, f: st.f, c: st.c, z: st.z, s: st.s, dx: st.dx, dy: st.dy, p: st.p, tx: st.tx })); },
      restore(id, list) { const L = layer(id); L.strokes = (list || []).map(o => makeStroke(o)).filter(st => st.p.length >= 2); L.undo = []; S.sel = null; S.live = null; save(); },
      commit() { save(); },
    },
  };
})();
window.flipTrazo = flipTrazo;
