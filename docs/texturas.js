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
  const card = r => ({ id: r.id, nombre: r.nombre, fecha: r.fecha, w: r.w, h: r.h, continua: !!r.continua, tieneCruda: !!(r.cruda || r.crudaData), rasgos: r.rasgos || null, thumb: r.thumb || '', size: r.size || 0, fav: !!r.fav });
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
      const kind = e.continua === false ? 'PÁGINA' : kindOf(rasgos), used = new Set((await load()).map(c => c.nombre));
      let n = 1; while (used.has(kind + ' ' + n)) n++;
      nombre = kind + ' ' + n;
    }
    const row = { nombre, fecha: Date.now(), w: e.w || t.w, h: e.h || t.h, continua: !!e.continua, rasgos, thumb: t.url, size, blob: e.blob, type: e.blob.type || '', cruda: e.cruda || null, crudaType: e.cruda ? e.cruda.type || '' : '', teselaBlob: e.continua ? e.blob : null, teselaType: e.continua ? (e.blob.type || '') : '' };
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
  function clearCache(id) {
    for (const key of [...bitmaps.keys()]) if (key.startsWith(id + ':')) { const b = bitmaps.get(key); bitmaps.delete(key); Promise.resolve(b).then(x => x && x.close && x.close()).catch(() => {}); }
    reliefs.delete(id); tiles.delete(id); pages.delete(id); pageReliefs.delete(id);
  }
  async function drop(id) {
    id = +id;
    const db = await open();
    if (db) await req(store(db, 'readwrite').delete(id)); else memory.delete(id);
    if (index) index = index.filter(c => c.id !== id);
    clearCache(id);
  }
  // Cambia una entrada ya escaneada entre ENTERA (continua: false, usa cruda) y REPETIDA (continua: true,
  // genera la tesela desde cruda si aún no la tenía, sin volver a escanear).
  async function setContinua(id, want) {
    id = +id; want = !!want;
    const db = await open();
    const row = db ? await req(store(db, 'readonly').get(id)) : (memory.get(id) || null);
    if (!row) return null;
    if (!!row.continua === want) return card(row);
    const crudaBlob = blobOf(row.cruda, row.crudaData, row.crudaType);
    const curBlob = blobOf(row.blob, row.data, row.type);
    let tesBlob = blobOf(row.teselaBlob, row.teselaData, row.teselaType);
    if (!want) {
      if (!crudaBlob) return null;
      if (!tesBlob && row.continua && curBlob) tesBlob = curBlob;
      const t = await thumbOf(crudaBlob);
      row.continua = false; row.w = t.w || row.w; row.h = t.h || row.h; row.thumb = t.url || row.thumb;
      if (asBytes || row.data) {
        row.blob = null; row.data = await crudaBlob.arrayBuffer(); row.type = crudaBlob.type || '';
        if (tesBlob) { row.teselaBlob = null; row.teselaData = await tesBlob.arrayBuffer(); row.teselaType = tesBlob.type || ''; }
      } else {
        row.blob = crudaBlob; row.type = crudaBlob.type || '';
        if (tesBlob) { row.teselaBlob = tesBlob; row.teselaType = tesBlob.type || ''; }
      }
    } else {
      if (!tesBlob) {
        const srcBlob = crudaBlob || curBlob;
        if (!srcBlob) return null;
        if (window.flipEscaner && typeof flipEscaner.tesela === 'function') {
          const bmp = await createImageBitmap(srcBlob);
          const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
          const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
          bmp.close && bmp.close();
          const im = x.getImageData(0, 0, c.width, c.height);
          const tile = flipEscaner.tesela(im.data, c.width, c.height);
          const tc = document.createElement('canvas'); tc.width = tile.w; tc.height = tile.h;
          const tx = tc.getContext('2d'); const tim = tx.createImageData(tile.w, tile.h); tim.data.set(tile.data); tx.putImageData(tim, 0, 0);
          tesBlob = await encode(tc);
          c.width = c.height = tc.width = tc.height = 0;
        } else {
          tesBlob = srcBlob;
        }
      }
      const t = await thumbOf(tesBlob);
      row.continua = true; row.w = t.w || row.w; row.h = t.h || row.h; row.thumb = t.url || row.thumb;
      if (asBytes || row.data) {
        row.blob = null; row.data = await tesBlob.arrayBuffer(); row.type = tesBlob.type || '';
        row.teselaBlob = null; row.teselaData = row.data; row.teselaType = row.type;
      } else {
        row.blob = tesBlob; row.type = tesBlob.type || '';
        row.teselaBlob = tesBlob; row.teselaType = row.type;
      }
    }
    row.size = (blobOf(row.blob, row.data, row.type)?.size || 0) + (crudaBlob ? crudaBlob.size : 0);
    if (db) await req(store(db, 'readwrite').put(row)); else memory.set(id, row);
    clearCache(id);
    const updated = card(row), list = await load(), idx = list.findIndex(c => c.id === id);
    if (idx >= 0) list[idx] = updated;
    changed('modo', id);
    return updated;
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
  // La estrella (como un look favorito de CLON: va primero en «recientes» y borrarla pide dos toques).
  async function favorito(id, on) {
    id = +id;
    const db = await open(), want = on == null ? null : !!on;
    let now = false;
    if (db) { const st = store(db, 'readwrite'), r = await req(st.get(id)); if (!r) return null; r.fav = want == null ? !r.fav : want; now = r.fav; await req(st.put(r)); }
    else { const r = memory.get(id); if (!r) return null; r.fav = want == null ? !r.fav : want; now = r.fav; }
    for (const c of await load()) if (c.id === id) c.fav = now;
    changed('fav', id);
    return now;
  }
  // Quitar guardando la fila entera unos segundos (DESHACER la vuelve con su mismo número).
  async function quitar(id) {
    id = +id;
    const db = await open(), row = db ? await req(store(db, 'readonly').get(id)) : memory.get(id) || null;
    if (!row) return null;
    await drop(id); lleno = false; changed('remove', id);
    return row;
  }
  async function volver(row) {
    if (!row || row.id == null) return false;
    const db = await open();
    if (db) await req(store(db, 'readwrite').put(row)); else memory.set(row.id, row);
    const list = await load();
    if (!list.some(c => c.id === row.id)) { list.push(card(row)); list.sort((a, b) => b.id - a.id); }
    changed('add', row.id);
    return true;
  }
  // La tesela o la página cruda a un lado largo dado, como ImageBitmap.
  const bitmaps = new Map();
  function bitmap(id, lado, opts) {
    id = +id;
    const o = opts || {}, mode = o.cruda ? ':c' : o.tesela ? ':t' : '';
    const side = Math.max(8, Math.min(4096, Math.round(lado || 512))), key = id + ':' + side + mode;
    if (bitmaps.has(key)) return bitmaps.get(key);
    const p = get(id).then(async row => {
      const src = o.cruda ? (row && (row.cruda || row.blob)) : (row && row.blob);
      if (!src) return null;
      const full = await createImageBitmap(src), k = Math.min(1, side / Math.max(full.width, full.height));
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
  const reliefs = new Map(), pages = new Map(), pageReliefs = new Map();
  const RELIEF_SIDE = 384, RELIEF_STD = 0.18;
  function buildRelief(bm, wrap) {
    const w = bm.width, h = bm.height, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0);
    const im = x.getImageData(0, 0, w, h), d = im.data, L = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) L[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
    const B = Float32Array.from(L), T = new Float32Array(w * h), R = Math.max(2, Math.round(Math.min(w, h) / 24));
    for (let k = 0; k < 3; k++) {
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { let s = 0; for (let dd = -R; dd <= R; dd++) s += B[y * w + (wrap ? (xx + dd + w) % w : clamp(xx + dd, 0, w - 1))]; T[y * w + xx] = s / (2 * R + 1); }
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { let s = 0; for (let dd = -R; dd <= R; dd++) s += T[(wrap ? (y + dd + h) % h : clamp(y + dd, 0, h - 1)) * w + xx]; B[y * w + xx] = s / (2 * R + 1); }
    }
    let sq = 0;
    for (let i = 0; i < w * h; i++) { L[i] -= B[i]; sq += L[i] * L[i]; }
    const k = RELIEF_STD / Math.max(1e-4, Math.sqrt(sq / (w * h)));
    for (let i = 0; i < w * h; i++) { const v = Math.round(clamp(0.5 + L[i] * k, 0, 1) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0);
    return c;
  }
  function reliefOf(id) {
    id = +id;
    const have = reliefs.get(id);
    if (have) return have.canvas || null;
    const slot = { canvas: null };
    reliefs.set(id, slot);
    bitmap(id, RELIEF_SIDE).then(bm => { if (bm && reliefs.get(id) === slot) slot.canvas = buildRelief(bm, true); });
    return null;
  }
  function pageReliefOf(id) {
    id = +id;
    const have = pageReliefs.get(id);
    if (have) return have.canvas || null;
    const slot = { canvas: null };
    pageReliefs.set(id, slot);
    bitmap(id, 768, { cruda: true }).then(bm => { if (bm && pageReliefs.get(id) === slot) slot.canvas = buildRelief(bm, false); });
    return null;
  }
  function pageOf(id) {
    id = +id;
    const have = pages.get(id);
    if (have) return have.canvas || null;
    const slot = { canvas: null };
    pages.set(id, slot);
    bitmap(id, 1024, { cruda: true }).then(bm => {
      if (!bm || pages.get(id) !== slot) return;
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
      c.getContext('2d').drawImage(bm, 0, 0);
      slot.canvas = c;
    });
    return null;
  }
  function drawFitWhole(ctx, img, W, H, cover) {
    const k = cover ? Math.max(W / img.width, H / img.height) : Math.min(W / img.width, H / img.height);
    const dw = img.width * k, dh = img.height * k;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }
  // t: { id, lado, fuerza, entera? }. Si es entera (página), se ajusta al cuadro sin repetir; si no, se repite.
  function sobre(ctx, t, w, h) {
    if (!t || t.id == null) return false;
    const info = (index || []).find(x => x.id === +t.id);
    const entera = t.entera != null ? !!t.entera : (info ? !info.continua : false);
    const c = entera ? pageReliefOf(t.id) : reliefOf(t.id);
    if (!c) return false;
    ctx.save();
    ctx.globalAlpha = clamp(t.fuerza == null ? 0.6 : t.fuerza, 0, 1);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.imageSmoothingEnabled = true;
    if (entera) {
      drawFitWhole(ctx, c, w, h, true);
    } else {
      const side = clamp(t.lado || 0.25, 0.03, 3) * w, k = side / Math.min(c.width, c.height);
      const pat = ctx.createPattern(c, 'repeat');
      ctx.scale(k, k);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w / k, h / k);
    }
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
  function capaDefaults(id) {
    const info = id == null ? null : (index || []).find(x => x.id === +id);
    return { id: id == null ? null : +id, modo: 'relieve', encuadre: info && !info.continua ? 'entera' : 'repetida', escala: 'media', fuerza: 80 };
  }
  function capaClamp(p) {
    const d = capaDefaults(p && p.id), o = Object.assign(d, p || {});
    o.id = o.id == null ? null : +o.id;
    if (!MODOS.includes(o.modo)) o.modo = 'relieve';
    if (o.encuadre !== 'entera' && o.encuadre !== 'repetida') o.encuadre = d.encuadre;
    if (!ESCALAS[o.escala]) o.escala = 'media';
    o.fuerza = clamp(Math.round(+o.fuerza || 0), 0, 100);
    return o;
  }
  function renderCapa(src, ctx, params) {
    const W = ctx.canvas.width, H = ctx.canvas.height, p = capaClamp(params);
    ctx.drawImage(src, 0, 0, W, H);
    if (p.id == null) return;
    const a = p.fuerza / 100, entera = p.encuadre === 'entera';
    const tex = entera ? (p.modo === 'relieve' ? pageReliefOf(p.id) : pageOf(p.id)) : (p.modo === 'relieve' ? reliefOf(p.id) : tileOf(p.id));
    if (!tex) return;
    ctx.save();
    ctx.globalAlpha = p.modo === 'fondo' ? 1 : a;
    ctx.globalCompositeOperation = p.modo === 'relieve' ? 'soft-light' : p.modo === 'tinta' ? 'multiply' : 'source-over';
    ctx.imageSmoothingEnabled = true;
    if (entera) {
      if (p.modo === 'fondo') { ctx.fillStyle = '#191c18'; ctx.fillRect(0, 0, W, H); }
      drawFitWhole(ctx, tex, W, H, p.modo !== 'fondo');
    } else {
      const short = Math.min(W, H), side = ESCALAS[p.escala] * short, k = side / Math.min(tex.width, tex.height);
      const pat = ctx.createPattern(tex, 'repeat');
      ctx.scale(k, k); ctx.fillStyle = pat; ctx.fillRect(0, 0, W / k, H / k);
    }
    ctx.restore();
    if (p.modo === 'fondo' && a < 1) { ctx.save(); ctx.globalAlpha = 1 - a; ctx.drawImage(src, 0, 0, W, H); ctx.restore(); }
  }
  const nameOf = id => { const c = (index || []).find(x => x.id === +id); return c ? c.nombre : ''; };
  const esc = text => String(text == null ? '' : text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function etiqueta(step) { const n = step && step.params ? nameOf(step.params.id) : ''; return 'TEXTURA' + (n ? ' · ' + n : ''); }
  function capaPanel(i, step) {
    const p = capaClamp(step.params), list = index || [], ent = p.encuadre === 'entera';
    const pill = (act, val, label, on, extra) => `<button class="edit-fam-pill${on ? ' active' : ''}" type="button" data-tex-capa="${act}" data-val="${esc(val)}"${extra || ''}>${label}</button>`;
    return `<div class="edit-fam-panel tex-capa-panel" data-i="${i}">` +
      `<div class="edit-fam-row tex-capa-fila">${list.slice(0, 24).map(c => pill('id', c.id, c.thumb ? `<i style="background-image:url(${c.thumb})"></i>` : esc(c.nombre.slice(0, 6)), c.id === p.id, ` aria-label="${esc(c.nombre)}"`)).join('')}</div>` +
      `<div class="edit-fam-row"><div class="tex-modo-seg" role="group" aria-label="Encuadre"><button type="button" class="${ent ? 'is-on' : ''}" data-tex-capa="encuadre" data-val="entera" aria-pressed="${ent}">ENTERA</button><button type="button" class="${!ent ? 'is-on' : ''}" data-tex-capa="encuadre" data-val="repetida" aria-pressed="${!ent}">REPETIDA</button></div></div>` +
      `<div class="edit-fam-row">${MODOS.map(m => pill('modo', m, m.toUpperCase(), p.modo === m)).join('')}</div>` +
      (ent ? '' : `<div class="edit-fam-row">${Object.keys(ESCALAS).map(s => pill('escala', s, s.toUpperCase(), p.escala === s)).join('')}</div>`) +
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
  // v137: la tesela repetible como lienzo a un lado largo dado (las no continuas, en espejo 2 × 2), sin teñir.
  async function tesela(id, lado, opts) {
    id = +id;
    const o = opts || {}, side = Math.max(16, Math.min(4096, Math.round(lado || 1024)));
    await load();
    const info = (index || []).find(c => c.id === id);
    if (!info) return null;
    if (o.entera || (!o.repetida && !info.continua)) {
      const bm = await bitmap(id, side, { cruda: true });
      if (!bm) return null;
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
      c.getContext('2d').drawImage(bm, 0, 0);
      return c;
    }
    const mirror = !info.continua, bm = await bitmap(id, mirror ? Math.round(side / 2) : side);
    if (!bm) return null;
    const c = document.createElement('canvas'), w = bm.width, h = bm.height;
    c.width = mirror ? w * 2 : w; c.height = mirror ? h * 2 : h;
    const x = c.getContext('2d');
    if (!mirror) x.drawImage(bm, 0, 0);
    else for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.setTransform(sx, 0, 0, sy, sx < 0 ? w * 2 : 0, sy < 0 ? h * 2 : 0); x.drawImage(bm, 0, 0); }
    return c;
  }
  // (estudio-uno) EDITAR: el escaneo a ESTUDIO (su página), en un toque. Una PÁGINA (ENTERA) va como la foto de un
  // proyecto nuevo (se guarda tal cual en las fotos de ESTUDIO); una textura REPETIDA, como su fondo. El encargo viaja
  // por el contrato (flipShell.abreEstudio). Sin dónde guardar la página, va como textura.
  async function editar(id, opts) {
    const o = opts || {}, c = (await load()).find(x => x.id === +id);
    if (!c) return false;
    if (!c.continua) {
      const row = await get(c.id), blob = row && (row.cruda || row.blob);
      if (blob) {
        let fotoId = null;
        try {
          if (typeof flipProyectos === 'undefined' && typeof _flipEnsure === 'function') await _flipEnsure(['estudio2/proyectos.js']);
          if (typeof flipProyectos !== 'undefined' && await flipProyectos.inicia() === 'idb') fotoId = await flipProyectos.guardaFoto(blob);
        } catch (_) { fotoId = null; }
        if (fotoId) return aLaPagina({ que: 'foto', fotoId, nombre: c.nombre || '' }, o);
      }
    }
    return aLaPagina({ que: 'textura', id: c.id }, o);
  }
  function aLaPagina(entra, o) {
    if (sheet && !sheet.hidden) gallery(false);
    if (o.abrir !== false && window.flipShell && flipShell.abreEstudio) flipShell.abreEstudio(entra);
    return true;
  }
  // EDITAR de CAPAS (ticket 48; estudio-uno: ya no la llama ninguna tecla, queda para el motor de CAPAS mientras viva):
  // una PÁGINA (ENTERA) entra como LA FOTO que se edita (ESTUDIO la toma con «flip-escaneo-editar»); una textura
  // REPETIDA llena el fondo, como siempre (comoFondo).
  async function editarEnCapas(id, opts) {
    const o = opts || {}, c = (await load()).find(x => x.id === +id);
    if (!c) return false;
    if (c.continua) return comoFondo(c.id, o);
    const row = await get(c.id), blob = row && (row.cruda || row.blob);
    if (!blob) return comoFondo(c.id, o);
    try { if (typeof _flipEnsure === 'function') await _flipEnsure(_flipModuleAssets.edit); } catch (_) {}
    const detail = { id: c.id, nombre: c.nombre, blob, w: c.w, h: c.h, origen: o.origen || 'api', listo: null };
    let taken = false;
    try { const ev = new CustomEvent('flip-escaneo-editar', { detail, cancelable: true }); window.dispatchEvent(ev); taken = ev.defaultPrevented; } catch (_) {}
    if (!taken) return comoFondo(c.id, o);
    let ok = false;
    try { ok = !!(await detail.listo); } catch (_) { ok = false; }
    if (!ok) return comoFondo(c.id, o);
    if (sheet && !sheet.hidden) gallery(false);
    if (o.abrir !== false && typeof switchTab === 'function' && typeof activeTab !== 'undefined' && activeTab !== 'edit') switchTab('edit');
    return true;
  }
  async function comoFondo(id, opts) {
    const o = opts || {}, c = (await load()).find(x => x.id === +id);
    if (!c) return false;
    const entera = !c.continua, tile = await tesela(c.id, entera ? 1280 : 1024, { entera });
    if (!tile) return false;
    const detail = { id: c.id, nombre: c.nombre, continua: c.continua, entera, tesela: tile, lado: tile.width, escala: ESCALAS.media, w: c.w, h: c.h, thumb: c.thumb, origen: o.origen || 'api' };
    // (ESTUDIO llega a demanda: antes de avisarle, que esté cargado para tomar el fondo)
    try { if (typeof _flipEnsure === 'function') await _flipEnsure(_flipModuleAssets.edit); } catch (_) {}
    let taken = false;
    try { const ev = new CustomEvent('flip-textura-fondo', { detail, cancelable: true }); window.dispatchEvent(ev); taken = ev.defaultPrevented; } catch (_) {}
    if (!taken && typeof editSteps !== 'undefined') {
      const p = Object.assign(capaDefaults(c.id), { modo: 'fondo', fuerza: 100 }), first = editSteps[0];
      if (first && first.engine === 'textura' && first.params && first.params.modo === 'fondo') first.params = capaClamp(Object.assign({}, first.params, { id: c.id }));
      else if (typeof EDIT_MAX_LAYERS === 'undefined' || editSteps.length < EDIT_MAX_LAYERS) editSteps.unshift({ engine: 'textura', on: true, params: p });
      refresh(); persist();
    }
    if (sheet && !sheet.hidden) gallery(false);
    if (o.abrir !== false && typeof switchTab === 'function' && typeof activeTab !== 'undefined' && activeTab !== 'edit') switchTab('edit');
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
      const patch = pill.dataset.texCapa === 'id'
        ? (() => { const nid = +pill.dataset.val, info = (index || []).find(x => x.id === nid); return { id: nid, encuadre: info && !info.continua ? 'entera' : 'repetida' }; })()
        : { [pill.dataset.texCapa]: pill.dataset.val };
      step.params = capaClamp(Object.assign({}, step.params, patch));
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

  // ── En la cámara ESCÁNER: la tira, la tecla TEXTURAS y la galería ───────────
  // La MISMA mecánica y las mismas piezas que los looks de CLON (sus clases y su hoja): en la banda, la
  // textura elegida (la última que se escaneó, si no se eligió otra) y la tecla TEXTURAS con su cuenta;
  // en la fila de OBJETO, ABRIR (escanea una foto), las tres más nuevas y TEXTURAS. La galería es la hoja
  // de CLON: arriba la elegida —estrella, nombre, BORRAR lejos de la estrella— y lo que se hace con ella:
  // ESTUDIO, CLON, EXPORTAR. Tocar una carta la elige y la enseña grande y repetida en el visor, sin
  // cerrar la hoja. BORRAR pide un segundo toque y deja seis segundos para DESHACER: nada se borra solo.
  // Se cierra con LISTO, tocando fuera, con Esc o bajando la cabecera. Al llegar una textura (escaneada
  // o abierta), queda elegida, la tecla TEXTURAS da su sello y la píldora dice su nombre (RENOMBRAR).
  const ELEGIDA = 'flip.texturas.elegida', ORDEN = 'flip.texturas.orden';
  const ORDERS = ['a-z', 'recientes', 'tipo'], ORDER_LABEL = { 'a-z': 'A – Z' }, KIND_ORDER = ['TRAMA', 'VETA', 'GRANO', 'PIEDRA', 'LISA', 'TEXTURA'];
  let band = null, row = null, sheet = null, pill = null, chosen = null, sure = 0, sureTimer = 0, order = 'a-z', shown = null, undo = null, undoTimer = 0, pillTimer = 0, file = null;
  try { const c = +localStorage.getItem(ELEGIDA); if (c) chosen = c; const o = localStorage.getItem(ORDEN); if (ORDERS.includes(o)) order = o; } catch (_) {}
  const mine = () => typeof camFamily !== 'undefined' && camFamily === 'ESCANER';
  const tap = (kind, x) => { if (window.flipFeel && flipFeel.tap) flipFeel.tap(kind, 'down', x); };
  const say = (text, ms) => { if (window.flipShell && flipShell.hint) flipShell.hint(text, ms || 2600); };
  const mascot = (cls, ms) => { const b = $('deckShutter'); if (!b) return; b.classList.add(cls); setTimeout(() => b.classList.remove(cls), ms); };
  // el sello de cada clase de textura en su carta (como el de cada clase de look)
  const SEALS = {
    TRAMA: '<circle cx="2.5" cy="2.5" r="1.4"/><circle cx="7.5" cy="2.5" r="1.4"/><circle cx="2.5" cy="7.5" r="1.4"/><circle cx="7.5" cy="7.5" r="1.4"/><circle cx="5" cy="5" r="1.4"/>',
    VETA: '<path d="M0 2.5C3 1 7 4 10 2.5M0 5.5C3 4 7 7 10 5.5M0 8.5C3 7 7 10 10 8.5" fill="none" stroke="currentColor" stroke-width="1.3"/>',
    GRANO: '<circle cx="2" cy="3" r="1"/><circle cx="6.5" cy="1.8" r=".8"/><circle cx="8" cy="6" r="1.1"/><circle cx="3.6" cy="7.6" r=".9"/><circle cx="5.2" cy="4.6" r=".7"/>',
    PIEDRA: '<path d="M1 3.5 3.5 1 6 2 5 5 2 5.5zM6.5 6 9 5 9.5 8.5 6 9.4z"/>',
    LISA: '<rect x="1.5" y="1.5" width="7" height="7" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/>',
    TEXTURA: '<rect x="1.5" y="1.5" width="7" height="7" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  };
  // su franja de color: el color medio de la textura, de su sombra a su luz
  function rgbOf(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    return 'rgb(' + lin.map(v => Math.round(255 * Math.pow(clamp(v, 0, 1), 1 / 2.2))).join(',') + ')';
  }
  const firma = c => { const col = c.rasgos && c.rasgos.color; if (!col) return 'linear-gradient(90deg,#3a3a3a,#8a8a8a)'; return 'linear-gradient(90deg,' + [0.55, 0.78, 1, 1.18].map(k => rgbOf(clamp(col[0] * k, 0, 1), col[1], col[2])).join(',') + ')'; };
  const describe = c => c.w + ' × ' + c.h;
  const current = () => (index || []).find(c => c.id === chosen) || null;
  // (la elegida ya no está, o no hay ninguna elegida: la más nueva)
  function fixChosen() { const l = index || []; if (!l.some(c => c.id === chosen)) chosen = l.length ? l[0].id : null; }
  function choose(id) {
    chosen = id == null ? null : +id;
    try { if (chosen) localStorage.setItem(ELEGIDA, String(chosen)); else localStorage.removeItem(ELEGIDA); } catch (_) {}
    paintAll();
  }
  function sorted() {
    const recent = (a, b) => (!!b.fav) - (!!a.fav) || b.id - a.id, list = (index || []).slice();
    if (order === 'a-z') list.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true, sensitivity: 'base' }) || a.id - b.id);
    else if (order === 'tipo') list.sort((a, b) => KIND_ORDER.indexOf(kindOf(a.rasgos)) - KIND_ORDER.indexOf(kindOf(b.rasgos)) || recent(a, b));
    else list.sort(recent);
    return list.map(c => c.id);
  }
  // el orden a la vista se fija al abrir (marcar una estrella no mueve la carta bajo el dedo); una nueva entra en su sitio
  function arrange(fresh) {
    const ids = (index || []).map(c => c.id), now = sorted();
    if (fresh || !shown) shown = now;
    shown = shown.filter(id => ids.includes(id));
    now.forEach((id, k) => { if (shown.includes(id)) return; if (order !== 'a-z') shown.unshift(id); else shown.splice(k ? shown.indexOf(now[k - 1]) + 1 : 0, 0, id); });
  }
  // v137: la tira (la elegida), EDITAR (ticket 48: un toque, la elegida al editor) y TEXTURAS. ABRIR vive en la galería.
  const LAPIZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function keysHtml(cls) {
    return `<span class="tex-tira" role="list" aria-label="Texturas"></span><button class="hw ${cls} tex-editar" type="button" data-tex="editar" data-feel="key" hidden>${LAPIZ}<span>EDITAR</span></button>` +
      `<button class="hw ${cls} clon-abre-galeria tex-abre" type="button" data-tex="galeria" data-feel="drawerOpen" aria-haspopup="dialog"><span>TEXTURAS</span><em>0</em></button>`;
  }
  // (v137: solo se escribe lo que cambió —una escritura igual también avisa a quien observa la banda y la hace recolocar—)
  const pon = (el, prop, v) => { if (el[prop] !== v) el[prop] = v; };
  const attr = (el, k, v) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
  function paintKeys() {
    const on = mine(), list = index || [];
    fixChosen();
    for (const host of [band, row]) {
      if (!host) continue;
      pon(host, 'hidden', !on);
      // (v137: en la banda de INTERFAZ y en la fila de OBJETO, la elegida; luego FONDO y TEXTURAS)
      const band0 = host.classList.contains('si-rapidas'), strip = host.querySelector('.tex-tira'), chip = band0 ? 'si-chip' : 'hw-keycap', cur = current();
      const show = cur ? [cur] : [];
      const html = show.map(c => `<button class="hw ${chip} tex-mini-tecla${cur && c.id === cur.id ? ' is-on' : ''}" type="button" data-tex="elige" data-id="${c.id}" role="listitem" aria-label="${esc(c.nombre)}${cur && c.id === cur.id ? ', elegida' : ''}"><i style="background-image:url(${c.thumb})"></i></button>`).join('');
      if (strip._html !== html) { strip._html = html; strip.innerHTML = html; }   // (sin rehacer lo que no cambió)
      const editarKey = host.querySelector('[data-tex="editar"]');
      if (editarKey) { pon(editarKey, 'hidden', !cur); if (cur) attr(editarKey, 'aria-label', 'Editar «' + cur.nombre + '» en ESTUDIO'); }
      const key = host.querySelector('[data-tex="galeria"]'), full = estaLlena();
      pon(key.querySelector('span'), 'textContent', full ? 'LLENA' : 'TEXTURAS');
      pon(key.querySelector('em'), 'textContent', String(list.length));
      key.classList.toggle('tiene', list.length > 0);
      key.classList.toggle('is-llena', full);
      key.classList.toggle('is-on', !!sheet && !sheet.hidden);
      attr(key, 'aria-label', full ? 'Texturas llena: ' + list.length + ' guardadas; borra alguna para guardar otra' : 'Texturas: ' + list.length + ' guardadas');
    }
  }
  const estaLlena = () => lleno || (index ? index.length : 0) >= tope.items;
  function paintSheet() {
    if (!sheet || sheet.hidden) return;
    arrange(false); fixChosen();
    const list = index || [], cur = current(), n = list.length;
    sheet.classList.toggle('is-vacia', !n);
    const count = sheet.querySelector('.tex-cuenta');
    count.textContent = n + ' / ' + tope.items + (estaLlena() ? ' · LLENA' : '');
    count.classList.toggle('is-casi', n >= tope.items - 2);
    const chip = sheet.querySelector('[data-tex="orden"]');
    chip.hidden = n < 6; chip.textContent = ORDER_LABEL[order] || order.toUpperCase(); chip.setAttribute('aria-label', 'Orden: ' + (order === 'a-z' ? 'por nombre' : order) + '. Toca para cambiarlo');
    sheet.querySelector('.clon-rejilla').innerHTML = shown.map(id => {
      const c = list.find(x => x.id === id), on = !!cur && cur.id === id, kind = kindOf(c.rasgos), ent = !c.continua;
      const badge = ent ? '<span class="tex-sello-pagina">PÁGINA</span>' : `<svg class="clon-tipo" viewBox="0 0 10 10" aria-hidden="true" data-tipo="${kind.toLowerCase()}">${SEALS[kind] || SEALS.TEXTURA}</svg>`;
      return `<button class="hw clon-carta${ent ? ' tex-carta-entera' : ''}${on ? ' is-on' : ''}${c.fav ? ' is-fav' : ''}" type="button" data-tex="carta" data-id="${c.id}" role="option" aria-selected="${on}" data-feel="slide" aria-label="${esc(c.nombre)}${c.fav ? ', favorita' : ''}"><i class="clon-mini tex-mini" style="background-image:url(${c.thumb})">${badge}${c.fav ? '<em class="clon-estrellita" aria-hidden="true">★</em>' : ''}</i><span class="clon-firma" style="background:${firma(c)}"></span><b>${esc(c.nombre)}</b></button>`;
    }).join('');
    const bar = sheet.querySelector('.clon-elegido'), name = sheet.querySelector('.tex-nombre');
    bar.hidden = !cur;
    if (cur && document.activeElement !== name) name.value = cur.nombre;
    const star = sheet.querySelector('[data-tex="fav"]');
    star.setAttribute('aria-pressed', String(!!(cur && cur.fav))); star.classList.toggle('is-on', !!(cur && cur.fav));
    const del = sheet.querySelector('[data-tex="borrar"]');
    del.classList.toggle('is-seguro', !!sure); del.textContent = sure ? '¿BORRAR?' : 'BORRAR';
    const clonKey = sheet.querySelector('[data-tex="clon"]'), looks = window.flipClon && flipClon.looks ? flipClon.looks().length : 0;
    clonKey.disabled = !looks; clonKey.title = looks ? 'Usarla como el grano del look de CLON' : 'Primero copia un look en CLON';
    const seg = sheet.querySelector('.tex-modo-seg');
    if (seg && cur) {
      const ent = !cur.continua;
      const bE = seg.querySelector('[data-val="entera"]'), bR = seg.querySelector('[data-val="repetida"]');
      if (bE) { bE.classList.toggle('is-on', ent); bE.setAttribute('aria-pressed', String(ent)); bE.disabled = !ent && !cur.tieneCruda; }
      if (bR) { bR.classList.toggle('is-on', !ent); bR.setAttribute('aria-pressed', String(!ent)); }
    }
    sheet.querySelector('.tex-dice').textContent = cur ? describe(cur) : '';
    const un = sheet.querySelector('.clon-deshacer');
    un.hidden = !undo;
    if (undo) un.querySelector('span').textContent = 'BORRADA · ' + undo.nombre;
  }
  function paintAll() { paintKeys(); paintSheet(); syncAddKey(); }
  function gallery(open, focusName) {
    if (!sheet) return false;
    const want = open == null ? sheet.hidden : !!open;
    if (want === !sheet.hidden) { if (want && focusName) sheet.querySelector('.tex-nombre').focus(); return want; }
    sheet.hidden = !want; sure = 0; sheet.style.transform = '';
    document.body.classList.toggle('tex-galeria-abierta', want);
    const b = $('deckShutter'); if (b) b.classList.toggle('hojea', want);
    if (want) {
      pillHide(); ajustaHoja();
      load().then(() => { arrange(true); paintAll(); const on = sheet.querySelector('.clon-carta.is-on'); if (on) on.scrollIntoView({ block: 'nearest' }); if (focusName) setTimeout(() => sheet.querySelector('.tex-nombre').focus(), 60); });
    } else {
      sheet.classList.remove('escribiendo');
      if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur();
      if (undo) pillShow('deshacer', 'BORRADA · ' + undo.nombre, ['deshacer', 'DESHACER', 'none'], Math.max(800, undo.hasta - performance.now()));
      paintKeys();
    }
    return want;
  }
  // (v137) En computadora la hoja va a la derecha del visor: si el visor deja menos de 330 px, la hoja cabe en lo que deja (sin taparlo).
  // (el visor grande de la computadora se encoge al abrirse la hoja: cuando cambia de tamaño se mide otra vez)
  let miraVisor = null;
  function ajustaHoja() {
    if (!sheet) return;
    if (!miraVisor && typeof ResizeObserver === 'function' && $('display')) { miraVisor = new ResizeObserver(() => { if (!sheet.hidden) ajustaHoja(); }); miraVisor.observe($('display')); }
    let w = '';
    try {
      const v = $('display');
      if (!sheet.hidden && v && matchMedia('(min-width:900px) and (min-height:560px)').matches) { const libre = Math.floor(innerWidth - v.getBoundingClientRect().right - 24); if (libre >= 240 && libre < 330) w = libre + 'px'; }
    } catch (_) {}
    if (sheet.style.width !== w) sheet.style.width = w;
  }
  // BORRAR: un segundo toque la quita; DESHACER la devuelve durante seis segundos (con la hoja abierta o cerrada).
  async function borrar(x) {
    const cur = current();
    if (!cur) return;
    if (!sure) { sure = cur.id; tap('stop', x); clearTimeout(sureTimer); sureTimer = setTimeout(() => { sure = 0; paintSheet(); }, 3000); paintSheet(); return; }
    sure = 0; clearTimeout(sureTimer);
    const back = await quitar(cur.id);
    if (!back) return;
    clearTimeout(undoTimer);
    undo = { row: back, nombre: back.nombre, hasta: performance.now() + 6000 };
    undoTimer = setTimeout(() => { undo = null; pillHide('deshacer'); paintSheet(); }, 6000);
    tap('lookTrash', x); mascot('sobresalto', 260);
    const line = sheet && sheet.querySelector('.clon-tiempo'); if (line) { line.style.animation = 'none'; void line.offsetWidth; line.style.animation = 'clonTiempo 6000ms linear forwards'; }
    paintAll();
  }
  async function deshacer(x) {
    if (!undo) return;
    const u = undo; undo = null; clearTimeout(undoTimer); pillHide('deshacer');
    if (await volver(u.row)) { chosen = u.row.id; tap('lookUndo', x); mascot('guino', 230); say('Volvió «' + u.nombre + '»', 2200); }
    paintAll();
    const card = sheet && sheet.querySelector('.clon-carta.is-on'); if (card) { card.classList.add('vuelve'); setTimeout(() => card.classList.remove('vuelve'), 320); }
  }
  // La píldora sobre el visor (la de CLON): lo que acaba de pasar y, si acaso, una tecla.
  function pillShow(kind, text, key, ms, thumb) {
    if (!pill) return;
    clearTimeout(pillTimer);
    pill.dataset.kind = kind;
    pill.innerHTML = (thumb ? `<i style="background-image:url(${thumb})"></i>` : '<i class="clon-cara"></i>') + `<span>${esc(text)}</span>` + (key ? `<button class="hw" type="button" data-pildora="${key[0]}" data-feel="${key[2] || 'key'}">${key[1]}</button>` : '');
    const view = $('display'), r = view ? view.getBoundingClientRect() : { left: 0, right: innerWidth, bottom: innerHeight * 0.6 };
    pill.style.left = Math.round(r.left + 10) + 'px'; pill.style.right = Math.round(innerWidth - r.right + 10) + 'px'; pill.style.top = Math.round(Math.max(60, r.bottom - 52)) + 'px';
    pill.hidden = false;
    pillTimer = setTimeout(() => pillHide(), ms || 5200);
  }
  function pillHide(kind) { if (pill && !pill.hidden && (!kind || pill.dataset.kind === kind)) { pill.hidden = true; clearTimeout(pillTimer); } }
  // Llegó una textura (escaneada o abierta): queda elegida, la tecla da su sello, la píldora dice su nombre.
  function llega(id) {
    chosen = +id;
    try { localStorage.setItem(ELEGIDA, String(chosen)); } catch (_) {}
    return load().then(() => {
      paintAll();
      const c = current();
      tap('lookSeat');
      for (const host of [band, row]) { const k = host && host.querySelector('[data-tex="galeria"]'); if (k) { k.classList.remove('clon-sello'); void k.offsetWidth; k.classList.add('clon-sello'); } const m = host && host.querySelector('.tex-mini-tecla.is-on'); if (m) { m.classList.remove('tex-llega'); void m.offsetWidth; m.classList.add('tex-llega'); } }
      // (v137: sin píldora encima del visor: la textura ya voló a la tira y quedó elegida; su nombre, en la galería)
      return c;
    });
  }
  // ABRIR: escanea una foto del aparato (como ABRIR en CLON aprende de una).
  function abrirFoto() {
    if (!file) { file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true; document.body.appendChild(file); file.addEventListener('change', () => { const f = file.files && file.files[0]; file.value = ''; if (f) escanearArchivo(f); }); }
    file.click();
  }
  async function escanearArchivo(f) {
    const esc2 = window.flipEscaner;
    if (!esc2 || typeof esc2.escanear !== 'function') return null;
    try {
      const bmp = await createImageBitmap(f), k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
      const r = esc2.escanear(c, { arriba: null });
      if (!r) return null;
      const id = await add({ blob: await encode(r.tesela), cruda: await encode(r.rect), continua: true, rasgos: r.rasgos });
      await llega(id);
      return id;
    } catch (error) { if (error && error.code === 'llena') gallery(true); else say('No pude leer esa imagen', 2600); return null; }
  }
  // La que se ve grande en el visor mientras la galería está abierta: entera o repetida según su modo.
  function mirando() { if (!sheet || sheet.hidden) return null; const c = current(); if (!c) return null; const canvas = c.continua ? tileOf(c.id) : pageOf(c.id); return canvas ? { canvas, entera: !c.continua } : null; }
  function style() {
    const css = document.createElement('style');
    css.textContent =
      '.tex-tira{display:flex;gap:6px}' +
      // (v137) FONDO: solo con una textura elegida (el display de las teclas pisaría [hidden])
      '.tex-editar[hidden],.tex-abrir[hidden]{display:none !important}' +
      // (ticket 48) EDITAR: el lápiz y la palabra
      '.tex-editar{gap:6px}.tex-editar svg{display:block;width:16px;height:16px;flex:0 0 auto}.tex-usar .tex-editar svg{width:18px;height:18px}' +
      '.tex-usar .clon-tecla.tex-editar{display:inline-flex;align-items:center;justify-content:center}' +
      // (en la fila de OBJETO, TEXTURAS con su cuenta necesita más que FONDO y LUZ: si no, se corta)
      '.tex-teclas .tex-abre{flex:1.55 1 0}' +
      '.tex-abre.is-llena em,body[data-piel="interfaz"] .clon-abre-galeria.tex-abre.is-llena em{background:#B5770A;color:#FFF3DF}' +
      '.tex-mini-tecla{padding:0 !important;width:44px;min-width:44px !important;justify-content:center}' +
      '.tex-mini-tecla i{display:block;width:30px;height:30px;border-radius:7px;background-size:cover;background-position:center;box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)}' +
      '.tex-mini-tecla.is-on i{box-shadow:0 0 0 2px #008048,inset 0 0 0 1px rgba(0,0,0,.25)}body[data-piel="interfaz"] .tex-mini-tecla.is-on i{box-shadow:0 0 0 2px var(--si-acento),inset 0 0 0 1px rgba(0,0,0,.25)}' +
      '.tex-mini-tecla.tex-llega{animation:clonSello .26s cubic-bezier(.3,1.3,.5,1)}' +
      '.hw-keycap.tex-mini-tecla i{width:26px;height:26px;border-radius:5px}' +
      // la tecla TEXTURAS en la banda: la misma rejilla de cuatro que la de LOOKS
      'body[data-piel="interfaz"] .tex-rapidas .clon-abre-galeria{min-width:52px;justify-content:center}' +
      'body[data-piel="interfaz"] .tex-rapidas .clon-abre-galeria span{display:block;flex:0 0 11px;width:11px;height:11px;overflow:hidden;color:transparent;font-size:0;border-radius:1px;background:linear-gradient(var(--si-banda-tinta),var(--si-banda-tinta)) 0 0/5px 5px no-repeat,linear-gradient(var(--si-banda-tinta),var(--si-banda-tinta)) 100% 0/5px 5px no-repeat,linear-gradient(var(--si-banda-tinta),var(--si-banda-tinta)) 0 100%/5px 5px no-repeat,linear-gradient(var(--si-banda-tinta),var(--si-banda-tinta)) 100% 100%/5px 5px no-repeat}' +
      'body[data-piel="interfaz"] .tex-rapidas .clon-abre-galeria.is-llena span{width:auto;flex:0 0 auto;color:inherit;font-size:inherit;background:none}' +
      // la elegida: estrella · nombre · BORRAR, y debajo lo que se hace con ella
      '.tex-galeria .clon-elegido{grid-template-columns:36px minmax(0,1fr) auto}' +
      'body[data-piel="interfaz"] .tex-galeria .clon-elegido{grid-template-columns:44px minmax(0,1fr) auto}' +
      '.tex-usar{grid-column:1/-1;display:flex;gap:6px}.tex-usar .clon-tecla{flex:1 1 0;min-width:0}' +
      '.tex-galeria .clon-tecla:disabled{opacity:.42}' +
      '.tex-nombre{min-width:0;height:36px;padding:0 12px;border:0;border-radius:9px;background:#171A22;color:#C9F5D6;font:700 13px/1 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;outline:0}' +
      'body[data-piel="interfaz"] .tex-nombre{border-radius:999px;background:var(--si-banda-carta);color:var(--si-banda-tinta);font:800 14px/1 var(--si-fuente);letter-spacing:-.01em;padding:0 14px;height:40px}' +
      'body[data-piel="interfaz"] .tex-nombre:focus{box-shadow:inset 0 0 0 2px var(--si-acento)}' +
      // las cartas: repetida 2 × 2, entera ajustada sin repetir con sello PÁGINA
      '.tex-galeria .tex-mini{background-size:50% 50%;background-repeat:repeat;image-rendering:auto}' +
      '.tex-galeria .tex-carta-entera .tex-mini{background-size:contain;background-repeat:no-repeat;background-position:center;background-color:#191c18}' +
      '.tex-sello-pagina{position:absolute;top:5px;left:5px;padding:2px 6px;border-radius:999px;font:800 9px/1.1 var(--si-fuente,system-ui,sans-serif);letter-spacing:.05em;background:var(--si-acento,var(--flip-acento,#008048));color:var(--si-sobre-acento,var(--flip-tinta-acento,#FFF5E4));pointer-events:none}' +
      // mando único ENTERA | REPETIDA (mismo en galería, CLON y ESTUDIO)
      '.tex-modo-fila{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}' +
      '.tex-modo-seg{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:999px;background:rgba(128,128,128,.22);flex:0 0 auto}' +
      '.tex-modo-seg[hidden]{display:none !important}' +
      '.tex-modo-seg button{border:0;background:transparent;color:inherit;padding:5px 9px;border-radius:999px;font:800 10px/1 var(--si-fuente,system-ui,sans-serif);letter-spacing:.04em;cursor:pointer;opacity:.75;white-space:nowrap}' +
      '.tex-modo-seg button.is-on{background:var(--si-acento,var(--flip-acento,#008048));color:var(--si-sobre-acento,var(--flip-tinta-acento,#FFF5E4));opacity:1}' +
      '.tex-modo-seg button:disabled{opacity:.32;cursor:default}' +
      // en computadora (ancho de sobra): la hoja va a la derecha del visor, alta, con tres columnas
      '@media (min-width:900px) and (min-height:560px){body .clon-galeria.tex-galeria{left:auto;right:12px;top:58px;bottom:12px;width:min(330px,27vw);height:auto;border-radius:22px;grid-template-rows:auto auto minmax(0,1fr) auto}' +
      'body .clon-galeria.tex-galeria .clon-rejilla{grid-template-columns:repeat(2,minmax(0,1fr))}body[data-piel="interfaz"] .clon-galeria.tex-galeria{border-radius:var(--si-r-hoja)}}' +
      '@media (min-width:1500px) and (min-height:560px){body .clon-galeria.tex-galeria .clon-rejilla{grid-template-columns:repeat(3,minmax(0,1fr))}}' +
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
    if (head) { band = flipShell.el('div', { class: 'si-rapidas tex-rapidas', role: 'group', 'aria-label': 'Texturas' }, keysHtml('si-chip')); head.insertBefore(band, head.querySelector('.si-abrir')); }
    if (tray) { row = flipShell.el('div', { class: 'deck-variants reaccion-teclas tex-teclas', role: 'group', 'aria-label': 'Texturas' }, keysHtml('hw-keycap')); tray.before(row); }
    sheet = flipShell.el('div', { class: 'clon-galeria tex-galeria', id: 'texGaleria', role: 'dialog', 'aria-label': 'Galería de texturas', hidden: '' }, `
      <header class="clon-cabeza"><i class="clon-asa" aria-hidden="true"></i><small>TEXTURAS</small><b class="tex-cuenta"></b><button class="hw clon-tecla clon-orden" type="button" data-tex="orden" data-feel="key" aria-label="Cambiar el orden" hidden></button><button class="hw clon-tecla tex-abrir" type="button" data-tex="abrir" data-feel="key" aria-label="Abrir una foto y escanearla">ABRIR</button><button class="hw clon-tecla" type="button" data-tex="cerrar" data-feel="key">LISTO</button></header>
      <div class="clon-elegido"><button class="hw clon-tecla clon-estrella" type="button" data-tex="fav" data-feel="switch" aria-pressed="false" aria-label="Favorita">★</button><input class="tex-nombre" type="text" maxlength="18" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="Nombre de la textura"><button class="hw clon-tecla clon-borra" type="button" data-tex="borrar" data-feel="none">BORRAR</button>
        <div class="tex-usar"><button class="hw clon-tecla is-acento tex-editar" type="button" data-tex="editar" data-feel="primary" aria-label="Editarla en ESTUDIO">${LAPIZ}<span>EDITAR</span></button><button class="hw clon-tecla" type="button" data-tex="clon" data-feel="key" aria-label="Usarla en CLON">CLON</button><button class="hw clon-tecla" type="button" data-tex="exportar" data-feel="key" aria-label="Exportarla como imagen">EXPORTAR</button></div><div class="tex-modo-fila"><div class="tex-modo-seg" role="group" aria-label="Encuadre"><button type="button" data-tex="modo" data-val="entera" aria-pressed="false">ENTERA</button><button type="button" data-tex="modo" data-val="repetida" aria-pressed="true" class="is-on">REPETIDA</button></div><p class="tex-dice"></p></div></div>
      <div class="clon-rejilla" role="listbox" aria-label="Texturas guardadas"></div>
      <div class="clon-vacio"><i class="clon-cara" aria-hidden="true"></i><b>TODAVÍA NO HAY TEXTURAS</b><p>Apunta a una tela, un papel o una pared y toca el disparador. Aquí caben hasta ${tope.items}.</p><div><button class="hw clon-tecla is-acento" type="button" data-tex="escanear" data-feel="primary">ESCANEAR</button><button class="hw clon-tecla" type="button" data-tex="abrir" data-feel="key">ABRIR FOTO</button></div></div>
      <div class="clon-deshacer" hidden><i class="clon-cara" aria-hidden="true"></i><span></span><button class="hw clon-tecla" type="button" data-tex="deshacer" data-feel="none">DESHACER</button><u class="clon-tiempo" aria-hidden="true"></u></div>`);
    sheet.hidden = true;
    // (la misma capa de grano que la hoja de looks de CLON; fuera de la piel INTERFAZ no se ve)
    const grano = document.createElement('i'); grano.className = 'grano'; grano.setAttribute('aria-hidden', 'true'); sheet.appendChild(grano);
    document.body.appendChild(sheet);
    pill = flipShell.el('div', { class: 'clon-pildora tex-pildora', id: 'texPildora', role: 'status', hidden: '' }, '');
    pill.hidden = true;
    document.body.appendChild(pill);
    pill.addEventListener('click', event => {
      const key = event.target.closest('[data-pildora]');
      if (!key) return;
      if (key.dataset.pildora === 'deshacer') deshacer(event.clientX);
      else if (key.dataset.pildora === 'renombrar') { pillHide(); gallery(true, true); }
    });
    const name = sheet.querySelector('.tex-nombre');
    const commit = () => { const c = current(); if (c && name.value.trim() && name.value.trim().toUpperCase() !== c.nombre) rename(c.id, name.value).then(set => { if (set) { sheet.classList.add('nombrado'); setTimeout(() => sheet.classList.remove('nombrado'), 160); } }); };
    // (todo el nombre seleccionado, para escribir encima; en Safari, después de que el toque suelta: si no, pone el cursor y la selección se pierde)
    name.addEventListener('focus', () => { sheet.classList.add('escribiendo'); name.select(); setTimeout(() => { if (document.activeElement === name) { try { name.setSelectionRange(0, name.value.length); } catch (_) { name.select(); } } }, 30); tap('soft'); });
    name.addEventListener('blur', () => { sheet.classList.remove('escribiendo'); commit(); });
    name.addEventListener('input', () => { const at = name.selectionStart, up = name.value.toUpperCase(); if (up !== name.value) { name.value = up; try { name.setSelectionRange(at, at); } catch (_) {} } });
    name.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); tap('key'); name.blur(); } else if (event.key === 'Escape') { const c = current(); name.value = c ? c.nombre : ''; name.blur(); } event.stopPropagation(); });
    sheet.addEventListener('click', event => {
      const act = event.target.closest('[data-tex]');
      if (!act) return;
      const what = act.dataset.tex, cur = current();
      if (what !== 'borrar' && sure) { sure = 0; clearTimeout(sureTimer); }
      if (what === 'carta') { choose(+act.dataset.id); return; }
      if (what === 'cerrar') gallery(false);
      else if (what === 'orden') { order = ORDERS[(ORDERS.indexOf(order) + 1) % ORDERS.length]; try { localStorage.setItem(ORDEN, order); } catch (_) {} arrange(true); paintSheet(); sheet.querySelector('.clon-rejilla').scrollTop = 0; }
      else if (what === 'fav' && cur) favorito(cur.id).then(paintSheet);
      else if (what === 'borrar') borrar(event.clientX);
      else if (what === 'deshacer') deshacer(event.clientX);
      else if (what === 'estudio' && cur) { gallery(false); aLaPagina({ que: 'textura', id: cur.id }, {}); }   // (estudio-uno: a la página de ESTUDIO)
      else if (what === 'editar' && cur) editar(cur.id, { origen: 'galeria' });
      else if (what === 'clon' && cur) { gallery(false); usarEnClon(cur.id); }
      else if (what === 'exportar' && cur) exportar(cur.id);
      else if (what === 'modo' && cur) setContinua(cur.id, act.dataset.val === 'repetida').then(paintSheet);
      else if (what === 'escanear') gallery(false);
      else if (what === 'abrir') abrirFoto();
    });
    addEventListener('keydown', event => { if (event.key === 'Escape' && sheet && !sheet.hidden) gallery(false); });
    addEventListener('resize', ajustaHoja);
    // tocar fuera (el visor) la cierra
    addEventListener('pointerdown', event => { if (sheet && !sheet.hidden && !event.target.closest('#texGaleria, #texPildora, [data-tex="galeria"], .tex-rapidas, .tex-teclas')) { tap('soft', event.clientX); gallery(false); } }, true);
    // y bajar la cabecera: la hoja sigue al dedo y, pasado un tramo, se va
    const headEl = sheet.querySelector('.clon-cabeza');
    let pull = null;
    headEl.addEventListener('pointerdown', event => { if (event.target.closest('button')) return; pull = { y: event.clientY, t: performance.now(), id: event.pointerId }; try { headEl.setPointerCapture(event.pointerId); } catch (_) {} });
    headEl.addEventListener('pointermove', event => { if (!pull || event.pointerId !== pull.id) return; const dy = Math.max(0, event.clientY - pull.y); sheet.style.transform = dy ? 'translateY(' + dy + 'px)' : ''; });
    const drop2 = event => { if (!pull) return; const dy = Math.max(0, event.clientY - pull.y), v = dy / Math.max(1, performance.now() - pull.t); pull = null; if (event.type === 'pointerup' && (dy > 48 || v > 0.45)) { tap('stop', event.clientX); gallery(false); } else sheet.style.transform = ''; };
    headEl.addEventListener('pointerup', drop2); headEl.addEventListener('pointercancel', drop2);
    for (const host of [band, row]) {
      if (!host) continue;
      host.addEventListener('click', event => {
        const key = event.target.closest('[data-tex]');
        if (!key) return;
        if (key.dataset.tex === 'abrir') { abrirFoto(); return; }
        if (key.dataset.tex === 'editar') { const c = current(); if (c) { tap('key', event.clientX); editar(c.id, { origen: 'tira' }); } return; }
        if (key.dataset.tex === 'elige') { choose(+key.dataset.id); gallery(true); return; }
        if (key.dataset.tex === 'galeria') gallery();
      });
    }
    // al disparar, la píldora de «guardada» se quita de en medio
    const shutter = $('deckShutter'); if (shutter) shutter.addEventListener('pointerdown', () => pillHide('guardado'));
    for (const id of ['deckLooks', 'deckVariants']) { const node = $(id); if (node) new MutationObserver(() => queueMicrotask(() => { if (!mine() && sheet && !sheet.hidden) gallery(false); if (!mine()) pillHide(); paintKeys(); })).observe(node, { subtree: true, attributes: true, attributeFilter: ['class'] }); }
    load().then(paintAll).catch(() => {});
  }
  // CLON: la textura pasa a ser el grano del look que CLON tiene puesto (y se va a CLON a verlo).
  function usarEnClon(id) {
    const clon = window.flipClon;
    if (!clon || !clon.textura || typeof clon.textura.pon !== 'function') return false;
    const c = (index || []).find(x => x.id === +id), ok = c && clon.textura.pon(null, { id: c.id, nombre: c.nombre, rasgos: c.rasgos, continua: c.continua });
    if (!ok) { say('Primero copia un look en CLON', 2600); return false; }
    return true;
  }
  if (document.readyState === 'complete') mount(); else addEventListener('load', mount);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { registerCapa(); wireEstudio(); load().then(syncAddKey).catch(() => {}); }, { once: true });
  else setTimeout(() => { registerCapa(); wireEstudio(); }, 0);

  return {
    list: async () => (await load()).map(c => ({ ...c })),
    get, bitmap, add, remove, rename, setContinua, parecida, exportar, encode,
    rasgos: rasgosDe, distancia, sobre, aEstudio, decorate, etiqueta, gallery,
    // v136: la elegida, la llegada de una nueva (escaneada o abierta), la estrella, ABRIR y lo que el visor enseña con la galería abierta
    elegida: () => { fixChosen(); return chosen; }, elige: id => { choose(id); return chosen; }, llega, favorito, abrir: abrirFoto, escanearArchivo, usarEnClon, _mirando: mirando,
    // v137: la textura como fondo de ESTUDIO (evento «flip-textura-fondo») y su tesela repetible a un lado
    comoFondo, tesela,
    // EDITAR (estudio-uno: a la página de ESTUDIO; una PÁGINA, como foto de un proyecto nuevo; una repetida, de fondo).
    // editarEnCapas: el EDITAR de antes, al motor de CAPAS (sin tecla; lo quita la segunda parte de estudio-uno).
    editar, editarEnCapas,
    capa: { defaults: capaDefaults, clamp: capaClamp, render: renderCapa },
    MAX_ITEMS, UMBRAL,
    // { count, bytes, llena, tope }; y (pruebas) _tope(items, bytes) baja el tope
    estado: async () => { const list = await load(); return { count: list.length, bytes: list.reduce((s, c) => s + (c.size || 0), 0), llena: estaLlena(), tope: { ...tope } }; },
    _tope: (items, bytes) => { tope.items = items == null ? MAX_ITEMS : items; tope.bytes = bytes == null ? MAX_BYTES : bytes; lleno = false; paintAll(); return { ...tope }; },
  };
})();
window.flipTexturas = flipTexturas;
