// FLIP · IDENTIDAD en CAPAS: la pieza de un proyecto de ESTUDIO · IDENTIDAD como una capa más de ESTUDIO › CAPAS.
//
// Un solo editor: el fondo de CAPAS (cámara, foto, video, color o textura) abajo, la pieza en medio y los filtros,
// el dibujo y las texturas encima, en la misma cadena. La pieza se edita ahí mismo (texto, letra, colores, efecto,
// movimiento, acomodo, gráfico, con o sin fondo, otro proyecto) y cada cambio se guarda en su proyecto, así que la
// página de IDENTIDAD lo ve igual; EDITAR A FONDO la abre en ese proyecto para lo fino.
//
//   Paso de la cadena: { engine: 'identidad', params: { id, x, y, escala, fondo } }
//     id      el proyecto (flipProyectos); vacío o borrado: la capa deja pasar lo de abajo y avisa en su fila
//     x, y    su centro, corrido en fracciones del cuadro (0, 0: al centro)
//     escala  1: la pieza entera cabe en el cuadro; de 0,12 a 3
//     fondo   true: la pieza con su fondo (un cartel encima); false: solo letra y gráficos, sobre lo de abajo
//   La pieza se pinta en un lienzo propio por capa, a la medida de su caja (acotada) y solo cuando cambia su fase o
//   sus datos; se mueve con el reloj de CAPAS (el mismo para la vista, la foto y el video).
//   El motor de IDENTIDAD (Dibujo y sus módulos) llega a demanda: la primera vez que hace falta.
const flipIdentidad = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const MOTOR = ['tipos.js', 'efectos.js', 'graficos.js', 'movimiento.js', 'estudio2/entrada.js', 'estudio2/dibujo.js', 'estudio2/lienzo.js', 'estudio2/ajustes.js', 'estudio2/bandeja.js', 'pinceles.js', 'estudio2/pincel.js', 'estudio2/revelado.js', 'estudio2/camaras.js', 'estudio2/detras.js', 'estudio2/colores.js'];
  const LADO = { vista: 900, video: 1080, foto: 2048 };   // el lado largo del lienzo propio, como mucho
  const CPS = 24;                                         // cuadros por segundo del bucle de la pieza
  const ESCALA = 0.7, SIN = { sinFondo: true };
  const F = 'var(--si-fuente, var(--font-ui, system-ui, sans-serif))';
  const pasos = () => { try { return editSteps; } catch (_) { return []; } };
  const tope = () => { try { return EDIT_MAX_LAYERS; } catch (_) { return 6; } };
  const enEdit = () => { try { return activeTab === 'edit'; } catch (_) { return false; } };
  const P = () => (typeof flipProyectos !== 'undefined' ? flipProyectos : null);   // (const global: no vive en window)
  const limpia = p => (typeof _editClampIdentidad === 'function' ? _editClampIdentidad(p) : Object.assign({ id: '', x: 0, y: 0, escala: ESCALA, fondo: true }, p));
  const escapa = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const refresca = () => { if (typeof window._editRefresh === 'function') window._editRefresh(); };
  const anota = () => { if (typeof window._editPersist === 'function') window._editPersist(); };
  const aviso = m => { try { flipToast(m, 2600); } catch (_) {} };

  // ── El motor (Dibujo y lo suyo), a demanda ───────────────────────────────────
  let motor = null, motorListo = false;
  function cargaMotor() {
    if (!motor) motor = _flipEnsure(MOTOR).then(() => {
      motorListo = true;
      // (una imagen de fondo que la pieza pide y aún no está: se carga y la capa se vuelve a pintar)
      Dibujo.falta = id => { P().imagen(id).then(im => { if (im) sucio(); }); };
      // (REVELAR: la película llega a demanda; al llegar, la capa se vuelve a pintar)
      if (typeof Revelado !== 'undefined') Revelado.alLlegar(sucio);
      if (typeof Camaras !== 'undefined') Camaras.alLlegar(sucio);
      try { document.fonts.load('600 100px Chivo').then(sucio, () => {}); } catch (_) {}
      sucio();
    }).catch(error => { motor = null; console.error('IDENTIDAD: ' + (error && error.message || error)); });
    return motor;
  }

  // ── Los proyectos que usan las capas ─────────────────────────────────────────
  // id → { estado: 'cargando' | 'listo' | 'falta', p (el registro), foto, rev (cambia: se repinta), ed (ediciones) }
  const cache = new Map();
  let serie = 0;
  function entrada(id) {
    let e = cache.get(id);
    if (!e) { e = { estado: 'cargando', p: null, foto: null, rev: 0, ed: 0 }; cache.set(id, e); lee(id, e); }
    return e;
  }
  async function lee(id, e) {
    try {
      const p = await P().lee(id);
      if (!p || !p.doc || !Array.isArray(p.doc.objects)) { e.estado = 'falta'; e.p = null; alCambiar(); return; }
      await cargaMotor();
      const { foto } = await P().prepara(p).catch(() => ({ foto: null }));
      Object.assign(e, { p, foto, rev: ++serie, estado: 'listo' });
      try { if (window.flipEstudio && flipEstudio.identidadAlDia) flipEstudio.identidadAlDia(id, p.doc); } catch (_) {}
    } catch (_) { e.estado = 'falta'; e.p = null; }
    alCambiar();
  }
  // Al volver de la página de IDENTIDAD (EDITAR A FONDO), o a la vista otra vez: lo cambiado allá se ve aquí.
  async function alDia() {
    for (const [id, e] of cache) {
      if (e.estado === 'cargando') continue;
      const p = await P().lee(id).catch(() => null);
      if (!p) { if (e.estado !== 'falta') { e.estado = 'falta'; e.p = null; alCambiar(); } continue; }
      if (e.estado === 'listo' && e.p && p.cambiado === e.p.cambiado) continue;
      await cargaMotor();
      const { foto } = await P().prepara(p).catch(() => ({ foto: null }));
      Object.assign(e, { p, foto, rev: ++serie, estado: 'listo' });
      try { if (window.flipEstudio && flipEstudio.identidadAlDia) flipEstudio.identidadAlDia(id, p.doc); } catch (_) {}
      alCambiar();
    }
    leeLista();
  }
  let cambioPend = 0;
  function alCambiar() {   // (la fila, su aviso y el panel: una vez por tanda)
    if (cambioPend) return;
    cambioPend = requestAnimationFrame(() => { cambioPend = 0; if (enEdit() && !ocupado()) refresca(); });
  }
  const ocupado = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('.idn-panel') && a.matches('input, textarea')) || arrastrando; };

  // La lista de proyectos (para la tira y la carta de AÑADIR), la más nueva primero.
  let lista = [], listaLista = false, miniCarta = null;
  const urls = new Map();
  function urlMini(p) {
    if (!p.mini) return '';
    let u = urls.get(p.id);
    if (!u || u.blob !== p.mini) { if (u) URL.revokeObjectURL(u.url); u = { blob: p.mini, url: URL.createObjectURL(p.mini) }; urls.set(p.id, u); }
    return u.url;
  }
  async function leeLista() {
    try { lista = await P().lista(); } catch (_) { lista = []; }
    listaLista = true;
    const p = lista.find(x => x.mini);
    try { miniCarta = p ? await createImageBitmap(p.mini) : null; } catch (_) { miniCarta = null; }
    pintaPanel();
  }

  // ── Guardar en el proyecto ───────────────────────────────────────────────────
  const tituloDe = (doc, word) => (doc?.objects?.find(o => o.role === 'title')?.text || word || 'PIEZA').trim() || 'PIEZA';
  const miniLienzo = document.createElement('canvas'); miniLienzo.__capa = 'capas:miniatura';
  function hazMini(doc, foto) {
    const w = 280, h = Math.round(w / Dibujo.formats[doc.format][2]);
    if (miniLienzo.width !== w || miniLienzo.height !== h) { miniLienzo.width = w; miniLienzo.height = h; }
    Dibujo.draw(miniLienzo, doc, foto, 0);
    return new Promise((ok, no) => miniLienzo.toBlob(b => (b ? ok(b) : no(new Error('miniatura'))), 'image/jpeg', 0.82));
  }
  const relojes = new Map();
  function guardaLuego(id, ms = 600) { clearTimeout(relojes.get(id)); relojes.set(id, setTimeout(() => guardaYa(id), ms)); }
  async function guardaYa(id) {
    clearTimeout(relojes.get(id)); relojes.delete(id);
    const e = cache.get(id);
    if (!e || e.estado !== 'listo') return;
    const p = e.p;
    p.cambiado = Date.now();
    if (!p.nombrado) p.nombre = tituloDe(p.doc, p.word);
    try { p.mini = await hazMini(p.doc, e.foto); } catch (_) {}
    try { await P().guarda(p); } catch (_) { aviso('NO SE GUARDÓ LA PIEZA'); }
    const i = lista.findIndex(x => x.id === id);
    if (i >= 0) lista[i] = p; else lista.unshift(p);
    lista.sort((a, b) => (b.cambiado || 0) - (a.cambiado || 0));
    pintaMinis();
  }
  // Un cambio a la pieza: se ve ya; al soltar (o al momento, si no es un arrastre) entra en DESHACER y se guarda.
  function edita(id, fn, { soltar = true } = {}) {
    const e = cache.get(id);
    if (!e || e.estado !== 'listo') return;
    fn(e.p.doc);
    e.rev = ++serie;
    if (soltar) { e.ed++; anota(); guardaLuego(id); }
  }
  function suelta(id) { const e = cache.get(id); if (!e) return; e.ed++; anota(); guardaLuego(id); }

  // ── El paso de la cadena ─────────────────────────────────────────────────────
  const lienzos = new Map();   // id|fondo → { c, clave }
  function lienzoDe(k) {
    let L = lienzos.get(k);
    if (!L) { L = { c: document.createElement('canvas'), clave: '' }; L.c.__capa = 'capas:' + k; lienzos.set(k, L); }
    return L;
  }
  function sucio() { for (const L of lienzos.values()) L.clave = ''; }
  // (los lienzos de capas que ya no están se sueltan)
  let revisa = 0;
  function revisaLienzos() {
    if (revisa) return;
    revisa = setTimeout(() => {
      revisa = 0;
      const vivos = new Set(pasos().filter(s => s && s.engine === 'identidad' && s.params).map(s => s.params.id + (s.params.fondo === false ? '|sin' : '')));
      for (const [k, L] of lienzos) if (!vivos.has(k)) { L.c.width = 0; L.c.height = 0; lienzos.delete(k); }
    }, 0);
  }
  function uso(ctx) {
    let rec = null; try { rec = _editRecDims; } catch (_) {}
    if (rec) return 'video';
    try { if (ctx.canvas === _estudioA || ctx.canvas === _estudioB) return 'vista'; } catch (_) {}
    return 'foto';
  }
  const faseDe = (t, cps = CPS) => { const n = Dibujo.LAZO * cps, k = Math.floor(((+t || 0) / 1000) * cps); return ((k % n) + n) % n / n; };
  // En la vista, la pieza no se lleva más de ~un cuarto del hilo: si dibujarla cuesta (un efecto pesado en un
  // teléfono), su bucle baja de cadencia (24 → 12 → 8 → 6 cuadros por segundo) y la cámara y el dedo siguen
  // sueltos. La foto y el video salen siempre a 24. Para volver a subir hace falta holgura: no va y viene.
  const ritmo = ms => (ms <= 10.5 ? 24 : ms <= 21 ? 12 : ms <= 31 ? 8 : 6);
  function mideRitmo(L, ms) {
    L.ms = L.ms ? L.ms * 0.8 + ms * 0.2 : ms;
    const r = ritmo(L.ms);
    if (r < (L.cps || CPS)) L.cps = r; else if (r > (L.cps || CPS) && ritmo(L.ms * 1.25) > L.cps) L.cps = ritmo(L.ms * 1.25);
  }
  // La caja de la pieza en el lienzo (px): su centro y su medida, con la proporción de su formato.
  function caja(st, W, H) {
    const p = limpia(st && st.params), e = p.id && cache.get(p.id);
    if (!e || e.estado !== 'listo' || !motorListo) return null;
    const A = Dibujo.formats[e.p.doc.format][2], w = Math.min(W, H * A) * p.escala;
    return { cx: W / 2 + p.x * W, cy: H / 2 + p.y * H, w, h: w / A, r: 0 };
  }
  let avisado = '';
  const costo = { n: 0, sum: 0, max: 0, dibujos: 0 };
  function render(src, ctx, params, audio, t) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.drawImage(src, 0, 0, W, H);
    const p = limpia(params);
    if (!p.id) return;
    const e = entrada(p.id);
    if (e.estado !== 'listo' || !motorListo) { cargaMotor(); return; }
    const c = caja({ params: p }, W, H);
    if (!c) return;
    const t0 = performance.now(), u = uso(ctx), doc = e.p.doc;
    const k = Math.min(1, LADO[u] / Math.max(c.w, c.h)), lw = Math.max(2, Math.round(c.w * k)), lh = Math.max(2, Math.round(c.h * k));
    const L = lienzoDe(p.id + (p.fondo ? '' : '|sin'));
    const fase = Dibujo.seMueve(doc) ? faseDe(t, u === 'vista' ? L.cps || CPS : CPS) : 0;
    const clave = e.rev + '|' + lw + 'x' + lh + '|' + fase;
    try {
      if (L.clave !== clave) {
        if (L.c.width !== lw || L.c.height !== lh) { L.c.width = lw; L.c.height = lh; }
        const d0 = performance.now();
        Dibujo.draw(L.c, doc, e.foto, fase, null, null, p.fondo ? null : SIN);
        L.clave = clave; costo.dibujos++;
        if (u === 'vista') mideRitmo(L, performance.now() - d0);
      }
      ctx.save();
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(L.c, c.cx - c.w / 2, c.cy - c.h / 2, c.w, c.h);
      ctx.restore();
    } catch (error) {
      const m = String(error && error.message || error);
      if (avisado !== m) { avisado = m; console.error('IDENTIDAD: ' + m); }
    }
    if (u === 'vista') { const ms = performance.now() - t0; costo.n++; costo.sum += ms; costo.max = Math.max(costo.max, ms); }
  }

  // ── La carta de AÑADIR ───────────────────────────────────────────────────────
  // La miniatura: lo de ahora con la última pieza encima (o, sin proyectos, un cartel de muestra).
  function muestra(base, out) {
    const x = out.getContext('2d'), W = out.width, H = out.height;
    x.drawImage(base, 0, 0, W, H);
    const A = miniCarta ? miniCarta.width / miniCarta.height : 0.8, h = H * 0.74, w = h * A, X = (W - w) / 2, Y = (H - h) / 2;
    x.save(); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 6;
    if (miniCarta) x.drawImage(miniCarta, X, Y, w, h);
    else {
      x.fillStyle = '#e7442c'; x.fillRect(X, Y, w, h); x.shadowColor = 'transparent';
      x.fillStyle = '#fbedd1'; x.fillRect(X + w * 0.12, Y + h * 0.56, w * 0.76, h * 0.16);
      x.beginPath(); x.arc(X + w * 0.62, Y + h * 0.3, w * 0.2, 0, Math.PI * 2); x.fillStyle = '#271d17'; x.fill();
    }
    x.restore();
  }
  // «+ CAPA IDENTIDAD»: la capa llega con la última pieza (y su tira de proyectos abierta para elegir otra o una
  // NUEVA); sin proyectos, con NUEVA abierta para escribir su palabra.
  function anade() {
    const s = pasos();
    if (s.length >= tope()) return;
    const ultimo = listaLista ? lista[0] : null;
    const st = { engine: 'identidad', on: true, params: limpia({ id: ultimo ? ultimo.id : '', escala: ESCALA, fondo: true }) };
    s.push(st);
    pestana = 'pieza'; nueva = listaLista && !ultimo;
    try { _editExpandedPanel = { i: s.length - 1, kind: 'identidad' }; } catch (_) {}
    cargaMotor();
    if (!listaLista) leeLista().then(() => { if (!st.params.id && pasos().includes(st)) { if (lista[0]) { st.params = limpia(Object.assign({}, st.params, { id: lista[0].id })); refresca(); } else { nueva = true; pintaPanel(); } } });
    refresca();
  }
  function tecla() {
    const row = document.querySelector('#editHUD .edit-add-row');
    if (!row || $('btnEditAddIdentidad')) return;
    const b = document.createElement('button');
    b.className = 'edit-add-btn'; b.id = 'btnEditAddIdentidad'; b.type = 'button'; b.textContent = '+ CAPA IDENTIDAD';
    b.addEventListener('click', anade);
    row.appendChild(b);
  }
  function sincTecla() { const b = $('btnEditAddIdentidad'); if (b) b.disabled = pasos().length >= tope(); }

  // ABRIR EN CAPAS (desde la página de IDENTIDAD): la capa de ese proyecto, puesta o enfocada.
  function ponProyecto(id) {
    const s = pasos();
    let st = s.find(x => x && x.engine === 'identidad' && x.params && x.params.id === id);
    if (!st) {
      if (s.length >= tope()) { aviso('CAPAS LLENO · QUITA UNA CAPA'); return null; }
      st = { engine: 'identidad', on: true, params: limpia({ id, escala: ESCALA, fondo: true }) };
      s.push(st);
    } else st.on = true;
    entrada(id); cargaMotor();
    pestana = 'pieza'; nueva = false;
    if (window.flipEstudio && flipEstudio.elegir) flipEstudio.elegir(st, { panel: true });
    else { try { _editExpandedPanel = { i: s.indexOf(st), kind: 'identidad' }; } catch (_) {} refresca(); }
    anota();
    return st;
  }
  async function aterriza() {
    const pend = window.flipIdentidadPendiente;
    if (!pend || !pend.id) return;
    window.flipIdentidadPendiente = null;
    await Promise.race([pend.listo, espera(6000)]);   // (lo de la sesión vuelve primero: si no, taparía la capa)
    for (let n = 0; n < 80 && !(window.flipEstudio && enEdit()); n++) await espera(100);
    ponProyecto(pend.id);
  }

  // ── El panel de la capa ──────────────────────────────────────────────────────
  // Arriba la tira de lo que se edita; debajo, una sola tira (o el selector de color). Nada se abre solo.
  const PESTANAS = [['pieza', 'PIEZA'], ['texto', 'TEXTO'], ['color', 'COLOR'], ['font', 'LETRA'], ['effect', 'EFECTO'], ['motion', 'MOVIMIENTO'], ['layout', 'ACOMODO'], ['kit', 'GRÁFICO']];
  const TINTAS = ['FONDO', 'LETRA', 'ACENTO 1', 'ACENTO 2', 'ACENTO 3'];
  let pestana = 'pieza', nueva = false, tinta = -1, arrastrando = false, raiz = null, raizI = -1, selector = null;
  const nombres = k => ({ font: Dibujo.fonts.map(f => f[0]), effect: Dibujo.effects, motion: Dibujo.motion, layout: Dibujo.layoutNames, kit: Dibujo.kits })[k];
  const boton = (attrs, html, on) => `<button type="button" class="idn-b${on ? ' es-on' : ''}" ${attrs} aria-pressed="${!!on}">${html}</button>`;
  function panel(i, st) {
    raiz = document.createElement('div');
    raiz.className = 'idn-panel'; raiz.dataset.i = String(i); raizI = i;
    pinta(st);
    return raiz;
  }
  function pintaPanel() {
    if (!raiz || !raiz.isConnected || arrastrando) return;
    const st = pasos()[raizI];
    if (st && st.engine === 'identidad') pinta(st);
  }
  function pinta(st) {
    const p = limpia(st.params), e = p.id ? entrada(p.id) : null, listo = e && e.estado === 'listo' && motorListo, i = raizI;
    if (!listo && pestana !== 'pieza') pestana = 'pieza';
    selector = null;
    let html = '';
    if (e && e.estado === 'falta') html += `<p class="idn-aviso" role="status">ESTE PROYECTO YA NO ESTÁ · ELIGE OTRO</p>`;
    html += `<div class="idn-fila idn-pest" role="tablist" aria-label="Qué editar">` + PESTANAS.map(([k, n]) =>
      `<button type="button" class="idn-b" role="tab" data-idn="pestana" data-v="${k}" aria-selected="${pestana === k}"${!listo && k !== 'pieza' ? ' disabled' : ''}>${n}</button>`).join('') + `</div>`;
    raiz.innerHTML = html;
    const cuerpo = document.createElement('div'); cuerpo.className = 'idn-cuerpo';
    raiz.appendChild(cuerpo);
    if (pestana === 'pieza') cuerpoPieza(cuerpo, st, p, listo);
    else if (pestana === 'texto') {
      const o = e.p.doc.objects.find(x => x.role === 'title');
      cuerpo.innerHTML = `<div class="idn-fila"><input class="idn-campo" data-idn="titulo" maxlength="180" autocomplete="off" spellcheck="false" aria-label="Título de la pieza" value="${escapa(o ? o.text : '')}"></div>`;
    } else if (pestana === 'color') cuerpoColor(cuerpo, e, p);
    else {
      const d = e.p.doc, ahora = d.style[pestana];
      cuerpo.innerHTML = `<div class="idn-fila" role="group" aria-label="${escapa(PESTANAS.find(x => x[0] === pestana)[1])}">` +
        nombres(pestana).map((n, k) => boton(`data-idn="estilo" data-v="${k}"`, escapa(n), k === ahora)).join('') + `</div>`;
    }
    // (la pestaña elegida, a la vista en su tira)
    const sel = raiz.querySelector('[aria-selected="true"]');
    if (sel) requestAnimationFrame(() => { const f = sel.parentElement, a = sel.offsetLeft - f.offsetLeft, b = a + sel.offsetWidth; if (a < f.scrollLeft || b > f.scrollLeft + f.clientWidth) f.scrollLeft = Math.max(0, a - 24); });
  }
  // PIEZA, en una sola tira: con o sin su fondo, editarla a fondo y los proyectos (la nueva primero). NUEVA cambia la
  // tira por el campo de su palabra.
  function cuerpoPieza(cuerpo, st, p, listo) {
    let html;
    if (nueva) html = `<div class="idn-fila"><input class="idn-campo" data-idn="palabra" maxlength="180" autocomplete="off" spellcheck="false" placeholder="Título, fecha y lugar" aria-label="Palabra de la identidad nueva">` +
      `<button type="button" class="idn-b es-on" data-idn="crear">CREAR</button>` + (lista.length ? `<button type="button" class="idn-b" data-idn="nueva" data-v="0" aria-label="Volver a los proyectos">×</button>` : '') + `</div>`;
    else html = `<div class="idn-fila idn-minis" role="group" aria-label="Pieza">` +
      boton(`data-idn="fondo" aria-label="${p.fondo ? 'Con su fondo (tocar para quitarlo)' : 'Sin fondo (tocar para ponerlo)'}"`, 'FONDO', p.fondo) +
      (listo ? `<button type="button" class="idn-b" data-idn="afondo" aria-label="Editar a fondo en IDENTIDAD">EDITAR A FONDO</button>` : '') +
      `<span class="idn-sep" aria-hidden="true"></span><button type="button" class="idn-b" data-idn="nueva" data-v="1" aria-label="Identidad nueva">＋ NUEVA</button>` +
      lista.map(x => `<button type="button" class="idn-mini" data-idn="proyecto" data-v="${escapa(x.id)}" aria-pressed="${x.id === p.id}" aria-label="${escapa(x.nombre || 'PIEZA')}" title="${escapa(x.nombre || 'PIEZA')}"><img alt="" src="${urlMini(x)}"></button>`).join('') + `</div>`;
    cuerpo.innerHTML = html;
    if (nueva) { const c = cuerpo.querySelector('[data-idn="palabra"]'); if (c) requestAnimationFrame(() => c.focus({ preventScroll: true })); }
  }
  function pintaMinis() {
    if (!raiz || !raiz.isConnected || pestana !== 'pieza' || nueva || arrastrando) return;
    pintaPanel();
  }
  // COLOR: las cinco tintas de la pieza (la primera es su fondo) y las paletas de fábrica. Al tocar una tinta, en
  // lugar de las paletas su HEX, y debajo el selector (tono, saturación con luz, y el del sistema).
  function cuerpoColor(cuerpo, e, p) {
    const d = e.p.doc, pal = Dibujo.paletteOf(d).slice(1);
    const propia = Array.isArray(d.paleta) && d.paleta.length === 5;
    let html = `<div class="idn-fila idn-tintas" role="group" aria-label="Colores de la pieza">` +
      pal.map((c, k) => `<button type="button" class="idn-tinta" data-idn="tinta" data-v="${k}" style="--c:${c}" aria-pressed="${k === tinta}" aria-label="Color · ${TINTAS[k]}"></button>`).join('');
    if (tinta < 0) html += `<span class="idn-sep" aria-hidden="true"></span>` +
      Dibujo.palettes.map((_, k) => {
        const cs = Dibujo.paletteOf(Object.assign({}, d, { paleta: undefined, style: Object.assign({}, d.style, { pal: k }) })).slice(1);
        const on = !propia && d.style.pal === k;
        return `<button type="button" class="idn-pal" data-idn="paleta" data-v="${k}" aria-pressed="${on}" aria-label="Paleta ${escapa(Dibujo.palettes[k][0])}" style="--g:linear-gradient(90deg,${cs.map((c, j) => c + ' ' + j * 20 + '% ' + (j + 1) * 20 + '%').join(',')})"></button>`;
      }).join('');
    cuerpo.innerHTML = html + `</div>`;
    if (tinta < 0) return;
    const id = p.id;
    selector = Colores.suelto({
      color: pal[tinta], nombre: TINTAS[tinta],
      alCambiar: hex => {
        arrastrando = true;
        edita(id, doc => { if (!Array.isArray(doc.paleta) || doc.paleta.length !== 5) doc.paleta = Dibujo.paletteOf(doc).slice(1); doc.paleta[tinta] = hex; }, { soltar: false });
        const b = raiz && raiz.querySelector(`[data-idn="tinta"][data-v="${tinta}"]`); if (b) b.style.setProperty('--c', hex);
      },
      alSoltar: () => { arrastrando = false; suelta(id); },
    });
    // (sus piezas, acomodadas en dos tiras: el HEX junto a las tintas, el del sistema junto al tono)
    const caja = selector.caja, hex = caja.querySelector('.hex');
    cuerpo.querySelector('.idn-tintas').appendChild(caja.querySelector('.campo-hex'));
    caja.querySelector('.selector').appendChild(caja.querySelector('.nativo'));
    if (hex) hex.remove();
    cuerpo.appendChild(caja);
  }

  // Los toques del panel (y su tecla ⚙), escuchados en la lista de capas.
  function pasoDe(el) { const r = el.closest('.idn-panel'); const i = r ? +r.dataset.i : NaN, st = pasos()[i]; return st && st.engine === 'identidad' ? st : null; }
  function alTocar(ev) {
    const t = ev.target.closest && ev.target.closest('[data-idn-toggle]');
    if (t) {
      const i = +t.dataset.idnToggle;
      try { _editExpandedPanel = _editExpandedPanel && _editExpandedPanel.kind === 'identidad' && _editExpandedPanel.i === i ? null : { i, kind: 'identidad' }; } catch (_) {}
      refresca(); return;
    }
    const b = ev.target.closest && ev.target.closest('.idn-panel [data-idn]');
    if (!b || b.disabled) return;
    const st = pasoDe(b);
    if (!st) return;
    ev.stopPropagation();
    const que = b.dataset.idn, v = b.dataset.v, id = st.params.id;
    if (que === 'pestana') { if (pestana !== v) tinta = -1; pestana = v; nueva = false; pintaPanel(); return; }
    if (que === 'fondo') { st.params = limpia(Object.assign({}, st.params, { fondo: st.params.fondo === false })); anota(); pintaPanel(); return; }
    if (que === 'afondo') { aFondo(id); return; }
    if (que === 'nueva') { nueva = v === '1'; pintaPanel(); return; }
    if (que === 'crear') { const c = raiz && raiz.querySelector('[data-idn="palabra"]'); creaEn(st, c ? c.value : ''); return; }
    if (que === 'proyecto') { if (v !== id) { st.params = limpia(Object.assign({}, st.params, { id: v })); entrada(v); refresca(); } return; }
    if (que === 'estilo') {
      const k = +v;
      edita(id, d => { d.style[pestana] = k; if (pestana === 'layout' || pestana === 'kit') Dibujo.arrange(d); });
      pintaPanel(); return;
    }
    if (que === 'tinta') { tinta = tinta === +v ? -1 : +v; pintaPanel(); return; }
    if (que === 'paleta') { edita(id, d => { d.style.pal = +v; delete d.paleta; }); pintaPanel(); return; }
  }
  // TEXTO: el título, como en la página (con fecha, hora o lugar dentro, cada uno va a su sitio).
  function alEscribir(ev) {
    const c = ev.target;
    if (!c.matches || !c.matches('.idn-panel [data-idn="titulo"]')) return;
    const st = pasoDe(c);
    if (!st) return;
    ev.stopPropagation();
    edita(st.params.id, d => {
      const o = d.objects.find(x => x.role === 'title');
      if (!o) return;
      o.text = c.value;
      const leido = Entrada.read(c.value);
      if (leido.date || leido.time) {
        o.text = leido.title;
        for (const role of ['date', 'time', 'place']) if (leido[role]) {
          let x = d.objects.find(v => v.role === role);
          if (!x) { x = Dibujo.layers(c.value).find(v => v.role === role); d.objects.push(x); }
          x.text = leido[role];
        }
      }
    });
  }
  function alTeclear(ev) {
    const c = ev.target;
    if (!c.matches || !c.matches('.idn-panel input')) return;
    if (ev.key === 'Enter') { ev.preventDefault(); if (c.dataset.idn === 'palabra') { const st = pasoDe(c); if (st) creaEn(st, c.value); } else c.blur(); }
  }
  async function creaEn(st, palabra) {
    try {
      if (lista.length >= (P().TOPE || 50)) { aviso((P().TOPE || 50) + ' PROYECTOS · BORRA UNO EN IDENTIDAD'); return; }
      await cargaMotor();
      const word = String(palabra || '').trim() || 'UMBRAL', doc = Dibujo.propuesta(word, 0), ahora = Date.now();
      doc.sourceWord = word;
      const p = { id: P().nuevoId(), v: 1, nombre: tituloDe(doc, word), nombrado: false, creado: ahora, cambiado: ahora, doc, fotoId: null, word, meta: null, pick: 0, versions: [], pos: 0,
        sheet: false, aux: null, uiCategory: null, ui: null, pasado: [], futuro: [], mini: null };
      try { p.mini = await hazMini(doc, null); } catch (_) {}
      await P().guarda(p);
      cache.set(p.id, { estado: 'listo', p, foto: null, rev: ++serie, ed: 0 });
      lista.unshift(p);
      if (!pasos().includes(st)) return;
      st.params = limpia(Object.assign({}, st.params, { id: p.id }));
      nueva = false; pestana = 'pieza';
      const c = raiz && raiz.querySelector('[data-idn="palabra"]'); if (c) c.blur();
      refresca();
      leeLista();
    } catch (error) { aviso(error && error.codigo === 'TOPE' ? 'PROYECTOS LLENOS · BORRA UNO EN IDENTIDAD' : 'NO SE PUDO CREAR'); }
  }
  // EDITAR A FONDO: el proyecto en la página de IDENTIDAD (formato, piezas sueltas…); al volver, la capa lo trae.
  async function aFondo(id) {
    if (!id) return;
    await guardaYa(id);
    try { sessionStorage.setItem('flip.estudio2.abrir', id); } catch (_) {}
    try { if (window.flipSesion) flipSesion.guarda(); } catch (_) {}
    location.href = './estudio2/';
  }

  // Lo llama _editRenderLayers en cada fila: la de IDENTIDAD lleva su tecla ⚙, su aviso y (abierta) su panel.
  function decorate(row, list, step, i) {
    sincTecla();
    if (!step || step.engine !== 'identidad') return;
    revisaLienzos();
    const p = limpia(step.params), e = p.id ? entrada(p.id) : null;
    cargaMotor();
    let exp = null; try { exp = _editExpandedPanel; } catch (_) {}
    const open = !!(exp && exp.kind === 'identidad' && exp.i === i);
    if (e && e.estado === 'falta') {
      const a = document.createElement('span'); a.className = 'idn-aviso idn-aviso-fila'; a.textContent = 'YA NO ESTÁ';
      row.insertBefore(a, row.querySelector('.edit-layer-cfg, .edit-layer-btn') || null);
    }
    const cfg = document.createElement('button');
    cfg.type = 'button'; cfg.className = 'edit-layer-cfg' + (open ? ' active' : ''); cfg.dataset.idnToggle = String(i); cfg.title = 'identidad'; cfg.textContent = '⚙';
    row.insertBefore(cfg, row.querySelector('.edit-layer-btn') || null);
    if (open) list.appendChild(panel(i, step));
  }
  function etiqueta(step) {
    const p = limpia(step && step.params), e = p.id && cache.get(p.id);
    if (e && e.estado === 'falta') return 'IDENTIDAD · YA NO ESTÁ';
    return 'IDENTIDAD' + (e && e.p ? ' · ' + escapa(String(e.p.nombre || '').slice(0, 22)) : '');
  }

  // ── DESHACER de CAPAS: la pieza de cada proyecto va en la foto de ESTUDIO (estudio-tacto.js) ──────────────
  const idsEn = s => [...new Set((s || []).filter(x => x && x.engine === 'identidad' && x.params && x.params.id).map(x => x.params.id))];
  function snap(s) {
    const out = {};
    for (const id of idsEn(s)) { const e = cache.get(id); if (e && e.estado === 'listo') out[id] = JSON.parse(JSON.stringify(e.p.doc)); }
    return out;
  }
  const firma = s => idsEn(s).map(id => id + ':' + ((cache.get(id) || {}).ed || 0)).join(',');
  function restore(m) {
    for (const [id, doc] of Object.entries(m || {})) {
      const e = cache.get(id);
      if (!e || e.estado !== 'listo' || JSON.stringify(e.p.doc) === JSON.stringify(doc)) continue;
      e.p.doc = JSON.parse(JSON.stringify(doc)); e.rev = ++serie; e.ed++;
      guardaLuego(id);
    }
  }

  function estilo() {
    const css = document.createElement('style');
    css.textContent =
      `.idn-panel { display:flex; flex-direction:column; gap:6px; margin:2px 0 6px; padding:2px 0; min-width:0; }
.idn-cuerpo { display:flex; flex-direction:column; gap:6px; min-width:0; }
.idn-fila { display:flex; gap:6px; align-items:center; overflow-x:auto; scrollbar-width:none; padding:2px 1px; min-width:0; }
.idn-fila::-webkit-scrollbar { display:none; }
#editHUD .idn-panel .idn-b { box-sizing:border-box; flex:0 0 auto; min-width:44px; height:44px; min-height:44px; padding:0 12px; border:0; border-radius:999px; display:inline-flex; align-items:center; justify-content:center;
  background:var(--si-tecla, #d9d1bc); color:var(--si-tinta, #20261a); font:800 10.5px/1 ${F}; letter-spacing:.05em; white-space:nowrap; cursor:pointer; -webkit-tap-highlight-color:transparent; }
#editHUD .idn-panel .idn-b.es-on { background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); }
#editHUD .idn-panel .idn-b:disabled { opacity:.35; cursor:default; }
#editHUD .idn-panel .idn-pest .idn-b { background:transparent; }
#editHUD .idn-panel .idn-pest .idn-b[aria-selected="true"] { background:var(--si-tinta, #20261a); color:var(--si-sobre-tinta, #f8f3e6); }
.idn-seg { display:inline-flex; flex:0 0 auto; gap:4px; }
#editHUD #editLayersList .idn-panel button.idn-mini { flex:0 0 auto; box-sizing:border-box; height:48px; min-height:0; min-width:44px; padding:0; margin:0 2px; border:0; border-radius:8px; overflow:hidden; display:inline-flex; align-items:center; justify-content:center;
  background:#15170f !important; cursor:pointer; box-shadow:0 0 0 1px rgba(0,0,0,.2) !important; border-radius:8px !important; }
#editHUD .idn-panel .idn-mini img { display:block; height:48px; width:auto; }
#editHUD #editLayersList .idn-panel button.idn-mini[aria-pressed="true"] { box-shadow:0 0 0 3px var(--si-acento, #008048) !important; }
#editHUD #editLayersList .idn-panel button.idn-tinta { flex:0 0 auto; box-sizing:border-box; width:44px; height:44px; min-height:0; padding:0; border:0; border-radius:50% !important; background:var(--c) !important; cursor:pointer; box-shadow:0 0 0 1px rgba(0,0,0,.25) !important; }
#editHUD #editLayersList .idn-panel button.idn-tinta[aria-pressed="true"] { box-shadow:0 0 0 3px var(--si-acento, #008048), 0 0 0 5px #fff !important; }
#editHUD #editLayersList .idn-panel button.idn-pal { flex:0 0 auto; width:64px; height:44px; min-height:0; padding:0; border:0; border-radius:10px !important; background:var(--g) !important; cursor:pointer; box-shadow:0 0 0 1px rgba(0,0,0,.2) !important; }
#editHUD #editLayersList .idn-panel button.idn-pal[aria-pressed="true"] { box-shadow:0 0 0 3px var(--si-acento, #008048) !important; }
.idn-sep { flex:0 0 auto; width:1.5px; height:30px; margin:0 3px; background:rgba(60,55,40,.25); }
#editHUD .idn-panel .idn-campo { flex:1 1 auto; min-width:0; box-sizing:border-box; height:44px; margin:0; padding:0 12px; border:0; border-radius:12px; outline:none;
  background:var(--si-carta, #f8f3e6); color:var(--si-tinta, #20261a); font:700 16px/1 ${F}; box-shadow:inset 0 0 0 1.5px var(--si-tecla, #d9d1bc); }
#editHUD .idn-panel .idn-campo:focus { box-shadow:inset 0 0 0 2px var(--si-acento, #008048); }
.idn-aviso { margin:0; font:800 10px/1.2 ${F}; letter-spacing:.08em; color:#b3261e; }
.idn-aviso-fila { flex:0 0 auto; white-space:nowrap; }
.idn-panel .colores { display:block; }
.idn-panel .colores .selector { display:flex; gap:6px; align-items:center; height:72px; }
.idn-panel .colores .sv { position:relative; flex:1; align-self:stretch; border-radius:10px; overflow:hidden; touch-action:none; cursor:crosshair; }
.idn-panel .colores .sv canvas { width:100%; height:100%; display:block; }
.idn-panel .colores .punto { position:absolute; width:22px; height:22px; margin:-11px 0 0 -11px; border-radius:50%; border:2px solid #fff; box-shadow:0 0 0 1px rgba(0,0,0,.6); pointer-events:none; }
.idn-panel .colores .tono { position:relative; flex:0 0 44px; align-self:stretch; border-radius:10px; touch-action:none; cursor:ns-resize; background:linear-gradient(red,#ff0 16.67%,#0f0 33.33%,#0ff 50%,#00f 66.67%,#f0f 83.33%,red); }
.idn-panel .colores .marca { position:absolute; left:-2px; right:-2px; height:8px; margin-top:-4px; border-radius:4px; border:2px solid #fff; box-shadow:0 0 0 1px rgba(0,0,0,.6); pointer-events:none; }
.idn-panel .colores :is(.sv, .tono):focus-visible { outline:2px solid var(--si-acento, #008048); outline-offset:2px; }
#editHUD .idn-panel .campo-hex { flex:0 0 96px; width:96px; box-sizing:border-box; height:44px; margin:0; padding:0 10px; border:0; border-radius:12px; outline:none; background:var(--si-carta, #f8f3e6); color:var(--si-tinta, #20261a);
  font:700 15px/1 ui-monospace, monospace; text-transform:uppercase; box-shadow:inset 0 0 0 1.5px var(--si-tecla, #d9d1bc); }
#editHUD .idn-panel .nativo { flex:0 0 44px; width:44px; height:44px; min-height:0; padding:3px; border:0; border-radius:12px; background:var(--si-carta, #f8f3e6); cursor:pointer; box-shadow:inset 0 0 0 1.5px var(--si-tecla, #d9d1bc); }`;
    document.head.appendChild(css);
  }

  // ── Arranque ─────────────────────────────────────────────────────────────────
  try { FLIP_STEP_ENGINES.identidad = { label: 'IDENTIDAD', renderStep: render }; } catch (_) {}
  estilo();
  tecla();
  const lst = $('editLayersList');
  if (lst) {
    lst.addEventListener('click', alTocar); lst.addEventListener('input', alEscribir); lst.addEventListener('keydown', alTeclear);
    new MutationObserver(() => { sincTecla(); revisaLienzos(); }).observe(lst, { childList: true });   // (también sin filas: la tecla y los lienzos sueltos)
  }
  addEventListener('pageshow', ev => { if (ev.persisted) alDia(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cache.size) alDia(); });
  leeLista();
  if (pasos().some(s => s && s.engine === 'identidad')) cargaMotor();
  aterriza();

  return {
    render, caja, muestra, decorate, etiqueta, ponProyecto, snap, firma, restore, cargaMotor,
    // (para las pruebas y las hojas de evidencia)
    estado: () => ({ motor: motorListo, lista: lista.map(p => p.id), proyectos: [...cache].map(([id, e]) => ({ id, estado: e.estado, ed: e.ed, rev: e.rev })), lienzos: [...lienzos].map(([k, L]) => ({ k, w: L.c.width, h: L.c.height })), pestana, nueva }),
    costo: () => ({ veces: costo.n, msMedia: costo.n ? +(costo.sum / costo.n).toFixed(2) : 0, msMax: +costo.max.toFixed(2), dibujos: costo.dibujos, ritmos: [...lienzos].map(([, L]) => L.cps || CPS) }),
    costoCero: () => Object.assign(costo, { n: 0, sum: 0, max: 0, dibujos: 0 }),
    doc: id => { const e = cache.get(id); return e && e.p ? e.p.doc : null; },
    guardaYa,
  };
})();
window.flipIdentidad = flipIdentidad;
