// FLIP · la sesión: salir sin querer no cuesta nada.
//
// Si la página se pierde sin que la persona lo quiera —el sistema descarta la pestaña en segundo plano, un gesto
// de atrás o de recargar, una versión nueva—, al volver regresa a donde estaba (cerrar la app y abrirla otra
// vez desde su icono es empezar: sale la portada; lo decide index.html con una marca de sessionStorage): el mismo módulo, la misma cámara (de frente o trasera), la consola abierta si lo estaba y el zoom;
// sin portada, sin preguntar y sin animación de bienvenida. Lo demás ya lo guarda cada parte por su cuenta y
// vuelve solo al arrancar: la cámara y su variante (con el look de CLON), sus ajustes, FILM, el formato de
// cuadro, la piel, los looks, el documento de ESTUDIO y el carrete.
//
// La instantánea es chica y va a localStorage («flip.sesion»): se escribe medio segundo después de cada toque
// y siempre al ocultarse la página, al congelarla el sistema y en pagehide. Lo pesado —el volcado de ESTUDIO
// (flipEstudio.vuelca/carga), con sus imágenes— va a IndexedDB. Lleva versión de formato: una instantánea
// que no se entiende se ignora y la app arranca como siempre.
//
// Si se vuelve o no se decide en index.html, antes de pintar (window.flipSesionVuelve): «hace poco» son 30
// minutos desde la última vez que la app estuvo a la vista. Aquí se ejecuta la vuelta, se escribe la
// instantánea y se cuida el atrás del sistema.
//
//   flipSesion.guarda()   escribe la instantánea ya        flipSesion.lee()      la guardada (o null)
//   flipSesion.estado()   lo que se ve ahora (sin guardar)  flipSesion.olvida()   la borra (la próxima vez, portada)
(function () {
  'use strict';
  // (sin la carcasa no hay a dónde volver: si se iba a volver, la portada de siempre)
  if (typeof flipShell === 'undefined' || typeof IS_STAGE_OUT === 'undefined' || IS_STAGE_OUT) { if (window.flipSesionVuelve) document.getElementById('splash')?.classList.remove('hidden'); return; }
  const CLAVE = 'flip.sesion', FORMATO = window.flipSesionFormato || 1, PLAZO = window.flipSesionPlazo || 30 * 60 * 1000;
  const BD = 'flip-sesion', TIENDA = 'pesado';
  const SIN_CAMARA = new Set(['sono', 'wmp']);            // los módulos que sueltan la cámara al entrar
  const $ = id => document.getElementById(id);
  const intenta = fn => { try { return fn(); } catch (_) { return undefined; } };
  const vuelta = window.flipSesionVuelve || null;
  let dentro = $('splash').classList.contains('hidden');   // la portada ya quedó atrás en esta página
  const modulo = () => window._flipTabPending || flipShell.module();
  const enEstudio = () => modulo() === 'edit';
  // (estudio-uno) Lo que ya no es un módulo con puerta: FUSIÓN se retiró, ESTAMPILLAS vive en la página de ESTUDIO y
  // CAPAS (edit) dejó de tener tecla. Una sesión guardada en uno de ellos vuelve a la cámara; el documento de CAPAS
  // (flipSettings.editPipeline, flip.trazo, flip-estudio) no se toca.
  const RETIRADOS = new Set(['edit', 'fusion', 'estampillas']);

  // ── La instantánea ──────────────────────────────────────────────────────────
  function estado() {
    const s = { v: FORMATO, t: Date.now(), modulo: modulo(), familia: intenta(() => camFamily), variante: intenta(() => camVariant), lado: intenta(() => facingMode) };
    if (s.modulo === 'sono' && (window._flipTabPending
      ? window._flipCasetePending : document.body.hasAttribute('data-sono-casete'))) s.casete = true;
    if (intenta(() => camEditOpen)) s.consola = 1;
    const zoom = intenta(() => (camZoomSupported && camZoomValue > camZoomMin + 0.01 ? Math.round(camZoomValue * 100) / 100 : 0));
    if (zoom) s.zoom = zoom;
    return s;
  }
  function guarda() {
    if (!dentro) return;                                  // en la portada no hay nada a qué volver
    try { localStorage.setItem(CLAVE, JSON.stringify(estado())); } catch (_) {}
    guardaEstudio();
  }
  function lee() { try { const s = JSON.parse(localStorage.getItem(CLAVE) || 'null'); return s && s.v === FORMATO ? s : null; } catch (_) { return null; } }
  let espera = 0;
  const pronto = () => { if (!dentro) return; clearTimeout(espera); espera = setTimeout(guarda, 500); };
  for (const tipo of ['click', 'change', 'pointerup', 'keyup']) document.addEventListener(tipo, pronto, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(espera); guarda(); } });
  document.addEventListener('freeze', guarda);
  addEventListener('pagehide', () => { clearTimeout(espera); guarda(); });

  // ── Lo pesado: el documento de ESTUDIO ─────────────────────────────────────
  // ESTUDIO entrega su documento entero con flipEstudio.vuelca() (un objeto que se puede clonar: Blob
  // incluidos) y lo repone con flipEstudio.carga(objeto). Si aún no las tiene, este trozo no hace nada.
  function bd() {
    return new Promise((ok, mal) => {
      if (!window.indexedDB) { mal(new Error('sin IndexedDB')); return; }
      const r = indexedDB.open(BD, 1);
      r.onupgradeneeded = () => { try { r.result.createObjectStore(TIENDA); } catch (_) {} };
      r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); r.onblocked = () => mal(new Error('bloqueada'));
    });
  }
  async function pon(llave, valor) {
    const db = await bd();
    try { await new Promise((ok, mal) => { const tx = db.transaction(TIENDA, 'readwrite'); tx.objectStore(TIENDA).put(valor, llave); tx.oncomplete = ok; tx.onerror = tx.onabort = () => mal(tx.error); }); }
    finally { db.close(); }
  }
  async function toma(llave) {
    const db = await bd();
    try { return await new Promise((ok, mal) => { const q = db.transaction(TIENDA, 'readonly').objectStore(TIENDA).get(llave); q.onsuccess = () => ok(q.result || null); q.onerror = () => mal(q.error); }); }
    finally { db.close(); }
  }
  let firmaEstudio = '';
  const firmaDe = doc => JSON.stringify(doc, (k, v) => (v instanceof Blob ? 'blob:' + v.size + ':' + v.type : v));
  function guardaEstudio() {
    const E = window.flipEstudio;
    if (!E || typeof E.vuelca !== 'function' || !enEstudio()) return;
    let doc, firma;
    try { doc = E.vuelca(); firma = firmaDe(doc); } catch (_) { return; }
    if (!doc || firma === firmaEstudio) return;
    firmaEstudio = firma;
    pon('estudio', { v: FORMATO, t: Date.now(), doc }).catch(() => { firmaEstudio = ''; });
  }
  // Al volver: la primera vez que ESTUDIO está a la mano en esta página, recibe su documento (si es de esta sesión).
  let estudioRepuesto = !vuelta, avisaRepuesto = null;
  const estudioListo = estudioRepuesto ? Promise.resolve() : new Promise(ok => { avisaRepuesto = ok; });   // (lo espera identidad-capa.js)
  async function reponEstudio() {
    if (estudioRepuesto || !window.flipEstudio || typeof flipEstudio.carga !== 'function') return;
    estudioRepuesto = true;
    try {
      const rec = await toma('estudio');
      if (!rec || rec.v !== FORMATO || !rec.doc || vuelta.t - rec.t > PLAZO) return;
      firmaEstudio = firmaDe(rec.doc);
      await flipEstudio.carga(rec.doc);
    } catch (_) {} finally { if (avisaRepuesto) avisaRepuesto(); }
  }

  // ── Volver ──────────────────────────────────────────────────────────────────
  function vuelve(s) {
    if (s.lado === 'user' || s.lado === 'environment') facingMode = s.lado;
    const conocido = flipShell.modes.some(m => m[4].some(sub => sub[0] === s.modulo));
    const destino = conocido && !RETIRADOS.has(s.modulo) ? s.modulo : 'cam';
    if (destino !== 'cam') flipShell.goModule(destino, destino === 'sono' && s.casete === true);
    // La cámara se enciende sola, como al tocar la portada (y si no puede, lo dice su puerta).
    const lista = SIN_CAMARA.has(destino) ? Promise.resolve() : Promise.resolve(_bootFromSplash()).catch(() => {});
    lista.then(() => {
      if (s.consola && flipShell.module() === 'cam' && !camEditOpen) _toggleCamEdit(true);
      if (s.zoom > 0 && camZoomSupported && typeof _scheduleCamZoom === 'function') _scheduleCamZoom(s.zoom);
    });
    if (enEstudio()) esperaEstudio();
  }
  function esperaEstudio() {
    if (estudioRepuesto) return;
    if (window.flipEstudio) { reponEstudio(); return; }
    let vueltas = 0;
    const mira = setInterval(() => { if (window.flipEstudio || ++vueltas > 60) { clearInterval(mira); reponEstudio(); } }, 250);
  }

  // ── Atrás ───────────────────────────────────────────────────────────────────
  // Dentro de la app (un módulo que no es la cámara, o una hoja o un panel abiertos) el historial lleva UNA
  // entrada de más, la guarda: el atrás del sistema (el gesto de Android, el botón del navegador) la consume y
  // la app da un paso hacia la cámara en vez de salir. En la raíz —la cámara sin nada abierto— no hay guarda y
  // atrás sale como siempre; la instantánea ya está escrita, así que salir no pierde nada. El historial crece a
  // lo más una entrada. La guarda se pone después de un toque de la persona (Chrome se salta, al ir atrás, las
  // entradas que una página añade sin que nadie la haya tocado). Si llega el regreso por pasos
  // (history.state.flipRuta), manda el suyo.
  const GUARDA = 'flipSesionPaso';
  let quitando = false, revisa = 0;
  const otroRegreso = () => !!(history.state && history.state.flipRuta);
  const puesta = () => !!(history.state && history.state[GUARDA]);
  const tocada = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
  const aLaVista = id => { const n = $(id); return !!n && !n.hidden && n.getClientRects().length > 0; };
  function capaAbierta() {
    const b = document.body.classList;
    return !!document.querySelector('dialog[open]') || b.contains('cam-edit-open') || b.contains('clon-galeria-abierta') || b.contains('banda-abierta')
      || !!$('shellLauncher')?.classList.contains('is-open') || !!$('shellViewer')?.classList.contains('is-open')
      || !!document.querySelector('.flip-settings-panel.open') || aLaVista('clonGaleria') || aLaVista('texGaleria') || aLaVista('refBuscador');
  }
  const enRaiz = () => !dentro || (modulo() === 'cam' && !capaAbierta());
  function sincroniza() {
    revisa = 0;
    if (quitando || otroRegreso() || window.flipSaliendo) return;   // (estudio-uno: la app se va a ESTUDIO; no se cancela la ida)
    if (!enRaiz()) { if (!puesta() && tocada()) history.pushState(Object.assign({}, history.state, { [GUARDA]: 1 }), ''); }
    else if (puesta()) { quitando = true; history.back(); }
  }
  // (en una microtarea: sin temporizadores que despierten a la app; lo que abre un toque llega por los observadores)
  const pide = () => { if (!revisa) { revisa = 1; queueMicrotask(sincroniza); } };
  // Lo que se ve en este momento, para saber si un paso hizo algo.
  function firma() {
    let est = '';
    try { if (window.flipEstudio && flipEstudio.estado) { const e = flipEstudio.estado(); est = [e.pleno, e.hoja, e.dibujando, e.sel, e.obj && e.obj.kind, e.editando].join(','); } } catch (_) {}
    return [modulo(), document.body.className, document.documentElement.dataset.consola || '', document.querySelectorAll('dialog[open]').length,
      $('shellLauncher')?.className, $('shellViewer')?.className, document.querySelector('.flip-settings-panel')?.className,
      ...['clonGaleria', 'texGaleria', 'refBuscador', 'clonCapa', 'labColeSheet', 'rigLiveSheet'].map(id => ($(id) ? +$(id).hidden : '')), est].join('|');
  }
  // Un paso atrás: la hoja de arriba, o lo que cierre Escape en esa pantalla, o de vuelta a la cámara.
  function unPaso() {
    const abiertos = document.querySelectorAll('dialog[open]');
    if (abiertos.length) {
      const hoja = abiertos[abiertos.length - 1];
      if (hoja.dispatchEvent(new Event('cancel', { cancelable: true })) && hoja.open) hoja.close();
      return;
    }
    const antes = firma(), foco = document.activeElement;
    if (foco && foco !== document.body && foco.matches && foco.matches('input, textarea, select, [contenteditable="true"]')) { foco.blur(); if (firma() !== antes) return; }
    // (desde el elemento con el foco, como una tecla de verdad: hay quien mira ev.target.closest)
    const destino = document.activeElement instanceof Element && document.body.contains(document.activeElement) ? document.activeElement : document.body;
    const sigue = destino.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    // En la casetera cancelar el arrastre no cambia la firma de la página.
    if (!sigue && document.body.hasAttribute('data-sono-casete')) return;
    if (firma() !== antes) return;
    if (modulo() !== 'cam') $('shellBack').click();
  }
  addEventListener('popstate', event => {
    if (quitando) { quitando = false; pide(); return; }
    if (otroRegreso() || (event.state && event.state[GUARDA])) { pide(); return; }   // (adelante, o el otro regreso)
    if (!dentro || enRaiz()) return;
    unPaso();
    pronto();
    pide();
  });
  const observa = (node, attrs, subtree = false) => { if (node) new MutationObserver(pide).observe(node, { attributes: true, attributeFilter: attrs, subtree }); };
  observa(document.body, ['class', 'data-tab', 'data-modo']);
  observa(document.body, ['open'], true);
  for (const id of ['shellLauncher', 'shellViewer', 'flipSettingsPanel']) observa($(id), ['class']);
  document.addEventListener('click', pide, true);

  // La portada se va (un toque, o la vuelta): desde ahí hay sesión que guardar.
  if (!dentro) new MutationObserver((_, mo) => { if ($('splash').classList.contains('hidden')) { mo.disconnect(); dentro = true; pronto(); pide(); } })
    .observe($('splash'), { attributes: true, attributeFilter: ['class'] });
  // ESTUDIO llega a demanda: al entrar por primera vez en esta página (si se volvió a la sesión), su documento.
  if (vuelta) new MutationObserver(() => { if (enEstudio()) esperaEstudio(); }).observe(document.body, { attributes: true, attributeFilter: ['data-tab'] });

  window.flipSesion = { guarda, lee, estado, olvida: () => { try { localStorage.removeItem(CLAVE); } catch (_) {} }, vuelta, PLAZO, FORMATO };
  // (si la vuelta tropieza, la portada de siempre: nunca una pantalla a medias)
  if (vuelta) try { vuelve(vuelta); } catch (error) { $('splash').classList.remove('hidden'); globalThis.flipTelemetria?.error(error, 'sesión'); }
  if (dentro) { pronto(); pide(); }
  // Se viene de ESTUDIO · IDENTIDAD a ver lo recién sacado: el carrete abierto en esa toma (pasada la portada, si la hay).
  const verToma = intenta(() => { const id = sessionStorage.getItem('flip.carrete.ver'); sessionStorage.removeItem('flip.carrete.ver'); return id; });
  if (verToma) {
    const abre = () => flipShell.verToma(Number(verToma)).catch(() => {});
    if ($('splash').classList.contains('hidden')) abre();
    else new MutationObserver((_, mo) => { if ($('splash').classList.contains('hidden')) { mo.disconnect(); abre(); } }).observe($('splash'), { attributes: true, attributeFilter: ['class'] });
  }
  // Se viene de ESTUDIO · IDENTIDAD a poner su pieza en CAPAS («ABRIR EN CAPAS»): a ESTUDIO › CAPAS, donde
  // identidad-capa.js pone (o enfoca) la capa de ese proyecto en cuanto lo de la sesión ya volvió.
  const aCapas = intenta(() => { const id = sessionStorage.getItem('flip.capas.identidad'); sessionStorage.removeItem('flip.capas.identidad'); return id; });
  if (aCapas) {
    window.flipIdentidadPendiente = { id: aCapas, listo: estudioListo };
    const va = () => { if (modulo() !== 'edit') flipShell.goModule('edit'); };
    if ($('splash').classList.contains('hidden')) va();
    else new MutationObserver((_, mo) => { if ($('splash').classList.contains('hidden')) { mo.disconnect(); va(); } }).observe($('splash'), { attributes: true, attributeFilter: ['class'] });
  }
  // (estudio-uno) Se viene de ESTUDIO con «USAR EN CÁMARA» de una estampilla: la página ya dejó su diseño en
  // flip.estampillas.camara. El encargo es de un solo uso: se borra y la cámara queda en PRINT · TUYA.
  const aCamara = intenta(() => { const v = sessionStorage.getItem('flip.camara.entra'); sessionStorage.removeItem('flip.camara.entra'); return v ? JSON.parse(v) : null; });
  if (aCamara && aCamara.que === 'print-tuya') intenta(() => {
    _setCamFamily('PRENSA', 'MIA');
    if (modulo() !== 'cam') flipShell.goModule('cam');
  });
})();
