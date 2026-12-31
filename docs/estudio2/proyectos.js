'use strict';
// flipProyectos: los proyectos de ESTUDIO · IDENTIDAD, guardados en el aparato (IndexedDB «flip-estudio2», que
// también guarda los juegos sacados al carrete). Es autónomo: no toca la página ni estudio.js, así que cualquier
// página de FLIP lo puede cargar con un <script> y leer, guardar o dibujar un proyecto.
//
//   Un proyecto (registro del almacén «proyectos»):
//     {id, v:1, nombre, nombrado, creado, cambiado,       nombre: el título de la pieza salvo que se renombre
//      doc,                                               la pieza: Dibujo.draw(lienzo, proyecto.doc, foto, t)
//      fotoId,                                            su foto (o null), en el almacén «fotos»
//      word, meta, pick, versions, pos,                   de qué propuesta salió y sus otras versiones
//      sheet, aux, uiCategory, ui, pasado, futuro,        dónde se dejó el editor y un deshacer corto
//      mini}                                              miniatura (Blob JPEG chico) que pone quien guarda
//   Las fotos (la de la pieza y la de fondo, doc.fondo.fotoId) van aparte, como Blob: {id, blob}.
//
//   inicia() → 'idb' | 'memoria'      (sin IndexedDB todo vive en memoria mientras la página esté abierta)
//   lista() · lee(id) · guarda(p) · guardaYa(p, cabe) · borra(id) · duplica(id) · cuenta()     TOPE proyectos como mucho
//   guardaFoto(blob[, id]) → id · foto(id) → Blob · imagen(id) → <img> decodificada · imagenYa(id)
//   prepara(p) → {foto}: deja lista la foto y registra las de la pieza (fondo, capas) en Dibujo.fotos, para dibujarlo
//   limpia(usadas) borra las fotos que ningún proyecto usa · abreBase() da una conexión (la cierra quien la pide)
const flipProyectos = (() => {
  const BASE = 'flip-estudio2', VERSION = 2, TOPE = 50;
  let conexion = null, modo = null, arranque = null;
  const memoria = { proyectos: new Map(), fotos: new Map() };
  const imagenes = new Map();   // id → {promesa, img}
  const copia = v => structuredClone(v);

  function abreBase(espera = 4000) {
    return new Promise((ok, no) => {
      let req, vencido = false;
      try { req = indexedDB.open(BASE, VERSION); } catch (e) { no(e); return; }
      const reloj = setTimeout(() => { vencido = true; no(new Error('la base no abre')); }, espera);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const nombre of ['juegos', 'proyectos', 'fotos']) if (!db.objectStoreNames.contains(nombre)) db.createObjectStore(nombre, { keyPath: 'id' });
      };
      req.onsuccess = () => { clearTimeout(reloj); if (vencido) { req.result.close(); return; } ok(req.result); };
      req.onerror = () => { clearTimeout(reloj); no(req.error); };
    });
  }
  function inicia() {
    if (arranque) return arranque;
    arranque = (async () => {
      try {
        if (typeof indexedDB === 'undefined') throw new Error('sin IndexedDB');
        conexion = await abreBase();
        conexion.onversionchange = () => { conexion.close(); conexion = null; };
        // (una lectura de prueba: hay navegadores que abren la base y fallan al primer uso)
        await new Promise((ok, no) => { const r = conexion.transaction('proyectos').objectStore('proyectos').count(); r.onsuccess = ok; r.onerror = () => no(r.error); });
        modo = 'idb';
      } catch (_) { conexion = null; modo = 'memoria'; }
      return modo;
    })();
    return arranque;
  }
  async function base() {
    await inicia();
    if (modo !== 'idb') return null;
    if (!conexion) { conexion = await abreBase(); conexion.onversionchange = () => { conexion.close(); conexion = null; }; }
    return conexion;
  }
  // Una transacción: fn(almacenes) devuelve una petición (o nada); se resuelve con su resultado al cerrar.
  async function tx(nombres, tipo, fn) {
    const db = await base();
    return new Promise((ok, no) => {
      const t = db.transaction(nombres, tipo), almacenes = [].concat(nombres).map(n => t.objectStore(n));
      let req = null;
      t.oncomplete = () => ok(req && 'result' in req ? req.result : undefined);
      t.onabort = t.onerror = () => no(t.error || new Error('transacción'));
      try { req = fn(...almacenes, t) || null; } catch (e) { try { t.abort(); } catch (_) {} no(e); }
    });
  }
  const nuevoId = (pre = 'p') => pre + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

  async function lista() {
    await inicia();
    const todos = modo === 'idb' ? await tx('proyectos', 'readonly', s => s.getAll()) : [...memoria.proyectos.values()].map(copia);
    return todos.sort((a, b) => (b.cambiado || 0) - (a.cambiado || 0));
  }
  async function cuenta() {
    await inicia();
    return modo === 'idb' ? tx('proyectos', 'readonly', s => s.count()) : memoria.proyectos.size;
  }
  async function lee(id) {
    await inicia();
    if (modo === 'idb') return (await tx('proyectos', 'readonly', s => s.get(id))) || null;
    const p = memoria.proyectos.get(id);
    return p ? copia(p) : null;
  }
  // Guarda (crea o reemplaza). Uno nuevo con el almacén lleno no entra: error con codigo 'TOPE'.
  async function guarda(p) {
    if (!p || typeof p.id !== 'string' || !p.doc || !Array.isArray(p.doc.objects)) throw new Error('proyecto sin pieza');
    await inicia();
    const lleno = () => Object.assign(new Error(TOPE + ' proyectos'), { codigo: 'TOPE' });
    if (modo !== 'idb') {
      if (!memoria.proyectos.has(p.id) && memoria.proyectos.size >= TOPE) throw lleno();
      memoria.proyectos.set(p.id, copia(p));
      return p;
    }
    let tope = false;
    await tx('proyectos', 'readwrite', (s, t) => {
      const ya = s.getKey(p.id);
      ya.onsuccess = () => {
        if (ya.result !== undefined) { s.put(p); return; }
        const n = s.count();
        n.onsuccess = () => { if (n.result >= TOPE) { tope = true; t.abort(); } else s.put(p); };
      };
    }).catch(e => { if (!tope) throw e; });
    if (tope) throw lleno();
    return p;
  }
  // Al cerrarse u ocultarse la página no hay otra vuelta del navegador: `guarda` pregunta antes de escribir y esa
  // respuesta ya no llega. Aquí va una sola petición y el cierre pedido en el acto; el tope lo cuida quien llama
  // (`cabe`), que es quien lleva la cuenta. Devuelve si la escritura salió.
  function guardaYa(p, cabe = true) {
    if (modo !== 'idb' || !conexion || !cabe || !p || typeof p.id !== 'string' || !p.doc || !Array.isArray(p.doc.objects)) return false;
    try {
      const t = conexion.transaction('proyectos', 'readwrite');
      t.onabort = t.onerror = () => {};
      t.objectStore('proyectos').put(p);
      t.commit?.();
      return true;
    } catch (_) { return false; }
  }
  async function borra(id) {
    await inicia();
    if (modo !== 'idb') { memoria.proyectos.delete(id); return; }
    await tx('proyectos', 'readwrite', s => { s.delete(id); });
  }
  async function duplica(id, cambios = {}) {
    const p = await lee(id);
    if (!p) return null;
    const ahora = Date.now();
    const otro = { ...p, id: nuevoId(), nombre: (p.nombre || 'PIEZA') + ' · COPIA', nombrado: true, creado: ahora, cambiado: ahora, pasado: [], futuro: [], ...cambios };
    await guarda(otro);
    return otro;
  }
  // FOTOS
  async function guardaFoto(blob, id = nuevoId('f')) {
    await inicia();
    if (modo !== 'idb') memoria.fotos.set(id, blob);
    else await tx('fotos', 'readwrite', s => { s.put({ id, blob }); });
    return id;
  }
  async function foto(id) {
    if (!id) return null;
    await inicia();
    if (modo !== 'idb') return memoria.fotos.get(id) || null;
    return (await tx('fotos', 'readonly', s => s.get(id)))?.blob || null;
  }
  // La foto como imagen dibujable, decodificada y guardada por id (la misma imagen cada vez).
  function imagen(id) {
    if (!id) return Promise.resolve(null);
    let e = imagenes.get(id);
    if (!e) {
      e = { img: null };
      e.promesa = foto(id).then(async blob => {
        if (!blob || /^video\/|adobe-dng/.test(blob.type || '')) return null;   // (un fondo de video no es una imagen: lo dibuja video.js)
        const im = new Image();
        im.src = URL.createObjectURL(blob);
        await im.decode();
        im.__fotoId = id;
        e.img = im;
        registra(id, im);
        return im;
      }).catch(() => { imagenes.delete(id); return null; });
      imagenes.set(id, e);
    }
    return e.promesa;
  }
  // (Dibujo es un const global de dibujo.js: se busca por nombre, si la página lo cargó)
  function registra(id, im) {
    let D = null;
    try { D = typeof Dibujo === 'object' ? Dibujo : null; } catch (_) {}
    if (D && D.fotos) D.fotos.set(id, im);
  }
  const imagenYa = id => (id && imagenes.get(id)?.img) || null;
  // (también las de las capas: toda foto de la pieza va en una propiedad «fotoId», a cualquier profundidad)
  function fotosDe(doc) {
    const ids = new Set();
    JSON.stringify(doc || null, (k, x) => { if (k === 'fotoId' && typeof x === 'string' && x) ids.add(x); return x; });
    return [...ids];
  }
  // Las letras diferidas que usa la pieza (capas de texto y pegatinas de rótulo): se piden aquí para que la pieza no
  // se dibuje ni se saque primero con la de reserva. Cada una falla callada y a los 4 s se sigue sin ellas.
  function letrasDe(doc) {
    const T = globalThis.flipTipos, pide = [];
    if (!T || !doc) return pide;
    const familias = T.familias();
    for (const o of doc.objects || []) {
      const f = typeof o.letra === 'string' && familias.find(v => v.id === o.letra);
      if (f && f.lista === false && f.carga) pide.push(f.carga());
      let mas = null;
      try { mas = typeof Lienzo === 'object' ? Lienzo.prepara?.(o) : null; } catch {}   // (Lienzo es un `const` de su guion: no cuelga de globalThis)
      if (mas) pide.push(mas);
    }
    return pide;
  }
  async function prepara(p) {
    const letras = Promise.race([Promise.allSettled(letrasDe(p.doc)), new Promise(listo => setTimeout(listo, 4000))]);
    const [im] = await Promise.all([imagen(p.fotoId), ...fotosDe(p.doc).map(imagen), letras, typeof CrudoFilm !== 'undefined' ? CrudoFilm.prepara(p.doc) : null]);
    return { foto: im };
  }
  // Borra las fotos que ningún proyecto (ni su deshacer) usa; `usadas` agrega las de fuera (la del inicio).
  async function limpia(usadas = []) {
    await inicia();
    const quedan = new Set(usadas.filter(Boolean));
    const anota = v => { JSON.stringify(v, (k, x) => { if (k === 'fotoId' && x) quedan.add(x); return k === 'mini' ? undefined : x; }); };
    for (const p of await lista()) anota(p);
    if (modo !== 'idb') { for (const id of [...memoria.fotos.keys()]) if (!quedan.has(id)) memoria.fotos.delete(id); return; }
    const ids = await tx('fotos', 'readonly', s => s.getAllKeys());
    const sobran = ids.filter(id => !quedan.has(id));
    if (sobran.length) await tx('fotos', 'readwrite', s => { for (const id of sobran) s.delete(id); });
    return sobran.length;
  }
  return { TOPE, inicia, modo: () => modo, abreBase, lista, cuenta, lee, guarda, guardaYa, borra, duplica, nuevoId, guardaFoto, foto, imagen, imagenYa, prepara, limpia };
})();
