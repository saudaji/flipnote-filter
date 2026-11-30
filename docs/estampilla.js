'use strict';
// ESTAMPILLAS de PRINT (sellos/etiqueta, v136). Las tres variantes del sello de la cámara (ids ENGR, INK e
// ISSUE, que siguen siendo esos por los ajustes guardados) son estampillas del género de las etiquetas de
// cinta de video: rótulo grande, número grande, valor y año, renglones chicos, franjas de color, papel
// crema o tinta negra plena, dentado, desgaste y matasellos. La imagen de la cámara va DENTRO, impresa
// como lo demás: en pocas tintas planas del mismo juego de colores, con su trama de imprenta y el mismo
// desgaste encima.
//   CREMA (ENGR)  papel crema, la imagen en un recuadro y las franjas en diagonal cruzándolo
//   NEGRA (INK)   tinta negra plena, la imagen de fondo (en tintas claras sobre el negro) y las franjas
//                 en curva
//   SOL   (ISSUE) papel crema y un sol de franjas con la imagen dentro, en los colores del sol
// Cada una en vertical o en horizontal, según el formato de la cámara.
// Lo quieto (papel, letra, franjas, dentado, desgaste, matasellos) se arma una vez por tamaño y ajustes
// con FlipSello (stamp.js) y las piezas de etiqueta.js; en cada cuadro solo se imprime la imagen en su
// ventana (WebGL 1; sin él, el procesador a menos resolución) y se componen dos capas.
const flipEstampilla = (function () {
  if (typeof FlipSello === 'undefined' || typeof document === 'undefined') return null;
  const rgb = FlipSello.rgb, mix = FlipSello.mix;
  const kit = () => (window.flipEtiqueta && flipEtiqueta.kit) || null;
  const DISENO = { ENGR: 'CREMA', INK: 'NEGRA', ISSUE: 'SOL' };
  // Textos de fábrica (sin marcas): el nombre se cambia desde el panel; lo demás es de cada estampilla.
  const TEXTOS = {
    ENGR: { nombre: 'Flipcolor', numero: 'T-120', arriba: 'CINTA DE VIDEO\nGRADO SUPERIOR\nBAJO RUIDO\nCOLOR BRILLANTE', renglones: 'ALTA FIDELIDAD\nSONIDO ESTÉREO\n2-4-6 HORAS', lema: 'MÁS COLOR\nPARA TUS\nRECUERDOS' },
    INK: { nombre: 'Nocturna', numero: 'E-180', arriba: 'CINTA DE VIDEO\nTINTA PLENA\nALTO CONTRASTE', renglones: 'GRABA DE NOCHE\nSONIDO ESTÉREO\n3-6 HORAS', lema: 'PARA VER\nLO QUE NO\nSE VE' },
    ISSUE: { nombre: 'Solaria', numero: 'V-240', arriba: 'CINTA DE VIDEO\nEDICIÓN DEL SOL\nCOLOR CÁLIDO', renglones: 'LUZ DE TARDE\nALTA FIDELIDAD\n2-4-6 HORAS', lema: 'CADA TARDE\nUN RECUERDO' },
  };
  // Los juegos de franjas son los de la ETIQUETA; los de antes del sello se traducen.
  const ALIAS = { POSTAL: 'ARCOIRIS', COBALT: 'MAR', SEPIA: 'OTONO', OXIDE: 'ATARDECER', NOIR: 'NEON' };
  const JUEGOS = ['ARCOIRIS', 'ATARDECER', 'MAR', 'NEON', 'OTONO'];
  const lum = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  // (solo pruebas) cómo se imprime la imagen: 'plana' (tintas planas con trama en los pasos) o 'puntos'
  let modo = 'plana';

  function settings(variant) {
    const k = kit();
    const juego = JUEGOS.includes(stampPaletteMode) ? stampPaletteMode : ALIAS[stampPaletteMode] || 'ARCOIRIS';
    const cols = k ? k.PALETAS[juego].c.map(k.hexRgb) : [[44, 92, 166], [46, 142, 74], [238, 187, 46], [228, 94, 38], [196, 30, 64]];
    const t = TEXTOS[variant] || TEXTOS.ENGR;
    const nombre = typeof stampNameText === 'string' && stampNameText.trim() ? stampNameText.trim().slice(0, 14) : t.nombre;
    return {
      variant, diseno: DISENO[variant] || 'CREMA', juego, cols, textos: Object.assign({}, t, { nombre }),
      wear: (typeof stampWearVal === 'number' ? stampWearVal : 50) / 100,
      age: 0.3 + 0.7 * (typeof stampPaperVal === 'number' ? stampPaperVal : 28) / 100,
      post: typeof stampPostmarkMode !== 'string' || stampPostmarkMode === 'ON',
      trama: (typeof stampEngraveVal === 'number' ? stampEngraveVal : 62) / 100,
      tinta: (typeof stampInkVal === 'number' ? stampInkVal : 58) / 100,
    };
  }
  // Las tintas de la imagen, de la más clara a la más oscura: n pasos tomados del juego de franjas.
  function inks(p, n) {
    const k = kit(), PAPER = k ? k.PAPER : [236, 224, 199], INK = k ? k.INK : [30, 27, 25], FIELD = k ? k.FIELD : [24, 22, 21];
    const sorted = p.cols.slice().sort((a, b) => lum(b) - lum(a));
    const pick = (list, m) => m <= 0 ? [] : Array.from({ length: m }, (_, i) => list[Math.round(i * (list.length - 1) / Math.max(1, m - 1))]);
    // el sol, en sus colores cálidos (de amarillo a rojo) y la sombra en el más oscuro, apagado
    if (p.diseno === 'SOL') {
      const warm = sorted.filter(c => c[0] > c[2] + 30);
      const base = warm.length >= 2 ? warm : sorted;
      return [...pick(base, Math.max(2, n - 1)), mix(base[base.length - 1], INK, 0.55)];
    }
    // en la tinta negra la imagen se imprime con tintas claras sobre el negro: lo oscuro se queda negro
    if (p.diseno === 'NEGRA') return [mix(sorted[0], PAPER, 0.35), ...pick(sorted, n - 2).slice(1).reverse().reverse(), FIELD];
    return [PAPER, ...pick(sorted, n - 2), INK];
  }

  // ── Lo quieto: papel, letra, franjas, ventana, dentado, desgaste, matasellos ─────────────────
  const objects = FlipSello.cache(2);
  let lastObject = null;
  // El papel del sello en el cuadro (con marco: la mesa alrededor, como el de siempre).
  function sheetRect(W, H, frameOn) {
    if (typeof _stampPaperRect === 'function') return _stampPaperRect(W, H, frameOn);
    const m = frameOn ? 3.4 * Math.min(W, H) / 100 : 0;
    return { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
  }
  function object(p, W, H, frameOn, seed, live) {
    const today = new Date(), year = today.getFullYear();
    const base = [p.variant, W, H, frameOn ? 1 : 0, seed, p.juego, p.post ? 1 : 0, year].join(':');
    const key = base + ':' + [p.wear, p.age, p.textos.nombre].join(':');
    const last = lastObject;
    if (live && last && last.base === base && last.key !== key && !objects.has(key) && objects.has(last.key) && performance.now() - last.at < 200) return last.item;
    return objects.get(key, () => {
      const item = build(p, W, H, frameOn, seed, year);
      lastObject = { base, key, item, at: performance.now() };
      return item;
    });
  }
  function build(p, W, H, frameOn, seed, year) {
    const R = sheetRect(W, H, frameOn), u = Math.min(R.w, R.h) / 100;
    let win = null;
    const o = { seed, u, wear: p.wear, age: p.age, perf: frameOn, mesa: frameOn ? 'solid' : 'none', paper: (kit() || {}).PAPER || [236, 224, 199], edge: frameOn };
    if (frameOn) o.print = ctx => { win = compose(ctx, p, R, u, year); };
    else win = { path: (() => { const q = new Path2D(); q.rect(0, 0, W, H); return q; })(), box: { x: 0, y: 0, w: W, h: H } };
    if (frameOn && p.post) o.postmark = postmarkOf(p, R, u);
    const item = FlipSello.build(W, H, R, o);
    item.win = win; item.R = R;
    return item;
  }
  function postmarkOf(p, R, u) {
    return p.diseno === 'SOL'
      ? { kind: 'ondas', x: R.x + R.w * (R.w < R.h ? 0.66 : 0.5), y: R.y + R.h * (R.w < R.h ? 0.42 : 0.16), size: 6.5, angle: -0.12 }
      : { kind: 'arcos', x: R.x + R.w + 1.2 * u, y: R.y + R.h + 1.2 * u, size: 9.5, angle: 0 };
  }

  // ── Las tres composiciones ───────────────────────────────────────────────────────────────
  // Todo en puntos del cuadro, con u = lado corto del sello / 100. Devuelven la ventana de la imagen.
  // (v138 · papel: con sep, una plancha por canal para papel.js —sus colores, y llave y/o color—; sin sep, lo de siempre)
  function compose(ctx, p, R, u, year, sep) {
    const k = kit();
    if (!k) return { path: rectPath(R), box: R };
    const { PAPER, INK, FIELD } = sep || k, vertical = R.w < R.h, cols = sep ? sep.cols : p.cols;
    const pm = 4.4 * u, P = { x: R.x + pm, y: R.y + pm, w: R.w - 2 * pm, h: R.h - 2 * pm };
    const dark = p.diseno === 'NEGRA', key = sep ? INK : dark ? PAPER : INK, T = p.textos;
    ctx.fillStyle = rgb(PAPER);
    ctx.fillRect(R.x - u, R.y - u, R.w + 2 * u, R.h + 2 * u);
    let field = null;
    if (dark) { field = ragged(P, u, 0x6d2b79f5); ctx.fillStyle = rgb(FIELD); ctx.fill(field); }
    // dónde va cada cosa (vertical: rótulos arriba y la imagen abajo; horizontal: una columna de rótulos)
    const colW = vertical ? P.w - 4 * u : P.w * 0.36;
    const L = {
      arriba: [P.x + 2 * u, P.y + 5.4 * u, 2 * u, 2.6 * u],
      valor: [vertical ? P.x + P.w - 2 * u : P.x + colW, P.y + (vertical ? 12.5 : 11.5) * u, (vertical ? 13 : 11) * u],
      nombre: [P.x + 2 * u, P.y + (vertical ? 29 : 27) * u, (vertical ? 19 : 16) * u, colW - (vertical ? 0 : 2 * u)],
      regla: [P.x + 2 * u, P.y + (vertical ? 31.5 : 29.5) * u, colW - (vertical ? 0 : 2 * u), 0.8 * u],
      numero: [P.x + 2 * u, P.y + (vertical ? 47 : 44.5) * u, (vertical ? 20 : 18) * u, (vertical ? 0.62 * P.w : colW - 2 * u)],
      renglones: vertical ? [P.x + P.w * 0.66, P.y + 38.5 * u, 1.9 * u, 2.5 * u] : [P.x + 2 * u, P.y + 50.5 * u, 1.9 * u, 2.5 * u],
      chips: vertical ? [P.x + P.w * 0.66, P.y + 47 * u] : [P.x + 2 * u, P.y + 59.5 * u],
      marca: [P.x + 2 * u, P.y + P.h - (vertical ? 11 : 15) * u, (vertical ? 15 : 13) * u],
      lema: vertical ? (p.diseno === 'NEGRA' ? [P.x + 2 * u, P.y + P.h - 19 * u] : [P.x + P.w * 0.6, P.y + P.h - 8.6 * u]) : [P.x + 18 * u, P.y + P.h - 11.4 * u],
    };
    let win = null, frame = null, s = null;
    if (p.diseno === 'CREMA') {
      frame = vertical ? { x: P.x + 2 * u, y: P.y + 52 * u, w: P.w - 4 * u, h: P.h - 52 * u - 15 * u }
        : { x: P.x + colW + 3 * u, y: P.y + 2 * u, w: P.w - colW - 5 * u, h: P.h - 4 * u };
      win = rectPath(frame);
    } else if (p.diseno === 'NEGRA') { win = field; frame = P; }
    else {
      s = vertical ? { cx: R.x + R.w * 0.5, cy: R.y + R.h * 0.655, r: R.w * 0.355 } : { cx: R.x + R.w * 0.685, cy: R.y + R.h * 0.53, r: R.h * 0.385 };
      win = new Path2D(); win.arc(s.cx, s.cy, s.r, 0, Math.PI * 2);
      frame = { x: s.cx - s.r, y: s.cy - s.r, w: 2 * s.r, h: 2 * s.r };
    }
    // el hueco de la imagen (la imagen entra por debajo en cada cuadro)
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fill(win); ctx.restore();
    if (p.diseno === 'CREMA' && (!sep || sep.llave)) { ctx.strokeStyle = rgb(INK); ctx.lineWidth = 0.4 * u; ctx.strokeRect(frame.x - 0.7 * u, frame.y - 0.7 * u, frame.w + 1.4 * u, frame.h + 1.4 * u); }
    // plancha de color (corrida de registro): las franjas y la muestra de tintas
    if (!sep || sep.color) {
    ctx.save();
    ctx.translate(0.3 * u, 0.22 * u);
    if (p.diseno === 'CREMA') {
      ctx.save();
      const clip = new Path2D();
      const top = frame.y + frame.h * (vertical ? 0.42 : 0.38), left = vertical ? P.x : frame.x;
      clip.rect(left, top, R.x + R.w * 1.05 - left, P.y + P.h - top);
      if (vertical) clip.rect(left, L.marca[1] - 2 * u, L.marca[2] + 4 * u, P.y + P.h - L.marca[1] + 2 * u);
      ctx.clip(clip, 'evenodd');
      k.art.DIAGONAL(ctx, R, { ancla: [1.03, (frame.y + frame.h * (vertical ? 0.38 : 0.34) - R.y) / R.h], angulo: vertical ? 41.5 : 38, banda: vertical ? 0.07 : 0.046 }, cols);
      ctx.restore();
    } else if (p.diseno === 'NEGRA') {
      ctx.save(); ctx.clip(field);
      const art = vertical ? [0, 0.5, 1, 1] : [0.44, 0.3, 1, 1];
      k.art.CURVA(ctx, R, { art, curva: vertical ? [0.4, 0.62] : [0.32, 0.6], banda: vertical ? 0.085 : 0.056 }, cols);
      ctx.restore();
    } else {
      // el sol: las rayas del corte, encima de la imagen; abajo, su reflejo
      k.sunGaps(ctx, s, PAPER);
      for (let i = 0; i < 3; i++) {
        const y = s.cy + s.r * (1.06 + i * 0.075), half = s.r * (0.78 - i * 0.2);
        if (y > P.y + P.h - 1.5 * u) break;
        ctx.fillStyle = rgb(cols[p.cols.map((c, j) => j).sort((a, b) => lum(p.cols[b]) - lum(p.cols[a]))[Math.min(cols.length - 1, i + 1)]]);   // (v138: el orden, el de los colores reales)
        ctx.fillRect(s.cx - half, y, half * 2, s.r * 0.035);
      }
    }
    cols.forEach((c, i) => { ctx.fillStyle = rgb(c); ctx.fillRect(L.chips[0] + i * 5.6 * u, L.chips[1], 4.6 * u, 1.3 * u); });
    ctx.restore();
    }
    if (sep && !sep.llave) return { path: win, box: frame, sol: s };
    // plancha de la llave: la letra, las reglas y la marca
    const [ax, ay, as, astep] = L.arriba;
    k.lines(ctx, T.arriba, ax, ay, as, astep, key, { maxW: colW * 0.55 });
    const [vx, vy, vs] = L.valor;
    k.value(ctx, '27c', String(year), vx, vy, vs, key);
    const [nx, ny, ns, nw] = L.nombre;
    k.headline(ctx, T.nombre, nx, ny, ns, nw, key);
    ctx.fillStyle = rgb(key);
    ctx.fillRect(L.regla[0], L.regla[1], L.regla[2], L.regla[3]);
    const [mx, my, ms, mw] = L.numero;
    k.headline(ctx, T.numero, mx, my, ms, mw, key);
    const [rx, ry, rs, rstep] = L.renglones;
    k.lines(ctx, T.renglones, rx, ry, rs, rstep, key, { maxW: vertical ? P.w * 0.32 : colW - 2 * u });
    k.mark(ctx, L.marca[0], L.marca[1], L.marca[2], key, u);
    k.lines(ctx, T.lema, L.lema[0], L.lema[1], 1.8 * u, 2.35 * u, key, { maxW: vertical ? P.w * 0.36 : colW - 18 * u });
    return sep ? { path: win, box: frame, sol: s } : { path: win, box: frame };
  }
  function rectPath(b) { const q = new Path2D(); q.rect(b.x, b.y, b.w, b.h); return q; }
  // El fondo de tinta negra, con el canto comido.
  function ragged(P, u, seed) {
    const path = new Path2D(), pts = [], step = 0.6 * u;
    const edge = (ax, ay, bx, by, nx, ny, salt) => {
      const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / step));
      for (let i = 0; i < n; i++) { const t = i / n, j = (FlipSello.fbm(i * 0.21, salt, seed) - 0.5) * 0.9 * u + (_stampHash(i, salt, seed) - 0.5) * 0.25 * u; pts.push([ax + (bx - ax) * t + nx * j, ay + (by - ay) * t + ny * j]); }
    };
    edge(P.x, P.y, P.x + P.w, P.y, 0, 1, 1); edge(P.x + P.w, P.y, P.x + P.w, P.y + P.h, -1, 0, 2);
    edge(P.x + P.w, P.y + P.h, P.x, P.y + P.h, 0, -1, 3); edge(P.x, P.y + P.h, P.x, P.y, 1, 0, 4);
    pts.forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y));
    path.closePath();
    return path;
  }

  // ── La imagen impresa ────────────────────────────────────────────────────────────────────
  // La luz de la escena (con algo de contraste local, para que se lea) pasa a n tintas planas; entre un
  // paso y el siguiente, una trama ordenada de imprenta (no un degradado). En 'puntos', la tinta más
  // oscura va en trama de puntos a 45° sobre una base de dos tintas planas.
  const levelsState = new WeakMap();
  const statCanvas = (() => { let c = null; return () => { if (!c) { c = document.createElement('canvas'); c.width = 32; c.height = 24; } return c; }; })();
  // Niveles de la escena (luz de 3 % y de 97 %), de una muestra chica; en el visor, suavizados.
  function levels(source, crop, ctx, live) {
    let st = levelsState.get(ctx);
    if (!st) { st = { lo: 0.06, hi: 0.94, n: 0 }; levelsState.set(ctx, st); }
    if (live && st.n > 0 && st.n % 6 !== 0) { st.n++; return st; }
    try {
      const c = statCanvas(), g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, 32, 24);
      const d = g.getImageData(0, 0, 32, 24).data, hist = new Uint16Array(256);
      for (let i = 0; i < d.length; i += 4) hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++;
      let acc = 0, lo = 0, hi = 255;
      while (lo < 255 && (acc += hist[lo]) < 768 * 0.03) lo++;
      acc = 0;
      while (hi > 0 && (acc += hist[hi]) < 768 * 0.03) hi--;
      const L0 = lo / 255, H0 = Math.max(L0 + 0.25, hi / 255);
      // (en el visor: un cambio chico de luz se sigue suave, para que el video no respire; uno grande —otra
      //  escena— se toma de golpe, para que la foto que se dispara enseguida salga como se estaba viendo)
      const otra = Math.abs(L0 - st.lo) > 0.2 || Math.abs(H0 - st.hi) > 0.2;
      if (!live || st.n === 0 || otra) { st.lo = L0; st.hi = H0; } else { st.lo += (L0 - st.lo) * 0.25; st.hi += (H0 - st.hi) * 0.25; }
    } catch (_) {}
    st.n++;
    return st;
  }
  function cropFor(srcW, srcH, box) {
    const a = box.w / box.h;
    let sw = srcW, sh = srcH;
    if (srcW / srcH > a) sw = srcH * a; else sh = srcW / a;
    return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh };
  }
  // Gráfica (WebGL 1): un sombreador; la paleta va en una textura de 8 × 1.
  const GL = (function () {
    let canvas = null, gl = null, prog = null, tex = null, pal = null, failed = false, u = {}, lost = 0, palKey = '';
    const VS = 'attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
    const FS = `precision mediump float;
varying vec2 v;
uniform sampler2D uSrc, uPal;
uniform vec4 uCrop; uniform vec2 uTexel, uSize; uniform float uMirror, uLo, uHi, uGamma, uDetail, uN, uCell, uMode, uDither;
float L(vec2 q) { return dot(texture2D(uSrc, q).rgb, vec3(0.299, 0.587, 0.114)); }
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
vec3 ink(float i) { return texture2D(uPal, vec2((i + 0.5) / 8.0, 0.5)).rgb; }
void main() {
  vec2 q = vec2(v.x, 1.0 - v.y);
  if (uMirror > 0.5) q.x = 1.0 - q.x;
  vec2 uv = uCrop.xy + q * uCrop.zw, r = uTexel * 3.0;
  float l = L(uv);
  float b = (L(uv + vec2(r.x, 0.0)) + L(uv - vec2(r.x, 0.0)) + L(uv + vec2(0.0, r.y)) + L(uv - vec2(0.0, r.y))
    + L(uv + r) + L(uv - r) + L(uv + vec2(r.x, -r.y)) + L(uv + vec2(-r.x, r.y))) * 0.125;
  float t = clamp((l + (l - b) * uDetail - uLo) / max(0.05, uHi - uLo), 0.0, 1.0);
  float d = 1.0 - pow(t, uGamma);                           // cuánta tinta pide (0 papel, 1 la más oscura)
  vec2 cell = gl_FragCoord.xy / uCell;
  vec3 c;
  if (uMode < 0.5) {
    float k = d * (uN - 1.0) + (bayer4(mod(floor(cell), 4.0)) - 0.5) * uDither;
    c = ink(clamp(floor(k + 0.5), 0.0, uN - 1.0));
  } else {
    vec2 rc = vec2(cell.x + cell.y, cell.y - cell.x) * 0.7071;
    float dist = length(fract(rc) - 0.5);
    float base = d > 0.42 ? 1.0 : 0.0;
    float dots = clamp((d - 0.35) / 0.65, 0.0, 1.0);
    c = dist < 0.62 * sqrt(dots) ? ink(uN - 1.0) : ink(base);
  }
  gl_FragColor = vec4(c, 1.0);
}`;
    function init() {
      if (gl) return true;
      if (failed) return false;
      try {
        canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 16;
        gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
        if (!gl) throw new Error('ESTAMPILLA: sin WebGL');
        const mine = canvas;
        canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (mine === canvas) { lost++; gl = null; canvas = null; } });
        const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('ESTAMPILLA: ' + gl.getShaderInfoLog(s)); return s; };
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
        gl.bindAttribLocation(prog, 0, 'p');
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('ESTAMPILLA: ' + gl.getProgramInfoLog(prog));
        u = {};
        for (const n of ['uSrc', 'uPal', 'uCrop', 'uTexel', 'uSize', 'uMirror', 'uLo', 'uHi', 'uGamma', 'uDetail', 'uN', 'uCell', 'uMode', 'uDither']) u[n] = gl.getUniformLocation(prog, n);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const mk = filter => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
        tex = mk(gl.LINEAR); pal = mk(gl.NEAREST);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        palKey = ''; subida = null;
        return true;
      } catch (error) {
        console.warn(error && error.message || error);
        failed = true; release();
        return false;
      }
    }
    // La tela de la gráfica solo crece (cambiarla de medida en cada estampilla de un pliego la vacía y la
    // vuelve a pedir: era lo caro); cada dibujo va a su esquina de abajo a la izquierda —la misma cuenta de
    // la trama que antes— y se devuelve el trozo: { canvas, sx, sy, sw, sh }.
    const out = { canvas: null, sx: 0, sy: 0, sw: 0, sh: 0 };
    // (en un lote —las estampillas de un pliego, todas de la misma imagen— la imagen se sube una vez)
    let lote = 0, subida = null, subidaLote = -1, grande = 0;
    function batch(on) { lote = on ? lote + 1 : lote; subidaLote = on ? subidaLote : -1; if (!on) subida = null; batch.on = !!on; }
    function draw(source, srcW, srcH, crop, mirror, w, h, q, fresh) {
      if (!init()) return null;
      try {
        if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); grande = 0; }
        else if (!batch.on && canvas.width * canvas.height > 2.5 * w * h && ++grande > 90) { canvas.width = w; canvas.height = h; grande = 0; }   // (tras una foto grande, vuelve a su medida)
        else if (canvas.width * canvas.height <= 2.5 * w * h) grande = 0;
        gl.viewport(0, 0, w, h);
        gl.useProgram(prog);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        if (!(batch.on && !fresh && source === subida && subidaLote === lote)) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
          subida = batch.on ? source : null; subidaLote = batch.on ? lote : -1;
        }
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pal);
        const k = q.inks.map(c => c.join(',')).join('|');
        if (k !== palKey) {
          const data = new Uint8Array(32);
          q.inks.forEach((c, i) => { data[i * 4] = c[0]; data[i * 4 + 1] = c[1]; data[i * 4 + 2] = c[2]; data[i * 4 + 3] = 255; });
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 8, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
          palKey = k;
        }
        gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uPal, 1);
        gl.uniform4f(u.uCrop, crop.sx / srcW, crop.sy / srcH, crop.sw / srcW, crop.sh / srcH);
        gl.uniform2f(u.uTexel, 1 / srcW, 1 / srcH);
        gl.uniform2f(u.uSize, w, h);
        gl.uniform1f(u.uMirror, mirror ? 1 : 0);
        gl.uniform1f(u.uLo, q.lo); gl.uniform1f(u.uHi, q.hi);
        gl.uniform1f(u.uGamma, q.gamma); gl.uniform1f(u.uDetail, q.detail);
        gl.uniform1f(u.uN, q.inks.length); gl.uniform1f(u.uCell, q.cell);
        gl.uniform1f(u.uMode, q.mode === 'puntos' ? 1 : 0); gl.uniform1f(u.uDither, q.dither);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (gl.isContextLost()) return null;
        out.canvas = canvas; out.sx = 0; out.sy = canvas.height - h; out.sw = w; out.sh = h;
        return out;
      } catch (error) {
        console.warn(error && error.message || error);
        return null;
      }
    }
    function release() {
      const old = gl;
      gl = null; prog = null; tex = null; pal = null;
      try { const ext = old && old.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (_) {}
      if (canvas) { canvas.width = 1; canvas.height = 1; }
      canvas = null;
    }
    return { draw, release, batch, state: () => ({ ready: !!gl, failed, lost }), lose: () => { const e = gl && gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); return !!e; } };
  })();
  const whole = c => ({ canvas: c, sx: 0, sy: 0, sw: c.width, sh: c.height });
  // Procesador: la misma cuenta, a menos resolución (sin gráfica o si se pierde).
  let cpuCanvas = null, cpuSmall = null;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
  function cpuDraw(source, crop, mirror, w, h, q) {
    const k = Math.min(1, 360 / Math.max(w, h)), cw = Math.max(8, Math.round(w * k)), ch = Math.max(8, Math.round(h * k));
    cpuSmall = cpuSmall || document.createElement('canvas');
    if (cpuSmall.width !== cw || cpuSmall.height !== ch) { cpuSmall.width = cw; cpuSmall.height = ch; }
    const g = cpuSmall.getContext('2d', { willReadFrequently: true });
    g.save();
    if (mirror) { g.translate(cw, 0); g.scale(-1, 1); }
    g.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, cw, ch);
    g.restore();
    const img = g.getImageData(0, 0, cw, ch), d = img.data, n = q.inks.length, span = Math.max(0.05, q.hi - q.lo);
    const L = new Float32Array(cw * ch);
    for (let i = 0, p = 0; p < L.length; i += 4, p++) L[p] = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
    const cell = Math.max(1, q.cell * k);
    for (let y = 0, p = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, p++, i += 4) {
      const xl = x > 0 ? p - 1 : p, xr = x < cw - 1 ? p + 1 : p, yu = y > 0 ? p - cw : p, yd = y < ch - 1 ? p + cw : p;
      const b = (L[xl] + L[xr] + L[yu] + L[yd]) * 0.25;
      const t = Math.min(1, Math.max(0, (L[p] + (L[p] - b) * q.detail - q.lo) / span));
      const dd = 1 - Math.pow(t, q.gamma);
      const by = BAYER[((Math.floor(y / cell) & 3) << 2) | (Math.floor(x / cell) & 3)];
      const lev = Math.max(0, Math.min(n - 1, Math.floor(dd * (n - 1) + (by - 0.5) * q.dither + 0.5)));
      const c = q.inks[lev];
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return cpuSmall;
  }

  // ── Un cuadro ────────────────────────────────────────────────────────────────────────────
  let forceCpu = false;
  const stats = { frames: 0, via: '', ms: 0, msAvg: 0, out: [0, 0], box: [0, 0] };
  function render(source, srcW, srcH, targetCtx, mirror, options = {}) {
    const t0 = performance.now();
    const outW = Math.max(1, Math.round(options.outW || targetCtx.canvas.width));
    const outH = Math.max(1, Math.round(options.outH || targetCtx.canvas.height));
    // TUYA (MIA): la estampilla o el pliego del laboratorio (laboratorio.js), con su propio diseño.
    if (options.variant === 'MIA' && window.flipLab && flipLab.renderCamera(source, srcW, srcH, targetCtx, outW, outH, !options.outW, mirror)) {
      const ms = performance.now() - t0;
      stats.frames++; stats.via = 'tuya'; stats.ms = ms; stats.msAvg = stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms; stats.out = [outW, outH];
      return true;
    }
    const variant = DISENO[options.variant] ? options.variant : 'ENGR';
    const p = settings(variant), frameOn = typeof stampFrameMode !== 'string' || stampFrameMode === 'ON';
    const seed = ((typeof _camEngineCore !== 'undefined' && _camEngineCore.sessionSeed) || 0) >>> 0;
    const live = !options.outW;
    // Si la gráfica se pierde en este cuadro, sale por la misma ruta del procesador que el sello plano.
    const papel = !forceCpu && window.flipPapel && flipPapel.activo(p.diseno)
      && flipPapel.render(papelJob(source, srcW, srcH, targetCtx, mirror, outW, outH, p, frameOn, seed, live));
    if (papel === true || papel === 'espera') {
      const ms = performance.now() - t0;
      stats.frames++; stats.via = 'gpu'; stats.papel = 'fisico'; stats.ms = ms; stats.msAvg = stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms; stats.out = [outW, outH];
      return true;
    }
    stats.papel = 'plano';
    const item = object(p, outW, outH, frameOn, seed, live);
    const B = item.win.box, bw = Math.max(1, Math.round(B.w)), bh = Math.max(1, Math.round(B.h));
    const { crop, q } = printQ(p, item.R, B, source, srcW, srcH, targetCtx, live);
    targetCtx.save();
    targetCtx.globalAlpha = 1; targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.fillStyle = rgb((kit() || {}).PAPER || [236, 224, 199]);
    targetCtx.fillRect(0, 0, outW, outH);
    let img = forceCpu || papel === 'perdida' ? null : GL.draw(source, srcW, srcH, crop, mirror, bw, bh, q), via = 'gpu';
    if (!img) { img = whole(cpuDraw(source, crop, mirror, bw, bh, q)); via = 'cpu'; }
    targetCtx.clip(item.win.path);
    targetCtx.imageSmoothingEnabled = via === 'gpu';
    targetCtx.drawImage(img.canvas, img.sx, img.sy, img.sw, img.sh, B.x, B.y, B.w, B.h);
    targetCtx.restore();
    FlipSello.compose(targetCtx, item, outW, outH);
    const ms = performance.now() - t0;
    stats.frames++; stats.via = via; stats.ms = ms; stats.msAvg = stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms;
    stats.out = [outW, outH]; stats.box = [bw, bh];
    return true;
  }
  // Cómo se imprime la imagen en la ventana B (tintas, niveles de la escena, trama). (v138: lo comparte papel.js)
  function printQ(p, R, B, source, srcW, srcH, targetCtx, live) {
    const crop = cropFor(srcW, srcH, B);
    const lv = levels(source, crop, targetCtx, live);
    const n = 3 + Math.round(p.trama * 2);
    // (en la NEGRA, la mitad oscura de la escena se queda en el negro del fondo: solo las luces se imprimen)
    const lo = p.diseno === 'NEGRA' ? lv.lo + (lv.hi - lv.lo) * 0.58 : lv.lo;
    const q = {
      inks: inks(p, p.diseno === 'SOL' ? Math.min(p.cols.length, n + 1) : n), lo, hi: lv.hi,
      gamma: (0.75 + p.tinta * 0.8) * (p.diseno === 'NEGRA' ? 1.25 : 1), detail: 0.9,
      cell: Math.max(1, R ? Math.min(R.w, R.h) / 100 * (0.55 - 0.3 * p.trama) : 2), dither: 0.9, mode: modo,
    };
    return { crop, q };
  }
  // v138 · papel: lo que papel.js necesita para hornear y pintar la estampilla (la composición por planchas,
  // el matasellos y la impresión de la imagen, los mismos de aquí)
  function papelJob(source, srcW, srcH, ctx, mirror, W, H, p, frameOn, seed, live) {
    const R = sheetRect(W, H, frameOn), u = Math.min(R.w, R.h) / 100, year = new Date().getFullYear();
    return {
      source, srcW, srcH, ctx, mirror, W, H, p, frameOn, seed, live, year, R, u,
      compose: (g, sep) => compose(g, p, R, u, year, sep),
      negra: p.diseno === 'NEGRA',
      field: p.diseno === 'NEGRA' ? (g, win) => g.fill(win.path) : null,
      postmark: frameOn && p.post ? postmarkOf(p, R, u) : null,
      quant: (win, R2) => ({ ...printQ(p, R2, win.box, source, srcW, srcH, ctx, live), opaque: p.diseno === 'NEGRA' ? 1 : 0 }),
    };
  }
  function release() { objects.release(); GL.release(); lastObject = null; if (window.flipPapel) flipPapel.release(); }
  // La foto de una ETIQUETA (y del laboratorio) impresa en las tintas de su estampilla: en el sol o el
  // planeta, en sus colores cálidos; sobre la tinta negra, en tintas claras; en papel, papel → color → negro.
  function labelQ(src, srcW, srcH, ctx, p, win, live) {
    const k = kit();
    const cols = (p.colores || k.PALETAS[p.paleta] && k.PALETAS[p.paleta].c || k.PALETAS.ARCOIRIS.c).map(k.hexRgb);
    const dark = p.papel === 'NEGRO' || p.plantilla === 'ESPACIO' || p.plantilla === 'PRISMA';
    const diseno = win.where === 'DISCO' && p.plantilla !== 'ESPACIO' ? 'SOL' : dark && win.where !== 'RECUADRO' ? 'NEGRA' : 'CREMA';
    const B = win.box, crop = cropFor(srcW, srcH, B);
    const lv = levels(src, crop, ctx, live);
    const q = {
      inks: inks({ diseno, cols }, diseno === 'SOL' ? Math.min(cols.length, 5) : 4), lo: diseno === 'NEGRA' ? lv.lo + (lv.hi - lv.lo) * 0.5 : lv.lo, hi: lv.hi,
      gamma: diseno === 'NEGRA' ? 1.6 : 1.2, detail: 0.9, cell: Math.max(1, Math.min(B.w, B.h) / 160), dither: 0.9, mode: 'plana',
    };
    return { crop, q, diseno };
  }
  function printLabel(ctx, src, p, win, live, mirror) {
    const k = kit();
    if (!k || !src || !win) return;
    const srcW = src.videoWidth || src.width, srcH = src.videoHeight || src.height;
    if (!srcW || !srcH) return;
    const { crop, q, diseno } = labelQ(src, srcW, srcH, ctx, p, win, live);
    const B = win.box, bw = Math.max(1, Math.round(B.w)), bh = Math.max(1, Math.round(B.h));
    // (de fondo sobre la tinta negra: donde va la letra la imagen se hunde en el negro antes de imprimirse,
    //  como el cielo oscuro detrás del rótulo; así sale en las mismas tintas planas y la letra se lee)
    let from = src, fw = srcW, fh = srcH, fc = crop, fm = !!mirror;
    if (diseno === 'NEGRA' && win.where === 'FONDO') { from = sink(src, crop, !!mirror, bw, bh, p.formato === 'HORIZONTAL', k.FIELD); fw = from.width; fh = from.height; fc = { sx: 0, sy: 0, sw: fw, sh: fh }; fm = false; }
    let img = forceCpu ? null : GL.draw(from, fw, fh, fc, fm, bw, bh, q, from === sinkCanvas);
    if (!img) img = whole(cpuDraw(from, fc, fm, bw, bh, q));
    ctx.save();
    ctx.clip(win.path);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img.canvas, img.sx, img.sy, img.sw, img.sh, B.x, B.y, B.w, B.h);
    ctx.restore();
  }
  let sinkCanvas = null;
  function sink(src, crop, mirror, bw, bh, horiz, field) {
    const w = Math.max(8, Math.min(bw, 640)), h = Math.max(8, Math.round(bh * w / bw));
    if (!sinkCanvas) sinkCanvas = document.createElement('canvas');
    if (sinkCanvas.width !== w || sinkCanvas.height !== h) { sinkCanvas.width = w; sinkCanvas.height = h; }
    const g = sinkCanvas.getContext('2d');
    g.save();
    if (mirror) { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
    g.restore();
    const f = field.join(','), grad = horiz ? g.createLinearGradient(0, 0, w * 0.62, 0) : g.createLinearGradient(0, 0, 0, h * 0.6);
    grad.addColorStop(0, `rgba(${f},.95)`); grad.addColorStop(0.5, `rgba(${f},.75)`); grad.addColorStop(1, `rgba(${f},0)`);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    return sinkCanvas;
  }
  // El campo NOMBRE del panel del sello: lo escrito y, de fondo, el de fábrica de la estampilla puesta.
  // En la placa de mandos va como una tecla más (la arma console.js); aquí, su aspecto de tecla.
  let styled = false;
  function syncPanel() {
    const box = document.getElementById('stampName');
    if (!box) return;
    if (!styled) {
      styled = true;
      const el = document.createElement('style');
      el.id = 'estampillaStyle';
      el.textContent = `#stampNameRow input { flex: 1; min-width: 0; height: 30px; padding: 0 8px; border: 1px solid currentColor; border-radius: 0;
          background: none; color: inherit; font: 700 12px/1 var(--font-ui, system-ui), sans-serif; letter-spacing: .06em; text-transform: none; }
        body[data-tab="cam"] #palettes .cs-keys#stampNameRow input { width: 0 !important; height: calc(30 * var(--cu)); padding: 0 calc(6 * var(--cu)) !important;
          border: 1.5px solid currentColor !important; border-image: none !important; background: rgba(255, 255, 255, .32) !important; opacity: .9;
          color: var(--cs-ink) !important; font: 700 calc(9 * var(--cu)) / 1 var(--font-ui) !important; text-align: center; outline: 0; -webkit-appearance: none; appearance: none; }
        body[data-tab="cam"] #palettes .cs-keys#stampNameRow input::placeholder { color: var(--cs-ink); opacity: .45; }
        /* (estampillas: en la placa de mandos, las franjas son su muestra de color y DISEÑAR su icono: así
            franjas, nombre y la entrada al laboratorio caben en una fila, sin meterse bajo las pestañas) */
        #stampLab svg { display: none; width: 18px; height: 18px; }
        body[data-tab="cam"] #palettes #stampEditPanel [data-stamppal] .estampilla-muestra { display: block; width: calc(26 * var(--cu, 1px)); height: calc(12 * var(--cu, 1px)); border-radius: 3px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .18); }
        body[data-tab="cam"] #palettes #stampEditPanel [data-stamppal]:not(#si-z):not(#si-w) { font-size: 0 !important; letter-spacing: 0 !important; min-width: 0 !important; padding: 0 calc(4 * var(--cu, 1px)) !important; display: inline-flex !important; align-items: center; justify-content: center; }
        body[data-tab="cam"] #palettes #stampEditPanel #stampLab:not(#si-z):not(#si-w) { font-size: 0 !important; letter-spacing: 0 !important; flex: none !important; width: calc(34 * var(--cu, 1px)) !important; min-width: 0 !important; padding: 0 !important; display: inline-flex !important; align-items: center; justify-content: center; }
        body[data-tab="cam"] #palettes #stampLab svg { display: block; }
        body[data-tab="cam"] #palettes #stampEditPanel .cs-keys { min-width: 0 !important; }
        .estampilla-muestra { display: none; }`;
      document.head.appendChild(el);
      // la muestra de cada juego de franjas (en la placa se ve en vez del nombre, que queda para el lector)
      const k = kit();
      document.querySelectorAll('[data-stamppal]').forEach(b => {
        const c = k && k.PALETAS[b.dataset.stamppal] && k.PALETAS[b.dataset.stamppal].c;
        if (!c || b.querySelector('.estampilla-muestra')) return;
        if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.textContent.trim());
        const i = document.createElement('i');
        i.className = 'estampilla-muestra';
        i.style.background = 'linear-gradient(90deg,' + c.map((x, n) => x + ' ' + (n / c.length * 100).toFixed(1) + '% ' + ((n + 1) / c.length * 100).toFixed(1) + '%').join(',') + ')';
        b.prepend(i);
      });
    }
    const lab = document.getElementById('stampLab');   // (el icono, cuando la carcasa ya está: la primera vez aún no)
    if (lab && window.flipShell && flipShell.icon && !lab.querySelector('svg')) lab.insertAdjacentHTML('afterbegin', flipShell.icon('stamp'));
    const t = TEXTOS[typeof camVariant === 'string' && TEXTOS[camVariant] ? camVariant : 'ENGR'];
    if (document.activeElement !== box) box.value = typeof stampNameText === 'string' ? stampNameText : '';
    box.placeholder = t.nombre;
  }
  if (typeof window !== 'undefined') window.flipEstampilla = {
    render, release, syncPanel, printLabel, labelQ, lote: on => GL.batch(on), diseno: v => DISENO[v], textos: v => TEXTOS[v], juegos: () => JUEGOS.slice(),
    state: () => ({ ...stats, ...GL.state(), objects: objects.size }),
    // (solo pruebas) la ruta ('cpu' o 'gpu'), la técnica de la imagen ('plana' o 'puntos'), perder la gráfica
    ruta: w => { forceCpu = w === 'cpu'; return forceCpu ? 'cpu' : 'gpu'; },
    modo: m => { modo = m === 'puntos' ? 'puntos' : 'plana'; objects.release(); return modo; },
    lose: () => {
      const lost = GL.lose(), paperLost = window.flipPapel && flipPapel.lose();
      return !!(lost || paperLost);
    },
    // v138 · papel: la llave para comparar el papel ('fisico' | 'plano'; sin nada, el de fábrica: PAPEL_FISICO)
    material: m => window.flipPapel ? flipPapel.material(m === undefined ? 'fabrica' : m) : 'plano',
    // (solo pruebas) las tintas con que se imprime la imagen de una estampilla, con los ajustes de ahora
    inksOf: variant => { const p = settings(variant); return { inks: inks(p, p.diseno === 'SOL' ? Math.min(p.cols.length, 3 + Math.round(p.trama * 2) + 1) : 3 + Math.round(p.trama * 2)), cols: p.cols }; },
    windowOf: (variant, W, H) => { const p = settings(variant); const it = object(p, W, H, stampFrameMode === 'ON', ((_camEngineCore && _camEngineCore.sessionSeed) || 0) >>> 0, false); return { box: it.win.box, R: it.R }; },
  };
  return window.flipEstampilla;
})();
