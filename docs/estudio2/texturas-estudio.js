'use strict';
// LAS TEXTURAS DEL ESCÁNER EN ESTUDIO (ESTUDIO único · pieza C). La biblioteca que guarda el ESCÁNER de la app
// (IndexedDB «flip-texturas», docs/texturas.js) aquí solo se LEE: nunca se escribe ni se crea. Tres usos:
//   · FONDO: FONDO › TEXTURA (cada ficha es la pieza con esa textura de fondo) y la entrada por contrato
//     {que:'textura', id} (Fondo.textura). Una textura REPETIDA llena el cuadro en mosaico (ESCALA cambia la tesela);
//     una PÁGINA entra como foto (encuadrable, como FONDO › FOTO). El fondo es una imagen de flip-estudio2/fotos —se
//     copia el archivo—: la pieza se redibuja igual aunque la textura se borre del ESCÁNER. Campos AÑADIDOS en `fondo`
//     (sin ellos, como siempre): `mosaico` (true: repetida; la tesela mide 0,17 × escala del lado corto) y `textura`
//     ({id, nombre}: de dónde vino).
//   · CAPA: la fila TEXTURAS de la hoja de FOTO (Lienzo.bandeja().registraFuente): entra como una foto recortable.
//   · PINCEL: la punta TEXTURA (pincel.js la enseña si hay texturas) pinta con la textura elegida en PINCEL › TEXTURA;
//     cada trazo guarda el `fotoId` de su copia, así que se redibuja igual después.
// Sin texturas guardadas nada de esto aparece: ni pestaña, ni fila, ni punta.
const Texturas = (() => {
  const P = flipProyectos, D = Dibujo, BASE = 'flip-texturas', ALMACEN = 'texturas';
  let tarjetas = [], leidas = false, conFuente = false;
  // ── LA BIBLIOTECA (solo lectura) ──────────────────────────────────────────────────────────────────────────────
  async function existe() { try { if (indexedDB.databases) return (await indexedDB.databases()).some(b => b.name === BASE); } catch (_) {} return true; }
  function abre() {
    return new Promise(ok => {
      let r;try { r = indexedDB.open(BASE); } catch (_) { ok(null);return; }
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (_) {} };   // (no existía: no se crea)
      r.onsuccess = () => { const db = r.result;if (db.objectStoreNames.contains(ALMACEN)) ok(db);else { db.close();ok(null); } };
      r.onerror = () => ok(null);r.onblocked = () => ok(null);
    });
  }
  const pide = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result);r.onerror = () => no(r.error); });
  async function conBase(fn) {
    if (!(await existe())) return null;
    const db = await abre();if (!db) return null;
    try { return await fn(db.transaction(ALMACEN, 'readonly').objectStore(ALMACEN)); } catch (_) { return null; } finally { db.close(); }
  }
  const blobDe = (b, data, tipo) => b || (data ? new Blob([data], { type: tipo || 'image/png' }) : null);
  async function lee() {
    const filas = await conBase(s => pide(s.getAll())) || [];
    tarjetas = filas.filter(r => r && r.id != null).map(r => ({ id: +r.id, nombre: String(r.nombre || 'TEXTURA').toLocaleUpperCase('es').slice(0, 24), w: r.w || 0, h: r.h || 0, continua: !!r.continua, thumb: typeof r.thumb === 'string' ? r.thumb : '' })).sort((a, b) => b.id - a.id);
    leidas = true;
    if (tarjetas.length && !conFuente) {
      conFuente = true;
      Lienzo.bandeja()?.registraFuente({ id: 'texturas', nombre: 'TEXTURAS', lista: async () => Banda.modo() === 'fondo' ? [] : tarjetas.map(t => ({ id: String(t.id), nombre: t.nombre, pinta: c => pintaMini(c, t), blob: () => archivo(t.id) })) });
    }
    return tarjetas;
  }
  // El archivo de una textura: la tesela de una repetida; el recorte tal cual de una página.
  async function archivo(id) {
    const r = await conBase(s => pide(s.get(+id)));if (!r) return null;
    return r.continua ? blobDe(r.blob, r.data, r.type) : blobDe(r.cruda, r.crudaData, r.crudaType) || blobDe(r.blob, r.data, r.type);
  }
  // La copia en flip-estudio2/fotos (una por textura en esta visita), ya decodificada para dibujarse.
  const copias = new Map();
  function copia(id) {
    let p = copias.get(+id);
    if (!p) {
      p = (async () => { const b = await archivo(id);if (!b) throw new Error('sin textura');const f = await P.guardaFoto(b);if (!(await P.imagen(f))) throw new Error('no se lee');return f; })();
      copias.set(+id, p);p.catch(() => copias.delete(+id));
    }
    return p;
  }
  const tarjeta = async id => tarjetas.find(t => t.id === +id) || (await lee()).find(t => t.id === +id) || null;
  // Las miniaturas que guardó el ESCÁNER (160 px), decodificadas una vez; también como foto de Dibujo ('txm:<id>')
  // para dibujar la pieza con esa textura en una ficha.
  const minis = new Map();
  function mini(t) {
    let p = minis.get(t.id);
    if (!p) {
      p = new Promise(ok => { if (!t.thumb) { ok(null);return; } const im = new Image();im.onload = () => ok(im);im.onerror = () => ok(null);im.src = t.thumb; });
      p.then(im => { if (im) D.fotos.set('txm:' + t.id, im); });minis.set(t.id, p);
    }
    return p;
  }
  const yaMini = t => D.fotos.get('txm:' + t.id) || null;
  const estilo = n => getComputedStyle(document.body).getPropertyValue(n).trim();
  // La miniatura sola: la repetida en mosaico (se ve que se repite), la página entera.
  function pintaMini(c, t) {
    const g = c.getContext('2d');g.setTransform(1, 0, 0, 1, 0, 0);g.fillStyle = estilo('--key') || '#2d3324';g.fillRect(0, 0, c.width, c.height);
    const pon = im => {
      if (!im) return;g.setTransform(1, 0, 0, 1, 0, 0);
      if (t.continua) { const k = Math.min(c.width, c.height) * .5 / Math.max(im.width, im.height), p = g.createPattern(im, 'repeat');p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));g.fillStyle = p;g.fillRect(0, 0, c.width, c.height); }
      else { const k = Math.max(c.width / im.width, c.height / im.height);g.drawImage(im, (c.width - im.width * k) / 2, (c.height - im.height * k) / 2, im.width * k, im.height * k); }
    };
    const im = yaMini(t);if (im) pon(im);else mini(t).then(pon);
  }
  // ── EL FONDO ───────────────────────────────────────────────────────────────────────────────────────────────────
  const fondoDe = (t, fotoId) => t.continua ? { tipo: 'imagen', fotoId, x: .5, y: .5, escala: 2, mosaico: true, textura: { id: t.id, nombre: t.nombre } }
    : { tipo: 'imagen', fotoId, x: .5, y: .5, escala: 1, textura: { id: t.id, nombre: t.nombre } };
  // nuevo: el proyecto recién creado por la entrada (sin paso de deshacer; una página toma el formato más cercano y el
  // proyecto se llama como la textura).
  async function ponFondo(id, { nuevo = false } = {}) {
    const t = await tarjeta(id);
    if (!t) { status('NO SE ENCONTRÓ LA TEXTURA');return false; }
    let fotoId;try { fotoId = await copia(t.id); } catch (err) { console.error(err);status('NO SE PUDO ABRIR LA TEXTURA');return false; }
    if (state.view !== 'editor' || !state.doc) return false;
    const d = state.doc;if (!nuevo) checkpoint();
    d.fondo = fondoDe(t, fotoId);
    if (nuevo) {
      const im = D.imagen(fotoId);
      if (im && !t.continua) { const a = (im.naturalWidth || 1) / (im.naturalHeight || 1);d.format = [0, 1, 2, 3].reduce((m, i) => Math.abs(Math.log(D.formats[i][2] / a)) < Math.abs(Math.log(D.formats[m][2] / a)) ? i : m, 0); }
      const r = { ...registroDe(state), nombre: t.nombre, nombrado: true };proyectos.set(r.id, r);sucio = true;
    }
    editorDirty = true;saved();resizeArt();info();drawRail();
    if (nuevo) await persiste();
    return true;
  }
  // El mosaico (lo pide dibujo.js para un fondo con `mosaico`): la tesela repetida, una centrada en el cuadro.
  D.mosaico = (c, f, im, w, h) => {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;if (!iw || !ih) return false;
    const p = c.createPattern(im, 'repeat');if (!p) return false;
    const k = .17 * D.clamp(f.escala || 2, 1, 6) * Math.min(w, h) / Math.max(iw, ih);
    p.setTransform(new DOMMatrix([k, 0, 0, k, w / 2 - iw * k / 2, h / 2 - ih * k / 2]));
    c.save();c.fillStyle = p;c.fillRect(0, 0, w, h);c.restore();return true;
  };
  globalThis.Fondo = Object.assign(globalThis.Fondo || {}, { textura: id => ponFondo(id, { nuevo: true }) });
  Banda.registraIcono('textura', '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10c2.7-1.8 5.3 1.8 8 0s5.3 1.8 8 0M4 15.5c2.7-1.8 5.3 1.8 8 0s5.3 1.8 8 0"/>');
  // FONDO › TEXTURA: cada ficha, la pieza con esa textura de fondo (con la miniatura del ESCÁNER); ESCALA, la tesela.
  function fichaFondo(c, t) {
    if (!yaMini(t)) { const g = c.getContext('2d');g.fillStyle = estilo('--key') || '#2d3324';g.fillRect(0, 0, c.width, c.height);return mini(t); }
    Fichas.pieza(c, v => { v.fondo = fondoDe(t, 'txm:' + t.id);v.fondo.escala = t.continua ? 2 : 1; });
  }
  Banda.registraPestana({ id: 'textura', donde: 'fondo', crea: (o, A) => !tarjetas.length ? null : { id: 'textura', nombre: 'TEXTURA', icono: 'textura', spec: () => {
    const d = state.doc, f = A.firmaPieza(), act = d.fondo?.tipo === 'imagen' && d.fondo.textura ? 't' + d.fondo.textura.id : null;
    return { clave: 'fondo-textura', prop: null, titulo: 'TEXTURA', opciones: tarjetas.map(t => ({ id: 't' + t.id, nombre: t.nombre })), actual: act, sinPaso: true, repite: true,
      aplica: id => { ponFondo(+id.slice(1)); },
      sello: id => 'TX|' + id + '|' + f,
      pinta: id => c => fichaFondo(c, tarjetas.find(t => 't' + t.id === id)),
      extra: () => d.fondo?.mosaico ? [A.tecla('escala', { icono: 'tamano', desc: 'Tamaño de la tesela del mosaico', fn: () => A.abreSub('escala-fondo') })] : [] };
  } } });
  // ── EL PINCEL ──────────────────────────────────────────────────────────────────────────────────────────────────
  const Trazo = Lienzo.tipo('trazo');
  let elegida = null;   // {id, fotoId}: la textura del pincel en esta visita
  async function paraPincel(id, poner) {
    try {
      const fotoId = await copia(id);elegida = { id: +id, fotoId };
      const s = Trazo?.sesion?.();
      if (poner && s) { s.punta = 'textura';if (s.capa) { s.capa.punta = 'textura';if (!s.vivo) Lienzo.api.guarda(); } }
      // (las fichas de PUNTA no se enteran solas: su sello no lleva la textura)
      for (const c of document.querySelectorAll('.ficha[data-k=op-textura] canvas')) { c.__sello = null;if (c.__pinta) Fichas.pide(c, c.__quiere, c.__pinta); }
      editorDirty = true;drawRail();
    } catch (err) { console.error(err);status('NO SE PUDO ABRIR LA TEXTURA'); }
  }
  if (Trazo?.textura) Object.assign(Trazo.textura, {
    hay: () => tarjetas.length > 0,
    patron(ctx, trazo) {
      const id = trazo.fotoId || elegida?.fotoId, im = id && D.imagen(id);if (!im) return null;
      const p = ctx.createPattern(im, 'repeat');if (!p) return null;
      const k = 110 / Math.max(im.naturalWidth || im.width, im.naturalHeight || im.height);p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));return p;
    },
    dato: () => elegida?.fotoId ? { fotoId: elegida.fotoId } : null,
  });
  // (la muestra de una textura del pincel: un trazo ancho de esa textura)
  function fichaPincel(c, t) {
    const g = c.getContext('2d'), W = c.width, H = c.height;g.setTransform(1, 0, 0, 1, 0, 0);g.fillStyle = estilo('--key') || '#2d3324';g.fillRect(0, 0, W, H);
    const im = yaMini(t);if (!im) return mini(t);
    const p = g.createPattern(im, 'repeat'), k = H * .7 / Math.max(im.width, im.height);p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    g.strokeStyle = p;g.lineWidth = H * .36;g.lineCap = 'round';g.beginPath();g.moveTo(W * .18, H * .62);g.bezierCurveTo(W * .38, H * .1, W * .6, H * .95, W * .82, H * .38);g.stroke();
  }
  Banda.registraPestana({ id: 'textura-pincel', donde: 'modulo:pincel', crea: () => {
    if (!tarjetas.length || !Trazo?.textura) return null;
    if (!elegida) paraPincel(tarjetas[0].id, false);
    return { id: 'textura', nombre: 'TEXTURA', icono: 'textura', spec: () => ({
      clave: 'pincel-textura', prop: null, titulo: 'TEXTURA DEL PINCEL', sinPaso: true, repite: true,
      opciones: tarjetas.map(t => ({ id: 't' + t.id, nombre: t.nombre })),
      actual: Trazo.sesion?.()?.punta === 'textura' && elegida ? 't' + elegida.id : null,
      aplica: id => { paraPincel(+id.slice(1), true); },
      sello: id => 'TP|' + id, pinta: id => c => fichaPincel(c, tarjetas.find(t => 't' + t.id === id)),
    }) };
  } });
  // (la lista se lee al arrancar, después del primer cuadro: sin texturas, nada cambia)
  setTimeout(() => { lee().then(l => { if (l.length && state?.view === 'editor') drawRail(); }).catch(() => {}); }, 0);
  return { lee, lista: () => tarjetas, leidas: () => leidas, ponFondo, copia, archivo };
})();
