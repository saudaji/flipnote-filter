// Pintores de TRAZO. El anfitrión puede proporcionar el tipo de lienzo y la matriz.
const flipPinceles = (() => {
  'use strict';
  const LOOP = 2400;              // ms de una vuelta de la animación
  const UNIT = 400;               // el lado corto del cuadro, en unidades
  const TAU = Math.PI * 2;
  const COLORS = [
    ['verde', '#29ff58'], ['lima', '#c6ff1f'], ['amarillo', '#ffd20a'], ['naranja', '#ff7417'], ['rojo', '#ff1e3c'],
    ['rosa', '#ff2ec8'], ['violeta', '#9a3cff'], ['azul', '#2e5cff'], ['cian', '#1fe2ff'], ['blanco', '#f3f1e4'],
  ];
  // El tono hermano de cada color (en grados): las manchas funden dos, los hilos se corren hacia él.
  const TWIN = [52, -40, -24, -20, -40, -40, 40, -40, -50, 0];
  // Los cuadritos de una fila recorren estos grados (ocho pasos por vuelta).
  const RAMP = [0, 20, 40, 60, 80, 60, 40, 20];
  const GRID = 260;

  function matriz(alterna = false) {
    const m = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      let v = 0, xx = x, yy = y ^ x;
      for (let bit = 0; bit < 3; bit++) {
        v = (v << 2) | ((yy & 1) << 1) | ((alterna ? xx : yy ^ xx) & 1);
        xx >>= 1; yy >>= 1;
      }
      m[y * 8 + x] = Math.round(v * 255 / 63);
    }
    return m;
  }

  function crea({ lienzo = () => new OffscreenCanvas(1, 1), bayer: BAYER = matriz() } = {}) {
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
    const tintas = new Map();
    function color(hex) {
      const valor = typeof hex === 'string' ? hex.toLowerCase() : hex;
      const i = COLORS.findIndex(([, tono]) => tono === valor);
      return i >= 0 ? i : valor;
    }
    function tinta(c) {
      if (typeof c === 'number') return { hsl: HSL[c] || HSL[0], gemelo: TWIN[c] };
      if (!tintas.has(c)) {
        const hsl = rgbHsl(hexRgb(c));
        let proximo = 0, menor = Infinity;
        for (let i = 0; i < HSL.length - 1; i++) {
          const distancia = Math.abs(((hsl[0] - HSL[i][0] + 540) % 360) - 180);
          if (distancia < menor) { menor = distancia; proximo = i; }
        }
        if (tintas.size > 64) tintas.clear();
        tintas.set(c, { hsl, gemelo: hsl[1] ? TWIN[proximo] : 0 });
      }
      return tintas.get(c);
    }
    const hermano = c => typeof c === 'number' ? TWIN[c] : tinta(c).gemelo;
    // Un tono de la paleta: color c, girado dh grados, aclarado dl (−1…1).
    function tone(c, dh = 0, dl = 0) {
      const key = typeof c === 'number'
        ? c * 100000 + Math.round(dh + 360) * 100 + Math.round(dl * 40 + 50)
        : c + ':' + dh + ':' + dl;
      let v = tones.get(key);
      if (v) return v;
      const [h, s, l] = typeof c === 'number' ? HSL[c] || HSL[0] : tinta(c).hsl;
      const [r, g, b] = hslRgb(((h + dh) % 360 + 360) % 360, s, Math.max(0, Math.min(1, l + dl)));
      v = `rgb(${r},${g},${b})`;
      if (tones.size > 6000) tones.clear();
      tones.set(key, v);
      return v;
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
      if (!hermano(st.c) || (Math.abs(x1 - x0) < 1 && Math.abs(y1 - y0) < 1)) return tone(st.c, 0, dl);
      const gr = ctx.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, tone(st.c, 0, dl));
      gr.addColorStop(1, tone(st.c, hermano(st.c), dl));
      return gr;
    }

    // ── Lienzos de trabajo ──────────────────────────────────────────────────────
    const BUF = {};
    function buffer(slot, w, h, read) {
      let c = BUF[slot];
      if (!c) { c = BUF[slot] = lienzo(); c._x = c.getContext('2d', read ? { willReadFrequently: true } : undefined); }
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const x = c._x;
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      return c;
    }
    // Tras una foto grande, los lienzos de trabajo se sueltan.
    function release() { for (const c of Object.values(BUF)) if (c.width * c.height > 1 << 20) { c.width = c.height = 1; } }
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
      if (own) { H = lienzo(); H.width = hw; H.height = hh; H._x = H.getContext('2d'); }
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
    function own(w, h, read) { const c = lienzo(); c.width = w; c.height = h; c._x = c.getContext('2d', read ? { willReadFrequently: true } : undefined); return c; }

    // ── Pinceles ────────────────────────────────────────────────────────────────
    function toneRgb(c, dh = 0, dl = 0) { const [h, s, l] = typeof c === 'number' ? HSL[c] || HSL[0] : tinta(c).hsl; return hslRgb(((h + dh) % 360 + 360) % 360, s, Math.max(0, Math.min(1, l + dl))); }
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
      const c = g.c, gap = st.z > 5 ? 3 : 2, bb = bboxPx(q), twin = hermano(st.c);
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
      const nc = neonCells(st, q, g, k.boil), c = g.c, twin = hermano(st.c);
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
      const x0 = Math.max(g.limites?.[0] ?? 0, Math.floor((bb[0] - m) / p) * p), y0 = Math.max(g.limites?.[1] ?? 0, Math.floor((bb[1] - m) / p) * p);
      const x1 = Math.min(g.limites?.[2] ?? Math.ceil(g.W / p) * p, Math.ceil((bb[2] + m) / p) * p), y1 = Math.min(g.limites?.[3] ?? Math.ceil(g.H / p) * p, Math.ceil((bb[3] + m) / p) * p);
      if (x1 <= x0 || y1 <= y0) return (st._tr = { key, empty: true });
      const gw = (x1 - x0) / p, gh = (y1 - y0) / p;
      // 1 · la forma, una celda por píxel del dibujo, con sus dos tonos: el degradado y manchas del hermano
      const G = st.vivo ? buffer('tramaVivaForma', gw, gh, true) : own(gw, gh, true), gx = G._x;
      if (st.vivo) gx.clearRect(0, 0, gw, gh);
      gx.setTransform(1 / p, 0, 0, 1 / p, -x0 / p, -y0 / p);
      gx.fillStyle = gx.strokeStyle = sweep(gx, st, q, 0);
      trace(gx, q, st.f);
      if (st.f) gx.fill(); else { gx.lineWidth = lw; gx.lineCap = gx.lineJoin = 'round'; gx.stroke(); }
      if (hermano(st.c)) {
        gx.globalCompositeOperation = 'source-atop';
        const n = q.length >> 1, r0 = st.f ? size : lw * 1.4;
        for (let b = 0; b < 3; b++) {
          let cx, cy;
          if (st.f) { cx = bb[0] + (bb[2] - bb[0]) * (0.15 + 0.7 * hash(b, st.s + 3)); cy = bb[1] + (bb[3] - bb[1]) * (0.15 + 0.7 * hash(b, st.s + 4)); }
          else { const j = Math.floor(hash(b, st.s + 3) * n) * 2; cx = q[j]; cy = q[j + 1]; }
          const r = r0 * (0.22 + 0.2 * hash(b, st.s + 5)), gr = gx.createRadialGradient(cx, cy, 0, cx, cy, r), twin = tone(st.c, hermano(st.c) * (b === 1 ? -0.6 : 1), 0.04);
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
      const Hz = st.vivo ? buffer('tramaVivaHalo', gw, gh) : own(gw, gh), hz = Hz._x;
      if (st.vivo) hz.clearRect(0, 0, gw, gh);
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
      return (st._tr = { key, p, x0, y0, x1, y1, gw, gh, Hz, dens, rgb, lit, O: new Array(8), salt: st.s & 1023, vivo: st.vivo });
    }
    // El tramado ordenado de un paso (la matriz de DSI; el umbral tiembla un poco de paso a paso: el borde titila).
    function tramaDots(tr, step) {
      if (tr.O[step]) return tr.O[step];
      const { gw, gh, dens, rgb, p } = tr;
      const O = tr.vivo ? buffer('tramaVivaPuntos', gw, gh) : own(gw, gh);
      const img = O._x.createImageData(gw, gh), d = img.data;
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
      if (!tr.vivo) tr.O[step] = O;
      return O;
    }
    // Un degradado que va a cero en los cuatro bordes (para recortar halos sin que se vea la caja).
    function edgeFade(x, w, h) {
      const c = lienzo(); c.width = 16; c.height = 16;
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
      const x0 = Math.max(g.limites?.[0] ?? 0, Math.floor((bb[0] - m) / c) * c), y0 = Math.max(g.limites?.[1] ?? 0, Math.floor((bb[1] - m) / c) * c);
      const x1 = Math.min(g.limites?.[2] ?? Math.ceil(g.W / c) * c, Math.ceil((bb[2] + m) / c) * c), y1 = Math.min(g.limites?.[3] ?? Math.ceil(g.H / c) * c, Math.ceil((bb[3] + m) / c) * c);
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
      const A = toneRgb(st.c, 0, 0), Z = hermano(st.c) ? toneRgb(st.c, hermano(st.c), 0.02) : toneRgb(st.c, 0, -0.3), seed = st.s & 4095, ox = x0 / c, oy = y0 / c;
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

    function marcaToque(st) {
      const [x, y] = st.p, z = st.z;
      const ring = (r, ry, n) => { const out = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; out.push(round4(x + Math.cos(a) * r), round4(y + Math.sin(a) * ry)); } return out; };
      if (st.b === 'neon') { const r = (2.2 + z * 1.1) / UNIT; st.p = [x, y - r, x + r * 0.72, y, x, y + r, x - r * 0.72, y].map(round4); st.f = true; }
      else if (st.b === 'trama' || st.b === 'tex') { const r = (5 + z * 3) / UNIT; st.p = ring(r, r * 1.5, 24); st.f = true; }
      else if (st.b === 'seco') { const w = (7 + z * 4) / UNIT / 2, h = (2.5 + z * 1.6) / UNIT / 2; st.p = [x - w, y - h, x + w, y - h, x + w, y + h, x - w, y + h].map(round4); st.f = true; }
      else if (st.b === 'ventana') { const r = (9 + z * 5) / UNIT; st.p = ring(r, r, 32); st.f = true; }
      else st.p = [x, y];
      return st;
    }
    function clock(t) {
      t = +t || 0;
      const ph = ((t % LOOP) + LOOP) % LOOP / LOOP;
      return { t, ph, step: Math.floor(ph * 8) & 7, boil: Math.floor(ph * 24) & 3, breathe: 0.5 + 0.5 * Math.sin(TAU * ph) };
    }

    return {
      color, geoOf, toPx, clock, bboxN, lengthN, inPoly, distPoly, reach, round4,
      bboxPx, trace, buffer, release, halo, tone, marcaToque,
      pintores: { neon, puntos, trama, seco, cuadros },
    };
  }

  return { crea, matriz, COLORS, UNIT, GRID, TAU, LOOP };
})();
