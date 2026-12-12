// Seis lugares. El índice sólo contiene metadatos, cada pista vive en un registro aparte.
(() => {
  'use strict';
  const MiB = 1024 * 1024, limite = 50 * MiB, margen = 100 * MiB;
  const memoria = new Map();
  let conexion;
  const id = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  const clave = n => {
    if (!Number.isInteger(n) || n < 1 || n > 6) throw Error('ELIGE UNO DE LOS SEIS LUGARES');
    return 'casete-' + n;
  };
  function abrir() {
    if (conexion) return conexion;
    conexion = new Promise(resolve => {
      let q, cerrado = false;
      const sinBase = () => { cerrado = true; resolve(null); };
      try { q = indexedDB.open('flip-sono', 1); } catch (_) { sinBase(); return; }
      q.onblocked = q.onerror = sinBase;
      q.onupgradeneeded = () => {
        q.result.createObjectStore('soportes');
        q.result.createObjectStore('pistas');
      };
      q.onsuccess = () => {
        const db = q.result;
        if (cerrado) { db.close(); return; }
        db.onversionchange = () => { db.close(); conexion = null; };
        db.onclose = () => { conexion = null; };
        resolve(db);
      };
    });
    return conexion;
  }
  function leer(db, tabla, key) {
    return new Promise((resolve, reject) => {
      const store = db.transaction(tabla).objectStore(tabla);
      const q = key == null ? (tabla === 'pistas' ? store.getAllKeys() : store.getAll()) : store.get(key);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  }
  async function lista() {
    const db = await abrir();
    const slots = Array(6).fill(null);
    if (db) for (const c of await leer(db, 'soportes')) slots[c.lugar-1] = c;
    for (const [n, item] of memoria) if (!slots[n-1]) slots[n-1] = item.cinta;
    return slots;
  }
  // Huella por bloques. No se identifica una canción sólo por su nombre ni se lee un álbum de golpe.
  async function huella(file, signal) {
    if (!crypto.subtle) return id();
    const digests = new Uint8Array(32 * Math.ceil(file.size / MiB));
    for (let i = 0; i < file.size; i += MiB) {
      signal?.throwIfAborted();
      const bloque = await file.slice(i, i + MiB).arrayBuffer();
      digests.set(new Uint8Array(await crypto.subtle.digest('SHA-256', bloque)), 32 * i / MiB);
    }
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', digests)),
      n => n.toString(16).padStart(2, '0')).join('');
  }
  async function cupo(bytes) {
    if (!await abrir()) return { motivo: 'SIN BASE LOCAL' };
    try {
      const { quota, usage } = await navigator.storage.estimate();
      if (Number.isFinite(quota - usage)) {
        const libre = Math.max(0, quota - usage);
        return { libre, motivo: libre < bytes + margen ? 'ESPACIO INSUFICIENTE' : '' };
      }
    } catch (_) {}
    return { motivo: 'NO SE PUDO COMPROBAR EL ESPACIO' };
  }
  async function preparar(lugar, files, signal) {
    clave(lugar);
    if (!files.length) throw Error('ELIGE ARCHIVOS DE AUDIO');
    for (const f of files) {
      if (!f.size || f.size > limite) throw Error('CADA PISTA DEBE TENER AUDIO Y PESAR HASTA 50 MIB');
      if (!/^audio\//i.test(f.type) && !/\.(mp3|wav|ogg|m4a|opus|flac|aac|aiff?|webm)$/i.test(f.name))
        throw Error('ELIGE ARCHIVOS DE AUDIO');
    }
    const slots = await lista(), anterior = slots[lugar-1];
    const db = await abrir();
    const guardadas = new Set(db ? await leer(db, 'pistas') : []);
    const blobs = new Map(), pistas = [];
    let bytes = 0;
    for (const f of files) {
      const hash = await huella(f, signal);
      if (!blobs.has(hash) && !guardadas.has(hash)) bytes += f.size;
      blobs.set(hash, f);
      pistas.push({ id: hash, titulo: f.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'PISTA', tipo: f.type, bytes: f.size });
    }
    const cinta = { lugar, titulo: pistas[0].titulo.slice(0, 40), tinta: 0, pistas, rev: id() };
    return { cinta, anterior, bytes, blobs, ...await cupo(bytes) };
  }
  const distinto = () => Error('EL ESTANTE CAMBIÓ. VUELVE A ABRIRLO');
  // Leer las revisiones y sustituir índice y contenido bajo el mismo bloqueo de escritura.
  async function escribir(n, anterior, cinta, blobs, signal, presupuesto = 0) {
    const db = await abrir();
    if (!db) throw Error('SIN BASE LOCAL');
    signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['soportes','pistas'], 'readwrite');
      const soportes = tx.objectStore('soportes'), pistas = tx.objectStore('pistas');
      let motivo;
      const cancelar = () => { try { tx.abort(); } catch (_) {} };
      signal?.addEventListener('abort', cancelar, { once: true });
      function limpiar() { signal?.removeEventListener('abort', cancelar); }
      tx.oncomplete = () => { limpiar(); resolve(cinta); };
      tx.onabort = () => { limpiar(); reject(motivo || tx.error || Error('COPIA CANCELADA')); };
      const q = soportes.getAll();
      q.onsuccess = () => {
        try {
          const actual = q.result.find(c => c.lugar === n);
          if (actual?.rev !== anterior?.rev) throw distinto();
          const usadas = new Set(q.result.filter(c => c.lugar !== n).flatMap(c => c.pistas.map(p => p.id)));
          if (cinta) {
            for (const p of cinta.pistas) usadas.add(p.id);
            for (const [key, f] of blobs || []) {
              const existe = pistas.getKey(key);
              existe.onsuccess = () => {
                if (existe.result !== undefined) return;
                // Otro estante pudo soltar la última referencia después del aviso.
                presupuesto -= f.size;
                if (presupuesto < 0) { motivo = distinto(); cancelar(); return; }
                try { pistas.put(f.slice(0, f.size, f.type), key); }
                catch (e) { motivo = e; cancelar(); }
              };
            }
            soportes.put(cinta, clave(n));
          } else soportes.delete(clave(n));
          for (const p of actual?.pistas || []) if (!usadas.has(p.id)) pistas.delete(p.id);
        } catch (e) { motivo = e; cancelar(); }
      };
    });
  }
  async function guardar(plan, { reemplazar = false, temporal = false, signal } = {}) {
    const { cinta, anterior, blobs, bytes } = plan, n = cinta.lugar;
    clave(n);
    if (anterior && !reemplazar) throw Error('CONFIRMA EL REEMPLAZO');
    if ((await lista())[n-1]?.rev !== anterior?.rev) throw distinto();
    if (temporal) {
      if (anterior && !anterior.temporal) throw Error('ELIGE UN LUGAR VACÍO PARA ESTA SESIÓN');
      signal?.throwIfAborted();
      const item = { ...cinta, temporal: true };
      memoria.set(n, { cinta: item, blobs });
      return item;
    }
    const { motivo } = await cupo(bytes);
    if (motivo) throw Error(motivo);
    await escribir(n, anterior?.temporal ? null : anterior, cinta, blobs, signal, bytes);
    memoria.delete(n);
    return cinta;
  }
  async function editar(cinta, titulo, tinta, orden, signal) {
    if (!Array.isArray(orden) || !orden.length || new Set(orden).size !== orden.length ||
        !orden.every(i => Number.isInteger(i) && cinta.pistas[i]) || !Number.isInteger(tinta) || tinta < 0 || tinta > 5)
      throw Error('REVISA LAS PISTAS');
    const next = { ...cinta, titulo: titulo.trim().slice(0, 40) || cinta.titulo,
      tinta, pistas: orden.map(i => cinta.pistas[i]), rev: id() };
    if (cinta.temporal) {
      const item = memoria.get(cinta.lugar);
      if (item?.cinta.rev !== cinta.rev) throw distinto();
      item.cinta = next;
      for (const key of item.blobs.keys()) if (!next.pistas.some(p => p.id === key)) item.blobs.delete(key);
    } else await escribir(cinta.lugar, cinta, next, null, signal);
    return next;
  }
  async function quitar(cinta, signal) {
    if (!cinta.temporal) return escribir(cinta.lugar, cinta, null, null, signal);
    if (memoria.get(cinta.lugar)?.cinta.rev !== cinta.rev) throw distinto();
    memoria.delete(cinta.lugar);
  }
  async function pista(cinta, index) {
    const p = cinta.pistas[index];
    const db = cinta.temporal ? null : await abrir();
    const blob = db ? await leer(db, 'pistas', p.id) : memoria.get(cinta.lugar)?.blobs.get(p.id);
    if (!(blob instanceof Blob) || blob.size !== p.bytes) throw Error('FALTA LA PISTA. VUELVE A ELEGIRLA');
    return blob;
  }
  window.flipSonoEstante = { lista, preparar, guardar, editar, quitar, pista, limite, margen };
})();
