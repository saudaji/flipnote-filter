'use strict';
// FLIP · la mudanza de CAPAS a ESTUDIO (estudio-uno, CONTRATO §4 y §7). CAPAS ya no tiene puerta: lo que alguien dejó
// armado ahí se vuelve, UNA vez, un proyecto «CAPAS (anterior)» de ESTUDIO (IndexedDB flip-estudio2), y se marca
// localStorage['flip.capas.migrado'] = {v:1, t, id} (id null si no había nada que mudar). Llega a demanda, en reposo
// después del arranque (index.html solo mira la marca). Las llaves de CAPAS —flipSettings.editPipeline, flip.trazo,
// flip-estudio › fuente y flip.capas.identidad— solo se leen: nunca se tocan.
//
// Qué se vuelve qué (el cuadro de CAPAS —su formato y el encuadre de la foto— se cubre en el formato de ESTUDIO más
// cercano, centrado, como hace la página con una foto; las capas van en el mismo orden, de abajo arriba):
//   · fuente foto → fondo imagen (el archivo tal cual; con encuadre o con pasos sin par, el cuadro ya compuesto)
//   · fuente video → fondo imagen con medio:'video' (el archivo tal cual; sus pasos sin par no se aplanan)
//   · fuente cámara, micrófono, SONO, ESCENAS → fondo liso negro; color → fondo liso de ese color
//   · fuente textura → fondo imagen con la textura a la medida del cuadro
//   · TEXTO → capa texto (CONTRATO §8: su letra por id, contorno, placa, sombra, doble y lo demás en `deCapas`)
//   · DIBUJO (y VENTANA) → capa imagen PNG transparente, a la medida del cuadro
//   · ETIQUETA → capa estampilla (e = sus ajustes de ETIQUETA); la mesa negra, una forma negra a sangre debajo
//   · TEXTURA → capa imagen (la tesela, con su fuerza de opacidad); la de fondo a sangre, el fondo
//   · IDENTIDAD → capa imagen con su dibujo (el proyecto, además, sigue en MIS PROYECTOS)
//   · FILTRO, GLITCH, ASCII, FLOW: sobre una foto, aplanados en el fondo con el motor de siempre (fuera de pantalla);
//     sobre video, cámara o sonido, se omiten (no hay imagen fija que aplanar)
//   · capa apagada → oculta (las aplanadas apagadas no se aplican)
// Fotos y proyecto se escriben en UNA transacción: si algo falla no queda nada (ni marca: se reintenta en el
// siguiente arranque). El proyecto tiene id fijo y un candado entre pestañas: nunca hay dos.
const flipCapasMudanza = (() => {
  const MARCA = 'flip.capas.migrado', ID = 'capas-anterior', NOMBRE = 'CAPAS (anterior)', LADO = 2048;
  const APLANA = new Set(['cam', 'glitch', 'ascii', 'flowblob']);
  const FORMATOS_CAPAS = { historia: [1080, 1920], publicacion: [1080, 1350], cuadrado: [1080, 1080] };
  const ENC0 = { modo: 'llenar', x: 0, y: 0, s: 1, r: 0, formato: 'original' };
  // (las cuatro de la página: CARTEL 4:5, HISTORIA 9:16, CUADRADO 1:1, PORTADA 16:9)
  const ASPECTOS = [4 / 5, 9 / 16, 1, 16 / 9];
  // TEXTO (CONTRATO §8): las cinco letras de CAPAS entran a flipTipos con su id (PIXEL, VIDEO, SERIF, LECTURA, BOOM;
  // donde aún no están, la página usa su letra de fábrica); lo que tiene par va en su campo de siempre y lo que no,
  // tal cual, en `deCapas` (viaja con la capa para que nada se pierda).
  const LETRAS = new Set(['pixel', 'video', 'serif', 'lectura', 'boom']);
  const SIN_PAR = ['linea', 'calca', 'ancho', 'alto', 'inclina', 'ls', 'lh', 'may', 'camino', 'relleno', 'tex', 'fotoId', 'ejes', 'semilla', 'curva', 'cartel', 'tr', 'borde', 'c2', 'grosor'];
  // La medida del papel de una estampilla de la página, en u (docs/estudio2/estampilla.js, medida()).
  const PAPEL_U = { VERTICAL: 336, CUADRADO: 437.1, HORIZONTAL: 600 };
  const MESA = '#0b0a09';
  const leeMarca = () => { try { return JSON.parse(localStorage.getItem(MARCA) || 'null'); } catch (_) { return null; } };
  const P = () => (typeof flipProyectos !== 'undefined' ? flipProyectos : null);   // (const global: no vive en window)
  const copia = v => JSON.parse(JSON.stringify(v));
  const par = n => Math.max(2, Math.round(n / 2) * 2);
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);

  // ── Leer lo de CAPAS (sin tocarlo) ──────────────────────────────────────────────────────────────────────────
  function fuenteGuardada() {
    return new Promise(ok => {
      if (!window.indexedDB) { ok(null); return; }
      let r;
      try { r = indexedDB.open('flip-estudio'); } catch (_) { ok(null); return; }
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (_) {} };   // (no existe: no se crea)
      r.onerror = () => ok(null);
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction('fuente', 'readonly').objectStore('fuente').get('ultima');
          q.onsuccess = () => { db.close(); const v = q.result; if (!v) return ok(null); const blob = v.blob || (v.bytes ? new Blob([v.bytes], { type: v.mime || '' }) : null); ok(blob ? { blob, type: v.type, mime: v.mime || blob.type } : null); };
          q.onerror = () => { db.close(); ok(null); };
        } catch (_) { db.close(); ok(null); }
      };
    });
  }
  // El documento como lo abriría CAPAS hoy: sus pasos (ya acotados al arrancar), su fuente, su formato y su encuadre.
  function documento() {
    if (typeof editSteps === 'undefined' || typeof editSource === 'undefined') return null;
    return { steps: copia(editSteps), source: copia(editSource), formato: (window._editPipeline && window._editPipeline.formato) || 'original', enc: Object.assign({}, ENC0, window._editEncGuardado || editSource.enc || {}) };
  }
  const conImagen = t => t === 'photo' || t === 'video';
  function hayAlgo(doc, fuente) {
    if (!doc) return false;
    if (doc.steps.length) return true;
    const t = doc.source.type;
    return (conImagen(t) && !!fuente) || t === 'color' || t === 'textura';
  }

  // ── El cuadro de CAPAS y la pieza de ESTUDIO ────────────────────────────────────────────────────────────────
  const cuarto = r => Math.round(r / (Math.PI / 2));
  function medidaImagen(iw, ih, e) {   // (estudio-tacto.js, medidaImagen)
    const q = cuarto(e.r) & 1, w0 = q ? ih : iw, h0 = q ? iw : ih;
    if (!/^\d+:\d+$/.test(e.formato)) return { w: w0, h: h0 };
    const [a, b] = e.formato.split(':').map(Number), asp = a / b, w = Math.min(w0, h0 * asp);
    return { w: Math.max(2, Math.round(w)), h: Math.max(2, Math.round(w / asp)) };
  }
  function pintaImagen(ctx, el, iw, ih, w, h, e) {   // (estudio-tacto.js, pintarImagen)
    const q = cuarto(e.r) & 1, w0 = q ? ih : iw, h0 = q ? iw : ih;
    const k = (e.modo === 'ajustar' ? Math.min(w / w0, h / h0) : Math.max(w / w0, h / h0)) * e.s;
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2 + e.x * w, h / 2 + e.y * h); ctx.rotate(e.r); ctx.scale(k, k);
    ctx.imageSmoothingEnabled = true; try { ctx.imageSmoothingQuality = 'high'; } catch (_) {}
    ctx.drawImage(el, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }
  function cuadroDe(doc, iw, ih) {
    const f = FORMATOS_CAPAS[doc.formato];
    if (f) return { w: f[0], h: f[1] };
    if (iw && ih) return doc.source.enc || window._editEncGuardado ? medidaImagen(iw, ih, doc.enc) : { w: iw, h: ih };
    const d = typeof _estudioMedidaSinFuente === 'function' ? _estudioMedidaSinFuente() : { w: 1080, h: 1350 };
    return (innerHeight > innerWidth) === (d.h > d.w) ? d : { w: d.h, h: d.w };
  }
  function piezaDe(wc, hc) {
    const a = wc / hc, format = ASPECTOS.reduce((m, x, i) => (Math.abs(Math.log(x / a)) < Math.abs(Math.log(ASPECTOS[m] / a)) ? i : m), 0);
    const ap = ASPECTOS[format], W = ap >= 1 ? 1000 * ap : 1000, H = ap >= 1 ? 1000 : 1000 / ap;
    const k = Math.max(W / wc, H / hc);   // (u de la pieza por punto del cuadro: el cuadro cubre la pieza, centrado)
    return { format, W, H, k, x: px => (W / 2 + (px - wc / 2) * k) / W, y: py => (H / 2 + (py - hc / 2) * k) / H };
  }
  const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const suelta = c => { if (c) c.width = c.height = 0; };
  const aBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('sin imagen'))), type, q));
  const vacio = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4 * 7) if (d[i]) return false; return true; };

  // ── Los motores de CAPAS que hacen falta, a demanda (los mismos que carga CAPAS al entrar) ──────────────────
  async function motores(doc) {
    const pide = new Set(['estudio2/proyectos.js', 'pinceles.js', 'trazo.js']);   // (en este orden: trazo.js usa flipPinceles)
    for (const s of doc.steps) {
      if (s.engine === 'identidad') pide.add('identidad-capa.js');
      if (s.engine === 'cam' && s.on && conImagen(doc.source.type) && typeof _flipCameraAssets !== 'undefined') for (const a of _flipCameraAssets[s.family] || []) pide.add(a);
    }
    if (typeof _flipEnsure === 'function') await _flipEnsure([...pide]);
    // (la película se revela con su perfil ya cargado, como en la foto de CAPAS)
    for (const s of doc.steps) if (s.engine === 'cam' && s.family === 'FILM' && window.flipFilm && flipFilm.ready) { try { await flipFilm.ready(s.variant); } catch (_) {} }
  }

  function textoDe(p, sitio) {
    const o = { tipo: 'texto', texto: String(p.t || ''), letra: LETRAS.has(p.f) ? p.f.toUpperCase() : 0, peso: 0, efecto: 0, alinea: ['izq', 'der'].includes(p.al) ? p.al : 'centro', color: hex(p.c, '#ffffff'), ...sitio };
    if (Number.isFinite(p.curva) && p.curva) o.curva = Math.max(-100, Math.min(100, Math.round(p.curva / 3.6)));   // (CAPAS ±360°, la página ±100)
    const borde = p.cartel && /^#[0-9a-f]{6}$/i.test(p.borde) ? p.borde : p.tr === 'contorno' ? hex(p.c, '#ffffff') : null;
    if (borde) { o.contorno = borde; o.grosor = Number.isFinite(p.grosor) ? Math.max(.01, Math.min(.22, p.grosor)) : .06; }
    if (p.tr === 'placa' || p.caja) o.placa = true;
    if (p.sombra) o.sombra = true;
    if (p.doble && /^#[0-9a-f]{6}$/i.test(p.c2)) o.doble = p.c2;
    const deCapas = {};
    for (const k of SIN_PAR) if (p[k] !== undefined) deCapas[k] = copia(p[k]);
    if (Object.keys(deCapas).length) o.deCapas = deCapas;
    return o;
  }

  // ── Componer ────────────────────────────────────────────────────────────────────────────────────────────────
  // Una capa de pantalla (dibujo, ventana, identidad): su paso pintado sobre un cuadro transparente, a la medida.
  function pasoSolo(st, w, h, t) {
    const eng = typeof FLIP_STEP_ENGINES !== 'undefined' && FLIP_STEP_ENGINES[st.engine];
    if (!eng) return null;
    const src = lienzo(w, h), out = lienzo(w, h), ctx = out.getContext('2d');
    ctx.save();
    try { eng.renderStep(src, ctx, _editStepParams(st), null, t); } finally { ctx.restore(); suelta(src); }
    if (vacio(out)) { suelta(out); return null; }
    return out;
  }
  // La medida de un video (sus metadatos, sin reproducirlo); 0 × 0 si no se deja leer a tiempo.
  function medidaVideo(blob) {
    return new Promise(ok => {
      const v = document.createElement('video'), url = URL.createObjectURL(blob);
      const fin = r => { clearTimeout(reloj); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); ok(r); };
      const reloj = setTimeout(() => fin({ w: 0, h: 0 }), 4000);
      v.muted = true; v.preload = 'metadata';
      v.onloadedmetadata = () => fin({ w: v.videoWidth, h: v.videoHeight }); v.onerror = () => fin({ w: 0, h: 0 });
      v.src = url;
    });
  }
  async function identidadLista(id) {
    const I = window.flipIdentidad;
    if (!I || !id) return false;
    try { I.cargaMotor(); } catch (_) {}
    for (let i = 0; i < 60; i++) {
      const e = I.estado(), p = e.proyectos.find(x => x.id === id);
      if (e.motor && p && p.estado === 'listo') return true;
      if (p && p.estado === 'falta') return false;
      await new Promise(r => setTimeout(r, 100));
    }
    return false;
  }

  async function compone(doc, fuente, falla) {
    const notas = { aplanadas: [], omitidas: [], aproximadas: [] }, fotos = [], objects = [];
    const t = performance.now(), src = doc.source, tipo = src.type;
    // La imagen de la fuente (foto: decodificada; video: tal cual, sin decodificar)
    let bmp = null, vw = 0, vh = 0;
    if (tipo === 'photo' && fuente) { try { bmp = await createImageBitmap(fuente.blob); } catch (_) { bmp = null; } }
    if (tipo === 'video' && fuente) ({ w: vw, h: vh } = await medidaVideo(fuente.blob));
    const cuadro = cuadroDe(doc, bmp ? bmp.width : vw, bmp ? bmp.height : vh), wc = cuadro.w, hc = cuadro.h;
    const pz = piezaDe(wc, hc), escala = Math.min(1, LADO / Math.max(wc, hc)), wr = par(wc * escala), hr = par(hc * escala);
    const paleta = ['#000000', '#ffffff', '#e7442c', '#263fb7', '#dbef81'];
    let fondo = { tipo: 'liso' };
    const pon = (blob, extra = {}) => { const id = P().nuevoId('f'); fotos.push({ id, blob }); return Object.assign({ id }, extra); };
    const aplanar = doc.steps.filter(s => APLANA.has(s.engine));
    // · el fondo
    if (tipo === 'photo' && bmp) {
      const vivas = aplanar.filter(s => s.on);
      const encuadrada = !!FORMATOS_CAPAS[doc.formato] || JSON.stringify(doc.enc) !== JSON.stringify(ENC0);
      if (!vivas.length && !encuadrada) fondo = { tipo: 'imagen', fotoId: pon(fuente.blob).id, x: .5, y: .5, escala: 1 };
      else {
        const base = lienzo(wr, hr), bx = base.getContext('2d');
        if (encuadrada) pintaImagen(bx, bmp, bmp.width, bmp.height, wr, hr, doc.enc); else { bx.imageSmoothingQuality = 'high'; bx.drawImage(bmp, 0, 0, wr, hr); }
        let out = base, otro = null;
        if (vivas.length) {
          otro = lienzo(wr, hr);
          const look = typeof _estudioMedida === 'function' ? _estudioMedida(wr, hr, 'look') : { w: wr, h: hr };
          try {
            out = _estudioCadena(vivas.map(s => ({ engine: s.engine, params: _editStepParams(s) })), base, look, null, t, { foto: true }, [otro, base]);
          } finally { if (typeof _estudioTrasToma === 'function') _estudioTrasToma(); }
          notas.aplanadas.push(...vivas.map(s => s.engine + (s.family ? ':' + s.family + (s.variant ? '·' + s.variant : '') : '')));
        }
        fondo = { tipo: 'imagen', fotoId: pon(await aBlob(out, 'image/jpeg', 0.92)).id, x: .5, y: .5, escala: 1 };
        suelta(base); suelta(otro);
      }
    } else if (tipo === 'video' && fuente) {
      fondo = { tipo: 'imagen', fotoId: pon(fuente.blob).id, medio: 'video', x: .5, y: .5, escala: 1 };
      notas.omitidas.push(...aplanar.map(s => s.engine + ' (sobre video)'));
    } else if (tipo === 'color') {
      paleta[0] = hex(src.color, '#000000');
      notas.omitidas.push(...aplanar.map(s => s.engine + ' (sobre color)'));
    } else if (tipo === 'textura' && window.flipTexturas) {
      const tile = await flipTexturas.tesela(src.id, Math.max(wr, hr), { entera: !!src.entera });
      if (tile) {
        const c = lienzo(wr, hr), x = c.getContext('2d');
        if (src.entera) x.drawImage(tile, 0, 0, wr, hr);
        else { const lado = Math.max(16, Math.round(Math.max(wr, hr) * (src.escala || .34))), t2 = lienzo(lado, Math.round(lado * tile.height / tile.width)); t2.getContext('2d').drawImage(tile, 0, 0, t2.width, t2.height); x.fillStyle = x.createPattern(t2, 'repeat'); x.fillRect(0, 0, wr, hr); suelta(t2); }
        fondo = { tipo: 'imagen', fotoId: pon(await aBlob(c, 'image/jpeg', 0.92)).id, x: .5, y: .5, escala: 1 };
        suelta(c); suelta(tile);
      }
      notas.omitidas.push(...aplanar.map(s => s.engine + ' (sobre textura)'));
    } else {
      notas.omitidas.push(...aplanar.map(s => s.engine + ' (sobre ' + (tipo || 'cámara') + ')'));
    }
    if (falla === 'componer') throw new Error('falla provocada al componer');
    // · las capas, de abajo arriba
    const aSangre = (blob, extra) => ({ tipo: 'imagen', fotoId: pon(blob).id, w: wc * pz.k, h: hc * pz.k, x: .5, y: .5, escala: 1, giro: 0, ...extra });
    for (let i = 0; i < doc.steps.length; i++) {
      const st = doc.steps[i], oculta = st.on === false ? { oculta: true } : {};
      if (APLANA.has(st.engine)) continue;
      const xf = st.xf || (st.params && st.params.xf) || { x: 0, y: 0, s: 1, r: 0 };
      if (st.engine === 'texto') {
        const p = st.params || {}, fs = Math.min(wc, hc) * 0.085 * (xf.s || 1);
        objects.push(textoDe(p, { x: pz.x(wc / 2 + (xf.x || 0) * wc), y: pz.y(hc / 2 + (xf.y || 0) * hc), escala: fs * pz.k / 100, giro: xf.r || 0, ...oculta }));
        if (!LETRAS.has(p.f)) notas.aproximadas.push('texto sin familia → la letra de fábrica');
      } else if (st.engine === 'etiqueta' && window.flipEtiqueta) {
        const p = flipEtiqueta.clamp(st.params || {}), R = flipEtiqueta.geometry(wc, hc, p.formato || 'VERTICAL'), s = xf.s || 1;
        if (p.mesa === 'NEGRA') objects.push({ tipo: 'forma', figura: 'rect', w: pz.W, h: pz.H, color: MESA, contorno: null, grosor: 10, x: .5, y: .5, escala: 1, giro: 0, nombre: 'MESA', ...oculta });
        const e = copia(p);
        if (p.foto === 'SI' && fondo.fotoId && fondo.medio !== 'video') e.fotoId = fondo.fotoId;
        objects.push({ tipo: 'estampilla', e, x: pz.x(R.x + R.w / 2 + (xf.x || 0) * wc), y: pz.y(R.y + R.h / 2 + (xf.y || 0) * hc), escala: R.w * s * pz.k / (PAPEL_U[p.formato] || PAPEL_U.VERTICAL), giro: xf.r || 0, ...oculta });
      } else if (st.engine === 'textura' && window.flipTexturas) {
        const p = st.params || {}, entera = !!p.entera;
        const tile = await flipTexturas.tesela(p.id, Math.max(wr, hr), { entera, repetida: !entera });
        if (!tile) { notas.omitidas.push('textura ' + p.id + ' (no está en la biblioteca)'); continue; }
        const c = lienzo(wr, hr), x = c.getContext('2d');
        if (entera) x.drawImage(tile, 0, 0, wr, hr); else { x.fillStyle = x.createPattern(tile, 'repeat'); x.fillRect(0, 0, wr, hr); }
        const fuerza = Math.max(0, Math.min(100, p.fuerza == null ? 100 : +p.fuerza)) / 100;
        if (!objects.length && p.modo === 'fondo' && fuerza >= 1 && fondo.tipo === 'liso') fondo = { tipo: 'imagen', fotoId: pon(await aBlob(c, 'image/jpeg', 0.92)).id, x: .5, y: .5, escala: 1 };
        else { objects.push(aSangre(await aBlob(c, 'image/png'), { opacidad: fuerza, nombre: 'TEXTURA', ...oculta })); if (p.modo !== 'fondo') notas.aproximadas.push('textura en ' + p.modo + ' → imagen con su fuerza'); }
        suelta(c); suelta(tile);
      } else if (st.engine === 'trazo' || st.engine === 'identidad') {
        if (st.engine === 'identidad' && !(await identidadLista(st.params && st.params.id))) { notas.omitidas.push('identidad (su proyecto no llegó; sigue en MIS PROYECTOS)'); continue; }
        const c = pasoSolo(st, wr, hr, t);
        if (!c) { notas.omitidas.push(st.engine + ' (vacía)'); continue; }
        objects.push(aSangre(await aBlob(c, 'image/png'), { nombre: st.engine === 'trazo' ? 'DIBUJO' : 'IDENTIDAD', ...oculta }));
        suelta(c);
      } else notas.omitidas.push(st.engine);
    }
    if (bmp && bmp.close) bmp.close();
    let n = 0;
    for (const o of objects) { o.id = 'c-capas-' + (++n); if (!o.nombre) delete o.nombre; }
    const doc2 = { style: { layout: 7, edition: 0, pal: 0, font: 0, effect: 0, kit: 0, motion: 0, finish: 0 },   // (como EN BLANCO de la página)
      format: pz.format, locks: {}, objects, round: 0, photoMeta: null,
      paleta, fondo, adornos: false };
    return { doc: doc2, fotos, notas };
  }

  // ── Escribir: fotos y proyecto en una sola transacción (o nada) ─────────────────────────────────────────────
  async function escribe(registro, fotos, falla) {
    await P().inicia();
    if (P().modo() !== 'idb') throw Object.assign(new Error('sin IndexedDB'), { codigo: 'MEMORIA' });
    const db = await P().abreBase();
    try {
      return await new Promise((ok, no) => {
        let estado = 'nuevo';
        const tx = db.transaction(['fotos', 'proyectos'], 'readwrite'), F = tx.objectStore('fotos'), S = tx.objectStore('proyectos');
        tx.oncomplete = () => ok(estado);
        tx.onabort = tx.onerror = () => (estado === 'ya' ? ok('ya') : no(Object.assign(tx.error || new Error('la escritura se interrumpió'), { codigo: estado === 'tope' ? 'TOPE' : 'FALLA' })));
        const ya = S.getKey(ID);
        ya.onsuccess = () => {
          if (ya.result !== undefined) { estado = 'ya'; tx.abort(); return; }   // (ya se mudó: no se duplica ni se pisa)
          const n = S.count();
          n.onsuccess = () => {
            if (n.result >= P().TOPE) { estado = 'tope'; tx.abort(); return; }
            for (const f of fotos) F.put({ id: f.id, blob: f.blob });
            if (falla === 'escribir') { estado = 'falla'; tx.abort(); return; }   // (pruebas: a media escritura)
            S.put(registro);
          };
        };
      });
    } finally { db.close(); }
  }

  // ── La mudanza ──────────────────────────────────────────────────────────────────────────────────────────────
  let corriendo = null;
  async function una(opciones) {
    const falla = opciones && opciones.falla;
    if (leeMarca()) return { estado: 'ya', id: leeMarca().id };
    const doc = documento(), fuente = doc && conImagen(doc.source.type) ? await fuenteGuardada() : null;
    const marca = id => { localStorage.setItem(MARCA, JSON.stringify({ v: 1, t: Date.now(), id })); return id; };
    if (!hayAlgo(doc, fuente)) return { estado: 'nada', id: marca(null) };
    await motores(doc);
    if (!P()) throw new Error('sin flipProyectos');
    await P().inicia();
    if (P().modo() === 'idb' && (await P().cuenta()) >= P().TOPE && !(await P().lee(ID))) return { estado: 'tope', id: null };   // (sin sitio: se reintenta)
    if (window.flipEstudio && flipEstudio.letrasListas) { try { await flipEstudio.letrasListas(); } catch (_) {} }
    const { doc: pieza, fotos, notas } = await compone(doc, fuente, falla);
    const ahora = Date.now();
    const registro = { id: ID, v: 1, nombre: NOMBRE, nombrado: true, creado: ahora, cambiado: ahora, doc: pieza, fotoId: null, word: '', meta: null, pick: 0, versions: [], pos: 0,
      sheet: false, aux: { capas: { v: 1, t: ahora, ...notas } }, uiCategory: null, ui: null, pasado: [], futuro: [], mini: null };
    const r = await escribe(registro, fotos, falla);
    return { estado: r === 'ya' ? 'ya' : 'hecha', id: marca(ID), notas: r === 'ya' ? null : notas };
  }
  // muda(): una vez por página y, entre pestañas, una a la vez (la otra espera y encuentra la marca).
  function muda(opciones) {
    if (corriendo) return corriendo;
    const corre = () => una(opciones);
    corriendo = (navigator.locks && navigator.locks.request ? navigator.locks.request('flip.capas.mudanza', corre) : corre())
      .finally(() => { corriendo = null; });
    return corriendo;
  }
  return { muda, MARCA, ID, NOMBRE, marca: leeMarca, hayAlgo: async () => { const d = documento(); return hayAlgo(d, d && conImagen(d.source.type) ? await fuenteGuardada() : null); } };
})();
window.flipCapasMudanza = flipCapasMudanza;
