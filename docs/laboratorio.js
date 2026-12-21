'use strict';
// ESTAMPILLAS · el laboratorio (estampillas, v136). Una sección propia de FLIP, al nivel de CÁMARA y
// ESTUDIO (se entra por el lanzador de modos; vive sobre la cámara, como PORTAL): la estampilla grande,
// viva, con la imagen de la cámara —o una foto o un video— impresa dentro; lo que se ve es lo que se edita.
//   · tocar un texto de la estampilla lo escribe ahí mismo (rótulo, número, valor, año, renglones);
//   · plantillas con miniaturas de verdad; franjas, papel, desgaste, matasellos, formato, borde, dónde va
//     la imagen y el pliego;
//   · PLIEGO: dos, tres o cuatro estampillas juntas, o una hoja entera con su dentado compartido, cada una
//     con su texto; se arrastra una sobre otra para cambiarlas de sitio;
//   · la colección: los diseños se guardan en el aparato (nada se borra solo) y se vuelve a ellos; uno
//     guardado se manda a la cámara (variante TUYA de PRINT) o a ESTUDIO como capa ETIQUETA;
//   · disparar: foto y video por las vías de siempre (saveBlob, la grabación con sus guardas).
// Dos medidas, cada una pensada para lo suyo:
//   · teléfono (toque): la estampilla ocupa casi toda la pantalla; abajo, solo los mandos de lo que se está
//     editando (una pestaña cada vez) y el disparador, al alcance del pulgar; tocar la mesa los esconde.
//   · computadora (ratón y teclado): la estampilla al centro y los mandos a los lados, todos a la vista;
//     los textos se escriben con el teclado (en la estampilla o en su columna), ⌘/Ctrl+Z deshace y
//     ⇧⌘Z / Ctrl+Y rehace, las flechas pasan de una estampilla a otra, y el pliego se arma arrastrando
//     (una estampilla sobre otra las cambia de sitio; una plantilla, un color o un papel soltados sobre
//     una estampilla se le ponen a ella).
// Cada estampilla es una ETIQUETA (etiqueta.js) con la imagen impresa en sus tintas (estampilla.js).
const flipLab = (function () {
  if (typeof document === 'undefined') return null;
  const STORE = 'flip.estampillas.lab', COLE = 'flip.estampillas.coleccion', CAMARA = 'flip.estampillas.camara';
  const NOMBRES = ['Flipcolor', 'Nocturna', 'Solaria', 'Marea', 'Valle', 'Aurora', 'Cosmos', 'Prisma'];
  const NUMEROS = ['T-120', 'E-180', 'V-240', 'T-60', 'E-120', 'T-90', 'V-180', 'T-30'];
  const PLANTILLAS = [['DIAGONAL', 'DIAGONAL'], ['CURVA', 'CURVA'], ['ESCALON', 'ESCALÓN'], ['SOL', 'SOL'], ['HORIZONTE', 'HORIZONTE'], ['ESPACIO', 'ESPACIO'], ['PRISMA', 'PRISMA']];
  const PALETAS = [['ARCOIRIS', 'ARCOÍRIS'], ['ATARDECER', 'OCASO'], ['MAR', 'MAR'], ['NEON', 'NEÓN'], ['OTONO', 'OTOÑO']];
  const PLIEGOS = [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['HOJA', 'HOJA']];
  const IMAGEN = [['RECUADRO', 'RECUADRO'], ['FONDO', 'DE FONDO'], ['DISCO', 'DENTRO'], ['NO', 'SIN IMAGEN']];
  const TEXTOS = [['nombre', 'NOMBRE', 18], ['numero', 'NÚMERO', 10], ['valor', 'VALOR', 6], ['anio', 'AÑO', 6], ['arriba', 'ARRIBA', 0], ['renglones', 'RENGLONES', 0], ['lema', 'LEMA', 0]];
  const MESA = 'rgb(11,10,9)';
  const E = () => window.flipEtiqueta;
  const state = { active: false, built: false, design: null, fuente: 'cam', media: null, video: false, rec: null, lastT: 0, thumbs: '', editing: null, coleOpen: false, sec: 'plantilla', drag: null, dropAt: -1, ancho: false };
  let root = null, stage = null, canvas = null, ctx = null, cole = null, fileInput = null, mediaVideo = null, mq = null;

  // ── El diseño: un pliego de estampillas (cada una, los ajustes de una ETIQUETA) ─────────────────
  function stampOf(i, base) {
    const e = E();
    const p = Object.assign(e.defaults(), base || {}, {
      plantilla: base && base.plantilla || PLANTILLAS[[0, 1, 3, 2, 5, 4, 6][i % 7]][0], paleta: base && base.paleta || PALETAS[[0, 1, 2, 4, 0, 1, 3][i % 7]][0],
      nombre: base && base.nombre || NOMBRES[i % NOMBRES.length], numero: base && base.numero || NUMEROS[i % NUMEROS.length],
      foto: base && base.foto || 'SI', impresion: 'TINTAS', seed: (base && Number.isFinite(base.seed)) ? base.seed : (0x51ed270b + i * 0x9e3779b1) >>> 0,
    });
    if (!base && i % 4 === 1) p.papel = 'NEGRO';
    return e.clamp(p);
  }
  function fresh() { return { pliego: '1', sel: 0, stamps: [stampOf(0)] }; }
  function clampDesign(d) {
    const e = E();
    if (!d || typeof d !== 'object' || !Array.isArray(d.stamps) || !d.stamps.length) return fresh();
    const out = { pliego: PLIEGOS.some(x => x[0] === d.pliego) ? d.pliego : '1', sel: 0, stamps: d.stamps.slice(0, 6).map(s => e.clamp(Object.assign({}, s, { impresion: 'TINTAS' }))) };
    out.sel = Math.max(0, Math.min(out.stamps.length - 1, d.sel | 0));
    ensure(out);
    return out;
  }
  function count(d) { return d.pliego === 'HOJA' ? 6 : +d.pliego; }
  function ensure(d) { while (d.stamps.length < count(d)) d.stamps.push(stampOf(d.stamps.length)); d.sel = Math.min(d.sel, count(d) - 1); }
  const read = (key, fb) => { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fb : v; } catch (_) { return fb; } };
  const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (_) {} };
  let saveTimer = 0;
  let designVersion = 0;
  function persist() { designVersion++; clearTimeout(saveTimer); saveTimer = setTimeout(() => write(STORE, state.design), 250); }
  function current() { return state.design.stamps[state.design.sel]; }
  const round = p => p.plantilla === 'SOL' || p.plantilla === 'HORIZONTE' || p.plantilla === 'ESPACIO';
  // Dónde va la imagen de verdad (AUTO: el disco, el fondo negro o el recuadro; el disco, solo si lo hay).
  function whereOf(p) {
    const dark = p.papel === 'NEGRO' || p.plantilla === 'ESPACIO' || p.plantilla === 'PRISMA';
    const w = p.ventana !== 'AUTO' ? p.ventana : round(p) ? 'DISCO' : dark ? 'FONDO' : 'RECUADRO';
    return w === 'DISCO' && !round(p) ? 'RECUADRO' : w;
  }

  // ── Deshacer y rehacer ──────────────────────────────────────────────────────────────────────
  // Cada cambio guarda antes cómo estaba; lo que se arrastra o se escribe de corrido (el desgaste, un
  // texto) cuenta como un solo cambio. Elegir otra estampilla del pliego no es un cambio.
  const hist = { past: [], future: [], until: 0, key: '' };
  function remember(gesture) {
    const now = performance.now();
    if (gesture && gesture === hist.key && now < hist.until) { hist.until = now + 800; return; }
    hist.until = gesture ? now + 800 : 0;
    hist.key = gesture || '';
    const j = JSON.stringify(state.design);
    if (hist.past[hist.past.length - 1] === j) return;
    hist.past.push(j);
    if (hist.past.length > 80) hist.past.shift();
    hist.future.length = 0;
  }
  function travel(from, to) {
    if (!from.length) return false;
    to.push(JSON.stringify(state.design));
    state.design = clampDesign(JSON.parse(from.pop()));
    hist.until = 0;
    closeEditor(); persist(); syncUi();
    return true;
  }
  const undo = () => travel(hist.past, hist.future), redo = () => travel(hist.future, hist.past);
  function setParam(key, val, o = {}) {
    const d = state.design, e = E();
    const at = Number.isInteger(o.at) ? o.at : d.sel;
    if (!o.quiet) remember(o.gesture ? key + ':' + at : '');
    // (en la hoja, el formato es el de todas: van pegadas)
    const all = o.all || (key === 'formato' && d.pliego === 'HOJA');
    const apply = i => { d.stamps[i] = e.clamp(Object.assign({}, d.stamps[i], { [key]: val })); };
    if (all) d.stamps.forEach((_, i) => apply(i)); else apply(at);
    persist(); syncUi();
  }
  function setPliego(v) {
    const d = state.design;
    if (d.pliego === v) return;
    remember();
    d.pliego = v;
    ensure(d);
    if (v === 'HOJA') { const f = d.stamps[d.sel].formato; d.stamps.forEach((s, i) => { d.stamps[i] = E().clamp(Object.assign({}, s, { formato: f })); }); }
    persist(); syncUi();
  }
  function swap(i, j) {
    const d = state.design;
    if (i === j || i < 0 || j < 0) return;
    remember();
    const s = d.stamps[i]; d.stamps[i] = d.stamps[j]; d.stamps[j] = s;
    d.sel = j;
    persist(); syncUi();
  }

  // ── Dónde va cada estampilla en el cuadro ────────────────────────────────────────────────────
  function layout(d, W, H) {
    const e = E(), F = e.formatos(), n = count(d), m = 0.05 * Math.min(W, H), gap = 0.03 * Math.min(W, H);
    const fit = (cell, f) => {
      const a = F[f] || 0.6;
      let w = cell.w, h = w / a;
      if (h > cell.h) { h = cell.h; w = h * a; }
      return { x: Math.round(cell.x + (cell.w - w) / 2), y: Math.round(cell.y + (cell.h - h) / 2), w: Math.round(w), h: Math.round(h) };
    };
    if (d.pliego === 'HOJA') {
      // la hoja: seis estampillas pegadas, del mismo formato, en el papel común con su dentado
      // (tres por dos o dos por tres: la que deje las estampillas más grandes)
      const a = F[d.stamps[0].formato] || 0.6;
      const cellOf = (cols, rowsN) => { let cw = (W - 2 * m) / cols, ch = cw / a; if (ch * rowsN > H - 2 * m) { ch = (H - 2 * m) / rowsN; cw = ch * a; } return [cw, ch]; };
      const wide = cellOf(3, 2)[0] >= cellOf(2, 3)[0], cols = wide ? 3 : 2, rowsN = wide ? 2 : 3;
      const [cw, ch] = cellOf(cols, rowsN);
      const sx = (W - cw * cols) / 2, sy = (H - ch * rowsN) / 2, rects = [];
      for (let r = 0; r < rowsN; r++) for (let c = 0; c < cols; c++) rects.push({ x: sx + c * cw, y: sy + r * ch, w: cw, h: ch });
      return { rects, sheet: { x: sx, y: sy, w: cw * cols, h: ch * rowsN }, cols, rows: rowsN };
    }
    if (n === 1) { const m1 = 0.035 * Math.min(W, H); return { rects: [fit({ x: m1, y: m1, w: W - 2 * m1, h: H - 2 * m1 }, d.stamps[0].formato)] }; }
    // (tres con la tercera apaisada: dos arriba y la apaisada abajo, a lo ancho de las dos)
    const fmt = i => d.stamps[i].formato;
    if (n === 3 && fmt(2) === 'HORIZONTAL' && fmt(0) !== 'HORIZONTAL' && fmt(1) !== 'HORIZONTAL') {
      const at = Math.min(F[fmt(0)], F[fmt(1)]), ah = F.HORIZONTAL;
      const wt = Math.min((W - 2 * m - gap) / 2, (H - 2 * m - gap - gap / ah) / (1 / at + 2 / ah));
      const h1 = wt / at, wb = 2 * wt + gap, h2 = wb / ah, bx = (W - wb) / 2, by = (H - h1 - gap - h2) / 2;
      return { rects: [fit({ x: bx, y: by, w: wt, h: h1 }, fmt(0)), fit({ x: bx + wt + gap, y: by, w: wt, h: h1 }, fmt(1)), fit({ x: bx, y: by + h1 + gap, w: wb, h: h2 }, fmt(2))] };
    }
    // (en fila si caben mejor así, en columna si no; cuatro, en cuadro)
    const a0 = F[d.stamps[0].formato] || 0.6, cells = [];
    const rowFit = Math.min((W - 2 * m - gap * (n - 1)) / n / a0, H - 2 * m), colFit = Math.min((H - 2 * m - gap * (n - 1)) / n, (W - 2 * m) / a0);
    if (n === 4) {
      const cw = (W - 2 * m - gap) / 2, ch = (H - 2 * m - gap) / 2;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) cells.push({ x: m + c * (cw + gap), y: m + r * (ch + gap), w: cw, h: ch });
    } else if (rowFit >= colFit) {
      const cw = (W - 2 * m - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) cells.push({ x: m + i * (cw + gap), y: m, w: cw, h: H - 2 * m });
    } else {
      const ch = (H - 2 * m - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) cells.push({ x: m, y: m + i * (ch + gap), w: W - 2 * m, h: ch });
    }
    return { rects: cells.map((cell, i) => fit(cell, d.stamps[i].formato)) };
  }

  // ── Pintar un diseño (la vista, la foto, la cámara, la colección) ─────────────────────────────
  const sheets = typeof FlipSello !== 'undefined' ? FlipSello.cache(3) : null;
  let mini = null, miniSource = null, miniSize = '';
  // Con varias estampillas, la imagen se achica una vez por cuadro y todas la leen de ahí (no se sube
  // la cámara entera seis veces a la gráfica).
  function shared(src, L, still) {
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
    if (!sw || !sh) return src;
    const need = Math.max(...L.rects.map(R => Math.max(R.w, R.h))) * 1.1, k = Math.min(1, need / Math.max(sw, sh));
    if (k > 0.8) return src;
    if (!mini) mini = document.createElement('canvas');
    const w = Math.max(16, Math.round(sw * k)), h = Math.max(16, Math.round(sh * k));
    const size = w + ':' + h;
    if (still && miniSource === src && miniSize === size) return mini;
    if (mini.width !== w || mini.height !== h) { mini.width = w; mini.height = h; }
    const g = mini.getContext('2d');
    g.imageSmoothingEnabled = true;
    try { g.imageSmoothingQuality = 'medium'; } catch (_) {}
    g.drawImage(src, 0, 0, w, h);
    miniSource = still ? src : null; miniSize = size;
    return mini;
  }
  // Un horneado por composición. En HOJA la silueta de papel es continua salvo las perforaciones.
  function sheetShape(L, u, seed) {
    const S = L.sheet, R0 = L.rects[0];
    const shape = FlipSello.outline(S, { u, seed, perf: true });
    const { path, radius, pitchX, pitchY, nw, nh } = shape;
    const holes = new Set();
    const hole = (x, y) => {
      const key = Math.round(x * 16) + ':' + Math.round(y * 16);
      if (!holes.has(key)) { holes.add(key); path.moveTo(x + radius, y); path.arc(x, y, radius, 0, Math.PI * 2); }
    };
    for (let c = 1; c < L.cols; c++) for (let k = 1; k < nh; k++) hole(S.x + c * R0.w, S.y + k * pitchY);
    for (let r = 1; r < L.rows; r++) for (let k = 1; k < nw; k++) hole(S.x + k * pitchX, S.y + r * R0.h);
    return shape;
  }
  function bounds(rs) {
    const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
    return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
  }
  // (cada paso avisa antes lo que pesa, en ms de un teléfono a 1024 × 1816: papel.js reparte los pasos por cuadro)
  function* plates(g, stamps, rects, W, H) {
    const { ga, gb, gc, gd } = g, { print, postmarkOf } = E().planchas, windows = [];
    const kp = W * H / 1860000;
    yield 9 * kp;
    const post = FlipSello.sheet(W, H), pg = post.getContext('2d');
    try {
      for (let i = 0; i < rects.length; i++) {
        const p = stamps[i], R = rects[i], u = Math.min(R.w, R.h) / 100;
        const dark = p.papel === 'NEGRO' || p.plantilla === 'ESPACIO' || p.plantilla === 'PRISMA';
        const { field, window } = print(null, R, p, u, 'campo');
        windows.push(window ? { ...window, p } : null);
        for (const ctx of [ga, gb, gc, gd]) {
          ctx.save(); ctx.beginPath(); ctx.rect(R.x, R.y, R.w, R.h); ctx.clip();
        }
        yield 30 * kp / rects.length;
        print(ga, R, p, u, 'llave');
        yield 30 * kp / rects.length;
        print(gb, R, p, u, 'color');
        yield 10 * kp / rects.length;
        gc.globalCompositeOperation = 'lighter';
        gc.fillStyle = `rgb(0,${(dark ? 128 : 0) + Math.round(p.desgaste * 1.27)},0)`;
        gc.fillRect(R.x, R.y, R.w, R.h);
        if (field) {
          if (window && window.where === 'RECUADRO') {
            const B = window.box, cut = new Path2D();
            cut.rect(R.x, R.y, R.w, R.h); cut.rect(B.x - 1.6 * u, B.y - 1.6 * u, B.w + 3.2 * u, B.h + 3.2 * u);
            gc.clip(cut, 'evenodd');
          }
          gc.fillStyle = '#f00'; gc.fill(field);
        }
        if (window) {
          ga.globalCompositeOperation = 'lighter'; ga.fillStyle = '#00f'; ga.fill(window.path);
          gd.fillStyle = `rgb(0,0,${40 * (i + 1)})`; gd.fill(window.path);
        }
        for (const ctx of [ga, gb, gc, gd]) ctx.restore();
        const mark = postmarkOf(p, R, u);
        if (mark) {
          yield 25 * kp / rects.length;
          pg.save(); pg.beginPath(); pg.rect(R.x, R.y, R.w, R.h); pg.clip();
          FlipSello.postmark(pg, { postmark: mark, seed: p.seed, u }, 1);
          pg.restore();
        }
      }
      yield 14 * kp;
      pg.globalCompositeOperation = 'source-in'; pg.fillStyle = '#00f'; pg.fillRect(0, 0, W, H);
      gc.save(); gc.globalCompositeOperation = 'lighter'; gc.drawImage(post, 0, 0); gc.restore();
      return windows;
    } finally { post.width = post.height = 0; }
  }
  const labJobs = new WeakMap();
  function physical(g, W, H, d, L, src, o) {
    if (!window.flipPapel || !flipPapel.activo('LAB') || o.drag || o.skipMaterial) return false;
    const hoja = !!L.sheet, multi = L.rects.length > 1;
    // En el visor, el relieve y su pasada de luz usan menos puntos. La foto conserva la medida de salida.
    const pixels = o.live ? (multi ? 620000 : 900000) : (multi ? 1800000 : 2800000);
    const scale = Math.min(1, Math.sqrt(pixels / (W * H)));
    const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
    let labJob = labJobs.get(d);
    if (!labJob || labJob.w !== w || labJob.h !== h || labJob.version !== designVersion) {
      const l = w === W && h === H ? L : layout(d, w, h);
      const stamps = l.rects.map((_, i) => hoja ? { ...d.stamps[i], formato: d.stamps[0].formato } : d.stamps[i]);
      const p = stamps[0], R = l.sheet || bounds(l.rects), seed = p.seed, wear = p.desgaste / 100;
      const u = Math.min(l.rects[0].w, l.rects[0].h) / 100;
      const key = JSON.stringify([d.pliego, stamps]);
      const base = [d.pliego, stamps.map(p => p.formato).join(',')].join(':');
      const shape = () => {
        if (hoja) return sheetShape(l, u, seed);
        const path = new Path2D();
        l.rects.forEach((r, i) => path.addPath(FlipSello.outline(r, {
          u: Math.min(r.w, r.h) / 100, perf: stamps[i].borde === 'DIENTES', seed: stamps[i].seed,
        }).path));
        return { path };
      };
      labJob = {
        w, h, version: designVersion, W: w, H: h, R, u, seed, frameOn: true, key, base, shape,
        p: { diseno: 'LAB', cols: [], wear, age: 0.22 + 0.78 * wear },
        // Por debajo de un punto, las fibras finas se suman en el fieltro y la cáscara horneados.
        density: multi ? Math.max(0.12, Math.min(1, Math.round(u / 9 * 10) / 10)) : 1,
        plates: gg => plates(gg, stamps, l.rects, w, h),
      };
      labJobs.set(d, labJob);
    }
    const sw = src && (src.videoWidth || src.width), sh = src && (src.videoHeight || src.height);
    return flipPapel.render({
      ...labJob, ctx: g, outW: o.live ? w : W, outH: o.live ? h : H, dstW: W, dstH: H, source: sw && sh ? src : null, srcW: sw, srcH: sh,
      live: !!o.live, thumb: !!o.thumb, mirror: !!o.mirror, still: !!o.still, incremental: !!o.incremental, pose: o.pose,
      quant: win => {
        if (o.still && win.src === src) return win.ink;
        const q = flipEstampilla.labelQ(src, sw, sh, win, win.p, win, !!o.live && !o.still);
        let opaque = q.diseno === 'NEGRA' ? 1 : 0;
        if (opaque && win.where === 'FONDO') opaque = win.p.formato === 'HORIZONTAL' ? -2 : 2;
        if (q.diseno === 'SOL' && win.p.papel === 'NEGRO') opaque = 3;
        const ink = { crop: q.crop, q: q.q, opaque };
        if (o.still) { win.src = src; win.ink = ink; }
        return ink;
      },
    });
  }
  const readyCanvases = new WeakMap();
  function paint(g, W, H, d, src, o = {}) {
    const e = E(), L = layout(d, W, H), hoja = !!L.sheet, drag = o.drag;
    const papel = physical(g, W, H, d, L, src, o);
    const sizeKey = W + ':' + H;
    const sameSize = readyCanvases.get(g) === sizeKey;
    readyCanvases.set(g, sizeKey);
    if (papel === 'espera') {
      if (!sameSize) { g.fillStyle = MESA; g.fillRect(0, 0, W, H); }
      return L;
    }
    g.save();
    if (papel !== true) {
      if (src && L.rects.length > 1) src = shared(src, L);
      g.fillStyle = MESA;
      g.fillRect(0, 0, W, H);
      const lote = !!(src && L.rects.length > 1 && window.flipEstampilla && flipEstampilla.lote);
      if (lote) flipEstampilla.lote(true);
      try {
        const one = (i, R, ov) => {
          if (drag && drag.i === i) return;   // (la que se arrastra va al final, sobre las demás)
          const p = hoja ? Object.assign({}, d.stamps[i], { formato: d.stamps[0].formato }) : d.stamps[i];
          e.drawStamp(g, src, p, R, ov, !!o.live, !!o.mirror);
        };
        if (hoja) {
          // el papel común (su dentado por fuera, su pátina), y encima las estampillas sin dentado propio
          const S = L.sheet, R0 = L.rects[0], u = Math.min(R0.w, R0.h) / 100, seed = d.stamps[0].seed, wear = d.stamps[0].desgaste / 100;
          const key = [W, H, S.x, S.y, S.w, S.h, seed, wear].join(':');
          const sheet = sheets.get(key, () => FlipSello.build(W, H, S, { seed, u, wear, age: 0.22 + 0.78 * wear, perf: true, mesa: 'solid', surface: [11, 10, 9], paper: [236, 224, 199], edge: true }));
          g.drawImage(sheet.over, 0, 0, W, H);
          L.rects.forEach((R, i) => one(i, R, { perf: false, mesa: 'none', edge: false }));
          // las líneas de agujeros entre estampilla y estampilla, al paso del dentado de fuera: la mesa se ve por ellos
          const goal = 5.6 * u, nw = Math.max(3, Math.round(S.w / goal)), nh = Math.max(3, Math.round(S.h / goal));
          const sx = S.w / nw, sy = S.h / nh, rad = Math.min(sx, sy) * 0.31;
          g.fillStyle = MESA;
          g.beginPath();
          for (let c = 1; c < L.cols; c++) { const x = S.x + c * R0.w; for (let k = 0; k <= nh; k++) { g.moveTo(x + rad, S.y + k * sy); g.arc(x, S.y + k * sy, rad, 0, Math.PI * 2); } }
          for (let r = 1; r < L.rows; r++) { const y = S.y + r * R0.h; for (let k = 0; k <= nw; k++) { g.moveTo(S.x + k * sx + rad, y); g.arc(S.x + k * sx, y, rad, 0, Math.PI * 2); } }
          g.fill();
          g.globalCompositeOperation = 'multiply';
          g.drawImage(sheet.patina, 0, 0, W, H);
          g.globalCompositeOperation = 'source-over';
        } else L.rects.forEach((R, i) => one(i, R, null));
      } finally { if (lote) flipEstampilla.lote(false); }
    }
    if (o.marca) {
      // (en la vista: la elegida, con un filete; adonde caería lo que se arrastra, con otro; en las tomas no sale)
      const lw = Math.max(2, Math.min(W, H) * 0.005);
      const ring = (R, color, dash) => {
        g.strokeStyle = color; g.lineWidth = lw;
        if (g.setLineDash) g.setLineDash(dash ? [lw * 3, lw * 2] : []);
        g.strokeRect(R.x - lw * 2.5, R.y - lw * 2.5, R.w + lw * 5, R.h + lw * 5);
      };
      if (count(d) > 1) ring(L.rects[d.sel], 'rgba(255,245,228,.9)', true);
      if (o.dropAt >= 0 && L.rects[o.dropAt]) ring(L.rects[o.dropAt], 'rgba(0,200,110,.95)', false);
      if (g.setLineDash) g.setLineDash([]);
    }
    if (drag && L.rects[drag.i]) {
      // la que se arrastra, un poco más chica, siguiendo el dedo o el ratón
      const R = L.rects[drag.i], s = 0.86, w = R.w * s, h = R.h * s;
      const p = hoja ? Object.assign({}, d.stamps[drag.i], { formato: d.stamps[0].formato }) : d.stamps[drag.i];
      g.globalAlpha = 0.92;
      e.drawStamp(g, src, p, { x: drag.x - w / 2, y: drag.y - h / 2, w, h }, null, true, !!o.mirror);
      g.globalAlpha = 1;
    }
    g.restore();
    return L;
  }
  // La imagen de entrada: la cámara, la foto o el video elegidos.
  function source() {
    if (state.fuente === 'foto' && state.media) return { src: state.media, mirror: false };
    if (state.fuente === 'video' && mediaVideo && mediaVideo.videoWidth) return { src: mediaVideo, mirror: false };
    if (typeof vid !== 'undefined' && vid.videoWidth) {
      const cam = typeof camSourceForEngines === 'function' ? camSourceForEngines() : { source: vid };
      return { src: cam.source || vid, mirror: typeof camMirror === 'function' ? !!camMirror() : false };
    }
    return { src: null, mirror: false };
  }

  // ── La interfaz ─────────────────────────────────────────────────────────────────────────────
  const CSS = `
  #labEstampillas { position: fixed; left: 0; right: 0; bottom: 0; top: var(--shell-top, 52px); z-index: 25; display: none;
    background: var(--si-fondo, #EEE8D8); color: var(--si-tinta, #20261A); font: var(--si-rotulo, 700 12px/1 system-ui, sans-serif); overflow: hidden;
    -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
  body.lab-estampillas #labEstampillas { display: flex; }
  #labEstampillas button { font: inherit; cursor: pointer; }
  #labEstampillas .lab-centro { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
  #labEstampillas .lab-stage { position: relative; flex: 1 1 auto; min-height: 120px; background: ${MESA}; overflow: hidden; }
  #labEstampillas canvas.lab-canvas { position: absolute; left: 0; top: 0; display: block; touch-action: none; }
  #labEstampillas .lab-col { display: none; }
  #labEstampillas .lab-sec { display: none; }
  #labEstampillas .lab-sec h3 { display: none; margin: 0; font-size: 10px; letter-spacing: .14em; color: var(--si-suave, #62534B); }
  #labEstampillas .lab-sec-body { display: flex; align-items: center; gap: 6px; }
  #labEstampillas .lab-thumb { flex: none; padding: 0; border: 2px solid transparent; border-radius: var(--si-r-mini, 12px); background: ${MESA}; overflow: hidden; }
  #labEstampillas .lab-thumb canvas { width: 100%; height: 100%; display: block; pointer-events: none; }
  #labEstampillas .lab-thumb.is-on { border-color: var(--si-acento, #008048); }
  #labEstampillas .lab-chip { flex: none; min-height: 36px; padding: 0 13px; border: 0; border-radius: var(--si-r-pildora, 999px); background: var(--si-tecla, #DDD0BE);
    color: var(--si-tinta, #2B1E18); font-size: 11px; letter-spacing: .06em; white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
  #labEstampillas .lab-chip.is-on { background: var(--si-acento, #008048); color: var(--si-sobre-acento, #FFF5E4); }
  #labEstampillas .lab-chip[aria-disabled="true"] { opacity: .38; }
  #labEstampillas .lab-chip i { width: 18px; height: 12px; border-radius: 3px; flex: none; }
  #labEstampillas .lab-sep { flex: none; width: 8px; }
  #labEstampillas .lab-wear { flex: 1; min-width: 110px; display: flex; align-items: center; gap: 8px; }
  #labEstampillas .lab-wear b { font-size: 10px; letter-spacing: .1em; color: var(--si-suave, #62534B); }
  #labEstampillas .lab-wear input { flex: 1; min-width: 0; accent-color: var(--si-acento, #008048); height: 30px; }
  #labEstampillas .lab-bar { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 8px 14px calc(10px + env(safe-area-inset-bottom, 0px)); }
  #labEstampillas .lab-btn { flex: none; width: 46px; height: 46px; border-radius: 50%; border: 0; background: var(--si-tecla, #DDD0BE); color: var(--si-tinta, #2B1E18); display: grid; place-items: center; padding: 0; }
  #labEstampillas .lab-btn svg { width: 22px; height: 22px; }
  #labEstampillas .lab-btn.is-on { background: var(--si-acento, #008048); color: var(--si-sobre-acento, #FFF5E4); }
  #labEstampillas .lab-btn[disabled] { opacity: .35; cursor: default; }
  #labEstampillas .lab-shutter { flex: none; width: 66px; height: 66px; border-radius: 50%; border: 4px solid var(--si-tinta, #2B1E18); background: transparent; padding: 0; display: grid; place-items: center; }
  #labEstampillas .lab-shutter i { width: 50px; height: 50px; border-radius: 50%; background: var(--si-tinta, #2B1E18); transition: .15s; }
  #labEstampillas .lab-shutter.is-video i { background: var(--si-rec, #F54846); }
  #labEstampillas .lab-shutter.is-rec i { width: 26px; height: 26px; border-radius: 6px; background: var(--si-rec, #F54846); }
  #labEstampillas .lab-solo-ancho { display: none; }
  #labEstampillas .lab-editor { position: absolute; z-index: 2; margin: 0; padding: 4px 8px; border: 2px solid var(--si-acento, #008048); border-radius: 6px;
    background: rgba(250, 244, 230, .97); color: #1e1b19; font: 800 16px/1.2 var(--si-fuente, system-ui), sans-serif; resize: none; outline: 0; box-shadow: 0 6px 18px rgba(0, 0, 0, .35); }
  #labEstampillas .lab-cole { position: absolute; inset: 0; z-index: 3; display: none; flex-direction: column; background: var(--si-fondo, #EEE8D8); }
  #labEstampillas .lab-cole.is-open { display: flex; }
  #labEstampillas .lab-cole-head { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; }
  #labEstampillas .lab-cole-grid { flex: 1; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; padding: 4px 14px 14px; align-content: start; }
  #labEstampillas .lab-item { display: flex; flex-direction: column; gap: 6px; }
  #labEstampillas .lab-item canvas { width: 100%; aspect-ratio: 4 / 5; background: ${MESA}; border-radius: var(--si-r-mini, 12px); cursor: pointer; }
  #labEstampillas .lab-item div { display: flex; gap: 4px; }
  #labEstampillas .lab-item .lab-chip { flex: 1; min-height: 32px; padding: 0 4px; font-size: 10px; justify-content: center; }
  #labEstampillas .lab-vacia { grid-column: 1 / -1; padding: 30px 0; text-align: center; color: var(--si-suave, #62534B); letter-spacing: .1em; font-size: 11px; }

  /* teléfono: la estampilla casi a pantalla entera; abajo, una pestaña de mandos cada vez */
  #labEstampillas:not(.lab-ancho) .lab-centro { width: 100%; }
  #labEstampillas:not(.lab-ancho) .lab-dock { flex: none; }
  #labEstampillas:not(.lab-ancho) .lab-opciones { height: 74px; display: flex; align-items: center; }
  #labEstampillas:not(.lab-ancho) .lab-sec.is-on { display: block; width: 100%; }
  #labEstampillas:not(.lab-ancho) .lab-sec-body { overflow-x: auto; padding: 0 12px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  #labEstampillas:not(.lab-ancho) .lab-sec-body::-webkit-scrollbar { display: none; }
  #labEstampillas:not(.lab-ancho) .lab-sec[data-sec="papel"] .lab-sec-body { flex-wrap: wrap; row-gap: 4px; overflow: visible; }
  #labEstampillas:not(.lab-ancho) .lab-sec[data-sec="papel"] .lab-wear { flex-basis: 100%; }
  #labEstampillas:not(.lab-ancho) .lab-sec[data-sec="papel"] .lab-chip { min-height: 32px; }
  #labEstampillas:not(.lab-ancho) .lab-thumb { width: 52px; height: 65px; }
  #labEstampillas .lab-tabs { display: flex; justify-content: space-between; gap: 2px; padding: 2px 8px 0; border-top: 1px solid rgba(0, 0, 0, .08); }
  #labEstampillas .lab-tab { flex: 1; min-width: 0; height: 34px; padding: 0 2px; border: 0; background: none; color: var(--si-suave, #62534B); font-size: 10.5px; letter-spacing: .06em; border-radius: 8px; }
  #labEstampillas .lab-tab.is-on { color: var(--si-tinta, #2B1E18); box-shadow: inset 0 -3px 0 var(--si-acento, #008048); }
  #labEstampillas.lab-limpio:not(.lab-ancho) .lab-dock { display: none; }
  /* (modulos v137) La botonera común (última toma, foto/video, la mascota, ajustes, girar) va debajo, en el
     sitio de todos los módulos: de esta fila salen el disparador, foto/video y girar, que ahora son suyos. */
  body.modo-pupitre #labEstampillas { bottom: var(--mode-deck-h, 104px); }
  body.modo-pupitre #labEstampillas :is(#labFlip, #labShutter, #labMode) { display: none; }
  /* En el teléfono, lo que queda de esa fila (la imagen, guardar el diseño y la colección) va al final de la fila de
     opciones, con sus pestañas: no le quita una fila de alto a la estampilla. */
  #labEstampillas .lab-centro { position: relative; }
  @media not all and (orientation: landscape) and (max-height: 540px) {
  body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-bar { position: absolute; right: 4px; bottom: 53px; padding: 0; gap: 4px; z-index: 1; background: var(--si-fondo, #EEE8D8); box-shadow: -10px 0 10px -4px var(--si-fondo, #EEE8D8); }
  body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-bar .lab-btn { width: 40px; height: 40px; }
  body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-bar .lab-btn svg { width: 19px; height: 19px; }
  body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-opciones { padding-right: 140px; box-sizing: border-box; }
  body.modo-pupitre #labEstampillas.lab-limpio:not(.lab-ancho) .lab-bar { display: none; }
  }

  /* teléfono bajo (un iPhone con sus barras): todo un poco más apretado, que la estampilla no pierda alto */
  @media (max-height: 700px) and (orientation: portrait) {
    #labEstampillas:not(.lab-ancho) .lab-opciones { height: 64px; }
    #labEstampillas:not(.lab-ancho) .lab-thumb { width: 46px; height: 57px; }
    #labEstampillas:not(.lab-ancho) .lab-chip { min-height: 34px; }
    #labEstampillas:not(.lab-ancho) .lab-sec[data-sec="papel"] .lab-chip { min-height: 28px; }
    #labEstampillas:not(.lab-ancho) .lab-wear input { height: 24px; }
    #labEstampillas:not(.lab-ancho) .lab-tab { height: 32px; }
    #labEstampillas:not(.lab-ancho) .lab-bar { padding-top: 5px; padding-bottom: calc(7px + env(safe-area-inset-bottom, 0px)); }
    body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-bar { bottom: 38px; padding: 0; }
    body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-opciones { height: 60px; }
    body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-tab { height: 28px; }
    #labEstampillas:not(.lab-ancho) .lab-btn { width: 42px; height: 42px; }
    #labEstampillas:not(.lab-ancho) .lab-shutter { width: 58px; height: 58px; }
    #labEstampillas:not(.lab-ancho) .lab-shutter i { width: 44px; height: 44px; }
  }

  /* computadora: la estampilla al centro, los mandos a los lados, todos a la vista */
  #labEstampillas.lab-ancho .lab-dock { display: none; }
  #labEstampillas.lab-ancho .lab-col { display: flex; flex-direction: column; gap: 18px; flex: none; overflow-y: auto; padding: 16px 16px 20px; scrollbar-width: thin; }
  #labEstampillas.lab-ancho .lab-izq { width: 236px; }
  #labEstampillas.lab-ancho .lab-der { width: 300px; }
  #labEstampillas.lab-ancho .lab-sec { display: flex; flex-direction: column; gap: 9px; }
  #labEstampillas.lab-ancho .lab-sec h3 { display: block; }
  #labEstampillas.lab-ancho .lab-sec-body { flex-wrap: wrap; }
  #labEstampillas.lab-ancho .lab-sec[data-sec="plantilla"] .lab-sec-body { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  #labEstampillas.lab-ancho .lab-thumb { width: 100%; height: auto; aspect-ratio: 4 / 5; }
  #labEstampillas.lab-ancho .lab-thumb:hover { border-color: rgba(0, 128, 72, .45); }
  #labEstampillas.lab-ancho .lab-chip:hover:not(.is-on) { filter: brightness(.95); }
  #labEstampillas.lab-ancho .lab-wear { flex-basis: 100%; }
  #labEstampillas.lab-ancho .lab-sec[data-sec="pliego"] .lab-chip { flex: 1; justify-content: center; padding: 0 6px; }
  #labEstampillas.lab-ancho .lab-campos { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
  #labEstampillas.lab-ancho .lab-campos label { display: flex; flex-direction: column; gap: 4px; font-size: 9.5px; letter-spacing: .12em; color: var(--si-suave, #62534B); }
  #labEstampillas.lab-ancho .lab-campos label.ancho { grid-column: 1 / -1; }
  #labEstampillas.lab-ancho .lab-campos :is(input, textarea) { width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1.5px solid var(--si-tecla, #DDD0BE); border-radius: 8px;
    background: var(--si-carta, #F9F3EA); color: var(--si-tinta, #2B1E18); font: 700 13px/1.3 var(--si-fuente, system-ui), sans-serif; letter-spacing: .02em; outline: 0; resize: none; -webkit-user-select: text; user-select: text; }
  #labEstampillas.lab-ancho .lab-campos :is(input, textarea):focus { border-color: var(--si-acento, #008048); }
  #labEstampillas.lab-ancho .lab-campos textarea { height: 62px; text-transform: uppercase; }
  #labEstampillas.lab-ancho .lab-bar { justify-content: center; gap: 14px; padding: 10px 16px 14px; }
  #labEstampillas.lab-ancho .lab-solo-ancho { display: grid; }
  #labEstampillas.lab-ancho .lab-bar .lab-hueco { flex: none; width: 18px; }
  #labEstampillas.lab-ancho canvas.lab-canvas { cursor: default; }
  #labEstampillas.lab-ancho [draggable="true"] { cursor: grab; }

  /* teléfono acostado: la estampilla a la izquierda, los mandos en la columna de la derecha */
  @media (orientation: landscape) and (max-height: 540px) {
    #labEstampillas { top: 0; }
    #labEstampillas:not(.lab-ancho) .lab-centro { display: grid; grid-template-columns: 1fr var(--deck-w, 244px); grid-template-rows: 46px 1fr auto; }
    #labEstampillas:not(.lab-ancho) .lab-stage { grid-column: 1; grid-row: 1 / span 3; }
    #labEstampillas:not(.lab-ancho) .lab-dock { grid-column: 2; grid-row: 2; overflow-y: auto; }
    #labEstampillas:not(.lab-ancho) .lab-bar { grid-column: 2; grid-row: 3; flex-wrap: wrap; justify-content: center; padding: 6px; }
    #labEstampillas:not(.lab-ancho) .lab-opciones { height: auto; min-height: 74px; }
    #labEstampillas:not(.lab-ancho) .lab-sec-body { flex-wrap: wrap; overflow: visible; }
    #labEstampillas:not(.lab-ancho) .lab-tabs { flex-wrap: wrap; }
    /* (modulos v137) la botonera común ocupa el pie de la columna: la estampilla, todo el alto */
    body.modo-pupitre #labEstampillas { bottom: 0; }
    body.modo-pupitre #labEstampillas:not(.lab-ancho) .lab-bar { margin-bottom: var(--mode-deck-h, 150px); }
  }
  `;
  // (los iconos de la piel, y dos propios: guardar en la colección y la colección)
  const PROPIOS = {
    guardar: '<rect x="3.5" y="3.5" width="12" height="15" rx="1" stroke-dasharray="2.2 1.8"/><path d="M18.5 13v8M14.5 17h8"/>',
    coleccion: '<rect x="7" y="3.5" width="13" height="13" rx="1"/><path d="M4 7v12.5a1 1 0 0 0 1 1h12.5"/>',
    deshacer: '<path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
    rehacer: '<path d="m15 14 4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>',
  };
  const icon = name => PROPIOS[name] ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PROPIOS[name]}</svg>`
    : (window.flipShell && flipShell.icon) ? flipShell.icon(name) : '';
  const chip = (group, val, label, extra = '') => `<button type="button" class="lab-chip" data-lab="${group}" data-val="${val}"${extra}>${label}</button>`;
  const sec = (key, title, body) => `<section class="lab-sec" data-sec="${key}" role="tabpanel" aria-label="${title}"><h3>${title}</h3><div class="lab-sec-body">${body}</div></section>`;
  // Las pestañas del teléfono (en la computadora, todas las secciones a la vista y TEXTOS además).
  const PESTANAS = [['plantilla', 'PLANTILLA'], ['color', 'COLOR'], ['papel', 'PAPEL'], ['forma', 'FORMA'], ['imagen', 'IMAGEN'], ['pliego', 'PLIEGO']];
  const LADO = { plantilla: 'izq', pliego: 'izq', color: 'der', papel: 'der', forma: 'der', imagen: 'der', textos: 'der' };
  function build() {
    if (state.built) return;
    state.built = true;
    const style = document.createElement('style'); style.id = 'labEstampillasStyle'; style.textContent = CSS; document.head.appendChild(style);
    const pal = (E() && E().paletas()) || {};
    const swatch = k => pal[k] ? `<i style="background:linear-gradient(90deg,${pal[k].c.map((c, i, a) => `${c} ${(i / a.length * 100).toFixed(1)}% ${((i + 1) / a.length * 100).toFixed(1)}%`).join(',')})"></i>` : '';
    root = document.createElement('div');
    root.id = 'labEstampillas';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Laboratorio de estampillas');
    root.innerHTML = `
      <aside class="lab-col lab-izq" aria-label="Plantillas y pliego"></aside>
      <div class="lab-centro">
        <div class="lab-stage"><canvas class="lab-canvas" id="labCanvas" aria-label="La estampilla"></canvas></div>
        <div class="lab-dock">
          <div class="lab-opciones">
            ${sec('plantilla', 'PLANTILLA', PLANTILLAS.map(([v, l]) => `<button type="button" class="lab-thumb" data-lab="plantilla" data-val="${v}" aria-label="${l}"><canvas width="112" height="140"></canvas></button>`).join(''))}
            ${sec('color', 'FRANJAS', PALETAS.map(([v, l]) => `<button type="button" class="lab-chip" data-lab="paleta" data-val="${v}">${swatch(v)}${l}</button>`).join(''))}
            ${sec('papel', 'PAPEL', `${chip('papel', 'CREMA', 'CREMA')}${chip('papel', 'NEGRO', 'NEGRO')}<i class="lab-sep"></i>${chip('matasellos', 'SI', 'MATASELLOS')}<label class="lab-wear"><b>DESGASTE</b><input type="range" id="labWear" min="0" max="100" step="1" aria-label="Desgaste"></label>`)}
            ${sec('forma', 'FORMA', `${chip('formato', 'VERTICAL', 'VERTICAL')}${chip('formato', 'CUADRADO', 'CUADRADA')}${chip('formato', 'HORIZONTAL', 'HORIZONTAL')}<i class="lab-sep"></i>${chip('borde', 'DIENTES', 'DENTADO')}${chip('borde', 'RECTO', 'RECTO')}`)}
            ${sec('imagen', 'IMAGEN', IMAGEN.map(([v, l]) => chip('imagen', v, l)).join(''))}
            ${sec('pliego', 'PLIEGO', PLIEGOS.map(([v, l]) => chip('pliego', v, l)).join(''))}
            ${sec('textos', 'TEXTOS', `<div class="lab-campos">${TEXTOS.map(([k, l, max]) => `<label class="${max ? '' : 'ancho'}">${l}${max ? `<input type="text" data-campo="${k}" maxlength="${max}" spellcheck="false" autocomplete="off">` : `<textarea data-campo="${k}" spellcheck="false" rows="3"></textarea>`}</label>`).join('')}</div>`)}
          </div>
          <div class="lab-tabs" role="tablist">${PESTANAS.map(([k, l]) => `<button type="button" class="lab-tab" role="tab" data-tab="${k}">${l}</button>`).join('')}</div>
        </div>
        <div class="lab-bar">
          <button type="button" class="lab-btn lab-solo-ancho" id="labUndo" aria-label="Deshacer">${icon('deshacer')}</button>
          <button type="button" class="lab-btn lab-solo-ancho" id="labRedo" aria-label="Rehacer">${icon('rehacer')}</button>
          <i class="lab-hueco lab-solo-ancho"></i>
          <button type="button" class="lab-btn" id="labSource" aria-label="La imagen: cámara, foto o video">${icon('cam')}</button>
          <button type="button" class="lab-btn" id="labFlip" aria-label="Girar la cámara">${icon('flip')}</button>
          <button type="button" class="lab-shutter" id="labShutter" aria-label="Tomar foto"><i></i></button>
          <button type="button" class="lab-btn" id="labMode" aria-label="Foto o video">${icon('video')}</button>
          <button type="button" class="lab-btn" id="labSave" aria-label="Guardar el diseño en la colección">${icon('guardar')}</button>
          <button type="button" class="lab-btn" id="labCole" aria-label="La colección">${icon('coleccion')}</button>
        </div>
      </div>
      <aside class="lab-col lab-der" aria-label="Colores, papel, forma, imagen y textos"></aside>
      <div class="lab-cole" id="labColeSheet" role="dialog" aria-label="Colección"><div class="lab-cole-head"><b>COLECCIÓN</b><button type="button" class="lab-btn" id="labColeClose" aria-label="Cerrar">${icon('close')}</button></div><div class="lab-cole-grid" id="labColeGrid"></div></div>`;
    document.body.appendChild(root);
    stage = root.querySelector('.lab-stage'); canvas = root.querySelector('#labCanvas'); ctx = canvas.getContext('2d');
    cole = root.querySelector('#labColeSheet');
    fileInput = document.createElement('input'); fileInput.type = 'file'; fileInput.accept = 'image/*,video/*'; fileInput.hidden = true; root.appendChild(fileInput);
    mediaVideo = document.createElement('video'); mediaVideo.muted = true; mediaVideo.loop = true; mediaVideo.playsInline = true; mediaVideo.setAttribute('playsinline', ''); mediaVideo.hidden = true; root.appendChild(mediaVideo);
    root.addEventListener('click', onClick);
    root.querySelector('#labWear').addEventListener('input', ev => setParam('desgaste', +ev.target.value, { gesture: true, all: state.design.pliego === 'HOJA' }));
    root.querySelectorAll('[data-campo]').forEach(el => {
      el.addEventListener('input', () => setParam(el.dataset.campo, el.tagName === 'TEXTAREA' ? el.value.toUpperCase() : el.value, { gesture: true }));
      el.addEventListener('blur', () => { hist.until = 0; });
    });
    root.querySelector('#labWear').addEventListener('change', () => { hist.until = 0; });
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', () => { state.drag = null; press = null; });
    // (computadora: soltar sobre una estampilla lo que se arrastra de las columnas)
    canvas.addEventListener('dragover', ev => { if (!state.dragVal) return; ev.preventDefault(); state.dropAt = hitStamp(ev); });
    canvas.addEventListener('dragleave', () => { state.dropAt = -1; });
    canvas.addEventListener('drop', ev => {
      ev.preventDefault();
      const i = hitStamp(ev), v = state.dragVal;
      state.dropAt = -1; state.dragVal = null;
      if (i >= 0 && v) { state.design.sel = i; applyChip(v.g, v.v, i); }
    });
    root.addEventListener('dragstart', ev => {
      const t = ev.target.closest && ev.target.closest('[data-lab]');
      if (!t || t.dataset.lab === 'pliego') return;
      state.dragVal = { g: t.dataset.lab, v: t.dataset.val };
      try { ev.dataTransfer.setData('text/plain', t.dataset.lab + ':' + t.dataset.val); ev.dataTransfer.effectAllowed = 'copy'; } catch (_) {}
    });
    root.addEventListener('dragend', () => { state.dragVal = null; state.dropAt = -1; });
    fileInput.addEventListener('change', onFile);
    document.addEventListener('keydown', onKey, true);
    mq = window.matchMedia('(min-width: 900px) and (min-height: 560px)');
    const onMq = () => place();
    if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
    place();
  }
  // Las secciones van a su sitio según la medida: abajo, una cada vez (teléfono), o en las columnas (computadora).
  function place() {
    const ancho = !!(mq && mq.matches);
    state.ancho = ancho;
    root.classList.toggle('lab-ancho', ancho);
    const opciones = root.querySelector('.lab-opciones');
    root.querySelectorAll('.lab-sec').forEach(s => {
      const to = ancho ? root.querySelector('.lab-' + LADO[s.dataset.sec]) : opciones;
      if (s.parentNode !== to) to.appendChild(s);
    });
    // en la computadora se arrastran las plantillas, los colores y lo demás hasta una estampilla
    root.querySelectorAll('.lab-sec:not([data-sec="pliego"]) [data-lab]').forEach(b => { b.draggable = ancho; });
    closeEditor();
    if (state.design) syncUi();
  }
  function applyChip(g, v, at) {
    if (g === 'pliego') return setPliego(v);
    if (g === 'imagen') {
      const p = at == null ? current() : state.design.stamps[at];
      if (v === 'NO') return setParam('foto', 'NO', { at });
      if (v === 'DISCO' && !round(p)) return;
      remember();
      setParam('foto', 'SI', { at, quiet: true });
      return setParam('ventana', v, { at, quiet: true });
    }
    if (g === 'matasellos') { const p = at == null ? current() : state.design.stamps[at]; return setParam('matasellos', p.matasellos === 'SI' ? 'NO' : 'SI', { at }); }
    setParam(g, v, { at });
  }
  function onClick(ev) {
    const tab = ev.target.closest('.lab-tab');   // (no [data-tab] a secas: el body lleva el suyo)
    if (tab) { state.sec = tab.dataset.tab; syncUi(); return; }
    const t = ev.target.closest('[data-lab]');
    if (t) return applyChip(t.dataset.lab, t.dataset.val);
    const b = ev.target.closest('button'), id = b && b.id;
    if (id === 'labSource') return cycleSource();
    if (id === 'labFlip') { if (typeof _toggleCamera === 'function') _toggleCamera(); return; }
    if (id === 'labMode') { if (state.rec) return; state.video = !state.video; syncUi(); return; }
    if (id === 'labShutter') return shoot();
    if (id === 'labSave') return saveDesign();
    if (id === 'labCole') return openCole(true);
    if (id === 'labColeClose') return openCole(false);
    if (id === 'labUndo') return undo();
    if (id === 'labRedo') return redo();
    const item = ev.target.closest('[data-cole]');
    if (item) return coleAction(item.dataset.cole, item.dataset.id, item);
  }
  let lcdShown = '';
  function syncUi() {
    if (!root || !state.design) return;
    const p = current(), d = state.design, where = whereOf(p);
    root.querySelectorAll('[data-lab]').forEach(b => {
      const g = b.dataset.lab, v = b.dataset.val;
      let on = false;
      if (g === 'pliego') on = d.pliego === v;
      else if (g === 'imagen') {
        on = v === 'NO' ? p.foto === 'NO' : p.foto === 'SI' && where === v;
        if (v === 'DISCO') b.setAttribute('aria-disabled', String(!round(p)));
      } else if (g === 'matasellos') on = p.matasellos === 'SI';
      else on = p[g] === v;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    root.querySelectorAll('.lab-tab').forEach(b => { const on = b.dataset.tab === state.sec; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    root.querySelectorAll('.lab-sec').forEach(s => s.classList.toggle('is-on', s.dataset.sec === state.sec));
    const wear = root.querySelector('#labWear');
    if (document.activeElement !== wear) wear.value = p.desgaste;
    root.querySelectorAll('[data-campo]').forEach(el => { if (document.activeElement !== el && el.value !== p[el.dataset.campo]) el.value = p[el.dataset.campo]; });
    const sh = root.querySelector('#labShutter');
    sh.classList.toggle('is-video', state.video); sh.classList.toggle('is-rec', !!state.rec);
    sh.setAttribute('aria-label', state.rec ? 'Detener la grabación' : state.video ? 'Grabar video' : 'Tomar foto');
    root.querySelector('#labMode').classList.toggle('is-on', state.video);
    root.querySelector('#labSource').innerHTML = icon(state.fuente === 'cam' ? 'cam' : state.fuente === 'foto' ? 'image' : 'video');
    root.querySelector('#labUndo').disabled = !hist.past.length;
    root.querySelector('#labRedo').disabled = !hist.future.length;
    // la pantallita de arriba dice dónde se está
    const lcd = 'ESTAMPILLAS|' + (d.pliego === '1' ? p.nombre.toUpperCase() : d.pliego === 'HOJA' ? 'HOJA DE 6' : 'PLIEGO DE ' + d.pliego);
    const look = document.getElementById('lcdLook'), fps = document.getElementById('lcdFps');
    if (look && (lcd !== lcdShown || look.textContent !== 'ESTAMPILLAS')) { lcdShown = lcd; look.textContent = 'ESTAMPILLAS'; if (fps) fps.textContent = lcd.split('|')[1].slice(0, 22); }
    thumbs();
  }
  // Las miniaturas de las plantillas, con los colores y el papel de la estampilla elegida (sin imagen).
  function thumbs() {
    const p = current(), key = [p.paleta, p.papel, (p.colores || []).join(',')].join(':');
    if (key === state.thumbs) return;
    state.thumbs = key;
    const e = E(), list = [...root.querySelectorAll('.lab-thumb')];
    let i = 0;
    const next = () => {
      if (state.thumbs !== key || i >= list.length) return;
      const b = list[i++], c = b.querySelector('canvas');
      const g = c.getContext('2d');
      const q = e.clamp(Object.assign({}, p, { plantilla: b.dataset.val, foto: 'NO', matasellos: 'NO', formato: 'VERTICAL' }));
      // (sin caché: las miniaturas no echan de la suya a las estampillas de la vista)
      const item = e.build(112, 140, q, { x: 17, y: 5, w: 78, h: 130 });
      g.fillStyle = MESA; g.fillRect(0, 0, 112, 140);
      FlipSello.compose(g, item, 112, 140);
      item.over.width = item.patina.width = 0;
      setTimeout(next, 0);
    };
    next();
  }

  // ── La estampilla con el dedo o el ratón ─────────────────────────────────────────────────────
  // Un toque elige una del pliego; en la elegida, sobre un texto, lo escribe ahí mismo; en la mesa,
  // esconde o saca los mandos (teléfono). Arrastrar una estampilla sobre otra las cambia de sitio.
  let lastLayout = null, press = null;
  function toCanvas(ev) { const r = canvas.getBoundingClientRect(); return { x: (ev.clientX - r.left) * canvas.width / r.width, y: (ev.clientY - r.top) * canvas.height / r.height, r }; }
  function hitStamp(ev) {
    if (!lastLayout) return -1;
    const { x, y } = toCanvas(ev);
    return lastLayout.rects.findIndex(R => x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h);
  }
  function onDown(ev) {
    if (ev.button > 0) return;
    press = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, i: hitStamp(ev) };
  }
  function onMove(ev) {
    if (state.ancho && !press) {
      // (computadora: la mano sobre un texto de la elegida dice que se puede escribir ahí)
      const i = hitStamp(ev);
      canvas.style.cursor = i >= 0 && i === state.design.sel && textAt(ev) ? 'text' : i >= 0 ? 'pointer' : 'default';
    }
    if (!press || press.id !== ev.pointerId) return;
    const far = Math.hypot(ev.clientX - press.x0, ev.clientY - press.y0) > 10;
    if (!state.drag && far && press.i >= 0 && count(state.design) > 1) {
      state.drag = { i: press.i, x: 0, y: 0 };
      try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
    }
    if (state.drag) {
      const { x, y } = toCanvas(ev);
      state.drag.x = x; state.drag.y = y;
      const j = hitStamp(ev);
      state.dropAt = j !== state.drag.i ? j : -1;
      if (state.ancho) canvas.style.cursor = 'grabbing';
    }
  }
  function textAt(ev) {
    const d = state.design, i = d.sel, R = lastLayout && lastLayout.rects[i];
    if (!R) return null;
    const { x, y } = toCanvas(ev), boxes = E().hitBoxes(d.pliego === 'HOJA' ? Object.assign({}, d.stamps[i], { formato: d.stamps[0].formato }) : d.stamps[i], R);
    for (const [k, b] of Object.entries(boxes)) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return [k, b];
    return null;
  }
  function onUp(ev) {
    if (!press || press.id !== ev.pointerId) return;
    const was = press; press = null;
    if (state.drag) {
      const from = state.drag.i, to = hitStamp(ev);
      state.drag = null; state.dropAt = -1;
      if (to >= 0 && to !== from) swap(from, to);
      return;
    }
    const d = state.design, i = was.i;
    if (i < 0) { closeEditor(); root.classList.toggle('lab-limpio'); return; }
    if (i !== d.sel) { d.sel = i; closeEditor(); persist(); syncUi(); return; }
    const hit = textAt(ev);
    if (hit) openEditor(hit[0], hit[1]);
  }
  function openEditor(field, b) {
    closeEditor();
    const multi = field === 'arriba' || field === 'renglones' || field === 'lema';
    const el = document.createElement(multi ? 'textarea' : 'input');
    el.className = 'lab-editor';
    if (!multi) { el.type = 'text'; el.maxLength = field === 'nombre' ? 18 : field === 'numero' ? 10 : 6; }
    el.value = current()[field];
    el.spellcheck = false; el.setAttribute('autocomplete', 'off');
    el.setAttribute('aria-label', (TEXTOS.find(t => t[0] === field) || [, field])[1]);
    el.dataset.campo = field;
    const r = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect(), k = r.width / canvas.width;
    if (state.ancho) {
      // computadora: encima del texto mismo, de su tamaño
      const left = r.left - sr.left + b.x * k, top = r.top - sr.top + b.y * k;
      Object.assign(el.style, { left: Math.max(4, left) + 'px', top: Math.max(4, top) + 'px', width: Math.max(160, b.w * k) + 'px',
        height: (multi ? Math.max(70, b.h * k) : Math.max(36, b.h * k)) + 'px', fontSize: Math.max(14, Math.min(40, multi ? 15 : b.h * k * 0.6)) + 'px' });
    } else {
      // teléfono: una franja arriba de la estampilla (el teclado tapa la mitad de abajo); la estampilla sigue a la vista
      Object.assign(el.style, { left: '10px', right: '10px', top: '10px', width: 'auto', height: multi ? '86px' : '46px', fontSize: multi ? '15px' : '20px' });
      root.classList.add('lab-escribiendo');
    }
    stage.appendChild(el);
    state.editing = { field, el };
    el.addEventListener('input', () => setParam(field, multi ? el.value.toUpperCase() : el.value, { gesture: true }));
    el.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && !multi) { ev.preventDefault(); closeEditor(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); closeEditor(); }
      else if (ev.key === 'Tab') { ev.preventDefault(); nextField(field, ev.shiftKey ? -1 : 1); }
    });
    el.addEventListener('blur', () => setTimeout(() => { if (state.editing && state.editing.el === el) closeEditor(); }, 0));
    el.focus();
    if (el.select) el.select();
  }
  // (Tab pasa al texto siguiente de la misma estampilla)
  function nextField(field, dir) {
    if (!lastLayout) return;
    const order = TEXTOS.map(t => t[0]), k = order[(order.indexOf(field) + dir + order.length) % order.length];
    const d = state.design, R = lastLayout.rects[d.sel], boxes = E().hitBoxes(d.stamps[d.sel], R);
    if (boxes[k]) openEditor(k, boxes[k]);
  }
  function closeEditor() {
    hist.until = 0;   // (lo escrito hasta aquí es un cambio; lo que siga, otro)
    if (root) root.classList.remove('lab-escribiendo');
    if (state.editing) { const el = state.editing.el; state.editing = null; if (el.parentNode) el.remove(); }
  }
  // Teclado (computadora, y el de un teléfono con teclado): deshacer, rehacer, pasar de estampilla, escribir.
  function onKey(ev) {
    // (con el lanzador o el visor de tomas abiertos encima, el teclado es de ellos)
    if (!state.active || document.querySelector('#shellLauncher.is-open, #shellViewer.is-open')) return;
    const k = ev.key, mod = ev.metaKey || ev.ctrlKey, inField = /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || '') || (ev.target && ev.target.isContentEditable);
    if (mod && !ev.altKey && (k === 'z' || k === 'Z' || k === 'y' || k === 'Y')) {
      if (inField && ev.target.type !== 'range') return;   // (en un campo, el deshacer del texto)
      ev.preventDefault(); ev.stopPropagation();
      if (k === 'y' || k === 'Y' || ev.shiftKey) redo(); else undo();
      return;
    }
    if (inField || mod || ev.altKey) return;
    const d = state.design, n = count(d);
    if (k === 'Escape') { if (state.coleOpen) openCole(false); else root.classList.remove('lab-limpio'); ev.preventDefault(); ev.stopPropagation(); return; }
    if ((k === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowDown' || k === 'ArrowUp') && n > 1) {
      d.sel = (d.sel + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : n - 1)) % n;
      persist(); syncUi(); ev.preventDefault(); ev.stopPropagation(); return;
    }
    if (k === 'Enter' && lastLayout && !(ev.target && ev.target.closest && ev.target.closest('button'))) {
      const R = lastLayout.rects[d.sel], boxes = E().hitBoxes(d.stamps[d.sel], R);
      openEditor('nombre', boxes.nombre); ev.preventDefault(); ev.stopPropagation();
    }
  }

  // ── La imagen: cámara, foto o video ─────────────────────────────────────────────────────────
  function cycleSource() {
    if (state.fuente === 'cam') { fileInput.value = ''; fileInput.click(); return; }
    state.fuente = 'cam';
    if (state.media && state.media.close) state.media.close();
    state.media = null;
    if (mediaVideo.src) { mediaVideo.pause(); URL.revokeObjectURL(mediaVideo.src); mediaVideo.removeAttribute('src'); mediaVideo.load(); }
    syncUi();
  }
  async function useFile(file) {
    if (!file) return;
    if (file.type.startsWith('image/')) {
      try { state.media = window.createImageBitmap ? await createImageBitmap(file) : await new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ko; im.src = URL.createObjectURL(file); }); state.fuente = 'foto'; }
      catch (_) { if (typeof flipToast === 'function') flipToast('No se pudo abrir la imagen.'); }
    } else if (file.type.startsWith('video/')) {
      mediaVideo.src = URL.createObjectURL(file);
      try { await mediaVideo.play(); state.fuente = 'video'; } catch (_) { if (typeof flipToast === 'function') flipToast('No se pudo reproducir este video.'); }
    }
    syncUi();
  }
  function onFile() { useFile(fileInput.files && fileInput.files[0]); }

  // ── Cada cuadro (lo pide el bucle de la cámara mientras el laboratorio está abierto) ──────────────
  function size() {
    if (state.rec) return;   // (grabando, la tela no cambia de medida)
    const r = stage.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    let w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    const k = Math.min(1, 1600 / Math.max(w, h)); w = Math.max(64, Math.round(w * k)); h = Math.max(64, Math.round(h * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const cw = r.width + 'px', ch = r.height + 'px';
    if (canvas.style.width !== cw || canvas.style.height !== ch) { canvas.style.width = cw; canvas.style.height = ch; }
  }
  const stats = { frames: 0, ms: 0, msAvg: 0 };
  function frame(t) {
    if (!state.active || !canvas) return false;
    const period = 1000 / 30, elapsed = t - state.lastT;
    if (elapsed < period - 4) return false;
    // Conserva la cadencia de 30 Hz aunque un cuadro llegue entre dos refrescos del aparato.
    state.lastT = elapsed < period * 2 ? state.lastT + period : t;
    const t0 = performance.now();
    size();
    const s = source();
    lastLayout = paint(ctx, canvas.width, canvas.height, state.design, s.src, { live: true, mirror: s.mirror, still: state.fuente === 'foto', marca: !state.rec, drag: state.rec ? null : state.drag, dropAt: state.rec ? -1 : state.dropAt });
    const ms = performance.now() - t0;
    stats.frames++; stats.ms = ms; stats.msAvg = stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms;
    return true;
  }
  // Sin cámara (o con foto o video), el laboratorio lleva su propio paso.
  function tick(t) { if (!state.active) return; if (state.fuente !== 'cam' || typeof cameraRunning === 'undefined' || !cameraRunning) frame(t); requestAnimationFrame(tick); }

  // ── Disparar ────────────────────────────────────────────────────────────────────────────────
  async function shoot() {
    if (state.video) return record();
    if (typeof saveBlob !== 'function') return;
    const W0 = canvas.width, H0 = canvas.height, k = 2400 / Math.max(W0, H0), W = Math.round(W0 * k), H = Math.round(H0 * k);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), d = clampDesign(state.design), s = source();
    const L = layout(d, W, H), pose = window.flipPapel && flipPapel.luz();
    // Se congela el cuadro al disparar: la fuente, el diseño y la luz pueden cambiar mientras se hornea.
    let image = s.src, frozen = null;
    if (image && window.flipPapel && flipPapel.activo('LAB')) {
      frozen = FlipSello.sheet(image.videoWidth || image.width, image.videoHeight || image.height);
      frozen.getContext('2d').drawImage(image, 0, 0);
      image = frozen;
    }
    const options = { mirror: s.mirror, still: true, incremental: true, pose };
    let result = physical(g, W, H, d, L, image, options);
    while (result === 'espera') {
      await new Promise(requestAnimationFrame);
      result = physical(g, W, H, d, L, image, options);
    }
    if (result !== true) paint(g, W, H, d, image, { ...options, skipMaterial: true });
    if (frozen) frozen.width = frozen.height = 0;
    let blob = null;
    try { blob = typeof _canvasToJpeg === 'function' ? await _canvasToJpeg(c, 0.94) : await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.94)); } catch (_) {}
    c.width = c.height = 0;
    if (blob) await saveBlob(blob, typeof _flipName === 'function' ? _flipName('estampilla', 'jpg') : 'estampilla.jpg');
  }
  let recChunks = [], recJob = null, recTimer = 0;
  async function record() {
    if (state.rec && state.rec.state !== 'inactive') { _stopRecorderSafely(state.rec); return; }
    if (typeof _flipRecBusy !== 'function' || _flipRecBusy()) return;
    recChunks = [];
    closeEditor();
    try {
      recJob = await _createFlipRecordingJob(canvas, 30, 6000000);
      state.rec = recJob.recorder;
    } catch (e) { if (recJob) { recJob.cleanup(); recJob = null; } if (typeof flipToast === 'function') flipToast('No se pudo grabar: ' + (e && e.message || e)); return; }
    const job = recJob;
    const release = _bindRecorderFinalize(state.rec, {
      addChunk: chunk => recChunks.push(chunk),
      onFinalize: async () => {
        release();
        job.cleanup();
        if (recJob === job) recJob = null;
        state.rec = null; clearInterval(recTimer); syncUi();
        if (!recChunks.length) { if (typeof flipToast === 'function') flipToast('No se pudo guardar el video.'); return; }
        const mime = _resolveRecordedMime(job.mime, recChunks);
        await saveBlob((typeof _flipTomaLista === 'function' ? _flipTomaLista : b => b)(new Blob(recChunks, { type: mime }), job), _flipName('estampilla', _videoExtFromMime(mime)));
      },
    });
    state.rec.start(250);
    let secs = 0;
    recTimer = setInterval(() => { if (++secs >= 120) _stopRecorderSafely(state.rec); }, 1000);
    syncUi();
  }

  // ── La colección (en el aparato; nada se borra solo) ─────────────────────────────────────────
  function coleList() { const v = read(COLE, []); return Array.isArray(v) ? v : []; }
  function saveDesign() {
    const list = coleList(), d = JSON.parse(JSON.stringify(state.design));
    list.unshift({ id: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), nombre: d.stamps[0].nombre, design: d });
    write(COLE, list);
    if (typeof flipToast === 'function') flipToast('Guardada en la colección');
    if (state.coleOpen) renderCole();
  }
  function openCole(open) {
    state.coleOpen = open;
    cole.classList.toggle('is-open', open);
    if (open) renderCole();
    else if (window.flipPapel) flipPapel.cerrarColeccion();
  }
  function renderCole() {
    const grid = root.querySelector('#labColeGrid'), list = coleList();
    if (window.flipPapel) flipPapel.cerrarColeccion();
    grid.innerHTML = list.length ? list.map(it => `<div class="lab-item" data-id="${it.id}"><canvas width="240" height="300" data-cole="abrir" data-id="${it.id}" role="button" aria-label="Abrir ${String(it.nombre || '').replace(/[<>"&]/g, '')}"></canvas>
      <div>${['camara:CÁMARA', 'estudio:ESTUDIO', 'borrar:BORRAR'].map(x => { const [a, l] = x.split(':'); return `<button type="button" class="lab-chip" data-cole="${a}" data-id="${it.id}">${l}</button>`; }).join('')}</div></div>`).join('')
      : '<div class="lab-vacia">VACÍA</div>';
    // Las vistas planas aparecen mientras se hornea la colección. Se repinta lo visible al mover la luz.
    const entries = [...grid.querySelectorAll('canvas')].map((c, i) => ({
      c, d: clampDesign(list[i].design), g: c.getContext('2d'), W: c.width, H: c.height,
    }));
    if (!entries.length) return;
    const current = () => state.coleOpen && entries[0].c.isConnected;
    const visible = c => {
      const r = c.getBoundingClientRect();
      return r.bottom >= 0 && r.top < innerHeight && r.right >= 0 && r.left < innerWidth;
    };
    let index = 0;
    const plano = () => {
      if (!current() || index >= entries.length) return;
      const { c, d, g, W, H } = entries[index++];
      if (!c.dataset.papel) paint(g, W, H, d, null, { skipMaterial: true });
      requestAnimationFrame(plano);
    };
    let light = '', queue = [], target = null;
    const fisico = () => {
      if (!current()) return;
      if (!window.flipPapel) return;
      const { modo, dir, ojo, lamp } = flipPapel.luz();
      const nextLight = [flipPapel.material(), modo, dir, ojo, lamp].join(':');
      if (nextLight !== light || (!target && !queue.length)) {
        light = nextLight;
        queue = entries.filter(({ c, light: used }) => used !== light && visible(c));
      }
      if (target || queue.length) {
        target = target || queue.shift();
        const { c, d, g, W, H } = target;
        const rendered = physical(g, W, H, d, layout(d, W, H), null, { live: true, thumb: true });
        if (rendered !== 'espera') {
          if (rendered !== true) paint(g, W, H, d, null, { skipMaterial: true });
          c.dataset.papel = rendered === true ? 'fisico' : 'plano';
          target.light = light;
          target = null;
        }
      }
      requestAnimationFrame(fisico);
    };
    plano();
    requestAnimationFrame(fisico);
  }
  function coleAction(act, id, el) {
    const list = coleList(), it = list.find(x => x.id === id);
    if (!it) return;
    if (act === 'abrir') { remember(); state.design = clampDesign(it.design); persist(); openCole(false); syncUi(); return; }
    if (act === 'camara') {
      // a la cámara: PRINT · TUYA con este diseño
      write(CAMARA, it.design); camCache = null;
      if (typeof _setCamFamily === 'function' && typeof _applyCamState === 'function') {
        _setCamFamily('PRENSA'); camVariant = 'MIA'; _applyCamState(); if (typeof saveSettings === 'function') saveSettings();
      }
      if (window.flipShell && flipShell.goModule) flipShell.goModule('cam');
      return;
    }
    if (act === 'estudio') {
      // a ESTUDIO: una capa ETIQUETA con la primera estampilla del diseño, la imagen impresa en sus tintas
      const p = Object.assign({}, it.design.stamps[0], { impresion: 'TINTAS', foto: 'SI' });
      if (typeof editSteps !== 'undefined' && typeof EDIT_MAX_LAYERS !== 'undefined' && editSteps.length < EDIT_MAX_LAYERS) {
        editSteps.push({ engine: 'etiqueta', on: true, params: E().clamp(p) });
        if (typeof window._editRefresh === 'function') window._editRefresh(); else if (typeof saveSettings === 'function') saveSettings();
        if (window.flipShell && flipShell.goModule) flipShell.goModule('edit'); else if (typeof switchTab === 'function') switchTab('edit');
      } else if (typeof flipToast === 'function') flipToast('ESTUDIO ya tiene todas sus capas');
      return;
    }
    if (act === 'borrar') {
      // (dos toques: el primero pregunta)
      if (el.dataset.seguro !== '1') { el.dataset.seguro = '1'; el.textContent = '¿BORRAR?'; setTimeout(() => { if (el.isConnected) { el.dataset.seguro = ''; el.textContent = 'BORRAR'; } }, 2500); return; }
      write(COLE, list.filter(x => x.id !== id));
      renderCole();
    }
  }

  // ── La variante TUYA de PRINT: el diseño mandado a la cámara (o el del laboratorio) ──────────────
  function cameraDesign() { const d = read(CAMARA, null); return clampDesign(d || state.design || read(STORE, null)); }
  let camCache = null;
  function renderCamera(src, srcW, srcH, g, W, H, live, mirror) {
    if (!E()) return false;
    if (!camCache || performance.now() - camCache.at > 1500) camCache = { d: cameraDesign(), at: performance.now() };
    paint(g, W, H, camCache.d, src, { live, mirror });
    return true;
  }

  // ── Entrar y salir ──────────────────────────────────────────────────────────────────────────
  // Las tres de PRINT son las de fábrica: DISEÑAR (en su panel) abre el laboratorio con la puesta, con
  // sus franjas, su nombre, su desgaste y su matasellos; desde TUYA, con el diseño que va en la cámara.
  const FABRICA = { ENGR: ['DIAGONAL', 'CREMA'], INK: ['CURVA', 'NEGRO'], ISSUE: ['SOL', 'CREMA'] };
  function fromFactory(variant) {
    const f = FABRICA[variant] || FABRICA.ENGR, t = (window.flipEstampilla && flipEstampilla.textos(variant)) || {};
    const juego = window.flipEstampilla && flipEstampilla.juegos().includes(typeof stampPaletteMode === 'string' ? stampPaletteMode : '') ? stampPaletteMode : 'ARCOIRIS';
    const nombre = typeof stampNameText === 'string' && stampNameText.trim() ? stampNameText.trim() : t.nombre;
    return { pliego: '1', sel: 0, stamps: [stampOf(0, Object.assign({}, t, {
      plantilla: f[0], papel: f[1], paleta: juego, nombre, formato: 'VERTICAL',
      desgaste: typeof stampWearVal === 'number' ? stampWearVal : 50, matasellos: typeof stampPostmarkMode === 'string' && stampPostmarkMode === 'OFF' ? 'NO' : 'SI',
    }))] };
  }
  let seeded = null;
  function enter() {
    if (typeof _flipAssetsPending === 'function' && _flipAssetsPending(_flipModuleAssets.estampillas)) {
      _flipEnsure(_flipModuleAssets.estampillas).then(() => {
        if (flipShell.module() === 'estampillas') enter();
      }, _flipLoadError);
      return;
    }
    if (!E()) return;
    build();
    if (seeded) { if (state.design) remember(); state.design = clampDesign(seeded); seeded = null; }
    else state.design = clampDesign(read(STORE, null));
    persist();
    state.active = true;
    root.classList.remove('lab-limpio');
    document.body.classList.add('lab-estampillas');
    if (typeof stream !== 'undefined' && !stream && typeof startCamera === 'function' && typeof facingMode !== 'undefined') startCamera(facingMode).catch(() => {});
    state.thumbs = '';
    place();
    requestAnimationFrame(tick);
    // (la pantallita se reescribe después de que la carcasa ponga la de la cámara)
    requestAnimationFrame(() => { lcdShown = ''; syncUi(); });
  }
  function exit() {
    closeEditor(); openCole(false);
    if (state.rec && state.rec.state !== 'inactive') _stopRecorderSafely(state.rec);
    state.active = false; state.drag = null; press = null;
    document.body.classList.remove('lab-estampillas');
    write(STORE, state.design);
    if (window.flipEtiqueta) flipEtiqueta.release();
    if (sheets) sheets.release();
    if (mini) { mini.width = mini.height = 0; mini = null; }
  }
  // (estudio-uno) ESTAMPILLAS ya no es un modo: su diseñador vive en ESTUDIO (estudio2/). Este archivo llega a
  // demanda con PRINT y sirve para dos cosas: pintar TUYA en la cámara (renderCamera, con flip.estampillas.camara)
  // y armar el diseño que DISEÑAR manda a ESTUDIO (semilla). La sección de antes ya no se registra.
  // El diseño con el que DISEÑAR abre ESTUDIO: el de fábrica de CREMA/NEGRA/SOL con los ajustes de PRINT, o el de TUYA.
  function semilla(variant) {
    const v = typeof variant === 'string' ? variant : 'ENGR';
    return JSON.parse(JSON.stringify(v === 'MIA' ? cameraDesign() : clampDesign(fromFactory(v))));
  }

  const api = {
    get active() { return state.active; }, frame, enter, exit, renderCamera, semilla, undo, redo,
    // (un diseño cualquiera, acotado a lo que se sabe pintar: para las hojas y las pruebas)
    paint: (g, W, H, d, src, o) => paint(g, W, H, clampDesign(d), src, o), layout: (d, W, H) => layout(clampDesign(d), W, H),
    // (solo pruebas)
    state: () => ({ active: state.active, ancho: state.ancho, sec: state.sec, fuente: state.fuente, video: state.video, recording: !!state.rec, limpio: !!(root && root.classList.contains('lab-limpio')),
      design: state.design && JSON.parse(JSON.stringify(state.design)), coleccion: coleList().length, deshacer: hist.past.length, rehacer: hist.future.length, ...stats }),
    set: design => { remember(); state.design = clampDesign(design); persist(); syncUi(); },
    // (modulos v137) AJUSTES de la botonera común: enseña u oculta las opciones de la estampilla (en el teléfono).
    ajustes: () => { if (root && !state.ancho) { closeEditor(); root.classList.toggle('lab-limpio'); place(); } },
    ajustesAbiertos: () => !!(root && !root.classList.contains('lab-limpio')),
    useFile,
    rects: () => lastLayout && lastLayout.rects.map(R => { const r = canvas.getBoundingClientRect(), k = r.width / canvas.width; return { x: r.left + R.x * k, y: r.top + R.y * k, w: R.w * k, h: R.h * k }; }),
    textBox: field => {
      if (!lastLayout) return null;
      const d = state.design, R = lastLayout.rects[d.sel], b = E().hitBoxes(d.stamps[d.sel], R)[field], r = canvas.getBoundingClientRect(), k = r.width / canvas.width;
      return b && { x: r.left + b.x * k, y: r.top + b.y * k, w: b.w * k, h: b.h * k };
    },
  };
  window.flipLab = api;
  return api;
})();
