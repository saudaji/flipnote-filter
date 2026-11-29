// FLIP · TEXTURAS: la biblioteca de texturas escaneadas (las guarda ESCÁNER, las usan CLON y ESTUDIO).
//
// Cada textura se guarda en este teléfono (en el almacén del navegador, como el carrete: nada sale del
// aparato) con dos imágenes —la tesela que se repite sin costura y el recorte tal cual— y sus RASGOS,
// una descripción corta con la que se compara con otras:
//   color         el color medio (OKLab, con potencia 2,2 como CLON)
//   contraste     cuánto varía la luz;  detalle: cuánto varía el detalle fino (lo que queda al quitar
//                 lo grande), en las mismas unidades
//   grano         el tamaño típico del detalle (fracción del lado): el centro del espectro del detalle
//   orientacion   hacia dónde corre (grados, 0 = horizontal) y coherencia (0 sin dirección, 1 rayas)
//   periodicidad  0 un grano al azar, 1 una trama que se repite (tejido, puntos, ladrillo)
//   homogeneidad  1 si el detalle está igual en todas partes (una textura), menos si se concentra (una foto)
//   espectro      la energía del detalle en 10 bandas de frecuencia, de octava y media en media (suma 1)
//   angular       la energía en 12 direcciones (suma 1)
// Dos texturas se parecen si sus espectros casan (dejando que una esté hasta el doble de cerca o de lejos
// que la otra: la distancia del teléfono a la superficie no se sabe), sus direcciones casan (con
// cualquier giro), se repiten igual y, si los dos traen color, el color se parece.
//
//   await flipTexturas.list()                  [{ id, nombre, fecha, w, h, continua, rasgos, thumb }], la más nueva primero
//   await flipTexturas.get(id)                 lo anterior más blob (la tesela) y cruda (el recorte tal cual)
//   await flipTexturas.bitmap(id, lado)        ImageBitmap de la tesela a ese lado largo (con caché)
//   await flipTexturas.add({ blob, cruda?, nombre?, continua, rasgos? })  → id; llena (60 o 220 MB, o sin sitio en el
//                                              aparato): no borra ninguna, no la guarda y rechaza con code 'llena'
//   await flipTexturas.remove(id) · rename(id, nombre) · exportar(id)
//   await flipTexturas.parecida(rasgos, umbral?)   la guardada que más se parece ({ …, distancia, escala }) o null
//   flipTexturas.rasgos(rgba, w, h) · distancia(a, b) · encode(lienzo)
//   evento «flip-texturas» en window cuando la biblioteca cambia ({ detail: { tipo, id } })
// Y dos usos de una textura guardada:
//   flipTexturas.sobre(ctx, textura, w, h)     su relieve encima de una imagen (el grano de un look de CLON)
//   la capa TEXTURA de ESTUDIO (CAPAS): relieve, tinta o fondo, con la escala que se elija.
const flipTexturas = (() => {
  'use strict';
  const DB = 'flip-texturas', STORE = 'texturas', MAX_ITEMS = 60, MAX_BYTES = 220 * 1048576, UMBRAL = 0.55;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const $ = id => document.getElementById(id);
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let opening = null, memory = null, index = null, nextId = 1, asBytes = false, asked = false;

  // ── Almacén (como carrete.js) ───────────────────────────────────────────────
  function open() {
    if (memory) return Promise.resolve(null);
    if (!opening) opening = new Promise((ok, no) => {
      let r;
      try { r = indexedDB.open(DB, 1); } catch (error) { no(error); return; }
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('bloqueado'));
    }).catch(() => { memory = new Map(); return null; });
    return opening;
  }
  const store = (db, mode) => db.transaction(STORE, mode).objectStore(STORE);
  const card = r => ({ id: r.id, nombre: r.nombre, fecha: r.fecha, w: r.w, h: r.h, continua: !!r.continua, rasgos: r.rasgos || null, thumb: r.thumb || '', size: r.size || 0 });
  async function load() {
    if (index) return index;
    const db = await open();
    const rows = db ? await req(store(db, 'readonly').getAll()) : [...memory.values()];
    index = rows.map(card).sort((a, b) => b.id - a.id);
    return index;
  }
  const changed = (tipo, id) => { try { window.dispatchEvent(new CustomEvent('flip-texturas', { detail: { tipo, id } })); } catch (_) {} paintAll(); };
  const blobOf = (blob, data, type) => blob || (data ? new Blob([data], { type: type || 'image/png' }) : null);
  async function get(id) {
    id = +id;
    const db = await open(), row = db ? await req(store(db, 'readonly').get(id)) : memory.get(id) || null;
    if (!row) return null;
    return { ...card(row), blob: blobOf(row.blob, row.data, row.type), cruda: blobOf(row.cruda, row.crudaData, row.crudaType) };
  }
  // Una imagen pequeña de una imagen (para la tira y la galería).
  async function thumbOf(blob) {
    try {
      const bmp = await createImageBitmap(blob), k = 160 / Math.max(bmp.width, bmp.height), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      const x = c.getContext('2d'); x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {}
      x.drawImage(bmp, 0, 0, c.width, c.height);
      const out = { url: c.toDataURL('image/jpeg', 0.78), w: bmp.width, h: bmp.height };
      bmp.close && bmp.close();
      return out;
    } catch (_) { return { url: '', w: 0, h: 0 }; }
  }
  async function pixelsOf(blob, side) {
    const bmp = await createImageBitmap(blob), k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    return { data: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  }
  // El nombre de fábrica sale de cómo es: TRAMA (se repite), VETA (corre hacia un lado), GRANO (fino, al
  // azar), PIEDRA (grueso, al azar), LISA (casi sin detalle); y un número.
  function kindOf(r) {
    if (!r) return 'TEXTURA';
    if (r.detalle < 0.008) return 'LISA';
    if (r.coherencia > 0.5) return 'VETA';
    if (r.periodicidad > 0.6) return 'TRAMA';
    return r.grano < 0.05 ? 'GRANO' : 'PIEDRA';
  }
  async function add(entry) {
    const e = entry || {};
    if (!e.blob || typeof e.blob.size !== 'number') throw new Error('falta la imagen');
    const list = await load();
    const bytes = list.reduce((s, c) => s + (c.size || 0), 0);
    const size = e.blob.size + (e.cruda ? e.cruda.size : 0);
    // Llena: no sale ninguna (son de la persona y no se pierden solas). La nueva no entra; quien llama
    // lo sabe por el error (code: 'llena') y la ficha de ESCÁNER lo enseña hasta que se borre alguna.
    if (list.length >= tope.items || bytes + size > tope.bytes) throw llena();
    if (!asked) { asked = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (_) {} }
    const t = await thumbOf(e.blob);
    let rasgos = e.rasgos || null;
    if (!rasgos) { try { const p = await pixelsOf(e.blob, 256); rasgos = rasgosDe(p.data, p.w, p.h); } catch (_) { rasgos = null; } }
    let nombre = String(e.nombre || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 18);
    if (!nombre) {
      const kind = kindOf(rasgos), used = new Set((await load()).map(c => c.nombre));
      let n = 1; while (used.has(kind + ' ' + n)) n++;
      nombre = kind + ' ' + n;
    }
    const row = { nombre, fecha: Date.now(), w: e.w || t.w, h: e.h || t.h, continua: !!e.continua, rasgos, thumb: t.url, size, blob: e.blob, type: e.blob.type || '', cruda: e.cruda || null, crudaType: e.cruda ? e.cruda.type || '' : '' };
    const db = await open();
    if (db) {
      // (Safari, a veces, no deja guardar un archivo tal cual en el almacén: ahí se guardan sus bytes.
      //  Si lo que falla es el sitio del aparato, es «llena» igual: no se borra nada)
      if (!asBytes) { try { row.id = await put(db, row); } catch (error) { if (isQuota(error)) throw llena(); asBytes = true; } }
      if (asBytes) {
        const flat = { ...row, blob: null, cruda: null, data: await e.blob.arrayBuffer(), crudaData: e.cruda ? await e.cruda.arrayBuffer() : null };
        try { row.id = await put(db, flat); } catch (error) { throw isQuota(error) ? llena() : error; }
      }
    } else { row.id = nextId++; memory.set(row.id, row); }
    (await load()).unshift(card(row));
    changed('add', row.id);
    return row.id;
  }
  // Guarda una fila y espera a que la escritura quede hecha (el sitio del aparato puede acabarse al
  // cerrar la transacción, después de que la petición dijo que sí).
  function put(db, row) {
    return new Promise((ok, no) => {
      let id = null, tx;
      try { tx = db.transaction(STORE, 'readwrite'); } catch (error) { no(error); return; }
      const r = tx.objectStore(STORE).add(row);
      r.onsuccess = () => { id = r.result; };
      tx.oncomplete = () => ok(id);
      tx.onerror = () => no(tx.error || r.error);
      tx.onabort = () => no(tx.error || r.error || new Error('abortada'));
    });
  }
  const isQuota = error => !!error && (error.name === 'QuotaExceededError' || /quota/i.test(String(error.message || '')));
  // El tope: 60 texturas o 220 MB (las pruebas lo bajan con _tope). lleno: la última no cupo.
  const tope = { items: MAX_ITEMS, bytes: MAX_BYTES };
  let lleno = false;
  function llena() {
    const error = new Error('la biblioteca de texturas está llena');
    error.code = 'llena';
    if (!lleno) { lleno = true; changed('llena', null); }
    return error;
  }
  async function drop(id) {
    id = +id;
    const db = await open();
    if (db) await req(store(db, 'readwrite').delete(id)); else memory.delete(id);
    if (index) index = index.filter(c => c.id !== id);
    for (const key of [...bitmaps.keys()]) if (key.startsWith(id + ':')) { const b = bitmaps.get(key); bitmaps.delete(key); Promise.resolve(b).then(x => x && x.close && x.close()).catch(() => {}); }
    reliefs.delete(id);
  }
  async function remove(id) { await drop(id); lleno = false; changed('remove', +id); }
  async function rename(id, text) {
    id = +id;
    const nombre = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 18);
    if (!nombre) return null;
    const db = await open();
    if (db) { const s = store(db, 'readwrite'), row = await req(s.get(id)); if (!row) return null; row.nombre = nombre; await req(s.put(row)); }
    else { const row = memory.get(id); if (!row) return null; row.nombre = nombre; }
    for (const c of await load()) if (c.id === id) c.nombre = nombre;
    changed('rename', id);
    return nombre;
  }
  // La tesela a un lado largo dado, como ImageBitmap (se guarda la promesa: dos pedidos, una lectura).
  const bitmaps = new Map();
  function bitmap(id, lado) {
    id = +id;
    const side = Math.max(8, Math.min(4096, Math.round(lado || 512))), key = id + ':' + side;
    if (bitmaps.has(key)) return bitmaps.get(key);
    const p = get(id).then(async row => {
      if (!row || !row.blob) return null;
      const full = await createImageBitmap(row.blob), k = side / Math.max(full.width, full.height);
      if (Math.abs(k - 1) < 1e-3) return full;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(full.width * k)); c.height = Math.max(1, Math.round(full.height * k));
      const x = c.getContext('2d'); x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {}
      x.drawImage(full, 0, 0, c.width, c.height);
      full.close && full.close();
      return createImageBitmap(c);
    }).catch(() => null);
    bitmaps.set(key, p);
    p.then(b => { if (!b) bitmaps.delete(key); });
    return p;
  }
  // WebP donde el navegador lo escribe (Chrome); si no (Safari), PNG.
  function encode(canvas) {
    return new Promise(ok => canvas.toBlob(b => {
      if (b && b.type === 'image/webp') ok(b);
      else canvas.toBlob(p => ok(p), 'image/png');
    }, 'image/webp', 0.92));
  }
  async function exportar(id) {
    const row = await get(id);
    if (!row || !row.blob) return false;
    const ext = /webp/.test(row.blob.type) ? 'webp' : 'png', name = typeof _flipName === 'function' ? _flipName('textura', ext) : 'flip_textura_' + Date.now() + '.' + ext;
    if (typeof saveBlob === 'function') await saveBlob(row.blob, name);
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(row.blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    return true;
  }

  // ── RASGOS ──────────────────────────────────────────────────────────────────
  const N = 256, BANDS = 10, ANG = 12, R0 = 4, R1 = 128;
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) LIN[i] = Math.pow(i / 255, 2.2);
  function lab(r, g, b) {
    const lr = LIN[r], lg = LIN[g], lb = LIN[b];
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function fft(re, im, n) {                                      // en su sitio, radix 2
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  const EDGES = Array.from({ length: BANDS + 1 }, (_, k) => R0 * Math.pow(R1 / R0, k / BANDS));
  // De una imagen RGBA (w × h) a sus rasgos. opts.sinColor: sin el color (CLON compara una referencia,
  // cuyo color es el de su dibujo y no el de su papel).
  function rasgosDe(px, w, h, opts) {
    // el cuadrado mayor del centro, a N × N (promediando)
    const side = Math.min(w, h), ox = (w - side) / 2, oy = (h - side) / 2;
    const L = new Float32Array(N * N), col = [0, 0, 0];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const x0 = ox + x * side / N, y0 = oy + y * side / N, x1 = ox + (x + 1) * side / N, y1 = oy + (y + 1) * side / N;
      let r = 0, g = 0, b = 0, c = 0;
      for (let yy = Math.floor(y0); yy < Math.max(Math.floor(y0) + 1, Math.ceil(y1)); yy++) for (let xx = Math.floor(x0); xx < Math.max(Math.floor(x0) + 1, Math.ceil(x1)); xx++) {
        const i = (Math.min(h - 1, yy) * w + Math.min(w - 1, xx)) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; c++;
      }
      const v = lab(Math.round(r / c), Math.round(g / c), Math.round(b / c));
      L[y * N + x] = v[0]; col[0] += v[0]; col[1] += v[1]; col[2] += v[2];
    }
    for (let c = 0; c < 3; c++) col[c] /= N * N;
    let mean = 0, sq = 0;
    for (let i = 0; i < N * N; i++) { mean += L[i]; sq += L[i] * L[i]; }
    mean /= N * N;
    const contraste = Math.sqrt(Math.max(0, sq / (N * N) - mean * mean));
    // el detalle: la luz menos su versión emborronada (tres cajas de 13: casi una gaussiana de σ ≈ 6,5)
    const B = Float32Array.from(L), T = new Float32Array(N * N), R = 6;
    for (let k = 0; k < 3; k++) {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, c = 0; for (let d = -R; d <= R; d++) { const xx = x + d; if (xx < 0 || xx >= N) continue; s += B[y * N + xx]; c++; } T[y * N + x] = s / c; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, c = 0; for (let d = -R; d <= R; d++) { const yy = y + d; if (yy < 0 || yy >= N) continue; s += T[yy * N + x]; c++; } B[y * N + x] = s / c; }
    }
    const D = new Float32Array(N * N);
    let dsq = 0, dcube = 0;
    for (let i = 0; i < N * N; i++) { D[i] = L[i] - B[i]; dsq += D[i] * D[i]; dcube += D[i] * D[i] * D[i]; }
    const detalle = Math.sqrt(dsq / (N * N)), sesgo = detalle > 1e-4 ? (dcube / (N * N)) / (detalle * detalle * detalle) : 0;
    // homogeneidad: la energía del detalle en 4 × 4 casillas
    const cells = new Float32Array(16);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) cells[((y * 4 / N) | 0) * 4 + ((x * 4 / N) | 0)] += D[y * N + x] * D[y * N + x];
    let cm = 0, cs = 0;
    for (const v of cells) cm += v; cm /= 16;
    for (const v of cells) cs += (v - cm) * (v - cm);
    const homogeneidad = 1 / (1 + Math.sqrt(cs / 16) / Math.max(1e-9, cm));
    // el espectro del detalle (ventana de Hann): sin lo grande, que en una referencia es su dibujo y en
    // una superficie es la luz que quedó
    const re = new Float32Array(N * N), im = new Float32Array(N * N), rr = new Float32Array(N), ri = new Float32Array(N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const wv = (0.5 - 0.5 * Math.cos(2 * Math.PI * (x + 0.5) / N)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (y + 0.5) / N)); re[y * N + x] = D[y * N + x] * wv; }
    for (let y = 0; y < N; y++) { rr.set(re.subarray(y * N, y * N + N)); ri.fill(0); fft(rr, ri, N); re.set(rr, y * N); im.set(ri, y * N); }
    for (let x = 0; x < N; x++) { for (let y = 0; y < N; y++) { rr[y] = re[y * N + x]; ri[y] = im[y * N + x]; } fft(rr, ri, N); for (let y = 0; y < N; y++) { re[y * N + x] = rr[y]; im[y * N + x] = ri[y]; } }
    const espectro = new Float64Array(BANDS), angular = new Float64Array(ANG);
    let jxx = 0, jyy = 0, jxy = 0, pmax = 0, psum = 0, pcount = 0;
    for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
      const fx = u < N / 2 ? u : u - N, fy = v < N / 2 ? v : v - N, r = Math.hypot(fx, fy);
      if (r < R0 || r >= R1) continue;
      const p = re[v * N + u] * re[v * N + u] + im[v * N + u] * im[v * N + u];
      let b = 0; while (b < BANDS - 1 && r >= EDGES[b + 1]) b++;
      espectro[b] += p;
      if (r >= 4 && r < 112) {
        // (la dirección de la textura es la perpendicular a la de su frecuencia)
        let a = Math.atan2(fy, fx) + Math.PI / 2; a = ((a % Math.PI) + Math.PI) % Math.PI;
        angular[Math.min(ANG - 1, Math.floor(a / Math.PI * ANG))] += p;
        jxx += p * fx * fx / (r * r); jyy += p * fy * fy / (r * r); jxy += p * fx * fy / (r * r);
        if (p > pmax) pmax = p;
        psum += p; pcount++;
      }
    }
    const norm = a => { let s = 0; for (const v of a) s += v; return Array.from(a, v => +(s > 0 ? v / s : 1 / a.length).toFixed(4)); };
    const esp = norm(espectro), ang = norm(angular);
    let cen = 0; esp.forEach((v, k) => { cen += v * (k + 0.5); });
    const fc = R0 * Math.pow(R1 / R0, cen / BANDS);
    const coherencia = Math.sqrt((jxx - jyy) * (jxx - jyy) + 4 * jxy * jxy) / Math.max(1e-12, jxx + jyy);
    let orient = (0.5 * Math.atan2(2 * jxy, jxx - jyy)) * 180 / Math.PI + 90;  // (dirección de las rayas)
    orient = ((orient % 180) + 180) % 180;
    // pares de picos de una trama: la cima del espectro contra su media (en una escala logarítmica)
    const ratio = psum > 0 ? pmax / (psum / pcount) : 1;
    const periodicidad = clamp((Math.log10(Math.max(1, ratio)) - 1.8) / 1.8, 0, 1);
    const out = {
      v: 1, contraste: +contraste.toFixed(4), detalle: +detalle.toFixed(4), sesgo: +clamp(sesgo, -9, 9).toFixed(3), grano: +(1 / fc).toFixed(4), orientacion: Math.round(orient), coherencia: +coherencia.toFixed(3),
      periodicidad: +periodicidad.toFixed(3), homogeneidad: +homogeneidad.toFixed(3), espectro: esp, angular: ang,
    };
    if (!(opts && opts.sinColor)) out.color = col.map(v => +v.toFixed(4));
    return out;
  }
  // La distancia entre dos rasgos (0 iguales; ~1 nada que ver). { d, escala }: escala, cuánto hay que
  // agrandar la segunda para que su grano case con el de la primera.
  function distancia(a, b) {
    if (!a || !b || !Array.isArray(a.espectro) || !Array.isArray(b.espectro)) return { d: Infinity, escala: 1 };
    let dS = Infinity, shift = 0;
    for (let s = -2; s <= 2; s++) {
      const pa = [], pb = [];
      for (let i = 0; i < BANDS; i++) { const j = i + s; if (j < 0 || j >= BANDS) continue; pa.push(a.espectro[i]); pb.push(b.espectro[j]); }
      const A = pa.reduce((x, y) => x + y, 0), Bs = pb.reduce((x, y) => x + y, 0);
      if (A < 0.6 || Bs < 0.6) continue;                           // (casi toda la energía tiene que caer en lo que se compara)
      let d = 0;
      for (let k = 0; k < pa.length; k++) d += Math.abs(pa[k] / A - pb[k] / Bs);
      d = d / 2 + 0.035 * Math.abs(s) + 0.5 * (2 - A - Bs) / 2;
      if (d < dS) { dS = d; shift = s; }
    }
    let dA = Infinity;
    for (let s = 0; s < ANG; s++) { let d = 0; for (let i = 0; i < ANG; i++) d += Math.abs(a.angular[i] - b.angular[(i + s) % ANG]); if (d / 2 < dA) dA = d / 2; }
    const coh = Math.min(a.coherencia || 0, b.coherencia || 0), dCoh = Math.abs((a.coherencia || 0) - (b.coherencia || 0));
    const dP = Math.abs((a.periodicidad || 0) - (b.periodicidad || 0));
    const dCol = a.color && b.color ? Math.min(0.35, Math.hypot(a.color[0] - b.color[0], a.color[1] - b.color[1], a.color[2] - b.color[2])) : 0;
    // (cuánto relieve tiene y hacia qué lado se carga —puntos oscuros sobre claro, o al revés—: con la luz
    //  ya pareja, eso es de la superficie)
    const dDet = a.detalle > 0 && b.detalle > 0 ? Math.min(1.2, Math.abs(Math.log(a.detalle / b.detalle))) : 0;
    const dSk = Math.min(1.5, Math.abs((a.sesgo || 0) - (b.sesgo || 0)));
    // (una referencia de CLON viene sin color: su relieve tampoco es el de la superficie, va impreso con el dibujo)
    const d = dS + 0.7 * coh * dA + 0.45 * dCoh + 0.45 * dP + 1.1 * dCol + (a.color && b.color ? 0.25 * dDet : 0) + 0.15 * dSk;
    return { d: +d.toFixed(4), escala: +Math.pow(R1 / R0, shift / BANDS).toFixed(3) };
  }
  async function parecida(rasgos, umbral) {
    if (!rasgos) return null;
    const limit = umbral == null ? UMBRAL : umbral;
    let best = null;
    for (const c of await load()) {
      if (!c.rasgos) continue;
      const m = distancia(rasgos, c.rasgos);
      if (m.d <= limit && (!best || m.d < best.distancia)) best = { ...c, distancia: m.d, escala: m.escala };
    }
    return best;
  }

  // ── Su relieve encima de una imagen (el grano de un look de CLON) ────────────
  // El relieve: la luz de la tesela sin lo grande, centrada en el gris medio y con una desviación fija
  // (0,18): con «luz suave» al 100 % deja en la imagen un detalle de unos 0,08 de desviación.
  const reliefs = new Map();
  const RELIEF_SIDE = 384, RELIEF_STD = 0.18;
  function reliefOf(id) {
    id = +id;
    const have = reliefs.get(id);
    if (have) return have.canvas || null;
    const slot = { canvas: null };
    reliefs.set(id, slot);
    bitmap(id, RELIEF_SIDE).then(bm => {
      if (!bm || reliefs.get(id) !== slot) return;
      const w = bm.width, h = bm.height, c = document.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0);
      const im = x.getImageData(0, 0, w, h), d = im.data, L = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) L[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
      // (la tesela es continua: el emborronado da la vuelta por los bordes)
      const B = Float32Array.from(L), T = new Float32Array(w * h), R = Math.max(2, Math.round(Math.min(w, h) / 24));
      for (let k = 0; k < 3; k++) {
        for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { let s = 0; for (let dd = -R; dd <= R; dd++) s += B[y * w + (xx + dd + w) % w]; T[y * w + xx] = s / (2 * R + 1); }
        for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { let s = 0; for (let dd = -R; dd <= R; dd++) s += T[((y + dd + h) % h) * w + xx]; B[y * w + xx] = s / (2 * R + 1); }
      }
      let sq = 0;
      for (let i = 0; i < w * h; i++) { L[i] -= B[i]; sq += L[i] * L[i]; }
      const k = RELIEF_STD / Math.max(1e-4, Math.sqrt(sq / (w * h)));
      for (let i = 0; i < w * h; i++) { const v = Math.round(clamp(0.5 + L[i] * k, 0, 1) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
      x.putImageData(im, 0, 0);
      slot.canvas = c;
    });
    return null;
  }
  // t: { id, lado (fracción del ancho que ocupa una tesela), fuerza (0..1) }. false si aún no está.
  function sobre(ctx, t, w, h) {
    if (!t || t.id == null) return false;
    const c = reliefOf(t.id);
    if (!c) return false;
    // (lado: la fracción del ancho que ocupa el cuadrado de la tesela con el que se midió su grano)
    const side = clamp(t.lado || 0.25, 0.03, 3) * w, k = side / Math.min(c.width, c.height);
    ctx.save();
    ctx.globalAlpha = clamp(t.fuerza == null ? 0.6 : t.fuerza, 0, 1);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.imageSmoothingEnabled = true;
    const pat = ctx.createPattern(c, 'repeat');
    ctx.scale(k, k);
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w / k, h / k);
    ctx.restore();
    return true;
  }

  // ── La capa TEXTURA de ESTUDIO (CAPAS) ──────────────────────────────────────
  // params: { id, modo: 'relieve' | 'tinta' | 'fondo', escala: 'chica' | 'media' | 'grande', fuerza (0..100) }
  //   RELIEVE  el relieve de la textura sobre lo de abajo (como si se imprimiera en esa superficie)
  //   TINTA    la textura entera multiplicada sobre lo de abajo (papel de color, tela teñida)
  //   FONDO    la textura sola, repetida: lo de abajo se tapa (las capas de encima la estilizan)
  const ESCALAS = { chica: 0.18, media: 0.34, grande: 0.6 }, MODOS = ['relieve', 'tinta', 'fondo'];
  const tiles = new Map();
  function tileOf(id) {                                            // la tesela a 512 como lienzo (las no continuas, en espejo 2 × 2)
    id = +id;
    const have = tiles.get(id);
    if (have) return have.canvas || null;
    const slot = { canvas: null };
    tiles.set(id, slot);
    bitmap(id, 512).then(bm => {
      if (!bm || tiles.get(id) !== slot) return;
      const info = (index || []).find(c => c.id === id), c = document.createElement('canvas'), x = c.getContext('2d');
      if (!info || info.continua) { c.width = bm.width; c.height = bm.height; x.drawImage(bm, 0, 0); }
      else { const w = bm.width, h = bm.height; c.width = w * 2; c.height = h * 2; for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.setTransform(sx, 0, 0, sy, sx < 0 ? w * 2 : 0, sy < 0 ? h * 2 : 0); x.drawImage(bm, 0, 0); } }
      slot.canvas = c;
    });
    return null;
  }
  function capaDefaults(id) { return { id: id == null ? null : +id, modo: 'relieve', escala: 'media', fuerza: 80 }; }
  function capaClamp(p) {
    const d = capaDefaults(p && p.id), o = Object.assign(d, p || {});
    o.id = o.id == null ? null : +o.id;
    if (!MODOS.includes(o.modo)) o.modo = 'relieve';
    if (!ESCALAS[o.escala]) o.escala = 'media';
    o.fuerza = clamp(Math.round(+o.fuerza || 0), 0, 100);
    return o;
  }
  function renderCapa(src, ctx, params) {
    const W = ctx.canvas.width, H = ctx.canvas.height, p = capaClamp(params);
    ctx.drawImage(src, 0, 0, W, H);
    if (p.id == null) return;
    const short = Math.min(W, H), side = ESCALAS[p.escala] * short, a = p.fuerza / 100;
    const tex = p.modo === 'relieve' ? reliefOf(p.id) : tileOf(p.id);
    if (!tex) return;
    const k = side / Math.min(tex.width, tex.height);
    ctx.save();
    ctx.globalAlpha = p.modo === 'fondo' ? 1 : a;
    ctx.globalCompositeOperation = p.modo === 'relieve' ? 'soft-light' : p.modo === 'tinta' ? 'multiply' : 'source-over';
    ctx.imageSmoothingEnabled = true;
    const pat = ctx.createPattern(tex, 'repeat');
    ctx.scale(k, k); ctx.fillStyle = pat; ctx.fillRect(0, 0, W / k, H / k);
    ctx.restore();
    if (p.modo === 'fondo' && a < 1) { ctx.save(); ctx.globalAlpha = 1 - a; ctx.drawImage(src, 0, 0, W, H); ctx.restore(); }
  }
  const nameOf = id => { const c = (index || []).find(x => x.id === +id); return c ? c.nombre : ''; };
  const esc = text => String(text == null ? '' : text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function etiqueta(step) { const n = step && step.params ? nameOf(step.params.id) : ''; return 'TEXTURA' + (n ? ' · ' + n : ''); }
  function capaPanel(i, step) {
    const p = capaClamp(step.params), list = index || [];
    const pill = (act, val, label, on, extra) => `<button class="edit-fam-pill${on ? ' active' : ''}" type="button" data-tex-capa="${act}" data-val="${esc(val)}"${extra || ''}>${label}</button>`;
    return `<div class="edit-fam-panel tex-capa-panel" data-i="${i}">` +
      `<div class="edit-fam-row tex-capa-fila">${list.slice(0, 24).map(c => pill('id', c.id, c.thumb ? `<i style="background-image:url(${c.thumb})"></i>` : esc(c.nombre.slice(0, 6)), c.id === p.id, ` aria-label="${esc(c.nombre)}"`)).join('')}</div>` +
      `<div class="edit-fam-row">${MODOS.map(m => pill('modo', m, m.toUpperCase(), p.modo === m)).join('')}</div>` +
      `<div class="edit-fam-row">${Object.keys(ESCALAS).map(s => pill('escala', s, s.toUpperCase(), p.escala === s)).join('')}</div>` +
      `<div class="edit-fam-row tex-capa-fuerza"><span>FUERZA</span><input type="range" min="0" max="100" step="1" value="${p.fuerza}" data-tex-capa-fuerza="${i}"><b>${p.fuerza}</b></div>` +
      `</div>`;
  }
  // Lo llama ESTUDIO al pintar cada fila: en la de TEXTURA, su tecla ⚙ y (abierta) su panel.
  function decorate(row, list, step, i) {
    syncAddKey();
    if (!step || step.engine !== 'textura') return;
    const open = typeof _editExpandedPanel !== 'undefined' && _editExpandedPanel && _editExpandedPanel.kind === 'textura' && _editExpandedPanel.i === i;
    const cfg = document.createElement('button');
    cfg.type = 'button'; cfg.className = 'edit-layer-cfg' + (open ? ' active' : ''); cfg.dataset.texToggle = String(i); cfg.title = 'textura'; cfg.textContent = '⚙';
    row.insertBefore(cfg, row.querySelector('.edit-layer-btn') || null);
    if (open) list.insertAdjacentHTML('beforeend', capaPanel(i, step));
  }
  const refresh = () => { if (typeof window._editRefresh === 'function') window._editRefresh(); else if (typeof window._editTrazoRefresh === 'function') window._editTrazoRefresh(); };
  const persist = () => { if (typeof window._editPersist === 'function') window._editPersist(); else if (typeof saveSettings === 'function') saveSettings(); };
  // Pone una capa TEXTURA (con esa textura) en ESTUDIO. true si cupo.
  function aEstudio(id, abrir) {
    if (typeof editSteps === 'undefined' || typeof EDIT_MAX_LAYERS === 'undefined' || editSteps.length >= EDIT_MAX_LAYERS) return false;
    editSteps.push({ engine: 'textura', on: true, params: capaDefaults(id) });
    try { _editExpandedPanel = { i: editSteps.length - 1, kind: 'textura' }; } catch (_) {}
    refresh();
    if (abrir !== false && typeof switchTab === 'function' && typeof activeTab !== 'undefined' && activeTab !== 'edit') switchTab('edit');
    return true;
  }
  function syncAddKey() {
    const add = $('btnEditAddTextura');
    if (!add) return;
    add.hidden = !(index && index.length);
    if (typeof editSteps !== 'undefined' && typeof EDIT_MAX_LAYERS !== 'undefined') add.disabled = editSteps.length >= EDIT_MAX_LAYERS;
  }
  function wireEstudio() {
    const list = $('editLayersList'), row = document.querySelector('#editHUD .edit-add-row');
    if (!list || !row || typeof editSteps === 'undefined') return false;
    if (!$('btnEditAddTextura')) {
      const add = document.createElement('button');
      add.className = 'edit-add-btn'; add.id = 'btnEditAddTextura'; add.type = 'button'; add.textContent = '+ CAPA TEXTURA'; add.hidden = true;
      row.appendChild(add);
      add.addEventListener('click', () => { const first = index && index[0]; aEstudio(first ? first.id : null, false); });
    }
    list.addEventListener('click', event => {
      const toggle = event.target.closest('[data-tex-toggle]');
      if (toggle) {
        const i = +toggle.dataset.texToggle;
        _editExpandedPanel = _editExpandedPanel && _editExpandedPanel.kind === 'textura' && _editExpandedPanel.i === i ? null : { i, kind: 'textura' };
        refresh();
        return;
      }
      const pill = event.target.closest('[data-tex-capa]');
      if (!pill) return;
      const panel = pill.closest('.tex-capa-panel'), i = panel ? +panel.dataset.i : NaN, step = editSteps[i];
      if (!step || step.engine !== 'textura') return;
      step.params = capaClamp(Object.assign({}, step.params, { [pill.dataset.texCapa]: pill.dataset.texCapa === 'id' ? +pill.dataset.val : pill.dataset.val }));
      refresh();
    });
    list.addEventListener('input', event => {
      const el = event.target;
      if (!el.dataset || el.dataset.texCapaFuerza == null) return;
      const step = editSteps[+el.dataset.texCapaFuerza];
      if (!step || step.engine !== 'textura') return;
      step.params = capaClamp(Object.assign({}, step.params, { fuerza: +el.value }));
      const shown = el.parentNode.querySelector('b'); if (shown) shown.textContent = String(step.params.fuerza);
      persist();
    });
    syncAddKey();
    return true;
  }
  function registerCapa() {
    if (typeof FLIP_STEP_ENGINES === 'undefined' || FLIP_STEP_ENGINES.textura) return;
    FLIP_STEP_ENGINES.textura = { label: 'TEXTURA', renderStep(src, ctx, params) { renderCapa(src, ctx, params); } };
  }

  // ── En la cámara ESCÁNER: la tira de las últimas y la galería ───────────────
  // Las teclas van donde CLON pone las suyas (la banda en INTERFAZ, una fila bajo las variantes en
  // OBJETO), y la galería es la misma hoja que la de los looks de CLON.
  let band = null, row = null, sheet = null, chosen = null, sure = 0;
  const mine = () => typeof camFamily !== 'undefined' && camFamily === 'ESCANER';
  function keysHtml(cls) {
    return `<span class="tex-tira" role="list" aria-label="Últimas texturas"></span><button class="hw ${cls} clon-abre-galeria tex-abre" type="button" data-tex="galeria" data-feel="drawerOpen" aria-haspopup="dialog"><span>TEXTURAS</span><em>0</em></button>`;
  }
  function paintKeys() {
    const on = mine(), list = index || [];
    for (const host of [band, row]) {
      if (!host) continue;
      host.hidden = !on;
      // (en la banda de INTERFAZ cabe la última; en la fila de OBJETO, las tres últimas)
      const band0 = host.classList.contains('si-rapidas'), strip = host.querySelector('.tex-tira'), chip = band0 ? 'si-chip' : 'hw-keycap';
      strip.innerHTML = list.slice(0, band0 ? 1 : 3).map(c => `<button class="hw ${chip} tex-mini-tecla" type="button" data-tex="elige" data-id="${c.id}" role="listitem" aria-label="${esc(c.nombre)}"><i style="background-image:url(${c.thumb})"></i></button>`).join('');
      // llena: la ficha lo dice («llena» en vez de «texturas», con su cuenta) y abre la galería, donde se borra
      const key = host.querySelector('[data-tex="galeria"]'), full = estaLlena();
      key.querySelector('span').textContent = full ? 'LLENA' : 'TEXTURAS';
      key.querySelector('em').textContent = String(list.length);
      key.classList.toggle('tiene', list.length > 0);
      key.classList.toggle('is-llena', full);
      key.classList.toggle('is-on', !!sheet && !sheet.hidden);
      key.setAttribute('aria-label', full ? 'Texturas llena: ' + list.length + ' guardadas; borra alguna para guardar otra' : 'Texturas: ' + list.length + ' guardadas');
    }
  }
  const estaLlena = () => lleno || (index ? index.length : 0) >= tope.items;
  function paintSheet() {
    if (!sheet || sheet.hidden) return;
    const list = index || [];
    if (chosen != null && !list.some(c => c.id === chosen)) chosen = list.length ? list[0].id : null;
    if (chosen == null && list.length) chosen = list[0].id;
    sheet.classList.toggle('is-vacia', !list.length);
    sheet.querySelector('.tex-cuenta').textContent = estaLlena() ? list.length + ' · LLENA' : String(list.length);
    sheet.querySelector('.tex-cuenta').classList.toggle('is-casi', estaLlena());
    const grid = sheet.querySelector('.clon-rejilla');
    grid.innerHTML = list.map(c => `<button class="hw clon-carta${c.id === chosen ? ' is-on' : ''}" type="button" data-tex="carta" data-id="${c.id}" role="option" aria-selected="${c.id === chosen}"><i class="clon-mini" style="background-image:url(${c.thumb})"></i><b>${esc(c.nombre)}</b></button>`).join('');
    const cur = list.find(c => c.id === chosen), name = sheet.querySelector('.tex-nombre');
    if (cur && document.activeElement !== name) name.value = cur.nombre;
    const r = cur && cur.rasgos;
    sheet.querySelector('.tex-dice').textContent = cur ? [cur.w + ' × ' + cur.h, cur.continua ? 'continua' : 'tal cual', r ? (r.periodicidad > 0.45 ? 'se repite' : r.coherencia > 0.4 ? 'con veta a ' + r.orientacion + '°' : 'al azar') : ''].filter(Boolean).join(' · ') : '';
    const del = sheet.querySelector('[data-tex="borrar"]');
    del.classList.toggle('is-seguro', !!sure); del.textContent = sure ? '¿BORRAR?' : 'BORRAR';
  }
  function paintAll() { paintKeys(); paintSheet(); syncAddKey(); }
  function gallery(open) {
    if (!sheet) return false;
    const want = open == null ? sheet.hidden : !!open;
    sheet.hidden = !want; sure = 0;
    document.body.classList.toggle('tex-galeria-abierta', want);
    if (want) load().then(paintAll); else paintKeys();
    return want;
  }
  function style() {
    const css = document.createElement('style');
    css.textContent =
      '.tex-tira{display:flex;gap:6px}' +
      '.tex-abre.is-llena em,body[data-piel="interfaz"] .clon-abre-galeria.tex-abre.is-llena em{background:#B5770A;color:#FFF3DF}' +
      '.tex-mini-tecla{padding:0 !important;width:44px;min-width:44px !important;justify-content:center}' +
      '.tex-mini-tecla i{display:block;width:30px;height:30px;border-radius:7px;background-size:cover;background-position:center;box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)}' +
      '.hw-keycap.tex-mini-tecla i{width:26px;height:26px;border-radius:5px}' +
      'body .clon-galeria.tex-galeria .clon-elegido{grid-template-columns:minmax(0,1fr) auto auto auto}' +
      '.tex-nombre{min-width:0;height:36px;padding:0 12px;border:0;border-radius:9px;background:#171A22;color:#C9F5D6;font:700 13px/1 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;outline:0}' +
      'body[data-piel="interfaz"] .tex-nombre{border-radius:999px;background:var(--si-banda-carta);color:var(--si-banda-tinta);font:800 14px/1 var(--si-fuente);letter-spacing:-.01em;padding:0 14px}' +
      'body[data-piel="interfaz"] .tex-nombre:focus{box-shadow:inset 0 0 0 2px var(--si-acento)}' +
      '.tex-galeria .clon-mini{aspect-ratio:1/1;image-rendering:auto}' +
      '.tex-capa-panel .tex-capa-fila{flex-wrap:wrap}' +
      '.tex-capa-panel .tex-capa-fila .edit-fam-pill{padding:2px;min-width:30px}' +
      '.tex-capa-panel .tex-capa-fila i{display:block;width:24px;height:24px;border-radius:4px;background-size:cover}' +
      '.tex-capa-fuerza{align-items:center;gap:8px}.tex-capa-fuerza input{flex:1}.tex-capa-fuerza span,.tex-capa-fuerza b{font:700 10px/1 ui-monospace,monospace;letter-spacing:.08em}';
    document.head.appendChild(css);
  }
  function mount() {
    if (!window.flipShell || band) return;
    style();
    const head = document.querySelector('.si-banda-cabeza'), tray = document.querySelector('#camDeck .deck-groups') || document.querySelector('#camDeck .deck-looks');
    if (head) { band = flipShell.el('div', { class: 'si-rapidas tex-rapidas', role: 'group', 'aria-label': 'Texturas guardadas' }, keysHtml('si-chip')); head.insertBefore(band, head.querySelector('.si-abrir')); }
    if (tray) { row = flipShell.el('div', { class: 'deck-variants reaccion-teclas tex-teclas', role: 'group', 'aria-label': 'Texturas guardadas' }, keysHtml('hw-keycap')); tray.before(row); }
    sheet = flipShell.el('div', { class: 'clon-galeria tex-galeria', id: 'texGaleria', role: 'dialog', 'aria-label': 'Texturas guardadas', hidden: '' }, `
      <header class="clon-cabeza"><i class="clon-asa" aria-hidden="true"></i><small>TEXTURAS</small><b class="tex-cuenta"></b><button class="hw clon-tecla" type="button" data-tex="cerrar" data-feel="key">LISTO</button></header>
      <div class="clon-elegido"><input class="tex-nombre" type="text" maxlength="18" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="Nombre de la textura"><button class="hw clon-tecla" type="button" data-tex="estudio" data-feel="key">ESTUDIO</button><button class="hw clon-tecla" type="button" data-tex="guardar" data-feel="key">GUARDAR</button><button class="hw clon-tecla clon-borra" type="button" data-tex="borrar" data-feel="none">BORRAR</button><p class="tex-dice"></p></div>
      <div class="clon-rejilla" role="listbox" aria-label="Texturas guardadas"></div>
      <div class="clon-vacio"><i class="clon-cara" aria-hidden="true"></i><b>TODAVÍA NO HAY TEXTURAS</b><p>Apunta a una tela, un papel o una pared y dispara.</p></div>`);
    sheet.hidden = true;
    document.body.appendChild(sheet);
    const name = sheet.querySelector('.tex-nombre');
    const commit = () => { if (chosen != null && name.value.trim()) rename(chosen, name.value); };
    name.addEventListener('blur', commit);
    name.addEventListener('input', () => { const at = name.selectionStart, up = name.value.toUpperCase(); if (up !== name.value) { name.value = up; try { name.setSelectionRange(at, at); } catch (_) {} } });
    name.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); name.blur(); } else if (event.key === 'Escape') { const c = (index || []).find(x => x.id === chosen); name.value = c ? c.nombre : ''; name.blur(); } event.stopPropagation(); });
    sheet.addEventListener('click', event => {
      const act = event.target.closest('[data-tex]');
      if (!act) return;
      const what = act.dataset.tex;
      if (what !== 'borrar') sure = 0;
      if (what === 'cerrar') gallery(false);
      else if (what === 'carta') { chosen = +act.dataset.id; paintSheet(); }
      else if (what === 'estudio' && chosen != null) { gallery(false); aEstudio(chosen); }
      else if (what === 'guardar' && chosen != null) exportar(chosen);
      else if (what === 'borrar' && chosen != null) {
        if (!sure) { sure = 1; paintSheet(); setTimeout(() => { if (sure) { sure = 0; paintSheet(); } }, 2600); }
        else { sure = 0; remove(chosen); }
      }
    });
    for (const host of [band, row]) {
      if (!host) continue;
      host.addEventListener('click', event => {
        const key = event.target.closest('[data-tex]');
        if (!key) return;
        if (key.dataset.tex === 'elige') chosen = +key.dataset.id;
        gallery(key.dataset.tex === 'elige' ? true : null);
      });
    }
    addEventListener('pointerdown', event => { if (sheet && !sheet.hidden && !event.target.closest('#texGaleria, .tex-rapidas, .tex-teclas')) gallery(false); }, true);
    addEventListener('keydown', event => { if (event.key === 'Escape' && sheet && !sheet.hidden) gallery(false); });
    for (const id of ['deckLooks', 'deckVariants']) { const node = $(id); if (node) new MutationObserver(() => queueMicrotask(() => { if (!mine() && sheet && !sheet.hidden) gallery(false); paintKeys(); })).observe(node, { subtree: true, attributes: true, attributeFilter: ['class'] }); }
    load().then(paintAll).catch(() => {});
  }
  if (document.readyState === 'complete') mount(); else addEventListener('load', mount);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { registerCapa(); wireEstudio(); load().then(syncAddKey).catch(() => {}); }, { once: true });
  else setTimeout(() => { registerCapa(); wireEstudio(); }, 0);

  return {
    list: async () => (await load()).map(c => ({ ...c })),
    get, bitmap, add, remove, rename, parecida, exportar, encode,
    rasgos: rasgosDe, distancia, sobre, aEstudio, decorate, etiqueta, gallery,
    capa: { defaults: capaDefaults, clamp: capaClamp, render: renderCapa },
    MAX_ITEMS, UMBRAL,
    // { count, bytes, llena, tope }; y (pruebas) _tope(items, bytes) baja el tope
    estado: async () => { const list = await load(); return { count: list.length, bytes: list.reduce((s, c) => s + (c.size || 0), 0), llena: estaLlena(), tope: { ...tope } }; },
    _tope: (items, bytes) => { tope.items = items == null ? MAX_ITEMS : items; tope.bytes = bytes == null ? MAX_BYTES : bytes; lleno = false; paintAll(); return { ...tope }; },
  };
})();
window.flipTexturas = flipTexturas;
