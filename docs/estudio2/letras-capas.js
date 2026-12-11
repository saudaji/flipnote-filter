'use strict';
// LAS LETRAS DE CAPAS (ESTUDIO único · pieza C): PÍXEL, VIDEO, SERIF, LECTURA y BOOM, las cinco familias de la capa
// TEXTO de CAPAS, entran a LETRA como familias DIFERIDAS de flipTipos, con estos ids (CONTRATO §8): PIXEL, VIDEO, SERIF,
// LECTURA, BOOM. Con los mismos archivos que usaba CAPAS: ../letras.js (los dibujos de puntos de PÍXEL y VIDEO, el peso
// y la escala de cada una) y ../brand/fuentes/letras.css (Fraunces, Archivo y Fredoka, de licencia abierta). Nada se
// pide al abrir la página: una familia se pide cuando su ficha se pinta, cuando se elige o cuando se abre un proyecto
// que la usa (lista / carga, como las otras diferidas). flipTipos no se toca: se envuelven sus funciones; las familias
// de la casa y las externas siguen por las de siempre.
//   · PÍXEL y VIDEO: cada punto es un cuadro del contorno (punto por punto el dibujo de CAPAS).
//   · SERIF, LECTURA y BOOM: el navegador no da el contorno de una letra web, así que se CALCA una vez por letra y peso:
//     se pinta a 256 px y se sigue su orilla al 50 % de la tinta (con décimas de punto: la tinta del borde dice dónde
//     cae) en rectas finas. Con un contorno de verdad funcionan solas la curva, los efectos, el grano, el cursor, el
//     CONTORNO… El acomodo es el del navegador (lo que mide cada renglón, con sus pares).
(() => {
  const T = globalThis.flipTipos;
  if (!T || T.__capas) return;
  const base = { mide: T.mide, traza: T.traza, piezas: T.piezas, contornos: T.contornos, enForma: T.enForma, familias: T.familias };
  // id de flipTipos → su familia en letras.js; las web, con su familia CSS y el rango de peso que declara letras.css
  const FAM = {
    PIXEL: { f: 'pixel', nombre: 'PÍXEL' },
    VIDEO: { f: 'video', nombre: 'VIDEO' },
    SERIF: { f: 'serif', nombre: 'SERIF', css: 'Fraunces', rango: [700, 900] },
    LECTURA: { f: 'lectura', nombre: 'LECTURA', css: 'Archivo', rango: [100, 900] },
    BOOM: { f: 'boom', nombre: 'BOOM', css: 'Fredoka', rango: [500, 700] },
  };
  const IDS = Object.keys(FAM), mia = f => typeof f === 'string' && Object.hasOwn(FAM, f);
  const ruta = p => new URL(p, document.baseURI).href;
  // ── CARGA (diferida) ──────────────────────────────────────────────────────────────────────────────────────────
  const listas = new Set(), cargas = new Map();
  let guion = null, hoja = null;
  const pide = (crea, falla) => new Promise((ok, no) => { const el = crea(); el.onload = () => ok(); el.onerror = () => { el.remove(); falla(); no(new Error('no llegó ' + (el.src || el.href))); }; document.head.append(el); });
  function cargaGuion() {
    if (globalThis.flipLetras) return Promise.resolve();
    return guion || (guion = pide(() => Object.assign(document.createElement('script'), { src: ruta('../letras.js') }), () => { guion = null; }));
  }
  function cargaHoja() {
    return hoja || (hoja = pide(() => Object.assign(document.createElement('link'), { rel: 'stylesheet', href: ruta('../brand/fuentes/letras.css') }), () => { hoja = null; }));
  }
  const fuente = (id, w, px) => w + ' ' + px + 'px "' + FAM[id].css + '"';
  function carga(id) {
    if (listas.has(id)) return Promise.resolve();
    if (!cargas.has(id)) cargas.set(id, (async () => {
      await cargaGuion();
      if (FAM[id].css) {
        await cargaHoja();
        const w = pesoDe(id, .5);
        await document.fonts.load(fuente(id, w, 100), 'AÁaáÑñ¿09');
        if (!document.fonts.check(fuente(id, w, 100), 'Aa')) throw new Error('sin ' + FAM[id].css);
      }
      listas.add(id);
    })().catch(err => { cargas.delete(id); throw err; }));
    return cargas.get(id);
  }
  // ── EL PESO: PESO de la capa (0…1, 0,5 el de CAPAS) al peso CSS, dentro de lo que la letra tiene (de 50 en 50) ────
  const letra = id => globalThis.flipLetras?.familia(FAM[id].f) || {};
  function pesoDe(id, p) {
    const F = FAM[id], [lo, hi] = F.rango, b = Math.max(lo, Math.min(hi, letra(id).peso || hi));
    const v = Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : .5;
    const w = v <= .5 ? b - (.5 - v) / .5 * (b - lo) : b + (v - .5) / .5 * (hi - b);
    return Math.round(Math.max(lo, Math.min(hi, w)) / 50) * 50;
  }
  // ── LOS GLIFOS (en unidades de 1000 por cuerpo, la línea base en y = 0 y la y hacia abajo, como flipTipos) ─────────
  const glifos = new Map();
  function glifo(id, w, ch) {
    const k = id + '|' + w + '|' + ch;let g = glifos.get(k);
    if (g) return g;
    g = FAM[id].css ? calca(id, w, ch) : puntos(id, ch);
    if (glifos.size > 900) glifos.delete(glifos.keys().next().value);
    glifos.set(k, g);return g;
  }
  // PÍXEL y VIDEO: los puntos de letras.js (cap = 0,7 del cuerpo, como CAPAS), en tiras por renglón.
  function puntos(id, ch) {
    const L = flipLetras, f = FAM[id].f, M = L.metrica(f), u = 700 * (letra(id).escala || 1) / M.cap, gl = L.glifo(f, ch);
    if (!gl) return reserva(ch);
    const filas = new Map(), path = new Path2D();
    for (let i = 0; i < gl.px.length; i += 2) { const y = gl.px[i + 1];if (!filas.has(y)) filas.set(y, []);filas.get(y).push(gl.px[i]); }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [y, xs] of filas) {
      xs.sort((a, b) => a - b);
      for (let j = 0; j < xs.length;) {
        let e = j;while (e + 1 < xs.length && xs[e + 1] <= xs[e] + 1) e++;
        const X = xs[j] * u, Y = (y - M.cap) * u, W = (xs[e] - xs[j] + 1) * u;
        path.rect(X, Y, W, u);x0 = Math.min(x0, X);x1 = Math.max(x1, X + W);y0 = Math.min(y0, Y);y1 = Math.max(y1, Y + u);
        j = e + 1;
      }
    }
    return { avance: (gl.w + M.aire) * u, path, caja: filas.size ? [x0, y0, x1, y1] : null };
  }
  // (una letra que la de puntos no tiene: la GORDA de la casa, como en CAPAS iba la de lectura)
  function reserva(ch) {
    const m = base.mide(ch, 'GORDA', {}, 1000), p = base.traza(ch, 'GORDA', {}, 1000);
    return { avance: m.avance, path: p, caja: m.ancho > 0 ? [m.x, m.y, m.x + m.ancho, m.y + m.alto] : null };
  }
  // CALCAR una letra web: pintarla a S px y seguir su orilla (marching squares sobre la tinta, al 50 %).
  const S = 256;
  let calco = null, cx = null;
  function lienzoCalco(W, H) {
    if (!calco) { calco = document.createElement('canvas');calco.__capa = 'letras:calco';cx = calco.getContext('2d', { willReadFrequently: true }); }
    if (calco.width < W || calco.height < H) { calco.width = Math.max(calco.width, W);calco.height = Math.max(calco.height, H); }
    return cx;
  }
  function calca(id, w, ch) {
    const k = 1000 * (letra(id).escala || 1) / S, x = lienzoCalco(8, 8), f = fuente(id, w, S);
    x.setTransform(1, 0, 0, 1, 0, 0);x.font = f;
    const m = x.measureText(ch), avance = m.width * k;
    const L = Math.ceil(m.actualBoundingBoxLeft) + 3, A = Math.ceil(m.actualBoundingBoxAscent) + 3;
    const W = L + Math.ceil(m.actualBoundingBoxRight) + 3, H = A + Math.ceil(m.actualBoundingBoxDescent) + 3;
    if (!ch.trim() || !(W > 7 && H > 7)) return { avance, path: new Path2D(), caja: null };
    const c = lienzoCalco(W, H);
    c.setTransform(1, 0, 0, 1, 0, 0);c.clearRect(0, 0, W, H);c.font = f;c.textAlign = 'left';c.textBaseline = 'alphabetic';c.fillStyle = '#000';
    c.fillText(ch, L, A);
    const anillos = orillas(c.getImageData(0, 0, W, H).data, W, H), path = new Path2D();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const a of anillos) {
      const q = simplifica(a, .1);if (q.length < 6) continue;
      for (let i = 0; i < q.length; i += 2) {
        const X = (q[i] - L) * k, Y = (q[i + 1] - A) * k;
        if (i) path.lineTo(X, Y);else path.moveTo(X, Y);
        x0 = Math.min(x0, X);x1 = Math.max(x1, X);y0 = Math.min(y0, Y);y1 = Math.max(y1, Y);
      }
      path.closePath();
    }
    return { avance, path, caja: x0 < Infinity ? [x0, y0, x1, y1] : null };
  }
  // Las orillas de la tinta (canal alfa de una imagen W × H) como anillos cerrados [x0, y0, x1, y1, …], en px, con la
  // tinta siempre del mismo lado: los huecos (la o, la a) giran al revés que lo de afuera y se rellenan bien juntos.
  // Cada celda entre cuatro centros de punto da sus cruces en el sentido del reloj; un tramo va del cruce donde se
  // entra a la tinta al cruce donde se sale (en una celda en silla, por el centro si el centro tiene tinta).
  function orillas(px, W, H) {
    const iso = 127.5, sig = new Map(), a = i => px[i * 4 + 3];
    const kH = (x, y) => (y * W + x) * 2, kV = (x, y) => (y * W + x) * 2 + 1;
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const tl = a(y * W + x), tr = a(y * W + x + 1), br = a((y + 1) * W + x + 1), bl = a((y + 1) * W + x);
      const n = (tl > iso) + (tr > iso) + (br > iso) + (bl > iso);
      if (n === 0 || n === 4) continue;
      // las cuatro orillas en el sentido del reloj: arriba (tl→tr), derecha (tr→br), abajo (br→bl), izquierda (bl→tl)
      const c = [];
      if ((tl > iso) !== (tr > iso)) c.push([kH(x, y), tr > iso]);
      if ((tr > iso) !== (br > iso)) c.push([kV(x + 1, y), br > iso]);
      if ((br > iso) !== (bl > iso)) c.push([kH(x, y + 1), bl > iso]);
      if ((bl > iso) !== (tl > iso)) c.push([kV(x, y), tl > iso]);
      if (c.length === 2) { const [p, q] = c[0][1] ? [c[0], c[1]] : [c[1], c[0]];sig.set(p[0], q[0]);continue; }
      // silla: entradas y salidas se alternan; sin tinta al centro, cada entrada va a la salida que le sigue
      const centro = (tl + tr + br + bl) / 4 > iso;
      for (let i = 0; i < 4; i++) if (c[i][1]) sig.set(c[i][0], c[(i + (centro ? 3 : 1)) % 4][0]);
    }
    const punto = k => {
      const e = k >> 1, x = e % W, y = (e - x) / W;
      if (k & 1) { const p = a(y * W + x), q = a((y + 1) * W + x);return [x + .5, y + .5 + (iso - p) / (q - p)]; }
      const p = a(y * W + x), q = a(y * W + x + 1);return [x + .5 + (iso - p) / (q - p), y + .5];
    };
    const anillos = [], vistos = new Set();
    for (const k0 of sig.keys()) {
      if (vistos.has(k0)) continue;
      const anillo = [];let k = k0, n = 0;
      while (k !== undefined && !vistos.has(k) && n++ < 200000) { vistos.add(k);anillo.push(...punto(k));k = sig.get(k); }
      if (anillo.length >= 6) anillos.push(anillo);
    }
    return anillos;
  }
  // Menos puntos sin salirse más de `tol` px (Douglas-Peucker, en las dos mitades del anillo).
  function simplifica(p, tol) {
    const n = p.length / 2;if (n < 8) return p;
    let lejos = 0, d0 = -1;
    for (let i = 1; i < n; i++) { const d = (p[2 * i] - p[0]) ** 2 + (p[2 * i + 1] - p[1]) ** 2;if (d > d0) { d0 = d;lejos = i; } }
    const marca = new Uint8Array(n + 1);marca[0] = marca[lejos] = marca[n] = 1;
    const pt = i => i % n, pila = [[0, lejos], [lejos, n]], t2 = tol * tol;
    while (pila.length) {
      const [i0, i1] = pila.pop();if (i1 - i0 < 2) continue;
      const ax = p[2 * pt(i0)], ay = p[2 * pt(i0) + 1], bx = p[2 * pt(i1)], by = p[2 * pt(i1) + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
      let m = -1, im = -1;
      for (let i = i0 + 1; i < i1; i++) {
        const x = p[2 * i] - ax, y = p[2 * i + 1] - ay, t = Math.max(0, Math.min(1, (x * dx + y * dy) / l2)), d = (x - t * dx) ** 2 + (y - t * dy) ** 2;
        if (d > m) { m = d;im = i; }
      }
      if (m > t2) { marca[im] = 1;pila.push([i0, im], [im, i1]); }
    }
    const out = [];for (let i = 0; i < n; i++) if (marca[i]) out.push(p[2 * i], p[2 * i + 1]);
    return out;
  }
  // ── EL ACOMODO de un renglón: dónde va cada letra (las web, con lo que el navegador mide: sus pares incluidos) ─────
  const acomodos = new Map();
  function xsWeb(id, w, letras) {
    const k = id + '|' + w + '|' + letras.join('');let xs = acomodos.get(k);
    if (xs) return xs;
    const c = lienzoCalco(8, 8), e = 1000 * (letra(id).escala || 1) / S;c.font = fuente(id, w, S);
    xs = [];let pref = '';
    for (const l of letras) { xs.push(c.measureText(pref).width * e);pref += l; }
    xs.push(c.measureText(pref).width * e);
    if (acomodos.size > 300) acomodos.clear();
    acomodos.set(k, xs);return xs;
  }
  function acomodo(texto, id, ejes, cuerpo, visita) {
    const letras = Array.from(String(texto ?? '').normalize('NFC')).filter(l => !/^\p{Mark}$/u.test(l));
    if (!letras.length) return 0;
    const s = Math.max(0, Number.isFinite(cuerpo) ? cuerpo : 1000) / 1000, n = letras.length, porLetra = typeof ejes === 'function';
    if (FAM[id].css) {
      const w0 = pesoDe(id, (porLetra ? ejes(0, n) : ejes)?.peso), xs = xsWeb(id, w0, letras);
      letras.forEach((l, i) => visita(glifo(id, porLetra ? pesoDe(id, ejes(i, n)?.peso) : w0, l), l, xs[i] * s, s, i, xs[i + 1] - xs[i]));
      return xs[n] * s;
    }
    let x = 0;
    letras.forEach((l, i) => { const g = glifo(id, 0, l);visita(g, l, x * s, s, i, g.avance);x += g.avance; });
    return x * s;
  }
  // ── LO QUE DA flipTipos para estas familias ─────────────────────────────────────────────────────────────────────
  function mide(texto, id, ejes, cuerpo) {
    const avances = [];let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const avance = acomodo(texto, id, ejes, cuerpo, (g, l, x, s, i, av) => {
      const c = g.caja, caja = c && { x: x + s * c[0], y: s * c[1], ancho: s * (c[2] - c[0]), alto: s * (c[3] - c[1]) };
      avances.push({ letra: l, x, avance: av * s, caja });
      if (!c) return;
      x0 = Math.min(x0, x + s * c[0]);x1 = Math.max(x1, x + s * c[2]);y0 = Math.min(y0, s * c[1]);y1 = Math.max(y1, s * c[3]);
    });
    const caja = x0 === Infinity ? { x: 0, y: 0, ancho: 0, alto: 0 } : { x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0 };
    return { ...caja, caja, avance, avances };
  }
  function traza(texto, id, ejes, cuerpo) {
    const path = new Path2D();
    acomodo(texto, id, ejes, cuerpo, (g, l, x, s) => { if (g.caja && s > 0) path.addPath(g.path, { a: s, d: s, e: x, f: 0 }); });
    return path;
  }
  function piezas(texto, id, ejes, cuerpo) {
    const out = [];
    acomodo(texto, id, ejes, cuerpo, (g, letra, x, s, indice) => { if (!g.caja || !(s > 0)) return;const path = new Path2D();path.addPath(g.path, { a: s, d: s, e: x, f: 0 });out.push({ letra, indice, pieza: 0, path }); });
    return out;
  }
  // (mientras la familia no llega: la de reserva de flipTipos —la GORDA— y se pide, como hacen las externas)
  const conReserva = (fn, propia) => (texto, familia, ejes, cuerpo, ...mas) => {
    if (!mia(familia)) return fn(texto, familia, ejes, cuerpo, ...mas);
    if (propia && listas.has(familia)) return propia(texto, familia, ejes, cuerpo);
    carga(familia).catch(() => {});
    return fn(texto, 'GORDA', {}, cuerpo, ...mas);
  };
  T.familias = () => base.familias().concat(IDS.map(id => ({ id, nombre: FAM[id].nombre, caja: 'mixta',
    ejes: FAM[id].css ? [{ id: 'peso', nombre: 'Peso', min: 0, max: 1, def: .5 }] : [], lista: listas.has(id), carga: () => carga(id) })));
  T.mide = conReserva(base.mide, mide);
  T.traza = conReserva(base.traza, traza);
  T.piezas = conReserva(base.piezas, piezas);
  T.contornos = conReserva(base.contornos, null);
  T.enForma = conReserva(base.enForma, null);
  T.__capas = { IDS, FAM, carga, lista: id => listas.has(id), pesoDe, glifos: () => glifos.size };
  // LA FICHA DE LETRA de SERIF, LECTURA y BOOM: con la letra web tal cual (la misma que se calca), sin calcar nada al
  // abrir la hoja de LETRA (calcar sus letras ahí pasaba de 30 ms por cuadro con la CPU ×4). Las demás, como siempre.
  if (typeof Fichas !== 'undefined' && typeof Fichas.letra === 'function') {
    const letra0 = Fichas.letra;
    Fichas.letra = (c, op) => {
      const id = op?.valor;
      if (!mia(id) || !FAM[id].css || !listas.has(id)) return letra0(c, op);
      const g = c.getContext('2d'), px = 100 * (letra(id).escala || 1);
      g.setTransform(1, 0, 0, 1, 0, 0);g.globalAlpha = 1;g.globalCompositeOperation = 'source-over';g.fillStyle = op.fondo;g.fillRect(0, 0, c.width, c.height);
      g.font = fuente(id, pesoDe(id, .5 + (+op.peso || 0)), px);g.textAlign = 'left';g.textBaseline = 'alphabetic';
      const m = g.measureText(op.texto), l = m.actualBoundingBoxLeft, r = m.actualBoundingBoxRight, a = m.actualBoundingBoxAscent, d = m.actualBoundingBoxDescent;
      const k = Math.min(c.width * .8 / Math.max(1, l + r), c.height * .6 / Math.max(1, a + d));
      g.translate(c.width / 2 - (r - l) / 2 * k, c.height / 2 + (a - d) / 2 * k);g.scale(k, k);g.fillStyle = op.tinta;g.fillText(op.texto, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0);
      return null;
    };
  }
})();
