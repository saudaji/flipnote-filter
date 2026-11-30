'use strict';
// ETIQUETA (EDIT · sellos/etiqueta) — gráficos de etiqueta de cinta de video de los 80 y 90, impresos
// como un sello y gastados por el tiempo. Una capa de EDIT: su imagen de entrada (la cámara, la foto o
// lo que salga de las capas de arriba) puede ir DENTRO de la etiqueta o DEBAJO de ella, como pegatina.
//   · plantillas propias: franjas en diagonal, en curva, en escalón, sol de franjas, horizonte
//   · textos que se escriben: el nombre grande, el número grande, el valor y el año, y tres bloques
//     de renglones chicos
//   · colores de las franjas (cinco juegos, y cada franja se puede cambiar), papel crema o tinta negra,
//     cuánto desgaste, dentado o corte recto, matasellos
// El papel viejo, la tinta que salta, el dentado y el matasellos son los mismos de los sellos de PRINT
// (FlipSello, en stamp.js). Todo lo quieto se dibuja una vez por tamaño y ajustes; en cada cuadro solo
// entra la imagen (si la lleva) y se componen dos capas.
(function () {
  if (typeof FlipSello === 'undefined' || typeof document === 'undefined') return;
  const TAU = Math.PI * 2;
  const SANS = typeof STAMP_SANS === 'string' ? STAMP_SANS : 'system-ui, sans-serif';
  const rgb = FlipSello.rgb, H = _stampHash;
  const INK = [30, 27, 25];                  // negro de imprenta, cálido
  const FIELD = [24, 22, 21];                // la tinta negra plena del fondo NEGRO
  const PAPER = [236, 224, 199];             // papel crema
  const MESA = [11, 10, 9];                  // la mesa negra
  const PALETAS = {
    ARCOIRIS: { label: 'ARCOÍRIS', c: ['#2c5ca6', '#2e8e4a', '#eebb2e', '#e45e26', '#c41e40'] },
    ATARDECER: { label: 'ATARDECER', c: ['#f6c432', '#f08024', '#de3e2e', '#b82068'] },
    MAR: { label: 'MAR', c: ['#52ced6', '#2498cc', '#1e60ac', '#183a78'] },
    NEON: { label: 'NEÓN', c: ['#f046aa', '#b840ce', '#7c38c0', '#4e30a0'] },
    OTONO: { label: 'OTOÑO', c: ['#f0b634', '#e27828', '#c43e2a', '#7e242c'] },
  };
  const OPCIONES = {
    plantilla: [['DIAGONAL', 'DIAGONAL'], ['CURVA', 'CURVA'], ['ESCALON', 'ESCALÓN'], ['SOL', 'SOL'], ['HORIZONTE', 'HORIZONTE'], ['ESPACIO', 'ESPACIO'], ['PRISMA', 'PRISMA']],
    formato: [['VERTICAL', 'VERTICAL'], ['CUADRADO', 'CUADRADO'], ['HORIZONTAL', 'HORIZONTAL']],
    papel: [['CREMA', 'CREMA'], ['NEGRO', 'NEGRO']],
    foto: [['NO', 'SIN FOTO'], ['SI', 'CON FOTO']],
    mesa: [['NEGRA', 'MESA NEGRA'], ['IMAGEN', 'SOBRE LA IMAGEN']],
    borde: [['DIENTES', 'DENTADO'], ['RECTO', 'RECTO']],
    matasellos: [['SI', 'SÍ'], ['NO', 'NO']],
    // estampillas (laboratorio): cómo se imprime la foto (como foto entibiada, o en las tintas de la
    // estampilla) y dónde va (lo de siempre según la plantilla, en recuadro, de fondo o dentro del disco)
    impresion: [['FOTO', 'FOTO'], ['TINTAS', 'TINTAS']],
    ventana: [['AUTO', 'AUTO'], ['RECUADRO', 'RECUADRO'], ['FONDO', 'FONDO'], ['DISCO', 'DISCO']],
  };
  const TEXTOS = [
    ['nombre', 'NOMBRE', 18, 1], ['numero', 'NÚMERO', 10, 1], ['valor', 'VALOR', 6, 1], ['anio', 'AÑO', 6, 1],
    ['arriba', 'ARRIBA', 26, 4], ['renglones', 'RENGLONES', 26, 4], ['lema', 'LEMA', 22, 3],
  ];
  const FORMATOS = { VERTICAL: 0.6, CUADRADO: 0.93, HORIZONTAL: 1.62 };

  function defaults() {
    return {
      plantilla: 'DIAGONAL', formato: 'VERTICAL', papel: 'CREMA', paleta: 'ARCOIRIS', colores: null,
      foto: 'NO', mesa: 'NEGRA', borde: 'DIENTES', matasellos: 'SI', desgaste: 65, impresion: 'FOTO', ventana: 'AUTO',
      nombre: 'Flipcolor', numero: 'T-120', valor: '27c', anio: String(new Date().getFullYear()),
      arriba: 'CINTA DE VIDEO\nGRADO SUPERIOR\nBAJO RUIDO\nCOLOR BRILLANTE',
      renglones: 'ALTA FIDELIDAD\nSONIDO ESTÉREO\n2-4-6 HORAS\nTRES VELOCIDADES',
      lema: 'MÁS COLOR\nPARA TUS\nRECUERDOS',
      seed: (Math.random() * 0x7fffffff) >>> 0,
    };
  }
  const HEX = /^#[0-9a-f]{6}$/i;
  // Lo que llega guardado (o de otra versión) se acota a lo que se sabe pintar.
  function clamp(p) {
    const d = defaults();
    if (!p || typeof p !== 'object') return d;
    const out = {};
    for (const key of Object.keys(OPCIONES)) out[key] = OPCIONES[key].some(o => o[0] === p[key]) ? p[key] : d[key];
    out.paleta = PALETAS[p.paleta] ? p.paleta : d.paleta;
    const n = PALETAS[out.paleta].c.length;
    out.colores = Array.isArray(p.colores) && p.colores.length === n && p.colores.every(c => HEX.test(c)) ? p.colores.slice() : null;
    out.desgaste = Number.isFinite(p.desgaste) ? Math.max(0, Math.min(100, Math.round(p.desgaste))) : d.desgaste;
    for (const [key, , max, lines] of TEXTOS) {
      const raw = typeof p[key] === 'string' ? p[key] : d[key];
      out[key] = raw.split('\n').slice(0, lines).map(line => line.slice(0, max)).join('\n');
    }
    // (sin semilla guardada, una fija: si no, cada cuadro sería otro papel)
    out.seed = Number.isFinite(p.seed) ? p.seed >>> 0 : 0x2b7e1516;
    return out;
  }
  const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const colorsOf = p => (p.colores || PALETAS[p.paleta].c).map(hexRgb);

  // ── Letra ───────────────────────────────────────────────────────────────────────────────
  // Palo seco del sistema, gruesa y apretada (la de cada aparato: no se baja ninguna).
  const hasSpacing = typeof CanvasRenderingContext2D !== 'undefined' && 'letterSpacing' in CanvasRenderingContext2D.prototype;
  function text(ctx, s, x, y, size, weight, color, o = {}) {
    if (!s) return 0;
    ctx.save();
    ctx.font = `${weight} ${size.toFixed(2)}px ${SANS}`;
    ctx.fillStyle = rgb(color);
    ctx.textBaseline = 'alphabetic';
    const spacing = (o.spacing || 0) * size;
    const chars = Array.from(s), widths = chars.map(ch => ctx.measureText(ch).width);
    let width = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    // si no cabe, se angosta (en vez de encoger la letra y perder el peso)
    let sx = 1;
    if (o.maxW && width > o.maxW) sx = o.maxW / width;
    const align = o.align || 'left';
    const x0 = align === 'right' ? x - width * sx : align === 'center' ? x - width * sx / 2 : x;
    ctx.translate(x0, y);
    ctx.scale(sx, 1);
    ctx.textAlign = 'left';
    if (hasSpacing && spacing) {
      try { ctx.letterSpacing = spacing.toFixed(2) + 'px'; } catch (_) {}
      ctx.fillText(s, 0, 0);
    } else if (!spacing) ctx.fillText(s, 0, 0);
    else { let at = 0; for (let i = 0; i < chars.length; i++) { ctx.fillText(chars[i], at, 0); at += widths[i] + spacing; } }
    ctx.restore();
    return width * sx;
  }
  function lines(ctx, s, x, y, size, step, color, o = {}) {
    s.split('\n').forEach((line, i) => text(ctx, line.toUpperCase(), x, y + i * step, size, o.weight || 700, color, { spacing: 0.1, align: o.align, maxW: o.maxW }));
  }
  // El valor: la cifra grande y la «c» chica arriba (letra de titulares), con el año debajo.
  function value(ctx, v, year, right, base, size, color) {
    const m = /^(.*?)([a-zA-Z¢]*)$/.exec(v || '') || ['', v, ''];
    let x = right;
    if (m[2]) x -= FlipTitular.draw(ctx, m[2], right, base - size * 0.3, size * 0.4, rgb(color), { align: 'right' }) + size * 0.04;
    FlipTitular.draw(ctx, m[1], x, base, size * 0.72, rgb(color), { align: 'right' });
    if (year) text(ctx, year, right, base + size * 0.36, size * 0.27, 800, color, { align: 'right', spacing: 0.06 });
  }
  // Un titular (el nombre o el número): letra dibujada, del cuerpo que quepa en `w` sin pasar de `size`.
  function headline(ctx, s, x, y, size, w, color) {
    const cap = Math.min(size * 0.72, w / Math.max(0.5, FlipTitular.measure(s)));
    return FlipTitular.draw(ctx, s, x, y, cap, rgb(color), { maxW: w });
  }
  // La marca de la cinta: un casete dibujado (dos carretes y la ventanita), en una caja.
  function mark(ctx, x, y, w, color, u) {
    const h = w * 0.56;
    ctx.save();
    ctx.strokeStyle = rgb(color); ctx.fillStyle = rgb(color);
    ctx.lineWidth = Math.max(0.6, 0.42 * u);
    ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = Math.max(0.5, 0.3 * u);
    const r = h * 0.2, cy = y + h * 0.42;
    for (const cx of [x + w * 0.3, x + w * 0.7]) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; ctx.fillRect(cx + Math.cos(a) * r * 0.55 - 0.15 * u, cy + Math.sin(a) * r * 0.55 - 0.15 * u, 0.3 * u, 0.3 * u); }
    }
    ctx.strokeRect(x + w * 0.42, cy - r * 0.5, w * 0.16, r);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.2, y + h); ctx.lineTo(x + w * 0.27, y + h * 0.74); ctx.lineTo(x + w * 0.73, y + h * 0.74); ctx.lineTo(x + w * 0.8, y + h);
    ctx.stroke();
    ctx.restore();
  }

  // ── Composición por formato ─────────────────────────────────────────────────────────────
  // Todo en fracciones del sello R (fx: de su ancho, fy: de su alto) y la letra en fracciones de su
  // alto; art: la caja de la ilustración; cut: la zona que las franjas respetan (la marca).
  // Cada plantilla tiene además su sitio: ancla/angulo/banda (DIAGONAL), curva (arranque y codo, en la
  // caja art), escalon (x de la primera barra, y de arriba, x de la última), sol (centro y radio, el
  // radio en anchos del sello) y horizonte (su caja). lemaCurva: donde va el lema si la curva lo tapa.
  const LAYOUT = {
    VERTICAL: {
      arriba: [0.1, 0.07, 0.0175, 0.022], valor: [0.915, 0.122, 0.085], nombre: [0.1, 0.262, 0.115, 0.815],
      regla: [0.1, 0.287, 0.815, 0.0055], numero: [0.1, 0.408, 0.15, 0.72], regla2: [0.1, 0.437, 0.5, 0.0022],
      renglones: [0.1, 0.475, 0.0175, 0.021], chips: [0.1, 0.556, 0.052, 0.012], marca: [0.1, 0.852, 0.21],
      lema: [0.6, 0.912, 0.0165, 0.021], lemaCurva: [0.1, 0.665], art: [0, 0.29, 1, 1], cut: [0, 0.835, 0.345, 1],
      foto: [0.1, 0.6, 0.9, 0.82],
      ancla: [1.02, 0.29], angulo: 41.5, banda: 0.092, curva: [0.36, 0.66], escalon: [0.62, 0.6, 0.1],
      sol: [0.6, 0.705, 0.3], horizonte: [0.04, 0.5, 0.96, 0.83],
      espacio: { planeta: [0.2, 1.0, 0.5], luna: [0.82, 0.62, 0.075], rayo: [0.42, 0.8, 1.06, 0.47] }, prisma: [0.52, 0.7, 0.3],
      post: ['arcos', 1.0, 1.0, 9],
    },
    CUADRADO: {
      arriba: [0.24, 0.235, 0.0215, 0.027], valor: [0.92, 0.12, 0.1], nombre: [0.08, 0.16, 0.12, 0.6],
      regla: [0.08, 0.182, 0.84, 0.006], numero: [0.08, 0.47, 0.17, 0.42], regla2: null,
      renglones: [0.08, 0.53, 0.0215, 0.027], chips: [0.08, 0.215, 0.13, 0.016, 'pila'], marca: [0.08, 0.66, 0.2],
      lema: [0.08, 0.84, 0.02, 0.026], art: [0.2, 0.19, 1, 1], cut: null, foto: [0.56, 0.25, 0.92, 0.78],
      ancla: [0.97, 0.19], angulo: 58, banda: 0.075, curva: [0.42, 0.62], escalon: [0.78, 0.3, 0.52],
      sol: [0.71, 0.53, 0.21], horizonte: [0.48, 0.24, 0.96, 0.8],
      espacio: { planeta: [0.84, 1.16, 0.55], luna: [0.66, 0.34, 0.055], rayo: [0.42, 0.98, 1.06, 0.4] }, prisma: [0.7, 0.56, 0.28],
      post: ['arcos', 1.0, 1.0, 8],
    },
    HORIZONTAL: {
      arriba: [0.05, 0.42, 0.034, 0.045], valor: [0.95, 0.24, 0.17], nombre: [0.05, 0.3, 0.2, 0.52],
      regla: [0.05, 0.335, 0.5, 0.008], numero: [0.05, 0.8, 0.17, 0.28], regla2: null,
      renglones: [0.31, 0.42, 0.034, 0.045], chips: [0.31, 0.6, 0.035, 0.025], marca: [0.36, 0.68, 0.075],
      lema: [0.45, 0.72, 0.03, 0.04], art: [0.58, 0.3, 1, 1], cut: null, foto: [0.6, 0.36, 0.95, 0.86],
      ancla: [1.02, 0.3], angulo: 50, banda: 0.06, curva: [0.3, 0.6], escalon: [0.82, 0.42, 0.62],
      sol: [0.79, 0.62, 0.15], horizonte: [0.58, 0.34, 0.97, 0.94],
      espacio: { planeta: [0.76, 1.36, 0.5], luna: [0.88, 0.46, 0.03], rayo: [0.66, 0.86, 1.06, 0.4] }, prisma: [0.76, 0.62, 0.18],
      post: ['ondas', 0.64, 0.17, 7],
    },
  };
  // El sello en el cuadro: centrado, con mesa alrededor.
  function geometry(W, Hh, formato) {
    const aspect = FORMATOS[formato] || 0.6, m = 0.075 * Math.min(W, Hh);
    let w = W - 2 * m, h = w / aspect;
    if (h > Hh - 2 * m) { h = Hh - 2 * m; w = h * aspect; }
    return { x: Math.round((W - w) / 2), y: Math.round((Hh - h) / 2), w: Math.round(w), h: Math.round(h) };
  }

  // ── Las ilustraciones (plancha de color) ────────────────────────────────────────────────
  // R: el sello · L: la composición · cols: colores de las franjas · gap: el color de lo que queda
  // entre franjas (papel, o la tinta negra del fondo). SOL y HORIZONTE devuelven su disco: la foto,
  // si la lleva, va dentro del sol.
  const art = {
    // Franjas rectas en diagonal: entran por el canto derecho y bajan hacia la izquierda.
    DIAGONAL(ctx, R, L, cols) {
      const a = L.angulo * Math.PI / 180, dx = -Math.cos(a), dy = Math.sin(a), nx = Math.sin(a), ny = Math.cos(a);
      const bw = L.banda * R.w, ox = R.x + R.w * L.ancla[0], oy = R.y + R.h * L.ancla[1], far = (R.w + R.h) * 2;
      cols.forEach((c, k) => {
        const ax = ox + nx * bw * k, ay = oy + ny * bw * k, bx = ax + nx * bw * 1.01, by = ay + ny * bw * 1.01;
        ctx.fillStyle = rgb(c);
        ctx.beginPath();
        ctx.moveTo(ax - dx * far, ay - dy * far); ctx.lineTo(ax + dx * far, ay + dy * far);
        ctx.lineTo(bx + dx * far, by + dy * far); ctx.lineTo(bx - dx * far, by - dy * far);
        ctx.fill();
      });
      return null;
    },
    // Franjas que suben desde abajo y doblan hacia la derecha en un codo redondo.
    CURVA(ctx, R, L, cols) {
      const A = box(R, L.art), n = cols.length, bw = L.banda * R.w * 0.8;
      const x0 = A.x + A.w * L.curva[0], yt = A.y + A.h * L.curva[1], r0 = bw * 0.9, cx = x0 + n * bw + r0;
      const bottom = R.y + R.h * 1.05, right = R.x + R.w * 1.05;
      cols.forEach((c, k) => {
        const outer = r0 + (n - k) * bw, inner = r0 + (n - k - 1) * bw - bw * 0.01;
        ctx.fillStyle = rgb(c);
        ctx.beginPath();
        ctx.moveTo(cx - outer, bottom); ctx.lineTo(cx - outer, yt);
        ctx.arc(cx, yt, outer, Math.PI, Math.PI * 1.5);
        ctx.lineTo(right, yt - outer); ctx.lineTo(right, yt - inner);
        ctx.arc(cx, yt, inner, Math.PI * 1.5, Math.PI, true);
        ctx.lineTo(cx - inner, bottom);
        ctx.closePath();
        ctx.fill();
      });
      return null;
    },
    // Barras horizontales en escalera (cada una más larga que la de arriba), con la punta en bisel.
    ESCALON(ctx, R, L, cols) {
      const n = cols.length, bw = L.banda * R.w * 0.62, gap = bw * 0.45, right = R.x + R.w * 1.05;
      const [fx, fy, fend] = L.escalon, step = (fx - fend) / Math.max(1, n - 1);
      cols.forEach((c, k) => {
        const y = R.y + R.h * fy + k * (bw + gap), x = R.x + R.w * (fx - k * step);
        ctx.fillStyle = rgb(c);
        ctx.beginPath();
        ctx.moveTo(x + bw, y); ctx.lineTo(right, y); ctx.lineTo(right, y + bw); ctx.lineTo(x, y + bw);
        ctx.closePath();
        ctx.fill();
      });
      return null;
    },
    // Sol de franjas: el disco en bandas de color, cortado por rayas que engordan hacia abajo.
    SOL(ctx, R, L, cols, photo, gap, p) {
      const s = sunOf(p, R, L);
      if (!photo) sun(ctx, s, cols, gap);
      return s;
    },
    // Horizonte: el sol de franjas se pone detrás de dos cordilleras; abajo, su reflejo en el agua.
    HORIZONTE(ctx, R, L, cols, photo, gap, p) {
      const s = sunOf(p, R, L), r = s.r, hz = s.hz;
      if (!photo) {
        ctx.save();
        ctx.beginPath(); ctx.rect(R.x - R.w, R.y - R.h, R.w * 3, hz - (R.y - R.h)); ctx.clip();
        sun(ctx, s, cols, gap);
        ctx.restore();
      }
      for (let i = 0; i < 4; i++) {
        const y = hz + r * (0.16 + i * 0.17), half = r * (0.92 - i * 0.2);
        ctx.fillStyle = rgb(cols[Math.min(cols.length - 1, i + 1)]);
        ctx.fillRect(s.cx - half, y, half * 2, r * (0.07 - i * 0.01));
      }
      return s;
    },
    // Espacio: campo de estrellas, un planeta con su limbo encendido (sombreado en trama, como lo
    // imprime la tinta), una luna, y el arcoíris como un rayo que sale del limbo con su destello.
    ESPACIO(ctx, R, L, cols, photo, gap, p) {
      const E = L.espacio, u = Math.min(R.w, R.h) / 100, s = (p.seed ^ 0x1f83d9ab) >>> 0;
      stars(ctx, R, u, s, 1);
      const pl = planetOf(R, L);
      if (!photo) planet(ctx, pl, cols, u, s);
      // la luna
      const mo = { cx: R.x + R.w * E.luna[0], cy: R.y + R.h * E.luna[1], r: R.w * E.luna[2] };
      planet(ctx, mo, [[200, 196, 186], [236, 232, 220]], u, s + 9, true);
      // el rayo: franjas finas con su halo, y el destello donde nace
      const [x0, y0, x1, y1] = E.rayo, ax = R.x + R.w * x0, ay = R.y + R.h * y0, bx = R.x + R.w * x1, by = R.y + R.h * y1;
      const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux;
      const bw = R.w * (L === LAYOUT.HORIZONTAL ? 0.016 : 0.032), n = cols.length, half = (n * bw) / 2;
      const halo = ctx.createLinearGradient(ax + nx * half * 3, ay + ny * half * 3, ax - nx * half * 3, ay - ny * half * 3);
      halo.addColorStop(0, 'rgba(255,250,235,0)'); halo.addColorStop(0.5, 'rgba(255,250,235,.22)'); halo.addColorStop(1, 'rgba(255,250,235,0)');
      ctx.fillStyle = halo;
      quad(ctx, ax, ay, bx, by, nx, ny, half * 3, half * 3);
      cols.forEach((c, k) => {
        ctx.fillStyle = rgb(c);
        const o0 = -half + k * bw;
        ctx.beginPath();
        ctx.moveTo(ax + nx * o0 * 0.15, ay + ny * o0 * 0.15); ctx.lineTo(bx + nx * o0, by + ny * o0);
        ctx.lineTo(bx + nx * (o0 + bw * 1.02), by + ny * (o0 + bw * 1.02)); ctx.lineTo(ax + nx * (o0 + bw) * 0.15, ay + ny * (o0 + bw) * 0.15);
        ctx.closePath(); ctx.fill();
      });
      sparkle(ctx, ax, ay, u * 9, u);
      return pl;
    },
    // Prisma: el rayo blanco entra por la izquierda y sale abierto en franjas hacia el canto.
    PRISMA(ctx, R, L, cols, photo, gap, p) {
      const u = Math.min(R.w, R.h) / 100, s = (p.seed ^ 0x5be0cd19) >>> 0;
      stars(ctx, R, u, s, 0.45);
      const [fx, fy, fs] = L.prisma, cx = R.x + R.w * fx, cy = R.y + R.h * fy, side = R.w * fs;
      const T = [cx, cy - side * 0.577], BL = [cx - side / 2, cy + side * 0.289], BR = [cx + side / 2, cy + side * 0.289];
      const at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const inP = at(BL, T, 0.42), outP = at(BR, T, 0.5), n = cols.length;
      // el rayo de entrada, blanco, con su halo
      const sx = R.x - R.w * 0.05, sy = inP[1] + side * 0.42;
      ctx.strokeStyle = 'rgba(255,250,235,.25)'; ctx.lineWidth = R.w * 0.05; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(inP[0], inP[1]); ctx.stroke();
      ctx.strokeStyle = rgb([246, 240, 226]); ctx.lineWidth = R.w * 0.018;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(inP[0], inP[1]); ctx.stroke();
      // dentro del vidrio, la luz que lo cruza
      ctx.fillStyle = 'rgba(255,250,235,.16)';
      ctx.beginPath(); ctx.moveTo(inP[0], inP[1] - R.w * 0.01); ctx.lineTo(outP[0], outP[1] - R.w * 0.03); ctx.lineTo(outP[0], outP[1] + R.w * 0.03); ctx.lineTo(inP[0], inP[1] + R.w * 0.01); ctx.fill();
      // el abanico: cada franja nace en un tramo corto de la cara derecha y llega ancha al canto
      const right = R.x + R.w * 1.05, spread = R.h * 0.3, top = outP[1] - spread * 0.25;
      cols.forEach((c, k) => {
        const a0 = at(BR, T, 0.44 + 0.12 * k / n), a1 = at(BR, T, 0.44 + 0.12 * (k + 1) / n);
        ctx.fillStyle = rgb(c);
        ctx.beginPath();
        ctx.moveTo(a1[0], a1[1]); ctx.lineTo(right, top + spread * k / n); ctx.lineTo(right, top + spread * (k + 1) / n + 1); ctx.lineTo(a0[0], a0[1]);
        ctx.closePath(); ctx.fill();
      });
      // el vidrio: trama clara por dentro y el canto encendido
      const glass = new Path2D(); glass.moveTo(T[0], T[1]); glass.lineTo(BR[0], BR[1]); glass.lineTo(BL[0], BL[1]); glass.closePath();
      halftone(ctx, glass, { x: BL[0], y: T[1], w: side, h: BR[1] - T[1] }, (x, y) => 0.08 + 0.4 * Math.max(0, 1 - Math.hypot(x - inP[0], y - inP[1]) / side), [236, 232, 222], u * 0.7);
      ctx.strokeStyle = rgb([240, 234, 220]); ctx.lineWidth = u * 0.55; ctx.lineJoin = 'round';
      ctx.stroke(glass);
      sparkle(ctx, inP[0], inP[1], u * 5, u);
      return { cx, cy, r: side * 0.6 };
    },
  };
  // Un cuadrilátero a lo largo de un eje (de a a b), con medio ancho w0 al principio y w1 al final.
  function quad(ctx, ax, ay, bx, by, nx, ny, w0, w1) {
    ctx.beginPath();
    ctx.moveTo(ax + nx * w0, ay + ny * w0); ctx.lineTo(bx + nx * w1, by + ny * w1);
    ctx.lineTo(bx - nx * w1, by - ny * w1); ctx.lineTo(ax - nx * w0, ay - ny * w0);
    ctx.closePath(); ctx.fill();
  }
  // Trama de puntos a 45°: el degradado como lo imprime la tinta (cada punto, más grande con más tono).
  function halftone(ctx, clip, B, value, color, pitch) {
    const dots = new Path2D(), c = Math.SQRT1_2;
    const cx = B.x + B.w / 2, cy = B.y + B.h / 2, span = Math.hypot(B.w, B.h) / 2 + pitch;
    for (let i = -span; i <= span; i += pitch) for (let j = -span; j <= span; j += pitch) {
      const x = cx + (i - j) * c, y = cy + (i + j) * c;
      if (x < B.x - pitch || x > B.x + B.w + pitch || y < B.y - pitch || y > B.y + B.h + pitch) continue;
      const v = value(x, y);
      if (v <= 0.02) continue;
      const r = pitch * 0.64 * Math.sqrt(Math.min(1, v));
      dots.moveTo(x + r, y); dots.arc(x, y, r, 0, TAU);
    }
    ctx.save();
    ctx.clip(clip);
    ctx.fillStyle = rgb(color);
    ctx.fill(dots);
    ctx.restore();
  }
  // Estrellas: polvo fino de luz, unas pocas más grandes y alguna con destello.
  function stars(ctx, R, u, s, amount) {
    const n = Math.round(R.w * R.h / (u * u) * 0.11 * amount);
    const b = [new Path2D(), new Path2D(), new Path2D()];
    for (let i = 0; i < n; i++) {
      const x = R.x + H(i, 1, s) * R.w, y = R.y + H(i, 2, s) * R.h, r = u * (0.05 + 0.24 * Math.pow(H(i, 3, s), 5));
      const k = b[(H(i, 4, s) * 3) | 0];
      k.moveTo(x + r, y); k.arc(x, y, r, 0, TAU);
    }
    ctx.save();
    ctx.fillStyle = rgb([246, 242, 230]);
    [0.35, 0.62, 0.95].forEach((a, i) => { ctx.globalAlpha = a; ctx.fill(b[i]); });
    ctx.restore();
    const big = Math.round(4 * amount + 1);
    for (let i = 0; i < big; i++) sparkle(ctx, R.x + (0.1 + 0.8 * H(i, 7, s)) * R.w, R.y + (0.08 + 0.84 * H(i, 8, s)) * R.h, u * (1.6 + 2.6 * H(i, 9, s)), u);
  }
  // Destello de cuatro puntas con su resplandor.
  function sparkle(ctx, x, y, size, u) {
    ctx.save();
    const g = ctx.createRadialGradient(x, y, 0, x, y, size);
    g.addColorStop(0, 'rgba(255,252,240,.95)'); g.addColorStop(0.18, 'rgba(255,248,230,.45)'); g.addColorStop(1, 'rgba(255,248,230,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
    ctx.fillStyle = 'rgb(255,252,242)';
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const l = size * 1.4, w = Math.max(0.4, size * 0.07);
      ctx.beginPath();
      ctx.moveTo(x - dx * l, y - dy * l); ctx.lineTo(x + dy * w, y + dx * w); ctx.lineTo(x + dx * l, y + dy * l); ctx.lineTo(x - dy * w, y - dx * w);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // Un planeta (o la luna): disco oscuro, la luz que le llega de arriba a la derecha en trama de
  // puntos y el limbo encendido, con su halo de atmósfera.
  function planet(ctx, pl, cols, u, s, moon) {
    const { cx, cy, r } = pl, base = moon ? [96, 92, 86] : FlipSello.mix(cols[cols.length - 1], FIELD, 0.45), lit = moon ? cols[1] : cols[Math.min(1, cols.length - 1)];
    const body = disc(pl);
    if (!moon) {
      const glow = ctx.createRadialGradient(cx, cy, r * 0.96, cx, cy, r * 1.12);
      glow.addColorStop(0, rgb(cols[0], 0.55)); glow.addColorStop(1, rgb(cols[0], 0));
      ctx.fillStyle = glow;
      ctx.fillRect(cx - r * 1.15, cy - r * 1.15, r * 2.3, r * 2.3);
    }
    ctx.fillStyle = rgb(base);
    ctx.fill(body);
    const Lx = 0.62, Ly = -0.6, Lz = 0.5;
    halftone(ctx, body, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }, (x, y) => {
      const nx = (x - cx) / r, ny = (y - cy) / r, q = 1 - nx * nx - ny * ny;
      if (q < 0) return 0;
      const v = nx * Lx + ny * Ly + Math.sqrt(q) * Lz;
      return Math.pow(Math.max(0, v), 1.4) * (moon ? 1.1 : 0.95) + (moon ? 0.05 : 0) + (FlipSello.fbm(x / u / 6, y / u / 6, s) - 0.5) * 0.25;
    }, lit, Math.max(u * 0.75, r / 34));
    // el limbo encendido, solo del lado de la luz
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgb(moon ? [246, 242, 232] : FlipSello.mix(cols[0], [255, 255, 255], 0.55));
    ctx.lineWidth = moon ? u * 0.25 : u * 0.55;
    ctx.beginPath(); ctx.arc(cx, cy, r - ctx.lineWidth / 2, -Math.PI * 0.85, Math.PI * 0.12); ctx.stroke();
    ctx.restore();
  }
  function planetOf(R, L) { const P = L.espacio.planeta; return { cx: R.x + R.w * P[0], cy: R.y + R.h * P[1], r: R.w * P[2] }; }
  // Dónde queda el sol de SOL y de HORIZONTE (sin pintarlo): la ventana de la foto se corta antes.
  function sunOf(p, R, L) {
    if (p.plantilla === 'SOL') return { cx: R.x + R.w * L.sol[0], cy: R.y + R.h * L.sol[1], r: R.w * L.sol[2] };
    if (p.plantilla === 'ESPACIO') return planetOf(R, L);
    const A = box(R, L.horizonte), r = Math.min(A.w * 0.3, A.h * 0.42), hz = A.y + A.h * 0.62;
    return { cx: A.x + A.w * 0.55, cy: hz - r * 0.15, r, hz };
  }
  function box(R, f) { return { x: R.x + R.w * f[0], y: R.y + R.h * f[1], w: R.w * (f[2] - f[0]), h: R.h * (f[3] - f[1]) }; }
  function disc(s) { const p = new Path2D(); p.arc(s.cx, s.cy, s.r, 0, TAU); return p; }
  // El sol: bandas de color de arriba abajo y las rayas del corte en la mitad de abajo.
  function sun(ctx, s, cols, gap) {
    const n = cols.length, { cx, cy, r } = s;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
    cols.forEach((c, k) => { ctx.fillStyle = rgb(c); ctx.fillRect(cx - r, cy - r + (2 * r * k) / n, 2 * r, (2 * r) / n + 1); });
    ctx.restore();
    sunGaps(ctx, s, gap);
  }
  function sunGaps(ctx, s, gap) {
    const { cx, cy, r } = s;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.01, 0, TAU); ctx.clip();
    ctx.fillStyle = rgb(gap);
    for (let j = 0; j < 6; j++) ctx.fillRect(cx - r * 1.1, cy + r * (0.04 + j * 0.16), r * 2.2, r * (0.022 + j * 0.02));
    ctx.restore();
  }
  // El horizonte con profundidad: tres planos de montes (el de atrás, claro y en trama, como si lo
  // velara el aire; el del medio, en su tono; el de delante, oscuro) y el río que baja serpenteando.
  function ridges(ctx, R, L, s, color, river, back, u) {
    const A = box(R, L.horizonte), hz = s.hz, seed = 0x51ed27;
    const range = (from, to, peak, salt, base, steps) => {
      const path = new Path2D();
      path.moveTo(from, base + 1);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, env = Math.pow(Math.sin(t * Math.PI), 0.7);
        const jag = (i % 2 ? 0.55 : 1) * (0.55 + 0.45 * H(i, salt, seed));
        path.lineTo(from + (to - from) * t, base - peak * env * jag);
      }
      path.lineTo(to, base + 1); path.closePath();
      return path;
    };
    const far = FlipSello.mix(color, back, 0.5), mid = FlipSello.mix(color, back, 0.22);
    // atrás: una cordillera larga, clara, con trama que se aclara hacia las cumbres
    const p1 = range(A.x - A.w * 0.1, s.cx - s.r * 0.55, A.h * 0.36, 7, hz + A.h * 0.01, 12);
    p1.addPath(range(s.cx + s.r * 0.5, A.x + A.w * 1.1, A.h * 0.32, 17, hz + A.h * 0.01, 12));
    ctx.fillStyle = rgb(far); ctx.fill(p1);
    halftone(ctx, p1, { x: A.x - A.w * 0.1, y: hz - A.h * 0.38, w: A.w * 1.2, h: A.h * 0.4 }, (x, y) => Math.max(0, (hz - y) / (A.h * 0.36) - 0.25) * 0.5, back, u * 0.75);
    // en medio: dos, en su tono
    ctx.fillStyle = rgb(mid);
    ctx.fill(range(A.x - A.w * 0.06, s.cx - s.r * 0.05, A.h * 0.24, 3, hz + A.h * 0.06, 14));
    ctx.fill(range(s.cx + s.r * 0.15, A.x + A.w * 1.06, A.h * 0.2, 5, hz + A.h * 0.07, 12));
    // delante: lomas oscuras y el suelo
    ctx.fillStyle = rgb(color);
    ctx.fill(range(A.x - A.w * 0.1, A.x + A.w * 0.52, A.h * 0.12, 11, hz + A.h * 0.17, 9));
    ctx.fill(range(A.x + A.w * 0.46, A.x + A.w * 1.1, A.h * 0.1, 13, hz + A.h * 0.18, 9));
    ctx.fillRect(A.x - A.w * 0.08, hz + A.h * 0.16, A.w * 1.2, A.y + A.h - hz - A.h * 0.16);
    // el río
    ctx.fillStyle = rgb(river);
    ctx.beginPath();
    const bx = s.cx, by = A.y + A.h * 1.04, top = hz + A.h * 0.07;
    ctx.moveTo(bx - A.w * 0.2, by);
    ctx.bezierCurveTo(bx + A.w * 0.34, by - A.h * 0.14, bx - A.w * 0.42, top + A.h * 0.12, bx - A.w * 0.01, top);
    ctx.lineTo(bx + A.w * 0.035, top);
    ctx.bezierCurveTo(bx - A.w * 0.28, top + A.h * 0.12, bx + A.w * 0.46, by - A.h * 0.12, bx + A.w * 0.1, by);
    ctx.closePath(); ctx.fill();
  }

  // ── Lo impreso ──────────────────────────────────────────────────────────────────────────
  // El papel, el fondo negro (si lo lleva), el hueco de la foto, la plancha de color (corrida de
  // registro) y la plancha negra con la letra. Devuelve la ventana de la foto (o null).
  function print(ctx, R, p, u, plate) {
    // (ESPACIO y PRISMA van siempre en tinta negra: son de noche)
    const L = LAYOUT[p.formato], cols = colorsOf(p), dark = p.papel === 'NEGRO' || p.plantilla === 'ESPACIO' || p.plantilla === 'PRISMA', photo = p.foto === 'SI';
    const key = dark ? PAPER : INK, gap = dark ? FIELD : PAPER;
    const X = f => R.x + R.w * f, Y = f => R.y + R.h * f, F = f => R.h * f;
    const pm = 4.4 * u, P = { x: R.x + pm, y: R.y + pm, w: R.w - 2 * pm, h: R.h - 2 * pm };
    if (!plate) {
      ctx.fillStyle = rgb(PAPER);
      ctx.fillRect(R.x - u, R.y - u, R.w + 2 * u, R.h + 2 * u);
    }
    // el fondo de tinta negra, con el canto comido
    let field = null;
    if (dark) {
      field = new Path2D();
      const pts = [], step = 0.6 * u, s = p.seed >>> 0;
      const edge = (ax, ay, bx, by, nx, ny, salt) => {
        const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / step));
        for (let i = 0; i < n; i++) { const t = i / n, j = (FlipSello.fbm(i * 0.21, salt, s) - 0.5) * 0.9 * u + (H(i, salt, s) - 0.5) * 0.25 * u; pts.push([ax + (bx - ax) * t + nx * j, ay + (by - ay) * t + ny * j]); }
      };
      edge(P.x, P.y, P.x + P.w, P.y, 0, 1, 1); edge(P.x + P.w, P.y, P.x + P.w, P.y + P.h, -1, 0, 2);
      edge(P.x + P.w, P.y + P.h, P.x, P.y + P.h, 0, -1, 3); edge(P.x, P.y + P.h, P.x, P.y, 1, 0, 4);
      pts.forEach(([x, y], i) => i ? field.lineTo(x, y) : field.moveTo(x, y));
      field.closePath();
      if (!plate) { ctx.fillStyle = rgb(FIELD); ctx.fill(field); }
    }
    const round = p.plantilla === 'SOL' || p.plantilla === 'HORIZONTE' || p.plantilla === 'ESPACIO';
    const free = round || p.plantilla === 'PRISMA';
    // la ventana de la foto: hueco en lo impreso (la imagen entra por debajo en cada cuadro). En el sol,
    // el disco; con fondo negro, todo el fondo; en papel, un recuadro con su filete. Se corta antes de
    // las franjas: van por encima de la foto, como impresas sobre ella.
    // (en papel, el recuadro va encima de las franjas, como una foto pegada: se corta después)
    let win = null, frame = null, s = round ? sunOf(p, R, L) : null;
    // (estampillas: p.ventana elige dónde; AUTO es lo de siempre: el disco, el fondo negro o el recuadro)
    let where = p.ventana === 'RECUADRO' || p.ventana === 'FONDO' || p.ventana === 'DISCO' ? p.ventana : round ? 'DISCO' : dark ? 'FONDO' : 'RECUADRO';
    if (where === 'DISCO' && !round) where = 'RECUADRO';
    const boxed = photo && where === 'RECUADRO', inDisc = photo && where === 'DISCO';
    if (photo) {
      if (where === 'DISCO') { win = disc(s); frame = { x: s.cx - s.r, y: s.cy - s.r, w: 2 * s.r, h: 2 * s.r }; }
      else if (where === 'FONDO') { win = dark ? field : (() => { const q = new Path2D(); q.rect(P.x, P.y, P.w, P.h); return q; })(); frame = P; }
      else { frame = box(R, L.foto); win = new Path2D(); win.rect(frame.x, frame.y, frame.w, frame.h); }
      if (!plate && !boxed) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fill(win); ctx.restore(); }
    }
    const image = win ? { path: win, box: frame, where } : null;
    if (plate === 'campo') return { field, window: image };
    const ink = plate === 'llave' ? [255, 0, 0] : key;
    if (plate !== 'llave') {
      // plancha de color, con el registro corrido; las franjas no pasan por la marca ni salen del margen
      ctx.save();
      ctx.translate(0.3 * u, 0.22 * u);
      ctx.save();
      const clip = new Path2D(), A = free ? { x: P.x, y: P.y, w: P.w, h: P.h } : box(R, L.art);
      const left = Math.max(A.x, P.x), top = Math.max(A.y, P.y), bottom = P.y + P.h, right = R.x + R.w * 1.05;
      clip.rect(left, top, right - left, bottom - top);
      if (L.cut && !free) {
        const C = box(R, L.cut), cx1 = Math.min(right, C.x + C.w), cy0 = Math.max(top, C.y);
        clip.rect(left, cy0, cx1 - left, bottom - cy0);
      }
      ctx.clip(clip, 'evenodd');
      art[p.plantilla](ctx, R, L, cols, inDisc, gap, p);
      ctx.restore();
      if (L.chips) {
        const [cx, cy, cw, ch, pila] = L.chips;
        cols.forEach((c, k) => {
          ctx.fillStyle = rgb(c);
          if (pila) ctx.fillRect(X(cx), Y(cy) + k * F(ch) * 1.35, R.w * cw, F(ch));
          else ctx.fillRect(X(cx) + k * R.w * cw * 1.24, Y(cy), R.w * cw, F(ch));
        });
      }
      ctx.restore();
    }
    if (boxed) {
      if (plate !== 'llave') {
        if (plate) ctx.clearRect(frame.x - 1.6 * u, frame.y - 1.6 * u, frame.w + 3.2 * u, frame.h + 3.2 * u);
        else {
          ctx.fillStyle = rgb(PAPER);
          ctx.fillRect(frame.x - 1.6 * u, frame.y - 1.6 * u, frame.w + 3.2 * u, frame.h + 3.2 * u);
        }
        ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fill(win); ctx.restore();
      }
      if (plate !== 'color') {
        ctx.strokeStyle = rgb(ink); ctx.lineWidth = 0.35 * u;
        ctx.strokeRect(frame.x - 0.6 * u, frame.y - 0.6 * u, frame.w + 1.2 * u, frame.h + 1.2 * u);
      }
    }
    // con la foto en el sol, las rayas del corte van encima de la foto
    if (plate !== 'llave' && inDisc && p.plantilla !== 'ESPACIO') {
      if (p.plantilla === 'HORIZONTE') { ctx.save(); ctx.beginPath(); ctx.rect(R.x - R.w, R.y - R.h, R.w * 3, s.hz - (R.y - R.h)); ctx.clip(); sunGaps(ctx, s, gap); ctx.restore(); }
      else sunGaps(ctx, s, gap);
    }
    // plancha negra: cordilleras, reglas, letra, marca
    if (plate !== 'llave' && p.plantilla === 'HORIZONTE') ridges(ctx, R, L, s, dark ? [30, 66, 60] : [22, 52, 46], dark ? [196, 186, 164] : PAPER, dark ? [110, 160, 142] : PAPER, u);
    if (plate === 'color') return image;
    if (L.regla) { ctx.fillStyle = rgb(ink); ctx.fillRect(X(L.regla[0]), Y(L.regla[1]), R.w * L.regla[2], F(L.regla[3])); }
    if (L.regla2) { ctx.fillStyle = rgb(ink); ctx.fillRect(X(L.regla2[0]), Y(L.regla2[1]), R.w * L.regla2[2], F(L.regla2[3])); }
    const [nx, ny, nmax, nw] = L.nombre;
    headline(ctx, p.nombre, X(nx), Y(ny), F(nmax), R.w * nw, ink);
    const [mx, my, mmax, mw] = L.numero;
    headline(ctx, p.numero, X(mx), Y(my), F(mmax), R.w * mw, ink);
    const [ax, ay, as, astep] = L.arriba;
    lines(ctx, p.arriba, X(ax), Y(ay), F(as), F(astep), ink, { maxW: R.w * 0.5 });
    const [rx, ry, rs, rstep] = L.renglones;
    lines(ctx, p.renglones, X(rx), Y(ry), F(rs), F(rstep), ink, { maxW: R.w * 0.5 });
    const [vx, vy, vs] = L.valor;
    value(ctx, p.valor, p.anio, X(vx), Y(vy), F(vs), ink);
    const [kx, ky, kw] = L.marca;
    mark(ctx, X(kx), Y(ky), R.w * kw, ink, u);
    const [lx, ly, ls, lstep] = L.lema;
    const [qx, qy] = p.plantilla === 'CURVA' && L.lemaCurva ? L.lemaCurva : [lx, ly];
    lines(ctx, p.lema, X(qx), Y(qy), F(ls), F(lstep), ink, { maxW: R.w * 0.36 });
    return image;
  }

  // ── Armar y pintar ──────────────────────────────────────────────────────────────────────
  const objects = FlipSello.cache(3);
  let last = null, typing = 0;
  const stats = { frames: 0, builds: 0, ms: 0, msAvg: 0 };
  function keyOf(p, W, Hh) {
    return [W, Hh, p.plantilla, p.formato, p.papel, p.paleta, (p.colores || []).join(','), p.foto, p.mesa, p.borde, p.matasellos,
      p.desgaste, p.nombre, p.numero, p.valor, p.anio, p.arriba, p.renglones, p.lema, p.seed, p.ventana].join('|');
  }
  // (estampillas: rect, el sello en otro sitio del cuadro —un pliego—; o, la mesa, el dentado y el canto)
  function postmarkOf(p, R, u) {
    if (p.matasellos !== 'SI') return null;
    const [kind, fx, fy, size] = p.plantilla === 'SOL' && p.formato === 'VERTICAL' ? ['ondas', 0.62, 0.21, 6.5] : LAYOUT[p.formato].post;
    return { kind, x: R.x + R.w * fx + (kind === 'arcos' ? 1.2 * u : 0), y: R.y + R.h * fy + (kind === 'arcos' ? 1.2 * u : 0), size, angle: kind === 'ondas' ? -0.12 : 0 };
  }
  function build(W, Hh, p, rect, ov) {
    const R = rect || geometry(W, Hh, p.formato), u = Math.min(R.w, R.h) / 100, wear = p.desgaste / 100;
    let win = null;
    const o = {
      seed: p.seed, u, wear, age: 0.22 + 0.78 * wear, perf: p.borde === 'DIENTES', mesa: p.mesa === 'NEGRA' ? 'solid' : 'clear',
      surface: MESA, paper: PAPER, edge: true,
      print: ctx => { win = print(ctx, R, p, u); },
    };
    if (ov) Object.assign(o, ov);
    if (p.matasellos === 'SI') o.postmark = postmarkOf(p, R, u);
    stats.builds++;
    const item = FlipSello.build(W, Hh, R, o);
    item.window = win; item.R = R;
    return item;
  }
  // Imagen a cubrir un rectángulo (recorta lo que sobra, no estira).
  function cover(ctx, src, x, y, w, h) {
    const sw = src.width, sh = src.height;
    if (!sw || !sh) return;
    const k = Math.max(w / sw, h / sh), dw = sw * k, dh = sh * k;
    ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  // Un cuadro: src es la imagen de entrada de la capa; ctx, la tela de salida (de la misma medida).
  function render(src, ctx, params) {
    const t0 = performance.now();
    const p = clamp(params);
    const W = ctx.canvas.width, Hh = ctx.canvas.height, key = keyOf(p, W, Hh);
    // (mientras se escribe o se arrastra un mando del panel, la vista no se rehace en cada tecla: sigue
    //  con la última hasta que pasan 250 ms sin rehacer. Fuera de eso —y en las tomas— siempre al día.)
    let item;
    const now = performance.now();
    if (now < typing && last && last.key !== key && last.W === W && last.H === Hh && !objects.has(key) && objects.has(last.key) && now - last.at < 250) item = last.item;
    else item = objects.get(key, () => { const made = build(W, Hh, p); last = { key, item: made, W, H: Hh, at: performance.now() }; return made; });
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    // (debajo, siempre algo opaco: el canto del papel deja pasar lo de abajo en sus puntos a medias)
    if (p.mesa === 'IMAGEN' && src) cover(ctx, src, 0, 0, W, Hh);
    else { ctx.fillStyle = p.mesa === 'IMAGEN' ? '#000' : rgb(MESA); ctx.fillRect(0, 0, W, Hh); }
    const xf = params && params.xf && typeof params.xf === 'object' ? params.xf : null;   // estudio: la estampilla movida (abajo)
    if (xf) estudioXf(ctx, item.R, W, Hh, xf);                                            // estudio: la foto impresa va con ella
    if (p.foto === 'SI' && item.window && src && p.impresion === 'TINTAS' && window.flipEstampilla) flipEstampilla.printLabel(ctx, src, p, item.window, true);   // estampillas
    else if (p.foto === 'SI' && item.window && src) {
      // la foto impresa: la imagen, entibiada hacia el papel, dentro de su ventana
      const B = item.window.box;
      ctx.save();
      ctx.clip(item.window.path);
      cover(ctx, src, B.x, B.y, B.w, B.h);
      // (sobre el fondo negro, más oscura: la letra crema se tiene que leer encima)
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = rgb(p.papel === 'NEGRO' && p.plantilla !== 'SOL' && p.plantilla !== 'HORIZONTE' ? [150, 138, 126] : [248, 238, 220]);
      ctx.fillRect(B.x, B.y, B.w, B.h);
      ctx.restore();
    }
    ctx.restore();
    if (xf) { ctx.save(); estudioXf(ctx, item.R, W, Hh, xf); }   // estudio
    FlipSello.compose(ctx, item, W, Hh);
    if (xf) ctx.restore();                                       // estudio
    const ms = performance.now() - t0;
    stats.frames++; stats.ms = ms; stats.msAvg = stats.msAvg ? stats.msAvg * 0.9 + ms * 0.1 : ms;
  }
  // estudio: ESTUDIO mueve, escala y gira la estampilla con los dedos (params.xf = { x, y, s, r }: corrimiento
  // del centro en fracciones del cuadro, escala y giro en radianes). Sin xf todo sale exactamente como antes.
  function estudioXf(ctx, R, W, Hh, xf) {
    const s = Math.max(0.1, Math.min(3, +xf.s || 1)), cx = R.x + R.w / 2, cy = R.y + R.h / 2;
    ctx.translate(cx + (+xf.x || 0) * W, cy + (+xf.y || 0) * Hh); ctx.rotate(+xf.r || 0); ctx.scale(s, s); ctx.translate(-cx, -cy);
  }

  // ── Estampillas (laboratorio): un sello en un rectángulo cualquiera del cuadro ─────────────────
  // Para los pliegos: cada sello se arma en su propia tela (de su medida, no la del cuadro) y se pone en
  // su sitio; la foto entra por su ventana. ov: { perf, mesa, edge } para los sellos pegados de una hoja.
  const stamps = FlipSello.cache(12);
  function drawStamp(ctx, src, params, R, ov, live, mirror) {
    const p = clamp(params), pad = Math.ceil(0.06 * Math.min(R.w, R.h)), w = Math.ceil(R.w + 2 * pad), h = Math.ceil(R.h + 2 * pad);
    const local = { x: pad, y: pad, w: R.w, h: R.h };
    const key = keyOf(p, w, h) + '|' + R.w.toFixed(1) + 'x' + R.h.toFixed(1) + '|' + JSON.stringify(ov || {});
    const item = stamps.get(key, () => build(w, h, p, local, ov));
    ctx.save();
    ctx.translate(R.x - pad, R.y - pad);
    if (p.foto === 'SI' && item.window && src) {
      // (dentro del papel: el planeta o el sol que se salen del sello no pintan la mesa ni al vecino)
      ctx.save();
      if (item.shape) ctx.clip(item.shape.path);
      if (p.impresion === 'TINTAS' && window.flipEstampilla) flipEstampilla.printLabel(ctx, src, p, item.window, live, mirror);
      else { const B = item.window.box; ctx.clip(item.window.path); cover(ctx, src, B.x, B.y, B.w, B.h); }
      ctx.restore();
    }
    FlipSello.compose(ctx, item, w, h);
    ctx.restore();
    return item;
  }
  // Dónde está cada texto de un sello puesto en R (para tocarlo y escribir ahí mismo).
  function hitBoxes(params, R) {
    const p = clamp(params), L = LAYOUT[p.formato], X = f => R.x + R.w * f, Y = f => R.y + R.h * f, F = f => R.h * f;
    const block = (spec, lines, wFrac) => ({ x: X(spec[0]), y: Y(spec[1]) - F(spec[2]) * 0.9, w: R.w * wFrac, h: F(spec[3]) * (lines - 1) + F(spec[2]) * 1.1 });
    const [lx, ly] = p.plantilla === 'CURVA' && L.lemaCurva ? L.lemaCurva : [L.lema[0], L.lema[1]];
    return {
      nombre: { x: X(L.nombre[0]), y: Y(L.nombre[1]) - F(L.nombre[2]) * 0.78, w: R.w * L.nombre[3], h: F(L.nombre[2]) * 0.86 },
      numero: { x: X(L.numero[0]), y: Y(L.numero[1]) - F(L.numero[2]) * 0.78, w: R.w * L.numero[3], h: F(L.numero[2]) * 0.86 },
      valor: { x: X(L.valor[0]) - F(L.valor[2]) * 1.5, y: Y(L.valor[1]) - F(L.valor[2]) * 0.78, w: F(L.valor[2]) * 1.5, h: F(L.valor[2]) * 0.86 },
      anio: { x: X(L.valor[0]) - F(L.valor[2]) * 1.0, y: Y(L.valor[1]) + F(L.valor[2]) * 0.06, w: F(L.valor[2]) * 1.0, h: F(L.valor[2]) * 0.36 },
      arriba: block(L.arriba, 4, 0.5),
      renglones: block(L.renglones, 4, 0.5),
      lema: block([lx, ly, L.lema[2], L.lema[3]], 3, 0.36),
    };
  }

  // ── La capa en EDIT ─────────────────────────────────────────────────────────────────────
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function panelHtml(i, step) {
    const p = step.params = clamp(step.params);
    const pills = (group, list) => `<div class="edit-fam-panel etq-pills">` + list.map(([val, label]) =>
      `<button type="button" class="edit-fam-pill${p[group] === val ? ' active' : ''}" data-etq="${group}" data-val="${val}">${label}</button>`).join('') + `</div>`;
    const row = label => `<div class="edit-mini-row full"><span class="emr-lbl">${label}</span></div>`;
    const cols = colorsOf(p).map(c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''));
    const field = ([key, label, max, n]) => n > 1
      ? `<label class="etq-field"><span class="emr-lbl">${label}</span><textarea rows="${n}" maxlength="${max * n + n}" data-etq-text="${key}" spellcheck="false">${esc(p[key])}</textarea></label>`
      : `<label class="etq-field"><span class="emr-lbl">${label}</span><input type="text" maxlength="${max}" data-etq-text="${key}" value="${esc(p[key])}" spellcheck="false" autocomplete="off"></label>`;
    return `<div class="edit-ascii-panel edit-etq-panel" data-i="${i}">` +
      row('PLANTILLA') + pills('plantilla', OPCIONES.plantilla) +
      row('FORMATO') + pills('formato', OPCIONES.formato) +
      row('PAPEL') + pills('papel', OPCIONES.papel) +
      row('FRANJAS') + pills('paleta', Object.entries(PALETAS).map(([k, v]) => [k, v.label])) +
      `<div class="etq-swatches">` + cols.map((c, k) => `<input type="color" value="${c}" data-etq-color="${k}" aria-label="Franja ${k + 1}">`).join('') + `</div>` +
      row('FOTO') + pills('foto', OPCIONES.foto) +
      row('FONDO') + pills('mesa', OPCIONES.mesa) +
      row('BORDE') + pills('borde', OPCIONES.borde) +
      row('MATASELLOS') + pills('matasellos', OPCIONES.matasellos) +
      `<div class="edit-mini-row full"><span class="emr-lbl">DESGASTE</span><input type="range" data-etq-param="desgaste" min="0" max="100" step="1" value="${p.desgaste}"><span class="emr-val" data-etq-val="desgaste">${p.desgaste}</span></div>` +
      TEXTOS.map(field).join('') +
      `</div>`;
  }
  const STYLE = `
    .edit-etq-panel .etq-pills { margin-bottom:6px; }
    .edit-etq-panel .etq-field { display:flex; align-items:flex-start; gap:6px; margin:4px 0; }
    .edit-etq-panel .etq-field .emr-lbl { color:var(--paper); font-family:monospace; font-size:9px; letter-spacing:1px; min-width:72px; padding-top:13px; flex-shrink:0; }
    .edit-etq-panel .etq-field input, .edit-etq-panel .etq-field textarea { flex:1; min-width:0; min-height:40px; margin:0; padding:10px 8px;
      background:none; border:1px solid var(--dark); border-radius:0; color:var(--paper); font-family:monospace; font-size:11px; letter-spacing:1px; line-height:1.4; }
    .edit-etq-panel .etq-field textarea { resize:vertical; }
    .edit-etq-panel .etq-field :focus { outline:none; border-color:var(--paper); }
    .edit-etq-panel .etq-swatches { display:flex; gap:4px; margin:-2px 0 6px; }
    .edit-etq-panel .etq-swatches input { flex:1; min-width:0; height:40px; padding:3px; background:none; border:1px solid var(--dark); border-radius:0; cursor:pointer; }
  `;
  let styled = false;
  function ensureStyle() {
    if (styled) return;
    styled = true;
    const el = document.createElement('style');
    el.id = 'etiquetaStyle';
    el.textContent = STYLE;
    document.head.appendChild(el);
  }
  // Lo llama EDIT al pintar cada fila de capa: si es de ETIQUETA, su tecla de ajustes y, si está
  // abierta, su panel. También sincroniza la tecla «+ CAPA ETIQUETA».
  function decorate(row, list, step, i) {
    syncAdd();
    if (!step || step.engine !== 'etiqueta') return;
    ensureStyle();
    const open = typeof _editExpandedPanel !== 'undefined' && _editExpandedPanel && _editExpandedPanel.kind === 'etiqueta' && _editExpandedPanel.i === i;
    const cfg = document.createElement('button');
    cfg.type = 'button';
    cfg.className = 'edit-layer-cfg' + (open ? ' active' : '');
    cfg.dataset.etqToggle = String(i);
    cfg.title = 'ajustes';
    cfg.textContent = '⚙';
    const before = row.querySelector('.edit-layer-btn');
    row.insertBefore(cfg, before || null);
    if (open) list.insertAdjacentHTML('beforeend', panelHtml(i, step));
  }
  const refresh = () => { if (typeof window._editRefresh === 'function') window._editRefresh(); };
  const persist = () => { if (typeof window._editPersist === 'function') window._editPersist(); };
  function stepAt(el) {
    const panel = el.closest('.edit-etq-panel');
    const i = panel ? +panel.dataset.i : NaN;
    return typeof editSteps !== 'undefined' && editSteps[i] && editSteps[i].engine === 'etiqueta' ? editSteps[i] : null;
  }
  function syncAdd() {
    const add = document.getElementById('btnEditAddEtiqueta');
    if (add && typeof editSteps !== 'undefined' && typeof EDIT_MAX_LAYERS !== 'undefined') add.disabled = editSteps.length >= EDIT_MAX_LAYERS;
  }
  function wire() {
    const list = document.getElementById('editLayersList'), row = document.querySelector('#editHUD .edit-add-row');
    if (!list || !row || typeof editSteps === 'undefined') return false;
    if (!document.getElementById('btnEditAddEtiqueta')) {
      const add = document.createElement('button');
      add.className = 'edit-add-btn';
      add.id = 'btnEditAddEtiqueta';
      add.type = 'button';
      add.textContent = '+ CAPA ETIQUETA';
      row.appendChild(add);
      add.addEventListener('click', () => {
        if (editSteps.length >= EDIT_MAX_LAYERS) return;
        const step = { engine: 'etiqueta', on: true, params: defaults() };
        editSteps.push(step);
        _editExpandedPanel = { i: editSteps.length - 1, kind: 'etiqueta' };
        refresh();
      });
    }
    list.addEventListener('click', event => {
      const toggle = event.target.closest('[data-etq-toggle]');
      if (toggle) {
        const i = +toggle.dataset.etqToggle;
        _editExpandedPanel = _editExpandedPanel && _editExpandedPanel.kind === 'etiqueta' && _editExpandedPanel.i === i ? null : { i, kind: 'etiqueta' };
        refresh();
        return;
      }
      const pill = event.target.closest('[data-etq]');
      if (!pill) return;
      const step = stepAt(pill);
      if (!step) return;
      const group = pill.dataset.etq, val = pill.dataset.val;
      step.params = clamp(Object.assign({}, step.params, { [group]: val }, group === 'paleta' ? { colores: null } : null));
      refresh();
    });
    list.addEventListener('input', event => {
      const el = event.target;
      const step = el.closest && stepAt(el);
      if (!step) return;
      const p = Object.assign({}, step.params);
      if (el.dataset.etqParam) {
        p[el.dataset.etqParam] = +el.value;
        const shown = list.querySelector(`[data-etq-val="${el.dataset.etqParam}"]`);
        if (shown) shown.textContent = el.value;
      } else if (el.dataset.etqText) {
        p[el.dataset.etqText] = el.value;
      } else if (el.dataset.etqColor) {
        const cols = (p.colores || PALETAS[p.paleta].c).slice();
        cols[+el.dataset.etqColor] = el.value;
        p.colores = cols;
      } else return;
      typing = performance.now() + 300;
      step.params = clamp(p);
      persist();
    });
    syncAdd();
    return true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire, { once: true });
  else setTimeout(wire, 0);
  // La capa, en la lista de motores de ESTUDIO (EDIT y lo que use la misma cadena).
  function register() {
    if (typeof FLIP_STEP_ENGINES === 'undefined' || FLIP_STEP_ENGINES.etiqueta) return;
    FLIP_STEP_ENGINES.etiqueta = { label: 'ETIQUETA', renderStep(src, ctx, params) { render(src, ctx, params); } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', register, { once: true });
  else register();

  window.flipEtiqueta = {
    defaults, clamp, render, decorate, panelHtml, geometry, build, drawStamp, hitBoxes,
    planchas: { print, postmarkOf }, formatos: () => Object.assign({}, FORMATOS),
    plantillas: () => OPCIONES.plantilla.map(o => o.slice()), textos: () => TEXTOS.map(t => t.slice()),
    paletas: () => JSON.parse(JSON.stringify(PALETAS)),
    layout: formato => LAYOUT[formato],
    release: () => { objects.release(); stamps.release(); },
    state: () => ({ ...stats, cached: objects.size }),
    // Las piezas de la imprenta, para las estampillas de cámara de PRINT (estampilla.js): la letra, las
    // franjas, el sol, la marca y los colores. (Las mismas: lo que cambie aquí cambia allá.)
    kit: { text, lines, value, headline, mark, art, box, sun, sunGaps, stars, sparkle, halftone, ridges, hexRgb,
      INK, FIELD, PAPER, PALETAS },
  };
})();
