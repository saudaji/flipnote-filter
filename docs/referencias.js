// REFERENCIAS · traer a CLON una imagen buscada fuera de FLIP (v135).
// FLIP no tiene servidor ni cuentas: la búsqueda se hace en Pinterest, en otra pestaña (aquí dentro
// no se incrusta ni se muestra nada suyo), y la imagen vuelve como ARCHIVO por el camino más corto:
//   · PEGAR: una imagen copiada entra sola al pegarla en CLON (⌘/Ctrl+V, o «Pegar» en el campo), y
//     con la tecla PEGAR (lee lo copiado; el navegador lo permite solo al tocar una tecla);
//   · COMPARTIR a FLIP (Android, con la app instalada): sw-compartir.js guarda la imagen y abre la app
//     con «?compartida=1»; aquí se recoge al abrir;
//   · SOLTAR una imagen sobre CLON (computadora, tableta);
//   · ABRIR, como siempre (no se toca).
// Todo acaba en flipClon.openFile: el mismo camino que una foto elegida con ABRIR (el mismo análisis,
// el mismo QR de un look, la misma galería). Un enlace no sirve: no se descarga nada de fuera.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const BUSCA = 'https://www.pinterest.com/search/pins/?q=';
  // (lo que deja sw-compartir.js: la misma caché y la misma llave)
  const CACHE = 'flip-compartida', KEY = './compartida/imagen', FRESCA_MS = 10 * 60 * 1000;
  const IMAGEN = /\.(png|jpe?g|webp|gif|avif|bmp|heic|heif)$/i;
  const R = { open: false, back: false, searchedAt: 0, taken: 0, last: null, opened: [], shared: null, dragging: false };
  const say = (text, ms) => { if (window.flipShell && flipShell.hint) flipShell.hint(text, ms || 2600); };
  const isImage = f => !!f && typeof f === 'object' && f.size > 0 && (/^image\//i.test(f.type || '') || (!f.type && IMAGEN.test(f.name || '')));
  const splashUp = () => { const s = $('splash'); return !!s && !s.classList.contains('hidden'); };
  // CLON puesto y a la vista: la cámara, sin portada delante (pegar o soltar en otra parte no es cosa suya)
  const clonOn = () => typeof camFamily !== 'undefined' && camFamily === 'CLON' && (typeof activeTab === 'undefined' || activeTab === 'cam') && !splashUp();
  const toClon = () => { if (typeof camFamily !== 'undefined' && camFamily !== 'CLON' && typeof _setCamFamily === 'function') _setCamFamily('CLON'); };
  const afterSplash = () => new Promise(resolve => {
    const s = $('splash');
    if (!s || s.classList.contains('hidden')) { resolve(); return; }
    const mo = new MutationObserver(() => { if (s.classList.contains('hidden')) { mo.disconnect(); setTimeout(resolve, 350); } });
    mo.observe(s, { attributes: true, attributeFilter: ['class'] });
  });

  // ── El único camino: el de ABRIR ────────────────────────────────────────────
  function take(file, how) {
    if (!isImage(file) || !window.flipClon || typeof flipClon.openFile !== 'function') return Promise.resolve(null);
    if (flipClon.state().busy) { say('Todavía estoy mirando la anterior', 2200); return Promise.resolve(null); }
    toClon();
    R.last = { how, type: file.type || '', size: file.size, at: Date.now() };
    close();
    return flipClon.openFile(file).then(look => { if (look) R.taken++; if (R.last) R.last.look = look ? look.id : null; return look; });
  }
  // Las imágenes de un portapapeles o de lo que se suelta (como archivo; un enlace no cuenta).
  function imagesOf(data) {
    const out = [];
    if (!data) return out;
    for (const f of Array.from(data.files || [])) if (isImage(f)) out.push(f);
    if (!out.length) for (const item of Array.from(data.items || [])) if (item.kind === 'file') { const f = item.getAsFile(); if (isImage(f)) out.push(f); }
    return out;
  }

  // ── PEGAR ────────────────────────────────────────────────────────────────────
  // (lo que se pega con texto —un nombre, un enlace de look— sigue su camino de siempre)
  document.addEventListener('paste', event => {
    if (!clonOn() && !R.open) return;
    const [file] = imagesOf(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    take(file, 'pegar');
  });
  // La tecla PEGAR: lee lo copiado. Va directo en el toque (Safari solo lo deja así, sin esperas antes).
  function pasteKey() {
    const clip = navigator.clipboard;
    if (!clip || typeof clip.read !== 'function') { field().focus(); say('Mantén el dedo en el campo y elige Pegar', 3200); return Promise.resolve(null); }
    let reading;
    try { reading = clip.read(); } catch (error) { reading = Promise.reject(error); }
    return reading.then(async items => {
      for (const item of items) {
        const type = (item.types || []).find(t => /^image\//i.test(t));
        if (!type) continue;
        const blob = await item.getType(type);
        return take(new File([blob], 'pegada.' + (type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, ''), { type }), 'pegar');
      }
      say('No hay una imagen copiada · cópiala y vuelve a tocar PEGAR', 3200);
      return null;
    }, error => {
      say(error && error.name === 'NotAllowedError' ? 'Sin permiso para leer lo copiado · pégala con el teclado' : 'No hay una imagen copiada', 3200);
      return null;
    });
  }

  // ── SOLTAR ───────────────────────────────────────────────────────────────────
  // Sobre CLON, una imagen que se arrastra se suelta en cualquier parte. Sin esto, soltar un archivo
  // o un enlace sobre la app hacía que el navegador se fuera a él y dejara FLIP.
  // (lo que se arrastra desde la propia app —una miniatura— no es una referencia de fuera)
  let inside = false;
  addEventListener('dragstart', () => { inside = true; });
  addEventListener('dragend', () => { inside = false; });
  const carries = event => { if (inside) return false; const t = Array.from((event.dataTransfer && event.dataTransfer.types) || []); return t.includes('Files') || t.includes('text/uri-list'); };
  let ring = null, dragOff = 0;
  function dragState(on) {
    R.dragging = on;
    clearTimeout(dragOff);
    if (!on) { if (ring) ring.hidden = true; return; }
    if (!ring) { ring = document.createElement('div'); ring.className = 'ref-suelta'; ring.setAttribute('aria-hidden', 'true'); document.body.appendChild(ring); }
    const view = $('display'), r = view && view.getBoundingClientRect();
    if (r && r.width > 0) Object.assign(ring.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    ring.hidden = false;
    dragOff = setTimeout(() => dragState(false), 900);           // (si el arrastre se va de la ventana sin avisar)
  }
  addEventListener('dragover', event => {
    if (!clonOn() || !carries(event)) return;
    event.preventDefault();
    try { event.dataTransfer.dropEffect = 'copy'; } catch (_) {}
    dragState(true);
  });
  addEventListener('dragleave', event => { if (R.dragging && !event.relatedTarget) dragState(false); });
  addEventListener('drop', event => {
    if (!clonOn() || !carries(event)) return;
    event.preventDefault();
    dragState(false);
    const [file] = imagesOf(event.dataTransfer);
    if (file) take(file, 'soltar');
    else say('Eso llegó como enlace · guarda la imagen y suéltala, o cópiala y pégala', 3600);
  });

  // ── COMPARTIR a FLIP ─────────────────────────────────────────────────────────
  // Al abrir: si sw-compartir.js dejó una imagen, CLON la toma (pasada la portada, para que se vea
  // cómo la mira y la revela). «?compartida=0»: llegó solo texto o un enlace; se abre CLON y ya.
  // (la imagen se borra de la caché después de intentarlo; si FLIP se recargó a medias —una versión
  //  nueva que entra justo entonces—, una imagen de hace unos minutos se recoge igual sin la marca)
  function pickShared() {
    let mark = null;
    try {
      const params = new URLSearchParams(location.search);
      mark = params.get('compartida');
      if (mark != null) { params.delete('compartida'); const q = params.toString(); history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash); }
    } catch (_) {}
    R.shared = { mark, took: null };
    if (mark != null) toClon();
    if (!window.caches) return Promise.resolve(null);
    const url = new URL(KEY, location.href).href;
    // (abrir una caché la crea: solo se abre si el service worker ya dejó una, y al acabar se quita entera;
    //  la app no deja cachés propias sueltas)
    const fuera = () => caches.delete(CACHE).catch(() => {});
    return caches.has(CACHE).then(hay => !hay ? null : caches.open(CACHE).then(cache => cache.match(url).then(res => {
      if (!res) { fuera(); return null; }
      const at = +res.headers.get('X-Flip-Llego') || 0;
      if (mark == null && !(Date.now() - at < FRESCA_MS)) { fuera(); return null; }
      return res.blob().then(blob => {
        let name = 'compartida';
        try { name = decodeURIComponent(res.headers.get('X-Flip-Nombre') || '') || name; } catch (_) {}
        const file = new File([blob], name, { type: blob.type || res.headers.get('Content-Type') || '' });
        toClon();
        return afterSplash().then(() => take(file, 'compartir')).then(look => { R.shared.took = look ? look.id : false; fuera(); return look; });
      });
    }))).catch(() => null);
  }

  // ── BUSCAR ───────────────────────────────────────────────────────────────────
  let panel = null;
  const field = () => panel.querySelector('#refTermino');
  function search(text) {
    const q = String(text == null ? field().value : text).replace(/\s+/g, ' ').trim();
    if (!q) { field().focus(); return null; }
    const url = BUSCA + encodeURIComponent(q);
    R.opened.push(url); R.searchedAt = Date.now();
    // otra pestaña, sin que esa página pueda tocar esta (ni saber de dónde viene)
    window.open(url, '_blank', 'noopener,noreferrer');
    field().blur();
    mark(true);
    return url;
  }
  // De vuelta de buscar, la tecla de PEGAR pasa al frente: lo que sigue es pegar lo que se copió.
  function mark(back) {
    R.back = !!back;
    if (!panel) return;
    panel.querySelector('[data-ref="buscar"]').classList.toggle('is-acento', !R.back);
    panel.querySelector('[data-ref="pegar"]').classList.toggle('is-acento', R.back);
  }
  function open() {
    if (!panel) return false;
    R.open = true;
    panel.hidden = false;
    for (const k of document.querySelectorAll('[data-referencia="buscar"]')) { k.classList.add('is-on'); k.setAttribute('aria-expanded', 'true'); }
    // (se enfoca dentro del mismo toque: si no, el teléfono no abre el teclado)
    if (!R.back) { try { field().focus({ preventScroll: true }); } catch (_) { field().focus(); } }
    return true;
  }
  function close() {
    if (!panel || !R.open) return;
    R.open = false; R.searchedAt = 0;          // (cerrado a mano o con la referencia ya dentro: al volver no se reabre)
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    panel.hidden = true;
    mark(false);
    for (const k of document.querySelectorAll('[data-referencia="buscar"]')) { k.classList.remove('is-on'); k.setAttribute('aria-expanded', 'false'); }
  }
  function build() {
    panel = flipShell.el('form', { class: 'ref-buscador', id: 'refBuscador', role: 'search', 'aria-label': 'Buscar referencias', autocomplete: 'off', hidden: '' }, `
      <input id="refTermino" type="search" name="q" maxlength="80" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="buscar en pinterest" aria-label="Qué buscar en Pinterest">
      <button class="hw clon-tecla is-acento" type="submit" data-ref="buscar" data-feel="primary">BUSCAR</button>
      <button class="hw clon-tecla" type="button" data-ref="pegar" data-feel="key">PEGAR</button>
      <button class="hw clon-tecla ref-cierra" type="button" data-ref="cerrar" data-feel="key" aria-label="Cerrar">✕</button>`);
    panel.hidden = true;
    document.body.appendChild(panel);
    panel.addEventListener('submit', event => { event.preventDefault(); search(); });
    panel.addEventListener('click', event => {
      const key = event.target.closest('[data-ref]');
      if (!key) return;
      if (key.dataset.ref === 'pegar') pasteKey();
      else if (key.dataset.ref === 'cerrar') close();
    });
    field().addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } event.stopPropagation(); });
    addEventListener('keydown', event => { if (event.key === 'Escape' && R.open) close(); });
    // tocar el visor (o cualquier cosa fuera) la cierra, como la galería
    addEventListener('pointerdown', event => { if (R.open && !event.target.closest('#refBuscador, [data-referencia="buscar"]')) close(); }, true);
  }
  // La tecla BUSCAR, junto a ABRIR: en la banda (piel INTERFAZ) y en la fila del aparato (OBJETO).
  function keys() {
    let added = 0;
    for (const [host, cls] of [[document.querySelector('.clon-rapidas'), 'si-chip'], [document.querySelector('.clon-teclas'), 'hw-keycap']]) {
      if (!host || host.querySelector('[data-referencia="buscar"]')) continue;
      const after = host.querySelector('[data-clon="abrir"]');
      const key = flipShell.el('button', { class: 'hw ' + cls + ' ref-tecla', type: 'button', 'data-referencia': 'buscar', 'data-feel': 'drawerOpen', 'aria-label': 'Buscar referencias', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'refBuscador' }, '<span>BUSCAR</span>');
      key.addEventListener('click', () => { if (R.open) close(); else open(); });
      if (after) after.after(key); else host.appendChild(key);
      added++;
    }
    return added;
  }
  function style() {
    if ($('refEstilo')) return;
    const css = document.createElement('style');
    css.id = 'refEstilo';
    css.textContent = `
/* REFERENCIAS (referencias.js) · el buscador, arriba: con el teclado del teléfono abierto, abajo no se vería */
.ref-buscador { position: fixed; z-index: 345; left: calc(8px + env(safe-area-inset-left, 0px)); right: calc(8px + env(safe-area-inset-right, 0px)); top: calc(var(--shell-top, 50px) + 6px); display: flex; align-items: center; gap: 6px; padding: 7px; border-radius: 16px; background: #EDE5D8; color: #242646; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .8), 0 10px 28px rgba(20, 22, 40, .32); font-family: 'Archivo', system-ui, sans-serif; animation: refBaja .16s cubic-bezier(.2, .8, .3, 1); }
.ref-buscador[hidden] { display: none; }
@keyframes refBaja { from { transform: translateY(-14px); opacity: 0; } }
#refTermino { flex: 1 1 auto; min-width: 0; height: 40px; padding: 0 10px; border: 0; border-radius: 9px; background: #171A22; color: #C9F5D6; font: 700 12px/1 ui-monospace, 'SF Mono', Menlo, monospace; letter-spacing: .01em; box-shadow: inset 0 2px 5px rgba(0, 0, 0, .6), 0 1px 0 rgba(255, 255, 255, .7); outline: none; -webkit-appearance: none; appearance: none; -webkit-user-select: text; user-select: text; }
#refTermino::-webkit-search-cancel-button { display: none; }
#refTermino::placeholder { color: rgba(201, 245, 214, .5); text-transform: uppercase; }
#refTermino:focus { box-shadow: inset 0 2px 5px rgba(0, 0, 0, .6), 0 0 0 2.5px #008048; }
.ref-buscador .clon-tecla { height: 40px; padding: 0 11px; }
.ref-buscador .ref-cierra { width: 40px; padding: 0; letter-spacing: 0; }
.ref-suelta { position: fixed; z-index: 60; pointer-events: none; border-radius: 6px; box-shadow: inset 0 0 0 3px #008048, inset 0 0 0 9999px rgba(0, 128, 72, .12); }
.ref-suelta[hidden] { display: none; }
body[data-piel="interfaz"] .ref-buscador { background: var(--si-banda); color: var(--si-banda-tinta); border-radius: var(--si-r-hoja, 22px); font-family: var(--si-fuente); box-shadow: 0 10px 28px rgba(8, 9, 6, .3); --si-pulsa: var(--si-pulsa-banda); }
body[data-piel="interfaz"] #refTermino { height: 44px; border-radius: 999px; padding: 0 16px; background: var(--si-banda-carta); color: var(--si-banda-tinta); font: 600 14px/1 var(--si-fuente); letter-spacing: 0; box-shadow: none; }
body[data-piel="interfaz"] #refTermino::placeholder { color: var(--si-banda-suave); text-transform: lowercase; }
body[data-piel="interfaz"] #refTermino:focus { box-shadow: inset 0 0 0 2px var(--si-acento); }
body[data-piel="interfaz"] .ref-buscador .clon-tecla { height: 44px; padding: 0 13px; --si-iy: 4px; }
body[data-piel="interfaz"] .ref-buscador .ref-cierra { width: 44px; padding: 0; }
/* en la banda (piel INTERFAZ) no cabe otra palabra: la tecla es una lupa, como la de LOOKS es una rejilla */
body[data-piel="interfaz"] .clon-rapidas .ref-tecla { width: 46px; min-width: 46px; padding: 0 !important; justify-content: center; }
body[data-piel="interfaz"] .clon-rapidas .ref-tecla span { position: relative; display: block; flex: 0 0 12px; width: 12px; height: 12px; margin: -3px 0 0 -3px; box-sizing: border-box; border: 2px solid currentColor; border-radius: 50%; overflow: visible; font-size: 0; line-height: 0; }
body[data-piel="interfaz"] .clon-rapidas .ref-tecla span::after { content: ''; position: absolute; left: 8px; top: 8px; width: 6px; height: 2px; border-radius: 1px; background: currentColor; transform-origin: 0 50%; transform: rotate(45deg); }
body[data-piel="interfaz"] .ref-suelta { box-shadow: inset 0 0 0 3px var(--si-acento), inset 0 0 0 9999px rgba(0, 0, 0, .14); }
@media (prefers-reduced-motion: reduce) { .ref-buscador { animation: none; } }`;
    document.head.appendChild(css);
  }

  function mount() {
    if (!window.flipShell || !window.flipClon || panel) return;
    style();
    build();
    keys();
    // CLON arma sus teclas al cargar; si aún no estaban, la de BUSCAR entra en cuanto aparezcan
    if (!document.querySelector('[data-referencia="buscar"]')) { const mo = new MutationObserver(() => { if (keys()) mo.disconnect(); }); mo.observe(document.body, { childList: true, subtree: true }); setTimeout(() => mo.disconnect(), 15000); }
    // fuera de CLON el buscador no tiene sentido
    new MutationObserver(() => { if (R.open && !document.body.classList.contains('con-rapidas-clon')) close(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    // de vuelta de buscar (la otra pestaña o la otra app): el buscador sigue abierto, con PEGAR al frente
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && R.searchedAt && Date.now() - R.searchedAt < 30 * 60 * 1000 && clonOn()) { open(); mark(true); } });
    pickShared();
  }
  if (document.readyState === 'complete') mount(); else addEventListener('load', mount);

  window.flipReferencias = {
    BUSCA, CACHE, KEY, open, close, search, paste: pasteKey, take, pickShared, imagesOf,
    state: () => ({ open: R.open, back: R.back, taken: R.taken, last: R.last && { ...R.last }, opened: R.opened.slice(), shared: R.shared && { ...R.shared }, dragging: R.dragging }),
  };
})();
