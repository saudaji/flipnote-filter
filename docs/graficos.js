'use strict';
// GRÁFICOS · ESTUDIO II (ticket 61) → window.flipGraficos
// El kit gráfico de una identidad: las piezas que convierten una foto con texto en un sistema (retículas,
// puntos, barras, cápsulas, sellos, marcas de visor, marcos, recuadros de foto en una tinta, ventanas en píxel,
// burbujas, ramas, texto repartido y ocho motivos de identidad). No hay imágenes guardadas: cada pieza es un
// generador que dibuja en un lienzo 2D a cualquier tamaño, con la paleta de la pieza, una semilla (la misma
// semilla da siempre el mismo dibujo) y un tiempo t de 0 a 1 que cierra en bucle (t=0 y t=1 son el mismo
// cuadro). Todo vive: cada generador trae un movimiento sutil propio.
//
//   flipGraficos.lista() → [{id, nombre, mandos:[{id, nombre, min, max, def, paso?, opciones?}]}]
//   flipGraficos.pinta(ctx, id, ajustes, caja, paleta, semilla, t) → {caja, hueco?, radio?}  (null sin tal id)
//   flipGraficos.kit(ctx, caja, paleta, semilla, t, contenido) → {acomodo, cajas}: una identidad gráfica
//            entera de una vez (título, retícula, píldora y esfera, texto, fila de sellos y barras, dos
//            recuadros), en tres acomodos según la semilla: columna, franja y esquina.
//
//   caja     {x, y, w, h} en unidades del lienzo (o {x, y, ancho, alto}); sin caja, todo el lienzo.
//            Nada se pinta fuera de ella.
//   paleta   {fondo, tinta, acento, apoyo, luz} o el arreglo en ese orden. Todo va en una tinta, la de
//            acento, salvo que ajustes.tinta pida otro papel o un color; ajustes.tinta2 (papel o color) es la
//            segunda tinta de apoyo, y cada generador sabe dónde ponerla.
//   ajustes  los mandos de cada generador (cantidad, tamano, variacion, forma) y, comunes:
//              tinta, tinta2   papel o color
//              tintas          lista de papeles o colores (ramas de varios colores)
//              relleno         papel o color de los llenos (ventana, cápsula sólida, rótulos calados del marco)
//              grosor          grosor de línea en unidades del lienzo (sin él, sale del tamaño de la pieza)
//              pixel           tamaño del píxel: la ventana siempre va en píxel; burbujas y ramas si es > 0
//              texto, letra    el texto y la letra del llamador (ver abajo)
//              fuente          la imagen de fondo de la pieza (lienzo o imagen), con fuenteCaja (dónde está
//                              dibujada, en unidades del lienzo; sin ella, todo el lienzo) y fuenteVersion (súbela
//                              si la imagen cambió). Con ella el recuadro `umbral` saca su foto en una tinta, y
//                              visor, marco y retícula se aseguran de leerse: placa o perfil donde el fondo no da
//                              contraste (legible: 'perfil' de fábrica, un halo del color que más contrasta;
//                              'placa', una placa bajo el rótulo; o 'no'). El recuadro `umbral` busca solo la
//                              zona de más detalle de la imagen (recorte: 'detalle'), o toma la de abajo
//                              ('debajo') o un {x, y, w, h} en píxeles de la imagen.
//              red             puntos: la red de la matriz pareja (si no, la elige la semilla)
//              aparicion       ramas: 'crecer' (de fábrica) o 'golpe' (aparecen y se van por tramos)
//              borde, esquina, sello   para quien compone (ver cada generador). Sin ellos decide la semilla.
//   letra    {nombre, mide(texto, cuerpo) → {ancho, caja?:{x,y,w,h}}, y traza(texto, cuerpo) → Path2D con
//            origen en la línea base, o pinta(ctx, texto, x, y, cuerpo) con el fillStyle puesto}. Sin letra, los
//            textos usan la letra de trazo propia del módulo (mayúsculas, cifras y signos).
//
// Grosor: la línea sale del tamaño de la PIEZA (el lienzo), no del de la caja: una retícula grande y una
// chica en la misma pieza llevan la misma línea, y la pieza a 1080 o a 2560 se ve igual. Va siempre en
// píxeles enteros del dispositivo y, en las rectas quietas, alineada a su rejilla: la línea sale pareja.
(function (raiz) {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const frac = v => v - Math.floor(v);
  const suave = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  const r3 = v => Math.round(v * 1000) / 1000;

  // ── azar determinista ──────────────────────────────────────────────────────────────────────────────
  function hash32(texto) {
    let h = 2166136261;
    for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function azar(base, sal) {
    let a = (base ^ hash32(String(sal))) >>> 0;
    const r = () => {
      a = (a + 0x6d2b79f5) | 0;
      let x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    r.entre = (lo, hi) => lo + (hi - lo) * r();
    r.entero = (lo, hi) => lo + Math.floor((hi - lo + 1) * r());
    r.elige = lista => lista[Math.floor(r() * lista.length)];
    return r;
  }

  // ── paleta y color ─────────────────────────────────────────────────────────────────────────────────
  const PAPELES = ['fondo', 'tinta', 'acento', 'apoyo', 'luz'];
  const PALETA = { fondo: '#141414', tinta: '#f2efe8', acento: '#f1e04b', apoyo: '#3b8fd6', luz: '#ffffff' };
  function resuelvePaleta(p) {
    const P = Object.assign({}, PALETA);
    if (Array.isArray(p)) PAPELES.forEach((k, i) => { if (p[i]) P[k] = p[i]; });
    else if (p && typeof p === 'object') PAPELES.forEach(k => { if (p[k]) P[k] = p[k]; });
    return P;
  }
  const colorDe = (P, v, def) => {
    const k = v == null || v === '' ? def : v;
    return PAPELES.includes(k) ? P[k] : String(k);
  };
  const COLORES = new Map();
  function rgbDe(c) {
    let v = COLORES.get(c);
    if (v) return v;
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim());
    if (m) {
      const s = m[1].length === 3 ? m[1].replace(/./g, q => q + q) : m[1];
      v = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    } else {
      const x = lienzo(1, 1).getContext('2d', { willReadFrequently: true });
      x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1);
      const d = x.getImageData(0, 0, 1, 1).data;
      v = [d[0], d[1], d[2]];
    }
    COLORES.set(c, v);
    return v;
  }
  const LINEAL = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const v = i / 255; LINEAL[i] = v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  const luzRel = c => 0.2126 * LINEAL[c[0]] + 0.7152 * LINEAL[c[1]] + 0.0722 * LINEAL[c[2]];
  const contraste = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

  // ── escala, grosor y rejilla del dispositivo ───────────────────────────────────────────────────────
  function transformaDe(ctx) {
    try { return ctx.getTransform(); } catch (_) { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
  }
  const escalaDe = m => Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
  const ladoDe = ctx => Math.min(ctx.canvas.width, ctx.canvas.height);
  function grosorDe(ctx, A0, s) {
    const dev = A0.grosor > 0 ? A0.grosor * s : ladoDe(ctx) / 560;
    return Math.max(1, Math.round(dev)) / s;
  }
  // Lleva una coordenada al centro de la línea en la rejilla de píxeles (para rectas horizontales y verticales).
  function ajustador(m, s, g) {
    if (Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9) return { x: v => v, y: v => v, bx: v => v, by: v => v };
    const impar = Math.round(g * s) % 2 === 1;
    const centro = (v, k, o) => { const d = v * k + o; return ((impar ? Math.floor(d) + 0.5 : Math.round(d)) - o) / k; };
    const borde = (v, k, o) => (Math.round(v * k + o) - o) / k;
    return {
      x: v => centro(v, m.a, m.e), y: v => centro(v, m.d, m.f),
      bx: v => borde(v, m.a, m.e), by: v => borde(v, m.d, m.f),
    };
  }

  // ── memoria (lo que no cambia con t) ───────────────────────────────────────────────────────────────
  function Memoria(tope) { this.m = new Map(); this.tope = tope; }
  Memoria.prototype.da = function (clave, hace) {
    if (this.m.has(clave)) { const v = this.m.get(clave); this.m.delete(clave); this.m.set(clave, v); return v; }
    const v = hace();
    this.m.set(clave, v);
    if (this.m.size > this.tope) this.m.delete(this.m.keys().next().value);
    return v;
  };
  const GEO = new Memoria(240), LIENZOS = new Memoria(12);
  function lienzo(w, h) {
    if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
    return new OffscreenCanvas(w, h);
  }
  const IDS = new WeakMap();
  let idsN = 0;
  function objId(o) {
    if (!o || (typeof o !== 'object' && typeof o !== 'function')) return '';
    let v = IDS.get(o);
    if (!v) { v = ++idsN; IDS.set(o, v); }
    return v;
  }
  const letraId = L => (!L || typeof L !== 'object' ? '' : L.nombre ? 'n:' + L.nombre : 'o:' + objId(L));

  // ── la imagen de fondo: un mapa chico de su luz, para saber si una marca se lee ──────────────────────
  const MAPAS = new WeakMap();
  function mapaDe(G) {
    const f = G.A0.fuente;
    if (!f) return null;
    const fw = f.width || f.naturalWidth || f.videoWidth || 0, fh = f.height || f.naturalHeight || f.videoHeight || 0;
    if (!fw || !fh) return null;
    const ver = G.A0.fuenteVersion || 0;
    let m = MAPAS.get(f);
    if (!m || m.v !== ver) {
      const k = Math.max(1, Math.max(fw, fh) / 200), w = Math.max(1, Math.round(fw / k)), h = Math.max(1, Math.round(fh / k));
      const c = lienzo(w, h), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(f, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, lum = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) lum[i] = 0.2126 * LINEAL[d[4 * i]] + 0.7152 * LINEAL[d[4 * i + 1]] + 0.0722 * LINEAL[d[4 * i + 2]];
      m = { v: ver, w, h, lum };
      MAPAS.set(f, m);
    }
    const fc = G.A0.fuenteCaja || { x: 0, y: 0, w: G.ctx.canvas.width / G.s, h: G.ctx.canvas.height / G.s };
    return { m, fc };
  }
  // ¿Esta caja se lee en esta tinta sobre el fondo? Si no, devuelve el color de la ayuda (placa o perfil).
  function ayudaDe(G, bx, tinta) {
    if (G.A0.legible === 'no') return null;
    const mf = G.mapa();
    if (!mf) return null;
    const { m, fc } = mf, sx = m.w / fc.w, sy = m.h / fc.h;
    const i0 = clamp(Math.floor((bx.x - fc.x) * sx), 0, m.w - 1), i1 = clamp(Math.ceil((bx.x + bx.w - fc.x) * sx), 0, m.w - 1);
    const j0 = clamp(Math.floor((bx.y - fc.y) * sy), 0, m.h - 1), j1 = clamp(Math.ceil((bx.y + bx.h - fc.y) * sy), 0, m.h - 1);
    const Lt = luzRel(rgbDe(tinta));
    let n = 0, malos = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { n++; if (contraste(Lt, m.lum[j * m.w + i]) < 2.4) malos++; }
    if (!n || malos / n < 0.18) return null;
    let mejor = null, c0 = 0;
    for (const c of [G.P.fondo, G.P.luz, G.P.tinta, '#000000', '#ffffff']) {
      const k = contraste(Lt, luzRel(rgbDe(c)));
      if (k > c0 + 0.5) { mejor = c; c0 = k; }
      if (k >= 4.5 && mejor === c) break;
    }
    return mejor;
  }
  // Pone las ayudas que hagan falta: placas detrás de textos, perfil alrededor de marcas.
  function ayudas(G, items, tinta, lw) {
    const modo = G.A0.legible || 'auto', placas = new Path2D(), perfil = new Path2D();
    let color = null, hayP = false, hayL = false;
    for (const it of items) {
      const c = ayudaDe(G, it.bx, tinta);
      if (!c) continue;
      color = c;
      const placa = modo === 'placa';
      if (placa) { const p = it.pad || 3 * G.g; redondo(placas, it.bx.x - p, it.bx.y - p, it.bx.w + 2 * p, it.bx.h + 2 * p, p * 0.8); hayP = true; }
      else { perfil.addPath(it.ruta); hayL = true; }
    }
    if (!color) return;
    const ctx = G.ctx;
    if (hayP) { ctx.fillStyle = color; ctx.fill(placas); }
    if (hayL) { trazo(ctx, color, lw + 2 * Math.max(G.g * 1.2, 1.5 / G.s), 'round', 'round'); ctx.stroke(perfil); }
  }

  // ── píxel: celdas de una rejilla, que se rellenan juntas ───────────────────────────────────────────
  function Celdas() { this.vistas = new Set(); this.l = []; }
  Celdas.prototype.pon = function (i, j) {
    const k = (i + 32768) * 65536 + (j + 32768);
    if (!this.vistas.has(k)) { this.vistas.add(k); this.l.push(i, j); }
  };
  Celdas.prototype.linea = function (x0, y0, x1, y1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let n = 0; n < 100000; n++) {
      this.pon(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  };
  Celdas.prototype.rect = function (i0, j0, i1, j1) { for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.pon(i, j); };
  Celdas.prototype.caja = function (i0, j0, i1, j1) {
    this.linea(i0, j0, i1, j0); this.linea(i0, j1, i1, j1); this.linea(i0, j0, i0, j1); this.linea(i1, j0, i1, j1);
  };
  // Circunferencia por punto medio; `filtro(dx, dy)` deja solo un arco.
  Celdas.prototype.circulo = function (cx, cy, r, filtro) {
    r = Math.round(r);
    if (r <= 0) { if (!filtro || filtro(0, 0)) this.pon(cx, cy); return; }
    let x = r, y = 0, e = 1 - r;
    while (x >= y) {
      const pts = [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]];
      for (const p of pts) if (!filtro || filtro(p[0], p[1])) this.pon(cx + p[0], cy + p[1]);
      y++;
      if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; }
    }
  };
  Celdas.prototype.sprite = function (i0, j0, filas) {
    filas.forEach((f, j) => { for (let i = 0; i < f.length; i++) if (f[i] === '#') this.pon(i0 + i, j0 + j); });
  };
  // Una sola ruta, con las celdas seguidas de cada renglón juntas en un rectángulo.
  Celdas.prototype.ruta = function (p, P) {
    P = P || new Path2D();
    const L = this.l, n = L.length / 2, orden = new Array(n);
    for (let k = 0; k < n; k++) orden[k] = k;
    orden.sort((a, b) => (L[2 * a + 1] - L[2 * b + 1]) || (L[2 * a] - L[2 * b]));
    for (let k = 0; k < n;) {
      const j = L[2 * orden[k] + 1], i0 = L[2 * orden[k]];
      let i1 = i0;
      k++;
      while (k < n && L[2 * orden[k] + 1] === j && L[2 * orden[k]] === i1 + 1) { i1++; k++; }
      P.rect(i0 * p, j * p, (i1 - i0 + 1) * p, p);
    }
    return P;
  };

  // ── letra de trazo propia: mayúsculas, cifras y signos en una rejilla de 4 × 6 ─────────────────────
  // Cada glifo es una lista de trazos ("xy xy …", separados por |); un punto solo es un punto. A cualquier
  // tamaño es una letra de línea, del mismo grosor que el kit; a una celda por unidad es una letra en píxel.
  const FUENTE = {
    '0': '10 30 41 45 36 16 05 01 10|14 32', '1': '11 20 26|16 36', '2': '01 10 30 41 42 06 46',
    '3': '01 10 30 41 42 33 13|33 44 45 36 16 05', '4': '36 30 04 44', '5': '40 00 03 33 44 45 36 16 05',
    '6': '30 10 01 05 16 36 45 44 33 03', '7': '00 40 41 14 16', '8': '10 30 41 42 33 13 02 01 10|13 04 05 16 36 45 44 33',
    '9': '43 13 02 01 10 30 41 45 36 16',
    A: '06 02 20 42 46|04 44', B: '06 00 30 41 42 33 03|33 44 45 36 06', C: '41 30 10 01 05 16 36 45',
    D: '00 30 41 45 36 06 00', E: '40 00 06 46|03 33', F: '40 00 06|03 33', G: '41 30 10 01 05 16 36 45 43 23',
    H: '00 06|40 46|03 43', I: '10 30|20 26|16 36', J: '40 45 36 16 05', K: '00 06|40 13 03|13 46', L: '00 06 46',
    M: '06 00 22 40 46', N: '06 00|01 45|40 46', O: '10 30 41 45 36 16 05 01 10', P: '06 00 30 41 42 33 03',
    Q: '10 30 41 45 36 16 05 01 10|24 46', R: '06 00 30 41 42 33 03|13 46',
    S: '41 30 10 01 02 13 33 44 45 36 16 05', T: '00 40|20 26', U: '00 05 16 36 45 40', V: '00 04 26 44 40',
    W: '00 06 24 46 40', X: '00 01 45 46|40 41 05 06', Y: '00 01 23 41 40|23 26', Z: '00 40 41 05 06 46',
    '.': '26', ',': '25 26 17', ':': '22|25', ';': '22|25 26 17', '-': '13 33', '–': '03 43', '+': '03 43|21 25',
    '/': '06 40', '(': '20 11 15 26', ')': '00 11 15 06', '!': '20 24|26', '?': '01 10 30 41 42 24|26',
    '¡': '20|22 26', '¿': '45 36 16 05 04 22|20', '#': '11 15|31 35|02 42|04 44', '%': '06 40|00 01|45 46',
    '*': '12 34|32 14|21 25', '"': '10 12|30 32', "'": '20 22', '«': '21 03 25|41 23 45', '»': '01 23 05|21 43 25',
    '°': '11 21 22 12 11', '·': '23', '=': '02 42|04 44', '<': '31 13 35', '>': '11 33 15', '_': '07 47', '&': '35 11 20 31 12 05 16 26 44',
    '@': '33 23 24 34 31|41 10 01 05 16 46', '…': '06|26|46',
  };
  const GLIFOS = {};
  for (const ch in FUENTE) {
    const trazos = FUENTE[ch].split('|').map(t => t.trim().split(/\s+/).map(p => [+p[0], +p[1]]));
    let x0 = 9, x1 = 0;
    for (const t of trazos) for (const p of t) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
    GLIFOS[ch] = { trazos, x0, ancho: x1 - x0 };
  }
  const MARCAS = { agudo: [[[2, -2], [3, -3]]], tilde: [[[0, -2], [1, -3], [3, -2], [4, -3]]], dieresis: [[[1, -2]], [[3, -2]]] };
  const ACENTOS = { 'Á': ['A', 'agudo'], 'É': ['E', 'agudo'], 'Í': ['I', 'agudo'], 'Ó': ['O', 'agudo'], 'Ú': ['U', 'agudo'], 'Ü': ['U', 'dieresis'], 'Ñ': ['N', 'tilde'] };
  function glifoDe(ch) {
    const c = ch.toUpperCase();
    if (GLIFOS[c]) return { g: GLIFOS[c], marca: null };
    const a = ACENTOS[c];
    return a ? { g: GLIFOS[a[0]], marca: MARCAS[a[1]] } : null;
  }
  // Ancho de tinta de un rótulo, en unidades de rejilla.
  function unidadesRotulo(texto) {
    let a = 0, ultimo = 0;
    for (const ch of texto) {
      const q = glifoDe(ch);
      if (q) { a += q.g.ancho + 2; ultimo = 2; } else { a += 3; ultimo = 0; }
    }
    return Math.max(0, a - ultimo);
  }
  // Trazos de un rótulo con origen en la línea base (altura de mayúscula = 6u). Devuelve el ancho de tinta.
  function rotuloEn(P, texto, x, y, u) {
    let cx = x;
    for (const ch of texto) {
      const q = glifoDe(ch);
      if (!q) { cx += 3 * u; continue; }
      const ox = cx - q.g.x0 * u, trazos = q.marca ? q.g.trazos.concat(q.marca) : q.g.trazos;
      for (const t of trazos) {
        P.moveTo(ox + t[0][0] * u, y + (t[0][1] - 6) * u);
        if (t.length === 1) P.lineTo(ox + t[0][0] * u + u * 0.02, y + (t[0][1] - 6) * u);
        for (let i = 1; i < t.length; i++) P.lineTo(ox + t[i][0] * u, y + (t[i][1] - 6) * u);
      }
      cx += (q.g.ancho + 2) * u;
    }
    return unidadesRotulo(texto) * u;
  }
  // El mismo rótulo en píxel: (i0, j0) es la celda de arriba a la izquierda de la mayúscula (7 renglones).
  function rotuloCeldas(C, texto, i0, j0) {
    let ci = i0;
    for (const ch of texto) {
      const q = glifoDe(ch);
      if (!q) { ci += 3; continue; }
      const ox = ci - q.g.x0, trazos = q.marca ? q.g.trazos.concat(q.marca) : q.g.trazos;
      for (const t of trazos) {
        if (t.length === 1) C.pon(ox + t[0][0], j0 + t[0][1]);
        for (let i = 1; i < t.length; i++) C.linea(ox + t[i - 1][0], j0 + t[i - 1][1], ox + t[i][0], j0 + t[i][1]);
      }
      ci += q.g.ancho + 2;
    }
    return ci - i0;
  }

  // ── la letra del llamador, o la propia ─────────────────────────────────────────────────────────────
  const PROPIA = { propia: true };
  function letraDe(A0) {
    const L = A0 && A0.letra;
    return L && typeof L.mide === 'function' && (typeof L.traza === 'function' || typeof L.pinta === 'function') ? L : PROPIA;
  }
  // ancho = avance; caja = tinta respecto del origen (y negativa hacia arriba).
  function mide(L, texto, cuerpo) {
    if (L.propia) {
      const u = (cuerpo * 0.7) / 6, a = unidadesRotulo(texto) * u;
      return { ancho: a + 2 * u, caja: { x: 0, y: -6 * u, w: a, h: 6 * u } };
    }
    const m = L.mide(texto, cuerpo) || {}, ancho = +(m.ancho != null ? m.ancho : m.width) || 0;
    const c = m.caja && m.caja.w > 0 ? m.caja : { x: 0, y: -0.72 * cuerpo, w: ancho, h: 0.72 * cuerpo };
    return { ancho, caja: c };
  }
  // Texto con origen en la línea base. La letra propia va a la ruta de trazo T (la pinta quien llama).
  function escribe(ctx, L, texto, x, y, cuerpo, color, T) {
    if (L.propia) { rotuloEn(T, texto, x, y, (cuerpo * 0.7) / 6); return; }
    ctx.save();
    ctx.fillStyle = color;
    if (typeof L.traza === 'function') { const p = L.traza(texto, cuerpo); if (p) { ctx.translate(x, y); ctx.fill(p); } }
    else L.pinta(ctx, texto, x, y, cuerpo);
    ctx.restore();
  }
  const altoMayuscula = L => { const c = mide(L, 'H', 100).caja; return c.h > 0 ? c.h / 100 : 0.72; };

  // ── figuras sueltas (sellos y remates) ─────────────────────────────────────────────────────────────
  function circulo(P, cx, cy, r) { P.moveTo(cx + r, cy); P.arc(cx, cy, r, 0, TAU); }
  function poligono(F, cx, cy, s, giro, pts) {
    const c = Math.cos(giro), n = Math.sin(giro);
    pts.forEach((p, i) => {
      const x = cx + (p[0] * c - p[1] * n) * s, y = cy + (p[0] * n + p[1] * c) * s;
      i ? F.lineTo(x, y) : F.moveTo(x, y);
    });
    F.closePath();
  }
  // Rayo de punta redonda, del centro hacia afuera; todos giran igual, así que se suman sin huecos.
  function rayo(F, cx, cy, a, largo, ancho) {
    const hw = ancho / 2, ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca, tx = cx + ca * largo, ty = cy + sa * largo;
    F.moveTo(cx + nx * hw, cy + ny * hw);
    F.lineTo(tx + nx * hw, ty + ny * hw);
    F.arc(tx, ty, hw, a + Math.PI / 2, a - Math.PI / 2, true);
    F.lineTo(cx - nx * hw, cy - ny * hw);
    F.arc(cx, cy, hw, a - Math.PI / 2, a - Math.PI * 1.5, true);
    F.closePath();
  }
  function estrella(F, cx, cy, r, n, giro) {
    if (n === 4) { // destello de lados curvos
      for (let i = 0; i < 4; i++) {
        const a = giro - Math.PI / 2 + (i * TAU) / 4, b = a + TAU / 4, m = (a + b) / 2, ri = r * 0.12;
        if (!i) F.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        F.quadraticCurveTo(cx + Math.cos(m) * ri, cy + Math.sin(m) * ri, cx + Math.cos(b) * r, cy + Math.sin(b) * r);
      }
      F.closePath();
      return;
    }
    const ri = r * (n === 5 ? 0.42 : n === 6 ? 0.5 : 0.58);
    for (let i = 0; i < n * 2; i++) {
      const a = giro - Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? ri : r;
      i ? F.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : F.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    F.closePath();
  }
  function partido(F, cx, cy, r, giro, banda) {
    const al = Math.asin(clamp(banda / (2 * r), 0, 0.99));
    F.moveTo(cx + Math.cos(Math.PI + al + giro) * r, cy + Math.sin(Math.PI + al + giro) * r);
    F.arc(cx, cy, r, Math.PI + al + giro, TAU - al + giro);
    F.closePath();
    F.moveTo(cx + Math.cos(al + giro) * r, cy + Math.sin(al + giro) * r);
    F.arc(cx, cy, r, al + giro, Math.PI - al + giro);
    F.closePath();
  }
  const FLECHA = [[-0.95, -0.16], [0.14, -0.16], [0.14, -0.52], [0.95, 0], [0.14, 0.52], [0.14, 0.16], [-0.95, 0.16]];
  const CRUZ = (() => { const a = 0.19; return [[-a, -1], [a, -1], [a, -a], [1, -a], [1, a], [a, a], [a, 1], [-a, 1], [-a, a], [-1, a], [-1, -a], [-a, -a]]; })();
  // F recibe los llenos y S los trazos (grosor g).
  function simbolo(F, S, tipo, cx, cy, r, giro, g, n) {
    switch (tipo) {
      case 'asterisco': for (let i = 0; i < 8; i++) rayo(F, cx, cy, giro + (i * TAU) / 8, r * 0.8, r * 0.4); break;
      case 'estrella': estrella(F, cx, cy, r, n || 4, giro); break;
      case 'registro': {
        circulo(S, cx, cy, r * 0.6);
        const c = Math.cos(giro) * r, s = Math.sin(giro) * r;
        S.moveTo(cx - c, cy - s); S.lineTo(cx + c, cy + s); S.moveTo(cx + s, cy - c); S.lineTo(cx - s, cy + c);
        break;
      }
      case 'flecha': poligono(F, cx, cy, r, giro, FLECHA); break;
      case 'partido': partido(F, cx, cy, r, giro, r * 0.34); break;
      case 'mitad':
        F.moveTo(cx + Math.cos(giro - Math.PI / 2) * r, cy + Math.sin(giro - Math.PI / 2) * r);
        F.arc(cx, cy, r, giro - Math.PI / 2, giro + Math.PI / 2); F.closePath();
        circulo(S, cx, cy, r - g / 2);
        break;
      case 'cruz': poligono(F, cx, cy, r, giro, CRUZ); break;
      case 'anillo': circulo(S, cx, cy, r - g / 2); circulo(F, cx, cy, r * 0.3); break;
      default: circulo(F, cx, cy, r);
    }
  }
  // Píldora (rectángulo de puntas redondas) horizontal.
  function pildora(P, x0, y0, x1, y1) {
    const rr = (y1 - y0) / 2;
    if (x1 - x0 < 2 * rr) { circulo(P, (x0 + x1) / 2, (y0 + y1) / 2, rr); return; }
    P.moveTo(x0 + rr, y0); P.lineTo(x1 - rr, y0);
    P.arc(x1 - rr, y0 + rr, rr, -Math.PI / 2, Math.PI / 2);
    P.lineTo(x0 + rr, y1);
    P.arc(x0 + rr, y0 + rr, rr, Math.PI / 2, Math.PI * 1.5);
    P.closePath();
  }
  function capsulaVertical(P, cx, y0, y1, rw) {
    if (y1 - y0 < 2 * rw) { circulo(P, cx, (y0 + y1) / 2, rw); return; }
    P.moveTo(cx - rw, y0 + rw); P.arc(cx, y0 + rw, rw, Math.PI, 0);
    P.lineTo(cx + rw, y1 - rw); P.arc(cx, y1 - rw, rw, 0, Math.PI);
    P.closePath();
  }
  function redondo(P, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    P.moveTo(x + r, y); P.lineTo(x + w - r, y); P.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    P.lineTo(x + w, y + h - r); P.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    P.lineTo(x + r, y + h); P.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    P.lineTo(x, y + r); P.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    P.closePath();
  }
  // Una curva muestreada entra a la ruta solo en los tramos que tocan la caja (lo de afuera no se dibuja).
  function tramos(G, P, xs, ys, n) {
    const m = G.g * 2, x0 = G.x - m, y0 = G.y - m, x1 = G.x + G.w + m, y1 = G.y + G.h + m, N = n || xs.length;
    const dentro = i => xs[i] >= x0 && xs[i] <= x1 && ys[i] >= y0 && ys[i] <= y1;
    let sigue = false;
    for (let i = 1; i < N; i++) {
      if (dentro(i - 1) || dentro(i)) {
        if (!sigue) P.moveTo(xs[i - 1], ys[i - 1]);
        P.lineTo(xs[i], ys[i]);
        sigue = true;
      } else sigue = false;
    }
  }

  // ── distancias en una rejilla (para la rotulación líquida) ─────────────────────────────────────────
  // Transformada de distancia euclídea de dos pasadas (8SSEDT): para cada celda, el desplazamiento a la celda
  // marcada más cercana.
  function distancias(marca, W, H) {
    const n = W * H, dx = new Int32Array(n), dy = new Int32Array(n), LEJOS = 1 << 14;
    for (let i = 0; i < n; i++) { if (marca[i]) { dx[i] = 0; dy[i] = 0; } else { dx[i] = LEJOS; dy[i] = LEJOS; } }
    const prueba = (i, j, ox, oy) => {
      const cx = dx[j] + ox, cy = dy[j] + oy;
      if (cx * cx + cy * cy < dx[i] * dx[i] + dy[i] * dy[i]) { dx[i] = cx; dy[i] = cy; }
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (x > 0) prueba(i, i - 1, -1, 0);
        if (y > 0) { prueba(i, i - W, 0, -1); if (x > 0) prueba(i, i - W - 1, -1, -1); if (x < W - 1) prueba(i, i - W + 1, 1, -1); }
      }
      for (let x = W - 2; x >= 0; x--) { const i = y * W + x; prueba(i, i + 1, 1, 0); }
    }
    for (let y = H - 1; y >= 0; y--) {
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (x < W - 1) prueba(i, i + 1, 1, 0);
        if (y < H - 1) { prueba(i, i + W, 0, 1); if (x > 0) prueba(i, i + W - 1, -1, 1); if (x < W - 1) prueba(i, i + W + 1, 1, 1); }
      }
      for (let x = 1; x < W; x++) { const i = y * W + x; prueba(i, i - 1, -1, 0); }
    }
    return { dx, dy };
  }

  // ── los generadores ────────────────────────────────────────────────────────────────────────────────
  const GEN = {};
  const M = (id, nombre, min, max, def, paso, opciones) => {
    const m = { id, nombre, min, max, def };
    if (paso) m.paso = paso;
    if (opciones) m.opciones = opciones;
    return m;
  };
  const define = (id, nombre, mandos, fn) => { GEN[id] = { id, nombre, mandos, fn }; };
  function trazo(ctx, color, g, cap, join) { ctx.strokeStyle = color; ctx.lineWidth = g; ctx.lineCap = cap || 'butt'; ctx.lineJoin = join || 'miter'; ctx.miterLimit = 4; }
  const BORDES = ['abajo', 'arriba', 'izquierda', 'derecha'];
  const seno = t => Math.sin(TAU * t);

  // RETÍCULA (ref. 19): recta, con marco, ejes, regla, cifras y letras chicas en las orillas. La semilla
  // elige el estilo de las cifras (desde el eje, en serie o de mapa), los lados con regla (o ajustes.borde),
  // la posición de los ejes, las letras y la marca del centro. Respira: las líneas de adentro se juntan y se
  // abren apenas hacia el centro y vuelven; el marco no se mueve. Segunda tinta: cifras, letras y marca.
  define('reticula', 'RETÍCULA', [
    M('cantidad', 'CANTIDAD', 2, 32, 12, 1), M('tamano', 'TAMAÑO', 0, 1, 0.5), M('variacion', 'VARIACIÓN', 0, 1, 0.6),
  ], G => {
    const { ctx, x, y, w, h, g, A, aj, t } = G;
    const q = G.memo(() => {
      const r = G.azar('reticula'), v = A.variacion, alto = lerp(4.5, 7.5, A.tamano) * g;
      const cifras = v >= 0.2, marcas = v >= 0.35, letras = v >= 0.6, m = cifras ? alto * 2.9 : g;
      const fx = x + m, fy = y + m, fw = w - 2 * m, fh = h - 2 * m;
      if (fw < g * 6 || fh < g * 6) return null;
      const cols = A.cantidad, rows = Math.max(1, Math.round(fh / (fw / cols)));
      const eje = (n, k) => clamp(Math.round(n * k), n > 1 ? 1 : 0, n > 1 ? n - 1 : n);
      const ia = eje(cols, r.elige([0.5, 0.5, 1 / 3, 2 / 3, 0.25])), ja = eje(rows, r.elige([0.5, 0.5, 1 / 3, 2 / 3]));
      const estilo = r.elige(['eje', 'serie', 'mapa']);
      const sorteo = r.elige([['abajo'], ['abajo'], ['arriba'], ['abajo', 'izquierda'], ['arriba', 'derecha'], ['abajo', 'derecha']]);
      const lados = BORDES.includes(G.A0.borde) ? [G.A0.borde] : sorteo;
      const abc = 'ABCDEFGHKMNPRSTXYZ'.split(''), toma = () => abc.splice(Math.floor(r() * abc.length), 1)[0];
      const letrasL = letras ? [toma(), toma(), toma(), toma(), toma(), toma(), toma(), toma()] : [];
      return { alto, u: alto / 6, cifras, marcas, letras, m, fx, fy, fw, fh, cols, rows, ia, ja, estilo, lados, letrasL, marca: r.elige(['punto', 'punto', 'cruz', 'anillo']) };
    });
    if (!q) return null;
    const { alto, u, m, fx, fy, fw, fh, cols, rows, ia, ja, lados } = q;
    const amp = 0.05 * seno(t), quieto = Math.abs(amp) < 1e-9;
    const des = s => s + (amp * Math.sin(TAU * s)) / TAU;
    const X = i => (quieto ? aj.x(fx + (i / cols) * fw) : fx + des(i / cols) * fw);
    const Y = j => (quieto ? aj.y(fy + (j / rows) * fh) : fy + des(j / rows) * fh);
    const Lp = new Path2D(), T = new Path2D(), F = new Path2D(), S = new Path2D(), items = [];
    for (let i = 0; i <= cols; i++) { Lp.moveTo(X(i), Y(0)); Lp.lineTo(X(i), Y(rows)); }
    for (let j = 0; j <= rows; j++) { Lp.moveTo(X(0), Y(j)); Lp.lineTo(X(cols), Y(j)); }
    const pon = (txt, cx, cy, como) => {   // como: centro | der (texto termina en cx) | izq (empieza en cx)
      const a = unidadesRotulo(txt) * u, x0 = como === 'der' ? cx - a : como === 'izq' ? cx : cx - a / 2;
      const R = new Path2D();
      rotuloEn(R, txt, x0, cy + alto / 2, u);
      T.addPath(R);
      items.push({ ruta: R, bx: { x: x0, y: cy - alto / 2, w: a, h: alto }, texto: true, pad: alto * 0.45 });
    };
    if (q.cifras) for (const lado of lados) {
      const horiz = lado === 'abajo' || lado === 'arriba', n = horiz ? cols : rows, P = horiz ? X : Y;
      const borde = lado === 'abajo' ? Y(rows) : lado === 'arriba' ? Y(0) : lado === 'izquierda' ? X(0) : X(cols);
      const sg = lado === 'abajo' || lado === 'derecha' ? 1 : -1, sub = q.marcas ? 4 : 1;
      for (let k = 0; k <= n * sub; k++) {
        const pos = horiz ? (quieto ? aj.x(fx + (k / sub / n) * fw) : fx + des(k / sub / n) * fw) : (quieto ? aj.y(fy + (k / sub / n) * fh) : fy + des(k / sub / n) * fh);
        const len = (k % sub ? 0.32 : 0.62) * alto;
        if (horiz) { Lp.moveTo(pos, borde); Lp.lineTo(pos, borde + sg * len); } else { Lp.moveTo(borde, pos); Lp.lineTo(borde + sg * len, pos); }
      }
      const como = horiz ? 'centro' : sg > 0 ? 'izq' : 'der';
      const en = (txt, p) => (horiz ? pon(txt, p, borde + sg * 1.45 * alto, como) : pon(txt, borde + sg * 1.1 * alto, p, como));
      const paso = (horiz ? fw : fh) / n;
      if (q.estilo === 'mapa') {
        const d = Math.max(1, Math.ceil((alto * (horiz ? 1.6 : 1.8)) / paso));
        for (let i = 0; i < n; i += d) en(horiz ? String.fromCharCode(65 + (i % 26)) : String(i + 1), (P(i) + P(i + 1)) / 2);
      } else {
        const ref = horiz ? ia : ja, d = Math.max(1, Math.ceil(((horiz ? unidadesRotulo(String(n)) * u : 0) + alto * 1.2) / paso));
        const tope0 = lados.includes(horiz ? 'izquierda' : 'arriba'), tope1 = lados.includes(horiz ? 'derecha' : 'abajo');
        for (let i = 0; i <= n; i++) {
          const val = q.estilo === 'eje' ? Math.abs(i - ref) : i;
          if (val % d === 0 && !(i === 0 && tope0) && !(i === n && tope1)) en(String(val), P(i));
        }
      }
    }
    if (q.letras) {
      const mm = m / 2, libre = l => !q.cifras || !lados.includes(l);
      let k = 0;
      const sig = () => q.letrasL[k++ % q.letrasL.length];
      [['arriba', 'izquierda', x + mm, y + mm], ['arriba', 'derecha', x + w - mm, y + mm], ['abajo', 'izquierda', x + mm, y + h - mm], ['abajo', 'derecha', x + w - mm, y + h - mm]]
        .forEach(([a, b, cx, cy]) => { const l = sig(); if (libre(a) && libre(b)) pon(l, cx, cy, 'centro'); });
      if (libre('arriba')) pon(sig(), X(ia), y + mm, 'centro'); else sig();
      if (libre('abajo')) pon(sig(), X(ia), y + h - mm, 'centro'); else sig();
      if (libre('izquierda')) pon(sig(), x + mm, Y(ja), 'centro'); else sig();
      if (libre('derecha')) pon(sig(), x + w - mm, Y(ja), 'centro');
    }
    if (q.marcas) {
      const cx = X(ia), cy = Y(ja);
      if (q.marca === 'punto') circulo(F, cx, cy, g * 1.8 * (1 + 0.25 * seno(t)));
      else if (q.marca === 'anillo') { circulo(S, cx, cy, g * 3.2 * (1 + 0.2 * seno(t))); circulo(F, cx, cy, g); }
      else { const e = g * 4.5; S.moveTo(cx - e, cy - e); S.lineTo(cx + e, cy + e); S.moveTo(cx + e, cy - e); S.lineTo(cx - e, cy + e); }
    }
    const lt = Math.max(g, alto / 7);
    ayudas(G, items, G.t2, lt);
    trazo(ctx, G.tinta, g, 'square'); ctx.stroke(Lp);
    trazo(ctx, G.t2, g, 'butt'); ctx.stroke(S);
    trazo(ctx, G.t2, lt, 'round', 'round'); ctx.stroke(T);
    ctx.fillStyle = G.t2; ctx.fill(F);
    return { hueco: { x: fx, y: fy, w: fw, h: fh } };
  });

  // RETÍCULA CURVA (ref. 19): la retícula deformada en abanico, en perspectiva, en onda, en rombo, o MALLA: una
  // sola malla que pasa de abanico a rombos sin costura. Con t, los arcos salen del foco, el piso avanza, la
  // onda corre y el rombo se desliza: un paso entero por vuelta, así que cierra. Segunda tinta: una de cada
  // cuatro líneas.
  function abanico(G, ruta, b) {
    const { x, y, w, h, A, t } = G, k = A.variacion;
    const sx = b.esquina & 1 ? -1 : 1, sy = b.esquina & 2 ? -1 : 1;
    const cx = sx > 0 ? x : x + w, cy = sy > 0 ? y : y + h;
    const a = 2 * (1 - k) * (1 - k) * Math.max(w, h), Fx = cx - sx * a, Fy = cy - sy * a;
    const t0 = Math.atan2(a, w + a), t1 = Math.atan2(h + a, a), n = A.cantidad, dt = (t1 - t0) / n;
    const rIni = a * Math.SQRT2, rFin = Math.hypot(w + a, h + a);
    const dr = Math.max(((rIni + rFin) / 2) * dt, G.g * 3), rHueco = a > 0 ? rIni : dr * 1.25;
    for (let i = 0; i <= n; i++) {
      const th = t0 + i * dt, ux = sx * Math.cos(th), uy = sy * Math.sin(th), P = ruta(i);
      P.moveTo(Fx + ux * rHueco, Fy + uy * rHueco); P.lineTo(Fx + ux * rFin, Fy + uy * rFin);
    }
    const g0 = Math.atan2(sy * Math.sin(t0), sx * Math.cos(t0)), g1 = Math.atan2(sy * Math.sin(t1), sx * Math.cos(t1)), ccw = sx * sy < 0;
    const arco = (rr, P) => { P.moveTo(Fx + Math.cos(g0) * rr, Fy + Math.sin(g0) * rr); P.arc(Fx, Fy, rr, g0, g1, ccw); };
    if (a === 0) arco(rHueco, ruta(1));
    for (let j = 0; ; j++) {
      const rr = rHueco + (j + t) * dr;
      if (rr > rFin) break;
      if (j + t > 0) arco(rr, ruta(j + 2));
    }
  }
  function perspectiva(G, ruta, b) {
    const { x, y, w, h, A, t } = G, k = A.variacion, n = A.cantidad, D = w / n;
    const dist = lerp(2.6, 0.06, k) * h, H = h + dist, Vx = x + w * b.vx, Vy = y - dist, B = y + h;
    const Y = yy => (b.techo ? y + h - (yy - y) : yy);
    const q = D / H, zMax = Math.min(Math.sqrt((H * q) / (4.5 * G.g)), H / dist), zLin = Math.min(D / (3 * G.g), H / dist), yTope = Vy + H / zLin;
    const K = Math.min(Math.ceil((Math.max(Vx - x, x + w - Vx) * H) / dist / D) + 1, n * 4);
    for (let i = -K; i <= K; i++) {
      const bx = Vx + i * D, xt = Vx + ((bx - Vx) * (yTope - Vy)) / H;
      if (Math.max(bx, xt) < x || Math.min(bx, xt) > x + w) continue;
      const P = ruta(i + 400);
      P.moveTo(xt, Y(yTope)); P.lineTo(bx, Y(B));
    }
    for (let j = 0; ; j++) {
      const z = 1 + (j - t) * q;
      if (z > zMax + 1e-9) break;
      if (z < 1 - 1e-9) continue;
      const yy = Vy + H / z, P = ruta(j + 1);
      P.moveTo(x, Y(yy)); P.lineTo(x + w, Y(yy));
    }
  }
  function onda(G, ruta, b) {
    const { x, y, w, h, A, t } = G, k = A.variacion;
    const cols = A.cantidad, cw = w / cols, rows = Math.max(1, Math.round(h / cw)), ch = h / rows;
    const amp = k * cw * 1.4, lam = b.lam * Math.max(w, h), fase = TAU * t;
    const dx = v => amp * (Math.sin((TAU * v) / lam + b.f1 + fase) + 0.35 * Math.sin((2 * TAU * v) / lam + b.f2 - fase));
    const dy = u => amp * (Math.sin((TAU * u) / lam + b.f3 + fase) + 0.35 * Math.sin((2 * TAU * u) / lam + b.f1 - fase));
    const N = 48, ex = Math.ceil((amp * 1.35) / cw) + 1, ey = Math.ceil((amp * 1.35) / ch) + 1;
    const fv = new Float64Array(N + 1), fh = new Float64Array(N + 1), xs = new Float64Array(N + 1), ys = new Float64Array(N + 1);
    for (let s = 0; s <= N; s++) { fv[s] = dx((s / N) * h); fh[s] = dy((s / N) * w); }
    for (let i = -ex; i <= cols + ex; i++) {
      for (let s = 0; s <= N; s++) { xs[s] = x + i * cw + fv[s]; ys[s] = y + (s / N) * h; }
      tramos(G, ruta(i + 400), xs, ys);
    }
    for (let j = -ey; j <= rows + ey; j++) {
      for (let s = 0; s <= N; s++) { xs[s] = x + (s / N) * w; ys[s] = y + j * ch + fh[s]; }
      tramos(G, ruta(j + 400), xs, ys);
    }
  }
  function rombo(G, ruta, b) {
    const { x, y, w, h, A, t } = G, k = A.variacion;
    const sx = b.esquina & 1 ? -1 : 1, sy = b.esquina & 2 ? -1 : 1;
    const Fx = sx > 0 ? x : x + w, Fy = sy > 0 ? y : y + h;
    const D = Math.hypot(w, h), gam = 1 - 0.42 * k * b.gam, paso = (w / A.cantidad) * Math.SQRT2, des = t * paso, N = 16;
    const xs = new Float64Array(N + 1), ys = new Float64Array(N + 1);
    const linea = (c, u0, u1, signo, P) => {
      for (let s = 0; s <= N; s++) {
        const u = lerp(u0, u1, s / N), v = signo > 0 ? c - u : u - c, r = Math.hypot(u, v), f = r > 0 ? Math.pow(r / D, gam - 1) : 0;
        xs[s] = Fx + sx * u * f; ys[s] = Fy + sy * v * f;
      }
      tramos(G, P, xs, ys);
    };
    for (let j = 0; ; j++) {
      const c = des + j * paso;
      if (c > 2 * D) break;
      if (c > 0) linea(c, Math.max(0, c - D), Math.min(D, c), 1, ruta(j));
    }
    for (let j = Math.floor((-D - des) / paso); ; j++) {
      const c = des + j * paso;
      if (c > D) break;
      if (c >= -D) linea(c, Math.max(0, c), Math.min(D, D + c), -1, ruta(j + 400));
    }
  }
  // MALLA: los parámetros (i, j) son a la vez (radio, ángulo) del abanico y (u+v, u−v)/√2 del rombo; cada nodo
  // mezcla los dos lugares según qué tan a la derecha cae, así que la malla es una sola y no tiene costura. En
  // la diagonal del foco las dos coinciden de antemano (el radio es u+v sobre √2 y el ángulo es 45°).
  function malla(G, ruta, b) {
    const { x, y, w, h, A, t } = G, k = A.variacion, n = A.cantidad;
    const sx = b.esquina & 1 ? -1 : 1, sy = b.esquina & 2 ? -1 : 1, ox = sx > 0 ? x : x + w, oy = sy > 0 ? y : y + h;
    // la semilla mueve dónde empieza y qué tan larga es la transición, el hueco del foco, el paso y la fase de
    // los radios
    const D = (b.mpaso * Math.max(w, h)) / n, dA = Math.PI / 2 / n, Ra = D / dA, C = (Math.PI / 4) * Ra + b.mfase * D, S2 = Math.SQRT2;
    const peso = u => k * suave((u / w - b.m0) / b.m1);
    const pt = [0, 0];
    const punto = (i, j) => {
      const rho = i * D, a = (C - j * D) / Ra, pu = rho * Math.cos(a), pv = rho * Math.sin(a);
      const du = (i * D + j * D) / S2, dv = (i * D - j * D) / S2;
      let s = peso(pu);
      for (let it = 0; it < 4; it++) s = peso(lerp(pu, du, s));
      pt[0] = ox + sx * lerp(pu, du, s); pt[1] = oy + sy * lerp(pv, dv, s);
    };
    const iMax = (w + h) / (S2 * D) + 2, jR = Math.max(w, h) / (S2 * D) + 2, jMin = -Math.max(jR, n / 2 + 1), jMax = Math.max(jR, n / 2 + 1);
    const paso = n > 16 ? 0.5 : 0.34, NJ = Math.ceil((jMax - jMin) / paso), NI = Math.ceil(iMax / paso) + 1, hueco = b.mhueco;
    const xs = new Float64Array(Math.max(NI, NJ) + 2), ys = new Float64Array(Math.max(NI, NJ) + 2);
    // arcos que se vuelven diagonales «/» (fluyen hacia afuera con t)
    for (let q = 1; ; q++) {
      const i = q + t - 1;
      if (i > iMax) break;
      if (i < hueco) continue;
      let c = 0;
      for (let s = 0; s <= NJ; s++) { punto(i, jMin + s * paso); xs[c] = pt[0]; ys[c] = pt[1]; c++; }
      tramos(G, ruta(q), xs, ys, c);
    }
    // radios que se vuelven diagonales «\», desde el hueco del foco
    for (let j = Math.ceil(jMin); j <= jMax; j++) {
      let c = 0;
      for (let s = 0; s <= NI; s++) { const i = hueco + s * paso; if (i > iMax) break; punto(i, j); xs[c] = pt[0]; ys[c] = pt[1]; c++; }
      tramos(G, ruta(j + 400), xs, ys, c);
    }
    // el borde del hueco del foco
    let c = 0;
    for (let s = 0; s <= NJ; s++) { punto(hueco, jMin + s * paso); xs[c] = pt[0]; ys[c] = pt[1]; c++; }
    tramos(G, ruta(1), xs, ys, c);
  }
  define('reticula-curva', 'RETÍCULA CURVA', [
    M('forma', 'FORMA', 0, 4, 4, 1, ['ABANICO', 'PERSPECTIVA', 'ONDA', 'ROMBO', 'MALLA']),
    M('cantidad', 'CANTIDAD', 4, 20, 14, 1), M('variacion', 'VARIACIÓN', 0, 1, 0.75),
  ], G => {
    const { ctx, x, y, w, h, g, aj } = G;
    const b = G.memo(() => {
      const r = G.azar('curva'), e = G.A0.esquina, esquina = r.entero(0, 3);
      return {
        esquina: e >= 0 && e <= 3 ? Math.round(e) : esquina, vx: r.entre(0.3, 0.7), techo: r() < 0.35, lam: r.entre(0.55, 1.25), f1: r() * TAU, f2: r() * TAU, f3: r() * TAU, gam: r.entre(0.85, 1.15),
        m0: r.entre(0.06, 0.28), m1: r.entre(0.5, 0.8), mpaso: r.entre(1.0, 1.22), mfase: r() - 0.5, mhueco: r.entre(1.0, 1.7),
      };
    });
    const P = new Path2D(), P2 = new Path2D(), ruta = i => (G.dos && ((i % 4) + 4) % 4 === 0 ? P2 : P);
    [abanico, perspectiva, onda, rombo, malla][G.A.forma](G, ruta, b);
    // sin recorte propio: lo que pasa del marco cae bajo su línea o fuera de la caja, que ya recorta pinta()
    const x0 = aj.x(x + g / 2), y0 = aj.y(y + g / 2), x1 = aj.x(x + w - g / 2), y1 = aj.y(y + h - g / 2);
    trazo(ctx, G.tinta, g, 'butt', 'bevel'); ctx.stroke(P);
    if (G.dos) { trazo(ctx, G.tinta2, g, 'butt', 'bevel'); ctx.stroke(P2); }
    trazo(ctx, G.tinta, g);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    return { hueco: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  });

  // PUNTOS (ref. 19): matriz pareja (ocho redes; una ola de tamaño la recorre), medios tonos que crecen desde
  // un centro, y ESFERA: puntos finos cuyo tamaño sigue la luz sobre una esfera que gira (vista desde el polo,
  // como globo, o en rejilla con la luz dando la vuelta). Segunda tinta: los puntos chicos o los de sombra.
  const REDES = ['cuadrada', 'hex', 'rombo', 'alterna', 'ladrillo', 'diagonal', 'filas', 'cruz'];
  define('puntos', 'PUNTOS', [
    M('forma', 'FORMA', 0, 2, 0, 1, ['PAREJA', 'CENTRO', 'ESFERA']),
    M('cantidad', 'CANTIDAD', 4, 32, 22, 1), M('tamano', 'TAMAÑO', 0.1, 1, 0.72),
  ], G => {
    const { ctx, x, y, w, h, g, A, t } = G;
    const b = G.memo(() => {
      const r = G.azar('puntos');
      const sitios = [[0.5, 0.5], [r.entre(0.2, 0.8), r.entre(0.2, 0.8)], [0, 0], [1, 0], [0, 1], [1, 1], [0.5, 1], [0, 0.5]];
      const c = r.elige(sitios), ola = r.elige([[1, 0], [0, 1], [1, 1], [1, -1], [2, 1]]);
      const lz = r.entre(-0.15, 0.55), la = -Math.PI / 4 + r.entre(-0.5, 0.5);
      return {
        red: REDES.includes(G.A0.red) ? G.A0.red : r.elige(REDES), ancla: r() < 0.5, peso: r.entre(0.86, 1), ola, cx: c[0], cy: c[1], crece: r() < 0.45, gam: r.entre(0.7, 1.5),
        ondas: r.entero(2, 4), lineal: r() < 0.3, ang: r() * TAU, esfera: r.elige(['polo', 'globo', 'rejilla']),
        luz: [Math.cos(la) * Math.sqrt(1 - lz * lz), Math.sin(la) * Math.sqrt(1 - lz * lz), lz], fase: r() * TAU, inclina: r.entre(0.25, 0.6),
      };
    });
    const F = new Path2D(), F2 = new Path2D(), minimo = g * 0.35;
    const disco = (px, py, rr, dos) => { if (rr >= minimo) circulo(dos && G.dos ? F2 : F, px, py, rr); };
    const forma = A.forma;
    if (forma === 2) {
      const R = Math.min(w, h) / 2 - g, cx = x + w / 2, cy = y + h / 2, L = b.luz, n = A.cantidad;
      // un poco de luz de ambiente: el lado oscuro queda en puntos diminutos y la esfera conserva su silueta
      const lambert = (nx, ny, nz) => 0.16 + 0.84 * Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      if (b.esfera === 'polo') {
        // paralelos vistos desde el polo: anillos que se aprietan hacia la orilla; cada anillo gira un paso por vuelta
        const K = Math.max(4, Math.round(n / 1.6)), dth = Math.PI / 2 / K, sp = R * dth;
        for (let k = 1; k <= K; k++) {
          const th = (k - 0.5) * dth, rk = R * Math.sin(th), nk = Math.max(3, Math.round((TAU * rk) / sp)), off = b.fase * k + (TAU / nk) * t;
          // hacia la orilla los anillos se aprietan (escorzo): el punto no pasa de la mitad del paso entre anillos
          const lim = Math.min(sp, R * Math.cos(th) * dth * 1.15) / 2;
          for (let j = 0; j < nk; j++) {
            const a = off + (j * TAU) / nk, nx = Math.sin(th) * Math.cos(a), ny = Math.sin(th) * Math.sin(a), nz = Math.cos(th);
            const f = Math.pow(lambert(nx, ny, nz), 0.75);
            disco(cx + rk * Math.cos(a), cy + rk * Math.sin(a), lim * A.tamano * f * 1.1, f < 0.33);
          }
        }
      } else if (b.esfera === 'globo') {
        // puntos repartidos en la esfera (espiral áurea) que gira sobre su eje una vuelta por ciclo
        const N = Math.round(n * n * 1.4), giro = TAU * t + b.fase, ci = Math.cos(b.inclina), si = Math.sin(b.inclina);
        const sp = R * Math.sqrt((4 * Math.PI) / N) * 0.95;
        for (let i = 0; i < N; i++) {
          const yy = 1 - (2 * (i + 0.5)) / N, rr = Math.sqrt(1 - yy * yy), a = i * 2.399963 + giro;
          let px = rr * Math.cos(a), pz = rr * Math.sin(a), py = yy;
          const py2 = py * ci - pz * si; pz = py * si + pz * ci; py = py2;
          if (pz <= 0.02) continue;
          const f = Math.pow(lambert(px, py, pz), 0.75);
          disco(cx + px * R, cy + py * R, (sp / 2) * A.tamano * f * Math.sqrt(pz), f < 0.33);
        }
      } else {
        // rejilla de medio tono: la luz le da la vuelta a la esfera una vez por ciclo
        const c = Math.round(n * 1.3), cell = (2 * R) / c, a = TAU * t, L2 = [L[0] * Math.cos(a) - L[1] * Math.sin(a), L[0] * Math.sin(a) + L[1] * Math.cos(a), L[2]];
        for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) {
          const px = -R + (i + 0.5) * cell, py = -R + (j + 0.5) * cell, d2 = (px * px + py * py) / (R * R);
          if (d2 > 1) continue;
          const nz = Math.sqrt(1 - d2), nx = px / R, ny = py / R, f = Math.pow(0.16 + 0.84 * Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]), 0.8);
          disco(cx + px, cy + py, (cell / 2) * A.tamano * f, f < 0.33);
        }
      }
    } else {
      const red = forma === 0 ? b.red : 'cuadrada';
      const lat = G.memo(() => {
        const cols = A.cantidad, cell = w / cols, pts = [], tam = [], ij = [];
        if (red === 'diagonal') {
          const d = cell * Math.SQRT2, cx = x + w / 2, cy = y + h / 2, k = Math.ceil(Math.hypot(w, h) / d) + 1, rm = (cell / 2) * A.tamano;
          for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) {
            const u = (i - j) * (d / 2), v = (i + j) * (d / 2), px = cx + u, py = cy + v;
            if (px - rm < x || px + rm > x + w || py - rm < y || py + rm > y + h) continue;
            pts.push(px, py); tam.push(1); ij.push(i, j);
          }
          return { pts, tam, ij, rmax: rm };
        }
        const dy = cell * (red === 'hex' ? 0.866 : red === 'rombo' ? 0.5 : 1);
        const rows = Math.max(1, Math.floor(h / dy)), oy = (b.ancla ? y + dy / 2 : y + (h - rows * dy) / 2 + dy / 2);
        for (let j = 0; j < rows; j++) {
          const des = red === 'ladrillo' ? ((j % 3) * cell) / 3 : (red === 'hex' || red === 'rombo') && j % 2 ? cell / 2 : 0;
          const n = des ? cols - 1 : cols;
          for (let i = 0; i < n; i++) {
            if (red === 'cruz' && i % 2 && j % 2) continue;
            pts.push(x + cell * (i + 0.5) + des, oy + j * dy); ij.push(i, j);
            tam.push(red === 'alterna' && (i + j) % 2 ? 0.55 : red === 'filas' && j % 2 ? 0.55 : 1);
          }
        }
        return { pts, tam, ij, rmax: (cell / 2) * A.tamano * (red === 'rombo' ? 0.72 : 1) * b.peso, uniforme: !tam.some(q => q < 1) };
      }, 'lat');
      if (forma === 0) {
        // una ola de tamaño cruza la matriz una vez por ciclo
        const [ku, kv] = b.ola;
        for (let i = 0; i < lat.pts.length; i += 2) {
          const px = lat.pts[i], py = lat.pts[i + 1], u = (px - x) / w, v = (py - y) / h;
          const f = 1 + 0.12 * Math.sin(TAU * (t - ku * u - kv * v));
          const k = i / 2, chico = lat.tam[k] < 1 || (lat.uniforme && (((lat.ij[i] + lat.ij[i + 1]) % 6) + 6) % 6 === 0);
          disco(px, py, lat.rmax * lat.tam[k] * f, chico);
        }
      } else {
        const cx = x + w * b.cx, cy = y + h * b.cy;
        const Dm = Math.max(Math.hypot(cx - x, cy - y), Math.hypot(cx - x - w, cy - y), Math.hypot(cx - x, cy - y - h), Math.hypot(cx - x - w, cy - y - h));
        const ca = Math.cos(b.ang), sa = Math.sin(b.ang), proy = Math.abs(w * ca) + Math.abs(h * sa);
        for (let i = 0; i < lat.pts.length; i += 2) {
          const px = lat.pts[i], py = lat.pts[i + 1];
          const d = b.lineal ? ((px - x - w / 2) * ca + (py - y - h / 2) * sa) / proy + 0.5 : Math.hypot(px - cx, py - cy) / Dm;
          let f = Math.pow(clamp(b.crece ? d : 1 - d, 0, 1), b.gam);
          f *= 1 - 0.16 * (0.5 + 0.5 * Math.cos(TAU * (d * b.ondas - t)));
          disco(px, py, lat.rmax * f, f < 0.35);
        }
      }
    }
    ctx.fillStyle = G.tinta; ctx.fill(F);
    if (G.dos) { ctx.fillStyle = G.tinta2; ctx.fill(F2); }
    return {};
  });

  // BARRAS (ref. 19): tira tipo código (barras de anchos distintos, con cifras) y tira de cápsulas. Las dos
  // laten como ecualizador. Segunda tinta: las guardas y cifras del código, una de cada tres cápsulas.
  define('barras', 'BARRAS', [
    M('forma', 'FORMA', 0, 1, 1, 1, ['CÓDIGO', 'CÁPSULAS']),
    M('cantidad', 'CANTIDAD', 4, 64, 18, 1), M('variacion', 'VARIACIÓN', 0, 1, 0.6),
  ], G => {
    const { ctx, x, y, w, h, g, A, t, aj } = G;
    if (A.forma === 0) {
      const geo = G.memo(() => {
        const r = G.azar('codigo'), n = A.cantidad, seq = [];
        for (let i = 0; i < n; i++) {
          seq.push({ barra: true, m: r.elige([1, 1, 1, 2, 2, 3]), f: r.elige([1, 2, 3]), p: r() * TAU });
          if (i < n - 1) seq.push({ barra: false, m: r.elige([1, 1, 2, 2, 3]) });
        }
        const total = seq.reduce((s, q) => s + q.m, 0), mod = w / total;
        const cifras = A.variacion >= 0.5 && h > 6 * g;
        const alto = clamp(h * 0.15, 4.5 * g, 9 * g), hb = cifras ? h - alto * 1.6 : h;
        const T = new Path2D(), barras = [];
        const guardas = new Set([0, 1, Math.floor(n / 2) - 1, Math.floor(n / 2), n - 2, n - 1]);
        let cx = x, k = 0;
        for (const q of seq) {
          if (q.barra) {
            const x0 = aj.bx(cx), x1 = aj.bx(cx + q.m * mod);
            barras.push({ x0, w: Math.max(x1 - x0, 1 / G.s), guarda: cifras && guardas.has(k), f: q.f, p: q.p });
            k++;
          }
          cx += q.m * mod;
        }
        if (cifras) {
          const u = alto / 6, dig = [];
          for (let i = 0; i < 12; i++) dig.push(String(r.entero(0, 9)));
          const izq = dig.slice(0, 6).join(''), der = dig.slice(6).join('');
          const a = w * 0.05, mitad = w / 2;
          rotuloEn(T, izq, x + a + (mitad - a - unidadesRotulo(izq) * u) / 2, y + h, u);
          rotuloEn(T, der, x + mitad + (mitad - a - unidadesRotulo(der) * u) / 2, y + h, u);
        }
        return { barras, T, hb, lt: Math.max(g, alto / 7) };
      });
      const F = new Path2D(), F2 = new Path2D();
      for (const q of geo.barras) {
        const largo = q.guarda ? h : geo.hb * (1 - 0.22 * A.variacion * (0.5 + 0.5 * Math.sin(TAU * q.f * t + q.p)));
        (q.guarda && G.dos ? F2 : F).rect(q.x0, y, q.w, largo);
      }
      ctx.fillStyle = G.tinta; ctx.fill(F);
      ctx.fillStyle = G.t2; ctx.fill(F2);
      trazo(ctx, G.t2, geo.lt, 'round', 'round'); ctx.stroke(geo.T);
      return {};
    }
    const caps = G.memo(() => {
      const r = G.azar('capsulas'), n = A.cantidad, v = A.variacion, slot = w / n, rw = (slot * 0.56) / 2;
      const anclaje = r.elige(['arriba', 'centro', 'libre']), lista = [];
      for (let i = 0; i < n; i++) {
        const largo = lerp(h, lerp(h * 0.3, h, r()), v), libre = h - largo;
        const top = anclaje === 'arriba' ? 0 : anclaje === 'centro' ? libre / 2 : r() * libre;
        lista.push({ cx: x + slot * (i + 0.5), c: y + top + largo / 2, l: largo / 2, f: r.elige([1, 1, 2, 3]), p: r() * TAU, a: lerp(0.12, 0.34, v) * r.entre(0.5, 1) });
      }
      return { lista, rw };
    });
    const F = new Path2D(), F2 = new Path2D();
    caps.lista.forEach((c, i) => {
      const l = clamp(c.l * (1 + c.a * Math.sin(TAU * c.f * t + c.p)), caps.rw, h / 2);
      const cc = clamp(c.c, y + l, y + h - l);
      capsulaVertical(G.dos && i % 3 === 2 ? F2 : F, c.cx, cc - l, cc + l, caps.rw);
    });
    ctx.fillStyle = G.tinta; ctx.fill(F);
    if (G.dos) { ctx.fillStyle = G.tinta2; ctx.fill(F2); }
    return {};
  });

  // CÁPSULA (ref. 19): LLENA (rotulación líquida: cada letra ocupa su celda de la píldora y la separan canales
  // delgados y sinuosos de ancho parejo, que también abren sus huecos), RÓTULO en píldora de línea con círculo
  // de remate (corre como marquesina), o SÓLIDA con el texto calado (también corre). Segunda tinta: el
  // contorno y los remates.
  function rotulacionLiquida(G, L, texto, iw, ih, k, color, clave) {
    const s = G.s, W0 = Math.max(4, Math.round(iw * s)), H0 = Math.max(4, Math.round(ih * s)), S = W0 * H0 < 250000 ? 2 : 1;
    return LIENZOS.da('LQ|' + clave + '|' + color + '|' + W0 + 'x' + H0, () => {
      const W = W0 * S, H = H0 * S, chars = [...texto.toUpperCase()].filter(c => c.trim());
      if (!chars.length) return null;
      const r = azar(hash32(clave), 'liquida');
      // 1. las letras, cada una estirada a su celda
      const C0 = 200, med = chars.map(c => mide(L, c, C0).caja), anchos = med.map(c => Math.max(1, c.w));
      const prom = anchos.reduce((a, b) => a + b, 0) / anchos.length, pesos = anchos.map(a => lerp(1, a / prom, 0.45));
      const suma = pesos.reduce((a, b) => a + b, 0), canal = Math.max(1.6 * S, H * 0.05 * lerp(1.3, 0.8, k));
      const R = H / 2, borde = canal * 1.1, vacio = Math.round(R * 0.16);
      const a = lienzo(W, H), xa = a.getContext('2d', { willReadFrequently: true });
      xa.fillStyle = '#fff';
      let cx = vacio;
      const util = W - 2 * vacio;
      chars.forEach((ch, i) => {
        const cw = (util * pesos[i]) / suma, c = med[i], m = canal * 0.5;
        const sx = (cw - 2 * m) / c.w, sy = (H - 2 * borde) / c.h;
        xa.setTransform(sx, 0, 0, sy, cx + m - c.x * sx, borde - c.y * sy);
        if (L.propia) { const T = new Path2D(); rotuloEn(T, ch, 0, 0, (C0 * 0.7) / 6); xa.strokeStyle = '#fff'; xa.lineWidth = C0 * 0.12; xa.lineCap = xa.lineJoin = 'round'; xa.stroke(T); }
        else if (typeof L.traza === 'function') xa.fill(L.traza(ch, C0));
        else L.pinta(xa, ch, 0, 0, C0);
        cx += cw;
      });
      xa.setTransform(1, 0, 0, 1, 0, 0);
      const src = xa.getImageData(0, 0, W, H).data;
      // 2. la deformación líquida (ondas lentas) y la forma de la píldora
      const amp = H * 0.085 * k, f1 = r() * TAU, f2 = r() * TAU, kx = r.entre(1.6, 2.6), ky = r.entre(0.8, 1.4);
      const letra = new Uint8Array(W * H), dentro = new Uint8Array(W * H);
      const Ri = R - borde * 0.5;
      for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
        const i = py * W + px, ddx = px < R ? R - px : px > W - R ? px - (W - R) : 0, dyc = py - R;
        dentro[i] = ddx * ddx + dyc * dyc <= Ri * Ri && Math.abs(dyc) <= Ri ? 1 : 0;
        const u = px / W, v = py / H;
        const qx = Math.round(px + amp * Math.sin(TAU * (v * ky + u * kx * 0.5) + f1)), qy = Math.round(py + amp * 0.7 * Math.sin(TAU * (u * kx) + f2));
        if (qx >= 0 && qy >= 0 && qx < W && qy < H && src[(qy * W + qx) * 4 + 3] > 127) letra[i] = 1;
      }
      // 3. el eje del fondo: donde la letra más cercana de un lado y la del lado opuesto quedan lejos entre sí
      // (se mira a los dos vecinos opuestos en cuatro direcciones: sale un eje continuo, también en los huecos
      // cerrados de la letra)
      const d = distancias(letra, W, H), eje = new Uint8Array(W * H);
      const salto = (i, j) => { const ax = (i % W) + d.dx[i], ay = ((i / W) | 0) + d.dy[i], bx = (j % W) + d.dx[j], by = ((j / W) | 0) + d.dy[j]; return (ax - bx) * (ax - bx) + (ay - by) * (ay - by); };
      for (let py = 1; py < H - 1; py++) for (let px = 1; px < W - 1; px++) {
        const i = py * W + px;
        if (letra[i] || !dentro[i]) continue;
        const di = Math.sqrt(d.dx[i] * d.dx[i] + d.dy[i] * d.dy[i]);
        if (di < 1.2 * S) continue;
        const lim = Math.max(2.5 * S, 1.15 * di), l2 = lim * lim;
        if (salto(i - 1, i + 1) > l2 || salto(i - W, i + W) > l2 || salto(i - W - 1, i + W + 1) > l2 || salto(i - W + 1, i + W - 1) > l2) eje[i] = 1;
      }
      // fuera los trocitos de eje (motas): solo quedan los ejes de cierto largo
      const visto = new Uint8Array(W * H), pila = [], grupo = [], minimo = Math.max(6, Math.round(H * 0.12));
      for (let i0 = 0; i0 < W * H; i0++) {
        if (!eje[i0] || visto[i0]) continue;
        grupo.length = 0; pila.push(i0); visto[i0] = 1;
        while (pila.length) {
          const i = pila.pop(), px = i % W;
          grupo.push(i);
          for (const dd of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) {
            const j = i + dd, qx = j % W;
            if (j < 0 || j >= W * H || Math.abs(qx - px) > 1 || !eje[j] || visto[j]) continue;
            visto[j] = 1; pila.push(j);
          }
        }
        if (grupo.length < minimo) for (const i of grupo) eje[i] = 0;
      }
      // 4. tinta = la píldora, menos los canales sobre el eje (sin comerse la letra), hasta donde llega el lleno
      const de = distancias(eje, W, H), hasta = lerp(0.05, 0.42, k) * H, out = xa.createImageData(W, H), o = out.data, rgb = rgbDe(color);
      for (let i = 0; i < W * H; i++) {
        if (!dentro[i]) continue;
        const dl = Math.sqrt(d.dx[i] * d.dx[i] + d.dy[i] * d.dy[i]), dc = Math.sqrt(de.dx[i] * de.dx[i] + de.dy[i] * de.dy[i]);
        const tinta = letra[i] || (dc > canal / 2 && dl <= hasta);
        if (tinta) { o[4 * i] = rgb[0]; o[4 * i + 1] = rgb[1]; o[4 * i + 2] = rgb[2]; o[4 * i + 3] = 255; }
      }
      xa.clearRect(0, 0, W, H);
      xa.putImageData(out, 0, 0);
      if (S === 1) return a;
      const b = lienzo(W0, H0), xb = b.getContext('2d');
      xb.imageSmoothingEnabled = true; xb.imageSmoothingQuality = 'high';
      xb.drawImage(a, 0, 0, W0, H0);
      return b;
    });
  }
  define('capsula', 'CÁPSULA', [
    M('forma', 'FORMA', 0, 2, 0, 1, ['LLENA', 'RÓTULO', 'SÓLIDA']),
    M('tamano', 'TAMAÑO', 0, 1, 0.6), M('variacion', 'VARIACIÓN', 0, 1, 0.6),
  ], G => {
    const { ctx, x, y, w, h, g, A, t } = G, r = G.azar('capsula'), forma = A.forma;
    const L = letraDe(G.A0), texto = String(G.A0.texto == null ? '' : G.A0.texto);
    const H = Math.min(h, w * 0.6), cy = y + h / 2, top = cy - H / 2, bot = cy + H / 2;
    const nRem = forma === 0 ? 0 : A.variacion < 0.34 ? 0 : A.variacion < 0.67 ? 1 : 2;
    const lado = r() < 0.5 ? -1 : 1, estilo = r.elige(['partido', 'anillo', 'punto', 'mitad']), gap = H * 0.3;
    // contorno (lo elige la semilla): simple, doble (una segunda línea por dentro) o con sombra de línea
    const contorno = r.elige(['simple', 'simple', 'doble', 'sombra']);
    const sh = contorno === 'sombra' ? Math.max(2 * g, H * 0.07) : 0, d2 = contorno === 'doble' ? Math.max(3 * g, H * 0.08) : 0;
    let px0 = x, px1 = x + w;
    const F = new Path2D(), S = new Path2D(), rr = (H - sh) / 2, cr = top + rr;
    if (nRem === 2 || (nRem === 1 && lado < 0)) { simbolo(F, S, estilo, x + rr, cr, rr, 0, g); px0 = x + 2 * rr + gap; }
    if (nRem === 2 || (nRem === 1 && lado > 0)) { simbolo(F, S, estilo, x + w - rr, cr, rr, Math.PI, g); px1 = x + w - 2 * rr - gap; }
    if (px1 - px0 < H) px1 = px0 + H;
    const p0 = px0, p1 = px1 - sh, t0 = top, b0 = bot - sh, P = new Path2D(), Fp = new Path2D();
    if (forma === 2) { pildora(Fp, p0 + d2, t0 + d2, p1 - d2, b0 - d2); if (d2) pildora(P, p0 + g / 2, t0 + g / 2, p1 - g / 2, b0 - g / 2); }
    else {
      pildora(P, p0 + g / 2, t0 + g / 2, p1 - g / 2, b0 - g / 2);
      if (d2) pildora(P, p0 + d2 + g / 2, t0 + d2 + g / 2, p1 - d2 - g / 2, b0 - d2 - g / 2);
    }
    if (sh) {
      const Psh = new Path2D(), fuera = new Path2D();
      pildora(Psh, p0 + sh + g / 2, t0 + sh + g / 2, px1 - g / 2, bot - g / 2);
      fuera.rect(x, y, w, h); pildora(fuera, p0, t0, p1, b0);
      ctx.save(); ctx.clip(fuera, 'evenodd'); trazo(ctx, G.t2, g, 'butt', 'round'); ctx.stroke(Psh); ctx.restore();
    }
    ctx.fillStyle = G.tinta; ctx.fill(Fp);
    ctx.fillStyle = G.t2; ctx.fill(F);
    trazo(ctx, G.t2, g, 'butt', 'round'); ctx.stroke(P); ctx.stroke(S);
    const pw = p1 - p0 - 2 * d2, Hp = b0 - t0 - 2 * d2, cy0 = (t0 + b0) / 2;
    px0 = p0 + d2;
    let hueco = { x: px0 + Hp / 2, y: t0 + d2, w: Math.max(0, pw - Hp), h: Hp };
    if (texto) {
      if (forma === 0) {
        const ins = g * 1.5 + Hp * lerp(0.1, 0.03, A.tamano), iw = pw - 2 * ins, ih = Hp - 2 * ins;
        if (iw > 4 && ih > 4) {
          // respira: la rotulación se aprieta apenas a lo alto y vuelve
          const c = rotulacionLiquida(G, L, texto, iw, ih, A.variacion, G.tinta, G.clave), e = 1 - 0.03 * (0.5 - 0.5 * Math.cos(TAU * t));
          if (c) { ctx.imageSmoothingEnabled = true; ctx.drawImage(c, px0 + ins, t0 + d2 + ins + (ih * (1 - e)) / 2, iw, ih * e); }
          hueco = { x: px0 + ins, y: t0 + d2 + ins, w: iw, h: ih };
        }
      } else {
        // marquesina: el renglón corre a la izquierda y entra de nuevo por la derecha; a t=0 queda centrado
        const color = forma === 2 ? colorDe(G.P, G.A0.relleno, 'fondo') : G.tinta;
        const capR = altoMayuscula(L), cap0 = Hp * lerp(0.26, 0.5, A.tamano);
        let cuerpo = cap0 / capR;
        const chars = [...texto], espacio = () => cuerpo * capR * 0.3;
        const anchos = () => chars.map(c => (c === ' ' ? cuerpo * 0.3 : mide(L, c, cuerpo).ancho));
        let an = anchos(), total = an.reduce((s, a) => s + a, 0) + espacio() * (chars.length - 1);
        const libre = pw - Hp * 0.9;
        if (total > libre && total > 0) { cuerpo *= libre / total; an = anchos(); total = an.reduce((s, a) => s + a, 0) + espacio() * (chars.length - 1); }
        const periodo = Math.max(total + Hp * 1.2, pw), by = cy0 + (cuerpo * capR) / 2, T = new Path2D(), x0 = px0 + (pw - total) / 2 - frac(t) * periodo;
        const recorte = new Path2D();
        pildora(recorte, p0 + d2 + g, t0 + d2 + g, p1 - d2 - g, b0 - d2 - g);
        ctx.save(); ctx.clip(recorte);
        for (const base of [x0, x0 + periodo]) {
          let cx = base;
          chars.forEach((c, i) => { if (c !== ' ' && cx < p1 && cx + an[i] > p0) escribe(ctx, L, c, cx, by, cuerpo, color, T); cx += an[i] + espacio(); });
        }
        if (L.propia) { trazo(ctx, color, Math.max(g, (cuerpo * 0.7) / 6 / 1.1), 'round', 'round'); ctx.stroke(T); }
        ctx.restore();
      }
    }
    return { hueco };
  });

  // SELLOS (ref. 19): asteriscos, estrellas, cruces de registro, flechas y círculos partidos, en fila. Giran por
  // pasos: cuatro saltos cortos por vuelta, cada uno de una fracción de su simetría. Segunda tinta: alternados.
  const SELLOS = ['asterisco', 'estrella', 'registro', 'flecha', 'partido', 'mitad', 'cruz'];
  const SIMETRIA = { asterisco: 8, cruz: 4, mitad: 1, registro: 4, partido: 2 };
  const pasos = (t, n) => { const q = t * n, k = Math.floor(q), f = q - k; return (k + suave(f / 0.32)) / n; };
  define('sellos', 'SELLOS', [
    M('cantidad', 'CANTIDAD', 1, 9, 5, 1), M('tamano', 'TAMAÑO', 0.2, 1, 0.78), M('variacion', 'VARIACIÓN', 0, 1, 0.3),
  ], G => {
    const { ctx, x, y, w, h, g, A, t } = G;
    const fila = G.memo(() => {
      const r = G.azar('sellos'), sorteo = r.elige(SELLOS), base = SELLOS.includes(G.A0.sello) ? G.A0.sello : sorteo, nBase = r.elige([4, 5, 6, 8]), dir = r.elige([0, -Math.PI / 4, -Math.PI / 2]);
      const lista = [];
      for (let i = 0; i < A.cantidad; i++) {
        const otro = r() < A.variacion;
        lista.push({ tipo: otro ? r.elige(SELLOS) : base, n: otro ? r.elige([4, 5, 6, 8]) : nBase, sentido: r() < 0.5 ? -1 : 1, giro: dir, banda: r() < 0.75 ? 0 : Math.PI / 2, des: i * 0.11 });
      }
      return lista;
    });
    const F = new Path2D(), S = new Path2D(), F2 = new Path2D(), S2 = new Path2D(), slot = w / A.cantidad, R = (Math.min(h, slot) / 2) * A.tamano * 0.96;
    fila.forEach((q, i) => {
      let cx = x + slot * (i + 0.5), cy = y + h / 2, giro = 0;
      const p = pasos(frac(t + q.des), 4);
      if (q.tipo === 'estrella') giro = (TAU / q.n) * p * q.sentido;
      else if (q.tipo === 'flecha') { giro = q.giro; const e = R * 0.14 * Math.sin(TAU * p); cx += Math.cos(giro) * e; cy += Math.sin(giro) * e; }
      else giro = (TAU / (SIMETRIA[q.tipo] || 1)) * p * q.sentido + (q.tipo === 'partido' ? q.banda : 0);
      const dos = G.dos && i % 2 === 1;
      simbolo(dos ? F2 : F, dos ? S2 : S, q.tipo, cx, cy, R, giro, g, q.n);
    });
    ctx.fillStyle = G.tinta; ctx.fill(F);
    trazo(ctx, G.tinta, g, 'butt', 'miter'); ctx.stroke(S);
    if (G.dos) { ctx.fillStyle = G.tinta2; ctx.fill(F2); trazo(ctx, G.tinta2, g, 'butt', 'miter'); ctx.stroke(S2); }
    return {};
  });

  // VISOR (ref. 18): marcas de visor de un formato dentro de la caja: cuatro esquinas y cruz al centro. Respiran
  // (el largo de las marcas, como al enfocar). Con la imagen de fondo, perfil donde no se leen. Segunda tinta:
  // la cruz y los extras del centro.
  define('visor', 'VISOR', [
    M('tamano', 'TAMAÑO', 0, 1, 0.4), M('cantidad', 'CANTIDAD', 0, 3, 1, 1), M('variacion', 'VARIACIÓN', 0, 1, 0.2),
  ], G => {
    const { x, y, w, h, g, A, aj, t } = G;
    const q = G.memo(() => {
      const r = G.azar('visor'), fmt = r.elige([0, 0, 16 / 9, 2.39, 4 / 3, 1]), pad = Math.min(w, h) * 0.05 + g;
      let fw = w - 2 * pad, fh = h - 2 * pad;
      if (fmt) { if (fw / fh > fmt) fw = fh * fmt; else fh = fw / fmt; }
      return { fx: x + (w - fw) / 2, fy: y + (h - fh) / 2, fw, fh, centro: r.elige(['mas', 'hueco', 'circulo']) };
    });
    const { fx, fy, fw, fh } = q, L = Math.min(fw, fh) * lerp(0.04, 0.16, A.tamano) * (1 + 0.08 * seno(t));
    const estilo = A.variacion < 0.34 ? 'L' : A.variacion < 0.67 ? 'abierta' : 'cruz';
    const quieto = Math.abs(seno(t)) < 1e-9, X = v => (quieto ? aj.x(v) : v), Y = v => (quieto ? aj.y(v) : v);
    const items = [], S = new Path2D(), S2 = new Path2D();
    const marca = (dos, bx, fn) => { const R = new Path2D(); fn(R); (dos && G.dos ? S2 : S).addPath(R); items.push({ ruta: R, bx }); };
    const seg = (P, x0, y0, x1, y1) => { P.moveTo(X(x0), Y(y0)); P.lineTo(X(x1), Y(y1)); };
    const mas = (P, cx, cy, e, hueco) => {
      if (hueco) { seg(P, cx - e, cy, cx - hueco, cy); seg(P, cx + hueco, cy, cx + e, cy); seg(P, cx, cy - e, cx, cy - hueco); seg(P, cx, cy + hueco, cx, cy + e); }
      else { seg(P, cx - e, cy, cx + e, cy); seg(P, cx, cy - e, cx, cy + e); }
    };
    [[fx, fy, 1, 1], [fx + fw, fy, -1, 1], [fx, fy + fh, 1, -1], [fx + fw, fy + fh, -1, -1]].forEach(([cx, cy, dx, dy]) => {
      const bx = { x: Math.min(cx, cx + dx * L) - L * 0.5, y: Math.min(cy, cy + dy * L) - L * 0.5, w: L * 1.5, h: L * 1.5 };
      marca(false, bx, P => {
        if (estilo === 'L') { P.moveTo(X(cx), Y(cy + dy * L)); P.lineTo(X(cx), Y(cy)); P.lineTo(X(cx + dx * L), Y(cy)); }
        else if (estilo === 'abierta') { const e = L * 0.3; seg(P, cx, cy + dy * L, cx, cy + dy * e); seg(P, cx + dx * e, cy, cx + dx * L, cy); }
        else mas(P, cx, cy, L * 0.5, 0);
      });
    });
    const mx = fx + fw / 2, my = fy + fh / 2, c = L * 0.55;
    if (A.cantidad >= 1) marca(true, { x: mx - c, y: my - c, w: 2 * c, h: 2 * c }, P => {
      if (q.centro === 'mas') mas(P, mx, my, c, 0);
      else if (q.centro === 'hueco') mas(P, mx, my, c, c * 0.4);
      else { mas(P, mx, my, c, 0); circulo(P, X(mx), Y(my), c * 0.5); }
    });
    if (A.cantidad >= 2) {
      const e = L * 0.4;
      [[mx, fy, mx, fy + e], [mx, fy + fh, mx, fy + fh - e], [fx, my, fx + e, my], [fx + fw, my, fx + fw - e, my]].forEach(s =>
        marca(false, { x: Math.min(s[0], s[2]) - e, y: Math.min(s[1], s[3]) - e, w: Math.abs(s[2] - s[0]) + 2 * e, h: Math.abs(s[3] - s[1]) + 2 * e }, P => seg(P, s[0], s[1], s[2], s[3])));
    }
    if (A.cantidad >= 3) for (const a of [1 / 3, 2 / 3]) for (const bb of [1 / 3, 2 / 3]) {
      const cx = fx + fw * a, cy = fy + fh * bb, e = L * 0.16;
      marca(true, { x: cx - 2 * e, y: cy - 2 * e, w: 4 * e, h: 4 * e }, P => mas(P, cx, cy, e, 0));
    }
    ayudas(G, items, G.tinta, g);
    trazo(G.ctx, G.tinta, g, 'butt', 'miter'); G.ctx.stroke(S);
    trazo(G.ctx, G.t2, g, 'butt', 'miter'); G.ctx.stroke(S2);
    return { hueco: { x: fx, y: fy, w: fw, h: fh } };
  });

  // MARCO (ref. 17): marialuisa de esquinas redondas con rótulos chicos en la orilla; sin margen, un filete.
  // El primer rótulo es un contador de cuadros que avanza con t y vuelve. Con la imagen de fondo, placa bajo
  // los rótulos que no se leen. Segunda tinta: los rótulos.
  const ROTULOS = ['24A', '25', 'LADO B', 'TOMA 03', 'F 8', '1/250', 'ISO 400', '35 MM', 'A1', 'B2', 'N° 07', 'ROLLO 4', 'ESC 1:1'];
  define('marco', 'MARCO', [
    M('tamano', 'TAMAÑO', 0, 1, 0.35), M('variacion', 'VARIACIÓN', 0, 1, 0.4), M('cantidad', 'CANTIDAD', 0, 4, 2, 1),
  ], G => {
    const { ctx, x, y, w, h, g, A, t } = G;
    const geo = G.memo(() => {
      const { aj } = G, r = G.azar('marco'), mm = Math.min(w, h);
      const m = A.tamano * mm * 0.07, rad = A.variacion * mm * 0.07, filete = m < g * 1.5;
      const F = new Path2D(), S = new Path2D();
      let hx, hy, hw, hh;
      if (filete) {
        const x0 = aj.x(x + g / 2), y0 = aj.y(y + g / 2), x1 = aj.x(x + w - g / 2), y1 = aj.y(y + h - g / 2);
        redondo(S, x0, y0, x1 - x0, y1 - y0, rad);
        hx = x0 + g / 2; hy = y0 + g / 2; hw = x1 - x0 - g; hh = y1 - y0 - g;
      } else {
        hx = aj.bx(x + m); hy = aj.by(y + m); hw = aj.bx(x + w - m) - hx; hh = aj.by(y + h - m) - hy;
        F.rect(x, y, w, h);
        redondo(F, hx, hy, hw, hh, rad);
      }
      // rótulos: calados en la marialuisa si cabe en ella (color de relleno); si no, dentro de la imagen
      const alto = Math.max(4.5 * g, mm * 0.011), u = alto / 6, enMarco = !filete && m >= alto * 1.9;
      const pad = enMarco ? Math.max(rad, m) : Math.max(rad * 0.45, alto * 1.2);
      const sitios = ['abajo-izq', 'abajo-ci', 'abajo-cd', 'abajo-der', 'arriba-izq', 'arriba-der'], textos = ROTULOS.slice(), lista = [];
      const base = r.entero(1, 40);
      for (let i = 0; i < A.cantidad; i++) {
        const sitio = sitios.splice(Math.floor(r() * (i < 2 ? 4 : sitios.length)), 1)[0];
        lista.push({ sitio, txt: i === 0 ? null : textos.splice(Math.floor(r() * textos.length), 1)[0] });
      }
      return { F, S, enMarco, alto, u, pad, m, lista, base, lt: Math.max(g * 0.9, alto / 7), hueco: { x: hx, y: hy, w: hw, h: hh }, radio: rad };
    });
    const { hueco: hu, alto, u, pad, m } = geo, T = new Path2D(), items = [], puestos = [];
    const SITIOS = ['abajo-izq', 'abajo-ci', 'abajo-cd', 'abajo-der', 'arriba-izq', 'arriba-der'];
    for (const it of geo.lista) {
      const txt = it.txt || 'CUADRO ' + String((geo.base + Math.floor(t * 24)) % 100).padStart(2, '0');
      const ancho = unidadesRotulo(it.txt || 'CUADRO 00') * u;
      // si choca con uno ya puesto, prueba los otros lugares; si ninguno sirve, no va
      let bx = null;
      for (const sitio of [it.sitio].concat(SITIOS.filter(s => s !== it.sitio))) {
        const abajo = sitio.startsWith('abajo');
        const by = geo.enMarco ? (abajo ? hu.y + hu.h + (m + alto) / 2 : y + (m + alto) / 2) : abajo ? hu.y + hu.h - pad * 0.8 : hu.y + pad * 0.8 + alto;
        const lx = sitio.endsWith('izq') ? hu.x + pad : sitio.endsWith('der') ? hu.x + hu.w - pad - ancho : sitio.endsWith('ci') ? hu.x + hu.w * 0.44 - ancho : hu.x + hu.w * 0.56;
        const cand = { x: lx, y: by - alto, w: ancho, h: alto };
        if (lx >= hu.x && lx + ancho <= hu.x + hu.w && !puestos.some(p => cand.x < p.x + p.w + alto * 1.5 && p.x < cand.x + cand.w + alto * 1.5 && Math.abs(cand.y - p.y) < alto * 1.5)) { bx = cand; break; }
      }
      if (!bx) continue;
      puestos.push(bx);
      const R = new Path2D();
      rotuloEn(R, txt, bx.x, bx.y + alto, u);
      T.addPath(R);
      if (!geo.enMarco) items.push({ ruta: R, bx, texto: true, pad: alto * 0.5 });
    }
    ctx.fillStyle = G.tinta; ctx.fill(geo.F, 'evenodd');
    trazo(ctx, G.tinta, g); ctx.stroke(geo.S);
    const color = geo.enMarco ? colorDe(G.P, G.A0.relleno, 'fondo') : G.t2;
    if (!geo.enMarco) ayudas(G, items, color, geo.lt);
    trazo(ctx, color, geo.lt, 'round', 'round'); ctx.stroke(T);
    // el hueco tiene esquinas redondas: quien pone la imagen puede recortarla con `radio`
    return { hueco: geo.hueco, radio: geo.radio };
  });

  // UMBRAL (ref. 19, recuadro inferior derecho): la imagen de fondo (ajustes.fuente) recortada bajo la caja y
  // pasada a una tinta por umbral LOCAL (compara cada punto con su vecindario: salen los bordes y la textura, no
  // manchas), en un filete de esquinas redondas. El umbral respira apenas. Segunda tinta: lo que no es tinta
  // (dúo tono); sin ella, transparente.
  define('umbral', 'FOTO EN UNA TINTA', [
    M('tamano', 'ACERCAR', 0, 1, 0.3), M('variacion', 'TINTA', 0, 1, 0.5), M('cantidad', 'DETALLE', 0, 3, 2, 1),
  ], G => {
    const { ctx, x, y, w, h, g, A, t } = G, f = G.A0.fuente;
    const geo = G.memo(() => { const r = G.azar('umbral'); return { rad: r.entre(0.025, 0.07) * Math.min(w, h), fx: r.entre(0.35, 0.65), fy: r.entre(0.35, 0.65), filete: r() < 0.85 }; });
    const rad = geo.rad, marco = new Path2D();
    redondo(marco, x + g / 2, y + g / 2, w - g, h - g, rad);
    const W = Math.max(4, Math.round(w * G.s)), H = Math.max(4, Math.round(h * G.s));
    const fw = f ? f.width || f.naturalWidth || f.videoWidth : 0;
    if (f && fw) {
      const base = LIENZOS.da('UM|' + G.clave + '|' + W + 'x' + H, () => {
        const fh = f.height || f.naturalHeight || f.videoHeight, fc = G.A0.fuenteCaja || { x: 0, y: 0, w: ctx.canvas.width / G.s, h: ctx.canvas.height / G.s };
        const kx = fw / fc.w, ky = fh / fc.h, z = lerp(1, 3, A.tamano), rec = G.A0.recorte || 'detalle';
        let sw = (w * kx) / z, shh = (h * ky) / z, sx = (x - fc.x) * kx + (w * kx - sw) * geo.fx, sy = (y - fc.y) * ky + (h * ky - shh) * geo.fy;
        if (rec && typeof rec === 'object') { sx = +rec.x || 0; sy = +rec.y || 0; sw = +rec.w || sw; shh = +rec.h || shh; }
        else if (rec === 'detalle') {
          // la ventana de la imagen con más contraste (desviación de la luz en el mapa chico: claros y oscuros
          // juntos, como una ola sobre la arena); la semilla elige entre las cinco mejores
          const mf = G.mapa();
          if (mf) {
            const { m } = mf, ex = m.w / fw, ey = m.h / fh, vw = Math.max(2, Math.round(sw * ex)), vh = Math.max(2, Math.round(shh * ey));
            const I = new Float64Array((m.w + 1) * (m.h + 1)), I2 = new Float64Array((m.w + 1) * (m.h + 1));
            for (let j = 0; j < m.h; j++) {
              let s = 0, s2 = 0;
              for (let i = 0; i < m.w; i++) {
                const l = Math.sqrt(m.lum[j * m.w + i]), q = (j + 1) * (m.w + 1) + i + 1;
                s += l; s2 += l * l; I[q] = I[q - m.w - 1] + s; I2[q] = I2[q - m.w - 1] + s2;
              }
            }
            const suma = (T, i, j) => T[(j + vh) * (m.w + 1) + i + vw] - T[j * (m.w + 1) + i + vw] - T[(j + vh) * (m.w + 1) + i] + T[j * (m.w + 1) + i];
            const cand = [], pasoX = Math.max(1, Math.round(vw / 4)), pasoY = Math.max(1, Math.round(vh / 4)), n = vw * vh;
            for (let j = 0; j + vh <= m.h; j += pasoY) for (let i = 0; i + vw <= m.w; i += pasoX) {
              const media = suma(I, i, j) / n;
              cand.push([suma(I2, i, j) / n - media * media, i, j]);
            }
            cand.sort((a, b) => b[0] - a[0]);
            // las cinco mejores que no se encimen entre sí; la semilla elige una
            const buenas = [];
            for (const q of cand) { if (buenas.every(o => Math.abs(o[1] - q[1]) > vw * 0.6 || Math.abs(o[2] - q[2]) > vh * 0.6)) buenas.push(q); if (buenas.length >= 5) break; }
            const el = buenas[Math.min(buenas.length - 1, Math.floor(((geo.fx - 0.35) / 0.3) * 5))];
            if (el) { sx = el[1] / ex; sy = el[2] / ey; }
          }
        }
        sx = clamp(sx, 0, Math.max(0, fw - sw)); sy = clamp(sy, 0, Math.max(0, fh - shh));
        const c = lienzo(W, H), xc = c.getContext('2d', { willReadFrequently: true });
        xc.imageSmoothingEnabled = true; xc.imageSmoothingQuality = 'high';
        xc.drawImage(f, sx, sy, sw, shh, 0, 0, W, H);
        const d = xc.getImageData(0, 0, W, H).data, lum0 = new Float32Array(W * H), lum = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++) lum0[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2];
        // un suavizado chico antes del umbral: quita el grano y deja los bordes
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          let s = 0, n = 0;
          for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < W && jj < H) { s += lum0[jj * W + ii]; n++; } }
          lum[j * W + i] = s / n;
        }
        // media local por imagen integral
        const rr = A.cantidad === 0 ? 0 : Math.max(2, Math.round(Math.min(W, H) * [0, 0.2, 0.09, 0.04][A.cantidad]));
        const I = new Float64Array((W + 1) * (H + 1));
        for (let j = 0; j < H; j++) { let s = 0; for (let i = 0; i < W; i++) { s += lum[j * W + i]; I[(j + 1) * (W + 1) + i + 1] = I[j * (W + 1) + i + 1] + s; } }
        let total = 0;
        for (let i = 0; i < W * H; i++) total += lum[i];
        const global = total / (W * H), media = new Float32Array(W * H);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          if (!rr) { media[j * W + i] = global; continue; }
          const i0 = Math.max(0, i - rr), i1 = Math.min(W, i + rr + 1), j0 = Math.max(0, j - rr), j1 = Math.min(H, j + rr + 1);
          const s = I[j1 * (W + 1) + i1] - I[j0 * (W + 1) + i1] - I[j1 * (W + 1) + i0] + I[j0 * (W + 1) + i0];
          media[j * W + i] = 0.75 * (s / ((i1 - i0) * (j1 - j0))) + 0.25 * global;
        }
        return { lum, media, c, xc, img: xc.createImageData(W, H) };
      });
      const sesgo = lerp(28, -28, A.variacion) + 3 * seno(t), tinta = rgbDe(G.tinta), otra = G.dos ? rgbDe(G.tinta2) : null, o = base.img.data;
      for (let i = 0; i < W * H; i++) {
        const a = clamp((base.lum[i] - base.media[i] - sesgo) / 6 + 0.5, 0, 1);
        if (otra) { o[4 * i] = lerp(otra[0], tinta[0], a); o[4 * i + 1] = lerp(otra[1], tinta[1], a); o[4 * i + 2] = lerp(otra[2], tinta[2], a); o[4 * i + 3] = 255; }
        else { o[4 * i] = tinta[0]; o[4 * i + 1] = tinta[1]; o[4 * i + 2] = tinta[2]; o[4 * i + 3] = 255 * a; }
      }
      base.xc.putImageData(base.img, 0, 0);
      ctx.save(); ctx.clip(marco);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(base.c, x, y, w, h);
      ctx.restore();
    }
    if (geo.filete || !f) { trazo(ctx, G.tinta, g); ctx.stroke(marco); }
    return { hueco: { x, y, w, h }, radio: rad };
  });

  // VENTANA (video): ventana de escritorio antiguo en píxel, con barra de título, icono, destellos y tres
  // botones; deja el hueco para una capa (lo devuelve en `hueco`). El título nunca se corta a media palabra:
  // primero sale el icono, luego baja a medio cuerpo, luego se van palabras enteras (con «…»). Los destellos
  // titilan. Segunda tinta: título e icono.
  const LUNA = ['..###..', '.##....', '##.....', '##.....', '##.....', '.##....', '..###..'];
  const DESTELLO = ['...#...', '...#...', '..###..', '#######', '..###..', '...#...', '...#...'];
  function pixelDe(G, k) {
    if (G.A0.pixel > 0) return G.A0.pixel;
    return Math.max(1, Math.round(ladoDe(G.ctx) * lerp(1 / 420, 1 / 150, k))) / G.s;
  }
  define('ventana', 'VENTANA', [
    M('tamano', 'TAMAÑO', 0, 1, 0.5), M('cantidad', 'BOTONES', 0, 3, 3, 1), M('variacion', 'VARIACIÓN', 0, 1, 0.4),
  ], G => {
    const { ctx, x, y, w, h, A, t } = G, p = pixelDe(G, A.tamano);
    const geo = G.memo(() => {
      const r = G.azar('ventana');
      const i0 = Math.ceil(x / p - 1e-6), j0 = Math.ceil(y / p - 1e-6), i1 = Math.floor((x + w) / p + 1e-6) - 1, j1 = Math.floor((y + h) / p + 1e-6) - 1;
      if (i1 - i0 < 30 || j1 - j0 < 24) return null;
      const C = new Celdas(), R = new Celdas(), CT = new Celdas(), bh = 11, jb = j0 + 3 + bh;
      C.caja(i0, j0, i1, j1); C.caja(i0 + 2, j0 + 2, i1 - 2, j1 - 2); C.linea(i0 + 2, jb, i1 - 2, jb);
      R.caja(i0 + 1, j0 + 1, i1 - 1, j1 - 1); R.rect(i0 + 3, j0 + 3, i1 - 3, jb - 1);
      const bisel = r() < 0.65, centrado = r() < 0.4;
      let bx = i1 - 4;
      ['cerrar', 'maximizar', 'minimizar'].slice(0, A.cantidad).forEach(b => {
        const b0 = bx - 8, by = j0 + 4;
        C.caja(b0, by, bx, by + 8);
        if (bisel) { C.linea(b0 + 1, by + 7, bx - 1, by + 7); C.linea(bx - 1, by + 1, bx - 1, by + 7); }
        if (b === 'cerrar') { C.linea(b0 + 2, by + 2, b0 + 5, by + 5); C.linea(b0 + 5, by + 2, b0 + 2, by + 5); }
        else if (b === 'maximizar') { C.caja(b0 + 2, by + 2, b0 + 5, by + 5); C.linea(b0 + 2, by + 3, b0 + 5, by + 3); }
        else C.linea(b0 + 2, by + 5, b0 + 5, by + 5);
        bx = b0 - 2;
      });
      // título: entero si cabe (con icono, sin icono, a medio cuerpo); si no, palabras enteras con «…»
      const icono0 = r.elige(['luna', 'luna', 'destello', 'nada']), palabras = String(G.A0.texto == null ? 'SIN TÍTULO' : G.A0.texto).toUpperCase().trim().split(/\s+/).filter(Boolean);
      const medio = p * G.s >= 2, libre = bx - 3 - (i0 + 5);
      let el = null;
      const ligeras = new Set(['DE', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'EN', 'DEL', 'A', 'AL', 'CON', 'POR', 'UN', 'UNA', 'E', 'O']);
      for (let n = palabras.length; n >= 1 && !el; n--) {
        if (n < palabras.length && n > 1 && ligeras.has(palabras[n - 1])) continue;   // no termina en «de», «la»…
        const txt = palabras.slice(0, n).join(' ') + (n < palabras.length ? '…' : '');
        for (const [esc, ico] of [[1, true], [1, false], [0.5, true], [0.5, false]]) {
          if (esc < 1 && !medio) continue;
          const con = ico && icono0 !== 'nada';
          if (!ico && icono0 === 'nada') continue;
          if ((con ? 10 : 0) + unidadesRotulo(txt) * esc <= libre) { el = { txt, esc, icono: con ? icono0 : 'nada' }; break; }
        }
      }
      if (!el) el = { txt: '', esc: 1, icono: icono0 };
      const ancho = (el.icono !== 'nada' ? 10 : 0) + Math.ceil(unidadesRotulo(el.txt) * el.esc);
      let tx = i0 + 5;
      if (centrado) tx += Math.max(0, Math.floor((libre - ancho) / 2));
      const inicio = tx;
      if (el.icono !== 'nada') { CT.sprite(tx, j0 + 5, el.icono === 'luna' ? LUNA : DESTELLO); tx += 10; }
      const CTm = new Celdas();
      let fin = tx;
      if (el.txt) {
        if (el.esc === 1) fin = tx + rotuloCeldas(CT, el.txt, tx, j0 + 5);
        else { const top = (j0 + 3) * 2 + Math.floor((22 - 7) / 2); fin = tx + Math.ceil(rotuloCeldas(CTm, el.txt, tx * 2, top) / 2); }
      }
      // barra: lisa con destellos (titilan), a rayas o en trama
      const v = A.variacion, tramosB = [[fin + 3, bx - 1]], destellos = [], rayas = [];
      if (inicio - 3 > i0 + 4) tramosB.push([i0 + 3, inicio - 3]);
      for (const [l0, l1] of tramosB) {
        if (v < 0.34) {
          const n = Math.round(((l1 - l0) / 40) * (1 + v * 9 + r() * 2)), usados = [];
          for (let k = 0; k < n && l1 - l0 > 6; k++) {
            const ci = r.entero(l0 + 1, l1 - 2), cj = r.entero(j0 + 5, j0 + 11);
            if (usados.some(u => Math.abs(u - ci) < 5)) continue;
            usados.push(ci);
            destellos.push({ ci, cj, mas: r() < 0.5, fase: r() });
          }
        } else if (l1 - l0 > 2) rayas.push([l0, l1]);
      }
      return { C: C.ruta(p), R: R.ruta(p), T: CT.ruta(p), Tm: CTm.ruta(p / 2), destellos, rayas, j0, jb, hueco: { x: (i0 + 3) * p, y: (jb + 1) * p, w: (i1 - i0 - 5) * p, h: (j1 - 3 - jb) * p } };
    }, p);
    if (!geo) return null;
    if (G.A0.relleno) { ctx.fillStyle = colorDe(G.P, G.A0.relleno); ctx.fill(geo.R); }
    ctx.fillStyle = G.tinta; ctx.fill(geo.C);
    // destellos que titilan; en las rayas o la trama, un claro de tres celdas que barre la barra una vez por
    // vuelta (a t=0 está fuera)
    const D = new Celdas();
    for (const d of geo.destellos) {
      if (frac(t * 2 + d.fase) > 0.72) continue;
      D.pon(d.ci, d.cj);
      if (d.mas && frac(t * 2 + d.fase) < 0.5) { D.pon(d.ci - 1, d.cj); D.pon(d.ci + 1, d.cj); D.pon(d.ci, d.cj - 1); D.pon(d.ci, d.cj + 1); }
    }
    for (const [l0, l1] of geo.rayas) {
      const claro = l0 - 4 + Math.floor(frac(t) * (l1 - l0 + 5));
      for (let j = geo.j0 + 4; j <= geo.jb - 2; j++) for (let i = l0; i <= l1; i++) {
        if (i >= claro && i < claro + 3) continue;
        if (A.variacion < 0.67 ? j % 2 === (geo.j0 + 4) % 2 : (i + j) % 2 === 0) D.pon(i, j);
      }
    }
    ctx.fill(D.ruta(p));
    ctx.fillStyle = G.t2; ctx.fill(geo.T); ctx.fill(geo.Tm);
    return { hueco: geo.hueco };
  });

  // BURBUJAS (video): círculos de línea con su media luna, un reflejo de ventana y trama por dentro, que derivan
  // en lazos cerrados sin tocar las orillas. En píxel, la orilla del lado de la luz va en trama. Segunda tinta:
  // la media luna.
  define('burbujas', 'BURBUJAS', [
    M('cantidad', 'CANTIDAD', 1, 30, 9, 1), M('tamano', 'TAMAÑO', 0, 1, 0.5), M('variacion', 'VARIACIÓN', 0, 1, 0.5),
  ], G => {
    const { ctx, x, y, w, h, g, A, t } = G, p = G.A0.pixel > 0 ? G.A0.pixel : 0;
    const bs = G.memo(() => {
      const r = G.azar('burbujas'), mm = Math.min(w, h);
      const rmax = mm * lerp(0.06, 0.2, A.tamano), rmin = rmax * lerp(0.95, 0.22, A.variacion), amp = mm * lerp(0.015, 0.1, A.variacion);
      const margen = (p || g) * 2.5, luz = -Math.PI / 4 + r.entre(-0.35, 0.35), lista = [];
      for (let i = 0; i < A.cantidad; i++) {
        let rr = lerp(rmin, rmax, Math.pow(r(), 1.7)), ax = amp * r.entre(0.4, 1), ay = amp * r.entre(0.4, 1);
        const lim = mm / 2 - margen, ocupa = rr + Math.max(ax, ay);
        if (ocupa > lim) { const f = lim / ocupa; rr *= f; ax *= f; ay *= f; }
        const x0 = x + margen + rr + ax, x1 = x + w - margen - rr - ax, y0 = y + margen + rr + ay, y1 = y + h - margen - rr - ay;
        let mejor = [x0, y0], dMejor = -Infinity;
        for (let c = 0; c < 32; c++) {
          const cx = r.entre(x0, x1), cy = r.entre(y0, y1);
          let d = Infinity;
          for (const o of lista) d = Math.min(d, Math.hypot(cx - o.cx, cy - o.cy) - rr - o.r - 0.7 * (Math.max(ax, ay) + Math.max(o.ax, o.ay)));
          if (d > dMejor) { dMejor = d; mejor = [cx, cy]; }
        }
        lista.push({ cx: mejor[0], cy: mejor[1], r: rr, ax, ay, fx: r.elige([1, 1, 2]), fy: r.elige([1, 2]), px: r() * TAU, py: r() * TAU, trama: r.entre(0.25, 0.6) });
      }
      return { lista, luz };
    }, p);
    const luz = bs.luz, cl = Math.cos(luz), sl = Math.sin(luz);
    if (p) {
      const C = new Celdas(), C2 = new Celdas();
      for (const b of bs.lista) {
        const cx = b.cx + b.ax * Math.sin(TAU * b.fx * t + b.px), cy = b.cy + b.ay * Math.sin(TAU * b.fy * t + b.py);
        const R = Math.max(2, Math.round(b.r / p)), ci = Math.round(cx / p), cj = Math.round(cy / p);
        C.circulo(ci, cj, R, (dx, dy) => dx * cl + dy * sl < R * 0.25 || ((ci + dx + cj + dy) & 1) === 0);
        const o = Math.max(1, Math.round(R * 0.12)), ox = o * cl, oy = o * sl, r2 = (R - 0.5) * (R - 0.5);
        for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
          const dd = di * di + dj * dj;
          if (dd > r2) continue;
          if ((di - ox) * (di - ox) + (dj - oy) * (dj - oy) > r2) { (G.dos ? C2 : C).pon(ci + di, cj + dj); continue; }
          // trama por dentro: una banda del lado de la sombra, en puntos sueltos
          const lado = -(di * cl + dj * sl) / R;
          if (R >= 5 && lado > 0.1 && lado < 0.1 + b.trama && dd < (R - 2) * (R - 2) && ((ci + di + 2 * (cj + dj)) & 3) === 0) C.pon(ci + di, cj + dj);
        }
        // reflejo: un arco y una ventanita del lado de la luz
        const rg = Math.max(1, Math.round(R * 0.62));
        C.circulo(ci, cj, rg, (dx, dy) => Math.cos(Math.atan2(dy, dx) - luz) > 0.9);
        if (R >= 6) { const vx = Math.round(ci + cl * R * 0.42), vy = Math.round(cj + sl * R * 0.42); C.rect(vx - 1, vy - 1, vx, vy); }
      }
      ctx.fillStyle = G.tinta; ctx.fill(C.ruta(p));
      if (G.dos) { ctx.fillStyle = G.tinta2; ctx.fill(C2.ruta(p)); }
      return {};
    }
    const S = new Path2D(), F = new Path2D(), B = new Path2D(), Tr = new Path2D(), Rf = new Path2D();
    for (const b of bs.lista) {
      const cx = b.cx + b.ax * Math.sin(TAU * b.fx * t + b.px), cy = b.cy + b.ay * Math.sin(TAU * b.fy * t + b.py), R = b.r;
      circulo(S, cx, cy, R);
      const o = Math.min(R * 0.16, Math.max(g * 1.6, R * 0.1)), beta = Math.acos(o / (2 * R)), bx = cx + o * cl, by = cy + o * sl;
      F.moveTo(cx + R * Math.cos(luz + beta), cy + R * Math.sin(luz + beta));
      F.arc(cx, cy, R, luz + beta, luz + TAU - beta, false);
      F.arc(bx, by, R, luz + Math.PI + beta, luz + Math.PI - beta, true);
      F.closePath();
      const rg = R * 0.66;
      B.moveTo(cx + rg * Math.cos(luz - 0.36), cy + rg * Math.sin(luz - 0.36));
      B.arc(cx, cy, rg, luz - 0.36, luz + 0.36);
      // reflejo de ventana: un sector de anillo delgado y un punto
      const a0 = luz + 0.55, a1 = luz + 0.95, r0 = R * 0.52, r1 = R * 0.7;
      Rf.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0); Rf.arc(cx, cy, r0, a0, a1); Rf.arc(cx, cy, r1, a1, a0, true); Rf.closePath();
      circulo(Rf, cx + Math.cos(luz - 0.75) * R * 0.6, cy + Math.sin(luz - 0.75) * R * 0.6, Math.max(g, R * 0.045));
      // trama: puntos finos en una banda del lado de la sombra
      if (R > 10 * g) {
        const paso = Math.max(3.2 * g, R * 0.1), rp = Math.max(g * 0.55, paso * 0.16);
        for (let yy = -R; yy <= R; yy += paso) for (let xx = -R + ((Math.round(yy / paso) & 1) * paso) / 2; xx <= R; xx += paso) {
          const dd = Math.hypot(xx, yy), lado = -(xx * cl + yy * sl) / R;
          if (dd < R * 0.86 && lado > 0.12 && lado < 0.12 + b.trama) circulo(Tr, cx + xx, cy + yy, rp);
        }
      }
    }
    ctx.fillStyle = G.t2; ctx.fill(F);
    ctx.fillStyle = G.tinta; ctx.fill(Tr); ctx.fill(Rf);
    trazo(ctx, G.tinta, g); ctx.stroke(S);
    trazo(ctx, G.tinta, g, 'round'); ctx.stroke(B);
    return {};
  });

  // RAMAS (video): líneas quebradas a 45° que crecen desde un borde y se ramifican. Cada raíz crece, se queda y
  // se recoge hacia su raíz en su turno de la vuelta (aparicion 'crecer'), o aparece y se va DE GOLPE, por
  // tramos enteros (aparicion 'golpe'). Varios colores con ajustes.tintas; tinta2 la dobla con una segunda línea.
  const RUMBOS = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0]];
  function crecer(G, p, borde) {
    const { x, y, w, h, g, A } = G, r = G.azar('ramas');
    const vertical = borde === 'abajo' || borde === 'arriba', largo = vertical ? w : h, hondo = vertical ? h : w;
    const u = p || 1, margen = (p || g) * 2;
    let s = Math.min(w, h) * lerp(0.02, 0.065, A.tamano);
    if (p) s = Math.max(2, Math.round(s / p));
    const sl = p ? s * p : s, nx = Math.floor((largo - 2 * margen) / sl), ny = Math.floor((hondo - margen - (p || g)) / sl);
    if (nx < 3 || ny < 3) return null;
    const o0 = (vertical ? x : y) + (largo - nx * sl) / 2;
    const ini = borde === 'abajo' ? y + h - (p ? p : g / 2) : borde === 'arriba' ? y + (p ? 0 : g / 2) : borde === 'izquierda' ? x + (p ? 0 : g / 2) : x + w - (p ? p : g / 2);
    const lugar = (i, j) => {
      const a = o0 + i * sl, b = j * sl;
      let px, py;
      if (borde === 'abajo') { px = a; py = ini - b; } else if (borde === 'arriba') { px = a; py = ini + b; }
      else if (borde === 'izquierda') { px = ini + b; py = a; } else { px = ini - b; py = a; }
      return p ? [Math.round(px / u), Math.round(py / u)] : [px, py];
    };
    const ocupado = new Uint8Array((nx + 1) * (ny + 1)), cruces = new Set(), idx = (i, j) => j * (nx + 1) + i;
    const n = A.cantidad, raices = [];
    for (let k = 0; k < n; k++) {
      let i = clamp(Math.round(((k + 0.5 + r.entre(-0.3, 0.3)) / n) * nx), 1, nx - 1);
      while (raices.includes(i) && i < nx - 1) i++;
      if (!raices.includes(i)) raices.push(i);
    }
    const pRama = lerp(0.03, 0.17, A.variacion), activos = [], ramas = [];
    raices.forEach((i, k) => {
      ocupado[idx(i, 0)] = 1;
      activos.push({ i, j: 0, rumbo: 2, recto: 0, d: 0, resta: Math.round(ny * r.entre(0.55, 1.05)), raiz: k, prof: 0, pts: [[i, 0]], ds: [0], dirs: [], hor: 0 });
    });
    const vale = (i, j, di, dj) => {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || ni > nx || nj < 0 || nj > ny || ocupado[idx(ni, nj)]) return false;
      return !(di && dj && cruces.has(Math.min(i, ni) * 4096 + Math.min(j, nj)));
    };
    for (let vuelta = 0; activos.length && vuelta < 4000; vuelta++) {
      for (let a = activos.length - 1; a >= 0; a--) {
        const q = activos[a];
        let rumbo = q.rumbo;
        if (q.recto >= 2 && r() < 0.24) rumbo = clamp(rumbo + (r() < 0.5 ? -1 : 1), 0, 4);
        if ((rumbo === 0 || rumbo === 4) && q.hor >= r.entero(1, 3)) rumbo = rumbo === 0 ? 1 : 3;
        if (q.j < 2 && q.prof === 0) rumbo = 2;
        const prueba = [rumbo, rumbo + (r() < 0.5 ? -1 : 1)].map(v => clamp(v, 0, 4));
        prueba.push(prueba[1] === rumbo - 1 ? clamp(rumbo + 1, 0, 4) : clamp(rumbo - 1, 0, 4));
        const elegido = q.resta > 0 ? prueba.find(v => vale(q.i, q.j, RUMBOS[v][0], RUMBOS[v][1])) : undefined;
        if (elegido === undefined) {
          if (q.pts.length > 1) ramas.push(q);
          activos.splice(a, 1);
          continue;
        }
        const [di, dj] = RUMBOS[elegido], ni = q.i + di, nj = q.j + dj;
        if (di && dj) cruces.add(Math.min(q.i, ni) * 4096 + Math.min(q.j, nj));
        ocupado[idx(ni, nj)] = 1;
        q.recto = elegido === q.rumbo ? q.recto + 1 : 0;
        q.hor = dj === 0 ? q.hor + 1 : 0;
        q.rumbo = elegido; q.i = ni; q.j = nj; q.d += di && dj ? Math.SQRT2 : 1; q.resta--;
        q.pts.push([ni, nj]); q.ds.push(q.d); q.dirs.push(elegido);
        if (q.prof < 3 && q.resta > 3 && r() < pRama) {
          const nr = clamp(elegido + r.elige([-2, -1, 1, 2]), 0, 4);
          if (nr !== elegido) activos.push({ i: ni, j: nj, rumbo: nr, recto: 0, d: q.d, resta: Math.round(q.resta * r.entre(0.35, 0.8)), raiz: q.raiz, prof: q.prof + 1, pts: [[ni, nj]], ds: [q.d], dirs: [], hor: 0 });
        }
      }
    }
    const total = raices.map(() => 0);
    for (const q of ramas) total[q.raiz] = Math.max(total[q.raiz], q.ds[q.ds.length - 1]);
    const fases = raices.map((_, k) => frac(k / raices.length + r.entre(-0.07, 0.07)));
    const colores = raices.map(() => r());
    const lista = ramas.map(q => {
      // tramos: los puntos donde la rama dobla (para la aparición de golpe)
      const cortes = [0];
      for (let m = 1; m < q.dirs.length; m++) if (q.dirs[m] !== q.dirs[m - 1]) cortes.push(m);
      cortes.push(q.pts.length - 1);
      return { raiz: q.raiz, pts: q.pts.map(([i, j]) => lugar(i, j)), ds: q.ds, cortes, punta: A.variacion >= 0.45 && r() < 0.45, doble: r() < 0.6 };
    });
    return { lista, total, fases, colores, s };
  }
  const crece = tau => (tau < 0.6 ? 1 - (1 - tau / 0.6) ** 2 : tau < 0.82 ? 1 : 1 - ((tau - 0.82) / 0.18) ** 2);
  define('ramas', 'RAMAS', [
    M('cantidad', 'CANTIDAD', 1, 12, 5, 1), M('tamano', 'TAMAÑO', 0, 1, 0.5), M('variacion', 'VARIACIÓN', 0, 1, 0.5),
  ], G => {
    const { ctx, g, t } = G, p = G.A0.pixel > 0 ? G.A0.pixel : 0;
    const borde = BORDES.includes(G.A0.borde) ? G.A0.borde : 'abajo', golpe = G.A0.aparicion === 'golpe';
    const arbol = G.memo(() => crecer(G, p, borde), p + borde);
    if (!arbol) return {};
    const tintas = Array.isArray(G.A0.tintas) && G.A0.tintas.length ? G.A0.tintas.map(c => colorDe(G.P, c)) : [G.tinta];
    const colorDeRaiz = k => tintas[Math.floor(arbol.colores[k] * tintas.length) % tintas.length];
    // de golpe: el frente avanza deprisa y cada tramo se prende entero cuando el frente lo pasa, y se apaga
    // entero al recogerse
    const cabeza = arbol.total.map((D, k) => D * crece(frac(t + arbol.fases[k])));
    const recorre = (q, dx, dy, mueve, linea) => {
      const head = cabeza[q.raiz];
      if (head <= q.ds[0]) return null;
      if (golpe) {
        let fin = null, abierto = false;
        for (let c = 1; c < q.cortes.length; c++) {
          const a = q.cortes[c - 1], b = q.cortes[c];
          if (q.ds[b] > head + 1e-9) break;
          if (!abierto) { mueve(q.pts[a][0] + dx, q.pts[a][1] + dy); abierto = true; }
          for (let m = a + 1; m <= b; m++) linea(q.pts[m][0] + dx, q.pts[m][1] + dy);
          fin = c === q.cortes.length - 1 ? q.pts[b] : null;
        }
        return fin;
      }
      mueve(q.pts[0][0] + dx, q.pts[0][1] + dy);
      for (let m = 1; m < q.pts.length; m++) {
        if (q.ds[m] <= head) { linea(q.pts[m][0] + dx, q.pts[m][1] + dy); continue; }
        const f = (head - q.ds[m - 1]) / (q.ds[m] - q.ds[m - 1]), a = q.pts[m - 1], b = q.pts[m];
        if (p) { const n = Math.round(f * arbol.s); linea(a[0] + Math.sign(b[0] - a[0]) * n + dx, a[1] + Math.sign(b[1] - a[1]) * n + dy); }
        else linea(lerp(a[0], b[0], f) + dx, lerp(a[1], b[1], f) + dy);
        return null;
      }
      return q.pts[q.pts.length - 1];
    };
    const dos = G.dos;
    const porColor = new Map();
    const capa = c => { if (!porColor.has(c)) porColor.set(c, p ? new Celdas() : new Path2D()); return porColor.get(c); };
    const C2 = p ? new Celdas() : new Path2D(), Pu = p ? null : new Path2D(), o = p ? 1 : g * 1.6;
    for (const q of arbol.lista) {
      const K = capa(colorDeRaiz(q.raiz));
      if (p) {
        if (dos && q.doble) { let u2 = null; recorre(q, o, o, (i, j) => { u2 = [i, j]; }, (i, j) => { C2.linea(u2[0], u2[1], i, j); u2 = [i, j]; }); }
        let ult = null;
        const fin = recorre(q, 0, 0, (i, j) => { ult = [i, j]; }, (i, j) => { K.linea(ult[0], ult[1], i, j); ult = [i, j]; });
        if (fin && q.punta) K.circulo(fin[0], fin[1], 2);
      } else {
        if (dos && q.doble) recorre(q, o, o, (a, b) => C2.moveTo(a, b), (a, b) => C2.lineTo(a, b));
        const fin = recorre(q, 0, 0, (a, b) => K.moveTo(a, b), (a, b) => K.lineTo(a, b));
        if (fin && q.punta) circulo(K, fin[0], fin[1], g * 2.2);
      }
    }
    if (p) {
      if (dos) { ctx.fillStyle = G.tinta2; ctx.fill(C2.ruta(p)); }
      for (const [c, K] of porColor) { ctx.fillStyle = c; ctx.fill(K.ruta(p)); }
      return {};
    }
    if (dos) { trazo(ctx, G.tinta2, g, 'butt', 'miter'); ctx.stroke(C2); }
    for (const [c, K] of porColor) { trazo(ctx, c, g, 'butt', 'miter'); ctx.stroke(K); }
    return {};
  });

  // TEXTO REPARTIDO (ref. 17 y 19): un renglón con sus letras o sus palabras repartidas a todo el ancho, o un
  // bloque justificado en versalitas muy espaciadas (todas sus líneas a todo el ancho, también la última). Las
  // piezas suben y bajan apenas en ola. Segunda tinta: renglones alternos (bloque) o piezas alternas.
  function parte(anchos, N, gap) {
    const n = anchos.length, pref = [0];
    anchos.forEach(a => pref.push(pref[pref.length - 1] + a));
    const largo = (i, j) => pref[j] - pref[i] + (j - i - 1) * gap;
    const dp = [], corte = [];
    for (let k = 0; k <= N; k++) { dp.push(new Array(n + 1).fill(Infinity)); corte.push(new Array(n + 1).fill(0)); }
    dp[0][0] = 0;
    for (let k = 1; k <= N; k++) for (let j = k; j <= n; j++) for (let i = k - 1; i < j; i++) {
      const v = Math.max(dp[k - 1][i], largo(i, j));
      if (v < dp[k][j]) { dp[k][j] = v; corte[k][j] = i; }
    }
    const lineas = [];
    for (let k = N, j = n; k > 0; k--) { const i = corte[k][j]; lineas.unshift([i, j]); j = i; }
    return { lineas, ancho: dp[N][n] };
  }
  define('texto-reparto', 'TEXTO REPARTIDO', [
    M('forma', 'FORMA', 0, 2, 2, 1, ['LETRAS', 'PALABRAS', 'BLOQUE']),
    M('tamano', 'TAMAÑO', 0, 1, 0.5), M('cantidad', 'RENGLONES', 1, 8, 2, 1),
  ], G => {
    const { ctx, x, y, w, h, g, A, t } = G, L = letraDe(G.A0);
    let texto = String(G.A0.texto == null ? '' : G.A0.texto).trim().replace(/\s+/g, ' ');
    if (!texto) return {};
    const lay = G.memo(() => {
      const r = G.azar('texto'), alinea = r.elige(['centro', 'centro', 'arriba', 'abajo']), aire = r.entre(1.3, 1.62);
      const capR = altoMayuscula(L), items = [];
      const asiento = (alto, cap) => (alinea === 'arriba' ? y + cap : alinea === 'abajo' ? y + h - alto + cap : y + (h - alto) / 2 + cap);
      const reparte = (piezas, cuerpo, by, renglon) => {
        const cajas = piezas.map(q => mide(L, q, cuerpo).caja), tinta = cajas.reduce((s, c) => s + c.w, 0);
        if (piezas.length === 1) { items.push({ t: piezas[0], x: x + (w - cajas[0].w) / 2 - cajas[0].x, y: by, c: cuerpo, k: items.length, renglon }); return; }
        const hueco = (w - tinta) / (piezas.length - 1);
        let cx = x;
        piezas.forEach((q, i) => { items.push({ t: q, x: cx - cajas[i].x, y: by, c: cuerpo, k: items.length, renglon }); cx += cajas[i].w + hueco; });
      };
      if (A.forma < 2) {
        const piezas = A.forma === 0 ? [...texto].filter(c => c !== ' ') : texto.split(' ');
        let cuerpo = (h * lerp(0.35, 0.95, A.tamano)) / capR;
        const tinta = piezas.reduce((s, q) => s + mide(L, q, cuerpo).caja.w, 0), cabe = w * (A.forma === 0 ? 0.8 : 0.86);
        if (tinta > cabe) cuerpo *= cabe / tinta;
        const cap = cuerpo * capR, holgura = Math.min(cap * 0.08, (h - cap) / 2);
        reparte(piezas, cuerpo, clamp(asiento(cap, cap), y + cap + holgura, y + h - holgura), 0);
        return { items, cuerpo, cap };
      }
      texto = texto.toUpperCase();
      const palabras = texto.split(' '), N = Math.min(A.cantidad, palabras.length);
      let cap = w * lerp(0.012, 0.045, A.tamano), cuerpo = cap / capR;
      const anchos = palabras.map(q => mide(L, q, cuerpo).caja.w);
      const pt = parte(anchos, N, cap * 1.2);
      if (pt.ancho > w) { const f = w / pt.ancho; cuerpo *= f; cap *= f; }
      let interlinea = cap * aire, alto = cap + (N - 1) * interlinea;
      const lim = h / 1.06;
      if (alto > lim) { const f = lim / alto; cuerpo *= f; cap *= f; interlinea *= f; alto = lim; }
      let by = asiento(alto, cap) + (alinea === 'arriba' ? h * 0.03 : alinea === 'abajo' ? -h * 0.03 : 0);
      pt.lineas.forEach(([i, j], k) => { reparte(palabras.slice(i, j), cuerpo, by, k); by += interlinea; });
      return { items, cuerpo, cap };
    });
    const T = new Path2D(), T2 = new Path2D(), n = lay.items.length, amp = lay.cap * 0.03;
    for (const it of lay.items) {
      const dos = G.dos && (A.forma === 2 ? it.renglon % 2 === 1 : it.k % 2 === 1);
      escribe(ctx, L, it.t, it.x, it.y + amp * Math.sin(TAU * (t - it.k / Math.max(1, n))), it.c, dos ? G.tinta2 : G.tinta, dos ? T2 : T);
    }
    if (L.propia) {
      const lw = Math.max(g, (lay.cuerpo * 0.7) / 6 / 1.1);
      trazo(ctx, G.tinta, lw, 'round', 'round'); ctx.stroke(T);
      if (G.dos) { trazo(ctx, G.tinta2, lw, 'round', 'round'); ctx.stroke(T2); }
    }
    return {};
  });

  // ── MOTIVOS DE IDENTIDAD (del prototipo de la experiencia, ticket 60): figuras protagonistas de un cartel ──
  // Mismo contrato que todo el kit: línea del grosor de la pieza, una tinta (o dos), semilla que cambia la
  // figura entera, y un movimiento propio que cierra en bucle. Mandos: cantidad (elementos), tamaño (cuánto
  // ocupa de su caja) y variación (cuánto se tuerce o se mueve).
  const centroDe = (G, extension) => {
    const { x, y, w, h, A } = G;
    return { cx: x + w / 2, cy: y + h / 2, U: ((Math.min(w, h) / 2) * lerp(0.6, 0.98, A.tamano)) / (extension || 1) };
  };
  function pintaDos(G, P1, P2, lleno) {
    const ctx = G.ctx;
    if (lleno) { ctx.fillStyle = G.tinta; ctx.fill(P1); ctx.fillStyle = G.t2; ctx.fill(P2); return; }
    // juntas en bisel: a este grosor no se distinguen de las redondas y cuestan mucho menos
    trazo(ctx, G.tinta, G.g, 'butt', 'bevel'); ctx.stroke(P1);
    if (G.dos) { trazo(ctx, G.t2, G.g, 'butt', 'bevel'); ctx.stroke(P2); }
  }
  // IRIS y ABANICO: aspas curvas alrededor de un centro. El iris gira un periodo de su acento por vuelta y abre
  // y cierra su pupila; el abanico, abierto, ondula el largo de sus aspas.
  function aspas(G, abierto) {
    const { A, t } = G;
    const b = G.memo(() => {
      const r = G.azar(abierto ? 'abanico' : 'iris');
      return { r0: r.entre(0.14, 0.34), curva: r.entre(0.55, 1.35) * (r() < 0.5 ? -1 : 1), ancho: r.entre(0.35, 0.85), acento: r.elige([3, 4, 5, 7]), giro0: r() * TAU, barrido: abierto ? r.entre(1.15, 1.75) * Math.PI : TAU, exp: r.entre(1.0, 2.0), largo: r.entre(0.86, 1), jit: r() * 6, doble: !abierto && r() < 0.5, cola: r.entre(0.5, 0.9) };
    });
    const { cx, cy, U } = centroDe(G), N = A.cantidad, k = A.variacion, P1 = new Path2D(), P2 = new Path2D();
    const paso = b.barrido / (abierto ? Math.max(1, N - 1) : N);
    const giro = abierto ? b.giro0 : b.giro0 + paso * b.acento * t;
    const r0 = b.r0 * (abierto ? 1 : 1 + 0.12 * seno(t)), curva = b.curva * lerp(0.5, 1.4, k), Mm = 16;
    const aspa = (P, a0, ra, rb, cv, ancho) => {
      for (let s = 0; s <= Mm; s++) {
        const f = s / Mm, rr = lerp(ra, rb, f), th = a0 + cv * Math.pow(f, b.exp) * 0.9;
        s ? P.lineTo(cx + Math.cos(th) * rr * U, cy + Math.sin(th) * rr * U) : P.moveTo(cx + Math.cos(th) * rr * U, cy + Math.sin(th) * rr * U);
      }
      for (let s = Mm; s >= 0; s--) {
        const f = s / Mm, rr = lerp(ra, rb, f), th = a0 + cv * Math.pow(f, b.exp) * 0.9 - ancho * Math.sin(Math.PI * Math.pow(f, b.cola));
        P.lineTo(cx + Math.cos(th) * rr * U, cy + Math.sin(th) * rr * U);
      }
      P.closePath();
    };
    for (let i = 0; i < N; i++) {
      const a0 = giro + i * paso;
      const largo = abierto ? b.largo * (1 - 0.16 * k * (0.5 + 0.5 * Math.sin(TAU * (t - (i / N) * 2)))) : b.largo * (1 - 0.06 * k * Math.sin((i % b.acento) * 2.399 + b.jit));
      const ancho = paso * b.ancho * (abierto ? 1.7 : 1.4), P = G.dos && i % b.acento === 0 ? P2 : P1;
      // con dos coronas, la de adentro gira al revés y la de afuera empieza donde acaba
      if (b.doble) { aspa(P, a0 + paso / 2, r0 * 0.5, r0 + (largo - r0) * 0.42, -curva * 0.7, ancho * 0.8); aspa(P, a0, r0 + (largo - r0) * 0.46, largo, curva, ancho); }
      else aspa(P, a0, r0, Math.max(r0 + 0.1, largo), curva, ancho);
    }
    pintaDos(G, P1, P2, true);
    return {};
  }
  define('motivo-iris', 'IRIS', [M('cantidad', 'ASPAS', 12, 64, 48, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => aspas(G, false));
  define('motivo-abanico', 'ABANICO', [M('cantidad', 'ASPAS', 12, 72, 44, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => aspas(G, true));
  // ANILLOS: elipses anidadas que se achican y se corren (túnel); ORBITAL: elipses que se tuercen alrededor de
  // un eje (toro). Las dos giran con t.
  define('motivo-anillos', 'ANILLOS', [M('cantidad', 'ANILLOS', 8, 56, 30, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => {
    const { A, t } = G;
    const b = G.memo(() => { const r = G.azar('anillos'); return { fa: r.entre(0.08, 0.2), fb: r.entre(0.1, 0.22), ax: r.entre(0.12, 0.24), ay: r.entre(0.08, 0.18), rot: r.entre(-0.8, 0.8), asp: r.entre(0.78, 0.98), fin: r.entre(0.05, 0.22), acento: r.elige([5, 6, 8]) }; });
    const k = A.variacion, ext = 0.94 + Math.max(b.ax, b.ay) * k * 1.6, { cx, cy, U } = centroDe(G, ext), N = A.cantidad, u = TAU * t, P1 = new Path2D(), P2 = new Path2D();
    const cr = Math.cos(b.rot), sr = Math.sin(b.rot);
    for (let i = 0; i < N; i++) {
      const f = i / Math.max(1, N - 1), ox = Math.sin(i * b.fa * (30 / N) + u) * b.ax * k * 1.6, oy = Math.cos(i * b.fb * (30 / N) + u) * b.ay * k * 1.6;
      const rx = lerp(0.94, b.fin, f), ry = rx * b.asp, ex = cx + (ox * cr - oy * sr) * U, ey = cy + (ox * sr + oy * cr) * U;
      const P = G.dos && i % b.acento === 0 ? P2 : P1;
      P.moveTo(ex + Math.cos(b.rot) * rx * U, ey + Math.sin(b.rot) * rx * U);
      P.ellipse(ex, ey, rx * U, ry * U, b.rot, 0, TAU);
    }
    pintaDos(G, P1, P2, false);
    return {};
  });
  define('motivo-orbital', 'ORBITAL', [M('cantidad', 'ÓRBITAS', 8, 32, 28, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => {
    const { A, t } = G;
    const b = G.memo(() => { const r = G.azar('orbital'); return { tw: r.entre(0.05, 0.11), rx: r.entre(0.56, 0.7), ry: r.entre(0.26, 0.44), ox: r.entre(0.14, 0.28), oy: r.entre(0.07, 0.15), fa: r.entre(0.08, 0.16), fb: r.entre(0.1, 0.18), tilt: r() * Math.PI, acento: r.elige([4, 6, 8]) }; });
    const { cx, cy, U } = centroDe(G, b.rx + b.ox), N = A.cantidad, u = TAU * t, k = A.variacion, P1 = new Path2D(), P2 = new Path2D();
    const ct = Math.cos(b.tilt), st = Math.sin(b.tilt);
    for (let i = 0; i < N; i++) {
      const ox = b.ox * Math.cos(i * b.fa * (32 / N) + u), oy = b.oy * Math.sin(i * b.fb * (32 / N));
      const ex = cx + (ox * ct - oy * st) * U, ey = cy + (ox * st + oy * ct) * U, rot = b.tilt + i * b.tw * (32 / N) * lerp(0.5, 1.5, k) + u;
      const P = G.dos && i % b.acento === 0 ? P2 : P1;
      P.moveTo(ex + Math.cos(rot) * b.rx * U, ey + Math.sin(rot) * b.rx * U);
      P.ellipse(ex, ey, b.rx * U, b.ry * U, rot, 0, TAU);
    }
    pintaDos(G, P1, P2, false);
    return {};
  });
  // ESTRATOS y ONDA: renglones de onda que se aprietan en las puntas (cintas). La onda corre una vuelta por ciclo.
  function estratos(G, rapida) {
    const { A, t } = G;
    const b = G.memo(() => { const r = G.azar(rapida ? 'onda' : 'estratos'); return { f: rapida ? r.entre(6.5, 9) : r.entre(3, 5), q: rapida ? r.entre(6, 9) : r.entre(3, 5), fi: r() * TAU, amp: r.entre(0.2, 0.32), tilt: r.entre(-0.35, 0.35), acento: r.elige([5, 7, 9]), h2: rapida ? r.entre(0.15, 0.4) : r.entre(0, 0.2), alto: r.entre(1.2, 1.5) }; });
    const { cx, cy, U } = centroDe(G, Math.max(1, b.alto / 2 + b.amp * 1.4)), N = A.cantidad, k = A.variacion, u = TAU * t, Mm = rapida ? 36 : 32, P1 = new Path2D(), P2 = new Path2D();
    const ct = Math.cos(b.tilt), st = Math.sin(b.tilt);
    for (let i = 0; i < N; i++) {
      const a = i / Math.max(1, N - 1), base = (a - 0.5) * b.alto, am = (0.08 + b.amp * lerp(0.5, 1.3, k) * Math.sin(a * Math.PI));
      const P = G.dos && i % b.acento === 0 ? P2 : P1;
      for (let j = 0; j <= Mm; j++) {
        const xx = (j / Mm) * 2 - 1, env = 1 - xx * xx;
        const yy = base + am * env * (Math.sin(xx * b.f + a * b.q + u + b.fi) + b.h2 * Math.sin(2 * xx * b.f - u + a * 2));
        const px = cx + (xx * 0.96 * ct - yy * st) * U, py = cy + (xx * 0.96 * st + yy * ct) * U;
        j ? P.lineTo(px, py) : P.moveTo(px, py);
      }
    }
    pintaDos(G, P1, P2, false);
    return {};
  }
  define('motivo-estratos', 'ESTRATOS', [M('cantidad', 'RENGLONES', 8, 56, 40, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => estratos(G, false));
  define('motivo-onda', 'ONDA', [M('cantidad', 'RENGLONES', 8, 36, 32, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => estratos(G, true));
  // PLIEGUE y PRISMA: quebradas apiladas que se doblan en el mismo lugar; el prisma cierra cada una y las llena
  // en franjas alternas (tinta y segunda tinta, o el fondo). El pliegue se mueve en ola.
  function pliegue(G, prisma) {
    const { A, t } = G;
    const b = G.memo(() => {
      const r = G.azar(prisma ? 'prisma' : 'pliegue');
      return { f: r.entre(5, 9), xs: [-0.92, r.entre(-0.42, -0.12), r.entre(0.1, 0.4), 0.9], hs: [0, r.entre(-0.34, -0.18), r.entre(0.05, 0.18), r.entre(-0.22, -0.08)], sh: r.entre(0.26, 0.42), vuelta: r.entre(0.16, 0.3), xv: r.entre(0.15, 0.4), espejo: r() < 0.5 };
    });
    const { cx, cy, U } = centroDe(G, 1.22), N = A.cantidad, k = A.variacion, P1 = new Path2D(), P2 = new Path2D(), ctx = G.ctx, sx = b.espejo ? -1 : 1;
    const segunda = G.dos ? G.tinta2 : colorDe(G.P, G.A0.relleno, 'fondo');
    for (let i = 0; i < N; i++) {
      const a = i / Math.max(1, N - 1), yb = -0.86 + a * 1.72, shift = b.sh * lerp(0.4, 1.3, k) * Math.sin(a * b.f + TAU * t);
      const pts = [[b.xs[0] + shift * 0.22, yb + b.hs[0]], [b.xs[1] + shift, yb + b.hs[1]], [b.xs[2] - shift, yb + b.hs[2]], [b.xs[3] - shift * 0.25, yb + b.hs[3]]];
      if (prisma) {
        const P = new Path2D();
        pts.concat([[b.xv, yb + b.vuelta]]).forEach((q, j) => (j ? P.lineTo(cx + sx * q[0] * U, cy + q[1] * U) : P.moveTo(cx + sx * q[0] * U, cy + q[1] * U)));
        P.closePath();
        ctx.fillStyle = i % 2 ? segunda : G.tinta;
        ctx.fill(P);
      } else {
        const P = G.dos && i % 6 === 0 ? P2 : P1;
        pts.forEach((q, j) => (j ? P.lineTo(cx + sx * q[0] * U, cy + q[1] * U) : P.moveTo(cx + sx * q[0] * U, cy + q[1] * U)));
      }
    }
    if (!prisma) pintaDos(G, P1, P2, false);
    return {};
  }
  define('motivo-pliegue', 'PLIEGUE', [M('cantidad', 'QUEBRADAS', 8, 48, 26, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => pliegue(G, false));
  define('motivo-prisma', 'PRISMA', [M('cantidad', 'FRANJAS', 8, 48, 24, 1), M('tamano', 'TAMAÑO', 0, 1, 0.9), M('variacion', 'VARIACIÓN', 0, 1, 0.6)], G => pliegue(G, true));

  // Acompañamientos para foto. Cada ruta queda recortada por el contrato de pinta.
  const velos = new Memoria(12);
  define('aura', 'AURA', [M('cantidad','MANCHAS',2,6,4,1),M('tamano','ALCANCE',0,1,.66),M('variacion','GRANO',0,1,.58)], G => {
    const {ctx,x,y,w,h,A,P,t,tinta}=G, segunda=G.tinta2||P.apoyo;
    const clave=G.clave+'|'+[tinta,segunda,P.tinta,P.fondo].join('|');
    const velo=velos.da(clave,()=>{
      const escala=Math.min(1,300/Math.max(w,h)), W=Math.max(1,Math.round(w*escala)),H=Math.max(1,Math.round(h*escala));
      const c=lienzo(W,H), k=c.getContext('2d'),r=G.azar('velo');
      for(let i=0;i<A.cantidad;i++){
        const px=r.entre(.16,.84)*W,py=r.entre(.14,.86)*H,radio=lerp(.35,.77,A.tamano)*Math.max(W,H)*r.entre(.75,1.18);
        const color=i%2?segunda:tinta, g=k.createRadialGradient(px,py,0,px,py,radio);
        g.addColorStop(0,color);g.addColorStop(.42,color);g.addColorStop(1,'transparent');
        k.globalAlpha=.47;k.fillStyle=g;k.fillRect(0,0,W,H);
      }
      const polvo=new Path2D();for(let i=0;i<2700;i++)polvo.rect(r()*W,r()*H,.75,.75);
      k.globalCompositeOperation='source-atop';k.globalAlpha=.24*A.variacion;k.fillStyle=P.tinta;k.fill(polvo);
      return c;
    });
    const dx=Math.sin(TAU*t)*w*.017, dy=(Math.cos(TAU*t)-1)*h*.012;
    ctx.drawImage(velo,x-w*.025+dx,y-h*.025+dy,w*1.05,h*1.06);return {};
  });

  define('rayos','RAYOS',[M('cantidad','RAYOS',7,38,19,1),M('tamano','ABERTURA',0,1,.54),M('variacion','ONDA',0,1,.38)], G=>{
    const {ctx,x,y,w,h,A,t}=G, q=G.memo(()=>{const r=G.azar('foco');return [r.entre(.27,.73),r.entre(.28,.72),r()*TAU,r.entre(.7,1.2)];});
    const cx=x+w*q[0],cy=y+h*q[1],R=Math.hypot(w,h),p=new Path2D(),s=new Path2D();
    for(let i=0;i<A.cantidad;i++){
      const a=q[2]+i*TAU/A.cantidad+Math.sin(TAU*t)*.08, da=TAU/A.cantidad*lerp(.15,.74,A.tamano), b=G.dos&&i%4===0?s:p;
      const curva=A.variacion*q[3]*Math.sin(i*1.7+TAU*t);
      b.moveTo(cx,cy);b.quadraticCurveTo(cx+Math.cos(a+curva*.32)*R*.45,cy+Math.sin(a+curva*.32)*R*.45,cx+Math.cos(a)*R,cy+Math.sin(a)*R);
      b.lineTo(cx+Math.cos(a+da)*R,cy+Math.sin(a+da)*R);
      b.quadraticCurveTo(cx+Math.cos(a+da+curva*.32)*R*.45,cy+Math.sin(a+da+curva*.32)*R*.45,cx,cy);b.closePath();
    }
    ctx.globalAlpha*=.48;pintaDos(G,p,s,true);return {};
  });

  define('relieve','RELIEVE',[M('cantidad','CURVAS',6,32,16,1),M('tamano','ESCALA',0,1,.66),M('variacion','RELIEVE',0,1,.58)], G=>{
    const {ctx,x,y,w,h,A,t,g}=G;
    const q=G.memo(()=>{const r=G.azar('cerros');return [r.entre(.24,.76),r.entre(.33,.78),r()*TAU,r()*TAU];});
    const p=new Path2D(),s=new Path2D();
    for(let i=0;i<A.cantidad;i++){
      const a=(i+1)/A.cantidad, r=lerp(.07,lerp(.66,1.07,A.tamano),a), ruta=G.dos&&i%4===0?s:p;
      for(let j=0;j<62;j++){
        const u=j*TAU/62, variación=A.variacion*(.16*Math.sin(3*u+q[2]+a)+.08*Math.cos(5*u+q[3]-a*2));
        const px=x+w*(q[0]+Math.cos(u)*(r+variación*r)+a*.09*Math.sin(q[2])),py=y+h*(q[1]+.75*Math.sin(u)*(r+variación*r)+a*.03*Math.sin(TAU*t));
        if(j)ruta.lineTo(px,py);else ruta.moveTo(px,py);
      }
      ruta.closePath();
    }
    ctx.globalAlpha*=.78;trazo(ctx,G.tinta,g*.86,'round','round');ctx.stroke(p);
    if(G.dos){trazo(ctx,G.tinta2,g*1.35,'round','round');ctx.stroke(s);}return {};
  });

  define('damero','DAMERO',[M('cantidad','CUADROS',4,16,9,1),M('tamano','FUGA',0,1,.48),M('variacion','OLA',0,1,.63)], G=>{
    const {x,y,w,h,A,t,ctx}=G, fase=G.memo(()=>G.azar('tablero')()*TAU), ruta=[new Path2D(),new Path2D()];
    const cols=A.cantidad, rows=Math.max(4,Math.min(18,Math.round(cols*h/w)));
    const v=(i,j)=>{const v=j/rows,u=i/cols;
      const fuga=1+A.tamano*.67*(v-.6), ola=Math.sin(v*TAU+fase+TAU*t)*A.variacion*.18;
      return [x+w*(.5+(u-.5)*fuga+ola),y+h*(v+Math.sin(TAU*u+fase+v*4)*A.variacion*.12)];};
    for(let j=-1;j<=rows;j++)for(let i=-2;i<=cols+1;i++){
      const p=ruta[(i+j+4)&1];p.moveTo(...v(i,j));p.lineTo(...v(i+1,j));p.lineTo(...v(i+1,j+1));p.lineTo(...v(i,j+1));p.closePath();
    }
    ctx.globalAlpha*=.80;ctx.fillStyle=G.tinta;ctx.fill(ruta[0]);
    if(G.dos){ctx.globalAlpha*=.52;ctx.fillStyle=G.tinta2;ctx.fill(ruta[1]);}return {};
  });

  define('orla','ORLA',[M('cantidad','ROSETAS',2,6,4,1),M('tamano','ESCALA',0,1,.64),M('variacion','ENTRAMADO',0,1,.55)], G=>{
    const {ctx,x,y,w,h,A,t,g}=G, p=new Path2D(), s=new Path2D();
    const q=G.memo(()=>{const r=G.azar('registro-fino');return Array.from({length:6},()=>[r.entre(-.09,.09),r.entre(-.09,.09),r()*TAU,r.entero(5,12)]);});
    for(let i=0;i<A.cantidad;i++){
      const [dx,dy,phi,lóbulos]=q[i], cx=x+w*((i%2?.82:.18)+dx),cy=y+h*((i%4<2?.26:.75)+dy),R=Math.min(w,h)*lerp(.17,.37,A.tamano);
      for(let j=0;j<7;j++){
        const ruta=G.dos&&j%3===0?s:p;
        for(let k=0;k<145;k++){
          const a=k*TAU/145, r=R*(.44+j*.06+A.variacion*.24*Math.cos(lóbulos*a+phi+j*.32+Math.sin(t*TAU)*.46));
          const px=cx+Math.cos(a)*r,py=cy+Math.sin(a)*r;
          if(k)ruta.lineTo(px,py);else ruta.moveTo(px,py);
        }ruta.closePath();
      }
    }
    trazo(ctx,G.tinta,Math.max(g*.67,.6),'round','round');ctx.stroke(p);
    if(G.dos){trazo(ctx,G.tinta2,Math.max(g*.67,.6),'round','round');ctx.stroke(s);}return {};
  });

  define('mancha','MANCHA',[M('cantidad','FORMAS',2,7,4,1),M('tamano','ESCALA',0,1,.65),M('variacion','MEZCLA',0,1,.67)], G=>{
    const {ctx,x,y,w,h,A,t}=G, q=G.memo(()=>{const r=G.azar('tinta-fundida');return Array.from({length:7},()=>[r.entre(.19,.81),r.entre(.18,.82),r.entre(.6,1.2),r()*TAU]);});
    const p=[new Path2D(),new Path2D()];
    for(let i=0;i<A.cantidad;i++){
      const [cx,cy,m,f]=q[i], ruta=p[G.dos?i%2:0], radio=lerp(.14,.38,A.tamano)*m;
      for(let j=0;j<48;j++){
        const a=j*TAU/48, r=radio*(1+A.variacion*(.27*Math.sin(2*a+f)+.17*Math.cos(3*a+f+TAU*t)));
        const px=x+w*(cx+r*Math.cos(a)),py=y+h*(cy+.66*r*Math.sin(a));
        if(j)ruta.lineTo(px,py);else ruta.moveTo(px,py);
      }ruta.closePath();
    }
    ctx.globalAlpha*=.66;pintaDos(G,p[0],p[1],true);return {};
  });

  function brilloDe(p,x,y,r,alto){
    p.moveTo(x,y-alto);p.quadraticCurveTo(x+r*.17,y-alto*.20,x+r,y);
    p.quadraticCurveTo(x+r*.17,y+alto*.20,x,y+alto);p.quadraticCurveTo(x-r*.17,y+alto*.20,x-r,y);
    p.quadraticCurveTo(x-r*.17,y-alto*.20,x,y-alto);p.closePath();
  }
  define('brillos','BRILLOS',[M('cantidad','DESTELLOS',6,46,19,1),M('tamano','ESCALA',0,1,.62),M('variacion','MEZCLA',0,1,.68)], G=>{
    const {x,y,w,h,A,t}=G, p=new Path2D(),s=new Path2D(),U=Math.min(w,h);
    const q=G.memo(()=>{const r=G.azar('destellos');return Array.from({length:A.cantidad},()=>[r(),r(),r(),r()*TAU]);});
    for(const [i,[dx,dy,m,f]] of q.entries()){
      const r=U*lerp(.022,.086,A.tamano)*lerp(.38,1.48,m*A.variacion+.15)*(1+.15*Math.sin(f+TAU*t));
      brilloDe(G.dos&&i%3===0?s:p,x+w*(.06+.88*dx),y+h*(.06+.88*dy),r*.76,r*1.19);
    }
    pintaDos(G,p,s,true);return {};
  });

  define('perforado','PERFORADO',[M('cantidad','PERFORACIONES',6,40,21,1),M('tamano','BORDE',0,1,.39),M('variacion','FORMATO',0,2,1,1,['PELÍCULA','TIMBRE','BOLETO'])], G=>{
    const {ctx,x,y,w,h,A}=G, r=G.azar('arrastre-de-papel'), p=new Path2D(),m=Math.min(w,h)*lerp(.051,.14,A.tamano),fase=r.entre(.12,.88);
    p.rect(x,y,w,h);p.roundRect(x+m,y+m,w-2*m,h-2*m,m*.22);
    const paso=(A.variacion===0?h:w)/A.cantidad;
    for(let j=0;j<=A.cantidad;j++){
      if(A.variacion===0){const v=y+(j+fase)*paso;for(const u of [x+m*.22,x+w-m*.61])p.roundRect(u,v,paso*.41,paso*.55,paso*.10);}
      else {
        const u=x+(j+fase)*paso;
        for(const v of A.variacion===1?[y+m*.11,y+h-m*.11]:[y+m*.48,y+h-m*.48]){
          const radio=paso*(A.variacion===1?.29:.19);
          p.moveTo(u+radio,v);p.arc(u,v,radio,0,TAU);
        }
      }
    }
    ctx.fillStyle=G.tinta;ctx.fill(p,'evenodd');
    if(G.dos){const f=new Path2D();f.rect(x+m*.77,y+m*.77,w-m*1.54,h-m*1.54);trazo(ctx,G.tinta2,Math.max(1,G.g));ctx.stroke(f);}
    return {};
  });

  define('garabato','GARABATO',[M('cantidad','LAZOS',2,13,6,1),M('tamano','AMPLITUD',0,1,.62),M('variacion','PULSO',0,1,.55)], G=>{
    const {ctx,x,y,w,h,A,t,g}=G,p=new Path2D(),q=G.memo(()=>{const r=G.azar('pulso');return [r()*TAU,r()*TAU,r.entre(.30,.70)];});
    for(let j=0;j<180;j++){
      const u=j/179,a=u*TAU*A.cantidad+q[0],am=lerp(.09,.28,A.tamano)*(.37+.63*Math.sin(Math.PI*u));
      const px=x+w*(.07+.86*u+am*.60*Math.sin(a+q[1])),py=y+h*(q[2]+am*Math.cos(a)+A.variacion*.13*Math.sin(u*TAU+q[1])+Math.sin(TAU*t)*.025);
      if(j)p.lineTo(px,py);else p.moveTo(px,py);
    }
    if(G.dos){trazo(ctx,G.tinta2,g*4.5,'round','round');ctx.stroke(p);}
    trazo(ctx,G.tinta,g*2.15,'round','round');ctx.stroke(p);return {};
  });

  define('flores','FLORES',[M('cantidad','FLORES',4,35,15,1),M('tamano','ESCALA',0,1,.59),M('variacion','MEZCLA',0,1,.78)], G=>{
    const {ctx,x,y,w,h,A,t}=G,p=new Path2D(),s=new Path2D(),u=Math.min(w,h);
    const q=G.memo(()=>{const r=G.azar('papel-recorte');return Array.from({length:A.cantidad},()=>[r(),r(),r.entre(.5,1.25),r()*TAU,r.entero(4,7)]);});
    for(const [dx,dy,am,f,n] of q){
      const cx=x+w*(.05+dx*.9),cy=y+h*(.06+dy*.88),r=u*lerp(.035,.086,A.tamano)*am;
      for(let i=0;i<n;i++){
        const a=f+i*TAU/n+Math.sin(TAU*t+f)*.13, v=r*(.62+A.variacion*.12*Math.sin(i*2+f));
        const px=cx+Math.cos(a)*v,py=cy+Math.sin(a)*v;
        p.moveTo(px+Math.cos(a)*r*.47,py+Math.sin(a)*r*.47);p.ellipse(px,py,r*.47,r*.30,a,0,TAU);p.closePath();
      }
      s.moveTo(cx+r*.26,cy);s.arc(cx,cy,r*.26,0,TAU);s.closePath();
    }
    ctx.fillStyle=G.tinta;ctx.fill(p);ctx.fillStyle=G.tinta2||G.P.apoyo;ctx.fill(s);return {};
  });

  // ── contrato ───────────────────────────────────────────────────────────────────────────────────────
  function lista() {
    return Object.keys(GEN).map(id => ({ id, nombre: GEN[id].nombre, mandos: GEN[id].mandos.map(m => Object.assign({}, m, m.opciones ? { opciones: m.opciones.slice() } : {})) }));
  }
  function cajaDe(ctx, caja, s) {
    if (!caja) return { x: 0, y: 0, w: ctx.canvas.width / s, h: ctx.canvas.height / s };
    return { x: +caja.x || 0, y: +caja.y || 0, w: +(caja.w != null ? caja.w : caja.ancho) || 0, h: +(caja.h != null ? caja.h : caja.alto) || 0 };
  }
  function pinta(ctx, id, ajustes, caja, paleta, semilla, t) {
    const gen = GEN[id];
    if (!gen || !ctx || !ctx.canvas) return null;
    const A0 = ajustes || {}, m = transformaDe(ctx), s = escalaDe(m), c = cajaDe(ctx, caja, s);
    if (!(c.w > 0 && c.h > 0)) return null;
    const A = {};
    for (const md of gen.mandos) {
      let v = A0[md.id];
      if (typeof v !== 'number' || !isFinite(v)) v = md.def;
      v = clamp(v, md.min, md.max);
      if (md.paso) v = Math.round(v / md.paso) * md.paso;
      A[md.id] = v;
    }
    const P = resuelvePaleta(paleta), g = grosorDe(ctx, A0, s), sem = semilla == null ? 0 : semilla;
    let tt = +t || 0;
    tt -= Math.floor(tt);
    const base = hash32(id + '|' + sem), fc = A0.fuenteCaja;
    const clave = [id, [c.x, c.y, c.w, c.h].map(r3).join(','), gen.mandos.map(md => A[md.id]).join(','), base, r3(g), r3(s), r3(m.e % 1), r3(m.f % 1),
      A0.texto == null ? '' : String(A0.texto), letraId(A0.letra), ladoDe(ctx), A0.pixel > 0 ? r3(A0.pixel) : 0, A0.borde || '', A0.esquina == null ? '' : A0.esquina, A0.sello || '',
      objId(A0.fuente), A0.fuenteVersion || 0, fc ? [fc.x, fc.y, fc.w, fc.h].map(r3).join(',') : '', A0.red || '',
      A0.recorte && typeof A0.recorte === 'object' ? [A0.recorte.x, A0.recorte.y, A0.recorte.w, A0.recorte.h].join(',') : A0.recorte || ''].join('|');
    const tinta = colorDe(P, A0.tinta, 'acento'), tinta2 = A0.tinta2 ? colorDe(P, A0.tinta2) : null, dos = !!tinta2 && tinta2 !== tinta;
    let mapa;
    const G = {
      ctx, s, x: c.x, y: c.y, w: c.w, h: c.h, g, A, A0, P, t: tt, clave, aj: ajustador(m, s, g),
      tinta, tinta2: dos ? tinta2 : null, dos, t2: dos ? tinta2 : tinta,
      azar: sal => azar(base, sal),
      memo: (hace, sal) => GEO.da(clave + '|' + (sal == null ? '' : sal), hace),
      mapa: () => (mapa === undefined ? (mapa = mapaDe(G)) : mapa),
    };
    ctx.save();
    let r;
    try {
      // recorte a la caja, ajustado hacia adentro a píxeles enteros: un recorte en fracción de píxel obliga al
      // navegador a una máscara con suavizado, que encarece todo lo que se dibuja debajo
      const recorte = new Path2D();
      if (Math.abs(m.b) < 1e-9 && Math.abs(m.c) < 1e-9) {
        const ax = [c.x * m.a + m.e, (c.x + c.w) * m.a + m.e].sort((p, q) => p - q), ay = [c.y * m.d + m.f, (c.y + c.h) * m.d + m.f].sort((p, q) => p - q);
        const X0 = (Math.ceil(ax[0] - 1e-6) - m.e) / m.a, X1 = (Math.floor(ax[1] + 1e-6) - m.e) / m.a;
        const Y0 = (Math.ceil(ay[0] - 1e-6) - m.f) / m.d, Y1 = (Math.floor(ay[1] + 1e-6) - m.f) / m.d;
        recorte.rect(Math.min(X0, X1), Math.min(Y0, Y1), Math.abs(X1 - X0), Math.abs(Y1 - Y0));
      } else recorte.rect(c.x, c.y, c.w, c.h);
      ctx.clip(recorte);
      if (ctx.setLineDash) ctx.setLineDash([]);
      ctx.shadowColor = 'transparent';
      r = gen.fn(G) || {};
    } finally { ctx.restore(); }
    r.caja = { x: c.x, y: c.y, w: c.w, h: c.h };
    return r;
  }
  // Rótulo chico con la letra de trazo propia (para quien arma la pieza): alto = altura de la mayúscula.
  function rotulo(ctx, texto, x, y, alto, color, grosor) {
    const T = new Path2D(), u = alto / 6, a = rotuloEn(T, String(texto), x, y, u);
    ctx.save();
    trazo(ctx, color || PALETA.acento, grosor || Math.max(1, alto / 7), 'round', 'round');
    ctx.stroke(T);
    ctx.restore();
    return a;
  }

  // ── EL KIT EN UNA LLAMADA ──────────────────────────────────────────────────────────────────────────
  // Acomoda una identidad gráfica completa al modo de la referencia 19: título, retícula (malla con regla y
  // letras), píldora con rotulación líquida y esfera de puntos, texto repartido, fila (círculo partido, rótulo,
  // tres sellos, barras) y dos recuadros (matriz de puntos y la foto en una tinta). Tres acomodos por semilla:
  // COLUMNA (a un lado, de arriba abajo), FRANJA (una banda abajo o arriba, en tres columnas) y ESQUINA (el
  // título en una esquina y todo lo demás agrupado en la opuesta). Márgenes y huecos salen de la caja, con un
  // mismo ritmo. contenido: {titulo, pildora, texto, rotulo, letra (título), letraTexto, letraPildora, fuente,
  // fuenteCaja, fuenteVersion, tinta, tinta2, acomodo, lado}.
  const ACOMODOS = ['columna', 'franja', 'esquina'];
  function kit(ctx, caja, paleta, semilla, t, contenido) {
    const C = contenido || {}, m = transformaDe(ctx), s = escalaDe(m), c = cajaDe(ctx, caja, s), P = resuelvePaleta(paleta);
    const sem = semilla == null ? 0 : semilla, r = azar(hash32('kit|' + sem), 'acomodo');
    const n = Number.isFinite(+sem) && Math.floor(+sem) === +sem ? Math.abs(+sem) : hash32(String(sem));
    const acomodo = ACOMODOS.includes(C.acomodo) ? C.acomodo : ACOMODOS[n % 3];
    const lado = C.lado != null ? C.lado : r.entero(0, 3);
    const g = grosorDe(ctx, {}, s), mn = Math.min(c.w, c.h), Mg = mn * 0.05, gap = mn * 0.022;
    const e = lerp(4.5, 7.5, 0.15) * g * 2.9;   // margen de rótulos de la retícula (cifras y letras por fuera)
    const base = { tinta: C.tinta || 'acento', tinta2: C.tinta2, fuente: C.fuente, fuenteCaja: C.fuenteCaja, fuenteVersion: C.fuenteVersion };
    const sub = k => (Number.isFinite(+sem) ? +sem : n) * 31 + k;
    const cajas = {};
    const fila = (x0, y0, ww, hh) => {
      cajas.partido = { x: x0, y: y0, w: hh, h: hh };
      const rw = Math.min(ww * 0.4, hh * 5.4);
      cajas.rotulo = { x: x0 + hh * 1.35, y: y0, w: rw, h: hh };
      cajas.sellos = { x: cajas.rotulo.x + rw + hh * 0.3, y: y0, w: hh * 3.2, h: hh };
      const bx = cajas.sellos.x + cajas.sellos.w + hh * 0.35;
      cajas.barras = { x: bx, y: y0 - hh * 0.08, w: Math.max(hh, x0 + ww - bx), h: hh * 1.16 };
    };
    const recuadros = (x0, y0, ww, hh) => {
      cajas.puntos = { x: x0, y: y0, w: hh, h: hh };
      cajas.foto = { x: x0 + hh + gap * 0.9, y: y0, w: Math.max(hh * 0.5, ww - hh - gap * 0.9), h: hh };
    };
    if (acomodo === 'columna') {
      const REL = [0.17, 1, 0.23, 0.1, 0.072, 0.42], huecos = [Math.max(0.03, e * 1.15 / (mn * 0.41)), 0.03, 0.028, 0.03, 0.034];
      const avail = c.h - 2 * Mg;
      let cw = Math.min(c.w * 0.41, avail / (REL.reduce((a, b) => a + b, 0) + huecos.reduce((a, b) => a + b, 0) + (e * 1.1) / (c.w * 0.41)));
      const usado = cw * (REL.reduce((a, b) => a + b, 0) + huecos.reduce((a, b) => a + b, 0)) + e * 1.1;
      const extra = Math.max(0, avail - usado), crece = Math.min(extra, cw * 0.5) / 5;
      const x0 = lado % 2 ? c.x + Mg : c.x + c.w - Mg - cw;
      let y0 = c.y + Mg + Math.max(0, extra - crece * 5) / 2;
      cajas.titulo = { x: x0, y: y0, w: cw, h: REL[0] * cw }; y0 += REL[0] * cw + huecos[0] * cw + crece;
      cajas.reticula = { x: x0, y: y0, w: cw, h: cw }; y0 += cw + e * 1.1 + huecos[1] * cw + crece;
      const ph = REL[2] * cw, es = Math.min(cw * 0.25, ph * 1.3);
      cajas.pildora = { x: x0, y: y0 + (es - ph) / 2, w: cw - es - cw * 0.03, h: ph }; cajas.esfera = { x: x0 + cw - es, y: y0, w: es, h: es };
      y0 += Math.max(ph, es) + huecos[2] * cw + crece;
      cajas.texto = { x: x0, y: y0, w: cw, h: REL[3] * cw }; y0 += REL[3] * cw + huecos[3] * cw + crece;
      fila(x0, y0, cw, REL[4] * cw); y0 += REL[4] * cw + huecos[4] * cw + crece;
      recuadros(x0, y0, cw, Math.min(REL[5] * cw, c.y + c.h - Mg - y0));
    } else if (acomodo === 'franja') {
      // franja: el título a todo lo ancho y, debajo, tres columnas (retícula | píldora, texto y fila | dos recuadros)
      const arriba = lado % 2 === 1, espejo = lado >= 2, sep = gap * 1.6;
      const s = Math.min((c.w - 2 * Mg - 2 * sep) / 2.55, c.h * 0.42), th = s * 0.36, bandH = th + gap * 1.2 + e + s + e * 0.4;
      const y0 = arriba ? c.y + Mg : c.y + c.h - Mg - bandH, yb = y0 + th + gap * 1.2 + e;
      const anchos = [s, c.w - 2 * Mg - 2 * sep - s - s * 0.5, s * 0.5], orden = espejo ? [2, 1, 0] : [0, 1, 2], xs = [];
      let xx = c.x + Mg;
      for (const k of orden) { xs[k] = xx; xx += anchos[k] + sep; }
      cajas.titulo = { x: c.x + Mg, y: y0, w: c.w - 2 * Mg, h: th };
      cajas.reticula = { x: xs[0], y: yb, w: s, h: s };
      const wB = anchos[1], ph = s * 0.2, es = Math.min(wB * 0.26, ph * 1.3);
      cajas.pildora = { x: xs[1], y: yb + (es - ph) / 2, w: wB - es - gap * 0.6, h: ph }; cajas.esfera = { x: xs[1] + wB - es, y: yb, w: es, h: es };
      cajas.texto = { x: xs[1], y: yb + es + gap * 1.4, w: wB, h: s * 0.2 };
      fila(xs[1], yb + s - s * 0.09, wB, s * 0.09);
      const wC = anchos[2];
      cajas.puntos = { x: xs[2], y: yb, w: wC, h: wC };
      cajas.foto = { x: xs[2], y: yb + wC + gap, w: wC, h: s - wC - gap };
    } else {
      // esquina: la retícula en la esquina del grupo; encima, la fila y los recuadros; al lado, esfera, píldora
      // y texto. El título, en la esquina contraria. Se arma para la esquina de abajo a la derecha y se refleja.
      const q = mn * 0.4, cl = q * 0.7, er = lado % 2 === 1, ab = lado < 2;
      const W = c.w, H = c.h, rect = (x, y, w, h) => ({ x: c.x + (er ? W - x - w : x), y: c.y + (ab ? y : H - y - h), w, h });
      const gx = W - Mg - q, gy = H - Mg - q - e * 0.4;
      cajas.reticula = rect(gx, gy, q, q);
      const fh = q * 0.075, fy = gy - e - gap - fh, rh = q * 0.42, ry = fy - gap * 1.2 - rh;
      const f0 = rect(gx, fy, q, fh); fila(f0.x, f0.y, q, fh);
      const r0 = rect(gx, ry, q, rh); recuadros(r0.x, r0.y, q, rh);
      if (er) { const a = cajas.puntos, b = cajas.foto; cajas.foto = { x: r0.x, y: b.y, w: b.w, h: b.h }; cajas.puntos = { x: r0.x + r0.w - a.w, y: a.y, w: a.w, h: a.h }; }
      const lx = gx - e - gap - cl, es = q * 0.34;
      cajas.esfera = rect(lx + cl - es, gy, es, es);
      cajas.pildora = rect(lx, gy + es + gap, cl, q * 0.2);
      cajas.texto = rect(lx, gy + q - q * 0.16, cl, q * 0.16);
      cajas.titulo = rect(Mg, Mg, W * 0.62, H * 0.2);
    }
    // título: a todo el ancho de su caja (sin pasar su alto)
    const titulo = String(C.titulo == null ? '' : C.titulo);
    if (titulo && cajas.titulo) {
      const L = letraDe({ letra: C.letra }), bx = cajas.titulo, m0 = mide(L, titulo, 100), k = Math.min(bx.w / m0.caja.w, bx.h / m0.caja.h) * 100;
      const color = colorDe(P, base.tinta, 'acento'), alinea = acomodo === 'columna' ? (lado % 2 ? 0 : 1) : acomodo === 'esquina' ? (lado % 2) : 0;
      const ancho = (m0.caja.w * k) / 100, ox = bx.x + (bx.w - ancho) * alinea - (m0.caja.x * k) / 100, oy = bx.y - (m0.caja.y * k) / 100;
      const T = new Path2D();
      escribe(ctx, L, titulo, ox, oy, k, color, T);
      if (L.propia) { trazo(ctx, color, Math.max(g, (k * 0.7) / 6 / 1.2), 'round', 'round'); ctx.stroke(T); }
    }
    const RET = Object.assign({}, base, { cantidad: 2, tamano: 0.15, variacion: 0.7, borde: 'abajo' });
    const rc = cajas.reticula, cr = { x: rc.x - e, y: rc.y - e, w: rc.w + 2 * e, h: rc.h + 2 * e };
    const esq = acomodo === 'esquina' ? (lado % 2 ? 1 : 0) + (lado < 2 ? 0 : 2) : acomodo === 'columna' ? (lado % 2 ? 1 : 0) : 0;
    const ret = pinta(ctx, 'reticula', RET, cr, P, sub(1), t);
    if (ret && ret.hueco) pinta(ctx, 'reticula-curva', Object.assign({}, base, { forma: 4, cantidad: 16, variacion: 1, esquina: esq }), ret.hueco, P, sub(2), t);
    pinta(ctx, 'reticula', RET, cr, P, sub(1), t);
    if (C.pildora) pinta(ctx, 'capsula', Object.assign({}, base, { forma: 0, tamano: 0.9, variacion: 0.55, texto: C.pildora, letra: C.letraPildora || C.letra }), cajas.pildora, P, sub(3), t);
    pinta(ctx, 'puntos', Object.assign({}, base, { forma: 2, cantidad: 15, tamano: 0.95 }), cajas.esfera, P, sub(4), t);
    if (C.texto) pinta(ctx, 'texto-reparto', Object.assign({}, base, { forma: 2, cantidad: 2, tamano: 1, texto: C.texto, letra: C.letraTexto }), cajas.texto, P, sub(5), t);
    pinta(ctx, 'sellos', Object.assign({}, base, { cantidad: 1, tamano: 1, variacion: 0, sello: 'partido' }), cajas.partido, P, sub(6), t);
    if (C.rotulo) pinta(ctx, 'capsula', Object.assign({}, base, { forma: 1, tamano: 0.62, variacion: 0, texto: C.rotulo, letra: C.letraTexto }), cajas.rotulo, P, sub(7), t);
    pinta(ctx, 'sellos', Object.assign({}, base, { cantidad: 3, tamano: 0.98, variacion: 0, sello: 'asterisco' }), cajas.sellos, P, sub(8), t);
    pinta(ctx, 'barras', Object.assign({}, base, { forma: 1, cantidad: Math.max(6, Math.round(cajas.barras.w / (cajas.barras.h * 0.32))), variacion: 0.7 }), cajas.barras, P, sub(9), t);
    pinta(ctx, 'puntos', Object.assign({}, base, { forma: 0, cantidad: 24, tamano: 0.78, red: r.elige(['cuadrada', 'cuadrada', 'hex', 'diagonal']) }), cajas.puntos, P, sub(10), t);
    if (C.fuente) pinta(ctx, 'umbral', Object.assign({}, base, { tamano: 0.25, variacion: 0.5, cantidad: 2 }), cajas.foto, P, sub(11), t);
    else pinta(ctx, 'puntos', Object.assign({}, base, { forma: 1, cantidad: 18, tamano: 0.9 }), cajas.foto, P, sub(11), t);
    return { acomodo, lado, cajas };
  }

  raiz.flipGraficos = {
    version: 2,
    lista,
    pinta,
    kit,
    rotulo,
    anchoRotulo: (texto, alto) => (unidadesRotulo(String(texto)) * alto) / 6,
    olvida: () => { GEO.m.clear(); LIENZOS.m.clear(); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
