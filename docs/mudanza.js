// FLIP · Respaldos y mudanza entre dos ventanas.
(() => {
  'use strict';
  const DESTINO = '';
  const CASAS_VIEJAS = [];
  const VERSION = 1, APP = 'v139';
  const TROZO = 1024 * 1024, CABECERA = 36, MAX_INDICE = 16 * TROZO;
  const BASES = ['flip-carrete', 'flip-texturas', 'flip-estudio', 'flip-carpeta'];
  // Todo lo de FLIP se llama «flip…». Una dirección compartida con otras páginas (la de GitHub) guarda también
  // lo de ellas en el mismo almacén: eso ni viaja ni se acepta al restaurar.
  const DE_FLIP = /^flip/i;
  const NO_VIAJAN = new Set([
    'flip.bitacora', 'flip.captura.crf', // Gestos de diagnóstico y respuesta del sensor.
    'flip.entrada.vista', 'flip.console.tip', 'flip.stage.cleanHint', // Avisos locales.
    'flip.telemetria', 'flip.telemetria.id', 'flip.telemetria.inicio', // Consentimiento e identidad locales.
  ]);
  const utf8 = new TextEncoder(), texto = new TextDecoder('utf-8', { fatal: true });
  const MAGIC = utf8.encode('FLIP-MUDANZA');
  const json = value => utf8.encode(JSON.stringify(value));
  const leerJSON = bytes => JSON.parse(texto.decode(bytes));
  const entero = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
  const objeto = v => v && Object.getPrototypeOf(v) === Object.prototype;
  const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const dano = () => new Error('El respaldo está dañado o es incompatible.');
  function exige(condicion) { if (!condicion) throw dano(); }
  const sinCarpeta = name => name !== 'flip-carpeta';
  const tabla = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n;
  });
  function crc(bytes, valor = -1) {
    for (let i = 0; i < bytes.length; i++) valor = (valor >>> 8) ^ tabla[(valor ^ bytes[i]) & 255];
    return valor;
  }
  const suma = bytes => (crc(bytes) ^ -1) >>> 0;
  const leer = (file, inicio, fin) => file.slice(inicio, fin).arrayBuffer().then(b => new Uint8Array(b));

  function lectorDeBloques() {
    let completo, corto;
    return async function* bloques(blob) {
      let lector;
      try { lector = blob.stream().getReader({ mode: 'byob' }); } catch (_) { /* motores sin BYOB */ }
      if (!lector) {
        for (let pos = 0; pos < blob.size; pos += TROZO) yield await leer(blob, pos, pos + TROZO);
        return;
      }
      try {
        for (let pos = 0; pos < blob.size; pos += TROZO) {
          const n = Math.min(TROZO, blob.size - pos);
          let memoria = n === TROZO ? completo : corto;
          if (memoria?.byteLength !== n) memoria = new ArrayBuffer(n);
          let leido = 0;
          while (leido < n) {
            const { value } = await lector.read(new Uint8Array(memoria, leido, n - leido));
            exige(value?.length > 0);
            memoria = value.buffer;
            leido += value.length;
          }
          if (n === TROZO) completo = memoria; else corto = memoria;
          yield new Uint8Array(memoria);
        }
      } finally {
        await lector.cancel().catch(() => {});
        lector.releaseLock();
      }
    };
  }

  // El archivo temporal evita retener los bloques del carrete en el heap. WebKit antiguo
  // expone la escritura privada síncrona sólo desde un worker dedicado.
  function discoWorker() {
    let acceso;
    self.onmessage = async ({ data: { op, nombre, bytes, pos } }) => {
      try {
        if (op === 'abre') {
          const dir = await navigator.storage.getDirectory();
          acceso = await (await dir.getFileHandle(nombre, { create: true })).createSyncAccessHandle();
        } else if (op === 'escribe') {
          if (acceso.write(bytes, { at: pos }) !== bytes.length) throw Error('escritura incompleta');
        } else if (acceso) {
          acceso.close();
          acceso = null;
        }
        self.postMessage(true);
      } catch (e) { self.postMessage(e.message); }
    };
  }
  async function temporal() {
    let dir;
    try { dir = await navigator.storage?.getDirectory?.(); } catch (_) { /* almacenamiento privado indisponible */ }
    if (!dir) {
      const partes = [];
      let total = 0;
      return {
        async write(bytes, pos) {
          if (pos === 0 && total > 0) { partes[0] = bytes; return; }
          total += bytes.length;
          if (total > 24 * TROZO) throw Error('No hay espacio temporal para este respaldo.');
          partes.push(bytes.slice());
        },
        async file() { return new Blob(partes); },
        async close() { partes.length = 0; },
      };
    }
    const ahora = Date.now(), prefix = '.flip-mudanza-';
    // Retira temporales de sesiones interrumpidas. Sólo pertenecen a esta función.
    for await (const entrada of dir.keys()) {
      const vieja = /^\.flip-mudanza-(\d+)-/.exec(entrada);
      if (vieja && ahora - Number(vieja[1]) > 7 * 86400000) await dir.removeEntry(entrada).catch(() => {});
    }
    const nombre = prefix + ahora + '-' + crypto.randomUUID();
    const handle = await dir.getFileHandle(nombre, { create: true });
    let writer, worker, terminado = false;
    async function orden(op, bytes, pos) {
      return new Promise((ok, no) => {
        worker.onmessage = e => e.data === true ? ok() : no(Error(e.data));
        worker.onerror = e => no(Error(e.message));
        worker.postMessage({ op, nombre, bytes, pos }, bytes ? [bytes.buffer] : []);
      });
    }
    try {
      if (handle.createWritable) writer = await handle.createWritable();
      else {
        const url = URL.createObjectURL(new Blob(['(' + discoWorker.toString() + ')()'], { type: 'text/javascript' }));
        try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
        await orden('abre');
      }
    } catch (e) {
      worker?.terminate();
      await dir.removeEntry(nombre).catch(() => {});
      throw e;
    }
    return {
      async write(bytes, position) {
        if (writer) await writer.write({ type: 'write', position, data: bytes });
        else await orden('escribe', bytes.slice(), position);
      },
      async file() {
        if (writer) await writer.close(); else await orden('cierra');
        terminado = true;
        worker?.terminate();
        return handle.getFile();
      },
      async close() {
        if (!terminado && writer) await writer.abort().catch(() => {});
        worker?.terminate();
        await dir.removeEntry(nombre).catch(() => {});
      },
    };
  }

  // Un grafo por registro de IndexedDB. Los binarios quedan fuera del JSON, sin base64.
  const VISTAS = new Map([
    Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array, BigInt64Array, BigUint64Array, DataView, window.Float16Array,
  ].filter(Boolean).map(tipo => [tipo.name, tipo]));
  function codifica(value) {
    const nodos = [], binarios = [], vistos = new Map();
    function visita(v) {
      if (v === undefined) return ['u'];
      if (typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0))) return ['n', Object.is(v, -0) ? '-0' : String(v)];
      if (typeof v === 'bigint') return ['i', String(v)];
      if (v === null || ['boolean', 'string', 'number'].includes(typeof v)) return v;
      if (vistos.has(v)) return ['r', vistos.get(v)];
      const i = nodos.length;
      vistos.set(v, i);
      nodos.push(null);
      const binario = blob => { binarios.push(blob); return binarios.length - 1; };
      let nodo;
      if (v instanceof File) nodo = ['f', binario(v), v.type, v.name, v.lastModified];
      else if (v instanceof Blob) nodo = ['b', binario(v), v.type];
      else if (v instanceof ArrayBuffer) nodo = ['a', binario(new Blob([v]))];
      else if (ArrayBuffer.isView(v) && VISTAS.has(v.constructor.name)) nodo = ['v', v.constructor.name, visita(v.buffer), v.byteOffset, v.byteLength];
      else if (v instanceof Date) nodo = ['d', visita(v.getTime())];
      else if (v instanceof RegExp) nodo = ['e', v.source, v.flags];
      else if (v instanceof Map) nodo = ['m', Array.from(v, ([k, x]) => [visita(k), visita(x)])];
      else if (v instanceof Set) nodo = ['s', Array.from(v, visita)];
      else if (Array.isArray(v) || objeto(v) || (v && Object.getPrototypeOf(v) === null)) {
        const pares = Object.keys(v).sort().map(k => [k, visita(v[k])]);
        nodo = Array.isArray(v) ? ['l', pares, v.length] : ['o', pares];
      } else throw Error('Hay un dato guardado que esta versión no puede respaldar.');
      nodos[i] = nodo;
      return ['r', i];
    }
    const raiz = visita(value);
    return { meta: [raiz, nodos], binarios };
  }

  async function decodifica(meta, binarios, validar = false, copia = false) {
    exige(Array.isArray(meta) && meta.length === 2 && Array.isArray(meta[1]));
    const [raiz, nodos] = meta, valores = [], estados = [], usados = new Set();
    function binario(i) {
      exige(entero(i) && i < binarios.length);
      usados.add(i);
      return binarios[i];
    }
    async function materializa(blob, tipo) {
      // Una rebanada del archivo temporal puede seguir ligada a su ruta dentro de IndexedDB.
      // Materializa cada Blob desde su flujo antes de quitar el respaldo del disco.
      const dato = copia ? await new Response(blob.stream()).blob() : blob;
      return dato.slice(0, undefined, tipo);
    }
    async function visita(v) {
      if (v === null || ['boolean', 'string', 'number'].includes(typeof v)) return v;
      exige(Array.isArray(v));
      switch (v[0]) {
        case 'u': exige(v.length === 1); return undefined;
        case 'n': exige(['NaN', 'Infinity', '-Infinity', '-0'].includes(v[1])); return Number(v[1]);
        case 'i': exige(typeof v[1] === 'string' && /^-?\d+$/.test(v[1])); return BigInt(v[1]);
        case 'r': exige(entero(v[1]) && v[1] < nodos.length); return nodo(v[1]);
        default: throw dano();
      }
    }
    async function nodo(i) {
      if (estados[i]) { exige(estados[i] === 2 || valores[i] !== undefined); return valores[i]; }
      estados[i] = 1;
      const n = nodos[i];
      exige(Array.isArray(n));
      let v;
      switch (n[0]) {
        case 'b': exige(typeof n[2] === 'string'); v = await materializa(binario(n[1]), n[2]); break;
        case 'f':
          exige(typeof n[2] === 'string' && typeof n[3] === 'string' && Number.isSafeInteger(n[4]));
          v = new File([await materializa(binario(n[1]), n[2])], n[3], { type: n[2], lastModified: n[4] });
          break;
        case 'a': {
          const b = binario(n[1]);
          v = validar ? { longitud: b.size } : await b.arrayBuffer();
          break;
        }
        case 'v': {
          const tipo = VISTAS.get(n[1]), b = await visita(n[2]), paso = tipo?.BYTES_PER_ELEMENT || 1;
          exige(tipo && (validar ? entero(b?.longitud) : b instanceof ArrayBuffer) && entero(n[3]) && entero(n[4]) &&
            n[3] + n[4] <= (validar ? b.longitud : b.byteLength) && n[3] % paso === 0 && n[4] % paso === 0);
          v = validar ? null : new tipo(b, n[3], n[4] / paso);
          break;
        }
        case 'd': { const t = await visita(n[1]); exige(typeof t === 'number'); v = new Date(t); break; }
        case 'e': exige(typeof n[1] === 'string' && typeof n[2] === 'string'); v = new RegExp(n[1], n[2]); break;
        case 's':
          exige(Array.isArray(n[1]));
          v = valores[i] = new Set();
          for (const x of n[1]) v.add(await visita(x));
          break;
        case 'm':
          exige(Array.isArray(n[1]));
          v = valores[i] = new Map();
          for (const par of n[1]) { exige(Array.isArray(par) && par.length === 2); v.set(await visita(par[0]), await visita(par[1])); }
          break;
        case 'l': case 'o': {
          exige(Array.isArray(n[1]) && (n[0] === 'o' || (entero(n[2]) && n[2] <= 0xffffffff)));
          v = valores[i] = n[0] === 'l' ? new Array(n[2]) : {};
          for (const par of n[1]) {
            exige(Array.isArray(par) && par.length === 2 && typeof par[0] === 'string' && !tiene(v, par[0]));
            Object.defineProperty(v, par[0], { value: await visita(par[1]), enumerable: true, writable: true, configurable: true });
          }
          exige(n[0] === 'o' || v.length === n[2]);
          break;
        }
        default: throw dano();
      }
      estados[i] = 2;
      return valores[i] = v;
    }
    const salida = await visita(raiz);
    exige(estados.filter(x => x === 2).length === nodos.length && usados.size === binarios.length);
    return salida;
  }

  function peticion(q) {
    return new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  }
  function abrir(nombre, esquema = null) {
    return new Promise((ok, no) => {
      const q = esquema ? indexedDB.open(nombre, esquema.version) : indexedDB.open(nombre);
      let cancelada = false, ausente = false, creada = false;
      q.onblocked = () => { cancelada = true; no(Error('Cierra las otras ventanas de FLIP e inténtalo de nuevo.')); };
      q.onupgradeneeded = e => {
        if (cancelada || !esquema || e.oldVersion) {
          ausente = !esquema && !e.oldVersion;
          q.transaction.abort();
          return;
        }
        creada = true;
        for (const { nombre, clave, auto, indices } of esquema.tiendas) {
          const s = q.result.createObjectStore(nombre, { keyPath: clave, autoIncrement: auto });
          for (const i of indices) s.createIndex(i.nombre, i.clave, { unique: i.unico, multiEntry: i.multiple });
        }
      };
      q.onerror = () => ausente ? ok(null) : no(q.error);
      q.onsuccess = () => {
        const db = q.result;
        db.onversionchange = () => db.close();
        if (cancelada || (esquema && !creada)) {
          db.close();
          no(Error('La biblioteca cambió en otra ventana. Inténtalo de nuevo.'));
        } else ok(db);
      };
    });
  }
  function esquemaDe(db) {
    return { nombre: db.name, version: db.version, tiendas: Array.from(db.objectStoreNames, nombre => {
      const s = db.transaction(nombre).objectStore(nombre);
      return { nombre, clave: s.keyPath, auto: s.autoIncrement, indices: Array.from(s.indexNames, nombre => {
        const i = s.index(nombre);
        return { nombre, clave: i.keyPath, unico: i.unique, multiple: i.multiEntry };
      }) };
    }) };
  }
  async function bases() {
    const lista = typeof indexedDB.databases === 'function' ? (await indexedDB.databases()).map(db => db.name) : BASES;
    return [...new Set(lista.filter(n => typeof n === 'string' && DE_FLIP.test(n)))].sort();
  }
  async function* registros(db, nombre) {
    let rango;
    for (;;) {
      const c = await peticion(db.transaction(nombre).objectStore(nombre).openCursor(rango));
      if (!c) return;
      rango = IDBKeyRange.lowerBound(c.key, true);
      yield [c.key, c.value];
    }
  }
  function cambio(db, nombre, accion) {
    return new Promise((ok, no) => {
      const tx = db.transaction(nombre, 'readwrite');
      let q;
      tx.oncomplete = () => ok(q.result);
      tx.onabort = () => no(tx.error || Error('La escritura se interrumpió.'));
      try { q = accion(tx.objectStore(nombre)); } catch (e) { tx.abort(); no(e); }
    });
  }

  async function guardar({ tomas = false } = {}) {
    const disco = await temporal();
    const fecha = new Date().toISOString(), meta = json([APP, fecha]);
    const indice = { bases: [], piezas: [], carpeta: false };
    let pos = 0;
    const bloques = lectorDeBloques();
    async function escribe(bytes) { await disco.write(bytes, pos); pos += bytes.length; }
    async function pieza(ref, value) {
      const { meta, binarios } = codifica(value), cuerpo = json(meta);
      const entrada = { ref, pos, meta: cuerpo.length, partes: binarios.map(b => b.size), crc: 0 };
      exige(cuerpo.length <= MAX_INDICE);
      let valor = crc(cuerpo);
      await escribe(cuerpo);
      for (const blob of binarios) for await (const bytes of bloques(blob)) {
        valor = crc(bytes, valor);
        await escribe(bytes);
      }
      entrada.crc = (valor ^ -1) >>> 0;
      indice.piezas.push(entrada);
    }
    try {
      await escribe(new Uint8Array(CABECERA));
      await escribe(meta);
      const llaves = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
        .filter(key => key !== null && DE_FLIP.test(key) && !NO_VIAJAN.has(key)).sort();
      for (const key of llaves) {
        const value = localStorage.getItem(key);
        if (value !== null) await pieza([key], value);
      }
      for (const nombre of await bases()) {
        if (nombre === 'flip-carrete' && !tomas) continue;
        const db = await abrir(nombre);
        if (!db) continue;
        try {
          if (!sinCarpeta(nombre)) {
            indice.carpeta = !!(db.objectStoreNames.contains('asa') && await peticion(db.transaction('asa').objectStore('asa').count()));
            continue;
          }
          const esquema = esquemaDe(db);
          indice.bases.push(esquema);
          for (const { nombre: tienda } of esquema.tiendas) {
            for await (const fila of registros(db, tienda)) await pieza([nombre, tienda], fila);
          }
        } finally { db.close(); }
      }
      const offset = pos, bytes = json(indice), header = new Uint8Array(CABECERA), d = new DataView(header.buffer);
      exige(bytes.length <= MAX_INDICE);
      header.set(MAGIC);
      d.setUint32(12, VERSION);
      d.setUint32(16, meta.length);
      d.setFloat64(20, offset);
      d.setUint32(28, indice.piezas.length);
      d.setUint32(32, (crc(bytes, crc(meta)) ^ -1) >>> 0);
      await escribe(bytes);
      await disco.write(header, 0);
      return { archivo: await disco.file(), cerrar: disco.close };
    } catch (e) { await disco.close(); throw e; }
  }

  function validaEsquemas(lista) {
    exige(Array.isArray(lista));
    const salida = new Map();
    const validaRuta = x => typeof x === 'string' && (x === '' || x.split('.').every(s => /^[$_\p{ID_Start}][$_\u200c\u200d\p{ID_Continue}]*$/u.test(s)));
    const ruta = x => validaRuta(x) || (Array.isArray(x) && x.length > 0 && x.every(validaRuta));
    for (const base of lista) {
      exige(objeto(base) && typeof base.nombre === 'string' && DE_FLIP.test(base.nombre) && sinCarpeta(base.nombre) && entero(base.version, 1) &&
        !salida.has(base.nombre) && Array.isArray(base.tiendas));
      const tiendas = new Map();
      for (const t of base.tiendas) {
        exige(objeto(t) && typeof t.nombre === 'string' && !tiendas.has(t.nombre) &&
          (t.clave === null || ruta(t.clave)) && typeof t.auto === 'boolean' &&
          (!t.auto || (t.clave !== '' && !Array.isArray(t.clave))) && Array.isArray(t.indices));
        const indices = new Set();
        for (const i of t.indices) {
          exige(objeto(i) && typeof i.nombre === 'string' && !indices.has(i.nombre) && ruta(i.clave) &&
            typeof i.unico === 'boolean' && typeof i.multiple === 'boolean' && (!i.multiple || !Array.isArray(i.clave)));
          indices.add(i.nombre);
        }
        tiendas.set(t.nombre, t);
      }
      salida.set(base.nombre, { base, tiendas });
    }
    return salida;
  }
  function partesDe(archivo, p) {
    let pos = p.pos + p.meta;
    return p.partes.map(n => {
      const b = archivo.slice(pos, pos + n);
      pos += n;
      return b;
    });
  }
  const claveValida = clave => { IDBKeyRange.only(clave); return clave; };
  async function validar(archivo) {
    exige(archivo instanceof Blob && archivo.size >= CABECERA);
    const head = await leer(archivo, 0, CABECERA), d = new DataView(head.buffer);
    exige(MAGIC.every((b, i) => head[i] === b));
    if (d.getUint32(12) !== VERSION) throw Error('Esta versión de FLIP no puede abrir ese respaldo.');
    const inicio = CABECERA + d.getUint32(16), offset = d.getFloat64(20);
    exige(inicio <= CABECERA + 1024 && entero(offset, inicio) && offset < archivo.size && archivo.size - offset <= MAX_INDICE);
    const meta = await leer(archivo, CABECERA, inicio), indexBytes = await leer(archivo, offset, archivo.size);
    exige(((crc(indexBytes, crc(meta)) ^ -1) >>> 0) === d.getUint32(32));
    const datos = leerJSON(meta), indice = leerJSON(indexBytes);
    exige(Array.isArray(datos) && typeof datos[0] === 'string' && typeof datos[1] === 'string' &&
      Number.isFinite(Date.parse(datos[1])) && objeto(indice) && typeof indice.carpeta === 'boolean' &&
      Array.isArray(indice.piezas) && indice.piezas.length === d.getUint32(28));
    const esquemas = validaEsquemas(indice.bases), local = new Map(), filas = new Map();
    let pos = inicio;
    const bloques = lectorDeBloques();
    for (const p of indice.piezas) {
      exige(objeto(p) && p.pos === pos && entero(p.meta, 1) && p.meta <= MAX_INDICE && entero(p.crc) && p.crc <= 0xffffffff &&
        Array.isArray(p.ref) && p.ref.every(x => typeof x === 'string') && Array.isArray(p.partes) && p.partes.every(n => entero(n)));
      const finMeta = pos + p.meta, fin = p.partes.reduce((o, n) => o + n, finMeta);
      exige(entero(fin) && fin <= offset);
      const bytes = await leer(archivo, pos, finMeta);
      let valor = crc(bytes);
      for await (const tramo of bloques(archivo.slice(finMeta, fin))) valor = crc(tramo, valor);
      exige(((valor ^ -1) >>> 0) === p.crc);
      const pieza = leerJSON(bytes), binarios = partesDe(archivo, p);
      const v = await decodifica(pieza, binarios, true);
      const [nombre, tienda] = p.ref;
      if (p.ref.length === 1) {
        exige(DE_FLIP.test(nombre) && !NO_VIAJAN.has(nombre) && !local.has(nombre) && typeof v === 'string');
        local.set(nombre, v);
      } else {
        exige(p.ref.length === 2 && esquemas.get(nombre)?.tiendas.has(tienda) && Array.isArray(v) && v.length === 2 && v[0] !== undefined);
        const key = JSON.stringify(p.ref);
        if (!filas.has(key)) filas.set(key, []);
        filas.get(key).push(p);
      }
      pos = fin;
    }
    exige(pos === offset);
    return { archivo, esquemas, local, filas, carpeta: indice.carpeta };
  }
  async function leeFila(archivo, p, copia = false) {
    const fila = await decodifica(leerJSON(await leer(archivo, p.pos, p.pos + p.meta)), partesDe(archivo, p), false, copia);
    claveValida(fila[0]);
    return fila;
  }
  function rutaDe(v, ruta) {
    if (Array.isArray(ruta)) return ruta.map(k => rutaDe(v, k));
    return ruta === '' ? v : ruta.split('.').reduce((o, k) => o == null ? undefined : o[k], v);
  }
  function validaClave(s, k, v) {
    claveValida(k);
    if (s.clave !== null) exige(indexedDB.cmp(k, rutaDe(v, s.clave)) === 0);
  }

  const hex = a => Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  const digiere = async bytes => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
  async function huellaBytes(blob, bloques) {
    const huellas = [];
    for await (const tramo of bloques(blob)) huellas.push(await digiere(tramo));
    return digiere(json([blob.size, huellas]));
  }
  const comoBlob = v => v instanceof Blob ? v : (v instanceof ArrayBuffer ? new Blob([v]) : null);
  function grupoBinario(nombre, v) {
    const size = dato => dato?.size ?? dato?.byteLength ?? null;
    const toma = nombre === 'flip-carrete';
    return JSON.stringify([toma ? [v.filename, v.at, v.type] : [!!v.continua],
      size(v.blob || v.data), size(v.cruda || v.crudaData)]);
  }
  async function huella(nombre, v, bloques) {
    if (nombre === 'flip-texturas' || nombre === 'flip-carrete') {
      const principal = comoBlob(v.blob || v.data);
      if (principal) {
        const cruda = comoBlob(v.cruda || v.crudaData);
        const extra = nombre === 'flip-carrete' ? [v.filename, v.at, v.type] : [!!v.continua];
        return JSON.stringify([extra, await huellaBytes(principal, bloques), cruda ? await huellaBytes(cruda, bloques) : null]);
      }
    }
    if (nombre === 'flip-estudio' && objeto(v)) {
      const { blob, bytes, ...resto } = v;
      const fuente = comoBlob(blob || bytes);
      if (fuente) { resto.archivo = await huellaBytes(fuente, bloques); v = resto; }
    }
    const { meta, binarios } = codifica(v);
    const huellas = [];
    for (const b of binarios) huellas.push(await huellaBytes(b, bloques));
    return digiere(json([meta, huellas]));
  }

  function enOrden(value) {
    if (Array.isArray(value)) return value.map(enOrden);
    if (objeto(value)) return Object.fromEntries(Object.keys(value).sort().map(k => [k, enOrden(value[k])]));
    return value;
  }
  const ordenado = value => JSON.stringify(enOrden(value));
  function mezclarAjustes(destino, origen, fabrica) {
    if (!objeto(destino) || !objeto(origen)) return destino === undefined || ordenado(destino) === ordenado(fabrica) ? origen : destino;
    return Object.fromEntries([...new Set([...Object.keys(destino), ...Object.keys(origen)])].map(k => [
      k, !tiene(origen, k) ? destino[k] : mezclarAjustes(tiene(destino, k) ? destino[k] : undefined, origen[k], fabrica && tiene(fabrica, k) ? fabrica[k] : undefined),
    ]));
  }
  function coleccion(existentes, llegan, identidad, combinar) {
    const resultado = existentes.slice(), ids = new Set(resultado.map(v => v.id)), mapa = new Map();
    const contenidos = new Map(resultado.map((v, i) => [identidad(v), i]));
    for (const v of llegan) {
      const firma = identidad(v);
      let i = contenidos.get(firma);
      if (i !== undefined) resultado[i] = combinar(resultado[i], v);
      else {
        let id = v.id, n = 1;
        while (ids.has(id)) id = v.id + '-' + n++;
        ids.add(id);
        i = resultado.length;
        resultado.push({ ...v, id });
        contenidos.set(firma, i);
      }
      mapa.set(v.id, resultado[i].id);
    }
    return { resultado, mapa };
  }
  // El arranque persiste estas preferencias aunque la persona nunca las toque.
  const FABRICA_LOCAL = new Map([
    ['flip.piel', 'interfaz'], ['flip.paleta', 'olivo'], ['flip.rollo.grano', 'si'],
    ['flip.rollo.carcasa', 'principal'],
  ]);
  const CLON = 'flip.clon', FAVORITOS = 'flip.favoritos', TEXTURA = 'flip.texturas.elegida';
  function listaDe(raw, llave) {
    if (raw === null) return [];
    const v = JSON.parse(raw), l = llave === FAVORITOS ? v?.favs : v;
    exige(Array.isArray(l) && l.every(x => objeto(x) && typeof x.id === 'string') && new Set(l.map(x => x.id)).size === l.length);
    for (const x of l) {
      if (llave === CLON) exige(x.v === 1 && Array.isArray(x.palette));
      else exige(typeof x.family === 'string' && typeof x.variant === 'string');
    }
    if (llave === FAVORITOS) exige(!tiene(v, 'sel') || (Array.isArray(v.sel) && v.sel.every(x => typeof x === 'string')));
    return l;
  }
  function planesLocales(origen, texturas, cuenta) {
    const cambios = new Map();
    const leerLocal = k => localStorage.getItem(k);
    const pon = (k, valor) => { const antes = leerLocal(k); if (antes !== valor) cambios.set(k, { antes, valor }); };
    let idsClon = new Map();
    if (origen.has(CLON)) {
      const tienen = listaDe(leerLocal(CLON), CLON);
      const llegan = listaDe(origen.get(CLON), CLON).map(l => {
        if (l.textura && texturas.has(+l.textura.id)) return { ...l, textura: { ...l.textura, id: texturas.get(+l.textura.id) } };
        return l;
      });
      const firma = l => {
        const { id, name, named, fav, at, thumb, _tex, textura, ...revelado } = l;
        const { nombre, distancia, mano, ...aplicada } = textura || {};
        return ordenado([String(window.flipClon.pass.pack(l, true)), revelado, aplicada]);
      };
      const { resultado, mapa } = coleccion(tienen, llegan, firma, (a, b) => ({ ...a, fav: a.fav || b.fav, thumb: a.thumb || b.thumb }));
      pon(CLON, JSON.stringify(resultado));
      idsClon = mapa;
      cuenta.looks = resultado.length;
    }
    if (origen.has(FAVORITOS)) {
      const antes = leerLocal(FAVORITOS);
      const tienen = listaDe(antes, FAVORITOS), entran = listaDe(origen.get(FAVORITOS), FAVORITOS);
      const fuente = JSON.parse(origen.get(FAVORITOS)), local = JSON.parse(antes) || {};
      const llegan = entran.map(f => f.family === 'CLON' ? { ...f, variant: idsClon.get(f.variant) || f.variant } : f);
      const firma = f => {
        const { id, at, ...contenido } = f;
        return ordenado(contenido);
      };
      const { resultado, mapa } = coleccion(tienen, llegan, firma, a => a);
      const sel = [...new Set([...(local.sel || []), ...(fuente.sel || []).map(id => mapa.get(id)).filter(Boolean)])];
      pon(FAVORITOS, JSON.stringify({ ...fuente, ...local, favs: resultado, sel }));
      cuenta.favoritos = resultado.length;
    }
    for (const [key, raw] of origen) {
      if (key === CLON || key === FAVORITOS) continue;
      const actual = leerLocal(key);
      let v = raw;
      if (key === TEXTURA && texturas.has(+raw)) v = String(texturas.get(+raw));
      if (key === 'flipSettings' || key === 'flip_audio_settings') {
        const entrada = JSON.parse(raw), salida = JSON.parse(actual);
        exige(objeto(entrada));
        if (key === 'flipSettings') {
          if (entrada.camFamily === 'CLON' && idsClon.has(entrada.camVariant)) entrada.camVariant = idsClon.get(entrada.camVariant);
          const fuente = entrada.editPipeline?.source;
          if (fuente?.type === 'textura' && texturas.has(+fuente.id)) fuente.id = texturas.get(+fuente.id);
          for (const paso of entrada.editPipeline?.steps || []) {
            if (paso?.engine === 'textura' && texturas.has(+paso.params?.id)) paso.params.id = texturas.get(+paso.params.id);
          }
        }
        const fabrica = key === 'flipSettings' ? (typeof flipSettingsDeFabrica === 'undefined' ? {} : flipSettingsDeFabrica)
          : (typeof FLIP_AUDIO_DEFAULT_SETTINGS === 'undefined' ? {} : _flipSaveModeMigrate(_flipCloneSettings(FLIP_AUDIO_DEFAULT_SETTINGS)));
        v = JSON.stringify(mezclarAjustes(salida ?? undefined, entrada, fabrica));
      } else if (key === 'flip.grupos') {
        const entrada = JSON.parse(raw), salida = JSON.parse(actual);
        exige(objeto(entrada));
        for (const grupo of Object.keys(entrada)) {
          const [familia, variante] = String(entrada[grupo]).split(':');
          if (familia === 'CLON' && idsClon.has(variante)) entrada[grupo] = 'CLON:' + idsClon.get(variante);
        }
        v = JSON.stringify(mezclarAjustes(salida ?? undefined, entrada, { digital: 'DSI' }));
      } else if (actual !== null && actual !== FABRICA_LOCAL.get(key)) continue;
      pon(key, v);
    }
    return cambios;
  }

  const claveId = k => {
    if (Array.isArray(k)) return JSON.stringify(k.map(claveId));
    if (k instanceof Date) return 'fecha:' + k.getTime();
    if (k instanceof ArrayBuffer || ArrayBuffer.isView(k)) {
      const b = k instanceof ArrayBuffer ? new Uint8Array(k) : new Uint8Array(k.buffer, k.byteOffset, k.byteLength);
      return 'bytes:' + hex(b);
    }
    return typeof k + ':' + k;
  };
  function indiceClaves(i, v) {
    const llave = rutaDe(v, i.clave);
    const llaves = i.multiple && Array.isArray(llave) ? llave : [llave];
    return llaves.filter(k => { try { claveValida(k); return true; } catch (_) { return false; } });
  }
  async function planesBD(paquete, abiertas, cuenta) {
    const planes = [], texturas = new Map(), bloques = lectorDeBloques();
    const esquemas = [...paquete.esquemas.values()];
    esquemas.sort((a, b) => Number(b.base.nombre === 'flip-texturas') - Number(a.base.nombre === 'flip-texturas'));
    for (const { base, tiendas } of esquemas) {
      const nombre = base.nombre, db = await abrir(nombre), acciones = [];
      if (db) abiertas.push(db);
      const plan = { base, db, acciones };
      planes.push(plan);
      const actual = db ? validaEsquemas([esquemaDe(db)]).get(nombre).tiendas : null;
      for (const t of tiendas.values()) {
        const tienda = t.nombre, ref = JSON.stringify([nombre, tienda]);
        if (actual) {
          const destino = actual.get(tienda);
          if (!destino || ordenado([destino.clave, destino.auto]) !== ordenado([t.clave, t.auto]) ||
            t.indices.some(i => !destino.indices.some(j => ordenado(i) === ordenado(j)))) {
            throw Error('La biblioteca guardada usa otra estructura.');
          }
        }
        const esTextura = nombre === 'flip-texturas' && tienda === 'texturas';
        const esToma = nombre === 'flip-carrete' && tienda === 'tomas';
        const esEstudio = nombre === 'flip-estudio' && tienda === 'fuente';
        const coleccionada = esTextura || esToma;
        const grupos = new Map(), reservadas = new Set(), entrantes = new Set();
        function candidatos(v) {
          const grupo = grupoBinario(nombre, v);
          if (!grupos.has(grupo)) grupos.set(grupo, []);
          return grupos.get(grupo);
        }
        const unicos = (actual?.get(tienda).indices || t.indices).filter(i => i.unico).map(i => [i, new Set()]);
        const enTienda = () => db.transaction(tienda).objectStore(tienda);
        let numero = 0, total = 0;
        if (coleccionada && db) for await (const [k, v] of registros(db, tienda)) {
          candidatos(v).push({ clave: k });
          reservadas.add(claveId(k));
          if (typeof k === 'number') numero = Math.max(numero, k);
          total++;
        }
        for (const p of paquete.filas.get(ref) || []) {
          const [k, original] = await leeFila(paquete.archivo, p);
          validaClave(t, k, original);
          const nuevoId = esEstudio && k === 'fondo' && texturas.get(+original?.id);
          const v = nuevoId ? { ...original, id: nuevoId } : original;
          const id = claveId(k);
          exige(!entrantes.has(id));
          entrantes.add(id);
          let clave = k;
          if (coleccionada) {
            exige(entero(k, 1) && objeto(v));
            const grupo = candidatos(v);
            const firma = grupo.length ? await huella(nombre, v, bloques) : null;
            let igual;
            for (const candidato of grupo) {
              if (candidato.firma == null) {
                const previo = candidato.pieza ? (await leeFila(paquete.archivo, candidato.pieza))[1]
                  : await peticion(enTienda().get(candidato.clave));
                candidato.firma = await huella(nombre, previo, bloques);
              }
              if (firma === candidato.firma) { igual = candidato.clave; break; }
            }
            if (igual !== undefined) {
              if (esTextura) texturas.set(k, igual);
              continue;
            }
            if (reservadas.has(id)) {
              do { numero++; } while (reservadas.has(claveId(numero)));
              clave = numero;
            }
            reservadas.add(claveId(clave));
            grupo.push({ clave, firma, pieza: p });
            if (esTextura) texturas.set(k, clave);
            total++;
          } else if (db && await peticion(enTienda().getKey(k)) !== undefined) {
            const previo = await peticion(enTienda().get(k));
            const firma = await huella(nombre, v, bloques);
            if (firma === await huella(nombre, previo, bloques)) continue;
            if (!esEstudio || t.clave !== null) throw Error('Ya hay un dato distinto con la misma clave en ' + nombre + '.');
            clave = 'mudanza:' + claveId(k) + ':' + firma;
            if (await peticion(enTienda().getKey(clave)) !== undefined) continue;
          }
          const valor = coleccionada && clave !== k ? { ...v, id: clave } : v;
          for (const [i, vistas] of unicos) {
            const llaves = new Map(indiceClaves(i, valor).map(k => [claveId(k), k]));
            for (const [sig, llave] of llaves) {
              if (vistas.has(sig) || (db && await peticion(enTienda().index(i.nombre).getKey(llave)) !== undefined)) {
                throw Error('Ya hay un dato distinto con el mismo índice en ' + nombre + '.');
              }
              vistas.add(sig);
            }
          }
          acciones.push({ t, p, clave, nuevoId: coleccionada && clave !== k ? clave : nuevoId });
        }
        if (esTextura) cuenta.texturas = total;
        if (esToma) cuenta.tomas = total;
      }
    }
    return { planes, texturas };
  }

  // Algunos almacenes de Safari sólo aceptan los bytes. Estas tres bibliotecas ya saben leer ambas formas.
  async function guardaFila(db, t, clave, v) {
    const agrega = valor => cambio(db, t.nombre, s => t.clave === null ? s.add(valor, clave) : s.add(valor));
    try { await agrega(v); }
    catch (e) {
      if (e.name !== 'UnknownError' || !objeto(v)) throw e;
      if (db.name === 'flip-estudio' && t.nombre === 'fuente' && v.blob instanceof Blob) {
        const { blob, ...resto } = v;
        await agrega({ ...resto, bytes: await blob.arrayBuffer() });
      } else if ((db.name === 'flip-texturas' && t.nombre === 'texturas') || (db.name === 'flip-carrete' && t.nombre === 'tomas')) {
        if (!(v.blob instanceof Blob) && !(v.cruda instanceof Blob)) throw e;
        const bytes = { ...v };
        if (v.blob instanceof Blob) { bytes.data = await v.blob.arrayBuffer(); bytes.blob = null; }
        if (v.cruda instanceof Blob) { bytes.crudaData = await v.cruda.arrayBuffer(); bytes.cruda = null; }
        await agrega(bytes);
      } else throw e;
    }
  }

  async function aplica(paquete) {
    const abiertas = [], nuevas = [], agregados = [], locales = [];
    const cuenta = { looks: 0, favoritos: 0, texturas: 0, tomas: 0, carpeta: paquete.carpeta };
    try {
      const { planes, texturas } = await planesBD(paquete, abiertas, cuenta);
      const cambios = planesLocales(paquete.local, texturas, cuenta);
      for (const plan of planes) {
        if (!plan.db) {
          plan.db = await abrir(plan.base.nombre, plan.base);
          abiertas.push(plan.db);
          nuevas.push(plan.db);
        }
        for (const { t, p, clave, nuevoId } of plan.acciones) {
          const [, original] = await leeFila(paquete.archivo, p, true);
          const v = nuevoId ? { ...original, id: nuevoId } : original;
          await guardaFila(plan.db, t, clave, v);
          agregados.push([plan.db, t.nombre, clave]);
        }
      }
      for (const [k, { antes }] of cambios) if (localStorage.getItem(k) !== antes) throw Error('Los ajustes cambiaron en otra ventana. Inténtalo de nuevo.');
      for (const [k, { antes, valor }] of cambios) {
        localStorage.setItem(k, valor);
        locales.push([k, antes]);
      }
      return cuenta;
    } catch (error) {
      let fallo = false;
      for (const [k, antes] of locales.reverse()) {
        try { if (antes === null) localStorage.removeItem(k); else localStorage.setItem(k, antes); }
        catch (_) { fallo = true; }
      }
      for (const [db, tienda, clave] of agregados.reverse()) {
        if (!nuevas.includes(db)) try { await cambio(db, tienda, s => s.delete(clave)); } catch (_) { fallo = true; }
      }
      for (const db of nuevas.reverse()) {
        const nombre = db.name;
        db.close();
        try {
          const q = indexedDB.deleteDatabase(nombre);
          const terminado = peticion(q);
          await Promise.race([terminado, new Promise((_, no) => { q.onblocked = () => no(Error('bloqueada')); })]);
        } catch (_) { fallo = true; }
      }
      if (fallo) throw Error('La restauración se interrumpió. Revisa tus cosas antes de volver a intentarlo.');
      throw error;
    } finally { for (const db of abiertas) db.close(); }
  }
  async function abrirRespaldo(archivo) {
    let paquete;
    try { paquete = await validar(archivo); }
    catch (e) {
      if (e.message === 'Esta versión de FLIP no puede abrir ese respaldo.') throw e;
      throw dano();
    }
    if (navigator.locks) return navigator.locks.request('flip-mudanza-restaurar', () => aplica(paquete));
    return aplica(paquete);
  }
  async function pesoTomas() {
    const db = await abrir('flip-carrete');
    let bytes = 0;
    if (db) {
      try {
        if (db.objectStoreNames.contains('tomas')) for await (const [, v] of registros(db, 'tomas')) {
          bytes += v.size || v.blob?.size || v.data?.byteLength || 0;
        }
      } finally { db.close(); }
    }
    return bytes;
  }

  const PROTO = 'FLIP-MUDANZA/1', LIMITE = 10000;
  const destino = DESTINO ? new URL(DESTINO) : null;
  const casas = new Set(CASAS_VIEJAS);
  const estaEsNueva = destino && location.origin === destino.origin;
  const estaEsVieja = destino && casas.has(location.origin) && !estaEsNueva;
  const conversacion = (ventana, origin, tipo, id, extra, buffers) =>
    ventana.postMessage({ protocolo: PROTO, tipo, id, ...extra }, origin, buffers || []);

  function envia(ventana, tomas, muestra) {
    return new Promise((ok, no) => {
      let espera = null;
      function aguarda(tipo, ms, num) {
        return new Promise((res, rej) => {
          const timer = setTimeout(() => { espera = null; rej(Error('La otra ventana dejó de responder.')); }, ms);
          espera = { tipo, num, res, rej, timer };
        });
      }
      function recibe(e) {
        const d = e.data, w = espera;
        if (!w || e.origin !== destino.origin || e.source !== ventana || d?.protocolo !== PROTO ||
          (id ? d.id !== id : typeof d.id !== 'string')) return;
        if (d.tipo === 'error' || (d.tipo === w.tipo && d.num === w.num)) {
          clearTimeout(w.timer);
          espera = null;
          if (d.tipo === 'error') w.rej(Error('La otra ventana no pudo restaurar.')); else w.res(d);
        }
      }
      let id = '';
      async function manda(tipo, extra, respuesta, plazo, num, buffers) {
        const confirmado = aguarda(respuesta, plazo, num);
        conversacion(ventana, destino.origin, tipo, id, extra, buffers);
        return confirmado;
      }
      async function transferencia() {
        addEventListener('message', recibe);
        let respaldo;
        try {
          id = (await aguarda('lista', LIMITE)).id;
          muestra('Preparando tus cosas…');
          respaldo = await guardar({ tomas });
          const { archivo } = respaldo;
          await manda('inicio', { bytes: archivo.size }, 'recibido', LIMITE, -1);
          muestra('Enviando tus cosas…');
          for (let i = 0, num = 0; i < archivo.size; i += TROZO, num++) {
            const buffer = await archivo.slice(i, i + TROZO).arrayBuffer();
            await manda('parte', { num, buffer }, 'recibido', LIMITE, num, [buffer]);
          }
          return (await manda('fin', {}, 'recuento', 180000)).cuenta;
        } catch (e) {
          if (id && !ventana.closed) conversacion(ventana, destino.origin, 'cancelar', id);
          throw e;
        } finally {
          if (espera) clearTimeout(espera.timer);
          removeEventListener('message', recibe);
          await respaldo?.cerrar();
        }
      }
      transferencia().then(ok, no);
    });
  }

  function recibeVentana(ventana, interfaz) {
    const id = crypto.randomUUID();
    let estado = null, ocupado = false, caduca = null, terminada = false;
    async function cierra() {
      terminada = true;
      clearTimeout(caduca);
      removeEventListener('message', recibe);
      await estado?.disco?.close();
    }
    function vence(ms) {
      clearTimeout(caduca);
      caduca = setTimeout(async () => {
        await cierra();
        if (estado) interfaz.fallo('La mudanza se interrumpió. Abre un respaldo.');
      }, ms);
    }
    async function recibe(e) {
      const d = e.data;
      if (terminada || ocupado || e.source !== ventana || !casas.has(e.origin) || d?.protocolo !== PROTO ||
        d.id !== id || (estado && estado.origin !== e.origin)) return;
      ocupado = true;
      const contesta = (tipo, extra) => conversacion(ventana, e.origin, tipo, id, extra);
      try {
        if (d.tipo === 'cancelar') {
          await cierra();
          if (estado) interfaz.fallo('La mudanza se interrumpió. Abre un respaldo.');
        } else if (!estado && d.tipo === 'inicio' && entero(d.bytes, CABECERA)) {
          interfaz.recibiendo();
          estado = { origin: e.origin, disco: await temporal(), bytes: d.bytes, pos: 0, num: 0 };
          contesta('recibido', { num: -1 });
          vence(30000);
        } else if (estado && d.tipo === 'parte') {
          const { disco, pos, bytes, num } = estado;
          exige(d.num === num && d.buffer instanceof ArrayBuffer && d.buffer.byteLength === Math.min(TROZO, bytes - pos) && pos < bytes);
          const b = new Uint8Array(d.buffer);
          await disco.write(b, pos);
          estado.pos += b.length;
          estado.num++;
          contesta('recibido', { num });
          vence(30000);
        } else if (estado && d.tipo === 'fin') {
          clearTimeout(caduca);
          exige(estado.pos === estado.bytes);
          const cuenta = await abrirRespaldo(await estado.disco.file());
          interfaz.listo(cuenta);
          contesta('recuento', { cuenta });
          await cierra();
        }
      } catch (error) {
        interfaz.fallo('No se pudo completar la mudanza. Abre un respaldo.');
        contesta('error');
        await cierra();
      } finally { ocupado = false; }
    }
    addEventListener('message', recibe);
    for (const origin of casas) conversacion(ventana, origin, 'lista', id);
    vence(180000);
  }

  function fechaLocal() {
    const hoy = new Date(), dos = n => String(n).padStart(2, '0');
    return hoy.getFullYear() + '-' + dos(hoy.getMonth() + 1) + '-' + dos(hoy.getDate());
  }
  function recuento(c) {
    const n = (valor, uno, varios) => valor + ' ' + (valor === 1 ? uno : varios);
    const items = [n(c.looks, 'look', 'looks'), n(c.favoritos, 'favorito', 'favoritos'), n(c.texturas, 'textura', 'texturas'), n(c.tomas, 'toma', 'tomas')];
    return items.join(', ') + '.' + (c.carpeta ? ' Vuelve a elegir la carpeta de tus tomas.' : '');
  }
  const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const $ = id => document.getElementById(id);
  function monta() {
    const panel = $('mudanzaPanel');
    if (!panel) return;
    const abrirPanel = $('mudanzaAbrir'), guardarBoton = $('mudanzaGuardar'), archivoBoton = $('mudanzaArchivo');
    const input = $('mudanzaInput'), tomas = $('mudanzaTomas'), peso = $('mudanzaPeso'), estado = $('mudanzaEstado');
    const mudar = $('mudanzaMudar'), ir = $('mudanzaIr'), cerrar = $('mudanzaCerrar');
    let preparado = null, ocupado = false, restaurado = false, descargar;
    const texto = s => { estado.textContent = s; };
    function bloquea(valor) {
      ocupado = valor;
      for (const b of [guardarBoton, archivoBoton, mudar, tomas, cerrar]) b.disabled = valor;
    }
    function abre() {
      if (!panel.open) panel.showModal();
    }
    function muestra() {
      abre();
      pesoTomas().then(bytes => { peso.textContent = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(bytes / 1048576) + ' MB'; })
        .catch(() => { peso.textContent = 'peso no disponible'; });
    }
    abrirPanel.onclick = muestra;
    const telePanel = $('telePanel');
    if (telePanel && $('teleAbrir')) {
      abrirPanel.hidden = true;
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Respaldo';
      b.onclick = () => { telePanel.close(); muestra(); };
      telePanel.append(b);
    }

    function limpiaDescarga() {
      if (!descargar) return;
      URL.revokeObjectURL(descargar.url);
      descargar.preparado.cerrar();
      descargar = null;
    }
    addEventListener('pagehide', limpiaDescarga);
    async function entregar() {
      const { archivo, cerrar: suelta, nombre } = preparado;
      const file = new File([archivo], nombre, { type: 'application/octet-stream' });
      if (esIOS && navigator.canShare?.({ files: [file] })) {
        if (navigator.userActivation && !navigator.userActivation.isActive) {
          guardarBoton.textContent = 'Compartir respaldo';
          texto('');
          return;
        }
        try {
          const share = navigator.share({ files: [file] });
          if (!share) throw Error('La hoja de compartir no abrió.');
          await share;
          await suelta();
          preparado = null;
          guardarBoton.textContent = 'Guardar mis cosas';
          texto('');
        } catch (e) {
          if (e.name !== 'AbortError') texto('Toca Compartir respaldo de nuevo.');
          guardarBoton.textContent = 'Compartir respaldo';
        }
        return;
      }
      limpiaDescarga();
      const url = URL.createObjectURL(file), a = document.createElement('a');
      descargar = { url, preparado };
      preparado = null;
      a.href = url;
      a.download = nombre;
      document.body.append(a);
      a.click();
      a.remove();
      texto('');
    }
    guardarBoton.onclick = async () => {
      bloquea(true);
      try {
        if (!preparado) {
          texto('Preparando tu respaldo…');
          preparado = { ...await guardar({ tomas: tomas.checked }), nombre: 'flip-respaldo-' + fechaLocal() + '.flip' };
        }
        await entregar();
      } catch (_) { texto('No se pudo guardar el respaldo. Revisa el espacio disponible.'); }
      finally { bloquea(false); }
    };
    tomas.onchange = async () => {
      await preparado?.cerrar();
      preparado = null;
      guardarBoton.textContent = 'Guardar mis cosas';
    };
    archivoBoton.onclick = () => input.click();
    function listo(cuenta) {
      restaurado = true;
      texto(recuento(cuenta));
      for (const b of [guardarBoton, archivoBoton, mudar, tomas]) b.disabled = true;
      cerrar.disabled = false;
      cerrar.textContent = 'Recargar FLIP';
    }
    function fallo(mensaje) { bloquea(false); texto(mensaje); }
    input.onchange = async () => {
      const file = input.files[0];
      input.value = '';
      if (!file || ocupado) return;
      bloquea(true);
      texto('Revisando tu respaldo…');
      try { listo(await abrirRespaldo(file)); }
      catch (e) {
        const aviso = ['El respaldo está dañado o es incompatible.', 'Esta versión de FLIP no puede abrir ese respaldo.'];
        if (aviso.includes(e.message)) fallo(e.message + ' Tus cosas siguen aquí.');
        else fallo(e.name === 'DataError' ? 'El respaldo no es compatible. Tus cosas siguen aquí.' : 'No se pudo restaurar el respaldo. Revisa tus cosas.');
      }
    };
    cerrar.onclick = () => {
      if (restaurado) { if (location.hash === '#mudanza') history.replaceState(null, '', location.pathname + location.search); location.reload(); }
      else panel.close();
    };
    panel.addEventListener('cancel', e => { if (ocupado || restaurado) e.preventDefault(); });
    panel.addEventListener('close', () => {
      preparado?.cerrar();
      preparado = null;
      guardarBoton.textContent = 'Guardar mis cosas';
    });
    if (estaEsVieja) {
      mudar.hidden = false;
      mudar.textContent = 'Mudarme a ' + destino.hostname;
      mudar.onclick = async () => {
        ir.hidden = true;
        let ventana;
        try { ventana = window.open(destino.href.replace(/#.*$/, '') + '#mudanza', '_blank'); } catch (_) { /* ventana bloqueada */ }
        const otroCamino = 'No se abrió la mudanza. Guarda un respaldo.';
        if (!ventana) { fallo(otroCamino); return; }
        bloquea(true);
        texto('Conectando con la otra ventana…');
        try {
          const cuenta = await envia(ventana, tomas.checked, texto);
          fallo(recuento(cuenta));
          ir.href = destino.href;
          ir.hidden = false;
        } catch (_) { fallo(otroCamino); }
      };
    }
    if (estaEsNueva && opener && location.hash === '#mudanza') recibeVentana(opener, {
      recibiendo() { abre(); bloquea(true); texto('Recibiendo tus cosas…'); },
      listo, fallo,
    });
  }
  window.flipMudanza = { guardar, abrir: abrirRespaldo, pesoTomas };
  monta();
})();
