// Escenas sintéticas para tests/texturas.cjs: superficies con textura conocida, vistas con perspectiva
// de verdad (un rectángulo inclinado proyectado con una cámara de focal conocida), con la luz despareja
// de un cuarto y la sombra del teléfono, sobre una mesa. Se sabe exactamente qué tendría que salir.
//   texEscenas.textura(nombre, lado)          la textura limpia (lienzo lado × lado, se repite sin costura)
//   texEscenas.vista(w, h, opciones)          la foto de la superficie: { canvas, quad, aspecto, mapa }
//   texEscenas.instalar()                     añade la escena «superficie» a la cámara de prueba
(function () {
  'use strict';
  function hash(x, y, s) {
    let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  // Ruido de valor periódico (periodo «per» celdas): la textura se repite sin costura de verdad.
  function vnoise(x, y, per, s, perY) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const py = perY || per, m = v => ((v % per) + per) % per, my = v => ((v % py) + py) % py;
    const a = hash(m(xi), my(yi), s), b = hash(m(xi + 1), my(yi), s), c = hash(m(xi), my(yi + 1), s), d = hash(m(xi + 1), my(yi + 1), s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  // Ruido blanco emborronado con una gaussiana (dando la vuelta): homogéneo, sin la retícula del ruido
  // de valor (que deja columnas lisas cada tantos puntos). Media 0, desviación 1. S × S.
  function ruidoSuave(S, sigma, seed) {
    const a = new Float32Array(S * S), t = new Float32Array(S * S), R = Math.ceil(sigma * 3), k = [];
    for (let i = 0; i < S * S; i++) a[i] = hash(i % S, (i / S) | 0, seed) - 0.5;
    let ks = 0; for (let d = -R; d <= R; d++) { const v = Math.exp(-d * d / (2 * sigma * sigma)); k.push(v); ks += v; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0; for (let d = -R; d <= R; d++) s += a[y * S + ((x + d + S) % S)] * k[d + R]; t[y * S + x] = s / ks; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0; for (let d = -R; d <= R; d++) s += t[((y + d + S) % S) * S + x] * k[d + R]; a[y * S + x] = s / ks; }
    let m = 0, q = 0; for (const v of a) { m += v; q += v * v; } m /= S * S; const sd = Math.sqrt(q / (S * S) - m * m) || 1;
    for (let i = 0; i < S * S; i++) a[i] = (a[i] - m) / sd;
    return a;
  }
  const fbm = (x, y, per, s, oct) => { let v = 0, amp = 0.5, f = 1, tot = 0; for (let o = 0; o < oct; o++) { v += amp * vnoise(x * f, y * f, per * f, s + o * 17); tot += amp; amp *= 0.5; f *= 2; } return v / tot; };
  const cache = new Map();
  const noise = (name, S) => { const key = 'ruido:' + name + S; if (!cache.has(key)) cache.set(key, name === 'cemento' ? [ruidoSuave(S, 3, 91), ruidoSuave(S, 1, 92), ruidoSuave(S, 4, 93)] : [ruidoSuave(S, 5, 94), ruidoSuave(S, 1.2, 95), ruidoSuave(S, 2.2, 96)]); return cache.get(key); };
  // Texturas (su lado en puntos; todas continuas): TELA (tejido de sarga), VETA (madera), PUNTOS (trama
  // de semitono a 30°), GRANO (cemento), LADRILLO.
  function textura(name, side) {
    const S = side || 512, key = name + ':' + S;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d', { willReadFrequently: true }), im = x.createImageData(S, S), d = im.data;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      let r = 0, g = 0, b = 0;
      const u = i / S, v = j / S;
      if (name === 'tela') {
        const P = S / 24, ci = Math.floor(i / P), cj = Math.floor(j / P), fx = (i % P) / P, fy = (j % P) / P;
        const over = ((ci + cj * 2) % 4) < 2;                       // sarga: el hilo de arriba se corre uno por fila
        const prof = over ? Math.sin(Math.PI * fy) : Math.sin(Math.PI * fx);
        const n = vnoise(i / 4, j / 4, S / 4, 3) - 0.5, tone = 0.55 + 0.4 * prof + 0.12 * n + 0.06 * (hash(over ? cj : ci, 0, 9) - 0.5);
        r = 214 * tone; g = 184 * tone; b = 140 * tone;
      } else if (name === 'veta') {
        const w = fbm(u * 4, v * 4, 4, 5, 3), ring = Math.sin(2 * Math.PI * (u * 9 + 1.6 * w)), fine = vnoise(i / 2, j / 32, S / 2, 8, S / 32) - 0.5;
        const tone = 0.62 + 0.22 * ring + 0.18 * fine;
        r = 168 * tone; g = 112 * tone; b = 70 * tone;
      } else if (name === 'puntos') {
        // (trama recta de 16 celdas, con el punto que crece y mengua: así cierra en el cuadro y se repite)
        const P = S / 16, X2 = i / P, Y2 = j / P, dd = Math.hypot(X2 - Math.round(X2), Y2 - Math.round(Y2));
        const rad = 0.28 + 0.12 * Math.sin(2 * Math.PI * u) * Math.sin(2 * Math.PI * v);
        const t = 1 - Math.max(0, Math.min(1, (dd - rad) * P / 1.2));
        r = 236 - 190 * t; g = 228 - 160 * t; b = 210 - 90 * t;
      } else if (name === 'grano') {
        const n1 = fbm(u * 16, v * 16, 16, 21, 4), n2 = vnoise(i / 2, j / 2, S / 2, 31), spot = vnoise(u * 40, v * 40, 40, 41) > 0.82 ? -0.18 : 0;
        const tone = 0.5 + 0.55 * (n1 - 0.5) + 0.22 * (n2 - 0.5) + spot;
        r = 160 * tone + 30; g = 158 * tone + 30; b = 150 * tone + 30;
      } else if (name === 'liso') {                                   // papel liso: casi sin detalle (para medir la luz sola)
        const n = vnoise(i / 2, j / 2, S / 2, 61) - 0.5, tone = 0.8 + 0.05 * n;
        r = 236 * tone; g = 230 * tone; b = 218 * tone;
      } else if (name === 'cuadricula') {                             // papel milimetrado: rayas finas cada 32, gruesas cada 128
        const fine = Math.min(i % 32, j % 32) < 2, thick = Math.min(i % 128, j % 128) < 3, n = vnoise(i / 2, j / 2, S / 2, 81) - 0.5;
        const t = thick ? 0.55 : fine ? 0.25 : 0;
        r = (246 + 6 * n) * (1 - t) + 70 * t; g = (244 + 6 * n) * (1 - t) + 130 * t; b = (236 + 6 * n) * (1 - t) + 200 * t;
      } else if (name === 'piel') {                                   // piel de naranja: grano fino al azar con poros
        const n1 = fbm(u * 32, v * 32, 32, 71, 3), n2 = vnoise(i / 1.5, j / 1.5, S / 1.5, 72) - 0.5, pit = vnoise(i / 5, j / 5, S / 5, 73), poro = pit > 0.78 ? -(pit - 0.78) * 1.6 : 0;
        const tone = 0.78 + 0.3 * (n1 - 0.5) + 0.08 * n2 + poro;
        r = 238 * tone; g = 128 * tone; b = 34 * tone;
      } else if (name === 'cemento' || name === 'naranja') {          // al azar y homogéneas (ruido blanco emborronado)
        const n = noise(name, S), o = j * S + i;
        if (name === 'cemento') { const tone = 0.52 + 0.16 * n[0][o] + 0.07 * n[1][o] - (n[2][o] > 1.6 ? 0.16 : 0); r = 160 * tone + 28; g = 157 * tone + 28; b = 149 * tone + 28; }
        else { const poro = n[2][o] > 1.5 ? -0.22 * Math.min(1, n[2][o] - 1.5) : 0, tone = 0.8 + 0.08 * n[0][o] + 0.05 * n[1][o] + poro; r = 236 * tone; g = 126 * tone; b = 32 * tone; }
      } else if (name === 'ladrillo') {
        const BW = S / 4, BH = S / 8, row = Math.floor(j / BH), off = (row % 2) * BW / 2, bx = ((i + off) % BW), by = j % BH;
        const mortar = bx < 5 || by < 5, n = vnoise(i / 4, j / 4, S / 4, 51) - 0.5, shade = hash(Math.floor((i + off) / BW), row, 52) - 0.5;
        if (mortar) { r = 190 + 30 * n; g = 186 + 30 * n; b = 176 + 30 * n; } else { const t = 0.85 + 0.25 * shade + 0.2 * n; r = 168 * t; g = 74 * t; b = 52 * t; }
      }
      const o = (j * S + i) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    cache.set(key, c);
    return c;
  }
  // Un rectángulo de proporción «aspecto» en un plano inclinado (cabeceo, guiñada, giro, en grados) a la
  // distancia z, visto por una cámara de focal f (fracción del lado largo) con el centro en el medio.
  // El giro de la pose (cabeceo, luego guiñada, luego giro) aplicado a un vector de la superficie.
  function rota(o, P) {
    const rx = (o.cabeceo || 0) * Math.PI / 180, ry = (o.guinada || 0) * Math.PI / 180, rz = (o.giro || 0) * Math.PI / 180;
    let [X, Y, Z] = P;
    let y1 = Y * Math.cos(rx) - Z * Math.sin(rx), z1 = Y * Math.sin(rx) + Z * Math.cos(rx); Y = y1; Z = z1;
    let x2 = X * Math.cos(ry) + Z * Math.sin(ry), z2 = -X * Math.sin(ry) + Z * Math.cos(ry); X = x2; Z = z2;
    let x3 = X * Math.cos(rz) - Y * Math.sin(rz), y3 = X * Math.sin(rz) + Y * Math.cos(rz); X = x3; Y = y3;
    return [X, Y, Z];
  }
  function proyecta(w, h, o) {
    const f = (o.f || 0.8) * Math.max(w, h), A = o.aspecto || 1.3, s = o.tam || 1, z = o.z || 2.2;
    const off = o.centro || [0, 0];
    const pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
      let [X, Y, Z] = rota(o, [(u - 0.5) * A * s, (v - 0.5) * s, 0]);
      X += off[0]; Y += off[1]; Z += z;
      return [f * X / Z + w / 2, f * Y / Z + h / 2];
    });
    return pts;
  }
  // Lo que leería la gravedad del teléfono (ejes del aparato, «arriba», como el navegador) con esa
  // pose, si la superficie es una MESA (su normal es la vertical) o una PARED (lo de arriba de la
  // superficie, v = 0, es lo de arriba del mundo). Cámara de atrás, pantalla sin girar.
  function gravedad(o, tipo) {
    const up = tipo === 'pared' ? rota(o, [0, -1, 0]) : rota(o, [0, 0, -1]);   // (en la cámara: x der., y abajo, z al frente)
    return [up[0], -up[1], -up[2]];
  }
  function squareToQuad(q) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return [x1 - x0, x3 - x0, x0, y1 - y0, y3 - y0, y0, 0, 0, 1];
    const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
  }
  function invert(m) {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  const LIN = new Float32Array(256); for (let k = 0; k < 256; k++) LIN[k] = Math.pow(k / 255, 2.2);
  const enc = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2));
  // La luz de la superficie (en sus coordenadas u, v): más de un lado y la sombra del teléfono abajo.
  function luz(u, v, o) {
    const grad = o.luz == null ? 0.62 : o.luz, sombra = o.sombra == null ? 0.38 : o.sombra;
    return (1.18 - grad * u) * (1 - sombra * Math.exp(-((u - 0.6) * (u - 0.6) + (v - 0.8) * (v - 0.8)) / (2 * 0.13 * 0.13)));
  }
  // La foto: { canvas, quad (fracciones, en orden arriba izq., arriba der., abajo der., abajo izq.), aspecto }.
  // o: { tex, aspecto, cabeceo, guinada, giro, z, tam, centro, repite (veces que cabe la textura a lo
  // ancho de la superficie), luz, sombra, mesa, lleno (la superficie ocupa todo el cuadro) }
  function vista(w, h, o) {
    o = o || {};
    const key = JSON.stringify([w, h, o]);
    if (cache.has(key)) return cache.get(key);
    const T = textura(o.tex || 'tela', 512), td = T.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 512, 512).data;
    const pts = o.lleno ? [[-0.3 * w, -0.3 * h], [1.3 * w, -0.3 * h], [1.3 * w, 1.3 * h], [-0.3 * w, 1.3 * h]] : proyecta(w, h, o);
    const q = [].concat(...pts), Hm = squareToQuad(q), Hi = invert(Hm), A = o.aspecto || 1.3, rep = o.repite || 3;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }), im = x.createImageData(w, h), d = im.data;
    const mesa = o.mesa || [58, 46, 40];
    const sample = (tu, tv, ch) => {                                 // bilineal, con la vuelta
      const X = ((tu % 512) + 512) % 512, Y = ((tv % 512) + 512) % 512, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0, x1 = (x0 + 1) % 512, y1 = (y0 + 1) % 512;
      const p = (xx, yy) => LIN[td[(yy * 512 + xx) * 4 + ch]];
      return p(x0, y0) * (1 - fx) * (1 - fy) + p(x1, y0) * fx * (1 - fy) + p(x0, y1) * (1 - fx) * fy + p(x1, y1) * fx * fy;
    };
    // (linterna: la luz sale del teléfono: cae fuerte del centro de la imagen a las orillas y deja un brillo al centro)
    const torch = (i, j) => { const r = Math.hypot(i + 0.5 - w / 2, j + 0.5 - h / 2) / Math.max(w, h), q = r / (o.linternaR || 0.42); return [1.15 / ((1 + q * q) * (1 + q * q)), (o.linternaBrillo == null ? 0.3 : o.linternaBrillo) * Math.exp(-r * r / (2 * 0.045 * 0.045))]; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const X = i + 0.5, Y = j + 0.5, zz = Hi[6] * X + Hi[7] * Y + Hi[8], u = (Hi[0] * X + Hi[1] * Y + Hi[2]) / zz, v = (Hi[3] * X + Hi[4] * Y + Hi[5]) / zz;
      const o4 = (j * w + i) * 4, T = o.linterna ? torch(i, j) : null;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        const L = (o.linterna ? T[0] : 1) * luz(u, v, o), tu = u * rep * 512, tv = v * rep * 512 / A;
        for (let ch = 0; ch < 3; ch++) d[o4 + ch] = enc(sample(tu, tv, ch) * L + (T ? T[1] : 0));
      } else {
        const n = (hash(i >> 1, j >> 1, 77) - 0.5) * 10, L = (o.linterna ? T[0] : 0.85 + 0.25 * (1 - i / w));
        for (let ch = 0; ch < 3; ch++) d[o4 + ch] = enc(LIN[Math.max(0, Math.min(255, Math.round(mesa[ch] + n)))] * L + (T ? T[1] * 0.3 : 0));
      }
      d[o4 + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    // Hi: de un punto de la foto (en puntos) a la superficie (u, v en 0..1); la superficie mide aspecto · tam × tam
    const out = { canvas: c, quad: q.map((v, k) => v / (k % 2 ? h : w)), aspecto: A, repite: rep, Hi, tam: o.tam || 1 };
    cache.set(key, out);
    return out;
  }
  // Una superficie grande y sin repetirse (piedra de manchas: miles de manchas al azar sobre el cemento),
  // para recorrerla con una cámara de mentira (el barrido). S × S.
  function grande(S) {
    const key = 'grande:' + S;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#857a6c'; x.fillRect(0, 0, S, S);
    // (un grano fino que no se repite: puntitos al azar)
    const im = x.getImageData(0, 0, S, S), d = im.data;
    for (let i = 0; i < S * S; i++) { const v = (hash(i % S, (i / S) | 0, 99) - 0.5) * 34; d[i * 4] += v; d[i * 4 + 1] += v; d[i * 4 + 2] += v; }
    x.putImageData(im, 0, 0);
    const n = Math.round(S * S / 700);
    for (let k = 0; k < n; k++) {
      const cx = hash(k, 1, 7) * S, cy = hash(k, 2, 7) * S, r = 3 + 26 * Math.pow(hash(k, 3, 7), 2.2), t = hash(k, 4, 7), sh = 0.35 + 0.65 * hash(k, 5, 7);
      x.fillStyle = 'rgba(' + Math.round(60 + 150 * t) + ',' + Math.round(50 + 120 * t * sh) + ',' + Math.round(40 + 90 * (1 - t)) + ',' + (0.35 + 0.5 * hash(k, 6, 7)).toFixed(2) + ')';
      x.beginPath(); x.ellipse(cx, cy, r, r * (0.4 + 0.6 * sh), hash(k, 8, 7) * 3.14, 0, 6.29); x.fill();
    }
    cache.set(key, c);
    return c;
  }
  // Un escritorio con cosas (no es una textura): madera, papeles, una computadora, una taza roja, notas
  // amarillas, un libro azul, una planta; con la luz de una ventana de un lado.
  function escritorio(w, h) {
    const key = 'escritorio:' + w + 'x' + h;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = x.createPattern(textura('veta', 512), 'repeat'); x.save(); x.scale(w / 900, w / 900); x.fillRect(0, 0, 900 * h / w + 900, 900 * h / w + 900); x.restore();
    const S = Math.min(w, h) / 100, obj = (cx, cy, rot, fn) => { x.save(); x.translate(cx * S, cy * S); x.rotate(rot); fn(); x.restore(); };
    // (todo encimado, como un escritorio de verdad: ninguna cosa enseña sus cuatro lados limpios)
    obj(38, 40, -0.15, () => { x.fillStyle = '#f4f1ea'; x.fillRect(-20 * S, -26 * S, 40 * S, 52 * S); x.fillStyle = '#ece7dc'; x.fillRect(-14 * S, -30 * S, 36 * S, 48 * S); x.fillStyle = '#555'; for (let k = 0; k < 9; k++) x.fillRect(-10 * S, (-22 + k * 4.5) * S, (20 + (k % 3) * 4) * S, 0.8 * S); });
    obj(62, 60, 0.22, () => { x.fillStyle = '#26282d'; x.fillRect(-26 * S, -17 * S, 52 * S, 34 * S); x.fillStyle = '#3d4048'; x.fillRect(-22 * S, -13 * S, 44 * S, 20 * S); x.fillStyle = '#121316'; x.fillRect(-8 * S, 10 * S, 16 * S, 4 * S); });
    obj(24, 18, 0, () => { x.fillStyle = '#b3261e'; x.beginPath(); x.arc(0, 0, 9 * S, 0, 7); x.fill(); x.fillStyle = '#5a1410'; x.beginPath(); x.arc(0, 0, 6.5 * S, 0, 7); x.fill(); x.strokeStyle = '#b3261e'; x.lineWidth = 2.2 * S; x.beginPath(); x.arc(10 * S, 0, 4 * S, -1.2, 1.2); x.stroke(); });
    obj(20, 58, 0.4, () => { x.fillStyle = '#f2d335'; x.fillRect(-7 * S, -7 * S, 14 * S, 14 * S); x.fillStyle = '#f7e36a'; x.fillRect(2 * S, -12 * S, 13 * S, 13 * S); });
    obj(52, 82, -0.3, () => { x.fillStyle = '#1f4e9a'; x.fillRect(-18 * S, -8 * S, 36 * S, 16 * S); x.fillStyle = '#e8e2d0'; x.fillRect(-18 * S, 6 * S, 36 * S, 2 * S); });
    obj(84, 30, 0, () => { x.fillStyle = '#6b4a2a'; x.beginPath(); x.arc(0, 6 * S, 7 * S, 0, 7); x.fill(); x.fillStyle = '#2f7a3b'; for (let k = 0; k < 9; k++) { x.beginPath(); x.ellipse(Math.cos(k) * 7 * S, -3 * S + Math.sin(k * 1.7) * 6 * S, 7 * S, 2.6 * S, k, 0, 7); x.fill(); } });
    obj(46, 30, 0.9, () => { x.fillStyle = '#e0a526'; x.fillRect(-26 * S, -0.9 * S, 52 * S, 1.8 * S); x.fillStyle = '#222'; x.fillRect(25 * S, -0.9 * S, 2 * S, 1.8 * S); });
    x.strokeStyle = '#111'; x.lineWidth = 0.8 * S; x.beginPath(); x.moveTo(62 * S, 75 * S); x.bezierCurveTo(80 * S, 95 * S, 95 * S, 70 * S, 140 * S, 88 * S); x.stroke();
    for (const [cx, cy, r, col] of [[78, 86, 2.4, '#c9a24a'], [82, 88, 2, '#b8b8b8'], [12, 84, 3, '#d8d0c0']]) { x.fillStyle = col; x.beginPath(); x.arc(cx * S, cy * S, r * S, 0, 7); x.fill(); }
    // la luz: una ventana a la izquierda (más clara de ese lado) y un poco más cálida lejos de ella
    const im = x.getImageData(0, 0, w, h), d = im.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const L = 1.22 - 0.7 * i / w - 0.15 * j / h, o4 = (j * w + i) * 4;
      for (let ch = 0; ch < 3; ch++) d[o4 + ch] = enc(LIN[d[o4 + ch]] * L);
    }
    x.putImageData(im, 0, 0);
    cache.set(key, c);
    return c;
  }
  // Lo que tendría que salir: la textura limpia en la rejilla de la superficie (n × round(n / aspecto)).
  function verdad(o, n) {
    const T = textura(o.tex || 'tela', 512), td = T.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 512, 512).data;
    const A = o.aspecto || 1.3, rep = o.repite || 3, W = n, H = Math.round(n / A), out = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const tu = Math.floor(((i + 0.5) / W) * rep * 512) % 512, tv = Math.floor(((j + 0.5) / H) * rep * 512 / A) % 512, k = (tv * 512 + tu) * 4;
      out[j * W + i] = td[k] * 0.299 + td[k + 1] * 0.587 + td[k + 2] * 0.114;
    }
    return { data: out, w: W, h: H };
  }
  // La cámara de mentira del barrido sobre la superficie grande: el centro va de «desde» a «hasta» en
  // «seg» segundos a partir de window.__barridoT0 (si no, se queda en «desde»), con la sombra del
  // teléfono y el brillo de una lámpara quietos en el cuadro.
  function barridoCuadro(x, w, h, o) {
    const B = grande(2600), t0 = window.__barridoT0, f = t0 ? Math.min(1, Math.max(0, (performance.now() - t0) / 1000 / (o.seg || 3))) : 0;
    const a = o.desde || [900, 1000], b = o.hasta || [1500, 1000], cx = a[0] + (b[0] - a[0]) * f, cy = a[1] + (b[1] - a[1]) * f;
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(B, cx - w / 2, cy - h / 2, w, h, 0, 0, w, h);
    x.globalCompositeOperation = 'multiply'; let g = x.createRadialGradient(w / 2, h * 0.8, 30, w / 2, h * 0.8, h * 0.33); g.addColorStop(0, 'rgb(110,110,110)'); g.addColorStop(1, 'rgb(255,255,255)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'screen'; g = x.createRadialGradient(w * 0.66, h * 0.32, 4, w * 0.66, h * 0.32, h * 0.07); g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.restore();
  }
  function instalar() {
    if (!window.FlipScenes || FlipScenes.__texturas) return;
    const draw = FlipScenes.draw;
    FlipScenes.draw = function (ctx, w, h, name, t, options) {
      if (name === 'escritorio') { ctx.drawImage(escritorio(w, h), 0, 0); return; }
      if (name === 'barrido') { barridoCuadro(ctx, w, h, options || {}); return; }
      if (name !== 'superficie') return draw.apply(this, arguments);
      ctx.drawImage(vista(w, h, options || {}).canvas, 0, 0);
    };
    FlipScenes.__texturas = true;
  }
  window.texEscenas = { textura, vista, verdad, proyecta, instalar, luz, rota, gravedad, escritorio, grande };
})();
