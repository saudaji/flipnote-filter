// El carrete de FLIP: donde caen las tomas al disparar, sin preguntar nada.
//
// Disparas y vas al carrete a verla: sin elegir qué se guarda y sin pasos en medio. Toda toma, foto o
// video, se guarda aquí dentro al instante —en el almacén del navegador, en este teléfono— y, además,
// sale sola al aparato por la vía que el aparato tenga sin trámite (lo decide shell.js): una carpeta del
// teléfono elegida una vez (flipCarrete.carpeta: el navegador deja escribir en ella sin avisos), o una
// descarga. `saved` dice que la toma ya está fuera de FLIP. Una página web no puede escribir en Fotos de
// un iPhone: ahí la toma se queda aquí y a Fotos se lleva con la hoja de compartir.
//
//   flipCarrete.add(blob, nombre, miniatura?, fuera?)  guarda una toma (fuera: ya salió de FLIP); devuelve su ficha { id, … }
//   flipCarrete.list()                         las fichas, la más nueva primero (sin el archivo)
//   flipCarrete.get(id)                        la ficha con su archivo (blob)
//   flipCarrete.saved(ids)                     marca tomas como ya sacadas del carrete
//   flipCarrete.remove(ids)                    las borra
//   flipCarrete.stats()                        { count, pending, bytes, persistent }
//   flipCarrete.carpeta                        la carpeta del teléfono: disponible(), estado(), elegir(),
//                                              pedir(), escribir(blob, nombre), quitar()
//
// Caben MAX_ITEMS tomas o MAX_BYTES; al llenarse salen primero las más viejas YA guardadas fuera. Si
// todas siguen sin guardar, add() falla con «lleno» y quien llama baja la toma como antes: una toma
// no se pierde ni se pisa sin permiso. Si el navegador no deja usar su almacén (modo privado), el
// carrete vive en memoria mientras la página esté abierta (persistent: false).
const flipCarrete = (() => {
  'use strict';
  const inWorker = typeof window === 'undefined';
  const DB = 'flip-carrete', STORE = 'tomas', MAX_ITEMS = 150, MAX_BYTES = 700 * 1048576;
  let opening = null, memory = null, index = null, nextId = 1, asked = false, asBytes = false;
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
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
  const card = r => ({ id: r.id, filename: r.filename, type: r.type, size: r.size, at: r.at, saved: !!r.saved, thumb: r.thumb || '', video: /^video\//.test(r.type) });
  async function load() {
    if (index) return index;
    const db = await open();
    const rows = db ? await req(store(db, 'readonly').getAll()) : [...memory.values()];
    index = rows.map(card).sort((a, b) => b.id - a.id);
    return index;
  }
  let photoWorker = null, photoJob = null, photoWorkerFailed = false;
  function finishPhoto(result) {
    const job = photoJob;
    photoJob = null;
    clearTimeout(job?.timer);
    if (!result?.blob?.size) {
      // Después de un fallo no se paga otra espera antes de codificar con toBlob.
      photoWorkerFailed = true;
      photoWorker?.terminate();
      photoWorker = null;
      job?.resolve(null);
      return;
    }
    if (!job) { result.thumb?.close(); return; }
    if (result.thumb) decodedThumbs.set(result.blob, result.thumb);
    job.resolve(result.blob);
  }
  function preparePhotoWorker() {
    // Solo se ha comprobado la paridad de los codificadores en Chromium.
    if (photoWorkerFailed || navigator.vendor !== 'Google Inc.' ||
        typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function' ||
        typeof ImageDecoder !== 'function') return null;
    if (!photoWorker) {
      try { photoWorker = new Worker('./carrete.js'); }
      catch (_) { photoWorkerFailed = true; return null; }
      photoWorker.onmessage = event => finishPhoto(event.data);
      photoWorker.onerror = photoWorker.onmessageerror = event => { event.preventDefault(); finishPhoto(null); };
    }
    return photoWorker;
  }
  function encodePhoto(canvas, quality) {
    if (photoJob || canvas.width * canvas.height > 2000000 || !preparePhotoWorker()) return Promise.resolve(null);
    return new Promise(resolve => {
      const job = photoJob = { resolve, timer: setTimeout(() => finishPhoto(null), 600) };
      Promise.resolve().then(() => createImageBitmap(canvas)).then(bitmap => {
        if (photoJob === job) {
          try { photoWorker.postMessage({ bitmap, quality }, [bitmap]); return; }
          catch (_) { finishPhoto(null); }
        }
        bitmap.close();
      }, () => { if (photoJob === job) finishPhoto(null); });
    });
  }
  // La miniatura de una foto, pequeña (la de un vídeo la da quien llama: es lo que había en el visor).
  const thumbs = new WeakMap(), decodedThumbs = new WeakMap();
  function drawThumb(source, w, h) {
    const c = inWorker ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
    const k = 160 / Math.max(w, h);
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, c.width, c.height);
    return c;
  }
  // Una sola lectura del JPEG para comprobar el revelado y preparar la miniatura del carrete.
  async function decodeThumb(blob) {
    let thumb;
    if (typeof ImageDecoder === 'function') {
      let decoder, frame;
      try {
        decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type, desiredWidth: 160, desiredHeight: 160 });
        frame = (await decoder.decode()).image;
        thumb = drawThumb(frame, frame.displayWidth, frame.displayHeight);
      } catch (_) { /* sigue con el decodificador de imágenes */ }
      finally { frame?.close(); decoder?.close(); }
    }
    if (!thumb && !inWorker) {
      const image = new Image(), url = URL.createObjectURL(blob);
      try {
        image.src = url; await image.decode();
        thumb = drawThumb(image, image.naturalWidth, image.naturalHeight);
      } finally { URL.revokeObjectURL(url); }
    }
    return thumb;
  }
  async function photoThumb(blob) {
    const decoded = decodedThumbs.get(blob);
    let thumb;
    if (decoded) {
      decodedThumbs.delete(blob);
      try { thumb = drawThumb(decoded, decoded.width, decoded.height); }
      finally { decoded.close(); }
    } else thumb = await decodeThumb(blob);
    thumbs.set(blob, thumb.toDataURL('image/jpeg', .7));
    return thumb;
  }
  async function thumbOf(blob) {
    if (thumbs.has(blob)) return thumbs.get(blob);
    if (!/^image\//.test(blob.type || '') || typeof createImageBitmap !== 'function') return '';
    let bmp, thumb;
    try {
      bmp = await createImageBitmap(blob);
      thumb = drawThumb(bmp, bmp.width, bmp.height);
      return thumb.toDataURL('image/jpeg', .7);
    } catch (_) { return ''; }
    finally { bmp?.close(); if (thumb) thumb.width = thumb.height = 0; }
  }
  async function drop(ids) {
    const db = await open(), gone = new Set(ids);
    if (db) { const s = store(db, 'readwrite'); await Promise.all(ids.map(id => req(s.delete(id)))); }
    else for (const id of ids) memory.delete(id);
    if (index) index = index.filter(c => !gone.has(c.id));
  }
  async function add(blob, filename, thumb, fuera) {
    const list = await load();
    // sitio: salen las más viejas ya guardadas fuera; si no basta, no cabe
    let bytes = list.reduce((sum, c) => sum + c.size, 0);
    const out = [];
    for (let i = list.length - 1; i >= 0 && (list.length - out.length >= MAX_ITEMS || bytes + blob.size > MAX_BYTES); i--) if (list[i].saved) { out.push(list[i].id); bytes -= list[i].size; }
    if (list.length - out.length >= MAX_ITEMS || bytes + blob.size > MAX_BYTES) throw new Error('lleno');
    if (out.length) await drop(out);
    if (!asked) { asked = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (_) {} }
    const row = { blob, filename, type: blob.type || '', size: blob.size, at: Date.now(), saved: !!fuera, thumb: thumb || await thumbOf(blob) };
    const db = await open();
    if (db) {
      // Safari, en algunas sesiones (navegación privada, y el motor de las pruebas), no deja guardar un
      // archivo como tal en el almacén («Error preparing Blob/File data…»): ahí se guardan sus bytes.
      if (!asBytes) { try { row.id = await req(store(db, 'readwrite').add(row)); } catch (_) { asBytes = true; } }
      if (asBytes) { const bytes = { ...row, blob: null, data: await blob.arrayBuffer() }; row.id = await req(store(db, 'readwrite').add(bytes)); }
    }
    else { row.id = nextId++; memory.set(row.id, row); }
    index.unshift(card(row));
    return index[0];
  }
  async function get(id) {
    const db = await open(), row = db ? await req(store(db, 'readonly').get(id)) : memory.get(id) || null;
    if (row && !row.blob && row.data) row.blob = new Blob([row.data], { type: row.type });
    return row || null;
  }
  async function saved(ids) {
    const db = await open(), set = new Set(ids);
    if (db) { const s = store(db, 'readwrite'); for (const id of ids) { const row = await req(s.get(id)); if (row) { row.saved = true; await req(s.put(row)); } } }
    else for (const id of ids) { const row = memory.get(id); if (row) row.saved = true; }
    for (const c of await load()) if (set.has(c.id)) c.saved = true;
  }
  // ── La carpeta del teléfono ─────────────────────────────────────────────────
  // Donde el navegador deja abrir una carpeta (Chrome en Android y en computadora), la persona la elige
  // UNA vez y cada toma se escribe ahí sola, sin descarga ni aviso. El asa de la carpeta se guarda en el
  // almacén del navegador; el permiso de escribir lo recuerda el navegador o lo vuelve a pedir (pedir(),
  // que solo vale dentro de un toque). Sin esto no hay carpeta: disponible() es false y todo sigue igual.
  const carpeta = (() => {
    const DBC = 'flip-carpeta';
    let asa, leyendo = null;
    const abre = () => new Promise((ok, no) => {
      let r;
      try { r = indexedDB.open(DBC, 1); } catch (error) { no(error); return; }
      r.onupgradeneeded = () => r.result.createObjectStore('asa');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('bloqueado'));
    });
    const lee = () => {
      if (asa !== undefined) return Promise.resolve(asa);
      if (!leyendo) leyendo = abre().then(db => req(db.transaction('asa', 'readonly').objectStore('asa').get('carpeta'))).then(h => (asa = asa === undefined ? h || null : asa)).catch(() => (asa = asa === undefined ? null : asa));
      return leyendo;
    };
    const guarda = async h => {
      asa = h || null;
      try { const db = await abre(), s = db.transaction('asa', 'readwrite').objectStore('asa'); await req(h ? s.put(h, 'carpeta') : s.delete('carpeta')); } catch (_) {}   // (si no se puede guardar, vale mientras la página siga abierta)
    };
    const permiso = async (h, pedir) => {
      try { return await (pedir ? h.requestPermission({ mode: 'readwrite' }) : h.queryPermission({ mode: 'readwrite' })); } catch (_) { return 'denied'; }
    };
    return {
      disponible: () => typeof window.showDirectoryPicker === 'function',
      // { nombre, permiso }: permiso 'granted' (se puede escribir ya), 'prompt' (hay que pedirlo en un toque) o 'denied'
      estado: async () => { const h = await lee(); return h ? { nombre: h.name || 'carpeta', permiso: await permiso(h, false) } : null; },
      async elegir() {
        let h;
        try { h = await window.showDirectoryPicker({ id: 'flip-tomas', mode: 'readwrite', startIn: 'pictures' }); } catch (_) { return null; }   // (cerrar el selector no es un error)
        if (await permiso(h, false) !== 'granted' && await permiso(h, true) !== 'granted') return null;
        await guarda(h);
        return { nombre: h.name || 'carpeta', permiso: 'granted' };
      },
      pedir: async () => { const h = await lee(); return h ? permiso(h, true) : 'denied'; },
      // Escribe la toma en la carpeta. false: no hay carpeta, no hay permiso ahora o falló (quien llama decide).
      async escribir(blob, filename) {
        const h = await lee();
        if (!h || await permiso(h, false) !== 'granted') return false;
        try {
          const file = await h.getFileHandle(filename, { create: true }), w = await file.createWritable();
          await w.write(blob); await w.close();
          return true;
        } catch (_) { return false; }
      },
      quitar: () => guarda(null),
    };
  })();
  if (inWorker) {
    // La copia opaca de la cámara llega al trabajador. Se devuelve el mismo
    // JPEG y la miniatura se decodifica con el mismo camino que en la página.
    self.onmessage = async ({ data: { bitmap, quality } }) => {
      let blob;
      try {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
        canvas.width = canvas.height = 1;
      } catch (_) { self.postMessage({ blob: null }); return; }
      finally { bitmap.close(); }
      try {
        const thumb = (await decodeThumb(blob))?.transferToImageBitmap();
        if (thumb) { self.postMessage({ blob, thumb }, [thumb]); return; }
      } catch (_) {}
      self.postMessage({ blob });
    };
  }
  return {
    add, get, saved, carpeta, photoThumb, encodePhoto, preparePhotoWorker,
    remove: ids => drop([].concat(ids)),
    list: async () => (await load()).map(c => ({ ...c })),
    stats: async () => { const list = await load(); return { count: list.length, pending: list.filter(c => !c.saved).length, bytes: list.reduce((sum, c) => sum + c.size, 0), persistent: !memory }; },
    MAX_ITEMS, MAX_BYTES,
  };
})();
