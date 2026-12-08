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
  const { LOOP, UNIT, TAU, GRID, COLORS } = flipPinceles;
  const bayer = (() => {
    try { if (BAYER8 && BAYER8.length === 64) return BAYER8; } catch (_) {}
    return flipPinceles.matriz(true);
  })();
  const {
    geoOf, toPx, clock, bboxN, lengthN, inPoly, distPoly, reach, round4, bboxPx, trace,
    buffer, release, halo, tone, marcaToque, pintores,
  } = flipPinceles.crea({ lienzo: () => document.createElement('canvas'), bayer });
  const { neon } = pintores;
  const STORE = 'flip.trazo';
  const MAX_STROKES = 300, MAX_PTS = 600, MAX_LIVE = 2400, MIN_STEP = 0.0025, TAP = 0.012, MAX_UNDO = 100;
  const BRUSHES = [
    { id: 'neon', label: 'NEÓN' }, { id: 'puntos', label: 'PUNTOS' }, { id: 'trama', label: 'TRAMA' },
    { id: 'seco', label: 'SECO' }, { id: 'cuadros', label: 'CUADROS' }, { id: 'ventana', label: 'VENTANA' },
  ];
  // (más el pincel «tex»: una textura guardada de la biblioteca de texturas.js, si la hay)
  const BRUSH_IDS = new Set(BRUSHES.map(b => b.id).concat('tex'));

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

  const patterns = new WeakMap();
  function pattern(ctx, key, make) {
    let per = patterns.get(ctx);
    if (!per) patterns.set(ctx, (per = new Map()));
    let p = per.get(key);
    if (!p) { p = ctx.createPattern(make(), 'repeat'); per.set(key, p); if (per.size > 24) per.delete(per.keys().next().value); }
    return p;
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

  const DRAW = { ...pintores, ventana, tex: textura };
  function drawStroke(ctx, st, g, k, src) {
    if (!st.p.length) return;
    const q = toPx(st, g);
    ctx.save();
    try { DRAW[st.b](ctx, st, q, g, k, src); }
    catch (error) { if (!drawStroke.warned) { drawStroke.warned = true; console.error('TRAZO: ' + (error && error.message || error)); } }
    finally { ctx.restore(); }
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
    const p = st.p;
    if (lengthN(p, false) < TAP) {
      marcaToque(st);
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
