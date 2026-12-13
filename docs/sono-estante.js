// Seis lugares por aparato. El índice sólo contiene metadatos, cada pista vive en un registro aparte
// y la comparten todos los aparatos por referencia. Los soportes de la casetera no llevan campo «aparato».
(() => {
  'use strict';
  const MiB = 1024 * 1024, limite = 512 * MiB, margen = 100 * MiB, BASE = 'casetera';
  const memoria = new Map();
  let conexion;
  const id = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  const deQuien = c => c?.aparato || BASE;
  const clave = (n, ap = BASE) => {
    if (!Number.isInteger(n) || n < 1 || n > 6) throw Error('ELIGE UNO DE LOS SEIS LUGARES');
    if (!/^[a-z]+$/.test(ap)) throw Error('APARATO DESCONOCIDO');
    return (ap === BASE ? 'casete' : ap) + '-' + n;
  };
  const enMemoria = (ap, n) => ap + ':' + n;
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
  async function lista(ap = BASE) {
    const db = await abrir();
    const slots = Array(6).fill(null);
    if (db) for (const c of await leer(db, 'soportes')) if (deQuien(c) === ap) slots[c.lugar-1] = c;
    for (const item of memoria.values()) {
      const n = item.cinta.lugar;
      if (deQuien(item.cinta) === ap && !slots[n-1]) slots[n-1] = item.cinta;
    }
    return slots;
  }
  // Huella por bloques. No se identifica una canción sólo por su nombre ni se lee un álbum de golpe.
  async function huella(file, signal, paso) {
    if (!crypto.subtle) return id();
    const digests = new Uint8Array(32 * Math.ceil(file.size / MiB));
    for (let i = 0; i < file.size; i += MiB) {
      signal?.throwIfAborted();
      const bloque = await file.slice(i, i + MiB).arrayBuffer();
      digests.set(new Uint8Array(await crypto.subtle.digest('SHA-256', bloque)), 32 * i / MiB);
      paso?.(bloque.byteLength);
    }
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', digests)),
      n => n.toString(16).padStart(2, '0')).join('');
  }
  // Duración por metadatos: un elemento de audio que nunca suena, con tope por archivo. Si no se sabe (falla,
  // no es finita, vence el tope o se cancela), la pista va sin ella y nada más cambia.
  function medir(file, signal, tope = 4000) {
    return new Promise(resolve => {
      let medio, url, reloj, hecho = false;
      const fin = d => {
        if (hecho) return;
        hecho = true;
        clearTimeout(reloj); signal?.removeEventListener('abort', fin);
        if (medio) { medio.onloadedmetadata = medio.onerror = null; medio.removeAttribute('src'); medio.load(); }
        if (url) URL.revokeObjectURL(url);
        resolve(typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : undefined);
      };
      try {
        if (signal?.aborted) { fin(); return; }
        medio = document.createElement('audio');
        medio.preload = 'metadata'; medio.muted = true;
        medio.onloadedmetadata = () => fin(medio.duration);
        medio.onerror = () => fin();
        signal?.addEventListener('abort', fin);
        reloj = setTimeout(fin, tope);
        medio.src = url = URL.createObjectURL(file);
      } catch (_) { fin(); }
    });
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
  async function preparar(lugar, files, signal, ap = BASE, avance) {
    clave(lugar, ap);
    if (!files.length) throw Error('ELIGE ARCHIVOS DE AUDIO');
    for (const f of files) {
      if (!f.size || f.size > limite) throw Error('CADA PISTA DEBE TENER AUDIO Y PESAR HASTA ' + limite / MiB + ' MIB');
      if (!/^audio\//i.test(f.type) && !/\.(mp3|wav|ogg|m4a|opus|flac|aac|aiff?|webm)$/i.test(f.name))
        throw Error('ELIGE ARCHIVOS DE AUDIO');
    }
    const slots = await lista(ap), anterior = slots[lugar-1];
    const db = await abrir();
    const guardadas = new Set(db ? await leer(db, 'pistas') : []);
    const blobs = new Map(), pistas = [];
    let bytes = 0, leido = 0;
    const total = files.reduce((n, f) => n + f.size, 0);
    // (un máster grande tarda en leerse: quien espera ve cuánto va, no un letrero quieto)
    // avance(fracción de todo el lote, {archivo: índice desde 0 del que se lee, fraccion: la de ese archivo,
    // archivos: [{nombre, bytes}] del lote}); los archivos anteriores ya quedaron leídos.
    const archivos = files.map(f => ({ nombre: f.name, bytes: f.size }));
    let cual = 0, enArchivo = 0;
    const paso = avance && (n => {
      enArchivo += n;
      avance((leido += n) / total, { archivo: cual, fraccion: enArchivo / files[cual].size, archivos });
    });
    for (const [i, f] of files.entries()) {
      cual = i; enArchivo = 0;
      const medida = medir(f, signal);   // (se mide mientras se lee la huella)
      const hash = await huella(f, signal, paso);
      const duracion = await medida;
      signal?.throwIfAborted();
      if (!blobs.has(hash) && !guardadas.has(hash)) bytes += f.size;
      blobs.set(hash, f);
      const p = { id: hash, titulo: f.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'PISTA', tipo: f.type, bytes: f.size };
      if (duracion) p.duracion = duracion;
      pistas.push(p);
    }
    const cinta = { lugar, titulo: pistas[0].titulo.slice(0, 40), tinta: 0, pistas, rev: id() };
    if (ap !== BASE) cinta.aparato = ap;
    return { cinta, anterior, bytes, blobs, ...await cupo(bytes) };
  }
  const distinto = () => Error('EL ESTANTE CAMBIÓ. VUELVE A ABRIRLO');
  // Leer las revisiones y sustituir índice y contenido bajo el mismo bloqueo de escritura.
  async function escribir(n, anterior, cinta, blobs, signal, presupuesto = 0, ap = BASE) {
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
          const propio = c => deQuien(c) === ap && c.lugar === n;
          const actual = q.result.find(propio);
          if (actual?.rev !== anterior?.rev) throw distinto();
          // (una duración anotada después en el índice no se pierde al editar con una copia de antes)
          if (cinta && actual) for (const p of cinta.pistas) if (!(p.duracion > 0)) {
            const d = actual.pistas.find(x => x.id === p.id)?.duracion;
            if (d > 0) p.duracion = d;
          }
          // Las pistas siguen vivas mientras las nombre cualquier otro soporte, de este aparato o de otro.
          const usadas = new Set(q.result.filter(c => !propio(c)).flatMap(c => c.pistas.map(p => p.id)));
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
            soportes.put(cinta, clave(n, ap));
          } else soportes.delete(clave(n, ap));
          for (const p of actual?.pistas || []) if (!usadas.has(p.id)) pistas.delete(p.id);
        } catch (e) { motivo = e; cancelar(); }
      };
    });
  }
  async function guardar(plan, { reemplazar = false, temporal = false, signal } = {}) {
    const { cinta, anterior, blobs, bytes } = plan, n = cinta.lugar, ap = deQuien(cinta);
    clave(n, ap);
    if (anterior && !reemplazar) throw Error('CONFIRMA EL REEMPLAZO');
    if ((await lista(ap))[n-1]?.rev !== anterior?.rev) throw distinto();
    if (temporal) {
      if (anterior && !anterior.temporal) throw Error('ELIGE UN LUGAR VACÍO PARA ESTA SESIÓN');
      signal?.throwIfAborted();
      const item = { ...cinta, temporal: true };
      memoria.set(enMemoria(ap, n), { cinta: item, blobs });
      return item;
    }
    const { motivo } = await cupo(bytes);
    if (motivo) throw Error(motivo);
    await escribir(n, anterior?.temporal ? null : anterior, cinta, blobs, signal, bytes, ap);
    memoria.delete(enMemoria(ap, n));
    return cinta;
  }
  async function editar(cinta, titulo, tinta, orden, signal) {
    if (!Array.isArray(orden) || !orden.length || new Set(orden).size !== orden.length ||
        !orden.every(i => Number.isInteger(i) && cinta.pistas[i]) || !Number.isInteger(tinta) || tinta < 0 || tinta > 5)
      throw Error('REVISA LAS PISTAS');
    const next = { ...cinta, titulo: titulo.trim().slice(0, 40) || cinta.titulo,
      tinta, pistas: orden.map(i => cinta.pistas[i]), rev: id() };
    if (cinta.temporal) {
      const item = memoria.get(enMemoria(deQuien(cinta), cinta.lugar));
      if (item?.cinta.rev !== cinta.rev) throw distinto();
      item.cinta = next;
      for (const key of item.blobs.keys()) if (!next.pistas.some(p => p.id === key)) item.blobs.delete(key);
    } else await escribir(cinta.lugar, cinta, next, null, signal, 0, deQuien(cinta));
    return next;
  }
  async function quitar(cinta, signal) {
    const llave = enMemoria(deQuien(cinta), cinta.lugar);
    if (!cinta.temporal) return escribir(cinta.lugar, cinta, null, null, signal, 0, deQuien(cinta));
    if (memoria.get(llave)?.cinta.rev !== cinta.rev) throw distinto();
    memoria.delete(llave);
  }
  async function pista(cinta, index) {
    const p = cinta.pistas[index];
    const db = cinta.temporal ? null : await abrir();
    const blob = db ? await leer(db, 'pistas', p.id) : memoria.get(enMemoria(deQuien(cinta), cinta.lugar))?.blobs.get(p.id);
    if (!(blob instanceof Blob) || blob.size !== p.bytes) throw Error('FALTA LA PISTA. VUELVE A ELEGIRLA');
    return blob;
  }
  // Anota la duración (segundos > 0) de una pista guardada que aún no la tiene: las carpetas de antes de medirla
  // la conocen cuando suenan. Idempotente y sin cambiar la revisión; → ¿la escribió? Nunca lanza: con la carpeta
  // de esta sesión (sólo en memoria, ya medida al elegirla), sin base o si la carpeta ya no está, no hace nada.
  async function anotarDuracion(lugar, idPista, segundos, ap = BASE) {
    try {
      if (typeof segundos !== 'number' || !Number.isFinite(segundos) || segundos <= 0) return false;
      const llave = clave(lugar, ap), db = await abrir();
      if (!db) return false;
      return await new Promise(resolve => {
        const tx = db.transaction('soportes', 'readwrite'), soportes = tx.objectStore('soportes');
        let hecho = false;
        tx.oncomplete = () => resolve(hecho);
        tx.onabort = () => resolve(false);
        const q = soportes.get(llave);
        q.onsuccess = () => {
          const c = q.result;
          if (!c || deQuien(c) !== ap) return;
          for (const p of c.pistas) if (p.id === idPista && !(p.duracion > 0)) { p.duracion = segundos; hecho = true; }
          if (hecho) soportes.put(c, llave);
        };
      });
    } catch (_) { return false; }
  }
  // El estante de un aparato: los mismos seis lugares con su propia clave. Sin argumento, la casetera.
  function de(ap = BASE) {
    clave(1, ap);
    return { aparato: ap, lista: () => lista(ap), preparar: (lugar, files, signal, avance) => preparar(lugar, files, signal, ap, avance),
      guardar, editar, quitar, pista, limite, margen, anotarDuracion: (lugar, idPista, segundos) => anotarDuracion(lugar, idPista, segundos, ap) };
  }
  window.flipSonoEstante = { lista: () => lista(BASE), preparar: (lugar, files, signal, avance) => preparar(lugar, files, signal, BASE, avance),
    guardar, editar, quitar, pista, limite, margen, de, anotarDuracion: (lugar, idPista, segundos) => anotarDuracion(lugar, idPista, segundos, BASE) };
})();
